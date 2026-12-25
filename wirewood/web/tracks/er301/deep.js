// er301, the deep chapter: listening without ears, a little more exactly (no DOM: node tests import this).
//
//   tone(samples, sr, hz, from, to)        how strong one frequency is (the amplitude of that sine), Hann-windowed
//   power(samples, from, to)               the mean power of a stretch, through the same window
//   aliasDb(samples, sr, f0, from, to)     everything that is NOT a harmonic of f0, in dB below the harmonics
//   sinadDb(samples, sr, hz, from, to)     one sine against everything else (signal over noise and distortion), in dB
//   thdDb(samples, sr, f0, from, to)       harmonics 2..9 of f0, in dB below the fundamental
//   peakHz(samples, sr, lo, hi, from, to)  the strongest frequency between lo and hi
//   repeatError(samples, period, from, to) the biggest difference between the sound and itself one period later
//   steadiness(samples, sr, from, to)      the quietest 10 ms over the loudest 10 ms (1: perfectly even)
//   underDb(samples, sr, f0, from)         what lies below a note (30 Hz to 0.85 x f0), in dB below its fundamental
//   bandPower(samples, sr, lo, hi, from)   the mean power between two frequencies
//   spectrum(samples, sr, from, size)      magnitudes in dB for drawing: { db: Float32Array(size / 2), hzPerBin }
//   softClipPluck(seconds, drive)          what a soft clip makes of the rig's plucked note (for comparing)

const TAU = 2 * Math.PI;
const span = (s, from, to) => [Math.max(0, Math.floor(from || 0)), Math.min(s.length, Math.floor(to === undefined ? s.length : to))];

/** the amplitude of the sine at `hz` in samples[from..to), through a Hann window (so near-by tones don't leak in) */
export function tone(samples, sr, hz, from, to) {
  const [a, b] = span(samples, from, to), n = b - a;
  if (n < 8) return 0;
  let re = 0, im = 0, wsum = 0;
  const w = TAU / (n - 1), k = TAU * hz / sr;
  for (let i = 0; i < n; i++) {
    const h = 0.5 - 0.5 * Math.cos(w * i), x = samples[a + i] * h;
    re += x * Math.cos(k * i); im -= x * Math.sin(k * i); wsum += h;
  }
  return 2 * Math.hypot(re, im) / wsum;
}

/** mean power through the same Hann window (a sine of amplitude A gives A*A/2); the mean is taken out first */
export function power(samples, from, to) {
  const [a, b] = span(samples, from, to), n = b - a;
  if (n < 8) return 0;
  let mean = 0;
  for (let i = a; i < b; i++) mean += samples[i];
  mean /= n;
  let p = 0, w2 = 0;
  const w = TAU / (n - 1);
  for (let i = 0; i < n; i++) { const h = 0.5 - 0.5 * Math.cos(w * i), x = (samples[a + i] - mean) * h; p += x * x; w2 += h * h; }
  return p / w2;
}

const dB = ratio => 10 * Math.log10(Math.max(ratio, 1e-12));

/**
 * Aliasing: the power that is not at a multiple of f0, against the power that is, in dB (more negative is cleaner).
 * A perfect band-limited wave gives about -70 (the 16-bit file and the window stop it there).
 */
export function aliasDb(samples, sr, f0, from, to) {
  const total = power(samples, from, to);
  let harm = 0;
  for (let k = 1; k * f0 < sr / 2 - 20; k++) { const a = tone(samples, sr, k * f0, from, to); harm += a * a / 2; }
  if (harm <= 0) return 0;
  return dB(Math.max(total - harm, 0) / harm);
}

/** one sine against everything else, in dB (higher is cleaner) */
export function sinadDb(samples, sr, hz, from, to) {
  const total = power(samples, from, to), a = tone(samples, sr, hz, from, to), p = a * a / 2;
  if (p <= 0) return -120;
  return dB(p / Math.max(total - p, p * 1e-12));
}

/** harmonics 2..9 against the fundamental, in dB (more negative is purer) */
export function thdDb(samples, sr, f0, from, to) {
  const a1 = tone(samples, sr, f0, from, to);
  if (a1 <= 0) return 0;
  let h = 0;
  for (let k = 2; k <= 9 && k * f0 < sr / 2; k++) { const a = tone(samples, sr, k * f0, from, to); h += a * a; }
  return dB(h / (a1 * a1));
}

