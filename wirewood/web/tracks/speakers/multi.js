// Slider labs and drawings for the easy horn chapter and the multi-entry chapter. The horn sums come from horns.js.
import * as H from './horns.js';
import { C, RHO, freqs, mag, add, mul, div, db, turn, parallel } from './model.js';
import { art, t, p, r, lead } from './drawings.js';
const PI = Math.PI, rc = RHO * C, n0 = v => isFinite(v) ? String(Math.round(v)) : 'none', n1 = v => v.toFixed(1);
const G = freqs(150, 10000, 160), hz = v => v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : n0(v) + ' Hz';

// ---- the easy chapter
export const SHAPES = ['exponential', 'tractrix', 'straight cone'];
/** three shapes with the same one-inch throat and the same mouth */
export const shapeLab = { knobs: { shape: { name: 'shape (0 exponential, 1 tractrix, 2 cone)', unit: '', min: 0, max: 2, step: 1 }, mouth: { name: 'mouth across', unit: 'cm', min: 12, max: 70, step: 1 } }, measure(s) {
  const st = PI * 0.0127 ** 2, a = s.mouth / 200, sm = PI * a * a, fc = C / (2 * PI * a);
  const T = H.tractrix(0.0127, a), len = s.shape === 1 ? T.len : H.hornLength(st, sm, fc);
  const area = [H.expo(st, fc), x => PI * T.radius(x) ** 2, H.cone(st, sm, len)][s.shape];
  const load = f => H.walk(area, len, H.mouthZ(f, sm, 2), f, 90).z[0] * st / rc, y = G.map(load), from = G.find((f, i) => y[i] >= 0.5);
  return { ...s, len: len * 100, from, read: [['', SHAPES[s.shape]], ['length', n0(len * 100) + ' cm'], ['good grip from', hz(from)]], curves: [{ title: 'how well the air pushes back (1 = like a pipe)', x: G, yr: [0, 2], marks: [{ x: from, name: 'half' }], series: [{ name: '', y }] }] };
} };
/** the rules of thumb for a round mid horn, next to the simulated load */
export const easyLab = { knobs: { mouth: { name: 'mouth across', unit: 'cm', min: 10, max: 90, step: 1 }, len: { name: 'length', unit: 'cm', min: 5, max: 90, step: 1 }, cross: { name: 'crossover', unit: 'Hz', min: 300, max: 3000, log: true } }, measure(s) {
  const st = PI * 0.0127 ** 2, sm = PI * (s.mouth / 200) ** 2, flare = Math.log(sm / st) / (s.len / 100) * C / (4 * PI), full = 34300 / PI / s.mouth;
  const y = G.map(f => H.walk(H.expo(st, flare), s.len / 100, H.mouthZ(f, sm, 2), f, 90).z[0] * st / rc), room = s.cross / Math.max(flare, full);
  return { ...s, flare, full, room, read: [['flare works from', hz(flare)], ['mouth is full size from', hz(full)], ['crossover is', room.toFixed(2) + ' × the higher one', room < 1.5]], curves: [{ title: 'how well the air pushes back (1 = like a pipe)', x: G, yr: [0, 2.5], marks: [{ x: s.cross, name: 'crossover' }], series: [{ name: '', y }] }] };
} };
/** the angle a straight-walled horn of this size covers */
export const beamLab = { knobs: { size: { name: 'mouth in this direction', unit: 'cm', min: 8, max: 120, step: 1 }, deg: { name: 'angle of the walls', unit: '°', min: 30, max: 110, step: 5 } }, measure(s) {
  const from = 2500000 / (s.size * s.deg);
  return { ...s, from, read: [['holds its angle from', hz(from)]], curves: [{ title: 'angle that is covered, degrees', x: G, yr: [0, 180], marks: [{ x: from, name: 'from here' }], series: [{ name: '', y: G.map(f => Math.min(180, Math.max(s.deg, 2500000 / (s.size * f)))) }] }] };
} };

