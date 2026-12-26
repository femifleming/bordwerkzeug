// A small reader for the part of the SuperCollider language the lessons use. Own code, written from the documented syntax.
// parse(src) -> { t: 'fn', params: [], vars: [], body: [...] }     parseClasses(src) -> [{ name, sup, ext, vars, cvars, methods }]
export class ScError extends Error { constructor(m, line, hint) { super(m); this.line = line; this.hint = hint; } }
const fail = (m, l, hint) => { throw new ScError(m, l, hint); };
const OPCH = '!@%&*-+=|<>?/';

export function lex(src) {
  const T = []; let i = 0, l = 1;
  const push = (k, v, from = i) => T.push({ k, v, l, i: from, sp: from > 0 && /\s/.test(src[from - 1]) });
  while (i < src.length) {
    const c = src[i], at = i, line = l;
    if (c === '\n') { l++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      let d = 1; i += 2;
      while (i < src.length && d) { if (src.startsWith('/*', i)) { d++; i += 2; } else if (src.startsWith('*/', i)) { d--; i += 2; } else { if (src[i] === '\n') l++; i++; } }
      if (d) fail('this comment never closes: */ is missing', line);
      continue;
    }
    if (c === '"' || c === "'") {
      let s = ''; i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { const e = src[++i]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; i++; } else { if (src[i] === '\n') l++; s += src[i++]; }
      }
      if (i >= src.length) fail(`Open ended ${c === '"' ? 'string' : 'symbol'}: the closing ${c} is missing`, line);
      i++; T.push({ k: c === '"' ? 'str' : 'sym', v: s, l: line, i: at }); continue;
    }
    if (c === '\\') { const m = /^\\([A-Za-z_]\w*|\d+)?/.exec(src.slice(i, i + 80)); i += m[0].length; push('sym', m[1] || '', at); continue; }
    if (c === '$') { let ch = src[i + 1]; i += 2; if (ch === '\\') { ch = { n: '\n', t: '\t' }[src[i]] || src[i]; i++; } push('char', ch, at); continue; }
    if (/\d/.test(c)) {
      let m = /^(\d+)r([0-9A-Za-z]+)/.exec(src.slice(i, i + 40));
      if (m) { i += m[0].length; push('int', parseInt(m[2], +m[1]), at); continue; }
      m = /^0x([0-9a-fA-F]+)/.exec(src.slice(i, i + 40));
      if (m) { i += m[0].length; push('int', parseInt(m[1], 16), at); continue; }
      m = /^\d[\d_]*(\.\d[\d_]*)?([eE][-+]?\d+)?/.exec(src.slice(i, i + 60));
      i += m[0].length; let v = +m[0].replace(/_/g, ''), fl = !!(m[1] || m[2]);
      if (/^pi\b/.test(src.slice(i, i + 3))) { i += 2; v *= Math.PI; fl = true; }
      push(fl ? 'float' : 'int', v, at); continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 200)); i += m[0].length;
      if (src[i] === ':' && src[i + 1] !== ':') { i++; push('key', m[0], at); continue; }
      push(m[0] === '_' ? '_' : /[A-Z]/.test(c) ? 'class' : 'name', m[0], at); continue;
    }
    if (src.startsWith('...', i)) { i += 3; push('...', '...', at); continue; }
    if (src.startsWith('..', i)) { i += 2; push('..', '..', at); continue; }
    if (OPCH.includes(c)) { let s = ''; while (OPCH.includes(src[i]) && i < src.length && !(s && src[i] === '/' && '/*'.includes(src[i + 1]))) s += src[i++]; push('op', s, at); continue; }
    if ('(){}[],;.:~^#`'.includes(c)) { i++; push(c, c, at); continue; }
    fail(`the character ${c} means nothing here`, l);
  }
  T.push({ k: 'eof', v: 'the end of the code', l, i });
  return T;
}

export function parse(src) { const p = new P(src); const f = p.funBody('eof', p.t); return f; }
export function parseClasses(src) { return new P(src).classes(); }

