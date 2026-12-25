// bodies' pure parts: no page, no sound card. The bench and the checks use them, and node
// tests them (tests/bodies.test.mjs).
//
//   runBody(code)                  run the learner's JavaScript with the bench's words; gives back
//                                  { ok, prints, output, samples, info, shapes, error, line }
//   analyse(samples)               peak, rms, pitch, decay, brightness, blew (it exploded)
//   pitch(s, sr, from, to)         the pitch of a stretch of sound (autocorrelation), in Hz
//   rmsAt / brightAt / goertzel    how loud, how bright, how strong one frequency is, in a stretch (seconds)
//   strongest(s, sr, lo, hi)       the loudest frequency between lo and hi Hz
//   tone(s, sr, f, from, to)       the same, through a smooth (Hann) window: weak partials next to strong ones
//   peakHz(s, sr, lo, hi, from, to) the loudest frequency between lo and hi, to a hundredth of a hertz
//   rng(seed)                      a repeatable Math.random (so every run, and every check, is the same)
import { guard } from '../signal/dsp.js';

export const SR = 48000;
const MAX_SHAPES = 1500, MAX_FLOATS = 3e6;

/** a small, repeatable random number maker (mulberry32): the same numbers every run */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

/**
 * Run the learner's code. The words it can use:
 *   print(...)             a line in the console
 *   sound(fn, seconds)     fn(n) gives the sample for step n (SR of them a second): a sound
 *   play(samples)          play an array of samples you filled yourself
 *   show(x)                photograph the body: a number (one mass), an array (a string), or
 *   show(grid, width)      a flat array that is really rows of `width` (a drum skin)
 *   show(ring, 'ring')     an array drawn as a closed ring of masses (scanned synthesis)
 *   SR, mtof, Math (with a repeatable Math.random)
 *   ear.peak(samples, lo, hi, from, to)   the loudest frequency between lo and hi Hz (from..to in seconds)
 *   ear.level(samples, hz, from, to)      how strong one frequency is
 *   ear.pitch(samples, from, to)          the pitch, in Hz (the deep chapter measures its own sounds)
 */
export function runBody(code, { limit = 1.5e8 } = {}) {
  const prints = [], shapes = [];
  let samples = null, floats = 0;
  const M = Object.create(Math);
  M.random = rng(1);
  const fmt = x => typeof x === 'number' ? String(Math.round(x * 1e6) / 1e6)
    : (x && typeof x === 'object' && x.length !== undefined && typeof x !== 'string') ? '[' + Array.from(x).slice(0, 16).map(fmt).join(', ') + (x.length > 16 ? ', …' : '') + ']'
    : typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x);
  const api = {
    print: (...a) => { if (prints.length < 500) prints.push(a.map(fmt).join(' ')); },
    sound(fn, seconds = 1) {
      if (typeof fn !== 'function') throw new Error('sound( ) wants a function first, like sound(n => Math.sin(n * 0.05), 1)');
      const len = Math.max(0, Math.min(SR * 10, Math.round(SR * (+seconds || 1))));
      const out = new Float32Array(len);
      for (let n = 0; n < len; n++) out[n] = +fn(n);
      samples = out;
      return out;
    },
    play(s) {
      if (!s || s.length === undefined) throw new Error('play( ) wants an array of samples, like play(out)');
      samples = Float32Array.from(s.length > SR * 10 ? Array.prototype.slice.call(s, 0, SR * 10) : s, Number);
      return samples;
    },
    show(x, width) {
      if (shapes.length >= MAX_SHAPES || floats > MAX_FLOATS) return;
      if (typeof x === 'number') { shapes.push({ kind: 'mass', data: Float32Array.of(x) }); floats++; return; }
      if (!x || x.length === undefined) throw new Error('show( ) wants a number or an array');
      const w = width === 'ring' ? 0 : +width || 0;
      const kind = Array.isArray(x[0]) || ArrayBuffer.isView(x[0]) ? 'grid' : w > 0 ? 'grid' : 'line';
      let data, cols = width === 'ring' ? 'ring' : w;
      if (Array.isArray(x[0]) || ArrayBuffer.isView(x[0])) { cols = x[0].length; data = new Float32Array(x.length * cols); x.forEach((row, j) => data.set(Array.from(row, Number), j * cols)); }
      else data = Float32Array.from(x, Number);
      floats += data.length;
      shapes.push({ kind, data, w: cols });
    },
    SR, mtof, Math: M,
    ear: {
      peak: (x, lo = 40, hi = 2000, from = 0, to = 0.5) => peakHz(x, SR, lo, hi, from, to),
      level: (x, f, from = 0, to = 0.5) => tone(x, SR, f, from, to),
      pitch: (x, from = 0.05, to = 0.25) => pitch(x, SR, from, to),
    },
  };
  const result = extra => {
    const info = analyse(samples);
    return { prints, output: prints.join('\n'), samples, info, shapes, code, ...extra };
  };
  try {
    const f = new Function(...Object.keys(api), '"use strict"; let __ww = 0;\n' + guard(code, '__ww', limit));
    f(...Object.values(api));
  } catch (e) {
    const line = e && e.line ? e.line - 3 : (String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1] - 3;
    return result({ ok: false, error: friendly(e), line: line > 0 ? line : undefined });
  }
  return result({ ok: true });
}

