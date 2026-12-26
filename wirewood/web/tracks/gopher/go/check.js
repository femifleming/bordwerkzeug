// The type checker. It walks the syntax tree the way the real compiler does,
// writes what it learned on the nodes (n.t the type, n.m the kind of operand,
// n.c a constant's value, a name's object in n.o) and collects errors worded
// like the real ones. Expressions are in check-expr.js.

import { posFile, posLine, posCol } from './scan.js';
import { show, unparen } from './parse.js';
import * as Y from './types.js';
import { expressions } from './check-expr.js';

const { T, under, str } = Y;

export class Scope {
  constructor(up) { this.up = up; this.names = new Map(); }

  find(name) {
    for (let s = this; s; s = s.up) { const o = s.names.get(name); if (o) return o; }
    return null;
  }
}

// ---- the names every Go file starts with

export const universe = new Scope(null);
{
  const put = (o) => universe.names.set(o.name, Object.assign(o, { universe: true, done: true, p: 0 }));
  for (const n of ['bool', 'int', 'int8', 'int16', 'int32', 'int64', 'uint', 'uint8', 'uint16', 'uint32', 'uint64', 'uintptr', 'float32', 'float64', 'string']) put({ k: 'type', name: n, type: T[n] });
  put({ k: 'type', name: 'byte', type: T.uint8 });
  put({ k: 'type', name: 'rune', type: T.int32 });
  put({ k: 'type', name: 'any', type: Y.any });
  const err = Y.named('error', null);
  err.u = Y.iface([{ name: 'Error', sig: Y.func([], [T.string]), pkg: null }]);
  put({ k: 'type', name: 'error', type: err });
  const cmp = Y.named('comparable', null);
  cmp.u = { k: 'iface', id: -1, methods: [], embeds: [], set: null, isComparable: true };
  put({ k: 'type', name: 'comparable', type: cmp });
  put({ k: 'const', name: 'true', type: T.uBool, val: true });
  put({ k: 'const', name: 'false', type: T.uBool, val: false });
  put({ k: 'const', name: 'iota', type: T.uInt, val: 0n, iota: true });
  put({ k: 'nil', name: 'nil', type: T.uNil });
  for (const n of ['append', 'cap', 'clear', 'close', 'copy', 'delete', 'len', 'make', 'max', 'min', 'new', 'panic', 'print', 'println', 'recover']) put({ k: 'builtin', name: n });
  for (const n of ['complex', 'real', 'imag', 'complex64', 'complex128']) put({ k: 'missing', name: n });
}
export const errorType = universe.names.get('error').type;

/** A package: its name, its files' trees and its scope. */
export class Pkg {
  constructor(path, name, std = false) {
    this.path = path; this.name = name; this.std = std;
    this.files = []; this.scope = new Scope(universe); this.objs = []; this.methods = []; this.inits = [];
    this.imports = new Set(); this.unknown = null;
  }
}

const IOTA_MSG = 'cannot use iota outside constant declaration';

export class Checker {
  /**
   * `load(path)` gives a standard package (already checked) or null;
   * `fileName(i)` the name of file number i, for messages that mention a place.
   */
  constructor({ load, fileName, local }) {
    this.load = load;
    this.fileName = fileName;
    this.local = local || (() => null);
    this.errs = [];
    this.quiet = 0;
    this.pkg = null; this.scope = universe; this.fn = null; this.iota = null; this.deps = null;
    this.instances = new Map();
  }

  // ---- errors

  err(p, msg, soft = false) {
    if (this.quiet) { this.quietErr = this.quietErr || [p, msg]; return; }
    if (/invalid type/.test(msg) && this.errs.length) return; // the first mistake was enough
    if (this.errs.some((e) => e[0] === p && (e[1] === msg || !soft))) return;
    this.errs.push([p, msg, soft]);
  }

  where(p) { return `${this.fileName(posFile(p))}:${posLine(p)}:${posCol(p)}`; }

  ts(t) { return str(t, this.pkg); }

  // ---- a package

  /** Collect every package-level name, then check everything. */
  check(pkg) {
    this.collect(pkg);
    for (const o of pkg.objs) this.resolve(o);
    for (const m of pkg.methods) this.method(m);
    for (const o of pkg.objs) if (o.k === 'type') this.finite(o);
    const errsBefore = this.errs.length;
    for (const o of pkg.objs) if (o.k === 'func') this.funcBody(o);
    for (const o of pkg.inits) this.funcBody(o);
    for (const m of pkg.methods) if (m.sig) this.funcBody(m);
    pkg.varOrder = this.errs.length === errsBefore ? this.initOrder(pkg) : [];
    for (const f of pkg.files) this.unusedImports(f);
  }

  collect(pkg) {
    this.pkg = pkg;
    const all = [];
    for (const f of pkg.files) {
      f.pkg = pkg;
      f.scope = new Scope(pkg.scope);
      for (const im of f.imports) this.importSpec(f, im);
    }
    const declare = (o) => {
      Object.assign(o, { pkg, level: 0, done: false });
      if (o.name === '_') { pkg.objs.push(o); return; }
      if (o.name === 'init' || (o.name === 'main' && pkg.name === 'main')) {
        if (o.k !== 'func') { this.err(o.p, `cannot declare ${o.name} - must be func`); return; }
        if (o.decl.tparams) this.err(o.decl.tparams[0].p, `func ${o.name} must have no type parameters`);
        if (o.decl.type.params.length || o.decl.type.results.length) this.err(o.p, `func ${o.name} must have no arguments and no return values`);
        if (o.name === 'init') { pkg.inits.push(o); return; }
      }
      const was = pkg.scope.names.get(o.name);
      if (was) { this.err(o.p, `${o.name} redeclared in this block\n\t${this.where(was.p)}: other declaration of ${o.name}`); return; }
      pkg.scope.names.set(o.name, o);
      pkg.objs.push(o);
    };
    for (const f of pkg.files) {
      for (const d of f.decls) {
        if (d.k === 'Const') {
          this.constArity(d);
          d.names.forEach((n, i) => { const o = { k: 'const', name: n.v, p: n.p, decl: d, i, file: f }; n.o = o; declare(o); });
        } else if (d.k === 'Var') {
          const group = { decl: d, file: f, objs: [], done: false };
          if (this.varArity(d)) d.names.forEach((n, i) => { const o = { k: 'var', name: n.v, p: n.p, decl: d, i, file: f, group, global: true, used: true }; n.o = o; group.objs.push(o); declare(o); });
          all.push(group);
        } else if (d.k === 'Type') declare({ k: 'type', name: d.name.v, p: d.name.p, decl: d, file: f });
        else if (d.recv) pkg.methods.push({ k: 'func', name: d.name.v, p: d.name.p, decl: d, file: f, pkg, isMethod: true });
        else declare({ k: 'func', name: d.name.v, p: d.name.p, decl: d, file: f });
      }
      for (const [name, o] of f.scope.names) {
        const was = pkg.scope.names.get(name);
        if (was) this.err(o.p, `${name} already declared through import of package`);
      }
    }
    pkg.varGroups = all;
    // hang methods on their types
    for (const m of pkg.methods) {
      let r = unparen(m.decl.recv.type);
      m.ptr = false;
      if (r.k === 'Unary' && r.op === '*') { m.ptr = true; r = unparen(r.x); }
      m.recvParams = null;
      if (r.k === 'Index') { m.recvParams = r.idx; r = unparen(r.x); }
      if (r.k !== 'Name') { this.err(r.p, `invalid receiver type ${show(m.decl.recv.type)}`); continue; }
      const base = pkg.scope.names.get(r.v);
      m.baseName = r;
      if (!base) {
        const u = universe.names.get(r.v);
        if (u && u.k === 'type') this.err(r.p, `cannot define new methods on non-local type ${r.v}`); else this.err(r.p, `undefined: ${r.v}`);
        continue;
      }
      if (base.k !== 'type') { this.err(r.p, `${r.v} is not a type`); continue; }
      m.base = base;
      base.methodDecls = base.methodDecls || [];
      const dup = base.methodDecls.find((x) => x.name === m.name);
      if (m.name === '_') continue;
      if (dup) { this.err(m.p, `method ${r.v}.${m.name} already declared at ${this.where(dup.p)}`); m.dup = true; continue; }
      base.methodDecls.push(m);
    }
  }