class P {
  constructor(src) { this.T = lex(src); this.p = 0; }
  get t() { return this.T[this.p]; }
  at(k, v) { const t = this.t; return t.k === k && (v === undefined || t.v === v); }
  peek(n = 1) { return this.T[Math.min(this.p + n, this.T.length - 1)]; }
  take(k, v) { if (this.at(k, v)) return this.T[this.p++]; return null; }
  need(k, what) { return this.take(k) || this.odd(what || `'${k}'`); }
  odd(want) {
    const t = this.t, b = this.T[this.p - 1], fresh = b && b.l < t.l;
    if (t.k === 'eof') fail(`syntax error, unexpected end of file${want ? `, expecting ${want}` : ''}`, t.l, 'A bracket that was opened is still open. Count ( and ), { and }, [ and ].');
    const semi = ['name', 'class', 'int', 'float', 'str', 'sym', '~', '(', '{', '['].includes(t.k);
    fail(`syntax error, unexpected '${t.v}'${want ? `, expecting ${want}` : ''}`, t.l,
      fresh && semi ? `Two expressions need a semicolon between them. Look at the end of line ${b.l}.` : semi ? 'Two values stand side by side. A comma, an operator, a dot or a semicolon is missing just before it.' : ')]}'.includes(t.k) ? 'This bracket closes something that was not opened, or a comma or value before it is missing.' : undefined);
  }
  /** after the opening bracket: arguments, var lines, expressions, up to `end` */
  funBody(end, open) {
    const f = { t: 'fn', params: [], rest: null, vars: [], body: [], l: open.l };
    if (end === '}') {
      if (this.take('name', 'arg')) { this.params(f, ';'); }
      else if (this.at('op', '|')) { this.p++; this.params(f, '|'); }
      else if (this.at('op', '||')) this.p++;
    }
    this.stmts(f, end);
    return f;
  }
  params(f, end) {
    const done = () => end === ';' ? this.take(';') : this.take('op', '|');
    while (!done()) {
      if (this.take('...')) { f.rest = this.need('name', 'a name').v; continue; }
      const n = this.need('name', 'the name of an argument').v; let d = null;
      if (this.at('op', '=')) { this.p++; d = end === '|' ? this.postfix() : this.expr(); }
      else if (end === '|' && (this.at('int') || this.at('float') || this.at('('))) d = this.primary();
      f.params.push([n, d]);
      this.take(',');
      if (this.at('eof')) this.odd(end === ';' ? "';'" : "'|'");
    }
  }
  stmts(f, end) {
    while (this.at('name', 'var')) {
      const l = this.t.l; if (f.body.length && !f.body.every(x => x.t === 'vars')) fail("syntax error, unexpected 'var'", l, 'var lines come first, before anything else in the block.');
      this.p++; const list = [];
      do { const n = this.need('name', 'a name').v; let d = null; if (this.take('op', '=')) d = this.expr(); list.push([n, d]); } while (this.take(','));
      if (!this.take(';')) this.odd("';'");
      f.body.push({ t: 'vars', list, l });
    }
    while (!this.at(end)) {
      if (this.at('name', 'var')) fail("syntax error, unexpected 'var'", this.t.l, 'var lines come first, before anything else in the block.');
      if (this.take(';')) { if (this.at(end)) break; this.odd(); }
      f.body.push(this.expr());
      if (this.at(end)) break;
      if (!this.take(';')) this.odd();
    }
    if (end !== 'eof') this.need(end);
  }
  expr() {
    const t = this.t;
    if (t.k === '^') { this.p++; return { t: 'ret', e: this.expr(), l: t.l }; }
    if (t.k === 'name' && this.peek().k === 'op' && this.peek().v === '=') { this.p += 2; return { t: 'set', n: t.v, e: this.expr(), l: t.l }; }
    if (t.k === '~' && this.peek().k === 'name' && this.peek(2).k === 'op' && this.peek(2).v === '=') { const n = this.peek().v; this.p += 3; return { t: 'eset', n, e: this.expr(), l: t.l }; }
    if (t.k === '#' && (this.peek().k === 'name' || this.peek().k === '~')) {
      this.p++; const names = []; let rest = null;
      do { if (this.take('...')) { rest = this.need('name').v; break; } const e = !!this.take('~'); names.push([this.need('name').v, e]); } while (this.take(','));
      if (this.take('...')) rest = this.need('name').v;
      if (!this.take('op', '=')) this.odd("'='");
      return { t: 'multi', names, rest, e: this.expr(), l: t.l };
    }
    let a = this.postfix(true);
    if (this.at('op', '=') && (a.t === 'idx' || a.t === 'send')) {
      this.p++; const e = this.expr();
      return a.t === 'idx' ? { t: 'send', r: a.r, m: 'put', a: [...a.a, e], kw: [], l: t.l } : { t: 'send', r: a.r, m: a.m + '_', a: [e], kw: [], l: t.l, assign: true };
    }
    for (;;) {
      const o = this.t;
      if (o.k === 'op') {
        if (o.v === '=') fail("syntax error, unexpected '='", o.l, 'Only a name, ~name, x[i] or x.name can stand left of =. To compare, write ==.');
        this.p++; let adv = null; if (this.at('.') && !this.t.sp && this.peek().k === 'name' && this.peek().v.length === 1 && this.peek(2).k !== '(') { this.p++; adv = this.need('name').v; }
        a = { t: 'bin', o: o.v, a, b: this.postfix(true), adv, l: o.l };
      } else if (o.k === 'key' && !this.noKey) { this.p++; a = { t: 'bin', o: o.v, a, b: this.postfix(true), l: o.l }; }
      else break;
    }
    return binHoles(a, t.l);
  }
  args(end) {
    const a = [], kw = [], nk = this.noKey; this.noKey = false;
    while (!this.at(end)) {
      if (this.at('key')) { const n = this.T[this.p++].v; kw.push([n, this.expr()]); }
      else if (this.at('op', '*')) { const l = this.t.l; this.p++; a.push({ t: 'splat', e: this.expr(), l }); }
      else a.push(this.expr());
      if (!this.take(',')) break;
    }
    this.need(end, `',' or '${end}'`); this.noKey = nk;
    return { a, kw };
  }
  blocks(a) { while (this.at('{')) a.push(this.primary()); return a; }
  postfix() {
    const t0 = this.t; let e = this.primary();
    for (;;) {
      const t = this.t;
      if (t.k === '.') {
        this.p++;
        if (this.at('(')) { this.p++; const { a, kw } = this.args(')'); e = { t: 'send', r: e, m: 'value', a, kw, l: t.l }; continue; }
        if (this.at('[')) { this.p++; const { a } = this.args(']'); e = { t: 'idx', r: e, a, l: t.l, m: 'at', kw: [] }; continue; }
        const n = this.take('name') || this.take('class') || this.odd('a message name');
        let a = [], kw = [];
        if (this.at('(')) { this.p++; ({ a, kw } = this.args(')')); }
        this.blocks(a);
        e = { t: 'send', r: e, m: n.v, a, kw, l: n.l };
      } else if (t.k === '[') {
        this.p++;
        const first = this.at('..') ? null : this.expr();
        if (this.take('..')) { const to = this.at(']') ? null : this.expr(); this.need(']'); e = { t: 'send', r: e, m: 'copyRange', a: [first || { t: 'lit', v: 0, l: t.l }, to || { t: 'lit', v: 1e9, l: t.l }], kw: [], l: t.l }; continue; }
        const a = [first]; while (this.take(',')) a.push(this.expr()); this.need(']');
        e = { t: 'idx', r: e, a, m: 'at', kw: [], l: t.l };
      } else break;
    }
    return holes(e, t0);
  }
  primary() {
    const t = this.t, l = t.l; this.p++;
    switch (t.k) {
      case 'int': return { t: 'lit', v: t.v, l };
      case 'float': return { t: 'flt', v: t.v, l };
      case 'str': { let s = t.v; while (this.at('str')) s += this.T[this.p++].v; return { t: 'str', v: s, l }; }
      case 'sym': return { t: 'sym', v: t.v, l };
      case 'char': return { t: 'chr', v: t.v, l };
      case '_': return { t: 'hole', l };
      case '~': return { t: 'env', n: this.need('name', 'a name').v, l };
      case '`': return { t: 'ref', e: this.postfix(), l };
      case '#': if (this.at('[')) return this.primary(); if (this.at('{')) return this.primary(); return this.odd();
      case 'op':
        if (t.v === '-' && (this.at('int') || this.at('float')) && !this.t.sp) { const n = this.T[this.p++]; return { t: n.k === 'int' ? 'lit' : 'flt', v: -n.v, l }; }
        if (t.v === '-') return { t: 'send', r: this.postfix(), m: 'neg', a: [], kw: [], l };
        this.p--; return this.odd();
      case '{': return this.funBody('}', t);
      case '[': {
        const els = []; let keyed = false; const nk = this.noKey; this.noKey = false;
        while (!this.at(']')) {
          if (this.at('key')) { const k = this.T[this.p++]; keyed = true; els.push({ t: 'sym', v: k.v, l: k.l }, this.expr()); }
          else if (this.at('op', '*')) { this.p++; els.push({ t: 'splat', e: this.expr(), l }); }
          else els.push(this.expr());
          if (!this.take(',')) break;
        }
        this.need(']', "',' or ']'"); this.noKey = nk;
        return { t: 'arr', els, keyed, l };
      }
      case '(': return this.paren(t);
      case 'class': {
        if (this.at('(')) { this.p++; const { a, kw } = this.args(')'); this.blocks(a); return { t: 'send', r: { t: 'cls', n: t.v, l }, m: 'new', a, kw, l }; }
        if (this.at('{')) return { t: 'send', r: { t: 'cls', n: t.v, l }, m: 'new', a: this.blocks([]), kw: [], l };
        return { t: 'cls', n: t.v, l };
      }
      case 'name': {
        if (this.at('(')) {
          this.p++; const { a, kw } = this.args(')'); this.blocks(a);
          if (!a.length) fail(`syntax error: ${t.v}() has nothing between its parentheses`, l, `${t.v}(x) is another way to write x.${t.v}. To run a function kept in a variable, write ${t.v}.value or ${t.v}.()`);
          return { t: 'send', r: a[0], m: t.v, a: a.slice(1), kw, l, fn: true };
        }
        if (this.at('{')) { const a = this.blocks([]); return { t: 'send', r: a[0], m: t.v, a: a.slice(1), kw: [], l, fn: true }; }
        return { t: 'var', n: t.v, l };
      }
    }
    this.p--; return this.odd();
  }
  paren(t) {
    const l = t.l, nk = this.noKey; this.noKey = false;
    if (this.take(')')) { this.noKey = nk; return { t: 'event', els: [], l }; }
    if (this.at('key')) {
      const els = [];
      while (!this.at(')')) { const k = this.take('key') || this.odd('a name with a colon'); els.push([k.v, this.expr()]); if (!this.take(',')) break; }
      this.need(')', "',' or ')'"); this.noKey = nk; return { t: 'event', els, l };
    }
    let out;
    if (this.take('..')) { const b = this.expr(); this.need(')'); out = { t: 'series', a: { t: 'lit', v: 0, l }, n: null, b, l }; }
    else {
      const save = this.p, vars = this.at('name', 'var');
      if (!vars) {
        const a = this.expr();
        if (this.take('..')) { const b = this.expr(); this.need(')'); out = { t: 'series', a, n: null, b, l }; }
        else if (this.take(',')) { const n = this.expr(); this.need('..', "'..'"); const b = this.expr(); this.need(')'); out = { t: 'series', a, n, b, l }; }
        else if (this.take(')')) out = { t: 'par', e: a, l };
        else this.p = save;
      }
      if (!out) { const f = { t: 'seq', body: [], l }; this.stmts(f, ')'); out = f; }
    }
    this.noKey = nk; return out;
  }
  classes() {
    const out = [];
    while (!this.at('eof')) {
      const ext = !!this.take('op', '+'), n = this.need('class', 'the name of a class (a capital letter)');
      const c = { name: n.v, sup: 'Object', ext, vars: [], cvars: [], methods: [], l: n.l };
      if (this.take(':')) c.sup = this.need('class', 'the name of the parent class').v;
      this.need('{');
      while (!this.take('}')) {
        const t = this.t;
        if (this.at('name', 'var') || this.at('name', 'classvar') || this.at('name', 'const')) {
          this.p++;
          do { let g = false, s = false; const o = this.take('op'); if (o) { g = /</.test(o.v); s = />/.test(o.v); } const v = this.need('name', 'a name').v; let d = null; if (this.take('op', '=')) d = this.expr(); (t.v === 'var' ? c.vars : c.cvars).push({ n: v, get: g, set: s, d }); } while (this.take(','));
          this.need(';'); continue;
        }
        const st = !!this.take('op', '*'), m = this.take('name') || this.take('op') || this.odd('a method or }');
        this.need('{'); const f = this.funBody('}', m); f.method = true; c.methods.push({ n: m.v, st, f });
      }
      out.push(c);
    }
    return out;
  }
}
/** _ inside a call makes a function of one argument per hole */
function holes(e, t0) {
  if (!['send', 'idx', 'arr'].includes(e.t)) return e;
  const names = [], sub = x => { if (x && x.t === 'hole') { const n = `_${names.length}`; names.push([n, null]); return { t: 'var', n, l: x.l, hole: true }; } return x; };
  let c;
  if (e.t === 'arr') c = { ...e, els: e.els.map(sub) };
  else { c = { ...e, r: sub(e.r), a: e.a.map(sub), kw: e.kw.map(([k, v]) => [k, sub(v)]) }; }
  return names.length ? { t: 'fn', params: names, rest: null, vars: [], body: [c], l: t0.l } : e;
}

