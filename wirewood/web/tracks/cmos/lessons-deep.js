// cmos, the deep chapter: an instrument of your own. Eight lessons on shift registers, XOR, the 4046's loop,
// logic chips used as analog ones, the way in and out of the box, and finding what is wrong with a board.
// Every check measures the board with sim.js (S.analyse) and measure.js: the wiring itself is never judged.
import * as S from './sim.js';
import * as M from './measure.js';

const osc = (r, c, x = {}) => ({ r, c, ...x });
const rFor = (f, c) => +(1 / (S.K * f * c)).toPrecision(3);
const at = (f, c = 100e-9, x = {}) => osc(rFor(f, c), c, x);          // an oscillator at f Hz
const B = (chips, wires = [], x = {}) => ({ chips, wires, ...x });
const U = (id, type, x = {}) => ({ id, type, ...x });
const pc = x => Math.round(x * 100) + '%';
const V = (r, x) => (x * r.board.power.v).toFixed(1) + ' V';
const states = (r, id) => (r.reg[id] || { states: [] }).states;
const silent = r => !r.toOut.length ? 'Nothing is wired to OUT yet: drag from an output pin to the OUT jack.' : r.loud < 0.004 ? 'OUT has a wire, but nothing is moving on it.' : null;
/** how strong a tone is at the jack, in dB, from the settled part of the run (0 dB: the fundamental of a full-swing square) */
const toneAt = (r, f) => M.db(M.toneLevel(r.wave.subarray(Math.floor(r.wave.length * 0.4)), r.sr, f) / M.SQUARE1);
const freqs = r => Object.values(r.cells).map(c => r.f2[c.out] || 0);

// ------------------------------------------------------------------ boards that several steps share

/** the CD4015: stage 1 to 8, when the two halves are chained */
const Q8 = [5, 4, 3, 10, 13, 12, 11, 2];
const CLOCKS = [['U1.2', 'U2.9'], ['U1.2', 'U2.1']];
const leds = [1, 2, 3, 4].map(n => U('L' + n, 'led')), ledWires = [1, 2, 3, 4].map(n => ['U2.' + Q8[n - 1], `L${n}.i`]);
const shiftFirst = (on, wires = []) => B([U('U1', '40106', { cells: { 1: at(2, 1e-6) } }), U('U2', '4015'), U('S1', 'switch', { on }), ...leds], [['S1.o', 'U2.7'], ...ledWires, ...wires]);
const twisted = (wires = []) => B([U('U1', '40106', { cells: { 1: at(8, 1e-6), 3: at(220) } }), U('U2', '4015')], [['U1.2', 'U2.9'], ['U2.5', 'U1.5'], ['U1.6', 'OUT.i'], ...wires]);
const DACS = [['U2.5', 'DAC.0'], ['U2.3', 'DAC.1'], ['U2.12', 'DAC.2'], ['DAC.V', 'U1.5'], ['U1.6', 'OUT.i']];
const chain = (wires, cells = {}, more = []) => B([U('U1', '40106', { cells: { 1: at(8, 1e-6), 3: at(150, 100e-9, { depth: 2 }), ...cells } }), U('U2', '4015'), ...more, U('DAC', 'dac')], [...CLOCKS, ...DACS, ...wires]);
const evolve = (wires = []) => chain([['U2.10', 'U2.15'], ['U2.2', 'U3.1'], ['U3.3', 'U2.7'], ...wires], { 4: at(0.37, 4.7e-6) }, [U('U3', '4070')]);

/** a register whose data comes from the XOR of two stages; the second gate and S1 turn it into an XNOR */
const lfsr = (a, b, on, hz, x = {}) => B([U('U1', '40106', { cells: { 1: at(hz, x.c || 1e-6), ...(x.tone ? {} : { 3: at(150, 100e-9, { depth: 2 }) }) } }), U('U2', '4015'), U('U3', '4070'), U('S1', 'switch', { on }), ...(x.tone ? [] : [U('DAC', 'dac')])],
  [...CLOCKS, ['U2.10', 'U2.15'], [`U2.${Q8[a - 1]}`, 'U3.1'], [`U2.${Q8[b - 1]}`, 'U3.2'], ['U3.3', 'U3.5'], ['S1.o', 'U3.6'], ['U3.4', 'U2.7'],
    ...(x.tone ? [['U2.5', 'OUT.i']] : [['U2.5', 'DAC.0'], ['U2.4', 'DAC.1'], ['U2.3', 'DAC.2'], ['DAC.V', 'U1.5'], ['U1.6', 'OUT.i']])]);
const wantPeriod = n => r => {
  const g = r.reg['U2:A'];
  if (!g || !g.states.length) return 'The register isn\'t moving: its clock (pin 9) needs the oscillator.';
  if (g.period === n) return true;
  if (g.period === 1) return 'The register is stuck: the same bits after every clock. Is S1 up, and does something reach the data input, pin 7?';
  return g.period ? `This pattern repeats after ${g.period} steps; you want ${n}. Which two stages feed the XOR?` : `No repeat seen in ${g.states.length} steps, so it is longer than ${n}. Which two stages feed the XOR?`;
};

const pair = (f1, f2, wires) => B([U('U1', '40106', { cells: { 1: at(f1), 2: at(f2) } }), U('U2', '4070')], wires);
const RING = [['U1.2', 'U2.1'], ['U1.4', 'U2.2'], ['U2.3', 'OUT.i']];
/** the jack must carry the sum and the difference of the board's two oscillators, and neither of the originals */
const sumAndDifference = r => {
  const s = silent(r); if (s) return s;
  const [a, b] = freqs(r).filter(f => f > 0), sum = a + b, dif = Math.abs(a - b), d = [sum, dif].map(f => M.peakNear(r.peaks, f, 6)), o = [a, b].map(f => M.peakNear(r.peaks, f, 6));
  if (o.some(p => p && p.db > -10)) return `One of the originals still comes through: ${r.peaks.slice(0, 2).map(p => S.hz(p.f)).join(' and ')}. OUT should hear only the XOR gate's output, and the gate needs a different oscillator on each input.`;
  return d.every(p => p && p.db > -8) ? true : `Loudest at the jack: ${r.peaks.slice(0, 2).map(p => S.hz(p.f)).join(' and ')}. You are after ${S.hz(sum)} and ${S.hz(dif)}: do both oscillators reach the same XOR gate?`;
};
const phase = tap => B([U('U1', '40106', { cells: { 1: at(1760, 10e-9) } }), U('U2', '4015'), U('U3', '4070')],
  [['U1.2', 'U2.9'], ['U2.10', 'U1.3'], ['U1.4', 'U2.7'], ['U2.5', 'U3.1'], ['U2.' + tap, 'U3.2'], ['U3.3', 'OUT.i']], { probe: 'U3.3' });

const loop = (sig, x, wires, more = [], cells = {}) => B([...(sig ? [U('U1', '40106', { cells: { 1: at(sig), ...cells } })] : []), U('U2', '4046', x), ...more], [...(sig ? [['U1.2', 'U2.14']] : []), ['U2.4', 'OUT.i'], ...wires]);
const times16 = x => loop(55, { c2: 470e-9, ...x }, [['U2.4', 'U3.10'], ['U3.5', 'U2.3'], ['U2.13', 'U2.9']], [U('U3', '4040')]);
const glide = c2 => B([U('U1', '40106', { cells: { 1: at(220), 2: at(440), 3: at(0.5, 2.2e-6) } }), U('U3', '4051'), U('U2', '4046', { r1: 47e3, c1: 22e-9, r3: 100e3, c2 })],
  [['U1.6', 'U3.11'], ['U1.2', 'U3.13'], ['U1.4', 'U3.14'], ['U3.3', 'U2.14'], ['U2.4', 'U2.3'], ['U2.13', 'U2.9'], ['U2.4', 'OUT.i']]);

const quiet = { lo: -0.2, hi: 0.2, hz: 220, wave: 'sine' };
const amp = (cells, wires) => B([U('X1', 'ext', quiet), U('U1', '4069', { cells })], [['X1.o', 'U1.1'], ...wires]);
const filter = cf => B([U('U1', '40106', { cells: { 1: at(110) } }), U('U2', '4069', { cells: { 1: { rf: 47e3, rin: 47e3, ...(cf ? { cf } : {}) } } })], [['U1.2', 'U2.1'], ['U2.2', 'OUT.i']]);
const hold = f => B([U('U1', '40106', { cells: { 1: at(150, 100e-9, { depth: 3 }), 2: at(6, 1e-6) } }), U('X1', 'ext', { lo: 0, hi: 9, hz: 1.3, wave: 'tri' }), U('U2', '4066', f ? { hold: { 2: f } } : {})],
  [['X1.o', 'U2.1'], ['U1.4', 'U2.13'], ['U2.2', 'U1.1'], ['U1.2', 'OUT.i']], { probe: 'U2.2' });
const mixer = r => B([U('U1', '40106', { cells: { 1: at(55, 220e-9), 2: at(330) } })], [['U1.2', 'OUT.i'], ['U1.4', 'OUT.i']], r ? { mix: { 'U1.4>OUT.i': r } } : {});

