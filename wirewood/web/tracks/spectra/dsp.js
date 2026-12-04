// spectra's pure helpers: the frequency domain as plain numbers. No page, no sound card, so node
// can test every one of them (tests/spectra.test.mjs). These are the bench's own "reference"
// versions: the lessons have you write each of them yourself, and the checks compare yours with these.
//
//   sine(freq, n, amp, phase)       n samples of a sine
//   strength(x, freq)               how much of one frequency is in x (0..1 for a sine of that amplitude)
//   dft(x)                          the discrete Fourier transform, the slow way: { re, im }
//   fft(re, im) / ifft(re, im)      the same, fast (radix-2, N a power of two), and back
//   mags(X)                         the first N/2 + 1 magnitudes of a spectrum
//   hann(N), blackman(N)            windows (periodic)
//   stft(x, N, hop)                 short-time Fourier transform: a list of magnitude frames
//   hzToMel, melToHz, melEdges, melBands   Neurosonde's mel ruler
//   additive(amps, f0, seconds)     harmonics -> sound; paint(grid, f0, secPerCol): a picture -> sound
//   listen(x, f0, rows, secPerCol)  a sound -> a picture (harmonic strengths per column), Partials-style
//   convolve, fastConvolve, partConvolve   convolution: direct, one big FFT, uniformly partitioned (overlap-save)
//   freeze(x, at, seconds)          a phase-vocoder freeze (the disting EX Spectral Freeze idea)
//   diff(x, tmax), yin(x, sr)       YIN pitch tracking
//   dtmf(keys), centroid(m, N, sr), chirp(f0, f1, seconds), rng(seed)
export const SR = 48000;
const TAU = 2 * Math.PI;

/** a little random number maker that always gives the same numbers for the same seed (xorshift) */
export function rng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function sine(freq, n, amp = 1, phase = 0, sr = SR) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = amp * Math.sin(TAU * freq * i / sr + phase);
  return x;
}

export function chirp(f0, f1, seconds, sr = SR, amp = 0.5) {
  const n = Math.round(seconds * sr), x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) { const f = f0 + (f1 - f0) * i / n; ph += TAU * f / sr; x[i] = amp * Math.sin(ph); }
  return x;
}

/** amplitude of one frequency in x (rectangular: exact when x holds whole cycles) */
export function strength(x, freq, sr = SR) {
  let re = 0, im = 0;
  const N = x.length;
  for (let n = 0; n < N; n++) { const a = TAU * freq * n / sr; re += x[n] * Math.cos(a); im -= x[n] * Math.sin(a); }
  return N ? 2 * Math.hypot(re, im) / N : 0;
}

/** amplitude of one frequency in a stretch of x, through a Hann window (robust, for checks) */
export function level(x, freq, sr = SR, from = 0, to = x.length) {
  from = Math.max(0, Math.floor(from)); to = Math.min(x.length, Math.floor(to));
  const N = to - from;
  if (N < 2) return 0;
  let re = 0, im = 0, ws = 0;
  for (let n = 0; n < N; n++) {
    const w = 0.5 - 0.5 * Math.cos(TAU * n / N), a = TAU * freq * n / sr, v = x[from + n] * w;
    re += v * Math.cos(a); im -= v * Math.sin(a); ws += w;
  }
  return 2 * Math.hypot(re, im) / ws;
}

export function dft(x) {
  const N = x.length, re = new Float64Array(N), im = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    let r = 0, i = 0;
    for (let n = 0; n < N; n++) { const a = TAU * k * n / N; r += x[n] * Math.cos(a); i -= x[n] * Math.sin(a); }
    re[k] = r; im[k] = i;
  }
  return { re, im };
}

export const isPow2 = n => n >= 1 && (n & (n - 1)) === 0;
export const nextPow2 = n => { let p = 1; while (p < n) p *= 2; return p; };

