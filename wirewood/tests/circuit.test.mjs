// node tests/circuit.test.mjs : circuit's maths, the SP-1 data, and the JS calculator
import assert from 'node:assert/strict';
import * as E from '../web/tracks/circuit/elec.js';
import { PINS, PARTS, boardSvg, explain } from '../web/tracks/circuit/sp1.js';
import { runJs, tryFn, parseSettings } from '../web/tracks/circuit/benches.js';
import track from '../web/tracks/circuit/track.js';

let n = 0;
const t = (name, f) => { f(); n++; };
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

t('ohm', () => { close(E.ohm.current(5, 500), 0.01); close(E.ohm.power(12, 0.12), 1.44); });
t('divider and ADC', () => {
  close(E.divider(3.3, 20000, 10000), 1.1);
  assert.equal(E.adc(2.1), 2389);
  assert.equal(E.adc(9), 4095);
  close(E.batteryVolts(2389), 4.2, 0.002);
});
t('ladder: singles are measured, chords follow the model', () => {
  assert.equal(E.ladderReading(['T1']), 210);
  assert.equal(E.ladderReading(['PLAY'], { yours: true }), 1850);
  assert.ok(Math.abs(E.ladderReading(['T1', 'T2']) - 570) < 10);            // measured 570
  assert.ok(Math.abs(E.ladderReading(['T1', 'T2', 'T3']) - 1104) < 10);     // measured 1104
  assert.ok(Math.abs(E.ladderReading(['T1', 'T2', 'T3', 'T4']) - 1755) < 10);
  assert.ok(Math.abs(E.ladderReading(['T1', 'PLAY']) - 1866) < 12);
  assert.equal(E.ladderReading([]), 0);
  assert.equal(E.nearestButton(1850), 'PLAY');
  assert.equal(E.nearestButton(1000), 'none');
});
t('LEDs', () => { close(E.ledResistor(3.3, 1.8, 0.005), 300); close(E.ledCurrent(3.3, 3.0, 100), 0.003); assert.equal(E.ledCurrent(3.3, 3.6, 100), 0); });
t('sampling', () => {
  assert.equal(E.levels(4), 16);
  assert.equal(E.alias(7000, 8000), 1000);
  assert.equal(E.alias(30000, 48000), 18000);
  assert.equal(E.alias(40000, 44100), 4100);
  assert.equal(E.alias(440, 48000), 440);
  assert.equal(E.quantize(1, 4), 1); assert.equal(E.quantize(-1, 4), -1);
  assert.equal(new Set([...Array(200)].map((_, i) => E.quantize(i / 100 - 1, 2))).size, 4);
});
t('RC', () => {
  close(E.rcCutoff(1600, 1e-7), 994.7, 0.1);
  close(E.rcGain(1000, 1000), Math.SQRT1_2);
  const y = E.onePole(new Float32Array(48000).fill(1), 100);
  assert.ok(y[47999] > 0.99 && y[10] < 0.2);
});
t('1 V/oct', () => { close(E.voctHz(1), 523.26); close(E.hzVolts(440), 0.75, 0.001); });
t('series and si', () => {
  const r = E.series(E.E24, 100, 100000);
  assert.ok(r.includes(1600) && r.includes(4700) && r.includes(100000) && r[0] === 100);
  const c = E.series(E.E6, 1e-9, 1e-6);
  assert.ok(c.includes(1e-7) && c.includes(1e-8) && c.includes(1e-6));
  assert.equal(E.si(1500, 'Ω'), '1.5 kΩ'); assert.equal(E.si(1e-7, 'F'), '100 nF');
});
t('the SP-1 map', () => {
  for (const p of ['P0.05', 'P0.30', 'P0.04', 'P0.31', 'P0.02', 'P0.03', 'P1.10', 'P0.27', 'P0.28', 'P1.11', 'P1.07', 'P1.09', 'P0.11', 'P0.12']) assert.ok(PINS[p], p);
  const svg = boardSvg();
  for (const id of [...Object.keys(PINS), ...Object.keys(PARTS)]) assert.ok(svg.includes(`data-id="${id}"`), 'drawn: ' + id);
  assert.equal(explain('battery').title, 'LiPo battery');
  assert.equal(explain('nope'), null);
});
t('the calculator', () => {
  const r = runJs('function f(x) { return x + 1 }\nconst g = (a, b) => a * b\nprint(f(1), g(2, 3))');
  assert.ok(r.ok); assert.equal(r.output, '2 6'); assert.equal(tryFn(r, 'g', 4, 5), 20); assert.equal(tryFn(r, 'nope'), undefined);
  const bad = runJs('print(1)\nprint(nope)');
  assert.ok(!bad.ok); assert.equal(bad.line, 2);
  assert.deepEqual(parseSettings('v=5 r=500 press=T1,T2'), { v: '5', r: '500', press: 'T1,T2' });
});
t('every calc step\'s solution passes its own check', () => {
  for (const l of track.lessons) for (const s of l.steps) if (s.bench === 'calc' && s.check) assert.equal(s.check(runJs(s.solution)), true, l.id);
});
t('the track has its shape', () => {
  assert.ok(track.lessons.length >= 8 && track.lessons.length <= 30);
  assert.deepEqual(track.lessons.slice(0, 8).map(l => l.id), ['ohm', 'divider', 'ladder', 'leds', 'sampling', 'rc', 'cv', 'mod']);   // the first chapter keeps its ids and order
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 12);
  for (const l of track.lessons) for (const s of l.steps) if (s.check) assert.ok(s.solution !== undefined, l.id);
});
console.log(`circuit: ${n} tests passed`);
