// Chapter 3, going deep.
import { js, tries, quiz } from './kit.js';
import * as M from './model.js';
import { dipoles, jig, gate, wiring } from './drawings.js';
const { wren, finch, goose } = M.drivers, W = 2 * Math.PI, one = Math.sqrt(8);
const oneWatt = f => M.boxAt(wren, f, { vb: 0.0116, volts: one }).x * 1000;
const front = (f, x, y) => M.mag(M.edges(f, 0.25, 0.4, x / 100, y / 100));

export const deep = [
  { id: 'open', title: 'no box at all', minutes: 26, bench: 'calc', chapter: 'going deep', chapterNote: 'Open baffles, edges, processors, heat, microphones, and at the end a whole speaker of your own.',
    blurb: 'open baffles, ripoles, ribbons, and the house itself as a box',
    steps: [
      { fig: dipoles, say: `<p>The acoustics module showed what an open baffle does: the back wave slips round and cancels the front in the bass, with a figure of eight as a result. That's lovely in a room, since hardly anything goes sideways into the walls. Now build one, and ask what it costs.</p>
          <p>With a detour of <code>D</code> metres between front and back, what's left of the driver's sound is <code>2 × sin(π × f × D / C)</code>. For a cone on a board 40 cm wide, <code>D</code> is roughly 0.3 m.</p>
          <p>The driver alone, near the floor at one metre, manages <code>RHO × 2π × f² × Vd / √2</code> pascal.</p>`,
        task: 'Write <code>most(cm2, mm, f, D)</code>: the loudest an open baffle can go at a low pitch, in dB at one metre.',
        code: js`
function most(cm2, mm, f, D) {
  const vd = cm2 / 10000 * mm / 1000
  const alone = RHO * 2 * Math.PI * f * f * vd / Math.SQRT2
  return db(alone / 0.00002)
}

// a goose: 850 cm2, 8 mm
print('at 40 Hz:', most(850, 8, 40, 0.3), 'dB')
print('at 80 Hz:', most(850, 8, 80, 0.3), 'dB')
`,
        solution: js`
function most(cm2, mm, f, D) {
  const vd = cm2 / 10000 * mm / 1000
  const alone = RHO * 2 * Math.PI * f * f * vd / Math.SQRT2
  const left = 2 * Math.sin(Math.PI * f * D / C)
  return db(alone * left / 0.00002)
}

// a goose: 850 cm2, 8 mm
print('at 40 Hz:', most(850, 8, 40, 0.3), 'dB')
print('at 80 Hz:', most(850, 8, 80, 0.3), 'dB')
`,
        ...tries(['most(850, 8, 40, 0.3)', 96.0, 'Multiply the pressure by what is left after the back wave went round.', 0.3], ['most(850, 8, 80, 0.3)', 113.9, '', 0.3]),
        hints: ['<code>const left = 2 * Math.sin(Math.PI * f * D / C)</code>', 'Multiply before you turn it into dB.', 'From 80 down to 40 Hz it loses 18 dB: 12 from the cone, 6 from the way round.'] },
      { say: `<p>A <b>ripole</b> folds that board into a small box with two woofers face to face. The slot between them is the front, two chambers on the outside are the back. The narrow air loads the cones, so their resonance drops by some hertz, and the pushes of the two cones cancel in the wood.</p>
          <p>The price is a whistle. The slot is a tube with one closed end, so it sings where a quarter of a wave fits in its depth. The filter must stop the music well before that, at least an octave lower and steep.</p>`,
        task: 'Write <code>stopAt(depthCm)</code>: the highest sensible crossover, one octave below the slot\'s own note.',
        code: js`
function stopAt(depthCm) {
  return 1000
}

print('a slot 30 cm deep: stop at', stopAt(30), 'Hz')
print('a slot 45 cm deep: stop at', stopAt(45), 'Hz')
`,
        solution: js`
function stopAt(depthCm) {
  const sings = C / (4 * depthCm / 100)
  return sings / 2
}

print('a slot 30 cm deep: stop at', stopAt(30), 'Hz')
print('a slot 45 cm deep: stop at', stopAt(45), 'Hz')
`,
        ...tries(['stopAt(30)', 142.9, 'Closed at one end: a quarter of a wave fits.'], ['stopAt(45)', 95.3]),
        hints: ['The note: <code>C / (4 * metres)</code>.', 'An octave lower is half.', 'Slot widths come from practice: builders often make the front opening a quarter to a third of the area of both cones together.'] },
      { say: `<p>Other people take the opposite road and cut a hole in the ceiling. The loft becomes the box. It's called an <b>infinite baffle</b>: so much air behind the cone that its spring hardly counts.</p>
          <p>How much is enough? You have the formula: in a space of <code>vb</code> litres, <code>fs</code> goes up by <code>√(1 + vas / vb)</code>.</p>`,
        task: 'Write <code>rise(vas, room)</code>: by how many per cent the resonance goes up. How much air keeps it below 5 %?',
        code: js`
function rise(vas, room) {
  return 0
}

// four big woofers with a Vas of 250 L each
for (const times of [1, 4, 10, 40])
  print(times, 'x Vas:', rise(1000, 1000 * times), '%')
`,
        solution: js`
function rise(vas, room) {
  return 100 * (Math.sqrt(1 + vas / room) - 1)
}

// four big woofers with a Vas of 250 L each
for (const times of [1, 4, 10, 40])
  print(times, 'x Vas:', rise(1000, 1000 * times), '%')
`,
        ...tries(['rise(1000, 1000)', 41.42, 'Per cent: how much more than 1, times a hundred.'], ['rise(1000, 10000)', 4.881]),
        hints: ['<code>Math.sqrt(1 + vas / room)</code> is the factor.', 'Take off 1 and multiply by 100. About ten times Vas does it.'] },
      { ...quiz('You plan that hole: four 38 cm woofers between the living room and the loft. Which of these must be settled before you pick up a saw?',
          ['Whether that ceiling carries 60 kg that shakes, and whether anything in the loft shares air with a gas boiler or flue', 'Yes. Ask somebody who knows the building: joists, fire separation, insulation, flues. Mount the drivers in pairs, facing each other in a small box, so their pushes cancel and do not shake the joists.'],
          ['Whether the loft is exactly ten times Vas', 'Four times is fine too, and most lofts are far bigger.'],
          ['Which wool to put in the loft', 'With that much air there is nothing to stuff.'],
          ['How to tune the port', 'There is no port. The back of the cones simply stays upstairs.']),
        say: '<p>Beautiful bass, no box in the room, and a hole in the house.</p>', check: null },
      { say: `<p>A <b>ribbon</b> is a dipole that is all motor: a strip of thin aluminium between magnets, being coil and cone in one. It weighs next to nothing and it can hardly move, so it plays the treble and, if it's long, the midrange.</p>
          <p>Where must it stop? This function gives the travel in mm for a level at one metre. It says that travel only doubles when you go down an octave, and somebody tore a ribbon believing it.</p>`,
        task: 'Repair <code>travel(dB, f, cm2)</code>.',
        code: js`
function travel(dB, f, cm2) {
  const pascal = 0.00002 * 10 ** (dB / 20) * Math.SQRT2
  const area = cm2 / 10000
  return 1000 * pascal / (RHO * 2 * Math.PI * f * area)
}

// a long ribbon of 300 cm2, peaks of 100 dB
for (const f of [1000, 500, 250, 125])
  print(f, 'Hz:', travel(100, f, 300), 'mm')
`,
        solution: js`
function travel(dB, f, cm2) {
  const pascal = 0.00002 * 10 ** (dB / 20) * Math.SQRT2
  const area = cm2 / 10000
  return 1000 * pascal / (RHO * 2 * Math.PI * f * f * area)
}

// a long ribbon of 300 cm2, peaks of 100 dB
for (const f of [1000, 500, 250, 125])
  print(f, 'Hz:', travel(100, f, 300), 'mm')
`,
        ...tries(['travel(100, 250, 300)', 0.2, 'An octave lower asks for four times the travel.'], ['travel(100, 500, 300)', 0.05]),
        hints: ['Turn round the formula for the pressure: it has f² in it.', 'And the loss from the open back comes on top. That is why long ribbons usually hand over somewhere between 200 and 500 Hz, with a steep filter.'] },
      { ...quiz('Four drivers lie on the table. Which one goes on the open baffle for the bass?',
          ['Qts 0.7, fs 30 Hz, 850 cm², 8 mm travel', 'Yes. A high Q lifts the bass a little where the baffle loses it, and the large area and travel pay for the rest.'],
          ['Qts 0.25, fs 45 Hz, 530 cm², 7 mm travel', 'A strong motor holds the cone back in the bass. On top of the baffle loss there would be little left. This one belongs in a horn or a port.'],
          ['Qts 0.7, fs 30 Hz, 130 cm², 4 mm travel', 'The right Q, but it moves about a thirteenth of the air.'],
          ['Qts 0.4, fs 90 Hz, 530 cm², 3 mm travel', 'A midrange driver. Below 90 Hz it falls by itself, and the baffle takes more.']),
        say: '<p>The goose finally finds its home.</p>', check: null },
    ],
    outro: '<p>Without a box you lose the knock of the walls and the push of a trapped spring, and you pay in cone and travel. If you like systems of this kind, Paul Cowan has documented years of ribbons, panels and house-sized bass at cowanaudio.com (link on the module\'s page).</p>' },

  { id: 'edges', title: 'the shape of the front', minutes: 22, bench: 'calc', blurb: 'edges are small late echoes; and a coil that repairs a whole step',
    steps: [
      { say: `<p>You know the baffle step: high notes all go forward, low notes go round and lose up to 6 dB in front. Between the two, the front panel does something less tidy.</p>
          <p>Sound runs along the panel and reaches the edge. There it suddenly has more room, and a part turns back out of step, as a weak echo. On the axis you hear the driver <b>minus half</b> of what it sent to the edge, a little late.</p>
          <p>On a round panel with the driver exactly in the middle, every part of the edge is equally late. The echo is <code>turn(-360 × f × r / C, 0.5)</code>, a pair.</p>`,
        task: 'Write <code>disc(f, r)</code>, the size of 1 minus the echo, and look how far up and down it goes.',
        code: js`
function disc(f, r) {
  return 1
}

plot('a driver in the middle of a disc, dB',
  f => db(disc(f, 0.15)), 50, 10000)
`,
        solution: js`
function disc(f, r) {
  const echo = turn(-360 * f * r / C, 0.5)
  return mag(sub([1, 0], echo))
}

plot('a driver in the middle of a disc, dB',
  f => db(disc(f, 0.15)), 50, 10000)
`,
        ...tries(['disc(1, 0.15)', 0.5, 'Far down, what is left is a half: the baffle step.'], ['disc(343 / 0.3, 0.15)', 1.5, 'Where the echo is half a wave late, it helps.'], ['disc(343 / 0.15, 0.15)', 0.5, 'A whole wave late, and it takes away again.']),
        hints: ['<code>sub([1, 0], echo)</code>, then <code>mag</code>.', 'A real tweeter beams at high pitches and sends less along the panel, so high up the ripples are smaller than here.'] },
      { say: `<p>Ripples of nearly 10 dB, because all echoes arrive together. So spread them out: put the driver where every edge is at a different distance.</p>
          <p><code>front(f, x, y)</code> does the sum for a panel of 25 by 40 cm, with the tweeter <code>x</code> cm from the left edge and <code>y</code> cm from the top.</p>`,
        use: { front },
        task: 'Find a place with a ripple below ± 1.5 dB between 800 and 8000 Hz. The dome needs 5 cm around it, so stay at least that far from each edge.',
        code: js`
const x = 12.5, y = 12.5

function ripple(x, y) {
  const all = freqs(800, 8000, 60).map(f => db(front(f, x, y)))
  return (Math.max(...all) - Math.min(...all)) / 2
}

print('ripple: +-', ripple(x, y), 'dB')
plot('on the axis, dB', {
  'in the middle': f => db(front(f, 12.5, 12.5)),
  'your place': f => db(front(f, x, y)),
}, 100, 10000)
`,
        solution: js`
const x = 7, y = 12

function ripple(x, y) {
  const all = freqs(800, 8000, 60).map(f => db(front(f, x, y)))
  return (Math.max(...all) - Math.min(...all)) / 2
}

print('ripple: +-', ripple(x, y), 'dB')
plot('on the axis, dB', {
  'in the middle': f => db(front(f, 12.5, 12.5)),
  'your place': f => db(front(f, x, y)),
}, 100, 10000)
`,
        probe: { x: 'x', y: 'y' },
        check: r => {
          if (r.error) return 'It stopped: ' + r.error;
          const { x, y } = r.values;
          if (!(x >= 5 && x <= 20 && y >= 5 && y <= 35)) return `At ${x}, ${y} the dome hangs over an edge.`;
          const a = M.freqs(800, 8000, 60).map(f => M.db(front(f, x, y))), rip = (Math.max(...a) - Math.min(...a)) / 2;
          return rip < 1.5 || `At ${x}, ${y} I measure ± ${rip.toFixed(1)} dB. Give the left, right and top edges three clearly different distances.`;
        },
        hints: ['Change <code>x</code> first: well off the middle, around 7.', 'Then <code>y</code>: not the same as x, and not the same as 25 − x.', 'You could also let two loops try every place and keep the best. Computers don\'t mind.'] },
      { say: `<p>Now repair the step itself. It costs up to 6 dB in the bass, so make everything above it quieter: a coil with a resistor beside it, in the line to the driver. Low notes take the coil, high notes must go through the resistor.</p>
          <p>For <code>dB</code> of loss on a load of <code>Z</code>: <code>R = Z × (10^(dB/20) − 1)</code>. For the middle of the step at <code>f</code>: <code>L = R × √(Z / (Z + R)) / (2πf)</code>.</p>`,
        task: 'Write <code>step(dB, Z, f)</code>, giving <code>[ohm, mH]</code>. A front panel of 25 cm has its middle at 115 / 0.25 = 460 Hz.',
        code: js`
function step(dB, Z, f) {
  return [0, 1]
}

const [R, mH] = step(4, 8, 460)
print(R, 'ohm beside', mH, 'mH')
const inline = f => {                    // R beside L
  const coil = [0, 2 * Math.PI * f * mH / 1000]
  return div(mul([R, 0], coil), add([R, 0], coil))
}
plot('what reaches 8 ohm, dB',
  f => db(8 / mag(add([8, 0], inline(f)))), 20, 10000)
`,
        solution: js`
function step(dB, Z, f) {
  const R = Z * (10 ** (dB / 20) - 1)
  const L = R * Math.sqrt(Z / (Z + R)) / (2 * Math.PI * f)
  return [R, 1000 * L]
}

const [R, mH] = step(4, 8, 460)
print(R, 'ohm beside', mH, 'mH')
const inline = f => {                    // R beside L
  const coil = [0, 2 * Math.PI * f * mH / 1000]
  return div(mul([R, 0], coil), add([R, 0], coil))
}
plot('what reaches 8 ohm, dB',
  f => db(8 / mag(add([8, 0], inline(f)))), 20, 10000)
`,
        ...tries(['step(6, 8, 460)', [7.962, 1.950], 'Six dB needs a resistor as large as the load.'], ['step(4, 8, 460)', [4.679, 1.286]]),
        hints: ['<code>10 ** (dB / 20) - 1</code>, times Z.', 'The coil comes out in henry; you want mH.', 'In a two-way the woofer coil of the crossover is often simply made larger, and does both jobs.'] },
      { ...quiz('Why do many designers take off only 3 or 4 dB, when the step is 6?',
          ['In a room the walls and the floor give part of the bass back', 'Yes. Six dB is right outdoors, on a pole. Close to a wall, even less is needed. This is why some speakers have a switch or a plug in the port for it.'],
          ['Because 6 dB coils do not exist', 'You just calculated one.'],
          ['The woofer would get too loud', 'The network makes nothing louder. It takes away above the step.'],
          ['To protect the amplifier', 'The network makes the load lighter, if anything.']),
        say: '<p>You took 4 dB, not 6.</p>', check: null },
      { ...quiz('Your 88 dB woofer goes into a two-way with 4 dB of step correction. The shop asks how sensitive the finished speaker is.',
          ['About 84 dB', 'Yes. The bass was at 84 in front all along; you brought the rest down to it. This is why slim, honest speakers are so quiet per watt.'],
          ['88 dB, the woofer has not changed', 'The woofer has not, but between its midrange and you there now is a resistor.'],
          ['92 dB', 'Nothing passive adds level.'],
          ['86 dB, half of the 4 counts', 'Above the step all 4 dB are gone.']),
        say: '<p>Nothing is free.</p>', check: null },
      { ...quiz('A maker rounds the edges of the box with a radius of 3 mm and writes "no more diffraction". Your view?',
          ['It looks nice, but at 2 kHz the wave is 17 cm long and does not notice 3 mm', 'Yes. A round edge starts to help when it is a fair part of the wavelength. That means centimetres in the midrange. Placing the tweeter well off the middle costs nothing.'],
          ['Any rounding removes the echo', 'The echo comes from the change in room around the wave, and a tiny radius is as sudden as a sharp corner.'],
          ['Edges only matter in the bass', 'In the bass the whole box is small compared with the wave. That is the step, not the ripple.'],
          ['Felt on the panel makes it worse', 'Thick felt around a tweeter does help high up, since it weakens what runs to the edge.']),
        say: '<p>And something for the brochure readers.</p>', check: null },
    ],
    outro: '<p>Off the middle, unequal distances, and a coil that pays for the step. You will need all three in the last lesson.</p>' },

  { id: 'active', title: 'a processor instead of coils', minutes: 28, bench: 'calc', blurb: 'an amplifier for each driver, delays in samples, and bass that is lifted by arithmetic',
    steps: [
      { say: `<p>In an <b>active</b> speaker the music is split first, while it is still a small signal or a stream of numbers. Then every driver gets its own amplifier. No big coils, no lost watts, and each filter sees a perfect load.</p>
          <p>The usual choice is the fourth-order <b>Linkwitz-Riley</b>. It sounds grand and is simple: the same second-order Butterworth filter twice in a row. Multiply a pair with itself and you have it.</p>
          <p><code>low2(f)</code> and <code>high2(f)</code> are the Butterworth halves, as pairs.</p>`,
        use: { low2: f => M.lowpass2(f, 2000, Math.SQRT1_2), high2: f => M.mul(M.lowpass2(f, 2000, Math.SQRT1_2), [-((f / 2000) ** 2), 0]) },
        task: 'Write <code>low4(f)</code> and <code>high4(f)</code>.',
        code: js`
const low4 = f => low2(f)
const high4 = f => high2(f)

plot('Linkwitz-Riley at 2 kHz, dB', {
  low: f => Math.max(-60, db(mag(low4(f)))),
  high: f => Math.max(-60, db(mag(high4(f)))),
  together: f => Math.max(-60, db(mag(add(low4(f), high4(f))))),
}, 200, 20000)
print('each at 2 kHz:', db(mag(low4(2000))), 'dB')
`,
        solution: js`
const low4 = f => mul(low2(f), low2(f))
const high4 = f => mul(high2(f), high2(f))

plot('Linkwitz-Riley at 2 kHz, dB', {
  low: f => Math.max(-60, db(mag(low4(f)))),
  high: f => Math.max(-60, db(mag(high4(f)))),
  together: f => Math.max(-60, db(mag(add(low4(f), high4(f))))),
}, 200, 20000)
print('each at 2 kHz:', db(mag(low4(2000))), 'dB')
`,
        ...tries(['mag(low4(2000))', 0.5, 'Twice 3 dB down is 6 dB down: a half.'], ['mag(add(low4(1300), high4(1300)))', 1, 'Together they should be 1 everywhere, without swapping any wires.'], ['mag(high4(200)) < 0.001', true]),
        hints: ['<code>mul(a, a)</code> multiplies a pair with itself.'] },
      { say: `<p>The halves only add up if they leave together. In the passive speaker the woofer sat 20 mm further back and you had to live with it. A processor simply makes the nearer driver wait.</p>
          <p>Waiting is counted in <b>samples</b>, the numbers per second in a digital signal, here 48000. This program has it backwards.</p>`,
        task: 'Repair <code>delays(woofer, tweeter)</code>. It gets how far each driver sits from the ear in mm, and gives the samples each has to wait, as <code>[woofer, tweeter]</code>. The furthest driver never waits.',
        code: js`
function delays(woofer, tweeter) {
  const near = Math.min(woofer, tweeter)
  const samples = mm => mm / 1000 / C * 48000
  return [samples(woofer - near), samples(tweeter - near)]
}

print('woofer 20 mm further:', delays(2020, 2000))
`,
        solution: js`
function delays(woofer, tweeter) {
  const far = Math.max(woofer, tweeter)
  const samples = mm => mm / 1000 / C * 48000
  return [samples(far - woofer), samples(far - tweeter)]
}

print('woofer 20 mm further:', delays(2020, 2000))
`,
        ...tries(['delays(2020, 2000)', [0, 2.799], 'The tweeter is nearer, so the tweeter waits.'], ['delays(1000, 1343)', [48, 0], 'And it must work the other way round too.']),
        hints: ['Measure from the furthest driver.', '<code>far - woofer</code> is zero when the woofer is the furthest.', '2.8 samples is no whole number. Processors either round it (3 samples is 21 mm) or use a filter that delays by a fraction.'] },
      { say: `<p>Now a clever one. A closed box falls away at <code>fc</code> with a certain Q, exactly as calculated. So a filter can undo that shape and put another in its place: lower, and with the Q you like. It is called the <b>Linkwitz transform</b>.</p>
          <p>Its strength at any pitch is simply <b>new shape / old shape</b>. <code>left(f, fc, q)</code> is the shape from the closed-box lesson.</p>`,
        use: { left: (f, fc, q) => { const r = f / fc; return r * r / Math.hypot(1 - r * r, r / q); } },
        task: 'Write <code>lift(f)</code> in dB, for a box with fc 81 Hz and Qtc 0.81 that must behave like 40 Hz and 0.707.',
        code: js`
const lift = f => 0

plot('level, dB', {
  'the box': f => db(left(f, 81, 0.81)),
  'the filter': lift,
  'together': f => db(left(f, 81, 0.81)) + lift(f),
}, 15, 500)
print('at 20 Hz:', lift(20), 'dB')
`,
        solution: js`
const lift = f => db(left(f, 40, 0.707) / left(f, 81, 0.81))

plot('level, dB', {
  'the box': f => db(left(f, 81, 0.81)),
  'the filter': lift,
  'together': f => db(left(f, 81, 0.81)) + lift(f),
}, 15, 500)
print('at 20 Hz:', lift(20), 'dB')
`,
        ...tries(['lift(1)', 12.25, 'Far down it should be all the way up: (81 / 40)² is about 12 dB.'], ['Math.abs(lift(2000)) < 0.1', true, 'High up it should do nothing.'], ['lift(40)', 9.2, 'New shape divided by old shape, in dB.', 4]),
        hints: ['<code>db(new / old)</code>'] },
      { say: `<p>Twelve decibels. What does that ask of the amplifier? And of the cone, which already moves most down there?</p>`,
        task: 'Write <code>watts(plain, dB)</code>: the power needed when a note that took <code>plain</code> watts is lifted by <code>dB</code>. And <code>travel(mm, dB)</code> for the cone.',
        code: js`
const watts = (plain, dB) => plain
const travel = (mm, dB) => mm

print('5 W lifted 12 dB: ', watts(5, 12), 'W')
print('2 mm lifted 12 dB:', travel(2, 12), 'mm')
`,
        solution: js`
const watts = (plain, dB) => plain * 10 ** (dB / 10)
const travel = (mm, dB) => mm * 10 ** (dB / 20)

print('5 W lifted 12 dB: ', watts(5, 12), 'W')
print('2 mm lifted 12 dB:', travel(2, 12), 'mm')
`,
        ...tries(['watts(5, 10)', 50, 'Ten dB is ten times the power.'], ['travel(2, 12)', 7.96, 'Travel goes with the volts: twenty in the formula.']),
        hints: ['Power: divide the dB by 10. Travel and volts: by 20.', 'So a wren gives up here above a few watts. The transform is for quiet rooms, or for large cones.'] },
      { say: `<p>One happy surprise of an amplifier per driver, <b>bi-amping</b>: headroom. If one amplifier carries bass and treble at once, their peaks sit on top of each other. Volts add, not watts.</p>`,
        task: 'Write <code>single(a, b)</code>: how many watts <b>one</b> amplifier needs to do the work of two that give <code>a</code> and <code>b</code> watts, at the moment both peak. (Same impedance for all.)',
        code: js`
function single(a, b) {
  return a + b
}

print('50 + 50 W:', single(50, 50), 'W')
print('90 + 10 W:', single(90, 10), 'W')
`,
        solution: js`
function single(a, b) {
  return (Math.sqrt(a) + Math.sqrt(b)) ** 2
}

print('50 + 50 W:', single(50, 50), 'W')
print('90 + 10 W:', single(90, 10), 'W')
`,
        ...tries(['single(50, 50)', 200, 'Volts go with the root of the watts. Add those, then square.'], ['single(90, 10)', 160]),
        hints: ['<code>Math.sqrt(a)</code> stands for the volts.', 'This is the best case, for two steady tones. With music the gain is real but smaller.'] },
      { ...quiz('Your new active speaker has the tweeter wired straight to its amplifier. No capacitor, no coil. What still deserves one?',
          ['The tweeter: a large series capacitor, against thumps, DC and wrongly loaded settings', 'Yes. Choose it so large that it does nothing in the working range, an octave or two below. It has saved many domes from the day somebody loaded the bass preset into the treble channel.'],
          ['The woofer: a coil against radio waves', 'Radio is not what kills woofers.'],
          ['Nothing. A processor makes no mistakes', 'It does what it is told, also when it is told nonsense. And amplifiers can thump when switched on.'],
          ['The mains plug', 'That one needs its earth, a fuse and nothing home-made.']),
        say: '<p>Always connect the first time at the lowest volume, with a cheap driver in place of the good one if you have it.</p>', check: null },
    ],
    outro: '<p>A processor can bend levels, times and slopes at will. It cannot make air move without a cone that travels. The next lesson is about that.</p>' },

  { id: 'limits', title: 'how loud before it hurts', minutes: 26, bench: 'calc', blurb: 'the end of the travel, a coil that cooks, and what distortion figures say',
    steps: [
      { say: `<p>There are two ways to break a woofer. In the low bass it runs out of <b>travel</b>. Higher up it hardly moves and quietly <b>cooks</b>.</p>
          <p><code>oneWatt(f)</code> is the travel in mm of a wren in its closed box, with one watt. Travel grows with the root of the power, so four watts double it.</p>`,
        use: { oneWatt },
        task: 'Write <code>safe(f)</code>: the watts it takes at that pitch. The cone may go 5 mm; the coil may get 60 W. The lower of the two counts.',
        code: js`
function safe(f) {
  return 60
}

for (const f of [30, 50, 80, 120, 300])
  print(f, 'Hz:', safe(f), 'W')
plot('safe power, watts', safe, 20, 500)
`,
        solution: js`
function safe(f) {
  const byTravel = (5 / oneWatt(f)) ** 2
  return Math.min(60, byTravel)
}

for (const f of [30, 50, 80, 120, 300])
  print(f, 'Hz:', safe(f), 'W')
plot('safe power, watts', safe, 20, 500)
`,
        ...tries(['safe(40)', (5 / oneWatt(40)) ** 2, 'How many times may the travel grow? Square that.'], ['safe(300)', 60, 'High up the heat decides.']),
        hints: ['<code>(5 / oneWatt(f)) ** 2</code>', '<code>Math.min</code> of the two.', 'A "60 W" woofer takes ten in the deep bass. The label told you about the heat only.'] },
      { say: `<p>What does heat do before it kills? Copper resists more when it's warm: 0.39 % more for every degree. At the same volts less current flows, and the speaker gets <b>quieter</b> while you play.</p>`,
        task: 'Write <code>hot(ohm, degrees)</code>, the resistance after warming up by that many degrees. Then <code>lost(degrees)</code>, how many dB of level that costs (a positive number).',
        code: js`
const hot = (ohm, degrees) => ohm
const lost = degrees => 0

for (const d of [50, 100, 200])
  print('+', d, 'degrees:', hot(5.8, d), 'ohm,', lost(d), 'dB')
`,
        solution: js`
const hot = (ohm, degrees) => ohm * (1 + 0.0039 * degrees)
const lost = degrees => db(hot(1, degrees))

for (const d of [50, 100, 200])
  print('+', d, 'degrees:', hot(5.8, d), 'ohm,', lost(d), 'dB')
`,
        ...tries(['hot(5.8, 200)', 10.32, '0.0039 per degree, on top of 1.'], ['lost(200)', 5.01, 'The current falls by the same factor as the resistance grows.']),
        hints: ['<code>ohm * (1 + 0.0039 * degrees)</code>', '<code>db( )</code> of how many times larger the resistance became.', 'The Q of the woofer rises along with it, so a hot speaker is also a boomier one. Vented boxes suffer more than closed ones.'] },
      { say: `<p>Handy: the coil is its own thermometer. Measure its resistance cold, play loud for a while, switch off, measure again at once.</p>
          <p>This program finds only 0.78 degrees for a coil that is too hot to touch.</p>`,
        task: 'Repair <code>warmer(cold, now)</code>, in degrees.',
        code: js`
function warmer(cold, now) {
  return (now - cold) / cold
}

print('5.8 ohm became 8.1:', warmer(5.8, 8.1), 'degrees')
`,
        solution: js`
function warmer(cold, now) {
  return (now - cold) / cold / 0.0039
}

print('5.8 ohm became 8.1:', warmer(5.8, 8.1), 'degrees')
`,
        ...tries(['warmer(5.8, 8.1)', 101.7, 'It says by which part the resistance grew. How many degrees is that, at 0.0039 each?'], ['warmer(10, 10)', 0]),
        hints: ['Divide by <code>0.0039</code>.', 'Coil glue and paper often stand 150 to 250 degrees for a short time. The sheet may tell.'] },
      { say: `<p>Long before anything breaks, the cone stops following exactly. Near the ends of its travel the motor weakens and the spring stiffens. A pure tone of 50 Hz then brings along 100, 150, 200 Hz: <b>harmonics</b>, together called distortion.</p>
          <p>An analyser shows how far each lies below the tone, for example −40 dB. To get the well-known percentage, turn each into a ratio, then take the root of the sum of the squares.</p>`,
        task: 'Write <code>percent(list)</code> for a list of levels in dB below the tone.',
        code: js`
function percent(list) {
  let sum = 0
  return 100 * Math.sqrt(sum)
}

print('quiet:', percent([-52, -60]), '%')
print('loud: ', percent([-30, -26, -44]), '%')
`,
        solution: js`
function percent(list) {
  let sum = 0
  for (const dB of list) sum += (10 ** (dB / 20)) ** 2
  return 100 * Math.sqrt(sum)
}

print('quiet:', percent([-52, -60]), '%')
print('loud: ', percent([-30, -26, -44]), '%')
`,
        ...tries(['percent([-40])', 1, 'Forty dB down is a hundredth.'], ['percent([-30, -26, -44])', 5.96]),
        hints: ['A ratio from dB: <code>10 ** (dB / 20)</code>.', 'Square it, add it, and take the root after the loop.', 'The figure hides which harmonics they are. High ones, the seventh say, are heard much sooner than the second.'] },
      { ...quiz('A party ends with a rough, scraping woofer. The amplifier had failed and put 60 volts of <b>direct current</b> on it. What happened inside?',
          ['The cone sat pushed out to one side and the coil burned without moving air', 'Yes. DC makes no sound, only heat, and a still cone cools nothing. That is why amplifiers have protection that cuts the speaker off at DC. Check the amplifier before you connect the next driver!'],
          ['The magnet lost its strength', 'It would take far more than a hot coil to do that to a ceramic magnet.'],
          ['The box burst', 'A shifted cone does not raise the pressure for long.'],
          ['The tweeter took the DC', 'Its capacitor keeps DC away. That is one more reason to have one.']),
        say: '<p>One evening, 60 volts.</p>', check: null },
      { ...quiz('A good magnet and basket with a burnt coil can be <b>reconed</b>: new cone, coil and suspension, glued in as one kit. Which step decides whether it will scrape?',
          ['Centring the coil in a perfectly clean gap, with thin strips (shims) that stay in until the glue has set', 'Yes. The gap is tenths of a millimetre on each side. Tape it off while you clean away the old glue, get every crumb of iron out with sticky tape, then shim, glue, wait, and only then take out the shims and close the dust cap.'],
          ['The colour of the new cone', 'Not even a little.'],
          ['Gluing the dust cap first', 'Then you cannot reach the shims. It goes on last.'],
          ['Using as much glue as fits', 'Glue adds weight and can run into the gap.']),
        say: '<p>Solvents for old glue need open windows, gloves and no flames. And after a recone, measure the parameters again: it is a new driver.</p>', check: null },
    ],
    outro: '<p>Travel in the deep bass, heat above it, distortion before both. If you know these three curves, you know what "60 W" was hiding.</p>' },
];
