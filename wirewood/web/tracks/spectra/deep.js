// spectra, going deep: the reference maths for the second chapter. No page, no sound card (node tests it in
// tests/spectra.test.mjs). The lessons have the learner write each of these; the checks compare or measure.
//
//   filter(b, a, x)  response(b, a, f)  roots(poly)  resonator(f0, r)  notch(f0, r)  sincLowpass(taps, fc)
//   lowpass(f0, Q)  peaking(f0, Q, gainDb)  biquad({ b, a })   cookbook biquads, and one that remembers between blocks
//   wrap(angle)  trueFreq(x, at, k, N, hop)  pvStretch(x, factor, { lock })  readAt(x, ratio)  pitchShift(x, semis)
//   findPeaks(m, N)  trackPeaks(frames, maxJump)  oscBank(tracks, hop, len, offset)  splitFrame / sinesPlusNoise(x)
//   autocorr(x, p)  levinson(r, p)  lpc(x, p)  formants(a)  cepstrum(m)  cepEnvelope(m, L)  cepPitch(m)  crossSynth(a, b)
//   alias(f, sr)  decimate(x, M)  upsample(x, L)  resample(x, ratio)  analytic(x)  freqShift(x, hz)
//   olaGain(N, hop)  stream(x, block, N, hop, perFrame)  boxSmooth(L, half)  excess(L)  knee(ex)  glide(...)  quell(x, opts)
//   vowels()  harsh()   test sounds (the same every time)
import * as D from './dsp.js';

const SR = D.SR, TAU = 2 * Math.PI;

// ------------------------------------------------------------------ 12. filters from poles and zeros

/** y[n] = b0 x[n] + b1 x[n-1] + ... - a1 y[n-1] - a2 y[n-2] - ...   (a[0] is 1) */
export function filter(b, a, x) {
  const y = new Float64Array(x.length), a0 = a && a.length ? a[0] : 1, na = a ? a.length : 0;
  for (let n = 0; n < x.length; n++) {
    let s = 0;
    for (let k = 0; k < b.length && k <= n; k++) s += b[k] * x[n - k];
    for (let k = 1; k < na && k <= n; k++) s -= a[k] * y[n - k];
    y[n] = s / a0;
  }
  return y;
}

/** what the filter does to a sine at f: { mag (gain), phase (how far it is turned, radians) } */
export function response(b, a, f, sr = SR) {
  const w = TAU * f / sr;
  let nr = 0, ni = 0, dr = 0, di = 0;
  for (let k = 0; k < b.length; k++) { nr += b[k] * Math.cos(k * w); ni -= b[k] * Math.sin(k * w); }
  for (let k = 0; k < a.length; k++) { dr += a[k] * Math.cos(k * w); di -= a[k] * Math.sin(k * w); }
  return { mag: Math.hypot(nr, ni) / Math.hypot(dr, di), phase: wrap(Math.atan2(ni, nr) - Math.atan2(di, dr)) };
}

/** the roots of c[0] z^n + c[1] z^(n-1) + ... + c[n], as [re, im] pairs (Durand-Kerner) */
export function roots(c) {
  let p = Array.from(c);
  while (p.length > 1 && p[0] === 0) p.shift();
  const n = p.length - 1;
  if (n < 1) return [];
  p = p.map(v => v / p[0]);
  const z = [];
  for (let i = 0; i < n; i++) { const ang = TAU * i / n + 0.4, rad = 0.9; z.push([rad * Math.cos(ang), rad * Math.sin(ang)]); }
  for (let it = 0; it < 400; it++) {
    let move = 0;
    for (let i = 0; i < n; i++) {
      let pr = 1, pi = 0;                                       // the polynomial at z[i] (Horner)
      for (let k = 1; k <= n; k++) { const t = pr * z[i][0] - pi * z[i][1] + p[k]; pi = pr * z[i][1] + pi * z[i][0]; pr = t; }
      let qr = 1, qi = 0;                                       // the product of (z[i] - z[j])
      for (let j = 0; j < n; j++) if (j !== i) { const a = z[i][0] - z[j][0], b = z[i][1] - z[j][1], t = qr * a - qi * b; qi = qr * b + qi * a; qr = t; }
      const den = qr * qr + qi * qi || 1e-300, sr = (pr * qr + pi * qi) / den, si = (pi * qr - pr * qi) / den;
      z[i] = [z[i][0] - sr, z[i][1] - si];
      move = Math.max(move, Math.abs(sr) + Math.abs(si));
    }
    if (move < 1e-14) break;
  }
  return z.map(([re, im]) => [re, Math.abs(im) < 1e-10 ? 0 : im]);
}