  importSpec(f, im) {
    let pkg = this.local(im.path);
    if (typeof pkg === 'string') { this.err(im.pathp, pkg); pkg = null; if (!im.name) { const n = im.path.split('/').pop(); f.scope.names.set(n, { k: 'pkg', name: n, p: im.p, pkg: null, used: true, bad: true }); } return; }
    if (!pkg) pkg = this.load(im.path);
    if (!pkg || typeof pkg === 'string') {
      this.err(im.pathp, pkg || `package ${im.path} is not in std`);
      const n = im.name ? im.name.v : im.path.split('/').pop();
      f.scope.names.set(n, { k: 'pkg', name: n, p: im.p, pkg: null, used: true, bad: true });
      return;
    }
    f.pkg.imports.add(pkg);
    const name = im.name ? im.name.v : pkg.name;
    if (name === '_') return;
    if (name === '.') { this.err(im.p, 'dot imports are not in this small Go'); return; }
    if (name === 'init') { this.err(im.p, 'cannot import package as init - init must be a func'); return; }
    if (f.scope.names.has(name)) { this.err(im.name ? im.name.p : im.pathp, `${name} redeclared in this block\n\t${this.where(f.scope.names.get(name).p)}: other declaration of ${name}`); return; }
    f.scope.names.set(name, { k: 'pkg', name, p: im.name ? im.name.p : im.pathp, pkg, used: false, path: im.path, renamed: im.name && im.name.v !== pkg.name });
  }

  unusedImports(f) {
    for (const o of f.scope.names.values()) {
      if (o.used) continue;
      const base = o.path.split('/').pop();
      this.err(o.p, base !== o.name ? `${JSON.stringify(o.path)} imported as ${o.name} and not used` : `${JSON.stringify(o.path)} imported and not used`, true);
    }
  }

  constArity(d) {
    const vals = d.vals || [];
    if (!vals.length) { this.err(d.p, 'missing init expr for const declaration'); return; }
    if (d.names.length > vals.length) this.err(d.names[vals.length].p, 'missing init expr for const declaration');
    else if (d.names.length < vals.length) this.err(d.inherited ? d.p : vals[d.names.length].p, 'extra init expr');
  }

  varArity(d) {
    if (!d.vals) return true;
    const l = d.names.length; const r = d.vals.length;
    if (l === r || r === 1) return true;
    if (l > r) this.err(d.names[r].p, `missing init expr for ${d.names[r].v}`);
    else this.err(d.vals[l].p, 'extra init expr');
    for (const n of d.names) { const o = { k: 'var', name: n.v, p: n.p, pkg: this.pkg, type: T.invalid, done: true, used: true, global: true }; if (this.scope === universe) this.pkg.scope.names.set(n.v, o); else this.scope.names.set(n.v, o); }
    return false;
  }

  /** Run f as if standing in another declaration. */
  inside(ctx, f) {
    const { pkg, scope, fn, iota, deps, file } = this;
    Object.assign(this, { iota: null, deps: null, fn: null }, ctx);
    try { return f(); } finally { Object.assign(this, { pkg, scope, fn, iota, deps, file }); }
  }

  // ---- package-level names are worked out when first needed

  resolve(o) {
    if (o.done) return;
    if (o.busy) { this.cycle(o); return; }
    if (o.k === 'type') { this.typeObj(o); return; }
    o.busy = true;
    this.stack = this.stack || [];
    this.stack.push(o);
    this.inside({ pkg: o.pkg, scope: o.file.scope, file: o.file, deps: o.deps = o.k === 'var' ? o.group.deps = o.group.deps || new Set() : new Set() }, () => {
      if (o.k === 'const') this.constObj(o);
      else if (o.k === 'var') this.varGroup(o.group);
      else this.funcObj(o);
    });
    this.stack.pop();
    o.busy = false;
    o.done = true;
  }

  cycle(o) {
    if (o.k === 'func') return;
    const from = this.stack.slice(this.stack.indexOf(o));
    if (o.type && o.k === 'var' && o.decl.type) return;
    if (from.length <= 1) this.err(o.p, `initialization cycle: ${o.name} refers to itself`);
    else this.err(o.p, `initialization cycle for ${o.name}\n${from.map((x, i) => `\t${this.where(x.p)}: ${x.name} refers to ${(from[i + 1] || from[0]).name}`).join('\n')}`);
    o.type = T.invalid; o.val = null; o.done = true;
  }

  constObj(o) {
    const d = o.decl;
    o.type = T.invalid;
    o.val = null;
    const x = (d.vals || [])[o.i];
    const t = d.type ? this.typ(d.type) : null;
    if (!x) return;
    const was = this.iota;
    this.iota = BigInt(d.iota);
    if (t && t !== T.invalid && under(t).k !== 'basic') { this.err(d.type.p, `invalid constant type ${this.ts(t)}`); this.expr(x); this.iota = was; return; }
    this.expr(x);
    this.iota = was;
    if (x.m === 'bad') return;
    if (x.m !== 'const') { this.err(x.p, `${this.op(x)} is not constant`); return; }
    if (t) { this.assign(x, t, 'constant declaration'); if (x.m === 'bad') return; o.type = t; } else o.type = x.t;
    o.val = x.c;
  }

  varGroup(g) {
    if (g.done) return;
    g.done = true;
    const d = g.decl;
    if (d.type) { const t = this.typ(d.type, 'var'); for (const o of g.objs) o.type = t; }
    if (d.vals) this.initVars(g.objs, d.vals, null, d.type ? null : 1);
    for (const o of g.objs) { if (!o.type) o.type = T.invalid; o.done = true; }
  }

  funcObj(o) {
    const d = o.decl;
    this.scope = new Scope(this.scope);
    if (d.tparams) o.tparams = this.tparams(d.tparams);
    o.type = this.signature(d.type);
    if (!d.body && !o.pkg.std) this.err(o.p, `missing function body`);
  }

  /** Declare type parameters in the current scope. */
  tparams(list) {
    const out = [];
    for (const q of list) {
      const t = Y.tparam(q.name.v, null);
      this.declare({ k: 'type', name: q.name.v, p: q.name.p, type: t, done: true, used: true });
      t.p = q.name.p;
      out.push(t);
    }
    let last = null; let lastT = null;
    list.forEach((q, i) => {
      if (q.type !== last) { last = q.type; lastT = this.constraint(q.type); }
      out[i].constraint = lastT;
    });
    return out;
  }

  constraint(x) {
    if (x.k === 'Union') {
      const one = x.terms.length === 1 && !x.terms[0].tilde;
      if (one) return this.constraint(x.terms[0].type);
      const t = this.unionT(x);
      return Y.iface([], [t]);
    }
    const t = this.typ(x, 'constraint');
    if (t === T.invalid || t.k === 'tparam') { if (t.k === 'tparam') { this.err(x.p, `cannot use a type parameter as constraint`); return Y.any; } return t === T.invalid ? Y.any : t; }
    if (Y.isIface(t)) return t;
    return Y.iface([], [{ terms: [{ tilde: false, type: t }] }]);
  }

  unionT(x) {
    const terms = x.terms.map((q) => {
      const type = this.typ(q.type, 'constraint');
      if (type === T.invalid) return null;
      if (type.k === 'tparam') { this.err(q.p, `term cannot represent type parameter ${this.ts(type)}`); return null; }
      if (q.tilde && under(type) !== type) { this.err(q.p, `invalid use of ~ (underlying type of ${this.ts(type)} is ${this.ts(under(type))})`); return null; }
      if (x.terms.length > 1 && Y.isIface(type)) {
        const s = Y.typeSet(under(type));
        if (s.methods.size) { this.err(q.p, `cannot use ${this.ts(type)} in union (${this.ts(type)} contains methods)`); return null; }
        if (s.comparable) { this.err(q.p, `cannot use comparable in union`); return null; }
      }
      return { tilde: q.tilde, type };
    }).filter(Boolean);
    for (let i = 0; i < terms.length; i++) {
      for (let j = 0; j < i; j++) {
        const [a, b] = [terms[i], terms[j]];
        if (a.type === b.type || (b.tilde && under(a.type) === b.type)) { this.err(x.terms[i].p, `overlapping terms ${Y.termsStr([a], this.pkg)} and ${Y.termsStr([b], this.pkg)}`); break; }
      }
    }
    return { terms };
  }

