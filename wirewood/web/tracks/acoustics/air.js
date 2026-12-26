// The reference maths of acoustics: no page, no sound card (tests/acoustics.test.mjs runs it). Metres, seconds, hertz.
export const TAU = 2 * Math.PI, C = 343, P0 = 20e-6;                    // c at 20 degrees; the softest pressure, in pascal
const rad = d => d * Math.PI / 180;
export const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));

// ---- air
export const speed = t => 331.3 + 0.606 * t;
export const wavelength = f => C / f;
export const spl = p => 20 * Math.log10(p / P0);
export const pressure = L => P0 * 10 ** (L / 20);
export const addDb = levels => 10 * Math.log10(levels.reduce((s, L) => s + 10 ** (L / 10), 0));
export const pointLevel = (L1, r) => L1 - 20 * Math.log10(r);
export const lineLevel = (L1, r) => L1 - 10 * Math.log10(r);
/** two equal waves, the second dB louder or softer and `diff` metres later: the level next to one alone */
export const pairLevel = (f, diff, gain = 1) => 20 * Math.log10(Math.max(1e-6, Math.sqrt(1 + gain * gain + 2 * gain * Math.cos(TAU * f * diff / C))));
export const nulls = (diff, top) => { const out = []; for (let n = 0; (n + 0.5) * C / diff <= top; n++) out.push((n + 0.5) * C / diff); return out; };
export const dba = f => { const q = f * f; return 20 * Math.log10(12194 ** 2 * q * q / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2))) + 2; };
export const safeHours = L => 8 / 2 ** ((L - 85) / 3);
export const dose = list => 100 * list.reduce((s, [L, h]) => s + h / safeHours(L), 0);
export const leq = list => 10 * Math.log10(list.reduce((s, [L, h]) => s + h * 10 ** (L / 10), 0) / list.reduce((s, [, h]) => s + h, 0));

// ---- rooms: [length, width, height]
export const modeHz = (n, room) => C / 2 * Math.hypot(...n.map((k, i) => k / room[i]));
export function modes(room, top) {
  const out = [], most = room.map(L => Math.floor(2 * L * top / C));
  for (let x = 0; x <= most[0]; x++) for (let y = 0; y <= most[1]; y++) for (let z = 0; z <= most[2]; z++) if (x + y + z) { const f = modeHz([x, y, z], room); if (f <= top) out.push(f); }
  return out.sort((a, b) => a - b);
}
export const modeAt = (n, room, at) => n.reduce((p, k, i) => p * Math.cos(k * Math.PI * at[i] / room[i]), 1);
export const volume = ([x, y, z]) => x * y * z;
export const surface = ([x, y, z]) => 2 * (x * y + x * z + y * z);
export const schroederHz = (T, V) => 2000 * Math.sqrt(T / V);
export const sabine = (V, A) => 0.161 * V / A;
export const eyring = (V, S, a) => 0.161 * V / (-S * Math.log(1 - a));
export const criticalDistance = (V, T, Q = 1) => 0.057 * Math.sqrt(Q * V / T);
export const massLaw = (m, f) => 20 * Math.log10(m * f) - 47;
export const mixTL = parts => { const S = parts.reduce((s, [a]) => s + a, 0); return -10 * Math.log10(parts.reduce((s, [a, R]) => s + a * 10 ** (-R / 10), 0) / S); };
export const doubleWallHz = (m1, m2, d) => 60 * Math.sqrt((m1 + m2) / (m1 * m2 * d));
export const diffuser = N => Array.from({ length: N }, (_, n) => n * n % N);
export const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
/** the images of a source in a shoebox up to `order` bounces: [{ at, bounces }], the source itself first */
export function images(src, room, order) {
  const axis = (s, L) => { const o = []; for (let k = -order; k <= order; k++) { o.push([2 * k * L + s, Math.abs(2 * k)], [2 * k * L - s, Math.abs(2 * k - 1)]); } return o.filter(q => q[1] <= order); };
  const ax = room.map((L, i) => axis(src[i], L));
  let list = [{ at: [], bounces: 0 }];
  for (const a of ax) list = list.flatMap(p => a.map(([v, n]) => ({ at: [...p.at, v], bounces: p.bounces + n }))).filter(p => p.bounces <= order);
  return list.sort((a, b) => a.bounces - b.bounces);
}
export const arrivals = (src, ear, room, order, beta) => images(src, room, order).map(p => { const d = dist(p.at, ear); return { t: d / C, gain: beta ** p.bounces / d, bounces: p.bounces }; }).sort((a, b) => a.t - b.t);

