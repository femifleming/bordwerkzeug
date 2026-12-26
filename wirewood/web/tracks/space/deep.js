// space, going deep: the reference maths of the last chapter. No page, no sound card, only numbers;
// the checks compare your functions with these (tests/space-deep.test.mjs).
import { SR, rad, wrapPi, toyHrir, schroeder } from './spatial.js';

// ---------------------------------------------------------------- VBAP
/** the unit vector pointing at azimuth az, elevation el: [x ahead, y left, z up] */
export const unit = (az, el = 0) => [Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** the two gains that make direction az out of speakers at a1 and a2 (not yet normalised) */
export function pairGains(az, a1, a2) { const d = Math.sin(a2 - a1); return [Math.sin(a2 - az) / d, Math.sin(az - a1) / d]; }
/** scale a list of gains so their squares add up to 1 (constant power) */
export function normed(g) { let p = 0; for (const v of g) p += v * v; const k = p > 0 ? 1 / Math.sqrt(p) : 0; return Array.from(g, v => v * k); }
/** ITU-R BS.775's five: centre, left, right, left surround, right surround */
export const FIVE = [0, 30, -30, 110, -110].map(rad);
/** 2-D VBAP on any ring: one gain per speaker (in the order given), at most two of them not 0 */
export function vbap2(az, spk) {
  const N = spk.length, order = spk.map((a, i) => i).sort((i, j) => wrapPi(spk[i]) - wrapPi(spk[j]));
  const out = new Array(N).fill(0);
  let best = null;
  for (let k = 0; k < N; k++) {
    const i = order[k], j = order[(k + 1) % N];
    if (Math.sin(spk[j] - spk[i]) <= 1e-9) continue;           // a gap of half a turn or more: no phantom image lives there
    const g = pairGains(az, spk[i], spk[j]), low = Math.min(g[0], g[1]);
    if (low >= -1e-9 && (!best || low > best.low)) best = { i, j, g, low };
  }
  if (!best) return out;
  const g = normed(best.g.map(v => Math.max(0, v)));
  out[best.i] = g[0]; out[best.j] = g[1];
  return out;
}
/** 3-D VBAP for one triplet of speaker directions (unit vectors): three gains, constant power. A negative gain: the source is outside this triangle */
export function vbap3(p, l1, l2, l3) {
  const det = dot(l1, cross(l2, l3));
  return normed([dot(p, cross(l2, l3)) / det, dot(p, cross(l3, l1)) / det, dot(p, cross(l1, l2)) / det]);
}
/** try every triplet (lists of three indexes) and keep the one with no negative gain: one gain per speaker */
export function vbap3d(p, dirs, triplets) {
  const out = new Array(dirs.length).fill(0);
  let best = null;
  for (const t of triplets) {
    const g = vbap3(p, dirs[t[0]], dirs[t[1]], dirs[t[2]]), low = Math.min(...g);
    if (low >= -1e-9 && (!best || low > best.low)) best = { t, g, low };
  }
  if (best) best.t.forEach((i, k) => { out[i] = Math.max(0, best.g[k]); });
  return out;
}
/** spread (Pulkki's MDAP): pan n directions across `width` and add the gains, then constant power again */
export function vbapSpread(az, width, spk, n = 5) {
  const out = new Array(spk.length).fill(0);
  for (let k = 0; k < n; k++) { const g = vbap2(az + (n > 1 ? (k / (n - 1) - 0.5) : 0) * width, spk); g.forEach((v, i) => { out[i] += v; }); }
  return normed(out);
}

// ---------------------------------------------------------------- third-order ambisonics (ACN, SN3D)
export const acn = (n, m) => n * (n + 1) + m;
const R3 = Math.sqrt(3) / 2, R58 = Math.sqrt(5 / 8), R15 = Math.sqrt(15) / 2, R38 = Math.sqrt(3 / 8);
/** the 16 real spherical harmonics up to order 3 for a direction, ACN order, SN3D */
export function encode3(az, el = 0) {
  const s = Math.sin(el), c = Math.cos(el);
  return [
    1,
    Math.sin(az) * c, s, Math.cos(az) * c,
    R3 * Math.sin(2 * az) * c * c, R3 * Math.sin(az) * Math.sin(2 * el), (3 * s * s - 1) / 2, R3 * Math.cos(az) * Math.sin(2 * el), R3 * Math.cos(2 * az) * c * c,
    R58 * Math.sin(3 * az) * c * c * c, R15 * Math.sin(2 * az) * s * c * c, R38 * Math.sin(az) * c * (5 * s * s - 1), s * (5 * s * s - 3) / 2,
    R38 * Math.cos(az) * c * (5 * s * s - 1), R15 * Math.cos(2 * az) * s * c * c, R58 * Math.cos(3 * az) * c * c * c,
  ];
}
/** turn a whole field (any order) about the vertical: each sin/cos pair of petal m turns by m × yaw */
export function yaw3(b, yaw) {
  const out = Array.from(b), N = Math.round(Math.sqrt(b.length)) - 1;
  for (let n = 1; n <= N; n++) for (let m = 1; m <= n; m++) {
    const c = b[acn(n, m)], s = b[acn(n, -m)], co = Math.cos(m * yaw), si = Math.sin(m * yaw);
    out[acn(n, m)] = c * co - s * si; out[acn(n, -m)] = c * si + s * co;
  }
  return out;
}
/** Legendre polynomial P_n(x) */
export function legendre(n, x) { let a = 1, b = x; if (n === 0) return 1; for (let k = 2; k <= n; k++) { const c = ((2 * k - 1) * x * b - (k - 1) * a) / k; a = b; b = c; } return b; }
/** how loud a source is heard by an order-N "microphone" pointed gamma away from it (1 when pointed straight at it) */
export function beam(N, gamma) { let s = 0; for (let n = 0; n <= N; n++) s += (2 * n + 1) * legendre(n, Math.cos(gamma)); return s / ((N + 1) ** 2); }
/** the full width (degrees) of that beam where it has fallen 3 dB */
export function beamWidth(N, step = 0.05) { for (let d = 0; d <= 180; d += step) if (beam(N, rad(d)) < Math.SQRT1_2) return 2 * d; return 360; }

// ---------------------------------------------------------------- decoding
/** Gerzon's energy vector for speaker gains g at azimuths spk: { x, y, len, az, E } */
export function energyVector(g, spk) {
  let x = 0, y = 0, E = 0;
  for (let i = 0; i < g.length; i++) { const p = g[i] * g[i]; x += p * Math.cos(spk[i]); y += p * Math.sin(spk[i]); E += p; }
  if (E > 0) { x /= E; y /= E; }
  return { x, y, len: Math.hypot(x, y), az: Math.atan2(y, x), E };
}
/** max-rE weights for a flat ring, orders 0..M: cos(m π / (2M + 2)) */
export const maxRE = M => Array.from({ length: M + 1 }, (_, m) => Math.cos(m * Math.PI / (2 * M + 2)));
/** max-rE weights on the sphere (Zotter & Frank): P_n(cos(137.9° / (N + 1.51))) */
export const maxRE3 = N => Array.from({ length: N + 1 }, (_, n) => legendre(n, Math.cos(rad(137.9) / (N + 1.51))));
export function decodeMaxRE(az, M, spk) {
  const w = maxRE(M), N = spk.length;
  return spk.map(p => { let s = w[0]; for (let m = 1; m <= M; m++) s += 2 * w[m] * Math.cos(m * (az - p)); return s / N; });
}
/** AllRAD (Zotter & Frank 2012): decode max-rE to a regular ring of nv virtual speakers, then VBAP each of them onto the real ones */
export function allrad(az, M, spk, nv = 12) {
  const out = new Array(spk.length).fill(0);
  const virt = Array.from({ length: nv }, (_, k) => wrapPi(2 * Math.PI * k / nv)), gv = decodeMaxRE(az, M, virt);
  virt.forEach((p, k) => { vbap2(p, spk).forEach((v, i) => { out[i] += gv[k] * v; }); });
  return out;
}
/** how uneven a decoder's loudness is round the circle: loudest direction against quietest, in dB */
export function evenness(decoder, steps = 72) {
  let lo = Infinity, hi = 0;
  for (let k = 0; k < steps; k++) { const g = decoder(2 * Math.PI * k / steps); let e = 0; for (const v of g) e += v * v; lo = Math.min(lo, e); hi = Math.max(hi, e); }
  return 10 * Math.log10(hi / Math.max(lo, 1e-30));
}
/** a binaural decoder's two impulse responses for a source at az: every virtual speaker's HRIR pair times its gain, added */
export function binauralIR(az, M, spk, hrir = toyHrir) {
  const g = decodeMaxRE(az, M, spk), L = new Float32Array(64), R = new Float32Array(64);
  spk.forEach((p, k) => { const [l, r] = hrir(p); for (let i = 0; i < 64; i++) { L[i] += g[k] * l[i]; R[i] += g[k] * r[i]; } });
  return [L, R];
}
/** motion to sound: one tracker period, plus the audio buffers on the way out (seconds) */
export const latency = (trackerHz, block, buffers, sr = SR) => 1 / trackerHz + buffers * block / sr;

// ---------------------------------------------------------------- sweeps
/** in-place radix-2 FFT of re, im (Float64Arrays whose length is a power of two); inverse = true undoes it */
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** convolution by FFT: the same numbers as convolve(x, h), thousands of times sooner */
export function fastConvolve(a, b) {
  const len = a.length + b.length - 1;
  if (!(a.length && b.length)) return new Float32Array(0);
  let n = 1; while (n < len) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  for (let i = 0; i < a.length; i++) ar[i] = +a[i] || 0;
  for (let i = 0; i < b.length; i++) br[i] = +b[i] || 0;
  fft(ar, ai); fft(br, bi);
  for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; }
  fft(ar, ai, true);
  return Float32Array.from(ar.subarray(0, len));
}
/** Farina's exponential sine sweep from f1 to f2 Hz in T seconds */
export function sweep(f1, f2, T, sr = SR) {
  const n = Math.round(T * sr), L = T / Math.log(f2 / f1), K = 2 * Math.PI * f1 * L, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin(K * (Math.exp(i / sr / L) - 1));
  return x;
}
/** its inverse filter: the sweep backwards, fading by 6 dB an octave, scaled so sweep * inverse peaks at 1 */
export function inverseSweep(x, f1, f2, sr = SR) {
  const n = x.length, L = (n / sr) / Math.log(f2 / f1), inv = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) { inv[i] = x[n - 1 - i] * Math.exp(-(i / sr) / L); peak += inv[i] * x[n - 1 - i]; }
  for (let i = 0; i < n; i++) inv[i] /= peak;
  return inv;
}
/** undo a sweep: convolve the recording with the inverse filter. The linear response starts at index inv.length - 1 */
export const deconvolve = (rec, inv) => fastConvolve(rec, inv);
/** a small loudspeaker driven hard: it adds a little of the signal squared and cubed (2nd and 3rd harmonics) */
export function speaker(x) { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i]; y[i] = v + 0.2 * v * v + 0.1 * v * v * v; } return y; }
/** play x through that speaker in a room with impulse response h: what the microphone records */
export const measureRoom = (x, h) => fastConvolve(speaker(x), h);
/** how many seconds before the linear response the Nth harmonic's own response lands */
export const harmonicLead = (N, T, f1, f2) => T * Math.log(N) / Math.log(f2 / f1);
/** ready for a convolution reverb: start 1 ms before the direct sound (the first sample at least half as big as the peak), end where the energy still to come is `floor` dB down, fade the last 10 ms, total energy 1 */
export function trimIR(d, floor = -50, sr = SR) {
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
  let on = 0; while (on < d.length && Math.abs(d[on]) < 0.5 * peak) on++;
  const h = Float32Array.from(d).slice(Math.max(0, on - 48)), curve = schroeder(h);
  let end = h.length; for (let i = 0; i < curve.length; i++) if (curve[i] <= floor) { end = i; break; }
  const out = h.slice(0, end), fade = Math.min(out.length, Math.round(0.01 * sr));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  let e = 0; for (const v of out) e += v * v;
  const k = e > 0 ? 1 / Math.sqrt(e) : 0;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}
