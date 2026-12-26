// Chapter 2, the listening end: headphones, a power budget, the room, and trusting your ears.
import * as D from '../spectra/dsp.js';
import * as P from '../spectra/deep.js';
import { freqs } from '../speakers/model.js';
import { calc, lab, quiz, read, dB } from './kit.js';
const one = (v, d = 1) => v.toFixed(d), signed = v => (v > 0 ? '+' : '') + one(v);

export const headphones = {
  id: 'headphones', title: 'headphones and what drives them', minutes: 24, bench: 'calc', lang: 'js',
  blurb: 'loudness from a data sheet, why output impedance matters more here, and how long is too long',
  steps: [
    calc(`<p>A headphone moves a spoonful of air right at your ear, so milliwatts are plenty. Its data sheet gives a <b>sensitivity</b>, for example 100 dB at one
      milliwatt, and an impedance in ohms.</p>
      <p>Players put out volts, though. The power follows from <code>volts² / ohm</code>.</p>`,
    'Write <code>loud(volts, sens, ohm)</code>: the level in dB for a sensitivity given at 1 mW.',
    `
function loud(volts, sens, ohm) {
  const milliwatts = ⟪volts ** 2 / ohm * 1000¦1⟫
  return sens + ⟪10 * Math.log10(milliwatts)¦0⟫
}
print('300 ohm on a phone, 1 V:', loud(1, 100, 300), 'dB')
print(' 32 ohm on a phone, 1 V:', loud(1, 100, 32), 'dB')
`, [['loud(1, 100, 300)', 105.23, 'Watts first, then milliwatts, then 10 log.', 0.2], ['loud(1, 100, 32)', 114.95, 'A low impedance takes more power from the same volts.', 0.2], ['loud(0.1, 100, 32)', 94.95, 'A tenth of the voltage is 20 dB less.', 0.2]],
    ['Power in milliwatts is <code>volts ** 2 / ohm * 1000</code>.', 'Power uses 10 times the logarithm.']),
    calc(`<p>Same sensitivity, same phone, and 10 dB apart. Now turn it round and shop for an amplifier. For short peaks of 115 dB, with music at a sensible level
      underneath, what must it give?</p>
      <p>A high impedance asks for volts. A low one asks for current. They're different amplifiers.</p>`,
    'Write <code>needs(peak, sens, ohm)</code>. Return <code>volts</code> and <code>mA</code>.',
    `
function needs(peak, sens, ohm) {
  const watts = 10 ** ((peak - sens) / 10) / 1000
  const volts = ⟪Math.sqrt(watts * ohm)¦0⟫
  return { volts, mA: ⟪volts / ohm * 1000¦0⟫ }
}
print('300 ohm, 97 dB:', needs(115, 97, 300))
print(' 20 ohm, 90 dB:', needs(115, 90, 20))
`, [['needs(115, 97, 300).volts', 4.351, 'Power is volts² / ohm, so volts is the root of power times ohm.'], ['needs(115, 97, 300).mA', 14.5, 'Ohm\'s law, then times 1000.'], ['needs(115, 90, 20).volts', 2.515, 'The low one needs fewer volts.'], ['needs(115, 90, 20).mA', 125.7, 'The low one needs far more current.']],
    ['<code>Math.sqrt(watts * ohm)</code>', '<code>volts / ohm * 1000</code>']),
    calc(`<p>Many headphones have an impedance that changes with frequency, often with a hill in the bass. The amplifier has some resistance of its own at its
      output. The two divide the voltage, and the headphone gets more where its impedance is high. So the sound changes with the amplifier.</p>`,
    'Write <code>wobble(out, low, high)</code>: how many dB louder the headphone plays where its impedance is <code>high</code> than where it is <code>low</code>.',
    `
function wobble(out, low, high) {
  const part = z => z / (z + out)
  return ⟪20 * Math.log10(part(high) / part(low))¦0  // your turn⟫
}
// a made-up pair: 32 ohm, with a hill of 120 ohm at 90 Hz
for (const out of [0.5, 4, 10, 47]) {
  print(out, 'ohm:', wobble(out, 32, 120), 'dB')
}
`, [['wobble(10, 32, 120)', 1.667, 'Compare the two parts, high over low, in dB.'], ['wobble(4, 32, 120)', 0.739, 'A smaller output resistance does less.']],
    ['<code>part(high) / part(low)</code> is a ratio of voltages.', 'So <code>20 * Math.log10( )</code> of it. An old rule of thumb asks for an output of at most an eighth of the headphone\'s impedance. For 32 ohm that is 4.']),
    calc(`<p>A bug hunt, and the most important number in this module. Loud sound damages hearing for good, and the damage adds up over a day. The American institute NIOSH
      allows 8 hours at 85 dB(A). Every 3 dB more halves the time.</p>
      <p>This program averages the decibels of a day and calls it safe. But an hour at 94 is a full day's dose by itself.</p>`,
    'Repair <code>dose</code>: add up, for each stretch, its hours over the hours allowed at that level. 1 is a full day.',
    `
const allowed = level => 8 / 2 ** ((level - 85) / 3)

// a day: [level in dB(A), hours]
const day = [[80, 4], [94, 1], [100, 0.25]]

function dose(day) {
  let sum = 0
  ⟪for (const [level, hours] of day) {
    sum += hours / allowed(level)
  }
  return sum¦let time = 0
  for (const [level, hours] of day) {
    sum += level * hours
    time += hours
  }
  return time / allowed(sum / time)⟫
}
print('dose of the day:', dose(day))
print('hours at 100 dB:', allowed(100))
`, [['dose(day)', 2.1575, 'Each stretch adds hours / allowed(level).'], ['dose([[94, 1]])', 1, 'One hour at 94 is exactly one dose.'], ['dose([[85, 4], [88, 2]])', 1, 'Half a dose and half a dose.']],
    ['Quiet hours can\'t make up for loud ones, so averaging is wrong.', '<code>sum += hours / allowed(level)</code>']),
    quiz(`<p>Researchers let many listeners choose the sound of headphones blind. Most liked roughly what good speakers sound like in a good room, with a hill around 3 kHz at the eardrum. A smaller
      group wanted more bass, another less. Your new pair measures 5 dB above that curve in the bass, and you like it.</p>`, 'What follows?', [
      'Your ears are untrained and you should take a flat pair', 'The curve is an average of many people. You can enjoy the extra bass, and allow for it when you judge a mix', 'The curve is useless, as taste is personal'], 1,
    'A good target is the best first guess for a stranger. It doesn\'t overrule you, but it tells you what you are adding.',
    { 0: 'Flat at the eardrum would sound dull. The ear itself makes that hill at 3 kHz.', 2: 'Most people did choose near it. That makes it useful for buying unheard.' }),
    quiz('<p>Your in-ear headphones sound thin on the left. The bass is gone on that side.</p>', 'What do you check first?', [
      'The amplifier: too little current for bass', 'The seal of the tip in that ear', 'The burn-in: the left driver hasn\'t played enough hours'], 1,
    'A small leak lets the bass escape, easily 10 dB of it. A different tip tells you in a minute.',
    { 0: 'Both sides hang on the same amplifier, and only one is thin.', 2: 'Playing in changes little. Nothing about it would empty one side of its bass.' }),
  ],
  outro: 'Volts or current, a low output resistance, a good seal, and a clock on the wall: 80 dB(A) for 40 hours a week is the limit the WHO gives for adults.',
};

