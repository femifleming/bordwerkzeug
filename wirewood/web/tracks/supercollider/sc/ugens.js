// Unit generators: how a graph is written down (UG, multichannel expansion, controls) and what each unit computes.
// A unit is made once per synth: make(i, o, n, sr, x) returns run(). i[k] = { b, s }: value of sample j is b[j * s].
// Audio units fill 64 samples a turn, control units 1. Own code, from the documented behaviour and the usual textbook formulas.
import { Sym, Fn, List, S, cls, def, cdef, num, isNum, fl, sym, err, show, bin, OPS, UN, arr, now, call, send, foldn, wrapn } from './lang.js';

export const BLOCK = 64;
export class UG { constructor(name, rate, ins, nout = 1) { this.cn = name; this.rate = rate; this.ins = ins; this.nout = nout; this.id = -1; if (S.graph) { this.id = S.graph.ugens.length; S.graph.ugens.push(this); } } show() { return `a ${this.cn}`; } }
export class OutP { constructor(src, ch) { this.cn = 'OutputProxy'; this.src = src; this.ch = ch; this.rate = src.rate; } show() { return 'an OutputProxy'; } }
export const isUG = v => v instanceof UG || v instanceof OutP;
const RANK = { ir: 0, kr: 1, ar: 2 };
const rateOf = v => isUG(v) ? v.rate : 'ir';
const maxRate = (...v) => v.reduce((r, x) => RANK[rateOf(x)] > RANK[r] ? rateOf(x) : r, 'ir');
export const outputs = u => u.nout === 1 ? u : Array.from({ length: u.nout }, (_, i) => new OutP(u, i));

/** a value that can feed a unit */
function input(v, u, name) {
  if (isUG(v) || isNum(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v && v.index !== undefined && v.cn === 'Bus') return v.index;
  if (v && v.cn === 'Buffer') return v.bufnum;
  if (v === null || v === undefined) return err(`${u} input '${name}' is nil`, 'A name that was never set is nil. Units need numbers or other units.');
  if (v instanceof Fn) return err(`${u} input '${name}' is a Function`, 'Leave the braces out here, or put .value behind them.');
  return err(`${u} input '${name}' cannot be ${show(v)}`);
}
/** call f once per channel: a list in any place spreads over copies of the unit */
export function expand(args, f) {
  const n = Math.max(0, ...args.map(a => a instanceof List ? a.a.length : Array.isArray(a) ? a.length || 1 : 0));
  if (!n) return f(args);
  return Array.from({ length: n }, (_, i) => expand(args.map(a => { a = a instanceof List ? a.a : a; return Array.isArray(a) ? a.length ? a[i % a.length] : 0 : a; }), f));
}
export const UNITS = new Map();
const UNIPOLAR = new Set(['LFPulse', 'Impulse', 'Dust', 'Trig', 'Trig1', 'Decay', 'Decay2', 'Amplitude', 'Phasor', 'ToggleFF', 'PulseCount', 'EnvGen']);
const madd = (r, mul, add) => { if (mul !== undefined && mul !== null) r = bin('*', r, mul); if (add !== undefined && add !== null) r = bin('+', r, add); return r; };
/** unit('SinOsc', 'ar kr', 'freq=440 phase=0', make, { nout, check }) */
function unit(name, rates, spec, make, opt = {}) {
  cls(name, 'UGen'); UNITS.set(name, make);
  const ps = spec ? spec.split(' ').map(s => { const [k, d] = s.split('='); return [k, d === undefined ? undefined : +d]; }) : [];
  const names = [...ps.map(p => p[0]), 'mul', 'add'].join(' ');
  for (const rate of rates.split(' ')) cdef(name, rate === 'new' ? 'new ir' : rate, names, (r, ...a) => {
    const full = ps.map(([k, d], i) => a[i] === undefined ? (d === undefined ? err(`${name}.${rate} needs a value for '${k}'`) : d) : a[i]);
    const out = expand(full, v => {
      v = v.map((x, i) => input(x, name, ps[i][0]));
      if (rate === 'ar' && opt.audioIn !== undefined) for (const k of [].concat(opt.audioIn)) if (rateOf(v[k]) !== 'ar') err(`${name}: input '${ps[k][0]}' is not audio rate`, 'An .ar unit that works on a signal needs an .ar signal. K2A.ar(…) turns a control into one.');
      return outputs(new UG(name, rate === 'new' ? 'ir' : rate, v, opt.nout || 1));
    });
    return madd(out, a[ps.length], a[ps.length + 1]);
  });
}
cls('UGen', 'AbstractFunction'); cls('OutputProxy', 'UGen'); cls('Control', 'UGen'); cls('MultiOutUGen', 'UGen');
UNITS.set('Control', (i, o, n, sr, x) => { const { index } = x.u; return () => { o[0][0] = x.synth.control(index); }; });

// ---- arithmetic -------------------------------------------------------------------------------------------------------
const UOPS = { ...OPS, '==': (a, b) => a === b, '!=': (a, b) => a !== b };
export function ugBin(o, a, b) {
  if (!(o in UOPS)) return undefined;
  if (Array.isArray(a) || Array.isArray(b) || a instanceof List || b instanceof List) { if (!isUG(a) && !isUG(b)) return undefined; return expand([a, b], ([x, y]) => bin(o, x, y)); }
  if (!isUG(a) && !isUG(b)) return undefined;
  if (a === null || b === null) err(`binary operator '${o}' failed: one side is nil`, 'A name that was never set is nil.');
  if (o === '*') { if (isNum(b) && num(b) === 1) return a; if (isNum(a) && num(a) === 1) return b; }
  if ((o === '+' || o === '-') && isNum(b) && num(b) === 0) return a; if (o === '+' && isNum(a) && num(a) === 0) return b;
  const u = new UG('BinaryOpUGen', maxRate(a, b), [input(a, 'BinaryOpUGen', 'left'), input(b, 'BinaryOpUGen', 'right')]); u.op = o; return u;
}
export function ugUn(o, a) { if (!isUG(a)) return undefined; const u = new UG('UnaryOpUGen', a.rate, [a]); u.op = o; return u; }
cls('BinaryOpUGen', 'UGen'); cls('UnaryOpUGen', 'UGen');
UNITS.set('UnaryOpUGen', (i, o, n, sr, x) => { const f = UN[x.u.op], a = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) q[j] = f(a.b[j * a.s]); }; });
UNITS.set('BinaryOpUGen', (i, o, n, sr, x) => {
  const [a, b] = i, q = o[0], op = x.u.op;
  if (op === '*' || op === '+' || op === '-') { // a control against a signal glides through the block, so it does not click in steps of 64
    const ga = n > 1 && !a.s && a.live, gb = n > 1 && !b.s && b.live; let pa = NaN, pb = NaN;
    return () => {
      let u = a.b[0], v = b.b[0], du = 0, dv = 0;
      if (ga) { const t = u; if (pa === pa) { du = (t - pa) / n; u = pa; } pa = t; } if (gb) { const t = v; if (pb === pb) { dv = (t - pb) / n; v = pb; } pb = t; }
      for (let j = 0; j < n; j++) { const l = a.s ? a.b[j] : (u += du), r = b.s ? b.b[j] : (v += dv); q[j] = op === '*' ? l * r : op === '+' ? l + r : l - r; }
    };
  }
  const f = UOPS[op]; return () => { for (let j = 0; j < n; j++) q[j] = +f(a.b[j * a.s], b.b[j * b.s]); };
});
for (const o in UN) def('UGen', o, '', r => ugUn(o, r));
for (const o of Object.keys(OPS)) def('UGen', o, 'aNumber', (r, b = 1) => bin(o, r, b));
def('UGen', 'madd', 'mul add', madd); const uni = r => UNIPOLAR.has(r.cn);
const nary = (sel, names, f) => { def('UGen', sel, names, (r, ...a) => expand([r, ...a], v => f(...v))); };
const LIN = (x, a, b, c, d) => bin('+', bin('*', bin('/', bin('-', x, a), bin('-', b, a)), bin('-', d, c)), c), CLIP = (x, a, b) => bin('min', bin('max', x, a), b), POW = (r, e) => { const u = new UG('BinaryOpUGen', maxRate(r, e), [input(r, 'pow', 'left'), input(e, 'pow', 'right')]); u.op = '**'; return u; };
nary('linlin', 'inMin inMax outMin outMax clip', (x, a, b, c, d) => LIN(CLIP(x, a, b), a, b, c, d));
nary('linexp', 'inMin inMax outMin outMax clip', (x, a, b, c, d) => bin('*', POW(bin('/', isNum(d) ? fl(num(d)) : d, c), LIN(CLIP(x, a, b), a, b, 0, 1)), c));
nary('explin', 'inMin inMax outMin outMax clip', (x, a, b, c, d) => LIN(ugUn('log', CLIP(x, a, b)), fl(Math.log(num(a))), fl(Math.log(num(b))), c, d));
nary('range', 'lo hi', (x, lo = 0, hi = 1) => uni(x) ? LIN(x, 0, 1, lo, hi) : LIN(x, -1, 1, lo, hi));
nary('exprange', 'lo hi', (x, lo = fl(0.01), hi = 1) => { if (isNum(lo) && isNum(hi) && num(lo) * num(hi) <= 0) err('exprange needs two numbers above zero', 'It moves by multiplying, and nothing multiplied gets away from 0.'); const k = uni(x) ? x : LIN(x, -1, 1, 0, 1); return bin('*', POW(isNum(lo) && isNum(hi) ? fl(num(hi) / num(lo)) : bin('/', hi, lo), k), lo); });
nary('clip', 'lo hi', CLIP); nary('unipolar', 'mul', (x, m = 1) => LIN(x, -1, 1, 0, m)); nary('bipolar', 'mul', (x, m = 1) => bin('*', x, m));
nary('fold', 'lo hi', (x, a, b) => outputs(new UG('Fold', rateOf(x), [x, a, b]))); nary('wrap', 'lo hi', (x, a, b) => outputs(new UG('Wrap', rateOf(x), [x, a, b])));
nary('lag', 't1', (x, t = fl(0.1)) => new UG('Lag', rateOf(x), [x, t])); nary('varlag', 'time', (x, t = fl(0.1)) => new UG('VarLag', rateOf(x), [x, t]));
nary('if', 'trueUGen falseUGen', (x, a, b) => bin('+', bin('*', x, bin('-', a, b)), b));
def('UGen', 'poll', 'trig label trigid', (r, t = 10, l) => { const tr = isNum(t) ? new UG('Impulse', 'kr', [t, 0]) : t, u = new UG('Poll', r.rate === 'ar' && tr.rate === 'ar' ? 'ar' : 'kr', [tr, r]); u.label = l === undefined || l === null ? `UGen(${r.cn === 'OutputProxy' ? 'Control' : r.cn})` : show(l); return r; });
def('Array', 'poll', 'trig label', (r, t = 10, l) => { for (const x of r) if (isUG(x)) now(send(x, 'poll', [t, l])); });
def('UGen', 'signalRange', '', r => sym(uni(r) ? 'unipolar' : 'bipolar')); def('UGen', 'rate', '', r => sym({ ar: 'audio', kr: 'control', ir: 'scalar' }[r.rate])); def('UGen', 'numChannels', '', () => 1);
for (const s of ['range', 'exprange', 'lag', 'varlag', 'unipolar']) def('Array', s, 'a b', function* (r, ...a) { const o = []; for (let i = 0; i < r.length; i++) o.push(yield* send(r[i], s, a.map(x => Array.isArray(x) ? x[i % x.length] : x))); return o; });
def('Array', 'numChannels', '', r => r.length); def('Array', 'madd', 'mul add', madd);
UNITS.set('Poll', (i, o, n, sr, x) => { let p = 0; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s]; if (t > 0 && p <= 0) S.post(`${x.u.label}: ${(+i[1].b[j * i[1].s].toPrecision(6))}`); p = t; } }; });

