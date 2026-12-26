// circuit: electricity from the ground up, then the SP-1's insides, then opening one safely.
// Most steps are little circuits with sliders (benches.js): they tell the lesson what you set,
// and a step passes when the circuit is right. A few steps write the formula in JavaScript.
import * as E from './elec.js';
import { ohmBench, dividerBench, ladderBench, ledBench, samplerBench, rcBench, cvBench, boardBench, calcBench, tryFn, runJs } from './benches.js';
import { couplingBench, opampBench, switchBench, probeBench, labBench } from './benches-deep.js';
import { deepLessons, deepPuzzles, deepTests } from './lessons-deep.js';
import { handBenches } from './benches-hand.js';
import { handLessons, handPuzzles, handTests } from './lessons-handmade.js';

const near = (a, b, t) => typeof a === 'number' && Math.abs(a - b) <= t;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** a formula step's check: every call in `cases` must match `want` */
const formula = (fn, cases, want, tol = 1e-3) => r => {
  if (!r.ok) return 'It didn\'t run yet: the console says why.';
  if (typeof (r.fn || {})[fn] !== 'function') return `Make a function called ${fn}.`;
  for (const args of cases) {
    const a = Array.isArray(args) ? args : [args];
    const got = tryFn(r, fn, ...a), w = want(...a);
    const ok = typeof w === 'number' ? near(got, w, tol * Math.max(1, Math.abs(w))) : got === w;
    if (!ok) return `${fn}(${a.join(', ')}) gave ${got === undefined ? 'nothing (did you return?)' : got}; it should be ${typeof w === 'number' ? +w.toFixed(4) : w}.`;
  }
  return true;
};

const decodeWant = adc => adc < 105 ? 'none' : adc < 305 ? 'T1' : adc < 560 ? 'T2' : adc < 970 ? 'T3' : adc < 1500 ? 'T4' : adc < 2000 ? 'PLAY' : 'none';

