// node tests/signal-scores.test.mjs: signal's third chapter. Every solution passes, no starter does.
import assert from 'node:assert/strict';
import { labRun } from '../web/tracks/signal/deep.js';
import { scoreLessons } from '../web/tracks/signal/lessons-scores.js';

assert.deepEqual(scoreLessons.map(l => l.id), ['drift', 'sieve', 'bounce', 'slip', 'voices', 'machine']);
assert.deepEqual(scoreLessons.filter(l => l.chapter).map(l => l.id), ['drift']);
const run = async (step, code) => { const r = await labRun(code, { wants: step.wants || [], seconds: step.seconds || 8 }); return [await step.check(r), r]; };
let n = 0;
const bad = [];
for (const l of scoreLessons) {
  assert.ok(l.steps.length >= 4 && l.steps.length <= 7, l.id);
  assert.ok(l.steps.some(s => s.quiz) && l.outro, l.id);
  for (const [i, s] of l.steps.entries()) {
    const at = `${l.id} step ${i + 1}`;
    if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why && s.quiz.options.every((_, k) => k === s.quiz.answer || s.quiz.wrong[k]), at); n++; continue; }
    const [good, r] = await run(s, s.solution), [start] = await run(s, s.code);
    if (good !== true) bad.push(`${at}, solution: ${good} ${r.error || ''}`);
    if (typeof start !== 'string') bad.push(`${at}: the starter passes`);
    for (const line of (s.code + '\n' + s.solution).split('\n')) if (line.length > 76) bad.push(`${at}: long line: ${line}`);
    if (process.argv[2] === '-v') console.log(at, '\n   starter:', start, '\n   prints:', r.output.slice(0, 500));
    n++;
  }
}
assert.deepEqual(bad, []);
console.log(`signal, scores made of rules: ${n} steps passed`);
process.exit(0);