  // ---- type declarations

  typeObj(o) {
    const d = o.decl;
    if (d.alias) {
      if (o.busy) { this.err(o.p, `invalid recursive type ${o.name}`); o.type = T.invalid; o.done = true; return; }
      o.busy = true;
      if (d.tparams) this.err(d.p, 'generic type aliases are not in this small Go');
      o.type = this.inside({ pkg: o.pkg, scope: o.scope || o.file.scope, file: o.file, fn: o.fn || null }, () => this.typ(d.type));
      o.busy = false; o.done = true;
      return;
    }
    const pkg = o.pkg || this.pkg;
    const t = Y.named(o.name, pkg);
    t.obj = o;
    o.type = t;
    o.done = true; // its own name may appear inside it
    const ctx = { pkg, scope: new Scope(o.scope || o.file.scope), file: o.file, fn: o.fn || null };
    this.inside(ctx, () => {
      if (d.tparams) { o.tparams = this.tparams(d.tparams); t.tparams = o.tparams; t.generic = true; }
      for (const m of o.methodDecls || []) {
        const self = this;
        t.methods.set(m.name, { name: m.name, ptr: m.ptr, pkg, decl: m, get sig() { self.method(m); return m.sig || Y.func([], []); } });
      }
      const inner = this.scope;
      t.resolve = () => {
        t.busy = true;
        t.u = this.inside({ ...ctx, scope: inner }, () => {
          const r = this.typ(d.type, 'constraint');
          if (r.k === 'tparam') { this.err(d.type.p, 'cannot use a type parameter as RHS in type declaration'); return T.invalid; }
          if (r === T.invalid) return r;
          if (r.k === 'named' && !r.u && r.busy) { this.err(o.p, r === t ? `invalid recursive type: ${o.name} refers to itself` : `invalid recursive type ${o.name}`); return T.invalid; }
          return under(r);
        });
        t.busy = false;
      };
      under(t);
      if (t.u.k === 'struct') {
        for (const m of o.methodDecls || []) {
          const f = t.u.fields.find((x) => x.name === m.name);
          if (f) this.err(m.p, `field and method with the same name ${m.name}\n\t${this.where(f.p || o.p)}: other declaration of ${m.name}`);
        }
      }
    });
  }

  /** A type may not contain itself by value. */
  finite(o) {
    if (!o.type || o.type.k !== 'named' || o.checkedFinite) return;
    const path = [];
    const walk = (t) => {
      if (t.k === 'array') return walk(t.elem);
      if (t.k === 'struct') return t.fields.some((f) => walk(f.type));
      if (t.k === 'named') {
        const root = t.origin || t;
        const i = path.indexOf(root);
        if (i >= 0) {
          const loop = path.slice(i);
          const first = loop[0].obj;
          if (first.checkedFinite) return true;
          for (const x of loop) x.obj.checkedFinite = true;
          if (loop.length === 1) this.err(first.p, `invalid recursive type ${first.name}\n\t${this.where(first.p)}: ${first.name} refers to ${first.name}`);
          else this.err(first.p, `invalid recursive type ${first.name}\n${loop.map((x, j) => `\t${this.where(x.obj.p)}: ${x.name} refers to ${(loop[j + 1] || loop[0]).name}`).join('\n')}`);
          for (const x of loop) x.u = T.invalid;
          return true;
        }
        if (!root.obj || root.obj.checkedFinite || !root.u) return false;
        path.push(root);
        const r = walk(root.u);
        path.pop();
        return r;
      }
      return false;
    };
    walk(o.type);
    o.checkedFinite = true;
  }

  /** Work out a method's signature. */
  method(m) {
    if (m.sig || m.sigBusy || !m.base) return;
    m.sigBusy = true;
    this.inside({ pkg: m.pkg, scope: new Scope(m.file.scope), file: m.file }, () => {
      this.resolve(m.base);
      const base = m.base.type;
      if (base === T.invalid || base.k !== 'named' || !base.obj || base.obj !== m.base) { if (base !== T.invalid) this.err(m.baseName.p, `cannot define new methods on non-local type ${this.ts(base)}`); return; }
      const u = under(base);
      if (u.k === 'ptr' || u.k === 'iface') { this.err(m.baseName.p, `invalid receiver type ${this.ts(base)} (pointer or interface type)`); return; }
      if (base.tparams) {
        if (!m.recvParams) { this.err(m.baseName.p, `cannot use generic type ${m.base.name}[${base.tparams.map((x) => `${x.name} ${this.ts(x.constraint)}`).join(', ')}] without instantiation`); return; }
        if (m.recvParams.length !== base.tparams.length) { this.err(m.recvParams[0].p, `receiver declares ${m.recvParams.length} type parameters, but receiver base type declares ${base.tparams.length}`); return; }
        m.tparams = m.recvParams.map((n) => Y.tparam(n.v, null));
        const env = new Map(base.tparams.map((x, i) => [x, m.tparams[i]]));
        m.tparams.forEach((t, i) => {
          t.constraint = Y.subst(base.tparams[i].constraint, env, this.inst);
          if (m.recvParams[i].v !== '_') this.declare({ k: 'type', name: m.recvParams[i].v, p: m.recvParams[i].p, type: t, done: true, used: true });
        });
        m.recvType = this.inst(base, m.tparams);
      } else {
        if (m.recvParams) { this.err(m.baseName.p, `${m.base.name} is not a generic type`); return; }
        m.recvType = base;
      }
      m.sig = this.signature(m.decl.type);
      m.type = m.sig;
      if (!m.decl.body && !m.pkg.std) this.err(m.p, 'missing function body');
    });
  }

  /** An instance of a generic type. */
  inst = (origin, targs) => {
    const key = `${origin.id}[${targs.map((t) => t.id).join(',')}]`;
    let t = this.shared.get(key);
    if (t) return t;
    t = Y.named(origin.name, origin.pkg);
    this.shared.set(key, t);
    t.origin = origin; t.targs = targs; t.obj = origin.obj;
    const env = new Map(origin.tparams.map((x, i) => [x, targs[i]]));
    t.resolve = () => { t.u = Y.subst(under(origin), env, this.inst); };
    for (const [n, m] of origin.methods) {
      let sig = null;
      const inst = this.inst;
      t.methods.set(n, { name: n, ptr: m.ptr, pkg: m.pkg, decl: m.decl, targs,
        get sig() {
          if (sig) return sig;
          const s = m.sig; // works out the method's own type parameters first
          const own = new Map((m.decl.tparams || []).map((x, i) => [x, targs[i]]));
          sig = Y.subst(s, own, inst);
          return sig;
        } });
    }
    return t;
  };

  shared = Checker.sharedInstances;

  static sharedInstances = new Map();

  // ---- type expressions

  /** The type an expression names. `use`: 'var' (default) or 'constraint'. */
  typ(x, use = 'var') {
    const t = this.typ1(x);
    if (t !== T.invalid && use !== 'constraint' && Y.onlyConstraint(t)) {
      const s = Y.typeSet(under(t));
      this.err(x.p, `cannot use type ${this.ts(t)} outside a type constraint: interface ${s.terms ? 'contains type constraints' : 'is (or embeds) comparable'}`);
      return T.invalid;
    }
    return t;
  }

  typ1(x) {
    x.m = 'type';
    x.t = this.typ2(x);
    return x.t;
  }

