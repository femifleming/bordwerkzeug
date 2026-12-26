// cmos: the breadboard simulator. Pure logic, no web page: node tests import it too.
//
// A board is plain data:
//   { chips: [ { id: 'U1', type: '40106', cells: { 1: { r: 47000, c: 47e-9 } } },
//              { id: 'U2', type: '4040' }, { id: 'S1', type: 'switch', on: 1 }, ... ],
//     wires: [ ['U1.2', 'U2.10'], ['U2.9', 'OUT'] ],     // from an output pin to an input pin
//     light: 0.5,                                        // how much light falls on the LDRs (0 dark .. 1 bright)
//     tie: { 'U2.11': 'vss' },                           // unused inputs tied to a supply rail
//     power: { v: 9, reg: false, decouple: { U1: true }, outCap: true, outPot: true } }
//
// Pins are called by their real pin numbers ('U1.2' is pin 2 of U1). The made-up parts have
// named pins: a switch 'S1.o', an LED 'LED1.i', the output jack 'OUT', the rungler's little
// three-resistor DAC 'DAC.0' 'DAC.1' 'DAC.2' (in) and 'DAC.V' (out).
//
// Every part is worked out once per sample (48000 times a second), reading what every output
// was one sample ago. That tiny delay lets wires loop back on themselves (the Rungler does).

import { period as periodOf, spectrum, rng, hash } from './measure.js';

export const SR = 48000;
/** f = 1 / (K * R * C): the oscillator's rough constant. With switching points at 40% and 60%
 *  of the supply (our pretend chip), K = 2 * ln(1.5) = 0.811. Real 40106s vary from chip to chip. */
export const K = 2 * Math.log(1.5);
export const oscFreq = (r, c) => (r > 0 && c > 0 ? 1 / (K * r * c) : 0);
/** an LDR: about 1 MΩ in the dark, 2 kΩ in bright light (light 0..1) */
export const ldrOhms = light => 1e6 * Math.pow(2e3 / 1e6, Math.max(0, Math.min(1, light)));

// ------------------------------------------------------------------ the chips: real pin numbers

const p = o => o;     // (just for readability below)
export const CHIPS = {
  '40106': { name: 'CD40106', what: 'six Schmitt inverters', pins: 14,
    pin: p({ 1: 'A1', 2: 'Y1', 3: 'A2', 4: 'Y2', 5: 'A3', 6: 'Y3', 7: 'VSS', 8: 'Y4', 9: 'A4', 10: 'Y5', 11: 'A5', 12: 'Y6', 13: 'A6', 14: 'VDD' }),
    outs: [2, 4, 6, 8, 10, 12], ins: [1, 3, 5, 9, 11, 13] },
  '4093': { name: 'CD4093', what: 'four Schmitt NAND gates', pins: 14,
    pin: p({ 1: 'A1', 2: 'B1', 3: 'Y1', 4: 'Y2', 5: 'A2', 6: 'B2', 7: 'VSS', 8: 'A3', 9: 'B3', 10: 'Y3', 11: 'Y4', 12: 'A4', 13: 'B4', 14: 'VDD' }),
    outs: [3, 4, 10, 11], ins: [1, 2, 5, 6, 8, 9, 12, 13] },
  '4081': { name: 'CD4081', what: 'four AND gates', pins: 14,
    pin: p({ 1: 'A1', 2: 'B1', 3: 'Y1', 4: 'Y2', 5: 'A2', 6: 'B2', 7: 'VSS', 8: 'A3', 9: 'B3', 10: 'Y3', 11: 'Y4', 12: 'A4', 13: 'B4', 14: 'VDD' }),
    outs: [3, 4, 10, 11], ins: [1, 2, 5, 6, 8, 9, 12, 13] },
  '4071': { name: 'CD4071', what: 'four OR gates', pins: 14,
    pin: p({ 1: 'A1', 2: 'B1', 3: 'Y1', 4: 'Y2', 5: 'A2', 6: 'B2', 7: 'VSS', 8: 'A3', 9: 'B3', 10: 'Y3', 11: 'Y4', 12: 'A4', 13: 'B4', 14: 'VDD' }),
    outs: [3, 4, 10, 11], ins: [1, 2, 5, 6, 8, 9, 12, 13] },
  '4013': { name: 'CD4013', what: 'two D flip-flops', pins: 14,
    pin: p({ 1: 'Q1', 2: '/Q1', 3: 'CLK1', 4: 'R1', 5: 'D1', 6: 'S1', 7: 'VSS', 8: 'S2', 9: 'D2', 10: 'R2', 11: 'CLK2', 12: '/Q2', 13: 'Q2', 14: 'VDD' }),
    outs: [1, 2, 12, 13], ins: [3, 4, 5, 6, 8, 9, 10, 11] },
  '4066': { name: 'CD4066', what: 'four analog switches', pins: 14,
    pin: p({ 1: 'IN A', 2: 'OUT A', 3: 'OUT B', 4: 'IN B', 5: 'CTL B', 6: 'CTL C', 7: 'VSS', 8: 'IN C', 9: 'OUT C', 10: 'OUT D', 11: 'IN D', 12: 'CTL D', 13: 'CTL A', 14: 'VDD' }),
    outs: [2, 3, 9, 10], ins: [1, 4, 5, 6, 8, 11, 12, 13] },
  '4051': { name: 'CD4051', what: 'eight-way analog switch (multiplexer)', pins: 16,
    pin: p({ 1: 'X4', 2: 'X6', 3: 'X', 4: 'X7', 5: 'X5', 6: 'INH', 7: 'VEE', 8: 'VSS', 9: 'C', 10: 'B', 11: 'A', 12: 'X3', 13: 'X0', 14: 'X1', 15: 'X2', 16: 'VDD' }),
    outs: [3], ins: [1, 2, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15] },
  '4015': { name: 'CD4015', what: 'two 4-stage shift registers', pins: 16,
    pin: p({ 1: 'CLK B', 2: 'Q4B', 3: 'Q3A', 4: 'Q2A', 5: 'Q1A', 6: 'RST A', 7: 'D A', 8: 'VSS', 9: 'CLK A', 10: 'Q4A', 11: 'Q3B', 12: 'Q2B', 13: 'Q1B', 14: 'RST B', 15: 'D B', 16: 'VDD' }),
    outs: [2, 3, 4, 5, 10, 11, 12, 13], ins: [1, 6, 7, 9, 14, 15] },
  '4070': { name: 'CD4070', what: 'four XOR gates', pins: 14,
    pin: p({ 1: 'A1', 2: 'B1', 3: 'Y1', 4: 'Y2', 5: 'A2', 6: 'B2', 7: 'VSS', 8: 'A3', 9: 'B3', 10: 'Y3', 11: 'Y4', 12: 'A4', 13: 'B4', 14: 'VDD' }),
    outs: [3, 4, 10, 11], ins: [1, 2, 5, 6, 8, 9, 12, 13] },
  '4040': { name: 'CD4040', what: '12-stage ripple counter', pins: 16,
    pin: p({ 1: 'Q12', 2: 'Q6', 3: 'Q5', 4: 'Q7', 5: 'Q4', 6: 'Q3', 7: 'Q2', 8: 'VSS', 9: 'Q1', 10: 'CLK', 11: 'RST', 12: 'Q9', 13: 'Q8', 14: 'Q10', 15: 'Q11', 16: 'VDD' }),
    outs: [1, 2, 3, 4, 5, 6, 7, 9, 12, 13, 14, 15], ins: [10, 11] },
  '4024': { name: 'CD4024', what: '7-stage ripple counter', pins: 14,
    pin: p({ 1: 'CLK', 2: 'RST', 3: 'Q7', 4: 'Q6', 5: 'Q5', 6: 'Q4', 7: 'VSS', 8: 'NC', 9: 'Q3', 10: 'NC', 11: 'Q2', 12: 'Q1', 13: 'NC', 14: 'VDD' }),
    outs: [3, 4, 5, 6, 9, 11, 12], ins: [1, 2] },
  '4017': { name: 'CD4017', what: 'decade counter (ten steps)', pins: 16,
    pin: p({ 1: 'Q5', 2: 'Q1', 3: 'Q0', 4: 'Q2', 5: 'Q6', 6: 'Q7', 7: 'Q3', 8: 'VSS', 9: 'Q8', 10: 'Q4', 11: 'Q9', 12: 'CO', 13: 'EN', 14: 'CLK', 15: 'RST', 16: 'VDD' }),
    outs: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], ins: [13, 14, 15] },
  '4046': { name: 'CD4046', what: 'phase-locked loop (with a VCO inside)', pins: 16,
    pin: p({ 1: 'PCP', 2: 'PC1', 3: 'COMP', 4: 'VCO', 5: 'INH', 6: 'C1', 7: 'C1', 8: 'VSS', 9: 'VCOIN', 10: 'DEM', 11: 'R1', 12: 'R2', 13: 'PC2', 14: 'SIG', 15: 'Z', 16: 'VDD' }),
    outs: [2, 4, 13], ins: [3, 5, 9, 14] },
  '4094': { name: 'CD4094', what: '8-stage shift register', pins: 16,
    pin: p({ 1: 'STR', 2: 'D', 3: 'CLK', 4: 'Q1', 5: 'Q2', 6: 'Q3', 7: 'Q4', 8: 'VSS', 9: 'QS', 10: "QS'", 11: 'Q8', 12: 'Q7', 13: 'Q6', 14: 'Q5', 15: 'OE', 16: 'VDD' }),
    outs: [4, 5, 6, 7, 9, 10, 11, 12, 13, 14], ins: [1, 2, 3, 15] },
  '4069': { name: 'CD4069UB', what: 'six unbuffered inverters', pins: 14,
    pin: p({ 1: 'A1', 2: 'Y1', 3: 'A2', 4: 'Y2', 5: 'A3', 6: 'Y3', 7: 'VSS', 8: 'Y4', 9: 'A4', 10: 'Y5', 11: 'A5', 12: 'Y6', 13: 'A6', 14: 'VDD' }),
    outs: [2, 4, 6, 8, 10, 12], ins: [1, 3, 5, 9, 11, 13] },
};
/** the made-up parts around the chips */
export const PARTS = {
  switch: { name: 'switch', outs: ['o'], ins: [] },
  led: { name: 'LED', outs: [], ins: ['i'] },
  dac: { name: 'DAC', what: 'three resistors that turn three bits into a voltage', outs: ['V'], ins: ['0', '1', '2'] },
  out: { name: 'output jack', outs: [], ins: ['i'] },
  ext: { name: 'a signal from outside', outs: ['o'], ins: [] },
  inp: { name: 'input stage', what: 'a jack and up to three resistors: series, to VDD, to VSS', outs: ['o'], ins: ['i'] },
  npn: { name: 'transistor input', what: 'an NPN transistor that turns any gate over 0.65 V into a full-swing (upside-down) logic signal', outs: ['o'], ins: ['i'] },
  cmp: { name: 'comparator', what: 'half an LM393: a sound comes in, a clean logic square comes out', outs: ['o'], ins: ['i'] },
  slope: { name: 'slope', what: 'a voltage that climbs and falls at set speeds, and says when it is done', outs: ['o', 'e'], ins: ['t', 'cv'] },
  vac: { name: 'vactrol', what: 'a lamp and a photocell in one dark tube: a voltage sets how much sound gets through', outs: ['o'], ins: ['a', 'c'] },
  amp: { name: 'LM386', what: 'a power amplifier for a small 8 ohm speaker', outs: ['o'], ins: ['a', 'b'] },
};
export const isChip = t => !!CHIPS[t];
/** the 40106's inverter n: [input pin, output pin] */
export const CELL = { 1: [1, 2], 2: [3, 4], 3: [5, 6], 4: [9, 8], 5: [11, 10], 6: [13, 12] };
/** the 4093's gate n: [the input the capacitor sits on, its output, the other input (the gate)] */
export const NCELL = { 1: [1, 3, 2], 2: [5, 4, 6], 3: [8, 10, 9], 4: [12, 11, 13] };
/** chips whose units can carry an R and a C and become oscillators: unit n -> [cap pin, out pin, gate pin?] */
export const OSC_CELLS = { '40106': CELL, '4093': NCELL };
const cellOfPin = (pin, type = '40106') => { const t = OSC_CELLS[type] || CELL; return +Object.keys(t).find(n => t[n][0] === pin || t[n][1] === pin || t[n][2] === pin); };
const STAGES = { '4040': 12, '4024': 7 };
const QPIN = type => { const m = {}; for (const [n, name] of Object.entries(CHIPS[type].pin)) if (/^Q\d+$/.test(name)) m[+name.slice(1)] = +n; return m; };
const Q4040 = QPIN('4040'), Q4024 = QPIN('4024'), Q4017 = QPIN('4017'), Q4094 = QPIN('4094');
const G4070 = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]];
/** what an unwired input does in the sim (a real one would float: lesson 8 is about tying them) */
const DEFAULT_IN = { '4017': { 13: 0, 15: 0 }, '4040': { 11: 0 }, '4024': { 2: 0 }, '4094': { 1: 1, 15: 1, 2: 0 }, '4046': { 5: 0 },
  '4093': { 2: 1, 6: 1, 9: 1, 13: 1 } };   // (a 4093 oscillator's gate, left alone, lets it run)
