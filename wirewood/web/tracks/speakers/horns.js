// Horn maths: pure, SI units, complex numbers as [real, imaginary] (model.js). One-dimensional: a horn is a pipe whose
// area changes, so nothing here knows about beams or cross modes. Checked in tests/speakers-horns.test.mjs.
import { C, RHO, add, sub, mul, div, mag, db, inv, derive, freqs, turn } from './model.js';
const PI = Math.PI, W = 2 * PI;

// ---- flares: area against distance from the throat
/** how fast the area of an exponential horn grows, per metre, for a cutoff in hertz */
export const flare = fc => 4 * PI * fc / C;
export const expo = (st, fc) => x => st * Math.exp(flare(fc) * x);
/** the hyperbolic family (Salmon): t = 1 exponential, below 1 opens later, large t goes towards a cone */
export const hypex = (st, fc, t = 1) => x => { const u = W * fc * x / C; return st * (Math.cosh(u) + t * Math.sinh(u)) ** 2; };
export const cone = (st, sm, len) => x => (Math.sqrt(st) + (Math.sqrt(sm) - Math.sqrt(st)) * x / len) ** 2;
/** length from throat area to mouth area, for the hyperbolic family (t = 1: ln(sm / st) / flare) */
export function hornLength(st, sm, fc, t = 1) {
  const r = Math.sqrt(sm / st), e = t === 1 ? r : (r + Math.sqrt(r * r - 1 + t * t)) / (1 + t);
  return C / (W * fc) * Math.log(e);
}
/** air inside, by adding slices */
export const volume = (area, len, n = 400) => { let v = 0; for (let i = 0; i < n; i++) v += area((i + 0.5) / n * len) * len / n; return v; };
/** the tractrix: distance from the mouth plane where its radius is r; the mouth radius a is C / (2 pi fc) */
export const tractrixX = (r, a) => a * Math.log((a + Math.sqrt(a * a - r * r)) / r) - Math.sqrt(a * a - r * r);
export function tractrix(rt, a) {                                              // area against distance from the throat
  const len = tractrixX(rt, a), radius = x => { let lo = rt, hi = a; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (tractrixX(m, a) > len - x) lo = m; else hi = m; } return (lo + hi) / 2; };
  return { len, radius, area: x => PI * radius(x) ** 2 };
}

// ---- what the throat of an endless horn puts up against the air, as a share of RHO * C / St
export const expoZ = (f, fc) => { const q = 1 - (fc / f) ** 2; return q >= 0 ? [Math.sqrt(q), fc / f] : [0, fc / f - Math.sqrt(-q)]; };
export function hypexZ(f, fc, t) {
  const m = f / fc, q = 1 - 1 / (m * m), under = 1 - (1 - t * t) / (m * m);
  if (q >= 0) return [Math.sqrt(q) / under, t / m / under];
  return div([0, m], [t + Math.sqrt(1 - m * m), 0]);                           // dying away along the horn: no resistance
}
export const coneZ = (f, x0) => { const k = W * f / C * x0; return [k * k / (1 + k * k), k / (1 + k * k)]; };

// ---- the mouth
/** a flat piston in an endless wall: resistance and reactance as a share of RHO * C / S, for k times its radius */
export function pistonZ(ka) {
  const x = 2 * ka, n = 200; let j = 0, h = 0;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * PI; j += Math.cos(a - x * Math.sin(a)) / n; }
  for (let i = 0; i <= n; i++) { const a = i / n * PI / 2; h += (i % n ? (i % 2 ? 4 : 2) : 1) * Math.sin(x * Math.cos(a)) * Math.sin(a) ** 2; }
  return [1 - j / ka, 4 / PI * h * PI / 2 / n / 3];
}
/** the same for a mouth of area s. parts: how many mirrored copies share all of space: 1 hanging free, 2 on the floor, 4 floor and wall, 8 corner */
export const mouthZ = (f, s, parts = 2) => mul([RHO * C / s, 0], pistonZ(W * f / C * Math.sqrt(s * parts / 2 / PI)));
/** full-size mouth: its rim (with the mirrored ones, in the open) is one wavelength at the cutoff */
export const mouthArea = (fc, parts = 1) => (C / fc) ** 2 / (4 * PI) / parts;

