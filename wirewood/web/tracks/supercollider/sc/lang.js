// The language: values, classes, evaluation and the messages of the ordinary objects.
// Integer = JS number, Float = F, String = JS string, Symbol = Sym, Array = JS array, nil = null.
// Everything that can call back into the learner's code is a generator, so .wait and .yield work inside any loop.
import { parse, parseClasses, ScError } from './parse.js';
export { ScError };

export class F { constructor(v) { this.v = v; } }
export class Sym { constructor(n) { this.n = n; } }
const syms = new Map();
export const sym = n => { let s = syms.get(n); if (!s) syms.set(n, s = new Sym(n)); return s; };
export class Chr { constructor(c) { this.c = c; } }
export class Fn { constructor(ast, scope) { this.ast = ast; this.scope = scope; } }
export class FnOp { constructor(o, a, b) { this.o = o; this.a = a; this.b = b; } }
export class Cls { constructor(n) { this.n = n; } }
export class Ref { constructor(v) { this.value = v; } }
export class Obj { constructor(cn) { this.cn = cn; this.iv = Object.create(null); } }
export class Assoc { constructor(k, v) { this.key = k; this.value = v; } }
/** Event, Dictionary and the environment: keys are symbols (or anything), kept in order */
export class Ev {
  constructor(cn = 'Event') { this.cn = cn; this.m = new Map(); this.up = null; }
  static k(k) { return k instanceof F ? k.v : k; }
  get(k) { k = Ev.k(k); return this.m.has(k) ? this.m.get(k) : this.up ? this.up.get(k) : null; }
  put(k, v) { k = Ev.k(k); if (v === null) this.m.delete(k); else this.m.set(k, v); return this; }
  copy() { const e = new Ev(this.cn); e.up = this.up; for (const [k, v] of this.m) e.m.set(k, v); return e; }
}
export class List { constructor(a = []) { this.a = a; } }
class Return { constructor(home, v) { this.home = home; this.v = v; } }

/** the running session: run.js fills it in */
export let S = null;
export const setSession = s => { S = s; };

// ---- classes ----------------------------------------------------------------------------------------------------------
export let C = new Map();
export function cls(name, sup = 'Object') { if (!C.has(name)) C.set(name, { name, sup: name === 'Object' ? null : sup, inst: new Map(), meta: new Map(), ivars: [], cv: Object.create(null) }); return C.get(name); }
const GF = (function* () {}).constructor;
const method = (names, fn) => ({ names: names ? names.split(' ') : [], fn, gen: fn instanceof GF });
/** def('Number', 'linlin', 'inMin inMax', (r, a, b) => …)  — several names of one message: 'a b c'.  First argument is the receiver. */
export function def(cn, sels, names, fn) { const c = cls(cn), m = method(names, fn); for (const s of sels.split(' ')) c.inst.set(s, m); }
export function cdef(cn, sels, names, fn) { const c = cls(cn), m = method(names, fn); for (const s of sels.split(' ')) c.meta.set(s, m); }
/** a run may add classes and methods of its own: work on a copy */
export function forkClasses() { const old = C, n = new Map(); for (const [k, c] of old) n.set(k, { ...c, inst: new Map(c.inst), meta: new Map(c.meta), cv: Object.assign(Object.create(null), c.cv) }); C = n; return () => { C = old; }; }

export function classOf(v) {
  if (v === null || v === undefined) return 'Nil';
  switch (typeof v) { case 'number': return 'Integer'; case 'string': return 'String'; case 'boolean': return v ? 'True' : 'False'; }
  if (Array.isArray(v)) return 'Array';
  if (v instanceof F) return 'Float';
  if (v instanceof Sym) return 'Symbol';
  if (v instanceof Fn || v instanceof FnOp) return 'Function';
  if (v instanceof Cls) return 'Class';
  if (v instanceof Chr) return 'Char';
  if (v instanceof Ref) return 'Ref';
  if (v instanceof Assoc) return 'Association';
  if (v instanceof List) return 'List';
  return v.cn;
}
export const find = (cn, sel) => { for (let c = C.get(cn); c; c = C.get(c.sup)) { const m = c.inst.get(sel); if (m) return m; } return null; };
export const findMeta = (cn, sel) => { for (let c = C.get(cn); c; c = C.get(c.sup)) { const m = c.meta.get(sel); if (m) return m; } return null; };
export const isa = (v, cn) => { for (let c = C.get(classOf(v)); c; c = C.get(c.sup)) if (c.name === cn) return true; return false; };

// ---- numbers ----------------------------------------------------------------------------------------------------------
export const fl = v => new F(v);
export const isNum = v => typeof v === 'number' || v instanceof F;
/** the plain JS number inside a value */
export const num = (v, what) => typeof v === 'number' ? v : v instanceof F ? v.v : v === true ? 1 : v === false ? 0 : err(`${what || 'a number'} was expected here, and ${show(v)} came`, v === null ? 'nil is what you get from a name that was never set.' : undefined);
export const like = (a, v) => typeof a === 'number' ? Math.trunc(v) : fl(v);
export function err(m, hint) { throw new ScError(m, S && S.line, hint); }
export function fmtFloat(v) {
  if (v === Infinity) return 'inf'; if (v === -Infinity) return '-inf'; if (v !== v) return 'nan';
  if (Number.isInteger(v) && Math.abs(v) < 1e14) return (Object.is(v, -0) ? '-0' : String(v)) + '.0';
  let s = v.toPrecision(14);
  if (/e/.test(s)) { let [m, e] = s.split('e'); if (/\./.test(m)) m = m.replace(/\.?0+$/, ''); return m + 'e' + e.replace(/([+-])(\d)$/, '$10$2'); }
  if (Math.abs(v) < 1e-4) { let [m, e] = v.toExponential(13).split('e'); return m.replace(/\.?0+$/, '') + 'e' + e.replace(/([+-])(\d)$/, '$10$2'); }
  if (/\./.test(s)) s = s.replace(/0+$/, '').replace(/\.$/, '.0');
  return /\./.test(s) ? s : s + '.0';
}
export function show(v, depth = 0) {
  switch (classOf(v)) {
    case 'Nil': return 'nil'; case 'Integer': return String(v); case 'Float': return fmtFloat(v.v); case 'String': return v;
    case 'True': return 'true'; case 'False': return 'false'; case 'Symbol': return v.n; case 'Function': return 'a Function'; case 'Char': return v.c;
    case 'Class': return v.n; case 'Ref': return '`(' + show(v.value, depth + 1) + ')';
    case 'Association': return `(${show(v.key)} -> ${show(v.value)})`;
    case 'Array': return v.length ? `[ ${v.map(x => show(x, depth + 1)).join(', ')} ]` : '[  ]';
    case 'List': return v.a.length ? `List[ ${v.a.map(x => show(x, depth + 1)).join(', ')} ]` : 'List[  ]';
  }
  if (v instanceof Ev) { const b = [...v.m].map(([k, x]) => `${k instanceof Sym ? `'${k.n}'` : show(k)}: ${show(x, depth + 1)}`).join(', '); return b ? `( ${b} )` : '(  )'; }
  if (v.show) return v.show();
  const n = classOf(v); return (/^[AEIOU]/.test(n) ? 'an ' : 'a ') + n;
}
const LONG = 510;
const brief = v => { const s = show(v); return typeof v !== 'string' && s.length > LONG ? s.slice(0, LONG) + '...etc...' : s; };

