// speakers, chapter 1: what is inside a driver, and the numbers that describe it.
import { js, tries, quiz } from './kit.js';
import { driver, spring, wiring, sheet } from './drawings.js';
import { drivers, derive, boxAt, mag } from './model.js';

const w = derive(drivers.wren), cr = derive(drivers.crane), TAU = 2 * Math.PI;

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
      task: 'Find the coloured parts: they are the ones that move the cone, or bend with it. Then go on.', check: null },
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

const impedance = {
  id: 'impedance', title: 'what the amplifier feels', minutes: 26, bench: 'calc', blurb: 'an "8 ohm" driver is 6 ohms here and 65 there: draw the curve and read it',
  steps: [
    { say: `<p>It says 8 ohm on the magnet. Put a meter on the terminals and it shows 5.8. Send a tone through it at 38 Hz and it behaves like 65.
        None of the three is a lie.</p>
        <p>For a tone, the resistance to current is called <b>impedance</b>, and it depends on the pitch. There are two kinds. A plain
        <b>resistance</b> uses the current up as heat. The other kind, <b>reactance</b>, stores energy and gives it back a little later, so the current is shifted in time.</p>
        <p>We keep the two in one pair: <code>[resistance, reactance]</code>. Such a pair is called a <b>complex number</b>. Here <code>add(a, b)</code> adds two pairs,
        and <code>mag(a)</code> gives the overall size, by Pythagoras: √(first² + second²).</p>
        <p>A coil's wire has resistance <code>re</code>. Being a coil, it also has <b>inductance</b> <code>le</code>, in henries, which gives a reactance of <code>2πf × le</code>.</p>`,
      task: 'Write <code>coil(re, le, f)</code>: the pair for a coil held still. For wren <code>re</code> is 5.8 ohm and <code>le</code> 0.25 thousandths of a henry.',
      code: js`
function coil(re, le, f) {
  return [re, 0]
}

plot('ohms', f => mag(coil(5.8, 0.25e-3, f)))
print('at 100 Hz', coil(5.8, 0.25e-3, 100))
print('at 10 kHz', coil(5.8, 0.25e-3, 10000))
`,
      solution: js`
function coil(re, le, f) {
  return [re, 2 * Math.PI * f * le]
}

plot('ohms', f => mag(coil(5.8, 0.25e-3, f)))
print('at 100 Hz', coil(5.8, 0.25e-3, 100))
print('at 10 kHz', coil(5.8, 0.25e-3, 10000))
`,
      ...tries(['coil(5.8, 0.25e-3, 100)', [5.8, TAU * 0.025], 'The second number is 2 × π × f × le.'], ['coil(4, 1e-3, 1000)', [4, TAU]]),
      hints: ['<code>return [re, 2 * Math.PI * f * le]</code>'] },
    { say: `<p>That was a coil held still. Now let it move. A coil moving in a magnet makes its own voltage, and that voltage works <b>against</b> the
        amplifier. It is called back EMF. So less current flows than you'd expect.</p>
        <p>At the resonance the cone moves most easily, so its own voltage is highest and the current is lowest. To the amplifier that looks
        like a high impedance. There, and only there, the sum is simple:</p>
        <p><code>peak = re × (1 + Qms / Qes)</code></p>`,
      task: 'Write <code>peak(d)</code> for a driver <code>d</code>, which has <code>d.re</code>, <code>d.qms</code> and <code>d.qes</code>.',
      code: js`
function peak(d) {
  return d.re
}

print('wren ', peak(drivers.wren), 'ohm at 38 Hz')
print('crane', peak(drivers.crane), 'ohm at 45 Hz')
`,
      solution: js`
function peak(d) {
  return d.re * (1 + d.qms / d.qes)
}

print('wren ', peak(drivers.wren), 'ohm at 38 Hz')
print('crane', peak(drivers.crane), 'ohm at 45 Hz')
`,
      ...tries(['peak(drivers.wren)', 5.8 * (1 + 4.3 / 0.42)], ['peak(drivers.crane)', 5.4 * (1 + 6 / 0.36)]), hints: ['<code>d.re * (1 + d.qms / d.qes)</code>'] },
    { say: `<p>For the whole curve you add what the movement does, as a pair. The mechanics have friction <code>rms</code>, and a balance between mass and
        spring that is zero at the resonance:</p>
        <p><code>zm = [rms, w × mms − 1 / (w × cms)]</code>, with <code>w = 2πf</code>.</p>
        <p>The motor turns that upside down: easy to move means hard to drive a current through. The amplifier feels <code>bl² / zm</code> on top of the coil.
        <code>div(a, b)</code> divides two pairs.</p>
        <p>Here <code>w17</code> is wren with all its numbers worked out: <code>re le bl rms mms cms</code>.</p>`,
      task: 'Finish <code>impedance(d, f)</code> so that it gives the pair for the coil <b>and</b> the movement.',
      use: { w17: w },
      code: js`
function impedance(d, f) {
  const w = 2 * Math.PI * f
  const coil = [d.re, w * d.le]
  const zm = [d.rms, 0]
  const moving = div([d.bl * d.bl, 0], zm)
  return coil
}

plot('wren, ohms', f => mag(impedance(w17, f)), 10, 20000)
`,
      solution: js`
function impedance(d, f) {
  const w = 2 * Math.PI * f
  const coil = [d.re, w * d.le]
  const zm = [d.rms, w * d.mms - 1 / (w * d.cms)]
  const moving = div([d.bl * d.bl, 0], zm)
  return add(coil, moving)
}

plot('wren, ohms', f => mag(impedance(w17, f)), 10, 20000)
`,
      ...tries(['mag(impedance(w17, 38))', mag(boxAt(w, 38, {}).z), 'At the resonance it should be about 65 ohm. Is the movement added to the coil?'], ['mag(impedance(w17, 20))', mag(boxAt(w, 20, {}).z), 'Below the resonance: check the second half of <code>zm</code>.'], ['mag(impedance(w17, 200))', mag(boxAt(w, 200, {}).z)], ['mag(impedance(w17, 5000))', mag(boxAt(w, 5000, {}).z)]),
      hints: ['<code>w * d.mms - 1 / (w * d.cms)</code>', 'Pairs can\'t be added with +: use <code>add(coil, moving)</code>.'] },
    { ...quiz('Look at the finished curve. An amplifier holds its voltage steady at every pitch. Where does it deliver the <b>least</b> current?',
        ['At 38 Hz, at the peak', 'Yes. The cone moves by itself there and needs hardly any help. The most current flows in the low stretch around 200 to 300 Hz, and that is the value a maker rounds up to "8 ohm".'],
        ['Around 250 Hz, where the curve is lowest', 'Low impedance means more current. That stretch is the hardest work for the amplifier.'],
        ['The same everywhere, because the driver is 8 ohm', 'Eight is a rounded name, called the nominal impedance. The curve goes from 6 to over 60.'],
        ['At 38 Hz, and so it is also the quietest pitch', 'The first half is right. But little current at the peak does not mean little sound: the cone moves easily there. You drew that with <code>rise</code>.']),
      say: '<p>A peak in impedance is a place where the driver is easy to move.</p>', check: null },
    { fig: wiring, say: `<p>Drivers can be wired together. In a row (<b>series</b>) their impedances add up. Side by side (<b>parallel</b>) the current has more ways to go, so
        the total drops: two equal ones give half.</p>
        <p>Every amplifier has a lowest load it can stand, printed near its terminals. Go under it and it gets hot, switches off or breaks.</p>
        <p>With plain numbers, side by side means <code>1 / (1/a + 1/b + ...)</code>.</p>`,
      task: 'Write <code>parallel(...ohms)</code> for any number of drivers, using plain numbers. Then see what the picture\'s four drivers come to.',
      code: js`
function parallel(...ohms) {
  let sum = 0
  for (const z of ohms) sum += z
  return sum
}

print('two eights:', parallel(8, 8))
print('three eights:', parallel(8, 8, 8))
print('the picture:', parallel(8 + 8, 8 + 8))
`,
      solution: js`
function parallel(...ohms) {
  let sum = 0
  for (const z of ohms) sum += 1 / z
  return 1 / sum
}

print('two eights:', parallel(8, 8))
print('three eights:', parallel(8, 8, 8))
print('the picture:', parallel(8 + 8, 8 + 8))
`,
      ...tries(['parallel(8, 8)', 4, 'Add up the <b>ones divided by</b> the ohms, then turn the total over.'], ['parallel(8, 8, 8)', 8 / 3], ['parallel(4, 8)', 8 / 3], ['parallel(16, 16)', 8]),
      hints: ['Inside the loop: <code>sum += 1 / z</code>.', 'At the end: <code>return 1 / sum</code>.'] },
    { ...quiz('Your amplifier says "4 ohm minimum per channel". You have three 8 ohm speakers in a row of shops and one channel. What do you do?',
        ['Two in series, the third on another channel or amplifier', 'Two in series make 16 ohm, which is easy on the amplifier, and they share the level equally. The third gets a channel of its own.'],
        ['All three in parallel, they are 8 ohm and that is above 4', 'Together they are 2.7 ohm. It may even work while it is quiet, and fail on the busiest evening.'],
        ['Two in parallel, and those two in series with the third', 'The total is 12 ohm, so the amplifier is happy. But the single one gets twice the voltage of the pair: one shop is 6 dB louder than the others.'],
        ['Turn the volume down, then the load does not matter', 'Less volume does make less heat. The load is still wrong, and somebody will turn it up one day.']),
      say: '<p>Something to decide:</p>', check: null },
  ],
  outro: '<p>You can now draw the curve that says more about a driver than any other. With a resistor and a sound card you\'ll measure one yourself in the last chapter.</p>',
};

