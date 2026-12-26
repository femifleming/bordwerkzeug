// Chapter 2, going deep, the sources: setting up a turntable, a phono stage, converters.
import * as D from '../spectra/dsp.js';
import { freqs } from '../speakers/model.js';
import { calc, lab, quiz, read, dB } from './kit.js';

const F = freqs(2, 60, 140), one = (v, d = 1) => v.toFixed(d), top = a => Math.max(...a);
/** the arm and cartridge as a weight on a spring: what the coils see of a groove that moves at frequency f */
const armLab = {
  knobs: { mass: { name: 'arm and screws', unit: 'g', min: 3, max: 30, step: 0.5 }, damp: { name: 'fluid damping', unit: '', min: 0.1, max: 1, step: 0.05 } },
  measure(s) {
    const f0 = 159.155 / Math.sqrt((s.mass + s.cart) * s.cu), q = 0.5 / s.damp, g = f => { const x = f / f0; return dB(x * x / Math.hypot(1 - x * x, x / q)); };
    const y = F.map(g), peak = top(y), warp = g(4), bass = g(20);
    return { ...s, f0, peak, warp, bass, read: [['resonance', one(f0) + ' Hz', f0 < 8 || f0 > 12], ['its peak', one(peak) + ' dB', peak > 3], ['a warp at 4 Hz', one(warp) + ' dB'], ['bass at 20 Hz', one(bass) + ' dB', Math.abs(bass) > 1.5]],
      curves: [{ title: 'what the cartridge reports, dB', x: F, yr: [-40, 20], series: [{ name: '', y }], marks: [{ x: f0, name: 'resonance' }] }] };
  },
};

