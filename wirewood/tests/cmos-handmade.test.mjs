// The handmade chapter of cmos: every starting board fails its check, every solution passes it,
// and the parts of the simulator that the chapter leans on behave as their datasheets say.
import assert from 'node:assert/strict';
import * as S from '../web/tracks/cmos/sim.js';
import * as M from '../web/tracks/cmos/measure.js';
import { handLessons, handPuzzles, handTests } from '../web/tracks/cmos/lessons-handmade.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

let n = 0;
const failed = [];
const test = async (name, fn) => { try { await fn(); n++; } catch (e) { failed.push(name + ': ' + e.message.split('\n')[0]); } };
const run = (s, board) => S.analyse(board, { seconds: (s.sim || {}).seconds });
const steps = [...handLessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s])), ...handPuzzles.map(p => [p.id, p])];

for (const [name, s] of steps) {
  if (s.quiz) await test(name + ' has a sound quiz', () => {
    assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why);
    s.quiz.options.forEach((_, i) => assert.ok(i === s.quiz.answer || s.quiz.wrong[i], 'no word on option ' + i));
  });
  if (!s.check) { await test(name + ' without a check is a quiz', () => assert.ok(s.quiz && !s.code)); continue; }
  await test(name + ' starts unsolved', () => { const v = s.check(run(s, s.code)); assert.equal(typeof v, 'string', 'the starting board passes'); assert.ok(v.length > 10); });
  await test(name + ' solves', () => assert.equal(s.check(run(s, s.solution)), true));
  await test(name + ' answers an empty board with words', () => assert.equal(typeof s.check(run(s, { ...s.code, wires: [] })), 'string'));
  await test(name + ' is quick', () => { const t = cpu(); run(s, s.solution); assert.ok(cpu() - t < 2000); });
}
for (const t of handTests) await test(t.name, async () => assert.equal(await t.run(), true));

await test('every wire and tie in the chapter is on a real pin', () => {
  for (const [name, s] of steps) for (const b of [s.code, s.solution]) if (b) {
    const nb = S.normalize(b);
    assert.equal(nb.wires.length, b.wires.length, name + ' has a wire that goes nowhere');
    for (const k of Object.keys(nb.tie)) assert.equal(S.pinKind(nb, k), 'in', name + ' ties ' + k);
  }
});
if (failed.length) { console.log(failed.join('\n')); console.log(`${failed.length} cmos handmade tests FAILED, ${n} passed`); process.exit(1); }
console.log(`${n} cmos handmade tests passed`);
