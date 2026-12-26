// going deep, the last lesson: a quell of your own, a resonance suppressor that runs in real time.
// The reference maths is in deep.js; the checks measure what your code does.
import * as D from './dsp.js';
import * as P from './deep.js';
import { ran, noise, near, fmt, gap, dbOf } from './checks.js';

const SR = 48000;

const LIVE = `function live(N, hop, change) {
  let w = hann(N)
  let past = new Float64Array(N)  // the last N samples
  let due = new Float64Array(N)  // sums still growing
  let since = 0  // samples since a frame

  function frame() {
    let X = fft(past.map((v, n) => v * w[n]))
    change(X)
    let z = ifft(X.re, X.im).re
    due.copyWithin(0, hop)       // move along by a hop
    due.fill(0, N - hop)
    for (let n = 0; n < N; n++) due[n] += z[n] * w[n] * 2 / 3
    past.copyWithin(0, hop)      // make room for a hop
  }

  return block => block.map(v => {
    past[N - hop + since] = v
    let out = due[since]
    since++
    if (since === hop) {
      frame()
      since = 0
    }
    return out
  })
}
`;
const LIVE_USE = `
// the host sends blocks of any size it likes
function run(process, x, sizes) {
  let y = [], at = 0
  for (let i = 0; at < x.length; i++) {
    let size = sizes[i % sizes.length]
    y.push(...process(x.slice(at, at + size)))
    at += size
  }
  return y
}
let same = X => {}  // changes nothing
let x = voice.slice(20000, 32000)
let one = run(live(1024, 256, same), x, [64])
let two = run(live(1024, 256, same), x, [512, 33, 100])
let worst = 0, off = 0
for (let n = 1024; n < x.length; n++) {
  worst = Math.max(worst, Math.abs(one[n] - x[n - 1024]))
  off = Math.max(off, Math.abs(one[n] - two[n]))
}
print('difference from the input, 1024 later:', worst)
print('difference between block sizes:', off)
show(one)
`;
const OVER = `function sticksOut(L) {
  let over = new Float64Array(L.length)
  for (let k = 0; k < L.length; k++) {
    // a quarter of an octave each way, and 2 bins at least
    let half = Math.round(k * 0.19) + 2
    let sum = 0, count = 0
    for (let j = k - half; j <= k + half; j++) {
      if (j < 0 || j >= L.length) continue
      sum += L[j]
      count++
    }
    over[k] = L[k] - sum / count
  }
  return over
}
`;
const OVER_USE = `
// the average level of each bin in the ringing half
let frames = stft(harsh.slice(40000), 2048, 512)
let L = new Float64Array(1025)
for (let k = 0; k < 1025; k++) {
  for (let m of frames) L[k] += db(m[k]) / frames.length
}
let over = sticksOut(L)
let top = 0
for (let k = 1; k < 1025; k++) {
  if (over[k] > over[top]) top = k
}
print('sticks out most at', top * SR / 2048, 'Hz')
print('by', over[top], 'dB')
spectrum(L.map(v => Math.pow(10, v / 20)), { top: 8000 })
play(harsh)
`;
const MIRROR = `function cutBand(X, lo, hi, gain) {
  let N = X.re.length
  for (let k = 1; k < N / 2; k++) {
    let f = k * SR / N
    if (f < lo || f > hi) continue
    X.re[k] *= gain
    X.im[k] *= gain
    X.re[N - k] *= gain
    X.im[N - k] *= gain
  }
}
`;
const MIRROR_USE = `
// take 40 dB (a hundredth) out of 2600 to 3600 Hz
let y = stream(harsh, 256, 2048, 512, X => {
  cutBand(X, 2600, 3600, 0.01)
})
let before = db(bandLevel(harsh, 2900, 3300, 40000))
let after = db(bandLevel(y, 2900, 3300, 42048))
print('asked for -40 dB, got', after - before)
spectrum(mags(fft(y.slice(50000, 66384))), { top: 8000 })
`;
const GLIDE = `function step(now, target, hop, attack, release) {
  let seconds = target > now ? attack : release
  let part = 1 - Math.exp(-hop / SR / seconds)
  return now + (target - now) * part
}
`;
const GLIDE_USE = `
// a cut of 12 dB is wanted from frame 10 to frame 40
let cut = 0, line = []
for (let t = 0; t < 120; t++) {
  let want = t >= 10 && t < 40 ? 12 : 0
  cut = step(cut, want, 512, 0.02, 0.2)
  line.push(cut)
}
print('one frame in:', line[10])
print('at the end of the ringing:', line[39])
print('0.2 seconds later:', line[39 + 19])
show(line.map(v => v / 12))
`;
const QUELL = `function quell(x, depth) {
  let N = 2048, hop = 512
  let cut = new Float64Array(N / 2 + 1)   // dB, for each bin
  let wet = stream(x, 256, N, hop, X => {
    let over = excess(mags(X).map(v => db(v)))
    for (let k = 1; k < N / 2; k++) {
      // 3 dB may stick out; of the rest, \`depth\` is cut
      let want = Math.max(0, over[k] - 3) * depth
      cut[k] = glide(cut[k], want, hop / SR, 0.02, 0.2)
      let gain = Math.pow(10, -cut[k] / 20)
      for (let j of [k, N - k]) {
        X.re[j] *= gain
        X.im[j] *= gain
      }
    }
  })
  // the wet sound is N samples late: so must the dry be
  let delta = new Float64Array(x.length)
  for (let n = N; n < x.length; n++) {
    delta[n] = x[n - N] - wet[n]
  }
  return { wet, delta }
}
`;
const QUELL_USE = `
let { wet, delta } = quell(harsh, 0.8)
let tell = (what, lo, hi) => {
  let dry = db(bandLevel(harsh, lo, hi, 40000))
  print(what, db(bandLevel(wet, lo, hi, 42048)) - dry, 'dB')
}
tell('the ringing, 3000 to 3200:', 3000, 3200)
tell('below it, 600 to 2000:    ', 600, 2000)
tell('above it, 5000 to 9000:   ', 5000, 9000)
gram(stft(wet, 2048, 512), { top: 8000 })
play(wet)
// play(delta)     // and this is what was taken out
`;