export const OPS = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b,
  '%': (a, b) => b === 0 ? 0 : a - b * Math.floor(a / b), '**': (a, b) => a < 0 && !Number.isInteger(b) ? -Math.pow(-a, b) : Math.pow(a, b),
  div: (a, b) => b === 0 ? a : Math.floor(a / b), min: Math.min, max: Math.max,
  '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b,
  round: (a, b) => b === 0 ? a : Math.floor(a / b + 0.5) * b, trunc: (a, b) => b === 0 ? a : Math.floor(a / b) * b,
  '&': (a, b) => a & b, '|': (a, b) => a | b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b, bitXor: (a, b) => a ^ b,
  hypot: Math.hypot, atan2: Math.atan2, absdif: (a, b) => Math.abs(a - b), difsqr: (a, b) => a * a - b * b,
  clip2: (a, b) => Math.min(Math.max(a, -b), b), fold2: (a, b) => foldn(a, -b, b), wrap2: (a, b) => wrapn(a, -b, b), excess: (a, b) => a - Math.min(Math.max(a, -b), b),
  gcd: (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; }, lcm: (a, b) => a && b ? Math.abs(a * b) / OPS.gcd(a, b) : 0,
  thresh: (a, b) => a < b ? 0 : a, ring1: (a, b) => a * b + a,
};
Object.assign(OPS, { mod: OPS['%'], pow: OPS['**'] });
export const foldn = (x, lo, hi) => { const r = hi - lo; if (r <= 0) return lo; let y = (x - lo) % (2 * r); if (y < 0) y += 2 * r; return lo + (y > r ? 2 * r - y : y); };
export const wrapn = (x, lo, hi) => { const r = hi - lo; return r <= 0 ? lo : x - r * Math.floor((x - lo) / r); };
const FLOATY = new Set(['/', '**', 'pow', 'hypot', 'atan2']), CMP = new Set(['<', '>', '<=', '>=']);
export const UN = {
  neg: x => -x, abs: Math.abs, sign: Math.sign, squared: x => x * x, cubed: x => x * x * x, floor: Math.floor, ceil: Math.ceil,
  sqrt: x => x < 0 ? -Math.sqrt(-x) : Math.sqrt(x), exp: Math.exp, reciprocal: x => 1 / x, frac: x => x - Math.floor(x), log: Math.log, log2: Math.log2, log10: Math.log10,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, tanh: Math.tanh, sinh: Math.sinh, cosh: Math.cosh,
  midicps: x => 440 * 2 ** ((x - 69) / 12), cpsmidi: x => 69 + 12 * Math.log2(x / 440), midiratio: x => 2 ** (x / 12), ratiomidi: x => 12 * Math.log2(x),
  dbamp: x => 10 ** (x / 20), ampdb: x => 20 * Math.log10(x), octcps: x => 440 * 2 ** (x - 4.75), cpsoct: x => Math.log2(x / 440) + 4.75,
  distort: x => x / (1 + Math.abs(x)), softclip: x => Math.abs(x) <= 0.5 ? x : (Math.abs(x) - 0.25) / x,
};
const INTY = new Set(['neg', 'abs', 'sign', 'squared', 'cubed', 'floor', 'ceil']);
export const unary = (o, a) => {
  if (Array.isArray(a)) return a.map(x => unary(o, x));
  if (typeof a === 'number' && INTY.has(o)) return UN[o](a);
  if (isNum(a)) return fl(UN[o](num(a)));
  if (S.hooks.un) { const r = S.hooks.un(o, a); if (r !== undefined) return r; }
  if (a instanceof Fn) return new FnOp(o, a, null);
  return dnu(a, o);
};
export const isOp = o => o in OPS || ['==', '!=', '===', '!==', '++', '+++', '->', '!', '@', '&&', '||', '??', '!?', '<>', '=='].includes(o);
export function equal(a, b) {
  if (a === b) return true; if (isNum(a) && isNum(b)) return num(a) === num(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (a instanceof List && b instanceof List) return equal(a.a, b.a);
  if (a instanceof Ev && b instanceof Ev) return a.m.size === b.m.size && [...a.m].every(([k, v]) => equal(v, b.get(k)));
  if (a instanceof Chr && b instanceof Chr) return a.c === b.c;
  if (a instanceof Assoc && b instanceof Assoc) return equal(a.key, b.key);
  return false;
}
/** a op b for everything that does not call back into the learner's code */
export function bin(o, a, b) {
  if (typeof a === 'number' && typeof b === 'number') { if (CMP.has(o)) return OPS[o](a, b); if (FLOATY.has(o)) return fl(OPS[o](a, b)); if (OPS[o]) { const r = OPS[o](a, b); return Number.isInteger(r) ? r | 0 : fl(r); } }
  else if (isNum(a) && isNum(b)) { if (CMP.has(o)) return OPS[o](num(a), num(b)); if (OPS[o]) return fl(OPS[o](num(a), num(b))); }
  const h = S.hooks.bin && S.hooks.bin(o, a, b); if (h !== undefined && h !== null && h !== false) return h;
  switch (o) {
    case '==': return equal(a, b); case '!=': return !equal(a, b); case '===': return a === b || (isNum(a) && equal(a, b) && classOf(a) === classOf(b)); case '!==': return a !== b;
    case '->': return new Assoc(a, b);
    case '++': if (typeof a === 'string') return a + (typeof b === 'string' ? b : show(b)); if (Array.isArray(a)) return b === null ? a : a.concat(b instanceof List ? b.a : Array.isArray(b) ? b : [b]); if (a instanceof List) return new List(a.a.concat(b instanceof List ? b.a : b)); if (a instanceof Sym) return a.n + show(b); if (a instanceof Ev) { const e = a.copy(); for (const [k, v] of b.m) e.m.set(k, v); return e; } break;
    case '@': return at(a, b);
    case '&&': if (typeof a === 'boolean') return a && b; break;
    case '||': if (typeof a === 'boolean') return a || b; break;
  }
  if (a instanceof List) return new List([].concat(bin(o, a.a, b instanceof List ? b.a : b)));
  if (b instanceof List) return new List([].concat(bin(o, a, b.a)));
  if (OPS[o]) {
    const A = Array.isArray(a), B = Array.isArray(b);
    if (A && B) { if (!a.length || !b.length) return []; const n = Math.max(a.length, b.length); return Array.from({ length: n }, (_, i) => bin(o, a[i % a.length], b[i % b.length])); }
    if (A) return a.map(x => bin(o, x, b));
    if (B && (isNum(a))) return b.map(x => bin(o, a, x));
    if (typeof a === 'string' && typeof b === 'string' && CMP.has(o)) return OPS[o](a, b);
    if (a instanceof Sym && b instanceof Sym && CMP.has(o)) return OPS[o](a.n, b.n);
    if (a instanceof Chr && b instanceof Chr && CMP.has(o)) return OPS[o](a.c, b.c);
    if (a instanceof Fn || a instanceof FnOp || ((b instanceof Fn || b instanceof FnOp) && isNum(a))) return new FnOp(o, a, b);
    if (isNum(a)) err(`binary operator '${o}' failed.\nRECEIVER:\n   ${show(a)}\nARGS:\n   ${show(b)}`, b === null ? `The value on the right of ${o} is nil: a name that was never set, or a place that does not exist.` : `${classOf(b)} is not something a number can be combined with.`);
  }
  return dnu(a, o, [b]);
}
export function dnu(r, sel, args = []) {
  const near = sel.length > 2 && nearest(sel, r);
  err(`Message '${sel}' not understood.\nRECEIVER:\n   ${r === null ? 'nil' : `${classOf(r)} ${brief(r)}`}`,
    r === null ? `The thing on the left of .${sel} is nil. A name that was never set is nil, and so is the answer of a lookup that found nothing.` : near ? `Did you mean ${near}?` : undefined);
}
function nearest(sel, r) {
  const all = new Set(); const meta = r instanceof Cls;
  for (let c = C.get(meta ? r.n : classOf(r)); c; c = C.get(c.sup)) for (const k of (meta ? c.meta : c.inst).keys()) all.add(k);
  return nearName(sel, all);
}
export function nearName(s, all) {
  let best = null, bd = 3;
  for (const k of all) { if (Math.abs(k.length - s.length) > 2) continue; const d = dist(k.toLowerCase(), s.toLowerCase()); if (d < bd && d < s.length / 2) { bd = d; best = k; } }
  return best;
}
function dist(a, b) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; }

export function at(a, i) {
  if (a instanceof List) a = a.a;
  if (Array.isArray(i) && !(a instanceof Ev)) return i.map(x => at(a, x));
  if (Array.isArray(a)) { const k = Math.floor(num(i, 'an index')); return k < 0 || k >= a.length ? null : a[k]; }
  if (typeof a === 'string') { const k = Math.floor(num(i)); return k < 0 || k >= a.length ? null : new Chr(a[k]); }
  if (a instanceof Ev) return a.get(i);
  return dnu(a, 'at');
}

