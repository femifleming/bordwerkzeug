// A small Teletype: monome's Teletype language, enough of it to learn on, with no screen and no sound.
// Pure: node imports it for the tests (tests/teletype.test.mjs).
//
// A scene is text, like a Teletype scene file:
//   X 0                    lines before the first #heading are LIVE: they run once, after I
//   #I                     the init script: runs when the scene loads
//   M 250
//   #M                     the metronome script: runs every M milliseconds
//   CV 1 N P.NEXT; TR.P 1
//   #1 ... #8              scripts run by trigger inputs 1 to 8
//   #P                     patterns: one line per pattern (0 to 3), values separated by spaces
//
// Commands are PREFIX: the operator comes first, then what it needs: ADD 1 2, CV 1 N 7.
// Teletype reads a command right to left, keeping a stack of values, like this code does.

export const SCRIPTS = ['1', '2', '3', '4', '5', '6', '7', '8', 'M', 'I'];
export const RAW_PER_VOLT = 16384 / 10;                  // CV is 0..16383 for 0..10 V

export function makeRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const wrap16 = x => ((Math.trunc(x) + 32768) & 0xffff) - 32768;     // Teletype numbers are 16-bit
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const bool = x => (x ? 1 : 0);

/** Teletype's N table: semitones -> CV (N 12 = 1638 = 1 volt) */
export const N = n => { n = clamp(n, -127, 127); const v = Math.floor(Math.abs(n) * 16384 / 120); return n < 0 ? -v : v; };
export const V = x => Math.floor(clamp(x, -10, 10) * RAW_PER_VOLT);
export const VV = x => Math.floor(clamp(x, -1000, 1000) * RAW_PER_VOLT / 100);
export const volts = raw => raw / RAW_PER_VOLT;

// ------------------------------------------------------------------ the operators
// get: how many values it takes when read; ret: does it give one back; set: how many when it's first in a command
const OPS = {};
const op = (names, spec) => names.split(' ').forEach(n => { OPS[n] = spec; });
const variable = name => ({ get: 0, ret: true, set: 1, read: s => s.vars[name], write: (s, [x]) => { s.vars[name] = x; } });
for (const v of 'ABCDXYZT') op(v, variable(v));
op('I', { get: 0, ret: true, set: 1, read: (s, a, c) => c.I, write: (s, [x], c) => { c.I = x; } });
const math = f => ({ get: 2, ret: true, read: (s, [a, b]) => wrap16(f(a, b)) });
op('ADD +', math((a, b) => a + b));
op('SUB -', math((a, b) => a - b));
op('MUL *', math((a, b) => a * b));
op('DIV /', math((a, b) => (b === 0 ? 0 : Math.trunc(a / b))));
op('MOD %', math((a, b) => (b === 0 ? 0 : a % b)));
op('EQ ==', math((a, b) => bool(a === b)));
op('NE !=', math((a, b) => bool(a !== b)));
op('LT <', math((a, b) => bool(a < b)));
op('GT >', math((a, b) => bool(a > b)));
op('LTE <=', math((a, b) => bool(a <= b)));
op('GTE >=', math((a, b) => bool(a >= b)));
op('MIN', math(Math.min));
op('MAX', math(Math.max));
op('ABS', { get: 1, ret: true, read: (s, [a]) => wrap16(Math.abs(a)) });
op('RAND', { get: 1, ret: true, read: (s, [a]) => Math.floor(s.rand() * (Math.abs(a) + 1)) * Math.sign(a || 1) });
op('RRAND RRND', { get: 2, ret: true, read: (s, [a, b]) => { const lo = Math.min(a, b), hi = Math.max(a, b); return lo + Math.floor(s.rand() * (hi - lo + 1)); } });
op('TOSS', { get: 0, ret: true, read: s => bool(s.rand() < 0.5) });
op('DRUNK', { get: 0, ret: true, set: 1,
  read: s => {
    let d = s.drunk.v + Math.floor(s.rand() * 3) - 1;
    if (d < s.drunk.min) d = s.drunk.wrap ? s.drunk.max : s.drunk.min;
    if (d > s.drunk.max) d = s.drunk.wrap ? s.drunk.min : s.drunk.max;
    return (s.drunk.v = d);
  },
  write: (s, [x]) => { s.drunk.v = x; } });
