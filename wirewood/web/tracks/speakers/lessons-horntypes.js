// Horns the easy way: names, shapes, compression drivers and rules of thumb. The sums stay on one line; lessons-horns.js has the maths.
import { js, tries, quiz } from './kit.js';
import { parts, bins, compression, mouths } from './multi.js';
const link = (name, url) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`;

export const hornTypes = [
  { id: 'horntypes-boxes', title: 'kinds of horn', minutes: 18, bench: 'calc', chapter: 'horns, the easy way', chapterNote: 'which kinds there are, what sits behind them, and how to design one with sums that fit on one line',
    blurb: 'four ways to fold a bass horn, and why everybody folds them',
    steps: [
      { fig: parts, check: null,
        say: `<p>A cone is stiff and heavy, and air is thin. Most of the cone's effort goes into moving itself. A <b>horn</b> is a tube that starts narrow and gets wider. At the narrow end the air can't slip aside, so the cone gets something to push against.</p>
          <p>Four words are enough to talk about any horn. The narrow end is the <b>throat</b> and the wide end is the <b>mouth</b>. The way it widens is the <b>flare</b>, and the thing that pushes is the <b>driver</b>.</p>
          <p>A cone in a box turns around 1 percent of its power into sound. A good horn reaches 10 to 30 percent over the band it was made for. So a horn is loud with a small amplifier, and the cone barely moves, which keeps it clean.</p>` },
      { say: `<p>The price is size. For low notes the mouth has to be big and the path long. A first idea of the length is a quarter of a wave: sound travels 343 metres in a second, so one wave is <code>343 / f</code> metres.</p>`,
        task: 'Write <code>path(f)</code>: a quarter of a wave, in metres.',
        code: js`
function path(f) {
  return 0
}

print('40 Hz:', path(40), 'm')
print('100 Hz:', path(100), 'm')
print('800 Hz:', path(800), 'm')
`,
        solution: js`
function path(f) {
  return 343 / f / 4
}