/** iterative radix-2 FFT. Doesn't change its inputs; im may be left out (all zeros). */
export function fft(re, im) {
  const N = re.length;
  if (!isPow2(N)) throw new Error(`fft wants a length that is a power of two (64, 128, 256...), not ${N}`);
  const xr = Float64Array.from(re), xi = im ? Float64Array.from(im) : new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {                     // bit-reversed order
    let b = N >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) { let t = xr[i]; xr[i] = xr[j]; xr[j] = t; t = xi[i]; xi[i] = xi[j]; xi[j] = t; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1, a = -TAU / len;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k);
      for (let i = k; i < N; i += len) {
        const j = i + half, tr = xr[j] * c - xi[j] * s, ti = xr[j] * s + xi[j] * c;
        xr[j] = xr[i] - tr; xi[j] = xi[i] - ti; xr[i] += tr; xi[i] += ti;
      }
    }
  }
  return { re: xr, im: xi };
}

export function ifft(re, im) {
  const N = re.length, ni = new Float64Array(N);
  for (let i = 0; i < N; i++) ni[i] = im ? -im[i] : 0;
  const X = fft(re, ni);
  for (let i = 0; i < N; i++) { X.re[i] /= N; X.im[i] = -X.im[i] / N; }
  return X;
}

/** |X[k]| for k = 0..N/2 (the mirror half of a real signal's spectrum is left off) */
export function mags(X) {
  const N = X.re.length, m = new Float64Array((N >> 1) + 1);
  for (let k = 0; k < m.length; k++) m[k] = Math.hypot(X.re[k], X.im[k]);
  return m;
}

export const db = (x, floor = 1e-10) => 20 * Math.log10(Math.max(floor, Math.abs(x)));

export function hann(N) { const w = new Float64Array(N); for (let n = 0; n < N; n++) w[n] = 0.5 - 0.5 * Math.cos(TAU * n / N); return w; }
export function blackman(N) {
  const w = new Float64Array(N);
  for (let n = 0; n < N; n++) w[n] = 0.42 - 0.5 * Math.cos(TAU * n / N) + 0.08 * Math.cos(2 * TAU * n / N);
  return w;
}
export function rect(N) { return new Float64Array(N).fill(1); }

export const frameCount = (len, N, hop) => (len >= N ? Math.floor((len - N) / hop) + 1 : 0);

export function stft(x, N = 1024, hop = N / 4) {
  const w = hann(N), out = [], F = frameCount(x.length, N, hop);
  for (let f = 0; f < F; f++) {
    const fr = new Float64Array(N);
    for (let n = 0; n < N; n++) fr[n] = x[f * hop + n] * w[n];
    out.push(mags(fft(fr)));
  }
  return out;
}

/** the loudest bin of a magnitude list (skipping DC unless from = 0) */
export function peakBin(m, from = 1) {
  let best = from;
  for (let k = from; k < m.length; k++) if (m[k] > m[best]) best = k;
  return best;
}
/** the `count` loudest local peaks, loudest first: [bin, ...] */
export function peaks(m, count = 3, from = 1) {
  const p = [];
  for (let k = Math.max(1, from); k < m.length - 1; k++) if (m[k] > m[k - 1] && m[k] >= m[k + 1]) p.push(k);
  return p.sort((a, b) => m[b] - m[a]).slice(0, count);
}

// ------------------------------------------------------------------ mel (Neurosonde's Analysis.h)

export const hzToMel = f => 2595 * Math.log10(1 + f / 700);
export const melToHz = m => 700 * (Math.pow(10, m / 2595) - 1);
export function melEdges(lo, hi, bands) {
  const a = hzToMel(lo), b = hzToMel(hi), c = [];
  for (let i = 0; i < bands + 2; i++) c.push(melToHz(a + (b - a) * i / (bands + 1)));
  return c;
}
/** magnitudes (N/2 + 1 of them) -> one level in dB per triangular mel band */
export function melBands(m, N, sr, edges) {
  const bands = edges.length - 2, out = new Float64Array(bands);
  for (let b = 0; b < bands; b++) {
    const c0 = edges[b], c1 = edges[b + 1], c2 = edges[b + 2];
    let e = 0;
    for (let k = 0; k < m.length; k++) {
      const f = k * sr / N;
      let w = 0;
      if (f > c0 && f <= c1) w = (f - c0) / (c1 - c0);
      else if (f > c1 && f < c2) w = (c2 - f) / (c2 - c1);
      e += w * m[k] * m[k];
    }
    out[b] = 10 * Math.log10(e + 1e-10);
  }
  return out;
}