const FF = [{ q: 1, nq: 2, clk: 3, r: 4, d: 5, s: 6 }, { q: 13, nq: 12, clk: 11, r: 10, d: 9, s: 8 }];
const SW = [[1, 13, 2], [4, 5, 3], [8, 6, 9], [11, 12, 10]];             // 4066: [in, control, out]
const MUX = [13, 14, 15, 12, 1, 5, 2, 4];                                 // 4051: X0..X7
const SR4 = [{ clk: 9, d: 7, rst: 6, q: [5, 4, 3, 10] }, { clk: 1, d: 15, rst: 14, q: [13, 12, 11, 2] }];
/** the CD4069UB's inverter n can carry a feedback resistor and become an amplifier: same pins as the 40106 */
export const AMP_CELLS = { '4069': CELL };
/** an unbuffered inverter's own gain when it is balanced at its switching point. It is small, and smaller at higher supplies:
 *  TI's note SCHA004 shows about 23 dB (14 times) for an unbuffered gate at 10 V, National's AN-88 about 32 dB (40 times)
 *  for its 74C04. We take 20 times. */
export const A0_4069 = 20;
/** datasheet numbers for the whole 4000B family, as fractions of the supply */
export const VIL = 0.3, VIH = 0.7;
/** a silicon diode starts to conduct about here (volts); an NPN transistor's base too */
export const VDIODE = 0.6, VBE = 0.65;

// ------------------------------------------------------------------ pins and wires

export function normKey(k) {
  k = String(k).trim();
  if (/^out$/i.test(k)) return 'OUT.i';
  return k;
}
/** 'U1.2' -> { id: 'U1', pin: '2' } */
export const splitKey = k => { const i = k.lastIndexOf('.'); return { id: k.slice(0, i), pin: k.slice(i + 1) }; };

/** is this pin of the board an output ('out'), an input ('in'), or neither (null)? */
export function pinKind(board, key) {
  const { id, pin } = splitKey(normKey(key));
  if (id === 'OUT') return pin === 'i' ? 'in' : null;
  const chip = (board.chips || []).find(c => c.id === id);
  if (!chip) return null;
  if (CHIPS[chip.type]) {
    const n = +pin, def = CHIPS[chip.type];
    if (def.outs.includes(n)) return 'out';
    if (def.ins.includes(n)) return 'in';
    return null;
  }
  const def = PARTS[chip.type];
  if (!def) return null;
  return def.outs.includes(pin) ? 'out' : def.ins.includes(pin) ? 'in' : null;
}
export function pinName(board, key) {
  const { id, pin } = splitKey(normKey(key));
  if (id === 'OUT') return 'the output jack';
  const chip = (board.chips || []).find(c => c.id === id);
  if (!chip) return key;
  if (CHIPS[chip.type]) return `${id} pin ${pin} (${CHIPS[chip.type].pin[pin]})`;
  if (chip.type === 'inp' || chip.type === 'npn') return id + (pin === 'i' ? ' in' : ' out');
  const say = { t: 'trigger', cv: 'speed', e: 'END', a: 'in', b: 'second in', c: 'light', i: 'in', o: 'out' };
  return id + (chip.type === 'dac' ? ' ' + pin : PARTS[chip.type].ins.length ? ' ' + (say[pin] || pin) : '');
}

/** the amplifier (if any) whose input is this pin: a CD4069UB inverter with a feedback resistor */
export function ampAt(board, key) {
  const { id, pin } = splitKey(key);
  const chip = (board.chips || []).find(c => c.id === id);
  if (!chip || !AMP_CELLS[chip.type]) return null;
  const n = Object.keys(CELL).find(k => CELL[k][0] === +pin);
  const cell = n && (chip.cells || {})[n];
  return cell && cell.rf > 0 ? cell : null;
}
/** inputs that take several wires at once, each through its own resistor: the output jack and an amplifier's input */
const mixes = (board, key) => key === 'OUT.i' || !!ampAt(board, key);
/** the resistor a wire into a mixing input goes through (10 kΩ unless the board says otherwise) */
export const mixOhms = (board, from, to) => { const r = (board.mix || {})[from + '>' + to]; return r > 0 ? r : (ampAt(board, to) || {}).rin || 10e3; };

/** a tidy copy of a board: wires point from an output to an input, nothing doubled */
export function normalize(b) {
  const board = JSON.parse(JSON.stringify(b || {}));
  board.chips = board.chips || [];
  for (const c of board.chips) if (OSC_CELLS[c.type] || AMP_CELLS[c.type]) {
    c.cells = c.cells || {};
    for (const n of Object.keys(c.cells)) if (!c.cells[n]) delete c.cells[n];
  }
  board.light = board.light ?? 0.5;
  board.tie = board.tie || {};
  board.power = Object.assign({ v: 9, reg: false, decouple: {}, outCap: false, outPot: false, protect: false }, board.power || {});
  const seen = new Set(), wires = [];
  for (const w of board.wires || []) {
    let [a, z] = w.map(normKey);
    if (pinKind(board, a) === 'in' && pinKind(board, z) === 'out') [a, z] = [z, a];
    const short = board.real && a !== z && pinKind(board, a) === 'out' && pinKind(board, z) === 'out';   // a real board can have two outputs joined by mistake
    if (!short && (pinKind(board, a) !== 'out' || pinKind(board, z) !== 'in')) continue;
    const k = a + '>' + z;
    if (seen.has(k)) continue;
    seen.add(k);
    wires.push([a, z]);
  }
  // an input has one driver (the last wire wins), except the output jack and an amplifier's input, which mix
  const last = new Map(), isShort = w => pinKind(board, w[1]) === 'out';
  for (const w of wires) if (!mixes(board, w[1]) && !isShort(w)) last.set(w[1], w);
  board.wires = wires.filter(w => mixes(board, w[1]) || isShort(w) || last.get(w[1]) === w);
  if (board.mix) for (const k of Object.keys(board.mix)) if (!board.wires.some(w => w[0] + '>' + w[1] === k)) delete board.mix[k];
  return board;
}

/** connect a and b (either order); returns a new board, or a string saying why not */
export function connect(board, a, b) {
  a = normKey(a); b = normKey(b);
  const ka = pinKind(board, a), kb = pinKind(board, b);
  if (!ka || !kb) return 'that pin is for power or a part, not a wire';
  if (ka === kb) return ka === 'out' ? 'two outputs fighting each other: one would short the other. Wire an output to an input.' : 'two inputs: nothing would drive them. Start from an output.';
  const [from, to] = ka === 'out' ? [a, b] : [b, a];
  const next = JSON.parse(JSON.stringify(board));
  next.wires = (next.wires || []).filter(w => mixes(board, to) || normKey(w[1]) !== to);
  next.wires.push([from, to]);
  if (next.tie) delete next.tie[to];
  return normalize(next);
}
export function disconnect(board, i) {
  const next = JSON.parse(JSON.stringify(board));
  next.wires.splice(i, 1);
  return next;
}

