// chip, the deep chapter, part one: wide numbers, pointers, interrupts and a cycle budget. All on wren.
// The checks poke other numbers into the learner's program (probe.js) and look at what comes out.
import { poke, lost, words, steps16, pair } from './probe.js';
import { distinct } from './wren.js';

const same = (a, b) => a.length === b.length && Array.from(a).every((v, i) => v === b[i]);
const said = p => (p.length ? p.slice(0, 12).join(' ') : 'nothing');
const stopped = r => (r.error ? 'wren stopped: ' + r.error : null);

// ------------------------------------------------------------------ 1. sixteen bits

const CARRY = add => `; x + y, answer in two bytes: B high, A low
  LOAD A, [x]
  LOAD B, 0
  LOAD C, [y]
  ADD A, C
${add}
  OUT PRINT, B
  OUT PRINT, A
  BRK

x:
  DATA 200
y:
  DATA 100
`;
const WIDE_ADD = op => `; x + y, both 16 bits, low byte first
  LOAD A, [x]        ; the low bytes
  LOAD C, [y]
  ADD A, C
  LOAD B, [x+1]      ; the high bytes
  LOAD D, [y+1]
  ${op} B, D
  OUT PRINT, B
  OUT PRINT, A
  BRK

x:
  DATA $e8, $03      ; 1000
y:
  DATA $f4, $01      ; 500
`;
const COUNT_BAD = `; send exactly n samples, n is 16 bits
  LOAD C, [n]        ; low
  LOAD D, [n+1]      ; high
loop:
  OUT DAC, 200
  DEC C
  JNZ loop
  DEC D
  JNZ loop
  BRK

n:
  DATA 44, 1         ; 300
`;
const COUNT_GOOD = `; send exactly n samples, n is 16 bits
  LOAD C, [n]        ; low
  LOAD D, [n+1]      ; high
loop:
  OUT DAC, 200
  SUB C, 1           ; D:C = D:C - 1
  SBC D, 0
  LOAD A, C          ; are both bytes zero?
  OR A, D
  JNZ loop
  BRK

n:
  DATA 44, 1         ; 300
`;
const DDS8 = `; a saw: A is the phase, 14 is the step
loop:
  ADD A, 14
  OUT DAC, A
  JMP loop
`;
const DDS16 = `; a saw: B:A is the phase, $0e14 is the step
loop:
  ADD A, $14
  ADC B, $0e
  OUT DAC, B
  JMP loop
`;
const TABLE16 = `table:
  DATA 128, 176, 218, 245, 255, 245, 218, 176
  DATA 128, 80, 38, 11, 0, 11, 38, 80
`;
const SINE16 = [128, 176, 218, 245, 255, 245, 218, 176, 128, 80, 38, 11, 0, 11, 38, 80];
const OSC_BAD = `; B:A is the phase, $070a is 220 Hz
loop:
  ADD A, $0a
  ADC B, $07
  LOAD C, B
  ; turn C into the address of a table entry

  OUT DAC, C
  JMP loop

${TABLE16}`;
const OSC_GOOD = `; B:A is the phase, $070a is 220 Hz
loop:
  ADD A, $0a
  ADC B, $07
  LOAD C, B
  SHR C              ; the top 4 bits: 0 to 15
  SHR C
  SHR C
  SHR C
  ADD C, table
  LOAD C, [C]
  OUT DAC, C
  JMP loop

${TABLE16}`;

