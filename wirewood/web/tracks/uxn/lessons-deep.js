// uxn, going deep (1 of 3): how a real program is laid out, and every Varvara device with its vector.
// The lessons before these taught the words; these teach the habits of people who write whole ROMs.
import { CONSOLE, SYSTEM, SCREEN, CONTROLLER, MOUSE, FILE, DATETIME, SETUP, PRINT_STR, PRINT_DIGIT, PRINT_TAL, esc, says, hx,
  QUARTER, POINTER, RING_TAL, DIGITS_TAL, TILES_TAL, talBytes } from './programs-deep.js';

// ------------------------------------------------------------------ layout

const DRUMS = (what) => `( drums.tal: an enum is padding with names on it )

${CONSOLE}
|00 @Drum &kick $1 &snare $1 &hat $1 &count

|0100 @on-reset ( -> )
\t${what} print-digit
\t#0a .Console/write DEO
BRK

@print-digit ( 0-9 -- )
\t#30 ADD .Console/write DEO
\tJMP2r
`;

const NAMES = (ref) => `( names.tal: a table of records, eight bytes each )

${CONSOLE}
|00 @Drum &kick $1 &snare $1 &hat $1 &count

|0100 @on-reset ( -> )
\t.Drum/snare print-name
\t#0a .Console/write DEO
BRK

@print-name ( drum -- )
\t#00 SWP #30 SFT2    ( the number as a short, times 8 )
\t${ref} ADD2      ( plus where the table starts )
\t!print-str

${PRINT_STR}

@drums
\t&names "kick $4 "snare $3 "hat $5
`;

const HEXES_MACRO = `( bytes.tal: six bytes, printed as hex )

${CONSOLE}

%print-byte { DUP #04 SFT print-digit #0f AND print-digit }

|0100 @on-reset ( -> )
\t#de print-byte #ad print-byte #be print-byte
\t#ef print-byte #c0 print-byte #de print-byte
\t#0a .Console/write DEO
BRK

${PRINT_DIGIT}
`;
const HEXES_ROUTINE = `( bytes.tal: six bytes, printed as hex )

${CONSOLE}

|0100 @on-reset ( -> )
\t#de print-byte #ad print-byte #be print-byte
\t#ef print-byte #c0 print-byte #de print-byte
\t#0a .Console/write DEO
BRK

@print-byte ( byte -- )
\tDUP #04 SFT print-digit
\t#0f AND print-digit
\tJMP2r

${PRINT_DIGIT}
`;

const ANSWER = (top, bottom) => `( answer.tal: uses the words kept in print.tal )

${CONSOLE}

|0100 @on-reset ( -> )${top}
\t;line print-str
\t#2a print-byte
\t#0a .Console/write DEO
BRK
${bottom}
@line "the 20 "answer 20 "is 20 00
`;

const AHOY = `( ahoy.tal: says ahoy. somebody left things lying around )

${CONSOLE}

|0000 @count $1 @old-count $1

|0100 @on-reset ( -> )
\t;ahoy print-str
BRK

${PRINT_STR}

@print-twice ( str* -- )
\tDUP2 print-str !print-str

@print-digit ( 0-9 -- )
\t#30 ADD .Console/write DEO
\tJMP2r

@ahoy "ahoy 0a 00
@bye "bye 0a 00
`;
const AHOY_CLEAN = `( ahoy.tal: says ahoy )

${CONSOLE}

|0100 @on-reset ( -> )
\t;ahoy print-str
BRK

${PRINT_STR}

@ahoy "ahoy 0a 00
`;