// ------------------------------------------------------------------ the simulation

/** the oscillator's timing resistor: a pot, an LDR, or the 4017's step resistors */
function cellOhms(cell, board, step) {
  if (cell.ldr) return ldrOhms(board.light);
  if (typeof cell.r === 'string') {                       // 'U3': this 4017 picks the resistor
    const seq = (board.chips || []).find(c => c.id === cell.r);
    if (!seq || !step) return 0;
    const s = step.get(cell.r);
    return seq.steps && seq.steps[s] > 0 ? seq.steps[s] : 0;
  }
  return cell.r;
}

/** on a real board (board.real) a counter with no decoupling capacitor miscounts: this often, each time an oscillator switches */
export const GLITCH = 0.004;
/** the inputs of a real board that nothing drives and nothing ties: they wander (an oscillator's capacitor and an amplifier's resistor are connections too) */
export function floating(board) {
  const b = board, out = [], driven = new Set(b.wires.map(w => w[1]));
  for (const c of b.chips) {
    const def = CHIPS[c.type];
    if (!def) continue;
    for (const pin of def.ins) {
      const key = c.id + '.' + pin;
      if (driven.has(key) || b.tie[key]) continue;
      if (c.type === '4046' && pin === 9) continue;                                        // the bench puts a pot on VCOIN
      if (OSC_CELLS[c.type]) { const n = cellOfPin(pin, c.type), u = OSC_CELLS[c.type][n]; if (u[0] === pin && c.cells[n] && c.cells[n].c > 0) continue; }
      if (AMP_CELLS[c.type] && ampAt(b, key)) continue;
      out.push(key);
    }
  }
  return out;
}

/**
 * A running board. sim.run(n) gives n samples of the output jack; sim.set(board) swaps in a
 * changed board without restarting (oscillators keep their phase, counters keep counting).
 * Inside, every output pin gets a slot in an array, and every part becomes a little function
 * that reads the slots of the pins wired to it: fast enough to run several boards at 48 kHz.
 *
 * Every value is a fraction of the chips' own supply: 0 is VSS, 1 is VDD. A signal from outside
 * (an 'ext' part, in volts) can be below 0 or above 1: that is what input stages are for.
 */