/** the largest pole radius of a filter's a list: below 1 is stable */
export function poleRadius(a) {
  let m = 0;
  for (const [re, im] of roots(a)) m = Math.max(m, Math.hypot(re, im));
  return m;
}

/** two poles at radius r, angle of f0, scaled so f0 comes through at exactly 1 */
export function resonator(f0, r, sr = SR) {
  const th = TAU * f0 / sr, a = [1, -2 * r * Math.cos(th), r * r];
  return { b: [1 / response([1], a, f0, sr).mag], a };
}

/** zeros on the circle at f0 (silence there), poles just inside at the same angle (everything else comes back) */
export function notch(f0, r = 0.99, sr = SR) {
  const c = Math.cos(TAU * f0 / sr);
  return { b: [1, -2 * c, 1], a: [1, -2 * r * c, r * r] };
}

/** a windowed-sinc low-pass: taps numbers (odd is best), cutoff fc hertz, Blackman window, sums to 1 */
export function sincLowpass(taps, fc, sr = SR) {
  const h = new Float64Array(taps), mid = (taps - 1) / 2, c = 2 * fc / sr;
  let sum = 0;
  for (let n = 0; n < taps; n++) {
    const t = n - mid, s = t === 0 ? 1 : Math.sin(Math.PI * c * t) / (Math.PI * c * t);
    const w = taps > 1 ? 0.42 - 0.5 * Math.cos(TAU * n / (taps - 1)) + 0.08 * Math.cos(2 * TAU * n / (taps - 1)) : 1;
    h[n] = c * s * w; sum += h[n];
  }
  for (let n = 0; n < taps; n++) h[n] /= sum;
  return h;
}

/** an FIR run over x with its delay taken out again (taps odd): the output lines up with the input */
export function firCentred(h, x) {
  const mid = (h.length - 1) >> 1, y = new Float64Array(x.length);
  for (let n = 0; n < x.length; n++) {
    let s = 0;
    const lo = Math.max(0, n + mid - (x.length - 1)), hi = Math.min(h.length - 1, n + mid);
    for (let k = lo; k <= hi; k++) s += h[k] * x[n + mid - k];
    y[n] = s;
  }
  return y;
}

// ------------------------------------------------------------------ biquads by formula
// The formulas are Robert Bristow-Johnson's "Audio EQ Cookbook" (a W3C note since 2021), with a[0] divided out.

const cook = (b, a) => ({ b: b.map(v => v / a[0]), a: a.map(v => v / a[0]) });

/** a second-order low-pass; its gain at f0 is Q */
export function lowpass(f0, Q = Math.SQRT1_2, sr = SR) {
  const w = TAU * f0 / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q);
  return cook([(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]);
}

/** a bell of an equaliser: gainDb at f0, nothing far away */
export function peaking(f0, Q, gainDb, sr = SR) {
  const w = TAU * f0 / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q), A = Math.pow(10, gainDb / 40);
  return cook([1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]);
}

/** a biquad that remembers: a function you hand one block after another (transposed direct form II, two memories) */
export function biquad({ b, a }) {
  let s1 = 0, s2 = 0;
  return x => {
    const y = new Float64Array(x.length);
    for (let n = 0; n < x.length; n++) {
      const v = b[0] * x[n] + s1;
      s1 = b[1] * x[n] - a[1] * v + s2;
      s2 = b[2] * x[n] - a[2] * v;
      y[n] = v;
    }
    return y;
  };
}

// ------------------------------------------------------------------ 13. the phase vocoder

/** an angle brought back into -pi..pi */
export const wrap = a => a - TAU * Math.round(a / TAU);

function grab(x, start, N, w) {
  const f = new Float64Array(N);
  for (let n = 0; n < N; n++) f[n] = (x[start + n] || 0) * w[n];
  return D.fft(f);
}

