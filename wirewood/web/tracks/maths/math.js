// The maths behind the figures: no page here, so node can test it. Each entry of STATES turns what the learner has set
// (arrows, sliders) into the numbers the picture prints and the step's check reads.
export const TAU = 2 * Math.PI;
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const len = a => Math.hypot(...a);
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const scale = (k, a) => a.map(x => k * x);
export const round = (x, d = 2) => { const v = +(+x).toFixed(d); return Object.is(v, -0) ? 0 : v; };
/** where a point goes when the unit arrows land on i and j */
export const move = (i, j, p) => [p[0] * i[0] + p[1] * j[0], p[0] * i[1] + p[1] * j[1]];
export const det = (i, j) => i[0] * j[1] - i[1] * j[0];
/** the singular values of the 2 by 2 matrix with columns i and j, and the input directions that give them */
export function svd2(i, j) {
  const a = dot(i, i), b = dot(i, j), d = dot(j, j), m = (a + d) / 2, r = Math.hypot((a - d) / 2, b), t = 0.5 * Math.atan2(2 * b, a - d);
  const s = [Math.sqrt(Math.max(0, m + r)), Math.sqrt(Math.max(0, m - r))], v = [[Math.cos(t), Math.sin(t)], [-Math.sin(t), Math.cos(t)]];
  return { s, v, out: v.map(p => move(i, j, p)) };
}
/** the angle between two arrows in degrees, 0 to 180 */
export const angle = (a, b) => { const l = len(a) * len(b); return l ? Math.acos(Math.max(-1, Math.min(1, dot(a, b) / l))) * 360 / TAU : 0; };
export const bell = (x, mu = 0, s = 1) => Math.exp(-0.5 * ((x - mu) / s) ** 2) / (s * Math.sqrt(TAU));
/** the area under the bell left of z (Abramowitz and Stegun 7.1.26: good to about seven decimals) */
export function below(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z < 0 ? (1 - e) / 2 : (1 + e) / 2;
}
export const entropy = p => p.reduce((s, x) => s - (x > 0 ? x * Math.log2(x) : 0), 0);
export const bayes = (base, hit, alarm) => base * hit / (base * hit + (1 - base) * alarm || 1);
/** the chance that a two sided 5% test of two groups of n notices a difference of d standard deviations */
export const power = (d, n) => { const z = d * Math.sqrt(n / 2); return 1 - below(1.95996 - z) + below(-1.95996 - z); };
export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
/** repeatable chance: mulberry32 */
export function dice(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function normals(n, seed) { const r = dice(seed); return Array.from({ length: n }, () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r())); }

export const HILL = x => 1.5 * Math.sin(x) + 0.3 * x;
export const BOWL = { at: [1.2, -0.8], H: [[1, 0.8], [0.8, 3]] };
export const bowl = p => { const d = [p[0] - BOWL.at[0], p[1] - BOWL.at[1]]; return 0.5 * (d[0] * dot(BOWL.H[0], d) + d[1] * dot(BOWL.H[1], d)); };
export const bowlSlope = p => { const d = [p[0] - BOWL.at[0], p[1] - BOWL.at[1]]; return [dot(BOWL.H[0], d), dot(BOWL.H[1], d)]; };
export const walk = (rate, steps = 20, x = -4) => { const out = [x]; for (let k = 0; k < steps; k++) out.push(x = x - rate * 2 * x); return out; };
/** the midpoint bars under sin(x) from 0 to pi, whose true area is 2 */
export const barsArea = n => { const w = Math.PI / n; let s = 0; for (let k = 0; k < n; k++) s += Math.sin((k + 0.5) * w) * w; return s; };
export const EIG = [[1.6, 0.4], [0.8, 1.2]];                         // columns: values 2 (along [2, 1]) and 0.8 (along [1, -1])
/** how loud each mode of a string is when it is pulled into a corner at `at` (0..1) and let go */
export const pluck = (at, n = 8) => { const p = Math.max(0.02, Math.min(0.98, at)); return Array.from({ length: n }, (_, k) => 2 * Math.sin((k + 1) * Math.PI * p) / ((k + 1) ** 2 * Math.PI ** 2 * p * (1 - p))); };
export const BELLDATA = normals(400, 5).map(z => 1.5 + 0.7 * z);
export const CLOUD = (() => { const a = normals(260, 11), b = normals(260, 29), r = -0.7; return a.map((x, i) => [1.6 * x, 0.8 * (r * x + Math.sqrt(1 - r * r) * b[i])]); })();
/** the log of the chance of 7 heads in 10 throws, in the order they fell */
export const coin = p => 7 * Math.log(p) + 3 * Math.log(1 - p);

export const STATES = {
  line: v => ({ ...v }),
  circle: v => ({ angle: v.angle }),
  sum: v => ({ a: v.a, b: v.b, sum: add(v.a, v.b) }),
  shadow: v => ({ a: v.a, b: v.b, dot: dot(v.a, v.b), angle: angle(v.a, v.b), la: len(v.a), lb: len(v.b) }),
  grid: v => ({ i: v.i, j: v.j, det: det(v.i, v.j), s: svd2(v.i, v.j).s }),
  hold: v => { const p = [Math.cos(v.angle), Math.sin(v.angle)], q = move(EIG[0], EIG[1], p); return { angle: v.angle, p, q, off: angle(p, q), stretch: dot(p, q) }; },
  pluck: v => ({ at: v.at, modes: pluck(v.at) }),
  tangent: v => ({ ...v, slope: (HILL(v.x + v.h) - HILL(v.x)) / v.h }),
  bowl: v => ({ p: v.p, f: bowl(v.p), slope: bowlSlope(v.p) }),
  bars: v => ({ n: v.bars, area: barsArea(v.bars), off: Math.abs(barsArea(v.bars) - 2) }),
  walk: v => { const path = walk(v.rate); return { rate: v.rate, path, end: path[path.length - 1] }; },
  alarm: v => ({ ...v, right: bayes(v['how common'], v['heard when there'], v['false alarms']) }),
  bell: v => ({ ...v }),
  cloud: v => ({ ...v }),
  coin: v => ({ p: v.p, score: coin(v.p) }),
  power: v => ({ d: v['difference'], n: v['per group'], power: power(v['difference'], v['per group']) }),
  bits: v => { const t = v.w.reduce((s, x) => s + x, 0) || 1, p = v.w.map(x => x / t); return { p, bits: entropy(p) }; },
};
