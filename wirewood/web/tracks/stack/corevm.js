// The engine bench's machine: a Forth core small enough to write yourself. No DOM: node tests use it.
//
// Memory is one row of cells (a JavaScript array). A cell holds a number, or, when it is the
// first cell of a word (its "code field"), a JavaScript function: the machine code of this
// pretend computer. A word made with : is a code field holding docol, then the addresses of
// the words it is made of, then the address of exit. This is indirect threaded code, the way
// figFORTH and many Forths since lay a word out.
//
// The learner writes the engine as plain JavaScript functions that share one object, m:
//
//   m.mem   the memory          m.ip   which cell of a thread is read next
//   m.w     the word being run  m.s    the data stack       m.r   the return stack
//
//   next()        fetch the cell ip points at, move ip on, run that word's code
//   lit()         push the number that follows in the thread
//   docol()       enter a colon word: remember where we were, point ip at its body
//   exit()        leave a colon word: go back to where we were
//   branch()      jump: ip becomes the address that follows in the thread
//   zbranch()     jump only if the top of the stack is 0 (Forth's 0branch, what `if` compiles)
//   interpret(t)  the outer interpreter, one word of text at a time: run it, or compile it
//
// Any of these the learner hasn't written yet is taken from REFERENCE, so each step can ask
// for one piece at a time. The machine gives the outer interpreter a few helpers:
//   m.find(name) -> { xt, immediate } or undefined      m.comma(x)  store x at m.here, move here on
//   m.run(xt)    run one word to the end, now           m.compiling  true between : and ;
import { guard } from '../signal/dsp.js';

export const PARTS = ['next', 'lit', 'docol', 'exit', 'branch', 'zbranch', 'interpret'];

export const REFERENCE = `function next() {
  m.w = m.mem[m.ip];
  m.ip = m.ip + 1;
  m.mem[m.w]();
}
function lit() {
  m.s.push(m.mem[m.ip]);
  m.ip = m.ip + 1;
}
function docol() {
  m.r.push(m.ip);
  m.ip = m.w + 1;
}
function exit() {
  m.ip = m.r.pop();
}
function branch() {
  m.ip = m.mem[m.ip];
}
function zbranch() {
  if (m.s.pop() === 0) m.ip = m.mem[m.ip];
  else m.ip = m.ip + 1;
}
function interpret(tok) {
  const e = m.find(tok);
  if (e) {
    if (m.compiling && !e.immediate) m.comma(e.xt);
    else m.run(e.xt);
  } else {
    const n = Number(tok);
    if (Number.isNaN(n)) throw new Error(tok + ' ?');
    if (m.compiling) { m.comma(m.find('lit').xt); m.comma(n); }
    else m.s.push(n);
  }
}
`;

const MAX_STEPS = 4000, MAX_TRACE = 700;

/** turns the learner's text into functions: { ok, fns: {next, ...}, mine: [names they wrote], error, line } */
export function build(code, m) {
  const ret = '\n;return {' + PARTS.map(p => `${p}: typeof ${p} === 'function' ? ${p} : undefined`).join(', ') + '};';
  const make = src => new Function('m', '"use strict"; let __ww = 0; ' + guard(src, '__ww', 2e6) + ret)(m);
  let mine;
  try { mine = make(String(code)); }
  catch (e) {
    const line = typeof e.line === 'number' ? e.line - 2 : undefined;        // WebKit says where; the function's own header is two lines
    return { ok: false, error: 'JavaScript could not read this: ' + e.message, line: line > 0 ? line : undefined };
  }
  const ref = make(REFERENCE), fns = {}, written = [];
  for (const p of PARTS) { if (mine[p]) { fns[p] = mine[p]; written.push(p); } else fns[p] = ref[p]; }
  return { ok: true, fns, mine: written };
}