export function centroid(m, N, sr = SR) {
  let a = 0, b = 0;
  for (let k = 0; k < m.length; k++) { a += k * sr / N * m[k]; b += m[k]; }
  return b > 0 ? a / b : 0;
}

// ------------------------------------------------------------------ additive (Partials)

export function additive(amps, f0, seconds, sr = SR) {
  const n = Math.round(seconds * sr), x = new Float32Array(n);
  for (let k = 0; k < amps.length; k++) {
    const f = f0 * (k + 1);
    if (!amps[k] || f >= sr / 2) continue;
    for (let i = 0; i < n; i++) x[i] += amps[k] * Math.sin(TAU * f * i / sr);
  }
  return x;
}

/** text art -> a grid of levels; the top line is the highest partial, so grid[0] is the lowest row */
export function art(lines) {
  return lines.slice().reverse().map(l => [...l].map(ch => (ch === '#' ? 1 : ch === '+' ? 0.5 : ch === '-' ? 0.25 : 0)));
}

/** a picture -> sound: grid[row][col], row r is partial r + 1 (f0 * (r + 1)), each column lasts secPerCol */
export function paint(grid, f0, secPerCol, sr = SR) {
  const cols = grid.length ? grid[0].length : 0, per = Math.round(secPerCol * sr), x = new Float32Array(cols * per);
  const phase = grid.map(() => 0);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < grid.length; r++) {
      const f = f0 * (r + 1), a = grid[r][c] * 0.2;
      for (let i = 0; i < per; i++) { phase[r] += TAU * f / sr; if (a) x[c * per + i] += a * Math.sin(phase[r]); }
    }
  }
  return x;
}

/** a sound -> a picture: the strength of each harmonic of f0, column by column */
export function listen(x, f0, rows, secPerCol, sr = SR) {
  const per = Math.round(secPerCol * sr), cols = Math.floor(x.length / per), grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) row.push(strength(x.subarray ? x.subarray(c * per, (c + 1) * per) : x.slice(c * per, (c + 1) * per), f0 * (r + 1), sr));
    grid.push(row);
  }
  return grid;
}

// ------------------------------------------------------------------ convolution

export function convolve(x, h) {
  if (!x.length || !h.length) return new Float64Array(0);
  const y = new Float64Array(x.length + h.length - 1);
  for (let n = 0; n < x.length; n++) for (let k = 0; k < h.length; k++) y[n + k] += x[n] * h[k];
  return y;
}

export function fastConvolve(x, h) {
  const L = x.length + h.length - 1, N = nextPow2(L);
  const a = new Float64Array(N), b = new Float64Array(N);
  a.set(x); b.set(h);
  const X = fft(a), H = fft(b), yr = new Float64Array(N), yi = new Float64Array(N);
  for (let k = 0; k < N; k++) { yr[k] = X.re[k] * H.re[k] - X.im[k] * H.im[k]; yi[k] = X.re[k] * H.im[k] + X.im[k] * H.re[k]; }
  return ifft(yr, yi).re.slice(0, L);
}

/** uniformly partitioned overlap-save, blocks of B (Neurosonde's NeuralConv uses B = 256) */
export function partConvolve(x, h, B = 256) {
  const L = x.length + h.length - 1, N = 2 * B, P = Math.ceil(h.length / B);
  const H = [];
  for (let p = 0; p < P; p++) { const s = new Float64Array(N); for (let i = 0; i < B && p * B + i < h.length; i++) s[i] = h[p * B + i]; H.push(fft(s)); }
  const fdl = [], y = new Float64Array(L), win = new Float64Array(N);
  for (let j = 0; j * B < L; j++) {
    win.copyWithin(0, B);                                         // slide: the last block becomes the first half
    for (let i = 0; i < B; i++) win[B + i] = j * B + i < x.length ? x[j * B + i] : 0;
    fdl.unshift(fft(win)); if (fdl.length > P) fdl.pop();         // the frequency-domain delay line
    const yr = new Float64Array(N), yi = new Float64Array(N);
    for (let p = 0; p < fdl.length; p++) {
      const X = fdl[p], Hp = H[p];
      for (let k = 0; k < N; k++) { yr[k] += X.re[k] * Hp.re[k] - X.im[k] * Hp.im[k]; yi[k] += X.re[k] * Hp.im[k] + X.im[k] * Hp.re[k]; }
    }
    const out = ifft(yr, yi).re;
    for (let i = 0; i < B && j * B + i < L; i++) y[j * B + i] = out[B + i];   // the last half is the clean one
  }
  return y;
}

