// The longer Uxntal programs the uxn lessons use, kept here so track.js stays readable.
import { fontTal } from './font.js';

export const SYSTEM = '|00 @System &vector $2 &expansion $2 &wst $1 &rst $1\n\t&metadata $2 &r $2 &g $2 &b $2 &debug $1 &state $1';
export const CONSOLE = '|10 @Console &vector $2 &read $1 &pad $4\n\t&type $1 &write $1 &error $1';
export const SCREEN = '|20 @Screen &vector $2 &width $2 &height $2 &auto $1 &pad $1\n\t&x $2 &y $2 &addr $2 &pixel $1 &sprite $1';
export const AUDIO = '|30 @Audio0 &vector $2 &position $2 &output $1 &pad $3\n\t&adsr $2 &length $2 &addr $2 &volume $1 &pitch $1';
export const CONTROLLER = '|80 @Controller &vector $2 &button $1 &key $1';

/** the colours and the size every screen lesson starts with */
export const SETUP = `\t( four colours: paper, ink, sea, sail )
\t#f07c .System/r DEO2
\t#f0d6 .System/g DEO2
\t#f0b2 .System/b DEO2
\t( a screen 256 pixels wide, 192 high )
\t#0100 .Screen/width DEO2
\t#00c0 .Screen/height DEO2`;

export const BOAT = `( a little boat, for Hundred Rabbits )

${SYSTEM}
${SCREEN}

|0100 @on-reset ( -> )
${SETUP}
\t( the sea: fill from y=0070 down to the bottom with colour 2 )
\t#0000 .Screen/x DEO2
\t#0070 .Screen/y DEO2
\t#82 .Screen/pixel DEO
\t( the sun )
\t#00c0 .Screen/x DEO2
\t#0020 .Screen/y DEO2
\t;sun .Screen/addr DEO2
\t#4f .Screen/sprite DEO
\t( the boat: a 2 by 2 block of sprites )
\t#0070 .Screen/x DEO2
\t#0064 .Screen/y DEO2
\t;sail .Screen/addr DEO2
\t#16 .Screen/auto DEO
\t#4f .Screen/sprite DEO
\t#45 .Screen/sprite DEO
BRK

@sun 3c7e ffff ffff 7e3c
@sail 0103 070f 1f3f 7f01 80c0 8080 8080 8080
@hull 01ff 7f3f 1f00 0000 00ff fefc f800 0000
`;

export const BYTEBEAT = `( bytebeat.tal: t * ((t >> 5) | (t >> 8)), one byte per sample, to stdout
  build:  uxnasm bytebeat.tal bytebeat.rom
  play:   uxncli bytebeat.rom | head -c 128000 |
          sox -t raw -r 8000 -e unsigned -b 8 -c 1 - beat.wav )

|10 @Console &vector $2 &read $1 &pad $5 &write $1 &error $1

|0000 @t $2                       ( a 16-bit variable in the zero page )

|0100
@loop ( -- )
    .t LDZ2                       ( t )
    DUP2 #05 SFT2                 ( t  t>>5 )
    OVR2 #08 SFT2 ORA2            ( t  t>>5|t>>8 )
    MUL2 NIP                      ( low byte of the product )
    .Console/write DEO            ( out it goes )
    .t LDZ2 INC2 .t STZ2          ( t = t + 1 )
    !loop
`;