/** JavaScript's error messages, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  if (/Can't find variable: (\w+)|(\w+) is not defined/.test(m)) {
    const v = m.match(/variable: (\w+)/)?.[1] || m.match(/(\w+) is not defined/)?.[1];
    return `I don't know "${v}". Is it spelled the same everywhere (capitals count)? Did you make it with let first?`;
  }
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or [ missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that ( ) comes only after a function\'s name';
  if (/undefined is not an object|Cannot read propert|Cannot set propert/.test(m)) return m + ': something here is empty (undefined). An index past the end of an array?';
  if (/Attempted to assign to readonly|Assignment to constant/.test(m)) return m + ': a const can\'t change. Make it with let if it has to.';
  return m;
}

// ------------------------------------------------------------------ listening without ears

const span = (s, sr, a, b) => [Math.max(0, Math.floor(a * sr)), Math.min(s.length, Math.floor(b * sr))];

export function rmsAt(s, sr = SR, a = 0, b = 1e9) {
  if (!s) return 0;
  const [i0, i1] = span(s, sr, a, b);
  let q = 0;
  for (let i = i0; i < i1; i++) q += s[i] * s[i];
  return i1 > i0 ? Math.sqrt(q / (i1 - i0)) : 0;
}

/** how bright: the size of sample-to-sample steps against the size of the sound (0 dark .. 2 harsh) */
export function brightAt(s, sr = SR, a = 0, b = 1e9) {
  if (!s) return 0;
  const [i0, i1] = span(s, sr, a, b);
  let d = 0, e = 0;
  for (let i = i0 + 1; i < i1; i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] * s[i]; }
  return e > 1e-12 ? Math.sqrt(d / e) : 0;
}

/** how strong one frequency is in a stretch (about 1 for a sine of amplitude 1) */
export function goertzel(s, sr, f, a = 0, b = 1e9) {
  if (!s) return 0;
  const [i0, i1] = span(s, sr, a, b);
  const n = Math.max(1, i1 - i0), k = 2 * Math.cos(2 * Math.PI * f / sr);
  let s1 = 0, s2 = 0;
  for (let i = i0; i < i1; i++) { const s0 = s[i] + k * s1 - s2; s2 = s1; s1 = s0; }
  return 2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) / n;
}

/** the loudest frequency between lo and hi (Hz), looked for in steps, then refined */
export function strongest(s, sr = SR, lo = 40, hi = 2000, a = 0, b = 0.5, step = 4) {
  let best = lo, top = -1;
  for (let f = lo; f <= hi; f += step) { const g = goertzel(s, sr, f, a, b); if (g > top) { top = g; best = f; } }
  for (let f = best - step; f <= best + step; f += 0.5) { const g = goertzel(s, sr, f, a, b); if (g > top) { top = g; best = f; } }
  return best;
}

/**
 * Pitch by autocorrelation (McLeod's normalised square difference): how alike the sound is to
 * itself shifted by each lag; the first lag where it's nearly as alike as it gets is one period.
 */
export function pitch(s, sr = SR, a = 0.05, b = 0.25, lo = 40, hi = 2400) {
  if (!s || s.length < 64) return 0;
  let [i0, i1] = span(s, sr, a, b);
  if (i1 - i0 < sr / lo * 2.2) { i0 = 0; i1 = Math.min(s.length, Math.floor(sr * 0.25)); }
  const n = i1 - i0, minLag = Math.max(2, Math.floor(sr / hi)), maxLag = Math.min(Math.ceil(sr / lo), Math.floor(n / 2));
  if (maxLag <= minLag) return 0;
  const w = n - maxLag, r = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1 && lag < n; lag++) {
    let ac = 0, m = 0;
    for (let i = i0; i < i0 + w; i++) { const x = s[i], y = s[i + lag]; ac += x * y; m += x * x + y * y; }
    r[lag] = m > 1e-12 ? 2 * ac / m : 0;
  }
  let top = 0;
  for (let lag = minLag; lag <= maxLag; lag++) top = Math.max(top, r[lag]);
  if (top < 0.3) return 0;
  // the first peak that is nearly the highest: avoids reading one note an octave low
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (r[lag] >= 0.9 * top && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
      const y0 = r[lag - 1], y1 = r[lag], y2 = r[lag + 1], den = y0 - 2 * y1 + y2;
      const shift = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
      return sr / (lag + Math.max(-0.5, Math.min(0.5, shift)));
    }
  }
  return 0;
}

