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
    pin: p({ 1: 'CLK B', 2: 'Q4A', 3: 'Q3A', 4: 'Q2A', 5: 'Q1A', 6: 'RST A', 7: 'D A', 8: 'VSS', 9: 'CLK A', 10: 'Q4B', 11: 'Q3B', 12: 'Q2B', 13: 'Q1B', 14: 'RST B', 15: 'D B', 16: 'VDD' }),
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
    outs: [4, 5, 6, 7, 9, 11, 12, 13, 14], ins: [1, 2, 3, 15] },
};
/** the made-up parts around the chips */
export const PARTS = {
  switch: { name: 'switch', outs: ['o'], ins: [] },
  led: { name: 'LED', outs: [], ins: ['i'] },
  dac: { name: 'DAC', what: 'three resistors that turn three bits into a voltage', outs: ['V'], ins: ['0', '1', '2'] },
  out: { name: 'output jack', outs: [], ins: ['i'] },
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
const SR4 = [{ clk: 9, d: 7, rst: 6, q: [5, 4, 3, 2] }, { clk: 1, d: 15, rst: 14, q: [13, 12, 11, 10] }];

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
  return id + (chip.type === 'dac' ? ' ' + pin : '');
}

/** a tidy copy of a board: wires point from an output to an input, nothing doubled */
export function normalize(b) {
  const board = JSON.parse(JSON.stringify(b || {}));
  board.chips = board.chips || [];
  for (const c of board.chips) if (OSC_CELLS[c.type]) {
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
    if (pinKind(board, a) !== 'out' || pinKind(board, z) !== 'in') continue;
    const k = a + '>' + z;
    if (seen.has(k)) continue;
    seen.add(k);
    wires.push([a, z]);
  }
  // an input has one driver (the last wire wins), except the output jack, which mixes
  const last = new Map();
  for (const w of wires) if (w[1] !== 'OUT.i') last.set(w[1], w);
  board.wires = wires.filter(w => w[1] === 'OUT.i' || last.get(w[1]) === w);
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
  next.wires = (next.wires || []).filter(w => to === 'OUT.i' || normKey(w[1]) !== to);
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

/**
 * A running board. sim.run(n) gives n samples of the output jack; sim.set(board) swaps in a
 * changed board without restarting (oscillators keep their phase, counters keep counting).
 * Inside, every output pin gets a slot in an array, and every part becomes a little function
 * that reads the slots of the pins wired to it: fast enough to run several boards at 48 kHz.
 */
export class Sim {
  constructor(board, sr = SR) {
    this.sr = sr;
    this.t = 0;
    this.state = new Map();     // per part id: phases, counts...
    this.keys = []; this.v = new Float64Array(0);
    this.dc = [0, 0];
    this.set(board);
  }
  set(board) {
    this.board = normalize(board);
    const b = this.board, sr = this.sr;
    const old = new Map(this.keys.map((k, i) => [k, this.v[i]]));
    const keys = [];
    for (const c of b.chips) {
      if (CHIPS[c.type]) for (const n of CHIPS[c.type].outs) keys.push(c.id + '.' + n);
      else if (PARTS[c.type]) for (const n of PARTS[c.type].outs) keys.push(c.id + '.' + n);
    }
    const idx = new Map(keys.map((k, i) => [k, i]));
    const v = new Float64Array(keys.length), nv = new Float64Array(keys.length);
    keys.forEach((k, i) => { v[i] = nv[i] = old.get(k) ?? 0; });
    this.keys = keys; this.idx = idx; this.v = v; this.nv = nv;
    const drv = new Map(), outs = [];
    for (const [a, z] of b.wires) { if (z === 'OUT.i') outs.push(idx.get(a)); else drv.set(z, a); }
    this.drv = drv; this.outs = outs;
    for (const c of b.chips) if (!this.state.has(c.id)) this.state.set(c.id, fresh(c));
    // what each input reads: [slot or -1, the value when nothing drives it]
    const input = (c, pin) => {
      const key = c.id + '.' + pin, d = drv.get(key);
      if (d !== undefined) return [idx.get(d), 0];
      const t = b.tie[key];
      return [-1, t === 'vdd' ? 1 : t === 'vss' ? 0 : ((DEFAULT_IN[c.type] || {})[pin] ?? 0)];
    };
    const rd = ([s, d]) => (s >= 0 ? v[s] : d);
    const slot = (c, pin) => idx.get(c.id + '.' + pin);
    const analog = key => key && (key.startsWith('DAC.') || (() => { const { id, pin } = splitKey(key); const x = b.chips.find(q => q.id === id); return x && x.type === '4046' && pin === '13'; })());
    this.fns = b.chips.map(c => {
      const st = this.state.get(c.id);
      switch (c.type) {
        case '40106': case '4093': {
          const parts = [], units = OSC_CELLS[c.type], nand = c.type === '4093';
          for (const n of Object.keys(units).map(Number)) {
            const [a, y, gpin] = units[n], cell = c.cells[n], ys = slot(c, y), ia = input(c, a), ig = gpin ? input(c, gpin) : null;
            if (cell && cell.c > 0) {                               // an oscillator: R from output to input, C from input to ground
              const srcKey = drv.get(c.id + '.' + a), isCv = analog(srcKey), depth = cell.depth ?? 2;
              let seq = null, fixed = 0;
              if (typeof cell.r === 'string') { const sc = b.chips.find(q => q.id === cell.r && q.type === '4017'); seq = sc ? [this.state.get(sc.id), (sc.steps || []).map(r => oscFreq(r, cell.c))] : null; }
              else fixed = oscFreq(cellOhms(cell, b), cell.c);
              parts.push(() => {
                let f = seq ? (seq[1][seq[0].step] || 0) : fixed, run = f > 0;
                if (ia[0] >= 0) { if (isCv) f *= Math.pow(2, depth * v[ia[0]]); else run = run && v[ia[0]] > 0.5; }   // a voltage pushes the pitch; a gate starts and stops it
                if (ig) run = run && rd(ig) > 0.5;                  // the 4093's other input: high lets it sing, low holds it
                if (!run) { st.ph[n] = 0; nv[ys] = 1; return; }
                f = Math.min(f, sr / 2.2);
                const ph = st.ph[n] + f / sr;
                st.ph[n] = ph - Math.floor(ph);
                nv[ys] = st.ph[n] < 0.5 ? 1 : 0;
              });
            } else if (nand) parts.push(() => { nv[ys] = rd(ia) > 0.5 && rd(ig) > 0.5 ? 0 : 1; });   // a plain NAND
            else parts.push(() => { nv[ys] = rd(ia) > 0.5 ? 0 : 1; });   // a plain inverter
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
            else if (clk && !st.clk[k]) st.q[k] = rd(f.d) > 0.5 ? 1 : 0;   // on the rising edge, Q takes D
            st.clk[k] = clk;
            nv[f.q] = st.q[k]; nv[f.nq] = 1 - st.q[k];
          });
        }
        case '4066': {
          const sw = SW.map(([i, ct, o]) => [input(c, i), input(c, ct), slot(c, o)]);
          return () => { for (const [i, ct, o] of sw) nv[o] = rd(ct) > 0.5 ? rd(i) : 0; };      // closed: in goes through; open: nothing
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
            else if (clk && !st.clk[k]) { st.bits[k] = ((st.bits[k] << 1) | (rd(x.d) > 0.5 ? 1 : 0)) & 15; st.shifts++; }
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
            else if (st.clk && !clk) st.count = (st.count + 1) % size;      // counts on the falling edge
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
            else if (clk && !st.clk && !(rd(en) > 0.5)) { st.step = (st.step + 1) % 10; st.moves++; }   // rising edge
            st.clk = clk;
            for (let k = 0; k < 10; k++) nv[q[k]] = st.step === k ? 1 : 0;
            nv[co] = st.step < 5 ? 1 : 0;
          };
        }
        case '4094': {
          const ck = input(c, 3), d = input(c, 2), q = [], qs = slot(c, 9);
          for (let k = 1; k <= 8; k++) q.push(slot(c, Q4094[k]));
          return () => {
            const clk = rd(ck) > 0.5;
            if (clk && !st.clk) { st.bits = ((st.bits << 1) | (rd(d) > 0.5 ? 1 : 0)) & 255; st.shifts++; }
            st.clk = clk;
            for (let k = 0; k < 8; k++) nv[q[k]] = (st.bits >> k) & 1;
            nv[qs] = (st.bits >> 7) & 1;
          };
        }
        case '4046': {
          const sg = input(c, 14), cp = input(c, 3), ih = input(c, 5), vi = input(c, 9);
          const loop = drv.get(c.id + '.9') === c.id + '.13';
          const tc = 1 / ((c.r3 || 100e3) * (c.c2 || 1e-6) * sr), damp = c.r4ratio ?? 0.08, top = oscFreq4046(c), cv = c.cv ?? 0.5;
          const sVco = slot(c, 4), sPc1 = slot(c, 2), sPc2 = slot(c, 13);
          return () => {
            const sig = rd(sg) > 0.5, comp = rd(cp) > 0.5;
            // phase comparator 2: pulses up when the signal's edge comes first, down when the comparator's does
            if (sig && !st.sig) st.pc = st.pc < 0 ? 0 : 1;
            if (comp && !st.comp) st.pc = st.pc > 0 ? 0 : -1;
            st.sig = sig; st.comp = comp;
            let vin;
            if (loop) {                                              // PC2 through the loop filter (R3, R4, C2) into the VCO
              const tgt = st.pc > 0 ? 1 : 0;
              if (st.pc) st.vc += (tgt - st.vc) * tc;
              vin = Math.max(0, Math.min(1, st.vc + (st.pc ? (tgt - st.vc) * damp : 0)));
            } else vin = vi[0] >= 0 ? v[vi[0]] : cv;
            st.vin = vin;
            const f = rd(ih) > 0.5 ? 0 : Math.min(top * vin, sr / 2.2);
            st.ph += f / sr; st.ph -= Math.floor(st.ph);
            nv[sVco] = f > 0 ? (st.ph < 0.5 ? 1 : 0) : 0;
            nv[sPc1] = sig !== comp ? 1 : 0;
            nv[sPc2] = st.pc > 0 ? 1 : st.pc < 0 ? 0 : 0.5;
          };
        }
        case 'switch': { const s = slot(c, 'o'), on = c.on ? 1 : 0; return () => { nv[s] = on; }; }
        case 'dac': {
          const i0 = input(c, '0'), i1 = input(c, '1'), i2 = input(c, '2'), s = slot(c, 'V');
          return () => { nv[s] = ((rd(i0) > 0.5) + 2 * (rd(i1) > 0.5) + 4 * (rd(i2) > 0.5)) / 7; };
        }
        default: return () => {};
      }
    });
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
    this.v.set(this.nv);
    this.t++;
  }
  /** the output jack, now: the wires into it mix through resistors, then a capacitor takes away the DC */
  outSample() {
    const o = this.outs, v = this.v;
    if (!o.length) return 0;
    let s = 0;
    for (let i = 0; i < o.length; i++) s += v[o[i]] * 2 - 1;
    const x = s / o.length;
    const y = x - this.dc[0] + 0.9975 * this.dc[1];
    this.dc[0] = x; this.dc[1] = y;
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
    case '40106': case '4093': return { ph: [0, 0, 0, 0, 0, 0, 0] };
    case '4013': return { q: [0, 0], clk: [false, false] };
    case '4051': return { addr: 0 };
    case '4015': return { bits: [0, 0], clk: [false, false], shifts: 0 };
    case '4040': case '4024': return { count: 0, clk: false };
    case '4017': return { step: 0, clk: false, moves: 0 };
    case '4094': return { bits: 0, clk: false, shifts: 0 };
    case '4046': return { ph: 0, pc: 0, vc: 0.3, sig: false, comp: false, vin: 0 };
    default: return {};
  }
}
/** the 4046's VCO at full control voltage: roughly 1 / (R1 * C1) */
export const oscFreq4046 = c => oscFreqTop(c.r1 || 10e3, c.c1 || 10e-9);
const oscFreqTop = (r1, c1) => 1 / (r1 * c1);