/** a fresh machine with its primitive words laid down in memory */
export function makeMachine() {
  const m = { mem: [], ip: 0, w: 0, s: [], r: [], out: '', here: 0, compiling: false, running: false };
  const dict = new Map(), names = new Map(), codeName = new Map(), userWords = [];
  let toks = [], tk = 0, steps = 0, fns = null, trace = [];

  m.comma = x => { m.mem[m.here] = x; m.here = m.here + 1; };
  m.find = name => dict.get(String(name).toLowerCase());
  m.xt = name => { const e = m.find(name); if (!e) throw new Error(`there is no word called ${name}`); return e.xt; };
  m.word = () => { if (tk >= toks.length) throw new Error('the text ended where a name was expected'); return toks[tk++]; };

  const def = (name, fn, immediate = false) => { dict.set(name, { name, xt: m.here, immediate }); names.set(m.here, name); codeName.set(fn, name); m.comma(fn); };
  const need = (n, name) => { if (m.s.length < n) throw new Error(`${name} needs ${n} on the stack, and there ${m.s.length === 1 ? 'is' : 'are'} ${m.s.length}`); };
  const bin = (name, f) => def(name, () => { need(2, name); const b = m.s.pop(), a = m.s.pop(); m.s.push(f(a, b)); });
  const un = (name, f) => def(name, () => { need(1, name); m.s.push(f(m.s.pop())); });
  def('dup', () => { need(1, 'dup'); m.s.push(m.s[m.s.length - 1]); });
  def('drop', () => { need(1, 'drop'); m.s.pop(); });
  def('swap', () => { need(2, 'swap'); const b = m.s.pop(), a = m.s.pop(); m.s.push(b, a); });
  def('over', () => { need(2, 'over'); m.s.push(m.s[m.s.length - 2]); });
  bin('+', (a, b) => a + b); bin('-', (a, b) => a - b); bin('*', (a, b) => a * b);
  bin('=', (a, b) => (a === b ? -1 : 0)); bin('<', (a, b) => (a < b ? -1 : 0));
  un('1+', a => a + 1); un('1-', a => a - 1); un('0=', a => (a === 0 ? -1 : 0));
  def('.', () => { need(1, '.'); m.out += m.s.pop() + ' '; });
  def('emit', () => { need(1, 'emit'); m.out += String.fromCharCode(m.s.pop()); });
  def('halt', () => { m.running = false; });
  const firstEngine = m.here;
  // the words whose code is the learner's: set by use()
  const engine = { lit: 'lit', exit: 'exit', branch: 'branch', '0branch': 'zbranch' };
  for (const name of Object.keys(engine)) def(name, () => { throw new Error('the engine is not in yet'); });
  // the compiler's words. The control words leave the address of a hole on the stack while compiling, as real Forths do.
  def(':', () => {
    const name = m.word().toLowerCase();
    dict.set(name, { name, xt: m.here, immediate: false }); names.set(m.here, name); userWords.push(name);
    m.comma(fns.docol); m.compiling = true;
  });
  const imm = (name, fn) => def(name, fn, true);
  imm(';', () => { m.comma(m.xt('exit')); m.compiling = false; });
  imm('if', () => { m.comma(m.xt('0branch')); m.s.push(m.here); m.comma(0); });
  imm('else', () => { m.comma(m.xt('branch')); const hole = m.here; m.comma(0); m.mem[m.s.pop()] = m.here; m.s.push(hole); });
  imm('then', () => { m.mem[m.s.pop()] = m.here; });
  imm('begin', () => { m.s.push(m.here); });
  imm('until', () => { m.comma(m.xt('0branch')); m.comma(m.s.pop()); });
  imm('again', () => { m.comma(m.xt('branch')); m.comma(m.s.pop()); });
  imm('while', () => { m.comma(m.xt('0branch')); const hole = m.here; m.comma(0); const back = m.s.pop(); m.s.push(hole, back); });
  imm('repeat', () => { m.comma(m.xt('branch')); m.comma(m.s.pop()); m.mem[m.s.pop()] = m.here; });
  const scratch = m.here;                      // two cells the outer interpreter uses to run one word: [word] [halt]
  m.comma(0); m.comma(m.xt('halt'));
  const userStart = m.here;

  function use(f) {
    fns = f;
    for (const [name, part] of Object.entries(engine)) { const fn = () => fns[part](); m.mem[m.xt(name)] = fn; codeName.set(fn, name); }
    codeName.set(fns.docol, 'docol');
  }

  const snap = at => { if (trace.length < MAX_TRACE) trace.push({ at, ip: m.ip, w: m.w, s: m.s.slice(), r: m.r.slice(), out: m.out.length, here: m.here }); };

  /** the inner loop: call next() until halt */
  function loop() {
    m.running = true;
    while (m.running) {
      if (++steps > MAX_STEPS) throw new Error(`it took ${MAX_STEPS} steps without reaching the end: does next() move ip on? does exit() go back?`);
      const at = m.ip;
      if (!Number.isInteger(at) || at < 0 || at >= m.here) throw new Error(`ip is ${at}, which is outside the memory in use (0 to ${m.here - 1}): did exit() pop the right thing, or did a jump read the wrong cell?`);
      try { fns.next(); }
      catch (e) {
        if (/__ww|never ended/.test(e.message) || /needs \d+ on the stack|\?$|no word called|text ended/.test(e.message)) throw e;
        throw new Error(`${e.message}  (ip was ${at}; that cell holds ${show(at)})`);
      }
      snap(at);
    }
  }
  m.run = xt => { const back = m.ip; m.mem[scratch] = xt; m.ip = scratch; loop(); m.ip = back; };

  /** what a cell holds, in words */
  function show(a) {
    const v = m.mem[a];
    if (typeof v === 'function') return codeName.get(v) === 'docol' ? 'docol' : 'code: ' + (codeName.get(v) || 'javascript');
    if (v === undefined) return 'nothing';
    const before = names.get(m.mem[a - 1]);
    if (a > userStart && typeof m.mem[a - 1] !== 'function' && before === 'lit') return String(v);
    if (a > userStart && typeof m.mem[a - 1] !== 'function' && (before === 'branch' || before === '0branch')) return '→ ' + v;
    return names.has(v) ? names.get(v) : String(v);
  }

  /** the reference compiler: lays the text down with nothing of the learner's but docol in the code fields */
  function compileToken(t) {
    const e = m.find(t);
    if (e) { if (e.immediate || t === ':') m.mem[e.xt](); else m.comma(e.xt); return; }
    const n = Number(t);
    if (t.trim() === '' || Number.isNaN(n)) throw new Error(`the word ${t} isn't in this little Forth`);
    m.comma(m.xt('lit')); m.comma(n);
  }

  /** mode 'thread': definitions are compiled for you, the rest becomes one thread that runs from its start to halt.
   *  mode 'text': every word of the text goes through the learner's interpret(), as a real Forth reads it. */
  function runText(src, mode) {
    toks = String(src).split(/\s+/).filter(Boolean); tk = 0;
    let mainAt = -1;
    if (mode === 'text') {
      while (tk < toks.length) fns.interpret(toks[tk++]);
      if (m.compiling) throw new Error('the text ended inside a definition: a ; is missing');
    } else {
      const main = [];
      while (tk < toks.length) {
        const t = toks[tk++];
        if (t === ':') { compileToken(t); while (m.compiling) compileToken(m.word()); } else main.push(t);
      }
      mainAt = m.here; m.compiling = true;
      for (const t of main) compileToken(t);
      m.compiling = false; m.comma(m.xt('halt'));
      m.ip = mainAt; loop();
    }
    return mainAt;
  }

  /** the rows the bench draws: every cell from the outer interpreter's two onward */
  function rows(mainAt) {
    const out = [];
    for (let a = scratch; a < m.here; a++) {
      const label = a === scratch ? 'run:' : a === mainAt ? 'main:' : userWords.includes(names.get(a)) && typeof m.mem[a] === 'function' ? names.get(a) + ':' : '';
      out.push({ a, label, text: a === scratch && m.mem[a] === 0 ? '(a word to run)' : show(a) });
    }
    return out;
  }

  return { m, use, runText, rows, show, get trace() { return trace; }, get steps() { return steps; },
    prims: [...dict.values()].filter(e => e.xt < firstEngine).map(e => e.name), engineWords: Object.keys(engine), scratch, userStart };
}

