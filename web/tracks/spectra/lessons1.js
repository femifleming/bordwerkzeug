// spectra lessons 1-3: a sum of sines, the DFT by hand, the FFT (in JavaScript, then C)
import * as D from './dsp.js';
import { ran, agrees, spectrumIs, list, noise, near, fmt } from './checks.js';

const SR = D.SR;

// ------------------------------------------------------------------ 1. sines

const SAW = `let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  let sum = 0
  for (let k = 1; k <= 20; k++) {
    sum += (0.5 / k) * Math.sin(2 * Math.PI * 110 * k * n / SR)
  }
  x[n] = sum
}
show(x)
play(x)
`;

function harmonicsAre(x, f0, amp, count, tol = 0.03) {
  for (let k = 1; k <= count; k++) {
    const got = D.level(x, f0 * k, SR, 0, Math.min(x.length, 24000));
    if (!near(got, amp(k), tol)) return { k, got, want: amp(k) };
  }
  return null;
}

export const sines = {
  id: 'sines', title: 'a sum of sines', minutes: 12, bench: 'lab',
  blurb: 'every sound is sine waves added up: build some, and meet the spectrum',
  steps: [
    {
      say: `<p>Here is the idea this whole module stands on: <b>every sound is a pile of sine waves added together</b>.
        A violin, a kick drum, your voice, a bytebeat. Different piles, same ingredient.</p>
        <p>A <b>sine wave</b> is the smoothest wiggle there is: <code>Math.sin(angle)</code> swings between -1 and 1 as the
        angle grows. One full swing takes an angle of <code>2 * Math.PI</code> (π, about 3.14159, is how many times a
        circle's width fits around its edge; 2π is one trip round the circle).</p>
        <p>In the computer a sound is a list of numbers, <code>SR</code> = 48000 of them every second (the <b>sample
        rate</b>). <code>new Float32Array(24000)</code> makes a list of 24000 empty boxes, half a second. To fill box
        <code>n</code> with a sine at 220 Hz:</p>
        <pre>x[n] = 0.5 * Math.sin(2 * Math.PI * 220 * n / SR)</pre>
        <p><code>n / SR</code> is the time in seconds; times 220 is how many cycles have gone by; times 2π turns cycles
        into an angle. The 0.5 in front is the <b>amplitude</b>: how loud.</p>`,
      task: `Run it. Then change 220 to 330 and run again: watch the tall bar under the wave move to the right.`,
      code: `let x = new Float32Array(24000)        // half a second of empty boxes
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 220 * n / SR)
}
show(x)       // draw it on the bench
play(x)       // and hear it
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = list(r, 'x');
        if (!x) return 'Keep the list called x.';
        if (D.rms(x) < 0.05) return 'x is nearly silent: is the sine line still inside the loop?';
        return r.shown.wave ? true : 'Keep show(x) so the bench draws it.';
      },
      solution: `let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 330 * n / SR)
}
show(x)
play(x)
`,
    },
    {
      say: `<p>Two pictures came out. The top one is the <b>wave</b>: time goes left to right. The one under it is the
        <b>spectrum</b>: frequency goes left to right, and each bar's height says how much of that frequency is in
        the sound. It's the sound's recipe. For one sine it's one ingredient, so one bar.</p>
        <p>(The bench is cheating for now: it uses its own FFT to draw that. By lesson 3 you'll have written one.)</p>
        <p>Adding sounds is just adding their numbers, sample by sample:</p>
        <pre>x[n] = 0.5 * Math.sin(...220...) + 0.25 * Math.sin(...440...)</pre>`,
      task: `Make <code>x</code> a 220 Hz sine at 0.5 plus a 440 Hz sine at 0.25. Two bars.`,
      code: `let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 220 * n / SR)
}
show(x)
play(x)
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = list(r, 'x'); if (!x) return 'Keep the list called x.';
        const a = D.level(x, 220), b = D.level(x, 440);
        if (!near(a, 0.5, 0.03)) return `220 Hz is at ${fmt(a)}; it should be 0.5.`;
        return near(b, 0.25, 0.03) ? true : `440 Hz is at ${fmt(b)}; add + 0.25 * Math.sin(2 * Math.PI * 440 * n / SR).`;
      },
      hints: ['Put <code>+ 0.25 * Math.sin(2 * Math.PI * 440 * n / SR)</code> on the end of the line inside the loop.'],
      solution: `let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 220 * n / SR) + 0.25 * Math.sin(2 * Math.PI * 440 * n / SR)
}
show(x)
play(x)
`,
    },
    {
      say: `<p>440 is exactly twice 220. Frequencies that are whole-number multiples of a lowest one (the
        <b>fundamental</b>) are its <b>harmonics</b>: 1×, 2×, 3×, 4×… Strings and pipes make them naturally, which is
        why notes have a clear pitch.</p>
        <p>Your Partials synth builds every note from up to 516 of these sines, each with its own level. Here's a tiny
        version: a loop inside the loop. For each sample, add up harmonics <code>k</code> = 1 to 20.
        <code>sum +=</code> means "add this onto sum".</p>`,
      task: `Make 20 harmonics of 110 Hz, harmonic <code>k</code> at <code>0.5 / k</code>. Listen: that's a sawtooth.`,
      code: `let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  let sum = 0
  for (let k = 1; k <= 20; k++) {
    sum += 0   // your turn: harmonic k of 110 Hz, at 0.5 / k
  }
  x[n] = sum
}
show(x)
play(x)
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = list(r, 'x'); if (!x) return 'Keep the list called x.';
        const w = harmonicsAre(x, 110, k => 0.5 / k, 12);
        return w ? `Harmonic ${w.k} (${110 * w.k} Hz) is at ${fmt(w.got)}; it should be 0.5 / ${w.k} = ${fmt(w.want)}.` : true;
      },
      hints: ['Harmonic k of 110 Hz has frequency <code>110 * k</code>.', '<code>sum += (0.5 / k) * Math.sin(2 * Math.PI * 110 * k * n / SR)</code>'],
      solution: SAW,
    },
    {
      quiz: { q: `Keep only the <b>odd</b> harmonics (1, 3, 5, 7…), still each at 1/k. What do you get?`,
        options: ['a square wave: hollow, like a clarinet', 'a pure sine', 'white noise'], answer: 0,
        why: 'Yes: odd harmonics at 1/k add up to a square wave. The recipe (the spectrum) decides the colour of the sound; that\'s what "timbre" means.',
        wrong: { 1: 'A sine has only the first harmonic.', 2: 'Noise has every frequency at once, not a neat row of harmonics.' } },
    },
    {
      say: `<p>Each sine also has a <b>phase</b>: where in its swing it starts. Add a number to the angle and it starts
        further along: <code>Math.sin(angle + phase)</code>.</p>
        <p><code>rand()</code> gives a random number from 0 to 1 (the same ones every run, so you can compare).
        Times <code>2 * Math.PI</code> that's a random start anywhere on the circle.</p>`,
      task: `Give every harmonic of the sawtooth a random phase. Look at the wave, then at the spectrum, then listen.`,
      code: `let phase = []
for (let k = 1; k <= 20; k++) {
  phase[k] = rand() * 2 * Math.PI
}

let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  let sum = 0
  for (let k = 1; k <= 20; k++) {
    sum += (0.5 / k) * Math.sin(2 * Math.PI * 110 * k * n / SR)   // your turn: + phase[k] inside the sin
  }
  x[n] = sum
}
show(x)
play(x)
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = list(r, 'x'); if (!x) return 'Keep the list called x.';
        const w = harmonicsAre(x, 110, k => 0.5 / k, 10);
        if (w) return `Harmonic ${w.k} is at ${fmt(w.got)}: keep the levels at 0.5 / k, change only the phases.`;
        let saw = 0;
        for (let k = 1; k <= 20; k++) saw += (0.5 / k) * Math.sin(2 * Math.PI * 110 * k * 100 / SR);
        return Math.abs(x[100] - saw) > 1e-3 ? true : 'The wave is still the plain sawtooth: add + phase[k] inside Math.sin( ).';
      },
      solution: `let phase = []
for (let k = 1; k <= 20; k++) {
  phase[k] = rand() * 2 * Math.PI
}

let x = new Float32Array(24000)
for (let n = 0; n < x.length; n++) {
  let sum = 0
  for (let k = 1; k <= 20; k++) {
    sum += (0.5 / k) * Math.sin(2 * Math.PI * 110 * k * n / SR + phase[k])
  }
  x[n] = sum
}
show(x)
play(x)
`,
    },
    {
      say: `<p>The wave changed completely; the bars didn't move; and it sounds almost the same. Ears mostly hear
        <i>how much</i> of each frequency there is, not where each one starts. That's why the spectrum is such a good
        picture of a sound, and why so many tricks in this module keep the levels and play with the phases.</p>`,
      quiz: { q: 'Two sounds have the same bars in their spectrum but different phases. They…', options: ['sound very nearly the same', 'have different pitches', 'can\'t both exist'], answer: 0,
        why: 'Right. Phase matters when sounds overlap (they can cancel), and for sharp clicks, but a steady tone is mostly its levels.' },
    },
  ],
  outro: `A sound is a recipe of sines. Next: the machine that reads the recipe out of any sound.`,
};

// ------------------------------------------------------------------ 2. the DFT

const STRENGTH = `function strength(x, freq) {
  let re = 0, im = 0
  for (let n = 0; n < x.length; n++) {
    let angle = 2 * Math.PI * freq * n / SR
    re += x[n] * Math.cos(angle)
    im -= x[n] * Math.sin(angle)
  }
  return 2 * Math.sqrt(re * re + im * im) / x.length
}
`;
const TEST_X = `let x = new Float32Array(4800)
for (let n = 0; n < x.length; n++) {
  x[n] = 0.5 * Math.sin(2 * Math.PI * 440 * n / SR) + 0.2 * Math.cos(2 * Math.PI * 1000 * n / SR)
}
print('440 Hz:', strength(x, 440))
print('1000 Hz:', strength(x, 1000))
print('700 Hz:', strength(x, 700))
`;
export const DFT = `function dft(x) {
  let N = x.length
  let re = new Float64Array(N), im = new Float64Array(N)
  for (let k = 0; k < N; k++) {
    for (let n = 0; n < N; n++) {
      let angle = 2 * Math.PI * k * n / N
      re[k] += x[n] * Math.cos(angle)
      im[k] -= x[n] * Math.sin(angle)
    }
  }
  return { re, im }
}
`;
const DFT_TEST = `
let x = new Float64Array(64)
for (let n = 0; n < 64; n++) {
  x[n] = Math.sin(2 * Math.PI * 5 * n / 64) + 0.5 * Math.sin(2 * Math.PI * 12 * n / 64)
}
let X = dft(x)
print(X.re.length, 'bins')
spectrum(X, { linear: true })
`;

export const dftLesson = {
  id: 'dft', title: 'the DFT by hand', minutes: 15, bench: 'lab',
  blurb: 'ask a sound "how much of this frequency?", then ask it about all of them',
  steps: [
    {
      say: `<p>How much 440 Hz is in a sound? Here's the trick: multiply the sound by a <b>probe</b>, a sine at 440 Hz,
        sample by sample, and add everything up. Where the sound has 440 Hz in step with the probe, the products are
        mostly positive and the sum grows. Anything else goes up and down against the probe and cancels out.</p>
        <p>One catch: if the sound's 440 Hz is shifted (a cosine instead of a sine), a sine probe misses it. So use
        two probes, a cosine and a sine, and keep both sums. They travel as a pair:</p>
        <ul><li><code>re</code>: how much it lines up with the cosine</li>
        <li><code>im</code>: how much with the sine (minus: everyone's convention, so angles come out the usual way)</li></ul>
        <p>That pair is a <b>complex number</b>. Ignore the scary names ("real" and "imaginary" are 400-year-old jokes):
        picture an arrow from the middle of a page to the point (re, im). Its <b>length</b>,
        <code>Math.sqrt(re * re + im * im)</code>, is how strong the frequency is. Its <b>angle</b> is the phase.</p>`,
      task: `Fill in the two sums in <code>strength</code>. It should say 0.5 for 440, 0.2 for 1000 and about 0 for 700.`,
      code: `function strength(x, freq) {
  let re = 0, im = 0
  for (let n = 0; n < x.length; n++) {
    let angle = 2 * Math.PI * freq * n / SR
    // your turn: add x[n] times the cosine of angle to re,
    // and take x[n] times the sine of angle away from im
  }
  return 2 * Math.sqrt(re * re + im * im) / x.length    // the arrow's length, scaled to the sine's amplitude
}

${TEST_X}`,
      check: r => agrees(r, 'strength', [
        { args: [D.sine(1200, 4800, 0.3), 1200], test: v => near(v, 0.3, 0.01) ? true : `strength(a 1200 Hz sine at 0.3, 1200) gave ${fmt(v)}; it should be 0.3.` },
        { args: [D.sine(600, 4800, 0.7, Math.PI / 2), 600], test: v => near(v, 0.7, 0.01) ? true : `A cosine at 0.7 gave ${fmt(v)}: are both sums (re and im) there?` },
        { args: [D.sine(600, 4800, 0.7), 900], test: v => v < 0.01 ? true : `Asked about 900 Hz in a 600 Hz sine it said ${fmt(v)}; it should be about 0.` },
      ]),
      hints: ['<code>re += x[n] * Math.cos(angle)</code>', '<code>im -= x[n] * Math.sin(angle)</code>'],
      solution: STRENGTH + '\n' + TEST_X,
    },
    {
      say: `<p>The <b>DFT</b> (discrete Fourier transform) is your <code>strength</code>, asked about N frequencies at
        once, where N is how many samples you give it. Not any frequencies: the ones that do a whole number of cycles
        in those N samples. Asking about <code>k</code> cycles is <b>bin k</b>, and its frequency is</p>
        <pre>k * SR / N</pre>
        <p>So the angle becomes <code>2 * Math.PI * k * n / N</code>, and the answer for each bin is kept as an arrow
        (re, im) rather than just its length: the phase comes in handy later.</p>`,
      quiz: { q: 'With N = 1024 samples at 48000 a second, what frequency is bin 10?', options: ['10 Hz', 'about 469 Hz', '1024 Hz'], answer: 1,
        why: '10 × 48000 / 1024 = 468.75 Hz. Each bin is 46.875 Hz wide: more samples, narrower bins.' },
    },
    {
      say: `<p>Now the real thing. Two loops: the outside one walks the bins <code>k</code>, the inside one walks the
        samples <code>n</code>, adding into <code>re[k]</code> and <code>im[k]</code>.
        <code>Float64Array</code> is a <code>Float32Array</code> with more digits, good for sums.</p>
        <p>It gives back <code>{ re, im }</code>: an <b>object</b> holding two lists (like CSS's
        <code>property: value</code>; <code>{ re, im }</code> is short for <code>{ re: re, im: im }</code>).</p>`,
      task: `Write the inside of <code>dft</code>. The test signal has 5 cycles and 12 cycles in it: you should see bars at bins 5 and 12.`,
      code: `function dft(x) {
  let N = x.length
  let re = new Float64Array(N), im = new Float64Array(N)
  for (let k = 0; k < N; k++) {
    for (let n = 0; n < N; n++) {
      // your turn: the same two sums as strength( ), with angle = 2 * Math.PI * k * n / N,
      // adding into re[k] and im[k]
    }
  }
  return { re, im }
}
${DFT_TEST}`,
      check: r => agrees(r, 'dft', [
        { args: [noise(16, 3)], test: spectrumIs(D.dft(noise(16, 3)), 1e-6, 'dft( )') },
        { args: [noise(40, 4)], test: spectrumIs(D.dft(noise(40, 4)), 1e-6, 'dft( )') },
      ]),
      hints: ['Inside: <code>let angle = 2 * Math.PI * k * n / N</code>', 'then <code>re[k] += x[n] * Math.cos(angle)</code> and <code>im[k] -= x[n] * Math.sin(angle)</code>'],
      solution: DFT + DFT_TEST,
    },
    {
      say: `<p>Your spectrum showed 33 bars, but the DFT made 64 bins. For a sound (real numbers only), bins past N/2
        are a mirror of the ones below: bin 59 is bin 5 again, arrow flipped. So everyone draws just bins 0 to N/2.</p>
        <p>Bin N/2 is <code>SR / 2</code>, 24000 Hz, the highest frequency 48000 samples a second can hold (the
        <b>Nyquist</b> frequency). Go above it and a sine looks exactly like a lower one: that's <b>aliasing</b>, the
        grit in a bytebeat.</p>`,
      quiz: { q: 'With N = 64, which bin is the mirror of bin 12?', options: ['bin 52', 'bin 32', 'bin 24'], answer: 0,
        why: '64 − 12 = 52. Bin k and bin N − k always pair up for a real sound.' },
    },
    {
      say: `<p>The DFT does N × N steps: every bin visits every sample. <code>performance.now()</code> gives the time in
        milliseconds, so you can time it.</p>`,
      task: `Run the race at N = 1024, then try 4096. Four times the samples: how many times slower?`,
      code: DFT + `
let N = 1024
let x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * 30 * n / N)

let t0 = performance.now()
let X = dft(x)
print('dft of', N, 'samples took', Math.round(performance.now() - t0), 'ms')
spectrum(X)
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        return r.prints.length ? true : 'Keep the print line: it says how long it took.';
      },
      solution: DFT + `
let N = 4096
let x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * 30 * n / N)

let t0 = performance.now()
let X = dft(x)
print('dft of', N, 'samples took', Math.round(performance.now() - t0), 'ms')
spectrum(X)
`,
    },
  ],
  outro: `About sixteen times slower: N × N. A plug-in needs thousands of these a second. Next: the shortcut.`,
};