const gateIn = (v, ext, wires, more = []) => B([U('X1', 'ext', ext), ...more, U('U1', '40106', { cells: { 2: at(220) } }), U('U2', '4040')], [['U2.9', 'U1.3'], ['U1.4', 'OUT.i'], ...wires], { power: { v } });
const cvIn = rb => B([U('X1', 'ext', { lo: -5, hi: 5, hz: 1, wave: 'tri' }), U('J1', 'inp', { ra: 100e3, rb, rc: 0 }), U('U1', '40106', { cells: { 1: at(150, 100e-9, { depth: 3 }) } })], [['X1.o', 'J1.i'], ['J1.o', 'U1.1'], ['U1.2', 'OUT.i']]);
const lineOut = o => B([U('U1', '40106', { cells: { 1: at(110) } })], [['U1.2', 'OUT.i']], { outStage: { rs: 1e3, load: 10e3, ...o } });
const starved = (ohm, bulk = 1e-6) => B([U('U1', '40106', { cells: { 1: at(110), 2: at(3, 2.2e-6) } }), U('L1', 'led')], [['U1.2', 'OUT.i'], ['U1.4', 'L1.i']], { power: { v: 9, starve: ohm, bulk } });
const lineLevel = r => {
  const o = r.out;
  if (o.vpp < 0.02) return 'Next to nothing reaches the jack.';
  if (Math.abs(o.dc) > 0.02) return `There is ${o.dc.toFixed(2)} V of DC on the jack: a capacitor in series keeps it in.`;
  if (o.vpp > 2) return `${o.vpp.toFixed(2)} V peak to peak is too hot for a line input. A smaller Rb (or a bigger Ra) brings it down.`;
  if (o.vpp < 0.7) return `${o.vpp.toFixed(2)} V peak to peak is on the quiet side: aim for 0.7 to 2 V. A bigger Rb lets more through.`;
  return o.fc > 20 ? `The level is right, but C starts cutting the bass at ${S.hz(o.fc)}. A bigger C moves that below 20 Hz.` : true;
};

// ------------------------------------------------------------------ boards as they come off the bench: real, and wrong

const DEC = ids => Object.fromEntries(ids.map(i => [i, true]));
const tieAll = (id, pins) => Object.fromEntries(pins.map(p => [`${id}.${p}`, 'vss']));
const SPARE = tieAll('U1', [5, 9, 11, 13]);
const TUNE = [45e3, 60e3, 30e3, 40e3, 25e3, 35e3, 50e3, 20e3, 55e3, 33e3];
const loose = tie => B([U('U1', '40106', { cells: { 1: at(8, 1e-6), 2: at(110, 100e-9, { depth: 2 }) } }), U('U2', '4040'), U('DAC', 'dac')],
  [['U1.2', 'U2.10'], ['U2.9', 'DAC.0'], ['U2.7', 'DAC.1'], ['U2.6', 'DAC.2'], ['DAC.V', 'U1.3'], ['U1.4', 'OUT.i']], { real: true, tie: { ...SPARE, ...tie }, power: { v: 9, decouple: DEC(['U1', 'U2']) } });
const seq = (ids, tie, wires) => B([U('U1', '40106', { cells: { 1: at(6, 1e-6), 2: osc('U2', 47e-9) } }), U('U2', '4017', { steps: TUNE })], [['U1.2', 'U2.14'], ['U1.4', 'OUT.i'], ...wires],
  { real: true, tie: { ...SPARE, ...tie }, power: { v: 9, decouple: DEC(ids) } });
const XSPARE = tieAll('U2', [5, 6, 8, 9, 12, 13]);
const fighting = extra => B([U('U1', '40106', { cells: { 1: at(300), 2: at(200) } }), U('U2', '4070')], [...RING, ...extra], { real: true, tie: { ...SPARE, ...XSPARE }, power: { v: 9, decouple: DEC(['U1', 'U2']) }, probe: 'U2.3' });
/** nothing electrically wrong, whatever the board plays: the part of the check every repair shares */
const healthy = r => r.fights > 0 ? 'Two outputs are still joined, and they disagree half the time.' : r.floats.length ? `${S.pinName(r.board, r.floats[0])} is connected to nothing, so it picks up whatever is near.`
  : Object.keys(S.CHIPS).length && r.board.chips.some(c => S.isChip(c.type) && !r.board.power.decouple[c.id]) ? 'A chip still has no 100 nF across its power pins.' : null;

// ------------------------------------------------------------------ the capstone

const VTIES = { ...tieAll('U1', [9, 11, 13]), ...tieAll('U2', [11]), ...tieAll('U3', [5, 6, 8, 9, 12, 13]), ...tieAll('U4', [4, 5, 6, 8, 11, 12]) };
const VCHIPS = [U('U1', '40106', { cells: { 1: at(6, 1e-6), 2: at(110, 100e-9, { depth: 2 }), 3: at(165) } }), U('U2', '4040'), U('U3', '4070'), U('U4', '4066'), U('DAC', 'dac')];
const V1 = [['U1.2', 'U2.10'], ['U2.9', 'DAC.0'], ['U2.7', 'DAC.1'], ['U2.6', 'DAC.2'], ['DAC.V', 'U1.3']];
const V2 = [...V1, ['U1.4', 'U3.1'], ['U1.6', 'U3.2']], V3 = [...V2, ['U3.3', 'U4.1'], ['U1.2', 'U4.13']];
const voice = (wires, x = {}) => B(VCHIPS, wires, x);
const VOUT = { rs: 1e3, load: 10e3, c: 1e-6, ra: 10e3, rb: 4.7e3 };
const melodyIn = r => {
  const clock = Object.values(r.cells).map(c => r.f2[c.out]).filter(f => f >= 2.5 && f <= 13);
  if (!clock.length) return 'No oscillator runs between 3 and 12 Hz: that is the clock.';
  return r.dacLevels.length >= 5 ? true : `The DAC gives ${r.dacLevels.length} different voltage${r.dacLevels.length === 1 ? '' : 's'}; a melody wants at least 5. Does the counter get the clock, and does the DAC get three of its outputs?`;
};
/** both XOR inputs of the gate `key` (an output pin of a 4070) swing at audio rate and differ */
const xorFed = r => {
  for (const c of r.board.chips.filter(q => q.type === '4070')) for (const [y, ins] of Object.entries({ 3: [1, 2], 4: [5, 6], 10: [8, 9], 11: [12, 13] })) {
    const src = ins.map(p => S.wiredTo(r, `${c.id}.${p}`)[0]);
    if (src.every(Boolean) && src[0] !== src[1] && src.every(k => r.f2[k] > 40)) return `${c.id}.${y}`;
  }
  return null;
};
const beating = r => r.env.hi > 0.05 && r.env.lo < r.env.hi * 0.25;

const BUZZ = '<b>U1</b> is a 40106, as always.';

