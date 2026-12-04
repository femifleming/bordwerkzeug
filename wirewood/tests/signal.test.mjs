// node tests/signal.test.mjs: signal's pure helpers (web/tracks/signal/dsp.js)
import assert from 'node:assert/strict';
import { render, beat, bytebeat, classic, analyse, wrap, inScale, due, same, SR } from '../web/tracks/signal/dsp.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };

test('render calls fn per sample and cleans bad numbers', () => {
  const s = render(i => (i === 3 ? NaN : i === 4 ? Infinity : i / 10), 10 / SR);
  assert.equal(s.length, 10);
  assert.equal(s[3], 0); assert.equal(s[4], 0);
  assert.ok(Math.abs(s[9] - 0.9) < 1e-6);
});
test('render never makes more than ten seconds', () => assert.equal(render(() => 0, 60).length, SR * 10));

test('a bytebeat sample: t = n / 6, & 255, scaled to -1..1', () => {
  assert.equal(beat(t => t, 0), -1);
  assert.equal(beat(t => t, 6 * 128), 0);          // t = 128 -> 0
  assert.equal(beat(t => t, 6 * 256), -1);         // wraps at 256
  assert.equal(beat(t => 255, 0), 255 / 128 - 1);
  assert.equal(beat(classic, 5), beat(classic, 0)); // the same t for six samples
});

test('the classic bytebeat looks like a bytebeat', () => {
  const i = analyse(bytebeat(classic, 2));
  assert.ok(i.hold >= 5.5, 'hold ' + i.hold);
  assert.ok(i.levels > 8);
  assert.ok(i.rms > 0.05);
});

test('analyse hears a sine at its pitch, with no jumps', () => {
  const i = analyse(render(n => Math.sin(2 * Math.PI * 110 * n / SR) * 0.5, 1));
  assert.ok(Math.abs(i.freq - 110) <= 1, 'freq ' + i.freq);
  assert.equal(i.jumps, 0);
  assert.ok(Math.abs(i.peak - 0.5) < 0.01);
});
test('a square has two levels and two jumps a cycle; a saw has one', () => {
  const sq = analyse(render(n => Math.sin(2 * Math.PI * 110 * n / SR) > 0 ? 0.3 : -0.3, 1));
  assert.ok(sq.levels <= 2 && Math.abs(sq.freq - 110) <= 1 && Math.abs(sq.jumps - 220) <= 4, JSON.stringify(sq));
  const saw = analyse(render(n => ((110 * n / SR) % 1 * 2 - 1) * 0.3, 1));
  assert.ok(Math.abs(saw.freq - 110) <= 2 && Math.abs(saw.jumps - 110) <= 3, JSON.stringify(saw));
});
test('analyse measures decay and noise', () => {
  const hit = analyse(render(n => (Math.random() * 2 - 1) * Math.exp(-n / SR * 10), 1));
  assert.ok(hit.decay < 0.01 && hit.freq > 2000, JSON.stringify(hit));
  assert.ok(analyse(render(n => Math.sin(n * 0.05), 1)).decay > 0.9);
});
test('analyse of nothing is calm', () => assert.equal(analyse(null).rms, 0));

test('wrap keeps positions inside a list, even below zero', () => {
  assert.deepEqual([0, 1, 4, 5, -1, -5].map(i => wrap(i, 4)), [0, 1, 0, 1, 3, 3]);
});
test('inScale finds notes in any octave', () => {
  assert.ok(inScale(72, 60, [0, 4, 7]));
  assert.ok(inScale(55, 60, [0, 4, 7]));            // G below
  assert.ok(!inScale(61, 60, [0, 4, 7]));
});
test('due gives the ticks of an every( ) loop before a moment', () => {
  assert.deepEqual(due(0, 10, 0.25, 10.6), [0, 1, 2]);
  assert.deepEqual(due(3, 10, 0.25, 10.8), [3]);
  assert.deepEqual(due(0, 10, 0, 11), []);
});
test('same compares lists of numbers', () => {
  assert.ok(same([1, 2], [1, 2 + 1e-9]));
  assert.ok(!same([1, 2], [1, 3]));
});

console.log(`\nsignal: ${n} tests passed`);