op('DRUNK.MIN', { get: 0, ret: true, set: 1, read: s => s.drunk.min, write: (s, [x]) => { s.drunk.min = x; } });
op('DRUNK.MAX', { get: 0, ret: true, set: 1, read: s => s.drunk.max, write: (s, [x]) => { s.drunk.max = x; } });
op('DRUNK.WRAP', { get: 0, ret: true, set: 1, read: s => s.drunk.wrap, write: (s, [x]) => { s.drunk.wrap = bool(x); } });
op('N', { get: 1, ret: true, read: (s, [n]) => N(n) });
op('V', { get: 1, ret: true, read: (s, [x]) => V(x) });
op('VV', { get: 1, ret: true, read: (s, [x]) => VV(x) });
const out = (n, s) => { if (n < 1 || n > 4) throw new TTError(`there are 4 outputs: ${n} isn't one of them`); return n - 1; };
op('CV', { get: 1, ret: true, set: 2, read: (s, [n]) => Math.round(s.cvAt(out(n, s))), write: (s, [n, x]) => s.setCV(out(n, s), x) });
op('CV.SLEW', { get: 1, ret: true, set: 2, read: (s, [n]) => s.slew[out(n, s)], write: (s, [n, x]) => { s.slew[out(n, s)] = clamp(x, 0, 32767); } });
op('TR', { get: 1, ret: true, set: 2, read: (s, [n]) => s.tr[out(n, s)], write: (s, [n, x]) => s.setTR(out(n, s), bool(x)) });
op('TR.P', { get: 1, ret: false, read: (s, [n]) => s.pulse(out(n, s)) });
op('TR.TOG', { get: 1, ret: false, read: (s, [n]) => s.setTR(out(n, s), s.tr[out(n, s)] ? 0 : 1) });
op('TR.TIME', { get: 1, ret: true, set: 2, read: (s, [n]) => s.trTime[out(n, s)], write: (s, [n, x]) => { s.trTime[out(n, s)] = clamp(x, 1, 32767); } });
op('M', { get: 0, ret: true, set: 1, read: s => s.m, write: (s, [x]) => s.setM(x) });
op('M.ACT', { get: 0, ret: true, set: 1, read: s => s.mAct, write: (s, [x]) => s.setMAct(bool(x)) });
op('M.RESET', { get: 0, ret: false, read: s => s.setMAct(s.mAct) });
op('SCRIPT $', { get: 1, ret: false, read: (s, [n], c) => s.runScript(n === 9 ? 'M' : n === 10 ? 'I' : String(n), c.depth + 1) });
op('PARAM PRM', { get: 0, ret: true, read: s => s.param });
op('P', { get: 1, ret: true, set: 2, read: (s, [i]) => s.pat().v[s.pIndex(i)], write: (s, [i, x]) => { s.pat().v[s.pIndex(i)] = x; } });
op('P.N', { get: 0, ret: true, set: 1, read: s => s.pn, write: (s, [x]) => { s.pn = clamp(x, 0, 3); } });
op('P.L', { get: 0, ret: true, set: 1, read: s => s.pat().l, write: (s, [x]) => { s.pat().l = clamp(x, 0, 64); } });
op('P.I', { get: 0, ret: true, set: 1, read: s => s.pat().i, write: (s, [x]) => { s.pat().i = clamp(x, 0, Math.max(0, s.pat().l - 1)); } });
op('P.HERE', { get: 0, ret: true, set: 1, read: s => s.pat().v[s.pat().i], write: (s, [x]) => { s.pat().v[s.pat().i] = x; } });
op('P.NEXT', { get: 0, ret: true, read: s => { const p = s.pat(); p.i = p.i >= p.l - 1 ? 0 : p.i + 1; return p.v[p.i]; } });
op('P.PREV', { get: 0, ret: true, read: s => { const p = s.pat(); p.i = p.i <= 0 ? Math.max(0, p.l - 1) : p.i - 1; return p.v[p.i]; } });

// PRE: the part before the colon, saying when (or how often) the rest runs
const PRES = { IF: 1, ELIF: 1, ELSE: 0, EVERY: 1, PROB: 1, L: 2, DEL: 1 };
export const OP_NAMES = Object.keys(OPS);
export const PRE_NAMES = Object.keys(PRES);

export class TTError extends Error {}

// ------------------------------------------------------------------ reading a line

const isNum = t => /^-?\d+$/.test(t);

