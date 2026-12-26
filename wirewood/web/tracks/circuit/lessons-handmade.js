// circuit, the third chapter: electronics by hand. Nine lessons from "batteries only" to one complete battery instrument.
// Sums in hand.js, slider benches in benches-hand.js, formula steps on the lab bench of the second chapter.
import * as E from './elec.js';
import * as D from './deep.js';
import * as H from './hand.js';

const near = (a, b, t) => typeof a === 'number' && Math.abs(a - b) <= t;
/** a formula step's check: every call in `cases` must match `want` */
const formula = (fn, cases, want, tol = 1e-3) => r => {
  if (!r.ok) return 'It didn\'t run yet: the console says why.';
  if (typeof (r.fn || {})[fn] !== 'function') return `Make a function called ${fn}.`;
  for (const args of cases) {
    const a = Array.isArray(args) ? args : [args], got = D.tryLab(r, fn, ...a), w = want(...a);
    if (!(typeof w === 'number' ? near(got, w, tol * Math.max(tol, Math.abs(w))) : got === w)) return `${fn}(${a.join(', ')}) gave ${got === undefined ? 'nothing (did you return?)' : got}; it should be ${typeof w === 'number' ? +w.toPrecision(4) : w}.`;
  }
  return true;
};
const tabled = (fn, inputs, want, more = {}) => ({ bench: 'lab', table: { fn, inputs, want, fmt: x => (typeof x === 'number' ? +x.toPrecision(4) : x), ...more }, check: formula(fn, inputs, want, more.tol) });
const ran = (r, fn) => (!r.ok ? 'It didn\'t run yet: the console says why.' : typeof r.fn[fn] !== 'function' ? `Make a function called ${fn}.` : null);
const call = (r, fn, ...a) => { try { return r.fn[fn](...a); } catch (e) { return undefined; } };
const list = x => Array.isArray(x) && x.every(Number.isFinite);
const R = x => E.si(x, 'Ω');
const small = x => (typeof x !== 'number' ? x : x < 1e-6 ? E.si(x, 'F') : x);

/** eight bars: the harmonics of a clipped sine */
const bars = r => {
  const h = r && r.ok && typeof r.fn.clip === 'function' ? H.fuzzHarmonics(x => r.fn.clip(x)) : null, top = h ? Math.max(...h, 1e-9) : 1;
  return `<svg viewBox="0 0 560 150" class="cir-svg"><rect x="20" y="10" width="520" height="110" fill="#060606" stroke="#313131"/>${Array.from({ length: 8 }, (_, i) => {
    const v = h ? h[i] / top * 100 : 0;
    return `<rect x="${40 + i * 62}" y="${120 - v}" width="34" height="${v}" fill="${i % 2 ? '#7fb2e5' : '#e8875f'}"/><text x="${57 + i * 62}" y="138" fill="#949494" font-size="11" text-anchor="middle">× ${i + 1}</text>`;
  }).join('')}</svg><div class="cir-legend">how much of each multiple of the note comes out · orange: odd · blue: even</div>`;
};
/** the loudness of a list over time */
const trace = (x, label) => {
  const y = Array.isArray(x) && x.length ? x : [], lo = 380, hi = 620;
  const p = y.map((v, i) => (i ? 'L' : 'M') + (20 + i / (y.length - 1 || 1) * 520).toFixed(1) + ' ' + (120 - (Math.max(lo, Math.min(hi, +v || lo)) - lo) / (hi - lo) * 110).toFixed(1)).join('');
  return `<svg viewBox="0 0 560 140" class="cir-svg"><rect x="20" y="10" width="520" height="110" fill="#060606" stroke="#313131"/><path d="${p}" fill="none" stroke="#e8875f" stroke-width="2"/><text x="20" y="135" fill="#949494" font-size="11">${label}</text></svg>`;
};

