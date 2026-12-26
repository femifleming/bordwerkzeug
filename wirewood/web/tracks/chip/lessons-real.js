// chip, the deep chapter, part three: C through real compilers, read as AVR and as Thumb.
// The real bench (deep-bench.js, realasm.js) compiles on this computer; recorded.js holds listings for a computer
// without the compilers. The checks look at what the compiler made, or run the learner's function on many inputs.
import { RECORDED } from './recorded.js';

const failed = r => (r.ok ? null : r.error || 'that did not compile');
const mine = (r, t) => (r.targets[t] ? r.targets[t].fns.filter(f => !f.library && f.name !== 'main') : []);
const some = (r, t, test) => mine(r, t).some(f => f.lines.some(test));

const TYPES = ty => `#include <stdint.h>

${ty} add(${ty} a, ${ty} b) {
  return a + b;
}
`;
const STEPS = ty => `#include <stdint.h>

${ty} next(${ty} phase, ${ty} step) {
  return phase + step;
}
`;
const KNOB = body => `#include <stdint.h>

int knob(int which);     // written in another file

int cutoff(int note, int env) {
${body}}
`;
const MYSTERY = body => `#include <stdint.h>

uint8_t mystery(uint8_t a, uint8_t b) {
${body}}
`;
/** every pair of bytes through the learner's function; the first wrong one is printed */
const ALL_PAIRS = (fn, want) => `#include <stdio.h>
int main(void) {
  for (int a = 0; a < 256; a++) for (int b = 0; b < 256; b++) {
    int want = ${want}, got = ${fn}(a, b);
    if (got != want) { printf("for a = %d and b = %d the chip gives %d, your function gives %d\\n", a, b, want, got); return 0; }
  }
  puts("all 65536 pairs agree");
  return 0;
}
`;
const agreed = r => r.missing ? true : r.trial ? (/^all /.test(r.trial) ? true : 'Not the same yet: ' + r.trial + '.') : r.trialError || failed(r) || 'Run it.';

const READY = v => `#include <avr/io.h>
#include <avr/interrupt.h>

${v}uint8_t ready;
uint8_t sample;

ISR(TIMER1_COMPA_vect) {   // the timer's handler
  ready = 1;
}

void next(void) {
  while (!ready) { }       // wait for the timer
  ready = 0;
  sample += 8;
}
`;
const ISR_SLOW = `#include <avr/io.h>
#include <avr/interrupt.h>

volatile uint8_t phase, blinks;

__attribute__((noinline))  // keep this a real call
void blink(void) {
  if (phase == 0) blinks++;
}

ISR(TIMER1_COMPA_vect) {
  phase += 8;
  OCR2A = phase;           // the sound goes out here
  blink();
}
`;
const ISR_FAST = `#include <avr/io.h>
#include <avr/interrupt.h>

volatile uint8_t phase, blinks, tick;

void blink(void) {         // main calls this when tick is 1
  if (phase == 0) blinks++;
}

ISR(TIMER1_COMPA_vect) {
  uint8_t p = phase + 8;
  phase = p;
  OCR2A = p;               // the sound goes out here
  tick = 1;
}
`;

