// Constants. Go does arithmetic on constants exactly, before the program ever
// runs, so 0.1 + 0.2 between constants really is 0.3. Whole numbers are BigInts
// here and the rest are fractions; a value turns into a float64 only when it
// gets a type.

import { fromBytes, runeBytes } from './scan.js';

export class Rat {
  constructor(n, d) { this.n = n; this.d = d; }
}

const abs = (n) => (n < 0n ? -n : n);
const gcd = (a, b) => { a = abs(a); while (b) [a, b] = [b, a % b]; return a; };

export function rat(n, d = 1n) {
  if (d < 0n) { n = -n; d = -d; }
  if (d !== 1n) { const g = gcd(n, d); if (g > 1n) { n /= g; d /= g; } }
  return new Rat(n, d);
}

/** A decimal or hexadecimal floating point literal, read exactly. */
export function ratOf(raw) {
  const s = raw.replace(/_/g, '').toLowerCase();
  let m = /^0x([0-9a-f]*)\.?([0-9a-f]*)p([+-]?\d+)$/.exec(s);
  if (m) {
    const e = Number(m[3]) - 4 * m[2].length;
    const n = BigInt('0x' + (m[1] + m[2] || '0'));
    return e >= 0 ? rat(n << BigInt(e)) : rat(n, 1n << BigInt(-e));
  }
  m = /^(\d*)\.?(\d*)(?:e([+-]?\d+))?$/.exec(s);
  const e = Number(m[3] || 0) - m[2].length;
  const n = BigInt(m[1] + m[2] || '0');
  return e >= 0 ? rat(n * 10n ** BigInt(e)) : rat(n, 10n ** BigInt(-e));
}

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);
/** The exact fraction a float64 stands for. */
export function ratFrom(x) {
  f64[0] = x;
  const b = u64[0];
  const e = Number((b >> 52n) & 2047n);
  let m = b & ((1n << 52n) - 1n);
  if (e) m |= 1n << 52n;
  const s = (e || 1) - 1075;
  if (b >> 63n) m = -m;
  return s >= 0 ? rat(m << BigInt(s)) : rat(m, 1n << BigInt(-s));
}

const bits = (n) => n.toString(2).length;
/** The nearest float64. */
export function toNumber(c) {
  if (typeof c === 'bigint') return Number(c);
  if (c.d === 1n) return Number(c.n);
  if (c.n === 0n) return 0;
  const neg = c.n < 0n;
  const n = abs(c.n);
  const sh = Math.min(66 - (bits(n) - bits(c.d)), 1080);
  let q; let r;
  if (sh >= 0) { q = (n << BigInt(sh)) / c.d; r = (n << BigInt(sh)) % c.d; } else { const d = c.d << BigInt(-sh); q = n / d; r = n % d; }
  if (r) q |= 1n; // a sticky bit, so rounding goes the right way
  let v = Number(q);
  let k = -sh;
  while (k < -1000) { v *= 2 ** -1000; k += 1000; }
  while (k > 1000) { v *= 2 ** 1000; k -= 1000; }
  v *= 2 ** k;
  return neg ? -v : v;
}

export const isRat = (c) => c instanceof Rat;
/** As a BigInt when the value is whole, else null. */
export const toInt = (c) => (typeof c === 'bigint' ? c : isRat(c) && c.d === 1n ? c.n : null);
export const toRat = (c) => (typeof c === 'bigint' ? new Rat(c, 1n) : c);

const RANGE = {};
for (const b of [8, 16, 32, 64]) {
  RANGE[b] = [-(1n << BigInt(b - 1)), (1n << BigInt(b - 1)) - 1n];
  RANGE['u' + b] = [0n, (1n << BigInt(b)) - 1n];
}
export const fits = (v, t) => { const r = RANGE[(t.uns ? 'u' : '') + t.bits]; return v >= r[0] && v <= r[1]; };

export const KIND = { fail: 'kind' };
export const TRUNC = { fail: 'truncated' };
export const OVER = { fail: 'overflows' };

/** The constant as a value of basic type t, or the reason it can't be one. */
export function represent(c, t) {
  if (typeof c === 'string') return t.str ? c : KIND;
  if (typeof c === 'boolean') return t.bool ? c : KIND;
  if (t.int) {
    const n = toInt(c);
    if (n === null) return TRUNC;
    return t.untyped || fits(n, t) ? n : OVER;
  }
  if (t.float) {
    if (t.untyped) return toRat(c);
    let v = toNumber(c);
    if (t.bits === 32) v = Math.fround(v);
    return Number.isFinite(v) ? ratFrom(v) : OVER;
  }
  return KIND;
}
export const failed = (r) => r === KIND || r === TRUNC || r === OVER;

/** a op b, both already of one kind. */
export function binary(op, a, b, intDiv) {
  if (typeof a === 'string') return op === '+' ? a + b : null;
  if (typeof a === 'boolean') return op === '&&' ? a && b : a || b;
  if (typeof a === 'bigint' && typeof b === 'bigint') {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return intDiv ? a / b : rat(a, b);
      case '%': return a % b;
      case '&': return a & b;
      case '|': return a | b;
      case '^': return a ^ b;
      case '&^': return a & ~b;
      default: return null;
    }
  }
  const x = toRat(a); const y = toRat(b);
  switch (op) {
    case '+': return rat(x.n * y.d + y.n * x.d, x.d * y.d);
    case '-': return rat(x.n * y.d - y.n * x.d, x.d * y.d);
    case '*': return rat(x.n * y.n, x.d * y.d);
    case '/': return rat(x.n * y.d, x.d * y.n);
    default: return null;
  }
}

export function compare(op, a, b) {
  let c;
  if (typeof a === 'boolean' || typeof a === 'string') c = a === b ? 0 : a < b ? -1 : 1;
  else { const x = toRat(a); const y = toRat(b); const d = x.n * y.d - y.n * x.d; c = d === 0n ? 0 : d < 0n ? -1 : 1; }
  switch (op) {
    case '==': return c === 0;
    case '!=': return c !== 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
    case '>': return c > 0;
    default: return c >= 0;
  }
}

/** A Go string literal for a byte string. */
export function quote(s, max = Infinity) {
  let out = '"';
  const t = fromBytes(s);
  for (const ch of t) {
    const c = ch.codePointAt(0);
    if (ch === '"' || ch === '\\') out += '\\' + ch;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\r') out += '\\r';
    else if (c < 32 || c === 127) out += '\\x' + c.toString(16).padStart(2, '0');
    else out += ch;
    if (out.length > max) return out.slice(0, max - 3) + '...';
  }
  return out + '"';
}

/** The constant as error messages write it. */
export function text(c) {
  if (typeof c === 'string') return quote(c, 72);
  if (isRat(c)) {
    if (c.d === 1n && abs(c.n) < 10n ** 21n) return String(c.n);
    const v = toNumber(c);
    let s = v.toPrecision(6);
    if (s.includes('e')) { const [m, e] = s.split('e'); return m.replace(/\.?0+$/, '') + 'e' + e[0] + e.slice(1).padStart(2, '0'); }
    const x = Math.floor(Math.log10(Math.abs(v)));
    if (x < -4) { const [m, e] = v.toExponential(5).split('e'); return m.replace(/\.?0+$/, '') + 'e' + e[0] + e.slice(1).padStart(2, '0'); }
    if (s.includes('.')) s = s.replace(/\.?0+$/, '');
    return s;
  }
  return String(c);
}

/** string(rune) for a constant. */
export const runeText = (n) => runeBytes(n >= 0n && n <= 0x10ffffn ? Number(n) : 0xfffd);
