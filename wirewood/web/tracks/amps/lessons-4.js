// amps, chapter 4: going deep. Eight lessons: stability, intermodulation, damping, class D, noise, specifications, repair, a whole design.
import * as S from './sim.js';
import { tabled, need, ready, call, near, nice, trace as deg, logs, bars } from './run.js';
import { waves, safe } from './lessons-2.js';
const { PI, sqrt, abs, max, min } = Math;
const steps = (lo, hi, n) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));
const at = (x, y, title, ylabel, more = {}) => ({ kind: 'plot', title, xlabel: 'frequency, each step is 10 times', ylabel, series: [{ name: 'it', x: x.map(Math.log10), y }], ...more });
// a three-stage amplifier: 2 mA tail, capacitor in pF, output devices with poles at 2 and 10 MHz
export const loopOf = (pF, closed, more = {}) => ({ closed, a0: 1e5, p1: 0.0385 / (2 * PI * pF * 1e-12) / 1e5, p2: 2e6, p3: 1e7, ...more });
const F = logs(20, 20000, 60), spread = rout => { const l = F.map(f => S.level(f, rout)); return max(...l) - min(...l); };
const lc = v => ({ f4: S.dB(S.lcFilter(20000, { L: v.coil * 1e-6, C: v.capacitor * 1e-6, load: 4 })), f8: S.dB(S.lcFilter(20000, { L: v.coil * 1e-6, C: v.capacitor * 1e-6, load: 8 })), hf: S.dB(S.lcFilter(400000, { L: v.coil * 1e-6, C: v.capacitor * 1e-6, load: 4 })) });
const TOP = sqrt(2 * 71.4 * 8);
/** the capstone's inspector: true, or the first thing that is out of limits */
export function inspect(d) {
  const keys = ['rail', 'farads', 'perSide', 'sink', 'bias', 'top', 'bottom', 'cap'];
  if (!d || typeof d !== 'object') return 'amp should be an object with all the parts.';
  for (const k of keys) if (typeof d[k] !== 'number' || !(d[k] > 0)) return `amp.${k} should be a number above zero.`;
  const low = d.rail - TOP / 8 / PI / (100 * d.farads) - 3;
  if (low < TOP) return `Rail: after ripple and 3 V for the transistors, ${low.toFixed(1)} V is left. The music needs ${TOP.toFixed(1)}.`;
  if (d.rail > 50) return `Rail: ${nice(d.rail)} V works, but every extra volt becomes heat. Stay at 50 or below.`;
  if (d.farads > 0.05) return 'farads: more than 50000 uF per rail only makes the bursts worse.';
  const n = Math.floor(d.perSide), path = S.sine(1).map((s, k) => [d.rail - TOP * s, TOP / 4 * Math.sin(2 * PI * k / 256 + PI / 4) / n]).filter(([, i]) => i > 0);
  if (n < 1 || !path.every(([v, i]) => safe(v, i, 70))) return `perSide: with ${n} the load line of a 4 ohm, 45 degree speaker leaves the safe area.`;
  if (n > 4) return 'perSide: safe, but more than four is a waste here.';
  const idle = S.outputStage({ supply: d.rail, bias: d.bias, amp: 2 });
  if (idle.thd > 0.1) return `bias: at 2 V the bare output stage has ${nice(+idle.thd.toFixed(2))}% distortion. It should be below 0.1.`;
  if (idle.idle > 0.15) return `bias: ${(idle.idle * 1000).toFixed(0)} mA at rest is too much.`;
  const heat = 2 * d.rail ** 2 / (PI ** 2 * 8) + idle.idle * 2 * d.rail, hot = 30 + heat * d.sink + heat / (2 * n) * 0.4;
  if (hot > 70) return `sink: ${heat.toFixed(0)} W make the transistor cases ${hot.toFixed(0)} degrees. The limit is 70, with 30 in the cabinet. A smaller number is a bigger heatsink.`;
  if (d.sink < 0.2) return 'sink: that would be as big as a door. 0.2 C/W is the least.';
  const gain = (d.top + d.bottom) / d.bottom;
  if (gain < 22 || gain > 32) return `top and bottom: the gain is ${nice(gain)}. One volt rms at the input should give full power, so it must lie between 22 and 32.`;
  const m = S.margin(loopOf(d.cap, gain)), slew = 0.002 / (d.cap * 1e-12) / 1e6, want = 2 * PI * 20000 * TOP / 1e6;
  if (m.phase < 60) return `cap: the phase margin is ${m.phase.toFixed(0)} degrees, and should be 60 or more. A larger capacitor.`;
  if (slew < want) return `cap: the slew rate is ${slew.toFixed(1)} V/us, and 20 kHz at full power needs ${want.toFixed(1)}. A smaller capacitor.`;
  return true;
}
const DESIGN = { rail: 40, farads: 0.01, perSide: 3, sink: 0.6, bias: 1.22, top: 23000, bottom: 1000, cap: 300 };
const DESIGN_CODE = (d, note = '') => `let amp = {
  rail: ${d.rail},       // volts, plus and minus
  farads: ${d.farads},   // per rail
  perSide: ${d.perSide},     // output transistors
  sink: ${d.sink},      // C/W of the heatsink
  bias: ${d.bias},     // V between the bases
  top: ${d.top},     // feedback resistor
  bottom: ${d.bottom},   // and the one to ground
  cap: ${d.cap}        // pF, compensation
}
print('gain', (amp.top + amp.bottom) / amp.bottom)
${note}`;