// ---- a horn as a row of short pipes
/** from the mouth back to the throat. Gives { z at the throat, u: flow at the mouth for a flow of 1 at the throat } */
export function walk(area, len, zMouth, f, n = 120) {
  const d = len / n, c = Math.cos(W * f * d / C), s = Math.sin(W * f * d / C);
  let p = zMouth, u = [1, 0];
  for (let i = n - 1; i >= 0; i--) {
    const z0 = RHO * C / area((i + 0.5) * d);
    [p, u] = [add(mul([c, 0], p), mul([0, z0 * s], u)), add(mul([0, s / z0], p), mul([c, 0], u))];
  }
  return { z: div(p, u), u: inv(u) };
}
/** the finite exponential horn in closed form (the equation in the older textbooks); used to test walk() */
export function finiteExpoZ(st, sm, fc, zMouth, f) {
  const m = flare(fc), len = Math.log(sm / st) / m, k = W * f / C, a = m / 2, b = Math.sqrt(k * k - a * a), th = Math.atan(a / b), rc = RHO * C;
  const zm = mul([sm, 0], zMouth), up = add(mul(zm, [Math.cos(b * len + th), 0]), [0, rc * Math.sin(b * len)]);
  return mul([rc / st, 0], div(up, add(mul(zm, [0, Math.sin(b * len)]), [rc * Math.cos(b * len - th), 0])));
}

// ---- a driver on it
/** the throat at which the coil sees its own resistance again: the most power out of an ordinary amplifier */
export const bestThroat = d => W * d.fs * d.qes * d.vas / C;
/** above this the cone's own mass takes over: 6 dB per octave down */
export const massRolloff = d => 2 * d.fs / d.qes;
/** the sealed box behind the cone whose spring, with the cone's own, cancels the throat's reactance (t: see hypex) */
export const backBox = (d, st, fc, t = 1) => d.vas / (W * fc * t * d.vas / (st * C) - 1);
/** chamber between cone and throat: a low-pass with this corner */
export const chamberTop = (st, v) => C * st / (W * v);
const spring = (v, f) => v ? [0, -RHO * C * C / (W * f * v)] : [0, 0];

/**
 * driver d, front into a horn h = { area, len, sm, parts }, sealed box vb behind, chamber vc before the throat.
 * Gives { spl at 1 m if the sound spread evenly over its share of space, watts, x (cone travel one way, peak, m), z (ohms), eff }
 */
export function frontHorn(d, f, h, { vb = 0, vc = 0, volts = 2.83 } = {}) {
  const k = d.mms ? d : derive(d), w = W * f, t = walk(h.area, h.len, mouthZ(f, h.sm, h.parts), f, h.n || 120);
  const zf = vc ? div(mul(t.z, spring(vc, f)), add(t.z, spring(vc, f))) : t.z;
  const zm = add([k.rms, w * k.mms - 1 / (w * k.cms)], mul([k.sd ** 2, 0], add(zf, spring(vb, f))));
  const ze = [k.re, w * k.le], z = add(ze, div([k.bl ** 2, 0], zm)), v = div([k.bl * volts, 0], add(mul(ze, zm), [k.bl ** 2, 0]));
  const ut = mag(mul([k.sd, 0], mul(v, div(zf, t.z)))), watts = ut * ut * t.z[0], drawn = volts ** 2 * z[0] / mag(z) ** 2;
  return { watts, z, eff: watts / drawn, x: mag(v) / w * Math.SQRT2, spl: 10 * Math.log10(watts * RHO * C * h.parts / (4 * PI) / 4e-10) };
}
/**
 * driver d with its front open to the room and its back, through a chamber vc, into a horn: both heard from 1 m away, the
 * mouth as near as the cone. Half space. Gives levels { spl, cone, horn } and x
 */
export function backHorn(d, f, h, { vc = 0.003, volts = 2.83 } = {}) {
  const k = d.mms ? d : derive(d), w = W * f, t = walk(h.area, h.len, mouthZ(f, h.sm, h.parts), f, h.n || 120), sp = spring(vc, f);
  const zb = div(mul(t.z, sp), add(t.z, sp)), ze = [k.re, w * k.le];
  const zm = add([k.rms, w * k.mms - 1 / (w * k.cms)], mul([k.sd ** 2, 0], zb)), v = div([k.bl * volts, 0], add(mul(ze, zm), [k.bl ** 2, 0]));
  const ud = mul(v, [k.sd, 0]), um = mul(mul(ud, div(zb, t.z)), t.u), lev = u => db(mag(u) * RHO * f / 2e-5);
  return { spl: lev(sub(ud, um)), cone: lev(ud), horn: lev(um), x: mag(v) / w * Math.SQRT2 };
}

// ---- beams and bends
/** Q of a horn that fills a box-shaped angle evenly (degrees across, degrees high), and the same in dB */
export const qOf = (h, v) => 180 / (Math.asin(Math.sin(h * PI / 360) * Math.sin(v * PI / 360)) * 180 / PI);
export const di = q => 10 * Math.log10(q);
/** below about this frequency a mouth of `size` metres no longer holds an angle of `deg` */
export const holdsFrom = (size, deg) => 25000 / (size * deg);
/** second harmonic made by the air near the throat, per cent; watts per square metre there */
export const airDistortion = (f, fc, intensity) => { const p = Math.SQRT2 * Math.sqrt(RHO * C * intensity); return 100 * 1.2 * (f / fc) * p / (2 * RHO * C * C); };
export { freqs, turn };
