// iron: C, the language of firmware, from printf to a Sleepcousonique place and your own SP-1.
// Every program is compiled by clang on the Mac (cbench.js). Sound programs come back as WAV
// files: the checks listen to them with clang.js (pitch, loudness, how strong a frequency is).
import { makeCBench, runC } from './cbench.js';
import { lines, numbers, near, measure, goertzel, parseWav } from './clang.js';
import { dreamBench } from './dream.js';
import { boardBench } from '../circuit/benches.js';
import { labBench } from './labbench.js';
import { deepLessons1 } from './lessons-deep.js';
import { deepLessons2 } from './lessons-deep2.js';

const C = String.raw;          // C code keeps its backslashes (\n) exactly as written
const has = (r, x) => (r.stdout || '').includes(x);
const ran = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.ok ? null : (r.error || 'It didn\'t run to the end.'));
const nums = r => numbers(r.stdout);
const hasNum = (r, x, tol = 0.006) => nums(r).some(v => near(v, x, tol));
const sound = r => r.samples ? null : (ran(r) || 'No sound came back: is there a float sound(long n), or render?');
const seg = (r, a, b) => measure(r.samples, r.sr, a * r.sr, b * r.sr);
const tone = (r, f, a = 0, b = 1) => goertzel(r.samples, r.sr, f, Math.floor(a * r.sr), Math.floor(b * r.sr));

const HELLO = C`#include <stdio.h>

int main(void)
{
    printf("hello, SP-1\n");
    return 0;
}
`;

const HARNESS_TOP = C`#define USE_RENDER
#include "wirewood.h"

/* ---- a tiny copy of Sleepcousonique's world ---- */
#define B 32                               /* samples in a block */
#define LOOP for (int i = 0; i < B; i++)

typedef struct node {
    float nature;                          /* the number after the place: "tremolo 4" */
    float s[8];                            /* its state, kept from block to block */
    float *out[2];                         /* its outlet blocks, to fill */
} node;
`;
const HARNESS_BOTTOM = C`
/* ---- the engine: a sine into your place, in blocks of 32 ---- */
static float outlet[B];
static node mine = { 4, { 0 }, { outlet, 0 } };

void render(float *out, long frames)
{
    static float osc;
    float src[B];
    const float *in[1] = { src };
    for (long at = 0; at < frames; at += B) {
        LOOP { src[i] = 0.4f * sinf(2 * PI * osc); osc += 220.0f / SR; osc -= floorf(osc); }
        run_mine(&mine, in);
        LOOP out[at + i] = mine.out[0][i];
    }
}
`;
const PLACE_START = HARNESS_TOP + C`
/* ---- your place: tremolo. in[0] is the sound coming in ---- */
static void run_mine(node *n, const float *const in[])
{
    float ph = n->s[0];                    /* the wobble's phase, from last block */
    LOOP {
        n->out[0][i] = in[0][i];
    }
    n->s[0] = ph;
}
` + HARNESS_BOTTOM;
const PLACE_DONE = HARNESS_TOP + C`
/* ---- your place: tremolo. in[0] is the sound coming in ---- */
static void run_mine(node *n, const float *const in[])
{
    float ph = n->s[0];                    /* the wobble's phase, from last block */
    LOOP {
        float g = 0.5f + 0.5f * sinf(2 * PI * ph);
        n->out[0][i] = in[0][i] * g;
        ph += n->nature / SR;
        ph -= floorf(ph);
    }
    n->s[0] = ph;
}
` + HARNESS_BOTTOM;

const VOICE_TOP = C`#define USE_RENDER
#include "wirewood.h"

struct voice {
    float phase;                           /* where in the wave, 0 to 1 */
    float freq;                            /* Hz */
    float amp;                             /* how loud */
};

float voice_next(struct voice *v)
{
    float out = v->amp * sinf(2 * PI * v->phase);
    v->phase += v->freq / SR;
    if (v->phase >= 1) v->phase -= 1;
    return out;
}
`;

const BLOCK_BROKEN = C`#define USE_RENDER
#include "wirewood.h"

void render(float *out, long frames)
{
    float phase = 0;
    for (long i = 0; i < frames; i++) {
        out[i] = 0.3f * sinf(2 * PI * phase);
        phase += 220.0f / SR;
        if (phase >= 1) phase -= 1;
    }
}
`;

const DREAM = `; my first dream, sent from wirewood
the voice is sine 3
the wobble is sine 0.05
the hall is delay 6

wobble -40> voice.pitch
fader1 -> hall.feedback
voice -> hall -> out leds
`;

