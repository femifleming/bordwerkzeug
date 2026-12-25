// neural's pure part: no page, no sound card, just arrays and loops. The lab bench (lab.js) draws
// what this records; node tests it (tests/neural.test.mjs). Nothing here is a library you can't read:
// every network piece is a few lines of loops, the same ones the lessons have you write.
//
//   rng(seed)               a seeded random source: { random(), randn() } (the same numbers every run)
//   layer(nIn, nOut, act)   a dense layer: W (nOut rows of nIn), b, forward(x), backward(dy), step(lr)
//   mlp([sizes], hid, out)  layers in a row: forward, backward, step, count
//   synth(kind, hz, secs)   test sounds at SR = 16000: sine, saw, square, noise, pluck, kick, hat, bell
//   frames, spectrum, hzToMel, melBands, melFrames, standardise, fromMel, soundBook
//   softmax, recall, umatrix, kl ... reference answers the checks compare yours with
//   runLab(code, opts)      run learner code with the kit, record what it printed, plotted and played
import { guard } from '../signal/dsp.js';

export const SR = 16000;

// ------------------------------------------------------------------ randomness you can repeat

export function rng(seed = 1) {
  let a = seed >>> 0;
  let spare = null;
  const random = () => {                       // mulberry32: 32 bits of state, good enough for this
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randn = () => {                        // a bell curve: mean 0, spread 1 (Box-Muller)
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u = 0, v = 0;
    while (u === 0) u = random();
    v = random();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
  return { random, randn };
}

// ------------------------------------------------------------------ the layer kit

export const ACTS = {
  linear: { f: z => z, d: () => 1 },
  tanh: { f: z => Math.tanh(z), d: (z, y) => 1 - y * y },
  sigmoid: { f: z => 1 / (1 + Math.exp(-z)), d: (z, y) => y * (1 - y) },
  relu: { f: z => (z > 0 ? z : 0), d: z => (z > 0 ? 1 : 0) },
  leaky: { f: z => (z > 0 ? z : 0.01 * z), d: z => (z > 0 ? 1 : 0.01) },
};

/** a dense layer: y = act(W x + b). W has nOut rows, each nIn long. Gradients add up until step(). */
export function layer(nIn, nOut, act = 'tanh', R = rng(1)) {
  if (!ACTS[act]) throw new Error(`layer( ) knows the activations ${Object.keys(ACTS).join(', ')}; not "${act}"`);
  const scale = Math.sqrt((act === 'relu' || act === 'leaky' ? 2 : 1) / nIn);
  const W = [], b = [], gW = [], gb = [];
  for (let o = 0; o < nOut; o++) {
    W.push([]); gW.push(new Array(nIn).fill(0)); b.push(0); gb.push(0);
    for (let i = 0; i < nIn; i++) W[o].push(R.randn() * scale);
  }
  const A = ACTS[act];
  const L = {
    nIn, nOut, act, W, b, gW, gb, x: null, z: null, y: null,
    forward(x) {
      if (!x || x.length !== nIn) throw new Error(`this layer takes ${nIn} numbers in; it got ${x ? x.length : 'nothing'}`);
      const z = new Array(nOut), y = new Array(nOut);
      for (let o = 0; o < nOut; o++) {
        let s = b[o];
        for (let i = 0; i < nIn; i++) s += W[o][i] * x[i];
        z[o] = s; y[o] = A.f(s);
      }
      L.x = x; L.z = z; L.y = y;
      return y.slice();
    },
    backward(dy) {
      const dx = new Array(nIn).fill(0);
      for (let o = 0; o < nOut; o++) {
        const dz = dy[o] * A.d(L.z[o], L.y[o]);
        gb[o] += dz;
        for (let i = 0; i < nIn; i++) { gW[o][i] += dz * L.x[i]; dx[i] += W[o][i] * dz; }
      }
      return dx;
    },
    step(lr) {
      for (let o = 0; o < nOut; o++) {
        b[o] -= lr * gb[o]; gb[o] = 0;
        for (let i = 0; i < nIn; i++) { W[o][i] -= lr * gW[o][i]; gW[o][i] = 0; }
      }
    },
    count: () => nOut * nIn + nOut,
  };
  return L;
}

/** mlp([2, 8, 1], 'tanh', 'sigmoid'): layers in a row */
export function mlp(sizes, hidden = 'tanh', out = 'linear', R = rng(1)) {
  const layers = [];
  for (let k = 0; k + 1 < sizes.length; k++) layers.push(layer(sizes[k], sizes[k + 1], k + 2 === sizes.length ? out : hidden, R));
  return {
    layers,
    forward(x) { for (const L of layers) x = L.forward(x); return x; },
    backward(dy) { for (let k = layers.length - 1; k >= 0; k--) dy = layers[k].backward(dy); return dy; },
    step(lr) { for (const L of layers) L.step(lr); },
    count: () => layers.reduce((s, L) => s + L.count(), 0),
  };
}

// ------------------------------------------------------------------ sound in, numbers out

/** a test sound, SR samples a second, -1..1 */
export function synth(kind = 'sine', hz = 220, seconds = 0.5, R = rng(7)) {
  const n = Math.max(1, Math.round(SR * Math.min(10, seconds)));
  const s = new Float32Array(n);
  let ph = 0, lp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = hz;
    ph += f / SR; ph -= Math.floor(ph);
    let v = 0;
    switch (kind) {
      case 'sine': v = Math.sin(2 * Math.PI * ph); break;
      case 'saw': v = 2 * ph - 1; break;
      case 'square': v = ph < 0.5 ? 0.8 : -0.8; break;
      case 'noise': v = R.random() * 2 - 1; break;
      case 'pluck': { const raw = 2 * ph - 1; lp += (raw - lp) * Math.max(0.02, Math.exp(-t * 6)); v = lp * Math.exp(-t * 5); break; }
      case 'kick': { const k = 50 + 120 * Math.exp(-t * 30); ph += (k - f) / SR; v = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 9); break; }
      case 'hat': { const w = R.random() * 2 - 1; v = (w - prev) * 0.6 * Math.exp(-t * 25); prev = w; break; }
      case 'bell': v = (Math.sin(2 * Math.PI * hz * t) + 0.6 * Math.sin(2 * Math.PI * hz * 2.76 * t) + 0.4 * Math.sin(2 * Math.PI * hz * 5.4 * t)) / 2 * Math.exp(-t * 3); break;
      default: throw new Error(`synth( ) knows sine, saw, square, noise, pluck, kick, hat and bell; not "${kind}"`);
    }
    s[i] = v * 0.5;
  }
  return s;
}