function binHoles(e, l) {
  if (e.t !== 'bin') return e;
  const names = [], go = x => { if (!x) return x; if (x.t === 'hole') { const n = `_${names.length}`; names.push([n, null]); return { t: 'var', n, l: x.l }; } return x.t === 'bin' ? { ...x, a: go(x.a), b: go(x.b) } : x; };
  const c = go(e);
  return names.length ? { t: 'fn', params: names, rest: null, vars: [], body: [c], l } : e;
}

/** the pieces a person would run one after another: ( … ) blocks that start a line, and single lines between them */
export function units(src) {
  const lines = src.split('\n');
  if (!lines.some(s => /^\($/.test(s.trim().replace(/\s*\/\/.*$/, '')) )) return [{ src, from: 0 }];
  const T = lex(src), out = [];
  let i = 0;
  const lineStart = [0]; for (let k = 0; k < src.length; k++) if (src[k] === '\n') lineStart.push(k + 1);
  while (T[i].k !== 'eof') {
    const t = T[i], alone = t.k === '(' && (T[i + 1].l > t.l) && (i === 0 || T[i - 1].l < t.l);
    let j = i, d = 0;
    if (alone) { do { if ('([{'.includes(T[j].k)) d++; if (')]}'.includes(T[j].k)) d--; j++; } while (d && T[j].k !== 'eof'); if (d) fail('syntax error, unexpected end of file', t.l, 'The ( that opens this block is never closed.'); while (T[j].l === T[j - 1].l && T[j].k !== 'eof') j++; }
    else { do { if ('([{'.includes(T[j].k)) d++; if (')]}'.includes(T[j].k)) d--; j++; } while (T[j].k !== 'eof' && (d > 0 || T[j].l === T[j - 1].l)); }
    out.push({ src: '\n'.repeat(t.l - 1) + src.slice(t.i, T[j].i), from: t.l - 1 });
    i = j;
  }
  return out;
}
