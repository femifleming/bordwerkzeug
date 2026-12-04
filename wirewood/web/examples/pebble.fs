\ pebble.fs: a tiny music language, grown out of Forth.
\ There is no parser here. Forth already has one; we only add words.
require wav.fs
require midi.fs

\ ---------------------------------------------------------- time
variable tick
: t ( -- n )  tick @ ;                      \ the current 16th-note tick

\ ---------------------------------------------------------- sound
: note ( pitch -- )  t swap note-at ;       \ play a MIDI note now

\ ---------------------------------------------------------- lists
\ list: name 0 3 5 7 ;   makes a word that pushes the list's address.
\ Memory layout: [count] [item0] [item1] ...
: list: ( "name" "n n n ;" -- )
    create here 0 ,
    begin  parse-name  2dup s" ;" compare  while
        s>number? 0= abort" list: expected a number"  d>s ,  1 over +!
    repeat 2drop drop ;
: len ( list -- n )  @ ;
: at ( list i -- x )  over @ mod 1+ cells + @ ;   \ wraps around

\ ---------------------------------------------------------- voices
create voices 8 cells allot   variable #voices
: voice ( xt -- )  #voices @ cells voices + !  1 #voices +! ;
: play ( -- )                                    \ THE CLOCK
    ticks @ 0 do
        i tick !
        #voices @ 0 ?do  voices i cells + @ execute  loop
    loop ;

\ ---------------------------------------------------------- rhythm helpers
: every ( n -- flag )  t swap mod 0= ;           \ true every n ticks
: e ( k n -- flag )  over t * swap mod > ;       \ Euclidean: (t*k) mod n < k

\ ---------------------------------------------------------- live
: step-us ( -- us )  15000000 bpm @ / ;          \ microseconds per 16th note
: live ( -- )                                    \ play forever in real time
    utime drop  0 tick !
    begin
        0 #events !
        #voices @ 0 ?do  voices i cells + @ execute  loop
        .events                                  \ replace with: send MIDI
        step-us +  dup utime drop - 1000 / 0 max ms   \ wait for the deadline
        1 tick +!
    again ;