export default {
  id: 'iron', name: 'iron', tagline: 'C, the language of firmware: the SP-1', glyph: 'C', color: '#a7b0b8', ink: '#121619', order: 10, hp: 10,
  lang: 'c',
  css: 'tracks/iron/style.css',
  about: `<p>C is the language under almost everything that makes sound: the SP-1's firmware, the Teletype,
    the Disting, every VST's insides. It is small and blunt and close to the chip: you say exactly how big each
    number is, and it runs as fast as the hardware can go.</p>
    <p>Every program here is compiled by <b>clang</b> on your Mac, the same kind of compiler that builds the
    SP-1's firmware. You'll go from printing a line to rendering sound in blocks of 96, write a
    Sleepcousonique place, and end by sending a dream to your own SP-1.</p>`,
  languages: {
    dream: { rules: [[/;.*/, 'c'], [/^\d{4}-\d\d-\d\d$/, 'm'], [/-[\d.]*>|=>|>\||~[\d.]*>|\?>/, 'k'], [/\b(?:the|is|are)\b/, 'k'],
      [/\b\w+\.\w+\b/, 'v'], [/-?\b\d+(?:\.\d+)?\b/, 'n'], [/\b(?:out|leds|fader[1-4]|button[1-4]|rocker|play|dots)\b/, 'f']],
      comment: ';', pairs: '', balance: false, word: /[\w.]/,
      words: ['the', 'is', 'out', 'leds', 'fader1', 'fader2', 'fader3', 'fader4', 'sine', 'crossfm', 'delay', 'lowpass', 'folder', 'lpg', 'slope', 'seq', 'bell', 'rain', 'vca', 'pitch', 'feedback'] },
  },
  benches: { c: makeCBench({ lang: 'c', color: '#c9d1d8' }), pins: boardBench, sp1: dreamBench, lab: labBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'hello', title: 'hello, C', minutes: 10, bench: 'c',
      blurb: 'a whole C program, printf, and why firmware is written in C',
      steps: [
        {
          say: `<p>Here is a whole C program:</p><pre>#include &lt;stdio.h&gt;\n\nint main(void)\n{\n    printf("hello, SP-1\\n");\n    return 0;\n}</pre>
            <ul><li><code>#include &lt;stdio.h&gt;</code> brings in the standard input/output tools, a bit like a
            <code>&lt;link&gt;</code> bringing in a stylesheet.</li>
            <li><code>main</code> is where every C program starts. <code>{</code> and <code>}</code> wrap its body, like an opening and a closing tag.</li>
            <li><code>printf</code> prints. <code>\\n</code> is a new line.</li>
            <li>Every instruction ends with <code>;</code>.</li>
            <li><code>return 0</code> tells whoever started the program "all went well".</li></ul>`,
          task: `Press <b>▶ run</b>. clang compiles it to machine code, then runs it.`,
          code: HELLO,
          check: r => ran(r) || (has(r, 'hello') ? true : 'It should print hello.'),
          solution: HELLO,
        },
        {
          say: `<p>Why C, when JavaScript exists? Because a JavaScript engine is a big program that has to be running
            first. C is turned into the chip's own instructions ahead of time: nothing in between. On the SP-1 that
            matters: at 48000 samples a second, its 64 MHz chip has 1333 clock ticks for each sample.</p>`,
          task: `Make it print two lines: your name, then <code>I am learning C</code>.`,
          code: HELLO,
          check: r => ran(r) || (lines(r.stdout).length >= 2 && /learning C/i.test(r.stdout) ? true : 'Two printf lines, each ending in \\n; the second says I am learning C.'),
          hints: ['Copy the printf line, and change the words inside the quotes.'],
          solution: C`#include <stdio.h>

int main(void)
{
    printf("Femi\n");
    printf("I am learning C\n");
    return 0;
}
`,
        },
        {
          say: `<p>printf can fill numbers into the text. Where you write <code>%d</code> (a whole number) or
            <code>%f</code> (a number with a point), it puts the next value after the comma:</p>
            <pre>printf("%d samples a second\\n", 48000);\nprintf("%d ticks for each\\n", 64000000 / 48000);</pre>
            <p><code>/</code> divides, <code>*</code> multiplies.</p>`,
          task: `Print the SP-1's sample rate (48000) and how many ticks it has per sample (64000000 / 48000).`,
          code: C`#include <stdio.h>

int main(void)
{
    printf("%d samples a second\n", 48000);
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, 48000, 0) && hasNum(r, 1333, 0) ? true : 'Print both: 48000, and 64000000 / 48000 (which is 1333).'),
          solution: C`#include <stdio.h>

int main(void)
{
    printf("%d samples a second\n", 48000);
    printf("%d ticks for each\n", 64000000 / 48000);
    return 0;
}
`,
        },
        {
          quiz: { q: 'You forgot the <code>;</code> at the end of a printf line. What happens?',
            options: ['it prints anyway', 'clang refuses to compile it, and says which line', 'the SP-1 crashes'], answer: 1,
            why: 'Yes: nothing runs until the whole program is correct C. Try it: delete one and press run. The red line shows where.' },
        },
      ],
      outro: `#include, main, printf, return. Every C program you will ever read starts like this one.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'types', title: 'numbers have sizes', minutes: 12, bench: 'c',
      blurb: 'int, float, 16-bit samples, and what overflow sounds like',
      steps: [
        {
          say: `<p>In C every variable has a <b>type</b>, written before its name: what kind of number, and how much
            room it takes.</p><pre>int rate = 48000;        // a whole number\nfloat freq = 440.0f;     // a number with a point</pre>
            <p>The <code>f</code> on <code>440.0f</code> says "a float". <code>//</code> starts a comment, as in JavaScript.</p>`,
          task: `Make <code>float bpm = 120.0f;</code> and print how many seconds one beat lasts (60 divided by bpm) with <code>%f</code>.`,
          code: C`#include <stdio.h>

int main(void)
{
    int rate = 48000;
    printf("%d\n", rate);
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, 0.5, 0.001) ? true : 'Print 60 / bpm: it should be 0.5.'),
          hints: ['printf("%f\\n", 60 / bpm);'],
          solution: C`#include <stdio.h>

int main(void)
{
    int rate = 48000;
    float bpm = 120.0f;
    printf("%d\n", rate);
    printf("%f\n", 60 / bpm);
    return 0;
}
`,
        },
        {
          say: `<p>A trap: when both sides are whole numbers, <code>/</code> throws the remainder away.
            <code>7 / 2</code> is <code>3</code>. Make one side a float and you get <code>3.5</code>.</p>`,
          task: `Print <code>7 / 2</code> with %d and <code>7.0f / 2</code> with %f, and see the difference.`,
          code: C`#include <stdio.h>

int main(void)
{
    printf("%d\n", 7 / 2);
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, 3, 0) && hasNum(r, 3.5, 0.001) ? true : 'Two lines: 3, then 3.5.'),
          solution: C`#include <stdio.h>

int main(void)
{
    printf("%d\n", 7 / 2);
    printf("%f\n", 7.0f / 2);
    return 0;
}
`,
        },
        {
          say: `<p>Sound inside the SP-1 is floats from -1 to 1. On its way to the speaker it becomes a
            <b>16-bit</b> whole number, an <code>int16_t</code>, from -32768 to 32767. Sleepcousonique does it in
            a little function:</p><pre>static inline int16_t to16(float x)\n{\n    x = scq_clamp(x, -1.f, 1.f) * 32767.f;\n    return (int16_t)x;\n}</pre>
            <p><code>(int16_t)x</code> is a <b>cast</b>: "make this an int16_t", dropping anything after the point.
            <code>int16_t</code> comes from <code>&lt;stdint.h&gt;</code>.</p>`,
          task: `Turn the sample 0.5 into 16 bits and print it.`,
          code: C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    float x = 0.5f;
    int16_t s = 0;
    printf("%d\n", s);
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, 16383, 0) ? true : 'Set s to (int16_t)(x * 32767): it should print 16383.'),
          solution: C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    float x = 0.5f;
    int16_t s = (int16_t)(x * 32767);
    printf("%d\n", s);
    return 0;
}
`,
        },
        {
          say: `<p>Now what happens when a number runs out of room: <b>overflow</b>. A 16-bit number past 32767
            wraps round to the bottom, like a car's mileage counter. In sound, that's the loudest positive sample
            turning into the loudest negative one: a nasty click. That's why audio code clamps before it converts.</p>`,
          task: `Run it: add 1 to the biggest int16_t and see where it lands.`,
          code: C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    int16_t s = 32767;
    s = s + 1;
    printf("%d\n", s);
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, -32768, 0) ? true : 'Keep the program as it is and run it.'),
          solution: C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    int16_t s = 32767;
    s = s + 1;
    printf("%d\n", s);
    return 0;
}
`,
        },
        {
          quiz: { q: 'Why does the SP-1\'s engine work in floats, and only make 16-bit numbers at the very end?',
            options: ['floats are smaller', 'floats have room above 1 and tiny steps below it: mixing and filtering can\'t overflow or lose detail on the way', 'the speaker wants floats'], answer: 1,
            why: 'Yes. Mix four voices and you may briefly reach 3.2: in floats that\'s fine, and a clamp fixes it at the end. In 16 bits it would already have wrapped.' },
        },
      ],
      outro: `int, float, int16_t, a cast, and overflow. Most bugs in audio code live right here.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'loops', title: 'for, if and while', minutes: 12, bench: 'c',
      blurb: 'a step sequencer printed in the console',
      steps: [
        {
          say: `<p>A <b>for</b> loop repeats its body, counting:</p><pre>for (int i = 0; i &lt; 8; i++) {\n    printf("step %d\\n", i);\n}</pre>
            <p>Three parts: where to start (<code>int i = 0</code>), when to keep going (<code>i &lt; 8</code>), and
            what to do after each round (<code>i++</code> adds one). It counts 0 to 7: eight steps.</p>`,
          task: `Run the eight steps, then change it to sixteen.`,
          code: C`#include <stdio.h>

int main(void)
{
    for (int i = 0; i < 8; i++) {
        printf("step %d\n", i);
    }
    return 0;
}
`,
          check: r => ran(r) || (lines(r.stdout).length === 16 ? true : `It printed ${lines(r.stdout).length} lines: make the loop go to 16.`),
          solution: C`#include <stdio.h>

int main(void)
{
    for (int i = 0; i < 16; i++) {
        printf("step %d\n", i);
    }
    return 0;
}
`,
        },
        {
          say: `<p><b>if</b> runs a block only when its test is true. <code>%</code> gives the remainder of a division,
            so <code>i % 4 == 0</code> is true on steps 0, 4, 8, 12: the downbeats. <code>==</code> asks "equal?"
            (one <code>=</code> would set it).</p><pre>if (i % 4 == 0) {\n    printf("step %d  ACCENT\\n", i);\n} else {\n    printf("step %d\\n", i);\n}</pre>`,
          task: `Print the 16 steps, with ACCENT after every fourth (0, 4, 8, 12).`,
          keep: true,
          check: r => {
            const l = lines(r.stdout), acc = l.filter(x => /ACCENT/.test(x));
            return ran(r) || (l.length === 16 && acc.length === 4 && /\b0\b/.test(acc[0]) && /\b12\b/.test(acc[3]) ? true : `${acc.length} accents in ${l.length} lines: four accents, on 0, 4, 8 and 12.`);
          },
          solution: C`#include <stdio.h>

int main(void)
{
    for (int i = 0; i < 16; i++) {
        if (i % 4 == 0) {
            printf("step %d  ACCENT\n", i);
        } else {
            printf("step %d\n", i);
        }
    }
    return 0;
}
`,
        },
        {
          say: `<p><b>while</b> repeats for as long as its test stays true. A sound fading out, halving each time:
            how many halvings until it's quieter than 0.01?</p>`,
          task: `Finish the loop: halve <code>level</code> and add one to <code>count</code> each time round.`,
          code: C`#include <stdio.h>

int main(void)
{
    float level = 1.0f;
    int count = 0;
    while (level > 0.01f) {
        // halve level, count one more
    }
    printf("%d halvings\n", count);
    return 0;
}
`,
          check: r => r.error && /10 seconds/.test(r.error) ? 'It never stopped: level has to change inside the loop, or the test stays true for ever.' : ran(r) || (hasNum(r, 7, 0) ? true : 'It should print 7.'),
          hints: ['level = level * 0.5f;', 'count++;'],
          solution: C`#include <stdio.h>

int main(void)
{
    float level = 1.0f;
    int count = 0;
    while (level > 0.01f) {
        level = level * 0.5f;
        count++;
    }
    printf("%d halvings\n", count);
    return 0;
}
`,
        },
        {
          quiz: { q: 'What does <code>if (step = 4)</code> do (one equals sign)?',
            options: ['checks whether step is 4', 'sets step to 4, and is always true', 'nothing'], answer: 1,
            why: 'Right: = sets, == compares. clang warns you about this one, because everyone does it.' },
        },
      ],
      outro: `Loops and decisions: a sequencer is mostly these two.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'functions', title: 'functions and arrays', minutes: 14, bench: 'c',
      blurb: 'note numbers to hertz, a clip, a row of notes, a wavetable',
      steps: [
        {
          say: `<p>A function in C says the type it gives back, its name, and the type of each thing it takes:</p>
            <pre>float note_to_hz(int note)\n{\n    return 440.0f * powf(2.0f, (note - 69) / 12.0f);\n}</pre>
            <p><code>powf(a, b)</code> is a to the power b (from <code>&lt;math.h&gt;</code>). MIDI note 69 is A, 440 Hz;
            each note up multiplies by the twelfth root of 2.</p>`,
          task: `Finish <code>note_to_hz</code> so it prints 440.00 for note 69 and 261.63 for note 60.`,
          code: C`#include <stdio.h>