const MIX = body => `// ins: three signals, one moment of each. m: one row per output
function mix(ins, m) {
  let outs = []
  for (let o = 0; o < m.length; o++) {
    let sum = 0
    ${body}
    outs.push(sum)
  }
  return outs
}

print(mix([1, 2, 3], [[1, 0, 0], [0, 0.5, 1]]))
`;
const PATCH = rows => `// columns: guitar, box 1 (delay), box 2 (fuzz)
let m = [
  [${rows[0]}],   // to the speaker
  [${rows[1]}],   // into box 1
  [${rows[2]}],   // into box 2
]
`;
const SMOOTH = n => `// the average of the last few readings, for every reading
function smooth(x) {
  let size = ${n}
  let out = []
  for (let i = 0; i < x.length; i++) {
    let sum = 0
    for (let k = 0; k < size; k++) sum += x[Math.max(0, i - k)]
    out.push(sum / size)
  }
  return out
}
`;
const TESTER = body => `// beep(a, b) is true when the meter beeps between two points
function wrong(beep) {
  let found = []
${body}
  return found
}

print(wrong(beep))
`;
const JOINED = `  for (let [a, b] of joins) {
    if (!beep(a, b)) found.push(a + ' ' + b)
  }`;
const ALLPAIRS = `  let should = (a, b) => net[a] === net[b]
  for (let i = 0; i < pads.length; i++) {
    for (let k = i + 1; k < pads.length; k++) {
      let a = pads[i], b = pads[k]
      if (beep(a, b) !== should(a, b)) found.push(a + ' ' + b)
    }
  }`;

// ------------------------------------------------------------------ the capstone's design, step by step
const FIRST = { rin: 10e3, r1: 1000, rf: 1000, toneR: 10e3, toneC: 100e-9, cout: 10e-6, volume: 1, amp: 20, pack: 'block' };
const S1 = { ...FIRST, rin: 1e6 }, S2 = { ...S1, rf: 33e3 }, S3 = { ...S2, toneC: 4.7e-9, cout: 250e-6 }, S4 = { ...S3, volume: 0.2 }, S5 = { ...S4, pack: 'six' };
const NOTES = { rin: 'from the disc to ground, ohms', r1: 'gain = 1 + rf / r1', rf: '', toneR: 'the tone filter', toneC: '', cout: 'from the LM386 to the speaker', volume: '0 to 1', amp: 'the LM386: 20, 50 or 200', pack: "'block' or 'six'" };
const lit = v => (typeof v === 'string' ? `'${v}'` : v !== 0 && Math.abs(v) < 1e-3 ? v.toExponential().replace('e-', 'e-') : String(v));
const DESIGN = (d, more = '') => `let design = {\n${Object.entries(d).map(([k, v]) => `  ${k}: ${lit(v)},${NOTES[k] ? '   // ' + NOTES[k] : ''}`).join('\n')}\n}\n${more}`;
const TELL = `\nlet r = instrument(design)\nprint('hears from', Math.round(r.low), 'to', Math.round(r.high), 'Hz')\nprint('gentle tap', r.soft.toFixed(2), 'V, hard', r.hard.toFixed(2), 'V')\nprint(r.watts.toFixed(2), 'W,', Math.round(r.hours), 'hours')\n`;
const measured = f => r => {
  if (!r.ok) return 'It didn\'t run yet: the console says why.';
  const d = r.vars.design;
  if (!d || typeof d !== 'object') return 'Keep the object called design.';
  for (const k in FIRST) if (k !== 'pack' && !(typeof d[k] === 'number' && d[k] > 0)) return `design.${k} should be a number above zero.`;
  if (!H.PACKS[d.pack]) return "design.pack is 'block' or 'six'.";
  if (![20, 50, 200].includes(d.amp)) return 'An LM386 gives 20, 50 or 200 with the parts in its data sheet.';
  if (d.volume > 1) return 'A volume control only turns things down: 0 to 1.';
  return f(H.instrument(d), d, r);
};
const curve = r => {
  const d = r && r.ok && r.vars.design, g = d ? f => H.instrumentGain(d, f) : () => 0;
  let p = ''; for (let i = 0; i <= 200; i++) { const v = g(20 * 1000 ** (i / 200)); p += (i ? 'L' : 'M') + (20 + i * 2.6).toFixed(1) + ' ' + (120 - (Number.isFinite(v) ? v : 0) * 100).toFixed(1); }
  return `<svg viewBox="0 0 560 142" class="cir-svg"><rect x="20" y="10" width="520" height="110" fill="#060606" stroke="#313131"/><path d="${p}" fill="none" stroke="#e8875f" stroke-width="2"/>${[20, 200, 2000, 20000].map((f, i) => `<text x="${20 + i * 173}" y="137" fill="#949494" font-size="11" text-anchor="${i === 3 ? 'end' : i ? 'middle' : 'start'}">${f} Hz</text>`).join('')}</svg><div class="cir-legend">what your instrument lets through, from disc to speaker</div>`;
};
const onDesign = { bench: 'lab', panel: 'the instrument, measured', tools: () => ({ instrument: H.instrument }), figure: curve };
const bandOk = m => (m.low > 90 ? `Bass starts at ${Math.round(m.low)} Hz: ${m.low1 > m.low2 ? 'rin is too small for the disc' : 'cout is too small for an 8 ohm speaker'}.` : m.high < 3000 || m.high > 6000 ? `Treble stops at ${Math.round(m.high)} Hz.` : null);
const PIN_WANT = { supply: 6, ground: 4, input: 3, minus: 2, output: 5 };
const PINS_CODE = g => `// the LM386, by pin number, from its data sheet
let pins = {
  supply: 6,
  ground: ${g[0]},
  input: 3,        // the plus input: our signal
  minus: ${g[1]},        // the minus input: to ground here
  output: 5,
}
`;
const PARTS_CODE = rows => `let parts = [
  // [what, value, how many]
${rows.map(r => `  ['${r[0]}', ${lit(r[1])}, ${r[2]}],`).join('\n')}
]

for (let [what, value, n] of parts) print(n, '×', what, value)
`;
const PARTS_WANT = [['resistor', 1e6, 1], ['resistor', 1000, 1], ['resistor', 33e3, 1], ['resistor', 10e3, 1], ['resistor', 10, 1], ['capacitor', 4.7e-9, 1], ['capacitor', 250e-6, 1], ['capacitor', 50e-9, 1], ['capacitor', 100e-9, 2], ['diode', '1N4148', 2], ['chip', 'TL072', 1], ['chip', 'LM386N', 1], ['socket', '8 pin', 2]];

