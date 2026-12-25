// cmos: the bench instruments. Pure arithmetic, no web page: node tests import it too.
//
//   spectrum(wave, sr)   the frequencies in a signal, strongest first: [{ f, a, db }]
//   toneLevel(wave, sr, f)  how much of exactly f there is (the Goertzel sum: one bin of a Fourier transform)
//   period(list)         after how many entries a list of numbers repeats (null if it doesn't)
//   riseTime(track, dt)  how long a voltage takes to get from 10% to 90% of a jump
//
// Levels are amplitudes of a sine. 0 dB is the fundamental of one full-swing square wave on its own
// (4/π × half the supply), so a lone oscillator into OUT reads 0 dB and everything else is compared with that.

/** amplitude of a full-swing square's fundamental when the wave runs from -1 to +1 */
export const SQUARE1 = 4 / Math.PI;
export const db = a => (a > 0 ? 20 * Math.log10(a / SQUARE1) : -Infinity);

/** in-place radix-2 FFT (re, im: Float64Array of a power-of-two length) */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/**
 * The strongest frequencies in a wave: [{ f, a, db }], loudest first.
 * Uses the last 32768 samples (0.68 s at 48 kHz) under a Hann window, so two tones 3 Hz apart are still two peaks.
 */
export function spectrum(wave, sr, { top = 8, floor = -50, minHz = 15 } = {}) {
  let n = 32768;
  while (n > wave.length && n > 256) n >>= 1;
  if (wave.length < n) return [];
  const re = new Float64Array(n), im = new Float64Array(n), off = wave.length - n;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += wave[off + i];
  mean /= n;
  for (let i = 0; i < n; i++) re[i] = (wave[off + i] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  fft(re, im);
  const mag = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]) * 4 / n;          // ×2 for one side, ×2 for the Hann window
  const out = [], lo = Math.max(2, Math.ceil(minHz * n / sr));
  for (let i = lo; i < n / 2 - 1; i++) {
    if (!(mag[i] > mag[i - 1] && mag[i] >= mag[i + 1])) continue;
    const d = db(mag[i]);
    if (d < floor) continue;
    // a parabola through the three bins finds the peak between them
    const l = Math.log(mag[i - 1] + 1e-12), c = Math.log(mag[i]), r = Math.log(mag[i + 1] + 1e-12);
    const p = 0.5 * (l - r) / (l - 2 * c + r || 1);
    const a = Math.exp(c - 0.25 * (l - r) * p);
    out.push({ f: (i + p) * sr / n, a, db: db(a) });
  }
  out.sort((x, y) => y.a - x.a);
  return out.slice(0, top);
}

/** the amplitude of the sine at exactly f inside a wave (Goertzel), over as many whole cycles as fit */
export function toneLevel(wave, sr, f) {
  if (!(f > 0) || !wave.length) return 0;
  const cycles = Math.floor(wave.length * f / sr);
  const n = cycles > 0 ? Math.round(cycles * sr / f) : wave.length, off = wave.length - n;
  const w = 2 * Math.PI * f / sr, k = 2 * Math.cos(w);
  let s1 = 0, s2 = 0, mean = 0;
  for (let i = 0; i < n; i++) mean += wave[off + i];
  mean /= n;
  for (let i = 0; i < n; i++) { const s0 = wave[off + i] - mean + k * s1 - s2; s2 = s1; s1 = s0; }
  const re = s1 - s2 * Math.cos(w), im = s2 * Math.sin(w);
  return 2 * Math.hypot(re, im) / n;
}

/** the loudest peak within `tol` Hz of f (or null) */
export const peakNear = (peaks, f, tol = 3) => (peaks || []).filter(p => Math.abs(p.f - f) <= tol).sort((a, b) => b.a - a.a)[0] || null;

/**
 * After how many entries does this list repeat? The first `skip` entries are the run-in.
 * Needs to see the pattern at least twice; returns null when it doesn't repeat inside the list.
 */
export function period(list, skip = 0) {
  const n = list.length - skip;
  for (let p = 1; p * 2 <= n; p++) {
    let same = true;
    for (let i = skip; i + p < list.length; i++) if (list[i] !== list[i + p]) { same = false; break; }
    if (same) return p;
  }
  return null;
}

/**
 * How long a sampled voltage takes to climb from its lower resting level to its upper one (10% to 90% of the way),
 * the slowest climb it makes, in seconds. `track` is one reading every `dt` seconds. 0 when it never jumps.
 * The resting levels are where it spends its time (the tenth and ninetieth of every hundred readings, sorted),
 * so a brief overshoot on the way doesn't count as a level.
 */
export function riseTime(track, dt, min = 0.03) {
  if (track.length < 8) return 0;
  const sorted = Float64Array.from(track).sort();
  const lo = sorted[Math.floor(sorted.length * 0.1)], hi = sorted[Math.floor(sorted.length * 0.9)];
  if (!(hi - lo >= min)) return 0;
  const a = lo + 0.1 * (hi - lo), b = lo + 0.9 * (hi - lo);
  let worst = 0, start = -1;
  for (let k = 1; k < track.length; k++) {
    const p = track[k - 1], x = track[k];
    if (p <= a && x > a) start = k - 1 + (a - p) / (x - p);
    if (start >= 0 && p < b && x >= b) { worst = Math.max(worst, (k - 1 + (b - p) / (x - p) - start) * dt); start = -1; }
  }
  return worst;
}

/** a small seeded random number generator (mulberry32): the same board always misbehaves the same way */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