export const four = [
  {
    id: 'loop', chapter: 'going deep', chapterNote: 'stability, distortion you can hear, real speakers, class D, noise, specifications, repair, and a complete design of your own',
    title: 'loop gain and stability', blurb: 'when the correction arrives too late', minutes: 16, bench: 'amp',
    steps: [
      {
        say: `<p>You steer against a drift. If you steer half a second too late, you make it worse. An amplifier has the same trouble: each stage needs a little time, and at a high enough frequency the correction comes back half a cycle late. Then it no longer subtracts, it <b>adds</b>.</p>`,
        quiz: { q: 'When does an amplifier with feedback oscillate?', options: ['whenever it has much feedback', 'when the loop still has a gain of 1 or more at the frequency where the correction is half a cycle (180 degrees) late', 'when the music is too loud', 'when the supply ripples'], answer: 1,
          why: 'Then every trip around the loop is as strong as the last, and nothing else is needed: it sings on its own, usually at hundreds of kilohertz. You don\'t hear that. You smell it, or the tweeter dies. The remedy is to bring the loop gain below 1 before the delay gets that long.',
          wrong: { 0: 'Lots of feedback at low frequencies is harmless. What counts is the place where it runs out.', 2: 'Loudness causes clipping.', 3: 'Ripple gives hum.' } },
      },
      {
        say: `<p>The capacitor in the voltage stage turns the phase by 90 degrees by itself. The output transistors add their part: a stage that is 3 dB down at <code>p</code> adds <code>atan(f / p)</code>. What is left up to 180 is the <b>phase margin</b>. 60 degrees is comfortable, 30 rings like a bell, 0 oscillates.</p>
<p><code>Math.atan</code> gives radians; times <code>180 / Math.PI</code> makes degrees.</p>`,
        task: 'Write <code>phaseLeft(f, p2, p3)</code>: 90 less the two angles, where <code>f</code> is the frequency at which the loop gain reaches 1.',
        code: `function phaseLeft(f, p2, p3) {
  let deg = 180 / Math.PI
  return 90
}

print('1 MHz:', phaseLeft(1e6, 2e6, 10e6))
print('3 MHz:', phaseLeft(3e6, 2e6, 10e6))
`,
        ...tabled('phaseLeft', [[1e6, 2e6, 1e7], [3e6, 2e6, 1e7], [5e5, 3e5, 1e7]], (f, a, b) => 90 - (Math.atan(f / a) + Math.atan(f / b)) * 180 / PI),
        hints: ['One angle: Math.atan(f / p2) * deg', 'return 90 - Math.atan(f / p2) * deg - Math.atan(f / p3) * deg'],
        solution: `function phaseLeft(f, p2, p3) {
  let deg = 180 / Math.PI
  let a = Math.atan(f / p2) * deg
  let b = Math.atan(f / p3) * deg
  return 90 - a - b
}

print('1 MHz:', phaseLeft(1e6, 2e6, 10e6))
print('3 MHz:', phaseLeft(3e6, 2e6, 10e6))
`,
      },
      {
        bench: 'dial',
        say: `<p>Choose the compensation capacitor. A step of voltage at the input shows what you have: a stable amplifier goes up and stays there, a nervous one overshoots and rings. The tail current is 2 mA, so the capacitor also sets the slew rate.</p>`,
        task: 'At least 60 degrees of margin, and still a slew rate of 5 V per microsecond.',
        knobs: [{ name: 'capacitor', min: 50, max: 600, step: 10, value: 80, unit: 'pF' }],
        model: v => { const o = loopOf(v.capacitor, 20); return { m: S.margin(o), s: S.step(o, 2), slew: 2000 / v.capacitor }; },
        read: s => [['phase margin', s.m.phase.toFixed(0) + ' degrees', s.m.phase < 60], ['loop ends at', (s.m.hz / 1e6).toFixed(2) + ' MHz'], ['slew', s.slew.toFixed(1) + ' V/us', s.slew < 5], ['overshoot', s.s.overshoot.toFixed(0) + ' %']],
        pics: s => [{ kind: 'plot', title: 'answer to a small step', xlabel: 'microseconds', ylabel: 'V', yr: [0, 2], series: [{ name: 'out', x: s.s.t, y: s.s.v }] }],
        check: s => (s.m.phase < 60 ? `${s.m.phase.toFixed(0)} degrees: it rings. More capacitance.` : s.slew >= 5 || 'Stable, but too slow for full power at 20 kHz.'),
        hints: ['Between 300 and 400 pF.', 'Try 370.'], solution: { capacitor: 370 },
      },
      {
        say: `<p>Now connect something. A loudspeaker cable or an electrostatic speaker is partly a capacitor. With the output resistance of the bare stage it makes one more delay inside the loop, at <code>1 / (2 * Math.PI * ohms * farads)</code>.</p>`,
        task: 'Write <code>loadPole(ohms, farads)</code>. Compare a cable with an electrostatic speaker, where the loop ends at 900 kHz.',
        code: `function pole(ohms, farads) {
  return 0
}

print('cable, 1 nF:', pole(0.5, 1e-9))
print('electrostatic, 1 uF:', pole(0.5, 1e-6))
`.replaceAll('pole(', 'loadPole('),
        ...tabled('loadPole', [[0.5, 1e-9], [0.5, 1e-6], [2, 1e-7]], (r, c) => 1 / (2 * PI * r * c)),
        draw: () => ({ kind: 'plot', title: 'the same amplifier: bare, and with 1 uF across it', xlabel: 'microseconds', ylabel: 'V', yr: [0, 2], series: [['bare', {}], ['1 uF', { p2: 318000 }]].map(([name, more]) => { const s = S.step(loopOf(370, 20, more), 6); return { name, x: s.t, y: s.v }; }) }),
        hints: ['It is the corner formula of every RC filter.', 'return 1 / (2 * Math.PI * ohms * farads)'],
        solution: `function loadPole(ohms, farads) {
  return 1 / (2 * Math.PI * ohms * farads)
}

print('cable, 1 nF:', loadPole(0.5, 1e-9))
print('electrostatic, 1 uF:', loadPole(0.5, 1e-6))
`,
      },
      {
        say: `<p>The cable's delay lies at 318 MHz: nobody cares. The electrostatic speaker's lies at 318 kHz, right inside the loop, and the amplifier rings.</p>
<p>Two small parts at the output of nearly every transistor amplifier help. A coil of a few microhenries in series, which is nothing at 20 kHz and a wall at 1 MHz. And a <b>Zobel network</b>, about 10 ohms and 100 nF to ground, which gives the stage a load at high frequencies when the speaker's coil has stopped being one.</p>`,
        quiz: { q: 'Someone "improves" an old amplifier with much faster output transistors and leaves the rest alone. What should they check?', options: ['nothing, faster is safer', 'the output with an oscilloscope, on a square wave, with and without a capacitive load', 'only the volume', 'the color code of the wires'], answer: 1,
          why: 'Faster parts often add margin, but they can also start to oscillate by themselves on long wires, at many megahertz. After any change inside the loop you look. A multimeter won\'t show it; the first sign may be a heatsink that is warm for no reason.',
          wrong: { 0: 'Often true, not always, and the price of being wrong is a tweeter.', 2: 'The volume would be the same.', 3: 'No.' } },
      },
    ],
    outro: '<p>Feedback isn\'t a matter of belief. It has a budget, and you just balanced one.</p>',
  },
  {
    id: 'imd', title: 'intermodulation, and what you can hear', blurb: 'two notes in, more than two out', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>Music is never one sine. Send two notes through a bent amplifier and it adds notes that belong to neither: the sums and differences. A ring modulator does it on purpose. In an amplifier it is called <b>intermodulation</b>, and it is worse than harmonics because it isn't in tune with anything.</p>
<p>A square bend makes <code>f2 - f1</code>. A cubic bend makes <code>2 * f1 - f2</code> and <code>2 * f2 - f1</code>, right beside the notes.</p>`,
        task: 'Write <code>extra(f1, f2)</code>, which returns these three in this order in an array.',
        code: `function extra(f1, f2) {
  return [f1 + f2, 0, 0]
}

print('19k and 20k:', extra(19000, 20000))
print('a and c sharp:', extra(440, 554))
`,
        check: r => { const no = ready(r, 'extra'); if (no) return no; for (const [a, b] of [[19000, 20000], [440, 554]]) { const g = call(r, 'extra', a, b), w = [b - a, 2 * a - b, 2 * b - a]; if (!Array.isArray(g)) return 'extra should return an array of three numbers.'; const k = w.findIndex((x, i) => !near(g[i], x)); if (k >= 0) return `For ${a} and ${b}, number ${k + 1} is ${nice(g[k])} and should be ${w[k]}.`; } return true; },
        hints: ['The difference first: f2 - f1.', 'return [f2 - f1, 2 * f1 - f2, 2 * f2 - f1]'],
        solution: `function extra(f1, f2) {
  return [f2 - f1, 2 * f1 - f2, 2 * f2 - f1]
}

print('19k and 20k:', extra(19000, 20000))
print('a and c sharp:', extra(440, 554))
`,
      },
      {
        say: `<p>Two tones most adults hardly hear, 19 and 20 kHz, and out comes one at 1 kHz, where the ear is keen. This is a real test, used by laboratories, and it shows bends in the treble that a harmonic test can't: the harmonics of 19 kHz lie above hearing and above many meters.</p>
<p><code>twoTone(f, f1, f2, a1, a2, ask)</code> sends two tones through your function <code>f</code> and measures the levels at the frequencies in the array <code>ask</code>.</p>`,
        task: 'Write <code>imd(f)</code>: the level at 1000 Hz in percent of one of the tones, for 19 and 20 kHz with an amplitude of 1 each.',
        code: `function square(v) { return v + 0.02 * v * v }
function cube(v) { return v + 0.02 * v * v * v }

function imd(f) {
  let found = twoTone(f, 19000, 20000, 1, 1, [19000])
  return 100 * found[0]
}

print('square:', imd(square), '%')
print('cube:', imd(cube), '%')
`,
        check: r => { const no = ready(r, 'imd'); if (no) return no; for (const k of [0.02, 0.05]) { const g = call(r, 'imd', v => v + k * v * v); if (!near(g, 100 * k, 0.02)) return `For v + ${k} * v * v it gives ${nice(g)}%, and there should be ${nice(100 * k)}%. Which frequency do you ask for?`; } return true; },
        hints: ['The last argument says which frequencies to measure.', 'Ask for [1000].'],
        solution: `function square(v) { return v + 0.02 * v * v }
function cube(v) { return v + 0.02 * v * v * v }

function imd(f) {
  let found = twoTone(f, 19000, 20000, 1, 1, [1000])
  return 100 * found[0]
}

print('square:', imd(square), '%')
print('cube:', imd(cube), '%')
`,
      },
      {
        say: `<p>The cubic bend shows nothing at 1 kHz, because its products sit at 18 and 21 kHz. One number never tells the whole story.</p>
<p>In 1950 D. E. L. Shorter of the BBC suggested counting high harmonics more: harmonic number <code>n</code> multiplied by <code>n * n / 4</code>. The second then counts once, the third 2.25 times, the ninth 20 times. It never became a standard, but it agrees better with ears than plain THD.</p>`,
        task: 'Write <code>weighted(list)</code>. The list holds percentages, starting with the second harmonic. Multiply each by its weight, square, add, and take the root.',
        code: `function weighted(list) {
  let sum = 0
  for (let i = 0; i < list.length; i++) {
    let n = i + 1
    sum = sum + (list[i] * n * n / 4) ** 2
  }
  return Math.sqrt(sum)
}

print('single triode:', weighted([1, 0.1, 0, 0]))
print('crossover:', weighted([0, 0.6, 0, 0.6, 0, 0.5]))
`,
        ...tabled('weighted', [[[1, 0.1, 0, 0]], [[0, 0.6, 0, 0.6, 0, 0.5]], [[1]]], l => sqrt(l.reduce((a, p, i) => a + (p * (i + 2) ** 2 / 4) ** 2, 0)), { hint: () => 'Which harmonic is the first in the list?' }),
        hints: ['list[0] is the second harmonic, so n should be 2 there.', 'let n = i + 2'],
        solution: `function weighted(list) {
  let sum = 0
  for (let i = 0; i < list.length; i++) {
    let n = i + 2
    sum = sum + (list[i] * n * n / 4) ** 2
  }
  return Math.sqrt(sum)
}

print('single triode:', weighted([1, 0.1, 0, 0]))
print('crossover:', weighted([0, 0.6, 0, 0.6, 0, 0.5]))
`,
      },
      {
        say: `<p>Both have about 1% THD. Weighted, the second comes out seven times worse.</p>
<p>Where does hearing stop? It depends on level, music and listener. As rough figures: 1% of pure second harmonic in music goes unnoticed by most people, a few tenths of a percent of high harmonics can be heard in the right passage, and products below about -80 dB (0.01%) of the signal are very hard to demonstrate in a blind test.</p>`,
        quiz: { q: 'Amplifier A has 0.0005% distortion, amplifier B 0.005%. Both into your speakers, at your level. What will you hear?', options: ['A is ten times cleaner, and that is obvious', 'in all likelihood no difference from distortion: both are far below what speakers and ears add themselves', 'B sounds warmer', 'A sounds cold and clinical'], answer: 1,
          why: 'Loudspeakers often have tenths of a percent, more in the bass. Low numbers are good engineering and worth respect, but past a point they are no reason to buy. Look at power, noise, output resistance and reliability instead.',
          wrong: { 0: 'Ten times nothing is still nothing you can hear.', 2: 'Warmth would need a frequency response that differs, or a hundred times more second harmonic.', 3: 'That is a word for expectations.' } },
      },
    ],
    outro: '<p>You can now read a distortion figure and ask the right question: which harmonics, at what level?</p>',
  },
  {
    id: 'damping', title: 'damping and real speakers', blurb: 'the output resistance, where it matters and where it doesn\'t', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>Every amplifier has some <b>output resistance</b>. The <b>damping factor</b> is the speaker's 8 ohms divided by it. Transistor amplifiers with feedback reach hundreds, tube amplifiers with feedback perhaps 5 to 20, single-ended triodes without it 2 to 4.</p>
<p>The speaker's impedance isn't constant: at its resonance it can be 50 ohms, elsewhere 6. Together with the output resistance it is a divider that changes with the frequency.</p>`,
        bench: 'dial', task: 'How large may the output resistance be if this speaker\'s response should change by no more than 0.5 dB from 20 Hz to 20 kHz? Find the largest step that still holds.',
        knobs: [{ name: 'output', min: 0, max: 4, step: 0.1, value: 3, unit: 'ohm' }], model: v => ({ s: spread(v.output) }),
        read: s => [['change', s.s.toFixed(2) + ' dB', s.s > 0.5], ['damping factor', s.v.output ? (8 / s.v.output).toFixed(0) : 'endless']],
        pics: s => [at(F, F.map(f => S.speaker(f).ohms), 'impedance of the speaker', 'ohm', { h: 150, yr: [0, 60] }), at(F, F.map(f => S.level(f, s.v.output)), 'level at the speaker', 'dB', { h: 150, yr: [-5, 0.5] })],
        check: s => (s.s > 0.5 ? `It changes by ${s.s.toFixed(1)} dB.` : spread(s.v.output + 0.1) > 0.5 || 'It holds. A bit more would hold too: go on.'),
        hints: ['Below 1 ohm.', '0.3 ohm.'], solution: { output: 0.3 },
      },
      {
        say: `<p>With 3 ohms the response follows the impedance curve by 3 dB. That is an equalizer nobody asked for, different with every speaker, and it explains much of what people call the sound of an amplifier.</p>
<p>Now the myth side. The cone is braked by the current its own coil makes. That current flows through the coil's <b>own</b> wire, 6 ohms here, the cable, and the amplifier.</p>`,
        task: 'Write <code>brake(coil, cable, amp)</code>: the total resistance in the way. Print it for damping factors of 100 and 1000.',
        code: `function brake(coil, cable, amp) {
  return amp
}

print('factor 100:', brake(6, 0.1, 8 / 100))
print('factor 1000:', brake(6, 0.1, 8 / 1000))
print('tube, factor 3:', brake(6, 0.1, 8 / 3))
`,
        ...tabled('brake', [[6, 0.1, 0.08], [6, 0.1, 0.008], [6, 0.1, 2.67]], (a, b, c) => a + b + c, { tol: 0.002 }),
        hints: ['They are in series.', 'return coil + cable + amp'],
        solution: `function brake(coil, cable, amp) {
  return coil + cable + amp
}

print('factor 100:', brake(6, 0.1, 8 / 100))
print('factor 1000:', brake(6, 0.1, 8 / 1000))
print('tube, factor 3:', brake(6, 0.1, 8 / 3))
`,
      },
      {
        say: `<p>6.18 against 6.11: one percent. A damping factor above 50 or so changes nothing in the bass, but one of 3 does.</p>
<p>How much? The speaker's electrical Q grows with the resistance: <code>qes * (coil + amp) / coil</code>. Side by side with the mechanical Q it gives the total. Around 0.7 the bass is even; above 1 it booms.</p>`,
        task: 'Write <code>totalQ(qms, qes, coil, amp)</code>: first the raised electrical Q, then the two combined as <code>a * b / (a + b)</code>.',
        code: `function totalQ(qms, qes, coil, amp) {
  let e = qes
  return qms * e / (qms + e)
}

print('transistor:', totalQ(4, 0.8, 6, 0.05))
print('single triode:', totalQ(4, 0.8, 6, 3))
`,
        ...tabled('totalQ', [[4, 0.8, 6, 0.05], [4, 0.8, 6, 3], [3, 0.5, 6, 6]], (m, q, r, a) => { const e = q * (r + a) / r; return m * e / (m + e); }),
        hints: ['Only e is unfinished.', 'let e = qes * (coil + amp) / coil'],
        solution: `function totalQ(qms, qes, coil, amp) {
  let e = qes * (coil + amp) / coil
  return qms * e / (qms + e)
}

print('transistor:', totalQ(4, 0.8, 6, 0.05))
print('single triode:', totalQ(4, 0.8, 6, 3))
`,
      },
      {
        say: `<p>From 0.67 to 0.92: more bass around the resonance, and looser. On a small dry speaker that can even please.</p>`,
        quiz: { q: 'Two metres of thin cable add 0.05 ohms. The seller of a thick one promises "a tighter grip on the bass". Your speaker has a 6 ohm coil. What do you answer?', options: ['true: the damping factor falls from 1000 to 140', 'the damping factor does fall, but the brake changes from 6.01 to 6.06 ohms, which nobody can hear', 'thin cable has more bass', 'cables have no resistance'], answer: 1,
          why: 'Both the figure and the conclusion can be checked in a line of arithmetic. For long runs and low impedances thickness does count: keep the cable below a few percent of the speaker\'s lowest impedance, and spend the rest on records.',
          wrong: { 0: 'The number is right, and it means nothing here, because the coil itself is in the way.', 2: 'It has a tiny bit less of everything.', 3: 'They have, just very little.' } },
      },
    ],
    outro: '<p>Output resistance is one of the few amplifier numbers you can truly hear. But only on the low side of fifty.</p>',
  },
  {
    id: 'classd', title: 'class D up close', blurb: 'pulses, a coil, and the nanoseconds in between', minutes: 15, bench: 'amp',
    steps: [
      {
        say: `<p>In chapter 1 you met class D: two switches between the rails, hundreds of thousands of times a second, and the music is in the width of the pulses. The average of the pulses is the signal.</p>`,
        task: 'Write <code>duty(v, rail)</code>: the share of the time the upper switch must be on for an average of <code>v</code> volts, between -rail and +rail. 0 V is one half.',
        code: `function duty(v, rail) {
  return v / rail
}

print(duty(0, 30), duty(15, 30), duty(-30, 30))
`,
        ...tabled('duty', [[0, 30], [15, 30], [-30, 30], [30, 30]], (v, r) => 0.5 + v / (2 * r)),
        draw: () => { const o = S.classD({ hz: 20000 }), x = o.out.map((_, i) => i * 360 / o.out.length); return waves('20 kHz, made of 400 kHz pulses', [{ name: 'pulses', x, y: o.pulses, as: 'step', dash: true }, { name: 'after the filter', x, y: o.out }]); },
        hints: ['Full plus is 1, zero is 0.5, full minus is 0.', 'return 0.5 + v / (2 * rail)'],
        solution: `function duty(v, rail) {
  return 0.5 + v / (2 * rail)
}

print(duty(0, 30), duty(15, 30), duty(-30, 30))
`,
      },
      {
        bench: 'dial',
        say: `<p>A coil and a capacitor smooth the pulses. The filter must let 20 kHz pass and stop 400 kHz, and it only behaves for the load it was made for: with a higher impedance the treble rises.</p>`,
        task: 'At 20 kHz stay within 1.5 dB for both 4 and 8 ohms, and get the switching at least 35 dB down.',
        knobs: [{ name: 'coil', min: 1, max: 40, step: 1, value: 4, unit: 'uH' }, { name: 'capacitor', min: 0.1, max: 3, step: 0.1, value: 0.3, unit: 'uF' }], model: lc,
        read: s => [['20 kHz, 4 ohm', s.f4.toFixed(1) + ' dB', abs(s.f4) > 1.5], ['20 kHz, 8 ohm', s.f8.toFixed(1) + ' dB', abs(s.f8) > 1.5], ['400 kHz', s.hf.toFixed(0) + ' dB', s.hf > -35]],
        pics: s => { const x = logs(1000, 1e6, 70); return [{ kind: 'plot', title: 'the filter', xlabel: 'frequency, each step is 10 times', ylabel: 'dB', yr: [-50, 15], series: [4, 8].map(load => ({ name: load + ' ohm', x: x.map(Math.log10), y: x.map(f => S.dB(S.lcFilter(f, { L: s.v.coil * 1e-6, C: s.v.capacitor * 1e-6, load }))) })), marks: [{ x: Math.log10(20000), name: '20 kHz' }, { x: Math.log10(400000), name: '400 kHz' }] }]; },
        check: s => (s.hf > -35 ? 'Too much of the switching gets through: more coil or more capacitor.' : (abs(s.f4) <= 1.5 && abs(s.f8) <= 1.5) || 'The treble isn\'t flat enough with one of the two loads.'),
        hints: ['The chip makers use 10 uH at 4 ohms.', '10 uH and 1 uF.'], solution: { coil: 10, capacitor: 1 },
      },
      {
        say: `<p>If both switches were on at once, the rails would be shorted. So there is a pause between them, the <b>dead time</b>. In the pause the coil's current decides where the output goes, and that bends the wave, just like the notch in class B.</p>`,
        task: 'Write <code>bent(ns)</code>: the distortion of <code>classD({ dead: ... })</code> for a dead time in <b>nano</b>seconds. The simulator wants seconds.',
        code: `function bent(ns) {
  return classD({ dead: ns }).thd
}

for (let ns of [0, 10, 40]) print(ns, 'ns:', bent(ns), '%')
`,
        ...tabled('bent', [0, 20, 40], ns => S.classD({ dead: ns * 1e-9 }).thd, { hint: () => 'A nanosecond is 1e-9 seconds.' }),
        hints: ['Multiply by 1e-9.', 'return classD({ dead: ns * 1e-9 }).thd'],
        solution: `function bent(ns) {
  return classD({ dead: ns * 1e-9 }).thd
}

for (let ns of [0, 10, 40]) print(ns, 'ns:', bent(ns), '%')
`,
      },
      {
        say: `<p>Even at 0 ns there is some left, from the coarse steps of this open model. Real amplifiers use feedback to push it down.</p>
<p>And the heat? A closed switch loses <code>i * i * r</code>. Each change-over costs a moment with volts and amps together: <code>volts * i * seconds * hz</code> in total.</p>`,
        task: 'Write <code>lost(i, r, volts, seconds, hz)</code>, the sum of the two.',
        code: `function lost(i, r, volts, seconds, hz) {
  return i * r
}

print('400 kHz:', lost(5, 0.05, 60, 10e-9, 400000), 'W')
print('2 MHz:', lost(5, 0.05, 60, 10e-9, 2e6), 'W')
`,
        ...tabled('lost', [[5, 0.05, 60, 1e-8, 4e5], [5, 0.05, 60, 1e-8, 2e6], [2, 0.2, 40, 2e-8, 4e5]], (i, r, v, s, f) => i * i * r + v * i * s * f),
        hints: ['Two terms with a plus between them.', 'return i * i * r + volts * i * seconds * hz'],
        solution: `function lost(i, r, volts, seconds, hz) {
  return i * i * r + volts * i * seconds * hz
}

print('400 kHz:', lost(5, 0.05, 60, 10e-9, 400000), 'W')
print('2 MHz:', lost(5, 0.05, 60, 10e-9, 2e6), 'W')
`,
      },
      {
        say: `<p>Two and a half watts lost while moving 5 amps. A class AB stage would lose ten times that. Faster switching makes the filter's job easier and the heat worse.</p>`,
        quiz: { q: 'Two class D amplifiers use the same chip. In one the feedback is taken before the output filter, in the other after it. What difference do you expect?', options: ['none, a filter is only two parts', 'the second has a lower output resistance in the treble and a response that hardly depends on the speaker', 'the first has more bass', 'the second wastes twice the power'], answer: 1,
          why: 'Whatever lies inside the loop gets corrected. Early class D had the filter outside, and its treble changed with every speaker: part of its bad name comes from there. Good modern ones measure as well as any class AB amplifier.',
          wrong: { 0: 'You just saw those two parts change the treble by a decibel or more.', 2: 'The filter does nothing in the bass.', 3: 'The losses are practically the same.' } },
      },
    ],
    outro: '<p>Small, cool and clean. The rest is prejudice, or a badly placed filter.</p>',
  },
  {
    id: 'noise', title: 'noise, hum and grounding', blurb: 'hiss has a formula, hum has an address', minutes: 14, bench: 'amp',
    steps: [
      {
        say: `<p>Every resistor hisses, by itself, because its electrons are warm. The voltage is <code>Math.sqrt(4 * k * T * ohms * band)</code>, where <code>k</code> is 1.38e-23, <code>T</code> the temperature in kelvin (298 at 25 degrees) and <code>band</code> the width of the range you listen to, 20000 Hz.</p>`,
        task: 'Write <code>hissOf(ohms)</code> in <b>micro</b>volts.',
        code: `function hissOf(ohms) {
  let k = 1.38e-23
  return Math.sqrt(4 * k * 298 * ohms)
}

print('1k:', hissOf(1000), 'uV')
print('100k:', hissOf(100000), 'uV')
`,
        ...tabled('hissOf', [1000, 100000, 47], o => S.hiss(o) * 1e6),
        hints: ['The band is missing, and the microvolts.', 'return Math.sqrt(4 * k * 298 * ohms * 20000) * 1e6'],
        solution: `function hissOf(ohms) {
  let k = 1.38e-23
  return Math.sqrt(4 * k * 298 * ohms * 20000) * 1e6
}

print('1k:', hissOf(1000), 'uV')
print('100k:', hissOf(100000), 'uV')
`,
      },
      {
        say: `<p>A hundred times the resistance, ten times the hiss. So feedback resistors in a good input stage are small: 1k to ground rather than 100k.</p>
<p>Several noises that have nothing to do with each other add as powers: square them, add, take the root.</p>`,
        task: 'Write <code>together(list)</code>, and then <code>ratioDb(signal, list)</code>: how many dB the signal stands above the sum. <code>dB(ratio)</code> is there for you.',
        code: `function together(list) {
  let sum = 0
  for (let n of list) sum = sum + n
  return sum
}

function ratioDb(signal, list) {
  return 0
}

print(together([3, 4, 1]))
print(ratioDb(2.83, [40e-6, 25e-6, 60e-6]), 'dB')
`,
        ...tabled('together', [[[3, 4]], [[3, 4, 1]], [[1, 1, 1, 1]]], l => sqrt(l.reduce((a, b) => a + b * b, 0)), { more: r => { const no = ready(r, 'ratioDb'); if (no) return no; const g = call(r, 'ratioDb', 2.83, [40e-6, 25e-6, 60e-6]), w = S.dB(2.83 / sqrt(1600 + 625 + 3600) * 1e6); return near(g, w, 0.005) || `together is right. ratioDb gave ${nice(g)}; it should be ${nice(w)}.`; } }),
        hints: ['sum = sum + n * n, and Math.sqrt at the end.', 'return dB(signal / together(list))'],
        solution: `function together(list) {
  let sum = 0
  for (let n of list) sum = sum + n * n
  return Math.sqrt(sum)
}

function ratioDb(signal, list) {
  return dB(signal / together(list))
}

print(together([3, 4, 1]))
print(ratioDb(2.83, [40e-6, 25e-6, 60e-6]), 'dB')
`,
      },
      {
        say: `<p>3, 4 and 1 give 5.1: the largest one rules. Work on that, and leave the small ones alone.</p>
<p>Hum is another story. The capacitors of the supply are filled in bursts of 15 A. If that current shares a piece of wire with the input's ground, the wire's few milliohms put a voltage in series with the music, and the amplifier can't tell the two apart.</p>`,
        task: 'Write <code>hum(amps, ohms, gain)</code>: the volts at the speaker. The first wiring shares 10 milliohms; the second meets at one point only (a <b>star</b>), with 0.01 milliohms in common.',
        code: `function hum(amps, ohms, gain) {
  return amps * ohms
}

print('shared wire:', hum(15, 0.01, 25), 'V')
print('star:', hum(15, 0.00001, 25), 'V')
`,
        ...tabled('hum', [[15, 0.01, 25], [15, 1e-5, 25], [2, 0.05, 10]], (a, b, c) => a * b * c),
        hints: ['The amplifier multiplies it, like everything at its input.', 'return amps * ohms * gain'],
        solution: `function hum(amps, ohms, gain) {
  return amps * ohms * gain
}

print('shared wire:', hum(15, 0.01, 25), 'V')
print('star:', hum(15, 0.00001, 25), 'V')
`,
      },
      {
        say: `<p>3.75 V of spiky buzz against 4 millivolts, from one badly chosen screw. The bursts come 100 times a second, so this buzz is at 100 Hz (120 in 60 Hz countries) with many harmonics. A field from the transformer or a loop between two devices sounds at 50 or 60: softer and lower. So the pitch tells you where to look.</p>
<p class="amps-danger">A ground loop between two devices is broken in the <b>signal</b> path: a balanced connection, a line transformer, both plugs in one outlet. <b>Never by removing the protective earth.</b> That wire is there so a fault trips the fuse and doesn't pass through you.</p>`,
        quiz: { q: 'It hums. With the input shorted by a shorting plug it stops. Where is the hum coming from?', options: ['the power supply of the amplifier', 'from what was connected: the cable, the source, or the loop between source and amplifier', 'the speakers', 'the output transistors'], answer: 1,
          why: 'With the input shorted you only hear the amplifier itself, and it is quiet. One plug has cut the search in half. Work backwards like this from the speaker to the source, one stage at a time.',
          wrong: { 0: 'Then it would still hum with the plug in.', 2: 'They only play what they get.', 3: 'They would hum with the plug in as well.' } },
      },
    ],
    outro: '<p>Hiss is physics, hum is wiring. The second one you can fix.</p>',
  },
  {
    id: 'specs', title: 'reading a specification', blurb: 'what the leaflet says, and what it leaves out', minutes: 13, bench: 'amp',
    steps: [
      {
        say: `<p>Two leaflets, both made up here, both truthful. Read them as an engineer would.</p>`,
        fig: { kind: 'table', title: 'made-up examples', columns: ['', 'first', 'second'], rows: [['power', '200 W', '2 x 70 W, 8 ohm, both driven'], ['measured at', '1 kHz, 10% THD, 4 ohm, one channel', '20 Hz to 20 kHz, below 0.05% THD'], ['noise', '110 dB', '96 dB, unweighted, against 1 W'], ['damping factor', 'over 1000', '150 at 1 kHz']] },
        quiz: { q: 'Which amplifier would you rather connect to a pair of 8 ohm speakers?', options: ['the first: nearly three times the power', 'the second: its 70 W are clean, for both channels at once and over the whole range; the first might do about the same or less that way', 'it makes no difference', 'the one with the higher damping factor'], answer: 1,
          why: '10% distortion is hard clipping, which adds some 25% to the watts. 4 ohms nearly doubles them against 8. One channel has the whole supply to itself. Take all that away and 200 becomes something like 70. The noise figure of the first doesn\'t say against what; against full power it looks some 20 dB better than against 1 W.',
          wrong: { 0: 'Those 200 W exist for one channel, clipping, at one frequency.', 2: 'The second one has told you what you need to know.', 3: 'Above fifty it changes nothing, as you calculated.' } },
      },
      {
        say: `<p>How much louder is 200 W than 70? For power it is <code>10 * Math.log10(a / b)</code>.</p>`,
        task: 'Write <code>louder(a, b)</code> in dB, and then <code>wattsFor(db, b)</code>, the power that is so many dB above b.',
        code: `function louder(a, b) {
  return a / b
}

function wattsFor(db, b) {
  return b * db
}

print('200 W against 70 W:', louder(200, 70), 'dB')
print('10 dB above 70 W:', wattsFor(10, 70), 'W')
`,
        ...tabled('louder', [[200, 70], [100, 50], [10, 100]], (a, b) => 10 * Math.log10(a / b), { more: r => { const no = ready(r, 'wattsFor'); return no || near(call(r, 'wattsFor', 10, 70), 700) || 'louder is right. For wattsFor: 10 dB is ten times the power, 20 dB a hundred times.'; } }),
        hints: ['return 10 * Math.log10(a / b)', 'return b * 10 ** (db / 10)'],
        solution: `function louder(a, b) {
  return 10 * Math.log10(a / b)
}

function wattsFor(db, b) {
  return b * 10 ** (db / 10)
}

print('200 W against 70 W:', louder(200, 70), 'dB')
print('10 dB above 70 W:', wattsFor(10, 70), 'W')
`,
      },
      {
        say: `<p>Reviews like one number, <b>SINAD</b>: how many dB the signal stands above everything else, noise and distortion together. In percent it is <code>100 * 10 ** (-sinad / 20)</code>.</p>
<p>It depends on the level. Noise stays, the signal shrinks: at a low volume the percentage is all noise.</p>`,
        task: 'Write <code>thdn(thdPercent, noiseVolts, outVolts)</code>: turn the noise into a percentage of the output, and add the two as squares under a root.',
        code: `function thdn(thdPercent, noiseVolts, outVolts) {
  let noisePercent = noiseVolts / outVolts
  return thdPercent + noisePercent
}

print('70 W:', thdn(0.005, 100e-6, 23.7), '%')
print('0.1 W:', thdn(0.005, 100e-6, 0.894), '%')
`,
        ...tabled('thdn', [[0.005, 1e-4, 23.7], [0.005, 1e-4, 0.894], [3, 0.04, 1]], (t, n, o) => Math.hypot(t, 100 * n / o)),
        draw: r => { const x = logs(0.01, 70, 30); return { kind: 'plot', title: 'your amplifier against power', xlabel: 'watts into 8 ohm, each step is 10 times', ylabel: '%', series: [{ name: 'THD+N', x: x.map(Math.log10), y: x.map(w => call(r, 'thdn', 0.005, 1e-4, sqrt(w * 8))) }] }; },
        hints: ['Percent means times 100.', 'return Math.sqrt(thdPercent ** 2 + noisePercent ** 2)'],
        solution: `function thdn(thdPercent, noiseVolts, outVolts) {
  let noisePercent = 100 * noiseVolts / outVolts
  return Math.sqrt(thdPercent ** 2 + noisePercent ** 2)
}

print('70 W:', thdn(0.005, 100e-6, 23.7), '%')
print('0.1 W:', thdn(0.005, 100e-6, 0.894), '%')
`,
      },
      {
        say: `<p>The curve falls as the power rises, until the amplifier clips. When you see such a graph in a test, the falling part is noise, the flat bottom is distortion, and the wall at the right is the rail.</p>
<p>Is 100 microvolts of noise audible? With a 90 dB speaker (at 2.83 V) it makes about 1 dB SPL at one metre. A quiet room has 25 to 30. With a 110 dB horn it makes 21, and with your ear at the horn you hear it.</p>`,
        quiz: { q: 'You own 105 dB horns and listen at low volume. Which line in the leaflet do you read first?', options: ['the maximum power', 'the noise in microvolts at the output, or the ratio against 1 W', 'the slew rate', 'distortion at full power'], answer: 1,
          why: 'You will rarely use more than a watt, so power and full-power distortion hardly concern you, and hiss does. With 84 dB speakers in a big room the order turns around. A specification is only good or bad for a purpose.',
          wrong: { 0: 'One watt already gives 105 dB at a metre.', 2: 'At those levels every amplifier is fast enough.', 3: 'You will never be there.' } },
      },
    ],
    outro: '<p>Ask of every number: into what, at what frequency, at what level, against what?</p>',
  },
  {
    id: 'repair', title: 'repairing by reasoning', blurb: 'old gear, a few measurements, and logic', minutes: 15, bench: 'amp',
    steps: [
      {
        say: `<p>An amplifier from 1978 stands on the table: free, heavy, "worked last time". It is tempting to plug it in.</p>`,
        quiz: { q: 'What is the best first step?', options: ['plug it in and see', 'leave it unplugged: look and smell inside for burns, leaks and a wrong fuse, check that the capacitors are empty, then measure the output transistors for shorts', 'replace all capacitors at once', 'spray contact cleaner everywhere'], answer: 1,
          why: 'Most catastrophic faults, a shorted transistor or a bulging capacitor, can be found cold, without any danger beyond the stored charge. Only then comes the first switch-on, through a dim-bulb tester, without a speaker, and with somebody experienced beside you as long as this is new to you.',
          wrong: { 0: 'If one transistor is shorted, this kills its neighbours.', 2: 'If it still doesn\'t work, you won\'t know whether the fault is old or yours.', 3: 'Cleaner belongs in scratchy knobs, later, and in small amounts.' } },
      },
      {
        say: `<p>Faults have signatures. Write the reasoning down as a program. It gets readings taken by an experienced person: <code>rail</code> (volts, 40 expected), <code>out</code> (DC at the output, 0 expected) and <code>idle</code> (millivolts over an emitter resistor, 15 to 25 expected).</p>`,
        task: 'Write <code>diagnose(rail, out, idle)</code>. In this order: rail below 20: <code>"supply"</code>. Output more than 1 V away from 0 in <b>either</b> direction: <code>"output"</code>. Idle above 50: <code>"bias"</code>. Idle below 3: <code>"cold"</code>. Otherwise <code>"fine"</code>.',
        code: `function diagnose(rail, out, idle) {
  if (rail < 20) return 'supply'
  if (out > 1) return 'output'
  if (idle > 50) return 'bias'
  return 'fine'
}

print(diagnose(40, 0.02, 20))
print(diagnose(40, -38, 0))
`,
        ...tabled('diagnose', [[3, 0, 0], [40, 38, 0], [40, -38, 0], [40, 0.02, 90], [40, 0.02, 0], [40, 0.02, 20]], (r, o, i) => (r < 20 ? 'supply' : abs(o) > 1 ? 'output' : i > 50 ? 'bias' : i < 3 ? 'cold' : 'fine')),
        hints: ['Math.abs takes away the sign.', "if (Math.abs(out) > 1) return 'output', and add if (idle < 3) return 'cold'"],
        solution: `function diagnose(rail, out, idle) {
  if (rail < 20) return 'supply'
  if (Math.abs(out) > 1) return 'output'
  if (idle > 50) return 'bias'
  if (idle < 3) return 'cold'
  return 'fine'
}

print(diagnose(40, 0.02, 20))
print(diagnose(40, -38, 0))
`,
      },
      {
        say: `<p>"cold" is the amplifier that sounds thin when quiet: no idle current, so the crossover notch. "output" is the one that must never meet a speaker.</p>
<p>Now a hum at 100 Hz. Electrolytic capacitors dry out with age and warmth. You can calculate from the ripple what is left of one.</p>`,
        task: 'Write <code>leftOver(amps, ripple)</code>: the farads that explain this ripple (turn around <code>ripple = amps / (100 * farads)</code>). And <code>tired(printed, amps, ripple)</code>: true when less than 70% of the printed value is left.',
        code: `function leftOver(amps, ripple) {
  return amps * ripple
}

function tired(printed, amps, ripple) {
  return false
}

print(leftOver(1.5, 4.2) * 1e6, 'uF')
print(tired(0.01, 1.5, 4.2))
`,
        ...tabled('leftOver', [[1.5, 4.2], [1.5, 1.5], [3, 6]], (a, r) => a / (100 * r), { more: r => { const no = ready(r, 'tired'); if (no) return no; return call(r, 'tired', 0.01, 1.5, 4.2) !== true ? 'leftOver is right. A 10000 uF capacitor with 3571 left is tired.' : call(r, 'tired', 0.01, 1.5, 1.6) === false || 'tired(0.01, 1.5, 1.6) should be false: 94% is left.'; } }),
        hints: ['farads = amps / (100 * ripple)', 'return leftOver(amps, ripple) < 0.7 * printed'],
        solution: `function leftOver(amps, ripple) {
  return amps / (100 * ripple)
}

function tired(printed, amps, ripple) {
  return leftOver(amps, ripple) < 0.7 * printed
}

print(leftOver(1.5, 4.2) * 1e6, 'uF')
print(tired(0.01, 1.5, 4.2))
`,
      },
      {
        say: `<p>Stereo is a gift to the repairer: the healthy channel is the reference for the sick one, point by point.</p>`,
        quiz: { q: 'The left channel crackles. You swap left and right at the input of the power amplifier, and now the right speaker crackles. Where is the fault?', options: ['in the left power amplifier', 'before the power amplifier: source, cable, or preamp', 'in the left speaker', 'in the right speaker'], answer: 1,
          why: 'The crackle moved with the signal, so it was in the signal. Had it stayed on the left, the next swap would be the speakers, with the amplifier switched off. Two swaps find the box, without opening any.',
          wrong: { 0: 'The left power amplifier now plays the other signal, and is quiet.', 2: 'The left speaker is quiet now.', 3: 'It was quiet before the swap.' } },
      },
      {
        say: `<p>What to replace in a well-kept old amplifier? Supply capacitors that have lost value, trimmers in the bias, dirty switches, and relays with burnt contacts. The transistors and transformers usually outlive us. In tube amplifiers add the coupling capacitors, and in any mains-powered device one group of parts has its own rule:</p>`,
        quiz: { q: 'A small capacitor sits directly across the mains input. You want to replace it. With what?', options: ['any one with the same value and a high voltage', 'only a safety-rated type (class X2 across the two wires, class Y from a wire to the case)', 'a larger electrolytic, for cleaner power', 'nothing, a wire is fine'], answer: 1,
          why: 'X and Y capacitors are built and tested so they fail safely. A normal one can short and burn, or put the mains on the metal case. The same goes for fuses: the value on the label, never a bigger one, and never foil. If you aren\'t sure, this is work for a professional.',
          wrong: { 0: 'The voltage isn\'t the whole point. What counts is how it fails.', 2: 'An electrolytic on alternating mains voltage bursts.', 3: 'That is a short circuit across the mains.' } },
      },
    ],
    outro: '<p>Look, think, measure one thing, think again. Parts come last.</p>',
  },
  {
    id: 'build', title: 'capstone: a complete amplifier', blurb: 'for a given speaker and room, with every number inside its limits', minutes: 25, bench: 'amp',
    steps: [
      {
        say: `<p>The assignment. Two speakers with 87 dB at 1 m for 1 W, 8 ohms by name, dips to 4 ohms with a phase angle of 45 degrees. The sofa is 3 m away. Peaks should reach 102 dB there: a lively drum kit, cleanly.</p>
<p>Distance costs <code>20 * Math.log10(metres)</code> dB. Two speakers give 3 dB back and the room roughly another 3.</p>`,
        task: 'Write <code>power(target, sensitivity, metres)</code>: the watts per channel.',
        code: `function power(target, sensitivity, metres) {
  let loss = 20 * Math.log10(metres) - 6
  let above = target - sensitivity
  return 10 ** (above / 10)
}

print(power(102, 87, 3), 'W')
`,
        ...tabled('power', [[102, 87, 3], [102, 100, 3], [96, 84, 4]], (t, s, m) => 10 ** ((t + 20 * Math.log10(m) - 6 - s) / 10), { tol: 0.02, hint: () => 'loss is calculated but never used.' }),
        hints: ['The speaker has to make up for the loss too.', 'let above = target + loss - sensitivity'],
        solution: `function power(target, sensitivity, metres) {
  let loss = 20 * Math.log10(metres) - 6
  let above = target + loss - sensitivity
  return 10 ** (above / 10)
}

print(power(102, 87, 3), 'W')
`,
      },
      {
        say: `<p>About 71 W per channel. With 100 dB horns 4 W would do, and the assignment would be a single-ended tube amplifier. With these speakers we take transistors, class AB, with feedback.</p>`,
        task: 'From 71.4 W into 8 ohms: fill in <code>volts</code> at the top of the wave, and <code>amps</code>, the largest current when the speaker dips to 4 ohms.',
        code: `let volts = Math.sqrt(71.4 * 8)
let amps = volts / 8
print(volts, 'V', amps, 'A')
`,
        check: r => need(r, 'volts', 'amps') || (!near(r.vars.volts, TOP) ? `volts is ${nice(r.vars.volts)}. That is the rms value, or something else; the top is ${nice(TOP)}.` : near(r.vars.amps, TOP / 4) || `amps is ${nice(r.vars.amps)}. The worst case is 4 ohms.`),
        hints: ['The top of a sine is the rms value times Math.sqrt(2).', 'let volts = Math.sqrt(2 * 71.4 * 8), and let amps = volts / 4'],
        solution: `let volts = Math.sqrt(2 * 71.4 * 8)
let amps = volts / 4
print(volts, 'V', amps, 'A')
`,
      },
      {
        say: `<p>Now everything at once. The conditions, all from earlier lessons:</p>
<ul><li>the rails hold the top of the wave after ripple and 3 V for the transistors, and are no higher than 50 V</li><li>the load line of the 4 ohm, 45 degree speaker stays inside the safe area, case at 70 degrees, with at most 4 transistors per side</li><li>the cases stay at 70 degrees or below with 30 in the cabinet, at the worst signal level</li><li>less than 0.1% distortion of the bare output stage at 2 V, with less than 150 mA idle</li><li>1 V rms in gives full power: a gain from 22 to 32</li><li>60 degrees of phase margin and enough slew rate for 20 kHz at full power (tail 2 mA)</li></ul>`,
        task: 'Fill in the parts. The inspector goes through the list and names the first thing that is out of limits.',
        code: DESIGN_CODE({ rail: 34, farads: 0.002, perSide: 1, sink: 3, bias: 1.0, top: 9000, bottom: 1000, cap: 50 }),
        check: r => need(r) || inspect(r.vars.amp),
        draw: r => { const d = r.vars.amp; if (!d || !(d.rail > 0) || !(d.perSide >= 1)) return []; const v = logs(4, 90, 50), p = S.sine(1).map((s, k) => [d.rail - TOP * s, TOP / 4 * Math.sin(2 * PI * k / 256 + PI / 4) / Math.floor(d.perSide)]).filter(([, i]) => i > 0), s = S.step(loopOf(max(10, d.cap || 10), max(1, (d.top + d.bottom) / d.bottom || 1)), 2);
          return [{ kind: 'plot', title: 'one transistor, against its border at 70 C', xlabel: 'V across it', ylabel: 'A', xr: [0, 90], yr: [0, 10], h: 180, series: [{ name: 'border', x: v, y: v.map(x => min(10, 128 / x, x > 50 ? 2.56 * (50 / x) ** 2 : 99)) }, { name: 'the signal', as: 'dots', x: p.map(q => q[0]), y: p.map(q => q[1]) }] }, { kind: 'plot', title: 'answer to a step', xlabel: 'microseconds', ylabel: 'V', yr: [0, 2], h: 150, series: [{ name: 'out', x: s.t, y: s.v }] }]; },
        hints: ['Go down the list: a rail near 40 V, 10000 uF, and read the message.', 'Three per side, a heatsink of 0.6, bias 1.22.', 'top 23000, bottom 1000, cap 300.'],
        solution: DESIGN_CODE(DESIGN),
      },
      {
        bench: 'dial',
        say: `<p>All limits met. Now play it: your output stage with 38 V left under load, inside a feedback loop. The knob is the top of the wave at the speaker.</p>`,
        task: 'Turn it up to at least 98 dB on the sofa (one tone from both speakers), but stay out of clipping.',
        knobs: [{ name: 'output', min: 2, max: 44, step: 1, value: 4, unit: 'V' }], model: v => { const o = S.outputStage({ supply: 38, load: 8, bias: 1.22, gain: 20000, amp: v.output }); return { o, db: 87 + 10 * Math.log10(o.pOut) - 20 * Math.log10(3) + 6 }; },
        read: s => [['power', s.o.pOut.toFixed(0) + ' W'], ['on the sofa', s.db.toFixed(0) + ' dB', s.db < 98], ['distortion', nice(+s.o.thd.toFixed(3)) + ' %', s.o.thd > 0.1], ['heat, one channel', s.o.heat.toFixed(0) + ' W']],
        pics: s => [waves('at the speaker', [deg('out', s.o.out)], { yr: [-45, 45], h: 160 })], hear: s => [['your amplifier', s.o.out]],
        check: s => (s.o.thd > 0.1 ? 'It clips: the top is flat. Back a little.' : s.db >= 98 || `${s.db.toFixed(0)} dB: there is room above that.`),
        hints: ['Clipping starts near the rail.', '32 V.'], solution: { output: 32 },
      },
      {
        say: `<p>What is left is the part no simulator does: layout, wiring, a case with a protective earth, a relay that cuts the speaker at DC, fuses, and testing.</p>`,
        quiz: { q: 'You want to build something real this winter. What is the wise order?', options: ['this design first, straight from the mains', 'a kit or chip amplifier on a closed low-voltage adapter, then a mains-powered amplifier with someone experienced beside you, tubes last', 'a 500 V tube amplifier, because it has the fewest parts', 'none at all: reading is enough'], answer: 1,
          why: 'A small chip amplifier on a 24 V adapter teaches soldering, grounding, heatsinks and measuring, and it already sounds good. A mistake costs a chip. Mains and high voltage don\'t forgive the first mistake, so make your first mistakes elsewhere.',
          wrong: { 0: 'The mathematics is sound. Your first mains wiring shouldn\'t be alone.', 2: 'Few parts, and each of them can kill you.', 3: 'You would miss the best part: hearing music through something you made.' } },
      },
    ],
    outro: '<p>You began with volts and amps, and ended with an amplifier in which you can defend every number. The next module puts it into a system: sources, preamps, matching, and honest listening.</p>',
  },
];

