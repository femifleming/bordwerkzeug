// spectra, going deep: filters from poles and zeros, and the phase vocoder. Filters from poles and zeros (the difference equation, the response
// computed and measured, a pole pair, stability, a notch, a windowed-sinc FIR and its linear phase), then the phase
// vocoder done properly (true frequencies, time-stretch, the wrap bug, pitch shift, identity phase locking).
// The reference maths is in deep.js; node runs every step in tests/spectra.test.mjs.
import * as D from './dsp.js';
import * as P from './deep.js';
import { ran, agrees, listIs, noise, near, fmt, gap, dbOf } from './checks.js';

const SR = D.SR;
const sineOf = (f, len, amp = 1) => Float64Array.from({ length: len }, (_, n) => amp * Math.sin(2 * Math.PI * f * n / SR));

// ------------------------------------------------------------------ 12. filters from poles and zeros

const FILTER = `function filter(b, a, x) {
  let y = new Float64Array(x.length)
  for (let n = 0; n < x.length; n++) {
    let sum = 0
    for (let k = 0; k < b.length; k++) {
      // b[k] times the input k samples ago
      if (n - k >= 0) sum += b[k] * x[n - k]
    }
    for (let k = 1; k < a.length; k++) {
      // a[k] times the OUTPUT k samples ago
      if (n - k >= 0) sum -= a[k] * y[n - k]
    }
    y[n] = sum
  }
  return y
}
`;
const FILTER_USE = `
// the smoother from the gain staging lesson, as a filter:
// tap it once and watch it die away
let click = new Float64Array(200)
click[0] = 1
let h = filter([0.1], [1, -0.9], click)
print(h)
ir(h)
`;
const RESPONSE = `function response(b, a, f) {
  // how far one sample of delay turns a sine at f
  let w = 2 * Math.PI * f / SR
  let tr = 0, ti = 0  // the top arrow (the b list)
  let br = 0, bi = 0  // the bottom arrow (the a list)
  for (let k = 0; k < b.length; k++) {
    tr += b[k] * Math.cos(k * w)
    ti -= b[k] * Math.sin(k * w)
  }
  for (let k = 0; k < a.length; k++) {
    br += a[k] * Math.cos(k * w)
    bi -= a[k] * Math.sin(k * w)
  }
  return {
    // lengths divide, angles subtract
    mag: Math.hypot(tr, ti) / Math.hypot(br, bi),
    phase: Math.atan2(ti, tr) - Math.atan2(bi, br)
  }
}
`;
const RESPONSE_USE = `
let b = [0.1], a = [1, -0.9]  // the smoother again
curve(b, a)
for (let f of [100, 1000, 5000, 20000]) {
  // measured: a real sine through the filter. How much
  // comes out, once it has settled?
  let x = new Float64Array(9600)
  let w = 2 * Math.PI * f / SR
  for (let n = 0; n < x.length; n++) {
    x[n] = Math.sin(w * n)
  }
  let y = filter(b, a, x)
  print(f, 'Hz')
  print('   computed', response(b, a, f).mag)
  print('   measured', strength(y.slice(4800), f))
}
`;
const RESONATOR = `function resonator(f0, r) {
  let angle = 2 * Math.PI * f0 / SR
  let a = [1, -2 * r * Math.cos(angle), r * r]
  // scaled so f0 itself comes through at exactly 1
  let b = [1 / response([1], a, f0).mag]
  return { b: b, a: a }
}
`;
const RESONATOR_USE = `
let q = resonator(1000, 0.99)
zplane(q.b, q.a)
curve(q.b, q.a, { top: 4000 })

// how wide is it? Walk away from 1000 Hz, both ways,
// until the gain is down to 0.707 (-3 dB: half the power)
let lo = 1000, hi = 1000
for (let f = 1000; f > 0; f--) {
  if (response(q.b, q.a, f).mag < 0.707) { lo = f; break }
}
for (let f = 1000; f < 24000; f++) {
  if (response(q.b, q.a, f).mag < 0.707) { hi = f; break }
}
print('width:', hi - lo, 'Hz')
print('the rule says', (1 - 0.99) * SR / Math.PI)
`;
const BELL = `// a bell: one click into a resonator. It should ring for
// \`seconds\`, and be 60 dB down by then
function bell(f0, seconds) {
  // r to the power (seconds * SR) should be 1/1000
  let r = Math.exp(-6.91 / (seconds * SR))
  let angle = 2 * Math.PI * f0 / SR
  let a = [1, -2 * r * Math.cos(angle), r * r]
  let click = new Float64Array(SR)
  click[0] = 1
  return { a: a, sound: filter([1], a, click) }
}

let q = bell(660, 0.5)
zplane([1], q.a)
print('pole radius:', Math.sqrt(q.a[2]))
let top = 0
for (let v of q.sound) top = Math.max(top, Math.abs(v))
print('loudest sample:', top)
show(q.sound)
play(q.sound.map(v => v * 0.05))
`;
const NOTCH = `function notch(f0, r) {
  let c = Math.cos(2 * Math.PI * f0 / SR)
  // two zeros ON the circle, at f0's angle
  let b = [1, -2 * c, 1]
  // two poles just inside it, at the same angle
  let a = [1, -2 * r * c, r * r]
  return { b: b, a: a }
}
`;
const NOTCH_USE = `
// the voice, with a 1000 Hz whistle over it
let w = 2 * Math.PI * 1000 / SR
let x = voice.map((v, n) => v + 0.2 * Math.sin(w * n))
let q = notch(1000, 0.99)
zplane(q.b, q.a)
let y = filter(q.b, q.a, x)
let end = v => v.slice(24000, 48000)
print('whistle before', strength(end(x), 1000))
print('whistle after ', strength(end(y), 1000))
show(y)
play(y)
`;
const SINC = `function sincLowpass(taps, fc) {
  let h = new Float64Array(taps)
  let mid = (taps - 1) / 2  // the sinc's peak sits here
  let c = 2 * fc / SR  // cutoff as a part of SR / 2
  let sum = 0
  for (let n = 0; n < taps; n++) {
    let t = n - mid
    let turn = Math.PI * c * t
    let s = t === 0 ? 1 : Math.sin(turn) / turn
    // the Blackman window
    let u = 2 * Math.PI * n / (taps - 1)
    let w = 0.42 - 0.5 * Math.cos(u)
    w += 0.08 * Math.cos(2 * u)
    h[n] = s * w
    sum += h[n]
  }
  // scaled so 0 Hz comes through at exactly 1
  for (let n = 0; n < taps; n++) h[n] /= sum
  return h
}
`;
const SINC_USE = `
let h = sincLowpass(101, 2000)
ir(h)
curve(h, [1], { top: 6000 })
for (let f of [1000, 2000, 3000, 4000]) {
  print(f, 'Hz:', db(response(h, [1], f).mag), 'dB')
}
// how late does each frequency come out? Its turn (phase)
// divided by the turn per sample
for (let f of [100, 200, 400]) {
  let turn = -response(h, [1], f).phase
  print(f, 'Hz is late by', turn / (2 * Math.PI * f / SR))
}
`;

