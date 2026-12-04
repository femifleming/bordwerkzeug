// spectra lessons 10-11: what Neurosonde 1.3 added. Microsound (Curtis Roads' book: grains, glissons, trainlets,
// FOF formant particles, Wishart's wavesets) and gain staging that never jumps (the 1.3 level matcher in
// ~/neural-instrument Source/dsp/Synths.h: per-engine memory, no boost on near-silence for more than 0.5 s,
// peak-aware, bursts back within 2 ms, a soft safety above |3|).
// The reference versions below have no page: the checks and node (tests/spectra.test.mjs) use them.
import * as D from './dsp.js';
import { ran, agrees, listIs, near, fmt } from './checks.js';

const SR = D.SR;

// ------------------------------------------------------------------ the reference maths

/** a Hann-windowed sine grain, ms long */
export function grain(freq, ms) {
  const len = Math.round(ms * SR / 1000), g = new Float64Array(len);
  for (let n = 0; n < len; n++) g[n] = (0.5 - 0.5 * Math.cos(2 * Math.PI * n / len)) * Math.sin(2 * Math.PI * freq * n / SR);
  return g;
}
/** one FOF grain: a decaying sinusoid at fc, bw hertz wide, with a 3 ms half-cosine attack, to -60 dB */
export function fofGrain(fc, bw) {
  const alpha = Math.PI * bw, tex = 0.003, len = Math.round(SR * 6.9 / alpha), g = new Float64Array(len);
  for (let n = 0; n < len; n++) {
    const t = n / SR;
    let env = Math.exp(-alpha * t);
    if (t < tex) env *= 0.5 - 0.5 * Math.cos(Math.PI * t / tex);
    g[n] = env * Math.sin(2 * Math.PI * fc * t);
  }
  return g;
}
/** a FOF grain at every period of f0 */
export function fofTrain(f0, fc, bw, seconds) {
  const x = new Float64Array(Math.round(seconds * SR)), g = fofGrain(fc, bw);
  for (let start = 0; start < x.length; start += SR / f0) {
    const s = Math.round(start);
    for (let i = 0; i < g.length && s + i < x.length; i++) x[s + i] += g[i];
  }
  return x;
}
/** where x crosses zero going up: the index of the first sample at or above zero after one below */
export function crossings(x) {
  const at = [];
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) at.push(i);
  return at;
}
/** Wishart's waveset time-stretch: every waveset twice */
export function stretch(x) {
  const at = crossings(x), out = [];
  for (let k = 0; k + 1 < at.length; k++) {
    const piece = x.slice(at[k], at[k + 1]);
    for (let r = 0; r < 2; r++) for (const v of piece) out.push(v);
  }
  return out;
}
/** waveset reversal: every waveset backwards, in its own place */
export function reverseSets(x) {
  const at = crossings(x), out = [];
  for (let k = 0; k + 1 < at.length; k++) {
    for (let i = at[k + 1] - 1; i >= at[k]; i--) out.push(x[i]);
  }
  return out;
}
/** level matching: a mean-square follower and a gain that glides, both about 150 ms, never more than x8 */
export function match(x, target) {
  const y = new Float64Array(x.length), a = 1 - Math.exp(-1 / (0.15 * SR));
  let ms = 0, g = 1;
  for (let n = 0; n < x.length; n++) {
    ms += a * (x[n] * x[n] - ms);
    const want = Math.min(8, target / Math.sqrt(ms + 1e-12));
    g += a * (want - g);
    y[n] = x[n] * g;
  }
  return y;
}
/** one correction (dB) per 10 ms block: no boost built on a layer 30 dB under for its first 0.5 s (50 blocks) */
export function corrections(levels, target) {
  let corr = 0, quiet = 0;
  const out = [];
  for (const L of levels) {
    let want = Math.max(-24, Math.min(18, target - L));
    if (L < target - 30) quiet += 1; else quiet = 0;
    if (L < target - 30 && quiet < 50) want = Math.min(want, corr);
    corr += (want - corr) * 0.1;
    out.push(corr);
  }
  return out;
}
/** Neurosonde 1.3's last word on a layer: itself up to |3|, then bending toward 3.9 */
export function safe(x) {
  const m = Math.abs(x);
  return m <= 3 ? x : Math.sign(x) * (3 + 0.9 * Math.tanh((m - 3) / 0.9));
}

const rms = (x, a = 0, b = x.length) => D.rms(x, a, b);

// ------------------------------------------------------------------ 10. microsound