const wide = {
  id: 'wide', title: 'sixteen bits on an eight-bit chip', minutes: 30, bench: 'wren',
  chapter: 'under the compiler', chapterNote: 'wide numbers, interrupts, your own assembler and machine, and the code real chips run',
  blurb: 'the carry joins bytes into bigger numbers, and an oscillator comes into tune',
  steps: [
    {
      say: `<p>A register stops at 255. 200 + 100 is 300, so wren keeps 300 − 256 = <b>44</b> and lights the
        <b>carry</b>, C. Nothing is lost: C is the 1 that belongs in the next column, as when you add on paper.</p>
        <p>So keep a big number in two bytes. The <b>low byte</b> counts ones, the <b>high byte</b> counts 256s.
        300 is a high byte of 1 and a low byte of 44: 1 × 256 + 44.</p>
        <p>wren has an add that takes the carry in: <code>ADC r, n</code>, <b>add with carry</b>, does
        r = r + n + C.</p>`,
      task: `Finish the sum: B must become 1 when the add went past 255, and stay 0 when it didn't. It should print 1 44.`,
      code: CARRY(`  ; one line: put the carry in B\n`),
      check: r => {
        if (stopped(r)) return stopped(r);
        for (const [x, y] of [[200, 100], [1, 2], [255, 1], [255, 255], [0, 0]]) {
          const t = poke(r, { x, y });
          if (t.lost) return lost(t.lost);
          if (!same(t.prints, [(x + y) >> 8, (x + y) & 255])) return `${x} + ${y} is ${(x + y) >> 8} × 256 + ${(x + y) & 255}, and your program printed ${said(t.prints)}. ADD left the answer to "did it go past 255?" in C.`;
        }
        return true;
      },
      hints: ['What must be added to B? Nothing, except the carry. ADC can add 0.', '<code>ADC B, 0</code>'],
      solution: CARRY('  ADC B, 0'),
    },
    {
      say: `<p>Now two numbers that are both 16 bits wide. In memory each takes two bytes, the low one first.
        That order is called <b>little-endian</b>, and the compilers for the AVR and for ARM chips use it too.
        <code>[x+1]</code> is the byte after <code>x</code>.</p>
        <p>This program adds 1000 and 500. It says 4 220, and 4 × 256 + 220 is 1244.</p>`,
      task: `Find what is wrong and make it print 5 220 (that is 1500). Step through it and watch C.`,
      code: WIDE_ADD('ADD'),
      check: r => {
        if (stopped(r)) return stopped(r);
        for (const [x, y] of [[1000, 500], [1, 2], [255, 1], [0x0fff, 0x0001], [30000, 30000]]) {
          const t = poke(r, { x: pair(x), y: pair(y) });
          if (t.lost) return lost(t.lost);
          const got = words(t.prints)[0];
          if (got !== x + y) return `${x} + ${y} came out as ${got === undefined ? 'nothing' : got}, not ${x + y}. ${got === x + y - 256 ? 'It is 256 short: a carry was made and nobody used it.' : 'Print the high byte first, then the low one.'}`;
        }
        return true;
      },
      hints: ['The low bytes add up to 476, so there is a carry. Which line should pick it up?', 'LOAD doesn\'t touch the flags, so C is still there when the high bytes are added.', 'The second add should be <code>ADC B, D</code>.'],
      solution: WIDE_ADD('ADC'),
    },
    {
      say: `<p>Counting down in 16 bits. This program should send 300 samples and stop. It sends 44.</p>
        <p>There are two new words for it. <code>SBC r, n</code>, <b>subtract with carry</b>, is ADC's partner: r − n − C.
        After a subtraction C means "it had to <b>borrow</b>".</p>
        <p>And one thing to be careful with: after two subtractions Z only talks about the <b>last</b> one. To ask
        "are both bytes zero?", put them together with <code>OR</code>: the result is 0 only if both were.</p>`,
      task: `Make it send exactly n samples. I'll try other numbers in <code>n:</code> as well, from 1 to 1000.`,
      code: COUNT_BAD,
      check: r => {
        if (stopped(r)) return stopped(r);
        for (const n of [300, 1, 5, 256, 257, 1000]) {
          const t = poke(r, { n: pair(n) });
          if (t.lost) return lost(t.lost);
          if (t.samples.length !== n) return `With n = ${n} it sent ${t.samples.length >= 24000 ? 'samples for ever' : t.samples.length + ' samples'}. ${n === 256 ? 'The low byte of 256 is 0 at the start: does your loop stop too soon there?' : 'Take 1 from the pair, then ask if the pair is zero.'}`;
        }
        return true;
      },
      hints: ['Take one away from the pair: <code>SUB C, 1</code> and then <code>SBC D, 0</code>, which only takes the borrow.', 'Then copy C to A, <code>OR A, D</code>, and <code>JNZ loop</code>.'],
      solution: COUNT_GOOD,
    },
    {
      say: `<p>Here is what it's good for. A saw is a number that grows by the same step for every sample and wraps at 256. That number is
        the <b>phase</b>: how far through the wave we are. The pitch is step × 8000 ÷ 256, so a step of 14 gives
        437.5 Hz and a step of 15 gives 468.75. The A of an orchestra, 440 Hz, lies in between.</p>
        <p>Give the phase two bytes and send only the high one to the speaker. The low byte holds the fraction you
        can't hear yet. Now the pitch is step × 8000 ÷ <b>65536</b>, and the step for 440 Hz is
        440 × 65536 ÷ 8000 = 3604, which is <code>$0e14</code>.</p>
        <p>This is <b>direct digital synthesis</b>, DDS, or a <b>phase accumulator</b>. It is in nearly every digital
        oscillator there is.</p>`,
      task: `Make the phase 16 bits and tune the saw to 440 Hz.`,
      code: DDS8,
      check: r => {
        if (stopped(r)) return stopped(r);
        if (distinct(r.samples) < 30) return `Only ${distinct(r.samples)} different values reached the speaker. Send the high byte of the phase: it climbs from 0 to 255.`;
        const f = r.freq;
        return Math.abs(f - 440) < 0.4 ? true : `It plays ${f.toFixed(1)} Hz. ${Math.abs(f - 437.5) < 0.3 ? 'That is still the 8-bit step.' : Math.abs(f - 437.5) < 1 || f < 438 ? 'Is the carry from the low byte getting into the high byte?' : 'The step $0e14 is a high byte of $0e and a low byte of $14.'}`;
      },
      hints: ['Use B for the high byte: add $14 to A, then $0e and the carry to B.', '<code>ADD A, $14</code>, <code>ADC B, $0e</code>, <code>OUT DAC, B</code>'],
      solution: DDS16,
    },
    {
      say: `<p>The phase can also be a place in a <b>table</b>. This one holds 16 steps of a sine. The high byte of the phase
        runs from 0 to 255 in one wave. Its top four bits run from 0 to 15, and that is the entry to play.</p>
        <p>The pitch now comes from the step alone. The table can stay the same length for every note, where the wavetable
        in the first chapter could only be read one entry at a time.</p>`,
      task: `Turn C into the address of the right entry, and play what is stored there. The step is set for 220 Hz.`,
      code: OSC_BAD,
      check: r => {
        if (stopped(r)) return stopped(r);
        const s = r.samples, odd = Array.from(s.slice(0, 2000)).find(v => !SINE16.includes(v));
        if (odd !== undefined) return `${odd} went to the speaker, and it isn't in the table. The address is <code>table</code> plus a number from 0 to 15.`;
        if (distinct(s) < 9) return `Only ${distinct(s)} different values came out; the table has 9. Do you shift four times?`;
        for (let i = 1; i < 2000; i++) if (Math.abs(s[i] - s[i - 1]) > 50) return `The wave jumps from ${s[i - 1]} to ${s[i]}: neighbours in the table are closer than that. Is the index the top 4 bits?`;
        return Math.abs(r.freq - 220) < 0.5 ? true : `It plays ${r.freq.toFixed(1)} Hz, not 220. The two adds at the top were right.`;
      },
      hints: ['Four times <code>SHR C</code> moves the top four bits to the bottom.', 'Then <code>ADD C, table</code> makes an address, and <code>LOAD C, [C]</code> reads it.'],
      solution: OSC_GOOD,
    },
    {
      say: `<p>How many bits does a phase need? The finest step an oscillator can take is
        <b>sample rate ÷ 2<sup>bits</sup></b>. On wren with 16 bits that was 8000 ÷ 65536 = 0.12 Hz.</p>`,
      quiz: {
        q: 'You move this oscillator to a chip that runs at 48,000 samples a second, for a bass that goes down to 41 Hz and has slow, tiny vibrato. How wide do you make the phase?',
        options: ['16 bits: the finest step is 0.73 Hz, and nobody hears less than one hertz', '32 bits: it costs nothing extra on a 32-bit chip and the step is far below anything you can hear', '8 bits and a longer table'], answer: 1,
        why: 'Yes. At 41 Hz a semitone is only about 2.4 Hz, so 0.73 Hz is almost a third of a semitone: the bass would be out of tune and the vibrato would move in stairs. With 32 bits the step is about 0.00001 Hz.',
        wrong: { 0: 'At 1000 Hz you wouldn\'t notice. At 41 Hz a semitone is only about 2.4 Hz wide, so 0.73 Hz is almost a third of a semitone.', 2: 'The table decides how the wave looks. The pitch is decided by the phase, and 8 bits at 48 kHz moves in steps of 187.5 Hz.' },
      },
    },
  ],
  outro: 'Two adds and a carry, and the chip counts past what it can hold. The same pair of instructions is waiting for you in the real AVR code further on.',
};