/** -3 dB width of a resonance around f0, by walking (for checks) */
function widthOf(b, a, f0) {
  const top = P.response(b, a, f0).mag;
  let lo = f0, hi = f0;
  while (lo > 1 && P.response(b, a, lo).mag > top * Math.SQRT1_2) lo -= 0.25;
  while (hi < SR / 2 && P.response(b, a, hi).mag > top * Math.SQRT1_2) hi += 0.25;
  return hi - lo;
}
const isBA = q => q && D.isList(q.b) && D.isList(q.a) && q.a.length >= 1;
const finite = x => { for (let i = 0; i < x.length; i++) if (!isFinite(x[i])) return false; return true; };

export const poles = {
  id: 'poles', title: 'filters from poles and zeros', minutes: 26, bench: 'lab',
  chapter: 'going deep', chapterNote: 'design any filter or spectral processor yourself, and know why it works',
  blurb: 'the recipe every filter is, its response computed and measured, a resonance from a pole pair, why filters blow up, a notch, and a windowed-sinc low-pass',
  steps: [
    {
      say: `<p>This chapter is about <b>making</b> the tools: by its end you can design a filter or a spectral
        effect from nothing and say why it works. It starts with the smallest machine in all of audio.</p>
        <p>A <b>filter</b> makes each output sample from a few recent input samples and a few of its own recent
        output samples:</p>
        <pre>y[n] = b0·x[n] + b1·x[n−1] + b2·x[n−2]
              − a1·y[n−1] − a2·y[n−2]</pre>
        <p>That's all. The <code>b</code> numbers weigh the <b>input</b> (now, one sample ago, two ago). The
        <code>a</code> numbers weigh the filter's own <b>output</b>: that's <b>feedback</b>, and by everyone's
        convention it is subtracted, and <code>a[0]</code> is always 1. With three b's and three a's this is a
        <b>biquad</b>, the brick every equaliser is built from.</p>
        <p>You've met one already: the smoother <code>v += a * (input − v)</code> from gain staging is the filter
        <code>b = [0.1]</code>, <code>a = [1, −0.9]</code>.</p>`,
      task: `Fill in the two sums. Then run it: one tap goes in, and the smoother's dying tail comes out.`,
      code: gap(gap(FILTER, '// b[k] times the input k samples ago\n      if (n - k >= 0) sum += b[k] * x[n - k]', '// your turn: b[k] times the input k samples ago\n      if (n - k >= 0) sum += 0'),
        '// a[k] times the OUTPUT k samples ago\n      if (n - k >= 0) sum -= a[k] * y[n - k]', '// your turn: a[k] times the OUTPUT k samples ago\n      if (n - k >= 0) sum -= 0') + FILTER_USE,
      check: r => agrees(r, 'filter', [
        { args: [[0.2, 0.3, -0.1], [1, -0.5, 0.25], noise(120, 21)], test: listIs(P.filter([0.2, 0.3, -0.1], [1, -0.5, 0.25], noise(120, 21)), 1e-9, 'filter( ) with three b\'s and three a\'s') },
        { args: [[1, -1], [1], noise(40, 22)], test: listIs(P.filter([1, -1], [1], noise(40, 22)), 1e-9, 'filter([1, -1], [1], x)') },
      ]),
      hints: ['<code>sum += b[k] * x[n - k]</code>', 'The feedback reads the output list, not the input: <code>sum -= a[k] * y[n - k]</code>'],
      solution: FILTER + FILTER_USE,
    },
    {
      say: `<p>What can a filter do to a sine? Only two things: change its <b>level</b>, and shift it in
        <b>time</b>. Never its frequency. So a filter is fully described by one arrow per frequency: its length is the
        <b>gain</b>, its angle the <b>turn</b> (phase). That's the <b>frequency response</b>, and you can work it out
        without playing a single sample.</p>
        <p>The idea: a sine delayed by one sample is the same sine, turned back by the angle
        <code>w = 2π f / SR</code>. Delayed k samples: turned back by <code>k·w</code>, which is the arrow
        <code>(cos kw, −sin kw)</code>. Put a sine in, a sine comes out, and the recipe from the last step becomes</p>
        <pre>y × (a0 + a1·turn1 + a2·turn2)
   = x × (b0 + b1·turn1 + b2·turn2)</pre>
        <p>So add up the b's, each times its turned arrow: the <b>top</b> arrow. Do the same with the a's: the
        <b>bottom</b>. The response is top ÷ bottom, and dividing arrows is easy: lengths divide, angles subtract.</p>
        <p>The lab lends your <code>filter</code> from here on, and <code>curve(b, a)</code> draws a response.</p>`,
      task: `Write the top arrow's two sums (the bottom's are done). The computed gains should match the measured ones.`,
      code: gap(RESPONSE, `    tr += b[k] * Math.cos(k * w)
    ti -= b[k] * Math.sin(k * w)
`, `    // your turn: add b[k] times the arrow
    // (cos(k w), -sin(k w)) into tr and ti
`) + RESPONSE_USE,
      check: r => {
        const cases = [[[0.1], [1, -0.9], 1000], [[0.2, 0.3, -0.1], [1, -0.5, 0.25], 5000], [[1, -1], [1], 12000], [[1, 0, 1], [1, -1.2, 0.8], 300]];
        return agrees(r, 'response', cases.map(([b, a, f]) => ({ args: [b, a, f], test: v => {
          const want = P.response(b, a, f);
          if (!v || typeof v.mag !== 'number') return 'response( ) should give back { mag, phase }.';
          if (!near(v.mag, want.mag, 1e-6 * (1 + want.mag))) return `response([${b}], [${a}], ${f}).mag is ${fmt(v.mag)}; it should be ${fmt(want.mag)}. Both sums for the top arrow?`;
          return Math.abs(P.wrap(v.phase - want.phase)) < 1e-6 ? true : `The gain is right but the turn at ${f} Hz is ${fmt(v.phase)}; it should be ${fmt(want.phase)} (ti takes the sine away: ti -= ...).`;
        } })));
      },
      hints: ['<code>tr += b[k] * Math.cos(k * w)</code>', '<code>ti -= b[k] * Math.sin(k * w)</code> (minus: a delay turns the arrow backwards)'],
      solution: RESPONSE + RESPONSE_USE,
    },
    {
      say: `<p>Computed and measured agree to six places. Now: where do good <code>a</code> numbers come from?</p>
        <p>Picture a circle of radius 1 on a page: the <b>z-plane</b>. Frequencies live around its edge: 0 Hz at the
        right, and the angle of a frequency is that same <code>w = 2π f / SR</code>, so SR/4 is at the top and SR/2
        (Nyquist) is half-way round, at the left.</p>
        <p>A <b>pole</b> is a point you place in this plane, at radius <code>r</code> and the angle of the frequency
        you want (plus its mirror image below the line: for real sound they come in pairs). The pair gives you the
        feedback numbers:</p>
        <pre>a = [1, −2·r·cos(angle), r·r]</pre>
        <p>A pole is where the <i>bottom</i> arrow would be zero. A frequency whose spot on the circle passes close to
        the pole makes the bottom arrow tiny, and dividing by something tiny is a big gain: a <b>resonance</b>. The
        closer <code>r</code> is to 1, the narrower and the longer-ringing.</p>
        <p>The lab lends <code>response</code> now, and <code>zplane(b, a)</code> draws the poles (x) and zeros (o).</p>`,
      task: `Fill in <code>a</code>, and scale <code>b</code> so f0 comes through at exactly 1 (ask <code>response</code>). Then compare the measured width with the rule <code>(1 − r) × SR / π</code>.`,
      code: gap(gap(RESONATOR, 'let a = [1, -2 * r * Math.cos(angle), r * r]', '// your turn: the pole pair at radius r and this angle\n  let a = [1, 0, 0]'),
        '// scaled so f0 itself comes through at exactly 1\n  let b = [1 / response([1], a, f0).mag]', '// your turn: 1 over the gain response([1], a, f0) has,\n  // so f0 itself comes through at exactly 1\n  let b = [1]') + RESONATOR_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f0, rad] of [[1000, 0.99], [440, 0.999], [5000, 0.95]]) {
          const got = r.call('resonator', f0, rad);
          if (got.error) return got.error;
          const q = got.value;
          if (!isBA(q) || q.a.length !== 3) return 'resonator( ) should give back { b, a }, with three numbers in a.';
          if (!near(Math.sqrt(Math.abs(q.a[2])), rad, 1e-9) || !near(q.a[1], -2 * rad * Math.cos(2 * Math.PI * f0 / SR), 1e-9)) return `resonator(${f0}, ${rad}) has a = [${Array.from(q.a).map(fmt).join(', ')}]; it should be [1, −2·r·cos(angle), r·r] = [${P.resonator(f0, rad).a.map(fmt).join(', ')}].`;
          const g = P.response(q.b, q.a, f0).mag;
          if (!near(g, 1, 1e-6)) return `The poles are right; now ${f0} Hz comes through at ${fmt(g)}, not 1: b = [1 / response([1], a, f0).mag].`;
          const wd = widthOf(q.b, q.a, f0), rule = (1 - rad) * SR / Math.PI;
          if (Math.abs(wd / rule - 1) > 0.1) return `Its width is ${fmt(wd)} Hz; the rule says ${fmt(rule)}.`;
        }
        return r.shown.zplane ? true : 'Keep zplane(q.b, q.a): look at where the poles sit.';
      },
      hints: ['<code>let a = [1, -2 * r * Math.cos(angle), r * r]</code>', '<code>let b = [1 / response([1], a, f0).mag]</code>'],
      solution: RESONATOR + RESONATOR_USE,
    },
    {
      say: `<p>156 Hz measured, 153 by the rule. The radius is the whole story of a resonance:</p>
        <ul><li><b>width</b> at −3 dB ≈ <code>(1 − r) × SR / π</code> hertz</li>
        <li><b>ring</b>: tap it once and the ring's size after n samples is <code>r</code> to the power n. For it to be
        60 dB down (a thousandth: "T60") after t seconds, <code>r = e^(−6.91 / (t × SR))</code>, since
        e^−6.91 is 1/1000.</li>
        <li><b>r above 1</b>: the ring <i>grows</i> every sample, forever. The filter is <b>unstable</b>. One rule
        covers every filter there is: <b>all poles inside the circle</b>.</li></ul>
        <p>This is the bug you will actually meet: a filter that works for a while, or in one test, and then fills the
        output with enormous numbers (or <code>NaN</code>, "not a number", which silences a whole plug-in chain).</p>`,
      task: `<b>Bug hunt.</b> This bell should ring for half a second. Run it, read the z-plane and the two printed numbers, and fix the one character that's wrong.`,
      code: BELL.replace('Math.exp(-6.91 /', 'Math.exp(6.91 /'),
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f0, sec] of [[660, 0.5], [220, 0.2]]) {
          const got = r.call('bell', f0, sec);
          if (got.error) return got.error;
          const q = got.value;
          if (!q || !D.isList(q.a) || !D.isList(q.sound)) return 'Keep bell( ) giving back { a, sound }.';
          const rad = P.poleRadius(q.a);
          if (!(rad < 1)) return `bell(${f0}, ${sec}) has its poles at radius ${fmt(rad)}: outside the circle, so the ring grows. Which way should the exponent point?`;
          if (!finite(q.sound)) return 'The sound has numbers that aren\'t numbers in it (it blew up).';
          const at = Math.round(sec * SR), fall = dbOf(D.peakAbs(q.sound.slice(at, at + 600)), D.peakAbs(q.sound.slice(0, 600)));
          if (Math.abs(fall + 60) > 3) return `After ${sec} s the ring is ${fmt(fall)} dB down; it should be 60.`;
        }
        return true;
      },
      hints: ['The z-plane draws the poles in orange when they are outside the circle, and the radius prints as more than 1.', 'A radius under 1 needs a negative exponent: <code>Math.exp(-6.91 / (seconds * SR))</code>.'],
      solution: BELL,
    },
    {
      say: `<p>The <code>b</code> numbers come from the plane too, but they make silences. A <b>zero</b> is where the
        <i>top</i> arrow is zero. Put a pair of zeros <b>on</b> the circle at a frequency's angle and that frequency
        is removed completely:</p>
        <pre>b = [1, −2·cos(angle), 1]</pre>
        <p>(the pole formula with r = 1). Alone, though, those zeros also tilt everything else. The trick: add a pair
        of <b>poles at the same angle, just inside</b> (r = 0.99). From far away a pole and a zero that close look like
        the same point, and they cancel: flat. Only right next to them does the zero win. That's a <b>notch</b>, and
        <code>r</code> sets its width just as before.</p>`,
      task: `Fill in <code>b</code> and <code>a</code>. The whistle on the voice should vanish, and the voice shouldn't mind.`,
      code: gap(gap(NOTCH, '// two zeros ON the circle, at f0\'s angle\n  let b = [1, -2 * c, 1]', '// your turn: two zeros ON the circle, at f0\'s angle\n  let b = [1, 0, 1]'),
        '// two poles just inside it, at the same angle\n  let a = [1, -2 * r * c, r * r]', '// your turn: two poles at radius r, at the same angle\n  let a = [1, 0, 0]') + NOTCH_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        for (const [f0, rad] of [[1000, 0.99], [3000, 0.97]]) {
          const got = r.call('notch', f0, rad);
          if (got.error) return got.error;
          const q = got.value;
          if (!isBA(q)) return 'notch( ) should give back { b, a }.';
          const at = P.response(q.b, q.a, f0).mag;
          if (!(at < 0.001)) return `notch(${f0}, ${rad}) still lets ${f0} Hz through at ${fmt(at)}: the zeros go ON the circle, b = [1, -2 * c, 1].`;
          if (!(P.poleRadius(q.a) < 1)) return 'Its poles are on or outside the circle: a = [1, -2 * r * c, r * r].';
          for (const f of [f0 / 2, f0 * 2]) {
            const g = dbOf(P.response(q.b, q.a, f).mag);
            if (Math.abs(g) > 1) return `An octave away, at ${f} Hz, the gain is ${fmt(g)} dB; with the poles in place it should be within 1 dB of flat.`;
          }
        }
        return true;
      },
      hints: ['<code>let b = [1, -2 * c, 1]</code>', '<code>let a = [1, -2 * r * c, r * r]</code>'],
      solution: NOTCH + NOTCH_USE,
    },
    {
      say: `<p>Now a filter with <b>no feedback at all</b>: only b's. Tap it once and what comes out <i>is</i> the list
        <code>b</code>, and then nothing: a <b>finite impulse response</b>, FIR. (Feedback filters ring on in
        principle forever: IIR, infinite.) No poles, so an FIR can never blow up.</p>
        <p>The perfect low-pass (everything under <code>fc</code>, nothing over) has an impulse response called the
        <b>sinc</b>: <code>sin(π c t) / (π c t)</code>, with <code>c = 2·fc / SR</code>. It goes on forever both ways,
        so you cut out the middle <code>taps</code> samples. Cutting is a rectangular window, and you know what that
        does: leakage. So fade it with a proper window (Blackman here). That is a <b>windowed sinc</b>.</p>
        <p>More taps, steeper filter: the roll-off from nearly-all to nearly-nothing is about
        <code>4 × SR / taps</code> hertz wide.</p>`,
      task: `Write the sinc. <code>turn</code> is already π c t, so it's <code>sin(turn) / turn</code>, and 1 where <code>t</code> is 0 (0 ÷ 0 otherwise). Read the dB figures and the three delays.`,
      code: gap(SINC, 'let s = t === 0 ? 1 : Math.sin(turn) / turn', '// your turn: sin(turn) / turn (and 1 when t is 0)\n    let s = 1') + SINC_USE,
      check: r => agrees(r, 'sincLowpass', [[101, 2000], [51, 6000]].map(([taps, fc]) => ({ args: [taps, fc], test: h => {
        if (!D.isList(h) || h.length !== taps) return `sincLowpass(${taps}, ${fc}) should give back ${taps} numbers.`;
        const g = f => P.response(h, [1], f).mag;
        if (!near(g(fc), 0.5, 0.02)) return `At the cutoff (${fc} Hz) the gain should be a half (−6 dB); it's ${fmt(g(fc))}. Is the sinc sin(π c t) / (π c t)?`;
        return listIs(P.sincLowpass(taps, fc), 1e-9, `sincLowpass(${taps}, ${fc})`)(h);
      } }))),
      hints: ['<code>a ? b : c</code> means "if a then b, else c".', '<code>let s = t === 0 ? 1 : Math.sin(turn) / turn</code>'],
      solution: SINC + SINC_USE,
    },
    {
      say: `<p>−6 dB at the cutoff, −76 dB by 4000 Hz, and the 99%-to-1% roll-off measures 1940 Hz against the rule's
        4 × 48000 / 101 = 1901.</p>
        <p>And those three delays were all exactly <b>50 samples</b>: (taps − 1) / 2. Because the list is the same
        forwards and backwards, every frequency is delayed by the same amount, so wave shapes survive. That's
        <b>linear phase</b>. Your resonator can't do it: measured the same way it holds 1000 Hz back by 10.7 samples and
        500 Hz by about half of one.</p>`,
      quiz: { q: 'A linear-phase low-pass at 100 Hz with a roll-off 50 Hz wide needs about 4 × 48000 / 50 = 3840 taps. A singer monitors through it, live. What happens?',
        options: ['they hear themselves 40 ms late: half the taps, 1920 samples', 'nothing: a filter with no feedback has no delay', 'it may blow up, with that many taps'], answer: 0,
        why: 'Right: linear phase costs (taps − 1) / 2 samples of delay, and steep filters low down need a lot of taps. Live, you reach for biquads: five numbers, almost no delay, and the phase bends. Offline or in mastering, the delay is free. Your Quell offers both: minimum phase at a latency of N, or linear phase at N + N/2.',
        wrong: { 1: 'It has no feedback, but each output sample is built from the 3840 inputs around it, and half of those haven\'t arrived yet.', 2: 'An FIR has no poles, so it can\'t blow up however long it is. The cost is time.' } },
    },
  ],
  outro: `Poles ring, zeros silence, the circle is the frequency axis, and inside it is safe. The lab lends <code>filter</code>, <code>response</code>, <code>resonator</code>, <code>notch</code>, <code>sincLowpass</code>, <code>roots</code>, and draws with <code>zplane</code> and <code>curve</code>. Next: the same five numbers, chosen by formula.`,
};