// ---- evaluation -------------------------------------------------------------------------------------------------------
const scope = (up, self = up && up.self, home = up && up.home, owner = up && up.owner) => ({ v: Object.create(null), up, self, home, owner });
export const topScope = () => scope(null);
function where(sc, n) { for (let s = sc; s; s = s.up) if (n in s.v) return s.v; return null; }
function holder(sc, n) {
  const w = where(sc, n); if (w) return w;
  if (sc.owner) { if (sc.self instanceof Obj && n in sc.self.iv) return sc.self.iv; for (let c = C.get(sc.owner); c; c = C.get(c.sup)) if (n in c.cv) return c.cv; }
  if (/^[a-z]$/.test(n) && !sc.owner) return S.ivars;
  return null;
}
const BUDGET = 6e6;
export function* ev(n, sc) {
  if (++S.steps > BUDGET) err('this never comes to an end: a loop runs on without waiting', 'The real SuperCollider would hang here and need its interpreter restarted. An endless loop needs a .wait inside it, and has to live in a Routine.');
  switch (n.t) {
    case 'lit': return n.v; case 'flt': return fl(n.v); case 'str': return n.v; case 'sym': return sym(n.v); case 'chr': return new Chr(n.v);
    case 'par': return yield* ev(n.e, sc);
    case 'fn': return new Fn(n, sc);
    case 'var': {
      const k = n.n;
      const w = where(sc, k); if (w) return w[k];
      switch (k) { case 'nil': return null; case 'true': return true; case 'false': return false; case 'pi': return fl(Math.PI); case 'inf': return fl(Infinity); case 'this': return sc.self !== undefined && sc.self !== null ? sc.self : S.thisProcess; case 'super': return sc.self; case 'thisThread': return S.thread; case 'thisProcess': return S.thisProcess; case 'currentEnvironment': case 'topEnvironment': return S.env; case 'thisFunction': return sc.fn || null; }
      const h = holder(sc, k); if (h) return h[k] === undefined ? null : h[k];
      S.line = n.l; return err(`Variable '${k}' not defined.`, `Declare it with var ${k}; at the top of the block, or write ~${k} to keep it between blocks.${/^[A-Z]/.test(k) ? '' : ''}`);
    }
    case 'cls': if (!C.has(n.n)) { S.line = n.l; err(`Class not defined.\n  ${n.n}`, `${(x => x ? `Did you mean ${x}? ` : '')(nearName(n.n, C.keys()))}Names with a capital letter are classes, and this small SuperCollider knows only the ones the lessons use.`); } return new Cls(n.n);
    case 'env': return S.env.get(sym(n.n));
    case 'eset': { const v = yield* ev(n.e, sc); S.env.put(sym(n.n), v); return v; }
    case 'set': { const v = yield* ev(n.e, sc), h = holder(sc, n.n); if (!h) { S.line = n.l; err(`Variable '${n.n}' not defined.`, `Declare it with var ${n.n}; at the top of the block, or write ~${n.n} = … to keep it between blocks.`); } h[n.n] = v; return v; }
    case 'multi': { const v = yield* ev(n.e, sc), a = v instanceof List ? v.a : Array.isArray(v) ? v : [v]; n.names.forEach(([k, e], i) => { const x = a[i] === undefined ? null : a[i]; if (e) S.env.put(sym(k), x); else (holder(sc, k) || err(`Variable '${k}' not defined.`))[k] = x; }); if (n.rest) (holder(sc, n.rest) || err(`Variable '${n.rest}' not defined.`))[n.rest] = a.slice(n.names.length); return v; }
    case 'vars': for (const [k, d] of n.list) sc.v[k] = d ? yield* ev(d, sc) : null; return null;
    case 'seq': { const s = scope(sc); let v = null; for (const b of n.body) v = yield* ev(b, s); return v; }
    case 'arr': { const out = []; for (const e of n.els) { if (e.t === 'splat') out.push(...arr(yield* ev(e.e, sc))); else out.push(yield* ev(e, sc)); } return out; }
    case 'event': { const e = new Ev(); for (const [k, x] of n.els) e.put(sym(k), yield* ev(x, sc)); return e; }
    case 'series': { const a = yield* ev(n.a, sc), b = yield* ev(n.b, sc), nx = n.n ? yield* ev(n.n, sc) : null; return series(a, nx, b); }
    case 'ref': return new Ref(yield* ev(n.e, sc));
    case 'ret': { const v = yield* ev(n.e, sc); throw new Return(sc.home || S.top, v); }
    case 'bin': {
      const a = yield* ev(n.a, sc), b = yield* ev(n.b, sc); S.line = n.l;
      if (a instanceof Obj || (a !== null && typeof a === 'object' && !Array.isArray(a) && !(a instanceof F) && C.get(classOf(a))?.inst.has(n.o))) return yield* send(a, n.o, [b], [], n.l);
      if (n.adv) return adverb(n.o, a, b, n.adv);
      if (n.o === '!') return yield* dup(a, b);
      if (n.o === '??') return a === null ? yield* call(b, []) : a;
      if (n.o === '!?') return a === null ? null : yield* call(b, [a]);
      if ((n.o === 'and' || n.o === '&&') && typeof a === 'boolean') return a && (yield* call(b, []));
      if ((n.o === 'or' || n.o === '||') && typeof a === 'boolean') return a || (yield* call(b, []));
      if (OPS[n.o] || isOp(n.o)) return bin(n.o, a, b);
      return yield* send(a, n.o, [b], [], n.l);
    }
    case 'idx': case 'send': {
      const isSuper = n.r.t === 'var' && n.r.n === 'super', r = yield* ev(n.r, sc);
      const a = []; let kw = null;
      for (const x of n.a) { if (x.t === 'splat') a.push(...arr(yield* ev(x.e, sc))); else a.push(yield* ev(x, sc)); }
      if (n.kw.length) { kw = []; for (const [k, x] of n.kw) kw.push([k, yield* ev(x, sc)]); }
      return yield* send(r, n.m, a, kw, n.l, isSuper ? sc.owner : null);
    }
    case 'hole': S.line = n.l; return err('_ stands for a missing argument, and here nothing takes it');
  }
  return err(`the small SuperCollider cannot run ${n.t}`);
}
const arr = v => v instanceof List ? v.a : Array.isArray(v) ? v : [v];
export { arr };
export function series(a, nx, b) {
  const x = num(a), st = nx === null ? Math.sign(num(b) - x) || 1 : num(nx) - x, e = num(b), isF = a instanceof F || nx instanceof F, out = [];
  if (!isFinite(e)) err('this list has no end: (1..) needs a last number here');
  if (st === 0) return [a];
  const n = Math.floor((e - x) / st + 1e-9); if (n > 1e6) err('that is a very long list'); for (let i = 0; i <= n; i++) out.push(isF ? fl(x + i * st) : x + i * st); return out;
}
function adverb(o, a, b, adv) {
  if (adv === 'x') return arr(a).flatMap(x => arr(b).map(y => bin(o, x, y)));
  if (adv === 't') return arr(a).map(x => bin(o, x, b));
  if (adv === 'f') { const n = Math.max(a.length, b.length); return Array.from({ length: n }, (_, i) => bin(o, a[foldn(i, 0, a.length - 1)], b[foldn(i, 0, b.length - 1)])); }
  if (adv === 's') { const n = Math.min(a.length, b.length); return Array.from({ length: n }, (_, i) => bin(o, a[i], b[i])); }
  return err(`the adverb .${adv} is not known here`);
}
function* dup(a, n) {
  if (Array.isArray(n)) { const out = []; for (let i = 0; i < num(n[0]); i++) out.push(n.length > 1 ? yield* dup(a, n.slice(1)) : yield* call(a, [i])); return out; }
  const out = [], k = num(n, 'how many'); for (let i = 0; i < k; i++) out.push(a instanceof Fn ? yield* call(a, [i]) : a instanceof Ev ? a.copy() : Array.isArray(a) ? a.slice() : a); return out;
}
/** run a function (anything else answers itself) */
export function* call(f, args = [], kw = null) {
  if (f instanceof Fn) return yield* invoke(f.ast, f.scope, args, kw, f);
  if (f instanceof FnOp) { const a = yield* call(f.a, args, kw); return f.b === null ? unary(f.o, a) : bin(f.o, a, yield* call(f.b, args, kw)); }
  if (f !== null && typeof f === 'object' && f.callv) return yield* f.callv(args);
  if (f instanceof Obj && find(f.cn, 'value')) return yield* send(f, 'value', args, kw);
  return f;
}
function* invoke(ast, up, args, kw, fn, self, owner) {
  if (++S.deep > 400) { S.deep = 0; err('this function calls itself without end', 'A function that calls itself needs a case where it stops.'); }
  const sc = scope(up); if (self !== undefined) { sc.self = self; sc.owner = owner; sc.home = sc; } if (fn) sc.fn = fn;
  const P = ast.params;
  for (let i = 0; i < P.length; i++) { const [n, d] = P[i]; let v = args[i]; if (v === undefined) v = null; if (kw) { const k = kw.find(k => k[0] === n); if (k) v = k[1]; } if (v === null && d) v = yield* ev(d, sc); sc.v[n] = v; }
  if (ast.rest) sc.v[ast.rest] = args.slice(P.length);
  if (kw) for (const [k] of kw) if (!P.some(p => p[0] === k)) S.post(`WARNING: keyword arg '${k}' not found in call to function.`);
  let v = self !== undefined ? self : null;
  try { for (const b of ast.body) v = yield* ev(b, sc); }
  catch (e) { if (e instanceof Return && e.home === sc && self !== undefined) return e.v; throw e; }
  finally { S.deep--; }
  return self !== undefined ? self : v;
}
/** run something that may not wait: patterns, sort functions, SynthDefs */
export function now(g) {
  if (!g || !g.next) return g; const r = g.next();
  if (!r.done) err('yield was called outside of a Routine', '.wait and .yield only work inside a Routine, a Task or { … }.fork: something has to be able to pause.');
  return r.value;
}
export function* send(r, sel, a = [], kw = null, l = S.line, superOf = null) {
  S.line = l;
  const meta = r instanceof Cls, start = superOf ? C.get(superOf).sup : meta ? r.n : classOf(r);
  let m = meta ? findMeta(start, sel) : find(start, sel);
  if (!m && meta) m = find('Class', sel);
  if (!m) {
    if (r instanceof Obj && find(r.cn, 'doesNotUnderstand')) return yield* send(r, 'doesNotUnderstand', [sym(sel), ...a], kw, l);
    if (r instanceof Ev && r.cn !== 'Dictionary') { if (sel.endsWith('_')) { r.put(sym(sel.slice(0, -1)), a[0] ?? null); return r; } const f = r.get(sym(sel)); return f instanceof Fn ? yield* call(f, [r, ...a], kw) : f; }
    if (r instanceof Fn && (OPS[sel] || UN[sel])) return OPS[sel] ? new FnOp(sel, r, a[0]) : new FnOp(sel, r, null);
    if (OPS[sel] && a.length) return bin(sel, r, a[0]);
    if (UN[sel] && !a.length) return unary(sel, r);
    return dnu(r, sel);
  }
  if (m.f) return yield* invoke(m.f, null, a, kw, null, r, m.owner);
  if (kw && kw.length) {
    a = a.slice();
    for (const [k, v] of kw) { const i = m.names.indexOf(k); if (i < 0) { if (m.open) (a.kw ||= []).push([k, v]); else S.post(`WARNING: keyword arg '${k}' not found in call to ${meta ? r.n + '.' : ''}${sel}.`); continue; } while (a.length < i) a.push(undefined); a[i] = v; }
  }
  const o = m.gen ? yield* m.fn(r, ...a) : m.fn(r, ...a);
  S.line = l; return o === undefined ? r : o;
}
/** class files: Name : Super { … } and + Name { … } */
export function addClasses(src) {
  const list = parseClasses(src);
  for (const c of list) { if (c.ext) { if (!C.has(c.name)) { S.line = c.l; err(`Class extension for nonexistent class '${c.name}'`); } } else { if (C.has(c.name)) { S.line = c.l; err(`duplicate Class found: '${c.name}'`, 'A class with this name exists already. To add messages to it, write + ' + c.name + ' { … }.'); } cls(c.name, c.sup); } }
  for (const c of list) {
    const k = C.get(c.name); if (!C.has(k.sup) && k.sup) { S.line = c.l; err(`Parent class '${k.sup}' of class '${k.name}' could not be found`); }
    k.ivars = k.ivars.concat(c.vars);
    for (const v of c.vars) { if (v.get) k.inst.set(v.n, { names: [], fn: r => r.iv[v.n] }); if (v.set) k.inst.set(v.n + '_', { names: ['value'], fn: (r, x) => { r.iv[v.n] = x; } }); }
    for (const v of c.cvars) { k.cv[v.n] = v.d ? now(ev(v.d, topScope())) : null; if (v.get) k.meta.set(v.n, { names: [], fn: () => k.cv[v.n] }); if (v.set) k.meta.set(v.n + '_', { names: ['value'], fn: (r, x) => { k.cv[v.n] = x; } }); }
    for (const m of c.methods) (m.st ? k.meta : k.inst).set(m.n, { f: m.f, owner: c.name, names: m.f.params.map(p => p[0]) });
  }
  for (const c of list) if (C.get(c.name).meta.has('initClass')) now(send(new Cls(c.name), 'initClass'));
}
const allVars = cn => { const out = []; for (let c = C.get(cn); c; c = C.get(c.sup)) out.unshift(...c.ivars); return out; };