/** the strongest frequency between lo and hi (a coarse scan, then two finer ones) */
export function peakHz(samples, sr, lo, hi, from, to) {
  let best = lo, step = (hi - lo) / 64;
  for (let pass = 0; pass < 3; pass++) {
    let top = -1, at = best;
    const a = pass ? Math.max(lo, best - 2 * step * 4) : lo, b = pass ? Math.min(hi, best + 2 * step * 4) : hi;
    if (pass) step /= 8;
    for (let f = a; f <= b + 1e-9; f += step) { const v = tone(samples, sr, f, from, to); if (v > top) { top = v; at = f; } }
    best = at;
  }
  return best;
}

/** the biggest difference between the sound and itself `period` samples later (0 for a wave that repeats exactly) */
export function repeatError(samples, period, from, to) {
  const [a, b] = span(samples, from, to);
  let worst = 0;
  for (let i = a; i + period < b; i++) worst = Math.max(worst, Math.abs(samples[i] - samples[i + period]));
  return worst;
}

/** how even the level is: the quietest 10 ms block's rms over the loudest's */
export function steadiness(samples, sr, from, to) {
  const [a, b] = span(samples, from, to), n = Math.floor(sr / 100);
  let lo = Infinity, hi = 0;
  for (let at = a; at + n <= b; at += n) {
    let e = 0;
    for (let i = 0; i < n; i++) e += samples[at + i] * samples[at + i];
    const r = Math.sqrt(e / n);
    lo = Math.min(lo, r); hi = Math.max(hi, r);
  }
  return hi > 0 ? lo / hi : 0;
}

/** in-place radix-2 FFT (re and im: Float64Array of a power-of-two length) */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -TAU / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

/** a spectrum for drawing: dB (0 = a full-scale sine) per bin, from 0 Hz to half the sample rate */
export function spectrum(samples, sr, from = 0, size = 8192) {
  const re = new Float64Array(size), im = new Float64Array(size);
  const a = Math.max(0, Math.min(Math.floor(from), Math.max(0, samples.length - size)));
  let wsum = 0;
  for (let i = 0; i < size; i++) { const h = 0.5 - 0.5 * Math.cos(TAU * i / (size - 1)); re[i] = (samples[a + i] || 0) * h; wsum += h; }
  fft(re, im);
  const db = new Float32Array(size / 2);
  for (let i = 0; i < size / 2; i++) db[i] = 20 * Math.log10(Math.max(2 * Math.hypot(re[i], im[i]) / wsum, 1e-7));
  return { db, hzPerBin: sr / size };
}

/** the mean power between two frequencies (a sine of amplitude A inside the band gives A*A/2) */
export function bandPower(samples, sr, lo, hi, from = 0, size = 32768) {
  const re = new Float64Array(size), im = new Float64Array(size);
  const a = Math.max(0, Math.min(Math.floor(from), Math.max(0, samples.length - size)));
  let w2 = 0;
  for (let i = 0; i < size; i++) { const h = 0.5 - 0.5 * Math.cos(TAU * i / (size - 1)); re[i] = (samples[a + i] || 0) * h; w2 += h * h; }
  fft(re, im);
  let p = 0;
  for (let k = Math.max(1, Math.ceil(lo * size / sr)); k <= Math.min(size / 2 - 1, Math.floor(hi * size / sr)); k++) p += re[k] * re[k] + im[k] * im[k];
  return 2 * p / (size * w2);
}

/**
 * The birdies under a note: everything between 30 Hz and 0.85 x f0 (where a clean wave has nothing at all),
 * in dB below the note's fundamental. This is the aliasing you hear: tones below the one you played.
 */
export function underDb(samples, sr, f0, from = 0) {
  const a = tone(samples, sr, f0, from, from + 32768);
  if (a <= 0) return 0;
  return dB(bandPower(samples, sr, 30, 0.85 * f0, from) / (a * a / 2));
}

/** the rig's plucked note through x / (1 + |x|) with a drive, at half volume: what a soft clip should give */
export function softClipPluck(seconds = 2, drive = 4, sr = 48000) {
  const n = Math.floor(seconds * sr / 128) * 128, out = new Float32Array(n);
  for (let t = 0; t < n; t++) {
    const x = drive * 0.5 * Math.exp(-(t % 24000) / 6000) * Math.sin(TAU * 220 * t / sr);
    out[t] = 0.5 * x / (1 + Math.abs(x));
  }
  return out;
}

/** the biggest difference between two sounds, sample by sample (over the shorter one) */
export function worstDifference(a, b, from = 0) {
  let worst = 0;
  for (let i = from, n = Math.min(a.length, b.length); i < n; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  return worst;
}