export class Sim {
  constructor(board, sr = SR) {
    this.sr = sr;
    this.t = 0;
    this.state = new Map();     // per part id: phases, counts...
    this.keys = []; this.v = new Float64Array(0);
    this.dc = [0, 0];
    this.rail = 1;              // the chips' supply, as a fraction of the battery (less than 1 when the power is starved)
    this.sw = 0; this.swn = 0;  // how many oscillator edges there were a sample ago / so far in this one
    this.fight = 0;             // samples during which two joined outputs disagreed
    this.volts = 0;             // the voltage at the output jack's load, now
    this.rand = rng(20261204);
    this.gc = 0; this.ic = 0;
    this.set(board);
  }
  set(board) {
    this.board = normalize(board);
    const b = this.board, sr = this.sr, sim = this, pw = b.power, V = pw.v;
    const real = !!b.real, starve = pw.starve > 0;
    const old = new Map(this.keys.map((k, i) => [k, this.v[i]]));
    const keys = [];
    for (const c of b.chips) {
      if (CHIPS[c.type]) for (const n of CHIPS[c.type].outs) keys.push(c.id + '.' + n);
      else if (PARTS[c.type]) for (const n of PARTS[c.type].outs) keys.push(c.id + '.' + n);
    }
    const floats = real ? floating(b) : [];
    for (const k of floats) keys.push('~' + k);           // a floating input gets a slot of its own: what it happens to read
    const idx = new Map(keys.map((k, i) => [k, i]));
    const v = new Float64Array(keys.length), nv = new Float64Array(keys.length);
    keys.forEach((k, i) => { v[i] = nv[i] = old.get(k) ?? 0; });
    this.keys = keys; this.idx = idx; this.v = v; this.nv = nv;
    const drv = new Map(), outs = [], outG = [], shorts = [];
    for (const [a, z] of b.wires) {
      if (pinKind(b, z) === 'out') shorts.push([idx.get(a), idx.get(z)]);
      else if (z === 'OUT.i') { outs.push(idx.get(a)); outG.push(1 / mixOhms(b, a, z)); }
      else drv.set(z, a);
    }
    this.drv = drv; this.outs = outs; this.outG = outG; this.shorts = shorts;
    this.outGsum = outG.reduce((s, g) => s + g, 0);
    this.stage = outStage(b);
    this.hp = this.hp || [V / 2, 0];                        // (the coupling capacitor starts out already charged to the middle)
    for (const c of b.chips) if (!this.state.has(c.id)) this.state.set(c.id, fresh(c));
    // what each input reads: [slot or -1, the value when nothing drives it]
    const input = (c, pin) => {
      const key = c.id + '.' + pin, d = drv.get(key);
      if (d !== undefined) return [idx.get(d), 0];
      const t = b.tie[key];
      if (real && !t && idx.has('~' + key)) return [idx.get('~' + key), 0];
      return [-1, t === 'vdd' ? 1 : t === 'vss' ? 0 : ((DEFAULT_IN[c.type] || {})[pin] ?? 0)];
    };
    const rd = ([s, d]) => (s >= 0 ? v[s] : d);
    const slot = (c, pin) => idx.get(c.id + '.' + pin);
    const typeAt = key => { const x = b.chips.find(q => q.id === splitKey(key).id); return x ? x.type : ''; };
    const analog = key => key && (key.startsWith('DAC.') || ['inp', 'ext'].includes(typeAt(key)) || (typeAt(key) === '4046' && splitKey(key).pin === '13') || (['slope', 'vac'].includes(typeAt(key)) && splitKey(key).pin === 'o')
      || (typeAt(key) === '4066' && !!((b.chips.find(q => q.id === splitKey(key).id).hold || {})[splitKey(key).pin])) || !!ampAt(b, splitKey(key).id + '.' + (Object.values(CELL).find(u => u[1] === +splitKey(key).pin) || [])[0]));
    // a counter on a real board with no decoupling capacitor: now and then an oscillator's edge elsewhere looks like a clock
    const glitchy = c => real && !pw.decouple[c.id];
    // the power: a starved supply is a resistor in series with the battery, and everything that draws current pulls the rail down
    this.starve = starve;
    if (starve) {
      const loads = [];
      for (let i = 0; i < outs.length; i++) loads.push([outs[i], outG[i] / 2]);
      for (const c of b.chips) if (c.type === 'led') { const d = drv.get(c.id + '.i'); if (d !== undefined) loads.push([idx.get(d), 1 / 2200]); }
      // the capacitance on the rail after the resistor: the reservoir if one is fitted, each chip's 100 nF, and 100 nF of board and wiring
      const bulk = (pw.bulk || 0) + 100e-9 * (1 + b.chips.filter(c => CHIPS[c.type] && pw.decouple[c.id]).length);
      this.sagBy = { gs: 1 / pw.starve, loads, bulk, g0: 1e-6 * Math.max(1, b.chips.filter(c => CHIPS[c.type]).length) };
    } else { this.rail = 1; this.sagBy = null; }

    this.fns = b.chips.map(c => {
      const st = this.state.get(c.id), gl = glitchy(c);
      switch (c.type) {
        case '40106': case '4093': {
          const parts = [], units = OSC_CELLS[c.type], nand = c.type === '4093';
          for (const n of Object.keys(units).map(Number)) {
            const [a, y, gpin] = units[n], cell = c.cells[n], ys = slot(c, y), ia = input(c, a), ig = gpin ? input(c, gpin) : null;
            if (cell && cell.c > 0) {                               // an oscillator: R from output to input, C from input to ground
              const srcKey = drv.get(c.id + '.' + a), isCv = analog(srcKey), depth = cell.depth ?? 2;
              let seq = null, fixed = 0, fixedR = 0;
              if (typeof cell.r === 'string') { const sc = b.chips.find(q => q.id === cell.r && q.type === '4017'); seq = sc ? [this.state.get(sc.id), (sc.steps || []).map(r => oscFreq(r, cell.c)), sc.steps || []] : null; }
              else { fixedR = cellOhms(cell, b); fixed = oscFreq(fixedR, cell.c); }
              if (starve) {
                // starved power: the capacitor is simulated for real, because its voltage stays put while the thresholds
                // (40% and 60% of a supply that now moves) slide past it
                const C = cell.c;
                parts.push(() => {
                  let R = seq ? (seq[2][seq[0].step] || 0) : fixedR, run = R > 0;
                  if (ia[0] >= 0) { if (isCv) R /= Math.pow(2, depth * v[ia[0]]); else run = run && v[ia[0]] > 0.5; }
                  if (ig) run = run && rd(ig) > 0.5;
                  const rail = sim.rail, Vr = rail * V;
                  if (!run) { st.vc[n] = 0; st.hi[n] = 1; nv[ys] = 1; return; }
                  if (Vr <= 1.6) { nv[ys] = st.hi[n]; return; }     // too little supply to switch at all: it stalls where it is
                  R += 1500 / (Vr - 1.5);                           // the output transistors weaken as the supply falls towards their threshold
                  const tau = R * C;
                  let dt = 1 / sr, vc = Math.min(st.vc[n], rail + 0.07), hi = st.hi[n], flips = 0;
                  while (dt > 0 && flips < 4) {
                    const T = hi ? rail : 0, thr = (hi ? 0.6 : 0.4) * rail;
                    if (hi ? vc >= thr : vc <= thr) { hi = hi ? 0 : 1; flips++; continue; }      // the rail moved under it: it flips at once
                    const tx = -tau * Math.log((T - thr) / (T - vc));
                    if (tx > dt) { vc = T + (vc - T) * Math.exp(-dt / tau); dt = 0; } else { vc = thr; dt -= tx; hi = hi ? 0 : 1; flips++; }
                  }
                  sim.swn += flips;
                  st.vc[n] = vc; st.hi[n] = hi; nv[ys] = hi;
                  if (hi) { sim.gc += 1 / R; sim.ic += vc / R; }       // while it charges its capacitor, it loads the supply
                });
                continue;
              }
              parts.push(() => {
                let f = seq ? (seq[1][seq[0].step] || 0) : fixed, run = f > 0;
                if (ia[0] >= 0) { if (isCv) f *= Math.pow(2, depth * v[ia[0]]); else run = run && v[ia[0]] > 0.5; }   // a voltage pushes the pitch; a gate starts and stops it
                if (ig) run = run && rd(ig) > 0.5;                  // the 4093's other input: high lets it sing, low holds it
                if (!run) { st.ph[n] = 0; nv[ys] = 1; return; }
                f = Math.min(f, sr / 2.2);
                const ph = st.ph[n] + f / sr;
                st.ph[n] = ph - Math.floor(ph);
                const o = st.ph[n] < 0.5 ? 1 : 0;
                if (o !== v[ys]) sim.swn++;
                nv[ys] = o;
              });
            } else if (nand) parts.push(() => {                                             // a plain Schmitt NAND: each input changes its mind late
              const x = rd(ia), z = rd(ig);
              if (x > 0.6) st.sa[n] = 1; else if (x < 0.4) st.sa[n] = 0;
              if (z > 0.6) st.sb[n] = 1; else if (z < 0.4) st.sb[n] = 0;
              nv[ys] = st.sa[n] && st.sb[n] ? 0 : 1;
            });
            else parts.push(() => { const x = rd(ia); if (x > 0.6) st.sa[n] = 1; else if (x < 0.4) st.sa[n] = 0; nv[ys] = st.sa[n] ? 0 : 1; });   // a plain Schmitt inverter: up past 60%, down past 40%
          }
          return () => { for (const f of parts) f(); };
        }
        case '4069': {
          // CD4069UB: an inverter with one stage of gain. With a resistor from output to input it balances at half the supply
          // and becomes a small amplifier: gain Rf / Rin, less what its own modest gain (A0) takes away, bending softly near the rails.
          const parts = [];
          for (const n of Object.keys(CELL).map(Number)) {
            const [a, y] = CELL[n], cell = c.cells[n], ys = slot(c, y), ia = input(c, a), key = c.id + '.' + a;
            if (cell && cell.rf > 0) {
              const ins = b.wires.filter(w => w[1] === key).map(w => { const rin = mixOhms(b, w[0], key); return { s: idx.get(w[0]), g: cell.rf / rin, a: rin * (cell.cin || 1e-6) * sr / (rin * (cell.cin || 1e-6) * sr + 1), x: 0, h: 0 }; });
              const asked = ins.reduce((s, q) => s + q.g, 0), shrink = 1 / (1 + (1 + asked) / A0_4069);
              const k = cell.cf > 0 ? 1 - Math.exp(-1 / (sr * cell.rf * cell.cf)) : 1;
              const mem = (st.amp[n] = st.amp[n] || { lp: 0, x: [], h: [] });
              ins.forEach((q, j) => { q.x = mem.x[j] ?? v[q.s]; q.h = mem.h[j] ?? 0; });
              parts.push(() => {
                let u = 0;
                for (let j = 0; j < ins.length; j++) {              // each input through its own capacitor (which forgets the DC) and resistor
                  const q = ins[j], x = v[q.s];
                  q.h = q.a * (q.h + x - q.x); q.x = x; mem.x[j] = x; mem.h[j] = q.h;
                  u -= q.g * q.h;
                }
                mem.lp += (u * shrink - mem.lp) * k;                // a capacitor across the feedback resistor rounds off the highs
                nv[ys] = 0.5 + 0.5 * Math.tanh(2 * mem.lp);
              });
            } else parts.push(() => { nv[ys] = 0.5 - 0.5 * Math.tanh(2 * A0_4069 * (rd(ia) - 0.5)); });   // no feedback: a (rather soft) inverter
          }
          return () => { for (const f of parts) f(); };
        }
        case '4081': case '4071': {
          const g = G4070.map(([a, bb, y]) => [input(c, a), input(c, bb), slot(c, y)]), and = c.type === '4081';
          return () => { for (const [a, bb, y] of g) { const x = rd(a) > 0.5, z = rd(bb) > 0.5; nv[y] = (and ? x && z : x || z) ? 1 : 0; } };
        }
        case '4013': {
          const ff = FF.map(f => ({ clk: input(c, f.clk), d: input(c, f.d), r: input(c, f.r), s: input(c, f.s), q: slot(c, f.q), nq: slot(c, f.nq) }));
          return () => ff.forEach((f, k) => {
            const clk = rd(f.clk) > 0.5;
            if (rd(f.r) > 0.5) st.q[k] = 0;
            else if (rd(f.s) > 0.5) st.q[k] = 1;
            else if ((clk && !st.clk[k]) || (gl && sim.sw > 0 && sim.rand() < GLITCH)) st.q[k] = rd(f.d) > 0.5 ? 1 : 0;   // on the rising edge, Q takes D
            st.clk[k] = clk;
            nv[f.q] = st.q[k]; nv[f.nq] = 1 - st.q[k];
          });
        }
        case '4066': {
          const hold = c.hold || {}, sw = SW.map(([i, ct, o]) => [input(c, i), input(c, ct), slot(c, o), hold[o] > 0]);
          // closed: in goes through. Open: nothing, unless a capacitor on the output remembers the last voltage (a sample-and-hold)
          return () => { for (const [i, ct, o, keep] of sw) nv[o] = rd(ct) > 0.5 ? rd(i) : keep ? v[o] : 0; };
        }
        case '4051': {
          const xs = MUX.map(pn => input(c, pn)), A = input(c, 11), Bq = input(c, 10), Cq = input(c, 9), inh = input(c, 6), o = slot(c, 3);
          return () => {
            st.addr = (rd(A) > 0.5) + 2 * (rd(Bq) > 0.5) + 4 * (rd(Cq) > 0.5);
            nv[o] = rd(inh) > 0.5 ? 0 : rd(xs[st.addr]);
          };
        }
        case '4015': {
          const h = SR4.map(x => ({ clk: input(c, x.clk), d: input(c, x.d), rst: input(c, x.rst), q: x.q.map(pn => slot(c, pn)) }));
          return () => h.forEach((x, k) => {
            const clk = rd(x.clk) > 0.5;
            if (rd(x.rst) > 0.5) st.bits[k] = 0;
            else if ((clk && !st.clk[k]) || (gl && sim.sw > 0 && sim.rand() < GLITCH)) { st.bits[k] = ((st.bits[k] << 1) | (rd(x.d) > 0.5 ? 1 : 0)) & 15; st.shifts++; st.n[k]++; }
            st.clk[k] = clk;
            for (let j = 0; j < 4; j++) nv[x.q[j]] = (st.bits[k] >> j) & 1;
          });
        }
        case '4070': {
          const g = G4070.map(([a, bb, y]) => [input(c, a), input(c, bb), slot(c, y)]);
          return () => { for (const [a, bb, y] of g) nv[y] = (rd(a) > 0.5) !== (rd(bb) > 0.5) ? 1 : 0; };
        }
        case '4040': case '4024': {
          const ck = input(c, c.type === '4040' ? 10 : 1), rs = input(c, c.type === '4040' ? 11 : 2), size = 1 << STAGES[c.type];
          const q = Object.entries(c.type === '4040' ? Q4040 : Q4024).map(([k, pin]) => [+k - 1, slot(c, pin)]);
          return () => {
            const clk = rd(ck) > 0.5;
            if (rd(rs) > 0.5) st.count = 0;
            else if ((st.clk && !clk) || (gl && sim.sw > 0 && sim.rand() < GLITCH)) st.count = (st.count + 1) % size;      // counts on the falling edge
            st.clk = clk;
            for (const [bit, s] of q) nv[s] = (st.count >> bit) & 1;
          };
        }
        case '4017': {
          const ck = input(c, 14), rs = input(c, 15), en = input(c, 13), q = [];
          for (let k = 0; k < 10; k++) q.push(slot(c, Q4017[k]));
          const co = slot(c, 12);
          return () => {
            const clk = rd(ck) > 0.5;
            if (rd(rs) > 0.5) st.step = 0;
            else if (((clk && !st.clk) || (gl && sim.sw > 0 && sim.rand() < GLITCH)) && !(rd(en) > 0.5)) { st.step = (st.step + 1) % 10; st.moves++; }   // rising edge
            st.clk = clk;
            for (let k = 0; k < 10; k++) nv[q[k]] = st.step === k ? 1 : 0;
            nv[co] = st.step < 5 ? 1 : 0;
          };
        }
        case '4094': {
          // data shifts in on the rising clock edge; while STROBE is high the eight outputs follow the register (low: they keep what they had);
          // OUTPUT ENABLE low disconnects them. QS is the last stage itself, QS' the same half a clock later.
          const ck = input(c, 3), d = input(c, 2), str = input(c, 1), oe = input(c, 15), q = [], qs = slot(c, 9), qs2 = slot(c, 10);
          for (let k = 1; k <= 8; k++) q.push(slot(c, Q4094[k]));
          return () => {
            const clk = rd(ck) > 0.5;
            if ((clk && !st.clk) || (gl && sim.sw > 0 && sim.rand() < GLITCH)) { st.bits = ((st.bits << 1) | (rd(d) > 0.5 ? 1 : 0)) & 255; st.shifts++; }
            if (!clk && st.clk) st.qs2 = (st.bits >> 7) & 1;
            st.clk = clk;
            if (rd(str) > 0.5) st.latch = st.bits;
            const on = rd(oe) > 0.5;
            for (let k = 0; k < 8; k++) nv[q[k]] = on ? (st.latch >> k) & 1 : 0;
            nv[qs] = (st.bits >> 7) & 1; nv[qs2] = st.qs2;
          };
        }
        case '4046': {
          const sg = input(c, 14), cp = input(c, 3), ih = input(c, 5), vi = input(c, 9);
          // which phase comparator steers the VCO (through the loop filter R3, C2): 2 = PC2 (pin 13), 1 = PC1 (pin 2), 0 = neither
          const src = drv.get(c.id + '.9'), loop = src === c.id + '.13' ? 2 : src === c.id + '.2' ? 1 : 0;
          const tc = 1 / ((c.r3 || 100e3) * (c.c2 || 1e-6) * sr), damp = c.r4ratio ?? 0.08, lead = c.r4 > 0 ? c.r4 / ((c.r3 || 100e3) + c.r4) : 0, cv = c.cv ?? 0.5;
          const { fmin, span } = vcoRange(c);
          const sVco = slot(c, 4), sPc1 = slot(c, 2), sPc2 = slot(c, 13);
          if (loop === 1 && st.loop !== 1) st.vc = 0.5;              // PC1 with nothing to follow rests at half the supply: the centre of the range
          st.loop = loop;
          return () => {
            const sig = rd(sg) > 0.5, comp = rd(cp) > 0.5;
            // phase comparator 2: pulses up when the signal's edge comes first, down when the comparator's does
            if (sig && !st.sig) st.pc = st.pc < 0 ? 0 : 1;
            if (comp && !st.comp) st.pc = st.pc > 0 ? 0 : -1;
            st.sig = sig; st.comp = comp;
            const pc1 = sig !== comp ? 1 : 0;
            let vin;
            if (loop === 2) {                                        // PC2 through the loop filter (R3, R4, C2) into the VCO
              const tgt = st.pc > 0 ? 1 : 0;
              if (st.pc) st.vc += (tgt - st.vc) * tc;
              vin = Math.max(0, Math.min(1, st.vc + (st.pc ? (tgt - st.vc) * damp : 0)));
            } else if (loop === 1) {                                 // PC1 (an XOR) through the same filter: its average is the control voltage
              st.vc += (pc1 - st.vc) * tc;
              vin = Math.max(0, Math.min(1, st.vc + (pc1 - st.vc) * lead));
            } else vin = Math.max(0, Math.min(1, vi[0] >= 0 ? v[vi[0]] : cv));
            st.vin = vin; st.cap = loop ? st.vc : vin;               // (cap: the loop filter's capacitor, without the comparator's kicks)
            const f = rd(ih) > 0.5 ? 0 : Math.min(fmin + span * vin, sr / 2.2);
            st.ph += f / sr; st.ph -= Math.floor(st.ph);
            nv[sVco] = f > 0 ? (st.ph < 0.5 ? 1 : 0) : 0;
            nv[sPc1] = pc1;
            nv[sPc2] = st.pc > 0 ? 1 : st.pc < 0 ? 0 : 0.5;
          };
        }
        case 'switch': { const s = slot(c, 'o'), on = c.on ? 1 : 0; return () => { nv[s] = on; }; }
        case 'dac': {
          const i0 = input(c, '0'), i1 = input(c, '1'), i2 = input(c, '2'), s = slot(c, 'V');
          return () => { nv[s] = ((rd(i0) > 0.5) + 2 * (rd(i1) > 0.5) + 4 * (rd(i2) > 0.5)) / 7; };
        }
        case 'ext': {
          // a signal from another instrument, in real volts: it does not care what our supply is
          const s = slot(c, 'o'), lo = c.lo ?? 0, hi = c.hi ?? 5, hz = c.hz ?? 1, wave = c.wave || 'square', seq = c.seq || [0], duty = c.duty ?? 0.5;
          return () => {
            const t = sim.t / sr, ph = (t * hz) % 1;
            const x = wave === 'sine' ? (lo + hi) / 2 + (hi - lo) / 2 * Math.sin(2 * Math.PI * ph) : wave === 'tri' ? lo + (hi - lo) * (ph < 0.5 ? ph * 2 : 2 - ph * 2)
              : wave === 'voice' ? (lo + hi) / 2 + (hi - lo) / 4 * (Math.sin(2 * Math.PI * ph) + 1.2 * Math.sin(6 * Math.PI * ph) + 0.2 * (sim.rand() - 0.5)) : wave === 'steps' ? seq[Math.floor(t * hz) % seq.length] : wave === 'dc' ? hi : ph < duty ? hi : lo;
            nv[s] = x / (V * sim.rail);
          };
        }
        case 'inp': {
          // an input stage: the other module's 1 kΩ output resistor, then Ra in series, Rb up to VDD, Rc down to VSS.
          // Whatever still goes past a rail is caught by the protection diodes (inside the chip, or Schottky ones outside).
          const i = input(c, 'i'), s = slot(c, 'o'), ga = 1 / (EXT_OUT + (c.ra || 0)), gb = c.rb > 0 ? 1 / c.rb : 0, gc = c.rc > 0 ? 1 / c.rc : 0;
          return () => {
            const cl = (c.clamp ? 0.3 : VDIODE) / (V * sim.rail);
            let n = (rd(i) * ga + gb) / (ga + gb + gc);
            const over = n > 1 + cl ? n - 1 - cl : n < -cl ? n + cl : 0;
            if (over) { n -= over; const a = Math.abs(over) * V * sim.rail * (ga + gb + gc); if (a > st.peak) st.peak = a; }
            nv[s] = n;
          };
        }
        case 'npn': {
          // an NPN transistor with a base resistor and a collector resistor up to VDD: any input above about 0.65 V
          // switches it on and pulls the output to 0 V; otherwise the output rests at VDD. Full swing, upside down.
          const i = input(c, 'i'), s = slot(c, 'o');
          return () => { nv[s] = rd(i) * V * sim.rail > VBE ? 0 : 1; };
        }
        case 'cmp': {
          // an LM393 behind a capacitor: the signal swings round the threshold. A low-pass (fc) in front, hysteresis (volts) around it.
          const i = input(c, 'i'), s = slot(c, 'o'), k = c.fc > 0 ? 1 - Math.exp(-2 * Math.PI * c.fc / sr) : 1, kd = 2 * Math.PI * 2 / sr, h = (c.hyst || 0) / 2;
          return () => {
            const x = rd(i) * V * sim.rail; st.dc += (x - st.dc) * kd; st.lp += (x - st.dc - st.lp) * k;
            if (st.lp > h) st.on = 1; else if (st.lp < -h) st.on = 0;
            nv[s] = st.on;
          };
        }
        case 'slope': {
          // up in `rise` seconds, down in `fall`; triggers are ignored until it is done (END high). cv: up to 3 octaves faster.
          const t = input(c, 't'), cv = input(c, 'cv'), so = slot(c, 'o'), se = slot(c, 'e'), up = 1 / (Math.max(c.rise, 1e-4) * sr), dn = 1 / (Math.max(c.fall, 1e-4) * sr);
          return () => {
            const g = rd(t) > 0.5, q = cv[0] >= 0 ? 2 ** (3 * Math.max(0, Math.min(1, rd(cv)))) : 1;
            if (g && !st.t && !st.go) st.go = 1;
            st.t = g;
            if (st.go === 1) { st.x += up * q; if (st.x >= 1) { st.x = 1; st.go = 2; } } else if (st.go === 2) { st.x -= dn * q; if (st.x <= 0) { st.x = 0; st.go = 0; } }
            nv[so] = st.x; nv[se] = st.go ? 0 : 1;
          };
        }
        case 'vac': {
          // the photocell follows the lamp fast upwards (about 5 ms) and slowly down (`fall`)
          const a = input(c, 'a'), k = input(c, 'c'), s = slot(c, 'o'), up = 1 / (0.005 * sr), dn = 1 / ((c.fall || 0.05) * sr);
          return () => { const w = Math.max(0, Math.min(1, rd(k))); st.g += (w - st.g) * (w > st.g ? up : dn); nv[s] = rd(a) * st.g; };
        }
        case 'amp': {
          // LM386: two inputs through equal resistors, a pad (÷ 23), the volume pot, gain 20 to 200; it runs out about 1.7 V from each rail
          const a = input(c, 'a'), b2 = input(c, 'b'), s = slot(c, 'o'), n = (a[0] >= 0) + (b2[0] >= 0) || 1, g = (c.vol ?? 0.5) * (c.gain || 20) / (c.pad ? 23 : 1) / n, kd = 2 * Math.PI * 5 / sr;
          return () => {
            const x = (rd(a) + rd(b2)) * V * sim.rail; if (st.dc === null) st.dc = a[0] >= 0 && typeAt(drv.get(c.id + '.a')) !== 'ext' ? x : 0; st.dc += (x - st.dc) * kd;
            const top = Math.max(0, V * sim.rail / 2 - 1.7), want = (x - st.dc) * g, y = Math.max(-top, Math.min(top, want));
            if (sim.t > sr * 0.4) { st.n++; st.sq += y * y; if (Math.abs(want) > top) st.clip++; if (Math.abs(y) > st.peak) st.peak = Math.abs(y); }
            nv[s] = 0.5 + y / (V * sim.rail);
          };
        }
        default: return () => {};
      }
    });
    if (floats.length) {
      // a floating input: a slow wander (stray charge) with mains hum on top. Seeded, so a board always misbehaves the same way.
      const fl = floats.map(k => { const m = (this.wander = this.wander || new Map()); if (!m.has(k)) m.set(k, { w: 0, r: rng(hash(k)), ph: (hash(k) % 628) / 100 }); return [idx.get('~' + k), m.get(k)]; });
      const hum = 2 * Math.PI * 50 / sr;
      this.fns.unshift(() => {
        for (const [s, q] of fl) {
          q.w += (q.r() - 0.5) * 0.0067;
          if (q.w > 0.42) q.w = 0.84 - q.w; else if (q.w < -0.42) q.w = -0.84 - q.w;
          nv[s] = 0.5 + q.w + 0.08 * Math.sin(hum * sim.t + q.ph);
        }
      });
    }
  }
  /** every output pin's value, as a Map (for drawing and checks) */
  get val() { return new Map(this.keys.map((k, i) => [k, this.v[i]])); }
  get(key) { const i = this.idx.get(key); return i === undefined ? 0 : this.v[i]; }
  /** what an input pin sees */
  in(key) {
    const d = this.drv.get(key);
    if (d !== undefined) return this.get(d);
    const t = this.board.tie[key];
    return t === 'vdd' ? 1 : 0;
  }
  /** one sample: every part reads the old values and writes new ones */
  tick() {
    for (const f of this.fns) f();
    if (this.shorts.length) {                             // two outputs joined: when they disagree both end up stuck in between, and a lot of current flows
      const nv = this.nv;
      let any = false;
      for (const [a, z] of this.shorts) if (nv[a] !== nv[z]) { nv[a] = nv[z] = (nv[a] + nv[z]) / 2; any = true; }
      if (any) this.fight++;
    }
    this.v.set(this.nv);
    if (this.sagBy) {                                     // starved power: the rail settles where the series resistor and all the loads agree
      const { gs, loads, bulk, g0 } = this.sagBy, v = this.v;
      let G = g0 + this.gc;
      for (const [s, g] of loads) G += v[s] * g;
      const target = (gs + this.ic) / (gs + G);
      this.rail = bulk > 0 ? this.rail + (target - this.rail) * (1 - Math.exp(-(gs + G) / (bulk * this.sr))) : target;
      this.gc = 0; this.ic = 0;
    }
    this.sw = this.swn; this.swn = 0;
    this.t++;
  }
  /**
   * The output jack, now. The wires into it mix through their resistors (a passive mixer: the weighted average).
   * Without an output stage on the board, a capacitor takes the DC away and that is that (as in the first chapter).
   * With one (board.outStage), the mix goes through its series resistor, coupling capacitor and divider into the load,
   * and this.volts is what the load really gets.
   */
  outSample() {
    const o = this.outs, g = this.outG, v = this.v, V = this.board.power.v;
    if (!o.length) { this.volts = 0; return 0; }
    let s = 0;
    if (this.stage) {
      const st = this.stage;
      for (let i = 0; i < o.length; i++) s += v[o[i]] * g[i];
      const x = s / this.outGsum * this.rail * V;          // volts at the mixing point
      let y = x;
      if (st.c > 0) { y = st.a * (this.hp[1] + x - this.hp[0]); this.hp[0] = x; this.hp[1] = y; }
      this.volts = y * st.gain;
      return this.volts / V * 0.64;
    }
    for (let i = 0; i < o.length; i++) s += (v[o[i]] * 2 - 1) * g[i];
    const x = s / this.outGsum * this.rail;
    const y = x - this.dc[0] + 0.9975 * this.dc[1];
    this.dc[0] = x; this.dc[1] = y;
    this.volts = y * V / 2;
    return y * 0.32;
  }
  /** n samples of the output; every `every` samples, onSnap(t, values, changes) (for blinking LEDs) */
  run(n, onSnap = null, every = 1600) {
    const out = new Float32Array(n), N = this.keys.length;
    let changes = new Uint32Array(N), last = Float64Array.from(this.v);
    for (let i = 0; i < n; i++) {
      this.tick();
      out[i] = this.outSample();
      if (onSnap) {
        const v = this.v;
        for (let k = 0; k < N; k++) if (last[k] !== v[k]) { changes[k]++; last[k] = v[k]; }
        if ((this.t % every) === 0) {
          const vals = new Map(), ch = new Map();
          this.keys.forEach((key, k) => { vals.set(key, v[k]); ch.set(key, changes[k]); });
          onSnap(this.t, vals, ch);
          changes = new Uint32Array(N);
        }
      }
    }
    return out;
  }
}
function fresh(c) {
  switch (c.type) {
    case '40106': case '4093': return { ph: [0, 0, 0, 0, 0, 0, 0], vc: [0, 0, 0, 0, 0, 0, 0], hi: [1, 1, 1, 1, 1, 1, 1], sa: [0, 0, 0, 0, 0, 0, 0], sb: [0, 0, 0, 0, 0, 0, 0] };
    case '4069': return { amp: {} };
    case '4013': return { q: [0, 0], clk: [false, false] };
    case '4051': return { addr: 0 };
    case '4015': return { bits: [0, 0], clk: [false, false], shifts: 0, n: [0, 0] };
    case '4040': case '4024': return { count: 0, clk: false };
    case '4017': return { step: 0, clk: false, moves: 0 };
    case '4094': return { bits: 0, latch: 0, qs2: 0, clk: false, shifts: 0 };
    case '4046': return { ph: 0, pc: 0, vc: 0.3, sig: false, comp: false, vin: 0, cap: 0, loop: 0 };
    case 'inp': return { peak: 0 };
    case 'cmp': return { on: 0, lp: 0, dc: 0 };
    case 'slope': return { x: 0, go: 0, t: true };
    case 'vac': return { g: 0 };
    case 'amp': return { dc: null, n: 0, sq: 0, clip: 0, peak: 0 };
    default: return {};
  }
}
/** another module's output resistor: Doepfer fits 1 kΩ to most A-100 outputs */
export const EXT_OUT = 1000;
/**
 * The 4046's VCO range, by the rule of thumb in onsemi's MC14046B datasheet:
 *   lowest  (VCOIN at 0 V)    fmin = 1 / (R2 × (C1 + 32 pF))       no R2: 0 Hz
 *   highest (VCOIN at VDD)    fmax = fmin + 1 / (R1 × (C1 + 32 pF))
 * and a straight line in between. (The same page warns that a real chip can be off by a factor of 4.)
 */
