/**
 * Runs Go. The checked tree becomes JavaScript: every Go function a generator
 * function, so a goroutine can pause anywhere. Generics are compiled once per
 * set of type arguments. rt.js is the runtime, std.js the library.
 * runGo(files, opts) -> { ok, output, error, line, file, lines, tests, race, left, stage }
 */
import * as Y from './types.js';
import * as K from './const.js';
import { toBytes, fromBytes, runeBytes, posFile, posLine, posCol } from './scan.js';
import { parse, unparen, show } from './parse.js';
import { Checker, Pkg } from './check.js';
import * as RT from './rt.js';
import { SRC, UNKNOWN, WAITS, natives } from './std.js';

const { T, under } = Y;
const std = new Map(); const stdNames = []; const stdInst = new Map(); let stdNo = 100;

function loadStd(path) {
  if (!Object.hasOwn(SRC, path) || path === 'goexit' && !loadStd.inside) return null;
  if (std.has(path)) return std.get(path);
  const no = stdNo++; stdNames[no] = path;
  const f = parse(SRC[path], no);
  const pkg = new Pkg(path, f.file.name.v || f.file.name, true);
  pkg.files.push(f.file);
  if (UNKNOWN[path]) pkg.unknown = new Set(UNKNOWN[path]);
  const was = loadStd.inside; loadStd.inside = true;
  const c = new Checker({ load: loadStd, fileName: (i) => stdNames[i] });
  c.instances = stdInst;
  c.check(pkg);
  loadStd.inside = was;
  const bad = f.errs.concat(c.errs)[0];
  if (bad) throw new Error(`std ${path}:${posLine(bad[0])}: ${bad[1]}`);
  std.set(path, pkg);
  return pkg;
}

/** Does a function's own body (not the functions inside it) hold a defer? */
function defers(s) {
  if (!s) return false;
  if (Array.isArray(s)) return s.some(defers);
  return s.k === 'Defer' || defers(s.list && s.k === 'Block' ? s.list : null) || defers(s.body) || defers(s.then) || defers(s.else) || defers(s.s)
    || !!(s.cases && s.cases.some((c) => defers(c.body)));
}
/** Is there a `go` statement anywhere in this tree? */
function hasGo(x) {
  if (Array.isArray(x)) return x.some(hasGo);
  if (!x || typeof x !== 'object' || typeof x.k !== 'string') return false;
  if (x.k === 'Go' || (x.k === 'Sel' && x.sel.v === 'Go')) return true;   // go f(), and wg.Go(f)
  for (const f of ['decls', 'body', 'list', 'then', 'else', 's', 'cases', 'x', 'f', 'args', 'lhs', 'rhs', 'vals', 'call', 'init', 'post', 'elts', 'val', 'v']) {
    const y = x[f];
    if (y && typeof y === 'object' && hasGo(y.k || Array.isArray(y) ? (Array.isArray(y) ? y.map((q) => (q && !q.k && q.body ? { k: 'c', body: q.body } : q && !q.k && q.val ? q.val : q)) : y) : null)) return true;
  }
  return false;
}

