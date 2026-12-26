// Time and patterns: clocks, routines, tasks, streams, patterns and events.
// A pattern is an object with embed(inval): a generator that yields its values. A clock wakes routines and event players in logical time.
import { Sym, Fn, Cls, Ev, List, S, cls, def, cdef, num, isNum, fl, sym, err, show, arr, now, call, bin, unary, OPS, UN, rrand, exprand, gauss, linlin, linexp, foldn, degreeToKey } from './lang.js';
import { Env, envAt } from './ugens.js';
import { emit, bundleAt, ctlVal, target, action, nextID, pairs } from './server.js';

// ---- clocks ----------------------------------------------------------------------------------------------------------------
export class Clock {
  constructor(cn, tempo = 1) { this.cn = cn; this.tempo = tempo; this.t0 = S.now; this.b0 = 0; this.q = []; this.bpb = 4; S.clocks.push(this); }
  beats(t = S.now) { return this.b0 + (t - this.t0) * this.tempo; }
  secs(b) { return this.t0 + (b - this.b0) / this.tempo; }
  setTempo(t) { if (!(t > 0)) err('a tempo has to be above zero', 'Tempo is in beats per second: 120 beats per minute is 120/60.'); this.b0 = this.beats(); this.t0 = S.now; this.tempo = t; }
  at(b, item) { this.q.push({ b, item, seq: S.seq++ }); }
  grid(quant, phase = 0) { const b = S.clock === this ? S.beat : this.beats(); return quant > 0 ? Math.ceil((b - phase) / quant - 1e-9) * quant + phase : b + phase; }
  first() { let m = null; for (const x of this.q) if (!m || x.b < m.b - 1e-9 || (Math.abs(x.b - m.b) <= 1e-9 && x.seq < m.seq)) m = x; return m; }
  show() { return this.cn === 'TempoClock' ? 'a TempoClock' : this.cn; }
}
/** run everything that is due before t seconds */
export function runClocks(t) {
  for (;;) {
    let c = null, m = null, at = Infinity;
    for (const k of S.clocks) { const x = k.first(); if (!x) continue; const s = k.secs(x.b); if (s < at - 1e-9 || (s <= at + 1e-9 && x.seq < m.seq)) { c = k; m = x; at = s; } }
    if (!m || at > t) break;
    c.q.splice(c.q.indexOf(m), 1); S.now = Math.max(S.now, at); S.clock = c; S.beat = m.b;
    if (++S.events > 40000) err('more than 40000 things happened: is something waiting for 0 seconds?', 'A loop with .wait of 0, or a pattern with \\dur 0, never lets time go on.');
    let d = null;
    try { d = wake(m.item, c); } catch (e) { S.failed(e); }
    if (isNum(d) && isFinite(num(d))) c.at(m.b + num(d), m.item);
    S.clock = S.main; S.beat = S.main.beats();
  }
  S.now = Math.max(S.now, t); S.clock = S.main; S.beat = S.main.beats();
}
function wake(x, c) {
  if (typeof x === 'function') return x(c);
  if (x.awake) return x.awake(c);
  return now(call(x, [fl(S.beat), fl(S.now), c]));
}
const theClock = r => r instanceof Cls ? r.n === 'TempoClock' ? S.main : S.sys : r;
const clockOf = c => c === undefined || c === null ? S.clock : theClock(c);
const quantOf = q => q === null || q === undefined ? [0, 0] : isNum(q) ? [num(q), 0] : Array.isArray(q) ? [num(q[0] ?? 0), num(q[1] ?? 0)] : [num(q.quant ?? 0), num(q.phase ?? 0)];
const startAt = (c, q) => c.grid(...quantOf(q));

cls('Clock'); cls('TempoClock', 'Clock'); cls('SystemClock', 'Clock'); cls('AppClock', 'Clock');
cdef('TempoClock', 'new', 'tempo beats seconds queueSize', (r, t = 1, b = 0) => { const c = new Clock('TempoClock', num(t)); c.b0 = num(b ?? 0); return c; }); cdef('TempoClock', 'default', '', () => S.main);
const clk = (sel, names, f) => { cdef('Clock', sel, names, (r, ...a) => f(theClock(r), ...a)); def('Clock', sel, names, f); };
clk('sched', 'delta item', (c, d, f) => { c.at((S.clock === c ? S.beat : c.beats()) + num(d), f); }); clk('schedAbs', 'beat item', (c, b, f) => { c.at(num(b), f); });
clk('play', 'task quant', (c, f, q) => { c.at(startAt(c, q), f); }); clk('tempo', '', c => fl(c.tempo)); clk('tempo_', 'newTempo', (c, t) => { c.setTempo(num(t)); }); clk('beats', '', c => fl(S.clock === c ? S.beat : c.beats())); clk('seconds', '', () => fl(S.now)); clk('beatDur', '', c => fl(1 / c.tempo));
clk('beatsPerBar', '', c => c.bpb); clk('beatsPerBar_', 'n', (c, n) => { c.bpb = num(n); }); clk('nextTimeOnGrid', 'quant phase', (c, q = 1, p = 0) => fl(c.grid(num(q), num(p)))); clk('nextBar', '', c => fl(c.grid(c.bpb))); clk('timeToNextBeat', 'quant', (c, q = 1) => fl(c.grid(num(q)) - c.beats())); clk('bar', '', c => Math.floor(c.beats() / c.bpb)); clk('beatInBar', '', c => fl(c.beats() % c.bpb));
clk('clear stop', '', c => { c.q = []; }); clk('permanent_', 'v', () => {});
cls('CmdPeriod'); cdef('CmdPeriod', 'run', '', () => { for (const c of S.clocks) c.q = []; S.players.clear(); emit(['/g_freeAll', 0], ['/g_new', 1, 0, 0]); });