export function vcoRange(c) {
  const c1 = (c.c1 || 10e-9) + 32e-12, span = 1 / ((c.r1 || 10e3) * c1), fmin = c.r2 > 0 ? 1 / (c.r2 * c1) : 0;
  return { fmin, span, fmax: fmin + span };
}
/** the 4046's VCO at full control voltage */
export const oscFreq4046 = c => vcoRange(c).fmax;
/**
 * The output stage, if the board has one (board.outStage = { rs, c, ra, rb, load }):
 *   mixing point → Rs (protection) → C (coupling) → Ra (series) → the jack, with Rb from the jack to ground, into the load.
 * Returns what it does: gain (how much of the swing reaches the load), fc (below this the bass thins out), rsrc.
 */
export function outStage(board, sr = SR) {
  const st = board.outStage;
  if (!st) return null;
  const g = (board.wires || []).filter(w => normKey(w[1]) === 'OUT.i').reduce((s, w) => s + 1 / mixOhms(board, normKey(w[0]), 'OUT.i'), 0);
  const rsrc = (g > 0 ? 1 / g : 0) + (st.rs || 0) + (st.ra || 0), load = st.load > 0 ? st.load : 1e9;
  const shunt = st.rb > 0 ? 1 / (1 / st.rb + 1 / load) : load, total = rsrc + shunt;
  const fc = st.c > 0 ? 1 / (2 * Math.PI * st.c * total) : 0;
  return { c: st.c || 0, gain: shunt / total, fc, rsrc, total, a: st.c > 0 ? st.c * total * sr / (st.c * total * sr + 1) : 1 };
}