const GRAIN = `function grain(freq, ms) {
  let len = Math.round(ms * SR / 1000)            // ms → samples
  let g = new Float64Array(len)
  for (let n = 0; n < len; n++) {
    let w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / len)     // the Hann window: 0, up to 1, back to 0
    g[n] = w * Math.sin(2 * Math.PI * freq * n / SR)
  }
  return g
}
`;
const CLOUD = `
// a cloud: 300 grains scattered over two seconds, pitches between 300 and 1500 Hz
let cloud = new Float64Array(2 * SR)
for (let k = 0; k < 300; k++) {
  let g = grain(300 + rand() * 1200, 20 + rand() * 40)
  let at = Math.floor(rand() * (cloud.length - g.length))
  for (let i = 0; i < g.length; i++) cloud[at + i] += 0.2 * g[i]
}
show(cloud)
play(cloud)
`;
const FOF_GRAIN = `function fofGrain(fc, bw) {
  let alpha = Math.PI * bw                        // how fast it dies: a wider formant dies faster
  let tex = 0.003                                 // the attack: 3 ms
  let len = Math.round(SR * 6.9 / alpha)          // until it is 60 dB down (e to the -6.9 is 1/1000)
  let g = new Float64Array(len)
  for (let n = 0; n < len; n++) {
    let t = n / SR                                // seconds since the grain began
    let env = Math.exp(-alpha * t)
    if (t < tex) env *= 0.5 - 0.5 * Math.cos(Math.PI * t / tex)   // a soft start instead of a click
    g[n] = env * Math.sin(2 * Math.PI * fc * t)
  }
  return g
}
`;
const FOF_TRAIN = `function fofTrain(f0, fc, bw, seconds) {
  let x = new Float64Array(Math.round(seconds * SR))
  let g = fofGrain(fc, bw)
  for (let start = 0; start < x.length; start += SR / f0) {     // one grain every period
    let s = Math.round(start)
    for (let i = 0; i < g.length && s + i < x.length; i++) x[s + i] += g[i]
  }
  return x
}
`;
const FOF_USE = `
// pitch 110 Hz, a formant at 700 Hz, 80 Hz wide
let x = fofTrain(110, 700, 80, 1)
show(x)
play(x.map(v => v * 0.3))

// a whole vowel "a": three formants on one pitch (remove the // to hear it)
// let a = fofTrain(110, 700, 80, 1), b = fofTrain(110, 1220, 90, 1), c = fofTrain(110, 2600, 120, 1)
// let ah = a.map((v, n) => 0.3 * v + 0.15 * b[n] + 0.06 * c[n]); show(ah); play(ah)
`;
const CROSSINGS = `function crossings(x) {
  let at = []
  for (let i = 1; i < x.length; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) at.push(i)
  }
  return at
}
`;
const CROSS_USE = `
let at = crossings(voice)
print(at.length, 'upward crossings; the first few:', at.slice(0, 6))
print('the first wavesets are', at[1] - at[0], at[2] - at[1], at[3] - at[2], at[4] - at[3], 'samples long')
print('one whole cycle of 196 Hz is', SR / 196, 'samples: a voice crosses zero several times a cycle')
`;
const STRETCH = `function stretch(x) {
  let at = crossings(x)
  let out = []
  for (let k = 0; k + 1 < at.length; k++) {
    let piece = x.slice(at[k], at[k + 1])         // waveset k: from one crossing up to (not including) the next
    for (let r = 0; r < 2; r++) {
      for (let v of piece) out.push(v)
    }
  }
  return out
}
`;
const STRETCH_USE = `
let y = stretch(tune)
print(tune.length, '→', y.length, 'samples')
show(y)
play(y)
// then try it on hit, or on voice
`;

/** amplitudes of harmonics 1..K of f0 in x (Hann-windowed, after the first 4000 samples) */
function harmonics(x, f0, K) {
  const out = [];
  for (let k = 1; k <= K; k++) out.push(D.level(x, k * f0, SR, 4000, x.length));
  return out;
}

