// hydra: a small engine for the chain language of hydra.ojack.xyz, written for this app from its documentation.
// Pure: no page. It turns a chain into one fragment shader, and can work the picture out in plain JavaScript.
//
//   const s = sketch(code, { w, h, sound })     run the code; s.ok, s.error, s.line, s.prints, s.outs
//   s.step(dt)                                  dt seconds later: time, sound, cues, update( ), then every output once
//   s.pixels(k)                                 what output k shows now: Float32Array r g b a, first row = top of the screen
//
// Differences from the real hydra, all told to the learner: other hills in noise, other cells in voronoi, a pretend sound
// in place of the microphone, a test card in place of the camera, and `// at 8` lines that run a part of the code by themselves.
import { F as BUILTIN, TYPES, UTIL, head, source } from './fns.js';
import { functions, program, GlslError } from './glsl.js';
import { guard } from '../signal/dsp.js';
import { blame } from '../signal/modules.js';
import { hear } from './sound.js';

// ------------------------------------------------------------------ arrays that play in time
const EASE = {
  linear: t => t, sin: t => 0.5 - 0.5 * Math.cos(Math.PI * t),
};
[['Quad', 2], ['Cubic', 3], ['Quart', 4], ['Quint', 5]].forEach(([n, p]) => {
  EASE['easeIn' + n] = t => t ** p; EASE['easeOut' + n] = t => 1 - (1 - t) ** p;
  EASE['easeInOut' + n] = t => (t < 0.5 ? (2 * t) ** p / 2 : 1 - (2 - 2 * t) ** p / 2);
});
const ARRAY = {
  fast(speed = 1) { this._speed = speed; return this; },
  smooth(smooth = 1) { this._smooth = smooth; return this; },
  ease(ease = 'linear') {
    const f = typeof ease === 'function' ? ease : EASE[ease];
    if (!f) throw new Error(`there is no ease called '${ease}'. There are: ${Object.keys(EASE).join(', ')}`);
    this._smooth = this._smooth || 1; this._ease = f; return this;
  },
  offset(offset = 0.5) { this._offset = offset % 1; return this; },
  fit(low = 0, high = 1) {
    const lo = Math.min(...this), hi = Math.max(...this), out = this.map(x => (hi === lo ? low : low + (x - lo) / (hi - lo) * (high - low)));
    for (const k of ['_speed', '_smooth', '_ease', '_offset']) if (this[k] !== undefined) out[k] = this[k];
    return out;
  },
};
// not enumerable, so for...in over any list still sees only its items; the real hydra adds the same names to every array
for (const [k, f] of Object.entries(ARRAY)) if (!Array.prototype[k]) Object.defineProperty(Array.prototype, k, { value: f, configurable: true, writable: true });

/** which number a list gives at this moment */
export function play(list, { time, bpm }) {
  const n = list.length, at = i => list[((Math.floor(i) % n) + n) % n], fract = x => x - Math.floor(x);
  const place = time * (list._speed ?? 1) * (bpm / 60) + (list._offset || 0), wide = list._smooth || 0;
  if (!wide) return at(place);
  const i = place - wide / 2, t = Math.min(fract(i) / wide, 1);
  return at(i) + (at(i + 1) - at(i)) * (list._ease || EASE.linear)(t);
}

// ------------------------------------------------------------------ pictures kept in memory
const blank = (w, h) => ({ w, h, data: new Float32Array(w * h * 4) });
class Output {
  constructor(name) { this.name = name; this.prog = null; }
  toString() { return this.name; }
}
class Source {
  constructor(name) { this.name = name; this.on = false; }
  toString() { return this.name; }
  init() { this.on = true; }
  initCam() { this.on = true; }
  initScreen() { this.on = true; }
  initImage() { this.on = true; }
  initVideo() { this.on = true; }
  clear() { this.on = false; }
}
/** the test card that stands in for a camera, a screen or a file: bars that drift, a disc, a grey ramp */
export function testCard(w, h, time) {
  const t = blank(w, h), bars = [[1, 1, 1], [1, 1, 0], [0, 1, 1], [0, 1, 0], [1, 0, 1], [1, 0, 0], [0, 0, 1], [0.1, 0.1, 0.1]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h, dx = (u - 0.5 - 0.25 * Math.sin(time * 0.4)) * w / h, dy = v - 0.4;
    const c = v > 0.8 ? [u, u, u] : dx * dx + dy * dy < 0.04 ? [0.9, 0.75, 0.6] : bars[Math.floor(u * 8)].map(k => k * 0.7);
    t.data.set([...c, 1], (y * w + x) * 4);
  }
  return t;
}

