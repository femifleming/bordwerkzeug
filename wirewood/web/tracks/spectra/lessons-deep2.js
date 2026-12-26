// spectra, going deep: biquads by formula (the cookbook low-pass and bell, steeper slopes from two in a row, memory
// between blocks, one in C), then sound as sines plus noise (peaks between the bins, tracks, an oscillator bank, the rest).
// The reference maths is in deep.js; node runs every JavaScript step in tests/spectra.test.mjs.
import * as D from './dsp.js';
import * as P from './deep.js';
import { ran, agrees, listIs, noise, near, fmt, gap, dbOf } from './checks.js';

const SR = D.SR;
const gainDb = (q, f) => dbOf(P.response(q.b, q.a, f).mag);
const isBiquad = q => q && D.isList(q.b) && D.isList(q.a) && q.b.length === 3 && q.a.length === 3;

// ------------------------------------------------------------------ biquads by formula

const LOWPASS = `function lowpass(f0, Q) {
  let w = 2 * Math.PI * f0 / SR
  let c = Math.cos(w)
  let alpha = Math.sin(w) / (2 * Q)
  let b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
  let a = [1 + alpha, -2 * c, 1 - alpha]
  // a[0] has to be 1: divide all six by it
  let a0 = a[0]
  return { b: b.map(v => v / a0), a: a.map(v => v / a0) }
}
`;
const LOWPASS_USE = `
let q = lowpass(1000, 0.707)
zplane(q.b, q.a)
curve(q.b, q.a, { top: 8000 })
for (let f of [100, 1000, 2000, 4000, 8000]) {
  print(f, 'Hz:', db(response(q.b, q.a, f).mag), 'dB')
}
let sharp = lowpass(1000, 5)
let peak = response(sharp.b, sharp.a, 1000).mag
print('with Q 5, the gain at 1000 Hz is', peak)
`;
const STEEP = `function steep(x, fc) {
  let one = lowpass(fc, 0.541)
  let two = lowpass(fc, 1.307)
  let y = filter(one.b, one.a, x)
  return filter(two.b, two.a, y)
}
`;
const STEEP_USE = `
// a click holds every frequency at the same level, so the
// spectrum of what comes out is the response
let click = new Float64Array(8192)
click[0] = 1
let m = mags(fft(steep(click, 1000)))
spectrum(m, { top: 8000 })
for (let f of [1000, 2000, 4000]) {
  print(f, 'Hz:', db(m[Math.round(f * 8192 / SR)]), 'dB')
}
`;
const PEAKING = `function peaking(f0, Q, gain) {
  let w = 2 * Math.PI * f0 / SR
  let c = Math.cos(w)
  let alpha = Math.sin(w) / (2 * Q)
  let A = Math.pow(10, gain / 40)  // half the dB, as a ratio
  let b = [1 + alpha * A, -2 * c, 1 - alpha * A]
  let a = [1 + alpha / A, -2 * c, 1 - alpha / A]
  let a0 = a[0]
  return { b: b.map(v => v / a0), a: a.map(v => v / a0) }
}
`;
const PEAKING_USE = `
let up = peaking(2000, 1, 6)
let down = peaking(2000, 1, -6)
zplane(up.b, up.a)
curve(up.b, up.a, { top: 12000 })
for (let f of [100, 1000, 2000, 4000]) {
  print(f, 'Hz:', db(response(up.b, up.a, f).mag), 'dB')
}
// up 6, then down 6: is anything left of the change?
let y = filter(up.b, up.a, voice)
let z = filter(down.b, down.a, y)
let worst = 0
for (let n = 0; n < z.length; n++) {
  worst = Math.max(worst, Math.abs(z[n] - voice[n]))
}
print('the biggest difference after both:', worst)
`;
const BIQUAD = `function biquad(q) {
  let b = q.b, a = q.a
  let s1 = 0, s2 = 0  // the filter's memory
  return function (x) {
    let y = new Float64Array(x.length)
    for (let n = 0; n < x.length; n++) {
      let v = b[0] * x[n] + s1
      s1 = b[1] * x[n] - a[1] * v + s2
      s2 = b[2] * x[n] - a[2] * v
      y[n] = v
    }
    return y
  }
}
`;
const BIQUAD_USE = `
let q = lowpass(300, 0.707)
let run = biquad(q)
let whole = filter(q.b, q.a, tune)
let out = new Float64Array(tune.length)
for (let at = 0; at < tune.length; at += 128) {
  out.set(run(tune.slice(at, at + 128)), at)
}
let worst = 0
for (let n = 0; n < out.length; n++) {
  worst = Math.max(worst, Math.abs(out[n] - whole[n]))
}
print('blocks of 128 against one long run:', worst)
show(out.slice(4000, 5200))
play(out)
`;
const C_BIQUAD = `#include "wirewood.h"

static float b0, b1, b2, a1, a2;   /* the five numbers */
static float s1 = 0, s2 = 0;       /* the memory */

/* the cookbook low-pass */
static void lowpass(float f0, float Q)
{
    float w = 2 * PI * f0 / SR;
    float c = cosf(w), alpha = sinf(w) / (2 * Q);
    float a0 = 1 + alpha;
    b0 = (1 - c) / 2 / a0;
    b1 = (1 - c) / a0;
    b2 = b0;
    a1 = -2 * c / a0;
    a2 = (1 - alpha) / a0;
}

float sound(long n)
{
    if (n == 0) lowpass(800, 4);
    /* a buzz at 110 Hz: every harmonic is in it */
    float x = 0.2f * (2 * fmodf(n * 110.0f / SR, 1) - 1);
    float v = x;
    /* BIQUAD */
    return v;
}
`;
const C_BIQUAD_LINES = `v = b0 * x + s1;
    s1 = b1 * x - a1 * v + s2;
    s2 = b2 * x - a2 * v;`;