export const setup = {
  id: 'setup', title: 'setting up a turntable', minutes: 26, bench: 'calc', lang: 'js',
  chapter: 'going deep', chapterNote: 'set it up, design it, measure it, and learn to trust your ears for the right reasons',
  blurb: 'two good circles, a weight on a spring, and a hole that is off-centre',
  steps: [
    calc(`<p>The machine that cut the record moved its head in a straight line. Your needle hangs on an arm that swings round a pivot, so it
      travels along an arc. Seen from above, the cartridge points along the groove at only two places. Everywhere else it's a little twisted, and
      twist makes distortion.</p>
      <p>Three lengths decide the twist: L from pivot to needle, D from pivot to the middle of the record, and r from that middle to the needle. They
      form a triangle. Its geometry says that the angle between arm and groove is <code>asin((r² + L² − D²) / (2 r L))</code>. The cartridge is
      mounted at a fixed <b>offset angle</b> to cancel most of it.</p>`,
    'Write <code>twist(r, L, D, offset)</code> in degrees: the angle from the triangle minus the offset. <code>Math.asin</code> gives radians.',
    `
function twist(r, L, D, offset) {
  ⟪const a = Math.asin((r*r + L*L - D*D) / (2 * r * L))
  return a * 180 / Math.PI - offset¦return 0  // your turn⟫
}
// a made-up arm, in millimetres and degrees
const L = 230, D = 211.947, offset = 23.971
for (const r of [60, 66, 90, 121, 146]) {
  print('at', r, 'mm:', twist(r, L, D, offset), 'degrees')
}
plot('twist (read Hz as mm)',
  r => twist(r, L, D, offset), 60, 146)
`, [['twist(90, 230, 211.947, 23.971)', -1.118, 'Halfway the record it should be about one degree the other way.', 1], ['twist(146.05, 230, 211.947, 23.971)', 1.894, 'At the outer edge it is nearly two degrees.', 1], ['1 + twist(66, 230, 211.947, 23.971)', 1, 'At 66 mm the twist should be zero.', 1]],
    ['The arcsine is in radians. Times <code>180 / Math.PI</code> makes degrees.', '<code>Math.asin((r*r + L*L - D*D) / (2*r*L)) * 180 / Math.PI - offset</code>']),
    calc(`<p>The places without twist are the <b>null points</b>. The groove is packed tighter near the middle, where a turn is shorter, so a degree hurts more there.
      What counts is twist divided by radius.</p>
      <p>In the 1930s and 40s Löfgren and then Baerwald worked out where the nulls must lie to keep the worst spot as small as possible: for a normal LP at
      about 66 and 121 mm. From the nulls n1 and n2 the set-up follows:</p>
      <p><code>sin(offset) = (n1 + n2) / (2 L)</code> and <code>D² = L² − n1 · n2</code>.</p>
      <p>The needle then reaches past the middle by L − D, called the <b>overhang</b>. That's the distance you set with the two screws.</p>`,
    'Write <code>align(L)</code>. Return the offset in degrees and the overhang in millimetres.',
    `
const n1 = 66, n2 = 120.9

function align(L) {
  const turned = ⟪Math.asin((n1 + n2) / (2 * L))¦0⟫
  const offset = turned * 180 / Math.PI
  const overhang = ⟪L - Math.sqrt(L * L - n1 * n2)¦0⟫
  return { offset, overhang }
}
print('short arm, 230 mm:', align(230))
print('long arm, 305 mm:', align(305))
`, [['align(230).offset', 23.973, 'Add the nulls, halve, divide by L, then take the arcsine.', 0.3], ['align(230).overhang', 18.055, 'D is the root of L² − n1 n2. The overhang is L − D.', 0.3], ['align(305).overhang', 13.374, 'It should work for a long arm as well.', 0.3]],
    ['Both formulas are above. Mind the degrees.', '<code>L - Math.sqrt(L * L - n1 * n2)</code>']),
    calc(`<p>A needle sits on a springy stick, and the arm rests on it. A weight on a spring has a pitch it likes to swing at, here called the
      <b>arm resonance</b>. Too low, and every warped record and footstep makes the arm swim. Too high, and it colours the bass.</p>
      <p>The springiness is on the data sheet as <b>compliance</b>, in "cu". With the whole moving weight in grams the formula shrinks to
      <code>159 / √(grams · cu)</code> Hz. People aim for about 8 to 12 Hz, above most warps and below the music.</p>`,
    'Write <code>armHz(arm, cartridge, cu)</code>. Both weights hang on the spring.',
    `
function armHz(arm, cartridge, cu) {
  return ⟪159.155 / Math.sqrt((arm + cartridge) * cu)¦0  // your turn⟫
}
print('light arm, soft needle: ', armHz(6, 6, 35), 'Hz')
print('medium arm, medium:     ', armHz(11, 6, 15), 'Hz')
print('heavy arm, soft needle: ', armHz(25, 7, 35), 'Hz')
`, [['armHz(6, 6, 35)', 7.766, 'Add the weights, times cu, root, then 159 over that.'], ['armHz(11, 6, 15)', 9.967, 'The medium pair should land near 10 Hz.']],
    ['<code>159.155 / Math.sqrt((arm + cartridge) * cu)</code>', 'Compliance is sometimes given at 100 Hz. At 10 Hz the same needle is softer, often by a factor near 1.5 to 2, so test with a record too.']),
    { bench: 'knobs', say: `<p>Now by feel. The cartridge weighs 6 g and has a compliance of 18 cu. You choose the arm's moving weight and how much thick fluid damps it.</p>
      <p>The curve is what the cartridge reports for a groove that moves equally at every frequency. Below the resonance the whole arm
      follows, and the needle hardly moves against it: warps vanish. At the resonance it exaggerates.</p>`,
    task: 'Bring the resonance between 8 and 12 Hz, its peak to 3 dB or less, and the bass at 20 Hz within 1.5 dB.',
    lab: { model: armLab, at: { mass: 25, damp: 0.1, cart: 6, cu: 18 }, knobs: ['mass', 'damp'] },
    check: r => r.f0 < 8 ? `The resonance is at ${one(r.f0)} Hz, where records warp. Take a lighter arm.` : r.f0 > 12 ? `The resonance is at ${one(r.f0)} Hz, too near the music. The arm may be heavier.` : r.peak > 3 ? `The peak is ${one(r.peak)} dB. A little fluid takes it down.` : Math.abs(r.bass) > 1.5 ? `At 20 Hz it's ${one(r.bass)} dB off. ${r.bass < 0 ? 'That is too much damping.' : 'A lower resonance or a bit more fluid helps.'}` : true,
    solution: { mass: 11, damp: 0.45 }, hints: ['Weight moves the resonance. Damping only lowers the peak.', 'Try about 11 g and a damping near 0.45.'] },
    calc(`<p>A bug hunt. The hole in a record is never quite in the middle. If it's off by e millimetres, the groove swings in and out once a turn, and the
      speed under the needle rises and falls by the part <code>e / r</code>. Slow pitch swings like this are called <b>wow</b>, fast ones
      <b>flutter</b>.</p>
      <p>A <b>cent</b> is a hundredth of a semitone. This program says a record that's half a millimetre off sways by 7 cents near the label,
      where r is 60 mm. A pitch meter shows 14.</p>`,
    'Find the mistake in <code>sway</code>. The numbers it gets are right.',
    `
// e: how far off-centre the hole is, in mm
// r: from the middle of the record to the needle, in mm
function sway(e, r) {
  const part = ⟪e / r¦e / (2 * r)⟫
  return 1200 * Math.log2(1 + part)  // in cents
}
print('near the label:', sway(0.5, 60), 'cents')
print('at the edge:   ', sway(0.5, 146), 'cents')
`, [['sway(0.5, 60)', 14.367, 'Near the label the same error is a bigger part of the circle.'], ['sway(0.5, 146)', 5.919, 'At the edge it is a smaller part.'], ['sway(1, 100)', 17.226, 'Twice the error should be twice the sway.']],
    ['Work out the part by hand: 0.5 of 60.', 'The line with <code>part</code> should be only <code>e / r</code>.']),
    calc(`<p>The floor shakes the needle too: footsteps, and the bass of your own speakers. If that bass comes back through the needle and out of the speakers again, it
      builds up to a howl. So a turntable stands or hangs on something soft. Weight on a spring once more, and this time you want it slow.</p>
      <p>How slow, you can read from a ruler: if the springs give <code>mm</code> under the weight, it swings at about <code>15.8 / √mm</code> Hz. Well above that pitch little gets
      through. The shaking shrinks by a factor <code>(f / f0)² − 1</code>.</p>
      <p>The Paradise Garage, a club in New York, hung its turntables on rubber bands that swung at about 2 Hz.</p>`,
    'Write the two lines: <code>slow(mm)</code> in Hz, and <code>calmer(f, mm)</code>, how many dB weaker a shake at <code>f</code> arrives.',
    `
function slow(mm) {
  return ⟪15.8 / Math.sqrt(mm)¦0⟫
}
function calmer(f, mm) {
  const shrink = ⟪(f / slow(mm)) ** 2 - 1¦1⟫
  return 20 * Math.log10(shrink)
}
print('gives 62 mm:', slow(62), 'Hz')
print('  a drum at 30 Hz:', calmer(30, 62), 'dB weaker')
print('rubber feet, 1 mm:', slow(1), 'Hz')
print('  the same drum:', calmer(30, 1), 'dB weaker')
`, [['slow(62)', 2.007, 'The root of the millimetres, under 15.8.'], ['calmer(30, 62)', 46.95, 'Frequency over the slow pitch, squared, minus one.'], ['calmer(30, 1)', 8.32, 'Stiff feet do little at 30 Hz.', 2]],
    ['<code>15.8 / Math.sqrt(mm)</code>', '<code>(f / slow(mm)) ** 2 - 1</code>', 'Near its own pitch a soft support makes things worse, so keep it far below the 8 to 12 Hz of the arm. Real rubber is stiffer for quick movements than the ruler says.']),
    quiz(`<p>The arm is offset, and friction pulls the needle along the groove. Together they pull the arm towards the middle. This is <b>skating</b>, and a small
      weight or spring pulls back. On your system loud passages crackle, only in the right channel. That channel is cut in the outer wall.</p>`, 'What do you try first?', [
      'Lower the tracking force, because the needle presses too hard', 'Turn the anti-skate up a little, with the force at the middle of the maker\'s range', 'Swap the speaker cables, because one of them is bad'], 1,
    'Skating leans the needle on the inner wall, so the outer one loses contact first. Too little force is worse for a record than the right force: a needle that jumps does the damage.',
    { 0: 'A lighter needle leaves the wall even sooner.', 2: 'A cable gives no crackle that comes with loud passages of a record only.' }),
  ],
  outro: 'Overhang, offset, weight, force, anti-skate: set them once with care, with the volume down, and leave them alone.',
};

