// Chapter 1, the chain: what the numbers mean, levels, gain, impedance, cables.
import * as D from '../spectra/dsp.js';
import { calc, lab, quiz, read, dB } from './kit.js';

const CHAIN = {
  kind: 'graph', directed: true, title: 'from the source to your ears',
  nodes: [['source', 0, 0], ['preamp', 1, 0], ['power amp', 2, 0], ['speaker', 2, 1], ['room', 1, 1], ['ear', 0, 1]].map(([id, x, y]) => ({ id, label: id, x, y })),
  edges: [['source', 'preamp'], ['preamp', 'power amp'], ['power amp', 'speaker'], ['speaker', 'room'], ['room', 'ear']],
  frames: [
    { marks: { source: 'here' }, say: 'A record, a file or a tape becomes a small voltage.' },
    { marks: { preamp: 'here' }, say: 'The preamp picks a source, sets the volume, and for records adds gain and a filter.' },
    { marks: { 'power amp': 'here' }, say: 'The power amp turns volts into volts with current behind them.' },
    { marks: { speaker: 'here' }, say: 'The speaker turns electricity into moving air. This link usually adds the most distortion.' },
    { marks: { room: 'here' }, say: 'The room adds its reflections. In the bass it can change the level by 10 dB or more.' },
    { marks: { ear: 'here' }, say: 'You hear the sum, and expectation takes part in what you hear.' },
  ],
};

