import assert from 'node:assert';
import * as M from '../web/tracks/speakers/model.js';
import { runCalc } from '../web/tracks/speakers/calc.js';
import { labState } from '../web/tracks/speakers/labs.js';
import track from '../web/tracks/speakers/track.js';
const { wren } = M.drivers, near = (a, b, pct, what) => assert(Math.abs(a - b) <= Math.abs(b) * pct / 100, `${what}: ${a}, wanted ${b}`);

// a sealed box at Qtc 0.707 is a second-order Butterworth: 3 dB down exactly at fc, no peak
const vb = wren.vas / ((Math.SQRT1_2 / M.derive(wren).qts) ** 2 - 1), s = M.sealed(wren, vb);
near(s.qtc, Math.SQRT1_2, 0.01, 'Qtc'); near(M.f3(wren, { vb }), s.fc, 0.3, 'sealed f3');
for (const f of [20, 50, 100, 400]) near(10 ** ((M.boxAt(wren, f, { vb, le: false }).spl - M.plateau(wren)) / 20), (f / s.fc) ** 2 / Math.sqrt(1 + (f / s.fc) ** 4), 0.5, 'B2 at ' + f);
// a vented box with Qts 0.383, Vas/Vb = 1.414 and fb = fs is the fourth-order Butterworth (B4, no losses)
const o = { vb: wren.vas / Math.SQRT2, fb: wren.fs, le: false };
near(M.derive(wren).qts, 0.3827, 0.2, 'Qts');
for (const f of [25, 38, 60, 200]) near(10 ** ((M.boxAt(wren, f, o).spl - M.plateau(wren)) / 20), (f / 38) ** 4 / Math.sqrt(1 + (f / 38) ** 8), 1, 'B4 at ' + f);
near(M.f3(wren, o), 38, 0.5, 'B4 f3');
assert(M.boxAt(wren, 38, o).x < M.boxAt(wren, 60, o).x, 'the cone nearly rests at the tuning');
near(M.mag(M.boxAt(wren, wren.fs, { le: false }).z), wren.re * (1 + wren.qms / wren.qes), 0.1, 'impedance peak');
// Linkwitz-Riley: two Butterworths in a row, low and high in phase, add up to 1 everywhere
for (const f of [200, 2000, 9000]) { const l = M.lowpass2(f, 2000, Math.SQRT1_2), h = M.mul(l, [-((f / 2000) ** 2), 0]); near(M.mag(M.add(M.mul(l, l), M.mul(h, h))), 1, 0.01, 'LR4 at ' + f); }
// ladder against the textbook: 8 ohm, second-order Butterworth
near(M.mag(M.ladder([['series', { l: Math.SQRT2 * 8 / (2 * Math.PI * 2000) }], ['shunt', { c: 1 / (2 * Math.PI * 2000 * 8 * Math.SQRT2) }]], [8, 0], 2000).h), Math.SQRT1_2, 0.01, 'ladder');
near(M.mag(M.edges(20, 0.3, 0.5)), 0.5, 2, 'a small box in the bass'); near(M.mag(M.baffleStep(115 / 0.3, 0.3)), Math.SQRT1_2, 0.1, 'baffle step');

let n = 0;
const mine = l => !l.id.includes('horns');       // tests/speakers-horns.test.mjs looks after those
for (const l of [...track.lessons.filter(mine), ...(track.puzzles || []).filter(mine).map(p => ({ id: 'puzzle ' + p.id, bench: p.bench, steps: [p] }))]) for (const [i, st] of l.steps.entries()) {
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
const ids = track.lessons.map(l => l.id); assert.strictEqual(new Set(ids).size, ids.length, 'ids');
console.log(`speakers: ok (${track.lessons.filter(mine).length} lessons without the horns, ${n} solved steps)`);
