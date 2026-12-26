// A very small sh: enough for git hooks and for one-line pipes in the pretend Terminal. No DOM, no real processes.
//
//   runSh(text, { args, vars, cmd })  ->  { code, out, err }     cmd(name, args, stdin) -> { code, out, err }
//   hasOps(line)                      does this line use |, &&, ||, ; or $( )?
//
// It knows: comments, quotes, $name $1 $? $( ), > >> 2>/dev/null >&2, | && || ; !, if / elif / else / fi,
// for / do / done, name=value, set -e, exit, and the small tools below (grep, head, tail, wc, sort, test).
// Like the real sh, a script goes on after a command that failed, and its own exit status is the last command's.

class Exit { constructor(code) { this.code = code; } }
export class ShError extends Error {}
const KEY = new Set(['if', 'then', 'elif', 'else', 'fi', 'for', 'do', 'done', 'in', '!']);

function tokens(src) {
  const out = []; let i = 0, w = null;
  const add = (s, q, sub) => { (w = w || []).push({ s, q, sub }); };
  const end = () => { if (w) out.push({ w }); w = null; };
  const close = at => { let d = 1, j = at; while (j < src.length && d) { if (src[j] === '(') d++; else if (src[j] === ')') d--; j++; } if (d) throw new ShError('a $( is opened but never closed'); return j; };
  while (i < src.length) {
    const c = src[i];
    if (c === "'") { const e = src.indexOf("'", i + 1); if (e < 0) throw new ShError("a ' quote is opened but never closed"); add(src.slice(i + 1, e), "'"); i = e + 1; continue; }
    if (c === '"') {
      let j = i + 1, s = ''; add('', '"');
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\' && /["\\$`]/.test(src[j + 1])) { add(s, '"'); s = ''; add(src[j + 1], "'"); j += 2; }
        else if (src[j] === '$' && src[j + 1] === '(') { add(s, '"'); s = ''; const e = close(j + 2); add(src.slice(j + 2, e - 1), '"', true); j = e; }
        else s += src[j++];
      }
      if (j >= src.length) throw new ShError('a " quote is opened but never closed');
      add(s, '"'); i = j + 1; continue;
    }
    if (c === '\\') { if (src[i + 1] === '\n') { i += 2; continue; } add(src[i + 1] || '', "'"); i += 2; continue; }
    if (c === '$' && src[i + 1] === '(') { const e = close(i + 2); add(src.slice(i + 2, e - 1), '', true); i = e; continue; }
    if (c === '#' && !w) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '\n') { end(); out.push({ op: '\n' }); i++; continue; }
    if (/\s/.test(c)) { end(); i++; continue; }
    const op = /^(?:[012]?>&[12]|[12]?>>?|&&|\|\||[|;<&()])/.exec(src.slice(i));
    if (op && !(w && /^\d/.test(op[0]))) { end(); out.push({ op: op[0] }); i += op[0].length; continue; }
    if (c === '$') { const m = /^\$(\w+|\{\w+\}|[?#@])/.exec(src.slice(i)); if (m) { add(m[0], ''); i += m[0].length; continue; } }
    add(c, ''); i++;
  }
  end(); out.push({ op: '\n' });
  return out;
}
export function hasOps(line) {
  let t; try { t = tokens(line); } catch { return false; }
  return t.some((x, k) => (x.op && !/^\d?>>?$/.test(x.op) && k < t.length - 1) || (x.w && x.w.some(p => p.sub)));
}

function parse(toks) {
  let k = 0;
  const plain = t => (t && t.w && t.w.every(p => !p.q && !p.sub) ? t.w.map(p => p.s).join('') : null);
  const skip = () => { while (toks[k] && (toks[k].op === '\n' || toks[k].op === ';')) k++; };
  const want = word => { skip(); if (plain(toks[k]) !== word) throw new ShError(`syntax error: expected "${word}"${toks[k] && plain(toks[k]) ? ` near "${plain(toks[k])}"` : ' before the end'}`); k++; };
  function list(stops) {
    const out = [];
    for (;;) {
      skip();
      if (k >= toks.length) { if (stops.length) throw new ShError(`syntax error: the script ends before "${stops[stops.length - 1]}"`); return out; }
      if (stops.includes(plain(toks[k]))) return out;
      let left = pipe();
      while (toks[k] && (toks[k].op === '&&' || toks[k].op === '||')) { const op = toks[k++].op; while (toks[k] && toks[k].op === '\n') k++; left = { op, a: left, b: pipe() }; }
      if (toks[k] && !['\n', ';'].includes(toks[k].op)) throw new ShError(`syntax error near "${toks[k].op || plain(toks[k])}"`);
      out.push(left);
    }
  }
  function pipe() {
    let not = false; if (plain(toks[k]) === '!') { not = true; k++; }
    const all = [command()];
    while (toks[k] && toks[k].op === '|') { k++; while (toks[k] && toks[k].op === '\n') k++; all.push(command()); }
    return { pipe: all, not };
  }
  function command() {
    const word = plain(toks[k]);
    if (word === 'if') {
      k++; const arms = []; let other = null, test = list(['then']); want('then');
      for (;;) {
        const body = list(['elif', 'else', 'fi']); arms.push([test, body]);
        const s = plain(toks[k]); k++;
        if (s === 'elif') { test = list(['then']); want('then'); continue; }
        if (s === 'else') { other = list(['fi']); k++; }
        return { arms, other };
      }
    }
    if (word === 'for') {
      const name = plain(toks[k + 1]); k += 2; want('in'); const items = [];
      while (toks[k] && toks[k].w) items.push(toks[k++].w);
      want('do'); const body = list(['done']); k++;
      return { each: name, items, body };
    }
    if (word && KEY.has(word)) throw new ShError(`syntax error near unexpected "${word}"`);
    const cmd = { words: [], redir: [] };
    for (;;) {
      const t = toks[k];
      if (t && t.w) { cmd.words.push(t.w); k++; continue; }
      if (t && t.op && /[<>]/.test(t.op)) { k++; if (/&/.test(t.op)) cmd.redir.push([t.op]); else { if (!toks[k] || !toks[k].w) throw new ShError(`syntax error: ${t.op} needs a file name after it`); cmd.redir.push([t.op, toks[k++].w]); } continue; }
      break;
    }
    if (!cmd.words.length && !cmd.redir.length) throw new ShError(`syntax error near "${toks[k] && toks[k].op === '\n' ? 'the end of the line' : (toks[k] || {}).op || 'the end'}"`);
    return cmd;
  }
  return list([]);
}

/** a grep pattern as a JavaScript one: without -E, the signs + ? | ( ) { } are ordinary letters */
function grepRe(pat, ext, i) {
  let p = pat;
  if (!ext) p = p.replace(/\\?[+?|(){}]/g, m => (m[0] === '\\' ? m[1] : '\\' + m));
  p = p.replace(/\[\[:space:\]\]/g, '\\s').replace(/\[\[:digit:\]\]/g, '\\d').replace(/\[:alnum:\]/g, 'A-Za-z0-9').replace(/\[:alpha:\]/g, 'A-Za-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:space:\]/g, '\\s');
  try { return new RegExp(p, i ? 'i' : ''); } catch { throw new ShError(`grep: can't read the pattern ${pat}`); }
}
const ls = t => (t === '' ? [] : String(t).replace(/\n$/, '').split('\n'));
const done = (code, out = '', err = '') => ({ code, out, err });
const TOOLS = {
  true: () => done(0), ':': () => done(0), false: () => done(1),
  echo: a => done(0, (a[0] === '-n' ? a.slice(1).join(' ') : a.join(' ') + '\n')),
  printf: a => done(0, String(a[0] || '').replace(/\\n/g, '\n').replace(/%s/g, () => a[1] ?? '')),
  grep(a, stdin, read) {
    const f = new Set(), pos = []; let pat = null;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === '-e') pat = a[++i]; else if (a[i] === '--') { pos.push(...a.slice(i + 1)); break; }
      else if (/^-[a-zA-Z]+$/.test(a[i])) [...a[i].slice(1)].forEach(c => f.add(c)); else pos.push(a[i]);
    }
    if (pat == null) pat = pos.shift();
    if (pat == null) return done(2, '', 'usage: grep [-E] [-q] [-v] [-i] pattern [file ...]\n');
    const re = f.has('F') ? { test: s => s.includes(pat) } : grepRe(pat, f.has('E'), f.has('i')), out = []; let n = 0;
    for (const file of pos.length ? pos : [null]) {
      const text = file == null ? stdin || '' : read(file);
      if (text == null) return done(2, '', `grep: ${file}: No such file or directory\n`);
      ls(text).forEach((l, k) => { if (re.test(l) !== f.has('v')) { n++; out.push((pos.length > 1 && !f.has('h') ? file + ':' : '') + (f.has('n') ? k + 1 + ':' : '') + (f.has('o') && !f.has('v') && re.exec ? (re.exec(l) || [''])[0] : l)); } });
    }
    return done(n ? 0 : 1, f.has('q') ? '' : f.has('c') ? n + '\n' : out.map(l => l + '\n').join(''));
  },
  head: (a, s, read) => part(a, s, read, (l, n) => l.slice(0, n)),
  tail: (a, s, read) => part(a, s, read, (l, n) => l.slice(-n)),
  sort: (a, s, read) => done(0, ls(a[0] && a[0][0] !== '-' ? read(a[0]) ?? '' : s || '').sort().map(l => l + '\n').join('')),
  uniq: (a, s) => done(0, ls(s || '').filter((l, k, all) => l !== all[k - 1]).map(l => l + '\n').join('')),
  wc: (a, s, read) => { const f = a.find(x => x[0] !== '-'), t = f ? read(f) ?? '' : s || ''; return done(0, (a.includes('-c') ? t.length : ls(t).length) + '\n'); },
  test(a) {
    const [x, op, y] = a;
    if (a[0] === '!') { const r = TOOLS.test(a.slice(1)); return done(r.code ? 0 : 1); }
    if (a.length === 2) { const v = op; return done((x === '-z' ? !v : x === '-n' ? !!v : x === '-f' || x === '-e' ? TOOLS.read(v) != null : false) ? 0 : 1); }
    if (a.length < 2) return done(x ? 0 : 1);
    const yes = op === '=' || op === '==' ? x === y : op === '!=' ? x !== y : op === '-eq' ? +x === +y : op === '-ne' ? +x !== +y : op === '-gt' ? +x > +y : op === '-lt' ? +x < +y : op === '-ge' ? +x >= +y : op === '-le' ? +x <= +y : null;
    return yes === null ? done(2, '', `[: ${op}: unknown test\n`) : done(yes ? 0 : 1);
  },
};
function part(a, s, read, cut) {
  let n = 10; const pos = [];
  for (let i = 0; i < a.length; i++) { const m = /^-n?(\d+)$/.exec(a[i]); if (m) n = +m[1]; else if (a[i] === '-n') n = +a[++i]; else pos.push(a[i]); }
  const t = pos[0] ? read(pos[0]) : s || '';
  return t == null ? done(1, '', `${pos[0]}: No such file or directory\n`) : done(0, cut(ls(t), n).map(l => l + '\n').join(''));
}

