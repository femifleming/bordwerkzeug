// signal's pure helpers: no page, no sound card, just numbers. The bench and the checks use
// them, and node tests them (tests/signal.test.mjs).
//
//   render(fn, seconds)        call fn(n) for every sample: a Float32Array of -1..1
//   beat(formula, n)           one bytebeat sample: formula(t) with t = n / 6 (8 kHz feel), & 255, -> -1..1
//   bytebeat(formula, seconds) a whole bytebeat sound
//   analyse(samples)           what a sound is like: peak, rms, pitch, jumps, decay, levels, hold
//   wrap(i, n)                 i % n that never goes negative
//   inScale(midi, root, steps) is this note one of the scale's steps (in any octave)?
//   due(next, start, seconds, until)  which ticks of an `every` loop are due before `until`
export const SR = 48000;

export function render(fn, seconds = 1, sr = SR) {
  const n = Math.max(0, Math.min(sr * 10, Math.round(sr * seconds)));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = +fn(i);
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}

export const classic = t => t * (t >> 5 | t >> 8);
export function beat(formula, n, div = 6) {
  const t = Math.floor(n / div);
  return ((formula(t) & 255) / 128) - 1;
}
export function bytebeat(formula, seconds = 4, sr = SR) { return render(n => beat(formula, n), seconds, sr); }

/** a few honest numbers about a sound */
export function analyse(s, sr = SR) {
  const n = s ? s.length : 0;
  const info = { length: n, seconds: n / sr, peak: 0, rms: 0, freq: 0, jumps: 0, decay: 1, levels: 0, hold: 0, mean: 0 };
  if (!n) return info;
  let sum = 0, sq = 0, up = 0, jumps = 0, runs = 1;
  const levels = new Set();
  for (let i = 0; i < n; i++) if (Math.abs(s[i]) > info.peak) info.peak = Math.abs(s[i]);
  let env = 0, heard = 0;                                 // a peak follower: how loud it is just now
  const floor = Math.max(1e-4, info.peak * 0.02);         // quieter than this, nobody hears the jumps
  for (let i = 0; i < n; i++) {
    const x = s[i];
    sum += x; sq += x * x;
    if (i) {
      if (s[i - 1] < 0 && x >= 0) up++;
      if (env > floor) { heard++; if (Math.abs(x - s[i - 1]) > env * 0.9) jumps++; }   // a jump: most of the way across in one sample
      env = Math.max(env * 0.9995, Math.abs(x));
      if (x !== s[i - 1]) runs++;
    } else env = Math.abs(x);
    if (i < 48000 && levels.size < 1000) levels.add(Math.round(x * 1e5));
  }
  info.mean = sum / n;
  info.rms = Math.sqrt(sq / n);
  info.freq = up / (n / sr);
  info.jumps = heard ? jumps / (heard / sr) : 0;
  info.levels = levels.size;
  info.hold = n / runs;
  const k = Math.max(1, Math.floor(n / 10));
  info.decay = rms(s, n - k, n) / (rms(s, 0, k) || 1e-9);
  return info;
}
export function rms(s, a = 0, b = s.length) {
  let sq = 0;
  for (let i = a; i < b; i++) sq += s[i] * s[i];
  return b > a ? Math.sqrt(sq / (b - a)) : 0;
}

export const wrap = (i, n) => ((i % n) + n) % n;
export const inScale = (midi, root, steps) => steps.includes(wrap(Math.round(midi) - root, 12));

/** the ticks i >= next whose time start + i * seconds falls before `until` */
export function due(next, start, seconds, until) {
  const out = [];
  if (!(seconds > 0)) return out;
  for (let i = next; start + i * seconds < until && out.length < 1000; i++) out.push(i);
  return out;
}

/** two lists of numbers the same? (for checks comparing tones) */
export const same = (a, b, eps = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < eps);

/**
 * A loop that never ends would freeze the whole app, so before running your code every
 * `for (...) {` and `while (...) {` gets a counter put just inside its first bracket, on the
 * same line (so error line numbers stay right). After `limit` turns in all it stops with a
 * kind message. `name` must be declared (let name = 0) where the code runs.
 */
export function guard(code, name = '__ww', limit = 5e7) {
  const stop = ` if (++${name} > ${limit}) throw new Error('a loop went round and round and never ended: is something counting the wrong way, or never changing?');`;
  let out = '', i = 0;
  const n = code.length;
  while (i < n) {
    const c = code[i], d = code[i + 1];
    if (c === '/' && d === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? n : j; out += code.slice(i, e); i = e; continue; }
    if (c === '/' && d === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += code.slice(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; }
      out += code.slice(i, j + 1); i = j + 1; continue;
    }
    const m = /^(?:for|while)\s*\(/.exec(code.slice(i, i + 16));
    if (m && !/[\w$.]/.test(code[i - 1] || '')) {
      let j = i + m[0].length, depth = 1;
      while (j < n && depth) { if (code[j] === '(') depth++; else if (code[j] === ')') depth--; j++; }
      let k = j;
      while (k < n && (code[k] === ' ' || code[k] === '\t')) k++;
      if (code[k] === '{') { out += code.slice(i, k + 1) + stop; i = k + 1; continue; }
      out += code.slice(i, j); i = j; continue;
    }
    out += c; i++;
  }
  return out;
}