export const handLessons = [
  // ------------------------------------------------------------------ 15
  {
    id: 'safe', title: 'batteries only', minutes: 14, bench: 'cell',
    chapter: 'electronics by hand', chapterNote: 'coils, contact mics, fingers, fuzz and feedback, ending in one battery instrument',
    blurb: 'what may be opened, what may be touched, and what a slip costs',
    steps: [
      {
        say: `<p>In this chapter you open things, touch them while they run and connect outputs to inputs. All of it
          is safe on batteries. None of it is safe on the mains, and the reason is one line of Ohm's law with your
          body as the resistor.</p>
          <p>Dry skin is tens of thousands of ohms or more. Wet or broken skin, or a firm grip on metal, leaves about 1000.
          Around 1 mA you feel it. Around 10 mA your hand can close and not let go. Above about 30 mA through the chest, for
          a second or so, the heart can stop working. Those figures are for mains-type AC.</p>`,
        task: `Write <code>bodyMa(volts, ohms)</code>: the current through a person, in milliamps.`,
        code: `function bodyMa(volts, ohms) {\n  return 0\n}\n\nprint('battery, dry hand:', bodyMa(9, 100000))\nprint('mains, wet hand:', bodyMa(230, 1000))\n`,
        ...tabled('bodyMa', [[9, 100000], [9, 1000], [120, 1000], [230, 1000]], H.bodyMa),
        card: '<p>Compare the last two rows with 30 mA. A fuse does not help: it waits for amps. A residual-current breaker trips near 30 mA, and it is a last defence, not a permission.</p>',
        hints: ['Volts divided by ohms is amps.', 'Times 1000 for milliamps.'],
        solution: `function bodyMa(volts, ohms) {\n  return volts / ohms * 1000\n}\n\nprint('battery, dry hand:', bodyMa(9, 100000))\nprint('mains, wet hand:', bodyMa(230, 1000))\n`,
      },
      {
        say: '<p>So the first rule is about choosing. A large capacitor also keeps its charge after the plug is out, sometimes for days.</p>',
        quiz: {
          q: 'Four things from a flea market. Which one may you open and touch?',
          options: ['a toy keyboard that runs on four AA cells', 'a valve radio, unplugged this morning', 'a disposable camera with a flash', 'the wall adapter of a broken toy'],
          answer: 0, why: 'Six volts, no mains inside, nothing that stores a dangerous charge. Take its adapter away and leave the socket for it empty.',
          wrong: { 1: 'Its supply capacitors can hold hundreds of volts long after the plug is out.', 2: 'The flash capacitor is charged to about 300 V from one small cell. A battery label is not enough: ask what the circuit makes of it.', 3: 'One half of an adapter is the mains, and its capacitor sits at more than 300 V.' },
        },
      },
      {
        say: `<p>A battery can't hurt your heart but it can burn your fingers. Every cell has a little resistance of its own inside.
          When a screwdriver slips across the contacts, that is nearly all there is in the loop.</p>
          <p>The lower bar shows the current in that moment. The figures are for fresh cells: a real 9 V block sags within seconds, a lithium cell doesn't.</p>`,
        task: `Compare the three batteries with nothing in the lead. Leave the slider on the one whose slip is <b>smallest</b>.`,
        start: 'kind=2 load=1800 guard=0',
        check: d => (d.guard !== 0 ? 'Keep the lead a plain wire for this one.' : d.kind === 0 ? true : `${d.name}: a slip draws ${E.si(d.slipMa / 1000, 'A')}. One of the others is gentler.`),
        hints: ['More resistance inside, less current in a short.', 'The 9 V block has 2 Ω inside.'],
        solution: 'kind=0 guard=0',
      },
      {
        say: `<p>That is why a lithium cell without its protection circuit is the worst thing to learn on: tens of amps, and a fire that water won't settle.
          Use AA cells or a 9 V block for experiments.</p>
          <p><b>A fault to repair.</b> This 9 V instrument draws 5 mA and its owner drops tools into it. A resistor in the battery lead limits a slip,
          but the instrument loses some volts across it, and in a slip the resistor takes the heat: V × I again.</p>`,
        task: `9 V block, circuit at 1800 Ω. Choose the resistor: at least <b>8 V</b> reaches the circuit, and a slip makes at most <b>0.5 W</b>.`,
        start: 'kind=0 load=1800 guard=22',
        check: d => (d.kind !== 0 || d.load !== 1800 ? 'Keep the 9 V block and the 1800 Ω circuit.' : d.volts < 8 ? `Only ${d.volts.toFixed(2)} V arrives: the resistor takes too much.` : d.slipW > 0.5 ? `A slip still makes ${d.slipW.toFixed(1)} W of heat.` : true),
        hints: ['Bigger resistor, cooler slip, fewer volts. Look for the middle.', 'Between 150 and 330 Ω.'],
        solution: 'kind=0 load=1800 guard=180',
      },
      {
        say: `<p>A battery circuit stops being a battery circuit the moment it is joined to something with a plug. If that thing is faulty,
          its case or its signal ground can be live, and your fingers are on the other end of the cable.</p>`,
        quiz: {
          q: 'You want to play a circuit with your bare hands on its contacts, loudly. What do you connect it to?',
          options: ['a battery-powered amplifier', 'the mixer: it was fine last time', 'the mixer, after brushing it with a dry finger to feel for a tingle', 'the mixer, with the ground wire left off'],
          answer: 0, why: 'No plug anywhere in the chain. To reach a mains-powered mixer, put a transformer-isolated DI box or a wireless link between: the sound crosses and there is no wire for a fault to follow.',
          wrong: { 1: 'A fault gives no notice. "Last time" says nothing about today.', 2: 'An old habit and a bad one: the test is the accident.', 3: 'You get hum, and a fault can still come down the signal wire.' },
        },
      },
    ],
    outro: 'Batteries only, no lithium cells while learning, no plug anywhere in a chain you touch. With those three settled, everything that follows can be tried without fear.',
  },
  // ------------------------------------------------------------------ 16
  {
    id: 'fields', title: 'listening to fields', minutes: 18, bench: 'field',
    blurb: 'coils as microphones for magnetism, and speakers and motors used backwards',
    steps: [
      {
        say: `<p>Every wire with a changing current has a changing magnetic field round it. Hold a coil in that field and a voltage appears in the coil.
          Phone chargers whine, laptops chatter, trams sing. The coil from a relay, a telephone pickup or a guitar pickup will do.</p>
          <pre>volts = 2 × π × f × turns × area × field</pre>
          <p>Area is in square metres, field in <b>tesla</b>. Fields near machines are millionths of a tesla. Note the <code>f</code>: the same field gives more volts when it changes faster.</p>`,
        task: `Write <code>coilVolts(turns, area, tesla, hz)</code>.`,
        code: `function coilVolts(turns, area, tesla, hz) {\n  return 0\n}\n\nprint(coilVolts(1000, 1e-4, 1e-6, 50), 'volts')\n`,
        ...tabled('coilVolts', [[1000, 1e-4, 1e-6, 50], [1000, 1e-4, 1e-6, 1000], [3000, 1e-4, 1e-6, 1000]], H.coilVolts, { tol: 1e-3 }),
        card: '<p>Tens to hundreds of microvolts: far less than a microphone. This needs an amplifier.</p>',
        hints: ['return 2 * Math.PI * hz * turns * area * tesla'],
        solution: `function coilVolts(turns, area, tesla, hz) {\n  return 2 * Math.PI * hz * turns * area * tesla\n}\n\nprint(coilVolts(1000, 1e-4, 1e-6, 50), 'volts')\n`,
      },
      {
        say: `<p>The coil hears the room too: the mains wiring in the walls hums at 50 Hz (60 in some countries). An amplifier makes both louder together, so gain can't separate them.</p>
          <p>Distance can. The field of a small source falls with the <b>cube</b> of the distance: twice as far, an eighth. The hum comes from everywhere and stays put.</p>`,
        task: `Listen to the laptop: source at least <b>20 times</b> the hum, and between <b>0.5 and 2.5 V</b> out.`,
        start: 'src=2 cm=20 angle=0 turns=1000 gain=1',
        check: d => (d.src !== 2 ? 'Listen to the laptop.' : d.ratio < 20 ? `The source is only ${d.ratio.toFixed(1)} times the hum. Gain won't change that.` : d.clipped || d.out > 2.5 ? 'Too loud: the amplifier is running out of battery.' : d.out < 0.5 ? `Clean, but only ${d.out.toFixed(3)} V. Now the gain.` : true),
        hints: ['Distance first, gain second.', 'At 5 cm, about 500 times.'],
        solution: 'src=2 cm=5 angle=0 turns=1000 gain=500',
      },
      {
        say: `<p>Sometimes you can't get closer. A coil has a direction: it hears the field that goes <b>through</b> its hole and is deaf to a field that runs across it.
          Turn it until the hum disappears, and accept losing a little of the source.</p>`,
        task: `Stay at <b>20 cm</b>. Turn the coil until the source is at least 5 times the hum.`,
        start: 'src=2 cm=20 angle=0 turns=1000 gain=1000',
        check: d => (d.cm !== 20 ? 'Stay at 20 cm.' : d.ratio >= 5 ? true : `At ${d.angle}° the source is ${d.ratio.toFixed(1)} times the hum. Follow the blue curve down.`),
        hints: ['The blue curve touches the floor somewhere left of the middle.', 'Try -30°.'],
        solution: 'src=2 cm=20 angle=-30 gain=1000',
      },
      {
        say: `<p>Turning the coil works when the hum has one direction. Guitar makers have another way. Two coils side by side get the <b>same hum</b>.
          Turn one magnet over and wind that coil's signal the other way: the string's note arrives <b>upside down</b> in it, the hum doesn't.</p>
          <p><b>A bug hunt.</b> Somebody joined coils <code>a</code> and <code>b</code> and the hum got louder. Each is a list of samples.</p>`,
        task: `Repair <code>join(a, b)</code> so the hum cancels and the note survives.`,
        bench: 'lab', tools: () => ({ ...H.twoCoils() }),
        code: `// a = hum + note, b = hum - note\nfunction join(a, b) {\n  return a.map((x, i) => x + b[i])\n}\n`,
        check: r => { const no = ran(r, 'join'); if (no) return no; const { a, b } = H.twoCoils(), x = call(r, 'join', a, b); if (!list(x) || x.length !== a.length) return 'join should return one number for each sample.'; const hum = H.levelOf(x, 50), note = H.levelOf(x, 400); return hum > 0.02 ? `The hum measures ${hum.toFixed(2)}: it was 1.00 in one coil.` : note < 0.09 ? 'The hum is gone and so is the note.' : true; },
        hints: ['Same in both: hum. Opposite in both: note. Which sum removes "the same"?', 'x - b[i]'],
        solution: `// a = hum + note, b = hum - note\nfunction join(a, b) {\n  return a.map((x, i) => x - b[i])\n}\n`,
      },
      {
        say: `<p>A <b>loudspeaker</b> is a coil in a magnet. Shout at it and it becomes a microphone, dark and boxy, good for kick drums. Its coil is only 8 Ω, though, and gives very little voltage.</p>
          <p>A small <b>transformer</b> trades current for voltage. The ohms on its label tell you how much: the voltage grows by the square root of their ratio.</p>`,
        task: `Write <code>stepUp(volts, low, high)</code>: volts into the <code>low</code> ohm side, what comes out of the <code>high</code> side.`,
        code: `function stepUp(volts, low, high) {\n  return volts\n}\n\nprint(stepUp(0.001, 8, 1000))\n`,
        ...tabled('stepUp', [[0.001, 8, 1000], [0.002, 8, 10000], [1, 8, 8]], H.stepUp),
        card: '<p>An "8 Ω to 1 kΩ" audio transformer gives about eleven times. It works the other way round as well, and that way a few volts of clicks can become a sharp hundred: keep your fingers off the high side.</p>',
        hints: ['Math.sqrt(high / low)'],
        solution: `function stepUp(volts, low, high) {\n  return volts * Math.sqrt(high / low)\n}\n\nprint(stepUp(0.001, 8, 1000))\n`,
      },
      {
        say: `<p>A small <b>motor</b> is coils in a magnet too. Spin it by hand and it makes a voltage; run it and its brushes chop the current as they pass the bars of the commutator. A pickup coil hears that as a pitch that follows the speed.</p>
          <p><b>Another bug.</b> This formula is right for an even number of bars. With an odd number the two brushes change bars at different moments, so there are twice as many ripples per turn. Toy motors nearly always have 3.</p>`,
        task: `Correct <code>motorHz(rpm, bars)</code>.`,
        code: `// rpm: turns per minute\nfunction motorHz(rpm, bars) {\n  return rpm / 60 * bars\n}\n\nprint(motorHz(6000, 3))\n`,
        ...tabled('motorHz', [[6000, 4], [6000, 3], [3000, 5]], H.motorHz),
        hints: ['bars % 2 is 1 when bars is odd.', 'rpm / 60 * bars * (bars % 2 ? 2 : 1)'],
        solution: `// rpm: turns per minute\nfunction motorHz(rpm, bars) {\n  return rpm / 60 * bars * (bars % 2 ? 2 : 1)\n}\n\nprint(motorHz(6000, 3))\n`,
      },
      {
        say: '<p>One caution about using a speaker the wrong way round.</p>',
        quiz: {
          q: 'You touch a 9 V battery to a small 8 Ω speaker. A tap makes a click. What if you leave it connected?',
          options: ['The coil gets hot and may burn out, in silence', 'It plays a steady 9 V tone', 'Nothing: speakers only take AC', 'It charges the magnet'],
          answer: 0, why: 'Steady volts give no sound, only heat: 9 V across 8 Ω would be 10 W, in a coil made for a quarter of one. Tap, never hold.',
          wrong: { 1: 'A tone needs change. Steady volts hold the cone still, off centre.', 2: 'The wire takes DC perfectly well. That is the problem.', 3: 'The magnet is permanent already.' },
        },
      },
    ],
    outro: 'Coils, speakers and motors are one machine seen from different sides: wire, magnet, movement. A cheap relay coil and a battery amplifier are enough for a walk round your own kitchen.',
  },
  // ------------------------------------------------------------------ 17
  {
    id: 'contact', title: 'contact microphones', minutes: 16, bench: 'disc',
    blurb: 'why a piezo disc sounds thin, and the preamp that repairs it',
    steps: [
      {
        say: `<p>A <b>piezo disc</b> is a slice of ceramic on a brass plate. Bend it and it gives a voltage. Tape it to a table, a fence, a cymbal, and it hears the object and almost none of the air.</p>
          <p>Electrically it is a <b>capacitor</b> that makes its own voltage: about 20 nF for a disc 27 mm wide. A capacitor into a resistor is the high-pass from the coupling lesson, and here the resistor is whatever you plug the disc into. No preamp yet.</p>`,
        task: `Find an input that lets at least <b>90%</b> of 100 Hz through.`,
        start: 'hit=60 load=10000 buf=0',
        check: d => (d.buf ? 'Without the preamp, for now.' : d.bass >= 0.9 ? true : `Into ${R(d.load)} the corner is at ${Math.round(d.fc)} Hz: only ${Math.round(d.bass * 100)}% of the bass arrives.`),
        hints: ['More ohms, lower corner.', 'A guitar amp input is about 1 MΩ.'],
        solution: 'hit=60 load=1000000 buf=0',
      },
      {
        say: `<p>That is the whole reason contact microphones are called tinny. The disc isn't at fault: a mixer's 10 kΩ line input takes its bass away. A guitar input, made for the same kind of shy source, sounds full at once.</p>`,
        task: `Turn the formula round: <code>ohmsFor(hz, farads)</code>, the input resistance that puts the corner at <code>hz</code>.`,
        code: `// corner = 1 / (2 * PI * ohms * farads)\nfunction ohmsFor(hz, farads) {\n  return 0\n}\n\nprint(ohmsFor(20, 20e-9))\n`,
        ...tabled('ohmsFor', [[20, 20e-9], [20, 1e-9], [100, 20e-9]], (f, c) => 1 / (2 * Math.PI * f * c), { argFmt: small }),
        card: '<p>The smaller the piezo, the more ohms it needs. The second row is a scrap of plastic piezo film.</p>',
        hints: ['Swap ohms and hz in the formula.'],
        solution: `// corner = 1 / (2 * PI * ohms * farads)\nfunction ohmsFor(hz, farads) {\n  return 1 / (2 * Math.PI * hz * farads)\n}\n\nprint(ohmsFor(20, 20e-9))\n`,
      },
      {
        say: `<p>So build a <b>preamp</b>: an op-amp or a JFET, whose own input takes next to no current, with a resistor from input to ground to set the ohms. The disc sees that resistor; the mixer sees the strong output.</p>
          <p>Two details for the bench. A hard knock can give tens of volts, so put 10 kΩ between the disc and the chip. And the wire from the disc is a perfect aerial for hum: shielded cable, brass side to ground, ceramic side to the signal.</p>`,
        task: `The mixer stays at <b>10 kΩ</b>. Add the preamp: 90% of 100 Hz, and at least <b>1 V</b> from this gentle tap without clipping.`,
        start: 'hit=60 load=10000 buf=0 rb=47000 gain=1',
        check: d => (d.load !== 10000 || d.hit !== 60 ? 'Keep the 10 kΩ mixer and the gentle tap.' : d.bass < 0.9 ? `${Math.round(d.bass * 100)}% of the bass. The disc sees ${R(d.sees)}.` : d.clipped ? `It wants ${d.want.toFixed(1)} V and the battery stops it at 3.` : d.out < 1 ? `Full, but only ${d.out.toFixed(2)} V.` : true),
        hints: ['Preamp yes, 1 MΩ to ground.', '60 mV times 20 is 1.2 V.'],
        solution: 'load=10000 buf=1 rb=1000000 gain=20',
      },
      {
        say: `<p>The cable before the preamp counts as well. It is a small capacitor, about 100 pF for each metre, and it shares the disc's voltage:</p><pre>left = disc ÷ (disc + cable)</pre>`,
        task: `Write <code>left(disc, metres)</code>: the fraction of the signal that remains.`,
        code: `// disc in farads\nfunction left(disc, metres) {\n  return 1\n}\n\nprint(left(20e-9, 3), left(0.5e-9, 3))\n`,
        ...tabled('left', [[20e-9, 3], [0.5e-9, 3], [0.5e-9, 10]], (c, m) => c / (c + m * 100e-12), { argFmt: small }),
        card: '<p>A brass disc hardly notices three metres. A tiny element loses a third or more: its preamp belongs right beside it.</p>',
        hints: ['cable = metres * 100e-12'],
        solution: `// disc in farads\nfunction left(disc, metres) {\n  let cable = metres * 100e-12\n  return disc / (disc + cable)\n}\n\nprint(left(20e-9, 3), left(0.5e-9, 3))\n`,
      },
      {
        say: `<p><b>A repair.</b> A drummer's contact mic comes back: "thin, and it crunches on every hit". Same preamp, played hard: 400 mV from the disc. Two things are wrong.</p>`,
        task: `Keep the hard tap. 90% of 100 Hz, at least 1 V, no clipping.`,
        start: 'hit=400 load=10000 buf=1 rb=10000 gain=50',
        check: d => (d.hit !== 400 || d.load !== 10000 ? 'Keep the hard tap and the 10 kΩ mixer.' : !d.buf ? 'The preamp was a good idea. Keep it.' : d.bass < 0.9 ? `Thin: the disc sees ${R(d.sees)}.` : d.clipped ? `Crunch: it wants ${d.want.toFixed(1)} V.` : d.out < 1 ? `Clean, but only ${d.out.toFixed(2)} V.` : true),
        hints: ['Thin is the resistor, crunch is the gain.', '0.4 V × 5 = 2 V.'],
        solution: 'hit=400 load=10000 buf=1 rb=1000000 gain=5',
      },
      {
        say: '<p>With 20 nF, 1 MΩ gives a corner of 8 Hz. Somebody suggests 100 MΩ "to be sure".</p>',
        quiz: {
          q: 'What do you get for the extra ohms?',
          options: ['Bass you can\'t hear, plus footsteps, hum and slow drift', 'A louder signal at every pitch', 'Less hum, since less current flows', 'Better treble'],
          answer: 0, why: 'The corner is far below hearing already. Going lower lets in rumble, and a wire at 100 MΩ picks up every field in the room. Enough is better than most.',
          wrong: { 1: 'Above the corner everything arrives already.', 2: 'The other way round: the higher the resistance, the easier a stray field moves it.', 3: 'The resistor works on the low end only.' },
        },
      },
    ],
    outro: 'A disc costs less than a coffee. Solder quickly (heat harms the ceramic), dip it in liquid rubber if you want it calm and waterproof, and give it a megohm.',
  },
];

