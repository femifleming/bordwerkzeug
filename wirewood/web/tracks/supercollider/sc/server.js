// The sound server: synths, groups, busses and buffers, computed 64 samples at a time into two arrays.
// The language only ever sends it messages (S.server.send); they carry a time and are carried out at the start of a block, as in scsynth.
import { Sym, Fn, Ev, List, S, cls, def, cdef, num, isNum, fl, sym, err, show, arr, now, call, ev as evaluate } from './lang.js';
import { BLOCK, UG, isUG, UNITS, outputs, ugBin } from './ugens.js';

// ---- a graph: SynthDef --------------------------------------------------------------------------------------------------
const KEEP = /Out$|^(Poll|RecordBuf|BufWr|FreeSelf|DetectSilence|EnvGen|Line|XLine|PlayBuf)$/;
function control(name, dflt, rate = 'kr', lag) {
  const g = S.graph, old = g.controls.find(c => c.name === name);
  let c = old;
  if (!c) { const d = arr(dflt ?? 0); c = { name, index: g.size, value: d.map(v => num(v, `the default of ${name}`)), trig: rate === 'tr' }; g.size += d.length; g.controls.push(c); c.out = d.map((_, i) => Object.assign(new UG('Control', rate === 'ir' ? 'ir' : 'kr', []), { index: c.index + i })); c.many = Array.isArray(dflt); }
  const o = c.many ? c.out : c.out[0]; if (lag === undefined || lag === null || lag === 0) return o;
  return Array.isArray(o) ? o.map(x => new UG('Lag', 'kr', [x, lag])) : new UG('Lag', 'kr', [o, lag]);
}
for (const [sel, rate] of [['kr', 'kr'], ['ir', 'ir'], ['tr', 'tr']]) def('Symbol', sel, 'values lags', (r, v, l) => { if (!S.graph) err(`\\${r.n}.${sel} only means something inside a SynthDef or { … }.play`); return control(r.n, v, rate, l); });

/** the units of a function, in order; wrap(result) may add the output */
export function buildGraph(name, f, wrap) {
  if (!(f instanceof Fn)) err(`SynthDef ${name}: a function was expected, and ${show(f)} came`, 'The graph goes in braces: SynthDef(\\name, { … }).');
  const old = S.graph, g = S.graph = { name, ugens: [], controls: [], size: 0, hasOut: false };
  try {
    const args = f.ast.params.map(([n, d]) => {
      const v = d ? now(evaluate(d, f.scope)) : 0;
      if (!isNum(v) && !Array.isArray(v)) err(`the argument ${n} of a synth has to start as a number, not ${show(v)}`, 'Arguments of a SynthDef become knobs on the server, and the server knows only numbers.');
      return control(n, v, /^t_/.test(n) ? 'tr' : /^i_/.test(n) ? 'ir' : 'kr');
    });
    const r = now(call(f, args)); if (wrap) wrap(r, g);
  } finally { S.graph = old; }
  const used = new Set(); // units nobody listens to are dropped
  for (let i = g.ugens.length - 1; i >= 0; i--) { const u = g.ugens[i]; if (KEEP.test(u.cn) || used.has(u)) { used.add(u); for (const v of u.ins) if (isUG(v)) used.add(v.src || v); } }
  g.ugens = g.ugens.filter(u => used.has(u) || u.cn === 'Control');
  return g;
}
const rateOf = v => Array.isArray(v) ? v.map(rateOf).sort()[0] ?? 'zz' : isUG(v) && !/Out$/.test(v.cn) ? v.rate : 'zz'; // 'ar' < 'kr' < 'zz'
/** { … }.play and Ndef: a fade around the sound, and Out */
export function fadeWrap(curve, out) {
  return (r, g) => {
    const rate = rateOf(r); if (rate === 'zz' || rate === 'ir') return;
    const ch = arr(r).flatMap(x => Array.isArray(x) ? [x.reduce((a, b) => ugBin('+', a, b))] : [x]);
    const dt = control('fadeTime', fl(0.02)), gate = control('gate', 1), start = ugBin('<=', dt, 0);
    const e = new UG('EnvGen', 'kr', [gate, 1, 0, dt, 2, start, 2, 1, -99, 1, 1, curve, 0, 0, 1, curve, 0]);
    const bus = out ?? control('i_out', 0, 'ir');
    g.chans = ch.length; g.rate = rate;
    new UG('Out', rate, [bus, ...ch.map(c => isNum(c) ? new UG('DC', rate, [c]) : c.rate !== rate ? new UG('K2A', 'ar', [c]) : c).map(c => ugBin('*', c, e))]);
  };
}