export const microsound = {
  id: 'microsound', title: 'microsound: grains, formants and wavesets', minutes: 22, bench: 'lab',
  blurb: 'Curtis Roads\' Microsound by hand: grains and clouds, glissons and trainlets, FOF formants, Wishart\'s wavesets (Neurosonde 1.3\'s five new engines)',
  steps: [
    {
      say: `<p>Curtis Roads' <b>Microsound</b> is about the time scale under the note: sound particles too short to
        hear as events on their own. Pile thousands up and you get clouds, textures, voices.</p>
        <p>The particle is the <b>grain</b>: a short snippet, 1 to 100 ms (a millisecond, ms, is a thousandth of a
        second, 48 samples here), shaped by a <b>window</b> so it fades in and out. Without the window each grain would
        start and stop with a jump, and a jump is a click.</p>
        <p>Neurosonde 1.3 added five engines straight out of the book: <b>fof</b>, <b>glissons</b>, <b>trainlets</b>,
        <b>grainlets</b> and <b>wavesets</b>. This lesson builds the ideas behind three of them by hand.</p>`,
    },
    {
      say: `<p>A grain: a sine at <code>freq</code>, <code>ms</code> long, times a Hann window (you wrote that window in
        the windows lesson). <code>Math.round</code> turns the length into a whole number of samples.</p>
        <p>Below it a <b>cloud</b> sprinkles 300 of them at random times and pitches: granular synthesis in ten lines.</p>`,
      task: `Fill in the grain's window <code>w</code> and its sample <code>g[n]</code>. Then listen to the cloud.`,
      code: GRAIN.replace(`    let w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / len)     // the Hann window: 0, up to 1, back to 0
    g[n] = w * Math.sin(2 * Math.PI * freq * n / SR)
`, `    // your turn: w = the Hann window at n (0.5 - 0.5 cos(2π n / len)); g[n] = w times a sine at freq
`) + CLOUD,
      check: r => agrees(r, 'grain', [{ args: [1000, 20], test: g => {
        if (!D.isList(g) || g.length !== 960) return `grain(1000, 20) should be 960 samples (20 ms at 48000 a second); it gave ${g && g.length}.`;
        if (D.peakAbs(g) < 0.5) return 'grain(1000, 20) is (nearly) silent: g[n] should be the window times the sine.';
        if (Math.abs(g[1]) > 0.01 || Math.abs(g[959]) > 0.02) return `It starts or ends with a jump (g[1] = ${fmt(g[1])}, the last = ${fmt(g[959])}): multiply by the window.`;
        return listIs(grain(1000, 20), 1e-6, 'grain(1000, 20)')(g);
      } }]),
      hints: ['<code>let w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / len)</code>', '<code>g[n] = w * Math.sin(2 * Math.PI * freq * n / SR)</code>'],
      solution: GRAIN + CLOUD,
    },
    {
      say: `<p>Roads names many kinds of particle. Two that Neurosonde now plays:</p>
        <ul><li>A <b>glisson</b> is a grain with a pitch <i>glide</i> inside it: its frequency moves from one value to
        another while it lasts. Short ones chirp like birds; Neurosonde makes chirps at onsets and longer "tweets"
        as a voiced sound steadies.</li>
        <li>A <b>trainlet</b> is a grain made of an <b>impulse train</b>: a burst of clicks at a fixed rate, under a
        window. Its spectrum is a row of harmonics of the click rate, so a trainlet is a tiny buzzing note.</li></ul>
        <p>Every particle obeys one rule from the DFT lessons: <b>short in time means wide in frequency</b>. A 100 ms
        grain of 1000 Hz is clearly a pitch; a 2 ms one is a click with a colour.</p>`,
      quiz: { q: 'You shorten a 1000 Hz grain from 50 ms to 5 ms. Its spectrum…', options: ['spreads out: a wider hump around 1000 Hz', 'gets narrower: a purer 1000 Hz', 'moves up an octave'], answer: 0,
        why: 'Yes: fewer cycles pin the frequency down less. A grain about N samples long smears over roughly SR / N hertz: 20 Hz wide at 50 ms, 200 Hz at 5 ms.',
        wrong: { 1: 'The other way round: the longer the grain, the more cycles it has, and the sharper its pitch.', 2: 'The sine inside is still 1000 Hz; only the width around it changes.' } },
    },
    {
      say: `<p><b>FOF</b>, <i>Fonction d'Onde Formantique</i> (formant wave function; Xavier Rodet, IRCAM, for the
        CHANT singing synthesiser). A <b>formant</b> is a hump in a spectrum: the resonances of a throat that make an
        "a" sound different from an "o" at the same pitch.</p>
        <p>The trick: start one <b>decaying sinusoid</b> at the formant frequency <code>fc</code> on every pitch period.
        The repeats make the harmonics of <code>f0</code> (the pitch); the decaying sine's own shape is a hump around
        <code>fc</code>, so the harmonics near <code>fc</code> come out loud. A pitch and a formant, set apart.</p>
        <p>How fast it decays sets the formant's <b>bandwidth</b> (its width in hertz): <code>alpha = π × bw</code>. A quick
        decay is a wide, soft hump; a slow one a narrow, ringing one. The attack shapes the skirts. <code>Math.exp(v)</code>
        is e (2.718…) to the power v: <code>Math.exp(-alpha * t)</code> falls from 1 toward 0.</p>`,
      task: `Give the grain its decay (<code>env</code>), and fill the train: add <code>g</code> into <code>x</code> starting at <code>s</code>, once per period.`,
      code: FOF_GRAIN.replace('    let env = Math.exp(-alpha * t)\n', '    let env = 1                                   // your turn: e to the power (-alpha × t)\n')
        + '\n' + FOF_TRAIN.replace('    for (let i = 0; i < g.length && s + i < x.length; i++) x[s + i] += g[i]\n', '    // your turn: add every g[i] into x[s + i] (stop at the end of x)\n') + FOF_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const g = r.call('fofGrain', 1000, 100);
        if (g.error) return g.error;
        if (!D.isList(g.value) || g.value.length < 100) return 'fofGrain( ) should give back the grain: a list of samples.';
        const v = g.value, head = D.peakAbs(v.slice(0, 200)), tail = D.peakAbs(v.slice(v.length - 100));
        if (!(tail < head * 0.01)) return `The grain doesn't die away (its end is ${fmt(tail)}, its start ${fmt(head)}): env = Math.exp(-alpha * t).`;
        return agrees(r, 'fofTrain', [[100, 700, 80], [150, 1200, 100]].map(([f0, fc, bw]) => ({ args: [f0, fc, bw, 0.5], test: x => {
          if (!D.isList(x) || x.length !== 24000) return `fofTrain(${f0}, ${fc}, ${bw}, 0.5) should give back 24000 samples; it gave ${x && x.length}.`;
          if (D.peakAbs(x.slice(12000)) < 0.1) return `fofTrain(${f0}, ${fc}, ...) is silent halfway through: a grain on every period, all the way along.`;
          const h = harmonics(x, f0, 30), top = h.indexOf(Math.max(...h)) + 1;
          if (Math.abs(top * f0 - fc) > f0 / 2) return `With f0 ${f0} and a formant at ${fc} Hz, the loudest harmonic is at ${top * f0} Hz: the hump should sit at ${fc}.`;
          const between = D.level(x, fc + f0 / 2, SR, 4000, x.length);
          return between < h[top - 1] * 0.1 ? true : `Between the harmonics (${fc + f0 / 2} Hz) it's nearly as loud as on them: start a grain exactly every SR / f0 samples.`;
        } })));
      },
      hints: ['<code>let env = Math.exp(-alpha * t)</code>', 'The train: <code>for (let i = 0; i &lt; g.length && s + i &lt; x.length; i++) x[s + i] += g[i]</code>'],
      solution: FOF_GRAIN + '\n' + FOF_TRAIN + FOF_USE,
    },
    {
      say: `<p>Last, Trevor Wishart's <b>wavesets</b> (in <i>Audible Design</i>; Roads retells them). Cut a sound
        wherever it crosses zero going <b>up</b>: from below zero to zero or above. Each piece from one upward crossing
        to the next is a waveset: on a pure tone, exactly one cycle; on a voice or noise, wobbly pieces of every length.</p>
        <p>Then play with the pieces: repeat them, reverse them, leave some out. Neurosonde's wavesets engine does this to
        your live input, a dozen ways. First, find the cuts. <code>at.push(i)</code> adds <code>i</code> to the end of the
        list <code>at</code>; <code>&&</code> means "and".</p>`,
      task: `Write the test inside the loop: if the sample before <code>i</code> is below zero and sample <code>i</code> is zero or more, push <code>i</code>.`,
      code: CROSSINGS.replace('    if (x[i - 1] < 0 && x[i] >= 0) at.push(i)\n', '    // your turn: x[i - 1] below 0 and x[i] at or above 0? then at.push(i)\n') + CROSS_USE,
      check: r => {
        const sig = Float64Array.from({ length: 4800 }, (_, n) => Math.sin(2 * Math.PI * 200 * n / SR + 0.3) + 0.6 * Math.sin(2 * Math.PI * 330 * n / SR + 1.1));
        const zs = Float64Array.from([0.5, -1, 0, 0.2, -0.3, -0.1, 0.4, 0, -2, 1]);
        return agrees(r, 'crossings', [
          { args: [zs], test: v => (D.isList(v) && v.length === 3 && v[0] === 2 && v[1] === 6 && v[2] === 9 ? true
            : `crossings([0.5, -1, 0, 0.2, -0.3, -0.1, 0.4, 0, -2, 1]) should be [2, 6, 9] (a 0 right after a negative counts; a fall doesn't); it gave ${D.isList(v) ? '[' + Array.from(v).join(', ') + ']' : String(v)}.`) },
          { args: [sig], test: listIs(crossings(sig), 0, 'crossings( ) of a two-sine wobble') },
        ]);
      },
      hints: ['<code>if (x[i - 1] &lt; 0 && x[i] &gt;= 0) at.push(i)</code>'],
      solution: CROSSINGS + CROSS_USE,
    },
    {
      say: `<p>Wishart's simplest transformation, <b>waveset time-stretch</b>: play every waveset twice. The sound lasts
        twice as long; on a clean tone the pitch stays (each cycle is still the same length); on anything messier it
        grows strange, glassy edges, because the wobbly pieces repeat too. That's the charm.</p>
        <p><code>x.slice(a, b)</code> copies samples a to b − 1. <code>for (let v of piece)</code> walks through the
        piece one sample at a time, calling each one <code>v</code>.</p>`,
      task: `Inside the loop, push the piece onto <code>out</code> twice, so every waveset plays two times in a row.`,
      code: CROSSINGS + '\n' + STRETCH.replace(`    for (let r = 0; r < 2; r++) {
      for (let v of piece) out.push(v)
    }
`, `    // your turn: push every v of piece onto out, and then do it again
`) + STRETCH_USE,
      check: r => {
        const sig = Float64Array.from({ length: 3000 }, (_, n) => Math.sin(2 * Math.PI * 150 * n / SR + 0.7) + 0.5 * Math.sin(2 * Math.PI * 410 * n / SR));
        const at = crossings(sig), want = stretch(sig);
        return agrees(r, 'stretch', [{ args: [sig], test: v => {
          if (!D.isList(v)) return 'stretch( ) should give back the list out.';
          if (v.length !== want.length) return `This test sound has ${at.length - 1} wavesets, ${at[at.length - 1] - at[0]} samples between its first and last crossing, so twice over is ${want.length} samples; you gave ${v.length}.`;
          return listIs(want, 1e-9, 'stretch( )')(v);
        } }]);
      },
      hints: ['<code>for (let r = 0; r &lt; 2; r++) { for (let v of piece) out.push(v) }</code>'],
      solution: CROSSINGS + '\n' + STRETCH + STRETCH_USE,
    },
  ],
  outro: `Grains, formant particles, wavesets: the alphabet under Neurosonde 1.3's fof, glissons, trainlets and wavesets engines. Its fof engine finds up to five formants in what it hears and fires a grain per formant per period, exactly as yours does.`,
};

