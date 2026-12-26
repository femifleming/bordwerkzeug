// awk: enough of the language to work with columns. Source in, closures out.
// Values are strings or numbers; a string that came from the input and looks like a number compares as one.
class Num { constructor(s) { this.s = s; } toString() { return this.s; } }                  // a field that looks like a number
const looks = s => /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(s);
const field = s => looks(s) ? new Num(s) : s;
const num = v => typeof v === 'number' ? v : parseFloat(String(v ?? '')) || 0;
const str = v => v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toPrecision(6))) : String(v);
const truth = v => v instanceof Num ? num(v) !== 0 : typeof v === 'number' ? v !== 0 : !!v;
const numeric = v => v == null || typeof v === 'number' || v instanceof Num;

export function awk(src, { regex, printf }) {
  // ---- tokens
  const T = []; let nl = false;
  const re = /\s*?(\n)|[ \t\r]+|#[^\n]*|(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)|([A-Za-z_]\w*)|"((?:\\.|[^"\\])*)"|(\+\+|--|\+=|-=|\*=|\/=|%=|==|!=|<=|>=|&&|\|\||!~|>>|[-+*\/%^=<>!~?:,;(){}\[\]$|])/y;
  const wantsRe = () => { const t = T[T.length - 1]; return !t || !(t.k === 'num' || t.k === 'str' || t.k === 'id' && !/^(return|in|print)$/.test(t.v) || t.v === ')' || t.v === ']' || t.v === '$'); };
  for (let i = 0; i < src.length;) {
    if (src[i] === '/' && wantsRe()) { let j = i + 1, s = '', cls = false; while (j < src.length && (src[j] !== '/' || cls)) { if (src[j] === '\\') { s += src[j + 1] === '/' ? '/' : src[j] + src[j + 1]; j += 2; continue; } if (src[j] === '[') cls = true; if (src[j] === ']') cls = false; s += src[j++]; } T.push({ k: 're', v: regex(s, { ext: true }) }); i = j + 1; nl = false; continue; }
    re.lastIndex = i; const m = re.exec(src); if (!m) throw new Error(`I can't read ${src.slice(i, i + 8)}`); i = re.lastIndex;
    if (m[1]) { if (!nl) T.push({ k: 'op', v: ';', nl: true }); } else if (m[2]) T.push({ k: 'num', v: +m[2] }); else if (m[3]) T.push({ k: 'id', v: m[3] }); else if (m[4] !== undefined) T.push({ k: 'str', v: m[4].replace(/\\(.)/g, (x, c) => ({ n: '\n', t: '\t', '"': '"', '\\': '\\', '/': '/' }[c] ?? x)) }); else if (m[5]) T.push({ k: 'op', v: m[5] }); else continue;
    const l = T[T.length - 1]; nl = !!l.nl || l.k === 'op' && /^([{,;]|&&|\|\|)$/.test(l.v);
  }
  let i = 0; const is = v => T[i] && T[i].k !== 'str' && T[i].k !== 're' && T[i].v === v, eat = v => is(v) && (i++, true), need = v => { if (!eat(v)) throw new Error(`expected ${v}${T[i] ? ' before ' + T[i].v : ' at the end'}`); };
  // ---- the machine's state
  const S = { vars: {}, arr: {}, F: [''], out: null, exit: null, ended: false };
  const V = S.vars; Object.assign(V, { NR: 0, NF: 0, FNR: 0, FS: ' ', OFS: ' ', ORS: '\n', FILENAME: '', SUBSEP: '\x1c' });
  const split = (s, fs) => { if (s === '') return []; if (fs === ' ') return s.trim().split(/\s+/).filter((x, k, l) => x || l.length > 1); if (fs.length === 1 && fs !== ' ') return s.split(fs); return s.split(regex(fs, { ext: true })); };
  const setLine = s => { const f = split(s, str(V.FS)); S.F = [field(s), ...f.map(field)]; V.NF = f.length; };
  const setField = (n, v) => { if (n === 0) return setLine(str(v)); while (S.F.length <= n) S.F.push(''); S.F[n] = v; V.NF = S.F.length - 1; S.F[0] = S.F.slice(1).map(str).join(str(V.OFS)); };
  const arr = n => S.arr[n] ||= new Map();
  const STOP = {}, NEXT = {}, BREAK = {}, CONT = {};
  // ---- expressions: each gives a function; places to put things also have .set
  const expr = (o = {}) => { const l = tern(o); for (const op of ['=', '+=', '-=', '*=', '/=', '%=']) if (is(op)) { if (!l.set) throw new Error('that can\'t be assigned to'); i++; const r = expr(o); if (op === '=') return () => l.set(r()); return () => l.set(arith[op[0]](num(l()), num(r()))); } return l; };
  const arith = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => { if (!b) throw new Error('division by zero'); return a / b; }, '%': (a, b) => a % b, '^': (a, b) => a ** b };
  const tern = o => { const c = or(o); if (eat('?')) { const a = expr(o); need(':'); const b = expr(o); return () => truth(c()) ? a() : b(); } return c; };
  const or = o => { let l = and(o); while (eat('||')) { const a = l, b = and(o); l = () => truth(a()) || truth(b()) ? 1 : 0; } return l; };
  const and = o => { let l = inn(o); while (eat('&&')) { const a = l, b = inn(o); l = () => truth(a()) && truth(b()) ? 1 : 0; } return l; };
  const inn = o => { let l = mat(o); while (!o.noIn && is('in')) { i++; const n = T[i++].v, a = l; l = () => arr(n).has(str(a())) ? 1 : 0; } return l; };
  const asRe = () => { if (T[i] && T[i].k === 're') { const r = T[i++].v; return () => r; } const e = cmp({}); return () => regex(str(e()), { ext: true }); };
  const mat = o => { let l = cmp(o); while (is('~') || is('!~')) { const no = T[i++].v === '!~', a = l, r = asRe(); l = () => r().test(str(a())) !== no ? 1 : 0; } return l; };
  const cmp = o => { const l = cat(o); for (const op of ['<', '<=', '==', '!=', '>', '>=']) if (is(op) && !(o.noGt && op === '>')) { i++; const r = cat(o); return () => { let a = l(), b = r(); if (numeric(a) && numeric(b)) { a = num(a); b = num(b); } else { a = str(a); b = str(b); } return { '<': a < b, '<=': a <= b, '==': a === b, '!=': a !== b, '>': a > b, '>=': a >= b }[op] ? 1 : 0; }; } return l; };
  const starts = () => T[i] && (T[i].k === 'num' || T[i].k === 'str' || T[i].k === 'id' && T[i].v !== 'in' || is('$') || is('(') || is('!') || is('-'));
  const cat = o => { let l = add(); while (starts() && !is('-') && !is('!')) { const a = l, b = add(); l = () => str(a()) + str(b()); } return l; };
  const add = () => { let l = mul(); while (is('+') || is('-')) { const f = arith[T[i++].v], a = l, b = mul(); l = () => f(num(a()), num(b())); } return l; };
  const mul = () => { let l = un(); while (is('*') || is('/') || is('%')) { const f = arith[T[i++].v], a = l, b = un(); l = () => f(num(a()), num(b())); } return l; };
  const un = () => { if (eat('!')) { const e = un(); return () => truth(e()) ? 0 : 1; } if (eat('-')) { const e = un(); return () => -num(e()); } if (eat('+')) { const e = un(); return () => num(e()); } return pow(); };
  const pow = () => { const l = post(); if (eat('^')) { const r = un(); return () => num(l()) ** num(r()); } return l; };
  const post = () => { for (const op of ['++', '--']) if (is(op)) { i++; const e = prim(); return () => e.set(num(e()) + (op === '++' ? 1 : -1)); } const e = prim(); if (e.set) for (const op of ['++', '--']) if (is(op)) { i++; return () => { const v = num(e()); e.set(v + (op === '++' ? 1 : -1)); return v; }; } return e; };
  const sub = all => a => { const r = a[0], t = a[2] || Object.assign(() => S.F[0], { set: v => setField(0, v) }); let n = 0; const s = str(t()).replace(new RegExp(r().source, 'g'), m => { if (!all && n) return m; n++; return str(a[1]()).replace(/\\?&/g, x => x === '&' ? m : '&'); }); if (n) t.set(s); return n; };
  const FN = {
    length: a => a.length ? a[0].arr ? arr(a[0].arr).size : [...str(a[0]())].length : str(S.F[0]).length, substr: a => { const s = str(a[0]()), b = Math.round(num(a[1]())), n = a[2] ? Math.round(num(a[2]())) : Infinity; return s.slice(Math.max(0, b - 1), Math.max(0, b - 1 + n)); },
    index: a => str(a[0]()).indexOf(str(a[1]())) + 1, split: a => { const s = split(str(a[0]()), a[2] ? str(a[2]()) : str(V.FS)), m = arr(a[1].arr); m.clear(); s.forEach((x, k) => m.set(String(k + 1), field(x))); return s.length; }, sub: sub(false), gsub: sub(true),
    match: a => { const m = a[1].re().exec(str(a[0]())); V.RSTART = m ? m.index + 1 : 0; V.RLENGTH = m ? m[0].length : -1; return V.RSTART; }, sprintf: a => printf(str(a[0]()), a.slice(1).map(x => str(x()))).out, toupper: a => str(a[0]()).toUpperCase(), tolower: a => str(a[0]()).toLowerCase(), int: a => Math.trunc(num(a[0]())), sqrt: a => Math.sqrt(num(a[0]())), exp: a => Math.exp(num(a[0]())), log: a => Math.log(num(a[0]())), sin: a => Math.sin(num(a[0]())), cos: a => Math.cos(num(a[0]())),
  };
  const prim = () => {
    const t = T[i++]; if (!t) throw new Error('something is missing at the end');
    if (t.k === 'num' || t.k === 'str') return () => t.v; if (t.k === 're') return Object.assign(() => t.v.test(str(S.F[0])) ? 1 : 0, { re: () => t.v });
    if (t.v === '$') { const e = is('++') || is('--') ? post() : prim(); return Object.assign(() => S.F[num(e())] ?? '', { set: v => { setField(num(e()), v); return v; } }); }
    if (t.v === '(') { const e = expr(); if (is(',')) { const l = [e]; while (eat(',')) l.push(expr()); need(')'); i++; const n = T[i++].v; return () => arr(n).has(l.map(x => str(x())).join(V.SUBSEP)) ? 1 : 0; } need(')'); return () => e(); }
    if (t.k === 'id') {
      if (FN[t.v]) { const a = []; if (eat('(')) { while (!is(')')) { const r = T[i].k === 're' ? asRe() : expr(); a.push(/^g?sub$/.test(t.v) && !a.length && !T[i - 1].v?.source ? (e => () => regex(str(e()), { ext: true }))(r) : t.v === 'match' && a.length === 1 ? Object.assign(r, { re: T[i - 1].k === 're' ? r : () => regex(str(r()), { ext: true }) }) : r); eat(','); } i++; } return () => FN[t.v](a); }
      if (eat('[')) { const k = [expr()]; while (eat(',')) k.push(expr()); need(']'); const key = () => k.map(x => str(x())).join(V.SUBSEP); return Object.assign(() => { const m = arr(t.v), q = key(); if (!m.has(q)) m.set(q, ''); return m.get(q); }, { set: v => { arr(t.v).set(key(), v); return v; }, del: () => arr(t.v).delete(key()) }); }
      return Object.assign(() => V[t.v], { arr: t.v, set: v => { V[t.v] = v; if (t.v === 'NF') { S.F.length = num(v) + 1; for (let k = 0; k < S.F.length; k++) S.F[k] ??= ''; S.F[0] = S.F.slice(1).map(str).join(str(V.OFS)); } return v; } });
    }
    throw new Error(`I didn't expect ${t.v}`);
  };
  // ---- statements
  const semis = () => { while (eat(';')) { /* more */ } };
  const block = () => { need('{'); const l = []; semis(); while (!is('}')) { if (!T[i]) throw new Error('a } is missing'); l.push(stmt()); semis(); } i++; return () => { for (const s of l) s(); }; };
  const body = () => { semis(); return is('{') ? block() : stmt(); };
  const loop = (c, b, inc) => () => { for (let n = 0; truth(c()); inc && inc()) { if (++n > 1e6) throw new Error('that loop never ends'); try { b(); } catch (e) { if (e === BREAK) break; if (e !== CONT) throw e; } } };
  const stmt = () => {
    if (is('{')) return block();
    if (eat('if')) { need('('); const c = expr(); need(')'); const a = body(), at = i; semis(); let b = null; if (eat('else')) b = body(); else i = at; return () => { if (truth(c())) a(); else if (b) b(); }; }
    if (eat('while')) { need('('); const c = expr(); need(')'); return loop(c, body()); }
    if (eat('for')) { need('('); if (T[i + 1] && T[i + 1].v === 'in' && T[i + 3]?.v === ')') { const v = T[i].v, n = T[i + 2].v; i += 4; const b = body(); return () => { for (const k of [...arr(n).keys()]) { V[v] = field(k); try { b(); } catch (e) { if (e === BREAK) break; if (e !== CONT) throw e; } } }; } const a = is(';') ? () => {} : expr(); need(';'); const c = is(';') ? () => 1 : expr(); need(';'); const d = is(')') ? null : expr(); need(')'); const l = loop(c, body(), d); return () => { a(); l(); }; }
    if (eat('next')) return () => { throw NEXT; }; if (eat('break')) return () => { throw BREAK; }; if (eat('continue')) return () => { throw CONT; };
    if (eat('exit')) { const e = starts() ? expr() : null; return () => { S.exit = e ? num(e()) : S.exit ?? 0; throw STOP; }; }
    if (eat('delete')) { const e = prim(); return () => e.del ? e.del() : arr(e.arr).clear(); }
    if (is('print') || is('printf')) {
      const f = T[i++].v === 'printf', l = [], at = i; let par = false;
      if (is('(')) { let d = 0, j = i; do { if (T[j].v === '(' && T[j].k === 'op') d++; if (T[j].v === ')' && T[j].k === 'op') d--; j++; } while (d && j < T.length); const x = T[j]; par = !x || x.v === ';' || x.v === '}'; if (par) i++; else i = at; }
      while (T[i] && !is(';') && !is('}') && !is(')')) { l.push(expr({ noGt: !par })); if (!eat(',')) break; } if (par) need(')'); if (is('>') || is('>>') || is('|')) throw new Error('sending print to a file isn\'t simulated: use > outside the quotes');
      return () => S.out(f ? printf(str(l[0]()), l.slice(1).map(x => str(x()))).out : (l.length ? l.map(x => str(x())).join(str(V.OFS)) : str(S.F[0])) + str(V.ORS));
    }
    const e = expr(); return () => { e(); };
  };
  // ---- rules
  const begin = [], end = [], rules = [];
  for (semis(); i < T.length; semis()) {
    if (eat('BEGIN')) { begin.push(block()); continue; } if (eat('END')) { end.push(block()); continue; }
    const r = { a: null, b: null, on: false }; if (!is('{')) { r.a = expr(); if (eat(',')) r.b = expr(); } r.run = is('{') ? block() : () => S.out(str(S.F[0]) + str(V.ORS)); rules.push(r);
  }
  const guard = f => { try { f(); } catch (e) { if (e !== STOP && e !== NEXT) throw e; } };
  return {
    needsInput: rules.length + end.length > 0,
    begin({ fs, vars, out }) { S.out = out; if (fs !== undefined) V.FS = fs; for (const k in vars) V[k] = field(vars[k]); for (const b of begin) if (S.exit == null) guard(b); return { get exit() { return S.exit; } }; },
    file(n) { V.FILENAME = n; V.FNR = 0; },
    line(s) { if (S.exit != null) return; V.NR++; V.FNR++; setLine(s); guard(() => { for (const r of rules) { if (r.b) { if (!r.on) { if (!truth(r.a())) continue; r.on = true; } if (truth(r.b())) r.on = false; } else if (r.a && !truth(r.a())) continue; r.run(); } }); },
    end() { if (S.exit == null) for (const b of end) guard(b); },
  };
}
