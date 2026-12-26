// The type checker's half for expressions: operands, calls, conversions,
// built-in functions, literals and generic inference.

import { show, unparen } from './parse.js';
import { runeText, ratOf, toInt, isRat, represent, failed, KIND, TRUNC, OVER, binary, compare, text } from './const.js';
import * as Y from './types.js';

const { T, under } = Y;
const MODES = { novalue: 'no value', builtin: 'built-in', type: 'type', const: 'constant', var: 'variable', mapidx: 'map index expression', value: 'value', nil: 'nil', commaok: 'comma, ok expression', blank: 'blank identifier' };
const SHIFTS = new Set(['<<', '>>']);
const COMPARES = new Set(['==', '!=', '<', '<=', '>', '>=']);

const kindWord = (t) => {
  const u = under(t);
  return { basic: '', array: 'array', slice: 'slice', struct: 'struct', ptr: 'pointer', func: 'func', iface: 'interface', map: 'map', chan: 'chan', tuple: 'tuple' }[u.k];
};
const constType = (t) => t.k !== 'tparam' && under(t).k === 'basic';
const plainIface = (t) => Y.isIface(t);

export const expressions = {
  /** An operand the way error messages describe it. */
  op(n) {
    if (n.m === 'nil') return 'nil';
    const e = show(n);
    let s = `${e} (`;
    let typed = false;
    if (!['bad', 'novalue', 'builtin', 'type'].includes(n.m) && n.t) { if (Y.isUntyped(n.t)) s += this.ts(n.t) + ' '; else typed = true; }
    s += MODES[n.m] || 'invalid operand';
    if (n.m === 'const' && n.c !== null && n.c !== undefined) { const v = text(n.c); if (v !== e) s += ' ' + v; }
    if (typed && n.t !== T.invalid) {
      let what = n.generic ? 'generic ' : '';
      if (n.t.k === 'named') what += (kindWord(n.t) || under(n.t).name) + ' ';
      s += ` of ${what}type ${this.ts(n.t)}`;
      if (n.t.k === 'tparam') s += ` constrained by ${this.ts(n.t.constraint)}`;
    } else if (typed) s += ' with invalid type';
    return s + ')';
  },

  bad(n) { n.m = 'bad'; n.t = T.invalid; n.c = null; },
  set(n, m, t, c = null) { n.m = m; n.t = t; n.c = c; },
  wholeNumber(c) { return c === null || c === undefined ? null : toInt(c); },

  /** Any single value. `hint` is the type wanted, if known. */
  expr(n, hint = null, genericOk = false) {
    this.raw(n, hint);
    if (n.m === 'bad') return;
    if (n.m === 'novalue') { this.err(n.p, `${this.op(n)} used as value`); this.bad(n); } else if (n.m === 'builtin') { this.err(n.p, `${this.op(n)} must be called`); this.bad(n); } else if (n.m === 'type') { this.err(n.p, `${this.op(n)} is not an expression`); this.bad(n); } else if (n.t.k === 'tuple') { this.err(n.p, `multiple-value ${this.op(n)} in single-value context`); this.bad(n); } else if (n.generic && !genericOk) {
      this.err(n.p, `cannot use generic function ${show(n)} without instantiation`); this.bad(n);
    } else if (n.generic && hint) this.fitGeneric(n, hint);
  },

  /** The values of n as a list of types; `two` allows `v, ok`. null after an error. */
  multi(n, two = false) {
    this.raw(n, null);
    if (n.m === 'bad') return null;
    if (n.m === 'novalue') { this.err(n.p, `${this.op(n)} used as value`); this.bad(n); return null; }
    if (n.m === 'builtin' || n.m === 'type') { this.expr(n); return null; }
    if (n.t.k === 'tuple') return n.t.list;
    if (n.generic) { this.err(n.p, `cannot use generic function ${show(n)} without instantiation`); this.bad(n); return null; }
    if (two && (n.m === 'mapidx' || n.m === 'commaok')) { unparen(n).two = true; return [n.t, T.uBool]; }
    return [n.t];
  },

  raw(n, hint = null) {
    n.c = null; n.generic = null;
    const f = this['x' + n.k];
    if (!f) {
      if (['ArrayT', 'MapT', 'ChanT', 'FuncT', 'StructT', 'InterT'].includes(n.k)) { const t = this.typ(n); if (t === T.invalid) this.bad(n); else this.set(n, 'type', t); return; }
      throw new Error('expression ' + n.k);
    }
    f.call(this, n, hint);
  },

  xParen(n, hint) {
    this.raw(n.x, hint);
    n.m = n.x.m; n.t = n.x.t; n.c = n.x.c; n.generic = n.x.generic;
  },

  xLit(n) {
    if (n.kind === 'imag') { this.err(n.p, 'complex numbers are in real Go, but not in this small Go'); this.bad(n); return; }
    if (n.kind === 'float') { this.set(n, 'const', T.uFloat, n.exact || (n.exact = ratOf(n.raw))); return; }
    this.set(n, 'const', n.kind === 'int' ? T.uInt : n.kind === 'rune' ? T.uRune : T.uString, n.v);
  },

  xName(n) {
    if (n.v === '_') { this.err(n.p, 'cannot use _ as value'); this.bad(n); return; }
    const o = this.look(n);
    if (!o) { this.bad(n); return; }
    this.objVal(n, o);
  },

  objVal(n, o) {
    if (o.k !== 'pkg') this.use(o);
    if (o.pkg && !o.done) this.resolve(o);
    if (this.deps && o.pkg && (o.global || o.k === 'func')) this.deps.add(o);
    switch (o.k) {
      case 'pkg': this.err(n.p, `use of package ${o.name} not in selector`); this.bad(n); return;
      case 'const':
        if (o.iota) {
          if (this.iota === null) { this.err(n.p, 'cannot use iota outside constant declaration'); this.bad(n); return; }
          this.set(n, 'const', T.uInt, this.iota); return;
        }
        if (o.type === T.invalid || o.val === null) { this.bad(n); return; }
        this.set(n, 'const', o.type, o.val); return;
      case 'type':
        if (o.type === T.invalid) { this.bad(n); return; }
        if (o.tparams) { if (n.bare) { this.set(n, 'type', o.type); return; } this.err(n.p, `cannot use generic type ${this.generic(o)} without instantiation`); this.bad(n); return; }
        this.set(n, 'type', o.type); return;
      case 'var':
        if (!o.type || o.type === T.invalid) { this.bad(n); return; }
        if (this.fn && o.fn && o.fn !== this.fn) { o.captured = true; }
        this.set(n, 'var', o.type); return;
      case 'func':
        this.set(n, 'value', o.type);
        if (o.tparams) n.generic = o;
        return;
      case 'builtin': this.set(n, 'builtin', T.invalid); return;
      case 'nil': this.set(n, 'nil', T.uNil); return;
      default: this.err(n.p, `complex numbers are in real Go, but not in this small Go`); this.bad(n);
    }
  },

  xFuncLit(n) {
    const sig = this.signature(n.type);
    const was = this.fn; const scope = this.scope; const iota = this.iota;
    this.iota = null;
    const fn = { sig, up: was, params: [], results: [], recv: null, vars: [], lit: n };
    fn.root = was ? was.root : fn;
    this.scope = new scope.constructor(scope);
    this.fn = fn;
    this.body(fn, n.type, n.body);
    this.fn = was; this.scope = scope; this.iota = iota;
    n.fn = fn;
    this.set(n, 'value', sig);
  },

  // ---- untyped values getting a type

  /** Can x become `target`? Gives { t, c } or { fail }. */
  implicit(x, target) {
    if (x.m === 'bad' || !Y.isUntyped(x.t) || target === T.invalid) return { t: x.t, c: x.c };
    if (Y.isUntyped(target)) {
      if (x.t.num && target.num) return x.t.rank < target.rank ? { t: target, c: x.c } : { t: x.t, c: x.c };
      return x.t === target ? { t: x.t, c: x.c } : { fail: KIND };
    }
    if (x.m === 'nil') return Y.hasNil(target) ? { t: target, c: null } : { fail: KIND };
    if (target.k === 'tparam') {
      const s = Y.typeSet(under(target.constraint));
      if (!s.terms || !s.terms.length) return { fail: KIND };
      for (const q of s.terms) { const r = this.implicit(x, q.type); if (r.fail) return r; }
      return { t: target, c: x.c };
    }
    const u = under(target);
    if (u.k === 'basic') {
      if (x.m === 'const') { const c = represent(x.c, u); return failed(c) ? { fail: x.t.num && u.num ? c : KIND } : { t: target, c }; }
      if (x.t.bool ? !u.bool : x.t.num ? !u.num : !u.str) return { fail: KIND };
      return { t: target, c: null };
    }
    if (u.k === 'iface') return Y.typeSet(u).methods.size ? { t: Y.defaultType(x.t), c: x.c } : this.implicit(x, Y.defaultType(x.t));
    return { fail: KIND };
  },

  /** Give an untyped expression its final type, all the way down. */
  settle(n, t = Y.defaultType(n.t), c = n.c) {
    if (!n.t || !Y.isUntyped(n.t) || n.m === 'bad') return;
    if (n.m === 'nil') { if (!Y.isUntyped(t)) n.want = t; return; }
    if (n.m === 'const') {
      const u = t.k !== 'tparam' && under(t);
      if (u && u.k === 'basic' && !u.untyped) { const r = represent(c, u); if (!failed(r)) c = r; }
      n.c = c; n.t = t;
      if (n.k === 'Paren') { n.x.c = c; n.x.t = t; }
      return;
    }
    const was = n.t;
    n.t = t;
    if (n.k === 'Paren') this.settle(n.x, t);
    else if (n.k === 'Unary') this.settle(n.x, t);
    else if (n.k === 'Binary') {
      if (COMPARES.has(n.op)) return;
      if (SHIFTS.has(n.op)) {
        if (!Y.isInt(t)) { this.err(n.p, `invalid operation: shifted operand ${show(n.x)} (type ${this.ts(t)}) must be integer`); n.t = was; this.bad(n); return; }
        this.settle(n.x, t);
        if (n.x.m === 'const' && !Y.isUntyped(t) && t.k !== 'tparam' && failed(represent(n.x.c, under(t)))) this.err(n.x.p, `cannot use ${show(n.x)} (untyped int constant) as ${this.ts(t)} value in shift (overflows)`);
      } else { this.settle(n.x, t); this.settle(n.y, t); }
    }
  },

  conversionError(x, fail, target) {
    if (fail === TRUNC) this.err(x.p, `${this.op(x)} truncated to ${this.ts(target)}`);
    else if (fail === OVER) this.err(x.p, `${this.op(x)} overflows ${this.ts(target)}`);
    else this.err(x.p, `cannot convert ${this.op(x)} to type ${this.ts(target)}`);
    this.bad(x);
  },

  /** x is about to be stored in something of type t. */
  assign(x, t, context) {
    if (x.m === 'bad' || t === T.invalid) return;
    if (x.generic) { this.err(x.p, `cannot use generic function ${show(x)} without instantiation`); this.bad(x); return; }
    if (Y.isUntyped(x.t)) {
      if (x.m === 'nil' && !Y.hasNil(t)) { this.err(x.p, `cannot use nil as ${this.ts(t)} value in ${context}`); this.bad(x); return; }
      const target = x.m !== 'nil' && plainIface(t) ? Y.defaultType(x.t) : t;
      const r = this.implicit(x, target);
      if (r.fail) {
        this.err(x.p, `cannot use ${this.op(x)} as ${this.ts(target)} value in ${context}${r.fail === KIND ? '' : ` (${r.fail.fail})`}`);
        this.bad(x);
        return;
      }
      this.settle(x, x.m === 'nil' ? t : r.t, r.c);
      if (x.m === 'nil' || x.m === 'bad') return;
    }
    const why = this.fits(x.t, t);
    if (why !== true) { this.err(x.p, `cannot use ${this.op(x)} as ${this.ts(t)} value in ${context}${why ? ': ' + why : ''}`); this.bad(x); }
  },

  /** The same for one value of several (`a, b = f()`): only the type is known. */
  assignT(x, from, t, context, many = false, mode = 'value') {
    if (from === T.invalid || t === T.invalid) return;
    if (from === T.uBool) { if (Y.isBool(t) || plainIface(t)) return; from = T.bool; }
    const why = this.fits(from, t);
    if (why !== true) this.err(x.p, `cannot use ${show(x)} (${mode} of ${from.k === 'named' ? (kindWord(from) || under(from).name) + ' ' : ''}type ${this.ts(from)}) as ${this.ts(t)} value in ${context}${why ? ': ' + why : ''}`);
  },

  /** Is a value of type v assignable to t? true, or the reason ('' if there is nothing to add). */
  fits(v, t) {
    if (v === t || v === T.invalid || t === T.invalid) return true;
    const vu = under(v); const tu = under(t);
    const named = (x) => x.k === 'basic' || x.k === 'named' || x.k === 'tparam';
    if (vu === tu && (!named(v) || !named(t)) && v.k !== 'tparam' && t.k !== 'tparam') return true;
    if (tu.k === 'iface' && t.k !== 'tparam') {
      const why = this.implements(v, t, false);
      if (!why) return true;
      if (vu.k === 'iface' && v.k !== 'tparam' && !this.implements(t, v, false)) return 'need type assertion';
      return why;
    }
    if (vu.k === 'iface' && v.k !== 'tparam' && !this.implements(t, v, false) && Y.typeSet(vu).methods.size + 1 && t.k !== 'tparam') return 'need type assertion';
    if (vu.k === 'chan' && tu.k === 'chan' && vu.dir === 'both' && vu.elem === tu.elem) return !named(v) || !named(t) ? true : '';
    if (t.k === 'tparam' && !named(v)) {
      const s = Y.typeSet(under(t.constraint));
      if (s.terms && s.terms.length && s.terms.every((q) => this.fits(v, q.type) === true)) return true;
    }
    if (v.k === 'tparam' && !named(t)) {
      const s = Y.typeSet(under(v.constraint));
      if (s.terms && s.terms.length && s.terms.every((q) => this.fits(q.type, t) === true)) return true;
    }
    return '';
  },

  /** Why v does not implement t; '' when it does. */
  implements(v, t, constraint) {
    const vu = under(v); const tu = under(t);
    if (vu === T.invalid || tu === T.invalid) return '';
    const verb = constraint ? 'satisfy' : 'implement';
    const [vs, ts] = [this.ts(v), this.ts(t)];
    if (tu.k !== 'iface') return `${vs} does not ${verb} ${ts} (${tu.k === 'ptr' && Y.isIface(tu.elem) ? `type ${ts} is pointer to interface, not interface` : `${ts} is not an interface`})`;
    const set = Y.typeSet(tu);
    if (!set.methods.size && !set.terms && !set.comparable) return '';
    if (set.terms && !set.terms.length) return `cannot ${verb} ${ts} (empty type set)`;
    const miss = this.missing(v, t);
    if (miss) return `${vs} does not ${verb} ${ts} ${miss}`;
    const comp = () => (!set.comparable || Y.comparable(v, true) || (constraint && Y.comparable(v)) ? '' : `${vs} does not ${verb} comparable`);
    if (!set.terms) return comp();
    const has = (x) => set.terms.some((q) => q.type === x || (q.tilde && under(x) === under(q.type)));
    if (vu.k === 'iface') {
      const s = Y.typeSet(vu);
      if (!s.terms || !s.terms.every((q) => (q.tilde ? set.terms.some((w) => w.tilde && under(w.type) === under(q.type)) : has(q.type)))) return `${vs} does not ${verb} ${ts}`;
      return comp();
    }
    if (!has(v)) {
      const alt = set.terms.find((q) => !q.tilde && under(q.type) === q.type && vu === q.type);
      return `${vs} does not ${verb} ${ts} (${alt ? `possibly missing ~ for ${this.ts(alt.type)} in ${ts}` : `${vs} missing in ${Y.termsStr(set.terms, this.pkg)}`})`;
    }
    return comp();
  },

  /** What stops v from having all of t's methods; '' if nothing. */
  missing(v, t) {
    const want = Y.typeSet(under(t)).methods;
    if (!want.size) return '';
    const sig = (n, s) => `${n}${Y.sigStr(s, this.pkg)}`;
    for (const [name, m] of [...want].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const r = Y.lookup(v, name, Y.exported(name) ? null : m.pkg);
      if (!r || r.ambiguous || !r.method) {
        if (v.k === 'ptr' && Y.isIface(v.elem)) return `(type ${this.ts(v)} is pointer to interface, not interface)`;
        const other = this.otherCase(v, name);
        if (other && other.method) return `(missing method ${name})\n\t\thave ${sig(other.name, other.method.sig)}\n\t\twant ${sig(name, m.sig)}`;
        return `(missing method ${name})`;
      }
      if (r.method.sig !== m.sig) return `(wrong type for method ${name})\n\t\thave ${sig(name, r.method.sig)}\n\t\twant ${sig(name, m.sig)}`;
      if (r.ptrRecv && v.k !== 'ptr' && !r.viaPtr) return `(method ${name} has pointer receiver)`;
    }
    return '';
  },

  /** A field or method whose name differs only in its capitals. */
  otherCase(t, name) {
    const names = new Set();
    const seen = new Set();
    const walk = (x) => {
      if (x.k === 'ptr') x = x.elem;
      if (seen.has(x)) return;
      seen.add(x);
      const u = under(x.k === 'tparam' ? x.constraint : x);
      if (x.k === 'named') for (const n of x.methods.keys()) names.add(n);
      if (u.k === 'iface') for (const n of Y.typeSet(u).methods.keys()) names.add(n);
      if (u.k === 'struct') for (const f of u.fields) { names.add(f.name); if (f.embedded) walk(f.type); }
    };
    walk(t);
    for (const n of names) {
      if (n !== name && n.toLowerCase() === name.toLowerCase()) { const r = Y.lookup(t, n, null); if (r && !r.ambiguous) return { ...r, name: n }; }
    }
    return null;
  },

  // ---- selectors

  xSel(n) {
    const name = n.sel.v;
    if (n.x.k === 'Name') {
      const q = this.scope.find(n.x.v);
      if (q && q.k === 'pkg') {
        const o = this.member(q, n);
        if (!o) { this.bad(n); return; }
        n.sk = 'pkg'; n.o = o;
        this.objVal(n, o);
        if (n.m === 'var') n.m = 'var';
        return;
      }
    }
    this.raw(n.x);
    const x = n.x;
    if (x.m === 'bad') { this.bad(n); return; }
    if (x.m === 'builtin') { this.err(n.p, `invalid use of ${this.op(x)} in selector expression`); this.bad(n); return; }
    if (x.m === 'novalue' || x.t.k === 'tuple') { this.expr2(x); this.bad(n); return; }
    if (name === '_') { this.err(n.sel.p, 'cannot refer to blank field or method'); this.bad(n); return; }
    if (x.m === 'nil' || Y.isUntyped(x.t)) { if (x.m !== 'nil') this.settle(x); }
    const r = x.m === 'nil' ? null : Y.lookup(x.t, name, Y.exported(name) ? null : this.pkg);
    if (!r || r.ambiguous) {
      this.bad(n);
      if (r) { this.err(n.sel.p, `ambiguous selector ${show(n)}`); return; }
      if (x.t.k === 'ptr' && under(x.t.elem).k === 'iface') { this.err(n.sel.p, `${show(n)} undefined (type ${this.ts(x.t)} is pointer to ${x.t.elem.k === 'tparam' ? 'type parameter, not type parameter' : 'interface, not interface'})`); return; }
      const alt = x.m === 'nil' ? null : this.otherCase(x.t, name);
      let why = `type ${this.ts(x.t)} has no field or method ${name}`;
      const hidden = !Y.exported(name) && x.m !== 'nil' && Y.lookup(x.t, name, null);
      if (hidden && !hidden.ambiguous) why = `cannot refer to unexported ${hidden.field ? 'field' : 'method'} ${name}`;
      else if (alt) {
        const what = alt.field ? 'field' : 'method';
        const same = (alt.field ? alt.field.pkg : alt.method.pkg) === this.pkg;
        if (same || Y.exported(alt.name)) why += `, but does have ${what} ${alt.name}`;
        else if (Y.exported(name) && alt.name.slice(1) === name.slice(1)) why += `, but does have unexported ${what} ${alt.name}`;
      }
      this.err(n.sel.p, `${show(n)} undefined (${why})`);
      return;
    }
    n.path = r.path;
    n.generic = null;
    if (x.m === 'type') {
      if (!r.method) { this.err(n.sel.p, `${show(n)} undefined (type ${this.ts(x.t)} has no method ${name})`); this.bad(n); return; }
      if (r.ptrRecv && x.t.k !== 'ptr' && !r.viaPtr) { this.err(n.sel.p, `invalid method expression ${show(n)} (needs pointer receiver (*${show(x)}).${name})`); this.bad(n); return; }
      n.sk = 'mexpr'; n.method = r.method; n.look = r;
      const s = r.method.sig;
      this.set(n, 'value', Y.func([x.t, ...s.params], s.results, s.variadic));
      return;
    }
    if (r.field) {
      n.sk = 'field'; n.field = r.field;
      const viaPtr = r.viaPtr || under(x.t).k === 'ptr';
      this.set(n, viaPtr || x.m === 'var' ? 'var' : 'value', r.field.type);
      if (r.field.type === T.invalid) this.bad(n);
      return;
    }
    n.sk = 'method'; n.method = r.method; n.look = r;
    if (this.deps && r.method.decl) this.deps.add(r.method.decl);
    if (r.ptrRecv && x.t.k !== 'ptr' && !r.viaPtr) {
      if (x.m !== 'var') { this.err(n.p, `cannot call pointer method ${name} on ${this.ts(x.t)}`); this.bad(n); return; }
      this.addrTaken(x);
    }
    this.set(n, 'value', r.method.sig);
  },

  expr2(x) {
    if (x.m === 'novalue') this.err(x.p, `${this.op(x)} used as value`);
    else if (x.t.k === 'tuple') this.err(x.p, `multiple-value ${this.op(x)} in single-value context`);
  },

  /** The variable x lives in can now be reached through a pointer. */
  addrTaken(x) {
    x = unparen(x);
    for (;;) {
      if (x.k === 'Sel' && x.sk === 'field' && x.x.t && under(x.x.t).k === 'struct' && x.x.m !== 'pkg') x = unparen(x.x);
      else if (x.k === 'Index' && x.x.t && under(x.x.t).k === 'array') x = unparen(x.x);
      else break;
    }
    if (x.k === 'Name' && x.o && x.o.k === 'var') x.o.addr = true;
    else if (x.k === 'Sel' && x.sk === 'pkg') x.o.addr = true;
  },

  // ---- unary and binary

  xUnary(n, hint) {
    const { op, x } = n;
    if (op === '*') {
      this.raw(x);
      if (x.m === 'bad') { this.bad(n); return; }
      if (x.m === 'type') { this.set(n, 'type', Y.ptr(x.t)); return; }
      if (x.m === 'nil') { this.err(n.p, `invalid operation: cannot indirect ${this.op(x)}`); this.bad(n); return; }
      this.single(x);
      if (x.m === 'bad') { this.bad(n); return; }
      const u = Y.core(x.t);
      if (!u || u.k !== 'ptr') { this.err(n.p, `invalid operation: cannot indirect ${this.op(x)}`); this.bad(n); return; }
      this.set(n, 'var', u.elem);
      return;
    }
    if (op === '&') {
      const u = unparen(x);
      const h = hint && under(hint).k === 'ptr' ? under(hint).elem : null;
      this.expr(x, h);
      if (x.m === 'bad') { this.bad(n); return; }
      if (u.k !== 'CompLit' && x.m !== 'var') { this.err(x.p, `invalid operation: cannot take address of ${this.op(x)}`); this.bad(n); return; }
      if (u.k !== 'CompLit') this.addrTaken(u);
      this.set(n, 'value', Y.ptr(x.t));
      return;
    }
    if (op === '<-') {
      this.expr(x);
      if (x.m === 'bad') { this.bad(n); return; }
      const u = Y.core(x.t);
      if (!u || u.k !== 'chan') { this.err(n.p, `invalid operation: cannot receive from non-channel ${this.op(x)}`); this.bad(n); return; }
      if (u.dir === 'send') { this.err(n.p, `invalid operation: cannot receive from send-only channel ${this.op(x)}`); this.bad(n); return; }
      this.set(n, 'commaok', u.elem);
      return;
    }
    if (op === '~') { this.expr(x); this.err(n.p, 'cannot use ~ outside of interface or type constraint'); this.bad(n); return; }
    this.expr(x);
    if (x.m === 'bad') { this.bad(n); return; }
    const ok = op === '!' ? Y.isBool(x.t) : op === '^' ? Y.isInt(x.t) : Y.isNum(x.t);
    if (!ok || x.m === 'nil') { this.err(x.p, `invalid operation: operator ${op} not defined on ${this.op(x)}`); this.bad(n); return; }
    if (x.m === 'const') {
      let c = x.c;
      if (op === '!') c = !c;
      else if (op === '-') c = typeof c === 'bigint' ? -c : binary('-', 0n, c);
      else if (op === '^') { c = ~c; const u = under(x.t); if (u.uns) c = BigInt.asUintN(u.bits, c); }
      this.set(n, 'const', x.t, c);
      this.overflow(n);
      return;
    }
    this.set(n, 'value', x.t);
  },

  single(x) {
    if (x.m === 'novalue') { this.err(x.p, `${this.op(x)} used as value`); this.bad(x); } else if (x.m === 'builtin') { this.err(x.p, `${this.op(x)} must be called`); this.bad(x); } else if (x.t.k === 'tuple') { this.err(x.p, `multiple-value ${this.op(x)} in single-value context`); this.bad(x); }
  },

  overflow(n) {
    if (n.m !== 'const') return;
    if (!Y.isUntyped(n.t)) {
      const u = under(n.t);
      const r = represent(n.c, u);
      if (failed(r)) { if (u.num) this.err(n.p, `${this.op(n)} overflows ${this.ts(n.t)}`); this.bad(n); } else n.c = r;
      return;
    }
    if (typeof n.c === 'bigint' && (n.c < 0n ? -n.c : n.c) >= 1n << 512n) {
      const word = { '+': 'addition', '-': 'subtraction', '*': 'multiplication', '<<': 'shift', '^': 'bitwise XOR' }[n.op];
      this.err(n.opp || n.p, `constant ${word ? word + ' ' : ''}overflow`); this.bad(n);
    }
  },

  mayConvert(x, y) {
    if (!Y.isUntyped(x.t) && !Y.isUntyped(y.t)) return false;
    if (plainIface(x.t) || plainIface(y.t)) return true;
    if (Y.isBool(x.t) !== Y.isBool(y.t)) return false;
    if (Y.isStr(x.t) !== Y.isStr(y.t)) return false;
    if (x.m === 'nil') return Y.hasNil(y.t);
    if (y.m === 'nil') return Y.hasNil(x.t);
    if (under(x.t).k === 'ptr' || under(y.t).k === 'ptr') return false;
    return true;
  },

  /** Bring two operands to one type. False after an error. */
  match(x, y) {
    if (!this.mayConvert(x, y)) return true;
    const go = (a, b) => {
      const target = b.t;
      if (!Y.isUntyped(a.t) || a.m === 'nil' && target === T.uNil) return true;
      const r = this.implicit(a, target);
      if (r.fail) { this.conversionError(a, r.fail, target.k === 'tparam' ? target : under(target)); return false; }
      if (Y.isUntyped(r.t)) { a.t = a.m === 'nil' ? a.t : r.t; return true; }
      this.settle(a, r.t, r.c);
      return a.m !== 'bad';
    };
    return go(x, y) && go(y, x);
  },

  xBinary(n, hint) {
    const { x, y, op } = n;
    this.expr(x); this.expr(y);
    if (x.m === 'bad' || y.m === 'bad') { this.bad(n); return; }
    if (SHIFTS.has(op)) { this.shift(n); return; }
    if (!this.match(x, y)) { this.bad(n); return; }
    if (COMPARES.has(op)) { this.comparison(n); return; }
    if (x.t !== y.t) {
      const what = n.implicit ? `${show(x)} ${op}= ${show(y)}` : show(n);
      this.err(x.p, `invalid operation: ${what} (mismatched types ${this.ts(x.t)} and ${this.ts(y.t)})`);
      this.bad(n);
      return;
    }
    const t = x.t;
    const ok = x.m === 'nil' ? false : op === '+' ? Y.all(t, (u) => u.k === 'basic' && (u.num || u.str)) : ['-', '*', '/'].includes(op) ? Y.isNum(t) : op === '&&' || op === '||' ? Y.isBool(t) : Y.isInt(t);
    if (!ok) {
      if (op === '%' && x.m === 'const' && t === T.uFloat && this.wholeNumber(x.c) !== null && this.wholeNumber(y.c) !== null) { /* falls through to the message below, as in Go */ }
      this.err(x.p, `invalid operation: operator ${op} not defined on ${this.op(x)}`);
      this.bad(n);
      return;
    }
    if ((op === '/' || op === '%') && y.m === 'const' && (x.m === 'const' || Y.isInt(t)) && (typeof y.c === 'bigint' ? y.c === 0n : y.c.n === 0n)) {
      this.err(y.p, 'invalid operation: division by zero'); this.bad(n); return;
    }
    if (x.m === 'const' && y.m === 'const') {
      let [a, b] = [x.c, y.c];
      const float = t.k !== 'tparam' && under(t).float;
      if (float && op === '/') { if (typeof a === 'bigint') a = binary('/', a, 1n, false); }
      this.set(n, 'const', t, binary(op, a, b, !float));
      this.overflow(n);
      return;
    }
    this.set(n, 'value', t);
  },

  shift(n) {
    const { x, y, op } = n;
    const xv = x.m === 'const' ? toInt(x.c) : null;
    if (!(Y.isInt(x.t) || (Y.isUntyped(x.t) && xv !== null && typeof xv === 'bigint'))) { this.err(x.p, `invalid operation: shifted operand ${this.op(x)} must be integer`); this.bad(n); return; }
    if (y.m === 'const') {
      const yv = typeof y.c === 'string' || typeof y.c === 'boolean' ? null : toInt(y.c);
      if (yv !== null && yv < 0n) { this.err(y.p, `invalid operation: negative shift count ${this.op(y)}`); this.bad(n); return; }
      if (Y.isUntyped(y.t)) {
        const r = represent(y.c, T.uint);
        if (failed(r)) { this.conversionError(y, r, T.uint); this.bad(n); return; }
        if (x.m === 'const') { y.sh = yv; } else this.settle(y, T.uint);
      }
    } else if (!Y.isInt(y.t)) { this.err(y.p, `invalid operation: shift count ${this.op(y)} must be integer`); this.bad(n); return; }
    if (y.m !== 'const' && Y.isUntyped(y.t)) this.settle(y, T.uint);
    if (x.m === 'const' && y.m === 'const') {
      const s = toInt(y.c);
      if (s > 1074n) { this.err(y.p, `invalid operation: invalid shift count ${this.op(y)}`); this.bad(n); return; }
      this.set(n, 'const', Y.isInt(x.t) ? x.t : T.uInt, op === '<<' ? xv << s : xv >> s);
      this.overflow(n);
      return;
    }
    if (x.m === 'const' && Y.isUntyped(x.t)) { x.c = xv; if (!Y.isInt(x.t)) x.t = T.uInt; }
    this.set(n, 'value', x.t);
  },

  comparison(n) {
    const why = this.compareOk(n.x, n.y, n.op);
    if (why) { this.err(why.at.p, `invalid operation: ${show(n.x)} ${n.op} ${show(n.y)} (${why.cause})`); this.bad(n); return; }
    if (n.x.m === 'const' && n.y.m === 'const') { this.set(n, 'const', T.uBool, compare(n.op, n.x.c, n.y.c)); return; }
    this.settle(n.x); this.settle(n.y);
    this.set(n, 'value', T.uBool);
  },

  /** Why two operands can't be compared, or null. */
  compareOk(x, y, op) {
    const fit = (a, b) => (a.m === 'nil' ? b.m === 'nil' || Y.hasNil(b.t) : b.m === 'nil' ? false : Y.isUntyped(a.t) || Y.isUntyped(b.t) ? a.t === b.t || (a.t.num && b.t.num) || plainIface(b.t) : this.fits(a.t, b.t) === true);
    if (!fit(x, y) && !fit(y, x)) return { at: x, cause: `mismatched types ${this.ts(x.t)} and ${this.ts(y.t)}` };
    let at = null; let cause = '';
    if (op === '==' || op === '!=') {
      if (x.m === 'nil' || y.m === 'nil') { if (x.m === 'nil' && y.m === 'nil') { at = x; cause = `operator ${op} not defined on nil`; } else if (!Y.hasNil(x.m === 'nil' ? y.t : x.t)) at = y; } else if (!Y.comparable(x.t)) { at = x; cause = this.whyNot(x.t); } else if (!Y.comparable(y.t)) { at = y; cause = this.whyNot(y.t); }
    } else if (!Y.isOrdered(x.t)) at = x;
    else if (!Y.isOrdered(y.t)) at = y;
    if (!at) return null;
    if (!cause) {
      if (x.t.k === 'tparam' || y.t.k === 'tparam') { if (x.t.k !== 'tparam') at = y; cause = `type parameter ${this.ts(at.t)} cannot use operator ${op}`; } else cause = `operator ${op} not defined on ${at.m === 'nil' ? 'nil' : kindWord(at.t) || this.ts(at.t)}`;
    }
    return { at, cause };
  },

  whyNot(t) {
    const u = under(t);
    if (t.k === 'tparam') return `incomparable types in type set`;
    if (u.k === 'slice' || u.k === 'func' || u.k === 'map') return `${u.k} can only be compared to nil`;
    if (u.k === 'struct') { const f = u.fields.find((q) => !Y.comparable(q.type)); return `struct containing ${this.ts(f.type)} cannot be compared`; }
    if (u.k === 'array') return `${this.ts(t)} cannot be compared`;
    return '';
  },

  /** A case in a switch: is it comparable to the tag? Settles types; false after an error. */
  caseCompare(x, tag) {
    const y = { k: tag.k, p: tag.p, m: tag.m === 'const' ? 'value' : tag.m, t: tag.t, c: tag.c };
    if (!this.match(x, y)) return false;
    const why = this.compareOk(x, y, '==');
    if (why) { this.err(x.p, `invalid case ${show(x)} in switch${tag.v === 'true' && tag.t === T.bool && !tag.o ? '' : ` on ${show(tag)}`} (${why.cause})`); return false; }
    this.settle(x);
    return true;
  },

  // ---- index, slice, assertion

  xIndex(n) {
    const { x } = n;
    x.bare = true;
    this.raw(x);
    n.kind = null;
    if (x.m === 'bad') { for (const i of n.idx) this.raw(i); this.bad(n); return; }
    if (x.m === 'type') {
      const t = this.typ(n);
      if (t === T.invalid) this.bad(n); else this.set(n, 'type', t);
      return;
    }
    if (x.generic) { this.instantiate(n, x); return; }
    this.single(x);
    if (x.m === 'bad') { this.bad(n); return; }
    if (n.idx.length > 1) { this.err(n.idx[1].p, 'more than one index'); this.bad(n); return; }
    const i = n.idx[0];
    if (x.m === 'nil') { this.err(n.p, `cannot index ${this.op(x)}`); this.bad(n); return; }
    if (Y.isStr(x.t)) {
      let len = -1;
      if (x.m === 'const') len = x.c.length;
      const v = this.index(i, len);
      if (x.m === 'const' && v !== null && v >= 0n && Number(v) < len) { this.settle(x); this.set(n, 'value', T.uint8); n.kind = 'string'; return; }
      this.settle(x);
      n.kind = 'string';
      this.set(n, 'value', T.uint8);
      return;
    }
    const u = Y.core(x.t) || this.indexTparam(x.t);
    if (u && u.k === 'map') {
      this.expr(i, u.key);
      this.assign(i, u.key, 'map index');
      n.kind = 'map';
      this.set(n, 'mapidx', u.elem);
      return;
    }
    let len = -1; let mode = 'var'; let e = null;
    if (u && u.k === 'array') { len = u.len; e = u.elem; mode = x.m === 'var' ? 'var' : 'value'; n.kind = 'array'; } else if (u && u.k === 'ptr' && under(u.elem).k === 'array') { len = under(u.elem).len; e = under(u.elem).elem; n.kind = 'array'; } else if (u && u.k === 'slice') { e = u.elem; n.kind = 'slice'; }
    if (!e) { this.expr(i); this.err(x.p, `invalid operation: cannot index ${this.op(x)}`); this.bad(n); return; }
    this.index(i, len);
    this.set(n, mode, e);
  },

  indexTparam(t) {
    if (t.k !== 'tparam') return null;
    const s = Y.typeSet(under(t.constraint));
    if (!s.terms || !s.terms.length) return null;
    const es = s.terms.map((q) => under(q.type));
    if (es.every((u) => (u.k === 'slice' || u.k === 'array') && u.elem === es[0].elem)) return Y.slice(es[0].elem);
    if (es.every((u) => (u.k === 'basic' && u.str) || (u.k === 'slice' && u.elem === T.uint8))) return Y.slice(T.uint8);
    return null;
  },

  /** An index: whole, not negative, inside [0:max) when both are known. */
  index(i, max, inclusive = false) {
    this.expr(i);
    return this.indexVal(i, max, inclusive);
  },

  indexVal(i, max, inclusive = false, what = 'index') {
    if (i.m === 'bad') return null;
    if (i.m === 'nil' || !(Y.isInt(i.t) || (i.m === 'const' && i.t === T.uFloat))) {
      this.err(i.p, `invalid argument: ${what} ${this.op(i)} must be integer`); this.bad(i); return null;
    }
    if (i.m !== 'const') { if (Y.isUntyped(i.t)) this.settle(i, T.int); return null; }
    if (Y.isUntyped(i.t)) {
      const r = represent(i.c, T.int);
      if (r === TRUNC) { this.err(i.p, `${this.op(i)} truncated to int`); this.bad(i); return null; }
      if (r === OVER) { this.err(i.p, `invalid argument: ${what} ${this.op(i)} overflows int`); this.bad(i); return null; }
      if (r < 0n) { this.err(i.p, `invalid argument: ${what} ${this.op(i)} must not be negative`); this.bad(i); return null; }
      this.settle(i, T.int);
    } else if (i.c < 0n) { this.err(i.p, `invalid argument: ${what} ${this.op(i)} must not be negative`); this.bad(i); return null; }
    if (max >= 0 && (inclusive ? i.c > BigInt(max) : i.c >= BigInt(max))) { this.err(i.p, `invalid argument: index ${text(i.c)} out of bounds [0:${inclusive ? max + 1 : max}]`); this.bad(i); return null; }
    return i.c;
  },

  xSliceE(n) {
    const { x } = n;
    this.expr(x);
    const parts = [n.lo, n.hi, n.max];
    if (x.m === 'bad') { for (const i of parts) if (i) this.expr(i); this.bad(n); return; }
    const str = x.m !== 'nil' && Y.isStr(x.t);
    const u = str ? T.string : Y.core(x.t) || this.indexTparam(x.t);
    let len = -1; let t = null;
    if (str) {
      if (n.full) { this.err(x.p, `invalid operation: 3-index slice of string`); this.bad(n); return; }
      if (x.m === 'const') len = x.c.length;
      this.settle(x);
      t = x.t; n.kind = 'string';
    } else if (u && u.k === 'array') {
      len = u.len;
      if (x.m !== 'var') { this.err(x.p, `invalid operation: ${this.op(x)} (slice of unaddressable value)`); this.bad(n); return; }
      this.addrTaken(x);
      t = Y.slice(u.elem); n.kind = 'array';
    } else if (u && u.k === 'ptr' && under(u.elem).k === 'array') { len = under(u.elem).len; t = Y.slice(under(u.elem).elem); n.kind = 'array'; } else if (u && u.k === 'slice') { t = x.t; n.kind = 'slice'; }
    if (!t || x.m === 'nil') { this.err(x.p, `cannot slice ${this.op(x)}`); this.bad(n); return; }
    const vals = parts.map((i) => (i ? this.index(i, len, true) : null));
    const known = vals.map((v, i) => [v, parts[i]]).filter((q) => q[0] !== null);
    for (let i = 1; i < known.length; i++) if (known[i - 1][0] > known[i][0]) { this.err(known[i][1].p, `invalid slice indices: ${known[i][0]} < ${known[i - 1][0]}`); this.bad(n); return; }
    this.set(n, 'value', t);
  },

  xAssert(n) {
    this.expr(n.x);
    if (n.x.m === 'bad') { this.bad(n); return; }
    if (!n.type) { this.err(n.p, 'use of .(type) outside type switch'); this.bad(n); return; }
    if (!plainIface(n.x.t)) { this.err(n.x.p, `invalid operation: ${this.op(n.x)} is not an interface`); this.bad(n); return; }
    const t = this.typ(n.type);
    if (t === T.invalid) { this.bad(n); return; }
    if (!Y.isIface(t)) {
      const r = this.missing(t, n.x.t);
      if (r) { this.err(n.p, `impossible type assertion: ${show(n)}\n\t${this.ts(t)} does not implement ${this.ts(n.x.t)} ${r}`); this.bad(n); return; }
    }
    this.set(n, 'commaok', t);
  },

  // ---- composite literals

  xCompLit(n, hint) {
    let t; let base;
    if (n.type) {
      if (n.type.k === 'ArrayT' && n.type.len === 'dots') {
        const e = this.typ(n.type.elem);
        if (e === T.invalid) { this.bad(n); return; }
        const len = this.elements(n, e, -1, 'array');
        t = Y.array(e, len);
        this.set(n, 'value', t);
        n.type.m = 'type'; n.type.t = t;
        return;
      }
      t = this.typ(n.type);
      base = t;
    } else if (hint) {
      t = hint;
      base = under(hint).k === 'ptr' && !['struct', 'array', 'slice', 'map'].includes(under(hint).k) ? under(hint).elem : hint;
      n.viaPtr = base !== t;
    } else { this.err(n.p, 'missing type in composite literal'); this.skipElts(n); this.bad(n); return; }
    if (t === T.invalid) { this.skipElts(n); this.bad(n); return; }
    n.base = base;
    const u = Y.core(base);
    switch (u && u.k) {
      case 'struct': this.structLit(n, base, u); break;
      case 'array': this.elements(n, u.elem, u.len, 'array'); break;
      case 'slice': n.len = this.elements(n, u.elem, -1, 'slice'); break;
      case 'map': {
        const seen = new Map();
        for (const e of n.elts) {
          if (!e.key) { this.err(e.val.p, 'missing key in map literal'); this.expr(e.val, u.elem); continue; }
          this.expr(e.key, u.key);
          this.assign(e.key, u.key, 'map literal');
          if (e.key.m === 'const') {
            const key = typeof e.key.c === 'object' ? `${e.key.c.n}/${e.key.c.d}` : `${typeof e.key.c}${e.key.c}`;
            if (seen.has(key)) this.err(e.key.p, `duplicate key ${show(e.key)} in map literal`);
            seen.set(key, 1);
          }
          this.expr(e.val, u.elem);
          this.assign(e.val, u.elem, 'map literal');
        }
        break;
      }
      default:
        this.skipElts(n);
        this.err(n.p, `invalid composite literal type ${this.ts(t)}`);
        this.bad(n);
        return;
    }
    this.set(n, 'value', t);
  },

  skipElts(n) { this.quiet++; const q = this.quietErr; for (const e of n.elts) if (e.val.k !== 'CompLit' || e.val.type) this.raw(e.val); this.quietErr = q; this.quiet--; },

  structLit(n, t, u) {
    if (!n.elts.length) return;
    if (n.elts[0].key) {
      const seen = new Set();
      for (const e of n.elts) {
        if (!e.key) { this.err(e.val.p, 'mixture of field:value and value elements in struct literal'); this.expr(e.val); continue; }
        if (e.key.k !== 'Name') { this.err(e.key.p, `invalid field name ${show(e.key)} in struct literal`); this.expr(e.val); continue; }
        const name = e.key.v;
        const f = u.fields.find((q) => q.name === name && (Y.exported(name) || q.pkg.path === this.pkg.path));
        if (!f) {
          const alt = u.fields.find((q) => q.name.toLowerCase() === name.toLowerCase());
          let msg = `unknown field ${name} in struct literal of type ${this.ts(t)}`;
          if (alt) {
            if (alt.name === name) msg = `cannot refer to unexported field ${name} in struct literal of type ${this.ts(t)}`;
            else if (alt.pkg.path === this.pkg.path || Y.exported(alt.name)) msg += `, but does have ${alt.name}`;
            else if (alt.name.slice(1) === name.slice(1)) msg += `, but does have unexported ${alt.name}`;
          }
          this.err(e.key.p, msg);
          this.expr(e.val);
          continue;
        }
        if (seen.has(name)) this.err(e.key.p, `duplicate field name ${name} in struct literal`);
        seen.add(name);
        e.field = f;
        this.expr(e.val, f.type, true);
        this.assign(e.val, f.type, 'struct literal');
      }
      return;
    }
    n.elts.forEach((e, i) => {
      if (e.key) { this.err(e.key.p, 'mixture of field:value and value elements in struct literal'); return; }
      const f = u.fields[i];
      this.expr(e.val, f ? f.type : null, true);
      if (!f) { if (i === u.fields.length) this.err(e.val.p, `too many values in struct literal of type ${this.ts(t)}`); return; }
      if (!Y.exported(f.name) && f.pkg.path !== this.pkg.path) { this.err(e.val.p, `implicit assignment to unexported field ${f.name} in struct literal of type ${this.ts(t)}`); return; }
      e.field = f;
      this.assign(e.val, f.type, 'struct literal');
    });
    if (n.elts.length < u.fields.length) this.err(n.rb, `too few values in struct literal of type ${this.ts(t)}`);
  },

  /** Array and slice elements; gives the length they need. */
  elements(n, e, max, what) {
    let at = 0; let top = 0;
    const seen = new Set();
    for (const el of n.elts) {
      let ok = true;
      if (el.key) {
        this.expr(el.key);
        if (el.key.m === 'const' && this.wholeNumber(el.key.c) !== null && (Y.isUntyped(el.key.t) || Y.isInt(el.key.t))) {
          const v = this.indexVal(el.key, max);
          if (v !== null) at = Number(v); else ok = false;
        } else { if (el.key.m !== 'bad') this.err(el.key.p, `index ${show(el.key)} must be integer constant`); ok = false; }
      } else if (max >= 0 && at >= max) { this.err(el.val.p, `index ${at} is out of bounds (>= ${max})`); ok = false; }
      if (ok) { if (seen.has(at)) this.err(el.p, `duplicate index ${at} in array or slice literal`); seen.add(at); }
      el.at = at;
      this.expr(el.val, e, true);
      this.assign(el.val, e, 'array or slice literal');
      at++;
      top = Math.max(top, at);
    }
    return top;
  },

  // ---- calls

  xCall(n, hint) {
    const f = n.f;
    n.unused = false; n.ck = null; n.spread = false;
    this.raw(f);
    if (f.m === 'bad') { for (const a of n.args) { this.quiet++; const q = this.quietErr; this.raw(a); this.quietErr = q; this.quiet--; } this.bad(n); return; }
    if (f.m === 'type') { this.convert(n, f.t); return; }
    if (f.m === 'builtin') { this.builtin(n, unparen(f).v, hint); return; }
    this.single(f);
    if (f.m === 'bad') { this.bad(n); return; }
    const sig = f.m === 'nil' ? null : Y.core(f.t);
    if (!sig || sig.k !== 'func') { for (const a of n.args) this.raw(a); this.err(n.p, `invalid operation: cannot call non-function ${this.op(f)}`); this.bad(n); return; }
    n.ck = 'call';
    const generic = f.generic;
    // the arguments; one call may stand for all of them
    let args = n.args;
    let types = null;
    if (args.length === 1 && !n.dots) {
      const pt = !generic && sig.params.length ? (sig.variadic && sig.params.length === 1 ? sig.params[0].elem : sig.params[0]) : null;
      const a = args[0];
      if (unparen(a).k === 'Call') {
        const ts = this.multi(a);
        if (!ts) { this.bad(n); this.resultAfterError(n, sig, generic); return; }
        if (ts.length > 1) { types = ts; n.spread = true; }
      } else this.expr(a, pt, true);
    } else args.forEach((a, i) => { const pt = generic ? null : i < sig.params.length - (sig.variadic ? 1 : 0) ? sig.params[i] : sig.variadic && !n.dots ? sig.params[sig.params.length - 1].elem : sig.params[i]; this.expr(a, pt || null, true); });
    if (!types && args.some((a) => a.m === 'bad')) { this.resultAfterError(n, sig, generic); return; }
    const vals = types ? types.map((t) => ({ t, m: 'value', p: args[0].p, k: 'spread', x: args[0] })) : args;
    let params = sig.params;
    const count = vals.length;
    if (sig.variadic) {
      if (n.dots) { if (types) { this.err(args[0].p, `cannot use ... with multi-valued ${show(args[0])}`); this.resultAfterError(n, sig, generic); return; } } else if (count >= params.length - 1) {
        const last = params[params.length - 1].elem;
        params = [...params.slice(0, -1), ...Array(count - params.length + 1).fill(last)];
      }
    } else if (n.dots) { this.err(args[args.length - 1].p, `cannot use ... in call to non-variadic ${show(f)}`); this.resultAfterError(n, sig, generic); return; }
    if (count !== params.length) {
      const many = count > params.length;
      const p = many ? vals[params.length].p : n.rp;
      this.err(p, `${many ? 'too many' : 'not enough'} arguments in call to ${show(f)}\n\thave ${this.summary(vals.map((v) => v.t), false, n.dots)}\n\twant ${this.summary(sig.params, sig.variadic)}`);
      this.resultAfterError(n, sig, generic);
      return;
    }
    let s = sig;
    if (generic) {
      const env = this.infer(n, f, generic, params, vals);
      if (!env) { this.bad(n); return; }
      s = Y.subst(sig, env, this.inst);
      f.inst = { o: generic, targs: generic.tparams.map((t) => env.get(t)) };
      this.noteInst(f);
      f.t = s;
      f.generic = null;
      params = params.map((t) => Y.subst(t, env, this.inst));
    }
    vals.forEach((a, i) => {
      const context = `argument to ${show(f)}`;
      if (a.k === 'spread') { this.assignT(args[0], a.t, params[i], context); return; }
      if (a.generic) this.fitGeneric(a, params[i]);
      this.assign(a, params[i], context);
    });
    n.sig = s;
    n.params = params;
    this.result(n, s);
  },

  /** Arguments were wrong, but the result's type is still known: go on quietly. */
  resultAfterError(n, sig, generic) {
    if (generic) { this.bad(n); return; }
    this.result(n, sig);
    if (n.m === 'novalue') this.bad(n);
  },

  result(n, sig) {
    const r = sig.results;
    if (!r.length) this.set(n, 'novalue', T.invalid);
    else this.set(n, 'value', r.length === 1 ? r[0] : Y.tuple(r));
  },

  // ---- generics

  noteInst(f) { if (this.deps) this.deps.add(f.inst.o); },

  instantiate(n, f) {
    const o = f.generic;
    const targs = n.idx.map((i) => this.typ(i));
    if (targs.includes(T.invalid)) { this.bad(n); return; }
    if (targs.length > o.tparams.length) { this.err(n.idx[o.tparams.length].p, `got ${targs.length} type arguments but ${show(f)} has ${o.tparams.length} type parameters`); this.bad(n); return; }
    if (targs.length < o.tparams.length) {
      this.set(n, 'value', o.type);
      n.generic = { ...o, given: targs, o };
      return;
    }
    const bad = this.verify(o.tparams, targs);
    if (bad) { this.err(n.idx[bad.i].p, bad.cause); this.bad(n); return; }
    const env = new Map(o.tparams.map((t, i) => [t, targs[i]]));
    n.inst = { o, targs };
    this.noteInst(n);
    this.set(n, 'value', Y.subst(o.type, env, this.inst));
  },

  /** A generic function used where a plain function type is wanted. */
  fitGeneric(x, want) {
    const o = x.generic;
    const wu = under(want);
    if (wu.k !== 'func') return;
    const set = new Set(o.tparams);
    const env = new Map((o.given || []).map((t, i) => [o.tparams[i], t]));
    if (!Y.unify(o.type, wu, set, env)) return;
    this.coreFill(o.tparams, set, env);
    if (o.tparams.some((t) => !env.get(t))) return;
    const targs = o.tparams.map((t) => env.get(t));
    const bad = this.verify(o.tparams, targs);
    if (bad) { this.err(x.p, bad.cause); this.bad(x); return; }
    const s = Y.subst(o.type, env, this.inst);
    for (let y = x; ; y = y.x) { y.generic = null; y.inst = { o: o.o || o, targs }; y.t = s; if (y.k !== 'Paren') break; }
    this.noteInst(x);
  },

  verify(tparams, targs) {
    const env = new Map(tparams.map((t, i) => [t, targs[i]]));
    for (let i = 0; i < tparams.length; i++) {
      const bound = Y.subst(tparams[i].constraint, env, this.inst);
      const why = this.implements(targs[i], bound, true);
      if (why) return { i, cause: why };
    }
    return null;
  },

  /** Learn more type arguments from constraints such as S ~[]E. */
  coreFill(tparams, set, env) {
    for (let again = true, n = 0; again && n < 10; n++) {
      again = false;
      for (const t of tparams) {
        const s = Y.typeSet(under(t.constraint));
        if (!s.terms || s.terms.length !== 1) continue;
        const [q] = s.terms;
        const have = env.get(t);
        const before = env.size;
        if (have) Y.unify(q.type, q.tilde ? Y.core(have) || under(have) : have, set, env);
        else if (!Y.mentions(q.type, new Set(tparams.filter((w) => !env.get(w))))) env.set(t, Y.subst(q.type, env, this.inst));
        if (env.size !== before) again = true;
      }
    }
    // one inferred type may still mention another parameter
    for (const [k, v] of env) if (Y.mentions(v, set)) env.set(k, Y.subst(v, env, this.inst));
  },

  infer(n, f, o, params, args) {
    const tparams = o.tparams;
    const set = new Set(tparams);
    const env = new Map((o.given || []).map((t, i) => [tparams[i], t]));
    const names = tparams.map((t) => t.name);
    const listed = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')}${names.length > 2 ? ',' : ''} and ${names[names.length - 1]}`;
    const loose = new Map();
    const later = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i]; const p = params[i];
      if (!Y.mentions(p, set)) continue;
      if (a.m === 'nil') continue;
      if (a.generic) { later.push([a, p]); continue; }
      if (Y.isUntyped(a.t)) {
        if (p.k === 'tparam') { const w = loose.get(p) || []; w.push(a); loose.set(p, w); }
        continue;
      }
      const was = new Map(env);
      if (!Y.unify(p, a.t, set, env)) {
        const got = was.size ? Y.subst(p, was, this.inst) : p;
        const e = show(a.k === 'spread' ? a.x : a);
        if (got !== p && !Y.mentions(got, set)) this.err(a.p, `type ${this.ts(a.t)} of ${e} does not match inferred type ${this.ts(got)} for ${this.ts(p)}`);
        else this.err(a.p, `type ${this.ts(a.t)} of ${e} does not match ${this.ts(p)} (cannot infer ${listed})`);
        return null;
      }
    }
    for (const [t, l] of loose) {
      if (env.get(t)) continue;
      let max = l[0].t;
      for (const a of l) {
        if (a.t === max) continue;
        if (!(a.t.num && max.num)) { this.err(a.p, `mismatched types ${this.ts(max)} and ${this.ts(a.t)} (cannot infer ${t.name})`); return null; }
        if (a.t.rank > max.rank) max = a.t;
      }
      env.set(t, Y.defaultType(max));
    }
    this.coreFill(tparams, set, env);
    for (const [a, p] of later) {
      const w = under(Y.subst(p, env, this.inst));
      if (w.k === 'func') { const own = new Set([...a.generic.tparams, ...set]); const e2 = new Map(env); if (Y.unify(a.generic.type, w, own, e2)) for (const t of tparams) if (e2.get(t) && !env.get(t)) env.set(t, e2.get(t)); }
    }
    this.coreFill(tparams, set, env);
    const miss = tparams.find((t) => !env.get(t));
    if (miss) { this.err(n.rp, `in call to ${show(f)}, cannot infer ${miss.name} (declared at ${this.where(miss.p)})`); return null; }
    const targs = tparams.map((t) => env.get(t));
    const bad = this.verify(tparams, targs);
    if (bad) { this.err(f.p, bad.cause); return null; }
    return env;
  },

  // ---- conversions

  convert(n, t) {
    n.ck = 'conv';
    if (n.args.length !== 1) {
      for (const a of n.args) this.raw(a);
      if (!n.args.length) this.err(n.rp, `missing argument in conversion to ${this.ts(t)}`);
      else this.err(n.args[n.args.length - 1].p, `too many arguments in conversion to ${this.ts(t)}`);
      this.bad(n);
      return;
    }
    if (Y.onlyConstraint(t)) { this.expr(n.args[0]); this.err(n.p, `cannot use interface ${this.ts(t)} in conversion (contains specific type constraints or is comparable)`); this.bad(n); return; }
    const x = n.args[0];
    this.expr(x, t, true);
    if (x.m === 'bad') { this.bad(n); return; }
    if (x.generic) { this.expr(x); this.bad(n); return; }
    const u = t.k === 'tparam' ? null : under(t);
    if (x.m === 'const' && constType(t)) {
      let c = represent(x.c, u);
      if (failed(c) && under(x.t).int && u.str) c = runeText(x.c);
      if (failed(c)) {
        if (under(x.t).int && u.int) this.err(x.p, `constant ${text(x.c)} overflows ${this.ts(t)}`);
        else this.err(x.p, `cannot convert ${this.op(x)} to type ${this.ts(t)}${c === TRUNC ? ' (truncated)' : ''}`);
        this.bad(n);
        return;
      }
      if (!(under(x.t).int && u.str)) this.settle(x, t, c); else this.settle(x);
      this.set(n, 'const', t, c);
      return;
    }
    let ok = false; let why = '';
    if (x.m === 'nil') { ok = Y.hasNil(t); if (ok) x.want = t; } else if (x.m === 'const' && t.k === 'tparam') {
      const s = Y.typeSet(under(t.constraint));
      ok = !!s.terms && s.terms.length > 0;
      if (!ok) why = `${this.ts(t)} does not contain specific types`;
      else {
        for (const q of s.terms) {
          const w = under(q.type);
          const c = w.k === 'basic' ? represent(x.c, w) : KIND;
          const bytes = Y.isStr(x.t) && w.k === 'slice' && (under(w.elem) === T.uint8 || under(w.elem) === T.int32);
          if (failed(c) && !bytes && !(x.t.int && w.str)) { ok = false; why = x.t.int && w.int ? `constant ${text(x.c)} overflows ${this.ts(q.type)} (in ${this.ts(t)})` : `cannot convert ${this.op(x)} to type ${this.ts(q.type)} (in ${this.ts(t)})`; break; }
        }
      }
      if (ok) this.settle(x);
    } else {
      if (Y.isUntyped(x.t)) this.settle(x, x.m !== 'const' && constType(t) && !u.str ? t : Y.defaultType(x.t));
      if (x.m === 'bad') { this.bad(n); return; }
      const r = this.convertible(x.t, t);
      ok = r === true;
      why = r === true ? '' : r;
    }
    if (!ok) { this.err(x.p, `cannot convert ${this.op(x)} to type ${this.ts(t)}${why ? ': ' + why : ''}`); this.bad(n); return; }
    this.set(n, 'value', t);
  },

  convertible(v, t) {
    const fit = this.fits(v, t);
    if (fit === true) return true;
    const vt = v.k === 'tparam' ? Y.typeSet(under(v.constraint)).terms : null;
    const tt = t.k === 'tparam' ? Y.typeSet(under(t.constraint)).terms : null;
    if (v.k === 'tparam' || t.k === 'tparam') {
      if ((v.k === 'tparam' && !(vt && vt.length)) || (t.k === 'tparam' && !(tt && tt.length))) return '';
      for (const a of vt || [{ type: v }]) for (const b of tt || [{ type: t }]) if (this.convertible(a.type, b.type) !== true) return `cannot convert ${this.ts(a.type)}${vt ? ` (in ${this.ts(v)})` : ''} to type ${this.ts(b.type)}${tt ? ` (in ${this.ts(t)})` : ''}`;
      return true;
    }
    const a = under(v); const b = under(t);
    const bare = (x) => (x.k === 'struct' ? Y.struct(x.fields.map((f) => ({ ...f, tag: '' }))) : x);
    if (a === b || bare(a) === bare(b)) return true;
    if (v.k === 'ptr' && t.k === 'ptr' && bare(under(v.elem)) === bare(under(t.elem))) return true;
    if (a.k === 'basic' && b.k === 'basic') { if (a.num && b.num) return true; if (b.str && a.int) return true; }
    const text1 = (x) => x.k === 'slice' && (under(x.elem) === T.uint8 || under(x.elem) === T.int32);
    if ((b.str && text1(a)) || (a.str && text1(b))) return true;
    if (a.k === 'slice') {
      if (b.k === 'array' && a.elem === b.elem) return true;
      if (b.k === 'ptr' && under(b.elem).k === 'array' && under(b.elem).elem === a.elem) return true;
    }
    return b.k === 'iface' || a.k === 'iface' ? fit : '';
  },

  // ---- built-in functions

  builtin(n, name, hint) {
    n.ck = 'builtin'; n.name = name;
    const a = n.args;
    const say = `invalid operation: `;
    const stop = (p, msg) => { if (msg) this.err(p, msg); this.bad(n); };
    if (n.dots && name !== 'append') { for (const x of a) this.raw(x); stop(n.p, `${say}invalid use of ... with built-in ${name}`); return; }
    const need = { append: [1, 1], cap: [1], clear: [1], close: [1], copy: [2], delete: [2], len: [1], make: [1, 1], max: [1, 1], min: [1, 1], new: [1], panic: [1], print: [0, 1], println: [0, 1], recover: [0] }[name];
    if (name !== 'make' && name !== 'new') {
      if (a.length === 1 && unparen(a[0]).k === 'Call' && need[0] > 1) { const ts = this.multi(a[0]); if (!ts) { this.bad(n); return; } } else a.forEach((x, i) => this.expr(x, name === 'append' && i && a[0].m !== 'bad' && Y.core(a[0].t) && Y.core(a[0].t).k === 'slice' ? (n.dots ? a[0].t : Y.core(a[0].t).elem) : null, true));
      if (a.some((x) => x.m === 'bad')) { this.bad(n); if (name === 'append' && a[0].m !== 'bad') this.set(n, 'value', a[0].t); return; }
    }
    if (a.length < need[0] || (!need[1] && a.length > need[0])) {
      const few = a.length < need[0];
      stop(few ? n.rp : a[need[0]].p, `${say}${few ? 'not enough' : 'too many'} arguments for ${show(n)} (expected ${need[0]}, found ${a.length})`);
      return;
    }
    const [x, y] = a;
    const u = x && x.t && x.m !== 'nil' && name !== 'make' && name !== 'new' ? Y.core(x.t) : null;
    const elemPtr = u && u.k === 'ptr' ? under(u.elem) : null;
    switch (name) {
      case 'len': case 'cap': {
        n.unused = true;
        const str = x.m !== 'nil' && Y.isStr(x.t);
        if (str && name === 'len') {
          if (x.m === 'const') { this.set(n, 'const', T.int, BigInt(x.c.length)); this.settle(x); return; }
          n.kind = 'string';
        } else if (u && u.k === 'array') n.kind = 'array';
        else if (elemPtr && elemPtr.k === 'array') n.kind = 'array';
        else if (u && (u.k === 'slice' || u.k === 'chan')) n.kind = u.k;
        else if (u && u.k === 'map' && name === 'len') n.kind = 'map';
        else if (!u && x.m !== 'nil' && x.t.k === 'tparam' && (this.indexTparam(x.t) || (Y.typeSet(under(x.t.constraint)).terms || []).every((q) => ['slice', 'map', 'array', 'chan'].includes(under(q.type).k)) && Y.typeSet(under(x.t.constraint)).terms)) n.kind = 'slice';
        else { stop(x.p, `invalid argument: ${this.op(x)} for built-in ${name}`); return; }
        if (n.kind === 'array' && !this.hasCall(x)) { this.set(n, 'const', T.int, BigInt((u.k === 'array' ? u : elemPtr).len)); return; }
        this.set(n, 'value', T.int);
        return;
      }
      case 'append': {
        n.unused = true;
        if (x.m === 'nil') { stop(x.p, 'first argument to append must be a typed slice; have untyped nil'); return; }
        if (!u || u.k !== 'slice') { stop(x.p, `invalid argument: ${this.op(x)} is not a slice`); return; }
        if (n.dots) {
          if (a.length !== 2) { stop(a[1] ? a[1].p : n.p, `can only use ... with final argument in list`); return; }
          if (under(u.elem) === T.uint8 && y.m !== 'nil' && Y.isStr(y.t)) { this.settle(y); n.fromString = true; } else this.assign(y, Y.core(y.t || x.t) === u ? y.t : Y.slice(u.elem), 'argument to append');
        } else a.slice(1).forEach((v) => { if (v.generic) this.fitGeneric(v, u.elem); this.assign(v, u.elem, 'argument to append'); });
        this.set(n, 'value', x.t);
        return;
      }
      case 'copy': {
        const d = u; const s = y.m === 'nil' ? null : Y.core(y.t);
        if (!d || d.k !== 'slice') { stop(x.p, `invalid argument: copy expects slice arguments; found ${this.op(x)} and ${this.op(y)}`); return; }
        if (Y.isStr(y.t) && under(d.elem) === T.uint8) { this.settle(y); n.fromString = true; } else if (!s || s.k !== 'slice') { stop(x.p, `invalid argument: copy expects slice arguments; found ${this.op(x)} and ${this.op(y)}`); return; } else if (s.elem !== d.elem) { stop(x.p, `invalid argument: arguments to copy ${this.op(x)} and ${this.op(y)} have different element types ${this.ts(d.elem)} and ${this.ts(s.elem)}`); return; }
        this.set(n, 'value', T.int);
        return;
      }
      case 'clear':
        if (!u || (u.k !== 'map' && u.k !== 'slice')) { stop(x.p, `invalid argument: cannot clear ${this.op(x)}: argument must be (or constrained by) map or slice`); return; }
        n.kind = u.k;
        this.set(n, 'novalue', T.invalid);
        return;
      case 'close':
        if (!u || u.k !== 'chan') { stop(x.p, `${say}cannot close non-channel ${this.op(x)}`); return; }
        if (u.dir === 'recv') { stop(x.p, `${say}cannot close receive-only channel ${this.op(x)}`); return; }
        this.set(n, 'novalue', T.invalid);
        return;
      case 'delete':
        if (!u || u.k !== 'map') { stop(x.p, `invalid argument: ${this.op(x)} is not a map`); return; }
        this.assign(y, u.key, 'argument to delete');
        this.set(n, 'novalue', T.invalid);
        return;
      case 'make': {
        n.unused = true;
        const t = this.typ(x);
        if (t === T.invalid) { for (const q of a.slice(1)) this.expr(q); this.bad(n); return; }
        const c = Y.core(t);
        let min;
        if (c && c.k === 'slice') min = 2; else if (c && (c.k === 'map' || c.k === 'chan')) min = 1;
        else { stop(x.p, `invalid argument: cannot make ${show(x)}; type must be slice, map, or channel`); return; }
        if (a.length < min || a.length > min + 1) { stop(n.p, `${say}${show(n)} expects ${min} or ${min + 1} arguments; found ${a.length}`); return; }
        const vals = a.slice(1).map((q) => { this.expr(q); if (q.m === 'const' && q.t === T.uFloat && toInt(q.c) !== null) q.c = toInt(q.c); return this.indexVal(q, -1); });
        if (a.slice(1).some((q) => q.m === 'bad')) { this.bad(n); return; }
        if (vals.length === 2 && vals[0] !== null && vals[1] !== null && vals[0] > vals[1]) { stop(a[1].p, `invalid argument: length and capacity swapped`); return; }
        this.set(n, 'value', t);
        return;
      }
      case 'new': {
        n.unused = true;
        const t = this.typ(x);
        if (t === T.invalid) this.bad(n); else this.set(n, 'value', Y.ptr(t));
        return;
      }
      case 'max': case 'min': {
        n.unused = true;
        for (const q of a) if (q.m === 'nil' || !Y.isOrdered(q.t)) { stop(q.p, `invalid argument: ${this.op(q)} cannot be ordered`); return; }
        for (let i = 1; i < a.length; i++) {
          if (!this.match(a[0], a[i])) { this.bad(n); return; }
          if (a[0].t !== a[i].t) { stop(a[i].p, `invalid argument: mismatched types ${this.ts(a[0].t)} (previous argument) and ${this.ts(a[i].t)} (type of ${show(a[i])})`); return; }
        }
        for (const q of a) if (!Y.isUntyped(a[0].t)) this.settle(q, a[0].t);
        // a later typed argument fixes the earlier untyped ones
        const typed = a.find((q) => !Y.isUntyped(q.t));
        if (typed) for (const q of a) this.assign(q, typed.t, `argument to ${name}`);
        if (a.every((q) => q.m === 'const')) {
          let c = a[0].c;
          for (const q of a) if (compare(name === 'max' ? '>' : '<', q.c, c)) c = q.c;
          this.set(n, 'const', a.reduce((m, q) => (q.t.rank > m.rank ? q.t : m), a[0].t), c);
          return;
        }
        this.set(n, 'value', a[0].t);
        return;
      }
      case 'panic':
        this.assign(x, Y.any, 'argument to panic');
        this.set(n, 'novalue', T.invalid);
        return;
      case 'print': case 'println':
        for (const q of a) { if (q.m === 'nil') { stop(q.p, 'use of untyped nil in argument to built-in ' + name); return; } this.settle(q); }
        this.set(n, 'novalue', T.invalid);
        return;
      default: // recover
        if (this.fn) this.fn.recovers = true;
        this.set(n, 'value', Y.any);
    }
  },

  /** len(array) is a constant unless evaluating it could do something. */
  hasCall(x) {
    let found = false;
    const walk = (n) => {
      if (!n || typeof n !== 'object' || found) return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if ((n.k === 'Call' && n.ck !== 'conv' && n.m !== 'const') || (n.k === 'Unary' && n.op === '<-')) { found = true; return; }
      if (n.k === 'FuncLit') return;
      for (const key of ['x', 'y', 'f', 'args', 'idx', 'lo', 'hi']) walk(n[key]);
    };
    walk(x);
    return found;
  },
};
export { isRat };