export const deepLessons = [
  {
    id: 'shift', chapter: 'an instrument of your own', chapterNote: 'registers, loops, analog tricks, the outside world, and finding faults',
    title: 'a melody that feeds itself', minutes: 20, bench: 'board',
    blurb: 'The 4015 passes bits along a row. Feed its end back to its start and it writes patterns.',
    steps: [
      { say: `<p>Picture four people in a row passing notes. On every clap, each one hands their note to the right, and the first one takes a new note from you.
            That is a <b>shift register</b>. The clap is the <b>clock</b>, the note is one bit, and the hand it comes from is the <b>data</b> input.</p>
            <p>The CD4015 holds two rows of four. Here is the first row, called A: data goes in at pin 7, the clock at pin 9, and the four LEDs show the bits.</p>`,
        task: 'Drag from the clock oscillator (U1 pin 2) to CLK A (U2 pin 9), or click one and then the other. Then flick the switch S1 up and watch the ones walk in.',
        code: shiftFirst(0), solution: shiftFirst(1, [['U1.2', 'U2.9']]), sim: { fit: false, seconds: 4, meter: ['reg'] },
        check: r => { const s = states(r, 'U2:A'); return !s.length ? 'The register got no clock: pin 9 needs the oscillator on U1 pin 2.' : s.includes(15) ? true : 'The clock works, but only zeros go in. Flick S1 up, so that data is high.'; },
        hints: ['U1 pin 2 is the oscillator\'s output. U2 pin 9 is the clock of row A.', 'S1 is already wired to the data input, pin 7. It starts low.'] },
      { say: `<p>Now let the row feed itself. Take the last bit, turn it upside down, and hand it back to the start. Zeros go round until the end sees them, then ones, then zeros again.</p>
            <p>The first stage (pin 5) switches a tone on and off, so the pattern is a rhythm you can hear. The inverter you need is a spare one in U1: pin 3 in, pin 4 out.</p>`,
        task: 'Drag from Q4A (U2 pin 10) to U1 pin 3, and from U1 pin 4 to D A (U2 pin 7). Then read on the meter after how many shifts it repeats.',
        code: twisted(), solution: twisted([['U2.10', 'U1.3'], ['U1.4', 'U2.7']]), sim: { fit: false, meter: ['reg'] },
        check: r => { const g = r.reg['U2:A']; return g.period === 8 ? true : g.period === 1 ? 'The bits never change. The last stage has to reach the data input, upside down.' : `It repeats after ${g.period || 'more than ' + g.states.length} shifts; four stages with an inverter give 8. Is it the last stage (pin 10) that goes back?`; },
        hints: ['Two wires: U2 pin 10 to U1 pin 3, U1 pin 4 to U2 pin 7.', 'Four stages, and each bit goes round once as itself and once upside down: 4 × 2 = 8.'] },
      { say: `<p>Eight steps from four stages. A longer row makes a longer pattern. Row B is waiting on the other side of the chip, and both rows already share the clock.</p>
            <p>Three of the eight stages also go to the DAC, so now the pattern is a melody. A place where you listen in on the row is called a <b>tap</b>.</p>`,
        task: 'Make one row of eight: drag Q4A (pin 10) to D B (pin 15). Then feed the inverter (U1 pin 3) from the new end, Q4B (pin 2).',
        code: chain([['U2.10', 'U1.3'], ['U1.4', 'U2.7']]), solution: chain([['U2.10', 'U2.15'], ['U2.2', 'U1.3'], ['U1.4', 'U2.7']]), sim: { fit: false, meter: ['reg'] },
        check: r => r.reg['U2:A'].period === 16 && r.dacLevels.length >= 5 ? true : states(r, 'U2:B').every(x => !x) ? 'Row B stays empty: does pin 10 reach pin 15?' : `The pattern repeats after ${r.reg['U2:A'].period || 'a great many'} shifts; you want 16. The inverter must listen to the very last stage, pin 2.`,
        hints: ['Dropping a new wire on U1 pin 3 replaces the one that is there.', 'Check the pin numbers twice: row A ends at pin 10, row B at pin 2.'] },
      { say: `<p>This board came back from a friend with a complaint: "only half of it works". It should do what the last one did. The meter says that it repeats after one shift, which means that it is stuck.</p>`,
        task: 'Find the wire that is one pin wrong, and move it. (Drag its end to the right pin, or drag it off the board and make a new one.)',
        code: chain([['U2.2', 'U2.15'], ['U2.2', 'U1.3'], ['U1.4', 'U2.7']]), solution: chain([['U2.10', 'U2.15'], ['U2.2', 'U1.3'], ['U1.4', 'U2.7']]), sim: { fit: false, meter: ['reg'] },
        check: r => r.reg['U2:A'].period === 16 ? true : states(r, 'U2:B').every(x => !x) ? 'Row B only ever holds zeros. Where does its data input, pin 15, get its bits from?' : `Row B is moving, and the pattern repeats after ${r.reg['U2:A'].period || 'a great many'} shifts. It should be 16.`,
        hints: ['Start from the half that is dead and walk backwards: what feeds pin 15?', 'Row B is fed by its own end. It starts empty, so it stays empty. Pin 15 wants pin 10.'] },
      { say: `<p>Exact repeats get old. Put an XOR gate where the inverter was. XOR copies the bit when its other input is low, and flips it when that input is high.
            Give that other input a slow oscillator, and the melody goes round as it is for a while, then gets rewritten a little.</p>`,
        task: 'Drag the slow oscillator (U1 pin 8) to the XOR gate\'s free input (U3 pin 2). The meter should no longer find a repeat.',
        code: evolve(), solution: evolve([['U1.8', 'U3.2']]), sim: { fit: false, seconds: 8, meter: ['reg'] },
        check: r => { const g = r.reg['U2:A'], n = new Set(g.states).size; return n < 5 ? 'The row is still empty: with nothing to flip a bit, zeros stay zeros. Pin 2 of U3 needs something that changes.' : g.period ? `It still repeats, after ${g.period} shifts. Try a slower oscillator that isn't in step with the clock.` : true; },
        hints: ['The slow oscillator is on U1 pins 9 and 8; pin 8 is its output.'] },
      { say: `<p>You met the CD4094 in the rungler lesson. It is a row of eight with an extra set of doors: a <b>strobe</b> pin decides when the outputs show what is in the row.
            The 4015 has no doors, but it has two rows, each with its own clock and its own reset (high clears it).</p>`,
        quiz: { q: 'A microcontroller shifts out eight bits to switch eight lamps, and all the lamps must change at the same moment. Which chip?', options: ['the 4015, with both rows chained', 'the 4094, with a pulse on strobe after the eighth bit', 'either: shifting is too fast to matter'], answer: 1,
          why: 'With strobe low, the 4094\'s outputs hold still while the new bits march in. One pulse shows all eight at once.',
          wrong: { 0: 'It would work, but every lamp shows each passing bit on the way.', 2: 'A lamp may hide it. A tone or a drum trigger on that output won\'t: it hears every passing bit.' } } },
    ],
    outro: 'A row of bits, a clock, and a wire from the end to the start. Next: choosing that wire so well that the pattern takes as long as it possibly can.',
  },
  {
    id: 'lfsr', title: 'the longest way round', minutes: 18, bench: 'board',
    blurb: 'XOR two stages back into the start, and count how long it takes to come home.',
    steps: [
      { say: `<p>Take two taps instead of one, XOR them, and feed the result back in. This has a long name, <b>linear-feedback shift register</b>, or LFSR. What it does is simple: it visits as many different patterns as it can before it repeats.</p>
            <p>Three stages can hold 2 × 2 × 2 = 8 patterns. But one of them is a trap: all zeros, because 0 XOR 0 is 0, for ever. And zeros is how a register often wakes up.
            A second gate helps: with S1 up it flips the feedback, so zeros now make a one.</p>`,
        task: 'Listen to it do nothing, then flick S1 up. How many steps before it repeats?',
        code: lfsr(3, 2, 0, 8), solution: lfsr(3, 2, 1, 8), sim: { fit: false, meter: ['reg'] }, check: wantPeriod(7),
        hints: ['Click S1. The meter tells you after how many shifts it repeats.', 'Flipping the feedback only moves the trap: now all ones is the pattern it can never leave, but it doesn\'t wake up there.'] },
      { say: `<p>Seven steps: every pattern except the trap, each one once. With <b>n</b> stages the most you can get is 2ⁿ − 1. Four stages could give 15, but only if both taps suit a row of four.</p>`,
        task: 'Make it 15: move the taps so that the XOR gate (U3 pins 1 and 2) listens to stages 4 and 3, which are U2 pins 10 and 3.',
        code: lfsr(3, 2, 1, 12), solution: lfsr(4, 3, 1, 12), sim: { fit: false, meter: ['reg'] }, check: wantPeriod(15),
        hints: ['Stages 1 to 4 are pins 5, 4, 3 and 10.', 'Drag pin 10 to U3 pin 1, and pin 3 to U3 pin 2. New wires push the old ones off.'] },
      { say: `<p>Now five stages, using the first one of row B (pin 13). The most possible is 31. But the taps here were chosen in a hurry, and the pattern comes home after only 21.
            A row with a bad pair of taps has several small rounds instead of one big one.</p>`,
        task: 'Keep stage 5 (pin 13) as one tap, and try other stages for the second until the meter says 31.',
        code: lfsr(5, 4, 1, 20), solution: lfsr(5, 3, 1, 20), sim: { fit: false, meter: ['reg'] }, check: wantPeriod(31),
        hints: ['There are only four stages to try: pins 5, 4, 3 and 10.', 'Stage 3 (pin 3) works, and so does its mirror image, stage 2 (pin 4).'] },
      { say: `<p>Speed the clock up and you no longer hear steps. You hear a <b>tone</b>, because the pattern repeats many times a second. Its pitch is the clock divided by the length of the pattern:</p>
            <p><b>pitch = clock ÷ length</b></p><p>The pattern itself sets the colour. Short ones sound like an odd reed organ, long ones like gravel with a note in it.</p>`,
        task: 'This one is 15 steps long. Set the clock (R on U1) so that the note is an A at 110 Hz, within 3 Hz.',
        code: lfsr(4, 3, 1, 900, { c: 10e-9, tone: true }), solution: lfsr(4, 3, 1, 1650, { c: 10e-9, tone: true }), sim: { fit: false, rmin: 20e3, rmax: 300e3, seconds: 1, meter: ['reg'] },
        check: r => { const g = r.reg['U2:A'], f = g.period > 1 ? r.f2['U1.2'] / g.period : 0; return !f ? 'There is no repeating pattern to make a note.' : Math.abs(f - 110) <= 3 ? true : `The clock is ${S.hz(r.f2['U1.2'])} and the pattern ${g.period} steps, so the note is ${f.toFixed(1)} Hz.`; },
        hints: ['110 × 15 = 1650: that is how fast the clock must run.', 'R = 1 / (0.81 × 1650 × 10 nF), about 75 kΩ.'] },
      { say: `<p>Good taps have been worked out long ago. With one XOR gate you can get the full length from 3 stages (taps 3 and 2), 4 (4, 3), 5 (5, 3), 6 (6, 5) and 7 (7, 6).
            Eight stages is an awkward number: no single pair works, and you need four taps (8, 6, 5, 4) and three gates to reach 255.</p>`,
        quiz: { q: 'You have one 4015, and one XOR gate left. You want noise with as long a pattern as possible. What do you build?', options: ['eight stages with taps 8 and 7: more stages, longer pattern', 'seven stages with taps 7 and 6: 127 steps', 'four stages, clocked twice as fast'], answer: 1,
          why: '127 steps from one gate. Eight stages with taps 8 and 7 come home after 63: half the length, from more stages.',
          wrong: { 0: 'Count it on the bench if you like: 8 and 7 give 63 steps.', 2: 'A faster clock raises the pitch. The pattern is still 15 steps.' } } },
    ],
    outro: 'Length from the taps, pitch from the clock. You used XOR as glue here. Next it is the instrument.',
  },
  {
    id: 'xor', title: 'sum, difference and phase', minutes: 18, bench: 'board',
    blurb: 'One XOR gate is a ring modulator, a pulse-width sweep and a phase meter. Measure all of it.',
    steps: [
      { say: `<p>You patched an XOR gate as a ring modulator in the first chapter, by ear. Now with a meter. Two squares go in, at 500 and 300 Hz.
            What comes out has neither of them. The loudest tones are the <b>sum</b> and the <b>difference</b>, 800 and 200 Hz, with quieter ones above them.</p>`,
        task: 'Drag the two oscillators (U1 pins 2 and 4) to one XOR gate (U2 pins 1 and 2), and the gate (pin 3) to OUT. Find 800 and 200 Hz on the meter.',
        code: pair(500, 300, []), solution: pair(500, 300, RING), sim: { fit: false, meter: ['peaks'] }, check: sumAndDifference,
        hints: ['The gate has two inputs, pins 1 and 2, and its output is pin 3.'] },
      { say: `<p>Work it backwards. If you know which two tones you want to hear, you can find the oscillators: their sum is the high tone, their difference is the low one.</p>`,
        task: 'Tune the two oscillators so that the loudest tones at the jack are 700 Hz and 100 Hz, each within 3%.',
        code: pair(500, 300, RING), solution: pair(400, 300, RING), sim: { fit: false, rmin: 10e3, rmax: 100e3, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const [a, b] = freqs(r), sum = a + b, dif = Math.abs(a - b); if (Math.abs(sum - 700) > 21 || Math.abs(dif - 100) > 5) return `Your oscillators are at ${S.hz(a)} and ${S.hz(b)}, so you hear ${S.hz(sum)} and ${S.hz(dif)}.`; return sumAndDifference(r); },
        hints: ['Two numbers that add up to 700 and are 100 apart.', 'Half of 700 is 350. Go 50 up for one and 50 down for the other: 400 and 300.'] },
      { say: `<p>Bring the two oscillators almost together. The difference is now too slow to be a tone. Instead you hear the wave change shape: it is high for a sliver of the time, then half, then nearly always, and back.
            The share of time that a wave is high is its <b>pulse width</b>, and sweeping it is a classic way to make a plain oscillator sound thick.</p>`,
        task: 'Tune the second oscillator close to the first (within a few hertz, but not the same) so that the pulse width sweeps from under 30% to over 70%.',
        code: pair(110, 165, RING), solution: pair(110, 111, RING), sim: { fit: false, rmin: 60e3, rmax: 200e3, seconds: 4, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const p = r.pins[r.toOut[0]]; if (p.wlo < 0.3 && p.whi > 0.7) return true; const [a, b] = freqs(r); return Math.abs(a - b) < 0.3 ? 'They are so close that the width barely moves. Detune one a touch.' : `At ${a.toFixed(1)} and ${b.toFixed(1)} Hz the pulse is high between ${pc(p.wlo)} and ${pc(p.whi)} of the time. Closer pitches, slower sweep.`; },
        hints: ['Turn the second R until it says about 110 Hz.', 'One hertz apart means one full sweep a second.'] },
      { say: `<p>The same trick measures time. The register here turns one clock into four copies of a 220 Hz square, each an eighth of a cycle later than the one before.
            How late a wave is, compared to another, is its <b>phase</b>. XOR is high only while the two disagree, so a later copy gives a wider pulse.</p>`,
        task: 'Now the gate compares stage 1 with stage 2, and it is high a quarter of the time. Move one wire to make that three quarters.',
        code: phase(4), solution: phase(10), sim: { fit: false, seconds: 1, meter: ['probe'], trace: true },
        check: r => { const p = r.pins['U3.3']; return p.mean > 0.7 && p.mean < 0.8 ? true : `The gate is high ${pc(p.mean)} of the time. You want about 75%: compare stage 1 with a copy that is later.`; },
        hints: ['One stage late is an eighth of a cycle, and gives 25%. How late must the copy be for 75%?', 'Three stages: put Q4A (pin 10) on U3 pin 2.'] },
      { say: `<p>This ring modulator only gives a plain 500 Hz. Both oscillators run, and every wire is firmly in its hole.</p>`,
        task: 'Find out why, and bring back 800 and 200 Hz.',
        code: pair(500, 300, [['U1.2', 'U2.1'], ['U1.4', 'U2.5'], ['U2.3', 'OUT.i']]), solution: pair(500, 300, RING), sim: { fit: false, meter: ['peaks'] }, check: sumAndDifference,
        hints: ['There are four gates in a 4070. Which pins belong to the one that you are listening to?', 'Pin 5 belongs to the second gate. Pin 3 is the output of pins 1 and 2.'] },
      { say: `<p>One gate, several jobs. The last question is about choosing.</p>`,
        quiz: { q: 'You want a sound that is thick, but still clearly one note. How do you set the two oscillators into the XOR?', options: ['a fifth apart, 220 and 330 Hz', 'about a hertz apart, 220 and 221 Hz', 'exactly the same, 220 and 220 Hz'], answer: 1,
          why: 'The tones land at 441 and 1 Hz, so you hear one note, an octave up, whose width moves slowly.',
          wrong: { 0: 'That gives 550 and 110 Hz. Rich, but it is a new chord, and it moves in odd ways when you play a melody.', 2: 'Then the gate\'s output is frozen at one width, and if they are in step it is silence.' } } },
    ],
    outro: 'An XOR that turns lateness into pulse width: keep that in mind. The 4046 has one inside, and it uses it to follow a pitch.',
  },
  {
    id: 'pll', title: 'the 4046 follows', minutes: 22, bench: 'board',
    blurb: 'Set its range with two resistors, lock it to a pitch, multiply that pitch, and make it glide.',
    steps: [
      { say: `<p>Inside a CD4046 is a <b>VCO</b>, an oscillator that a voltage can tune. Its range is set by three parts. The capacitor C1 and the resistor R2 decide the lowest pitch, with 0 V at pin 9.
            R1 decides how much a full 9 V adds on top. In our simplified chip:</p>
            <p><b>lowest = 1 ÷ (R2 × C1)</b><br><b>highest = lowest + 1 ÷ (R1 × C1)</b></p>
            <p>The datasheet draws this as curves, and allows 5 kΩ to 1 MΩ for both resistors. A real chip can be 20% off, so leave room.</p>`,
        task: 'Set R1 and R2 so that the VCO reaches from 200 Hz to 800 Hz (within 10%). C1 is 10 nF.',
        code: loop(0, { r1: 47e3, c1: 10e-9 }, []), solution: loop(0, { r1: 167e3, r2: 500e3, c1: 10e-9 }, []), sim: { pll: true, seconds: 1, meter: ['pll'] },
        check: r => { const p = r.pll.U2; return Math.abs(p.fmin / 200 - 1) > 0.1 ? `The lowest pitch is ${p.fmin > 0 ? S.hz(p.fmin) : '0 Hz (no R2)'}; you want 200 Hz. That one is R2's.` : Math.abs(p.fmax / 800 - 1) > 0.1 ? `The bottom is right. The top is ${S.hz(p.fmax)}; you want 800 Hz. That one is R1's.` : true; },
        hints: ['R2 = 1 / (200 × 10 nF) = 500 kΩ.', 'The top adds 600 Hz: R1 = 1 / (600 × 10 nF), about 167 kΩ.'] },
      { say: `<p>Now close a circle. A <b>phase comparator</b> looks at two waves, yours at pin 14 and the VCO's own at pin 3, and says which is ahead. Its verdict goes through R3 and C2, which smooth it, and into pin 9, where it steers the VCO.
            The VCO speeds up or slows down until the two agree. That is a <b>phase-locked loop</b>, and when it has settled it is <b>locked</b>.</p>`,
        task: 'Drag the VCO (U2 pin 4) to the comparator input (pin 3), and the output of the second comparator, PC2 (pin 13), to VCOIN (pin 9). The meter should say locked.',
        code: loop(700, { r1: 47e3, r2: 220e3, c1: 10e-9, c2: 100e-9 }, []), solution: loop(700, { r1: 47e3, r2: 220e3, c1: 10e-9, c2: 100e-9 }, [['U2.4', 'U2.3'], ['U2.13', 'U2.9']]), sim: { fit: false, pll: true, seconds: 2, meter: ['pll'] },
        check: r => { const p = r.pll.U2; return p.locked && Math.abs(p.ratio - 1) < 0.02 ? true : !p.via ? 'Pin 9 doesn\'t listen to a comparator yet, so nothing steers the VCO.' : !p.comp ? 'The comparator sees nothing at pin 3: it needs the VCO there.' : `The signal is ${S.hz(p.sig)}, the VCO ${S.hz(p.vco)}. ${p.sig > p.fmax || p.sig < p.fmin ? 'That signal is outside its range.' : 'Not locked.'}`; },
        hints: ['Two wires, all on U2: 4 to 3, and 13 to 9.'] },
      { say: `<p>There are two comparators. PC1 (pin 2) is an XOR gate, the phase meter from the last lesson. It takes noise in its stride, but it only catches pitches near the middle of the range.
            The reach within which it can catch one is its <b>capture range</b>. The filter R3 and C2 sets it: the slower the filter, the narrower the reach.</p>
            <p>PC2 compares edges. It catches anything in the VCO's range, and one bad edge can throw it off.</p>`,
        task: 'This loop uses PC1, and the signal at 700 Hz is out of its reach. Turn the signal\'s R until the loop locks.',
        code: loop(700, { r1: 47e3, r2: 220e3, c1: 10e-9, c2: 100e-9 }, [['U2.4', 'U2.3'], ['U2.2', 'U2.9']]), solution: loop(1500, { r1: 47e3, r2: 220e3, c1: 10e-9, c2: 100e-9 }, [['U2.4', 'U2.3'], ['U2.2', 'U2.9']]),
        sim: { fit: false, rmin: 4e3, rmax: 30e3, pll: true, seconds: 2, meter: ['pll'] },
        check: r => { const p = r.pll.U2; return p.via !== 'pc1' ? 'That is not PC1 any more: put pin 2 back on pin 9.' : p.locked && Math.abs(p.ratio - 1) < 0.02 ? true : `The signal is ${S.hz(p.sig)}, and the VCO idles at ${S.hz(p.vco)}, the middle of its range. Bring them closer.`; },
        hints: ['The range is 450 Hz to 2.6 kHz. The middle is about 1500 Hz.', 'Around 8 kΩ on U1.'] },
      { say: `<p>Put a divider inside the circle and something clever happens. The comparator wants the <i>divided</i> VCO to match your signal, so the VCO must run that many times faster. Sixteen times is four octaves up, always in tune.</p>
            <p>This one should turn 55 Hz into 880 Hz through Q4 of a 4040. The wiring is right, and still it doesn't lock.</p>`,
        task: 'Compare the VCO\'s range with the pitch it is asked to make. Change what is needed until it locks at 16 times the signal.',
        code: times16({ r1: 100e3, c1: 22e-9 }), solution: times16({ r1: 22e3, c1: 22e-9 }), sim: { fit: false, pll: true, seconds: 3, meter: ['pll'] },
        check: r => { const p = r.pll.U2; return p.locked && Math.abs(p.ratio - 16) < 0.3 ? true : p.locked ? `Locked, but at ${p.ratio.toFixed(1)} times the signal.` : `The VCO is at ${S.hz(p.vco)} and its range ends at ${S.hz(p.fmax)}. The loop asks for ${S.hz(p.sig * 16)}.`; },
        hints: ['16 × 55 = 880 Hz. What does the meter say the top of the range is?', 'A smaller R1 lifts the top: 22 kΩ gives about 2 kHz.'] },
      { say: `<p>When the signal jumps, the VCO can't jump with it: C2 has to charge first. So the pitch <b>glides</b>, and the capacitor sets how long that takes. Here a 4051 switches the signal between 220 and 440 Hz, and the picture shows the voltage on C2.</p>`,
        task: 'Pick a C2 (or R3) that makes the slide upwards take between 0.15 and 0.5 seconds.',
        code: glide(100e-9), solution: glide(4.7e-6), sim: { fit: false, pll: true, seconds: 5, meter: ['pll'], trace: 'glide' },
        check: r => { const p = r.pll.U2, t = p.via ? M.riseTime(p.track, p.dt) : 0; return t >= 0.15 && t <= 0.5 ? true : !t ? 'The voltage on C2 never makes the full climb between the two notes. If C2 is very big, it is still on its way when the next note comes.' : `The slide takes ${t.toFixed(2)} s. ${t < 0.15 ? 'A bigger C2 slows it down.' : 'A smaller C2 speeds it up.'}`; },
        hints: ['1 µF gives about 0.05 s. The time grows with the capacitor.', '4.7 µF gives about 0.2 s.'] },
      { say: `<p>So the filter is a compromise. Make it slow, and the VCO glides and drifts smoothly into place. Make it fast, and it snaps to the note, but every correction leaks through to pin 9 and roughens the tone.</p>`,
        quiz: { q: 'You want the loop to follow a guitar: a wobbly signal with extra bumps in every cycle, and with silences. Which comparator, and what happens in the silences?', options: ['PC2: in a silence the VCO holds its last note', 'PC1: in a silence the VCO returns to the middle of its range', 'it makes no difference: both ignore bumps'], answer: 1,
          why: 'PC1 averages over the whole cycle, so extra bumps hurt it less. With no signal, its output sits at half the supply on average, which is the middle of the range.',
          wrong: { 0: 'PC2 counts edges, so the extra bumps fool it. And with no signal it drags the VCO down to its lowest pitch.', 2: 'PC2 acts on every edge. A bump that crosses the threshold is an edge.' } } },
    ],
    outro: 'Range, lock, multiply, glide. The loop filter was the first truly analog thing on the board. There is more analog hiding in these chips.',
  },
  {
    id: 'analog', title: 'analog from logic', minutes: 22, bench: 'board',
    blurb: 'A logic inverter as amplifier, fuzz and filter; a switch as a memory for voltages; a proper mix.',
    steps: [
      { say: `<p>An inverter answers "high" with "low". Between the two is a narrow place where it is undecided, and there a small push at the input makes a big swing at the output. That is what an amplifier does.</p>
            <p>A resistor from output back to input holds it in that place: an op-amp circuit from the electronics track, made of one logic gate. The gain is about <b>Rf ÷ Rin</b>, a bit less, because a lone inverter is a weak amplifier.
            It has to be a CD4069<b>UB</b>. UB means unbuffered: one simple stage inside, instead of three in a row.</p>`,
        task: 'The visitor X1 is only 0.4 V peak to peak. Choose Rf (on the card of U1) so that at least 2 V comes out, still clean: the third harmonic, 660 Hz, 30 dB or more below the note.',
        code: amp({ 1: { rf: 10e3, rin: 10e3 } }, [['U1.2', 'OUT.i']]), solution: amp({ 1: { rf: 100e3, rin: 10e3 } }, [['U1.2', 'OUT.i']]), sim: { meter: ['peaks', 'out'] },
        check: r => { const s = silent(r); if (s) return s; const d = toneAt(r, 220) - toneAt(r, 660); return r.out.vpp < 2 ? `${r.out.vpp.toFixed(2)} V peak to peak. A bigger Rf gives more gain.` : d < 30 ? `Loud enough, but the third harmonic is only ${d.toFixed(0)} dB down: the tops of the wave are being squashed. A little less gain.` : true; },
        hints: ['Rin is 10 kΩ, so 100 kΩ asks for a gain of 10.', 'You get about 6 or 7 of that 10. 0.4 V × 6 is plenty.'] },
      { say: `<p>Too much gain and the wave hits the ceiling and the floor of the supply. In a mixer that is a fault. In a pedal it is called <b>fuzz</b>. This gate doesn't chop the tops off, it rounds them, which is why people like it.</p>`,
        task: 'Send the first amplifier (U1 pin 2) into the second (pin 3), and take OUT from pin 4 alone. The third harmonic should end up within 20 dB of the note.',
        code: amp({ 1: { rf: 100e3, rin: 10e3 }, 2: { rf: 470e3, rin: 10e3 } }, [['U1.2', 'OUT.i']]), solution: amp({ 1: { rf: 100e3, rin: 10e3 }, 2: { rf: 470e3, rin: 10e3 } }, [['U1.2', 'U1.3'], ['U1.4', 'OUT.i']]), sim: { meter: ['peaks', 'out'] },
        check: r => { const s = silent(r); if (s) return s; const d = toneAt(r, 220) - toneAt(r, 660); return d <= 20 ? true : `The third harmonic is ${d.toFixed(0)} dB below the note: still quite clean. Is OUT listening to the second amplifier only?`; },
        hints: ['Drag pin 2 to pin 3, pin 4 to OUT, and drag the old wire off OUT.'] },
      { say: `<p>Put a small capacitor beside Rf. High notes slip through it from output to input and cancel themselves, so the gain falls as the pitch rises: a <b>low-pass filter</b>. It starts to work at the corner, <b>1 ÷ (2π × Rf × Cf)</b>.</p>
            <p>A square wave of 110 Hz comes in, with all its bright edges.</p>`,
        task: 'Choose Cf so that the corner is between 500 Hz and 1 kHz, and hear the square turn soft.',
        code: filter(0), solution: filter(4.7e-9), sim: { fit: false, meter: ['peaks', 'out'] },
        check: r => { const s = silent(r); if (s) return s; const o = r.board.chips.find(c => c.id === 'U1').cells[1], f = 1 / (S.K * o.r * o.c), d = toneAt(r, f) - toneAt(r, 31 * f); return d >= 37 && d <= 49 ? true : `At 3.4 kHz the wave is ${d.toFixed(0)} dB below its lowest note (an open square: 30 dB). ${d < 37 ? 'Still bright: a bigger Cf brings the corner down.' : 'Very dull: a smaller Cf lets more through.'}`; },
        hints: ['Rf is 47 kΩ. 1 / (2π × 47 000 × 0.000 000 004 7) is about 720 Hz.'] },
      { say: `<p>A CD4066 is four switches that really pass a voltage, not just high and low. Put a small capacitor after one and you have a memory: while the switch is closed the capacitor follows, and when it opens, the capacitor keeps what it had. This is <b>sample and hold</b>.</p>
            <p>Here a triangle LFO goes through switch A to the pitch of an oscillator, and a 6 Hz clock works the switch. Without a capacitor the voltage is simply gone when the switch opens.</p>`,
        task: 'Fit a capacitor of 10 nF to pin 2 on the card of U2. The pitch should slide, stand still, slide, stand still.',
        code: hold(0), solution: hold(10e-9), sim: { fit: false, hold: true, seconds: 3, meter: ['probe'], trace: 1 },
        check: r => {
          if (!r.probe || r.probe.key !== 'U2.2') return 'Put the probe back on U2 pin 2, so that the check can see the voltage.';
          const w = r.probe.wave; let still = 0, n = 0, away = 0;
          for (let i = w.length >> 1; i < w.length; i += 48) { n++; if (Math.abs(w[i] - w[i - 48]) < 1e-5) { still++; if (w[i] > -0.98 && w[i] < 0.98) away++; } }
          return still / n < 0.3 ? 'The voltage never stands still. Does the clock reach the switch\'s control, pin 13?' : away / n < 0.2 ? 'When the switch opens, the voltage drops to nothing. There is no capacitor to hold it.' : true;
        },
        hints: ['The card is called CD4066 hold capacitors. Choose 10 nF for pin 2.'] },
      { say: `<p>Two outputs must never be joined directly, but through a resistor each they can share a wire. That is a <b>passive mixer</b>. The one with the smaller resistor pushes harder, so the resistors are the faders.</p>`,
        task: 'The high tone drowns the bass. Change its resistor (the mixer card) so that the bass, at 55 Hz, is 8 to 16 dB louder than the 330 Hz.',
        code: mixer(0), solution: mixer(47e3), sim: { fit: false, mix: true, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const [a, b] = Object.values(r.cells).map(c => toneAt(r, r.f2[c.out])), d = a - b; return !(r.toOut.length > 1) ? 'Both oscillators should go to OUT.' : d >= 8 && d <= 16 ? true : `The bass is ${d.toFixed(0)} dB ${d < 0 ? 'above (so below)' : 'above'} the high tone. ${d < 8 ? 'A bigger resistor holds the high one back.' : 'The high tone is nearly gone: a smaller resistor.'}`; },
        hints: ['Three times the voltage is about 10 dB.', '47 kΩ against 10 kΩ is nearly five times: 13 dB.'] },
      { say: `<p>The same 4066 makes a crude <b>VCA</b>, a volume control that listens to a voltage. Crude, because a switch is open or closed: its resistance is a few hundred ohms at 9 V when closed, and enormous when open.</p>`,
        quiz: { q: 'You want a note to fade out smoothly through a 4066. What works?', options: ['lower the control voltage slowly', 'switch it at 40 kHz, on for less and less of the time, and filter the result', 'use a bigger series resistor'], answer: 1,
          why: 'On average, a switch that is closed 30% of the time passes 30% of the sound. That is pulse width again, doing the work of a fader.',
          wrong: { 0: 'Around the middle of the supply it simply snaps from closed to open. There is a scratchy moment, not a fade.', 2: 'That makes the whole note quieter, from start to end.' } } },
    ],
    outro: 'Gain, dirt, tone, memory, balance. So far nothing has left the box. Next: plugging it into the rest of the world, without killing either.',
  },
  {
    id: 'outside', title: 'the outside world', minutes: 22, bench: 'board',
    blurb: 'Gates and voltages from Eurorack come in, line level goes out, and the battery runs low on purpose.',
    steps: [
      { say: `<p>A module sends a gate of 5 V, and your chips run on 9 V. The 4000 series datasheet promises to read a high only above 70% of the supply: 6.3 V here. Five volts is 56%.
            The chip on your desk may count it. The next one you buy may not. That is a poor thing to build on.</p>
            <p>An <b>NPN transistor</b> settles it. Anything above about 0.65 V turns it on, and it pulls its output from 9 V down to 0. Full swing, only upside down.</p>`,
        task: 'Add a transistor input from the parts box, and run the gate X1 through it into the clock of the 4040 (U2 pin 10).',
        code: gateIn(9, { lo: 0, hi: 5, hz: 4, wave: 'square' }, [['X1.o', 'U2.10']]), solution: gateIn(9, { lo: 0, hi: 5, hz: 4, wave: 'square' }, [['X1.o', 'T1.i'], ['T1.o', 'U2.10']], [U('T1', 'npn')]),
        sim: { fit: false, seconds: 3, add: ['npn', 'inp'] },
        check: r => r.margins.length ? r.margins[0].what + '.' : r.f2['U2.9'] > 0.5 ? true : 'The counter isn\'t counting: does something reach U2 pin 10?',
        hints: ['Press "+ transistor input". It appears as T1, with an in and an out.', 'X1 out to T1 in, T1 out to U2 pin 10. The new wire replaces the direct one.'] },
      { say: `<p>The other way round is worse. Here is a 10 V gate going into chips that run on 5 V. Every CMOS input has small <b>protection diodes</b> to the supply rails. Above VDD the upper one opens, and current runs through the input into the supply.
            The datasheet allows 10 mA at the very most; good practice is far less.</p>`,
        task: 'Give the input stage J1 a series resistor (Ra) that keeps the diode current under 0.1 mA. It must still count.',
        code: gateIn(5, { lo: 0, hi: 10, hz: 4, wave: 'square' }, [['X1.o', 'J1.i'], ['J1.o', 'U2.10']], [U('J1', 'inp', { ra: 0, rb: 0, rc: 0 })]), solution: gateIn(5, { lo: 0, hi: 10, hz: 4, wave: 'square' }, [['X1.o', 'J1.i'], ['J1.o', 'U2.10']], [U('J1', 'inp', { ra: 100e3, rb: 0, rc: 0 })]),
        sim: { fit: false, seconds: 3, meter: ['clamp'] },
        check: r => { const ma = Math.max(0, ...Object.values(r.clamp)); return ma > 0.1 ? `${ma.toFixed(2)} mA runs through the diode. More resistance.` : r.margins.length ? r.margins[0].what + '.' : r.f2['U2.9'] > 0.5 ? true : 'Safe, but the counter no longer counts.'; },
        hints: ['About 4.4 V is left over (10 minus 5, minus 0.6 for the diode). Ohm\'s law gives the rest.', '4.4 V / 0.1 mA = 44 kΩ or more: 47 kΩ or 100 kΩ.'] },
      { say: `<p>Control voltages often swing below zero. This LFO goes from −5 to +5 V, and half of that is outside the chip's world. Squeeze it and shift it with two resistors: Ra from the jack, and Rb up to the 9 V supply.
            When they are equal, the chip sees the middle between the LFO and 9 V.</p>`,
        task: 'Choose Rb on J1 so that the voltage stays between 0 and 9 V, with at least 3.5 V of movement left.',
        code: cvIn(0), solution: cvIn(100e3), sim: { fit: false, seconds: 3, meter: ['clamp', 'probe'] },
        check: r => { const p = r.pins['J1.o']; return !S.has(r, 'J1.o', 'U1.1') ? 'The input stage no longer reaches the oscillator (U1 pin 1).' : p.lo < -0.005 || p.hi > 1.005 || r.clamp.J1 > 0 ? `It swings from ${V(r, p.lo)} to ${V(r, p.hi)}: outside the supply. Pull it up with Rb.` : p.hi - p.lo < 3.5 / r.board.power.v ? `It is inside, from ${V(r, p.lo)} to ${V(r, p.hi)}, but there is little movement left. A bigger Rb pulls less.` : true; },
        hints: ['With equal resistors: (−5 + 9) / 2 = 2 V at the bottom, (5 + 9) / 2 = 7 V at the top.', 'Ra is 100 kΩ, so try 100 kΩ for Rb.'] },
      { say: `<p>Going out: your square is 9 V tall and never goes below zero. A line input expects about 1 V, swinging around zero. A capacitor in series takes the DC off, and two resistors divide the rest.
            The 10 kΩ mixing resistor counts too, so the numbers come out a bit lower than you may expect.</p>`,
        task: 'Set C, Ra and Rb for a line input: 0.7 to 2 V peak to peak, no DC, and a bass corner under 20 Hz.',
        code: lineOut({ c: 0, ra: 0, rb: 100e3 }), solution: lineOut({ c: 1e-6, ra: 10e3, rb: 4.7e3 }), sim: { fit: false, out: true, drawer: [10e-9, 100e-9, 1e-6, 10e-6], meter: ['out'] }, check: lineLevel,
        hints: ['Start with Ra 10 kΩ and Rb 4.7 kΩ, then deal with the capacitor.', '1 µF is enough. For a Eurorack jack, which expects about 10 V, you would amplify instead, from a ±12 V supply.'] },
      { say: `<p>Now something you should not do to anything you love. Put a resistor in the battery's own wire. Whenever the LED or an output draws current, the supply sags, and the switching points of the oscillators sag with it. So each one bends the other's pitch. This is <b>power starving</b>.</p>
            <p>The slow oscillator, meant for 3 Hz, starts to run after the fast one. Starve it too much and the chips stop: they are only promised to work from 3 V.</p>`,
        task: 'Find a resistor that brings the supply under 7.5 V on average, while the sound goes on.',
        code: starved(0), solution: starved(2.2e3), sim: { fit: false, supply: 'starve', seconds: 2, meter: ['peaks', 'supply'] },
        check: r => r.rail.mean > 7.5 ? `The supply is ${r.rail.mean.toFixed(1)} V: hardly hungry. More resistance.` : !r.peaks.length ? `At ${r.rail.mean.toFixed(1)} V the oscillators have stopped. Less resistance.` : true,
        hints: ['Try 1 kΩ, 4.7 kΩ and 10 kΩ, and listen to each.', 'The reservoir capacitor evens out the sag. Change it, and the two oscillators settle differently.'] },
      { say: `<p>One decision comes before all of these: which supply do you give the whole instrument?</p>`,
        quiz: { q: 'Your Lunetta will live in a Eurorack case and take mostly 5 V gates. Chips on 12 V from the case, or on 5 V?', options: ['12 V: the same supply for everything, so the gates will fit', '5 V: a 5 V gate is then a full high, with series resistors for anything taller', '18 V, for the loudest output'], answer: 1,
          why: 'On 5 V, a high starts at 3.5 V and your gates clear that easily. You pay with a smaller output, which you amplify at the end.',
          wrong: { 0: 'On 12 V a high starts at 8.4 V. A 5 V gate is only 42% of the supply, and every gate input would need a transistor.', 2: 'That is the top of the recommended range, and the gates would fit even less.' } } },
    ],
    outro: 'In, out, and hungry. You can now connect a Lunetta to anything you own. Next: what to do when one doesn\'t work.',
  },
  {
    id: 'faults', title: 'what is wrong with it', minutes: 20, bench: 'board',
    blurb: 'Four boards that misbehave the way real ones do. Go from the symptom to the pin.',
    steps: [
      { say: `<p>These boards behave like real ones: a loose input wanders, and a chip without its capacitor stumbles. Work the way a repairer does. Say what it should do, listen to what it does, and ask what sits between the two.</p>
            <p><b>Board 1.</b> A 4040 counts the clock, and a DAC plays its first three outputs: an eight-note loop, going up. Instead it keeps starting over at odd moments, and more so when your hand is near.</p>`,
        task: 'Repair it. In the repair box you can tick capacitors, and a click on a loose input ties it to VSS (0 V), then VDD.',
        code: loose({}), solution: loose({ 'U2.11': 'vss' }), sim: { fit: false, tools: true, meter: ['supply'] },
        check: r => { const h = healthy(r); if (h) return h; const c = r.f2['U1.2'] || 0; return Math.abs((r.f2['U2.9'] || 0) - c / 2) < 1 && r.dacLevels.length === 8 ? true : 'Nothing floats now, but the counter doesn\'t count. A reset that is tied high keeps it at zero.'; },
        hints: ['Which pin of a 4040 can make it start over?', 'Pin 11 is RST. It has no wire, so it follows any field in the air. Tie it to VSS, because high means reset.'] },
      { say: `<p><b>Board 2.</b> A ten-step sequencer. The clock is steady at 6 Hz, but the melody skips notes, never the same ones. Swapping the 4017 for a new one changes nothing.</p>`,
        task: 'Compare the clock with the steps a second on the meter, then repair the board.',
        code: seq([], { 'U2.13': 'vss', 'U2.15': 'vss' }, []), solution: seq(['U1', 'U2'], { 'U2.13': 'vss', 'U2.15': 'vss' }, []), sim: { fit: false, tools: true, meter: ['steps', 'supply'] },
        check: r => { const c = r.f2['U1.2'] || 0, m = r.moves.U2 || 0; return m > c * 1.08 ? `The clock ticks ${c.toFixed(1)} times a second and the sequencer steps ${m.toFixed(1)} times: it counts things that aren't clocks. What do its power pins look like when something else on the board switches?` : m < c * 0.9 ? 'Now it steps too slowly, or not at all.' : healthy(r) || true; },
        hints: ['All the inputs are wired or tied. The trouble comes in through the supply.', 'Each time an output switches, the chip takes a gulp of current. With nothing nearby to supply it, VDD dips, and the counter sees an edge. Tick 100 nF for both chips.'] },
      { say: `<p><b>Board 3.</b> The XOR ring modulator, with oscillators at 300 and 200 Hz. It is silent, U1 gets warm, and the battery is flat by the evening. Move the probe over the outputs, and look at the current.</p>`,
        task: 'Find what the two oscillators are doing to each other, and take it away.',
        code: fighting([['U1.2', 'U1.4']]), solution: fighting([]), sim: { fit: false, tools: true, meter: ['peaks', 'probe', 'supply'], trace: true },
        check: r => { const h = healthy(r); if (h) return h; return sumAndDifference(r); },
        hints: ['Several milliamps is a lot for two chips that should need a fraction of one. Something is a short circuit half of the time.', 'There is a wire from U1 pin 2 to U1 pin 4: output to output. When one is high and the other low, they fight. Drag it off.'] },
      { say: `<p><b>Board 4.</b> The sequencer again, now meant to loop over five steps: Q5 should send it back to the start. It plays five notes, reaches the sixth, and stays there for ever.</p>`,
        task: 'Work out from the symptom which pin the reset wire landed on. Put it right, and leave no input loose.',
        code: seq(['U1', 'U2'], { 'U2.15': 'vss' }, [['U2.1', 'U2.13']]), solution: seq(['U1', 'U2'], { 'U2.13': 'vss' }, [['U2.1', 'U2.15']]), sim: { fit: false, tools: true, meter: ['steps'] },
        check: r => { const s = r.steps.U2 || []; if (healthy(r)) return healthy(r); return s.length > 10 && Math.max(...s) === 4 && s.slice(0, 7).join() === '0,1,2,3,4,0,1' ? true : s.length <= 6 ? `It takes ${s.length - 1} steps and stops. Which input of a 4017 means "wait"?` : `It now runs over steps ${Math.min(...s)} to ${Math.max(...s)}. It should be 0 to 4.`; },
        hints: ['A sequencer that starts over sees its reset. One that stops sees its inhibit.', 'Q5 (pin 1) goes to pin 13, INH. It belongs on pin 15, RST. Then tie pin 13 to VSS.'] },
      { say: `<p>Four faults, and a sign for each: <b>it changes when you touch it</b> (a loose input), <b>it counts too much</b> (no 100 nF), <b>it is warm</b> (outputs fighting, or a chip in backwards), <b>it is steady but wrong</b> (a wire on the wrong pin).</p>`,
        quiz: { q: 'A voice of five modules in a row is silent. You have a small amplifier with a probe wire. Where do you listen first?', options: ['at the output jack, then work back one module at a time', 'in the middle: after the third module', 'at every chip\'s power pins, because it is always the power'], answer: 1,
          why: 'If there is sound in the middle, the first half works and you never look at it again. Each check halves what is left. (A glance at the power first is wise, too.)',
          wrong: { 0: 'It gets there, but it may take five tries. The middle needs two or three.', 2: 'Worth one check at the start. But then you still have five modules.' } } },
    ],
    outro: 'You can go from a symptom to a pin. One thing is left: a whole voice, from a page of wishes to a board that runs.',
  },
  {
    id: 'voice', title: 'a voice to a spec', minutes: 35, bench: 'board',
    blurb: 'The last build: clock, melody, two oscillators, XOR, a gate and a proper output, all to your own design.',
    steps: [
      { say: `<p>Here is the spec. <b>A clock</b> between 3 and 12 Hz. <b>A melody</b> of at least five different pitches. <b>Two oscillators</b> through an XOR gate. <b>A gate</b> that cuts the sound into notes. <b>A line output</b>.
            Four chips and a DAC are on the board: a 40106, a 4040, a 4070 and a 4066. In U1, oscillator 1 is the clock, and 2 and 3 are the voices.</p>
            <p>We go from the left. A counter is the simplest melody: three of its outputs into the DAC. Other solutions are fine too.</p>`,
        task: 'Clock into the 4040, three of its outputs into the DAC, the DAC into the pitch of oscillator 2 (U1 pin 3). The DAC should give at least 5 different voltages.',
        code: voice([]), solution: voice(V1), sim: { seconds: 4 },
        check: r => { const m = melodyIn(r); return m !== true ? m : S.wiredTo(r, 'U1.3').concat(S.wiredTo(r, 'U1.5')).includes('DAC.V') ? true : 'The melody is there, but it doesn\'t reach an oscillator: drag DAC V to U1 pin 3.'; },
        hints: ['U1 pin 2 to U2 pin 10. The 4040\'s first outputs are Q1 (pin 9), Q2 (pin 7) and Q3 (pin 6).', 'DAC V goes to U1 pin 3, the input of oscillator 2.'] },
      { say: `<p>The melody bends oscillator 2, while oscillator 3 stays where it is. Through an XOR gate the sum moves up as the difference moves down, so every note has its own colour.</p>`,
        task: 'Send both voices through one gate of the 4070, and that gate to OUT.',
        code: voice(V1), solution: voice([...V2, ['U3.3', 'OUT.i']]), sim: { seconds: 4, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; const x = xorFed(r); return !x ? 'No XOR gate has two different voices on its inputs yet.' : !r.toOut.includes(x) ? 'The gate is fed. Now OUT should listen to it.' : melodyIn(r); },
        hints: ['U1 pins 4 and 6 to U3 pins 1 and 2, and U3 pin 3 to OUT.'] },
      { say: `<p>Now it drones. Notes need silence between them, and a 4066 switch can do that: sound in, sound out, and a control that opens it. What drives the control is your rhythm: the clock itself, or a slower output of the 4040.</p>`,
        task: 'Put the sound through a 4066 switch on its way to OUT, and give its control a rhythm.',
        code: voice([...V2, ['U3.3', 'OUT.i']]), solution: voice([...V3, ['U4.2', 'OUT.i']]), sim: { seconds: 4, meter: ['peaks'] },
        check: r => { const s = silent(r); if (s) return s; return !xorFed(r) ? 'The XOR gate lost one of its voices.' : beating(r) ? melodyIn(r) : 'The sound never stops. Does all of it go through the switch, and does the control pin get a slow signal?'; },
        hints: ['Switch A: pin 1 in, pin 2 out, pin 13 control.', 'U3 pin 3 to U4 pin 1, U4 pin 2 to OUT, U1 pin 2 to U4 pin 13. Drag the old wire off OUT.'] },
      { say: `<p>From here on it is a real board: spare inputs are loose, no chip has its 100 nF, and the output is 9 V tall. The spare inputs of the 40106, the 4070 and the 4066 have been tied for you. One was forgotten.</p>`,
        task: 'Finish it: capacitors on every chip, no loose inputs, and 0.7 to 2 V at the jack with no DC and a bass corner under 20 Hz.',
        code: voice([...V3, ['U4.2', 'OUT.i']], { real: true, tie: Object.fromEntries(Object.entries(VTIES).filter(([k]) => k !== 'U2.11')), outStage: { rs: 1e3, load: 10e3, c: 0, ra: 0, rb: 100e3 } }),
        solution: voice([...V3, ['U4.2', 'OUT.i']], { real: true, tie: VTIES, power: { v: 9, decouple: DEC(['U1', 'U2', 'U3', 'U4']) }, outStage: VOUT }),
        sim: { seconds: 4, tools: true, out: true, meter: ['out', 'supply'] },
        check: r => { const h = healthy(r); if (h) return h; if (!beating(r)) return silent(r) || 'The notes no longer have silence between them.'; const m = melodyIn(r); return m !== true ? m : lineLevel(r); },
        hints: ['The forgotten pin can restart the counter: U2 pin 11.', 'The switched sound is a bit taller than a plain square. Ra 10 kΩ, Rb 2.2 kΩ, C 1 µF is a good start.'] },
      { say: `<p>To build it for real, order this. The letters after the number matter: <b>B</b> is the buffered series, <b>E</b> the big DIP package that fits a breadboard.</p>
            <p>CD40106BE, CD4040BE, CD4070BE, CD4066BE (one of each, and a spare)<br>breadboard, 9 V battery and clip, wire<br>film or ceramic capacitors: 2 × 100 nF for the voices<br>electrolytics: 1 µF for the clock and one for the output, 10 µF across the battery<br>
            three 100 kΩ pots or a handful of resistors from 22 kΩ to 220 kΩ<br>DAC and output: resistors of 1 kΩ, 2.2 kΩ, 10 kΩ and 20 kΩ<br>a jack for the output</p>`,
        quiz: { q: 'One thing from your finished board is missing on that list. What?', options: ['a voltage regulator', 'four 100 nF capacitors, one across the power pins of each chip', 'protection diodes for the inputs'], answer: 1,
          why: 'They cost cents, and board 2 in the last lesson showed what happens without them. Put each one as close to its chip as you can.',
          wrong: { 0: 'The 4000 series runs straight from a 9 V battery, anywhere from 3 to 18 V.', 2: 'Nothing comes in from outside on this one, and every chip has small diodes of its own.' } } },
    ],
    outro: 'A voice, from a page of wishes to a board that stands up to a real battery. The playground has every chip you met, and nobody checks what you do there.',
  },
];