const layout = {
  id: 'layout', title: 'a program with a shape', minutes: 20, bench: 'uxn',
  chapter: 'going deep', chapterNote: 'structure, every device, and a uxn of your own',
  blurb: 'enums from padding, records, macros against routines, includes, and what uxnasm tells you',
  steps: [
    {
      say: `<p>Open any Hundred Rabbits program (Left, Noodle, Orca) and it has the same shape, top to bottom:</p>
        <ol><li>a comment saying what this file is</li>
        <li>the <b>devices</b>: <code>|10 @Console &amp;vector $2 ...</code></li>
        <li>the <b>zero page</b>: <code>|0000 @timer $1</code>, the program's variables</li>
        <li><code>|0100 @on-reset ( -> )</code>: where it starts, ending in BRK</li>
        <li>the other <b>vectors</b> (<code>@on-frame ( -> )</code>), then the routines they call</li>
        <li>the <b>data</b> at the bottom: text, tables, sprites</li></ol>
        <p>The comment after a label is its contract: <code>( before -- after )</code> for a routine, with a
        <code>*</code> on anything that is a short (<code>( str* -- )</code>), and <code>( -> )</code> for a
        vector: called by the machine, ends in BRK, never returns.</p>
        <p>Parts 2 and 3 use one trick. <code>|</code> moves the assembler's pen to an address, a label written
        there gets that address, and <code>$1</code> moves the pen on by one. <b>Nothing is written into the
        ROM.</b> So a row of labels with padding between them is a row of numbers going up: an <b>enum</b>.</p>
        <pre>|00 @Drum &amp;kick $1 &amp;snare $1 &amp;hat $1 &amp;count</pre>
        <p><code>.Drum/kick</code> is 00, <code>.Drum/snare</code> 01, <code>.Drum/hat</code> 02, and
        <code>&amp;count</code>, with nothing after it, is how many there are. The device map is exactly this:
        <code>.Console/write</code> is only a nicer way to write 18.</p>`,
      task: `Run it (it prints <code>2</code>, the hat). Add a fourth drum, <code>&amp;clap</code>, after the hat, and print <code>.Drum/count</code> instead.`,
      code: DRUMS('.Drum/hat'),
      check: r => {
        if (!r.ok) return 'It has to assemble first.';
        if (!r.at || r.at('Drum/clap') !== 3) return 'Add <code>&amp;clap $1</code> between <code>&amp;hat $1</code> and <code>&amp;count</code>, so clap is 03.';
        return says('4\n', 'Print .Drum/count: with four drums before it, it is 04.')(r);
      },
      hints: ['<code>|00 @Drum &amp;kick $1 &amp;snare $1 &amp;hat $1 &amp;clap $1 &amp;count</code>, and <code>.Drum/count print-digit</code>.'],
      solution: DRUMS('.Drum/count').replace('&hat $1 &count', '&hat $1 &clap $1 &count'),
    },
    {
      say: `<p>Padding works inside data too. Here three names are stored as <b>records</b> of eight bytes each:
        <code>"kick $4</code> is four letters and four empty bytes. Fixed-size records mean no searching: record
        <i>n</i> starts at <i>n</i> × 8, and <code>#30 SFT2</code> (shift left by 3) is that times 8.</p>
        <p>A <b>sub-label</b> (<code>&amp;names</code>) belongs to the last <code>@label</code> above it: its full
        name is <code>drums/names</code>. Inside <code>@drums</code> you may write just <code>&amp;names</code>.
        From anywhere else you must say whose it is.</p>
        <p>That is what lets every routine have its own <code>&amp;loop</code> and <code>&amp;while</code> without
        clashing. It is also the mistake everyone makes once: this program doesn't assemble.</p>`,
      task: `Run it and read what the assembler says. Fix the one word that is wrong, so it prints <code>snare</code>.`,
      code: NAMES(';&names'),
      check: says('snare\n', 'Inside @print-name, &names means print-name/names. The table is drums/names.'),
      hints: ['<code>;&amp;names</code> asks for <code>print-name/names</code>, which doesn\'t exist. Write the whole name: <code>;drums/names</code>.'],
      solution: NAMES(';drums/names'),
    },
    {
      say: `<p>A <b>macro</b> and a <b>routine</b> both give some words a name. They cost differently:</p>
        <table><tr><td><code>%name { ... }</code></td><td>pasted in at every use. No jump, so it is a touch faster. Costs its whole body each time.</td></tr>
        <tr><td><code>@name ... JMP2r</code></td><td>written once. Each use is a call: 3 bytes. Plus 1 for the JMP2r.</td></tr></table>
        <p>This program prints six bytes with a macro of 13 bytes. Six uses: 78 bytes of the same thing.
        The console under the editor tells you the size (this step lists what <code>uxnasm</code> would say).</p>
        <p>The rule people settle on: a macro for two or three words at most (<code>%emit</code>), a routine for
        everything else. Current Uxntal style uses very few macros at all.</p>`,
      task: `Turn <code>%print-byte</code> into a routine, <code>@print-byte ( byte -- )</code>. Same output, and the ROM at most 70 bytes.`,
      code: HEXES_MACRO,
      lint: true,
      check: r => {
        const t = says('deadbeefc0de\n')(r);
        if (t !== true) return t;
        return r.size <= 70 ? true : `It prints the right thing in ${r.size} bytes. As a routine (after BRK, ending in JMP2r) it comes to 67.`;
      },
      hints: ['Delete the <code>%print-byte { ... }</code> line. After <code>BRK</code> write <code>@print-byte ( byte -- )</code>, the same words, then <code>JMP2r</code>.',
        'One byte more to win: a routine that ends <code>print-digit JMP2r</code> can end <code>!print-digit</code> instead. Jump there, and let <i>its</i> JMP2r take you home.'],
      solution: HEXES_ROUTINE,
    },
    {
      say: `<p>Words you use in every program belong in a file of their own. <code>~print.tal</code> is an
        <b>include</b>: the assembler reads that file's words right where the <code>~</code> stands, as if you had
        typed them there. This step has a second file on its desk, <code>print.tal</code>:</p>
        <pre>${esc(PRINT_TAL)}</pre>
        <p>"Right where it stands" is the whole rule, and the bug below. This program should print
        <code>the answer is 2a</code>. It prints nothing you can read.</p>`,
      task: `Find out why, and move one line so it works. (Think about which byte ends up at <code>0100</code>.)`,
      code: ANSWER('\n\t~print.tal', ''),
      files: { 'print.tal': PRINT_TAL },
      real: true,
      check: says('the answer is 2a\n', 'The include put print-str\'s bytes at 0100, so the machine ran those first. A library goes at the bottom, after BRK.'),
      hints: ['uxn starts running at 0100, whatever is there. With the include on top, what is there is the inside of <code>print-str</code>.',
        'Move <code>~print.tal</code> below <code>BRK</code>, next to the data.'],
      solution: ANSWER('', '\n~print.tal\n'),
    },
    {
      say: `<p>Uxntal has changed a little over the years, and old programs are still worth reading. Three
        spellings you will meet in them:</p>
        <table><tr><td><code>;print-str JSR2</code></td><td>push the address, jump there and remember the way back: a call</td></tr>
        <tr><td><code>,&amp;loop JCN</code></td><td>push a distance, jump by it if the byte under it isn't zero</td></tr>
        <tr><td><code>;on-frame JMP2</code></td><td>push the address and go, for good</td></tr></table>
        <p>They still assemble and still work: they are plain opcodes. Today's runes do the same jobs with the
        address stored right after the opcode instead of pushed first.</p>`,
      quiz: { q: 'How would you write those three today?', options: [
        '<code>print-str</code> &nbsp; <code>?&amp;loop</code> &nbsp; <code>!on-frame</code>',
        '<code>!print-str</code> &nbsp; <code>?&amp;loop</code> &nbsp; <code>on-frame</code>',
        '<code>.print-str</code> &nbsp; <code>,&amp;loop</code> &nbsp; <code>;on-frame</code>'], answer: 0,
      why: 'Yes. A bare word calls (3 bytes where <code>;x JSR2</code> took 4), <code>?</code> jumps if the byte isn\'t zero, <code>!</code> just jumps.',
      wrong: { 1: 'Those two are swapped: <code>!</code> jumps and never comes back, a bare word calls.', 2: 'Those only push addresses (zero-page, relative, absolute). Nothing would jump.' } },
    },
    {
      say: `<p>When <code>uxnasm</code> finishes it lists every label nothing refers to:</p>
        <pre>-- Unused label: print-twice</pre>
        <p>That list is a free code review. An unused routine is bytes in your ROM that can never run; an unused
        variable is a name that fooled you into thinking it mattered. Two things to know about the list:</p>
        <ul><li>Labels that start with a <b>capital</b> are left out of it. That is why devices and enums are
        written <code>@Console</code>, <code>@Drum</code>: you never use every port.</li>
        <li><code>on-reset</code> is always on it. Nothing jumps there; the machine just starts there.</li></ul>
        <p>Comments, by the way, cost nothing: not one byte of <code>( ... )</code> reaches the ROM.</p>`,
      task: `Run it and read the list. Delete what is dead until only <code>on-reset</code> is left on it. It must still print <code>ahoy</code>.`,
      code: AHOY,
      lint: true,
      check: r => {
        const t = says('ahoy\n')(r);
        if (t !== true) return t;
        const dead = (r.unused || []).filter(n => n !== 'on-reset');
        return dead.length ? `Still unused: ${dead.join(', ')}.` : true;
      },
      hints: ['Four things go: the <code>|0000 @count ...</code> line, <code>@print-twice</code>, <code>@print-digit</code> and <code>@bye</code>.'],
      solution: AHOY_CLEAN,
    },
  ],
  outro: 'Devices, zero page, reset, vectors, routines, data: now your files read like theirs. Next, the rest of the machine.',
};

