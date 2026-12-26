// speakers, chapter 1: what is inside a driver, and the numbers that describe it.
import { js, tries, quiz } from './kit.js';
import { driver, spring, wiring, sheet } from './drawings.js';
import { drivers, derive, boxAt, mag } from './model.js';

const w = derive(drivers.wren), f1 = derive(drivers.finch), cr = derive(drivers.crane), TAU = 2 * Math.PI;

const motor = {
  id: 'motor', title: 'the motor', minutes: 20, bench: 'calc', chapter: 'how a loudspeaker works', chapterNote: 'a coil, a magnet, a spring, and the numbers on the data sheet',
  blurb: 'a coil in a magnet pushes a cone: work out how hard, and how far it moves',
  steps: [
    { fig: driver, say: `<p>Take the grille off a loudspeaker and you see a paper cone. Behind it, out of sight, a coil of thin wire is glued to the
        cone's neck. The coil hangs in a narrow ring-shaped slot, the <b>gap</b>, and a strong magnet fills that slot with magnetism.</p>
        <p>Send a current through the coil and the magnet pushes it. The coil pushes the cone, and the cone pushes the air. Turn the
        current round and everything moves the other way. Sound is that, many times a second.</p>
        <p>The cone, the coil and the magnet together are called a <b>driver</b>. The word loudspeaker is for the finished thing: drivers, box and all.</p>
        <p>Two soft parts hold the cone in the middle: the <b>surround</b> at the rim and the <b>spider</b>, a pleated cloth ring at the neck.</p>`,
      task: 'Find the parts in orange: they are the ones that move the cone, or bend with it. Then go on.', check: null },
    { say: `<p>How hard does the magnet push? It depends on three things: how strong the magnetism in the gap is (<code>B</code>, in tesla), how
        many metres of wire sit in it (<code>l</code>) and the current (in amperes, A).</p>
        <p>A data sheet multiplies the first two for you and calls it <b>Bl</b>. A Bl of 7 means: seven newtons of push for every ampere.</p>
        <p>In this module we work with a made-up 17 cm woofer called <b>wren</b>. Its Bl is 7.34. To feel what a newton is: gravity pulls on
        every kilogram with 9.81 newtons.</p>`,
      task: 'Write <code>push(bl, amps)</code>, in newtons. Then <code>lifts(bl, amps)</code>: how many <b>grams</b> that push could hold up.',
      code: js`
function push(bl, amps) {
  return 0
}

function lifts(bl, amps) {
  return 0
}

print('one ampere pushes', push(7.34, 1), 'N')
print('and could hold up', lifts(7.34, 1), 'g')
`,
      solution: js`
function push(bl, amps) {
  return bl * amps
}

function lifts(bl, amps) {
  return push(bl, amps) / 9.81 * 1000
}

print('one ampere pushes', push(7.34, 1), 'N')
print('and could hold up', lifts(7.34, 1), 'g')
`,
      ...tries(['push(7.34, 1)', 7.34, 'Bl is newtons for one ampere.'], ['push(12, 0.5)', 6], ['lifts(7.34, 1)', 748.2, 'Newtons divided by 9.81 are kilograms; a kilogram is 1000 grams.'], ['lifts(10, 2)', 2038.7]),
      hints: ['Twice the current, twice the push: a multiplication.', '<code>push(bl, amps) / 9.81 * 1000</code>'] },
    { say: `<p>Three quarters of a kilo of push, on a cone that weighs as much as a few sheets of paper. So it moves off very fast.</p>
        <p>How fast it gets going is <b>acceleration</b>: push divided by mass. The coil's wire has a resistance <code>re</code>, so Ohm's law
        gives the current: volts divided by ohms.</p>
        <p>The mass that moves is called <b>Mms</b>. It counts the cone, the coil, half of the soft parts, and a little air that has to come along.</p>`,
      task: 'Write <code>accel(volts, re, bl, mms)</code> in metres per second, per second. <code>mms</code> is in kilograms.',
      code: js`
function accel(volts, re, bl, mms) {
  const amps = 0
  return 0
}

const a = accel(2.83, 5.8, 7.34, 0.0164)
print('wren at 2.83 volts:', a, 'm/s²')
print('that is', a / 9.81, 'times gravity')
`,
      solution: js`
function accel(volts, re, bl, mms) {
  const amps = volts / re
  return bl * amps / mms
}

const a = accel(2.83, 5.8, 7.34, 0.0164)
print('wren at 2.83 volts:', a, 'm/s²')
print('that is', a / 9.81, 'times gravity')
`,
      ...tries(['accel(2.83, 5.8, 7.34, 0.0164)', 218.4, 'Current first (volts ÷ ohms), then push (Bl × current), then divide by the mass.'], ['accel(10, 5, 10, 0.05)', 400], ['accel(10, 5, 10, 0.1)', 200, 'Twice the mass should halve the acceleration.']),
      hints: ['The current is <code>volts / re</code>.', 'Push is <code>bl * amps</code>. Divide it by <code>mms</code>.'] },
    { say: `<p>Here is the fact that shapes every loudspeaker. The loudness of a tone follows the cone's <b>acceleration</b>. So for equal
        loudness at every pitch, the acceleration stays the same.</p>
        <p>But a low tone gives the cone more time before it has to turn back, so it travels much further. For a smooth tone of
        <code>f</code> hertz, the travel is the acceleration divided by <code>(2πf)²</code>.</p>`,
      task: 'Write <code>travel(accel, f)</code> in <b>millimetres</b>. Look at how the line climbs to the left.',
      code: js`
function travel(accel, f) {
  return accel / f
}

print('at 1000 Hz', travel(218, 1000), 'mm')
print('at 100 Hz', travel(218, 100), 'mm')
print('at 50 Hz', travel(218, 50), 'mm')
plot('travel, mm', f => travel(218, f), 30, 300)
`,
      solution: js`
function travel(accel, f) {
  const w = 2 * Math.PI * f
  return accel / (w * w) * 1000
}

print('at 1000 Hz', travel(218, 1000), 'mm')
print('at 100 Hz', travel(218, 100), 'mm')
print('at 50 Hz', travel(218, 50), 'mm')
plot('travel, mm', f => travel(218, f), 30, 300)
`,
      ...tries(['travel(218, 100)', 218 / (TAU * 100) ** 2 * 1000, 'Divide by 2πf twice (squared), then turn metres into millimetres.'], ['travel(218, 50) / travel(218, 100)', 4, 'Half the frequency should give four times the travel.'], ['travel(100, 1000)', 0.002533]),
      hints: ['<code>const w = 2 * Math.PI * f</code>', '<code>accel / (w * w)</code> is in metres.'] },
    { ...quiz('Your little speaker plays a tone at 80 Hz and the cone moves 1 mm each way. You want the same loudness at 40 Hz. What does the cone have to do?',
        ['Move 4 mm each way', 'Yes. The travel goes with one over the frequency squared, so one octave down costs four times the travel. This is why bass needs big cones: with more area, each one can travel less.'],
        ['Move 2 mm each way', 'Twice the travel would give the same <b>speed</b>, and loudness follows acceleration. At half the pitch, 2 mm leaves you at half the pressure.'],
        ['Move 1 mm each way, with twice the current', 'The current sets the push, and the push shows up as movement. If the cone moves no further, no more sound comes out.'],
        ['Nothing: loudness only depends on the amplifier', 'The amplifier supplies the push, but it is the moving cone that makes the sound, and at low pitch it needs more room to move.']),
      say: '<p>A small speaker sounds thin for a reason you can now calculate.</p>', check: null },
    { say: `<p>How far <b>can</b> it move? The push only stays even as long as the same amount of wire is in the gap. In most woofers the coil is
        longer than the gap, so it can slide some way before it starts to leave.</p>
        <p>That safe distance, counted one way from the middle, is called <b>Xmax</b>. A coil of 16 mm in a gap of 6 mm sticks out by 10 mm in all.</p>`,
      task: 'This function says 10 mm. A builder who trusts it will hear a rattling, dirty bass at 8 mm. Find what is wrong and mend it. (The coil and the gap are given in millimetres.)',
      code: js`
function xmax(coil, gap) {
  const spare = coil - gap
  return spare
}

print('Xmax', xmax(16, 6), 'mm one way')
`,
      solution: js`
function xmax(coil, gap) {
  const spare = coil - gap
  return Math.abs(spare) / 2
}

print('Xmax', xmax(16, 6), 'mm one way')
`,
      ...tries(['xmax(16, 6)', 5, 'The coil sticks out on both sides. How much of the 10 mm is on one side?'], ['xmax(12, 8)', 2]),
      hints: ['With the cone at rest, the spare wire is shared between the front and the back.', 'Divide by two.'] },
  ],
  outro: '<p>A current makes a push, a push makes the cone move, and low notes make it move far. Next: what pulls it back.</p>',
};