// ------------------------------------------------------------------ 2. pointers and sums

const STRING_BAD = `; write the text at "text", letter by letter
  LOAD B, text       ; B points at the first letter
  LOAD A, [B]
  OUT CHAR, A
  BRK

text:
  DATA "hello, wren", 0
`;
const STRING_GOOD = `; write the text at "text", letter by letter
  LOAD B, text       ; B points at the first letter
next:
  LOAD A, [B]
  CMP A, 0
  JZ done
  OUT CHAR, A
  INC B
  JMP next
done:
  BRK

text:
  DATA "hello, wren", 0
`;
const PEAK = (save, restore) => `; C and D belong to this part of the program
  LOAD C, 11
  LOAD D, 22
  CALL peak
  OUT PRINT, A
  OUT PRINT, C       ; should still be 11
  OUT PRINT, D       ; should still be 22
  BRK

; peak: A = the largest of the 8 bytes at "take"
peak:
${save}  LOAD A, 0
  LOAD B, take
  LOAD C, 8
look:
  LOAD D, [B]
  CMP A, D
  JNC smaller        ; A is already as big
  LOAD A, D
smaller:
  INC B
  DEC C
  JNZ look
${restore}  RET

take:
  DATA 40, 90, 12, 201, 77, 130, 5, 66
`;
const MUL_SLOW = `; x times y, by adding x again and again
  LOAD D, [x]
  LOAD C, [y]
  LOAD A, 0
again:
  ADD A, D
  DEC C
  JNZ again
  OUT PRINT, A
  BRK

x:
  DATA 5
y:
  DATA 50
`;
const MUL_FAST = `; x times y, one round per bit of y
  LOAD D, [x]
  LOAD C, [y]
  LOAD A, 0
again:
  SHR C              ; the lowest bit of y goes to the carry
  JNC skip
  ADD A, D
skip:
  SHL D              ; the next bit is worth twice as much
  CMP C, 0
  JNZ again
  OUT PRINT, A
  BRK

x:
  DATA 5
y:
  DATA 50
`;
const HALF = op => `; 16 entries in, 32 samples out: each entry,
; then the point halfway to the next one
  LOAD B, 0
next:
  LOAD D, table
  ADD D, B
  LOAD A, [D]
  OUT DAC, A         ; the entry itself
  INC B
  AND B, 15          ; after 15 comes 0
  LOAD D, table
  ADD D, B
  LOAD C, [D]
  ADD A, C           ; halfway: add, then halve
  ${op} A
  OUT DAC, A
  JMP next

${TABLE16}`;
const DIGITS = body => `; write n in decimal
  LOAD A, [n]
  LOAD B, 100
  CALL digit
  LOAD B, 10
  CALL digit
  LOAD B, 1
  CALL digit
  BRK

; digit: how many times does B fit into A?
; write that as a letter, leave the rest in A
digit:
  LOAD C, '0'
${body}  OUT CHAR, C
  RET

n:
  DATA 207
`;