/** the true frequency (Hz) behind bin k, from how far its angle turned between two frames hop samples apart */
export function trueFreq(x, at, k, N = 2048, hop = 64, sr = SR) {
  const w = D.hann(N), A = grab(x, at, N, w), B = grab(x, at + hop, N, w);
  const turned = Math.atan2(B.im[k], B.re[k]) - Math.atan2(A.im[k], A.re[k]);
  const expected = TAU * k * hop / N;
  return (k + wrap(turned - expected) * N / (TAU * hop)) * sr / N;
}

/** time-stretch by a phase vocoder; lock: identity phase locking around peaks (Laroche & Dolson 1999) */
export function pvStretch(x, factor, opts = {}) {
  const N = opts.N || 2048, hs = opts.hop || N / 4, K = N / 2 + 1, w = D.hann(N), lock = !!opts.lock, doWrap = opts.wrap !== false;
  const len = Math.round(x.length * factor), out = new Float64Array(len + 2 * N);
  const last = new Float64Array(K), synth = new Float64Array(K), mag = new Float64Array(K), ana = new Float64Array(K);
  let prev = 0;
  for (let f = 0; ; f++) {
    const at = Math.round(f * hs / factor);
    if (at + N > x.length) break;
    const X = grab(x, at, N, w), ha = at - prev;
    for (let k = 0; k < K; k++) { mag[k] = Math.hypot(X.re[k], X.im[k]); ana[k] = Math.atan2(X.im[k], X.re[k]); }
    if (f === 0) synth.set(ana);
    else {
      for (let k = 0; k < K; k++) {
        const expected = TAU * k * ha / N, dev = ana[k] - last[k] - expected;
        synth[k] += (expected + (doWrap ? wrap(dev) : dev)) / ha * hs;
      }
      if (lock) {
        const pk = [];
        for (let k = 2; k < K - 2; k++) if (mag[k] > mag[k - 1] && mag[k] > mag[k - 2] && mag[k] >= mag[k + 1] && mag[k] >= mag[k + 2]) pk.push(k);
        for (let i = 0; i < pk.length; i++) {
          const p = pk[i], lo = i ? Math.floor((pk[i - 1] + p) / 2) + 1 : 0, hi = i + 1 < pk.length ? Math.floor((p + pk[i + 1]) / 2) : K - 1;
          for (let k = lo; k <= hi; k++) if (k !== p) synth[k] = synth[p] + ana[k] - ana[p];
        }
      }
    }
    last.set(ana); prev = at;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 0; k < K; k++) {
      re[k] = mag[k] * Math.cos(synth[k]); im[k] = mag[k] * Math.sin(synth[k]);
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    const y = D.ifft(re, im).re;
    for (let n = 0; n < N; n++) out[f * hs + n] += y[n] * w[n] * (8 * hs / (3 * N));
  }
  return out.slice(0, len);
}

/** read x at ratio samples per step, joining the dots (linear interpolation): ratio 2 is an octave up, half as long */
export function readAt(x, ratio) {
  const len = Math.floor((x.length - 1) / ratio), y = new Float64Array(Math.max(0, len));
  for (let n = 0; n < len; n++) { const t = n * ratio, i = Math.floor(t), fr = t - i; y[n] = x[i] + (x[i + 1] - x[i]) * fr; }
  return y;
}

/** pitch-shift by semitones, same length: stretch by the ratio, then read it back faster by the same ratio */
export function pitchShift(x, semis, opts = {}) {
  const ratio = Math.pow(2, semis / 12);
  return readAt(pvStretch(x, ratio, opts), ratio);
}

/** how much of a stretched sound's own spectrogram disagrees with itself: a plain vocoder is "phasier" */
export function peakiness(y, N = 2048, hop = 512) {
  const fr = D.stft(y, N, hop);
  let top = 0, all = 0;
  for (const m of fr) for (let k = 2; k < m.length - 2; k++) {
    all += m[k] * m[k];
    if (m[k] > m[k - 1] && m[k] >= m[k + 1]) top += m[k - 1] * m[k - 1] + m[k] * m[k] + m[k + 1] * m[k + 1];
  }
  return all > 0 ? top / all : 0;
}