export const fidelity = {
  id: 'fidelity', title: 'what high fidelity means', minutes: 18, bench: 'calc', lang: 'js',
  chapter: 'the chain', chapterNote: 'what every box between the source and your ears does, in numbers',
  blurb: 'a chain of boxes, and the numbers that say how little each one changes',
  steps: [
    read(`<p>Play a record. A needle moves, and a moment later the air in the room moves in nearly the same way. Between the
      two stand several boxes, one after another. We call that row the <b>chain</b>.</p>
      <p><b>High fidelity</b> means faithful: what comes out is a good copy of what went in. Each box can fail in a few plain
      ways. It can make some frequencies louder than others, add tones that weren't there, or add noise. The numbers
      on a data sheet describe those failures.</p>
      <p>Faithful and enjoyable are two different questions. You may love a system that isn't accurate. This module helps
      you know which of the two you are choosing.</p>`, CHAIN),
    calc(`<p>Ears judge loudness by ratios, so audio uses the <b>decibel</b>, dB: a logarithm of a ratio. For <b>voltages</b> it is
      20 times the base-10 logarithm of the ratio. For <b>powers</b> it is 10 times.</p>
      <p>Why two? Power goes with voltage squared. Double the voltage and you get four times the power. Both ways of counting
      say 6 dB for that one change.</p>`,
    'Write both functions. Check yourself: twice the volts and four times the watts should print the same number.',
    `
function dbVolts(v, reference) {
  ⟪return 20 * Math.log10(v / reference)¦return v / reference       // your turn⟫
}
function dbWatts(w, reference) {
  ⟪return 10 * Math.log10(w / reference)¦return w / reference       // your turn⟫
}
print('2 V against 1 V:', dbVolts(2, 1), 'dB')
print('4 W against 1 W:', dbWatts(4, 1), 'dB')
print('100 W against 50 W:', dbWatts(100, 50), 'dB')
`, [['dbVolts(2, 1)', 6.0206, 'Twice the volts should be about 6 dB.'], ['dbVolts(0.1, 1)', -20, 'A tenth of the volts is −20 dB.'],
      ['dbWatts(4, 1)', 6.0206, 'Four times the power should be about 6 dB too.'], ['dbWatts(100, 50)', 3.0103, 'Twice the power is 3 dB.']],
    ['<code>Math.log10(x)</code> is the base-10 logarithm.', '<code>return 20 * Math.log10(v / reference)</code>, and 10 for the watts.']),
    calc(`<p>First failure: some frequencies come out louder than others. A <b>frequency response</b> lists the level at each
      frequency. "20 Hz to 20 kHz" on a box says nothing by itself, because nearly anything makes <i>some</i> sound there. It
      needs a tolerance: "within ±3 dB".</p>
      <p>The smallest honest ± is half the distance between the loudest and the quietest point.</p>`,
    'Write <code>tolerance(levels)</code>: half the distance between the highest and the lowest level in the list.',
    `
// a made-up speaker, level in dB at ten frequencies
const levels = [-9, -3, 0, 1, 0, -1, 2, 1, 0, -4]

function tolerance(levels) {
  ⟪return (Math.max(...levels) - Math.min(...levels)) / 2¦return Math.max(...levels)     // your turn⟫
}
print('everything: plus or minus', tolerance(levels), 'dB')
print('without the ends:', tolerance(levels.slice(1, 9)), 'dB')
`, [['tolerance([-9, -3, 0, 1, 2, -4])', 5.5, 'From −9 up to 2 is 11 dB, and half of that is 5.5.'], ['tolerance([0, -1, 2, -3])', 2.5, 'The highest is 2 and the lowest −3.'], ['tolerance([4, 5])', 0.5, 'A speaker that is 4 to 5 dB up everywhere is nearly flat: only the differences count.']],
    ['<code>Math.max(...levels)</code> spreads the list out and gives the biggest.', 'Subtract the smallest from the biggest, then halve.']),
    lab(`<p>Second failure: new tones. Send one clean tone in, and a box that bends the wave gives back extra tones at 2, 3, 4 times
      the frequency: <b>harmonics</b>. <b>Total harmonic distortion</b>, THD, is the size of all the extra tones together, next to the
      size of the first one.</p>
      <p>Separate tones add up as squares: square each, add, take the root. The lab lends <code>strength(x, f)</code>, how
      much of frequency f is in the sound x.</p>`,
    'Finish <code>thd(x, f)</code> with harmonics 2 to 6. Give back a ratio, so 0.05 means 5%.',
    `
let x = new Float64Array(SR / 2)
for (let n = 0; n < x.length; n++) {
  let s = 0.5 * Math.sin(2 * Math.PI * 1000 * n / SR)
  x[n] = s + 0.12 * s * s + 0.2 * s * s * s   // a bent box
}

function thd(x, f) {
  let sum = 0
  for (let h = 2; h <= 6; h++) {
    ⟪sum += strength(x, h * f) ** 2¦sum += 0        // your turn⟫
  }
  ⟪return Math.sqrt(sum) / strength(x, f)¦return sum⟫
}

print('THD', 100 * thd(x, 1000), '%')
show(x, { top: 7000 })
`, r => {
      for (const [a, b] of [[0.03, 0.04], [0.01, 0]]) {
        const x = Float64Array.from({ length: 24000 }, (_, n) => { const p = 2 * Math.PI * 500 * n / D.SR; return 0.4 * (Math.sin(p) + a * Math.sin(2 * p) + b * Math.sin(3 * p + 1)); });
        const g = r.call('thd', x, 500), want = Math.hypot(a, b); if (g.error) return g.error;
        if (!(Math.abs(g.value - want) < 0.0005)) return `A tone with ${a * 100}% of the second harmonic and ${b * 100}% of the third has a THD of ${want}. Yours says ${g.value}. Squares first, then the root, then divide by the first tone.`;
      }
      return true;
    }, ['The harmonic number h sits at <code>h * f</code> hertz.', 'In the loop <code>sum += strength(x, h * f) ** 2</code>. At the end <code>Math.sqrt(sum) / strength(x, f)</code>.']),
    calc(`<p>Third failure: noise. Every box hisses a little. A <b>signal-to-noise ratio</b> of 90 dB says the hiss is 90 dB below the
      signal, so its level is −90 dB.</p>
      <p>Noises that have nothing to do with each other add as <b>powers</b>. To add levels in dB, turn each back into a power,
      <code>10 ** (level / 10)</code>, add, and go back to dB.</p>`,
    'Write <code>total(levels)</code>. Then see what a better DAC would do for this chain.',
    `
function total(levels) {
  let power = 0
  for (const level of levels) ⟪power += 10 ** (level / 10)¦power += level        // your turn⟫
  return ⟪10 * Math.log10(power)¦power⟫
}
print('phono, preamp, amp:', total([-70, -95, -100]))
print('a quieter preamp:', total([-70, -120, -100]))
print('two equal ones at -90:', total([-90, -90]))
`, [['total([-90, -90])', -86.99, 'Two equal noises make twice the power, 3 dB more: about −87.', 0.05], ['total([-70, -95, -100])', -69.982, 'The −70 one decides nearly everything.', 0.02], ['total([-60])', -60, 'One noise by itself should stay what it is.', 0.01]],
    ['A level of −90 dB is a power of <code>10 ** (-9)</code>.', '<code>power += 10 ** (level / 10)</code> and at the end <code>10 * Math.log10(power)</code>.']),
    quiz('<p>You are choosing between two small speakers, both made up. Read the two sheets as a buyer.</p>', 'Which sheet tells you more about the sound?', [
      '"30 Hz to 25 kHz, 200 W, premium drivers"', '"55 Hz to 20 kHz within ±2 dB, 86 dB at 2.83 V and 1 m, below 1% THD above 100 Hz at 90 dB"', 'They say the same. The first one simply goes lower'], 1,
    'A range with a tolerance, a level with its voltage and distance, a distortion with its frequency and level. Every number says how it was measured, so you can compare it.',
    { 0: 'At 30 Hz it may be 20 dB down. Without a tolerance the range promises nothing, and 200 W says what it survives, not how it sounds.', 2: 'The first gives no tolerance, so you can\'t know that it goes lower.' }),
  ],
  outro: 'You can read a data sheet now: response with a tolerance, distortion, noise. The weakest link sets the total.',
};