export const puzzles = [
  { id: 'amps-bridge', title: 'two amplifiers, one speaker', bench: 'amp', lang: 'js', say: '<p>In a <b>bridge</b> two amplifiers drive the two ends of one speaker, one of them upside down. The speaker sees twice the volts.</p>', task: 'Write <code>bridged(watts)</code>: the ideal power into 8 ohms from two amplifiers that each give <code>watts</code> into 8 ohms. And <code>sees(ohms)</code>: the load each of the two feels.', code: 'function bridged(watts) {\n  return 2 * watts\n}\n\nfunction sees(ohms) {\n  return ohms\n}\n\nprint(bridged(50), sees(8))\n',
    ...tabled('bridged', [50, 10, 68], w => 4 * w, { more: r => ready(r, 'sees') || near(call(r, 'sees', 8), 4) || 'bridged is right. Each amplifier delivers the current for twice its own volts, so it feels half the ohms.' }),
    hints: ['Twice the volts also means twice the amps.', 'return 4 * watts, and return ohms / 2'], solution: 'function bridged(watts) {\n  return 4 * watts\n}\n\nfunction sees(ohms) {\n  return ohms / 2\n}\n\nprint(bridged(50), sees(8))\n' },
  { id: 'amps-worst', title: 'the hottest moment', bench: 'amp', lang: 'js', say: '<p>A class B amplifier isn\'t hottest at full power. At a top of <code>v</code> volts it takes <code>2 * rail * v / (Math.PI * ohms)</code> watts from the supply and gives <code>v * v / (2 * ohms)</code> to the speaker.</p>', task: 'Write <code>worst(rail, ohms)</code>: the volts at the top for which the heat is greatest. Search in steps, or think.', code: 'function worst(rail, ohms) {\n  return rail\n}\n\nprint(worst(40, 8))\n',
    ...tabled('worst', [[40, 8], [30, 4], [25, 8]], v => 2 * v / PI, { tol: 0.02 }),
    hints: ['A loop over v from 0 to rail in small steps, that remembers the best.', 'The answer is 2 * rail / Math.PI.'], solution: 'function worst(rail, ohms) {\n  let best = 0, at = 0\n  for (let v = 0; v < rail; v += rail / 1000) {\n    let taken = 2 * rail * v / (Math.PI * ohms)\n    let heat = taken - v * v / (2 * ohms)\n    if (heat > best) { best = heat; at = v }\n  }\n  return at\n}\n\nprint(worst(40, 8))\n' },
  { id: 'amps-match', title: 'match the tubes', bench: 'amp', lang: 'js', say: '<p>Four output tubes were measured in milliamps at the same bias. An amplifier needs two pairs, each pair as equal as possible.</p>', task: 'Write <code>pairUp(list)</code>: sort the four, and return <code>[[a, b], [c, d]]</code> with neighbours together, lowest first.', code: 'function pairUp(list) {\n  return [[list[0], list[1]], [list[2], list[3]]]\n}\n\nprint(pairUp([44, 38, 45, 37]))\n',
    check: r => { const no = ready(r, 'pairUp'); if (no) return no; for (const l of [[44, 38, 45, 37], [100, 9, 98, 11]]) { const g = JSON.stringify(call(r, 'pairUp', [...l])), s = [...l].sort((a, b) => a - b), w = JSON.stringify([[s[0], s[1]], [s[2], s[3]]]); if (g !== w) return `For ${l.join(', ')} it gives ${g}, and should give ${w}. (Without a rule, sort treats numbers as words.)`; } return true; },
    hints: ['list.sort((a, b) => a - b) sorts numbers.', 'Sort first, then keep the last line.'], solution: 'function pairUp(list) {\n  list.sort((a, b) => a - b)\n  return [[list[0], list[1]], [list[2], list[3]]]\n}\n\nprint(pairUp([44, 38, 45, 37]))\n' },
  { id: 'amps-cap', title: 'the cathode capacitor', bench: 'amp', lang: 'js', say: '<p>The capacitor beside a cathode resistor works against that resistor <b>in parallel</b> with what the tube shows at its cathode, <code>(rp + plateR) / (mu + 1)</code>.</p>', task: 'Write <code>farads(rk, rp, plateR, mu, hz)</code>: the capacitor that puts the bass corner at <code>hz</code>.', code: 'function farads(rk, rp, plateR, mu, hz) {\n  return 1 / (2 * Math.PI * rk * hz)\n}\n\nprint(farads(1500, 62500, 100000, 100, 5) * 1e6, "uF")\n',
    ...tabled('farads', [[1500, 62500, 1e5, 100, 5], [820, 7700, 47000, 17, 10]], (k, r, p, m, f) => { const c = (r + p) / (m + 1); return 1 / (2 * PI * f * k * c / (k + c)); }),
    hints: ['First let c = (rp + plateR) / (mu + 1).', 'Then the two side by side: rk * c / (rk + c), in place of rk.'], solution: 'function farads(rk, rp, plateR, mu, hz) {\n  let c = (rp + plateR) / (mu + 1)\n  let r = rk * c / (rk + c)\n  return 1 / (2 * Math.PI * r * hz)\n}\n\nprint(farads(1500, 62500, 100000, 100, 5) * 1e6, "uF")\n' },
];