// ---- nodes -----------------------------------------------------------------------------------------------------------------
class Node { constructor(id) { this.id = id; this.parent = null; this.run = true; } }
class GroupNode extends Node { constructor(id) { super(id); this.kids = []; } }
class SynthNode extends Node {
  constructor(id, g, server, offset) {
    super(id); this.def = g; this.offset = offset; this.server = server; this.ctl = new Float64Array(g.size); this.map = []; this.pending = -1;
    for (const c of g.controls) c.value.forEach((v, i) => { this.ctl[c.index + i] = num(v); });
  }
  control(i) { const m = this.map[i]; return m === undefined ? this.ctl[i] : this.server.controls[m]; }
  set(k, v) {
    let i; if (typeof k === 'number') i = k; else { const c = this.def.controls.find(c => c.name === k); if (!c) return; i = c.index; }
    for (const x of Array.isArray(v) ? v : [v]) { if (i >= this.ctl.length) break; if (x && x.map !== undefined) this.map[i] = x.map; else { delete this.map[i]; this.ctl[i] = x; } i++; }
  }
  build() {
    const wires = new Map(), sr = this.server.sr, runs = [];
    const wire = v => { if (isNum(v)) return { b: [num(v)], s: 0, live: false }; const o = wires.get(v.src || v)[v.ch || 0]; return o; };
    for (const u of this.def.ugens) {
      const n = u.rate === 'ar' ? BLOCK : 1, o = Array.from({ length: u.nout }, () => new Float32Array(n));
      const make = UNITS.get(u.cn) || err(`the unit ${u.cn} is not in this small SuperCollider`);
      const f = make(u.ins.map(wire), o, n, n > 1 ? sr : sr / BLOCK, { u, synth: this, server: this.server, sr, done: a => { if (a > 0) this.pending = a; } });
      if (u.rate === 'ir') f(); else runs.push(f);
      wires.set(u, o.map(b => ({ b, s: n > 1 ? 1 : 0, live: u.rate !== 'ir' })));
    }
    this.runs = runs; this.trigs = this.def.controls.filter(c => c.trig);
  }
  block() { const r = this.runs; for (let i = 0; i < r.length; i++) r[i](); for (const c of this.trigs) c.value.forEach((_, i) => { this.ctl[c.index + i] = 0; }); }
}