export const match = {
  id: 'match', title: 'speaker, amplifier, room: a power budget', minutes: 24, bench: 'calc', lang: 'js',
  blurb: 'how loud it will really be in your chair, and how many watts the peaks ask for',
  steps: [
    calc(`<p>The speakers module gave you loudness at one metre. You sit further away. Outdoors every doubling of the distance costs 6 dB, or
      <code>20 · log10(metres)</code> against 1 m. A second speaker adds about 3 dB.</p>`,
    'Write <code>chair(sens, watts, metres)</code> for a pair of speakers, each getting those watts. Leave the room out for now.',
    `
function chair(sens, watts, metres) {
  return ⟪sens + 10 * Math.log10(watts)
    - 20 * Math.log10(metres) + 3¦sens  // your turn⟫
}
print('87 dB, 50 W, 3 m:', chair(87, 50, 3), 'dB')
print('96 dB,  5 W, 3 m:', chair(96, 5, 3), 'dB')
`, [['chair(87, 50, 3)', 97.45, 'Watts add 17 dB, three metres take 9.5, the second speaker adds 3.', 0.2], ['chair(96, 5, 3)', 96.45, 'Check it with the sensitive pair as well.', 0.2]],
    ['Three terms: plus for power, minus for distance, plus 3.', '10 log for watts, 20 log for metres.']),
    calc(`<p>A room gives sound back. Close to the speaker you hear mostly the direct sound. Further away the reflections take over, and the level nearly stops falling. The place where both are
      equal is the <b>critical distance</b>: <code>0.057 · √(Q · V / T)</code> metres. V is the volume in m³, T the reverberation time. Q says how much the speaker aims: 1 for all round,
      2 for half the space.</p>
      <p>Living rooms are too small for this rule to hold exactly. Take it as one end of a range, and the outdoor sum as the other.</p>`,
    'Write <code>critical(Q, V, T)</code>. In what sound do you sit at 3 m?',
    `
function critical(Q, V, T) {
  return ⟪0.057 * Math.sqrt(Q * V / T)¦1  // your turn⟫
}
print('60 m3, 0.45 s:', critical(2, 60, 0.45), 'm')
print('a horn, Q = 10:', critical(10, 60, 0.45), 'm')

// direct and room together, against 1 m
const falls = (m, rc) =>
  10 * Math.log10(1 / m ** 2 + 1 / rc ** 2)
print('3 m, room full:', falls(3, critical(2, 60, 0.45)))
print('3 m, outdoors: ', falls(3, 1e9))
`, [['critical(2, 60, 0.45)', 0.9308, 'Q times V over T, the root, times 0.057.'], ['critical(10, 60, 0.45)', 2.081, 'A speaker that aims keeps you in the direct sound further out.']],
    ['<code>0.057 * Math.sqrt(Q * V / T)</code>']),
    calc(`<p>Now the watts. Music isn't steady: its peaks stand 10 to 20 dB above its average. That distance is the <b>crest factor</b>. A squashed pop master may have
      8 dB, an orchestra 20.</p>
      <p>The amplifier has to be big enough for the peak, though it spends its evening at the average.</p>`,
    'Write <code>wattsFor(average, crest, sens, metres)</code>: the power for each speaker of a pair, with no help from the room.',
    `
function wattsFor(average, crest, sens, metres) {
  const peak = average + crest
  const at1m = peak + 20 * Math.log10(metres) - 3
  return ⟪10 ** ((at1m - sens) / 10)¦1  // your turn⟫
}
print('orchestra, 87 dB:', wattsFor(80, 20, 87, 3), 'W')
print('orchestra, 96 dB:', wattsFor(80, 20, 96, 3), 'W')
print('average only:', wattsFor(80, 0, 87, 3), 'W')
`, [['wattsFor(80, 20, 87, 3)', 90, 'How many dB over the sensitivity? Every 10 is a factor ten in watts.'], ['wattsFor(80, 0, 87, 3)', 0.9, 'The average needs less than one watt.'], ['wattsFor(75, 10, 93, 2)', 0.3177, 'Try other values too.']],
    ['Undo <code>10 * Math.log10(watts)</code>.', '<code>10 ** ((at1m - sens) / 10)</code>']),
    calc(`<p>A bug hunt on a data sheet. Two made-up speakers: the <i>heron</i> gives 90 dB at 2.83 V, 4 ohm. The <i>plover</i> gives 88 dB at 2.83 V, 8 ohm. The program calls the heron
      3 dB better than its sheet for each watt.</p>
      <p>2.83 V is one watt into 8 ohm only. Into 4 ohm it's two.</p>`,
    'Repair <code>perWatt</code>, then decide which one needs fewer watts.',
    `
function perWatt(level, ohm) {
  const watts = ⟪2.83 ** 2 / ohm¦ohm / 2.83 ** 2⟫
  return level - 10 * Math.log10(watts)
}
print('heron: ', perWatt(90, 4), 'dB for 1 W')
print('plover:', perWatt(88, 8), 'dB for 1 W')
`, [['perWatt(90, 4)', 86.985, 'Work out by hand how many watts 2.83 V makes in 4 ohm.', 0.1], ['perWatt(88, 8)', 87.995, 'Into 8 ohm nothing should change.', 0.1]],
    ['Watts are volts² / ohm.', '<code>2.83 ** 2 / ohm</code>']),
    calc(`<p>Watts on the box are measured with a resistor. A real speaker dips below its name: an "8 ohm" one is often 5 or less somewhere. There the same volts pull
      more current, and a small amplifier may run out of it.</p>`,
    'Write <code>peakAmps(watts, name, lowest)</code>: the peak voltage comes from the watts and the name in ohms, the current from the lowest impedance. The peak of a sine is √2 times its effective value.',
    `
function peakAmps(watts, name, lowest) {
  const volts = ⟪Math.sqrt(2 * watts * name)¦0⟫
  return ⟪volts / lowest¦0⟫
}
print('as on the box:  ', peakAmps(90, 8, 8), 'A')
print('with a 3.2 dip: ', peakAmps(90, 8, 3.2), 'A')
`, [['peakAmps(90, 8, 8)', 4.743, 'Effective volts are the root of watts times ohm. Times √2 for the peak.'], ['peakAmps(90, 8, 3.2)', 11.86, 'The same volts over the lowest impedance.']],
    ['<code>Math.sqrt(2 * watts * name)</code>', 'Divide by <code>lowest</code>.']),
    quiz('<p>Peaks clip in your room. You have 40 watts and speakers of 86 dB, and you sit at 4 m. You need 6 dB more.</p>', 'Which change gets you there?', [
      'An amplifier of 80 watts', 'Moving the chair from 4 m to 3 m', 'Speakers of 90 dB, and the chair at 3 m', 'Two of the same amplifier, one for each speaker'], 2,
    '4 dB from the speakers and up to 2.5 from the chair. The amplifier alone would have to grow to 160 watts.',
    { 0: 'Twice the power is 3 dB.', 1: 'At most 2.5 dB, and in a live room less.', 3: 'Each speaker still gets 40 watts, unless the old amplifier shared a weak supply.' }),
  ],
  outro: 'Sensitivity is the cheapest watt, distance the next. Start with the peak in the chair and work back to the socket.',
};

