// node tests/circuit-deep.test.mjs : circuit's deep chapter (the analog edge): its maths, its captures,
// its fault finder, its drawings, and every lab step solved by its own solution. No tools needed.
import assert from 'node:assert/strict';
import * as E from '../web/tracks/circuit/elec.js';
import * as D from '../web/tracks/circuit/deep.js';
import * as F from '../web/tracks/circuit/figures.js';
import { parseSettings } from '../web/tracks/circuit/benches.js';
import { deepLessons, deepPuzzles, deepTests } from '../web/tracks/circuit/lessons-deep.js';
import track from '../web/tracks/circuit/track.js';

let n = 0;
const t = (name, f) => { try { f(); } catch (e) { console.error('FAILED: ' + name); throw e; } n++; };
const ta = async (name, f) => { try { await f(); } catch (e) { console.error('FAILED: ' + name); throw e; } n++; };
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const toolsOf = s => ({ hex: D.hex, ...(s.tools ? (typeof s.tools === 'function' ? s.tools() : s.tools) : {}) });

t('reactance, the high-pass and decibels', () => {
  close(D.reactance(20, 1e-6), 7957.75, 0.01);
  close(D.reactance(1000, 1e-6), 159.155, 0.001);
  close(D.hpGain(1000, 1000), Math.SQRT1_2);
  close(D.db(0.5), -6.0206, 1e-4); close(D.db(10), 20); close(D.db(D.hpGain(100, 100)), -3.0103, 1e-4);
  close(E.rcCutoff(100000, 1e-6), 1.5915, 1e-4);            // the Eurorack coupling cap
  close(E.rcCutoff(32, 330e-6), 15.07, 0.01);               // headphones
  assert.ok(D.db(D.hpGain(20, E.rcCutoff(10000, 3.3e-6))) > -0.5 && D.db(D.hpGain(20, E.rcCutoff(10000, 1e-7))) < -15);
});
t('a coupling capacitor in code falls 6 dB per octave, measured', () => {
  const a = D.hpCoef(D.SLOPE_FC), m = D.measureSlope(x => D.onePoleHigh(x, a));
  close(m.slope, 6.02, 0.05);
  close(m.lo, D.db(D.hpGain(D.SLOPE_LO, D.SLOPE_FC)), 0.2);
  assert.ok(m.pass > -1.5 && m.pass < 0.1);
  close(D.measureSlope(x => x).slope, 0, 1e-9);             // a wire: flat
  assert.ok(Number.isNaN(D.measureGain(() => [1, 2], 100)) && Number.isNaN(D.measureGain(() => { throw new Error('x'); }, 100)));
});
t('op-amp stages', () => {
  assert.equal(D.opampGain('buffer', 1, 2), 1); assert.equal(D.opampGain('inv', 10000, 20000), -2); assert.equal(D.opampGain('non', 10000, 20000), 3);
  assert.equal(D.opamp({ mode: 'non', r1: 10000, rf: 20000, amp: 5 }).clipped, true);      // ±15 V wanted from ±10.5
  assert.equal(D.opamp({ mode: 'non', r1: 10000, rf: 10000, amp: 5 }).clipped, false);
  assert.equal(D.opamp({ mode: 'inv', r1: 10000, rf: 15000, amp: 1, supply: 'single', bias: 0 }).clipped, true);
  assert.equal(D.opamp({ mode: 'inv', r1: 10000, rf: 15000, amp: 1, supply: 'single', bias: 1.65 }).clipped, false);
  close(D.mixer(100000, 1, 100000, 2, 100000), -3); close(D.mixer(47000, 5, 100000, -5, 100000), 0);
});
t('Eurorack into a 3.3 V pin and back', () => {
  close(D.adcIn(-5), 3.3); close(D.adcIn(0), 1.65); close(D.adcIn(5), 0); close(D.adcIn(12), -2.31);
  close(D.vrefFor(1.65, 100000, 33000), 1.2406, 1e-4);
  close(E.divider(3.3, 33000, 20000), 1.2453, 1e-4);        // the divider the lesson suggests
  close(D.jackVolts(E.adc(D.adcIn(5))), 5, 0.01); close(D.jackVolts(E.adc(D.adcIn(-5))), -5, 0.01); close(D.jackVolts(E.adc(D.adcIn(0))), 0, 0.01);
  assert.equal(E.adc(3.3), 3754);
  close(D.clampMa(-2.31, 1000), 2.01); close(D.clampMa(10.5, 1000), 6.9); assert.equal(D.clampMa(1.65, 1000), 0);
});
t('a DAC to 1 V per octave: on paper it drifts, two points fix it', () => {
  const paper = v => Math.round(v / 9.9 * 4095);
  assert.equal(paper(1), 414); assert.equal(paper(9.9), 4095);
  close(D.DAC_IDEAL.slope * 1200 * 1000, 2901, 1);          // 2.9 cents a step (in millicents)
  const before = D.tuningErrors(paper);
  assert.equal(before.length, 97);
  assert.ok(before[96] > 95 && before[96] < 105, 'a semitone sharp at 8 V: ' + before[96]);
  const v1 = +D.dacOut(500).toFixed(4), v2 = +D.dacOut(3500).toFixed(4), slope = (v2 - v1) / 3000, offset = v1 - slope * 500;
  assert.ok(D.worst(D.tuningErrors(v => Math.round((v - offset) / slope))) < 2);
  assert.equal(D.worst(D.tuningErrors(() => NaN)), Infinity);
});
t('transistors, the charger pins, a vactrol', () => {
  close(D.baseResistor(3.3, 50), 520); close(D.baseResistor(5, 100), 430);
  assert.equal(D.bjtSwitch({ rb: 47000, load: 50 }).state, 'starved');
  assert.equal(D.bjtSwitch({ rb: 1000, load: 50 }).state, 'solid');
  assert.equal(D.bjtSwitch({ rb: 1500, load: 50 }).state, 'thin');
  assert.equal(D.bjtSwitch({ rb: 330, load: 50 }).pinOver, true);
  assert.equal(D.bjtSwitch({ rb: 1000, load: 50, on: false }).ic, 0);
  close(D.fetHeat(2, 0.05), 0.2); close(D.fetHeat(2, 5), 20);
  assert.equal(D.chargerState(0, 0), 'charging'); assert.equal(D.chargerState(1, 0), 'full'); assert.equal(D.chargerState(0, 1), 'battery');
  close(D.db(D.vcaGain(1e6, 1e5)), -20.83, 0.01);
});
t('I2C on the wire: the captures decode to what was sent', () => {
  for (const [k, make] of Object.entries(D.CAPTURES)) {
    const w = make(), d = D.i2cDecode(w.scl, w.sda);
    assert.deepEqual(d.bytes, w.bytes, k); assert.deepEqual(d.acks, w.acks, k);
    assert.equal(w.scl.length, w.sda.length);
    assert.ok(w.scl.every(x => x === 0 || x === 1) && w.sda.every(x => x === 0 || x === 1));
    // SDA never moves at the same instant as SCL goes high, and only START/STOP move it while SCL is high
    let odd = 0;
    for (let i = 1; i < w.scl.length; i++) if (w.scl[i] === 1 && w.scl[i - 1] === 1 && w.sda[i] !== w.sda[i - 1]) odd++;
    assert.equal(odd, d.starts + d.stops, k);
  }
  assert.deepEqual(D.CAPTURES.trim().bytes, [0x30, 0x41, 0xF4]);        // TAS2505 0x18, DAC volume, -12 half-dB
  assert.equal((0xF4 << 24 >> 24), -12);
  assert.deepEqual(D.CAPTURES.id().bytes, [0x90, 0x01, 0x91, 0x42]);    // CS42L42 0x48, register 0x01 of page 0x10 -> 0x42
  const id = D.i2cDecode(D.CAPTURES.id().scl, D.CAPTURES.id().sda);
  assert.equal(id.starts, 2); assert.equal(id.stops, 1); assert.deepEqual(id.acks, [true, true, true, false]);
  assert.deepEqual(D.i2cDecode(D.CAPTURES.nobody().scl, D.CAPTURES.nobody().sda).acks, [false]);
  assert.equal(D.addressByte(0x48, 1), 0x91);
  assert.equal(D.hex(0x4), '0x04'); assert.equal(D.hex([0x90, 0xF4]), '[0x90, 0xF4]');
});
t('I2S and pull-ups', () => {
  assert.equal(D.bitClock(48000, 32, 2), 3072000);          // the SP-1's oscillator
  assert.equal(3072000 * 32 / (2 * 8 * 128), 48000);        // the TAS2505's PLL: J = 32, NDAC 2, MDAC 8, DOSR 128
  close(D.pullupMin(3.3), 966.67, 0.01); close(D.pullupMax(300e-9, 50e-12), 7081.3, 0.1);
  close(Math.log(0.7 / 0.3), 0.8473, 1e-4);
});
t('power: dropout, the LiPo table, hours', () => {
  assert.equal(D.ldoOut(4.2, 3.3, 0.2), 3.3); close(D.ldoOut(3.4, 3.3, 0.2), 3.2); close(D.ldoOut(3.0, 3.3, 0.2), 2.8);
  assert.equal(D.socPercent(4200), 100); assert.equal(D.socPercent(3000), 0); assert.equal(D.socPercent(5000), 100);
  close(D.socPercent(3760), 35); close(D.socPercent(3660), 15); close(D.socPercent(3400), 2.5);
  for (let i = 1; i < D.SOC.length; i++) assert.ok(D.SOC[i][0] > D.SOC[i - 1][0] && D.SOC[i][1] > D.SOC[i - 1][1]);
  close(D.hours(500, 37), 13.51, 0.01);
});
t('the fault finder wants proof, then the right name', () => {
  for (const [k, f] of Object.entries(D.FAULTS)) {
    assert.ok(D.NAMES[k], k);
    for (const p of Object.keys(D.POINTS)) assert.ok(f.readings[p], k + ' ' + p);
    assert.equal(D.judgeFault(k, { seen: Object.keys(D.POINTS), named: k }), true);
    assert.equal(typeof D.judgeFault(k, { seen: [], named: null }), 'string');
    assert.equal(typeof D.judgeFault(k, { seen: [], named: k }), 'string');                     // right, but unproven
    for (const other of Object.keys(D.NAMES)) if (other !== k) assert.equal(typeof D.judgeFault(k, { seen: Object.keys(D.POINTS), named: other }), 'string', k + ' named ' + other);
  }
  // the readings agree with the story each fault tells
  close(parseFloat(D.FAULTS.dropout.readings.OUT), D.ldoOut(parseFloat(D.FAULTS.dropout.readings.IN), 3.3, 0.2), 0.001);
  assert.ok(parseFloat(D.FAULTS.short.readings.OHM) < 1 && parseFloat(D.FAULTS.enable.readings.EN) < 0.1);
});
t('the lab runs code with tools and hands back functions and values', () => {
  const r = D.runLab('let first = 0b00110000\nconst g = (a, b) => a * b\nfunction f(x) { return x + 1 }\nprint(hex(first), f(1), g(2, 3), capture.length)', { hex: D.hex, capture: [1, 2, 3] });
  assert.ok(r.ok, r.error); assert.equal(r.output, '0x30 2 6 3'); assert.equal(r.vars.first, 48); assert.equal(D.tryLab(r, 'g', 4, 5), 20);
  assert.equal(r.vars.g, undefined); assert.equal(D.tryLab(r, 'nope'), undefined);
  const bad = D.runLab('print(1)\nprint(nope)');
  assert.ok(!bad.ok); assert.equal(bad.line, 2);
  const own = D.runLab('let capture = 5\nprint(capture)', { capture: [1] });           // the learner's own name wins over a tool
  assert.ok(own.ok, own.error); assert.equal(own.output, '5');
  assert.ok(!D.runLab('function f( {').ok);
});
t('the drawings draw', () => {
  for (const make of Object.values(D.CAPTURES)) for (const o of [{}, { reveal: true, note: 'x' }, { got: [0x30, 1] }]) assert.ok(F.busFig(make(), o).startsWith('<svg'));
  assert.ok(F.busFig(D.CAPTURES.trim(), { got: [0x30, 0x41, 0xF4] }).includes('✓ 0xF4'));
  assert.ok(F.busFig(D.CAPTURES.trim(), { got: [0x30, 0x40] }).includes('✗ 0x40'));
  assert.ok(!F.busFig(D.CAPTURES.trim()).includes('0x41'), 'the capture to read by eye does not give its bytes away');
  for (const m of [null, D.measureSlope(x => D.onePoleHigh(x, D.hpCoef(1000))), { lo: NaN, hi: NaN, pass: NaN, slope: NaN }]) assert.ok(F.respFig(m).startsWith('<svg'));
  for (const f of [null, D.adcIn, () => NaN, () => { throw new Error('x'); }]) { assert.ok(F.mapFig(f).startsWith('<svg')); assert.ok(F.socFig(f).startsWith('<svg')); }
  assert.ok(F.tuneFig(D.tuningErrors(v => v), null).startsWith('<svg') && F.tuneFig(D.tuningErrors(v => v), D.tuningErrors(() => NaN)).startsWith('<svg'));
  assert.ok(F.budgetFig({ leds: 16, chip: 6 }, 22, 500).includes('22.7 hours') && F.budgetFig({}, NaN, 500).startsWith('<svg'));
  for (const s of deepLessons.flatMap(l => l.steps)) if (s.figure) for (const svg of [s.figure(null, s), s.figure(D.runLab(s.code || '', toolsOf(s)), s), s.figure(D.runLab(s.solution || '', toolsOf(s)), s)]) assert.ok(!/NaN|undefined/.test(svg), 'a drawing with a hole in it');
});
t('every lab step: the starter does not pass, the solution does', () => {
  let seen = 0;
  for (const l of deepLessons) for (const s of l.steps) {
    const bench = s.bench !== undefined ? s.bench : l.bench;
    if (bench !== 'lab' || !s.check) continue;
    assert.notEqual(s.check(D.runLab(s.code, toolsOf(s))), true, l.id + ': the starter already passes');
    assert.equal(s.check(D.runLab(s.solution, toolsOf(s))), true, l.id + ': ' + s.task);
    seen++;
  }
  assert.ok(seen >= 20, 'lab steps: ' + seen);
});
t('every fault step and puzzle: its solution names the fault with proof', () => {
  const all = [...deepLessons.flatMap(l => l.steps.map(s => [l.bench, s])), ...deepPuzzles.map(p => [p.bench, p])];
  let seen = 0;
  for (const [lb, s] of all) {
    if ((s.bench !== undefined ? s.bench : lb) !== 'probe') continue;
    const set = parseSettings(s.solution), seenPts = set.probe.split(',');
    assert.equal(s.check({ fault: s.fault, seen: seenPts, named: set.name }), true, s.fault);
    assert.notEqual(s.check({ fault: s.fault, seen: [], named: null }), true);
    seen++;
  }
  assert.equal(seen, 3);
});
t('the chapter has its shape', () => {
  assert.deepEqual(deepLessons.map(l => l.id), ['coupling', 'opamp', 'edges', 'switches', 'buses', 'power']);
  assert.equal(deepLessons[0].chapter, 'the analog edge'); assert.ok(deepLessons[0].chapterNote);
  assert.ok(deepLessons.slice(1).every(l => !l.chapter));
  assert.deepEqual(track.lessons.slice(8, 8 + deepLessons.length).map(l => l.id), deepLessons.map(l => l.id));
  assert.equal(new Set(track.lessons.map(l => l.id)).size, track.lessons.length);
  assert.equal(new Set(track.puzzles.map(p => p.id)).size, track.puzzles.length);
  for (const l of deepLessons) {
    assert.ok(l.steps.length >= 4 && l.steps.length <= 7, l.id + ' has ' + l.steps.length + ' steps');
    assert.ok(l.outro && l.blurb && l.minutes, l.id);
    for (const s of l.steps) {
      const bench = s.bench !== undefined ? s.bench : l.bench;
      if (bench) assert.ok(track.benches[bench], 'bench ' + bench);
      if (s.check) assert.ok(s.solution !== undefined, l.id + ': a check without a solution');
      if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why, l.id); assert.ok(!s.check, 'a quiz step has no check'); }
      assert.ok(s.say || s.quiz || s.task, l.id);
    }
  }
  // a quiz in every lesson pair, and no absolute paths or Python anywhere in the text
  for (let i = 0; i < deepLessons.length; i += 2) assert.ok([deepLessons[i], deepLessons[i + 1]].some(l => l.steps.some(s => s.quiz)));
  const text = JSON.stringify(deepLessons) + JSON.stringify(deepPuzzles);
  assert.ok(!/\/Users\/|python/i.test(text));
  for (const p of deepPuzzles) { assert.ok(p.id.startsWith('circuit-') && track.benches[p.bench] && p.solution !== undefined && p.check); }
});
await ta('the in-app tests pass here too', async () => {
  for (const x of deepTests) assert.equal(await x.run({}), true, x.name);
});
console.log(`circuit-deep: ${n} tests passed`);