// ------------------------------------------------------------------ 11. gain staging

const MATCH = `function match(x, target) {
  let y = new Float64Array(x.length)
  let a = 1 - Math.exp(-1 / (0.15 * SR))         // how far to move each sample: about 150 ms to settle
  let ms = 0, g = 1
  for (let n = 0; n < x.length; n++) {
    ms += a * (x[n] * x[n] - ms)                  // the follower: the recent mean square
    let want = Math.min(8, target / Math.sqrt(ms + 1e-12))   // the gain that would hit the target (at most x8, +18 dB)
    g += a * (want - g)                           // the gain glides there
    y[n] = x[n] * g
  }
  return y
}
`;
const MATCH_USE = `
let quiet = tune.map(v => v * 0.1)               // the tune, 20 dB down
let y = match(quiet, 0.2)
print('rms before', Math.sqrt(quiet.reduce((s, v) => s + v * v, 0) / quiet.length))
print('rms after ', Math.sqrt(y.reduce((s, v) => s + v * v, 0) / y.length))
show(y)
play(y)
`;
const CORR = `function corrections(levels, target) {
  let corr = 0, quiet = 0                        // quiet: how many blocks in a row it's been 30 dB under
  let out = []
  for (let L of levels) {                        // one level (dB) every 10 ms block
    let want = Math.max(-24, Math.min(18, target - L))       // what would match it, within -24..+18 dB
    if (L < target - 30) quiet += 1; else quiet = 0
    if (L < target - 30 && quiet < 50) want = Math.min(want, corr)   // ringing out: build no boost (for 0.5 s)
    corr += (want - corr) * 0.1                  // glide a tenth of the way each block
    out.push(corr)
  }
  return out
}
`;
const CORR_USE = `
// a struck engine: loud for 0.2 s, then ringing out 40 dB under the input for 1.5 s
let levels = []
for (let b = 0; b < 20; b++) levels.push(-20)
for (let b = 0; b < 150; b++) levels.push(-60)
let c = corrections(levels, -20)
print('correction after 0.3 s:', c[30], 'dB; after 1.6 s:', c[160], 'dB')
show(c, { spectrum: false })
`;
const SAFE = `function safe(x) {
  let m = Math.abs(x)
  if (m <= 3) return x
  return Math.sign(x) * (3 + 0.9 * Math.tanh((m - 3) / 0.9))
}
`;
const SAFE_USE = `
function loudest(s) {
  let m = 0
  for (let v of s) m = Math.max(m, Math.abs(v))
  return m
}

// a tune with a burst, six times too loud
let burst = n => n > 40000 && n < 42000
let x = tune.map((v, n) => v * (burst(n) ? 12 : 2))
let y = x.map(safe)
print('loudest before', loudest(x), 'after', loudest(y))
show(y)
play(y.map(v => v * 0.25))
`;