// ---- the multi-entry chapter
/** fourth-order Linkwitz-Riley halves; j w / wc = s */
const lr4 = (f, fc, hi) => { const x = f / fc, b = div([1, 0], [1 - x * x, Math.SQRT2 * x]), q = mul(b, b); return hi ? q.map(v => v * x ** 4) : q; };
const X = freqs(200, 8000, 160);
export const lobeLab = { knobs: { apart: { name: 'distance between the two', unit: 'cm', min: 0, max: 60, step: 1 }, deg: { name: 'you sit this far above the axis', unit: '°', min: 0, max: 40, step: 1 } }, measure(s) {
  const fc = 1200, path = s.apart / 100 * Math.sin(s.deg * PI / 180), y = X.map(f => db(mag(add(lr4(f, fc), mul(lr4(f, fc, true), turn(-360 * f * path / C))))));
  const dip = -Math.min(...y);
  return { ...s, dip, read: [['a wave at 1200 Hz', '28.6 cm'], ['one arrives later by', n1(path * 100) + ' cm'], ['deepest dip', n1(dip) + ' dB', dip > 1]], curves: [{ title: 'level at your seat, dB', x: X, yr: [-24, 6], marks: [{ x: fc, name: 'crossover' }], series: [{ name: '', y }] }] };
} };
/** where along a cone you come in */
export const entryLab = { knobs: { at: { name: 'holes, distance from the point of the cone', unit: 'cm', min: 2, max: 80, log: true } }, measure(s) {
  const x = s.at / 100, half = C / (2 * PI * x), f = freqs(50, 5000, 160);
  return { ...s, half, read: [['half the grip at', hz(half)], ['a horn of 90° is here', n0(2 * s.at) + ' cm wide']], curves: [{ title: 'how well the air pushes back (1 = like a pipe)', x: f, yr: [0, 1.1], marks: [{ x: half, name: 'half' }], series: [{ name: '', y: f.map(v => H.coneZ(v, x)[0]) }] }] };
} };
/** four small midranges playing through the walls of a 90 by 60 degree cone, with a one-inch driver at its tip.
 *  Beyond the holes the cone never ends; towards the tip the wave meets 2.5 cm of pipe inside the driver, then a hard end. */
export const MID = { sd: 0.0055, bl: 5.5, re: 6, mms: 0.0045, fs: 180, rms: 0.6 };
const wall = 4 * Math.tan(PI / 4) * Math.tan(PI / 6), tip = Math.sqrt(PI * 0.0125 ** 2 / wall), SNOUT = 0.025;
export function tap(f, s) {
  const w = 2 * PI * f, x = tip + s.at / 100, S = wall * x * x, back = v => v < s.at / 100 ? wall * (x - v) ** 2 : wall * tip * tip;
  const out = div([rc / S, 0], [1, -C / (w * x)]);                                    // on to the mouth: spherical wave
  const stub = H.walk(back, s.at / 100 + SNOUT, [1e12, 0], f, 60).z, load = parallel(out, stub);
  const holes = 4 * 2 * PI * (s.hole / 2000) ** 2, port = add([0, w * RHO * (0.015 + 0.85 * s.hole / 1000) / holes], load);
  const front = parallel(port, [0, -rc * C / (w * 4 * s.cc * 1e-6)]), d = MID, k = d.mms * (2 * PI * d.fs) ** 2, per = 1 / (4 * d.sd * d.sd);
  const own = [(d.bl ** 2 / d.re + d.rms) * per, (w * d.mms - k / w) * per], push = 2.83 * d.bl / d.re / d.sd;
  const u = div([push, 0], add(own, front)), pres = mul(mul(u, front), div(load, port));   // pressure where the holes meet the horn
  return { watts: mag(pres) ** 2 * div([1, 0], out)[0], input: mag(u) ** 2 * front[0] };
}
const DI = H.di(H.qOf(90, 60));
export function mids(s) {
  const F = freqs(200, 4000, 220), y = F.map(f => 109 + DI + 10 * Math.log10(Math.max(1e-12, tap(f, s).watts))), band = y.filter((_, i) => F[i] > 400 && F[i] < 800), level = band.reduce((a, b) => a + b) / band.length;
  let i = F.findIndex(f => f > 700); while (i < F.length - 1 && y[i] > level - 6) i++;
  let k = F.findIndex(f => f > 700); while (k < F.length - 1 && !(y[k] < y[k - 1] && y[k] < y[k + 1] && y[k] < level - 15)) k++;
  return { F, y, level, top: F[i], dip: F[k] };
}
const TAPS = { at: { name: 'holes, distance from the throat', unit: 'cm', min: 2, max: 20, step: 0.5 }, hole: { name: 'each hole across (two per midrange)', unit: 'mm', min: 6, max: 40, step: 1 }, cc: { name: 'air in front of each cone', unit: 'cm³', min: 20, max: 300, log: true } };
const tapShow = (s, m) => ({ ratio: MID.sd / (2 * PI * (s.hole / 2000) ** 2), curves: [{ title: 'the midranges, heard through the horn, dB at 1 m', x: m.F, yr: [Math.floor(m.level / 6) * 6 - 36, Math.floor(m.level / 6) * 6 + 12], marks: [{ x: m.dip, name: 'dip' }], series: [{ name: '', y: m.y }] }] });
export const tapLab = { knobs: TAPS, measure(s) { const m = mids(s), q = tapShow(s, m);
  return { ...s, ...m, ...q, read: [['dip at', m.dip > 3900 ? 'none below 4 kHz' : hz(m.dip)], ['mids reach', hz(m.top)], ['level', n0(m.level) + ' dB'], ['squeeze', n1(q.ratio) + ' to 1', q.ratio > 10]] }; } };
