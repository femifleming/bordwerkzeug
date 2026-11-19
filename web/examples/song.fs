\ song.fs: a pebble song.   run:  gforth song.fs
require pebble.fs

110 bpm !   64 ticks !

list: scale  0 3 5 7 10 ;                 \ minor pentatonic, as intervals
: deg ( n -- interval )  scale swap at ;  \ pick a scale degree

: bass     3 8 e     if  48  t 8 /      deg +  note  then ;  \ 3 hits in 8
: melody   2 every   if  60  t 3 * 5 mod deg +  note  then ;  \ wanders by 3s
: sparkle  7 random 0= if  72  5 random   deg +  note  then ;  \ 1-in-7 chance

' bass voice   ' melody voice   ' sparkle voice

play  .events  s" song.wav" render  s" song.mid" write-midi  bye
