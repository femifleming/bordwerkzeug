/**
 * What a running Go program leans on: sized numbers, slices, maps, interface
 * values, panics, a cooperative scheduler with a virtual clock, channels and
 * a small race detector. `makeRT` makes a fresh one for every run.
 *
 * How values look in JavaScript:
 *   int…        Number while it is exact, BigInt beyond that; always wrapped
 *   string      a "byte string", one character per UTF-8 byte
 *   struct      an object of a generated class; a pointer to it is the object
 *   *T          for other T: a Box or an FP, both with a `v`
 *   []T         null or Slice { a, o, n, c } sharing the array `a`
 *   map         null or GoMap; interface: null or { t: descriptor, v }
 */
import * as Y from './types.js';
import { runeBytes, toBytes } from './scan.js';

const { T, under } = Y;
const MAX = Number.MAX_SAFE_INTEGER;
const big = (x) => typeof x === 'bigint';
const small = (b) => (b <= 9007199254740991n && b >= -9007199254740991n ? Number(b) : b);
const wrapS = (b) => small(BigInt.asIntN(64, b));
const wrapU = (b) => small(BigInt.asUintN(64, b));

export class Box { constructor(v) { this.v = v; } }
export class FP {
  constructor(o, k) { this.o = o; this.k = k; }
  get v() { return this.o[this.k]; }
  set v(x) { this.o[this.k] = x; }
}
export class Slice { constructor(a, o, n, c) { this.a = a; this.o = o; this.n = n; this.c = c; } }
export class GoMap { constructor(kf) { this.m = new Map(); this.kf = kf; } }
export class Chan { constructor(cap) { this.cap = cap; this.buf = []; this.rq = []; this.sq = []; this.closed = false; this.vc = null; this.rvc = null; } }
/** A panic on its way up. */
export class Panic { constructor(val, line) { this.val = val; this.line = line; this.goexit = false; } }
/** Ends the program: os.Exit, a fatal error, the time limit. */
export class Stop { constructor(msg, code, line, kind) { this.msg = msg; this.code = code; this.line = line; this.kind = kind; } }

// ---- numbers

export const add = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a + b; if (r <= MAX && r >= -MAX) return r; }
  return wrapS(BigInt(a) + BigInt(b));
};
export const sub = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a - b; if (r <= MAX && r >= -MAX) return r; }
  return wrapS(BigInt(a) - BigInt(b));
};
export const mul = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a * b; if (r <= MAX && r >= -MAX) return r + 0; }
  return wrapS(BigInt(a) * BigInt(b));
};
export const addu = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a + b; if (r <= MAX) return r; }
  return wrapU(BigInt(a) + BigInt(b));
};
export const subu = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a - b; if (r >= 0) return r; }
  return wrapU(BigInt(a) - BigInt(b));
};
export const mulu = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') { const r = a * b; if (r <= MAX) return r; }
  return wrapU(BigInt(a) * BigInt(b));
};
const i32 = (a, b) => typeof a === 'number' && typeof b === 'number' && (a | 0) === a && (b | 0) === b;
const W = (u) => (u ? wrapU : wrapS);
export const and = (a, b, u) => (i32(a, b) ? a & b : W(u)(BigInt(a) & BigInt(b)));
export const or = (a, b, u) => (i32(a, b) ? a | b : W(u)(BigInt(a) | BigInt(b)));
export const xor = (a, b, u) => (i32(a, b) ? a ^ b : W(u)(BigInt(a) ^ BigInt(b)));
export const andnot = (a, b, u) => (i32(a, b) ? a & ~b : W(u)(BigInt(a) & ~BigInt(b)));
/** Any whole number brought into a type's range. */
export const wrap = (v, bits, uns) => {
  if (bits === 64) {
    if (typeof v === 'number' && Number.isSafeInteger(v) && (!uns || v >= 0)) return v + 0;
    return uns ? wrapU(BigInt(v)) : wrapS(BigInt(v));
  }
  if (big(v) || !Number.isSafeInteger(v)) v = Number(BigInt.asIntN(32, BigInt(v)));
  else v = v | 0;
  if (bits === 32) return uns ? v >>> 0 : v;
  return uns ? v & (2 ** bits - 1) : (v << (32 - bits)) >> (32 - bits);
};
export const f2i = (v, bits, uns) => (Number.isFinite(v) && Math.abs(v) < 2 ** 64 ? wrap(Number.isSafeInteger(Math.trunc(v)) ? Math.trunc(v) : BigInt(Math.trunc(v)), bits, uns) : bits === 64 && !uns ? -9223372036854775808n : 0);

