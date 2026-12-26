import assert from 'node:assert';
import * as S from '../web/tracks/amps/sim.js';
import { runAmp, dialState } from '../web/tracks/amps/run.js';
import track from '../web/tracks/amps/track.js';
const near = (a, b, pct, what) => assert(Math.abs(a - b) <= Math.abs(b) * pct / 100, `${what}: ${a}, wanted ${b}`);

// the measuring tools against waves whose answer is known
near(S.rms(S.sine(10)), 7.0711, 0.01, 'rms'); assert(S.thd(S.sine()) < 1e-9, 'a sine has no distortion');
near(S.thd(S.sine(1, 4096).map(Math.sign)), 47.7, 1.5, 'square wave THD to harmonic 40 (48.3 with all of them)');
// tubes against their data sheets: [tube, plate, grid, screen, mA, gm mA/V, tolerance %]
for (const [n, p, g, s, ma, gm, tol] of [['12AX7', 250, -2, undefined, 1.2, 1.6, 22], ['12AU7', 250, -8.5, undefined, 10.5, 2.2, 14], ['300B', 300, -61, undefined, 62, 5.3, 3], ['300B', 350, -74, undefined, 60, 5, 3], ['6V6', 250, -12.5, 250, 45, 4.1, 1], ['EL34', 250, -13.5, 250, 100, 12.5, 4]]) {
  near(S.tube(n, p, g, s) * 1000, ma, tol, n + ' current'); near(S.smallSignal(n, p, g, s).gm * 1000, gm, tol, n + ' gm'); }
// Western Electric's sheet for the 300B, 350 V, 4000 ohm: 60 to 77 mA, 7 W, 5 % distortion
const se = S.singleEnded(); near(se.average * 1000, 77, 4, '300B average'); near(se.pOut, 7, 3, '300B watts'); near(se.thd, 5, 5, '300B THD');
const pp = S.pushPull({ tube: '300B', plate: 350, grid: -67.5, load: 4000, amp: 67.5 }); near(pp.pOut, 20, 6, '300B push-pull watts');
assert(pp.harm[2] < 1e-6 * pp.harm[1] && se.harm[2] > 0.03 * se.harm[1], 'push-pull cancels the second harmonic');
// output stage: class B theory, crossover, energy
const full = S.outputStage({ bias: 0, amp: 28.4, supply: 30, re: 0, device: 'bjt' }); near(full.efficiency, 78.54 * S.peak(full.out) / 30, 3, 'class B efficiency');
assert(S.outputStage({ bias: 0, amp: 2 }).thd > 15 && S.outputStage({ bias: 1.25, amp: 2 }).thd < 0.5, 'bias removes the crossover notch');
near(S.classC({ angle: 180 }).efficiency, 78.54, 0.1, 'half cycles'); near(S.classC({ angle: 360 }).efficiency, 50, 0.1, 'class A limit');
near(S.hiss(1000), 5.74e-7, 0.5, 'thermal noise of 1 kilohm in 20 kHz');

let n = 0;
for (const l of [...track.lessons, ...(track.puzzles || []).map(p => ({ id: 'puzzle ' + p.id, bench: p.bench, steps: [p] }))]) for (const [i, st] of l.steps.entries()) {
  const bench = st.bench ?? l.bench, at = `${l.id} step ${i + 1}`;
  assert(track.benches[bench], at + ': bench ' + bench);
  for (const line of `${st.code || ''}\n${typeof st.solution === 'string' ? st.solution : ''}`.split('\n')) assert(line.length <= 62, `${at}: a line of ${line.length}: ${line}`);
  for (const t of [st.say, st.task, ...(st.hints || []), st.quiz && st.quiz.why, l.outro]) assert(!/[\u2013\u2014]/.test(t || ''), at + ': a dash');
  if (st.quiz) { assert(st.quiz.why && st.quiz.answer < st.quiz.options.length, at + ': quiz'); st.quiz.options.forEach((_, k) => assert(k === st.quiz.answer || (st.quiz.wrong || {})[k], `${at}: no text for wrong option ${k}`)); }
  const run = v => (bench === 'amp' ? runAmp(v, st) : dialState(st, v));
  if (st.knobs) { const s = dialState(st); for (const f of ['pics', 'read', 'hear']) if (st[f]) assert(JSON.stringify(st[f](s)), `${at}: ${f}`); assert(!/NaN|undefined/.test(JSON.stringify(st.read ? st.read(s) : '')), at + ': reading ' + JSON.stringify(st.read && st.read(s))); }
  if (!st.check) { assert(st.quiz || st.fig || st.knobs, at + ': nothing to do or see'); continue; }
  assert(st.solution !== undefined && (st.hints || []).length, at + ': solution and hints');
  const r = run(st.solution), good = st.check(r); assert.strictEqual(good, true, `${at}: ${good} ${r.error || ''}`);
  if (st.draw) { const d = JSON.stringify([].concat(st.draw(r)).map(f => (typeof f === 'function' ? 'f' : f))); assert(!/undefined/.test(d), at + ': draw'); }
  if (st.hear && !st.knobs) st.hear(r).forEach(([, w]) => assert(w.every(isFinite), at + ': hear'));
  const start = st.check(run(bench === 'amp' ? st.code : {})); assert.strictEqual(typeof start, 'string', at + ': the starting state passes');
  if (bench === 'amp') assert.strictEqual(typeof st.check(run('')), 'string', at + ': empty code passes');
  n++;
}
const ids = track.lessons.map(l => l.id); assert.strictEqual(new Set(ids).size, ids.length, 'ids');
for (const p of track.puzzles) assert(p.id.startsWith('amps-'), p.id);
console.log(`amps: ok (${track.lessons.length} lessons, ${n} solved steps)`);