const walk = {
  id: 'walk', title: 'pointers, and sums the chip can\'t do', minutes: 35, bench: 'wren',
  blurb: 'text, subroutines that keep their promises, and multiplying with nothing but add and shift',
  steps: [
    {
      say: `<p>You know pointers from C: a pointer is a number that says where something is. Here you can see one. B holds
        an address, <code>LOAD A, [B]</code> reads what is there, and <code>INC B</code> moves on to the next byte. That is
        <code>*p++</code>.</p>
        <p><code>OUT CHAR, A</code> writes a letter. <code>DATA "hello, wren", 0</code> stores the letters, one byte
        each, and a 0 to mark the end. Every C string is stored this way.</p>`,
      task: `Write the whole text and stop at the 0. It has to work for other texts too, even an empty one.`,
      code: STRING_BAD,
      check: r => {
        if (stopped(r)) return stopped(r);
        if (r.text !== 'hello, wren') return `It wrote "${r.text.slice(0, 30)}". Read a letter, stop if it is 0, write it, move B on, go round.`;
        for (const t of ['hi', '']) {
          const p = poke(r, { text: [...t].map(c => c.charCodeAt(0)).concat(0) });
          if (p.lost) return lost(p.lost);
          if (p.text !== t) return t ? `With "hi" in memory it wrote "${p.text.slice(0, 30)}".` : 'With an empty text (just the 0) it still wrote something. Look for the 0 before you write.';
        }
        return true;
      },
      hints: ['A label before the LOAD to come back to, and one before BRK to leave for.', '<code>CMP A, 0</code> then <code>JZ done</code>, before the OUT.'],
      solution: STRING_GOOD,
    },
    {
      say: `<p>A subroutine borrows the same four registers as whoever called it. <code>peak</code> finds the loudest byte
        of a recording and gives it back in A. It uses C and D to do so, and the caller had 11 and 22 in there.</p>
        <p>So there has to be an agreement. Here it is: <b>A brings the answer back, B may be used freely, C and D must
        be handed back as they were.</b> Registers like C and D are called <b>callee-saved</b>: the one who is
        called saves them. B is <b>caller-saved</b>: if you still need it, save it yourself before the CALL.</p>`,
      task: `Make <code>peak</code> keep the agreement, so it prints 201 11 22. PUSH and POP are the tools; the last one
        pushed comes back first.`,
      code: PEAK('', ''),
      check: r => {
        if (stopped(r)) return stopped(r) + ' If RET went astray: it takes whatever is on top of the stack, so there must be as many POPs as PUSHes.';
        for (const take of [[40, 90, 12, 201, 77, 130, 5, 66], [255, 0, 0, 0, 0, 0, 0, 0], [1, 2, 3, 4, 5, 6, 7, 8]]) {
          const t = poke(r, { take });
          if (t.lost) return lost(t.lost);
          const p = t.prints, top = Math.max(...take);
          if (p[1] === 22 && p[2] === 11) return 'C and D came back swapped. The stack hands things back in the opposite order: what went on last comes off first.';
          if (p[0] !== top) return `The peak of ${take.join(' ')} is ${top}, and A came back as ${p[0]}. Are you restoring over the answer?`;
          if (!same(p.slice(0, 3), [top, 11, 22])) return `It printed ${said(p)}. The peak is right; C and D should still be 11 and 22.`;
        }
        return true;
      },
      hints: ['Push C and D at the very start of <code>peak</code>, before they are used.', 'At the end: <code>POP D</code>, then <code>POP C</code>, then <code>RET</code>.'],
      solution: PEAK('  PUSH C\n  PUSH D\n', '  POP D\n  POP C\n'),
    },
    {
      say: `<p>wren can't multiply. Adding x again and again works, but 5 × 50 takes 50 rounds, and x × 255 takes
        255.</p>
        <p>There's a quicker way, and it's long multiplication, done in twos. y = 50 is <code>%110010</code>: 2 + 16 + 32. So 5 × 50 is
        5×2 + 5×16 + 5×32. Doubling x is one <code>SHL</code>. Go through y bit by bit: if the bit is 1, add x; then
        double x. Eight rounds at most.</p>
        <p>This is <b>shift and add</b>. Chips with no multiply instruction do it like this in software.</p>`,
      task: `Rewrite the loop so that it goes round once per <b>bit</b> of y. Answers past 255 may wrap, as ADD does. The whole
        program must take fewer than 200 cycles, whatever y is.`,
      code: MUL_SLOW,
      check: r => {
        if (stopped(r)) return stopped(r);
        for (const [x, y] of [[5, 50], [1, 255], [255, 1], [15, 17], [0, 9], [9, 0], [16, 16], [3, 128]]) {
          const t = poke(r, { x, y });
          if (t.lost) return lost(t.lost);
          if (t.prints[0] !== ((x * y) & 255) || t.prints.length !== 1) return `${x} × ${y} should give ${(x * y) & 255}${x * y > 255 ? ' (' + x * y + ' wrapped)' : ''}, and it printed ${said(t.prints)}.`;
          if (t.cycles >= 200) return `${x} × ${y} is right but took ${t.cycles} cycles. A loop that goes round once per bit of y stays under 200.`;
        }
        return true;
      },
      hints: ['<code>SHR C</code> pushes the lowest bit of y into the carry. <code>JNC</code> then skips the ADD when it was 0.', 'After that, <code>SHL D</code>, and go round while C isn\'t 0 yet.'],
      solution: MUL_FAST,
    },
    {
      say: `<p>A 16-step table sounds coarse. One cure is <b>interpolation</b>: between two entries, play the point halfway,
        (a + b) ÷ 2. Halving is one shift, so it's almost free.</p>
        <p>This program does that, and part of the wave is badly wrong: the loud top half falls down to the bottom. Look at
        the scope, then work out 245 + 255 by hand.</p>`,
      task: `Repair the halfway points. There is a shift that remembers.`,
      code: HALF('SHR'),
      check: r => {
        if (stopped(r)) return stopped(r);
        const s = r.samples;
        for (let k = 0; k < 32; k++) {
          const a = SINE16[k >> 1], b = SINE16[((k >> 1) + 1) & 15], want = k & 1 ? (a + b) >> 1 : a;
          if (Math.abs(s[k] - want) > (k & 1 ? 1 : 0)) return k & 1 ? `Halfway between ${a} and ${b} is ${want}, and it sent ${s[k]}. ${a} + ${b} = ${a + b}${a + b > 255 ? ', which needs a ninth bit. Where did that bit go?' : '.'}` : `Sample ${k} should be the entry ${a}, and it was ${s[k]}.`;
        }
        return true;
      },
      hints: ['245 + 255 = 500. A keeps 244 and the carry keeps the 256 that is missing.', '<code>ROR r</code>, rotate right, shifts like SHR but brings the carry in at the top.'],
      solution: HALF('ROR'),
    },
    {
      say: `<p>To write 207 for people, you need its digits: how many 100s, how many 10s, how many ones. That is division, and wren
        can't divide either. For small answers you simply subtract and count.</p>
        <p>Letters are numbers too: <code>'0'</code> is 48, <code>'1'</code> is 49. So start C at <code>'0'</code> and add one for every time B fits.
        <code>CMP A, B</code> then <code>JC</code> means "jump if A is smaller than B".</p>`,
      task: `Fill in <code>digit</code> so the program writes 207. Leading zeros are fine: 7 may come out as 007.`,
      code: DIGITS(`  ; count up C while B still fits into A\n\n`),
      check: r => {
        if (stopped(r)) return stopped(r);
        for (const n of [207, 7, 255, 100, 90, 0]) {
          const t = poke(r, { n });
          if (t.lost) return lost(t.lost);
          if (!/^\d+$/.test(t.text) || +t.text !== n) return `For ${n} it wrote "${t.text.slice(0, 12)}".${n === 90 && t.text !== '090' ? ' Compare again after every subtraction.' : ' A must hold the rest when digit comes back.'}`;
        }
        return true;
      },
      hints: ['A loop: if A is smaller than B, leave. Otherwise take B away from A, add 1 to C, go round.', '<code>again: CMP A, B</code>, <code>JC enough</code>, <code>SUB A, B</code>, <code>INC C</code>, <code>JMP again</code>, <code>enough:</code>'],
      solution: DIGITS(`again:\n  CMP A, B\n  JC enough\n  SUB A, B\n  INC C\n  JMP again\nenough:\n`),
    },
    {
      say: `<p>Dividing costs more than anything else you do with numbers, on most chips. So there's an old trick for dividing by a number you
        know in advance: multiply by a fraction instead. 205 ÷ 2048 is very close to 1 ÷ 10, and dividing by 2048 is a
        shift by 11. For every x from 0 to 255, <code>(x × 205) >> 11</code> is exactly x ÷ 10, rounded down.</p>`,
      quiz: {
        q: 'You read <code>mul</code> by 205 and a shift by 11 in the middle of somebody\'s compiled code, where the C said <code>x / 10</code>. What do you make of it?',
        options: ['a compiler bug: 205 was never in the source', 'the compiler turned a divide into a multiply and a shift, because that is quicker on this chip', 'the programmer scaled a volume and forgot to say so'], answer: 1,
        why: 'Yes. Compilers do this whenever the number you divide by is a constant and the chip multiplies faster than it divides. It only holds for a range of x, and the compiler has to prove that. If you do it by hand, test every x.',
        wrong: { 0: 'Try it: 207 × 205 = 42435, and 42435 ÷ 2048 = 20.7. Rounded down: 20.', 2: 'It could be a gain, but 205 with a shift of 11 is 0.1001. You asked for a tenth and got one.' },
      },
    },
  ],
  outro: 'Those are the small routines underneath printf, a mixer and a sampler. The agreement about registers comes back with a real name when you read ARM code.',
};

