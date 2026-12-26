// node tests/learn.test.mjs: every step is whole, every solution passes and no starting code does.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
const { default: track } = await import('../web/tracks/learn/track.js');

const ids = new Set(), steps = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s])), ...(track.puzzles || []).map(p => [p.id, p])];
for (const l of track.lessons) { assert.ok(!ids.has(l.id), l.id); ids.add(l.id); assert.ok(l.title && l.blurb && l.minutes && l.outro, l.id); assert.ok(l.steps.length >= 4 && l.steps.length <= 6, l.id + ' ' + l.steps.length); assert.ok(l.steps.some(s => s.quiz) || l.steps.some(s => /[Ff]ix|leak/.test(s.task)), l.id + ' no quiz or bug hunt'); }
const wide = [];
for (const [name, s] of steps) {
  assert.ok(s.say, name);
  if (s.check) assert.ok(s.solution && s.hints.length && s.task, name); else assert.ok(s.quiz && s.quiz.why && s.quiz.options[s.quiz.answer], name);
  const text = [s.say, s.task, ...(s.hints || []), JSON.stringify(s.quiz || '')].join(' ');
  assert.ok(!/[—–!]/.test(text.replace(/!=/g, '')), name + ' has a long dash or exclamation');
  for (const c of [s.code, s.solution]) if (c) c.split('\n').forEach((t, i) => { if (t.length > 60) wide.push(`${name} line ${i + 1}: ${t.length}`); });
}
const t0 = Date.now(), r = await checkPython(track, { at: 3 });
if (wide.length) { console.error('wide lines:\n' + wide.join('\n')); process.exitCode = 1; }
if (r.easy.length) process.exitCode = 1;
console.log(process.exitCode ? 'learn: something failed' : `learn: all good (${r.ok} python steps solved, ${r.skipped} skipped, ${track.lessons.length} lessons, ${steps.length} steps, ${Math.round((Date.now() - t0) / 1000)} s)`);
