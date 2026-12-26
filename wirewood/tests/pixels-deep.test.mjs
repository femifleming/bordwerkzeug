// node tests/pixels-deep.test.mjs : the 'going deep' chapter. Every solution passes, no starting code does.
import assert from 'node:assert/strict';
import deep from '../web/tracks/pixels/lessons-deep.js';
import track from '../web/tracks/pixels/track.js';
import { runProgram } from '../web/tracks/pixels/pix.js';

let steps = 0;
for (const l of deep) {
  assert.ok(track.lessons.includes(l), l.id + ' is in the track');
  for (const [i, s] of l.steps.entries()) {
    const at = `${l.id} ${i + 1}`;
    for (const line of (s.code || '').split('\n')) assert.ok(line.length <= 64, `${at}: long line: ${line}`);
    if (!s.check || (s.bench || l.bench) !== 'oled') continue;      // the C steps run in pixels.test.mjs, where clang is
    const run = code => s.check(runProgram(code, { frames: s.frames }));
    assert.equal(await run(s.solution), true, at);
    const bad = await run(s.code);
    assert.equal(typeof bad, 'string', at + ': the starting code passes');
    if (process.env.SHOW) console.log(at + ':', bad);
    steps++;
  }
}

/** a solution with one thing changed: other right answers pass, likely slips get told */
const variants = [
  ['particles', 2, 'Math.pow(KEEP, dt)', 'Math.exp(Math.log(KEEP) * dt)', true],
  ['particles', 3, 'Math.min(0.25, owed + seconds)', 'owed + seconds', /hiccup/],
  ['wire', 2, 'p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c', 'p[0] * c + p[2] * s, p[1], p[2] * c - p[0] * s', true],
  ['dither', 2, 'give(x, y + 1, err * 5 / 16)', '', /dropped/],
  ['edges', 5, 'h * h * k / 4', 'h * h * h * k / 6', true],
  ['feedback', 1, 'let y = 1; y < H; y++', 'let y = H - 1; y > 0; y--', true],
  ['scene', 3, 'embers[oldest] = e', 'embers[0] = e', /oldest that gives way/],
  ['scene', 4, '    touched = []\n    return', '    return', /writes a frame/],
  ['fast', 3, 'sendBlock(frame - 1)', '', /never sent again/],
  ['wire', 5, 'if (b[2] < NEAR) return [a, meet(a, b)]', '', /second end/],
];
for (const [id, n, a, b, want] of variants) {
  const s = deep.find(l => l.id === id).steps[n - 1], code = s.solution.replace(a, b);
  assert.notEqual(code, s.solution, `${id} ${n}: nothing to change`);
  const got = await s.check(runProgram(code, { frames: s.frames }));
  if (want === true) assert.equal(got, true, `${id} ${n} with ${b}`); else assert.match(String(got), want, `${id} ${n} with ${b}`);
}
console.log(`pixels-deep: ${deep.length} lessons, ${steps} steps, ${variants.length} variants passed`);
