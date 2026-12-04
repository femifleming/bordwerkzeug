// node tests/pixels-motion.test.mjs : the pixels motion chapter: every solution passes its check, no starter
// does, the reference answers pass their own checks, and the contrast maths matches WCAG's examples.
import assert from 'node:assert/strict';
import { load, contrast, REF, checkPalette } from '../web/tracks/pixels/motion.js';
import { MOTION_LESSONS, MOTION_PUZZLES } from '../web/tracks/pixels/lessons-motion.js';
import track from '../web/tracks/pixels/track.js';

let n = 0;
const t = async (name, f) => { await f(); n++; console.log('  ok', name); };

await t('contrast is WCAG\'s', () => {
  assert.equal(+contrast('#000000', '#ffffff').toFixed(2), 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  assert.equal(+contrast('#767676', '#ffffff').toFixed(2), 4.54);   // the famous AA grey
  assert.ok(Number.isNaN(contrast('red', '#fff')));
});

await t('the reference palette passes, and a faint one does not', () => {
  assert.equal(checkPalette({ fns: { palette: REF.palette } }), true);
  assert.notEqual(checkPalette({ fns: { palette: { ...REF.palette, ink: '#6b6660' } } }), true);
});

await t('load finds functions and reports errors with a line', () => {
  const r = load('function typed(text, t) { return text }\nconst palette = { field: "#000000" }\n');
  assert.equal(typeof r.fns.typed, 'function');
  assert.equal(r.fns.palette.field, '#000000');
  const bad = load('let a = 1\nfunction (\n');
  assert.equal(bad.ok, false);
  const loop = load('function ease(t) { while (true) {} }');
  assert.throws(() => loop.fns.ease(0.5));
});

await t('the chapter is in the track', () => {
  for (const l of MOTION_LESSONS) assert.ok(track.lessons.includes(l), l.id);
  for (const p of MOTION_PUZZLES) assert.ok(track.puzzles.includes(p), p.id);
  assert.ok(track.lessons.length <= 11, 'at most 11 lessons a module');
  assert.equal(typeof track.benches.motion, 'function');
});

await t('every solution passes its check, and no starter does', async () => {
  const all = [...MOTION_LESSONS.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s])), ...MOTION_PUZZLES.map(p => [p.id, p])];
  let k = 0;
  for (const [where, s] of all) {
    if (!s.check) continue;
    assert.ok(s.solution !== undefined, where + ': a check needs a solution');
    const r = load(s.solution);
    assert.equal(await s.check(r), true, where + ': ' + (r.error || ''));
    if (s.code !== undefined) assert.notEqual(await s.check(load(s.code)), true, where + ': the starter already passes');
    k++;
  }
  console.log('     ', k, 'steps');
  assert.ok(k >= 12);
});

console.log(`pixels-motion: ${n} tests passed`);
