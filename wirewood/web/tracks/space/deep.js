// space, going deep: the reference maths of the second chapter. No page, no sound card, only
// numbers; the checks compare your functions with these and node tests them (tests/space-deep.test.mjs).
//
//   unit, pairGains, normed, vbap2, vbap3, vbapSpread, FIVE          amplitude panning for speakers anywhere (Pulkki)
//   acn, encode3, orderEnergy, yaw3, tilt1, beam, beamWidth, legendre   third-order ambisonics (ACN, SN3D)
//   energyVector, maxRE, decodeMaxRE, solve, modeMatch, allrad, binauralIR, latency   decoding, and judging a decoder
//   allpass, comb, schroederVerb, ned, mixingTime, householder, fdn8, absorb, bandRT, fdnMod, repeats, plate   reverbs, and judging a reverb
//   fft, fastConvolve, sweep, inverseSweep, deconvolve, speaker, measureRoom, harmonicLead, trimIR, stereoRoom, trueStereo
//   corr, widen, monoLoss, velvet, catmull, lissajous, bounce, dopplerRead, pitchOf   width and motion
import { SR, C, rad, deg, clamp, wrapPi, rng, toyHrir, jot, rt60, schroeder, onepole, echoes, echoIR } from './spatial.js';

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
/** the octahedron: six speakers (ahead, left, behind, right, above, below) and its eight faces */
export const OCTA = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const OCTA_FACES = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [0, 1, 5], [1, 2, 5], [2, 3, 5], [3, 0, 5]];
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
/** the squares of one order's channels, added: 1 for any single direction in SN3D */
export function orderEnergy(b, n) { let e = 0; for (let m = -n; m <= n; m++) e += b[acn(n, m)] ** 2; return e; }
/** turn a whole field (any order) about the vertical: each sin/cos pair of petal m turns by m × yaw */
export function yaw3(b, yaw) {
  const out = Array.from(b), N = Math.round(Math.sqrt(b.length)) - 1;
  for (let n = 1; n <= N; n++) for (let m = 1; m <= n; m++) {
    const c = b[acn(n, m)], s = b[acn(n, -m)], co = Math.cos(m * yaw), si = Math.sin(m * yaw);
    out[acn(n, m)] = c * co - s * si; out[acn(n, -m)] = c * si + s * co;
  }
  return out;
}
/** first order only: lift what is ahead up by a (a turn about the ear-to-ear axis). b: [W, Y, Z, X] */
export function tilt1(b, a) { const [w, y, z, x] = b; return [w, y, x * Math.sin(a) + z * Math.cos(a), x * Math.cos(a) - z * Math.sin(a)]; }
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
/** solve A c = b (Gauss with pivoting); A is a list of rows */
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
/** what a flat first-order field looks like from azimuth az: [W, Y, X] */
export const enc1 = az => [1, Math.sin(az), Math.cos(az)];
/** mode matching (the pseudo-inverse): the smallest speaker gains that, encoded again, give back b = [W, Y, X] exactly */
export function modeMatch(b, spk) {
  const Y = spk.map(enc1), A = [0, 1, 2].map(i => [0, 1, 2].map(j => Y.reduce((s, y) => s + y[i] * y[j], 0)));
  const c = solve(A, b);
  return Y.map(y => y[0] * c[0] + y[1] * c[1] + y[2] * c[2]);
}
/** the sampling decoder: every speaker just samples the pattern at its own angle (first order, flat) */
export function sampling(b, spk) { return spk.map(p => (b[0] + 2 * (b[1] * Math.sin(p) + b[2] * Math.cos(p))) / spk.length); }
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