/** walk a command right to left, counting the stack: catches mistakes before anything runs */
function checkCommand(toks, where) {
  let depth = 0;
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i];
    if (isNum(t)) { depth++; continue; }
    const o = OPS[t];
    if (!o) throw new TTError(PRES[t] !== undefined ? `${t} goes at the start of a line, before a colon: ${t} ...: command` : `I don't know "${t}"`);
    if (i === 0 && o.set !== undefined && depth === o.set) { depth = 0; continue; }
    if (depth < o.get) throw new TTError(`${t} needs ${o.get} value${o.get === 1 ? '' : 's'} after it${where}`);
    depth = depth - o.get + (o.ret ? 1 : 0);
  }
  if (depth > 1) throw new TTError(`too many values${where}: each operator takes a fixed number`);
  return depth;
}

/** a line -> { pre: { name, args }, cmds: [[tokens]] } */
export function compileLine(text) {
  const src = text.trim().toUpperCase();
  if (!src) return null;
  let pre = null, body = src;
  const colon = src.indexOf(':');
  if (colon >= 0) {
    const head = src.slice(0, colon).trim().split(/\s+/).filter(Boolean);
    body = src.slice(colon + 1);
    if (body.includes(':')) throw new TTError('only one colon per line');
    const name = head[0];
    if (PRES[name] === undefined) throw new TTError(`"${head.join(' ')}" before the colon: it should start with IF, ELIF, ELSE, EVERY, PROB, L or DEL`);
    const args = head.slice(1);
    const depth = args.length ? countValues(args) : 0;
    if (depth !== PRES[name]) throw new TTError(`${name} needs ${PRES[name]} value${PRES[name] === 1 ? '' : 's'} before the colon`);
    pre = { name, args };
  }
  const cmds = body.split(';').map(c => c.trim().split(/\s+/).filter(Boolean)).filter(c => c.length);
  if (!cmds.length && !pre) return null;
  if (!cmds.length) throw new TTError('nothing after the colon');
  for (const c of cmds) checkCommand(c, ` (in "${c.join(' ')}")`);
  return { pre, cmds };
}
/** how many values a list of tokens leaves (for the arguments of a PRE) */
function countValues(toks) {
  let depth = 0;
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i];
    if (isNum(t)) { depth++; continue; }
    const o = OPS[t];
    if (!o) throw new TTError(`I don't know "${t}"`);
    if (depth < o.get) throw new TTError(`${t} needs ${o.get} value${o.get === 1 ? '' : 's'} after it`);
    depth = depth - o.get + (o.ret ? 1 : 0);
  }
  return depth;
}

/** scene text -> scripts, live lines and patterns; errors carry the line number (1-based) */
export function parseScene(text) {
  const scripts = Object.fromEntries(SCRIPTS.map(k => [k, []]));
  const live = [], patterns = [], errors = [], warnings = [];
  let where = 'LIVE';
  String(text || '').replace(/\r/g, '').split('\n').forEach((raw, k) => {
    const line = k + 1, t = raw.trim();
    const head = /^#\s*([1-8MIP])\s*$/i.exec(t);
    if (head) { where = head[1].toUpperCase(); return; }
    if (!t || t.startsWith('//')) return;                // blank, or a line switched off (⌘/ here, alt-/ on the module)
    if (where === 'P') {
      if (patterns.length >= 4) { errors.push({ line, msg: 'there are 4 patterns (0 to 3)' }); return; }
      const vals = t.split(/[\s,]+/).filter(Boolean);
      if (!vals.every(isNum)) { errors.push({ line, msg: 'a pattern line is numbers separated by spaces' }); return; }
      patterns.push(vals.map(Number).slice(0, 64));
      return;
    }
    try {
      const c = compileLine(t);
      if (!c) return;
      c.line = line; c.text = t;
      if (where === 'LIVE') live.push(c); else scripts[where].push(c);
    } catch (e) {
      if (e instanceof TTError) errors.push({ line, msg: e.message }); else throw e;
    }
  });
  for (const k of SCRIPTS) if (scripts[k].length > 6) warnings.push(`script ${k} has ${scripts[k].length} lines: a real Teletype fits 6`);
  return { scripts, live, patterns, errors, warnings };
}

// ------------------------------------------------------------------ the machine