  typ2(x) {
    switch (x.k) {
      case 'Paren': return this.typ1(x.x);
      case 'Name': case 'Sel': {
        const o = this.typeName(x);
        if (!o) return T.invalid;
        if (o.tparams && !(x.bare)) { this.err(x.p, `cannot use generic type ${this.generic(o)} without instantiation`); return T.invalid; }
        return o.type;
      }
      case 'Index': {
        x.x.bare = true;
        const o = this.typeName(x.x);
        if (!o) { x.idx.forEach((y) => this.typ(y)); return T.invalid; }
        if (!o.tparams) { this.err(x.p, `${show(x.x)} is not a generic type`); return T.invalid; }
        const targs = x.idx.map((y) => this.typ(y));
        if (targs.includes(T.invalid)) return T.invalid;
        if (targs.length !== o.tparams.length) {
          const few = targs.length < o.tparams.length;
          this.err(few ? x.idx[x.idx.length - 1].p : x.idx[o.tparams.length].p, `${few ? 'not enough' : 'too many'} type arguments for type ${o.name}: have ${targs.length}, want ${o.tparams.length}`);
          return T.invalid;
        }
        const bad = this.verify(o.tparams, targs);
        if (bad) this.err(x.idx[bad.i].p, bad.cause);
        return this.inst(o.type, targs);
      }
      case 'Unary':
        if (x.op === '*') { const e = this.typ1(x.x); if (e !== T.invalid && Y.onlyConstraint(e)) this.typ(x.x); return e === T.invalid ? e : Y.ptr(e); }
        break;
      case 'ArrayT': {
        if (x.len === 'dots') { this.err(x.p, 'invalid use of [...] array (outside a composite literal)'); this.typ(x.elem); return T.invalid; }
        const e = x.len ? null : this.typ(x.elem);
        if (!x.len) return e === T.invalid ? e : Y.slice(e);
        const n = this.arrayLen(x.len);
        const el = this.typ(x.elem);
        return n < 0 || el === T.invalid ? T.invalid : Y.array(el, n);
      }
      case 'MapT': {
        const k = this.typ(x.key); const v = this.typ(x.val);
        if (k === T.invalid || v === T.invalid) return T.invalid;
        const test = () => { if (!(k.k === 'tparam' && !k.constraint) && !Y.comparable(k)) this.err(x.key.p, `invalid map key type ${this.ts(k)}${k.k === 'tparam' ? ' (missing comparable constraint)' : ''}`); };
        if (k.k === 'named' && !k.u) this.later(test); else test();
        return Y.mapOf(k, v);
      }
      case 'ChanT': { const e = this.typ(x.elem); return e === T.invalid ? e : Y.chan(e, x.dir); }
      case 'FuncT': return this.signature(x);
      case 'StructT': return this.structT(x);
      case 'InterT': return this.interT(x);
      case 'Union': return this.constraint(x);
      default:
    }
    this.err(x.p, `${show(x)} is not a type`);
    return T.invalid;
  }

  later(f) { f(); }

  generic(o) { return `${o.name}[${this.tparamsStr(o.tparams)}]`; }

  tparamsStr(tps) {
    let s = '';
    tps.forEach((q, i) => {
      if (i) s += q.constraint === tps[i - 1].constraint ? ', ' : ` ${this.ts(tps[i - 1].constraint)}, `;
      s += q.name;
    });
    return `${s} ${this.ts(tps[tps.length - 1].constraint)}`;
  }

  /** The type object behind a (qualified) name, complaining if there is none. */
  typeName(x) {
    if (x.k === 'Name') {
      if (x.v === '_') { this.err(x.p, 'cannot use _ as value or type'); return null; }
      const o = this.look(x);
      if (!o) return null;
      if (o.k === 'missing') { this.err(x.p, `complex numbers are in real Go, but not in this small Go`); return null; }
      if (o.k !== 'type') { if (o.k === 'pkg') this.err(x.p, `use of package ${x.v} not in selector`); else { this.use(o); this.err(x.p, `${x.v} is not a type`); } return null; }
      this.resolve(o);
      return o.type === T.invalid ? null : o;
    }
    if (x.k === 'Sel' && x.x.k === 'Name') {
      const q = this.scope.find(x.x.v);
      if (q && q.k === 'pkg') {
        const o = this.member(q, x);
        if (!o) return null;
        if (o.k !== 'type') { this.err(x.p, `${show(x)} is not a type`); return null; }
        this.resolve(o);
        return o;
      }
    }
    if (x.k === 'Paren') return this.typeName(x.x);
    this.err(x.p, `${show(x)} is not a type`);
    return null;
  }

  arrayLen(x) {
    if (x.k === 'Name') {
      const o = this.scope.find(x.v);
      if (!o) { this.err(x.p, `undefined array length ${x.v} or missing type constraint`); return -1; }
      if (o.k !== 'const' && o.k !== 'pkg') { this.use(o); this.err(x.p, `invalid array length ${x.v}`); return -1; }
    }
    this.expr(x);
    if (x.m === 'bad') return -1;
    if (x.m !== 'const') { this.err(x.p, `array length ${this.op(x)} must be constant`); return -1; }
    const n = this.wholeNumber(x.c);
    if (n === null || (!Y.isUntyped(x.t) && !Y.isInt(x.t))) { this.err(x.p, `array length ${this.op(x)} must be integer`); return -1; }
    if (n < 0n || n > 1n << 40n) { this.err(x.p, `invalid array length ${this.op(x)}`); return -1; }
    return Number(n);
  }

  signature(x) {
    const each = (l) => {
      let last = null; let lastT = null;
      return l.map((q) => {
        if (q.type === last) return lastT;
        last = q.type;
        lastT = this.typ(q.type);
        if (q.dots && lastT !== T.invalid) lastT = Y.slice(lastT);
        return lastT;
      });
    };
    const ps = each(x.params);
    const rs = each(x.results);
    const v = !!x.params.length && x.params[x.params.length - 1].dots;
    return Y.func(ps, rs, v);
  }

  structT(x) {
    const seen = new Map();
    let last = null; let lastT = null;
    const fields = x.fields.map((f) => {
      const type = f.type === last ? lastT : this.typ(f.type);
      last = f.type; lastT = type;
      let name = f.name && f.name.v;
      if (f.embedded) {
        let b = unparen(f.type);
        if (b.k === 'Unary') b = unparen(b.x);
        if (b.k === 'Index') b = b.x;
        name = b.k === 'Sel' ? b.sel.v : b.v;
        if (type !== T.invalid) {
          if (type.k === 'tparam') this.err(f.p, 'embedded field type cannot be a type parameter');
          else if (type.k === 'ptr' && Y.isIface(type.elem)) this.err(f.p, 'embedded field type cannot be a pointer to an interface');
        }
      }
      if (name !== '_') {
        if (seen.has(name)) this.err(f.p, `${name} redeclared\n\t${this.where(seen.get(name))}: other declaration of ${name}`);
        else seen.set(name, f.p);
      }
      return { name, type, embedded: f.embedded, tag: f.tag || '', pkg: this.pkg, p: f.p };
    });
    if (fields.some((f) => f.type === T.invalid)) { this.badStruct = true; }
    return Y.struct(fields);
  }

  interT(x) {
    const ms = []; const embeds = [];
    for (const e of x.elems) {
      if (e.name) {
        if (ms.some((m) => m.name === e.name.v)) { this.err(e.p, `duplicate method ${e.name.v}`); continue; }
        ms.push({ name: e.name.v, sig: this.signature(e.type), pkg: this.pkg });
      } else if (e.type.terms.length === 1 && !e.type.terms[0].tilde) {
        const t = this.typ(e.type.terms[0].type, 'constraint');
        if (t === T.invalid) continue;
        if (t.k === 'tparam') { this.err(e.p, 'term cannot represent type parameter ' + t.name); continue; }
        embeds.push(Y.isIface(t) ? t : { terms: [{ tilde: false, type: t }] });
      } else embeds.push(this.unionT(e.type));
    }
    return Y.iface(ms, embeds);
  }

  // ---- names

  declare(o) {
    if (o.name === '_' || !o.name) return o;
    const was = this.scope.names.get(o.name);
    if (was) { this.err(o.p, `${o.name} redeclared in this block\n\t${this.where(was.p)}: other declaration of ${o.name}`); return o; }
    this.scope.names.set(o.name, o);
    return o;
  }

  local1(name, p, type, extra) {
    const o = { k: 'var', name, p, type, used: false, fn: this.fn, done: true, id: (this.ids = (this.ids || 0) + 1), ...extra };
    if (this.fn && name !== '_' && !(extra && extra.used)) this.fn.vars.push(o);
    return o;
  }

  look(x) {
    const o = this.scope.find(x.v);
    if (!o) { this.err(x.p, `undefined: ${x.v}`); return null; }
    x.o = o;
    return o;
  }

  use(o) { o.used = true; }

