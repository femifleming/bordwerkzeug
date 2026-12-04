// space's pure maths: no page, no sound card, only numbers. The checks compare your functions
// with these, the benches use them to draw and to render what you hear, and node tests them
// (tests/space.test.mjs).
//
// The scene's axes are the ambisonics habit: x points ahead (up the screen), y out of your LEFT
// ear (left on the screen), z up to the ceiling. Angles are in radians and go round to the left:
// azimuth 0 is straight ahead, +90° (π/2) is your left ear, -90° your right, ±180° behind.
//
//   panLinear, panPower, pan45           pan laws: p (-1 left .. +1 right) -> [left, right]
//   azimuthOf(src, lis), dist(a, b)      where a source is, seen from the listener
//   itd(az), earDelays(az), earAngles(az), shadow(theta, f), ild(az, f)   two ears (Woodworth, Brown & Duda)
//   convolve(x, h), toyHrir(az)          HRTF as a pair of impulse responses
//   encode, rotate, decode, decodeOrder, ring       first order (and higher, in a flat ring) ambisonics
//   distGain, airCut, onepole, doppler   distance
//   images1, imagesUpTo, echoes, echoIR  early reflections (image sources, Allen & Berkley)
//   sabine, jot, fdn, LENS               the late tail (feedback delay network, Jot's gains)
//   schroeder, rt60, c50, brightness, roomIR   measuring a room
//   rng, gaussFrom, ou, spring           sources that wander
export const SR = 48000, C = 343, HEAD = 0.0875;   // samples a second; speed of sound (m/s); head radius (m)
export const rad = d => d * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function wrapPi(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
export const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------------------------------------------------------------- panning
export const panLinear = p => [(1 - p) / 2, (1 + p) / 2];
export function panPower(p) { const a = (p + 1) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; }
export function pan45(p) { const [a, b] = panLinear(p), [c, d] = panPower(p); return [Math.sqrt(a * c), Math.sqrt(b * d)]; }
export const panFromAz = az => -Math.sin(az);
export const toDb = g => (g > 1e-9 ? 20 * Math.log10(g) : -180);

// ---------------------------------------------------------------- the scene
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
export function azimuthOf(src, lis = { x: 0, y: 0, facing: 0 }) { return wrapPi(Math.atan2(src.y - lis.y, src.x - lis.x) - (lis.facing || 0)); }
export function elevationOf(src, lis = { x: 0, y: 0, z: 0 }) { return Math.atan2((src.z || 0) - (lis.z || 0), Math.hypot(src.x - lis.x, src.y - lis.y)); }

// ---------------------------------------------------------------- two ears
/** interaural time difference (s), Woodworth: (a / c)(θ + sin θ), θ the angle off the nose folded to the front half. + : the left ear hears it first */
export function itd(az) { const th = Math.asin(clamp(Math.sin(az), -1, 1)); return HEAD / C * (th + Math.sin(th)); }
/** how many samples late each ear is: [left, right] (the near ear 0) */
export function earDelays(az) { const d = Math.round(Math.abs(itd(az)) * SR); return itd(az) > 0 ? [0, d] : [d, 0]; }
/** the angle between the source and each ear's own axis (0: straight into that ear, π: the far side): [left, right] */
export function earAngles(az, el = 0) { const s = Math.cos(el) * Math.sin(az); return [Math.acos(clamp(s, -1, 1)), Math.acos(clamp(-s, -1, 1))]; }
/** Brown & Duda's head shadow (one pole, one zero): the gain at frequency f for an ear at angle theta */
export function alphaBD(theta) { return (1 + 0.1 / 2) + (1 - 0.1 / 2) * Math.cos(theta / rad(150) * Math.PI); }
export function shadow(theta, f) {
  const u = 2 * Math.PI * f / (2 * C / HEAD), a = alphaBD(theta);
  return Math.sqrt(1 + (a * u) ** 2) / Math.sqrt(1 + u * u);
}
/** interaural level difference in dB (+: the left ear is louder) */
export function ild(az, f) { const [l, r] = earAngles(az); return 20 * Math.log10(shadow(l, f) / shadow(r, f)); }

// ---------------------------------------------------------------- HRTF
export function convolve(x, h) {
  const out = new Float32Array(Math.max(0, x.length + h.length - 1));
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (!v) continue; for (let j = 0; j < h.length; j++) out[i + j] += v * h[j]; }
  return out;
}
/** a toy head-related impulse response pair: each ear an impulse at its delay, scaled by the shadow at 3 kHz, and a little pinna echo 4 samples later */
export function toyHrir(az, len = 64) {
  const d = earDelays(az), th = earAngles(az), out = [];
  for (let e = 0; e < 2; e++) {
    const h = new Float32Array(len), g = shadow(th[e], 3000);
    h[d[e]] += g; h[d[e] + 4] -= 0.35 * g;
    out.push(h);
  }
  return out;
}