// ------------------------------------------------------------------ 3. interrupts

const PAD = pad => `; a square on RAW: 10 writes high, 10 writes low
loop:
  OUT RAW, A
  INC B
  CMP B, 10
  JZ flip
${pad}  JMP loop
flip:
  LOAD B, 0
  XOR A, 255
  JMP loop
`;
const TICK = setup => `; the timer calls tick; main sleeps in between
${setup}
main:
  WAIT               ; sleep until something happens
  JMP main

tick:
  OUT RAW, A         ; the sample is heard right here
  ADD A, 8
  RETI
`;
const TRAMPLE = (save, restore) => `; main adds up 20 + 19 + ... + 1, ten times over
  OUT VEC, tick
  OUT TIMER, 125
  EI
  LOAD C, 10
round:
  LOAD A, 0
  LOAD B, 20
sum:
  ADD A, B
  DEC B
  JNZ sum
  OUT PRINT, A       ; 210 every time
  DEC C
  JNZ round
  DI
  BRK

; meanwhile a saw, once every 125 cycles
tick:
${save}  LOAD A, [phase]
  ADD A, 8
  STORE A, [phase]
  OUT RAW, A
${restore}  RETI

phase:
  DATA 0
`;
const TORN = (shut, open) => `; two notes, 440 and 220, from a timer interrupt
  OUT VEC, tick
  OUT TIMER, 125
  EI
main:
  LOAD A, $14        ; 440 Hz: $0e14
  LOAD B, $0e
  CALL tune
  LOAD A, $0a        ; 220 Hz: $070a
  LOAD B, $07
  CALL tune
  JMP main

; tune: play with step B:A for a while
tune:
${shut}  STORE A, [step]
  STORE B, [step+1]
${open}  LOAD D, 50         ; about 40,000 cycles of nothing
pause:
  LOAD C, 200
inner:
  DEC C
  JNZ inner
  DEC D
  JNZ pause
  RET

tick:
  PUSH A
  PUSH B
  LOAD A, [phase]
  LOAD B, [step]
  ADD A, B
  STORE A, [phase]
  LOAD A, [phase+1]
  LOAD B, [step+1]
  ADC A, B
  STORE A, [phase+1]
  OUT RAW, A
  POP B
  POP A
  RETI

step:
  DATA $14, $0e
phase:
  DATA 0, 0
`;

