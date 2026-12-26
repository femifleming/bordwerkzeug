// The deep chapter (lessons 10 to 14): speakers anywhere, third-order ambisonics, decoding, fast
// convolution and measuring with a sweep. deep.js is the reference the checks compare with.
import { fill } from '../../core/fill.js';
import * as D from './deep.js';
import * as S from './spatial.js';
import { COUNTS, MYSTERY, LOOPBACK } from './run.js';
import { Hint, attempt, get, num, list, close, gap, show } from './deep-help.js';

const J = String.raw, { rad } = S;
const RAD = 'const rad = d => d * Math.PI / 180\n';
const RING = 'const FIVE = [0, 30, -30, 110, -110].map(rad)   // centre, left, right, surrounds\n';
const check = f => r => attempt(r, () => f(r));
/** the learner's fn(args) against a list from the reference */
function same(r, name, args, want, tol = 1e-4, label) {
  const v = list(get(r, name, ...args), name, want.length);
  if (!close(v, want, tol)) throw new Hint(`${label || name + '( )'} gave ${show(v)}; I want ${show(Array.from(want))}.`);
}
const noiseFrom = (n, seed) => { const g = S.rng(seed); return Float32Array.from({ length: n }, () => g() * 2 - 1); };

export const deepLessons = [
  // ------------------------------------------------------------------ 10
  { id: 'deep-vbap', title: 'speakers anywhere: vbap', minutes: 30, bench: 'ir',
    chapter: 'expert: rooms full of speakers', chapterNote: 'place, encode, decode, compute, measure',
    blurb: 'vector base amplitude panning on rings and domes, and a number that says how sharp it is',
    steps: [
      { say: `<p>Real rooms rarely have speakers where the textbook wants them. Point a unit arrow at each of two
          speakers, and one at the sound. Ask what amounts g1 and g2 of the speaker arrows add up to the sound's
          arrow, then scale them so g1² + g2² = 1 (constant power). This is Ville Pulkki's <b>vector base amplitude
          panning</b>, VBAP. In the flat case the two amounts are g1 = sin(a2 − az) / sin(a2 − a1) and
          g2 = sin(az − a1) / sin(a2 − a1).</p>`,
        task: 'Write pair(az, a1, a2): the two gains, scaled to constant power.',
        ...fill(RAD + J`
function pair(az, a1, a2) {
  ⟪let d = Math.sin(a2 - a1)
  let g1 = Math.sin(a2 - az) / d, g2 = Math.sin(az - a1) / d
  let k = 1 / Math.hypot(g1, g2)
  return [g1 * k, g2 * k]¦return [0.5, 0.5]⟫
}
print(pair(rad(0), rad(30), rad(-30)))
`),
        check: check(r => { for (const [a, b, c] of [[0, 30, -30], [20, 30, -30], [60, 30, 110], [30, 30, -30]]) same(r, 'pair', [rad(a), rad(b), rad(c)], D.normed(D.pairGains(rad(a), rad(b), rad(c))), 1e-6, `pair at ${a}°`); return true; }),
        hints: ['Math.hypot(g1, g2) is the length to divide by.'] },
      { say: `<p>On a whole ring, only the two speakers either side of the sound should play. A simple way to find them:
          walk round the speakers in order of angle, try each neighbouring pair, and keep the one where neither gain is
          negative. A negative gain means the sound is not between those two.</p>`,
        task: 'ringPan(az, spk) gets the speaker angles in ring order. Give back one gain for each.',
        ...fill(RAD + RING + J`
const RING = [0, 30, 110, -110, -30].map(rad)   // the same five, in order round the circle
function ringPan(az, spk) {
  let out = spk.map(a => 0)
  ⟪for (let i = 0; i < spk.length; i++) {
    let j = (i + 1) % spk.length
    let d = Math.sin(spk[j] - spk[i])
    let g1 = Math.sin(spk[j] - az) / d, g2 = Math.sin(az - spk[i]) / d
    if (d > 0 && g1 >= -1e-9 && g2 >= -1e-9) {
      let k = 1 / Math.hypot(g1, g2)
      out[i] = g1 * k
      out[j] = g2 * k
    }
  }¦out[0] = 1   // everything in the first speaker⟫
  return out
}
print(ringPan(rad(70), RING))
`),
        check: check(r => { const spk = [0, 30, 110, -110, -30].map(rad);
          for (const a of [10, 70, 180, -60, 30, -15]) same(r, 'ringPan', [rad(a), spk], D.vbap2(rad(a), spk), 1e-6, `ringPan at ${a}°`); return true; }),
        hints: ['Pair i with (i + 1) % spk.length so the last one wraps to the first.', 'd above 0 rules out gaps of half a turn or more.'] },
      { say: `<p>How well will a set of gains be heard from the right place? Michael Gerzon's <b>energy vector</b> adds up
          the speaker arrows, each weighted by its gain squared, and divides by the total. Its direction predicts where
          a high sound seems to be. Its length is 1 for a single speaker and shorter the more the energy is spread:
          a blurrier image.</p>`,
        task: 'Write energyVec(g, spk), giving back [length, angle].',
        ...fill(RAD + J`
function energyVec(g, spk) {
  let x = 0, y = 0, E = 0
  for (let i = 0; i < g.length; i++) {
    ⟪let p = g[i] * g[i]
    x += p * Math.cos(spk[i])
    y += p * Math.sin(spk[i])
    E += p¦E = 1⟫
  }
  return [Math.hypot(x, y) / E, Math.atan2(y, x)]
}
print(energyVec([0.707, 0.707], [rad(30), rad(-30)]))
`),
        check: check(r => { for (const [g, spk] of [[[0.707, 0.707], [30, -30]], [[0, 1, 0], [30, 110, -110]], [[0.9, 0.436], [110, -110]]]) {
          const v = D.energyVector(g, spk.map(rad)); same(r, 'energyVec', [g, spk.map(rad)], [v.len, v.az], 1e-6, `energyVec(${show(g)})`); } return true; }),
        hints: ['Weight by g[i] squared, not g[i].'] },
      { say: `<p>With height, sounds sit on a dome and the speakers around them form triangles. Three speaker arrows,
          three gains: solve p = g1 l1 + g2 l2 + g3 l3. Cramer's rule does it with the <b>triple product</b>
          a · (b × c): g1 is p·(l2×l3) divided by l1·(l2×l3), and the others follow by rotating the letters.</p>`,
        task: 'Fill in the three gains.',
        ...fill(J`
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

function triple(p, l1, l2, l3) {
  let det = dot(l1, cross(l2, l3))
  let g = [⟪dot(p, cross(l2, l3)) / det,
    dot(p, cross(l3, l1)) / det,
    dot(p, cross(l1, l2)) / det¦0, 0, 0⟫]
  let k = 1 / Math.hypot(...g)
  return g.map(v => v * k)
}
print(triple([0.6, 0.64, 0.48], [1, 0, 0], [0, 1, 0], [0, 0, 1]))
`),
        check: check(r => { const l = [D.unit(rad(30)), D.unit(rad(-30)), D.unit(0, rad(45))];
          for (const [a, e] of [[0, 10], [15, 20], [-20, 5]]) { const p = D.unit(rad(a), rad(e)); same(r, 'triple', [p, ...l], D.vbap3(p, ...l), 1e-6); } return true; }),
        hints: ['The second is dot(p, cross(l3, l1)) / det.'] },
      { say: '<p>A sound panned by VBAP sits on one speaker when it points at one, and between two otherwise. As it moves, its width changes with it.</p>',
        quiz: { q: 'A sound circles a ring of 5 speakers and seems to pulse between sharp and blurry. What is the usual cure?',
          options: ['spread: pan several copies across a small angle and add the gains, then restore constant power', 'turn every gain up where it is blurry', 'use more than one gain per speaker', 'allow negative gains'],
          answer: 0, why: 'A minimum width keeps at least two speakers playing even when the sound points at one. The price is that nothing is ever very sharp.',
          wrong: { 1: 'Loudness is already constant; width is what changes.', 2: 'A speaker has one signal; this changes nothing.', 3: 'Negative gains mean the pair does not contain the direction.' } } },
    ] },

  // ------------------------------------------------------------------ 11
  { id: 'deep-hoa', title: 'higher-order ambisonics', minutes: 30, bench: 'ir',
    blurb: 'second and third order, turning a whole field, and how sharp each order can be',
    steps: [
      { say: `<p>First order is blurry. Order N adds more <b>spherical harmonics</b>, (N + 1)² channels in all. Order 2
          brings five, after W Y Z X, in ACN order with SN3D scaling (c = cos el, s = sin el):</p>
          <pre>4  V  √3/2 sin(2az) c²
5  T  √3/2 sin(az) sin(2el)
6  R  (3s² − 1) / 2
7  S  √3/2 cos(az) sin(2el)
8  U  √3/2 cos(2az) c²</pre>`,
        task: 'Complete encode2 with channels 4 to 8.',
        ...fill(RAD + J`
function encode2(az, el) {
  let c = Math.cos(el), s = Math.sin(el), h = Math.sqrt(3) / 2
  return [1, Math.sin(az) * c, s, Math.cos(az) * c,
    ⟪h * Math.sin(2 * az) * c * c,
    h * Math.sin(az) * Math.sin(2 * el),
    (3 * s * s - 1) / 2,
    h * Math.cos(az) * Math.sin(2 * el),
    h * Math.cos(2 * az) * c * c¦0, 0, 0, 0, 0⟫]
}
print(encode2(rad(45), 0))
`),
        check: check(r => { for (const [a, e] of [[45, 0], [90, 30], [-120, -50], [0, 90]]) same(r, 'encode2', [rad(a), rad(e)], D.encode3(rad(a), rad(e)).slice(0, 9), 1e-6, `encode2 at ${a}°, ${e}°`); return true; }),
        hints: ['Each line in the table is one entry, in the same order.'] },
      { say: `<p>Turning the field about the vertical mixes only partners: the cos and sin channel of one order n and
          one m. A pair with m turns by m times the yaw, because its pattern repeats m times round the circle. Channel
          numbers: the cos one is n(n+1)+m, the sin one n(n+1)−m. <code>encode3</code> is ready made here, all 16
          channels.</p>`,
        task: 'Write yaw(b, a) for any order.',
        ...fill(RAD + J`
function yaw(b, a) {
  let out = b.slice()
  let N = Math.sqrt(b.length) - 1
  for (let n = 1; n <= N; n++) for (let m = 1; m <= n; m++) {
    let ic = n * (n + 1) + m, is = n * (n + 1) - m
    ⟪let co = Math.cos(m * a), si = Math.sin(m * a)
    out[ic] = b[ic] * co - b[is] * si
    out[is] = b[ic] * si + b[is] * co¦// turn the pair (ic, is) by m times a⟫
  }
  return out
}
print(yaw(encode3(rad(30), 0), rad(20)))
`),
        check: check(r => { for (const [az, el, a] of [[30, 0, 20], [-70, 35, 135], [10, -20, -90]]) same(r, 'yaw', [D.encode3(rad(az), rad(el)), rad(a)], D.encode3(rad(az + a), rad(el)), 1e-6, `turning ${az}° by ${a}°`); return true; }),
        hints: ['The same rotation as X and Y at first order, with angle m × a.', 'Read from b, write to out.'] },
      { say: `<p>How sharp is order N? A virtual microphone aimed γ away from a source hears
          Σ (2n+1) P<sub>n</sub>(cos γ) / (N+1)², summed for n from 0 to N. P<sub>n</sub> are the <b>Legendre
          polynomials</b>: P₀ = 1, P₁ = x, and n P<sub>n</sub> = (2n−1) x P<sub>n−1</sub> − (n−1) P<sub>n−2</sub>.</p>`,
        task: 'Write beam(N, gamma), then look at the width printed for each order.',
        ...fill(RAD + J`
function beam(N, gamma) {
  let x = Math.cos(gamma), before = 1, P = x
  let sum = 1                          // the n = 0 term
  for (let n = 1; n <= N; n++) {
    ⟪sum += (2 * n + 1) * P
    let after = ((2 * n + 1) * x * P - n * before) / (n + 1)
    before = P
    P = after¦sum += 0⟫
  }
  return sum / ((N + 1) * (N + 1))
}
for (let N of [1, 3, 5, 7]) {
  let d = 0
  while (beam(N, rad(d)) > Math.SQRT1_2) d += 0.5
  print('order', N, 'beam width', 2 * d, 'degrees')
}
`),
        check: check(r => { for (const [N, g] of [[0, 1], [1, 0.5], [3, 1], [5, 2.2]]) { const v = num(get(r, 'beam', N, g), 'beam'); if (Math.abs(v - D.beam(N, g)) > 1e-6) return `beam(${N}, ${g}) is ${v.toFixed(3)}; I want ${D.beam(N, g).toFixed(3)}.`; } return true; }),
        hints: ['Add the current P, then work out the next one. The next is P(n+1).'] },
      { say: '<p>Order also limits how high in frequency the field is right. A rule of thumb: accurate up to about kr = N, where k = 2π f / c and r is the radius of the area you care about.</p>',
        quiz: { q: 'For one head (r about 9 cm, c = 343 m/s), roughly up to what frequency is third order accurate?',
          options: ['about 1.8 kHz', 'about 180 Hz', 'about 18 kHz', 'all of them, if the decoder is good'],
          answer: 0, why: 'f = N c / (2π r) is 3 × 343 / 0.565, about 1.8 kHz. Above that the reproduction is an approximation, and decoders change strategy.',
          wrong: { 1: 'Ten times too low: check 2π r in metres.', 2: 'That would need an order around 30.', 3: 'No decoder recovers detail the channels never held.' } } },
    ] },

  // ------------------------------------------------------------------ 12
  { id: 'deep-decode', title: 'decoding to real rooms and ears', minutes: 32, bench: 'ir',
    blurb: 'ring decoders, max-rE weights, an awkward 5.0 layout, headphones, and head tracking delay',
    steps: [
      { say: `<p>A <b>decoder</b> turns a field into speaker feeds. For an even flat ring of L speakers, the plain one
          (sampling) lets each speaker listen to the field in its own direction: for a source at az, speaker p gets
          (w₀ + 2 Σ w<sub>m</sub> cos(m (az − p))) / L, m from 1 to the order M. All w = 1 is the basic decoder.</p>`,
        task: 'Write decode(az, M, spk, w).',
        ...fill(RAD + J`
function decode(az, M, spk, w) {
  return spk.map(p => {
    let s = w[0]
    ⟪for (let m = 1; m <= M; m++) s += 2 * w[m] * Math.cos(m * (az - p))
    return s / spk.length¦return s⟫
  })
}
const square = [45, 135, -135, -45].map(rad)
print(decode(rad(45), 1, square, [1, 1]))
`),
        check: check(r => { const spk = [0, 45, 90, 135, 180, -135, -90, -45].map(rad);
          for (const a of [0, 30, -100]) same(r, 'decode', [rad(a), 3, spk, [1, 1, 1, 1]], spk.map(p => [1, 2, 3].reduce((s, m) => s + 2 * Math.cos(m * (rad(a) - p)), 1) / 8), 1e-6, `decode at ${a}°`); return true; }),
        hints: ['Add 2 w[m] cos(m (az − p)) for each m, then divide by the speaker count.'] },
      { say: `<p>The basic decoder sends sound, some of it upside down, to speakers on the far side. Weighting the higher
          orders down trades a wider main lobe for much smaller side lobes, and makes the energy vector as long as it can
          be. These are the <b>max-rE</b> weights, on a flat ring w<sub>m</sub> = cos(m π / (2M + 2)). Common practice
          is basic below a few hundred Hz and max-rE above.</p>`,
        task: 'Write maxre(M), a list of M + 1 weights, and compare the printed energy vector lengths.',
        ...fill(RAD + J`
function maxre(M) {
  let w = []
  for (let m = 0; m <= M; m++) w.push(⟪Math.cos(m * Math.PI / (2 * M + 2))¦1⟫)
  return w
}
const spk = [0, 45, 90, 135, 180, -135, -90, -45].map(rad)
for (let w of [[1, 1, 1, 1], maxre(3)]) {
  let x = 0, y = 0, E = 0
  for (let p of spk) {
    let g = w[0]
    for (let m = 1; m <= 3; m++) g += 2 * w[m] * Math.cos(-m * p)
    x += g * g * Math.cos(p); y += g * g * Math.sin(p); E += g * g
  }
  print('energy vector length', Math.hypot(x, y) / E)
}
`),
        check: check(r => { for (const M of [1, 3, 5]) same(r, 'maxre', [M], D.maxRE(M), 1e-6); return true; }),
        hints: ['cos(m π / (2M + 2))'] },
      { say: `<p>On a 5.0 layout the gaps are uneven, and sampling gets loud where speakers crowd and quiet in the holes.
          <b>AllRAD</b> (Zotter and Frank) decodes first to a ring of virtual speakers that is perfectly even, then
          places each of those onto the real ones with VBAP. <code>vbap2(az, spk)</code> is ready made.</p>`,
        task: 'Add each virtual speaker\'s gain, spread by vbap2, into the real feeds.',
        ...fill(RAD + RING + J`
function allrad(az, M, spk) {
  let out = spk.map(a => 0)
  for (let k = 0; k < 12; k++) {
    let v = 2 * Math.PI * k / 12        // a virtual speaker
    let g = 1
    for (let m = 1; m <= M; m++)
      g += 2 * Math.cos(m * Math.PI / (2 * M + 2)) * Math.cos(m * (az - v))
    g /= 12
    ⟪vbap2(v, spk).forEach((a, i) => { out[i] += g * a })¦// put g onto the real speakers⟫
  }
  return out
}
for (let d of [0, 70, 180])
  print(d, Math.hypot(...allrad(rad(d), 3, FIVE)))
`),
        check: check(r => { const spk = D.FIVE; for (const a of [0, 70, 180, -45]) same(r, 'allrad', [rad(a), 3, spk], D.allrad(rad(a), 3, spk), 1e-5, `allrad at ${a}°`); return true; }),
        hints: ['vbap2(v, spk) gives one gain per real speaker for direction v.'] },
      { say: `<p>For headphones, treat the virtual speakers as real: convolve each feed with the <b>HRIR</b> pair for its
          direction and add. Because decoder and HRIRs are both fixed, you can add them once, ahead of time, into one
          filter pair per ambisonic channel. Rotation then costs a small matrix, however many sources there are.
          Here <code>hrir(az)</code> is this module's toy head.</p>`,
        task: 'ears(az, spk, g): add up each speaker\'s HRIR pair times its gain. Give [left, right].',
        ...fill(RAD + J`
function ears(spk, g) {
  let L = new Array(64).fill(0), R = new Array(64).fill(0)
  spk.forEach((p, k) => {
    ⟪let [l, r] = hrir(p)
    for (let i = 0; i < 64; i++) {
      L[i] += g[k] * l[i]
      R[i] += g[k] * r[i]
    }¦// add this speaker's two responses⟫
  })
  return [L, R]
}
const square = [45, 135, -135, -45].map(rad)
let [L, R] = ears(square, [0.75, 0.25, -0.25, 0.25])
ir(L, 'left ear'); ir(R, 'right ear')
`),
        check: check(r => { const spk = [45, 135, -135, -45].map(rad), g = [0.75, 0.25, -0.25, 0.25], want = [new Float32Array(64), new Float32Array(64)];
          spk.forEach((p, k) => S.toyHrir(p).forEach((h, e) => h.forEach((v, i) => { want[e][i] += g[k] * v; })));
          const out = get(r, 'ears', spk, g); for (let e = 0; e < 2; e++) { const v = list(out && out[e], 'ears', 64); if (gap(v, want[e]) > 1e-5) return `The ${e ? 'right' : 'left'} response differs by up to ${gap(v, want[e]).toFixed(3)}.`; } return true; }),
        hints: ['hrir(p) gives [left, right], 64 samples each.'] },
      { say: '<p>With head tracking, the field turns against your head. It only fools you if it turns soon enough. Delay adds up: one tracker period, plus the audio buffers waiting to play.</p>',
        quiz: { q: 'A tracker reports 100 times a second. Audio runs in blocks of 512 at 48 kHz with 3 buffers queued. What dominates, and about how large is the total?',
          options: ['the buffers, about 32 ms of roughly 42 ms', 'the tracker, about 100 ms in all', 'the HRIR convolution, about 1 ms', 'nothing: rotation is instant, so 0 ms'],
          answer: 0, why: 'Three blocks are 32 ms and the tracker period 10 ms. Smaller blocks help most. Listeners start noticing somewhere in the tens of milliseconds.',
          wrong: { 1: '100 updates a second means 10 ms between them.', 2: 'Computing is not the delay here; waiting is.', 3: 'The new angle is only heard after the queued audio has played.' } } },
    ] },

  // ------------------------------------------------------------------ 13
  { id: 'deep-fast', title: 'convolution that keeps up', minutes: 30, bench: 'ir',
    blurb: 'wrap-around, overlap-add, partitions, and the price of low latency',
    steps: [
      { say: `<p>Direct convolution of a 2 s response costs 96000 multiplies per output sample, per channel. Through the
          FFT, convolution becomes multiplication and costs a tiny fraction. The catch: an FFT of size n does
          <b>circular</b> convolution. Anything past sample n − 1 wraps round and lands on the start. The full result of
          x and h is <code>x.length + h.length - 1</code> long.</p>`,
        task: 'This convolver smears its own tail over the beginning. Choose a size that is a power of two and big enough.',
        ...fill(J`
function convolveFast(x, h) {
  let n = 1
  while (n < ⟪x.length + h.length - 1¦x.length⟫) n *= 2
  return circular(x, h, n).slice(0, x.length + h.length - 1)
}
let x = [], h = []
for (let i = 0; i < 1000; i++) x.push(gauss())
for (let i = 0; i < 600; i++) h.push(gauss() * Math.exp(-i / 100))
ir(convolveFast(x, h), 'result')
`),
        check: check(r => { for (const [a, b] of [[1000, 600], [512, 512], [100, 900]]) { const x = noiseFrom(a, 3), h = noiseFrom(b, 4), v = list(get(r, 'convolveFast', x, h), 'convolveFast', a + b - 1); if (gap(v, S.convolve(x, h)) > 1e-2) return `For lengths ${a} and ${b} the result differs from direct convolution: something wrapped round.`; } return true; }),
        hints: ['The size must hold x.length + h.length − 1 samples.'] },
      { say: `<p>Live sound arrives in blocks and you cannot wait for the end. <b>Overlap-add</b>: convolve each block
          with h, which gives a result longer than the block. Play the first block's worth, keep the rest, and add it
          into what comes next.</p>`,
        task: 'Keep the tail. makeReverb returns a function that takes one block and gives one block.',
        ...fill(J`
function makeReverb(h, B) {
  let tail = new Array(B + h.length).fill(0)
  return function (block) {
    let y = fastConvolve(block, h)
    for (let i = 0; i < y.length; i++) tail[i] += y[i]
    let out = tail.slice(0, B)
    ⟪tail = tail.slice(B).concat(new Array(B).fill(0))¦tail.fill(0)⟫
    return out
  }
}
`),
        check: check(r => { const B = 64, h = noiseFrom(300, 5), x = noiseFrom(B * 12, 6), f = get(r, 'makeReverb', h, B);
          if (typeof f !== 'function') return 'makeReverb should give back a function.';
          const got = []; for (let i = 0; i < 12; i++) got.push(...list(f(x.slice(i * B, (i + 1) * B)), 'the block function', B));
          return gap(got, S.convolve(x, h), B * 12) < 1e-2 ? true : 'Block by block the sound differs from convolving it all at once: the tail is lost or misplaced.'; }),
        hints: ['Drop the B samples you just played and add B zeros at the end.'] },
      { say: `<p>With a long h, each block still needs an FFT as long as h. <b>Partition</b> the response into pieces of
          B samples. Piece k, delayed k blocks, is convolved with the input from k blocks ago. Keep the spectra of past
          blocks: each new block then needs one forward FFT, a multiply and add per piece, and one inverse.
          <code>spectrum(x, 2*B)</code>, <code>accumulate(sum, X, H)</code> and <code>signal(sum)</code> are ready.</p>`,
        task: 'Multiply each piece with the input spectrum of the right age.',
        ...fill(J`
function makePartitioned(h, B) {
  let H = []
  for (let i = 0; i < h.length; i += B) H.push(spectrum(h.slice(i, i + B), 2 * B))
  let past = [], tail = new Array(B).fill(0)
  return function (block) {
    past.unshift(spectrum(block, 2 * B))      // newest first
    if (past.length > H.length) past.pop()
    let sum = null
    ⟪for (let k = 0; k < past.length; k++) sum = accumulate(sum, past[k], H[k])¦sum = accumulate(sum, past[0], H[0])⟫
    let y = signal(sum)
    let out = []
    for (let i = 0; i < B; i++) out.push(y[i] + tail[i])
    tail = Array.from(y.slice(B))
    return out
  }
}
`),
        check: check(r => { const B = 64, h = noiseFrom(600, 7), x = noiseFrom(B * 16, 8), f = get(r, 'makePartitioned', h, B);
          if (typeof f !== 'function') return 'makePartitioned should give back a function.';
          const before = COUNTS.spectrum, got = []; for (let i = 0; i < 16; i++) got.push(...list(f(x.slice(i * B, (i + 1) * B)), 'the block function', B));
          if (COUNTS.spectrum - before > 16) return 'Each block should take one forward transform. Reuse the stored spectra.';
          return gap(got, S.convolve(x, h), B * 16) < 1e-2 ? true : 'The output differs from true convolution: piece k belongs with the block k steps old.'; }),
        hints: ['past[k] is k blocks old; it goes with H[k].'] },
      { say: '<p>Uniform partitions of B samples make you wait B samples. Small B means many pieces to multiply.</p>',
        quiz: { q: 'You need no added delay and a 4 s response. What do real convolvers do (William Gardner, 1995)?',
          options: ['compute the first few samples directly, then use partitions that grow along the response', 'use one FFT the length of the whole response', 'use partitions of one sample', 'cut the response to 100 ms'],
          answer: 0, why: 'The start needs to be immediate and is short. Later parts are not due for a while, so big cheap blocks have time to be computed.',
          wrong: { 1: 'That waits for a whole response length before anything comes out.', 2: 'That is direct convolution again, at full price.', 3: 'The room is gone.' } } },
    ] },

  // ------------------------------------------------------------------ 14
  { id: 'deep-sweep', title: 'capstone: measure a room with a sweep', minutes: 38, bench: 'ir',
    blurb: 'Farina\'s exponential sweep, its inverse, latency, distortion, and a finished impulse response',
    steps: [
      { say: `<p>A clap has little energy, so noise buries the tail. A <b>sine sweep</b> puts seconds of energy into
          every frequency. Angelo Farina's version rises exponentially, the same time for every octave:
          x(t) = sin(2π f1 L (e<sup>t/L</sup> − 1)), with L = T / ln(f2 / f1).</p>`,
        task: 'Write sweep(f1, f2, T).',
        ...fill(J`
function sweep(f1, f2, T) {
  let L = T / Math.log(f2 / f1), x = []
  for (let i = 0; i < Math.round(T * SR); i++) {
    let t = i / SR
    x.push(⟪Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1))¦Math.sin(2 * Math.PI * f1 * t)⟫)
  }
  return x
}
ir(sweep(50, 8000, 1), 'sweep')
`),
        check: check(r => { const want = D.sweep(50, 8000, 0.25), v = list(get(r, 'sweep', 50, 8000, 0.25), 'sweep', want.length); return gap(v, want) < 1e-3 ? true : 'This is not the exponential sweep: the frequency should double in equal times.'; }),
        hints: ['Math.exp(t / L) - 1 goes inside the sine, times 2π f1 L.'] },
      { say: `<p>To undo the sweep, convolve the recording with its <b>inverse filter</b>: the sweep played backwards,
          fading down by e<sup>−t/L</sup> to make up for the low end having had more time. Sweep convolved with inverse
          is a click at index <code>inv.length - 1</code>. So anything later than that is delay in your chain. Here
          <code>loopback(x)</code> goes out of an interface and straight back in.</p>`,
        task: 'Find the round trip delay in samples.',
        ...fill(J`
const f1 = 100, f2 = 8000, T = 0.5
let L = T / Math.log(f2 / f1), x = [], inv = []
for (let i = 0; i < T * SR; i++)
  x.push(Math.sin(2 * Math.PI * f1 * L * (Math.exp(i / SR / L) - 1)))
for (let i = 0; i < x.length; i++)
  inv.push(x[x.length - 1 - i] * Math.exp(-i / SR / L))

let d = fastConvolve(loopback(x), inv)
let at = 0
for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i
let delay = ⟪at - (inv.length - 1)¦at⟫
print('round trip', delay, 'samples')
`),
        check: check(r => (Math.abs(num(r.fns.delay, 'delay') - LOOPBACK) <= 2 ? true : `I make the delay ${r.fns.delay} samples; that is not the cable's.`)),
        hints: ['The click would be at inv.length − 1 with no delay at all.'] },
      { say: `<p><code>measure(x)</code> plays through a small loudspeaker into the unknown room. The loudspeaker
          distorts, and here the sweep shows its strength: after deconvolution each harmonic piles up <i>before</i> the
          linear response, the Nth one T ln N / ln(f2 / f1) seconds early. So cut at the click and the distortion falls
          away.</p>`,
        task: 'Keep the linear part, and work out how early harmonic N lands.',
        ...fill(J`
const f1 = 100, f2 = 8000, T = 1
let L = T / Math.log(f2 / f1), x = [], inv = []
for (let i = 0; i < T * SR; i++)
  x.push(0.5 * Math.sin(2 * Math.PI * f1 * L * (Math.exp(i / SR / L) - 1)))
for (let i = 0; i < x.length; i++)
  inv.push(x[x.length - 1 - i] * Math.exp(-i / SR / L))

let d = fastConvolve(measure(x), inv)
ir(d, 'everything')
let room = d.slice(⟪inv.length - 1, inv.length - 1 + SR¦0, SR⟫)
ir(room, 'the room')
function lead(N, T, f1, f2) {
  return ⟪T * Math.log(N) / Math.log(f2 / f1)¦0⟫
}
print('RT60', rt60(room), ' 2nd harmonic lands', lead(2, T, f1, f2), 's early')
`),
        check: check(r => { const room = r.fns.room; if (!room || !room.length) return 'Keep the name <code>room</code>.';
          const want = S.rt60(MYSTERY), v = S.rt60(Float32Array.from(room));
          if (!(Math.abs(v - want) < 0.12 * want)) return `The piece you kept has RT60 ${v.toFixed(2)} s. The room is nearer ${want.toFixed(2)} s: start at the click.`;
          for (const N of [2, 3]) { const l = num(get(r, 'lead', N, 1, 100, 8000), 'lead'); if (Math.abs(l - D.harmonicLead(N, 1, 100, 8000)) > 1e-4) return `lead(${N}, ...) is ${l}: use T ln N / ln(f2 / f1).`; }
          return true; }),
        hints: ['The linear response starts at index inv.length − 1.', 'Math.log is the natural logarithm.'] },
      { say: `<p>A raw response needs finishing before a convolution reverb can use it. Start 1 ms (48 samples) before
          the direct sound, taken as the first sample at least half the peak. End where the decay curve,
          <code>schroeder(h)</code> in dB, reaches −50, so you do not convolve noise. Fade the last 10 ms. Scale to total
          energy 1 so different rooms come out about equally loud.</p>`,
        task: 'Write the four stages of finish(d).',
        ...fill(J`
function finish(d) {
  let peak = 0
  for (let v of d) peak = Math.max(peak, Math.abs(v))
  let on = 0
  while (Math.abs(d[on]) < 0.5 * peak) on++
  let h = Array.from(d).slice(⟪Math.max(0, on - 48)¦0⟫)

  let curve = schroeder(h), end = 0
  while (end < h.length && curve[end] > ⟪-50¦-200⟫) end++
  h = h.slice(0, end)

  let fade = Math.min(h.length, 480)
  for (let i = 0; i < fade; i++) h[h.length - 1 - i] *= ⟪i / fade¦1⟫

  let e = 0
  for (let v of h) e += v * v
  return h.map(v => ⟪v / Math.sqrt(e)¦v⟫)
}
let raw = new Array(3000).fill(0).concat(Array.from(mystery))
ir(finish(raw), 'finished')
`),
        check: check(r => { const raw = new Float32Array(3000 + MYSTERY.length); raw.set(MYSTERY, 3000); for (let i = 0; i < raw.length; i++) raw[i] += 1e-5 * Math.sin(i * 1.7);
          const want = D.trimIR(raw), v = list(get(r, 'finish', raw), 'finish');
          if (Math.abs(v.length - want.length) > 2) return `Your response is ${v.length} samples; trimmed as described it is ${want.length}.`;
          return gap(v, want) < 1e-4 ? true : 'The length is right but the samples differ: check the fade reaches 0 at the very end and the energy is 1.'; }),
        hints: ['schroeder(h) starts at 0 dB and falls.', 'Divide by the square root of the energy.'] },
      { say: '<p>One microphone and one loudspeaker give a mono room. <b>True stereo</b> measures more.</p>',
        quiz: { q: 'Two loudspeakers and two microphones. How many impulse responses make a true stereo reverb, and why?',
          options: ['four: each input reaches each output by its own path', 'two: left to left and right to right', 'one, copied to both sides', 'eight, to include both directions'],
          answer: 0, why: 'LL, LR, RL and RR. The cross paths are what make a source on the left still fill the right side the way the room does.',
          wrong: { 1: 'A sound from the left speaker never reaches the right ear of the room.', 2: 'That is a mono room with no width of its own.', 3: 'Sound takes the same path both ways, and only speaker to microphone is used.' } } },
    ] },
];

export const deepPuzzles = [
  { id: 'space-spread', title: 'a source with width', bench: 'ir', lang: 'space',
    say: '<p>vbap2 puts a point source on a ring. Give it a width: pan 5 directions evenly across the width (ends included), add the gains, then restore constant power.</p>',
    task: 'Write spread(az, width, spk).',
    ...fill(RAD + RING + J`
function spread(az, width, spk) {
  ⟪let out = spk.map(a => 0)
  for (let k = 0; k < 5; k++)
    vbap2(az + (k / 4 - 0.5) * width, spk).forEach((g, i) => { out[i] += g })
  let norm = Math.hypot(...out)
  return out.map(g => g / norm)¦return vbap2(az, spk)⟫
}
print(spread(rad(30), rad(60), FIVE))
`),
    check: check(r => { for (const [a, w] of [[30, 60], [180, 90], [0, 40]]) same(r, 'spread', [rad(a), rad(w), D.FIVE], D.vbapSpread(rad(a), rad(w), D.FIVE), 1e-5, `spread at ${a}°, width ${w}°`); return true; }),
    hints: ['The five offsets are (k / 4 − 0.5) × width for k from 0 to 4.'] },
];
