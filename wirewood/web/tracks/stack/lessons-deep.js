// stack, the deep chapter: Forth all the way down.
//
// Six lessons after "inside pebble.fs". They run on real gforth (the `deep` bench: memory cells,
// a probe that runs the learner's words with numbers they haven't seen, a measured WAV) and, for
// the last one, on a Forth core the learner writes in JavaScript (the `core` bench, corevm.js).
// No DOM in here: tests/stack-deep.test.mjs imports this file and runs every solution in node.
import { euclid, ticksOf } from './gforth.js';
import { parseWav } from './wav.js';
import { peak, rms, freqOf, harmonics, pitches } from './measure.js';
import { judgeCore } from './corevm.js';

const F = String.raw;                       // Forth is full of backslashes: write it as it is
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const gfFailed = r => r.ok === false ? (r.error ? 'gforth stopped: ' + r.error : 'gforth stopped with an error.') : null;
const has = (r, n) => new RegExp(`(^|\\s)${n}(\\s|$)`).test(r.text || '');

/** the usual check: the program ran, and the probe (the step's own extra Forth) printed exactly `want` */
function probeIs(r, want, missing, wrong) {
  const e = gfFailed(r);
  if (e) return e;
  const p = r.probe;
  if (!p || !p.ok) return missing + (p && p.error ? ` (When the check tried your word, gforth said: ${p.error}.)` : '');
  const got = p.words.join(' ');
  if (got === want) return true;
  return (typeof wrong === 'function' ? wrong(p.words) : wrong) || `The check ran <code>${p.code.split('\n').pop()}</code> and got <code>${got || 'nothing'}</code>; it should be <code>${want}</code>.`;
}

/** the sound a step wrote, read back from out.wav */
function heard(r) {
  if (!r.wav) return null;
  const w = parseWav(r.wav);
  return w.ok ? w : null;
}

// ------------------------------------------------------------------ the sound lesson's shared Forth
const WAV_WORDS = F`require wav.fs            \ for sr (22050 samples a second), wav-header and bytes

\ run a word once for every sample; write what it leaves (-32768..32767) to out.wav
: sound>wav ( xt n -- )
    total !                                        \ wav-header reads the length from total
    s" out.wav" w/o bin create-file throw fid !
    wav-header
    total @ 0 do  dup execute  2 bytes  loop  drop
    fid @ close-file throw ;
`;
const PHASE_WORDS = F`
variable phase            \ where we are in the cycle: 0 .. 65535
variable inc              \ how far the phase moves on every sample
: hz ( f -- )       65536 sr */  inc ! ;
: advance ( -- p )  phase @  dup inc @ +  65535 and  phase ! ;
`;
const HALF = F`
\ half a sine wave out of whole numbers: Bhaskara's rule, from the 7th century
: half ( p -- s )         \ p = 0..128 across the half cycle;  s = 0 .. 32767 .. 0
    128 over - *  >r   r@ 16 *  32767  81920 r> 4 * -  */ ;
`;
const SINE_WORDS = HALF + F`
create sine  256 cells allot
: fill-sine ( -- )
    128 0 do  i half  dup sine i cells + !  negate sine i 128 + cells + !  loop ;
fill-sine
: sin@ ( phase -- s )  8 rshift  cells sine +  @ ;     \ the top 8 bits of the phase pick the cell
`;
const ENV_WORDS = F`
variable amp              \ how loud right now: 0 .. 32767
: env ( -- a )      amp @  dup 32760 32768 */  amp ! ;
: voice ( -- sample )  advance sin@  env  32768 */ ;
`;

// ------------------------------------------------------------------ the engine lesson's JavaScript, grown step by step
const CORE_HEAD = `// m.mem  the memory: one array of cells        m.ip  the cell of the thread to read next
// m.w    the word that is running right now   m.s   the stack       m.r   the return stack

`;
const NEXT = `function next() {
  m.w = m.mem[m.ip];        // the address of the word to run
  m.ip = m.ip + 1;          // the thread moves on
  m.mem[m.w]();             // run the code in that word's first cell
}
`;
const LIT = `
// lit is what the compiler puts in front of a number. When lit runs, ip is pointing at
// the number itself: push it, and step over it so next() doesn't try to run it.
function lit() {
  m.s.push(m.mem[m.ip]);
  m.ip = m.ip + 1;
}
`;
const COLON = `
// docol is the code in the first cell of every word made with a colon
function docol() {
  m.r.push(m.ip);           // remember where the caller's thread had got to
  m.ip = m.w + 1;           // carry on in this word's own body, one cell after its code field
}

// exit is the last cell of every colon word
function exit() {
  m.ip = m.r.pop();         // back to the caller's thread
}
`;
const JUMPS = `
// branch: the cell after it holds an address; go there
function branch() {
  m.ip = m.mem[m.ip];
}

// zbranch (Forth calls it 0branch): take a flag off the stack; jump only if it is 0
function zbranch() {
  if (m.s.pop() === 0) m.ip = m.mem[m.ip];
  else m.ip = m.ip + 1;     // not jumping: step over the address
}
`;
const OUTER = `
// the outer interpreter: called once for every word of the text
function interpret(tok) {
  const e = m.find(tok);                    // { xt, immediate } if the dictionary has it
  if (e) {
    if (m.compiling && !e.immediate) m.comma(e.xt);    // inside : ... ; an ordinary word is compiled
    else m.run(e.xt);                                   // anything else runs right now
  } else {
    const n = Number(tok);
    if (Number.isNaN(n)) throw new Error(tok + ' ?');
    if (m.compiling) { m.comma(m.xt('lit')); m.comma(n); }   // compile: lit, then the number
    else m.s.push(n);
  }
}
`;

const pitchClasses = ev => new Set(ev.map(e => ((e.note % 12) + 12) % 12)).size;