const timer = {
  id: 'timer', title: 'time by interrupt', minutes: 35, bench: 'wren',
  blurb: 'a timer makes the sound, and the rest of the program gets on with something else',
  steps: [
    {
      say: `<p>Until now the <code>DAC</code> port was kind to you: it kept a queue and played it evenly. Most real pins don't. On <code>RAW</code>
        the speaker moves <b>at the moment you write</b>, so the time between two writes is part of the sound.</p>
        <p>Run this square. The line under the scope says the gaps go from 12 to 18 cycles. The way through
        <code>flip</code> is longer, so those writes come late. That unevenness is called <b>jitter</b>.</p>
        <p><code>NOP</code> does nothing for one cycle. It's the oldest way to put the timing right: make the short way as
        long as the long way.</p>`,
      task: `Pad the short way with NOPs until there is no jitter.`,
      code: PAD(''),
      check: r => {
        if (stopped(r)) return stopped(r);
        if (!r.raw || r.raw.writes < 100) return 'Keep writing to RAW in the loop.';
        if (distinct(r.raw.v) !== 2) return 'It should still be a square: two levels.';
        return r.raw.jitter === 0 ? true : `The gaps are ${r.raw.gapMin} to ${r.raw.gapMax} cycles, so the short way needs ${r.raw.jitter} more (or, if you overshot, the other way does).`;
      },
      hints: ['The numbers are under the scope: 12 and 18. How many cycles are missing?', 'Six NOPs, before the first <code>JMP loop</code>.'],
      solution: PAD('  NOP\n'.repeat(6)),
    },
    {
      say: `<p>That works until you change one line, and then you count again. The better way is a <b>timer</b>: a counter in
        the chip that runs on its own. When it is full it <b>interrupts</b>: whatever the program was doing stops, and the chip jumps to
        a routine of yours, the <b>handler</b>. When that is done the program goes on where it was.</p>
        <p>It takes three lines to set up:</p>
        <pre>OUT VEC, tick      ; where to go
OUT TIMER, 125     ; how often, in cycles
EI                 ; enable interrupts: open the door</pre>
        <p>The handler ends with <code>RETI</code>, return from interrupt. And <code>WAIT</code> sleeps until the next
        one. On a battery that matters: a sleeping chip uses very little.</p>`,
      task: `The three lines are missing. Set the timer so that <code>tick</code> runs <b>8000 times a second</b>. wren makes a
        million cycles a second.`,
      code: TICK('  ; three lines to start the timer\n'),
      check: r => {
        if (r.error) return 'wren stopped: ' + r.error;
        if (!r.irq.count) return 'No interrupt came. Is the timer on, and the door open (EI)?';
        if (r.irq.timer !== 125) return `It ticks every ${r.irq.timer} cycles, which is ${Math.round(1e6 / r.irq.timer)} times a second. 1,000,000 ÷ 8000 = ?`;
        if (!r.raw || r.raw.writes < 1000) return 'The handler should write one sample to RAW each time.';
        return r.raw.jitter === 0 && r.irq.missed === 0 ? true : `Something is uneven: gaps of ${r.raw.gapMin} to ${r.raw.gapMax} cycles.`;
      },
      hints: ['1,000,000 cycles ÷ 8000 samples = 125 cycles for each sample.', 'The three lines are just like the ones in the text: <code>tick</code> is the label of the handler.'],
      solution: TICK('  OUT VEC, tick\n  OUT TIMER, 125\n  EI\n'),
    },
    {
      say: `<p>Now main has something to do as well. It adds 20 + 19 + ... + 1, which is 210, ten times. The timer makes a saw in the
        meantime. Both work alone. Together the sums are wrong, each in its own way.</p>
        <p>An interrupt can come between <b>any</b> two instructions. Main can't prepare for it, because it doesn't know. wren puts the
        flags and the way back on the stack by itself, and nothing else.</p>`,
      task: `Repair it, so that main prints 210 ten times and the saw still plays.`,
      code: TRAMPLE('', ''),
      check: r => {
        if (stopped(r)) return stopped(r) + (/isn't an instruction/.test(r.error) ? ' Does every PUSH in the handler have its POP?' : '');
        const bad = r.prints.findIndex(v => v !== 210);
        if (r.prints.length !== 10 || bad >= 0) return `It printed ${said(r.prints)}. Step to the first interrupt and look at A before and after. Whose A is it?`;
        if (!r.raw || r.raw.writes < 5) return 'The sums are right, but the saw has stopped.';
        for (let i = 1; i < r.raw.v.length; i++) if (((r.raw.v[i] - r.raw.v[i - 1]) & 255) !== 8) return 'The saw should still climb by 8 each time.';
        return true;
      },
      hints: ['The handler uses A, and main had half a sum in it.', '<code>PUSH A</code> first thing in the handler, <code>POP A</code> last thing before RETI.'],
      solution: TRAMPLE('  PUSH A\n', '  POP A\n'),
    },
    {
      say: `<p>This is the bug that takes people weeks. Main changes the pitch now and then: two bytes, <code>step</code> and
        <code>step+1</code>, two STOREs. The handler reads both.</p>
        <p>Once in a while the interrupt lands <b>between the two STOREs</b>. Then it reads the new low byte with the
        old high byte, a pitch nobody asked for. That is a <b>torn</b> value. Here it is one wrong sample. If the two bytes were an
        address, the program would crash, perhaps once a day.</p>
        <p>The cure is to close the door for a moment: <code>DI</code> (disable interrupts), do both STOREs,
        <code>EI</code>. An interrupt that comes meanwhile waits outside. Such a stretch is called a <b>critical
        section</b>.</p>`,
      task: `Protect the two STOREs in <code>tune</code>. I'll run your program 125 times, with the interrupt landing on every
        possible cycle, and watch how far the phase moves.`,
      code: TORN('', ''),
      check: r => {
        if (stopped(r)) return stopped(r);
        const seen = steps16(r, 'phase', 125000);
        if (!seen) return lost('phase');
        const n = [...seen.values()].reduce((a, b) => a + b, 0);
        if (n < 1000 || r.irq.missed) return `${r.irq.missed ? 'Some ticks were missed' : 'The interrupts stopped coming'}: is the door opened again (EI) after the STOREs?`;
        const bad = [...seen].filter(([d]) => d !== 0x0e14 && d !== 0x070a);
        if (bad.length) return `The phase should move by $0e14 or $070a. In ${n} interrupts it moved by ${bad.map(([d, c]) => '$' + d.toString(16).padStart(4, '0') + ' (' + c + ' times)').join(' and ')}: one byte old, one byte new.`;
        if (!seen.has(0x0e14) || !seen.has(0x070a)) return 'Only one of the two notes is played now.';
        return r.irq.latMax <= 40 ? true : `No torn values, but an interrupt had to wait ${r.irq.latMax} cycles. Keep the closed stretch short: two STOREs, not the pause as well.`;
      },
      hints: ['<code>DI</code> just before the first STORE, <code>EI</code> just after the second.', 'Leave the pause outside: while the door is shut the sound stands still.'],
      solution: TORN('  DI\n', '  EI\n'),
    },
    {
      say: `<p>The time from the tick to the first instruction of the handler is the <b>latency</b>. Three things make it longer: the
        instruction in hand has to finish, the chip has to save its place, and somebody may have closed the door. If the latency
        changes from tick to tick, you have jitter again.</p>
        <p>Chips differ in what they save. An AVR saves only the way back, and the handler has to save the flags and
        registers by hand. A Cortex-M puts eight registers on the stack by itself, chosen so that an ordinary C function can
        be a handler.</p>`,
      quiz: {
        q: 'You add an echo to the handler. The timer ticks every 125 cycles; the handler now takes 140. What happens?',
        options: ['the pitch drops a little and everything else goes on', 'ticks get lost, so the pitch drops, and main almost never gets a turn', 'the handler is interrupted by itself, and both run at half speed'], answer: 1,
        why: 'Yes. When the handler returns, the next tick is already waiting. Main stands still: the lights freeze, the buttons stop working, and the sound is flat. A frozen screen with sound still playing is often exactly this.',
        wrong: { 0: 'The pitch does drop. But think of main: when would it ever get a cycle?', 2: 'Interrupts are closed while a handler runs (as if by DI), so the next one waits. On many chips you can allow it, and then the stack fills up.' },
      },
    },
  ],
  outro: 'Every instrument with a chip in it is built like this: a handler that must be on time, and a main loop that may be late. You also know its two classic bugs by name.',
};

// ------------------------------------------------------------------ 4. the budget

const MIX = lines => `; two saws, a fifth apart, in one speaker
loop:
  ADD A, 14
  ADD B, 21
  LOAD C, A
${lines}  OUT DAC, C
  JMP loop
`;
const FADE = extra => `; a volume that loses an eighth of itself each time
  LOAD D, 255
fade:
  OUT DAC, D
  LOAD C, D
  SHR C
  SHR C
  SHR C              ; an eighth of D
${extra}  SUB D, C
  CMP D, 0
  JNZ fade
  OUT DAC, D         ; the last value: silence
  BRK
`;
const SLOW_MAIN = `; two voices in the handler, a counter in main
  OUT VEC, tick
  OUT TIMER, 125
  EI
main:
  INC C
  OUT LEDS, C
  LOAD D, 100
wait:
  DEC D
  JNZ wait
  JMP main
`;
const SLOW_DATA = `
i1:
  DATA $0a, $07      ; 220 Hz
p1:
  DATA 0, 0
i2:
  DATA $8f, $0a      ; 330 Hz
p2:
  DATA 0, 0
`;
const SLOW_TICK = `
tick:
  PUSH A
  PUSH B
  PUSH C
  PUSH D
  LOAD A, [p1]       ; voice one
  LOAD B, [p1+1]
  LOAD C, [i1]
  LOAD D, [i1+1]
  ADD A, C
  ADC B, D
  STORE A, [p1]
  STORE B, [p1+1]
  LOAD A, [p2]       ; voice two
  LOAD B, [p2+1]
  LOAD C, [i2]
  LOAD D, [i2+1]
  ADD A, C
  ADC B, D
  STORE A, [p2]
  STORE B, [p2+1]
  CALL mix
  OUT RAW, A
  POP D
  POP C
  POP B
  POP A
  RETI

mix:                 ; the mean of the two phases
  LOAD A, [p1+1]
  LOAD B, [p2+1]
  ADD A, B
  ROR A
  RET
`;
const FAST_TICK = `
tick:                ; main uses only C and D
  PUSH C
  LOAD A, [p1]       ; voice one, a byte at a time
  LOAD B, [i1]
  ADD A, B
  STORE A, [p1]
  LOAD A, [p1+1]
  LOAD B, [i1+1]
  ADC A, B
  STORE A, [p1+1]
  LOAD C, A          ; keep its high byte
  LOAD A, [p2]       ; voice two
  LOAD B, [i2]
  ADD A, B
  STORE A, [p2]
  LOAD A, [p2+1]
  LOAD B, [i2+1]
  ADC A, B
  STORE A, [p2+1]
  ADD A, C           ; the mean, with the ninth bit
  ROR A
  OUT RAW, A
  POP C
  RETI
`;
/** what the two voices should send */
const twoVoices = n => { const out = []; let a = 0, b = 0; for (let i = 0; i < n; i++) { a = (a + 0x070a) & 0xffff; b = (b + 0x0a8f) & 0xffff; out.push(((a >> 8) + (b >> 8)) >> 1); } return out; };

const fit = {
  id: 'fit', title: 'two voices, a fade and a budget', minutes: 30, bench: 'wren',
  blurb: 'mixing, a decay, and making a slow handler fit its time',
  steps: [
    {
      say: `<p>Mixing is adding. Two saws, each up to 255, add up to 510, and a byte wraps at 256. On the scope the sum breaks into
        pieces: that is what <b>overflow</b> looks like, and it sounds like a buzz on top.</p>
        <p>So send half the sum. You have met the ninth bit already, and the shift that brings it back.</p>`,
      task: `Send half of A + B, with no wrapping. A and B themselves must go on undisturbed.`,
      code: MIX('  ADD C, B\n'),
      check: r => {
        if (stopped(r)) return stopped(r);
        const s = r.samples;
        for (let i = 0; i < 1000; i++) {
          const a = (14 * (i + 1)) & 255, b = (21 * (i + 1)) & 255, want = (a + b) / 2;
          if (Math.abs(s[i] - want) > 1) return `Sample ${i + 1}: the voices are ${a} and ${b}, half their sum is ${Math.floor(want)}, and ${s[i]} was sent.${s[i] === ((a + b) & 255) ? ' That is the whole sum, wrapped.' : a + b > 255 && s[i] === ((a + b) & 255) >> 1 ? ' The ninth bit got lost: SHR brings in a 0 at the top.' : ''}`;
        }
        return true;
      },
      hints: ['After the ADD, C holds 8 bits of the sum and the carry holds the ninth.', '<code>ROR C</code> after <code>ADD C, B</code>.'],
      solution: MIX('  ADD C, B\n  ROR C\n'),
    },
    {
      say: `<p>A plucked string loses about the same <b>share</b> of its loudness every moment: fast at first, then slowly. In
        numbers: take away an eighth, again and again. An eighth is three shifts, so this <b>exponential decay</b> costs
        almost nothing.</p>
        <p>The scope shows the volume itself. It falls nicely and then never reaches silence. Step to the end (or work it out): what is an eighth of 7
        when there are no fractions?</p>`,
      task: `Make the fade reach 0 and stop. Keep the curve as it is while D is 8 or more.`,
      code: FADE(''),
      check: r => {
        if (stopped(r)) return stopped(r);
        const s = r.samples;
        if (!r.halted) return `It never stops. The volume is stuck at ${s[s.length - 1]}: the amount to take away has become 0.`;
        for (let d = 255, i = 0; d >= 8; d -= d >> 3, i++) if (s[i] !== d) return `Value ${i + 1} should be ${d}, and it is ${s[i]}. The loud part of the curve was fine.`;
        for (let i = 1; i < s.length; i++) if (s[i] > s[i - 1]) return `The volume went up again, from ${s[i - 1]} to ${s[i]}: something went below 0 and wrapped.`;
        return s[s.length - 1] === 0 ? true : `It stopped at ${s[s.length - 1]}, and that would be a small click or a hum. Go on to 0.`;
      },
      hints: ['When the eighth is 0, take away 1 instead.', 'SHR sets the Z flag. After the third one: <code>JNZ ok</code>, <code>LOAD C, 1</code>, <code>ok:</code>'],
      solution: FADE('  JNZ ok\n  LOAD C, 1          ; never take away nothing\nok:\n'),
    },
    {
      say: `<p>Before you make something faster, know what it costs. On wren an instruction costs one cycle per byte, and one more if it touches
        memory or the stack. The table under the bench has the numbers. An interrupt costs 3 to get in.</p>
        <pre>tick:
  PUSH A             ; 3
  LOAD A, [phase]    ; 4
  ADD A, 8           ; 3
  STORE A, [phase]   ; 4
  OUT RAW, A         ; 3
  POP A              ; 3
  RETI               ; 2</pre>`,
      quiz: {
        q: 'The timer ticks every 125 cycles. What share of the chip does this handler use?',
        options: ['about 11%: only the four lines in the middle do any work', 'about 18%: the listing adds up to 22', '20%: 22 and the 3 to get in, out of 125'], answer: 2,
        why: 'Yes: 25 of 125. And 11 of those 25 are the price of being an interrupt at all: getting in, saving, putting back, getting out.',
        wrong: { 0: 'The saving and the way back take time too, and they take it every single tick.', 1: 'Nearly. The chip also needs 3 cycles to push the flags and the way back before your first line runs.' },
      },
    },
    {
      say: `<p>Two voices, in tune, a fifth apart. This handler is correct, and the line under the scope says it takes far too
        long: main has hardly any time left.</p>
        <p>You don't need tricks. You need to ask of every line: <b>is this needed?</b></p>
        <ul><li>Which registers does main really use? Only those must be saved.</li>
        <li>Is a value read from memory when it was in a register a moment ago?</li>
        <li>What does the trip to the subroutine cost?</li></ul>`,
      task: `Bring the handler down to <b>90 cycles</b> or fewer (interrupt and RETI included). It must sound the same, and main must keep
        counting on the LEDs.`,
      code: SLOW_MAIN + SLOW_TICK + SLOW_DATA,
      check: r => {
        if (stopped(r)) return stopped(r) + ' (Are there as many POPs as PUSHes?)';
        const v = r.raw && r.raw.v;
        if (!v || v.length < 2000) return 'Hardly any samples came. The handler should write one to RAW each tick.';
        const want = twoVoices(2000);
        for (let i = 0; i < want.length; i++) if (Math.abs(v[i] - want[i]) > 1) return `Sample ${i + 1} was ${v[i]}, and the slow handler sends ${want[i]}. Same phases, same order, same mean?`;
        for (let i = 0; i < r.ledLog.length; i++) if (r.ledLog[i] !== ((i + 1) & 255)) return `Main's counter went wrong at ${i + 1}: the lights show ${r.ledLog[i]}. Main needs that register back as it was.`;
        if (r.ledLog.length < 200) return 'Main has nearly stopped. Its wait loop needs D back as it was.';
        if (r.irq.missed) return `${r.irq.missed} ticks were missed.`;
        return r.irq.isrMax <= 90 ? true : `It is right, and takes ${r.irq.isrMax} cycles. 90 is enough. What is saved and never needed? What is read twice?`;
      },
      hints: ['Main never touches A or B. That is 12 cycles straight away.', 'Put the five lines of <code>mix</code> where the CALL is, and the CALL and RET are gone.',
        'You can add one byte at a time with only A and B: LOAD, STORE and the like leave the carry alone. Keep voice one\'s high byte in C, and then D is free too.'],
      solution: SLOW_MAIN + FAST_TICK + SLOW_DATA,
    },
    {
      say: `<p>What you did has names. Putting the subroutine in place of the call is <b>inlining</b>. Keeping a value in a register is
        <b>register allocation</b>. A C compiler with <code>-Os</code> or <code>-O2</code> does both, all day long.</p>`,
      quiz: {
        q: 'A sound needs a sine for every sample. You have 60 cycles left per sample, and 40 bytes left in memory. Working the sine out takes about 200 cycles. What do you do?',
        options: ['a 256-byte table: one LOAD and it\'s perfect', 'a 32-byte table and a halfway point between entries, as you did with ROR', 'work it out, but only for every fourth sample'], answer: 1,
        why: 'Yes. It fits both limits: a few lookups and one average, and 32 bytes. Memory and time can nearly always be traded for each other, and the job is to find the point where both fit.',
        wrong: { 0: 'The quickest by far, and it doesn\'t fit in 40 bytes. On a chip with a megabyte you would do this at once.', 2: 'Then every fourth sample is 140 cycles over its budget, and that tick is late. A handler is judged by its worst case, never by its average.' },
      },
    },
  ],
  outro: 'You measured, asked of each line whether it was needed, and measured again. That is optimising. The order matters.',
};

export const wrenLessons = [wide, walk, timer, fit];