export const gainStaging = {
  id: 'gainstage', title: 'gain staging that never jumps', minutes: 20, bench: 'lab',
  blurb: 'level matching the Neurosonde 1.3 way: a follower and a gliding gain, memory per engine, no boost on silence, peaks, bursts, a soft safety',
  steps: [
    {
      say: `<p>Neurosonde has 34 engines, and each has its own idea of loud: a FOF voice whispers, a chaotic Lorenz
        oscillator roars. So every layer is <b>level matched</b>: measure how loud it is, compare with how loud your
        input is, and steer a correction gain so the layer sits where the input does.</p>
        <p>Corrections are in <b>decibels</b> (dB): <code>20 × log10(ratio)</code> of two amplitudes. +6 dB is about ×2,
        +20 dB is ×10, −20 dB is ×0.1. Adding dB is multiplying gains.</p>
        <p>In 1.2 this went wrong in a few ways: switching engines could jump <b>+31 dB</b> in 100 ms, a quiet layer
        built up boost and let its next strike out far too loud. Version 1.3's rules, one at a time.</p>`,
    },
    {
      say: `<p>Rule one: measure gently, move gently. <b>RMS</b> (root mean square) is the usual loudness: the average
        of the squared samples, then its square root. A <b>follower</b> keeps a running average with a
        <b>one-pole</b> smoother: <code>v += a * (input - v)</code> moves v a small fraction <code>a</code> of the way
        toward the input every sample, like a CSS <code>transition</code> easing toward its target.</p>
        <p>Here both the mean square and the gain glide with about 150 ms of lag, the time Neurosonde 1.3 spends
        measuring an engine it has just switched to (after that it follows more slowly: 300 ms up, 100 ms down).</p>`,
      task: `Write the two glides: the follower <code>ms</code> toward <code>x[n] * x[n]</code>, and the gain <code>g</code> toward <code>want</code>.`,
      code: MATCH.replace('    ms += a * (x[n] * x[n] - ms)                  // the follower: the recent mean square\n', '    // your turn: ms moves a of the way toward x[n] * x[n]\n')
        .replace('    g += a * (want - g)                           // the gain glides there\n', '    // your turn: g moves a of the way toward want\n') + MATCH_USE,
      check: r => {
        const sine = Float64Array.from({ length: 2 * SR }, (_, n) => 0.05 * Math.sin(2 * Math.PI * 220 * n / SR));
        const jump = Float64Array.from({ length: SR }, (_, n) => (n < SR / 2 ? 0.05 : 0.4) * Math.sin(2 * Math.PI * 220 * n / SR));
        return agrees(r, 'match', [
          { args: [sine, 0.2], test: y => {
            if (!D.isList(y) || y.length !== sine.length) return 'match( ) should give back y, as long as x.';
            const end = rms(y, 1.5 * SR);
            return near(end, 0.2, 0.02) ? true : `A quiet sine matched to 0.2 settles at an rms of ${fmt(end)}: does ms follow x[n] * x[n], and g follow want?`;
          } },
          { args: [jump, 0.2], test: y => {
            if (!D.isList(y)) return 'match( ) should give back y.';
            const first = D.peakAbs(y.slice(SR / 2, SR / 2 + 240)) / 0.4;
            if (first < 2) return `When the input jumps 18 dB the gain came down in the same instant: let ms and g both glide (v += a * (target - v)).`;
            return listIs(match(jump, 0.2), 1e-6, 'match( )')(y);
          } },
        ]);
      },
      hints: ['<code>ms += a * (x[n] * x[n] - ms)</code>', '<code>g += a * (want - g)</code>'],
      solution: MATCH + MATCH_USE,
    },
    {
      say: `<p>Rule two: <b>remember each engine's own correction</b>. A quiet engine might need +18 dB. In 1.2, when you
        switched that layer to a loud engine, the new engine inherited the old +18 dB and only slid back down as the
        follower caught up: measured, a +31 dB jump in 100 ms, then 300 ms of sliding.</p>
        <p>1.3 keeps a little table per layer, one slot per engine. Leaving an engine writes its correction in its
        slot; arriving takes the new engine's own slot (or starts 12 dB down if it has never played), and measures it
        fast for 150 ms. Like a <code>localStorage</code> entry per engine, instead of one shared variable.</p>`,
      quiz: { q: 'A layer plays engine A at +15 dB of correction, switches to B (last heard at −4 dB), then back to A. What does A start with?',
        options: ['+15 dB: its own remembered correction', '−4 dB: whatever the layer had last', '0 dB: everything starts flat'], answer: 0,
        why: 'Yes: the slot for A still holds +15, so A comes back where it was, and B never saw A\'s boost either.',
        wrong: { 1: 'That is the 1.2 behaviour, and the reason for the jumps: one engine\'s correction landing on another.', 2: 'Starting flat would be safer than inheriting, but A would then be 15 dB too quiet and swell up; the memory gets it right at once.' } },
    },
    {
      say: `<p>Rule three: <b>don't build boost on near-silence</b>. A struck engine (modal, membrane) rings out after a
        hit and gets very quiet. A matcher sees "far too quiet!" and turns it up and up; the next strike then comes out
        up to 31 dB too loud.</p>
        <p>So while a layer is more than 30 dB under its target, the correction may fall but not rise:
        <code>want = Math.min(want, corr)</code>. But only for <b>0.5 s</b>: a layer that stays that quiet is genuinely
        quiet, not ringing out, and gets matched after all. Blocks here are 10 ms, so 0.5 s is 50 blocks.
        <code>a; else b</code> after an <code>if</code> means "otherwise do b".</p>`,
      task: `Add the two lines: count the quiet blocks (or reset to 0), then hold the boost back while it's been quiet for fewer than 50.`,
      code: CORR.replace(`    if (L < target - 30) quiet += 1; else quiet = 0
    if (L < target - 30 && quiet < 50) want = Math.min(want, corr)   // ringing out: build no boost (for 0.5 s)
`, `    // your turn: 30 dB under the target? quiet goes up by 1; else back to 0
    // your turn: still that quiet, for fewer than 50 blocks? then want is at most corr
`) + CORR_USE,
      check: r => {
        const ring = [...Array(20).fill(-20), ...Array(150).fill(-60)];
        const short = [...Array(20).fill(-20), ...Array(30).fill(-60), ...Array(30).fill(-20)];
        return agrees(r, 'corrections', [
          { args: [ring, -20], test: c => {
            if (!D.isList(c) || c.length !== ring.length) return 'corrections( ) should give back one number per block.';
            const early = Math.max(...c.slice(20, 69));
            if (early > 1e-6) return `It built up ${fmt(early)} dB of boost during the first half second of ringing out: hold want at most corr while quiet &lt; 50.`;
            if (!(c[169] > 10)) return `After 1.5 s that quiet it should be matched after all (toward +18 dB); it's at ${fmt(c[169])} dB. Is quiet reset only when the level comes back?`;
            return listIs(corrections(ring, -20), 1e-9, 'corrections( )')(c);
          } },
          { args: [short, -20], test: listIs(corrections(short, -20), 1e-9, 'corrections( ) of a short ring-out') },
        ]);
      },
      hints: ['<code>if (L &lt; target - 30) quiet += 1; else quiet = 0</code>', '<code>if (L &lt; target - 30 && quiet &lt; 50) want = Math.min(want, corr)</code>'],
      solution: CORR + CORR_USE,
    },
    {
      say: `<p>Two more rules, in words (they're in <code>Source/dsp/Synths.h</code> in your Neurosonde folder):</p>
        <ul><li><b>Cap by peaks, not just RMS.</b> A sparse, spiky layer (grainlets, a struck engine) has a quiet
        average and tall peaks. Matching its average lifts the peaks too far. So the matcher also holds each layer's
        recent peak, and the correction may never lift it past 3.5: <code>maxDb = 20 × log10(3.5 / peak)</code>.</li>
        <li><b>Take back bursts within 2 ms.</b> If a layer itself jumps 6 dB or more in one block and lands more than 6 dB
        over the target, the extra boost is removed at once, ramped over 2 ms (96 samples). Gliding across the whole
        block let the strike's start through at the old gain; a hard step would click.</li></ul>`,
      quiz: { q: 'Why ramp the burst correction over 2 ms instead of changing the gain in a single sample?',
        options: ['a sudden step in gain is itself a click', 'it is cheaper to compute', 'the ear can\'t hear anything under 2 ms'], answer: 0,
        why: 'Right: multiplying by a gain that jumps puts a corner in the wave, and corners are wide-band clicks (short in time, wide in frequency, like the grains). 2 ms is quick enough to catch the strike and smooth enough not to click.' },
    },
    {
      say: `<p>The last word on every layer: a <b>soft safety</b>. The gain glides into each block from the last one, so a
        burst at a block's very start can meet the old, higher gain. After everything else, each sample goes through a
        curve that leaves it alone up to 3 and above that bends toward 3.9, never reaching 4:</p>
        <pre>|x| ≤ 3:  safe(x) = x
|x| > 3:  safe(x) = sign(x) · (3 + 0.9 ·
                    tanh((|x| − 3) / 0.9))</pre>
        <p><code>Math.tanh</code> rises from 0 like a straight line and flattens toward 1; <code>Math.sign(x)</code> is
        1 or −1, keeping the side. Scaling by 0.9 inside and out makes it leave 3 at the same slope as the straight line,
        so there's no kink. Normal levels never get near it.</p>`,
      task: `Write <code>safe(x)</code>: itself up to 3 either way, the bent curve above.`,
      code: `function safe(x) {
  let m = Math.abs(x)
  // your turn: if m is 3 or less, give back x; else sign(x) times (3 + 0.9 tanh((m - 3) / 0.9))
  return x
}
` + SAFE_USE,
      check: r => agrees(r, 'safe', [{ args: [0], test: () => {
        const f = v => { const o = r.call('safe', v); if (o.error) throw new Error(o.error); return o.value; };
        try {
          for (const v of [-3, -2.5, -1, -0.2, 0, 0.7, 2, 2.999, 3]) if (!near(f(v), v, 1e-12)) return `safe(${v}) should be ${v} itself; it gave ${fmt(f(v))}.`;
          if (!near(f(3 + 1e-6), 3, 1e-5) || !near(f(-3 - 1e-6), -3, 1e-5)) return `Just above 3 it should still be about 3 (no step): safe(3.000001) gave ${fmt(f(3 + 1e-6))}.`;
          const slope = (f(3.001) - f(3)) / 0.001;
          if (!near(slope, 1, 0.01)) return `It leaves 3 at a slope of ${fmt(slope)}; the 0.9 inside and outside the tanh make it 1 (no kink).`;
          let last = -Infinity;
          for (let v = -40; v <= 40; v += 0.01) { const y = f(v); if (!(y >= last)) return `It goes down somewhere near ${fmt(v)}: it should only ever rise.`; last = y; }
          for (const v of [3.5, 5, 10, 100, 1e6]) {
            const y = f(v);
            if (!(y <= 3.9 && y > 3)) return `safe(${v}) gave ${fmt(y)}: above 3 it should stay between 3 and 3.9.`;
            if (!near(f(-v), -y, 1e-12)) return `safe(${-v}) should be minus safe(${v}): keep the side with Math.sign(x).`;
          }
          if (!near(f(5), safe(5), 1e-12)) return `safe(5) should be ${fmt(safe(5))}; it gave ${fmt(f(5))}.`;
        } catch (e) { return e.message; }
        return true;
      } }]),
      hints: ['<code>if (m &lt;= 3) return x</code>', '<code>return Math.sign(x) * (3 + 0.9 * Math.tanh((m - 3) / 0.9))</code>'],
      solution: SAFE + SAFE_USE,
    },
  ],
  outro: `A follower, a gliding gain, a memory per engine, patience with silence, an eye on peaks, a 2 ms catch and a soft net: that's how Neurosonde 1.3 keeps 34 engines level without a single jump. The same recipe fits any auto-gain you build.`,
};