const real = {
  id: 'real', title: 'reading real chips', minutes: 45, bench: 'real', lang: 'c',
  blurb: 'your C through two real compilers, and what they made of it',
  steps: [
    {
      say: `<p>You know C, and now you know what is under it. Here they meet. Press run and your function is compiled for an
        <b>ATmega328P</b>, the 8-bit AVR chip of an Arduino Uno. The listing is what the chip will execute.</p>
        <p>AVR is wren's big sibling. It has 32 registers of one byte, <b>r0 to r31</b>. The compiler puts the first parameter in
        r24, the second in r22, and the answer in r24. So <code>add r24, r22</code> is the whole sum, and
        <code>ret</code> goes back.</p>
        <p>A <code>uint8_t</code> is one byte. Two bytes need two registers and a carry, and you built that by hand not long ago.</p>`,
      task: `Change the C, not the listing: make the compiler write <code>adc</code>.`,
      code: TYPES('uint8_t'), targets: ['avr'],
      check: r => {
        if (failed(r)) return failed(r);
        return some(r, 'avr', l => l.base === 'adc') ? true : `Still no adc: ${r.output}. How wide must the numbers be before one add isn't enough?`;
      },
      hints: ['Give a, b and the answer a type of 16 bits.', '<code>uint16_t add(uint16_t a, uint16_t b)</code>. Now a lives in r25:r24 and b in r23:r22.'],
      solution: TYPES('uint16_t'), recorded: RECORDED['real-1'],
    },
    {
      say: `<p>The same C, two chips. The second is a <b>Cortex-M4F</b>, the kind of ARM chip that is in the SP-1, with
        registers of <b>32 bits</b>. Parameters arrive in r0, r1, r2, r3 and the answer leaves in r0. <code>bx lr</code> is the
        return: ARM keeps the way back in a register called <b>lr</b>, not on the stack.</p>
        <p>The instructions are <b>Thumb</b>: most are 2 bytes long, some 4. An <code>s</code> at the end, as in
        <code>adds</code>, means "and set the flags". A <code>.n</code> or <code>.w</code> is only the size, narrow or wide.</p>
        <p>Look at the extra line, <code>uxtb</code>. You promised C a byte. The register has 32 bits, so the compiler must cut the
        answer back to 8.</p>`,
      task: `Get rid of the <code>uxtb</code> on the ARM: choose types that suit its registers. Then look what that does to the
        AVR.`,
      code: STEPS('uint8_t'), targets: ['m4', 'avr'],
      check: r => {
        if (failed(r)) return failed(r);
        const f = mine(r, 'm4')[0];
        if (!f) return 'I can\'t find your function in the ARM listing.';
        if (!f.lines.some(l => l.base === 'add')) return 'It should still add two numbers.';
        const cut = f.lines.find(l => /^(uxt|sxt|ubfx|and)/.test(l.base));
        return cut ? `The ARM listing still has ${cut.op}: it cuts the answer back to ${/h$/.test(cut.base) ? 16 : 8} bits.` : true;
      },
      hints: ['Which width fills an ARM register exactly?', '<code>uint32_t</code> or <code>int</code> will do, for both parameters and the answer.'],
      solution: STEPS('uint32_t'), recorded: RECORDED['real-2'],
    },
    {
      say: `<p>So a small type isn't always the cheap one. In an array it saves memory. In a register it can cost instructions.</p>
        <p>C has a type for "at least 8 bits, and whatever is quick here": <code>uint_fast8_t</code>. With these two compilers it is 8 bits on
        the AVR and 32 on the ARM.</p>`,
      quiz: {
        q: 'An oscillator says uint8_t phase; phase += step; and then reads table[phase], with a table of 256. Someone changes the type to uint_fast8_t, "because it is faster". What happens?',
        options: ['nothing you can hear: the type still holds 0 to 255', 'on the AVR it still works; on the ARM phase goes on past 255 and reads whatever lies behind the table', 'the compiler gives an error, since the table has only 256 entries'], answer: 1,
        why: 'Yes. The wrap at 256 was part of the sound, and it came from the type. If you count on a wrap, say so: uint8_t, or & 255. The fast types are for counters that stay in range.',
        wrong: { 0: '"At least 8 bits" is all that is promised. Here it is 32 on the ARM, so what comes after 255?', 2: 'C doesn\'t check that an index is inside the array. That is why this bug gets as far as the speaker.' },
      },
    },
    {
      say: `<p>Remember the agreement between <code>peak</code> and its caller? Real chips have one too. On ARM it is called the
        <b>AAPCS</b>, the procedure call standard, and any compiler's code can call any other's because of it:</p>
        <ul><li><b>r0 to r3</b> (and r12): parameters and scratch. A function you call may wreck them.</li>
        <li><b>r4 to r11</b>: callee-saved. If you use one, push it first and pop it after.</li></ul>
        <p>So a value that has to live through a call can't stay in r0 to r3.</p>`,
      task: `Make <code>cutoff</code> give back <code>note × knob(0) + env</code>. Before you run it, guess: how many of r4 to r11 will be
        pushed?`,
      code: KNOB('  return note + env;\n'), targets: ['m4'],
      check: r => {
        if (failed(r)) return failed(r);
        const f = r.fn('cutoff', 'm4');
        if (!f) return 'I can\'t find cutoff in the listing.';
        if (!f.lines.some(l => l.base === 'bl')) return f.lines.some(l => l.base === 'b' && /knob/.test(l.args + l.note)) ? 'It jumps to knob and never comes back: use the answer in a sum.' : 'There is no bl in the listing, so knob isn\'t called yet.';
        const saved = f.lines.filter(l => /^(push|stmdb)$/.test(l.base)).flatMap(l => l.args.match(/\br(?:[4-9]|1[01])\b/g) || []);
        if (saved.length < 2) return `Only ${saved.join(', ') || 'none of r4 to r11'} is saved, so only that much lives through the call. Both note and env are needed after knob comes back.`;
        return f.lines.some(l => /^(mul|mla)$/.test(l.base)) ? true : 'Two values live through the call now. The product is still missing.';
      },
      hints: ['<code>int k = knob(0);</code> and then use note and env.', 'In the listing: push, two moves to a safe place, <code>bl</code>, and one <code>mla</code>, which multiplies and adds in one go. If r3 is pushed too, it is only padding: the stack has to stay a multiple of 8 bytes at a call.'],
      solution: KNOB('  int k = knob(0);\n  return note * k + env;\n'), recorded: RECORDED['real-4'],
    },
    {
      say: `<p>Now the other way round: a listing without its source. It comes from a mixer on an AVR. <b>a</b> is in r24 and
        <b>b</b> in r22.</p>
        <pre>86 mov   r25, r24
88 add   r24, r22
8a cp    r24, r25
8c brcc  90
8e ldi   r24, 0xFF
90 ret</pre>
        <p>Take it one line at a time and write down what is in each register. <code>cp</code> is wren's CMP.
        <code>brcc</code> jumps if the carry is clear, so if the first was <b>not</b> smaller than the second. Try it with 10 + 20, and
        then with 200 + 100.</p>`,
      task: `Write a C function that gives the same answers. It needn't make the same listing. I'll try all 65,536 pairs.`,
      code: MYSTERY('  return a;\n'), targets: ['avr'], trial: ALL_PAIRS('mystery', 'a + b > 255 ? 255 : a + b'),
      check: agreed,
      hints: ['200 + 100 leaves 44 in r24, and 44 is smaller than 200. When can a sum be smaller than one of its parts?', 'It adds, and if the sum wrapped it gives 255 instead. That is clipping, or <b>saturating</b>: how a mixer should overflow.',
        '<code>int s = a + b;</code> and <code>return s > 255 ? 255 : s;</code>'],
      solution: MYSTERY('  uint8_t s = a + b;\n  return s < a ? 255 : s;\n'), recorded: RECORDED['real-5'],
    },
    {
      say: `<p>A classic. The timer's handler sets <code>ready</code>, and <code>next</code> waits for it. Compiled without
        optimising it works. With <code>-Os</code> the instrument hangs, silent, for ever.</p>
        <p>The C looks innocent, so read the listing. In <code>next</code>, find the line that loads <code>ready</code>
        (<code>lds</code>). Then find the jump that goes round and round, and see where it lands. (<code>r1</code> always holds
        0 in this compiler's code.)</p>`,
      task: `Repair it so that the loop really looks at <code>ready</code> each time round.`,
      code: READY(''), targets: ['avr'],
      check: r => {
        if (failed(r)) return failed(r);
        const f = r.fn('next', 'avr');
        if (!f) return 'I can\'t find next in the listing. It should still be a function of its own.';
        if (!r.targets.avr.fns.some(g => /^__vector_/.test(g.name))) return 'The timer\'s handler has gone.';
        const at = l => parseInt(l.addr, 16);
        const loads = f.lines.filter(l => l.base === 'lds' && /^ready/.test(l.note));
        if (!loads.length) return 'next never loads ready at all now.';
        const back = f.lines.filter(l => /^(br\w+|rjmp|jmp)$/.test(l.base) && parseInt(l.args, 16) <= at(l));
        if (!back.length) return 'There is no loop in next any more: it doesn\'t wait.';
        const good = back.some(b => loads.some(l => at(l) >= parseInt(b.args, 16) && at(l) <= at(b)));
        if (good) return true;
        const b = back[0];
        return `The load is at ${loads[0].addr}. The jump at ${b.addr} goes back to ${b.args}${b.args === b.addr ? ', which is itself' : ''}, so ready is never loaded again.`;
      },
      hints: ['The compiler sees that nothing inside the loop changes <code>ready</code>, so one look is enough, it thinks. It doesn\'t know about the timer.', 'C has a word for "this can change behind your back": <code>volatile</code>.'],
      solution: READY('volatile '), recorded: RECORDED['real-6'],
    },
    {
      say: `<p>The last one is about time. An AVR handler saves by hand whatever it uses; you did that with PUSH A. This one calls a
        function. The compiler assumes that the function may use every scratch register, so it saves them <b>all</b>: count the pushes. At 2
        cycles for each push and each pop that is most of the time spent.</p>
        <p><code>OCR2A</code> is a timer's compare register: its duty cycle is the sound. <code>volatile</code> has a price as well, since every
        mention is another load or store.</p>`,
      task: `Bring the handler down to <b>20 instructions</b> or fewer. It must still move <code>phase</code> on, send it to
        <code>OCR2A</code>, and leave a sign in some other variable so the lamp can be dealt with. Let main do the
        blinking.`,
      code: ISR_SLOW, targets: ['avr'],
      check: r => {
        if (failed(r)) return failed(r);
        const f = r.targets.avr.fns.find(g => /^__vector_/.test(g.name));
        if (!f) return 'I can\'t find the interrupt routine: ISR(TIMER1_COMPA_vect) { ... }';
        const n = f.lines.length, p = f.lines.filter(l => l.base === 'push').length;
        if (n > 20) return `The handler is ${n} instructions, ${p} of them push. ${f.lines.some(l => /call$/.test(l.base)) ? 'As long as it calls a function, it has to save everything that function might use.' : 'What can you leave for main?'}`;
        const st = f.lines.filter(l => l.base === 'sts').map(l => l.note);
        if (!st.includes('OCR2A')) return 'It is short enough, but nothing goes to OCR2A any more: no sound.';
        if (!st.some(n => /^phase/.test(n))) return 'It is short enough, but phase isn\'t stored any more, so the wave stands still.';
        return st.some(n => n && n !== 'OCR2A' && !/^phase/.test(n)) ? true : 'Short enough. But nothing tells the rest of the program that a tick went by: set a flag, or count.';
      },
      hints: ['Take the call out, and set <code>tick = 1</code> instead. Main looks at tick and calls blink.', 'Do the sum in an ordinary local variable, then store it twice.'],
      solution: ISR_FAST, recorded: RECORDED['real-7'],
    },
  ],
  outro: 'You can read a compiler\'s output now. When a program for a chip is too big, too slow or plainly strange, this is where the answer is written down.',
};