// ------------------------------------------------------------------ 14. sines plus noise

/** peaks of a Hann-windowed frame's magnitudes: [{ f (Hz), a (amplitude), k (bin) }], a parabola through three dB values */
export function findPeaks(m, N, floorDb = -40, sr = SR) {
  let top = 0;
  for (let k = 0; k < m.length; k++) if (m[k] > top) top = m[k];
  const out = [], floor = top * Math.pow(10, floorDb / 20);
  for (let k = 1; k < m.length - 1; k++) {
    if (!(m[k] > m[k - 1] && m[k] >= m[k + 1] && m[k] > floor)) continue;
    const a = D.db(m[k - 1]), b = D.db(m[k]), c = D.db(m[k + 1]), den = a - 2 * b + c;
    const p = den ? 0.5 * (a - c) / den : 0;
    out.push({ f: (k + p) * sr / N, a: Math.pow(10, (b - 0.25 * (a - c) * p) / 20) * 4 / N, k });
  }
  return out;
}

/** join peaks into partial tracks, frame to frame: each live track takes the nearest free peak within maxJump (a ratio, 0.03 = 3%) */
export function trackPeaks(frames, maxJump = 0.03, minLen = 3) {
  const live = [], done = [];
  frames.forEach((peaks, t) => {
    const free = peaks.map(() => true);
    live.sort((x, y) => y.a[y.a.length - 1] - x.a[x.a.length - 1]);           // the loudest choose first
    for (let i = live.length - 1; i >= 0; i--) live[i].keep = false;
    for (const tr of live) {
      const f0 = tr.f[tr.f.length - 1];
      let best = -1;
      for (let j = 0; j < peaks.length; j++) {
        if (!free[j] || Math.abs(peaks[j].f / f0 - 1) > maxJump) continue;
        if (best < 0 || Math.abs(peaks[j].f - f0) < Math.abs(peaks[best].f - f0)) best = j;
      }
      if (best >= 0) { free[best] = false; tr.f.push(peaks[best].f); tr.a.push(peaks[best].a); tr.keep = true; }
    }
    for (let i = live.length - 1; i >= 0; i--) if (!live[i].keep) done.push(...live.splice(i, 1));
    peaks.forEach((p, j) => { if (free[j]) live.push({ start: t, f: [p.f], a: [p.a], keep: true }); });
  });
  return [...done, ...live].filter(tr => tr.f.length >= minLen).map(({ start, f, a }) => ({ start, f, a })).sort((x, y) => x.start - y.start || x.f[0] - y.f[0]);
}

/** an oscillator bank: every track a sine whose frequency and level glide from frame to frame; frame t sits at t * hop + offset */
export function oscBank(tracks, hop, len, offset = 0) {
  const y = new Float64Array(len);
  for (const tr of tracks) {
    let ph = 0;
    const L = tr.f.length;
    for (let i = -1; i < L; i++) {                                           // one hop of fade in before, one of fade out after
      const f0 = tr.f[Math.max(0, i)], f1 = tr.f[Math.min(L - 1, i + 1)], a0 = i < 0 ? 0 : tr.a[i], a1 = i + 1 < L ? tr.a[i + 1] : 0;
      const base = (tr.start + i) * hop + offset;
      for (let n = 0; n < hop; n++) {
        const u = n / hop, s = base + n;
        ph += TAU * (f0 + (f1 - f0) * u) / SR;
        if (s >= 0 && s < len) y[s] += (a0 + (a1 - a0) * u) * Math.sin(ph);
      }
    }
  }
  return y;
}

/** which bins belong to peaks: every peak's bin and `reach` either side (a Hann lobe is 4 bins wide) */
export function lobeMask(m, peaks, reach = 2) {
  const used = new Uint8Array(m.length);
  for (const p of peaks) for (let q = p.k - reach; q <= p.k + reach; q++) if (q >= 0 && q < m.length) used[q] = 1;
  return used;
}

