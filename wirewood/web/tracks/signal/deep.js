// signal, the second chapter ("going deep"): the lab's pure parts. No page and no sound card here, so
// node can test all of it (tests/signal-deep.test.mjs). The lab bench (lab.js) adds the real
// Web Audio graph and the pictures.
//
//   dice(seed)                 the chapter's seeded dice: a linear congruential generator
//   makeWorld({limit})         pretend time: timers that fire late (the same way every run), an exact audio clock
//   compile(code, names, wants) your code as an async function; `wants` names are handed back to the checks
//   labRun(code, opts)         run a program in a world: prints, notes, timers, fetch, and what it left behind
//   tapNode / tapParam         write down when a sound source starts; make `.value =` mean "from now"
//   biggestJump, peakIn, rmsIn, dB, goertzel, bright, activeEnd      measuring a rendered sound
//   wavBytes, drumSound, labFiles      the three little files the lab's pretend server hands out
//   traceNames(stack)          the function names in an error's stack, innermost first
//   show(x)                    how print( ) writes a value
import { guard, render, SR } from './dsp.js';
import { friendly } from './bench.js';
import { blame, plan, splitFiles } from './modules.js';

export const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

// ------------------------------------------------------------------ dice

/** the lesson's dice: seed = (seed * 1664525 + 1013904223) mod 2^32 (the constants from Numerical Recipes) */
export function dice(seed) {
  seed = (Math.floor(+seed) || 0) % 4294967296;
  if (seed < 0) seed += 4294967296;
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

/** mulberry32: the lab's own dice (for how late a timer is), kept apart from the learner's */
export function mulberry32(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ pretend time

function makeTick() {
  if (typeof MessageChannel === 'function') {
    const ch = new MessageChannel();
    let res = null;
    ch.port1.onmessage = () => { const r = res; res = null; if (r) r(); };
    const t = () => new Promise(r => { res = r; ch.port2.postMessage(0); });
    t.close = () => { ch.port1.close(); ch.port2.close(); };
    return t;
  }
  const t = () => new Promise(r => setTimeout(r, 0));
  t.close = () => {};
  return t;
}

/**
 * A world with two clocks. `now` is the audio clock, in seconds, and it is exact. Timers
 * (setTimeout, setInterval) are the page's clock: each fires 0.5 to 4.5 ms late, and about one in
 * twelve lands in a busy moment and is 15 to 60 ms later still. The lateness comes from a seeded
 * dice, so a program meets the same lateness every run and two attempts can be compared.
 * Time only moves when a timer fires (or busy( ) is called): nothing here waits for real.
 */
export function makeWorld({ seed = 1204, limit = 8, maxEvents = 60000 } = {}) {
  const rnd = mulberry32(seed);
  const q = new Map();
  let now = 0, ids = 0;
  const lateness = () => { const a = rnd(), b = rnd(); return 0.0005 + a * 0.004 + (b < 0.08 ? 0.015 + rnd() * 0.045 : 0); };
  const add = (fn, ms, every, args, exact) => {
    if (typeof fn !== 'function') throw lab('setTimeout( ) and setInterval( ) want a function first, like setTimeout(() => print(\'now\'), 500)');
    ms = Math.max(0, +ms || 0);
    if (every) ms = Math.max(1, ms);
    const id = ++ids, due = now + ms / 1000;
    q.set(id, { id, fn, args, every: every ? ms / 1000 : 0, due, at: due + (exact ? 0 : lateness()) });
    return id;
  };
  const w = {
    limit, holds: 0, events: 0, error: null, cut: false, stuck: false,
    get now() { return now; },
    get pending() { return q.size; },
    setTimeout: (fn, ms, ...a) => add(fn, ms, false, a, false),
    setInterval: (fn, ms, ...a) => add(fn, ms, true, a, false),
    after: (ms, fn) => add(fn, ms, false, [], true),          // the lab's own exact timer (the pretend server)
    clear: id => { q.delete(id); },
    /** a long task: time passes and nothing else can run */
    busy(ms) { now = Math.min(limit, now + Math.max(0, +ms || 0) / 1000); },
    /** something real is in flight (decoding a file): pretend time stands still until it lands */
    hold(p) { w.holds++; const done = () => { w.holds--; }; Promise.resolve(p).then(done, done); return p; },
    /** let time pass until nothing is left to do. state(): 0 the program is still waiting, 1 it finished, 2 it failed */
    async run(state = () => 1) {
      const tick = makeTick(), t0 = Date.now();
      let idle = 0;
      try {
        for (;;) {
          await tick();
          while (w.holds > 0 && Date.now() - t0 < 10000) await tick();
          if (w.error || state() === 2) break;
          if (!q.size) {
            if (state() === 1) break;
            if (++idle > 40) { w.stuck = true; break; }           // 40 quiet turns: what it waits for is not coming
            continue;
          }
          idle = 0;
          let e = null;
          for (const x of q.values()) if (!e || x.at < e.at || (x.at === e.at && x.id < e.id)) e = x;
          if (Math.max(now, e.at) >= limit) { now = limit; w.cut = true; break; }
          if (++w.events > maxEvents) { w.error = lab('more than ' + maxEvents + ' timers fired: is one set to 0 ms, or never cleared?'); break; }
          now = Math.max(now, e.at);
          if (e.every) { e.due = Math.max(e.due + e.every, now); e.at = e.due + lateness(); } else q.delete(e.id);
          try { e.fn(...e.args); } catch (err) { w.error = err; break; }
        }
      } finally { tick.close(); }
    },
  };
  return w;
}

/** an error raised by one of the lab's own words (its line number is the lab's, not the learner's) */
function lab(message) { const e = new Error(message); e.lab = true; return e; }

// ------------------------------------------------------------------ running a program

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

/** your code as an async function (so `await` works at the top), with a loop guard; the names in `wants` come back.
 *  It sits in a block of its own, so your code may use a name the lab also has (let play = ...). */
export function compile(code, names, wants = []) {
  const tail = wants.length ? '\n;return {' + wants.map(w => `${w}: typeof ${w} === 'undefined' ? undefined : ${w}`).join(', ') + '}' : '';
  try { return new AsyncFunction(...names, '"use strict"; let __ww = 0; {\n' + guard(code) + tail + '\n}'); } catch (e) { throw blame(e, code); }
}

/** one file of a program in modules: padded so its lines keep their numbers in the editor */
function compileFile(f, names) {
  const take = f.imports.map((im, i) => (im.names.length ? `const { ${im.names.map(([a, b]) => a + ': ' + b).join(', ')} } = __from[${i}]; ` : '') + (im.all ? `const ${im.all} = __from[${i}]; ` : '')).join('');
  const give = '\n;return Object.freeze(Object.defineProperties({}, {' + f.star.map(id => `...__each(${id})`).concat(f.exports.map(([out, ours]) => `${JSON.stringify(out)}: { enumerable: true, get: () => ${ours} }`)).join(', ') + '}))';
  const pad = '\n'.repeat(f.line);
  try { return new AsyncFunction(...names, '__from', '__each', '"use strict"; let __ww = 0; { ' + take + '\n' + pad + guard(f.code) + give + '\n}'); } catch (e) { throw blame(e, pad + f.code); }
}
const each = m => Object.fromEntries(Object.keys(m).map(k => [k, { enumerable: true, get: () => m[k] }]));

/** run the files of a program, the ones the others need first; gives back { 'name.js': what it exports } */
async function runFiles(files, words) {
  const { order } = plan(files), done = {};
  for (const f of order) done[f.name] = await compileFile(f, Object.keys(words))(...Object.values(words), f.imports.map(im => done[im.name]), each);
  return done;
}

/** the function names in a stack, innermost first, down to (not including) the program itself. Reads Safari's and Chrome's formats */
export function traceNames(stack) {
  const out = [];
  for (const raw of String(stack || '').split('\n')) {
    let name, where, m;
    if ((m = raw.match(/^\s*at (?:async )?(.+?) \((.*)\)\s*$/))) [, name, where] = m;            // Chrome:  at name (file:1:2)
    else if ((m = raw.match(/^\s*at (?:async )?(.*)$/))) { name = ''; where = m[1]; }             // Chrome:  at file:1:2
    else if ((m = raw.match(/^(?:async )?([^@]*)@(.*)$/))) [, name, where] = m;                   // Safari:  name@file:1:2
    else continue;
    name = name.trim().replace(/^Object\./, '');
    if (/^(new )?(Async)?Function$/.test(name)) continue;                                          // the code was never read, let alone run
    const ours = /\.m?js[:?]/.test(where) && !/<anonymous>/.test(where);                          // a frame in the app's own files
    if (ours) break;
    if (name === 'anonymous' || name === 'global code' || name === 'module code') break;          // the program itself
    if (!name || name === 'eval' || name === '<anonymous>' || name === 'eval code') continue;     // a function without a name
    out.push(name);
  }
  return out;
}

/** an error, said kindly, with its line in the learner's code and the trail of functions that led there */
export function explain(e) {
  const stack = String(e && e.stack || '');
  const raw = e && e.at ? e.at : e && e.lab ? 0 : e && e.line ? e.line - 3 : (stack.match(/<anonymous>:(\d+)/) || [])[1] - 3;
  const trail = traceNames(stack);
  return { error: friendly(e) + (trail.length ? '\n  the trail, innermost first: ' + trail.join(' ← ') + ' ← your code' : ''),
    line: raw > 0 ? raw : undefined, trail, name: e && e.name, message: String(e && e.message || e) };
}

/** how print( ) writes a value: lists and objects opened up, undefined and NaN shown as what they are */
export function show(x, depth = 0) {
  if (typeof x === 'string') return depth ? JSON.stringify(x) : x;
  if (x === null || typeof x !== 'object' && typeof x !== 'function') return String(x);
  if (typeof x === 'function') return x.name ? '[function ' + x.name + ']' : '[function]';
  if (x instanceof Error) return x.name + ': ' + x.message;
  if (typeof x.then === 'function') return '[a promise: await it to get what is inside]';
  if (ArrayBuffer.isView(x) && x.length !== undefined) return `${x.constructor.name}(${x.length}) [${Array.from(x.subarray(0, 8), v => show(v, 1)).join(', ')}${x.length > 8 ? ', …' : ''}]`;
  if (x instanceof ArrayBuffer) return `ArrayBuffer(${x.byteLength} bytes)`;
  if (typeof x.getChannelData === 'function') return `AudioBuffer {${+x.duration.toFixed(3)} s, ${x.length} samples}`;
  if (Array.isArray(x)) return depth > 3 ? '[…]' : '[' + x.slice(0, 64).map(v => show(v, depth + 1)).join(', ') + (x.length > 64 ? ', …' : '') + ']';
  const name = x.constructor && x.constructor.name;
  if (depth > 3) return '{…}';
  const keys = Object.keys(x);
  if (!keys.length && name && name !== 'Object') return '[' + name + ']';
  return (name && name !== 'Object' ? name + ' ' : '') + '{' + keys.slice(0, 24).map(k => k + ': ' + show(x[k], depth + 1)).join(', ') + '}';
}

const base = name => String(name).split(/[?#]/)[0].split('/').pop();
const level = x => { x = +x; return x === x ? Math.max(0, Math.min(1, x)) : 1; };

// ------------------------------------------------------------------ the audio thread, pretended

const TYPED = ['Float32Array', 'Float64Array', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array'];

/** the typed array makers, each counting what it makes (st.made) */
function countedArrays(st) {
  const out = {};
  for (const name of TYPED) {
    const Real = globalThis[name];
    const P = new Proxy(Real, { construct(T, args, target) { st.made++; return Reflect.construct(T, args, target === P ? T : target); } });
    out[name] = P;
  }
  return out;
}
/** a block handed to process( ): the copies it can make of itself count as made too */
function block(st, n = 128) {
  const b = new Float32Array(n);
  for (const k of ['slice', 'map', 'filter']) Object.defineProperty(b, k, { value: (...a) => { st.made++; return Float32Array.prototype[k].apply(b, a); } });
  return b;
}

/** AudioWorkletProcessor, registerProcessor and runProcessor: process( ) called for every 128 samples, as the audio thread does */
function audioThread(st, worklets, play) {
  const known = new Map();
  class AudioWorkletProcessor { constructor() { this.port = { onmessage: null, postMessage() {} }; } }
  return {
    AudioWorkletProcessor,
    registerProcessor(name, C) {
      if (typeof C !== 'function') throw lab('registerProcessor( ) wants a name, then the class');
      if (!(C.prototype instanceof AudioWorkletProcessor)) throw lab('the class has to say: extends AudioWorkletProcessor');
      if (typeof C.prototype.process !== 'function') throw lab('the class needs a method called process(inputs, outputs, parameters)');
      known.set(String(name), C);
    },
    /** params: numbers, or functions of the time in seconds; input: samples to feed in */
    runProcessor(name, seconds = 1, { params = {}, input = null } = {}) {
      const C = known.get(String(name));
      if (!C) throw lab(`no processor called '${name}' yet: registerProcessor('${name}', YourClass) comes first`);
      const node = new C({ processorOptions: {} }), blocks = Math.ceil(Math.min(10, Math.max(0, +seconds || 0)) * SR / 128);
      const out = new Float32Array(blocks * 128), given = {};
      for (const d of C.parameterDescriptors || []) given[d.name] = d.defaultValue || 0;
      Object.assign(given, params);
      let made = 0, ran = 0;
      for (let b = 0; b < blocks; b++) {
        const o = block(st), i = block(st), p = {};
        if (input) for (let k = 0; k < 128; k++) i[k] = +input[b * 128 + k] || 0;
        for (const [k, v] of Object.entries(given)) p[k] = typeof v === 'function' ? Float32Array.from({ length: 128 }, (_, s) => +v((b * 128 + s) / SR) || 0) : Float32Array.of(+v || 0);
        const was = st.made, keep = node.process(input ? [[i]] : [[]], [[o]], p);
        made += st.made - was; ran++;
        for (let k = 0; k < 128; k++) out[b * 128 + k] = o[k];
        if (!keep && b + 1 < blocks && !input) break;                       // no `return true`: the browser may stop calling
      }
      worklets.push({ name: String(name), made, blocks: ran, asked: blocks, samples: out });
      play(out);
      return out;
    },
  };
}

/** `document`, as the learner's code sees it: the real one, but its listeners are kept so the next run starts clean */
export function pretendDocument(doc, page) {
  const mine = [];
  const ours = e => { const t = e.target; return t && t.closest && t.closest('textarea, input, select, [contenteditable]') && !(page && page.contains(t)); };
  const over = {
    addEventListener(type, fn, o) {
      const f = e => { if (!ours(e)) fn.call(proxy, e); };                  // typing in the editor is not playing the instrument
      mine.push({ type, fn, f }); doc.addEventListener(type, f, o);
    },
    removeEventListener(type, fn, o) {
      const i = mine.findIndex(m => m.type === type && m.fn === fn);
      if (i >= 0) { doc.removeEventListener(type, mine[i].f, o); mine.splice(i, 1); }
    },
    querySelector: q => page.querySelector(q), querySelectorAll: q => page.querySelectorAll(q),
  };
  const proxy = new Proxy(doc, {
    get(t, k) { if (k in over) return over[k]; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { document: proxy, mine, clear() { for (const m of mine.splice(0)) doc.removeEventListener(m.type, m.f); } };
}

/** let an event happen on an element; an error in a listener comes back instead of going to the browser's console */
export function dispatch(target, type, init = {}) {
  const G = globalThis;
  const Kind = /^key/.test(type) && G.KeyboardEvent || /^pointer/.test(type) && G.PointerEvent || /^(click|dblclick|mouse)/.test(type) && G.MouseEvent || G.Event;
  let bad = null;
  const caught = e => { bad = bad || e.error || new Error(e.message); e.preventDefault && e.preventDefault(); };
  if (G.addEventListener) G.addEventListener('error', caught);
  try { target.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, ...init })); }
  finally { if (G.removeEventListener) G.removeEventListener('error', caught); }
  if (bad) throw bad;
}

/**
 * Run a program in a fresh world. `host(world)` gives the sound: { ctx, starts, tone(freq, dur, when, loud),
 * drum(kind, when, loud), play(samples, when) }; without one the notes are only written down.
 * `page` and `document` are handed on when a step has a page. `live` ({ tone, drum, play, print, setTimeout, clearTimeout })
 * is what the words do after the run, when someone clicks a button the program made.
 * Gives back { ok, error, line, trail, prints, output, tones, plays, starts, fetched, got, files, worklets, seconds, world, audio, replay, fire }.
 */
export async function labRun(code, { wants = [], seconds = 8, host = null, files = labFiles, page = null, document = null, live = null } = {}) {
  const world = makeWorld({ limit: seconds });
  const audio = host ? host(world) : null;
  const tones = [], plays = [], fetched = [], prints = [], worklets = [];
  const st = { rec: tones, mode: 'run', made: 0 };           // mode: run, then after (someone may click), or replay (a check is trying things)
  const after = k => st.mode === 'after' && live && live[k];
  const say = (...a) => {
    const text = a.map(x => show(x)).join(' ');
    if (st.mode === 'run') { if (prints.length < 400) prints.push(text); }
    else if (st.mode === 'replay') st.said.push(text);
    else if (after('print')) live.print(text);
  };
  const table = x => {
    if (!x || typeof x !== 'object') return say(x);
    for (const [k, v] of Object.entries(x)) say(k + '  |  ' + (v && typeof v === 'object' ? Object.entries(v).map(([a, b]) => a + ' ' + show(b, 1)).join('  |  ') : show(v, 1)));
  };
  const words = {
    print: say,
    console: { log: say, info: say, debug: say, table, warn: (...a) => say('warning:', ...a), error: (...a) => say('error:', ...a),
      assert: (ok, ...a) => { if (!ok) say('assertion failed:', ...a); } },
    tone(freq, secs = 0.3, at = 0, loud = 1) {
      freq = +freq; secs = +secs; at = +at || 0; loud = level(loud);
      const when = world.now + at;
      if (after('tone')) return live.tone(freq, secs, at, loud);
      st.rec.push({ freq, dur: secs, at: when, loud });
      if (st.mode === 'run' && audio && freq > 0 && secs > 0) audio.tone(freq, secs, when, loud);
    },
    note: (m, secs = 0.3, at = 0, loud = 1) => words.tone(mtof(+m), secs, at, loud),
    drum(kind = 'kick', at = 0, loud = 1) {
      at = +at || 0; loud = level(loud);
      const when = world.now + at;
      if (after('drum')) return live.drum(kind, at, loud);
      st.rec.push({ freq: kind === 'kick' ? 50 : kind === 'hat' ? 8000 : 1500, dur: 0.05, at: when, drum: kind, loud });
      if (st.mode === 'run' && audio) audio.drum(kind, when, loud);
    },
    play(samples, at = 0) {
      if (!samples || typeof samples.length !== 'number' || typeof samples === 'string') throw lab('play( ) wants a list of samples, like play(new Float32Array(SR))');
      const when = world.now + (+at || 0);
      if (st.mode === 'run') { plays.push({ at: when, samples }); if (audio) audio.play(samples, when); }
      else if (after('play')) live.play(samples);
      return samples;
    },
    sound(fn, secs = 1) {
      if (typeof fn !== 'function') throw lab('sound( ) wants a function first, like sound(n => Math.sin(n * 0.05))');
      return words.play(render(fn, secs));
    },
    ctx: audio ? audio.ctx : { get currentTime() { return world.now; }, sampleRate: SR },
    AudioContext: function () { return words.ctx; },
    setTimeout: (fn, ms, ...a) => after('setTimeout') ? live.setTimeout(fn, ms, ...a) : world.setTimeout(fn, ms, ...a),
    clearTimeout: id => after('clearTimeout') ? live.clearTimeout(id) : world.clear(id),
    setInterval: world.setInterval, clearInterval: world.clear,
    performance: { now: () => world.now * 1000 },
    busy: ms => world.busy(ms),
    fetch(name) {
      return new Promise(resolve => world.after(80, () => {
        const bytes = files()[base(name)];
        const body = bytes || new TextEncoder().encode('<h1>404 Not Found</h1>');
        fetched.push(base(name));
        resolve({ ok: !!bytes, status: bytes ? 200 : 404, statusText: bytes ? 'OK' : 'Not Found', url: String(name),
          arrayBuffer: async () => body.slice().buffer, text: async () => new TextDecoder().decode(body),
          json: async () => JSON.parse(new TextDecoder().decode(body)) });
      }));
    },
    mtof, SR, sampleRate: SR, Math, ...countedArrays(st),
  };
  Object.assign(words, audioThread(st, worklets, s => words.play(s)));
  if (page) Object.assign(words, { page, document });

  let got = {}, exported = null, state = 0, failure = null;
  try {
    const several = splitFiles(code);
    const going = several ? runFiles(several, words).then(f => { exported = f; }) : compile(code, Object.keys(words), wants)(...Object.values(words)).then(v => { got = v || {}; });
    going.then(() => { state = 1; }, e => { failure = e; state = 2; });
    await world.run(() => state);
  } catch (e) { failure = e; }
  failure = failure || world.error;
  st.mode = 'after';                                         // from here on a click is live, and the checks' tries are silent
  const out = { ok: !failure, prints, tones, plays, fetched, got, files: exported || {}, worklets, code, seconds: world.now, world, audio, page,
    starts: audio ? audio.starts : [],
    /** run something silently and give back the notes it would have played (and .said, what it would have printed) */
    replay(f) {
      const was = [st.rec, st.mode, st.said];
      const rec = st.rec = []; st.mode = 'replay'; rec.said = st.said = [];
      try { f(); } catch (e) { rec.error = friendly(e); rec.thrown = e; }
      [st.rec, st.mode, st.said] = was;
      return rec;
    },
    /** while the checks try things out nothing may sound or print */
    hush(on) { st.mode = on ? 'replay' : 'after'; st.rec = []; st.said = []; },
    /** let an event happen, silently: the notes it would have played */
    fire: (target, type, init) => out.replay(() => dispatch(target, type, init)) };
  if (failure) Object.assign(out, explain(failure));
  else if (world.stuck) prints.push('… still waiting at the end: an await (or a .then) never got its answer');
  out.output = prints.join('\n');
  return out;
}

/** how late each start was: against a perfect grid of so many seconds, or ('asked') against the time it was asked for */
export function lateness(events, grid) {
  return events.map((e, i) => Math.max(0, grid === 'asked' ? e.at - (e.asked === undefined ? e.at : e.asked) : e.at - events[0].at - i * grid));
}

// ------------------------------------------------------------------ watching the graph

/** make `param.value = x` mean "x from now on" once time has moved (what a live AudioContext does) */
export function tapParam(p, world, keep) {
  if (keep.has(p)) return;
  keep.add(p);
  const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(p) || {}, 'value');
  if (!d || !d.set || !d.get) return;
  let last, has = false;
  try {
    Object.defineProperty(p, 'value', { configurable: true,
      get() { return has ? last : d.get.call(p); },
      set(v) { v = +v; last = v; has = true; if (world.now > 0) p.setValueAtTime(v, world.now); else d.set.call(p, v); } });
  } catch (e) { /* a param that won't be wrapped just keeps its own behaviour */ }
}

/** a node made by the learner: wrap its params, and write down when it starts and stops */
export function tapNode(node, world, starts, keep) {
  for (const k in node) {
    let p = null;
    try { p = node[k]; } catch (e) { continue; }
    if (p && typeof p === 'object' && typeof p.setValueAtTime === 'function') tapParam(p, world, keep);
  }
  if (typeof node.start !== 'function' || typeof node.stop !== 'function') return node;
  const start0 = node.start.bind(node), stop0 = node.stop.bind(node);
  let e = null;
  node.start = (when, ...rest) => {
    const now = world.now, asked = when === undefined ? now : +when;
    const at = Math.max(asked || 0, now);                    // a time already gone means "now"
    const isOsc = 'frequency' in node && 'type' in node;
    start0(at, ...rest);
    e = { at, asked: asked || 0, called: now, end: Infinity, kind: isOsc ? 'osc' : 'buffer' in node ? 'buffer' : 'source',
      freq: isOsc ? +node.frequency.value : 0, type: isOsc ? node.type : '', dur: node.buffer ? node.buffer.duration : 0 };
    starts.push(e);
  };
  node.stop = when => {
    const at = Math.max(when === undefined ? world.now : +when || 0, world.now);
    stop0(at);
    if (e) e.end = at;
  };
  keep.add(node);
  return node;
}

// ------------------------------------------------------------------ measuring a sound

/** the biggest step between two neighbouring samples (silence before and after counts): a click meter */
export function biggestJump(s) {
  let jump = 0, at = 0, prev = 0;
  if (!s || !s.length) return { jump: 0, at: 0 };
  for (let i = 0; i <= s.length; i++) {
    const x = i < s.length ? s[i] : 0, d = Math.abs(x - prev);
    if (d > jump) { jump = d; at = i; }
    prev = x;
  }
  return { jump, at };
}
const span = (s, t0, t1, sr) => [Math.max(0, Math.round(t0 * sr)), Math.min(s ? s.length : 0, Math.round(t1 * sr))];
export function peakIn(s, t0, t1, sr = SR) {
  const [a, b] = span(s, t0, t1, sr);
  let p = 0;
  for (let i = a; i < b; i++) if (Math.abs(s[i]) > p) p = Math.abs(s[i]);
  return p;
}
export function rmsIn(s, t0, t1, sr = SR) {
  const [a, b] = span(s, t0, t1, sr);
  let sq = 0;
  for (let i = a; i < b; i++) sq += s[i] * s[i];
  return b > a ? Math.sqrt(sq / (b - a)) : 0;
}
export const dB = x => 20 * Math.log10(Math.max(1e-9, x));
/** how strong one frequency is in a stretch of sound (its amplitude), by Goertzel's method */
export function goertzel(s, freq, t0 = 0, t1 = Infinity, sr = SR) {
  const [a, b] = span(s, t0, Math.min(t1, s ? s.length / sr : 0), sr);
  if (b <= a) return 0;
  const c = 2 * Math.cos(2 * Math.PI * freq / sr);
  let s1 = 0, s2 = 0;
  for (let i = a; i < b; i++) { const s0 = s[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return 2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / (b - a);
}
/** the pitch of a clean wave: whole cycles between the first and the last rise through zero */
export function freqIn(s, t0 = 0, t1 = Infinity, sr = SR) {
  const [a, b] = span(s, t0, Math.min(t1, s ? s.length / sr : 0), sr);
  let first = -1, last = -1, n = 0;
  for (let i = a + 1; i < b; i++) if (s[i - 1] < 0 && s[i] >= 0) {
    const x = i - s[i] / (s[i] - s[i - 1]);
    if (first < 0) first = x; else n++;
    last = x;
  }
  return n ? n * sr / (last - first) : 0;
}
/** brightness: how fast the wave moves for its size (rms of the sample-to-sample change over rms) */
export function bright(s, t0, t1, sr = SR) {
  const [a, b] = span(s, t0, t1, sr);
  let d = 0, sq = 0;
  for (let i = a + 1; i < b; i++) { d += (s[i] - s[i - 1]) ** 2; sq += s[i] * s[i]; }
  return sq > 0 ? Math.sqrt(d / sq) : 0;
}
/** the sample after the last one that can be heard */
export function activeEnd(s, floor = 1e-4) {
  let i = s ? s.length : 0;
  while (i > 0 && Math.abs(s[i - 1]) <= floor) i--;
  return i;
}
/** what play( ) calls add up to, when there is no graph to render them (node) */
export function mixPlays(plays, seconds, sr = SR) {
  if (!plays.length) return null;
  const n = Math.min(Math.round(seconds * sr), Math.max(...plays.map(p => Math.round(p.at * sr) + p.samples.length)));
  const out = new Float32Array(Math.max(0, n));
  for (const p of plays) { const a = Math.round(p.at * sr); for (let i = 0; i < p.samples.length && a + i < n; i++) out[a + i] += +p.samples[i] || 0; }
  return out;
}

// ------------------------------------------------------------------ the pretend server's files

/** a mono 16-bit WAV file, as bytes */
export function wavBytes(samples, sr = SR) {
  const n = samples.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return new Uint8Array(b);
}
const drums = {};
/** kick, snare or hat, computed the way the samples lesson does it (the same every time) */
export function drumSound(kind) {
  if (drums[kind]) return drums[kind];
  const rnd = mulberry32(kind === 'hat' ? 8 : 15);
  const secs = kind === 'kick' ? 0.3 : kind === 'hat' ? 0.05 : 0.18, n = Math.round(secs * SR), out = new Float32Array(n);
  let phase = 0, was = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, fade = Math.min(1, (n - i) / 240), white = rnd() * 2 - 1;
    if (kind === 'kick') { phase += (45 + 120 * Math.exp(-t * 30)) / SR; out[i] = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 12) * 0.9 * fade; }
    else if (kind === 'hat') { out[i] = (white - was) * 0.5 * Math.exp(-t * 90) * 0.5 * fade; }
    else out[i] = (white * 0.6 * Math.exp(-t * 25) + Math.sin(2 * Math.PI * 180 * t) * 0.4 * Math.exp(-t * 30)) * fade;
    was = white;
  }
  return (drums[kind] = out);
}
let served = null;
export function labFiles() {
  return served || (served = { 'kick.wav': wavBytes(drumSound('kick')), 'snare.wav': wavBytes(drumSound('snare')), 'hat.wav': wavBytes(drumSound('hat')) });
}
