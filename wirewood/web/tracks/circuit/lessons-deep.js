// circuit, the deep chapter: the analog edge of a digital instrument. Six lessons that end with the
// learner reading a schematic and a datasheet, designing the stages between a chip and a jack, decoding
// a bus by eye and in code, and finding a dead rail with a multimeter. Maths in deep.js, drawings in figures.js.
import * as E from './elec.js';
import * as D from './deep.js';
import * as F from './figures.js';

const near = (a, b, t) => typeof a === 'number' && Math.abs(a - b) <= t;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const num = x => typeof x === 'number' && Number.isFinite(x);
/** a formula step's check: every call in `cases` must match `want` */
const formula = (fn, cases, want, tol = 1e-3) => r => {
  if (!r.ok) return 'It didn\'t run yet: the console says why.';
  if (typeof (r.fn || {})[fn] !== 'function') return `Make a function called ${fn}.`;
  for (const args of cases) {
    const a = Array.isArray(args) ? args : [args];
    const got = D.tryLab(r, fn, ...a), w = want(...a);
    const ok = typeof w === 'number' ? near(got, w, tol * Math.max(1, Math.abs(w))) : got === w;
    if (!ok) return `${fn}(${a.join(', ')}) gave ${got === undefined ? 'nothing (did you return?)' : got}; it should be ${typeof w === 'number' ? +w.toFixed(4) : w}.`;
  }
  return true;
};
/** the same cases for the table on the bench and for the check */
const tabled = (fn, inputs, want, more = {}) => ({ table: { fn, inputs, want, ...more }, check: formula(fn, inputs, want, more.tol) });

const A1K = D.hpCoef(D.SLOPE_FC);
const slopeOf = r => (r && r.ok && typeof r.fn.highpass === 'function' ? D.measureSlope(x => r.fn.highpass(x, A1K)) : null);
const paperCode = v => Math.round(v / 9.9 * 4095);
const V500 = D.dacOut(500).toFixed(4), V3500 = D.dacOut(3500).toFixed(4);
const budgetOf = r => Object.fromEntries(Object.entries((r && r.vars) || {}).filter(([, v]) => num(v) && v >= 0));
const tiny = x => (x < 0.9995e-9 ? E.si(x, 'F') : x < 1 ? E.si(x, 's') : x);

const HIGHPASS = mid => `// a coupling capacitor, in code: a list of samples in, a list out
function highpass(x, a) {
  let y = []
  let lastIn = 0
  let lastOut = 0
  for (let i = 0; i < x.length; i++) {
    let out = ${mid}
    y.push(out)
    lastIn = x[i]
    lastOut = out
  }
  return y
}
`;

const DECODER = line => `// an I2C decoder: two lists of samples in, the bytes out
function decode(scl, sda) {
  let bytes = []
  let started = false
  let bits = 0
  let value = 0
  for (let i = 1; i < scl.length; i++) {
    let sclHigh = scl[i] === 1 && scl[i - 1] === 1
    let sclRose = scl[i] === 1 && scl[i - 1] === 0
    let sdaFell = sda[i] === 0 && sda[i - 1] === 1
    let sdaRose = sda[i] === 1 && sda[i - 1] === 0
    if (sclHigh && sdaFell) {            // START
      started = true
      bits = 0
      value = 0
    } else if (sclHigh && sdaRose) {     // STOP
      started = false
    } else if (started && sclRose) {
      if (bits < 8) {
        ${line}
        bits = bits + 1
      } else {                           // the ninth clock: the ACK
        bytes.push(value)
        bits = 0
        value = 0
      }
    }
  }
  return bytes
}

print(hex(decode(capture.scl, capture.sda)))
`;

const PERCENT = line => `// resting millivolts -> percent full (the table from sp1_batt.c)
let curve = [[3300, 0], [3500, 5], [3620, 10], [3700, 20], [3740, 30], [3780, 40],
  [3820, 50], [3880, 60], [3950, 70], [4000, 80], [4100, 90], [4200, 100]]

function percent(mv) {
  if (mv <= 3300) return 0
  if (mv >= 4200) return 100
  for (let i = 1; i < curve.length; i++) {
    if (mv <= curve[i][0]) {
      let mv0 = curve[i - 1][0]
      let p0 = curve[i - 1][1]
      let mv1 = curve[i][0]
      let p1 = curve[i][1]
      return ${line}
    }
  }
}

print(percent(3760))
`;

const BUDGET = (total, hours) => `// a current budget, in milliamps (round numbers for practice)
let leds = 8 * 2       // eight LEDs at 2 mA each
let chip = 6           // the microcontroller, running flat out
let codec = 10         // the headphone codec, playing
let radio = 5          // Bluetooth, averaged over time
let speaker = 0        // the class-D amp: 0 on headphones, 150 when loud

function total() {
  return ${total}
}

function hours(mAh) {
  return ${hours}
}

print(total(), 'mA;', hours(500), 'hours from 500 mAh')
`;

const CALIBRATE = (slope, offset) => `// two measurements of the real output, taken with a multimeter
let c1 = 500
let v1 = ${V500}
let c2 = 3500
let v2 = ${V3500}

let slope = ${slope}
let offset = ${offset}

function codeFor(volts) {
  return Math.round((volts - offset) / slope)
}

print('one step is', slope * 1000, 'mV; code 0 gives', offset, 'V')
`;