const loud = {
  id: 'loud', title: 'loud, and how many watts', minutes: 24, bench: 'calc', blurb: 'what "88 dB, 1 W, 1 m" means, where the other watts go, and why small and deep is never loud',
  steps: [
    { say: `<p>Fire a starting pistol outdoors and walk away: twice the distance, 6 dB less. (If decibels are new to you, the acoustics module starts with them:
        +10 dB is ten times the power, and sounds about twice as loud.)</p>
        <p>A data sheet gives the <b>sensitivity</b>: the level at 1 metre with 1 watt going in. From there two steps take you anywhere:</p>
        <p>more power adds <code>10 × log10(watts)</code>, and more distance takes off <code>20 × log10(metres)</code>.</p>`,
      task: 'Write <code>level(sens, watts, metres)</code>. (In a room the level stops falling at some distance, because the walls send sound back. Outdoors this is exact.)',
      code: js`
function level(sens, watts, metres) {
  return sens
}

print('1 W at 1 m  ', level(88, 1, 1), 'dB')
print('10 W at 1 m ', level(88, 10, 1), 'dB')
print('10 W at 4 m ', level(88, 10, 4), 'dB')
`,
      solution: js`
function level(sens, watts, metres) {
  const power = 10 * Math.log10(watts)
  const far = 20 * Math.log10(metres)
  return sens + power - far
}

print('1 W at 1 m  ', level(88, 1, 1), 'dB')
print('10 W at 1 m ', level(88, 10, 1), 'dB')
print('10 W at 4 m ', level(88, 10, 4), 'dB')
`,
      ...tries(['level(88, 10, 1)', 98, 'Ten times the power is +10 dB.', 0.1], ['level(88, 1, 2)', 81.98, 'Twice as far is −6 dB.', 0.1], ['level(96, 100, 8)', 97.94, '', 0.1]),
      hints: ['<code>Math.log10( )</code>', 'Add the power part, take away the distance part.'] },
    { say: `<p>Now the other way round. You know how loud it has to be and how far away the listener sits. How many watts?</p>
        <p>First find how many decibels are missing. Then turn those back into power: <code>10 ** (missing / 10)</code>.</p>`,
      task: 'Write <code>wattsFor(want, sens, metres)</code>. Then compare the two speakers it prints.',
      code: js`
function wattsFor(want, sens, metres) {
  return 1
}

// loud passages of 100 dB, four metres away
print('88 dB speaker:', wattsFor(100, 88, 4), 'W')
print('97 dB speaker:', wattsFor(100, 97, 4), 'W')
`,
      solution: js`
function wattsFor(want, sens, metres) {
  const missing = want - sens + 20 * Math.log10(metres)
  return 10 ** (missing / 10)
}

// loud passages of 100 dB, four metres away
print('88 dB speaker:', wattsFor(100, 88, 4), 'W')
print('97 dB speaker:', wattsFor(100, 97, 4), 'W')
`,
      ...tries(['wattsFor(98, 88, 1)', 10, 'Ten dB missing at one metre is 10 watts.'], ['wattsFor(100, 88, 4)', 253.6, 'Distance makes more decibels go missing, so it is added.'], ['wattsFor(80, 90, 1)', 0.1, 'It may also be less than a watt.']),
      hints: ['Missing: <code>want - sens + 20 * Math.log10(metres)</code>'] },
    { say: `<p>Nine decibels of sensitivity saved you a factor of eight in amplifier. So makers like to print a high number, and there's an easy way to do it.</p>
        <p>Many sheets don't use 1 watt but <b>2.83 volts</b>. Across 8 ohms that is 1 watt. Across 4 ohms it is 2 watts, so a 4 ohm driver looks 3 dB better than it is.</p>
        <p>Power is <code>volts² / ohms</code>, and 2.83² is 8.</p>`,
      task: 'Write <code>honest(dB, ohms)</code>: turn "dB at 2.83 V" into "dB at 1 W".',
      code: js`
function honest(dB, ohms) {
  return dB
}

print('90 dB, 8 ohm:', honest(90, 8))
print('92 dB, 4 ohm:', honest(92, 4))
`,
      solution: js`
function honest(dB, ohms) {
  const watts = 8 / ohms
  return dB - 10 * Math.log10(watts)
}

print('90 dB, 8 ohm:', honest(90, 8))
print('92 dB, 4 ohm:', honest(92, 4))
`,
      ...tries(['honest(90, 8)', 90, 'At 8 ohm nothing changes.', 0.1], ['honest(92, 4)', 88.99, 'It got 2 watts, so take off what doubling adds.', 0.1], ['honest(90, 16)', 93.01, 'At 16 ohm it got only half a watt.', 0.1]),
      hints: ['How many watts did it get? <code>8 / ohms</code>.', 'Take off <code>10 * Math.log10(watts)</code>.'] },
    { say: `<p>How much of a watt becomes sound? A driver in a wall that turned <b>all</b> of it into sound would give 112 dB at 1 metre. Yours gives 88. Every 10 dB below is ten times less.</p>`,
      task: 'Write <code>percent(sens)</code>: which part of the power becomes sound, in per cent.',
      code: js`
function percent(sens) {
  return 100
}

print('hifi woofer, 88 dB:', percent(88), '%')
print('stage woofer, 97 dB:', percent(97), '%')
print('a horn, 107 dB:', percent(107), '%')
`,
      solution: js`
function percent(sens) {
  return 100 * 10 ** ((sens - 112) / 10)
}

print('hifi woofer, 88 dB:', percent(88), '%')
print('stage woofer, 97 dB:', percent(97), '%')
print('a horn, 107 dB:', percent(107), '%')
`,
      ...tries(['percent(112)', 100, 'At 112 dB it is all of it.'], ['percent(102)', 10], ['percent(88)', 0.398, 'Raise ten to the power of the difference divided by ten.']),
      hints: ['<code>10 ** ((sens - 112) / 10)</code> is the part; a hundred times that is per cent.', 'A horn sends its sound forward only, so for a horn the true figure is lower than this sum says.'] },
    { ...quiz('Less than half a per cent becomes sound. You feed a woofer 60 watts for an hour. Where do the other 59.8 go?',
        ['Into heat, nearly all of it in the coil', 'Yes. A coil the size of a cotton reel, heated like a small soldering iron. This is what "60 W" on a data sheet is about: how much heat the coil gets rid of before its glue gives up.'],
        ['They stay in the amplifier', 'The amplifier has its own losses. These 60 watts were delivered, into the coil.'],
        ['Into moving the cone, which is heavy', 'What you put into the cone to get it going, you get back when it stops. Hardly anything is used up there.'],
        ['Nowhere: the speaker only takes what it needs', 'It takes volts² divided by ohms, whether it can use them or not.']),
      say: '<p>A question for your fingers, if you ever touch a magnet after a party.</p>', check: null },
    { say: `<p>One law stands above every box in the next chapter. Three things are tied together: how <b>small</b> the box is, how <b>low</b> it goes and how <b>sensitive</b> it is. For boxes of the same kind:</p>
        <p><code>efficiency = k × f³ × litres</code></p>
        <p>Here <code>f</code> is the lowest pitch and <code>k</code> depends on the kind of box. It is often called the iron law, after Josef Hofmann, who wrote it down in the 1950s.</p>`,
      task: 'Write <code>litresFor(litres, f, newF)</code>: you have a good box of <code>litres</code> that reaches <code>f</code>. How big must a box be that reaches <code>newF</code>, just as sensitive?',
      code: js`
function litresFor(litres, f, newF) {
  return litres * f / newF
}

print('20 L reaches 60 Hz')
print('for 40 Hz:', litresFor(20, 60, 40), 'L')
print('for 30 Hz:', litresFor(20, 60, 30), 'L')
`,
      solution: js`
function litresFor(litres, f, newF) {
  return litres * (f / newF) ** 3
}

print('20 L reaches 60 Hz')
print('for 40 Hz:', litresFor(20, 60, 40), 'L')
print('for 30 Hz:', litresFor(20, 60, 30), 'L')
`,
      ...tries(['litresFor(20, 60, 30)', 160, 'One octave lower should cost eight times the box.'], ['litresFor(20, 60, 40)', 67.5]),
      hints: ['f³ × litres has to stay the same.', '<code>(f / newF) ** 3</code>'] },
  ],
  outro: '<p>Small, deep, sensitive: a design chooses two and pays with the third. When an advertisement offers all three, you now know which question to ask.</p>',
};

