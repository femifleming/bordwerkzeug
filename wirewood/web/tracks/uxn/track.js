// uxn: uxn and Uxntal from zero. The app isn't written in Uxntal: it teaches it, on a little
// Varvara written in JavaScript (uxn.js + uxnasm.js), with the real uxnasm/uxncli/uxnemu one button away.
import { lessonsA } from './lessons-deep.js';
import { uxnBench, replay } from './bench.js';
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
import { assemble } from './uxnasm.js';
import { Varvara } from './uxn.js';
import { SYSTEM, CONSOLE, SCREEN, AUDIO, SETUP, BOAT, BYTEBEAT, OS } from './programs.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const hx = v => v.toString(16).padStart(2, '0');
const showStack = s => s.length ? s.map(hx).join(' ') : 'nothing';
const hasStack = (want, why) => r => same(r.wst || [], want) ? true : `The stack holds ${showStack(r.wst || [])}; it should hold ${showStack(want)}.` + (why ? ' ' + why : '');
const says = (want, why) => r => r.text === want ? true : r.text ? `It printed ${JSON.stringify(r.text)}; it should print ${JSON.stringify(want)}.` + (why ? ' ' + why : '') : 'Nothing was printed yet. ' + (why || '');

const HEAD = `${CONSOLE}\n\n`;
const WAVE = '@wave 0020 4060 80a0 c0e0 ffe0 c0a0 8060 4020';