/** cut a sound into frames of `size` samples, a new one every `hop` */
export function frames(s, size = 512, hop = 256) {
  const out = [];
  for (let at = 0; at + size <= s.length; at += hop) out.push(s.slice(at, at + size));
  return out;
}

const tables = new Map();
function trig(N) {
  if (!tables.has(N)) {
    const c = new Float64Array(N), s = new Float64Array(N), w = new Float64Array(N);
    for (let i = 0; i < N; i++) { c[i] = Math.cos(2 * Math.PI * i / N); s[i] = Math.sin(2 * Math.PI * i / N); w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); }
    tables.set(N, { c, s, w });
  }
  return tables.get(N);
}
/** how strong each frequency is in one frame: a Hann window, then a plain DFT. N/2 numbers; bin k is k * SR / N Hz */
export function spectrum(frame) {
  const N = frame.length, { c, s, w } = trig(N);
  const out = new Array(N / 2);
  for (let k = 0; k < N / 2; k++) {
    let re = 0, im = 0;
    for (let i = 0, j = 0; i < N; i++, j = (j + k) % N) { const x = frame[i] * w[i]; re += x * c[j]; im -= x * s[j]; }
    out[k] = Math.sqrt(re * re + im * im) / (N / 4);
  }
  return out;
}

export const hzToMel = f => 2595 * Math.log10(1 + f / 700);
export const melToHz = m => 700 * (Math.pow(10, m / 2595) - 1);

