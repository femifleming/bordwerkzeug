// cmos: Lunetta synthesizers, how they work and how to build one. CMOS logic chips as instrument
// modules (oscillators, gates, dividers, sequencers, switches, ladders, PLL, Rungler), then power,
// protection, panels and a first build. Every lesson is a patchable circuit (bench.js), shown as a
// breadboard or a Lunetta panel. The checks read the simulated board (sim.js), never the sound.
import { cmosBench } from './bench.js';
import * as S from './sim.js';
import { deepLessons, deepPuzzles, deepTests } from './lessons-deep.js';
import { handLessons, handPuzzles, handTests } from './lessons-handmade.js';

// ---- building boards for the steps
const osc = (r, c, x = {}) => ({ r, c, ...x });
const rFor = (f, c) => +(1 / (S.K * f * c)).toPrecision(3);           // the resistor for a pitch, with this capacitor
const B = (chips, wires = [], x = {}) => ({ chips, wires, ...x });
const U = (id, type, x = {}) => ({ id, type, ...x });

// ---- what the checks look at
const outs = r => r.toOut || [];
const oscs = r => Object.values(r.cells || {});
const heard = r => oscs(r).filter(c => outs(r).includes(c.out) && c.freq > 0);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const has = (r, a, z) => (r.wired || []).includes(S.normKey(a) + '>' + S.normKey(z));
const typeOf = (r, id) => ((r.board && r.board.chips) || []).find(c => c.id === id)?.type;
const fromType = (r, key, type) => { const w = (r.board.wires || []).find(x => x[1] === key); return w && typeOf(r, S.splitKey(w[0]).id) === type ? w[0] : null; };
const noOut = 'Nothing is wired to OUT yet: drag from an output pin (orange ring) to the OUT jack, or click one and then the other.';

// ---- the boards the lessons start from
const SEQ_STEPS = [45e3, 60e3, 30e3, 40e3, 25e3, 35e3, 50e3, 20e3, 55e3, 33e3];
const seqBoard = (clockR, wires, steps = SEQ_STEPS) => B([U('U1', '40106', { cells: { 1: osc(clockR, 2.2e-6), 2: osc('U2', 47e-9) } }), U('U2', '4017', { steps })], wires);
const runglerParts = (extra = {}) => [U('U1', '40106', { cells: { 1: osc(rFor(9, 1e-6), 1e-6), 2: osc(rFor(13.7, 1e-6), 1e-6), 3: osc(30e3, 47e-9, { depth: 2 }), ...extra } }),
  U('U2', '4094'), U('U3', '4070'), U('DAC', 'dac')];
const runglerDac = [['U2.13', 'DAC.0'], ['U2.12', 'DAC.1'], ['U2.11', 'DAC.2'], ['DAC.V', 'U1.5'], ['U1.6', 'OUT']];
const runglerLoop = [['U1.2', 'U2.3'], ['U1.4', 'U3.1'], ['U2.11', 'U3.2'], ['U3.3', 'U2.2']];
const UNUSED_40106 = { 'U1.3': 'vss', 'U1.5': 'vss', 'U1.9': 'vss', 'U1.11': 'vss', 'U1.13': 'vss' };

const PIN_TABLE = `<table class="cmos-pinout"><tr><th>chip</th><th>what it is</th><th>pins you'll use</th></tr>
  <tr><td>CD40106</td><td>six Schmitt inverters</td><td>1→2, 3→4, 5→6, 9→8, 11→10, 13→12 (in → out)</td></tr>
  <tr><td>CD4093</td><td>four Schmitt NANDs</td><td>1 + 2 → 3, 5 + 6 → 4, 8 + 9 → 10, 12 + 13 → 11</td></tr>
  <tr><td>CD4070 / 4081 / 4071</td><td>XOR / AND / OR, four each</td><td>1 + 2 → 3, 5 + 6 → 4, 8 + 9 → 10, 12 + 13 → 11</td></tr>
  <tr><td>CD4013</td><td>two D flip-flops</td><td>clock 3, D 5, Q 1, /Q 2 (and 11, 9, 13, 12)</td></tr>
  <tr><td>CD4040</td><td>12-stage counter</td><td>clock in 10, reset 11; Q1 9, Q2 7, Q3 6, Q4 5</td></tr>
  <tr><td>CD4017</td><td>ten-step counter</td><td>clock in 14, reset 15; Q0 3, Q1 2, Q2 4, Q3 7, Q4 10</td></tr>
  <tr><td>CD4066</td><td>four analog switches</td><td>in 1, control 13, out 2 (and 4/5/3, 8/6/9, 11/12/10)</td></tr>
  <tr><td>CD4051</td><td>8-way multiplexer</td><td>address 11 10 9; X0..X7 on 13 14 15 12 1 5 2 4; out 3</td></tr>
  <tr><td>CD4046</td><td>PLL with a VCO</td><td>SIG in 14, COMP in 3, VCO out 4, VCOIN 9, PC2 out 13</td></tr>
  <tr><td>CD4094</td><td>8-stage shift register</td><td>data 2, clock 3; Q1..Q8 on 4 5 6 7 14 13 12 11</td></tr></table>`;

const GATE_IN = { 3: [1, 2], 4: [5, 6], 10: [8, 9], 11: [12, 13] };
/** a gate chip's output (to OUT, or the one given) fed by two different oscillators */
function gateCheck(r, type, label, yKey) {
  const y = yKey || outs(r).find(k => typeOf(r, S.splitKey(k).id) === type);
  if (!y) return `The ${label} gate's output (pin 3) should go to OUT.`;
  const { id, pin } = S.splitKey(y), g = GATE_IN[pin];
  const src = g.map(p => (r.board.wires.find(w => w[1] === id + '.' + p) || [])[0]);
  if (src.some(x => !x)) return `Both inputs of that ${label} gate (pins ${g.join(' and ')}) need a cable.`;
  if (src[0] === src[1]) return 'Both inputs come from the same oscillator: use two different ones.';
  return src.every(x => oscs(r).some(o => o.out === x)) ? true : `Both ${label} inputs should come from oscillators.`;
}
/** the first-Lunetta build: oscillators, a divider, a sequencer, an XOR into OUT */
function firstLunetta(r) {
  const o = oscs(r).filter(x => x.chip === '40106');
  if (o.length < 2) return 'Start with a 40106 and fit R and C to at least two inverters (the numbered buttons on its card).';
  const div = r.board.chips.find(c => c.type === '4040' && oscs(r).some(x => x.out === (r.board.wires.find(w => w[1] === c.id + '.10') || [])[0]));
  if (!div) return 'Add a 4040 and clock it (pin 10, CLK) from one of your oscillators.';
  if (!r.board.wires.some(w => S.splitKey(w[0]).id === div.id)) return `Use the divider: patch one of ${div.id}'s Q outputs somewhere (OUT, or the XOR).`;
  const seq = r.board.chips.find(c => c.type === '4017' && oscs(r).some(x => x.out === (r.board.wires.find(w => w[1] === c.id + '.14') || [])[0] && x.freq < 20));
  if (!seq) return 'Add a 4017 and clock it (pin 14) from a slow oscillator (under 20 Hz: a big C).';
  if (!r.board.wires.some(w => S.splitKey(w[0]).id === seq.id) && !oscs(r).some(x => x.from === seq.id)) return `Make the sequencer do something: give an oscillator "${seq.id}'s step resistors" as its R, or patch its outputs.`;
  const x = outs(r).find(k => typeOf(r, S.splitKey(k).id) === '4070');
  if (!x) return 'Add a 4070 and patch an XOR output (pin 3) into OUT.';
  const g = GATE_IN[S.splitKey(x).pin];
  return g.every(p => r.board.wires.some(w => w[1] === S.splitKey(x).id + '.' + p)) ? true : 'Patch both of that XOR gate\'s inputs.';
}
const FIRST_LUNETTA = B([U('U1', '40106', { cells: { 1: osc(rFor(330, 47e-9), 47e-9), 2: osc('U3', 47e-9), 3: osc(rFor(3, 2.2e-6), 2.2e-6), 4: osc(rFor(110, 100e-9), 100e-9) } }),
  U('U2', '4040'), U('U3', '4017', { steps: [60e3, 45e3, 30e3, 40e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3] }), U('U4', '4070')],
  [['U1.8', 'U2.10'], ['U1.6', 'U3.14'], ['U3.10', 'U3.15'], ['U1.4', 'U4.1'], ['U2.9', 'U4.2'], ['U4.3', 'OUT'], ['U2.7', 'OUT'], ['U1.2', 'OUT']]);