#include <math.h>

float note_to_hz(int note)
{
    return 0;
}

int main(void)
{
    printf("%.2f\n", note_to_hz(69));
    printf("%.2f\n", note_to_hz(60));
    return 0;
}
`,
          check: r => ran(r) || (hasNum(r, 440) && hasNum(r, 261.63, 0.011) ? true : 'Note 69 should print 440.00, note 60 261.63.'),
          hints: ['%.2f means "a float with two digits after the point".', 'return 440.0f * powf(2.0f, (note - 69) / 12.0f);'],
          solution: C`#include <stdio.h>
#include <math.h>

float note_to_hz(int note)
{
    return 440.0f * powf(2.0f, (note - 69) / 12.0f);
}

int main(void)
{
    printf("%.2f\n", note_to_hz(69));
    printf("%.2f\n", note_to_hz(60));
    return 0;
}
`,
        },
        {
          say: `<p>A function to keep a sample inside -1..1: if it's too big, give back the limit.
            <code>return</code> leaves the function at once, so the rest is skipped.</p>`,
          task: `Write <code>clip</code>: above 1 gives 1, below -1 gives -1, anything else stays.`,
          code: C`#include <stdio.h>

float clip(float x)
{
    return x;
}

int main(void)
{
    printf("%.2f %.2f %.2f\n", clip(1.5f), clip(-3.0f), clip(0.25f));
    return 0;
}
`,
          check: r => { const n = nums(r); return ran(r) || (n.length >= 3 && near(n[0], 1, 1e-3) && near(n[1], -1, 1e-3) && near(n[2], 0.25, 1e-3) ? true : 'It should print 1.00 -1.00 0.25.'); },
          hints: ['if (x > 1) return 1;'],
          solution: C`#include <stdio.h>

