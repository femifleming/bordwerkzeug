// node tests/pixels-deep.test.mjs : the 'going deep' chapter. Every solution passes, no starting code does.
import assert from 'node:assert/strict';
import deep from '../web/tracks/pixels/lessons-deep.js';
import track from '../web/tracks/pixels/track.js';
import { runProgram } from '../web/tracks/pixels/pix.js';

let steps = 0;
for (const l of deep) {
  assert.ok(track.lessons.includes(l), l.id + ' is in the track');
  for (const [i, s] of l.steps.entries()) {
    if (!s.check) continue;
    const at = `${l.id} ${i + 1}`, run = code => s.check(runProgram(code, { frames: s.frames }));
    assert.equal(await run(s.solution), true, at);
    assert.equal(typeof await run(s.code), 'string', at + ': the starting code passes');
    steps++;
  }
}
console.log(`pixels-deep: ${deep.length} lessons, ${steps} steps passed`);