  /** Look up `pkg.Name`. */
  member(q, x) {
    q.used = true;
    x.x.o = q; x.x.m = 'pkg'; x.x.t = T.invalid;
    if (!q.pkg) return null;
    const name = x.sel.v;
    const o = q.pkg.scope.names.get(name);
    if (!o || (q.pkg.std && !o.decl)) {
      if (q.pkg.unknown && q.pkg.unknown.has(name)) { this.err(x.sel.p, `${show(x)} is in real Go, but not in this small Go`); return null; }
      if (!Y.exported(name) && q.pkg.scope.names.has(name)) { this.err(x.sel.p, `name ${name} not exported by package ${q.pkg.name}`); return null; }
      const other = [...q.pkg.scope.names.keys()].find((n) => Y.exported(n) && n.toLowerCase() === name.toLowerCase());
      this.err(x.sel.p, other ? `undefined: ${show(x)} (but have ${other})` : `undefined: ${show(x)}`);
      return null;
    }
    if (!Y.exported(name)) { this.err(x.sel.p, `name ${name} not exported by package ${q.pkg.name}`); return null; }
    return o;
  }

  // ---- function bodies

  /**
   * Check a function's body. With `targs`, check it for those type arguments:
   * then T is simply int, or whatever it was asked to be.
   */
  funcBody(o, targs = null) {
    const d = o.decl;
    if (!d.body) return null;
    if (!o.isMethod) this.resolve(o);
    if (!o.type || o.dup) return null;
    return this.inside({ pkg: o.pkg, scope: new Scope(o.file.scope), file: o.file, deps: o.bodyDeps = new Set() }, () => {
      if (targs) this.quiet++;
      try {
        if (o.isMethod && o.recvParams) o.recvParams.forEach((n, i) => { if (n.v !== '_') this.declare({ k: 'type', name: n.v, p: n.p, type: targs ? targs[i] : o.tparams[i], done: true, used: true }); });
        else if (d.tparams) d.tparams.forEach((q, i) => this.declare({ k: 'type', name: q.name.v, p: q.name.p, type: targs ? targs[i] : o.tparams[i], done: true, used: true }));
        const sig = targs || o.tparams ? this.signature(d.type) : o.type;
        const fn = { sig, decl: d, o, up: null, params: [], results: [], recv: null, vars: [], root: null };
        fn.root = fn;
        this.fn = fn;
        if (d.recv) {
          const rt = this.typ(d.recv.type);
          const name = d.recv.name ? d.recv.name.v : '_';
          fn.recv = this.declare(this.local1(name, d.recv.name ? d.recv.name.p : d.recv.p, rt, { used: true, param: true }));
        }
        this.body(fn, d.type, d.body);
        d.fn = fn;
        return fn;
      } finally { if (targs) this.quiet--; }
    });
  }

  /** Parameters, statements, and the complaints at the end. */
  body(fn, ft, block) {
    ft.params.forEach((q, i) => fn.params.push(this.declare(this.local1(q.name ? q.name.v : '_', q.name ? q.name.p : q.p, fn.sig.params[i], { used: true, param: true }))));
    ft.results.forEach((q, i) => fn.results.push(this.declare(this.local1(q.name ? q.name.v : '', q.name ? q.name.p : q.p, fn.sig.results[i], { used: true, param: true, result: true }))));
    fn.named = !!ft.results.length && !!ft.results[0].name;
    fn.labels = new Map();
    this.stmts(block.list, { brk: false, cont: false, targets: [] });
    this.labelsUsed(fn);
    if (fn.sig.results.length && !this.endsList(block.list)) this.err(block.rb, 'missing return');
    for (const v of fn.vars) if (!v.used) this.err(v.p, `declared and not used: ${v.name}`, true);
  }

  labelsUsed(fn) { for (const l of fn.labels.values()) if (!l.used) this.err(l.p, `label ${l.name} defined and not used`); }

  block(list, ctx) {
    this.scope = new Scope(this.scope);
    this.stmts(list, ctx);
    this.scope = this.scope.up;
  }

  stmts(list, ctx) {
    let n = list.length;
    while (n && list[n - 1].k === 'Empty') n--;
    list.forEach((s, i) => this.stmt(s, { ...ctx, ft: ctx.ft && i === n - 1 ? ctx.ft : null, inCase: ctx.ft }));
  }

  stmt(s, ctx, label = null) {
    const inner = { ...ctx, ft: null, inCase: null };
    switch (s.k) {
      case 'Empty': return;
      case 'DeclS': for (const d of s.decls) this.localDecl(d); return;
      case 'Labeled': {
        const l = { name: s.label.v, p: s.label.p, used: false, s: s.s };
        const was = this.fn.labels.get(l.name);
        if (was) this.err(l.p, `label ${l.name} already defined at ${this.where(was.p)}`); else this.fn.labels.set(l.name, l);
        this.stmt(s.s, { ...ctx, targets: [...ctx.targets, l] }, l);
        return;
      }
      case 'ExprS': {
        const x = s.x;
        this.raw(x);
        if (x.m === 'bad') return;
        if (x.m === 'builtin') { this.err(x.p, `${this.op(x)} must be called`); return; }
        if (x.m === 'type') { this.err(x.p, `${this.op(x)} is not an expression`); return; }
        const u = unparen(x);
        if ((u.k === 'Call' && !u.unused && u.ck !== 'conv') || (u.k === 'Unary' && u.op === '<-')) return;
        this.err(x.p, `${this.op(x)} is not used`);
        return;
      }
      case 'Send': {
        this.expr(s.ch); this.expr(s.v);
        if (s.ch.m === 'bad' || s.v.m === 'bad') return;
        const u = Y.core(s.ch.t);
        if (!u || u.k !== 'chan') { this.err(s.p, `invalid operation: cannot send to non-channel ${this.op(s.ch)}`); return; }
        if (u.dir === 'recv') { this.err(s.p, `invalid operation: cannot send to receive-only channel ${this.op(s.ch)}`); return; }
        this.assign(s.v, u.elem, 'send');
        return;
      }
      case 'IncDec': {
        this.expr(s.x);
        if (s.x.m === 'bad') return;
        if (!Y.isNum(s.x.t)) { this.err(s.x.p, `invalid operation: ${show(s.x)}${s.op} (non-numeric type ${this.ts(s.x.t)})`); return; }
        this.assignable(s.x);
        return;
      }
      case 'Assign': this.assignS(s); return;
      case 'Define': this.define(s); return;
      case 'Go': case 'Defer': {
        const c = s.call;
        const what = s.k === 'Go' ? 'go' : 'defer';
        this.raw(c);
        if (c.m === 'bad') return;
        if (c.ck === 'conv') { this.err(c.p, `${what} requires function call, not conversion`); return; }
        if (c.ck === 'builtin' && c.unused) { this.err(c.p, `${what} discards result of ${this.op(c)}`); return; }
        this.fn.root.go = this.fn.root.go || s.k === 'Go';
        return;
      }
      case 'Return': this.returnS(s); return;
      case 'Branch': this.branch(s, ctx); return;
      case 'Block': this.block(s.list, inner); return;
      case 'If': {
        this.scope = new Scope(this.scope);
        if (s.init) this.stmt(s.init, inner);
        this.expr(s.cond);
        if (s.cond.m !== 'bad') { if (!Y.isBool(s.cond.t)) this.err(s.cond.p, 'non-boolean condition in if statement'); else this.settle(s.cond); }
        this.block(s.then.list, inner);
        if (s.else) this.stmt(s.else, inner);
        this.scope = this.scope.up;
        return;
      }
      case 'For': {
        this.scope = new Scope(this.scope);
        if (s.init) this.stmt(s.init, inner);
        if (s.cond) {
          this.expr(s.cond);
          if (s.cond.m !== 'bad') { if (!Y.isBool(s.cond.t)) this.err(s.cond.p, 'non-boolean condition in for statement'); else this.settle(s.cond); }
        }
        if (s.post) this.stmt(s.post, inner);
        s.vars = [...this.scope.names.values()];
        for (const v of s.vars) v.loop = s;
        s.lab = label;
        this.block(s.body.list, { ...inner, brk: true, cont: true });
        this.scope = this.scope.up;
        return;
      }
      case 'Range': this.rangeS(s, inner, label); return;
      case 'Switch': this.switchS(s, inner, label); return;
      case 'TypeSwitch': this.typeSwitch(s, inner, label); return;
      case 'Select': this.selectS(s, inner, label); return;
      default: throw new Error('statement ' + s.k);
    }
  }