/** one whole run: the learner's code, a Forth text, a mode -> { ok, out, stack, rstack, trace, rows, error } */
export function runCore(code, src, mode = 'thread') {
  const k = makeMachine();
  const b = build(code, k.m);
  if (!b.ok) return { ok: false, error: b.error, line: b.line, out: '', stack: [], rstack: [], trace: [], rows: [], mine: [] };
  k.use(b.fns);
  let error, mainAt = -1;
  try { mainAt = k.runText(src, mode); } catch (e) { error = String(e && e.message || e); }
  return { ok: !error, error, out: k.m.out, stack: k.m.s.slice(), rstack: k.m.r.slice(), trace: k.trace, rows: k.rows(mainAt), steps: k.steps,
    mine: b.mine, prims: k.prims, engineWords: k.engineWords };
}

/** the step's own program, then its tests (each on a fresh machine): what the bench shows and the check reads */
export function runStep(code, core = {}) {
  const mode = core.mode || 'thread';
  const r = runCore(code, core.src || '', mode);
  r.src = core.src || ''; r.mode = mode;
  r.missing = (core.need || []).filter(p => !(r.mine || []).includes(p));
  r.tests = [];
  if (r.ok || !r.line) for (const [src, want] of core.tests || []) {
    const t = runCore(code, src, mode);
    r.tests.push({ src, want, out: t.out.trim(), ok: t.ok && t.out.trim() === want && t.rstack.length === 0, error: t.error, rstack: t.rstack.length });
  }
  r.passed = r.ok && !r.missing.length && r.tests.every(t => t.ok);
  return r;
}

/** the check every engine step uses: true, or the first thing that isn't right yet */
export function judgeCore(r) {
  if (r.error && !r.tests.length) return r.error;
  if (r.missing && r.missing.length) return `Write ${r.missing.map(p => p + '()').join(' and ')} yourself: the bench is still using its own.`;
  if (r.error) return r.error;
  const bad = (r.tests || []).find(t => !t.ok);
  if (!bad) return true;
  if (bad.error) return `<code>${bad.src}</code> stopped: ${bad.error}`;
  if (bad.out !== bad.want) return `<code>${bad.src}</code> printed <code>${bad.out || 'nothing'}</code>; it should print <code>${bad.want}</code>.`;
  return `<code>${bad.src}</code> printed the right thing but left ${bad.rstack} on the return stack: every docol needs its exit.`;
}