// ---- strings

export function decode(s, i) {
  const a = s.charCodeAt(i);
  if (a < 0x80) return [a, 1];
  const n = a >= 0xc2 && a < 0xe0 ? 2 : a >= 0xe0 && a < 0xf0 ? 3 : a >= 0xf0 && a < 0xf5 ? 4 : 0;
  if (!n || i + n > s.length) return [0xfffd, 1];
  let r = a & (0xff >> (n + 1));
  for (let k = 1; k < n; k++) { const c = s.charCodeAt(i + k); if ((c & 0xc0) !== 0x80) return [0xfffd, 1]; r = (r << 6) | (c & 63); }
  if ((n === 3 && (r < 0x800 || (r >= 0xd800 && r < 0xe000))) || (n === 4 && (r < 0x10000 || r > 0x10ffff))) return [0xfffd, 1];
  return [r, n];
}
export const runesOf = (s) => { const out = []; for (let i = 0; i < s.length;) { const [r, n] = decode(s, i); out.push(r); i += n; } return out; };
export const mk = (arr) => new Slice(arr, 0, arr.length, arr.length);
export const list = (s) => (s === null ? [] : s.a.slice(s.o, s.o + s.n));
export const s2b = (s) => { const a = new Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return mk(a); };
export const b2s = (s) => { let r = ''; if (s) for (let i = 0; i < s.n; i++) r += String.fromCharCode(s.a[s.o + i]); return r; };
export const s2r = (s) => mk(runesOf(s));
export const r2s = (s) => list(s).map(runeBytes).join('');

const SIZES = [8, 16, 24, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 288, 320, 352, 384, 416, 448, 480, 512, 576, 640, 704, 768, 896, 1024, 1152, 1280, 1408, 1536, 1792, 2048, 2304, 2688, 3072, 3200, 3456, 4096, 4864, 5120, 5376, 6144, 6528, 6784, 6912, 8192, 9472, 9728, 10240, 10880, 12288, 13568, 14336, 16384, 18432, 19072, 20480, 21760, 24576, 27264, 28672, 32768];
/** Bytes a value takes, as on a 64-bit machine. */
export function sizeOf(t) {
  const u = under(t);
  const al = (x) => { const q = under(x); return q.k === 'array' ? al(q.elem) : q.k === 'struct' ? Math.max(1, ...q.fields.map((f) => al(f.type))) : Math.min(8, sizeOf(x)) || 1; };
  switch (u.k) {
    case 'basic': return u.str ? 16 : u.bool ? 1 : u.bits / 8;
    case 'slice': return 24;
    case 'iface': return 16;
    case 'array': return u.len * sizeOf(u.elem);
    case 'struct': { let n = 0; let m = 1; for (const f of u.fields) { const a = al(f.type); m = Math.max(m, a); n = Math.ceil(n / a) * a + sizeOf(f.type); } return Math.ceil(n / m) * m; }
    default: return 8;
  }
}
function grow(old, need, size) {
  let c = old;
  if (need > 2 * old) c = need;
  else if (old < 256) c = 2 * old;
  else while (c < need) c += Math.floor((c + 768) / 4);
  if (!size) return c;
  const b = c * size;
  if (b <= 32768) return Math.floor(SIZES.find((x) => x >= b) / size);
  return Math.floor((Math.ceil(b / 8192) * 8192) / size);
}

let addr = 0xc000012000;
const addrs = new WeakMap();
export const addrOf = (o) => { if (!addrs.has(o)) { addrs.set(o, addr); addr += 16; } return addrs.get(o); };

// ---- one run