/** n mel bands from a spectrum: every bin goes into the band its mel height falls in; energy in dB */
export function melBands(mags, n = 16) {
  const top = hzToMel(SR / 2), e = new Array(n).fill(0);
  for (let k = 0; k < mags.length; k++) {
    const f = k * SR / (2 * mags.length);
    const band = Math.min(n - 1, Math.floor(hzToMel(f) / top * n));
    e[band] += mags[k] * mags[k];
  }
  return e.map(x => 10 * Math.log10(x + 1e-9));
}

export const melFrames = (s, n = 16) => frames(s).map(f => melBands(spectrum(f), n));

/** every column to mean 0, spread 1 (what Neurosonde's running standardisation does, all at once) */
export function standardise(rows) {
  const d = rows[0].length, mean = new Array(d).fill(0), std = new Array(d).fill(0);
  for (const r of rows) for (let j = 0; j < d; j++) mean[j] += r[j] / rows.length;
  for (const r of rows) for (let j = 0; j < d; j++) std[j] += (r[j] - mean[j]) ** 2 / rows.length;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
  return { rows: rows.map(r => r.map((x, j) => (x - mean[j]) / std[j])), mean, std };
}

/** a sound from a mel picture: a few sines in each band, as loud as the band says (a rough phantom engine) */
export function fromMel(db, seconds = 0.4) {
  const n = db.length, top = hzToMel(SR / 2), R = rng(11);
  const len = Math.round(SR * Math.min(4, seconds)), s = new Float32Array(len);
  const peak = Math.max(...db);
  for (let b = 0; b < n; b++) {
    const a = Math.pow(10, (db[b] - peak) / 20);
    if (a < 0.003) continue;
    const lo = melToHz(b / n * top), hi = melToHz((b + 1) / n * top);
    for (let p = 0; p < 6; p++) {
      const f = Math.max(30, lo + (hi - lo) * R.random()), ph = R.random() * 2 * Math.PI, inc = 2 * Math.PI * f / SR;
      for (let i = 0; i < len; i++) s[i] += a * Math.sin(ph + inc * i);
    }
  }
  let m = 0;
  for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(s[i]));
  const fade = Math.round(SR * 0.01);
  for (let i = 0; i < len; i++) s[i] = s[i] / (m || 1) * 0.45 * Math.min(1, i / fade, (len - 1 - i) / fade);
  return s;
}

let book = null;
/** four kinds of sound as standardised 16-band mel frames: x, labels, names, and hear(row) */
export function soundBook() {
  if (!book) {
    const kinds = [['low tone', synth('saw', 110, 0.5)], ['high tone', synth('square', 1320, 0.5)], ['noise', synth('noise', 0, 0.5)], ['pluck', synth('pluck', 330, 0.5)]];
    const raw = [], labels = [];
    kinds.forEach(([, s], k) => { for (const m of melFrames(s)) { raw.push(m); labels.push(k); } });
    const st = standardise(raw);
    book = { raw, x: st.rows, labels, names: kinds.map(k => k[0]), mean: st.mean, std: st.std };
  }
  const b = book;
  const unstd = row => row.map((v, j) => v * b.std[j] + b.mean[j]);
  return { x: b.x.map(r => r.slice()), labels: b.labels.slice(), names: b.names.slice(), mean: b.mean.slice(), std: b.std.slice(),
    unstd, hear: (row, seconds = 0.4) => fromMel(unstd(row), seconds) };
}

// ------------------------------------------------------------------ reference answers (the checks compare yours with these)

