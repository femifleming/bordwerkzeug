// node tests/lisp-deep.test.mjs: the deep chapter. Solutions pass their checks, starting code doesn't,
// and the pure parts of deep.js hold up.
import assert from 'node:assert/strict';
import * as D from '../web/tracks/lisp/deep.js';
import { DEEP_LESSONS, DEEP_PUZZLES } from '../web/tracks/lisp/lessons-deep.js';

let n = 0, bad = 0;
const all = [...DEEP_LESSONS.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s])), ...DEEP_PUZZLES.map(p => [p.id, p])];
const verdict = (code, lab) => {
  const r = D.judge(code, lab, { print() {}, __ww: { n: 0, limit: 5e6 } });
  if (r.error || r.missing) return { pass: false, why: r.error || 'missing ' + r.missing };
  const f = r.results.filter(x => !x.ok);
  if (!f.length && lab.show) lab.show(r.f, r.out || {});
  return { pass: !f.length && r.results.length > 0, why: f.map(x => x.label + ': ' + x.why).join('; ') };
};
for (const [name, s] of all) {
  if (s.quiz) { assert.ok(s.quiz.answer < s.quiz.options.length); continue; }
  const good = verdict(s.solution, s.lab), start = verdict(s.code, s.lab);
  n++;
  if (!good.pass) { bad++; console.log('FAIL', name, 'solution:', good.why); }
  if (start.pass) { bad++; console.log('FAIL', name, 'the starting code passes'); }
}
assert.equal(bad, 0);
assert.equal(D.crc16(D.ascii('123456789')), 0x29B1);
assert.equal(D.runProgram('(define f (lambda (n) (if (= n 0) 7 (f (- n 1))))) (f 20000)').value, 7);
console.log(`ok   ${n} deep steps and puzzles`);