// ------------------------------------------------------------------ 13. the phase vocoder, properly

const WRAP = `function wrap(angle) {
  let turns = Math.round(angle / (2 * Math.PI))
  return angle - 2 * Math.PI * turns
}
`;
const TRUEFREQ = `function trueFreq(x, at, k, N, hop) {
  let w = hann(N)
  // bin k's angle in the frame that starts at \`start\`
  function angleAt(start) {
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) {
      frame[n] = x[start + n] * w[n]
    }
    let X = fft(frame)
    return Math.atan2(X.im[k], X.re[k])
  }
  // how far bin k's arrow turned in one hop...
  let turned = angleAt(at + hop) - angleAt(at)
  // ...and how far the bin's own centre would have turned
  let expected = 2 * Math.PI * k * hop / N
  let extra = wrap(turned - expected)
  return (k + extra * N / (2 * Math.PI * hop)) * SR / N
}
`;
const TRUEFREQ_USE = `
let x = new Float64Array(8192)
let step = 2 * Math.PI * 441.3 / SR
for (let n = 0; n < x.length; n++) {
  x[n] = Math.sin(step * n)
}
let k = Math.round(441.3 * 2048 / SR)
print('bin', k, 'is centred on', k * SR / 2048, 'Hz')
let found = trueFreq(x, 1000, k, 2048, 64)
print('the sine is at', found, 'Hz')
`;
const PV = `function pvStretch(x, factor) {
  let N = 2048, K = N / 2 + 1
  let hs = 512  // the hop in the OUTPUT (synthesis)
  let w = hann(N)
  let len = Math.round(x.length * factor)
  let out = new Float64Array(len + 2 * N)
  let last = new Float64Array(K)   // angles, a frame ago
  let synth = new Float64Array(K)  // angles in the output
  let prev = 0
  for (let f = 0; ; f++) {
    // where this frame starts in the input
    let at = Math.round(f * hs / factor)
    if (at + N > x.length) break
    let ha = at - prev  // the hop in the INPUT (analysis)
    prev = at
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) {
      frame[n] = x[at + n] * w[n]
    }
    let X = fft(frame)
    let re = new Float64Array(N), im = new Float64Array(N)
    for (let k = 0; k < K; k++) {
      let mag = Math.hypot(X.re[k], X.im[k])
      let angle = Math.atan2(X.im[k], X.re[k])
      if (f === 0) synth[k] = angle
      else {
        let expected = 2 * Math.PI * k * ha / N
        // the true turn over ha samples
        let extra = wrap(angle - last[k] - expected)
        let turn = expected + extra
        // the same speed, kept up for hs samples
        synth[k] += turn / ha * hs
      }
      last[k] = angle
      re[k] = mag * Math.cos(synth[k])
      im[k] = mag * Math.sin(synth[k])
      if (k > 0 && k < N / 2) {       // the mirror half
        re[N - k] = re[k]
        im[N - k] = -im[k]
      }
    }
    let y = ifft(re, im).re
    // overlap-add, evened out
    for (let n = 0; n < N; n++) {
      out[f * hs + n] += y[n] * w[n] * 2 / 3
    }
  }
  return out.slice(0, len)
}
`;
const PV_TURN = `        // the true turn over ha samples
        let extra = wrap(angle - last[k] - expected)
        let turn = expected + extra
        // the same speed, kept up for hs samples
        synth[k] += turn / ha * hs
`;
const PV_USE = `
let y = pvStretch(tune, 2)
print(tune.length, 'samples in,', y.length, 'out')
gram(stft(y, 1024, 256), { top: 4000 })
play(y)
`;
const BUG_USE = `
let x = new Float64Array(SR)
let step = 2 * Math.PI * 440 / SR
for (let n = 0; n < SR; n++) {
  x[n] = 0.5 * Math.sin(step * n)
}
print('440 Hz goes in at 0.5')
for (let factor of [2, 1.5]) {
  let y = pvStretch(x, factor)
  let level = strength(y.slice(9600, 33600), 440)
  print('stretched by', factor, 'it comes out at', level)
}
`;
const SHIFT = `function pitchShift(x, semitones) {
  // 12 semitones is times 2
  let ratio = Math.pow(2, semitones / 12)
  // longer (or shorter), same pitch
  let long = pvStretch(x, ratio)
  let len = Math.floor((long.length - 1) / ratio)
  let y = new Float64Array(len)
  for (let n = 0; n < len; n++) {
    let t = n * ratio  // \`ratio\` samples on, each time
    let i = Math.floor(t)
    let frac = t - i  // how far from sample i to i + 1
    y[n] = long[i] + (long[i + 1] - long[i]) * frac
  }
  return y
}
`;
const SHIFT_USE = `
let y = pitchShift(tune, 7)           // a fifth up
print(tune.length, 'samples in,', y.length, 'out')
let before = yin(tune.slice(4000, 6048)).f0
let after = yin(y.slice(4000, 6048)).f0
print('the first note was', before, 'and is now', after)
print('that is times', after / before)
print('a fifth is times', Math.pow(2, 7 / 12))
play(y)
`;
const LOCKED = `function pvLocked(x, factor) {
  let N = 2048, K = N / 2 + 1, hs = 512
  let w = hann(N)
  let len = Math.round(x.length * factor)
  let out = new Float64Array(len + 2 * N)
  let last = new Float64Array(K)
  let synth = new Float64Array(K)
  let mag = new Float64Array(K)
  let angle = new Float64Array(K)
  let prev = 0
  for (let f = 0; ; f++) {
    let at = Math.round(f * hs / factor)
    if (at + N > x.length) break
    let ha = at - prev
    prev = at
    let frame = new Float64Array(N)
    for (let n = 0; n < N; n++) {
      frame[n] = x[at + n] * w[n]
    }
    let X = fft(frame)
    for (let k = 0; k < K; k++) {
      mag[k] = Math.hypot(X.re[k], X.im[k])
      angle[k] = Math.atan2(X.im[k], X.re[k])
    }
    if (f === 0) synth.set(angle)
    else {
      // the plain vocoder, as before
      for (let k = 0; k < K; k++) {
        let expected = 2 * Math.PI * k * ha / N
        let extra = wrap(angle[k] - last[k] - expected)
        synth[k] += (expected + extra) / ha * hs
      }
      // the peaks: louder than two neighbours each side
      let tops = []
      for (let k = 2; k < K - 2; k++) {
        let left = Math.max(mag[k - 1], mag[k - 2])
        let right = Math.max(mag[k + 1], mag[k + 2])
        if (mag[k] > left && mag[k] >= right) tops.push(k)
      }
      for (let i = 0; i < tops.length; i++) {
        let p = tops[i]
        // this peak's patch: half-way to its neighbours
        let below = i > 0 ? tops[i - 1] : -p
        let above = 2 * K
        if (i < tops.length - 1) above = tops[i + 1]
        let from = Math.floor((below + p) / 2) + 1
        let to = Math.floor((p + above) / 2)
        to = Math.min(K - 1, to)
        for (let k = from; k <= to; k++) {
          if (k === p) continue
          // locked to the peak
          synth[k] = synth[p] + angle[k] - angle[p]
        }
      }
    }
    last.set(angle)
    let re = new Float64Array(N), im = new Float64Array(N)
    for (let k = 0; k < K; k++) {
      re[k] = mag[k] * Math.cos(synth[k])
      im[k] = mag[k] * Math.sin(synth[k])
      if (k > 0 && k < N / 2) {
        re[N - k] = re[k]
        im[N - k] = -im[k]
      }
    }
    let y = ifft(re, im).re
    for (let n = 0; n < N; n++) {
      out[f * hs + n] += y[n] * w[n] * 2 / 3
    }
  }
  return out.slice(0, len)
}
`;
const LOCKED_USE = `
// how loud the middle of a sound is (its rms)
function loudness(x) {
  let a = Math.floor(x.length * 0.2)
  let b = Math.floor(x.length * 0.8), sum = 0
  for (let n = a; n < b; n++) sum += x[n] * x[n]
  return Math.sqrt(sum / (b - a))
}
let sweep = chirp(200, 4000, 1.5)  // a sine sliding up
print('the sweep:       ', loudness(sweep))
print('plain vocoder x2:', loudness(pvStretch(sweep, 2)))
print('phase-locked x2: ', loudness(pvLocked(sweep, 2)))
play(pvLocked(voice, 2))
`;