export class Teletype {
  constructor({ seed = 1, param = 0 } = {}) {
    this.rand = makeRandom(seed);
    this.param = param;
    this.now = 0;
    this.vars = { A: 1, B: 2, C: 3, D: 4, X: 0, Y: 0, Z: 0, T: 0 };
    this.drunk = { v: 0, min: 0, max: 255, wrap: 0 };
    this.cv = [0, 0, 0, 0].map(() => ({ from: 0, to: 0, t0: 0, t1: 0 }));
    this.slew = [0, 0, 0, 0];
    this.tr = [0, 0, 0, 0];
    this.trTime = [100, 100, 100, 100];
    this.trOff = [0, 0, 0, 0];
    this.m = 1000; this.mAct = 1; this.mNext = 1000;
    this.pn = 0;
    this.patterns = [0, 1, 2, 3].map(() => ({ v: new Array(64).fill(0), l: 0, i: 0 }));
    this.queue = [];                                 // pending { t, kind, ... } in time order
    this.every = new Map();
    this.scene = parseScene('');
    this.log = { tr: [], cv: [], notes: [], prints: [], runs: [], errors: [] };
    this.budget = 0;
  }

  load(scene) {
    this.scene = typeof scene === 'string' ? parseScene(scene) : scene;
    this.scene.patterns.forEach((vals, k) => { const p = this.patterns[k]; vals.forEach((x, i) => { p.v[i] = x; }); p.l = vals.length; });
    return this;
  }
  /** load: run I, then the live lines; the metronome starts counting */
  boot() {
    this.runScript('I');
    const ctx = { script: 'LIVE', I: 0, depth: 0, ifs: { done: false } };
    for (const c of this.scene.live) {
      const left = this.exec(c, ctx);
      if (left !== undefined) this.log.prints.push({ t: this.now, line: c.line, text: c.text, value: left });
    }
    this.mNext = this.now + this.m;
    return this;
  }
  trigger(n) { this.runScript(String(n)); }

  // -------------------------------------------------------------- time
  runUntil(t) {
    for (;;) {
      const nextQ = this.queue.length ? this.queue[0].t : Infinity;
      const nextM = this.mAct ? this.mNext : Infinity;
      const nx = Math.min(nextQ, nextM);
      if (nx > t) break;
      this.now = nx;
      if (nextM < nextQ) { this.mNext = this.now + this.m; this.runScript('M'); }
      else {
        const e = this.queue.shift();
        if (e.kind === 'trOff') { if (this.trOff[e.ch] === e.t) this.setTR(e.ch, 0); }
        else if (e.kind === 'del') this.execCmds(e.cmds, e.ctx);
      }
    }
    this.now = Math.max(this.now, t);
  }
  advance(ms) { this.runUntil(this.now + ms); }
  schedule(e) {
    let i = this.queue.length;
    while (i > 0 && this.queue[i - 1].t > e.t) i--;
    this.queue.splice(i, 0, e);
  }

  // -------------------------------------------------------------- outputs
  cvAt(ch, t = this.now) {
    const c = this.cv[ch];
    if (t >= c.t1 || c.t1 === c.t0) return c.to;
    return c.from + (c.to - c.from) * (t - c.t0) / (c.t1 - c.t0);
  }
  setCV(ch, x) {
    x = clamp(x, 0, 16383);
    const from = this.cvAt(ch);
    this.cv[ch] = { from, to: x, t0: this.now, t1: this.now + this.slew[ch] };
    this.log.cv.push({ t: this.now, ch: ch + 1, value: x, volts: volts(x), from, slew: this.slew[ch] });
  }
  setTR(ch, v) {
    if (this.tr[ch] === v) return;
    this.tr[ch] = v;
    this.log.tr.push({ t: this.now, ch: ch + 1, v });
    if (v) {
      const raw = this.cvAt(ch), vv = volts(raw);
      this.log.notes.push({ t: this.now, ch: ch + 1, raw, volts: vv, target: volts(this.cv[ch].to), slewEnd: this.cv[ch].t1, semis: Math.round(vv * 12), len: this.trTime[ch] });
    }
  }
  pulse(ch) {
    if (this.tr[ch]) this.setTR(ch, 0);             // a pulse during a pulse starts a fresh one
    this.setTR(ch, 1);
    const t = this.now + this.trTime[ch];
    this.trOff[ch] = t;
    this.schedule({ t, kind: 'trOff', ch });
  }
  setM(x) { this.m = clamp(x, 25, 32767); this.mNext = this.now + this.m; }
  setMAct(x) { this.mAct = x; this.mNext = this.now + this.m; }
  pat() { return this.patterns[this.pn]; }
  pIndex(i) { const l = this.pat().l || 64; if (i < 0) i = l + i; return clamp(i, 0, 63); }

