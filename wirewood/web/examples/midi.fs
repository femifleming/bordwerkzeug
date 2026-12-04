\ midi.fs: write the event list as a Standard MIDI File (drag it into any DAW).
\ Each note lasts one tick. 96 pulses per quarter note, so one tick = 24.

24 constant ppt                              \ MIDI pulses per tick
create trk 16384 allot   variable #trk       \ the track, built in memory first
variable prev                                \ time of the previous MIDI event

: t, ( b -- )  trk #trk @ + c!  1 #trk +! ;
: vlq-hi ( n -- )  dup 7 rshift ?dup if recurse then  127 and 128 or t, ;
: vlq ( n -- )     dup 7 rshift ?dup if vlq-hi then   127 and t, ;
: delta ( time -- )  dup prev @ - vlq  prev ! ;          \ MIDI stores gaps
: msg ( time status pitch vel -- )  2>r >r delta r> t, 2r> swap t, t, ;

variable when   variable status   variable vel
: notes ( tick -- )                          \ a message for every note at tick
    #events @ 0 ?do
        dup i event @ = if  when @ status @ i event cell+ @ vel @ msg  then
    loop drop ;
: ons  ( tick -- )  dup ppt * when !     144 status !  100 vel !  notes ;
: offs ( tick -- )  dup 1+ ppt * when !  128 status !    0 vel !  notes ;

: be ( n count -- )                          \ big-endian, straight to the file
    dup 0 do  2dup 1- i - 8 * rshift 255 and  fid @ emit-file throw  loop 2drop ;

: write-midi ( c-addr u -- )
    0 #trk !  0 prev !
    ticks @ 0 do  i 0> if i 1- offs then  i ons  loop
    ticks @ 1- offs
    0 vlq  255 t, 47 t, 0 t,                 \ end-of-track
    w/o bin create-file throw fid !
    s" MThd" str  6 4 be  0 2 be  1 2 be  96 2 be
    s" MTrk" str  #trk @ 4 be  trk #trk @ str
    fid @ close-file throw ;