// ---- sources ----------------------------------------------------------------------------------------------------------
const TAU = 2 * Math.PI;
unit('SinOsc', 'ar kr', 'freq=440 phase=0', (i, o, n, sr) => { let p = 0; const [f, h] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { q[j] = Math.sin(p + h.b[j * h.s]); p += TAU * f.b[j * f.s] / sr; if (p > 1e4 || p < -1e4) p %= TAU; } }; });
unit('SinOscFB', 'ar kr', 'freq=440 feedback=0', (i, o, n, sr) => { let p = 0, y = 0; const [f, h] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { q[j] = y = Math.sin(p + h.b[j * h.s] * y); p = (p + TAU * f.b[j * f.s] / sr) % TAU; } }; });
const blep = (t, d) => t < d ? (t /= d, t + t - t * t - 1) : t > 1 - d ? (t = (t - 1) / d, t * t + t + t + 1) : 0;
unit('Saw', 'ar kr', 'freq=440', (i, o, n, sr) => { let p = 0.5; const f = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) { const d = Math.min(0.5, Math.abs(f.b[j * f.s]) / sr); q[j] = (2 * p - 1 - (d ? blep(p, d) : 0)) * 0.9; p += d; if (p >= 1) p -= 1; } }; });
unit('Pulse', 'ar kr', 'freq=440 width=0.5', (i, o, n, sr) => { let p = 0; const [f, w] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { const d = Math.min(0.5, Math.abs(f.b[j * f.s]) / sr), wd = Math.min(Math.max(w.b[j * w.s], 0), 1); let r = p - wd; if (r < 0) r += 1; q[j] = ((p < wd ? 1 : -1) + (d ? blep(p, d) - blep(r, d) : 0)) * 0.9; p += d; if (p >= 1) p -= 1; } }; });
unit('LFSaw', 'ar kr', 'freq=440 iphase=0', (i, o, n, sr) => { let p = i[1].b[0]; const f = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) { p = wrapn(p, -1, 1); q[j] = p; p += 2 * f.b[j * f.s] / sr; } }; });
unit('LFTri', 'ar kr', 'freq=440 iphase=0', (i, o, n, sr) => { let p = i[1].b[0]; const f = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) { p = wrapn(p, -1, 3); q[j] = p > 1 ? 2 - p : p; p += 4 * f.b[j * f.s] / sr; } }; });
unit('LFPulse', 'ar kr', 'freq=440 iphase=0 width=0.5', (i, o, n, sr) => { let p = i[1].b[0]; const [f, , w] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { p -= Math.floor(p); q[j] = p < w.b[j * w.s] ? 1 : 0; p += f.b[j * f.s] / sr; } }; });
unit('VarSaw', 'ar kr', 'freq=440 iphase=0 width=0.5', (i, o, n, sr) => { let p = i[1].b[0]; const [f, , w] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { p -= Math.floor(p); const d = Math.min(Math.max(w.b[j * w.s], 0.001), 0.999); q[j] = 2 * (p < d ? p / d : (1 - p) / (1 - d)) - 1; p += f.b[j * f.s] / sr; } }; });
unit('Impulse', 'ar kr', 'freq=440 phase=0', (i, o, n, sr) => { let p = 1, first = true; const [f, h] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { if (first) { p = h.b[0] % 1 || 1; first = false; } const d = f.b[j * f.s] / sr; if (p >= 1) { p -= Math.floor(p); q[j] = 1; } else q[j] = 0; p += d; } }; });
unit('Blip', 'ar kr', 'freq=440 numharm=200', (i, o, n, sr) => { let p = 0; const [f, h] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { const fr = Math.abs(f.b[j * f.s]) || 1, N = Math.max(1, Math.min(Math.floor(h.b[j * h.s]), Math.floor(sr / 2 / fr))), s = Math.sin(p / 2); q[j] = Math.abs(s) < 1e-6 ? 1 : (Math.sin((N + 0.5) * p) / s - 1) / (2 * N); p = (p + TAU * fr / sr) % TAU; } }; });
const R = () => S.srnd();
unit('WhiteNoise', 'ar kr', '', (i, o, n) => { const q = o[0]; return () => { for (let j = 0; j < n; j++) q[j] = 2 * R() - 1; }; });
unit('PinkNoise', 'ar kr', '', (i, o, n) => { const q = o[0]; let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0; return () => { for (let j = 0; j < n; j++) { const w = 2 * R() - 1; a = 0.99886 * a + w * 0.0555179; b = 0.99332 * b + w * 0.0750759; c = 0.969 * c + w * 0.153852; d = 0.8665 * d + w * 0.3104856; e = 0.55 * e + w * 0.5329522; f = -0.7616 * f - w * 0.016898; q[j] = (a + b + c + d + e + f + g + w * 0.5362) * 0.1; g = w * 0.115926; } }; });
unit('BrownNoise', 'ar kr', '', (i, o, n) => { const q = o[0]; let y = 2 * R() - 1; return () => { for (let j = 0; j < n; j++) q[j] = y = foldn(y + (2 * R() - 1) * 0.125, -1, 1); }; });
unit('Crackle', 'ar kr', 'chaosParam=1.5', (i, o, n) => { const q = o[0]; let a = 0.3, b = 0; return () => { for (let j = 0; j < n; j++) { const y = Math.abs(a * i[0].b[j * i[0].s] - b - 0.05); b = a; q[j] = a = y; } }; });
const lfn = kind => (i, o, n, sr) => { const f = i[0], q = o[0]; let left = 0, a = 2 * R() - 1, b = a, c = 2 * R() - 1, k = 1, len = 1, m0 = 0, m1 = 0; return () => { for (let j = 0; j < n; j++) { if (left <= 0) { len = Math.max(1, Math.floor(sr / Math.max(Math.abs(f.b[j * f.s]), 0.001))); left = len; k = 0; if (kind === 2) { m0 = m1; const nx = 2 * R() - 1; a = b; b = c; c = nx; m1 = (c - a) / 2; if (k === 0 && len === left) a = b, b = c, m1 = 0.5 * (b - a) * 0; } else { a = b; b = 2 * R() - 1; } } const t = k / len; q[j] = kind === 0 ? b : kind === 1 ? a + (b - a) * t : a + (b - a) * t * t * (3 - 2 * t); k++; left--; } }; };
unit('LFNoise0', 'ar kr', 'freq=500', lfn(0)); unit('LFNoise1', 'ar kr', 'freq=500', lfn(1)); unit('LFNoise2', 'ar kr', 'freq=500', lfn(2));
unit('Dust', 'ar kr', 'density=0', (i, o, n, sr) => { const d = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) { const p = d.b[j * d.s] / sr, z = R(); q[j] = z < p ? z / p || 1e-9 : 0; } }; });
unit('Dust2', 'ar kr', 'density=0', (i, o, n, sr) => { const d = i[0], q = o[0]; return () => { for (let j = 0; j < n; j++) { const p = d.b[j * d.s] / sr, z = R(); q[j] = z < p ? 2 * z / p - 1 : 0; } }; });
unit('DC', 'ar kr', 'in=0', (i, o, n) => () => o[0].fill(i[0].b[0], 0, n));
unit('K2A', 'ar', 'in=0', (i, o, n) => { let p = NaN; const a = i[0], q = o[0]; return () => { if (a.s) { q.set(a.b); return; } const t = a.b[0]; let v = p === p ? p : t; const d = (t - v) / n; for (let j = 0; j < n; j++) q[j] = v += d; p = t; }; }); unit('A2K', 'kr', 'in=0', (i, o) => () => { o[0][0] = i[0].b[0]; });
unit('Line', 'ar kr', 'start=0 end=1 dur=1', null); unit('XLine', 'ar kr', 'start=1 end=2 dur=1', null);
for (const nm of ['Line', 'XLine']) { // doneAction stands after mul and add, so these two are written by hand
  for (const rate of ['ar', 'kr']) cdef(nm, rate, 'start end dur mul add doneAction', (r, a = nm === 'Line' ? 0 : 1, b = nm === 'Line' ? 1 : 2, d = 1, mul, add, done = 0) => madd(expand([a, b, d, done], v => { if (nm === 'XLine' && isNum(v[0]) && isNum(v[1]) && num(v[0]) * num(v[1]) <= 0) err('XLine cannot start or end at 0, or cross it', 'It moves by multiplying. Take a small number such as 0.001 in place of 0.'); return new UG(nm, rate, v.map((x, k) => input(x, nm, 'value ' + k))); }), mul, add));
  UNITS.set(nm, (i, o, n, sr, x) => { const [a, b, d, done] = i, N = Math.max(1, Math.round(d.b[0] * sr)), q = o[0]; let k = 0, fin = false; const s = a.b[0], e = b.b[0], g = Math.log(e / s); return () => { for (let j = 0; j < n; j++) { const t = Math.min(1, k++ / N); q[j] = nm === 'Line' ? s + (e - s) * t : s * Math.exp(g * t); } if (k >= N && !fin) { fin = true; x.done(done.b[0]); } }; });
}
for (const [nm, f] of [['Rand', (a, b) => a + R() * (b - a)], ['IRand', (a, b) => a + Math.floor(R() * (b - a + 1))], ['ExpRand', (a, b) => a * Math.pow(b / a, R())]]) unit(nm, 'new kr ar', `lo=${nm === 'ExpRand' ? 0.01 : 0} hi=${nm === 'IRand' ? 127 : 1}`, (i, o, n) => { const v = f(i[0].b[0], i[1].b[0]); return () => o[0].fill(v, 0, n); });
for (const [nm, f] of [['TRand', (a, b) => a + R() * (b - a)], ['TIRand', (a, b) => a + Math.floor(R() * (b - a + 1))], ['TExpRand', (a, b) => a * Math.pow(b / a, R())]]) unit(nm, 'ar kr', `lo=${nm === 'TExpRand' ? 0.01 : 0} hi=${nm === 'TIRand' ? 127 : 1} trig=0`, (i, o, n) => { let v = f(i[0].b[0], i[1].b[0]), p = 0; const t = i[2]; return () => { for (let j = 0; j < n; j++) { const c = t.b[j * t.s]; if (c > 0 && p <= 0) v = f(i[0].b[j * i[0].s], i[1].b[j * i[1].s]); p = c; o[0][j] = v; } }; });
const info = (nm, f) => { cls(nm, 'UGen'); UNITS.set(nm, (i, o, n, sr, x) => { const v = f(x); return () => o[0].fill(v, 0, n); }); cdef(nm, 'ir kr', '', () => new UG(nm, 'ir', [])); };
info('SampleRate', x => x.sr); info('SampleDur', x => 1 / x.sr); info('ControlRate', x => x.sr / BLOCK); info('ControlDur', x => BLOCK / x.sr);

