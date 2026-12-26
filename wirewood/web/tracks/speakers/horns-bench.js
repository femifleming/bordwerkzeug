// The horns chapter's drawings (for step.fig) and slider labs (for step.lab): see bench.js and labs.js for the two shapes.
import { svg } from '../../core/fig.js';
import { h } from '../../core/ww.js';
import * as H from './horns.js';
import { C, RHO, drivers, derive, freqs, mag } from './model.js';

const sheet = (host, name, W, Hh, ...kids) => host.append(h('figure', { class: 'fig' }, h('figcaption', {}, name), h('div', { class: 'fig-box' }, svg('svg', { viewBox: `0 0 ${W} ${Hh}`, class: 'speakers-draw', role: 'img', 'aria-label': name }, kids))));
const line = (x1, y1, x2, y2, c = 'line') => svg('line', { x1, y1, x2, y2, class: c });
const word = (x, y, t, c = '', a = 'start') => svg('text', { x, y, class: c, 'text-anchor': a }, t);
const path = (pts, c = 'line') => svg('path', { d: 'M' + pts.map(p => p.map(v => +v.toFixed(1)).join(' ')).join('L'), class: c });

/** horns cut open along the middle, all to one scale: list of [name, radius(x), length] */
export const profiles = (name, list) => host => {
  const long = Math.max(...list.map(l => l[2])), wide = Math.max(...list.map(l => l[1](l[2]))), k = Math.min(300 / long, 62 / wide), row = wide * k * 2 + 20;
  sheet(host, name, 460, row * list.length + 6, list.map(([n, r, len], i) => {
    const mid = row * (i + 0.5) + 3, xs = Array.from({ length: 61 }, (_, j) => len * j / 60), side = s => xs.map(x => [110 + x * k, mid + s * r(x) * k]);
    return [path([...side(-1), ...side(1).reverse()], 'air'), path(side(-1)), path(side(1)), line(110, mid - r(0) * k, 110, mid + r(0) * k, 'hotline'), word(4, mid + 4, n), word(118 + len * k, mid + 4, Math.round(len * 100) + ' cm', 'dim')];
  }));
};
/** the four places a horn can stand, seen from the side or above, with the mirrored mouths */
export const places = host => {
  const one = (x, name, note, walls, seen) => [svg('rect', { x, y: 24, width: 96, height: 96, class: 'thin' }), ...walls, ...seen.map(([a, b, real]) => svg('rect', { x: x + 48 + a * 20 - 6, y: 72 + b * 20 - 6, width: 12, height: 12, class: real ? 'hot' : 'thin' })), word(x, 16, name), word(x, 136, note, 'dim')];
  const wall = (x, up) => up ? line(x + 48, 24, x + 48, 120) : line(x, 72, x + 96, 72);
  sheet(host, 'solid: the mouth. outlined: its mirror images in floor and walls', 460, 144,
    one(6, 'in the open', '1 mouth', [], [[0, 0, true]]), one(122, 'on the floor', '2 mouths', [wall(122)], [[0, -0.5, true], [0, 0.5]]),
    one(238, 'floor and wall', '4 mouths', [wall(238), wall(238, true)], [[0.5, -0.5, true], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]),
    one(354, 'corner, floor', '4, and 4 below', [wall(354), wall(354, true)], [[0.5, -0.5, true], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]));
};
/** a horn folded twice inside a box, cut open */
export const folded = host => sheet(host, 'a bass horn folded twice, one side panel taken off', 460, 214,
  svg('rect', { x: 60, y: 12, width: 340, height: 190, class: 'air' }), path([[60, 12], [400, 12], [400, 110]]), path([[60, 12], [60, 202], [400, 202]]),
  path([[60, 48], [348, 56]]), path([[400, 110], [122, 100]]),
  path([[372, 12], [400, 40]], 'hotline'), path([[400, 82], [372, 109]], 'hotline'), path([[60, 72], [84, 49]], 'hotline'), path([[60, 172], [90, 202]], 'hotline'),
  path([[70, 30], [372, 34], [378, 82], [90, 76], [88, 150], [430, 156]], 'thin'),
  svg('rect', { x: 52, y: 20, width: 8, height: 22, class: 'hot' }), word(48, 34, 'cone', '', 'end'), word(406, 182, 'mouth'), word(200, 25, 'first leg', 'dim', 'middle'), word(220, 95, 'second', 'dim', 'middle'), word(230, 180, 'third', 'dim', 'middle'));