export const levels = {
  id: 'levels', title: 'sources and their levels', minutes: 16, bench: 'calc', lang: 'js',
  blurb: 'from a third of a millivolt to twenty volts, and why studio cables have three pins',
  steps: [
    read(`<p>Touch the needle of a moving-coil cartridge and it makes about a third of a thousandth of a volt. A power amp may
      put 20 volts on a speaker. The chain spans a factor of about 60 000.</p>
      <p>These are typical sizes. A <b>line</b> input wants the third or fourth row. A record player gives the first or second,
      and needs a <b>phono preamp</b> before it can join.</p>`, {
      kind: 'table', title: 'typical levels, rms (the size of a wave as steady heating volts)', columns: ['what', 'volts', 'where'],
      rows: [['moving coil (MC) cartridge', '0.0003', 'phono'], ['moving magnet (MM) cartridge', '0.005', 'phono'], ['home line level, −10 dBV', '0.316', 'RCA sockets'], ['studio line level, +4 dBu', '1.228', 'XLR or jack'], ['CD player, loudest', '2', 'RCA sockets'], ['50 W into 8 ohms', '20', 'speaker posts']] }),
    calc(`<p>Two references for volts are in use. <b>dBV</b> counts from 1 V. <b>dBu</b> counts from 0.7746 V, the voltage that puts a
      thousandth of a watt into 600 ohms, a habit left from telephone lines.</p>
      <p>To go back from dB to volts, turn the formula round: <code>reference * 10 ** (dB / 20)</code>.</p>`,
    'Write the two that turn dB into volts.',
    `
const U = Math.sqrt(0.6)       // 0.7746 V, the reference of dBu

function voltsFromDbv(db) { return ⟪10 ** (db / 20)¦db⟫ }
function voltsFromDbu(db) { return ⟪U * 10 ** (db / 20)¦db⟫ }

print('home, -10 dBV:', voltsFromDbv(-10), 'V')
print('studio, +4 dBu:', voltsFromDbu(4), 'V')
`, [['voltsFromDbv(-10)', 0.31623, 'Ten dB below one volt is about 0.316 V.'], ['voltsFromDbv(6)', 1.9953, 'Six dB above one volt is about two volts.'], ['voltsFromDbu(4)', 1.228, 'Start from 0.7746, not from 1.'], ['voltsFromDbu(0)', 0.7746, '0 dBu is the reference itself.']],
    ['<code>10 ** x</code> is ten to the power x.', '<code>U * 10 ** (db / 20)</code>']),
    calc(`<p>A bug to find. A studio recorder (+4 dBu) plays into a home amplifier made for −10 dBV. Somebody wrote a line to work out how
      much too loud that is, and got 14 dB. The amplifier disagrees.</p>
      <p>4 and −10 are counted from two different zeros, like degrees Celsius and Fahrenheit.</p>`,
    'Repair <code>difference</code> so that it compares volts with volts.',
    `
const U = Math.sqrt(0.6)

// how many dB hotter is a level in dBu than one in dBV?
function difference(dbu, dbv) {
  ⟪const a = U * 10 ** (dbu / 20), b = 10 ** (dbv / 20)
  return 20 * Math.log10(a / b)¦return dbu - dbv⟫
}
print(difference(4, -10), 'dB too hot')
`, [['difference(4, -10)', 11.782, 'Turn both into volts first. The answer is a little under 12.', 0.2], ['difference(0, 0)', -2.2185, '0 dBu is 0.7746 V and 0 dBV is 1 V, so they are not equal.', 0.2]],
    ['Compute the volts of each, then 20 times the logarithm of their ratio.', 'Or notice that the two zeros are always 2.218 dB apart.']),
    calc(`<p>How much must a phono preamp amplify? Divide the volts you want by the volts you have, and say it in dB. That is its
      <b>gain</b>.</p>`,
    'Write <code>gainDb(have, want)</code> and compare what the two kinds of cartridge need.',
    `
function gainDb(have, want) {
  return ⟪20 * Math.log10(want / have)¦0        // your turn⟫
}
print('MM, 5 mV to 0.316 V:', gainDb(0.005, 0.316), 'dB')
print('MC, 0.3 mV to 0.316 V:', gainDb(0.0003, 0.316), 'dB')
`, [['gainDb(0.005, 0.316)', 36.01, 'Volts wanted over volts you have, then 20 log10.', 0.3], ['gainDb(0.0003, 0.316)', 60.45, 'A thousand times is 60 dB.', 0.3], ['gainDb(2, 1)', -6.0206, 'If you have more than you want, the gain is negative.', 0.3]],
    ['<code>20 * Math.log10(want / have)</code>']),
    lab(`<p>A long cable is an antenna for mains hum. An ordinary RCA cable, <b>unbalanced</b>, carries one signal wire and a
      shield, and the input can't tell hum from music.</p>
      <p>A <b>balanced</b> cable has two signal wires. The second one carries the music upside down. Hum falls on both
      wires equally. The input takes the difference, and the hum goes away.</p>`,
    'Write <code>receive(hot, cold)</code>, sample by sample. Then press play: the first half is one wire, the second is your result.',
    `
let hot = [], cold = []
for (let n = 0; n < SR; n++) {
  let hum = 0.3 * Math.sin(2 * Math.PI * 50 * n / SR)
  hot.push(tune[n] * 0.5 + hum)
  cold.push(-tune[n] * 0.5 + hum)
}

function receive(hot, cold) {
  let out = new Float64Array(hot.length)
  for (let n = 0; n < out.length; n++) {
    out[n] = ⟪hot[n] - cold[n]¦hot[n]           // your turn⟫
  }
  return out
}

let clean = receive(hot, cold)
print('hum on one wire:', strength(hot, 50))
print('after:', strength(clean, 50))
play([...hot, ...clean])
`, r => {
      const mk = s => Array.from({ length: 24000 }, (_, n) => s * 0.2 * Math.sin(2 * Math.PI * 440 * n / D.SR) + 0.3 * Math.sin(2 * Math.PI * 50 * n / D.SR));
      const g = r.call('receive', mk(1), mk(-1)); if (g.error) return g.error;
      if (!D.isList(g.value) || g.value.length !== 24000) return 'It should give back one sample for every pair.';
      const hum = D.level(g.value, 50), sig = D.level(g.value, 440);
      if (hum > 0.001) return `The hum at 50 Hz still measures ${hum.toFixed(3)}. It is the same on both wires: which operation makes equal things vanish?`;
      return sig > 0.05 ? true : 'The hum is gone, and so is the music.';
    }, ['Equal things vanish when you subtract them.', '<code>hot[n] - cold[n]</code>. The music doubles, because minus a minus is a plus.']),
    quiz('<p>Your player and amplifier stand on one shelf with 1 m of RCA cable between them. There is no hum. Both also have XLR sockets.</p>', 'What will changing to the balanced sockets do for the sound?', [
      'Remove hum that you couldn\'t hear, and make everything cleaner', 'Probably nothing to do with quality. The XLR output is often 6 dB louder, and louder alone is easy to mistake for better', 'Double the bandwidth, because there are two wires'], 1,
    'Balanced wiring solves a problem of long cables and ground loops. If you compare the two, match the levels first.',
    { 0: 'If no hum was audible, removing it changes nothing you can hear.', 2: 'Both wires carry the same music. The second one is there for the subtraction.' }),
  ],
  outro: 'Levels are volts. Compare them from the same zero, and use two wires where hum is a problem.',
};