// ---- filters ----------------------------------------------------------------------------------------------------------
const hz = (f, sr) => Math.min(Math.max(Math.abs(f), 1), sr * 0.49);
const bi = co => (i, o, n, sr) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0, lf = NaN, lr = NaN, k = null; const a = i[0], f = i[1], r = i[2], q = o[0]; return () => { for (let j = 0; j < n; j++) { const F0 = f.b[j * f.s], R0 = r ? r.b[j * r.s] : 0; if (F0 !== lf || R0 !== lr) { lf = F0; lr = R0; k = co(TAU * hz(F0, sr) / sr, R0, sr); } const x = a.b[j * a.s], y = k[0] * x + k[1] * x1 + k[2] * x2 - k[3] * y1 - k[4] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; q[j] = y; } if (!isFinite(y1)) x1 = x2 = y1 = y2 = 0; }; };
const norm = (b0, b1, b2, a0, a1, a2) => [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
const LP = (w, Q) => { const c = Math.cos(w), al = Math.sin(w) / (2 * Q); return norm((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al); }, HP = (w, Q) => { const c = Math.cos(w), al = Math.sin(w) / (2 * Q); return norm((1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al); }, BP = (w, Q) => { const c = Math.cos(w), al = Math.sin(w) / (2 * Q); return norm(al, 0, -al, 1 + al, -2 * c, 1 - al); };
const RQ = r => 1 / Math.max(r, 0.001);
const filt = (nm, spec, co) => unit(nm, 'ar kr', spec, bi(co), { audioIn: 0 });
filt('LPF', 'in freq=440', w => LP(w, Math.SQRT1_2)); filt('HPF', 'in freq=440', w => HP(w, Math.SQRT1_2)); filt('BPF', 'in freq=440 rq=1', (w, r) => BP(w, RQ(r)));
filt('BRF', 'in freq=440 rq=1', (w, r) => { const c = Math.cos(w), al = Math.sin(w) / (2 * RQ(r)); return norm(1, -2 * c, 1, 1 + al, -2 * c, 1 - al); });
filt('RLPF', 'in freq=440 rq=1', (w, r) => LP(w, RQ(r))); filt('RHPF', 'in freq=440 rq=1', (w, r) => HP(w, RQ(r))); filt('Resonz', 'in freq=440 bwr=1', (w, r) => BP(w, RQ(r)));
filt('Ringz', 'in freq=440 decaytime=1', (w, d, sr) => { const r = d ? Math.exp(-6.907755 / (d * sr)) : 0; return [0.5, 0, -0.5, -2 * r * Math.cos(w), r * r]; });
unit('MoogFF', 'ar kr', 'in freq=100 gain=2 reset=0', (i, o, n, sr) => { let a = 0, b = 0, c = 0, d = 0; const [x, f, g] = i, q = o[0]; return () => { for (let j = 0; j < n; j++) { const w = Math.tan(Math.PI * hz(f.b[j * f.s], sr) / sr), G = w / (1 + w), k = Math.min(Math.max(g.b[j * g.s], 0), 4), s = (((a * G + b) * G + c) * G + d) / (1 + w); let u = (x.b[j * x.s] - k * s) / (1 + k * G ** 4); let v = (u - a) * G; let y = v + a; a = y + v; v = (y - b) * G; y = v + b; b = y + v; v = (y - c) * G; y = v + c; c = y + v; v = (y - d) * G; y = v + d; d = y + v; q[j] = y; } }; }, { audioIn: 0 });
unit('OnePole', 'ar kr', 'in coef=0.5', (i, o, n) => { let y = 0; return () => { for (let j = 0; j < n; j++) { const c = i[1].b[j * i[1].s]; o[0][j] = y = (1 - Math.abs(c)) * i[0].b[j * i[0].s] + c * y; } }; }, { audioIn: 0 });
unit('LeakDC', 'ar kr', 'in coef=0.995', (i, o, n) => { let y = 0, p = 0; return () => { for (let j = 0; j < n; j++) { const x = i[0].b[j * i[0].s]; y = x - p + i[1].b[j * i[1].s] * y; p = x; o[0][j] = y; } }; }, { audioIn: 0 });
const lagk = (t, sr) => t > 0 ? Math.exp(-6.907755 / (t * sr)) : 0;
unit('Lag', 'ar kr', 'in=0 lagTime=0.1', (i, o, n, sr) => { let y = NaN; const [a, t] = i; return () => { for (let j = 0; j < n; j++) { const x = a.b[j * a.s], k = lagk(t.b[j * t.s], sr); y = y === y ? x + k * (y - x) : x; o[0][j] = y; } }; });
unit('VarLag', 'ar kr', 'in=0 time=0.1', (i, o, n, sr) => { let y = NaN, goal = 0, st = 0, left = 0; return () => { for (let j = 0; j < n; j++) { const x = i[0].b[j * i[0].s]; if (y !== y) { y = goal = x; } if (x !== goal) { goal = x; left = Math.max(1, Math.round(i[1].b[0] * sr)); st = (goal - y) / left; } if (left > 0) { y += st; if (--left === 0) y = goal; } o[0][j] = y; } }; });
unit('Decay', 'ar kr', 'in=0 decayTime=1', (i, o, n, sr) => { let y = 0; return () => { for (let j = 0; j < n; j++) o[0][j] = y = i[0].b[j * i[0].s] + lagk(i[1].b[j * i[1].s], sr) * y; }; });
unit('Decay2', 'ar kr', 'in=0 attackTime=0.01 decayTime=1', (i, o, n, sr) => { let y = 0, z = 0; return () => { for (let j = 0; j < n; j++) { const x = i[0].b[j * i[0].s]; y = x + lagk(i[2].b[j * i[2].s], sr) * y; z = x + lagk(i[1].b[j * i[1].s], sr) * z; o[0][j] = y - z; } }; });
unit('Amplitude', 'ar kr', 'in=0 attackTime=0.01 releaseTime=0.01', (i, o, n, sr, x) => { let y = 0; const a = i[0], m = a.s && n === 1 ? BLOCK : n, r2 = a.s ? x.sr : sr; return () => { for (let j = 0; j < m; j++) { const v = Math.abs(a.b[j * a.s]), k = lagk(i[v > y ? 1 : 2].b[0], r2); y = v + k * (y - v); if (n > 1) o[0][j] = y; } if (n === 1) o[0][0] = y; }; });
const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function line(kind, interp) { return (i, o, n, sr) => { const [a, mx, dt, dc] = i, N = Math.max(4, Math.ceil(mx.b[0] * sr) + 4), b = new Float32Array(N); let w = 0; return () => { for (let j = 0; j < n; j++) { const T = Math.min(Math.max(dt.b[j * dt.s], 1 / sr), mx.b[0]), D = interp === 'N' ? Math.round(T * sr) : T * sr, k = Math.floor(D), t = D - k, rd = m => b[((w - m) % N + N) % N]; let y = interp === 'N' ? rd(k) : interp === 'L' ? rd(k) + (rd(k + 1) - rd(k)) * t : k < 1 ? rd(k) : cub(rd(k - 1), rd(k), rd(k + 1), rd(k + 2), t); const x = a.b[j * a.s]; if (kind === 'Delay') { b[w] = x; } else { const T6 = dc.b[j * dc.s], g = T6 === 0 ? 0 : Math.sign(T6) * Math.exp(-6.907755 * T / Math.abs(T6)); if (kind === 'Comb') b[w] = x + g * y; else { b[w] = x + g * y; y = y - g * b[w]; } } o[0][j] = y; w = (w + 1) % N; } }; }; }
for (const t of 'NLC') { unit('Delay' + t, 'ar kr', 'in maxdelaytime=0.2 delaytime=0.2', line('Delay', t)); for (const k of ['Comb', 'Allpass']) unit(k + t, 'ar kr', 'in maxdelaytime=0.2 delaytime=0.2 decaytime=1', line(k, t)); }
unit('Pluck', 'ar', 'in trig=1 maxdelaytime=0.2 delaytime=0.2 decaytime=1 coef=0.5', (i, o, n, sr) => { const N = Math.ceil(i[2].b[0] * sr) + 4, b = new Float32Array(N); let w = 0, p = 0, left = 0, z = 0; return () => { for (let j = 0; j < n; j++) { const t = i[1].b[j * i[1].s], D = Math.max(2, Math.min(i[3].b[j * i[3].s] * sr, N - 3)); if (t > 0 && p <= 0) left = Math.round(D); p = t; const k = Math.floor(D), fr = D - k, rd = m => b[((w - m) % N + N) % N], y = rd(k) + (rd(k + 1) - rd(k)) * fr, c = i[5].b[j * i[5].s], T6 = i[4].b[j * i[4].s], g = T6 ? Math.exp(-6.907755 * D / sr / Math.abs(T6)) : 0; z = (1 - Math.abs(c)) * y + c * z; b[w] = (left > 0 ? (left--, i[0].b[j * i[0].s]) : 0) + g * z; o[0][j] = y; w = (w + 1) % N; } }; });
unit('FreeVerb', 'ar', 'in mix=0.33 room=0.5 damp=0.5', (i, o, n, sr) => { const q = sr / 44100, mk = L => ({ b: new Float32Array(Math.round(L * q)), p: 0, z: 0 }), cs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map(mk), as = [556, 441, 341, 225].map(mk); return () => { const room = Math.min(Math.max(i[2].b[0], 0), 1) * 0.28 + 0.7, dm = Math.min(Math.max(i[3].b[0], 0), 1) * 0.4; for (let j = 0; j < n; j++) { const x = i[0].b[j * i[0].s], m = Math.min(Math.max(i[1].b[j * i[1].s], 0), 1); let y = 0; for (const c of cs) { const r = c.b[c.p]; c.z = r * (1 - dm) + c.z * dm; c.b[c.p] = x * 0.015 + c.z * room; if (++c.p >= c.b.length) c.p = 0; y += r; } for (const a of as) { const r = a.b[a.p]; a.b[a.p] = y + r * 0.5; if (++a.p >= a.b.length) a.p = 0; y = r - y; } o[0][j] = x * (1 - m) + y * m * 3; } }; });
unit('Limiter', 'ar', 'in level=1 dur=0.01', (i, o, n, sr) => { const D = Math.max(1, Math.round(i[2].b[0] * sr)), b = new Float32Array(D); let w = 0, g = 1; return () => { for (let j = 0; j < n; j++) { const x = i[0].b[j * i[0].s], L = i[1].b[0], want = Math.min(1, L / Math.max(Math.abs(x), 1e-9)); g = want < g ? want : g + (1 - g) / (D * 8); const y = b[w]; b[w] = x; w = (w + 1) % D; o[0][j] = Math.min(Math.max(y * g, -L), L); } }; });

// ---- triggers and choosers ----------------------------------------------------------------------------------------------
const clip3 = f => (i, o, n) => () => { for (let j = 0; j < n; j++) o[0][j] = f(i[0].b[j * i[0].s], i[1].b[j * i[1].s], i[2].b[j * i[2].s]); };
unit('Clip', 'ar kr', 'in=0 lo=0 hi=1', clip3((x, a, b) => Math.min(Math.max(x, a), b))); unit('Fold', 'ar kr', 'in=0 lo=0 hi=1', clip3(foldn)); unit('Wrap', 'ar kr', 'in=0 lo=0 hi=1', clip3(wrapn));
unit('Trig1', 'ar kr', 'in=0 dur=0.1', (i, o, n, sr) => { let p = 0, k = 0; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s]; if (k <= 0 && t > 0 && p <= 0) k = Math.max(1, Math.round(i[1].b[j * i[1].s] * sr)); p = t; o[0][j] = k-- > 0 ? 1 : 0; } }; });
unit('Latch', 'ar kr', 'in=0 trig=0', (i, o, n) => { let p = 0, v = 0; return () => { for (let j = 0; j < n; j++) { const t = i[1].b[j * i[1].s]; if (t > 0 && p <= 0) v = i[0].b[j * i[0].s]; p = t; o[0][j] = v; } }; });
unit('PulseCount', 'ar kr', 'trig=0 reset=0', (i, o, n) => { let p = 0, r = 0, v = 0; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s], z = i[1].b[j * i[1].s]; if (z > 0 && r <= 0) v = 0; else if (t > 0 && p <= 0) v++; p = t; r = z; o[0][j] = v; } }; });
unit('Phasor', 'ar kr', 'trig=0 rate=1 start=0 end=1 resetPos=0', (i, o, n) => { let p = 0, v = i[2].b[0]; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s]; if (t > 0 && p <= 0) v = i[4].b[j * i[4].s]; p = t; v = wrapn(v, i[2].b[j * i[2].s], i[3].b[j * i[3].s]); o[0][j] = v; v += i[1].b[j * i[1].s]; } }; });
unit('Sweep', 'ar kr', 'trig=0 rate=1', (i, o, n, sr) => { let p = 0, v = 0; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s]; if (t > 0 && p <= 0) v = 0; p = t; o[0][j] = v; v += i[1].b[j * i[1].s] / sr; } }; });
unit('Stepper', 'ar kr', 'trig=0 reset=0 min=0 max=7 step=1', (i, o, n) => { let p = 0, v = i[2].b[0] - 1; return () => { for (let j = 0; j < n; j++) { const t = i[0].b[j * i[0].s]; if (t > 0 && p <= 0) { v += i[4].b[0]; const a = i[2].b[0], b = i[3].b[0]; if (v > b) v = a; if (v < a) v = b; } p = t; o[0][j] = Math.max(v, i[2].b[0]); } }; });
unit('DetectSilence', 'ar kr', 'in=0 amp=0.0001 time=0.1 doneAction=0', (i, o, n, sr, x) => { let k = -1; const a = i[0], m = a.s ? BLOCK : 1; return () => { for (let j = 0; j < m; j++) { if (Math.abs(a.b[j * a.s]) > i[1].b[0]) k = 0; else if (k >= 0 && ++k === Math.round(i[2].b[0] * (a.s ? x.sr : sr))) x.done(i[3].b[0]); } }; });
unit('FreeSelf', 'kr', 'in=0', (i, o, n, sr, x) => { let p = 0; return () => { const t = i[0].b[0]; if (t > 0 && p <= 0) x.done(2); p = t; o[0][0] = t; }; });
cls('Select', 'UGen'); for (const rate of ['ar', 'kr']) cdef('Select', rate, 'which array mul add', (r, w, a, m, d) => madd(expand([w], ([v]) => { const L = arr(a); if (L.some(x => Array.isArray(x))) return L[0].map((_, c) => new UG('Select', rate, [v, ...L.map(x => arr(x)[c % arr(x).length])])); return new UG('Select', rate, [v, ...L].map(x => input(x, 'Select', 'array'))); }), m, d));
UNITS.set('Select', (i, o, n) => { const w = i[0]; return () => { for (let j = 0; j < n; j++) { const a = i[1 + Math.min(Math.max(Math.trunc(w.b[j * w.s]), 0), i.length - 2)]; o[0][j] = a.b[j * a.s]; } }; });

