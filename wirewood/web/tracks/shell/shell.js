// shell: what runs the tree lang.js makes. zsh, bash and sh share one interpreter; where they differ, `kind` decides.
//   kind 'zsh'   what a Mac's Terminal opens (5.9)
//   kind 'bash'  3.2 on a Mac, 5.2 on Linux (sh.old says which)
//   kind 'sh'    bash 3.2 being strict on a Mac, dash on Linux
import { SysErr, normal, join, basename } from './fs.js';
import { Exit, Pipe, OpenFile, SIGNALS, SIGWORDS } from './kernel.js';
import { Parser, ShErr, ansi, braces, globRe, matches, wild, arith } from './lang.js';

class Flow { constructor(kind, n) { this.kind = kind; this.n = n; } }     // break, continue, return, and ^C back to the prompt
const lower = s => s[0].toLowerCase() + s.slice(1);
const SPECIAL = /^(?:[?$!#@*0-9-]|\d+)$/;
export const quoteWord = s => s === '' ? "''" : /^[\w@%+=:,./-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'";
const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', '{', '}', '!', '[[', ']]', 'function', 'time', 'select']);

export class Shell {
  constructor(p, kind, o = {}) {
    this.p = p; this.kind = kind; this.old = p.bsd && kind !== 'zsh'; this.dash = kind === 'sh' && !p.bsd; this.zsh = kind === 'zsh';
    this.vars = new Map(); this.funcs = new Map(); this.aliases = new Map(); this.opts = {}; this.params = []; this.arg0 = o.arg0 || kind;
    this.last = 0; this.bg = ''; this.jobs = []; this.traps = {}; this.due = []; this.history = []; this.locals = []; this.calls = []; this.quiet = 0; this.loops = 0;
    this.interactive = false; this.jobctl = false; this.line = 1; this.dirs = []; this.hashed = new Set(); this.status = [0]; this.rnd = 7331; this.t0 = p.now; this.depth = 0;
    for (const [k, v] of Object.entries(p.env)) this.vars.set(k, { v, x: true });
    let pwd = this.vars.get('PWD'); if (!pwd || pwd.v[0] !== '/' || !this.same(pwd.v, p.cwd)) this.set('PWD', p.cwd, { x: true });
    if (!this.vars.has('IFS')) this.vars.set('IFS', { v: ' \t\n' });
    this.set('SHLVL', String((+this.str('SHLVL') || 0) + 1), { x: true });
  }
  same(a, b) { try { return this.p.stat(a) === this.p.stat(b); } catch { return false; } }

  // ---- variables
  get(name) {
    if (SPECIAL.test(name)) {
      switch (name) {
        case '?': return String(this.last); case '$': return String(this.pid ?? this.p.pid); case '!': return String(this.bg); case '#': return String(this.params.length);
        case '0': return this.zsh && this.calls.length ? this.calls[this.calls.length - 1] : this.arg0; case '-': return Object.entries({ e: 'e', u: 'u', x: 'x', f: 'f', n: 'n' }).filter(([k]) => this.opts[k]).map(x => x[1]).join('') + (this.interactive ? 'i' : ''); case '@': case '*': return this.params;
        default: return this.params[+name - 1];
      }
    }
    const v = this.vars.get(name); if (v) return v.v;
    switch (name) {
      case 'RANDOM': this.rnd = (this.rnd * 1103515245 + 12345) % 2147483648; return String(this.rnd >> 16 & 32767);
      case 'SECONDS': return String(Math.floor((this.p.now - this.t0) / 1000)); case 'LINENO': return String(this.line);
      case 'UID': case 'EUID': return String(this.p.cred.uid); case 'PPID': return String(this.p.ppid);
      case 'PIPESTATUS': return this.zsh ? undefined : this.status.map(String); case 'pipestatus': return this.zsh ? this.status.map(String) : undefined;
      case 'BASH_VERSION': return this.kind === 'bash' ? this.old ? '3.2.57(1)-release' : '5.2.37(1)-release' : undefined; case 'ZSH_VERSION': return this.zsh ? '5.9' : undefined;
      case 'HOSTNAME': return this.kind === 'bash' ? this.p.m.hostname : undefined; case 'HOST': return this.zsh ? this.p.m.hostname : undefined;
      case 'FUNCNAME': return this.kind === 'bash' ? [...this.calls].reverse() : undefined; case 'BASH_SOURCE': return this.kind === 'bash' ? [this.arg0] : undefined;
      case 'OSTYPE': return this.p.bsd ? 'darwin25.0' : 'linux-gnu'; case 'path': return this.zsh ? this.str('PATH').split(':') : undefined;
    }
    return undefined;
  }
  /** a variable as one text */
  str(name) { const v = this.get(name); return v === undefined ? '' : Array.isArray(v) ? (this.zsh ? v.join(' ') : v[0] ?? '') : v; }
  set(name, v, { x, ro, local } = {}) {
    if (this.zsh && name === 'path' && Array.isArray(v)) return this.set('PATH', v.join(':'));
    let e = this.vars.get(name);
    if (e && e.ro) throw new ShErr({ ro: name });
    if (!e) this.vars.set(name, e = { v: '' });
    if (v !== undefined) e.v = e.int ? String(this.math(String(v))) : v;
    if (x !== undefined) e.x = x; if (ro) e.ro = true;
    if (name === 'PATH') this.hashed.clear();
    this.sync(name, e);
    if (x === undefined && this.opts.a) { e.x = true; this.sync(name, e); }
  }
  sync(name, e) { if ((e.x || name === 'PATH') && !Array.isArray(e.v)) this.p.env[name] = e.v; else if (!e.x) delete this.p.env[name]; }
  unset(name) { const e = this.vars.get(name); if (e && e.ro) throw new ShErr({ ro: name }); this.vars.delete(name); delete this.p.env[name]; }
  environ() { const o = {}; for (const [k, e] of this.vars) if (e.x && !Array.isArray(e.v)) o[k] = e.v; return o; }
  math(text) {
    const at = n => /^(\w+)\[(.*)\]$/.exec(n);
    return arith(text, {
      get: n => { const m = at(n); if (m) { const a = this.get(m[1]); return [].concat(a ?? [])[this.math(m[2]) - (this.zsh ? 1 : 0)]; } const v = this.get(n); if (v === undefined && this.opts.u) throw new ShErr({ unset: n }); return Array.isArray(v) ? v[0] : v; },
      set: (n, v) => { const m = at(n); if (m) { const a = [...[].concat(this.get(m[1]) ?? [])]; a[this.math(m[2]) - (this.zsh ? 1 : 0)] = String(v); this.set(m[1], a); } else this.set(n, String(v)); },
    }, this.zsh);
  }

  // ---- saying what went wrong, each shell in its own voice
  say(msg, builtin = '') {
    const b = builtin ? builtin + ': ' : '';
    if (this.zsh) this.p.err(this.interactive ? `${builtin ? b : 'zsh: '}${msg}\n` : `${this.arg0}:${builtin ? builtin + ':' : ''}${this.line}: ${msg}\n`);
    else if (this.dash) this.p.err(`${this.arg0}: ${this.line}: ${b}${msg}\n`);
    else this.p.err(`${this.arg0}: ${this.interactive ? '' : `line ${this.cflag && this.old ? this.line - 1 : this.line}: `}${b}${msg}\n`);
  }
  /** a file problem: bash says `name: Reason`, zsh says `reason: name` */
  why(code, name, builtin) { const m = new SysErr(code).message; this.say(this.zsh ? `${lower(m)}: ${name}` : this.dash && !builtin ? `cannot open ${name}: ${m === 'No such file or directory' ? 'No such file' : m}` : `${name}: ${m}`, builtin); }
  parseSay(e) {
    this.line = e.line || this.line;
    if (e.more) this.say(this.zsh ? `parse error: ${'unmatched'} ${{ dquote: '"', quote: "'", bquote: '`' }[e.ctx[e.ctx.length - 1]] || ''}`.replace('parse error: unmatched ', /quote$/.test(e.ctx[e.ctx.length - 1]) ? 'unmatched ' : 'parse error near `\\n\'').trim() : this.dash ? 'Syntax error: end of file unexpected' : /quote$/.test(e.ctx[e.ctx.length - 1]) ? `unexpected EOF while looking for matching \`${{ dquote: '"', quote: "'", bquote: '`' }[e.ctx[e.ctx.length - 1]]}'` : 'syntax error: unexpected end of file');
    else { const t = e.token === '\n' ? (this.zsh ? '\\n' : 'newline') : e.token; this.say(this.zsh ? `parse error near \`${t}'` : this.dash ? `Syntax error: "${t}" unexpected` : `syntax error near unexpected token \`${t}'`); }
    return this.zsh ? 1 : 2;
  }
  /** report an expansion error; returns the exit code */
  oops(e) {
    if (e.nomatch) { this.say(`no matches found: ${e.nomatch}`); return 1; }
    if (e.unset) { this.say(this.zsh ? `${e.unset}: parameter not set` : this.dash ? `${e.unset}: parameter not set` : `${e.unset}: unbound variable`); return this.kind === 'bash' && !this.old ? 127 : 1; }
    if (e.ro) { this.say(this.zsh ? `read-only variable: ${e.ro}` : `${e.ro}: ${this.dash ? 'is read only' : 'readonly variable'}`); return 1; }
    if (e.ask) { this.say(e.ask); return this.zsh ? 1 : this.old ? 1 : 127; }
    if (e.subst) { this.say(this.zsh || this.dash ? lower('Bad substitution') : `${e.subst}: bad substitution`); return 1; }
    if (e.math) { this.say(this.zsh ? (e.zero ? 'division by zero' : `bad math expression: ${e.math.replace(/^syntax error:? ?/, '') || 'illegal character'}`) : this.dash ? `arithmetic expression: ${e.zero ? 'division by zero' : 'expecting primary'}: "${e.text}"` : `${e.text.replace(/^ +/, '')}: ${e.math} (error token is "${e.tok}")`); return 1; }
    throw e;
  }

  // ---- expansion: a word becomes fields
  /** pieces of a word: { s, q } text (q: quoted), { s, split } text to cut at IFS, { brk } a new field, { none } nothing at all */
  *pieces(parts, dq = false, assign = false) {
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const t = parts[i];
      if (t.t === 'lit') {
        let s = t.s;
        if (!dq) {
          if (i === 0 && s[0] === '~') s = this.tilde(s, parts.length > 1, out);
          if (assign) s = s.replace(/([:=])(~[\w-]*)(?=\/|:|$)/g, (m, a, b) => a + (this.home(b) ?? b));
        }
        out.push({ s, q: dq });
      } else if (t.t === 'q') out.push({ s: t.s, q: true });
      else if (t.t === 'dq') { const inner = yield* this.pieces(t.parts, true); if (!t.parts.length) out.push({ s: '', q: true }); else if (inner.length === 1 && inner[0].none) out.push(inner[0]); else out.push(...inner.filter(x => !x.none)); }
      else if (t.t === 'var') { for (const x of yield* this.param(t, dq)) out.push(x); }
      else if (t.t === 'cmd') { const s = yield* this.subst(t.body, t.src); out.push(dq ? { s, q: true } : { s, split: true, cmd: true }); }
      else if (t.t === 'arith') { const s = String(this.math(yield* this.one(t.expr))); out.push(dq ? { s, q: true } : { s, split: !this.zsh }); }
      else if (t.t === 'proc') out.push({ s: yield* this.procsub(t), q: true });
    }
    return out;
  }
  home(t) { if (t === '~') return this.str('HOME'); const u = this.p.m.users[t.slice(1)]; return u ? u.home : null; }
  tilde(s, more, out) { const m = /^~[\w-]*/.exec(s)[0]; if (m.length === s.length ? more : s[m.length] !== '/') return s; const h = this.home(m); if (h == null) return s; out.push({ s: h, q: true }); return s.slice(m.length); }
  *param(v, dq) {
    if (v.bad) throw new ShErr({ subst: v.bad });
    const { name, op } = v; let star = null, val;
    if (op && !this.zsh && this.old && /^(\^|,|@)/.test(op)) throw new ShErr({ subst: v.src });
    if (v.idx) {
      const ix = v.idx.src, a = this.get(name), arr = a === undefined ? [] : [].concat(a);
      if (ix === '@' || ix === '*') { star = ix; val = arr.filter(x => x !== undefined); } else if (this.zsh && typeof a === 'string') { const n = this.math(yield* this.one(v.idx)); val = n < 0 ? a[a.length + n] : a[n - 1]; }
      else { const n = this.math(yield* this.one(v.idx)); val = n < 0 ? arr[arr.length + n] : arr[this.zsh ? n - 1 : n]; }
    } else if (name === '@' || name === '*') { star = name; val = this.params; }
    else { val = this.get(name); if (Array.isArray(val)) { if (this.zsh) star = dq ? '*' : '@'; else val = val[0]; } }
    if (v.indirect) { if (this.zsh) throw new ShErr({ subst: v.src }); val = this.get(this.str(name)); if (Array.isArray(val)) val = val[0]; }
    if (v.len) return [{ s: String(star ? val.length : [...(val ?? '')].length), q: dq, split: !dq }];
    if (val === undefined && this.opts.u && !star && !(op && /^:?[-+=?]/.test(op))) throw new ShErr({ unset: name });
    if (op) {
      const empty = star ? !val.length : val === undefined || op[0] === ':' && val === '';
      const c = op.length > 1 && op[0] === ':' ? op[1] : op;
      if (/^:?[-+=?]$/.test(op)) {
        if (c === '+' ? empty : !empty) { if (c === '+') return []; }
        else if (c === '?') { throw new ShErr({ ask: `${name}: ${(yield* this.one(v.arg)) || 'parameter null or not set'}` }); }
        else if (c === '=') { const s = yield* this.one(v.arg); this.set(name, s); val = s; } else return yield* this.pieces(v.arg.parts, dq);
      } else {
        const pat = op === ':' || op === '@' ? '' : yield* this.pattern(v.arg), rep = v.rep && op !== ':' ? yield* this.one(v.rep) : '';
        const cut = s => {
          let m;
          switch (op) {
            case '#': m = new RegExp('^(?:' + globRe(pat, { lazy: true }) + ')').exec(s); return m ? s.slice(m[0].length) : s;
            case '##': m = new RegExp('^(?:' + globRe(pat) + ')').exec(s); return m ? s.slice(m[0].length) : s;
            case '%': for (let i = s.length; i >= 0; i--) if (matches(pat, s.slice(i))) return s.slice(0, i); return s;
            case '%%': for (let i = 0; i <= s.length; i++) if (matches(pat, s.slice(i))) return s.slice(0, i); return s;
            case '/': return pat ? s.replace(new RegExp(globRe(pat)), () => rep) : s; case '//': return pat ? s.replace(new RegExp(globRe(pat), 'g'), m => m ? rep : '') : s;
            case '/#': return s.replace(new RegExp('^(?:' + globRe(pat) + ')'), () => rep); case '/%': return s.replace(new RegExp('(?:' + globRe(pat) + ')$'), () => rep);
            case '^': return s.slice(0, 1).toUpperCase() + s.slice(1); case '^^': return s.toUpperCase(); case ',': return s.slice(0, 1).toLowerCase() + s.slice(1); case ',,': return s.toLowerCase();
          }
          return s;
        };
        if (op === '@') { const f = v.arg.src; val = f === 'Q' ? quoteWord(val ?? '') : f === 'U' ? (val ?? '').toUpperCase() : f === 'L' ? (val ?? '').toLowerCase() : val; }
        else if (op === ':') {
          const w = v.arg.src;
          if (this.zsh && /^[trehlu]$/.test(w)) { const f = { t: basename, r: s => s.replace(/\.[^./]*$/, ''), e: s => /\.([^./]*)$/.exec(s)?.[1] ?? '', h: s => s.includes('/') ? s.slice(0, s.lastIndexOf('/')) || '/' : '.', l: s => s.toLowerCase(), u: s => s.toUpperCase() }[w]; val = star ? val.map(f) : f(val ?? ''); }
          else {
            let a = this.math(yield* this.one(v.arg)); const n = v.rep ? this.math(yield* this.one(v.rep)) : undefined, src = star ? (name === '@' || name === '*' ? [this.arg0, ...val] : val) : [...(val ?? '')];
            if (star && (name === '@' || name === '*') && a < 0) a = src.length + a; if (a < 0) a = Math.max(0, src.length + a);
            const r = n === undefined ? src.slice(a) : n < 0 ? src.slice(a, n) : src.slice(a, a + n); val = star ? r : r.join('');
          }
        } else if (/^[/^,#%]/.test(op)) val = star ? val.map(cut) : cut(val ?? '');
        else throw new ShErr({ subst: v.src });
      }
    }
    if (star) {
      if (star === '*' && dq) return [{ s: val.join(this.get('IFS')?.[0] ?? ' '), q: true }];
      if (!val.length) return [{ none: true }];
      const out = []; val.forEach((s, i) => { if (i) out.push({ brk: true }); if (dq || s !== '' ) out.push({ s, q: dq, split: !dq && !this.zsh }); }); return out;
    }
    return [{ s: String(val ?? ''), q: dq, split: !dq && !this.zsh }];
  }
  /** a word as one text: no splitting, no file names (assignments, redirections, case) */
  *one(word, assign = false) {
    const ps = yield* this.pieces(word.parts, false, assign); return ps.map(x => x.brk ? ' ' : x.s ?? '').join('');
  }
  *pattern(word) { return (yield* this.pieces(word.parts)).map(x => x.brk ? ' ' : x.none ? '' : x.q ? x.s.replace(/[\\*?[\]]/g, '\\$&') : x.s).join(''); }
  /** a word as fields: split at IFS, then file names filled in */
  *fields(word) {
    const res = [];
    for (const parts of this.dash ? [word.parts] : braces(word.parts)) {
      const ps = yield* this.pieces(parts), ifs = this.vars.has('IFS') ? this.str('IFS') : ' \t\n';
      let cur = null; const list = [], add = (s, q) => { (cur ||= []).push({ s, q }); }, end = () => { if (cur) list.push(cur); cur = null; };
      for (const x of ps) {
        if (x.none) continue;
        if (x.brk) { if (!cur && !this.zsh) cur = []; end(); continue; }
        if (!x.split) { if (x.s !== '' || x.q) add(x.s, x.q || this.zsh && x.q !== false && x.cmd); continue; }
        let s = '', any = false;
        for (let i = 0; i < x.s.length; i++) {
          const c = x.s[i];
          if (!ifs.includes(c)) { s += c; any = true; continue; }
          if (/\s/.test(c)) { if (any) { add(s, this.zsh); s = ''; any = false; } end(); let j = i + 1; while (j < x.s.length && /\s/.test(x.s[j]) && ifs.includes(x.s[j])) j++; if (j < x.s.length && ifs.includes(x.s[j]) && !/\s/.test(x.s[j]) && list.length) { i = j; } else i = j - 1; continue; }
          add(s, this.zsh); s = ''; any = false; end();
        }
        if (any) add(s, this.zsh);
      }
      end();
      for (const f of list) {
        const pat = f.map(x => x.q ? x.s.replace(/[\\*?[\]]/g, '\\$&') : x.s).join(''), text = f.map(x => x.s).join('');
        if (this.opts.f || !f.some(x => !x.q && /[*?[]/.test(x.s)) || !wild(pat)) { res.push(text); continue; }
        const found = this.glob(pat);
        if (found.length) res.push(...found); else if (this.zsh && !this.opts.nonomatch && !this.opts.nullglob) throw new ShErr({ nomatch: word.src }); else if (!this.opts.nullglob) res.push(text);
      }
    }
    return res;
  }
  glob(pat) {
    const abs = pat[0] === '/', segs = pat.split('/').filter((s, i) => s || i), plain = s => s.replace(/\\(.)/g, '$1'), p = this.p; let at = [abs ? '/' : ''];
    if (abs && segs[0] === '') segs.shift();
    segs.forEach((seg, i) => {
      const last = i === segs.length - 1, next = [];
      for (const base of at) {
        if (seg === '') { if (p.isDir(base || '.')) next.push(base); continue; }
        if (seg === '**' && !last && (this.zsh || this.opts.globstar)) { const go = d => { next.push(d); let l = []; try { l = p.readdir(d || '.'); } catch { /* not ours to read */ } for (const n of l) if (n[0] !== '.') { let k; try { k = p.lstat(d + n); } catch { continue; } if (k.type === 'dir') go(d + n + '/'); } }; go(base); continue; }
        if (!wild(seg)) { const s = base + plain(seg); if (last ? this.there(s) : p.isDir(s)) next.push(last ? s : s + '/'); continue; }
        let l = []; try { l = p.readdir(base || '.'); } catch { continue; }
        for (const n of l) if ((n[0] !== '.' || seg[0] === '.' || this.opts.dotglob) && matches(seg, n) && (last || p.isDir(base + n))) next.push(last ? base + n : base + n + '/');
      }
      at = next;
    });
    return at.filter(Boolean).sort(p.m.collate);
  }
  there(s) { try { this.p.lstat(s); return true; } catch { return false; } }
  *words(list) { const out = []; for (const w of list) { if (w.assign) out.push(yield* this.assignText(w)); else out.push(...yield* this.fields(w)); } return out; }
  *assignText(w) { const a = w.assign; if (a.list) { const v = []; for (const x of a.list) v.push(...yield* this.fields(x)); return { name: a.name, list: v, toString: () => a.name }; } return a.name + (a.add ? '+' : '') + '=' + (yield* this.one(a.word, true)); }
  *assign(a) {
    if (a.list) { const v = []; for (const x of a.list) v.push(...yield* this.fields(x)); const old = this.get(a.name); this.set(a.name, a.add ? [...[].concat(old ?? []), ...v] : v); return; }
    const s = yield* this.one(a.word, true);
    if (a.idx) { const n = this.math(yield* this.one(a.idx)) - (this.zsh ? 1 : 0), arr = [...[].concat(this.get(a.name) ?? [])]; arr[n] = a.add ? (arr[n] ?? '') + s : s; this.set(a.name, arr); return; }
    const old = this.get(a.name); const e = this.vars.get(a.name);
    if (a.add) { if (Array.isArray(old)) this.set(a.name, this.zsh ? [...old, s] : [old[0] + s, ...old.slice(1)]); else if (e && e.int) this.set(a.name, String(this.math(old) + this.math(s))); else this.set(a.name, (old ?? '') + s); }
    else if (Array.isArray(old) && !this.zsh) this.set(a.name, [s, ...old.slice(1)]); else this.set(a.name, s);
  }
  /** $( ... ): run it in a copy of this shell and keep what it prints */
  *subst(body) {
    if (!body.items.length) { this.sub = 0; return ''; }
    const [r, w] = new Pipe().ends();
    const c = this.fork(function* (sh) { return yield* sh.run(body); }, { out: w });
    let s = ''; for (;;) { const t = yield* r.read(this.p); if (!t) break; s += t; if (s.length > 4e6) break; }
    r.last(); this.sub = this.last = yield* this.p.waitFor(c);
    if (c.status.sig === 'INT') this.stop();
    return s.replace(/\n+$/, '').replace(/\0/g, '');
  }
  *procsub(t) {
    const [r, w] = new Pipe().ends(), name = '/dev/fd/' + (63 - (this.subs = (this.subs || 0) + 1) % 40);
    this.fork(function* (sh) { return yield* sh.run(t.body); }, t.dir === '<' ? { out: w } : { in: r });
    const fs = this.p.m.fs; if (!fs.exists('/dev/fd')) fs.mkdir('/dev/fd');
    if (t.dir === '<') { let s = ''; for (;;) { const x = yield* r.read(this.p); if (!x) break; s += x; } r.last(); const n = fs.write(name, s, { mode: 0o666, umask: 0 }); n.uid = this.p.cred.uid; } else { const n = fs.write(name, '', { umask: 0 }); n.put = x => w.write(this.p, x); this.after = (this.after || []).concat(() => w.last()); }
    return name;
  }
  /** a copy of this shell in a new process */
  fork(body, o = {}) {
    const p = this.p, fds = new Map(); for (const [n, f] of p.fds) fds.set(n, f.dup());
    const c = p.m.start({ parent: p, pgid: o.pgid ?? p.pgid, tty: p.tty, cred: p.cred, env: p.env, cwd: p.cwd, umask: p.umask, argv: p.argv, fds, ignored: p.ignored });
    if (o.in) c.setFd(0, o.in); if (o.out) c.setFd(1, o.out);
    const sh = Object.create(Shell.prototype); Object.assign(sh, this);
    sh.p = c; sh.pid = this.pid ?? p.pid; sh.vars = new Map([...this.vars].map(([k, e]) => [k, { ...e }])); sh.funcs = new Map(this.funcs); sh.aliases = new Map(this.aliases); sh.opts = { ...this.opts };
    sh.params = [...this.params]; sh.jobs = o.keepJobs ? this.jobs : []; sh.traps = {}; sh.due = []; sh.locals = []; sh.jobctl = false; sh.forked = true; sh.depth = this.depth + 1;
    if (this.interactive) { c.ignored = new Set(); c.handlers = {}; }
    c.gen = (function* () { return yield* sh.main(() => body(sh)); })();
    return c;
  }
  /** run something as the whole life of a process: exit, exit traps, errors */
  *main(body) {
    let code = 0;
    try { code = yield* body(); } catch (e) { code = this.caught(e); }
    if (this.traps.EXIT) { const t = this.traps.EXIT; this.traps.EXIT = null; this.last = code; this.dying = null; try { yield* this.source(t); } catch (e) { if (e instanceof Exit) code = e.code; else if (!(e instanceof Flow)) this.caught(e); } }
    return code;
  }
  caught(e) { if (e instanceof Exit) return e.code; if (e instanceof Flow) return e.n ?? this.last; if (e instanceof ShErr) return this.oops(e); throw e; }

  // ---- running
  *source(text, o = {}) {
    const ps = new Parser(text, { kind: this.kind, aliases: this.interactive || o.aliases ? this.aliases : null, line: o.line || 1 });
    let code = o.keep ?? 0;
    for (;;) {
      let n; try { n = ps.next(); } catch (e) { if (!(e instanceof ShErr)) throw e; code = this.last = this.parseSay(e); if (!this.interactive && !this.zsh) throw new Exit(code); return code; }
      if (!n) return code;
      if (this.opts.n) continue;
      code = yield* this.top(n);
    }
  }
  /** one complete command; an expansion error ends a script but only the line at a prompt */
  *top(n) { try { return yield* this.run(n); } catch (e) { if (!(e instanceof ShErr)) throw e; this.last = this.oops(e); if (!this.interactive && (e.unset || e.ask || e.ro || e.nomatch || e.subst || e.math)) { if (e.math && this.kind === 'bash' || e.subst && this.old) return this.last; throw new Exit(this.last); } return this.last; } }
  *run(list) {
    let code = 0;
    for (const it of list.items) {
      if (it.sep === '&') { yield* this.background(it); code = this.last = 0; continue; }
      code = this.last = yield* this.node(it.node);
      yield* this.traps1();
    }
    return code;
  }
  *node(n) {
    if (n.k === 'andor') {
      let code = 0;
      for (let i = 0; i < n.items.length; i++) {
        const it = n.items[i]; if (it.op === '&&' && code !== 0 || it.op === '||' && code === 0) continue;
        const last = i === n.items.length - 1; if (!last) this.quiet++;
        try { code = this.last = yield* this.pipe(it.node); } finally { if (!last) this.quiet--; }
      }
      return code;
    }
    return yield* this.pipe(n);
  }
  *pipe(n) {
    if (n.neg) this.quiet++;
    let code; const t0 = this.p.now, line = n.line;
    try { code = n.cmds.length === 1 ? yield* this.command(n.cmds[0]) : yield* this.pipeline(n); if (n.cmds.length === 1) this.status = [code]; } finally { if (n.neg) this.quiet--; }
    if (n.time) { const ms = this.p.now - t0, f = s => this.zsh ? s.toFixed(3) : `${Math.floor(s / 60)}m${(s % 60).toFixed(3)}s`; this.p.err(this.zsh ? `${n.src.replace(/^time\s+/, '')}  0.00s user 0.00s system 0% cpu ${f(ms / 1000)} total\n` : `\nreal\t${f(ms / 1000)}\nuser\t0m0.001s\nsys\t0m0.002s\n`); }
    if (n.neg) return code ? 0 : 1;
    const c = n.cmds[n.cmds.length - 1], simple = n.cmds.length > 1 || c.k === 'simple' || c.k === 'sub' || c.k === 'dbrack' && !this.old || c.k === 'arith' && !this.old;
    if (code && this.opts.e && !this.quiet && simple) { this.last = code; this.line = line; throw new Exit(code); }
    return code;
  }
  *pipeline(n) {
    const p = this.p, procs = [], pipes = []; let prev = null, pg = null;
    const here = this.zsh && !['simple', 'sub'].includes(n.cmds[n.cmds.length - 1].k) || this.zsh && n.cmds[n.cmds.length - 1].k === 'simple' && this.isBuiltin(n.cmds[n.cmds.length - 1]) || this.opts.lastpipe;
    const stage = this.trace && this.depth === this.trace.depth ? { src: n.src, cmds: [], pipes } : null; if (stage) this.trace.pipes.push(stage);
    for (let i = 0; i < n.cmds.length - (here ? 1 : 0); i++) {
      const cmd = n.cmds[i]; let ends = null; if (i < n.cmds.length - 1) { const q = new Pipe(); pipes.push(q); ends = q.ends(); }
      const c = this.fork(function* (sh) { if (cmd.both && c0.fds.get(1)) c0.setFd(2, c0.fds.get(1)); return yield* sh.command(cmd, true); }, { pgid: this.jobctl ? pg ?? 0 : undefined, in: prev, out: ends && ends[1] });
      const c0 = c; if (this.jobctl && pg == null) pg = c.pgid;
      if (ends) ends[1].refs || ends[1].last();
      prev = ends && ends[0]; procs.push(c); if (stage) stage.cmds.push({ src: cmd.src, proc: c });
    }
    if (here) {
      const cmd = n.cmds[n.cmds.length - 1], keep = p.fds.get(0); if (stage) stage.cmds.push({ src: cmd.src });
      if (keep) keep.dup(); p.setFd(0, prev); let code = 0;
      try { code = yield* this.command(cmd); } finally { if (keep) { p.setFd(0, keep); keep.close(); } else p.closeFd(0); }
      for (const c of procs) { if (!c.status) yield { ready: () => c.status }; c.reap(); }
      this.status = [...procs.map(c => c.code), code]; return this.opts.pipefail ? [...this.status].reverse().find(x => x) || 0 : code;
    }
    return yield* this.foreground({ procs, pgid: pg, src: n.src });
  }
  isBuiltin(c) { const w = c.words[0]; return w && !w.assign && (this.funcs.has(w.src) || w.src in BUILTINS && w.src !== 'echo' && w.src !== 'printf'); }
  /** wait for a job that has the terminal */
  *foreground(job) {
    const p = this.p, tty = p.tty; if (this.jobctl && tty) tty.fg = p.m.id + ':' + job.pgid;
    if (!job.procs.every(c => c.status)) yield { ready: () => job.procs.every(c => c.status) || (this.jobctl && job.procs.some(c => c.stopped)) || this.dying, what: 'wait' };
    if (this.jobctl && tty) tty.fg = p.gkey;
    if (job.procs.some(c => c.stopped)) {
      job.state = 'stopped'; for (const c of job.procs) c.changed = false; this.addJob(job);
      if (this.zsh) p.err(`zsh: suspended  ${job.src}\n`); else p.err(this.jobLine(job) + '\n');
      const s = job.procs.find(c => c.stopped).stopped; return 128 + SIGNALS[p.os][s];
    }
    if (!job.procs.every(c => c.status)) { yield* this.traps1(); return 128; }
    this.jobs = this.jobs.filter(j => j !== job); for (const c of job.procs) c.reap();
    this.status = job.procs.map(c => c.code); const last = job.procs[job.procs.length - 1], sig = last.status.sig;
    if (sig && sig !== 'PIPE' && (sig !== 'INT' || !tty)) { const w = this.sigWord(sig); if (this.zsh) { if (this.interactive) p.err(`zsh: ${w}  ${job.src}\n`); } else if (this.interactive) p.err(w + '\n'); else if (sig !== 'INT') this.say(`${last.pid} ${w.padEnd(24)}${job.src}`.trim()); }
    if (sig === 'INT' && !this.interactive) this.stop();
    if (sig === 'INT' && this.interactive && this.loops) this.stop();
    return this.opts.pipefail ? [...this.status].reverse().find(x => x) || 0 : this.status[this.status.length - 1];
  }
  sigWord(s) { const n = SIGNALS[this.p.os][s]; return this.zsh ? lower(SIGWORDS[s] || s) : (SIGWORDS[s] || s) + (this.p.bsd ? ': ' + n : ''); }
  /** ^C reached this shell: back to the prompt, or the end of the script */
  stop() { if (this.interactive && !this.forked) throw new Flow('int', 130); throw new Exit(130); }
  addJob(job) { if (!job.id) { job.id = Math.max(0, ...this.jobs.map(j => j.id)) + 1; this.jobs.push(job); } this.recent = [job, ...(this.recent || []).filter(j => j !== job)]; }
  *background(it) {
    const n = it.node, p = this.p; let procs, src = it.src.replace(/&$/, '').trim(), pg;
    if (n.k === 'pipe' && n.cmds.length > 1) {
      procs = []; let prev = null;
      n.cmds.forEach((cmd, i) => {
        const ends = i < n.cmds.length - 1 ? new Pipe().ends() : null;
        const c = this.fork(function* (sh) { return yield* sh.command(cmd, true); }, { pgid: this.jobctl ? pg ?? 0 : undefined, in: prev, out: ends && ends[1] }); if (pg == null) pg = c.pgid;
        if (!i && !this.jobctl) c.setFd(0, p.open('/dev/null', 'r')); prev = ends && ends[0]; procs.push(c);
      });
    } else { const c = this.fork(function* (sh) { return n.k === 'pipe' && !n.neg ? yield* sh.command(n.cmds[0], true) : yield* sh.node(n); }, { pgid: this.jobctl ? 0 : undefined }); if (!this.jobctl) c.setFd(0, p.open('/dev/null', 'r')); procs = [c]; pg = c.pgid; }
    if (!this.jobctl) for (const c of procs) { c.ignored.add('INT'); c.ignored.add('QUIT'); }
    const job = { procs, pgid: pg, src, state: 'running', bg: true }; this.addJob(job);
    this.bg = procs[procs.length - 1].pid;
    if (this.jobctl) p.err(`[${job.id}] ${this.zsh ? procs.map(c => c.pid).join(' ') : this.bg}\n`);
  }
  // ---- jobs, said the way each shell says them
  mark(job) { const l = (this.recent || []).filter(j => this.jobs.includes(j)), s = l.filter(j => j.state === 'stopped'), o = [...s, ...l.filter(j => j.state !== 'stopped')]; return o[0] === job ? '+' : o[1] === job ? '-' : ' '; }
  jobWord(job) {
    if (job.state === 'stopped') return this.zsh ? 'suspended' : 'Stopped'; if (!job.procs.every(c => c.status)) return this.zsh ? 'running' : 'Running';
    const s = job.procs[job.procs.length - 1].status; return s.sig ? this.sigWord(s.sig) : s.code ? (this.zsh ? 'exit ' : 'Exit ') + s.code : this.zsh ? 'done' : 'Done';
  }
  jobLine(job, { pid = false, word } = {}) {
    const w = word || this.jobWord(job), m = this.mark(job);
    if (this.zsh) return `[${job.id}]  ${m} ${pid ? job.procs[0].pid + ' ' : ''}${w.padEnd(9)}  ${job.src}`;
    return `[${job.id}]${m} ${pid ? job.procs[0].pid + ' ' : ' '}${w.padEnd(24)}${job.src}${w === 'Running' ? ' &' : ''}`;
  }
  look() { for (const j of this.jobs) { const was = j.state; if (j.procs.some(c => c.stopped)) j.state = 'stopped'; else if (was === 'stopped') j.state = 'running'; } }
  news() { return this.jobs.some(j => j.procs.every(c => c.status)); }
  notify(quiet) {
    this.look();
    for (const j of [...this.jobs]) if (j.procs.every(c => c.status)) { if (!quiet) this.p.err(this.jobLine(j) + '\n'); for (const c of j.procs) c.reap(); }
    this.jobs = this.jobs.filter(j => !j.procs.every(c => c.status));
  }
  jobFor(spec) {
    const live = this.jobs; if (!spec || spec === '%%' || spec === '%+' || spec === '%') return live.find(j => this.mark(j) === '+');
    if (spec === '%-') return live.find(j => this.mark(j) === '-') || live.find(j => this.mark(j) === '+');
    if (/^%\d+$/.test(spec)) return live.find(j => j.id === +spec.slice(1)); if (spec[0] === '%') return live.find(j => j.src.startsWith(spec.slice(1))); return live.find(j => j.procs.some(c => c.pid === +spec));
  }

  // ---- traps and ^C
  *traps1() {
    if (this.int) { this.int = false; this.stop(); }
    if (this.dying) { const s = this.dying; this.dying = null; throw new Exit(128 + SIGNALS[this.p.os][s]); }
    while (this.due.length) { const s = this.due.shift(), t = this.traps[s], last = this.last; if (t) { yield* this.source(t); this.last = last; } }
  }

  // ---- redirection
  /** point descriptors of process `c` elsewhere. Returns an undo, or null after saying what went wrong */
  *redirect(c, redirs) {
    const saved = [], keep = n => { if (!saved.some(s => s[0] === n)) { const f = c.fds.get(n); if (f) f.dup(); saved.push([n, f]); } };
    const undo = () => { for (const [n, f] of saved.reverse()) { if (f) { c.setFd(n, f); f.close(); } else c.closeFd(n); } if (this.after) { for (const f of this.after) f(); this.after = null; } };
    for (const r of redirs) {
      this.line = r.line || this.line; let name = '';
      try {
        if (r.op === '<<' || r.op === '<<<') { const s = r.op === '<<' ? yield* this.one(r.word) : (yield* this.one(r.word)) + '\n'; keep(r.fd); const n = c.m.fs.node('file', 0o600, c.cred); n.data = s; c.setFd(r.fd, new OpenFile(c.m.fs, n)); continue; }
        if (r.op === '>&' || r.op === '<&') {
          const t = yield* this.one(r.word); keep(r.fd); if (t === '-') { c.closeFd(r.fd); continue; }
          if (/^\d+$/.test(t)) { const f = c.fds.get(+t); if (!f) { this.why('EBADF', t); undo(); return null; } c.setFd(r.fd, f); continue; }
          name = t; const f = c.open(t, 'w'); keep(1); keep(2); c.setFd(1, f); c.setFd(2, f); continue;
        }
        const f1 = yield* this.fields(r.word); if (f1.length !== 1) { this.say(`${r.word.src}: ambiguous redirect`); undo(); return null; } name = f1[0];
        const how = r.op === '<' ? 'r' : r.op.includes('>>') ? 'a' : 'w';
        if (how === 'w' && this.opts.C && r.op !== '>|' && c.exists(name) && c.stat(name).type === 'file') { this.say(this.zsh ? `file exists: ${name}` : `${name}: cannot overwrite existing file`); undo(); return null; }
        const f = c.open(name, how); keep(r.fd); c.setFd(r.fd, f); if (r.op[0] === '&') { keep(2); c.setFd(2, f); }
      } catch (e) {
        if (!(e instanceof SysErr)) throw e;
        if (this.dash && how0(r) !== 'r') this.say(`cannot create ${name}: ${e.code === 'ENOENT' ? 'Directory nonexistent' : e.message}`); else this.why(e.code, name); undo(); return null;
      }
    }
    return undo;
  }

  // ---- commands
  *command(c, tail = false) {
    if (c.k === 'simple') return yield* this.simple(c, tail);
    this.line = c.line || this.line; yield* this.traps1();
    if (c.k === 'func') { this.funcs.set(c.name, c); return 0; }
    const undo = c.redirs && c.redirs.length ? yield* this.redirect(this.p, c.redirs) : null; if (c.redirs && c.redirs.length && !undo) return 1;
    try { return yield* this['do_' + c.k](c, tail); } finally { if (undo) undo(); }
  }
  *do_brace(c) { return yield* this.run(c.body); }
  *do_sub(c) {
    if (this.jobctl) { const k = this.fork(function* (sh) { return yield* sh.run(c.body); }, { pgid: 0 }); return yield* this.foreground({ procs: [k], pgid: k.pgid, src: c.src }); }
    const k = this.fork(function* (sh) { return yield* sh.run(c.body); }); return yield* this.p.waitFor(k);
  }
  *cond(list) { this.quiet++; try { return yield* this.run(list); } finally { this.quiet--; } }
  *do_if(c) { for (const k of c.clauses) if (!(yield* this.cond(k.cond))) return yield* this.run(k.body); return c.other ? yield* this.run(c.other) : 0; }
  *loop(turn) {
    let code = 0; this.loops++;
    try {
      for (;;) {
        yield { ready: () => true }; yield* this.traps1();
        try { const r = yield* turn(); if (r === null) return code; code = r; }
        catch (e) { if (!(e instanceof Flow) || e.kind !== 'break' && e.kind !== 'continue') throw e; code = 0; if (e.n > 1) { e.n--; throw e; } if (e.kind === 'break') return 0; }
      }
    } finally { this.loops--; }
  }
  *do_while(c) { const sh = this; return yield* this.loop(function* () { const r = yield* sh.cond(c.cond); if (c.until ? !r : r) return null; return yield* sh.run(c.body); }); }
  *do_for(c) { const sh = this, list = c.words ? yield* this.words(c.words) : [...this.params]; let i = 0; return yield* this.loop(function* () { if (i >= list.length) return null; sh.set(c.name, list[i++]); return yield* sh.run(c.body); }); }
  *do_cfor(c) {
    const sh = this, ev = function* (w, d) { const s = (yield* sh.one(w)).trim(); return s ? sh.math(s) : d; }; yield* ev(c.parts[0], 0); let first = true;
    return yield* this.loop(function* () { if (!first) yield* ev(c.parts[2], 0); first = false; if (!(yield* ev(c.parts[1], 1))) return null; return yield* sh.run(c.body); });
  }
  *do_case(c) { const s = yield* this.one(c.word); let code = 0, fall = false; for (const it of c.items) { let hit = fall; for (const w of hit ? [] : it.pats) if (matches(yield* this.pattern(w), s)) { hit = true; break; } if (!hit) continue; code = yield* this.run(it.body); if (!it.fall) return code; fall = true; } return code; }
  *do_arith(c) { try { return this.math(yield* this.one(c.expr)) ? 0 : 1; } catch (e) { if (e instanceof ShErr && e.math) { e.text = this.kind === 'bash' ? '((: ' + e.text : e.text; this.oops(e); return 1; } throw e; } }
  *do_dbrack(c) {
    const t = c.toks; let i = 0; const sh = this;
    const or = function* () { let a = yield* and(); while (t[i] === '||') { i++; const b = yield* and(); a = a || b; } return a; };
    const and = function* () { let a = yield* prim(); while (t[i] === '&&') { i++; const b = yield* prim(); a = a && b; } return a; };
    const prim = function* () {
      const a = t[i++];
      if (a === '!') return !(yield* prim()); if (a === '(') { const v = yield* or(); i++; return v; }
      if (a && a.src && /^-[a-zA-Z]$/.test(a.src) && t[i] && t[i].src !== undefined && !['==', '=', '!=', '=~'].includes(t[i].src)) { const w = yield* sh.one(t[i++]); return testUnary(a.src, w, sh.p, sh); }
      const op = t[i], o = op && (typeof op === 'string' ? op : op.src);
      if (o && /^(==?|!=|=~|<|>|-(eq|ne|lt|le|gt|ge|nt|ot|ef))$/.test(o)) {
        i++; const l = yield* sh.one(a), r = t[i++];
        if (o === '=~') { const src = (yield* sh.pieces(r.parts)).map(x => x.q ? (x.s ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : x.s ?? '').join(''); const m = new RegExp(ere(src)).exec(l); if (sh.zsh) { if (m) { sh.set('MATCH', m[0]); sh.set('match', m.slice(1).map(x => x ?? '')); } } else sh.vars.set('BASH_REMATCH', { v: m ? m.map(x => x ?? '') : [] }); return !!m; }
        if (o === '=' || o === '==') return matches(yield* sh.pattern(r), l); if (o === '!=') return !matches(yield* sh.pattern(r), l);
        const rr = yield* sh.one(r); if (o === '<') return l < rr; if (o === '>') return l > rr;
        if (/^-[engl]/.test(o) && o !== '-nt' && o !== '-ef') return cmpNum(o, sh.math(l), sh.math(rr)); return testFiles(o, l, rr, sh.p);
      }
      return (yield* sh.one(a)) !== '';
    };
    return (yield* or()) ? 0 : 1;
  }
  xtrace(argv) { this.p.err((this.zsh ? `+${this.interactive ? 'zsh' : this.arg0}:${this.line}> ` : '+'.repeat(1 + Math.min(this.depth, 3)) + ' ') + argv.map(a => quoteWord(String(a))).join(' ') + '\n'); }
  *simple(c, tail) {
    this.line = c.line || this.line; yield* this.traps1(); this.sub = null;
    const argv = yield* this.words(c.words), p = this.p;
    if (!argv.length) {
      const undo = c.redirs.length ? yield* this.redirect(p, c.redirs) : null; if (c.redirs.length && !undo) return 1;
      try { for (const a of c.assigns) { yield* this.assign(a); if (this.opts.x && a.word) this.xtrace([a.name + '=' + this.str(a.name)]); } if (c.redirs.length && !c.assigns.length && this.zsh && c.redirs[0].op === '<') { p.out(yield* p.all(0)); } } finally { if (undo) undo(); }
      return this.sub ?? 0;
    }
    if (this.trace && this.trace.words.length < 60) this.trace.words.push({ src: c.src || '', argv: argv.map(String) });
    if (this.opts.x) this.xtrace(argv);
    const name = String(argv[0]), fn = this.funcs.get(name), built = BUILTINS[name] && !(this.dash && NOTDASH.has(name)) && !(!this.zsh && ZSHONLY.has(name)) && !(this.zsh && NOTZSH.has(name));
    if (fn || built) {
      const undo = c.redirs.length ? yield* this.redirect(p, c.redirs) : null; if (c.redirs.length && !undo) return 1;
      const temp = []; for (const a of c.assigns) { temp.push([a.name, this.vars.get(a.name) && { ...this.vars.get(a.name) }]); yield* this.assign(a); this.vars.get(a.name).x = true; this.sync(a.name, this.vars.get(a.name)); }
      let keep = false;
      try { if (fn) return yield* this.call(fn, argv); if (name === 'exec' && argv.length === 1) keep = true; const r = BUILTINS[name].call(this, argv.slice(1), name); return (r && r.next ? yield* r : r) ?? 0; }
      catch (e) { if (e instanceof SysErr) { if (e.code === 'EBADF') this.say(this.zsh ? `write error: ${lower(e.message)}` : `write error: ${e.message}`, name); else this.why(e.code, e.path, name); return 1; } throw e; }
      finally { if (undo && !keep) undo(); for (const [n, e] of temp) { if (e) { this.vars.set(n, e); this.sync(n, e); } else this.unset(n); } }
    }
    const env = this.environ(); for (const a of c.assigns) env[a.name] = yield* this.one(a.word, true);
    if (tail) { const undo = yield* this.redirect(p, c.redirs); if (!undo) return 1; p.env = env; return yield* this.become(p, argv); }
    this.hashed.add(name);
    const sh = this, c1 = p.m.start({ parent: p, pgid: this.jobctl ? 0 : p.pgid, tty: p.tty, cred: p.cred, env, cwd: p.cwd, umask: p.umask, argv, ignored: this.jobctl ? [] : p.ignored, fds: new Map([...p.fds].map(([n, f]) => [n, f.dup()])) });
    let bad = 0; if (c.redirs.length) { const undo = yield* this.redirect(c1, c.redirs); if (!undo) bad = 1; }
    c1.gen = (function* () { if (bad) return 1; return yield* sh.become(c1, argv); })();
    return yield* this.foreground({ procs: [c1], pgid: c1.pgid, src: c.src || argv.join(' ') });
  }
  /** process c turns into the program argv names; the shell's own words when it can't */
  *become(c, argv) {
    const name = argv[0], keep = this.p; this.p = c; let f, bad;
    try {
      f = c.find(name);
      if (f.code) {
        if (f.code === 127 && !name.includes('/') && (c.env.PATH || this.zsh)) this.say(this.zsh ? `command not found: ${name}` : this.dash ? `${name}: not found` : `${name}: command not found`);
        else if (f.why === 'EISDIR') this.say(this.zsh ? `permission denied: ${name}` : this.dash ? `${name}: Permission denied` : `${name}: ${this.old ? 'is' : 'Is'} a directory`);
        else if (this.dash) this.say(`${name}: ${f.why === 'ENOENT' ? 'not found' : new SysErr(f.why).message}`); else this.why(f.why, name);
        return f.code;
      }
      const bang = /^#! *(\S+)/.exec(f.node.data || ''); if (bang) { const cr = /\r/.test(f.node.data.split('\n')[0]), g = c.find(bang[1].replace(/\r$/, '')), i = bang[1].replace(/\r$/, ''); if (g.code || cr) { bad = true; if (this.zsh) this.say(`${name}: bad interpreter: ${i}${cr ? '^M' : ''}: no such file or directory`); else if (this.old) this.say(`${name}: ${i}${cr ? '^M' : ''}: bad interpreter: No such file or directory`); else this.say(`${name}: cannot execute: required file not found`); return this.old ? 126 : 127; } }
    } finally { this.p = keep; }
    return yield* c.image(f.path, f.node, argv);
  }
  *call(fn, argv) {
    if (this.calls.length > 200) { this.say(this.zsh ? `${argv[0]}: maximum nested function level reached; increase FUNCNEST?` : `${argv[0]}: maximum function nesting level exceeded (200)`); throw new Flow('int', 1); }
    const params = this.params, loops = this.loops; this.params = argv.slice(1).map(String); this.locals.push(new Map()); this.calls.push(argv[0]); this.loops = 0;
    try { yield { ready: () => true }; return yield* this.command(fn.body); } catch (e) { if (e instanceof Flow && e.kind === 'return') return e.n; throw e; }
    finally { this.params = params; this.loops = loops; this.calls.pop(); for (const [k, e] of this.locals.pop()) { if (e) { this.vars.set(k, e); this.sync(k, e); } else { this.vars.delete(k); delete this.p.env[k]; } } }
  }

  // ---- the prompt
  prompt(t = this.str(this.zsh ? 'PROMPT' : 'PS1') || this.str('PS1')) {
    const home = this.str('HOME'), pwd = this.str('PWD'), short = pwd === home ? '~' : pwd.startsWith(home + '/') ? '~' + pwd.slice(home.length) : pwd, root = this.p.cred.uid === 0, host = this.p.m.hostname, user = this.p.user;
    if (this.zsh) return t.replace(/%[FKfk](?:\{[^}]*\})?|%[BbUu]|%[{}]/g, '').replace(/%(-?\d*)([nmM~d/#?%c1Dt*])/g, (m, n, c) => ({ n: user, m: host.split('.')[0], M: host, '~': n ? short.split('/').slice(-n).join('/') || '/' : short, d: pwd, '/': pwd, c: basename(short), '#': root ? '#' : '%', '?': String(this.last), '%': '%' }[c] ?? m));
    return t.replace(/\\\[[\s\S]*?\\\]/g, '').replace(/\\(?:e|033)\[[\d;]*m/g, '').replace(/\\([uhHwWs$vn\\])/g, (m, c) => ({ u: user, h: host.split('.')[0], H: host, w: short, W: basename(short), s: this.arg0.replace(/^-/, ''), $: root ? '#' : '$', v: this.old ? '3.2' : '5.2', n: '\n', '\\': '\\' }[c]));
  }
  /** !! and friends. Returns the line, or null after an error */
  recall(line) {
    if (this.dash || !/!|^\^/.test(line)) return line;
    const h = this.history, last = h[h.length - 1] ?? ''; let used = false, bad = null, inq = false;
    if (/^\^[^^]+\^[^^]*\^?$/.test(line)) { const [, a, b] = line.split('^'); if (!last.includes(a)) { bad = ':s' + line; } else { line = last.replace(a, b); used = true; } }
    else line = line.replace(/'|\\!|!(!|\$|\*|-?\d+|[A-Za-z][^\s;|&"']*|\?[^?\s]+\??)/g, (m, w) => {
      if (m === "'") { inq = !inq; return m; } if (inq || !w) return m; let e;
      if (w === '!') e = last; else if (w === '$') e = last.split(/\s+/).pop(); else if (w === '*') e = last.split(/\s+/).slice(1).join(' '); else if (/^-\d/.test(w)) e = h[h.length + +w]; else if (/^\d/.test(w)) e = h[+w - 1]; else e = [...h].reverse().find(x => w[0] === '?' ? x.includes(w.replace(/\?/g, '')) : x.startsWith(w));
      if (e === undefined) { bad = m; return m; } used = true; return e;
    });
    if (bad) { this.p.err(this.zsh ? `zsh: event not found: ${bad.slice(1)}\n` : `${this.arg0}: ${bad}: event not found\n`); return null; }
    if (used) this.p.out(line + '\n'); return line;
  }
  *interact() {
    const p = this.p, tty = p.tty; this.interactive = true; this.jobctl = true;
    for (const s of ['TERM', 'TSTP', 'TTIN', 'TTOU', 'QUIT']) p.ignored.add(s);
    p.handlers.INT = () => { this.int = true; }; p.signalled = true;
    if (tty.shell) this.outer = tty.shell; tty.shell = this; tty.fg = p.gkey;
    p.onEnd = () => { if (tty.shell === this) tty.shell = this.outer || null; };
    for (;;) {
      tty.fg = p.gkey; tty.shell = this; this.notify();
      let text = '', more = null;
      for (;;) {
        this.int = false;
        const pr = more ? (this.zsh ? more.map(x => ({ cursh: 'cursh' }[x] || x)).join(' ') + '> ' : this.str('PS2') || '> ') : this.prompt();
        const s = yield* tty.line(p, pr, { shell: this, more: !!more, wake: () => this.int || this.zsh && !more && this.news() });
        if (s === undefined) { if (this.int) { this.int = false; this.last = 130; text = ''; more = null; if (this.zsh) tty.trace = null; break; } this.notify(); continue; }
        if (s === null) {
          if (more) { this.line = 1; this.parseSay(new ShErr({ more: true, ctx: more })); this.last = this.zsh ? 1 : 2; text = ''; break; }
          this.look(); if (this.jobs.some(j => j.state === 'stopped') && !this.warned) { this.warned = true; p.err(this.zsh ? 'zsh: you have suspended jobs.\n' : 'There are stopped jobs.\n'); continue; }
          if (!this.zsh) p.err('exit\n'); yield* this.hangup(); return this.last;
        }
        const line = s.replace(/\n$/, '');
        if (!more) { const r = this.recall(line); if (r === null) { this.last = 1; text = ''; break; } text = r + '\n'; } else text += line + '\n';
        try { const ps = new Parser(text, { kind: this.kind, aliases: this.aliases, comments: !this.zsh || this.opts.interactivecomments }); ps.strictDocs = true; while (ps.next()); more = null; break; }
        catch (e) { if (!(e instanceof ShErr)) throw e; if (e.more) { more = e.ctx.length ? e.ctx : ['']; continue; } this.remember(text); this.line = 1; this.last = this.parseSay(e); text = ''; break; }
      }
      if (!text.trim()) continue;
      this.remember(text); this.notify(); this.line = 1;
      this.trace = tty.trace = { line: text.replace(/\n$/, ''), words: [], pipes: [], depth: this.depth }; tty.sends++;
      const ps = new Parser(text, { kind: this.kind, aliases: this.aliases, comments: !this.zsh || this.opts.interactivecomments });
      try { let n; while ((n = ps.next())) yield* this.top(n); this.warned = false; }
      catch (e) { if (e instanceof Flow) { this.last = e.n ?? this.last; this.loops = 0; this.quiet = 0; } else if (e instanceof Exit) { if (!this.zsh && !this.asked) { /* bash says exit itself */ } yield* this.hangup(); return e.code; } else throw e; }
      if (tty.trace) tty.trace.code = this.last;
      if (!tty.fresh && this.zsh) tty.put('%\n', 'prompt');                       // zsh marks output that didn't end its line
      else if (!tty.fresh) tty.glue = true;
    }
  }
  remember(text) { const t = text.replace(/\n+$/, ''); if (!t.trim() || /^ /.test(t) && !this.zsh && this.str('HISTCONTROL').includes('space')) return; this.history.push(t); if (this.p.tty) this.p.tty.history = this.history; }
  *hangup() { for (const j of this.jobs) for (const c of j.procs) if (!c.status && !c.orphan) { c.signal('HUP'); c.signal('CONT'); } if (this.traps.EXIT) { const t = this.traps.EXIT; this.traps.EXIT = null; yield* this.source(t); } }

  /** what Tab offers: { from, list, word }: replace from there with one of the list */
  complete(line) {
    const m = /(?:[^\s;|&<>("'\\]|\\.|"[^"]*"?|'[^']*'?)*$/.exec(line), raw = m[0], from = line.length - raw.length;
    const q = raw[0] === '"' || raw[0] === "'" ? raw[0] : '', word = raw.replace(/^["']/, '').replace(/\\(.)/g, '$1'), before = line.slice(0, from).trim();
    const first = !before || /[;|&(]$/.test(before) || /(^|[;|&]\s*)sudo$/.test(before);
    let list = [];
    if (/^\$\w*$/.test(word)) list = [...this.vars.keys()].filter(k => k.startsWith(word.slice(1))).map(k => ({ text: '$' + k, show: '$' + k, end: ' ' }));
    else if (first && !word.includes('/')) {
      const s = new Set([...Object.keys(BUILTINS).filter(b => !(!this.zsh && ZSHONLY.has(b))), ...this.funcs.keys(), ...this.aliases.keys()]);
      for (const d of this.str('PATH').split(':')) { try { for (const n of this.p.readdir(d || '.')) if (this.p.stat(d + '/' + n).mode & 0o111) s.add(n); } catch { /* not there */ } }
      list = [...s].filter(n => n.startsWith(word)).map(n => ({ text: n, show: n, end: ' ' }));
    }
    if (!list.length) {
      const i = word.lastIndexOf('/'), dir = i < 0 ? '' : word.slice(0, i + 1), tail = word.slice(i + 1), real = dir.replace(/^~(?=\/)/, this.str('HOME'));
      const onlyDirs = /(?:^|\s)(cd|rmdir)$/.test(before); let l = []; try { l = this.p.readdir(real || '.'); } catch { /* nothing there */ }
      for (const n of l) if (n.startsWith(tail) && (tail[0] === '.' || n[0] !== '.')) { const d = this.p.isDir(real + n); if (onlyDirs && !d) continue; const t = dir + n; list.push({ text: q ? q + t + (d ? '/' : q) : t.replace(/[\s'"\\$&;|<>()*?[\]#!`{}]/g, '\\$&') + (d ? '/' : ''), show: n + (d ? '/' : ''), end: d ? '' : ' ' }); }
    }
    list.sort((a, b) => a.show < b.show ? -1 : 1);
    let common = list.length ? list[0].text : ''; for (const x of list) while (!x.text.startsWith(common)) common = common.slice(0, -1);
    return { from, list, common, raw };
  }
}
const how0 = r => r.op === '<' ? 'r' : 'w';
const ere = s => s.replace(/\[:(\w+):\]/g, (m, n) => ({ alpha: 'A-Za-z', digit: '0-9', alnum: 'A-Za-z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', punct: '!-\\/:-@\\[-`{-~' }[n] || m));

// ------------------------------------------------------------------ test, printf, echo: also programs in /bin

export const cmpNum = (o, a, b) => ({ '-eq': a === b, '-ne': a !== b, '-lt': a < b, '-le': a <= b, '-gt': a > b, '-ge': a >= b }[o]);
export function testFiles(o, a, b, p) { const g = x => { try { return p.stat(x); } catch { return null; } }, x = g(a), y = g(b); if (o === '-ef') return !!x && x === y; if (o === '-nt') return !!x && (!y || x.mtime > y.mtime); return !!y && (!x || x.mtime < y.mtime); }
export function testUnary(o, w, p, sh) {
  if (o === '-z') return w === ''; if (o === '-n') return w !== ''; if (o === '-t') return p.isTty(+w);
  if (o === '-v') return sh ? sh.get(w) !== undefined : false; if (o === '-o') return !!(sh && sh.opts[LONGOPT[w] || w]);
  let n; try { n = o === '-L' || o === '-h' ? p.lstat(w) : p.stat(w); } catch { return false; }
  const may = k => p.m.fs.may(n, p.cred, k);
  switch (o) { case '-e': case '-a': return true; case '-f': return n.type === 'file'; case '-d': return n.type === 'dir'; case '-L': case '-h': return n.type === 'link'; case '-s': return p.m.fs.size(n) > 0; case '-r': return may(4); case '-w': return may(2); case '-x': return may(1); case '-O': return n.uid === p.cred.uid; case '-c': return n.type === 'dev'; case '-p': case '-b': case '-S': return false; }
  return false;
}
/** the [ command: returns { v } or { err } */
export function test(a, p, sh) {
  const un = /^-[abcdefghknoprstuvwxzGLNOS]$/, bi = /^(=|==|!=|<|>|-eq|-ne|-lt|-le|-gt|-ge|-nt|-ot|-ef)$/, zsh = sh && sh.zsh;
  const bin = (l, o, r) => {
    if (/^-(eq|ne|lt|le|gt|ge)$/.test(o)) { const n = [l, r].map(x => { if (zsh && /^[A-Za-z_]\w*$/.test(x)) { return +sh.math(x); } if (!/^\s*[-+]?\d+\s*$/.test(x)) throw { err: zsh ? `integer expression expected: ${x}` : sh && sh.dash ? `Illegal number: ${x}` : `${x}: integer expression expected` }; return +x; }); return cmpNum(o, ...n); }
    if (o === '=' || o === '==') return l === r; if (o === '!=') return l !== r; if (o === '<') return l < r; if (o === '>') return l > r; return testFiles(o, l, r, p);
  };
  const go = a => {
    if (a.length === 0) return false; if (a.length === 1) return a[0] !== '';
    if (a.length === 2) { if (a[0] === '!') return !go(a.slice(1)); if (un.test(a[0])) return testUnary(a[0], a[1], p, sh); throw { err: zsh ? `parse error: condition expected: ${a[0]}` : sh && sh.dash ? `${a[0]}: unexpected operator` : `${a[0]}: unary operator expected` }; }
    if (a.length === 3 && bi.test(a[1])) return bin(a[0], a[1], a[2]);
    for (const op of ['-o', '-a']) { let d = 0; for (let i = a.length - 2; i > 0; i--) { if (a[i] === ')') d++; else if (a[i] === '(') d--; else if (!d && a[i] === op) { const l = go(a.slice(0, i)), r = go(a.slice(i + 1)); return op === '-o' ? l || r : l && r; } } }
    if (a[0] === '!') return !go(a.slice(1)); if (a[0] === '(' && a[a.length - 1] === ')') return go(a.slice(1, -1));
    throw { err: a.length === 3 ? (zsh ? `condition expected: ${a[1]}` : `${a[1]}: binary operator expected`) : 'too many arguments' };
  };
  try { return { v: go(a) }; } catch (e) { if (e.err) return e; throw e; }
}
/** printf: { out, errs, code } */
export function printf(fmt, args, o = {}) {
  let out = '', i = 0, stop = false; const errs = [], bsd = o.bsd;
  const num = s => { if (s === undefined || s === '') return 0; if (/^["']/.test(s)) return s.codePointAt(1) || 0; const t = s.trim(); if (/^[-+]?0[xX][0-9a-fA-F]+$/.test(t)) return parseInt(t, 16); if (/^[-+]?0[0-7]+$/.test(t)) return parseInt(t, 8); if (/^[-+]?\d+$/.test(t)) return +t; errs.push(`${s}: invalid number`); return parseInt(t, 10) || 0; };
  const flo = s => { if (s === undefined || s === '') return 0; const v = Number(s); if (v === v) return v; errs.push(`${s}: invalid number`); return parseFloat(s) || 0; };
  const f = fmt.replace(/\\(?:x([0-9a-fA-F]{1,2})|([0-7]{1,3})|([abfnrtv\\"'eE]))/g, (m, x, oct, c) => x ? String.fromCharCode(parseInt(x, 16)) : oct ? String.fromCharCode(parseInt(oct, 8)) : ansi('\\' + c));
  do {
    const at = i;
    for (let k = 0; k < f.length && !stop; k++) {
      if (f[k] !== '%') { out += f[k]; continue; }
      const m = /^%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d*))?([a-zA-Z%])/.exec(f.slice(k)); if (!m) { errs.push('`' + f.slice(k + 1, k + 2) + "': invalid format character"); stop = true; break; }
      k += m[0].length - 1; const c = m[4]; if (c === '%') { out += '%'; continue; }
      let fl = m[1], w = m[2] === '*' ? num(args[i++]) : +(m[2] || 0), pr = m[3] === '*' ? num(args[i++]) : m[3] === undefined ? null : +m[3]; if (w < 0) { fl += '-'; w = -w; }
      let s, a = args[i++], neg = '';
      const sign = n => n < 0 || Object.is(n, -0) ? '-' : fl.includes('+') ? '+' : fl.includes(' ') ? ' ' : '';
      if (c === 's') { s = a ?? ''; if (pr != null) s = [...s].slice(0, pr).join(''); } else if (c === 'b') { s = ansi(a ?? ''); const e = s.indexOf('\\c'); if (e >= 0) { s = s.slice(0, e); stop = true; } } else if (c === 'c') s = (a ?? '').slice(0, 1); else if (c === 'q') s = quoteWord(a ?? '');
      else if ('di'.includes(c)) { const n = num(a); neg = sign(n); s = String(Math.abs(n)); if (pr != null) s = s.padStart(pr, '0'); } else if (c === 'u') s = String(num(a)); else if (c === 'x') s = (fl.includes('#') ? '0x' : '') + num(a).toString(16); else if (c === 'X') s = num(a).toString(16).toUpperCase(); else if (c === 'o') s = (fl.includes('#') ? '0' : '') + num(a).toString(8);
      else if ('fF'.includes(c)) { const n = flo(a); neg = sign(n); s = Math.abs(n).toFixed(pr ?? 6); } else if ('eE'.includes(c)) { const n = flo(a); neg = sign(n); s = Math.abs(n).toExponential(pr ?? 6).replace(/e([-+])(\d)$/, 'e$10$2'); if (c === 'E') s = s.toUpperCase(); }
      else if ('gG'.includes(c)) { const n = flo(a); neg = sign(n); s = gfmt(Math.abs(n), pr ?? 6); } else { errs.push(`\`${c}': invalid format character`); stop = true; break; }
      const len = [...(neg + s)].length;
      if (len < w) { if (fl.includes('-')) s = neg + s + ' '.repeat(w - len); else if (fl.includes('0') && !'sbcq'.includes(c) && pr == null || fl.includes('0') && 'fFeEgG'.includes(c)) s = neg + '0'.repeat(w - len) + s; else s = ' '.repeat(w - len) + neg + s; } else s = neg + s;
      out += s;
    }
    if (i === at) break;
  } while (i < args.length && !stop);
  return { out, errs, code: errs.length ? 1 : 0, bsd };
}
/** %g */
export function gfmt(n, p = 6) {
  if (n === 0) return '0'; if (!isFinite(n)) return n > 0 ? 'inf' : n < 0 ? '-inf' : 'nan'; p = p || 1;
  const e = +n.toExponential(p - 1).split('e')[1];
  if (e < -4 || e >= p) return n.toExponential(p - 1).replace(/\.?0+e/, 'e').replace(/e([-+])(\d)$/, 'e$10$2');
  const s = n.toFixed(Math.max(0, p - 1 - e)); return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

const LONGOPT = { errexit: 'e', nounset: 'u', xtrace: 'x', noglob: 'f', noexec: 'n', noclobber: 'C', allexport: 'a', verbose: 'v', monitor: 'm' };
const NOTDASH = new Set(['source', 'declare', 'typeset', 'let', 'shopt', 'pushd', 'popd', 'dirs', 'mapfile', 'readarray', 'history', 'disown']);
const ZSHONLY = new Set(['setopt', 'unsetopt', 'autoload', 'compinit', 'which', 'where', 'whence', 'zstyle', 'bindkey', 'rehash', 'print']);
const NOTZSH = new Set(['shopt', 'mapfile', 'readarray']);

// ------------------------------------------------------------------ builtins. `this` is the shell

export const BUILTINS = {
  ':'() { return 0; }, true() { return 0; }, false() { return 1; },
  echo(a) {
    let n = false, e = this.zsh || this.dash || this.kind === 'sh', i = 0;
    if (!(this.kind === 'sh' && this.p.bsd)) for (; i < a.length; i++) { const m = (this.dash ? /^-(n)$/ : /^-([neE]+)$/).exec(a[i]); if (!m) break; for (const c of m[1]) if (c === 'n') n = true; else e = c === 'e'; }
    let s = a.slice(i).join(' '); if (e) { const k = s.indexOf('\\c'); if (k >= 0) { s = s.slice(0, k); n = true; } s = ansi(s.replace(/\\(?=[1-9])/g, '\\\\')); }
    this.p.out(s + (n ? '' : '\n')); return 0;
  },
  printf(a) {
    if (a[0] === '-v' && !this.dash) { const r = printf(a[2] ?? '', a.slice(3)); this.set(a[1], r.out); return r.code; }
    if (a[0] === '--') a = a.slice(1);
    if (!a.length) { if (this.zsh) this.say('not enough arguments', 'printf'); else this.p.err(this.dash ? 'sh: printf: usage: printf format [arg ...]\n' : 'printf: usage: printf [-v var] format [arguments]\n'); return this.zsh ? 1 : 2; }
    const r = printf(a[0], a.slice(1).map(String)); if (!this.zsh) for (const e of r.errs) this.say(e, 'printf'); else for (const e of r.errs) this.say(`bad math expression: ${e}`, 'printf'); this.p.out(r.out); return r.code;
  },
  print(a) { let nl = '\n', l = false; while (a[0] && /^-[rnlP-]/.test(a[0])) { const o = a.shift(); if (o.includes('n')) nl = ''; if (o.includes('l')) l = true; if (o.includes('P')) a = a.map(x => this.prompt(x)); if (o === '--') break; } this.p.out(a.join(l ? '\n' : ' ') + nl); return 0; },
  '['(a) { if (a[a.length - 1] !== ']') { this.say(this.zsh ? "']' expected" : "missing `]'", this.zsh ? '' : '['); return 2; } return BUILTINS.test.call(this, a.slice(0, -1), '['); },
  test(a, name) { const r = test(a.map(String), this.p, this); if (r.err) { this.say(r.err, name); return 2; } return r.v ? 0 : 1; },
  cd(a) {
    a = a.map(String); let phys = false; while (a[0] === '-P' || a[0] === '-L' || a[0] === '--') phys = a.shift() === '-P';
    if (a.length > 1) { this.say(this.zsh ? `string not in pwd: ${a[0]}` : 'too many arguments', 'cd'); return 1; }
    let to = a[0] ?? this.str('HOME'), show = false; if (to === '' ) return 0; if (to === '-') { to = this.str('OLDPWD'); if (!to) { if (this.zsh) to = this.str('PWD'); else { this.say('OLDPWD not set', 'cd'); return 1; } } show = true; }
    const cdp = this.str('CDPATH'); if (cdp && !/^\.{0,2}\//.test(to)) for (const d of cdp.split(':')) if (d && this.p.isDir(d + '/' + to)) { to = d + '/' + to; show = true; break; }
    const pwd = this.str('PWD') || this.p.cwd, path = normal(join(pwd, to));
    let n; try { n = this.p.stat(this.p.exists(path) ? path : to); } catch (e) { this.why(e.code, to, 'cd'); return this.dash ? 2 : 1; }
    if (n.type !== 'dir') { this.why('ENOTDIR', to, 'cd'); return 1; } if (!this.p.m.fs.may(n, this.p.cred, 1)) { this.why('EACCES', to, 'cd'); return 1; }
    this.p.cwd = this.p.m.fs.realpath(path, this.p.o()); this.set('OLDPWD', pwd, { x: true }); this.set('PWD', phys ? this.p.cwd : path, { x: true });
    const home = this.str('HOME'); if (show) this.p.out((this.zsh && path.startsWith(home) ? '~' + path.slice(home.length) : path) + '\n'); return 0;
  },
  pwd(a) { this.p.out((a[0] === '-P' ? this.p.cwd : this.str('PWD')) + '\n'); return 0; },
  export(a) {
    if (!a.length || a[0] === '-p') { for (const [k, e] of [...this.vars].sort((x, y) => x[0] < y[0] ? -1 : 1)) if (e.x) this.p.out(this.zsh ? `export ${k}=${quoteWord(e.v)}\n` : this.dash ? `export ${k}='${e.v}'\n` : `declare -x ${k}="${e.v}"\n`); return 0; }
    if (a[0] === '-n') { for (const n of a.slice(1)) this.set(n, undefined, { x: false }); return 0; }
    let code = 0; for (const w of a) { const s = String(w), m = /^([A-Za-z_]\w*)(?:(\+?)=([\s\S]*))?$/.exec(s); if (!m) { this.say(this.zsh ? `not an identifier: ${s.split('=')[0]}` : this.dash ? `${s}: bad variable name` : `\`${s}': not a valid identifier`, 'export'); code = 1; continue; } this.set(m[1], m[3] === undefined ? undefined : m[2] ? this.str(m[1]) + m[3] : m[3], { x: true }); } return code;
  },
  readonly(a) { for (const w of a) { const m = /^(\w+)(?:=([\s\S]*))?$/.exec(String(w)); if (m) this.set(m[1], w.list || m[2], { ro: true }); } return 0; },
  local(a, name) {
    if (!this.locals.length && name === 'local') { if (this.zsh) return BUILTINS.declare.call(this, a, name); this.say('can only be used in a function', 'local'); return 1; } return BUILTINS.declare.call(this, a, 'local');
  },
  declare(a, name) {
    const o = {}, rest = []; for (const w of a) { if (typeof w === 'string' && /^[-+][a-zA-Z]+$/.test(w) && !rest.length) for (const c of w.slice(1)) o[c] = w[0] === '-'; else rest.push(w); }
    if (o.f || o.F) { for (const n of rest.length ? rest : this.funcs.keys()) { const f = this.funcs.get(n); if (!f) return 1; this.p.out((o.F ? `declare -f ${n}` : f.text) + '\n'); } return 0; }
    if (o.p || !rest.length) { const ns = rest.length ? rest : [...this.vars.keys()].sort(); for (const n of ns) { const e = this.vars.get(n); if (!e) { this.say(`${n}: not found`, name); return 1; } this.p.out(`declare -${e.x ? 'x' : Array.isArray(e.v) ? 'a' : '-'} ${n}=${Array.isArray(e.v) ? '(' + e.v.map((x, i) => `[${i}]="${x}"`).join(' ') + ')' : `"${e.v}"`}\n`); } return 0; }
    if (o.A && this.old) { this.say('-A: invalid option', name); this.p.err('declare: usage: declare [-afFirtx] [-p] [name[=value] ...]\n'); return 2; }
    const loc = this.locals[this.locals.length - 1];
    for (const w of rest) {
      const m = /^([A-Za-z_]\w*)(?:(\+?)=([\s\S]*))?$/.exec(String(w)); if (!m) { this.say(`\`${w}': not a valid identifier`, name); return 1; }
      if (loc && !o.g && !loc.has(m[1])) { const e = this.vars.get(m[1]); if (e && e.ro) throw new ShErr({ ro: m[1] }); loc.set(m[1], e ? { ...e } : null); this.vars.delete(m[1]); this.vars.set(m[1], { v: o.a || o.A ? [] : '', x: e && e.x }); }
      if (o.i) { if (!this.vars.has(m[1])) this.vars.set(m[1], { v: '' }); this.vars.get(m[1]).int = true; }
      this.set(m[1], w.list || (m[3] ?? (o.a && !this.vars.has(m[1]) ? [] : undefined)), { x: o.x ? true : undefined, ro: o.r });
    }
    return 0;
  },
  unset(a) { let f = false; for (const n of a) { if (n === '-f') { f = true; continue; } if (n === '-v') continue; const m = /^(\w+)\[(.+)\]$/.exec(n); if (m) { const v = [...[].concat(this.get(m[1]) ?? [])]; v.splice(this.math(m[2]), 1); this.set(m[1], v); } else if (f || !this.vars.has(n)) this.funcs.delete(n); else this.unset(n); } return 0; },
  set(a) {
    if (!a.length) { for (const [k, e] of [...this.vars].sort((x, y) => x[0] < y[0] ? -1 : 1)) this.p.out(`${k}=${Array.isArray(e.v) ? '(' + e.v.map(quoteWord).join(' ') + ')' : quoteWord(e.v)}\n`); return 0; }
    for (let i = 0; i < a.length; i++) {
      const w = a[i]; if (w === '--') { this.params = a.slice(i + 1); return 0; } if (!/^[-+]./.test(w)) { this.params = a.slice(i); return 0; }
      const on = w[0] === '-';
      for (const c of w.slice(1)) {
        if (c === 'o') { const n = a[++i]; if (n === undefined) { for (const k of ['allexport', 'errexit', 'noclobber', 'noexec', 'noglob', 'nounset', 'pipefail', 'xtrace']) this.p.out(`${k.padEnd(15)}\t${this.opts[LONGOPT[k] || k] ? 'on' : 'off'}\n`); return 0; } if (n === 'pipefail' && this.dash || !LONGOPT[n] && !['pipefail', 'emacs', 'vi', 'posix', 'ignoreeof', 'interactivecomments', 'histexpand'].includes(n)) { this.say(this.zsh ? `no such option: ${n}` : this.dash ? `Illegal option -o ${n}` : `${n}: invalid option name`, 'set'); if (this.dash) throw new Exit(2); return this.zsh ? 1 : 2; } this.opts[LONGOPT[n] || n] = on; } else if ('euxfnCavmhbkptBEHPT'.includes(c)) this.opts[c] = on; else { this.say(this.zsh ? `bad option: -${c}` : `-${c}: invalid option`, 'set'); return this.zsh ? 1 : 2; }
      }
    }
    return 0;
  },
  setopt(a) { for (const n of a) { const k = n.toLowerCase().replace(/_/g, ''), no = /^no(?!match)/.test(k), b = no ? k.slice(2) : k; if (k === 'nonomatch') this.opts.nonomatch = true; else if (b === 'nullglob') this.opts.nullglob = !no; else if (b === 'globdots') this.opts.dotglob = !no; else this.opts[LONGOPT[b] || b] = !no; } return 0; },
  unsetopt(a) { for (const n of a) { const k = n.toLowerCase().replace(/_/g, ''); if (k === 'nomatch') this.opts.nonomatch = true; else this.opts[LONGOPT[k] || k] = false; } return 0; },
  shopt(a) { const on = a[0] === '-s', off = a[0] === '-u'; if (!on && !off) { for (const n of ['dotglob', 'globstar', 'lastpipe', 'nullglob']) if (!a.length || a.includes(n)) this.p.out(`${n.padEnd(15)}\t${this.opts[n] ? 'on' : 'off'}\n`); return 0; } for (const n of a.slice(1)) { if (!['dotglob', 'nullglob', 'extglob', 'failglob', 'nocaseglob', 'expand_aliases', 'checkwinsize', 'histappend', ...(this.old ? [] : ['globstar', 'lastpipe', 'inherit_errexit'])].includes(n)) { this.say(`${n}: invalid shell option name`, 'shopt'); return 1; } this.opts[n] = on; } return 0; },
  autoload() { return 0; }, compinit() { return 0; }, zstyle() { return 0; }, bindkey() { return 0; }, rehash() { this.hashed.clear(); return 0; }, ulimit() { this.p.out('unlimited\n'); return 0; },
  hash(a) { if (a[0] === '-r') this.hashed.clear(); return 0; }, let(a) { let v = 0; for (const e of a) v = this.math(String(e)); return v ? 0 : 1; },
  shift(a) { const n = a.length ? this.math(a[0]) : 1; if (n > this.params.length) { if (this.zsh) this.say('shift count must be <= $#', 'shift'); return 1; } this.params = this.params.slice(n); return 0; },
  break(a) { if (this.loops) throw new Flow('break', Math.min(+(a[0] ?? 1), this.loops)); this.say(this.zsh ? 'not in while, until, select, or repeat loop' : "only meaningful in a `for', `while', or `until' loop", 'break'); return this.zsh ? 1 : 0; }, continue(a) { if (this.loops) throw new Flow('continue', Math.min(+(a[0] ?? 1), this.loops)); return 0; },
  return(a) { const n = a.length ? this.math(a[0]) & 255 : this.last; if (!this.calls.length && !this.sourcing && !this.zsh) { this.say("can only `return' from a function or sourced script", 'return'); return 1; } throw new Flow('return', n); },
  exit(a) {
    if (this.interactive && !this.forked) { this.look(); if (this.jobs.some(j => j.state === 'stopped') && !this.warned) { this.warned = true; this.p.err(this.zsh ? 'zsh: you have suspended jobs.\n' : 'exit\nThere are stopped jobs.\n'); return 1; } if (!this.zsh) this.p.err(this.login ? 'logout\n' : 'exit\n'); }
    if (a.length && !/^-?\d+$/.test(a[0]) && !this.zsh) { this.say(`${a[0]}: numeric argument required`, 'exit'); throw new Exit(this.old ? 255 : 2); } throw new Exit(a.length ? this.math(a[0]) & 255 : this.last);
  },
  *eval(a) { return yield* this.source(a.join(' ')); },
  *source(a, name) {
    if (!a.length) { this.say(this.zsh ? 'not enough arguments' : 'filename argument required', name); return this.zsh ? 1 : 2; } let f = a[0];
    if (!f.includes('/')) { if (!(this.zsh && this.p.exists(f))) for (const d of this.str('PATH').split(':')) if (this.p.exists(d + '/' + f)) { f = d + '/' + f; break; } }
    let text; try { text = this.p.read(f); } catch (e) { if (this.zsh || this.dash) this.why(e.code, a[0], name); else this.say(`${a[0]}: ${e.message}`); return this.zsh ? 127 : 1; }
    const params = this.params, was = this.sourcing, inter = this.interactive, arg0 = this.arg0; if (a.length > 1) this.params = a.slice(1); this.sourcing = true; if (inter) { this.interactive = false; this.arg0 = f; }
    try { return yield* this.source(text, { aliases: inter }); } catch (e) { if (e instanceof Flow && e.kind === 'return') return e.n; if (e instanceof ShErr) return this.oops(e); throw e; } finally { this.params = a.length > 1 ? params : this.params; this.sourcing = was; this.interactive = inter; this.arg0 = arg0; }
  },
  *exec(a) { if (!a.length) return 0; if (a[0] === '-a') a = a.slice(2); const f = this.p.find(a[0]); if (f.code) { yield* this.become(this.p, a); if (!this.interactive) throw new Exit(f.code); return f.code; } this.p.env = this.environ(); this.p.handlers = {}; this.p.ignored = new Set(); throw new Exit(yield* this.become(this.p, a)); },
  *command(a) {
    if (a[0] === '-v' || a[0] === '-V') { const V = a[0] === '-V'; if (V) return BUILTINS.type.call(this, a.slice(1), 'type'); let code = 1; for (const n of a.slice(1)) { const s = this.aliases.has(n) && this.interactive ? `alias ${n}=${quoteWord(this.aliases.get(n))}` : this.funcs.has(n) || KEYWORDS.has(n) || this.has(n) ? n : this.p.find(n).path; if (s) { this.p.out(s + '\n'); code = 0; } } return this.old || this.zsh ? code : code ? 1 : 0; }
    if (a[0] === '-p') a = a.slice(1); if (!a.length) return 0; const b = BUILTINS[a[0]]; if (b && this.has(a[0])) { const r = b.call(this, a.slice(1), a[0]); return (r && r.next ? yield* r : r) ?? 0; }
    return yield* this.external(a);
  },
  *builtin(a) { const b = BUILTINS[a[0]]; if (!b) { this.say(this.zsh ? `no such builtin: ${a[0]}` : `${a[0]}: not a shell builtin`, this.zsh ? '' : 'builtin'); return 1; } const r = b.call(this, a.slice(1), a[0]); return (r && r.next ? yield* r : r) ?? 0; },
  type(a, cmd = 'type') {
    let all = false, t = false, pth = false; while (/^-[atpPf]+$/.test(a[0] || '')) { const o = a.shift(); if (o.includes('a')) all = true; if (o.includes('t')) t = true; if (/[pP]/.test(o)) pth = true; }
    const which = cmd === 'which', bare = cmd === 'whence'; let code = 0;
    for (const n of a) {
      const hit = [], f = this.p.find(n);
      if (this.aliases.has(n)) hit.push(['alias', which ? `${n}: aliased to ${this.aliases.get(n)}` : bare ? this.aliases.get(n) : this.zsh ? `${n} is an alias for ${this.aliases.get(n)}` : `${n} is aliased to \`${this.aliases.get(n)}'`]);
      if (KEYWORDS.has(n)) hit.push(['keyword', which ? `${n}: shell reserved word` : bare ? n : this.zsh ? `${n} is a reserved word` : `${n} is a shell keyword`]);
      if (this.funcs.has(n)) hit.push(['function', which ? this.funcs.get(n).text : bare ? n : this.zsh ? `${n} is a shell function` : `${n} is a function\n${this.funcs.get(n).text}`]);
      if (this.has(n)) hit.push(['builtin', which ? `${n}: shell built-in command` : bare ? n : `${n} is a shell builtin`]);
      if (all) { const old = this.p.env.PATH; for (const d of this.str('PATH').split(':')) { this.p.env.PATH = d; const g = this.p.find(n); if (g.path && !g.code && !n.includes('/')) hit.push(['file', which || bare ? g.path : `${n} is ${g.path}`, g.path]); } this.p.env.PATH = old; } else if (!f.code) hit.push(['file', which || bare ? f.path : !this.zsh && !this.dash && this.hashed.has(n) ? `${n} is hashed (${f.path})` : `${n} is ${f.path}`, f.path]);
      if (!hit.length) { code = 1; if (t) continue; if (this.zsh) { if (!bare) this.p.out(`${n} not found\n`); } else if (this.dash) { this.p.out(`${n}: not found\n`); code = 127; } else this.say(`${n}: not found`, 'type'); continue; }
      for (const h of all ? hit : [hit[0]]) this.p.out((t ? h[0] : pth ? h[2] || '' : h[1]) + '\n');
    }
    return code;
  },
  which(a) { return BUILTINS.type.call(this, a, 'which'); }, where(a) { return BUILTINS.type.call(this, ['-a', ...a], 'which'); }, whence(a) { const v = a[0] === '-v'; return BUILTINS.type.call(this, v ? a.slice(1) : a, v ? 'type' : 'whence'); },
  alias(a) {
    if (!a.length) { for (const [k, v] of [...this.aliases].sort((x, y) => x[0] < y[0] ? -1 : 1)) this.p.out(`${this.zsh ? '' : 'alias '}${k}=${this.zsh ? quoteWord(v) : `'${v}'`}\n`); return 0; }
    let code = 0; for (const w of a) { const i = w.indexOf('='); if (i > 0) this.aliases.set(w.slice(0, i), w.slice(i + 1)); else if (this.aliases.has(w)) this.p.out(`${this.zsh ? '' : 'alias '}${w}=${this.zsh ? quoteWord(this.aliases.get(w)) : `'${this.aliases.get(w)}'`}\n`); else { if (!this.zsh) this.say(`${w}: not found`, 'alias'); code = 1; } } return code;
  },
  unalias(a) { if (a[0] === '-a') { this.aliases.clear(); return 0; } let code = 0; for (const w of a) if (!this.aliases.delete(w)) { this.say(this.zsh ? `no such hash table element: ${w}` : `${w}: not found`, 'unalias'); code = 1; } return code; },
  jobs(a) { this.look(); for (const j of this.jobs) { const l = this.jobLine(j, { pid: a[0] === '-l' }); if (a[0] === '-p') this.p.out((j.pgid ?? j.procs[0].pid) + '\n'); else this.p.out(l + '\n'); } const dead = this.jobs.filter(j => j.procs.every(c => c.status)); for (const j of dead) for (const c of j.procs) c.reap(); this.jobs = this.jobs.filter(j => !dead.includes(j)); return 0; },
  *fg(a) { if (!this.jobctl) { this.say(this.zsh ? 'no job control in this shell.' : 'no job control', 'fg'); return 1; } this.look(); const j = this.jobFor(a[0]); if (!j) { this.say(a[0] ? (this.zsh ? `${a[0]}: no such job` : `${a[0]}: no such job`) : this.zsh ? 'no current job' : 'current: no such job', 'fg'); return 1; } if (this.zsh) this.p.out(this.jobLine(j, { word: j.state === 'stopped' ? 'continued' : 'running' }) + '\n'); else this.p.out(j.src + '\n'); j.state = 'running'; this.recent = [j, ...this.recent.filter(x => x !== j)]; if (this.p.tty) this.p.tty.fg = this.p.m.id + ':' + j.pgid; for (const c of j.procs) c.signal('CONT'); return yield* this.foreground(j); },
  bg(a) { if (!this.jobctl) { this.say(this.zsh ? 'no job control in this shell.' : 'no job control', 'bg'); return 1; } this.look(); const j = this.jobFor(a[0]); if (!j) { this.say(a[0] ? `${a[0]}: no such job` : this.zsh ? 'no current job' : 'current: no such job', 'bg'); return 1; } if (j.state !== 'stopped') { this.say(this.zsh ? 'job already in background' : `job ${j.id} already in background`, 'bg'); return this.zsh ? 1 : 0; } const l = this.jobLine(j, { word: 'continued' }); j.state = 'running'; for (const c of j.procs) c.signal('CONT'); this.p.out(this.zsh ? l + '\n' : `[${j.id}]${this.mark(j)} ${j.src} &\n`); return 0; },
  disown(a) { const j = this.jobFor(a.filter(x => x !== '-h')[0]); if (!j) { this.say(this.zsh ? 'no current job' : 'current: no such job', 'disown'); return 1; } for (const c of j.procs) c.orphan = true; if (a[0] !== '-h') this.jobs = this.jobs.filter(x => x !== j); return 0; },
  *wait(a) {
    const until = function* (sh, ok) { if (!ok()) yield { ready: () => ok() || sh.due.length || sh.dying || sh.int, what: 'wait' }; if (sh.int) { sh.int = false; sh.stop(); } if (sh.due.length) { const s = sh.due[0]; yield* sh.traps1(); return 128 + SIGNALS[sh.p.os][s]; } if (sh.dying) yield* sh.traps1(); return null; };
    if (!a.length) { const r = yield* until(this, () => this.jobs.every(j => j.state === 'stopped' || j.procs.every(c => c.status))); if (r != null) return r; if (this.jobctl) this.notify(); else for (const j of this.jobs) for (const c of j.procs) { if (c.status) c.reap(); } this.jobs = this.jobs.filter(j => !j.procs.every(c => c.status)); return 0; }
    let code = 0; for (const s of a) { const j = this.jobFor(s); if (!j) { const d = (this.done || {})[s]; if (d != null) { code = d; continue; } this.say(s[0] === '%' ? `${s}: no such job` : this.zsh ? `pid ${s} is not a child of this shell` : `pid ${s} is not a child of this shell`, 'wait'); code = 127; continue; } const c = s[0] === '%' ? j.procs[j.procs.length - 1] : j.procs.find(q => q.pid === +s); const r = yield* until(this, () => c.status); if (r != null) return r; code = c.code; (this.done ||= {})[c.pid] = code; if (j.procs.every(q => q.status)) { for (const q of j.procs) q.reap(); this.jobs = this.jobs.filter(x => x !== j); } } return code;
  },
  kill(a) {
    const S = SIGNALS[this.p.os]; let sig = 'TERM', code = 0; a = [...a];
    if (a[0] === '-l') { if (a[1]) { const n = +a[1] > 128 ? +a[1] - 128 : +a[1]; this.p.out((Object.keys(S).find(k => S[k] === n) || S[a[1].replace(/^SIG/, '')]) + '\n'); return 0; } if (this.zsh) this.p.out(Object.keys(S).join(' ') + '\n'); else { const e = Object.entries(S); let s = ''; e.forEach(([k, n], i) => { s += `${String(n).padStart(2)}) SIG${k}` + (i % 4 === 3 || i === e.length - 1 ? '\n' : '\t'); }); this.p.out(s); } return 0; }
    if (a[0] === '--') a.shift(); else if (/^-./.test(a[0] || '')) { let s = a.shift().slice(1); if (s === 's' || s === 'n') s = a.shift() || ''; const k = s.toUpperCase().replace(/^SIG/, ''); if (/^\d+$/.test(s)) { sig = s === '0' ? '0' : Object.keys(S).find(x => S[x] === +s); } else sig = k in S ? k : null; if (!sig) { if (this.zsh) { this.p.err(`kill: unknown signal: SIG${k}\nkill: type kill -l for a list of signals\n`); } else this.say(`${s}: invalid signal specification`, 'kill'); return 1; } }
    if (!a.length) { this.p.err(this.zsh ? 'kill: not enough arguments\n' : 'kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n'); return this.zsh ? 1 : 2; }
    for (const t of a) {
      let ps; if (t[0] === '%') { const j = this.jobFor(t); if (!j) { this.say(`${t}: no such job`, 'kill'); code = 1; continue; } ps = j.procs.filter(c => !c.status); if (sig !== 'STOP' && sig !== 'CONT' && j.state === 'stopped' && sig !== '0') for (const c of ps) c.signal('CONT'); } else if (!/^-?\d+$/.test(t)) { this.say(this.zsh ? `illegal pid: ${t}` : `${t}: arguments must be process or job IDs`, 'kill'); code = 1; continue; }
      else if (+t < 0) ps = [...this.p.m.procs.values()].filter(c => c.pgid === -t && !c.status); else { const c = this.p.m.procs.get(+t); ps = c && !(c.status) ? [c] : []; }
      if (!ps.length) { this.say(this.zsh ? `kill ${t} failed: no such process` : this.dash ? 'No such process' : `(${t}) - No such process`, 'kill'); code = 1; continue; }
      for (const c of ps) { if (this.p.cred.uid !== 0 && c.cred.uid !== this.p.cred.uid) { this.say(this.zsh ? `kill ${t} failed: operation not permitted` : this.dash ? 'Operation not permitted' : `(${t}) - Operation not permitted`, 'kill'); code = 1; } else if (sig !== '0') c.signal(sig); }
    }
    return code;
  },
  trap(a) {
    if (!a.length || a[0] === '-p') { for (const [s, t] of Object.entries(this.traps)) if (t != null) this.p.out(`trap -- ${quoteWord(t)} ${s === 'EXIT' || this.zsh || this.old && false ? s : 'SIG' + s}\n`); return 0; }
    if (a[0] === '--') a = a.slice(1); let act = a[0], sigs = a.slice(1); if (!sigs.length) { sigs = [act]; act = '-'; }
    for (let s of sigs) {
      s = String(s).toUpperCase().replace(/^SIG/, ''); if (s === '0') s = 'EXIT'; if (/^\d+$/.test(s)) s = Object.keys(SIGNALS[this.p.os]).find(k => SIGNALS[this.p.os][k] === +s); if (!s || s !== 'EXIT' && s !== 'ERR' && s !== 'DEBUG' && !(s in SIGNALS[this.p.os])) { this.say(this.zsh ? `undefined signal: ${s}` : `${s}: invalid signal specification`, 'trap'); return 1; }
      if (act === '-') { delete this.traps[s]; delete this.p.handlers[s]; this.p.ignored.delete(s); } else if (act === '') { this.traps[s] = ''; this.p.ignored.add(s); delete this.p.handlers[s]; } else { this.traps[s] = act; if (s in SIGNALS[this.p.os]) { this.p.ignored.delete(s); this.p.handlers[s] = () => this.due.push(s); } }
      if (s === 'EXIT' && act !== '-' && !this.zsh) for (const k of ['INT', 'TERM', 'HUP']) if (!this.p.handlers[k] && !this.p.ignored.has(k)) this.p.handlers[k] = () => { this.dying = k; };
    }
    return 0;
  },
  *read(a) {
    let raw = false, prompt = '', silent = false, n = null, d = '\n', arr = null, tmo = null; const names = [], p = this.p;
    for (let i = 0; i < a.length; i++) { const w = a[i]; if (/^-[a-zA-Z]/.test(w) && !names.length) { for (let k = 1; k < w.length; k++) { const c = w[k], arg = () => { const r = w.slice(k + 1) || (w.length === k + 1 ? a[++i] : ''); k = w.length; return r ?? ''; }; if (c === 'r') raw = true; else if (c === 's') silent = true; else if (c === 'p' && !this.zsh) prompt = arg(); else if (c === 'n' || c === 'N' || c === 'k' || c === 'q') { n = c === 'q' ? 1 : +arg() || 1; if (c === 'q') silent = false; } else if (c === 'd') d = arg() || '\0'; else if (c === 'a' || c === 'A') arr = arg(); else if (c === 't') tmo = +arg(); else if (c === 'e' || c === 'i') { /* line editing: always on here */ } else { this.say(this.zsh ? `bad option: -${c}` : `-${c}: invalid option`, 'read'); return this.zsh ? 1 : 2; } } } else names.push(w); }
    if (this.zsh && names[0] && names[0].includes('?')) { const i = names[0].indexOf('?'); prompt = names[0].slice(i + 1); names[0] = names[0].slice(0, i) || 'REPLY'; }
    const f = p.fds.get(0); if (!f) return 1; const tty = p.isTty(0) ? p.tty : null; if (prompt && tty) p.err(prompt); let s = '';
    if (tty && silent) tty.echo = false;
    if (n != null) { while (s.length < n) { const c = yield* f.read(p, 1); if (!c) break; s += c; } if (tty) { tty.lines.length = 0; } } else if (d !== '\n') { for (;;) { const c = yield* f.read(p, 1); if (!c) { if (!s) s = null; else s = [s]; break; } if (c === d) break; s += c; } } else s = yield* f.readLine(p);
    if (tty) tty.echo = true; if (this.int) yield* this.traps1();
    let eof = s === null || Array.isArray(s); if (Array.isArray(s)) s = s[0]; s = s ?? ''; if (d === '\n' && n == null) { if (!s.endsWith('\n')) eof = true; else s = s.slice(0, -1); }
    if (!raw) { while (/(?:^|[^\\])(?:\\\\)*\\$/.test(s) && !eof) { const m = yield* f.readLine(p); s = s.slice(0, -1) + (m ?? '').replace(/\n$/, ''); if (m === null) break; } }
    const ifs = this.vars.has('IFS') ? this.str('IFS') : ' \t\n', ws = [...ifs].filter(c => /\s/.test(c)).join(''), isW = c => c !== undefined && ws.includes(c) && ws !== '', un = x => raw ? x : x.replace(/\\([\s\S])/g, '$1');
    if (!names.length && !arr) { this.set('REPLY', un(this.zsh ? s.replace(/^[ \t]+|[ \t]+$/g, '') : s)); return eof ? 1 : 0; }
    let i = 0, e = s.length; while (isW(s[i])) i++; while (e > i && isW(s[e - 1])) e--; s = s.slice(i, e); const cut = () => { let k = 0; while (k < s.length && !ifs.includes(s[k])) k += !raw && s[k] === '\\' ? 2 : 1; const w = s.slice(0, k); let j = k; while (isW(s[j])) j++; if (j < s.length && ifs.includes(s[j]) && !isW(s[j])) { j++; while (isW(s[j])) j++; } s = s.slice(j); return w; };
    if (arr) { const l = []; while (s) l.push(un(cut())); this.set(arr, l); return eof ? 1 : 0; }
    names.forEach((k, x) => { if (x < names.length - 1) this.set(k, un(cut())); else this.set(k, un(s)); }); return eof ? 1 : 0;
  },
  *mapfile(a) { if (this.old) { this.say('mapfile: command not found'); return 127; } let t = false, d = '\n', name = 'MAPFILE'; for (let i = 0; i < a.length; i++) if (a[i] === '-t') t = true; else if (a[i] === '-d') d = a[++i] || '\0'; else name = a[i]; const s = yield* this.p.all(0), l = s.split(d); if (l[l.length - 1] === '') l.pop(); this.set(name, l.map(x => t ? x : x + d)); return 0; },
  readarray(a) { return BUILTINS.mapfile.call(this, a); },
  getopts(a) {
    const [spec, name, ...rest] = a, args = rest.length ? rest : this.params; let ind = +(this.str('OPTIND') || 1); if (this.optind !== ind) this.optpos = 1; const quiet = spec[0] === ':'; const w = args[ind - 1];
    const done = () => { this.set(name, '?'); this.set('OPTIND', String(ind)); this.optind = ind; return 1; }; if (w === undefined || !/^-./.test(w)) return done(); if (w === '--') { ind++; return done(); }
    const c = w[this.optpos], i = spec.indexOf(c, quiet ? 1 : 0); this.optpos++; let end = this.optpos >= w.length; this.vars.delete('OPTARG');
    if (c === ':' || i < 0) { if (quiet) this.set('OPTARG', c); else this.zsh ? this.say(`bad option: -${c}`, '') : this.p.err(`${this.arg0}: illegal option -- ${c}\n`); this.set(name, '?'); }
    else if (spec[i + 1] === ':') { let v = w.slice(this.optpos); if (v === '') { ind++; v = args[ind - 1]; } end = true; if (v === undefined) { if (quiet) { this.set('OPTARG', c); this.set(name, ':'); } else { this.p.err(`${this.arg0}: option requires an argument -- ${c}\n`); this.set(name, '?'); } } else { this.set('OPTARG', v); this.set(name, c); } } else this.set(name, c);
    if (end) { ind++; this.optpos = 1; } this.set('OPTIND', String(ind)); this.optind = ind; return 0;
  },
  history(a) { const h = this.history; if (a[0] === '-c') { h.length = 0; return 0; } let from = this.zsh ? Math.max(0, h.length - 16) : 0; if (a[0] && /^-?\d+$/.test(a[0])) from = this.zsh ? (+a[0] < 0 ? h.length + +a[0] : +a[0] - 1) : h.length - +a[0]; h.forEach((l, i) => { if (i >= from) this.p.out(`${String(i + 1).padStart(5)}  ${this.zsh ? l.replace(/\n/g, '\\n') : l}\n`); }); return 0; },
  umask(a) { if (!a.length) this.p.out(String(this.p.umask.toString(8)).padStart(this.zsh ? 3 : 4, '0') + '\n'); else this.p.umask = parseInt(a[0], 8) & 0o777; return 0; },
  times() { this.p.out('0m0.010s 0m0.012s\n0m0.020s 0m0.031s\n'); return 0; },
  dirs() { this.p.out([this.str('PWD'), ...this.dirs].map(d => d.replace(new RegExp('^' + this.str('HOME') + '(?=/|$)'), '~')).join(' ') + '\n'); return 0; },
  pushd(a) { const from = this.str('PWD'); if (!a.length) { if (!this.dirs.length) { this.say('no other directory', 'pushd'); return 1; } const t = this.dirs.shift(); if (BUILTINS.cd.call(this, [t])) return 1; this.dirs.unshift(from); } else { if (BUILTINS.cd.call(this, a)) return 1; this.dirs.unshift(from); } return BUILTINS.dirs.call(this); },
  popd() { if (!this.dirs.length) { this.say(this.zsh ? 'directory stack empty' : 'directory stack empty', 'popd'); return 1; } if (BUILTINS.cd.call(this, [this.dirs.shift()])) return 1; return BUILTINS.dirs.call(this); },
};
BUILTINS['.'] = BUILTINS.source; BUILTINS.typeset = BUILTINS.declare;
Shell.prototype.has = function (n) { return n in BUILTINS && Object.prototype.hasOwnProperty.call(BUILTINS, n) && !(this.dash && NOTDASH.has(n)) && !(!this.zsh && ZSHONLY.has(n)) && !(this.zsh && NOTZSH.has(n)); };
Shell.prototype.external = function* (argv) {
  const p = this.p, sh = this, c = p.m.start({ parent: p, pgid: this.jobctl ? 0 : p.pgid, tty: p.tty, cred: p.cred, env: this.environ(), cwd: p.cwd, umask: p.umask, argv, ignored: this.jobctl ? [] : p.ignored, fds: new Map([...p.fds].map(([n, f]) => [n, f.dup()])) });
  c.gen = sh.become(c, argv); return yield* this.foreground({ procs: [c], pgid: c.pgid, src: argv.join(' ') });
};

// ------------------------------------------------------------------ the programs /bin/zsh, /bin/bash and /bin/sh

export function shellProgram(kind) {
  return function* (p) {
    const a = p.args.map(String), o = {}; let cmd = null, login = /^-/.test(p.argv[0]), force = false, i = 0; const set = [];
    for (; i < a.length; i++) {
      const w = a[i]; if (w === '--version') { p.out(kind === 'zsh' ? `zsh 5.9 (${p.bsd ? 'arm64-apple-darwin25.0' : 'aarch64-unknown-linux-gnu'})\n` : p.bsd ? 'GNU bash, version 3.2.57(1)-release (arm64-apple-darwin25)\nCopyright (C) 2007 Free Software Foundation, Inc.\n' : 'GNU bash, version 5.2.37(1)-release (aarch64-unknown-linux-gnu)\nCopyright (C) 2022 Free Software Foundation, Inc.\n'); return 0; }
      if (w === '--') { i++; break; } if (w === '--login') { login = true; continue; } if (/^--/.test(w)) continue; if (!/^[-+]./.test(w)) break;
      let stop = false; for (const c of w.slice(1)) { if (c === 'c') { cmd = true; } else if (c === 'l') login = true; else if (c === 'i') force = true; else if (c === 's') stop = true; else if (c === 'o') set.push(w[0] + 'o', a[++i]); else set.push(w[0] + c); } if (stop) { i++; break; }
    }
    const rest = a.slice(i); let text = null, arg0 = p.argv[0];
    if (cmd) { if (!rest.length) { p.err(`${arg0}: ${kind === 'zsh' ? 'string expected after -c' : '-c: option requires an argument'}\n`); return kind === 'zsh' ? 1 : 2; } text = rest.shift(); if (rest.length) arg0 = rest.shift(); }
    else if (rest.length) {
      arg0 = rest.shift(); let path = arg0; const sayAs = kind === 'zsh' ? 'zsh' : p.argv[0];
      try { text = p.read(path); if (/\0/.test(text.slice(0, 80))) { p.err(`${path}: ${path}: cannot execute binary file\n`); return 126; } } catch (e) { p.err(kind === 'zsh' ? `zsh: can't open input file: ${path}\n` : kind === 'sh' && !p.bsd ? `sh: 0: cannot open ${path}: No such file\n` : `${sayAs}: ${path}: ${e.message}\n`); return e.code === 'EISDIR' ? 126 : 127; }
    }
    p.title = null; if (kind !== 'zsh' && p.fds.size && /^(bash|sh)$/.test(p.name) === false) p.name0 = kind;
    const sh = new Shell(p, kind, { arg0: kind === 'zsh' && text === null ? 'zsh' : arg0 }); sh.params = rest; sh.cflag = !!cmd; if (set.length) BUILTINS.set.call(sh, set);
    if (!sh.vars.has('PATH')) { sh.set('PATH', '/usr/bin:/bin'); sh.vars.get('PATH').x = false; }
    const rc = function* (f) { if (!p.exists(f)) return; const inter = sh.interactive, z = sh.arg0; sh.arg0 = f; try { yield* sh.source(p.read(f), { aliases: true }); } catch (e) { if (e instanceof Exit) throw e; sh.caught(e); } sh.interactive = inter; sh.arg0 = z; };
    return yield* sh.main(function* () {
      const home = sh.str('HOME'), inter = text === null && (force || p.isTty(0));
      if (kind === 'zsh') { yield* rc(home + '/.zshenv'); if (login) { yield* rc(home + '/.zprofile'); } if (inter) { sh.vars.set('PROMPT', { v: '%n@%m %1~ %# ' }); yield* rc(home + '/.zshrc'); } } else if (login) { yield* rc('/etc/profile'); for (const f of ['.bash_profile', '.bash_login', '.profile']) if (p.exists(home + '/' + f)) { yield* rc(home + '/' + f); break; } } else if (inter && kind === 'bash') { sh.vars.set('PS1', { v: '\\s-\\v\\$ ' }); yield* rc(home + '/.bashrc'); }
      if (inter) { sh.login = login; if (kind !== 'zsh' && !sh.vars.has('PS1')) sh.vars.set('PS1', { v: kind === 'sh' && !p.bsd ? (p.cred.uid ? '$ ' : '# ') : '\\s-\\v\\$ ' }); const h = home + (kind === 'zsh' ? '/.zsh_history' : '/.bash_history'); if (p.exists(h)) { try { sh.history = p.read(h).split('\n').filter(Boolean); p.tty.history = sh.history; } catch { /* no history then */ } } return yield* sh.interact(); }
      if (text === null) text = yield* p.all(0);
      return yield* sh.source(text);
    });
  };
}