  // -------------------------------------------------------------- running scripts
  runScript(k, depth = 0) {
    const lines = this.scene.scripts[k];
    if (!lines || !lines.length) return;           // an empty script does nothing (not even a log line)
    if (depth > 8) { this.log.errors.push({ t: this.now, msg: 'scripts calling scripts, more than 8 deep: stopped' }); return; }
    this.log.runs.push({ t: this.now, script: k });
    const ctx = { script: k, I: 0, depth, ifs: { done: false } };
    for (const c of lines) this.exec(c, ctx);
  }
  exec(c, ctx) {
    if (!c.pre) return this.execCmds(c.cmds, ctx);
    const args = c.pre.args.length ? this.evalValues(c.pre.args, ctx) : [];
    switch (c.pre.name) {
      case 'IF': ctx.ifs.done = !!args[0]; if (args[0]) this.execCmds(c.cmds, ctx); return;
      case 'ELIF': if (!ctx.ifs.done && args[0]) { ctx.ifs.done = true; this.execCmds(c.cmds, ctx); } return;
      case 'ELSE': if (!ctx.ifs.done) { ctx.ifs.done = true; this.execCmds(c.cmds, ctx); } return;
      case 'EVERY': {
        const key = ctx.script + ':' + c.line, mod = Math.max(1, args[0]);
        let n = (this.every.get(key) || 0) + 1;
        if (n >= mod) n = 0;
        this.every.set(key, n);
        if (n === 0) this.execCmds(c.cmds, ctx);
        return;
      }
      case 'PROB': if (Math.floor(this.rand() * 100) < args[0]) this.execCmds(c.cmds, ctx); return;
      case 'L': {
        const [a, b] = args, step = a <= b ? 1 : -1;
        for (let i = a; ; i += step) { ctx.I = i; this.execCmds(c.cmds, ctx); if (i === b) break; }
        return;
      }
      case 'DEL': this.schedule({ t: this.now + Math.max(1, args[0]), kind: 'del', cmds: c.cmds, ctx: { ...ctx, ifs: { done: false } } }); return;
    }
  }
  execCmds(cmds, ctx) {
    let left;
    for (const toks of cmds) left = this.run(toks, ctx);
    return left;
  }
  evalValues(toks, ctx) { const st = []; this.walk(toks, ctx, st, false); return st.reverse(); }
  run(toks, ctx) {
    const st = [];
    this.walk(toks, ctx, st, true);
    return st.length ? st[0] : undefined;
  }
  walk(toks, ctx, st, allowSet) {
    if ((this.budget += toks.length) > 2e6) throw new TTError('that ran too long (a loop that never ends?)');
    for (let i = toks.length - 1; i >= 0; i--) {
      const t = toks[i];
      if (isNum(t)) { st.push(wrap16(+t)); continue; }
      const o = OPS[t];
      if (allowSet && i === 0 && o.set !== undefined && st.length === o.set) {
        const a = []; for (let k = 0; k < o.set; k++) a.push(st.pop());
        o.write(this, a, ctx);
        continue;
      }
      const a = []; for (let k = 0; k < o.get; k++) a.push(st.pop());
      const v = o.read(this, a, ctx);
      if (o.ret) st.push(wrap16(v));
    }
  }
}

/** run a scene for a while: what the lessons' checks look at */
export function simulate(text, { ms = 4000, triggers = [], param = 0, seed = 1 } = {}) {
  const scene = parseScene(text);
  if (scene.errors.length) return { ok: false, errors: scene.errors, error: scene.errors[0].msg, line: scene.errors[0].line, scene };
  const tt = new Teletype({ seed, param }).load(scene);
  try {
    tt.boot();
    for (const [t, n] of [...triggers].sort((a, b) => a[0] - b[0])) { tt.runUntil(t); tt.trigger(n); }
    tt.runUntil(ms);
  } catch (e) {
    if (!(e instanceof TTError)) throw e;
    return { ok: false, error: e.message, scene, ...summary(tt) };
  }
  return { ok: true, scene, ms, ...summary(tt) };
}
function summary(tt) {
  return {
    tr: tt.log.tr, cv: tt.log.cv, notes: tt.log.notes, prints: tt.log.prints, runs: tt.log.runs, runtimeErrors: tt.log.errors,
    final: { cv: tt.cv.map((c, i) => tt.cvAt(i)), volts: tt.cv.map((c, i) => volts(tt.cvAt(i))), tr: [...tt.tr], vars: { ...tt.vars }, m: tt.m, mAct: tt.mAct, slew: [...tt.slew] },
  };
}
