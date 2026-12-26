// node tests/cmos.test.mjs: the breadboard simulator behind the cmos module
import assert from 'node:assert/strict';
import * as S from '../web/tracks/cmos/sim.js';

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const osc = (r, c, extra = {}) => ({ r, c, ...extra });

test('a 40106 oscillator runs at 1 / (0.81 R C)', () => {
  near(S.K, 0.811, 0.001);
  near(S.oscFreq(59.8e3, 47e-9), 438.75, 0.1);
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(59.8e3, 47e-9) } }], wires: [['U1.2', 'OUT']] });
  near(r.freq['U1.2'], 439, 2);
  near(r.cells['U1:1'].freq, 438.75, 0.1);
  assert.deepEqual(r.toOut, ['U1.2']);
  assert.ok(r.loud > 0.1);
});

test('wires go from an output to an input, and an input has one driver', () => {
  const b = { chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1e4, 1e-7), 2: osc(2e4, 1e-7) } }, { id: 'U2', type: '4040' }], wires: [] };
  assert.match(S.connect(b, 'U1.2', 'U1.4'), /outputs/);
  assert.match(S.connect(b, 'U2.10', 'U2.11'), /inputs/);
  assert.match(S.connect(b, 'U1.7', 'U2.10'), /power/);
  let x = S.connect(b, 'U2.10', 'U1.2');                 // backwards is fine
  assert.deepEqual(x.wires, [['U1.2', 'U2.10']]);
  x = S.connect(x, 'U1.4', 'U2.10');                      // a new driver replaces the old one
  assert.deepEqual(x.wires, [['U1.4', 'U2.10']]);
  x = S.connect(S.connect(x, 'U1.2', 'OUT'), 'U1.4', 'out'); // the jack mixes
  assert.equal(x.wires.filter(w => w[1] === 'OUT.i').length, 2);
  assert.equal(S.disconnect(x, 0).wires.length, 2);
});

test('the 4040 divides by 2, 4, 8 (falling edges)', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 800 * 1e-7), 1e-7) } }, { id: 'U2', type: '4040' }],
    wires: [['U1.2', 'U2.10'], ['U2.9', 'OUT'], ['U2.7', 'OUT']] });
  near(r.freq['U1.2'], 800, 2);
  near(r.freq['U2.9'], 400, 2);
  near(r.freq['U2.7'], 200, 2);
  near(r.freq['U2.6'], 100, 2);
  const s = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 640 * 1e-7), 1e-7) } }, { id: 'U2', type: '4024' }], wires: [['U1.2', 'U2.1']] });
  near(s.freq['U2.12'], 320, 2);                           // the 4024's Q1 is pin 12
  near(s.freq['U2.11'], 160, 2);
});

test('XOR lights the LED when exactly one switch is up', () => {
  for (const [a, b, lit] of [[0, 0, false], [1, 0, true], [0, 1, true], [1, 1, false]]) {
    const r = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: a }, { id: 'S2', type: 'switch', on: b }, { id: 'U1', type: '4070' }, { id: 'LED1', type: 'led' }],
      wires: [['S1.o', 'U1.1'], ['S2.o', 'U1.2'], ['U1.3', 'LED1.i']] }, { seconds: 0.01 });
    assert.equal(r.leds.LED1, lit, `${a} xor ${b}`);
  }
  const inv = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: 1 }, { id: 'U1', type: '40106' }, { id: 'LED1', type: 'led' }], wires: [['S1.o', 'U1.1'], ['U1.2', 'LED1.i']] }, { seconds: 0.01 });
  assert.equal(inv.leds.LED1, false);
});

test('XOR of two squares makes new frequencies (a ring modulator)', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 300 * 1e-7), 1e-7), 2: osc(1 / (S.K * 410 * 1e-7), 1e-7) } }, { id: 'U2', type: '4070' }],
    wires: [['U1.2', 'U2.1'], ['U1.4', 'U2.2'], ['U2.3', 'OUT']] });
  assert.ok(r.freq['U2.3'] > 410, 'the XOR output moves more often than either input: ' + r.freq['U2.3']);
});