print('40 Hz:', path(40), 'm')
print('100 Hz:', path(100), 'm')
print('800 Hz:', path(800), 'm')
`,
        ...tries(['path(40)', 2.144, 'One wave of 40 Hz is 8.6 metres. Take a quarter of that.'], ['path(800)', 0.1072]),
        hints: ['<code>343 / f</code> is a whole wave.', '<code>343 / f / 4</code>'] },
      { fig: bins, check: null,
        say: `<p>More than two metres for 40 Hz, so bass horns are folded. These four are what you meet:</p>
          <p><b>Straight</b>: driver at one end, mouth at the other. Simple and good up to high notes, but long.</p>
          <p><b>Folded</b>, also called a W-bin when the path goes round twice: the same tube, bent inside a box. High notes don't like corners, so it's for bass only.</p>
          <p><b>Scoop</b>, or rear-loaded: you see the cone from the front, and the back of the same cone feeds a horn. The cone plays the middle itself and the horn helps the bass.</p>
          <p><b>Tapped</b>: the driver sits in the wall of the horn with one side near the throat and the other near the mouth. Tom Danley made it known. The two sides help each other over a little more than an octave, so it's a subwoofer and nothing else.</p>` },
      { ...quiz('A box for a reggae night: one 18 inch driver that you can see from the front, and a big opening under it. The bass from the opening arrives a little after the cone. Which kind is it?',
          ['A scoop: the back of the cone feeds the horn', 'The front of the cone plays straight at you. The back wave takes the long way round and comes out late, by the length of the path. Many people like that round, slow bass, and others don’t.'],
          ['A straight horn', 'Then the driver would sit deep inside at the throat, and you couldn’t see it.'],
          ['A closed box with a hole', 'A port tunes a box to one note with a short tube. Here the opening is the mouth of a long, widening path.'],
          ['A tapped horn', 'There both sides of the cone play into the same path and leave through one mouth. Nothing plays straight at you.']),
        say: `<p>You can often tell the kind from the outside.</p>` },
      { say: `<p>One trick saves a lot of wood. A mouth on the floor sees half of the space, so half the size does the same work. In a corner, floor plus two walls, an eighth is enough. That is why Paul Klipsch put his bass horn of the 1940s in the corner of the room and used the walls as its last piece.</p>
          <p>Stacking works too: four boxes together make one mouth four times as large.</p>`,
        task: 'A horn in the open air needs a mouth of 4 m². Write <code>mouth(walls)</code>, where 0 is hanging free, 1 the floor, 2 floor and wall, 3 a corner. Every surface halves it.',
        code: js`
function mouth(walls) {
  return 4
}

print('on the floor:', mouth(1), 'm2')
print('in a corner:', mouth(3), 'm2')
`,
        solution: js`
function mouth(walls) {
  return 4 / 2 ** walls
}

print('on the floor:', mouth(1), 'm2')
print('in a corner:', mouth(3), 'm2')
`,
        ...tries(['mouth(1)', 2, 'One surface: half of 4.'], ['mouth(3)', 0.5]),
        hints: ['Halving three times is dividing by 2 × 2 × 2.', '<code>4 / 2 ** walls</code>'] },
    ],
    outro: '<p>You know the boxes by name now. Next: the shapes of the smaller horns for middle and high notes.</p>' },

  { id: 'horntypes-flares', title: 'shapes and what they are for', minutes: 20, bench: 'lab', blurb: 'exponential, tractrix, cone, bi-radial, waveguide: one trade-off with many names',
    steps: [
      { say: `<p>Two jobs pull at a horn. It should <b>load</b> the driver: give it air to push. And it should <b>aim</b>: send all notes over the same angle. No shape is best at both.</p>
          <p>An <b>exponential</b> horn grows by the same percentage every centimetre. It loads well right down to its lowest note. But it's narrow for a long way, so high notes leave as a thin beam.</p>
          <p>A <b>tractrix</b> opens faster near the end, and with the same mouth it's a little shorter. A <b>straight cone</b> aims very evenly, and it grips the air only higher up.</p>`,
        task: 'All three have a one-inch throat. Find a shape and a mouth that grip from 450 Hz or lower, with a length of at most 38 cm.',
        lab: { model: 'shape', at: { shape: 2, mouth: 30 }, knobs: ['shape', 'mouth'] }, solution: { shape: 1, mouth: 32 }, bench: 'lab',
        check: s => s.from > 450 ? `It grips from ${Math.round(s.from)} Hz. ${s.shape === 2 ? 'A cone can’t do it with any mouth on this slider.' : 'A larger mouth goes lower.'}` : s.len <= 38 || `It's ${Math.round(s.len)} cm long. A smaller mouth makes it shorter.`,
        hints: ['Try shape 0 or 1. The cone needs a far larger mouth than the slider has.', 'Make the mouth larger until it grips from 450 Hz, and stop there: the length grows along.'] },
      { fig: mouths, check: null,
        say: `<p>From the front you see how designers fought the narrow beam:</p>
          <p><b>Round</b>: tractrix and its relatives, like the curve of Jean-Michel Le Cléac’h that rolls back at the rim so the mouth sends less sound back. Loved at home.</p>
          <p><b>Multicell</b>: a bundle of small horns, each aimed at its own part of the cinema. <b>Radial</b>: straight side walls for an even width, curved top and bottom.</p>
          <p><b>Diffraction slot</b>: the sound squeezes through a narrow slit and spreads widely behind it. It holds its angle, and the slit adds some roughness. <b>Bi-radial</b>: curved in both directions, a smoother descendant.</p>
          <p>A <b>waveguide</b> is a shallow horn made for aiming first; loading is a bonus. The last one, <b>multi-entry</b>, gets its own chapter.</p>` },
      { say: `<p>How low does a horn hold its angle? Don Keele measured many and found a rule that needs one line: a wide mouth or a wide angle goes lower. In centimetres:</p>
          <p><code>from = 2 500 000 / (size × angle)</code> Hz.</p>
          <p>The size is the mouth in that direction. A flat wide horn holds its width well and its height badly, so do the sum twice.</p>`,
        task: 'You want 90 degrees held from 1000 Hz or lower. The shelf has room for a mouth of 32 cm at most.',
        lab: { model: 'beam', at: { size: 16, deg: 90 }, knobs: ['size'] }, solution: { size: 29 }, bench: 'lab',
        check: s => s.from > 1000 ? `It holds from ${Math.round(s.from)} Hz. Below that it gets wider and wider.` : s.size <= 32 || 'That doesn’t fit on the shelf.',
        hints: ['2 500 000 / (90 × size) has to become 1000.', 'About 28 cm.'] },
      { ...quiz('You hear cymbals clearly in front of an old exponential horn. Three steps to the side they are gone, while voices are still there. What is going on?',
          ['High notes leave in a narrow beam, middle notes in a wide one', 'The beam gets narrower as the note gets higher. On axis everything is there, beside it only the lower part. A horn that holds its angle spreads the cymbals too, and then needs some treble boost, because the same power is spread over more seats.'],
          ['The driver is broken', 'Then you would miss them in front as well.'],
          ['Cymbals are swallowed by the air', 'Air does take some treble, over tens of metres. Three steps change nothing.'],
          ['The horn is too short', 'A short horn loses the low end of its range. This is about the top.']),
        say: `<p>A last look at aiming.</p>` },
    ],
    outro: `<p>If you like to draw shapes: ${link('Ath', 'https://at-horns.eu/')} by Marcel Batík makes modern waveguides you can print.</p>` },

  { id: 'horntypes-compression', title: 'inside a compression driver', minutes: 18, bench: 'calc', blurb: 'a dome thinner than paper, a plug full of slots, and a hole of one inch',
    steps: [
      { fig: compression, check: null,
        say: `<p>For middle and high notes the pusher is a <b>compression driver</b>: a magnet with a light dome inside and a small exit that you bolt to the horn.</p>
          <p>The dome is much larger than the exit, so the air is squeezed. That gives the dome much more to push against, and it's where the name comes from.</p>
          <p>Between dome and exit sits the <b>phase plug</b>. Without it, sound from the rim would travel farther than sound from the centre, and at high notes they would cancel. The plug is a block with slots of equal length, so all parts of the dome arrive together. It also fills up the air pocket in front of the dome, because a pocket of air swallows treble.</p>` },
      { say: `<p>The <b>compression ratio</b> is the area of the dome divided by the area of the slots. Around 10 to 1 is usual for high notes. More squeeze gives more output, and at high levels more distortion, because strongly squeezed air stops behaving evenly.</p>
          <p>The area of a circle is <code>3.14 × (across / 2)²</code>.</p>`,
        task: 'Write <code>ratio(dome, slots)</code>: the dome’s width in mm and the slot area in mm². This one has a flat-looking dome 75 mm across.',
        code: js`
function ratio(dome, slots) {
  return 1
}

print('75 mm dome, 440 mm2:', ratio(75, 440), 'to 1')
print('44 mm dome, 150 mm2:', ratio(44, 150), 'to 1')
`,
        solution: js`
function ratio(dome, slots) {
  return Math.PI * (dome / 2) ** 2 / slots
}

print('75 mm dome, 440 mm2:', ratio(75, 440), 'to 1')
print('44 mm dome, 150 mm2:', ratio(44, 150), 'to 1')
`,
        ...tries(['ratio(75, 440)', 10.04, 'Half of 75, squared, times 3.14, then divided by the slots.'], ['ratio(44, 150)', 10.14]),
        hints: ['<code>Math.PI * (dome / 2) ** 2</code> is the dome.', 'Divide that by <code>slots</code>.'] },
      { say: `<p>Reading a data sheet. The <b>exit</b> is 1, 1.4 or 2 inches, and the horn has to match it, because a step in the tube sends sound back. A larger exit belongs to a larger dome: it goes lower and louder, and has a harder time with the top octave.</p>
          <p>The <b>dome</b> can be titanium (strong, rings very high up), aluminium (lighter, tires sooner), beryllium (light and stiff, expensive, and its dust is poisonous, so never sand or scrape one), or polyester and other plastics (well damped, softer top). A <b>ring radiator</b> uses a ring instead of a dome.</p>
          <p>Small ones screw on with a coarse thread, larger ones bolt on with two, three or four bolts. Adapters exist, and each one makes the throat longer.</p>`,
        ...quiz('A one-inch driver has a plastic dome 44 mm across, and the sheet says "recommended crossover 1.6 kHz, 12 dB per octave or steeper". You cross at 800 Hz because your horn can do it. What happens?',
          ['The dome moves about four times as far and may break', 'For the same loudness the travel grows four times for each octave down. The horn helps, but the maker’s limit is about the dome. The higher of the two limits counts, horn or driver.'],
          ['Nothing, the horn decides', 'The horn can load it, but the dome has only a fraction of a millimetre to move.'],
          ['It gets quieter, that’s all', 'It still tries to play those notes, and that is what hurts it.'],
          ['The magnet weakens', 'Magnets don’t mind. The dome and its thin edge do.']) },
      { say: `<p>These drivers are loud: 108 dB for one watt is normal on a horn, where a woofer gives 95. You have to turn them down, and you win headroom by it.</p>
          <p>Every 10 dB less is a tenth of the power. So a horn that is <code>gap</code> dB louder needs <code>10 ** (-gap / 10)</code> of the woofer's watts.</p>`,
        task: 'Write <code>watts(woofer, gap)</code>: the power the horn needs when the woofer gets <code>woofer</code> watts.',
        code: js`
function watts(woofer, gap) {
  return woofer
}

print('woofer 100 W, horn 13 dB louder:', watts(100, 13), 'W')
`,
        solution: js`
function watts(woofer, gap) {
  return woofer * 10 ** (-gap / 10)
}

print('woofer 100 W, horn 13 dB louder:', watts(100, 13), 'W')
`,
        ...tries(['watts(100, 13)', 5.01, '13 dB is a factor of twenty.'], ['watts(200, 10)', 20]),
        hints: ['<code>woofer * 10 ** (-gap / 10)</code>', 'Five watts next to a hundred. That is why a small, quiet amplifier is right for the horn: at 108 dB per watt you hear its hiss.'] },
      { ...quiz('First time you connect a compression driver straight to an amplifier, without a crossover network in between. What do you put in the wire?',
          ['A capacitor, so a thump at switch-on or a wrong cable can’t kill it', 'A thump holds low notes and direct current, and the capacitor blocks both. Choose it large, so that its own corner lies well below the crossover: 20 µF on 8 ohm is 1 kHz, so take more if you cross there.'],
          ['Nothing, the processor protects it', 'The processor sits in front of the amplifier. It can’t stop a thump that the amplifier makes itself, or a woofer cable in the wrong socket.'],
          ['A fuse, that is enough', 'A fuse is slow, and a dome breaks within one stroke.'],
          ['A thicker cable', 'That lets the thump through even better.']),
        say: `<p>And one for the workshop. Start at a low level, and keep your ears away from the mouth: these things reach levels that damage hearing within minutes.</p>` },
    ],
    outro: '<p>Driver known, shapes known. Now you put them together.</p>' },

  { id: 'horntypes-design', title: 'design a simple horn', minutes: 24, bench: 'calc', blurb: 'four sums, one slider, and the calculators that do the rest',
    steps: [
      { say: `<p>A plan for a round horn for middle and high notes, in four sums. Start at the end: at which note does it have to start? Call it <code>cross</code>, the crossover.</p>
          <p>Near its lowest note a horn is uneven, so give it room: design it for a <b>cutoff</b> well under the crossover. Dividing by 1.5 is a common start.</p>
          <p>Then the mouth. It's big enough when its rim is one wave long, and a rim is 3.14 times the width: <code>across = 343 / cutoff / 3.14</code>.</p>`,
        task: 'Write <code>mouth(cross)</code>: give back the width in <b>centimetres</b>.',
        code: js`
function mouth(cross) {
  const cutoff = cross / 1.5
  return 0
}

print('from 1200 Hz:', mouth(1200), 'cm')
print('from 500 Hz:', mouth(500), 'cm')
`,
        solution: js`
function mouth(cross) {
  const cutoff = cross / 1.5
  return 343 / cutoff / Math.PI * 100
}

print('from 1200 Hz:', mouth(1200), 'cm')
print('from 500 Hz:', mouth(500), 'cm')
`,
        ...tries(['mouth(1200)', 13.65, 'The cutoff is 800 Hz, one wave is 43 cm, and that is the rim.'], ['mouth(500)', 32.75]),
        hints: ['One wave is <code>343 / cutoff</code> metres.', 'Divide by <code>Math.PI</code>, then times 100 for centimetres.'] },
      { say: `<p>The throat is easy: as wide as the driver's exit. An inch is 25.4 mm.</p>
          <p>The length is where people reach for logarithms. You don't need to. An exponential horn doubles its area over a fixed distance, and that distance is simple: about <code>19 / cutoff</code> metres, so 19 cm at 100 Hz and 2.4 cm at 800 Hz.</p>
          <p>Count how often the throat has to double before it is as large as the mouth, and multiply.</p>`,
        task: 'Write <code>doublings(throat, mouth)</code>, both widths in cm. <code>Math.log2</code> counts doublings; the area is the width times itself. The last line then prints the length.',
        code: js`
function doublings(throat, mouth) {
  return 0
}

const times = doublings(2.54, 32.75)
print(times, 'doublings of the area')
print('length for 333 Hz:', times * 19 / 333 * 100, 'cm')
`,
        solution: js`
function doublings(throat, mouth) {
  return Math.log2((mouth / throat) ** 2)
}

const times = doublings(2.54, 32.75)
print(times, 'doublings of the area')
print('length for 333 Hz:', times * 19 / 333 * 100, 'cm')
`,
        ...tries(['doublings(2.54, 32.75)', 7.377, 'The mouth is about 13 times as wide, so 166 times the area.'], ['doublings(2, 8)', 4, 'Four times as wide is sixteen times the area: 2, 4, 8, 16.']),
        hints: ['<code>mouth / throat</code>, squared, is how much larger the area is.', '<code>Math.log2((mouth / throat) ** 2)</code>'] },
      { bench: 'lab', say: `<p>The same thing with sliders, and now the horn itself answers. Two numbers count: from which note the flare works, and from which note the mouth is full size. A long narrow horn has a good flare and a poor mouth, and a short wide one the reverse.</p>
          <p>The curve is a simulation. Ripples mean that the mouth throws sound back.</p>`,
        task: 'Make a horn for a crossover at 800 Hz. The crossover should lie at 1.5 times the higher of the two numbers or more, and the horn may be at most 30 cm long.',
        lab: { model: 'easy', at: { mouth: 20, len: 12, cross: 800 }, knobs: ['mouth', 'len'] }, solution: { mouth: 26, len: 27 },
        check: s => s.len > 30 ? 'Too long: 30 cm at most.' : s.room >= 1.5 || (s.flare > s.full ? `The flare is the weak one, it works from ${Math.round(s.flare)} Hz. Longer, or a smaller mouth.` : `The mouth is the weak one, full size from ${Math.round(s.full)} Hz. Wider.`),
        hints: ['800 / 1.5 is 533 Hz. Both numbers have to come under it.', 'A mouth of 26 cm and a length of 27 cm.'] },
      { check: null, say: `<p>For a real horn, let a calculator do the work. These were checked when this lesson was written:</p>
          <p>${link('Exponential horn calculator', 'https://www.cmuse.org/?p=71679')}: in the browser. Throat, mouth and length in, cutoff out. The easiest start.</p>
          <p>${link('Hornresp', 'http://www.hornresp.net/')} by David McBean: the program that most horn builders use, free, for Windows. It draws the loudness of nearly every kind in this chapter, also scoops, tapped and multi-entry horns.</p>
          <p>${link('Ath', 'https://at-horns.eu/')} by Marcel Batík: makes waveguides and round horns as a shape for a 3D printer.</p>
          <p>${link('Synergy Calc', 'https://libinst.com/SynergyCalc/')} by Bill Waslo: a spreadsheet that turns an angle and a size into saw cuts for a wooden horn with flat sides.</p>
          <p>To read on: ${link('Björn Kolbrek’s introduction to horn theory', 'https://www.grc.com/acoustics/an-introduction-to-horn-theory.pdf')}, with the formulas.</p>` },
      { ...quiz('Your horn is built. On paper it starts at 530 Hz. You measure a rough response between 550 and 700 Hz and a smooth one above. What do you do first?',
          ['Cross over higher, at 800 Hz or more', 'Close to its cutoff every horn of normal size is uneven. That is why there was a factor of 1.5 in the plan. If you need the notes below, you need a larger horn.'],
          ['Boost 550 to 700 Hz with an equaliser', 'Part of the roughness comes from sound that returns from the mouth. The boost feeds that too, and the dome has to travel more just where the horn holds it least.'],
          ['Fill the horn with wool', 'That takes away treble and hardly touches these notes.'],
          ['Buy a stronger driver', 'It would show the same ripples, louder.']),
        say: `<p>And then you measure it, always. Wood and glue have their own opinions.</p><p>Building tips: make the walls stiff, because a thin wall sings along. Make the joint at the throat smooth to a fraction of a millimetre, and round the rim of the mouth if you can.</p>` },
    ],
    outro: '<p>That is horn design with four sums. The next chapter puts several drivers in one horn.</p>' },
];