export const playground = { bench: 'amp', lang: 'js', file: 'amp.js', about: 'an amplifier on paper: outputStage, triodeStage, singleEnded, pushPull, supply, classD and the rest of the simulator are ready to call.',
  starter: `// change a number, press run
let ab = outputStage({ bias: 1.22, amp: 10 })
print('class AB:', ab.pOut, 'W,', ab.thd, '%')

let se = singleEnded({
  tube: '300B', plate: 350, grid: -74,
  amp: 74, load: 4000
})
print('300B:', se.pOut, 'W,', se.thd, '%')
` };

export const tests = [
  { name: 'amps: a 300B agrees with its data sheet', run: async () => { const o = S.singleEnded({ tube: '300B', plate: 350, grid: -74, amp: 74, load: 4000 }); return abs(o.pOut - 7) < 0.7 && abs(o.thd - 5) < 1 || `${o.pOut} W, ${o.thd}%`; } },
  { name: 'amps: bias removes the crossover notch', run: async () => { const a = S.outputStage({ bias: 0, amp: 2 }).thd, b = S.outputStage({ bias: 1.22, amp: 2 }).thd; return b < a / 50 || `${a} against ${b}`; } },
  { name: 'amps: the inspector passes a good design and stops a bad one', run: async () => (inspect(DESIGN) === true && typeof inspect({ ...DESIGN, sink: 3 }) === 'string') || String(inspect(DESIGN)) },
];