// ---- routines and tasks ------------------------------------------------------------------------------------------------------
export class Routine {
  constructor(f, cn = 'Routine') { this.cn = cn; this.f = f; this.reset(); }
  reset() { this.g = null; this.over = false; this.stopped = false; this.clock = this.clock || S.clock; }
  next(v = null) {
    if (this.over || this.stopped) return null;
    const old = S.thread, first = !this.g; S.thread = this; if (first) this.g = call(this.f, [v]);
    try { const r = first ? this.g.next() : this.g.next(v); if (r.done) { this.over = true; return null; } return r.value; } catch (e) { this.over = true; throw e; } finally { S.thread = old; }
  }
  awake(c) { this.live = true; if (this.stopped) { this.live = false; return null; } this.clock = c; const d = this.next(fl(S.beat)); if (d === null) this.live = false; return d && d.cn === 'Rest' ? d.value : d; }
  play(c, q) { if (this.live) return; this.live = true; this.clock = c; const me = { awake: k => this.token === me ? this.awake(k) : null }; this.token = me; c.at(startAt(c, q), me); }
  stop() { this.stopped = true; this.live = false; this.token = null; }
}
cls('Stream', 'AbstractFunction'); cls('Thread', 'Stream'); cls('Routine', 'Thread'); cls('PauseStream', 'Stream'); cls('Task', 'PauseStream'); cls('EventStreamPlayer', 'PauseStream');
cdef('Routine', 'new', 'func stackSize randSeed', (r, f) => new Routine(f)); cdef('Routine', 'run', 'func stackSize clock quant', (r, f, x, c, q) => { const t = new Routine(f); t.play(clockOf(c), q); return t; }); cdef('Task', 'new', 'func clock', (r, f, c) => { const t = new Routine(f, 'Task'); t.home = c; return t; });
def('Routine', 'play', 'clock quant', (r, c, q) => { r.play(clockOf(c), q); }); def('Task', 'play start resume', 'argClock doReset quant', (r, c, x, q) => { if (x === true) r.reset(); r.stopped = false; r.play(clockOf(c ?? r.home), q); });
for (const c of ['Routine', 'Task']) { def(c, 'stop', '', r => { r.stop(); }); def(c, 'reset', '', r => { r.reset(); }); def(c, 'isPlaying', '', r => !!r.live && !r.over); }
def('Task', 'pause', '', r => { r.stop(); });
def('Thread', 'clock', '', r => r.clock); def('Thread', 'beats', '', r => fl(S.beat)); def('Thread', 'seconds', '', () => fl(S.now)); def('Thread', 'randSeed_', 'seed', (r, s) => { S.reseed(num(s)); });
cls('ThisThread', 'Thread'); def('ThisThread', 'clock', '', () => S.clock);
def('Function', 'fork', 'clock quant stackSize', (r, c, q) => { const t = new Routine(r); t.play(clockOf(c), q); return t; });
def('Function', 'r', '', r => new Routine(r)); def('Function', 'defer', 'delta', (r, d = 0) => { S.sys.at(S.sys.beats() + num(d ?? 0), r); }); def('Function', 'awake', '', r => r);
cdef('Main', 'elapsedTime', '', () => fl(S.now));

// ---- streams -------------------------------------------------------------------------------------------------------------------
export class Stream { constructor(p) { this.cn = 'Stream'; this.p = p; this.g = null; this.over = false; } next(v = null) { if (this.over) return null; const first = !this.g; if (first) this.g = this.p.embed(v); const r = first ? this.g.next() : this.g.next(v); if (r.done) { this.over = true; return null; } return r.value; } reset() { this.g = null; this.over = false; } }
class Const { constructor(v) { this.cn = 'Stream'; this.v = v; } next() { return this.v; } reset() {} }
export const isPat = v => v instanceof P, isStream = v => v instanceof Stream || v instanceof Const || v instanceof Routine;
export const stream = v => isPat(v) ? new Stream(v) : v instanceof Env ? new Stream(new P('Env', function* (i) { const t0 = S.beat; let t = 0; for (;;) { yield fl(envAt(v, t)); t = S.beat - t0; } })) : isStream(v) ? v : new Const(v);
const nextOf = (s, v = null) => s.next(v);
function* embed(v, i) { if (isPat(v)) return yield* v.embed(i); if (isStream(v) && !(v instanceof Const)) { for (;;) { const x = nextOf(v, i); if (x === null) return i; i = yield x; } } return yield v; }
def('Stream', 'next value', 'inval', (r, v = null) => r.next(v)); def('Stream', 'reset', '', r => { r.reset(); }); def('Stream', 'nextN', 'n inval', (r, n, v = null) => Array.from({ length: num(n) }, () => r.next(v)));
def('Stream', 'all', 'inval', (r, v = null) => { const o = []; for (;;) { const x = r.next(v); if (x === null) return o; o.push(x); if (o.length > 1e5) err('this stream has no end'); } }); def('Stream', 'do', 'function', function* (r, f) { for (let i = 0; ; i++) { const x = r.next(null); if (x === null) return; if (i > 1e5) err('this stream has no end'); yield* call(f, [x, i]); } });
def('Stream', 'asStream', '', r => r);