const P = freqs(100, 20000, 140);
const loadLab = {
  knobs: { c: { name: 'cable and input', unit: 'pF', min: 60, max: 600, step: 10 }, r: { name: 'input resistance', unit: 'kΩ', min: 15, max: 150, log: true } },
  measure(s) {
    const g = f => { const w = 2 * Math.PI * f, a = 1000, b = w * s.henry, gr = 1 / (s.r * 1000), gc = w * s.c * 1e-12; return -dB(Math.hypot(1 + a * gr - b * gc, a * gc + b * gr)); };
    const ref = g(1000), y = P.map(f => g(f) - ref), band = y.filter((_, i) => P[i] <= 15000), up = top(band), down = -Math.min(...band);
    return { ...s, up, down, end: g(20000) - ref, read: [['highest up to 15 kHz', '+' + one(up) + ' dB', up > 1], ['lowest up to 15 kHz', one(-down) + ' dB', down > 1], ['at 20 kHz', one(g(20000) - ref) + ' dB']],
      curves: [{ title: 'treble of the cartridge, dB against 1 kHz', x: P, yr: [-12, 8], series: [{ name: '', y }] }] };
  },
};

export const phono = {
  id: 'phono', title: 'a phono stage of your own', minutes: 28, bench: 'calc', lang: 'js',
  blurb: 'noise, loading, three corners in real parts, and the step up for a tiny coil',
  steps: [
    calc(`<p>There are two families of cartridge. In a <b>moving magnet</b> (MM) the magnet is on the needle and the coil stands still. The coil can have thousands of turns and
      gives about 5 mV. In a <b>moving coil</b> (MC) the coil itself moves, so it has to be tiny: about 0.3 mV.</p>
      <p>Every resistance hisses, because its electrons are warm. The hiss is <code>√(4 k T R B)</code> volts. k is Boltzmann's number, T the
      temperature above absolute zero, B the width of the band in Hz.</p>`,
    'Write <code>hiss(R)</code> in microvolts, over 20 000 Hz at room temperature.',
    `
const k = 1.380649e-23, T = 293, B = 20000

function hiss(R) {
  return ⟪Math.sqrt(4 * k * T * R * B) * 1e6¦0  // your turn⟫
}
print('MC coil, 10 ohm:', hiss(10), 'uV')
print('a 1000 ohm resistor:', hiss(1000), 'uV')

const under = (uV, R) => 20 * Math.log10(uV / hiss(R))
print('0.3 mV over 10 ohm:', under(300, 10), 'dB')
print('0.3 mV over 1000 ohm:', under(300, 1000), 'dB')
`, [['hiss(10)', 0.05689, 'The root covers all five factors. Then volts to microvolts.'], ['hiss(1000)', 0.5689, 'A hundred times the resistance is ten times the hiss.']],
    ['<code>Math.sqrt(4 * k * T * R * B)</code> is in volts.', 'Times <code>1e6</code> for microvolts.']),
    calc(`<p>Look at the last two lines: one careless 1000 ohm resistor in front of an MC stage costs 20 dB. Next to a tiny signal every part has to be low in resistance.</p>
      <p>An MM cartridge has another problem. Its coil has a large <b>inductance</b>, about half a henry. The cable and the input add
      <b>capacitance</b>. A coil and a capacitor together ring at <code>1 / (2π √(L C))</code>.</p>`,
    'Write <code>ringHz(henry, pF)</code>. A picofarad is <code>1e-12</code> farad.',
    `
function ringHz(henry, pF) {
  return ⟪1 / (2 * Math.PI * Math.sqrt(henry * pF * 1e-12))¦0  // your turn⟫
}
// arm wiring 60 pF, input 100 pF, cable 90 pF a metre
for (const metres of [0.5, 1, 3]) {
  const pF = 60 + 100 + 90 * metres
  print(metres, 'm:', pF, 'pF,', ringHz(0.5, pF), 'Hz')
}
`, [['ringHz(0.5, 250)', 14235, 'Both numbers go under the root, the picofarads times 1e-12.'], ['ringHz(0.5, 150)', 18378, 'Less capacitance rings higher.']],
    ['<code>1 / (2 * Math.PI * Math.sqrt(henry * pF * 1e-12))</code>']),
    { bench: 'knobs', say: `<p>So here a cable does change the sound, and you can measure it. The coil rings with the capacitance, and the input resistance damps the ringing.
      Together they shape the top octave. That's called <b>loading</b>.</p>
      <p>This made-up cartridge has 0.5 H and 1000 ohm. The input started at 400 pF.</p>`,
    task: 'Keep the treble within 1 dB of 1 kHz, up to 15 kHz.',
    lab: { model: loadLab, at: { c: 400, r: 47, henry: 0.5 }, knobs: ['c', 'r'] },
    check: r => r.up > 1 ? `There's a bump of ${one(r.up)} dB. Less capacitance moves it up and out of the way, a lower resistance flattens it.` : r.down > 1 ? `The treble sags by ${one(r.down)} dB before 15 kHz. ${r.c > 250 ? 'Less capacitance.' : 'A higher resistance lets the ringing lift it a little.'}` : true,
    solution: { c: 180, r: 47 }, hints: ['Start with the capacitance: a shorter cable, an input with less.', 'Try about 180 pF with 47 kΩ.'] },
    calc(`<p>Now the RIAA curve in real parts. The first pair of corners, 3180 and 318 µs, needs three: R1 in series with the signal, then R2 and C in a row
      down to earth. At low frequencies C blocks and nothing is lost. At high ones only R2 is left to hold the signal up.</p>
      <p>The two time constants are <code>R2 · C = 318 µs</code> and <code>(R1 + R2) · C = 3180 µs</code>. The 75 µs corner gets a stage of its own, so that the two don't disturb each other.</p>`,
    'Write <code>parts(C)</code>: from a capacitor in farads to the two resistors in ohms.',
    `
function parts(C) {
  const R2 = ⟪318e-6 / C¦1000⟫
  const R1 = ⟪3180e-6 / C - R2¦1000⟫
  return { R1, R2 }
}
const { R1, R2 } = parts(100e-9)
print('100 nF:', R1, 'and', R2, 'ohm')

plot('the bass half of RIAA, dB', f => {
  const w = 2 * Math.PI * f * 100e-9
  const low = Math.hypot(1, w * (R1 + R2))
  return db(Math.hypot(1, w * R2) / low)
})
`, [['parts(100e-9).R2', 3180, 'R2 times C is 318 microseconds.'], ['parts(100e-9).R1', 28620, 'Both resistors together make 3180 microseconds. Subtract R2.'], ['parts(33e-9).R1', 86727, 'It should follow the capacitor.']],
    ['Divide a time by C and you have ohms.', '<code>3180e-6 / C - R2</code>']),
    calc(`<p>A bug hunt. Shops don't sell 28 620 ohm. You round to 27k and 3.3k and want to know the damage. The program compares your network with the true curve and reports
      <b>the largest error</b>. It says 0.74 dB. That's too gloomy.</p>
      <p>Your network is a little louder over the whole treble, and an overall shift is just volume. Only the shape counts, so every curve has to be measured against its own value at 1 kHz.</p>`,
    'Repair <code>error</code>. Then see how good 28.7k and 3.16k are.',
    `
const net = (f, R1, R2, C) => {
  const w = 2 * Math.PI * f * C
  const low = Math.hypot(1, w * (R1 + R2))
  return db(Math.hypot(1, w * R2) / low)
}
const ideal = f => net(f, 28620, 3180, 100e-9)

function error(R1, R2, C) {
  let most = 0
  for (const f of freqs(20, 20000, 200)) {
    const mine = net(f, R1, R2, C)⟪ - net(1000, R1, R2, C)¦⟫
    const want = ideal(f)⟪ - ideal(1000)¦⟫
    most = Math.max(most, Math.abs(mine - want))
  }
  return most
}
print('27k and 3.3k:', error(27000, 3300, 100e-9), 'dB')
print('28.7k, 3.16k:', error(28700, 3160, 100e-9), 'dB')
print('C 10% too big:', error(28620, 3180, 110e-9), 'dB')
`, [['error(27000, 3300, 100e-9)', 0.6218, 'Take the value at 1 kHz off your curve and off the ideal one.', 2], ['error(28620, 3180, 110e-9)', 0.5254, 'A capacitor that is 10% off should cost about half a dB.', 2], ['1 + error(28700, 3160, 100e-9)', 1.0578, 'Close values should give a very small error.', 1]],
    ['Two lines need the same kind of change.', 'Subtract <code>net(1000, R1, R2, C)</code> and <code>ideal(1000)</code>.']),
    calc(`<p>Back to the tiny MC. One cure is a <b>step-up transformer</b>: two coils on one core. With n times as many turns on the far side the voltage
      grows n times, without any hiss of an amplifier.</p>
      <p>Nothing is free. Seen from the cartridge, the resistance behind it shrinks by n². A coil of 10 ohm wants to see about ten times its own
      value, or it loses level.</p>`,
    'Write <code>stepUp(n)</code> for an input of 47 000 ohm.',
    `
function stepUp(n) {
  return {
    gain: ⟪20 * Math.log10(n)¦0⟫,  // in dB
    seen: ⟪47000 / n ** 2¦47000⟫,  // in ohms
  }
}
for (const n of [5, 10, 20, 40]) {
  const { gain, seen } = stepUp(n)
  const loss = 20 * Math.log10(seen / (seen + 10))
  print(n, 'times:', gain, 'dB, sees', seen)
  print('  and loses', loss, 'dB')
}
`, [['stepUp(10).gain', 20, 'Ten times the voltage in dB.'], ['stepUp(10).seen', 470, 'The square of n divides the resistance.'], ['stepUp(20).seen', 117.5, 'Twenty times: divide by 400.']],
    ['Voltage gain in dB is <code>20 * Math.log10(n)</code>.', '<code>47000 / n ** 2</code>']),
    quiz('<p>You play a slightly warped record. The music is fine, but the woofers slowly flap in and out, and the amplifier runs warm.</p>', 'What helps most, and costs the music least?', [
      'Turn the bass control down', 'A steep filter below about 20 Hz in the phono stage', 'A softer needle, so that it follows the warp more easily'], 1,
    'RIAA adds 19 dB at 20 Hz and the same at the 4 Hz of a warp. A steep filter removes what isn\'t music. In 1976 a gentle bass cut was even put into the standard for this; it touched the music and was later withdrawn.',
    { 0: 'A bass control works around 100 Hz. The music gets thin and the flapping stays.', 2: 'Softer lowers the arm resonance, straight into the warps.' }),
  ],
  outro: 'You have a phono stage on paper: quiet at the front, right at 47 kΩ, three corners from five parts, and a filter for the warps.',
};