float clip(float x)
{
    if (x > 1) return 1;
    if (x < -1) return -1;
    return x;
}

int main(void)
{
    printf("%.2f %.2f %.2f\n", clip(1.5f), clip(-3.0f), clip(0.25f));
    return 0;
}
`,
        },
        {
          say: `<p>An <b>array</b> is a row of values of one type: <code>int steps[8] = { ... };</code>. You reach each
            one by its <b>index</b>, counting from 0: <code>steps[0]</code> is the first, <code>steps[7]</code> the last.
            C does not stop you reading <code>steps[8]</code>: you'd get whatever happens to be next in memory. On a chip, that's a classic crash.</p>`,
          task: `Print the frequency of every note in the row (eight lines).`,
          code: C`#include <stdio.h>
#include <math.h>

float note_to_hz(int note)
{
    return 440.0f * powf(2.0f, (note - 69) / 12.0f);
}

int main(void)
{
    int steps[8] = { 60, 63, 67, 70, 72, 70, 67, 63 };
    printf("%.2f\n", note_to_hz(steps[0]));
    return 0;
}
`,
          check: r => { const n = nums(r); return ran(r) || (n.length === 8 && near(n[0], 261.63, 0.011) && near(n[4], 523.25, 0.011) ? true : `${n.length} numbers: loop i from 0 to 7 and print note_to_hz(steps[i]).`); },
          hints: ['for (int i = 0; i < 8; i++) { ... steps[i] ... }'],
          solution: C`#include <stdio.h>
#include <math.h>

float note_to_hz(int note)
{
    return 440.0f * powf(2.0f, (note - 69) / 12.0f);
}

int main(void)
{
    int steps[8] = { 60, 63, 67, 70, 72, 70, 67, 63 };
    for (int i = 0; i < 8; i++) {
        printf("%.2f\n", note_to_hz(steps[i]));
    }
    return 0;
}
`,
        },
        {
          say: `<p>A <b>wavetable</b> is an array holding one cycle of a wave. Instead of working out
            <code>sinf</code> every sample, a synth just reads the table. <code>"wirewood.h"</code> brings in
            stdio, math and <code>PI</code>.</p>`,
          task: `Fill the 64-slot table with one sine cycle: <code>table[i] = sinf(2 * PI * i / 64)</code>.`,
          code: C`#include "wirewood.h"

int main(void)
{
    float table[64];
    for (int i = 0; i < 64; i++) {
        table[i] = 0;
    }
    printf("%.2f %.2f %.2f %.2f\n", table[0], table[16], table[32], table[48]);
    return 0;
}
`,
          check: r => { const n = nums(r); return ran(r) || (n.length >= 4 && near(n[0], 0, 0.01) && near(n[1], 1, 0.01) && near(n[2], 0, 0.01) && near(n[3], -1, 0.01) ? true : 'A quarter of the way round (16) is the top, 1; three quarters (48) the bottom, -1.'); },
          solution: C`#include "wirewood.h"

