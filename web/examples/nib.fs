\ nib.fs: an imaginary 8-bit stack computer and its assembler, in Forth.
\ run:  gforth nib.fs arp.nib arp.wav
require wav.fs

\ ============================================================ THE MACHINE
create mem 256 allot                       \ all of memory: 256 bytes
create stk 256 cells allot  variable sp    \ nib's own data stack
variable pc   variable clock   variable running

: push ( n -- )  255 and  sp @ cells stk + !  1 sp +! ;   \ wraps at 256
: pop ( -- n )  -1 sp +!  sp @ cells stk + @ ;
: fetch ( -- byte )  pc @ mem + c@  pc @ 1+ 255 and pc ! ;
: flag ( f -- 0|1 )  0<> 1 and ;                          \ Forth true is -1

: device ( value port -- )
    case
        0 of  ." [console] " . cr     endof
        1 of  clock @ swap note-at    endof   \ voice: play a note
        2 of  clock +!                endof   \ clock: wait n ticks
        nip
    endcase ;

: cycle ( -- )                             \ FETCH, DECODE, EXECUTE
    fetch case
     0 of  running off                          endof  \ BRK
     1 of  fetch push                           endof  \ LIT
     2 of  pop pop + push                       endof  \ ADD
     3 of  pop pop swap - push                  endof  \ SUB
     4 of  pop pop * push                       endof  \ MUL
     5 of  pop pop = flag push                  endof  \ EQU
     6 of  pop pop swap < flag push             endof  \ LTH
     7 of  pop dup push push                    endof  \ DUP
     8 of  pop drop                             endof  \ POP
     9 of  pop pop swap push push               endof  \ SWP
    10 of  pop pc !                             endof  \ JMP
    11 of  pop pop if pc ! else drop then       endof  \ JCN
    12 of  pop mem + c@ push                    endof  \ LDA
    13 of  pop pop swap mem + c!                endof  \ STA
    14 of  pop pop swap device                  endof  \ OUT
    15 of  pop pop swap ?dup if mod else drop 0 then push endof  \ MOD
    endcase ;

: run ( -- )
    0 pc !  0 sp !  0 clock !  running on
    100000 0 do  running @ 0= if leave then  cycle  loop ;

\ ============================================================ THE ASSEMBLER
: names ( -- addr u )  s" BRKLITADDSUBMULEQULTHDUPPOPSWPJMPJCNLDASTAOUTMOD" ;
: opcode? ( addr u -- n true | false )
    dup 3 <> if 2drop false exit then
    16 0 do
        2dup names drop i 3 * + 3 compare 0= if 2drop i true unloop exit then
    loop 2drop false ;

variable addr   variable pass   variable comment
wordlist constant labels                  \ the symbol table is a Forth wordlist

: byte, ( b -- )  addr @ mem + c!  1 addr +! ;
: hex>n ( addr u -- n )
    base @ >r hex  0. 2swap >number 2drop d>s  r> base ! ;
: label ( addr u -- )                     \ @name: remember this address
    pass @ 1 = if
        get-current >r  labels set-current
        nextname addr @ constant
        r> set-current
    else 2drop then ;
: label@ ( addr u -- n )                  \ ;name: look up an address
    labels search-wordlist if execute else 0 then ;

: assemble-word ( addr u -- )
    2dup s" (" compare 0= if 2drop  1 comment +! exit then
    2dup s" )" compare 0= if 2drop -1 comment +! exit then
    comment @ if 2drop exit then
    over c@ case
        [char] @ of  1 /string label                 endof
        [char] # of  1 byte,  1 /string hex>n byte,  endof
        [char] ; of  1 byte,  1 /string label@ byte, endof
        >r  2dup opcode? if nip nip byte, else hex>n byte, then  r>
    endcase ;

\ ------------------------------------------------------------ the lexer
: skip-space ( addr u -- addr' u' )
    begin dup if over c@ bl <= else false then while 1 /string repeat ;
: next-word ( addr u -- addr' u' word-addr word-u )
    skip-space over >r
    begin dup if over c@ bl > else false then while 1 /string repeat
    over r@ -  r> swap ;

: assemble-pass ( addr u n -- )
    pass !  0 addr !  0 comment !
    begin next-word dup while assemble-word repeat 2drop 2drop ;
: assemble ( filename-addr u -- )
    slurp-file  2dup 1 assemble-pass  2 assemble-pass ;   \ two passes

: .rom ( -- )
    ." assembled " addr @ . ." bytes: "
    base @ hex  addr @ 0 do mem i + c@ 0 <# # # #> type space loop  base ! cr ;

\ ============================================================ MAIN
: main ( -- )
    next-arg dup 0= if 2drop ." usage: gforth nib.fs program.nib [out.wav]" cr bye then
    assemble .rom  run  .events
    next-arg dup if  clock @ ticks !  render  else 2drop then  bye ;
main