// ---- patterns ------------------------------------------------------------------------------------------------------------------
export class P { constructor(cn, embed) { this.cn = cn; this.embed = embed; } }
cls('Pattern', 'AbstractFunction');
const reps = v => v instanceof Fn ? num(now(call(v))) : num(v ?? Infinity, 'repeats'), lst = (v, n) => v instanceof List ? v.a : Array.isArray(v) ? v : err(`${n} needs a list, and ${show(v)} came`, `Write ${n}([…]), with square brackets.`);
/** pat('Pseq', 'list repeats offset', (list, repeats, offset) => function* (inval) { … }) */
const pat = (cn, names, make, sup = 'Pattern') => { cls(cn, sup); cdef(cn, 'new', names, (r, ...a) => new P(cn, make(...a))); };
const guard = g => { if (++S.idle > 2e5) err(`${g} goes round without giving a value`, 'An empty list with inf repeats never answers.'); };
pat('Pseq', 'list repeats offset', (l, n = 1, o = 0) => { l = lst(l, 'Pseq'); return function* (i) { const k = reps(n); for (let r = 0; r < k; r++) { guard('Pseq'); for (let j = 0; j < l.length; j++) i = yield* embed(l[(j + num(o)) % l.length], i); } return i; }; });
pat('Pser', 'list repeats offset', (l, n = 1, o = 0) => { l = lst(l, 'Pser'); return function* (i) { const k = reps(n); for (let j = 0; j < k; j++) i = yield* embed(l[(j + num(o)) % l.length], i); return i; }; });
pat('Prand', 'list repeats', (l, n = 1) => { l = lst(l, 'Prand'); return function* (i) { const k = reps(n); for (let j = 0; j < k; j++) i = yield* embed(l[Math.floor(S.rnd() * l.length)], i); return i; }; });
pat('Pxrand', 'list repeats', (l, n = 1) => { l = lst(l, 'Pxrand'); return function* (i) { const k = reps(n); let x = Math.floor(S.rnd() * l.length); for (let j = 0; j < k; j++) { x = l.length < 2 ? 0 : (x + 1 + Math.floor(S.rnd() * (l.length - 1))) % l.length; i = yield* embed(l[x], i); } return i; }; });
pat('Pwrand', 'list weights repeats', (l, w, n = 1) => { l = lst(l, 'Pwrand'); return function* (i) { const k = reps(n), ws = isPat(w) ? stream(w) : null; for (let j = 0; j < k; j++) { const W = arr(ws ? ws.next(i) : w); let x = S.rnd(), q = 0; for (; q < l.length - 1; q++) { x -= num(W[q] ?? 0); if (x < 0) break; } i = yield* embed(l[q], i); } return i; }; });
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(S.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
pat('Pshuf', 'list repeats', (l, n = 1) => { l = lst(l, 'Pshuf'); return function* (i) { const o = shuffle(l), k = reps(n); for (let r = 0; r < k; r++) { guard('Pshuf'); for (const x of o) i = yield* embed(x, i); } return i; }; });
pat('Place', 'list repeats offset', (l, n = 1) => { l = lst(l, 'Place'); return function* (i) { const k = reps(n); for (let r = 0; r < k; r++) { guard('Place'); for (const x of l) i = yield* embed(Array.isArray(x) ? x[r % x.length] : x, i); } return i; }; });
pat('Pslide', 'list repeats len step start wrapAtEnd', (l, n = 1, len = 3, st = 1, s0 = 0) => { l = lst(l, 'Pslide'); return function* (i) { const k = reps(n); let p = num(s0); for (let r = 0; r < k; r++) { for (let j = 0; j < num(len); j++) i = yield* embed(l[OPS['%'](p + j, l.length)], i); p += num(st); } return i; }; });
/** patterns that compute numbers: every argument may itself be a pattern */
const numeric = (cn, names, dflt, f) => pat(cn, names + ' length', (...a) => function* (i) { const n = reps(a[dflt.length]), s = dflt.map((d, k) => stream(a[k] ?? d)); const st = {}; for (let j = 0; j < n; j++) { const v = s.map(x => x.next(i)); if (v.includes(null)) return i; i = yield Array.isArray(v[0]) || Array.isArray(v[1]) ? Array.from({ length: Math.max(...v.map(x => arr(x).length)) }, (_, q) => f(v.map(x => arr(x)[q % arr(x).length]), st)) : f(v, st); } return i; });
const Z = fl(0), ONE = fl(1);
numeric('Pwhite', 'lo hi', [Z, ONE], ([a, b]) => rrand(a, b)); numeric('Pexprand', 'lo hi', [fl(0.0001), ONE], ([a, b]) => exprand(a, b));
numeric('Pgauss', 'mean dev', [Z, ONE], ([m, d]) => fl(gauss(num(m), num(d)))); numeric('Pcauchy', 'mean spread', [Z, ONE], ([m, d]) => fl(num(m) + num(d) * Math.tan(Math.PI * (S.rnd() - 0.5)))); numeric('Ppoisson', 'mean', [ONE], ([m]) => { const L = Math.exp(-num(m)); let k = 0, p = 1; do { k++; p *= S.rnd(); } while (p > L); return k - 1; });
numeric('Plprand', 'lo hi', [Z, ONE], ([a, b]) => { const x = rrand(a, b), y = rrand(a, b); return num(x) < num(y) ? x : y; }); numeric('Phprand', 'lo hi', [Z, ONE], ([a, b]) => { const x = rrand(a, b), y = rrand(a, b); return num(x) > num(y) ? x : y; });
numeric('Pbrown', 'lo hi step', [Z, ONE, fl(0.125)], ([a, b, s], q) => { q.v = q.v === undefined ? rrand(a, b) : (x => typeof x === 'number' ? foldn(x, num(a), num(b)) : fl(foldn(x.v, num(a), num(b))))(bin('+', q.v, typeof s === 'number' ? rrand(-s, s) : fl(num(s) * (2 * S.rnd() - 1)))); return q.v; });
numeric('Pgbrown', 'lo hi step', [ONE, fl(2), fl(0.125)], ([a, b, s], q) => { q.v = q.v === undefined ? rrand(a, b) : fl(foldn(num(q.v) * (1 + num(s) * (2 * S.rnd() - 1)), num(a), num(b))); return q.v; });
pat('Pseries', 'start step length', (a = 0, s = 1, n) => function* (i) { const k = reps(n), st = stream(s); let v = a; for (let j = 0; j < k; j++) { const d = st.next(i); if (d === null) return i; i = yield v; v = bin('+', v, d); } return i; });
pat('Pgeom', 'start grow length', (a = 1, s = 1, n) => function* (i) { const k = reps(n), st = stream(s); let v = a; for (let j = 0; j < k; j++) { const d = st.next(i); if (d === null) return i; i = yield v; v = bin('*', v, d); } return i; });
pat('Pn', 'pattern repeats key', (p, n) => function* (i) { const k = reps(n); for (let j = 0; j < k; j++) { guard('Pn'); i = yield* embed(p, i); } return i; });
pat('Pfin', 'count pattern', (n, p) => function* (i) { const s = stream(p); for (let j = 0; j < reps(n); j++) { const v = s.next(i); if (v === null) return i; i = yield v; } return i; });
const dupp = (n, p) => function* (i) { const s = stream(p), k = stream(n); for (;;) { const v = s.next(i), c = k.next(i); if (v === null || c === null) return i; for (let j = 0; j < num(c); j++) i = yield v; } };
pat('Pdup', 'n pattern', dupp); pat('Pstutter', 'n pattern', dupp);
pat('Pclump', 'n pattern', (n, p) => function* (i) { const s = stream(p), k = stream(n); for (;;) { const c = k.next(i); if (c === null) return i; const o = []; for (let j = 0; j < num(c); j++) { const v = s.next(i); if (v === null) { if (o.length) yield o; return i; } o.push(v); } i = yield o; } });
const inEnv = (f, i) => now(call(f, [i])); // the event comes in as the argument; ~names are not set, as in the real one
pat('Pfunc', 'nextFunc resetFunc', f => function* (i) { for (;;) { const v = inEnv(f, i); if (v === null) return i; i = yield v; } }); pat('Pfuncn', 'func repeats', (f, n = 1) => function* (i) { for (let j = 0; j < reps(n); j++) i = yield inEnv(f, i); return i; });
pat('Plazy', 'func', f => function* (i) { return yield* embed(inEnv(f, i), i); }); const rout = f => function* (i) { const v = yield* call(f, [i]); return v instanceof Ev ? v : i; }; pat('Prout', 'func', rout); pat('Proutine', 'func', rout);
pat('Pkey', 'key repeats', (k, n) => function* (i) { for (let j = 0; j < reps(n); j++) { const v = i instanceof Ev ? i.get(k) : null; if (v === null) return i; i = yield v; } return i; });
pat('Pswitch', 'list which', (l, w) => function* (i) { const s = stream(w); for (;;) { const k = s.next(i); if (k === null) return i; i = yield* embed(l[OPS['%'](Math.floor(num(k)), l.length)], i); } });
pat('Pswitch1', 'list which', (l, w) => function* (i) { const s = stream(w), L = l.map(stream); for (;;) { const k = s.next(i); if (k === null) return i; const v = L[OPS['%'](Math.floor(num(k)), L.length)].next(i); if (v === null) return i; i = yield v; } });
pat('Pif', 'condition iftrue iffalse default', (c, a, b) => function* (i) { const s = stream(c), A = stream(a), B = stream(b); for (;;) { const k = s.next(i); if (k === null) return i; const v = (k === true ? A : B).next(i); if (v === null) return i; i = yield v; } });
pat('Ptuple', 'list repeats', (l, n = 1) => function* (i) { for (let j = 0; j < reps(n); j++) { const L = l.map(stream); for (;;) { const v = L.map(s => s.next(i)); if (v.includes(null)) break; i = yield v; } } return i; });
pat('Pconst', 'sum pattern tolerance', (sum, p) => function* (i) { const s = stream(p); let left = num(sum); for (;;) { const v = s.next(i); if (v === null) return i; if (num(v) >= left - 0.001) return yield (typeof v === 'number' && Number.isInteger(left) ? left : fl(left)); left -= num(v); i = yield v; } });
pat('Pseg', 'levels durs curves repeats', (l, d, c = sym('lin'), n = 1) => function* (i) { const lv = Array.isArray(l) ? l : null; const L = stream(lv ? new P('Pseq', function* (x) { for (const v of lv) x = yield* embed(v, x); return x; }) : l), T = stream(Array.isArray(d) ? new P('Pseq', function* (x) { for (;;) for (const v of d) x = yield* embed(v, x); }) : d); let a = L.next(i), t0 = S.beat; for (;;) { const b = L.next(i), t = T.next(i); if (b === null || t === null) return i; const e = new Env([a, b], [t], c, null, null); while (S.beat < t0 + num(t) - 1e-6) i = yield fl(envAt(e, S.beat - t0)); t0 += num(t); a = b; } });
pat('Ptrace', 'pattern key printStream prefix', p => tracer(p));
const tracer = (p, pre = '') => function* (i) { const s = stream(p); for (;;) { const v = s.next(i); if (v === null) return i; S.post(pre + show(v)); i = yield v; } };

for (const c of ['Pbinop', 'Punop', 'Pcollect', 'Pselect', 'Pchain']) cls(c, 'Pattern');
const mapP = (cn, f) => new P(cn, f);
def('Pattern', 'asStream iter', '', r => new Stream(r)); def('Stream', 'collect', 'func', (r, f) => mapS(r, f)); def('Pattern', 'collect', 'func', (r, f) => mapP('Pcollect', function* (i) { const s = stream(r); for (;;) { const v = s.next(i); if (v === null) return i; i = yield now(call(f, [v, i])); } }));
const mapS = (r, f) => new Stream(mapP('Pcollect', function* (i) { for (;;) { const v = r.next(i); if (v === null) return i; i = yield now(call(f, [v, i])); } }));
for (const [m, want] of [['select', true], ['reject', false]]) def('Pattern', m, 'func', (r, f) => mapP('Pselect', function* (i) { const s = stream(r); for (;;) { const v = s.next(i); if (v === null) return i; guard(m); if (now(call(f, [v])) === want) i = yield v; } }));
def('Pattern', 'trace', 'key printStream prefix', (r, k, p, pre = '') => mapP('Ptrace', tracer(r, pre))); def('Pattern', 'repeat loop', 'repeats', (r, n) => mapP('Pn', function* (i) { for (let j = 0; j < reps(n); j++) { guard('repeat'); i = yield* embed(r, i); } return i; }));
def('Pattern', 'keep', 'n', (r, n) => mapP('Pfin', function* (i) { const s = stream(r); for (let j = 0; j < num(n); j++) { const v = s.next(i); if (v === null) return i; i = yield v; } return i; }));
def('Pattern', 'nextN', 'n', (r, n) => { const s = stream(r); return Array.from({ length: num(n) }, () => s.next(null)); });
def('Pattern', '<>', 'aPattern', (r, q) => chain([r, q])); def('Pattern', '++', 'aPattern', (r, q) => mapP('Pseq', function* (i) { i = yield* embed(r, i); return yield* embed(q, i); }));
for (const [m, f] of [['linlin', linlin], ['linexp', linexp]]) def('Pattern', m, 'inMin inMax outMin outMax', (r, ...a) => mapP('Pcollect', function* (i) { const s = stream(r); for (;;) { const v = s.next(i); if (v === null) return i; i = yield fl(f(num(v), ...a.map(x => num(x)))); } }));
/** a op b where one side is a pattern (or a stream, or a Rest) */
export function patBin(o, a, b) {
  if (isPat(a) || isPat(b)) { if (!(o in OPS) && o !== '==' && o !== '!=') return undefined; return mapP('Pbinop', function* (i) { const x = stream(a), y = stream(b); for (;;) { const u = x.next(i), v = y.next(i); if (u === null || v === null) return i; i = yield bin(o, u, v); } }); }
  if (isStream(a) || isStream(b)) { if (!(o in OPS)) return undefined; const x = stream(a), y = stream(b); return new Stream(mapP('Pbinop', function* (i) { for (;;) { const u = x.next(i), v = y.next(i); if (u === null || v === null) return i; i = yield bin(o, u, v); } })); }
  if (a && a.cn === 'Rest' && o in OPS) return rest(bin(o, a.value, b && b.cn === 'Rest' ? b.value : b)); if (b && b.cn === 'Rest' && o in OPS && isNum(a)) return rest(bin(o, a, b.value));
  return undefined;
}
export function patUn(o, a) { if (!isPat(a)) return a && a.cn === 'Rest' ? rest(unary(o, a.value)) : undefined; return mapP('Punop', function* (i) { const s = stream(a); for (;;) { const v = s.next(i); if (v === null) return i; i = yield unary(o, v); } }); }
for (const o of Object.keys(OPS)) def('Pattern', o, 'aNumber', (r, b = 1) => patBin(o, r, b)); for (const o in UN) def('Pattern', o, '', r => patUn(o, r));
const rest = v => ({ cn: 'Rest', value: v, show: () => `Rest(${show(v)})` }); cls('Rest'); cdef('Rest', 'new', 'dur', (r, d = 1) => rest(d)); def('Rest', 'value dur', '', r => r.value);

// ---- event patterns ----------------------------------------------------------------------------------------------------------------
const kv = (a, n) => { if (a.length % 2) err(`${n} should have even number of args.`, 'Names and values come in pairs: \\degree, 3, \\dur, 0.5. Look for a missing comma or value.'); return a; };
function* bind(a, i) {
  const L = a.map((x, k) => k % 2 ? stream(x) : x);
  for (;;) {
    if (i === null) return null; if (!(i instanceof Ev)) err('Pbind needs an event to fill', 'Ask its stream with .next(()) and not with .next.');
    for (let k = 0; k < L.length; k += 2) {
      const v = L[k + 1].next(i); if (v === null) return i;
      if (Array.isArray(L[k])) L[k].forEach((n, j) => i.put(n, arr(v)[j] ?? null)); else i.put(L[k], v);
    }
    i = yield i;
  }
}
pat('Pbind', '...', (...a) => { kv(a, 'Pbind'); return i => bind(a, i); });
pat('Pbindf', 'pattern ...', (p, ...a) => { kv(a, 'Pbindf'); return function* (i) { const s = stream(p), L = a.map((x, k) => k % 2 ? stream(x) : x); for (;;) { const e = s.next(i); if (e === null) return i; for (let k = 0; k < L.length; k += 2) { const v = L[k + 1].next(e); if (v === null) return i; e.put(L[k], v); } i = yield e; } }; });
const chain = l => mapP('Pchain', function* (i) { const s = l.map(stream).reverse(); for (;;) { let e = i; for (const x of s) { e = x.next(e); if (e === null) return i; } i = yield e; } }); cls('Pchain', 'Pattern'); cdef('Pchain', 'new', '...', (r, ...a) => chain(a));
pat('Pmono', 'name ...', (name, ...a) => { kv(a, 'Pmono'); return function* (i) { let id = null; const g = bind(a, i); try { for (let r = g.next(); !r.done; r = g.next(i)) { const e = r.value; if (id === null) { id = nextID(); e.put(sym('type'), sym('monoNote')); } else e.put(sym('type'), sym('monoSet')); e.put(sym('instrument'), name); e.put(sym('id'), id); i = yield e; } } finally { if (id !== null) bundleAt(S.now + lat(), [['/n_set', id, 'gate', 0]]); } return i; }; });
const eventDelta = e => { let d = e.get(sym('delta')); if (d === null) d = bin('*', e.get(sym('dur')) ?? 1, e.get(sym('stretch')) ?? 1); return d && d.cn === 'Rest' ? num(d.value) : num(d, 'dur'); };
const silent = (i, d) => { const e = i instanceof Ev ? i.copy() : new Ev(); e.put(sym('type'), sym('rest')); e.put(sym('delta'), fl(d)); return e; };
/** several event streams at once: [time, pattern] pairs */
const par = (l, n) => function* (i) {
  const k = reps(n);
  for (let r = 0; r < k; r++) {
    const q = l.map(([t, p], j) => ({ t, j, s: stream(p) })); let at = 0;
    while (q.length) {
      q.sort((a, b) => Math.abs(a.t - b.t) < 1e-9 ? a.j - b.j : a.t - b.t); const x = q[0];
      if (x.t > at + 1e-9) { const e = silent(i, x.t - at); at = x.t; i = yield e; }
      const e = x.s.next(i.copy()); if (e === null) { q.shift(); if (!q.length && x.end > at + 1e-9) { const w = silent(i, x.end - at); at = x.end; i = yield w; } continue; }
      const d = eventDelta(e); x.t = at + d; const last = Math.max(0, ...q.map(z => z.end || 0), x.t); for (const z of q) z.end = last;
      const nx = Math.min(...q.map(z => z.t)); const o = e.copy(); o.put(sym('delta'), fl(Math.max(0, nx - at))); if (e.get(sym('sustain')) === null) o.put(sym('sustain'), fl(num(e.get(sym('dur'))?.value ?? e.get(sym('dur')) ?? 1) * num(val(e, 'legato')) * num(val(e, 'stretch')))); at = nx; i = yield o;
    }
  }
  return i;
};
pat('Ppar', 'list repeats', (l, n = 1) => par(l.map(p => [0, p]), n)); pat('Ptpar', 'list repeats', (l, n = 1) => par(Array.from({ length: l.length / 2 }, (_, i) => [num(l[2 * i]), l[2 * i + 1]]), n));
pat('Pfindur', 'dur pattern tolerance', (d, p) => i => findur(num(d), stream(p), i));
export function* findur(left, s, i) { for (;;) { const e = s.next(i); if (e === null) return i; const x = eventDelta(e); if (x >= left - 0.001) { e.put(sym('delta'), fl(left)); if (e.get(sym('sustain')) === null) e.put(sym('sustain'), fl(Math.min(left, x * num(val(e, 'legato'))))); i = yield e; return i; } left -= x; i = yield e; } }

// ---- events ------------------------------------------------------------------------------------------------------------------------
const DEF = { type: sym('note'), instrument: sym('default'), dur: 1, stretch: 1, legato: fl(0.8), strum: 0, lag: 0, timingOffset: 0, octave: 5, root: 0, gtranspose: 0, ctranspose: 0, mtranspose: 0, harmonic: 1, detune: 0, stepsPerOctave: 12, octaveRatio: 2, degree: 0, scale: [0, 2, 4, 5, 7, 9, 11], amp: fl(0.1), pan: 0, out: 0, trig: fl(0.5), addAction: 0 };
/** a key of an event, or what the event works out for it */
function val(e, k) {
  const v = e.get(sym(k)); if (v !== null) { if (!(v instanceof Fn)) return v; const old = S.env; S.env = e; try { return now(call(v)); } finally { S.env = old; } }
  const o = (n, ...a) => n(...a.map(x => val(e, x))), each = (f, ...a) => { const n = Math.max(...a.map(x => Array.isArray(x) ? x.length : 0)); return n ? Array.from({ length: n }, (_, i) => f(...a.map(x => Array.isArray(x) ? x[i % x.length] : x))) : f(...a); };
  switch (k) {
    case 'note': return o((d, m, sc, st) => each(x => degreeToKey(x, sc instanceof Object && sc.cn === 'Scale' ? sc.degrees : arr(sc), num(st)), bin('+', d, m)), 'degree', 'mtranspose', 'scale', 'stepsPerOctave');
    case 'midinote': return o((n, g, r, st, oc) => bin('+', bin('*', bin('+', bin('/', bin('+', bin('+', n, g), r), st), bin('-', oc, 5)), 12), 60), 'note', 'gtranspose', 'root', 'stepsPerOctave', 'octave');
    case 'freq': return o((m, c, h) => bin('*', unary('midicps', bin('+', m, c)), h), 'midinote', 'ctranspose', 'harmonic');
    case 'detunedFreq': return bin('+', val(e, 'freq'), val(e, 'detune'));
    case 'amp': { const d = e.get(sym('db')); return d === null ? DEF.amp : unary('dbamp', d); }
    case 'sustain': return bin('*', bin('*', val(e, 'dur'), val(e, 'legato')), val(e, 'stretch'));
  }
  return DEF[k] ?? null;
}
const isRest = e => { const t = e.get(sym('type')); if (t && t.n === 'rest') return true; for (const [, v] of e.m) if (v && (v.cn === 'Rest' || (v instanceof Sym && ['rest', '', 'r'].includes(v.n) && v.n !== undefined))) return true; return false; };
const lat = () => S.ivars.s.latency === null ? 0 : num(S.ivars.s.latency);
export function playEvent(e, c = S.clock) {
  if (isRest(e)) return e;
  const type = val(e, 'type').n, when = S.now + lat() + num(val(e, 'timingOffset')) / c.tempo + num(val(e, 'lag'));
  if (type === 'set' || type === 'monoSet') { const id = arr(e.get(sym('id'))), a = e.get(sym('args')); const names = type === 'set' && a !== null ? arr(a).filter(x => x instanceof Sym).map(x => x.n) : ['freq', 'amp', 'pan', ...[...e.m.keys()].map(k => k.n)]; const kv = []; for (const n of new Set(names)) { if (['id', 'type', 'args', 'instrument', 'dur', 'delta'].includes(n)) continue; const v = val(e, n === 'freq' ? 'detunedFreq' : n); if (v !== null && (isNum(v) || Array.isArray(v))) kv.push(n, ctlVal(arr(v)[0])); } bundleAt(when, id.map(i => ['/n_set', num(i), ...kv])); return e; }
  if (type !== 'note' && type !== 'monoNote' && type !== 'on') return err(`the event type \\${type} is not in this small SuperCollider`, 'Known: \\note, \\rest and \\set.');
  const name = (x => Array.isArray(x) ? x[0] : x)(val(e, 'instrument')); const nm = name.n ?? name, g = S.descs.get(nm), keys = g ? g.controls.map(x => x.name) : ['freq', 'amp', 'pan', 'out'];
  const a = []; for (const k of keys) { if (k === 'gate') continue; const v = val(e, k === 'freq' ? 'detunedFreq' : k); if (v !== null && !(v instanceof Fn) && !(v instanceof Sym && !/^c\d/.test(v.n))) a.push([k, v instanceof Object && v.cn === 'Scale' ? 0 : v]); }
  const sus = val(e, 'sustain'), n = Math.max(1, ...a.map(([, v]) => Array.isArray(v) ? v.length : 1), arr(sus).length), pick = (v, i) => Array.isArray(v) ? v[i % v.length] : v, strum = num(val(e, 'strum')) / c.tempo;
  if (a.some(([, v]) => Array.isArray(v) && !v.length)) return e;
  const gated = !g || keys.includes('gate'), group = val(e, 'group'), tg = group === null ? 1 : target(group), act = action(val(e, 'addAction')), ids = [];
  for (let i = 0; i < n; i++) { const id = type === 'monoNote' ? num(e.get(sym('id'))) : gated || e.get(sym('id')) === null ? nextID() : num(e.get(sym('id'))); ids.push(id); const t = when + strum * i; bundleAt(t, [['/s_new', String(nm), id, act, tg, ...a.flatMap(([k, v]) => [k, ctlVal(pick(v, i), `\\${k}`)])]]); if (gated && type === 'note') { const off = t + Math.max(0, num(ctlVal(pick(sus, i)))) / c.tempo; S.sys.at(S.sys.beats(Math.max(S.now, off - lat())), () => { bundleAt(off, [['/n_set', id, 'gate', 0]]); return null; }); } }
  if (type === 'note') e.put(sym('id'), ids.length > 1 ? ids : ids[0]);
  return e;
}
def('Event', 'play', '', r => playEvent(r)); def('Event', 'delta', '', r => fl(eventDelta(r))); cdef('Event', 'default silent', '', () => new Ev());
export class Player {
  constructor(p, proto) { this.cn = 'EventStreamPlayer'; this.p = p; this.s = stream(p); this.proto = proto || new Ev(); this.muted = false; }
  play(c, q) { if (this.token) return; this.clock = c; const me = { awake: k => this.token === me ? this.awake(k) : null }; this.token = me; S.players.add(this); c.at(startAt(c, q), me); }
  awake(c) { let e; S.idle = 0; try { e = this.s.next(this.proto.copy()); } catch (x) { this.token = null; throw x; } if (e === null) { this.token = null; S.players.delete(this); return null; } if (!(e instanceof Ev)) err(`a pattern that plays has to give events, and ${show(e)} came`, 'Put it inside a Pbind: Pbind(\\degree, …).play'); const d = eventDelta(e); if (!this.muted) playEvent(e, c); return fl(d); }
  stop() { this.token = null; S.players.delete(this); if (this.s.g && this.s.g.return) this.s.g.return(); this.s = stream(this.p); }
}
def('Pattern', 'play', 'clock protoEvent quant', (r, c, p, q) => { const x = new Player(r, p); x.play(clockOf(c), q); return x; }); def('Pattern', 'asEventStreamPlayer', 'protoEvent', (r, p) => new Player(r, p));
def('EventStreamPlayer', 'play resume start', 'argClock doReset quant', (r, c, x, q) => { r.play(clockOf(c), q); }); def('EventStreamPlayer', 'stop', '', r => { r.stop(); }); def('EventStreamPlayer', 'pause', '', r => { r.token = null; }); def('EventStreamPlayer', 'reset', '', r => { r.s = stream(r.p); }); def('EventStreamPlayer', 'isPlaying', '', r => !!r.token); def('EventStreamPlayer', 'mute', '', r => { r.muted = true; }); def('EventStreamPlayer', 'unmute', '', r => { r.muted = false; });

// ---- scales -------------------------------------------------------------------------------------------------------------------------
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], ionian: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], locrian: [0, 1, 3, 5, 6, 8, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11], majorPentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10], whole: [0, 2, 4, 6, 8, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const scale = (name, d) => ({ cn: 'Scale', name, degrees: d, show: () => `Scale.${name}` });
cls('Scale'); for (const k in SCALES) cdef('Scale', k, '', () => scale(k, SCALES[k])); cdef('Scale', 'new', 'degrees pitchesPerOctave tuning name', (r, d) => scale('new', arr(d)));
def('Scale', 'degrees semitones asArray', '', r => r.degrees); def('Scale', 'at', 'index', (r, i) => r.degrees[OPS['%'](num(i), r.degrees.length)]); def('Scale', 'size', '', r => r.degrees.length); def('Scale', 'choose', '', r => r.degrees[Math.floor(S.rnd() * r.degrees.length)]); def('Scale', 'degreeToFreq', 'degree rootFreq octave', (r, d, f, o = 0) => fl(num(f) * 2 ** (num(degreeToKey(d, r.degrees)) / 12 + num(o))));