export const handPuzzles = [
  { id: 'circuit-touch', title: 'two octaves with one finger', bench: 'touch',
    say: '<p>One finger across the clock\'s resistor should send it up two octaves, and a coin laid there by accident must not stop it.</p>',
    task: 'Across the resistor, with a stop resistor of 10 kΩ or more: 3.9 to 4.2 times the untouched pitch.', start: 'where=0 finger=100000 stop=0',
    check: d => (d.where !== 0 ? 'Across the resistor.' : d.stop < 10e3 ? 'A coin would still stop it: 10 kΩ or more in the stop resistor.' : d.times >= 3.9 && d.times <= 4.2 ? true : `${d.times.toFixed(2)} times.`),
    hints: ['Four times the pitch is a quarter of the ohms: 25 kΩ from 100 kΩ.', '100 kΩ with about 33 kΩ across it: finger and stop together.'], solution: 'where=0 finger=10000 stop=22000' },
  { id: 'circuit-quietfet', title: 'the sleepy transistor', bench: 'jfet',
    say: '<p>The last JFET in the bag is an A: it lets very little current through. Make it the loudest stage of the three.</p>',
    task: 'Transistor A: a gain of 15 or more, and the drain resting between 4 and 6 V.', start: 'fet=0 rd=4700 rs=1000 amp=50',
    check: d => (d.fet !== 0 ? 'Use transistor A.' : d.vd < 4 || d.vd > 6 ? `The drain rests at ${d.vd.toFixed(1)} V.` : d.gain < 15 ? `Gain ${d.gain.toFixed(1)}.` : true),
    hints: ['A third of a milliamp has to drop about 4 V.', '12 kΩ.'], solution: 'fet=0 rd=12000 rs=1000 amp=50' },
];

export const handTests = [
  { name: 'a contact mic keeps its bass into a megohm and loses it into a mixer', run: async () => {
    const a = H.contact({ load: 10e3 }), b = H.contact({ load: 1e6 });
    return a.fc > 790 && a.fc < 800 && b.fc < 8.1 && b.bass > 0.99 ? true : JSON.stringify([a.fc, b.fc]);
  } },
  { name: 'a feedback loop dies below its edge and sings above it', run: async () => {
    const a = H.howl({ gain: 0.5 }), b = H.howl({ gain: 1.3 });
    return !a.howls && b.howls && near(b.hz, 205, 20) ? true : JSON.stringify([a.ring, b.hz]);
  } },
];
