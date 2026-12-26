// The parser: tokens in, a syntax tree out. It stops at the first syntax error
// of a file and words it the way the real compiler does.
//
// Every node is a plain object: `k` names its kind, `p` is where it starts.

import { scan, fromBytes } from './scan.js';

export class SyntaxErr extends Error {
  constructor(p, msg) { super(msg); this.p = p; }
}

const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 3, '<=': 3, '>': 3, '>=': 3, '+': 4, '-': 4, '|': 4, '^': 4,
  '*': 5, '/': 5, '%': 5, '<<': 5, '>>': 5, '&': 5, '&^': 5 };
const ASSIGN = new Set(['+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '&^=']);
const UNARY = new Set(['+', '-', '!', '^', '*', '&', '~', '<-']);
const TYPE_KINDS = new Set(['ArrayT', 'StructT', 'FuncT', 'InterT', 'MapT', 'ChanT']);

export const unparen = (x) => { while (x && x.k === 'Paren') x = x.x; return x; };

/** Go source for an expression, as error messages quote it. */
export function show(x) {
  if (!x) return '';
  switch (x.k) {
    case 'Name': return x.v;
    case 'Lit': return x.raw.length > 60 && x.kind === 'string' ? x.raw.slice(0, 57) + '…' : x.raw;
    case 'Paren': return `(${show(x.x)})`;
    case 'Sel': return `${show(x.x)}.${x.sel.v}`;
    case 'Index': return `${show(x.x)}[${x.idx.map(show).join(', ')}]`;
    case 'SliceE': return `${show(x.x)}[${show(x.lo)}:${show(x.hi)}${x.full ? ':' + show(x.max) : ''}]`;
    case 'Assert': return `${show(x.x)}.(${x.type ? show(x.type) : 'type'})`;
    case 'Unary': return `${x.op}${show(x.x)}`;
    case 'Binary': return `${show(x.x)} ${x.op} ${show(x.y)}`;
    case 'Call': return `${show(x.f)}(${x.args.map(show).join(', ')}${x.dots ? '...' : ''})`;
    case 'CompLit': return `${x.type ? show(x.type) : ''}{${x.elts.length ? '…' : ''}}`;
    case 'FuncLit': return `${show(x.type)} {…}`;
    case 'ArrayT': return `[${x.len === 'dots' ? '...' : x.len ? show(x.len) : ''}]${show(x.elem)}`;
    case 'MapT': return `map[${show(x.key)}]${show(x.val)}`;
    case 'ChanT': return `${x.dir === 'recv' ? '<-chan' : x.dir === 'send' ? 'chan<-' : 'chan'} ${show(x.elem)}`;
    case 'FuncT': return `func${showSig(x)}`;
    case 'StructT': return `struct{${x.fields.map((f) => (f.embedded ? '' : f.name.v + ' ') + show(f.type)).join('; ')}}`;
    case 'InterT': return x.elems.length ? 'interface{…}' : 'interface{}';
    default: return '?';
  }
}
function showSig(t) {
  const list = (ps) => ps.map((p) => (p.name ? p.name.v + ' ' : '') + (p.dots ? '...' : '') + show(p.type)).join(', ');
  const r = t.results;
  return `(${list(t.params)})${!r.length ? '' : r.length === 1 && !r[0].name ? ' ' + show(r[0].type) : ` (${list(r)})`}`;
}

class Parser {
  constructor(toks) {
    this.toks = toks;
    this.i = 0;
    this.t = toks[0];
    this.nest = 0; // below zero while reading an if/for/switch header
  }

  next() { this.t = this.toks[++this.i]; }

  is(v) { const t = this.t; return (t.k === 'op' || t.k === 'kw') && t.v === v; }

  got(v) { if (this.is(v)) { this.next(); return true; } return false; }

  gotSemi() { if (this.t.k === 'semi') { this.next(); return true; } return false; }

  fail(msg, p = this.t.p) {
    if (/^(in|at|after) /.test(msg)) msg = `unexpected ${this.tokName()} ${msg}`;
    else if (msg.startsWith('expected ')) msg = `unexpected ${this.tokName()}, ${msg}`;
    throw new SyntaxErr(p, 'syntax error: ' + msg);
  }

  tokName() {
    const t = this.t;
    if (t.k === 'name') return 'name ' + t.v;
    if (t.k === 'lit') return 'literal ' + t.v;
    if (t.k === 'kw') return 'keyword ' + t.v;
    return t.v === ',' ? 'comma' : t.v;
  }

  want(v) {
    if (!this.got(v)) this.fail('expected ' + (v === ',' ? 'comma' : /^[a-z]/.test(v) ? 'keyword ' + v : v));
  }

  wantSemi() { if (!this.gotSemi()) this.fail('expected semicolon or newline'); }

  name() {
    const t = this.t;
    if (t.k !== 'name') this.fail('expected name');
    this.next();
    return { k: 'Name', v: t.v, p: t.p };
  }

  /** list = [ f { sep f } [sep] ] close; gives the place of `close` */
  list(context, sep, close, f) {
    let done = false;
    while (this.t.k !== 'eof' && !this.is(close) && !done) {
      done = f();
      const had = sep === ';' ? this.gotSemi() : this.got(sep);
      if (!had && !this.is(close)) this.fail(`in ${context}; possibly missing ${sep === ';' ? 'semicolon or newline' : 'comma'} or ${close}`);
    }
    const p = this.t.p;
    this.want(close);
    return p;
  }

  // ---- files and declarations

  file() {
    const f = { k: 'File', p: this.t.p, decls: [], imports: [] };
    if (!this.got('package')) this.fail('package statement must be first');
    f.name = this.name();
    this.wantSemi();
    let seen = false;
    while (this.t.k !== 'eof') {
      if (this.t.k === 'semi' && this.t.v === 'semicolon') this.fail('non-declaration statement outside function body');
      if (this.is('import')) {
        if (seen) this.fail('imports must appear before other declarations');
        this.next();
        this.group(f.imports, () => this.importSpec());
      } else if (this.is('const') || this.is('var') || this.is('type')) {
        seen = true;
        this.decl(f.decls);
      } else if (this.is('func')) {
        seen = true;
        this.next();
        f.decls.push(this.funcDecl());
      } else {
        const last = f.decls[f.decls.length - 1];
        if (this.is('{') && last && last.k === 'Func' && !last.body) this.fail('unexpected semicolon or newline before {');
        this.fail('non-declaration statement outside function body');
      }
      if (this.t.k !== 'eof' && !this.gotSemi()) this.fail('after top level declaration');
    }
    return f;
  }

  group(out, f) {
    if (this.got('(')) {
      let i = 0;
      this.list('grouped declaration', ';', ')', () => { const d = f(i++, true); if (d) out.push(d); return false; });
    } else out.push(f(0, false));
  }

  importSpec() {
    const d = { k: 'Import', p: this.t.p, name: null };
    if (this.t.k === 'name') d.name = this.name();
    else if (this.is('.')) { d.name = { k: 'Name', v: '.', p: this.t.p }; this.next(); }
    if (this.t.k !== 'lit') this.fail('missing import path; require quoted string');
    if (this.t.kind !== 'string') this.fail('import path must be a string');
    d.path = fromBytes(this.t.val);
    d.pathp = this.t.p;
    this.next();
    return d;
  }

  decl(out) {
    const what = this.t.v;
    this.next();
    if (what === 'type') { this.group(out, () => this.typeSpec()); return; }
    if (what === 'var') { this.group(out, () => this.varSpec()); return; }
    let prev = null; // an empty const line repeats the one before it
    this.group(out, (iota) => {
      const d = { k: 'Const', p: this.t.p, names: this.nameList(), type: null, vals: null, iota };
      if (this.t.k !== 'semi' && !this.is(')')) {
        d.type = this.typeOrNil();
        if (this.gotAssign()) d.vals = this.exprList();
      }
      if (d.type || d.vals) prev = d;
      else if (prev) { d.type = prev.type; d.vals = prev.vals; d.inherited = true; }
      return d;
    });
  }

  gotAssign() {
    if (this.is(':=')) this.fail('expected =');
    return this.got('=');
  }

  nameList(first) {
    const l = [first || this.name()];
    while (this.got(',')) l.push(this.name());
    return l;
  }

  varSpec() {
    const d = { k: 'Var', p: this.t.p, names: this.nameList(), type: null, vals: null };
    if (this.gotAssign()) d.vals = this.exprList();
    else {
      d.type = this.type();
      if (this.gotAssign()) d.vals = this.exprList();
    }
    return d;
  }

  typeSpec() {
    const d = { k: 'Type', p: this.t.p, name: this.name(), tparams: null, alias: false, type: null };
    if (this.is('[')) {
      const p = this.t.p;
      this.next();
      if (this.got(']')) d.type = { k: 'ArrayT', p, len: null, elem: this.type() };
      else if (this.got('...')) this.fail('invalid use of [...] array (outside a composite literal)', p);
      else {
        // `type T [N]int` or `type T[K comparable, V any] …`: try the second
        const save = this.i;
        let tps = null;
        if (this.t.k === 'name') {
          try { tps = this.params(']', true); } catch (e) {
            if (!(e instanceof SyntaxErr)) throw e;
            const deeper = this.toks[save + 1];
            if (deeper.k === 'name' || (deeper.k === 'op' && deeper.v === ',') || deeper.k === 'kw') throw e;
          }
        }
        if (tps) { d.tparams = tps; d.alias = this.gotAssign(); d.type = this.typeOrNil(); } else {
          this.i = save; this.t = this.toks[save];
          this.nest++;
          const len = this.expr();
          this.nest--;
          this.want(']');
          d.type = { k: 'ArrayT', p, len, elem: this.type() };
        }
      }
    } else {
      d.alias = this.gotAssign();
      d.type = this.typeOrNil();
    }
    if (!d.type) this.fail('in type declaration');
    return d;
  }

  funcDecl() {
    const d = { k: 'Func', p: this.t.p, recv: null, name: null, tparams: null, type: null, body: null };
    let context = '';
    if (this.is('(')) {
      const p = this.t.p;
      this.next();
      context = 'method';
      const r = this.params(')', false);
      if (r.length === 0) throw new SyntaxErr(p, 'method has no receiver');
      if (r.length > 1) throw new SyntaxErr(p, 'method has multiple receivers');
      d.recv = r[0];
    }
    if (this.t.k !== 'name') this.fail(context ? 'expected name' : 'expected name or (');
    d.name = this.name();
    if (this.is('[')) {
      const p = this.t.p;
      this.next();
      if (context) throw new SyntaxErr(p, 'syntax error: method must have no type parameters');
      if (this.is(']')) this.fail('empty type parameter list');
      d.tparams = this.params(']', true);
    }
    d.type = this.sig(d.name.p);
    if (this.is('{')) d.body = this.block('');
    return d;
  }

  // ---- types

  sig(p) {
    this.want('(');
    const params = this.params(')', false, true);
    let results = [];
    if (this.got('(')) results = this.params(')', false);
    else { const p2 = this.t.p; const t = this.typeOrNil(); if (t) results = [{ name: null, type: t, p: p2 }]; }
    return { k: 'FuncT', p, params, results };
  }

  /** Parameters up to `close`; the opening bracket is already read. */
  params(close, isTypes, dotsOk = false) {
    const list = [];
    const nestWas = this.nest;
    this.nest = 1;
    const end = this.list('parameter list', ',', close, () => {
      const par = { p: this.t.p, name: null, type: null, dots: false };
      if (isTypes && this.is('~')) par.type = this.union();
      else {
        if (this.t.k === 'name') {
          const n = this.name();
          if (this.is('[')) {
            const t = this.arrayOrArgs();
            if (t.k === 'Index') { t.x = n; t.p = n.p; par.type = t; } else { par.name = n; par.type = t; }
            if (isTypes && this.is('|')) par.type = this.union(par.type);
          } else if (this.is('.')) {
            par.type = this.qualified(n);
            if (isTypes && this.is('|')) par.type = this.union(par.type);
          } else if (isTypes && this.is('|')) par.type = this.union(n);
          else par.name = n;
        }
        if (!par.type) {
          if (this.is('...')) {
            par.dotp = this.t.p;
            this.next();
            par.dots = true;
            par.type = this.typeOrNil();
            if (!par.type) this.fail('... is missing type');
          } else if (isTypes && this.is('~')) par.type = this.union();
          else {
            par.type = this.typeOrNil();
            if (isTypes && par.type && this.is('|')) par.type = this.union(par.type);
          }
        }
        if (!par.name && !par.type) this.fail('expected ' + close);
      }
      list.push(par);
      return false;
    });
    this.nest = nestWas;
    const named = list.filter((q) => q.name && q.type).length;
    const typed = list.filter((q) => q.type).length;
    if (named === 0 && !isTypes) {
      for (const q of list) if (q.name) { q.type = q.name; q.name = null; }
    } else if (named !== list.length) {
      let type = null;
      let bad = 0;
      let dots = false;
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i];
        if (q.type) { type = q.type; dots = q.dots; if (!q.name) bad = q.type.p; } else if (type) { q.type = type; q.dots = dots; q.shared = true; } else bad = q.name.p;
      }
      if (bad) {
        let msg;
        if (named === typed) { bad = end; msg = isTypes ? 'missing type constraint' : 'missing parameter type'; } else msg = isTypes ? 'missing type parameter name' + (list.length === 1 ? ' or invalid array length' : '') : 'missing parameter name';
        this.fail(msg, bad);
      }
    }
    list.forEach((q, i) => {
      if (!q.dots) return;
      if (!dotsOk) throw new SyntaxErr(q.dotp || q.p, 'invalid use of ...');
      if (i + 1 < list.length) throw new SyntaxErr(q.dotp || q.p, 'can only use ... with final parameter');
    });
    return list;
  }

  union(first) {
    const terms = [];
    const p = first ? first.p : this.t.p;
    const term = () => {
      const tp = this.t.p;
      if (this.got('~')) return { tilde: true, type: this.type(), p: tp };
      const t = this.typeOrNil();
      if (!t) this.fail('expected ~ term or type');
      return { tilde: false, type: t, p: tp };
    };
    terms.push(first ? { tilde: false, type: first, p } : term());
    while (this.got('|')) terms.push(term());
    return { k: 'Union', p, terms };
  }

  arrayOrArgs() {
    const p = this.t.p;
    this.want('[');
    if (this.got(']')) return { k: 'ArrayT', p, len: null, elem: this.type() };
    if (this.got('...')) { this.want(']'); return { k: 'ArrayT', p, len: 'dots', elem: this.type() }; }
    const { list, comma } = this.typeList();
    this.want(']');
    if (!comma) {
      const elem = this.typeOrNil();
      if (elem) return { k: 'ArrayT', p, len: list[0], elem };
    }
    return { k: 'Index', p, x: null, idx: list };
  }

  typeList() {
    this.nest++;
    const list = [this.expr()];
    let comma = false;
    while (this.got(',')) {
      comma = true;
      if (this.is(']')) break;
      list.push(this.expr());
    }
    this.nest--;
    return { list, comma };
  }

  qualified(n) {
    let x = n;
    if (this.got('.')) x = { k: 'Sel', p: n.p, x: n, sel: this.name() };
    if (this.is('[')) {
      this.next();
      if (this.is(']')) this.fail('expected type argument list');
      const { list } = this.typeList();
      this.want(']');
      x = { k: 'Index', p: n.p, x, idx: list };
    }
    return x;
  }

  type() {
    const t = this.typeOrNil();
    if (!t) this.fail('expected type');
    return t;
  }

  typeOrNil() {
    const t = this.t;
    const p = t.p;
    if (t.k === 'name') return this.qualified(this.name());
    if (t.k === 'op') {
      if (t.v === '*') { this.next(); return { k: 'Unary', op: '*', p, x: this.type() }; }
      if (t.v === '(') { this.next(); const x = this.type(); this.want(')'); return { k: 'Paren', p, x }; }
      if (t.v === '[') {
        this.next();
        if (this.got(']')) return { k: 'ArrayT', p, len: null, elem: this.type() };
        if (this.got('...')) { this.want(']'); return { k: 'ArrayT', p, len: 'dots', elem: this.type() }; }
        this.nest++;
        const len = this.expr();
        this.nest--;
        if (this.is(',')) this.fail('unexpected comma; expected ]');
        this.want(']');
        return { k: 'ArrayT', p, len, elem: this.type() };
      }
      if (t.v === '<-') { this.next(); this.want('chan'); return { k: 'ChanT', p, dir: 'recv', elem: this.chanElem() }; }
      return null;
    }
    if (t.k !== 'kw') return null;
    if (t.v === 'func') { this.next(); return this.sig(p); }
    if (t.v === 'map') {
      this.next();
      this.want('[');
      const key = this.type();
      this.want(']');
      return { k: 'MapT', p, key, val: this.type() };
    }
    if (t.v === 'chan') {
      this.next();
      const dir = this.got('<-') ? 'send' : 'both';
      return { k: 'ChanT', p, dir, elem: this.chanElem() };
    }
    if (t.v === 'struct') return this.structType();
    if (t.v === 'interface') return this.interType();
    return null;
  }

  chanElem() {
    const t = this.typeOrNil();
    if (!t) this.fail('missing channel element type');
    return t;
  }

  structType() {
    const n = { k: 'StructT', p: this.t.p, fields: [] };
    this.next();
    this.want('{');
    this.list('struct type', ';', '}', () => {
      const p = this.t.p;
      const start = n.fields.length;
      if (this.is('*')) {
        this.next();
        const t = this.qualified(this.name());
        n.fields.push({ p, embedded: true, name: null, type: { k: 'Unary', op: '*', p, x: t } });
      } else if (this.is('(')) this.fail('cannot parenthesize embedded type');
      else if (this.t.k === 'name') {
        const first = this.name();
        if (this.is('.') || this.t.k === 'lit' || this.t.k === 'semi' || this.is('}')) {
          n.fields.push({ p, embedded: true, name: null, type: this.qualified(first) });
        } else if (this.is('[')) {
          const t = this.arrayOrArgs();
          if (t.k === 'Index') { t.x = first; t.p = first.p; n.fields.push({ p, embedded: true, name: null, type: t }); } else n.fields.push({ p, embedded: false, name: first, type: t });
        } else {
          const names = this.nameList(first);
          const type = this.type();
          for (const nm of names) n.fields.push({ p: nm.p, embedded: false, name: nm, type });
        }
      } else this.fail('expected field name or embedded type');
      if (this.t.k === 'lit' && this.t.kind === 'string') {
        for (let i = start; i < n.fields.length; i++) n.fields[i].tag = this.t.val;
        this.next();
      }
      return false;
    });
    return n;
  }

  interType() {
    const n = { k: 'InterT', p: this.t.p, elems: [] };
    this.next();
    this.want('{');
    this.list('interface type', ';', '}', () => {
      const p = this.t.p;
      if (this.t.k === 'name') {
        const nm = this.name();
        if (this.is('(')) { n.elems.push({ p, name: nm, type: this.sig(nm.p) }); return false; }
        n.elems.push({ p, name: null, type: this.union(this.qualified(nm)) });
      } else n.elems.push({ p, name: null, type: this.union() });
      return false;
    });
    return n;
  }

  // ---- expressions

  exprList() {
    const l = [this.expr()];
    while (this.got(',')) l.push(this.expr());
    return l;
  }

  expr(prec = 0) {
    let x = this.unary();
    for (;;) {
      const t = this.t;
      const pr = t.k === 'op' ? PREC[t.v] || 0 : 0;
      if (pr <= prec) return x;
      this.next();
      const y = this.expr(pr);
      x = { k: 'Binary', op: t.v, p: x.p, opp: t.p, x, y };
    }
  }

  unary() {
    const t = this.t;
    if (t.k === 'op' && UNARY.has(t.v)) {
      if (t.v === '<-') {
        this.next();
        if (this.is('chan')) {
          this.next();
          return { k: 'ChanT', p: t.p, dir: 'recv', elem: this.chanElem() };
        }
        return { k: 'Unary', op: '<-', p: t.p, x: this.unary() };
      }
      this.next();
      return { k: 'Unary', op: t.v, p: t.p, x: this.unary() };
    }
    return this.primary();
  }

  operand() {
    const t = this.t;
    if (t.k === 'name') return this.name();
    if (t.k === 'lit') {
      this.next();
      return { k: 'Lit', kind: t.kind, v: t.val, raw: t.v, p: t.p };
    }
    if (this.is('(')) {
      this.next();
      this.nest++;
      const x = this.exprOrType();
      this.nest--;
      this.want(')');
      return { k: 'Paren', p: t.p, x };
    }
    if (this.is('func')) {
      this.next();
      const type = this.sig(t.p);
      if (this.is('{')) {
        this.nest++;
        const body = this.block('');
        this.nest--;
        return { k: 'FuncLit', p: t.p, type, body };
      }
      return type;
    }
    if (this.is('[') || this.is('chan') || this.is('map') || this.is('struct') || this.is('interface')) return this.type();
    return this.fail('expected expression');
  }

  exprOrType() { return this.expr(); }

  primary() {
    let x = this.operand();
    for (;;) {
      if (this.is('.')) {
        this.next();
        if (this.t.k === 'name') x = { k: 'Sel', p: x.p, x, sel: this.name() };
        else if (this.is('(')) {
          this.next();
          if (this.got('type')) x = { k: 'Assert', p: x.p, x, type: null };
          else x = { k: 'Assert', p: x.p, x, type: this.type() };
          this.want(')');
        } else this.fail('expected name or (');
      } else if (this.is('[')) {
        this.next();
        let lo = null;
        if (!this.is(':')) {
          if (this.is(']')) this.fail('expected operand');
          const { list, comma } = this.typeList();
          if (comma || this.is(']')) {
            this.want(']');
            x = { k: 'Index', p: x.p, x, idx: list };
            continue;
          }
          lo = list[0];
        }
        if (!this.got(':')) this.fail('expected comma, : or ]');
        this.nest++;
        const n = { k: 'SliceE', p: x.p, x, lo, hi: null, max: null, full: false };
        if (!this.is(':') && !this.is(']')) n.hi = this.expr();
        if (this.is(':')) {
          n.full = true;
          if (!n.hi) this.fail('middle index required in 3-index slice');
          this.next();
          if (this.is(']')) this.fail('final index required in 3-index slice');
          n.max = this.expr();
        }
        this.nest--;
        this.want(']');
        x = n;
      } else if (this.is('(')) {
        this.next();
        const n = { k: 'Call', p: x.p, f: x, args: [], dots: false };
        this.nest++;
        n.rp = this.list('argument list', ',', ')', () => {
          n.args.push(this.exprOrType());
          n.dots = this.got('...');
          return n.dots;
        });
        this.nest--;
        x = n;
      } else if (this.is('{')) {
        const t = unparen(x);
        const ok = t.k === 'Name' || t.k === 'Sel' ? this.nest >= 0
          : t.k === 'Index' ? this.nest >= 0 && !isValue(t)
            : TYPE_KINDS.has(t.k) && t.k !== 'FuncT' && t.k !== 'InterT' && t.k !== 'ChanT';
        if (!ok) return x;
        if (t !== x) this.fail('cannot parenthesize type in composite literal');
        x = this.compLit(x);
      } else return x;
    }
  }

  compLit(type) {
    const n = { k: 'CompLit', p: type ? type.p : this.t.p, type, elts: [], lb: this.t.p };
    this.nest++;
    this.want('{');
    const bare = () => (this.is('{') ? this.compLit(null) : this.expr());
    n.rb = this.list('composite literal', ',', '}', () => {
      let val = bare();
      let key = null;
      if (this.got(':')) { key = val; val = bare(); }
      n.elts.push({ key, val, p: key ? key.p : val.p });
      return false;
    });
    this.nest--;
    return n;
  }

  // ---- statements

  block(context) {
    const n = { k: 'Block', p: this.t.p, list: [] };
    if (!this.got('{')) this.fail('expected { after ' + context);
    const was = this.nest;
    this.nest = 0;
    n.list = this.stmtList();
    this.nest = was;
    n.rb = this.t.p;
    this.want('}');
    return n;
  }

  stmtList() {
    const l = [];
    while (this.t.k !== 'eof' && !this.is('}') && !this.is('case') && !this.is('default')) {
      const s = this.stmt();
      if (!s) break;
      l.push(s);
      if (!this.gotSemi() && !this.is('}')) this.fail('at end of statement');
    }
    return l;
  }

  stmt() {
    const t = this.t;
    const p = t.p;
    if (t.k === 'name') {
      const lhs = this.exprList();
      if (lhs.length === 1 && lhs[0].k === 'Name' && this.is(':')) {
        this.next();
        const n = { k: 'Labeled', p, label: lhs[0], s: null };
        if (this.is('}')) { n.s = { k: 'Empty', p }; return n; }
        n.s = this.stmt();
        if (!n.s) this.fail('missing statement after label', p);
        return n;
      }
      return this.simple(lhs);
    }
    if (t.k === 'semi') return { k: 'Empty', p };
    if (t.k === 'lit') return this.simple(null);
    if (t.k === 'op') {
      if (t.v === '{') return this.block('');
      if (['+', '-', '*', '&', '^', '!', '(', '[', '<-'].includes(t.v)) return this.simple(null);
      return null;
    }
    switch (t.v) {
      case 'var': case 'const': case 'type': {
        const n = { k: 'DeclS', p, decls: [] };
        this.decl(n.decls);
        return n;
      }
      case 'func': case 'struct': case 'map': case 'chan': case 'interface': return this.simple(null);
      case 'for': return this.forStmt();
      case 'if': return this.ifStmt();
      case 'switch': return this.switchStmt();
      case 'select': return this.selectStmt();
      case 'fallthrough': this.next(); return { k: 'Branch', tok: 'fallthrough', p, label: null };
      case 'break': case 'continue': {
        this.next();
        return { k: 'Branch', tok: t.v, p, label: this.t.k === 'name' ? this.name() : null };
      }
      case 'goto': this.next(); return { k: 'Branch', tok: 'goto', p, label: this.name() };
      case 'go': case 'defer': {
        this.next();
        const x = this.expr();
        const c = unparen(x);
        if (c.k !== 'Call') throw new SyntaxErr(x.p, `syntax error: expression in ${t.v} must be function call`);
        if (c !== x) throw new SyntaxErr(x.p, `syntax error: expression in ${t.v} must not be parenthesized`);
        return { k: t.v === 'go' ? 'Go' : 'Defer', p, call: c };
      }
      case 'return': {
        this.next();
        return { k: 'Return', p, list: this.t.k !== 'semi' && !this.is('}') ? this.exprList() : [] };
      }
      default: return null;
    }
  }

  simple(lhs, keyword = '') {
    if (!lhs && keyword === 'for' && this.is('range')) return this.rangeClause([], false, this.t.p);
    if (!lhs) lhs = this.exprList();
    const t = this.t;
    const p = lhs[0].p;
    if (lhs.length === 1) {
      if (t.k === 'op' && ASSIGN.has(t.v)) { this.next(); return { k: 'Assign', op: t.v.slice(0, -1), p, opp: t.p, lhs, rhs: [this.expr()] }; }
      if (this.is('++') || this.is('--')) { this.next(); return { k: 'IncDec', p, x: lhs[0], op: t.v }; }
      if (this.is('<-')) { this.next(); return { k: 'Send', p, opp: t.p, ch: lhs[0], v: this.expr() }; }
      if (!this.is('=') && !this.is(':=')) return { k: 'ExprS', p, x: lhs[0] };
    }
    if (this.is('=') || this.is(':=')) {
      this.next();
      const def = t.v === ':=';
      if (keyword === 'for' && this.is('range')) return this.rangeClause(lhs, def, p);
      const rhs = this.exprList();
      if (def && keyword === 'switch' && rhs.length === 1 && rhs[0].k === 'Assert' && !rhs[0].type) {
        if (lhs.length !== 1 || lhs[0].k !== 'Name') this.fail('invalid variable name in type switch', p);
        return { k: 'ExprS', p, x: { ...rhs[0], bind: lhs[0] } };
      }
      return { k: def ? 'Define' : 'Assign', op: '', p, opp: t.p, lhs, rhs };
    }
    return this.fail('expected := or = or comma');
  }

  rangeClause(lhs, def, p) {
    this.next();
    return { k: 'RangeC', p, lhs, def, x: this.expr() };
  }

  header(keyword) {
    const p = this.t.p;
    this.want(keyword);
    const h = { init: null, cond: null, post: null };
    if (this.is('{')) {
      if (keyword === 'if') this.fail('missing condition in if statement');
      return h;
    }
    const was = this.nest;
    this.nest = -1;
    if (this.t.k !== 'semi') {
      if (this.is('var')) this.fail(`var declaration not allowed in ${keyword} initializer`);
      h.init = this.simple(null, keyword);
      if (h.init.k === 'RangeC') { this.nest = was; return h; }
    }
    let cond = null;
    let semi = null;
    if (!this.is('{')) {
      if (this.t.k === 'semi') { semi = this.t; this.next(); } else this.want('{');
      if (keyword === 'for') {
        if (this.t.k !== 'semi') {
          if (this.is('{')) this.fail('expected for loop condition');
          cond = this.simple(null);
        }
        if (this.t.k !== 'semi') this.fail('expected { after for clause');
        this.next();
        if (!this.is('{')) {
          h.post = this.simple(null);
          if (h.post.k === 'Define') this.fail('cannot declare in post statement of for loop', h.post.p);
        }
      } else if (!this.is('{')) cond = this.simple(null, keyword);
    } else { cond = h.init; h.init = null; }
    if (!cond) {
      if (keyword === 'if') {
        if (semi && semi.v !== 'semicolon') this.fail(`unexpected ${semi.v}, expected { after if clause`, semi.p);
        this.fail('missing condition in if statement', semi ? semi.p : p);
      }
    } else if (cond.k === 'ExprS') h.cond = cond.x;
    else {
      const em = (x) => (x.k === 'Binary' ? `(${show(x)})` : show(x));
      const text = cond.k === 'Assign' && !cond.op ? `assignment ${cond.lhs.map(em).join(', ')} = ${cond.rhs.map(em).join(', ')}`
        : cond.k === 'Define' ? `${cond.lhs.map(show).join(', ')} := ${cond.rhs.map(show).join(', ')}`
          : cond.k === 'IncDec' ? show(cond.x) + cond.op : cond.k === 'Send' ? `${show(cond.ch)} <- ${show(cond.v)}` : `${show(cond.lhs[0])} ${cond.op}= ${show(cond.rhs[0])}`;
      this.fail(`cannot use ${text} as value`, cond.p);
    }
    this.nest = was;
    return h;
  }

  ifStmt() {
    const n = { k: 'If', p: this.t.p };
    const h = this.header('if');
    n.init = h.init; n.cond = h.cond;
    n.then = this.block('if clause');
    n.else = null;
    if (this.got('else')) {
      if (this.is('if')) n.else = this.ifStmt();
      else if (this.is('{')) n.else = this.block('');
      else this.fail('else must be followed by if or statement block');
    }
    return n;
  }

  forStmt() {
    const p = this.t.p;
    const h = this.header('for');
    const body = this.block('for clause');
    if (h.init && h.init.k === 'RangeC') return { k: 'Range', p, lhs: h.init.lhs, def: h.init.def, x: h.init.x, body };
    return { k: 'For', p, init: h.init, cond: h.cond, post: h.post, body };
  }

  switchStmt() {
    const p = this.t.p;
    const h = this.header('switch');
    const g = h.cond && h.cond.k === 'Assert' && !h.cond.type ? h.cond : null;
    const n = g ? { k: 'TypeSwitch', p, init: h.init, bind: g.bind || null, x: g.x, cases: [] }
      : { k: 'Switch', p, init: h.init, tag: h.cond, cases: [] };
    if (!this.got('{')) this.fail('missing { after switch clause');
    while (this.t.k !== 'eof' && !this.is('}')) {
      const c = { p: this.t.p, list: null, body: [] };
      if (this.got('case')) c.list = this.exprList();
      else if (!this.got('default')) this.fail('expected case or default or }');
      this.want(':');
      c.body = this.stmtList();
      n.cases.push(c);
    }
    n.rb = this.t.p;
    this.want('}');
    return n;
  }

  selectStmt() {
    const n = { k: 'Select', p: this.t.p, cases: [] };
    this.next();
    if (!this.got('{')) this.fail('missing { after select clause');
    while (this.t.k !== 'eof' && !this.is('}')) {
      const c = { p: this.t.p, comm: null, body: [] };
      if (this.got('case')) c.comm = this.simple(null);
      else if (!this.got('default')) this.fail('expected case or default or }');
      this.want(':');
      c.body = this.stmtList();
      n.cases.push(c);
    }
    n.rb = this.t.p;
    this.want('}');
    return n;
  }
}

/** Parse one file. Returns { file, errs } with errs as [[pos, message]]. */
export function parse(src, fileNo = 0) {
  const { toks, errs } = scan(src, fileNo);
  if (errs.length) return { file: null, errs: errs.slice(0, 1) };
  try { return { file: new Parser(toks).file(), errs: [] }; } catch (e) {
    if (e instanceof SyntaxErr) return { file: null, errs: [[e.p, e.message]] };
    throw e;
  }
}

function isValue(x) {
  switch (x.k) {
    case 'Lit': case 'CompLit': case 'FuncLit': case 'SliceE': case 'Assert': case 'Call': return true;
    case 'Unary': return x.op !== '*';
    case 'Binary': return true;
    case 'Paren': return isValue(x.x);
    case 'Index': return isValue(x.x) || x.idx.some(isValue);
    default: return false;
  }
}