// ------------------------------------------------------------------ the panel view: each chip as a Lunetta module, jacks in rows

const ampNote = (c, n) => { const cell = (c.cells || {})[n]; return cell && cell.rf > 0 ? 'amp ×' + +(cell.rf / (cell.rin || 10e3)).toPrecision(2) + (cell.cf > 0 ? ', ' + hz(1 / (2 * Math.PI * cell.rf * cell.cf)) : '') : ''; };
const cellNote = (c, n) => { const cell = (c.cells || {})[n]; if (!cell || !(cell.c > 0)) return ''; if (typeof cell.r === 'string') return 'osc: 4017 steps'; if (cell.ldr) return 'osc: LDR'; return 'osc ' + hz(oscFreq(cell.r, cell.c)); };
const quad = [[[1, 2], [3]], [[5, 6], [4]], [[8, 9], [10]], [[12, 13], [11]]];
/** for each chip type: rows of [input pins, output pins, a note about the row] */
export const PANEL = {
  '40106': Object.entries(CELL).map(([n, [a, y]]) => [[a], [y], c => cellNote(c, n)]),
  '4093': Object.entries(NCELL).map(([n, [a, y, g]]) => [[a, g], [y], c => cellNote(c, n)]),
  '4069': Object.entries(CELL).map(([n, [a, y]]) => [[a], [y], c => ampNote(c, n)]),
  '4070': quad, '4081': quad, '4071': quad,
  '4040': [[[10, 11], [9, 7, 6, 5, 3, 2, 4, 13, 12, 14, 15, 1]]],
  '4024': [[[1, 2], [12, 11, 9, 6, 5, 4, 3]]],
  '4017': [[[14, 15, 13], [3, 2, 4, 7, 10, 1, 5, 6, 9, 11, 12]]],
  '4013': [[[3, 5, 4, 6], [1, 2]], [[11, 9, 10, 8], [13, 12]]],
  '4066': [[[1, 13], [2]], [[4, 5], [3]], [[8, 6], [9]], [[11, 12], [10]]],
  '4051': [[[13, 14, 15, 12, 1, 5, 2, 4], []], [[11, 10, 9, 6], [3]]],
  '4046': [[[14, 3, 9, 5], [4, 2, 13], c => 'VCO top ' + hz(oscFreq4046(c))]],
  '4094': [[[2, 3, 1, 15], [4, 5, 6, 7, 14, 13, 12, 11, 9, 10]]],
  '4015': [[[9, 7, 6], [5, 4, 3, 10]], [[1, 15, 14], [13, 12, 11, 2]]],
};

// ------------------------------------------------------------------ what the checks read