int main(void)
{
    float table[64];
    for (int i = 0; i < 64; i++) {
        table[i] = sinf(2 * PI * i / 64);
    }
    printf("%.2f %.2f %.2f %.2f\n", table[0], table[16], table[32], table[48]);
    return 0;
}
`,
        },
      ],
      outro: `Functions name your ideas; arrays hold the music. Next: making the sound itself.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'sound', title: 'making sound', minutes: 14, bench: 'c',
      blurb: 'float sound(long n): one sample at a time, played and drawn',
      steps: [
        {
          say: `<p>Write one function, and Wirewood plays what it makes:</p><pre>float sound(long n)</pre>
            <p>It's asked for sample <code>n</code> (0, 1, 2… 48000 of them each second, <code>SR</code>) and gives back a
            number from -1 to 1: where the speaker should be at that moment. <code>long</code> is a whole number with room for very large values.</p>
            <p>A sine at 220 Hz goes round 220 times a second: at sample n it's <code>220 * n / SR</code> turns round.</p>`,
          task: `Run it. The bench draws and plays it. Then make it 330 Hz.`,
          code: C`#include "wirewood.h"

float sound(long n)
{
    return 0.3f * sinf(2 * PI * 220 * n / SR);
}
`,
          check: r => sound(r) || (near(r.sound.hz, 330, 4) ? true : `That's about ${Math.round(r.sound.hz)} Hz: change 220 to 330.`),
          solution: C`#include "wirewood.h"

float sound(long n)
{
    return 0.3f * sinf(2 * PI * 330 * n / SR);
}
`,
        },
        {
          say: `<p>A <b>sawtooth</b> rises steadily then drops. <code>fmodf(x, 1.0f)</code> keeps only what's after the
            point, so it climbs 0 to 1 and starts again: that's a <b>phase</b>. Stretch it to -1..1 and you have a saw.</p>`,
          task: `Make a 110 Hz sawtooth.`,
          code: C`#include "wirewood.h"

float sound(long n)
{
    float phase = fmodf(220.0f * n / SR, 1.0f);
    return 0.3f * sinf(2 * PI * phase);
}
`,
          check: r => sound(r) || (near(r.sound.hz, 110, 3) && r.sound.jump > 0.3 ? true : near(r.sound.hz, 110, 3) ? 'Right pitch: now return 0.3f * (2 * phase - 1) instead of the sine.' : `About ${Math.round(r.sound.hz)} Hz: 110, please.`),
          hints: ['return 0.3f * (2 * phase - 1);'],
          solution: C`#include "wirewood.h"

float sound(long n)
{
    float phase = fmodf(110.0f * n / SR, 1.0f);
    return 0.3f * (2 * phase - 1);
}
`,
        },
        {
          say: `<p>A tune: an array of notes, and the time picks which one. <code>n / (SR / 4)</code> counts quarter
            seconds; <code>% 4</code> wraps it round the four notes. <code>mtof</code> (from wirewood.h) turns a note
            number into hertz.</p>`,
          task: `Give it four <b>different</b> notes.`,
          code: C`#include "wirewood.h"

float sound(long n)
{
    int notes[4] = { 57, 57, 57, 57 };
    int which = (n / (SR / 4)) % 4;        // a new note every quarter second
    return 0.3f * sinf(2 * PI * mtof(notes[which]) * n / SR);
}
`,
          check: r => {
            if (sound(r)) return sound(r);
            const hz = [0, 1, 2, 3].map(k => Math.round(seg(r, k * 0.25 + 0.02, k * 0.25 + 0.23).hz));
            return new Set(hz.map(x => Math.round(x / 5))).size >= 4 ? true : 'I hear ' + hz.join(', ') + ' Hz: four different numbers in the array.';
          },
          solution: C`#include "wirewood.h"

float sound(long n)
{
    int notes[4] = { 57, 60, 64, 67 };
    int which = (n / (SR / 4)) % 4;        // a new note every quarter second
    return 0.3f * sinf(2 * PI * mtof(notes[which]) * n / SR);
}
`,
        },
        {
          say: `<p><b>Bytebeat</b>: a whole piece in one line of bit tricks, as in <code>bytebeat.ps</code> and
            <code>bytebeat.tal</code> from your esolang guide. <code>&gt;&gt;</code> shifts bits right (halves, again and
            again), <code>|</code> and <code>&amp;</code> combine bits. <code>&amp; 255</code> keeps it between 0 and 255.</p>`,
          task: `Run it. Then change the 5 or the 8 and listen to it rearrange itself.`,
          code: C`#include "wirewood.h"

float sound(long n)
{
    long t = n / 6;                        // about 8000 steps a second, like the old bytebeats
    int v = (t * (t >> 5 | t >> 8)) & 255;
    return 0.5f * (v / 128.0f - 1);
}
`,
          seconds: 4,
          check: r => sound(r) || (r.sound.rms > 0.05 ? true : 'It came out silent: keep the & 255 and the return line.'),
          solution: C`#include "wirewood.h"

float sound(long n)
{
    long t = n / 6;                        // about 8000 steps a second, like the old bytebeats
    int v = (t * (t >> 3 | t >> 9)) & 255;
    return 0.5f * (v / 128.0f - 1);
}
`,
        },
      ],
      outro: `One function, one sample at a time: that is all digital sound is.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'blocks', title: '96 at a time', minutes: 14, bench: 'c',
      blurb: 'render(out, frames), pointers, and static memory',
      steps: [
        {
          say: `<p>Real firmware isn't asked for one sample. It's handed an empty <b>block</b> to fill: the SP-1 asks
            for 96 frames at a time (2 ms). With <code>#define USE_RENDER</code> you write:</p>
            <pre>void render(float *out, long frames)</pre><p><code>void</code>: it gives nothing back. <code>float *out</code> is a
            <b>pointer</b>: the address of the first float in the block. <code>out[i]</code> is the i-th one.</p>
            <p>This version has a bug you can hear.</p>`,
          task: `Run it and listen. Look at the wave: what happens every 96 samples?`,
          code: BLOCK_BROKEN,
          check: r => sound(r) || true,
          solution: BLOCK_BROKEN,
        },
        {
          say: `<p><code>phase</code> starts at 0 every time render is called, so the wave restarts every block: a
            buzz at 48000 / 96 = 500 Hz. The fix is one word: <code>static</code>. A static variable is made once and
            <b>keeps its value</b> between calls.</p><pre>static float phase = 0;</pre>
            <p>Sleepcousonique's places keep theirs in <code>n->s[ ]</code> for the same reason.</p>`,
          task: `Make <code>phase</code> static: a clean 220 Hz with no jumps.`,
          keep: true,
          check: r => sound(r) || (near(r.sound.hz, 220, 3) && r.sound.jump < 0.06 ? true : 'Still jumping at the start of each block: put static in front of float phase.'),
          solution: BLOCK_BROKEN.replace('    float phase = 0;', '    static float phase = 0;'),
        },
        {
          quiz: { q: 'Why does the SP-1 render 96 samples at a time instead of one?',
            options: ['96 is a lucky number', 'starting and stopping costs time: one call per block wastes far less of the 1333 ticks per sample, and the sound hardware takes whole blocks anyway', 'so the sound is quieter'], answer: 1,
            why: 'Yes. The I2S hardware plays one block while your code fills the next. Bigger blocks are cheaper, smaller ones respond faster: 96 (2 ms) is the balance it picked.' },
        },
        {
          say: `<p>Statics can count time across blocks too. Here a pluck dies away, using a counter <code>t</code>
            that keeps going from block to block. <code>expf</code> makes the smooth fall.</p>`,
          task: `Make it pluck again every half second (24000 samples): wrap <code>t</code> back to 0.`,
          code: C`#define USE_RENDER
#include "wirewood.h"

void render(float *out, long frames)
{
    static float phase = 0;
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float amp = expf(-t / 4000.0f);
        out[i] = 0.4f * amp * sinf(2 * PI * phase);
        phase += 330.0f / SR;
        if (phase >= 1) phase -= 1;
        t++;
    }
}
`,
          check: r => {
            if (sound(r)) return sound(r);
            const a = seg(r, 0, 0.05).rms, quiet = seg(r, 0.4, 0.49).rms, b = seg(r, 0.5, 0.55).rms;
            return a > 3 * quiet && b > 3 * quiet ? true : 'One pluck, then silence: after t++, wrap it with if (t >= 24000) t = 0;';
          },
          hints: ['if (t >= 24000) t = 0;'],
          solution: C`#define USE_RENDER
#include "wirewood.h"

void render(float *out, long frames)
{
    static float phase = 0;
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float amp = expf(-t / 4000.0f);
        out[i] = 0.4f * amp * sinf(2 * PI * phase);
        phase += 330.0f / SR;
        if (phase >= 1) phase -= 1;
        t++;
        if (t >= 24000) t = 0;
    }
}
`,
        },
      ],
      outro: `Blocks, pointers, statics. That's the shape of every audio callback: the SP-1's, a VST's, a Disting's.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'structs', title: 'a voice is a struct', minutes: 12, bench: 'c',
      blurb: 'struct, pointers with ->, and a chord of voices',
      steps: [
        {
          say: `<p>A <b>struct</b> bundles values that belong together, like a voice's phase, frequency and loudness.
            A function gets a pointer to one (<code>struct voice *v</code>) so it can change it, and reaches inside
            with <code>-&gt;</code>. <code>&amp;low</code> means "the address of low".</p>`,
          task: `Add a second voice, <code>high</code>, at 330 Hz (a fifth above), and add it into the output.`,
          code: VOICE_TOP + C`