// ------------------------------------------------------------------ a chain
const isPicture = x => x instanceof Chain || x instanceof Output || x instanceof Source;
class Chain {
  constructor(eng, ops) { Object.defineProperty(this, 'eng', { value: eng }); this.ops = ops; }
  out(o = this.eng.outs[0]) {
    if (!(o instanceof Output)) throw new Error('out( ) wants o0, o1, o2 or o3, or nothing (which means o0)');
    o.prog = build(this, this.eng, o); o.chain = this;
    this.eng.fresh = true;
  }
  glsl() { return [build(this, this.eng, this.eng.outs[0]).glsl]; }
}

const num = (x, what) => {
  if (!Number.isFinite(x)) throw new Error(`${what} is ${x}, which is not a number I can use`);
  const s = String(x);
  return /[.]/.test(s) || /e/.test(s) ? s : s + '.';
};

/** one argument as GLSL; functions and lists become uniforms (numbers the shader is handed again for every frame) */
function argument(f, input, x, B) {
  const what = `${f.name}'s ${input.name}`;
  if (input.type === 'sampler2D') {
    if (x instanceof Chain) throw new Error(`${f.name}( ) reads a buffer (o0 to o3, s0 to s3). A chain can be used as it is, without ${f.name}( )`);
    if (!(x instanceof Output || x instanceof Source)) throw new Error(`${f.name}( ) wants o0, o1, o2, o3 or s0 to s3`);
    B.reads.add(x); return x.name;
  }
  if (x === undefined) return num(input.default ?? 0, what);
  if (isPicture(x)) throw new Error(`${what} wants a number, and this is a picture. To steer it with a picture there are the modulate functions, such as modulateRotate`);
  if (typeof x === 'number') return num(x, what);
  if (typeof x === 'function' || Array.isArray(x)) {
    if (Array.isArray(x) && !(x.length && x.every(v => typeof v === 'number'))) throw new Error(`${what} got a list with something in it that isn't a number`);
    const name = `${input.name}_${B.uniforms.length}`;
    B.uniforms.push({ name, value: x, fallback: input.default ?? 0, what }); return name;
  }
  if (typeof x === 'string') return x;                      // the real one also puts words straight into the shader
  throw new Error(`${what} should be a number, a list of numbers or a function, and this is ${x === null ? 'null' : 'a ' + typeof x}`);
}

function build(chain, eng, out) {
  const B = { uniforms: [], reads: new Set(), used: new Set(), lines: [], n: 0, m: 0 };
  // the last function of the chain is worked out first: a place goes in, a colour comes back
  const colour = (ops, st) => {
    const k = ops.length - 1, { f, args } = ops[k];
    B.used.add(f);
    const pics = f.type.startsWith('combine') ? args[0] : null;
    const rest = () => f.inputs.slice(pics ? 1 : 0).map((inp, i) => argument(f, inp, args[i + (pics ? 1 : 0)], B)).map(s => ', ' + s).join('');
    const place = e => { const v = 'st' + ++B.m; B.lines.push(`vec2 ${v} = ${e};`); return v; };
    const paint = e => { const v = 'c' + ++B.n; B.lines.push(`vec4 ${v} = ${e};`); return v; };
    if (f.type === 'src') return paint(`${f.name}(${st}${rest()})`);
    const rests = ops.slice(0, k);
    if (f.type === 'coord') return colour(rests, place(`${f.name}(${st}${rest()})`));
    if (f.type === 'color') { const c = colour(rests, st); return paint(`${f.name}(${c}${rest()})`); }
    if (f.type === 'combine') { const c = colour(rests, st), d = picture(pics, st); return paint(`${f.name}(${c}, ${d}${rest()})`); }
    const d = picture(pics, st);
    return colour(rests, place(`${f.name}(${st}, ${d}${rest()})`));
  };
  const picture = (p, st) => colour(p instanceof Chain ? p.ops : [{ f: eng.fns.src, args: [p] }], st);
  const last = colour(chain.ops, 'st');
  if (B.lines.length > 400) throw new Error('this chain is too long for one shader');
  const body = `void main() {\n  vec2 st = gl_FragCoord.xy / resolution;\n${B.lines.map(l => '  ' + l).join('\n')}\n  gl_FragColor = ${last};\n}`;
  const used = [...B.used].reverse();
  const tops = ['precision highp float;', 'uniform float time;', 'uniform vec2 resolution;', ...[...B.reads].map(r => `uniform sampler2D ${r.name};`), ...B.uniforms.map(u => `uniform float ${u.name};`)].join('\n');
  const full = `${tops}\n${UTIL}\n${used.map(source).join('\n')}\n${body}`;
  let prog;
  try { prog = program(full); } catch (e) {
    if (!(e instanceof GlslError)) throw e;
    throw new Error('the graphics card would refuse this shader: ' + e.message);
  }
  return { glsl: `${tops}\n\n${used.map(source).join('\n\n')}\n\n${body}`, full, run: prog.run, uniforms: B.uniforms, reads: [...B.reads], self: out };
}