// ------------------------------------------------------------------ 3. the FFT

export const FFT = `function fft(re, im) {
  let N = re.length
  if (!im) im = new Float64Array(N)                  // no im given: all zeros
  if (N === 1) return { re: [re[0]], im: [im[0]] }   // one sample is its own spectrum
  // split: the even-numbered samples and the odd-numbered ones
  let er = [], ei = [], or = [], oi = []
  for (let n = 0; n < N; n += 2) {
    er.push(re[n]); ei.push(im[n])
    or.push(re[n + 1]); oi.push(im[n + 1])
  }
  let E = fft(er, ei)    // half the size: the same trick again, all the way down
  let O = fft(or, oi)
  let Xr = new Float64Array(N), Xi = new Float64Array(N)
  for (let k = 0; k < N / 2; k++) {
    let a = -2 * Math.PI * k / N                      // the twiddle: an arrow of length 1 at this angle
    let c = Math.cos(a), s = Math.sin(a)
    let tr = O.re[k] * c - O.im[k] * s                 // O[k] turned by the twiddle
    let ti = O.re[k] * s + O.im[k] * c
    Xr[k] = E.re[k] + tr
    Xi[k] = E.im[k] + ti
    Xr[k + N / 2] = E.re[k] - tr
    Xi[k + N / 2] = E.im[k] - ti
  }
  return { re: Xr, im: Xi }
}
`;
const FFT_GAP = FFT.replace(/    let tr = [\s\S]*?    Xi\[k \+ N \/ 2\] = E\.im\[k\] - ti\n/, `    // your turn: turn O[k] by the twiddle (the complex multiply rule) into tr, ti,
    // then Xr[k], Xi[k] = E[k] + that, and Xr[k + N / 2], Xi[k + N / 2] = E[k] - that
`);
const FFT_TEST = `
let x = new Float64Array(64)
for (let n = 0; n < 64; n++) {
  x[n] = Math.sin(2 * Math.PI * 5 * n / 64) + 0.5 * Math.sin(2 * Math.PI * 12 * n / 64)
}
spectrum(fft(x), { linear: true })
`;

