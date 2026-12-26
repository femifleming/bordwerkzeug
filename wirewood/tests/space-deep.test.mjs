// node tests/space-deep.test.mjs : the deep chapter and the one on choreography. Solutions pass their checks, starters don't, and
// the reference maths holds the claims the lessons make.
import assert from 'node:assert/strict';
import { runSpace } from '../web/tracks/space/run.js';
import * as D from '../web/tracks/space/deep.js';
import { deepLessons, deepPuzzles } from '../web/tracks/space/lessons-deep.js';
import { stageLessons } from '../web/tracks/space/lessons-stage.js';

let n = 0, quiz = 0;
for (const s of [...deepLessons.flatMap(l => l.steps), ...deepPuzzles, ...stageLessons.flatMap(l => l.steps)]) {
  if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer]); quiz++; continue; }
  const good = runSpace(s.solution);
  assert.equal(s.check(good), true, s.task + ' | ' + (good.error || s.check(good)));
  assert.notEqual(s.check(runSpace(s.code)), true, 'starter passes: ' + s.task);
  n++;
}
assert.equal(deepLessons.length, 5);
assert.deepEqual(stageLessons.map(l => l.id), ['path', 'faders', 'honest', 'stage']);
const rad = d => d * Math.PI / 180;
// third-order beam is narrower than first, and max-rE's energy vector on 8 speakers is cos(pi/8)
assert.ok(D.beamWidth(3) < D.beamWidth(1));
const spk = [0, 45, 90, 135, 180, -135, -90, -45].map(rad);
assert.ok(Math.abs(D.energyVector(D.decodeMaxRE(0, 3, spk), spk).len - Math.cos(Math.PI / 8)) < 1e-9);
// 10 ms of tracker and three blocks of 512
assert.ok(Math.abs(D.latency(100, 512, 3) - 0.042) < 1e-3);
console.log(`space-deep: ${n} JS checks, ${quiz} quizzes, ok`);