// ---------------------------------------------------------------- reverbs
/** Schroeder's allpass: y[n] = -g x[n] + x[n - d] + g y[n - d] */
export function allpass(x, d, g) {
  const y = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) y[n] = -g * x[n] + (n >= d ? x[n - d] + g * y[n - d] : 0);
  return y;
}
/** a feedback comb: y[n] = x[n - d] + g y[n - d] */
export function comb(x, d, g) {
  const y = new Float32Array(x.length);
  for (let n = d; n < x.length; n++) y[n] = x[n - d] + g * y[n - d];
  return y;
}
export const COMBS = [1433, 1601, 1867, 2053], APS = [[241, 0.7], [83, 0.7]];
/** Schroeder's 1962 reverberator's impulse response: four combs side by side, then two allpasses in a row */
export function schroederVerb(rt, seconds = 2) {
  const x = new Float32Array(Math.round(seconds * SR)); x[0] = 1;
  let y = new Float32Array(x.length);
  for (const d of COMBS) { const c = comb(x, d, jot(d, rt)); for (let i = 0; i < y.length; i++) y[i] += c[i] / 4; }
  for (const [d, g] of APS) y = allpass(y, d, g);
  return y;
}
/** Abel & Huang's normalised echo density: the share of the win samples from `at` that stand out past one standard deviation, against what bell-curve noise would give (0.3173). 1 = as dense as noise */
export function ned(h, at, win = 1024) {
  const a = Math.max(0, Math.round(at)), b = Math.min(h.length, a + win);
  let e = 0; for (let i = a; i < b; i++) e += h[i] * h[i];
  const sd = Math.sqrt(e / Math.max(1, b - a));
  if (!(sd > 0)) return 0;
  let k = 0; for (let i = a; i < b; i++) if (Math.abs(h[i]) > sd) k++;
  return k / (b - a) / 0.3173;
}
/** when (seconds) the echo density first reaches `level`, looking every 5 ms; Infinity if it never does */
export function mixingTime(h, level = 0.9, win = 1024) {
  for (let at = 0; at + win <= h.length; at += 240) if (ned(h, at, win) >= level) return at / SR;
  return Infinity;
}
export const LENS8 = [1031, 1327, 1523, 1871, 2053, 2311, 2543, 2777];
/** Householder's mix: every line gets its own output less 2/N of the sum of them all */
export function householder(o) { let s = 0; for (const v of o) s += v; s *= 2 / o.length; return o.map(v => v - s); }
/** a one-pole absorber for one delay line: gain gL at 0 Hz, gH at the top. y = b x + p y */
export function absorb(gL, gH) { const p = (gL - gH) / (gL + gH); return { p, b: gL * (1 - p) }; }
/** an 8-line FDN's impulse response. mix: 'householder' or 'none' (then it is eight combs side by side). rtHigh: the decay at the very top (per-band decay) */
export function fdn8(rt, seconds = 2, { mix = 'householder', lens = LENS8, rtHigh = 0 } = {}) {
  const N = lens.length, bufs = lens.map(l => new Float32Array(l)), at = new Array(N).fill(0), lp = new Array(N).fill(0);
  const f = lens.map(l => (rtHigh ? absorb(jot(l, rt), jot(l, rtHigh)) : { p: 0, b: jot(l, rt) }));
  const out = new Float32Array(Math.round(seconds * SR));
  let o = new Array(N);
  for (let n = 0; n < out.length; n++) {
    for (let i = 0; i < N; i++) o[i] = bufs[i][at[i]];
    const m = mix === 'none' ? o : householder(o), input = n === 0 ? 1 : 0;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      lp[i] = f[i].b * m[i] + f[i].p * lp[i];
      bufs[i][at[i]] = lp[i] + input;
      at[i] = (at[i] + 1) % lens[i];
      sum += o[i];
    }
    out[n] = sum / N;
  }
  return out;
}
/** two one-poles in a row: what is under fc, and what is over it */
export const lowpass2 = (x, fc) => onepole(onepole(x, fc), fc);
export function highpass2(x, fc) {
  const l1 = onepole(x, fc), h1 = Float32Array.from(x, (v, i) => v - l1[i]), l2 = onepole(h1, fc);
  return h1.map((v, i) => v - l2[i]);
}
/** RT60 of the part of h under (kind 'low') or over (kind 'high') fc */
export const bandRT = (h, kind, fc) => rt60(kind === 'low' ? lowpass2(h, fc) : highpass2(h, fc));
export const RATES = [0.5, 0.7, 1.1, 1.3];
/** the 4-line Hadamard FDN of the first chapter with every line's read place swinging 0..2 × depth samples (linear interpolation) */
export function fdnMod(rt, seconds, depth = 0, lens = [1031, 1327, 1523, 1871]) {
  const bufs = lens.map(l => new Float64Array(l)), at = [0, 0, 0, 0], g = lens.map(l => jot(l, rt));
  const out = new Float32Array(Math.round(seconds * SR)), o = [0, 0, 0, 0];
  for (let n = 0; n < out.length; n++) {
    for (let k = 0; k < 4; k++) {
      const p = at[k] + depth * (1 + Math.sin(2 * Math.PI * RATES[k] * n / SR)), i = Math.floor(p), f = p - i;
      const a = bufs[k][i % lens[k]], b = bufs[k][(i + 1) % lens[k]];
      o[k] = a + (b - a) * f;
    }
    const m = [(o[0] + o[1] + o[2] + o[3]) / 2, (o[0] - o[1] + o[2] - o[3]) / 2, (o[0] + o[1] - o[2] - o[3]) / 2, (o[0] - o[1] - o[2] + o[3]) / 2];
    for (let k = 0; k < 4; k++) { bufs[k][at[k]] = m[k] * g[k] + (n === 0 ? 1 : 0); at[k] = (at[k] + 1) % lens[k]; }
    out[n] = (o[0] + o[1] + o[2] + o[3]) / 4;
  }
  return out;
}
/** how alike a tail is to itself about one trip round the shortest line later: the largest normalised correlation of h[1 s .. 1.2 s] with itself 950..1050 samples on (1: a perfect repeat, a ring) */
export function repeats(h) {
  let best = 0;
  for (let lag = 950; lag <= 1050; lag++) {
    let a = 0, b = 0, c = 0;
    for (let i = SR; i < 1.2 * SR; i++) { a += h[i] * h[i + lag]; b += h[i] * h[i]; c += h[i + lag] * h[i + lag]; }
    best = Math.max(best, Math.abs(a) / Math.sqrt(b * c || 1e-30));
  }
  return best;
}
/** Dattorro's plate lengths (1997), written for 29761 Hz, here scaled to 48 kHz: four input diffusers, then the two halves of the tank */
export const PLATE = { in: [[229, 0.75], [173, 0.75], [611, 0.625], [447, 0.625]], a: [1084, 7182, 2903, 6000], b: [1465, 6801, 4284, 5101] };
export const PLATE_LOOP = [...PLATE.a, ...PLATE.b].reduce((x, y) => x + y, 0);
/** a Dattorro-style plate's impulse response, as the lesson writes it: input diffusers, then two halves that feed each other (a figure of eight); `decay` is met four times a trip */
export function plate(decay, seconds = 3) {
  const delay = len => { const buf = new Float64Array(len); let at = 0; return { read: () => buf[at], write: v => { buf[at] = v; at = (at + 1) % len; }, tap: back => buf[(at + len - back) % len] }; };
  const diffuser = (len, g) => { const d = delay(len); return x => { const back = d.read(), v = x + g * back; d.write(v); return back - g * v; }; };
  const input = PLATE.in.map(([l, g]) => diffuser(l, g));
  const half = ([a1, d1, a2, d2]) => ({ ap1: diffuser(a1, 0.7), d1: delay(d1), ap2: diffuser(a2, 0.5), d2: delay(d2), lp: 0, out: 0 });
  const A = half(PLATE.a), B = half(PLATE.b);
  const run = (H, x) => { let y = H.ap1(x), t = H.d1.read(); H.d1.write(y); H.lp += 0.7 * (t - H.lp); y = H.ap2(H.lp * decay); t = H.d2.read(); H.d2.write(y); return t * decay; };
  const out = new Float32Array(Math.round(seconds * SR));
  for (let n = 0; n < out.length; n++) {
    let x = n === 0 ? 1 : 0;
    for (const ap of input) x = ap(x);
    const a = run(A, x + B.out), b = run(B, x + A.out);
    A.out = a; B.out = b;
    out[n] = 0.6 * (A.d1.tap(430) + A.d1.tap(4800) - B.d2.tap(3100) + B.d1.tap(3200) - A.d2.tap(1700));
  }
  return out;
}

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
/** the energy of d[from..to) */
export function energy(d, from, to) { let e = 0; for (let i = Math.max(0, Math.round(from)); i < Math.min(d.length, Math.round(to)); i++) e += d[i] * d[i]; return e; }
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
/** four impulse responses of one room: two loudspeakers (L, R) and two microphones a metre apart, set up left of the middle. LR = from the Left speaker to the Right microphone */
export function stereoRoom(seconds = 0.25) {
  const room = { x: 8, y: 6, z: 3 }, spk = { L: { x: 5.5, y: 4.2, z: 1.2 }, R: { x: 5.5, y: 1.8, z: 1.2 } }, mic = { L: { x: 3, y: 4.5, z: 1.6 }, R: { x: 3, y: 3.5, z: 1.6 } };
  const out = {};
  for (const s of 'LR') for (const m of 'LR') out[s + m] = echoIR(echoes(spk[s], mic[m], room, 0.7, 3), seconds);
  return out;
}
/** true stereo: each input reaches both outputs through its own impulse response */
export function trueStereo(inL, inR, h) {
  const add = (a, b) => { const o = new Float32Array(Math.max(a.length, b.length)); for (let i = 0; i < a.length; i++) o[i] += a[i]; for (let i = 0; i < b.length; i++) o[i] += b[i]; return o; };
  return [add(fastConvolve(inL, h.LL), fastConvolve(inR, h.RL)), add(fastConvolve(inL, h.LR), fastConvolve(inR, h.RR))];
}
/** x made d samples late, with n samples of room after it */
export function late(x, d, n = 0) { const o = new Float32Array(x.length + d + n); o.set(x, d); return o; }
/** where a list is loudest */
export function peakAt(d) { let k = 0, p = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > p) { p = v; k = i; } } return k; }

