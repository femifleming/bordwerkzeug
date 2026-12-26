// node tests/radio-deep.test.mjs: the going-deep chapter. Its pure parts against published examples, then every step
// through the real bench (on a pretend page): solutions pass, starting code does not.
import assert from 'node:assert/strict';
import * as m from '../web/tracks/radio/modes.js';
import * as c from '../web/tracks/radio/codes.js';
import * as rf from '../web/tracks/radio/rf.js';
import { radioBench } from '../web/tracks/radio/bench.js';
import { deepLessons } from '../web/tracks/radio/lessons-deep.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

let n = 0;
const test = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

await test('the parts do not hide each other', () => {
  for (const k of [...Object.keys(m), ...Object.keys(c)]) assert.ok(!(k in rf), k);
  for (const k of Object.keys(m)) assert.ok(!(k in c), k);
});
await test('rtty and psk31 come back as text through noise', () => {
  assert.equal(m.rttyDecode(m.rtty('RYRY CQ 73 DE WW', { noise: 0.1 })), 'RYRY CQ 73 DE WW');
  assert.equal(m.psk31Decode(m.psk31('cq de ww, hello', { noise: 0.1, offset: 4 })), 'cq de ww, hello');
});
await test('the loop bandwidth formula: jitter is 2 x bandwidth x sample time x noise', () => {
  for (const bw of [5, 20]) {
    const g = m.loopGains(bw, 1000), noise = 0.1, s = m.carrier(0, { seconds: 100, noise });
    // the loop's own phase = the true phase - the leftover, once the input noise is taken out
    let phase = 0, speed = 0, sum = 0, cnt = 0;
    for (let k = 0; k < s.i.length; k++) {
      if (k > 2000) { const e = phase - 2 * Math.PI * 0.2; sum += e * e; cnt++; }
      const e = Math.atan2(s.q[k] * Math.cos(phase) - s.i[k] * Math.sin(phase), s.i[k] * Math.cos(phase) + s.q[k] * Math.sin(phase));
      speed += g.beta * e; phase += speed + g.alpha * e;
    }
    const want = 2 * bw / 1000 * noise * noise;
    near(sum / cnt / want, 1, 0.25);
  }
});
await test('CRC-16 of 123456789 is 31C3 (XMODEM, the reveng catalogue)', () => {
  const bytes = [...'123456789'].map(x => x.charCodeAt(0));
  assert.equal(c.hexOf(c.crc([...c.bitsOf(bytes), ...new Array(16).fill(0)], c.CRC16)), '31C3');
});
const BOOK = { ident: '8D4840D6202CC371C32CE0576098', even: '8D40621D58C382D690C8AC2863A7', odd: '8D40621D58C386435CC412692AD6' };
await test('the worked aircraft example of The 1090 MHz Riddle (mode-s.org)', () => {
  for (const k in BOOK) assert.ok(c.modesOk(c.bitsOf(BOOK[k])), k);
  assert.equal(c.callsign(c.bitsOf(BOOK.ident)), 'KLM1023 ');
  const e = c.bitsOf(BOOK.even), p = c.cprDecode(c.cprOf(e), c.cprOf(c.bitsOf(BOOK.odd)), 'even');
  assert.equal(c.altitude(e), 38000); near(p.lat, 52.2572021484375, 1e-9); near(p.lon, 3.91937255859375, 1e-9);
});

// ------------------------------------------------------------------ every step, through the bench
const thing = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? undefined : thing), set: () => true, apply: () => thing });
globalThis.document = thing;
const long = [];
const ww = { h: () => thing, scope() {}, audio: { muted: true, stopAll() {} } };
for (const l of deepLessons) await test('lesson ' + l.id, async () => {
  assert.ok(l.steps.some(s => s.quiz) && l.outro && l.blurb);
  for (const [k, s] of l.steps.entries()) {
    if (s.quiz) { assert.ok(s.quiz.answer < s.quiz.options.length); continue; }
    const at = `${l.id} step ${k + 1}`, bench = radioBench(thing, ww, {});
    long.push(...s.solution.split('\n').filter(x => x.length > 64).map(x => at + ': ' + x));
    const t = cpu(), good = await bench.run(s.solution);
    assert.equal(s.check(good), true, `${at} solution: ${good.error || s.check(good)}`);
    assert.ok(cpu() - t < 4000, `${at} is slow: ${cpu() - t} ms`);
    const bad = s.check(await bench.run(s.code));
    assert.equal(typeof bad, 'string', `${at}: the starting code passes`);
    if (process.argv.includes('-v')) console.log('     ', at, cpu() - t, 'ms |', good.output.replace(/\n/g, ' / ').slice(0, 200), '| start:', bad.slice(0, 170));
    bench.destroy();
  }
});
await test('no line of code is too wide for its column', () => assert.deepEqual(long, []));
console.log(`radio-deep: ${n} tests passed`);