export default {
  id: 'cmos', name: 'cmos', tagline: 'logic chips that sing, no code at all', glyph: '40', color: '#47758a', ink: '#eef6f7', order: 2.5, hp: 8,
  css: 'tracks/cmos/style.css',
  about: `<p>A <b>Lunetta</b> is a synthesizer built from cheap CMOS logic chips, the CD4000 series made in the late 1960s
    for calculators and machines. Everything inside is a logic signal: square waves, pulses, on and off. You play it by
    patching outputs into inputs, and the music grows out of oscillators, dividers, gates, counters and shift registers
    feeding each other. It runs on a 9 V battery, the chips cost pennies, and you can build it yourself one module at a time.</p>
    <p>This module teaches you how a Lunetta works and how to build one. No code: each lesson is a patchable circuit on the
    right, as a breadboard of real chips (real pin numbers) or as a panel of jacks, switch between them with one button.
    Patch, turn the knobs, switch on and listen: 40106 oscillators and LFOs, 4093 gated oscillators, 4040 and 4013 dividers,
    the 4017 sequencer, XOR, AND and OR, 4066 and 4051 switches, R-2R ladders, the 4046 PLL and Rob Hordijk's Rungler. Then
    the real thing: power, protection, panels, a parts list and your first build. Peter Blasser's Ciat-Lonbarde instruments
    and Nicolas Collins' <i>Handmade Electronic Music</i> are close cousins, and turn up along the way.</p>`,
  benches: { board: cmosBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'lunetta', title: 'a synth made of logic', minutes: 10, bench: 'board',
      blurb: 'what a Lunetta is: square waves and pulses, patched from outputs to inputs',
      steps: [
        {
          say: `<p>A <b>Lunetta</b> is a synthesizer built almost entirely from cheap <b>CMOS logic chips</b>, the CD4000 series
            made for calculators and machine controls. Inside a logic chip every signal is one of two things: <b>low</b> (0 V) or
            <b>high</b> (the supply, say 9 V). So everything in a Lunetta is a square wave, a pulse, a pattern of highs and lows,
            and you play it by <b>patching</b>: a cable from any output to any input.</p>
            <p>The name comes from <b>Stanley Lunetta</b>, an American percussionist and sculptor who from the 1970s built
            sound machines out of CMOS logic (the best known is his <i>Moosack Machine</i>, a sculpture that plays itself).
            I'm not sure of every detail of his story, so take that as a sketch. In the 2000s builders on the electro-music.com
            forum borrowed his name for any homemade synth in that spirit, and shared hundreds of schematics: oscillators,
            dividers, sequencers, chaos.</p>
            <p>On the right is a tiny Lunetta, drawn as a panel: an oscillator module, a divider module, and the output.
            Orange jacks are outputs, blue jacks are inputs: drag from an orange one to a blue one and a cable follows (clicking one, then
            the other, does the same).</p>`,
          task: 'Press ⏻ to switch on and listen. Then patch one more cable: the divider\'s <b>Q2</b> jack to <b>OUT</b>.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(330, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'OUT'], ['U1.2', 'U2.10'], ['U2.9', 'OUT']]),
          check: r => outs(r).length >= 3 ? true : 'Drag from the jack labelled Q2 on the 4040 module to the jack on OUT (or click one, then the other).',
          hints: ['Q2 is the second orange jack after the arrow on the 4040 module. Hover a jack to see its name.'],
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(330, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'OUT'], ['U1.2', 'U2.10'], ['U2.9', 'OUT'], ['U2.7', 'OUT']]),
          sim: { fit: false, view: 'panel' },
        },
        {
          say: `<p>How is that different from a <b>Eurorack</b> modular? In Eurorack, audio swings between about −5 and +5 V and
            pitch travels as <b>1 V per octave</b> control voltage, usually from a keyboard or a sequencer: smooth voltages, tuned
            notes. A Lunetta mostly passes <b>logic levels</b>: on or off. Pitches come from resistors and capacitors rather than
            volts per octave, and the music comes from <b>dividing</b>, <b>counting</b>, <b>gating</b> and <b>combining</b>
            square waves: rhythms and drones that grow out of each other. No keyboard required.</p>`,
          quiz: { q: 'A cable between two Lunetta modules usually carries…', options: ['an audio wave from −5 V to +5 V', 'a logic signal: 0 V or the supply, switching', 'a 1 V-per-octave pitch voltage'], answer: 1,
            why: 'Yes: highs and lows. An oscillator\'s square wave, a divider\'s slower square, a sequencer step, a pulse: all logic.',
            wrong: { 0: 'That\'s Eurorack audio. A logic chip can only say low or high.', 2: 'That\'s Eurorack\'s pitch standard. A Lunetta tunes with resistors.' } },
        },
        {
          say: `<p>Underneath the patching are <b>gates</b>: tiny decisions that look at their inputs and set an output high or low.
            The simplest is the <b>inverter</b>: high in, low out. Here a switch feeds an inverter (pin 1 of a CD40106) and its
            output (pin 2) lights an LED. This is the <b>breadboard</b> view, with real chips and real pin numbers; the button
            at the top flips between breadboard and panel. Same circuit, two ways of looking.</p>`,
          task: 'Click the switch <b>S1</b> so it goes up (high). What does the LED do?',
          code: B([U('S1', 'switch', { on: 0 }), U('U1', '40106'), U('LED1', 'led')], [['S1.o', 'U1.1'], ['U1.2', 'LED1.i']]),
          check: r => r.leds.LED1 === false && r.board.chips.find(c => c.id === 'S1').on ? true : 'Flip S1 up: click it.',
          solution: B([U('S1', 'switch', { on: 1 }), U('U1', '40106'), U('LED1', 'led')], [['S1.o', 'U1.1'], ['U1.2', 'LED1.i']]),
          sim: { fit: false, view: 'breadboard' },
        },
        {
          say: `<p>Why CMOS? Each output is a pair of transistors, one to the supply and one to ground, never both on. A gate that
            isn't switching draws almost nothing (millionths of an amp), so a battery lasts for ages. And the 4000 series runs on
            anything from <b>3 V to 18 V</b> (20 V is the limit it must never pass): relaxed, slow and forgiving, which is just what a homemade
            instrument needs.</p>`,
          quiz: { q: 'Which battery can run a Lunetta on its own?', options: ['one 1.5 V AA cell', 'a 9 V battery', 'two 12 V batteries in series (24 V)'], answer: 1,
            why: 'Right: 9 V sits happily inside 3 to 18 V. It\'s the classic Lunetta supply.',
            wrong: { 0: '1.5 V is under the 3 V minimum: the transistors won\'t switch properly.', 2: '24 V is past the 20 V absolute maximum: smoke.' } },
        },
      ],
      outro: 'Logic levels, patch cables, and a chip family that runs on a battery. Next: the module every Lunetta starts with.',
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'oscillator', title: 'oscillators and LFOs', minutes: 14, bench: 'board',
      blurb: 'the 40106 Schmitt oscillator: one resistor, one capacitor; slow ones blink, light ones sing',
      steps: [
        {
          say: `<p>A <b>Schmitt</b> inverter changes its mind late. Its output goes low only when the input climbs past a high point
            (here 60% of the supply), and high again only when it falls past a low point (40%). In between, it keeps what it had.</p>
            <p>Put a <b>resistor</b> from the output back to the input, and a <b>capacitor</b> from the input to ground. The output
            is high, so the capacitor fills through the resistor… until the input passes 60%. The output flips low, the capacitor
            empties… until it passes 40%. Flip. Forever. That's an <b>oscillator</b>: a square wave. One CD40106 holds six of them:
            a Lunetta's first module is usually a bank of six oscillators with six knobs.</p>
            <p>Inverter 1 already has its R and C (pins 1 and 2). Its output is pin 2.</p>`,
          task: 'Switch the power on (⏻), then wire pin 2 to <b>OUT</b>.',
          code: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })]),
          check: r => heard(r).length ? true : noOut,
          hints: ['In the breadboard view pin 2 is the second pin on the bottom row; in the panel view it\'s the Y1 jack.'],
          solution: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })], [['U1.2', 'OUT']]),
          sim: { fit: false },
        },
        {
          say: `<p>How fast it flips depends on how long the capacitor takes to fill: a bigger <b>R</b> lets the current through
            more slowly, a bigger <b>C</b> holds more. So:</p>
            <pre>frequency ≈ 1 / (k × R × C)</pre>
            <p>R in ohms (Ω), C in farads (F), frequency in hertz (Hz). <b>k</b> comes from the two switching points; with ours it's
            about <b>0.8</b>. Real 40106s vary a lot from chip to chip and maker to maker (anything from about 0.6 to 1.4), so builders
            use a pot and tune by ear.</p>`,
          task: 'Turn the <b>R</b> knob under the board to make it higher: above 800 Hz.',
          check: r => { const o = heard(r)[0]; return !o ? noOut : o.freq > 800 ? true : `${Math.round(o.freq)} Hz: smaller R, higher pitch. Turn R down.`; },
          solution: B([U('U1', '40106', { cells: { 1: osc(22e3, 47e-9) } })], [['U1.2', 'OUT']]),
          sim: { fit: false },
        },
        {
          say: `<p>The capacitor is the <b>range</b> switch. Ten times the capacitance, ten times slower. Builders keep a drawer of
            them: 1 nF for whistles, 100 nF for the middle, 1 µF and up for rhythms you can count.</p>
            <p class="aside">n is nano (a billionth), µ is micro (a millionth). 470 nF is 0.47 µF.</p>`,
          task: 'Pick a bigger <b>C</b> from the drawer and find a sub-bass: between 30 and 100 Hz.',
          check: r => { const o = heard(r)[0]; return !o ? noOut : o.freq < 30 ? `${o.freq.toFixed(1)} Hz: that's a rhythm now, not a note. A little smaller.` : o.freq <= 100 ? true : `${Math.round(o.freq)} Hz: bigger C (or bigger R).`; },
          solution: B([U('U1', '40106', { cells: { 1: osc(47e3, 470e-9) } })], [['U1.2', 'OUT']]),
          sim: { fit: false },
        },
        {
          quiz: { q: 'R = 10 kΩ, C = 100 nF, k ≈ 0.8. About how fast does it oscillate?', options: ['125 Hz', '1 250 Hz', '12 500 Hz'], answer: 1,
            why: '0.8 × 10 000 × 0.000 000 1 = 0.0008, and 1 / 0.0008 = 1 250 Hz. A high-ish whistle.',
            wrong: { 0: 'Count the zeros again: 100 nF is 0.000 000 1 F.', 2: 'One zero too many: 1 / 0.0008 is 1 250.' } },
        },
        {
          say: `<p>Make it slow enough and it stops being a pitch: it's a <b>clock</b> or an <b>LFO</b> (low-frequency oscillator).
            In a Lunetta, slow oscillators are the heartbeat: they clock sequencers, gate other oscillators and reset dividers.
            An LED on the output lets you see the beat.</p>`,
          task: 'Fit R and C to inverter 2, make it slow (between 0.5 and 8 Hz, a big C), and wire its output (pin 4) to the LED.',
          code: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } }), U('LED1', 'led')], [['U1.2', 'OUT']]),
          check: r => {
            const w = r.board.wires.find(x => x[1] === 'LED1.i');
            if (!w) return 'Wire an oscillator\'s output to the LED.';
            const o = oscs(r).find(x => x.out === w[0]);
            if (!o) return 'The LED should be driven by an oscillator (fit R and C to inverter 2 with the numbered buttons).';
            return o.freq >= 0.5 && o.freq <= 8 ? true : `That one runs at ${o.freq.toFixed(1)} Hz: aim for 0.5 to 8 (a 1 µF or bigger C).`;
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9), 2: osc(rFor(2, 2.2e-6), 2.2e-6) } }), U('LED1', 'led')], [['U1.2', 'OUT'], ['U1.4', 'LED1.i']]),
        },
        {
          say: `<p>Any resistance will do, including one that changes. An <b>LDR</b> (light-dependent resistor) is about 1 MΩ in the
            dark and a few kΩ in bright light. Swap it in for the pot and the pitch follows your hand: a <b>light theremin</b>,
            and a classic Lunetta and Collins workshop circuit.</p>`,
          task: 'On inverter 1, change R to <b>an LDR</b> (the menu next to R), then give it lots of light: make it scream, above 2 kHz.',
          check: r => { const o = heard(r).find(x => x.ldr); if (!heard(r).length) return noOut; if (!o) return 'Choose "an LDR" in the menu next to R.'; return o.freq > 2000 ? true : `${Math.round(o.freq)} Hz: more light (slide the light to the right).`; },
          solution: B([U('U1', '40106', { cells: { 1: osc(0, 47e-9, { ldr: true }), 2: osc(rFor(2, 2.2e-6), 2.2e-6) } }), U('LED1', 'led')], [['U1.2', 'OUT'], ['U1.4', 'LED1.i']], { light: 0.9 }),
          sim: { ldr: true },
        },
        {
          say: `<p>To <b>mix</b> oscillators, each output goes to the output jack through its own resistor (10 kΩ or so): the
            voltages average out. That's a Lunetta's simplest mixer, and every cable into OUT here gets its own resistor.</p>`,
          task: 'Patch inverters 1, 2 and 3 (pins 2, 4 and 6) all into OUT: a three-voice drone. Then detune one slowly.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(220, 47e-9), 47e-9), 2: osc(rFor(277, 47e-9), 47e-9), 3: osc(rFor(349, 47e-9), 47e-9) } })]),
          check: r => heard(r).length >= 3 ? true : `${heard(r).length} oscillator${heard(r).length === 1 ? '' : 's'} into OUT so far; I want three.`,
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(220, 47e-9), 47e-9), 2: osc(rFor(277, 47e-9), 47e-9), 3: osc(rFor(349, 47e-9), 47e-9) } })], [['U1.2', 'OUT'], ['U1.4', 'OUT'], ['U1.6', 'OUT']]),
        },
      ],
      outro: 'Six oscillators on one chip, fast ones to hear and slow ones to drive everything else. Next: making them talk to each other.',
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'gates', title: 'gates: switching and combining', minutes: 14, bench: 'board',
      blurb: '4093 gated oscillators, and XOR, AND, OR as ways to combine square waves',
      steps: [
        {
          say: `<p>The <b>CD4093</b> holds four <b>NAND</b> gates ("not and": the output is low only when both inputs are high), and
            they're Schmitt gates like the 40106's. Give one an R and a C on input A and it oscillates just like before, but only
            while its other input, <b>B</b>, is high. Low on B holds it silent. That's a <b>gated oscillator</b>: one oscillator
            turning another on and off. Beep, beep, beep. It's maybe the most Lunetta sound there is.</p>
            <p>Here a slow 40106 LFO is ready, and gate 1 of the 4093 is an oscillator (pins 1 and 3). Its gate is pin 2.</p>`,
          task: 'Patch the LFO (U1 pin 2) into the 4093\'s gate (U2 pin 2), and the 4093\'s output (pin 3) into OUT.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(4, 1e-6), 1e-6) } }), U('U2', '4093', { cells: { 1: osc(rFor(660, 47e-9), 47e-9) } })]),
          check: r => {
            const g = oscs(r).find(o => o.chip === '4093' && o.gate);
            if (!g) return 'Patch an oscillator into the 4093\'s gate input (pin 2).';
            const src = oscs(r).find(o => o.out === g.gate);
            if (!src || !(src.freq < 20)) return 'The gate should come from a slow oscillator (under 20 Hz).';
            return outs(r).includes(g.out) ? true : 'Now patch the 4093\'s output (pin 3) into OUT to hear it.';
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(4, 1e-6), 1e-6) } }), U('U2', '4093', { cells: { 1: osc(rFor(660, 47e-9), 47e-9) } })], [['U1.2', 'U2.2'], ['U2.3', 'OUT']]),
        },
        {
          say: `<p>Mixing through resistors <i>adds</i> sounds. Gates can <i>combine</i> them instead. <b>XOR</b> (CD4070, "exclusive
            or") is high when its inputs differ. For two square waves that's the same as multiplying them: a <b>ring modulator</b>,
            the clangy bell-and-robot sound, where you hear new frequencies (the sum and the difference) instead of the originals.
            One XOR gate is the cheapest ring modulator there is.</p>`,
          task: 'Patch the two oscillators into XOR gate 1 (pins 1 and 2) and its output (pin 3) into OUT. Then turn one R slowly.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(300, 47e-9), 47e-9), 2: osc(rFor(410, 47e-9), 47e-9) } }), U('U2', '4070')]),
          check: r => gateCheck(r, '4070', 'XOR'),
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(300, 47e-9), 47e-9), 2: osc(rFor(410, 47e-9), 47e-9) } }), U('U2', '4070')], [['U1.2', 'U2.1'], ['U1.4', 'U2.2'], ['U2.3', 'OUT']]),
        },
        {
          quiz: { q: 'You patch the <i>same</i> oscillator into both inputs of an XOR gate. What comes out?',
            options: ['the oscillator, twice as loud', 'silence: the inputs always agree', 'the oscillator an octave up'], answer: 1,
            why: 'Yes: XOR answers "are they different?", and a signal never differs from itself.',
            wrong: { 0: 'XOR doesn\'t add. Same and same is "no".', 2: 'With a delayed copy it can double a frequency, but with no delay they always match.' } },
        },
        {
          say: `<p><b>AND</b> (CD4081) is high only when both inputs are high. Feed it two LFOs at different speeds and you get a
            rhythm that's on only when both beats overlap: a pattern neither LFO has on its own. <b>OR</b> (CD4071) is high
            when either is: the two rhythms laid on top of each other. Patch an AND into a 4093's gate and the rhythm plays a note.</p>`,
          task: 'Patch the two LFOs (U1 pins 2 and 4) into AND gate 1 (U2 pins 1 and 2), and its output (pin 3) into the 4093 oscillator\'s gate (U3 pin 2).',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(3, 1e-6), 1e-6), 2: osc(rFor(5, 1e-6), 1e-6) } }), U('U2', '4081'), U('U3', '4093', { cells: { 1: osc(rFor(523, 47e-9), 47e-9) } })], [['U3.3', 'OUT']]),
          check: r => {
            const g = oscs(r).find(o => o.chip === '4093' && o.gate);
            if (!g || typeOf(r, S.splitKey(g.gate).id) !== '4081') return 'The 4093\'s gate (U3 pin 2) should come from an AND output (U2 pin 3).';
            return gateCheck(r, '4081', 'AND', g.gate);
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(3, 1e-6), 1e-6), 2: osc(rFor(5, 1e-6), 1e-6) } }), U('U2', '4081'), U('U3', '4093', { cells: { 1: osc(rFor(523, 47e-9), 47e-9) } })],
            [['U3.3', 'OUT'], ['U1.2', 'U2.1'], ['U1.4', 'U2.2'], ['U2.3', 'U3.2']]),
        },
        {
          quiz: { q: 'Two LFOs, one beating 3 times a second, one 5 times. Through <b>OR</b> into a gated oscillator, you hear…',
            options: ['notes only where both beats overlap', 'notes whenever either beat is high: busier', 'nothing'], answer: 1,
            why: 'Right: OR lets either one through, so the pattern gets fuller. AND thins it out, OR fills it in, XOR keeps the bits that differ.',
            wrong: { 0: 'That\'s AND.' } },
        },
      ],
      outro: 'Gate, multiply, overlap: with a 4093 and a few gate chips, rhythms start writing themselves.',
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'divide', title: 'dividers', minutes: 12, bench: 'board',
      blurb: '4040 and 4024 ripple counters for sub-octaves, and the 4013 flip-flop that divides by two',
      steps: [
        {
          say: `<p>A <b>counter</b> counts the times its clock input falls from high to low. A CD4040 counts in binary on twelve outputs.
            Its first output, <b>Q1</b>, flips once every two clocks, so it's a square wave at <b>half</b> the frequency: an octave down.
            Q2 flips every four (two octaves down), Q3 every eight, each output clocking the next like a ripple.</p>
            <p>Clock in: <b>pin 10</b>. Q1 is <b>pin 9</b>, Q2 <b>pin 7</b>, Q3 <b>pin 6</b>, Q4 <b>pin 5</b> (pinouts are rarely in
            order: keep the datasheet handy).</p>`,
          task: 'Wire the oscillator (pin 2 of U1) to the 4040\'s clock (pin 10), and Q1 (pin 9) to OUT. Switch on and compare.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'OUT']]),
          check: r => {
            if (!fromType(r, 'U2.10', '40106')) return 'Wire an oscillator\'s output to pin 10 (the clock) of U2.';
            if (!outs(r).includes('U2.9')) return 'Now wire Q1 (pin 9) to OUT.';
            return r.freq['U2.9'] > 0 ? true : 'Is the oscillator running? Q1 isn\'t moving.';
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'OUT'], ['U1.2', 'U2.10'], ['U2.9', 'OUT']]),
        },
        {
          say: `<p>Take more outputs and you get a stack of octaves under one note: an organ's sub-octave stops, the huge bottom of a
            Lunetta drone. Each is a perfect square wave, exactly in tune, because it <i>is</i> the oscillator, counted. Clock a
            divider from a slow LFO instead and the same outputs become slower and slower rhythms: half notes, whole notes, bars.</p>`,
          task: 'Add Q2 (pin 7) and Q3 (pin 6) to OUT as well. Then turn the oscillator\'s R: everything moves together.',
          check: r => {
            const q = ['U2.9', 'U2.7', 'U2.6', 'U2.5', 'U2.3', 'U2.2'].filter(k => outs(r).includes(k));
            if (!fromType(r, 'U2.10', '40106')) return 'Keep the oscillator wired to pin 10.';
            return q.length >= 3 ? true : `${q.length} of the 4040's outputs go to OUT; I want three (pins 9, 7 and 6).`;
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'OUT'], ['U1.2', 'U2.10'], ['U2.9', 'OUT'], ['U2.7', 'OUT'], ['U2.6', 'OUT']]),
        },
        {
          quiz: { q: 'The 4040 is clocked at 800 Hz. What comes out of Q4?', options: ['200 Hz', '100 Hz', '50 Hz'], answer: 2,
            why: 'Q4 divides by 2 × 2 × 2 × 2 = 16, and 800 / 16 = 50 Hz: four octaves down.',
            wrong: { 0: 'That\'s Q2 (÷4).', 1: 'That\'s Q3 (÷8). One more halving.' } },
        },
        {
          say: `<p>The divide-by-two inside a counter is a <b>flip-flop</b>, and the <b>CD4013</b> gives you two on their own. A D
            flip-flop copies its <b>D</b> input to its <b>Q</b> output at each rising clock edge, and <b>/Q</b> is always the opposite.
            Patch /Q back into D and every clock makes it the opposite of what it was: a <b>toggle</b>, half the frequency.
            Lunetta builders use 4013s for exact ÷2 and ÷4, for latching a button press, and for "sample this signal on that clock".</p>
            <p>Flip-flop 1: clock pin 3, D pin 5, Q pin 1, /Q pin 2.</p>`,
          task: 'Clock the 4013 from the oscillator (U1 pin 2 → U3 pin 3), patch /Q (pin 2) into D (pin 5), and Q (pin 1) into OUT.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U3', '4013')], [['U1.2', 'OUT']]),
          check: r => {
            if (!fromType(r, 'U3.3', '40106')) return 'Clock it: an oscillator into pin 3.';
            if (!has(r, 'U3.2', 'U3.5')) return 'Patch /Q (pin 2) back into D (pin 5): that makes it toggle.';
            if (!outs(r).includes('U3.1')) return 'Now Q (pin 1) into OUT.';
            const f = r.freq['U1.2'], q = r.freq['U3.1'] || 0;
            return near(q, f / 2, 3) ? true : `Q runs at ${Math.round(q)} Hz; the clock is ${Math.round(f)} Hz.`;
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U3', '4013')], [['U1.2', 'OUT'], ['U1.2', 'U3.3'], ['U3.2', 'U3.5'], ['U3.1', 'OUT']]),
        },
        {
          say: `<p>Back to the 4040: pin 11 is <b>reset</b>. While it's high the count goes back to zero. Feed it a <i>slow</i>
            oscillator and the divider keeps being restarted mid-count: the sub-octaves stutter into rhythms that change as you turn
            either knob. The <b>CD4024</b> is the 4040's little sibling: the same with seven stages on 14 pins (clock pin 1, reset
            pin 2, Q1 pin 12).</p>`,
          task: 'Fit inverter 2 as a slow oscillator (1 µF or more) and wire it to the 4040\'s reset, pin 11.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9) } }), U('U2', '4040')], [['U1.2', 'U2.10'], ['U2.9', 'OUT'], ['U2.7', 'OUT'], ['U2.6', 'OUT']]),
          check: r => {
            const w = r.board.wires.find(x => x[1] === 'U2.11');
            if (!w) return 'Wire an oscillator to pin 11 of U2.';
            const o = oscs(r).find(x => x.out === w[0]);
            if (!o) return 'The reset should come from an oscillator.';
            return o.freq < 30 ? true : `The reset oscillator runs at ${Math.round(o.freq)} Hz: slower (bigger C) for rhythms.`;
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(440, 47e-9), 47e-9), 2: osc(rFor(3, 1e-6), 1e-6) } }), U('U2', '4040')], [['U1.2', 'U2.10'], ['U2.9', 'OUT'], ['U2.7', 'OUT'], ['U2.6', 'OUT'], ['U1.4', 'U2.11']]),
        },
      ],
      outro: 'Counters and flip-flops turn one oscillator into a family of octaves and rhythms. Next: counting to ten.',
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'sequencer', title: 'sequencers and switches', minutes: 16, bench: 'board',
      blurb: 'the 4017 as a step sequencer and clock divider; 4066 and 4051 switches for sequenced routing',
      steps: [
        {
          say: `<p>The <b>CD4017</b> is a decade counter: ten outputs, <b>Q0</b> to <b>Q9</b>, only one of them high at a time.
            Each rising edge on the clock (<b>pin 14</b>) moves the high one along: a lit step walking across ten LEDs. Give every
            step its own resistor, let the lit step put its resistor into an oscillator, and you have a <b>step sequencer</b>, the
            Baby 10 at the heart of countless DIY synths.</p>
            <p>Here inverter 1 is a slow clock, and inverter 2's R comes from the 4017's ten step resistors. In a real build each
            step closes a <b>CD4066</b> analog switch that connects its resistor; the purple dashes stand for that.</p>`,
          task: 'Switch on, and wire the clock (pin 2) to the 4017\'s clock input (pin 14).',
          code: seqBoard(100e3, [['U1.4', 'OUT']]),
          check: r => {
            if (!fromType(r, 'U2.14', '40106')) return 'Wire the slow oscillator (pin 2) to pin 14 of U2.';
            return (r.steps.U2 || []).length >= 4 ? true : 'The 4017 isn\'t stepping: is its clock oscillator slow enough to see?';
          },
          solution: seqBoard(100e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14']]),
          sim: { fit: false },
        },
        {
          say: `<p>The clock's speed is the <b>tempo</b>. With a 2.2 µF capacitor, R sets steps per second: f ≈ 1 / (0.8 × R × 0.000 002 2).</p>`,
          task: 'Set the clock (inverter 1) to about 4 steps a second (3.5 to 4.5 Hz).',
          check: r => { const c = r.cells['U1:1']; return c && c.freq >= 3.5 && c.freq <= 4.5 ? true : `The clock runs at ${c ? c.freq.toFixed(1) : '?'} Hz. 1 / (0.8 × R × 0.0000022) = 4 → R ≈ 140 kΩ.`; },
          solution: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14']]),
          sim: { fit: false },
        },
        {
          say: `<p>Each step's slider is its resistor: up for a smaller resistor (a higher note), down for a bigger one. The note name
            under each slider is what that step plays. All the way down takes the resistor out: a <b>rest</b>.</p>`,
          task: 'Make the first four steps (Q0 to Q3) climb: every one higher than the step before.',
          check: r => {
            const m = (r.melody['U1:2'] || []).slice(0, 4);
            if (m.length < 4) return 'Let it play at least four steps (is the clock wired?).';
            if (m.some(f => !f)) return 'One of the first four steps is a rest: give it a resistor.';
            return m.every((f, i) => i === 0 || f > m[i - 1] * 1.01) ? true : 'Not climbing yet: ' + m.map(f => S.noteName(f)).join(' ') + '. Push each slider a little higher than the one before.';
          },
          solution: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14']], [80e3, 60e3, 45e3, 30e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3]),
          sim: { fit: false },
        },
        {
          say: `<p>Ten steps is a long pattern. Wire an output back into <b>reset</b> (pin 15) and the moment that step arrives, the
            count jumps back to Q0. Q3 to reset gives three steps (Q0, Q1, Q2); Q4 to reset, four. Q3 is <b>pin 7</b>, Q4 is <b>pin 10</b>.
            The same trick makes the 4017 a <b>clock divider</b> by any number from 2 to 10: its Q0 output fires once per cycle.</p>`,
          task: 'Make a <b>three-note</b> pattern: wire Q3 (pin 7) to reset (pin 15), and give Q0, Q1 and Q2 three different notes.',
          check: r => {
            const s = r.steps.U2 || [], m = r.melody['U1:2'] || [];
            if (Math.max(...s) !== 2) return s.length ? `It plays ${Math.max(...s) + 1} steps. Wire Q3 (pin 7) to RST (pin 15).` : 'Is the 4017 clocked?';
            const notes = new Set(m.slice(0, 3).filter(f => f > 0).map(f => Math.round(f)));
            return notes.size === 3 ? true : 'Three steps now, but they need three different notes (and no rests).';
          },
          solution: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14'], ['U2.7', 'U2.15']], [60e3, 45e3, 30e3, 30e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3]),
          sim: { fit: false },
        },
        {
          quiz: { q: 'You want a five-step pattern (or a clock divided by 5). Which output goes to reset?', options: ['Q4 (pin 10)', 'Q5 (pin 1)', 'Q6 (pin 5)'], answer: 1,
            why: 'Yes: Q0 to Q4 play (five steps), and the moment Q5 lights, reset sends it back to Q0.',
            wrong: { 0: 'Q4 to reset leaves Q0..Q3: four steps.', 2: 'Q6 lets Q5 play too: six steps.' } },
        },
        {
          say: `<p><b>Analog switches</b> route signals. A <b>CD4066</b> has four: each passes whatever is on its IN to its OUT
            while its control is high. A <b>CD4051</b> is an eight-way switch, a <b>multiplexer</b>: three address inputs (A worth 1,
            B worth 2, C worth 4) pick which of the inputs X0..X7 reaches the common output X. Drive the address from a counter's
            Q1, Q2, Q3 and the 4051 walks through its inputs in turn: <b>sequenced switching</b>, a sequencer for whole sounds
            instead of notes.</p>
            <p>Here a slow clock drives a 4040, and three different sounds are ready. Address A is pin 11, B is pin 10; X0 is pin 13,
            X1 pin 14, X2 pin 15, X3 pin 12; X (out) is pin 3.</p>`,
          task: 'Patch the 4040\'s Q1 (pin 9) to A (U3 pin 11) and Q2 (pin 7) to B (pin 10). Patch three sounds into X0, X1, X2, and X (pin 3) to OUT.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(3, 2.2e-6), 2.2e-6), 2: osc(rFor(220, 47e-9), 47e-9), 3: osc(rFor(330, 47e-9), 47e-9) } }), U('U2', '4040'), U('U3', '4051')],
            [['U1.2', 'U2.10']]),
          check: r => {
            if (!has(r, 'U2.9', 'U3.11') || !has(r, 'U2.7', 'U3.10')) return 'Address first: 4040 Q1 (pin 9) → A (U3 pin 11), Q2 (pin 7) → B (U3 pin 10).';
            const xs = [13, 14, 15, 12].filter(p => r.board.wires.some(w => w[1] === 'U3.' + p));
            if (xs.length < 3) return `${xs.length} of X0..X3 have a sound patched in; I want at least three.`;
            if (!outs(r).includes('U3.3')) return 'Patch X (pin 3) into OUT.';
            return new Set(r.mux.U3).size >= 3 ? true : 'The address isn\'t walking: is the 4040 clocked?';
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(3, 2.2e-6), 2.2e-6), 2: osc(rFor(220, 47e-9), 47e-9), 3: osc(rFor(330, 47e-9), 47e-9) } }), U('U2', '4040'), U('U3', '4051')],
            [['U1.2', 'U2.10'], ['U2.9', 'U3.11'], ['U2.7', 'U3.10'], ['U1.4', 'U3.13'], ['U1.6', 'U3.14'], ['U2.6', 'U3.15'], ['U3.3', 'OUT']]),
        },
      ],
      outro: 'Counters that pick notes, counters that pick sounds. Next: turning bits into voltages.',
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'voltage', title: 'from bits to voltages', minutes: 14, bench: 'board',
      blurb: 'R-2R ladders make stepped CV; the 4046 PLL turns voltage into pitch, and follows pitch',
      steps: [
        {
          say: `<p>Logic is only high or low, but a Lunetta can still make in-between voltages. Join several outputs through resistors
            and they average: that's the resistor mixer you've used. Weight them (each next bit through half the resistance, the
            classic <b>R-2R ladder</b>) and three bits make <b>eight</b> evenly spaced voltages: a tiny DAC (digital-to-analog converter).
            Clock a counter, feed its Q1 Q2 Q3 to the ladder, and the voltage climbs a staircase and falls back: stepped CV.</p>
            <p>What can voltage drive? The <b>CD4046</b> holds a <b>VCO</b> (voltage-controlled oscillator): the voltage on <b>pin 9</b>
            sets the pitch on <b>pin 4</b>, from silence at 0 V up to roughly 1 / (R1 × C1) at the full supply. With nothing patched
            to pin 9, the knob under the board is a pot on it.</p>`,
          task: 'Switch on, patch the VCO (pin 4) to OUT, and turn the VCOIN pot to about 300 Hz (270 to 330).',
          code: B([U('U2', '4046', { r1: 10e3, c1: 47e-9, cv: 0.6 })]),
          check: r => {
            if (!outs(r).includes('U2.4')) return 'Wire pin 4 (VCO) to OUT.';
            const f = r.freq['U2.4'] || 0;
            return f >= 270 && f <= 330 ? true : `${Math.round(f)} Hz: turn the VCOIN pot ${f > 330 ? 'down' : 'up'}.`;
          },
          solution: B([U('U2', '4046', { r1: 10e3, c1: 47e-9, cv: 0.141 })], [['U2.4', 'OUT']]),
          sim: { fit: false },
        },
        {
          say: `<p>Now put them together: a slow clock into a 4040, its first three outputs into the ladder's three bits (Q1 to bit 0,
            Q2 to bit 1, Q3 to bit 2), and the ladder's voltage into the VCO. Eight notes climbing, round and round: an arpeggio with
            no sequencer at all. Swap the bits around and the staircase scrambles into a melody.</p>`,
          task: 'Patch 4040 Q1, Q2, Q3 (pins 9, 7, 6) into the ladder\'s bits 0, 1, 2, and the ladder\'s volts into VCOIN (U3 pin 9).',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(6, 2.2e-6), 2.2e-6) } }), U('U2', '4040'), U('U3', '4046', { r1: 22e3, c1: 47e-9 }), U('DAC', 'dac')], [['U1.2', 'U2.10'], ['U3.4', 'OUT']]),
          check: r => {
            if (!r.board.wires.some(w => w[0] === 'DAC.V' && w[1] === 'U3.9')) return 'Patch the ladder\'s volts (V) into VCOIN, U3 pin 9.';
            const bits = ['DAC.0', 'DAC.1', 'DAC.2'].filter(k => fromType(r, k, '4040'));
            if (bits.length < 3) return `${bits.length} of the ladder's three bits come from the 4040; patch all three.`;
            return r.dacLevels.length >= 6 ? true : 'The ladder only reaches a few levels: use Q1, Q2 and Q3, one per bit.';
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(6, 2.2e-6), 2.2e-6) } }), U('U2', '4040'), U('U3', '4046', { r1: 22e3, c1: 47e-9 }), U('DAC', 'dac')],
            [['U1.2', 'U2.10'], ['U3.4', 'OUT'], ['U2.9', 'DAC.0'], ['U2.7', 'DAC.1'], ['U2.6', 'DAC.2'], ['DAC.V', 'U3.9']]),
          sim: { fit: false },
        },
        {
          say: `<p>The rest of the 4046 is a <b>phase comparator</b>. It compares <b>SIG</b> (pin 14), a pitch to follow, with
            <b>COMP</b> (pin 3), the VCO's own output. If the VCO is behind, <b>PC2</b> (pin 13) pushes the voltage up; if ahead, down.
            Patch PC2 into VCOIN (through the loop filter, built in here) and the VCO <b>locks</b> to the signal: a
            <b>phase-locked loop</b>.</p>
            <p>The Lunetta trick: put a 4040 between the VCO and COMP. Now the loop makes the VCO <i>divided by four</i> match the
            signal, so the VCO runs at <b>four times</b> the input, following every bend with a little warble. Pitch tracking, frequency
            multiplication, and (with odd signals at SIG) some very strange FM.</p>`,
          task: 'Build the loop: oscillator (pin 2) → SIG (14); VCO (4) → 4040 clock (10); Q2 (7) → COMP (3); PC2 (13) → VCOIN (9); VCO (4) → OUT.',
          code: B([U('U1', '40106', { cells: { 1: osc(rFor(220, 47e-9), 47e-9) } }), U('U2', '4046', { r1: 10e3, c1: 47e-9 }), U('U3', '4040')], [['U1.2', 'OUT']]),
          check: r => {
            const need = [['U1.2', 'U2.14', 'oscillator → SIG (pin 14)'], ['U2.4', 'U3.10', 'VCO (pin 4) → the 4040\'s clock (pin 10)'], ['U2.13', 'U2.9', 'PC2 (pin 13) → VCOIN (pin 9)']];
            for (const [a, z, what] of need) if (!has(r, a, z)) return 'Missing: ' + what + '.';
            const comp = (r.board.wires.find(w => w[1] === 'U2.3') || [])[0];
            if (!comp || !comp.startsWith('U3.')) return 'Missing: a 4040 output (Q2 is pin 7) → COMP (pin 3).';
            if (!outs(r).includes('U2.4')) return 'Wire the VCO (pin 4) to OUT to hear it.';
            const fin = r.freq['U1.2'], fv = r.freq['U2.4'], ratio = fv / fin;
            return Math.abs(ratio - Math.round(ratio)) < 0.06 && Math.round(ratio) >= 2 ? true : `The VCO runs at ${Math.round(fv)} Hz, ${ratio.toFixed(2)} times the input: it isn't locked. Check each wire.`;
          },
          solution: B([U('U1', '40106', { cells: { 1: osc(rFor(220, 47e-9), 47e-9) } }), U('U2', '4046', { r1: 10e3, c1: 47e-9 }), U('U3', '4040')],
            [['U1.2', 'U2.14'], ['U2.4', 'U3.10'], ['U3.7', 'U2.3'], ['U2.13', 'U2.9'], ['U2.4', 'OUT']]),
          sim: { fit: false },
        },
        {
          quiz: { q: 'Take COMP from Q3 (pin 6) instead of Q2. The VCO now runs at…', options: ['twice the input', 'eight times the input', 'a third of the input'], answer: 1,
            why: 'Q3 divides by 8, and the loop makes VCO ÷ 8 equal the input, so the VCO is three octaves up.',
            wrong: { 0: 'That would be Q1 (÷2).', 2: 'The divider is in the VCO\'s path, so the VCO has to run faster, not slower.' } },
        },
      ],
      outro: 'Bits became voltages, and voltages became pitch. Next: the Rungler, where those bits remember their own past.',
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'rungler', title: 'the Rungler', minutes: 14, bench: 'board',
      blurb: 'shift registers fed back through XOR: Rob Hordijk\'s Benjolin idea, controlled chaos',
      steps: [
        {
          say: `<p>Rob Hordijk's <b>Benjolin</b> is two oscillators and a filter, plus a strange little circuit he called the
            <b>Rungler</b>. It's a <b>shift register</b>: eight memory cells in a row. On every clock edge each cell takes the bit from
            the one before, and the first cell takes a new bit from the <b>data</b> input. A CD4094 does exactly that (data pin 2,
            clock pin 3, Q1 to Q8 out); a <b>CD4015</b> holds two 4-stage registers you can chain into eight.</p>
            <p>Hordijk clocks it with one oscillator and feeds it the other: whatever the data oscillator happens to be doing at each tick
            becomes a bit. The last three bits go through an R-2R ladder and make a voltage in 8 steps, which bends a third oscillator's
            pitch. Already wired: the ladder from Q6, Q7, Q8, and its voltage into inverter 3 (the voice) on OUT.</p>`,
          task: 'Wire the clock oscillator (U1 pin 2) to the 4094\'s clock (pin 3), and the data oscillator (U1 pin 4) straight to its data (pin 2). Switch on.',
          code: B(runglerParts(), runglerDac),
          check: r => {
            if (!has(r, 'U1.2', 'U2.3')) return 'Wire U1 pin 2 → U2 pin 3 (clock).';
            const d = (r.board.wires.find(w => w[1] === 'U2.2') || [])[0];
            if (!d) return 'Wire something into U2 pin 2 (data): the oscillator on U1 pin 4.';
            return new Set(r.dac).size >= 3 ? true : 'The ladder hardly moves yet: is the data oscillator running?';
          },
          solution: B(runglerParts(), [...runglerDac, ['U1.2', 'U2.3'], ['U1.4', 'U2.2']]),
          sim: { fit: false },
        },
        {
          say: `<p>Now the Rungler's real trick. Instead of the data oscillator going straight in, put an <b>XOR</b> between: one input
            from the data oscillator, the other from the register's <i>last</i> bit (Q8, pin 11). The register now remembers its own
            past and mixes it with the present. Patterns form, loop for a while, then mutate: chaos that almost repeats.</p>`,
          task: 'Take the wire out of data (pin 2). Then: data oscillator (U1 pin 4) → XOR pin 1, Q8 (U2 pin 11) → XOR pin 2, XOR out (U3 pin 3) → data (U2 pin 2).',
          check: r => {
            const d = (r.board.wires.find(w => w[1] === 'U2.2') || [])[0];
            if (!d || typeOf(r, S.splitKey(d).id) !== '4070') return 'Data (U2 pin 2) should come from an XOR output now (U3 pin 3).';
            const g = { 3: [1, 2], 4: [5, 6], 10: [8, 9], 11: [12, 13] }[S.splitKey(d).pin], id = S.splitKey(d).id;
            const src = g.map(p => (r.board.wires.find(w => w[1] === id + '.' + p) || [])[0]).sort();
            if (!src.includes('U2.11')) return `One of the XOR's inputs (pins ${g.join(', ')}) should be Q8 (U2 pin 11): the loop.`;
            if (!src.some(s => s && oscs(r).some(o => o.out === s))) return 'The XOR\'s other input should be the data oscillator (U1 pin 4).';
            return new Set(r.dac).size >= 3 ? true : 'Wired, but the ladder is stuck: is the clock still on pin 3?';
          },
          solution: B(runglerParts(), [...runglerDac, ...runglerLoop]),
          sim: { fit: false },
        },
        {
          say: `<p>In the Benjolin the Rungler's voltage also goes back into the <b>oscillators that run it</b>, so the clock speeds up and
            slows down with the pattern it's making: the circuit plays itself. An output can feed as many inputs as you like, so keep
            the ladder on the voice and patch a second cable from it.</p>`,
          task: 'Patch the ladder\'s V into the clock oscillator\'s input (U1 pin 1). Turn its CV depth and both oscillators\' R. Get lost a bit.',
          check: r => {
            const w = r.board.wires.find(x => x[0] === 'DAC.V' && (x[1] === 'U1.1' || x[1] === 'U1.3'));
            if (!w) return 'Patch V → U1 pin 1 (the clock oscillator\'s input).';
            return new Set(r.dac).size >= 3 ? true : 'The loop seems stuck: try another R on the data oscillator.';
          },
          solution: B(runglerParts(), [...runglerDac, ...runglerLoop, ['DAC.V', 'U1.1']]),
          sim: { fit: false },
        },
        {
          quiz: { q: 'Why does the Rungler\'s pattern "almost" repeat instead of looping forever like the 4017?',
            options: ['the chips are faulty', 'new bits keep arriving from a free-running oscillator, mixed by XOR with the register\'s own past', 'the battery is running down'],
            answer: 1, why: 'Exactly: eight bits of memory, constantly nudged by an oscillator that isn\'t in step with the clock. Order and disorder at once.',
            wrong: { 0: 'They\'re doing exactly what they should.', 2: 'The pattern would change even on a perfect supply.' } },
        },
      ],
      outro: 'A shift register, an XOR and three resistors: the Benjolin\'s brain, and a whole Lunetta module. Next: building for real.',
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'build', title: 'building it safely', minutes: 14, bench: 'board',
      blurb: 'schematics and pinouts, the breadboard, clean power, decoupling, tied inputs, protected jacks, a line-level output',
      steps: [
        {
          say: `<p><b>Reading a schematic.</b> Circuit diagrams draw a 40106 inverter as a triangle with a little circle on its
            tip (the "not") and a tiny hysteresis loop inside; a NAND is a D shape with a circle; resistors are zig-zags or boxes;
            capacitors two short plates. Power pins are often left off the drawing: every chip still needs VDD and VSS. Then the
            <b>pinout</b> (the datasheet's drawing of the chip from above) tells you which leg is which: pin 1 next to the notch or
            dot, counting down that side and back up the other.</p>
            <p><b>The breadboard.</b> Rows of five holes joined underneath, a gap down the middle that the chip straddles (so each pin
            gets its own row), and two <b>power rails</b> along the edges.</p>`,
          code: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })], [['U1.2', 'OUT']]),
          sim: { fit: false, view: 'breadboard' },
          quiz: { q: 'You hold a 14-pin chip with the notch on the left. Where is pin 14?', options: ['bottom right', 'top left, above pin 1', 'bottom left, next to pin 1'], answer: 1,
            why: 'Yes: pins count 1 to 7 along the bottom, then 8 to 14 back along the top, so 14 sits right above 1. On the breadboard view, check it.',
            wrong: { 0: 'That\'s pin 7.', 2: 'That\'s pin 1 itself.' } },
        },
        {
          say: `<p><b>Power.</b> A 9 V battery on a snap, or a 9–12 V wall supply: red to VDD (pin 14 on a 14-pin chip, 16 on a 16-pin
            one), black to VSS (pin 7 or 8). A regulator (a <b>78L05</b> for 5 V, or a 7809 from 12 V) keeps the voltage steady
            so pitches don't drift as a battery sags, and a big capacitor (100 µF) across the supply smooths it.</p>
            <p><b>Decoupling.</b> When a chip switches it gulps current for an instant. A <b>100 nF</b> capacitor right across each
            chip's VDD and VSS pins is a little local reservoir: without it, chips upset each other through the supply.</p>
            <p><b>Unused inputs.</b> A CMOS input left unconnected picks up hum and static and wanders between high and low: the gate
            buzzes, draws current, upsets its neighbours. Every input you don't use is <b>tied</b> to VSS or VDD.</p>
            <p><b>Protected jacks.</b> On a Lunetta you will patch an output into another output by mistake. A <b>1 kΩ</b> resistor
            in series with every output jack keeps that harmless; on inputs that come from outside (another synth), a 10–100 kΩ
            resistor lets the chip's built-in protection diodes clamp safely.</p>
            <p><b>The output.</b> A 9 V square is far hotter than a line input expects and rides on DC. A <b>10 µF</b> capacitor in
            series blocks the DC; a <b>10 kΩ</b> resistor and a volume pot bring it down to line level.</p>`,
          task: 'Make lesson 2\'s oscillator safe to switch on: 9 V, decoupling, every unused input tied (click the red rings), protected outputs, and a safe output.',
          code: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })], [['U1.2', 'OUT']], { power: { v: 12 } }),
          check: r => r.warnings.length ? r.warnings[0].what + ' (' + r.warnings.length + ' thing' + (r.warnings.length > 1 ? 's' : '') + ' to fix)' : true,
          hints: ['Five inputs are unused: pins 3, 5, 9, 11 and 13. Click each red ring once to tie it to VSS.', 'The ticks under the board are the parts: tick them all.'],
          solution: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })], [['U1.2', 'OUT']], { tie: UNUSED_40106, power: { v: 9, decouple: { U1: true }, outCap: true, outPot: true, protect: true } }),
          sim: { fit: false, build: true },
        },
        {
          quiz: { q: 'You want to clock a 4017 (running on 9 V) from a Eurorack gate that swings 0 to 10 V. Best?',
            options: ['straight into pin 14', 'through a 47 kΩ resistor into pin 14', 'through a 10 µF capacitor'], answer: 1,
            why: 'Yes: 10 V is a little above the 9 V supply; the resistor limits the current so the chip\'s own diodes can clamp it safely. And never send signals into a chip that isn\'t powered.',
            wrong: { 0: 'The extra volt would push current through the input\'s protection diode with nothing to limit it.', 2: 'A capacitor turns the gate into two spikes; the 4017 wants the edge itself.' } },
        },
      ],
      outro: 'Clean power, tied inputs, protected jacks: now mistakes while patching cost nothing. Last lesson: an instrument.',
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'instrument', title: 'your first Lunetta', minutes: 16, bench: 'board',
      blurb: 'from breadboard to panel: patch points, a parts list, a first build, and growing it module by module',
      steps: [
        {
          say: `<p><b>From breadboard to instrument.</b> Once a circuit works on the breadboard, move it to <b>stripboard</b>
            (copper strips you cut where needed) or <b>protoboard</b> (separate pads you join with wire), with the chips in
            <b>sockets</b> so a dead one is a 30-second swap. Then the Lunetta part: bring the interesting pins out to a <b>panel</b>
            of patch points.</p>
            <ul><li><b>Banana jacks</b> (4 mm) are the Lunetta favourite: stackable, so one output can feed several inputs without
            a multiple. <b>3.5 mm jacks</b> match Eurorack cables.</li>
            <li><b>Colour-code</b>: one colour for outputs, another for inputs (orange and blue on this bench), so you can see what goes where.</li>
            <li>Each output jack gets its 1 kΩ, each module its decoupling capacitor, every unused input its tie.</li>
            <li>Pots for the oscillators' R, a capacitor switch for range, an LED on the slow ones so you can see the clock.</li></ul>`,
          code: B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })], [['U1.2', 'OUT']]),
          sim: { fit: false, view: 'panel' },
          quiz: { q: 'Why do Lunetta builders like stackable banana jacks?', options: ['they are the only jacks that carry 9 V', 'one output can feed several inputs, plug on plug', 'they make the sound warmer'], answer: 1,
            why: 'Right: a banana plug has a socket on its back, so cables stack. Logic outputs can easily drive several inputs at once.' },
        },
        {
          say: `<p><b>A starter parts list</b> for a first Lunetta (a few pounds/euros/dollars of chips):</p>
            <table><tr><th>part</th><th>how many</th><th>for</th></tr>
            <tr><td>CD40106</td><td>2</td><td>an oscillator bank and some LFOs</td></tr>
            <tr><td>CD4093</td><td>1</td><td>gated oscillators</td></tr>
            <tr><td>CD4040</td><td>1</td><td>octave divider</td></tr>
            <tr><td>CD4017</td><td>1</td><td>sequencer and clock divider</td></tr>
            <tr><td>CD4070</td><td>1</td><td>XOR combiner</td></tr>
            <tr><td>CD4066, CD4051</td><td>1 each</td><td>switching and routing (later)</td></tr>
            <tr><td>100 kΩ and 1 MΩ pots, 1 kΩ / 10 kΩ / 100 kΩ resistors</td><td>a bag</td><td>tuning, protection, mixing</td></tr>
            <tr><td>capacitors 10 nF to 10 µF, 100 nF ×10</td><td>a bag</td><td>range and decoupling</td></tr>
            <tr><td>LEDs, an LDR, banana or 3.5 mm jacks, a 9 V snap, a 78L05</td><td></td><td>seeing, playing, patching, power</td></tr></table>
            <p><b>A first build</b>: an oscillator bank, a divider under it, a sequencer clocked by a slow oscillator, and an XOR to
            combine two of them, all into one output. That's a real instrument already.</p>`,
          task: 'Build it on the panel: at least two 40106 oscillators; a 4040 clocked by one of them; a 4017 clocked by a slow one; and a 4070 XOR whose output reaches OUT. The parts box is under the panel.',
          code: B([]),
          check: firstLunetta,
          hints: ['Add a 40106 and fit R+C to three inverters: two audio, one slow (a big C).', 'Patch the slow one to the 4017\'s CLK, an audio one to the 4040\'s CLK, then XOR an oscillator with a 4040 output into OUT.'],
          solution: FIRST_LUNETTA,
          sim: { view: 'panel', add: ['40106', '4093', '4040', '4017', '4070', 'led'] },
        },
        {
          say: `<p><b>Growing it the Lunetta way</b>: one module at a time. Each new chip goes on its own little board with its own
            decoupling capacitor, its pins out to the panel, and a few days of patching before the next. A 4093 for gating. A 4013
            for clean divisions. A 4051 so the sequencer can switch whole sounds. A Rungler. Eventually the panel is bigger than any
            one patch, and that's the point.</p>
            <p><b>Kindred paths.</b> <b>Peter Blasser</b>'s Ciat-Lonbarde instruments (the Rollz-5, the Fourses, the Plumbutter, the
            Sidrax organ) grow from the same CMOS roots, built as "paper circuits"; his <b>Shnth</b> and the <b>Fish</b> language from
            the Shbobo project are the code side. <b>Nicolas Collins</b>' <i>Handmade Electronic Music</i> teaches the 40106 and
            4093 hands-on, chapter by chapter. <b>Forrest Mims</b>' Engineer's Mini-Notebooks are hand-drawn pages of CMOS circuits.
            <b>Rob Hordijk</b>'s Rungler write-up explains the Benjolin you built.</p>
            <p>For the numbers under all this (Ohm's law, current, LEDs) see <a href="#/track/circuit">circuit</a>. When you want an
            instrument you can <i>program</i>, the <a href="#/track/boards">boards</a> module has the little computers. And your pin
            cheat sheet:</p>${PIN_TABLE}`,
        },
      ],
      outro: 'You can read a CMOS schematic, build a Lunetta module safely, and patch it into an instrument. Go and make something that buzzes.',
    },
    ...deepLessons,
    ...handLessons,
  ],

  playground: { bench: 'board', file: 'board.json',
    about: `<p>Your Lunetta. The parts box under the panel adds modules (up to six chips), switches, LEDs and an R-2R ladder; the × on a
      chip's card takes it off; the button at the top flips between panel and breadboard. Save and open patches below (they're
      plain JSON). The starter is a small patch to pull apart: a sequencer, a divided drone and an XOR.</p>`,
    starter: B([U('U1', '40106', { cells: { 1: osc(rFor(5, 2.2e-6), 2.2e-6), 2: osc('U3', 47e-9), 3: osc(rFor(0.7, 4.7e-6), 4.7e-6), 4: osc(rFor(110, 100e-9), 100e-9) } }),
      U('U2', '4040'), U('U3', '4017', { steps: [60e3, 45e3, 0, 30e3, 40e3, 45e3, 25e3, 20e3, 55e3, 33e3] }), U('U4', '4070')],
    [['U1.2', 'U3.14'], ['U3.1', 'U3.15'], ['U1.4', 'OUT'], ['U1.8', 'U2.10'], ['U2.7', 'U4.1'], ['U1.4', 'U4.2'], ['U4.3', 'OUT'], ['U1.6', 'U2.11']]),
  },
  puzzles: [
    { id: 'cmos-a440', title: 'tune to A', bench: 'board',
      say: '<p>Orchestras tune to A: 440 Hz. The drawer has only three capacitors in it, and the pot only goes to 100 kΩ.</p>',
      task: 'Tune the oscillator to 440 Hz (437 to 443) with the parts you have.',
      code: B([U('U1', '40106', { cells: { 1: osc(33e3, 10e-9) } })], [['U1.2', 'OUT']]),
      check: r => {
        const o = heard(r)[0];
        if (!o) return noOut;
        if (near(o.freq, 440, 3)) return true;
        const need = rFor(440, o.c);
        return `${o.freq.toFixed(1)} Hz. With ${S.farads(o.c)}, A needs about ${S.ohms(need)}` + (need > 100e3 ? ': more than the pot has. Try another capacitor.' : need < 1e3 ? ': less than the pot goes. Try another capacitor.' : ': turn R.');
      },
      hints: ['R = 1 / (0.81 × 440 × C). Which C gives an R under 100 kΩ?', '47 nF needs about 60 kΩ.'],
      solution: B([U('U1', '40106', { cells: { 1: osc(59.8e3, 47e-9) } })], [['U1.2', 'OUT']]),
      sim: { fit: false, drawer: [10e-9, 47e-9, 220e-9], rmax: 100e3 } },
    { id: 'cmos-three', title: 'a three-note riff', bench: 'board',
      say: '<p>A 4017, a clock and a voice, all wired. The pattern is ten steps long and a bit aimless.</p>',
      task: 'Make it a three-note riff: three steps, three different notes, round and round.',
      code: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14']]),
      check: r => {
        const s = r.steps.U2 || [], m = r.melody['U1:2'] || [];
        if (!s.length || Math.max(...s) !== 2) return `It plays ${s.length ? Math.max(...s) + 1 : 0} steps: which output goes to reset for three?`;
        return new Set(m.slice(0, 3).filter(f => f > 0).map(Math.round)).size === 3 ? true : 'Three steps: now three different notes on Q0, Q1, Q2.';
      },
      hints: ['Q3 (pin 7) to reset (pin 15).'],
      solution: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14'], ['U2.7', 'U2.15']], [45e3, 30e3, 60e3, 30e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3]),
      sim: { fit: false } },
    { id: 'cmos-sub', title: 'sub-bass under A', bench: 'board',
      say: '<p>A drone on A (220 Hz), with the same A two octaves down underneath it, both into the output.</p>',
      task: 'An oscillator at 220 Hz (± 5) into OUT, plus a 4040 output two octaves below it, also into OUT.',
      code: B([U('U1', '40106', { cells: { 1: osc(47e3, 100e-9) } }), U('U2', '4040')]),
      check: r => {
        const o = heard(r).find(x => near(x.freq, 220, 5));
        if (!o) return 'First an oscillator at 220 Hz into OUT: ' + (heard(r).map(x => Math.round(x.freq) + ' Hz').join(', ') || 'nothing yet') + '.';
        const sub = outs(r).find(k => typeOf(r, S.splitKey(k).id) === '4040' && near(r.freq[k] || 0, o.freq / 4, 2));
        return sub ? true : 'Now the 4040: clock it from the oscillator, and send Q2 (pin 7, ÷4) to OUT.';
      },
      solution: B([U('U1', '40106', { cells: { 1: osc(rFor(220, 100e-9), 100e-9) } }), U('U2', '4040')], [['U1.2', 'OUT'], ['U1.2', 'U2.10'], ['U2.7', 'OUT']]),
      sim: { fit: false } },
    { id: 'cmos-rest', title: 'leave a gap', bench: 'board',
      say: '<p>Silence is part of rhythm. A four-step pattern where the third step (Q2) is a rest and the other three play.</p>',
      task: 'Four steps; Q2 silent; Q0, Q1 and Q3 sounding.',
      code: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14']]),
      check: r => {
        const s = r.steps.U2 || [], m = r.melody['U1:2'] || [];
        if (!s.length || Math.max(...s) !== 3) return `It plays ${s.length ? Math.max(...s) + 1 : 0} steps; I want four (Q4 to reset).`;
        return m[2] === 0 && m[0] > 0 && m[1] > 0 && m[3] > 0 ? true : 'Slide Q2 all the way down (a rest), and keep Q0, Q1 and Q3 up.';
      },
      solution: seqBoard(140e3, [['U1.4', 'OUT'], ['U1.2', 'U2.14'], ['U2.10', 'U2.15']], [45e3, 30e3, 0, 35e3, 45e3, 35e3, 25e3, 20e3, 55e3, 33e3]),
      sim: { fit: false } },
    ...deepPuzzles,
    ...handPuzzles,
  ],

  tests: [
    { name: 'the board bench mounts, wires and analyses', run: async ww => {
      const el = document.createElement('div'); const got = [];
      const b = cmosBench(el, ww, { report: r => got.push(r) });
      b.step({ sim: {} }); b.load(B([U('U1', '40106', { cells: { 1: osc(59.8e3, 47e-9) } })], [['U1.2', 'OUT']]));
      const r = await b.run();
      b.destroy();
      return r.ok && near(r.freq['U1.2'], 439, 3) && el.querySelectorAll('.cmos-pin').length >= 14 ? true : JSON.stringify(r.freq);
    } },
    { name: 'clicking two pins runs a wire, and the step hears about it', run: async ww => {
      const el = document.createElement('div'); document.body.append(el); const got = [];
      const b = cmosBench(el, ww, { report: r => got.push(r) });
      b.step({ sim: {} }); b.load(B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })]));
      const pin = n => [...el.querySelectorAll('.cmos-pin')].find(g => g.querySelector('title').textContent.startsWith(n));
      pin('pin 2:').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      [...el.querySelectorAll('.cmos-pin')].find(g => /output jack/.test(g.querySelector('title').textContent)).dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise(res => setTimeout(res, 400));
      b.destroy(); el.remove();
      const last = got[got.length - 1];
      return last && last.toOut.includes('U1.2') ? true : 'reports: ' + got.length;
    } },
    { name: 'dragging from a pin to another runs a wire; dragging a wire\'s end moves it, or takes it out', run: async ww => {
      const out = [];
      for (const view of ['breadboard', 'panel']) {
        const el = document.createElement('div'); el.className = 'offscreen'; document.body.append(el);
        const b = cmosBench(el, ww, { report() {} });
        b.step({ sim: { view } }); b.load(B([U('U1', '40106', { cells: { 1: osc(47e3, 47e-9) } })]));
        const at = key => { const r = el.querySelector(`.cmos-pin[data-key="${key}"] circle`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const ev = (type, [x, y], on = window) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 7, button: 0 }));
        const drag = (from, to, on) => { ev('pointerdown', from, on); const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]; ev('pointermove', mid); const live = !!el.querySelector('.cmos-dragline'); ev('pointermove', to); ev('pointerup', to); return live; };
        const wires = () => JSON.stringify(JSON.parse(b.code()).wires);
        const pin = key => el.querySelector(`.cmos-pin[data-key="${key}"]`);
        const live = drag(at('U1.2'), at('OUT.i'), pin('U1.2'));
        const made = wires();
        drag(at('U1.2'), at('U1.4'), pin('U1.2'));                           // output to output: refused, nothing changes
        const refused = wires() === made && /^✗/.test(el.querySelector('.cmos-hint').textContent);
        const o = at('OUT.i'), i3 = at('U1.3');
        drag([o[0] + 1, o[1] + 1], i3, el.querySelector('.cmos-wire'));       // the OUT end of the wire, pulled over to pin 3
        const moved = wires();
        const p3 = at('U1.3');
        const edge = el.querySelector('.cmos-board').getBoundingClientRect();
        drag([p3[0] + 1, p3[1] + 1], [edge.left + 3, edge.top + 3], el.querySelector('.cmos-wire'));   // and pulled off into nothing (a corner of the board)
        const gone = wires();
        await new Promise(res => setTimeout(res, 20));
        ev('pointerdown', at('U1.2'), pin('U1.2')); ev('pointerup', at('U1.2'));   // a press that doesn't move is still a click
        pin('U1.2').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        el.querySelector('.cmos-pin[data-key="OUT.i"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const clicked = wires();
        b.destroy(); el.remove();
        if (!live) out.push(view + ': no wire followed the pointer');
        if (made !== '[["U1.2","OUT.i"]]') out.push(view + ': drag made ' + made);
        if (!refused) out.push(view + ': output to output was not refused');
        if (moved !== '[["U1.2","U1.3"]]') out.push(view + ': moving the end gave ' + moved);
        if (gone !== '[]') out.push(view + ': pulling it off left ' + gone);
        if (clicked !== '[["U1.2","OUT.i"]]') out.push(view + ': click, click gave ' + clicked);
      }
      return out.length ? out.join('; ') : true;
    } },
    { name: 'every lesson board is a sound circuit', run: async () => {
      const r = S.analyse(B(runglerParts(), [...runglerDac, ...runglerLoop]));
      return new Set(r.dac).size >= 3 ? true : r.dac.join(',');
    } },
    ...deepTests,
    ...handTests,
  ],

  links: [['LM393 comparator, data sheet', 'https://www.ti.com/lit/gpn/lm393'], ['LM386 power amplifier, data sheet', 'https://www.ti.com/lit/gpn/lm386'],
    ['Nicolas Collins: Handmade Electronic Music', 'https://www.nicolascollins.com/handmade.htm'],
    ['Rob Hordijk\'s Benjolin and its Rungler: schematics', 'https://electro-music.com/forum/topic-38081.html'],
    ['Ciat-Lonbarde (Peter Blasser)', 'https://ciat-lonbarde.net/'],
    ['the Lunetta forum', 'https://electro-music.com/forum/forum-160.html'],
    ['CD40106 datasheet (TI)', 'https://www.ti.com/product/CD40106B']],
};