// ------------------------------------------------------------------ freeze (disting EX Spectral Freeze)

export function freeze(x, at, seconds, N = 2048, hop = 512, sr = SR) {
  const w = hann(N), grab = s => { const f = new Float64Array(N); for (let n = 0; n < N; n++) f[n] = (x[s + n] || 0) * w[n]; return fft(f); };
  at = Math.max(hop, Math.min(x.length - N, Math.round(at)));
  const A = grab(at - hop), Bf = grab(at), K = N / 2 + 1;
  const mag = new Float64Array(K), step = new Float64Array(K), phase = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    mag[k] = Math.hypot(Bf.re[k], Bf.im[k]);
    phase[k] = Math.atan2(Bf.im[k], Bf.re[k]);
    step[k] = phase[k] - Math.atan2(A.im[k], A.re[k]);
  }
  const len = Math.round(seconds * sr), out = new Float64Array(len + N), F = Math.ceil(len / hop);
  const norm = 2 / 3;                                              // Hann twice over at hop N/4 adds up to 1.5
  for (let f = 0; f < F; f++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 0; k < K; k++) {
      phase[k] += step[k];
      re[k] = mag[k] * Math.cos(phase[k]); im[k] = mag[k] * Math.sin(phase[k]);
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    const y = ifft(re, im).re;
    for (let n = 0; n < N; n++) out[f * hop + n] += y[n] * w[n] * norm;
  }
  return out.slice(0, len);
}

// ------------------------------------------------------------------ pitch: YIN (de Cheveigné & Kawahara 2002)

export function diff(x, tmax) {
  const W = x.length - tmax, d = new Float64Array(tmax + 1);
  for (let t = 1; t <= tmax; t++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[i] - x[i + t]; s += v * v; } d[t] = s; }
  return d;
}

export function yin(x, sr = SR, fmin = 60, fmax = 1000, threshold = 0.15) {
  const tmin = Math.max(2, Math.floor(sr / fmax)), tmax = Math.min(Math.floor(x.length / 2), Math.ceil(sr / fmin));
  const d = diff(x, tmax), cm = new Float64Array(tmax + 1).fill(1);
  let run = 0;
  for (let t = 1; t <= tmax; t++) { run += d[t]; cm[t] = run > 0 ? d[t] * t / run : 1; }
  let best = -1;
  for (let t = tmin; t < tmax; t++) if (cm[t] < threshold) { while (t + 1 < tmax && cm[t + 1] < cm[t]) t++; best = t; break; }
  if (best < 0) { best = tmin; for (let t = tmin; t < tmax; t++) if (cm[t] < cm[best]) best = t; }
  let shift = 0;
  if (best > 1 && best < tmax) {
    const a0 = cm[best - 1], a1 = cm[best], a2 = cm[best + 1], den = a0 - 2 * a1 + a2;
    if (Math.abs(den) > 1e-12) shift = Math.max(-0.5, Math.min(0.5, 0.5 * (a0 - a2) / den));
  }
  return { f0: sr / (best + shift), clarity: Math.max(0, Math.min(1, 1 - cm[best])) };
}

// ------------------------------------------------------------------ test sounds (the same every time)

