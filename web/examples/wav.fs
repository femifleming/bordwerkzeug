\ wav.fs: collect (tick, pitch) note events and render them to a WAV file
\ with a Karplus-Strong plucked string. Shared by pebble.fs and nib.fs.
require random.fs

22050 constant sr                      \ sample rate
variable bpm     120 bpm !
variable ticks    32 ticks !           \ how many ticks to render

\ ---------------------------------------------------------- the event list
1024 constant max-events
create events  max-events 2* cells allot
variable #events

: event ( i -- addr )  2* cells events + ;
: note-at ( tick pitch -- )
    #events @ max-events < if
        #events @ event tuck cell+ !  !  1 #events +!
    else 2drop then ;
: .events ( -- )
    #events @ 0 ?do
        ." tick " i event @ 3 .r  ."   note " i event cell+ @ . cr
    loop ;

\ ---------------------------------------------------------- the string
: step ( -- samples-per-tick )  sr 15 * bpm @ / ;     \ a tick is a 16th note
: period ( pitch -- n )                               \ string length in samples
    69 - s>f 12e f/  2e fswap f**  440e f*  sr s>f fswap f/  f>s 2 max ;

variable mix   variable total   variable start   variable kn
create string 2048 cells allot                        \ the vibrating "string"

: ks ( i -- addr )  kn @ mod cells string + ;     \ wraps around the string
: noise ( -- )  kn @ 0 do  32768 random 16384 -  i ks !  loop ;
: smooth ( i -- )  dup ks @  over 1+ ks @  +  255 512 */  swap ks ! ;
: out ( v i -- )  start @ + cells mix @ + +! ;
: pluck ( start-sample pitch -- )
    period kn !  start !  noise
    sr 4 5 */ 0 do                                    \ ring for 0.8 seconds
        start @ i + total @ < if  i ks @ i out  i smooth  then
    loop ;

\ ---------------------------------------------------------- the file
variable fid
create buf4 4 allot
: le! ( n addr count -- )  0 do  over 255 and over c!  1+ swap 8 rshift swap  loop 2drop ;
: bytes ( n count -- )  >r buf4 r@ le!  buf4 r> fid @ write-file throw ;
: str ( addr u -- )  fid @ write-file throw ;

: wav-header ( -- )
    s" RIFF" str  total @ 2* 36 + 4 bytes  s" WAVE" str
    s" fmt " str  16 4 bytes  1 2 bytes  1 2 bytes  sr 4 bytes  sr 2* 4 bytes
                  2 2 bytes  16 2 bytes
    s" data" str  total @ 2* 4 bytes ;
: peak ( -- n )  1  total @ 0 do  mix @ i cells + @ abs max  loop ;
: samples ( -- )
    peak  total @ 0 do  mix @ i cells + @ 30000 rot dup >r */ 2 bytes r>  loop drop ;

: render ( c-addr u -- )
    ticks @ step * sr + total !
    total @ cells allocate throw mix !   mix @ total @ cells erase
    #events @ 0 ?do  i event @ step *  i event cell+ @  pluck  loop
    w/o bin create-file throw fid !  wav-header samples  fid @ close-file throw
    mix @ free throw ;