export const dacs = {
  id: 'dacs', title: 'converters for real', minutes: 28, bench: 'lab', lang: 'spectra',
  blurb: 'why every DAC runs faster than the file, where the noise goes, and how good a clock has to be',
  steps: [
    calc(`<p>In theory a DAC puts out needle-thin pulses. A real one takes a value and <b>holds</b> it until the next. That does look like a staircase, for a
      moment, inside the chip. Holding acts as a mild filter: the treble sinks by <code>sin(x) / x</code>, with <code>x = π f / rate</code>.</p>`,
    'Write <code>droop(f, rate)</code> in dB. How much is lost at 20 kHz on a CD, and how much at four times the rate?',
    `
function droop(f, rate) {
  const x = Math.PI * f / rate
  return ⟪20 * Math.log10(Math.sin(x) / x)¦0  // your turn⟫
}
print('at 44100:', droop(20000, 44100), 'dB')
print('at 176400:', droop(20000, 176400), 'dB')
plot('held samples, dB', {
  '44100': f => droop(f, 44100),
  '176400': f => droop(f, 176400),
})
`, [['droop(20000, 44100)', -3.168, 'The ratio sin(x) / x first, then into dB.'], ['droop(20000, 176400)', -0.1844, 'At four times the rate the droop nearly vanishes.', 2], ['droop(10000, 44100)', -0.7502, 'At half the frequency it is much smaller.', 2]],
    ['<code>20 * Math.log10(Math.sin(x) / x)</code>']),
    calc(`<p>The held steps also contain copies of the music above half the rate, called <b>images</b>. A 20 kHz tone on a CD has its first image at
      <code>44.1 − 20 = 24.1</code> kHz. A filter has to pass one and stop the other.</p>
      <p>An electronic filter is built from sections, and its <b>order</b> says how many. Far from its corner every order falls 20 dB for each factor ten in
      frequency.</p>`,
    'Write <code>order(rate)</code>: the smallest whole order that falls 96 dB between 20 kHz and the image of 20 kHz. Use the simple rule <code>order · 20 · log10(image / 20000)</code>.',
    `
function order(rate) {
  const image = rate - 20000
  const each = 20 * Math.log10(image / 20000)
  return ⟪Math.ceil(96 / each)¦1  // your turn⟫
}
for (const times of [1, 2, 4, 8]) {
  print(times, 'times 44100:', order(44100 * times))
}
`, [['order(44100)', 60, 'How often does "each" go into 96? Round up.'], ['order(176400)', 6, 'Four times faster needs a tenth of the parts.'], ['order(352800)', 4, 'Eight times faster: four.']],
    ['<code>Math.ceil</code> rounds up.', '<code>Math.ceil(96 / each)</code>']),
    lab(`<p>Order sixty can't be built. So DACs cheat, and it's a fair cheat: they first compute the samples in between, and run four, eight or more
      times faster. This is <b>oversampling</b>. No detail is added. It only moves the images far away.</p>
      <p>The recipe has two steps. Put three zeros after every sample. Then a digital low-pass removes the images. The zeros made
      the average four times smaller, so multiply by 4.</p>`,
    'Finish <code>four(x)</code>. <code>sincLowpass(taps, hz)</code> gives a filter as a list, <code>fastConvolve(x, h)</code> applies it. Seen at the old rate, the music now ends at <code>SR / 8</code>.',
    `
function four(x) {
  let y = new Float64Array(x.length * 4)
  for (let n = 0; n < x.length; n++) {
    ⟪y[n * 4] = x[n] * 4¦// your turn⟫
  }
  let h = sincLowpass(255, SR / 8)
  return ⟪fastConvolve(y, h)¦y⟫
}
let tone = new Float64Array(8192)
for (let n = 0; n < tone.length; n++) {
  tone[n] = Math.sin(2 * Math.PI * 9000 * n / SR)
}
spectrum(fft(four(tone).slice(0, 32768)))
`, r => {
      const f = 9000, g = r.call('four', D.sine(f, 24000, 0.5)); if (g.error) return g.error;
      if (!D.isList(g.value) || g.value.length < 96000) return 'Four times as many samples should come out as go in.';
      const at = q => dB(D.level(g.value, q, D.SR, 4800, 91200) / 0.5), own = at(f / 4), img = Math.max(at(12000 - f / 4), at(12000 + f / 4));
      if (own < -80) return 'The tone is gone. Put every sample on a place that is a multiple of 4.';
      if (img > -60) return `The images are still there, at ${img.toFixed(0)} dB. The zeros are in, the filter isn't.`;
      return Math.abs(own) < 0.3 ? true : `The tone comes out at ${own.toFixed(1)} dB. It should keep its size: times 4 makes up for the zeros.`;
    }, ['Sample n goes to place <code>n * 4</code>, four times as big.', 'Return <code>fastConvolve(y, h)</code>.']),
    lab(`<p>Fast samples allow a second trick. Modern converters use only a few bits, or one, and still reach 120 dB. They don't make less noise. They move it.</p>
      <p>Keep the rounding error of each sample and subtract it from the next one before rounding. Slow errors now cancel over time, and the noise moves to high frequencies, where nobody hears it. This
      is <b>noise shaping</b>.</p>`,
    'Carry the error over. <code>want</code> is what you try to write, <code>y[n]</code> is what the few bits can hold.',
    `
function shape(x, bits) {
  let step = 2 / 2 ** bits, y = new Float64Array(x.length)
  let error = 0
  for (let n = 0; n < x.length; n++) {
    let want = ⟪x[n] - error¦x[n]⟫
    let dither = (rand() - rand()) * step
    y[n] = Math.round((want + dither) / step) * step
    ⟪error = y[n] - want¦// your turn: remember the error⟫
  }
  return y
}
let x = tune.map(v => v * 0.5)
let noise = shape(x, 8).map((v, n) => v - x[n])
spectrum(fft(noise.slice(0, 32768)))
play(shape(x, 8))
`, r => {
      const x = D.sine(500, 49152, 0.4), g = r.call('shape', x, 8); if (g.error) return g.error;
      const e = g.value.map((v, n) => v - x[n]), N = 16384, m = new Float64Array(N / 2);
      for (let s = 0; s + N <= e.length; s += N) { const q = D.mags(D.fft(e.slice(s, s + N))); for (let k = 0; k < N / 2; k++) m[k] += q[k] ** 2; }
      const mean = (lo, hi) => { let t = 0, c = 0; for (let k = Math.round(lo * N / D.SR); k < hi * N / D.SR; k++) { t += m[k]; c++; } return 10 * Math.log10(t / c); };
      const drop = mean(12000, 20000) - mean(100, 1500);
      if (!isFinite(drop) || D.rms(e) > 0.1) return 'The error runs away. Subtract the old error, don\'t add it.';
      if (drop < 3) return `The noise is as strong in the bass as in the treble (${drop.toFixed(0)} dB apart). Store the error, and use it in the next round.`;
      return drop > 18 ? true : `Better: ${drop.toFixed(0)} dB apart, but about 24 is possible. Measure the error against <code>want</code>, so the old correction counts too.`;
    }, ['The error is what you wrote minus what you wanted.', '<code>error = y[n] - want</code>, and <code>want = x[n] - error</code>.']),
    calc(`<p>The samples should come out at even moments. A clock that shakes puts them a little early or late. That's <b>jitter</b>. If it shakes in a
      regular rhythm, a tone gets two quiet neighbours, one on each side.</p>
      <p>For a tone at f and a shake of J seconds each way, their level under the tone is <code>20 · log10(π f J)</code> dB. High tones suffer most, because
      they move fastest.</p>`,
    'Write <code>side(f, ns)</code>. The shake is in nanoseconds, <code>1e-9</code> s.',
    `
function side(f, ns) {
  return ⟪20 * Math.log10(Math.PI * f * ns * 1e-9)¦0  // your turn⟫
}
for (const ns of [0.1, 1, 10, 100]) {
  print(ns, 'ns at 10 kHz:', side(10000, ns), 'dB')
}
`, [['side(10000, 1)', -90.06, 'Pi times f times the shake in seconds, then into dB.', 0.5], ['side(1000, 100)', -70.06, 'A lower tone is less sensitive.', 0.5]],
    ['<code>20 * Math.log10(Math.PI * f * ns * 1e-9)</code>', 'In a 2005 listening study people started to hear random jitter in music only at some hundreds of nanoseconds. Even modest players stay far below 10.']),
    calc(`<p>A bug hunt. A recording is mastered so loud that its highest sample is exactly at full scale. The meter in this program reads the samples and says 0 dB. The DAC still clips.</p>
      <p>The smooth wave runs <i>between</i> the samples too, and its top can lie between two of them. The worst everyday case is a tone at a quarter of the rate: its
      samples all sit at 0.707 of the top.</p>`,
    'Repair <code>truePeak</code>, so that it looks at quarter steps between the samples as well. <code>between(x, t)</code> is the one you wrote.',
    `
const sinc = d => d === 0 ? 1
  : Math.sin(Math.PI * d) / (Math.PI * d)
const between = (x, t) =>
  x.reduce((sum, v, n) => sum + v * sinc(t - n), 0)

function truePeak(x) {
  let most = 0
  // stay away from the ends, where the list stops
  for (let t = 50; t < x.length - 50; t += ⟪0.25¦1⟫) {
    most = Math.max(most, Math.abs(between(x, t)))
  }
  return db(most)
}
const x = []
for (let n = 0; n < 400; n++) {
  const turn = Math.PI / 2 * n + Math.PI / 4
  x.push(Math.sin(turn) * Math.SQRT2)
}
print('true peak:', truePeak(x), 'dB')
`, [['truePeak(x)', 3.01, 'The samples say 0 dB, the wave reaches 3 dB more. Take smaller steps in t.', 3]],
    ['The loop goes from sample to sample.', 'Let t grow by <code>0.25</code>.']),
    quiz('<p>A streaming box can reach your DAC through an optical cable or through USB. With optical, the clock travels inside the signal and the DAC has to follow it. With "asynchronous" USB, the DAC runs on its own clock and asks for data when it needs some.</p>', 'You hear clicks every few seconds over optical, and none over USB. What do you conclude?', [
      'USB has the better sound in general, so all optical inputs should be avoided', 'This DAC loses the clock on that optical link. Try another cable or a lower rate, and use USB meanwhile', 'The clicks are jitter. Everyone hears jitter as clicks'], 1,
    'Clicks are lost data or a lost lock, a fault you can find. When both links work, the numbers that arrive are the same.',
    { 0: 'One failing link says something about this link. A working optical input carries the same bits.', 2: 'Jitter makes very quiet side tones or noise. It doesn\'t click.' }),
  ],
  outro: 'Faster samples make easy filters, shaped noise goes where nobody hears it, and a good clock is no longer rare.',
};
