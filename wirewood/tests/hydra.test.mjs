// node tests/hydra.test.mjs : hydra's own small engine, and every lesson through its check: the answer passes, the starting code
// doesn't, and nothing we show flashes more than three times in a second.
import assert from 'node:assert/strict';
import { runHydra, shot, flashes, FlashMeter, diff, bright, mean, at, spread } from '../web/tracks/hydra/measure.js';
import { sketch, cues } from '../web/tracks/hydra/engine.js';
import track from '../web/tracks/hydra/track.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

let n = 0;
const only = process.argv[2];
const t = async (name, f) => { if (only && !name.startsWith('lesson')) return; await f(); n++; if (!only) console.log('ok  ', name); };
const near = (a, b, e = 0.006) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

await t('sources give the numbers the documentation describes', () => {
  const g = shot('gradient().out()', 0.1); near(at(g, 0.999, 0)[0], 1, 0.02); near(at(g, 0, 0.999)[1], 1, 0.03); near(at(g, 0.5, 0.5)[2], 0, 0.01);
  mean(shot('solid(1, 0.5, 0.25).out()')).forEach((v, i) => near(v, [1, 0.5, 0.25][i]));
  near(at(shot('osc(10, 0).out()', 1, { w: 1, h: 1 }), 0, 0)[0], Math.sin(5) / 2 + 0.5);
  assert.ok(at(shot('shape(4, 0.5).out()'), 0.5, 0.5)[0] === 1 && at(shot('shape(4, 0.5).out()'), 0.02, 0.02)[0] === 0);
});
await t('the last coordinate link works on the place first; colour stays unclipped inside a chain', () => {
  assert.ok(diff(shot('osc(20,0).rotate(.7).pixelate(8,8).out()'), shot('osc(20,0).pixelate(8,8).rotate(.7).out()')) > 0.02);
  near(bright(shot('solid(.8,.8,.8).brightness(.5).brightness(-.5).out()')), 0.8);
});
await t('arrays step once a beat, functions are asked every frame, a plain number is not', () => {
  const v = (code, s) => bright(shot(code, s));
  near(v('solid([0.2,0.8],[0.2,0.8],[0.2,0.8]).out()', 1), 0.2); near(v('solid([0.2,0.8],[0.2,0.8],[0.2,0.8]).out()', 3), 0.8);
  near(v('solid(() => time / 4, () => time / 4, () => time / 4).out()', 2), 0.5, 0.02);
  near(v('solid(time, time, time).out()', 2), 0, 0.02);
});
await t('feedback reads the frame before', () => {
  near(bright(shot('src(o0).color(.5,.5,.5).add(solid(.25,.25,.25)).out()', 3)), 0.5, 0.01);
  assert.equal(cues('osc().out()\n// at 4\nsolid().out()').length, 2);
});
await t('mistakes come back with a line and a suggestion, and the picture goes on', () => {
  const a = runHydra('osc(10)\n  .rotat(1).out()'); assert.ok(!a.ok && /rotate/.test(a.error)); assert.equal(a.line, 2);
  const s = sketch('solid(1,0,0).out()\n// at 1\nnope().out()'); for (let i = 0; i < 60; i++) s.step(1 / 30);
  assert.ok(s.error && s.line === 3 && s.pixels()[0] === 1);
});
await t('the flash meter counts', () => {
  const run = hz => { const m = new FlashMeter(); for (let i = 0; i < 180; i++) { const v = (i / 60 * hz) % 1 < 0.5 ? 1 : 0; m.look(new Float32Array(16 * 9 * 4).fill(v), 16, 9, i / 60); } return m.worst; };
  assert.equal(run(2), 2); assert.ok(run(6) >= 5);
});

const steps = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s])), ...track.puzzles.map(p => [p.id, p])].filter(([w]) => !only || w.startsWith(only));
await t('lesson answers pass, starting code does not', async () => {
  let k = 0;
  for (const [where, s] of steps) {
    if (!s.check) { if (s.code && s.bench !== null) assert.ok(runHydra(s.code).ok, where); continue; }
    const t0 = cpu(), o = { sound: s.sound }, good = await s.check(runHydra(s.solution, o)), ms = cpu() - t0;
    const bad = await s.check(runHydra(s.code, o));
    if (good !== true || bad === true || only) console.log(`     ${where}: ${good === true ? 'ok' : 'ANSWER FAILS: ' + good} (${ms} ms) | start: ${bad}`);
    if (good !== true || bad === true) process.exitCode = 1;
    if (ms > 2500) console.log('     slow:', where, ms);
    k++;
  }
  console.log('     ', k, 'steps with a check');
});
await t('lesson pictures never flash more than three times a second, and lines are short', () => {
  for (const [where, s] of steps) for (const c of [s.code, s.solution, s.target].filter(Boolean)) {
    c.split('\n').forEach(l => assert.ok(l.length <= 72, `${where}: long line: ${l}`));
    if (!sketch(c, { sound: s.sound }).ok) continue;
    const f = flashes(c, cues(c).length > 1 ? cues(c).at(-1).at + 5 : 4, { fps: 30 }); if (f > 3) { console.log(`     FLASHES ${f}: ${where}: ${c}`); process.exitCode = 1; }
  }
});
if (process.exitCode) console.log('hydra: something failed'); else console.log(`hydra: ${n} tests passed`);
