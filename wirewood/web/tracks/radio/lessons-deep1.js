// going deep: filters to order, and staying in tune
import { S, fill, call, tries, equals, about, near, isList, show } from './deep-kit.js';
import * as m from './modes.js';
import * as rf from './rf.js';

const FIR = S`function fir(cut, rate, n) {
  let f = cut / rate, h = [], mid = (n - 1) / 2, sum = 0
  for (let k = 0; k < n; k++) {
    let x = k - mid
    let sinc = 2 * f
    if (x !== 0) {
      sinc = Math.sin(2 * Math.PI * f * x) / (Math.PI * x)
    }
    let w = 0.54 - 0.46 * Math.cos(2 * Math.PI * k / (n - 1))
    h.push(sinc * w)
    sum += sinc * w
  }
  return h.map(v => v / sum)
}
`;
/** Hz between the last place a filter still passes (-1 dB) and the first place it stays under -50 dB */
const widthOf = (h, rate) => {
  let pass = 0, stop = 0;
  const step = rate / h.length / 40;
  for (let f = 0; f <= rate / 2; f += step) { const g = m.gainDb(h, f, rate); if (g > -1) pass = f; if (g > -50) stop = f; }
  return stop - pass;
};

export const filters = {
  id: 'filters', title: 'filters to order', minutes: 28, bench: 'radio', chapter: 'going deep', chapterNote: 'the parts inside a real receiver, and the codes that ride on it',
  blurb: 'Work out your own taps, pay only for the steepness you need, and slow down without letting neighbours in.',
  steps: [
    {
      say: S`<p>A neighbour 1.5 kHz away is a thousand times stronger than the station you want. <code>rf.lowpass</code> has 101 taps whatever you ask of it. Now you make the taps yourself.</p>
<p>A <b>tap</b> is one weight in a sliding average. The weights that cut perfectly at <code>cut</code> Hz are known. They are a ripple called a <b>sinc</b>:</p>
<pre>x = how far this tap is from the middle one
f = cut / rate
tap = sin(2π · f · x) / (π · x)
at x = 0, where that would be 0/0:  2 · f</pre>
<p>A perfect sinc never ends. Chop it off and the ends ring, so loud neighbours leak in. The cure is a <b>window</b>: weights that fade the ends towards nothing. This one is Richard Hamming's.</p>`,
      task: 'Fill in the sinc. The window and the last line, which makes the taps add up to 1, are there already.',
      ...fill(S`
function fir(cut, rate, n) {
  let f = cut / rate, h = [], mid = (n - 1) / 2, sum = 0
  for (let k = 0; k < n; k++) {
    let x = k - mid
    let sinc = ⟪2 * f
    if (x !== 0) {
      sinc = Math.sin(2 * Math.PI * f * x) / (Math.PI * x)
    }¦1        // your turn⟫
    let w = 0.54 - 0.46 * Math.cos(2 * Math.PI * k / (n - 1))
    h.push(sinc * w)
    sum += sinc * w
  }
  return h.map(v => v / sum)
}

let h = fir(1500, 48000, 101)
scope(h)
for (let hz of [0, 1000, 1500, 3000, 6000]) {
  print(hz, 'Hz:', rf.gainDb(h, hz, 48000).toFixed(1), 'dB')
}`),
      check: tries('fir', () => [[1500, 48000, 101], [3000, 12000, 63]].map(([cut, rate, n]) => [`A cut at ${cut} Hz with ${n} taps`, [cut, rate, n], h => {
        if (!isList(h) || h.length !== n) return `I expected a list of ${n} taps`;
        if (h.some(v => !Number.isFinite(v))) return 'a tap is not a number. Look at x = 0, where the division is 0/0';
        const g = f => m.gainDb(h, f, rate);
        if (!near(g(cut), -6, 0.6)) return `at the cut a windowed sinc stands at -6 dB, and yours at ${g(cut).toFixed(1)}`;
        const far = Math.max(g(cut * 1.9), g(rate * 0.45));
        return far < -48 || `far above the cut it still lets ${far.toFixed(1)} dB through`;
      }])),
      hints: ['Start with <code>let sinc = 2 * f</code>, then replace it when <code>x !== 0</code>.', '<code>Math.sin(2 * Math.PI * f * x) / (Math.PI * x)</code>'],
    },
    {
      say: S`<p>At the cut the filter is only half open (−6 dB). Between "passes" and "stops" lies a slope, the <b>transition band</b>, and its width is what you pay for. Measure it for a few lengths.</p>`,
      task: 'Write <code>width(h, rate)</code>. Step up from 0 Hz in steps of 10. Remember the last frequency that is still above −1 dB, and the last one still above −50 dB. Give back the distance between them. The last number printed is taps × width / rate.',
      ...fill(FIR + S`
function width(h, rate) {
  let pass = 0, stop = 0
  ⟪for (let hz = 0; hz <= rate / 2; hz += 10) {
    let g = rf.gainDb(h, hz, rate)
    if (g > -1) pass = hz
    if (g > -50) stop = hz
  }¦// your turn⟫
  return stop - pass
}

for (let n of [51, 101, 201]) {
  let hz = width(fir(3000, 48000, n), 48000)
  print(n, 'taps:', hz, 'Hz,', (n * hz / 48000).toFixed(2))
}`),
      check: tries('width', () => [[51, 48000], [151, 48000], [101, 12000]].map(([n, rate]) => { const h = m.fir(rate / 16, rate, n, 'hamming'); return [`${n} taps at ${rate} a second`, [h, rate], about(widthOf(h, rate), 25, ' Hz')]; })),
      hints: ['<code>for (let hz = 0; hz &lt;= rate / 2; hz += 10)</code>, and inside it <code>rf.gainDb(h, hz, rate)</code>.', 'Two <code>if</code>s: above −1 sets <code>pass</code>, above −50 sets <code>stop</code>.'],
    },
    {
      say: S`<p>The last column hardly moves. Twice the taps, half the width: <b>taps ≈ 2.6 × rate / width</b> for this window and these two limits. Other windows have other numbers (a Blackman leaks less and needs more taps), but the shape of the rule stays.</p>
<p>It explains a lot about receivers. Steepness is counted against the <i>rate</i>, so the same 200 Hz slope costs 625 taps at 48000 a second and 39 at 3000.</p>`,
      task: 'Write <code>tapsFor(width, rate)</code>: the number of taps for a slope of that many Hz. Round up, and if the number is even add one, so there is a middle tap.',
      ...fill(FIR + S`
function tapsFor(width, rate) {
  ⟪let n = Math.ceil(2.6 * rate / width)
  return n % 2 ? n : n + 1¦return 101⟫
}

print(tapsFor(1000, 48000), tapsFor(200, 48000))
print(tapsFor(200, 3000))`),
      check: tries('tapsFor', () => [[1000, 48000], [500, 48000], [200, 3000], [600, 12000]].map(([w, rate]) => [`${w} Hz wide at ${rate} a second`, [w, rate], n => {
        if (!Number.isInteger(n) || n < 3 || n > 5000) return `I expected a whole number of taps, and got ${show(n)}`;
        if (n % 2 === 0) return `${n} is even, so no tap sits in the middle`;
        const got = widthOf(m.fir(rate / 8, rate, n, 'hamming'), rate);
        if (got > w * 1.06) return `with ${n} taps the slope is ${Math.round(got)} Hz, too wide`;
        return got > w * 0.75 || `${n} taps give ${Math.round(got)} Hz. That is steeper than asked, and every tap costs time`;
      }])),
      hints: ['<code>Math.ceil(2.6 * rate / width)</code> rounds up.', '<code>n % 2</code> is 1 for an odd number and 0 for an even one.'],
    },
    {
      say: S`<p>This receiver goes from 48000 to 12000 samples a second. The wanted tone is at 700 Hz. Its author hears another one, at 1000 Hz, that isn't on the band at all.</p>
<p>What is on the band is a strong tone at 13000 Hz. At 12000 samples a second, 13000 turns exactly like 1000.</p>`,
      task: 'Repair <code>slow(s)</code>, so that the ghost at 1000 Hz is at least 60 dB below full strength and 700 Hz keeps its −20 dB.',
      ...fill(S`
function slow(s) {
  ⟪let h = rf.fir(3000, s.rate, 101)
  return rf.decimate(rf.filter(s, h), 4)¦let x = rf.decimate(s, 4)
  let h = rf.fir(3000, x.rate, 101)
  return rf.filter(x, h)⟫
}

let x = slow(rf.crowd())
spectrum(x)
print('wanted, 700 Hz:', rf.level(x, 700).toFixed(1), 'dB')
print('ghost, 1000 Hz:', rf.level(x, 1000).toFixed(1), 'dB')`),
      check: r => tries('slow', [['The crowded band', [m.crowd()], x => {
        if (!rf.isIQ(x)) return 'I expected IQ back';
        if (!near(x.rate, 12000, 1) || !near(x.i.length, 6000, 60)) return `I expected about 6000 samples at 12000 a second, and got ${x.i.length} at ${x.rate}`;
        const want = m.level(x, 700), ghost = m.level(x, 1000);
        if (want < -21) return `the wanted tone has sunk to ${want.toFixed(1)} dB`;
        return ghost < -60 || `the ghost stands at ${ghost.toFixed(1)} dB. Once 13000 Hz has folded onto 1000 Hz, no filter can tell it from a real 1000`;
      }]])(r),
      hints: ['Which comes first, the filter or the throwing away?', 'Filter at the old rate, then <code>rf.decimate</code>. The taps are worked out for the rate they run at: <code>s.rate</code>.'],
    },
    {
      say: S`<p>That works, and it wastes three quarters of its effort: it computes filtered samples and then throws them away. Each output of an FIR depends only on inputs, never on earlier outputs, so you may skip the ones you won't keep.</p>
<p>Real receivers do exactly this. Written for hardware it is called a <b>polyphase decimator</b>.</p>`,
      task: 'Write <code>firDown(x, h, m)</code> for a plain list <code>x</code>: output <code>k</code> is the sum of <code>h[j] * x[k * m - j]</code> over all taps, where an <code>x</code> before the start counts as 0. Compute nothing you don\'t keep.',
      ...fill(S`
function firDown(x, h, m) {
  let out = []
  ⟪for (let n = 0; n < x.length; n += m) {
    let sum = 0
    for (let j = 0; j < h.length && j <= n; j++) {
      sum += h[j] * x[n - j]
    }
    out.push(sum)
  }¦// your turn⟫
  return out
}

let x = rf.crowd(0.1).i
let y = firDown(x, rf.fir(3000, 48000, 101), 4)
y.rate = 12000
spectrum(y)
print(x.length, 'in,', y.length, 'out')`),
      check: r => {
        const h0 = Array.from(m.fir(3000, 48000, 41)), x = m.gauss(400, 5);
        for (const d of [4, 3]) {
          let reads = 0;
          const h = new Proxy(h0, { get(t, k) { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return t[k]; } });
          const a = call(r, 'firDown', x, h, d);
          if (a.why) return a.why;
          const want = [];
          for (let n = 0; n < 400; n += d) { let s = 0; for (let j = 0; j < 41 && j <= n; j++) s += h0[j] * x[n - j]; want.push(s); }
          if (!isList(a.v) || a.v.length !== want.length) return `400 samples keeping one in ${d} make ${want.length}, and yours made ${isList(a.v) ? a.v.length : 'no list'}.`;
          const bad = want.findIndex((v, k) => !near(a.v[k], v, 1e-6));
          if (bad >= 0) return `Output ${bad} should be ${show(want[bad])}, and yours is ${show(a.v[bad])}.`;
          if (reads > want.length * 41 * 1.6) return `The numbers are right, but it read the taps ${reads} times and ${want.length * 41} would do. Step through <code>x</code> in jumps of <code>m</code>.`;
        }
        return true;
      },
      hints: ['The outer loop goes <code>n += m</code>.', 'Inside: <code>for (let j = 0; j &lt; h.length &amp;&amp; j &lt;= n; j++) sum += h[j] * x[n - j]</code>.'],
    },
    {
      say: S`<p>A steep FIR has one more price. The output lags the input by half the taps: <code>(n − 1) / 2</code> samples, the same for every frequency, so shapes survive (it is called <b>linear phase</b>). 625 taps at 48000 are 6.5 ms. At 3000 a second, 39 taps are 6.3 ms: steepness costs time, wherever you do it.</p>`,
      quiz: {
        q: 'You need a 300 Hz wide Morse filter with a 200 Hz slope, from a 48000 Hz stream, on a small chip. What do you build?',
        options: ['one 625-tap filter at 48000, then keep every 16th sample', 'keep every 16th sample, then a 39-tap filter at 3000', 'a short, lazy filter and decimate by 16 in one or two steps, then the 39-tap filter at 3000', 'the 625-tap filter, since fewer taps mean a worse slope'],
        answer: 2,
        why: 'Yes. The early filters only have to stop what would fold onto the few hundred Hz you keep, so their slopes may be wide and cheap. The steep one runs last, where a tap costs a sixteenth.',
        wrong: { 0: 'It works, at the highest price: a slope counted against 48000. Even skipping the outputs you drop, you multiply far more than you need.', 1: 'Cheap, and everything between 1500 and 24000 Hz has folded in before the filter sees it.', 3: 'The slope depends on taps and rate together. At 3000 a second 39 taps are as steep as 625 at 48000.' },
      },
    },
  ],
  outro: `Filter wide and cheap while the stream is fast, steep when it is slow. When you see a receiver's block diagram with three filters in a row, that is why.`,
};