// ------------------------------------------------------------------ devices

const TAPS = (body) => `( taps.tal: how many times was A pressed? )

${CONSOLE}
${CONTROLLER}

|0000 @taps $1 @last $1

|0100 @on-reset ( -> )
\t;on-controller .Controller/vector DEO2
BRK

@on-controller ( -> )
${body}
\t.taps LDZ INC .taps STZ
\t.taps LDZ #30 ADD .Console/write DEO
BRK
`;

const PAINT = (body) => `( paint.tal: the mouse is a brush )

${SYSTEM}
${SCREEN}
${MOUSE}

|0100 @on-reset ( -> )
${SETUP}
\t;on-mouse .Mouse/vector DEO2
BRK

@on-mouse ( -> )
${body}
BRK
`;

const CLOCK = (main, two) => `( clock.tal: what time is it? )

${CONSOLE}
${DATETIME}

|0100 @on-reset ( -> )
${main}
\t#0a .Console/write DEO
BRK

@print-2d ( n -- )
${two}

@print-digit ( 0-9 -- )
\t#30 ADD .Console/write DEO
\tJMP2r
`;

const NOTE = (name, len, text) => `( note.tal: write a file, then read it back )

${CONSOLE}
${FILE}

|0100 @on-reset ( -> )
\t( write: a name, how many bytes, then where they are )
\t;path .File/name DEO2
\t${len} .File/length DEO2
\t;text .File/write DEO2
\t( read: the name again, room for 40 bytes, then where to put them )
\t;path .File/name DEO2
\t#0040 .File/length DEO2
\t;buf .File/read DEO2
\t;buf print-str
BRK

${PRINT_STR}

@path "${name} 00
@text ${text} &end
@buf $40
`;

const LOG = (append) => `( log.tal: one more line every time it runs )

${CONSOLE}
${FILE}

|0100 @on-reset ( -> )
\t;path .File/name DEO2${append}
\t;line/end ;line SUB2 .File/length DEO2
\t;line .File/write DEO2
\t( show the whole file )
\t;path .File/name DEO2
\t#0100 .File/length DEO2
\t;buf .File/read DEO2
\t;buf print-str
BRK

${PRINT_STR}

@path "log.txt 00
@line "ran 0a &end
@buf $100
`;

const AT = (h, m) => ({ clock: () => new Date(2026, 5, 9, h, m, 7) });
const two = n => String(n).padStart(2, '0');

