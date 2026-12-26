// Puzzles, each on one of the module's benches.
import * as D from '../spectra/dsp.js';
import { calc, lab } from './kit.js';

export const puzzles = [
  { id: 'hifi-speed', title: 'is it 33 and a third?', ...lab(`<p>A test record holds a tone of 3150 Hz. Through your turntable it comes out a little higher or lower, and that tells you the speed.</p>
      <p>0.3 per cent is only 9 Hz, so measure over the whole recording.</p>`, 'Write <code>off(x)</code>: the speed error in per cent, right to 0.02.', `
function off(x) {
  ⟪let first = -1, last = 0, turns = -1
  for (let n = 1; n < x.length; n++) {
    if (x[n - 1] < 0 && x[n] >= 0) {
      let at = n - x[n] / (x[n] - x[n - 1])
      if (first < 0) first = at
      last = at
      turns++
    }
  }
  let f = turns * SR / (last - first)
  return (f / 3150 - 1) * 100¦return 0  // your turn⟫
}
print(off(chirp(3160, 3160, 1)), '% (should be 0.317)')
`, r => {
    for (const f of [3150, 3181.5, 3137.4, 3160]) {
      const g = r.call('off', D.sine(f, 96000, 0.4, 0.7)), want = (f / 3150 - 1) * 100; if (g.error) return g.error;
      if (!(Math.abs(g.value - want) < 0.02)) return `A tone of ${f} Hz means ${want.toFixed(2)} per cent. Yours says ${typeof g.value === 'number' ? g.value.toFixed(3) : g.value}.`;
    }
    return true;
  }, ['Count how often the wave goes up through zero, and the time between the first and the last.', 'Draw a straight line between the two samples around a crossing to find the exact moment.']) },
  { id: 'hifi-wire', title: 'how thick a wire?', ...calc(`<p>A speaker's impedance runs between <code>low</code> and <code>high</code> ohm. A cable with resistance r makes it louder where the impedance is high, by
      <code>20 · log10( (high/(high+r)) / (low/(low+r)) )</code> dB.</p><p>Copper has 0.0172 ohm for each metre of 1 mm², and the current goes there and back.</p>`, 'Write <code>area(metres, low, high, limit)</code>: the thinnest wire in mm² that stays within <code>limit</code> dB.', `
function area(metres, low, high, limit) {
  ⟪const k = 10 ** (limit / 20)
  const r = (k - 1) * low * high / (high - k * low)
  return 0.0172 * 2 * metres / r¦return 1  // your turn⟫
}
print('3 m:', area(3, 4, 30, 0.1), 'mm2')
print('15 m:', area(15, 4, 30, 0.1), 'mm2')
`, [['area(3, 4, 30, 0.1)', 1.915, 'Find the resistance that gives exactly the limit, then the wire that has it.', 1], ['area(15, 4, 30, 0.1)', 9.574, 'Five times as long, five times as thick.', 1], ['area(5, 3.2, 20, 0.3)', 1.275, 'Try a looser limit.', 1]],
  ['Turn the dB into a factor k first: <code>10 ** (limit / 20)</code>.', 'Then <code>high (low + r) = k · low (high + r)</code>. Solve it for r, or let a loop search.']) },
  { id: 'hifi-sub', title: 'how late is the sub?', ...lab(`<p>You recorded the same noise from the main speaker and from the subwoofer. The second one is a delayed, softer copy with some hiss.</p>
      <p>Slide one along the other. Where the sum of the products is largest, they fit.</p>`, 'Write <code>late(a, b)</code>: how many milliseconds b comes after a. It\'s between 0 and 15.', `
function late(a, b) {
  let best = 0, most = -Infinity
  ⟪for (let lag = 0; lag <= 720; lag++) {
    let sum = 0
    for (let n = 0; n < 2000; n++) {
      sum += a[n] * b[n + lag]
    }
    if (sum > most) { most = sum; best = lag }
  }¦// your turn⟫
  return best / SR * 1000
}
let a = new Float64Array(4800).map(() => rand() - 0.5)
let b = a.map((v, n) => n < 240 ? 0 : a[n - 240] * 0.5)
print(late(a, b), 'ms (should be 5)')
`, r => {
    const rnd = D.rng(11), a = Float64Array.from({ length: 4800 }, () => rnd() - 0.5);
    for (const d of [336, 48, 700]) {
      const b = a.map((v, n) => (n < d ? 0 : a[n - d] * 0.4) + (rnd() - 0.5) * 0.2), g = r.call('late', a, b); if (g.error) return g.error;
      if (!(Math.abs(g.value - d / 48) < 0.03)) return `I made b ${(d / 48).toFixed(2)} ms late. Yours says ${typeof g.value === 'number' ? g.value.toFixed(2) : g.value}.`;
    }
    return true;
  }, ['One loop over the lag, one inside over the samples.', 'Multiply <code>a[n] * b[n + lag]</code> and keep the lag with the biggest sum.']) },
  { id: 'hifi-blind', title: 'the shortest honest test', ...calc(`<p>Plan an ABX test. It passes when luck would give the score less than 1 time in 20. And a listener who is right with chance p in each round should pass at least 8 times in 10.</p>`,
    'Write <code>rounds(p)</code>: the smallest number of rounds that does both.', `
function ways(n, k) {
  let c = 1
  for (let i = 1; i <= k; i++) c = c * (n - k + i) / i
  return c
}
// the chance of at least \`need\` right out of n
function atLeast(n, need, p) {
  let sum = 0
  for (let k = need; k <= n; k++) {
    sum += ways(n, k) * p ** k * (1 - p) ** (n - k)
  }
  return sum
}
function rounds(p) {
  ⟪for (let n = 5; n < 500; n++) {
    let need = 0
    while (atLeast(n, need, 0.5) >= 0.05) need++
    if (atLeast(n, need, p) >= 0.8) return n
  }¦return 16  // your turn⟫
}
print('hears it 9 times in 10:', rounds(0.9))
print('hears it 7 times in 10:', rounds(0.7))
`, [['rounds(0.9)', 8, 'For each n, find the score luck rarely gives, then the chance that the listener reaches it.'], ['rounds(0.7)', 37, 'A smaller difference needs many more rounds.']],
  ['First find the needed score for n: raise it until <code>atLeast(n, need, 0.5)</code> is under 0.05.', 'Then ask <code>atLeast(n, need, p)</code>.']) },
];

export const playground = { bench: 'calc', lang: 'js', file: 'system.js',
  about: '<p>A small calculator for your own system. Change the numbers at the top. <code>print</code>, <code>plot</code>, <code>freqs</code> and <code>db</code> are lent, as in the lessons.</p>',
  code: `// your system
const level = 88       // dB at 2.83 V, 1 m
const lowest = 5       // ohm
const watts = 50       // into 8 ohm
const metres = 3
const arm = 11, cartridge = 6, cu = 15

const volts = Math.sqrt(watts * 8)
const away = 20 * Math.log10(metres)
print('peaks:', level + db(volts / 2.83) - away + 3, 'dB')
print('current:', volts * Math.SQRT2 / lowest, 'A')
const moving = (arm + cartridge) * cu
print('arm resonance:', 159.155 / Math.sqrt(moving), 'Hz')

const term = (f, us) => Math.hypot(1, 2e-6*Math.PI * f * us)
const riaa = f =>
  term(f, 318) / term(f, 3180) / term(f, 75)
plot('RIAA, dB', f => db(riaa(f) / riaa(1000)))
` };