export default {
  id: 'circuit', name: 'circuit', tagline: "electricity, the SP-1's insides, modding", glyph: 'Ω', color: '#e8875f', ink: '#0a0a0a', order: 2, hp: 8,
  lang: 'js',
  css: 'tracks/circuit/style.css',
  about: `<p>Code is only half of an instrument. The other half is a few volts moving through copper:
    a fader is a resistor with a slider, a button can be a number, a speaker is a wire that pushes air.</p>
    <p>Here you play with little circuits (drag a slider, watch the current) and then look inside your
    own SP-1: how one pin reads five buttons, why its battery is read through two resistors, what its
    eight LEDs need, how sound becomes numbers and back. It ends with opening one up safely, and the
    ideas behind circuit bending and Eurorack.</p>
    <p>The second part, <b>the analog edge</b>, is the board around the chip: coupling capacitors, op-amps,
    getting Eurorack voltages in and out of a 3.3 V pin, transistors, the three buses read off the wire, and
    finding a dead rail with a multimeter.</p>
    <p>The third part, <b>electronics by hand</b>, needs a battery and a soldering iron: coils that hear machines,
    contact microphones, circuits played with the fingers, fuzz, feedback, and one whole instrument of your own.</p>`,
  benches: { ohm: ohmBench, divider: dividerBench, ladder: ladderBench, led: ledBench, sampler: samplerBench, rc: rcBench, cv: cvBench, board: boardBench, calc: calcBench,
    coupling: couplingBench, opamp: opampBench, switch: switchBench, probe: probeBench, lab: labBench, ...handBenches },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'ohm', title: 'volts, amps, ohms', minutes: 10, bench: 'ohm',
      blurb: "Ohm's law, with water beside it",
      steps: [
        {
          say: `<p>Electricity is a crowd of electrons pushed round a loop. Three words describe it:</p>
            <ul><li><b>voltage</b> (volts, V): how hard they're pushed. Like the height of water in a tank.</li>
            <li><b>current</b> (amps, A): how many go past each second. Like how much water flows.</li>
            <li><b>resistance</b> (ohms, Ω): how hard the path is. Like a narrow pipe.</li></ul>
            <p>A milliamp (mA) is a thousandth of an amp. Small circuits live in milliamps.</p>`,
          task: `Drag the two sliders on the right and watch the dots (the current) speed up and slow down.`,
          start: 'v=3 r=1000',
        },
        {
          say: `<p>The three are tied together by <b>Ohm's law</b>:</p><pre>current = voltage ÷ resistance\nI = V ÷ R</pre>
            <p>More push, more flow. Narrower pipe, less flow. Turn it round and you get the other two:
            <code>V = I × R</code> and <code>R = V ÷ I</code>.</p>`,
          task: `With a 5 V battery, choose the resistor that lets exactly <b>10 mA</b> flow.`,
          start: 'v=3 r=1000',
          check: d => near(d.v, 5, 0.05) && near(d.ma, 10, 0.3) ? true : 'Set the voltage to 5 V, then find R = 5 ÷ 0.010.',
          hints: ['10 mA is 0.010 A. R = V ÷ I = 5 ÷ 0.010.', 'That\'s 500 Ω: the resistor slider has it.'],
          solution: 'v=5 r=500',
        },
        {
          say: `<p>Now the same law in JavaScript. A <b>function</b> is a little machine: values go in
            (in the brackets), one comes out (after <code>return</code>).</p>
            <pre>function current(volts, ohms) {\n  return volts / ohms\n}</pre>
            <p><code>/</code> divides. <code>volts</code> and <code>ohms</code> are names for whatever you
            hand it when you call it: <code>current(9, 1000)</code>.</p>`,
          task: `Finish <code>current</code> so it gives back amps, and run it. The table checks it.`,
          bench: 'calc',
          code: `// Ohm's law: amps = volts / ohms\nfunction current(volts, ohms) {\n  return 0\n}\n\nprint(current(9, 1000))\n`,
          table: { fn: 'current', inputs: [[9, 1000], [3.3, 330], [5, 500]], want: (v, r) => v / r },
          check: formula('current', [[9, 1000], [3.3, 330], [5, 500]], (v, r) => v / r),
          hints: ['Replace the 0 with volts / ohms.'],
          solution: `// Ohm's law: amps = volts / ohms\nfunction current(volts, ohms) {\n  return volts / ohms\n}\n\nprint(current(9, 1000))\n`,
        },
        {
          quiz: { q: 'Same battery, but you swap the resistor for one with <b>twice</b> the ohms. The current…',
            options: ['doubles', 'halves', 'stays the same'], answer: 1,
            why: 'Yes: I = V ÷ R, so twice the R gives half the I. A narrower pipe, less water.',
            wrong: { 0: 'That would need twice the voltage, or half the resistance.', 2: 'The resistance is in the sum: try it on the sliders.' } },
        },
        {
          say: `<p>Current through a resistor makes <b>heat</b>. Power, in watts, is <code>P = V × I</code>.
            The little resistors in most kits are rated ¼ watt (0.25 W): more than that and they cook.</p>`,
          quiz: { q: '12 V across a 100 Ω, ¼-watt resistor. What happens?',
            options: ['nothing much: it\'s 0.12 W', 'it gets very hot: 1.44 W is almost six times its rating', 'it lights up'], answer: 1,
            why: 'I = 12 ÷ 100 = 0.12 A, and P = 12 × 0.12 = 1.44 W. It will smell, then smoke. Pick a bigger resistor or a bigger rating.',
            wrong: { 0: '0.12 is the current in amps. Power is volts times amps: 12 × 0.12.', 2: 'Resistors only glow when they are about to fail.' } },
        },
      ],
      outro: `V = I × R. You'll use it on every page after this one, and on every circuit you ever open.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'divider', title: 'two resistors make a divider', minutes: 12, bench: 'divider',
      blurb: 'series resistors, and how the SP-1 reads its own battery',
      steps: [
        {
          say: `<p>Put two resistors in a row (<b>in series</b>) and the same current flows through both. Their
            ohms add up: 10 k and 22 k make 32 k.</p><p>The voltage splits between them, in proportion to their
            size. The point in the middle sits at</p><pre>middle = in × R2 ÷ (R1 + R2)</pre>
            <p>This is a <b>voltage divider</b>, maybe the most useful circuit there is. Every fader on the SP-1 is
            one: a resistor whose middle point slides along with your finger.</p>`,
          task: `Play with R1 and R2 and watch the middle voltage, and the ADC number it would make.`,
          start: 'vin=3.3 r1=10000 r2=22000',
        },
        {
          say: `<p>When R1 and R2 are the same size, the middle is exactly half way.</p>`,
          task: `Make the middle exactly <b>half</b> the input.`,
          start: 'vin=3.3 r1=10000 r2=22000',
          check: d => near(d.ratio, 0.5, 0.005) ? true : 'Make R1 and R2 the same.',
          solution: 'r1=10000 r2=10000',
        },
        {
          task: `From 3.3 V, make <b>1.1 V</b> (a third).`,
          check: d => near(d.vin, 3.3, 0.05) && near(d.vout, 1.1, 0.02) ? true : 'Keep 3.3 V in; you want R2 ÷ (R1 + R2) to be one third.',
          hints: ['If R2 is 10 k, R1 must be twice as big.'],
          solution: 'vin=3.3 r1=20000 r2=10000',
        },
        {
          say: `<p>Your SP-1 runs on a <b>LiPo</b> battery: about 4.2 V full, 3.0 V empty. Its chip, the
            nRF52840, measures voltages with an <b>ADC</b> (analog-to-digital converter) that turns 0 to 3.6 V
            into a whole number from 0 to 4095 (12 bits). A full battery (4.2 V) would go off the top.</p>
            <p>So the battery reaches pin P0.28 through a divider. Sleepcousonique's firmware assumes it halves:</p>
            <pre>/* A /2 divider is the likely design: it puts a 4.20 V
 * cell at 2.10 V, well inside the 3.6 V window. */</pre>
            <p>Big resistors (like 100 k) are used so the divider itself sips almost nothing from the battery.</p>`,
          task: `Set the input to a full battery (4.2 V) and use two equal resistors. Note the ADC number.`,
          start: 'vin=3.3 r1=10000 r2=22000',
          check: d => near(d.vin, 4.2, 0.05) && near(d.ratio, 0.5, 0.005) ? true : 'In: 4.2 V. R1 and R2: the same.',
          solution: 'vin=4.2 r1=100000 r2=100000',
        },
        {
          quiz: { q: 'A full battery, halved, at the ADC. What number does the firmware read?',
            options: ['4095', 'about 2389', 'about 1194'], answer: 1,
            why: '2.1 V out of 3.6 V is 58% of the way up, and 58% of 4095 is about 2389.',
            wrong: { 0: '4095 is 3.6 V or more: that\'s what it would read with no divider at all.', 2: 'That would be a quarter of the battery.' } },
        },
        {
          say: `<p>The firmware has to go the other way: from the number back to the battery. In sp1_batt.c:</p>
            <pre>pin_mv = raw * 3600 / 4095;      /* the number -> millivolts at the pin */\nmv_now = pin_mv * 2005 / 1000;  /* undo the divider (2.005) */</pre>
            <p><code>*</code> multiplies. You'll write the same thing in volts, with a plain 2.</p>`,
          task: `Write <code>batteryVolts(count)</code>: count × 3.6 ÷ 4095, then times 2.`,
          bench: 'calc',
          code: `// the ADC number -> the battery's volts\nfunction batteryVolts(count) {\n  let atPin = count * 3.6 / 4095\n  return atPin\n}\n\nprint(batteryVolts(2389))\n`,
          table: { fn: 'batteryVolts', inputs: [2389, 2048, 1706], want: c => E.batteryVolts(c) },
          check: formula('batteryVolts', [2389, 2048, 1706], c => E.batteryVolts(c), 1e-3),
          hints: ['The pin sees half the battery, so the battery is twice the pin: return atPin * 2.'],
          solution: `// the ADC number -> the battery's volts\nfunction batteryVolts(count) {\n  let atPin = count * 3.6 / 4095\n  return atPin * 2\n}\n\nprint(batteryVolts(2389))\n`,
        },
      ],
      outro: `A divider turns any voltage into one your chip can read. Faders, light sensors, battery gauges: all dividers.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'ladder', title: 'five buttons on one pin', minutes: 14, bench: 'ladder',
      blurb: "the SP-1's resistor ladder, and decoding it",
      steps: [
        {
          say: `<p>Pins are precious. The SP-1 reads T1, T2, T3, T4 and PLAY with <b>one</b> analog pin (P0.02).
            The trick is a <b>resistor ladder</b>: each button connects its own resistor, so each press makes its
            own voltage, and the ADC tells them apart by number.</p>
            <p>The numbers on the right were measured on real SP-1s (they're in sp1_controls.c).</p>`,
          task: `Click T1 to hold it, click again to let go. Then try T4. Watch the ADC number.`,
          start: 'press=',
        },
        {
          task: `Hold <b>T3</b> on its own.`,
          start: 'press=',
          check: d => same(d.pressed, ['T3']) ? true : 'Only T3 down: click any others to let them go.',
          solution: 'press=T3',
        },
        {
          say: `<p>Look at the resistors: if the one to ground is 10 k, the measurements work out to about
            <b>160 k, 80 k, 40 k, 20 k and 10 k</b>. Each half the one before, like the place values of a binary
            number (1, 2, 4, 8, 16). That's why every combination of buttons makes its own reading.
            (Nobody has the real part numbers: this is what the measurements say.)</p>`,
          task: `Hold all four <b>T</b> buttons at once (not PLAY), and see how close that chord comes to PLAY's 1813.`,
          check: d => same(d.pressed, ['T1', 'T2', 'T3', 'T4']) ? true : 'T1, T2, T3 and T4 down; PLAY up.',
          solution: 'press=T1,T2,T3,T4',
        },
        {
          say: `<p>Real hardware isn't the table. On <b>your</b> SP-1, PLAY reads about <b>1850</b>, not 1813. The
            firmware's nearest match for 1850 was T1+PLAY (1866): a chord, which it ignores. So PLAY did nothing.</p>
            <p>The fix, in Sleepcousonique, was one more line in the table:</p>
            <pre>{ 1813, M_PLAY },   /* measured */\n{ 1850, M_PLAY },   /* measured, second unit */\n{ 1866, M_T1|M_PLAY },</pre>`,
          task: `Tick <b>my SP-1</b> and press PLAY alone.`,
          check: d => d.yours && same(d.pressed, ['PLAY']) ? true : 'Tick the box, and hold PLAY only.',
          solution: 'press=PLAY yours=1',
        },
        {
          say: `<p>Now write the decoder. <code>if</code> runs its block only when the test in brackets is true;
            <code>&lt;</code> means "less than". Checking the ranges from the bottom up, the first one that fits wins:</p>
            <pre>if (adc &lt; 105) return 'none'\nif (adc &lt; 305) return 'T1'</pre>
            <p>Each border sits half way between two buttons (T1 is 210, T2 is 399: half way is 305).</p>`,
          task: `Finish <code>decode</code> for T2, T3, T4 and PLAY (PLAY up to 2000; above that, 'none').`,
          bench: 'calc',
          code: `// one ADC number -> which button\nfunction decode(adc) {\n  if (adc < 105) return 'none'\n  if (adc < 305) return 'T1'\n  return 'none'\n}\n\nprint(decode(210))\n`,
          table: { fn: 'decode', inputs: [0, 210, 399, 728, 1215, 1813, 1850], want: decodeWant },
          check: formula('decode', [0, 210, 225, 399, 728, 1215, 1813, 1850, 1795], decodeWant),
          hints: ['Half way between 399 and 728 is about 560; between 728 and 1215, about 970; between 1215 and 1813, 1500.',
            'Add: if (adc < 560) return \'T2\', then T3 below 970, T4 below 1500, PLAY below 2000.'],
          solution: `// one ADC number -> which button\nfunction decode(adc) {\n  if (adc < 105) return 'none'\n  if (adc < 305) return 'T1'\n  if (adc < 560) return 'T2'\n  if (adc < 970) return 'T3'\n  if (adc < 1500) return 'T4'\n  if (adc < 2000) return 'PLAY'\n  return 'none'\n}\n\nprint(decode(210))\n`,
        },
        {
          quiz: { q: 'The real firmware picks the nearest centre, but only within 40 counts; anything further reads as "no press". Why the 40?',
            options: ['to save battery', 'so an in-between reading (a contact half closed, a chord) is ignored instead of mistaken for a button', 'the ADC can only count to 40'], answer: 1,
            why: 'Right. A reading in a dead zone matches nothing. It also waits for two scans in a row to agree (debouncing) before it believes a press.' },
        },
      ],
      outro: `One pin, five buttons, a table of numbers. You now know exactly what happens when you press PLAY.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'leds', title: 'LEDs and their resistors', minutes: 10, bench: 'led',
      blurb: 'eight lights on GPIO pins, and the resistor that saves each one',
      steps: [
        {
          say: `<p>An <b>LED</b> (light-emitting diode) lets current through one way only, and "uses up" a fairly
            fixed voltage: about 1.8 V for red, 2.1 V for green, 3.0 V for blue. Whatever is left over
            lands on a resistor in series, and that resistor sets the current.</p>
            <p>Without it, the current is limited by almost nothing (Ohm's law with a tiny R): the LED, or the pin
            driving it, is damaged.</p><p>A <b>GPIO</b> pin (general-purpose input/output) on the SP-1's chip gives
            3.3 V when it's on, and only a few milliamps safely: about 2 mA normally, up to about 10 mA in its
            "high drive" mode.</p>`,
          task: `Try the colours and the resistor slider. Find out what it takes to make it pop.`,
          start: 'color=red r=1000',
        },
        {
          say: `<pre>R = (supply − LED volts) ÷ current</pre>`,
          task: `A red LED at about <b>5 mA</b> (between 4 and 6).`,
          start: 'color=red r=1000',
          check: d => d.color === 'red' && d.ma >= 4 && d.ma <= 6 ? true : d.color !== 'red' ? 'Pick the red LED first.' : `It's ${d.ma.toFixed(1)} mA: (3.3 − 1.8) ÷ 0.005 = ? Ω`,
          hints: ['(3.3 − 1.8) ÷ 0.005 = 300 Ω.'],
          solution: 'color=red r=300',
        },
        {
          say: `<p>Blue is harder: its 3.0 V leaves only 0.3 V for the resistor, so it needs a small one.</p>`,
          task: `A blue LED between <b>2 and 4 mA</b>.`,
          check: d => d.color === 'blue' && d.ma >= 2 && d.ma <= 4 ? true : d.color !== 'blue' ? 'Pick blue.' : `${d.ma.toFixed(1)} mA: try (3.3 − 3.0) ÷ 0.003.`,
          solution: 'color=blue r=100',
        },
        {
          task: `Write <code>ledResistor(supply, ledVolts, mA)</code>. Careful: mA ÷ 1000 is amps.`,
          bench: 'calc',
          code: `// the resistor an LED needs\nfunction ledResistor(supply, ledVolts, mA) {\n  let amps = mA / 1000\n  return 0\n}\n\nprint(ledResistor(3.3, 1.8, 5))\n`,
          table: { fn: 'ledResistor', inputs: [[3.3, 1.8, 5], [5, 2.1, 10], [3.3, 3.0, 3]], want: (s, v, m) => E.ledResistor(s, v, m / 1000) },
          check: formula('ledResistor', [[3.3, 1.8, 5], [5, 2.1, 10], [3.3, 3.0, 3]], (s, v, m) => E.ledResistor(s, v, m / 1000)),
          hints: ['return (supply - ledVolts) / amps'],
          solution: `// the resistor an LED needs\nfunction ledResistor(supply, ledVolts, mA) {\n  let amps = mA / 1000\n  return (supply - ledVolts) / amps\n}\n\nprint(ledResistor(3.3, 1.8, 5))\n`,
        },
        {
          say: `<p>The SP-1 has eight LEDs, each on its own pin: the track row on P0.29, P0.26, P1.15, P1.14 and the
            play row on P1.13, P0.00, P1.12, P0.01. To dim them, the firmware uses <b>PWM</b> (pulse-width
            modulation): it switches a pin fully on and off thousands of times a second. Your eye averages it.</p>`,
          quiz: { q: 'A pin does PWM at 25%. What do you see?',
            options: ['a quarter as bright (roughly): on a quarter of the time', 'flickering four times a second', 'nothing: 25% is below the LED\'s voltage'], answer: 0,
            why: 'Yes. The voltage is always the full 3.3 V or 0; only the share of time changes. That\'s also how class-D amplifiers make sound.' },
        },
      ],
      outro: `Every light on every synth you own has a resistor next to it, chosen with that one line of maths.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'sampling', title: 'sampling: bits and rates', minutes: 12, bench: 'sampler',
      blurb: 'ADC and DAC, bit depth, sample rate, and aliasing you can hear',
      steps: [
        {
          say: `<p>An <b>ADC</b> looks at a voltage again and again and writes down a number each time: a
            <b>sample</b>. A <b>DAC</b> (digital-to-analog converter) does the reverse: numbers in, voltage out.
            The SP-1's CS42L42 is its DAC for headphones.</p>
            <p>Two settings decide how good that is: the <b>sample rate</b> (how many looks a second; the SP-1 uses
            48000) and the <b>bit depth</b> (how many different numbers each look can be).</p>`,
          task: `Press "hear it sampled", then move the sliders and listen again.`,
          start: 'freq=1000 rate=48000 bits=16',
        },
        {
          say: `<p>With <i>n</i> bits you get 2 × 2 × … (<i>n</i> times) levels: 1 bit is just up or down, 8 bits
            is 256 levels, 16 bits is 65536. Too few levels and the wave becomes stairs: <b>bit-crushing</b>.</p>`,
          task: `Set <b>4 bits</b> and listen. Count the steps in the white line.`,
          start: 'freq=1000 rate=48000 bits=16',
          check: d => d.bits === 4 ? true : 'Bits: 4.',
          solution: 'bits=4',
        },
        {
          quiz: { q: 'How many levels does 4 bits give?', options: ['4', '8', '16'], answer: 2,
            why: '2 × 2 × 2 × 2 = 16. Each extra bit doubles it.' },
        },
        {
          say: `<p>The sample rate has a limit too. A tone can only be captured if there are at least two samples
            per wave: the highest tone a rate can hold is half of it, the <b>Nyquist</b> frequency (24 kHz at
            48 kHz). Anything above doesn't disappear: it <b>folds back</b> down as a different, wrong tone.
            That's <b>aliasing</b>.</p>`,
          task: `At a sample rate of <b>8000 Hz</b>, play a <b>7000 Hz</b> tone. What do you hear instead?`,
          start: 'freq=1000 rate=48000 bits=16',
          check: d => d.rate === 8000 && d.freq === 7000 ? true : 'Sample rate 8 kHz, tone 7 kHz.',
          solution: 'freq=7000 rate=8000 bits=16',
        },
        {
          say: `<p>1000 Hz: it folded down from 7000, mirrored around the Nyquist (4000). The dots trace a slow wave
            that isn't really there.</p>`,
          task: `Now at the SP-1's 48 kHz: find a tone above 24 kHz that would be heard as exactly <b>18 kHz</b>.`,
          check: d => d.rate === 48000 && d.freq > 24000 && Math.round(d.alias) === 18000 ? true : `At 48 kHz that's heard as ${Math.round(d.alias)} Hz.`,
          hints: ['It folds around 24 kHz: 6 kHz above 24 lands 6 kHz below it.'],
          solution: 'freq=30000 rate=48000',
        },
        {
          quiz: { q: 'So how does a good ADC stop ultrasonic junk from folding down into what you hear?',
            options: ['it samples slower', 'a low-pass filter in front of it removes everything above Nyquist first', 'it uses more bits'], answer: 1,
            why: 'Yes: an anti-aliasing filter. The simplest low-pass is a resistor and a capacitor: next lesson.' },
        },
      ],
      outro: `48000 looks a second, 16 bits each: now you know what those two numbers on every audio interface mean.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'rc', title: 'the RC low-pass filter', minutes: 12, bench: 'rc',
      blurb: 'a resistor and a capacitor make the first filter',
      steps: [
        {
          say: `<p>A <b>capacitor</b> stores a little charge, like a small bucket. Put a resistor in front of it and
            the bucket fills slowly: fast wiggles (high notes) don't have time to fill and empty it, so they barely
            get through. Slow ones do. That's a <b>low-pass filter</b>.</p>
            <p>Where it starts to bite is the <b>cutoff</b>:</p><pre>cutoff = 1 ÷ (2 × π × R × C)</pre>
            <p>Capacitors are measured in farads (F); small ones in nanofarads (nF, billionths) and microfarads
            (µF, millionths).</p>`,
          task: `Press "noise through it" and move R and C. Lower cutoff: darker sound.`,
          start: 'r=10000 c=0.0000001',
        },
        {
          task: `Make the cutoff about <b>1 kHz</b> (within 5%).`,
          start: 'r=10000 c=0.0000001',
          check: d => near(d.fc, 1000, 50) ? true : `It's ${Math.round(d.fc)} Hz now.`,
          hints: ['With C at 100 nF, R needs to be 1 ÷ (2π × 1000 × 0.0000001) ≈ 1.6 k.'],
          solution: 'r=1600 c=0.0000001',
        },
        {
          say: `<p>In JavaScript, <code>Math.PI</code> is π, and <code>1e-7</code> is a short way to write 0.0000001
            (one, moved seven places right of the point: 100 nF).</p>`,
          task: `Write <code>cutoff(r, c)</code>.`,
          bench: 'calc',
          code: `// an RC low-pass: where it starts to cut\nfunction cutoff(r, c) {\n  return 0\n}\n\nprint(cutoff(1600, 1e-7))\n`,
          table: { fn: 'cutoff', inputs: [[1600, 1e-7], [10000, 1e-8], [4700, 4.7e-8]], want: E.rcCutoff },
          check: formula('cutoff', [[1600, 1e-7], [10000, 1e-8], [4700, 4.7e-8]], E.rcCutoff),
          hints: ['return 1 / (2 * Math.PI * r * c)'],
          solution: `// an RC low-pass: where it starts to cut\nfunction cutoff(r, c) {\n  return 1 / (2 * Math.PI * r * c)\n}\n\nprint(cutoff(1600, 1e-7))\n`,
        },
        {
          task: `A bass-only filter: put the cutoff between <b>100 and 200 Hz</b>.`,
          start: 'r=1000 c=0.00000001',
          check: d => d.fc >= 100 && d.fc <= 200 ? true : `It's ${Math.round(d.fc)} Hz.`,
          solution: 'r=10000 c=0.0000001',
        },
        {
          say: `<p>In code, the same filter is one line, run once per sample:</p><pre>y += a * (x - y)</pre>
            <p><code>x</code> is the sound coming in, <code>y</code> the filtered sound (remembered between samples),
            and <code>a</code> a number between 0 and 1 set from the cutoff. You'll write it in C in the plug module.</p>`,
          quiz: { q: 'What happens when <code>a</code> is very small, like 0.01?',
            options: ['y barely moves toward x each sample: smoother, darker (a low cutoff)', 'y jumps straight to x: no filtering', 'it gets louder'], answer: 0,
            why: 'Yes. a = 1 means y = x (cutoff at the top); small a means a slow bucket.' },
        },
      ],
      outro: `Two parts, one formula, and you have the ancestor of every filter on every synth.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'cv', title: 'control voltage and Eurorack', minutes: 12, bench: 'cv',
      blurb: '1 V per octave, gates and triggers, and respect for the power rails',
      steps: [
        {
          say: `<p>In a modular synth, everything is a voltage on a patch cable:</p>
            <ul><li><b>audio</b>: about ±5 V (10 V from top to bottom), wiggling fast.</li>
            <li><b>CV</b> (control voltage): slower, often 0 to 10 V or ±5 V: turns knobs for you.</li>
            <li><b>1 V/octave</b>: pitch CV where each extra volt doubles the frequency.</li>
            <li><b>gates</b> and <b>triggers</b>: on/off signals, usually 0 or +5 V or more.</li></ul>
            <p>Your Teletype and Orca Seaflake send exactly these.</p>`,
          task: `Move the pitch CV, and hold the gate button to hear the oscillator.`,
          start: 'volts=0',
        },
        {
          task: `Play one octave above C4.`,
          start: 'volts=0',
          check: d => near(d.volts, 1, 0.001) ? true : `That's ${d.hz.toFixed(1)} Hz. An octave up is twice 261.63.`,
          solution: 'volts=1',
        },
        {
          say: `<p>Each semitone is 1/12 of a volt (about 0.083 V). A note 9 semitones above C is A.</p>`,
          task: `Tune it to <b>440 Hz</b> (A4).`,
          check: d => near(d.hz, 440, 0.5) ? true : `${d.hz.toFixed(1)} Hz: count 9 semitones up from 0 V.`,
          solution: 'volts=0.75',
        },
        {
          say: `<p>Going from a frequency back to volts asks "how many doublings?". That's a logarithm:
            <code>Math.log2(8)</code> is 3, because 2 × 2 × 2 = 8.</p>`,
          task: `Write <code>voltsFor(hz)</code>: how many octaves above 261.63 Hz.`,
          bench: 'calc',
          code: `// 1 V/octave, with 0 V = C4 (261.63 Hz)\nfunction voltsFor(hz) {\n  return 0\n}\n\nprint(voltsFor(440))\n`,
          table: { fn: 'voltsFor', inputs: [523.26, 440, 130.815, 261.63], want: hz => E.hzVolts(hz) },
          check: formula('voltsFor', [523.26, 440, 130.815, 261.63], hz => E.hzVolts(hz), 1e-3),
          hints: ['return Math.log2(hz / 261.63)'],
          solution: `// 1 V/octave, with 0 V = C4 (261.63 Hz)\nfunction voltsFor(hz) {\n  return Math.log2(hz / 261.63)\n}\n\nprint(voltsFor(440))\n`,
        },
        {
          quiz: { q: 'A <b>trigger</b> and a <b>gate</b>: which tells an envelope how long you held the key?',
            options: ['the trigger', 'the gate', 'neither: that\'s the pitch CV'], answer: 1,
            why: 'The gate stays high while the key is down. A trigger is a blip that only says "now".' },
        },
        {
          say: `<p>Eurorack modules are powered from a bus board with <b>+12 V and −12 V</b> rails, through a ribbon
            cable with a red stripe: the stripe is <b>−12 V</b>, and it must line up with the "−12V" mark on the
            module. Backwards, and modules die.</p>
            <p>And never let a probe or screwdriver touch a rail and ground at once. Ohm again: a slip of metal is
            maybe 0.1 Ω, so I = 12 ÷ 0.1 = 120 A, far more than the supply can give. It sparks, traces burn,
            and the whole case can go down.</p>`,
          quiz: { q: 'Before you plug a new module\'s ribbon in, you…',
            options: ['check the red stripe matches −12V on the module and on the bus, with the case switched off', 'plug it in live to see if it lights up', 'turn it round until it works'], answer: 0,
            why: 'Yes: power off, stripe to −12V, both ends. Then power on and watch for smoke or heat for a few seconds.' },
        },
      ],
      outro: `Volts as music: a patch cable is just a wire carrying a number you can hear.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'mod', title: 'opening the SP-1, safely', minutes: 14, bench: 'board',
      blurb: 'the teardown, the battery, the ribbon, the bootloader; soldering, bending, multimeters',
      steps: [
        {
          say: `<p>Here is your SP-1 as a map: the nRF52840 in the middle and everything it talks to. Faders and the
            two button ladders on the left, the LEDs on top, the sound chips on the right, power and storage below.</p>
            <p>Before opening a real one: unplug USB, switch it off, work on a clean desk with good light, and keep
            the screws in a little dish in the order they came out.</p>`,
          task: `Click around: every pin and every part has a note.`,
        },
        {
          task: `Find the <b>battery</b> and read its rules.`,
          check: d => (d.seen || []).includes('battery') ? true : 'It\'s at the bottom left.',
          solution: 'pick=battery',
        },
        {
          task: `Find the <b>FPC ribbon</b>: the most fragile thing inside.`,
          check: d => (d.seen || []).includes('fpc') ? true : 'The thick tan line at the bottom.',
          solution: 'pick=fpc',
        },
        {
          task: `Click the <b>flash</b> bar inside the chip.`,
          check: d => (d.seen || []).includes('flash') ? true : 'The thin bar near the bottom of the nRF52840.',
          solution: 'pick=flash',
        },
        {
          quiz: { q: 'You\'re flashing new firmware. Where may it be written?',
            options: ['anywhere: it\'s my SP-1', 'from 0x20000 up: 0x0 to 0x20000 is the bootloader', 'only at 0x0, where the chip starts'], answer: 1,
            why: 'Yes. The bootloader is what lets you flash at all (hold T1+T4 while plugging in; solderless.engineering does the rest over Web Serial). Overwrite it and USB can\'t save you.',
            wrong: { 0: 'Everything except the bootloader. Lose it and the unit needs a hardware programmer to come back.', 2: '0x0 is exactly where the bootloader lives.' } },
        },
        {
          bench: null,
          say: `<h3>soldering, in five lines</h3>
            <ul><li>Heat the <b>joint</b> (the pad and the leg together) with the iron, then feed solder to the joint, not to the iron.</li>
            <li>A good joint is shiny and shaped like a little volcano. A grey blob means too cold: heat it again.</li>
            <li>Two or three seconds per joint. Pads lift off the board if you cook them.</li>
            <li>Work in fresh air, wash your hands after, and wear glasses: flux spits.</li>
            <li>Practise on a cheap kit before the SP-1. Ribbon connectors and tiny parts are for later.</li></ul>
            <h3>circuit bending</h3>
            <p>Bending means poking at a toy's circuit (battery-powered, never mains) while it plays, and wiring a switch
            or a potentiometer wherever something nice happens. Classic spots: the resistor that sets a clock
            (replace it with a pot: pitch and speed bend together), two pins that make glitches when bridged with a
            body contact, a capacitor in a filter swapped for a bigger one. Peter Blasser's instruments grew
            out of this spirit.</p>`,
        },
        {
          bench: null,
          say: `<h3>what a multimeter tells you</h3>
            <ul><li><b>V</b> (volts): probe two points while the circuit is on. Is the battery 3.7 V? Is the pin 3.3 V?</li>
            <li><b>Ω</b> (ohms): with the circuit <b>off</b>. What's this resistor? What does a fader read end to end?</li>
            <li><b>continuity</b> (the beep): off again. Are these two points connected? Find which pin a button goes to.</li>
            <li><b>A</b> (amps): the meter goes <i>in series</i>, in the path. On the wrong setting across a battery, it's a short circuit (and a blown fuse).</li></ul>`,
          quiz: { q: 'You want to know which pin the •• button connects to. Which setting, and is the SP-1 on or off?',
            options: ['continuity, with it off', 'amps, with it on', 'volts, with it off'], answer: 0,
            why: 'Yes: off, beep mode, one probe on the button\'s leg, the other walking the pins. The map says P0.27; now you could check.' },
        },
      ],
      outro: `You know what's inside, what bites, and what never to write. That's the licence to open things.`,
    },

    // ------------------------------------------------------------------ 9 to 14: the analog edge (lessons-deep.js)
    ...deepLessons,
    // ------------------------------------------------------------------ 15 to 23: electronics by hand (lessons-handmade.js)
    ...handLessons,
  ],

  playground: {
    bench: 'calc', lang: 'js', file: 'formulas.js',
    about: '<p>A notebook of formulas. Write functions, <code>print</code> what they give, save them for later.</p>',
    starter: `// a pocket calculator for circuits\nfunction current(volts, ohms) {\n  return volts / ohms\n}\n\nfunction divider(vin, r1, r2) {\n  return vin * r2 / (r1 + r2)\n}\n\nfunction cutoff(r, c) {\n  return 1 / (2 * Math.PI * r * c)\n}\n\nprint('mA through 220 ohms:', current(5, 220) * 1000)\nprint('a fader a quarter up:', divider(3.3, 7500, 2500))\nprint('22k and 10nF cut at', cutoff(22000, 10e-9))\n`,
  },

  puzzles: [
    { id: 'circuit-5to3', title: 'five volts to three', bench: 'divider',
      say: '<p>A 5 V sensor, a 3.3 V chip. Make a divider that brings 5 V down to about 3.3 V.</p>',
      task: 'In: 5 V. Middle: within 0.05 V of 3.3 V.', start: 'vin=3.3 r1=10000 r2=10000',
      check: d => near(d.vin, 5, 0.05) && near(d.vout, 3.3, 0.05) ? true : `In ${d.vin.toFixed(1)} V, middle ${d.vout.toFixed(2)} V.`,
      hints: ['3.3 is two thirds of 5: R2 twice as big as R1.'], solution: 'vin=5 r1=10000 r2=20000' },
    { id: 'circuit-chord', title: 'a chord near 1310', bench: 'ladder',
      say: '<p>Two buttons held together on the SP-1\'s ladder read about 1310. Which two?</p>',
      task: 'Hold exactly two buttons whose reading lands between 1290 and 1330.', start: 'press=',
      check: d => d.pressed.length === 2 && d.adc >= 1290 && d.adc <= 1330 ? true : `${d.pressed.join('+') || 'nothing'}: ${d.adc}.`,
      hints: ['T4 alone is 1215: add a small one.'], solution: 'press=T1,T4' },
    { id: 'circuit-green', title: 'a green light', bench: 'led',
      say: '<p>A green LED on a 3.3 V pin, at about 6 mA.</p>', task: 'Green, between 5 and 7 mA.', start: 'color=red r=1000',
      check: d => d.color === 'green' && d.ma >= 5 && d.ma <= 7 ? true : `${d.color}, ${d.ma.toFixed(1)} mA.`,
      hints: ['(3.3 − 2.1) ÷ 0.006'], solution: 'color=green r=200' },
    { id: 'circuit-fold', title: 'the folding tone', bench: 'sampler',
      say: '<p>At CD quality (44.1 kHz), one of the tones on the slider folds down to exactly 4.1 kHz.</p>', task: 'Find it.', start: 'freq=1000 rate=48000 bits=16',
      check: d => d.rate === 44100 && Math.round(d.alias) === 4100 ? true : `That's heard as ${Math.round(d.alias)} Hz at ${d.rate} Hz.`,
      hints: ['44100 − 4100'], solution: 'freq=40000 rate=44100' },
    { id: 'circuit-phone', title: 'telephone', bench: 'rc',
      say: '<p>Old telephones cut everything above about 3.4 kHz.</p>', task: 'Cutoff between 3 and 4 kHz.', start: 'r=10000 c=0.0000001',
      check: d => d.fc >= 3000 && d.fc <= 4000 ? true : `${Math.round(d.fc)} Hz.`,
      hints: ['4.7 k and 10 nF.'], solution: 'r=4700 c=0.00000001' },
    ...deepPuzzles,
    ...handPuzzles,
  ],

  tests: [
    { name: 'the ladder reads like the real SP-1', run: async ww => {
      const b = ladderBench(document.createElement('div'), ww, {});
      const a = await b.run('press=T3'), c = await b.run('press=T1,T2'), p = await b.run('press=PLAY yours=1');
      return a.adc === 728 && Math.abs(c.adc - 570) < 10 && p.adc === 1850 ? true : JSON.stringify([a.adc, c.adc, p.adc]);
    } },
    { name: 'the divider sees 2389 for a full battery', run: async ww => {
      const b = dividerBench(document.createElement('div'), ww, {});
      const r = await b.run('vin=4.2 r1=100000 r2=100000');
      return r.count === 2389 ? true : 'got ' + r.count;
    } },
    { name: 'the calculator hands back functions', run: async () => {
      const r = runJs('function twice(x) { return x * 2 }\nprint(twice(4))');
      return r.ok && r.fn.twice(5) === 10 && r.output === '8' ? true : JSON.stringify(r);
    } },
    { name: 'a JS error points at its line', run: async () => {
      const r = runJs('print(1)\nprint(nope)');
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ' ' + r.error;
    } },
    { name: 'the board map explains a pin', run: async ww => {
      const b = boardBench(document.createElement('div'), ww, {});
      const r = await b.run('pick=P0.02');
      return r.picked === 'P0.02' ? true : JSON.stringify(r);
    } },
    ...deepTests,
    ...handTests,
  ],

  links: [
    ['Adafruit Learn (the SP-1 guide is there)', 'https://learn.adafruit.com/'],
    ['Forrest Mims: Getting Started in Electronics', 'https://archive.org/search?query=getting+started+in+electronics+mims'],
    ['Nicolas Collins: Handmade Electronic Music', 'https://www.nicolascollins.com/handmade.htm'],
    ['Doepfer: the Eurorack bus', 'https://doepfer.de/a100_man/a100t_e.htm'],
    ['Horowitz and Hill: The Art of Electronics', 'https://artofelectronics.net/'],
    ['Texas Instruments: Understanding the I2C bus', 'https://www.ti.com/lit/an/slva704/slva704.pdf'],
    ['Texas Instruments: LM386 data sheet', 'https://www.ti.com/lit/gpn/lm386'],
    ['Rod Elliott: high impedance inputs', 'https://sound-au.com/articles/high-z.html'],
    ['Sleepcousonique: the SP-1 firmware these lessons read from', 'https://github.com/femifleming/sleepcousonique'],
  ],
};
