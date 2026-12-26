/** Printing the way Go's fmt and strconv packages do. */
import * as Y from './types.js';
import { quote } from './const.js';
import { runeBytes, fromBytes, toBytes } from './scan.js';
import { runesOf, list, addrOf, Panic } from './rt.js';

const { T, under } = Y;
const name = (t) => Y.str(t, null, true);

// ---- floats

/** Exactly rounded, half to even, like Go. */
function fixed(v, prec) {
  if (v === 0) return prec ? '0.' + '0'.repeat(prec) : '0';
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, v);
  const b = dv.getBigUint64(0);
  let e = Number((b >> 52n) & 2047n);
  let m = b & 0xfffffffffffffn;
  if (e) m |= 1n << 52n; else e = 1;
  e -= 1075;
  let n = m * 10n ** BigInt(prec); // the value times 10^prec is n·2^e
  if (e >= 0) n <<= BigInt(e);
  else { const d = 1n << BigInt(-e); const q = n / d; const r = (n % d) * 2n; n = q + (r > d || (r === d && q & 1n) ? 1n : 0n); }
  const s = n.toString().padStart(prec + 1, '0');
  return prec ? s.slice(0, -prec) + '.' + s.slice(-prec) : s;
}
/** Shortest digits that read back as the same number: [digits, exponent]. */
function shortest(v, bits) {
  let s = v.toExponential();
  if (bits === 32) for (let p = 0; p < 10; p++) { s = v.toExponential(p); if (Math.fround(Number(s)) === v) break; }
  const [m, e] = s.split('e');
  return [m.replace('.', '').replace(/(.)0+$/, '$1'), Number(e)];
}
const expo = (e) => (e < 0 ? '-' : '+') + String(Math.abs(e)).padStart(2, '0');
export function fmtFloat(v, verb, prec, bits = 64, sharp = false) {
  if (Number.isNaN(v)) return 'NaN';
  if (!Number.isFinite(v)) return v > 0 ? '+Inf' : '-Inf';
  const neg = v < 0 || Object.is(v, -0) ? '-' : '';
  const a = Math.abs(v);
  const f = verb.toLowerCase();
  let out;
  if (f === 'f') {
    if (prec < 0) { const [d, e] = shortest(a, bits); out = e < 0 ? '0.' + '0'.repeat(-e - 1) + d : d.length <= e + 1 ? d.padEnd(e + 1, '0') : d.slice(0, e + 1) + '.' + d.slice(e + 1); if (a === 0) out = '0'; } else out = fixed(a, prec);
  } else if (f === 'e') {
    let d; let e;
    if (prec < 0) [d, e] = shortest(a, bits); else { const [m, x] = a.toExponential(Math.min(prec, 100)).split('e'); d = m.replace('.', ''); e = Number(x); }
    out = d[0] + (d.length > 1 ? '.' + d.slice(1) : '') + 'e' + expo(e);
  } else {
    let d; let e; let lim;
    if (prec < 0) { [d, e] = shortest(a, bits); lim = 6; } else {
      const p = prec || 1; const [m, x] = a.toExponential(Math.min(p - 1, 100)).split('e'); d = m.replace('.', ''); e = Number(x); lim = p;
      if (!sharp) d = d.replace(/(.)0+$/, '$1');
      if (lim > d.length && d.length >= e + 1) lim = d.length;
    }
    if (a === 0) { d = '0'; e = 0; }
    if (e < -4 || e >= lim) out = d[0] + (d.length > 1 ? '.' + d.slice(1) : '') + 'e' + expo(e);
    else out = e < 0 ? '0.' + '0'.repeat(-e - 1) + d : d.length <= e + 1 ? d.padEnd(e + 1, '0') : d.slice(0, e + 1) + '.' + d.slice(e + 1);
  }
  return neg + (verb === 'E' || verb === 'G' ? out.toUpperCase() : out);
}

// ---- fmt

const NIL = '<nil>';