  localDecl(d) {
    if (d.k === 'Const') {
      this.constArity(d);
      const objs = d.names.map((n, i) => {
        const o = { k: 'const', name: n.v, p: n.p, decl: d, i, done: true };
        this.constObj(o);
        return o;
      });
      for (const o of objs) this.declare(o);
    } else if (d.k === 'Var') {
      if (!this.varArity(d)) return;
      const objs = d.names.map((n) => (n.o = this.local1(n.v, n.p, null)));
      if (d.type) { const t = this.typ(d.type); for (const o of objs) o.type = t; }
      if (d.vals) this.initVars(objs, d.vals, null, d.type ? null : 1);
      for (const o of objs) { if (!o.type) o.type = T.invalid; this.declare(o); }
      d.objs = objs;
    } else {
      const o = { k: 'type', name: d.name.v, p: d.name.p, decl: d, pkg: this.pkg, file: this.file, fn: this.fn, scope: this.scope, local: true };
      this.declare(o);
      this.typeObj(o);
      this.finite(o);
    }
  }

  // ---- assignments

  /** `x := …`, `var x = …` and results: values into new variables (or result slots). */
  initVars(objs, vals, ret) {
    const context = ret ? 'return statement' : 'assignment';
    const l = objs.length; const r = vals.length;
    const call = r === 1 && unparen(vals[0]).k === 'Call';
    if (l === r && !call) {
      vals.forEach((x, i) => {
        this.expr(x, objs[i].type || null, true);
        this.initVar(objs[i], x, !ret && l === 1 && !this.defining ? 'variable declaration' : context);
      });
      return;
    }
    if (r !== 1) {
      let bad = false;
      for (const x of vals) { this.expr(x, null, true); if (x.m === 'bad') bad = true; }
      for (const o of objs) if (!o.type) o.type = T.invalid;
      for (const o of objs) o.used = true;
      if (bad) return;
      if (ret) this.returnCount(ret, objs, vals.map((x) => x)); else this.mismatch(vals, l, r);
      return;
    }
    const x = vals[0];
    const ts = this.multi(x, l === 2 && !ret);
    if (!ts) { for (const o of objs) { if (!o.type) o.type = T.invalid; o.used = true; } return; }
    if (ts.length === l) {
      if (l === 1) { this.initVar(objs[0], x, !ret && !this.defining ? 'variable declaration' : context); return; }
      objs.forEach((o, i) => {
        if (!o.type) o.type = Y.defaultType(ts[i]);
        else this.assignT(x, ts[i], o.type, context, l > 1);
      });
      return;
    }
    for (const o of objs) { if (!o.type) o.type = T.invalid; o.used = true; }
    if (ret) this.returnCount(ret, objs, ts.map((t) => ({ t, m: 'value', p: x.p })));
    else this.mismatch(vals, l, ts.length);
  }

  initVar(o, x, context) {
    if (x.m === 'bad' || o.type === T.invalid) { if (!o.type) o.type = T.invalid; o.used = true; return; }
    if (!o.type) {
      let t = x.t;
      if (Y.isUntyped(t)) {
        if (t === T.uNil) { this.err(x.p, `use of untyped nil in ${context}`); o.type = T.invalid; o.used = true; return; }
        t = Y.defaultType(t);
      }
      o.type = t;
    }
    this.assign(x, o.type, context);
  }

  mismatch(vals, l, r) {
    const m = (n, u) => `${n} ${u}${n === 1 ? '' : 's'}`;
    const c = vals.length === 1 && unparen(vals[0]);
    if (c && c.k === 'Call') this.err(vals[0].p, `assignment mismatch: ${m(l, 'variable')} but ${show(c.f)} returns ${m(r, 'value')}`);
    else this.err(vals[0].p, `assignment mismatch: ${m(l, 'variable')} but ${m(r, 'value')}`);
  }

  summary(list, variadic = false, dots = false) {
    return `(${list.map((t, i) => {
      if (t === T.invalid) return 'unknown type';
      if (Y.isUntyped(t)) return t.num ? 'number' : this.ts(t).replace('untyped ', '');
      let s = this.ts(t);
      if (i === list.length - 1 && variadic) s = '...' + this.ts(t.elem);
      if (i === list.length - 1 && dots) s += '...';
      return s;
    }).join(', ')})`;
  }

  returnCount(at, objs, vals) {
    const l = objs.length; const r = vals.length;
    const p = r > l ? vals[l].p : r ? vals[r - 1].p : at.p;
    this.err(p, `${r > l ? 'too many' : 'not enough'} return values\n\thave ${this.summary(vals.map((v) => v.t))}\n\twant ${this.summary(objs.map((o) => o.type))}`);
  }

  returnS(s) {
    const fn = this.fn;
    const res = fn.results;
    s.fn = fn;
    if (!s.list.length) {
      if (res.length && fn.named) {
        for (const o of res) {
          const alt = this.scope.find(o.name);
          if (o.name !== '_' && alt && alt !== o) this.err(s.p, `result parameter ${o.name} not in scope at return\n\t${this.where(alt.p)}: inner declaration of var ${o.name} ${alt.type ? this.ts(alt.type) : ''}`);
        }
      } else if (res.length) this.returnCount(s, res, []);
      return;
    }
    if (!res.length) {
      for (const x of s.list) this.raw(x);
      if (s.list.some((x) => x.m === 'bad')) return;
      if (s.list.length === 1 && s.list[0].m === 'novalue') this.err(s.list[0].p, `too many return values\n\thave (${show(s.list[0])} (no value))\n\twant ()`);
      else this.err(s.list[0].p, `too many return values\n\thave ${this.summary(s.list.flatMap((x) => (x.t.k === 'tuple' ? x.t.list : [x.t])))}\n\twant ()`);
      return;
    }
    this.initVars(res, s.list, s);
  }

  /** The left side of an assignment. Gives its type, or null for `_`. */
  target(x) {
    const u = unparen(x);
    if (u.k === 'Name' && u.v === '_') { u.m = x.m = 'blank'; u.t = x.t = null; return null; }
    let o = null; let was = false;
    if (u.k === 'Name') { o = this.scope.find(u.v); if (o && o.k === 'var') was = o.used; else o = null; }
    this.expr(x);
    if (o && !o.global) o.used = was; // writing to a variable is not using it
    if (x.m === 'bad') return T.invalid;
    return this.assignable(x) ? x.t : T.invalid;
  }

  assignable(x) {
    if (x.m === 'var' || x.m === 'mapidx') return true;
    const u = unparen(x);
    if (u.k === 'Sel' && u.x.m === 'mapidx') { this.err(x.p, `cannot assign to struct field ${show(x)} in map`); return false; }
    this.err(x.p, `cannot assign to ${this.op(x)} (neither addressable nor a map index expression)`);
    return false;
  }

  assignS(s) {
    const { lhs, rhs } = s;
    if (s.op) {
      const [x] = lhs; const [y] = rhs;
      const bin = { k: 'Binary', op: s.op, p: x.p, opp: s.opp, x, y, implicit: true };
      s.bin = bin;
      this.expr(bin);
      if (bin.m === 'bad') return;
      if (x.k === 'Name' && x.v === '_') { this.err(x.p, 'cannot use _ as value'); return; }
      if (!this.assignable(x)) return;
      const t = x.t;
      this.assign(bin, t, 'assignment operation');
      return;
    }
    const l = lhs.length; const r = rhs.length;
    const call = r === 1 && unparen(rhs[0]).k === 'Call';
    const into = (x, t, i, ts) => {
      if (t === T.invalid) { return; }
      if (ts) { if (t) this.assignT(rhs[0], ts[i], t, 'assignment', true); else if (ts[i] === T.uNil) this.err(rhs[0].p, 'use of untyped nil in assignment'); return; }
      if (!t) { this.initVar({ type: null }, x, 'assignment'); return; }
      this.assign(x, t, 'assignment');
    };
    if (l === r && !call) {
      lhs.forEach((x, i) => {
        const t = this.target(x);
        this.expr(rhs[i], t && t !== T.invalid ? t : null, true);
        if (rhs[i].m !== 'bad') into(rhs[i], t, i);
      });
      return;
    }
    if (r !== 1) {
      const ts = lhs.map((x) => this.target(x));
      let bad = ts.includes(T.invalid);
      for (const x of rhs) { this.expr(x); if (x.m === 'bad') bad = true; }
      if (!bad) this.mismatch(rhs, l, r);
      return;
    }
    const ts = this.multi(rhs[0], l === 2);
    const want = lhs.map((x) => this.target(x));
    if (!ts) { for (const x of lhs) if (x.o) x.o.used = true; return; }
    if (ts.length === l) {
      if (l === 1) into(rhs[0], want[0], 0); else want.forEach((t, i) => into(null, t, i, ts));
      return;
    }
    this.mismatch(rhs, l, ts.length);
  }