/** what the C step should sound like: the same buzz through the same filter, for the check */
export function buzzThrough(q, len = SR) {
  const x = Float64Array.from({ length: len }, (_, n) => 0.2 * (2 * ((n * 110 / SR) % 1) - 1));
  return q ? P.filter(q.b, q.a, x) : x;
}
/** the C step's check, on samples (so node can test it without a compiler) */
export function buzzCheck(x, sr = SR) {
  if (!x || x.length < 0.5 * sr) return 'No sound came back.';
  for (let i = 0; i < x.length; i++) if (!isFinite(x[i]) || Math.abs(x[i]) > 50) return `Sample ${i} is ${fmt(x[i])}: it blew up. Both a's are subtracted.`;
  const want = buzzThrough(P.lowpass(800, 4));
  for (const h of [1, 7, 20]) {
    const f = 110 * h, got = D.level(x, f, sr, 6000, 0.9 * sr), ref = D.level(want, f, SR, 6000, 0.9 * SR);
    const off = dbOf(got, ref);
    if (Math.abs(off) > 1) return `At ${f} Hz the buzz is ${fmt(Math.abs(off))} dB too ${off > 0 ? 'loud' : 'quiet'} for this low-pass. Check which number goes with x and which with v.`;
  }
  return true;
}

export const biquads = {
  id: 'biquads', title: 'biquads by formula', minutes: 24, bench: 'lab',
  blurb: 'the cookbook low-pass and equaliser bell, steeper slopes, the memory a filter keeps between blocks, and the same filter in C',
  steps: [
    {
      say: `<p>You placed poles by hand. Most filters in most plug-ins are placed by <b>formula</b>: you turn a
        cutoff knob, and a few lines work out the five numbers. The formulas nearly everybody uses are Robert
        Bristow-Johnson's <b>Audio EQ Cookbook</b> (the link is on the module page).</p>
        <p>Here is its low-pass. <code>w</code> is the angle of the cutoff on the circle, as before, <code>c</code> its
        cosine, and <code>alpha = sin(w) / (2·Q)</code>:</p>
        <pre>b = [(1 − c)/2,  1 − c,  (1 − c)/2]
a = [1 + alpha,  −2·c,  1 − alpha]</pre>
        <p><b>Q</b> is how resonant it is: the gain at the cutoff comes out as exactly Q. At Q = 0.707 (−3 dB there)
        the part below the cutoff is as flat as it can be, and that setting has a name, <b>Butterworth</b>.</p>
        <p>The recipe wants <code>a[0]</code> to be 1, and here it is <code>1 + alpha</code>. So divide all six numbers
        by it.</p>`,
      task: `Write the two lists and the division. <code>list.map(v => v / a0)</code> divides every number in a list.`,
      code: gap(LOWPASS, `  let b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
  let a = [1 + alpha, -2 * c, 1 - alpha]
  // a[0] has to be 1: divide all six by it
  let a0 = a[0]
  return { b: b.map(v => v / a0), a: a.map(v => v / a0) }`, `  // your turn: the two lists from the formula
  let b = [1, 0, 0]
  let a = [1, 0, 0]
  // and a[0] has to be 1: divide all six by it
  return { b: b, a: a }`) + LOWPASS_USE,
      check: r => agrees(r, 'lowpass', [[1000, 0.707], [200, 5], [9000, 1]].map(([f0, Q]) => ({ args: [f0, Q], test: q => {
        if (!isBiquad(q)) return 'lowpass( ) should give back { b, a } with three numbers in each.';
        const w = P.lowpass(f0, Q);
        if (!near(q.a[0], 1, 1e-9)) return `a[0] is ${fmt(q.a[0])}; it has to be 1. Divide all of b and all of a by it.`;
        const g = P.response(q.b, q.a, f0).mag;
        if (!near(g, Q, 1e-6 * Q)) return `lowpass(${f0}, ${Q}) has a gain of ${fmt(g)} at ${f0} Hz; it should be Q, ${Q}. Yours: b = [${Array.from(q.b).map(fmt).join(', ')}]; expected [${w.b.map(fmt).join(', ')}].`;
        const g0 = P.response(q.b, q.a, 0).mag;
        if (!near(g0, 1, 1e-6)) return `At 0 Hz the gain should be 1; it is ${fmt(g0)}.`;
        return listIs(w.a, 1e-9, 'a')(q.a);
      } }))),
      hints: ['<code>let b = [(1 - c) / 2, 1 - c, (1 - c) / 2]</code> and <code>let a = [1 + alpha, -2 * c, 1 - alpha]</code>', 'Keep the old a[0] first: <code>let a0 = a[0]</code>, then <code>b.map(v => v / a0)</code> and <code>a.map(v => v / a0)</code>.'],
      solution: LOWPASS + LOWPASS_USE,
    },
    {
      say: `<p>−3 dB at 1000 Hz, −12 at 2000, −24 at 4000: each <b>octave</b> up (each doubling) costs about 12 dB
        more. That slope comes from the number of poles, 6 dB per octave each, and a biquad has two. Look at the
        z-plane too: the two zeros sit at the far left, on the highest frequency there is.</p>
        <p>Want 24 dB per octave? Run <b>two in a row</b>: gains multiply, so their dB add. But two Butterworths in a
        row are −3 and −3, and that's −6 dB at the cutoff: the corner sags. The fix is to give them different Qs, one lazy and
        one resonant, whose product is 0.707 again: <b>0.541 and 1.307</b>.</p>`,
      task: `Write <code>steep(x, fc)</code>: the sound through one low-pass, and the result through the other.`,
      code: gap(STEEP, `  let one = lowpass(fc, 0.541)
  let two = lowpass(fc, 1.307)
  let y = filter(one.b, one.a, x)
  return filter(two.b, two.a, y)`, `  // your turn: two low-passes in a row,
  // Q 0.541 and Q 1.307
  let one = lowpass(fc, 0.707)
  return filter(one.b, one.a, x)`) + STEEP_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const click = new Float64Array(8192); click[0] = 1;
        for (const k0 of [170, 512]) {
          const fc = k0 * SR / 8192, got = r.call('steep', click, fc);
          if (got.error) return got.error;
          if (!D.isList(got.value) || got.value.length !== 8192) return 'steep( ) should give back a sound as long as the one it got.';
          const m = D.mags(D.fft(got.value)), at = dbOf(m[k0]), oct = dbOf(m[2 * k0]);
          if (oct > -22) return `An octave above the cutoff it is ${fmt(oct)} dB down; two in a row should reach about −24. Does the second filter read what the first one made?`;
          if (Math.abs(at + 3) > 0.3) return `The slope is right, and the corner is at ${fmt(at)} dB; it should be −3. The two Qs multiply: 0.541 × 1.307 = 0.707.`;
        }
        return true;
      },
      hints: ['<code>let y = filter(one.b, one.a, x)</code> is the first pass.', 'The second reads <code>y</code>: <code>return filter(two.b, two.a, y)</code>'],
      solution: STEEP + STEEP_USE,
    },
    {
      say: `<p>The other formula you'll reach for every week is the equaliser's <b>bell</b>: so many dB up or down
        around <code>f0</code>, and nothing far away.</p>
        <p>It uses the trick from your notch, poles and zeros at the same angle that cancel from a distance. If the poles
        are nearer the circle there's a hill, if the zeros are, a dip. <code>A</code> says by how much:</p>
        <pre>A = 10^(gain / 40)
b = [1 + alpha·A,  −2·c,  1 − alpha·A]
a = [1 + alpha/A,  −2·c,  1 − alpha/A]</pre>
        <p>Why 40 and not 20? The boost is shared: the b's give half the dB and the a's the other half.</p>`,
      task: `Write <code>b</code> and <code>a</code>. Then read the last number: a 6 dB boost followed by a 6 dB cut.`,
      code: gap(PEAKING, `  let b = [1 + alpha * A, -2 * c, 1 - alpha * A]
  let a = [1 + alpha / A, -2 * c, 1 - alpha / A]`, `  // your turn: alpha times A in b, alpha over A in a
  let b = [1 + alpha, -2 * c, 1 - alpha]
  let a = [1 + alpha, -2 * c, 1 - alpha]`) + PEAKING_USE,
      check: r => agrees(r, 'peaking', [[2000, 1, 6], [500, 4, -12], [8000, 0.7, 3]].map(([f0, Q, g]) => ({ args: [f0, Q, g], test: q => {
        if (!isBiquad(q)) return 'peaking( ) should give back { b, a } with three numbers in each.';
        const at = gainDb(q, f0);
        if (Math.abs(at - g) > 0.01) return `peaking(${f0}, ${Q}, ${g}) is ${fmt(at)} dB at ${f0} Hz; it should be ${g}.${Math.abs(at + g) < 0.01 ? ' b and a are swapped: A multiplies in b and divides in a.' : ''}`;
        const w = P.peaking(f0, Q, g);
        for (const f of [f0 / 2, f0 * 2]) if (Math.abs(gainDb(q, f) - gainDb(w, f)) > 0.01) return `The top of the bell is right, but at ${f} Hz it is ${fmt(gainDb(q, f))} dB and should be ${fmt(gainDb(w, f))}.`;
        return true;
      } }))),
      hints: ['<code>let b = [1 + alpha * A, -2 * c, 1 - alpha * A]</code>', '<code>let a = [1 + alpha / A, -2 * c, 1 - alpha / A]</code>'],
      solution: PEAKING + PEAKING_USE,
    },
    {
      say: `<p>Nothing left but rounding: the cut has the boost's lists swapped, zeros where the poles were, so they
        cancel exactly. An honest EQ can be undone.</p>
        <p>So far each filter got the whole sound at once. A plug-in never does. The host hands it a <b>block</b>, 128
        samples say, wants them back at once, and then calls again. A filter leans on past outputs, so it has to
        <b>remember</b> across the calls.</p>
        <p>This version keeps just two numbers of memory, <code>s1</code> and <code>s2</code>. It's called
        <b>transposed direct form II</b>, and it gives the same output as your <code>filter</code>:</p>
        <pre>v  = b0·x + s1           (the output)
s1 = b1·x − a1·v + s2
s2 = b2·x − a2·v</pre>
        <p><code>biquad(q)</code> gives back a <i>function</i>. Call that with block after block.</p>`,
      task: `<b>Bug hunt.</b> The three lines are right, and still the tune crackles like a bad cable. Run it and look at the wave. Where does the memory go?`,
      code: gap(BIQUAD, `  let s1 = 0, s2 = 0  // the filter's memory
  return function (x) {
`, `  return function (x) {
    let s1 = 0, s2 = 0  // the filter's memory
`) + BIQUAD_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const q = P.lowpass(300, 0.707), q2 = P.peaking(1200, 3, 9), x = Float64Array.from(noise(3000, 31));
        for (const [c, size] of [[q, 128], [q2, 37], [q, 1000]]) {
          const got = r.call('biquad', c);
          if (got.error) return got.error;
          if (typeof got.value !== 'function') return 'biquad(q) should give back a function that takes a block.';
          const again = r.call('biquad', c).value, want = P.filter(c.b, c.a, x);
          let worst = 0;
          try {
            for (let at = 0; at < x.length; at += size) {
              const y = got.value(x.slice(at, at + size));
              if (at === 0) again(x.slice(500, 700));
              for (let i = 0; i < y.length; i++) worst = Math.max(worst, Math.abs(y[i] - want[at + i]));
            }
          } catch (e) { return 'Your filter stopped: ' + e.message; }
          if (!(worst < 1e-6)) return `In blocks of ${size} it strays from one long run by up to ${fmt(worst)}. ${size === 128 ? 'At the start of every block s1 and s2 are 0 again. Make them where they are only made once.' : 'Is the memory shared between two filters? Each biquad(q) needs its own s1 and s2.'}`;
        }
        return true;
      },
      hints: ['Everything inside <code>function (x)</code> happens again for every block.', 'Move <code>let s1 = 0, s2 = 0</code> up one line, above <code>return function (x)</code>. Each biquad then has its own pair, which lasts as long as the filter does.'],
      solution: BIQUAD + BIQUAD_USE,
    },
    {
      bench: 'c', lang: 'c', mode: 'audio', seconds: 1,
      say: `<p>The same thing in C, the shape you'll meet in plug-ins and in hardware. The bench calls
        <code>sound(n)</code> once per sample. <code>static</code> variables live outside the function, so they keep
        their values between calls: that's the memory.</p>
        <p>A buzz at 110 Hz goes in, and a low-pass at 800 Hz with a Q of 4 should round it off, with an "ow" where the
        resonance is.</p>`,
      task: `Write the three lines where it says <code>/* BIQUAD */</code>.`,
      code: C_BIQUAD,
      check: r => {
        if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
        if (r.error) return r.error;
        return buzzCheck(r.samples, r.sr);
      },
      hints: ['<code>v = b0 * x + s1;</code>', 'Then <code>s1 = b1 * x - a1 * v + s2;</code> and <code>s2 = b2 * x - a2 * v;</code>, in that order: s1 needs the old s2.'],
      solution: C_BIQUAD.replace('/* BIQUAD */', C_BIQUAD_LINES),
    },
    {
      say: `<p>One more thing separates a filter that works from one that ships. Somebody will turn the knob while the
        sound is running.</p>
        <p>New cutoff, new five numbers. If they change in one jump, <code>s1</code> and <code>s2</code> still belong to
        the old filter, and you hear a tick. Do that at every block and a slow sweep turns into a buzz of ticks,
        <b>zipper noise</b>.</p>`,
      quiz: { q: 'A filter plug-in gets blocks of 512 samples and its cutoff is being swept. Which plan is best?',
        options: ['let the cutoff glide towards the knob, and work out the five numbers again every 16 or 32 samples', 'work out the five numbers once per block, straight from the knob', 'set s1 and s2 back to 0 whenever the cutoff changes, so old and new can\'t mix', 'glide each of the five numbers separately, over about a second'], answer: 0,
        why: 'Yes. The steps become too small to hear, and the sines and cosines are paid for once in 16 or 32 samples, not on every one. Your follower from gain staging does the gliding.',
        wrong: { 1: 'That is a jump every 10.7 ms, about 94 a second. On a sweep you hear them as a rough buzz.', 2: 'That is the crackle from the bug hunt, on purpose: the output drops its past in the middle of a wave.', 3: 'Mixing the numbers over short stretches is a real technique, but over a whole second the filter trails far behind the hand.' } },
    },
  ],
  outro: `Five numbers and two memories: the filter inside equalisers and synths. The lab lends <code>lowpass(f0, Q)</code>, <code>peaking(f0, Q, gain)</code> and <code>biquad(q)</code>. Quell shapes its bell bands with the analog original of the peaking formula: look for "analog peaking EQ magnitude (RBJ)" in its <code>Source/Engine.h</code>.`,
};