/**
 * Run a board silently for a while and say what it does:
 *   freq      { 'U1.2': Hz } every output pin's measured frequency (rising edges a second)
 *   cells     { 'U1:1': { r, c, freq, ldr } } every fitted 40106 oscillator, worked out from R and C
 *   toOut     the output pins wired to the jack     wired  'U1.2>OUT.i' strings for every wire
 *   steps     for each 4017, the steps it went through (in order)
 *   melody    for an oscillator whose resistor comes from a 4017: its pitch at each step
 *   dac       the rungler DAC's values at each shift (0..7)
 *   leds      { LED1: true }   loud  how much comes out of the jack (rms)
 *
 * and, measured once things have settled (the last 60% of the run), the bench instruments of the second chapter:
 *   f2        { 'U1.2': Hz } like freq, settled
 *   pins      { 'U1.2': { lo, hi, mean, wlo, whi } } each output's lowest, highest and average level (fractions of the supply),
 *             and the lowest and highest average over any 50 ms (a pulse whose width sweeps shows up there)
 *   peaks     the strongest frequencies at the output jack: [{ f, a, db }], 0 dB = one full-swing square on its own
 *   wave      the output jack's signal (±1 = ± half the supply)     env { lo, hi }: its loudness over 50 ms windows, quietest and loudest
 *   probe     { key, peaks, wave, ...pins[key] } the same for the pin the meter's probe is on (board.probe)
 *   reg       { 'U2': { states, period } } each shift register's contents after every shift, and after how many shifts it repeats
 *             (a 4015's two halves are 'U2:A' and 'U2:B')
 *   pll       { 'U2': { fmin, fmax, sig, comp, vco, locked, ratio, vin, vlo, vhi, via, track } } each 4046: its range, what it is
 *             following, whether it has locked, its control voltage and how much that ripples, and a reading every 10 ms
 *   out       { vpp, vrms, dc, gain, fc } volts at the load after the output stage
 *   rail      { lo, hi, mean } the chips' supply in volts (it moves when the power is starved)
 *   clamp     { 'J1': mA } the most current the protection diodes had to swallow at each input stage, or wire from outside
 *   margins   [{ key, from, lo, hi, what }] inputs fed with levels the datasheet does not promise to read
 *   ma        a rough battery current in mA        floats  the inputs left floating on a real board
 */