/** a few honest numbers about a sound */
export function analyse(s, sr = SR) {
  const info = { seconds: 0, peak: 0, rms: 0, pitch: 0, decay: 1, bright: 0, blew: false, silent: true };
  if (!s || !s.length) return info;
  let peak = 0, bad = false;
  for (let i = 0; i < s.length; i++) { const x = s[i]; if (x !== x || !isFinite(x)) { bad = true; break; } const ax = Math.abs(x); if (ax > peak) peak = ax; }
  info.seconds = s.length / sr;
  info.blew = bad || peak > 100;
  info.peak = bad ? Infinity : peak;
  if (info.blew) return info;
  info.rms = rmsAt(s, sr);
  info.silent = info.rms < 1e-4;
  const tenth = info.seconds / 10;
  info.decay = rmsAt(s, sr, info.seconds - tenth, info.seconds) / (rmsAt(s, sr, 0, tenth) || 1e-9);
  info.bright = brightAt(s, sr);
  info.pitch = pitch(s, sr);
  return info;
}

/** what a run's sound is like, for the console (one line) */
export function describe(info) {
  if (!info || !info.seconds) return '';
  if (info.blew) return 'it blew up: the numbers ran away to ' + (isFinite(info.peak) ? Math.round(info.peak).toLocaleString('en') : 'infinity') + ' (so I didn\'t play it)';
  if (info.silent) return `made ${info.seconds.toFixed(1)} s of silence`;
  return `made ${info.seconds.toFixed(1)} s of sound · loudest ${info.peak.toFixed(2)}` + (info.pitch ? ` · pitch ≈ ${info.pitch.toFixed(1)} Hz` : '') +
    (info.decay < 0.5 ? ' · it dies away' : info.decay > 0.8 ? ' · it keeps going' : '');
}

/** the lowest clear resonance between lo and hi Hz: the first peak at least `frac` as strong as the loudest */
export function lowest(s, sr = SR, lo = 40, hi = 2000, a = 0, b = 0.5, step = 4, frac = 0.1) {
  const fs = [], gs = [];
  for (let f = lo; f <= hi; f += step) { fs.push(f); gs.push(goertzel(s, sr, f, a, b)); }
  let top = 0;
  for (const g of gs) top = Math.max(top, g);
  for (let i = 1; i < gs.length - 1; i++) if (gs[i] >= frac * top && gs[i] >= gs[i - 1] && gs[i] >= gs[i + 1]) return fs[i];
  return 0;
}

/** how strong one frequency is, through a Hann window (about 1 for a steady sine of amplitude 1): a strong
 *  neighbour leaks far less into this than into goertzel( ), so weak partials can be measured */
export function tone(s, sr, f, a = 0, b = 1e9) {
  if (!s) return 0;
  const [i0, i1] = span(s, sr, a, b);
  const n = i1 - i0;
  if (n < 8) return 0;
  const w = 2 * Math.PI * f / sr, cw = Math.cos(w), sw = Math.sin(w), h = 2 * Math.PI / n, ch = Math.cos(h), sh = Math.sin(h);
  let c = 1, d = 0, hc = 1, hs = 0, re = 0, im = 0;      // (c, d) turns at the frequency, (hc, hs) once over the window
  for (let i = i0; i < i1; i++) {
    const x = s[i] * (1 - hc);
    re += x * c; im += x * d;
    const c2 = c * cw - d * sw; d = d * cw + c * sw; c = c2;
    const h2 = hc * ch - hs * sh; hs = hs * ch + hc * sh; hc = h2;
  }
  return 2 * Math.sqrt(re * re + im * im) / n;
}

/** the loudest frequency between lo and hi Hz in a stretch of sound: a scan, then closing in to 0.01 Hz */
export function peakHz(s, sr = SR, lo = 40, hi = 2000, a = 0, b = 0.5) {
  if (!s || !s.length || !(hi > lo)) return 0;
  const [i0, i1] = span(s, sr, a, b);
  const secs = Math.max(0.005, (i1 - i0) / sr), step = Math.min((hi - lo) / 4, 0.5 / secs);
  let best = lo, top = -1;
  for (let f = lo; f <= hi + 1e-9; f += step) { const g = tone(s, sr, f, a, b); if (g > top) { top = g; best = f; } }
  let l = Math.max(lo, best - step), r = Math.min(hi, best + step);
  for (let k = 0; k < 24 && r - l > 0.01; k++) {          // the peak is one smooth hump: close in on it
    const m1 = l + (r - l) / 3, m2 = r - (r - l) / 3;
    if (tone(s, sr, m1, a, b) < tone(s, sr, m2, a, b)) l = m1; else r = m2;
  }
  return (l + r) / 2;
}