// ------------------------------------------------------------------ the words of the language
const near = (a, b) => {                                    // how many letters differ
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { let last = i; const next = [i]; for (let j = 1; j <= b.length; j++) next.push(last = Math.min(last + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next; }
  return row[b.length];
};
const KNOWN = ['Math', 'Array', 'Object', 'Number', 'String', 'Boolean', 'JSON', 'Set', 'Map', 'Date', 'Error', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'Infinity', 'NaN', 'undefined', 'Symbol', 'Promise', 'RegExp', 'Float32Array'];
const MACHINE = { document: 1, fetch: 1, localStorage: 1, setTimeout: 1, setInterval: 1, requestAnimationFrame: 1, alert: 1, loadScript: 1, P5: 1 };

export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** the code cut into its cues: lines `// at 8` start a part that runs at second 8 */
export function cues(code) {
  const parts = [{ at: 0, line: 0, code: '' }];
  String(code).split('\n').forEach((l, i) => {
    const m = /^\s*\/\/ ?at (\d+(?:\.\d+)?)\b/.exec(l);
    if (m) parts.push({ at: +m[1], line: i, code: l + '\n' }); else parts[parts.length - 1].code += l + '\n';
  });
  return parts.filter((p, i) => i === 0 || p.code.trim()).sort((a, b) => a.at - b.at);
}

export function sketch(code, { w = 64, h = 36, sound = 'beat', seed = 7, cpu = true, mouse = { x: 0, y: 0 }, size = null } = {}) {
  const eng = { fns: Object.create(null), outs: [0, 1, 2, 3].map(i => new Output('o' + i)), srcs: [0, 1, 2, 3].map(i => new Source('s' + i)), fresh: false };
  const prints = [], warned = new Set(), errors = [];
  const say = (...a) => { if (prints.length < 200) prints.push(a.map(x => (typeof x === 'string' ? x : x && x.ops ? '[a chain]' : typeof x === 'object' && x !== null && !(x instanceof Output) ? JSON.stringify(x) : String(x))).join(' ')); };
  const warn = m => { if (!warned.has(m)) { warned.add(m); say('! ' + m); } };
  eng.outs.forEach(o => { o.tex = blank(w, h); o.next = blank(w, h); });

  const proto = Object.create(Chain.prototype);
  const make = ops => Object.assign(Object.create(proto), new Chain(eng, ops), {});
  Object.defineProperty(proto, 'eng', { value: eng });
  const ears = hear(sound);
  const math = Object.create(Math, { random: { value: rng(seed) } });
  Object.getOwnPropertyNames(Math).forEach(k => { if (k !== 'random') Object.defineProperty(math, k, { value: Math[k] }); });

  const S = { bpm: 30, speed: 1, time: 0, update: () => {}, a: ears.a, mouse, console: { log: say, warn: say, error: say, info: say }, Math: math,
    width: size ? size.w : 1280, height: size ? size.h : 720 };
  S.innerWidth = S.width; S.innerHeight = S.height;
  eng.outs.forEach(o => { S[o.name] = o; }); eng.srcs.forEach(s => { S[s.name] = s; });

  function learn(f) {                                        // a function joins the language
    eng.fns[f.name] = f;
    if (f.type === 'src') S[f.name] = (...args) => make([{ f, args: ready(f, args) }]);
    else Object.defineProperty(proto, f.name, { configurable: true, value(...args) { this.ops = [...this.ops, { f, args: ready(f, args) }]; return this; } });
  }
  function ready(f, args) {                                   // complain where the mistake is, not at .out( )
    if (f.type.startsWith('combine') && !isPicture(args[0])) throw new Error(`${f.name}( ) needs a second picture first: a chain such as osc(10), or a buffer such as o1${args.length ? `; it got ${typeof args[0] === 'function' ? 'a function' : args[0]}` : ''}`);
    if (f.name === 'src' && args[0] === undefined) throw new Error('src( ) wants to know which buffer to read: o0 to o3, or s0 to s3');
    return args.map(x => (x instanceof Chain ? make(x.ops) : x));   // a copy: the same chain may go on growing somewhere else
  }
  Object.values(BUILTIN).forEach(learn);
  learn({ name: 'prev', type: 'src', inputs: [], glsl: '' });
  S.prev = () => make([{ f: { ...eng.fns.src, own: true }, args: [eng.outs[0]] }]);   // shortcut: reads o0; the real one reads the output it ends in

  S.setFunction = d => {
    if (!d || !/^[A-Za-z]\w*$/.test(d.name || '')) throw new Error('setFunction( ) wants { name, type, inputs, glsl }, and the name must be one plain word');
    if (!TYPES.includes(d.type)) throw new Error(`setFunction: type should be one of ${TYPES.join(', ')}, and this says ${d.type}`);
    const inputs = (d.inputs || []).map(i => ({ type: 'float', ...i }));
    inputs.forEach(i => { if (!i.name) throw new Error('setFunction: every input needs a name'); if (!['float', 'sampler2D'].includes(i.type)) throw new Error(`setFunction: this small engine knows inputs of type float and sampler2D, not ${i.type}`); });
    const f = { name: d.name, type: d.type, inputs: d.type.startsWith('combine') ? [{ name: 'color', type: 'vec4' }, ...inputs] : inputs, glsl: String(d.glsl || '') };
    try { functions(`uniform float time;uniform vec2 resolution;${UTIL.replace(/\n/g, ' ')}${head(f)} {\n${f.glsl}\n}`); }
    catch (e) {
      if (!(e instanceof GlslError)) throw e;
      const x = new Error(`in the GLSL of ${f.name}, line ${Math.max(1, e.line - 1)} of it: ${e.message}`); x.glsl = f.glsl.split('\n')[e.line - 2]; throw x;
    }
    learn(f);
  };
  S.render = o => { if (o !== undefined && !(o instanceof Output)) throw new Error('render( ) shows all four; render(o1) shows one'); eng.show = o ? eng.outs.indexOf(o) : 4; };
  S.hush = () => { eng.outs.forEach(o => { o.prog = null; o.chain = null; o.tex = blank(w, h); o.wipe = true; }); eng.srcs.forEach(s => s.clear()); S.update = () => {}; eng.show = 0; };
  S.setResolution = (x, y) => { S.width = +x || S.width; S.height = +y || S.height; eng.resized = [S.width, S.height]; };
  eng.show = 0;

  const scope = new Proxy(S, {
    has: (_, k) => typeof k === 'string' && k !== '__ww',
    get: (_, k) => {
      if (k === Symbol.unscopables) return undefined;
      if (k in S) return S[k];
      if (k === 'window' || k === 'globalThis') return S;
      if (k === 'print') return say;
      if (KNOWN.includes(k)) return globalThis[k];
      if (MACHINE[k]) throw new Error(`${k} works in the real hydra, but this bench keeps to the pictures`);
      throw new ReferenceError(`${String(k)} is not defined`);
    },
    set: (_, k, v) => { S[k] = v; return true; },
  });
  const words = () => [...Object.keys(eng.fns), ...Object.keys(S)];

  function explain(e, part) {
    const m = String(e && e.message || e), miss = /Can't find variable: ([\w$]+)|([\w$]+) is not defined/.exec(m), no = /([\w$]+) is not a function/.exec(m);
    const name = miss ? miss[1] || miss[2] : no ? no[1] : null;
    let text = m;
    if (name) {
      const best = words().map(x => [near(name.toLowerCase(), x.toLowerCase()), x]).sort((a, b) => a[0] - b[0])[0];
      const f = eng.fns[name];
      text = no && f && f.type === 'src' ? `${name}( ) starts a chain, so it can't come after a dot`
        : miss && f ? `${name}( ) needs a picture to work on: write it after a source and a dot, like osc(10).${name}( )`
          : `there is nothing called ${name}${best && best[0] <= Math.max(1, name.length / 3) ? `. Did you mean ${best[1]}?` : miss ? '. Is it spelled the same everywhere?' : ' that can be used with ( )'}`;
    } else if (e instanceof SyntaxError && !e.at) text = 'something is written in a way JavaScript can\'t read: ' + m;
    else if (/Cannot read propert|undefined is not an object/.test(m)) text = m + '. Something before the dot is empty: .out( ) gives nothing back, so it has to come last';
    let line = e.at || 0;
    if (!line && e.glsl !== undefined && e.glsl !== true) { const i = part.code.split('\n').indexOf(e.glsl); line = i + 1; }
    if (!line && !(e instanceof SyntaxError)) line = (/<anonymous>:(\d+)/.exec(String(e.stack)) || [])[1] - eng.head;
    if (!(line > 0) && e.line && !e.sourceURL) line = e.line - eng.head;   // WebKit: no file name means thrown in the sketch itself
    if (!(line > 0) && name) line = part.code.split('\n').findIndex(l => new RegExp(`(^|[^\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])`).test(l.replace(/\/\/.*/, ''))) + 1;
    return { error: text, line: line > 0 ? part.line + line : undefined };
  }
  eng.head = 3;                                               // the lines new Function puts before the learner's own
  function perform(part) {
    try {
      let f;
      try { f = new Function('scope', 'let __ww = 0; with (scope) {\n' + guard(part.code) + '\n}'); } catch (e) { throw blame(e, part.code); }
      f(scope);
      return true;
    } catch (e) { errors.push({ at: part.at, ...explain(e, part) }); return false; }
  }

  // -------------------------------------------------------------- time
  const parts = cues(code);
  let next = 0, clock = 0;                                    // clock: seconds since the start, whatever speed says
  const due = () => { while (next < parts.length && parts[next].at <= clock + 1e-9) { const p = parts[next++], old = errors.length; perform(p); if (errors.length > old) eng.onError && eng.onError(errors[errors.length - 1]); } };
  function values(prog) {                                     // this frame's numbers for one shader
    const U = { time: S.time };
    for (const u of prog.uniforms) {
      let v;
      try { v = typeof u.value === 'function' ? u.value({ time: S.time, bpm: S.bpm, speed: S.speed, resolution: [w, h] }) : play(u.value, S); } catch (e) { warn(`${u.what}: ${explain(e, { code: '', line: 0 }).error}`); }
      if (typeof v !== 'number' || v !== v) { warn(`${u.what}: the function gave ${v === undefined ? 'nothing back (is there a return?)' : v}, so I used ${u.fallback}`); v = u.fallback; }
      U[u.name] = v;
    }
    return U;
  }
  function draw() {
    const res = [w, h];
    let cards = null;
    // every output reads what was there one frame ago, then all change together
    for (const o of eng.outs) {
      if (!o.prog) continue;
      const U = values(o.prog); U.resolution = res;
      for (const r of o.prog.reads) U[r.name] = r instanceof Source ? (r.on ? (cards = cards || testCard(w, h, S.time)) : blank(w, h)) : r.tex;
      const d = o.next.data;
      o.prog.run(w, h, U, d);
      for (let i = 0; i < d.length; i++) { const v = d[i]; d[i] = v > 0 ? (v >= 1 ? 1 : Math.round(v * 255) / 255) : 0; }   // a buffer keeps 256 steps from 0 to 1
      o.done = true;
    }
    for (const o of eng.outs) if (o.done) { [o.tex, o.next] = [o.next, o.tex]; o.done = false; }
  }
  const api = {
    code, prints, errors, scope: S, eng, outs: eng.outs, w, h, parts, values,
    get ok() { return !errors.length; }, get error() { return errors[0] && errors[0].error; }, get line() { return errors[0] && errors[0].line; },
    get time() { return S.time; }, get clock() { return clock; }, get show() { return eng.show; }, sound: ears,
    /** go on by dt seconds; with cpu: false only the numbers move (the graphics card draws) */
    step(dt = 1 / 30, paint = cpu) {
      clock += dt; S.time += dt * (Number.isFinite(+S.speed) ? +S.speed : 1);
      ears.step(clock, dt); due();
      if (typeof S.update === 'function') { try { S.update(dt * 1000); } catch (e) { warn('update: ' + explain(e, { code: '', line: 0 }).error); } }
      if (paint) draw();
      return api;
    },
    /** jump: everything before t is skipped, except the cues that fall due */
    jump(t) { const back = 0.4, from = Math.max(clock, t - back); if (from > clock) { S.time += (from - clock) * (+S.speed || 0); clock = from; due(); } return api; },
    draw, pixels: (k = eng.show === 4 ? 0 : eng.show) => eng.outs[k].tex.data,
    /** run one more piece of code in the running sketch, as Alt-Enter does; true when it worked */
    perform: text => perform({ at: clock, line: 0, code: text }),
    /** does anything read a buffer? Then a frame depends on the ones before it */
    get remembers() { return eng.outs.some(o => o.prog && o.prog.reads.some(r => r instanceof Output)); },
  };
  due();
  return api;
}
export { Output, Source, Chain };
