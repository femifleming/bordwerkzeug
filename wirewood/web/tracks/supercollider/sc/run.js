// One run: the blocks of the editor one after another, time, and the sound that comes out. Nothing plays here.
import { Sym, F, setSession, topScope, forkClasses, addClasses, ev, now, show, ScError, Ev } from './lang.js';
import { units, parse } from './parse.js';
import { ugBin, ugUn } from './ugens.js';
import { SoundServer } from './server.js';
import { Clock, runClocks, stream, patBin, patUn, Routine } from './patterns.js';

const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** an SC value as plain JavaScript, for the checks */
export const js = v => v instanceof F ? v.v : v instanceof Sym ? v.n : Array.isArray(v) ? v.map(js) : v === null || typeof v !== 'object' ? v : show(v);
const DEFAULT = String.raw`SynthDef(\default, { arg out = 0, freq = 440, amp = 0.1, pan = 0, gate = 1;
  var z = LPF.ar(VarSaw.ar(freq * [1, 1.003], 0, 0.3).sum, (freq * 6).min(12000));
  OffsetOut.ar(out, Pan2.ar(z * Linen.kr(gate, 0.01, 0.7, 0.3, 2), pan, amp)) }).add`;

/** opt: { dur, seed, every: seconds between two blocks, jitter, classes: a class file, probe: { name: 'expression' } } */
export function run(code, { dur = 4, seed = 1, every = 0.05, jitter = 0, classes = '', probe = {} } = {}) {
  const undo = forkClasses(), out = [], errors = []; let half = false;
  const post = (t, open) => { if (half) out[out.length - 1] += t; else out.push(String(t)); half = !!open; };
  const ses = { out, post, rnd: rng(seed), srnd: rng(seed + 1000), jrnd: rng(seed + 2000), reseed(s) { ses.rnd = rng(s); }, line: null, steps: 0, deep: 0, idle: 0, events: 0, seq: 0, now: 0, clocks: [], players: new Set(), descs: new Map(), env: new Ev('Environment'), ivars: Object.create(null), thread: { cn: 'ThisThread' }, thisProcess: { cn: 'Main' }, graph: null, bundle: null, nextID: 1000, nextA: 4, nextK: 0, nextB: 0, temp: 0, slowAt: 0,
    hooks: { bin: (o, a, b) => { const r = ugBin(o, a, b); return r !== undefined ? r : patBin(o, a, b); }, un: (o, a) => { const r = ugUn(o, a); return r !== undefined ? r : patUn(o, a); }, stream },
    fork(f) { new Routine(f).play(ses.main); },
    failed(e) { if (!(e instanceof ScError)) { if (!(e instanceof RangeError)) throw e; e = new ScError('this calls itself without end'); } errors.push({ message: e.message, line: e.line ?? ses.line, hint: e.hint }); post('ERROR: ' + e.message); ses.graph = ses.bundle = null; } };
  for (const k of 'abcdefghijklmnopqrstuvwxyz') ses.ivars[k] = null;
  ses.ivars.s = { cn: 'Server', latency: new F(0.2), show: () => 'localhost' };
  setSession(ses);
  const server = ses.server = new SoundServer(48000, dur, jitter), probed = {}; ses.sys = new Clock('SystemClock'); ses.main = new Clock('TempoClock'); ses.clock = ses.main; ses.beat = 0;
  const exec = src => { ses.steps = ses.deep = 0; const ast = parse(src), sc = topScope(); ses.top = sc; return now(ev({ t: 'seq', body: ast.body }, sc)); };
  let value = null;
  try {
    exec(DEFAULT);
    if (classes) addClasses(classes);
    units(code).forEach((u, i) => { if (errors.length) return; runClocks(0.01 + i * every); value = exec(u.src); post('-> ' + show(value)); });
    if (!errors.length) { runClocks(dur); server.advance(dur); for (const k in probe) probed[k] = js(exec(probe[k])); }
  } catch (e) { ses.failed(e); } finally { undo(); }
  const e = errors[0];
  return { ok: !e, output: out.join('\n'), value: js(value), probe: probed, error: e ? `ERROR: ${e.message}${e.hint ? '\n' + e.hint : ''}` : '', line: e ? e.line : null, lines: e && e.line ? [[e.line, e.message]] : [], sound: server.sound, sr: server.sr, synths: server.history, log: server.log, tree: server.tree(), code };
}