// ---- Object, Class, Boolean, Nil, Function --------------------------------------------------------------------------------
cls('Object'); cls('Class'); cls('Nil'); cls('Boolean'); cls('True', 'Boolean'); cls('False', 'Boolean');
cls('Magnitude'); cls('Number', 'Magnitude'); cls('SimpleNumber', 'Number'); cls('Integer', 'SimpleNumber'); cls('Float', 'SimpleNumber'); cls('Char', 'Magnitude');
cls('Collection'); cls('SequenceableCollection', 'Collection'); cls('ArrayedCollection', 'SequenceableCollection'); cls('Array', 'ArrayedCollection'); cls('List', 'SequenceableCollection'); cls('String', 'ArrayedCollection');
cls('Dictionary', 'Collection'); cls('IdentityDictionary', 'Dictionary'); cls('Environment', 'IdentityDictionary'); cls('Event', 'Environment');
cls('Symbol'); cls('AbstractFunction'); cls('Function', 'AbstractFunction'); cls('Ref', 'AbstractFunction'); cls('Association', 'Magnitude'); cls('Process'); cls('Main', 'Process');
cdef('Object', 'new', '', r => { const c = C.get(r.n); if (!c.ivars && !c.inst) return err(''); const o = new Obj(r.n); for (const v of allVars(r.n)) o.iv[v.n] = v.d ? now(ev(v.d, topScope())) : null; return o; });
def('Object', 'postln', '', r => { S.post(brief(r)); });
def('Object', 'post', '', r => { S.post(brief(r), true); });
def('Object', 'postcs', '', r => { S.post(cs(r)); });
def('Object', 'asCompileString cs', '', r => cs(r));
def('Object', 'asString', '', r => show(r));
def('Object', 'value', '', function* (r) { return r; });
def('Object', 'class', '', r => new Cls(r instanceof Cls ? 'Meta_' + r.n : classOf(r)));
def('Object', 'isNil', '', r => r === null); def('Object', 'notNil', '', r => r !== null);
def('Object', 'isKindOf', 'class', (r, c) => isa(r, c.n)); def('Object', 'isNumber', '', r => isNum(r)); def('Object', 'isArray', '', r => Array.isArray(r)); def('Object', 'isRest', '', r => classOf(r) === 'Rest');
def('Object', 'isFunction', '', r => r instanceof Fn); def('Object', 'isString', '', r => typeof r === 'string'); def('Object', 'isSymbol', '', r => r instanceof Sym);
def('Object', 'respondsTo', 'selector', (r, s) => !!find(classOf(r), s.n));
def('Object', 'copy deepCopy', '', r => Array.isArray(r) ? r.slice() : r instanceof Ev ? r.copy() : r instanceof List ? new List(r.a.slice()) : r);
def('Object', 'dup !', 'n', function* (r, n = 2) { return yield* dup(r, n); });
def('Object', 'asArray', '', r => r === null ? [] : [r]); def('Object', 'bubble', '', r => [r]); def('Object', 'asSymbol', '', r => sym(show(r))); def('Object', 'asStream', '', r => S.hooks.stream(r));
def('Object', 'perform', 'selector ...', function* (r, s, ...a) { return yield* send(r, s.n || s, a); });
def('Object', 'if', 'trueFunc falseFunc', r => err(`Non Boolean in test.\nRECEIVER:\n   ${show(r)}`, 'if needs a question that answers true or false, like x > 3.'));
def('Object', 'switch', '...', function* (r, ...a) { for (let i = 0; i + 1 < a.length; i += 2) if (equal(yield* call(a[i]), r)) return yield* call(a[i + 1]); return a.length % 2 ? yield* call(a[a.length - 1]) : null; });
def('Object', 'yield', '', function* (r) { return yield r; });
def('Object', 'wait', '', function* (r) { return yield r; });
def('Object', '==', 'other', (r, o) => equal(r, o));
def('Object', 'inspect help browse', '', r => { S.post('(windows do not open in this small SuperCollider)'); });
def('Object', 'doesNotExist', '', r => null); C.get('Object').inst.delete('doesNotExist');
def('Object', 'throw', '', r => err(show(r)));
def('Object', 'subclassResponsibility', 'method', r => err('Message should have been implemented by this subclass.'));
def('Class', 'name', '', r => sym(r.n)); def('Class', 'superclass', '', r => { const s = C.get(r.n)?.sup; return s ? new Cls(s) : null; });
def('Nil', 'value', '', function* () { return null; }); def('Nil', 'isNil', '', () => true); def('Nil', 'free stop release', '', r => null); C.get('Nil').inst.delete('release');
def('Boolean', 'if', 'trueFunc falseFunc', function* (r, a = null, b = null) { return yield* call(r ? a : b); });
def('Boolean', 'not', '', r => !r); def('Boolean', 'and', 'function', function* (r, f) { return r && (yield* call(f)); }); def('Boolean', 'or', 'function', function* (r, f) { return r || (yield* call(f)); });
def('Boolean', 'xor', 'other', (r, o) => r !== o); def('Boolean', 'binaryValue asInteger', '', r => r ? 1 : 0);
def('Function', 'value', '...', null || function* (r, ...a) { return yield* call(r, a, a.kw); }); C.get('Function').inst.get('value').open = true;
def('Function', 'valueArray', 'args', function* (r, a) { return yield* call(r, arr(a)); });
def('Function', 'while', 'body', function* (r, body) { while (truth(yield* call(r))) { if (body) yield* call(body); S.steps++; } return null; });
def('Function', 'loop', '', function* (r) { for (;;) { if (++S.steps > BUDGET) yield* ev({ t: 'lit', v: 0 }); yield* call(r); } });
def('Function', 'case', '...', function* (r, ...a) { a = [r, ...a]; for (let i = 0; i + 1 < a.length; i += 2) if (truth(yield* call(a[i]))) return yield* call(a[i + 1]); return a.length % 2 ? yield* call(a[a.length - 1]) : null; });
def('Function', 'try', 'handler', function* (r, h) { try { return yield* call(r); } catch (e) { if (!(e instanceof ScError)) throw e; return h ? yield* call(h, [e.message]) : null; } });
def('Function', 'dup !', 'n', function* (r, n = 2) { return yield* dup(r, n); });
def('Function', '<>', 'that', (r, g) => ({ cn: 'Function', *callv(a) { return yield* call(r, [yield* call(g, a)]); } }));
def('Function', 'argNames', '', r => r.ast.params.map(p => sym(p[0])));
def('Function', 'bench', '', function* (r) { return yield* call(r); });
const truth = v => typeof v === 'boolean' ? v : err(`Non Boolean in test.\nRECEIVER:\n   ${show(v)}`, 'This test has to answer true or false.');
def('Ref', 'value dereference', '', r => r.value); def('Association', 'key', '', r => r.key); def('Association', 'value', '', r => r.value);
def('Main', 'nowExecutingPath', '', () => null); def('Main', 'interpreter', '', r => r); def('Main', 'platform', '', r => r);
export function cs(r) { if (typeof r === 'string') return JSON.stringify(r); if (r instanceof Sym) return /^[a-z]\w*$/i.test(r.n) ? '\\' + r.n : `'${r.n}'`; if (Array.isArray(r)) return r.length ? `[ ${r.map(cs).join(', ')} ]` : '[  ]'; if (r instanceof Chr) return '$' + r.c; return show(r); }