export function softmax(xs, temp = 1) {
  const m = Math.max(...xs.map(x => x / temp));
  const e = xs.map(x => Math.exp(x / temp - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / s);
}
/** modern Hopfield recall: p_i = softmax(-beta/2 |q - k_i|^2), as in Neurosonde's hopfieldRecall */
export function recall(q, keys, beta = 1) {
  return softmax(keys.map(k => -0.5 * beta * k.reduce((s, v, j) => s + (q[j] - v) ** 2, 0)));
}
/** KL( N(mu, e^lv) || N(0, 1) ), summed over dimensions */
export const kl = (mu, lv) => mu.reduce((s, m, j) => s - 0.5 * (1 + lv[j] - m * m - Math.exp(lv[j])), 0);
const dist = (a, b) => Math.sqrt(a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0));
/** index of the node nearest x */
export function bmu(nodes, x) {
  let best = 0, bd = Infinity;
  nodes.forEach((w, i) => { const d = dist(w, x); if (d < bd) { bd = d; best = i; } });
  return best;
}
/** the U-matrix: for each node, the mean distance to its up/down/left/right neighbours */
export function umatrix(nodes, rows, cols) {
  const u = [];
  for (let r = 0; r < rows; r++) {
    u.push([]);
    for (let c = 0; c < cols; c++) {
      let s = 0, k = 0;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        s += dist(nodes[r * cols + c], nodes[rr * cols + cc]); k++;
      }
      u[r].push(s / k);
    }
  }
  return u;
}
export const mse = (a, b) => a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0) / a.length;

/** a C array from numbers (nested arrays are flattened row by row) */
export function toC(name, values, perLine = 6) {
  const flat = [].concat(...[values].flat(3)).map(Number);
  const parts = flat.map(v => (Object.is(v, -0) ? 0 : v).toFixed(6) + 'f');
  const lines = [];
  for (let i = 0; i < parts.length; i += perLine) lines.push('    ' + parts.slice(i, i + perLine).join(', '));
  return `static const float ${name}[${flat.length}] = {\n${lines.join(',\n')}\n};`;
}

// ------------------------------------------------------------------ running your code

// the deep chapter's helpers (deep.js) join the lab's kit here: extendKit(R => ({ name: fn, ... })).
// R is the run's seeded random source, so whatever they draw repeats run to run
const kitMore = [];
export function extendKit(make) { kitMore.push(make); }

/** names your code makes (let, const, var, function, class): the checks can call them afterwards */
export function declared(code) {
  const out = new Set();
  code = code.replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, '""').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  const re = /\b(?:function|class)\s+([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = re.exec(code))) out.add(m[1]);
  // let a = 1, b = [2, 3], c: every name in the list, not just the first
  const decl = /\b(?:let|const|var)\s+([^\n;]*)/g;
  while ((m = decl.exec(code))) {
    let depth = 0, part = '';
    const parts = [];
    for (const ch of m[1]) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth--;
      if (ch === ',' && depth === 0) { parts.push(part); part = ''; } else part += ch;
    }
    parts.push(part);
    for (const p of parts) { const n = p.match(/^\s*([A-Za-z_$][\w$]*)/); if (n && !/^(?:of|in)$/.test(n[1])) out.add(n[1]); }
  }
  return [...out];
}

/**
 * Run lab code. Gives back { ok, error, line, output, prints, curves, plane, heats, bars, cons, sounds, fns }:
 *   curves  [{ name, values }]                    from curve(values, name)
 *   plane   { dots: [{ points, labels }], lines: [fn], paths: [points], boundary: fn }
 *   heats   [{ name, rows }]   bars [{ name, values }]   cons { u, hits }
 *   sounds  [Float32Array] (SR)                   from play(samples) and sound(fn, seconds)
 *   fns     every name your code declared, as it was at the end (so a check can call your functions)
 */