/** a back-loaded horn and a tapped one */
export const rear = host => sheet(host, 'left: the back of the cone feeds the horn. right: both sides do', 460, 166,
  path([[130, 70], [130, 150], [20, 150], [20, 20], [130, 20]]), path([[20, 70], [60, 70]]), path([[60, 34], [60, 150]]), path([[88, 20], [88, 124]]), svg('rect', { x: 12, y: 30, width: 8, height: 32, class: 'hot' }),
  path([[38, 46], [48, 27], [74, 27], [74, 137], [109, 137], [109, 45], [144, 45]], 'thin'), word(4, 14, 'cone'), word(136, 64, 'mouth'), word(4, 164, 'the chamber is behind the cone', 'dim'),
  path([[440, 50], [440, 24], [260, 24], [260, 140], [440, 140]]), path([[440, 50], [300, 62]]), svg('rect', { x: 396, y: 49, width: 26, height: 9, class: 'hot' }),
  path([[430, 37], [280, 42], [280, 104], [452, 100]], 'thin'), word(440, 14, 'closed throat', 'dim', 'end'), word(290, 86, 'cone, both sides used', 'dim'), word(440, 158, 'mouth', '', 'end'));

// ---- labs
const n1 = v => isFinite(v) ? v.toFixed(Math.abs(v) < 10 ? 1 : 0) : 'none', spread = a => 10 * Math.log10(Math.max(...a) / Math.min(...a));
const F = freqs(30, 600, 150), rc = RHO * C;
const PLACES = ['in the open', 'on the floor', 'floor and wall', 'corner'];
const place = { name: 'place (0 open, 1 floor, 2 wall, 3 corner)', unit: '', min: 0, max: 3, step: 1 };

export const flareLab = { knobs: { t: { name: 'T', unit: '', min: 0.1, max: 5, log: true } }, measure(s) {
  const f = freqs(1.001, 12, 1500), r = f.map(v => H.hypexZ(v, 1, s.t)[0]), start = f[r.findIndex(v => v >= 0.9)], peak = Math.max(...r);
  let stay = 0; for (let u = 0.005; u < 30; u += 0.01) stay += 0.01 / (Math.cosh(u) + s.t * Math.sinh(u));     // how long the pressure stays high; 1 for T = 1
  const x = freqs(0.7, 10, 160);
  return { ...s, start, peak, stay, read: [['90 % from', n1(start) + ' × cutoff', !(start < 1.2)], ['highest', Math.round(peak * 100) + ' %', peak > 1.1], ['air distortion', '× ' + stay.toFixed(2)]],
    curves: [{ title: 'throat resistance, share of a pipe (60 Hz cutoff)', x: x.map(v => v * 60), yr: [0, 1.8], series: [{ name: 'this T', y: x.map(v => H.hypexZ(v, 1, s.t)[0]) }, { name: 'T = 1', dash: true, y: x.map(v => H.expoZ(v, 1)[0]) }] }] };
} };

export const mouthLab = { knobs: { fc: { name: 'cutoff of the flare', unit: 'Hz', min: 30, max: 120, step: 1 }, sm: { name: 'mouth', unit: 'm²', min: 0.05, max: 3, log: true }, place }, measure(s) {
  const st = 0.02, parts = 2 ** s.place, len = H.hornLength(st, s.sm, s.fc), area = H.expo(st, s.fc), r = f => H.walk(area, len, H.mouthZ(f, s.sm, parts), f, 80).z[0] * st / rc;
  const ripple = spread(freqs(1.3 * s.fc, 6 * s.fc, 90).map(r));
  return { ...s, len, ripple, litres: H.volume(area, len) * 1000, read: [['stands', PLACES[s.place]], ['length', len.toFixed(2) + ' m'], ['air inside', Math.round(H.volume(area, len) * 1000) + ' L'], ['ripple', n1(ripple) + ' dB', ripple > 4]],
    curves: [{ title: 'throat resistance, share of a pipe', x: F, yr: [0, 3], marks: [{ x: s.fc, name: 'cutoff' }], series: [{ name: 'this horn', y: F.map(r) }, { name: 'endless', dash: true, y: F.map(f => H.expoZ(f, s.fc)[0]) }] }] };
} };