test('the 4017 steps, and a wire from Q3 to reset makes it three steps long', () => {
  const b = { chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 4 * 1e-6), 1e-6), 2: osc('U2', 47e-9) } },
    { id: 'U2', type: '4017', steps: [60e3, 45e3, 30e3, 20e3, 10e3, 10e3, 10e3, 10e3, 10e3, 10e3] }],
    wires: [['U1.2', 'U2.14'], ['U1.4', 'OUT']] };
  let r = S.analyse(b);
  assert.deepEqual(r.steps.U2.slice(0, 12), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1]);
  b.wires.push(['U2.7', 'U2.15']);
  r = S.analyse(b);
  assert.deepEqual(r.steps.U2.slice(0, 7), [0, 1, 2, 0, 1, 2, 0]);
  const m = r.melody['U1:2'];
  near(m[0], S.oscFreq(60e3, 47e-9), 0.01);
  near(m[2], S.oscFreq(30e3, 47e-9), 0.01);
  near(r.freq['U1.2'], 4, 0.4);
});

test('a missing step resistor is a rest', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 8 * 1e-6), 1e-6), 2: osc('U2', 47e-9) } }, { id: 'U2', type: '4017', steps: [40e3, 0, 40e3] }],
    wires: [['U1.2', 'U2.14'], ['U1.4', 'OUT'], ['U2.7', 'U2.15']] });
  assert.equal(r.melody['U1:2'][1], 0);
});

test('a slow oscillator gates a fast one (chirps)', () => {
  const free = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 1000 * 1e-7), 1e-7) } }], wires: [] });
  const gated = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 1000 * 1e-7), 1e-7), 2: osc(1 / (S.K * 5 * 1e-6), 1e-6) } }], wires: [['U1.4', 'U1.1']] });
  near(free.freq['U1.2'], 1000, 3);
  near(gated.freq['U1.2'], 500, 30);
});

test('an LDR: more light, higher pitch', () => {
  const b = l => ({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(0, 47e-9, { ldr: true }) } }], wires: [['U1.2', 'OUT']], light: l });
  const dark = S.analyse(b(0)), bright = S.analyse(b(1));
  near(S.ldrOhms(0), 1e6, 1); near(S.ldrOhms(1), 2e3, 1);
  assert.ok(dark.cells['U1:1'].freq < 40 && bright.cells['U1:1'].freq > 5000);
});

test('the 4046 VCO follows its control voltage, and the PLL locks to 4x the input through a 4040', () => {
  const v = S.analyse({ chips: [{ id: 'U2', type: '4046', r1: 10e3, c1: 47e-9, cv: 0.5 }], wires: [['U2.4', 'OUT']] });
  near(v.freq['U2.4'], 0.5 / (10e3 * 47e-9), 3);
  const pll = { chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 220 * 47e-9), 47e-9) } }, { id: 'U2', type: '4046', r1: 10e3, c1: 47e-9 }, { id: 'U3', type: '4040' }],
    wires: [['U1.2', 'U2.14'], ['U2.4', 'U3.10'], ['U3.7', 'U2.3'], ['U2.13', 'U2.9'], ['U2.4', 'OUT']] };
  const sim = new S.Sim(pll);
  sim.run(48000);                                           // a second to lock
  let rises = 0, last = 0;
  for (let i = 0; i < 48000; i++) { sim.tick(); const x = sim.get('U2.4'); if (x > 0.5 && last <= 0.5) rises++; last = x; }
  near(rises, 880, 4);
});

test('the rungler: a shift register fed back through XOR wanders; without the XOR it loops', () => {
  const base = (xor) => ({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 9 * 1e-6), 1e-6), 2: osc(1 / (S.K * 13 * 1e-6), 1e-6), 3: osc(30e3, 47e-9) } },
    { id: 'U2', type: '4094' }, { id: 'U3', type: '4070' }, { id: 'DAC', type: 'dac' }],
    wires: [['U1.2', 'U2.3'], ...(xor ? [['U1.4', 'U3.1'], ['U2.11', 'U3.2'], ['U3.3', 'U2.2']] : [['U2.11', 'U2.2']]),
      ['U2.13', 'DAC.0'], ['U2.12', 'DAC.1'], ['U2.11', 'DAC.2'], ['DAC.V', 'U1.5'], ['U1.6', 'OUT']] });
  const r = S.analyse(base(true));
  assert.ok(new Set(r.dac).size >= 3, 'several DAC levels: ' + r.dac.join(','));
  const loop = S.analyse({ ...base(false), chips: base(false).chips.map(c => c.type === '4094' ? { ...c } : c) });
  assert.ok(loop.dac.length > 16);
  assert.ok(new Set(loop.dac).size === 1, 'an empty register stays empty in loop mode');
});

