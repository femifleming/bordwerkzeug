import assert from 'node:assert';
import { hornLessons, hornPuzzles } from '../web/tracks/speakers/lessons-horns.js';
import { hornTypes } from '../web/tracks/speakers/lessons-horntypes.js';
import { runCalc } from '../web/tracks/speakers/calc.js';
import { labState } from '../web/tracks/speakers/labs.js';
import * as H from '../web/tracks/speakers/horns.js';
import { C, RHO, mag, sub, drivers, derive, freqs, arg } from '../web/tracks/speakers/model.js';
const near = (a, b, pct, what) => assert(Math.abs(a - b) <= Math.abs(b) * pct / 100 + 1e-12, `${what}: ${a}, wanted ${b}`);
const zNear = (a, b, pct, what) => assert(mag(sub(a, b)) <= mag(b) * pct / 100, `${what}: ${a}, wanted ${b}`);
const rc = RHO * C, st = 0.02, fc = 60;

// cutoff: m = 4 pi fc / c, and the area grows by e in 1 / m
near(H.flare(100), 3.6637, 0.01, 'flare for 100 Hz'); near(H.expo(st, fc)(1 / H.flare(fc)) / st, Math.E, 0.001, 'one e');
near(H.hornLength(st, 1, fc), Math.log(50) / H.flare(fc), 1e-6, 'exponential length');
for (const t of [0.4, 1, 2.5]) near(H.hypex(st, fc, t)(H.hornLength(st, 1, fc, t)), 1, 1e-6, 'hypex length, t ' + t);
near(H.volume(H.expo(st, fc), 1), (H.expo(st, fc)(1) - st) / H.flare(fc), 0.01, 'exponential volume');
// endless exponential horn: r = sqrt(1 - (fc/f)^2), x = fc/f; only reactance below cutoff; hypex with t = 1 is the same horn
near(H.expoZ(120, 60)[0], Math.sqrt(3) / 2, 1e-6, 'r at 2 fc'); near(H.expoZ(120, 60)[1], 0.5, 1e-6, 'x at 2 fc'); assert.strictEqual(H.expoZ(50, 60)[0], 0);
for (const f of [30, 55, 70, 200]) zNear(H.hypexZ(f, 60, 1), H.expoZ(f, 60), 1e-6, 'hypex t 1 at ' + f);
// the row of pipes, closed with the endless horn's own impedance, must give the endless horn's impedance back
const long = 1.2;
for (const f of [30, 70, 120, 400]) { const s = H.expo(st, fc)(long), end = H.expoZ(f, fc).map(v => v * rc / s); zNear(H.walk(H.expo(st, fc), long, end, f, 400).z, H.expoZ(f, fc).map(v => v * rc / st), 0.2, 'endless exponential by pipes at ' + f); }
{ const x0 = 0.3, area = x => st * ((x0 + x) / x0) ** 2, f = 150; zNear(H.walk(area, 1, H.coneZ(f, x0 + 1).map(v => v * rc / area(1)), f, 800).z, H.coneZ(f, x0).map(v => v * rc / st), 0.3, 'endless cone by pipes'); }
for (const t of [0.5, 0.8, 3]) { // a hypex horn cut off far away is again a horn: take a very long one with a little of its end wrong
  const f = 150, L = 9, a = H.hypex(st, fc, t), end = H.expoZ(f, fc).map(v => v * rc / a(L)); zNear(H.walk(a, L, end, f, 3000).z, H.hypexZ(f, fc, t).map(v => v * rc / st), 0.5, 'endless hypex by pipes, t ' + t); }