/** the crane on a front horn */
export const driveLab = { knobs: { fc: { name: 'cutoff of the flare', unit: 'Hz', min: 40, max: 100, step: 1 }, st: { name: 'throat', unit: 'cm²', min: 60, max: 530, log: true }, sm: { name: 'mouth', unit: 'm²', min: 0.08, max: 1.5, log: true }, vb: { name: 'back box', unit: 'L', min: 8, max: 200, log: true }, vc: { name: 'chamber at the throat', unit: 'L', min: 0.2, max: 12, log: true }, place }, measure(s) {
  const d = derive(drivers.crane), st = s.st / 1e4, area = H.expo(st, s.fc), len = H.hornLength(st, s.sm, s.fc), h = { area, len, sm: s.sm, parts: 2 ** s.place, n: 70 }, o = { vb: s.vb / 1000, vc: s.vc / 1000 };
  const at = F.map(f => H.frontHorn(d, f, h, o)), band = at.filter((_, i) => F[i] >= 100 && F[i] <= 250).map(q => q.spl), level = band.reduce((a, b) => a + b) / band.length;
  const lo = F.find((f, i) => at[i].spl >= level - 6), hi = F.filter((f, i) => at[i].spl >= level - 6).pop(), use = at.filter((_, i) => F[i] >= 80 && F[i] <= 300).map(q => q.spl), ripple = (Math.max(...use) - Math.min(...use)) / 2;
  const x = Math.max(...at.map((q, i) => F[i] >= lo ? q.x * 1000 * 10 : 0)), litres = H.volume(area, len) * 1000 + s.vb;
  return { ...s, len, level, lo, hi, x, ripple, litres, read: [['reaches', `${n1(lo)} to ${n1(hi)} Hz`], ['level', n1(level) + ' dB'], ['80 to 300 Hz', '± ' + n1(ripple) + ' dB', ripple > 2.5], ['length', len.toFixed(2) + ' m'], ['air in all', Math.round(litres) + ' L'], ['cone travel, 100 W', n1(x) + ' mm', x > d.xmax * 1000]],
    curves: [{ title: 'level at 1 m for 2.83 V, dB', x: F, yr: [84, 120], marks: [{ x: s.fc, name: 'cutoff' }], limit: { y: level - 6, name: '-6 dB' }, series: [{ name: '', y: at.map(q => q.spl) }] }, { title: 'impedance, ohms', x: F, series: [{ name: '', y: at.map(q => mag(q.z)) }] }] };
} };

/** a small full-range driver, made up, with a horn behind it */
export const robin = { fs: 80, qes: 0.3, qms: 4, vas: 0.006, re: 6.5, le: 0.05e-3, sd: 0.005, xmax: 0.0015 };
export const rearLab = { knobs: { vc: { name: 'chamber', unit: 'L', min: 0.3, max: 15, log: true }, len: { name: 'length', unit: 'm', min: 1, max: 3, step: 0.05 }, st: { name: 'throat', unit: 'cm²', min: 20, max: 100, log: true } }, measure(s) {
  const X = freqs(30, 1500, 200), d = derive(robin), area = H.expo(s.st / 1e4, 45), sm = area(s.len), at = X.map(f => H.backHorn(d, f, { area, len: s.len, sm, parts: 4, n: 60 }, { vc: s.vc / 1000 }));
  const part = (lo, hi, k) => at.filter((_, i) => X[i] >= lo && X[i] <= hi).map(q => q[k]), cone = part(400, 1200, 'cone').reduce((a, b) => a + b) / part(400, 1200, 'cone').length;
  const mid = Math.min(...part(400, 1200, 'spl')) - cone, midUp = Math.max(...part(400, 1200, 'spl')) - cone, lo = X.find((f, i) => at[i].spl >= cone - 6), gap = Math.min(...part(lo, 400, 'spl')) - cone;
  return { ...s, sm, mid, midUp, lo, gap, read: [['mouth', Math.round(sm * 1e4) + ' cm²'], ['bass from', n1(lo) + ' Hz'], ['above 400 Hz, over the cone', '+' + n1(midUp) + ' dB', midUp > 4], ['deepest dip below 400 Hz', n1(gap) + ' dB', gap < -14]],
    curves: [{ title: 'level at 1 m, dB', x: X, yr: [60, 112], series: [{ name: 'together', y: at.map(q => q.spl) }, { name: 'cone', dash: true, y: at.map(q => q.cone) }, { name: 'mouth', dash: true, y: at.map(q => q.horn) }] }] };
} };
