// The loudspeaker maths of this module: pure, no page, SI units everywhere (metres, cubic metres, henries, farads).
// Lessons show litres and millimetres and turn them round at the door. Checked against the known alignments in
// tests/speakers.test.mjs (Butterworth sealed and vented boxes, Linkwitz-Riley sums).
export const C = 343, RHO = 1.2;                       // speed of sound and density of air at about 20 degrees
const W = 2 * Math.PI, AIR = RHO * C * C;

// complex numbers as pairs [real, imaginary]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const div = (a, b) => { const m = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m]; };
export const mag = a => Math.hypot(a[0], a[1]);
export const arg = a => Math.atan2(a[1], a[0]) * 180 / Math.PI;
export const db = x => 20 * Math.log10(Math.max(1e-12, x));
export const turn = (deg, size = 1) => [size * Math.cos(deg * Math.PI / 180), size * Math.sin(deg * Math.PI / 180)];
export const inv = a => div([1, 0], a);

/** a list of frequencies, evenly spaced to the ear */
export const freqs = (lo = 10, hi = 1000, n = 200) => Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1)));

// Made-up drivers with bird names: the numbers are plausible and belong to nothing you can buy.
export const drivers = {
  wren: { name: 'wren', what: '17 cm woofer (made up)', fs: 38, qes: 0.42, qms: 4.3, vas: 0.028, re: 5.8, le: 0.25e-3, sd: 0.0136, xmax: 0.005, pe: 60, top: { f: 4800, q: 1.4 } },
  finch: { name: 'finch', what: '25 mm dome tweeter (made up)', fs: 750, qes: 1.0, qms: 3, vas: 0.0188e-3, re: 5.6, le: 0.02e-3, sd: 0.0007, xmax: 0.0003, pe: 10 },
  crane: { name: 'crane', what: '30 cm sound-system woofer (made up)', fs: 45, qes: 0.36, qms: 6, vas: 0.075, re: 5.4, le: 0.7e-3, sd: 0.053, xmax: 0.007, pe: 400 },
  goose: { name: 'goose', what: '38 cm open-baffle woofer (made up)', fs: 30, qes: 0.8, qms: 5, vas: 0.25, re: 6, le: 0.9e-3, sd: 0.085, xmax: 0.008, pe: 200 },
};

/** the parts behind a data sheet: moving mass, softness of the spring, strength of the motor, efficiency */
export function derive(d) {
  const qts = d.qes * d.qms / (d.qes + d.qms), cms = d.vas / (AIR * d.sd * d.sd), mms = 1 / ((W * d.fs) ** 2 * cms);
  const bl = Math.sqrt(W * d.fs * mms * d.re / d.qes), rms = W * d.fs * mms / d.qms;
  const eta = 4 * Math.PI ** 2 / C ** 3 * d.fs ** 3 * d.vas / d.qes;
  const sens = 10 * Math.log10(eta * RHO * C / (W * 4e-10));            // dB at 1 m for 1 W, sound into half a space
  return { ...d, qts, cms, mms, bl, rms, eta, sens, sensV: sens + 10 * Math.log10(8 / d.re) };
}

/** second-order top end: a cone gives up somewhere, often after a bump */
export const lowpass2 = (f, f0, q) => inv([1 - (f / f0) ** 2, f / f0 / q]);

/**
 * A driver in a box at one frequency. o: { vb (0: no box, an endless baffle), fb (0: sealed), sp (port area), ql (leaks; Infinity:
 * none), volts (rms), rs (resistance in the way), le: false (ignore the coil's inductance), space: 2 (half space) }
 * Gives { p (complex pressure at 1 m, pascal rms), spl, x (cone travel one way, peak, m), port (air speed, peak, m/s), z (complex ohms), vd }
 */
export function boxAt(d, f, o = {}) {
  const k = d.mms ? d : derive(d), w = W * f, volts = o.volts ?? 2.83;
  const ze = [k.re + (o.rs || 0), o.le === false ? 0 : w * k.le];
  let zab = [0, 0], up = [0, 0];
  const cab = (o.vb || 0) / AIR;
  if (cab) {
    let y = [0, w * cab];
    if (o.fb) {
      const map = 1 / ((W * o.fb) ** 2 * cab);
      up = inv([0, w * map]); y = add(y, up);
      const g = [W * o.fb * cab / Math.min(o.ql || 1e6, 1e6), 0]; y = add(y, g); up = add(up, g);     // never quite zero: a lossless box has no finite answer at fb
    }
    zab = inv(y);
  }
  const zm = add([k.rms, w * k.mms - 1 / (w * k.cms)], mul([k.sd * k.sd, 0], zab));
  const zmot = div([k.bl * k.bl, 0], zm), z = add(ze, zmot);
  const v = div([k.bl * volts, 0], add(mul(ze, zm), [k.bl * k.bl, 0]));       // cone speed, m/s rms
  const ud = mul(v, [k.sd, 0]), share = mul(zab, up);                         // the port's share comes out the wrong way round
  const u = mul(ud, sub([1, 0], share));
  const p = mul([0, RHO * f * (o.space === 4 ? 0.5 : 1)], u);
  return { p, spl: db(mag(p) / 2e-5), x: mag(v) / w * Math.SQRT2, port: o.sp ? mag(mul(ud, share)) / o.sp * Math.SQRT2 : 0, z: sub(z, [o.rs || 0, 0]), v: mag(v) };
}