/** x made d samples late, with n samples of room after it */
export function late(x, d, n = 0) { const o = new Float32Array(x.length + d + n); o.set(x, d); return o; }
/** where a list is loudest */
export function peakAt(d) { let k = 0, p = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > p) { p = v; k = i; } } return k; }


// ---------------------------------------------------------------- blocks and partitions
/** FFT convolution at size n (a power of two): anything past n - 1 wraps round to the start */
export function circular(x, h, n) {
  const X = spectrum(x, n), H = spectrum(h, n), sum = accumulate(null, X, H);
  return signal(sum);
}
/** x (cut or zero padded to n) as { re, im } */
export function spectrum(x, n) {
  if (!(n >= 2 && n <= 1 << 20 && (n & (n - 1)) === 0)) throw new Error('the size must be a power of two, like 256; I got ' + n);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i % n] += +x[i] || 0;
  fft(re, im);
  return { re, im };
}
/** sum + X times H, complex, bin by bin. A null sum starts a new one */
export function accumulate(sum, X, H) {
  const n = X.re.length, o = sum || { re: new Float64Array(n), im: new Float64Array(n) };
  for (let i = 0; i < n; i++) { o.re[i] += X.re[i] * H.re[i] - X.im[i] * H.im[i]; o.im[i] += X.re[i] * H.im[i] + X.im[i] * H.re[i]; }
  return o;
}
/** back to samples */
export function signal(s) { const re = s.re.slice(), im = s.im.slice(); fft(re, im, true); return Float32Array.from(re); }