/** the same horn as a whole: the depth fixes the mouth */
export const planLab = { knobs: { ...TAPS, depth: { name: 'depth of the horn', unit: 'cm', min: 15, max: 90, step: 1 } }, measure(s) {
  const m = mids(s), q = tapShow(s, m), wide = 2 * (s.depth + tip * 100), high = wide * Math.tan(PI / 6), w = 2500000 / (wide * 90), v = 2500000 / (high * 60);
  return { ...s, ...m, ...q, wide, high, holdsW: w, holdsH: v, read: [['mouth', `${n0(wide)} by ${n0(high)} cm`], ['holds 90° from', hz(w)], ['holds 60° from', hz(v), v > 800], ['dip at', hz(m.dip), m.dip < 1300], ['mids reach', hz(m.top), m.top < 1100], ['squeeze', n1(q.ratio) + ' to 1', q.ratio > 10]] };
} };
/** the join in time: the tweeter sits `back` cm behind the holes */
export const joinLab = { knobs: { wait: { name: 'delay on the midranges', unit: 'ms', min: 0, max: 1, step: 0.01 }, flip: { name: 'tweeter wires (0 normal, 1 swapped)', unit: '', min: 0, max: 1, step: 1 } }, measure(s) {
  const fc = 1000, late = s.back / 100 / C, y = X.map(f => db(mag(add(mul(lr4(f, fc), turn(-360 * f * s.wait / 1000)), mul(lr4(f, fc, true), turn(-360 * f * late + 180 * s.flip)))))), dip = -Math.min(...y);
  return { ...s, dip, read: [['tweeter arrives later by', (late * 1000).toFixed(2) + ' ms'], ['midranges wait', s.wait.toFixed(2) + ' ms'], ['deepest dip', n1(dip) + ' dB', dip > 0.5]], curves: [{ title: 'both together, dB', x: X, yr: [-24, 6], marks: [{ x: fc, name: 'crossover' }], series: [{ name: '', y }] }] };
} };

// ---- drawings
const box = (x, y, w, h) => r(x, y, w, h, 'air') + p(`M${x} ${y}h${w}v${h}h-${w}z`);
export const parts = art('a horn from the side', 440, 170,
  p('M70 72C190 70 280 58 350 14M70 96C190 98 280 110 350 154') + r(34, 60, 36, 48, 'wood') + p('M70 72v24', 'hotline') + p('M350 14v140', 'thin') + t(52, 126, 'driver', '', 'middle') + lead(70, 72, 104, 36, 'throat, the narrow end', 'hot') + t(358, 88, 'mouth') + t(210, 150, 'the walls between them: the flare', 'dim', 'middle') + p('M84 84h230M306 80l8 4-8 4', 'thin'));
export const bins = art('four bass horns, cut open and seen from the side', 460, 330,
  box(20, 20, 60, 90) + p('M80 48C120 46 150 40 184 20M80 82C120 84 150 90 184 110') + r(74, 48, 8, 34, 'hot') + t(100, 132, 'straight: long, and simple', '', 'middle') +
  box(260, 20, 150, 92) + p('M282 50h96M282 82h96M282 50v32') + r(284, 56, 8, 20, 'hot') + p('M298 66h96v-30H270v0M394 66v30H270', 'thin') + p('M410 20v92', 'hotline') + t(335, 132, 'folded, or W: the path turns back', '', 'middle') +
  box(40, 170, 120, 120) + p('M40 212h66M106 212v46M72 250v40') + r(32, 178, 8, 28, 'hot') + p('M50 192h72v84h-34v-46h-36v46', 'thin') + p('M40 250v40', 'hotline') + t(100, 312, 'scoop: the back of the cone feeds it', '', 'middle') +
  box(270, 170, 140, 120) + p('M410 212L300 222M300 252') + r(362, 212, 26, 8, 'hot') + p('M396 190H284v70h118', 'thin') + p('M410 216v74', 'hotline') + t(340, 312, 'tapped: both sides feed it', '', 'middle'));