const steady = (y, from, to) => { const q = [0, 1, 2].map(i => D.rms(y, from + (to - from) * i / 3, from + (to - from) * (i + 1) / 3)); return Math.max(...q) / Math.max(1e-12, Math.min(...q)); };
/** is this a working time-stretch? (a 440 Hz sine at 0.5 must come out at 440 Hz and 0.5, for each factor) */
function stretches(r, name, factors, why) {
  const bad = ran(r); if (bad) return bad;
  const x = sineOf(440, SR, 0.5);
  for (const fac of factors) {
    const got = r.call(name, x, fac);
    if (got.error) return got.error;
    const y = got.value, len = Math.round(SR * fac);
    if (!D.isList(y) || Math.abs(y.length - len) > 4) return `${name}(x, ${fac}) of one second should give back ${len} samples; it gave ${y && y.length}.`;
    const a = D.level(y, 440, SR, 6000, len - 6000);
    if (!near(a, 0.5, 0.04)) return `Stretched by ${fac}, a 440 Hz sine at 0.5 comes out at ${fmt(a)}. ${why}`;
    if (steady(y, 6000, len - 6000) > 1.1) return `Stretched by ${fac}, the sine wobbles in loudness. ${why}`;
  }
  return true;
}

export const vocoder = {
  id: 'vocoder', title: 'the phase vocoder, properly', minutes: 26, bench: 'lab',
  blurb: 'the true frequency inside a bin, time-stretch and pitch-shift by advancing phases, the bug that hides at ×2, and phase locking around peaks',
  steps: [
    {
      say: `<p>In the freeze lesson you kept each bin's <b>step</b>: how far its arrow turned in one hop. Here is what
        that step is worth.</p>
        <p>Between two frames <code>hop</code> samples apart, a sine sitting exactly on bin k's centre turns by
        <code>expected = 2π·k·hop / N</code>. A real sine is a little off-centre, so it turns a little more or less.
        That <b>extra</b> turn tells you exactly how far off:</p>
        <pre>true frequency = (k + extra × N / (2π × hop)) × SR / N</pre>
        <p>One catch. An angle is only known up to whole turns: 370° and 10° look identical. So the difference must be
        <b>wrapped</b> back into −π…π: take away the nearest whole number of turns
        (<code>Math.round</code> finds it).</p>
        <p>Bins are 23 Hz apart at N = 2048, and this finds a sine to a thousandth of a hertz. Your Partials does it in
        its resynthesis (<code>fromAudio</code> in <code>Source/Image.h</code>): two frames a 32nd of a window apart,
        "a second frame, a little later, gives the true frequency of each bin".</p>`,
      task: `Write <code>wrap</code>, and the <code>extra</code> line that uses it.`,
      code: `function wrap(angle) {
  // your turn: take away the nearest whole number
  // of turns
  // (one turn is 2 * Math.PI)
  return angle
}

` + gap(TRUEFREQ, 'let extra = wrap(turned - expected)', '// your turn: turned minus expected, wrapped\n  let extra = 0') + TRUEFREQ_USE,
      check: r => {
        const w = agrees(r, 'wrap', [[7, 7 - 2 * Math.PI], [-4, -4 + 2 * Math.PI], [1, 1], [20, 20 - 6 * Math.PI], [-0.5, -0.5]].map(([a, want]) => ({ args: [a], test: v => near(v, want, 1e-9) ? true : `wrap(${a}) gave ${fmt(v)}; it should be ${fmt(want)} (the same angle, within half a turn of 0).` })));
        if (w !== true) return w;
        return agrees(r, 'trueFreq', [1000, 441.3, 2550.9].map(f => ({ args: [sineOf(f, 8192), 1000, Math.round(f * 2048 / SR), 2048, 64], test: v => near(v, f, 0.05) ? true : `A ${f} Hz sine came back as ${fmt(v)} Hz${near(v, Math.round(f * 2048 / SR) * SR / 2048, 0.01) ? ': that\'s just the bin\'s centre. extra = wrap(turned - expected).' : '.'}` })));
      },
      hints: ['How many whole turns? <code>Math.round(angle / (2 * Math.PI))</code>. Take that many times 2π away.', '<code>let extra = wrap(turned - expected)</code>'],
      solution: WRAP + '\n' + TRUEFREQ + TRUEFREQ_USE,
    },
    {
      say: `<p>Now <b>time-stretching</b>: longer, same pitch. Read frames from the input every <code>ha</code>
        samples (the <b>analysis</b> hop) and overlap-add them into the output every <code>hs</code> (the
        <b>synthesis</b> hop). Stretch factor = hs / ha.</p>
        <p>Just spacing the frames out isn't enough: each frame's sines would no longer join up with the frame
        before's. So, per bin, like the freeze but live:</p>
        <ol><li>from the analysis, the true <b>turn</b> over <code>ha</code> samples: <code>expected</code> plus the
        wrapped extra;</li>
        <li>that's a speed of <code>turn / ha</code> per sample. Keep the output's own angle (<code>synth[k]</code>)
        and move it on at that speed for <code>hs</code> samples.</li></ol>
        <p>Magnitudes are copied over untouched. The lab lends <code>wrap</code> now. A <code>for</code> with nothing
        in the middle, <code>for (let f = 0; ; f++)</code>, runs until a <code>break</code>.</p>`,
      task: `Write the two lines: <code>turn</code>, and moving <code>synth[k]</code> on. The tune should play at half speed, in tune.`,
      code: gap(PV, PV_TURN, `        // your turn: expected, plus the wrapped
        // difference (angle - last[k] - expected)
        let turn = 0
        // your turn: move synth[k] on at the speed
        // turn / ha, for hs samples
`) + PV_USE,
      check: r => stretches(r, 'pvStretch', [2, 0.5], 'turn = expected + wrap(angle - last[k] - expected), then synth[k] += turn / ha * hs.'),
      hints: ['<code>let turn = expected + wrap(angle - last[k] - expected)</code>', '<code>synth[k] += turn / ha * hs</code>'],
      solution: PV + PV_USE,
    },
    {
      say: `<p>Someone tidied the vocoder. They reasoned: <i>expected + (angle − last − expected) is just
        angle − last</i>, so they wrote <code>let turn = angle - last[k]</code>. Their test, a stretch by 2, passed
        perfectly, so it shipped. Then a user tried 1.5.</p>`,
      task: `<b>Bug hunt.</b> Run it: fine at 2, wrecked at 1.5. Put it right, and work out why 2 hid it.`,
      code: gap(PV, PV_TURN, `        // the turn over ha samples
        let turn = angle - last[k]
        // the same speed, kept up for hs samples
        synth[k] += turn / ha * hs
`) + BUG_USE,
      check: r => stretches(r, 'pvStretch', [1.5, 0.75, 2], 'The measured turn is only known up to whole turns: wrap what is left after taking expected away, then add expected back.'),
      hints: ['<code>angle - last[k]</code> is never more than one turn, but the bin really turned <code>expected</code>, which is many turns. The whole turns are missing.',
        'Missing m whole turns, times hs / ha: at a factor of 2 that is 2m whole turns in the output, which changes nothing. At 1.5 it is 1.5m: half a turn out.',
        '<code>let expected = 2 * Math.PI * k * ha / N</code> and <code>let turn = expected + wrap(angle - last[k] - expected)</code>'],
      solution: PV + BUG_USE,
    },
    {
      say: `<p>The lesson in that bug: test a stretcher at a factor that isn't a whole number.</p>
        <p><b>Pitch-shifting</b> is the same machine plus one step. To go up by a ratio (a fifth is
        2^(7/12) ≈ 1.498): stretch by that ratio, then play the result back that much <i>faster</i>. Faster undoes the
        length and raises the pitch.</p>
        <p>Playing faster means reading the list at positions like 3.47. For now, join the dots: a value between
        sample <code>i</code> and sample <code>i + 1</code>, <code>frac</code> of the way along (<b>linear
        interpolation</b>). It dulls the top a little; the lesson on changing rates does it properly.</p>
        <p>The lab lends <code>pvStretch(x, factor)</code>, and <code>yin(x).f0</code> to measure the result.</p>`,
      task: `Write the reading line, then check the measured pitch against a fifth.`,
      code: gap(SHIFT, 'y[n] = long[i] + (long[i + 1] - long[i]) * frac', '// your turn: long[i], plus frac of the way\n    // to long[i + 1]\n    y[n] = 0') + SHIFT_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = new Float64Array(SR);
        for (let n = 0; n < SR; n++) for (let k = 1; k <= 5; k++) x[n] += 0.4 / k * Math.sin(2 * Math.PI * 220 * k * n / SR);
        for (const st of [7, -5]) {
          const got = r.call('pitchShift', x, st);
          if (got.error) return got.error;
          const y = got.value, want = 220 * Math.pow(2, st / 12);
          if (!D.isList(y) || Math.abs(y.length / SR - 1) > 0.02) return `pitchShift(x, ${st}) should come back about as long as it went in (48000); it gave ${y && y.length}.`;
          const f = D.yin(y.slice(16000, 18048), SR, 80).f0;
          if (Math.abs(f / want - 1) > 0.01) return `Shifted by ${st} semitones, a 220 Hz note measures ${fmt(f)} Hz; it should be ${fmt(want)}.`;
        }
        return true;
      },
      hints: ['<code>y[n] = long[i] + (long[i + 1] - long[i]) * frac</code>'],
      solution: SHIFT + SHIFT_USE,
    },
    {
      say: `<p>Listen closely to a stretched voice: slightly hollow, as if it had moved to the back of the room. That
        is <b>phasiness</b>, and it has a cause you can measure.</p>
        <p>One sine doesn't live in one bin: the Hann window spreads it over three or four, and their angles are tied
        to each other. The plain vocoder moves every bin on by itself. Small errors pull the neighbours apart, and
        then they partly cancel. On a sliding sine it is brutal: stretched ×2, it comes out at <b>half</b> its level.</p>
        <p>The cure is Laroche and Dolson's <b>identity phase locking</b> (1999). Find the peaks. Only a peak gets the
        phase arithmetic. Every other bin belongs to its nearest peak and is <b>locked</b> to it, keeping the angle it
        had relative to that peak in the analysis frame:</p>
        <pre>synth[k] = synth[peak] + angle[k] − angle[peak]</pre>`,
      task: `Write the locking line (it's inside the loop over each peak's patch of bins). The sweep should keep its loudness.`,
      code: gap(LOCKED, '// locked to the peak\n          synth[k] = synth[p] + angle[k] - angle[p]', '// your turn: lock bin k to the peak p') + LOCKED_USE,
      check: r => {
        const s = stretches(r, 'pvLocked', [1.5], 'The plain part should still work.');
        if (s !== true) return s;
        const sw = D.chirp(200, 4000, 1.5), got = r.call('pvLocked', sw, 2);
        if (got.error) return got.error;
        const y = got.value, keep = D.rms(y, 0.2 * y.length, 0.8 * y.length) / D.rms(sw, 0.2 * sw.length, 0.8 * sw.length);
        return keep > 0.9 ? true : `The stretched sweep keeps only ${fmt(keep * 100)}% of its level (the plain vocoder: 48%). Lock every non-peak bin: synth[k] = synth[p] + angle[k] - angle[p].`;
      },
      hints: ['<code>synth[k] = synth[p] + angle[k] - angle[p]</code>', 'It\'s the formula from the text, with <code>p</code> for the peak. The line above skips the peak itself (<code>continue</code> means "on to the next one").'],
      solution: LOCKED + LOCKED_USE,
    },
    {
      say: `<p>0.17 against 0.35: the plain vocoder lost half the sweep, the locked one 2%.</p>
        <p>One thing neither fixes. Stretch a single <b>click</b> by 2 and measure where 90% of its energy went: the
        plain vocoder smears it over <b>43 ms</b> (the whole 2048-sample window), the locked one over a little under 20 ms. A click is
        every bin agreeing at one instant, and a vocoder's whole method is to let each sine run on at its own speed,
        which un-agrees them.</p>`,
      quiz: { q: 'What do good stretchers do when a frame holds a transient (a drum hit, a consonant)?',
        options: ['for that frame, put every bin back on the phase it was analysed with, so the click lines up again', 'use a much longer window, for more detail', 'turn the transient down so the smear is quieter'], answer: 0,
        why: 'Yes: a phase reset at the transient. Your Partials does exactly this: its resynthesis image marks the columns where a transient starts and stores every partial\'s analysed phase, and "at a transient, put every partial back on its analysed phase" is the comment on its sharpening code in Source/Engine.h.',
        wrong: { 1: 'The smear is as long as the window: 4096 samples would smear a click over 85 ms.', 2: 'Quieter, and still smeared: the attack is the part of a drum you hear most.' } },
    },
  ],
  outro: `True frequencies, stretch, shift, the wrap, and locking: many time-stretch buttons have this engine inside. The lab lends <code>wrap</code> and <code>pvStretch(x, factor, { lock: true })</code>.`,
};
