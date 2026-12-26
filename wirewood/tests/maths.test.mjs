// node tests/maths.test.mjs: the maths behind the figures, every figure step's solution, and every Python step.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
const M = await import('../web/tracks/maths/math.js');
const { default: track } = await import('../web/tracks/maths/track.js');
const { ask, same } = await import('../web/tracks/maths/lib.js');

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) <= t, `${a} is not ${b}`);

test('the pure maths', () => {
  near(M.below(0), 0.5, 1e-6); near(M.below(1.959964), 0.975, 1e-6); near(M.below(-1), 0.158655, 1e-5);
  near(M.entropy([0.5, 0.25, 0.25, 0]), 1.5); near(M.bayes(0.001, 0.99, 0.01), 0.0901639, 1e-6);
  near(M.power(0.5, 63), 0.8013, 0.002); near(M.barsArea(200), 2, 1e-4);
  const { s, v, out } = M.svd2([1, 2], [0.5, -1]);
  near(s[0] * s[1], Math.abs(M.det([1, 2], [0.5, -1])), 1e-9); near(M.dot(v[0], v[1]), 0); near(M.dot(out[0], out[1]), 0, 1e-9); near(M.len(out[0]), s[0], 1e-9);
  assert.deepEqual(M.normals(5, 3), M.normals(5, 3));
});
test('the bowl\'s slope matches nudging', () => {
  const p = [0.3, 1.1], h = 1e-5, g = M.bowlSlope(p);
  near((M.bowl([p[0] + h, p[1]]) - M.bowl([p[0] - h, p[1]])) / 2 / h, g[0], 1e-6); near((M.bowl([p[0], p[1] + h]) - M.bowl([p[0], p[1] - h])) / 2 / h, g[1], 1e-6);
});
test('ask compares numbers, lists, truths and mistakes', () => {
  assert.ok(same([1, [2.0000001, 3]], [1, [2, 3]])); assert.ok(!same([1], [1, 2])); assert.ok(!same('2', 2));
  const q = ask([['f(1)', 2], ['g()', v => v > 3 || 'too small']]);
  assert.equal(q.check({ values: { q0: 2, q1: 4 }, errors: {} }), true);
  assert.match(q.check({ values: { q0: null, q1: 4 }, errors: {} }), /None/);
  assert.match(q.check({ values: { q0: 2, q1: 1 }, errors: {} }), /too small/);
  assert.match(q.check({ values: {}, errors: { q0: 'NameError: f' } }), /NameError/);
});

const ids = new Set(), steps = track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s, s.bench ?? l.bench]));
test('every step is whole', () => {
  const wide = [];
  for (const l of track.lessons) { assert.ok(!ids.has(l.id), l.id); ids.add(l.id); assert.ok(l.title && l.blurb && l.minutes && l.outro, l.id); assert.ok(l.steps.length >= 4 && l.steps.length <= 7, `${l.id} has ${l.steps.length} steps`); }
  for (const [name, s] of steps) {
    assert.ok(s.say, name); if (s.check) { assert.ok(s.solution !== undefined && s.hints && s.hints.length && s.task, name); }
    if (s.quiz) { assert.ok(s.quiz.why && s.quiz.options[s.quiz.answer], name); s.quiz.options.forEach((_, k) => assert.ok(k === s.quiz.answer || s.quiz.wrong[k], `${name}: no word on option ${k}`)); }
    const text = [s.say, s.task, ...(s.hints || []), s.quiz ? JSON.stringify(s.quiz) : ''].join(' '); assert.ok(!text.includes('—') && !text.includes('–'), name + ' has a long dash');
    for (const code of [s.code, s.solution]) if (typeof code === 'string') code.split('\n').forEach((t, i) => { if (t.length > 66) wide.push(`${name} line ${i + 1}, ${t.length}: ${t}`); });
  }
  assert.equal(wide.join('\n'), '', 'lines too wide for the editor');
});
test('every figure step: the start doesn\'t pass, the solution does', () => {
  let k = 0;
  for (const [name, s, b] of steps) if (b === 'play' && s.check) { k++; assert.equal(s.check(s.fig.state(s.solution)), true, name); assert.equal(typeof s.check(s.fig.state({})), 'string', name + ' starts solved'); }
  console.log(`      ${k} figures`);
});
const r = await checkPython(track, { at: 6 });
if (r.easy.length) process.exitCode = 1;
console.log(process.exitCode ? 'maths: something failed' : `maths: all good (${n} tests, ${r.ok} python steps solved, ${r.skipped} skipped, ${track.lessons.length} lessons, ${steps.length} steps)`);