const devices = {
  id: 'devices', title: 'every device, every vector', minutes: 25, bench: 'uxn',
  blurb: 'controller edges, the mouse, the clock, and files that are still there next time',
  steps: [
    {
      say: `<p>The <b>Controller</b> (device <code>80</code>) has two bytes worth reading. <code>key</code> is the
        character just typed. <code>button</code> is eight switches, one bit each, and it shows what is held
        <i>right now</i>:</p>
        <table><tr><td>01 A (ctrl)</td><td>02 B (alt)</td><td>04 select (shift)</td><td>08 start (home)</td></tr>
        <tr><td>10 up</td><td>20 down</td><td>40 left</td><td>80 right</td></tr></table>
        <p>The vector is called whenever that byte <b>changes</b>: when a button goes down, and again when it
        comes up. It tells you <i>that</i> something changed, not <i>what</i>.</p>
        <p>This program counts presses of A. Click A on the bench three times: it says 2, 4, 6.</p>
        <p>The cure has a name, <b>edge detection</b>: keep the last byte, and work out which bits are on now
        that were off before. In bits: <i>now AND NOT before</i>. <code>#ff EOR</code> is NOT.</p>
        <pre>.Controller/button DEI
DUP .last LDZ #ff EOR AND   ( the buttons that just went down )
SWP .last STZ               ( remember now, for next time )</pre>`,
      task: `Make it count once per press of A: not on release, and not when another button moves while A is held.`,
      code: TAPS('\t( every change lands here, down and up )'),
      check: r => {
        if (!r.replay) return 'Run it first.';
        const n = ev => { const m = r.replay(ev); return m.ram[r.at('taps')]; };
        const a = n(['a', 'a', 'a']);
        if (a !== 3) return `Three presses of A count as ${a}. Only count when the A bit (01) has just gone down.`;
        const b = n([{ down: 'a' }, { down: 'up' }, { up: 'up' }, { up: 'a' }]);
        if (b !== 1) return `Holding A and tapping up counts as ${b}: the vector ran four times and A was down in three of them. Compare with the last byte.`;
        return n(['up', 'b', 'left']) === 0 ? true : 'Other buttons shouldn\'t count: keep only bit 01 of the just-went-down byte.';
      },
      hints: ['After the three lines in the lesson, the stack holds the just-went-down bits. Then: <code>#01 AND ?{ BRK }</code>.'],
      solution: TAPS('\t.Controller/button DEI\n\tDUP .last LDZ #ff EOR AND ( the buttons that just went down )\n\tSWP .last STZ\n\t#01 AND ?{ BRK }'),
    },
    {
      say: `<p>The <b>Mouse</b> is device <code>90</code>:</p>
        <pre>${esc(MOUSE)}</pre>
        <p><code>x</code> and <code>y</code> are shorts, in screen pixels. <code>state</code> is the buttons:
        <code>01</code> left, <code>02</code> middle, <code>04</code> right. <code>scrollx</code> and
        <code>scrolly</code> say how far the wheel just turned. The vector runs on every move, press and
        release.</p>
        <p>Here is the smallest paint program: while any button is down, put a pixel where the mouse is.
        (<code>DUP ?{ POP BRK }</code>: if state is zero, drop it and stop.)</p>`,
      task: `Make the <b>left</b> button paint in colour 1 and the <b>right</b> button in colour 3. On the bench, ctrl-click is the right button.`,
      code: PAINT('\t.Mouse/state DEI DUP ?{ POP BRK }\n\tPOP\n\t.Mouse/x DEI2 .Screen/x DEO2\n\t.Mouse/y DEI2 .Screen/y DEO2\n\t#01 .Screen/pixel DEO'),
      check: r => {
        if (!r.replay) return 'Run it first.';
        const m = r.replay([{ mouse: [10, 10, 1] }, { mouse: [20, 20, 4] }, { mouse: [30, 30, 0] }, { mouse: [40, 40, 1] }]);
        const p = (x) => m.screen.pixel(x, x);
        if (p(10) !== 1 || p(40) !== 1) return 'The left button (state 01) should leave colour 1 under the mouse.';
        if (p(20) !== 3) return `The right button (state 04) left colour ${p(20)}; it should be 3. Test the bit: <code>#01 AND</code> is nonzero only for the left button.`;
        if (p(30) !== 0) return 'With no button down, nothing should be drawn.';
        return m.u.wst.ptr === 0 ? true : 'It paints right, but each call leaves a byte on the stack: every path to BRK must have used up the state byte.';
      },
      hints: ['Keep the state byte instead of POPping it, set x and y, then: <code>#01 AND ?{ #03 .Screen/pixel DEO BRK }</code> and after it the colour 1 line.'],
      solution: PAINT('\t.Mouse/state DEI DUP ?{ POP BRK }\n\t.Mouse/x DEI2 .Screen/x DEO2\n\t.Mouse/y DEI2 .Screen/y DEO2\n\t#01 AND ?{ #03 .Screen/pixel DEO BRK }\n\t#01 .Screen/pixel DEO'),
    },
    {
      say: `<p>So far: Console, Screen, Audio, Controller and Mouse each have a <code>vector</code>, a short at the
        start of the device where you leave the address of a routine. Things happen <i>to</i> the program
        there: a character arrives, a frame passes, a note ends, a button moves.</p>
        <p>Two devices are different. <b>Datetime</b> (<code>c0</code>) and <b>File</b> (<code>a0</code>, and a
        second one at <code>b0</code>) never call you. You ask, they answer at once, with <code>DEI</code> and
        <code>DEO</code>.</p>`,
      quiz: { q: 'A clock on the screen should tick once a second. Datetime has no vector. What do you do?', options: [
        'write a loop at reset that keeps reading the second until it changes',
        'read <code>.DateTime/second</code> inside the Screen vector, and redraw when it differs from the one you kept',
        'set <code>.DateTime/vector</code> to your routine'], answer: 1,
      why: 'Yes. The screen vector wakes you 60 times a second; look at the clock then. Keeping the last value and comparing is edge detection again.',
      wrong: { 0: 'A loop that never reaches BRK freezes everything: no frames, no keys. A vector must always finish.', 2: 'There isn\'t one: the first port of Datetime is the year.' } },
    },
    {
      say: `<p><b>Datetime</b> is eleven bytes you read:</p>
        <pre>${esc(DATETIME)}</pre>
        <p>The year is a short (<code>07ea</code> is 2026). <code>month</code> counts from 0, so January is 00.
        <code>dotw</code> is the day of the week with Sunday as 0. <code>doty</code> is the day of the year,
        also from 0.</p>
        <p>They are numbers, not text, and people read clocks in decimal. For a number under 100:
        the tens digit is <code>n / 10</code>, the units are what is left over. Uxn has no remainder opcode, but
        keep mode makes one in three words:</p>
        <pre>#0a DIVk MUL SUB     ( n -- n mod 10 )</pre>
        <p><code>DIVk</code> leaves <code>n 0a q</code>; <code>MUL</code> makes <code>n 10q</code>;
        <code>SUB</code> leaves the rest.</p>`,
      task: `Finish <code>print-2d</code> so it prints both digits, then print the time as <code>hh:mm</code>.`,
      code: CLOCK('\t.DateTime/hour DEI print-2d', '\tDUP #0a DIV print-digit ( the tens )\n\tPOP ( and the units? )\n\tJMP2r'),
      check: r => {
        if (!r.replay) return 'Run it first.';
        for (const [h, m] of [[21, 47], [9, 5], [0, 30]]) {
          const got = r.replay([], AT(h, m)).text, want = `${two(h)}:${two(m)}\n`;
          if (got !== want) return `With the clock at ${two(h)}:${two(m)} it prints ${JSON.stringify(got)}.` + (/^[0-9a-f]{2}:[0-9a-f]{2}\n$/.test(got) ? ' That looks like hex: the units are <code>#0a DIVk MUL SUB</code>.' : ' It should print two decimal digits, a colon, two more, and a newline.');
        }
        return true;
      },
      hints: ['The last line of print-2d: <code>#0a DIVk MUL SUB !print-digit</code> (the ! is a jump: print-digit\'s JMP2r takes you home).',
        'In on-reset: <code>.DateTime/hour DEI print-2d LIT ": .Console/write DEO .DateTime/minute DEI print-2d</code>.'],
      solution: CLOCK('\t.DateTime/hour DEI print-2d\n\tLIT ": .Console/write DEO\n\t.DateTime/minute DEI print-2d', '\tDUP #0a DIV print-digit ( the tens )\n\t#0a DIVk MUL SUB ( the units: n mod 10 )\n\t!print-digit'),
    },
    {
      say: `<p>The <b>File</b> device is how a ROM keeps anything. Three ports do the work:</p>
        <pre>${esc(FILE)}</pre>
        <ol><li><code>name</code>: the address of a file name in memory, ending in 00.</li>
        <li><code>length</code>: how many bytes you want moved.</li>
        <li><code>write</code> or <code>read</code>: an address. <b>Writing this short is what does it</b>:
        <code>length</code> bytes go from memory to the file, or from the file to memory.</li></ol>
        <p>Afterwards <code>success</code> holds how many bytes really moved: 0000 means no such file, or
        nothing left.</p>
        <p>Counting bytes by hand goes wrong, so let the machine do it: put a sub-label at the end of the data
        (<code>&amp;end</code>) and subtract. <code>;text/end ;text SUB2</code> is the length.</p>
        <p>The bench has a small disk of its own. This step also runs your program with the real
        <code>uxncli</code>, which writes a real file (in a temporary folder that is removed afterwards).</p>`,
      task: `Save a line of your own, eight characters or more and ending in a newline (<code>0a</code>), to <code>log.txt</code>, and print it back. Use <code>&amp;end</code> for the length.`,
      code: NOTE('note.txt', '#0005', '"ahoy 0a'),
      disk: {},
      real: true,
      check: r => {
        if (!r.boot) return 'Run it first.';
        const m = r.boot({}), f = m.files['log.txt'];
        if (!f) return m.files['note.txt'] ? 'That went to note.txt: change the name at <code>@path</code> to log.txt.' : 'No file called log.txt was written.';
        const t = m.fileText('log.txt');
        if (f.length < 8 || !t.endsWith('\n')) return `log.txt holds ${JSON.stringify(t)} (${f.length} bytes). It should be 8 or more, the last one 0a. Is <code>File/length</code> the real length of your text?`;
        return m.text === t ? true : `The file holds ${JSON.stringify(t)} but the program printed ${JSON.stringify(m.text)}.`;
      },
      hints: ['<code>@path "log.txt 00</code>, <code>@text "hello 20 "from 20 "uxn 0a &amp;end</code> (a space is <code>20</code>), and for the length: <code>;text/end ;text SUB2 .File/length DEO2</code>.'],
      solution: NOTE('log.txt', ';text/end ;text SUB2', '"hello 20 "from 20 "uxn 0a'),
    },
    {
      say: `<p>Two more things about files.</p>
        <p><b>Each write carries on</b> from the last one, until you set <code>name</code> again. Setting the name
        closes the file and goes back to its start. And the <i>first</i> write after a name empties the file,
        unless <code>append</code> is 01: then it adds to the end.</p>
        <p><b>Reads carry on too.</b> Ask for 4 bytes at a time and you get the file in pieces, then
        <code>success</code> 0000 when it runs out. That is how a ROM reads a file bigger than its memory.</p>
        <p>This program is meant to be a logbook: one more line each time it runs. Press ▶ run a few times.
        The disk stays while this step is open, and it always shows one line.</p>`,
      task: `Make every run add a line instead of replacing the file.`,
      code: LOG(''),
      disk: {},
      check: r => {
        if (!r.boot) return 'Run it first.';
        const m1 = r.boot({}), one = m1.fileText('log.txt');
        if (!one || !one.endsWith('\n')) return 'After one run, log.txt should hold one line ending in a newline.';
        const m2 = r.boot(m1.files), m3 = r.boot(m2.files), three = m3.fileText('log.txt');
        if (three !== one.repeat(3)) return `After three runs log.txt holds ${JSON.stringify(three)}. Set <code>.File/append</code> to 01 before the write.`;
        return m3.text === three ? true : 'The file is right. Print all of it after writing, as the program did before.';
      },
      hints: ['One line, after the name is set: <code>#01 .File/append DEO</code>.'],
      solution: LOG('\n\t#01 .File/append DEO'),
    },
  ],
  outro: 'Five devices that call you, two that you ask. That is all of Varvara\'s input and storage. Next: the screen, down to the bit.',
};