// a finite exponential horn with a real mouth: the textbook closed form
for (const sm of [0.2, 0.6]) for (const f of [70, 100, 163, 300, 700]) { const zm = H.mouthZ(f, sm, 2); zNear(H.walk(H.expo(st, fc), H.hornLength(st, sm, fc), zm, f, 300).z, H.finiteExpoZ(st, sm, fc, zm, f), 0.5, `finite horn, mouth ${sm}, at ${f}`); }
// power is kept: what goes in at the throat comes out at the mouth
{ const zm = H.mouthZ(140, 0.5, 4), w = H.walk(H.expo(st, fc), 1.5, zm, 140); near(mag(w.u) ** 2 * zm[0], w.z[0], 0.01, 'power in = power out'); }
// piston in a wall: r -> (ka)^2 / 2 and x -> 8 ka / 3 pi when small, r = 1 - J1(2ka)/ka (tables: J1(2) = 0.576725, Struve H1(2) = 0.646764)
near(H.pistonZ(0.05)[0], 0.00125, 0.2, 'small piston r'); near(H.pistonZ(0.05)[1], 8 * 0.05 / (3 * Math.PI), 0.2, 'small piston x');
near(H.pistonZ(1)[0], 0.423275, 0.001, 'piston r at 1'); near(H.pistonZ(1)[1], 0.646764, 0.001, 'piston x at 1');
// mouth: rim of one wavelength
near(2 * Math.sqrt(Math.PI * H.mouthArea(100)), C / 100, 1e-6, 'full mouth'); near(H.mouthArea(50, 8), 0.4681, 0.1, 'eighth of a 50 Hz mouth');
// tractrix: length formula a ln((a + sqrt(a2 - r2)) / r) - sqrt(a2 - r2); every tangent reaches the axis a distance a on
{ const a = C / (2 * Math.PI * 300), T = H.tractrix(0.0125, a); near(T.radius(0), 0.0125, 0.001, 'throat'); near(T.radius(T.len), a, 0.1, 'mouth');
  near(T.len, a * Math.acosh(a / 0.0125) - Math.sqrt(a * a - 0.0125 ** 2), 1e-6, 'tractrix length');
  for (const x of [0.05, 0.2]) { const d = 1e-5, s = (T.radius(x + d) - T.radius(x - d)) / (2 * d), r = T.radius(x); near(r / s * Math.sqrt(1 + s * s), a, 0.1, 'tangent length'); }
  assert(T.len < H.hornLength(Math.PI * 0.0125 ** 2, Math.PI * a * a, 300), 'tractrix is the shorter'); }
// the driver: at the best throat a plain resistance load comes back to the coil as Re; the back box cancels the throat reactance at every frequency
{ const d = derive(drivers.crane), s = H.bestThroat(d); near(d.bl ** 2 / (rc * d.sd ** 2 / s), d.re, 0.01, 'coil sees Re');
  const vb = H.backBox(d, s, 60); for (const f of [70, 300]) near(rc * C / (2 * Math.PI * f) * (1 / vb + 1 / d.vas), H.expoZ(f, 60)[1] * rc / s, 0.01, 'annulled at ' + f);
  for (const f of freqs(20, 1000, 60)) { const o = H.frontHorn(d, f, { area: H.expo(s, 60), len: 2, sm: H.expo(s, 60)(2), parts: 4 }, { vb: 0.03, vc: 0.002 }); assert(o.eff > 0 && o.eff < 1, 'no free energy at ' + f); } }
near(H.qOf(180, 180), 2, 1e-6, 'Q of half of space'); near(H.di(H.qOf(90, 40)), 11, 1.5, 'DI of 90 by 40'); near(H.airDistortion(600, 60, 100), 1.23, 2, 'air distortion');
// every step: the solution passes, the starting code and empty code don't
let n = 0;
for (const l of [...hornTypes, ...hornLessons, ...hornPuzzles.map(p => ({ id: 'puzzle ' + p.id, bench: p.bench, steps: [p] }))]) for (const [i, st] of l.steps.entries()) {
  const bench = st.bench ?? l.bench, at = `${l.id} step ${i + 1}`;
  for (const line of (st.code || '').split('\n').concat(typeof st.solution === 'string' ? st.solution.split('\n') : [])) assert(line.length <= 64, `${at}: a line of ${line.length}: ${line}`);
  if (st.quiz) { assert(st.quiz.why && st.quiz.wrong, at + ': quiz text'); st.quiz.options.forEach((_, k) => assert(k === st.quiz.answer || st.quiz.wrong[k], `${at}: no text for wrong option ${k}`)); }
  if (!st.check || !['calc', 'lab'].includes(bench)) continue;
  const run = v => bench === 'calc' ? runCalc(v, st) : labState(st.lab, v);
  assert(st.solution !== undefined, at + ': no solution'); assert((st.hints || []).length, at + ': no hints');
  const good = st.check(run(st.solution)); assert.strictEqual(good, true, `${at}: ${good}`);
  const start = st.check(run(bench === 'calc' ? st.code : {})); assert.strictEqual(typeof start, 'string', at + ': the starting state passes');
  if (bench === 'calc') assert.strictEqual(typeof st.check(run('')), 'string', at + ': empty code passes');
  n++;
}
console.log(`speakers-horns: ok (${hornTypes.length + hornLessons.length} lessons, ${n} solved steps)`);