// ---- numbers ----------------------------------------------------------------------------------------------------------
for (const o in UN) def('Number', o, '', r => unary(o, r));
for (const o in OPS) def('Number', o, 'aNumber adverb', o === 'round' || o === 'trunc' ? (r, b = 1) => bin(o, r, b) : o === '%' ? (r, b) => bin(o, r, b) : (r, b) => bin(o, r, b ?? null));
const mapNum = (f, keep) => (r, ...a) => { // spreads over arrays in any place, as the language does
  if (a.some(x => Array.isArray(x))) { const n = Math.max(...a.map(x => Array.isArray(x) ? x.length : 1)); return Array.from({ length: n }, (_, i) => mapNum(f, keep)(r, ...a.map(x => Array.isArray(x) ? x[i % x.length] : x))); }
  const v = f(num(r), ...a.map(x => x === undefined || x instanceof Sym || x === null ? x : num(x))); return keep && typeof r === 'number' && a.every(x => typeof x === 'number' || x === undefined) ? Math.trunc(v) : fl(v);
};
const clipm = (x, lo, hi, c) => { const m = c instanceof Sym ? c.n : 'minmax'; return m === 'none' || c === null ? x : m === 'min' ? Math.max(x, lo) : m === 'max' ? Math.min(x, hi) : Math.min(Math.max(x, Math.min(lo, hi)), Math.max(lo, hi)); };
export const linlin = (x, a, b, c, d, m) => { x = clipm(x, a, b, m); return (x - a) / (b - a) * (d - c) + c; };
export const linexp = (x, a, b, c, d, m) => { x = clipm(x, a, b, m); return Math.pow(d / c, (x - a) / (b - a)) * c; };
export const explin = (x, a, b, c, d, m) => { x = clipm(x, a, b, m); return Math.log(x / a) / Math.log(b / a) * (d - c) + c; };
export const expexp = (x, a, b, c, d, m) => { x = clipm(x, a, b, m); return Math.pow(d / c, Math.log(x / a) / Math.log(b / a)) * c; };
export const lincurve = (x, a = 0, b = 1, c = 0, d = 1, k = -4, m) => { x = clipm(x, a, b, m); if (Math.abs(k) < 1e-3) return linlin(x, a, b, c, d); const g = Math.exp(k), A = (d - c) / (1 - g), B = c + A, s = (x - a) / (b - a); return B - A * Math.pow(g, s); };
def('Number', 'linlin', 'inMin inMax outMin outMax clip', mapNum(linlin)); def('Number', 'linexp', 'inMin inMax outMin outMax clip', mapNum(linexp));
def('Number', 'explin', 'inMin inMax outMin outMax clip', mapNum(explin)); def('Number', 'expexp', 'inMin inMax outMin outMax clip', mapNum(expexp));
def('Number', 'lincurve', 'inMin inMax outMin outMax curve clip', mapNum(lincurve));
def('Number', 'clip', 'lo hi', mapNum((x, a, b) => Math.min(Math.max(x, a), b), true)); def('Number', 'wrap', 'lo hi', (r, a, b) => typeof r === 'number' && typeof a === 'number' && typeof b === 'number' ? a + OPS['%'](r - a, b - a + 1) : fl(wrapn(num(r), num(a), num(b)))); def('Number', 'fold', 'lo hi', mapNum(foldn, true));
def('Number', 'blend', 'that blendFrac', (r, b, f = 0.5) => bin('+', r, bin('*', f, bin('-', b, r))));
def('Number', 'asInteger', '', r => Math.trunc(num(r))); def('Number', 'asFloat', '', r => fl(num(r))); def('Number', 'even', '', r => num(r) % 2 === 0); def('Number', 'odd', '', r => Math.abs(num(r) % 2) === 1);
def('Number', 'isPositive', '', r => num(r) >= 0); def('Number', 'isStrictlyPositive', '', r => num(r) > 0); def('Number', 'isNegative', '', r => num(r) < 0); def('Number', 'inclusivelyBetween', 'lo hi', (r, a, b) => num(r) >= num(a) && num(r) <= num(b));
def('Number', 'rand', '', r => typeof r === 'number' ? Math.floor(S.rnd() * r) : fl(S.rnd() * r.v)); def('Number', 'rand2', '', r => typeof r === 'number' ? Math.floor(S.rnd() * (2 * r + 1)) - r : fl((2 * S.rnd() - 1) * r.v));
def('Number', 'linrand', '', r => like(r, Math.min(S.rnd(), S.rnd()) * num(r))); def('Number', 'bilinrand', '', r => like(r, (S.rnd() - S.rnd()) * num(r))); def('Number', 'sum3rand', '', r => fl((S.rnd() + S.rnd() + S.rnd() - 1.5) * 2 / 3 * num(r)));
def('Number', 'coin', '', r => S.rnd() < num(r));
export const rrand = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.min(a, b) + Math.floor(S.rnd() * (Math.abs(b - a) + 1)) : fl(num(a) + S.rnd() * (num(b) - num(a)));
export const exprand = (a, b) => fl(num(a) * Math.pow(num(b) / num(a), S.rnd()));
export const gauss = (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - S.rnd())) * Math.cos(2 * Math.PI * S.rnd());
def('Number', 'rrand', 'num', (r, b) => rrand(r, b)); def('Number', 'exprand', 'num', (r, b) => num(r) * num(b) <= 0 ? err('exprand needs two numbers above zero', 'It multiplies its way from one to the other, and nothing times anything gets away from 0.') : exprand(r, b)); def('Number', 'gauss', 'standardDeviation', (r, s) => fl(gauss(num(r), num(s))));
def('Number', 'do', 'function', function* (r, f) { const n = num(r); for (let i = 0; i < n; i++) yield* call(f, [i, i]); });
def('Number', 'collect', 'function', function* (r, f) { const o = []; for (let i = 0; i < num(r); i++) o.push(yield* call(f, [i, i])); return o; });
def('Number', 'reverseDo', 'function', function* (r, f) { const n = num(r); for (let i = n - 1; i >= 0; i--) yield* call(f, [i, n - 1 - i]); });
def('Number', 'for', 'endValue function', function* (r, e, f) { const st = num(e) >= num(r) ? 1 : -1; let k = 0; for (let i = num(r); st > 0 ? i <= num(e) : i >= num(e); i += st) yield* call(f, [i, k++]); });
def('Number', 'forBy', 'endValue stepValue function', function* (r, e, st, f) { let k = 0; for (let i = num(r); num(st) > 0 ? i <= num(e) + 1e-9 : i >= num(e) - 1e-9; i += num(st)) yield* call(f, [typeof r === 'number' && typeof st === 'number' ? i : fl(i), k++]); });
def('Number', 'series', 'second last', (r, s, l) => series(r, s ?? null, l)); def('Number', 'asStringPrec', 'precision', (r, p) => String(+num(r).toPrecision(num(p))));
def('Number', 'isPrime', '', r => { const n = num(r); if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; });
def('Integer', 'asBinaryDigits', 'numDigits', (r, n = 8) => Array.from({ length: num(n) }, (_, i) => r >> (num(n) - 1 - i) & 1)); def('Integer', 'factorial', '', r => { let f = 1; for (let i = 2; i <= r; i++) f *= i; return f; });
def('Number', 'degreeToKey', 'scale stepsPerOctave', (r, s, n = 12) => degreeToKey(r, s, num(n)));
def('Number', 'nearestInList', 'list', (r, l) => arr(l).reduce((m, x) => Math.abs(num(x) - num(r)) < Math.abs(num(m) - num(r)) ? x : m)); def('Number', 'nearestInScale', 'scale stepsPerOctave', (r, s, n = 12) => { const o = Math.floor(num(r) / num(n)) * num(n), k = num(r) - o; return bin('+', o, arr(s).reduce((m, x) => Math.abs(num(x) - k) < Math.abs(num(m) - k) ? x : m)); });
export function degreeToKey(d, scale, spo = 12) { const x = num(d), i = Math.round(x), acc = (x - i) * 10, a = scale.map(v => num(v)), n = a.length, k = spo * Math.floor(i / n) + a[((i % n) + n) % n]; return Math.abs(acc) < 1e-9 ? (Number.isInteger(k) ? k : fl(k)) : fl(k + acc * (spo / 12)); }
def('Char', 'isVowel', '', r => /[aeiou]/i.test(r.c)); def('Char', 'ascii', '', r => r.c.charCodeAt(0)); def('Char', 'toUpper', '', r => new Chr(r.c.toUpperCase())); def('Char', 'isDecDigit', '', r => /\d/.test(r.c)); def('Char', 'digit', '', r => parseInt(r.c, 36)); def('Char', 'isAlpha', '', r => /[a-z]/i.test(r.c));