/** the level far above resonance, and the frequency where the bass has fallen 3 dB below it */
export const plateau = (d, volts = 2.83) => derive(d).sens + 10 * Math.log10(volts * volts / d.re);
export function f3(d, o = {}, drop = 3) {
  const want = plateau(d, o.volts) - drop, at = f => boxAt(d, f, { ...o, le: false }).spl;
  let hi = 2000; while (hi > 5 && at(hi) > want) hi /= 1.01;
  let lo = hi, up = hi * 1.01; for (let i = 0; i < 30; i++) { const m = (lo + up) / 2; if (at(m) > want) up = m; else lo = m; }
  return up;
}
export const sealed = (d, vb) => { const k = Math.sqrt(1 + d.vas / vb); return { qtc: derive(d).qts * k, fc: d.fs * k }; };

/** how long a round port must be: its air is a little longer than its tube (one end flush in a wall, one end free) */
export function portLength(vb, fb, diameter, count = 1) {
  const a = diameter / 2, s = Math.PI * a * a;
  return count * s * C * C / ((W * fb) ** 2 * vb) - 1.463 * a;
}

/**
 * A chain of parts between amplifier and driver. parts: [['series', { l: 0.5e-3, r: 0.3 }], ['shunt', { c: 10e-6 }]]: inside one part r, l
 * and c stand in a row. load: complex ohms. Gives { h: what reaches the driver / what went in, z: what the amplifier sees }.
 */
export const partZ = (p, f) => [p.r || 0, (p.l ? W * f * p.l : 0) - (p.c ? 1 / (W * f * p.c) : 0)];
export function ladder(parts, load, f) {
  let v = [1, 0], i = inv(load);
  for (const [where, p] of [...parts].reverse()) {
    if (where === 'series') v = add(v, mul(i, partZ(p, f))); else i = add(i, div(v, partZ(p, f)));
  }
  return { h: inv(v), z: div(v, i) };
}

/** the step a baffle makes: below it the sound goes all round (6 dB down on axis), above it only forwards */
export const baffleStep = (f, width) => { const x = f / (115 / width) * Math.SQRT1_2; return div([0.5, x], [1, x]); };

/** edges as small late echoes, for a round source at (x, y) on a w by h baffle, on axis. open: no box behind it (a dipole) */
export function edges(f, w, h, x = w / 2, y = h / 2, open = false, n = 180) {
  let s = [0, 0];
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * W, cx = Math.cos(a), cy = Math.sin(a);
    const r = Math.min(cx > 1e-9 ? (w - x) / cx : cx < -1e-9 ? -x / cx : 1e9, cy > 1e-9 ? (h - y) / cy : cy < -1e-9 ? -y / cy : 1e9);
    s = add(s, turn(-360 * f * r / C, 1 / n));
  }
  return sub([1, 0], mul([open ? 1 : 0.5, 0], s));
}
/** front minus back, `d` metres of detour between them; angle 0 is straight ahead */
export const dipole = (f, d, angle = 0) => sub([1, 0], turn(-360 * f * d * Math.cos(angle * Math.PI / 180) / C));

/** one driver of a two-way: its acoustic response through its filter, from `late` metres behind the other */
export function way(d, parts, f, { box = {}, late = 0, flip = false, width = 0, volts = 2.83 } = {}) {
  const b = boxAt(d, f, { ...box, volts }), n = ladder(parts, b.z, f);
  let p = mul(b.p, n.h);
  if (d.top) p = mul(p, lowpass2(f, d.top.f, d.top.q));
  if (width) p = mul(p, baffleStep(f, width));
  if (late) p = mul(p, turn(-360 * f * late / C));
  if (flip) p = [-p[0], -p[1]];
  return { p, z: n.z, h: n.h, x: b.x * mag(n.h), spl: db(mag(p) / 2e-5) };
}
export const parallel = (a, b) => div(mul(a, b), add(a, b));