export const compression = art('inside a compression driver', 440, 230,
  r(40, 30, 22, 170) + r(62, 30, 96, 34) + r(62, 166, 96, 34) + r(62, 84, 60, 62) + r(140, 64, 18, 20) + r(140, 146, 18, 20) +
  p('M132 76q52 39 0 78', 'hotline') + p('M118 76h24M118 154h24', 'hotline') + r(158, 64, 30, 22) + r(158, 144, 30, 22) + p('M150 88L188 100M160 100L188 107M163 115H188M160 130L188 123M150 142L188 130') + p('M188 86L300 98M188 144L300 132') + p('M300 98v34', 'hotline') +
  lead(150, 92, 220, 40, 'dome, 0.05 mm of metal or plastic', 'hot') + lead(176, 108, 250, 66, 'phase plug: slots of equal length') + lead(130, 154, 210, 196, 'coil in the magnet\'s gap', 'hot') + t(308, 119, 'exit: 1, 1.4 or 2 inch') + t(92, 218, 'magnet and iron', 'dim', 'middle'));
const eye = (x, y, name, s) => t(x + 60, y + 100, name, '', 'middle') + s;
export const mouths = art('horns for high notes, seen from the front', 440, 232,
  eye(10, 6, 'round', `<circle cx="70" cy="50" r="42" class="line"/><circle cx="70" cy="50" r="7" class="hot"/><circle cx="70" cy="50" r="22" class="thin"/>`) +
  eye(155, 6, 'multicell', p('M165 14h100v70h-100zM185 14v70M205 14v70M225 14v70M245 14v70M165 37h100M165 60h100')) +
  eye(300, 6, 'radial', p('M308 30h104v40h-104zM308 30l48 14M412 30l-48 14M308 70l48-14M412 70l-48-14') + r(356, 44, 8, 12, 'hot')) +
  eye(10, 122, 'diffraction slot', p('M20 130h100v74h-100zM20 130l48 16M120 130l-48 16M20 204l48-16M120 204l-48-16') + r(68, 146, 4, 42, 'hot')) +
  eye(155, 122, 'bi-radial', p('M165 130q50 14 100 0q-12 37 0 74q-50-14-100 0q12-37 0-74') + p('M190 146q25 6 50 0q-6 21 0 42q-25-6-50 0q6-21 0-42', 'thin') + r(211, 160, 8, 14, 'hot')) +
  eye(300, 122, 'multi-entry', p('M310 126h100v80h-100zM310 126l44 35M410 126l-44 35M310 206l44-35M410 206l-44-35') + r(356, 162, 8, 8, 'hot') + [[342, 148], [372, 148], [342, 178], [372, 178]].map(([x, y]) => r(x, y, 6, 6, 'hot')).join('') + r(324, 158, 8, 16, 'hot') + r(388, 158, 8, 16, 'hot')));
export const multi = art('a multi-entry horn, cut open and seen from the side', 440, 250,
  p('M84 114L380 14M84 134L380 234') + r(46, 104, 38, 40) + p('M84 114v20', 'hotline') + t(64, 162, 'tweeter', 'hot', 'middle') +
  [[-1, 118, 103], [1, 118, 145]].map(([s, x, y]) => p(`M${x} ${y}l${24} ${s * 8}l${s * 0 - 6} ${s * 22}l-24 ${s * -8}z`, 'line') + p(`M${x + 9} ${y + s * 3}l6 ${s * 2}`, 'hotline')).join('') +
  [[-1, 232, 64], [1, 232, 184]].map(([s, x, y]) => p(`M${x} ${y}l58 ${s * 19.6}l-12 ${s * 34}l-58 ${s * -19.6}z`, 'line') + p(`M${x + 20} ${y + s * 6.8}l14 ${s * 4.7}`, 'hotline')).join('') +
  t(116, 66, 'midrange', '', 'middle') + t(210, 40, 'woofer', '', 'middle') + t(388, 128, 'one mouth') + p('M96 124h260M348 120l8 4-8 4', 'thin') + p('M84 240h50M84 236v8M134 236v8', 'hotline') + t(140, 244, 'this distance matters', 'hot'));
