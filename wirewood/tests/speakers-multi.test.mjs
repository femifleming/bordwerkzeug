// The multi-entry horn lessons: every step solves, no starter does, and the numbers in the text come out of the labs.
import assert from 'node:assert';
import { multiLessons } from '../web/tracks/speakers/lessons-multi.js';
import { entryLab, tapLab, joinLab, planLab, lobeLab } from '../web/tracks/speakers/multi.js';
import { runCalc } from '../web/tracks/speakers/calc.js';
import { labState } from '../web/tracks/speakers/labs.js';
const near = (a, b, pct, what) => assert(Math.abs(a - b) <= Math.abs(b) * pct / 100, `${what}: ${a}, wanted ${b}`);
near(entryLab.measure({ at: 18.2 }).half, 300, 1, 'the rule of the spot');
near(tapLab.measure({ at: 16, hole: 20, cc: 60 }).dip, 1000, 3, 'holes too far out'); near(tapLab.measure({ at: 8.5, hole: 20, cc: 60 }).dip, 1600, 5, 'holes at a quarter wave');
assert(lobeLab.measure({ apart: 7.1, deg: 20 }).dip < 0.5, 'a quarter wave apart'); assert(joinLab.measure({ back: 8, wait: 8 / 34.3, flip: 0 }).dip < 0.1, 'the delay');
near(planLab.measure({ at: 7, hole: 20, cc: 60, depth: 46 }).holdsH, 760, 1, 'the height pattern');
let n = 0;
for (const l of multiLessons) for (const [i, st] of l.steps.entries()) {
  const bench = st.bench ?? l.bench, at = `${l.id} step ${i + 1}`;
  for (const line of `${st.code || ''}\n${typeof st.solution === 'string' ? st.solution : ''}`.split('\n')) assert(line.length <= 64, `${at}: a line of ${line.length}: ${line}`);
  if (st.quiz) { assert(st.quiz.why && st.quiz.wrong, at + ': quiz text'); st.quiz.options.forEach((_, k) => assert(k === st.quiz.answer || st.quiz.wrong[k], `${at}: no text for wrong option ${k}`)); }
  if (!st.check) continue;
  const run = v => bench === 'calc' ? runCalc(v, st) : labState(st.lab, v);
  assert(st.solution !== undefined && st.hints?.length, at + ': solution or hints missing');
  assert.strictEqual(st.check(run(st.solution)), true, `${at}: ${st.check(run(st.solution))}`);
  assert.strictEqual(typeof st.check(run(bench === 'calc' ? st.code : {})), 'string', at + ': the starting state passes');
  if (bench === 'calc') assert.strictEqual(typeof st.check(run('')), 'string', at + ': empty code passes');
  n++;
}
console.log(`speakers-multi: ok (${multiLessons.length} lessons, ${multiLessons.reduce((a, l) => a + l.steps.length, 0)} steps, ${n} solved)`);
