// node tests/algo.test.mjs: every solution passes its check, no starting code does, and the text keeps to the house rules.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
const track = (await import('../web/tracks/algo/track.js')).default;

const long = [];
const steps = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s])), ...(track.puzzles || []).map(p => ['puzzle ' + p.id, p])];
for (const [name, s] of steps) {
  if (s.check) assert(s.solution !== undefined && s.code !== undefined, name + ': a check needs a start and a solution');
  if (s.quiz) assert(s.quiz.answer < s.quiz.options.length && s.quiz.why && Object.keys(s.quiz.wrong).every(k => +k !== s.quiz.answer), name + ': the quiz is whole');
  for (const [k, l] of [...(s.code || '').split('\n'), ...(s.solution || '').split('\n')].entries()) if (l.length > 58) long.push(`${name}: ${l}`);
  for (const m of (s.say || '').matchAll(/<pre>([^]*?)<\/pre>/g)) for (const l of m[1].replace(/&\w+;/g, '.').split('\n')) if (l.length > 46) long.push(`${name} (text): ${l}`);
  assert(!/[\u2014\u2013]/.test(JSON.stringify([s.say, s.task, s.quiz, s.hints, s.code, s.solution])), name + ': a dash');
}
assert.deepEqual(long, [], 'code fits the editor (58 characters) and the text column (46)');
const only = process.argv[2] || null, r = await checkPython(track, { only });
assert.deepEqual(r.easy, [], 'no starting code passes its own check');
assert.deepEqual(r.bad, [], 'every solution passes');
console.log(`algo: ${track.lessons.length} lessons, ${steps.length} steps and puzzles, ${r.ok} solved in Python, ${r.skipped} skipped`);