test('pitch follows the DAC voltage into an oscillator', () => {
  const b = on => ({ chips: [{ id: 'S1', type: 'switch', on }, { id: 'DAC', type: 'dac' }, { id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 200 * 1e-7), 1e-7, { depth: 1 }) } }],
    wires: [['S1.o', 'DAC.2'], ['S1.o', 'DAC.1'], ['S1.o', 'DAC.0'], ['DAC.V', 'U1.1']] });
  near(S.analyse(b(0)).freq['U1.2'], 200, 2);
  near(S.analyse(b(1)).freq['U1.2'], 400, 3);                // a full-scale voltage, one octave of depth
});

test('inspect finds floating inputs, missing decoupling and a raw output', () => {
  const b = { chips: [{ id: 'U1', type: '40106', cells: { 1: osc(47e3, 47e-9) } }], wires: [['U1.2', 'OUT']] };
  const w = S.inspect(b);
  assert.equal(w.filter(x => x.key).length, 5);               // the five unused inverters' inputs
  assert.ok(w.some(x => /decoupling/.test(x.fix)) && w.some(x => /coupling capacitor/.test(x.what)));
  const tied = { ...b, tie: { 'U1.3': 'vss', 'U1.5': 'vss', 'U1.9': 'vss', 'U1.11': 'vdd', 'U1.13': 'vss' }, power: { v: 9, decouple: { U1: true }, outCap: true, outPot: true, protect: true } };
  assert.deepEqual(S.inspect(tied), []);
  assert.ok(S.inspect({ ...tied, power: { ...tied.power, v: 24 } }).length === 1);
});

test('numbers are said nicely', () => {
  assert.equal(S.ohms(47000), '47 kΩ'); assert.equal(S.farads(47e-9), '47 nF'); assert.equal(S.farads(2.2e-6), '2.2 µF');
  assert.equal(S.hz(440), '440 Hz'); assert.equal(S.noteName(440), 'A4'); assert.equal(S.noteName(261.6), 'C4');
});

test('set() changes a running board without restarting it', () => {
  const sim = new S.Sim({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 100 * 1e-7), 1e-7) } }, { id: 'U2', type: '4040' }], wires: [['U1.2', 'U2.10']] });
  sim.run(4800);
  const count = sim.state.get('U2').count;
  sim.set({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 200 * 1e-7), 1e-7) } }, { id: 'U2', type: '4040' }], wires: [['U1.2', 'U2.10'], ['U2.9', 'OUT']] });
  assert.equal(sim.state.get('U2').count, count);
  const out = sim.run(4800);
  assert.ok(out.some(x => Math.abs(x) > 0.05));
});

test('a 4093 NAND oscillator runs while its gate is high (a gated oscillator)', () => {
  const fast = 1 / (S.K * 1000 * 1e-7);
  const free = S.analyse({ chips: [{ id: 'U1', type: '4093', cells: { 1: osc(fast, 1e-7) } }], wires: [['U1.3', 'OUT']] });
  near(free.freq['U1.3'], 1000, 3);
  const held = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: 0 }, { id: 'U1', type: '4093', cells: { 1: osc(fast, 1e-7) } }], wires: [['S1.o', 'U1.2']] });
  assert.equal(held.freq['U1.3'] || 0, 0);
  const lfo = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 4 * 1e-6), 1e-6) } }, { id: 'U2', type: '4093', cells: { 1: osc(fast, 1e-7) } }], wires: [['U1.2', 'U2.2']] });
  near(lfo.freq['U2.3'], 500, 30);
  assert.equal(lfo.cells['U2:1'].gate, 'U1.2');
  const nand = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: 1 }, { id: 'U1', type: '4093' }, { id: 'LED1', type: 'led' }], wires: [['S1.o', 'U1.5'], ['S1.o', 'U1.6'], ['U1.4', 'LED1.i']] }, { seconds: 0.01 });
  assert.equal(nand.leds.LED1, false);
});