// ------------------------------------------------------------------ puzzles

const seven = (tapsIn, ok) => B([U('U1', '40106', { cells: { 1: at(ok ? 9 : 25, 1e-6), 3: at(150, 100e-9, { depth: 2 }) } }), U('U2', '4015'), U('U3', '4070'), U('S1', 'switch', { on: ok ? 1 : 0 }), U('DAC', 'dac')], tapsIn, { outStage: ok ? VOUT : { rs: 1e3, load: 10e3, c: 0, ra: 0, rb: 100e3 } });
const FAULTY = (fixed) => B([U('U1', '40106', { cells: { 1: at(8, 1e-6), 2: at(110, 100e-9, { depth: 2 }) } }), U('U2', '4015'), U('U3', '4070'), U('DAC', 'dac')],
  [['U1.2', 'U2.9'], ['U1.2', 'U2.1'], [fixed ? 'U2.10' : 'U2.2', 'U2.15'], ['U2.13', 'U3.1'], ['U2.3', 'U3.2'], ['U3.3', 'U3.5'], ['U3.4', 'U2.7'], ['U2.5', 'DAC.0'], ['U2.4', 'DAC.1'], ['U2.13', 'DAC.2'], ['DAC.V', 'U1.3'], ['U1.4', 'OUT.i']],
  { real: true, tie: { ...SPARE, 'U2.6': 'vss', ...(fixed ? { 'U2.14': 'vss' } : {}), 'U3.6': 'vdd', ...tieAll('U3', [8, 9, 12, 13]) }, power: { v: 9, decouple: DEC(['U1', 'U2', 'U3']) } });