// ------------------------------------------------------------------ sprites

const DRAW = (name, body, data) => `( ${name} )

${SYSTEM}
${SCREEN}

|0100 @on-reset ( -> )
${SETUP}
${body}
BRK
${data}
`;

const MOON = (more) => DRAW('moon.tal: a whole disc from one quarter', `\t;quarter .Screen/addr DEO2
\t( top left: as it is written )
\t#0040 .Screen/x DEO2 #0040 .Screen/y DEO2
\t#45 .Screen/sprite DEO${more}`, `
@quarter
${talBytes(QUARTER)}`);

const CURSOR = (body) => `( cursor.tal: a pointer that floats over a picture )

${SYSTEM}
${SCREEN}
${MOUSE}

|0000 @cursor &x $2 &y $2

|0100 @on-reset ( -> )
${SETUP}
\t( the picture, on the background: sea below, three hearts above )
\t#0000 .Screen/x DEO2 #0060 .Screen/y DEO2
\t#82 .Screen/pixel DEO
\t#0040 .Screen/x DEO2 #0040 .Screen/y DEO2
\t;heart .Screen/addr DEO2
\t#01 .Screen/auto DEO
\t#03 .Screen/sprite DEO #03 .Screen/sprite DEO #03 .Screen/sprite DEO
\t#00 .Screen/auto DEO
\t;on-mouse .Mouse/vector DEO2
BRK

@on-mouse ( -> )
\t;pointer .Screen/addr DEO2
${body}
BRK

@heart 006c fefe 7c38 1000
@pointer
${talBytes(POINTER)}
`;

const RINGP = (body) => DRAW('ring.tal: one picture, nine tiles', `\t#0040 .Screen/x DEO2 #0040 .Screen/y DEO2
\t;ring .Screen/addr DEO2
${body}`, `
${RING_TAL}`);

const FLAG = (p1, p2) => DRAW('flag.tal: two bits a pixel', `\t#0040 .Screen/x DEO2 #0040 .Screen/y DEO2
\t;flag .Screen/addr DEO2
\t#32 .Screen/auto DEO ( four in a row, then down a row. the address stays put )
\t#81 .Screen/sprite DEO #81 .Screen/sprite DEO
\t#81 .Screen/sprite DEO #81 .Screen/sprite DEO`, `
@flag
\t${p1} ( plane 1: the low bit of each pixel )
\t${p2} ( plane 2: the high bit )`);

const COUNT = (three, ink) => `( count.tal: a number on the screen )

${SYSTEM}
${SCREEN}

|0000 @count $1

|0100 @on-reset ( -> )
${SETUP}
\t;on-frame .Screen/vector DEO2
BRK

@on-frame ( -> )
\t.count LDZ INC DUP .count STZ
\t#0040 .Screen/x DEO2 #0040 .Screen/y DEO2
\t#01 .Screen/auto DEO ( each digit moves x on by 8 )
\tdraw-3d
BRK

@draw-3d ( n -- )
${three}

@draw-digit ( 0-9 -- )
\t#00 SWP #30 SFT2 ;digits ADD2 .Screen/addr DEO2
\t${ink} .Screen/sprite DEO
\tJMP2r

${DIGITS_TAL}
`;