struct voice low = { 0, 220, 0.25f };

void render(float *out, long frames)
{
    for (long i = 0; i < frames; i++) {
        out[i] = voice_next(&low);
    }
}
`,
          check: r => sound(r) || (tone(r, 220) > 0.1 && tone(r, 330) > 0.1 ? true : 'I hear 220 Hz' + (tone(r, 330) > 0.1 ? ' and 330' : ' but no 330 yet') + '.'),
          hints: ['struct voice high = { 0, 330, 0.25f };', 'out[i] = voice_next(&low) + voice_next(&high);'],
          solution: VOICE_TOP + C`
struct voice low = { 0, 220, 0.25f };
struct voice high = { 0, 330, 0.25f };

void render(float *out, long frames)
{
    for (long i = 0; i < frames; i++) {
        out[i] = voice_next(&low) + voice_next(&high);
    }
}
`,
        },
        {
          say: `<p>An array of structs is a polyphonic synth in miniature. <code>&amp;chord[k]</code> is the address of
            voice number k.</p>`,
          task: `Add up all four voices of the chord, with a loop.`,
          code: VOICE_TOP + C`
struct voice chord[4] = {
    { 0, 220.00f, 0.15f },
    { 0, 261.63f, 0.15f },
    { 0, 329.63f, 0.15f },
    { 0, 392.00f, 0.15f },
};

void render(float *out, long frames)
{
    for (long i = 0; i < frames; i++) {
        float sum = 0;
        // add every voice in the chord here
        out[i] = sum;
    }
}
`,
          check: r => { if (sound(r)) return sound(r); const f = [220, 261.63, 329.63, 392].filter(x => tone(r, x) > 0.08); return f.length === 4 ? true : `I hear ${f.length} of the 4 notes.`; },
          hints: ['for (int k = 0; k < 4; k++) sum += voice_next(&chord[k]);'],
          solution: VOICE_TOP + C`
struct voice chord[4] = {
    { 0, 220.00f, 0.15f },
    { 0, 261.63f, 0.15f },
    { 0, 329.63f, 0.15f },
    { 0, 392.00f, 0.15f },
};

