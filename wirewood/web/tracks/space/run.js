// Runs your JavaScript for the space benches. No page needed (node's tests use it too).
//
// Your code runs with a few words ready:
//   print(x, ...)        show something in the console
//   SR                   48000 (samples every second)
//   scene                { room: {x, y, z}, listener: {x, y, z, facing}, sources: [{x, y, z, name}] }
//                        (metres, from the room's back-right corner: x ahead, y to the left, z up)
//   ir(samples, name)    show an impulse response (a list of numbers) on the bench
//   animate(fn)          call fn(t, dt) about 30 times a second (t: seconds since run, dt: since last time)
//   random()             a random number 0..1 (seeded: the same each run, so checks are fair)
//   gauss()              a bell-curve random number (mean 0, mostly between -2 and 2)
//   mystery              the impulse response of a room you haven't seen (the measuring lesson)
// and, for the second chapter (things the first chapter had you build, or that need the Mac's speed):
//   rt60(h), schroeder(h) the RT60 and the decay curve of an impulse response
//   convolve(x, h), fastConvolve(x, h)   the same numbers, the second by FFT
//   circular(x, h, n)    FFT convolution at size n (a power of two): what doesn't fit wraps round
//   spectrum(x, n), accumulate(sum, X, H), signal(sum)   the parts of a partitioned convolver
//   encode3(az, el), vbap2(az, speakers), hrir(az)       panning and ears, ready made
//   measure(x)           play x through a small loudspeaker in the mystery room: what the microphone records
//   loopback(x)          play x out of an audio interface and straight back in through a cable
//
// What run gives back: { ok, output, prints, fns (every name your code made with function / let /
// const), irs, animations, scene, tick(k, dt), error, line, code }. `fns` is how the checks try
// your functions with their own numbers.
import { guard } from '../signal/dsp.js';
import { friendly } from '../signal/bench.js';
import { rng, gaussFrom, roomIR, rt60, schroeder, convolve, toyHrir } from './spatial.js';
import { fastConvolve, circular, spectrum, accumulate, signal, measureRoom, late, encode3, vbap2 } from './deep.js';

export const MYSTERY = roomIR({ rt: 0.85, seed: 7 });

export function defaultScene() {
  return {
    room: { x: 8, y: 6, z: 3 },
    listener: { x: 3.5, y: 3, z: 1.6, facing: 0 },
    sources: [{ x: 6, y: 4.2, z: 1.6, name: 'a' }],
  };
}
/** a list of numbers, or a complaint in plain words */
function listOf(x, word) {
  if (!x || typeof x.length !== 'number') throw new Error(word + ' wants a list of numbers');
  if (x.length > 20 * 48000) throw new Error(word + ' was handed more than 20 seconds of sound: too much for one go');
  return x;
}
export const LOOPBACK = 1337;                           // the cable's round trip, in samples
/** how often the partitioned convolver's transforms were asked for (a check reads it) */
export const COUNTS = { spectrum: 0 };
const DEEP_WORDS = {
  rt60: h => rt60(Float32Array.from(listOf(h, 'rt60( )'))),
  schroeder: h => schroeder(Float32Array.from(listOf(h, 'schroeder( )'))),
  convolve: (x, h) => convolve(listOf(x, 'convolve( )'), listOf(h, 'convolve( )')),
  fastConvolve: (x, h) => fastConvolve(listOf(x, 'fastConvolve( )'), listOf(h, 'fastConvolve( )')),
  circular: (x, h, n) => circular(listOf(x, 'circular( )'), listOf(h, 'circular( )'), n),
  spectrum: (x, n) => { COUNTS.spectrum++; return spectrum(listOf(x, 'spectrum( )'), n); },
  accumulate: (sum, X, H) => accumulate(sum, X, H), signal: sum => signal(sum),
  encode3: (az, el) => encode3(+az || 0, +el || 0), vbap2: (az, spk) => vbap2(+az || 0, spk),
  hrir: az => toyHrir(+az || 0),
  measure: x => measureRoom(listOf(x, 'measure( )'), MYSTERY),
  loopback: x => late(Float32Array.from(listOf(x, 'loopback( )'), v => 0.5 * v), LOOPBACK, 2400),
};
export const copyScene = s => JSON.parse(JSON.stringify(s));