/** a sound -> { sines, noise, tracks }: peaks tracked and replayed by the oscillator bank; what is left over replayed as noise */
export function sinesPlusNoise(x, opts = {}) {
  const N = opts.N || 2048, hop = opts.hop || N / 4, w = D.hann(N), floorDb = opts.floor ?? -40, rand = D.rng(opts.seed || 5);
  const frames = [], noise = new Float64Array(x.length + N);
  for (let f = 0; f * hop + N <= x.length; f++) {
    const X = grab(x, f * hop, N, w), m = D.mags(X), pk = findPeaks(m, N, floorDb);
    frames.push(pk);
    const used = lobeMask(m, pk), re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 1; k < N / 2; k++) {
      if (used[k]) continue;
      const ang = TAU * rand();
      re[k] = m[k] * Math.cos(ang); im[k] = m[k] * Math.sin(ang); re[N - k] = re[k]; im[N - k] = -im[k];
    }
    const y = D.ifft(re, im).re;
    for (let n = 0; n < N; n++) noise[f * hop + n] += y[n] * w[n] * NOISE_OLA(N, hop);
  }
  const tracks = trackPeaks(frames, opts.maxJump || 0.03, opts.minLen || 4);
  return { sines: oscBank(tracks, hop, x.length, N / 2), noise: noise.slice(0, x.length), tracks, frames };
}
/** random phases add as energy, not as amplitude: the overlap-add scale that keeps a noise's loudness (4/3 at hop N/4) */
export const NOISE_OLA = (N, hop) => 1 / Math.sqrt(0.375 * 0.375 * N / hop);

// ------------------------------------------------------------------ 15. source and filter

/** r[k] = sum of x[n] * x[n + k], for k = 0..p */
export function autocorr(x, p) {
  const r = new Float64Array(p + 1);
  for (let k = 0; k <= p; k++) { let s = 0; for (let n = 0; n + k < x.length; n++) s += x[n] * x[n + k]; r[k] = s; }
  return r;
}

/** Levinson-Durbin: autocorrelation -> { a: [1, a1..ap] (the predictor), err (what it can't predict), k (reflections) } */
export function levinson(r, p) {
  let a = [1], err = r[0];
  const ks = [];
  for (let i = 1; i <= p; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = err > 0 ? -acc / err : 0, next = a.slice();
    for (let j = 1; j < i; j++) next[j] = a[j] + k * a[i - j];
    next[i] = k;
    a = next; err *= 1 - k * k; ks.push(k);
  }
  return { a, err, k: ks };
}

/** linear prediction of a stretch of sound (Hann window, autocorrelation method): { a, gain } */
export function lpc(x, p) {
  const w = D.hann(x.length), f = new Float64Array(x.length);
  for (let n = 0; n < x.length; n++) f[n] = x[n] * w[n];
  const L = levinson(autocorr(f, p), p);
  return { a: L.a, gain: Math.sqrt(Math.max(0, L.err) / x.length), err: L.err };
}

/** the formants in a predictor: the angles of its poles as hertz, lowest first (only poles that ring: radius over minR) */
export function formants(a, sr = SR, minR = 0.9) {
  return roots(a).filter(([re, im]) => im > 0 && Math.hypot(re, im) > minR).map(([re, im]) => Math.atan2(im, re) * sr / TAU).sort((x, y) => x - y);
}

/** the real cepstrum of a frame's magnitudes (N/2 + 1 of them): N numbers, quefrency in samples */
export function cepstrum(m) {
  const N = (m.length - 1) * 2, lg = new Float64Array(N);
  for (let k = 0; k < m.length; k++) { const v = Math.log(Math.max(1e-9, m[k])); lg[k] = v; if (k > 0 && k < N / 2) lg[N - k] = v; }
  return D.ifft(lg).re;
}

/** the spectral envelope: keep the first L cepstral numbers (and their mirror), go back */
export function cepEnvelope(m, L) {
  const c = cepstrum(m), N = c.length;
  for (let n = L; n <= N - L; n++) c[n] = 0;
  const E = D.fft(c).re, out = new Float64Array(m.length);
  for (let k = 0; k < m.length; k++) out[k] = Math.exp(E[k]);
  return out;
}