const MAP_ROWS = ['01 01 01 01 01 01 01 01 01 01 01 01 01 01 01 01', '01 00 00 00 00 00 00 00 00 00 03 00 00 00 00 01', '01 00 03 00 00 01 01 00 00 00 00 00 00 03 00 01',
  '01 00 00 00 00 01 01 00 00 00 00 00 00 00 00 01', '01 02 02 02 02 02 02 02 02 02 02 02 02 02 02 01', '01 01 01 01 01 01 01 01 01 01 01 01 01 01 01 01'];
const ROOM = (which, rows = MAP_ROWS) => `( room.tal: a room made of tiles )

${SYSTEM}
${SCREEN}

|0100 @on-reset ( -> )
${SETUP}
\tdraw-map
BRK

@draw-map ( -- )
\t#00
\t&cell ( i )
\t\t( x = 40 + column * 8: the column is the low four bits of i )
\t\tDUP #0f AND #30 SFT #40 ADD #00 SWP .Screen/x DEO2
\t\t( y = 40 + row * 8: the row is the high four bits )
\t\tDUP #04 SFT #30 SFT #40 ADD #00 SWP .Screen/y DEO2
\t\t( which tile is in cell i? )
\t\t${which}
\t\t( its picture is at tiles + tile * 8 )
\t\t#00 SWP #30 SFT2 ;tiles ADD2 .Screen/addr DEO2
\t\t#01 .Screen/sprite DEO
\t\tINC DUP #60 LTH ?&cell
\tPOP
\tJMP2r

@map ( 16 across, 6 down: one byte a cell )
${rows.map(l => '\t' + l).join('\n')}

${TILES_TAL}
`;

const bits = (ram, at) => { let n = 0; for (let v = 0; v < 8; v++) for (let b = ram[at + v]; b; b >>= 1) n += b & 1; return n; };