// ------------------------------------------------------------------ a puzzle

const REVERSE = `function reverseSets(x) {
  let at = crossings(x)
  let out = []
  for (let k = 0; k + 1 < at.length; k++) {
    for (let i = at[k + 1] - 1; i >= at[k]; i--) out.push(x[i])
  }
  return out
}
`;
const REVERSE_USE = `
let y = reverseSets(voice)
show(y)
play(y)
`;

export const wavesetPuzzle = { id: 'spectra-wavesets', title: 'wavesets backwards', bench: 'lab', lang: 'spectra',
  say: `<p>Another of Wishart's waveset games: <b>reversal</b>. Keep the wavesets in their order, but play each one
    backwards. A pure tone hardly changes (a sine cycle backwards is a sine cycle); a voice turns raspy and strange.</p>
    <p>A loop can count down: <code>for (let i = b - 1; i &gt;= a; i--)</code> visits b − 1, b − 2, … down to a.</p>`,
  task: 'Fill in <code>reverseSets</code>: for each waveset, push its samples onto <code>out</code> from last to first.',
  code: CROSSINGS + '\n' + REVERSE.replace('    for (let i = at[k + 1] - 1; i >= at[k]; i--) out.push(x[i])\n', '    // your turn: waveset k runs from at[k] up to at[k + 1] - 1; push it last sample first\n') + REVERSE_USE,
  check: r => {
    const sig = Float64Array.from({ length: 2400 }, (_, n) => Math.sin(2 * Math.PI * 170 * n / SR + 0.4) + 0.7 * Math.sin(2 * Math.PI * 520 * n / SR));
    const ramp = Float64Array.from([-1, 1, 2, 3, -1, 5, 6, -2, 0]);
    return agrees(r, 'reverseSets', [
      { args: [ramp], test: v => (D.isList(v) && Array.from(v).join(',') === '-1,3,2,1,-2,6,5' ? true
        : `reverseSets([-1, 1, 2, 3, -1, 5, 6, -2, 0]) should be [-1, 3, 2, 1, -2, 6, 5] (wavesets [1, 2, 3, -1] and [5, 6, -2], each backwards); it gave ${D.isList(v) ? '[' + Array.from(v).join(', ') + ']' : String(v)}.`) },
      { args: [sig], test: listIs(reverseSets(sig), 1e-12, 'reverseSets( )') },
    ]);
  },
  hints: ['Count down inside: <code>for (let i = at[k + 1] - 1; i &gt;= at[k]; i--) out.push(x[i])</code>'],
  solution: CROSSINGS + '\n' + REVERSE + REVERSE_USE,
};