/** pitch from the cepstrum: its tallest spike between the periods of fmax and fmin */
export function cepPitch(m, sr = SR, fmin = 60, fmax = 500) {
  const c = cepstrum(m), lo = Math.floor(sr / fmax), hi = Math.min(c.length / 2 - 1, Math.ceil(sr / fmin));
  let best = lo;
  for (let n = lo; n <= hi; n++) if (c[n] > c[best]) best = n;
  return sr / best;
}

/** cross-synthesis: the carrier's fine detail (pitch) wearing the modulator's spectral envelope, frame by frame */
export function crossSynth(mod, car, opts = {}) {
  const N = opts.N || 2048, hop = N / 4, L = opts.L || 60, w = D.hann(N), len = Math.min(mod.length, car.length), out = new Float64Array(len + N);
  for (let s = 0; s + N <= len; s += hop) {
    const A = grab(mod, s, N, w), B = grab(car, s, N, w), ea = cepEnvelope(D.mags(A), L), eb = cepEnvelope(D.mags(B), L);
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      const g = ea[k] / (eb[k] + 1e-9);
      re[k] = B.re[k] * g; im[k] = B.im[k] * g;
      if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    const y = D.ifft(re, im).re;
    for (let n = 0; n < N; n++) out[s + n] += y[n] * w[n] * 2 / 3;
  }
  return out.slice(0, len);
}

// ------------------------------------------------------------------ 16. changing rates

/** where a sine at f lands when the sample rate is sr: folded back under sr / 2 */
export const alias = (f, sr = SR) => Math.abs(f - sr * Math.round(f / sr));

/** every M-th sample, after a low-pass at 0.45 of the new rate (the new rate is sr / M) */
export function decimate(x, M, sr = SR) {
  const h = sincLowpass(32 * M + 1, 0.45 * sr / M, sr), y = firCentred(h, x), out = new Float64Array(Math.ceil(x.length / M));
  for (let n = 0; n < out.length; n++) out[n] = y[n * M];
  return out;
}

/** L times the samples: zeros in between, then the low-pass that fills them in (and L times louder, to make up) */
export function upsample(x, L, sr = SR) {
  const z = new Float64Array(x.length * L);
  for (let n = 0; n < x.length; n++) z[n * L] = x[n] * L;
  return firCentred(sincLowpass(32 * L + 1, 0.45 * sr, sr * L), z);
}

/** the resampler's kernel: a sinc squeezed to cut at fc (a fraction of the input's Nyquist), under a Blackman window Z crossings wide */
export function kernel(t, fc = 1, Z = 16) {
  const u = t * fc / Z;
  if (Math.abs(u) >= 1) return 0;
  const s = t === 0 ? 1 : Math.sin(Math.PI * fc * t) / (Math.PI * fc * t);
  return fc * s * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u));
}

/** band-limited resampling: ratio = input samples per output sample (48000 -> 44100 is 48000 / 44100) */
export function resample(x, ratio, Z = 16) {
  const fc = Math.min(1, 1 / ratio), half = Z / fc, out = new Float64Array(Math.floor(x.length / ratio));
  for (let n = 0; n < out.length; n++) {
    const t = n * ratio;
    let s = 0;
    for (let i = Math.max(0, Math.ceil(t - half)); i <= Math.min(x.length - 1, Math.floor(t + half)); i++) s += x[i] * kernel(t - i, fc, Z);
    out[n] = s;
  }
  return out;
}

/** the analytic signal { re, im }: x with its negative frequencies removed (im is the Hilbert transform of x) */
export function analytic(x) {
  const N = D.nextPow2(x.length), p = new Float64Array(N);
  p.set(x);
  const X = D.fft(p);
  for (let k = 1; k < N / 2; k++) { X.re[k] *= 2; X.im[k] *= 2; }
  for (let k = N / 2 + 1; k < N; k++) { X.re[k] = 0; X.im[k] = 0; }
  const z = D.ifft(X.re, X.im);
  return { re: z.re.slice(0, x.length), im: z.im.slice(0, x.length) };
}

/** every frequency moved by hz (not multiplied): single-sideband modulation */
export function freqShift(x, hz, sr = SR) {
  const z = analytic(x), y = new Float64Array(x.length);
  for (let n = 0; n < x.length; n++) { const ph = TAU * hz * n / sr; y[n] = z.re[n] * Math.cos(ph) - z.im[n] * Math.sin(ph); }
  return y;
}