export function makeFmt(R) {
  const descOf = (t) => R.d(t.id);
  const pad = (s, f) => {
    if (f.wid === undefined) return s;
    const n = f.wid - runesOf(s).length;
    if (n <= 0) return s;
    if (f.minus) return s + ' '.repeat(n);
    if (f.zero) return '0'.repeat(n) + s;
    return ' '.repeat(n) + s;
  };
  const signed = (s, f) => {
    // zeros go between the sign and the digits
    if (f.zero && !f.minus && f.wid !== undefined && /^[+\- ]/.test(s) && f.wid > s.length) return s[0] + '0'.repeat(f.wid - s.length) + s.slice(1);
    return pad(s, f);
  };
  const bad = (v, t, verb, f) => `%!${verb}(${t ? `${name(t)}=${pv(v, t, 'v', {}, 0, true)}` : NIL})`;

  function int(v, t, verb, f) {
    const neg = v < 0;
    const a = neg ? -v : v;
    let s;
    switch (verb) {
      case 'v': if (f.sharpV && under(t).uns) { return pad('0x' + a.toString(16), f); } s = a.toString(); break;
      case 'd': s = a.toString(); break;
      case 'b': s = (f.sharp ? '0b' : '') + a.toString(2); break;
      case 'o': s = (f.sharp ? '0' : '') + a.toString(8); break;
      case 'O': s = '0o' + a.toString(8); break;
      case 'x': s = (f.sharp ? '0x' : '') + a.toString(16); break;
      case 'X': s = (f.sharp ? '0X' : '') + a.toString(16).toUpperCase(); break;
      case 'c': return pad(runeBytes(v), f);
      case 'q': return pad(quoteRune(v), f);
      case 'U': s = 'U+' + a.toString(16).toUpperCase().padStart(4, '0') + (f.sharp ? ` '${runeBytes(v)}'` : ''); return pad(s, f);
      default: return bad(v, t, verb, f);
    }
    if (f.prec !== undefined) { s = s.padStart(f.prec, '0'); f = { ...f, zero: false }; }
    return signed((neg ? '-' : f.plus ? '+' : f.space ? ' ' : '') + s, f);
  }
  function float(v, t, verb, f) {
    if (!'vbeEfFgG'.includes(verb) || verb === 'b') return bad(v, t, verb, f);
    const kind = verb === 'v' ? 'g' : verb === 'F' ? 'f' : verb;
    let prec = f.prec === undefined ? ('gG'.includes(kind) ? -1 : 6) : f.prec;
    let s = fmtFloat(v, kind, prec, under(t).bits, f.sharp);
    if (!s.startsWith('-') && !s.startsWith('+')) s = (f.plus && !f.plusV ? '+' : f.space ? ' ' : '') + s;
    else if (s === '+Inf' && !f.plus) s = '+Inf';
    if (/Inf|NaN/.test(s)) f = { ...f, zero: false };
    return signed(s, f);
  }
  const hex = (s, up, f) => { const h = [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(f.space ? ' ' : ''); return (f.sharp && s ? '0x' : '') + (up ? h.toUpperCase() : h); };
  function str(v, t, verb, f) {
    if (f.prec !== undefined && 'vsq'.includes(verb)) v = runesOf(v).slice(0, f.prec).map(runeBytes).join('');
    switch (verb) {
      case 'v': return pad(f.sharpV ? quote(v) : v, f);
      case 's': return pad(v, f);
      case 'q': return pad(f.sharp && !v.includes('`') ? '`' + v + '`' : quote(v), f);
      case 'x': return pad(hex(v, false, f), f);
      case 'X': return pad(hex(v, true, f), f);
      default: return bad(v, t, verb, f);
    }
  }
  const quoteRune = (r) => { const q = quote(runeBytes(r)); return r === 39 ? "'\\''" : r === 34 ? "'\"'" : `'${q.slice(1, -1)}'`; };
  R.quoteRune = quoteRune;
  const ptr = (v, f, verb = 'v') => pad((verb === 'x' ? '' : '0x') + addrOf(v).toString(16), f);

  /** String() or Error(), when the value has one and the verb wants text. */
  function method(v, t, verb, f) {
    if (f.sharpV || !'vsxXq'.includes(verb) || (t.k !== 'named' && t.k !== 'ptr' && t.k !== 'struct')) return null;
    const m = descOf(t).m;
    const has = (n) => { if (!m[n]) return null; const r = Y.lookup(t, n, null); const s = r ? r.method.sig : null; return !s || (!s.params.length && s.results.length === 1 && s.results[0] === T.string) ? m[n] : null; };
    const fn = has('Error') || has('String');
    if (!fn) return null;
    try { return str(R.call(fn(v)), T.string, verb, f); } catch (e) {
      const p = R.pan(e);
      if (v === null) return pad(NIL, f);
      return `%!${verb}(PANIC=${m.Error ? 'Error' : 'String'} method: ${pv(p.val.v, p.val.t.ty, 'v', {}, 0)})`;
    }
  }

  function pv(v, t, verb, f, depth, plain = false, hidden = false) {
    const u = under(t);
    if (u.k === 'iface') {
      if (v === null) return f.sharpV ? `${name(t)}(nil)` : verb === 'v' || depth ? pad(NIL, f) : `%!${verb}(${NIL})`;
      return pv(v.v, v.t.ty, verb, f, depth, plain, hidden);
    }
    if (verb === 'T') return pad(name(t), f);
    if (!plain && !hidden) { const s = method(v, t, verb, f); if (s !== null) return s; }
    const each = (x, et) => pv(x, et, verb, f, depth + 1, plain, hidden);
    switch (u.k) {
      case 'basic':
        if (u.bool) return verb === 'v' || verb === 't' ? pad(String(v), f) : bad(v, t, verb, f);
        if (u.str) return str(v, t, verb, f);
        if (u.float) return float(v, t, verb, f);
        return int(v, t, verb, f);
      case 'struct': {
        const fs = u.fields.map((q) => (f.plusV || f.sharpV ? q.name + ':' : '') + pv(q.name === '_' ? null : v['_' + q.name], q.type, verb, f, depth + 1, plain, hidden || !Y.exported(q.name)));
        return f.sharpV ? `${name(t)}{${fs.join(', ')}}` : `{${fs.join(' ')}}`;
      }
      case 'slice': case 'array': {
        const l = u.k === 'slice' ? list(v) : v;
        if (under(u.elem) === T.uint8 && 'sqxX'.includes(verb)) return str(l.map((c) => String.fromCharCode(c)).join(''), T.string, verb, f);
        if (verb === 'p' && u.k === 'slice') return v === null ? '0x0' : ptr(v.a, f);
        if (f.sharpV) return v === null ? `${name(t)}(nil)` : `${name(t)}{${l.map((x) => each(x, u.elem)).join(', ')}}`;
        return `[${l.map((x) => each(x, u.elem)).join(' ')}]`;
      }
      case 'map': {
        const es = v === null ? [] : [...v.m.values()];
        es.sort((a, b) => order(a[0], b[0], u.key));
        const l = es.map(([k, x]) => `${each(k, u.key)}:${each(x, u.elem)}`);
        if (f.sharpV) return v === null ? `${name(t)}(nil)` : `${name(t)}{${l.join(', ')}}`;
        return `map[${l.join(' ')}]`;
      }
      case 'ptr': {
        if (v === null) return f.sharpV ? `(${name(t)})(nil)` : verb === 'v' || verb === 's' ? (verb === 's' ? `%!s(${name(t)}=${NIL})` : pad(NIL, f)) : verb === 'p' ? `%!p(${name(t)}=${NIL})` : bad(v, t, verb, f);
        const e = under(u.elem);
        if (depth === 0 && verb !== 'p' && ['struct', 'array', 'slice', 'map'].includes(e.k)) return '&' + pv(e.k === 'struct' || e.k === 'array' ? v : v.v, u.elem, verb, f, depth + 1, plain, hidden);
        if (f.sharpV) return `(${name(t)})(${ptr(v, {})})`;
        return 'vpx'.includes(verb) ? ptr(v, f, verb) : verb === 'd' ? pad(String(addrOf(v)), f) : `%!${verb}(${name(t)}=${ptr(v, {})})`;
      }
      default: // chan, func
        if (v === null) return verb === 'v' ? pad(NIL, f) : `%!${verb}(${name(t)}=${NIL})`;
        return 'vp'.includes(verb) ? ptr(v, f) : `%!${verb}(${name(t)}=${ptr(v, {})})`;
    }
  }
  const order = (a, b, t) => {
    const u = under(t);
    if (u.k === 'iface') { if (a === null || b === null) return a === b ? 0 : a === null ? -1 : 1; return a.t === b.t ? order(a.v, b.v, a.t.ty) : a.t.ty.id - b.t.ty.id; }
    if (u.k === 'struct') { for (const q of u.fields) { const c = order(a['_' + q.name], b['_' + q.name], q.type); if (c) return c; } return 0; }
    if (u.k === 'array') { for (let i = 0; i < a.length; i++) { const c = order(a[i], b[i], u.elem); if (c) return c; } return 0; }
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const show = (x, verb, f) => {
    if (x === null) return verb === 'v' || verb === 'T' ? pad(NIL, f) : `%!${verb}(${NIL})`;
    return pv(x.v, x.t.ty, verb, f, 0);
  };

  /** args: a Go []any. */
  const sprintf = (format, args) => {
    const a = list(args);
    let i = 0; let out = ''; let p = 0; let jumped = false;
    const n = format.length;
    while (p < n) {
      const q = format.indexOf('%', p);
      if (q < 0) { out += format.slice(p); break; }
      out += format.slice(p, q); p = q + 1;
      const f = {};
      for (; p < n; p++) {
        const c = format[p];
        if (c === '#') f.sharp = true; else if (c === '0') f.zero = true; else if (c === '+') f.plus = true; else if (c === '-') f.minus = true; else if (c === ' ') f.space = true; else break;
      }
      const index = () => { const m = /^\[(\d+)\]/.exec(format.slice(p, p + 8)); if (m) { i = Number(m[1]) - 1; p += m[0].length; jumped = true; } };
      const num = () => {
        index();
        if (format[p] === '*') { p++; const x = a[i++]; if (!x || !under(x.t.ty).int) { out += '%!(BADWIDTH)'; return undefined; } return Number(x.v); }
        const m = /^\d+/.exec(format.slice(p, p + 12)); if (!m) return undefined; p += m[0].length; return Number(m[0]);
      };
      f.wid = num();
      if (f.wid < 0) { f.minus = true; f.wid = -f.wid; }
      if (format[p] === '.') { p++; f.prec = num(); if (f.prec === undefined) f.prec = 0; }
      index();
      if (p >= n) { out += '%!(NOVERB)'; break; }
      const r = runesOf(format.slice(p, p + 4))[0]; const verb = runeBytes(r); p += verb.length;
      if (verb === '%') { out += '%'; continue; }
      if (i >= a.length || i < 0) { out += `%!${verb}(${jumped ? 'BADINDEX' : 'MISSING'})`; continue; }
      const x = a[i++];
      if (verb === 'v') { if (f.sharp) { f.sharp = false; f.sharpV = true; } if (f.plus) { f.plus = false; f.plusV = true; } }
      if (f.minus) f.zero = false;
      if (verb === 'w') out += x !== null && x.t.m.Error ? show(x, 'v', f) : x === null ? `%!w(${NIL})` : bad(x.v, x.t.ty, 'w', f);
      else out += show(x, verb, f);
    }
    if (!jumped && i < a.length) out += `%!(EXTRA ${a.slice(i).map((x) => (x === null ? NIL : `${name(x.t.ty)}=${show(x, 'v', {})}`)).join(', ')})`;
    return out;
  };
  /** The arguments a format's %w verbs name. */
  const wrapped = (format, args) => {
    const a = list(args); const out = []; let i = 0;
    for (const m of format.matchAll(/%[#0+\- ]*(\d+|\*)?(?:\.(\d+|\*))?(.)/gs)) {
      if (m[3] === '%') continue;
      if (m[1] === '*') i++;
      if (m[2] === '*') i++;
      if (m[3] === 'w' && a[i] && a[i].t.m.Error) out.push(a[i]);
      i++;
    }
    return out;
  };
  const sprintln = (args) => list(args).map((x) => show(x, 'v', {})).join(' ') + '\n';
  const sprint = (args) => { let out = ''; let was = true; list(args).forEach((x, i) => { const s = x !== null && under(x.t.ty).str; if (i && !s && !was) out += ' '; out += show(x, 'v', {}); was = !!s; }); return out; };
  /** What a panic nobody recovered prints after "panic: ". */
  const panicText = (x) => {
    if (x === null) return 'nil';
    const u = under(x.t.ty);
    if (x.t.m.Error) return R.call(x.t.m.Error(x.v)) + (/^runtime error: invalid memory/.test(x.v && x.v.msg) ? '\n[signal SIGSEGV: segmentation violation]' : '');
    if (x.t.m.String && Y.methodSet(x.t.ty).has('String')) return R.call(x.t.m.String(x.v));
    if (u.k !== 'basic') return `(${name(x.t.ty)}) ${pv(x.v, x.t.ty, 'v', { sharpV: false }, 1, true)}`;
    const s = u.str ? (x.t.ty === T.string ? x.v : quote(x.v)) : u.float ? fmtFloat(x.v, 'e', 6) : String(x.v);
    return x.t.ty.k === 'named' ? `${name(x.t.ty)}(${s})` : u.str ? s : `${name(x.t.ty)}(${s})`;
  };
  return { sprintf, sprintln, sprint, wrapped, panicText, show };
}
export { fromBytes, toBytes, Panic };