const B = freqs(20, 250, 220);
/** the cookbook bell, as a level in dB */
const bell = (f, f0, q, g) => { const A = 10 ** (g / 40), x = f / f0 - f0 / f; return dB(Math.sqrt((x * x + (A / q) ** 2) / (x * x + (1 / (A * q)) ** 2))); };
const roomEq = {
  knobs: { hz: { name: 'filter at', unit: 'Hz', min: 25, max: 200, step: 0.5 }, q: { name: 'narrowness Q', unit: '', min: 0.5, max: 15, log: true }, g: { name: 'gain', unit: 'dB', min: -15, max: 12, step: 0.5 } },
  measure(s) {
    const raw = B.map(f => bell(f, 43, 5, 9) + bell(f, 82, 7, -14)), y = B.map((f, i) => raw[i] + bell(f, s.hz, s.q, s.g));
    const part = y.filter((_, i) => B[i] < 62), up = Math.max(...part), down = Math.min(...part);
    return { ...s, up, down, read: [['20 to 62 Hz, highest', signed(up) + ' dB', up > 2], ['lowest', signed(down) + ' dB', down < -2], ['power for the boost', one(10 ** (Math.max(0, s.g) / 10)) + ' times', s.g > 3]],
      curves: [{ title: 'in the chair, dB', x: B, yr: [-20, 15], series: [{ name: 'with the filter', y }, { name: 'before', y: raw, dash: true }] }] };
  },
};
const lr4 = (f, fc, low) => { // Linkwitz-Riley, 24 dB an octave: a second-order Butterworth twice. [real, imaginary]
  const x = f / fc, re = 1 - x * x, im = Math.SQRT2 * x, n = re * re + im * im, a = low ? 1 : -x * x, h = [a * re / n, -a * im / n];
  return [h[0] ** 2 - h[1] ** 2, 2 * h[0] * h[1]];
};
const subLab = {
  knobs: { wait: { name: 'delay on the main speakers', unit: 'ms', min: 0, max: 15, step: 0.1 }, level: { name: 'level of the sub', unit: 'dB', min: -12, max: 12, step: 0.5 }, flip: { name: 'sub turned round', unit: '', min: 0, max: 1, step: 1 } },
  measure(s) {
    const go = (h, ms, f, g) => { const p = -2 * Math.PI * f * ms / 1000, c = Math.cos(p) * g, d = Math.sin(p) * g; return [h[0] * c - h[1] * d, h[0] * d + h[1] * c]; };
    const m = B.map(f => go(lr4(f, 80, false), s.wait, f, 1)), u = B.map(f => go(lr4(f, 80, true), 7, f, 10 ** ((s.level - 5) / 20) * (s.flip > 0.5 ? -1 : 1)));
    const all = m.map((a, i) => dB(Math.hypot(a[0] + u[i][0], a[1] + u[i][1]))), band = all.filter((_, i) => B[i] >= 30 && B[i] <= 200), up = Math.max(...band), down = Math.min(...band);
    return { ...s, up, down, read: [['30 to 200 Hz, highest', signed(up) + ' dB', up > 1.5], ['lowest', signed(down) + ' dB', down < -1.5]],
      curves: [{ title: 'in the chair, dB', x: B, yr: [-24, 12], series: [{ name: 'together', y: all }, { name: 'sub', y: u.map(v => dB(Math.hypot(...v))), dash: true }, { name: 'main', y: m.map(v => dB(Math.hypot(...v))), dash: true }] }] };
  },
};