const C_FFT = `#include "wirewood.h"
#define N 64

float re[N], im[N];

void fft(void)
{
    /* 1. shuffle into bit-reversed order (sample 1 = 000001 swaps with 32 = 100000, and so on):
          this does all the even/odd splitting at once, up front */
    for (int i = 1, j = 0; i < N; i++) {
        int bit = N >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            float t = re[i]; re[i] = re[j]; re[j] = t;
            t = im[i]; im[i] = im[j]; im[j] = t;
        }
    }
    /* 2. combine: blocks of 2, then 4, then 8 ... up to N */
    for (int len = 2; len <= N; len <<= 1) {
        int half = len / 2;
        for (int k = 0; k < half; k++) {
            float c = cosf(-2 * PI * k / len), s = sinf(-2 * PI * k / len);   /* the twiddle */
            for (int i = k; i < N; i += len) {
                int j = i + half;
                /* BUTTERFLY */
            }
        }
    }
}

int main(void)
{
    for (int n = 0; n < N; n++) {
        re[n] = sinf(2 * PI * 5 * n / N) + 0.5f * sinf(2 * PI * 12 * n / N);
        im[n] = 0;
    }
    fft();
    for (int k = 0; k <= N / 2; k++)
        printf("%d %.4f\\n", k, 2 * sqrtf(re[k] * re[k] + im[k] * im[k]) / N);
    return 0;
}
`;
const C_BUTTERFLY = `float tr = re[j] * c - im[j] * s;
                float ti = re[j] * s + im[j] * c;
                re[j] = re[i] - tr;
                im[j] = im[i] - ti;
                re[i] += tr;
                im[i] += ti;`;