test('AND and OR gates', () => {
  for (const [type, a, b, lit] of [['4081', 1, 1, true], ['4081', 1, 0, false], ['4071', 0, 1, true], ['4071', 0, 0, false]]) {
    const r = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: a }, { id: 'S2', type: 'switch', on: b }, { id: 'U1', type }, { id: 'LED1', type: 'led' }],
      wires: [['S1.o', 'U1.8'], ['S2.o', 'U1.9'], ['U1.10', 'LED1.i']] }, { seconds: 0.01 });
    assert.equal(r.leds.LED1, lit, `${type} ${a} ${b}`);
  }
});

test('a 4013 flip-flop with /Q into D divides by two', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 600 * 1e-7), 1e-7) } }, { id: 'U2', type: '4013' }],
    wires: [['U1.2', 'U2.3'], ['U2.2', 'U2.5'], ['U2.1', 'U2.11'], ['U2.12', 'U2.9']] });
  near(r.freq['U2.1'], 300, 2);
  near(r.freq['U2.13'], 150, 2);
});

test('a 4066 switch lets a signal through only while its control is high', () => {
  const b = on => ({ chips: [{ id: 'S1', type: 'switch', on }, { id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 500 * 1e-7), 1e-7) } }, { id: 'U2', type: '4066' }],
    wires: [['U1.2', 'U2.1'], ['S1.o', 'U2.13'], ['U2.2', 'OUT']] });
  near(S.analyse(b(1)).freq['U2.2'], 500, 3);
  assert.equal(S.analyse(b(0)).freq['U2.2'] || 0, 0);
});

test('a 4051 picks one of eight inputs by its address, and a counter walks the address', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 8 * 1e-6), 1e-6), 2: osc(1 / (S.K * 300 * 1e-7), 1e-7), 3: osc(1 / (S.K * 450 * 1e-7), 1e-7) } },
    { id: 'U2', type: '4040' }, { id: 'U3', type: '4051' }],
    wires: [['U1.2', 'U2.10'], ['U2.9', 'U3.11'], ['U2.7', 'U3.10'], ['U1.4', 'U3.13'], ['U1.6', 'U3.14'], ['U3.3', 'OUT']] });
  assert.deepEqual(r.mux.U3.slice(0, 5), [0, 1, 2, 3, 0]);
  assert.ok(r.freq['U3.3'] > 50);
});

test('a 4015 shifts four bits, and two halves chain into eight', () => {
  const r = S.analyse({ chips: [{ id: 'S1', type: 'switch', on: 1 }, { id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 20 * 1e-6), 1e-6) } }, { id: 'U2', type: '4015' }],
    wires: [['U1.2', 'U2.9'], ['U1.2', 'U2.1'], ['S1.o', 'U2.7'], ['U2.10', 'U2.15']] }, { seconds: 1 });
  const sim = new S.Sim(r.board); sim.run(48000);
  assert.equal(sim.get('U2.2'), 1); assert.equal(sim.get('U2.10'), 1);
});

test('an R-2R ladder from a counter makes a staircase into the 4046 VCO', () => {
  const r = S.analyse({ chips: [{ id: 'U1', type: '40106', cells: { 1: osc(1 / (S.K * 8 * 1e-6), 1e-6) } }, { id: 'U2', type: '4040' }, { id: 'DAC', type: 'dac' }, { id: 'U3', type: '4046', r1: 10e3, c1: 47e-9 }],
    wires: [['U1.2', 'U2.10'], ['U2.9', 'DAC.0'], ['U2.7', 'DAC.1'], ['U2.6', 'DAC.2'], ['DAC.V', 'U3.9'], ['U3.4', 'OUT']] }, { seconds: 2 });
  assert.deepEqual(r.dacLevels, [0, 1, 2, 3, 4, 5, 6, 7]);
});

console.log(`\n${n} cmos tests passed`);