// ---- busses and channels ------------------------------------------------------------------------------------------------
const outUnit = (nm, spec, f) => { cls(nm, 'UGen'); for (const rate of ['ar', 'kr']) cdef(nm, rate, spec, (r, ...a) => { const L = arr(a[a.length - 1] ?? err(`${nm}.${rate} needs a bus and a signal`)), chans = L.some(x => Array.isArray(x)) ? L.flat(1) : L; if (S.graph) S.graph.hasOut = true;
  const head = a.slice(0, -1); return expand(head, h => { const v = chans.map(x => input(x, nm, 'signal')); if (rate === 'ar') for (const x of v) if (rateOf(x) === 'kr' ) err(`${nm}: input 'channelsArray' is not audio rate`, `${nm}.ar needs an .ar signal. This one runs at control rate (.kr).`); return new UG(nm, rate, [...h.map(x => input(x, nm, 'bus')), ...v], 1); }); }); UNITS.set(nm, f); };
const wr = (mode, k0) => (i, o, n, sr, x) => {
  const sv = x.server, ar = x.u.rate === 'ar', skip = mode === 'offset' ? x.synth.offset : 0, late = i.map(() => new Float32Array(skip));
  return () => {
    const bus = i[0].b[0] | 0;
    for (let c = k0; c < i.length; c++) {
      const a = i[c], b = bus + c - k0;
      if (!ar) { const q = sv.controls, fresh = sv.ktouch[b] !== sv.now, v = a.b[0], m = mode === 'x' ? i[1].b[0] : 0; sv.ktouch[b] = sv.now; q[b] = mode === 'x' ? q[b] * (1 - m) + v * m : mode === 'replace' || fresh ? v : q[b] + v; continue; }
      const q = sv.audioBus(b), fresh = sv.touch[b] !== sv.now, H = late[c]; sv.touch[b] = sv.now;
      for (let j = 0; j < n; j++) {
        const v = j < skip ? H[j] : a.b[(j - skip) * a.s], was = fresh ? 0 : q[j];
        if (mode === 'x') { const m = i[1].b[j * i[1].s]; q[j] = was * (1 - m) + v * m; } else q[j] = mode === 'replace' ? v : was + v;
      }
      for (let j = 0; j < skip; j++) H[j] = a.b[(n - skip + j) * a.s];
    }
  };
};
outUnit('Out', 'bus channelsArray', wr('sum', 1)); outUnit('OffsetOut', 'bus channelsArray', wr('offset', 1)); outUnit('ReplaceOut', 'bus channelsArray', wr('replace', 1)); outUnit('XOut', 'bus xfade channelsArray', wr('x', 2));
cls('In', 'UGen'); cls('InFeedback', 'UGen'); const rd = (nm, rate, sel) => cdef(nm, sel, 'bus numChannels', (r, b = 0, k = 1) => expand([b], ([v]) => outputs(new UG(nm, rate, [input(v, nm, 'bus')], num(k)))));
rd('In', 'ar', 'ar'); rd('In', 'kr', 'kr'); rd('InFeedback', 'ar', 'ar');
const inn = fb => (i, o, n, sr, x) => { const sv = x.server, ar = x.u.rate === 'ar'; return () => { const b = i[0].b[0] | 0; for (let c = 0; c < o.length; c++) { if (!ar) { o[c][0] = sv.controls[b + c]; continue; } const t = sv.touch[b + c], ok = t === sv.now || (fb && t === sv.now - 1); if (ok) o[c].set(sv.audioBus(b + c)); else o[c].fill(0); } }; };
UNITS.set('In', inn(false)); UNITS.set('InFeedback', inn(true));
cls('LocalIn', 'UGen'); cls('LocalOut', 'UGen'); for (const rate of ['ar', 'kr']) { cdef('LocalIn', rate, 'numChannels default', (r, k = 1) => outputs(new UG('LocalIn', rate, [], num(k)))); cdef('LocalOut', rate, 'channelsArray', (r, a) => new UG('LocalOut', rate, arr(a).map(v => input(v, 'LocalOut', 'signal')))); }
UNITS.set('LocalIn', (i, o, n, sr, x) => { const L = x.synth.local ||= []; return () => { for (let c = 0; c < o.length; c++) if (L[c]) o[c].set(L[c]); else o[c].fill(0); }; }); UNITS.set('LocalOut', (i, o, n, sr, x) => { const L = x.synth.local ||= []; return () => { i.forEach((a, c) => { const q = L[c] ||= new Float32Array(n); for (let j = 0; j < n; j++) q[j] = a.b[j * a.s]; }); }; });
const pan = (nm, spec, k, f) => unit(nm, 'ar kr', spec, (i, o, n) => { return () => { const p = i[k], lv = i[k + 1]; for (let j = 0; j < n; j++) { const g = f(Math.min(Math.max(p.b[j * p.s], -1), 1)), l = lv.b[j * lv.s]; o[0][j] = i[0].b[j * i[0].s] * g[0] * l; o[1][j] = i[k === 2 ? 1 : 0].b[j * i[k === 2 ? 1 : 0].s] * g[1] * l; } }; }, { nout: 2, audioIn: 0 });
const eq = p => { const a = (p + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; };
pan('Pan2', 'in pos=0 level=1', 1, eq); pan('LinPan2', 'in pos=0 level=1', 1, p => [(1 - p) / 2, (1 + p) / 2]); pan('Balance2', 'left right pos=0 level=1', 2, eq);
unit('XFade2', 'ar kr', 'inA inB=0 pan=0 level=1', (i, o, n) => () => { for (let j = 0; j < n; j++) { const g = eq(Math.min(Math.max(i[2].b[j * i[2].s], -1), 1)); o[0][j] = (i[0].b[j * i[0].s] * g[0] + i[1].b[j * i[1].s] * g[1]) * i[3].b[j * i[3].s]; } });
cls('Mix', 'UGen'); const mix = a => arr(a).length ? arr(a).reduce((x, y) => bin('+', x, y)) : 0;
cdef('Mix', 'new', 'array', (r, a) => mix(a)); cdef('Mix', 'ar kr', 'array', (r, a) => mix(a)); cdef('Mix', 'fill', 'n function', function* (r, n, f) { const o = []; for (let i = 0; i < num(n); i++) o.push(yield* call(f, [i])); return mix(o); });
cls('Splay', 'UGen'); for (const rate of ['ar', 'kr']) cdef('Splay', rate, 'inArray spread level center levelComp', (r, a, sp = 1, lv = 1, ce = 0, lc = true) => { const L = arr(a), n = L.length, g = lc === false ? 1 : Math.sqrt(1 / n), out = L.map((x, i) => outputs(new UG('Pan2', rate, [input(x, 'Splay', 'inArray'), n === 1 ? ce : bin('+', bin('*', sp, fl(i * 2 / (n - 1) - 1)), ce), 1], 2))); return bin('*', out.reduce((x, y) => bin('+', x, y)), bin('*', lv, fl(g))); });

// ---- envelopes ----------------------------------------------------------------------------------------------------------
export const SHAPES = { step: 0, lin: 1, linear: 1, exp: 2, exponential: 2, sin: 3, sine: 3, wel: 4, welch: 4, sqr: 6, squared: 6, cub: 7, cubed: 7, hold: 8 };
export class Env { constructor(levels, times, curves, rel = null, loop = null) { this.cn = 'Env'; this.levels = levels; this.times = times; this.curves = curves; this.releaseNode = rel; this.loopNode = loop; } show() { return 'an Env'; } }
cls('Env', 'Pattern'); cls('Pattern', 'AbstractFunction');
const L_ = sym('lin'), env = (l, t, c, r, lp) => new Env(l, t, c, r, lp);
cdef('Env', 'new', 'levels times curve releaseNode loopNode offset', (r, l = [0, 1, 0], t = [1, 1], c = L_, rn = null, lp = null) => { l = arr(l); return env(l, Array.from({ length: l.length - 1 }, (_, i) => arr(t)[i % arr(t).length]), c, rn, lp); });
const cdE = (n, names, f) => cdef('Env', n, names, f);
cdE('perc', 'attackTime releaseTime level curve', (r, a = fl(0.01), b = 1, l = 1, c = -4) => env([0, l, 0], [a, b], c));
cdE('triangle', 'dur level', (r, d = 1, l = 1) => env([0, l, 0], [bin('*', d, fl(0.5)), bin('*', d, fl(0.5))], L_)); cdE('sine', 'dur level', (r, d = 1, l = 1) => env([0, l, 0], [bin('*', d, fl(0.5)), bin('*', d, fl(0.5))], sym('sine')));
cdE('linen', 'attackTime sustainTime releaseTime level curve', (r, a = fl(0.01), s = 1, b = 1, l = 1, c = L_) => env([0, l, l, 0], [a, s, b], c));
cdE('adsr', 'attackTime decayTime sustainLevel releaseTime peakLevel curve bias', (r, a = fl(0.01), d = fl(0.3), s = fl(0.5), b = 1, p = 1, c = -4) => env([0, p, bin('*', p, s), 0], [a, d, b], c, 2));
cdE('asr', 'attackTime sustainLevel releaseTime curve', (r, a = fl(0.01), s = 1, b = 1, c = -4) => env([0, s, 0], [a, b], c, 1)); cdE('cutoff', 'releaseTime level curve', (r, b = fl(0.1), l = 1, c = L_) => env([l, 0], [b], c, 0));
cdE('step', 'levels times releaseNode loopNode', (r, l = [0, 1], t = [1, 1], rn = null, lp = null) => env([l[0], ...l], t, sym('step'), rn, lp)); cdE('pairs', 'pairs curve', (r, p, c = L_) => { const q = p.slice().sort((a, b) => num(a[0]) - num(b[0])); return env(q.map(x => x[1]), q.slice(1).map((x, i) => bin('-', x[0], q[i][0])), c); });
const curveAt = (c, i) => { const v = Array.isArray(c) ? c[i % c.length] : c; return v instanceof Sym || typeof v === 'string' ? [SHAPES[v.n || v] ?? err(`'${show(v)}' is not the name of an envelope curve`, 'Known: step, lin, exp, sin, wel, sqr, cub, or a number.'), 0] : [5, v]; };
export function envList(e) { if (Array.isArray(e)) return err('an Env was expected here'); if (!(e instanceof Env)) return err(`EnvGen needs an Env, and ${show(e)} came`, 'For example Env.perc or Env([0, 1, 0], [0.1, 1]).'); const o = [e.levels[0], e.times.length, e.releaseNode ?? -99, e.loopNode ?? -99]; e.times.forEach((t, i) => { const [s, c] = curveAt(e.curves, i); o.push(e.levels[i + 1], t, s, c); }); return o; }
export function shapeAt(s, c, a, b, t) { if (t >= 1) return s === 8 ? a : b; if (t <= 0 && s !== 0) return a; switch (s) { case 0: return b; case 8: return a; case 2: return a * Math.pow(b / a, t); case 3: return a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t)); case 4: return a < b ? a + (b - a) * Math.sin(Math.PI / 2 * t) : b - (b - a) * Math.sin(Math.PI / 2 * (1 - t)); case 5: return Math.abs(c) < 1e-4 ? a + (b - a) * t : a + (b - a) * (1 - Math.exp(c * t)) / (1 - Math.exp(c)); case 6: { const r = Math.sqrt(a) + (Math.sqrt(b) - Math.sqrt(a)) * t; return r * r; } case 7: { const r = Math.cbrt(a) + (Math.cbrt(b) - Math.cbrt(a)) * t; return r * r * r; } } return a + (b - a) * t; }
export const envAt = (e, t) => { let v = num(e.levels[0]); for (let i = 0; i < e.times.length; i++) { const d = num(e.times[i]), [s, c] = curveAt(e.curves, i); if (t < d) return shapeAt(s, num(c), num(e.levels[i]), num(e.levels[i + 1]), t / d); t -= d; v = num(e.levels[i + 1]); } return v; };
def('Env', 'levels', '', r => r.levels); def('Env', 'times', '', r => r.times); def('Env', 'releaseNode', '', r => r.releaseNode); def('Env', 'duration totalDuration', '', r => r.times.reduce((a, b) => bin('+', a, b), 0)); def('Env', 'at', 'time', (r, t) => Array.isArray(t) ? t.map(x => fl(envAt(r, num(x)))) : fl(envAt(r, num(t)))); def('Env', 'plot test', '', r => { S.post('(plots do not open in this small SuperCollider)'); }); def('Env', 'asSignal discretize', 'length', (r, n = 400) => { const d = r.times.reduce((a, b) => a + num(b), 0); return Array.from({ length: num(n) }, (_, i) => fl(envAt(r, d * i / (num(n) - 1)))); });
cls('EnvGen', 'UGen'); const eg = (rate, e, g = 1, ls = 1, lb = 0, ts = 1, da = 0) => { if (Array.isArray(e)) return e.map(x => eg(rate, x, g, ls, lb, ts, da)); const L = envList(e); return expand([g, ls, lb, ts, da, ...L], v => new UG('EnvGen', rate, v.map(x => input(x, 'EnvGen', 'envelope')))); };
for (const rate of ['ar', 'kr']) { cdef('EnvGen', rate, 'envelope gate levelScale levelBias timeScale doneAction', (r, ...a) => eg(rate, ...a)); def('Env', rate, 'doneAction gate timeScale mul add', (r, d = 0, g = 1, ts = 1, m = 1, a = 0) => eg(rate, r, g, m, a, ts, d)); }
UNITS.set('EnvGen', (i, o, n, sr, x) => {
  const [g, ls, lb, ts, da] = i, at = k => i[k].b[0], N = at(6), rel = at(7), loop = at(8), q = o[0];
  let seg = -1, a = at(5), b = a, k = 0, len = 0, y = a, pg = 0, fin = false, held = false, fast = -1;
  const go = s => { if (s >= N) { seg = N; fin = true; x.done(da.b[0]); return; } seg = s; a = y; b = at(9 + 4 * s); len = Math.max(1, Math.round((fast >= 0 ? fast : at(10 + 4 * s) * ts.b[0]) * sr)); k = 0; };
  const next = () => { const s = seg + 1; if (s === rel && pg > 0) { if (loop >= 0 && loop < rel) { y = b; go(loop); } else { held = true; seg = s; } } else go(s); };
  return () => {
    for (let j = 0; j < n; j++) {
      const G = g.b[j * g.s];
      if (G > 0 && pg <= 0) { pg = G; fin = held = false; fast = -1; if (rel === 0) { held = true; seg = 0; } else go(0); }
      else if (G <= -1 && pg > -1 && !fin) { fast = Math.max(0, -G - 1); held = false; pg = G; go(rel >= 0 && rel < N ? Math.max(rel, 0) : N - 1); if (seg < N) { b = at(9 + 4 * (N - 1)); seg = N - 1; } }
      else if (G <= 0 && pg > 0) { pg = G; if (rel >= 0 && !fin && seg < Math.max(rel, 0) + 1) { held = false; if (rel < N) go(rel); else { fin = true; x.done(da.b[0]); } } }
      else pg = G;
      if (!fin && !held && seg >= 0 && k >= len) { y = b; next(); }
      if (!fin && !held && seg >= 0) { let s = at(11 + 4 * seg); if (s === 2 && (a === 0 || a * b < 0)) s = 1; y = shapeAt(s, at(12 + 4 * seg), a, b, k / len); k++; }
      q[j] = y * ls.b[0] + lb.b[0];
    }
  };
});
cls('Linen', 'UGen'); cdef('Linen', 'kr', 'gate attackTime susLevel releaseTime doneAction', (r, g = 1, a = fl(0.01), s = 1, b = 1, d = 0) => eg('kr', env([0, s, 0], [a, b], L_, 1), g, 1, 0, 1, d));
cls('Done'); for (const [k, v] of [['none', 0], ['pauseSelf', 1], ['freeSelf', 2], ['freeSelfAndPrev', 3], ['freeSelfAndNext', 4], ['freeGroup', 14]]) cdef('Done', k, '', () => v);

