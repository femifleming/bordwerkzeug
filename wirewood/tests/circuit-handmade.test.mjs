// node tests/circuit-handmade.test.mjs : circuit's third chapter (electronics by hand): its sums, and every step solved.
import assert from 'node:assert/strict';
import * as H from '../web/tracks/circuit/hand.js';
import * as D from '../web/tracks/circuit/deep.js';
import { parseSettings } from '../web/tracks/circuit/benches.js';
import { handBenches, settle } from '../web/tracks/circuit/benches-hand.js';
import { handLessons, handPuzzles, handTests } from '../web/tracks/circuit/lessons-handmade.js';
import track from '../web/tracks/circuit/track.js';

const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const toolsOf = s => ({ hex: D.hex, ...(s.tools ? (typeof s.tools === 'function' ? s.tools() : s.tools) : {}) });
let steps = 0;

// the sums, against figures worked out by hand
close(H.contact({ load: 10e3 }).fc, 795.8, 0.1);                       // 1 / (2 pi 10k 20n)
close(H.coilVolts(1000, 1e-4, 1e-6, 50), 31.4e-6, 0.1e-6);
close(H.stepUp(1, 8, 1000), 11.18, 0.01);
close(H.parallel(100e3, 100e3), 50e3, 1e-6);
{ const s = H.stage({ fet: 1, rd: 4700, rs: 1000 }), vgs = -s.ma; close(s.ma, 3 * (1 + vgs / 2) ** 2, 1e-6); close(s.gain, 2 * 3 / 2 * (1 + vgs / 2) * 4.7, 0.05); }   // gm = 2 Idss/|Vp| (1 - Vgs/Vp)
assert.equal(H.touch({ where: 2, finger: 100e3 }).state, 'stuck');
assert.deepEqual(H.wrongPairs(H.BOARDS.good), []);

/** a step with sliders goes through its bench's own settings, a lab step through the lab */
const solve = (bench, s, text) => (bench === 'lab' ? D.runLab(text, toolsOf(s)) : settle(bench, { ...parseSettings(s.start), ...parseSettings(text) }));
for (const [bench0, s, name] of [...handLessons.flatMap(l => l.steps.map((s, i) => [l.bench, s, `${l.id} ${i + 1}`])), ...handPuzzles.map(p => [p.bench, p, p.id])]) {
  const bench = s.bench !== undefined ? s.bench : bench0;
  assert.ok(track.benches[bench], name + ': bench ' + bench);
  if (s.quiz) {
    const q = s.quiz; assert.ok(!s.check && q.options[q.answer] && q.why, name);
    q.options.forEach((_, i) => i === q.answer || assert.ok(q.wrong[i], `${name}: no word for option ${i}`));
    continue;
  }
  if (!s.check) continue;
  const from = s.check(solve(bench, s, bench === 'lab' ? s.code : s.start));
  assert.ok(typeof from === 'string' && from.length > 10, `${name}: the starter gives ${from}`);
  assert.equal(s.check(solve(bench, s, s.solution)), true, name + ': the solution');
  if (bench === 'lab') {
    assert.equal(typeof s.check(D.runLab('let x = 1', toolsOf(s))), 'string', name + ': empty code');
    assert.equal(typeof s.check(D.runLab('nope(', toolsOf(s))), 'string', name + ': broken code');
    if (s.figure) for (const r of [null, D.runLab(s.code, toolsOf(s)), D.runLab(s.solution, toolsOf(s)), D.runLab('let x = 1')]) assert.ok(!/NaN|undefined/.test(s.figure(r, s)), name + ': a drawing with a hole');
    for (const line of (s.code + s.solution).split('\n')) assert.ok(line.length <= 72, `${name}: long line: ${line}`);
  }
  assert.ok(s.hints && s.hints.length, name + ': hints');
  steps++;
}
const at = track.lessons.findIndex(l => l.id === handLessons[0].id);
assert.equal(at, 14); assert.deepEqual(track.lessons.slice(at, at + handLessons.length), handLessons);
assert.equal(new Set(track.lessons.map(l => l.id)).size, track.lessons.length); assert.equal(new Set(track.puzzles.map(p => p.id)).size, track.puzzles.length);
assert.ok(handLessons[0].chapter && handLessons.slice(1).every(l => !l.chapter));
for (const l of handLessons) assert.ok(l.steps.length >= 4 && l.steps.length <= 7 && l.outro && l.blurb && l.minutes, l.id);
for (const k in handBenches) assert.ok(k in track.benches);
assert.ok(!/\/Users\/|—/.test(JSON.stringify([handLessons, handPuzzles])));
for (const x of handTests) assert.equal(await x.run({}), true, x.name);
console.log(`circuit-handmade: ${handLessons.length} lessons, ${steps} steps solved, all passed`);
