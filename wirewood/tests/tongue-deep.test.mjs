// node tests/tongue-deep.test.mjs: the deep chapter. Solutions pass their checks, starting code
// doesn't, pictures draw, and plink's pure parts hold up.
import assert from 'node:assert/strict';
import * as D from '../web/tracks/tongue/deep.js';
import * as L from '../web/tracks/tongue/lang.js';
import { DEEP_LESSONS, DEEP_PUZZLES } from '../web/tracks/tongue/lessons-deep.js';

const all = [...DEEP_LESSONS.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s])), ...DEEP_PUZZLES.map(p => [p.id, p])];
const more = { kit: D.DEEP_KIT, collect: D.DEEP_COLLECT };
function verdict(code, lab) {
  try {
    const f = L.load(code, lab.kit, { print() {}, Math }, more);
    if ((lab.need || []).some(k => f[k] === undefined)) return { pass: false, why: 'missing' };
    const bad = L.check(f, lab.cases, code).filter(x => !x.ok);
    return { f, pass: !bad.length, why: bad.map(x => x.label + ': ' + x.why).join('; ') };
  } catch (e) { return { pass: false, why: e.message }; }
}
let n = 0, fails = 0;
const no = (...a) => { fails++; console.log('FAIL', ...a); };
for (const [name, s] of all) {
  if (s.quiz) { assert.ok(s.quiz.answer < s.quiz.options.length); for (const v of s.lab?.show || []) assert.ok(v.from(D.DEEP_KIT)); continue; }
  n++;
  const good = verdict(s.solution, s.lab);
  if (!good.pass) no(name, 'solution:', good.why);
  else for (const v of s.lab.show || []) assert.ok(v.from(good.f), name + ' picture');
  if (verdict(s.code, s.lab).pass) no(name, 'the starting code passes');
}
assert.equal(fails, 0);
assert.equal(D.sexp(D.parse('1 + 2 * 3')), '(+ 1 (* 2 3))');
const src = 'let i = 0 while i < 5 { if i % 2 == 0 { play(60 + i) } else { rest() } i = i + 1 }';
assert.deepEqual(D.vm(D.compile(D.parseProgram(src))).notes, D.perform(src));
assert.deepEqual(D.vm(D.compile(D.fold(D.parseProgram(src)))).notes, D.perform(src));
assert.deepEqual(D.fuzz(5, 2000), []);
console.log(`ok   ${n} deep steps and puzzles`);