// ------------------------------------------------------------------ sines plus noise

const PEAKS = `function findPeaks(m, N) {
  let found = []
  let loudest = 0
  for (let v of m) loudest = Math.max(loudest, v)
  for (let k = 1; k < m.length - 1; k++) {
    // a peak: louder than both neighbours, and not
    // more than 40 dB (a hundredth) under the loudest
    if (m[k] <= m[k - 1] || m[k] < m[k + 1]) continue
    if (m[k] < loudest / 100) continue
    let a = db(m[k - 1]), b = db(m[k]), c = db(m[k + 1])
    // where the parabola through the three has its top
    let p = 0.5 * (a - c) / (a - 2 * b + c)
    let top = b - 0.25 * (a - c) * p
    found.push({
      f: (k + p) * SR / N,
      a: Math.pow(10, top / 20) * 4 / N
    })
  }
  return found
}
`;
const PEAKS_USE = `
let N = 2048, w = hann(N)
let frame = new Float64Array(N)
for (let n = 0; n < N; n++) {
  let t = n / SR
  frame[n] = 0.5 * Math.sin(2 * Math.PI * 441.3 * t)
  frame[n] += 0.1 * Math.sin(2 * Math.PI * 1234.5 * t)
  frame[n] *= w[n]
}
let m = mags(fft(frame))
spectrum(m, { top: 3000 })
for (let p of findPeaks(m, N)) {
  print('found', p.f, 'Hz, amplitude', p.a)
}
`;
const TRACK = `function track(frames, maxJump) {
  let live = [], done = []
  for (let t = 0; t < frames.length; t++) {
    let free = frames[t].slice()  // peaks nobody has yet
    let still = []
    for (let tr of live) {
      let from = tr.f[tr.f.length - 1]  // the last one
      let best = null, least = Infinity  // nearest so far
      for (let p of free) {
        let jump = Math.abs(p.f / from - 1)
        if (jump > maxJump || jump >= least) continue
        best = p
        least = jump
      }
      if (best) {
        tr.f.push(best.f); tr.a.push(best.a)
        free.splice(free.indexOf(best), 1)
        still.push(tr)
      } else done.push(tr)                // it has ended
    }
    // whatever is left over starts new tracks
    for (let p of free) {
      still.push({ start: t, f: [p.f], a: [p.a] })
    }
    live = still
  }
  return done.concat(live)
}
`;
const TRACK_BUG = [`        let jump = Math.abs(p.f / from - 1)
        if (jump > maxJump || jump >= least) continue
        best = p
        least = jump
`, `        let jump = Math.abs(p.f - from)
        if (jump > maxJump || jump >= least) continue
        best = p
        least = jump
`];
const TRACK_USE = `
// ten harmonics of a 220 Hz note, with a wide vibrato
let x = new Float64Array(SR), turn = 0
for (let n = 0; n < SR; n++) {
  let lfo = Math.sin(2 * Math.PI * 5 * n / SR)
  let wobble = 1 + 0.03 * lfo
  turn += 2 * Math.PI * 220 * wobble / SR
  for (let h = 1; h <= 10; h++) {
    x[n] += 0.1 * Math.sin(h * turn)
  }
}
let N = 2048, hop = 512
let frames = stft(x, N, hop).map(m => findPeaks(m, N))
let tracks = track(frames, 0.03)
print(frames.length, 'frames,', tracks.length, 'tracks')
for (let tr of tracks.slice(0, 12)) {
  print(Math.round(tr.f[0]), 'Hz, frames:', tr.f.length)
}
gram(stft(x, N, hop), { top: 3000 })
`;
const BANK = `function oscBank(tracks, hop, len) {
  let y = new Float64Array(len)
  for (let tr of tracks) {
    let turn = 0  // this sine's angle
    for (let i = 0; i < tr.f.length - 1; i++) {
      for (let n = 0; n < hop; n++) {
        let u = n / hop  // 0 to 1 between frames
        let f = tr.f[i] + (tr.f[i + 1] - tr.f[i]) * u
        let a = tr.a[i] + (tr.a[i + 1] - tr.a[i]) * u
        turn += 2 * Math.PI * f / SR
        let at = (tr.start + i) * hop + n
        if (at < len) y[at] += a * Math.sin(turn)
      }
    }
  }
  return y
}
`;
const BANK_USE = `
let N = 2048, hop = 512
let frames = stft(voice, N, hop).map(m => findPeaks(m, N))
let tracks = trackPeaks(frames)
let y = oscBank(tracks, hop, voice.length)
print(voice.length, 'samples in,', tracks.length, 'tracks')
gram(stft(y, 1024, 256), { top: 6000 })
play(y)
`;
const REST = `function rest(x) {
  let N = 2048, hop = 512, w = hann(N)
  let y = new Float64Array(x.length + N)
  for (let at = 0; at + N <= x.length; at += hop) {
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) {
      frame[n] = x[at + n] * w[n]
    }
    let m = mags(fft(frame))
    // a sine fills its own bin and two on each side
    let taken = new Uint8Array(N)
    for (let p of findPeaks(m, N)) {
      for (let k = p.k - 2; k <= p.k + 2; k++) {
        taken[k] = 1
      }
    }
    let re = new Float64Array(N), im = new Float64Array(N)
    for (let k = 1; k < N / 2; k++) {
      if (taken[k]) continue
      let angle = 2 * Math.PI * rand()
      re[k] = m[k] * Math.cos(angle)
      im[k] = m[k] * Math.sin(angle)
      re[N - k] = re[k]
      im[N - k] = -im[k]
    }
    let z = ifft(re, im).re
    // unrelated frames add up as energy, hence not 2 / 3
    for (let n = 0; n < N; n++) {
      y[at + n] += z[n] * w[n] * 4 / 3
    }
  }
  return y.slice(0, x.length)
}
`;
const REST_USE = `
// a flute of sorts: one sine, and breath
let x = new Float64Array(SR)
for (let n = 0; n < SR; n++) {
  x[n] = 0.3 * Math.sin(2 * Math.PI * 660 * n / SR)
  x[n] += 0.03 * (rand() * 2 - 1)
}
let y = rest(x)
let mid = y.slice(8000, 40000)
print('the sine was 0.3 and is now', strength(mid, 660))
let sum = 0
for (let v of mid) sum += v * v
print('breath in:', 0.03 / Math.sqrt(3))
print('breath out:', Math.sqrt(sum / mid.length))
spectrum(mags(fft(mid.slice(0, 16384))))
play(y.map(v => v * 5))
`;
const REMAKE = `function remake(x, stretch, ratio) {
  let N = 2048, hop = 512
  let frames = stft(x, N, hop).map(m => findPeaks(m, N))
  let tracks = trackPeaks(frames)
  // the same tracks, every frequency times ratio
  let moved = tracks.map(tr => ({
    start: tr.start,
    f: tr.f.map(f => f * ratio),
    a: tr.a
  }))
  // frames further apart: longer, and the pitch stays
  let len = Math.round(x.length * stretch)
  return oscBank(moved, Math.round(hop * stretch), len)
}
`;
const REMAKE_USE = `
// twice as long, a fifth up
let y = remake(voice, 2, 1.5)
print(voice.length, 'samples in,', y.length, 'out')
print('before:', yin(voice.slice(30000, 32048)).f0, 'Hz')
print('after: ', yin(y.slice(60000, 62048)).f0, 'Hz')
play(y)
`;