export const room = {
  id: 'room', title: 'correcting a room, adding a sub', minutes: 28, bench: 'calc', lang: 'js',
  blurb: 'what a filter can repair, what only moving the chair can, and a subwoofer that disappears',
  steps: [
    calc(`<p>You put a microphone in the chair and measure. Move it 30 cm and the curve changes. One place tells you too little, so measure several around the head and average.</p>
      <p>Decibels are logarithms. Average the powers behind them, <code>10^(dB/10)</code>, and turn the result back.</p>`,
    'Write <code>average(list)</code> for a list of levels in dB.',
    `
function average(list) {
  ⟪let sum = 0
  for (const level of list) sum += 10 ** (level / 10)
  return 10 * Math.log10(sum / list.length)¦return list[0]  // your turn⟫
}
print('70, 80 and 76 dB:', average([70, 80, 76]))
print('80 and a deep dip:', average([80, 40]))
`, [['average([70, 80, 76])', 76.99, 'Turn every level into power, take the mean, turn it back.', 0.15], ['average([80, 40])', 76.99, 'A deep dip in one place should cost only 3 dB.', 0.15], ['average([75, 75])', 75, 'Two equal levels average to themselves.', 0.1]],
    ['Power is <code>10 ** (level / 10)</code>.', 'Divide the sum by <code>list.length</code> before the logarithm.']),
    { bench: 'knobs', say: `<p>This room has a resonance at 43 Hz that adds 9 dB, a <b>mode</b>: one bass note booms. At 82 Hz there is a dip.</p>
      <p>A resonance in the bass can be undone. A filter with the opposite shape takes the hill away, and the ringing gets shorter with it.</p>`,
    task: 'Use one filter to bring everything from 20 to 62 Hz within 2 dB. Then point it at the dip and look at the power it asks for.',
    lab: { model: roomEq, at: { hz: 100, q: 1, g: 0 }, knobs: ['hz', 'q', 'g'] },
    check: r => r.up > 2 ? `There's still a hill of ${one(r.up)} dB. Put the filter on it and give it a negative gain.` : r.down < -2 ? `Something is now ${one(-r.down)} dB too low. Match the width with Q, and don't cut more than the hill is high.` : true,
    solution: { hz: 43, q: 5, g: -9 }, hints: ['The hill is 9 dB high at 43 Hz.', 'Its Q is about 5.'] },
    calc(`<p>And the dip? Sound reaches the chair directly and also by way of the wall behind the speaker. If the longer way is half a wave longer, the two cancel. Turn it up,
      and both get louder and still cancel. You burn ten times the power for 10 dB and the hole stays.</p>
      <p>There is a cure, though: move something. A speaker at distance d from the wall behind it cancels where d is a quarter of a wave.</p>`,
    'Write <code>wallDip(d)</code>, the frequency of the first dip in Hz, for d in metres. Sound runs 343 m/s, and <code>C</code> holds that.',
    `
function wallDip(d) {
  return ⟪C / (4 * d)¦0  // your turn⟫
}
for (const d of [0.3, 1, 1.5, 2]) {
  print(d, 'm from the wall:', wallDip(d), 'Hz')
}
`, [['wallDip(1)', 85.75, 'A quarter of the wave is d, so the wave is 4 d long. Speed over length is frequency.'], ['wallDip(0.3)', 285.8, 'Closer to the wall the dip moves up.']],
    ['The wave is <code>4 * d</code> long.', '<code>C / (4 * d)</code>']),
    calc(`<p>What should the curve in the chair look like? Not flat. A speaker that is flat straight ahead sends less treble to the sides, so the sum in a room
      slopes gently down, by something like 1 dB an octave. People who can choose blind mostly choose a slope like that. It's called a <b>target curve</b>.</p>
      <p>A sensible correction follows a few rules. Cut as much as needed. Lift at most 3 dB. Above 300 Hz keep off, since there the microphone hears reflections that your ears sort out by
      themselves.</p>`,
    'Write <code>fix(level, f)</code>: the gain in dB for a measured <code>level</code>, following those rules.',
    `
// 1 dB an octave
const target = f => -Math.log2(f / 1000)

function fix(level, f) {
  ⟪if (f > 300) return 0
  return Math.min(3, target(f) - level)¦return target(f) - level  // your turn⟫
}
print('a hill at 43 Hz: ', fix(13, 43), 'dB')
print('a dip at 82 Hz:  ', fix(-9, 82), 'dB')
print('a bump at 2 kHz: ', fix(4, 2000), 'dB')
`, [['fix(13, 43)', -8.460, 'A cut may be as deep as needed: target minus level.'], ['fix(-9, 82)', 3, 'A lift stops at 3 dB.'], ['1 + fix(4, 2000)', 1, 'Above 300 Hz the gain is 0.'], ['1 + fix(3, 125)', 1, 'On the target nothing needs doing.']],
    ['Start with the frequency: above 300 return 0.', '<code>Math.min(3, target(f) - level)</code>']),
    { bench: 'knobs', say: `<p>A subwoofer takes over below 80 Hz. Around 80 Hz both play the same note, and they must do it at the same moment. This sub is late: its electronics and its place add 7 milliseconds.</p>
      <p>You can't make the sub earlier. You can make the others wait.</p>`,
    task: 'Get everything from 30 to 200 Hz within 1.5 dB.',
    lab: { model: subLab, at: { wait: 0, level: 0, flip: 0 }, knobs: ['wait', 'level', 'flip'] },
    check: r => r.up <= 1.5 && r.down >= -1.5 ? true : r.level < 3.5 || r.level > 6.5 ? `From 30 Hz up it runs from ${signed(r.down)} to ${signed(r.up)} dB. Look at 30 Hz first, where only the sub plays, and set its level.` : `Around the crossing it runs from ${signed(r.down)} to ${signed(r.up)} dB. The two don't arrive together: change the delay.`,
    solution: { wait: 7, level: 5, flip: 0 }, hints: ['At 30 Hz the sub is alone: bring it to 0 dB.', 'The main speakers have to wait as long as the sub is late.'] },
    quiz('<p>A friend has run an automatic room correction. The curve on the screen is ruler flat from 20 Hz to 20 kHz. The friend finds the sound thin and hard, and one note in the bass still weak.</p>', 'What do you suggest?', [
      'Trust the curve: ears need a few weeks', 'Limit the correction to the bass, use a sloping target, and move the sub or the chair for the weak note', 'Turn the correction off. Filters always do harm'], 1,
    'Flat in the chair means too much treble from the speaker. The weak note is a cancellation, so it takes furniture and not a filter.',
    { 0: 'You do get used to a lot. But the target was wrong, and there\'s an easy repair.', 2: 'In the bass a cut on a resonance is one of the most useful things you can do.' }),
  ],
  outro: 'Average, cut the hills, leave the holes to the furniture, keep off the treble, and let the main speakers wait for the sub.',
};