export const OS = `( my little os: a boot screen with a menu, and two apps )

${SYSTEM}
${SCREEN}
${AUDIO}
${CONTROLLER}

|0000
\t@app $1      ( which program is running: 0 the menu, 1 draw, 2 tone )
\t@choice $1   ( which menu item the arrow points at: 0 or 1 )
\t@ink $1      ( the sprite byte draw-text uses )
\t@pen &x $2 &y $2

|0100 @on-reset ( -> )
${SETUP}
\t( a voice for the tone app: a waveform, an envelope, loud )
\t;wave .Audio0/addr DEO2
\t#0010 .Audio0/length DEO2
\t#0124 .Audio0/adsr DEO2
\t#ff .Audio0/volume DEO
\t( from now on, every key and button calls on-controller )
\t;on-controller .Controller/vector DEO2
\tmenu
BRK

( ---------------------------------------------- the event loop )
( varvara calls this whenever a key or button goes down or up.
  it looks at which program is running and hands the event on. )

@on-controller ( -> )
\t.Controller/key DEI #1b EQU ?go-home
\t.app LDZ #01 EQU ?draw-key
\t.app LDZ #02 EQU ?tone-key
\t!menu-key

@go-home ( -> )
\t#00 .app STZ
\tmenu
BRK

( ---------------------------------------------- the menu )

@menu ( -- )
\tclear
\t#0020 .Screen/x DEO2 #0020 .Screen/y DEO2
\t;title #4f draw-text
\t#0030 .Screen/x DEO2 #0040 .Screen/y DEO2
\t;item-draw #45 draw-text
\t#0030 .Screen/x DEO2 #0050 .Screen/y DEO2
\t;item-tone #45 draw-text
\t( the arrow: y = 0040 + choice * 10 )
\t#0020 .Screen/x DEO2
\t.choice LDZ #40 SFT #40 ADD #00 SWP .Screen/y DEO2
\t;arrow .Screen/addr DEO2
\t#4f .Screen/sprite DEO
\tJMP2r

@menu-key ( -> )
\t.Controller/button DEI #10 AND ?&up
\t.Controller/button DEI #20 AND ?&down
\t.Controller/key DEI #0d EQU ?&start
\t.Controller/button DEI #01 AND ?&start
\tBRK
\t&up #00 .choice STZ menu BRK
\t&down #01 .choice STZ menu BRK
\t&start .choice LDZ ?start-tone
\t!start-draw

( ---------------------------------------------- app 1: draw )

@start-draw ( -> )
\t#01 .app STZ
\tclear
\t#0010 .Screen/x DEO2 #0010 .Screen/y DEO2
\t;help-draw #45 draw-text
\t#0080 .pen/x STZ2 #0060 .pen/y STZ2
BRK

@draw-key ( -> )
\t.Controller/button DEI
\tDUP #10 AND #00 EQU ?{ .pen/y LDZ2 #0001 SUB2 .pen/y STZ2 }
\tDUP #20 AND #00 EQU ?{ .pen/y LDZ2 INC2 .pen/y STZ2 }
\tDUP #40 AND #00 EQU ?{ .pen/x LDZ2 #0001 SUB2 .pen/x STZ2 }
\t#80 AND #00 EQU ?{ .pen/x LDZ2 INC2 .pen/x STZ2 }
\t.pen/x LDZ2 .Screen/x DEO2
\t.pen/y LDZ2 .Screen/y DEO2
\t#01 .Screen/pixel DEO
BRK

( ---------------------------------------------- app 2: tone )

@start-tone ( -> )
\t#02 .app STZ
\tclear
\t#0010 .Screen/x DEO2 #0010 .Screen/y DEO2
\t;help-tone #45 draw-text
BRK

@tone-key ( -> )
\t#00
\t&find ( i )
\t\tDUP #00 SWP ;keys ADD2 LDA
\t\t.Controller/key DEI EQU ?&found
\t\tINC DUP #08 LTH ?&find
\tPOP
BRK
\t&found ( i )
\t\tDUP #00 SWP ;scale ADD2 LDA .Audio0/pitch DEO
\t\tdraw-bar
BRK

@draw-bar ( i -- )
\t( wipe the old bar, then draw a new one above the key you pressed )
\t#0000 .Screen/x DEO2 #0050 .Screen/y DEO2
\t#80 .Screen/pixel DEO
\t#18 MUL #18 ADD #00 SWP .Screen/x DEO2
\t#0060 .Screen/y DEO2
\t;block .Screen/addr DEO2
\t#31 .Screen/auto DEO
\t#0a .Screen/sprite DEO
\t#0a .Screen/sprite DEO
\tJMP2r

( ---------------------------------------------- drawing words )

@clear ( -- )
\t#0000 DUP2 .Screen/x DEO2 .Screen/y DEO2
\t#80 .Screen/pixel DEO ( fill the background with colour 0 )
\t#c0 .Screen/pixel DEO ( and wipe the foreground )
\tJMP2r

@draw-text ( str* ink -- )
\t.ink STZ
\t#01 .Screen/auto DEO ( after each sprite, move right 8 )
\t&while
\t\tLDAk draw-char
\t\tINC2 LDAk ?&while
\tPOP2
\tJMP2r

@draw-char ( c -- )
\t#60 SUB DUP #1b LTH ?{ POP #00 } ( a-z become 1-26, anything else the blank )
\t#00 SWP #30 SFT2 ;font ADD2 .Screen/addr DEO2
\t.ink LDZ .Screen/sprite DEO
\tJMP2r

( ---------------------------------------------- data )

@title "my 20 "little 20 "os 00
@item-draw "draw 00
@item-tone "tone 00
@help-draw "arrows 20 "draw 20 20 "esc 20 "home 00
@help-tone "play 20 "a 20 "s 20 "d 20 "f 20 "g 20 "h 20 "j 20 "k 00
@keys "asdfghjk
@scale 3c 3e 40 41 43 45 47 48
@wave 0020 4060 80a0 c0e0 ffe0 c0a0 8060 4020
@arrow 0020 3038 3c38 3020
@block ffff ffff ffff ffff
${fontTal()}
`;