export default {
  id: 'uxn', name: 'uxn', tagline: 'uxn and Uxntal: a whole small computer', glyph: '#', color: '#b9a6f2', ink: '#17112b', order: 7, hp: 8,
  lang: 'tal',
  css: 'tracks/uxn/style.css',
  about: `<p><b>uxn</b> is a tiny imaginary computer, small enough to understand all the way down. It was made by
    <b>Hundred Rabbits</b>, Devine Lu Linvega and Rek Bell, two artists who live and work on a small sailboat, Pino.
    Out at sea, power comes from solar panels and computers are old and few, so they wanted software that would keep
    running on almost anything, for a very long time. uxn is their answer: write a program once, and any machine that
    has a few hundred lines of uxn emulator can run it, from a laptop to a Game Boy-sized handheld.</p>
    <p>You talk to it in <b>Uxntal</b>, its assembly language: short words that push bytes onto a stack and act on them.
    It sounds severe. It turns out to be cosy. In nine lessons you'll print words, draw sprites, play notes, run the
    guide's bytebeat, and build your own small operating system with a menu and two apps.</p>`,
  benches: { uxn: uxnBench },

  lessons: [
    {
      id: 'why', title: 'a whole small computer', minutes: 8, bench: 'uxn',
      blurb: 'who made uxn, why it exists, and a little boat',
      steps: [
        {
          say: `<p>Most computers are built to be replaced. Hundred Rabbits found that out the hard way: sailing
            far from shops and fast internet, every tool that needed the newest machine, a cloud account or a big
            download stopped working for them.</p>
            <p>So Devine designed <b>uxn</b>: a computer that doesn't exist as a chip, only as a description so
            small that you can write an emulator for it in an afternoon. Their drawing program
            (Noodle), their livecoding sequencer (Orca, where your Orca Seaflake began), their text editor and their games all run on uxn. Copy the
            <code>.rom</code> file to any machine with an emulator and it just works.</p>
            <p>The idea has a name: <b>permacomputing</b>, computing that is kind to small, old and low-power
            machines, and that lasts. You can read all of it at <a href="https://wiki.xxiivv.com/site/uxn.html">xxiivv.com</a>,
            Devine's wiki, which is itself served from a tiny static site.</p>`,
        },
        {
          say: `<p>Here's a whole Uxntal program. Don't read it closely yet: by lesson 7 every word will make sense.
            Notice the shape: some names on top (the <i>devices</i>, the screen), then <code>|0100</code>, where every
            uxn program starts, then words, then a little data at the bottom: the pictures, as hex.</p>`,
          task: `Press <b>▶ run</b> and look at the screen on the right.`,
          code: BOAT,
          check: r => r.ok && r.screen && r.screen.sprites >= 4 ? true : 'Press run: a boat should appear on the screen.',
          solution: BOAT,
        },
        {
          say: `<p>What just happened, in three parts:</p>
            <ol><li><b>Uxntal</b>, the text you see, was turned into bytes by an <b>assembler</b>. The real one is
            called <code>uxnasm</code>; this bench has a copy written in JavaScript that makes the same bytes.</li>
            <li>The bytes (a <b>ROM</b>, 141 of them here) were loaded into <b>uxn</b>: a processor with 64 KB of
            memory and two small stacks.</li>
            <li>uxn talked to <b>Varvara</b>, the computer around it: a screen, a console, audio, a controller,
            a mouse. Devine split them so the processor stays tiny and the devices can grow.</li></ol>
            <p>The bench shows all of it: the screen, the two stacks, the memory around the <b>program counter</b>
            (the address of the next instruction), and a console. The button <b>real uxnemu ↗</b> opens your
            program in the real uxn emulator on this Mac.</p>`,
          quiz: { q: 'Why does uxn exist?', options: [
            'to be the fastest way to run games',
            'so software keeps working on small, old, low-power computers, for a long time',
            'to replace JavaScript in web browsers'], answer: 1,
          why: 'Yes. Small enough to emulate anywhere, simple enough to understand completely: that is the whole point.',
          wrong: { 0: 'It is deliberately slow and small. Speed is the thing it gave up.', 2: 'It lives alongside everything else; it replaces nothing.' } },
        },
      ],
      outro: 'You ran your first uxn ROM. Next: the stack, the one idea everything else stands on.',
    },

    {
      id: 'stack', title: 'hex and the stack', minutes: 12, bench: 'uxn',
      blurb: 'bytes in hex, pushing them, and words that act on them',
      steps: [
        {
          say: `<p>uxn counts in <b>hexadecimal</b>: sixteen digits, <code>0-9</code> then <code>a-f</code>
            (a is ten, f is fifteen). You know these already: in CSS, <code>#ff8800</code> is three bytes, red
            <code>ff</code>, green <code>88</code>, blue <code>00</code>. Two hex digits make one <b>byte</b>:
            <code>00</code> to <code>ff</code>, 0 to 255.</p>
            <p>uxn keeps its work on a <b>stack</b>: a pile of bytes where you can only add or take from the top,
            like a stack of plates. In Uxntal, <code>#12</code> means "push the byte 12 onto the stack".</p>
            <pre>|0100
  #01 #02 #03
BRK</pre>
            <p><code>|0100</code> says "put the program at address 0100": the first 256 bytes of memory are kept
            for other things. <code>BRK</code> (break) means "stop, I'm done".</p>`,
          task: `Run it and watch the <b>working stack</b> on the right. Then add a fourth byte, <code>#04</code>, before BRK.`,
          code: `|0100\n\t#01 #02 #03\nBRK\n`,
          check: hasStack([1, 2, 3, 4], 'Add #04 after #03.'),
          solution: `|0100\n\t#01 #02 #03 #04\nBRK\n`,
        },
        {
          say: `<p>Words in capitals are <b>opcodes</b>: instructions. <code>ADD</code> takes the top two bytes off the
            stack, adds them, and pushes the answer:</p>
            <pre>#02 #03 ADD     ( the stack is now 05 )</pre>
            <p>Text in <code>( )</code> is a comment, like <code>&lt;!-- --&gt;</code> in HTML. The brackets need
            spaces around them.</p>
            <p>Hex keeps counting past 9: <code>#09 #01 ADD</code> gives <code>0a</code>, not 10.</p>`,
          task: `Leave exactly one byte, <code>0a</code>, on the stack, made with ADD.`,
          code: `|0100\n\t#02 #03 ADD\nBRK\n`,
          check: r => !/ADD/.test(r.source || '') ? 'Use ADD to make it.' : hasStack([0x0a], 'Two numbers that add up to ten: #04 #06, or #09 #01.')(r),
          hints: ['Ten in hex is <code>0a</code>. So <code>#04 #06 ADD</code>, or <code>#07 #03 ADD</code>.'],
          solution: `|0100\n\t#04 #06 ADD\nBRK\n`,
        },
        {
          say: `<p>Some words just move bytes around:</p>
            <table><tr><td><code>DUP</code></td><td>copy the top: <code>a</code> → <code>a a</code></td></tr>
            <tr><td><code>POP</code></td><td>throw the top away</td></tr>
            <tr><td><code>SWP</code></td><td>swap the top two: <code>a b</code> → <code>b a</code></td></tr>
            <tr><td><code>OVR</code></td><td>copy the second one over: <code>a b</code> → <code>a b a</code></td></tr>
            <tr><td><code>ROT</code></td><td>bring the third to the top: <code>a b c</code> → <code>b c a</code></td></tr></table>
            <p>Uxntal people write what a word does as <code>( before -- after )</code>, the top on the right.</p>`,
          task: `Start from <code>#05 #03</code> and, using only these words, leave <code>03 05 03</code>.`,
          code: `|0100\n\t#05 #03\nBRK\n`,
          check: r => (r.source || '').split('#').length - 1 !== 2 ? 'Keep just the two literals #05 #03, and move them with words.' : hasStack([3, 5, 3])(r),
          hints: ['First SWP turns <code>05 03</code> into <code>03 05</code>. What copies the second one to the top?'],
          solution: `|0100\n\t#05 #03 SWP OVR\nBRK\n`,
        },
        {
          say: `<p>A byte only has room for 256 values, so arithmetic goes round like a clock: <code>#ff #01 ADD</code>
            is <code>00</code>, and going below zero comes back from the top.</p>`,
          quiz: { q: 'What is on the stack after <code>#10 #20 SUB</code>?', options: ['<code>10</code>', '<code>f0</code>', '<code>-10</code>', '<code>30</code>'], answer: 1,
            why: 'Right. 10 - 20 goes 16 below zero, which wraps round to f0 (240). No minus signs on a byte.',
            wrong: { 0: 'SUB takes the top (20) away from the one under it (10).', 2: 'A byte has no minus sign: it wraps round.', 3: 'That would be ADD.' } },
        },
        {
          say: `<p>Because the numbers come first and the word after, you never need brackets for sums.
            <i>(2 + 3) × 4</i> becomes:</p><pre>#02 #03 ADD #04 MUL</pre>
            <p>Read it as a recipe: push 2, push 3, add them (5), push 4, multiply. This is called
            <b>postfix</b>, and Forth, PostScript and old HP calculators work the same way.</p>`,
          task: `Compute <i>(7 - 2) × 3</i> and leave only the answer. (It's fifteen: what is that in hex?)`,
          code: `|0100\n\t\nBRK\n`,
          check: r => /MUL/.test(r.source || '') && /SUB/.test(r.source || '') ? hasStack([0x0f], 'Fifteen is 0f.')(r) : 'Use SUB and MUL.',
          hints: ['<code>#07 #02 SUB</code> leaves 05. Then push 3 and multiply.'],
          solution: `|0100\n\t#07 #02 SUB #03 MUL\nBRK\n`,
        },
      ],
      outro: 'Push, then act. Everything in uxn is that, all the way up to an operating system.',
    },

    {
      id: 'hello', title: 'hello: #18 DEO', minutes: 12, bench: 'uxn',
      blurb: 'devices, and your first words on the console',
      steps: [
        {
          say: `<p>uxn talks to the world through <b>devices</b>. Each has sixteen <b>ports</b>, little numbered
            mailboxes. The console's port for writing a character is <code>18</code>.</p>
            <p><code>DEO</code> (device out) takes two bytes: a value and a port. So</p>
            <pre>#68 #18 DEO</pre><p>sends <code>68</code> to port <code>18</code>, and the console prints the
            character whose code is 68: an <code>h</code>. Every letter has a number (its ASCII code):</p>
            <table><tr><td>a 61</td><td>e 65</td><td>h 68</td><td>i 69</td><td>n 6e</td><td>o 6f</td><td>u 75</td><td>x 78</td></tr>
            <tr><td colspan=8>space 20, newline 0a, the digit 0 is 30, 1 is 31...</td></tr></table>`,
          task: `Print <code>hi</code> and then a newline.`,
          code: `|0100\n\t#68 #18 DEO\nBRK\n`,
          check: says('hi\n', 'h is 68, i is 69, newline is 0a, each sent to port 18.'),
          solution: `|0100\n\t#68 #18 DEO\n\t#69 #18 DEO\n\t#0a #18 DEO\nBRK\n`,
        },
        {
          say: `<p>Numbers for ports are hard to remember, so programs start by <b>naming</b> them:</p>
            <pre>${esc(CONSOLE)}</pre>
            <p><code>|10</code> moves to address 10 (the console's ports), <code>@Console</code> names that
            address, and each <code>&amp;name $n</code> names the next port and skips <code>n</code> bytes. Nothing is
            written: it's a map. Now <code>.Console/write</code> pushes the byte <code>18</code> for you.
            The <code>.</code> rune means "push this label's one-byte address".</p>
            <p>And you don't need to look up letters: <code>LIT "h</code> pushes the code for h.
            (<code>"h</code> writes the letter's byte; <code>LIT</code> before it says "push the next byte".)</p>`,
          task: `Print your name (or any word of three letters or more) and a newline, using <code>.Console/write</code>.`,
          code: `${HEAD}|0100\n\tLIT "h .Console/write DEO\nBRK\n`,
          check: r => !/\.Console\/write/.test(r.source || '') ? 'Use .Console/write as the port.' : (r.text || '').trim().length >= 3 && r.text.endsWith('\n') ? true : 'Three letters or more, then #0a for the newline.',
          solution: `${HEAD}|0100\n\tLIT "f .Console/write DEO\n\tLIT "e .Console/write DEO\n\tLIT "m .Console/write DEO\n\tLIT "i .Console/write DEO\n\t#0a .Console/write DEO\nBRK\n`,
        },
        {
          say: `<p>Typing <code>.Console/write DEO</code> every time is a lot. A <b>macro</b> gives a few words a
            name, and Uxntal pastes them in wherever you use it:</p>
            <pre>%emit { .Console/write DEO }

|0100
  LIT "o emit LIT "k emit</pre>
            <p>Macros come first, before they're used. It's copy and paste, done by the assembler.</p>`,
          task: `Make an <code>emit</code> macro and print <code>uxn</code> and a newline with it.`,
          code: `${HEAD}%emit { .Console/write DEO }\n\n|0100\n\t\nBRK\n`,
          check: r => !/%emit/.test(r.source || '') ? 'Keep the %emit macro and use it.' : says('uxn\n')(r),
          solution: `${HEAD}%emit { .Console/write DEO }\n\n|0100\n\tLIT "u emit LIT "x emit LIT "n emit\n\t#0a emit\nBRK\n`,
        },
        {
          quiz: { q: 'What does <code>#0a #18 DEO</code> do?', options: ['adds 0a and 18', 'prints a newline', 'stops the program'], answer: 1,
            why: 'Yes: 0a is the newline character, sent to port 18, the console.',
            wrong: { 0: 'DEO isn\'t arithmetic: it sends the value 0a to the device port 18.' } },
        },
      ],
      outro: 'You have a voice: port 18. Everything uxn does outside itself is a DEO like that one.',
    },

    {
      id: 'modes', title: 'shorts, keep and return', minutes: 15, bench: 'uxn',
      blurb: 'the three letters that change every opcode: 2, k and r',
      steps: [
        {
          say: `<p>A byte stops at <code>ff</code>. For bigger numbers uxn uses a <b>short</b>: two bytes, four hex
            digits, <code>0000</code> to <code>ffff</code> (65535). Memory addresses are shorts too.</p>
            <p><code>#1234</code> pushes a short (two bytes, 12 then 34). Put a <code>2</code> after any opcode and it
            works on shorts: <code>ADD2</code>, <code>DUP2</code>, <code>SWP2</code>...</p>
            <pre>#0100 #0001 ADD2     ( 01 01 )</pre>`,
          task: `Add the shorts <code>#0100</code> and <code>#00ff</code> with ADD2.`,
          code: `|0100\n\t\nBRK\n`,
          check: r => !/ADD2/.test(r.source || '') ? 'Use ADD2.' : hasStack([0x01, 0xff])(r),
          solution: `|0100\n\t#0100 #00ff ADD2\nBRK\n`,
        },
        {
          say: `<p>Normally an opcode uses up its inputs. Add a <code>k</code> (<b>keep</b>) and it leaves them where
            they were and puts the answer on top:</p>
            <pre>#02 #03 ADDk     ( 02 03 05 )</pre>
            <p>Handy when you still need the numbers afterwards.</p>`,
          task: `From <code>#04 #06</code>, leave <code>04 06 0a</code> with one word.`,
          code: `|0100\n\t#04 #06\nBRK\n`,
          check: hasStack([4, 6, 0x0a], 'ADDk keeps both and adds.'),
          solution: `|0100\n\t#04 #06 ADDk\nBRK\n`,
        },
        {
          say: `<p>uxn has a second stack: the <b>return stack</b>. Its main job comes in a moment, but you can park
            things there. <code>STH</code> (stash) moves the top byte from the working stack to the return stack,
            and an <code>r</code> on any opcode makes it work on the return stack instead: <code>STHr</code> brings a
            byte back, <code>LITr</code> pushes straight onto it.</p>
            <p>Modes combine in any order: <code>ADD2kr</code> adds two shorts on the return stack and keeps them.</p>`,
          task: `End with <code>07</code> on the working stack and <code>05</code> on the return stack.`,
          code: `|0100\n\t#05\nBRK\n`,
          check: r => same(r.rst || [], [5]) && same(r.wst || [], [7]) ? true : `Working: ${showStack(r.wst || [])}, return: ${showStack(r.rst || [])}. Push 05, STH it, then push 07.`,
          solution: `|0100\n\t#05 STH #07\nBRK\n`,
        },
        {
          say: `<p>Now its real job. A word that isn't an opcode, a number or a macro is a <b>call</b>: uxn writes
            down where it is (pushes the address onto the return stack) and jumps to the label. At the end of the
            routine, <code>JMP2r</code> jumps back to the address on top of the return stack. The return stack
            remembers the way home.</p>
            <p>Here are two little routines that print a byte as two hex digits. <code>@print-byte</code> makes a
            label; <code>#04 SFT</code> shifts the byte right by four bits (keeps the first hex digit),
            <code>#0f AND</code> keeps the second. <code>?{ #27 ADD }</code> skips the part in braces when the digit is
            below a (you'll meet <code>?</code> properly in the next lesson).</p>`,
          task: `Run it (it prints <code>2a</code>). Then add a <code>print-short</code> routine that prints both bytes of a short, and print <code>#00ff #0001 ADD2</code> with it.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t#0c #1e ADD print-byte\n\t#0a .Console/write DEO\nBRK\n\n@print-byte ( byte -- )\n\tDUP #04 SFT print-digit\n\t#0f AND print-digit\n\tJMP2r\n\n@print-digit ( 0-f -- )\n\tDUP #0a LTH ?{ #27 ADD }\n\t#30 ADD .Console/write DEO\n\tJMP2r\n`,
          check: r => !/ADD2/.test(r.source || '') ? 'Add the shorts with ADD2 and print the result.' : says('0100\n', 'A short is two bytes with the high one underneath: SWP them, print-byte, print-byte.')(r),
          hints: ['<code>@print-short ( short* -- ) SWP print-byte print-byte JMP2r</code>: the low byte is on top, so swap first.'],
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t#00ff #0001 ADD2 print-short\n\t#0a .Console/write DEO\nBRK\n\n@print-short ( short* -- )\n\tSWP print-byte print-byte\n\tJMP2r\n\n@print-byte ( byte -- )\n\tDUP #04 SFT print-digit\n\t#0f AND print-digit\n\tJMP2r\n\n@print-digit ( 0-f -- )\n\tDUP #0a LTH ?{ #27 ADD }\n\t#30 ADD .Console/write DEO\n\tJMP2r\n`,
        },
        {
          quiz: { q: 'What does <code>#03 INCk</code> leave on the stack?', options: ['<code>04</code>', '<code>03 04</code>', '<code>03 03</code>'], answer: 1,
            why: 'Yes: keep leaves the 03 and puts its increment, 04, on top.' },
        },
      ],
      outro: '2 for shorts, k to keep, r for the other stack. Every opcode, three letters, eight combinations.',
    },

    {
      id: 'loops', title: 'labels and loops', minutes: 15, bench: 'uxn',
      blurb: 'jumping back to do it again, and strings in memory',
      steps: [
        {
          say: `<p>A <b>label</b> names a place in the program. <code>&amp;loop</code> is a <i>sub-label</i>: it belongs to the
            label above it (<code>@on-reset/loop</code>). <code>?&amp;loop</code> means "take the top byte; if it isn't
            zero, jump to loop". That's a loop:</p>
            <pre>#00
&amp;loop
  DUP #30 ADD .Console/write DEO   ( print the digit )
  INC DUP #0a NEQ ?&amp;loop          ( add 1; not 0a yet? again )
POP</pre>
            <p><code>NEQ</code> (not equal) pushes 01 if the two bytes differ and 00 if they're the same.
            Adding <code>30</code> turns 0-9 into the characters <code>0</code>-<code>9</code>.</p>`,
          task: `Run it, then make it count only from 0 to 4.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t#00\n\t&loop\n\t\tDUP #30 ADD .Console/write DEO\n\t\tINC DUP #0a NEQ ?&loop\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
          check: says('01234\n', 'Stop when the counter reaches 05.'),
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t#00\n\t&loop\n\t\tDUP #30 ADD .Console/write DEO\n\t\tINC DUP #05 NEQ ?&loop\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
        },
        {
          say: `<p>Text lives in memory as bytes. <code>@hello "hello 20 "sailor 0a 00</code> writes the letters,
            a space (20), a newline and a 00 to mark the end. <code>;hello</code> pushes its address (a short).</p>
            <p><code>LDA</code> (load) reads the byte at an address; <code>LDAk</code> reads it and keeps the address.
            So this routine prints bytes until it meets the 00:</p>
            <pre>@print-str ( str* -- )
  &amp;while
    LDAk .Console/write DEO
    INC2 LDAk ?&amp;while
  POP2
  JMP2r</pre>`,
          task: `Change the text so it prints <code>ahoy uxn</code>.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t;hello print-str\nBRK\n\n@print-str ( str* -- )\n\t&while\n\t\tLDAk .Console/write DEO\n\t\tINC2 LDAk ?&while\n\tPOP2\n\tJMP2r\n\n@hello "hello 20 "sailor 0a 00\n`,
          check: r => /ahoy uxn/.test(r.text || '') ? true : 'Edit the @hello line: "ahoy 20 "uxn 0a 00.',
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t;hello print-str\nBRK\n\n@print-str ( str* -- )\n\t&while\n\t\tLDAk .Console/write DEO\n\t\tINC2 LDAk ?&while\n\tPOP2\n\tJMP2r\n\n@hello "ahoy 20 "uxn 0a 00\n`,
        },
        {
          say: `<p><code>?</code> jumps only when the byte isn't zero; <code>!</code> always jumps. And the braces you saw
            before are a <b>lambda</b>, a nameless label: <code>?{ ... }</code> skips over the inside when the byte
            isn't zero. Read it as "unless".</p>
            <pre>DUP #01 AND ?{ ( only even numbers get here ) }</pre>
            <p><code>#01 AND</code> keeps the lowest bit: 1 for odd numbers, 0 for even.</p>`,
          task: `Print only the even digits: <code>02468</code> and a newline.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t#00\n\t&loop\n\t\tDUP #30 ADD .Console/write DEO\n\t\tINC DUP #0a LTH ?&loop\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
          check: says('02468\n', 'Wrap the printing line in DUP #01 AND ?{ ... }.'),
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t#00\n\t&loop\n\t\tDUP #01 AND ?{ DUP #30 ADD .Console/write DEO }\n\t\tINC DUP #0a LTH ?&loop\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
        },
        {
          say: `<p>Counting down is often simpler, because <code>?</code> already asks "is it zero yet?".</p>`,
          task: `Print <code>9876543210</code> and a newline.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t#0a\n\t&loop\n\t\t\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
          check: says('9876543210\n'),
          hints: ['Inside the loop: <code>#01 SUB</code>, then print a copy (<code>DUP #30 ADD .Console/write DEO</code>), then <code>DUP ?&amp;loop</code>.'],
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t#0a\n\t&loop\n\t\t#01 SUB\n\t\tDUP #30 ADD .Console/write DEO\n\t\tDUP ?&loop\n\tPOP\n\t#0a .Console/write DEO\nBRK\n`,
        },
        {
          quiz: { q: 'What is the difference between <code>!loop</code> and <code>?loop</code>?', options: [
            'none, they are spellings of the same thing',
            '<code>!</code> always jumps; <code>?</code> takes a byte and jumps only if it isn\'t zero',
            '<code>!</code> calls a routine; <code>?</code> returns from one'], answer: 1,
            why: 'Yes. And a bare word, <code>loop</code>, would call it (and expect a JMP2r back).' },
        },
      ],
      outro: 'Loops, strings and conditions: that is most of programming, in about six words.',
    },

    {
      id: 'memory', title: 'memory: LDA STA LDZ STZ', minutes: 12, bench: 'uxn',
      blurb: 'variables, the zero page, and changing bytes in place',
      steps: [
        {
          say: `<p>The stack is for working; <b>memory</b> is for keeping. uxn has 65536 bytes of it. The first 256
            (addresses <code>0000</code>-<code>00ff</code>) are the <b>zero page</b>: their addresses fit in one byte,
            so they're quick to reach. That makes them the place for variables:</p>
            <pre>|0000 @counter $1      ( name one byte of the zero page )

.counter LDZ           ( read it: load from zero page )
INC .counter STZ       ( add 1 and store it back )</pre>
            <p>Watch the stack after each word: <code>STZ</code> takes a value and an address.</p>`,
          task: `Make <code>counter</code> end up as <code>03</code>.`,
          code: `${HEAD}|0000 @counter $1\n\n|0100 @on-reset ( -> )\n\t.counter LDZ INC .counter STZ\nBRK\n`,
          check: r => r.ram && r.at && r.ram[r.at('counter')] === 3 ? true : `counter is ${r.ram && r.at ? hx(r.ram[r.at('counter')]) : '?'}. Run the line three times, or loop it.`,
          solution: `${HEAD}|0000 @counter $1\n\n|0100 @on-reset ( -> )\n\t.counter LDZ INC .counter STZ\n\t.counter LDZ INC .counter STZ\n\t.counter LDZ INC .counter STZ\nBRK\n`,
        },
        {
          say: `<p>For anywhere else in memory, use the whole address: <code>;word</code> pushes a short, and
            <code>LDA</code> reads the byte there. Add to the address to move along:</p>
            <pre>;word #0002 ADD2 LDA     ( the third letter of word )</pre>`,
          task: `Print the <b>last</b> letter of <code>wave</code> (and a newline).`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t;word LDA .Console/write DEO\n\t#0a .Console/write DEO\nBRK\n\n@word "wave 00\n`,
          check: says('e\n', 'The e is three bytes after the w: ;word #0003 ADD2.'),
          solution: `${HEAD}|0100 @on-reset ( -> )\n\t;word #0003 ADD2 LDA .Console/write DEO\n\t#0a .Console/write DEO\nBRK\n\n@word "wave 00\n`,
        },
        {
          say: `<p><code>STA</code> stores a byte at an address: <code>( value addr* -- )</code>. Programs and data
            share the same memory, so you can change a word while the program runs:</p>
            <pre>LIT "c ;word STA      ( wave becomes cave )</pre>`,
          task: `Turn <code>wave</code> into <code>wove</code> with STA, then print it with print-str.`,
          code: `${HEAD}|0100 @on-reset ( -> )\n\t\n\t;word print-str\nBRK\n\n@print-str ( str* -- )\n\t&while\n\t\tLDAk .Console/write DEO\n\t\tINC2 LDAk ?&while\n\tPOP2\n\tJMP2r\n\n@word "wave 0a 00\n`,
          check: r => !/STA/.test(r.source || '') ? 'Use STA to change the letter.' : says('wove\n', 'The a is one byte after the w: ;word INC2.')(r),
          solution: `${HEAD}|0100 @on-reset ( -> )\n\tLIT "o ;word INC2 STA\n\t;word print-str\nBRK\n\n@print-str ( str* -- )\n\t&while\n\t\tLDAk .Console/write DEO\n\t\tINC2 LDAk ?&while\n\tPOP2\n\tJMP2r\n\n@word "wave 0a 00\n`,
        },
        {
          quiz: { q: 'Why does <code>.counter LDZ</code> take one byte less than <code>;counter LDA</code>?', options: [
            'zero-page addresses fit in one byte, so <code>.</code> pushes a byte instead of a short',
            'LDZ is a faster opcode', 'the zero page is on a different chip'], answer: 0,
            why: 'Exactly: <code>.counter</code> is LIT 00, <code>;counter</code> is LIT2 0000. Small machines care about every byte.' },
        },
      ],
      outro: 'Memory holds your variables, your text, your pictures and your program, all as bytes. Next, pictures.',
    },

    {
      id: 'screen', title: 'the screen: pixels, then sprites', minutes: 18, bench: 'uxn',
      blurb: 'colours, one pixel, a line, a sprite, and a frame vector for movement',
      steps: [
        {
          say: `<p>The screen is device <code>20</code>. You set <code>x</code> and <code>y</code> (shorts), then write a
            colour to <code>pixel</code>. There are four colours, 0 to 3, and you choose them with three shorts on the
            System device: one for red, one for green, one for blue, one hex digit per colour.</p>
            <pre>#f07c .System/r DEO2</pre>
            <p>That's the red of each colour: colour 0 gets <code>f</code>, colour 1 <code>0</code>, colour 2 <code>7</code>, colour 3 <code>c</code>. Green and blue work the same.</p>
            <p>So colour 0 is <code>#fff</code> paper, 1 is <code>#000</code> ink, 2 is <code>#7db</code> sea and 3 is
            <code>#c62</code> sail. Just like CSS short colours.</p>`,
          task: `Move the pixel to x <code>0040</code>, y <code>0030</code>, in colour 2.`,
          code: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t( one pixel )\n\t#0020 .Screen/x DEO2\n\t#0020 .Screen/y DEO2\n\t#01 .Screen/pixel DEO\nBRK\n`,
          check: r => r.screen && r.screen.pixel(0x40, 0x30) === 2 ? true : 'x 0040, y 0030, and #02 to Screen/pixel.',
          solution: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t( one pixel )\n\t#0040 .Screen/x DEO2\n\t#0030 .Screen/y DEO2\n\t#02 .Screen/pixel DEO\nBRK\n`,
        },
        {
          say: `<p>The screen can move by itself: write <code>01</code> to <code>Screen/auto</code> and every pixel
            moves x one to the right afterwards. A loop then draws a line:</p>
            <pre>#01 .Screen/auto DEO
#20 &amp;line
  #01 .Screen/pixel DEO
  #01 SUB DUP ?&amp;line
POP</pre>`,
          task: `Draw a line at least 64 (hex <code>40</code>) pixels long.`,
          code: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0020 .Screen/x DEO2\n\t#0040 .Screen/y DEO2\n\t#01 .Screen/auto DEO\n\t#20\n\t&line\n\t\t#01 .Screen/pixel DEO\n\t\t#01 SUB DUP ?&line\n\tPOP\nBRK\n`,
          check: r => {
            if (!r.screen) return 'Run it first.';
            let best = 0;
            for (let y = 0; y < r.screen.height; y++) { let n = 0; for (let x = 0; x < r.screen.width; x++) if (r.screen.pixel(x, y)) n++; best = Math.max(best, n); }
            return best >= 64 ? true : `The longest row has ${best} pixels. Start the counter at #40.`;
          },
          solution: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0020 .Screen/x DEO2\n\t#0040 .Screen/y DEO2\n\t#01 .Screen/auto DEO\n\t#40\n\t&line\n\t\t#01 .Screen/pixel DEO\n\t\t#01 SUB DUP ?&line\n\tPOP\nBRK\n`,
        },
        {
          say: `<p>A <b>sprite</b> is an 8 by 8 picture in eight bytes, one byte a row, one bit a pixel. Write the
            bytes in binary and you can see it:</p>
            <pre>0 1 1 0 1 1 0 0   6c
1 1 1 1 1 1 1 0   fe
1 1 1 1 1 1 1 0   fe
0 1 1 1 1 1 0 0   7c
0 0 1 1 1 0 0 0   38
0 0 0 1 0 0 0 0   10</pre>
            <p>Point <code>Screen/addr</code> at the bytes and write to <code>Screen/sprite</code>. The sprite byte
            picks the colour: <code>45</code> draws the 1 bits in colour 1 and leaves the 0 bits see-through;
            <code>4a</code> uses colour 2, <code>4f</code> colour 3.</p>`,
          task: `Draw the heart, then a second heart 8 pixels to the right in a different colour.`,
          code: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0040 .Screen/x DEO2\n\t#0040 .Screen/y DEO2\n\t;heart .Screen/addr DEO2\n\t#45 .Screen/sprite DEO\nBRK\n\n@heart 006c fefe 7c38 1000\n`,
          check: r => {
            if (!r.screen) return 'Run it first.';
            const cols = new Set(); for (let y = 0; y < r.screen.height; y++) for (let x = 0; x < r.screen.width; x++) { const c = r.screen.pixel(x, y); if (c) cols.add(c); }
            return r.screen.sprites >= 2 && cols.size >= 2 ? true : r.screen.sprites < 2 ? 'Draw a second sprite: set x to 0048, then write to Screen/sprite again.' : 'Use a different sprite byte for the second one (4a or 4f).';
          },
          solution: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0040 .Screen/x DEO2\n\t#0040 .Screen/y DEO2\n\t;heart .Screen/addr DEO2\n\t#45 .Screen/sprite DEO\n\t#0048 .Screen/x DEO2\n\t#4f .Screen/sprite DEO\nBRK\n\n@heart 006c fefe 7c38 1000\n`,
        },
        {
          say: `<p>Things move because of <b>vectors</b>. A vector is the address of a routine that Varvara calls
            when something happens. Give the screen one, and it's called 60 times a second:</p>
            <pre>;on-frame .Screen/vector DEO2</pre>
            <p>The program at <code>|0100</code> sets things up and ends with BRK. Then uxn waits; each frame it runs
            <code>on-frame</code> until that BRKs too. To move a sprite: rub it out (sprite byte <code>40</code>
            draws the 1 bits in colour 0), change x, draw it again.</p>`,
          task: `Run it: the heart drifts right. Make it move <b>down</b> instead (use a <code>pos</code> for y).`,
          code: `${SYSTEM}\n${SCREEN}\n\n|0000 @pos $2\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0040 .Screen/y DEO2\n\t;heart .Screen/addr DEO2\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t#40 .Screen/sprite DEO ( rub out )\n\t.pos LDZ2 INC2 DUP2 .pos STZ2\n\t.Screen/x DEO2\n\t#45 .Screen/sprite DEO ( draw )\nBRK\n\n@heart 006c fefe 7c38 1000\n`,
          frames: 30,
          check: r => {
            if (!r.replay) return 'Run it first.';
            const top = m => { for (let y = 0; y < m.screen.height; y++) for (let x = 0; x < m.screen.width; x++) if (m.screen.pixel(x, y)) return y; return -1; };
            const a = r.replay([{ frames: 5 }]), b = r.replay([{ frames: 40 }]);
            return top(b) > top(a) && top(a) >= 0 ? true : 'The heart should be lower after more frames: write pos to Screen/y and set x once at the start.';
          },
          solution: `${SYSTEM}\n${SCREEN}\n\n|0000 @pos $2\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0040 .Screen/x DEO2\n\t;heart .Screen/addr DEO2\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t#40 .Screen/sprite DEO ( rub out )\n\t.pos LDZ2 INC2 DUP2 .pos STZ2\n\t.Screen/y DEO2\n\t#45 .Screen/sprite DEO ( draw )\nBRK\n\n@heart 006c fefe 7c38 1000\n`,
        },
        {
          quiz: { q: 'Your program ends with <code>BRK</code> but the heart keeps moving. Why?', options: [
            'BRK is ignored by the screen', 'Varvara keeps calling the Screen/vector routine 60 times a second', 'the sprite was drawn 60 times at the start'], answer: 1,
            why: 'Right. BRK means "I\'m done for now". Varvara wakes the program again at each event. Remember this: it\'s the heart of the last lesson.' },
        },
      ],
      outro: 'Pixels, sprites, and a vector that wakes you every frame: the same parts every uxn game is made of.',
    },

    {
      id: 'sound', title: 'sound: notes and bytebeats', minutes: 15, bench: 'uxn',
      blurb: 'the Audio device, a melody on the frame clock, and the guide\'s bytebeat on the real uxncli',
      steps: [
        {
          say: `<p>The Audio device plays a <b>waveform</b> from memory: you give it the address and length of the
            bytes, an envelope, a volume, and finally a <b>pitch</b> (a MIDI note: <code>3c</code> is middle C).
            Writing the pitch starts the note.</p>
            <pre>${esc(AUDIO)}</pre>
            <p>The envelope <code>adsr</code> is four hex digits: attack, decay, sustain, release, each in
            fifteenths of a second. The wave below is one cycle of a triangle, 16 bytes going up then down.</p>`,
          task: `Play middle C (<code>3c</code>), then change it to the G above (<code>43</code>).`,
          code: `${AUDIO}\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0136 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t#3c .Audio0/pitch DEO\nBRK\n\n${WAVE}\n`,
          check: r => (r.notes || []).some(n => n.pitch === 0x43) ? true : (r.notes || []).length ? 'Now change #3c to #43.' : 'Run it: the note starts when the pitch is written.',
          solution: `${AUDIO}\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0136 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t#43 .Audio0/pitch DEO\nBRK\n\n${WAVE}\n`,
        },
        {
          say: `<p>The screen's frame vector is also a clock: 60 ticks a second, even if you draw nothing. Count
            frames in <code>timer</code>; every 16th, play the next note of a table:</p>
            <pre>.timer LDZ INC DUP .timer STZ
#0f AND ?{ ( every 16 frames ) }</pre>
            <p>Inside, <code>step</code> walks through the table, and <code>#03 AND</code> wraps it round after four.
            It's the Teletype's pattern, or nib's arp, in Uxntal.</p>`,
          task: `Run it and listen, then put your own four notes in <code>@melody</code>.`,
          code: `${SYSTEM}\n${SCREEN}\n${AUDIO}\n\n|0000 @timer $1 @step $1\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0124 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t.timer LDZ INC DUP .timer STZ\n\t#0f AND ?{\n\t\t.step LDZ INC DUP .step STZ\n\t\t#03 AND #00 SWP ;melody ADD2 LDA .Audio0/pitch DEO }\nBRK\n\n@melody 3c 3f 43 46\n${WAVE}\n`,
          frames: 70,
          check: r => {
            const ps = (r.notes || []).map(n => n.pitch);
            if (ps.length < 4) return 'Let it run: four notes come in about a second.';
            return new Set(ps).size >= 3 && !same(ps.slice(0, 4), [0x3f, 0x43, 0x46, 0x3c]) ? true : 'Change the numbers after @melody (try 30 to 50, in hex).';
          },
          solution: `${SYSTEM}\n${SCREEN}\n${AUDIO}\n\n|0000 @timer $1 @step $1\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0124 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t.timer LDZ INC DUP .timer STZ\n\t#0f AND ?{\n\t\t.step LDZ INC DUP .step STZ\n\t\t#03 AND #00 SWP ;melody ADD2 LDA .Audio0/pitch DEO }\nBRK\n\n@melody 30 37 3c 43\n${WAVE}\n`,
        },
        {
          say: `<p>Now the esolang guide's <code>bytebeat.tal</code>. It doesn't use the Audio device at all: it writes
            one byte per sample to the console, forever. <code>t</code> counts up in the zero page and each byte is
            <code>t × ((t &gt;&gt; 5) | (t &gt;&gt; 8))</code>. <code>SFT2</code> shifts a short (<code>#05</code> is
            "right by 5"), <code>ORA2</code> is bitwise or, <code>NIP</code> drops the high byte of the product.</p>
            <p>Played at 8000 bytes a second as unsigned 8-bit sound, it's music. This step also runs it with the
            <b>real</b> <code>uxnasm</code> and <code>uxncli</code> on this Mac and plays what comes out of stdout.</p>`,
          task: `Run it and listen.`,
          code: BYTEBEAT,
          real: true,
          check: r => (r.bytes || []).length >= 8000 ? true : 'Run it: it should write thousands of bytes.',
          solution: BYTEBEAT,
        },
        {
          say: `<p>Bytebeats are made by changing the numbers and listening. The shifts <code>#05</code> and
            <code>#08</code> set the rhythm; try 4 and 7, or 6 and 9. Try <code>AND2</code> instead of
            <code>ORA2</code>, or <code>EOR2</code>.</p>`,
          task: `Change the formula so it sounds different.`,
          code: BYTEBEAT, keep: false,
          check: r => {
            const b = r.bytes || [];
            if (b.length < 8000) return 'Keep it writing bytes to .Console/write forever.';
            const orig = new Varvara(); orig.boot(assemble(BYTEBEAT).rom, 4e5);
            for (let i = 0; i < 6000; i++) if (b[i] !== orig.out[i]) return true;
            return 'It still makes the same bytes: change a shift or the ORA2.';
          },
          solution: BYTEBEAT.replace('#05 SFT2', '#04 SFT2').replace('#08 SFT2', '#07 SFT2'),
        },
        {
          quiz: { q: 'Why does the bytebeat sound right when played at 8000 bytes a second?', options: [
            'uxn runs at 8 kHz', 'that is the rate the guide chose to play its bytes: each byte is one sample, 8000 a second', 'all sound is 8000 Hz'], answer: 1,
            why: 'Yes. The program just counts. The speed of t is decided by whoever plays the bytes: the sox line in the comment says -r 8000.' },
        },
      ],
      outro: 'Notes from a table, and music from a formula. Both are just bytes leaving uxn through a port.',
    },

    {
      id: 'os', title: 'your own OS', minutes: 25, bench: 'uxn',
      blurb: 'a boot screen, a menu, two apps, and the loop that waits for you',
      steps: [
        {
          say: `<p>An <b>operating system</b> sounds enormous. Strip it down and it's three things:</p>
            <ol><li><b>programs</b> (apps) that do something,</li><li><b>devices</b> (screen, keys, sound) they share,</li>
            <li>a <b>loop that waits for events</b> and hands each one to the right program.</li></ol>
            <p>On uxn you've already met the third: Varvara calls your vectors when a frame passes or a key goes down.
            This program is a whole small OS: a boot screen with a menu, a drawing app and a tone app. It draws its
            own letters from a tiny font (the sprites at the bottom).</p>`,
          task: `Run it. Click the screen, then use ↑ ↓ and ⏎ to choose an app, and esc to come home. Try both apps.`,
          code: OS,
          check: r => r.ok && r.screen && r.screen.count() > 60 ? true : 'Run it: the menu should appear.',
          solution: OS,
        },
        {
          say: `<p>The boot screen is drawn by <code>menu</code>, using <code>draw-text</code>. That routine reads a
            string byte by byte until the 00, and <code>draw-char</code> turns each letter into a sprite address:</p>
            <pre>#60 SUB                 ( a is 61, so a becomes 1 )
#00 SWP #30 SFT2        ( times 8: each letter is 8 bytes )
;font ADD2 .Screen/addr DEO2</pre>
            <p>The title lives at the bottom: <code>@title "my 20 "little 20 "os 00</code>.</p>`,
          task: `Give your OS a name: change the title (lowercase letters and spaces).`,
          code: OS, keep: false,
          check: r => {
            if (!r.ok || !r.screen) return 'Run it first.';
            const base = replay(assemble(OS).rom, []);
            for (let y = 0x20; y < 0x28; y++) for (let x = 0; x < 256; x++) if (r.screen.pixel(x, y) !== base.screen.pixel(x, y)) return true;
            return 'The title still says "my little os": edit the @title line near the bottom.';
          },
          solution: OS.replace('@title "my 20 "little 20 "os 00', '@title "pino 20 "os 00'),
        },
        {
          say: `<p>Here's the event loop, the part that makes it an OS:</p>
            <pre>@on-controller ( -> )
  .Controller/key DEI #1b EQU ?go-home
  .app LDZ #01 EQU ?draw-key
  .app LDZ #02 EQU ?tone-key
  !menu-key</pre>
            <p>Every key comes here first. Escape always goes home. Otherwise the zero-page variable <code>app</code>
            decides who gets the key. Starting an app is just setting <code>app</code> and drawing its screen:
            look at <code>start-tone</code>.</p>`,
          task: `Add a shortcut: in <code>menu-key</code>, pressing <code>t</code> should start the tone app straight away.`,
          code: OS, keep: false,
          check: r => {
            if (!r.replay) return 'Run it first.';
            const m = r.replay([{ key: 't' }]);
            return m.ram[r.at('app')] === 2 ? true : 'After pressing t on the menu, app should be 02. In menu-key: .Controller/key DEI LIT "t EQU ?start-tone';
          },
          hints: ['Copy the line that checks for <code>#0d</code> (Enter) and change it: <code>.Controller/key DEI LIT "t EQU ?start-tone</code>.'],
          solution: OS.replace('\t.Controller/key DEI #0d EQU ?&start\n', '\t.Controller/key DEI #0d EQU ?&start\n\t.Controller/key DEI LIT "t EQU ?start-tone\n'),
        },
        {
          say: `<p>The tone app looks up the key you pressed in <code>@keys "asdfghjk</code> and plays the note at the
            same place in <code>@scale</code>, a C major scale: <code>3c 3e 40 41 43 45 47 48</code>.</p>
            <p>A minor pentatonic is <code>3c 3f 41 43 46 48 4b 4d</code>. Or tune it to something stranger.</p>`,
          task: `Change the scale, then go into the tone app and play it.`,
          code: OS, keep: false,
          check: r => {
            if (!r.replay) return 'Run it first.';
            const keys = [...'asdfghjk'].map(k => ({ key: k }));
            const mine = r.replay(['down', { key: 13 }, ...keys]).notes.map(n => n.pitch);
            const orig = replay(assemble(OS).rom, ['down', { key: 13 }, ...keys]).notes.map(n => n.pitch);
            if (!mine.length) return 'In the tone app, a to k should play notes.';
            return !same(mine, orig) ? true : 'The scale is still C major: change the bytes after @scale.';
          },
          solution: OS.replace('@scale 3c 3e 40 41 43 45 47 48', '@scale 3c 3f 41 43 46 48 4b 4d'),
        },
        {
          say: `<p>That's an operating system: programs, devices, and a loop that waits. Your Mac's is the same idea
            with a few million more lines. From here you could add a third app, a clock (the Datetime device is at
            <code>c0</code>), or a text editor that saves with the File device.</p>
            <p>Press <b>real uxnemu ↗</b> on the bench to boot your OS in the real emulator: it's a ROM, and it will
            run anywhere uxn does, including handhelds and old laptops. That's Hundred Rabbits' whole point.</p>
            <p>To go further: <a href="https://wiki.xxiivv.com/site/uxntal.html">the Uxntal reference</a>,
            <a href="https://wiki.xxiivv.com/site/varvara.html">the Varvara devices</a>, and compudanzas'
            <a href="https://compudanzas.net/uxn_tutorial.html">uxn tutorial</a>, which goes slowly and kindly.</p>`,
        },
      ],
      outro: 'You built an OS on a computer that fits in your head. Keep it, change it, boot it in uxnemu.',
    },
    ...lessonsA,
  ],

  playground: { bench: 'uxn', lang: 'tal', file: 'sketch.tal',
    about: '<p>Anything goes. Console, Screen, Audio and Controller are all wired up; <b>real uxnemu ↗</b> opens your ROM in the real emulator.</p>',
    starter: BOAT },

  puzzles: [
    { id: 'uxn-stack', title: 'one, two, three', bench: 'uxn', lang: 'tal',
      say: '<p>Using only the literal <code>#01</code> (once) and stack words, leave <code>01 02 03</code> on the stack.</p>',
      task: 'The only # in your program is #01.',
      code: `|0100\n\t#01\nBRK\n`,
      check: r => ((r.source || '').match(/#/g) || []).length !== 1 ? 'Just one literal: #01.' : hasStack([1, 2, 3], 'DUP and INC are your friends.')(r),
      hints: ['<code>DUP INC</code> turns <code>01</code> into <code>01 02</code>.'],
      solution: `|0100\n\t#01 DUP INC DUP INC\nBRK\n` },
    { id: 'uxn-alphabet', title: 'the alphabet', bench: 'uxn', lang: 'tal',
      say: '<p>Print the whole alphabet, a to z, then a newline, with a loop.</p>',
      task: 'abcdefghijklmnopqrstuvwxyz and a newline.',
      code: `${HEAD}|0100 @on-reset ( -> )\n\t\nBRK\n`,
      check: says('abcdefghijklmnopqrstuvwxyz\n', 'a is 61 and z is 7a; loop until you pass it.'),
      solution: `${HEAD}|0100 @on-reset ( -> )\n\tLIT "a\n\t&loop\n\t\tDUP .Console/write DEO\n\t\tINC DUP LIT "z GTH ?{ !&loop }\n\tPOP\n\t#0a .Console/write DEO\nBRK\n` },
    { id: 'uxn-backwards', title: 'backwards', bench: 'uxn', lang: 'tal',
      say: '<p>The word <code>@word "sailor 00</code> is in memory. Print it backwards (<code>rolias</code>), then a newline.</p>',
      task: 'Print rolias and a newline, reading the letters from memory.',
      code: `${HEAD}|0100 @on-reset ( -> )\n\t\nBRK\n\n@word "sailor 00\n`,
      check: says('rolias\n'),
      hints: ['Start at <code>;word #0005 ADD2</code> and go down with <code>#0001 SUB2</code> until you pass ;word.'],
      solution: `${HEAD}|0100 @on-reset ( -> )\n\t;word #0005 ADD2\n\t&loop\n\t\tLDAk .Console/write DEO\n\t\t#0001 SUB2 DUP2 ;word LTH2 ?{ !&loop }\n\tPOP2\n\t#0a .Console/write DEO\nBRK\n\n@word "sailor 00\n` },
    { id: 'uxn-box', title: 'a box', bench: 'uxn', lang: 'tal',
      say: '<p>Draw a filled square, 16 by 16 pixels, in colour 3, with its top-left corner at x <code>0020</code>, y <code>0020</code>.</p>',
      task: 'A solid 16 × 16 square of colour 3 at 0020, 0020.',
      code: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t\nBRK\n`,
      check: r => {
        if (!r.screen) return 'Run it first.';
        let n = 0; for (let y = 0x20; y < 0x30; y++) for (let x = 0x20; x < 0x30; x++) if (r.screen.pixel(x, y) === 3) n++;
        const out = r.screen.pixel(0x30, 0x20) || r.screen.pixel(0x1f, 0x20) || r.screen.pixel(0x20, 0x30);
        return n === 256 && !out ? true : `${n} of the 256 pixels are colour 3` + (out ? ', and some spill outside.' : '.');
      },
      hints: ['Four sprites of <code>ffff ffff ffff ffff</code>, or two loops of pixels (one for y, one for x).'],
      solution: `${SYSTEM}\n${SCREEN}\n\n|0100 @on-reset ( -> )\n${SETUP}\n\t#0020 .Screen/x DEO2\n\t#0020 .Screen/y DEO2\n\t;block .Screen/addr DEO2\n\t#12 .Screen/auto DEO ( two sprites a row, then down 8 )\n\t#4f .Screen/sprite DEO\n\t#4f .Screen/sprite DEO\nBRK\n\n@block ffff ffff ffff ffff\n` },
    { id: 'uxn-scale', title: 'climbing', bench: 'uxn', lang: 'tal',
      say: '<p>Play at least four notes, one after another (use the frame vector as a clock), each higher than the last.</p>',
      task: 'Four or more rising notes.',
      code: `${SYSTEM}\n${SCREEN}\n${AUDIO}\n\n|0000 @timer $1\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0124 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t\nBRK\n\n${WAVE}\n`,
      frames: 90,
      check: r => {
        const ps = (r.notes || []).map(n => n.pitch);
        if (ps.length < 4) return `${ps.length} notes so far: play one every few frames.`;
        return ps.slice(0, 4).every((p, i, a) => i === 0 || p > a[i - 1]) ? true : 'Each note should be higher than the one before.';
      },
      solution: `${SYSTEM}\n${SCREEN}\n${AUDIO}\n\n|0000 @timer $1\n\n|0100 @on-reset ( -> )\n\t;wave .Audio0/addr DEO2\n\t#0010 .Audio0/length DEO2\n\t#0124 .Audio0/adsr DEO2\n\t#ff .Audio0/volume DEO\n\t;on-frame .Screen/vector DEO2\nBRK\n\n@on-frame ( -> )\n\t.timer LDZ INC DUP .timer STZ\n\tDUP #0f AND ?{ DUP #04 SFT #3c ADD .Audio0/pitch DEO }\n\tPOP\nBRK\n\n${WAVE}\n` },
  ],

  tests: [
    { name: 'the assembler makes the same bytes as uxnasm for bytebeat.tal', run: async () => {
      const a = assemble(BYTEBEAT);
      const hex = Array.from(a.rom, hx).join('');
      return hex === '8000302680053f2780083f3d3a038018178000302180003140ffe5' ? true : hex;
    } },
    { name: 'seven.tal prints 7', run: async () => {
      const m = new Varvara(); m.boot(assemble('|0100 #30 #07 ADD #18 DEO #0a #18 DEO BRK').rom);
      return m.text === '7\n' ? true : JSON.stringify(m.text);
    } },
    { name: 'errors point at the line', run: async () => {
      const a = assemble('|0100\n#01\nnope\nBRK');
      return !a.ok && a.line === 3 ? true : JSON.stringify(a);
    } },
    { name: 'the OS menu answers the keys', run: async () => {
      const a = assemble(OS), m = replay(a.rom, ['down', { key: 13 }]);
      return m.ram[a.labels.get('app')] === 2 ? true : 'app = ' + m.ram[a.labels.get('app')];
    } },
  ],

  links: [['uxn (xxiivv)', 'https://wiki.xxiivv.com/site/uxn.html'], ['Uxntal reference', 'https://wiki.xxiivv.com/site/uxntal.html'],
    ['Varvara devices', 'https://wiki.xxiivv.com/site/varvara.html'], ['Hundred Rabbits', 'https://100r.co'], ['compudanzas uxn tutorial', 'https://compudanzas.net/uxn_tutorial.html']],
};