export const deepPuzzles = [
  { id: 'cmos-spec', title: 'seven steps, line level', bench: 'board',
    say: '<p>An order for a small melody box. It must loop after exactly seven steps, run at 6 to 12 steps a second, play at least five different pitches, and feed a line input. All the parts are on the board. The wires are up to you.</p>',
    task: 'Build it: a register that repeats after 7 shifts, a clock of 6 to 12 Hz, 5 or more DAC levels steering the voice (oscillator 3, U1 pin 5), and 0.7 to 2 V at the jack without DC.',
    code: seven([], false), sim: { fit: false, out: true, seconds: 6, meter: ['reg', 'out'] },
    check: r => {
      const g = r.reg['U2:A'], c = r.f2['U1.2'] || 0, s = silent(r);
      if (!g.states.length) return 'The register has no clock.';
      if (g.period !== 7) return g.period === 1 ? 'The register is stuck on one pattern.' : `The pattern repeats after ${g.period || 'more than ' + (g.states.length >> 1)} shifts, not 7.`;
      if (c < 5.9 || c > 12.1) return `The clock is ${S.hz(c)}: it should be 6 to 12 Hz.`;
      if (r.dacLevels.length < 5 || !S.has(r, 'DAC.V', 'U1.5')) return 'The pattern is right. Now at least 5 DAC levels should steer the voice, U1 pin 5.';
      return s || lineLevel(r);
    },
    hints: ['Seven is 2 × 2 × 2 − 1: three stages, with an XOR of stages 3 and 2 (pins 3 and 4).', 'A register that wakes up at zero needs a second XOR gate with a high input: that is what S1 is for.', 'Stages 1, 2 and 3 into the DAC. For the output: C 1 µF, Ra 10 kΩ, Rb 4.7 kΩ.'],
    solution: seven([['U1.2', 'U2.9'], ['U2.3', 'U3.1'], ['U2.4', 'U3.2'], ['U3.3', 'U3.5'], ['S1.o', 'U3.6'], ['U3.4', 'U2.7'], ['U2.5', 'DAC.0'], ['U2.4', 'DAC.1'], ['U2.3', 'DAC.2'], ['DAC.V', 'U1.5'], ['U1.6', 'OUT.i']], true) },
  { id: 'cmos-fault', title: 'thirty-one, it said', bench: 'board',
    say: '<p>A real board, sold as "a 31-step melody". The seller tuned it by ear and never counted. You get it home, and it repeats far too soon. There are two faults.</p>',
    task: 'Repair both. The register should repeat after 31 shifts, with no input left loose.',
    code: FAULTY(false), solution: FAULTY(true), sim: { fit: false, tools: true, seconds: 10, meter: ['reg', 'supply'] },
    check: r => { const g = r.reg['U2:A']; const h = healthy(r); return g.period !== 31 ? `The pattern ${g.period ? 'repeats after ' + g.period + ' shifts' : 'shows no steady repeat'}. Look at how row B gets its bits, and at what can clear it.${h ? ' And something is not tied down.' : ''}` : h || true; },
    hints: ['Five stages: all of row A, and the first of row B. Follow the bits from pin 7 onwards.', 'Row B should be fed by the end of row A, pin 10. And a reset without a wire (pin 14) clears row B whenever it likes.'] },
];