void render(float *out, long frames)
{
    for (long i = 0; i < frames; i++) {
        float sum = 0;
        for (int k = 0; k < 4; k++) sum += voice_next(&chord[k]);
        out[i] = sum;
    }
}
`,
        },
        {
          quiz: { q: 'You have <code>struct voice v;</code> (a voice) and <code>struct voice *p = &amp;v;</code> (its address). Which is right?',
            options: ['<code>v.freq</code> and <code>p-&gt;freq</code>', '<code>v-&gt;freq</code> and <code>p.freq</code>', 'either works everywhere'], answer: 0,
            why: 'Yes: a dot for the struct itself, an arrow through a pointer. clang tells you if you swap them.' },
        },
      ],
      outro: `Structs are how every engine keeps its voices. Sleepcousonique's node is one: next.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'place', title: 'write a Sleepcousonique place', minutes: 16, bench: 'c',
      blurb: 'run_mine(node *n, in[]): your own place, in blocks of 32',
      steps: [
        {
          say: `<p>In Sleepcousonique every place is one C function that fills its outlet for a block of 32 samples.
            Here's the real <code>vca</code>, from <code>engine/scq_places.c</code>:</p>
            <pre>static void run_vca(node *n, const float *const in[MAX_IN])\n{\n    LOOP n->out[0][i] = in[0][i] * in[1][i];\n}</pre>
            <p><code>in[0]</code> is the first inlet's block, <code>n->out[0]</code> the first outlet's, <code>LOOP</code> is
            <code>for (int i = 0; i &lt; B; i++)</code>, and anything a place must remember lives in <code>n->s[ ]</code>.</p>
            <p>The editor has a tiny copy of that world and a place called <code>run_mine</code> that just passes
            sound through.</p>`,
          task: `Make it a <b>tremolo</b>: multiply the sound by a slow wobble at <code>n->nature</code> Hz (4 here).`,
          code: PLACE_START,
          check: r => {
            if (sound(r)) return sound(r);
            const w = [];
            for (let k = 0; k < 20; k++) w.push(seg(r, k * 0.05, k * 0.05 + 0.05).rms);
            const hi = Math.max(...w), lo = Math.min(...w);
            return hi > 0.05 && hi > 3 * lo ? true : 'The level should rise and fall about four times a second.';
          },
          hints: ['Inside LOOP: float g = 0.5f + 0.5f * sinf(2 * PI * ph);', 'n->out[0][i] = in[0][i] * g; then move ph on by n->nature / SR and wrap it with ph -= floorf(ph);'],
          solution: PLACE_DONE,
        },
        {
          say: `<p>In the real engine, a place becomes part of the language with one line in the
            <code>SCQ_PLACES</code> table:</p>
            <pre>P("vca",  FAM_SHAPE, 0,        33, 1, "in gain",  "0 1", "out", run_vca,  0, 0,\n  "plain amplifier"),\nP("sine", FAM_SOURCE, PF_DRIFT, 87, 3, "pitch fm", "0 0", "out", run_sine, 0, 0,\n  "sine oscillator at nature x 60 Hz"),</pre>
            <p>Its name in dreams, its family, flags (sine's nature drifts night to night), its <b>cost in cycles per
            sample</b>, its default nature, its inlets with their defaults, its outlets, and the function that runs it.
            Add <code>P("tremolo", FAM_SHAPE, 0, 60, 4, "in", "0", "out", run_tremolo, 0, 0, "a wobble")</code> and a
            dream could say <code>the wobble is tremolo 4</code>.</p>`,
          quiz: { q: 'Why does each place write down its cost (33, 87…)?',
            options: ['so the dream knows its price before it plays: the SP-1 only has 1333 cycles a sample', 'it\'s the place\'s version number', 'it sets the volume'], answer: 0,
            why: 'Yes: Sleepcousonique adds up the costs of a dream\'s places to estimate its load before it ever runs on the chip.' },
        },
        {
          say: `<p>Notice what your place didn't do: no <code>malloc</code>, no printf, no waiting. Inside the audio
            callback nothing may be slow or unpredictable: one late block and the sound drops out. The engine sets
            aside memory before the music starts (its "pool"); places only use it.</p>`,
          quiz: { q: 'Your place needs a delay line of 4800 floats. Where should that memory come from?',
            options: ['malloc inside run_mine, every block', 'set aside once when the dream loads (Sleepcousonique\'s mem functions), then reused every block', 'a printf'], answer: 1,
            why: 'Right. That\'s what the place table\'s init and mem slots are for: delay and comb use them.' },
        },
      ],
      outro: `You wrote a place: the same shape as the forty-odd in scq_places.c.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'sp1', title: 'your SP-1: pins, the loop, a dream', minutes: 18, bench: 'pins',
      blurb: 'the pin map, the render callback and its budget, and sending a dream over USB',
      steps: [
        {
          say: `<p>The firmware reads each fader as a number from 0 to 4095 and hands the engine 0 to 1:</p>
            <pre>scq_control(SCQ_CTL_LEAN1 + i,
            (float)sp1_fader_raw(i) * (1.f / 4095.f));</pre>
            <p>The faders sit on analog pins, each read by the ADC.</p>`,
          task: `On the map, click the pin that reads <b>fader 1</b>.`,
          check: d => d.picked === 'P0.05' ? true : d.picked ? `That's ${d.picked}.` : 'Click a pin label on the chip.',
          solution: 'pick=P0.05',
        },
        {
          say: `<p>Every sample your code renders leaves the chip as bits on I2S, towards the CS42L42 (headphones)
            and the TAS2505 (speaker). The settings for those chips go separately, over I2C.</p>`,
          task: `Click the pin your <b>sound</b> leaves the chip on.`,
          check: d => d.picked === 'P1.09' ? true : d.picked === 'P1.07' || d.picked === 'P1.11' ? 'That\'s I2C: the settings, not the sound.' : d.picked === 'P0.11' || d.picked === 'P0.12' ? 'That\'s one of I2S\'s clocks: close. Look for the data pin.' : 'On the right side: the I2S data out.',
          solution: 'pick=P1.09',
        },
        {
          bench: null,
          say: `<p>Here's the heart of Sleepcousonique's firmware, from <code>sp1_scq.c</code>, trimmed:</p>
            <pre>/* a 64 MHz chip, a 48 kHz codec: 1333 cycles to a frame */\n#define SCQ_CYCLES_PER_FRAME 1333u\n\nvoid sp1_scq_render(float *left, float *right, uint32_t frames)\n{\n    const uint32_t c0 = DWT->CYCCNT;          /* the chip's cycle counter */\n    scq_render(left, right, (int)frames);   /* the engine: three blocks of 32 */\n    const uint32_t c = DWT->CYCCNT - c0;      /* how long that took */\n    ...\n}</pre>
            <p>It's a render callback like yours, plus a stopwatch. If a dream takes more cycles than the block has,
            the next block isn't ready in time: the firmware plays silence instead of glitching, and the <b>load
            meter</b> says how close you are. That's why every place's cost matters.</p>`,
          quiz: { q: 'A sine place costs about 87 cycles a sample. If nothing else used the chip, roughly how many could play at once?',
            options: ['about 1.5', 'about 15', 'about 150'], answer: 1,
            why: '1333 ÷ 87 ≈ 15. In practice fewer: the output stage, the faders and USB need their share too.' },
        },
        {
          bench: 'sp1', lang: 'dream',
          say: `<p>Time to hear your own work on the hardware. Sleepcousonique 1.4 listens on USB for</p>
            <pre>SCQ TRY &lt;bytes&gt;</pre><p>followed by a dream's text, and plays it straight away <b>without saving it</b>: nothing in
            your slots changes, and switching scene or powering off brings back what was there.</p>
            <p>Before you press send: the SP-1 is plugged in, switched on, running Sleepcousonique 1.4 or later, and the
            Sleepcousonique editor app is closed (only one program can hold the USB port).</p>`,
          task: `Change the dream if you like (fader 1 is the echo), then press <b>send to my SP-1</b> on the right.`,
          code: DREAM,
          check: undefined,
        },
        {
          bench: null,
          say: `<h3>flashing firmware</h3>
            <p>Sending a dream changes what the engine plays. <b>Flashing</b> replaces the firmware itself:</p>
            <ol><li>Unplug the SP-1. Hold <b>T1 + T4</b> while plugging it back in: the bootloader starts instead of the firmware.</li>
            <li>Open <b>solderless.engineering</b> in Chrome; it talks to the bootloader over Web Serial.</li>
            <li>Choose the <code>.bin</code> and flash. Don't unplug until it says it's done.</li></ol>
            <h3>the rules</h3>
            <ul><li>Never write below <b>0x20000</b>: that's the bootloader, the thing that makes all of this recoverable.</li>
            <li>Keep a known-good .bin (the last release you trust) where you can find it.</li>
            <li>Charge the battery first: a unit that dies halfway through a flash just needs flashing again, but why risk it.</li>
            <li>If a new firmware misbehaves, T1 + T4 always gets you back to the bootloader.</li></ul>`,
        },
      ],
      outro: `From printf to your own SP-1. Everything in its firmware is made of what you've written here.`,
    },

    // chapter 2, going deep: what the machine really does with your C
    ...deepLessons1,
    ...deepLessons2,
  ],

  playground: {
    bench: 'c', lang: 'c', file: 'sketch.c',
    about: '<p>C, compiled by clang. Write <code>main</code> to print, or <code>float sound(long n)</code> (or <code>#define USE_RENDER</code> and <code>render</code>) to make sound.</p>',
    starter: C`#define USE_RENDER
#include "wirewood.h"

/* two detuned saws, slowly beating */
void render(float *out, long frames)
{
    static float a, b;
    for (long i = 0; i < frames; i++) {
        a += 110.0f / SR; a -= floorf(a);
        b += 110.6f / SR; b -= floorf(b);
        out[i] = 0.2f * ((2 * a - 1) + (2 * b - 1));
    }
}
`,
  },

  puzzles: [
    { id: 'iron-countdown', title: 'countdown', bench: 'c', lang: 'c',
      say: '<p>Print 10, 8, 6, 4, 2, 0: one number a line.</p>', task: 'A loop that counts down by two.',
      code: C`#include <stdio.h>

int main(void)
{
    return 0;
}
`,
      check: r => ran(r) || (lines(r.stdout).join(' ') === '10 8 6 4 2 0' ? true : 'It printed: ' + lines(r.stdout).join(' ')),
      hints: ['for (int i = 10; i >= 0; i -= 2)'],
      solution: C`#include <stdio.h>

int main(void)
{
    for (int i = 10; i >= 0; i -= 2) {
        printf("%d\n", i);
    }
    return 0;
}
`,
    },
    { id: 'iron-soft', title: 'a softer clip', bench: 'c', lang: 'c',
      say: '<p>Hard clipping cuts the top off. A soft clip bends it: <code>x / (1 + |x|)</code>. <code>fabsf</code> gives |x|, the size without the sign.</p>',
      task: 'Write soft(x). It should print 0.50 and -0.75.',
      code: C`#include <stdio.h>
#include <math.h>

float soft(float x)
{
    return x;
}

int main(void)
{
    printf("%.2f %.2f\n", soft(1.0f), soft(-3.0f));
    return 0;
}
`,
      check: r => { const n = nums(r); return ran(r) || (near(n[0], 0.5, 1e-3) && near(n[1], -0.75, 1e-3) ? true : 'soft(1) is 0.5, soft(-3) is -0.75.'); },
      solution: C`#include <stdio.h>
#include <math.h>

float soft(float x)
{
    return x / (1 + fabsf(x));
}

int main(void)
{
    printf("%.2f %.2f\n", soft(1.0f), soft(-3.0f));
    return 0;
}
`,
    },
    { id: 'iron-octaves', title: 'up the stairs', bench: 'c', lang: 'c',
      say: '<p>A tone that jumps up an octave every half second: three steps in two seconds or less.</p>', task: 'Each half second twice the frequency of the one before.',
      code: C`#include "wirewood.h"

float sound(long n)
{
    return 0.3f * sinf(2 * PI * 110 * n / SR);
}
`,
      check: r => {
        if (sound(r)) return sound(r);
        const f = [0, 1, 2].map(k => seg(r, k * 0.5 + 0.05, k * 0.5 + 0.45).hz);
        return f[0] > 40 && near(f[1] / f[0], 2, 0.06) && near(f[2] / f[1], 2, 0.06) ? true : 'I hear ' + f.map(Math.round).join(', ') + ' Hz.';
      },
      hints: ['int step = n / (SR / 2);  then the frequency is 110 * (1 << step), or use powf(2, step).'],
      solution: C`#include "wirewood.h"

float sound(long n)
{
    int step = n / (SR / 2);
    return 0.3f * sinf(2 * PI * 110 * powf(2, step) * n / SR);
}
`,
    },
    { id: 'iron-pulse', title: 'a thin pulse', bench: 'c', lang: 'c',
      say: '<p>A pulse wave is up for part of each cycle and down for the rest. Make one at 110 Hz that\'s up only a quarter of the time.</p>',
      task: '110 Hz, high (0.3) for the first quarter of each cycle, low (-0.3) for the rest.',
      code: C`#include "wirewood.h"

float sound(long n)
{
    float phase = fmodf(110.0f * n / SR, 1.0f);
    return 0;
}
`,
      check: r => {
        if (sound(r)) return sound(r);
        let mean = 0; for (const x of r.samples) mean += x; mean /= r.samples.length;
        return near(r.sound.hz, 110, 3) && near(mean, -0.15, 0.03) ? true : `About ${Math.round(r.sound.hz)} Hz, and the average level is ${mean.toFixed(2)} (a quarter-up pulse averages -0.15).`;
      },
      hints: ['return phase < 0.25f ? 0.3f : -0.3f;  (a ? b : c means "if a then b else c")'],
      solution: C`#include "wirewood.h"

float sound(long n)
{
    float phase = fmodf(110.0f * n / SR, 1.0f);
    return phase < 0.25f ? 0.3f : -0.3f;
}
`,
    },
    { id: 'iron-siren', title: 'a two-tone siren', bench: 'c', lang: 'c',
      say: '<p>With render and statics: 440 Hz and 330 Hz, swapping every quarter second, without clicks in the wave (keep one phase going).</p>',
      task: 'Alternate 440 and 330 every 12000 samples.',
      code: C`#define USE_RENDER
#include "wirewood.h"

void render(float *out, long frames)
{
    static float phase = 0;
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float f = 440;
        out[i] = 0.3f * sinf(2 * PI * phase);
        phase += f / SR;
        phase -= floorf(phase);
        t++;
    }
}
`,
      check: r => {
        if (sound(r)) return sound(r);
        const a = seg(r, 0.02, 0.23).hz, b = seg(r, 0.27, 0.48).hz;
        return near(a, 440, 6) && near(b, 330, 6) && r.sound.jump < 0.1 ? true : `First quarter ${Math.round(a)} Hz, second ${Math.round(b)} Hz.`;
      },
      hints: ['float f = (t / 12000) % 2 == 0 ? 440 : 330;'],
      solution: C`#define USE_RENDER
#include "wirewood.h"

void render(float *out, long frames)
{
    static float phase = 0;
    static long t = 0;
    for (long i = 0; i < frames; i++) {
        float f = (t / 12000) % 2 == 0 ? 440 : 330;
        out[i] = 0.3f * sinf(2 * PI * phase);
        phase += f / SR;
        phase -= floorf(phase);
        t++;
    }
}
`,
    },
  ],

  tests: [
    { name: 'clang compiles and runs hello', run: async ww => {
      const r = await runC(ww, HELLO);
      return r.ok && /hello, SP-1/.test(r.stdout) ? true : JSON.stringify(r).slice(0, 300);
    } },
    { name: 'a compile error points at its line', run: async ww => {
      const r = await runC(ww, '#include <stdio.h>\nint main(void)\n{\n    printf("x")\n    return 0;\n}\n');
      return !r.ok && r.stage === 'compile' && (r.line === 4 || r.line === 5) && /semicolon/.test(r.error) ? true : JSON.stringify([r.line, r.error, r.errors]);
    } },
    { name: 'sound comes back as a WAV we can read', run: async ww => {
      const r = await runC(ww, '#include "wirewood.h"\nfloat sound(long n) { return 0.5f * sinf(2 * PI * 440 * n / SR); }\n', { seconds: 1 });
      return r.samples && r.sr === 48000 && Math.abs(r.sound.hz - 440) < 3 && Math.abs(r.sound.peak - 0.5) < 0.01 ? true : JSON.stringify(r.sound || r.error);
    } },
    { name: 'the SP-1 bench reads a dream (and sends nothing)', run: async ww => {
      const b = dreamBench(document.createElement('div'), ww, { code: DREAM });
      const r = await b.run(DREAM);
      return r.ok && r.places.length === 3 && r.wires.length === 3 ? true : JSON.stringify(r);
    } },
  ],

  links: [
    ['Sleepcousonique: the guide', 'https://github.com/femifleming/sleepcousonique'],
    ['Beej\'s Guide to C Programming', 'https://beej.us/guide/bgc/'],
    ['K&R: The C Programming Language', 'https://en.wikipedia.org/wiki/The_C_Programming_Language'],
    ['Nordic: the nRF52840', 'https://www.nordicsemi.com/Products/nRF52840'],
  ],
};