export const DTMF_ROWS = [697, 770, 852, 941], DTMF_COLS = [1209, 1336, 1477, 1633], DTMF_KEYS = '123A456B789C*0#D';
export const DTMF_TONE = 0.1, DTMF_GAP = 0.05;
export function dtmf(keys, sr = SR) {
  const per = Math.round((DTMF_TONE + DTMF_GAP) * sr), on = Math.round(DTMF_TONE * sr), x = new Float32Array(keys.length * per);
  [...keys].forEach((ch, j) => {
    const i = DTMF_KEYS.indexOf(ch); if (i < 0) return;
    const fr = DTMF_ROWS[i >> 2], fc = DTMF_COLS[i & 3];
    for (let n = 0; n < on; n++) x[j * per + n] = 0.35 * Math.sin(TAU * fr * n / sr) + 0.35 * Math.sin(TAU * fc * n / sr);
  });
  return x;
}

/** a plucked blip: the dry sound for convolution */
export function blip(sr = SR) {
  const n = Math.round(0.12 * sr), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.8 * Math.sin(TAU * 330 * i / sr) * Math.exp(-i / (0.015 * sr)) * Math.min(1, i / 24);
  return x;
}

/** a sung-ish vowel at f0 with a little vibrato (harmonics shaped by two bumps, like formants) */
export function vowel(f0 = 196, seconds = 1.5, sr = SR) {
  const n = Math.round(seconds * sr), x = new Float32Array(n), H = Math.floor(8000 / f0);
  let ph = 0;
  const amp = [];
  for (let k = 1; k <= H; k++) { const f = f0 * k; amp.push((Math.exp(-(((f - 700) / 250) ** 2)) + 0.6 * Math.exp(-(((f - 1200) / 300) ** 2)) + 0.15 / k)); }
  const sum = amp.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) {
    const t = i / sr, vib = 1 + 0.006 * Math.sin(TAU * 5 * t) * Math.min(1, t * 2);
    ph += TAU * f0 * vib / sr;
    let v = 0;
    for (let k = 0; k < H; k++) v += amp[k] * Math.sin((k + 1) * ph);
    x[i] = 0.6 * v / sum * Math.min(1, t * 20, (seconds - t) * 10);
  }
  return x;
}

/** a little tune of sawtooth-ish notes (for pitch tracking): its notes are TUNE_NOTES, NOTE_SEC each */
export const TUNE_NOTES = [57, 60, 64, 62, 67], NOTE_SEC = 0.32;
export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export function tuneSound(sr = SR) {
  const per = Math.round(NOTE_SEC * sr), x = new Float32Array(per * TUNE_NOTES.length);
  TUNE_NOTES.forEach((m, j) => {
    const f = mtof(m);
    for (let i = 0; i < per; i++) {
      const env = Math.min(1, i / 200) * Math.min(1, (per - i) / 400) * 0.5;
      let v = 0;
      for (let k = 1; k <= 6; k++) v += Math.sin(TAU * f * k * i / sr) / k;
      x[j * per + i] = env * v * 0.6;
    }
  });
  return x;
}

/** the mystery chord: D minor as three plain sines (D3, F3, A3), one second */
export const MYSTERY = [50, 53, 57];
export function mysterySound(sr = SR) {
  const x = new Float32Array(sr), amps = [0.3, 0.22, 0.26];
  MYSTERY.forEach((m, j) => { const f = mtof(m); for (let i = 0; i < sr; i++) x[i] += amps[j] * Math.sin(TAU * f * i / sr + j); });
  return x;
}

// ------------------------------------------------------------------ comparing (for checks)

/** the biggest difference between two lists of numbers (Infinity if their lengths differ) */
export function maxDiff(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let d = 0;
  for (let i = 0; i < a.length; i++) { const v = Math.abs(+a[i] - +b[i]); if (!(v <= d)) d = v; }
  return d;
}
export function peakAbs(a) { let p = 0; for (let i = 0; i < a.length; i++) p = Math.max(p, Math.abs(a[i])); return p; }
export function rms(a, from = 0, to = a.length) {
  from = Math.max(0, Math.floor(from)); to = Math.min(a.length, Math.floor(to));
  let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i];
  return to > from ? Math.sqrt(s / (to - from)) : 0;
}
export const isList = a => !!a && (Array.isArray(a) || ArrayBuffer.isView(a)) && typeof a.length === 'number';
