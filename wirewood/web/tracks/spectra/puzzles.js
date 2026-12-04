// spectra's puzzles (today's patch): small, self-contained, each with a solution that passes
import * as D from './dsp.js';
import { ran, agrees, spectrumIs, noise, near, fmt } from './checks.js';
import { PHONE } from './lab.js';
import { binsAre } from './lessons1.js';

const SR = D.SR;

const C_DFT = `#include "wirewood.h"
#define N 32

int main(void)
{
    float x[N];
    for (int n = 0; n < N; n++)
        x[n] = sinf(2 * PI * 3 * n / N) + 0.5f * cosf(2 * PI * 7 * n / N);

    for (int k = 0; k <= N / 2; k++) {
        float re = 0, im = 0;
        /* your turn: the two sums over n */
        printf("%d %.4f\\n", k, 2 * sqrtf(re * re + im * im) / N);
    }
    return 0;
}
`;

export const puzzles = [
  { id: 'spectra-chord', title: 'the mystery chord', bench: 'lab', lang: 'spectra',
    say: `<p><code>mystery</code> is one second of three plain sines: a chord. Find its notes.</p>
      <p>MIDI note numbers: 69 is A 440, each 1 is a semitone, so a frequency <code>f</code> is note
      <code>69 + 12 * Math.log2(f / 440)</code>. The lab's <code>peaks(m, 3)</code> gives the three loudest peak bins.</p>`,
    task: 'Set <code>notes</code> to the three MIDI numbers, lowest first.',
    code: `let N = 65536                       // bins 0.73 Hz apart: fine enough to tell semitones apart down low
let padded = new Float64Array(N)
padded.set(mystery)                 // the rest stays zero
let m = mags(fft(padded))
spectrum(m, { N: N, top: 600 })

let notes = []
print(notes)
`,
    check: r => {
      const bad = ran(r); if (bad) return bad;
      const n = r.vars.notes;
      if (!Array.isArray(n) || n.length !== 3) return 'notes should be a list of three numbers.';
      return n.map(Math.round).join(',') === D.MYSTERY.join(',') ? true : `${n.join(', ')} isn't it yet (lowest first, whole numbers).`;
    },
    hints: ['A bin k is <code>k * SR / N</code> hertz.', '<code>peaks(m, 3).map(k => Math.round(69 + 12 * Math.log2(k * SR / N / 440)))</code>, then <code>.sort((a, b) => a - b)</code>.'],
    solution: `let N = 65536
let padded = new Float64Array(N)
padded.set(mystery)
let m = mags(fft(padded))
spectrum(m, { N: N, top: 600 })

let notes = peaks(m, 3).map(k => Math.round(69 + 12 * Math.log2(k * SR / N / 440))).sort((a, b) => a - b)
print(notes)
` },

  { id: 'spectra-phone', title: 'touch tones', bench: 'lab', lang: 'spectra',
    say: `<p>A phone keypad sends two sines per key: one for its row (697, 770, 852, 941 Hz) and one for its column
      (1209, 1336, 1477, 1633 Hz). <code>phone</code> is ten keys, each a 0.1 s tone then 0.05 s of quiet.</p>
      <p>The keys row by row: <code>'123A456B789C*0#D'</code>. Row r, column c is key <code>r * 4 + c</code>.</p>`,
    task: 'Decode it: set <code>digits</code> to the keys, as text. <code>strength(x, freq)</code> is lent.',
    code: `let rows = [697, 770, 852, 941], cols = [1209, 1336, 1477, 1633]
let keys = '123A456B789C*0#D'
let per = 0.15 * SR, on = 0.1 * SR
let digits = ''

// your turn: for each key's tone, find the strongest row and column

print(digits)
play(phone)
`,
    check: r => { const bad = ran(r); if (bad) return bad; return r.vars.digits === PHONE ? true : `digits is "${r.vars.digits}"; not yet.`; },
    hints: ['<code>for (let s = 0; s + on &lt;= phone.length; s += per) { let tone = phone.slice(s, s + on) ... }</code>', 'Keep the index of the loudest row and column, then <code>digits += keys[r * 4 + c]</code>.'],
    solution: `let rows = [697, 770, 852, 941], cols = [1209, 1336, 1477, 1633]
let keys = '123A456B789C*0#D'
let per = 0.15 * SR, on = 0.1 * SR
let digits = ''

for (let s = 0; s + on <= phone.length; s += per) {
  let tone = phone.slice(s, s + on)
  let r = 0, c = 0
  for (let i = 1; i < 4; i++) {
    if (strength(tone, rows[i]) > strength(tone, rows[r])) r = i
    if (strength(tone, cols[i]) > strength(tone, cols[c])) c = i
  }
  digits += keys[r * 4 + c]
}

print(digits)
play(phone)
` },

  { id: 'spectra-ifft', title: 'the way back', bench: 'lab', lang: 'spectra',
    say: `<p>The inverse FFT turns a spectrum back into samples. You don't need a new algorithm: flip the arrows
      (negate <code>im</code>), run the ordinary <code>fft</code>, flip them again, and divide everything by N.</p>`,
    task: 'Write <code>myIfft(re, im)</code> using the lent <code>fft</code>. It should give back <code>{ re, im }</code>.',
    code: `function myIfft(re, im) {
  let N = re.length
  // your turn
}

let X = fft([1, 2, 3, 4, 0, 0, 0, 0])
print(myIfft(X.re, X.im).re)       // should be 1 2 3 4 0 0 0 0 again
`,
    check: r => agrees(r, 'myIfft', [16, 256].map((n, i) => {
      const X = D.fft(noise(n, 30 + i), noise(n, 40 + i));
      return { args: [X.re, X.im], test: spectrumIs({ re: noise(n, 30 + i), im: noise(n, 40 + i) }, 1e-9, 'myIfft( )') };
    })),
    hints: ['<code>let X = fft(re, im.map(v => -v))</code>', 'then <code>return { re: X.re.map(v => v / N), im: X.im.map(v => -v / N) }</code>'],
    solution: `function myIfft(re, im) {
  let N = re.length
  let X = fft(re, im.map(v => -v))
  return { re: X.re.map(v => v / N), im: X.im.map(v => -v / N) }
}

let X = fft([1, 2, 3, 4, 0, 0, 0, 0])
print(myIfft(X.re, X.im).re)
` },

  { id: 'spectra-centroid', title: 'how bright?', bench: 'lab', lang: 'spectra',
    say: `<p>The <b>spectral centroid</b> is a spectrum's balance point: the average frequency, each bin weighted by its
      magnitude. High means bright. It's one of the eight numbers Neurosonde measures every 10 ms.</p>
      <pre>centroid = Σ (frequency of bin k × m[k]) / Σ m[k]</pre>`,
    task: 'Write <code>centroid(m, N, sr)</code>, then set <code>brighter</code> to <code>\'hit\'</code> or <code>\'voice\'</code>.',
    code: `function centroid(m, N, sr) {
  return 0    // your turn
}

function frameOf(x, start) {
  let w = hann(4096), f = new Float64Array(4096)
  for (let n = 0; n < 4096; n++) f[n] = (x[start + n] || 0) * w[n]
  return mags(fft(f))
}
let a = centroid(frameOf(hit, 0), 4096, SR)
let b = centroid(frameOf(voice, 24000), 4096, SR)
print('hit', a, 'voice', b)
let brighter = '?'
`,
    check: r => {
      const m = D.mags(D.fft(noise(1024, 50))), m2 = D.stft(D.vowel(), 2048, 2048)[10];
      const c = agrees(r, 'centroid', [
        { args: [m, 1024, SR], test: v => near(v, D.centroid(m, 1024, SR), 1e-6 * SR) ? true : `centroid( ) of some noise gave ${fmt(v)}; it should be ${fmt(D.centroid(m, 1024, SR))}.` },
        { args: [m2, 2048, SR], test: v => near(v, D.centroid(m2, 2048, SR), 1e-6 * SR) ? true : `centroid( ) of the vowel gave ${fmt(v)}; it should be ${fmt(D.centroid(m2, 2048, SR))}.` },
      ]);
      if (c !== true) return c;
      return r.vars.brighter === 'voice' ? true : 'centroid works; now set brighter to the one with the higher centroid.';
    },
    hints: ['Two sums in one loop: <code>top += k * sr / N * m[k]</code> and <code>bottom += m[k]</code>.', 'Give back <code>top / bottom</code> (or 0 if bottom is 0).'],
    solution: `function centroid(m, N, sr) {
  let top = 0, bottom = 0
  for (let k = 0; k < m.length; k++) {
    top += k * sr / N * m[k]
    bottom += m[k]
  }
  return bottom > 0 ? top / bottom : 0
}

function frameOf(x, start) {
  let w = hann(4096), f = new Float64Array(4096)
  for (let n = 0; n < 4096; n++) f[n] = (x[start + n] || 0) * w[n]
  return mags(fft(f))
}
let a = centroid(frameOf(hit, 0), 4096, SR)
let b = centroid(frameOf(voice, 24000), 4096, SR)
print('hit', a, 'voice', b)
let brighter = a > b ? 'hit' : 'voice'
` },

  { id: 'spectra-cdft', title: 'a DFT in C', bench: 'c', lang: 'c',
    say: `<p>The DFT, in C this time. The signal has 3 cycles at level 1 and 7 cycles at 0.5 (as a cosine: the
      <code>im</code> sum alone would miss it).</p>`,
    task: 'Write the two sums over <code>n</code> so it prints 1.0000 at bin 3 and 0.5000 at bin 7.',
    code: C_DFT,
    check: r => binsAre(r, { 3: 1, 7: 0.5 }),
    hints: ['<code>for (int n = 0; n &lt; N; n++) { float a = 2 * PI * k * n / N; re += x[n] * cosf(a); im -= x[n] * sinf(a); }</code>'],
    solution: C_DFT.replace('        /* your turn: the two sums over n */', `        for (int n = 0; n < N; n++) {
            float a = 2 * PI * k * n / N;
            re += x[n] * cosf(a);
            im -= x[n] * sinf(a);
        }`) },
];