// ---- buffers and grains -------------------------------------------------------------------------------------------------
const NOBUF = { data: [new Float32Array(1)], frames: 0, sr: 48000 }, bufOf = (x, k) => x.server.buffers.get(k | 0) || NOBUF;
for (const [nm, f] of [['BufFrames', b => b.frames], ['BufDur', b => b.frames / b.sr], ['BufSampleRate', b => b.sr], ['BufRateScale', (b, x) => b.sr / x.sr], ['BufChannels', b => b.data.length]]) unit(nm, 'kr ir', 'bufnum=0', (i, o, n, sr, x) => () => { o[0][0] = f(bufOf(x, i[0].b[0]), x); });
const look = (d, p, N, loop) => { let k = Math.floor(p); const t = p - k, g = m => loop ? d[((m % N) + N) % N] : m < 0 ? d[0] : m >= N ? d[N - 1] : d[m]; return cub(g(k - 1), g(k), g(k + 1), g(k + 2), t); };
cls('PlayBuf', 'UGen'); cls('BufRd', 'UGen'); cls('BufWr', 'UGen'); cls('RecordBuf', 'UGen');
for (const rate of ['ar', 'kr']) {
  cdef('PlayBuf', rate, 'numChannels bufnum rate trigger startPos loop doneAction', (r, k = 1, ...a) => expand([0, 1, 1, 0, 0, 0].map((d, i) => a[i] ?? d), v => outputs(new UG('PlayBuf', rate, v.map(x => input(x, 'PlayBuf', 'bufnum')), num(k)))));
  cdef('BufRd', rate, 'numChannels bufnum phase loop interpolation', (r, k = 1, b = 0, p = 0, l = 1) => expand([b, p, l], v => outputs(new UG('BufRd', rate, v.map(x => input(x, 'BufRd', 'phase')), num(k)))));
  cdef('RecordBuf', rate, 'inputArray bufnum offset recLevel preLevel run loop trigger doneAction', (r, s, ...a) => { const d = [0, 0, 1, 0, 1, 1, 1, 0].map((x, i) => a[i] ?? x); return new UG('RecordBuf', rate, [...d, ...arr(s)].map(x => input(x, 'RecordBuf', 'inputArray'))); });
}
UNITS.set('PlayBuf', (i, o, n, sr, x) => { let p = i[3].b[0], pt = 1, fin = false; return () => { const b = bufOf(x, i[0].b[0]), N = b.frames; for (let j = 0; j < n; j++) { const t = i[2].b[j * i[2].s]; if (t > 0 && pt <= 0) { p = i[3].b[j * i[3].s]; fin = false; } pt = t; const loop = i[4].b[0] > 0; if (!N || (!loop && (p >= N || p < 0))) { for (const q of o) q[j] = 0; if (N && !fin) { fin = true; x.done(i[5].b[0]); } continue; } if (loop) p = wrapn(p, 0, N); for (let c = 0; c < o.length; c++) o[c][j] = c < b.data.length ? look(b.data[c], p, N, loop) : 0; p += i[1].b[j * i[1].s]; } }; });
UNITS.set('BufRd', (i, o, n, sr, x) => () => { const b = bufOf(x, i[0].b[0]), N = b.frames; for (let j = 0; j < n; j++) { let p = i[1].b[j * i[1].s]; const l = i[2].b[0] > 0; p = l ? wrapn(p, 0, N) : Math.min(Math.max(p, 0), N - 1); for (let c = 0; c < o.length; c++) o[c][j] = N && c < b.data.length ? look(b.data[c], p, N, l) : 0; } });
UNITS.set('RecordBuf', (i, o, n, sr, x) => { let p = i[1].b[0] | 0, fin = false; return () => { const b = bufOf(x, i[0].b[0]), N = b.frames; if (!N) return; for (let j = 0; j < n; j++) { if (i[4].b[j * i[4].s] <= 0) continue; if (p >= N) { if (i[5].b[0] > 0) p = 0; else { if (!fin) { fin = true; x.done(i[7].b[0]); } return; } } for (let c = 0; c < b.data.length && c + 8 < i.length; c++) b.data[c][p] = i[c + 8].b[j * i[c + 8].s] * i[2].b[j * i[2].s] + b.data[c][p] * i[3].b[j * i[3].s]; p++; } }; });
/** grains: start(j) reads the inputs and gives { left, next() }; hann windows, equal-power panning */
const grains = (spec, start, max = 512) => (i, o, n, sr, x) => { let G = [], p = 0; const T = i[0]; return () => { for (const q of o) q.fill(0); for (let j = 0; j < n; j++) { const t = T.b[j * T.s]; if (t > 0 && p <= 0 && G.length < max) { const g = start(k => i[k].b[j * i[k].s], sr, x); if (g.N > 0) { g.k = 0; const w = o.length === 1 ? [1] : eq(Math.min(Math.max(g.pan, -1), 1)); g.w = w; G.push(g); if (S.stats) S.stats.grains++; } } p = t; let dead = false; for (const g of G) { const s = Math.sin(Math.PI * g.k / g.N), v = g.next() * s * s * g.amp; for (let c = 0; c < o.length && c < g.w.length; c++) o[c][j] += v * g.w[c]; if (++g.k >= g.N) dead = true; } if (dead) G = G.filter(g => g.k < g.N); } }; };
const grainU = (nm, names, defs, f) => { cls(nm, 'UGen'); UNITS.set(nm, f); cdef(nm, 'ar', 'numChannels ' + names + ' mul add', (r, k = 1, ...a) => madd(expand(defs.map((d, i) => a[i] ?? d), v => outputs(new UG(nm, 'ar', v.map((x, q) => input(x, nm, names.split(' ')[q])), num(k)))), a[defs.length], a[defs.length + 1])); };
grainU('GrainSin', 'trigger dur freq pan envbufnum maxGrains', [0, 1, 440, 0, -1, 512], grains('', (v, sr) => { let ph = 0; const d = TAU * v(2) / sr; return { N: Math.round(v(1) * sr), pan: v(3), amp: 1, next: () => { const y = Math.sin(ph); ph += d; return y; } }; }));
grainU('GrainFM', 'trigger dur carfreq modfreq index pan envbufnum maxGrains', [0, 1, 440, 200, 1, 0, -1, 512], grains('', (v, sr) => { let ph = 0, m = 0; const c = v(2), f = v(3), ix = v(4); return { N: Math.round(v(1) * sr), pan: v(5), amp: 1, next: () => { const y = Math.sin(ph); ph += TAU * (c + ix * f * Math.sin(m)) / sr; m += TAU * f / sr; return y; } }; }));
const fromBuf = (x, bn, rate, pos0, sr, N, pan, amp) => { const b = bufOf(x, bn), r = rate * b.sr / sr; let p = pos0(b); return { N: b.frames ? N : 0, pan, amp, next: () => { const y = look(b.data[0], p, b.frames, true); p += r; return y; } }; };
grainU('GrainBuf', 'trigger dur sndbuf rate pos interp pan envbufnum maxGrains', [0, 1, 0, 1, 0, 2, 0, -1, 512], grains('', (v, sr, x) => fromBuf(x, v(2), v(3), b => v(4) * b.frames, sr, Math.round(v(1) * sr), v(6), 1)));
grainU('TGrains', 'trigger bufnum rate centerPos dur pan amp interp', [0, 0, 1, 0, fl(0.1), 0, fl(0.1), 4], grains('', (v, sr, x) => { const N = Math.round(v(4) * sr), r = v(2); return fromBuf(x, v(1), r, b => v(3) * b.sr - N / 2 * r * b.sr / sr, sr, N, v(5), v(6)); }));
cdef('TGrains', 'ar', 'numChannels trigger bufnum rate centerPos dur pan amp interp', (r, k = 2, ...a) => num(k) < 2 ? err('TGrains needs at least two channels') : expand([0, 0, 1, 0, fl(0.1), 0, fl(0.1), 4].map((d, i) => a[i] ?? d), v => outputs(new UG('TGrains', 'ar', v.map(x => input(x, 'TGrains', 'input')), num(k)))));