export function analyse(boardIn, { seconds = null, sr = SR } = {}) {
  const board = normalize(boardIn);
  const slow = board.chips.some(c => ['4017', '4094', '4015', '4051'].includes(c.type));
  const secs = seconds ?? (slow ? 6 : 1);
  const sim = new Sim(board, sr);
  const n = Math.round(secs * sr), from = Math.floor(n * 0.4), settled = (n - from) / sr, V = board.power.v;
  const N = sim.keys.length, rises = new Uint32Array(N), rises2 = new Uint32Array(N), prev = new Float64Array(N);
  const lo = new Float64Array(N).fill(Infinity), hi = new Float64Array(N).fill(-Infinity), sum = new Float64Array(N);
  const WIN = Math.round(sr * 0.05), wsum = new Float64Array(N), wlo = new Float64Array(N).fill(Infinity), whi = new Float64Array(N).fill(-Infinity);
  const steps = {}, melody = {}, dac = [];
  const seqOsc = [];
  for (const c of board.chips) if (OSC_CELLS[c.type]) for (const [k, cell] of Object.entries(c.cells)) if (typeof cell.r === 'string') seqOsc.push([c, +k, cell]);
  const seqs = board.chips.filter(c => c.type === '4017').map(c => [c.id, sim.state.get(c.id), 0, -100]), moves = {};
  for (const [id] of seqs) steps[id] = [0];
  let lastDac = -1, lastShift = 0, sum2 = 0;
  const dacChip = board.chips.find(c => c.type === 'dac'), shiftChip = board.chips.find(c => c.type === '4094' || c.type === '4015');
  const levels = new Set(), muxes = board.chips.filter(c => c.type === '4051').map(c => [c.id, sim.state.get(c.id)]), addrs = {};
  for (const [id] of muxes) addrs[id] = [];
  const shiftState = shiftChip && sim.state.get(shiftChip.id), dacSlot = sim.idx.get('DAC.V');
  // shift registers: what they hold after every shift
  const regs = [];
  for (const c of board.chips) {
    const st = sim.state.get(c.id);
    if (c.type === '4094') regs.push({ key: c.id, states: [], seen: 0, count: () => st.shifts, bits: () => st.bits });
    if (c.type === '4015') for (const k of [0, 1]) regs.push({ key: c.id + ':' + 'AB'[k], states: [], seen: 0, count: () => st.n[k], bits: () => st.bits[k] });
  }
  // every 4046: a reading of its control voltage every 10 ms
  const TRK = Math.round(sr * 0.01);
  const plls = board.chips.filter(c => c.type === '4046').map(c => ({ c, st: sim.state.get(c.id), track: new Float32Array(Math.floor(n / TRK)), vlo: Infinity, vhi: -Infinity, vsum: 0, vsum2: 0 }));
  const wave = new Float32Array(n), probeKey = board.probe && sim.idx.has(normKey(board.probe)) ? normKey(board.probe) : null, pslot = probeKey ? sim.idx.get(probeKey) : -1;
  const pwave = probeKey ? new Float32Array(n) : null;
  let envSum = 0, envLo = Infinity, envHi = 0, oLo = Infinity, oHi = -Infinity, oSum = 0, oSum2 = 0, rLo = Infinity, rHi = -Infinity, rSum = 0;
  for (let i = 0; i < n; i++) {
    sim.tick();
    const y = sim.outSample(); sum2 += y * y;
    const v = sim.v, late = i >= from;
    wave[i] = sim.volts / (V / 2);
    if (pwave) pwave[i] = v[pslot] * 2 - 1;
    if (i > 0) for (let k = 0; k < N; k++) if (v[k] > 0.5 && prev[k] <= 0.5) { rises[k]++; if (late) rises2[k]++; }
    prev.set(v);
    if (late) {
      for (let k = 0; k < N; k++) { const x = v[k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; sum[k] += x; wsum[k] += x; }
      const o = sim.volts, r = sim.rail * V;
      if (o < oLo) oLo = o; if (o > oHi) oHi = o; oSum += o; oSum2 += o * o; envSum += o * o;
      if (r < rLo) rLo = r; if (r > rHi) rHi = r; rSum += r;
      if ((i - from) % WIN === WIN - 1) {
        for (let k = 0; k < N; k++) { const m = wsum[k] / WIN; if (m < wlo[k]) wlo[k] = m; if (m > whi[k]) whi[k] = m; wsum[k] = 0; }
        const e = Math.sqrt(envSum / WIN); if (e < envLo) envLo = e; if (e > envHi) envHi = e; envSum = 0;
      }
      for (const p of plls) { const x = p.st.vin; if (x < p.vlo) p.vlo = x; if (x > p.vhi) p.vhi = x; p.vsum += x; p.vsum2 += x * x; }
    }
    if (i % TRK === TRK - 1) for (const p of plls) p.track[(i / TRK) | 0] = p.st.cap;
    for (const g of regs) { const c = g.count(); if (c !== g.seen) { g.seen = c; if (g.states.length < 2048) g.states.push(g.bits()); } }
    for (const sq of seqs) {                                  // a step counts once it has lasted a moment (a reset wire makes a blip)
      const [id, st] = sq;
      if (st.step !== sq[2]) { sq[2] = st.step; sq[3] = i; }
      const l = steps[id];
      if (i - sq[3] === 16 && l[l.length - 1] !== st.step && l.length < 40) l.push(st.step);
    }
    if ((i & 63) === 0) {
      if (dacSlot !== undefined) levels.add(Math.round(v[dacSlot] * 7));
      for (const [id, st] of muxes) { const l = addrs[id]; if (l[l.length - 1] !== st.addr && l.length < 40) l.push(st.addr); }
    }
    if (dacChip && shiftState) {
      if (shiftState.shifts !== lastShift) { lastShift = shiftState.shifts; lastDac = i + 3; }   // a few samples later, the DAC has caught up
      if (lastDac === i && dac.length < 128) dac.push(Math.round(v[dacSlot] * 7));
    }
  }
  const m = n - from;
  const freq = {}, f2 = {}, pins = {};
  sim.keys.forEach((k, i) => {
    if (rises[i]) freq[k] = rises[i] / secs;
    if (rises2[i]) f2[k] = rises2[i] / settled;
    pins[k] = { lo: lo[i], hi: hi[i], mean: sum[i] / m, wlo: Math.min(wlo[i], sum[i] / m), whi: Math.max(whi[i], sum[i] / m) };
  });
  const cells = {};
  for (const c of board.chips) if (OSC_CELLS[c.type]) for (const [k, cell] of Object.entries(c.cells)) {
    if (!(cell.c > 0)) continue;
    const r = typeof cell.r === 'string' ? null : cellOhms(cell, board);
    cells[c.id + ':' + k] = { r, c: cell.c, ldr: !!cell.ldr, from: typeof cell.r === 'string' ? cell.r : null, freq: r ? oscFreq(r, cell.c) : null, out: c.id + '.' + OSC_CELLS[c.type][k][1], chip: c.type,
      gate: OSC_CELLS[c.type][k][2] ? (board.wires.find(w => w[1] === c.id + '.' + OSC_CELLS[c.type][k][2]) || [])[0] || null : null };
  }
  for (const [c, k, cell] of seqOsc) {
    const seq = board.chips.find(x => x.id === cell.r);
    melody[c.id + ':' + k] = (steps[cell.r] || []).map(s => (seq && seq.steps && seq.steps[s] > 0 ? oscFreq(seq.steps[s], cell.c) : 0));
  }
  const leds = {};
  for (const c of board.chips) if (c.type === 'led') leds[c.id] = sim.in(c.id + '.i') > 0.5;
  const toOut = board.wires.filter(w => w[1] === 'OUT.i').map(w => w[0]);

  // the instruments
  for (const [id, st] of seqs) moves[id] = st.moves / secs;       // steps a second, glitches and all
  const reg = {};
  for (const g of regs) reg[g.key] = { states: g.states, period: periodOf(g.states, Math.min(16, g.states.length >> 2)) };
  const pll = {};
  for (const p of plls) {
    const id = p.c.id, range = vcoRange(p.c), src = k => sim.drv.get(id + '.' + k);
    const fs = f2[src(14)] || 0, fc = f2[src(3)] || 0, fv = f2[id + '.4'] || 0;
    const via = src(9) === id + '.13' ? 'pc2' : src(9) === id + '.2' ? 'pc1' : null;
    pll[id] = { fmin: range.fmin, fmax: range.fmax, sig: fs, comp: fc, vco: fv, via, vin: p.vsum / m, vlo: p.vlo, vhi: p.vhi, ripple: Math.sqrt(Math.max(0, p.vsum2 / m - (p.vsum / m) ** 2)), track: p.track, dt: TRK / sr,
      locked: !!via && fs > 0 && Math.abs(fs - fc) <= 1.5 / settled, ratio: fs > 0 ? fv / fs : 0 };
  }
  const clamp = {};
  for (const c of board.chips) if (c.type === 'inp') clamp[c.id] = sim.state.get(c.id).peak * 1000;
  for (const [a, z] of board.wires) {                     // straight from outside into a chip: only the other module's 1 kΩ limits the diode current
    const x = board.chips.find(q => q.id === splitKey(a).id), zc = board.chips.find(q => q.id === splitKey(z).id);
    if (!x || x.type !== 'ext' || !zc || !CHIPS[zc.type]) continue;
    const top = x.wave === 'steps' ? Math.max(...(x.seq || [0])) : x.hi ?? 5, bot = x.wave === 'steps' ? Math.min(...(x.seq || [0])) : x.wave === 'dc' ? top : x.lo ?? 0;
    clamp[z] = Math.max(0, top - V - VDIODE, -bot - VDIODE) / EXT_OUT * 1000;
  }
  // the LM386s: volts at the 8 ohm speaker's peak, watts into it, and how much of the time the amplifier has run out
  const amps386 = {};
  for (const c of board.chips) if (c.type === 'amp') { const a = sim.state.get(c.id), k = a.n || 1; amps386[c.id] = { peak: a.peak, watts: a.sq / k / 8, clipped: a.clip / k }; }
  const margins = [];
  for (const [a, z] of board.wires) {
    const { id, pin } = splitKey(z), c = board.chips.find(q => q.id === id), p = pins[a];
    if (!c || !CHIPS[c.type] || !p || p.hi - p.lo < 0.05) continue;
    if ((c.type === '4066' && [1, 4, 8, 11].includes(+pin)) || (c.type === '4051' && MUX.includes(+pin)) || (c.type === '4046' && +pin === 9) || ampAt(board, z)) continue;   // inputs meant for in-between voltages
    if (OSC_CELLS[c.type]) { const u = OSC_CELLS[c.type][cellOfPin(+pin, c.type)]; if (u && u[0] === +pin && c.cells[cellOfPin(+pin, c.type)]) continue; }
    const schmitt = c.type === '40106' || c.type === '4093', up = schmitt ? 0.6 : VIH, dn = schmitt ? 0.4 : VIL, pc = x => Math.round(x * 100) + '%', vv = x => +(x * V).toFixed(1) + ' V';
    if (p.hi < up && p.hi > dn) margins.push({ key: z, from: a, lo: p.lo, hi: p.hi, what: schmitt
      ? `${pinName(board, z)} only ever gets ${vv(p.hi)} (${pc(p.hi)} of the supply): a Schmitt input does not flip until about 60% (${vv(0.6)})`
      : `${pinName(board, z)} gets a high of ${vv(p.hi)}, ${pc(p.hi)} of the supply: the datasheet only promises to read high above 70% (${vv(VIH)})` });
    else if (p.lo > dn && p.lo < up) margins.push({ key: z, from: a, lo: p.lo, hi: p.hi, what: `${pinName(board, z)} gets a low of ${vv(p.lo)}, ${pc(p.lo)} of the supply: the datasheet only promises to read low below ${schmitt ? '40' : '30'}% (${vv(dn)})` });
  }
  const stage = outStage(board, sr);
  // a rough battery current: outputs driving the mixer and LEDs, oscillators filling capacitors, and anything going wrong
  const fl = board.real ? floating(board) : [];
  let amps = 1e-6 * board.chips.filter(c => CHIPS[c.type]).length;
  for (const a of toOut) amps += (pins[a] ? pins[a].mean : 0) * V / mixOhms(board, a, 'OUT.i') / 2;
  for (const c of board.chips) if (c.type === 'led') { const d = sim.drv.get(c.id + '.i'); if (d && pins[d]) amps += pins[d].mean * Math.max(0, V - 1.8) / 2200; }
  for (const c of Object.values(cells)) if (c.r > 0) amps += V / c.r / 4;
  amps += 0.015 * sim.fight / n + 0.0008 * fl.length;
  if (board.power.starve > 0) amps = Math.max(0, V - rSum / m) / board.power.starve;   // starved: it all comes through the one resistor, so Ohm's law says it exactly
  const probe = probeKey ? { key: probeKey, wave: pwave, peaks: spectrum(pwave, sr), freq: f2[probeKey] || 0, ...pins[probeKey] } : null;
  return {
    ok: true, board, freq, cells, toOut, wired: board.wires.map(w => w[0] + '>' + w[1]), steps, melody, dac, leds,
    loud: Math.sqrt(sum2 / n), seconds: secs, warnings: inspect(board), dacLevels: [...levels].sort((a, b) => a - b), mux: addrs,
    pc2: board.chips.filter(c => c.type === '4046').map(c => ({ id: c.id, vin: sim.state.get(c.id).vin })),
    f2, pins, wave, sr, peaks: toOut.length ? spectrum(wave, sr) : [], env: { lo: envLo === Infinity ? 0 : envLo, hi: envHi }, probe, reg, pll, amps: amps386,
    out: { vpp: toOut.length ? oHi - oLo : 0, vrms: Math.sqrt(Math.max(0, oSum2 / m - (oSum / m) ** 2)), dc: oSum / m, gain: stage ? stage.gain : 1, fc: stage ? stage.fc : 19 },
    rail: { lo: rLo, hi: rHi, mean: rSum / m }, moves, clamp, margins, ma: amps * 1000, floats: fl, fights: sim.fight / n,
  };
}

/** helpers for checks */
export const wiredTo = (r, to) => r.board.wires.filter(w => w[1] === normKey(to)).map(w => w[0]);
export const has = (r, from, to) => r.wired.includes(normKey(from) + '>' + normKey(to));
/** the 40106 oscillator (cell key 'U1:1') whose output pin is `key` */
export const cellAt = (r, key) => Object.entries(r.cells).find(([, c]) => c.out === key);
export const cellOf = cellOfPin;

// ------------------------------------------------------------------ is it safe to build? (lesson 8)

/** what a careful builder would fix before switching on: a list of { what, fix, key? } */
export function inspect(boardIn) {
  const b = normalize(boardIn), out = [];
  const pw = b.power;
  if (pw.v > 18) out.push({ what: `${pw.v} V is more than CMOS chips take (3 to 18 V for the 4000B series, 20 V absolute maximum)`, fix: 'use a 9 V battery' });
  else if (pw.v < 3) out.push({ what: `${pw.v} V is too little: the 4000 series wants 3 V or more`, fix: 'use a 9 V battery' });
  for (const c of b.chips) if (CHIPS[c.type] && !pw.decouple[c.id]) out.push({ what: `${c.id} has no 100 nF capacitor across its power pins`, fix: 'fit a decoupling capacitor', id: c.id });
  const driven = new Set(b.wires.map(w => w[1]));
  for (const c of b.chips) {
    const def = CHIPS[c.type];
    if (!def) continue;
    for (const pin of def.ins) {
      const key = c.id + '.' + pin;
      if (driven.has(key) || b.tie[key]) continue;
      if (OSC_CELLS[c.type] && OSC_CELLS[c.type][cellOfPin(pin, c.type)][0] === pin && c.cells[cellOfPin(pin, c.type)] && c.cells[cellOfPin(pin, c.type)].c > 0) continue;   // an oscillator's input is its capacitor
      if (ampAt(b, key)) continue;                                                                                    // an amplifier's input is held by its feedback resistor
      out.push({ what: `${c.id} pin ${pin} (${def.pin[pin]}) is floating: an unconnected CMOS input wanders, buzzes and wastes power`, fix: 'tie it to VSS or VDD', key });
    }
  }
  if (b.chips.some(c => CHIPS[c.type]) && !pw.protect) out.push({ what: 'the chip outputs go straight to the patch points: patch two outputs together by mistake and they fight', fix: 'a 1 kΩ resistor in series with every output jack' });
  if (b.wires.some(w => w[1] === 'OUT.i')) {
    if (!pw.outCap) out.push({ what: 'the output has no coupling capacitor: a 9 V square has DC on it that a mixer input shouldn\'t get', fix: 'add a 10 µF capacitor in series' });
    if (!pw.outPot) out.push({ what: 'the output is full strength: 9 V peak to peak is far louder than a line input (about 1 V) expects', fix: 'add a 10 kΩ resistor and a volume pot' });
  }
  return out;
}

// ------------------------------------------------------------------ numbers, said nicely

export function ohms(r) {
  if (!(r > 0)) return '—';
  if (r >= 1e6) return +(r / 1e6).toPrecision(3) + ' MΩ';
  if (r >= 1e3) return +(r / 1e3).toPrecision(3) + ' kΩ';
  return Math.round(r) + ' Ω';
}
export function farads(c) {
  if (!(c > 0)) return '—';
  if (c >= 1e-6) return +(c * 1e6).toPrecision(3) + ' µF';
  if (c >= 1e-9) return +(c * 1e9).toPrecision(3) + ' nF';
  return +(c * 1e12).toPrecision(3) + ' pF';
}
export const hz = f => (!(f > 0) ? '—' : f >= 1000 ? +(f / 1000).toPrecision(3) + ' kHz' : f >= 10 ? Math.round(f) + ' Hz' : +f.toPrecision(2) + ' Hz');
/** the nearest note name for a frequency */
export function noteName(f) {
  if (!(f > 20)) return '';
  const m = Math.round(69 + 12 * Math.log2(f / 440));
  return ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}
/** the capacitors in the drawer */
export const DRAWER = [1e-9, 2.2e-9, 4.7e-9, 10e-9, 22e-9, 47e-9, 100e-9, 220e-9, 470e-9, 1e-6, 2.2e-6, 4.7e-6, 10e-6];
