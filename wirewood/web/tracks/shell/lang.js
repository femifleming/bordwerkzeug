// lang: the shell's grammar. Text in, a tree out; one complete command at a time, as a real shell reads it.
// Nodes: list, andor, pipe, simple, if, while, for, cfor, case, brace, sub, func, dbrack, arith.
// A word is { parts, src }; a part is lit | q (quoted text) | dq | var | cmd | arith | proc.

export class ShErr extends Error {
  /** token: what the parser tripped on; more: the text ended too early (ctx says inside what) */
  constructor(o) { super(o.msg || 'parse error'); Object.assign(this, o); }
}
const META = /[\s;&|<>()]/;
const RESERVED = new Set(['if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', '{', '}', '!', '[[', 'function', 'time', 'select']);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

export function ansi(s) {                                               // $'...' and printf %b escapes
  return s.replace(/\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|0?([0-7]{1,3})|([\s\S]))/g, (m, x, u, o, c) =>
    x ? String.fromCharCode(parseInt(x, 16)) : u ? String.fromCharCode(parseInt(u, 16)) : o ? String.fromCharCode(parseInt(o, 8))
      : ({ n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', E: '\x1b', '\\': '\\', "'": "'", '"': '"', '?': '?' }[c] ?? m));
}

export class Parser {
  constructor(src, { kind = 'bash', aliases = null, comments = true, line = 1 } = {}) {
    this.src = src; this.pos = 0; this.kind = kind; this.aliases = aliases; this.comments = comments; this.line0 = line;
    this.docs = []; this.ctx = []; this.used = []; this.fromAlias = 0;
  }
  get ch() { return this.src[this.pos]; }
  at(s) { return this.src.startsWith(s, this.pos); }
  lineAt(pos = this.pos) { let n = this.line0; for (let i = 0; i < pos && i < this.src.length; i++) if (this.src[i] === '\n') n++; return n; }
  more(ctx) { throw new ShErr({ more: true, ctx: [...this.ctx, ctx].filter(Boolean), line: this.lineAt() }); }
  bad(token) { throw new ShErr({ token: token === undefined ? this.token() : token, line: this.lineAt() }); }
  /** the token at the cursor, for an error message */
  token() {
    this.blanks(); if (this.pos >= this.src.length || this.ch === '\n') return '\n';
    const m = /^(?:&&|\|\||;;|;&|<<<|<<|>>|[;&|()<>]|[^\s;&|<>()]+)/.exec(this.src.slice(this.pos)); return m ? m[0] : this.ch;
  }
  blanks() {
    for (;;) {
      const c = this.ch;
      if (c === ' ' || c === '\t') this.pos++;
      else if (c === '\\' && this.src[this.pos + 1] === '\n') this.pos += 2;
      else if (c === '#' && this.comments && (this.pos === 0 || /[\s;&|()]/.test(this.src[this.pos - 1]))) { while (this.pos < this.src.length && this.ch !== '\n') this.pos++; }
      else return;
    }
  }
  newline() { this.pos++; if (this.docs.length) this.heredocs(); }
  /** blanks, comments and line ends */
  gap() { for (;;) { this.blanks(); if (this.ch === '\n') this.newline(); else return; } }
  heredocs() {
    const docs = this.docs; this.docs = [];
    for (const d of docs) {
      let body = '';
      for (;;) {
        if (this.pos >= this.src.length) { if (this.strictDocs) { this.docs = []; this.more('heredoc'); } break; }
        let e = this.src.indexOf('\n', this.pos); if (e < 0) e = this.src.length;
        let l = this.src.slice(this.pos, e); this.pos = Math.min(e + 1, this.src.length);
        if (d.strip) l = l.replace(/^\t+/, '');
        if (l === d.end) { d.closed = true; break; }
        body += l + '\n';
      }
      if (!d.closed && this.strictDocs) this.more('heredoc');
      if (d.quoted) d.word = { parts: [{ t: 'q', s: body }], src: body };
      else { const p = new Parser(body, this); p.heredoc = true; d.word = { parts: [{ t: 'dq', parts: p.dquoted(null) }], src: body }; }
    }
  }

  /** the next complete command line, or null at the end */
  next() {
    this.gap();
    if (this.pos >= this.src.length) return null;
    const start = this.pos, line = this.lineAt(), list = this.list([], true), end = this.pos;
    this.blanks();
    if (this.ch === '\n') this.newline(); else if (this.pos < this.src.length) this.bad();
    if (this.docs.length) { if (this.strictDocs) this.more('heredoc'); this.heredocs(); }
    return { k: 'list', items: list, src: this.src.slice(start, end), line };
  }
  /** commands up to one of the closing words (or a newline, when oneLine) */
  list(ends, oneLine = false) {
    const items = [];
    for (;;) {
      if (oneLine) this.blanks(); else this.gap();
      if (this.pos >= this.src.length || this.ch === ')' || (oneLine && this.ch === '\n')) break;
      const w = this.peekWord();
      if (w && ends.includes(w)) break;
      if (this.at(';;')) break;
      const start = this.pos, node = this.andor(), src = this.src.slice(start, this.pos).trim();
      this.blanks();
      let sep = '';
      if (this.at(';;')) { items.push({ node, sep, src }); break; }
      if (this.ch === ';') { this.pos++; sep = ';'; } else if (this.ch === '&' && this.src[this.pos + 1] !== '&') { this.pos++; sep = '&'; }
      else if (this.ch === '\n') { if (!oneLine) this.newline(); } else if (this.pos < this.src.length && this.ch !== ')') this.bad();
      items.push({ node, sep, src });
      if (!sep && oneLine) break;
    }
    return items;
  }
  body(ends, ctx) {
    if (ctx) this.ctx.push(ctx);
    const items = this.list(ends);
    if (this.pos >= this.src.length) this.more();
    if (!items.length && this.kind !== 'zsh') this.bad();
    if (!ends.length ? this.ch !== ')' : !ends.includes(this.peekWord()) && !(ends.includes(';;') && this.at(';;'))) this.bad();
    if (ctx) this.ctx.pop();
    return { k: 'list', items };
  }
  andor() {
    const items = [{ op: '', node: this.pipe() }];
    for (;;) {
      this.blanks();
      const op = this.at('&&') ? '&&' : this.at('||') ? '||' : null;
      if (!op) break;
      this.pos += 2; this.gap(); if (this.pos >= this.src.length) this.more(op === '&&' ? 'cmdand' : 'cmdor');
      items.push({ op, node: this.pipe() });
    }
    return items.length === 1 ? items[0].node : { k: 'andor', items };
  }
  pipe() {
    this.blanks();
    const start = this.pos; let neg = false, time = false;
    for (;;) { const w = this.peekWord(); if (w === '!') { neg = !neg; this.pos++; this.blanks(); } else if (w === 'time') { time = true; this.pos += 4; this.blanks(); } else break; }
    const cmds = [];
    for (;;) {
      const s = this.pos, c = this.command(); c.src = this.src.slice(s, this.pos).trim(); cmds.push(c); this.blanks();
      if (this.ch !== '|' || this.at('||')) break;
      this.pos++; if (this.ch === '&') { this.pos++; c.both = true; }
      this.gap(); if (this.pos >= this.src.length) this.more('pipe');
    }
    return { k: 'pipe', cmds, neg, time, src: this.src.slice(start, this.pos).trim(), line: this.lineAt(start) };
  }
  /** the bare word at the cursor if it is written without any quoting */
  peekWord() { const m = /^[^\s;&|<>()$`"'\\]+/.exec(this.src.slice(this.pos, this.pos + 200)); if (!m) return null; const c = this.src[this.pos + m[0].length]; return c === undefined || META.test(c) ? m[0] : null; }
  eat(w, ctx) { this.gap(); if (this.pos >= this.src.length) this.more(ctx); if (this.peekWord() !== w) this.bad(); this.pos += w.length; }

  command() {
    this.blanks();
    if (this.pos >= this.src.length) this.bad('\n');
    this.alias();
    const start = this.pos, line = this.lineAt(), w = this.peekWord();
    let node = null;
    if (this.at('((')) node = this.arithCmd();
    else if (this.ch === '(') { this.pos++; const b = this.body([], 'subsh'); this.pos++; node = { k: 'sub', body: b }; }
    else if (w && RESERVED.has(w)) node = this.compound(w);
    else {
      const m = /^([^\s;&|<>()$`"'\\=]+)[ \t]*\([ \t]*\)/.exec(this.src.slice(this.pos, this.pos + 200));
      if (m) { this.pos += m[0].length; this.gap(); node = this.func(m[1], start); }
    }
    if (node) { if (node.k !== 'func') node.redirs = this.redirs(); node.line = line; return node; }
    return this.simple(line);
  }
  alias() {
    if (!this.aliases || !this.aliases.size) return;
    this.used = this.used.filter(u => u.end > this.pos);
    for (let n = 0; n < 20; n++) {
      const w = this.peekWord();
      if (!w || !this.aliases.has(w) || this.used.some(u => u.w === w)) return;
      const v = this.aliases.get(w);
      this.src = this.src.slice(0, this.pos) + v + this.src.slice(this.pos + w.length);
      for (const u of this.used) u.end += v.length - w.length;
      this.used.push({ w, end: this.pos + v.length });
      this.blanks();
    }
  }
  func(name, start) {
    if (this.pos >= this.src.length) this.more('function');
    const body = this.command(); body.src = body.src || '';
    return { k: 'func', name, body, text: this.src.slice(start, this.pos) };
  }
  arithCmd() {
    const e = this.closing('((', '))'); return { k: 'arith', expr: this.exprWord(e) };
  }
  closing(open, close) {                                               // text of $(( )) or (( )): brackets inside are counted
    this.pos += open.length; const start = this.pos; let d = 0;
    for (; this.pos < this.src.length; this.pos++) {
      const c = this.ch;
      if (c === '(') d++; else if (c === ')') { if (d) d--; else if (this.at(close)) { const s = this.src.slice(start, this.pos); this.pos += close.length; return s; } else break; }
    }
    if (this.pos >= this.src.length) this.more('math'); return this.bad(')');
  }
  exprWord(text) { const p = new Parser(text, this); p.heredoc = true; return { parts: [{ t: 'dq', parts: p.dquoted(null) }], src: text }; }

  compound(w) {
    const take = () => { this.pos += w.length; };
    if (w === 'if') {
      take(); const clauses = []; let other = null;
      const cond = this.body(['then'], 'if'); this.eat('then');
      clauses.push({ cond, body: this.body(['elif', 'else', 'fi'], 'then') });
      for (;;) {
        const e = this.peekWord(); this.pos += e.length;
        if (e === 'fi') break;
        if (e === 'elif') { const c = this.body(['then'], 'elif'); this.eat('then'); clauses.push({ cond: c, body: this.body(['elif', 'else', 'fi'], 'then') }); }
        else { other = this.body(['fi'], 'else'); }
      }
      return { k: 'if', clauses, other };
    }
    if (w === 'while' || w === 'until') { take(); const cond = this.body(['do'], w); this.eat('do'); const body = this.body(['done'], w); this.eat('done'); return { k: 'while', until: w === 'until', cond, body }; }
    if (w === 'for') {
      take(); this.blanks(); this.ctx.push('for');
      if (this.at('((')) {
        const parts = this.closing('((', '))').split(';'); if (parts.length !== 3) this.bad('((');
        this.gap(); if (this.ch === ';') { this.pos++; this.gap(); }
        const body = this.doBody(); this.ctx.pop();
        return { k: 'cfor', parts: parts.map(x => this.exprWord(x)), body };
      }
      const m = NAME.exec(this.src.slice(this.pos)); if (!m) { if (this.pos >= this.src.length) this.more(); this.bad(); }
      this.pos += m[0].length; this.gap();
      let words = null;
      if (this.peekWord() === 'in') { this.pos += 2; words = []; for (;;) { this.blanks(); if (this.pos >= this.src.length) this.more(); if (this.ch === '\n' || this.ch === ';') break; if (META.test(this.ch)) this.bad(); words.push(this.word()); } }
      this.blanks(); if (this.ch === ';') this.pos++;
      const body = this.doBody(); this.ctx.pop();
      return { k: 'for', name: m[0], words, body };
    }
    if (w === 'case') {
      take(); this.ctx.push('case'); this.blanks(); if (this.pos >= this.src.length) this.more();
      const word = this.word(); this.eat('in'); const items = [];
      for (;;) {
        this.gap(); if (this.pos >= this.src.length) this.more();
        if (this.peekWord() === 'esac') { this.pos += 4; break; }
        if (this.ch === '(') { this.pos++; this.blanks(); }
        const pats = [];
        for (;;) { this.blanks(); pats.push(this.word()); this.blanks(); if (this.ch === '|') { this.pos++; continue; } if (this.ch === ')') { this.pos++; break; } if (this.pos >= this.src.length) this.more(); this.bad(); }
        const list = this.list(['esac']); let fall = false;
        this.gap(); if (this.pos >= this.src.length) this.more();
        if (this.at(';;')) this.pos += 2; else if (this.at(';&')) { this.pos += 2; fall = true; } else if (this.peekWord() !== 'esac') this.bad();
        items.push({ pats, body: { k: 'list', items: list }, fall });
      }
      this.ctx.pop(); return { k: 'case', word, items };
    }
    if (w === '{') { take(); const body = this.body(['}'], 'cursh'); this.pos++; return { k: 'brace', body }; }
    if (w === '[[') {
      take(); const toks = [];
      for (;;) {
        this.gap(); if (this.pos >= this.src.length) this.more('cond');
        if (this.peekWord() === ']]') { this.pos += 2; break; }
        const op = this.at('&&') ? '&&' : this.at('||') ? '||' : '()<>!'.includes(this.ch) && (this.ch !== '!' || /\s/.test(this.src[this.pos + 1] || ' ')) ? this.ch : null;
        if (op) { this.pos += op.length; toks.push(op); continue; }
        if (toks[toks.length - 1] && toks[toks.length - 1].src === '=~') { toks.push(this.word(true)); continue; }
        if (/[;&|]/.test(this.ch)) this.bad();
        toks.push(this.word());
      }
      return { k: 'dbrack', toks };
    }
    if (w === 'function') { const start = this.pos; take(); this.blanks(); const n = this.peekWord(); if (!n) { if (this.pos >= this.src.length) this.more('function'); this.bad(); } this.pos += n.length; this.blanks(); if (/^\([ \t]*\)/.test(this.src.slice(this.pos))) this.pos = this.src.indexOf(')', this.pos) + 1; this.gap(); return this.func(n, start); }
    return this.bad(w);
  }
  doBody() { this.gap(); if (this.pos >= this.src.length) this.more(); if (this.peekWord() !== 'do') this.bad(); this.pos += 2; const b = this.body(['done']); this.pos += 4; return b; }

  // ---- simple commands
  redirs() { const out = []; for (;;) { this.blanks(); const r = this.redir(); if (!r) return out; out.push(r); } }
  redir() {
    const m = /^(\d+)?(&>>|&>|<<<|<<-|<<|<>|>>|>&|<&|>\||>|<(?!\()|>(?!\())/.exec(this.src.slice(this.pos, this.pos + 8));
    if (!m || (m[2] === '<' || m[2] === '>') && this.src[this.pos + m[0].length] === '(' ) return null;
    if (m[2][0] === '&' && m[1]) return null;
    this.pos += m[0].length; this.blanks();
    const op = m[2], fd = m[1] ? +m[1] : op[0] === '<' ? 0 : 1;
    if (this.pos >= this.src.length || META.test(this.ch) && !(/[<>]/.test(this.ch) && this.src[this.pos + 1] === '(')) this.bad();
    const word = this.word(), r = { op, fd, word, line: this.lineAt() };
    if (op === '<<' || op === '<<-') {
      r.op = '<<'; r.doc = true; r.strip = op === '<<-'; r.quoted = word.parts.some(p => p.t !== 'lit'); r.end = word.parts.map(p => p.s ?? p.parts.map(q => q.s).join('')).join('');
      this.docs.push(r);
    }
    return r;
  }
  simple(line) {
    const n = { k: 'simple', assigns: [], words: [], redirs: [], line };
    for (;;) {
      this.blanks();
      const c = this.ch;
      if (c === undefined || c === '\n') break;
      const r = this.redir(); if (r) { n.redirs.push(r); continue; }
      if (/[;&|)]/.test(c)) break;
      if (c === '(') this.bad();
      const m = /^([A-Za-z_]\w*)(\[[^\]\s]*\])?(\+?)=/.exec(this.src.slice(this.pos));
      const decl = n.words.length && /^(export|local|declare|typeset|readonly)$/.test(n.words[0].src);
      if (m && (!n.words.length || decl)) {
        const at = this.pos; this.pos += m[0].length;
        const a = { name: m[1], idx: m[2] ? this.exprWord(m[2].slice(1, -1)) : null, add: !!m[3] };
        if (this.ch === '(') {
          this.pos++; a.list = [];
          for (;;) { this.gap(); if (this.pos >= this.src.length) this.more('array'); if (this.ch === ')') { this.pos++; break; } if (META.test(this.ch)) this.bad(); a.list.push(this.word()); }
        } else a.word = this.pos < this.src.length && !META.test(this.ch) ? this.word() : { parts: [], src: '' };
        if (decl) { const src = this.src.slice(at, this.pos); n.words.push({ assign: a, src, parts: [] }); } else n.assigns.push(a);
        continue;
      }
      n.words.push(this.word());
    }
    if (!n.words.length && !n.assigns.length && !n.redirs.length) { const t = this.token(); if (this.pos >= this.src.length && this.ctx.length) this.more(); this.bad(t); }
    return n;
  }

  // ---- words
  word(regex = false) {
    const start = this.pos, parts = []; let lit = '', depth = 0;
    const flush = () => { if (lit) parts.push({ t: 'lit', s: lit }); lit = ''; };
    for (;;) {
      const c = this.ch;
      if (c === undefined) break;
      if (regex && c === '(') { depth++; lit += c; this.pos++; continue; }
      if (regex && c === ')' && depth) { depth--; lit += c; this.pos++; continue; }
      if (regex && c === '|') { lit += c; this.pos++; continue; }
      if ((c === '<' || c === '>') && this.src[this.pos + 1] === '(' && this.pos === start) { this.pos += 2; const body = this.body([], 'cmdsubst'); this.pos++; parts.push({ t: 'proc', dir: c, body }); continue; }
      if (META.test(c)) break;
      if (c === '\\') {
        const d = this.src[this.pos + 1]; if (d === undefined) { this.pos++; if (this.strictDocs) this.more(''); lit += '\\'; break; }
        this.pos += 2; if (d !== '\n') { flush(); parts.push({ t: 'q', s: d, esc: true }); } continue;
      }
      if (c === "'") { flush(); const e = this.src.indexOf("'", this.pos + 1); if (e < 0) this.more('quote'); parts.push({ t: 'q', s: this.src.slice(this.pos + 1, e) }); this.pos = e + 1; continue; }
      if (c === '"') { flush(); this.pos++; parts.push({ t: 'dq', parts: this.dquoted('"') }); continue; }
      if (c === '$' && this.src[this.pos + 1] === "'") {
        flush(); let e = this.pos + 2; while (e < this.src.length && this.src[e] !== "'") e += this.src[e] === '\\' ? 2 : 1;
        if (e >= this.src.length) this.more('quote'); parts.push({ t: 'q', s: ansi(this.src.slice(this.pos + 2, e)) }); this.pos = e + 1; continue;
      }
      if (c === '$' || c === '`') { const d = this.dollar(); if (typeof d === 'string') lit += d; else { flush(); parts.push(d); } continue; }
      lit += c; this.pos++;
    }
    flush();
    return { parts, src: this.src.slice(start, this.pos) };
  }
  /** the inside of double quotes, up to `end` (null: to the end of the text) */
  dquoted(end) {
    const parts = []; let lit = '';
    const flush = () => { if (lit) parts.push({ t: 'lit', s: lit }); lit = ''; };
    for (;;) {
      const c = this.ch;
      if (c === undefined) { if (end) this.more('dquote'); break; }
      if (c === end) { this.pos++; break; }
      if (c === '\\') { const d = this.src[this.pos + 1]; this.pos += 2; if (d === '\n') continue; if (d !== undefined && '$`\\'.includes(d) || d === '"' && end) lit += d; else lit += '\\' + (d ?? ''); continue; }
      if (c === '$' || c === '`') { const d = this.dollar(true); if (typeof d === 'string') lit += d; else { flush(); parts.push(d); } continue; }
      lit += c; this.pos++;
    }
    flush(); return parts;
  }
  dollar(inDq = false) {
    const start = this.pos;
    if (this.ch === '`') {
      let s = '', i = this.pos + 1;
      for (; i < this.src.length && this.src[i] !== '`'; i++) { if (this.src[i] === '\\' && '`\\$'.includes(this.src[i + 1])) i++; s += this.src[i]; }
      if (i >= this.src.length) this.more('bquote');
      this.pos = i + 1; const p = new Parser(s, { kind: this.kind, line: this.lineAt(start) }); const items = p.list([]);
      return { t: 'cmd', body: { k: 'list', items }, src: s, tick: true };
    }
    this.pos++;
    const c = this.ch;
    if (this.at('((')) { const save = this.pos; try { return { t: 'arith', expr: this.exprWord(this.closing('((', '))')) }; } catch (e) { if (e.more) throw e; this.pos = save; } }
    if (c === '(') { this.pos++; const s = this.pos, body = { k: 'list', items: (this.ctx.push('cmdsubst'), this.list([])) }; if (this.pos >= this.src.length) this.more(); if (this.ch !== ')') this.bad(); this.ctx.pop(); this.pos++; return { t: 'cmd', body, src: this.src.slice(s, this.pos - 1) }; }
    if (c === '{') return this.param(start, inDq);
    const m = /^(?:[A-Za-z_]\w*|[0-9?$!#@*-])/.exec(this.src.slice(this.pos, this.pos + 80));
    if (!m) return '$';
    this.pos += m[0].length;
    if (this.kind === 'zsh' && this.ch === '[' && /^[A-Za-z_]/.test(m[0])) { const e = this.src.indexOf(']', this.pos); if (e > 0) { const idx = this.src.slice(this.pos + 1, e); if (/^[-\w@*$]+$/.test(idx)) { this.pos = e + 1; return { t: 'var', name: m[0], idx: this.exprWord(idx), src: this.src.slice(start, this.pos) }; } } }
    return { t: 'var', name: m[0], src: this.src.slice(start, this.pos) };
  }
  param(start, inDq) {
    this.pos++;
    const v = { t: 'var', name: '', brace: true }, rest = () => this.src.slice(this.pos);
    const fail = () => { const e = this.src.indexOf('}', this.pos); if (e < 0) this.more('braceparam'); this.pos = e + 1; return { t: 'var', bad: this.src.slice(start, this.pos) }; };
    if (/^#[A-Za-z_@*0-9?]/.test(rest())) { v.len = true; this.pos++; } else if (/^![A-Za-z_]/.test(rest())) { v.indirect = true; this.pos++; }
    const m = /^(?:[A-Za-z_]\w*|\d+|[?$!#@*-])/.exec(rest()); if (!m) return fail();
    v.name = m[0]; this.pos += m[0].length;
    if (this.ch === '[') { let d = 0, e = this.pos; for (; e < this.src.length; e++) { if (this.src[e] === '[') d++; if (this.src[e] === ']' && !--d) break; } if (e >= this.src.length) this.more('braceparam'); v.idx = this.exprWord(this.src.slice(this.pos + 1, e)); this.pos = e + 1; }
    if (this.ch === undefined) this.more('braceparam');
    if (this.ch === '}') { this.pos++; v.src = this.src.slice(start, this.pos); return v; }
    if (v.len) return fail();
    const op = /^(?::-|:=|:\?|:\+|##|%%|\/\/|\/#|\/%|\^\^|,,|[-=?+#%/^,:@])/.exec(rest()); if (!op) return fail();
    v.op = op[0]; this.pos += v.op.length;
    if (v.op[0] === '/') { v.arg = this.until(['/', '}'], inDq); if (this.ch === '/') { this.pos++; v.rep = this.until(['}'], inDq); } }
    else if (v.op === ':') { v.arg = this.until([':', '}'], inDq); if (this.ch === ':') { this.pos++; v.rep = this.until(['}'], inDq); } }
    else v.arg = this.until(['}'], inDq);
    if (this.ch !== '}') this.more('braceparam');
    this.pos++; v.src = this.src.slice(start, this.pos); return v;
  }
  until(ends, inDq) {
    const parts = [], start = this.pos; let lit = '';
    const flush = () => { if (lit) parts.push({ t: 'lit', s: lit }); lit = ''; };
    for (;;) {
      const c = this.ch;
      if (c === undefined) this.more('braceparam');
      if (ends.includes(c)) break;
      if (c === '\\') { flush(); parts.push({ t: 'q', s: this.src[this.pos + 1] ?? '' }); this.pos += 2; continue; }
      if (c === "'" && !inDq) { flush(); const e = this.src.indexOf("'", this.pos + 1); if (e < 0) this.more('quote'); parts.push({ t: 'q', s: this.src.slice(this.pos + 1, e) }); this.pos = e + 1; continue; }
      if (c === '"') { flush(); this.pos++; parts.push({ t: 'dq', parts: this.dquoted('"') }); continue; }
      if (c === '$' || c === '`') { const d = this.dollar(inDq); if (typeof d === 'string') lit += d; else { flush(); parts.push(d); } continue; }
      lit += c; this.pos++;
    }
    flush(); return { parts, src: this.src.slice(start, this.pos) };
  }
}

// ------------------------------------------------------------------ {a,b} and {1..9}

/** one word's parts -> the parts of every word it stands for */
export function braces(parts) {
  if (!parts.some(p => p.t === 'lit' && p.s.includes('{'))) return [parts];
  const it = []; for (const p of parts) if (p.t === 'lit') for (const c of p.s) it.push(c); else it.push(p);
  const pack = a => { const out = []; for (const x of a) { const l = out[out.length - 1]; if (typeof x === 'string') { if (l && l.t === 'lit') l.s += x; else out.push({ t: 'lit', s: x }); } else out.push(x); } return out; };
  const go = a => {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== '{') continue;
      let d = 0, end = -1; const cuts = [];
      for (let j = i; j < a.length; j++) { if (a[j] === '{') d++; else if (a[j] === '}' && !--d) { end = j; break; } else if (a[j] === ',' && d === 1) cuts.push(j); }
      if (end < 0) continue;
      const inner = a.slice(i + 1, end); let alts = null;
      if (cuts.length) { alts = []; let s = i + 1; for (const c of [...cuts, end]) { alts.push(...go(a.slice(s, c))); s = c + 1; } }
      else if (inner.every(x => typeof x === 'string')) {
        const t = inner.join(''), n = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(t), l = /^([A-Za-z])\.\.([A-Za-z])$/.exec(t);
        if (n) { alts = []; const x = +n[1], y = +n[2], st = Math.abs(+n[3] || 1), w = /^-?0\d/.test(n[1]) || /^-?0\d/.test(n[2]) ? Math.max(n[1].length, n[2].length) : 0; for (let v = x; x <= y ? v <= y : v >= y; v += x <= y ? st : -st) alts.push([...(v < 0 ? '-' + String(-v).padStart(w - 1, '0') : String(v).padStart(w, '0'))]); }
        else if (l) { alts = []; const x = l[1].charCodeAt(0), y = l[2].charCodeAt(0); for (let v = x; x <= y ? v <= y : v >= y; v += x <= y ? 1 : -1) alts.push([String.fromCharCode(v)]); }
      }
      if (!alts) continue;
      const head = a.slice(0, i), tails = go(a.slice(end + 1)), out = [];
      for (const m of alts) for (const t of tails) out.push([...head, ...m, ...t]);
      return out;
    }
    return [a];
  };
  return go(it).map(pack);
}

// ------------------------------------------------------------------ patterns: * ? [abc]

const CLASS = { alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', word: '\\w', print: ' -~', cntrl: '\\x00-\\x1f' };
export const classes = s => s.replace(/\[:(\w+):\]/g, (m, n) => CLASS[n] || m);
/** a shell pattern as the text of a regular expression. Quoted characters come in with a \ before them */
export function globRe(pat, { slash = true, lazy = false } = {}) {
  let r = '';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === '\\') { r += esc(pat[++i] ?? '\\'); continue; }
    if (c === '*') { while (pat[i + 1] === '*') i++; r += (slash ? '[\\s\\S]*' : '[^/]*') + (lazy ? '?' : ''); continue; }
    if (c === '?') { r += slash ? '[\\s\\S]' : '[^/]'; continue; }
    if (c === '[') {
      let j = i + 1; if (pat[j] === '!' || pat[j] === '^') j++; if (pat[j] === ']') j++;
      while (j < pat.length && pat[j] !== ']') { if (pat[j] === '[' && pat[j + 1] === ':') { const e = pat.indexOf(':]', j); if (e > 0) j = e + 1; } j++; }
      if (j < pat.length) {
        let b = pat.slice(i + 1, j); const neg = b[0] === '!' || b[0] === '^'; if (neg) b = b.slice(1);
        b = classes(b.replace(/\[:\w+:\]|\\(.)|([\\\]\[])/g, (m, q, x) => q ? esc(q) : x ? '\\' + x : m));
        r += '[' + (neg ? '^' : '') + b + ']'; i = j; continue;
      }
    }
    r += esc(c);
  }
  return r;
}
const esc = c => c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
export const matches = (pat, s) => { try { return new RegExp('^(?:' + globRe(pat) + ')$', 'u').test(s); } catch { try { return new RegExp('^(?:' + globRe(pat) + ')$').test(s); } catch { return pat === s; } } };
/** does the pattern hold an unquoted * ? or [ ? */
export const wild = pat => /(?:^|[^\\])(?:\\\\)*(?:[*?]|\[[^\]]+\])/.test(pat);

// ------------------------------------------------------------------ arithmetic

/** evaluate an expression. env: { get(name), set(name, value) }; floats only when asked for (zsh) */
export function arith(text, env, floats = false) {
  const toks = text.match(/0[xX][0-9a-fA-F]+|\d+#\w+|\d+\.\d*|\.\d+|\d+|[A-Za-z_]\w*(?:\[[^\]]*\])?|\*\*|<<=|>>=|\+\+|--|&&|\|\||<<|>>|[-+*/%&|^<>=!]=|[-+*/%<>=!&|^~?:(),]|\S/g) || [];
  let i = 0;
  const bad = (w = 'syntax error') => { throw new ShErr({ math: w, tok: toks.slice(Math.max(0, i)).join(' '), text }); };
  const int = n => floats && !Number.isInteger(n) ? n : Math.trunc(n) + 0;
  const value = (name, depth = 0) => { const s = String(env.get(name) ?? '').trim(); if (s === '') return 0; if (/^[-+]?\d+$/.test(s)) { return parseInt(s, 10) && /^[-+]?0\d/.test(s) ? octal(s) : +s; } if (/^[-+]?0[xX]/.test(s)) return parseInt(s, 16); if (/^[-+]?\d*\.\d+$|^\d+\.$/.test(s)) { if (floats) return +s; bad('syntax error: invalid arithmetic operator'); } if (depth > 20) bad('expression recursion level exceeded'); return arith(s, { ...env, get: n => env.get(n) }, floats); };
  const octal = s => { if (floats) return +s; const d = s.replace(/^[-+]/, ''); if (/[89]/.test(d)) throw new ShErr({ math: 'value too great for base', tok: d, text }); return parseInt(d, 8) * (s[0] === '-' ? -1 : 1); };
  const prim = () => {
    const t = toks[i++];
    if (t === undefined) { i--; bad('syntax error: operand expected'); }
    if (t === '(') { const v = comma(); if (toks[i++] !== ')') { i--; bad("missing `)'"); } return v; }
    if (/^0[xX]/.test(t)) return parseInt(t, 16);
    if (/#/.test(t)) { const [b, d] = t.split('#'); return parseInt(d, +b); }
    if (/^[\d.]/.test(t)) { if (t.includes('.')) { if (!floats) { i--; bad('syntax error: invalid arithmetic operator'); } return +t; } return /^0\d/.test(t) ? octal(t) : +t; }
    if (/^[A-Za-z_]/.test(t)) { if (toks[i] === '++' || toks[i] === '--') { const v = value(t); env.set(t, v + (toks[i++] === '++' ? 1 : -1)); return v; } return value(t); }
    if (t === '-') return -unary(); if (t === '+') return unary(); if (t === '!') return unary() ? 0 : 1; if (t === '~') return ~unary();
    if (t === '++' || t === '--') { const n = toks[i++]; const v = value(n) + (t === '++' ? 1 : -1); env.set(n, v); return v; }
    i--; return bad('syntax error: operand expected');
  };
  const unary = () => { const v = prim(); if (toks[i] === '**') { i++; return Math.pow(v, unary()); } return v; };
  const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const op = (o, a, b) => {
    switch (o) {
      case '|': return a | b; case '^': return a ^ b; case '&': return a & b; case '==': return +(a === b); case '!=': return +(a !== b);
      case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b); case '<<': return a * 2 ** b; case '>>': return Math.floor(a / 2 ** b);
      case '+': return a + b; case '-': return a - b; case '*': return a * b;
      default: if (b === 0) throw new ShErr({ math: 'division by 0', zero: true, tok: toks.slice(i - 1).join(' '), text }); return o === '/' ? (floats && !(Number.isInteger(a) && Number.isInteger(b)) ? a / b : Math.trunc(a / b)) : a % b;
    }
  };
  const bin = l => {
    if (l === LEVELS.length) return unary();
    let a = bin(l + 1);
    while (LEVELS[l].includes(toks[i])) {
      const o = toks[i++];
      if (o === '&&' || o === '||') { const b = bin(l + 1); a = o === '&&' ? +(!!a && !!b) : +(!!a || !!b); } else a = op(o, a, bin(l + 1));
    }
    return a;
  };
  const tern = () => { const c = bin(0); if (toks[i] !== '?') return c; i++; const a = assign(); if (toks[i++] !== ':') { i--; bad(); } const b = assign(); return c ? a : b; };
  const assign = () => {
    const n = toks[i], o = toks[i + 1];
    if (n && /^[A-Za-z_]/.test(n) && o && /^(?:[-+*/%&|^]|<<|>>)?=$/.test(o)) { i += 2; const v = assign(), r = int(o === '=' ? v : op(o.slice(0, -1), value(n), v)); env.set(n, r); return r; }
    return tern();
  };
  const comma = () => { let v = assign(); while (toks[i] === ',') { i++; v = assign(); } return v; };
  if (!toks.length) return 0;
  const v = comma(); if (i < toks.length) bad('syntax error in expression'); return int(v);
}
