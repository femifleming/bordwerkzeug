// Chapter 2, boxes and crossovers.
import { js, tries, quiz } from './kit.js';
import * as M from './model.js';
import { boxKinds, crossover, pads, cabinet } from './drawings.js';
const { wren } = M.drivers, W = 2 * Math.PI;
/** what a small microphone and a resistor would tell about a wren in 20 litres, tuned to 38 Hz */
const boxed = { vb: 0.02, fb: 38, ql: 7 }, ohms = f => M.mag(M.boxAt(wren, f, boxed).z), travel = f => M.boxAt(wren, f, { ...boxed, volts: 9 }).x * 1000;

export const boxes = [
  { id: 'sealed', title: 'a closed box', minutes: 22, bench: 'calc', chapter: 'boxes and crossovers',
    chapterNote: 'Keep the sound from the back, or put it to work. Then share the music between two drivers.',
    blurb: 'the air inside is a second spring, and you choose how stiff it is',
    steps: [
      { fig: boxKinds, say: `<p>Push the cone of a small closed speaker with a flat hand: it's harder than pushing the bare driver. You are squeezing the air in the box.</p>
          <p>The box is there because the back of the cone pushes when the front pulls. In the open, bass from the back meets bass from the front and they cancel. Close the back and that problem is gone. The price is a second spring.</p>
          <p><b>Vas</b> on the data sheet is the amount of air that is just as stiff as the driver's own spring. So in a box of <code>vb</code> litres the total spring is <code>1 + vas / vb</code> times as stiff. Call that <code>k</code>.</p>
          <p>A stiffer spring makes the resonance faster and longer: both <code>fs</code> and <code>Qts</code> are multiplied by <code>√k</code>. In the box they get new names, <b>fc</b> and <b>Qtc</b>.</p>`,
        task: 'Write <code>inBox(fs, qts, vas, vb)</code>. It gives back a list: <code>[fc, qtc]</code>.',
        code: js`
function inBox(fs, qts, vas, vb) {
  return [fs, qts]
}

// a wren: 38 Hz, Qts 0.383, Vas 28 litres
print('in 28 L:', inBox(38, 0.383, 28, 28))
print('in 10 L:', inBox(38, 0.383, 28, 10))
`,
        solution: js`
function inBox(fs, qts, vas, vb) {
  const k = 1 + vas / vb
  return [fs * Math.sqrt(k), qts * Math.sqrt(k)]
}

// a wren: 38 Hz, Qts 0.383, Vas 28 litres
print('in 28 L:', inBox(38, 0.383, 28, 28))
print('in 10 L:', inBox(38, 0.383, 28, 10))
`,
        ...tries(['inBox(38, 0.383, 28, 28)', [53.74, 0.5416], 'Here the box is exactly as stiff as the spring, so k is 2.'], ['inBox(30, 0.4, 90, 30)', [60, 0.8], 'Here k is 4, and its root is 2.']),
        hints: ['<code>const k = 1 + vas / vb</code>', 'Both numbers are multiplied by <code>Math.sqrt(k)</code>.'] },
      { say: `<p>What does Qtc sound like? It decides the shape of the bass just before it falls away. With <code>r = f / fc</code>, what's left of the sound is</p>
          <p><code>r² / √((1 − r²)² + (r / q)²)</code></p>
          <p>Far above <code>fc</code> that is 1. An octave below, about a quarter: a closed box falls 12 dB per octave.</p>`,
        task: 'Write <code>left(f, fc, q)</code> and look at the plot. Which box swells before it falls?',
        code: js`
function left(f, fc, q) {
  const r = f / fc
  return 1
}

plot('bass of three boxes, dB', {
  'Qtc 0.5': f => db(left(f, 60, 0.5)),
  'Qtc 0.7': f => db(left(f, 60, 0.707)),
  'Qtc 1.2': f => db(left(f, 60, 1.2)),
}, 20, 500)
`,
        solution: js`
function left(f, fc, q) {
  const r = f / fc
  return r * r / Math.hypot(1 - r * r, r / q)
}

plot('bass of three boxes, dB', {
  'Qtc 0.5': f => db(left(f, 60, 0.5)),
  'Qtc 0.7': f => db(left(f, 60, 0.707)),
  'Qtc 1.2': f => db(left(f, 60, 1.2)),
}, 20, 500)
`,
        ...tries(['left(60, 60, 0.707)', 0.707, 'At fc exactly, what is left is Q itself.'], ['left(6000, 60, 1)', 1, 'High up nothing is lost.'], ['left(30, 60, 0.5)', 0.2, 'Check the root: it covers both squares together.']),
        hints: ['<code>Math.hypot(a, b)</code> is √(a² + b²).', '<code>r * r / Math.hypot(1 - r * r, r / q)</code>'] },
      { bench: 'lab', lab: { model: 'sealed', at: { vb: 40, watts: 5 } },
        say: `<p>Now a wren in a real box. Slide the size and watch three things: where the bass ends, whether it swells, and how far the cone travels.</p>
          <p>Around <b>Qtc 0.71</b> the bass reaches lowest without any swelling. Notice that a much bigger box doesn't go lower at -3 dB. It falls away earlier and more slowly.</p>`,
        task: 'Find the box that gives Qtc between 0.69 and 0.73, and give it as much power as it takes before the cone travels more than 5 mm.',
        solution: { vb: 11.6, watts: 9.5 },
        check: s => s.qtc > 0.73 ? `Qtc is ${s.qtc.toFixed(2)}: the air is too stiff. A bigger box is softer.` : s.qtc < 0.69 ? `Qtc is ${s.qtc.toFixed(2)}: the air hardly does anything. Go smaller.` : s.x > 5 ? `The cone travels ${s.x.toFixed(1)} mm. Turn the power down.` : s.watts < 8 ? `Only ${s.x.toFixed(1)} mm at ${s.watts} W. There is room for more.` : true,
        hints: ['Somewhere between 10 and 13 litres.', 'Then about 9 watts. This is for one steady low note; music is kinder.'] },
      { say: `<p>Going back and forth with a slider is fun once. Turn the formula round instead: from <code>qtc = qts × √(1 + vas / vb)</code> to the box.</p>`,
        task: 'Write <code>boxFor(qts, vas, qtc)</code>, the litres for the Qtc you want.',
        code: js`
function boxFor(qts, vas, qtc) {
  return vas
}

print('wren:', boxFor(0.383, 28, 0.707), 'L')
print('goose:', boxFor(0.69, 250, 0.707), 'L')
`,
        solution: js`
function boxFor(qts, vas, qtc) {
  const k = (qtc / qts) ** 2
  return vas / (k - 1)
}

print('wren:', boxFor(0.383, 28, 0.707), 'L')
print('goose:', boxFor(0.69, 250, 0.707), 'L')
`,
        ...tries(['boxFor(0.35, 30, 0.7)', 10, 'Here k is 4, so the box is a third of Vas.'], ['boxFor(0.383, 28, 0.707)', 11.63]),
        hints: ['First find <code>k</code>: how much stiffer must it get? <code>(qtc / qts) ** 2</code>.', '<code>k = 1 + vas / vb</code>, so <code>vb = vas / (k - 1)</code>.', 'The goose wants a box of thousands of litres. That is its way of saying: no box, please.'] },
      { say: `<p>A friend sends you this program. It says that a smaller box makes the bass <b>tighter</b>, with a lower Qtc. You felt with your own hand that it's the other way round.</p>`,
        task: 'Find the mistake and repair it.',
        code: js`
function qtc(qts, vas, vb) {
  const stiffer = 1 + vb / vas
  return qts * Math.sqrt(stiffer)
}

for (const vb of [5, 10, 20, 40])
  print(vb, 'L gives Qtc', qtc(0.383, 28, vb))
`,
        solution: js`
function qtc(qts, vas, vb) {
  const stiffer = 1 + vas / vb
  return qts * Math.sqrt(stiffer)
}

for (const vb of [5, 10, 20, 40])
  print(vb, 'L gives Qtc', qtc(0.383, 28, vb))
`,
        ...tries(['qtc(0.383, 28, 5)', 0.984, 'Five litres of air are a stiff spring.'], ['qtc(0.383, 28, 40)', 0.4993]),
        hints: ['Which of the two lines says how stiff the air is?', 'Less air has to give a bigger number.'] },
      { ...quiz('Loose wool in a closed box makes it act a little larger, because the fibres take up heat from the squeezed air. What else is it good for?',
          ['It swallows the midrange that bounces around inside', 'Yes. Those waves would come out through the thin cone, a little late. In the bass a stuffed box can act perhaps 10 to 20 % larger. Measure it: fc drops.'],
          ['It adds bass, the more the better', 'Packed tight, it only takes up room and moves with the air. There is a best amount, and past it things get worse.'],
          ['It makes the walls stiffer', 'Wool on a wall damps nothing in the wall itself. Braces do that.'],
          ['It protects the coil from heat', 'If anything it keeps the warm air in.']),
        say: '<p>One question about the grey wool that falls out when you unscrew an old speaker.</p>', check: null },
    ],
    outro: '<p>One number to choose, a smooth fall of 12 dB per octave, and a cone that is held at every pitch. That is why closed boxes forgive so much.</p>' },

  { id: 'vented', title: 'a box with a port', minutes: 24, bench: 'calc', blurb: 'blow over a bottle, then let the bottle play the lowest octave',
    steps: [
      { say: `<p>Blow over an empty bottle. The plug of air in the neck bounces on the air in the belly: a weight on a spring, again. (The acoustics module meets it as a Helmholtz resonator.)</p>
          <p>A <b>port</b> is that neck. At its own pitch, <b>fb</b>, the plug of air swings hard, and in step with the front of the cone. The sound from the back is put to work.</p>
          <p><code>fb = C / 2π × √(S / (V × L))</code></p>
          <p><code>C</code> is the speed of sound, 343 m/s, <code>S</code> the area of the neck in m², <code>V</code> the box in m³, <code>L</code> the length of the plug of air in metres.</p>`,
        task: 'Write <code>tuning(litres, cm2, cm)</code>. Mind the units: 1000 litres, 10000 cm² and 100 cm.',
        code: js`
function tuning(litres, cm2, cm) {
  const V = litres, S = cm2, L = cm
  return C / (2 * Math.PI) * Math.sqrt(S / (V * L))
}

print('a wine bottle:', tuning(0.75, 2.8, 9), 'Hz')
print('20 L, a port of 36 cm2 and 38 cm:')
print(tuning(20, 36, 38), 'Hz')
`,
        solution: js`
function tuning(litres, cm2, cm) {
  const V = litres / 1000, S = cm2 / 10000, L = cm / 100
  return C / (2 * Math.PI) * Math.sqrt(S / (V * L))
}

print('a wine bottle:', tuning(0.75, 2.8, 9), 'Hz')
print('20 L, a port of 36 cm2 and 38 cm:')
print(tuning(20, 36, 38), 'Hz')
`,
        ...tries(['tuning(0.75, 2.8, 9)', 111.2, 'Turn every unit into metres first.'], ['tuning(20, 36, 38)', 37.57]),
        hints: ['A litre is a thousandth of a cubic metre.', 'A square centimetre is a ten-thousandth of a square metre.'] },
      { bench: 'lab', lab: { model: 'vented', at: { vb: 40, fb: 50, port: 70, watts: 5 }, knobs: ['vb', 'fb'] },
        say: `<p>Two knobs now: the size and the tuning. Set them carelessly and you get the famous one-note bass, a hump at the port's pitch.</p>
          <p>The closed box ended at 70 Hz. The same driver can do much better with a port.</p>`,
        task: 'Get the -3 dB point below 40 Hz with a peak of less than half a decibel, in at most 25 litres.',
        solution: { vb: 20, fb: 38 },
        check: s => s.vb > 25 ? 'Too big: 25 litres at most.' : s.peak > 0.5 ? `There is a hump of ${s.peak.toFixed(1)} dB. Tune lower, or make the box smaller.` : s.f3 >= 40 ? `The bass ends at ${s.f3.toFixed(0)} Hz. ${s.fb < 36 ? 'The port is tuned so low that it comes in after the cone has given up.' : 'Try a little more box.'}` : true,
        hints: ['Tune near the driver\'s own resonance, 38 Hz.', 'Then about 20 litres.'] },
      { say: `<p>Something surprising happens at the tuning. The port is loudest there, yet the cone nearly stands still: the swinging plug of air pushes back against it.</p>
          <p><code>travel(f)</code> tells how far the cone goes, in millimetres, for a wren in 20 litres tuned to 38 Hz.</p>`,
        use: { travel },
        task: 'Write <code>calmest(from, to)</code>: step through the frequencies one hertz at a time and give back the one where the cone travels least.',
        code: js`
function calmest(from, to) {
  let best = from
  return best
}

plot('cone travel, mm', travel, 15, 200)
print('calmest at', calmest(25, 60), 'Hz')
`,
        solution: js`
function calmest(from, to) {
  let best = from
  for (let f = from; f <= to; f++)
    if (travel(f) < travel(best)) best = f
  return best
}

plot('cone travel, mm', travel, 15, 200)
print('calmest at', calmest(25, 60), 'Hz')
`,
        ...tries(['calmest(25, 60)', 38, 'Compare travel(f) with travel(best), and keep the smaller.', 3], ['calmest(45, 60)', 45, 'It should look only between from and to.', 0.1]),
        hints: ['<code>for (let f = from; f <= to; f++)</code>', 'If <code>travel(f)</code> is less than <code>travel(best)</code>, then <code>best = f</code>.', 'This is also how you check a finished box: play slow sine tones and watch the cone.'] },
      { ...quiz('Look at the far left of that plot. A record has a bump at 15 Hz, or somebody drops a microphone. What happens in the box tuned to 38 Hz?',
          ['The cone flaps freely, because the port lets the air out', 'Yes. Below the tuning the box is as good as open: no air spring, a lot of travel, hardly any sound. That is why vented speakers on a stage get a filter that cuts everything below the tuning.'],
          ['Nothing, the port blocks everything below 38 Hz', 'A port blocks nothing. Below its pitch the air simply walks in and out.'],
          ['The port plays the 15 Hz loudly', 'It does move, but against the cone. The two cancel, and the sound falls 24 dB per octave.'],
          ['The box holds the cone, like a closed one', 'Only a closed box has that spring at every pitch.']),
        say: '<p>The cone is calm at the tuning. Now look below it.</p>', check: null },
      { say: `<p>How do you find out to which pitch a finished box is tuned, without sawing it open? Measure the impedance. A closed box shows one hump. A vented one shows two, and the <b>dip between them</b> sits at the tuning.</p>
          <p><code>ohms(f)</code> is such a measurement. This program takes the highest point of all, and that isn't the tuning.</p>`,
        use: { ohms },
        task: 'Repair <code>tuned( )</code>, so that it finds the lowest point between the humps.',
        code: js`
plot('impedance, ohms', ohms, 10, 200)

function tuned() {
  let best = 20
  for (let f = 20; f <= 60; f++)
    if (ohms(f) > ohms(best)) best = f
  return best
}

print('tuned to', tuned(), 'Hz')
`,
        solution: js`
plot('impedance, ohms', ohms, 10, 200)

function tuned() {
  let best = 25
  for (let f = 25; f <= 55; f++)
    if (ohms(f) < ohms(best)) best = f
  return best
}

print('tuned to', tuned(), 'Hz')
`,
        ...tries(['tuned()', 38, 'Read the dip between the two humps in the plot.', 4]),
        hints: ['You are looking for a lowest point: turn the comparison round.', 'Where the search starts matters. Begin and end inside the humps, or the low ends win. Where are the humps?'] },
      { ...quiz('Same driver. A: closed, 12 litres, -3 dB at 70 Hz. B: vented, 20 litres, -3 dB at 38 Hz. A subwoofer already plays everything below 80 Hz. Which one do you build?',
          ['A: smaller, and it falls gently where the subwoofer takes over', 'A good reason. The low octave of B would be filtered away, and you would carry the bigger box for nothing.'],
          ['B: deeper is always better', 'Deeper than what is ever sent to it? You would pay litres for notes it never gets.'],
          ['B: a port makes it louder at every pitch', 'It helps around the tuning. An octave higher the port hardly takes part.'],
          ['A: closed boxes have no resonance', 'They have one, at fc. You chose its Q yourself.']),
        say: '<p>Neither box is better. They are answers to different questions.</p>', check: null },
    ],
    outro: '<p>The port gave you most of an octave and asked for care in return: the right tuning, and nothing big below it.</p>' },

  { id: 'port', title: 'the port itself', minutes: 20, bench: 'calc', blurb: 'wide enough not to puff, short enough to fit, and why those two fight',
    steps: [
      { say: `<p>Hold your hand in front of the port of a hard-working box: it's windy. If the air goes too fast it stops flowing smoothly and starts to puff.</p>
          <p>How fast it goes follows from how much air has to pass. A swing of <code>vd</code> litres each way, <code>f</code> times a second, has a top flow of <code>2π × f × vd</code> litres per second. Divide by the area and you have the speed.</p>`,
        task: 'Write <code>airSpeed(vd, f, mm)</code> for a round port that is <code>mm</code> across. Answer in metres per second.',
        code: js`
function airSpeed(vd, f, mm) {
  const flow = 2 * Math.PI * f * vd   // litres a second
  return flow
}

// half a litre each way at 38 Hz
print('50 mm: ', airSpeed(0.5, 38, 50), 'm/s')
print('100 mm:', airSpeed(0.5, 38, 100), 'm/s')
`,
        solution: js`
function airSpeed(vd, f, mm) {
  const flow = 2 * Math.PI * f * vd   // litres a second
  const area = Math.PI * (mm / 2000) ** 2
  return flow / 1000 / area
}

// half a litre each way at 38 Hz
print('50 mm: ', airSpeed(0.5, 38, 50), 'm/s')
print('100 mm:', airSpeed(0.5, 38, 100), 'm/s')
`,
        ...tries(['airSpeed(0.5, 38, 100)', 15.2, 'Litres to cubic metres, millimetres across to metres of radius.'], ['airSpeed(0.5, 38, 50)', 60.8, 'Half as wide is a quarter of the area.']),
        hints: ['Radius in metres: <code>mm / 2000</code>. Area: <code>Math.PI * radius ** 2</code>.', 'Litres per second divided by 1000 are cubic metres per second.'] },
      { say: `<p>A common rule of thumb: stay under <b>17 m/s</b> at the peaks, which is a twentieth of the speed of sound. With well rounded ends you may go somewhat faster. It's a rule of thumb, so listen as well.</p>
          <p>So make the port wide? Then it has to be long. From the tuning:</p>
          <p><code>L = S × (C / (2π × fb))² / V</code></p>
          <p>And the plug of air is a bit longer than the tube, because the air just outside moves along. For a tube with one end in a wall, take off <code>1.46 × radius</code>.</p>`,
        task: 'Write <code>portLength(litres, fb, mm)</code> in centimetres.',
        code: js`
function portLength(litres, fb, mm) {
  const r = mm / 2000                 // metres
  const V = litres / 1000
  return 0
}

for (const mm of [50, 70, 100])
  print(mm, 'mm:', portLength(20, 38, mm), 'cm long')
`,
        solution: js`
function portLength(litres, fb, mm) {
  const r = mm / 2000                 // metres
  const V = litres / 1000
  const S = Math.PI * r * r
  const plug = S * (C / (2 * Math.PI * fb)) ** 2 / V
  return 100 * (plug - 1.46 * r)
}

for (const mm of [50, 70, 100])
  print(mm, 'mm:', portLength(20, 38, mm), 'cm long')
`,
        ...tries(['portLength(20, 38, 70)', 34.6, 'Area first, then the plug, then take off 1.46 times the radius.'], ['portLength(20, 38, 100)', 73.7], ['portLength(60, 45, 150)', 32.4]),
        hints: ['<code>const S = Math.PI * r * r</code>', 'The formula gives metres; you want centimetres.'] },
      { bench: 'lab', lab: { model: 'vented', at: { vb: 20, fb: 38, port: 50, watts: 20 }, knobs: ['port', 'watts'] },
        say: '<p>Here the two pull against each other. The box is 20 litres, tuned to 38 Hz, playing at 20 watts. Inside, 38 cm of straight tube is all you have room for.</p>',
        task: 'Keep 20 watts. Find a port with its air below 17 m/s and a length under 38 cm.',
        solution: { port: 70 },
        check: s => s.watts < 20 ? 'Cheating a little: keep it at 20 watts.' : s.speed >= 17 ? `The air goes ${s.speed.toFixed(0)} m/s. Wider.` : s.len >= 38 ? `${s.len.toFixed(0)} cm does not fit. Narrower.` : true,
        hints: ['Between 65 and 75 mm.', 'Twice the width needs about four times the length. That is why the window is so small.'] },
      { say: `<p>Two ports of 70 mm instead of one? What counts is the total area. A slot along the bottom of the box works too: it's a port with a flat shape and the same area.</p>
          <p>One caution for slots: in a very flat one the air rubs along a lot of wall, and its ends behave a little differently. Make it somewhat long, measure the tuning, and saw.</p>`,
        task: 'Write <code>slotHeight(mm, count, width)</code>: the height in mm of a slot, <code>width</code> mm wide, with the same area as <code>count</code> round ports that are <code>mm</code> across.',
        code: js`
function slotHeight(mm, count, width) {
  return mm
}

print('two of 70 mm, as a slot 250 mm wide:')
print(slotHeight(70, 2, 250), 'mm high')
`,
        solution: js`
function slotHeight(mm, count, width) {
  const area = count * Math.PI * (mm / 2) ** 2
  return area / width
}

print('two of 70 mm, as a slot 250 mm wide:')
print(slotHeight(70, 2, 250), 'mm high')
`,
        ...tries(['slotHeight(70, 2, 250)', 30.79, 'Area of the circles together, divided by the width.'], ['slotHeight(100, 1, 200)', 39.27]),
        hints: ['One circle: <code>Math.PI * (mm / 2) ** 2</code>'] },
      { say: `<p>A long tube is also an organ pipe. It's open at both ends, so half a wavelength fits in it, and at that pitch it whistles along with the music. You want that tone high, and weak.</p>
          <p>This program is an octave wrong.</p>`,
        task: 'Repair <code>whistle(cm)</code>.',
        code: js`
// the pitch of a tube that is open at both ends
function whistle(cm) {
  const metres = cm / 100
  return C / (4 * metres)
}

print('35 cm:', whistle(35), 'Hz')
print('15 cm:', whistle(15), 'Hz')
`,
        solution: js`
// the pitch of a tube that is open at both ends
function whistle(cm) {
  const metres = cm / 100
  return C / (2 * metres)
}

print('35 cm:', whistle(35), 'Hz')
print('15 cm:', whistle(15), 'Hz')
`,
        ...tries(['whistle(35)', 490, 'Half a wave fits in an open tube.'], ['whistle(17.15)', 1000]),
        hints: ['A quarter of a wavelength belongs to a tube with one end closed, like a stopped organ pipe.', '490 Hz is in the middle of a singing voice. Ports often go on the back of the box for this reason.'] },
      { ...quiz('A tiny box: 6 litres, tuned to 35 Hz, meant to play loud. The port that does not puff would be over a metre long. What now?',
          ['A passive radiator: a second cone without a motor, weighted to the same pitch', 'Yes. Its weight stands in for the plug of air, and it cannot puff or whistle. It costs money and needs plenty of travel of its own.'],
          ['A narrower port; it will be short', 'Short it is. It also blows like a hair dryer, and the bass gets lost in puffing.'],
          ['Leave the port open inside the box, half as long', 'Then the box is tuned higher, by about the root of two. You get another box.'],
          ['Fold the metre of tube three times inside', 'Folding can work, but the tube fills a good part of those 6 litres and whistles at about 170 Hz.']),
        say: '<p>And when it just does not fit?</p>', check: null },
    ],
    outro: '<p>Round both ends of the port if you can, inside as well. It is a quarter of an hour of sanding, and it buys you quite some quiet.</p>' },
];