/** a program printed "k value" lines: are the bins right? */
export function binsAre(r, want, tol = 0.01) {
  if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
  if (r.error) return r.error;
  const got = new Map(r.bins || []);
  if (got.size < 8) return 'I expected lines like "5 1.0000": a bin number and its level, one per line.';
  for (const [k, v] of Object.entries(want)) if (!near(got.get(+k) ?? -1, v, tol)) return `Bin ${k} says ${fmt(got.get(+k))}; it should be about ${v}.`;
  for (const [k, v] of got) if (!(k in want) && Math.abs(v) > tol) return `Bin ${k} says ${fmt(v)}; it should be about 0.`;
  return true;
}

export const fftLesson = {
  id: 'fft', title: 'the FFT: halve it, again', minutes: 18, bench: 'lab',
  blurb: 'the fast Fourier transform: split in two, recurse, butterfly; then the same in C',
  steps: [
    {
      say: `<p>The <b>FFT</b> (fast Fourier transform) gives exactly the DFT's answer, much faster. The trick (Gauss
        scribbled it in 1805; Cooley and Tukey made it famous in 1965):</p>
        <ol><li>Split the samples into the even-numbered ones and the odd-numbered ones: two halves.</li>
        <li>Take the DFT of each half. How? The same trick again: split, split, until each piece is one sample long
        (and one sample's spectrum is itself). A function that calls itself like this is <b>recursive</b>.</li>
        <li>Glue the halves' spectra <code>E</code> and <code>O</code> back together:
        <pre>X[k]       = E[k] + w·O[k]\nX[k + N/2] = E[k] − w·O[k]</pre>
        <code>w</code> is the <b>twiddle</b>: an arrow of length 1 at angle −2πk/N. This pair of lines is called a
        <b>butterfly</b> (draw it and it looks like one).</li></ol>
        <p>N halves log₂N times (1024 → 10 levels), and each level does N small steps: N × log₂N instead of N × N.
        For 4096 samples: 49 thousand steps instead of 16.7 million.</p>`,
    },
    {
      say: `<p>The one new thing is multiplying two arrows. The rule, for (a, b) times (c, d):</p>
        <pre>(a·c − b·d,  a·d + b·c)</pre>
        <p>What it does: the lengths multiply and the angles add. Times a twiddle (length 1), the arrow just
        <b>turns</b>. So <code>w·O[k]</code> is "O[k], turned by the twiddle's angle".</p>`,
      task: `Write the butterfly: <code>tr, ti</code> = O[k] turned by (c, s), then the four lines that fill <code>Xr, Xi</code>. Bars at 5 and 12 again.`,
      code: FFT_GAP + FFT_TEST,
      check: r => agrees(r, 'fft', [8, 64, 1024].map((n, i) => ({ args: [noise(n, 10 + i)], test: spectrumIs(D.fft(noise(n, 10 + i)), 1e-6, `fft( ) of ${n} samples`) }))),
      hints: ['Complex multiply O[k] by (c, s): <code>let tr = O.re[k] * c - O.im[k] * s</code> and <code>let ti = O.re[k] * s + O.im[k] * c</code>',
        '<code>Xr[k] = E.re[k] + tr</code>, <code>Xi[k] = E.im[k] + ti</code>, and the same with minus into <code>k + N / 2</code>.'],
      solution: FFT + FFT_TEST,
    },
    {
      say: `<p>Now race them.</p>`,
      task: `Run it. Then make N 16384 and put <code>//</code> in front of the dft line (it would take a while).`,
      code: DFT + '\n' + FFT + `
let N = 4096
let x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * 30 * n / N)

let t0 = performance.now()
dft(x)
let t1 = performance.now()
fft(x)
let t2 = performance.now()
print('dft:', Math.round(t1 - t0), 'ms   fft:', Math.round(t2 - t1), 'ms')
`,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const N = r.vars.N;
        return N >= 16384 ? true : `N is ${N}: make it 16384 (and // the dft line).`;
      },
      solution: FFT + `
let N = 16384
let x = new Float64Array(N)
for (let n = 0; n < N; n++) x[n] = Math.sin(2 * Math.PI * 30 * n / N)

let t0 = performance.now()
// dft(x)
let t1 = performance.now()
fft(x)
let t2 = performance.now()
print('dft:', Math.round(t1 - t0), 'ms   fft:', Math.round(t2 - t1), 'ms')
`,
    },
    {
      quiz: { q: 'Why does this FFT want N to be a power of two (256, 512, 1024…)?', options: ['so it can keep halving all the way down to single samples', 'because sound cards like it', 'it doesn\'t: any N works'], answer: 0,
        why: 'Each level halves the list, and you can only halve evenly all the way down when N is 2 × 2 × 2… If you have 1000 samples, pad with zeros to 1024.' },
    },
    {
      bench: 'c', lang: 'c',
      say: `<p>Plug-ins do the same in C, and differently in two ways. No new lists (they'd be slow to make in the
        audio thread): everything happens <b>in place</b>, in the arrays <code>re</code> and <code>im</code>. And the
        splitting is done once, up front, by shuffling the samples into <b>bit-reversed</b> order: write each index in
        binary, read it backwards. Then blocks of 2 combine into 4, 4 into 8, up to N.</p>
        <p>Some C words: <code>float</code> is a number with a point, <code>int</code> a whole number; every
        instruction ends with <code>;</code>. <code>cosf</code>, <code>sinf</code>, <code>sqrtf</code> are the
        float versions. <code>len &lt;&lt;= 1</code> doubles <code>len</code>. <code>printf("%d %.4f\\n", ...)</code>
        prints a whole number, a number with 4 decimals, then a new line.</p>
        <p>Your Neurosonde has exactly this, in <code>RealFFTPortable</code>, for Windows and Linux (on the Mac it
        asks Apple's vDSP).</p>`,
      task: `Write the butterfly where it says <code>/* BUTTERFLY */</code>: turn <code>re[j], im[j]</code> by <code>(c, s)</code> into <code>tr, ti</code>; then <code>j</code> gets <code>i</code> minus it, <code>i</code> gets plus.`,
      code: C_FFT,
      check: r => binsAre(r, { 5: 1, 12: 0.5 }),
      hints: ['<code>float tr = re[j] * c - im[j] * s;</code> and <code>float ti = re[j] * s + im[j] * c;</code>',
        'Then <code>re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti;</code> (the j lines first: they need the old re[i]).'],
      solution: C_FFT.replace('/* BUTTERFLY */', C_BUTTERFLY),
    },
  ],
  outro: `You wrote an FFT, twice. From now on the lab lends you its own <code>fft(re, im)</code> and <code>ifft(re, im)</code> (the way back), plus <code>mags(X)</code>, the lengths of bins 0 to N/2.`,
};