const COPY = { fs: 45, qes: 0.36, qms: 6, vas: 75, re: 5.4, le: 0.7, sd: 530, xmax: 7 };
const sheetL = {
  id: 'sheet', title: 'reading a data sheet', minutes: 26, bench: 'calc', blurb: 'six numbers tell you everything about the bass, and whether the sheet is telling the truth',
  steps: [
    { fig: sheet('wren, 17 cm woofer (made up for this module)', [['Fs, resonance', '38 Hz'], ['Qes, motor brake', '0.42'], ['Qms, friction', '4.3'], ['Qts, both', '0.38'], ['Vas, spring as air', '28 L'], ['Re, coil at rest', '5.8 ohm'], ['Le, inductance', '0.25 mH'], ['Sd, cone area', '136 cm²'], ['Xmax, one way', '5 mm'], ['power, heat', '60 W']]),
      say: `<p>You know most of these now. Two are new.</p>
        <p><b>Sd</b> is the area of the cone that pushes air, counted to the middle of the surround.</p>
        <p><b>Vas</b> is the softness of the spring, told in an odd and useful way: the amount of <b>air</b> that is just as springy. Shut a
        cone in front of 28 litres of air, and the air pushes back exactly as hard as wren's own spring does. In the next chapter that's what a box will be: a second spring.</p>
        <p>This set is named after Neville Thiele and Richard Small, who showed in the 1960s and 70s that it is enough to calculate any box in advance. People say <b>Thiele/Small</b>, or T/S.</p>`,
      task: 'Compare Vas with the volume of a bucket (10 litres) or a carry-on suitcase (about 35). Then go on.', check: null },
    { say: `<p>All other numbers follow from the six. The spring first. <code>C</code> is the speed of sound and <code>RHO</code> the weight of a cubic metre of air (1.2 kg); both are ready for you.</p>
        <p><code>Cms = Vas / (RHO × C² × Sd²)</code>, with Vas in cubic metres and Sd in square metres.</p>
        <p>Then the mass. You know the resonance and the spring, so turn the resonance formula round: <code>Mms = 1 / ((2π Fs)² × Cms)</code>.</p>`,
      task: 'Write both. <code>drivers.wren</code> has its values in metres already: <code>vas</code> is 0.028 and <code>sd</code> is 0.0136.',
      code: js`
function cms(d) {
  return 0
}

function mms(d) {
  return 0
}

const d = drivers.wren
print('softness', cms(d) * 1000, 'mm per newton')
print('mass    ', mms(d) * 1000, 'g')
`,
      solution: js`
function cms(d) {
  return d.vas / (RHO * C * C * d.sd * d.sd)
}

function mms(d) {
  const w = 2 * Math.PI * d.fs
  return 1 / (w * w * cms(d))
}

const d = drivers.wren
print('softness', cms(d) * 1000, 'mm per newton')
print('mass    ', mms(d) * 1000, 'g')
`,
      ...tries(['cms(drivers.wren) * 1000', w.cms * 1000, 'Sd is squared, and so is C.'], ['mms(drivers.wren) * 1000', w.mms * 1000, 'Square all of 2π times Fs.'], ['mms(drivers.crane) * 1000', cr.mms * 1000]),
      hints: ['<code>d.vas / (RHO * C * C * d.sd * d.sd)</code>', '<code>const w = 2 * Math.PI * d.fs</code>, then <code>1 / (w * w * cms(d))</code>'] },
    { say: `<p>The other way of finding out how loud a driver is: calculate it. The part of the power that becomes sound is</p>
        <p><code>part = 4π² / C³ × Fs³ × Vas / Qes</code></p>
        <p>and the sensitivity is <code>112 + 10 × log10(part)</code>.</p>
        <p>You'll recognise the iron law in there: pitch cubed, times a volume.</p>`,
      task: 'Write <code>sens(d)</code>, in dB for 1 watt at 1 metre. Then look at the advertisement in the last line.',
      code: js`
function sens(d) {
  return 0
}

print('wren ', sens(drivers.wren))
print('crane', sens(drivers.crane))
// an advert: 'compact, deep bass, a full 94 dB!'
const rook = { fs: 28, vas: 0.040, qes: 0.40 }
print('rook ', sens(rook))
`,
      solution: js`
function sens(d) {
  const k = 4 * Math.PI ** 2 / C ** 3
  const part = k * d.fs ** 3 * d.vas / d.qes
  return 112 + 10 * Math.log10(part)
}

print('wren ', sens(drivers.wren))
print('crane', sens(drivers.crane))
// an advert: 'compact, deep bass, a full 94 dB!'
const rook = { fs: 28, vas: 0.040, qes: 0.40 }
print('rook ', sens(rook))
`,
      ...tries(['sens(drivers.wren)', 87.55, 'Work out <code>part</code> first: for wren it is about 0.0036.', 0.4], ['sens(drivers.crane)', 94.7, '', 0.4]),
      hints: ['Cubed is <code>** 3</code>.', '<code>4 * Math.PI ** 2 / C ** 3 * d.fs ** 3 * d.vas / d.qes</code>'] },
    { ...quiz('Rook\'s own T/S numbers give about 85 dB, and its advertisement says 94. What is the best explanation?',
        ['The 94 was read off a peak, or measured with more than one watt', 'Most likely. A cone often has a bump somewhere in its midrange, and one point on it makes a fine headline. In the bass, where the T/S numbers count, you will get 85.'],
        ['The T/S numbers must be wrong, a maker would not exaggerate', 'T/S numbers can be off by ten or twenty per cent, which is about 1 dB here. Nine is another matter.'],
        ['It plays 94 dB in a small box and 85 in a big one', 'Far above resonance the box makes no difference to the level at all.'],
        ['The difference is the room', 'A room can add some, but a data sheet is made without one.']),
      say: '<p>Nine decibels is eight times the power.</p>', check: null },
    { say: `<p>Real sheets print handy units: litres, square centimetres, millihenries, millimetres. The formulas want cubic metres, square metres, henries and metres. More home-made designs fail here than anywhere else.</p>`,
      task: 'This function turns a printed sheet into the right units. Two lines are wrong, and the cone comes out weighing next to nothing. Mend them.',
      use: { sheet: COPY, massOf: d => derive({ ...d }).mms * 1000 },
      code: js`
function fromSheet(s) {
  return {
    fs: s.fs, qes: s.qes, qms: s.qms, re: s.re,
    vas: s.vas / 1000,    // litres
    sd: s.sd / 100,       // cm²
    le: s.le / 1000,      // mH
    xmax: s.xmax / 100,   // mm
  }
}

const crane = fromSheet(sheet)
print(crane)
print('moving mass', massOf(crane), 'g')
`,
      solution: js`
function fromSheet(s) {
  return {
    fs: s.fs, qes: s.qes, qms: s.qms, re: s.re,
    vas: s.vas / 1000,    // litres
    sd: s.sd / 10000,     // cm²
    le: s.le / 1000,      // mH
    xmax: s.xmax / 1000,  // mm
  }
}

const crane = fromSheet(sheet)
print(crane)
print('moving mass', massOf(crane), 'g')
`,
      ...tries(['fromSheet(sheet).sd', 0.053, 'A square metre is 100 cm by 100 cm. How many square centimetres is that?'], ['fromSheet(sheet).xmax', 0.007, 'Millimetres in a metre?'], ['fromSheet(sheet).vas', 0.075], ['fromSheet(sheet).le', 0.0007]),
      hints: ['One square metre is 10 000 square centimetres.', 'There are 1000 millimetres in a metre.'] },
    { say: `<p>One more thing the sheet hides in plain sight: how loud the driver can <b>ever</b> be in the bass, whatever amplifier you buy. The limit is the air it can move, area times travel.</p>
        <p>The pressure at 1 metre is <code>RHO × Sd × acceleration / 2π</code>, and the acceleration at full travel is <code>(2πf)² × Xmax</code>. Divide by √2 to go from the peak of the wave to its usual (rms) size.
        A level is <code>db(pressure / 0.00002)</code>.</p>`,
      task: 'Write <code>loudest(d, f)</code> in dB. How much does the big cone win at 40 Hz?',
      code: js`
function loudest(d, f) {
  const accel = 0
  const pressure = 0
  return db(pressure / 0.00002)
}

plot('loudest at 1 m, dB', {
  wren: f => loudest(drivers.wren, f),
  crane: f => loudest(drivers.crane, f),
}, 20, 200)
print('wren at 40 Hz ', loudest(drivers.wren, 40))
print('crane at 40 Hz', loudest(drivers.crane, 40))
`,
      solution: js`
function loudest(d, f) {
  const accel = (2 * Math.PI * f) ** 2 * d.xmax / Math.SQRT2
  const pressure = RHO * d.sd * accel / (2 * Math.PI)
  return db(pressure / 0.00002)
}

plot('loudest at 1 m, dB', {
  wren: f => loudest(drivers.wren, f),
  crane: f => loudest(drivers.crane, f),
}, 20, 200)
print('wren at 40 Hz ', loudest(drivers.wren, 40))
print('crane at 40 Hz', loudest(drivers.crane, 40))
`,
      ...(loudest => tries(['loudest(drivers.wren, 40)', loudest(w, 40), 'Acceleration is (2πf)² times the travel, divided by √2.', 0.5], ['loudest(drivers.wren, 80) - loudest(drivers.wren, 40)', 12.04, 'An octave up should win 12 dB.'], ['loudest(drivers.crane, 40)', loudest(cr, 40), 'Use <code>d.sd</code> and <code>d.xmax</code>.', 0.5]))((d, f) => 20 * Math.log10(1.2 * d.sd * (TAU * f) ** 2 * d.xmax / Math.SQRT2 / TAU / 2e-5)),
      hints: ['<code>Math.SQRT2</code> is √2.', '<code>(2 * Math.PI * f) ** 2 * d.xmax / Math.SQRT2</code>', 'Pressure: <code>RHO * d.sd * accel / (2 * Math.PI)</code>'] },
  ],
  outro: '<p>Wren stops at 89 dB at 40 Hz, with any amplifier in the world. A vented box can raise that ceiling near one pitch. That\'s the next chapter.</p>',
};

export const basics = [motor, springL, ring, impedance, loud, sheetL];