export const gain = {
  id: 'gain', title: 'gain structure', minutes: 15, bench: 'calc', lang: 'js',
  blurb: 'loud enough to beat the hiss, quiet enough not to clip, at every box',
  steps: [
    calc(`<p>Think of water going through a row of pipes. Each box makes the signal bigger or smaller, and each has a ceiling, the most
      volts it can put out. Setting every box so that nothing hits the ceiling and nothing sinks into the hiss is called
      <b>gain structure</b>.</p>`,
    'Write <code>walk(volts, stages)</code>: a list of the volts after each stage. A stage has its gain in dB.',
    `
const chain = [
  { name: 'phono', gain: 40, max: 9 },
  { name: 'volume', gain: -20, max: 9 },
  { name: 'line amp', gain: 12, max: 9 },
  { name: 'power amp', gain: 29, max: 28 },
]
function walk(volts, stages) {
  const out = []
  for (const s of stages) {
    ⟪volts = volts * 10 ** (s.gain / 20)
    ¦// your turn: change volts by this stage's gain
    ⟫out.push(volts)
  }
  return out
}
const v = walk(0.005, chain)
chain.forEach((s, i) => print(s.name, v[i], 'V'))
`, [['walk(0.005, [{ gain: 40 }, { gain: -20 }, { gain: 12 }])', [0.5, 0.05, 0.19905], '40 dB is 100 times: 5 mV becomes 0.5 V. Each stage starts from the one before.'], ['walk(1, [{ gain: 6 }])', [1.9953], '6 dB is about twice.']],
    ['A gain in dB becomes a factor with <code>10 ** (gain / 20)</code>.', '<code>volts = volts * 10 ** (s.gain / 20)</code>']),
    calc(`<p>Push a stage over its ceiling and the tops of the wave are cut flat. That is <b>clipping</b>, and no later volume knob
      can undo it. A loud record can give five times the level a cartridge is rated for, so ask with the peaks.</p>`,
    'Write <code>firstClip(volts, stages)</code>: the name of the first stage that would go over its <code>max</code>, or <code>\'none\'</code>.',
    `
const chain = [
  { name: 'phono', gain: 60, max: 9 },
  { name: 'volume', gain: -30, max: 9 },
  { name: 'power amp', gain: 29, max: 40 },
]
function firstClip(volts, stages) {
  for (const s of stages) {
    volts *= 10 ** (s.gain / 20)
    ⟪if (volts > s.max) return s.name¦// your turn⟫
  }
  return 'none'
}
print('MC, loud passage:', firstClip(0.003, chain))
print('MM on the MC setting:', firstClip(0.025, chain))
`, [['firstClip(0.025, [{ name: "a", gain: 60, max: 9 }, { name: "b", gain: 0, max: 9 }])', 'a', '25 mV times 1000 is 25 V, over a 9 V ceiling.'], ['firstClip(0.003, [{ name: "a", gain: 60, max: 9 }, { name: "b", gain: 20, max: 9 }])', 'b', 'Stage a gives 3 V and is fine. Stage b would need 30.'], ['firstClip(0.001, [{ name: "a", gain: 60, max: 9 }])', 'none', 'Nothing clips here.']],
    ['Compare <code>volts</code> with <code>s.max</code> inside the loop, after the gain.', '<code>if (volts > s.max) return s.name</code>']),
    calc(`<p>Now the hiss. Each stage adds some noise at its input, and every later stage amplifies the noise of the earlier ones. To
      compare fairly, count each noise at the <i>start</i> of the chain: divide it by all the gain that came before it.</p>
      <p>So a big gain in the first box makes the noise of the later ones small. That's why the first stage gets the quiet,
      expensive transistors.</p>`,
    'Repair <code>noiseAtInput</code>: it forgets to divide by the gain that came before.',
    `
// noise in volts at each stage's own input; gain as a factor
function noiseAtInput(stages) {
  let before = 1, sum = 0
  for (const s of stages) {
    sum += ⟪(s.noise / before) ** 2¦s.noise ** 2⟫
    before *= s.gain
  }
  return Math.sqrt(sum)
}
const quiet = { gain: 100, noise: 0.5e-6 }
const rough = { gain: 10, noise: 10e-6 }
// times a million: in microvolts
print('quiet one first:', noiseAtInput([quiet, rough]) * 1e6)
print('rough one first:', noiseAtInput([rough, quiet]) * 1e6)
`, [['noiseAtInput([{ gain: 100, noise: 5e-7 }, { gain: 10, noise: 1e-5 }]) * 1e6', 0.5099, 'The second noise, 10 µV, stands behind a gain of 100: it counts as 0.1 µV.'], ['noiseAtInput([{ gain: 10, noise: 1e-5 }, { gain: 100, noise: 5e-7 }]) * 1e6', 10.0001, 'With the rough stage first its noise counts in full.', 0.1]],
    ['<code>before</code> holds the gain of everything earlier in the chain.', '<code>sum += (s.noise / before) ** 2</code>']),
    calc(`<p>The volume knob shows whether your gains fit. Suppose full power needs 1.2 V at the power amp, the preamp has 12 dB of gain and the
      player gives 2 V. How far must the knob turn the level <i>down</i> to reach just full power?</p>
      <p>If the answer is −25 dB, all your listening happens in the first few degrees of the knob, where the left and right halves of
      a cheap control match worst.</p>`,
    'Write <code>knobAtFull(source, gain, sensitivity)</code>, in dB. Below zero means turned down.',
    `
function knobAtFull(source, gain, sensitivity) {
  ⟪const atAmp = source * 10 ** (gain / 20)
  return 20 * Math.log10(sensitivity / atAmp)¦return 0        // your turn⟫
}
print('2 V player, 12 dB preamp:', knobAtFull(2, 12, 1.2))
print('the same with a 0 dB preamp:', knobAtFull(2, 0, 1.2))
print('a quiet phono stage, 0.3 V:', knobAtFull(0.3, 12, 1.2))
`, [['knobAtFull(2, 12, 1.2)', -16.437, 'The preamp would give about 8 V with the knob fully up, and 1.2 are needed.', 0.5], ['knobAtFull(2, 0, 1.2)', -4.437, 'Without the preamp gain the knob goes 12 dB higher.', 0.5], ['knobAtFull(0.3, 12, 1.2)', 0.0412, 'With 0.3 V this chain just reaches full power.', 5]],
    ['First the volts that would arrive with the knob fully up.', 'Then 20 log10 of what is needed over what arrives.']),
    quiz('<p>With nothing playing you hear a soft hiss from the tweeter. You turn the volume all the way down. The hiss stays exactly as it was.</p>', 'Where does the hiss come from?', [
      'The phono preamp, because it has the most gain', 'Something after the volume control: the line stage behind it or the power amp', 'The room. Every room has some hiss'], 1,
    'Anything before the knob would have gone down with it. This is the first test in any hunt for noise: which control changes it?',
    { 0: 'It has the most gain, but it stands before the volume control, so its hiss would fade too.', 2: 'It came from the tweeter.' }),
  ],
  outro: 'Put the gain early, leave room for peaks, and let the knob tell you where a noise lives.',
};