export const deepLessons = [
  // ------------------------------------------------------------------ 9
  {
    id: 'coupling', title: 'capacitors and AC: the coupling cap', minutes: 16, bench: 'coupling',
    chapter: 'the analog edge', chapterNote: 'schematics, op-amps, buses and power: everything between the chip and the jack',
    blurb: 'reactance, the high-pass a capacitor makes, decibels per octave: measured',
    steps: [
      {
        bench: 'lab',
        say: `<p>In lesson 6 a capacitor was a bucket. Here is the other way to see it. To a signal that wiggles
          (<b>AC</b>, alternating current) a capacitor behaves like a resistor whose ohms depend on how fast the
          wiggle is. That is its <b>reactance</b>:</p><pre>Xc = 1 ÷ (2 × π × f × C)</pre>
          <p>Slow signal, many ohms. Fast signal, few. And <b>DC</b> (a steady voltage) is frequency zero: endless ohms.
          A capacitor blocks DC completely and lets AC through.</p>
          <p>On a schematic it is two short lines side by side, not touching: the two plates.</p>`,
        task: `Write <code>reactance(f, c)</code>: hertz and farads in, ohms out.`,
        code: `// a capacitor's ohms at frequency f\nfunction reactance(f, c) {\n  return 0\n}\n\nprint(reactance(20, 1e-6))\n`,
        ...tabled('reactance', [[20, 1e-6], [1000, 1e-6], [20000, 1e-6], [50, 1e-7]], D.reactance, { argFmt: tiny }),
        card: '<p>1 µF is about 8 kΩ at 20 Hz and 8 Ω at 20 kHz. A thousand times the frequency, a thousandth of the ohms.</p>',
        hints: ['return 1 / (2 * Math.PI * f * c)'],
        solution: `// a capacitor's ohms at frequency f\nfunction reactance(f, c) {\n  return 1 / (2 * Math.PI * f * c)\n}\n\nprint(reactance(20, 1e-6))\n`,
      },
      {
        say: `<p>That makes it the perfect doorman between two circuits. A <b>coupling capacitor</b> sits in series in
          the signal path: whatever DC the first stage rests at stays behind, and only the audio crosses.</p>
          <p>But the capacitor and the next stage's input resistance form a divider (lesson 2) whose top leg changes
          with frequency. Low notes meet a big Xc and lose out: a <b>high-pass filter</b>. Its corner is where
          Xc equals R:</p><pre>corner = 1 ÷ (2 × π × R × C)</pre>
          <p>The same formula as the low-pass: the two parts have only swapped places. At the corner 70% gets through.
          The working rule: put the corner ten times below the lowest note you care about. For audio, about 2 Hz.</p>
          <p>Eurorack inputs are usually 100 kΩ.</p>`,
        task: `Into a <b>100 kΩ</b> input: choose C so the corner lands between <b>1 and 3 Hz</b>.`,
        start: 'r=100000 c=0.00000001',
        check: d => d.r === 100000 && d.fc >= 1 && d.fc <= 3 ? true : d.r !== 100000 ? 'Keep R at 100 kΩ.' : `The corner is at ${d.fc.toFixed(1)} Hz.`,
        hints: ['C = 1 ÷ (2π × 100000 × 2) is about 0.8 µF.', '1 µF gives 1.6 Hz.'],
        solution: 'r=100000 c=0.000001',
      },
      {
        say: `<p>Now the same capacitor into headphones: about <b>32 Ω</b>. The corner jumps to 5 kHz and the bass is
          gone. A small R needs a huge C, which is why older headphone outputs carry capacitors as big as a
          fingertip. Those are <b>electrolytic</b>: lots of farads in a small can, but <b>polarised</b>. One leg is
          marked, and it must face the side with less DC. On a schematic: a + beside one plate, or one plate drawn curved.</p>
          <p>Your SP-1 dodges the whole problem. Its headphone chip, the CS42L42, makes its own negative supply
          with a charge pump, so its output rests at 0 V and needs no capacitor at all.</p>`,
        task: `Into <b>32 Ω</b>: get the corner under <b>20 Hz</b>.`,
        start: 'r=32 c=0.000001',
        check: d => d.r === 32 && d.fc < 20 ? true : d.r !== 32 ? 'Keep R at 32 Ω.' : `${Math.round(d.fc)} Hz: bigger.`,
        hints: ['C = 1 ÷ (2π × 32 × 20) is about 250 µF: take the next size up.'],
        solution: 'r=32 c=0.00033',
      },
      {
        bench: 'lab',
        say: `<p>Engineers compare levels in <b>decibels</b> (dB), because ears hear ratios, not differences:</p>
          <pre>dB = 20 × log10(gain)</pre>
          <p><code>Math.log10</code> asks "ten to the power of what?": log10(100) is 2. Four numbers are worth knowing by
          heart: half is <b>−6 dB</b>, double is +6, a tenth is −20, and 70% (a filter's corner) is −3.</p>`,
        task: `Write <code>db(gain)</code>.`,
        code: `// a ratio -> decibels\nfunction db(gain) {\n  return 0\n}\n\nprint(db(0.5))\n`,
        ...tabled('db', [1, 0.5, 0.7071, 0.1, 2], D.db),
        hints: ['return 20 * Math.log10(gain)'],
        solution: `// a ratio -> decibels\nfunction db(gain) {\n  return 20 * Math.log10(gain)\n}\n\nprint(db(0.5))\n`,
      },
      {
        bench: 'lab', panel: 'your filter, measured with sines',
        say: `<p>Every filter like this is said to fall at <b>6 dB per octave</b> (an octave down is half the frequency;
          −6 dB is half the level). Don't take it on trust: measure it.</p>
          <p>Here is the coupling capacitor as code, the mirror image of lesson 6's one-liner:</p>
          <pre>out = a * (lastOut + x[i] - lastIn)</pre>
          <p><code>x[i] - lastIn</code> is how much the input just <i>changed</i>: a capacitor passes on changes and
          forgets levels. <code>a</code> is set from the corner (the bench hands you one for 1 kHz).
          <code>y.push(out)</code> adds a value to the end of a list.</p>
          <p>When you run it, the bench plays sine waves through your function at 31.25 Hz and 62.5 Hz (an octave
          apart, far below the corner) and at 8 kHz, and measures how loud each comes out.</p>`,
        task: `Right now every sample passes straight through. Put the real line in, and read the slope.`,
        code: HIGHPASS('x[i]            // your turn'),
        figure: r => F.respFig(slopeOf(r)),
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          const m = slopeOf(r);
          if (!m) return 'Keep the function called highpass.';
          if (!num(m.slope)) return 'highpass should hand back a list as long as the one it was given.';
          if (Math.abs(m.slope) < 0.5 && m.lo > -3) return 'Flat: the low notes come through untouched. The line still says out = x[i].';
          if (m.slope < 5.7 || m.slope > 6.3) return `It measures ${m.slope.toFixed(1)} dB per octave: check the line against the formula.`;
          if (m.pass < -1.5) return `The slope is right but 8 kHz comes out at ${m.pass.toFixed(1)} dB: the top should pass.`;
          return true;
        },
        hints: ['let out = a * (lastOut + x[i] - lastIn)'],
        solution: HIGHPASS('a * (lastOut + x[i] - lastIn)'),
      },
      {
        say: `<p>A bug to find. A friend's home-made drum module sounds thin through your mixer. The mixer's input is
          10 kΩ. The last part on the module's schematic, right before the jack: <b>100 n</b> in series.</p>
          <p>The designer tested it into a 100 kΩ Eurorack input, where 100 nF is nearly enough. Into 10 kΩ the
          corner moved up ten times.</p>`,
        task: `Without touching R (the mixer isn't yours to open), get the loss at 20 Hz <b>under half a decibel</b>.`,
        start: 'r=10000 c=0.0000001',
        check: d => d.r === 10000 && d.loss20 > -0.5 ? true : d.r !== 10000 ? 'Leave R at 10 kΩ: fix the module.' : `Still ${d.loss20.toFixed(1)} dB down at 20 Hz.`,
        hints: ['For half a decibel the corner must sit under about 7 Hz.', 'C above 2.3 µF: 3.3 µF does it.'],
        solution: 'r=10000 c=0.0000033',
      },
      {
        say: `<p>So the fix is a 3.3 µF capacitor. There are three kinds on the shelf, and choosing is part of the design.</p>`,
        quiz: { q: 'The signal on both sides rests at 0 V and swings ±5 V. Which capacitor goes in?',
          options: ['a polarised electrolytic: the smallest and cheapest at this size', 'a film capacitor (or a "bipolar" electrolytic, made to work both ways round)', 'any ceramic: they are the smallest of all'], answer: 1,
          why: 'Yes. Film has no polarity and is very linear; the price is size. A bipolar electrolytic is the cheap compromise. Reading the schematic first told you which: no steady DC across it, so nothing polarised.',
          wrong: { 0: 'With ±5 V across it and no steady DC, it would be the wrong way round half the time. A polarised part needs one side that is always more positive.',
            2: 'High-value ceramics (the X7R and Y5V kinds) lose capacitance as the voltage across them changes, and some ring like tiny microphones. Fine on power pins; in the signal path they distort.' } },
      },
    ],
    outro: `A capacitor in series is a doorman for DC and a high-pass for everything else. From now on, when a schematic shows one in the signal path, you can say what its corner is and whether the bass survives.`,
  },

  // ------------------------------------------------------------------ 10
  {
    id: 'opamp', title: 'op-amps: two golden rules', minutes: 18, bench: 'opamp',
    blurb: 'buffer, inverting, non-inverting, a mixer, half-rail bias, clipping',
    steps: [
      {
        say: `<p>An <b>op-amp</b> (operational amplifier) is the triangle on every synth schematic: two inputs marked
          + and −, one output at the point, and two power pins that often aren't even drawn. Inside are a few dozen
          transistors. Outside you need two rules (the book <i>The Art of Electronics</i> calls them golden):</p>
          <ol><li>The inputs take no current.</li>
          <li>When the output is wired back to the − input (<b>negative feedback</b>), the output does whatever it
          takes to make the two inputs the same voltage.</li></ol>
          <p>The simplest circuit: wire the output straight to −. Rule 2 says out = in. A <b>buffer</b>. It looks
          useless and is everywhere: it copies a voltage without taking current from its source (rule 1), and can
          then drive a cable. A divider sags the moment something leans on it; a divider with a buffer after it doesn't.</p>`,
        task: `Move the signal slider: the orange output sits exactly on the blue input.`,
        start: 'mode=buffer amp=1 r1=10000 rf=10000 supply=pm12 bias=0',
      },
      {
        say: `<p>Now put a resistor <b>R1</b> in the way in, a resistor <b>Rf</b> from the output back to −, and tie
          + to ground. Rule 2: the − input sits at 0 V too (a <b>virtual ground</b>). Rule 1: the current arriving
          through R1 can't enter the op-amp, so all of it goes on through Rf. The output has to pull exactly that
          current:</p><pre>gain = −Rf ÷ R1</pre>
          <p>The minus sign means upside down: when the input rises, the output falls. For audio that sounds identical.</p>`,
        task: `Press <b>inverting</b> and make the gain exactly <b>−2</b>.`,
        check: d => d.mode === 'inv' && near(d.gain, -2, 0.01) ? true : d.mode !== 'inv' ? 'Press the inverting button first.' : `The gain is ${d.gain.toFixed(2)}: Rf must be twice R1.`,
        hints: ['R1 10 kΩ, Rf 20 kΩ.'],
        solution: 'mode=inv r1=10000 rf=20000 amp=1 supply=pm12',
      },
      {
        say: `<p>The other way round: signal straight into +, R1 from − to ground, Rf from the output to −. Now Rf and
          R1 are a divider that shows the − input a fraction of the output. Rule 2: the output rises until that
          fraction equals the input.</p><pre>gain = 1 + Rf ÷ R1</pre>
          <p>Right way up, never less than 1, and the source feeds nothing but an input that takes no current.</p>`,
        task: `Press <b>non-inverting</b> and make the gain exactly <b>3</b>.`,
        check: d => d.mode === 'non' && near(d.gain, 3, 0.01) ? true : d.mode !== 'non' ? 'Press the non-inverting button.' : `The gain is ${d.gain.toFixed(2)}: 1 + Rf ÷ R1 should be 3.`,
        hints: ['Rf ÷ R1 must be 2.'],
        solution: 'mode=non r1=10000 rf=20000 amp=1 supply=pm12',
      },
      {
        bench: 'lab',
        say: `<p>Back to the inverting circuit, for its best trick. The − input is a virtual ground: a point held at 0 V
          that swallows whatever current arrives. Bring several signals to it, each through its own resistor, and
          their currents simply add. None can leak backwards into another's source, because the meeting point never moves.</p>
          <pre>out = −Rf × (V1 ÷ R1 + V2 ÷ R2)</pre>
          <p>That is a <b>summing mixer</b>: every mixer module, and the mix bus of every desk. A smaller input
          resistor makes a louder channel.</p>`,
        task: `Write <code>mixer(rf, v1, r1, v2, r2)</code>.`,
        code: `// an inverting summing mixer with two inputs\nfunction mixer(rf, v1, r1, v2, r2) {\n  return 0\n}\n\nprint(mixer(100000, 1, 100000, 2, 100000))\n`,
        ...tabled('mixer', [[100000, 1, 100000, 2, 100000], [100000, 1, 100000, 1, 50000], [47000, 5, 100000, -5, 100000], [22000, 5, 100000, 5, 100000]], D.mixer),
        hints: ['return -rf * (v1 / r1 + v2 / r2)'],
        solution: `// an inverting summing mixer with two inputs\nfunction mixer(rf, v1, r1, v2, r2) {\n  return -rf * (v1 / r1 + v2 / r2)\n}\n\nprint(mixer(100000, 1, 100000, 2, 100000))\n`,
      },
      {
        say: `<p>An op-amp can't give more voltage than its supply has. A TL072, the classic Eurorack op-amp, on ±12 V
          stops about 1.5 V short of each rail: roughly ±10.5 V. Ask for more and the top of the wave is sliced
          flat: <b>clipping</b>. In a datasheet, look for the line "output voltage swing".</p>
          <p>A ±5 V oscillator into a gain of 3 asks for ±15 V. Look at the tops.</p>`,
        task: `Keep the ±5 V signal and the non-inverting stage. Lower Rf until it is as loud as it can be <b>without</b> clipping.`,
        start: 'mode=non r1=10000 rf=20000 amp=5 supply=pm12 bias=0',
        check: d => {
          if (d.mode !== 'non' || !near(d.amp, 5, 0.01) || d.supply !== 'pm12') return 'Non-inverting, ±5 V in, on ±12 V.';
          if (d.clipped) return 'The tops are still flat.';
          return d.gain >= 2 - 1e-9 ? true : 'Clean, but it could be louder: a gain of 2 still fits.';
        },
        hints: ['±10.5 V ÷ 5 V: a gain of 2 fits, 2.2 does not.'],
        solution: 'mode=non r1=10000 rf=10000 amp=5 supply=pm12',
      },
      {
        say: `<p>Your SP-1 has no negative rail: only 3.3 V and ground. An op-amp there can't go below 0 V, so a signal
          resting at 0 V loses its whole bottom half.</p>
          <p>The fix is in every battery-powered audio circuit: let the signal rest at <b>half the rail</b>, 1.65 V.
          Two equal resistors make the 1.65 V (a divider), and a coupling capacitor on the way in and on the way out
          (last lesson) lets the audio through while that DC stays inside. It takes a <b>rail-to-rail</b> op-amp, one
          whose output reaches both ends of its supply: the MCP6002 is the usual small one.</p>`,
        task: `The bench is on 3.3 V with the bias at 0, and half the wave is missing. Set the <b>bias</b> so all of it fits.`,
        start: 'mode=inv r1=10000 rf=15000 amp=1 supply=single bias=0',
        check: d => {
          if (d.supply !== 'single') return 'Stay on the 3.3 V supply.';
          if (d.amp < 1 - 1e-9 || Math.abs(d.gain) < 1.5 - 1e-9) return 'Keep the signal at ±1 V and the gain at 1.5: fix it with the bias.';
          return d.clipped ? 'Still cut flat: where is the middle of 0 and 3.3?' : true;
        },
        hints: ['Half of 3.3 V.'],
        solution: 'mode=inv r1=10000 rf=15000 amp=1 supply=single bias=1.65',
      },
      {
        quiz: { q: 'A friend moves a working ±12 V circuit onto a 3.3 V battery board. They keep the TL072 and add a proper 1.65 V bias. The output sits stuck near one rail. What is wrong?',
          options: ['The bias should be 3.3 V', 'The TL072 is the wrong part: it is made for supplies like ±12 V and can\'t swing within about 1.5 V of either rail, which leaves nothing on 3.3 V', 'Op-amps can\'t run from a battery'], answer: 1,
          why: 'Right. Before using any op-amp on a small supply, check two lines of its datasheet: the supply voltage range, and the output swing. "Rail-to-rail output" on the first page is the phrase you want. The MCP6002 runs from 1.8 to 6 V and has the same eight-pin layout.',
          wrong: { 0: 'At 3.3 V the signal would rest on the top rail and lose its upper half instead.', 2: 'They run from anything steady. A battery is the quietest supply there is.' } },
      },
    ],
    outro: `Two rules and two resistors: buffer, gain, mixer, bias. Open any Eurorack schematic now and most of the triangles will read like sentences.`,
  },

  // ------------------------------------------------------------------ 11
  {
    id: 'edges', title: 'Eurorack in, Eurorack out', minutes: 20, bench: 'lab',
    blurb: '±5 V into a 3.3 V pin, a DAC out to 1 V per octave, two-point calibration',
    steps: [
      {
        panel: 'the jack against the pin',
        say: `<p>Time to build a module's front door. Outside: ±5 V of audio and CV, and now and then a mistake, the full
          ±12 V. Inside: an ADC pin that reads 0 to 3.3 V and is damaged a fraction of a volt beyond its supply.</p>
          <p>(A datasheet has two tables for this. <b>Absolute maximum ratings</b> are the numbers you must never reach.
          <b>Recommended operating conditions</b> are the ones to design for. Mixing them up is the classic first mistake.)</p>
          <p>The standard circuit is last lesson's inverting amplifier with two changes. A gain of −0.33
          (R1 = 100 k, Rf = 33 k) squeezes 10 V of swing into 3.3 V. And the + input is held at a reference voltage
          instead of ground, which lifts everything so that 0 V lands in the middle:</p>
          <pre>pin = 1.65 − jack × 33 ÷ 100</pre>
          <p>The 100 k is also what the patch cable sees: the usual Eurorack input impedance.</p>`,
        task: `Write <code>adcIn(v)</code>: volts on the jack in, volts at the pin out.`,
        code: `// a Eurorack jack -> an ADC pin\nfunction adcIn(v) {\n  return v\n}\n\nprint(adcIn(-5), adcIn(0), adcIn(5))\n`,
        figure: r => F.mapFig(r && r.ok ? r.fn.adcIn : null),
        ...tabled('adcIn', [-5, 0, 5, 2.5], v => D.adcIn(v)),
        hints: ['return 1.65 - v * 33 / 100'],
        solution: `// a Eurorack jack -> an ADC pin\nfunction adcIn(v) {\n  return 1.65 - v * 33 / 100\n}\n\nprint(adcIn(-5), adcIn(0), adcIn(5))\n`,
      },
      {
        say: `<p>Where does the lift come from? Golden rule 2: the − input sits wherever the + input sits. Call that
          Vref and follow the current through R1 and Rf:</p>
          <pre>out = Vref × (1 + Rf ÷ R1) − jack × Rf ÷ R1</pre>
          <p>The reference gets multiplied by the <i>non-inverting</i> gain (lesson 10, step 3). So to rest at 1.65 V,
          Vref must be smaller than 1.65:</p><pre>Vref = middle ÷ (1 + Rf ÷ R1)</pre>`,
        task: `Write <code>vref(middle, r1, rf)</code>.`,
        code: `// the voltage the + input needs\nfunction vref(middle, r1, rf) {\n  return middle\n}\n\nprint(vref(1.65, 100000, 33000))\n`,
        ...tabled('vref', [[1.65, 100000, 33000], [1.65, 100000, 100000], [2.5, 100000, 50000]], D.vrefFor),
        card: '<p>1.24 V. A divider from 3.3 V with 33 k on top and 20 k below gives 1.245 V: lesson 2 again. Careful designs use a voltage-reference chip there instead, so noise on the 3.3 V rail doesn\'t shift every reading.</p>',
        hints: ['return middle / (1 + rf / r1)'],
        solution: `// the voltage the + input needs\nfunction vref(middle, r1, rf) {\n  return middle / (1 + rf / r1)\n}\n\nprint(vref(1.65, 100000, 33000))\n`,
      },
      {
        say: `<p>The firmware only ever sees the ADC's count, and has to undo both steps. On the SP-1's chip the ADC
          window is 3.6 V across 4095 counts (lesson 2):</p>
          <pre>pin  = count × 3.6 ÷ 4095\njack = (1.65 − pin) × 100 ÷ 33</pre>
          <p>The subtraction un-flips the inversion, so <i>high counts are negative volts</i>. Forget that and every
          knob works backwards. And since the pin never passes 3.3 V, the count never passes 3754.</p>`,
        task: `Write <code>jackVolts(count)</code>.`,
        code: `// an ADC count -> the volts on the jack\nfunction jackVolts(count) {\n  let pin = count * 3.6 / 4095\n  return pin\n}\n\nprint(jackVolts(0), jackVolts(3754))\n`,
        ...tabled('jackVolts', [0, 938, 1877, 3754], D.jackVolts),
        hints: ['return (1.65 - pin) * 100 / 33'],
        solution: `// an ADC count -> the volts on the jack\nfunction jackVolts(count) {\n  let pin = count * 3.6 / 4095\n  return (1.65 - pin) * 100 / 33\n}\n\nprint(jackVolts(0), jackVolts(3754))\n`,
      },
      {
        say: `<p>Now the mistake: someone patches +12 V in. The op-amp obediently aims for 1.65 − 12 × 0.33 = −2.31 V,
          and if it runs from ±12 V it gets there: below ground, on a pin that can't take it.</p>
          <p>The guard is two parts. A <b>series resistor</b> between the op-amp and the pin, and a pair of
          <b>clamp diodes</b> from the pin to 3.3 V and to ground (the BAT54S is two in one tiny package). A diode is
          drawn as an arrow hitting a bar, and passes current only the way the arrow points. When the voltage
          leaves the window a diode turns on and steers the excess into the rail; the resistor decides how much
          current that is.</p>
          <p>These are <b>Schottky</b> diodes: they turn on at about 0.3 V, sooner than the chip's own protection
          (about 0.6 V), so they take the hit. The window they hold is −0.3 V to 3.6 V.</p>`,
        task: `Write <code>clampMa(v, r)</code>: the milliamps a clamp diode carries when the op-amp aims for <code>v</code> behind <code>r</code> ohms. Inside the window: 0.`,
        code: `// the current a clamp diode has to carry, in mA\nfunction clampMa(v, r) {\n  if (v > 3.6) return (v - 3.6) / r * 1000\n  return 0\n}\n\nprint(clampMa(-2.31, 1000))\n`,
        ...tabled('clampMa', [[-2.31, 1000], [10.5, 1000], [1.65, 1000], [-2.31, 10000], [-10.5, 10000]], (v, r) => D.clampMa(v, r)),
        card: '<p>With 1 kΩ, the worst case is a few milliamps: nothing for a diode. With no resistor at all the only limit is the op-amp\'s own short-circuit current: tens of milliamps, straight into the diode and the rail.</p>',
        hints: ['Below the window the excess is −0.3 − v.', 'if (v < -0.3) return (-0.3 - v) / r * 1000'],
        solution: `// the current a clamp diode has to carry, in mA\nfunction clampMa(v, r) {\n  if (v > 3.6) return (v - 3.6) / r * 1000\n  if (v < -0.3) return (-0.3 - v) / r * 1000\n  return 0\n}\n\nprint(clampMa(-2.31, 1000))\n`,
      },
      {
        bench: null,
        quiz: { q: 'Many open-source Eurorack modules have no clamp diodes on their CV inputs at all. It is the same inverting stage, but the op-amp is a rail-to-rail part powered from 3.3 V and ground. Why is that safe?',
          options: ['Its output can\'t leave 0 to 3.3 V whatever arrives, and the jack only ever reaches the op-amp through 100 kΩ', '12 V is too weak to hurt a chip', 'The firmware ignores readings that are too big'], answer: 0,
          why: 'Yes. An op-amp can\'t put out more than its own supply (lesson 10: clipping), so here clipping <i>is</i> the protection. With 12 V on the jack, 100 kΩ lets about a tenth of a milliamp through. Fewer parts, and nothing gets dumped into the 3.3 V rail. The price: it has to be a rail-to-rail op-amp.',
          wrong: { 1: 'Voltage is exactly what breaks the thin insulation inside a chip. 12 V on a 3.3 V pin destroys it.', 2: 'By the time the firmware has a number, the pin has already taken the voltage.' } },
      },
      {
        say: `<p>Now the way out. A <b>DAC</b> turns a code into a voltage. A common small one, the MCP4725, has 12 bits
          and gives 0 to 3.3 V over I2C. Pitch CV wants about 0 to 10 V, so a non-inverting op-amp with a gain of 3
          follows it (Rf 20 k, R1 10 k: 1 + 2).</p>
          <p>The top is 3.3 × 3 = 9.9 V, spread over 4095 steps: 2.4 mV each. At 1 V per octave, an octave is 1200
          <b>cents</b> (a cent is a hundredth of a semitone), so one step is 2.9 cents. Fine enough for pitch.</p>`,
        task: `Write <code>codeFor(volts)</code>: volts ÷ 9.9 × 4095, rounded to a whole number with <code>Math.round</code>.`,
        code: `// the DAC code for a pitch voltage (on paper)\nfunction codeFor(volts) {\n  return 0\n}\n\nprint(codeFor(1), codeFor(2))\n`,
        ...tabled('codeFor', [0, 1, 2.5, 9.9], paperCode),
        hints: ['return Math.round(volts / 9.9 * 4095)'],
        solution: `// the DAC code for a pitch voltage (on paper)\nfunction codeFor(volts) {\n  return Math.round(volts / 9.9 * 4095)\n}\n\nprint(codeFor(1), codeFor(2))\n`,
      },
      {
        panel: 'ninety-seven notes, measured',
        say: `<p>That was on paper. Real resistors are 1% off and real op-amps add a few millivolts. On this bench's
          "real" output the gain came out 1.2% high. Play up the keyboard and every octave is a little wider than
          the last, until at 8 V you are a whole semitone sharp (the blue line).</p>
          <p>The cure is <b>two-point calibration</b>. Send two codes, measure each with a multimeter, and draw the
          line through them:</p>
          <pre>slope  = (v2 − v1) ÷ (c2 − c1)\noffset = v1 − slope × c1</pre>
          <p>The slope is volts per step as built; the offset is the voltage at code 0.</p>
          <p>The multimeter said: code 500 gives <b>${V500} V</b>, code 3500 gives <b>${V3500} V</b>.</p>`,
        task: `Replace the paper <code>slope</code> and <code>offset</code> with the two formulas. The bench plays 97 notes through your <code>codeFor</code> and measures every one.`,
        code: CALIBRATE('9.9 / 4095      // on paper. yours: from the two points', '0               // on paper'),
        figure: r => F.tuneFig(D.tuningErrors(paperCode), r && r.ok && typeof r.fn.codeFor === 'function' ? D.tuningErrors(r.fn.codeFor) : null),
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          if (typeof r.fn.codeFor !== 'function') return 'Keep the function called codeFor.';
          const w = D.worst(D.tuningErrors(r.fn.codeFor));
          return w <= 3 ? true : `The worst note is ${w === Infinity ? 'not a number' : w.toFixed(0) + ' cents'} out. Slope and offset should come from c1, v1, c2, v2.`;
        },
        hints: ['let slope = (v2 - v1) / (c2 - c1)', 'let offset = v1 - slope * c1'],
        solution: CALIBRATE('(v2 - v1) / (c2 - c1)', 'v1 - slope * c1'),
      },
    ],
    outro: `That is the whole analog edge of a digital module: scale and shift on the way in, protect the pin, gain on the way out, and two measured points to make it true. When a module's manual says "send 1 V, press the button, send 3 V, press again", it is taking those two points.`,
  },

  // ------------------------------------------------------------------ 12
  {
    id: 'switches', title: 'transistors: a little steers a lot', minutes: 18, bench: 'lab',
    blurb: 'BJT and MOSFET as switches, flyback diodes, open-drain and pull-ups, a vactrol VCA',
    steps: [
      {
        say: `<p>A GPIO pin gives a few milliamps (lesson 4). A relay coil wants 50; a strip of LEDs wants an amp. The
          part in between is a <b>transistor</b>: a valve where a small flow opens a big one.</p>
          <p>The classic is the <b>NPN</b> bipolar transistor (a 2N3904 costs pennies). Three legs: the <b>base</b>
          (the handle), the <b>collector</b> (the load hangs here, from +5 V) and the <b>emitter</b> (to ground; on a
          schematic it's the leg with the arrow, pointing out: "Not Pointing iN"). Two facts run it:</p>
          <ul><li>base to emitter is a diode: about 0.7 V before anything happens;</li>
          <li>the collector can pass about 100 times the base current. Datasheets call that gain h<sub>FE</sub>.</li></ul>
          <p>For a switch you don't lean on that 100: it sags at high current (a 2N3904 only promises 30 at 100 mA).
          The textbook rule feeds the base a <b>tenth</b> of the load current, so the transistor is hard on whatever
          its mood. The base resistor sets it:</p><pre>Rb = (pin − 0.7) ÷ (load ÷ 10)</pre>`,
        task: `Finish <code>baseResistor(pinVolts, loadMa)</code>, in ohms.`,
        code: `// the resistor between a pin and a transistor's base\nfunction baseResistor(pinVolts, loadMa) {\n  let baseAmps = loadMa / 10 / 1000\n  return 0\n}\n\nprint(baseResistor(3.3, 50))\n`,
        ...tabled('baseResistor', [[3.3, 50], [3.3, 20], [5, 100]], (v, m) => D.baseResistor(v, m)),
        hints: ['return (pinVolts - 0.7) / baseAmps'],
        solution: `// the resistor between a pin and a transistor's base\nfunction baseResistor(pinVolts, loadMa) {\n  let baseAmps = loadMa / 10 / 1000\n  return (pinVolts - 0.7) / baseAmps\n}\n\nprint(baseResistor(3.3, 50))\n`,
      },
      {
        bench: 'switch',
        say: `<p>Here it is on the bench: a relay-sized load that wants 50 mA from 5 V. Somebody chose 47 kΩ for the
          base. The pin is high, and the load barely stirs: a <b>starved</b> transistor sits half open and turns the
          leftover volts into heat.</p>
          <p>Notice what the pin never sees: the load's current, or its 5 V. Only the trickle into the base.</p>`,
        task: `Choose a base resistor that turns the 50 mA load <b>hard on</b> (at least a twentieth of the load into the base) without asking the pin for more than 5 mA.`,
        start: 'load=50 rb=47000 on=1',
        check: d => {
          if (d.load !== 50 || !d.on) return 'Keep the 50 mA load, with the pin high.';
          if (d.pinOver) return `${d.ib.toFixed(1)} mA is more than the pin should give.`;
          return d.state === 'solid' ? true : `Base current ${d.ib.toFixed(2)} mA: it needs 2.5 mA or more.`;
        },
        hints: ['Between a tenth and a twentieth of 50 mA: 2.5 to 5 mA.', '(3.3 − 0.7) ÷ 0.0026 = 1 kΩ.'],
        solution: 'load=50 rb=1000 on=1',
      },
      {
        say: `<p>The other family is the <b>MOSFET</b>. Its legs are <b>gate</b>, <b>drain</b> and <b>source</b>. The
          gate is insulated: it takes no steady current at all, only a voltage. Above its threshold, the path from
          drain to source becomes a very small resistor, R<sub>DS(on)</sub>, and the heat is</p>
          <pre>P = I × I × R</pre><p>(Ohm twice: V = I × R, and P = V × I.)</p>
          <p>Two lines of a MOSFET datasheet need care:</p>
          <ul><li>V<sub>GS(th)</sub>, the threshold, is where it only <i>begins</i> to conduct: a trickle, not "on".</li>
          <li>R<sub>DS(on)</sub> is always given "at V<sub>GS</sub> = 10 V", or 4.5 V, or 2.5 V. A 3.3 V pin needs a
          part with a line for 2.5 V: a <b>logic-level</b> MOSFET.</li></ul>`,
        task: `Write <code>fetHeat(amps, ohms)</code>, in watts.`,
        code: `// the heat in a MOSFET that is switched on\nfunction fetHeat(amps, ohms) {\n  return 0\n}\n\nprint(fetHeat(2, 0.05))\n`,
        ...tabled('fetHeat', [[2, 0.05], [0.5, 0.05], [0.2, 5], [2, 5]], D.fetHeat),
        card: '<p>0.05 Ω is an ordinary logic-level MOSFET; 5 Ω is the worst case of the little 2N7000. Two amps through that one would be 20 W in a part the size of a lentil. It is rated for 0.2 A.</p>',
        hints: ['return amps * amps * ohms'],
        solution: `// the heat in a MOSFET that is switched on\nfunction fetHeat(amps, ohms) {\n  return amps * amps * ohms\n}\n\nprint(fetHeat(2, 0.05))\n`,
      },
      {
        bench: null,
        quiz: { q: 'A 12 V LED strip that draws 2 A, switched (and dimmed with PWM) from a 3.3 V pin. Which part?',
          options: ['a 2N3904: cheap, and already in the drawer', 'a logic-level MOSFET whose R<sub>DS(on)</sub> is given at V<sub>GS</sub> = 2.5 V', 'a 2N7000: it is a MOSFET, so it needs no base current'], answer: 1,
          why: 'Yes. Its gate takes no steady current, so the pin is happy, and at a few hundredths of an ohm the heat is a fraction of a watt. A bipolar transistor of that size would need 200 mA into its base: another transistor just to drive it.',
          wrong: { 0: 'Its limit is 200 mA, a tenth of this load.', 2: 'Right family, wrong member: 200 mA at most, and its threshold can be as high as 3 V, so 3.3 V barely opens it.' } },
      },
      {
        bench: null,
        say: `<p>A bug to find. A relay's coil is an <b>inductor</b>: a coil of wire that resists any change in its
          current. Switch it off and the coil keeps pushing. With nowhere to go, the voltage at the collector leaps
          to tens or hundreds of volts for an instant.</p>`,
        quiz: { q: 'The schematic: pin → 1 kΩ → base; emitter to ground; relay coil from +5 V to the collector. It works on the bench, and the transistor dies within a week. What is missing?',
          options: ['a bigger base resistor', 'a diode across the coil, pointing up toward +5 V', 'a capacitor on the pin'], answer: 1,
          why: 'Yes: a <b>flyback diode</b>. Normally it faces the wrong way and does nothing. At switch-off the coil\'s current loops round through it and fades gently instead of punching through the transistor. A 1N4148 does for a small relay. Motors and solenoids need one too; LEDs and resistors don\'t.',
          wrong: { 0: 'The base current was right: it switched cleanly for a week.', 2: 'The trouble is on the coil\'s side, in the instant it is switched off.' } },
      },
      {
        say: `<p>Some outputs do half the job on purpose. An <b>open-drain</b> output is a lone MOSFET to ground: it can
          pull its wire low, or let go. Something else has to bring the wire high: a <b>pull-up resistor</b> to
          3.3 V. The gain is that several chips can share one wire and never fight, because none of them ever
          drives it high. (The next lesson's I2C is built on this.)</p>
          <p>Your SP-1's charger chip, the BQ24232, reports through two open-drain pins, which the firmware reads
          with the nRF52840's own pull-ups (about 13 kΩ) switched on:</p>
          <pre>nCHG    on P0.22   LOW = charging now\nnPGOOD  on P0.24   LOW = USB power present</pre>
          <p>The leading n means <b>active low</b>: the wire is 0 when the thing is true. (The •• button on P0.27 works
          the same way.) Reading these upside down is the classic bug. And from sp1_batt.h: when the charge is
          finished, nCHG goes high while nPGOOD stays low.</p>`,
        task: `Finish <code>chargerState(nchg, npgood)</code>: <code>'charging'</code>, <code>'full'</code> or <code>'battery'</code>.`,
        code: `// two active-low pins from the charger -> what is going on\nfunction chargerState(nchg, npgood) {\n  if (npgood === 1) return 'battery'     // no USB power\n  return 'charging'\n}\n\nprint(chargerState(0, 0))\n`,
        ...tabled('chargerState', [[0, 0], [1, 0], [1, 1], [0, 1]], D.chargerState),
        hints: ['USB is there. Then nchg at 0 means charging, and at 1 it has finished.', 'if (nchg === 1) return \'full\''],
        solution: `// two active-low pins from the charger -> what is going on\nfunction chargerState(nchg, npgood) {\n  if (npgood === 1) return 'battery'     // no USB power\n  if (nchg === 1) return 'full'\n  return 'charging'\n}\n\nprint(chargerState(0, 0))\n`,
      },
      {
        say: `<p>One more job for a part you can steer: turning sound up and down with a voltage. A <b>VCA</b>
          (voltage-controlled amplifier). The simplest idea is lesson 2's divider with one leg that moves.</p>
          <p>A <b>vactrol</b> is an LED and a light-dependent resistor sealed in a black tube. More control current,
          more light, fewer ohms: megohms in the dark, a few hundred ohms lit. Put it in series with the signal,
          with a fixed resistor to ground:</p><pre>gain = R2 ÷ (Rvactrol + R2)</pre>
          <p>It is slow to go dark again, and that lazy tail is the pluck of a Buchla low-pass gate. Fast, exact
          VCAs use chips instead (the LM13700, the 2164 family), which steer a current through matched transistors.</p>`,
        task: `Write <code>vcaGain(rVactrol, r2)</code>.`,
        code: `// a vactrol in series, a fixed resistor to ground\nfunction vcaGain(rVactrol, r2) {\n  return 0\n}\n\nprint(20 * Math.log10(vcaGain(1000000, 100000)), 'dB in the dark')\n`,
        ...tabled('vcaGain', [[1000000, 100000], [100000, 100000], [10000, 100000], [500, 100000]], D.vcaGain),
        card: '<p>With 1 MΩ in the dark that is only −21 dB: quiet, not silent. A good vactrol reaches ten megohms: try 10000000.</p>',
        hints: ['return r2 / (rVactrol + r2)'],
        solution: `// a vactrol in series, a fixed resistor to ground\nfunction vcaGain(rVactrol, r2) {\n  return r2 / (rVactrol + r2)\n}\n\nprint(20 * Math.log10(vcaGain(1000000, 100000)), 'dB in the dark')\n`,
      },
    ],
    outro: `A pin can now move a relay, a motor or a strip of light, and you know the two parts that get forgotten: the base resistor and the flyback diode. The charger pins you just decoded are read in sp1_power.c.`,
  },

  // ------------------------------------------------------------------ 13
  {
    id: 'buses', title: 'I2C, SPI, I2S: reading the wires', minutes: 22, bench: 'lab',
    blurb: 'start, address, ack; decode a capture by eye and in code; the SP-1\'s bit clock',
    steps: [
      {
        panel: 'two wires, as a logic analyser draws them',
        say: `<p>Chips talk over <b>buses</b>: a few shared wires and an agreed rhythm. Lesson 8's map showed three on
          your SP-1. First <b>I2C</b> ("eye-squared-see"), which carries settings.</p>
          <p>Two wires, <b>SCL</b> (clock) and <b>SDA</b> (data), both open-drain with pull-ups (last lesson), so
          both rest high. One chip, the controller, makes the clock. A message goes:</p>
          <ul><li><b>START</b>: SDA falls while SCL is high. At every other moment SDA only changes while SCL is low, so this stands out.</li>
          <li>eight bits, biggest first, one per clock pulse: read SDA while SCL is high;</li>
          <li>a ninth pulse, the <b>ACK</b>: the sender lets go and the receiver pulls SDA low, "got it". Still high means nobody is there.</li>
          <li>more bytes, then <b>STOP</b>: SDA rises while SCL is high.</li></ul>
          <p>The first byte says who it's for: a 7-bit <b>address</b>, then one bit that is 0 to write and 1 to read.</p>
          <p><code>0x</code> marks <b>hexadecimal</b>: base 16, digits 0–9 then A–F. 0x48 is 4 × 16 + 8 = 72. One hex
          digit is exactly four bits, which is why hardware people use it. <code>hex(n)</code> on this bench prints a number that way.</p>`,
        task: `Write <code>addressByte(address, read)</code>: the address moved one place left (times 2), plus the read bit.`,
        code: `// the first byte on the wire: who it's for, and which way\nfunction addressByte(address, read) {\n  return address\n}\n\nprint(hex(addressByte(0x48, 0)))\n`,
        figure: () => F.busFig(D.CAPTURES.page(), { reveal: true, note: 'the SP-1 writing to its headphone codec at 0x48: "use page 0x10"' }),
        ...tabled('addressByte', [[0x48, 0], [0x48, 1], [0x18, 0]], D.addressByte, { fmt: D.hex, argFmt: x => (x > 1 ? D.hex(x) : x) }),
        hints: ['return address * 2 + read'],
        solution: `// the first byte on the wire: who it's for, and which way\nfunction addressByte(address, read) {\n  return address * 2 + read\n}\n\nprint(hex(addressByte(0x48, 0)))\n`,
      },
      {
        panel: 'a capture: three bytes went by',
        say: `<p>This is what a <b>logic analyser</b> shows: a little box that records wires (a cheap one is plenty
          for I2C). Three bytes went by on your SP-1's bus. Read them yourself.</p>
          <p>For each byte, take the eight dots on SDA from left to right: high is 1, low is 0. Skip the ninth, the
          ACK (shaded blue).</p>
          <p>JavaScript lets you type a number bit by bit with <code>0b</code> in front: <code>0b00110000</code>. And
          <code>&gt;&gt; 1</code> slides every bit one place right, dropping the last: that turns the first byte back
          into an address.</p>`,
        task: `Type the three bytes as bits and run it: each one gets a tick when it matches the wire. Which chip is it for?`,
        code: `// read the wire: eight dots per byte, left to right\nlet first = 0b00000000\nlet second = 0b00000000\nlet third = 0b00000000\n\nprint(hex(first), hex(second), hex(third))\nprint('for the chip at', hex(first >> 1))\n`,
        figure: r => F.busFig(D.CAPTURES.trim(), { got: r && r.ok ? [r.vars.first, r.vars.second, r.vars.third] : null }),
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          const want = [0x30, 0x41, 0xF4], got = [r.vars.first, r.vars.second, r.vars.third], k = got.findIndex((g, i) => g !== want[i]);
          return k < 0 ? true : `Byte ${k + 1} doesn't match the wire yet: eight dots, high is 1, low is 0.`;
        },
        hints: ['The first byte: low low high high, low low low low.', 'The second is 0b01000001, the third 0b11110100.'],
        solution: `// read the wire: eight dots per byte, left to right\nlet first = 0b00110000\nlet second = 0b01000001\nlet third = 0b11110100\n\nprint(hex(first), hex(second), hex(third))\nprint('for the chip at', hex(first >> 1))\n`,
      },
      {
        panel: 'a longer capture, for your decoder',
        say: `<p>You just read the SP-1 turning its speaker down. 0x18 is the TAS2505, 0x41 is its DAC volume register,
          and 0xF4 is the value. Volume is signed: 0xF4 is 244, and 244 − 256 = −12, in half-decibel steps: −6 dB.
          That write is one line of sp1_audio.c.</p>
          <p>Reading by eye gets old. A logic analyser's decoder is a dozen lines, and you know every rule. Walk
          along the samples (<code>scl</code> and <code>sda</code> are lists of 0s and 1s, one entry per instant)
          and compare each with the one before:</p>
          <ul><li>SCL high and SDA just fell: START;</li><li>SCL high and SDA just rose: STOP;</li>
          <li>SCL just rose: a bit. For the first eight, shift it in. The ninth is the ACK: the byte is done.</li></ul>
          <p>Shifting in is <code>value = value * 2 + sda[i]</code>: times 2 moves every bit one place left, the way
          writing a 0 on the end of a decimal number multiplies it by ten.</p>`,
        task: `The loop is all there except the line that shifts a bit in. Add it, and decode the capture on the bench.`,
        tools: () => ({ capture: D.CAPTURES.id() }),
        code: DECODER('// your turn: shift this bit, sda[i], into value'),
        figure: r => { const w = D.CAPTURES.id(); let got = null; if (r && r.ok) { const g = D.tryLab(r, 'decode', w.scl, w.sda); if (Array.isArray(g)) got = g; } return F.busFig(w, { got }); },
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          if (typeof r.fn.decode !== 'function') return 'Keep the function called decode.';
          for (const k of ['id', 'trim', 'page', 'reset']) {
            const w = D.CAPTURES[k](), got = D.tryLab(r, 'decode', w.scl, w.sda);
            if (!same(got, w.bytes)) return `It read ${Array.isArray(got) ? D.hex(got) : 'nothing'}; the wires say ${D.hex(w.bytes)}.`;
          }
          return true;
        },
        hints: ['value = value * 2 + sda[i]'],
        solution: DECODER('value = value * 2 + sda[i]'),
      },
      {
        panel: 'after a change to the code: all that happens on the bus',
        say: `<p>Your decoder read <code>0x90 0x01</code>, a second START, then <code>0x91 0x42</code>. That is how a
          register is <b>read</b>: two messages glued together. First a write of the register's number ("I want
          0x01"). Then START again with no STOP between (a <b>repeated start</b>), the address with the read bit
          set, and now the chip drives SDA and sends the value. The controller leaves the last ACK high: "enough".</p>
          <p>0x42 is the first byte of the CS42L42's device ID, and it is the first thing sp1_audio.c asks:</p>
          <pre>if (!cs_pr(0x1001, &amp;id) || id != 0x42) {\n    return false;   /* not a CS42L42: leave it alone */\n}</pre>
          <p>(This chip has more registers than one byte can number, so its register 0x00 picks a <b>page</b> first.
          0x1001 means page 0x10, register 0x01: step 1's picture was the page being chosen.)</p>
          <p>Now a bug to find, with nothing but a capture.</p>`,
        figure: () => F.busFig(D.CAPTURES.nobody(), { note: 'one byte, then a STOP. Read the bits, and look hard at the ninth.' }),
        quiz: { q: 'After a change to the firmware the headphone codec is silent. The capture on the bench is everything that happens on the bus. What is the bug?',
          options: ['The pull-up resistors are missing', 'The address is wrong: the byte is 0x92, which is 0x49 shifted, and nobody acknowledged it', 'The clock is too fast'], answer: 1,
          why: 'Yes: 1001 0010 is 0x92; slide it right and you get 0x49. The codec lives at 0x48, so the ninth bit stayed high and the controller gave up with a STOP. The first question for any silent I2C chip: does its address byte get an ACK?',
          wrong: { 0: 'Without pull-ups neither wire could ever rest high: both traces would be flat at 0.', 2: 'The pulses are evenly spaced and the data is clean. Too fast shows on an oscilloscope as rounded, half-height edges.' } },
      },
      {
        say: `<p>How strong should the pull-ups be? Two limits, both from the I2C specification:</p>
          <ul><li><b>not too strong</b>: a chip must be able to drag the wire down to 0.4 V while sinking no more than
          3 mA. At 3.3 V: (3.3 − 0.4) ÷ 0.003 = 967 Ω at the least.</li>
          <li><b>not too weak</b>: the wire and every pin on it make a small capacitor, and R with C means a slow
          rise (lesson 6). At 400 kHz ("fast mode": what the SP-1's bus runs at) the wire must rise within 300
          nanoseconds:</li></ul>
          <pre>Rmax = rise time ÷ (0.8473 × C)</pre>
          <p>0.8473 comes out of the RC curve: the time to climb from 30% to 70%. <code>300e-9</code> is 300
          nanoseconds; <code>50e-12</code> is 50 picofarads, about right for a short board.</p>`,
        task: `Write <code>pullupMax(riseSeconds, farads)</code>.`,
        code: `// the weakest pull-up that still rises in time\nfunction pullupMax(riseSeconds, farads) {\n  return 0\n}\n\nprint(pullupMax(300e-9, 50e-12))\n`,
        ...tabled('pullupMax', [[300e-9, 50e-12], [300e-9, 200e-12], [1000e-9, 50e-12]], D.pullupMax, { argFmt: tiny }),
        card: '<p>So on a short board anything from 1 kΩ to 7 kΩ works, which is why 2.2 k and 4.7 k are on every schematic. The classic bug is leaning on a microcontroller\'s internal pull-ups (13 kΩ on the nRF52840) at 400 kHz: too weak, the edges turn into shark fins, and bytes go missing.</p>',
        hints: ['return riseSeconds / (0.8473 * farads)'],
        solution: `// the weakest pull-up that still rises in time\nfunction pullupMax(riseSeconds, farads) {\n  return riseSeconds / (0.8473 * farads)\n}\n\nprint(pullupMax(300e-9, 50e-12))\n`,
      },
      {
        bench: null,
        say: `<p><b>SPI</b> is the blunt cousin. Four wires: <b>SCK</b> (clock), <b>MOSI</b> (controller out, chip in),
          <b>MISO</b> (the other way), and one <b>CS</b> (chip select, active low) for each chip. No addresses: pull
          one chip's CS low and it knows you mean it. No ACK: you clock the bits out and trust. No pull-ups: the
          wires are driven hard both ways, so SPI runs at tens of megahertz where I2C does 0.4. Displays, SD cards
          and fast converters speak it. (Newer datasheets say SDO and SDI, or COPI and CIPO, for the same two wires.)</p>`,
        quiz: { q: 'You want four identical DAC chips for four CV outputs. The I2C version of the chip only offers two addresses. What now?',
          options: ['Put all four on the one I2C bus: they will take turns', 'SPI, because SPI is always the better bus', 'The SPI version with a chip-select pin each, or a second I2C bus for the other pair: pins traded against speed'], answer: 2,
          why: 'Yes. A bus is a trade. I2C spends two pins on any number of chips, but is slow and addresses can clash. SPI is fast and simple, but spends a pin per chip and can\'t tell you a chip is missing. Four CV outputs updated a thousand times a second are easy for either.',
          wrong: { 0: 'Two chips with the same address both answer at once, and both obey every write.', 1: 'It does solve this one, but never for free: a select pin for every chip, and with no ACK a missing chip goes unnoticed.' } },
      },
      {
        say: `<p>Last, the bus the sound itself rides: <b>I2S</b>. Three wires and no conversation, just an endless stream:</p>
          <ul><li><b>BCLK</b>, the bit clock: one tick per bit;</li>
          <li><b>LRCLK</b>: low for the left channel, high for the right. One full turn per frame, so it runs at the sample rate;</li>
          <li><b>DOUT</b>: the samples, biggest bit first.</li></ul>
          <pre>bit clock = sample rate × bits per channel × channels</pre>
          <p>On your SP-1 a 3.072 MHz oscillator (switched on by P0.13) <i>is</i> the bit clock, on P0.12. The CS42L42
          counts 64 ticks per frame, 32 for the left and 32 for the right, and makes LRCLK on P0.11:
          3 072 000 ÷ 64 is exactly 48 000. The nRF52840 only follows along, putting bits on P1.09. The firmware's
          notes say why: when the nRF made the clocks itself, the nearest it could get was about 47 619 Hz, and the
          speaker crackled.</p>`,
        task: `Write <code>bitClock(rate, bits, channels)</code>.`,
        code: `// how fast the bit clock must tick\nfunction bitClock(rate, bits, channels) {\n  return 0\n}\n\nprint(bitClock(48000, 32, 2))\n`,
        ...tabled('bitClock', [[48000, 32, 2], [48000, 16, 2], [44100, 16, 2], [96000, 32, 2]], D.bitClock),
        card: '<p>The speaker amp does the sum the other way. The TAS2505 multiplies the bit clock by 32 (98.304 MHz), then divides by 2, by 8 and by 128: 48 000 again. Those four numbers are four register writes in sp1_audio.c.</p>',
        hints: ['return rate * bits * channels'],
        solution: `// how fast the bit clock must tick\nfunction bitClock(rate, bits, channels) {\n  return rate * bits * channels\n}\n\nprint(bitClock(48000, 32, 2))\n`,
      },
    ],
    outro: `Settings on I2C, fast things on SPI, sound on I2S. You can read a capture bit by bit, you wrote the decoder a logic analyser uses, and you know the first thing to check when a chip says nothing. The real traffic is in sp1_audio.c: more than sixty register writes, each one a line you can now read.`,
  },

  // ------------------------------------------------------------------ 14
  {
    id: 'power', title: 'power, noise and the multimeter', minutes: 22, bench: 'lab',
    blurb: 'regulators and dropout, the LiPo curve, a current budget, hum, and a dead rail to find',
    steps: [
      {
        say: `<p>Everything so far assumed a steady 3.3 V. Something has to make it, from a battery that wanders between
          4.2 and 3.0 V. That is a <b>regulator</b>.</p>
          <p>The simple kind is linear, an <b>LDO</b> (low-dropout regulator): a transistor that holds itself just
          open enough to keep the output steady, and burns the difference as heat, (Vin − Vout) × I. It can only take
          voltage away, and it needs a little room to work in: its <b>dropout voltage</b> (V<sub>DO</sub> in the
          datasheet, always at a stated current). Below Vout + dropout, the output just follows the input down.</p>
          <p>The other kind, a switching or <b>buck</b> regulator, chops the input through a coil. Around 90%
          efficient, but it leaves ripple at its switching frequency: one more thing to keep out of the audio.</p>`,
        task: `Finish <code>ldoOut(vin, vout, dropout)</code>: what really comes out.`,
        code: `// a linear regulator: steady, until the input gets too close\nfunction ldoOut(vin, vout, dropout) {\n  return vout\n}\n\nprint(ldoOut(4.2, 3.3, 0.2), ldoOut(3.4, 3.3, 0.2))\n`,
        ...tabled('ldoOut', [[4.2, 3.3, 0.2], [3.6, 3.3, 0.2], [3.4, 3.3, 0.2], [3.0, 3.3, 0.2], [5, 1.8, 0.3]], D.ldoOut),
        card: '<p>So a 3.3 V rail from a LiPo is only truly 3.3 V while the cell is above 3.5 V. One reason chips like the nRF52840 are built to run on anything from 1.7 to 3.6 V.</p>',
        hints: ['If vin is at least vout + dropout, it is vout.', 'Otherwise: return vin - dropout'],
        solution: `// a linear regulator: steady, until the input gets too close\nfunction ldoOut(vin, vout, dropout) {\n  if (vin >= vout + dropout) return vout\n  return vin - dropout\n}\n\nprint(ldoOut(4.2, 3.3, 0.2), ldoOut(3.4, 3.3, 0.2))\n`,
      },
      {
        panel: 'a LiPo: volts against how full',
        say: `<p>How full is a LiPo? All you can measure is its voltage, and the voltage is a poor witness: it drops
          quickly at first, lies almost flat through the middle, then falls off a cliff. So firmware keeps a table
          and reads between its rows. This table is from Sleepcousonique's sp1_batt.c: resting millivolts, percent.</p>
          <p>Between two rows you draw a straight line (<b>linear interpolation</b>): how far along am I between the
          two voltages? Go the same share of the way between the two percentages.</p>
          <pre>p0 + (mv − mv0) × (p1 − p0) ÷ (mv1 − mv0)</pre>
          <p><code>curve[i][0]</code> is row i's voltage and <code>curve[i][1]</code> its percentage.</p>`,
        task: `The loop already finds the two rows. Write the line between them (right now it makes stairs).`,
        code: PERCENT('p0         // your turn: the straight line from (mv0, p0) to (mv1, p1)'),
        figure: r => F.socFig(r && r.ok ? r.fn.percent : null),
        ...tabled('percent', [4200, 3820, 3760, 3660, 3400, 3000], mv => D.socPercent(mv)),
        hints: ['return p0 + (mv - mv0) * (p1 - p0) / (mv1 - mv0)'],
        solution: PERCENT('p0 + (mv - mv0) * (p1 - p0) / (mv1 - mv0)'),
      },
      {
        bench: null,
        say: `<p>Charging lithium has two phases, and the BQ24232 in your SP-1 runs both on its own. <b>Constant
          current</b>: push a fixed current while the cell's voltage climbs (the SP-1 is set up in hardware to take
          at most 500 mA from USB). At 4.20 V it changes to <b>constant voltage</b>: hold 4.20 V exactly while the
          current tapers away, and stop when it is down to a trickle. Push a lithium cell past 4.2 V and it is
          damaged, which is why this is a chip's job and never a resistor's.</p>
          <p>The firmware's whole part: hold nCE low (P0.21: charge enable, active low) and read the two status pins
          from lesson 12.</p>`,
        quiz: { q: 'While charging, the battery gauge reads 95%. You unplug, and a minute later it says 70%. What happened?',
          options: ['The battery is failing', 'Nothing broke: the charger was holding the terminal above the cell\'s resting voltage, so the gauge read high', 'Unplugging USB drained the battery'], answer: 1,
          why: 'Right, and sp1_batt.h says so in a comment: a charging battery always looks fuller than it is. The table is for a cell at rest. The trustworthy "full" is the charger\'s own signal: nCHG going high.',
          wrong: { 0: 'A drop like that every time you unplug is the measurement, not the cell.', 2: 'Nothing flows back out through the charger.' } },
      },
      {
        panel: 'who drinks what',
        say: `<p>How long will it run? Add up who drinks what: a <b>current budget</b>. Each number comes from a
          datasheet's "supply current" rows (always for a stated condition: playing, idle, asleep), or from a
          multimeter set to amps and placed in series with the battery.</p>
          <p>Capacity is in milliamp-hours: a 500 mAh cell gives 500 mA for an hour, or 50 mA for ten.</p>
          <pre>hours = mAh ÷ mA</pre>
          <p>The numbers here are round ones for practice, not measurements of the SP-1. Change them freely.</p>`,
        task: `Write <code>total()</code> and <code>hours(mAh)</code>. Then set <code>speaker</code> to 150 and run it again: one line of the budget dwarfs the rest.`,
        code: BUDGET('0', '0'),
        figure: r => { const parts = budgetOf(r); return F.budgetFig(parts, r && r.ok ? D.tryLab(r, 'total') : NaN, 500); },
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          const sum = Object.values(budgetOf(r)).reduce((s, v) => s + v, 0), t = D.tryLab(r, 'total');
          if (!(sum > 0)) return 'Keep the list of consumers at the top.';
          if (!near(t, sum, 1e-6)) return `total() gave ${t}; your list adds up to ${+sum.toFixed(2)} mA.`;
          for (const c of [500, 1200]) if (!near(D.tryLab(r, 'hours', c), c / sum, 1e-6)) return `hours(${c}) should be ${c} ÷ ${+sum.toFixed(2)} = ${(c / sum).toFixed(2)}.`;
          return true;
        },
        hints: ['return leds + chip + codec + radio + speaker', 'return mAh / total()'],
        solution: BUDGET('leds + chip + codec + radio + speaker', 'mAh / total()'),
      },
      {
        bench: null,
        say: `<p>Two habits keep a digital board quiet enough for audio.</p>
          <p><b>Decoupling.</b> A chip gulps current in bursts a few nanoseconds long, and the trace back to the
          regulator is too long and thin to deliver in time, so the rail dips right at the chip. The cure is a small
          capacitor (100 nF: the most-used part in electronics) from each power pin to ground, as close as it will
          fit. A local bucket. On a schematic there is a row of them beside every chip, looking as if they do nothing.</p>
          <p><b>Ground return.</b> Current always travels in a loop: out along the rail, back along ground. Ground
          traces have a little resistance, so a big current coming home lifts "ground" where it flows: V = I × R.
          Half an amp of speaker current through 0.05 Ω of shared trace is 25 mV, added to every small signal measured
          against that ground. So the loud returns (amplifiers, LEDs, motors) get their own path back to one meeting
          point: a <b>star ground</b>.</p>
          <p>Your SP-1 has a cousin of this. The rail that powers its faders and button ladders sags when a button is
          pressed, which shifts the fader readings; sp1_controls.c corrects for it, and warns that a louder speaker
          pulls on the same rail.</p>`,
        quiz: { q: 'A modded synth is silent on battery. Plugged into both the mixer and a laptop\'s USB, it hums at 50 Hz. Why, and what do you do?',
          options: ['The battery is noisy: replace it', 'A ground loop: ground now reaches it two ways, the audio cable and USB. Break one path at the signal: a USB isolator, or a transformer (a DI box) on the audio', 'Cut the earth pin off the laptop\'s charger'], answer: 1,
          why: 'Yes. Two grounds at slightly different voltages, joined by your cable, push a hum current along its shield. Break the loop at the signal and it stops, safely. Hum at 50 Hz (60 in the Americas) is nearly always a loop; a harsher buzz at 100 or 120 Hz is a power supply\'s ripple getting through.',
          wrong: { 0: 'It was silent on battery: the battery is the one thing proven good.', 2: 'That pin is what stops a faulty charger making the case live. Never remove a safety earth.' } },
      },
      {
        bench: 'probe', fault: 'enable',
        say: `<p>Now the bench work. A dead board, a multimeter, and a method:</p>
          <p><b>Follow the power from its source, one point at a time, until a reading is wrong.</b> The fault lives
          between the last good reading and the first bad one.</p>
          <p>Meter on volts. Black probe on ground, and leave it there; the red probe walks. This board is drawn
          plain on purpose: USB, a charger, a cell, a 3.3 V regulator, the chips. The regulator has an <b>enable</b>
          pin: high means run. A pull-up resistor holds it high.</p>`,
        task: `Walk the red probe from USB to the 3.3 V rail, reading the meter each time. Then name the fault.`,
        check: d => D.judgeFault('enable', d),
        hints: ['IN reads 3.91 V and OUT reads nothing: the trouble is at the regulator.', 'Either it has been told to stay off (measure EN), or something drags its output down (the Ω button).'],
        solution: 'probe=USB,BAT,IN,EN,OUT name=enable',
      },
      {
        bench: 'probe', fault: 'short',
        say: `<p>The same complaint on another board. Measure before you guess: one dead rail has several causes, and
          the meter's Ω range tells them apart. Always with the power <b>off</b> (lesson 8).</p>
          <p>A healthy rail reads kilohms to ground. Close to zero means a <b>short</b>: solder bridging two pads, or a
          capacitor that has cracked.</p>`,
        task: `Find it, prove it with a second measurement, and name it.`,
        check: d => D.judgeFault('short', d),
        hints: ['EN is high this time, so the regulator is trying.', 'Press the Ω button: what is between the rail and ground?'],
        solution: 'probe=IN,EN,OUT,OHM name=short',
      },
    ],
    outro: `You can now follow power from the socket to a pin and say where it stops. Between this chapter and your own firmware (sp1_batt.c, sp1_power.c, sp1_audio.c, sp1_controls.c) there is no part of the SP-1's board you couldn't reason about, and nothing on a Eurorack schematic that is only decoration.`,
  },
];

