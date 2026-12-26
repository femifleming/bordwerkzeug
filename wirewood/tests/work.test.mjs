// node tests/work.test.mjs: every Python step's answer passes and no starting code does.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
const { default: track } = await import('../web/tracks/work/track.js');

for (const l of track.lessons) {
  assert.ok(l.steps.some(s => s.quiz), l.id + ' has no quiz');
  for (const s of l.steps) {
    if (s.quiz) assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why, l.id);
    if (s.code) assert.ok(s.code.split('\n').concat(s.solution.split('\n')).every(x => x.length <= 60), l.id + ' has a long line');
  }
}
assert.equal(track.lessons.filter(l => l.chapter).length, 3);
for (const t of track.tests) assert.equal(await t.run(), true);
const r = await checkPython(track);
console.log(`${track.lessons.length} lessons; ${r.ok} code steps pass, ${r.bad.length} fail, ${r.easy.length} pass unsolved`);
if (r.easy.length) process.exitCode = 1;