const pick = (n, name) => ({ x: Array.from({ length: 60 }, (_, i) => i + 1), y: Array.from({ length: 60 }, (_, i) => dB((i + 1) / (i + 1 + n))), name });
export const bridge = {
  id: 'bridge', title: 'impedance between boxes', minutes: 14, bench: 'calc', lang: 'js',
  blurb: 'low out, high in: why one box should hardly notice the next',
  steps: [
    calc(`<p>Every output behaves like a perfect voltage with a resistor in front of it: its <b>output impedance</b>, Zs. Every input
      behaves like a resistor to ground: its <b>input impedance</b>, Zl. Plug them together and the two resistors share the voltage.
      The input gets <code>Zl / (Zs + Zl)</code> of it.</p>
      <p><b>Impedance</b> is resistance that may change with frequency. Its unit is the ohm.</p>`,
    'Write <code>lossDb(zs, zl)</code>: how many dB the pair loses, as a negative number.',
    `
function lossDb(zs, zl) {
  return ⟪20 * Math.log10(zl / (zs + zl))¦0        // your turn⟫
}
print('100 ohm into 47k:', lossDb(100, 47000), 'dB')
print('ten times as big:', lossDb(1000, 10000), 'dB')
print('equal:', lossDb(600, 600), 'dB')
`, [['lossDb(600, 600)', -6.0206, 'Two equal resistors halve the voltage: about −6 dB.'], ['lossDb(1000, 10000)', -0.82785, 'The input gets 10/11 of the voltage.'], ['lossDb(100, 47000)', -0.018461, 'Nearly nothing is lost here.']],
    ['The part that arrives is <code>zl / (zs + zl)</code>.', 'Put that in <code>20 * Math.log10( )</code>.'],
    { fig: { kind: 'plot', title: 'loss when the input is so many times the output impedance', series: [pick(1)], xlabel: 'Zl / Zs', ylabel: 'dB', marks: [{ x: 10, name: '10 times' }] } }),
    calc(`<p>A steady loss of 0.8 dB is only a volume change. The trouble starts when Zs is different at different
      frequencies. Many tube preamps send the signal through a <b>capacitor</b>, a part that passes fast changes and blocks slow
      ones. With the next input it makes a filter that turns the bass down.</p>
      <p>Its <b>corner</b>, where the level is 3 dB down, sits at <code>1 / (2π R C)</code>, R in ohms and C in farads. One
      microfarad is <code>1e-6</code>.</p>`,
    'Write <code>corner(r, c)</code>. Then look what a 10k input does to this made-up tube preamp.',
    `
function corner(r, c) {
  return ⟪1 / (2 * Math.PI * r * c)¦0        // your turn⟫
}
const c = 0.47e-6                    // the capacitor inside
print('into 47k:', corner(47000, c), 'Hz')
print('into 10k:', corner(10000, c), 'Hz')

const bass = r => f =>
  -10 * Math.log10(1 + (corner(r, c) / f) ** 2)
const both = { '47k': bass(47000), '10k': bass(10000) }
plot('level, dB', both, 10, 1000)
`, [['corner(47000, 0.47e-6)', 7.2049, 'Into 47k the corner is near 7 Hz.'], ['corner(10000, 0.47e-6)', 33.863, 'Into 10k it is near 34 Hz, where music lives.'], ['corner(1000, 1e-6)', 159.15, 'One kilohm and one microfarad give 159 Hz.']],
    ['<code>1 / (2 * Math.PI * r * c)</code>']),
    calc(`<p>A bug to find. Somebody feeds two power amps from one preamp with a Y cable. Each amp has a 20k input. They worked out what
      the preamp sees by adding: 40k. In fact the preamp has a <i>harder</i> job than before, because current now has two ways to go.</p>`,
    'Repair <code>together(list)</code> for any number of inputs side by side.',
    `
function together(list) {
  ⟪return 1 / list.reduce((sum, z) => sum + 1 / z, 0)¦return list.reduce((sum, z) => sum + z, 0)⟫
}
print('two amps of 20k:', together([20000, 20000]), 'ohm')
print('10k and 47k:', together([10000, 47000]), 'ohm')
`, [['together([20000, 20000])', 10000, 'Two equal ways for the current: half the impedance.'], ['together([10000, 47000])', 8245.6, 'The answer is always below the smallest one.'], ['together([47000])', 47000, 'One input alone is just itself.']],
    ['Side by side, it is the currents that add. A current is 1 over the impedance.', 'Add up <code>1 / z</code>, then take 1 over the sum.']),
    calc(`<p>The working rule is called <b>bridging</b>: the input should be at least ten times the output impedance, at every frequency
      you care about. A data sheet often gives the output impedance only at 1 kHz.</p>`,
    'Write <code>fits(zs, zl)</code>: true when the input is at least ten times the <i>largest</i> value in the list <code>zs</code>.',
    `
// output impedance at 20 Hz, 1 kHz and 20 kHz (made up)
const tubePre = [3400, 600, 600]
const chipPre = [100, 100, 110]

function fits(zs, zl) {
  return ⟪zl >= 10 * Math.max(...zs)¦zl >= 10 * zs[1]⟫
}
print('tube preamp into 10k:', fits(tubePre, 10000))
print('tube preamp into 47k:', fits(tubePre, 47000))
print('chip preamp into 10k:', fits(chipPre, 10000))
`, [['fits([3400, 600, 600], 10000)', false, 'At 20 Hz this output has 3400 ohms, and ten times that is 34k.'], ['fits([3400, 600, 600], 47000)', true, '47k is more than 34k.'], ['fits([100, 100, 2000], 10000)', false, 'The worst one may sit at any frequency.'], ['fits([100, 100, 110], 10000)', true, 'This one is easy.']],
    ['Find the biggest value first.', '<code>zl >= 10 * Math.max(...zs)</code>']),
    quiz('<p>An old book says that boxes must be <i>matched</i>: a 600 ohm output wants a 600 ohm input. You still find it in forums.</p>', 'What is true for a home system?', [
      'Match them, because matching avoids losses', 'Don\'t match. Bridge: low output impedance into high input impedance. Matching throws half the voltage away', 'It doesn\'t matter, because the volume knob makes up for it'], 1,
    'Matching gives the most <i>power</i>, and it stops echoes on lines many kilometres long, or on digital and radio cables. Between two boxes in a room you want voltage.',
    { 0: 'You just worked out what matching costs: 6 dB.', 2: 'The knob makes up for a level. It can\'t make up for a loss that depends on frequency.' }),
  ],
  outro: 'Low out, high in, ten times or more, and check the bass end.',
};