export const deepPuzzles = [
  { id: 'circuit-couple', title: 'keep the DC out', bench: 'coupling',
    say: '<p>A signal resting on 1.65 V of DC has to reach a 22 kΩ line input without the DC, and without losing its bass. Choose the coupling capacitor.</p>',
    task: 'R: 22 kΩ. Put the corner between 3 and 5 Hz.', start: 'r=100000 c=0.00000001',
    check: d => d.r === 22000 && d.fc >= 3 && d.fc <= 5 ? true : `R ${E.si(d.r, 'Ω')}, corner ${d.fc.toFixed(1)} Hz.`,
    hints: ['C = 1 ÷ (2π × 22000 × 4) is about 1.8 µF: take the nearest value the slider has.'], solution: 'r=22000 c=0.0000022' },
  { id: 'circuit-rail', title: 'it restarts on loud notes', bench: 'probe', fault: 'dropout',
    say: '<p>A battery instrument comes to your bench. It plays, but it crackles and restarts whenever it gets loud. Nothing looks burnt.</p>',
    task: 'Measure, then name the fault.',
    check: d => D.judgeFault('dropout', d),
    hints: ['Compare the battery with what a 3.3 V regulator needs at its input.', 'Regulator out + dropout: 3.3 + 0.2 = 3.5 V. The cell is below that.'], solution: 'probe=USB,BAT,IN,OUT name=dropout' },
];

export const deepTests = [
  { name: 'the lab hands back functions and top-level values', run: async () => {
    const r = D.runLab('let first = 0b00110000\nfunction twice(x) { return x * 2 }\nprint(hex(twice(first)))', { hex: D.hex });
    return r.ok && r.vars.first === 0x30 && r.fn.twice(4) === 8 && r.output === '0x60' ? true : JSON.stringify(r);
  } },
  { name: 'a lab error points at its line', run: async () => {
    const r = D.runLab('print(1)\nprint(nope)');
    return !r.ok && r.line === 2 ? true : 'line ' + r.line + ' ' + r.error;
  } },
  { name: 'the decoder reads the SP-1\'s speaker trim off the wire', run: async () => {
    const w = D.CAPTURES.trim(), d = D.i2cDecode(w.scl, w.sda);
    return same(d.bytes, [0x30, 0x41, 0xF4]) && d.acks.every(Boolean) ? true : JSON.stringify(d);
  } },
  { name: 'a coupling capacitor measures 6 dB per octave', run: async () => {
    const m = D.measureSlope(x => D.onePoleHigh(x, D.hpCoef(D.SLOPE_FC)));
    return Math.abs(m.slope - 6.02) < 0.1 ? true : JSON.stringify(m);
  } },
];
