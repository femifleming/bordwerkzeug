// chip: assembly, on wren, a tiny 8-bit machine with a speaker. Then nib.fs (the guide's stack
// machine in Forth), and the real chips in the user's SP-1 and Teletype.
import { wrenBench, nibBench, runWren } from './bench.js';
import { toolsBench, realBench, judgeTools } from './deep-bench.js';
import { wrenLessons } from './lessons-wren.js';
import { toolsLessons, undoPuzzle } from './lessons-tools.js';
import { realLessons, listingPuzzle } from './lessons-real.js';
import { endLessons } from './lessons-end.js';
import { MNEMONICS, notes, shape, period, distinct } from './wren.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const src = r => r.source || '';
const ARP = `( arp.nib: walk through a table of notes, 32 steps )

@loop
  ;i LDA #04 MOD ;notes ADD LDA   ( note = notes[i mod 4] )
  #01 OUT                         ( device 1: play it )
  #01 #02 OUT                     ( device 2: wait one tick )
  ;i LDA #01 ADD DUP ;i STA       ( i = i + 1 )
  #20 LTH ;loop JCN               ( if i < 32, go again )
  BRK

@i     00
@notes 3c 3f 43 46               ( C Eb G Bb: 60 63 67 70 )
`;

const SQUARE = `; a square wave: 20 samples up, 20 down, forever
start:
  LOAD B, 20
high:
  OUT DAC, 255
  DEC B
  JNZ high
  LOAD B, 20
low:
  OUT DAC, 0
  DEC B
  JNZ low
  JMP start
`;
const WAVETABLE = `; play a 16-step wavetable: B walks through it
loop:
  LOAD C, table
  ADD C, B          ; C = the address of step B
  LOAD A, [C]       ; A = the byte stored there
  OUT DAC, A
  INC B
  AND B, 15         ; after 15 comes 0 again
  JMP loop

table:
  DATA 128, 176, 218, 245, 255, 245, 218, 176
  DATA 128, 80, 38, 11, 0, 11, 38, 80
`;
const MELODY = `; a melody from a table: each number is half a wave, in samples
next:
  LOAD C, notes
  ADD C, B
  LOAD C, [C]       ; C = this note's half-wave
  CMP C, 0
  JZ done           ; a 0 marks the end of the tune
  LOAD D, 100       ; play 100 waves of it
wave:
  LOAD A, C
high:
  OUT DAC, 200
  DEC A
  JNZ high
  LOAD A, C
low:
  OUT DAC, 56
  DEC A
  JNZ low
  DEC D
  JNZ wave
  INC B             ; on to the next note
  JMP next
done:
  BRK

notes:
  DATA 30, 24, 20, 15, 0
`;
const TONE = `; tone: play 50 waves of a square, half a wave = C samples
tone:
  LOAD D, 50
t_wave:
  LOAD A, C
t_high:
  OUT DAC, 200
  DEC A
  JNZ t_high
  LOAD A, C
t_low:
  OUT DAC, 56
  DEC A
  JNZ t_low
  DEC D
  JNZ t_wave
  RET
`;
const CALLS = `; three calls to one subroutine
  LOAD C, 20
  CALL tone
  LOAD C, 15
  CALL tone
  BRK

${TONE}`;
const REST = `
; rest: 256 samples of silence (the speaker in the middle)
rest:
  LOAD D, 0
r_loop:
  OUT DAC, 128
  DEC D
  JNZ r_loop
  RET
`;
const periods = r => notes(r.samples || []).map(n => n[0]);