function compile(pkgs, checker, { race, entry, tests, types }) {
  const out = []; const late = []; const queue = []; const names = new Map(); const locals = new WeakMap();
  const structs = new Map(); const descs = new Map(); const keyfs = new Map(); const globals = new Map();
  let uid = 0; let F = null; let user = true; let pkgNow = null;

  const isPtr = (t) => under(t).k === 'ptr';
  const agg = (t) => { const k = under(t).k; return k === 'struct' || k === 'array'; };
  const iface = (t) => t !== T.uNil && under(t).k === 'iface';
  const ln = (n) => { const p = n.p ?? n; return posFile(p) * 1e5 + posLine(p); };
  const L = (n) => (user ? ',' + ln(n) : '');
  const nn = (c, n) => `(${c}??R.N(${user ? ln(n) : ''}))`;
  const id = (s) => `${s && s !== '_' ? s : '$'}_${++uid}`;
  const tmp = () => { const t = `$t${++uid}`; F.temps.push(t); return t; };
  const racing = () => race && user;

  // ---- types at run time

  function desc(t) {
    if (descs.has(t.id)) return `T${t.id}`;
    descs.set(t.id, t); types.set(t.id, t);
    late.push(`const T${t.id}=R.d(${t.id});`);
    const u = under(t);
    if (u.elem) desc(u.elem);
    if (u.k === 'map') desc(u.key);
    if (u.k === 'struct') for (const f of u.fields) desc(f.type);
    if (u.k !== 'iface' && (t.k === 'named' || t.k === 'ptr' || t.k === 'struct')) {
      for (const [name, r] of Y.methodSet(t)) {
        const f = method('r', t, r, 0);
        late.push(`T${t.id}.m.${name}=(r,...a)=>${f.iface ? `R.im(${f.recv},"${name}",...a)` : f.native ? `R.wrapF(${f.fn})(${f.recv},...a)` : `${f.fn}(${f.recv},...a)`};`);
      }
    }
    return `T${t.id}`;
  }
  const fname = (f, i) => (f.name === '_' ? `_$${i}` : `_${f.name}`);
  function struct(t) {
    const u = under(t);
    if (!structs.has(u)) {
      const s = `S${u.id}`; structs.set(u, s);
      const fs = u.fields.map(fname);
      out.push(() => `class ${s}{constructor(${fs}){${fs.map((f) => `this.${f}=${f};`).join('')}}
$c(){return new ${s}(${u.fields.map((f, i) => clone(`this.${fs[i]}`, f.type))})}
$s(o){${u.fields.map((f, i) => (agg(f.type) ? setAgg(`this.${fs[i]}`, f.type, `o.${fs[i]}`) : `this.${fs[i]}=o.${fs[i]}`) + ';').join('')}}}
const Z${u.id}=()=>new ${s}(${u.fields.map((f) => zero(f.type))});`);
      for (const f of u.fields) zero(f.type);
    }
    return structs.get(u);
  }
  function zero(t) {
    const u = under(t);
    if (u.k === 'struct') { struct(t); return `Z${u.id}()`; }
    if (u.k === 'array') return `R.arr(${u.len},()=>${zero(u.elem)})`;
    if (u.k === 'basic') return u.str ? '""' : u.bool ? 'false' : '0';
    return 'null';
  }
  const cloner = (t) => (agg(t) ? `(x=>${clone('x', t)})` : 'null');
  const clone = (c, t) => { const u = under(t); return u.k === 'struct' ? `${c}.$c()` : u.k === 'array' ? `R.ca(${c},${cloner(u.elem)})` : c; };
  const setAgg = (c, t, v) => (under(t).k === 'struct' ? `${c}.$s(${v})` : `R.sa(${c},${v},${cloner(under(t).elem)})`);
  function keyf(t) {
    if (!keyfs.has(t)) { desc(t); keyfs.set(t, `K${t.id}`); late.push(`const K${t.id}=R.keyf(T${t.id}.ty);`); }
    return keyfs.get(t);
  }
  function lit(c, t) {
    const u = under(t);
    if (typeof c === 'boolean') return String(c);
    if (typeof c === 'string') return JSON.stringify(c);
    if (u.float) { const v = u.bits === 32 ? Math.fround(K.toNumber(c)) : K.toNumber(c); return v < 0 ? `(${v})` : String(v); }
    const v = K.isRat(c) ? K.toInt(c) : c;
    const s = v >= -9007199254740991n && v <= 9007199254740991n ? String(v) : `${v}n`;
    return v < 0n ? `(${s})` : s;
  }

  // ---- functions and variables

  function fn(o, targs = null) {
    const key = targs && targs.length ? targs.map((t) => t.id).join(',') : '';
    let m = names.get(o); if (!m) names.set(o, m = new Map());
    if (!m.has(key)) {
      if (!o.decl.body) m.set(key, `R.n.${o.pkg.name}_${o.isMethod ? o.base.name + '_' : ''}${o.name}`);
      else { const s = `F${++uid}_${o.name}`; m.set(key, s); queue.push({ o, targs: key ? targs : null, s }); }
    }
    return m.get(key);
  }
  const native = (o) => !o.decl.body;
  const waits = (f) => WAITS.has(f.slice(4));
  const funcOf = (n) => { const u = unparen(n); const q = n.inst || u.inst; return q ? [q.o, q.targs] : u.o && u.o.k === 'func' ? [u.o, null] : null; };

  const boxed = (o) => !agg(o.type) && !!(o.addr || (race && !o.std && (o.captured || o.global) && !(o.pkg && o.pkg.std)));
  function vname(o) {
    if (o.global) { if (!globals.has(o)) globals.set(o, `G${++uid}_${o.name}`); return globals.get(o); }
    if (!locals.has(o)) locals.set(o, id(o.name));
    return locals.get(o);
  }
  const init = (o, c) => `${vname(o)}=${boxed(o) ? `new Box(${c})` : c}`;

  // ---- places: what can stand left of =

  /** Walk embedded fields. */
  function walk(c, t, path, n) {
    for (const f of path) { if (isPtr(t)) { c = nn(c, n); } c += `._${f.name}`; t = f.type; }
    return [c, t];
  }
  const nameOf = (n) => JSON.stringify(show(n));
  function rooted(n) { // could another goroutine reach this field?
    const u = unparen(n);
    if (isPtr(u.t)) return true;
    if (u.k === 'Name') return !!(u.o && (u.o.captured || u.o.global));
    if (u.k === 'Sel' && u.sk === 'field') return rooted(u.x);
    if (u.k === 'Sel') return true;
    return u.k === 'Unary' || (u.k === 'Index' && u.kind === 'array' && rooted(u.x));
  }
  function place(n0, stable = false) {
    const n = unparen(n0); const pre = [];
    const p = (c) => { if (!stable || /^[\w$.]+$/.test(c)) return c; const t = tmp(); pre.push(`${t}=${c}`); return t; };
    const t = n.t; const l = L(n);
    const done = (get, set) => (agg(t) ? { pre, get, set: (v) => setAgg(get(), t, v) } : { pre, get, set });
    if (n.k === 'Name' && n.v === '_') return { pre, get: () => '0', set: (v) => v };
    if (n.k === 'Name' || (n.k === 'Sel' && n.sk === 'pkg')) {
      const v = vname(n.o);
      if (!boxed(n.o)) return done(() => v, (x) => `${v}=${x}`);
      const watch = racing() && (n.o.captured || n.o.global);
      return done(() => (watch ? `R.rd(${v},"v",${nameOf(n)}${l}).v` : `${v}.v`), (x) => (watch ? `R.wr(${v},"v",${nameOf(n)}${l}).v=${x}` : `${v}.v=${x}`));
    }
    if (n.k === 'Sel') {
      let [c, ct] = walk(e(n.x), n.x.t, n.path || [], n);
      if (isPtr(ct)) c = nn(c, n);
      const f = `_${n.field.name}`; const o = p(c);
      if (racing() && !agg(t) && rooted(n.x)) return done(() => `R.rd(${o},"${f}",${nameOf(n)}${l}).${f}`, (x) => `R.wr(${o},"${f}",${nameOf(n)}${l}).${f}=${x}`);
      return done(() => `${o}.${f}`, (x) => `${o}.${f}=${x}`);
    }
    if (n.k === 'Unary') { const o = p(nn(e(n.x), n)); return agg(t) ? done(() => o) : done(() => `${o}.v`, (x) => `${o}.v=${x}`); }
    if (n.kind === 'map') {
      const u = under(n.x.t); const m = p(e(n.x)); const k = p(conv(n.idx[0], u.key));
      const w = (f, c) => (racing() ? `R.${f}(${c},"*",${nameOf(n.x)}${l})` : c);
      return { pre, get: () => `R.mg(${w('rd', m)},${k},${zero(u.elem)})`, set: (v) => `R.ms(${w('wr', m)},${k},${v}${user ? l : ''})` };
    }
    if (n.kind === 'slice') {
      const s = p(e(n.x)); const i = p(e(n.idx[0]));
      if (racing() && !agg(t)) return done(() => `R.gr(${s},${i},${nameOf(n)}${l})`, (v) => `R.pr(${s},${i},${v},${nameOf(n)}${l})`);
      return done(() => `R.g(${s},${i}${l})`, (v) => `R.p(${s},${i},${v}${l})`);
    }
    const a = tmp(); const i = p(e(n.idx[0])); // an array, or a pointer to one
    const base = isPtr(n.x.t) ? nn(e(n.x), n) : e(n.x);
    if (stable) pre.push(`${a}=${base}`);
    const at = `${stable ? a : `(${a}=${base})`}[R.x(${a},${i}${l})]`;
    return done(() => at, (v) => `${at}=${v}`);
  }
  function addr(n0, n1) {
    const n = unparen(n0); const l = L(n);
    if (n.k === 'CompLit') return agg(n.t) ? e(n) : `new Box(${e(n)})`;
    if (agg(n.t)) return e(n);
    if (n.k === 'Name' || n.sk === 'pkg') return vname(n.o);
    if (n.k === 'Unary') return e(n.x);
    if (n.k === 'Sel') { let [c, ct] = walk(e(n.x), n.x.t, n.path || [], n); if (isPtr(ct)) c = nn(c, n); return `new FP(${c},"_${n.field.name}")`; }
    if (n.kind === 'slice') return `R.ep(${e(n.x)},${e(n.idx[0])}${l})`;
    const a = tmp();
    return `new FP(${a}=${isPtr(n.x.t) ? nn(e(n.x), n) : e(n.x)},R.x(${a},${e(n.idx[0])}${l}))`;
  }

  /** How to call the method `r` (from lookup) on code `c` of type `t`. */
  function method(c, t, r, n, node = null) {
    const [w, wt] = walk(c, t, r.path, n);
    if (r.iface) return { iface: true, recv: nn(w, n) };
    const m = r.method; const o = m.decl;
    const f = fn(o, m.targs);
    let recv = w;
    if (m.ptr) {
      if (!isPtr(wt) && !agg(wt)) recv = r.path.length ? w.replace(/\.(_\w+)$/, (_, q) => `,"${q}")`).replace(/^/, 'new FP(') : node ? addr(node) : w;
    } else if (wt.k === 'ptr') recv = agg(wt.elem) ? clone(nn(w, n), wt.elem) : `${nn(w, n)}.v`;
    else recv = clone(w, wt);
    return { fn: f, recv, native: native(o), o };
  }

  // ---- expressions

  const isConst = (n) => n.m === 'const' && n.c !== null && n.c !== undefined;
  const fresh = (n0) => { const n = unparen(n0); return (n.k === 'Call' && n.ck !== 'conv') || n.k === 'CompLit' || (n.k === 'Unary' && n.op === '<-'); };
  /** A value that may be kept: structs and arrays are copied. */
  const own = (n) => (agg(n.t) && !fresh(n) ? clone(e(n), n.t) : e(n));
  const box = (c, t) => `{t:${desc(Y.defaultType(t))},v:${c}}`;
  const convCode = (c, from, to) => (iface(to) && !iface(from) ? box(c, from) : c);
  function conv(n, t) {
    if (n.m === 'nil' || n.t === T.uNil) return 'null';
    if (iface(t)) return iface(n.t) ? e(n) : box(isConst(n) ? lit(n.c, Y.defaultType(n.t)) : own(n), n.t);
    if (isConst(n)) return lit(n.c, t);
    return own(n);
  }
  /** Bring a JavaScript number back into a small integer type. */
  function fit(c, u) {
    if (u.bits === 32) return u.uns ? `(${c}>>>0)` : `(${c}|0)`;
    return u.uns ? `(${c}&${2 ** u.bits - 1})` : `(${c}<<${32 - u.bits}>>${32 - u.bits})`;
  }
  function arith(op, a, b, t, n) {
    const u = under(t); const l = L(n);
    if (u.str) return `(${a}+${b})`;
    if (u.float) { const c = `(${a}${op}${b})`; return u.bits === 32 ? `Math.fround${c}` : c; }
    const big = u.bits === 64; const s = u.uns ? 'u' : '';
    if (op === '<<') return `R.shl(${a},${b},${u.bits},${!!u.uns}${l})`;
    if (op === '>>') return `R.shr(${a},${b}${l})`;
    if (op === '/') { const c = `R.div${s}(${a},${b}${l})`; return big ? c : fit(c, u); }
    if (op === '%') return `R.rem(${a},${b}${l})`;
    if (big) {
      const f = { '+': 'add' + s, '-': 'sub' + s, '*': 'mul' + s, '&': 'and', '|': 'or', '^': 'xor', '&^': 'andnot' }[op];
      return `${f}(${a},${b}${'&|^&^'.includes(op) ? `,${!!u.uns}` : ''})`;
    }
    if (op === '*' && u.bits === 32) return u.uns ? `(Math.imul(${a},${b})>>>0)` : `Math.imul(${a},${b})`;
    return fit(op === '&^' ? `(${a}&~${b})` : `(${a}${op}${b})`, u);
  }
  function compare(op, x, y, n) {
    const not = op === '!=' ? '!' : '';
    const nil = (q) => q.m === 'nil' || q.t === T.uNil;
    if (op === '==' || op === '!=') {
      if (nil(x) || nil(y)) return `(${nil(x) ? (nil(y) ? 'null' : e(y)) : e(x)}${not || '='}==null)`;
      if (iface(x.t) || iface(y.t)) return `${not}R.ie(${conv(x, Y.any)},${conv(y, Y.any)}${L(n)})`;
      const t = Y.isUntyped(x.t) ? y.t : x.t;
      if (agg(t)) return `${not}R.eq(${desc(t)}.ty,${e(x)},${e(y)}${L(n)})`;
      if (isPtr(t) && !agg(under(t).elem)) return `${not}R.pe(${e(x)},${e(y)})`;
      return `(${val(x, t)}${not || '='}==${val(y, t)})`;
    }
    const t = Y.isUntyped(x.t) ? y.t : x.t;
    return `(${val(x, t)}${op}${val(y, t)})`;
  }
  const val = (n, t) => (isConst(n) ? lit(n.c, t) : e(n));

  function e(n) {
    if (isConst(n)) return lit(n.c, n.t);
    if (n.m === 'nil') return 'null';
    switch (n.k) {
      case '$raw': return n.code;
      case 'Paren': return e(n.x);
      case 'Name': case 'Sel': case 'Index': {
        const f = n.sk === 'field' ? null : funcOf(n);
        if (f && n.sk !== 'method' && n.sk !== 'mexpr') { const s = fn(f[0], f[1]); return native(f[0]) && !waits(s) ? `R.wrapF(${s})` : s; }
        if (n.k === 'Name' || n.sk === 'pkg' || n.sk === 'field') return place(n).get();
        if (n.sk === 'method') {
          const r = method(e(n.x), n.x.t, { ...n.look, method: n.method, path: n.path || n.look.path }, n, n.x);
          if (r.iface) return `(r=>(...a)=>R.im(r,"${n.sel.v}",...a))(${r.recv})`;
          return `(r=>(...a)=>${r.native && !waits(r.fn) ? `R.wrapF(${r.fn})` : r.fn}(r,...a))(${r.recv})`;
        }
        if (n.sk === 'mexpr') {
          const rt = n.t.params[0];
          return iface(rt) ? `((r,...a)=>R.im(${nn('r', n)},"${n.sel.v}",...a))` : `((r,...a)=>${desc(rt)}.m.${n.sel.v}(r,...a))`;
        }
        if (n.kind === 'string') return `R.sx(${val(n.x, T.string)},${e(n.idx[0])}${L(n)})`;
        if (n.two) { const u = under(n.x.t); return `R.mg2(${e(n.x)},${conv(n.idx[0], u.key)},${zero(u.elem)})`; }
        return place(n).get();
      }
      case 'SliceE': {
        const g = (x) => (x ? e(x) : 'undefined'); const lo = n.lo ? e(n.lo) : '0';
        if (n.kind === 'string') return `R.ss(${val(n.x, T.string)},${lo},${g(n.hi)}${L(n)})`;
        return `R.sl${n.kind === 'array' ? 'a' : ''}(${isPtr(n.x.t) ? nn(e(n.x), n) : e(n.x)},${lo},${g(n.hi)},${g(n.max)}${L(n)})`;
      }
      case 'Assert': return n.two ? `R.as2(${e(n.x)},${desc(n.type.t)},${zero(n.type.t)})` : `R.as(${e(n.x)},${desc(n.type.t)},${desc(n.x.t)}${L(n)})`;
      case 'Unary': {
        if (n.op === '*') return place(n).get();
        if (n.op === '&') return addr(n.x);
        if (n.op === '<-') return `(yield* R.recv${n.two ? 2 : ''}(${e(n.x)},${zero(under(n.x.t).elem)}${L(n)}))`;
        const x = val(n.x, n.t); const u = under(n.t);
        if (n.op === '!') return `!${x}`;
        if (n.op === '+') return x;
        if (n.op === '-') return u.float ? `(-${x})` : arith('-', '0', x, n.t, n);
        return u.uns ? arith('^', x, u.bits === 64 ? '18446744073709551615n' : String(2 ** u.bits - 1), n.t, n) : arith('^', x, '(-1)', n.t, n);
      }
      case 'Binary':
        if (n.op === '&&' || n.op === '||') return `(${e(n.x)}${n.op}${e(n.y)})`;
        if (['==', '!=', '<', '<=', '>', '>='].includes(n.op)) return compare(n.op, n.x, n.y, n);
        return arith(n.op, val(n.x, n.t), n.op === '<<' || n.op === '>>' ? e(n.y) : val(n.y, n.t), n.t, n);
      case 'FuncLit': return `(${func(n.fn, '', n.body)})`;
      case 'CompLit': return complit(n);
      case 'Call': return n.ck === 'conv' ? convert(n) : n.ck === 'builtin' ? builtin(n) : call(n);
      default: throw new Error(`cannot compile ${n.k}`);
    }
  }
  function complit(n) {
    const t = n.base; const u = under(t);
    if (u.k === 'struct') {
      const s = struct(t); const at = new Map(n.elts.map((q) => [q.field, q.val]));
      return `new ${s}(${u.fields.map((f) => (at.has(f) ? conv(at.get(f), f.type) : zero(f.type)))})`;
    }
    if (u.k === 'map') return `R.map(${keyf(u.key)},[${n.elts.map((q) => `[${conv(q.key, u.key)},${conv(q.val, u.elem)}]`)}])`;
    const len = u.k === 'array' ? u.len : n.len;
    const inOrder = n.elts.every((q, i) => q.at === i);
    const at = new Map(n.elts.map((q) => [q.at, q.val]));
    const a = inOrder && n.elts.length === len ? `[${n.elts.map((q) => conv(q.val, u.elem))}]`
      : len > 5000 ? `Object.assign(R.arr(${len},()=>${zero(u.elem)}),{${n.elts.map((q) => `${q.at}:${conv(q.val, u.elem)}`)}})`
        : `[${Array.from({ length: len }, (_, i) => (at.has(i) ? conv(at.get(i), u.elem) : zero(u.elem)))}]`;
    return u.k === 'array' ? a : `mk(${a})`;
  }
  function convert(n) {
    const x = n.args[0]; const to = under(n.t); const from = under(x.t);
    if (iface(n.t) || x.m === 'nil' || x.t === T.uNil) return conv(x, n.t);
    const c = isConst(x) && !(to.str && from.int) ? lit(x.c, to.k === 'basic' && !to.str ? n.t : x.t) : e(x);
    if (to.str) return from.int ? `runeBytes(Number(${c}))` : from.str ? c : under(from.elem) === T.uint8 ? `b2s(${c})` : `r2s(${c})`;
    if (from.str) return under(to.elem) === T.uint8 ? `s2b(${c})` : `s2r(${c})`;
    if (to.int && from.float) return `f2i(${c},${to.bits},${!!to.uns})`;
    if (to.int && from.int) return from === to || (to.bits > from.bits && !(to.uns && !from.uns)) || isConst(x) ? c : `wrap(${c},${to.bits},${!!to.uns})`;
    if (to.float) { const q = from.int && from.bits === 64 ? `Number(${c})` : c; return to.bits === 32 ? `Math.fround(${q})` : q; }
    return c;
  }

  /** The arguments of a call, converted and packed. */
  function args(n) {
    const { sig } = n; let l;
    if (n.spread) { const t = tmp(); const ts = n.args[0].t.list; l = ts.map((q, i) => convCode(`${i ? t : `(${t}=${e(n.args[0])})`}[${i}]`, q, n.params[i])); } else l = n.args.map((a, i) => conv(a, n.dots && i === n.args.length - 1 ? sig.params[i] : n.params[i]));
    if (sig.variadic && !n.dots) { const k = sig.params.length - 1; const rest = l.slice(k); l = [...l.slice(0, k), rest.length ? `mk([${rest}])` : 'null']; }
    return l;
  }
  /** { parts, make(parts), wait, rec }: a call taken apart, for go and defer too. */
  function pieces(n) {
    const f = unparen(n.f); const f0 = funcOf(n.f);
    if (f.k === 'Sel' && f.sk === 'method') {
      const r = method(e(f.x), f.x.t, { ...f.look, method: f.method, path: f.path || f.look.path }, f, f.x);
      const a = args(n);
      if (r.iface) return { parts: [r.recv, ...a], make: ([q, ...w]) => `R.im(${[q, `"${f.sel.v}"`, ...w]})`, wait: true, rec: true };
      const line = user && r.o.pkg.std && !r.native ? [`R.L=${ln(n)}`] : [];
      return { parts: [r.recv, ...a], make: (p) => `${r.fn}(${[...p, ...line]})`, wait: !r.native || waits(r.fn), rec: !r.native && !!r.o.decl.fn && r.o.decl.fn.recovers };
    }
    if (f0 && f.sk !== 'mexpr') {
      const s = fn(...f0); const nat = native(f0[0]); const line = user && f0[0].pkg.std && f0[0].pkg.name !== 'math' ? [`R.L=${ln(n)}`] : [];
      return { parts: args(n), make: (p) => `${s}(${[...p, ...line]})`, wait: !nat || waits(s), rec: !nat && (!f0[0].decl.fn || f0[0].decl.fn.recovers) };
    }
    const lit1 = f.k === 'FuncLit';
    const c = lit1 ? e(f) : nn(e(n.f), n);
    return { parts: [c, ...args(n)], make: ([q, ...p]) => `${q}(${p})`, wait: true, rec: lit1 ? f.fn.recovers : true };
  }
  function call(n) { const p = pieces(n); return p.wait ? `(yield* ${p.make(p.parts)})` : p.make(p.parts); }

  function builtin(n) {
    const a = n.args; const l = L(n);
    switch (n.name) {
      case 'len': case 'cap': {
        const c = e(a[0]);
        return n.kind === 'string' ? `${c}.length` : n.kind === 'array' ? `${under(isPtr(a[0].t) ? under(a[0].t).elem : a[0].t).len}` : n.kind === 'map' ? `R.ml(${c})` : n.kind === 'chan' ? `R.c${n.name}(${c})` : `R.${n.name}(${c})`;
      }
      case 'append': {
        const el = under(n.t).elem; const s = conv(a[0], n.t); const z = `${RT.sizeOf(el)},()=>${zero(el)}`;
        if (a.length === 1) return s;
        if (n.fromString) return `R.apps(${s},s2b(${val(a[1], T.string)}),${z},null)`;
        if (n.dots) return `R.apps(${s},${conv(a[1], a[1].t === T.uNil ? n.t : a[1].t)},${z},${cloner(el)})`;
        const vs = a.slice(1).map((x) => conv(x, el));
        return vs.length === 1 ? `R.app1(${s},${vs[0]},${z})` : `R.app(${s},[${vs}],${z})`;
      }
      case 'copy': return `R.copy(${e(a[0])},${n.fromString ? `s2b(${val(a[1], T.string)})` : e(a[1])},${cloner(under(a[0].t).elem)})`;
      case 'delete': { const m = e(a[0]); return `R.md(${racing() ? `R.wr(${m},"*",${nameOf(a[0])}${l})` : m},${conv(a[1], under(a[0].t).key)})`; }
      case 'make': {
        const u = under(n.t);
        if (u.k === 'map') return `R.map(${keyf(u.key)})`;
        if (u.k === 'chan') return `R.chan(${a[1] ? e(a[1]) : 0}${l})`;
        if (a[2]) return `R.make(${e(a[1])},${e(a[2])},()=>${zero(u.elem)}${l})`;
        const t = tmp(); return `R.make(${t}=${e(a[1])},${t},()=>${zero(u.elem)}${l})`;
      }
      case 'new': { const t = under(n.t).elem; return agg(t) ? zero(t) : `new Box(${a[0].m === 'type' ? zero(t) : conv(a[0], t)})`; }
      case 'panic': return `R.panic(${conv(a[0], Y.any)}${l})`;
      case 'recover': return F.recovers ? 'R.recover($R)' : 'null';
      case 'close': return `R.close(${e(a[0])}${l})`;
      case 'clear': return n.kind === 'map' ? `R.clearMap(${e(a[0])})` : `R.clearSlice(${e(a[0])},()=>${zero(under(a[0].t).elem)})`;
      case 'min': case 'max': return `R.${n.name}([${a.map((x) => val(x, n.t))}])`;
      case 'print': case 'println': return `R.write([${a.map((x) => e(x))}].join(${n.name === 'print' ? '""' : '" "'})${n.name === 'print' ? '' : '+"\\n"'})`;
      default: throw new Error(`cannot compile ${n.name}`);
    }
  }

  // ---- statements

  const types2 = (n) => (n.t.k === 'tuple' ? n.t.list : [n.t, T.bool]);
  /** Statements that are one JavaScript expression. */
  function simple(s) {
    switch (s.k) {
      case 'ExprS': return e(s.x);
      case 'Send': return `(yield* R.send(${e(s.ch)},${conv(s.v, under(s.ch.t).elem)}${L(s)}))`;
      case 'IncDec': { const p = place(s.x, true); return seq([...p.pre, p.set(arith(s.op[0], p.get(), '1', s.x.t, s))]); }
      case 'Assign': {
        const { lhs, rhs } = s;
        if (s.op) {
          const p = place(lhs[0], true); const y = s.bin.y;
          return seq([...p.pre, p.set(arith(s.op, p.get(), s.op === '<<' || s.op === '>>' ? e(y) : val(y, lhs[0].t), lhs[0].t, s))]);
        }
        if (lhs.length === 1) return place(lhs[0]).set(blank(lhs[0]) ? conv(rhs[0], Y.defaultType(rhs[0].t)) : agg(lhs[0].t) ? conv(rhs[0], lhs[0].t) : conv(rhs[0], lhs[0].t));
        const ps = lhs.map((x) => place(x, true));
        const pre = ps.flatMap((p) => p.pre);
        if (rhs.length === 1) {
          const t = tmp(); const ts = types2(rhs[0]);
          return seq([...pre, `${t}=${e(rhs[0])}`, ...ps.map((p, i) => p.set(convCode(`${t}[${i}]`, ts[i], blank(lhs[i]) ? ts[i] : lhs[i].t)))]);
        }
        const ts = rhs.map(() => tmp());
        return seq([...pre, ...rhs.map((x, i) => `${ts[i]}=${conv(x, blank(lhs[i]) ? Y.defaultType(x.t) : lhs[i].t)}`), ...ps.map((p, i) => p.set(ts[i]))]);
      }
      default: throw new Error(`cannot compile ${s.k}`);
    }
  }
  const blank = (x) => x.k === 'Name' && x.v === '_';
  const seq = (l) => (l.length === 1 ? l[0] : `(${l.join(',')})`);

  /** New variables from values: "a=1,b=2" to follow `let`. */
  function fill(objs, vals) {
    if (!vals.length) return objs.map((o) => init(o, zero(o.type)));
    if (vals.length === objs.length) return objs.map((o, i) => init(o, conv(vals[i], o.type)));
    const q = id('$q'); const ts = types2(vals[0]);
    return [`${q}=${e(vals[0])}`, ...objs.map((o, i) => init(o, convCode(`${q}[${i}]`, ts[i], o.type)))];
  }
  function define(s) {
    if (s.lhs.every((x) => x.isNew)) return `let ${fill(s.lhs.map((x) => x.o), s.rhs)};`;
    const fresh1 = s.lhs.filter((x) => x.isNew && !blank(x)).map((x) => init(x.o, zero(x.o.type)));
    for (const x of s.lhs) if (blank(x)) x.t = T.int;
    return `${fresh1.length ? `let ${fresh1};` : ''}${simple({ ...s, k: 'Assign', op: null })};`;
  }

  const tick = () => (user ? 'if(--R.f<0)yield R.pre();' : '');
  const block = (l) => l.map(stmt).join('\n');
  function push(s, kind, f) { const lab = `L${++uid}`; F.ctl.push({ s, kind, lab }); const r = f(lab); F.ctl.pop(); return r; }

  /** Leave through the bodies of range-over-func loops, if any, then do `f` outside. */
  function leave(min, f) {
    let b = -1;
    for (let i = F.ctl.length - 1; i >= min; i--) if (F.ctl[i].kind === 'bound') { b = i; break; }
    if (b < 0) return f();
    const bound = F.ctl[b]; const code = bound.exits.length + 1;
    bound.exits.push(() => leave(min, f));
    return `{${bound.x}=${code};return false;}`;
  }
  function branch(s) {
    if (s.tok === 'fallthrough') return '';
    let i = F.ctl.length - 1;
    for (; i >= 0; i--) { const c = F.ctl[i]; if (c.kind !== 'bound' && (s.target ? c.s === s.target : s.tok === 'break' || c.kind !== 'switch')) break; }
    const c = F.ctl[i];
    if (c.kind === 'func') { // the body of this loop is a function of its own
      const mine = s.tok === 'continue' ? 'return true;' : 'return false;';
      const inner = F.ctl.slice(i + 2).some((q) => q.kind === 'bound');
      return inner ? leave(i + 2, () => mine) : mine;
    }
    return leave(i + 1, () => `${s.tok} ${c.lab};`);
  }
  function give(vals) { // vals: codes, or null for a bare return
    const rs = F.fn.results; const slot = (o) => (boxed(o) ? `${vname(o)}.v` : vname(o));
    if (F.defer) {
      if (vals && vals.length) { const t = vals.map(() => tmp()); return `${vals.map((v, i) => `${t[i]}=${v};`).join('')}${rs.map((o, i) => `${slot(o)}=${t[i]};`).join('')}break $B;`; }
      return 'break $B;';
    }
    const l = vals || (F.fn.named ? rs.map(slot) : []);
    return l.length > 1 ? `return [${l}];` : `return ${l[0] || ''};`;
  }
  function ret(s) {
    const rs = F.fn.results; let vals = null; let pre = '';
    if (s.list.length) {
      if (s.list.length === rs.length) vals = s.list.map((x, i) => conv(x, rs[i].type));
      else { const t = tmp(); pre = `${t}=${e(s.list[0])};`; vals = rs.map((o, i) => convCode(`${t}[${i}]`, s.list[0].t.list[i], o.type)); }
    }
    if (F.ctl.some((c) => c.kind === 'bound')) {
      if (vals) { const t = vals.map(() => tmp()); pre += vals.map((v, i) => `${t[i]}=${v};`).join(''); vals = t; }
      return pre + leave(0, () => give(vals));
    }
    return pre + give(vals);
  }

  function stmt(s) {
    if (!s) return '';
    const at = user && s.p !== undefined && !['Block', 'Labeled', 'For', 'Empty'].includes(s.k) ? `R.L=${ln(s)};` : '';
    switch (s.k) {
      case 'Empty': return '';
      case 'Block': return `{${block(s.list)}}`;
      case 'Labeled': return stmt(s.s);
      case 'DeclS': return (s.decls || [s.decl]).map((d) => (d.k === 'Var' ? `${at}let ${fill(d.objs, d.vals || [])};` : '')).join('');
      case 'Define': return at + define(s);
      case 'If': {
        const t = `if(${e(s.cond)})${stmt(s.then)}${s.else ? `else ${s.else.k === 'If' ? `{${stmt(s.else)}}` : stmt(s.else)}` : ''}`;
        return s.init ? `{${stmtInit(s.init)}${at}${t}}` : at + t;
      }
      case 'For': return forS(s);
      case 'Range': return at + rangeS(s);
      case 'Switch': return at + switchS(s);
      case 'TypeSwitch': return at + typeSwitch(s);
      case 'Select': return at + selectS(s);
      case 'Return': return at + ret(s);
      case 'Branch': return branch(s);
      case 'Go': case 'Defer': return at + later(s);
      default: return `${at}${simple(s)};`;
    }
  }
  const stmtInit = (s) => (s ? stmt(s) : '');

  function later(s) {
    const n = unparen(s.call); let p;
    if (n.ck === 'builtin') {
      // evaluate the arguments now, do the work later
      const raw = n.args.map((a) => (a.m === 'type' ? a : { k: '$raw', p: a.p, m: a.m === 'nil' ? 'nil' : 'value', t: Y.defaultType(a.t), code: id('$a'), src: a }));
      const parts = raw.filter((a) => a.k === '$raw');
      p = { parts: parts.map((a) => (a.m === 'nil' ? 'null' : conv(a.src, a.t))), names: parts.map((a) => a.code), make: () => builtin({ ...n, args: raw }), wait: false, rec: n.name === 'recover' };
    } else p = pieces(n);
    const a = p.names || p.parts.map(() => id('$a'));
    const body = p.make(a);
    if (s.k === 'Defer') return `$D.d.push(((${a})=>[()=>${body},${!!p.rec}])(${p.parts}));`;
    return p.wait ? `R.go(${p.make(p.parts)}${L(s)});` : `R.go(((${a})=>R.wrapF(()=>${body})())(${p.parts})${L(s)});`;
  }

  function forS(s) {
    return push(s, 'loop', (lab) => {
      let pre = ''; let head = ''; let renew = '';
      const i = s.init;
      if (i && i.k === 'Define' && i.lhs.every((x) => x.isNew)) {
        head = `let ${fill(i.lhs.map((x) => x.o), i.rhs)}`;
        renew = i.lhs.filter((x) => boxed(x.o)).map((x) => `${vname(x.o)}=new Box(${vname(x.o)}.v)`).join(',');
      } else pre = stmtInit(i);
      const cond = s.cond ? `${user ? `R.L=${ln(s)},` : ''}${e(s.cond)}` : '';
      const post = [renew, s.post ? simple(s.post) : ''].filter(Boolean).join(',');
      const t = `${lab}:for(${head};${cond};${post}){${tick()}${block(s.body.list)}}`;
      return pre ? `{${pre}${t}}` : t;
    });
  }

  function bind(s, codes) {
    return s.lhs.slice(0, 2).map((x, i) => {
      if (blank(x) || !codes[i]) return '';
      const [c, t] = codes[i];
      if (s.def) return `let ${init(x.o, clone(c, t))};`;
      const p = place(x, true);
      return seq([...p.pre, p.set(convCode(clone(c, t), t, x.t))]) + ';';
    }).join('');
  }
  function rangeS(s) {
    const [i, m, q, w] = ['$i', '$m', '$n', '$w'].map(id);
    const x = s.x; const body = () => block(s.body.list);
    const usesV = s.lhs[1] && !blank(s.lhs[1]);
    if (s.kind === 'func') return rangeFunc(s);
    return push(s, 'loop', (lab) => {
      switch (s.kind) {
        case 'int': return `${lab}:for(let ${i}=0,${q}=${val(x, s.kt)};${i}<${q};${i}++){${tick()}${bind(s, [[i, s.kt]])}${body()}}`;
        case 'slice': {
          const g = racing() && usesV && !agg(s.vt) ? `R.gr(${m},${i},${JSON.stringify(`${show(x)}[…]`)}${L(s)})` : `${m}.a[${m}.o+${i}]`;
          return `${lab}:for(let ${m}=${e(x)},${q}=R.len(${m}),${i}=0;${i}<${q};${i}++){${tick()}${bind(s, [[i, T.int], [g, s.vt]])}${body()}}`;
        }
        case 'array': { const a = isPtr(x.t) ? nn(e(x), s) : usesV && !fresh(x) ? clone(e(x), x.t) : e(x); return `${lab}:for(let ${m}=${a},${i}=0;${i}<${m}.length;${i}++){${tick()}${bind(s, [[i, T.int], [`${m}[${i}]`, s.vt]])}${body()}}`; }
        case 'string': return `${lab}:for(let ${m}=${val(x, T.string)},${i}=0,${w}=0;${i}<${m}.length;${i}+=${w}){${tick()}const ${q}=decode(${m},${i});${w}=${q}[1];${bind(s, [[i, T.int], [`${q}[0]`, T.int32]])}${body()}}`;
        case 'map': { const c = e(x); return `{const ${m}=${racing() ? `R.rd(${c},"*",${nameOf(x)}${L(s)})` : c};${lab}:for(const ${q} of R.me(${m})){if(!R.mh(${m},${q}))continue;${tick()}${bind(s, [[`${q}[0]`, s.kt], [`${q}[1]`, s.vt]])}${body()}}}`; }
        default: return `{const ${m}=${e(x)};${lab}:for(;;){${user ? `R.L=${ln(s)};` : ''}const ${q}=yield* R.recv2(${m},undefined${L(s)});if(!${q}[1])break;${tick()}${bind(s, [[`${q}[0]`, s.kt]])}${body()}}}`;
      }
    });
  }
  function rangeFunc(s) {
    const xs = id('$x'); const a = id('$a'); const b = id('$b');
    const f = nn(e(s.x), s);
    const exits = [];
    F.ctl.push({ s, kind: 'func' }, { kind: 'bound', x: xs, exits });
    const body = `${bind(s, [[a, s.kt], [b, s.vt]])}${tick()}${block(s.body.list)}`;
    F.ctl.length -= 2;
    let tail = '';
    for (let i = 0; i < exits.length; i++) tail += `if(${xs}===${i + 1}){${exits[i]()}}`;
    return `{let ${xs}=0;yield* ${f}(function*(${a},${b}){${body}
return true;});${tail}}`;
  }

  function cases(s, idx, bodies) {
    return push(s, 'switch', (lab) => `${lab}:switch(${idx()}){${s.cases.map((c, i) => {
      const last = c.body[c.body.length - 1];
      return `${c.list || c.comm ? `case ${i}` : 'default'}:{${bodies ? bodies(c, i) : ''}${block(c.body)}${last && last.k === 'Branch' && last.tok === 'fallthrough' ? '' : `break ${lab};`}}`;
    }).join('\n')}}`);
  }
  function switchS(s) {
    const v = id('$v'); let tag = null; let pre = '';
    const first = stmtInit(s.init);
    if (s.tag) { tag = { k: '$raw', m: 'value', t: Y.defaultType(s.tag.t), p: s.p, code: v }; pre = `const ${v}=${conv(s.tag, tag.t)};`; }
    const idx = () => s.cases.map((c, i) => (c.list ? `${c.list.map((x) => (tag ? compare('==', tag, x, x) : e(x))).join('||')}?${i}:` : '')).join('') + '-1';
    return `{${first}${pre}${cases(s, idx)}}`;
  }
  function typeSwitch(s) {
    const v = id('$v'); const first = stmtInit(s.init);
    const idx = () => s.cases.map((c, i) => (c.list ? `${c.list.map((x) => (x.t === T.uNil ? `${v}===null` : `R.is(${v},${desc(x.t)})`)).join('||')}?${i}:` : '')).join('') + '-1';
    return `{${first}const ${v}=${e(s.x)};${cases(s, idx, (c) => (c.o ? `let ${init(c.o, iface(c.o.type) ? v : clone(`${v}.v`, c.o.type))};` : ''))}}`;
  }
  function selectS(s) {
    const r = id('$r');
    const cs = s.cases.map((c) => (!c.comm ? '[null]' : c.rx ? `[${e(c.rx.x)},false,${zero(under(c.rx.x.t).elem)}]` : `[${e(c.comm.ch)},true,${conv(c.comm.v, under(c.comm.ch.t).elem)}]`));
    return `{const ${r}=yield* R.select([${cs}],${s.cases.some((c) => !c.comm)}${L(s)});${cases(s, () => `${r}[0]`, (c) => {
      if (!c.rx || c.comm.k === 'ExprS') return '';
      const ts = [under(c.rx.x.t).elem, T.bool];
      return c.comm.lhs.map((x, i) => {
        if (blank(x)) return '';
        const code = `${r}[${i + 1}]`;
        return x.isNew ? `let ${init(x.o, code)};` : `${place(x).set(convCode(code, ts[i], x.t))};`;
      }).join('');
    })}}`;
  }

  /** One Go function as a generator function. */
  function func(f, name, body, recv = null) {
    const was = F;
    F = { fn: f, temps: [], ctl: [], defer: defers(body), recovers: !!f.recovers };
    let start = '';
    const ps = [...(recv ? [recv] : []), ...f.params].map((o) => { const v = vname(o); if (!boxed(o)) return v; start += `let ${v}=new Box($${v});`; return `$${v}`; });
    if (F.recovers) start += 'const $R=R.pend;R.pend=null;';
    if (F.defer || f.named) for (const o of f.results) start += `let ${init(o, zero(o.type))};`;
    let code = block(body.list);
    if (F.defer) {
      F.defer = false; const l = f.results.map((o) => (boxed(o) ? `${vname(o)}.v` : vname(o)));
      code = `const $D=R.frame();$B:{try{${code}}catch(e){$D.p=R.pan(e);}}yield* R.runDefers($D);return ${l.length > 1 ? `[${l}]` : l[0] || ''};`;
    }
    const s = `function* ${name}(${ps}){${F.temps.length ? `let ${F.temps};` : ''}${start}${tick()}${code}}`;
    F = was;
    return s;
  }

  // ---- the whole program

  const boot = { temps: [], ctl: [], fn: { results: [] } };
  let main = '';
  for (const p of pkgs) {
    F = boot; user = !p.std; pkgNow = p;
    for (const g of p.varOrder) {
      const objs = g.objs; const vals = g.decl.vals || [];
      for (const o of objs) late.push(() => `let ${init(o, zero(o.type))};`);
      if (!vals.length) continue;
      const set = (o, c) => (agg(o.type) ? `${vname(o)}=${c};` : `${vname(o)}${boxed(o) ? '.v' : ''}=${c};`);
      if (user) main += `R.L=${ln(g.decl)};`;
      if (vals.length === objs.length && g.decl.names.length === vals.length) main += objs.map((o) => set(o, conv(vals[o.i ?? 0], o.type))).join('');
      else { const t = tmp(); const ts = types2(vals[0]); main += `${t}=${e(vals[0])};${objs.map((o, i) => set(o, convCode(`${t}[${i}]`, ts[i], o.type))).join('')}`; }
    }
    for (const o of p.inits) main += `yield* ${fn(o)}();`;
  }
  F = boot; user = false;
  if (tests) {
    const tp = pkgs.find((p) => p.path === 'testing');
    const t = tp.scope.names.get('Test').type;
    main += `yield* ${fn(tp.scope.names.get('Main'))}(mk([${tests.map((o) => `new ${struct(t)}(${JSON.stringify(toBytes(o.name))},${fn(o)})`)}]));`;
  } else main += `yield* ${fn(entry)}();`;
  const funcs = [];
  while (queue.length) {
    const { o, targs, s } = queue.shift();
    user = !o.pkg.std; pkgNow = o.pkg;
    const f = targs ? checker.funcBody(o, targs) : o.decl.fn;
    funcs.push(func(f, s, o.decl.body, f.recv));
  }
  const text = (l) => { let r = ''; for (let i = 0; i < l.length; i++) r += (typeof l[i] === 'function' ? l[i]() : l[i]) + '\n'; return r; };
  // writing the classes and globals out can still name new types
  const a = text(late); const b = text(out); const a2 = text(late); const b2 = text(out);
  void a; void b;
  return `"use strict";const {${Object.keys(RT).filter((k) => k !== 'makeRT').concat('runeBytes')}}=RT;\n${b2}${a2}${funcs.join('\n')}\nreturn (function*(){${boot.temps.length ? `let ${boot.temps};` : ''}${main}})();`;
}