export const realLessons = [real];

/** a puzzle: a Thumb listing with no source */
const RAMP = body => `#include <stdint.h>

int mystery(int a, int b, int t) {
${body}}
`;
export const listingPuzzle = {
  id: 'chip-listing', title: 'no source', bench: 'real', lang: 'c',
  say: `<p>These four instructions were found in a synth, on a Cortex-M4. <b>a</b> comes in r0, <b>b</b> in r1 and
    <b>t</b> in r2. What do they do, and where have you written this yourself?</p>
    <pre>subs   r1, r1, r0
muls   r2, r1
add.w  r0, r0, r2, asr #8
bx     lr</pre>
    <p><code>asr #8</code> shifts the last register 8 places to the right before the add. For a number that isn't negative that is
    ÷ 256.</p>`,
  task: `Write it in C, so it gives the same answers. t runs from 0 to 256.`,
  code: RAMP('  return a;\n'), targets: ['m4'],
  trial: `#include <stdio.h>
int main(void) {
  for (int a = -300; a <= 300; a += 75) for (int b = -300; b <= 300; b += 50) for (int t = 0; t <= 256; t++) {
    int want = a + (((b - a) * t) >> 8), got = mystery(a, b, t);
    if (got != want) { printf("for a = %d, b = %d, t = %d the chip gives %d, your function gives %d\\n", a, b, t, want, got); return 0; }
  }
  puts("all of them agree");
  return 0;
}
`,
  check: agreed,
  hints: ['Line by line: r1 = b − a. r2 = t × (b − a). r0 = a + r2 ÷ 256.', 'At t = 0 it gives a, at t = 256 it gives b, and in between it gives something in between. It is an interpolation, or a crossfade.',
    'Use <code>>> 8</code> and not <code>/ 256</code>: for negative numbers the shift rounds down and the division rounds towards 0.'],
  solution: RAMP('  return a + ((b - a) * t >> 8);\n'),
};