export const deepTests = [
  { name: 'a 4015 with an XOR repeats after 7, 15, 31, 63 and 127 shifts', run: async () => {
    const got = [[3, 2, 100], [4, 3, 100], [5, 3, 200], [6, 5, 300], [7, 6, 400]].map(([a, b, hz]) => S.analyse(lfsr(a, b, 1, hz, { c: 10e-9, tone: true }), { seconds: 1 }).reg['U2:A'].period);
    return got.join() === '7,15,31,63,127' ? true : got.join();
  } },
  { name: 'a 4046 with a divide-by-16 in its loop runs 16 times faster', run: async () => {
    const p = S.analyse(times16({ r1: 22e3, c1: 22e-9 }), { seconds: 2 }).pll.U2;
    return p.locked && Math.abs(p.ratio - 16) < 0.3 ? true : `${p.locked} ${p.ratio}`;
  } },
  { name: 'every faulty board is faulty, and its repair is sound', run: async () => {
    for (const s of deepLessons.find(l => l.id === 'faults').steps.filter(q => q.code)) {
      const before = s.check(S.analyse(s.code, { seconds: s.sim.seconds })), after = s.check(S.analyse(s.solution, { seconds: s.sim.seconds }));
      if (before === true || after !== true) return `${before} / ${after}`;
    }
    return true;
  } },
];
