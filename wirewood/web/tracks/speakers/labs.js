// The slider labs: pure. A lab is { knobs: { key: { name, unit, min, max, step, log } }, measure(state) -> { read, curves, ...numbers } }.
//   read    [[label, text, bad?], ...]             the row of numbers
//   curves  [{ title, x, series: [{ name, y, dash }], yr: [lo, hi], limit: { y, name }, marks: [{ x, name }] }]    x is a frequency
import * as M from './model.js';
import { shapeLab, easyLab, beamLab, lobeLab, entryLab, tapLab, joinLab, planLab } from './multi.js';
const n1 = v => isFinite(v) ? v.toFixed(Math.abs(v) < 10 ? 1 : 0) : 'none', max = a => Math.max(...a);
const F = M.freqs(15, 500, 160), T = M.freqs(150, 20000, 180);

/** a driver in a sealed or vented box, from litres, hertz, millimetres and watts */
function box(s) {
  const d = M.derive(M.drivers[s.driver || 'wren']), vb = s.vb / 1000, volts = Math.sqrt(s.watts * 8), vented = !!s.fb;
  const sp = vented ? (s.ports || 1) * Math.PI * (s.port / 2000) ** 2 : 0;
  const o = { vb, fb: s.fb || 0, sp, volts, ql: s.ql || Infinity }, a = F.map(f => M.boxAt(d, f, o)), f3 = M.f3(d, o);
  const play = F.map((f, i) => f >= (s.from || 20) ? a[i].x * 1000 : 0), x = max(play), speed = max(a.map((q, i) => F[i] >= (s.from || 20) ? q.port : 0));
  const top = max(F.map(f => M.boxAt(d, f, { ...o, le: false }).spl)) - M.plateau(d, volts);
  const { qtc, fc } = M.sealed(d, vb), len = vented ? M.portLength(vb, s.fb, s.port / 1000, s.ports || 1) * 100 : 0;
  return { ...s, f3, qtc, fc, x, speed, peak: top, len, spl: M.plateau(d, volts), xmax: d.xmax * 1000,
    read: [['-3 dB at', n1(f3) + ' Hz'], vented ? ['port length', n1(len) + ' cm', len < 2 || len > 45] : ['Qtc', qtc.toFixed(2)], vented ? ['port air', n1(speed) + ' m/s', speed > 17] : ['fc', n1(fc) + ' Hz'],
      ['peak above flat', n1(Math.max(0, top)) + ' dB'], ['cone travel', x.toFixed(1) + ' mm', x > d.xmax * 1000], ['level at 1 m', n1(M.plateau(d, volts)) + ' dB']],
    curves: [{ title: 'level at 1 m, dB', x: F, yr: [Math.floor(M.plateau(d, volts) / 6) * 6 - 24, Math.floor(M.plateau(d, volts) / 6) * 6 + 12], series: [{ name: 'level', y: a.map(q => q.spl) }], marks: [{ x: f3, name: '-3 dB' }] },
      { title: 'impedance, ohms', x: F, series: [{ name: '', y: a.map(q => M.mag(q.z)) }] },
      { title: 'cone travel one way, mm', x: F, yr: [0, d.xmax * 2000], limit: { y: d.xmax * 1000, name: 'Xmax' }, series: [{ name: '', y: a.map(q => q.x * 1000) }] },
      vented ? { title: 'air speed in the port, m/s', x: F, yr: [0, 40], limit: { y: 17, name: '17 m/s' }, series: [{ name: '', y: a.map(q => q.port) }] } : null].filter(Boolean) };
}

/** a wren and a finch with second-order parts, on axis at 1 m */
export function twoWay(s) {
  const { wren, finch } = M.drivers, vb = 0.0116, ohm = 1e-3, mic = 1e-6;
  const wp = [['series', { l: s.l1 * ohm, r: 0.3 }], ['shunt', { c: s.c1 * mic }]], tp = [['series', { c: s.c2 * mic, r: s.pad || 0 }], ['shunt', { l: s.l2 * ohm, r: 0.2 }]];
  const w = T.map(f => M.way(wren, wp, f, { box: { vb }, late: s.late / 1000 })), t = T.map(f => M.way(finch, tp, f, { flip: s.flip > 0.5 }));
  const sum = T.map((f, i) => M.db(M.mag(M.add(w[i].p, t[i].p)) / 2e-5)), wrong = T.map((f, i) => M.db(M.mag(M.sub(w[i].p, t[i].p)) / 2e-5)), z = T.map((f, i) => M.mag(M.parallel(w[i].z, t[i].z)));
  const inBand = (y, lo, hi) => y.filter((_, i) => T[i] >= lo && T[i] <= hi);
  const band = inBand(sum, 300, 12000), cross = T.find((f, i) => f > 400 && t[i].spl > w[i].spl) || NaN, k = T.indexOf(cross);
  const ripple = (max(band) - Math.min(...band)) / 2, zmin = Math.min(...z), hold = k > 0 ? wrong[k] - sum[k] : 0;
  return { ...s, cross, ripple, zmin, notch: -hold, read: [['they cross at', n1(cross) + ' Hz'], ['300 Hz to 12 kHz', '± ' + n1(ripple) + ' dB', ripple > 3], ['lowest impedance', n1(zmin) + ' ohm', zmin < 3.2], ['other polarity there', (hold > 0 ? '+' : '') + n1(hold) + ' dB']],
    curves: [{ title: 'level at 1 m, dB', x: T, yr: [60, 102], series: [{ name: 'woofer', y: w.map(q => q.spl) }, { name: 'tweeter', y: t.map(q => q.spl) }, { name: 'together', y: sum }, { name: 'one turned round', y: wrong, dash: true }], marks: [{ x: cross, name: 'cross' }] },
      { title: 'impedance, ohms', x: T, yr: [0, 40], series: [{ name: '', y: z }], limit: { y: 3.2, name: '3.2 ohm' } }] };
}

export const LABS = {
  shape: shapeLab, easy: easyLab, beam: beamLab, lobe: lobeLab, entry: entryLab, tap: tapLab, join: joinLab, plan: planLab,
  sealed: { measure: box, knobs: { vb: { name: 'box', unit: 'L', min: 3, max: 80, log: true }, watts: { name: 'power', unit: 'W', min: 1, max: 100, log: true } } },
  vented: { measure: box, knobs: { vb: { name: 'box', unit: 'L', min: 5, max: 120, log: true }, fb: { name: 'tuning', unit: 'Hz', min: 20, max: 80, step: 0.5 }, port: { name: 'port across', unit: 'mm', min: 25, max: 200, step: 1 }, watts: { name: 'power', unit: 'W', min: 1, max: 400, log: true } } },
  twoWay: { measure: twoWay, knobs: { l1: { name: 'woofer coil', unit: 'mH', min: 0.1, max: 4, log: true }, c1: { name: 'woofer cap', unit: 'µF', min: 1, max: 60, log: true }, c2: { name: 'tweeter cap', unit: 'µF', min: 1, max: 40, log: true }, l2: { name: 'tweeter coil', unit: 'mH', min: 0.05, max: 3, log: true }, pad: { name: 'tweeter resistor', unit: 'ohm', min: 0, max: 12, step: 0.1 }, late: { name: 'woofer sits back', unit: 'mm', min: 0, max: 60, step: 1 }, flip: { name: 'tweeter turned round', unit: '', min: 0, max: 1, step: 1 } } },
};
/** the state a lab shows: what step.lab.at says, changed by `now` */
export const labState = (lab, now = {}) => { const m = typeof lab.model === 'string' ? LABS[lab.model] : lab.model; return m.measure({ ...lab.at, ...now }); };