// ------------------------------------------------------------------ the panel view: each chip as a Lunetta module, jacks in rows

const cellNote = (c, n) => { const cell = (c.cells || {})[n]; if (!cell || !(cell.c > 0)) return ''; if (typeof cell.r === 'string') return 'osc: 4017 steps'; if (cell.ldr) return 'osc: LDR'; return 'osc ' + hz(oscFreq(cell.r, cell.c)); };
const quad = [[[1, 2], [3]], [[5, 6], [4]], [[8, 9], [10]], [[12, 13], [11]]];
/** for each chip type: rows of [input pins, output pins, a note about the row] */
export const PANEL = {
  '40106': Object.entries(CELL).map(([n, [a, y]]) => [[a], [y], c => cellNote(c, n)]),
  '4093': Object.entries(NCELL).map(([n, [a, y, g]]) => [[a, g], [y], c => cellNote(c, n)]),
  '4070': quad, '4081': quad, '4071': quad,
  '4040': [[[10, 11], [9, 7, 6, 5, 3, 2, 4, 13, 12, 14, 15, 1]]],
  '4024': [[[1, 2], [12, 11, 9, 6, 5, 4, 3]]],
  '4017': [[[14, 15, 13], [3, 2, 4, 7, 10, 1, 5, 6, 9, 11, 12]]],
  '4013': [[[3, 5, 4, 6], [1, 2]], [[11, 9, 10, 8], [13, 12]]],
  '4066': [[[1, 13], [2]], [[4, 5], [3]], [[8, 6], [9]], [[11, 12], [10]]],
  '4051': [[[13, 14, 15, 12, 1, 5, 2, 4], []], [[11, 10, 9, 6], [3]]],
  '4046': [[[14, 3, 9, 5], [4, 2, 13], c => 'VCO top ' + hz(oscFreq4046(c))]],
  '4094': [[[2, 3], [4, 5, 6, 7, 14, 13, 12, 11, 9]]],
  '4015': [[[9, 7, 6], [5, 4, 3, 2]], [[1, 15, 14], [13, 12, 11, 10]]],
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
 */
export function analyse(boardIn, { seconds = null, sr = SR } = {}) {
  const board = normalize(boardIn);
  const slow = board.chips.some(c => ['4017', '4094', '4015', '4051'].includes(c.type));
  const secs = seconds ?? (slow ? 6 : 1);
  const sim = new Sim(board, sr);
  const n = Math.round(secs * sr);
  const N = sim.keys.length, rises = new Uint32Array(N), prev = new Float64Array(N);
  const steps = {}, melody = {}, dac = [];
  const seqOsc = [];
  for (const c of board.chips) if (OSC_CELLS[c.type]) for (const [k, cell] of Object.entries(c.cells)) if (typeof cell.r === 'string') seqOsc.push([c, +k, cell]);
  const seqs = board.chips.filter(c => c.type === '4017').map(c => [c.id, sim.state.get(c.id), 0, -100]);
  for (const [id] of seqs) steps[id] = [0];
  let lastDac = -1, lastShift = 0, sum2 = 0;
  const dacChip = board.chips.find(c => c.type === 'dac'), shiftChip = board.chips.find(c => c.type === '4094' || c.type === '4015');
  const levels = new Set(), muxes = board.chips.filter(c => c.type === '4051').map(c => [c.id, sim.state.get(c.id)]), addrs = {};
  for (const [id] of muxes) addrs[id] = [];
  const shiftState = shiftChip && sim.state.get(shiftChip.id), dacSlot = sim.idx.get('DAC.V');
  for (let i = 0; i < n; i++) {
    sim.tick();
    const y = sim.outSample(); sum2 += y * y;
    const v = sim.v;
    if (i > 0) for (let k = 0; k < N; k++) if (v[k] > 0.5 && prev[k] <= 0.5) rises[k]++;
    prev.set(v);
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
  const freq = {};
  sim.keys.forEach((k, i) => { if (rises[i]) freq[k] = rises[i] / secs; });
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
  return {
    ok: true, board, freq, cells, toOut, wired: board.wires.map(w => w[0] + '>' + w[1]), steps, melody, dac, leds,
    loud: Math.sqrt(sum2 / n), seconds: secs, warnings: inspect(board), dacLevels: [...levels].sort((a, b) => a - b), mux: addrs,
    pc2: board.chips.filter(c => c.type === '4046').map(c => ({ id: c.id, vin: sim.state.get(c.id).vin })),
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
  if (pw.v > 15) out.push({ what: `${pw.v} V is more than CMOS chips take (15 V for the 4000 series, 18 V absolute maximum)`, fix: 'use a 9 V battery' });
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
