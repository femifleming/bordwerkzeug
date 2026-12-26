// Chapter 3, going deep.
import { js, tries, quiz } from './kit.js';
import * as M from './model.js';
import { dipoles, jig, gate, wiring, cabinet, sheet } from './drawings.js';
const { wren, finch, goose } = M.drivers, W = 2 * Math.PI, one = Math.sqrt(8);
/** the wren loose on the table */
const loose = f => M.mag(M.boxAt(wren, f, { le: false }).z);
/** cone travel of the finished stand speaker at one watt, mm: 22 L tuned to 38 Hz */
const travel = f => M.boxAt(wren, f, { vb: 0.022, fb: 38, ql: 10, volts: one }).x * 1000;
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
    outro: '<p>Without a box you lose the knock of the walls and the push of a trapped spring, and you pay in cone and travel. If you like systems of this kind, William Cowan has documented years of ribbons, panels and house-sized bass at cowanaudio.com (link on the module\'s page).</p>' },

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

  { id: 'jig', title: 'measuring a driver', minutes: 28, bench: 'calc', blurb: 'one resistor, a sound card, and all the numbers of the data sheet',
    steps: [
      { fig: jig, say: `<p>You can check a data sheet at home. Put a resistor of about 10 ohms between the output of a small amplifier and the driver. Measure two voltages: <code>V1</code> before the resistor, <code>V2</code> after it, across the driver.</p>
          <p>The same current runs through both. So with <code>h = V2 / V1</code>, the driver is <code>Z = R × h / (1 − h)</code>.</p>
          <p>A sound card gives <code>h</code> for every pitch as a pair, because the driver also shifts the wave. <code>mul</code>, <code>div</code> and <code>sub</code> work on pairs; write the number 1 as <code>[1, 0]</code>.</p>
          <p>Only use an amplifier whose black terminal is ground, at a volt or less, and check the sound card's limit first. Many amplifiers are <b>bridged</b>: neither terminal is ground, and joining one to the sound card can ruin both.</p>`,
        task: 'Write <code>impedance(h, R)</code> as a pair.',
        code: js`
function impedance(h, R) {
  return h
}

// half the voltage is left, no shift:
print(impedance([0.5, 0], 10))
// at a pitch above the resonance:
print(impedance([0.42, 0.11], 10), 'ohm')
`,
        solution: js`
function impedance(h, R) {
  return mul([R, 0], div(h, sub([1, 0], h)))
}

// half the voltage is left, no shift:
print(impedance([0.5, 0], 10))
// at a pitch above the resonance:
print(impedance([0.42, 0.11], 10), 'ohm')
`,
        ...tries(['impedance([0.5, 0], 10)[0]', 10, 'Half is left: then the driver equals the resistor.'], ['impedance([0.42, 0.11], 10)', [6.638, 3.156]], ['impedance([0.8, 0], 5)[0]', 20]),
        hints: ['<code>sub([1, 0], h)</code> is 1 − h.', 'Then <code>div(h, that)</code>, times <code>[R, 0]</code>.', 'First measure a known 8.2 ohm resistor in place of the driver. If the jig does not say 8.2, trust nothing else it says.'] },
      { say: `<p>Hang the driver free, away from walls, and sweep. <code>ohms(f)</code> is what you'd get from a wren. The peak is at <code>fs</code>. Its height and its <b>width</b> give the Qs.</p>
          <p>Take <code>Re</code>, the resistance for DC, and <code>top</code>, the height of the peak. On both sides of the peak look for the pitches where the impedance is <code>√(top × Re)</code>. Call them <code>f1</code> and <code>f2</code>.</p>`,
        use: { ohms: loose },
        task: 'Finish <code>side(from, step)</code>: start at the peak and walk with small steps until the impedance has fallen to <code>level</code>. Give back that pitch.',
        code: js`
const fs = 38, Re = 5.8, top = ohms(fs)
const level = Math.sqrt(top * Re)

function side(from, step) {
  let f = from
  return f
}

const f1 = side(fs, -0.05), f2 = side(fs, 0.05)
print('peak', top, 'ohm, level', level, 'ohm')
print('f1', f1, 'Hz and f2', f2, 'Hz')
print('check: root of f1 x f2 =', Math.sqrt(f1 * f2))
plot('impedance, ohms', ohms, 10, 200)
`,
        solution: js`
const fs = 38, Re = 5.8, top = ohms(fs)
const level = Math.sqrt(top * Re)

function side(from, step) {
  let f = from
  while (ohms(f) > level) f += step
  return f
}

const f1 = side(fs, -0.05), f2 = side(fs, 0.05)
print('peak', top, 'ohm, level', level, 'ohm')
print('f1', f1, 'Hz and f2', f2, 'Hz')
print('check: root of f1 x f2 =', Math.sqrt(f1 * f2))
plot('impedance, ohms', ohms, 10, 200)
`,
        ...tries(['side(38, -0.05)', 25.97, 'Walk down while the impedance is above the level.', 1], ['side(38, 0.05)', 55.6, 'Walk up in the same way.', 1]),
        hints: ['A loop: <code>while (ohms(f) > level) f += step</code>', 'The check line has to give back fs. If it doesn\'t, the measurement was noisy or the driver was not hanging free.'] },
      { say: `<p>Now three lines of arithmetic, and the Qs appear. With <code>r = top / Re</code>:</p>
          <p><code>Qms = fs × √r / (f2 − f1)</code></p>
          <p><code>Qes = Qms / (r − 1)</code></p>
          <p>And <code>Qts</code> is the two of them together, as if they were resistors side by side.</p>`,
        task: 'Write <code>qs(fs, Re, top, f1, f2)</code>, giving <code>[Qms, Qes, Qts]</code>.',
        code: js`
function qs(fs, Re, top, f1, f2) {
  const r = top / Re
  return [0, 0, 0]
}

print(qs(38, 5.8, 65.2, 25.97, 55.6))
`,
        solution: js`
function qs(fs, Re, top, f1, f2) {
  const r = top / Re
  const qms = fs * Math.sqrt(r) / (f2 - f1)
  const qes = qms / (r - 1)
  return [qms, qes, qms * qes / (qms + qes)]
}

print(qs(38, 5.8, 65.2, 25.97, 55.6))
`,
        ...tries(['qs(38, 5.8, 65.2, 25.97, 55.6)', [4.3, 0.42, 0.3826]], ['qs(50, 6, 54, 40, 62.5)', [6.667, 0.8333, 0.7407], 'Here r is 9 and its root 3.']),
        hints: ['Product over sum for the last one.', 'You have measured a driver. These are the numbers on its data sheet: 4.3, 0.42, 0.38.'] },
      { say: `<p>One number is missing: Vas. Stick a known weight on the cone, for example a ring of putty of 10 grams near the dust cap. The resonance falls, and from how far it falls you know the moving mass.</p>
          <p><code>Mms = added / ((fs / fm)² − 1)</code></p>
          <p>And with the mass and <code>fs</code> comes the springiness, <code>Cms = 1 / ((2π × fs)² × Mms)</code>, and then <code>Vas = RHO × C² × Sd² × Cms</code>.</p>`,
        task: 'Write <code>mass(added, fs, fm)</code> in the unit of <code>added</code>, and <code>vas(fs, grams, cm2)</code> in litres.',
        code: js`
function mass(added, fs, fm) {
  return added
}
function vas(fs, grams, cm2) {
  return 0
}

const g = mass(10, 38, 29.94)
print('moving mass:', g, 'gram')
print('Vas:', vas(38, g, 136), 'litres')
`,
        solution: js`
function mass(added, fs, fm) {
  return added / ((fs / fm) ** 2 - 1)
}
function vas(fs, grams, cm2) {
  const cms = 1 / ((2 * Math.PI * fs) ** 2 * grams / 1000)
  const sd = cm2 / 10000
  return 1000 * RHO * C * C * sd * sd * cms
}

const g = mass(10, 38, 29.94)
print('moving mass:', g, 'gram')
print('Vas:', vas(38, g, 136), 'litres')
`,
        ...tries(['mass(10, 40, 20)', 3.333, 'An octave lower: the mass has become four times as large.'], ['mass(10, 38, 29.94)', 16.37], ['vas(38, 16.36, 136)', 28, 'Grams to kilograms, cm² to m², m³ to litres.']),
        hints: ['<code>added / ((fs / fm) ** 2 - 1)</code>', 'Work in kg, m² and m³, and multiply by 1000 at the end.', 'Choose a weight that pulls the resonance down by a fifth to a third. Less, and small errors grow.'] },
      { ...quiz('You measure twice. At a tenth of a volt fs is 44 Hz, at two volts it is 39 Hz. Which one is right?',
          ['Both: the suspension is softer when it moves further. Note the voltage with the result', 'Yes. The model of springs and weights is for small movements, and real rubber and cloth bend their own way. Vas moves along with fs, so the box you calculate hardly changes.'],
          ['The first: less voltage is always more accurate', 'It is closer to the model, but also closer to the noise, and further from how you will use it.'],
          ['The second: that is closer to the data sheet', 'Agreeing with the brochure proves little.'],
          ['Neither, the jig is broken', 'Test it with a resistor. If that comes out right, the jig is fine.']),
        say: '<p>The same driver, on the same table.</p>', check: null },
    ],
    outro: '<p>A resistor, two wires and a clear head. Measure every driver you buy, both of a pair, and write the numbers on the magnet with a marker.</p>' },

  { id: 'gate', title: 'measuring the whole speaker', minutes: 28, bench: 'calc', blurb: 'a microphone in a living room that pretends there are no walls',
    steps: [
      { fig: gate, say: `<p>You want the sound of the speaker, and your room gives its opinion too. But the walls answer <b>late</b>. If you measure the response to a short click (or a sweep that a program turns into one), you may simply cut it off before the first echo arrives. That's called <b>gating</b>.</p>
          <p>The first echo is usually the floor, or the ceiling. With speaker and microphone both at height <code>h</code>, a distance <code>d</code> apart, its path is <code>2 × √(h² + (d / 2)²)</code>.</p>`,
        task: 'Write <code>gap(h, d)</code>: the milliseconds between the direct sound and the floor.',
        code: js`
function gap(h, d) {
  return 0
}

print('1.2 m high, 1 m apart:', gap(1.2, 1), 'ms')
print('0.8 m high, 2 m apart:', gap(0.8, 2), 'ms')
`,
        solution: js`
function gap(h, d) {
  const echo = 2 * Math.sqrt(h * h + (d / 2) ** 2)
  return 1000 * (echo - d) / C
}

print('1.2 m high, 1 m apart:', gap(1.2, 1), 'ms')
print('0.8 m high, 2 m apart:', gap(0.8, 2), 'ms')
`,
        ...tries(['gap(1.2, 1)', 4.665, 'The echo\'s path less the direct path, divided by the speed.'], ['gap(1.5, 4)', 2.915]),
        hints: ['<code>Math.sqrt(h * h + (d / 2) ** 2)</code> is half of the echo\'s path.', 'Seconds times 1000.'] },
      { say: `<p>A cut has a price. In 4.7 milliseconds only one wave of 214 Hz fits. Below that you know nothing, and just above it you see a coarse picture: one point every 214 Hz.</p>`,
        task: 'Write <code>lowest(ms)</code>, in Hz. How high must speaker and microphone be, 1 m apart, for 150 Hz?',
        code: js`
function lowest(ms) {
  return 0
}

for (const h of [0.8, 1.2, 1.6, 2]) {
  const ms = 1000 * (2 * Math.hypot(h, 0.5) - 1) / C
  print(h, 'm high:', lowest(ms), 'Hz')
}
`,
        solution: js`
function lowest(ms) {
  return 1000 / ms
}

for (const h of [0.8, 1.2, 1.6, 2]) {
  const ms = 1000 * (2 * Math.hypot(h, 0.5) - 1) / C
  print(h, 'm high:', lowest(ms), 'Hz')
}
`,
        ...tries(['lowest(5)', 200, 'One wave has to fit in the time you have.'], ['lowest(4)', 250]),
        hints: ['One divided by the time in seconds.', 'About 1.6 m high. Outdoors on a ladder it gets better still, on a quiet day, with somebody holding the ladder.'] },
      { say: `<p>For the bass there's a trick in the other direction: put the microphone almost <b>against</b> the cone, half a centimetre away. The cone is then so much louder than the room that the room doesn't matter. This <b>near-field</b> method was published by D. B. Keele in 1974.</p>
          <p>It's right only while the cone is small compared with the wave: up to about <code>C / (2π × a)</code>, with <code>a</code> the radius of the cone.</p>
          <p>And it's far too loud. At <code>r</code> metres, for a speaker near a floor or in a wall, the level is lower by the factor <code>a / (2 × r)</code>.</p>`,
        task: 'Write <code>upTo(cm)</code> in Hz and <code>farther(dB, cm, r)</code>, the level at r metres. <code>cm</code> is the radius.',
        code: js`
const upTo = cm => 0
const farther = (dB, cm, r) => dB

// a wren: radius 6.6 cm
print('valid up to', upTo(6.6), 'Hz')
print('115 dB close by is', farther(115, 6.6, 1), 'dB at 1 m')
`,
        solution: js`
const upTo = cm => C / (2 * Math.PI * cm / 100)
const farther = (dB, cm, r) => dB + db(cm / 100 / (2 * r))

// a wren: radius 6.6 cm
print('valid up to', upTo(6.6), 'Hz')
print('115 dB close by is', farther(115, 6.6, 1), 'dB at 1 m')
`,
        ...tries(['upTo(6.6)', 827.1, 'The radius in metres.'], ['farther(115, 6.6, 1)', 85.4, 'A factor becomes decibels with db( ).', 0.2], ['farther(100, 10, 0.5)', 80, '', 0.2]),
        hints: ['<code>C / (2 * Math.PI * a)</code> with a in metres.', 'The factor is below 1, so <code>db( )</code> of it is negative. Add it.'] },
      { say: `<p>A vented box makes its bass in two places. Measure close to the cone, then close to the mouth of the port, and add the two, as pairs. But not just like that: a small hole measured close by looks louder than it is far away.</p>
          <p>Far away, what counts is near-field pressure times <b>radius</b>. So multiply the port's pair by <code>radius of port / radius of cone</code> first. This program used the areas.</p>`,
        task: 'Repair <code>bass(cone, port, coneMm, portMm)</code>. The last two are diameters.',
        code: js`
function bass(cone, port, coneMm, portMm) {
  const scale = (portMm / coneMm) ** 2
  return add(cone, mul(port, [scale, 0]))
}

// at the tuning: the cone nearly rests, the port works
print(mag(bass([0.1, 0], [0, 3], 132, 66)))
`,
        solution: js`
function bass(cone, port, coneMm, portMm) {
  const scale = portMm / coneMm
  return add(cone, mul(port, [scale, 0]))
}

// at the tuning: the cone nearly rests, the port works
print(mag(bass([0.1, 0], [0, 3], 132, 66)))
`,
        ...tries(['bass([0.1, 0], [0, 3], 132, 66)', [0.1, 1.5], 'Half the diameter should count half.'], ['bass([1, 0], [1, 0], 100, 100)[0]', 2]),
        hints: ['Radius, not area: no square.', 'If you have only the level of each and not the phase, you cannot add them near the tuning.'] },
      { say: `<p>You now have two curves: the near field, good up to 800 Hz, and the gated one, good from 214 Hz. Where both are good, they should run in parallel. Slide the near-field one until they lie on top of each other, and join them there. That is <b>merging</b>.</p>`,
        task: 'Write <code>shift(near, far)</code>: how many dB to add to <code>near</code>, on average over the points. Both are lists of dB at the same pitches.',
        code: js`
const near = [112.0, 112.4, 111.8, 112.2]   // 300 to 600 Hz
const far = [84.1, 84.3, 84.2, 84.2]

function shift(near, far) {
  return 0
}

print('add', shift(near, far), 'dB')
`,
        solution: js`
const near = [112.0, 112.4, 111.8, 112.2]   // 300 to 600 Hz
const far = [84.1, 84.3, 84.2, 84.2]

function shift(near, far) {
  let sum = 0
  for (let i = 0; i < near.length; i++) sum += far[i] - near[i]
  return sum / near.length
}

print('add', shift(near, far), 'dB')
`,
        ...tries(['shift(near, far)', -27.9, 'Far less near, averaged.'], ['shift([10, 12], [5, 5])', -6]),
        hints: ['Loop, add up <code>far[i] - near[i]</code>, divide by how many.', 'Do not forget the baffle step: near the cone you don\'t see it, so the merged bass needs it taken off by hand (or by your program).'] },
      { ...quiz('A maker shows a wonderfully smooth curve. Below it, in small print: "1/1 octave smoothing, gate 2 ms". What do you believe about the region around 300 Hz?',
          ['Nothing: with 2 ms there is no knowledge below 500 Hz, and a whole octave of smoothing hides the rest', 'Yes. Look for 1/12 octave or finer, and for the gate, or for a real anechoic room. Your own smooth curves deserve the same suspicion.'],
          ['It is smooth there, you can see it', 'You see the drawing program.'],
          ['It must be better than unsmoothed curves', 'Smoothing makes curves easier to read, never truer.'],
          ['The 2 ms means a fast speaker', 'It is the length of the scissors, nothing else.']),
        say: '<p>One curve, two lines of small print.</p>', check: null },
    ],
    outro: '<p>Late echoes cut off above, microphone at the cone below, joined in the middle. And always measure to the side as well, at 15 and 30 degrees: the room hears those too.</p>' },

  { id: 'rig', title: 'a sound system for a room', minutes: 28, bench: 'calc', blurb: 'how many boxes, which amplifiers, a limiter that knows them, and nothing that falls down',
    steps: [
      { say: `<p>A party in a hall: 100 dB of bass wanted at 8 metres. One sub gives 95 dB for a watt at a metre and takes 400 watts. You know both sums already: watts add, distance takes away.</p>
          <p>Subs placed close together help one another. Twice as many, each with its own amplifier channel, give 6 dB more, as long as they stand within a fraction of a wavelength.</p>`,
        task: 'Write <code>subs(want, sens, watts, metres)</code>, whole boxes, at least one.',
        code: js`
function subs(want, sens, watts, metres) {
  return 1
}

print('100 dB at 8 m: ', subs(100, 95, 400, 8))
print('112 dB at 12 m:', subs(112, 95, 400, 12))
`,
        solution: js`
function subs(want, sens, watts, metres) {
  const near = sens + 10 * Math.log10(watts)
  const one = near - 20 * Math.log10(metres)
  return Math.max(1, Math.ceil(10 ** ((want - one) / 20)))
}

print('100 dB at 8 m: ', subs(100, 95, 400, 8))
print('112 dB at 12 m:', subs(112, 95, 400, 12))
`,
        ...tries(['subs(100, 95, 400, 8)', 1, '', 0], ['subs(112, 95, 400, 12)', 5, 'First what one box gives over there. Then 6 dB for each doubling of the number.', 0], ['subs(103.1, 95, 400, 8)', 2, 'Round up.', 0]),
        hints: ['One box: <code>sens + 10 log watts − 20 log metres</code>.', 'Number: <code>10 ** ((want - one) / 20)</code>, rounded up.', 'A coil hot from hours of work gives 2 or 3 dB less. Leave some room for that.'] },
      { fig: wiring, say: `<p>One amplifier channel can drive several boxes, if the load doesn't get too low. Boxes in a row add their ohms. Equal rows side by side divide them.</p>
          <p>With the load comes the cable. Copper has 0.0175 ohm for a metre of 1 mm², and the current has to go there <b>and back</b>.</p>`,
        task: 'Write <code>load(row, rows, ohm)</code>, and <code>lost(metres, mm2, ohm)</code>: the per cent of the amplifier\'s power that warms the cable.',
        code: js`
const load = (row, rows, ohm) => ohm
const lost = (metres, mm2, ohm) => 0

print('2 rows of 2, 8 ohm each:', load(2, 2, 8), 'ohm')
print('4 side by side:', load(1, 4, 8), 'ohm')
print('25 m of 1.5 mm2 to 4 ohm:', lost(25, 1.5, 4), '%')
print('25 m of 4 mm2 to 4 ohm: ', lost(25, 4, 4), '%')
`,
        solution: js`
const load = (row, rows, ohm) => row * ohm / rows
const lost = (metres, mm2, ohm) => {
  const cable = 0.0175 * 2 * metres / mm2
  return 100 * cable / (cable + ohm)
}

print('2 rows of 2, 8 ohm each:', load(2, 2, 8), 'ohm')
print('4 side by side:', load(1, 4, 8), 'ohm')
print('25 m of 1.5 mm2 to 4 ohm:', lost(25, 1.5, 4), '%')
print('25 m of 4 mm2 to 4 ohm: ', lost(25, 4, 4), '%')
`,
        ...tries(['load(2, 2, 8)', 8], ['load(1, 4, 8)', 2, 'Side by side divides.'], ['lost(25, 1.5, 4)', 12.73, 'There and back is twice the length. The same current runs through cable and speaker, so watts share like ohms.'], ['lost(10, 2.5, 8)', 1.72]),
        hints: ['<code>row * ohm / rows</code>', 'Cable ohms: <code>0.0175 * 2 * metres / mm2</code>. Its share: cable / (cable + ohm).', 'Two ohms is too low for many amplifiers. Read theirs before you plug in the fourth box.'] },
      { say: `<p>A <b>limiter</b> sits before the amplifier and holds the level down before the driver suffers. It works in volts, so you tell it volts.</p>
          <p>For a driver of <code>W</code> watts on <code>ohm</code> ohms the most is <code>√(W × ohm)</code> volts at the speaker. The amplifier multiplies, say by 32 dB, so at its input that is much less. Processors count in <b>dBu</b>: 0 dBu is 0.775 volts.</p>`,
        task: 'Write <code>limit(watts, ohm, gain)</code> in dBu at the amplifier\'s input. <code>gain</code> is in dB.',
        code: js`
function limit(watts, ohm, gain) {
  const volts = 0
  return db(volts / 0.775)
}

print('400 W, 8 ohm, 32 dB:', limit(400, 8, 32), 'dBu')
print('60 W, 8 ohm, 26 dB: ', limit(60, 8, 26), 'dBu')
`,
        solution: js`
function limit(watts, ohm, gain) {
  const volts = Math.sqrt(watts * ohm)
  return db(volts / 0.775) - gain
}

print('400 W, 8 ohm, 32 dB:', limit(400, 8, 32), 'dBu')
print('60 W, 8 ohm, 26 dB: ', limit(60, 8, 26), 'dBu')
`,
        ...tries(['limit(400, 8, 32)', 5.27, 'Volts from watts first, then dB, then take off the gain.', 1], ['limit(60, 8, 26)', 3.026, '', 1]),
        hints: ['<code>Math.sqrt(watts * ohm)</code>', 'What the amplifier adds, you take off beforehand.', 'This is the slow limiter, against heat, and most people set it 3 dB lower still. A second, fast one catches peaks that would throw the cone too far.'] },
      { ...quiz('An amplifier of 200 watts runs flat out all night and burns a tweeter rated 20 watts, behind a crossover, in a "300 W" speaker. How?',
          ['It was driven far into clipping: the squared-off waves hold much more average power, and more of it in the treble', 'Yes. Clipped music is squeezed music: the average goes up and the tweeter gets a share meant for nobody. Clean power with a limiter is safer than a small amplifier at its end.'],
          ['Small amplifiers always kill speakers', 'A small amplifier at a sensible level harms nothing. It is the clipping, and nobody turning it down.'],
          ['The speaker was rated too high for the amplifier', 'A high rating is no danger. The 300 W describe the whole box with ordinary music, mostly the woofer.'],
          ['The tweeter got DC', 'The crossover capacitor stops that.']),
        say: '<p>A small amplifier, a big box, a dead tweeter.</p>', check: null },
      { say: `<p>Now the people. A common limit for work is 85 dBA for eight hours, and every 3 dB more halves the time. (That is the rule in the EU and of NIOSH in the United States; others exist.)</p>
          <p>This function is too generous with your ears.</p>`,
        task: 'Repair <code>minutes(dBA)</code>.',
        code: js`
function minutes(dBA) {
  return 480 / 2 ** ((dBA - 85) / 10)
}

for (const l of [85, 94, 100, 106])
  print(l, 'dBA:', minutes(l), 'minutes')
`,
        solution: js`
function minutes(dBA) {
  return 480 / 2 ** ((dBA - 85) / 3)
}

for (const l of [85, 94, 100, 106])
  print(l, 'dBA:', minutes(l), 'minutes')
`,
        ...tries(['minutes(85)', 480], ['minutes(88)', 240, 'Three decibels more: half the time.'], ['minutes(100)', 15]),
        hints: ['How many times does 3 fit in the difference?', 'A quarter of an hour at 100 dBA. Put out earplugs for the guests, wear them while testing, and give people a quiet corner.'] },
      { ...quiz('The tops, 28 kg each, should hang above the dance floor. A friend has strong rope and good knots. What do you say?',
          ['They stay on stands or stacks until somebody qualified hangs them with rated steel, tested points and a second, independent safety', 'Yes. Things over heads need parts with a stated working load, several times the weight in reserve, a point in the building that somebody has calculated, and usually a permit. Bolts in home-made wood pull out.'],
          ['Fine, if the rope carries 100 kg', 'Rope stretches, creeps, burns and hates sharp corners. And what does the hook in the ceiling carry?'],
          ['Fine, if nobody stands right under them', 'Nobody can promise that at a party.'],
          ['Hang them, but only a little higher than head height', 'Then they swing at head height.']),
        say: '<p>Height helps the sound: it reaches the back without deafening the front.</p>', check: null },
      { ...quiz('The system hums. Someone suggests cutting the earth pin off the amplifier\'s plug, "that always helps". And now?',
          ['Never. Fix the hum in the signal line, with a balanced cable or an isolating transformer', 'Yes. The earth is what trips the breaker when a wire comes loose inside. Without it the metal case may be live, and so are the microphones. Use residual-current protection, one supply for the whole stage, and locking speaker connectors (nobody can touch the tens of volts in there).'],
          ['Do it, but only on the amplifier', 'That is precisely the box with the most dangerous case.'],
          ['Do it for one evening', 'One evening is enough.'],
          ['Turn the volume up until you cannot hear the hum', 'And then the music stops, and everybody hears it.']),
        say: '<p>One more thing about the mains.</p>', check: null },
    ],
    outro: '<p>Big boxes are heavy and tall stacks fall: strap them, lift with two, tape the cables, keep the exits free. A good night is one where the only thing people remember is the music.</p>' },

  { id: 'garage', title: 'a room people still talk about', minutes: 22, bench: 'calc', blurb: 'the Paradise Garage in New York: a dance floor worked out with sums you know, and a wire that was the wrong way round',
    steps: [
      { say: `<p>The Paradise Garage was a club in a former parking garage in New York, open from 1977 to 1987. Richard Long built the sound system and Alan Fierstein worked on the acoustics. They described it together in an article, "State-of-the-art discotheque sound systems". The numbers in this lesson come from there, unless I say otherwise.</p>
          <p>An earlier club of theirs had failed because the room was left bare, so here the room came first. The dance floor was about 465 m². They computed almost 3000 sabins of absorption. A <b>sabin</b> is one square foot of perfect absorption, 0.0929 m².</p>
          <p>Sabine's rule gives the seconds a sound needs to fade by 60 dB: <code>0.161 × volume / absorption</code>, in metres.</p>`,
        task: 'Write <code>fade(floor, height, sabins)</code> in seconds. I don\'t know the height of the ceiling; the 4 metres are my guess.',
        code: js`
function fade(floor, height, sabins) {
  const volume = floor * height
  return 0
}

print('treated:', fade(465, 4, 3000), 's')
print('a fifth of it:', fade(465, 4, 600), 's')
`,
        solution: js`
function fade(floor, height, sabins) {
  const volume = floor * height
  return 0.161 * volume / (sabins * 0.0929)
}

print('treated:', fade(465, 4, 3000), 's')
print('a fifth of it:', fade(465, 4, 600), 's')
`,
        ...tries(['fade(465, 4, 3000)', 1.0745, 'Sabins to square metres first: times 0.0929.'], ['fade(465, 4, 600)', 5.372]),
        hints: ['<code>sabins * 0.0929</code> is the absorption in m².', 'They measured 1 second, within 5 percent from 250 Hz to 2 kHz, after three rounds of measuring and moving things. Panels hung in V shapes from more than a thousand hooks, and the skylights were stuffed to catch bass.'] },
      { say: `<p>For the lowest notes there were horns with two 18-inch drivers each. The path was folded in a W and ended in a mouth of 8 by 3.5 feet: 2.6 m².</p>
          <p>A rule of thumb for a full-size mouth: its rim is one wavelength long. For a round mouth that is an area of <code>wavelength² / (4π)</code>. A floor acts as a mirror, so next to it half is enough. Every further wall halves it again. (The chapter on horns explains why.)</p>`,
        task: 'Write <code>mouth(f, sides)</code> in m²: <code>sides</code> counts the floor and the walls that the mouth touches.',
        code: js`
function mouth(f, sides) {
  const wave = 343 / f
  return wave ** 2 / (4 * Math.PI)
}

for (const sides of [0, 1, 2, 3])
  print('30 Hz,', sides, 'sides:', mouth(30, sides), 'm2')
`,
        solution: js`
function mouth(f, sides) {
  const wave = 343 / f
  return wave ** 2 / (4 * Math.PI) / 2 ** sides
}

for (const sides of [0, 1, 2, 3])
  print('30 Hz,', sides, 'sides:', mouth(30, sides), 'm2')
`,
        ...tries(['mouth(30, 2)', 2.6005, 'Halve it once for each side.'], ['mouth(60, 0)', 2.6005]),
        hints: ['Divide by <code>2 ** sides</code>.', 'With a floor and a wall you land on 2.6 m², the size they built, and the article gives 30 Hz as the lowest note.'] },
      { say: `<p>The music was split four ways with slopes of 18 dB per octave. The subs played from 20 to 100 Hz, and the DJ could turn them up by as much as 16 dB. That is 40 times the watts.</p>
          <p>It also moves the crossover. A filter like this takes away <code>10 × log10(1 + (f / 100)⁶)</code> dB, but a boost lifts the whole slope.</p>`,
        task: 'Write <code>sub(f, boost)</code>: the level of the subs in dB. Look at where the lifted one crosses 0 dB.',
        code: js`
function sub(f, boost) {
  return boost
}

print('at 200 Hz, flat:', sub(200, 0), 'dB')
print('at 200 Hz, lifted:', sub(200, 16), 'dB')
plot('level of the subs, dB', {
  'flat': f => sub(f, 0),
  '16 dB up': f => sub(f, 16),
}, 20, 400)
`,
        solution: js`
function sub(f, boost) {
  return boost - 10 * Math.log10(1 + (f / 100) ** 6)
}

print('at 200 Hz, flat:', sub(200, 0), 'dB')
print('at 200 Hz, lifted:', sub(200, 16), 'dB')
plot('level of the subs, dB', {
  'flat': f => sub(f, 0),
  '16 dB up': f => sub(f, 16),
}, 20, 400)
`,
        ...tries(['sub(200, 0)', -18.13, 'An octave above the corner: about 18 dB less.'], ['sub(100, 16)', 12.99, 'At the corner itself a filter like this takes 3 dB.']),
        hints: ['The boost minus what the filter takes.', 'Lifted, the subs reach up to about 180 Hz. The DJ\'s controls covered only the two ends of the range, and the middle was left alone.'] },
      { say: `<p>Two years after the opening they tested the system with short pulses. One of the four sub horns turned out to be wired the wrong way round: it pulled while the other three pushed. It had slipped through until then.</p>
          <p>Subs close together add as pressures. A reversed one counts as minus one.</p>`,
        task: 'Write <code>level(right, wrong)</code>: dB against a single sub.',
        code: js`
function level(right, wrong) {
  return 20 * Math.log10(right + wrong)
}

print('four, all right:', level(4, 0), 'dB')
print('three and a reversed one:', level(3, 1), 'dB')
print('two:', level(2, 0), 'dB')
`,
        solution: js`
function level(right, wrong) {
  return 20 * Math.log10(right - wrong)
}

print('four, all right:', level(4, 0), 'dB')
print('three and a reversed one:', level(3, 1), 'dB')
print('two:', level(2, 0), 'dB')
`,
        ...tries(['level(3, 1)', 6.021, 'The reversed one takes one away.'], ['level(4, 0)', 12.04]),
        hints: ['<code>right - wrong</code>', 'Four horns did the work of two, for the price and the power of four.'] },
      { ...quiz('You set up four subs for a party. How do you make sure none of them is reversed?',
          ['Send each one the same pulse and see that every cone first moves the same way, then add them one by one and check that the bass gets louder each time', 'Yes. Two checks of a few minutes. If a sub makes the bass weaker when it joins, swap its two wires. On a direct cone a 1.5 volt battery does it too: plus on plus, and the cone should jump outwards. Keep batteries off compression drivers.'],
          ['Look at the colours of the wires', 'That shows what somebody meant to do. The mistake can sit inside the box or inside the plug.'],
          ['Listen for distortion', 'A reversed sub sounds perfectly clean. There is just less bass.'],
          ['Turn up the bass until it is enough', 'That is how it went unnoticed for two years. The amplifiers pay for it.']),
        say: '<p>The turntables hung on rubber bands, so that the floor and the bass couldn\'t shake them. The hi-fi module does that sum in its lesson on setting up a turntable.</p>', check: null },
    ],
    outro: '<p>First the room, then the horns, then measuring until it was right. And a pulse on every box, because a good system can hide a wrong wire for years.</p>' },

  { id: 'voice', title: 'voicing a crossover', minutes: 14, bench: 'lab', blurb: 'the last decibel, by ear and with a pencil',
    steps: [
      { lab: { model: 'twoWay', at: { l1: 1, c1: 21, c2: 6.4, l2: 0.32, pad: 2.6, late: 20, flip: 0 }, knobs: ['pad'] },
        say: `<p>The curve is even, and the speaker still sounds a touch sharp in your room. That's normal. Even on the axis isn't the same as balanced in a room, where the bass stays longer than the treble.</p>
          <p><b>Voicing</b> is the last small correction. Small means it: one decibel over the whole range of a tweeter is easy to hear.</p>
          <p>You need no new crossover. One resistor does it.</p>`,
        task: 'The tweeter should be about 1 dB quieter than now, without moving the crossover below 1700 or above 2400 Hz. Its line may show at most ± 1.5 dB.',
        solution: { pad: 3.7 },
        check: s => { const now = 5.6 + s.pad, was = 5.6 + 2.6, d = 20 * Math.log10(now / was); return d < 0.7 ? `That is ${Math.abs(d).toFixed(1)} dB ${d < 0 ? 'louder' : 'quieter'}. A little more resistance.` : d > 1.6 ? `That is already ${d.toFixed(1)} dB quieter. Too much of a good thing.` : s.ripple > 1.5 ? `The sum now wanders ± ${s.ripple.toFixed(1)} dB.` : !(s.cross > 1700 && s.cross < 2400) ? `The crossover moved to ${s.cross.toFixed(0)} Hz.` : true; },
        hints: ['The tweeter is 5.6 ohm, plus the resistor. One dB less means about 12 % more in total.', '3.5 to 4 ohm.'] },
      { bench: 'calc', say: `<p>Resistors come in fixed values. In your drawer lie 1, 2.2, 3.3, 4.7, 6.8 and 10 ohm. Two side by side make many more, and share the heat as well.</p>`,
        task: 'Write <code>best(want)</code>: the pair from the drawer that, side by side, comes closest. Give back <code>[a, b]</code>.',
        code: js`
const drawer = [1, 2.2, 3.3, 4.7, 6.8, 10]
const beside = (a, b) => a * b / (a + b)

function best(want) {
  let pair = [1, 1]
  return pair
}

const p = best(3.7)
print(p, 'gives', beside(...p), 'ohm')
`,
        solution: js`
const drawer = [1, 2.2, 3.3, 4.7, 6.8, 10]
const beside = (a, b) => a * b / (a + b)

function best(want) {
  let pair = [1, 1]
  const off = p => Math.abs(beside(...p) - want)
  for (const a of drawer)
    for (const b of drawer)
      if (off([a, b]) < off(pair)) pair = [a, b]
  return pair
}

const p = best(3.7)
print(p, 'gives', beside(...p), 'ohm')
`,
        ...tries(['beside(...best(3.7))', 3.4, 'Try every a with every b, and keep the pair that is least far off.', 0.1], ['beside(...best(2))', 1.93875, '', 0.1], ['beside(...best(5))', 5, '', 0.1]),
        hints: ['Two loops, one inside the other.', '<code>Math.abs(beside(a, b) - want)</code> says how far off a pair is.', 'Or one 3.3 in a row with a small one. Both are fine on the bench.'] },
      { bench: 'calc', ...quiz('You have three versions of a crossover and one evening. How do you compare them so that you still trust yourself tomorrow?',
          ['Change one thing at a time, match the levels, use the same few songs, and write down what you heard before looking at the curve', 'Yes. The louder one nearly always wins, even by half a decibel. How to test without knowing which is which comes in the hifi module.'],
          ['Play each one for a week and remember', 'Memory for sound fades within seconds. What stays is your opinion.'],
          ['Take the one that measures flattest', 'A fine starting point. But the axis is one line, and the room hears all directions.'],
          ['Ask which one a friend finds most exciting', 'Exciting in ten minutes is often tiring after an hour.']),
        say: '<p>Ears are quick learners and poor witnesses.</p>', check: null },
      { bench: 'calc', ...quiz('A singer sounds as if the voice comes from a hole in the wall when you stand up, and fine when you sit. Where do you look?',
          ['At the crossover, up and down: standing, your ear is at another distance from each driver, so the two are out of step', 'Yes. Two drivers above one another have a region where they add up, and it is narrower when the crossover is high or the drivers are far apart. Aim it at the ears of someone who sits.'],
          ['At the port', 'A voice hardly has anything at 38 Hz.'],
          ['At the amplifier', 'It does not know whether you sit.'],
          ['At the bass of the room', 'That changes too, but it makes no hole in a voice.']),
        say: '<p>A last one, to be done standing up.</p>', check: null },
    ],
    outro: '<p>Stop when you catch yourself undoing yesterday\'s change. Then it is done, and it is time to play records.</p>' },

  { id: 'whole', title: 'a pair of speakers, from the first line to the last screw', minutes: 45, bench: 'lab', blurb: 'the final piece: one brief, every number inside its limits',
    steps: [
      { bench: 'calc', fig: sheet('the brief', [['for', 'a living room of 4 by 5 metres'], ['place', 'on stands, 40 cm from the wall'], ['bass', '3 dB down at 40 Hz or lower'], ['loud', '90 dB at 2.5 m from one speaker'], ['box', 'at most 40 litres outside, no wider than 20 cm'], ['drivers', 'wren and finch (invented for this course)'], ['crossover', 'passive, never below 4 ohm']]),
        say: `<p>Somebody asks you for a pair of speakers. This is what they wrote down. Every line is a number you can check, and that's what makes it a good brief.</p>
          <p>First: is it possible at all? The wren gives 87.7 dB for a watt at a metre.</p>`,
        task: 'Write <code>need(dB, sens, metres)</code>: the watts one speaker needs, leaving the help of the room aside.',
        code: js`
function need(dB, sens, metres) {
  return 1
}

print('watts for 90 dB at 2.5 m:', need(90, 87.7, 2.5))
`,
        solution: js`
function need(dB, sens, metres) {
  const more = dB + 20 * Math.log10(metres) - sens
  return 10 ** (more / 10)
}

print('watts for 90 dB at 2.5 m:', need(90, 87.7, 2.5))
`,
        ...tries(['need(90, 87.7, 2.5)', 10.61, 'What the distance takes, the watts must give.'], ['need(97.7, 87.7, 1)', 10]),
        hints: ['At 2.5 m you lose <code>20 * Math.log10(2.5)</code> dB.', 'Decibels to watts: <code>10 ** (dB / 10)</code>.', 'Eleven watts. We will design for 15 and have a little left.'] },
      { lab: { model: 'vented', at: { vb: 30, fb: 50, port: 45, watts: 15, from: 34, ql: 10 }, knobs: ['vb', 'fb', 'port'] },
        say: `<p>Now the box, at 15 watts. An electric filter in front of the amplifier will keep out everything below 34 Hz, so the cone travel is counted from there up.</p>
          <p>Nobody gives you the right answer now. There are many, and each pays somewhere. (This time the lab also counts the small losses every real box has, so the bass ends a little higher than before.)</p>`,
        task: 'Find a box of at most 24 litres: −3 dB at 40 Hz or lower, no peak above 1 dB, port shorter than 32 cm, air slower than 17 m/s, and the cone within its 5 mm.',
        solution: { vb: 22, fb: 38, port: 64 },
        check: s => s.vb > 24 ? `${s.vb} litres is too big for the brief.` : s.f3 > 40.5 ? `The bass ends at ${s.f3.toFixed(0)} Hz.` : s.peak > 1 ? `A peak of ${s.peak.toFixed(1)} dB: it will boom.` : s.speed > 17 ? `The port blows at ${s.speed.toFixed(0)} m/s. Make it wider.` : s.len > 32 ? `The port is ${s.len.toFixed(0)} cm long. Narrower, or tuned a little higher.` : s.x > 5 ? `The cone travels ${s.x.toFixed(1)} mm.` : true,
        hints: ['Start at 22 litres and tune near the driver\'s own fs, 38 Hz.', 'Then only the port is left. Between 60 and 68 mm it is wide enough and still short enough.'] },
      { bench: 'calc', fig: cabinet, say: `<p>Take 22 litres, 38 Hz, and a port of 64 mm across and 26 cm long. Now wood. The driver takes 1.1 litres inside, the port 1.0, the brace 0.6. The panels are 18 mm thick, the front is 200 mm wide and 380 mm high.</p>
          <p>And the port must fit: behind its end it needs free air, at least as much as it is wide.</p>`,
        task: 'Write <code>depth(net, things, w, h, t)</code>, the <b>inner</b> depth in mm. Then <code>outside(d, w, h, t)</code>, the outer volume in litres.',
        code: js`
function depth(net, things, w, h, t) {
  return 0
}
function outside(d, w, h, t) {
  return 0
}

const d = depth(22, [1.1, 1.0, 0.6], 200, 380, 18)
print('inside', d, 'mm deep')
print('outside', outside(d, 200, 380, 18), 'litres')
print('port fits:', d >= 260 + 64)
`,
        solution: js`
function depth(net, things, w, h, t) {
  let litres = net
  for (const x of things) litres += x
  return litres * 1e6 / ((w - 2 * t) * (h - 2 * t))
}
function outside(d, w, h, t) {
  return (d + 2 * t) * w * h / 1e6
}

const d = depth(22, [1.1, 1.0, 0.6], 200, 380, 18)
print('inside', d, 'mm deep')
print('outside', outside(d, 200, 380, 18), 'litres')
print('port fits:', d >= 260 + 64)
`,
        ...tries(['depth(22, [1.1, 1.0, 0.6], 200, 380, 18)', 437.8, 'All the litres, divided by the inner width and the inner height.', 0.5], ['outside(400, 200, 380, 18)', 33.14, 'Both the front and the back panel add to the depth.', 0.5], ['depth(8, [], 236, 236, 18)', 200, '', 0.5]),
        hints: ['One litre is a million cubic millimetres.', 'Inside, the width is <code>w - 2 * t</code>.', '36 litres outside. The brief allowed 40.'] },
      { lab: { model: 'twoWay', at: { l1: 0.5, c1: 10, c2: 10, l2: 0.6, pad: 0, late: 30, flip: 0 }, knobs: ['l1', 'c1', 'c2', 'l2', 'pad', 'flip'] },
        say: `<p>The crossover. In this box the voice coil of the woofer sits 30 mm behind that of the tweeter, which is more than in the lesson before.</p>
          <p>(To keep the sliders simple, the lab still counts with a closed box. Above 300 Hz that makes no difference.)</p>`,
        task: 'Within ± 1.5 dB from 300 Hz to 12 kHz, crossing between 1700 and 2700 Hz, never below 4 ohm, and with one driver turned round a hole of at least 10 dB.',
        solution: { l1: 0.83, c1: 18, c2: 6.3, l2: 0.27, pad: 2.2, flip: 0 },
        check: s => !(s.cross >= 1700 && s.cross <= 2700) ? `They cross at ${isFinite(s.cross) ? s.cross.toFixed(0) + ' Hz' : 'no pitch at all'}. The finch wants to stay above 1700, and the wren gets narrow beyond 2700.` : s.zmin < 4 ? `The impedance falls to ${s.zmin.toFixed(1)} ohm.` : s.ripple > 1.5 ? `Still ± ${s.ripple.toFixed(1)} dB.` : s.notch < 10 ? `The hole is only ${s.notch.toFixed(0)} dB deep: they are not in step where they cross.` : true,
        hints: ['Bring the tweeter down first: a resistor of about 2 ohm.', 'Then the woofer: a coil near 0.8 mH and a cap near 18 µF.', 'Last the tweeter: about 6 µF and 0.27 mH. Move one slider at a time and go round again.'] },
      { bench: 'calc', say: `<p>Before you play anything loud: how much power can it take? For the coil that's 60 watts. For the cone it depends on the pitch.</p>
          <p><code>travel(f)</code> gives the millimetres at <b>one watt</b> in our box. Travel goes with the voltage, so four times the watts moves it twice as far. The cone may go 5 mm.</p>`,
        use: { travel },
        task: 'Write <code>safe(from)</code>: the most watts the speaker can take at every pitch from <code>from</code> to 200 Hz, and never more than 60.',
        code: js`
function safe(from) {
  let most = 60
  for (let f = from; f <= 200; f++) {
    // watts that move the cone 5 mm at this pitch
  }
  return most
}

print('no filter, from 20 Hz:', safe(20), 'W')
print('filter at 34 Hz:      ', safe(34), 'W')
plot('travel at one watt, mm', travel, 20, 200)
`,
        solution: js`
function safe(from) {
  let most = 60
  for (let f = from; f <= 200; f++) {
    most = Math.min(most, (5 / travel(f)) ** 2)
  }
  return most
}

print('no filter, from 20 Hz:', safe(20), 'W')
print('filter at 34 Hz:      ', safe(34), 'W')
plot('travel at one watt, mm', travel, 20, 200)
`,
        ...tries(['safe(20)', Math.min(60, (5 / travel(20)) ** 2), 'The worst pitch decides. Watts go with the square of the travel.'], ['safe(34)', Math.min(...Array.from({ length: 167 }, (_, i) => (5 / travel(34 + i)) ** 2))], ['safe(150)', 60, 'The coil still burns at 60 watts.']),
        hints: ['At one pitch: <code>(5 / travel(f)) ** 2</code>.', 'Keep the smallest: <code>Math.min(most, ...)</code>.', 'Under two watts without the filter, sixteen with it. One small filter, and the box is almost ten times as strong. Real filters let a little through, so set yours slightly higher.'] },
      { bench: 'calc', say: `<p>The limiter. The amplifier makes 26 dB. It should never put more than 15 watts, counted on 8 ohms, into the speaker.</p>
          <p>With the limit this program gives, you would hear almost nothing. Two things are wrong.</p>`,
        task: 'Repair <code>ceiling(watts, ohm, gain)</code>: the volts (rms) at the <b>input</b> of the amplifier.',
        code: js`
function ceiling(watts, ohm, gain) {
  const out = Math.sqrt(watts / ohm)
  return out / 10 ** (gain / 10)
}

print('hold the input below', ceiling(15, 8, 26), 'V')
`,
        solution: js`
function ceiling(watts, ohm, gain) {
  const out = Math.sqrt(watts * ohm)
  return out / 10 ** (gain / 20)
}

print('hold the input below', ceiling(15, 8, 26), 'V')
`,
        ...tries(['ceiling(15, 8, 26)', 0.549, 'Try easy numbers: 8 watts in 8 ohm is 8 volts, and 20 dB is ten times the volts.'], ['ceiling(8, 8, 20)', 0.8]),
        hints: ['Watts = volts² / ohm. Turn that round.', 'Volts count with 20, watts with 10.'] },
      { bench: 'calc', ...quiz('Both boxes are glued and wired. In which order do you test?',
          ['Ohms at the terminals, a quiet sweep, impedance of both, then the curves near and gated, then louder, then music', 'Yes. Each test is safe because the one before it went well. A short circuit shows in the first second, a leak or a wrong tuning in the impedance, and both boxes should give the same curves within a decibel.'],
          ['Music first, loud: then you know at once whether it works', 'You then also know at once whether you had a short circuit, or a tweeter without its capacitor.'],
          ['The frequency response first, for that is the result', 'If the tweeter is wired wrongly, the first loud sweep is its last.'],
          ['Measure one, the other will be the same', 'Drivers differ, and so do your solder joints.']),
        say: '<p>The glue has dried. Your fingers itch.</p>', check: null },
      { bench: 'calc', ...quiz('The first gated curve is fine, except for a hole of 14 dB at 2.2 kHz, right where the drivers cross. Both play. What do you do?',
          ['Swap the two wires of the tweeter', 'Yes. That is the hole you saw in the lab with one driver turned round. A minute with the soldering iron, and next time you mark the plus with red before the box is closed.'],
          ['Raise 2.2 kHz with an equaliser', 'Two drivers that push against each other still cancel when both get more.'],
          ['Buy another tweeter', 'This one plays. It only plays the wrong way round.'],
          ['More damping in the box', 'Wool does nothing about polarity.']),
        say: '<p>And then, of course, something is odd.</p>', check: null },
      { bench: 'calc', fig: sheet('the finished speaker, as calculated', [['box', '22 L net, 36 L outside, 18 mm board'], ['port', '64 mm across, 26 cm long, 38 Hz'], ['bass', '3 dB down at 40 Hz'], ['crossover', '0.83 mH, 18 µF, 6.3 µF, 0.27 mH, 2.2 ohm'], ['they cross at', '2.2 kHz, in step'], ['even', '± 0.8 dB on the axis, 300 Hz to 12 kHz'], ['power', '15 W with a filter at 34 Hz'], ['loud', '99 dB at 1 m, 91 dB at 2.5 m']]),
        say: `<p>This is your data sheet. Every line stands on a sum you've written yourself, and beside every line you can write what you measured.</p>
          <p>The two won't agree entirely. Within 10 % for the tuning and 2 dB for the curve is good work, for these are models and wood is wood. Where they disagree more, there's something to find: a leak, a swapped wire, a driver that isn't like its sheet.</p>
          <p>When you build a real one, begin again at the brief with the numbers of <b>your</b> drivers. The wren and the finch only live in this course.</p>`, check: null },
    ],
    outro: '<p>A brief, a box, a crossover, a limit and a list of tests. That\'s the whole trade, and from here it is practice: build one, measure it, and be honest about the difference.</p>' },
];