const springL = {
  id: 'spring', title: 'a weight on a spring', minutes: 20, bench: 'calc', blurb: 'every driver has a pitch it likes to move at: find it, and weigh a cone without a scale',
  steps: [
    { fig: spring, say: `<p>Put your fingertips on a woofer's cone, spread evenly around the middle, and press gently. It gives, and it comes back. The surround
        and the spider are a <b>spring</b>, and the cone is a weight on it.</p>
        <p>A data sheet gives the softness of the spring, called <b>compliance</b>, <b>Cms</b>: how many millimetres it moves for one newton.
        Wren's is 1.07 mm for each newton. That is quite soft.</p>
        <p>In the formulas everything must be in metres and kilograms, so 1.07 mm/N is written <code>0.00107</code>.</p>`,
      task: 'Write <code>hold(cms, mm)</code>: the newtons you need to hold the cone <code>mm</code> millimetres out of its place.',
      code: js`
function hold(cms, mm) {
  return 0
}

print('wren, 5 mm in:', hold(0.00107, 5), 'N')
`,
      solution: js`
function hold(cms, mm) {
  return mm / 1000 / cms
}

print('wren, 5 mm in:', hold(0.00107, 5), 'N')
`,
      ...tries(['hold(0.00107, 5)', 4.673, 'Millimetres become metres first; then divide by the softness.'], ['hold(0.0005, 1)', 2]),
      hints: ['One newton moves it <code>cms</code> metres. How many times does that fit in the distance?'] },
    { say: `<p>Hang a weight on a spring, pull it, let go. It bounces at a pace of its own, whatever you do. A heavier weight bounces slower, and
        so does a softer spring.</p>
        <p>That pace is the <b>resonance</b>. For a bare driver it's called <b>Fs</b>, in hertz:</p>
        <p><code>Fs = 1 / (2π × √(mass × softness))</code></p>`,
      task: 'Write <code>resonance(mms, cms)</code>, with the mass in kilograms and the softness in metres per newton.',
      code: js`
function resonance(mms, cms) {
  return 0
}

print('wren:', resonance(0.0164, 0.00107), 'Hz')
print('twice as heavy:', resonance(0.0328, 0.00107), 'Hz')
`,
      solution: js`
function resonance(mms, cms) {
  return 1 / (2 * Math.PI * Math.sqrt(mms * cms))
}

print('wren:', resonance(0.0164, 0.00107), 'Hz')
print('twice as heavy:', resonance(0.0328, 0.00107), 'Hz')
`,
      ...tries(['resonance(0.0164, 0.00107)', 37.99, 'One divided by all of (2π times the root).'], ['resonance(0.0656, 0.00107)', 19, 'Four times the mass should halve the pitch.'], ['resonance(0.0002, 0.0003)', 649.7]),
      hints: ['<code>Math.sqrt( )</code> is the root, <code>Math.PI</code> is π.', 'Mind the brackets: <code>1 / (2 * Math.PI * Math.sqrt(...))</code>'] },
    { say: `<p>Now a trick that real builders use. You can't put the cone on a scale: it's glued in. But you can press a lump of clay of a
        known weight onto it and see how far the resonance drops.</p>
        <p>Without the lump the resonance is <code>free</code>; with <code>grams</code> of clay on it, it's <code>loaded</code>. The spring stayed the same, so only the mass
        can explain the change. Working it out gives:</p>
        <p><code>mass = grams / ((free / loaded)² − 1)</code></p>`,
      task: 'Somebody typed this in a hurry and got a cone with a <b>negative</b> weight. Mend it.',
      code: js`
function coneMass(grams, free, loaded) {
  const ratio = loaded / free
  return grams / (ratio * ratio - 1)
}

// 10 g of clay took it from 38 Hz down to 29.94
print('the cone weighs', coneMass(10, 38, 29.94), 'g')
`,
      solution: js`
function coneMass(grams, free, loaded) {
  const ratio = free / loaded
  return grams / (ratio * ratio - 1)
}

// 10 g of clay took it from 38 Hz down to 29.94
print('the cone weighs', coneMass(10, 38, 29.94), 'g')
`,
      ...tries(['coneMass(10, 38, 29.94)', 16.37, 'Is the ratio bigger than one? The free resonance is the higher of the two.', 3], ['coneMass(20, 40, 20)', 6.667]),
      hints: ['Compare the first line of the function with the formula above.'] },
    { ...quiz('You have a small box and you want deeper bass from the same driver. A friend says: glue 16 grams of lead to wren\'s cone, and its resonance falls from 38 to about 27 Hz. True. What does it cost?',
        ['About 6 dB of loudness above the bass', 'Yes. The same push now has twice the mass to move, so the acceleration halves, and half the pressure is 6 dB less. You bought depth with loudness. Many small subwoofers do exactly that, and put a big amplifier behind it.'],
        ['Nothing, it is a free improvement', 'If it were free, every maker would do it. Same push, twice the mass: what happens to the acceleration?'],
        ['The spring gets softer and wears out', 'The spring did not change at all. Only the weight on it did.'],
        ['The treble gets louder and must be turned down', 'More mass makes every quick movement harder, so nothing gets louder.']),
      say: '<p>Before you reach for the lead:</p>', check: null },
  ],
  outro: '<p>You can weigh a cone with a lump of clay and a tone generator. In the last chapter you\'ll do it for real.</p>',
};