export class SoundServer {
  constructor(sr, seconds, jitter = 0) {
    this.cn = 'SoundServer'; this.sr = sr; this.len = Math.ceil(seconds * sr / BLOCK) * BLOCK; this.now = 1; this.pos = 0; this.sound = [new Float32Array(this.len), new Float32Array(this.len)];
    this.audio = []; this.touch = []; this.ktouch = []; this.controls = new Float32Array(4096); this.buffers = new Map(); this.defs = new Map(); this.nodes = new Map();
    this.root = new GroupNode(0); this.nodes.set(0, this.root); this.queue = []; this.seq = 0; this.jitter = jitter; this.arrived = 0; this.history = []; this.log = []; this.most = 0;
    this.make(new GroupNode(1), 0, 0);
  }
  audioBus(b) { if (b < 0 || b > 1023) err(`there is no audio bus ${b}`); return this.audio[b] ||= new Float32Array(BLOCK); }
  /** a message or a bundle leaves the language at time t; stamp: the moment it is meant for, or null for "at once" */
  send(t, stamp, msgs) {
    this.arrived = Math.max(this.arrived, t + (this.jitter ? S.jrnd() * this.jitter : 0));
    const at = stamp === null ? this.arrived : Math.max(this.arrived, stamp);
    if (stamp !== null && this.arrived > stamp + 1e-9) S.post(`late ${(this.arrived - stamp).toFixed(9)}`);
    this.log.push({ sent: t, at, stamp, msgs });
    this.queue.push({ at, seq: this.seq++, msgs, stamped: stamp !== null });
  }
  make(n, action, target) { this.nodes.set(n.id, n); this.place(n, action, target); }
  place(n, action, target) {
    const t = this.nodes.get(target); if (!t) return this.fail('n_order', `Node ${target} not found`), this.nodes.delete(n.id);
    if (n.parent) n.parent.kids.splice(n.parent.kids.indexOf(n), 1);
    if (action < 2) { if (!t.kids) { this.nodes.delete(n.id); return this.fail('g_head', `Group ${target} not found`); } n.parent = t; action === 0 ? t.kids.unshift(n) : t.kids.push(n); return; }
    const k = t.parent.kids; n.parent = t.parent; k.splice(k.indexOf(t) + (action === 3 ? 1 : 0), 0, n);
    if (action === 4) this.free(t);
  }
  free(n) { if (n.kids) for (const k of [...n.kids]) this.free(k); if (n.id < 2 && !n.def) return; const k = n.parent.kids, i = k.indexOf(n); if (i >= 0) k.splice(i, 1); this.nodes.delete(n.id); if (n.rec) n.rec.end = this.pos / this.sr; }
  fail(cmd, why) { S.post(`FAILURE IN SERVER /${cmd} ${why}`); }
  node(id, cmd) { const n = this.nodes.get(id); if (!n) this.fail(cmd, `Node ${id} not found`); return n; }
  command([name, ...a], offset, at) {
    if (typeof name === 'function') return name(this);
    switch (String(name).replace(/^\//, '')) {
      case 's_new': {
        const [d, id, action, target, ...kv] = a, g = this.defs.get(d); if (!g) return S.post(`*** ERROR: SynthDef ${d} not found`), this.fail('s_new', 'SynthDef not found');
        if (this.nodes.has(id)) return this.fail('s_new', `duplicate node ID`);
        const n = new SynthNode(id < 0 ? 0x40000000 + this.seq++ : id, g, this, offset); for (let i = 0; i < kv.length; i += 2) n.set(kv[i], kv[i + 1]);
        const args = {}; for (const c of g.controls) args[c.name] = c.many ? c.value.map((_, i) => n.control(c.index + i)) : n.control(c.index);
        n.rec = { id: n.id, def: d, start: (this.pos + offset) / this.sr, at, end: null, args, target }; this.history.push(n.rec);
        this.make(n, action, target); if (n.parent) n.build(); if (this.nodes.size > 1500) err('more than 1500 nodes are alive at once', 'Synths that never free themselves pile up. Give the envelope a doneAction of 2.'); return;
      }
      case 'g_new': for (let i = 0; i < a.length; i += 3) { if (this.nodes.has(a[i])) this.fail('g_new', 'duplicate node ID'); else this.make(new GroupNode(a[i]), a[i + 1] ?? 0, a[i + 2] ?? 0); } return;
      case 'n_set': { const n = this.node(a[0], 'n_set'); if (!n) return; const go = m => { if (m.kids) m.kids.forEach(go); else for (let i = 1; i < a.length; i += 2) m.set(a[i], a[i + 1]); }; go(n); return; }
      case 'n_map': { const n = this.node(a[0], 'n_map'); if (!n) return; const go = m => { if (m.kids) m.kids.forEach(go); else for (let i = 1; i < a.length; i += 2) m.set(a[i], a[i + 1] < 0 ? m.control(0) : { map: a[i + 1] }); }; go(n); return; }
      case 'n_free': for (const id of a) { const n = this.node(id, 'n_free'); if (n) this.free(n); } return;
      case 'n_run': { const n = this.node(a[0], 'n_run'); if (n) n.run = !!a[1]; return; }
      case 'g_freeAll': case 'g_deepFree': { const n = this.node(a[0] ?? 0, 'g_freeAll'); if (n) for (const k of [...n.kids]) this.free(k); return; }
      case 'n_after': case 'n_before': { const n = this.node(a[0], 'n_after'); if (n) this.place(n, /after/.test(name) ? 3 : 2, a[1]); return; }
      case 'g_head': case 'g_tail': { const n = this.node(a[1], 'g_head'); if (n) this.place(n, /head/.test(name) ? 0 : 1, a[0]); return; }
      case 'c_set': for (let i = 0; i < a.length; i += 2) arr(a[i + 1]).forEach((v, k) => { this.controls[a[i] + k] = v; }); return;
      default: return this.fail(String(name).replace(/^\//, ''), 'Command not found');
    }
  }
  /** compute up to t seconds */
  advance(t) {
    const end = Math.min(this.len, Math.floor(t * this.sr / BLOCK) * BLOCK), L = this.sound;
    while (this.pos < end) {
      const stop = (this.pos + BLOCK) / this.sr - 1e-9;
      if (this.queue.length) {
        this.queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
        while (this.queue.length && this.queue[0].at < stop) { const q = this.queue.shift(), o = q.stamped ? Math.min(BLOCK - 1, Math.max(0, Math.round(q.at * this.sr - this.pos))) : 0; for (const m of q.msgs) this.command(m, o, q.at); }
      }
      const out = []; this.walk(this.root, out); this.most = Math.max(this.most, out.length);
      for (const n of out) if (n.pending >= 0) this.done(n);
      for (let c = 0; c < 2; c++) if (this.touch[c] === this.now) L[c].set(this.audio[c], this.pos);
      this.now++; this.pos += BLOCK; S.steps = Math.max(0, S.steps - 400);
    }
  }
  walk(g, out) { for (const n of g.kids) if (n.run) { if (n.kids) this.walk(n, out); else { n.block(); out.push(n); } } }
  done(n) {
    const a = n.pending; n.pending = -1; if (!this.nodes.has(n.id)) return; const k = n.parent.kids, i = k.indexOf(n);
    if (a === 1) { n.run = false; return; }
    if (a === 3 && i > 0) this.free(k[i - 1]); if (a === 4 && k[i + 1]) this.free(k[i + 1]); if (a === 14) { const p = n.parent; this.free(p.id < 2 ? n : p); return; }
    this.free(n);
  }
  tree() { const L = ['NODE TREE Group 0']; const go = (g, d) => { for (const n of g.kids) { L.push('   '.repeat(d) + n.id + (n.kids ? ' group' : ' ' + n.def.name)); if (n.kids) go(n, d + 1); } }; go(this.root, 1); return L.join('\n'); }
}

// ---- the language's side: messages -----------------------------------------------------------------------------------------
/** messages go out now, or into the bundle that is being collected */
export function emit(...msgs) { if (S.bundle) S.bundle.push(...msgs); else S.server.send(S.now, null, msgs); }
export const bundleAt = (stamp, msgs) => S.server.send(S.now, stamp, msgs);
const LATE = 0.005; // how long loading a SynthDef or making a buffer takes the server
/** something the server does at its leisure: loading, allocating. It is done LATE seconds after the message arrives */
export function slow(f) { const s = S.server; s.send(S.now, null, [[sv => { sv.queue.push({ at: sv.pos / sv.sr + LATE, seq: sv.seq++, msgs: [[f]], stamped: false }); }]]); S.slowAt = S.now + s.jitter + LATE * 2; }
export function ctlVal(v, name = 'a control') {
  if (Array.isArray(v)) return v.map(x => ctlVal(x, name)); if (v instanceof List) return ctlVal(v.a, name);
  if (isNum(v) || typeof v === 'boolean') return num(v);
  if (v && v.cn === 'Bus') return v.index; if (v && v.cn === 'Buffer') return v.bufnum; if (v && v.nodeID !== undefined) return v.nodeID; if (v && v.cn === 'Rest') return num(v.value);
  const m = /^c(\d+)$/.exec(v instanceof Sym ? v.n : typeof v === 'string' ? v : ''); if (m) return { map: +m[1] };
  return err(`${name} has to be a number, and ${show(v)} came`, v === null ? 'A name that was never set is nil.' : undefined);
}
export const pairs = a => { const o = [], L = a instanceof Ev ? [...a.m].flat() : arr(a ?? []); if (L.length % 2) err('names and values have to come in pairs: [\\freq, 300, \\amp, 0.1]'); for (let i = 0; i < L.length; i += 2) { const k = L[i] instanceof Sym ? L[i].n : typeof L[i] === 'string' ? L[i] : isNum(L[i]) ? num(L[i]) : err(`the name of a control should be a symbol like \\freq, not ${show(L[i])}`); o.push(k, ctlVal(L[i + 1], `\\${k}`)); } return o; };
const node = (cn, id, x) => ({ cn, nodeID: id, ...x, show() { return cn === 'Synth' ? `Synth('${this.defName}' : ${id})` : `Group(${id})`; } });
export const target = t => t === undefined || t === null || t.cn === 'Server' ? 1 : isNum(t) ? num(t) : t.nodeID !== undefined ? t.nodeID : t.group ? t.group.nodeID : err(`${show(t)} is no place in the node tree`);
const ACT = { addToHead: 0, addToTail: 1, addBefore: 2, addAfter: 3, addReplace: 4, h: 0, t: 1 };
export const action = a => a === undefined || a === null ? 0 : a instanceof Sym ? ACT[a.n] ?? err(`\\${a.n} is not an addAction`, 'Known: \\addToHead, \\addToTail, \\addBefore, \\addAfter, \\addReplace.') : num(a);
export const nextID = () => S.nextID++;
const defName = d => d instanceof Sym ? d.n : typeof d === 'string' ? d : d && d.cn === 'SynthDef' ? d.name : err(`the name of a SynthDef was expected, and ${show(d)} came`);

cls('Server'); cls('Node'); cls('Synth', 'Node'); cls('Group', 'Node'); cls('Bus'); cls('Buffer'); cls('SynthDef'); cls('SynthDescLib');
function synth(d, args, t, a) { const id = nextID(), name = defName(d); emit(['/s_new', name, id, action(a), target(t), ...pairs(args)]); return node('Synth', id, { defName: name }); }
cdef('Synth', 'new', 'defName args target addAction', (r, d, a, t, k) => synth(d, a, t, k));
for (const [m, k] of [['head', 0], ['tail', 1], ['before', 2], ['after', 3], ['replace', 4]]) {
  cdef('Synth', m, 'aNode defName args', (r, t, d, a) => synth(d, a, t, k));
  cdef('Group', m, 'aNode', (r, t) => group(t, k));
}
cdef('Synth', 'grain', 'defName args target addAction', (r, d, a, t, k) => { emit(['/s_new', defName(d), -1, action(k), target(t), ...pairs(a)]); return null; });
function group(t, a) { const id = nextID(); emit(['/g_new', id, action(a), target(t)]); return node('Group', id, {}); }
cdef('Group', 'new', 'target addAction', (r, t, a) => group(t, a));
def('Node', 'set', '...', (r, ...a) => { emit(['/n_set', r.nodeID, ...pairs(a)]); }); def('Node', 'setn', '...', (r, ...a) => { emit(['/n_set', r.nodeID, ...pairs(a)]); });
def('Node', 'free', '', r => { emit(['/n_free', r.nodeID]); }); def('Node', 'release', 'releaseTime', (r, t) => { emit(['/n_set', r.nodeID, 'gate', t === undefined || t === null ? 0 : -1 - num(t)]); });
def('Node', 'run', 'flag', (r, f = true) => { emit(['/n_run', r.nodeID, f ? 1 : 0]); }); def('Node', 'map', '...', (r, ...a) => { for (let i = 0; i < a.length; i += 2) emit(['/n_map', r.nodeID, a[i].n, a[i + 1].index ?? num(a[i + 1])]); });
def('Node', 'moveAfter', 'aNode', (r, t) => { emit(['/n_after', r.nodeID, target(t)]); }); def('Node', 'moveBefore', 'aNode', (r, t) => { emit(['/n_before', r.nodeID, target(t)]); });
def('Node', 'moveToHead', 'aGroup', (r, t) => { emit(['/g_head', target(t), r.nodeID]); }); def('Node', 'moveToTail', 'aGroup', (r, t) => { emit(['/g_tail', target(t), r.nodeID]); });
def('Node', 'nodeID', '', r => r.nodeID); def('Synth', 'defName', '', r => sym(r.defName)); def('Group', 'freeAll deepFree', '', r => { emit(['/g_freeAll', r.nodeID]); });
def('Node', 'isPlaying', '', r => { S.server.advance(S.now); return S.server.nodes.has(r.nodeID); });

cdef('SynthDef', 'new', 'name ugenGraphFunc rates prependArgs variants metadata', (r, n, f) => { const name = n instanceof Sym ? n.n : typeof n === 'string' ? n : err('a SynthDef needs a name first, like \\beep'); return { cn: 'SynthDef', name, graph: buildGraph(name, f) }; });
export function load(name, g) { S.descs.set(name, g); slow(sv => sv.defs.set(name, g)); }
def('SynthDef', 'add store load send', '', r => { load(r.name, r.graph); }); def('SynthDef', 'name', '', r => r.name);
def('SynthDef', 'play', 'target args addAction', (r, t, a, k) => { const id = nextID(); S.descs.set(r.name, r.graph); start(r.graph, id, r.name, t, k, pairs(a)); return node('Synth', id, { defName: r.name }); });
function start(g, id, name, t, k, kv) { slow(sv => { sv.defs.set(name, g); sv.command(['/s_new', name, id, action(k), target(t), ...kv], 0, sv.pos / sv.sr); }); }
def('Function', 'play', 'target outbus fadeTime addAction args', (r, t, out = 0, ft = fl(0.02), k, a) => {
  const id = nextID(), name = `temp__${S.temp++}`, g = buildGraph(name, r, fadeWrap(1));
  start(g, id, name, t, k, ['i_out', ctlVal(out), 'fadeTime', ft === null ? 0 : num(ft), ...pairs(a)]); return node('Synth', id, { defName: name });
});
def('Function', 'asSynthDef', 'rates prependArgs outClass fadeTime name', (r, a, b, c, d, n) => { const name = n ? n.n : `temp__${S.temp++}`; return { cn: 'SynthDef', name, graph: buildGraph(name, r, fadeWrap(1)) }; });
for (const w of ['plot', 'scope', 'freqscope']) def('Function', w, 'duration', () => { S.post('(windows do not open in this small SuperCollider: the sound is drawn below)'); });

// ---- busses and buffers --------------------------------------------------------------------------------------------------
const bus = (rate, index, n) => ({ cn: 'Bus', rate, index, n, show() { return `Bus(${rate}, ${index}, ${n}, localhost)`; } });
cdef('Bus', 'audio', 'server numChannels', (r, s, n = 1) => { const b = bus('audio', S.nextA, num(n)); S.nextA += num(n); return b; });
cdef('Bus', 'control', 'server numChannels', (r, s, n = 1) => { const b = bus('control', S.nextK, num(n)); S.nextK += num(n); return b; });
cdef('Bus', 'new', 'rate index numChannels', (r, a, i = 0, n = 2) => bus(a ? a.n : 'audio', num(i), num(n)));
def('Bus', 'index', '', r => r.index); def('Bus', 'numChannels', '', r => r.n); def('Bus', 'rate', '', r => sym(r.rate)); def('Bus', 'free', '', r => null);
def('Bus', 'set value_ setn', '...', (r, ...v) => { if (r.rate === 'audio') err('an audio bus cannot be set to a number', 'Audio busses carry signals: a synth writes to them with Out.ar.'); emit(['/c_set', r.index, v.flat().map(x => num(x))]); });
def('Bus', 'get getSynchronous', 'action', function* (r, f) { S.server.advance(S.now + 0.002); const v = fl(S.server.controls[r.index]); return f ? yield* call(f, [v]) : v; });
def('Bus', 'asMap', '', r => sym((r.rate === 'audio' ? 'a' : 'c') + r.index)); def('Bus', 'subBus', 'offset numChannels', (r, o, n = 1) => bus(r.rate, r.index + num(o), num(n)));
for (const k of ['ar', 'kr']) def('Bus', k, 'numChannels offset', (r, n = r.n, o = 0) => { if (r.rate !== (k === 'ar' ? 'audio' : 'control')) err(`this is ${r.rate === 'audio' ? 'an audio' : 'a control'} bus, and .${k} reads the other kind`); return outputs(new UG('In', k, [r.index + num(o)], num(n))); });

const buffer = (frames, chans) => { const b = { cn: 'Buffer', bufnum: S.nextB++, frames, chans, show() { return `Buffer(${b.bufnum}, ${b.frames ?? 'nil'}, ${b.chans ?? 'nil'}, ${S.server.sr}.0, nil)`; } }; return b; };
const alloc = (b, data) => slow(sv => sv.buffers.set(b.bufnum, { data: data || Array.from({ length: b.chans }, () => new Float32Array(b.frames)), frames: b.frames, sr: sv.sr }));
cdef('Buffer', 'alloc', 'server numFrames numChannels', (r, s, n, c = 1) => { if (!s || s.cn !== 'Server') err('Buffer.alloc needs the server first: Buffer.alloc(s, frames, channels)'); const b = buffer(Math.floor(num(n)), num(c)); if (b.frames > 48000 * 60) err('that is more than a minute of memory'); alloc(b); return b; });
cdef('Buffer', 'loadCollection sendCollection', 'server collection numChannels', (r, s, c, n = 1) => { const v = arr(c).map(x => num(x)), k = num(n), b = buffer(Math.floor(v.length / k), k); alloc(b, Array.from({ length: k }, (_, i) => Float32Array.from({ length: b.frames }, (_, j) => v[j * k + i]))); return b; });
cdef('Buffer', 'read readChannel', 'server path', () => err('this small SuperCollider reads no sound files', 'Record a synth into a buffer with RecordBuf, or fill one with Buffer.loadCollection.'));
def('Buffer', 'bufnum', '', r => r.bufnum); def('Buffer', 'numFrames', '', r => r.frames); def('Buffer', 'numChannels', '', r => r.chans); def('Buffer', 'duration', '', r => fl(r.frames / S.server.sr)); def('Buffer', 'sampleRate', '', () => fl(S.server.sr));
def('Buffer', 'free', '', r => { slow(sv => sv.buffers.delete(r.bufnum)); }); def('Buffer', 'zero', '', r => { slow(sv => sv.buffers.get(r.bufnum)?.data.forEach(d => d.fill(0))); });
def('Buffer', 'plot play', '', r => { S.post('(this small SuperCollider plays a buffer only through PlayBuf)'); });

// ---- s ---------------------------------------------------------------------------------------------------------------------
const msg = a => a.map(x => x instanceof Sym ? x.n : typeof x === 'string' ? x : ctlVal(x, 'part of a message')), lat = t => t === null || t === undefined ? null : S.now + num(t);
cdef('Server', 'default local', '', () => S.ivars.s);
def('Server', 'sendMsg', '...', (r, ...a) => { emit(msg(a)); }); def('Server', 'listSendMsg', 'msg', (r, a) => { emit(msg(a)); });
def('Server', 'sendBundle listSendBundle', 'time ...', (r, t, ...m) => { bundleAt(lat(t), (Array.isArray(m[0]?.[0]) ? m[0] : m).map(msg)); });
function* collect(f) { const old = S.bundle; S.bundle = []; try { yield* call(f); return S.bundle; } finally { S.bundle = old; } }
def('Server', 'bind', 'function', function* (r, f) { const b = yield* collect(f); if (b.length) bundleAt(lat(r.latency), b); });
def('Server', 'makeBundle', 'time func', function* (r, t, f) { const b = yield* collect(f); if (t !== false && b.length) bundleAt(lat(t), b); return b.map(m => m.map(x => typeof x === 'number' && !Number.isInteger(x) ? fl(x) : x)); });
def('Server', 'sync', '', function* () { yield fl(Math.max(S.slowAt - S.now, 0) + 0.005); });
def('Server', 'latency', '', r => r.latency); def('Server', 'latency_', 'time', (r, v) => { r.latency = v; }); def('Server', 'nextNodeID', '', () => nextID()); def('Server', 'sampleRate', '', () => fl(S.server.sr)); def('Server', 'defaultGroup', '', () => node('Group', 1, {}));
def('Server', 'freeAll', '', () => { emit(['/g_freeAll', 0], ['/g_new', 1, 0, 0]); }); def('Server', 'queryAllNodes plotTree', 'queryControls', () => { S.server.advance(S.now + 0.002); S.post(S.server.tree()); });
def('Server', 'numSynths', '', () => { S.server.advance(S.now); return [...S.server.nodes.values()].filter(n => n.def).length; });
def('Server', 'boot reboot', '', () => { S.post('(the server of this small SuperCollider is always on)'); }); def('Server', 'quit scope freqscope meter record stopRecording', '...', () => { S.post('(nothing to open or close here: the sound is drawn below)'); });
def('Server', 'waitForBoot doWhenBooted', 'onComplete', (r, f) => { S.fork(f); }); def('Server', 'serverRunning', '', () => true);