  define(s) {
    const seen = new Set();
    let fresh = 0; let bad = false;
    const objs = s.lhs.map((x) => {
      if (x.k !== 'Name') { this.expr(x); this.err(x.p, `non-name ${show(x)} on left side of :=`); bad = true; return { name: '_', type: null, k: 'var' }; }
      if (x.v !== '_' && seen.has(x.v)) { this.err(x.p, `${x.v} repeated on left side of :=`); bad = true; return { name: '_', type: null, k: 'var' }; }
      seen.add(x.v);
      const was = this.scope.names.get(x.v);
      if (was && x.v !== '_') {
        x.o = was; x.isNew = false; x.m = 'var';
        if (was.k !== 'var') { this.err(x.p, `cannot assign to ${x.v}`); bad = true; return { name: '_', type: null, k: 'var' }; }
        x.t = was.type;
        return was;
      }
      if (x.v !== '_') fresh++;
      x.isNew = true;
      x.m = 'var';
      x.o = this.local1(x.v, x.p, null);
      return x.o;
    });
    const wasUsed = objs.map((o) => o.used);
    this.defining = true;
    const top = objs.map((o) => (o.type ? { old: o, type: o.type } : o));
    // while the values are read, `defining` only changes how errors are worded
    this.initVarsDef(top, s.rhs);
    this.defining = false;
    objs.forEach((o, i) => { if (o.type && s.lhs[i].isNew === false) o.used = wasUsed[i]; });
    if (!fresh && !bad) this.err(s.opp, 'no new variables on left side of :=');
    s.lhs.forEach((x) => { if (x.isNew) { x.t = x.o.type; if (x.o.name !== '_') this.declare(x.o); } });
  }

  initVarsDef(objs, vals) {
    const l = objs.length; const r = vals.length;
    const call = r === 1 && unparen(vals[0]).k === 'Call';
    if (l === r && !call) {
      vals.forEach((x, i) => { this.defining = false; this.expr(x, objs[i].type || null, true); this.initVar(objs[i], x, 'assignment'); });
      return;
    }
    if (r !== 1) { this.initVars(objs, vals, null); return; }
    const x = vals[0];
    this.defining = false;
    const ts = this.multi(x, l === 2);
    if (!ts) { for (const o of objs) { if (!o.type) o.type = T.invalid; o.used = true; } return; }
    if (ts.length !== l) { for (const o of objs) { if (!o.type) o.type = T.invalid; o.used = true; } this.mismatch(vals, l, ts.length); return; }
    if (l === 1) { this.initVar(objs[0], x, 'assignment'); return; }
    objs.forEach((o, i) => { if (!o.type) o.type = Y.defaultType(ts[i]); else this.assignT(x, ts[i], o.type, 'assignment', true); });
  }

  // ---- control flow

  branch(s, ctx) {
    if (s.tok === 'goto') { this.err(s.p, 'goto is in real Go, but not in this small Go'); return; }
    if (s.label) {
      const l = this.fn.labels.get(s.label.v);
      if (l) l.used = true;
      const t = ctx.targets.find((x) => x.name === s.label.v);
      if (!l) { this.err(s.label.p, `${s.tok} label not defined: ${s.label.v}`); return; }
      const ok = t && (s.tok === 'break' ? ['For', 'Range', 'Switch', 'TypeSwitch', 'Select'] : ['For', 'Range']).includes(t.s.k);
      if (!ok) { this.err(s.label.p, `invalid ${s.tok} label ${s.label.v}`); return; }
      s.target = t.s;
      return;
    }
    if (s.tok === 'break' && !ctx.brk) this.err(s.p, 'break is not in a loop, switch, or select');
    if (s.tok === 'continue' && !ctx.cont) this.err(s.p, 'continue is not in a loop');
    if (s.tok === 'fallthrough' && ctx.ft !== 'ok') {
      this.err(s.p, ctx.ft === 'last' ? 'cannot fallthrough final case in switch' : ctx.ft === 'type' || ctx.inCase === 'type' ? 'cannot fallthrough in type switch' : 'fallthrough statement out of place');
    }
  }

  switchS(s, ctx, label) {
    this.scope = new Scope(this.scope);
    s.lab = label;
    if (s.init) this.stmt(s.init, ctx);
    let bad = false;
    if (s.tag) {
      this.expr(s.tag);
      if (s.tag.m === 'bad') bad = true;
      else if (s.tag.t === T.uNil) { this.err(s.tag.p, 'use of untyped nil in switch expression'); bad = true; } else {
        this.assign(s.tag, Y.defaultType(s.tag.t), 'switch expression');
        if (s.tag.m !== 'bad' && !Y.comparable(s.tag.t) && !Y.hasNil(s.tag.t)) { this.err(s.tag.p, `cannot switch on ${this.op(s.tag)}`); bad = true; }
      }
    }
    this.oneDefault(s.cases);
    const seen = new Map();
    s.cases.forEach((c, i) => {
      for (const x of c.list || []) {
        this.expr(x);
        if (x.m === 'bad' || bad) continue;
        const tag = s.tag || { k: 'Name', v: 'true', p: x.p, m: 'const', t: T.bool, c: true };
        x.cmp = this.caseCompare(x, tag);
        if (x.m === 'const' && x.c !== null && x.cmp) {
          const key = `${typeof x.c === 'object' ? `${x.c.n}/${x.c.d}` : typeof x.c + String(x.c)}:${x.t.id}`;
          if (seen.has(key)) this.err(x.p, `duplicate case ${show(x)} in expression switch\n\t${this.where(seen.get(key))}: previous case`);
          else if (s.tag) seen.set(key, x.p);
        }
      }
      this.block(c.body, { ...ctx, brk: true, ft: i === s.cases.length - 1 ? 'last' : 'ok' });
    });
    this.scope = this.scope.up;
  }

  oneDefault(cases, comm = false) {
    const ds = cases.filter((c) => (comm ? !c.comm : !c.list));
    for (const d of ds.slice(1)) this.err(d.p, `multiple defaults (first at ${this.where(ds[0].p)})`);
  }

  typeSwitch(s, ctx, label) {
    this.scope = new Scope(this.scope);
    s.lab = label;
    if (s.init) this.stmt(s.init, ctx);
    this.expr(s.x);
    let ok = s.x.m !== 'bad';
    if (ok && s.x.t.k === 'tparam') { this.err(s.x.p, `cannot use type switch on type parameter value ${this.op(s.x)}`); ok = false; }
    if (ok && !Y.isIface(s.x.t)) { this.err(s.x.p, `${this.op(s.x)} is not an interface`); ok = false; }
    if (s.bind && s.bind.v === '_') this.err(s.bind.p, 'no new variable on left side of :=');
    this.oneDefault(s.cases);
    const seen = new Map();
    const objs = [];
    s.cases.forEach((c) => {
      let one = null;
      for (const x of c.list || []) {
        let t;
        if (unparen(x).k === 'Name' && unparen(x).v === 'nil' && this.scope.find('nil').k === 'nil') { t = T.uNil; x.t = t; x.m = 'nil'; } else {
          t = this.typ(x);
          if (t === T.invalid) { one = t; continue; }
          if (ok && !Y.isIface(t)) {
            const r = this.missing(t, s.x.t);
            if (r) this.err(x.p, `impossible type switch case: ${show(x)}\n\t${this.op(s.x)} cannot have dynamic type ${this.ts(t)} ${r}`);
          }
        }
        if (seen.has(t)) { if (!this.quiet) this.err(x.p, `duplicate case ${show(x)} in type switch\n\t${this.where(seen.get(t))}: previous case`); } else seen.set(t, x.p);
        one = t;
      }
      this.scope = new Scope(this.scope);
      if (s.bind && s.bind.v !== '_') {
        const t = c.list && c.list.length === 1 && one !== T.uNil ? one || T.invalid : ok ? s.x.t : T.invalid;
        c.o = this.local1(s.bind.v, s.bind.p, t, { used: true });
        c.o.used = false;
        objs.push(c.o);
        this.declare(c.o);
      }
      this.block(c.body, { ...ctx, brk: true, ft: 'type' });
      this.scope = this.scope.up;
    });
    if (s.bind && s.bind.v !== '_' && !objs.some((o) => o.used)) this.err(s.bind.p, `declared and not used: ${s.bind.v}`, true);
    this.scope = this.scope.up;
  }