export default {
  id: 'chip', name: 'chip', tagline: 'assembly: talk to a tiny 8-bit machine', glyph: '01', color: '#7f9be0', ink: '#0c1226', order: 6, hp: 8,
  lang: 'wren',
  css: 'tracks/chip/style.css',
  languages: {
    wren: {
      rules: [
        [/;.*/, 'c'], [/"[^"]*"|'.'/, 's'], [/^\s*[A-Za-z_][\w.]*:/, 'f'],
        [/\$[0-9a-fA-F]+\b|%[01]+\b|\b0x[0-9a-fA-F]+\b|\b\d+\b/, 'n'],
        [/\b(?:DATA|ORG|DB)\b/i, 'm'], [/\b(?:DAC|LEDS|PRINT)\b/, 'm'],
        [new RegExp('\\b(?:' + MNEMONICS.join('|') + '|JEQ|JNE|JLT|JGE)\\b', 'i'), 'k'],
        [/\b[ABCD]\b/, 'v'], [/[[\],]/, 'p'],
      ],
      words: [...MNEMONICS, 'DATA', 'ORG', 'DAC', 'LEDS', 'PRINT'],
      comment: ';',
      pairs: '[]""',
    },
  },
  about: `<p>Every chip, from the one in your SP-1 to the one in a Teletype, does the same small things
    very fast: move a byte, add two bytes, compare, jump. <b>Assembly</b> is writing those steps one by one,
    in the chip's own words.</p>
    <p>Here you program <b>wren</b>, a tiny 8-bit machine made for learning: four registers, 256 bytes of
    memory, eight LEDs, and a speaker that takes 8000 bytes a second. You'll light LEDs in binary, click the
    speaker, count your way to a square wave, read melodies out of tables, call subroutines, and then meet its
    cousin <b>nib</b>, the stack machine written in Forth in your esolang guide.</p>`,
  benches: { wren: wrenBench, nib: nibBench, tools: toolsBench, real: realBench },

  lessons: [
    {
      id: 'bits', title: 'bits, bytes and hex', minutes: 10, bench: 'wren',
      blurb: 'eight LEDs are one byte, and you already know hex from CSS',
      steps: [
        {
          say: `<p>A <b>bit</b> is one switch: 0 or 1, off or on. Eight bits make a <b>byte</b>. wren has a row
            of eight LEDs wired to one byte, so you can see one.</p>
            <p>Each LED is worth twice the one to its right: <code>128 64 32 16 8 4 2 1</code>. Add up the lit ones
            and you have the byte's value. Writing a byte as bits is <b>binary</b>; in wren you start it with a
            <code>%</code>:</p>
            <pre>  LOAD A, %10100101   ; put this byte in A
  OUT LEDS, A         ; send A to the LEDs
  BRK                 ; stop</pre>
            <p>Text after <code>;</code> is a comment, like <code>&lt;!-- --&gt;</code>.</p>`,
          task: `Run it and look at the LEDs. Then light only the <b>left four</b>.`,
          code: `; light the LEDs with one byte\n  LOAD A, %10100101\n  OUT LEDS, A\n  BRK\n`,
          check: r => r.leds === 0xf0 ? true : r.ledLog && r.ledLog.length ? `The LEDs show ${r.leds.toString(2).padStart(8, '0')}: you want 11110000.` : 'Run it: OUT LEDS sends the byte to the lights.',
          solution: `; light the LEDs with one byte\n  LOAD A, %11110000\n  OUT LEDS, A\n  BRK\n`,
        },
        {
          say: `<p>Binary gets long. <b>Hexadecimal</b> packs four bits into one digit, 0-9 then a-f
            (<code>a</code> is ten, <code>f</code> fifteen), so a byte is always two hex digits. In wren, hex starts
            with <code>$</code>.</p>
            <table><tr><td><code>%1111 0000</code></td><td><code>$f0</code></td><td>240</td></tr>
            <tr><td><code>%1000 1000</code></td><td><code>$88</code></td><td>136</td></tr>
            <tr><td><code>%1111 1111</code></td><td><code>$ff</code></td><td>255</td></tr></table>
            <p>You already read hex every day: the CSS colour <code>#ff8800</code> is three bytes, red <code>ff</code>,
            green <code>88</code>, blue <code>00</code>. Orange is "red all on, green about half, no blue".</p>`,
          task: `Show the <b>green</b> byte of <code>#ff8800</code> on the LEDs, written in hex.`,
          code: `  LOAD A, $ff\n  OUT LEDS, A\n  BRK\n`,
          check: r => r.leds === 0x88 && /\$88/i.test(src(r)) ? true : r.leds === 0x88 ? 'Right byte! Now write it in hex: $88.' : 'The green byte is the middle pair: 88.',
          solution: `  LOAD A, $88\n  OUT LEDS, A\n  BRK\n`,
        },
        {
          quiz: { q: 'How many different values can one byte hold?', options: ['8', '255', '256', '1000'], answer: 2,
            why: 'Yes: 0 to 255 is 256 values, two to the power of eight. That\'s why CSS colours have 256 levels of red.',
            wrong: { 1: 'Close: 255 is the biggest, but 0 counts too.' } },
        },
      ],
      outro: 'Bits, bytes, binary and hex: the alphabet of every chip.',
    },

    {
      id: 'registers', title: 'registers: LOAD and ADD', minutes: 12, bench: 'wren',
      blurb: 'four little boxes inside the chip, and your first sums',
      steps: [
        {
          say: `<p>A <b>register</b> is a box inside the chip that holds one byte. wren has four: <code>A B C D</code>.
            Instructions work on them:</p>
            <pre>  LOAD A, 3      ; A = 3
  LOAD B, 4      ; B = 4
  ADD A, B       ; A = A + B
  OUT PRINT, A   ; print A</pre>
            <p>The register that changes comes first. That's the whole grammar: an instruction, then what it works on.</p>`,
          task: `Run it (it prints 7). Then put 5 in C and add that too, so it prints 12.`,
          code: `; add two numbers and print the answer\n  LOAD A, 3\n  LOAD B, 4\n  ADD A, B\n  OUT PRINT, A\n  BRK\n`,
          check: r => (r.prints || []).slice(-1)[0] === 12 && (src(r).match(/\bADD\b/gi) || []).length >= 2 ? true : 'LOAD C, 5 and another ADD A, C before the OUT.',
          solution: `; add two numbers and print the answer\n  LOAD A, 3\n  LOAD B, 4\n  LOAD C, 5\n  ADD A, B\n  ADD A, C\n  OUT PRINT, A\n  BRK\n`,
        },
        {
          say: `<p>Now watch it think. Under the speaker you'll see your source with the <b>bytes</b> each line became:
            <code>LOAD A, 15</code> is <code>01 00 0f</code>: <code>01</code> means "load a number", <code>00</code> means
            register A, <code>0f</code> is fifteen. Those same bytes sit in the memory grid, starting at address 00.</p>
            <p>Press <b>reset</b>, then <b>step</b>: the <b>PC</b> (program counter) shows the address of the next
            instruction, and it moves along the memory as wren works.</p>`,
          task: `Make A hold 20 with LOAD and ADD, and show it on the LEDs. Step through it to watch.`,
          code: `  LOAD A, 15\n  ADD A, 1\n  OUT LEDS, A\n  BRK\n`,
          check: r => r.leds === 20 && /\bADD\b/i.test(src(r)) ? true : `The LEDs say ${r.leds}. 15 plus what is 20?`,
          solution: `  LOAD A, 15\n  ADD A, 5\n  OUT LEDS, A\n  BRK\n`,
        },
        {
          say: `<p>A byte stops at 255. Go past and it wraps round to 0, like a clock, and the <b>carry flag</b>
            <code>C</code> lights to say "something fell off the top". 250 + 10 is 260, which is 4 with a carry.</p>
            <p><b>Flags</b> are single bits the chip sets after arithmetic: <code>Z</code> when the answer was zero,
            <code>C</code> when it carried. You'll use them to make decisions in a few lessons.</p>`,
          task: `Make the carry flag light.`,
          code: `  LOAD A, 250\n  ADD A, 3\n  OUT PRINT, A\n  BRK\n`,
          check: r => r.flags && r.flags.c ? true : 'Add enough to go past 255.',
          solution: `  LOAD A, 250\n  ADD A, 10\n  OUT PRINT, A\n  BRK\n`,
        },
        {
          quiz: { q: 'Which bytes does <code>LOAD B, 9</code> become?', options: ['<code>01 01 09</code>', '<code>01 09 01</code>', '<code>09 01</code>'], answer: 0,
            why: 'Yes: 01 is "load a number", then the register (A is 00, B is 01), then the number.' },
        },
      ],
      outro: 'Registers, instructions, bytes. What you write and what the chip reads are the same thing, in two alphabets.',
    },

    {
      id: 'click', title: 'OUT: a click', minutes: 10, bench: 'wren',
      blurb: 'one byte to the speaker, and what a sample is',
      steps: [
        {
          say: `<p>wren's speaker is wired to a <b>DAC</b> (digital to analog converter): a byte in, a voltage out.
            <code>0</code> pulls the speaker cone all the way in, <code>255</code> pushes it all the way out,
            <code>128</code> is the middle, resting.</p>
            <p>Between wren and the DAC there's a little queue. Every <code>OUT DAC</code> puts one byte in it, and
            the speaker takes one byte out <b>8000 times a second</b>. Each byte is a <b>sample</b>.</p>
            <p>A click is the cone jumping and coming back:</p>`,
          task: `Run it, and look at the shape on the speaker's screen.`,
          code: `; a click\n  LOAD A, 128\n  OUT DAC, A\n  LOAD A, 255\n  OUT DAC, A\n  OUT DAC, A\n  LOAD A, 128\n  OUT DAC, A\n  BRK\n`,
          check: r => (r.samples || []).length && Math.max(...r.samples) - Math.min(...r.samples) >= 100 ? true : 'Run it: it should send a jump to the DAC.',
          solution: `; a click\n  LOAD A, 128\n  OUT DAC, A\n  LOAD A, 255\n  OUT DAC, A\n  OUT DAC, A\n  LOAD A, 128\n  OUT DAC, A\n  BRK\n`,
        },
        {
          say: `<p>A cone pulled <i>in</i> sounds almost the same as one pushed out: your ear hears the change.
            You can also send a number straight to a port: <code>OUT DAC, 0</code>.</p>`,
          task: `Make a click that goes <b>down</b>, to 0, and back to the middle.`,
          code: `; a click\n  LOAD A, 128\n  OUT DAC, A\n  LOAD A, 255\n  OUT DAC, A\n  OUT DAC, A\n  LOAD A, 128\n  OUT DAC, A\n  BRK\n`,
          check: r => { const s = r.samples || []; return s.length && Math.min(...s) <= 10 && Math.max(...s) <= 140 ? true : 'Only go down: 128, then 0, then 128.'; },
          solution: `; a click, downwards\n  OUT DAC, 128\n  OUT DAC, 0\n  OUT DAC, 0\n  OUT DAC, 128\n  BRK\n`,
        },
        {
          quiz: { q: 'How many bytes does wren have to send for one second of sound?', options: ['1', '256', '8000', '48000'], answer: 2,
            why: 'Yes, 8000. The SP-1 sends 48000 a second, each one 16 bits. Typing that many OUT lines would take a while: next, loops.' },
        },
      ],
      outro: 'A sample is just a number for where the speaker should be. Sound is lots of them.',
    },

    {
      id: 'square', title: 'loops and jumps: a square wave', minutes: 15, bench: 'wren',
      blurb: 'labels, JMP, DEC and JNZ: counting makes pitch',
      steps: [
        {
          say: `<p>A <b>label</b> is a name for an address: write <code>again:</code> at the start of a line.
            <code>JMP again</code> jumps there: the PC goes back and wren does those lines again.</p>
            <p>To loop a set number of times, count down. <code>DEC B</code> takes one from B and sets the
            <code>Z</code> flag when B reaches zero. <code>JNZ again</code> means "jump if not zero".</p>`,
          task: `Run it (it prints 5 4 3 2 1). Make it count down from 10.`,
          code: `  LOAD B, 5\nagain:\n  OUT PRINT, B\n  DEC B\n  JNZ again\n  BRK\n`,
          check: r => same(r.prints || [], [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) ? true : `It printed ${(r.prints || []).join(' ') || 'nothing'}. Start B at 10.`,
          solution: `  LOAD B, 10\nagain:\n  OUT PRINT, B\n  DEC B\n  JNZ again\n  BRK\n`,
        },
        {
          say: `<p>Now with the speaker. Send <code>255</code> twenty times, then <code>0</code> twenty times, and do that
            forever: a <b>square wave</b>. One wave is 40 samples long, so it repeats 8000 / 40 = <b>200 times a
            second</b>: 200 Hz, about a G.</p><p>The bench stops listening after three seconds.</p>`,
          task: `Make it an octave lower (twice as long a wave).`,
          code: SQUARE,
          check: r => r.period === 80 && shape(r.samples) === 'square' ? true : r.period ? `The wave is ${r.period} samples long: make it 80 (40 up, 40 down).` : 'Keep it a square wave.',
          solution: SQUARE.replace(/LOAD B, 20/g, 'LOAD B, 40').replace('20 samples up, 20 down', '40 samples up, 40 down'),
        },
        {
          say: `<p>So pitch is counting: <b>frequency = 8000 / (2 × count)</b>. Smaller count, higher note.</p>`,
          task: `Make it 400 Hz.`,
          code: SQUARE,
          check: r => Math.abs((r.hz || 0) - 400) < 2 && shape(r.samples) === 'square' ? true : `That's ${Math.round(r.hz || 0)} Hz. 8000 / 400 = 20 samples a wave: 10 up, 10 down.`,
          solution: SQUARE.replace(/LOAD B, 20/g, 'LOAD B, 10').replace('20 samples up, 20 down', '10 samples up, 10 down'),
        },
        {
          quiz: { q: 'A count of 20 gives 200 Hz. Which count gives 100 Hz?', options: ['10', '40', '200'], answer: 1,
            why: 'Yes: twice the count, twice the wave, half the frequency. One octave down.' },
        },
      ],
      outro: 'You made a tone by counting. Every chiptune does exactly this, with a few more tricks.',
    },

    {
      id: 'saw', title: 'INC: a sawtooth, and cycles', minutes: 12, bench: 'wren',
      blurb: 'counting straight into the speaker, and what each instruction costs',
      steps: [
        {
          say: `<p>Send A, add one, again. A climbs 0, 1, 2... 255, wraps to 0 and climbs again: a ramp, then a drop. A
            <b>sawtooth</b>, the brightest classic wave. 256 steps a wave makes 8000 / 256 = 31 Hz, a low buzz.</p>`,
          task: `Run it and look at the shape.`,
          code: `; a sawtooth\nloop:\n  OUT DAC, A\n  INC A\n  JMP loop\n`,
          check: r => shape(r.samples || []) === 'saw' ? true : 'Run it: the shape should rise and drop.',
          solution: `; a sawtooth\nloop:\n  OUT DAC, A\n  INC A\n  JMP loop\n`,
        },
        {
          say: `<p>Bigger steps climb faster: <code>ADD A, 4</code> takes 64 samples a wave, 125 Hz.</p>`,
          task: `Make the saw 250 Hz (a wave of 32 samples).`,
          code: `; a sawtooth\nloop:\n  OUT DAC, A\n  INC A\n  JMP loop\n`,
          check: r => r.period === 32 && shape(r.samples) === 'saw' ? true : `The wave is ${r.period || '?'} samples. 256 / 32 = 8: add 8 each time.`,
          solution: `; a sawtooth\nloop:\n  OUT DAC, A\n  ADD A, 8\n  JMP loop\n`,
        },
        {
          say: `<p>Real chips have a <b>clock</b>, and every instruction takes some ticks of it, called <b>cycles</b>.
            wren runs at 1 MHz: a million cycles a second. Each instruction costs one cycle per byte, and one more if
            it touches memory (the table under the bench lists them).</p>
            <p>8000 samples a second at 1 MHz leaves <b>125 cycles for each sample</b>. Spend more and the speaker's
            queue runs dry: a click, a glitch. The bench tells you how many your loop uses.</p>`,
          quiz: { q: 'How many cycles does one trip round <code>OUT DAC, A</code> / <code>ADD A, 8</code> / <code>JMP loop</code> cost?',
            options: ['3', '8', '125'], answer: 1,
            why: 'Yes: OUT DAC, A is 3 bytes, ADD A, 8 is 3, JMP loop is 2. 8 cycles a sample, far under 125. The bench line says the same.',
            wrong: { 0: 'That\'s one per instruction. Count bytes: OUT DAC, A is three of them.' } },
        },
        {
          say: `<p>Turn it round: <code>SUB</code> takes away. A falling ramp sounds the same as a rising one to most
            ears, but it looks different, and it matters once you mix it with other waves.</p>`,
          task: `Make a <b>falling</b> sawtooth.`,
          code: `; a sawtooth\nloop:\n  OUT DAC, A\n  ADD A, 8\n  JMP loop\n`,
          check: r => shape(r.samples || []) === 'ramp' ? true : 'Each sample should be lower than the last, then jump back up.',
          solution: `; a falling sawtooth\nloop:\n  OUT DAC, A\n  SUB A, 8\n  JMP loop\n`,
        },
      ],
      outro: 'Cycles per sample is the budget every audio programmer counts. You just learned to count it.',
    },

    {
      id: 'compare', title: 'compare and branch', minutes: 15, bench: 'wren',
      blurb: 'CMP, the flags, and choosing which way to go',
      steps: [
        {
          say: `<p><code>CMP A, 5</code> compares A with 5 by taking 5 away, without keeping the answer: it only sets
            the flags. <code>Z</code> lights if they were equal; <code>C</code> lights if A was smaller.</p>
            <table><tr><td><code>JZ</code></td><td>jump if equal</td><td><code>JNZ</code></td><td>jump if not equal</td></tr>
            <tr><td><code>JC</code></td><td>jump if smaller</td><td><code>JNC</code></td><td>jump if the same or bigger</td></tr></table>`,
          task: `Run it (0 to 4). Make it print 0 to 9.`,
          code: `  LOAD A, 0\nloop:\n  OUT PRINT, A\n  INC A\n  CMP A, 5\n  JNZ loop\n  BRK\n`,
          check: r => same(r.prints || [], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) ? true : `It printed ${(r.prints || []).join(' ')}. Stop when A reaches 10.`,
          solution: `  LOAD A, 0\nloop:\n  OUT PRINT, A\n  INC A\n  CMP A, 10\n  JNZ loop\n  BRK\n`,
        },
        {
          say: `<p>A <b>pulse wave</b>: B counts 0 to 63 over and over (<code>AND B, 63</code> keeps it below 64), and
            while B is below a <i>width</i> the speaker is high. A narrow pulse sounds thin and nasal; at half it's a
            square. This is the "pulse width" knob on a synth.</p>`,
          task: `Make the pulse exactly half high, half low.`,
          code: `; a pulse wave, 64 samples long\nloop:\n  INC B\n  AND B, 63\n  CMP B, 16      ; the width\n  JC high        ; B < width: high\n  OUT DAC, 0\n  JMP loop\nhigh:\n  OUT DAC, 255\n  JMP loop\n`,
          check: r => { const s = r.samples || []; const hi = s.filter(v => v > 128).length / (s.length || 1); return r.period === 64 && Math.abs(hi - 0.5) < 0.03 ? true : `It's high ${Math.round(hi * 100)}% of the time. Half of 64 is 32.`; },
          solution: `; a pulse wave, 64 samples long\nloop:\n  INC B\n  AND B, 63\n  CMP B, 32      ; the width\n  JC high        ; B < width: high\n  OUT DAC, 0\n  JMP loop\nhigh:\n  OUT DAC, 255\n  JMP loop\n`,
        },
        {
          say: `<p><code>SHL A</code> shifts A's bits one place left (it doubles A). The bit that falls off the top lands in
            the carry flag. So this walks a light along the LEDs until it falls off:</p>`,
          task: `Make the light walk the other way: start at the left LED and use <code>SHR</code>.`,
          code: `; a light that walks\n  LOAD A, 1\nloop:\n  OUT LEDS, A\n  SHL A\n  JNC loop      ; until the bit falls off the top\n  BRK\n`,
          check: r => same(r.ledLog || [], [128, 64, 32, 16, 8, 4, 2, 1]) ? true : `The LEDs went ${(r.ledLog || []).join(' ')}. Start at 128 (%10000000) and SHR.`,
          solution: `; a light that walks\n  LOAD A, %10000000\nloop:\n  OUT LEDS, A\n  SHR A\n  JNC loop      ; until the bit falls off the bottom\n  BRK\n`,
        },
        {
          quiz: { q: 'A is 3. After <code>CMP A, 7</code>, which of these jumps?', options: ['<code>JZ</code>', '<code>JC</code>', '<code>JNC</code>'], answer: 1,
            why: 'Yes: 3 is smaller than 7, so taking 7 away borrows, and C lights.' },
        },
      ],
      outro: 'Compare and jump is the "if" of every language you will ever use, down at the bottom.',
    },

    {
      id: 'tables', title: 'memory and tables', minutes: 18, bench: 'wren',
      blurb: 'DATA, LOAD from memory, a wavetable and a melody',
      steps: [
        {
          say: `<p>Registers are few; <b>memory</b> is 256 bytes, and your program lives there too. <code>DATA</code>
            puts bytes in memory, and a label names where:</p>
            <pre>answer:
  DATA 42</pre>
            <p><code>LOAD A, [answer]</code> reads the byte <i>at</i> that address (the square brackets mean "in memory
            at"). <code>STORE A, [answer]</code> writes it back.</p>`,
          task: `Add one to the number in memory: load it, INC, STORE it, then load and print it again.`,
          code: `  LOAD A, [answer]\n  OUT PRINT, A\n  BRK\n\nanswer:\n  DATA 42\n`,
          check: r => r.mem && r.mem[r.at('answer')] === 43 && (r.prints || []).includes(43) ? true : `Memory at answer holds ${r.mem ? r.mem[r.at('answer')] : '?'}: STORE the new number back, then print it.`,
          solution: `  LOAD A, [answer]\n  INC A\n  STORE A, [answer]\n  LOAD B, [answer]\n  OUT PRINT, B\n  BRK\n\nanswer:\n  DATA 42\n`,
        },
        {
          say: `<p>A <b>wavetable</b> is one wave's shape stored as bytes. B walks along it; <code>LOAD A, [C]</code> reads
            the byte at the address in C. These 16 bytes are a sine, the smoothest wave. 16 samples a wave is 500 Hz.</p>`,
          task: `Draw your own wave: change the 16 numbers (keep 16 of them).`,
          code: WAVETABLE,
          check: r => {
            const s = Array.from((r.samples || []).slice(0, 16));
            const sine = [128, 176, 218, 245, 255, 245, 218, 176, 128, 80, 38, 11, 0, 11, 38, 80];
            return r.period !== 16 ? 'Keep exactly 16 numbers in the table.' : same(s, sine) ? 'It is still the sine: change some numbers.' : true;
          },
          solution: WAVETABLE.replace('DATA 128, 176, 218, 245, 255, 245, 218, 176\n  DATA 128, 80, 38, 11, 0, 11, 38, 80', 'DATA 0, 32, 64, 96, 128, 160, 192, 224\n  DATA 255, 0, 255, 0, 200, 100, 50, 25'),
        },
        {
          say: `<p>To play the table an octave lower, each step has to last twice as long. Sending A twice does it.</p>`,
          task: `Make the wavetable play an octave lower.`,
          code: WAVETABLE,
          check: r => r.period === 32 ? true : `The wave is ${r.period || '?'} samples: make it 32.`,
          solution: WAVETABLE.replace('  OUT DAC, A\n', '  OUT DAC, A\n  OUT DAC, A\n'),
        },
        {
          say: `<p>Tables hold tunes too. Here each number is half a wave, in samples, and 0 means the end. Three loops
            sit inside each other: the waves of one half, the 100 waves of one note, and the notes of the tune.
            Use <b>step</b> and <b>watch</b> to see B, C and D take turns.</p>`,
          task: `Write your own four-note tune in the table (smaller numbers are higher).`,
          code: MELODY,
          check: r => { const p = periods(r); return p.length < 3 ? 'Keep at least three notes, ending with 0.' : same(p.slice(0, 4), [60, 48, 40, 30]) ? 'That is still the old tune: change the numbers.' : true; },
          solution: MELODY.replace('DATA 30, 24, 20, 15, 0', 'DATA 20, 15, 20, 30, 0'),
        },
      ],
      outro: 'Wavetables and note tables are how every sampler and chiptune keeps its music: bytes in memory.',
    },

    {
      id: 'stack', title: 'subroutines and the stack', minutes: 15, bench: 'wren',
      blurb: 'PUSH, POP, CALL and RET: reusing code',
      steps: [
        {
          say: `<p>The <b>stack</b> is a pile at the top of memory. <code>PUSH A</code> puts A on top; <code>POP A</code>
            takes the top one into A. Last in, first out, like plates. <b>SP</b>, the stack pointer, says where the
            top is: it starts at 00, and the first push goes to address ff, the next to fe, growing down. Step through
            it and watch the bottom right of the memory grid.</p>`,
          task: `Swap A and B using the stack: after the two PUSHes, POP them back so A prints 2 and B prints 1.`,
          code: `  LOAD A, 1\n  LOAD B, 2\n  PUSH A\n  PUSH B\n\n  OUT PRINT, A\n  OUT PRINT, B\n  BRK\n`,
          check: r => same(r.prints || [], [2, 1]) ? true : `It printed ${(r.prints || []).join(' ')}. The top of the stack is B's 2: POP that into A first.`,
          solution: `  LOAD A, 1\n  LOAD B, 2\n  PUSH A\n  PUSH B\n  POP A\n  POP B\n  OUT PRINT, A\n  OUT PRINT, B\n  BRK\n`,
        },
        {
          say: `<p>A <b>subroutine</b> is a piece of code you can use from anywhere. <code>CALL tone</code> pushes the
            address to come back to and jumps to <code>tone</code>; at the end, <code>RET</code> pops that address and
            goes back. The stack remembers the way home.</p>
            <p>This one plays 50 waves of a square whose half-wave is in C.</p>`,
          task: `Add a third, higher note (C = 10).`,
          code: CALLS,
          check: r => same(periods(r), [40, 30, 20]) ? true : `The notes are ${periods(r).join(', ') || 'none'} samples long; you want 40, 30, 20.`,
          solution: CALLS.replace('  LOAD C, 15\n  CALL tone\n', '  LOAD C, 15\n  CALL tone\n  LOAD C, 10\n  CALL tone\n'),
        },
        {
          say: `<p>Subroutines can use each other, and the stack keeps every way home in order. Here's a
            <code>rest</code> subroutine: 256 samples of silence (128, the resting middle).</p>`,
          task: `Put a rest between the first two notes.`,
          code: CALLS + REST,
          check: r => {
            const s = r.samples || []; let run = 0, best = 0, firstNote = -1;
            for (let i = 0; i < s.length; i++) { if (s[i] === 128) { run++; best = Math.max(best, run); } else { run = 0; if (firstNote < 0) firstNote = i; } }
            return best >= 200 && periods(r).length >= 2 ? true : 'CALL rest after the first CALL tone.';
          },
          solution: CALLS.replace('  CALL tone\n  LOAD C, 15', '  CALL tone\n  CALL rest\n  LOAD C, 15') + REST,
        },
        {
          quiz: { q: 'While <code>tone</code> is running, what is on the stack?', options: ['the notes', 'the address to go back to after RET', 'nothing'], answer: 1,
            why: 'Yes. CALL pushed it, RET will pop it. That\'s the same idea as uxn\'s return stack, and the reason C functions can call each other.' },
        },
      ],
      outro: 'You can now write assembly the way people really do: small subroutines, called by name.',
    },

    {
      id: 'nib', title: 'nib: the same idea in Forth', minutes: 15, bench: 'nib', lang: 'tal',
      blurb: 'the esolang guide\'s 8-bit VM, run by gforth, and the real chips you own',
      steps: [
        {
          say: `<p>Your esolang guide has its own 8-bit machine: <b>nib</b>, in <code>nib.fs</code>. Same 256 bytes, same
            program counter, but no registers: nib keeps its numbers on a <b>stack</b>, like uxn and Forth. And the whole
            machine is a Forth program. Its heart, one <code>case</code> per instruction:</p>
            <pre>: cycle ( -- )             \\ FETCH, DECODE, EXECUTE
    fetch case
     0 of  running off                    endof  \\ BRK
     1 of  fetch push                     endof  \\ LIT
     2 of  pop pop + push                 endof  \\ ADD
    ...
    14 of  pop pop swap device            endof  \\ OUT
    endcase ;</pre>
            <p>That's what wren is too, written in JavaScript instead. Every emulator, uxn's included, is this loop:
            fetch a byte, decide what it means, do it.</p>`,
        },
        {
          say: `<p>Here is <code>arp.nib</code>. Its assembler reads like Uxntal: <code>@loop</code> is a label,
            <code>;i</code> pushes its address, <code>#04</code> pushes a byte. Device 1 plays a note, device 2 waits a
            tick. The bench hands it to the real <b>gforth</b>, which loads <code>nib.fs</code>, assembles your program,
            runs it and renders a plucked-string WAV.</p>`,
          task: `Run it and listen.`,
          code: ARP,
          check: r => (r.events || []).length >= 32 ? true : r.error ? 'gforth said: ' + r.error : 'Run it: it should play 32 notes.',
          solution: ARP,
        },
        {
          say: `<p>The notes are the four bytes after <code>@notes</code>, in hex: <code>3c</code> is 60, middle C.
            <code>#04 MOD</code> wraps the counter round those four. <code>#20 LTH</code> stops after 32 steps
            (20 hex).</p>`,
          task: `Change the four notes (try 3c 40 43 48), or the length.`,
          code: ARP,
          check: r => {
            const ns = (r.events || []).map(e => e.note);
            if (!ns.length) return r.error ? 'gforth said: ' + r.error : 'Run it.';
            return same(ns.slice(0, 4), [60, 63, 67, 70]) && ns.length === 32 ? 'Still the same arpeggio: change the bytes after @notes.' : true;
          },
          solution: ARP.replace('@notes 3c 3f 43 46               ( C Eb G Bb: 60 63 67 70 )', '@notes 3c 40 43 48               ( C E G C: 60 64 67 72 )'),
        },
        {
          say: `<h3>The real chips</h3>
            <p>Your <b>SP-1</b> runs on a Nordic nRF52840, whose processor is an ARM <b>Cortex-M4F</b> at 64 MHz. It plays
            48000 samples a second, so it has 64,000,000 / 48,000 = <b>1333 cycles per sample</b>. Sleepcousonique's
            places run inside that budget, 96 frames at a time.</p>
            <p>The monome <b>Teletype</b> runs on an Atmel <b>AVR32</b> (the UC3 family): a 32-bit chip from the 2000s,
            and the Orca Seaflake firmware has to fit its grid, its scripts and its triggers into it.</p>
            <p>Why assembly still matters for sound: the inner loop of an instrument runs tens of thousands of times a
            second. You'll mostly write C, but knowing what a cycle is, what a register is and what a load from memory
            costs is how you know what will fit, and how you read what the compiler made (<code>clang -S</code> shows
            you its assembly). The Cortex-M4 even has instructions made for audio, like one that does two 16-bit
            multiply-adds in a single cycle.</p>`,
          quiz: { q: 'wren at 1 MHz has 125 cycles per sample at 8 kHz. How many does the SP-1 have at 64 MHz and 48 kHz?',
            options: ['125', '1333', '64000'], answer: 1,
            why: 'Yes: 64,000,000 / 48,000 ≈ 1333. Ten times wren\'s budget, at six times the sample rate, with 32-bit registers and a floating-point unit.' },
        },
      ],
      outro: 'From a byte on eight LEDs to the budget of the chip in your hands. That is what assembly is for.',
    },
    ...wrenLessons,
    ...toolsLessons,
    ...realLessons,
    ...endLessons,
  ],

  playground: { bench: 'wren', lang: 'wren', file: 'sketch.wren',
    about: '<p>Anything goes. Ports: <code>DAC</code> (sound), <code>LEDS</code>, <code>PRINT</code>. The instruction table is under the bench.</p>',
    starter: `; two voices: a saw plus a slower square\nloop:\n  ADD A, 3        ; the saw\n  INC D\n  LOAD B, D\n  AND B, 64       ; the square: on for 64, off for 64\n  LOAD C, A\n  SHR C\n  ADD C, B\n  OUT DAC, C\n  LOAD B, D\n  OUT LEDS, B\n  JMP loop\n` },

  puzzles: [
    { id: 'chip-triangle', title: 'a triangle', bench: 'wren', lang: 'wren',
      say: '<p>A <b>triangle wave</b> climbs in even steps, then comes down in even steps. Make one (any pitch).</p>',
      task: 'Up, then down, then up again, in equal steps.',
      code: `; a triangle\nup:\n  OUT DAC, A\n  ADD A, 8\n  JMP up\n`,
      check: r => {
        if (shape(r.samples || []) !== 'triangle') return 'It should rise, then fall, then rise: two loops, one adding and one subtracting.';
        const d = new Set(); const s = r.samples; for (let i = 1; i < Math.min(s.length, 600); i++) d.add(Math.abs(s[i] - s[i - 1]));
        return d.size <= 3 ? true : 'Keep the steps the same size.';
      },
      hints: ['After going up, <code>CMP A, 248</code> and <code>JNZ up</code>; then a <code>down:</code> loop with <code>SUB A, 8</code> and <code>JNZ down</code>.'],
      solution: `; a triangle\nup:\n  OUT DAC, A\n  ADD A, 8\n  CMP A, 248\n  JNZ up\ndown:\n  OUT DAC, A\n  SUB A, 8\n  JNZ down\n  JMP up\n` },
    { id: 'chip-table', title: 'play this table', bench: 'wren', lang: 'wren',
      say: '<p>The four half-waves in <code>notes</code> are a little tune. The <code>tone</code> subroutine is ready. Play the four notes in order, with a loop that walks the table.</p>',
      task: 'Four CALLs to tone, driven by a loop over notes.',
      code: `  ; your loop here\n  BRK\n\nnotes:\n  DATA 40, 30, 20, 15\n\n${TONE}`,
      check: r => same(periods(r), [80, 60, 40, 30]) ? true : `The notes came out ${periods(r).join(', ') || 'silent'}: you want 80, 60, 40, 30.`,
      hints: ['B counts 0 to 3. <code>LOAD C, notes</code>, <code>ADD C, B</code>, <code>LOAD C, [C]</code>, then <code>CALL tone</code>.'],
      solution: `next:\n  LOAD C, notes\n  ADD C, B\n  LOAD C, [C]\n  CALL tone\n  INC B\n  CMP B, 4\n  JNZ next\n  BRK\n\nnotes:\n  DATA 40, 30, 20, 15\n\n${TONE}` },
    { id: 'chip-knight', title: 'there and back', bench: 'wren', lang: 'wren',
      say: '<p>Make one lit LED walk from the right end to the left end, then back again.</p>',
      task: 'The LEDs go 1 2 4 ... 128 64 ... 2 1.',
      code: `  LOAD A, 1\n  OUT LEDS, A\n  BRK\n`,
      check: r => { const want = [1, 2, 4, 8, 16, 32, 64, 128, 64, 32, 16, 8, 4, 2, 1]; const l = (r.ledLog || []).join(','); return l.includes(want.join(',')) ? true : `The LEDs went ${(r.ledLog || []).join(' ')}.`; },
      hints: ['Two loops: SHL until A is 128 (<code>CMP A, 128</code>), then SHR until it is 1.'],
      solution: `  LOAD A, 1\nleft:\n  OUT LEDS, A\n  SHL A\n  CMP A, 128\n  JNZ left\nright:\n  OUT LEDS, A\n  SHR A\n  CMP A, 1\n  JNZ right\n  OUT LEDS, A\n  BRK\n` },
    { id: 'chip-octaves', title: 'three octaves', bench: 'wren', lang: 'wren',
      say: '<p>Play 100 Hz, then 200 Hz, then 400 Hz: the same note in three octaves. The <code>tone</code> subroutine is here.</p>',
      task: 'Three notes, each an octave above the last, starting at 100 Hz.',
      code: `  BRK\n\n${TONE}`,
      check: r => same(periods(r), [80, 40, 20]) ? true : `The waves were ${periods(r).join(', ') || 'none'} samples long. 100 Hz is 80 samples: a half-wave of 40.`,
      solution: `  LOAD C, 40\n  CALL tone\n  LOAD C, 20\n  CALL tone\n  LOAD C, 10\n  CALL tone\n  BRK\n\n${TONE}` },
    { id: 'chip-noise', title: 'noise', bench: 'wren', lang: 'wren',
      say: '<p>Make noise: a stream of bytes that doesn\'t repeat for at least 200 samples, and uses at least 100 different values. Hint: shift A left, and when a bit falls into the carry, <code>XOR</code> A with a magic number like <code>$1d</code>. It\'s called a linear-feedback shift register, and the noise channels of old sound chips are made of it.</p>',
      task: 'Noise: no short repeats, lots of different bytes.',
      code: `  LOAD A, 1\nloop:\n  OUT DAC, A\n  JMP loop\n`,
      check: r => { const s = r.samples || []; const p = period(s); return distinct(s) >= 100 && (p === 0 || p >= 200) ? true : `${distinct(s)} different values${p ? ', repeating every ' + p + ' samples' : ''}.`; },
      solution: `  LOAD A, 1\nloop:\n  SHL A\n  JNC skip\n  XOR A, $1d\nskip:\n  OUT DAC, A\n  JMP loop\n` },
    undoPuzzle, listingPuzzle,
  ],

  tests: [
    { name: 'wren assembles and runs a sum', run: async () => {
      const r = runWren('  LOAD A, 3\n  LOAD B, 4\n  ADD A, B\n  OUT PRINT, A\n  BRK\n');
      return r.ok && same(r.prints, [7]) && Array.from(r.bytes.slice(0, 3)).join() === '1,0,3' ? true : JSON.stringify(r.prints);
    } },
    { name: 'a square wave has the right pitch', run: async () => {
      const r = runWren(SQUARE);
      return r.period === 40 && shape(r.samples) === 'square' ? true : 'period ' + r.period;
    } },
    { name: 'errors point at the line', run: async () => {
      const r = runWren('  LOAD A, 1\n  FLY A\n');
      return !r.ok && r.line === 2 ? true : JSON.stringify(r);
    } },
  ],

  links: [['nib.fs (your esolang guide)', 'examples/nib.fs'], ['Easy 6502 (a real 8-bit CPU in the browser)', 'https://skilldrick.github.io/easy6502/'],
    ['nRF52840 (the SP-1\'s chip)', 'https://www.nordicsemi.com/Products/nRF52840'], ['Cortex-M4 instruction set', 'https://developer.arm.com/documentation/ddi0439/latest/']],
};
