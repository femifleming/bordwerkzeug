// node tests/llm.test.mjs: every llm step's solution passes its own check and its starting code doesn't.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
import track from '../web/tracks/llm/track.js';

const ids = new Set();
for (const l of track.lessons) {
  assert.ok(!ids.has(l.id), l.id); ids.add(l.id);
  assert.ok(l.steps.length >= 4 && l.steps.length <= 6, l.id + ' steps');
  for (const s of l.steps) assert.ok(s.quiz ? s.quiz.answer >= 0 : s.solution !== undefined && s.check, l.id);
}
const r = await checkPython(track, { only: process.argv[2] });
console.log(`llm: ${track.lessons.length} lessons, ${r.ok} python checks passed, ${r.bad.length} failed, ${r.easy.length} too easy`);
if (r.easy.length) process.exitCode = 1;