  selectS(s, ctx, label) {
    s.lab = label;
    this.oneDefault(s.cases, true);
    for (const c of s.cases) {
      this.scope = new Scope(this.scope);
      if (c.comm) {
        const m = c.comm;
        const rx = m.k === 'Send' ? null : m.k === 'ExprS' ? m.x : (m.k === 'Assign' || m.k === 'Define') && !m.op && m.rhs.length === 1 ? m.rhs[0] : undefined;
        const u = rx && unparen(rx);
        if (rx === undefined || (rx && !(u.k === 'Unary' && u.op === '<-'))) { this.err(m.p, 'select case must be send or receive (possibly with assignment)'); this.scope = this.scope.up; continue; }
        this.stmt(m, ctx);
        c.rx = u;
      }
      this.block(c.body, { ...ctx, brk: true });
      this.scope = this.scope.up;
    }
  }

  rangeS(s, ctx, label) {
    this.scope = new Scope(this.scope);
    s.lab = label;
    this.expr(s.x);
    let kt = null; let vt = null;
    const x = s.x;
    if (x.m !== 'bad') {
      const r = this.rangeTypes(x);
      const [a, b, extra] = s.lhs;
      if (r.bad !== undefined) this.err(x.p, `cannot range over ${this.op(x)}${r.bad ? ': ' + r.bad : ''}`);
      else {
        [kt, vt] = r.types;
        if (!kt && a) this.err(a.p, `range over ${this.op(x)} permits no iteration variables`);
        else if (!vt && b) this.err(b.p, `range over ${this.op(x)} permits only one iteration variable`);
        else if (extra) this.err(extra.p, 'range clause permits at most two iteration variables');
        s.kind = r.kind;
      }
      if (r.kind === 'int') {
        if (Y.isUntyped(x.t)) {
          // the variable decides the type; without one it is int
          let t = T.int;
          if (!s.def && s.lhs[0]) { const w = this.target(s.lhs[0]); if (w && w !== T.invalid) t = w; }
          this.assign(x, t, 'range clause');
          kt = t;
        }
      }
    } else { kt = vt = T.invalid; }
    s.kt = kt; s.vt = vt;
    const types = [kt, vt];
    if (s.def) {
      const seen = new Set();
      s.lhs.slice(0, 2).forEach((v, i) => {
        if (v.k !== 'Name') { this.err(v.p, `non-name ${show(v)} on left side of :=`); return; }
        if (v.v !== '_' && seen.has(v.v)) { this.err(v.p, `${v.v} repeated on left side of :=`); return; }
        seen.add(v.v);
        v.o = this.local1(v.v, v.p, types[i] || T.invalid);
        v.o.loop = s;
        if (!types[i] || types[i] === T.invalid) v.o.used = true;
        v.isNew = true; v.m = 'var'; v.t = v.o.type;
      });
      for (const v of s.lhs.slice(0, 2)) if (v.o) this.declare(v.o);
    } else {
      s.lhs.slice(0, 2).forEach((v, i) => {
        const t = this.target(v);
        if (t && t !== T.invalid && types[i] && types[i] !== T.invalid) this.assignT(v, types[i], t, 'range clause', false, 'value');
      });
    }
    s.outer = this.fn;
    this.block(s.body.list, { ...ctx, brk: true, cont: true });
    this.scope = this.scope.up;
  }

  rangeTypes(x) {
    const u = Y.core(x.t);
    if (!u) return { bad: x.t.k === 'tparam' ? 'no core type' : '' };
    switch (u.k) {
      case 'basic':
        if (u.str) return { kind: 'string', types: [T.int, T.int32] };
        if (u.int || (u === T.uFloat && this.wholeNumber(x.c) !== null)) return { kind: 'int', types: [x.t, null] };
        return { bad: '' };
      case 'array': return { kind: 'array', types: [T.int, u.elem] };
      case 'ptr': { const a = under(u.elem); return a.k === 'array' ? { kind: 'array', types: [T.int, a.elem], viaPtr: true } : { bad: '' }; }
      case 'slice': return { kind: 'slice', types: [T.int, u.elem] };
      case 'map': return { kind: 'map', types: [u.key, u.elem] };
      case 'chan': return u.dir === 'send' ? { bad: 'receive from send-only channel' } : { kind: 'chan', types: [u.elem, null] };
      case 'func': {
        const f = 'func must be func(yield func(...) bool): ';
        if (u.params.length !== 1) return { bad: f + 'wrong argument count' };
        if (u.results.length) return { bad: f + 'unexpected results' };
        const y = Y.core(u.params[0]);
        if (!y || y.k !== 'func') return { bad: f + 'argument is not func' };
        if (y.params.length > 2) return { bad: f + 'yield func has too many parameters' };
        if (y.results.length !== 1 || y.results[0] !== T.bool) return { bad: f + 'yield func does not return bool' };
        return { kind: 'func', types: [y.params[0] || null, y.params[1] || null], n: y.params.length };
      }
      default: return { bad: '' };
    }
  }

  // ---- does this statement always leave the function?

  endsList(list) {
    for (let i = list.length - 1; i >= 0; i--) if (list[i].k !== 'Empty') return this.ends(list[i], null);
    return false;
  }

  ends(s) {
    switch (s.k) {
      case 'Labeled': return this.ends(s.s);
      case 'ExprS': { const c = unparen(s.x); return c.k === 'Call' && c.ck === 'builtin' && c.name === 'panic'; }
      case 'Return': return true;
      case 'Branch': return s.tok === 'goto' || s.tok === 'fallthrough';
      case 'Block': return this.endsList(s.list);
      case 'If': return !!s.else && this.endsList(s.then.list) && this.ends(s.else);
      case 'For': return !s.cond && !this.breaks(s.body, s, true);
      case 'Switch': case 'TypeSwitch': return s.cases.some((c) => !c.list) && s.cases.every((c) => this.endsList(c.body) && !this.breaks({ k: 'Block', list: c.body }, s, true));
      case 'Select': return s.cases.every((c) => this.endsList(c.body) && !this.breaks({ k: 'Block', list: c.body }, s, true));
      default: return false;
    }
  }

  /** Is there a break out of `target` in s? */
  breaks(s, target, implicit) {
    if (!s) return false;
    const list = (l, i) => l.some((x) => this.breaks(x, target, i));
    switch (s.k) {
      case 'Labeled': return this.breaks(s.s, target, implicit);
      case 'Branch': return s.tok === 'break' && (s.label ? s.target === target : implicit);
      case 'Block': return list(s.list, implicit);
      case 'If': return this.breaks(s.then, target, implicit) || this.breaks(s.else, target, implicit);
      case 'For': case 'Range': return this.breaks(s.body, target, false);
      case 'Switch': case 'TypeSwitch': case 'Select': return s.cases.some((c) => list(c.body, false));
      default: return false;
    }
  }

  // ---- the order package variables are set up in

  initOrder(pkg) {
    const order = [];
    const state = new Map();
    const visit = (g) => {
      if (state.get(g) === 2) return;
      if (state.get(g) === 1) return;
      state.set(g, 1);
      const seen = new Set();
      const walk = (deps) => {
        for (const o of deps || []) {
          if (seen.has(o)) continue;
          seen.add(o);
          if (o.pkg !== pkg) continue;
          if (o.group) {
            if (o.group === g) { if (!g.cycle && g.decl.vals) { g.cycle = true; this.err(g.objs[0].p, `initialization cycle: ${g.objs[0].name} refers to itself`); } } else visit(o.group);
          } else walk(o.bodyDeps);
        }
      };
      walk(g.deps);
      state.set(g, 2);
      if (g.decl.vals) order.push(g);
    };
    for (const g of pkg.varGroups) visit(g);
    return order;
  }
}

export { IOTA_MSG };
Object.assign(Checker.prototype, expressions);