const ring = {
  id: 'ring', title: 'how long it rings', minutes: 22, bench: 'calc', blurb: 'friction and an invisible brake decide whether the bass is tight or booms',
  steps: [
    { say: `<p>Tap a wine glass and it sings on. Tap a cushion and it doesn't. Both can bounce; the difference is how quickly the movement
        is used up.</p>
        <p>The number for this is called <b>Q</b>. A high Q rings for long, a low Q stops at once. A driver has two things that stop it:</p>
        <p>The first is <b>friction</b> in the soft parts. Its number is <b>Qms</b> (m for mechanical), often 3 to 10: on its own, a cone would ring for a while.</p>
        <p>The second is the motor itself. A coil that moves in a magnet makes a voltage, as in a dynamo. When the amplifier holds the wires
        still, that voltage drives a current that works against the movement. It's a brake, and its number is <b>Qes</b> (e for electrical).</p>`,
      task: 'Try it when you have a loose woofer: tap the cone, then join its two terminals with a wire and tap again. The second time it is dull. Then go on.', check: null },
    { say: `<p>Two brakes at once stop the cone sooner than either alone. Together they give <b>Qts</b>, t for total:</p>
        <p><code>Qts = Qes × Qms / (Qes + Qms)</code></p>
        <p>It's the same sum as two resistors side by side, and it comes out a little below the smaller one.</p>`,
      task: 'Write <code>total(qes, qms)</code>.',
      code: js`
function total(qes, qms) {
  return qes + qms
}

print('wren:', total(0.42, 4.3))
print('no motor brake:', total(1e9, 4.3))
`,
      solution: js`
function total(qes, qms) {
  return qes * qms / (qes + qms)
}

print('wren:', total(0.42, 4.3))
print('no motor brake:', total(1e9, 4.3))
`,
      ...tries(['total(0.42, 4.3)', w.qts, 'Multiply them, and divide by their sum.'], ['total(1, 1)', 0.5]),
      hints: ['The result must be smaller than either of the two.'] },
    { say: `<p>What does Q do to the sound? Put the driver in a very large wall, so that nothing from its back gets round. Far above resonance
        the level is flat. Below it, the spring holds the cone back and the bass falls away. In between, Q decides.</p>
        <p>Call <code>r</code> the pitch divided by the resonance, <code>f / fs</code>. The size of the sound, compared with the flat part, is:</p>
        <p><code>r² / √( (1 − r²)² + (r / q)² )</code></p>`,
      task: 'Write <code>rise(f, fs, q)</code>. The plot shows three drivers that only differ in Q; <code>db</code> turns the size into decibels.',
      code: js`
function rise(f, fs, q) {
  const r = f / fs
  return 1
}

plot('level, dB', {
  'Q 0.4': f => db(rise(f, 40, 0.4)),
  'Q 0.7': f => db(rise(f, 40, 0.7)),
  'Q 1.5': f => db(rise(f, 40, 1.5)),
}, 15, 400)
`,
      solution: js`
function rise(f, fs, q) {
  const r = f / fs
  return r * r / Math.hypot(1 - r * r, r / q)
}

plot('level, dB', {
  'Q 0.4': f => db(rise(f, 40, 0.4)),
  'Q 0.7': f => db(rise(f, 40, 0.7)),
  'Q 1.5': f => db(rise(f, 40, 1.5)),
}, 15, 400)
`,
      ...tries(['rise(40, 40, 0.7)', 0.7, 'At the resonance the answer is exactly Q.'], ['rise(40, 40, 1.5)', 1.5], ['rise(20, 40, 0.7)', 0.25 / Math.hypot(0.75, 0.5 / 0.7), 'Check the square: (1 − r²) is squared, and so is (r / q).'], ['rise(4000, 40, 0.7)', 1]),
      hints: ['<code>Math.hypot(a, b)</code> gives the root of a² + b².', '<code>r * r / Math.hypot(1 - r * r, r / q)</code>'] },
    { ...quiz('Look at the three lines. Which driver plays louder than the rest just above its resonance, and will be heard as "boomy"?',
        ['The one with Q 1.5', 'Yes. A hump of about 4 dB, and one note that hangs on after the drum has stopped. The hump and the ringing are two views of the same thing.'],
        ['The one with Q 0.4', 'That one starts falling early: at 40 Hz it is 8 dB down. It is very tight, and rather thin.'],
        ['The one with Q 0.7', 'Q 0.7 is the flattest that never rises above the line. Many builders aim near it.'],
        ['All three, because the resonance is the same', 'The resonance is the same, and still the lines differ by over 11 dB at 40 Hz.']),
      say: '<p>Same resonance, three characters.</p>', check: null },
    { say: `<p>A long thin cable to the speaker adds resistance in the way of the brake's current. The brake then works less well: Qes goes up by
        <code>(re + cable) / re</code>.</p>`,
      task: 'Write <code>withCable(d, ohms)</code>: the new <b>total</b> Q of driver <code>d</code>, with <code>ohms</code> of wire in the way. Then look at 0.2 ohm, which is ordinary cable, and at 6 ohm.',
      code: js`
function withCable(d, ohms) {
  const qes = d.qes
  return qes * d.qms / (qes + d.qms)
}

const d = drivers.wren   // d.qes, d.qms, d.re
for (const ohms of [0, 0.2, 1, 6])
  print(ohms, 'ohm of wire: Q is', withCable(d, ohms))
`,
      solution: js`
function withCable(d, ohms) {
  const qes = d.qes * (d.re + ohms) / d.re
  return qes * d.qms / (qes + d.qms)
}

const d = drivers.wren   // d.qes, d.qms, d.re
for (const ohms of [0, 0.2, 1, 6])
  print(ohms, 'ohm of wire: Q is', withCable(d, ohms))
`,
      ...tries(['withCable(drivers.wren, 0)', w.qts, 'No cable: nothing should change.'], ['withCable(drivers.wren, 6)', (q => q * 4.3 / (q + 4.3))(0.42 * 11.8 / 5.8), 'Only Qes grows; then combine it with Qms again.'], ['withCable(drivers.crane, 1)', (q => q * 6 / (q + 6))(0.36 * 6.4 / 5.4), 'Use <code>d.re</code>, not a fixed number.']),
      hints: ['<code>const qes = d.qes * (d.re + ohms) / d.re</code>'] },
  ],
  outro: '<p>Ordinary cable hardly moves the number. A resistor or a poor coil in a crossover can: remember this one for chapter two.</p>',
};

export const basics = [motor, springL, ring];