// ---------------------------------------------------------------- ambisonics (ACN order, SN3D: W Y Z X)
export const encode = (az, el = 0) => [1, Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
export function rotate(b, yaw) {
  const [w, y, z, x] = b, c = Math.cos(yaw), s = Math.sin(yaw);
  return [w, x * s + y * c, z, x * c - y * s];
}
/** a basic decoder for a flat ring of speakers at azimuths spk (radians) */
export function decode(b, spk) { const N = spk.length; return spk.map(p => (b[0] + 2 * (b[3] * Math.cos(p) + b[1] * Math.sin(p))) / N); }
/** order-M circular harmonics, straight from the source's azimuth */
export function decodeOrder(az, M, spk) {
  const N = spk.length;
  return spk.map(p => { let s = 1; for (let m = 1; m <= M; m++) s += 2 * Math.cos(m * (az - p)); return s / N; });
}
/** n speakers in a ring, the first at `first` degrees, going round to the left */
export const ring = (n, first = 0) => Array.from({ length: n }, (_, k) => wrapPi(rad(first + 360 * k / n)));

// ---------------------------------------------------------------- distance
export const distGain = r => 1 / Math.max(1, r);
export const airCut = r => clamp(20000 / (1 + 0.6 * r), 1500, 20000);
export function onepole(x, fc, sr = SR) {
  const k = 1 - Math.exp(-2 * Math.PI * fc / sr), out = new Float32Array(x.length);
  let y = 0;
  for (let i = 0; i < x.length; i++) { y += k * (x[i] - y); out[i] = y; }
  return out;
}
/** the pitch ratio of a source moving away at v m/s (negative v: coming closer) */
export const doppler = v => C / (C + v);

// ---------------------------------------------------------------- early reflections
/** the six first-order image sources of a shoebox room (walls at 0 and room.x, 0 and room.y, 0 and room.z) */
export function images1(src, room) {
  const { x, y, z = 0 } = src;
  return [{ x: -x, y, z }, { x: 2 * room.x - x, y, z }, { x, y: -y, z }, { x, y: 2 * room.y - y, z }, { x, y, z: -z }, { x, y, z: 2 * room.z - z }];
}
/** where a coordinate s between walls at 0 and L lands after k reflections: two places for each k >= 1 */
function axisImages(s, L, k) {
  if (k === 0) return [s];
  const out = [];
  for (let n = -k; n <= k; n++) for (const sign of [1, -1]) {
    const p = 2 * n * L + sign * s, refl = sign === 1 ? Math.abs(2 * n) : Math.abs(2 * n - 1);
    if (refl === k) out.push(p);
  }
  return out;
}
/** every image with at most `order` reflections, the source itself first: [{ x, y, z, n }] (n = how many walls) */
export function imagesUpTo(src, room, order = 1) {
  const out = [];
  for (let kx = 0; kx <= order; kx++) for (let ky = 0; ky + kx <= order; ky++) for (let kz = 0; kz + ky + kx <= order; kz++)
    for (const x of axisImages(src.x, room.x, kx)) for (const y of axisImages(src.y, room.y, ky)) for (const z of axisImages(src.z || 0, room.z, kz))
      out.push({ x, y, z, n: kx + ky + kz });
  return out.sort((a, b) => a.n - b.n);
}
/** the direct sound and the first-order echoes: [{ delay (s), gain }], earliest first */
export function echoes(src, lis, room, beta, order = 1) {
  return imagesUpTo(src, room, order).map(p => { const d = dist(p, lis); return { delay: d / C, gain: beta ** p.n / Math.max(1, d), n: p.n, x: p.x, y: p.y, z: p.z }; })
    .sort((a, b) => a.delay - b.delay);
}
export function echoIR(list, seconds = 0.1) {
  const h = new Float32Array(Math.round(seconds * SR));
  for (const e of list) { const i = Math.round(e.delay * SR); if (i < h.length) h[i] += e.gain; }
  return h;
}

// ---------------------------------------------------------------- the late tail
export const sabine = (lx, ly, lz, alpha) => 0.161 * (lx * ly * lz) / (2 * (lx * ly + lx * lz + ly * lz) * alpha);
export const jot = (len, rt, sr = SR) => Math.pow(10, -3 * len / (rt * sr));
export const LENS = [1031, 1327, 1523, 1871];
/** a 4-line feedback delay network's impulse response: Hadamard mixing, Jot gains, an optional one-pole in each line (damp 0..1) */
export function fdn(rt, seconds = 2, { lens = LENS, damp = 0 } = {}) {
  const N = lens.length, bufs = lens.map(l => new Float32Array(l)), at = new Array(N).fill(0);
  const g = lens.map(l => jot(l, rt)), lp = new Array(N).fill(0), k = 1 - damp;
  const out = new Float32Array(Math.round(seconds * SR)), o = new Array(N);
  for (let n = 0; n < out.length; n++) {
    for (let i = 0; i < N; i++) o[i] = bufs[i][at[i]];
    const m = [(o[0] + o[1] + o[2] + o[3]) / 2, (o[0] - o[1] + o[2] - o[3]) / 2, (o[0] + o[1] - o[2] - o[3]) / 2, (o[0] - o[1] - o[2] + o[3]) / 2];
    const input = n === 0 ? 1 : 0;
    for (let i = 0; i < N; i++) {
      let v = m[i] * g[i];
      if (damp) { lp[i] += k * (v - lp[i]); v = lp[i]; }
      bufs[i][at[i]] = v + input;
      at[i] = (at[i] + 1) % lens[i];
    }
    out[n] = (o[0] + o[1] + o[2] + o[3]) / 4;
  }
  return out;
}

// ---------------------------------------------------------------- measuring
/** Schroeder's backward integration: the energy still to come, in dB (0 at the start) */
export function schroeder(ir) {
  const n = ir.length, e = new Float64Array(n);
  let acc = 0;
  for (let i = n - 1; i >= 0; i--) { acc += ir[i] * ir[i]; e[i] = acc; }
  const out = new Float32Array(n), top = e[0] || 1e-30;
  for (let i = 0; i < n; i++) out[i] = 10 * Math.log10(Math.max(e[i], 1e-30) / top);
  return out;
}
/** RT60 the T20 way: 3 x the time from -5 dB to -25 dB on the Schroeder curve */
export function rt60(ir, sr = SR) {
  const d = schroeder(ir);
  let a = -1, b = -1;
  for (let i = 0; i < d.length; i++) { if (a < 0 && d[i] <= -5) a = i; if (d[i] <= -25) { b = i; break; } }
  return a < 0 || b < 0 ? 0 : 3 * (b - a) / sr;
}
/** clarity: the energy of the first 50 ms against the rest, in dB */
export function c50(ir, sr = SR) {
  const k = Math.round(0.05 * sr);
  let a = 0, b = 0;
  for (let i = 0; i < ir.length; i++) (i < k ? (a += ir[i] * ir[i]) : (b += ir[i] * ir[i]));
  return 10 * Math.log10((a || 1e-30) / (b || 1e-30));
}
/** how bright a stretch of sound is: the energy of its steps against its energy (higher = more highs) */
export function brightness(s, from, to) {
  let d = 0, e = 0;
  for (let i = Math.max(1, from); i < Math.min(s.length, to); i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] * s[i]; }
  return e > 0 ? Math.sqrt(d / e) : 0;
}
/** a made-up room's impulse response: the direct sound, a few early echoes, then noise that dies at rt seconds */
export function roomIR({ rt = 0.85, seconds = 2, seed = 7, echoesAt = [0.011, 0.017, 0.023, 0.031, 0.038], start = 0.02 } = {}) {
  const r = rng(seed), h = new Float32Array(Math.round(seconds * SR));
  h[0] = 1;
  echoesAt.forEach((t, i) => { h[Math.round(t * SR)] += (i % 2 ? -0.5 : 0.6) * (1 - i * 0.08); });
  const decay = 6.9078 / rt;                       // ln(1000): -60 dB of amplitude in rt seconds
  for (let i = Math.round(start * SR); i < h.length; i++) {
    const t = i / SR, fade = Math.min(1, (t - start) / 0.03);
    h[i] += (r() * 2 - 1) * 0.35 * fade * Math.exp(-decay * t);
  }
  return h;
}