// ---- collections ------------------------------------------------------------------------------------------------------
cdef('Collection', 'fill', 'size function', function* (r, n, f) { const o = Array.isArray(n) ? yield* dup(f, n) : []; if (!Array.isArray(n)) for (let i = 0; i < num(n); i++) o.push(yield* call(f, [i])); return r.n === 'List' ? new List(o) : o; });
cdef('SequenceableCollection', 'series', 'size start step', (r, n, a = 0, st = 1) => Array.from({ length: num(n) }, (_, i) => bin('+', a, bin('*', i, st))));
cdef('SequenceableCollection', 'geom', 'size start grow', (r, n, a = 1, g = 2) => { const o = []; let v = a; for (let i = 0; i < num(n); i++) { o.push(v); v = bin('*', v, g); } return o; });
cdef('SequenceableCollection', 'interpolation', 'size start end', (r, n, a = 0, b = 1) => Array.from({ length: num(n) }, (_, i) => fl(num(a) + (num(b) - num(a)) * i / (num(n) - 1))));
cdef('SequenceableCollection', 'rand', 'size minVal maxVal', (r, n, a = 0, b = 1) => Array.from({ length: num(n) }, () => rrand(a, b))); cdef('SequenceableCollection', 'exprand', 'size minVal maxVal', (r, n, a = fl(0.01), b = 1) => Array.from({ length: num(n) }, () => exprand(a, b)));
cdef('SequenceableCollection', 'rand2', 'size val', (r, n, a) => Array.from({ length: num(n) }, () => typeof a === 'number' ? rrand(-a, a) : fl((2 * S.rnd() - 1) * num(a))));
cdef('SequenceableCollection', 'fib', 'size a b', (r, n, a = 0, b = 1) => { const o = []; for (let i = 0; i < num(n); i++) { o.push(b); [a, b] = [b, bin('+', a, b)]; } return o; });
cdef('SequenceableCollection', 'newClear', 'indexedSize', (r, n = 0) => Array(num(n)).fill(null)); cdef('Array', 'new', 'maxSize', () => []); cdef('Array', 'with', '...', (r, ...a) => a); cdef('Array', 'fill2D', 'rows cols function', function* (r, m, n, f) { const o = []; for (let i = 0; i < num(m); i++) { const q = []; for (let j = 0; j < num(n); j++) q.push(yield* call(f, [i, j])); o.push(q); } return o; });
cdef('List', 'new', 'size', () => new List()); cdef('List', 'newClear', 'size', (r, n = 0) => new List(Array(num(n)).fill(null)));
const seq = (sels, names, fn) => { // the same message for Array and List; a List answers a List when an array comes out
  def('Array', sels, names, fn);
  def('List', sels, names, fn instanceof GF ? function* (r, ...a) { const o = yield* fn(r.a, ...a); return Array.isArray(o) ? new List(o) : o; } : (r, ...a) => { const o = fn(r.a, ...a); return Array.isArray(o) ? new List(o) : o; });
};
seq('size', '', a => a.length); seq('isEmpty', '', a => !a.length); seq('notEmpty', '', a => a.length > 0); seq('at', 'index', (a, i) => at(a, i)); seq('first', '', a => a.length ? a[0] : null); seq('last', '', a => a.length ? a[a.length - 1] : null);
seq('wrapAt @@', 'index', (a, i) => Array.isArray(i) ? i.map(x => a[OPS['%'](Math.floor(num(x)), a.length)]) : a[OPS['%'](Math.floor(num(i)), a.length)]); seq('clipAt', 'index', (a, i) => a[Math.min(Math.max(Math.floor(num(i)), 0), a.length - 1)]); seq('foldAt', 'index', (a, i) => a[foldn(Math.floor(num(i)), 0, a.length - 1)]);
seq('blendAt', 'index', (a, i) => { const x = num(i), k = Math.floor(x), p = a[Math.min(Math.max(k, 0), a.length - 1)], q = a[Math.min(Math.max(k + 1, 0), a.length - 1)]; return fl(num(p) + (num(q) - num(p)) * (x - k)); });
const put = (r, a, i, v) => { const k = Math.floor(num(i, 'an index')); if (k < 0 || k >= a.length) err(`index out of range: the array has ${a.length} places, and ${k} is not one of them`); a[k] = v; return r; };
def('Array', 'put', 'index item', (r, i, v) => put(r, r, i, v)); def('List', 'put', 'index item', (r, i, v) => put(r, r.a, i, v));
def('Array', 'add', 'item', (r, x) => [...r, x]); def('List', 'add', 'item', (r, x) => { r.a.push(x); }); def('Array', 'addAll', 'items', (r, x) => r.concat(arr(x))); def('List', 'addAll', 'items', (r, x) => { r.a.push(...arr(x)); }); def('Array', 'addFirst', 'item', (r, x) => [x, ...r]); def('List', 'addFirst', 'item', (r, x) => { r.a.unshift(x); });
def('Array', 'insert', 'index item', (r, i, x) => { const c = r.slice(); c.splice(num(i), 0, x); return c; }); const rm = (a, x) => { const i = a.findIndex(y => equal(x, y)); return i < 0 ? null : a.splice(i, 1)[0]; }; def('Array', 'remove', 'item', (r, x) => rm(r, x)); def('List', 'remove', 'item', (r, x) => rm(r.a, x)); def('Array', 'removeAt', 'index', (r, i) => r.splice(num(i), 1)[0] ?? null); def('List', 'removeAt', 'index', (r, i) => r.a.splice(num(i), 1)[0] ?? null); def('Array', 'pop', '', r => r.length ? r.pop() : null); def('List', 'pop', '', r => r.a.length ? r.a.pop() : null); def('List', 'clear', '', r => { r.a.length = 0; }); def('List', 'array asArray', '', r => r.a.slice()); def('Array', 'asArray', '', r => r); def('Array', 'asList', '', r => new List(r.slice()));
def('Array', 'do', 'function', function* (r, f) { for (let i = 0; i < r.length; i++) yield* call(f, [r[i], i]); }); def('List', 'do', 'function', function* (r, f) { for (let i = 0; i < r.a.length; i++) yield* call(f, [r.a[i], i]); });
seq('reverseDo', 'function', function* (a, f) { for (let i = a.length - 1, k = 0; i >= 0; i--) yield* call(f, [a[i], k++]); return null; }); seq('doAdjacentPairs', 'function', function* (a, f) { for (let i = 0; i + 1 < a.length; i++) yield* call(f, [a[i], a[i + 1], i]); return null; }); seq('pairsDo', 'function', function* (a, f) { for (let i = 0; i + 1 < a.length; i += 2) yield* call(f, [a[i], a[i + 1], i]); return null; });
seq('collect', 'function', function* (a, f) { const o = []; for (let i = 0; i < a.length; i++) o.push(yield* call(f, [a[i], i])); return o; }); seq('select', 'function', function* (a, f) { const o = []; for (let i = 0; i < a.length; i++) if (truth(yield* call(f, [a[i], i]))) o.push(a[i]); return o; }); seq('reject', 'function', function* (a, f) { const o = []; for (let i = 0; i < a.length; i++) if (!truth(yield* call(f, [a[i], i]))) o.push(a[i]); return o; });
seq('detect', 'function', function* (a, f) { for (let i = 0; i < a.length; i++) if (yield* call(f, [a[i], i])) return a[i]; return null; }); seq('detectIndex', 'function', function* (a, f) { for (let i = 0; i < a.length; i++) if (yield* call(f, [a[i], i])) return i; return null; }); seq('any', 'function', function* (a, f) { for (let i = 0; i < a.length; i++) if (yield* call(f, [a[i], i])) return true; return false; }); seq('every', 'function', function* (a, f) { for (let i = 0; i < a.length; i++) if (!(yield* call(f, [a[i], i]))) return false; return true; }); seq('count', 'function', function* (a, f) { let n = 0; for (let i = 0; i < a.length; i++) if (yield* call(f, [a[i], i])) n++; return n; });
seq('inject', 'thisValue function', function* (a, v, f) { for (let i = 0; i < a.length; i++) v = yield* call(f, [v, a[i], i]); return v; });
seq('indexOf', 'item', (a, x) => { const i = a.findIndex(y => equal(x, y)); return i < 0 ? null : i; }); seq('includes includesEqual', 'item', (a, x) => a.some(y => equal(x, y))); seq('occurrencesOf', 'item', (a, x) => a.filter(y => equal(x, y)).length); seq('indexIn', 'val', (a, v) => a.reduce((m, x, i) => Math.abs(num(x) - num(v)) < Math.abs(num(a[m]) - num(v)) ? i : m, 0));
seq('reverse', '', a => a.slice().reverse()); seq('rotate', 'n', (a, n = 1) => a.map((_, i) => a[OPS['%'](i - num(n), a.length)])); seq('scramble', '', a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(S.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
seq('choose', '', a => a.length ? a[Math.floor(S.rnd() * a.length)] : null); seq('wchoose', 'weights', (a, w) => { let x = S.rnd(), i = 0; for (; i < a.length - 1; i++) { x -= num(w[i] ?? 0); if (x < 0) break; } return a[i]; });
seq('sum', 'function', function* (a, f) { let v = 0; for (let i = 0; i < a.length; i++) v = bin('+', v, f ? yield* call(f, [a[i], i]) : a[i]); return v; }); seq('product', '', a => a.reduce((x, y) => bin('*', x, y), 1)); seq('mean', '', a => fl(a.reduce((x, y) => x + num(y), 0) / a.length)); seq('maxItem', 'function', a => a.length ? a.reduce((x, y) => num(y) > num(x) ? y : x) : null); seq('minItem', 'function', a => a.length ? a.reduce((x, y) => num(y) < num(x) ? y : x) : null);
seq('sort', 'function', function* (a, f) { const o = a.slice(); for (let i = 1; i < o.length; i++) { const x = o[i]; let j = i - 1; while (j >= 0 && !(f ? yield* call(f, [o[j], x]) : bin('<=', o[j], x))) { o[j + 1] = o[j]; j--; } o[j + 1] = x; } return o; });
seq('normalizeSum', '', a => { const s = a.reduce((x, y) => x + num(y), 0); return a.map(x => fl(num(x) / s)); }); seq('normalize', 'min max', (a, lo = 0, hi = 1) => { const v = a.map(x => num(x)), m = Math.min(...v), M = Math.max(...v); return v.map(x => fl(linlin(x, m, M, num(lo), num(hi)))); });
seq('differentiate', '', a => a.map((x, i) => i ? bin('-', x, a[i - 1]) : x)); seq('integrate', '', a => { let s = 0; return a.map(x => s = bin('+', s, x)); });
seq('clump', 'groupSize', (a, n) => { const o = []; for (let i = 0; i < a.length; i += num(n)) o.push(a.slice(i, i + num(n))); return o; }); seq('flop', '', a => { const n = Math.max(0, ...a.map(x => Array.isArray(x) ? x.length : 1)); return Array.from({ length: n }, (_, i) => a.map(x => Array.isArray(x) ? x[i % x.length] : x)); }); seq('flat', '', a => a.flat(99)); seq('flatten', 'numLevels', (a, n = 1) => a.flat(num(n)));
seq('lace', 'length', (a, n) => { const m = n === undefined ? a.length * a[0].length : num(n); return Array.from({ length: m }, (_, i) => { const x = a[i % a.length]; return x[Math.floor(i / a.length) % x.length]; }); }); seq('stutter dupEach', 'n', (a, n = 2) => a.flatMap(x => Array(num(n)).fill(x))); seq('mirror', '', a => a.concat(a.slice(0, -1).reverse())); seq('mirror1', '', a => a.concat(a.slice(1, -1).reverse())); seq('mirror2', '', a => a.concat(a.slice().reverse()));
seq('keep', 'n', (a, n) => num(n) < 0 ? a.slice(num(n)) : a.slice(0, num(n))); seq('drop', 'n', (a, n) => num(n) < 0 ? a.slice(0, num(n)) : a.slice(num(n))); seq('copyRange', 'start end', (a, i, j) => a.slice(Math.max(0, num(i)), num(j) + 1)); seq('wrapExtend', 'size', (a, n) => Array.from({ length: num(n) }, (_, i) => a[i % a.length])); seq('clipExtend', 'length', (a, n) => Array.from({ length: num(n) }, (_, i) => a[Math.min(i, a.length - 1)]));
seq('perfectShuffle', '', a => a); seq('separate', 'function', function* (a, f) { const o = [[]]; for (let i = 0; i < a.length; i++) { o[o.length - 1].push(a[i]); if (i + 1 < a.length && (yield* call(f, [a[i], a[i + 1]]))) o.push([]); } return o; }); seq('asBag', '', a => a); seq('join', 'joiner', (a, j = '') => a.map(x => show(x)).join(j)); seq('asSet', '', a => a.filter((x, i) => a.findIndex(y => equal(x, y)) === i)); seq('histo', 'steps min max', (a, n = 100, lo, hi) => { const v = a.map(x => num(x)), A = lo == null ? Math.min(...v) : num(lo), B = hi == null ? Math.max(...v) : num(hi), o = Array(num(n)).fill(0); for (const x of v) if (x >= A && x <= B) o[Math.min(num(n) - 1, Math.floor((x - A) / (B - A) * num(n)))]++; return o; });
seq('removeAll', 'list', (a, l) => { for (const x of arr(l)) rm(a, x); return a; }); seq('sect', 'that', (a, b) => a.filter(x => arr(b).some(y => equal(x, y)))); seq('union', 'that', (a, b) => a.concat(arr(b).filter(x => !a.some(y => equal(x, y))))); seq('isPlaying', '', () => false); C.get('Array').inst.delete('isPlaying');
for (const o in UN) def('Array', o, '', r => unary(o, r)); for (const s of ['linlin', 'linexp', 'explin', 'expexp', 'lincurve', 'clip', 'wrap', 'fold', 'rand', 'rand2', 'asInteger', 'asFloat', 'even', 'odd', 'coin', 'degreeToKey', 'nearestInScale', 'rrand', 'exprand']) { const m = find('Number', s); def('Array', s, m.names.join(' '), function* (r, ...a) { const o = []; for (const x of r) o.push(yield* send(x, s, a)); return o; }); }
for (const o of ['round', 'trunc']) def('Array', o, 'aNumber', (r, b = 1) => bin(o, r, b));
def('Array', 'if', 'a b', function* (r, a, b) { const o = []; for (const x of r) o.push(yield* call(x ? a : b)); return o; });
def('Array', 'plot scope', '', r => { S.post('(plots do not open in this small SuperCollider)'); });
def('String', '++', 'anObject', (r, o) => r + show(o)); def('String', '+/+', 'path', (r, o) => r + '/' + o); def('String', '+', 'aString', (r, o) => r + ' ' + show(o)); def('String', 'size', '', r => r.length); def('String', 'at', 'index', (r, i) => at(r, i)); def('String', 'reverse', '', r => [...r].reverse().join('')); def('String', 'toUpper', '', r => r.toUpperCase()); def('String', 'toLower', '', r => r.toLowerCase()); def('String', 'asSymbol', '', r => sym(r)); def('String', 'asInteger', '', r => parseInt(r) || 0); def('String', 'asFloat', '', r => fl(parseFloat(r) || 0)); def('String', 'contains', 'string', (r, s) => r.includes(s)); def('String', 'split', 'separator', (r, s = new Chr('/')) => r.split(s.c ?? s)); def('String', 'isEmpty', '', r => !r.length);
const fmt = (s, a) => { let i = 0; return s.replace(/\\?%/g, m => m[0] === '\\' ? '%' : i < a.length ? show(a[i++]) : '%'); };
def('String', 'format', '...', (r, ...a) => fmt(r, a)); def('String', 'postf', '...', (r, ...a) => { S.post(fmt(r, a), true); }); def('String', 'do', 'function', function* (r, f) { for (let i = 0; i < r.length; i++) yield* call(f, [new Chr(r[i]), i]); }); def('String', 'collect', 'function', function* (r, f) { const o = []; for (let i = 0; i < r.length; i++) o.push(yield* call(f, [new Chr(r[i]), i])); return o.every(x => x instanceof Chr) ? o.map(c => c.c).join('') : o; }); def('String', 'warn', '', r => { S.post('WARNING:\n' + r); }); def('String', 'error', '', r => { S.post('ERROR: ' + r); });
def('Symbol', 'asString', '', r => r.n); def('Symbol', '++', 'o', (r, o) => r.n + show(o));
cdef('Dictionary', 'new', '', r => new Ev(r.n)); cdef('Dictionary', 'newFrom', 'newCollection', (r, c) => { const e = new Ev(r.n), a = arr(c); if (c instanceof Ev) return c.copy(); for (let i = 0; i + 1 < a.length; i += 2) e.put(a[i], a[i + 1]); return e; });
def('Dictionary', 'at', 'key', (r, k) => r.get(k)); def('Dictionary', 'atFail', 'key function', function* (r, k, f) { const v = r.get(k); return v === null ? yield* call(f) : v; }); def('Dictionary', 'put', 'key value', (r, k, v) => { r.put(k, v); }); def('Dictionary', 'putAll', '...', (r, ...a) => { for (const e of a) for (const [k, v] of e.m) r.m.set(k, v); }); def('Dictionary', 'size', '', r => r.m.size); def('Dictionary', 'keys', '', r => [...r.m.keys()]); def('Dictionary', 'values', '', r => [...r.m.values()]); def('Dictionary', 'includesKey', 'key', (r, k) => r.m.has(Ev.k(k))); def('Dictionary', 'removeAt', 'key', (r, k) => { const v = r.get(k); r.m.delete(k); return v; });
def('Dictionary', 'keysValuesDo pairsDo', 'function', function* (r, f) { let i = 0; for (const [k, v] of [...r.m]) yield* call(f, [k, v, i++]); }); def('Dictionary', 'keysDo', 'function', function* (r, f) { for (const k of [...r.m.keys()]) yield* call(f, [k]); }); def('Dictionary', 'do', 'function', function* (r, f) { let i = 0; for (const v of [...r.m.values()]) yield* call(f, [v, i++]); }); def('Dictionary', 'collect', 'function', function* (r, f) { const e = new Ev(r.cn); for (const [k, v] of r.m) e.put(k, yield* call(f, [v, k])); return e; });
def('Dictionary', 'use', 'function', function* (r, f) { const old = S.env; S.env = r; try { return yield* call(f, [r]); } finally { S.env = old; } }); def('Dictionary', 'getPairs', '', r => [...r.m].flat()); def('Dictionary', 'proto_', 'e', (r, e) => { r.up = e; }); def('Dictionary', 'parent_', 'e', (r, e) => { r.up = e; });

export { parse };