export function runLab(code, { onPrint = null } = {}) {
  const rec = { prints: [], curves: [], plane: { dots: [], lines: [], paths: [], boundary: null }, heats: [], bars: [], cons: null, sounds: [] };
  const R = rng(1);
  const fmt = x => {
    if (typeof x === 'number') return Number.isInteger(x) ? String(x) : String(+x.toPrecision(6));
    if (Array.isArray(x) || ArrayBuffer.isView(x)) return '[' + Array.from(x).slice(0, 64).map(fmt).join(', ') + (x.length > 64 ? ', …' : '') + ']';
    if (x && typeof x === 'object') { try { return JSON.stringify(x, (k, v) => (typeof v === 'number' ? +v.toPrecision(6) : v)); } catch (e) { return String(x); } }
    return String(x);
  };
  const nums = (v, what) => {
    if (!v || typeof v.length !== 'number') throw new Error(`${what} wants a list of numbers`);
    return Array.from(v, Number);
  };
  const kit = {
    print: (...a) => { const l = a.map(fmt).join(' '); rec.prints.push(l); onPrint && onPrint(l); },
    random: R.random, randn: R.randn, SR, Math,
    curve(values, name = 'loss') { rec.curves.push({ name: String(name), values: nums(values, 'curve( )') }); },
    dots(points, labels = null) {
      if (!Array.isArray(points)) throw new Error('dots( ) wants a list of points, like [[0.1, 0.5], [0.3, 0.2]]');
      rec.plane.dots.push({ points: points.map(p => [+p[0], +p[1]]), labels: labels ? Array.from(labels, Number) : points.map(p => (p.length > 2 ? +p[2] : 0)) });
    },
    line(fn) { if (typeof fn !== 'function') throw new Error('line( ) wants a function of x, like line(x => 2 * x + 1)'); rec.plane.lines.push(fn); },
    path(points) { rec.plane.paths.push(points.map(p => [+p[0], +p[1]])); },
    boundary(fn) { if (typeof fn !== 'function') throw new Error('boundary( ) wants a function of x and y giving 0..1'); rec.plane.boundary = fn; },
    heat(rows, name = 'picture') { rec.heats.push({ name: String(name), rows: Array.from(rows, r => nums(r, 'heat( )')) }); },
    bars(values, name = 'values') { rec.bars.push({ name: String(name), values: nums(values, 'bars( )') }); },
    constellation(u, hits = null) { rec.cons = { u: Array.from(u, r => nums(r, 'constellation( )')), hits: hits ? Array.from(hits, r => Array.from(r, Number)) : null }; },
    play(samples) {
      if (!samples || typeof samples.length !== 'number') throw new Error('play( ) wants samples: a list of numbers from -1 to 1');
      const s = Float32Array.from(samples, v => (Number.isFinite(+v) ? Math.max(-1, Math.min(1, +v)) : 0));
      rec.sounds.push(s);
      return s;
    },
    sound(fn, seconds = 1) {
      const n = Math.round(SR * Math.max(0, Math.min(10, seconds))), s = new Float32Array(n);
      for (let i = 0; i < n; i++) { const v = +fn(i); s[i] = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0; }
      rec.sounds.push(s);
      return s;
    },
    synth: (kind, hz, seconds) => synth(kind, hz, seconds, R),
    frames, spectrum, melFrames, fromMel, soundBook, toC,
    layer: (nIn, nOut, act) => layer(nIn, nOut, act, R),
    mlp: (sizes, hidden, out) => mlp(sizes, hidden, out, R),
  };
  for (const make of kitMore) Object.assign(kit, make(R));
  // your code runs inside { } so your own names can step in front of the kit's (a let spectrum = ... of yours wins)
  const names = Object.keys(kit);
  const exp = declared(code);
  const body = '"use strict"; let __ww = 0; {\n' + guard(code, '__ww', 6e7) +
    `\n;return {${exp.map(n => `${JSON.stringify(n)}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ')}};\n}`;
  const out = { ...rec, ok: true, fns: {}, code };
  try {
    const f = new Function(...names, body);
    out.fns = f(...names.map(k => kit[k])) || {};
  } catch (e) {
    out.ok = false;
    out.error = friendly(e);
    const line = e.line ? e.line - 3 : +((String(e.stack).match(/<anonymous>:(\d+)/) || [])[1]) - 3;
    if (line > 0) out.line = line;
  }
  out.cons = rec.cons;
  out.output = rec.prints.join('\n');
  return out;
}

export function friendly(e) {
  const m = String(e && e.message || e);
  let x;
  if ((x = m.match(/Can't find variable: (\w+)|(\w+) is not defined/))) return `I don't know "${x[1] || x[2]}". Spelled the same everywhere (capitals count)? Made with let or function first?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( [ { or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError|Unexpected keyword/.test(m)) return 'JavaScript can\'t read something here: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|null is not an object|Cannot read propert/.test(m)) return m + ': something here is empty. A list index past the end? A name that never got a value?';
  if (/Cannot declare a let variable twice|has already been declared/.test(m)) return m + ': each name can be made with let only once';
  return m;
}
