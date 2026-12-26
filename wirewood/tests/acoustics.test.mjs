// node tests/acoustics.test.mjs : the reference maths, then every step and puzzle: its solution passes its own check,
// its starting point doesn't, a wrong answer never throws, and the text keeps the house rules.
import assert from 'node:assert/strict';
import * as A from '../web/tracks/acoustics/air.js';
import { runAir } from '../web/tracks/acoustics/run.js';
import { PICS } from '../web/tracks/acoustics/pics.js';
import track from '../web/tracks/acoustics/track.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

t('air', () => { near(A.speed(20), 343.4, 0.1); near(A.spl(1), 93.98, 0.01); near(A.addDb([60, 60]), 63.01, 0.01); near(A.dba(1000), 0, 0.01); near(A.dba(63), -26.2, 0.1); near(A.safeHours(100), 0.25, 1e-9); near(A.dose([[85, 8]]), 100, 1e-9); });
t('rooms', () => {
  near(A.modeHz([1, 0, 0], [3.43, 3, 2.5]), 50, 1e-9); assert.equal(A.images([1, 1, 1], [5, 4, 3], 2).length, 25);
  const m = A.modes([6, 4.2, 2.7], 100); near(m[0], 28.58, 0.01); assert.equal(m.length, 16);
  assert.ok(A.eyring(100, 130, 0.5) < A.sabine(100, 65)); near(A.eyring(100, 130, 0.01), A.sabine(100, 1.3), 0.1);
  near(A.fallTime(A.decay(A.fakeRoom(1.2, 8000, 2)), 8000, -5, -25), 1.2, 0.06);
});
t('machines', () => {
  near(A.J1(1.8412), 0.5819, 1e-3); near(A.piston(2.215, 90), 0.5, 1e-3); near(A.rowGain(1000, 0.1, A.steer(8, 0.1, 30), 30), 1, 1e-9);
  near(A.gradient(60, 1, 1 / A.C, 180), 0, 1e-9); near(A.dipole(171.5, 1, 0), 2, 1e-9); near(A.dipole(100, 1, 90), 0, 1e-9);
});
t('the grid keeps its energy and moves at the right speed', () => {
  const W = 200, H = 1; let p = new Float64Array(W), o = new Float64Array(W); for (let i = 0; i < W; i++) o[i] = p[i] = Math.exp(-(((i - 40) / 5) ** 2));
  for (let k = 0; k < 160; k++) { const q = A.waveStep(p, o, W, H, 0.25); o = p; p = q; }
  near(p.indexOf(Math.max(...p.slice(60))), 120, 2);
});

const steps = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s, l])), ...(track.puzzles || []).map(p => [p.id, p, p])];
for (const [where, s] of steps) {
  const start = s.pic ? { ...Object.fromEntries(PICS[s.pic].controls.map(c => [c.name, c.value])), ...s.start } : null;
  t(where, () => {
    if (s.quiz) { assert.ok(s.quiz.options.length >= 3 && s.quiz.options[s.quiz.answer] && s.quiz.why, 'quiz'); for (const k of s.quiz.options.keys()) assert.equal(!!s.quiz.wrong[k], k !== s.quiz.answer, 'wrong ' + k); }
    if (s.check) {
      assert.ok(s.solution !== undefined && (s.hints || []).length, 'needs a solution and a hint');
      const go = v => (s.pic ? PICS[s.pic].state({ ...start, ...v }) : runAir(v)), t0 = cpu(), r = go(s.solution);
      assert.equal(s.check(r), true, r.error); assert.ok(cpu() - t0 < 2500, 'slow: ' + (cpu() - t0));
      const v = s.check(go(s.pic ? {} : s.code)); assert.equal(typeof v, 'string', 'the starting point passes'); assert.ok(v.length > 8 && !/undefined is not|NaN\./.test(v), v);
      if (!s.pic) { const e = s.check(runAir('let x = 1\n')); assert.equal(typeof e, 'string'); assert.equal(typeof s.check(runAir('let = (')), 'string'); assert.ok(runAir(s.code).ok || s.broken, 'the starter stops: ' + runAir(s.code).error); }
    }
    const text = JSON.stringify(s, (k, v) => typeof v === 'function' ? undefined : v); assert.ok(!/[\u2014\u2013]/.test(text), 'a dash'); assert.ok(!/\/Users\//.test(text));
    for (const c of [s.code, s.solution]) if (typeof c === 'string') for (const l of c.split('\n')) assert.ok(l.length <= 62, `long line (${l.length}): ${l}`);
  });
}
t('the shape of the module', () => {
  const ids = [...track.lessons, ...(track.puzzles || [])].map(l => l.id); assert.equal(new Set(ids).size, ids.length);
  for (const l of track.lessons) { assert.ok(l.steps.length >= 4 && l.steps.length <= 7, l.id); assert.equal(l.title, l.title.toLowerCase()); }
});
console.log(`acoustics: ${n} passed, ${track.lessons.length} lessons, ${steps.length} steps and puzzles`);
