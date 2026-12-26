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
  // ------------------------------------------------------------------ 18
  {
    id: 'touch', title: 'laying hands on a circuit', minutes: 15, bench: 'touch',
    blurb: 'the finger as a resistor, and where it can and can\'t go',
    steps: [
      {
        say: `<p>A battery toy makes its sound with a clock: a resistor fills a capacitor, over and over. Change the resistor and the pitch changes. Your skin is a resistor, and it changes with pressure and damp.</p>
          <p>Put a finger <b>across</b> a resistor and the current has two paths. Two paths are easier than one, so the result is always <b>smaller</b> than either:</p><pre>together = a × b ÷ (a + b)</pre>`,
        task: `Write <code>parallel(a, b)</code>.`,
        code: `function parallel(a, b) {\n  return a + b\n}\n\nprint(parallel(100000, 100000))\n`,
        ...tabled('parallel', [[100000, 100000], [100000, 1000000], [100000, 1000]], H.parallel, { argFmt: R }),
        card: '<p>The smaller of the two decides. A light touch, 1 MΩ, moves 100 kΩ by a tenth. That is a vibrato.</p>',
        hints: ['return a * b / (a + b)'],
        solution: `function parallel(a, b) {\n  return a * b / (a + b)\n}\n\nprint(parallel(100000, 100000))\n`,
      },
      {
        say: `<p>The clock here is a 40106 with 100 kΩ and 10 nF. Less resistance, faster filling, higher pitch. So a finger across the resistor can only bend a note <b>up</b>.</p>`,
        task: `Finger <b>across the resistor</b>: play the note one octave up (twice the pitch).`,
        start: 'finger=1000000000 where=0 stop=0',
        check: d => (d.where !== 0 ? 'Across the resistor.' : d.times >= 1.9 && d.times <= 2.1 ? true : `${d.times.toFixed(2)} times the untouched pitch.`),
        hints: ['Half the ohms, twice the pitch.', 'Which finger halves 100 kΩ?'],
        solution: 'finger=100000 where=0 stop=0',
      },
      {
        say: `<p>To go down, the finger has to be <b>in series</b>: cut one leg of the resistor and bridge the gap with your skin. Ohms in a row add up. Take the finger away and the gap is open: silence, which is a use in itself. (Here "nobody" stands for the joint left uncut.)</p>`,
        task: `Finger <b>in series</b>: one octave <b>down</b>.`,
        start: 'finger=10000 where=1 stop=0',
        check: d => (d.where !== 1 ? 'In series this time.' : near(d.times, 0.5, 0.03) ? true : `${d.times.toFixed(2)} times the untouched pitch.`),
        hints: ['Half the pitch is twice the ohms.', '100 kΩ plus 100 kΩ.'],
        solution: 'finger=100000 where=1 stop=0',
      },
      {
        say: `<p><b>A crash to repair.</b> Somebody replaced the finger with a coin across the contacts: 100 Ω. With almost no resistor left the clock can't run, and in a toy with a processor the program falls over as well. Pull the battery, wait a few seconds, try again.</p>
          <p>The cure is a <b>stop resistor</b> in series with the contacts. Whatever touches them, the clock never sees less than that.</p>`,
        task: `Leave the coin on. Choose a stop resistor so it runs, between <b>4 and 12 times</b> the untouched pitch.`,
        start: 'finger=100 where=0 stop=0',
        check: d => (d.where !== 0 || d.finger !== 100 ? 'Leave the coin (100 Ω) across the resistor.' : d.state !== 'runs' ? 'Still silent: nothing stands between the coin and the clock.' : d.times > 12 ? `${d.times.toFixed(0)} times: a whistle at the edge of hearing.` : d.times < 4 ? `Safe, but only ${d.times.toFixed(1)} times. Smaller.` : true),
        hints: ['About a tenth of 100 kΩ gives about ten times.', '10 kΩ.'],
        solution: 'finger=100 where=0 stop=10000',
      },
      {
        say: `<p>The third place is across the <b>capacitor</b>: the finger lets charge leak away while the resistor fills it. The pitch falls, then the capacitor can't reach the level the clock waits for, and it stops.</p>
          <p>That edge between singing and silence is where hand-played circuits get their stutter and croak: near it, a tiny change of pressure does a great deal.</p>`,
        task: `Finger <b>across the capacitor</b>: the firmest touch (fewest ohms) that still makes sound.`,
        start: 'finger=100000 where=2 stop=0',
        check: d => (d.where !== 2 || d.stop ? 'Across the capacitor, no stop resistor.' : d.state !== 'runs' ? 'Silent: the leak wins.' : d.finger > 160e3 ? 'It sings, and it would still sing with a firmer touch.' : true),
        hints: ['It has to fill past 60% of the supply: the finger needs at least one and a half times the 100 kΩ.', '160 kΩ.'],
        solution: 'finger=160000 where=2 stop=0',
      },
      {
        say: '<p>To find such places in an unknown toy, people probe it while it plays: one contact to another, listening. This is <b>circuit bending</b>.</p>',
        quiz: {
          q: 'What do you hold between two unknown points for the first try?',
          options: ['a 1 kΩ resistor by its body', 'a bare wire', 'a screwdriver', 'a 10 MΩ resistor'],
          answer: 0, why: 'Low enough to change nearly everything, high enough that 6 V pushes only 6 mA through a wrong guess. Most chips survive that.',
          wrong: { 1: 'Fine for many points, but the first time it joins plus to ground the battery decides what melts.', 2: 'A bare wire with a handle, and it touches things on the way.', 3: 'Too shy: most bends would do nothing and you\'d think the toy was dull.' },
        },
      },
    ],
    outro: 'Across: up. In series: down. On the capacitor: down and then out. Bring the good points to two brass screws or coins on the lid, with a stop resistor behind them, and the toy has a keyboard for skin.',
  },
  // ------------------------------------------------------------------ 19
  {
    id: 'sensors', title: 'light and other sensors', minutes: 17, bench: 'light',
    blurb: 'giving a photocell a useful range, and reading one in code',
    steps: [
      {
        say: `<p>A <b>photocell</b> (LDR) is a resistor that falls with light: megohms in the dark, a few hundred ohms in the sun. Put one where the clock's resistor was and a shadow plays the pitch. The untamed range is far too wide.</p>
          <p>Same trick as with the coin: a resistor <b>in series</b> decides how high it can go, because light can never take the total below it.</p>`,
        task: `Choose the series resistor so the brightest light gives between <b>800 and 1200 Hz</b>.`,
        start: 'lux=100 ser=0 par=1000000000',
        check: d => (d.bright >= 800 && d.bright <= 1200 ? true : `In bright light: ${Math.round(d.bright)} Hz.`),
        hints: ['More series ohms, lower top.', 'About 12 kΩ.'],
        solution: 'ser=12000 par=1000000000',
      },
      {
        say: `<p>In the dark the cell climbs to hundreds of kilohms and the pitch sinks into clicks. A resistor <b>across</b> the cell sets the floor: the pair can never be more than that resistor.</p>`,
        task: `Keep the top at 800 to 1200 Hz and bring the darkest note to between <b>130 and 250 Hz</b>: about two and a half octaves for one hand.`,
        start: 'lux=1 ser=12000 par=1000000000',
        check: d => (d.bright < 800 || d.bright > 1200 ? `The top moved to ${Math.round(d.bright)} Hz.` : d.dark >= 130 && d.dark <= 250 ? true : `In the dark: ${Math.round(d.dark)} Hz.`),
        hints: ['Smaller resistor across it, higher floor.', '100 kΩ or a little less.'],
        solution: 'ser=12000 par=100000',
      },
      {
        say: `<p>For a microcontroller you make a divider (lesson 2) with the sensor and one fixed resistor. Too small or too large and the reading hardly moves. The fixed resistor that gives the <b>widest swing</b> is the geometric middle of the sensor's two extremes:</p><pre>fixed = √(dark × bright)</pre>`,
        task: `Write <code>fixed(dark, bright)</code>.`,
        code: `function fixed(dark, bright) {\n  return (dark + bright) / 2\n}\n\nprint(fixed(250000, 400))\n`,
        ...tabled('fixed', [[250000, 400], [20000, 5000], [1e6, 1e4]], H.bestFixed, { argFmt: R }),
        card: '<p>The plain average of 250 kΩ and 400 Ω is 125 kΩ, and gives half the swing: the small number hardly counts in it.</p>',
        hints: ['Math.sqrt(dark * bright)'],
        solution: `function fixed(dark, bright) {\n  return Math.sqrt(dark * bright)\n}\n\nprint(fixed(250000, 400))\n`,
      },
      {
        say: `<p>No two rooms have the same light. So measure the room first: at start-up, note the lowest and highest reading while somebody waves. Then turn every reading into 0 to 1, and hold it there when a camera flash goes past the measured edge.</p>`,
        task: `Write <code>scaled(raw, lo, hi)</code>: 0 at <code>lo</code>, 1 at <code>hi</code>, never outside.`,
        code: `function scaled(raw, lo, hi) {\n  return raw / 4095\n}\n\nprint(scaled(1000, 500, 2500))\n`,
        ...tabled('scaled', [[1000, 500, 2500], [2500, 500, 2500], [3900, 500, 2500], [100, 500, 2500]], (x, lo, hi) => Math.max(0, Math.min(1, (x - lo) / (hi - lo)))),
        hints: ['(raw - lo) / (hi - lo), then clamp it.', 'Math.max(0, Math.min(1, x))'],
        solution: `function scaled(raw, lo, hi) {\n  let x = (raw - lo) / (hi - lo)\n  return Math.max(0, Math.min(1, x))\n}\n\nprint(scaled(1000, 500, 2500))\n`,
      },
      {
        say: `<p><b>A bug from a real gallery.</b> A light-played synth warbles under the lamps and is calm by day. Lamps on 50 Hz mains flicker <b>100 times a second</b>, once for each half of the wave, and the program reads the sensor 1000 times a second.</p>
          <p>Someone tried an average of the last 7 readings, and some warble is left. An average cancels a wobble completely when it covers a <b>whole number</b> of its cycles.</p>`,
        task: `Choose <code>size</code> so the wobble goes, and no longer than needed: a hand should still feel immediate.`,
        bench: 'lab', panel: 'readings under the lamp, after your average', tools: () => ({ readings: H.lampReadings() }),
        figure: r => trace(r && r.ok ? call(r, 'smooth', H.lampReadings()) : H.lampReadings(), 'a fifth of a second'),
        code: SMOOTH(7),
        check: r => {
          const no = ran(r, 'smooth'); if (no) return no;
          const x = call(r, 'smooth', H.lampReadings()); if (!list(x) || x.length !== 200) return 'smooth should return one number per reading.';
          if (Math.abs(x[150] - 500) > 60) return `The level should stay near 500; it is ${x[150].toFixed(0)}.`;
          const w = H.wobble(x); if (w > 2) return `It still wobbles by ${w.toFixed(1)}.`;
          const s = call(r, 'smooth', Array.from({ length: 200 }, (_, i) => (i < 100 ? 0 : 1)));
          return s[114] < 0.95 ? 'Calm, but slow: a sudden shadow takes too long to arrive. A shorter average does it too.' : true;
        },
        hints: ['1000 readings a second, 100 wobbles a second.', 'One wobble is 10 readings.'],
        solution: SMOOTH(10),
      },
      {
        say: '<p>The same flicker can be the music. A solar cell or phototransistor into an amplifier lets you hear lamps, remote controls and screens.</p>',
        quiz: {
          q: 'You want to hear a remote control: infrared flashes at 38,000 a second, sent in bursts. Photocell or phototransistor?',
          options: ['phototransistor: it answers in microseconds and sees infrared', 'photocell: it has the wider range', 'either, they both sense light', 'photocell, with a very high supply'],
          answer: 0, why: 'You won\'t hear 38 kHz itself, but the bursts come through as a rough buzz. A photocell needs tens of milliseconds to follow, and longer to recover in the dark.',
          wrong: { 1: 'Its range is wide and it is slow: it would show a steady glow.', 2: 'They differ a thousandfold in speed, and most photocells hardly see infrared.', 3: 'More volts don\'t make the material quicker.' },
        },
      },
    ],
    outro: 'Series sets the top, parallel sets the floor, and a measured room beats a guessed one. The same three ideas fit a bend sensor, a slice of conductive foam, a wet sponge or a pencil line on paper. Many photocells contain cadmium: recycle them as electronics.',
  },
  // ------------------------------------------------------------------ 20
  {
    id: 'fuzz', title: 'one transistor, and fuzz', minutes: 20, bench: 'jfet',
    blurb: 'a JFET that sets its own operating point, then clipping on purpose',
    steps: [
      {
        say: `<p>A <b>JFET</b> is a tap for current. Its gate is held at 0 V by 1 MΩ, and takes nothing from the source: right for a contact microphone. The current through the source resistor lifts the source above the gate, and that closes the tap a little. More current, more closing. It settles by itself: <b>self-bias</b>.</p>
          <p>The drain resistor turns current into a voltage. For the largest swing in both directions the drain should rest near the middle of the battery.</p>
          <p>(A large capacitor across the source resistor keeps the source still for audio. It is left out of the drawing.)</p>`,
        task: `Transistor B, 1 kΩ at the source. Choose the drain resistor so the drain rests between <b>4.2 and 5.2 V</b>.`,
        start: 'fet=1 rd=1000 rs=1000 amp=50',
        check: d => (d.fet !== 1 || d.rs !== 1000 ? 'Keep transistor B and 1 kΩ at the source.' : d.vd >= 4.2 && d.vd <= 5.2 ? true : `The drain rests at ${d.vd.toFixed(2)} V: ${d.vd > 5.2 ? 'too little is dropped' : 'too much is dropped'}.`),
        hints: ['0.9 mA has to drop about 4.3 V.', 'V ÷ I = 4.7 kΩ.'],
        solution: 'fet=1 rd=4700 rs=1000 amp=50',
      },
      {
        say: `<p><b>It worked yesterday.</b> You build a second one from the same bag, same values, and it is dead. JFETs with the same number differ by a factor of five in the current they let through, and the maker says so in the data sheet. This one is a C.</p>`,
        task: `Transistor C. Change either resistor: drain between <b>4 and 6 V</b>, and a gain of at least <b>3</b>.`,
        start: 'fet=2 rd=4700 rs=1000 amp=50',
        check: d => (d.fet !== 2 ? 'Work with the C you have.' : d.vd < 4 || d.vd > 6 ? `The drain sits at ${d.vd.toFixed(2)} V${d.vd < 3 ? ': jammed against the source, no room to move' : ''}.` : d.gain < 3 ? `Alive, but a gain of only ${d.gain.toFixed(1)}.` : true),
        hints: ['More current: drop less with a smaller drain resistor, or close the tap with a bigger source resistor.', 'Drain 2.2 kΩ, or source 2.2 kΩ.'],
        solution: 'fet=2 rd=4700 rs=2200 amp=50',
      },
      {
        say: '<p>That is why old schematics show a trimmer at the drain. The other choice is to take the output from the <b>source</b>, a follower.</p>',
        quiz: {
          q: 'A contact mic goes through ten metres of cable to a mixer with plenty of gain. Which single-JFET stage goes at the disc?',
          options: ['the follower: gain just under one, strong output, hardly cares which JFET', 'the common source stage: more gain is always better', 'none: the mixer has gain', 'the common source stage with a 1 MΩ drain resistor'],
          answer: 0, why: 'The disc needed ohms, not volts. The follower gives a megohm in, about a kilohm out, and no trimming. The mixer does the rest.',
          wrong: { 1: 'It would work, once each one is trimmed, and a hard hit would clip it. Take gain where you need it.', 2: 'The mixer\'s input would eat the bass before its gain could help.', 3: 'Almost no current could flow, and the cable would then take the treble.' },
        },
      },
      {
        say: `<p>Turn the signal up far enough and the tops of the wave are cut off. That is <b>clipping</b>, and on purpose it is called fuzz. Corners contain new pitches: whole multiples of the note, its <b>harmonics</b>.</p>
          <p>Cut top and bottom <b>equally</b> and only the odd multiples appear: 3, 5, 7. Hollow, like a clarinet or a square wave.</p>`,
        task: `Write <code>clip(x)</code>: the wave unchanged between -1 and 1, flat outside. It is fed a sine three units tall.`,
        bench: 'lab', panel: 'what the clipper adds', figure: bars,
        code: `function clip(x) {\n  return x\n}\n`,
        check: r => { const no = ran(r, 'clip'); if (no) return no; const h = H.fuzzHarmonics(x => r.fn.clip(x)); return !h ? 'clip should return a number.' : call(r, 'clip', 0.5) !== 0.5 ? 'Between -1 and 1 nothing should change.' : call(r, 'clip', 3) !== 1 || call(r, 'clip', -3) !== -1 ? `clip(3) gave ${call(r, 'clip', 3)} and clip(-3) gave ${call(r, 'clip', -3)}.` : true; },
        hints: ['Two limits: Math.min for the top, Math.max for the bottom.', 'Math.max(-1, Math.min(1, x))'],
        solution: `function clip(x) {\n  return Math.max(-1, Math.min(1, x))\n}\n`,
      },
      {
        say: `<p>One transistor doesn't cut equally: it runs out of current on one side and out of volts on the other, at different heights. Lopsided clipping brings in the <b>even</b> multiples. Times 2 is the octave, and most ears call that warm.</p>`,
        task: `Make the clipper lopsided until the second harmonic is at least a <b>tenth</b> of the first.`,
        bench: 'lab', panel: 'what the clipper adds', figure: bars,
        code: `function clip(x) {\n  return Math.max(-1, Math.min(1, x))\n}\n`,
        check: r => { const no = ran(r, 'clip'); if (no) return no; const h = H.fuzzHarmonics(x => r.fn.clip(x)); if (!h) return 'clip should return a number.'; const part = h[1] / Math.max(h[0], 1e-9); return h[0] < 0.1 ? 'Hardly anything of the note is left.' : part >= 0.1 ? true : `The second harmonic is ${(part * 100).toFixed(1)}% of the first.`; },
        hints: ['Give the bottom another limit.', 'Math.max(-0.3, Math.min(1, x))'],
        solution: `function clip(x) {\n  return Math.max(-0.3, Math.min(1, x))\n}\n`,
      },
      {
        say: '<p>With real parts: two diodes back to back from signal to ground cut both sides at about 0.6 V. Two in a row on one side, one on the other: lopsided.</p>',
        quiz: {
          q: 'Two notes, C and G, go into a hard fuzz at once. What comes out besides their harmonics?',
          options: ['sums and differences of the two pitches', 'only C and G, louder', 'the average pitch', 'only the lower note'],
          answer: 0, why: 'Clipping multiplies signals with each other. A fifth gives a difference one octave below the C, which is why power chords growl, and a full chord turns to gravel.',
          wrong: { 1: 'That would be a clean amplifier.', 2: 'A clipper knows nothing about pitch, only about height.', 3: 'Both stay, and newcomers join.' },
        },
      },
    ],
    outro: 'A bipolar transistor such as the 2N3904 works on the same plan with more gain, more variation and an input of only a kilohm or two, which is why it wants a follower in front. Pins differ by maker even for the same shape: look up yours before you solder.',
  },
  // ------------------------------------------------------------------ 21
  {
    id: 'matrix', title: 'a matrix mixer and feedback', minutes: 20, bench: 'howl',
    blurb: 'every output to every input, and a loop kept on the edge',
    steps: [
      {
        say: `<p>The simplest mixer has no power at all: each signal goes through its own resistor to one common point. With equal resistors the common point settles on the <b>average</b>. So one signal among three arrives at a third of its level.</p>`,
        task: `Write <code>passive(ins)</code>: a list of volts in, the common point's volts out.`,
        code: `function passive(ins) {\n  return 0\n}\n\nprint(passive([3, 0, 0]))\n`,
        ...tabled('passive', [[[3, 0, 0]], [[1, 1]], [[2, -1, 0, 3]]], x => x.reduce((a, b) => a + b, 0) / x.length, { argFmt: a => `[${a}]` }),
        card: '<p>The resistors also keep the outputs apart. That is their more important job.</p>',
        hints: ['Add them all, divide by ins.length.'],
        solution: `function passive(ins) {\n  let sum = 0\n  for (let x of ins) sum += x\n  return sum / ins.length\n}\n\nprint(passive([3, 0, 0]))\n`,
      },
      {
        say: `<p>A <b>matrix mixer</b> is several such mixers sharing their inputs: a grid with a knob at every crossing. Each row is one output's own mix. In code it is a list of rows.</p>`,
        task: `Fill in the inner loop: every input, times its knob, added to <code>sum</code>.`,
        bench: 'lab', code: MIX('// for every input i: add ins[i] times its knob'),
        check: r => { const no = ran(r, 'mix'); if (no) return no; for (const [i, m] of [[[1, 2, 3], [[1, 0, 0], [0, 0.5, 1]]], [[1, -1, 2], [[1, 1, 1], [0, 0, 1], [0.5, 0, 0]]]]) { const a = call(r, 'mix', i, m), w = m.map(q => H.mixRow(i, q)); if (!list(a) || a.length !== w.length || a.some((x, k) => !near(x, w[k], 1e-9))) return `mix([${i}], ${JSON.stringify(m)}) gave ${JSON.stringify(a)}; it should be ${JSON.stringify(w)}.`; } return true; },
        hints: ['The knob for input i in this row is m[o][i].', 'for (let i = 0; i < ins.length; i++) sum += ins[i] * m[o][i]'],
        solution: MIX('for (let i = 0; i < ins.length; i++) sum += ins[i] * m[o][i]'),
      },
      {
        say: `<p>Now send an output back to an input. If one trip round the loop makes a sound <b>smaller</b>, it dies away. If a trip makes it <b>bigger</b>, it grows until something clips, and the loop sings by itself. No oscillator anywhere: a mixer, a delay and a cable.</p>`,
        task: `A click has been sent in. Turn up the loop gain until it <b>sings by itself</b>.`,
        start: 'gain=0.5 ms=5 tone=1000',
        check: d => (d.howls ? true : `The click dies away in ${d.ring.toFixed(2)} s.`),
        hints: ['Each trip loses a little in the tone control, so exactly 1 isn\'t enough.', '× 1.3'],
        solution: 'gain=1.3 ms=5 tone=1000',
      },
      {
        say: `<p>Which pitch? One that arrives back in step with itself. The strongest candidate fits once in the time round the loop: 5 ms gives about 200 Hz. That is why a microphone near a speaker changes its howl as you walk.</p>
          <p>With more gain, or more treble let through, it can jump to a multiple: twice, three times. Feedback players hunt for those jumps.</p>`,
        task: `Make it sing between <b>240 and 260 Hz</b>.`,
        start: 'gain=1.3 ms=5 tone=1000',
        check: d => (!d.howls ? 'It isn\'t singing.' : d.hz >= 240 && d.hz <= 260 ? true : `It sings at ${Math.round(d.hz)} Hz.`),
        hints: ['1000 divided by the milliseconds.', '4 ms.'],
        solution: 'gain=1.3 ms=4 tone=1000',
      },
      {
        say: `<p>The musical place is just <b>below</b> the edge: everything you play in rings on, and nothing runs away. A tone control in the loop decides which pitches get the long tail.</p>`,
        task: `Find a setting where a click rings for at least <b>1 second</b> and still dies.`,
        start: 'gain=1.3 ms=5 tone=1000',
        check: d => (d.howls ? 'It sings and won\'t stop.' : d.ring < 1 ? `It dies in ${d.ring.toFixed(2)} s. Closer to the edge.` : true),
        hints: ['Between × 1.0 and × 1.2 with these settings.', '× 1.1'],
        solution: 'gain=1.1 ms=5 tone=1000',
      },
      {
        say: `<p>The whole table. Three sources, the columns: a <b>guitar</b>, the output of <b>box 1</b> (a dark 20 ms delay), the output of <b>box 2</b> (a mild fuzz). Three destinations, the rows: the <b>speaker</b> and the inputs of both boxes. The guitar plays for half a second and the bench listens for two.</p>`,
        task: `Patch it so the speaker gets <b>no</b> dry guitar, the sound rings on after the guitar stops, and it is quiet again at the end.`,
        bench: 'lab', panel: 'two seconds at the speaker', tools: () => ({ play: m => { const r = H.runMatrix(m); return `sound ${r.sound.toFixed(2)}, just after ${r.after.toFixed(3)}, at the end ${r.end.toFixed(3)}`; } }),
        figure: r => { const m = r && r.ok && r.vars.m, w = Array.isArray(m) && m.length === 3 && m.every(q => list(q) && q.length === 3) ? H.runMatrix(m, { wave: true }).wave : [0, 0], o = []; for (let i = 0; i < w.length; i += 8) o.push(500 + w[i] * 90); return trace(o, 'the guitar stops a quarter of the way in'); },
        code: PATCH(['1, 0, 0', '0, 0, 0', '0, 0, 0']) + 'print(play(m))\n',
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          const m = r.vars.m; if (!Array.isArray(m) || m.length !== 3 || !m.every(q => list(q) && q.length === 3)) return 'm should be three rows of three numbers.';
          const x = H.runMatrix(m);
          return x.dry > 1e-6 ? 'The dry guitar is still in the speaker: look at the first row.' : x.sound < 0.02 ? 'Nothing reaches the speaker.' : x.end > 0.05 ? 'At the end it is still sounding by itself: the loop is too strong.' : x.after < 0.02 ? 'It stops with the guitar. Something has to go round.' : true;
        },
        hints: ['Guitar into box 1, box 1 into box 2, box 2 to the speaker.', 'Then a little of box 2 back into box 1: 0.6 rings, 0.9 runs away.'],
        solution: PATCH(['0, 0, 1', '1, 0, 0.6', '0, 1, 0']) + 'print(play(m))\n',
      },
      {
        say: '<p>With real cables, one rule. An input may be shared: one output can feed several inputs. Not the other way round.</p>',
        quiz: {
          q: 'Two pedal outputs are joined straight into one jack with a splitter cable. What is wrong?',
          options: ['each output drives against the other: distortion, less level, and strain on both', 'nothing, sound simply adds up', 'the pitch doubles', 'it only fails in stereo'],
          answer: 0, why: 'Each output tries to hold the wire at its own voltage through a small resistance. A resistor in each lead, 1 kΩ to 10 kΩ, makes it a mixer. Turn the speakers down before you patch any loop.',
          wrong: { 1: 'It adds up when each has its own resistor to push through.', 2: 'Levels fight, pitches don\'t change.', 3: 'Any two outputs will do it.' },
        },
      },
    ],
    outro: 'Loop gain decides whether, delay decides which pitch, tone decides how it sounds. An old mixer with its sends plugged into its own channels is an instrument already. Keep a hand on the master and a limiter before your ears.',
  },
  // ------------------------------------------------------------------ 22
  {
    id: 'build', title: 'power, noise and building it properly', minutes: 18, bench: 'lab',
    blurb: 'ground wires that aren\'t zero, a quiet adapter, and finding solder faults',
    steps: [
      {
        say: `<p>A ground wire is a resistor too, a small one. If the speaker's current returns through the same thin wire as the microphone's ground, the microphone's zero moves with every beat, and the amplifier makes that movement louder.</p>
          <pre>error out = current × wire ohms × gain</pre>`,
        task: `Write <code>groundError(ma, ohms, gain)</code>, in volts.`,
        code: `function groundError(ma, ohms, gain) {\n  return 0\n}\n\nprint(groundError(200, 0.05, 200))\n`,
        ...tabled('groundError', [[200, 0.05, 200], [200, 0.005, 200], [5, 0.05, 200]], H.groundVolts),
        card: '<p>Row one: 200 mA of speaker current, a thin 5 cm of shared wire, a gain of 200. Two volts of rubbish. Often it feeds back and the amplifier putters like a small engine: "motorboating". The cure is a separate return for the speaker, straight to the battery.</p>',
        hints: ['ma / 1000 * ohms * gain'],
        solution: `function groundError(ma, ohms, gain) {\n  return ma / 1000 * ohms * gain\n}\n\nprint(groundError(200, 0.05, 200))\n`,
      },
      {
        say: `<p>A finished piece that runs for weeks in a gallery needs an adapter: a sealed one, bought, with a safety mark. The mains stays inside it. Simple old ones deliver bumps, 100 a second, with a capacitor filling the gaps:</p>
          <pre>farads = amps × 0.01 s ÷ allowed sag in volts</pre>
          <p>Measure an adapter before you trust it. An unregulated "9 V" can stand at 13 V when little is drawn, and the plug's plus may be on the outside.</p>`,
        task: `Write <code>reservoir(ma, sag)</code> in <b>microfarads</b>.`,
        code: `function reservoir(ma, sag) {\n  return 0\n}\n\nprint(reservoir(100, 1), 'uF')\n`,
        ...tabled('reservoir', [[100, 1], [100, 0.1], [500, 1]], (ma, s) => H.reservoir(ma, s) * 1e6),
        card: '<p>Row two shows why nobody does it with capacitors alone: a regulator after a modest one is smaller. A 7809 needs at least about 2 V more than it gives, even at the bottom of the sag.</p>',
        hints: ['Amps are ma / 1000, and the answer times a million.', 'ma / 1000 * 0.01 / sag * 1e6'],
        solution: `function reservoir(ma, sag) {\n  return ma / 1000 * 0.01 / sag * 1e6\n}\n\nprint(reservoir(100, 1), 'uF')\n`,
      },
      {
        bench: null,
        say: '<p>Sooner or later somebody snaps the battery on backwards. Most chips die from that in under a second.</p>',
        quiz: {
          q: 'A diode protects an instrument that runs on four AA cells and stops working below 4.5 V. Which way?',
          options: ['a Schottky diode in series with the plus lead', 'an ordinary 1N4148 in series', 'no diode, a label on the lid', 'a diode across the supply and nothing else'],
          answer: 0, why: 'In series, the wrong way round simply does nothing. A Schottky costs about 0.3 V where a plain silicon diode costs 0.7 V: on 6 V that is hours of battery life.',
          wrong: { 1: 'It protects, but it takes 0.7 V from cells that have little to spare, and a 1N4148 is rated for only 200 mA or so.', 2: 'People change batteries in the dark, backstage.', 3: 'It shorts a reversed battery: fine with a fuse in front, hot without one.' },
        },
      },
      {
        bench: null,
        say: `<p>From breadboard to <b>perfboard</b>: heat the joint, not the solder. Iron on pad and leg for a second, feed solder into the joint, take the solder away, then the iron. A good joint is a shiny little volcano. A ball means the pad was cold. Open a window, wash your hands, wear glasses when you cut legs.</p>`,
        quiz: {
          q: 'In which order do you fill the board?',
          options: ['sockets and wires, then resistors and capacitors, test the supply, chips last', 'chips first, since they matter most', 'everything, then switch on', 'speaker and pots first, to check the size'],
          answer: 0, why: 'With empty sockets you can measure every supply pin before anything can be harmed. And keep the breadboard version working beside you: when the board is silent, compare the two, point by point.',
          wrong: { 1: 'They would sit through all the heat, and through the first wiring mistake.', 2: 'One mistake among forty joints. Test in stages and it is one among five.', 3: 'Plan the box early, but wires to pots go on late: they break when the board is turned over and over.' },
        },
      },
      {
        say: `<p><b>The last hunt.</b> A new board is silent. Battery out, meter on the setting that <b>beeps</b> when two points are joined. The program below asks for every joint that should exist, and finds none missing. The board is still wrong: solder also makes joints nobody asked for.</p>
          <p>You have <code>joins</code> (the pairs that should be connected), <code>pads</code> (all nine points) and <code>net</code>: points that belong together have the same name in it.</p>`,
        task: `Make <code>wrong(beep)</code> test <b>every pair</b> and list those where the beep and the plan disagree, as <code>'a b'</code>. It is tried on two boards.`,
        tools: () => ({ joins: H.JOINS, pads: H.PADS, net: H.groups(H.JOINS), beep: H.beeper(H.BOARDS.yours) }),
        code: TESTER(JOINED),
        check: r => {
          const no = ran(r, 'wrong'); if (no) return no;
          const key = s => String(s).split(/[ ,]+/).sort().join(' ');
          for (const [name, b] of [['the silent board', 'yours'], ['a second board', 'other'], ['a good board', 'good']]) {
            const got = call(r, 'wrong', H.beeper(H.BOARDS[b])), want = H.wrongPairs(H.BOARDS[b]).map(p => key(p.join(' ')));
            if (!Array.isArray(got)) return 'wrong should return a list.';
            const g = [...new Set(got.map(key))], miss = want.filter(w => !g.includes(w)), extra = g.filter(x => !want.includes(x));
            if (miss.length) return `On ${name} it misses ${miss.length} pair${miss.length > 1 ? 's' : ''}, for example ${miss[0]}.`;
            if (extra.length) return `On ${name} it accuses ${extra[0]}, which is fine.`;
          }
          return true;
        },
        hints: ['Two loops over pads: i, and k from i + 1.', 'A pair should beep when net[a] === net[b]. It is wrong when beep(a, b) says something else.'],
        solution: TESTER(ALLPAIRS),
        card: '<p>The silent board has one solder bridge, between pins 3 and 4. It shows up as four wrong pairs, because everything on either side is now joined.</p>',
      },
    ],
    outro: 'If it goes into a metal box, stand the board on spacers and connect the metal to ground in one place. If it goes into a biscuit tin, line the tin. Then label it: supply, polarity, your name.',
  },
  // ------------------------------------------------------------------ 23
  {
    id: 'handheld', title: 'capstone: a battery instrument', minutes: 30, bench: 'lab',
    blurb: 'disc, preamp, fuzz, tone, amplifier, speaker: designed, measured and written down',
    steps: [
      {
        ...onDesign,
        say: `<p>One complete instrument: a box you scratch, tap and bow, with its own speaker. The chain:</p>
          <pre>disc → resistor rin and op-amp (gain 1 + rf / r1)\n     → two diodes → tone (toneR, toneC) → volume\n     → LM386 → cout → 8 ohm speaker</pre>
          <p>Every part of it is in this module. The bench works out what your values do. Begin at the disc, 20 nF.</p>`,
        task: `As drawn it loses its bass at once. Choose <code>rin</code> so the disc's own corner is at <b>10 Hz or lower</b>, and no more than 10 MΩ.`,
        code: DESIGN(FIRST, `\nlet r = instrument(design)\nprint('corner at the disc:', r.low1.toFixed(1), 'Hz')\n`),
        check: measured((m, d) => (m.low1 > 10 ? `The corner at the disc is ${m.low1.toFixed(1)} Hz.` : d.rin > 10e6 ? 'Low enough long ago: over 10 MΩ it only collects hum.' : true)),
        hints: ['1 / (2 × π × rin × 20 nF)', '1e6 is one megohm.'],
        solution: DESIGN(S1, `\nlet r = instrument(design)\nprint('corner at the disc:', r.low1.toFixed(1), 'Hz')\n`),
      },
      {
        ...onDesign,
        say: `<p>Now the gain. The diodes hold the signal at about 0.6 V, whatever arrives. A gentle tap (20 mV) should come <b>near</b> them, so that a harder one goes in: soft playing clean, hard playing dirty, from the same knob.</p>`,
        task: `Choose <code>rf</code> so a gentle tap measures <b>0.4 to 0.55 V</b> at the diodes.`,
        code: DESIGN(S1, `\nlet r = instrument(design)\nprint('gain', r.pre, 'gives', r.boxed.toFixed(2), 'V')\n`),
        check: measured(m => (m.low1 > 10 ? 'Keep the disc\'s corner under 10 Hz.' : m.boxed < 0.4 ? `${m.boxed.toFixed(2)} V: too timid to reach the diodes.` : m.boxed > 0.55 ? `${m.boxed.toFixed(2)} V: even a gentle tap is squashed flat.` : true)),
        hints: ['20 mV × 34 is 0.68 V, which the diodes round off to about 0.49.', 'rf 33 kΩ with r1 1 kΩ.'],
        solution: DESIGN(S2, `\nlet r = instrument(design)\nprint('gain', r.pre, 'gives', r.boxed.toFixed(2), 'V')\n`),
      },
      {
        ...onDesign,
        say: `<p>Two filters are left. The tone filter takes the needles off the fuzz. The big capacitor to the speaker keeps DC out of the coil, and it meets only <b>8 Ω</b>, so it has to be large.</p>`,
        task: `Let the whole instrument run from <b>90 Hz or lower</b> up to somewhere between <b>3000 and 6000 Hz</b>.`,
        code: DESIGN(S2, TELL),
        check: measured(m => bandOk(m) || true),
        hints: ['toneC: 1 / (2 × π × 10 kΩ × 4 kHz) is about 4 nF.', '4.7e-9 for toneC, 250e-6 for cout.'],
        solution: DESIGN(S3, TELL),
      },
      {
        ...onDesign,
        say: `<p>The LM386 is a whole amplifier in eight legs: at least a gain of 20. On 9 V it gives 8 Ω about 2.8 V at the peak, half a watt. Ask for more and it clips too, less prettily than your diodes.</p>
          <p>Any 50 kΩ or smaller volume pot suits its input. <code>volume</code> is where the pot stands.</p>`,
        task: `Set <code>volume</code> so a <b>hard</b> hit stays clean at the speaker and still makes <b>0.25 W</b> or more.`,
        code: DESIGN(S3, TELL),
        check: measured(m => bandOk(m) || (m.clipped ? `A hard hit asks for ${m.hard.toFixed(1)} V, and ${H.MOST} is all there is.` : m.watts < 0.25 ? `Clean, but only ${m.watts.toFixed(2)} W.` : true)),
        hints: ['Hard hit at the diodes: 0.6 V. Times 20 is 12. How much of that is allowed?', '0.2'],
        solution: DESIGN(S4, TELL),
      },
      {
        ...onDesign,
        say: `<p>Then the battery. Playing one second in five, it draws the idle current of both chips plus the speaker's share. A 9 V block holds about 500 mAh, an AA cell about 2000. The voltage is the same for six AA in a row; the weight isn't.</p>`,
        task: `It should last a <b>40-hour</b> exhibition week, with everything else still right.`,
        code: DESIGN(S4, TELL),
        check: measured(m => bandOk(m) || (m.clipped ? 'It clips again.' : m.watts < 0.25 ? `Only ${m.watts.toFixed(2)} W: don't buy hours with silence.` : m.hours < 40 ? `${Math.round(m.hours)} hours.` : true)),
        hints: ['Count: 500 mAh divided by about 26 mA.', "pack: 'six'"],
        solution: DESIGN(S5, TELL),
      },
      {
        say: `<p><b>A wiring list with two mistakes.</b> The LM386 seen from above, notch up: pin 1 is top left, 1 to 4 go down the left side, 5 to 8 come up the right. The data sheet says: 1 and 8 gain, 2 minus input, 3 plus input, 4 ground, 5 output, 6 supply, 7 bypass.</p>
          <p>Lists like this one get copied from page to page, mistakes included. Printed books have them too. The maker's data sheet is the one to trust.</p>`,
        task: `Correct the list.`,
        code: PINS_CODE([2, 1]),
        check: r => { if (!r.ok) return 'It didn\'t run yet: the console says why.'; const p = r.vars.pins || {}; for (const k in PIN_WANT) if (p[k] !== PIN_WANT[k]) return `${k} is on pin ${p[k]}: compare that with the data sheet.`; return true; },
        hints: ['Which number does the data sheet give for ground?', 'Pin 1 is for setting the gain. The minus input is its neighbour.'],
        solution: PINS_CODE([4, 2]),
      },
      {
        say: `<p>Last, the part people skip: <b>write it down</b>. A list someone else could build from. The bench has started it. Besides your own values it needs the LM386's helpers from the data sheet: <b>10 Ω and 50 nF in series</b> from its output to ground (without them it can squeal too high to hear), and a <b>100 nF</b> capacitor close to each chip's supply pins.</p>
          <p>The usual capacitor values here are 4.7e-9 for the tone and 250e-6 for the speaker.</p>`,
        task: `Complete the list: your four remaining resistors and capacitors, the 10 Ω, the 50 nF, two of 100 nF, and a socket for each chip.`,
        code: PARTS_CODE([['resistor', 1e6, 1], ['resistor', 1000, 1], ['diode', '1N4148', 2], ['chip', 'TL072', 1], ['chip', 'LM386N', 1]]),
        check: r => {
          if (!r.ok) return 'It didn\'t run yet: the console says why.';
          const p = r.vars.parts; if (!Array.isArray(p) || !p.every(Array.isArray)) return 'parts is a list of [what, value, how many].';
          const same = (a, b) => (typeof b === 'number' ? near(+a, b, b * 0.11) : String(a).toLowerCase() === b.toLowerCase());
          for (const [w, v, n] of PARTS_WANT) { const k = p.filter(q => String(q[0]).toLowerCase() === w && same(q[1], v)).reduce((s, q) => s + (+q[2] || 0), 0); if (k < n) return `Missing: ${n - k} × ${w} ${typeof v === 'number' ? E.si(v, w === 'resistor' ? 'Ω' : 'F') : v}.`; }
          return true;
        },
        hints: ["Resistors: 33e3 (rf), 10e3 (tone), 10. Capacitors: 4.7e-9, 250e-6, 50e-9, and 100e-9 twice.", "['socket', '8 pin', 2]"],
        solution: PARTS_CODE(PARTS_WANT),
        card: '<p>Around it: a 27 mm piezo disc, a 10 kΩ pot, an 8 Ω speaker, a holder for six AA cells, a switch, perfboard, a box. The op-amp works on a single supply, so it also needs the half-supply bias from "op-amps": two equal resistors and a capacitor.</p>',
      },
    ],
    outro: `You have designed an instrument, checked its bass, level, power and battery, corrected its wiring list and written its parts down. Build it on a breadboard first, one stage at a time, and measure each stage against these numbers. The simulation knows nothing about your box or your hands, and that is the part worth building it for.`,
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