// ---------------------------------------------------------------- width
/** the correlation of two channels: +1 the same, 0 unrelated, -1 the same but upside down */
export function corr(L, R) {
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < Math.min(L.length, R.length); i++) { a += L[i] * R[i]; b += L[i] * L[i]; c += R[i] * R[i]; }
  return b > 0 && c > 0 ? a / Math.sqrt(b * c) : 0;
}
/** mid/side width: 0 mono, 1 as it was, 2 twice the side */
export function widen(L, R, w) {
  const n = Math.min(L.length, R.length), l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) / 2, s = (L[i] - R[i]) / 2; l[i] = m + w * s; r[i] = m - w * s; }
  return [l, r];
}
/** what folding to mono costs, in dB: the power of (L + R) / 2 against the mean power of L and R (0 dB: nothing lost; -3 dB: unrelated channels; -∞: all gone) */
export function monoLoss(L, R) {
  let m = 0, e = 0;
  for (let i = 0; i < Math.min(L.length, R.length); i++) { m += ((L[i] + R[i]) / 2) ** 2; e += (L[i] * L[i] + R[i] * R[i]) / 2; }
  return 10 * Math.log10(Math.max(m, 1e-30) / Math.max(e, 1e-30));
}
/** velvet noise: one impulse of +1 or -1 somewhere in every cell of sr / density samples, fading by `fall` dB over the length; rand gives 0..1 */
export function velvet(rand, len, density = 1000, fall = 60, sr = SR) {
  const h = new Float32Array(len), cell = sr / density;
  for (let m = 0; m * cell < len; m++) {
    const k = Math.round(m * cell + rand() * (cell - 1)), sign = rand() < 0.5 ? -1 : 1;
    if (k < len) h[k] = sign * Math.pow(10, -fall / 20 * k / len);
  }
  return h;
}