/** Go's line for an error: ./main.go:5:2: message */
const errLine = (names, [p, msg]) => `./${names[posFile(p)]}:${posLine(p)}:${posCol(p)}: ${msg}`;

/**
 * files: { 'main.go': source, 'tape/tape.go': source, 'notes.txt': data }.
 * opts: { test: run the Test functions instead of main, stdin, seed, limit (ms), debug }.
 */
export function runGo(files, opts = {}) {
  const names = []; const dirs = new Map(); const data = {};
  const res = { ok: false, output: '', error: '', line: null, file: null, lines: [], tests: [], race: null, left: [], stage: 'build' };
  const errs = [];
  for (const [f, src] of Object.entries(files)) {
    if (!f.endsWith('.go')) { data[f] = src; continue; }
    if (f.endsWith('_test.go') && !opts.test) continue;
    const no = names.push(f) - 1;
    const r = parse(src, no);
    errs.push(...r.errs);
    const dir = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '';
    if (!dirs.has(dir)) dirs.set(dir, []);
    if (r.file) dirs.get(dir).push(r.file);
  }
  const fail = (l) => {
    l = l.filter((x, i) => l.findIndex((y) => y[0] === x[0] && y[1] === x[1]) === i).sort((a, b) => a[0] - b[0]);
    res.error = l.slice(0, 10).map((x) => errLine(names, x)).join('\n') + (l.length > 10 ? '\ntoo many errors' : '');
    res.lines = l.slice(0, 10).map(([p, m]) => [posLine(p), m, names[posFile(p)]]);
    res.line = posLine(l[0][0]); res.file = names[posFile(l[0][0])];
    return res;
  };
  if (errs.length) return fail(errs);
  const nm = (f) => (f.name && f.name.v) || f.name;
  const done = new Map(); const busy = new Set(); const instances = new Map(stdInst);
  const make = (dir) => {
    if (done.has(dir)) return done.get(dir);
    const fs = dirs.get(dir);
    if (busy.has(dir)) return 'import cycle not allowed';
    busy.add(dir);
    const pkg = new Pkg(dir ? `studio/${dir}` : 'main', nm(fs[0]));
    pkg.files.push(...fs);
    const c = new Checker({ load: loadStd, fileName: (i) => names[i] || stdNames[i], local: (p) => (p.startsWith('studio/') && dirs.has(p.slice(7)) ? make(p.slice(7)) : null) });
    c.instances = instances;
    for (const f of fs) if (nm(f) !== pkg.name) c.err(f.name.p ?? f.p ?? 0, `found packages ${pkg.name} and ${nm(f)} in one folder`);
    c.check(pkg);
    errs.push(...c.errs);
    pkg.checker = c;
    done.set(dir, pkg);
    return pkg;
  };
  const root = dirs.has('') ? '' : [...dirs.keys()][0];
  if (root === undefined) { res.error = 'no Go files here'; return res; }
  const pkg = make(root);
  if (opts.test) for (const d of dirs.keys()) make(d);
  if (errs.length) return fail(errs);
  const order = [];
  const visit = (p) => {
    if (order.includes(p)) return;
    for (const f of p.files) for (const im of f.imports) { const q = done.get(im.path.replace(/^studio\//, '')) || std.get(im.path); if (q) visit(q); }
    order.push(p);
  };
  visit(pkg);
  if (opts.test) for (const p of done.values()) visit(p);
  const isTest = (o) => o.k === 'func' && /^Test($|[^a-z])/.test(o.name) && names[posFile(o.p)].endsWith('_test.go');
  let tests = null; let entry = null;
  if (opts.test) {
    tests = [...done.values()].flatMap((p) => p.objs.filter(isTest));
    if (!tests.length) { res.ok = true; res.output = 'testing: warning: no tests to run\n'; return res; }
    for (const o of tests) if (o.type.params.length !== 1 || Y.str(o.type.params[0]) !== '*testing.T') return fail([[o.p, `wrong signature for ${o.name}, must be: func ${o.name}(t *testing.T)`]]);
  } else {
    entry = pkg.scope.names.get('main');
    if (pkg.name !== 'main') { res.error = `package ${pkg.name} is not a main package`; return res; }
    if (!entry || entry.k !== 'func') { res.error = 'function main is undeclared in the main package'; return res; }
  }

  const types = new Map();
  const race = [...done.values()].some((p) => p.files.some(hasGo));
  const js = compile(order, pkg.checker, { race, entry, tests, types });
  if (opts.debug) res.js = js;
  res.stage = 'run';
  const R = RT.makeRT({ gen: true, seed: opts.seed || 0, limit: opts.limit || 2000, stdin: toBytes(opts.stdin || ''), files: data, types });
  R.debug = opts.debug;
  const place = (l) => { const f = Math.floor(l / 1e5); return [names[f], l % 1e5]; };
  R.im = (x, name, ...a) => x.t.m[name](x.v, ...a);
  R.min = (l) => l.reduce((a, b) => (b < a || b !== b ? b : a));
  R.max = (l) => l.reduce((a, b) => (b > a || b !== b ? b : a));
  R.clearMap = (m) => { if (m) m.m.clear(); };
  R.clearSlice = (s, z) => { if (s) for (let i = 0; i < s.n; i++) s.a[s.o + i] = z(); };
  R.n = natives(R, { where: (l) => place(l).join(':') });
  const stop = (line, text) => {
    const [f, l] = line && names[Math.floor(line / 1e5)] ? place(line) : [null, null];
    res.error = text(f ? `\n\t${f}:${l}` : ''); res.line = l; res.file = f;
  };
  try {
    const it = new Function('R', 'RT', js)(R, { ...RT, runeBytes });
    R.exec(it, 0);
    res.ok = true;
  } catch (err) {
    if (err instanceof RT.Stop) {
      if (err.kind === 'exit') { res.ok = err.code === 0; res.code = err.code; if (err.code) stop(err.line, () => `exit status ${err.code}`); } else {
        res.kind = err.kind;
        stop(err.line, (w) => (err.gs ? `${err.msg}\n${err.gs.slice(0, 6).map((g) => `\ngoroutine ${g.id} [${g.why}]:${g.line ? `\n\t${place(g.line).join(':')}` : ''}`).join('\n')}` : `${err.msg}${w}`));
      }
    } else if (err instanceof RT.Panic) {
      res.kind = 'panic';
      let msg; try { msg = R.fmt.panicText(err.val); } catch (x) { msg = 'a panic that cannot be printed'; }
      stop(err.line, (w) => `panic: ${fromBytes(msg)}\n\ngoroutine ${err.g || 1} [running]:${w}\nexit status 2`);
    } else if (opts.debug) throw err;
    else res.error = `the small Go in this app made a mistake of its own: ${err.message}`;
  }
  res.output = fromBytes(R.out);
  res.tests = R.tests;
  if (opts.test && res.tests.some((t) => !t.ok)) { res.ok = false; }
  if (R.race) { const r = R.race; const [f, l] = place(r.line); res.race = { name: r.name, line: l, file: f, kind: r.kind, other: place(r.other)[1], otherKind: r.otherKind }; }
  res.left = (R.left || []).map((g) => ({ why: g.why, line: g.line ? place(g.line)[1] : null, made: g.made ? place(g.made)[1] : null }));
  return res;
}