// ---- machines in the air
export function J1(x) { let s = 0; const n = 400; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * Math.PI; s += Math.cos(t - x * Math.sin(t)); } return s / n; }
export const ka = (f, radius) => TAU * f / C * radius;
export const piston = (k, deg) => { const x = k * Math.sin(rad(deg)); return Math.abs(x) < 1e-9 ? 1 : Math.abs(2 * J1(x) / x); };
/** the whole angle between the two -6 dB directions; 180 when it never falls that far in front */
export function beamwidth(f, radius) { const k = ka(f, radius); for (let a = 0; a <= 90; a += 0.25) if (piston(k, a) <= 0.501) return 2 * a; return 180; }
export const dipole = (f, D, deg) => Math.abs(2 * Math.sin(Math.PI * f * D * Math.cos(rad(deg)) / C));
export const steer = (n, spacing, deg) => Array.from({ length: n }, (_, i) => i * spacing * Math.sin(rad(deg)) / C);
/** a row of n sources (delays in seconds, first one on the left): the strength toward deg, 1 = all together */
export function rowGain(f, spacing, delays, deg) {
  let re = 0, im = 0;
  delays.forEach((d, i) => { const a = TAU * f * (i * spacing * Math.sin(rad(deg)) / C - d); re += Math.cos(a); im += Math.sin(a); });
  return Math.hypot(re, im) / delays.length;
}
/** two subs in line, the rear one `spacing` behind, late by `delay` seconds and turned over: toward deg (0 = front), 1 = one sub */
export function gradient(f, spacing, delay, deg, flip = -1) { const a = -TAU * f * (delay + spacing * Math.cos(rad(deg)) / C); return Math.hypot(1 + flip * Math.cos(a), flip * Math.sin(a)); }

// ---- waves on a grid: p and old are flat lists, W cells wide; walls are hard (a cell past the edge copies the edge)
export function waveStep(p, old, W, H, k2) {
  const out = new Float64Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = p[i];
    const around = (x ? p[i - 1] : c) + (x < W - 1 ? p[i + 1] : c) + (y ? p[i - W] : c) + (y < H - 1 ? p[i + W] : c);
    out[i] = 2 * c - old[i] + k2 * (around - 4 * c);
  }
  return out;
}

// ---- measuring
export function decay(h) { const e = new Float64Array(h.length); let s = 0; for (let i = h.length - 1; i >= 0; i--) { s += h[i] * h[i]; e[i] = s; } return Array.from(e, v => 10 * Math.log10(Math.max(1e-30, v / s))); }
export function fallTime(curve, sr, from, to) { const a = curve.findIndex(v => v <= from), b = curve.findIndex(v => v <= to); return a < 0 || b < 0 ? NaN : (b - a) / sr * 60 / (from - to); }
export function clarity(h, sr, ms = 50) { const n = Math.round(sr * ms / 1000); let a = 0, b = 0; h.forEach((v, i) => { if (i < n) a += v * v; else b += v * v; }); return 10 * Math.log10(a / b); }
export function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** a made-up impulse response: a click, then noise that falls 60 dB in T seconds; `hiss` is the noise of the recording */
export function fakeRoom(T, sr, seconds, { hiss = 0, tail = 0.12, seed = 5, late = 0 } = {}) {
  const r = rng(seed), h = Array.from({ length: Math.round(sr * seconds) }, (_, i) => (r() * 2 - 1) * tail * 10 ** (-3 * i / sr / T) + (r() * 2 - 1) * hiss);
  h[Math.round(late * sr)] += 1; return h;
}