// ---------------------------------------------------------------- motion
/** a uniform Catmull-Rom spline: the point u (0..1) of the way from p1 to p2; p0 and p3 are the neighbours that shape the curve */
export function catmull(p0, p1, p2, p3, u) {
  const f = k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u);
  return { x: f('x'), y: f('y') };
}
/** a Lissajous figure round a centre: two sines at right angles, a and b turns a second, the first led by delta */
export const lissajous = (t, c, A, B, a, b, delta = Math.PI / 2) => ({ x: c.x + A * Math.sin(2 * Math.PI * a * t + delta), y: c.y + B * Math.sin(2 * Math.PI * b * t) });
/** one step of a ball in a box: s = { x, y, vx, vy }. A wall mirrors the place and turns the speed round */
export function bounce(s, dt, room) {
  let x = s.x + s.vx * dt, y = s.y + s.vy * dt, vx = s.vx, vy = s.vy;
  for (let k = 0; k < 8 && (x < 0 || x > room.x); k++) { if (x < 0) { x = -x; vx = Math.abs(vx); } else { x = 2 * room.x - x; vx = -Math.abs(vx); } }
  for (let k = 0; k < 8 && (y < 0 || y > room.y); k++) { if (y < 0) { y = -y; vy = Math.abs(vy); } else { y = 2 * room.y - y; vy = -Math.abs(vy); } }
  return { x, y, vx, vy };
}
/** Doppler by a moving delay: what a listener hears of x from a source whose distance (m) at sample n is dist(n) */
export function dopplerRead(x, dist, sr = SR) {
  const out = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) {
    const p = n - dist(n) / C * sr, i = Math.floor(p), f = p - i;
    if (i >= 0 && i + 1 < x.length) out[n] = x[i] + (x[i + 1] - x[i]) * f;
  }
  return out;
}
/** the pitch of a steady tone between two sample indexes: count upward zero crossings, to a fraction of a sample */
export function pitchOf(x, from, to, sr = SR) {
  let first = -1, last = -1, k = 0;
  for (let i = Math.max(1, from); i < Math.min(x.length, to); i++) if (x[i - 1] < 0 && x[i] >= 0) { const at = i - 1 + x[i - 1] / (x[i - 1] - x[i]); if (first < 0) first = at; else k++; last = at; }
  return k > 0 ? k * sr / (last - first) : 0;
}
/** a sine of f Hz */
export function tone(f, seconds, sr = SR) { const x = new Float32Array(Math.round(seconds * sr)); for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * f * i / sr); return x; }
/** seeded noise, -1..1 */
export function noise(n, seed = 2) { const r = rng(seed), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; }
export { deg };