/** the names your code makes at any depth (function f, let x, const y, var z) */
export function declared(code) {
  const out = new Set();
  const re = /\b(?:function\s*\*?\s*|(?:let|const|var)\s+)([A-Za-z_$][\w$]*)/g;
  let m;
  const bare = code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
  while ((m = re.exec(bare))) out.add(m[1]);
  return [...out];
}

export function runSpace(code, { scene = defaultScene(), seed = 1, extra = {} } = {}) {
  const prints = [], irs = [], animations = [];
  const rand = rng(seed);
  const say = (...a) => prints.push(a.map(x => (x instanceof Float32Array || x instanceof Float64Array) ? `[${x.length} numbers: ${Array.from(x.slice(0, 6), v => +v.toFixed(4)).join(', ')}${x.length > 6 ? ', …' : ''}]`
    : typeof x === 'number' ? String(+x.toPrecision(6)) : typeof x === 'object' && x !== null ? JSON.stringify(x, (k, v) => typeof v === 'number' ? +v.toPrecision(5) : v) : String(x)).join(' '));
  const api = {
    print: say, SR: 48000, scene,
    ir(samples, name = 'impulse response') {
      if (!samples || typeof samples.length !== 'number') throw new Error('ir( ) wants a list of numbers, like ir(fdn(1.2, 2))');
      irs.push({ samples: Float32Array.from(samples, v => (Number.isFinite(+v) ? +v : 0)), name: String(name) });
    },
    animate(fn) { if (typeof fn !== 'function') throw new Error('animate( ) wants a function, like animate((t, dt) => { ... })'); animations.push(fn); },
    random: () => rand(), gauss: () => gaussFrom(rand),
    mystery: MYSTERY,
    ...DEEP_WORDS,
    ...extra,
  };
  const names = declared(code).filter(n => !/^__/.test(n));
  const grab = names.map(n => `${JSON.stringify(n)}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ');
  const out = { ok: true, prints, irs, animations, scene, code, fns: {} };
  let reset = () => {};
  try {
    const f = new Function(...Object.keys(api), '"use strict"; let __ww = 0; const __reset = () => { __ww = 0 }; return [__reset, (() => {\n' + guard(code) + `\n;return { ${grab} };\n})()];`);
    const [r, fns] = f(...Object.values(api));
    reset = r; out.fns = fns || {};
  } catch (e) {
    out.ok = false;
    out.error = friendly(e);
    const line = e.line ? e.line - 3 : (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1] - 3;
    if (line > 0) out.line = line;
  }
  out.reset = reset;
  /** call one of your functions safely: gives back { v } or { err } */
  out.call = (name, ...args) => {
    const f = out.fns[name];
    if (typeof f !== 'function') return { err: `I can't find a function called <code>${name}</code>: is it spelled the same (capitals count)?` };
    try { reset(); return { v: f(...args) }; } catch (e) { return { err: `<code>${name}( )</code> stopped with a problem: ${friendly(e)}` }; }
  };
  /** run the animations k times silently, starting from the scene as it is now; gives back where the sources were each time */
  out.tick = (k = 60, dt = 1 / 30) => {
    const before = copyScene(scene), was = rand.state();
    rand.seed(11);
    const frames = [];
    let err = null;
    try {
      for (let i = 0; i < k; i++) {
        reset();
        for (const a of animations) a(i * dt, dt);
        frames.push({ sources: scene.sources.map(s => ({ x: +s.x, y: +s.y, z: +(s.z || 0) })), listener: { ...scene.listener } });
      }
    } catch (e) { err = friendly(e); }
    Object.assign(scene.room, before.room); Object.assign(scene.listener, before.listener);
    scene.sources.length = Math.min(scene.sources.length, before.sources.length);
    before.sources.forEach((s, i) => (scene.sources[i] ? Object.assign(scene.sources[i], s) : scene.sources.push(s)));
    rand.seed(was);
    frames.error = err;
    return frames;
  };
  out.output = prints.join('\n');
  return out;
}