export function makeRT({ gen = true, seed = 0, limit = 4000, stdin = '', files = {}, types = new Map(), maxOut = 200000 } = {}) {
  const R = { gen, L: 0, f: 2000, pend: null, out: '', race: null, now: 0, files: { ...files }, stdin: toBytes(stdin), sin: 0, exitCode: 0 };
  const t0 = Date.now();
  let rnd = (seed * 2654435761 + 12345) >>> 0;
  /** A repeatable random number below n. */
  const rand = R.rand = (n) => { rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0; return Math.floor((rnd / 4294967296) * n); };

  R.write = (s) => {
    R.out += s;
    if (R.out.length > maxOut) throw new Stop('stopped: the program printed too much', 1, R.L, 'limit');
  };
  const late = () => { if (Date.now() - t0 > limit) throw new Stop(`stopped: still running after ${Math.round(limit / 1000)} seconds. Is there a loop that never ends?`, 1, R.L, 'limit'); };
  R.tick = () => { R.f = 20000; late(); };

  // ---- panics

  const wrapF = R.wrapF = (f) => (gen ? function* w(...a) { return f(...a); } : f);
  const descs = R.descs = new Map();
  R.d = (id) => { let d = descs.get(id); if (!d) { d = { ty: types.get(id), m: {}, impl: new Map() }; descs.set(id, d); } return d; };
  const rtPkg = { name: 'runtime', path: 'runtime' };
  const strSig = Y.func([], [T.string]);
  const mkErrType = (name) => {
    const ty = Y.named(name, rtPkg); ty.u = Y.struct([]);
    for (const [n, s] of [['Error', strSig], ['RuntimeError', Y.func([], [])]]) ty.methods.set(n, { name: n, ptr: false, pkg: rtPkg, sig: s });
    const d = { ty, m: { Error: wrapF((v) => v.msg), RuntimeError: wrapF(() => undefined) }, impl: new Map() };
    types.set(ty.id, ty); descs.set(ty.id, d);
    return d;
  };
  const RTE = mkErrType('Error');
  const TAE = mkErrType('TypeAssertionError');
  R.basic = (t) => { types.set(t.id, t); return R.d(t.id); };
  R.str = (s) => ({ t: R.basic(T.string), v: s });
  const rte = (msg, line, d = RTE) => { throw new Panic({ t: d, v: { msg } }, line || R.L); };
  R.rte = (msg, line) => rte('runtime error: ' + msg, line);
  R.N = (line) => { throw Object.assign(new Panic({ t: RTE, v: { msg: 'runtime error: invalid memory address or nil pointer dereference' } }, line || R.L), { nil: true }); };
  R.panic = (v, line) => { if (v === null) rte('panic called with nil argument (use GODEBUG=panicnil=1 to disable)', line); throw new Panic(v, line || R.L); };
  R.fatal = (msg, line) => { throw new Stop('fatal error: ' + msg, 2, line, 'fatal'); };
  /** Whatever JavaScript threw, as a Go panic. */
  const pan = R.pan = (e) => {
    if (e instanceof Panic) return e;
    if (e instanceof Stop) throw e;
    if (e instanceof RangeError && /call stack/i.test(e.message)) throw new Stop('runtime: goroutine stack exceeds 1000000000-byte limit\nfatal error: stack overflow', 2, R.L, 'overflow');
    if (e && e.name === 'InternalError') throw new Stop('fatal error: stack overflow', 2, R.L, 'overflow');
    if (e instanceof TypeError && /null|undefined/.test(e.message) && !R.debug) { try { R.N(R.L); } catch (p) { return p; } }
    throw e;
  };
  R.frame = () => ({ d: [], p: null });
  R.recover = (D) => { if (!D || !D.p || D.p.goexit) return null; const v = D.p.val; D.p = null; return v; };
  R.runDefers = gen ? function* rd(D) {
    while (D.d.length) {
      const [th, rec] = D.d.pop();
      try { R.pend = rec ? D : null; const r = th(); if (r && typeof r.next === 'function') yield* r; } catch (e) { D.p = pan(e); }
    }
    if (D.p) throw D.p;
  } : (D) => {
    while (D.d.length) {
      const [th, rec] = D.d.pop();
      try { R.pend = rec ? D : null; th(); } catch (e) { D.p = pan(e); }
    }
    if (D.p) throw D.p;
  };
  R.goexit = () => { throw Object.assign(new Panic(null, R.L), { goexit: true }); };
  /** Call a Go function from JavaScript and wait for its answer. It may not block. */
  R.call = (r) => {
    if (!gen || !r || typeof r.next !== 'function') return r;
    R.sync++;
    try {
      for (;;) {
        const s = r.next();
        if (s.done) return s.value;
        if (!R.pred) throw new Stop('this small Go cannot wait inside a String, Error or less method called by the library', 2, R.L, 'fatal');
        R.pred = false;
      }
    } finally { R.sync--; }
  };
  R.sync = 0; R.pred = false;

  // ---- arithmetic that can fail

  R.div = (a, b, line) => {
    if (b === 0) R.rte('integer divide by zero', line);
    if (typeof a === 'number' && typeof b === 'number') return (a - (a % b)) / b + 0;
    return wrapS(BigInt(a) / BigInt(b));
  };
  R.divu = (a, b, line) => {
    if (b === 0) R.rte('integer divide by zero', line);
    if (typeof a === 'number' && typeof b === 'number') return (a - (a % b)) / b;
    return wrapU(BigInt(a) / BigInt(b));
  };
  R.rem = (a, b, line) => {
    if (b === 0) R.rte('integer divide by zero', line);
    if (typeof a === 'number' && typeof b === 'number') return (a % b) + 0;
    return small(BigInt(a) % BigInt(b));
  };
  R.shl = (a, n, bits, uns, line) => {
    if (n < 0) R.rte('negative shift amount', line);
    if (n >= bits) return 0;
    if (typeof a === 'number' && n < 32) { const r = a * 2 ** Number(n); if (Number.isSafeInteger(r)) return wrap(r, bits, uns); }
    return wrap(BigInt(a) << BigInt(n), bits, uns);
  };
  R.shr = (a, n, line) => {
    if (n < 0) R.rte('negative shift amount', line);
    if (n >= 64) return a < 0 ? -1 : 0;
    if (typeof a === 'number') return Math.floor(a / 2 ** Number(n));
    return small(a >> BigInt(n));
  };

  // ---- slices, arrays, strings

  const oob = (i, n, line) => R.rte(`index out of range [${i}]${i < 0 ? '' : ` with length ${n}`}`, line);
  R.g = (s, i, line) => { if (s === null || !(i >= 0 && i < s.n)) oob(i, s === null ? 0 : s.n, line); return s.a[s.o + i]; };
  R.p = (s, i, v, line) => { if (s === null || !(i >= 0 && i < s.n)) oob(i, s === null ? 0 : s.n, line); s.a[s.o + i] = v; };
  R.ep = (s, i, line) => { R.g(s, i, line); return new FP(s.a, s.o + i); };
  R.x = (a, i, line) => { if (!(i >= 0 && i < a.length)) oob(i, a.length, line); return i; };
  R.sx = (s, i, line) => { if (!(i >= 0 && i < s.length)) oob(i, s.length, line); return s.charCodeAt(i); };
  R.len = (s) => (s === null ? 0 : s.n);
  R.cap = (s) => (s === null ? 0 : s.c);
  R.arr = (n, z) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = z(); return a; };
  R.make = (n, c, z, line) => {
    if (!(n >= 0 && n < 2 ** 47)) R.rte('makeslice: len out of range', line);
    if (!(c >= n && c < 2 ** 47)) R.rte('makeslice: cap out of range', line);
    if (c > 5e7) throw new Stop('runtime: out of memory (this small Go stops at 50 million elements)', 2, line, 'fatal');
    const a = new Array(c); for (let i = 0; i < c; i++) a[i] = z(); // the spare room holds zeros too
    return new Slice(a, 0, n, c);
  };
  const room = (s, k, size, z) => {
    // the place for k more elements: the same array if it has space
    if (s === null) { if (!k) return null; const c = grow(0, k, size); const a = []; for (let i = k; i < c; i++) a[i] = z(); return new Slice(a, 0, k, c); }
    const n = s.n + k;
    if (n <= s.c) return new Slice(s.a, s.o, n, s.c);
    const c = grow(s.c, n, size);
    const a = s.a.slice(s.o, s.o + s.n);
    for (let i = n; i < c; i++) a[i] = z();
    return new Slice(a, 0, n, c);
  };
  R.app = (s, vs, size, z) => { const r = room(s, vs.length, size, z); if (r === null) return null; const at = r.o + r.n - vs.length; for (let i = 0; i < vs.length; i++) r.a[at + i] = vs[i]; return r; };
  R.app1 = (s, v, size, z) => {
    if (s !== null && s.n < s.c) { s.a[s.o + s.n] = v; return new Slice(s.a, s.o, s.n + 1, s.c); }
    const r = room(s, 1, size, z); r.a[r.o + r.n - 1] = v; return r;
  };
  R.apps = (s, t, size, z, cl) => { const vs = list(t); return R.app(s, cl ? vs.map(cl) : vs, size, z); };
  R.copy = (d, s, cl) => { const n = Math.min(R.len(d), R.len(s)); if (!n) return 0; const vs = s.a.slice(s.o, s.o + n); for (let i = 0; i < n; i++) d.a[d.o + i] = cl ? cl(vs[i]) : vs[i]; return n; };
  R.sl = (s, lo, hi, max, line) => {
    const c = s === null ? 0 : s.c;
    if (hi === undefined) hi = s === null ? 0 : s.n;
    if (max !== undefined) {
      if (!(max >= 0 && max <= c)) R.rte(`slice bounds out of range [::${max}] with capacity ${c}`, line);
      if (!(hi >= 0 && hi <= max)) R.rte(`slice bounds out of range [:${hi}:${max}]`, line);
    } else if (!(hi >= 0 && hi <= c)) R.rte(`slice bounds out of range [:${hi}] with capacity ${c}`, line);
    if (!(lo >= 0 && lo <= hi)) R.rte(`slice bounds out of range [${lo}:${hi}]`, line);
    return s === null ? null : new Slice(s.a, s.o + lo, hi - lo, (max === undefined ? c : max) - lo);
  };
  R.sla = (a, lo, hi, max, line) => R.sl(new Slice(a, 0, a.length, a.length), lo, hi, max, line);
  R.ss = (s, lo, hi, line) => {
    if (hi === undefined) hi = s.length;
    if (!(hi >= 0 && hi <= s.length)) R.rte(`slice bounds out of range [:${hi}] with length ${s.length}`, line);
    if (!(lo >= 0 && lo <= hi)) R.rte(`slice bounds out of range [${lo}:${hi}]`, line);
    return s.slice(lo, hi);
  };
  R.ca = (a, cl) => (cl ? a.map(cl) : a.slice());
  R.sa = (d, s, cl) => { for (let i = 0; i < d.length; i++) d[i] = cl ? cl(s[i]) : s[i]; };

  // ---- comparing, map keys

  const eq = R.eq = (t, a, b, line) => {
    const u = under(t);
    switch (u.k) {
      case 'iface': return ie(a, b, line);
      case 'struct': return u.fields.every((f, i) => { const k = f.name === '_' ? null : '_' + f.name; return !k || eq(f.type, a[k], b[k], line, i); });
      case 'array': return a.every((x, i) => eq(u.elem, x, b[i], line));
      case 'ptr': return pe(a, b);
      default: return a === b;
    }
  };
  const pe = R.pe = (a, b) => a === b || (a instanceof FP && b instanceof FP && a.o === b.o && a.k === b.k);
  const ie = R.ie = (a, b, line) => {
    if (a === null || b === null) return a === b;
    if (a.t !== b.t) return false;
    if (!Y.comparable(a.t.ty, true)) rte(`runtime error: comparing uncomparable type ${Y.str(a.t.ty, null, true)}`, line);
    return eq(a.t.ty, a.v, b.v, line);
  };
  const ids = new WeakMap(); let nid = 0;
  const key = R.key = (t, v) => {
    const u = under(t);
    switch (u.k) {
      case 'iface':
        if (v === null) return 'nil';
        if (!Y.comparable(v.t.ty, true)) rte(`runtime error: hash of unhashable type ${Y.str(v.t.ty, null, true)}`, R.L);
        return `${v.t.ty.id}:${key(v.t.ty, v.v)}`;
      case 'struct': return u.fields.map((f) => { const s = String(key(f.type, v['_' + f.name])); return s.length + ':' + s; }).join('');
      case 'array': return v.map((x) => { const s = String(key(u.elem, x)); return s.length + ':' + s; }).join('');
      case 'basic': return v;
      default: if (v === null) return 'nil'; if (!ids.has(v)) ids.set(v, ++nid); return '@' + ids.get(v);
    }
  };
  R.keyf = (t) => { const u = under(t); return u.k === 'basic' || (u.k === 'ptr' && ['struct', 'array'].includes(under(u.elem).k)) || u.k === 'chan' ? null : (v) => key(t, v); };
  R.map = (kf, ents) => { const m = new GoMap(kf); if (ents) for (const [k, v] of ents) R.ms(m, k, v); return m; };
  R.mg = (m, k, z) => { if (m === null) { return z; } const e = m.m.get(m.kf ? m.kf(k) : k); return e === undefined ? z : e[1]; };
  R.mg2 = (m, k, z) => { const e = m === null ? undefined : m.m.get(m.kf ? m.kf(k) : k); return e === undefined ? [z, false] : [e[1], true]; };
  R.ms = (m, k, v, line) => {
    if (m === null) rte('assignment to entry in nil map', line);
    const q = m.kf ? m.kf(k) : k;
    const e = m.m.get(q);
    if (e === undefined) m.m.set(q, [k, v, q]); else e[1] = v;
  };
  R.md = (m, k) => { if (m !== null) m.m.delete(m.kf ? m.kf(k) : k); };
  R.ml = (m) => (m === null ? 0 : m.m.size);
  /** The entries of a map in an order nobody may rely on. */
  R.me = (m) => { if (m === null) return []; const l = [...m.m.values()]; for (let i = l.length - 1; i > 0; i--) { const j = rand(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  R.mh = (m, e) => m.m.get(e[2]) === e;

  // ---- interfaces

  /** Null when the type has every method, else the name of a missing one. */
  const missing = (d, it) => {
    if (d.impl.has(it)) return d.impl.get(it);
    let miss = null;
    for (const [n, m] of Y.typeSet(under(it)).methods) {
      const r = Y.lookup(d.ty, n, m.pkg);
      if (!r || !r.method || r.method.sig !== m.sig || (r.ptrRecv && d.ty.k !== 'ptr' && !r.viaPtr)) { miss = n; break; }
    }
    d.impl.set(it, miss);
    return miss;
  };
  const name = (t) => Y.str(t, null, true);
  R.is = (x, d) => x !== null && (under(d.ty).k === 'iface' ? missing(x.t, d.ty) === null : x.t === d);
  R.as2 = (x, d, z) => (R.is(x, d) ? [under(d.ty).k === 'iface' ? x : x.v, true] : [z, false]);
  R.as = (x, d, from, line) => {
    if (R.is(x, d)) return under(d.ty).k === 'iface' ? x : x.v;
    const to = name(d.ty);
    if (under(d.ty).k === 'iface') rte(x === null ? `interface conversion: interface is nil, not ${to}` : `interface conversion: ${name(x.t.ty)} is not ${to}: missing method ${missing(x.t, d.ty)}`, line, TAE);
    rte(`interface conversion: ${name(from.ty)} is ${x === null ? 'nil' : name(x.t.ty)}, not ${to}`, line, TAE);
  };
  /** Put v where pointer p (to a value of type t) points. */
  R.store = (p, t, v) => { const u = under(t); if (u.k === 'struct') p.$s(v); else if (u.k === 'array') R.sa(p, v, null); else p.v = v; };

  // ---- the race detector: vector clocks

  const join = (a, b) => { if (!b) return a; for (let i = 0; i < b.length; i++) if ((b[i] || 0) > (a[i] || 0)) a[i] = b[i]; return a; };
  R.rel = (o, k = 'vc') => { const g = R.cur; if (!g) return; o[k] = join(o[k] || [], g.vc); g.vc[g.id]++; };
  R.acq = (o, k = 'vc') => { const g = R.cur; if (g && o[k]) join(g.vc, o[k]); };
  let shadow = new WeakMap();
  const seen = (o, k, nm, line, write) => {
    if (R.race || !R.cur || o === null || typeof o !== 'object') return;
    const g = R.cur;
    let s = shadow.get(o); if (!s) shadow.set(o, s = new Map());
    let c = s.get(k); if (!c) s.set(k, c = { w: null, r: new Map() });
    const bad = (e) => e && e.g !== g.id && e.c > (g.vc[e.g] || 0);
    let hit = bad(c.w) ? { ...c.w, kind: 'write' } : null;
    if (write && !hit) for (const e of c.r.values()) if (bad(e)) { hit = { ...e, kind: 'read' }; break; }
    if (hit) { R.race = { name: nm, line, kind: write ? 'write' : 'read', other: hit.line, otherKind: hit.kind }; return; }
    const e = { g: g.id, c: g.vc[g.id], line };
    if (write) { c.w = e; c.r.clear(); } else c.r.set(g.id, e);
  };
  R.rd = (o, k, nm, line) => { seen(o, k, nm, line, false); return o; };
  R.wr = (o, k, nm, line) => { seen(o, k, nm, line, true); return o; };
  R.gr = (s, i, nm, line) => { const v = R.g(s, i, line); seen(s.a, s.o + i, nm, line, false); return v; };
  R.pr = (s, i, v, nm, line) => { R.p(s, i, v, line); seen(s.a, s.o + i, nm, line, true); };

  // ---- goroutines

  const rq = []; const gs = new Set(); let next = null; let streak = 0; let gid = 0;
  const timers = []; let tseq = 0;
  R.cur = null;
  const push = (g) => { if (seed || streak > 20) rq.push(g); else { if (next) rq.push(next); next = g; } };
  const ready = (g, v) => { g.val = v; g.why = null; push(g); };
  R.go = (it, line) => {
    if (it === null) R.fatal('go of nil func value', line);
    const p = R.cur;
    const g = { id: ++gid, it, val: undefined, why: null, line, made: line, vc: p ? p.vc.slice() : [] };
    g.vc[g.id] = 1;
    if (p) p.vc[p.id]++;
    gs.add(g);
    if (gs.size > 20000) throw new Stop('stopped: more than 20000 goroutines at once', 1, line, 'limit');
    push(g);
    return g;
  };
  R.goroutines = () => gs.size;
  R.pre = () => {
    R.f = 2000; late();
    R.now += 20000; // busy work takes a little virtual time
    if (R.sync) { R.pred = true; return; }
    rq.push(R.cur);
  };
  const park = (why, line) => { const g = R.cur; g.why = why; g.line = line || R.L; if (R.sync) throw new Stop('this small Go cannot wait inside a String, Error or less method called by the library', 2, line, 'fatal'); return g; };
  R.timer = (ns, f) => { const t = { at: R.now + Math.max(0, Number(ns)), seq: tseq++, f }; let i = timers.length; while (i > 0 && (timers[i - 1].at > t.at)) i--; timers.splice(i, 0, t); return t; };
  R.untimer = (t) => { const i = timers.indexOf(t); if (i < 0) return false; timers.splice(i, 1); return true; };
  R.sleep = function* sleep(ns) {
    if (ns <= 0) { yield R.pre(); return; }
    const g = park('sleep'); R.timer(ns, () => ready(g)); yield;
  };
  R.gosched = function* gs1() { yield R.pre(); };

  /** Run main (an iterator) to its end. */
  R.exec = (it, line) => {
    const main = R.go(it, line);
    let n = 0;
    for (;;) {
      while (timers.length && timers[0].at <= R.now) timers.shift().f();
      let g;
      if (next && !seed) { g = next; next = null; streak++; } else if (rq.length) { g = seed ? rq.splice(rand(rq.length), 1)[0] : rq.shift(); streak = 0; } else if (timers.length) { R.now = timers[0].at; if ((++n & 255) === 0) late(); continue; } else {
        const l = [...gs].sort((a, b) => a.id - b.id);
        const msg = main.dead ? 'no goroutines (main called runtime.Goexit) - deadlock!' : 'all goroutines are asleep - deadlock!';
        throw Object.assign(new Stop(`fatal error: ${msg}`, 2, l[0] && l[0].line, 'deadlock'), { gs: l.map((x) => ({ id: x.id, why: x.why, line: x.line })) });
      }
      if ((++n & 255) === 0) late();
      R.cur = g;
      const v = g.val; g.val = undefined;
      let r;
      try { r = g.it.next(v); } catch (e) {
        const p = pan(e);
        if (!p.goexit) { p.g = g.id; throw p; }
        g.exited = true; r = { done: true };
      }
      if (r.done) { gs.delete(g); g.dead = true; if (g === main && !g.exited) { R.left = [...gs].filter((x) => x.why).map((x) => ({ why: x.why, line: x.line, made: x.made })); return; } }
    }
  };

  // ---- channels

  R.chan = (n, line) => { if (!(n >= 0 && n < 1e7)) rte('makechan: size out of range', line); return new Chan(Number(n)); };
  // a waiter: { g, v, k (select case), box: { done } shared by a select's cases }
  const pick = (q) => { while (q.length) { const w = q.shift(); if (!w.box.done) { w.box.done = true; return w; } } return null; };
  const live = (q) => { while (q.length && q[0].box.done) q.shift(); return q.length > 0; };
  /** A send that need not wait: true when done. */
  const trySend = (c, v, line) => {
    if (c.closed) rte('send on closed channel', line);
    const w = pick(c.rq);
    if (w) { const g = R.cur; const vc = g.vc.slice(); g.vc[g.id]++; join(g.vc, w.g.vc); join(w.g.vc, vc); w.g.vc[w.g.id]++; ready(w.g, [w.k, v, true]); return true; }
    if (c.buf.length < c.cap) { const g = R.cur; if (c.rvc) join(g.vc, c.rvc); c.buf.push([v, g.vc.slice()]); g.vc[g.id]++; return true; }
    return false;
  };
  const tryRecv = (c) => {
    const g = R.cur;
    if (c.buf.length) {
      const [v, vc] = c.buf.shift();
      join(g.vc, vc); R.rel(c, 'rvc');
      const w = pick(c.sq);
      if (w) { join(w.g.vc, c.rvc); c.buf.push([w.v, w.g.vc.slice()]); w.g.vc[w.g.id]++; ready(w.g, [w.k]); }
      return [v, true];
    }
    const w = pick(c.sq);
    if (w) { const vc = g.vc.slice(); g.vc[g.id]++; join(g.vc, w.g.vc); join(w.g.vc, vc); w.g.vc[w.g.id]++; ready(w.g, [w.k]); return [w.v, true]; }
    if (c.closed) { R.acq(c); return [undefined, false]; }
    return null;
  };
  R.send = function* send(c, v, line) {
    if (c === null) { park('chan send (nil chan)', line); yield; }
    if (trySend(c, v, line)) return;
    const g = park('chan send', line);
    c.sq.push({ g, v, k: 0, box: { done: false } });
    const r = yield;
    if (r === CLOSED) rte('send on closed channel', line);
  };
  R.recv2 = function* recv(c, z, line) {
    if (c === null) { park('chan receive (nil chan)', line); yield; }
    let r = tryRecv(c);
    if (!r) { const g = park('chan receive', line); c.rq.push({ g, k: 0, box: { done: false } }); r = yield; r = [r[1], r[2]]; }
    return r[1] ? r : [z, false];
  };
  R.recv = function* recv1(c, z, line) { return (yield* R.recv2(c, z, line))[0]; };
  const CLOSED = {};
  R.close = (c, line) => {
    if (c === null) rte('close of nil channel', line);
    if (c.closed) rte('close of closed channel', line);
    c.closed = true; R.rel(c);
    for (let w = pick(c.rq); w; w = pick(c.rq)) { join(w.g.vc, c.vc); ready(w.g, [w.k, undefined, false]); }
    for (let w = pick(c.sq); w; w = pick(c.sq)) ready(w.g, CLOSED);
  };
  /** cases: [channel, sending?, value | zero]. Answers [index, value, ok]. */
  R.select = function* select(cases, def, line) {
    const ok = [];
    cases.forEach(([c, s], i) => { if (c !== null && (s ? c.closed || live(c.rq) || c.buf.length < c.cap : c.buf.length || live(c.sq) || c.closed)) ok.push(i); });
    const done = (i, v, k) => [i, cases[i][1] || k ? v : cases[i][2], k];
    if (ok.length) {
      const i = ok[ok.length > 1 ? rand(ok.length) : 0];
      if (cases[i][1]) { trySend(cases[i][0], cases[i][2], line); return [i]; }
      const r = tryRecv(cases[i][0]); return done(i, r[0], r[1]);
    }
    if (def) { R.f -= 100; if (R.f < 0) yield R.pre(); return [-1]; }
    const g = park(cases.length ? 'select' : 'select (no cases)', line);
    const box = { done: false };
    cases.forEach(([c, s, v], i) => { if (c !== null) (s ? c.sq : c.rq).push({ g, v, k: i, box }); });
    const r = yield;
    if (r === CLOSED) rte('send on closed channel', line);
    return r.length === 1 ? r : done(r[0], r[1], r[2]);
  };
  /** Wait in a queue kept on an object (a mutex, a wait group). */
  R.wait = function* wait(q, why) { const g = park(why); q.push(g); yield; };
  R.ready = ready;
  R.clen = (c) => (c === null ? 0 : c.buf.length);
  R.ccap = (c) => (c === null ? 0 : c.cap);
  return R;
}