/** ten harmonics of f0 with a wide vibrato, as frames of peaks (for the tracking check) */
function vibratoFrames(f0, H) {
  const x = new Float64Array(SR);
  let ph = 0;
  for (let n = 0; n < SR; n++) { ph += 2 * Math.PI * f0 * (1 + 0.03 * Math.sin(2 * Math.PI * 5 * n / SR)) / SR; for (let h = 1; h <= H; h++) x[n] += 0.1 * Math.sin(h * ph); }
  return D.stft(x, 2048, 512).map(m => P.findPeaks(m, 2048));
}

export const sinesNoise = {
  id: 'sinesnoise', title: 'sines plus noise', minutes: 26, bench: 'lab',
  blurb: 'peaks between the bins, joined into tracks, played back by an oscillator bank, and everything that is left over kept as noise',
  steps: [
    {
      say: `<p>A spectrogram is a grid of numbers. Your ear hears something simpler in it: a few lines moving about,
        and some hiss. <b>Sinusoidal modelling</b> writes that down. A sound becomes a list of sines, each with its own
        moving pitch and level, plus noise. Once you have the list you can change anything about the sound. Your
        <b>Partials</b> does something close when it loads a recording: one row for each partial, one level for each moment.</p>
        <p>First, the sines in one frame. Each is a hump in the spectrum with its tallest bin at <code>k</code>. Bins
        are 23 Hz apart, and the real top is somewhere between them. With a Hann window, in dB, the hump is very nearly
        a <b>parabola</b>, and three points are enough to pin a parabola down. With the levels <code>a</code>,
        <code>b</code>, <code>c</code> of the bin before, the peak and the bin after, its top sits</p>
        <pre>p = 0.5 · (a − c) / (a − 2b + c)</pre>
        <p>bins to the right of <code>k</code> (or to the left, when p is negative).</p>`,
      task: `Write <code>p</code>. The two sines are at 441.3 and 1234.5 Hz, with amplitudes 0.5 and 0.1.`,
      code: gap(PEAKS, `    let p = 0.5 * (a - c) / (a - 2 * b + c)`, `    // your turn: the formula for p
    let p = 0`) + PEAKS_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const w = D.hann(2048);
        for (const f of [441.3, 1010, 3333.3]) {
          const m = D.mags(D.fft(D.sine(f, 2048, 0.5, 0.3).map((v, n) => v * w[n]))), got = r.call('findPeaks', m, 2048);
          if (got.error) return got.error;
          const p = got.value;
          if (!Array.isArray(p) || !p.length || typeof p[0].f !== 'number') return 'findPeaks( ) should give back a list of { f, a }.';
          if (p.length !== 1) return `One sine at ${f} Hz gave ${p.length} peaks.`;
          if (Math.abs(p[0].f - f) > 1) return `A sine at ${f} Hz was found at ${fmt(p[0].f)}. That is ${fmt(Math.abs(p[0].f - f))} Hz off; the parabola gets within 1 Hz.`;
          if (Math.abs(p[0].a - 0.5) > 0.02) return `The frequency is right; the amplitude came out as ${fmt(p[0].a)} and should be about 0.5.`;
        }
        return true;
      },
      hints: ['<code>let p = 0.5 * (a - c) / (a - 2 * b + c)</code>', 'Check the sign by eye: if the right neighbour is louder than the left one, the top must be to the right, so p must be above 0.'],
      solution: PEAKS + PEAKS_USE,
    },
    {
      say: `<p>From bins 23 Hz wide to within half a hertz. (The vocoder's phase trick is finer still, and needs two
        frames. This one needs three numbers.)</p>
        <p>Next, join the dots. Go through the frames, and let every line that is still alive claim the <b>nearest
        free peak</b>, if it is near enough. A line that finds none ends. Peaks nobody claims start new lines. The lines are
        called <b>partial tracks</b>.</p>
        <p>"Near enough" is where people go wrong. Here somebody measured the jump in hertz and allowed 5, which was
        fine on a flute. Then came a singer with a wide vibrato.</p>`,
      task: `<b>Bug hunt.</b> The note has ten harmonics, so there should be ten tracks, each as long as the sound. Read the list, see which harmonics broke, and make the jump mean the same for all of them. (The call at the bottom should then ask for 0.03, not 5.)`,
      code: gap(gap(TRACK, ...TRACK_BUG) + TRACK_USE, 'track(frames, 0.03)', 'track(frames, 5)'),
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f0, H] of [[220, 10], [150, 14]]) {
          const frames = vibratoFrames(f0, H), got = r.call('track', frames, 0.03);
          if (got.error) return got.error;
          const t = got.value;
          if (!Array.isArray(t) || !t.length || !Array.isArray(t[0].f)) return 'track( ) should give back a list of { start, f, a }.';
          if (t.length !== H) return `track(frames, 0.03) on a ${f0} Hz note with ${H} harmonics gives ${t.length} tracks. Harmonic ${H} moves ${H} times as many hertz as harmonic 1. Compare p.f with from as a ratio: 0.03 should mean 3%.`;
          if (!t.every(q => q.f.length === frames.length)) return 'There are the right number of tracks, but some are shorter than the sound.';
        }
        return true;
      },
      hints: ['Vibrato moves all harmonics by the same <i>percentage</i>. At harmonic 10 that is ten times the hertz.', '<code>let jump = Math.abs(p.f / from - 1)</code> is 0.03 for a 3% move, up or down.', 'Then ask for 3% at the bottom: <code>track(frames, 0.03)</code>.'],
      solution: TRACK + TRACK_USE,
    },
    {
      say: `<p>Ten tracks, whole. Now play them: one sine per track, all added up, an <b>oscillator bank</b>. Between
        two frames both pitch and level slide in a straight line.</p>
        <p>You know <code>sin(2π·f·n / SR)</code> for a steady sine. With a moving <code>f</code> it goes badly wrong:
        change f a little at n = 40000 and the angle leaps by 40000 times that little bit. So keep the angle itself, and at each
        sample move it on by what <code>f</code> is worth <i>right now</i>: <code>2π·f / SR</code>. That is a
        <b>phase accumulator</b>, and nearly every digital oscillator has one inside.</p>
        <p>The lab lends <code>findPeaks(m, N)</code> and <code>trackPeaks(frames)</code> from here on.</p>`,
      task: `Write the slide of <code>f</code> and of <code>a</code>, and move <code>turn</code> on.`,
      code: gap(BANK, `        let f = tr.f[i] + (tr.f[i + 1] - tr.f[i]) * u
        let a = tr.a[i] + (tr.a[i + 1] - tr.a[i]) * u
        turn += 2 * Math.PI * f / SR`, `        // your turn: slide from frame i to frame i + 1
        let f = tr.f[i]
        let a = tr.a[i]
        // your turn: move \`turn\` on by one sample at f`) + BANK_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const L = 80, up = { start: 0, f: Array.from({ length: L }, (_, i) => 400 + 5 * i), a: Array(L).fill(0.5) };
        const got = r.call('oscBank', [up], 512, L * 512);
        if (got.error) return got.error;
        const y = got.value;
        if (!D.isList(y) || y.length !== L * 512) return 'oscBank( ) should give back `len` samples.';
        if (D.rms(y, 0, 30000) < 0.05) return 'It\'s silent: the angle never moves. turn += 2 * Math.PI * f / SR.';
        const at = 70 * 512, f = D.yin(y.slice(at - 1024, at + 1024), SR, 80).f0;
        if (Math.abs(f / 750 - 1) > 0.01) return `A track sliding from 400 to 795 Hz should be at 750 Hz by frame 70; yours is at ${fmt(f)}. Add 2π·f / SR to turn at every sample.`;
        const steps = { start: 0, f: Array(20).fill(1000), a: Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.5 : 0)) }, z = r.call('oscBank', [steps], 480, 9600).value;
        const half = D.peakAbs(z.slice(480 * 4 + 216, 480 * 4 + 264));
        if (Math.abs(half - 0.25) > 0.03) return `Half-way from a level of 0 to 0.5 the sine is at ${fmt(half)}; it should be 0.25. Slide a the way you slide f.`;
        const two = { start: 0, f: Array(20).fill(100).map((v, i) => (i % 2 ? 300 : 100)), a: Array(20).fill(0.5) }, q = r.call('oscBank', [two], 4800, 9600).value;
        const mid = D.yin(q.slice(2400 - 1024, 2400 + 1024), SR, 60).f0;
        return Math.abs(mid / 200 - 1) < 0.15 ? true : `Half-way from 100 to 300 Hz the pitch is ${fmt(mid)}; it should be near 200. Slide f too.`;
      },
      hints: ['Part of the way, <code>u</code> from 0 to 1: <code>tr.f[i] + (tr.f[i + 1] - tr.f[i]) * u</code>', 'The same for <code>tr.a</code>, then <code>turn += 2 * Math.PI * f / SR</code>.'],
      solution: BANK + BANK_USE,
    },
    {
      say: `<p>That voice is now 37 tracks, and it still sings. What sines are bad at is breath and
        consonants. Cover a hiss with sines and you get a watery, chirping mess.</p>
        <p>So keep the hiss as what it is. In each frame, cross out the bins that belong to a peak: a Hann hump is
        four bins wide, so the peak's bin and two on each side. What remains is the <b>residual</b>. Nobody
        can hear the exact phases of noise, so give those bins their measured levels and <b>random angles</b>.</p>`,
      task: `Write the two lines that turn a level and an angle into an arrow. The sine should vanish and the breath should keep its loudness.`,
      code: gap(REST, `      re[k] = m[k] * Math.cos(angle)
      im[k] = m[k] * Math.sin(angle)`, `      // your turn: an arrow of length m[k] at this angle
      re[k] = 0
      im[k] = 0`) + REST_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const z = noise(SR, 8), x = Float64Array.from({ length: SR }, (_, n) => 0.4 * Math.sin(2 * Math.PI * 900 * n / SR) + 0.02 * z[n]);
        const got = r.call('rest', x);
        if (got.error) return got.error;
        const y = got.value;
        if (!D.isList(y) || y.length !== SR) return 'rest( ) should give back as many samples as it got.';
        const want = 0.02 / Math.sqrt(3), loud = D.rms(y, 8000, 40000), left = D.level(y, 900, SR, 8000, 40000);
        if (loud < 1e-6) return 'Silence: put m[k] times the cosine in re[k], and times the sine in im[k].';
        if (left > 0.02) return `The sine is still there, at ${fmt(left)} (it was 0.4). Skip the taken bins.`;
        return Math.abs(loud / want - 1) < 0.2 ? true : `The breath went in at ${fmt(want)} and came out at ${fmt(loud)}. Its level should be kept: length m[k], so cos for re and sin for im.`;
      },
      hints: ['An arrow of length m at an angle: <code>(m · cos, m · sin)</code>.', '<code>re[k] = m[k] * Math.cos(angle)</code> and <code>im[k] = m[k] * Math.sin(angle)</code>'],
      solution: REST + REST_USE,
    },
    {
      say: `<p>Now the reward. A sound that is a list can be edited like one. The vocoder needed care to stretch and an
        extra resampling to change pitch. Here:</p>
        <ul><li><b>longer</b>: play the same tracks with the frames further apart</li>
        <li><b>higher</b>: multiply every frequency in the list</li></ul>
        <p>The two have nothing to do with each other, and you could treat each track differently: stretch the gaps
        between harmonics, drop the even ones, freeze one and let the rest go on.</p>
        <p>The lab lends <code>oscBank(tracks, hop, len)</code> now.</p>`,
      task: `Finish <code>remake(x, stretch, ratio)</code>: move the frequencies, and choose the hop and the length for playing.`,
      code: gap(gap(REMAKE, 'f: tr.f.map(f => f * ratio),', 'f: tr.f,             // your turn: times ratio'),
        `  let len = Math.round(x.length * stretch)
  return oscBank(moved, Math.round(hop * stretch), len)`, `  // your turn: the new length, and the new hop
  let len = x.length
  return oscBank(moved, hop, len)`) + REMAKE_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = new Float64Array(SR);
        for (let n = 0; n < SR; n++) for (let k = 1; k <= 4; k++) x[n] += 0.3 / k * Math.sin(2 * Math.PI * 300 * k * n / SR);
        for (const [st, ra] of [[2, 1.5], [0.5, 0.75], [1.5, 1]]) {
          const got = r.call('remake', x, st, ra);
          if (got.error) return got.error;
          const y = got.value;
          if (!D.isList(y) || Math.abs(y.length / (SR * st) - 1) > 0.05) return `remake(x, ${st}, ${ra}) of one second should last ${st} s; it gave ${y && fmt(y.length / SR)} s.`;
          const at = Math.floor(y.length * 0.7), f = D.yin(y.slice(at - 1024, at + 1024), SR, 80);
          if (D.rms(y, at - 1024, at + 1024) < 0.05) return `remake(x, ${st}, ${ra}) is silent by the end: the frames have to be ${st} times as far apart too (the hop you give oscBank).`;
          if (Math.abs(f.f0 / (300 * ra) - 1) > 0.01) return `remake(x, ${st}, ${ra}) of a 300 Hz note is at ${fmt(f.f0)} Hz; it should be ${300 * ra}.`;
        }
        return true;
      },
      hints: ['<code>f: tr.f.map(f => f * ratio),</code>', '<code>let len = Math.round(x.length * stretch)</code> and <code>oscBank(moved, Math.round(hop * stretch), len)</code>'],
      solution: REMAKE + REMAKE_USE,
    },
    {
      say: `<p>Everything here rests on one choice, the window length. Long windows tell close partials apart. Short
        ones follow fast changes. (Peaks closer together than a hump is wide, four bins, melt into one.)</p>`,
      quiz: { q: 'You want to take a low piano chord apart. Its closest partials are 15 Hz apart. Which window do you choose at 48000 samples a second?',
        options: ['16384 samples: bins of 2.9 Hz, so a hump of 12 Hz fits between them', '2048 samples, and trust the parabola to separate them', '512 samples, to catch the hammers', '16384 samples for everything, drums included'], answer: 0,
        why: 'Yes: four bins must fit in the gap, 4 × 48000 / N < 15, so N above 12800. The price is a window a third of a second long, so the hammer strike is smeared. Real tools use long windows for the lows and short ones for the highs, or handle the attack on its own.',
        wrong: { 1: 'The parabola finds the top of one hump. With bins of 23 Hz two partials 15 Hz apart make a single hump, and it finds that.', 2: 'You catch the hammers and lose the chord: bins 94 Hz wide.', 3: 'Right for the chord. A drum hit spread over a third of a second is no longer a hit.' } },
    },
  ],
  outro: `Peaks, tracks, a bank of sines and a shaped hiss: the model is known as <b>SMS</b>, spectral modelling synthesis, from Xavier Serra and Julius Smith's work around 1990. The lab lends <code>findPeaks</code>, <code>trackPeaks</code> and <code>oscBank</code>. Next time you load a recording into Partials, you know what it is looking for.`,
};