// ------------------------------------------------------------------ 17. a quell of your own

/** Hann twice (analysis and synthesis) overlapped at hop: { gain (the average sum), ripple (max - min over the average) } */
export function olaGain(N, hop) {
  const w = D.hann(N), sum = new Float64Array(hop);
  for (let n = 0; n < N; n++) sum[n % hop] += w[n] * w[n];
  let lo = Infinity, hi = -Infinity, mean = 0;
  for (const v of sum) { lo = Math.min(lo, v); hi = Math.max(hi, v); mean += v / hop; }
  return { gain: mean, ripple: (hi - lo) / mean };
}

/** a real-time STFT: x arrives in blocks; every hop samples the last N are windowed, transformed, handed to
    perFrame(X) (change X.re / X.im in place), brought back, windowed and overlap-added. Latency: N samples. */
export function stream(x, block, N, hop, perFrame) {
  const ring = new Float64Array(N), acc = new Float64Array(2 * N), y = new Float64Array(x.length), w = D.hann(N), norm = 1 / olaGain(N, hop).gain;
  let pos = 0, accPos = 0, since = 0;
  const frame = () => {
    const fr = new Float64Array(N);
    for (let n = 0; n < N; n++) fr[n] = ring[(pos + n) % N] * w[n];
    const X = D.fft(fr);
    if (perFrame) perFrame(X);
    const out = D.ifft(X.re, X.im).re;
    for (let n = 0; n < N; n++) acc[(accPos + n) % acc.length] += out[n] * w[n] * norm;
  };
  for (let start = 0; start < x.length; start += block) {
    const end = Math.min(x.length, start + block);
    for (let i = start; i < end; i++) {
      ring[pos] = x[i]; pos = (pos + 1) % N;
      y[i] = acc[accPos]; acc[accPos] = 0; accPos = (accPos + 1) % acc.length;
      if (++since >= hop) { since = 0; frame(); }
    }
  }
  return y;
}

/** a moving average whose half-width (in bins) can differ per bin: half is a list, or a function of k */
export function boxSmooth(L, half) {
  const n = L.length, pre = new Float64Array(n + 1), out = new Float64Array(n);
  for (let k = 0; k < n; k++) pre[k + 1] = pre[k] + L[k];
  for (let k = 0; k < n; k++) {
    const h = typeof half === 'function' ? half(k) : half[k], a = Math.max(0, k - h), b = Math.min(n, k + h + 1);
    out[k] = (pre[b] - pre[a]) / (b - a);
  }
  return out;
}

/** the box for the envelope: `oct` octaves wide at every bin, plus 2 bins */
export const envHalf = (oct = 0.5) => k => Math.round(k * (Math.pow(2, oct / 2) - 1) + 2);

/** levels (dB per bin) -> how far each bin stands above the smoothed spectrum (two passes of the box) */
export function excess(L, oct = 0.5) {
  const h = envHalf(oct), env = boxSmooth(boxSmooth(L, h), h), out = new Float64Array(L.length);
  for (let k = 0; k < L.length; k++) out[k] = L[k] - env[k];
  return out;
}

/** Quell's soft knee: nothing under -0.5 dB of excess, a curve up to 5.5, a straight line above; times depth */
export function knee(ex, depth = 1) {
  const x = ex - 2.5;
  return (x > 3 ? x : x < -3 ? 0 : (x + 3) * (x + 3) / 12) * depth;
}

/** one step of a glide with its own speed up (attack) and down (release), all in seconds */
export function glide(r, target, hopSec, attack, release) {
  return r + (target - r) * (1 - Math.exp(-hopSec / (target > r ? attack : release)));
}