const DETECT = S`function detect(i, q, phase) {
  let c = Math.cos(phase), s = Math.sin(phase)
  return Math.atan2(q * c - i * s, i * c + q * s)
}
`;
/** run a learner's pll and hand back the average angle left over in the last quarter, or why not */
const leftover = (r, s, ...gains) => {
  const a = call(r, 'pll', s, ...gains);
  if (a.why) return a;
  if (!isList(a.v) || a.v.length !== s.i.length) return { why: 'I expected <code>pll</code> to give back a list with one leftover angle per sample.' };
  const last = Array.from(a.v).slice(-Math.floor(s.i.length / 4));
  if (last.some(v => !Number.isFinite(v))) return { why: 'The angles are not all numbers.' };
  return { v: last.reduce((x, y) => x + y, 0) / last.length, rms: Math.sqrt(last.reduce((x, y) => x + y * y, 0) / last.length) };
};

export const pll = {
  id: 'pll', title: 'staying in tune', minutes: 30, bench: 'radio',
  blurb: 'A loop that follows a drifting station by turning until nothing is left over, and what its bandwidth costs.',
  steps: [
    {
      say: S`<p>No two crystals agree. A receiver one part in a million off is 145 Hz out at 145 MHz, and it drifts as it warms. First, measure how far off you are.</p>
<p>A carrier <code>f</code> Hz off centre turns by the same angle from each sample to the next: <code>2π · f / rate</code>. One such angle is noisy. Average the <i>arrows</i> before you take the angle, and the noise cancels. The arrow between two samples is this sample times the mirror image (<b>conjugate</b>) of the one before:</p>
<pre>re = i[k]·i[k-1] + q[k]·q[k-1]
im = q[k]·i[k-1] - i[k]·q[k-1]</pre>`,
      task: 'Write <code>offset(s)</code>: add up all <code>re</code> and all <code>im</code>, take one <code>Math.atan2(im, re)</code>, and turn it into Hz.',
      ...fill(S`
function offset(s) {
  let re = 0, im = 0
  ⟪for (let k = 1; k < s.i.length; k++) {
    re += s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1]
    im += s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1]
  }
  return Math.atan2(im, re) * s.rate / (2 * Math.PI)¦return 0        // your turn⟫
}

let s = rf.carrier(37, { noise: 0.3 })
constellation(s)
print('off by', offset(s).toFixed(1), 'Hz')`),
      check: tries('offset', () => [[37, 0.3], [-120, 0.3], [260, 0.5]].map(([hz, noise]) => [`A carrier ${hz} Hz off`, [m.carrier(hz, { noise })], about(hz, 3, ' Hz')])),
      hints: ['The loop starts at 1, because sample 0 has no sample before it.', 'An angle per sample, times samples per second, over 2π, is turns per second: <code>angle * s.rate / (2 * Math.PI)</code>.'],
    },
    {
      say: S`<p>One measurement goes stale. A <b>phase-locked loop</b> (PLL) keeps measuring. It holds its own angle, <code>phase</code>, and for every sample it asks: how far is the signal ahead of me? That leftover angle is the <b>error</b>. Then it turns itself by a small part of it, <code>alpha</code>.</p>`,
      task: 'In <code>pll</code>: call <code>detect</code> with this sample and <code>phase</code>, put the answer in <code>out</code>, and add <code>alpha</code> times it to <code>phase</code>. Then read the two lines it prints.',
      ...fill(DETECT + S`
function pll(s, alpha) {
  let phase = 0, out = []
  for (let k = 0; k < s.i.length; k++) {
    ⟪let e = detect(s.i[k], s.q[k], phase)
    out.push(e)
    phase += alpha * e¦// your turn⟫
  }
  return out
}

for (let hz of [0, 5]) {
  let left = pll(rf.carrier(hz), 0.1)
  let end = left.slice(-500).reduce((a, b) => a + b, 0) / 500
  scope(left, { rate: 1000 })
  print(hz, 'Hz off: leftover angle at the end', end.toFixed(2))
}`),
      check: r => {
        for (const [hz, alpha] of [[0, 0.1], [5, 0.1], [5, 0.2], [-8, 0.2]]) {
          const a = leftover(r, m.carrier(hz), alpha), want = 2 * Math.PI * hz / 1000 / alpha;
          if (a.why) return a.why;
          if (!near(a.v, want, 0.05)) return `With a carrier ${hz} Hz off and alpha ${alpha} the leftover should settle at ${want.toFixed(2)}, and yours is at ${a.v.toFixed(2)}.`;
        }
        return true;
      },
      hints: ['<code>let e = detect(s.i[k], s.q[k], phase)</code>.', 'Then <code>out.push(e)</code> and <code>phase += alpha * e</code>.'],
    },
    {
      say: S`<p>On frequency it settles at 0. 5 Hz off it stays 0.31 radians behind for ever: to keep turning, this loop needs an error to push it. The leftover is <code>2π · f / (rate · alpha)</code>.</p>
<p>Give it a memory. <code>speed</code> is how much it turns per sample without being pushed, and it learns from the same error, more slowly, with a second gain <code>beta</code>. This makes it a <b>second-order</b> loop.</p>`,
      task: 'Each sample: add <code>beta * e</code> to <code>speed</code>, then turn <code>phase</code> by <code>speed</code> as well as by <code>alpha * e</code>.',
      ...fill(DETECT + S`
let speed = 0

function pll(s, alpha, beta) {
  let phase = 0, out = []
  speed = 0
  for (let k = 0; k < s.i.length; k++) {
    let e = detect(s.i[k], s.q[k], phase)
    out.push(e)
    ⟪speed += beta * e
    phase += speed + alpha * e¦phase += alpha * e⟫
  }
  return out
}

let left = pll(rf.carrier(5), 0.1, 0.005)
scope(left, { rate: 1000 })
let end = left.slice(-500).reduce((a, b) => a + b, 0) / 500
print('leftover', end.toFixed(3))
let hz = speed * 1000 / (2 * Math.PI)
print('it learned', hz.toFixed(1), 'Hz')`),
      check: r => {
        for (const hz of [5, -12, 20]) {
          const a = leftover(r, m.carrier(hz, { seconds: 4 }), 0.1, 0.005);
          if (a.why) return a.why;
          if (Math.abs(a.v) > 0.02) return `With a carrier ${hz} Hz off, ${a.v.toFixed(2)} radians are still left over at the end. <code>speed</code> should have learned to do that turning.`;
          if (a.rms > 0.3) return `With a carrier ${hz} Hz off the loop swings about (${a.rms.toFixed(2)} radians on average) instead of settling.`;
        }
        return true;
      },
      hints: ['<code>speed += beta * e</code>', '<code>phase += speed + alpha * e</code>'],
    },
    {
      say: S`<p>Two gains are awkward to pick by hand. People pick a <b>loop bandwidth</b> <code>bw</code> in Hz instead: how fast a change the loop follows. And a <b>damping</b> <code>z</code>, usually 0.707, so that it settles without swinging. The gains follow:</p>
<pre>t = bw / rate / (z + 1 / (4·z))
d = 1 + 2·z·t + t²
alpha = 4·z·t / d
beta  = 4·t² / d</pre>
<p>A wide loop also follows the noise. Its angle jitters with a variance of about <code>2 · bw / rate</code> times that of the noise, so half the bandwidth is half the jitter power.</p>`,
      task: 'Write <code>gains(bw, rate, z)</code>, giving back <code>{ alpha, beta }</code>.',
      ...fill(S`
function gains(bw, rate, z) {
  ⟪let t = bw / rate / (z + 1 / (4 * z))
  let d = 1 + 2 * z * t + t * t
  return { alpha: 4 * z * t / d, beta: 4 * t * t / d }¦return { alpha: 0.1, beta: 0.1 }⟫
}

for (let bw of [2, 10, 50]) {
  let g = gains(bw, 1000, 0.707)
  let hz = rf.pll(rf.carrier(5), g.alpha, g.beta).hz
  scope(hz, { rate: 1000 })
  print(bw, 'Hz:', g.alpha.toFixed(4), g.beta.toFixed(6))
}`),
      check: tries('gains', () => [[2, 1000, 0.707], [50, 1000, 0.707], [30, 8000, 1]].map(([bw, rate, z]) => [`${bw} Hz at ${rate} a second, damping ${z}`, [bw, rate, z], g => {
        const w = m.loopGains(bw, rate, z);
        if (!g || typeof g !== 'object') return 'I expected { alpha, beta }';
        for (const k of ['alpha', 'beta']) if (!near(g[k], w[k], w[k] * 0.002)) return `${k} should be ${show(w[k])}, and yours is ${show(g[k])}`;
        return true;
      }])),
      hints: ['Mind the brackets: <code>bw / rate / (z + 1 / (4 * z))</code>.', '<code>return { alpha: 4 * z * t / d, beta: 4 * t * t / d }</code>'],
    },
    {
      say: S`<p>A satellite passes overhead. Its carrier slides by 60 Hz every second (the <b>Doppler</b> shift, the same as a passing siren), and the signal is noisy. Too narrow a loop is left behind by the slide. Too wide a loop shakes with the noise and can slip whole turns.</p>`,
      task: 'Find a bandwidth for which the speed it reports stays within 2 Hz of the truth over the last second, on average. The printed table helps; add your own rows.',
      ...fill(S`
function choose() {
  return ⟪30¦2⟫        // loop bandwidth in Hz
}

let truth = k => -60 + 60 * k / 1000
let s = rf.carrier(-60, { sweep: 60, noise: 0.5 })
for (let bw of [2, 100, choose()]) {
  let g = rf.loopGains(bw, 1000)
  let hz = rf.pll(s, g.alpha, g.beta).hz
  let sum = 0
  for (let k = 1000; k < 2000; k++) {
    sum += (hz[k] - truth(k)) ** 2
  }
  scope(hz, { rate: 1000 })
  let off = Math.sqrt(sum / 1000)
  print(bw, 'Hz loop: off by', off.toFixed(1), 'Hz')
}`),
      check: r => {
        const a = call(r, 'choose');
        if (a.why) return a.why;
        if (!(a.v > 0 && a.v <= 300)) return `A loop bandwidth of ${show(a.v)} Hz makes no loop. Try something between 1 and 100.`;
        const g = m.loopGains(a.v, 1000);
        for (const seed of [81, 91, 101]) {
          const hz = m.pll(m.carrier(-60, { sweep: 60, noise: 0.5, seed }), g.alpha, g.beta).hz;
          let sum = 0;
          for (let k = 1000; k < 2000; k++) sum += (hz[k] - (-60 + 60 * k / 1000)) ** 2;
          const off = Math.sqrt(sum / 1000);
          if (off > 2) return `On three noisy passes, a loop of ${a.v} Hz was off by ${off.toFixed(1)} Hz on one of them. ${a.v < 30 ? 'Is it too slow for the slide?' : 'Is it following the noise?'}`;
        }
        return true;
      },
      hints: ['2 Hz loses the slide and 100 Hz shakes. The answer lies between, and there is more than one.', 'Try 10, 20 and 30.'],
    },
    {
      quiz: {
        q: 'Your loop holds a weak, steady beacon well. When you switch on, though, it takes half a minute to find the beacon 80 Hz away, or never does. What is the usual cure?',
        options: ['a wide loop for good, so that it always finds the beacon', 'start with a coarse measurement or a wide loop, then narrow it once it has locked', 'more damping, so that it moves faster', 'a larger alpha and beta = 0, which reacts at once'],
        answer: 1,
        why: 'Yes. Finding and holding want different bandwidths. The offset you measured in step 1 puts the loop close, and then a narrow loop keeps the noise out.',
        wrong: { 0: 'It would find it, and then shake with the noise for ever. On a weak signal it slips.', 2: 'Damping decides how much it overshoots. How far and how fast it can reach is the bandwidth.', 3: 'Without beta it has no memory of the frequency: it lags for ever, and 80 Hz off it needs more push than an angle can give.' },
      },
    },
  ],
  outro: `The same loop sits in every GPS receiver, in the chip that sets a radio's channel, and in the next lesson, on a tone that radio stations hide above the music.`,
};