const WORDS = { kind: 'table', title: 'words, and where to look for them', columns: ['you say', 'often it is', 'you can measure'], rows: [
  ['boomy', '40 to 100 Hz too loud, or ringing', 'level and decay in the chair'], ['muddy, thick', 'a hill at 150 to 400 Hz', 'level'], ['thin', 'too little from 80 to 300 Hz', 'level'], ['nasal, boxy', 'a hill at 400 Hz to 1 kHz', 'level'],
  ['harsh, shouting', 'a hill at 2 to 5 kHz, or distortion', 'level and harmonics'], ['sharp on s', '5 to 9 kHz too loud', 'level'], ['airy, dull', 'much or little above 10 kHz', 'level'], ['gritty when loud', 'clipping', 'harmonics against level'], ['vague middle', 'left and right differ', 'match of the pair']] };
const WAYS = `
function ways(n, k) {
  let c = 1
  for (let i = 1; i <= k; i++) c = c * (n - k + i) / i
  return c
}`;

export const listening = {
  id: 'listening', title: 'listening you can trust', minutes: 30, bench: 'calc', lang: 'js',
  blurb: 'words for what you hear, equal loudness, and a test that tells hearing from hoping',
  steps: [
    read(`<p>Good listeners aren't born with other ears. They have words, and they've tied the words to causes. Someone who says "a hill around 300 Hz" can repair it. Someone who says "it lacks soul" can't yet.</p>
      <p>These words aren't standards, and people mix them up. Use them as a first guess at where to measure. A good exercise is an equaliser and a record you know: lift one band by 6 dB, guess which one,
      check.</p>`, WORDS),
    lab(`<p>Now let the computer play that game, so that you know how to check yourself. Two versions of a sound differ in one band. Which?</p>
      <p><code>bandLevel(x, low, high)</code> gives the strength of a sound between two frequencies.</p>`,
    'Write <code>changed(a, b)</code>. Return the entry of <code>bands</code> where the level differs most, up or down.',
    `
let bands = [63, 125, 250, 500, 1000, 2000, 4000, 8000]

function changed(a, b) {
  let best = 0, most = 0
  for (let f of bands) {
    let one = bandLevel(a, f / 1.4, f * 1.4)
    let two = bandLevel(b, f / 1.4, f * 1.4)
    let dB = ⟪Math.abs(20 * Math.log10(two / one))¦0⟫
    ⟪if (dB > most) { most = dB; best = f }¦// your turn: keep the biggest⟫
  }
  return best
}
let noise = new Float64Array(SR)
  .map(() => rand() * 0.3 - 0.15)
let eq = peaking(300, 1, 6)
let louder = filter(eq.b, eq.a, noise)
print('changed near', changed(noise, louder), 'Hz')
play([...noise, ...louder])
`, r => {
      const rnd = D.rng(5), x = Float64Array.from({ length: 48000 }, () => rnd() * 0.2 - 0.1);
      for (const [f, g] of [[1000, 6], [4000, -6], [125, 5], [500, -4]]) {
        const q = P.peaking(f, 1.4, g), got = r.call('changed', x, P.filter(q.b, q.a, x)); if (got.error) return got.error;
        if (got.value !== f) return `I ${g > 0 ? 'raised' : 'lowered'} ${f} Hz by ${Math.abs(g)} dB and it says ${got.value}. ${g < 0 ? 'A cut counts too: drop the sign.' : 'Remember the band as well as the size.'}`;
      }
      return true;
    }, ['The change is <code>20 * Math.log10(two / one)</code>, without its sign.', 'When it beats <code>most</code>, store both <code>most</code> and <code>best</code>.']),
    lab(`<p>Before you compare two boxes, make them equally loud. A copy that's half a decibel louder often doesn't seem louder. It seems clearer, or better.</p>
      <p>Trained testers match to 0.1 dB, with a meter. The ear isn't good enough for this.</p>`,
    'Write <code>matchTo(a, b)</code>: a copy of <code>b</code> with the same effective level (the root of the mean square) as <code>a</code>.',
    `
function level(x) {
  let sum = 0
  for (let v of x) sum += v * v
  return Math.sqrt(sum / x.length)
}
function matchTo(a, b) {
  let gain = ⟪level(a) / level(b)¦1  // your turn⟫
  return b.map(v => v * gain)
}
let other = tune.map(v => v * 1.12)
let gap = level(matchTo(tune, other)) / level(tune)
print('apart by', 20 * Math.log10(gap), 'dB')
`, r => {
      const a = D.sine(440, 9600, 0.3), b = D.sine(700, 9600, 0.21), g = r.call('matchTo', a, b); if (g.error) return g.error;
      if (!D.isList(g.value) || g.value.length !== b.length) return 'It should return all samples of b.';
      if (D.level(g.value, 440) > D.level(g.value, 700)) return 'That is a copy of a. Return b, only louder or softer.';
      const off = dB(D.rms(g.value) / D.rms(a));
      return Math.abs(off) < 0.1 ? true : `They are still ${off.toFixed(2)} dB apart. The goal is under 0.1. ${off < 0 ? 'Perhaps the ratio is upside down.' : ''}`;
    }, ['What must <code>level(b)</code> be multiplied by to become <code>level(a)</code>?', '<code>level(a) / level(b)</code>']),
    calc(`<p>In an <b>ABX</b> test you hear A and B as often as you like. Then comes X, which is secretly one of the two, and you say which. Do that 16 times. Someone who hears nothing is right about 8 times,
      by luck.</p>
      <p>How often would pure luck give 12 or more? Count the ways: <code>ways(n, k)</code> gives the number of ways to be right exactly k times out of n. All 2ⁿ rows of guesses are equally likely.</p>`,
    'Write <code>luck(n, right)</code>: the chance of at least that many right answers by guessing.',
    `${WAYS}
function luck(n, right) {
  let sum = 0
  ⟪for (let k = right; k <= n; k++) sum += ways(n, k)¦// your turn⟫
  return sum / 2 ** n
}
for (const right of [8, 10, 12, 14]) {
  print(right, 'of 16 by luck:', luck(16, right))
}
`, [['luck(16, 12)', 0.0384, 'Add the ways for 12, 13, 14, 15 and 16 right.'], ['luck(10, 9)', 0.01074, 'It should work for ten rounds too.'], ['luck(16, 0)', 1, 'At least none right is certain.']],
    ['"At least" means adding up from <code>right</code> to <code>n</code>.', '<code>sum += ways(n, k)</code> in a loop.']),
    calc(`<p>A bug hunt in a method. By custom a result counts when luck would give it less than 1 time in 20. This program tests 2000 listeners who <i>only guess</i>, up to 50 rounds each. About 3 in 100 should pass.
      Far more do.</p>
      <p>The tester looks at the score after every round and stops as soon as it looks good. With enough looks, luck always gets a turn.</p>`,
    'Repair <code>passes</code>: play all rounds, and judge once at the end.',
    `
let seed = 7
const coin = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647 < 0.5
}
// right answers that luck gives less than 1 time in 20
const needed = n =>
  Math.ceil(n / 2 + 0.83 * Math.sqrt(n) + 0.5)

function passes(rounds) {
  let right = 0
  for (let n = 1; n <= rounds; n++) {
    if (coin()) right++
    ⟪¦if (n >= 5 && right >= needed(n)) return true⟫
  }
  return ⟪right >= needed(rounds)¦false⟫
}
let wins = 0
for (let i = 0; i < 2000; i++) if (passes(50)) wins++
const share = wins / 2000
print('guessers who pass:', share)
`, [['share', 0.03, '']], ['Take the test out of the loop.', 'After the loop: <code>return right >= needed(rounds)</code>.'],
    { check: r => r.error ? 'It stopped: ' + r.error : r.values.p0 > 0.06 ? `${(r.values.p0 * 100).toFixed(1)} in 100 guessers pass. Judge only after the last round.` : !(r.values.p0 > 0.01) ? `Now ${(r.values.p0 * 100).toFixed(1)} in 100 pass. After the last round a good score should still count.` : true }),
    calc(`<p>The other mistake is a test that's too short. Suppose a listener truly hears a small difference and is right in 70 of 100 rounds. Will the test notice?</p>
      <p>A chance of p for each round gives <code>ways(n, k) · p^k · (1−p)^(n−k)</code> for exactly k right.</p>`,
    'Write <code>found(n, need, p)</code>: the chance that this listener gets at least <code>need</code> of n.',
    `${WAYS}
function found(n, need, p) {
  let sum = 0
  for (let k = need; k <= n; k++) {
    sum += ways(n, k)⟪ * p ** k * (1 - p) ** (n - k)¦⟫
  }
  return sum
}
print('16 rounds, 12 needed:', found(16, 12, 0.7))
print('50 rounds, 32 needed:', found(50, 32, 0.7))
`, [['found(16, 12, 0.7)', 0.4499, 'With 16 rounds a real listener is missed about half the time.'], ['found(16, 12, 0.5)', 0.0384, 'With p = 0.5 it should be pure luck again.']],
    ['Multiply each count by <code>p ** k * (1 - p) ** (n - k)</code>.']),
    quiz('<p>You compared two DACs, matched to 0.05 dB, 16 rounds, blind. You were right 9 times. Beforehand you were sure you heard more depth from the dear one.</p>', 'What may you say?', [
      'It\'s proved that they sound the same', 'This test found no difference. If there is one it\'s small for me, here, with this music', 'The test is wrong. Stress hides differences'], 1,
    'Luck gives 9 or more four times out of ten. Test longer, or choose by features and looks.',
    { 0: 'A test can fail to find something. You just worked out how often.', 2: 'Perhaps, and you can check it: put in a difference you know is there, 0.5 dB louder. If you hear that one blind, stress isn\'t the problem.' }),
  ],
  outro: 'Words, equal levels, hidden names, a number of rounds fixed beforehand. The same tools work for a cable, a codec, or your own mix.',
};