/** feed x through a block processor in blocks of the given sizes, over and over */
function feed(process, x, sizes) {
  const y = new Float64Array(x.length);
  for (let at = 0, i = 0; at < x.length; i++) {
    const s = sizes[i % sizes.length], b = process(x.slice(at, at + s));
    if (!D.isList(b) || b.length !== Math.min(s, x.length - at)) return null;
    y.set(b, at); at += s;
  }
  return y;
}

export const quell = {
  id: 'quell', title: 'a quell of your own', minutes: 32, bench: 'lab',
  blurb: 'the capstone: a resonance suppressor that runs live, with attack, release and a button to hear what it took',
  steps: [
    {
      say: `<p>Everything so far had the whole sound in hand. A plug-in gets a <b>block</b>: 64 samples, or 512, or 33 when the
        host feels like it, and has to give the same number back at once. An FFT wants 1024 at a time. So something must
        collect and wait.</p>
        <p><code>live(N, hop, change)</code> keeps the last N samples in <code>past</code>. After every <code>hop</code> new
        ones it makes a frame, lets <code>change(X)</code> do what it likes to the spectrum, and adds the result into
        <code>due</code>, from which samples leave one by one. The hop has nothing to do with the block. That's the whole
        secret.</p>
        <p>The first sample of a frame leaves when the last one has come in: N samples late. This is the <b>latency</b>, and a
        plug-in tells its host about it.</p>`,
      task: `Write the counting: one more sample since the last frame; and once there are <code>hop</code> of them, make a <code>frame()</code> and start counting again.`,
      code: gap(LIVE, `    since++
    if (since === hop) {
      frame()
      since = 0
    }`, `    // your turn: count, and every hop samples: frame()`) + LIVE_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = noise(6000, 5);
        let first = null;
        for (const [N, hop, sizes] of [[512, 128, [64]], [512, 128, [500, 33, 7]], [512, 128, [1]], [1024, 256, [300]]]) {
          let frames = 0;
          const made = r.call('live', N, hop, () => { frames++; });
          if (made.error) return made.error;
          if (typeof made.value !== 'function') return 'live( ) should give back a function that takes a block.';
          let y;
          try { y = feed(made.value, x, sizes); } catch (e) { return 'Your processor stopped with: ' + e.message; }
          if (!y) return 'Each block should come back as long as it went in.';
          if (!frames) return 'No frame was ever made, so nothing comes out. When since reaches hop, call frame().';
          if (Math.abs(frames - Math.floor(x.length / hop)) > 1) return `6000 samples with a hop of ${hop} should make ${Math.floor(x.length / hop)} frames; yours made ${frames}. Start counting from 0 again after each one.`;
          let worst = 0;
          for (let n = N; n < x.length; n++) worst = Math.max(worst, Math.abs(y[n] - x[n - N]));
          if (!(worst < 1e-6)) return `In blocks of ${sizes.join(', ')} the sound doesn't come back as it was, ${N} samples later (off by up to ${fmt(worst)}). Count samples, not blocks, and set since back to 0 after frame().`;
          if (N === 512) { if (first && first.some((v, n) => Math.abs(v - y[n]) > 1e-9)) return `Blocks of ${sizes.join(', ')} give another result than blocks of 64.`; first = first || y; }
        }
        return true;
      },
      hints: ['Two lines and an if: <code>since++</code>, then <code>if (since === hop)</code>.', '<code>if (since === hop) { frame(); since = 0 }</code>'],
      solution: LIVE + LIVE_USE,
    },
    {
      say: `<p>Now something to do in there. Listen to <code>harsh</code>: a soft hiss, and after half a second something
        starts ringing in it. Resonances like that sit in cymbals, voices, cheap microphones. An EQ cut would hurt the sound all the time.
        You want a cut that is there only when the ringing is.</p>
        <p>What is "ringing"? A bin that stands well above its <b>neighbourhood</b>. So average the levels around it, in dB,
        and look at the difference. The neighbourhood grows with frequency, half an octave in all, because ears count in octaves.
        A few dozen hertz matter at 100 Hz and mean nothing at 5000.</p>`,
      task: `<code>L</code> is a list of levels in dB. Write the average over the bins from <code>k − half</code> to <code>k + half</code>, leaving out those that don't exist, and how far bin k is above it.`,
      code: gap(OVER, `    let sum = 0, count = 0
    for (let j = k - half; j <= k + half; j++) {
      if (j < 0 || j >= L.length) continue
      sum += L[j]
      count++
    }
    over[k] = L[k] - sum / count`, `    // your turn: average L around k, and compare`) + OVER_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const flat = new Float64Array(400).fill(-20), bump = flat.map((v, k) => (k === 200 ? 0 : v));
        const a = r.call('sticksOut', flat), b = r.call('sticksOut', bump);
        if (a.error || b.error) return a.error || b.error;
        if (!D.isList(a.value) || a.value.length !== 400) return 'sticksOut( ) should give back one number for each bin.';
        if (a.value.some(v => !Number.isFinite(v))) return 'Some of the results aren\'t numbers. At the edges, skip the bins that don\'t exist and divide by how many you did add.';
        const edge = a.value.findIndex(v => Math.abs(v) > 1e-6);
        if (edge >= 0) return `In a flat spectrum nothing sticks out, but bin ${edge} is said to, by ${fmt(a.value[edge])} dB. Divide by the number of bins you really added.`;
        const want = 20 - 20 / 81;
        return near(b.value[200], want, 0.3) ? true : `One bin 20 dB above a flat floor should stick out by nearly 20 dB; yours says ${fmt(b.value[200])}. It is L[k] minus the average.`;
      },
      hints: ['Keep a <code>sum</code> and a <code>count</code>, and <code>continue</code> when j is under 0 or past the end.', 'Then <code>over[k] = L[k] - sum / count</code>'],
      solution: OVER + OVER_USE,
    },
    {
      say: `<p>It found it: about 3100 Hz. Next, turning bins down. The lab lends your loop from step 1 as
        <code>stream(x, block, N, hop, change)</code>.</p>
        <p>Here somebody wrote the cut and tried it with a gain of a hundredth, −40 dB. They got −6. They tried a gain
        of 0. Still −6.</p>`,
      task: `<b>Bug hunt.</b> What stays when a gain of 0 leaves exactly half? Repair <code>cutBand</code>.`,
      code: gap(MIRROR, `    X.im[k] *= gain
    X.re[N - k] *= gain
    X.im[N - k] *= gain`, `    X.im[k] *= gain`) + MIRROR_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = Float64Array.from({ length: 2048 }, (_, n) => Math.sin(2 * Math.PI * 128 * n / 2048) + Math.sin(2 * Math.PI * 300 * n / 2048));
        for (const g of [0, 0.5]) {
          const X = D.fft(x), got = r.call('cutBand', X, 2900, 3100, g);
          if (got.error) return got.error;
          const y = D.ifft(X.re, X.im), a = D.level(y.re, 3000), b = D.level(y.re, 300 * SR / 2048);
          if (!near(b, 1, 1e-3)) return `A sine outside the band changed too, from 1 to ${fmt(b)}.`;
          if (!near(a, g, 1e-3)) return `With a gain of ${g} a sine inside the band is left at ${fmt(a)}; it should be ${g}. ${near(a, (1 + g) / 2, 0.01) ? 'Half of every sine lives in bin N - k.' : ''}`;
          if (D.peakAbs(y.im) > 1e-6) return 'The two halves are no longer mirror images, so the sound has an imaginary part. Scale re and im of bin N - k by the same gain as bin k.';
        }
        return true;
      },
      hints: ['A real sine is two arrows, one in bin k and its twin in bin N − k. Which of them does the loop touch?', '<code>X.re[N - k] *= gain</code> and <code>X.im[N - k] *= gain</code>'],
      solution: MIRROR + MIRROR_USE,
    },
    {
      say: `<p>If the cut jumped to its new value at every frame, the hiss would bubble: random peaks come and go 94 times a
        second, and each would get a cut of its own. So the cut <b>glides</b>. Quickly up when a resonance starts (the <b>attack</b>),
        slowly back when it stops (the <b>release</b>), as in a compressor, but with one for every bin.</p>
        <p>A glide goes a fixed part of the remaining way at each step. To make it a time in seconds, however large the hop, the
        part is</p><pre>1 − e^(−hop / SR / seconds)</pre>
        <p>and after that many seconds it has gone 63% of the way.</p>`,
      task: `Pick the time (attack if the target is above now, release if not), work out <code>part</code>, and go that part of the way.`,
      code: gap(GLIDE, `  let seconds = target > now ? attack : release
  let part = 1 - Math.exp(-hop / SR / seconds)
  return now + (target - now) * part`, `  // your turn
  return target`) + GLIDE_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const go = (from, to, hop, a, rel, sec) => { let v = from; for (let i = 0; i < Math.round(sec * SR / hop); i++) { const g = r.call('step', v, to, hop, a, rel); if (g.error) return g; v = g.value; } return v; };
        for (const [from, to, hop, a, rel, name, sec] of [[0, 10, 480, 0.1, 1, 'attack', 0.1], [10, 0, 480, 0.1, 0.5, 'release', 0.5], [0, 10, 96, 0.1, 1, 'attack', 0.1]]) {
          const v = go(from, to, hop, a, rel, sec), want = to + (from - to) * Math.exp(-1);
          if (v && v.error) return v.error;
          if (!near(v, want, 0.05)) return `From ${from} towards ${to} with an ${name} of ${sec} s and a hop of ${hop}: after ${sec} s it should be at ${fmt(want)}, and yours is at ${fmt(v)}.`.replace('an release', 'a release');
        }
        return true;
      },
      hints: ['<code>let seconds = target > now ? attack : release</code>', '<code>let part = 1 - Math.exp(-hop / SR / seconds)</code>, then <code>return now + (target - now) * part</code>'],
      solution: GLIDE + GLIDE_USE,
    },
    {
      say: `<p>All the parts are on the table: the live loop, what sticks out, the mirror, the glide. Put them together. The lab lends
        the middle two as <code>excess(L)</code> and <code>glide(now, target, seconds per hop, attack, release)</code>.</p>
        <p>One more thing, and it's what makes such a tool usable: <b>delta</b>, what was taken away. Listen to it alone. If you hear only ringing, the setting
        is right. If you hear the music, it's too deep. It's the input minus the output, with a catch: the output is N samples
        late.</p>`,
      task: `Three lines. <code>want</code>: whatever is over 3 dB, times <code>depth</code>, never below 0. <code>gain</code>: a cut in dB as a factor. <code>delta[n]</code>: the input of N samples ago, minus the output.`,
      code: gap(gap(gap(QUELL, `Math.max(0, over[k] - 3) * depth`, `0                          // your turn`), `Math.pow(10, -cut[k] / 20)`, `1                          // your turn`), `    delta[n] = x[n - N] - wet[n]`, `    delta[n] = 0                          // your turn`) + QUELL_USE,
      check: r => {
        const bad = ran(r); if (bad) return bad;
        const x = P.harsh(), got = r.call('quell', x, 0.8), off = r.call('quell', x, 0);
        if (got.error || off.error) return got.error || off.error;
        const { wet, delta } = got.value || {}, N = 2048, from = 40000;
        if (!D.isList(wet) || !D.isList(delta) || wet.length !== x.length) return 'quell( ) should give back { wet, delta }, both as long as the input.';
        const cut = (y, lo, hi) => dbOf(P.bandLevel(y, lo, hi, from + N)) - dbOf(P.bandLevel(x, lo, hi, from));
        const none = cut(off.value.wet, 3000, 3200);
        if (Math.abs(none) > 0.5) return `With a depth of 0 nothing should change, but the ringing moved by ${fmt(none)} dB.`;
        const ring = cut(wet, 3000, 3200);
        if (ring > 1) return `The ringing got ${fmt(ring)} dB louder. A cut of 6 dB is a gain of about a half: 10 to the power of −cut / 20.`;
        if (ring > -5) return `The ringing went down by only ${fmt(Math.max(0, -ring))} dB; about 12 is right with a depth of 0.8. Look at want and gain.`;
        for (const [lo, hi] of [[600, 2000], [5000, 9000]]) { const c = cut(wet, lo, hi); if (c < -3) return `The ringing is down by ${fmt(-ring)} dB, but ${lo} to ${hi} Hz lost ${fmt(-c)} dB too. Only what is more than 3 dB over should be cut.`; }
        let worst = 0;
        for (let n = N; n < x.length; n++) worst = Math.max(worst, Math.abs(wet[n] + delta[n] - x[n - N]));
        return worst < 1e-5 ? true : `wet and delta together should be the input again, ${N} samples late; they are off by up to ${fmt(worst)}. It is x[n - N] - wet[n].`;
      },
      hints: ['<code>let want = Math.max(0, over[k] - 3) * depth</code>', '<code>let gain = Math.pow(10, -cut[k] / 20)</code>', '<code>delta[n] = x[n - N] - wet[n]</code>'],
      solution: QUELL + QUELL_USE,
    },
    {
      say: `<p>The ringing is down by 12 dB and the hiss by 2. Now change the <code>3</code>, the depth and the release, and
        listen to <code>delta</code> each time.</p>
        <p>What you have is the core of your own <b>Quell</b>. It too compares a spectrum with a smoothed one, and glides a cut
        per bin. It also gives you the choice this last question is about.</p>`,
      quiz: { q: 'A singer wants to hear themselves through the suppressor while recording. At N = 2048 they say it feels late. What do you offer?',
        options: ['A mode with a short window, or with filters steered by the analysis, and rougher aim in the lows', 'A smaller hop: 128 samples instead of 512', 'A smaller block size in the host', 'Nothing: 43 thousandths of a second can\'t be felt'], answer: 0,
        why: 'Yes. The delay is the window: 2048 / 48000 is 43 thousandths of a second. A window of 256 brings it to 5, with bins 188 Hz wide, too coarse for low resonances. The other way is to let the FFT only listen, and cut with biquads that add no such delay. Good tools let you choose, and use the long window in the mix.',
        wrong: { 1: 'More frames, a smoother glide, four times the work. The first sample of a frame still has to wait for the last: N samples.', 2: 'That takes away the host\'s own part of the delay. The window\'s 2048 samples stay.', 3: 'Singing into your own delayed voice is one of the first places people notice. Around 10 is where many start to complain.' } },
    },
  ],
  outro: `Filters from poles, from formulas and from sincs; phases kept in step; sounds as sines, noise, buzz and mouth; rates changed cleanly; and a processor that runs in blocks. The plug-in modules after this one build on these. Open the source of one of your own plug-ins and look for <code>hop</code>.`,
};