export const deepLessons = [
  // ------------------------------------------------------------------ 10
  {
    id: 'memory', title: 'memory, cell by cell', minutes: 18, bench: 'deep', lang: 'forth',
    chapter: 'all the way down', chapterNote: 'memory, words that make words, the compiler, sound from whole numbers, and the engine underneath',
    blurb: 'here, allot, bytes, and what a dictionary entry really is',
    steps: [
      {
        say: F`<p>In lesson 6 you made a list with <code>create</code> and commas. This chapter goes underneath
          that, and everything in it runs on real gforth.</p>
          <p>Forth's memory is one long strip of bytes, and there is one marker on it: <code>here</code>, the
          address of the first free byte. That is the whole memory manager.</p>
          <ul><li><code>here ( -- addr )</code> leaves that address.</li>
          <li><code>, ( n -- )</code> writes n at <code>here</code> and moves <code>here</code> on by one <b>cell</b>.</li></ul>
          <p>It is like typing at the end of a document: <code>here</code> is the cursor, comma types a number.
          The bench now draws the cells this step watches, so you can see what landed.</p>`,
        task: `The two addresses are left on the stack. Subtract them and print the answer: how many bytes did three commas use?`,
        code: F`here                     \ the address of the next free byte, left on the stack
10 ,  20 ,  30 ,         \ three numbers go into memory, one after another
here                     \ here has moved on

\ both addresses are on the stack now: newer on top
`,
        watch: { code: 'here 3 cells - 3', title: 'the three cells just before here' },
        check: r => gfFailed(r) || (has(r, 24) ? true : has(r, -24) ? 'Nearly: that is old minus new. Swap them first.' : 'Take the old address from the new one (swap -) and print it with .'),
        hints: ['The older address is underneath. <code>swap -</code> gives new minus old.', F`<code>swap - . cr</code>`],
        solution: F`here                     \ the address of the next free byte, left on the stack
10 ,  20 ,  30 ,         \ three numbers go into memory, one after another
here                     \ here has moved on

\ both addresses are on the stack now: newer on top
swap - . cr
`,
      },
      {
        say: F`<p>24 bytes: a cell is 8 bytes on this Mac, which is why you write <code>3 cells</code> and not 24.
          On a small chip a cell may be 2 or 4 bytes, and <code>cells</code> keeps your code right there too.</p>
          <p><code>allot ( n -- )</code> just moves <code>here</code> on by n bytes: room reserved, nothing written.
          So a table you will fill in later is:</p>
          <pre>create hits  16 cells allot</pre>
          <p>Two things to know. <code>allot</code> does not clean: <code>erase ( addr n -- )</code> writes n zero
          bytes. And <code>!</code> works on any address you can work out:</p>
          <pre>1  hits 4 cells +  !        \ a 1 into cell 4 of hits</pre>`,
        task: `Write <code>hit!</code> so it puts a 1 into cell <code>i</code> of <code>hits</code>. The loop under it then marks steps 0, 4, 8 and 12.`,
        code: F`create hits  16 cells allot        \ room for 16 numbers: one bar of 16th notes
hits 16 cells erase                \ allot doesn't clean; erase fills with zeros

: hit! ( i -- )                    \ put a 1 in cell i of hits
    drop ;                         \ <- yours

: four ( -- )  16 0 do  i hit!  4 +loop ;      \ steps 0 4 8 12
four
`,
        watch: 'hits 16',
        probe: F`: %sum ( -- n )  0  16 0 do  hits i cells + @ +  loop ;
%sum .  7 hit!  hits 7 cells + @ .  hits 6 cells + @ .  %sum .`,
        check: r => probeIs(r, '4 1 0 5', 'Keep the words <code>hits</code> and <code>hit!</code>.',
          w => w[0] === '0' ? 'Nothing was stored yet: <code>hit!</code> has to work out the address (i cells hits +) and store a 1 there.' : null),
        hints: ['The address of cell i is <code>cells hits +</code>.', F`<code>!</code> wants the number under the address: <code>cells hits +  1 swap !</code>`],
        solution: F`create hits  16 cells allot        \ room for 16 numbers: one bar of 16th notes
hits 16 cells erase                \ allot doesn't clean; erase fills with zeros

: hit! ( i -- )                    \ put a 1 in cell i of hits
    cells hits +  1 swap ! ;

: four ( -- )  16 0 do  i hit!  4 +loop ;      \ steps 0 4 8 12
four
`,
      },
      {
        say: F`<p>A cell is 8 bytes, and you can reach each one. <code>c@</code> and <code>c!</code> fetch and
          store a single <b>byte</b> (c is for character); <code>c,</code> is comma for one byte.</p>
          <p>Which byte of a number comes first in memory? Run the first two lines and see: 258 is
          1 × 256 + 2, and the 2 comes first. Low byte first is called <b>little-endian</b>. This Mac does it,
          and so does every WAV file: it is why your guide's wav.fs has a word <code>le!</code> that writes
          a number one byte at a time, low byte first.</p>
          <p>Reading one back is your job. Below are the first eight bytes wav.fs writes after
          <code>fmt </code> in a WAV header.</p>`,
        task: `Write <code>le16@</code>: read the byte at the address, and the byte after it, and put them together (the second one counts 256 times).`,
        code: F`create box  258 ,                 \ 258 = 1 * 256 + 2
box c@ .  box 1+ c@ .  cr         \ the first two bytes of that cell

\ the start of a WAV file's "fmt " chunk, as wav.fs writes it
create header   1 c, 0 c,   1 c, 0 c,   34 c, 86 c, 0 c, 0 c,
\               format 1    1 channel   the sample rate (4 bytes)

: le16@ ( addr -- n )             \ read a 2-byte little-endian number
    drop 0 ;                      \ <- yours

header le16@ .   header 4 + le16@ .  cr
`,
        watch: { code: 'header 8', bytes: true, title: 'header' },
        probe: F`create %b  52 c, 18 c, 255 c, 255 c,
%b le16@ .  %b 2 + le16@ .  header 4 + le16@ .`,
        check: r => probeIs(r, '4660 65535 22050', 'Keep the words <code>header</code> and <code>le16@</code>.',
          w => w[0] === '13330' ? 'The bytes are the wrong way round: the first byte is the low one, the second counts 256 times.' : null),
        hints: ['You need the address twice: <code>dup c@</code> reads the first byte and keeps the address.', F`<code>dup c@  swap 1+ c@  256 *  +</code>`],
        solution: F`create box  258 ,                 \ 258 = 1 * 256 + 2
box c@ .  box 1+ c@ .  cr         \ the first two bytes of that cell

\ the start of a WAV file's "fmt " chunk, as wav.fs writes it
create header   1 c, 0 c,   1 c, 0 c,   34 c, 86 c, 0 c, 0 c,
\               format 1    1 channel   the sample rate (4 bytes)

: le16@ ( addr -- n )             \ read a 2-byte little-endian number
    dup c@  swap 1+ c@  256 *  + ;

header le16@ .   header 4 + le16@ .  cr
`,
      },
      {
        say: `<p>34 + 86 × 256 is 22050: the sample rate, read out of raw bytes. Now the thing about this
          memory that bites everybody once.</p>`,
        quiz: { q: F`<code>create a  3 cells allot</code> gives you cells 0, 1 and 2. What does <code>a 3 cells + @ .</code> do?`,
          options: ['It prints whatever lives just past the table: Forth does not check', 'gforth stops with an "index out of range" error', 'It always prints 0'], answer: 0,
          why: 'Yes. <code>@</code> is one machine instruction: fetch from this address. Nothing knows where your table ends. Cell 3 is simply the next thing in the strip: whatever gets put there next.',
          wrong: { 1: 'There is no such check. An address is just a number, and @ fetches from any address that exists.',
            2: 'It may well print 0 if nothing has been put there yet. Define one more word and it will be part of that word.' } },
      },
      {
        say: F`<p>So here is the bug you will meet. One voice's settings are kept side by side: four
          envelope levels, then its pitch. Words like <code>slot</code> and <code>pitch</code> that turn a
          name into an address are how Forth makes a record (what C calls a struct).</p>
          <p>Run it. The pitch was 440 and nobody stored anything into <code>pitch</code>. Look at the
          memory on the right: five cells, and you can see where each number went.</p>`,
        task: `Find out why the pitch changed, and fix <code>ramp</code> so the four levels are 100 90 80 70 and the pitch stays 440.`,
        code: F`\ one voice's settings, side by side in memory: four envelope levels, then its pitch
create settings   4 cells allot   440 ,
settings 4 cells erase

: slot  ( i -- addr )  cells settings + ;        \ the address of envelope level i
: pitch ( -- addr )    settings 4 cells + ;      \ the address of the pitch

: ramp ( -- )                                    \ levels 100 90 80 70
    4 0 do  100 i 10 * -  i 1+ slot !  loop ;
ramp

pitch @ .  cr                                    \ should still say 440
`,
        watch: 'settings 5',
        probe: F`440 pitch !  ramp  0 slot @ .  1 slot @ .  2 slot @ .  3 slot @ .  pitch @ .`,
        check: r => probeIs(r, '100 90 80 70 440', 'Keep the words <code>slot</code>, <code>pitch</code> and <code>ramp</code>.',
          w => w[4] !== '440' ? `After <code>ramp</code> the pitch is ${w[4]}: something still writes into the fifth cell. Which values of <code>i</code> reach <code>slot</code>?` : 'The pitch is safe now, but the four levels should be 100 90 80 70, starting at slot 0.'),
        hints: ['Count the slots the loop writes to: i is 0 1 2 3, so <code>i 1+</code> is 1 2 3 4. There is no slot 4.', 'Slot 4 is the fifth cell: the pitch. Take out the <code>1+</code>.'],
        solution: F`\ one voice's settings, side by side in memory: four envelope levels, then its pitch
create settings   4 cells allot   440 ,
settings 4 cells erase

: slot  ( i -- addr )  cells settings + ;        \ the address of envelope level i
: pitch ( -- addr )    settings 4 cells + ;      \ the address of the pitch

: ramp ( -- )                                    \ levels 100 90 80 70
    4 0 do  100 i 10 * -  i slot !  loop ;
ramp

pitch @ .  cr                                    \ should still say 440
`,
      },
      {
        say: F`<p>Where do the <i>names</i> live? In the same strip. Every word is an <b>entry</b>:</p>
          <pre>[ link to the entry before ][ name ][ code field ][ body ... ]</pre>
          <ul><li><code>thing</code> (a created word) leaves the address of its <b>body</b>.</li>
          <li><code>' thing</code> (tick) leaves its <b>execution token</b>, or xt: the address of the code
          field, which says what kind of word it is. <code>&gt;body</code> goes from xt to body.</li>
          <li><code>latest</code> leaves the newest entry (its "name token");
          <code>name&gt;string</code> gives its name as text, and <code>type</code> prints text.</li>
          <li>The cell <i>at</i> an entry holds the entry made before it.</li></ul>
          <p>So the dictionary is a chain, newest first, and looking a word up means walking it. (gforth
          keeps a faster index beside the chain, but the chain is the truth.) That is why a new word can
          hide an old one with the same name while older words keep using the old one: the trick lesson 9
          played on nib.fs.</p>`,
        task: `Write <code>walk ( n -- )</code>: print the names of the n newest entries, newest first. Then run <code>4 walk</code>.`,
        code: F`create thing  7 ,
' thing >body  thing =  .  cr          \ -1 (true): >body turns the xt into the body's address
' thing >body  ' thing  -  .  cr       \ how far apart they are, in bytes

: .name ( nt -- )  name>string type space ;

: kick ;   : snare ;   : hat ;         \ three small entries
latest .name  cr                       \ the newest entry: hat

\ : walk ( n -- )  ... ;      <- yours. Start from  latest ; print its name ;
\                                then  @  gives the entry before it. n times.
`,
        probe: F`: %a ;  : %b ;
3 walk`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const p = r.probe;
          if (!p || !p.ok) return 'Define <code>walk ( n -- )</code>.' + (p && p.error ? ` (When the check tried it, gforth said: ${p.error}.)` : '');
          const w = p.words;                               // the check made two entries, %a then %b, and ran 3 walk
          if (w.length !== 3) return `<code>3 walk</code> should print three names; it printed ${w.length}.`;
          return w[0] === '%b' && w[1] === '%a' ? true : 'The names should come newest first: start at <code>latest</code>, and step back with <code>@</code>.';
        },
        hints: ['Keep the entry on the stack through the loop: <code>latest swap 0 ?do ... loop drop</code>.', F`Inside the loop: <code>dup .name  @</code>`],
        solution: F`create thing  7 ,
' thing >body  thing =  .  cr          \ -1 (true): >body turns the xt into the body's address
' thing >body  ' thing  -  .  cr       \ how far apart they are, in bytes

: .name ( nt -- )  name>string type space ;

: kick ;   : snare ;   : hat ;         \ three small entries
latest .name  cr                       \ the newest entry: hat

: walk ( n -- )  latest swap 0 ?do  dup .name  @  loop drop ;
4 walk cr
`,
      },
    ],
    outro: F`One strip of memory, one marker, and entries chained together. Open pebble.fs again: <code>create voices 8 cells allot</code> and wav.fs's <code>create events max-events 2* cells allot</code> (two cells an event) are tables you could now have written.`,
  },

  // ------------------------------------------------------------------ 11
  {
    id: 'defining', title: 'words that make words', minutes: 18, bench: 'deep', lang: 'forth',
    blurb: 'create ... does>: your own constant, array and scale',
    steps: [
      {
        say: F`<p><code>create</code> reads the name that follows it <i>when it runs</i>. Put it inside a colon
          definition and it runs when your word runs. Your word is then a <b>defining word</b>: a word that
          makes words, as <code>variable</code> does.</p>
          <pre>: table ( n "name" -- )  create ... ;
16 table hits</pre>
          <p><code>"name"</code> in the stack comment is how Forth people write "this word also takes the next
          word of the text as a name".</p>
          <p>Keep two moments apart. When <code>table</code> is <b>compiled</b>, nothing is created. When
          <code>16 table hits</code> <b>runs</b>, an entry called hits appears and the rest of
          <code>table</code> lays down its data.</p>`,
        task: `Finish <code>table</code>: after <code>create</code>, comma a 0 into memory n times.`,
        code: F`\ a defining word: it makes a new word with n zeroed cells after it
: table ( n "name" -- )
    create
    drop ;                   \ <- yours: n times, comma a 0

8 table steps
5  steps 2 cells +  !        \ steps is used like any created word
steps 2 cells + @ .  cr
`,
        watch: 'steps 8',
        probe: F`here  3 table %t  here swap - .  here %t - .  %t @  %t cell+ @ +  %t 2 cells + @ + .`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const p = r.probe;
          if (!p || !p.ok) return 'Keep the word <code>table</code>.';
          const w = p.words;
          return w[1] === '24' && w[2] === '0' ? true : w[1] === '0' ? '<code>3 table x</code> made the name but no cells after it: comma a 0 three times (<code>0 ?do 0 , loop</code>).' : `<code>3 table x</code> should leave exactly 3 zeroed cells (24 bytes) after x; it left ${w[1]} bytes.`;
        },
        hints: [F`A loop that runs n times: <code>0 ?do ... loop</code> (<code>?do</code> so that 0 table makes no cells).`, F`<code>create  0 ?do  0 ,  loop ;</code>`],
        solution: F`\ a defining word: it makes a new word with n zeroed cells after it
: table ( n "name" -- )
    create
    0 ?do  0 ,  loop ;

8 table steps
5  steps 2 cells +  !        \ steps is used like any created word
steps 2 cells + @ .  cr
`,
      },
      {
        say: F`<p>Every word made by <code>create</code> does the same thing: it leaves its address.
          <code>does&gt;</code> lets a defining word say what its children do instead:</p>
          <pre>: const ( n "name" -- )  create ,  does> ( addr -- n )  @ ;</pre>
          <p>There are three moments now:</p>
          <ol><li><code>const</code> is compiled.</li>
          <li><code>60 const middle-c</code> runs the part <i>before</i> <code>does&gt;</code>: it makes the
          entry and commas the 60 in.</li>
          <li><code>middle-c</code> runs: its address goes on the stack as usual, and then the part
          <i>after</i> <code>does&gt;</code> runs on it.</li></ol>
          <p>It is the closest thing Forth has to a CSS class: the data is laid down once per word, the
          behaviour is written once and shared by every word the definer makes. gforth's own
          <code>constant</code> is this, to the letter.</p>`,
        task: `Add the <code>does&gt;</code> part to <code>const</code>, so <code>middle-c</code> leaves 60 and not an address.`,
        code: F`: const ( n "name" -- )
    create ,
    ;                         \ <- before the ; add  does>  and what every const should do with its address

60 const middle-c
middle-c 12 + .  cr           \ should print 72
`,
        probe: F`77 const %k  %k 1+ .  %k %k + .`,
        check: r => probeIs(r, '78 154', 'Keep the word <code>const</code>.', 'A word made by <code>const</code> still leaves its address. After <code>does&gt;</code>, fetch what is stored there: <code>@</code>.'),
        hints: [F`<code>create ,  does> @ ;</code>`],
        solution: F`: const ( n "name" -- )
    create ,
  does> ( addr -- n )
    @ ;

60 const middle-c
middle-c 12 + .  cr           \ should print 72
`,
      },
      {
        say: F`<p>Now a definer that earns its keep. All that <code>cells hits +</code> from the last lesson
          can live in one place:</p>
          <pre>8 array levels
100 3 levels !        \ levels takes an index and leaves that cell's address
3 levels @ .</pre>
          <p>When a child of a <code>does&gt;</code> word runs, its own address arrives <i>on top</i> of
          whatever was already on the stack. So inside the <code>does&gt;</code> part the stack is
          <code>( i addr )</code>.</p>`,
        task: `Write the <code>does&gt;</code> part of <code>array</code>: from <code>( i addr )</code> leave the address of cell i.`,
        code: F`: array ( n "name" -- )
    create  cells allot
  does> ( i addr -- addr' )
    nip ;                      \ <- yours (nip is wrong: it ignores i)

8 array levels
100 0 levels !    64 3 levels !
3 levels @ .  0 levels @ .  cr
`,
        watch: { code: '0 levels 8', title: 'levels' },
        probe: F`4 array %a   11 0 %a !   22 3 %a !   0 %a @  3 %a @ + .   3 %a 0 %a - .`,
        check: r => probeIs(r, '33 24', 'Keep the word <code>array</code>.', 'Cell 3 of an array should be 24 bytes after cell 0, and hold its own number. From <code>( i addr )</code>: i first, turned into bytes, then added.'),
        hints: [F`<code>swap</code> brings i to the top; <code>cells</code> turns it into bytes.`, F`<code>does>  swap cells + ;</code>`],
        solution: F`: array ( n "name" -- )
    create  cells allot
  does> ( i addr -- addr' )
    swap cells + ;

8 array levels
100 0 levels !    64 3 levels !
3 levels @ .  0 levels @ .  cr
`,
      },
      {
        say: `<p>One place to get the address means one place to add a safety check later, for every array at
          once. First, be sure of the three moments.</p>`,
        quiz: { q: F`In <code>: array  create cells allot  does> swap cells + ;</code> when does <code>cells allot</code> run?`,
          options: ['Each time array makes a word: once per array', 'Once, when array itself is compiled', 'Every time a word like levels is used'], answer: 0,
          why: 'Yes. Before does&gt; is the building part: it runs when <code>8 array levels</code> runs, and reserves that array\'s 8 cells. After does&gt; is the part every use of <code>levels</code> runs.',
          wrong: { 1: 'Compiling array only writes its recipe down. No memory is reserved until array runs.', 2: 'That would reserve fresh memory on every use. Using levels runs only the part after does&gt;.' } },
      },
      {
        say: F`<p>Now one of your own, and a musical one. A scale is a count and a list of semitones:</p>
          <pre>7 scale: major   0 , 2 , 4 , 5 , 7 , 9 , 11 ,</pre>
          <p><code>scale:</code> makes the entry and stores the 7; the commas after it lay the notes down
          behind it. What makes it worth having is the <code>does&gt;</code> part: give <code>major</code> any
          scale <b>degree</b> and it answers in semitones, going up an octave each time it runs off the end.
          Degree 7 is 12, degree 9 is 16, degree -1 is -1.</p>
          <p>The first line is written for you. <code>/mod</code> divides and leaves both the remainder
          and the quotient, and gforth rounds down, so a negative degree lands in the octave below
          by itself.</p>`,
        task: `Finish the <code>does&gt;</code> part: the answer is octave × 12, plus note number <code>step</code> of the scale (the notes start one cell after the count).`,
        code: F`: scale: ( k "name" -- )
    create ,                          \ cell 0: how many notes the scale has
  does> ( degree addr -- semitones )
    tuck @ /mod                       \ ( addr step octave )   split the degree by the count
    2drop drop 0 ;                    \ <- yours

7 scale: major   0 , 2 , 4 , 5 , 7 , 9 , 11 ,

0 major .  2 major .  7 major .  9 major .  -1 major .  cr      \ 0 4 12 16 -1
`,
        watch: { code: "' major >body 8", title: 'major: the count, then its notes' },
        probe: F`3 scale: %s  0 , 4 , 7 ,
0 %s .  2 %s .  3 %s .  5 %s .  -1 %s .`,
        check: r => probeIs(r, '0 7 12 19 -5', 'Keep the word <code>scale:</code>.',
          w => `A three-note scale 0 4 7 should give 0 7 12 19 -5 for degrees 0 2 3 5 -1; yours gave ${w.join(' ')}.`),
        hints: [F`<code>12 *</code> makes the octave into semitones. Then get it out of the way: <code>-rot</code> leaves <code>( semis addr step )</code>.`,
          F`Note <code>step</code> lives at <code>addr + (step + 1) cells</code>: <code>1+ cells + @</code>, then <code>+</code>.`,
          F`<code>12 *  -rot  1+ cells + @  + ;</code>`],
        solution: F`: scale: ( k "name" -- )
    create ,                          \ cell 0: how many notes the scale has
  does> ( degree addr -- semitones )
    tuck @ /mod                       \ ( addr step octave )   split the degree by the count
    12 *  -rot                        \ ( semis addr step )
    1+ cells + @  + ;                 \ the note, plus the octaves

7 scale: major   0 , 2 , 4 , 5 , 7 , 9 , 11 ,

0 major .  2 major .  7 major .  9 major .  -1 major .  cr      \ 0 4 12 16 -1
`,
      },
      {
        bench: 'gforth',
        say: F`<p>Your <code>scale:</code> is real Forth, so it drops straight into pebble. Here it drives a
          voice: the tick picks the degree, and the scale word turns it into a pitch that keeps climbing
          through the octaves.</p>
          <p>pebble's own <code>list:</code> is a defining word too: it is <code>create</code> and commas,
          and <code>at</code> does by hand what a <code>does&gt;</code> part would. Yours knows about octaves,
          which <code>at</code> (it only wraps) does not.</p>`,
        task: `Make a scale of your own with at least six different notes, and play it over more than an octave. (The pentatonic below has only five.)`,
        code: F`require pebble.fs
100 bpm !   32 ticks !

: scale: ( k "name" -- )
    create ,
  does> ( degree addr -- semitones )
    tuck @ /mod  12 *  -rot  1+ cells + @  + ;

5 scale: pentatonic   0 , 3 , 5 , 7 , 10 ,

: climb  2 every if  48  t 2 / pentatonic +  note  then ;
' climb voice

play  s" out.wav" render
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const ev = r.events || [];
          if (ev.length < 8 || !r.wav) return 'Keep a voice that plays, and the last line, so out.wav is written.';
          const ps = ev.map(x => x.note);
          if (Math.max(...ps) - Math.min(...ps) <= 12) return 'Let it climb more than an octave: the degree has to go past the end of the scale.';
          return pitchClasses(ev) >= 6 ? true : `That used ${pitchClasses(ev)} different notes of the octave. Define a scale with six or more and play that one.`;
        },
        hints: [F`<code>7 scale: dorian   0 , 2 , 3 , 5 , 7 , 9 , 10 ,</code> and use <code>dorian</code> in the voice.`],
        solution: F`require pebble.fs
100 bpm !   32 ticks !

: scale: ( k "name" -- )
    create ,
  does> ( degree addr -- semitones )
    tuck @ /mod  12 *  -rot  1+ cells + @  + ;

7 scale: dorian   0 , 2 , 3 , 5 , 7 , 9 , 10 ,

: climb  2 every if  45  t 2 / dorian +  note  then ;
' climb voice

play  s" out.wav" render
`,
      },
    ],
    outro: F`create lays the data down, does> says what the children do. Half of every Forth library is this one move: a small language for declaring things.`,
  },

  // ------------------------------------------------------------------ 12
  {
    id: 'rstack', title: 'the other stack', minutes: 22, bench: 'deep', lang: 'forth',
    blurb: 'the return stack, recursion, and finding stack bugs with tests',
    steps: [
      {
        say: F`<p>Forth has a second stack. Three words move numbers to it and back:</p>
          <ul><li><code>&gt;r ( n -- )</code> "to r": takes the top of the stack and parks it there.</li>
          <li><code>r&gt; ( -- n )</code> "r from": brings it back.</li>
          <li><code>r@ ( -- n )</code> copies it back without taking it away.</li></ul>
          <p>It is for getting one number out of the way while you work on the ones beneath. Your guide's
          wav.fs does it in its byte writer:</p>
          <pre>: bytes ( n count -- )  >r buf4 r@ le!  buf4 r> fid @ write-file throw ;</pre>
          <p><code>count</code> is parked, looked at once, and taken back when it is needed. The rule:
          inside one definition, every <code>&gt;r</code> needs its <code>r&gt;</code>. You are about to see why.</p>`,
        task: `Write <code>clamp</code>: keep n between lo and hi. Park hi, let <code>max</code> deal with lo, bring hi back for <code>min</code>.`,
        code: F`: clamp ( n lo hi -- n' )         \ keep n between lo and hi
    drop drop ;                   \ <- yours

60 0 127 clamp .   200 0 127 clamp .   -5 0 127 clamp .  cr      \ 60 127 0
`,
        probe: F`5 0 10 clamp .  -3 0 10 clamp .  99 0 10 clamp .  7 7 7 clamp .  depth .`,
        check: r => probeIs(r, '5 0 10 7 0', 'Keep the word <code>clamp</code>.'),
        hints: [F`<code>max</code> keeps the bigger of two, so <code>n lo max</code> can't go below lo.`, F`<code>>r max r> min ;</code>`],
        solution: F`: clamp ( n lo hi -- n' )         \ keep n between lo and hi
    >r max r> min ;

60 0 127 clamp .   200 0 127 clamp .   -5 0 127 clamp .  cr      \ 60 127 0
`,
      },
      {
        say: F`<p>Why is it called the <b>return</b> stack? Because Forth uses it too. When a word calls
          another word, Forth pushes "where to carry on afterwards" on the return stack, and
          <code>;</code> pops it to get back. Calls inside calls stack up their return addresses there.</p>
          <p>That is why <code>&gt;r</code> and <code>r&gt;</code> must pair up before the <code>;</code>:
          otherwise <code>;</code> finds your number where its way home should be.</p>
          <p>It also means a word can change where it returns to. If a word throws away its own return
          address with <code>r&gt; drop</code>, then at its <code>;</code> the next address on the pile is used:
          it returns to its caller's caller. The caller simply stops at that point.</p>`,
        task: `Write <code>bail-if ( flag -- )</code>: when the flag is true, the word that called it stops right there. When false, nothing happens.`,
        code: F`\ bail-if: when the flag is true, the word that CALLED bail-if ends at once
: bail-if ( flag -- )
    drop ;                                           \ <- yours

: louder ( n -- n' )  dup 117 > bail-if  10 + ;      \ add 10, but never past 127
100 louder .   120 louder .  cr                      \ 110 120
`,
        probe: F`: %b ( n -- n' )  dup 0< bail-if  1 + ;
5 %b .  -5 %b .  depth .`,
        check: r => probeIs(r, '6 -5 0', 'Keep the word <code>bail-if</code>.', 'With a true flag, the calling word should stop before its next word; with a false flag it should carry on. Inside <code>if ... then</code>, throw away one return address: <code>r&gt; drop</code>.'),
        hints: [F`<code>if  r> drop  then ;</code>`],
        solution: F`\ bail-if: when the flag is true, the word that CALLED bail-if ends at once
: bail-if ( flag -- )
    if  r> drop  then ;

: louder ( n -- n' )  dup 117 > bail-if  10 + ;      \ add 10, but never past 127
100 louder .   120 louder .  cr                      \ 110 120
`,
      },
      {
        say: F`<p>Someone else lives on the return stack: <code>do ... loop</code>. It keeps its count and its
          limit there, and <code>i</code> just reads the top of the return stack. In gforth, inside a loop,
          <code>r@</code> and <code>i</code> are the same number.</p>
          <p>So a number parked with <code>&gt;r</code> <i>before</i> a loop is buried under the loop's own
          things while the loop runs. This word wants to print four notes moved up by n semitones. Run it.</p>`,
        task: `It should print 72 74 76 79. Work out what <code>r@</code> really is inside the loop, and fix <code>.transposed</code>.`,
        code: F`create tune  60 , 62 , 64 , 67 ,

\ print the four notes of tune, moved up by n semitones
: .transposed ( n -- )
    >r                                        \ park n out of the way
    4 0 do  i cells tune + @  r@ +  .  loop
    r> drop ;

12 .transposed cr                             \ should print 72 74 76 79
`,
        probe: F`5 .transposed  depth .`,
        check: r => probeIs(r, '65 67 69 72 0', 'Keep the word <code>.transposed</code>.',
          w => w.slice(0, 4).join(' ') === '60 63 66 70' ? 'Still 60 63 66 70: inside the loop, <code>r@</code> is the loop count (0 1 2 3), not n. Keep n on the ordinary stack and <code>dup</code> it each time round.' : w[4] && w[4] !== '0' ? 'The notes are right, but n is left on the stack afterwards: drop it after the loop.' : null),
        hints: ['Don\'t park n at all. Leave it on the stack: each time round, <code>dup</code> it, add the note, print.', F`<code>4 0 do  dup  i cells tune + @  +  .  loop  drop ;</code>`],
        solution: F`create tune  60 , 62 , 64 , 67 ,

\ print the four notes of tune, moved up by n semitones
: .transposed ( n -- )
    4 0 do  dup  i cells tune + @  +  .  loop
    drop ;

12 .transposed cr                             \ should print 72 74 76 79
`,
      },
      {
        say: F`<p>The return stack is also what lets a word call <i>itself</i>: each call pushes its own
          way home, so they unwind in order. Inside a definition the word's own name isn't findable
          yet, so Forth gives you <code>recurse</code>.</p>
          <p>The oldest recursive recipe there is: Euclid's, for the greatest common divisor of two
          numbers. If b is 0, the answer is a. Otherwise it is the gcd of b and (a mod b).</p>
          <p>It belongs in a music lesson. Godfried Toussaint showed that this same procedure spreads k
          hits evenly over n steps: the Euclidean rhythms behind pebble's <code>e</code>. And the gcd tells you
          when two loops meet again: a 16-step and a 12-step loop line up every 16 × 12 / gcd = 48 steps.</p>
          <p><code>?dup</code> copies the top only if it isn't 0, which is exactly the test you need.</p>`,
        task: `Write <code>gcd</code> with <code>recurse</code>.`,
        code: F`: gcd ( a b -- n )
    2drop 0 ;      \ <- yours: if b is 0 the answer is a; otherwise the gcd of b and (a mod b)

48 18 gcd .   16 5 gcd .   16 12 gcd .  cr       \ 6 1 4
`,
        probe: F`48 18 gcd .  16 5 gcd .  7 0 gcd .  12 16 gcd .  depth .`,
        check: r => probeIs(r, '6 1 7 4 0', 'Keep the word <code>gcd</code>.'),
        hints: [F`<code>?dup if ... then</code>: when b is 0 it is dropped and a is the answer already.`, F`From <code>( a b )</code>, <code>tuck mod</code> leaves <code>( b a-mod-b )</code>: just what the next round wants.`, F`<code>?dup if  tuck mod recurse  then ;</code>`],
        solution: F`: gcd ( a b -- n )
    ?dup if  tuck mod recurse  then ;

48 18 gcd .   16 5 gcd .   16 12 gcd .  cr       \ 6 1 4
`,
      },
      {
        say: F`<p>Two more words go with this. <code>exit</code> leaves a word at once (it is what
          <code>;</code> compiles). Inside a <code>do</code> loop you must say <code>unloop exit</code>, to take
          the loop's things off the return stack first. Your guide's nib.fs does exactly that in
          <code>opcode?</code>: <code>... i true unloop exit then</code>.</p>`,
        quiz: { q: F`What happens when you run <code>5 oops</code>, after <code>: oops ( n -- ) >r ;</code>?`,
          options: ['gforth stops with "Invalid memory address": ; used the 5 as the place to go back to', 'Nothing: the 5 waits on the return stack until you say r>', 'It prints 5'], answer: 0,
          why: 'Yes, and I ran it to be sure. <code>;</code> pops the top of the return stack and jumps there. The top was your 5, and there is no code at address 5.',
          wrong: { 1: 'It would be handy, but ; comes first: it pops the return stack to find its way home, and finds the 5.', 2: 'Nothing here prints. The trouble starts at the ;.' } },
      },
      {
        say: F`<p>Most Forth bugs are stack bugs: a word leaves one thing too many, or takes its two in the
          wrong order. The stack comment is a promise, and the professional habit is to <b>test the
          promise</b>, word by word. gforth ships the standard tool for it:</p>
          <pre>T{ 3 4 + -> 7 }T</pre>
          <p>Between <code>T{</code> and <code>-&gt;</code> is what to run; after it, what the stack should
          then hold. Silence means it passed. Otherwise you get <code>INCORRECT RESULT</code> or
          <code>WRONG NUMBER OF RESULTS</code>, with the line that failed.</p>
          <p>Four small words from a step sequencer are below, with their tests. Two of the words break
          their promise.</p>`,
        task: `Run it, read which tests complain, and fix those two words (not the tests).`,
        code: F`require test/ttester.fs

: accent?  ( step -- flag )   4 mod 0= ;
: velocity ( step -- n )      dup accent? if drop 127 else 80 then ;
: span     ( lo hi -- n )     - ;
: wrap     ( step -- step' )  16 mod ;

T{ 0 accent? -> true }T
T{ 3 accent? -> false }T
T{ 0 velocity -> 127 }T
T{ 3 velocity -> 80 }T
T{ 60 72 span -> 12 }T
T{ 17 wrap -> 1 }T
T{ -1 wrap -> 15 }T
`,
        probe: F`3 velocity depth . .  0 velocity .  60 72 span .  -1 wrap .  8 accent? .`,
        check: r => {
          const v = probeIs(r, '1 80 127 12 15 -1', 'Keep the four words.',
            w => w[0] !== '1' ? '<code>3 velocity</code> leaves two things on the stack: in the <code>else</code> part the step is still there.' : w[3] !== '12' ? '<code>60 72 span</code> should be 12: which way round does <code>-</code> take them?' : null);
          if (v !== true) return v;
          return /INCORRECT RESULT|WRONG NUMBER/.test(r.text) ? 'The words are right now, but a test still complains: leave the tests as they were.' : true;
        },
        hints: ['<code>WRONG NUMBER OF RESULTS</code> on <code>3 velocity</code>: one branch of the <code>if</code> drops the step and the other doesn\'t.', '<code>INCORRECT RESULT</code> on <code>span</code>: <code>60 72 -</code> is -12. <code>swap -</code>.'],
        solution: F`require test/ttester.fs

: accent?  ( step -- flag )   4 mod 0= ;
: velocity ( step -- n )      dup accent? if drop 127 else drop 80 then ;
: span     ( lo hi -- n )     swap - ;
: wrap     ( step -- step' )  16 mod ;

T{ 0 accent? -> true }T
T{ 3 accent? -> false }T
T{ 0 velocity -> 127 }T
T{ 3 velocity -> 80 }T
T{ 60 72 span -> 12 }T
T{ 17 wrap -> 1 }T
T{ -1 wrap -> 15 }T
`,
      },
      {
        say: F`<p>Tests only work on words small enough to test. Leo Brodie's book <i>Thinking Forth</i>
          has a name for making them small: <b>factoring</b>. When a definition runs past a line or
          two, or you are juggling more than three things, pull a piece out and name it.</p>
          <p>Below is a word that works and that nobody can test: three decisions tangled in one loop. It
          draws a bar: <code>X</code> for a loud hit, <code>x</code> for a hit, <code>.</code> for a rest.</p>`,
        task: `Factor it into <code>hit? ( step -- flag )</code>, <code>loud? ( step -- flag )</code> and <code>.step ( step -- )</code>, so that <code>bar</code> is just a loop around <code>.step</code>. It must print the same bar.`,
        code: F`: bar ( -- )
    16 0 do
        i 3 * 8 mod 3 < if
            i 4 mod 0= if ." X" else ." x" then
        else
            ." ."
        then
    loop ;

bar cr
`,
        probe: F`0 hit? .  1 hit? .  4 loud? .  6 loud? .  3 .step  4 .step  8 .step  space depth .`,
        check: r => {
          const v = probeIs(r, '-1 0 -1 0 x.X 0', 'Make the three words <code>hit?</code>, <code>loud?</code> and <code>.step</code>: the check runs each of them on its own.',
            w => `On their own, your words gave <code>${w.join(' ')}</code>. Wanted: 0 hit? true, 1 hit? false, 4 loud? true, 6 loud? false, and <code>3 .step 4 .step 8 .step</code> printing x.X with nothing left on the stack.`);
          if (v !== true) return v;
          return /X\.\.x\.\.x\.X\.\.x\.\.x\./.test(r.text) ? true : 'The pieces work. Now <code>bar</code> should still print <code>X..x..x.X..x..x.</code>';
        },
        hints: [F`<code>: hit? ( step -- flag )  3 * 8 mod 3 < ;</code> and <code>: loud? ( step -- flag )  4 mod 0= ;</code>`, F`<code>.step</code> needs the step twice: <code>dup hit? if  loud? if ." X" else ." x" then  else  drop ." ."  then</code>`],
        solution: F`: hit?  ( step -- flag )  3 * 8 mod 3 < ;
: loud? ( step -- flag )  4 mod 0= ;
: .step ( step -- )
    dup hit? if  loud? if ." X" else ." x" then  else  drop ." ."  then ;

: bar ( -- )  16 0 do  i .step  loop ;

bar cr
`,
      },
    ],
    outro: F`Two stacks: one for your numbers, one for the way home. Park with care, test every promise, and keep words small enough to test.`,
  },

  // ------------------------------------------------------------------ 13
  {
    id: 'compiling', title: 'words that run while compiling', minutes: 22, bench: 'deep', lang: 'forth',
    blurb: 'immediate, literal, execute, defer, postpone: extend the compiler itself',
    steps: [
      {
        say: F`<p>Forth is always in one of two states. <b>Interpreting</b>: each word it reads, it runs.
          <b>Compiling</b> (between <code>:</code> and <code>;</code>): each word it reads, it adds to the
          definition instead.</p>
          <p>With one exception. A word marked <code>immediate</code> runs even while compiling. That is
          the whole trick behind <code>if</code>, <code>do</code>, <code>."</code> and <code>;</code> itself: they
          are ordinary words that are immediate, and what they do when they run is build part of your
          definition. There is no grammar for them anywhere. They are just words.</p>
          <p>You make a word immediate by writing <code>immediate</code> right after its <code>;</code>.</p>`,
        task: `Run this and see when <code>[shout ran]</code> is printed. Then make <code>shout</code> immediate, so it appears while <code>song</code> is being compiled, and not when it runs.`,
        code: F`: shout  ." [shout ran] " ;

.( 1: defining song) cr
: song  shout  ." la la " ;
cr .( 2: running song) cr
song cr
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const a = r.text.indexOf('[shout ran]'), b = r.text.indexOf('2: running');
          if (a < 0 || b < 0) return 'Keep the lines as they are; only add one word.';
          if (a > b) return 'shout still runs when song runs. Write <code>immediate</code> straight after the <code>;</code> of shout.';
          return r.text.lastIndexOf('[shout ran]') === a && /la la/.test(r.text.slice(b)) ? true : 'shout should run once (while compiling), and song should still sing.';
        },
        hints: [F`<code>: shout  ." [shout ran] " ; immediate</code>`],
        solution: F`: shout  ." [shout ran] " ; immediate

.( 1: defining song) cr
: song  shout  ." la la " ;
cr .( 2: running song) cr
song cr
`,
      },
      {
        say: F`<p>You can step out of compiling for a moment yourself. <code>[</code> switches to
          interpreting, <code>]</code> switches back. In between, things run right away, in the middle of
          a definition.</p>
          <p>And <code>literal</code> (an immediate word) takes the number that is on the stack <i>at compile
          time</i> and compiles it into the definition as a plain number.</p>
          <pre>: bar-ticks ( -- n )  [ 4 4 * ] literal ;</pre>
          <p>The sum is done once, while compiling. The word that results is just <code>16</code>.
          <code>see</code> prints what a word was compiled to, so you can check.</p>`,
        task: `<code>a4-period</code> divides every time it runs. Change it so the division happens once, at compile time; <code>see</code> should then show a single number.`,
        code: F`\ how many samples is one cycle of 440 Hz, at 22050 samples a second?
: a4-period ( -- n )  22050 440 / ;

see a4-period
cr a4-period . cr
`,
        probe: F`a4-period .  see a4-period`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const p = r.probe;
          if (!p || !p.ok) return 'Keep the word <code>a4-period</code>.';
          if (p.words[0] !== '50') return 'a4-period should still leave 50.';
          const seen = p.words.slice(1).join(' ');
          return /22050/.test(seen) || !/ 50 ;/.test(seen) ? 'It still does the sum when it runs: <code>see</code> shows <code>' + seen + '</code>. Put the sum between <code>[</code> and <code>]</code>, then <code>literal</code>.' : true;
        },
        hints: [F`<code>: a4-period ( -- n )  [ 22050 440 / ] literal ;</code>`],
        solution: F`\ how many samples is one cycle of 440 Hz, at 22050 samples a second?
: a4-period ( -- n )  [ 22050 440 / ] literal ;

see a4-period
cr a4-period . cr
`,
      },
      {
        say: F`<p>In pebble you wrote <code>' bass voice</code>. The tick <code>'</code> reads the next word
          and leaves its <b>execution token</b> (xt): one number that stands for the word.
          <code>execute ( xt -- )</code> runs it. (Inside a definition, write <code>[']</code> instead: it is
          the immediate version, which compiles the xt as a literal.)</p>
          <p>A word that is a number can be stored, passed around, and put in a table. A table of xts is
          how Forth picks one of several things to do without a pile of <code>if</code>s. pebble's
          <code>play</code> is a loop over one: <code>voices i cells + @ execute</code>.</p>`,
        task: `Write <code>move ( note i -- note' )</code>: fetch xt number i from the table <code>moves</code> and execute it.`,
        code: F`: same   ( n -- n )   ;
: fifth  ( n -- n' )  7 + ;
: octave ( n -- n' )  12 + ;

create moves   ' same ,  ' fifth ,  ' octave ,

: move ( note i -- note' )
    drop ;                          \ <- yours

60 0 move .   60 1 move .   60 2 move .  cr       \ 60 67 72
`,
        probe: F`10 0 move .  10 1 move .  10 2 move .  depth .`,
        check: r => probeIs(r, '10 17 22 0', 'Keep the words <code>moves</code> and <code>move</code>.'),
        hints: [F`The xt lives at <code>cells moves +</code>. Fetch it, then <code>execute</code>.`, F`<code>cells moves + @ execute ;</code>`],
        solution: F`: same   ( n -- n )   ;
: fifth  ( n -- n' )  7 + ;
: octave ( n -- n' )  12 + ;

create moves   ' same ,  ' fifth ,  ' octave ,

: move ( note i -- note' )
    cells moves + @ execute ;

60 0 move .   60 1 move .   60 2 move .  cr       \ 60 67 72
`,
      },
      {
        say: F`<p>A table with one cell in it has its own name: a <b>deferred word</b>.
          <code>defer play-note</code> makes a word with a hole in it, and
          <code>' something is play-note</code> fills the hole, as often as you like.</p>
          <p>Because a compiled word keeps the words it was built from, you normally can't change what
          <code>riff</code> does after the fact. With a deferred word inside it, you can: this is called
          <b>vectored execution</b>, and it is how a Forth program leaves hooks for later (print the
          notes now, send them as MIDI tomorrow). pebble.fs has a comment waiting for exactly this in
          <code>live</code>: <code>.events  \ replace with: send MIDI</code>.</p>`,
        task: `The riff plays through <code>say</code>. Without touching <code>riff</code>, point <code>play-note</code> at <code>up</code> and run the riff a second time.`,
        code: F`defer play-note ( pitch -- )         \ a word with a hole in it

: riff ( -- )  60 play-note  64 play-note  67 play-note ;

: say ( pitch -- )  ." note " . ;
: up  ( pitch -- )  12 + say ;

' say is play-note
riff cr
`,
        probe: F`: %p ( n -- )  100 + . ;
' %p is play-note  riff  depth .`,
        check: r => {
          const v = probeIs(r, '160 164 167 0', 'Keep <code>defer play-note</code> and the word <code>riff</code>, and have riff play through play-note.');
          if (v !== true) return v;
          return /note 60 note 64 note 67/.test(r.text) && /note 72 note 76 note 79/.test(r.text) ? true : 'Now add two lines: <code>\' up is play-note</code>, then <code>riff cr</code> again. It should print notes 72 76 79.';
        },
        hints: [F`<code>' up is play-note</code> then <code>riff cr</code>`],
        solution: F`defer play-note ( pitch -- )         \ a word with a hole in it

: riff ( -- )  60 play-note  64 play-note  67 play-note ;

: say ( pitch -- )  ." note " . ;
: up  ( pitch -- )  12 + say ;

' say is play-note
riff cr

' up is play-note
riff cr
`,
      },
      {
        say: F`<p>Now the big one: adding to the compiler. Say you want <code>unless</code>, the opposite
          of <code>if</code>. It has to be immediate (it must act while a definition is compiled), and what
          it must do then is put two words into that definition: <code>0=</code> and <code>if</code>.</p>
          <p><code>postpone</code> is the word for "not now: put this into the definition being compiled
          when <i>I</i> run".</p>
          <pre>: unless  postpone 0=  postpone if ; immediate</pre>
          <p>When <code>unless</code> runs, inside somebody's definition, it compiles a <code>0=</code> there,
          and then does what <code>if</code> does at compile time. From then on <code>else</code> and
          <code>then</code> work with it, because as far as they can tell there was an <code>if</code>.</p>`,
        task: `Write <code>unless</code>.`,
        code: F`\ unless: the opposite of if
: unless ( flag -- )
    ; immediate                    \ <- yours goes before the ;

: quiet? ( velocity -- )  64 < unless ." loud " else ." soft " then ;
100 quiet?   20 quiet?  cr
`,
        probe: F`: %u ( n -- )  0= unless 1 . else 2 . then ;
0 %u  5 %u  depth .`,
        check: r => probeIs(r, '2 1 0', 'Keep the word <code>unless</code>, and keep it immediate.'),
        hints: [F`<code>postpone 0=  postpone if</code>`],
        solution: F`\ unless: the opposite of if
: unless ( flag -- )
    postpone 0=  postpone if ; immediate

: quiet? ( velocity -- )  64 < unless ." loud " else ." soft " then ;
100 quiet?   20 quiet?  cr
`,
      },
      {
        say: `<p>The mistake everyone makes with compiling words, once.</p>`,
        quiz: { q: F`You write <code>unless</code> but forget the word <code>immediate</code>. What happens at <code>: t unless 1 . then ;</code>?`,
          options: ['gforth stops at then ("expected orig"): no if was compiled, because unless didn\'t run', 'It compiles, and t works as if unless were if', 'gforth says unless is an undefined word'], answer: 0,
          why: 'Yes. Without immediate, <code>unless</code> is simply compiled into t as a call, to be run later. Nothing put an <code>if</code> there, so <code>then</code> has nothing to pair with. "orig" is the standard\'s name for the mark an if leaves behind for its then.',
          wrong: { 1: 'unless never ran while t was compiled, so nothing like an if was laid down.', 2: 'It is defined. It just was not run at the moment it mattered.' } },
      },
      {
        bench: 'gforth',
        say: F`<p>Put it to work on your language. Every pebble voice so far has had the same shape:</p>
          <pre>: name   &lt;when?&gt; if   &lt;pitch&gt; note   then ;</pre>
          <p>Two compiling words can turn that shape into syntax of pebble's own:</p>
          <pre>: name   &lt;when?&gt; =>   &lt;pitch&gt; ;;</pre>
          <p><code>=&gt;</code> is <code>if</code> under a new name. <code>;;</code> has to compile a
          <code>note</code>, close the <code>if</code>, and end the definition. Yes, you can
          <code>postpone ;</code> too: it is one more immediate word.</p>`,
        task: `Write <code>;;</code>. The two voices below use it; you should hear a pulse and a clave.`,
        code: F`require pebble.fs
120 bpm !   32 ticks !

: =>   postpone if ; immediate

\ : ;;   ... ; immediate        <- yours: postpone note, then  then , then  ;

: pulse   4 every  =>  48 ;;
: clave   3 8 e    =>  60 ;;
' pulse voice   ' clave voice

play  s" out.wav" render
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const n = Math.max(16, ...(r.events || []).map(x => x.tick + 1));
          if (!r.wav) return 'Keep the last line, so out.wav is written.';
          if (!same(ticksOf(r.events, 48), euclid(1, 4, n))) return 'Note 48 should play every 4 ticks, through the pulse voice written with =&gt; and ;;';
          return same(ticksOf(r.events, 60), euclid(3, 8, n)) ? true : 'Note 60 should play on the 3-in-8 ticks, through the clave voice.';
        },
        hints: [F`<code>: ;;   postpone note  postpone then  postpone ; ; immediate</code>`],
        solution: F`require pebble.fs
120 bpm !   32 ticks !

: =>   postpone if ; immediate

: ;;   postpone note  postpone then  postpone ; ; immediate

: pulse   4 every  =>  48 ;;
: clave   3 8 e    =>  60 ;;
' pulse voice   ' clave voice

play  s" out.wav" render
`,
      },
    ],
    outro: F`The compiler is not a sealed box: it is a handful of immediate words, and you can add your own. That is what "a language grown from Forth" means, literally.`,
  },

  // ------------------------------------------------------------------ 14
  {
    id: 'fixed', title: 'sound from whole numbers', minutes: 25, bench: 'deep', lang: 'forth',
    blurb: 'fixed point, */, a phase accumulator, a sine table and an envelope, into a WAV',
    steps: [
      {
        say: F`<p>Forth's numbers are whole. <code>7 2 /</code> is 3. That sounds like trouble for sound, which
          is all fractions. It isn't: small chips have made sound this way for decades, and it is called
          <b>fixed point</b>. You agree that some big whole number means 1.0, and never write the point.</p>
          <p>The word that makes it work is <code>*/ ( a b c -- a*b/c )</code>: multiply, then divide, in
          one go. "Times 1.059463" becomes "times 1059463, divided by 1000000". The middle of the sum can
          get huge, so <code>*/</code> keeps it in a double-size number. Plain <code>*</code> does not:
          on this Mac <code>4000000000 4000000000 *</code> overflows and prints a negative number, while
          <code>4000000000 4000000000 1000000000 */</code> gives 16000000000 as it should.</p>
          <p>1.059463 is the twelfth root of 2: one semitone up. Twelve of them should double a
          frequency.</p>`,
        task: `Write <code>up</code> with <code>*/</code>. Then compare the two octaves it prints: 440 as whole hertz, and as 440000 thousandths of a hertz.`,
        code: F`\ one semitone up: times 1.059463
: up ( f -- f' )
    ;                             \ <- yours: one line with */

: octave ( f -- f' )  12 0 do up loop ;

." in whole hertz:  " 440 octave . cr
." in millihertz:   " 440000 octave . cr
`,
        probe: F`440000 up .  1000000 up .  440 octave .  440000 octave .`,
        check: r => probeIs(r, '466163 1059463 871 879988', 'Keep the words <code>up</code> and <code>octave</code>.',
          w => w[0] === '440000' ? '<code>up</code> does nothing yet: multiply by 1059463 and divide by 1000000, with <code>*/</code>.' : null),
        hints: [F`<code>1059463 1000000 */</code>`],
        solution: F`\ one semitone up: times 1.059463
: up ( f -- f' )
    1059463 1000000 */ ;

: octave ( f -- f' )  12 0 do up loop ;

." in whole hertz:  " 440 octave . cr
." in millihertz:   " 440000 octave . cr
`,
      },
      {
        say: F`<p>871, not 880: each step threw away the part after the point, twelve times over. In
          millihertz the same sum lands on 879.988. That is the lesson of fixed point: <b>scale up
          before you divide</b>, and keep the scale as long as you can.</p>
          <p>Now an oscillator. A <b>phase accumulator</b> is one number that says where you are in the
          cycle. Here a whole cycle is 65536 (so the phase fits 16 bits). Every sample you add an
          increment, and wrap:</p>
          <pre>inc = frequency × 65536 / sample rate</pre>
          <p>Wrapping at a power of two is a single <code>and</code>: <code>65535 and</code> keeps the low 16
          bits. The phase itself, going 0 to 65535 over and over, is already a sawtooth wave.</p>
          <p><code>sound&gt;wav</code> at the top is the whole WAV writer: it borrows the header and the
          byte writer from your guide's wav.fs, and calls your word once per sample.</p>`,
        task: `Write <code>hz</code> (set <code>inc</code> from a frequency, with <code>*/</code>) and <code>advance</code> (leave the phase, then move it on by <code>inc</code>, wrapped). The check measures the pitch of the WAV.`,
        code: WAV_WORDS + F`
variable phase            \ where we are in the cycle: 0 .. 65535
variable inc              \ how far the phase moves on every sample

: hz ( f -- )             \ inc = f * 65536 / sr
    drop ;                \ <- yours

: advance ( -- p )        \ leave the phase; then add inc to it and wrap at 65536
    phase @ ;             \ <- yours (this never moves)

: saw ( -- sample )  advance 32768 - ;

440 hz    ' saw  sr  sound>wav
`,
        probe: F`440 hz  inc @ .   0 phase !  100 inc !  advance .  advance .   65500 phase !  advance drop  phase @ .`,
        check: r => {
          const v = probeIs(r, '1307 0 100 64', 'Keep the words <code>hz</code> and <code>advance</code>.',
            w => w[0] !== '1307' ? `<code>440 hz</code> should set inc to 1307 (440 × 65536 / 22050); yours is ${w[0]}. Multiply first: <code>65536 sr */</code>.` : w[2] !== '100' ? '<code>advance</code> should leave the phase as it was, and store phase + inc for next time.' : 'Nearly: 65500 + 100 should wrap round to 64. <code>65535 and</code> before you store.');
          if (v !== true) return v;
          const w = heard(r);
          if (!w) return 'Keep the last line, so out.wav is written.';
          const f = freqOf(w.samples, w.rate);
          return Math.abs(f - 439.75) < 2 && peak(w.samples) > 0.8 ? true : `The WAV measures ${f.toFixed(1)} Hz; it should be about 440.`;
        },
        hints: [F`<code>: hz ( f -- )  65536 sr */  inc ! ;</code>`, F`<code>: advance ( -- p )  phase @  dup inc @ +  65535 and  phase ! ;</code>`],
        solution: WAV_WORDS + F`
variable phase            \ where we are in the cycle: 0 .. 65535
variable inc              \ how far the phase moves on every sample

: hz ( f -- )             \ inc = f * 65536 / sr
    65536 sr */  inc ! ;

: advance ( -- p )        \ leave the phase; then add inc to it and wrap at 65536
    phase @  dup inc @ +  65535 and  phase ! ;

: saw ( -- sample )  advance 32768 - ;

440 hz    ' saw  sr  sound>wav
`,
      },
      {
        say: F`<p>Look at what the bench measured: about 439.8 Hz, not 440. 440 × 65536 / 22050 is 1307.7,
          and a whole-number increment has to be 1307. With a 16-bit phase the pitches you can reach are
          22050 / 65536 = 0.34 Hz apart. Near 440 that is over a cent; down at 55 Hz it is ten cents, and
          you would hear it against another instrument.</p>`,
        quiz: { q: `What do real synths do about it?`,
          options: ['Use a wider phase, 32 bits: the steps become 22050 / 4294967296, about 0.000005 Hz', 'Use a bigger sine table', 'Raise the sample rate'], answer: 0,
          why: 'Yes. The pitch step is the sample rate divided by the size of the phase. Add 16 more bits underneath and the steps are 65536 times finer, at the cost of nothing: you still use only the top bits to pick the wave.',
          wrong: { 1: 'The table decides how smooth the wave is. The pitch is decided before the table is ever looked at, by the phase.', 2: 'That makes it worse: the step is sample rate / 65536, so it grows with the sample rate.' } },
      },
      {
        say: F`<p>A saw is harsh. For a sine you need the sine function, and there is no <code>sin</code> for
          whole numbers. So do what a wavetable synth does: work the wave out once, keep it in a
          <b>table</b>, and let the phase pick a cell. With 256 cells, the top 8 bits of the 16-bit phase
          are the index: <code>8 rshift</code> shifts the low 8 bits away.</p>
          <p>Filling the table without floating point is the fun part. <code>half</code> is a rule the
          Indian mathematician Bhaskara wrote down in the 7th century: a fraction made from
          p × (half − p) that stays within about 0.2% of a true sine. It is three lines of whole-number
          Forth here, and yes, it parks a number on the return stack.</p>
          <p>It gives half a wave, 0 up to 32767 and back to 0. The second half of a sine is the first
          half upside down.</p>`,
        task: `Finish <code>fill-sine</code>: put <code>i half</code> in cell i, and the same number negated in cell i + 128. The check measures how clean the tone is.`,
        code: WAV_WORDS + PHASE_WORDS + HALF + F`
create sine  256 cells allot
sine 256 cells erase
: fill-sine ( -- )
    128 0 do
                                  \ <- yours
    loop ;
fill-sine

: sin@ ( phase -- s )  8 rshift  cells sine +  @ ;     \ the top 8 bits of the phase pick the cell
: osc ( -- sample )  advance sin@ ;

440 hz    ' osc  sr  sound>wav
`,
        probe: F`0 sin@ .  16384 sin@ .  32768 sin@ .  49152 sin@ .  8192 sin@  40960 sin@  + .`,
        check: r => {
          const v = probeIs(r, '0 32767 0 -32767 0', 'Keep the words <code>sine</code>, <code>fill-sine</code> and <code>sin@</code>.',
            w => w[1] !== '32767' ? 'A quarter of the way round (phase 16384) the table should hold 32767: store <code>i half</code> in cell i.' : 'The first half is right. The second half (cells 128 to 255) should be the same numbers, negated.');
          if (v !== true) return v;
          const w = heard(r);
          if (!w) return 'Keep the last line, so out.wav is written.';
          const f = freqOf(w.samples, w.rate), hs = harmonics(w.samples, w.rate, f, 5, 0, w.rate / 2);
          const worst = Math.max(...hs);
          return Math.abs(f - 439.75) < 2 && worst < -30 ? true : `The tone measures ${f.toFixed(1)} Hz with its loudest overtone at ${worst.toFixed(0)} dB: a clean sine keeps them all below -30 dB.`;
        },
        hints: [F`Cell i is at <code>sine i cells +</code>; cell i + 128 is at <code>sine i 128 + cells +</code>.`, F`<code>i half  dup sine i cells + !  negate sine i 128 + cells + !</code>`],
        solution: WAV_WORDS + PHASE_WORDS + HALF + F`
create sine  256 cells allot
sine 256 cells erase
: fill-sine ( -- )
    128 0 do
        i half  dup sine i cells + !  negate sine i 128 + cells + !
    loop ;
fill-sine

: sin@ ( phase -- s )  8 rshift  cells sine +  @ ;     \ the top 8 bits of the phase pick the cell
: osc ( -- sample )  advance sin@ ;

440 hz    ' osc  sr  sound>wav
`,
      },
      {
        say: F`<p>A note needs a shape: loud at the start, dying away. The cheapest <b>envelope</b> there is
          multiplies the loudness by a number a little under 1 on every sample. In fixed point,
          "a little under 1" is a fraction like 32760 / 32768:</p>
          <pre>amp @  32760 32768 */  amp !</pre>
          <p>Each sample loses one part in 4096, so the sound halves about every 2840 samples: 0.13
          seconds at this rate. That curve (lose the same fraction each time) is how a plucked string
          or a struck bell really dies away.</p>
          <p>Loudness is applied the same way: <code>sample amp 32768 */</code>, with 32768 standing for
          1.0. This format, 1.0 = 32768, is the one DSP people call <b>Q15</b>.</p>`,
        task: `Write <code>env</code> (leave the loudness, then shrink it a little) and <code>voice</code> (one sample of the sine, scaled by the envelope). Pick your own decay: the note should still be sounding at 0.1 s and be much quieter by half a second.`,
        code: WAV_WORDS + PHASE_WORDS + SINE_WORDS + F`
variable amp              \ how loud right now: 0 .. 32767

: env ( -- a )            \ leave amp; then make amp a little smaller, with */
    amp @ ;               \ <- yours (this never decays)

: voice ( -- sample )     \ one sample of the sine, times  env / 32768
    advance sin@ ;        \ <- yours (this ignores the envelope)

440 hz   32767 amp !
' voice  sr  sound>wav
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const w = heard(r);
          if (!w) return 'Keep the last line, so out.wav is written.';
          const sr = w.rate, a = rms(w.samples, 0, sr * 0.05), b = rms(w.samples, sr * 0.1, sr * 0.15), c = rms(w.samples, sr * 0.45, sr * 0.5);
          if (a < 0.15) return 'The start of the note is very quiet: begin with amp at 32767 and multiply the sample by env, then divide by 32768 (in one <code>*/</code>).';
          if (c > a * 0.5) return `It hardly fades: at half a second it is still ${(100 * c / a).toFixed(0)}% as loud as at the start. Does <code>env</code> store a smaller amp each time?`;
          if (b < a * 0.05) return 'It dies almost at once: by 0.1 s there is nearly nothing left. Use a fraction closer to 1, like 32760 / 32768.';
          const f = freqOf(w.samples, sr, 0, sr * 0.1);
          return Math.abs(f - 439.75) < 3 ? true : `It fades nicely, but the pitch measures ${f.toFixed(0)} Hz: keep <code>advance sin@</code> in voice.`;
        },
        hints: [F`<code>: env ( -- a )  amp @  dup 32760 32768 */  amp ! ;</code>`, F`<code>: voice ( -- sample )  advance sin@  env  32768 */ ;</code>`],
        solution: WAV_WORDS + PHASE_WORDS + SINE_WORDS + F`
variable amp              \ how loud right now: 0 .. 32767

: env ( -- a )            \ leave amp; then make amp a little smaller, with */
    amp @  dup 32760 32768 */  amp ! ;

: voice ( -- sample )     \ one sample of the sine, times  env / 32768
    advance sin@  env  32768 */ ;

440 hz   32767 amp !
' voice  sr  sound>wav
`,
      },
      {
        say: F`<p>Somebody rewrote your oscillator from memory and it is broken in the two ways whole-number
          sound usually breaks. Run it: first you get silence. When you have fixed that, look at the
          first 20 milliseconds on the bench and listen: one good cycle, then rubbish.</p>
          <p>Both bugs are one-liners, and you have met both ideas in this lesson.</p>`,
        task: `Find and fix the two bugs, so it plays a clean 440 Hz note that fades.`,
        code: WAV_WORDS + F`
variable phase   variable inc
: hz ( f -- )       sr / 65536 *  inc ! ;
: advance ( -- p )  phase @  dup inc @ +  phase ! ;
` + SINE_WORDS + ENV_WORDS + F`
440 hz   32767 amp !
' voice  sr  sound>wav
`,
        probe: F`440 hz  inc @ .   65500 phase !  100 inc !  advance drop  phase @ .`,
        check: r => {
          const e = gfFailed(r);
          if (e) return e + ' (A phase that never wraps walks off the end of the sine table, and gforth may stop there.)';
          const w = heard(r);
          if (!w) return 'Keep the last line, so out.wav is written.';
          if (peak(w.samples) < 0.05) return 'Silence. What is 440 divided by 22050, in whole numbers? Look at the order of the sum in <code>hz</code>.';
          const sr = w.rate, f = freqOf(w.samples, sr, 0, sr * 0.2), worst = Math.max(...harmonics(w.samples, sr, 439.75, 5, 0, sr * 0.2));
          if (Math.abs(f - 439.75) > 3 || worst > -30) return `Sound, but not a clean note (it measures ${f.toFixed(0)} Hz, loudest overtone ${worst.toFixed(0)} dB). After one cycle the phase is past 65535: what should <code>advance</code> do to it?`;
          return probeIs(r, '1307 64', 'Keep the words <code>hz</code> and <code>advance</code>.');
        },
        hints: ['<code>sr / 65536 *</code> divides first, and 440 / 22050 is 0. Multiply first and keep the middle big: <code>65536 sr */</code>.', F`<code>advance</code> never wraps: add <code>65535 and</code> before it stores the new phase.`],
        solution: WAV_WORDS + PHASE_WORDS + SINE_WORDS + ENV_WORDS + F`
440 hz   32767 amp !
' voice  sr  sound>wav
`,
      },
      {
        say: F`<p>Everything is here for a little synth with no floating point anywhere: pitch, wave, shape.
          Pitches come from one more table, the way old sound chips did it: the twelve notes of one octave
          in millihertz, shifted up or down a whole octave with <code>lshift</code> and
          <code>rshift</code> (each shift doubles or halves). wav.fs works its pitches out with floating
          point (<code>f**</code>); this is the way to do it on a chip that has none.</p>
          <p><code>song</code> is called once per sample. All it needs to know is which sample it is
          on: every <code>note-len</code> samples, it starts the next note.</p>`,
        task: `Write <code>start-note ( i -- )</code>: set the pitch from note i of <code>tune</code>, put <code>amp</code> back to 32767 and the phase back to 0. Then make the tune your own.`,
        code: WAV_WORDS + PHASE_WORDS + SINE_WORDS + ENV_WORDS + F`
\ the octave from middle C, in millihertz: C4 C#4 D4 ... B4
create octave4   261626 , 277183 , 293665 , 311127 , 329628 , 349228 ,
                 369994 , 391995 , 415305 , 440000 , 466164 , 493883 ,
: mhz ( midi -- mhz )
    60 -  12 /mod  swap cells octave4 + @  swap
    dup 0< if  negate rshift  else  lshift  then ;
: pitch ( midi -- )  mhz  65536  sr 1000 *  */  inc ! ;

create tune   57 , 60 , 64 , 67 , 69 , 67 , 64 , 60 ,
8 constant #notes
5512 constant note-len              \ a quarter of a second, in samples
variable n                          \ which sample we are on

: start-note ( i -- )
    drop ;                          \ <- yours

: song ( -- sample )
    n @ note-len /mod  swap 0= if  start-note  else  drop  then
    voice   1 n +! ;

' song   note-len #notes *   sound>wav
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const w = heard(r);
          if (!w) return 'Keep the last line, so out.wav is written.';
          if (w.frames < w.rate) return 'Make it at least a second long.';
          if (peak(w.samples) < 0.1) return 'Silence: <code>start-note</code> has to set the pitch and put amp back up to 32767.';
          const count = {};
          for (const p of pitches(w.samples, w.rate)) if (p != null) count[p] = (count[p] || 0) + 1;
          const held = Object.keys(count).filter(k => count[k] >= 2).length;
          return held >= 3 ? true : `The check heard ${held} different pitch${held === 1 ? '' : 'es'} held for a while; a tune needs at least three. Does start-note fetch note i from <code>tune</code>?`;
        },
        hints: [F`Note i is at <code>cells tune + @</code>; hand it to <code>pitch</code>.`, F`<code>: start-note ( i -- )  cells tune + @ pitch   32767 amp !   0 phase ! ;</code>`],
        solution: WAV_WORDS + PHASE_WORDS + SINE_WORDS + ENV_WORDS + F`
\ the octave from middle C, in millihertz: C4 C#4 D4 ... B4
create octave4   261626 , 277183 , 293665 , 311127 , 329628 , 349228 ,
                 369994 , 391995 , 415305 , 440000 , 466164 , 493883 ,
: mhz ( midi -- mhz )
    60 -  12 /mod  swap cells octave4 + @  swap
    dup 0< if  negate rshift  else  lshift  then ;
: pitch ( midi -- )  mhz  65536  sr 1000 *  */  inc ! ;

create tune   45 , 57 , 60 , 64 , 67 , 72 , 64 , 55 ,
8 constant #notes
5512 constant note-len              \ a quarter of a second, in samples
variable n                          \ which sample we are on

: start-note ( i -- )
    cells tune + @ pitch   32767 amp !   0 phase ! ;

: song ( -- sample )
    n @ note-len /mod  swap 0= if  start-note  else  drop  then
    voice   1 n +! ;

' song   note-len #notes *   sound>wav
`,
      },
    ],
    outro: F`An oscillator, a wavetable, an envelope and a pitch table, in whole numbers. This is the arithmetic inside firmware for chips with no floating point, and wav.fs's own string uses it: <code>255 512 */</code> is its damping.`,
  },

  // ------------------------------------------------------------------ 15
  {
    id: 'engine', title: 'the engine underneath', minutes: 28, bench: 'core', lang: 'js',
    blurb: 'threaded code: write next, docol, exit and the interpreter yourself, then extend pebble',
    steps: [
      {
        bench: 'deep', lang: 'forth',
        say: F`<p>What is a compiled word, physically? Ask gforth. <code>' square &gt;body</code> is the
          address of square's body, and you know how to read cells.</p>
          <p>The body of <code>: square dup * ;</code> is three cells. The first holds the address of the
          machine code for <code>dup</code>. (<code>&gt;code-address</code> gives a word's code address, so
          you can compare.) There is no "call" instruction in between and no names: a compiled word is
          a <b>list of addresses</b>. That is called <b>threaded code</b>.</p>
          <p>And the cell in front of the body, the code field, holds the same address for every colon
          word: a little routine called <b>docol</b> ("do colon") that knows how to start walking such
          a list.</p>`,
        task: `The first line shows that cell 0 of square's body is <code>dup</code>. Add a line that prints the same check for cell 1 and <code>*</code>.`,
        code: F`: square ( n -- n*n )  dup * ;
: cube   ( n -- n*n*n )  dup square * ;

' square >body @          ' dup >code-address  =  .  cr      \ cell 0 is dup's code: -1 (true)

\ every colon word starts the same way, and a created word starts differently:
' square >code-address   ' cube >code-address  =  .  cr
create thing
' square >code-address   ' thing >code-address =  .  cr

\ your line: is cell 1 of square's body the code of * ?
`,
        watch: { code: "' square >body 3", title: "square's body" },
        check: r => {
          const e = gfFailed(r); if (e) return e;
          const flags = (r.text.match(/-?\d+/g) || []);
          return same(flags, ['-1', '-1', '0', '-1']) ? true : flags.length <= 3 ? 'Add the line for cell 1: <code>\' square &gt;body cell+ @</code>, compared with the code address of <code>*</code>.' : `That printed ${flags.join(' ')}; the four answers should be -1 -1 0 -1.`;
        },
        hints: [F`<code>' square >body cell+ @   ' * >code-address  =  .  cr</code>`],
        solution: F`: square ( n -- n*n )  dup * ;
: cube   ( n -- n*n*n )  dup square * ;

' square >body @          ' dup >code-address  =  .  cr      \ cell 0 is dup's code: -1 (true)

\ every colon word starts the same way, and a created word starts differently:
' square >code-address   ' cube >code-address  =  .  cr
create thing
' square >code-address   ' thing >code-address =  .  cr

\ your line: is cell 1 of square's body the code of * ?
' square >body cell+ @    ' * >code-address  =  .  cr
`,
      },
      {
        core: { mode: 'thread', src: '7 dup * .', need: ['next'], tests: [['7 dup * .', '49'], ['3 4 + 2 * .', '14'], ['1 2 3 . . .', '3 2 1']] },
        say: `<p>Now build that machine. On the right is a pretend computer whose memory is a JavaScript
          array, <code>m.mem</code>. Each built-in word sits in one cell, and that cell holds its code: a
          JavaScript function. The bench has compiled <code>7 dup * .</code> into a thread for you:</p>
          <pre>lit  7  dup  *  .  halt</pre>
          <p>Each of those cells holds the <i>address</i> of a word. What is missing is the thing that
          walks along the thread. Forth's whole engine is one tiny routine, traditionally called
          <b>next</b>, also known as the <b>inner interpreter</b>:</p>
          <ol><li>read the cell that <code>m.ip</code> (the instruction pointer) points at: the address of a word;</li>
          <li>move <code>m.ip</code> on;</li>
          <li>run the code in that word's first cell.</li></ol>
          <p>The bench calls your <code>next()</code> again and again until the word <code>halt</code> runs.</p>`,
        task: `Write <code>next()</code>: three lines. Then step through the run on the right.`,
        code: CORE_HEAD + `function next() {
  // 1. m.w = the cell that m.ip points at (it holds the address of a word)
  // 2. move m.ip on by one
  // 3. the first cell of that word holds its code, a JavaScript function: call it
}
` + LIT,
        check: judgeCore,
        hints: ['Reading the cell ip points at: <code>m.w = m.mem[m.ip];</code>', 'Then <code>m.ip = m.ip + 1;</code> and <code>m.mem[m.w]();</code> (the round brackets call the function that the cell holds).'],
        solution: CORE_HEAD + NEXT + LIT,
      },
      {
        core: { mode: 'thread', src: ': square dup * ;  : fourth square square ;  3 fourth .', need: ['docol', 'exit'],
          tests: [[': square dup * ; 5 square .', '25'], [': square dup * ; : fourth square square ; 3 fourth .', '81'], [': a 1 . ; : b a 2 . a ; : c b 3 . b ; c', '1 2 1 3 1 2 1']] },
        say: `<p>A word made with a colon has no machine code of its own: its body is another thread.
          So its first cell holds <b>docol</b>, and its last cell is the word <b>exit</b>:</p>
          <pre>square:  docol  dup  *  exit</pre>
          <p>When <code>next()</code> runs <code>square</code>, it calls docol with <code>m.w</code> pointing at
          square's first cell. docol must make the engine walk square's body instead, and remember where
          it was, so <code>exit</code> can get back. Remember where? On the <b>return stack</b>,
          <code>m.r</code>. This is the "way home" from lesson 12, and you are the one putting it there.</p>
          <ul><li><code>docol</code>: push <code>m.ip</code> on <code>m.r</code>; point <code>m.ip</code> at the cell after <code>m.w</code>.</li>
          <li><code>exit</code>: pop <code>m.r</code> back into <code>m.ip</code>.</li></ul>`,
        task: `Write <code>docol()</code> and <code>exit()</code>. Step through and watch the return stack grow two deep inside <code>fourth</code>.`,
        code: CORE_HEAD + NEXT + LIT + `
// docol is the code in the first cell of every word made with a colon
function docol() {
  // remember where the caller's thread had got to; then carry on one cell after m.w
}

// exit is the last cell of every colon word
function exit() {
  // go back to the caller's thread
}
`,
        check: judgeCore,
        hints: ['<code>m.r.push(m.ip);</code> then <code>m.ip = m.w + 1;</code>', 'exit is one line: <code>m.ip = m.r.pop();</code>'],
        solution: CORE_HEAD + NEXT + LIT + COLON,
      },
      {
        say: `<p>Those two functions are every call and return your Forth programs have ever made.
          Check you have the picture.</p>`,
        quiz: { q: `Someone writes docol as <code>m.r.push(m.ip); m.ip = m.w;</code> (no + 1). What goes wrong?`,
          options: ['next() reads the word\'s code field as if it were the address of a word, and tries to run that', 'Nothing: the first cell gets skipped anyway', 'The word runs twice'], answer: 0,
          why: 'Yes. <code>m.w</code> is the cell holding docol itself: code, not an address. The body, the list of addresses, starts one cell later. In a real Forth this is a jump into nowhere; here JavaScript says "not a function".',
          wrong: { 1: 'Nothing skips it. ip is exactly where next() reads from.', 2: 'It never gets as far as running once.' } },
      },
      {
        core: { mode: 'thread', src: ': countdown  begin dup . 1- dup 0= until drop ;  3 countdown', need: ['branch', 'zbranch'],
          tests: [[': countdown begin dup . 1- dup 0= until drop ; 3 countdown', '3 2 1'],
            [': sign dup 0 < if drop 45 emit else 0= if 48 emit else 43 emit then then ; 0 5 - sign 0 sign 7 sign', '-0+'],
            [': evens 0 begin dup 6 < while dup . 1+ 1+ repeat drop ; evens', '0 2 4']] },
        say: `<p>Loops and <code>if</code> are not special either. In the thread they are jumps: a word, and after
          it a cell holding the address to go to. Look at <code>countdown</code> on the right: where you
          wrote <code>until</code> there is <code>0branch</code> and then <code>→</code> the address of the
          cell where <code>begin</code> was.</p>
          <p>This is what lesson 13's immediate words do with their time. The bench's own <code>if</code>
          and <code>then</code> are these two lines:</p>
          <pre>if:    comma(0branch); push(here); comma(0)     // leave a hole, remember where it is
then:  mem[pop()] = here                          // fill the hole: "jump to here"</pre>
          <p>The engine needs just two jump words, and they work like <code>lit</code>: the cell after
          them is data, not a word.</p>
          <ul><li><code>branch</code>: set <code>m.ip</code> to the address in the cell ip points at.</li>
          <li><code>zbranch</code> (Forth spells it <code>0branch</code>): pop a flag. If it is 0, jump the
          same way. If not, step over the address.</li></ul>`,
        task: `Write <code>branch()</code> and <code>zbranch()</code>.`,
        code: CORE_HEAD + NEXT + LIT + COLON + `
// branch: the cell after it holds an address; go there
function branch() {
}

// zbranch (Forth calls it 0branch): take a flag off the stack; jump only if it is 0
function zbranch() {
}
`,
        check: judgeCore,
        hints: ['<code>branch</code> is one line: <code>m.ip = m.mem[m.ip];</code>', '<code>if (m.s.pop() === 0) m.ip = m.mem[m.ip]; else m.ip = m.ip + 1;</code>'],
        solution: CORE_HEAD + NEXT + LIT + COLON + JUMPS,
      },
      {
        core: { mode: 'text', src: ': square dup * ;  7 square .', need: ['interpret'],
          tests: [['2 3 + .', '5'], [': square dup * ; 7 square .', '49'], [': ten 10 ; ten ten * .', '100'], [': sq dup * ; : quad sq sq ; 3 quad .', '81'], [': f dup 0= if drop 99 then ; 0 f . 5 f .', '99 5']] },
        say: `<p>Until now the bench compiled the Forth text for you. The last piece is the part that reads
          text: the <b>outer interpreter</b>. It is called with one word of the text at a time, and it is
          the two states of lesson 13, written down:</p>
          <ul><li>The word is in the dictionary. If we are compiling and it is <i>not</i> immediate,
          compile it: <code>m.comma(e.xt)</code> stores its address at the end of memory. Otherwise run it
          now: <code>m.run(e.xt)</code>.</li>
          <li>It isn't, so it should be a number. Compiling? Comma <code>lit</code>, then the number.
          Otherwise push it on the stack.</li></ul>
          <p><code>:</code> and <code>;</code> are ordinary words in the dictionary: <code>:</code> makes an
          entry, lays down docol and sets <code>m.compiling</code>; <code>;</code> is immediate, compiles
          exit and clears it. Your function never has to mention them.</p>`,
        task: `Fill in the two branches of <code>interpret</code>. When it passes, your JavaScript is running Forth from plain text.`,
        code: CORE_HEAD + NEXT + LIT + COLON + JUMPS + `
// the outer interpreter: called once for every word of the text
function interpret(tok) {
  const e = m.find(tok);                    // { xt, immediate } if the dictionary has it
  if (e) {
    // a word. Compiling, and it isn't immediate?  m.comma(e.xt)   Otherwise:  m.run(e.xt)
  } else {
    const n = Number(tok);
    if (Number.isNaN(n)) throw new Error(tok + ' ?');
    // a number. Compiling?  comma lit's address, m.xt('lit'), then n.   Otherwise push n on m.s
  }
}
`,
        check: judgeCore,
        hints: ['<code>if (m.compiling && !e.immediate) m.comma(e.xt); else m.run(e.xt);</code>', '<code>if (m.compiling) { m.comma(m.xt(\'lit\')); m.comma(n); } else m.s.push(n);</code>'],
        solution: CORE_HEAD + NEXT + LIT + COLON + JUMPS + OUTER,
      },
      {
        bench: 'gforth', lang: 'forth', file: 'pebble.fs',
        say: F`<p>That is a Forth: about forty lines. Now read pebble's clock again with those eyes:</p>
          <pre>#voices @ 0 ?do  voices i cells + @ execute  loop</pre>
          <p>A table of addresses; fetch one, run it, move on. <code>play</code> is an inner interpreter
          for voices, written in Forth.</p>
          <p>So here is the last thing: a real new feature for pebble, built from this chapter. A
          <b>pattern</b> is a word that answers "does this tick hit?" <code>( -- flag )</code>. A
          <b>combinator</b> takes a pattern's xt and bends time for it. <code>later</code> is written for
          you: it parks the real tick on the return stack, pretends it is n ticks earlier, asks the
          pattern, and puts the tick back.</p>`,
        task: `Write <code>fast ( xt n -- flag )</code>: ask the pattern about tick × n, so it plays n times as fast. Keep the three voices as they are, so the check can hear yours.`,
        code: F`require pebble.fs
120 bpm !   32 ticks !

\ patterns: words that answer "does this tick hit?"
: tres ( -- flag )   3 8 e ;
: four ( -- flag )   4 every ;

\ a combinator: the pattern, n ticks late
: later ( xt n -- flag )
    tick @ >r                   \ park the real tick
    negate tick +!              \ pretend it is n ticks earlier
    execute                     \ ask the pattern
    r> tick ! ;                 \ put the real tick back

\ : fast ( xt n -- flag )  ... ;      <- yours: the same shape, but the pretend tick is  tick * n

: kick    four                if 36 note then ;
: clave   ['] tres 2 later    if 60 note then ;
: hats    ['] tres 3 fast     if 72 note then ;
' kick voice   ' clave voice   ' hats voice

play  s" out.wav" render
`,
        check: r => {
          const e = gfFailed(r); if (e) return e;
          if (!r.wav) return 'Keep the last line, so out.wav is written.';
          const n = 32, mod = (a, b) => ((a % b) + b) % b, range = [...Array(n).keys()];
          if (!same(ticksOf(r.events, 60), range.filter(t => mod((t - 2) * 3, 8) < 3))) return 'Keep the clave voice (tres, 2 ticks late) as it was.';
          const want = range.filter(t => mod(t * 3 * 3, 8) < 3), got = ticksOf(r.events, 72);
          return same(got, want) ? true : `The hats (note 72) landed on ${got.join(' ') || 'no ticks'}; tres three times as fast lands on ${want.join(' ')}.`;
        },
        hints: [F`Same four lines as <code>later</code>; only the second changes.`, F`<code>tick @ >r   tick @ * tick !   execute   r> tick ! ;</code>`],
        solution: F`require pebble.fs
120 bpm !   32 ticks !

\ patterns: words that answer "does this tick hit?"
: tres ( -- flag )   3 8 e ;
: four ( -- flag )   4 every ;

\ a combinator: the pattern, n ticks late
: later ( xt n -- flag )
    tick @ >r                   \ park the real tick
    negate tick +!              \ pretend it is n ticks earlier
    execute                     \ ask the pattern
    r> tick ! ;                 \ put the real tick back

: fast ( xt n -- flag )
    tick @ >r                   \ park the real tick
    tick @ * tick !             \ pretend it is tick * n
    execute
    r> tick ! ;

: kick    four                if 36 note then ;
: clave   ['] tres 2 later    if 60 note then ;
: hats    ['] tres 3 fast     if 72 note then ;
' kick voice   ' clave voice   ' hats voice

play  s" out.wav" render
`,
      },
    ],
    outro: F`You have written Forth's engine and extended a language made in it. Try <code>slow</code>, or <code>both ( xt1 xt2 -- flag )</code>, in pebble next; then read a whole real one, like jonesforth, start to finish. You will recognise every part.`,
  },
];

export const deepPuzzles = [
  { id: 'stack-interval', title: 'a word that makes intervals', bench: 'deep', lang: 'forth',
    say: F`<p>A defining word with a <code>does&gt;</code> part. <code>7 interval: fifth</code> should make a
      word <code>fifth ( note -- note' )</code> that adds 7 to whatever note it is given.</p>`,
    task: `Write <code>interval:</code>.`,
    code: F`: interval: ( n "name" -- )
    ;

7 interval: fifth     12 interval: octave    -2 interval: tone-down
60 fifth .   60 octave .   60 tone-down .   60 fifth octave .  cr      \ 67 72 58 79
`,
    probe: F`5 interval: %i  -12 interval: %j   60 %i .  60 %j .  60 %i %i %j .  depth .`,
    check: r => probeIs(r, '65 48 58 0', 'Define <code>interval:</code>.', 'A word made by <code>interval:</code> should add its own number to the note on the stack. Before does&gt;: store the number. After: fetch it and add.'),
    hints: [F`The building part is the same as <code>const</code>: <code>create ,</code>`, F`After <code>does></code> the stack is <code>( note addr )</code>: <code>@ +</code>`],
    solution: F`: interval: ( n "name" -- )
    create ,  does> ( note addr -- note' )  @ + ;

7 interval: fifth     12 interval: octave    -2 interval: tone-down
60 fifth .   60 octave .   60 tone-down .   60 fifth octave .  cr      \ 67 72 58 79
` },
  { id: 'stack-lerp', title: 'crossfade', bench: 'deep', lang: 'forth',
    say: F`<p>The sum at the heart of every crossfade and every smooth wavetable: go part of the way from a
      to b. Here <code>t</code> runs from 0 (all a) to 256 (all b), so 128 is halfway. In fixed point:</p>
      <pre>a + (b - a) × t / 256</pre>
      <p>Three numbers on the stack and one of them is in the way: park it.</p>`,
    task: `Write <code>lerp ( a b t -- n )</code> with <code>*/</code>.`,
    code: F`: lerp ( a b t -- n )
    2drop ;

0 100 128 lerp .   100 200 64 lerp .   1000 0 192 lerp .  cr      \ 50 125 250
`,
    probe: F`0 100 128 lerp .  100 200 0 lerp .  100 200 256 lerp .  1000 0 64 lerp .  -100 100 128 lerp .  depth .`,
    check: r => probeIs(r, '50 100 200 750 0 0', 'Define <code>lerp</code>.'),
    hints: [F`<code>>r</code> parks t. Then <code>over -</code> turns <code>( a b )</code> into <code>( a b-a )</code>.`, F`<code>>r  over -  r> 256 */  + ;</code>`],
    solution: F`: lerp ( a b t -- n )
    >r  over -  r> 256 */  + ;

0 100 128 lerp .   100 200 64 lerp .   1000 0 192 lerp .  cr      \ 50 125 250
` },
];