// ---------------------------------------------------------------- wandering
/** a small seeded random number maker (mulberry32): the same numbers every time for the same seed */
export function rng(seed = 1) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.state = () => s; f.seed = v => { s = v >>> 0; };
  return f;
}
/** a bell-curve random number (mean 0, spread 1) from a 0..1 maker (Box-Muller) */
export function gaussFrom(r) { const u = Math.max(1e-12, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
/** one step of an Ornstein-Uhlenbeck walk: pulled toward mean at rate theta, pushed by noise of strength sigma */
export const ou = (x, mean, theta, sigma, dt, g) => x + theta * (mean - x) * dt + sigma * Math.sqrt(dt) * g;
/** Neurogrande's wander: a damped spring driven by noise. s = { x, v } -> a new { x, v } */
export function spring(s, dt, g, drive = 1) {
  const v = s.v + (-1.2 * s.x - 0.8 * s.v) * dt + drive * Math.sqrt(dt) * g;
  return { x: s.x + v * dt, v };
}

// ---------------------------------------------------------------- sounds to listen with
/** a few short noise bursts (a good sound for finding a direction) */
export function bursts(seconds = 1.2, seed = 3) {
  const r = rng(seed), s = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < s.length; i++) {
    const t = i / SR, ph = t % 0.3;
    s[i] = ph < 0.12 ? (r() * 2 - 1) * 0.5 * Math.min(1, ph / 0.004) * Math.min(1, (0.12 - ph) / 0.03) : 0;
  }
  return s;
}
/** a click every 0.25 s */
export function clicks(seconds = 1.2) {
  const s = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < s.length; i += SR / 4) for (let j = 0; j < 24; j++) s[i + j] = (j % 2 ? -1 : 1) * 0.6 * (1 - j / 24);
  return s;
}
/** delay x by d samples (whole samples), the same length */
export function delayed(x, d) { const o = new Float32Array(x.length); for (let i = d; i < x.length; i++) o[i] = x[i - d]; return o; }
export const scaled = (x, g) => x.map(v => v * g);
export function mix(...xs) { const n = Math.max(...xs.map(x => x.length)), o = new Float32Array(n); for (const x of xs) for (let i = 0; i < x.length; i++) o[i] += x[i]; return o; }
/** split a sound at 1.5 kHz: [lows, highs] */
export function split(x) { const lo = onepole(x, 1500); return [lo, x.map((v, i) => v - lo[i])]; }
