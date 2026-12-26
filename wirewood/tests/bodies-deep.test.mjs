// node tests/bodies-deep.test.mjs : the deep chapter. JavaScript solutions pass and starters don't
// (bodies.test.mjs walks them too); this adds the claims the lessons make about the physics.
import assert from 'node:assert/strict';
import { runBody, peakHz } from '../web/tracks/bodies/phys.js';
import * as D from '../web/tracks/bodies/codes-deep.js';
import { deepLessons, deepPuzzles } from '../web/tracks/bodies/lessons-deep.js';

let n = 0, quiz = 0;
for (const [s, bench] of [...deepLessons.flatMap(l => l.steps.map(s => [s, l.bench])), ...deepPuzzles.map(p => [p, p.bench])]) {
  if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer]); quiz++; continue; }
  if (bench !== 'body') continue;
  assert.equal(await s.check(runBody(s.solution), {}), true, s.task);
  assert.equal(typeof await s.check(runBody(s.code), {}), 'string', 'starter passes: ' + s.task);
  n++;
}
assert.equal(deepLessons.length, 5);
// stiff partial n at n f0 sqrt(1 + B n n)
const stiff = runBody(D.STIFF_SOL).samples;
assert.ok(Math.abs(peakHz(stiff, 48000, 2100, 2450) - 2200 * Math.sqrt(1.1)) < 1.5);
// past the Courant limit the grid blows up; with room for the glide it doesn't
assert.ok(runBody(D.CFL).info.blew);
assert.ok(runBody(D.TENSION_BUG).info.blew);
console.log(`bodies-deep: ${n} JS checks, ${quiz} quizzes, ok`);