/** a resonance suppressor after Quell's soft mode: { wet, delta (what was removed), dry (delayed to match), reduction (dB per bin, the last frame's), latency } */
export function quell(x, opts = {}) {
  const N = opts.N || 2048, hop = opts.hop || N / 4, depth = opts.depth ?? 0.55, attack = opts.attack ?? 0.01, release = opts.release ?? 0.1;
  const maxCut = opts.maxCut ?? 40, oct = opts.oct ?? 0.5, K = N / 2 + 1, red = new Float64Array(K), hopSec = hop / SR;
  const detail = k => Math.round(k * 0.012 + 1);
  const wet = stream(x, opts.block || 256, N, hop, X => {
    const L = new Float64Array(K);
    for (let k = 0; k < K; k++) L[k] = D.db(Math.hypot(X.re[k], X.im[k]) * 4 / N, 1e-9);
    const ex = excess(L, oct);
    let want = new Float64Array(K);
    for (let k = 0; k < K; k++) want[k] = L[k] < -110 ? 0 : knee(ex[k], depth);
    want = boxSmooth(boxSmooth(want, detail), detail);
    for (let k = 0; k < K; k++) {
      red[k] = glide(red[k], want[k], hopSec, attack, release);
      const g = Math.pow(10, -Math.min(maxCut, red[k]) / 20);
      X.re[k] *= g; X.im[k] *= g;
      if (k > 0 && k < N / 2) { X.re[N - k] *= g; X.im[N - k] *= g; }
    }
  });
  const dry = new Float64Array(x.length), delta = new Float64Array(x.length);
  for (let n = N; n < x.length; n++) dry[n] = x[n - N];
  for (let n = 0; n < x.length; n++) delta[n] = dry[n] - wet[n];
  return { wet, delta, dry, reduction: red, latency: N };
}

/** the loudness of one band of a sound (rms of its bins, Hann frames of 4096): for checks */
export function bandLevel(x, lo, hi, from = 0, to = x.length) {
  const N = 4096, w = D.hann(N);
  let e = 0, c = 0;
  for (let s = Math.max(0, Math.floor(from)); s + N <= Math.min(x.length, to); s += N / 2) {
    const f = new Float64Array(N);
    for (let n = 0; n < N; n++) f[n] = x[s + n] * w[n];
    const m = D.mags(D.fft(f));
    for (let k = Math.round(lo * N / SR); k <= Math.round(hi * N / SR); k++) e += m[k] * m[k];
    c++;
  }
  return c ? Math.sqrt(e / c) : 0;
}

// ------------------------------------------------------------------ test sounds

/** Peterson & Barney's (1952) average formants for men, in hertz: three vowels */
export const VOWELS = { a: [730, 1090, 2440], i: [270, 2290, 3010], u: [300, 870, 2240] };
export const VOWEL_SEC = 0.5, VOWEL_F0 = 110;

/** a buzz (one click every period of f0) through three resonators: one vowel */
export function vowelSound(name, seconds = VOWEL_SEC, f0 = VOWEL_F0, sr = SR) {
  let x = new Float64Array(Math.round(seconds * sr));
  for (let t = 0; t < x.length; t += sr / f0) x[Math.round(t)] = 1;
  const bw = [80, 90, 120];
  VOWELS[name].forEach((f, j) => { const q = resonator(f, Math.exp(-Math.PI * bw[j] / sr), sr); x = filter(q.b, q.a, x); });
  const p = D.peakAbs(x) || 1, fade = Math.round(0.02 * sr);
  for (let n = 0; n < x.length; n++) x[n] *= 0.6 / p * Math.min(1, n / fade, (x.length - 1 - n) / fade);
  return x;
}

/** "a", "i", "u", half a second each, sung on 110 Hz */
export function vowels(sr = SR) {
  const parts = ['a', 'i', 'u'].map(v => vowelSound(v, VOWEL_SEC, VOWEL_F0, sr)), x = new Float32Array(parts.length * parts[0].length);
  parts.forEach((p, j) => x.set(p, j * p.length));
  return x;
}

/** a hiss with a ringing in it: soft noise, and a resonance at 3100 Hz that swells in after half a second */
export const HARSH_HZ = 3100;
export function harsh(seconds = 1.5, sr = SR) {
  const n = Math.round(seconds * sr), r = D.rng(11), white = new Float64Array(n);
  for (let i = 0; i < n; i++) white[i] = r() * 2 - 1;
  const soft = filter([0.25], [1, -0.75], white), q = resonator(HARSH_HZ, 0.995, sr), ring = filter(q.b, q.a, white), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.25 * soft[i] + 3 * ring[i] * Math.min(1, Math.max(0, (i / sr - 0.5) * 4));
  return x;
}