const sprites = {
  id: 'sprites', title: 'the screen, down to the bit', minutes: 28, bench: 'uxn',
  blurb: 'the sprite byte, flips, two layers, auto, two bits a pixel, numbers and a tile map',
  steps: [
    {
      say: `<p>You have written <code>#45 .Screen/sprite DEO</code> without asking what 45 means. It is eight
        switches:</p>
        <table><tr><td><code>80</code></td><td>two bits a pixel (16 bytes, four colours). Off: one bit (8 bytes)</td></tr>
        <tr><td><code>40</code></td><td>draw on the foreground layer. Off: the background</td></tr>
        <tr><td><code>20</code></td><td>flip top to bottom</td></tr>
        <tr><td><code>10</code></td><td>flip left to right</td></tr>
        <tr><td><code>0f</code></td><td>the colours</td></tr></table>
        <p>For a one-bit sprite the colour digit is two small numbers. Its <b>low two bits</b> are the colour of
        the 1 pixels. Its <b>high two bits</b> are the colour of the 0 pixels. When the two are the same
        (<code>0</code>, <code>5</code>, <code>a</code>, <code>f</code>) the 0 pixels are left alone:
        see-through.</p>
        <p>So <code>5</code> (binary 01 01) is "ink 1, see-through", and <code>1</code> (00 01) is "ink 1 on
        paper 0", a solid square. <code>45</code>: foreground, ink 1, see-through.</p>
        <p>Flips are how small ROMs afford big pictures: draw a quarter, mirror it three times.</p>`,
      task: `Make the full disc, 16 by 16 pixels, from the one quarter: draw it three more times, flipped.`,
      code: MOON(''),
      check: r => {
        if (!r.screen) return 'Run it first.';
        const p = (x, y) => r.screen.pixel(0x40 + x, 0x40 + y) ? 1 : 0;
        let n = 0;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          n += p(x, y);
          if (p(x, y) !== p(15 - x, y)) return 'The right half should be the left half mirrored: at x <code>0048</code>, with flip x (<code>10</code>) in the sprite byte.';
          if (p(x, y) !== p(x, 15 - y)) return 'The bottom half should be the top half mirrored: at y <code>0048</code>, with flip y (<code>20</code>).';
        }
        const q = bits(r.ram, r.at('quarter'));
        return n === q * 4 ? true : `${n} pixels are lit; a full disc from this quarter has ${q * 4}. Four sprites: 45, 55, 65 and 75.`;
      },
      hints: ['Top right: <code>#0048 .Screen/x DEO2 #55 .Screen/sprite DEO</code>. The 5 on the left is 40 (foreground) + 10 (flip x).',
        'Bottom right is both flips, <code>75</code>, at x 0048 and y 0048. Bottom left is <code>65</code>.'],
      solution: MOON(`
\t( top right: flipped left to right )
\t#0048 .Screen/x DEO2
\t#55 .Screen/sprite DEO
\t( bottom right: flipped both ways )
\t#0048 .Screen/y DEO2
\t#75 .Screen/sprite DEO
\t( bottom left: flipped top to bottom )
\t#0040 .Screen/x DEO2
\t#65 .Screen/sprite DEO`),
    },
    {
      say: `<p>Read a sprite byte the way you read a CSS shorthand: take it apart. The left digit is the
        switches (<code>8</code> two-bit, <code>4</code> foreground, <code>2</code> flip y, <code>1</code> flip x,
        added together), the right digit is the colours.</p>`,
      quiz: { q: 'What does <code>#1a .Screen/sprite DEO</code> draw, for a one-bit sprite?', options: [
        'on the foreground, colour 1 on colour 2',
        'on the background, mirrored left to right, its 1 pixels in colour 2 and its 0 pixels left alone',
        'on the background, upside down, in colour 1'], answer: 1,
      why: 'Yes. 1 = flip x and nothing else, so the background. a is binary 10 10: ink 2, and the same twice means see-through.',
      wrong: { 0: 'The foreground switch is 40, and the left digit here is only 1.', 2: 'Upside down is 20. And the colour digit is a, not 1.' } },
    },
    {
      say: `<p>The screen is <b>two layers</b>. The background is a plain picture. The foreground lies over it,
        and on the foreground <b>colour 0 is glass</b>: wherever the foreground is 0 you see the background.</p>
        <p>That is what the <code>40</code> switch is for. A thing that moves (a pointer, a player) lives on the
        foreground. To move it you rub it out with ink 0 (sprite byte <code>40</code>), and the picture
        underneath was never touched.</p>
        <p>This program draws its pointer straight into the background. Move the mouse across the screen and
        watch what happens to the sea and the hearts.</p>`,
      task: `Put the pointer on the foreground, and rub it out at its old place before drawing it at the new one. <code>cursor/x</code> and <code>cursor/y</code> are there to remember the old place.`,
      code: CURSOR('\t.Mouse/x DEI2 .Screen/x DEO2\n\t.Mouse/y DEI2 .Screen/y DEO2\n\t#05 .Screen/sprite DEO'),
      check: r => {
        if (!r.replay) return 'Run it first.';
        const m = r.replay([{ mouse: [0x30, 0x30, 0] }, { mouse: [0x44, 0x42, 0] }, { mouse: [0x80, 0x68, 0] }]), base = r.replay([]);
        for (let i = 0; i < base.screen.bg.length; i++) if (m.screen.bg[i] !== base.screen.bg[i]) return 'The background changed when the mouse moved: the pointer is being drawn into the picture. Give its sprite byte the foreground switch, 40.';
        let lit = 0, right = 0;
        const at = r.at('pointer');
        for (let i = 0; i < m.screen.fg.length; i++) if (m.screen.fg[i]) lit++;
        for (let v = 0; v < 8; v++) for (let h = 0; h < 8; h++) if ((m.ram[at + v] >> (7 - h)) & 1 && m.screen.fg[0x80 + h + (0x68 + v) * m.screen.width]) right++;
        const want = bits(m.ram, at);
        if (right !== want) return 'After the mouse stops at x 0080, y 0068 the pointer should be on the foreground there.';
        return lit === want ? true : `There are ${lit} foreground pixels lit and one pointer is ${want}: old pointers are still there. Rub out at cursor/x, cursor/y with <code>#40</code> first.`;
      },
      hints: ['Three moves: (1) x and y from <code>.cursor/x LDZ2</code> and <code>.cursor/y LDZ2</code>, then <code>#40 .Screen/sprite DEO</code>. (2) Read the mouse, keep a copy: <code>.Mouse/x DEI2 DUP2 .cursor/x STZ2 .Screen/x DEO2</code>. (3) <code>#45 .Screen/sprite DEO</code>.'],
      solution: CURSOR(`\t( rub out the old one: ink 0 on the foreground is glass )
\t.cursor/x LDZ2 .Screen/x DEO2
\t.cursor/y LDZ2 .Screen/y DEO2
\t#40 .Screen/sprite DEO
\t( remember where it is now, and draw it there )
\t.Mouse/x DEI2 DUP2 .cursor/x STZ2 .Screen/x DEO2
\t.Mouse/y DEI2 DUP2 .cursor/y STZ2 .Screen/y DEO2
\t#45 .Screen/sprite DEO`),
    },
    {
      say: `<p><code>Screen/auto</code> is the screen doing your loop for you. Its low bits say what moves after
        each sprite, and its high digit says how many <i>extra</i> sprites one write draws:</p>
        <table><tr><td><code>01</code></td><td>x moves on by 8</td></tr>
        <tr><td><code>02</code></td><td>y moves on by 8</td></tr>
        <tr><td><code>04</code></td><td>the address moves on to the next sprite (8 bytes; 16 for two-bit ones)</td></tr>
        <tr><td><code>n0</code></td><td>draw n more sprites in the same write, laid out along the <i>other</i> axis</td></tr></table>
        <p>"The other axis" is the clever part. With <code>02</code> (y moves) and a length, one write draws a
        whole <b>row</b> going right, and <i>then</i> y moves down, ready for the next row. The boat in lesson 1
        used <code>#16</code>: two sprites a row, address moving, then down.</p>
        <p>Below, <code>@ring</code> is one picture cut into nine tiles: three rows of three.</p>`,
      task: `Draw the whole ring with one <code>Screen/auto</code> setting and three writes to <code>Screen/sprite</code>.`,
      code: RINGP('\t#45 .Screen/sprite DEO'),
      check: r => {
        if (!r.screen) return 'Run it first.';
        const at = r.at('ring');
        for (let t = 0; t < 9; t++) for (let v = 0; v < 8; v++) for (let h = 0; h < 8; h++) {
          const want = (r.ram[at + t * 8 + v] >> (7 - h)) & 1, x = 0x40 + (t % 3) * 8 + h, y = 0x40 + Math.floor(t / 3) * 8 + v;
          if (!!r.screen.pixel(x, y) !== !!want) return `Tile ${t + 1} of 9 isn't right yet (at x ${hx(x, 4)}, y ${hx(y, 4)}). <code>#26</code>: 2 more sprites a write, address and y move.`;
        }
        return r.size <= 130 ? true : `The ring is right, in ${r.size} bytes. With auto it takes three writes and about 120.`;
      },
      hints: ['<code>#26 .Screen/auto DEO</code>, then <code>#45 .Screen/sprite DEO</code> three times.'],
      solution: RINGP('\t#26 .Screen/auto DEO ( 2: three sprites a write. 6: the address moves on, and y moves down )\n\t#45 .Screen/sprite DEO\n\t#45 .Screen/sprite DEO\n\t#45 .Screen/sprite DEO'),
    },
    {
      say: `<p>Switch <code>80</code> makes a sprite <b>two bits a pixel</b>: four colours in one tile. It is 16
        bytes, and they are not interleaved. The first eight are a whole one-bit picture, <b>plane 1</b>. The
        next eight are another, <b>plane 2</b>. Lay one over the other, and each pixel's colour is</p>
        <pre>colour = (its bit in plane 1) + 2 × (its bit in plane 2)</pre>
        <p>So: in neither, colour 0. Only in plane 1, colour 1. Only in plane 2, colour 2. In both, 3.</p>
        <p>The colour digit now picks one of sixteen ways to repaint those four. <code>1</code> means "as
        drawn", and <code>5</code> is "as drawn, colour 0 see-through". <code>#81</code>: two-bit, background,
        as drawn.</p>
        <p>The flag below has only its top half so far, in colour 1.</p>`,
      task: `Finish the flag: top half colour 1, bottom left quarter colour 2, bottom right quarter colour 3. Only the sixteen bytes change.`,
      code: FLAG('ffff ffff 0000 0000', '0000 0000 0000 0000'),
      check: r => {
        if (!r.screen) return 'Run it first.';
        for (const [ox, oy] of [[0x40, 0x40], [0x58, 0x58]]) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const want = y < 4 ? 1 : x < 4 ? 2 : 3, got = r.screen.pixel(ox + x, oy + y);
          if (got !== want) return `Row ${y + 1}, pixel ${x + 1} of the flag is colour ${got}; it should be ${want}. ` + (want === 2 ? 'Colour 2 is a 1 in plane 2 only.' : want === 3 ? 'Colour 3 is a 1 in both planes.' : 'Colour 1 is a 1 in plane 1 only.');
        }
        return true;
      },
      hints: ['The bottom four rows of plane 2 are all ones (<code>ffff ffff</code>): that alone makes the bottom colour 2.',
        'To turn the right half of those rows into colour 3, plane 1 needs ones there too: <code>0f</code> is the right four pixels.'],
      solution: FLAG('ffff ffff 0f0f 0f0f', '0000 0000 ffff ffff'),
    },
    {
      say: `<p>Text on the screen is sprites: a <b>font</b> is a table of them, and the character picks the row.
        Lesson 9's OS drew letters this way. Numbers need one more thing, because they <b>change</b>.</p>
        <p>This counter is drawn every frame with see-through ink (<code>05</code>), so each new digit is drawn
        over the last one and they pile up into a blob. You could rub the old one out first. Cheaper: use
        <b>solid</b> ink, <code>01</code>, ink 1 on paper 0. The 0 pixels are drawn too, so every glyph wipes
        its own cell.</p>
        <p>And <code>draw-3d</code> only works up to 9. Three digits: hundreds are <code>n / 100</code>
        (<code>#64</code>), tens are <code>(n / 10) mod 10</code>, units <code>n mod 10</code>.</p>`,
      task: `Make the counter readable: solid digits, and all three of them (007, 008 ... 137).`,
      code: COUNT('\tdraw-digit ( right for 0 to 9, and then? )\n\tJMP2r', '#05'),
      frames: 30,
      check: r => {
        if (!r.replay) return 'Run it first.';
        const at = r.at('digits');
        for (const n of [7, 137, 240]) {
          const m = r.replay([{ frames: n }]), text = String(n).padStart(3, '0');
          for (let k = 0; k < 3; k++) for (let v = 0; v < 8; v++) for (let h = 0; h < 8; h++) {
            const want = (m.ram[at + (+text[k]) * 8 + v] >> (7 - h)) & 1;
            if (!!m.screen.pixel(0x40 + k * 8 + h, 0x40 + v) !== !!want) return `After ${n} frames the screen should read ${text}. Digit ${k + 1} isn't that` + (want ? '.' : ': there are pixels left over from earlier numbers (see-through ink). Use <code>#01</code>.');
          }
          if (m.u.wst.ptr) return 'The number is right, but the vector leaves bytes on the stack. draw-3d takes one byte and should leave none.';
        }
        return true;
      },
      hints: ['In draw-digit, <code>#05</code> becomes <code>#01</code>.',
        'draw-3d: <code>DUP #64 DIV draw-digit</code>, then <code>DUP #0a DIV #0a DIVk MUL SUB draw-digit</code>, then <code>#0a DIVk MUL SUB !draw-digit</code>.'],
      solution: COUNT('\tDUP #64 DIV draw-digit ( hundreds )\n\tDUP #0a DIV #0a DIVk MUL SUB draw-digit ( tens: n / 10, mod 10 )\n\t#0a DIVk MUL SUB !draw-digit ( units )', '#01'),
    },
    {
      say: `<p>Games and editors don't store their screens as pixels. They store a <b>tile map</b>: one byte a
        cell, saying which tile goes there. This room is 16 cells across and 6 down: 96 bytes for a picture
        that would be 768 bytes as sprites.</p>
        <p>Making the map 16 wide is deliberate. Cell number <i>i</i> splits into column and row with no
        division at all: the low hex digit is the column, the high one is the row. <code>#0f AND</code> and
        <code>#04 SFT</code>.</p>
        <p>The loop below works out x and y for every cell, and then draws a wall in every one, because it never
        looks at the map.</p>`,
      task: `Read the tile for cell <i>i</i> out of <code>@map</code> (it is at <code>map + i</code>). Then put one more heart (<code>03</code>) somewhere in the room.`,
      code: ROOM('#01'),
      check: r => {
        if (!r.screen) return 'Run it first.';
        const map = r.at('map'), tiles = r.at('tiles');
        if (map === undefined || tiles === undefined) return 'Keep the labels @map and @tiles.';
        for (let i = 0; i < 96; i++) for (let v = 0; v < 8; v++) for (let h = 0; h < 8; h++) {
          const want = (r.ram[tiles + (r.ram[map + i] & 3) * 8 + v] >> (7 - h)) & 1;
          if (!!r.screen.pixel(0x40 + (i & 15) * 8 + h, 0x40 + (i >> 4) * 8 + v) !== !!want) return `Cell ${hx(i)} (column ${i & 15}, row ${i >> 4}) should show tile ${r.ram[map + i]}. Inside the loop: <code>DUP #00 SWP ;map ADD2 LDA</code>.`;
        }
        let hearts = 0; for (let i = 0; i < 96; i++) if (r.ram[map + i] === 3) hearts++;
        if (r.wst.length) return 'The room is right, but draw-map leaves something on the stack.';
        return hearts >= 4 ? true : 'The map is drawn. Now change one <code>00</code> in @map to <code>03</code>: a fourth heart.';
      },
      hints: ['Replace the <code>#01</code> with <code>DUP #00 SWP ;map ADD2 LDA</code>: copy i, make it a short, add where the map starts, load that byte.'],
      solution: ROOM('DUP #00 SWP ;map ADD2 LDA', MAP_ROWS.map((l, i) => i === 3 ? '01 00 00 00 00 01 01 00 00 03 00 00 00 00 00 01' : l)),
    },
  ],
  outro: 'Flips, layers, auto, planes, fonts and maps: that is every drawing trick in Left, Noodle and Orca. Next, the speaker.',
};

export const lessonsA = [layout, devices, sprites];