// ---- the stochastic waveform ----------------------------------------------------------------------------------------------
const DIST = [() => 2 * R() - 1, a => { const c = Math.atan(10 * a); return Math.tan(c * (2 * R() - 1)) / a * 0.1; }, a => { const c = 0.5 + 0.499 * a, k = Math.log((1 - c) / c), z = (R() - 0.5) * 0.998 * a + 0.5; return Math.log((1 - z) / z) / k; }, a => { const c = Math.tan(1.5692255 * a), z = Math.tan(1.5692255 * a * R()) / c; return 2 * (Math.log(z * 0.999 + 0.001) * -0.1447648) - 1; }, a => Math.sin(Math.PI * (R() - 0.5) * a) / Math.sin(1.5707963 * a), a => { const c = Math.log(1 - 0.999 * a); return 2 * Math.log(1 - R() * 0.999 * a) / c - 1; }, a => 2 * a - 1];
unit('Gendy1', 'ar kr', 'ampdist=1 durdist=1 adparam=1 ddparam=1 minfreq=440 maxfreq=660 ampscale=0.5 durscale=0.5 initCPs=12 knum=12', (i, o, n, sr) => {
  const N = Math.max(1, i[8].b[0] | 0), A = Float64Array.from({ length: N }, () => 2 * R() - 1), D = Float64Array.from({ length: N }, () => R()); let k = 0, ph = 1, a = 0, b = 0, sp = 0; const v = m => i[m].b[0], P = x => Math.min(Math.max(x, 0.0001), 1);
  return () => { for (let j = 0; j < n; j++) { if (ph >= 1) { ph -= 1; const num_ = Math.min(Math.max(v(9) | 0, 1), N); k = (k + 1) % num_; a = b; A[k] = foldn(A[k] + v(6) * DIST[v(0) | 0 || 0](P(v(2))), -1, 1); b = A[k]; D[k] = foldn(D[k] + v(7) * DIST[v(1) | 0 || 0](P(v(3))), 0, 1); sp = (v(4) + (v(5) - v(4)) * D[k]) / sr * num_; } o[0][j] = a + (b - a) * ph; ph += sp; } };
});