export const cables = {
  id: 'cables', title: 'cables, with their real numbers', minutes: 17, bench: 'calc', lang: 'js',
  blurb: 'resistance, capacitance, and when each one is big enough to hear',
  steps: [
    calc(`<p>A cable is a long thin piece of copper. Longer means more resistance, thicker means less:
      <code>R = ρ · length / area</code>. The letter ρ (rho) is the <b>resistivity</b> of the metal. For copper it's 1.72e-8 ohm metres.</p>
      <p>This function has a bug. Current goes to the speaker and has to come back.</p>`,
    'Repair <code>resistance(metres, mm2)</code> for a two-wire cable of that length.',
    `
const RHO_CU = 1.72e-8

function resistance(metres, mm2) {
  const area = mm2 * 1e-6              // from mm2 to m2
  return RHO_CU * ⟪2 * metres¦metres⟫ / area
}
print('5 m of 1.5 mm2:', resistance(5, 1.5), 'ohm')
print('5 m of 0.5 mm2:', resistance(5, 0.5), 'ohm')
`, [['resistance(5, 1.5)', 0.11467, 'Five metres there and five metres back.'], ['resistance(10, 4)', 0.086, 'Ten metres of cable hold twenty metres of wire.']],
    ['How many metres of copper does the current pass through?', '<code>2 * metres</code>']),
    calc(`<p>That resistance shares the voltage with the speaker, just like in the last lesson. A speaker's impedance goes up and down with
      frequency, so the loss does too. The cable tilts the response a little. The <i>difference</i> between the largest and the
      smallest loss is what changes the sound.</p>`,
    'Write <code>ripple(r, zmin, zmax)</code>, in dB: the loss at the lowest impedance compared with the loss at the highest, as a positive number.',
    `
function ripple(r, zmin, zmax) {
  ⟪const at = z => 20 * Math.log10(z / (z + r))
  return at(zmax) - at(zmin)¦return 0        // your turn⟫
}
// a speaker that moves between 3.5 and 25 ohms
print('0.11 ohm:', ripple(0.11, 3.5, 25), 'dB')
print('0.7 ohm, thin and long:', ripple(0.7, 3.5, 25), 'dB')
`, [['ripple(0.11, 3.5, 25)', 0.23072, 'About 0.27 dB lost at 3.5 ohms and 0.04 at 25.', 2], ['ripple(0.7, 3.5, 25)', 1.3442, 'The thin one bends the response by more than a decibel.', 2], ['ripple(1, 8, 8)+1', 1, 'A speaker with the same impedance everywhere loses the same everywhere: no ripple.']],
    ['Write the loss at one impedance first: <code>20 * Math.log10(z / (z + r))</code>.', 'Subtract the loss at <code>zmin</code> from the loss at <code>zmax</code>.']),
    calc(`<p>Turn it round and design. You allow a certain loss at the lowest impedance and want to know how thick the copper must be.</p>`,
    'Write <code>area(metres, zmin, maxDb)</code> in mm².',
    `
const RHO_CU = 1.72e-8

function area(metres, zmin, maxDb) {
  // the most resistance the cable may have
  const r = ⟪zmin * (10 ** (maxDb / 20) - 1)¦1                  // your turn⟫
  return RHO_CU * 2 * metres / r * 1e6
}
print('3 m, 4 ohm, 0.2 dB:', area(3, 4, 0.2), 'mm2')
print('12 m, 4 ohm, 0.2 dB:', area(12, 4, 0.2), 'mm2')
`, [['area(5, 4, 0.2)', 1.8461, 'Losing 0.2 dB means (z + r) / z = 10^(0.2/20).'], ['area(12, 4, 0.2)', 4.4307, 'Longer needs thicker, in proportion.'], ['area(5, 8, 0.2)', 0.92305, 'Twice the impedance needs half the copper.']],
    ['(z + r) / z is the ratio, and 20 log10 of it is the loss. Solve for r.', '<code>zmin * (10 ** (maxDb / 20) - 1)</code>']),
    calc(`<p>Between boxes the currents are tiny, so resistance hardly matters. <b>Capacitance</b> can. Two wires side by side store a little charge, about
      100 picofarads (<code>100e-12</code> F) per metre of ordinary screened cable. With the output impedance in front, it turns the
      treble down.</p>
      <p>The formula is the corner you know. This time everything <i>above</i> it gets weaker.</p>`,
    'Write <code>trebleLoss(f, zs, metres, pfPerMetre)</code>, in dB (negative). The level is −10 log10(1 + (f / corner)²).',
    `
function trebleLoss(f, zs, metres, pfPerMetre) {
  ⟪const c = metres * pfPerMetre * 1e-12
  const corner = 1 / (2 * Math.PI * zs * c)
  return -10 * Math.log10(1 + (f / corner) ** 2)¦return 0        // your turn⟫
}
print('player, 100 ohm, 5 m:', trebleLoss(20000, 100, 5, 100))
print('passive volume, 5 m:', trebleLoss(20000, 10000, 5, 100))
`, [['trebleLoss(20000, 10000, 10, 100)', -4.1121, '10k and 1000 pF have their corner at 15.9 kHz.'], ['trebleLoss(20000, 10000, 5, 100)', -1.4447, 'Half the cable moves the corner up to 31.8 kHz.'], ['trebleLoss(20000, 100, 5, 100) * 1e4', -1.7144, 'With 100 ohms the loss is under a thousandth of a dB.', 2]],
    ['First the total capacitance in farads, then the corner, then the level.', '<code>1 / (2 * Math.PI * zs * c)</code>']),
    calc(`<p>Some cables are sold against the <b>skin effect</b>: fast currents crowd towards the outside of a wire, so its middle does less work. The
      effect is real. The depth where the current has fallen to about 37% is <code>√(ρ / (π f μ))</code>, with
      μ = 4π·10⁻⁷ for copper.</p>
      <p>Work out the size, then judge it. A wire of 1.5 mm² has a radius of 0.69 mm.</p>`,
    'Write <code>skin(f)</code>, in millimetres.',
    `
const RHO_CU = 1.72e-8, MU = 4 * Math.PI * 1e-7

function skin(f) {
  return ⟪Math.sqrt(RHO_CU / (Math.PI * f * MU)) * 1000¦0       // your turn⟫
}
print('at 20 kHz:', skin(20000), 'mm')
print('at 1 kHz:', skin(1000), 'mm')
print('at 10 MHz:', skin(10e6), 'mm')
`, [['skin(20000)', 0.46674, 'Root of rho over (pi f mu), then metres to millimetres.'], ['skin(1000)', 2.0873, 'Lower frequencies go deeper.']],
    ['<code>Math.sqrt(RHO_CU / (Math.PI * f * MU))</code> is in metres.']),
    quiz('<p>You have the numbers now. Three upgrades are offered to you. The speakers are 4 ohms and 12 m of 0.75 mm² cable run to them.</p>', 'Which one can change the sound?', [
      'A 1 m player cable of pure silver, with 5% less resistance', 'Speaker cable of 4 mm² instead of 0.75 mm²', 'Speaker cable made of many thin strands against the skin effect, same total copper'], 1,
    'The old run has 0.55 ohm. Into 4 ohms that loses more than 1 dB, and more at some frequencies than at others. Four mm² brings it to about 0.1 ohm. Plain copper will do.',
    { 0: 'The input is 10k or more. A few hundredths of an ohm in front of it are nothing.', 2: 'At 20 kHz the current still fills most of a 0.75 mm² wire, whose radius is 0.49 mm. The thin copper stays the problem.' }),
  ],
  outro: 'Thick enough for the length on the speaker side, short and low in capacitance after a weak output. The rest is plugs that hold.',
};