export function runSh(text, { args = [], vars = {}, cmd, read = () => null, write = () => {}, strict = false } = {}) {
  const env = { ...vars }; let setE = strict, last = 0, steps = 0, out = '', err = '';
  const expandVar = m => { const n = m.replace(/[${}]/g, ''); return n === '?' ? String(last) : n === '#' ? String(args.length) : n === '@' ? args.join(' ') : /^\d+$/.test(n) ? args[+n - 1] ?? '' : env[n] ?? ''; };
  function sub(src) { const keep = [out, err]; out = ''; try { exec(parse(tokens(src)), false); } catch (e) { if (!(e instanceof Exit)) throw e; last = e.code; } const got = out; out = keep[0]; return got.replace(/\n+$/, ''); }
  function expand(word) {                                       // one written word -> none, one or several real ones
    let cur = '', any = false; const res = [];
    for (const p of word) {
      if (p.q === "'") { cur += p.s; any = true; continue; }
      const v = p.sub ? sub(p.s) : p.s.replace(/\$(\w+|\{\w+\}|[?#@])/g, expandVar);
      if (p.q || (!p.sub && p.s[0] !== '$')) { cur += v; any = any || !!p.q || v !== ''; continue; }
      const bits = v.split(/\s+/);                              // an unquoted $x is cut at its spaces
      bits.forEach((b, k) => { if (k) { if (any) res.push(cur); cur = ''; any = false; } if (b) { cur += b; any = true; } });
    }
    if (any) res.push(cur);
    return res;
  }
  function one(c, stdin) {
    if (++steps > 4000) throw new ShError('this script goes on for ever');
    if (c.arms) { for (const [t, body] of c.arms) { exec(t, true); if (last === 0) { last = 0; exec(body, false); return done(last); } } last = 0; if (c.other) exec(c.other, false); return done(last); }
    if (c.each) { last = 0; for (const x of c.items.flatMap(expand)) { env[c.each] = x; exec(c.body, false); } return done(last); }
    let ws = c.words;
    const isSet = w => w.length && !w[0].q && !w[0].sub && /^[A-Za-z_]$/.test(w[0].s) && /^[A-Za-z_]\w*=/.test(w.map(p => (p.q || p.sub ? '\0' : p.s)).join(''));
    while (ws.length && isSet(ws[0])) {
      const flat = ws[0], eq = flat.findIndex(p => !p.q && p.s === '='); last = 0;
      env[flat.slice(0, eq).map(p => p.s).join('')] = flat.slice(eq + 1).map(p => (p.q === "'" ? p.s : p.sub ? sub(p.s) : p.s.replace(/\$(\w+|\{\w+\}|[?#@])/g, expandVar))).join('');
      ws = ws.slice(1);
      if (!ws.length) return done(last);
    }
    const a = ws.flatMap(expand), name = a.shift();
    for (const [op, f] of c.redir) if (op === '<') { stdin = read(expand(f)[0]); if (stdin == null) return done(1, '', `sh: ${expand(f)[0]}: No such file or directory\n`); }
    let r;
    if (name === undefined) r = done(0);
    else if (name === 'exit') throw new Exit(a.length ? +a[0] : last);
    else if (name === 'set') { if (/^-\w*e/.test(a[0] || '')) setE = true; if (a[0] === '+e') setE = false; r = done(0); }
    else if (name === '[') { if (a.pop() !== ']') throw new ShError('[ needs a ] at the end, with a space before it'); TOOLS.read = read; r = TOOLS.test(a); }
    else if (TOOLS[name] && name !== 'read') { TOOLS.read = read; r = TOOLS[name](a, stdin, read); }
    else r = cmd(name, a, stdin);
    for (const [op, f] of c.redir) {
      if (op === '<') continue;
      if (op === '>&2' || op === '1>&2') { r = done(r.code, '', r.err + r.out); continue; }
      if (op === '2>&1') { r = done(r.code, r.out + r.err, ''); continue; }
      const to = expand(f)[0], two = op[0] === '2', body = two ? r.err : r.out;
      if (to !== '/dev/null') write(to, body, op.endsWith('>>'));
      r = two ? done(r.code, r.out, '') : done(r.code, '', r.err);
    }
    return r;
  }
  function pipe(p, tested) {
    let stdin, r;
    p.pipe.forEach((c, k) => {
      if (p.pipe.length > 1 && (c.arms || c.each)) throw new ShError('this little sh keeps if and for out of pipes');
      r = one(c, stdin); err += r.err; stdin = r.out;
      if (k === p.pipe.length - 1) out += r.out;
    });
    last = p.not ? (r.code ? 0 : 1) : r.code;
    if (setE && last && !tested && !p.not) throw new Exit(last);
  }
  function node(n, tested) {
    if (n.pipe) return pipe(n, tested);
    node(n.a, true);
    if ((n.op === '&&') === (last === 0)) node(n.b, tested);
  }
  function exec(stmts, tested) { for (const s of stmts) node(s, tested); }
  try { exec(parse(tokens(text)), false); }
  catch (e) {
    if (e instanceof Exit) last = e.code;
    else if (e instanceof ShError) { err += 'sh: ' + e.message + '\n'; last = 2; }
    else throw e;
  }
  return { code: last, out, err };
}
