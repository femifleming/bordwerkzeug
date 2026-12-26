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

  { id: 'choose', title: 'choosing a driver', minutes: 22, bench: 'calc', blurb: 'from a page of numbers to the one that suits your box and your room',
    steps: [
      { say: `<p>People often fall in love with a driver first and look for a box later. The other way round is cheaper. But if you already have one, a small sum tells what it wants to be.</p>
          <p>Divide the resonance by the electrical Q: <code>fs / Qes</code>. This is the <b>EBP</b>, the efficiency bandwidth product. A high number means a strong motor on a light cone.</p>
          <p>Below about 50 it likes a closed box, above about 100 a vented one, and in between both can work. It's a first sorting, nothing more.</p>`,
        task: 'Write <code>likes(fs, qes)</code>. It answers <code>\'closed\'</code>, <code>\'vented\'</code> or <code>\'both\'</code>.',
        code: js`
function likes(fs, qes) {
  return 'both'
}

print('wren:', likes(38, 0.42))
print('crane:', likes(45, 0.36))
print('goose:', likes(30, 0.8))
`,
        solution: js`
function likes(fs, qes) {
  const ebp = fs / qes
  if (ebp < 50) return 'closed'
  if (ebp > 100) return 'vented'
  return 'both'
}

print('wren:', likes(38, 0.42))
print('crane:', likes(45, 0.36))
print('goose:', likes(30, 0.8))
`,
        ...tries(["likes(38, 0.42)", 'both', 'Its EBP is 90.'], ["likes(45, 0.36)", 'vented', 'Its EBP is 125.'], ["likes(30, 0.8)", 'closed', 'Its EBP is 37.5.']),
        hints: ['<code>const ebp = fs / qes</code>', 'Two <code>if</code>s, and <code>both</code> for what is left.'] },
      { say: `<p>The goose came out as "closed", but in the first lesson it wanted a box of thousands of litres. Both say the same: a weak motor that needs little help from the air. It will be happy on an open baffle.</p>
          <p>Next: how loud can it get in the bass? There the watts hardly matter. What counts is the air it can move: cone area times travel, <code>Vd = Sd × Xmax</code>.</p>
          <p>For a closed box standing on the floor outdoors, the pressure at one metre is <code>RHO × 2π × f² × Vd / √2</code> pascal, with <code>Vd</code> in m³. And 0 dB is 0.00002 pascal.</p>`,
        task: 'Write <code>loudest(cm2, mm, f)</code>: cone area in cm², travel one way in mm, the pitch. Answer in dB at 1 metre.',
        code: js`
function loudest(cm2, mm, f) {
  const vd = 0                      // cubic metres
  const pascal = RHO * 2 * Math.PI * f * f * vd / Math.SQRT2
  return db(pascal / 0.00002)
}

print('wren at 40 Hz: ', loudest(136, 5, 40))
print('wren at 80 Hz: ', loudest(136, 5, 80))
print('crane at 40 Hz:', loudest(530, 7, 40))
`,
        solution: js`
function loudest(cm2, mm, f) {
  const vd = cm2 / 10000 * mm / 1000   // cubic metres
  const pascal = RHO * 2 * Math.PI * f * f * vd / Math.SQRT2
  return db(pascal / 0.00002)
}

print('wren at 40 Hz: ', loudest(136, 5, 40))
print('wren at 80 Hz: ', loudest(136, 5, 80))
print('crane at 40 Hz:', loudest(530, 7, 40))
`,
        ...tries(['loudest(136, 5, 40)', 89.3, 'cm² to m² is 10000, mm to m is 1000.', 0.3], ['loudest(530, 7, 40)', 104.0, '', 0.3]),
        hints: ['Only <code>vd</code> is missing: area in m² times travel in metres.'] },
      { say: `<p>Read those numbers again. One octave lower asks for <b>four times</b> the air, which is 12 dB. No amplifier can talk its way out of that.</p>
          <p>Two equal woofers side by side move twice the air: 6 dB more. (Twice the power also goes in.)</p>`,
        task: 'Write <code>cones(want, one)</code>: one driver manages <code>one</code> dB, you want <code>want</code> dB. How many do you need? Whole ones, please.',
        code: js`
function cones(want, one) {
  return 1
}

print('wrens for 101 dB at 40 Hz:', cones(101, 89.3))
print('cranes for 110 dB at 40 Hz:', cones(110, 104))
`,
        solution: js`
function cones(want, one) {
  return Math.max(1, Math.ceil(10 ** ((want - one) / 20)))
}

print('wrens for 101 dB at 40 Hz:', cones(101, 89.3))
print('cranes for 110 dB at 40 Hz:', cones(110, 104))
`,
        ...tries(['cones(101, 89.3)', 4, 'Every doubling of the air is 6 dB.', 0], ['cones(90, 89.3)', 2, 'One is just not enough, and a half cannot be bought: round up.', 0], ['cones(80, 89.3)', 1, 'At least one.', 0]),
        hints: ['Air needed, compared with one driver: <code>10 ** ((want - one) / 20)</code>.', '<code>Math.ceil</code> rounds up.'] },
      { say: `<p>Now go shopping with a list. The shop below is made up. You want a <b>closed</b> box with Qtc 0.707 of at most 30 litres, and at least 86 dB for a watt.</p>
          <p>A driver whose Qts is already 0.707 or more can't do it in any box: the air only pushes Q up.</p>`,
        task: 'Write <code>litres(d)</code>, with <code>Infinity</code> for the hopeless ones, and <code>suits(d)</code>.',
        code: js`
const shop = [
  { name: 'lark', qts: 0.31, vas: 40, sens: 90 },
  { name: 'rook', qts: 0.45, vas: 60, sens: 88 },
  { name: 'swift', qts: 0.38, vas: 22, sens: 84 },
  { name: 'heron', qts: 0.82, vas: 95, sens: 91 },
  { name: 'tern', qts: 0.42, vas: 35, sens: 87 },
]

function litres(d) {
  return d.vas / ((0.707 / d.qts) ** 2 - 1)
}

function suits(d) {
  return true
}

for (const d of shop) print(d.name, litres(d), suits(d))
`,
        solution: js`
const shop = [
  { name: 'lark', qts: 0.31, vas: 40, sens: 90 },
  { name: 'rook', qts: 0.45, vas: 60, sens: 88 },
  { name: 'swift', qts: 0.38, vas: 22, sens: 84 },
  { name: 'heron', qts: 0.82, vas: 95, sens: 91 },
  { name: 'tern', qts: 0.42, vas: 35, sens: 87 },
]

function litres(d) {
  if (d.qts >= 0.707) return Infinity
  return d.vas / ((0.707 / d.qts) ** 2 - 1)
}

function suits(d) {
  return litres(d) <= 30 && d.sens >= 86
}

for (const d of shop) print(d.name, litres(d), suits(d))
`,
        ...tries(["litres({ qts: 0.31, vas: 40 })", 9.52], ["litres({ qts: 0.82, vas: 95 })", Infinity, 'A box with less than no litres does not exist. Catch it before the sum.'], ["shop.filter(suits).map(d => d.name).join(' ')", 'lark tern', 'Both wishes have to be met.']),
        hints: ['The heron gives a negative number of litres. Test <code>d.qts</code> first.', '<code>litres(d) <= 30 && d.sens >= 86</code>'] },
      { ...quiz('The lark and the tern are left. The lark needs a 9 litre box and is 3 dB more sensitive. In such a box, its bass ends far higher than the tern\'s. Why did you expect that?',
          ['Small and sensitive: then it cannot also be deep', 'The iron law again. The strong motor holds the cone so firmly that the bass is already sinking higher up. In a vented box the lark could shine.'],
          ['Because its cone must be smaller', 'Nothing in the list says so. Vas is even larger.'],
          ['The tern has a better maker', 'They are both made up, by the same person, on the same evening.'],
          ['Sensitive drivers always have a high fs', 'Often, but it is not a law. Here you can see it from Qts and the box alone.']),
        say: '<p>Two left on the list, and your money for one.</p>', check: null },
      { ...quiz('You buy eight drivers of one type. Their fs on your bench is 44 Hz; the sheet said 38. What do you do first?',
          ['Play them in for some hours, measure again, and compute with your own numbers', 'New suspensions are stiff and loosen a little, and fs is never exact anyway. Vas usually moves along with it, so the box you need changes less than you would fear.'],
          ['Send them back: they are faulty', 'A difference of 10 to 15 % between sheet and bench is quite common. Measured with how many volts, how warm, how new?'],
          ['Build the box from the data sheet; the maker knows best', 'The maker measured another driver. Yours are on the table.'],
          ['Make the box 6 Hz bigger', 'Boxes come in litres. Feed the new numbers into the sum and see what they ask for.']),
        say: '<p>The parcel has arrived.</p>', check: null },
    ],
    outro: '<p>EBP for a first guess, moved air for the loudness, Qts and Vas for the box. The price on the label is the last number you look at. Well, nearly.</p>' },

  { id: 'filter', title: 'sharing the music', minutes: 28, bench: 'calc', blurb: 'coils and capacitors that send the low notes one way and the high notes the other',
    steps: [
      { fig: crossover, say: `<p>A tweeter's cone weighs a fraction of a gram. Give it a bass note and it dies. A woofer given cymbals only beams them straight ahead. A <b>crossover</b> gives each its own share.</p>
          <p>You know the two parts from the circuit module. A <b>coil</b> lets slow changes through and resists fast ones: <code>2πfL</code> ohms. A <b>capacitor</b> does the reverse: <code>1 / (2πfC)</code> ohms.</p>
          <p>Start with one part per driver, a <b>first-order</b> filter. At the crossover pitch the part has as many ohms as the driver.</p>`,
        task: 'Write <code>coil(f, ohm)</code> in mH and <code>cap(f, ohm)</code> in µF.',
        code: js`
function coil(f, ohm) {
  return 0
}
function cap(f, ohm) {
  return 0
}

print('at 2500 Hz with 8 ohm:')
print(coil(2500, 8), 'mH and', cap(2500, 8), 'uF')
`,
        solution: js`
function coil(f, ohm) {
  return 1000 * ohm / (2 * Math.PI * f)
}
function cap(f, ohm) {
  return 1e6 / (2 * Math.PI * f * ohm)
}

print('at 2500 Hz with 8 ohm:')
print(coil(2500, 8), 'mH and', cap(2500, 8), 'uF')
`,
        ...tries(['coil(2500, 8)', 0.509, 'Solve 2πfL = ohm for L, and turn henry into millihenry.'], ['cap(2500, 8)', 7.96, 'Solve 1 / (2πfC) = ohm for C, and turn farad into microfarad.'], ['cap(5000, 4)', 7.96]),
        hints: ['<code>L = ohm / (2πf)</code>, in henry. A henry is 1000 mH.', '<code>C = 1 / (2πf × ohm)</code>, in farad. A farad is a million µF.'] },
      { say: `<p>One part falls off by 6 dB per octave. Is that enough to protect a tweeter? Every further part adds another 6 dB per octave, and the number of parts is called the <b>order</b>.</p>
          <p>For the Butterworth family, the ones that stay flat longest, what is left of a high-pass is <code>1 / √(1 + (fx / f)^(2n))</code>, with <code>n</code> the order and <code>fx</code> the crossover.</p>`,
        task: 'Write <code>reaches(f, fx, n)</code> in dB, and see how much of a 625 Hz note gets to a tweeter that starts at 2500 Hz.',
        code: js`
function reaches(f, fx, n) {
  return 0
}

for (const n of [1, 2, 3, 4])
  print('order', n, reaches(625, 2500, n), 'dB')
plot('what the tweeter gets, dB', {
  first: f => reaches(f, 2500, 1),
  second: f => reaches(f, 2500, 2),
  fourth: f => reaches(f, 2500, 4),
}, 300, 20000)
`,
        solution: js`
function reaches(f, fx, n) {
  return db(1 / Math.sqrt(1 + (fx / f) ** (2 * n)))
}

for (const n of [1, 2, 3, 4])
  print('order', n, reaches(625, 2500, n), 'dB')
plot('what the tweeter gets, dB', {
  first: f => reaches(f, 2500, 1),
  second: f => reaches(f, 2500, 2),
  fourth: f => reaches(f, 2500, 4),
}, 300, 20000)
`,
        ...tries(['reaches(2500, 2500, 3)', -3.01, 'At the crossover it is always 3 dB, for any order.'], ['reaches(625, 2500, 2)', -24.1, 'Two octaves down at 12 dB each.'], ['reaches(625, 2500, 4)', -48.2]),
        hints: ['<code>db( )</code> turns a ratio into decibels.', 'The power is <code>2 * n</code>.'] },
      { say: `<p>With two parts you may choose how they share the bend, with a Q again. For a load of <code>R</code> ohm and <code>w = 2πf</code>:</p>
          <p><code>L = R / (w × Q)</code> and <code>C = Q / (w × R)</code></p>
          <p>The same two values serve the woofer (coil in the line, capacitor across) and the tweeter (capacitor in the line, coil across). For two drivers that must add up, <b>Q = 0.5</b> is the handy one: both halves are 6 dB down at the crossover. It's named after Linkwitz and Riley.</p>`,
        task: 'Write <code>pair(f, R, Q)</code>. It gives <code>[mH, uF]</code>.',
        code: js`
function pair(f, R, Q) {
  const w = 2 * Math.PI * f
  return [0, 0]
}

print('Linkwitz-Riley:', pair(2500, 8, 0.5))
print('Butterworth:   ', pair(2500, 8, 0.707))
`,
        solution: js`
function pair(f, R, Q) {
  const w = 2 * Math.PI * f
  return [1000 * R / (w * Q), 1e6 * Q / (w * R)]
}

print('Linkwitz-Riley:', pair(2500, 8, 0.5))
print('Butterworth:   ', pair(2500, 8, 0.707))
`,
        ...tries(['pair(2500, 8, 0.5)', [1.0186, 3.979], 'mH is a thousandth, µF a millionth.'], ['pair(2000, 4, 0.707)', [0.4502, 14.07]]),
        hints: ['<code>1000 * R / (w * Q)</code>', '<code>1e6 * Q / (w * R)</code>'] },
      { say: `<p>Now the part that surprises everyone. A filter also <b>shifts</b> the wave in time. Between the low and the high half of a second-order filter the difference is half a turn, 180 degrees, at every pitch. One pushes while the other pulls.</p>
          <p><code>low(f)</code> and <code>high(f)</code> give the two halves as pairs, as in the impedance lesson. <code>add</code>, <code>sub</code> and <code>mag</code> are there for pairs.</p>`,
        use: { low: f => { const l = M.lowpass2(f, 2500, 0.5); return l; }, high: f => M.mul(M.lowpass2(f, 2500, 0.5), [-((f / 2500) ** 2), 0]) },
        task: 'Write <code>together(f, turned)</code>, the size of the sum. If <code>turned</code> is true, the tweeter has its two wires swapped, so it counts negative.',
        code: js`
function together(f, turned) {
  return mag(low(f))
}

print('one half at 2500 Hz:', db(mag(low(2500))), 'dB')
plot('the two together, dB', {
  'as wired': f => Math.max(-40, db(together(f, false))),
  'tweeter turned': f => db(together(f, true)),
}, 300, 20000)
`,
        solution: js`
function together(f, turned) {
  if (turned) return mag(sub(low(f), high(f)))
  return mag(add(low(f), high(f)))
}

print('one half at 2500 Hz:', db(mag(low(2500))), 'dB')
plot('the two together, dB', {
  'as wired': f => Math.max(-40, db(together(f, false))),
  'tweeter turned': f => db(together(f, true)),
}, 300, 20000)
`,
        ...tries(['together(2500, true)', 1, 'Turned round, the two halves add up to exactly 1.'], ['together(2500, false) < 0.001', true, 'As wired, they cancel at the crossover.'], ['together(700, true)', 1]),
        hints: ['Add the pairs first and take the size after: <code>mag(add(a, b))</code>.', 'Turned round means <code>sub</code> in place of <code>add</code>.'] },
      { say: `<p>That was on paper. In a real box the woofer's coil sits deeper than the tweeter's, so its sound comes a little later. A path that is <code>d</code> longer turns the wave by <code>360 × f × d / C</code> degrees.</p>
          <p>This program says that 20 mm turns a 2500 Hz wave by more than a hundred full circles. Something's off.</p>`,
        task: 'Repair <code>lag(f, mm)</code>.',
        code: js`
function lag(f, mm) {
  return 360 * f * mm / C
}

print('20 mm at 2500 Hz:', lag(2500, 20), 'degrees')
print('20 mm at 250 Hz: ', lag(250, 20), 'degrees')
`,
        solution: js`
function lag(f, mm) {
  return 360 * f * (mm / 1000) / C
}

print('20 mm at 2500 Hz:', lag(2500, 20), 'degrees')
print('20 mm at 250 Hz: ', lag(250, 20), 'degrees')
`,
        ...tries(['lag(2500, 20)', 52.5, 'C is in metres per second. What is the 20 in?'], ['lag(343, 1000)', 360]),
        hints: ['Millimetres and metres.'] },
      { bench: 'lab', lab: { model: 'twoWay', at: { l1: 0.5, c1: 12, c2: 6, l2: 0.5, pad: 0, late: 20, flip: 0 }, knobs: ['l1', 'c1', 'c2', 'l2', 'pad', 'flip'] },
        say: `<p>A wren and a finch in one box, the woofer 20 mm further back. These are whole drivers, with their coils, resonances and all, so the table values are only where you start.</p>
          <p>The dashed line is the same speaker with the tweeter's wires swapped. A <b>deep, narrow notch</b> there is good news: it proves the two halves are in step at the crossover when wired the right way.</p>
          <p>There's no single right answer. Change one thing, look, go on.</p>`,
        task: 'Make the sum even within ± 1.5 dB from 300 Hz to 12 kHz, crossing between 1500 and 3000 Hz, with a notch of at least 8 dB in the dashed line.',
        solution: { l1: 1, c1: 21, c2: 6.4, l2: 0.32, pad: 2.6, flip: 0 },
        check: s => s.zmin < 3.2 ? `The impedance dips to ${s.zmin.toFixed(1)} ohm. That is hard on an amplifier.` : !(s.cross > 1500 && s.cross < 3000) ? `They cross at ${s.cross ? s.cross.toFixed(0) + ' Hz' : 'no pitch at all'}. A larger coil lowers the woofer's end; a larger capacitor lowers the tweeter's start.` : s.ripple > 1.5 ? `Still ± ${s.ripple.toFixed(1)} dB. If the right half is too loud, use the tweeter resistor. If there is a hump at the crossover, the two overlap: more coil for the woofer.` : s.notch < 8 ? `Even, but the other polarity dips only ${s.notch.toFixed(1)} dB. They are not quite in step yet.` : true,
        hints: ['The tweeter is 3 dB louder than the woofer. Try the tweeter resistor at 2 to 3 ohm first.', 'Then more woofer coil, around 1 mH, and more woofer capacitor, around 20 µF.', 'Last, a smaller tweeter coil, about 0.3 mH.'] },
      { ...quiz('Your finished crossover has 1 mH and 21 µF for the woofer and 6.4 µF and 0.32 mH for the tweeter. The table for 8 ohm gave the same two values for both. Why did you end up elsewhere?',
          ['The table assumes plain resistors, and drivers bring coils, resonances and a delay of their own', 'Yes. What must add up is the sound: filter times driver. So measure the drivers in the box, and let the filter make up the difference.'],
          ['The table is wrong', 'It is right, for resistors.'],
          ['You were unlucky with the drivers', 'Every pair of drivers does this.'],
          ['Different parts sound better', 'Only what arrives at the ear counts here, and that you could see.']),
        say: '<p>Compare your sliders with the table.</p>', check: null },
    ],
    outro: '<p>You aimed for the sound in the air, and let the parts be whatever they had to be. That one habit separates a crossover that works from a kit of formulas.</p>' },

  { id: 'pads', title: 'pads, and coils in disguise', minutes: 20, bench: 'calc', blurb: 'making a tweeter quieter without upsetting its filter, and hiding a coil',
    steps: [
      { fig: pads, say: `<p>Tweeters are nearly always more sensitive than woofers. One resistor in the line makes them quieter, but then the filter sees a different load.</p>
          <p>Two resistors do it neatly. The <b>L-pad</b> has one in the line, <code>Rs</code>, and one across the tweeter, <code>Rp</code>. Together they still look like the tweeter alone.</p>
          <p>Let <code>a</code> be the part of the voltage that's left. Then <code>Rs = Z × (1 − a)</code> and <code>Rp = Z × a / (1 − a)</code>.</p>`,
        task: 'Write <code>lpad(dB, Z)</code>: how many dB quieter, on how many ohms. Give back <code>[Rs, Rp]</code>.',
        code: js`
function lpad(dB, Z) {
  const a = 1            // the part of the voltage that is left
  return [0, 0]
}

print('3 dB on 8 ohm:', lpad(3, 8))
print('6 dB on 8 ohm:', lpad(6, 8))
`,
        solution: js`
function lpad(dB, Z) {
  const a = 10 ** (-dB / 20)
  return [Z * (1 - a), Z * a / (1 - a)]
}

print('3 dB on 8 ohm:', lpad(3, 8))
print('6 dB on 8 ohm:', lpad(6, 8))
`,
        ...tries(['lpad(6, 8)', [3.99, 8.04], '6 dB quieter is about half the voltage, so a is about 0.5.'], ['lpad(3, 8)', [2.336, 19.4]]),
        hints: ['<code>a = 10 ** (-dB / 20)</code>'] },
      { say: `<p>Those resistors get warm. At the input <code>V / Z</code> amperes flow, all of it through <code>Rs</code>. Across <code>Rp</code> stand the volts that are left.</p>
          <p>Heat is <code>I² × R</code>, or <code>V² / R</code>.</p>`,
        task: 'Write <code>heat(volts, Rs, Rp, Z)</code> and give back <code>[watts in Rs, watts in Rp]</code>.',
        code: js`
function heat(volts, Rs, Rp, Z) {
  const amps = volts / Z
  const left = volts - amps * Rs
  return [0, 0]
}

// 20 watts into a 6 dB pad on 8 ohm
print(heat(12.65, 4, 8, 8))
`,
        solution: js`
function heat(volts, Rs, Rp, Z) {
  const amps = volts / Z
  const left = volts - amps * Rs
  return [amps ** 2 * Rs, left ** 2 / Rp]
}

// 20 watts into a 6 dB pad on 8 ohm
print(heat(12.65, 4, 8, 8))
`,
        ...tries(['heat(16, 4, 8, 8)', [16, 8], 'Two amperes here, and 8 volts left.'], ['heat(12.65, 4, 8, 8)', [10, 5]]),
        hints: ['<code>amps ** 2 * Rs</code>', '<code>left ** 2 / Rp</code>', 'Half of the 20 watts heats Rs. Use resistors rated for more, and keep them away from wool.'] },
      { say: `<p>Now the woofer. Its voice coil is a coil, so towards the treble its impedance climbs. A filter part made for 8 ohm meets 15 and loses its grip.</p>
          <p>A resistor and a capacitor in a row, across the woofer, climb the other way. Together they stay level. It's called a <b>Zobel</b>, after Otto Zobel of the Bell telephone company.</p>
          <p>A good start: <code>Rz = 1.25 × Re</code> and <code>Cz = Le / Rz²</code>.</p>`,
        use: { woofer: f => M.boxAt(wren, f, { vb: 0.0116 }).z, across: M.parallel },
        task: 'Write <code>zobel(re, le)</code> with <code>le</code> in mH. Give back <code>[ohm, uF]</code>. The plot shows the woofer with and without it.',
        code: js`
function zobel(re, le) {
  return [1e6, 1]
}

const [Rz, Cz] = zobel(5.8, 0.25)
print(Rz, 'ohm and', Cz, 'uF')
const helper = f => [Rz, -1e6 / (2 * Math.PI * f * Cz)]
plot('impedance, ohms', {
  'woofer alone': f => mag(woofer(f)),
  'with the Zobel': f => mag(across(woofer(f), helper(f))),
}, 200, 20000)
`,
        solution: js`
function zobel(re, le) {
  const ohm = 1.25 * re
  return [ohm, 1e6 * le / 1000 / ohm ** 2]
}

const [Rz, Cz] = zobel(5.8, 0.25)
print(Rz, 'ohm and', Cz, 'uF')
const helper = f => [Rz, -1e6 / (2 * Math.PI * f * Cz)]
plot('impedance, ohms', {
  'woofer alone': f => mag(woofer(f)),
  'with the Zobel': f => mag(across(woofer(f), helper(f))),
}, 200, 20000)
`,
        ...tries(['zobel(5.8, 0.25)', [7.25, 4.756], 'mH to henry, and farad to µF.'], ['zobel(4, 0.5)', [5, 20]]),
        hints: ['<code>1.25 * re</code> first.', 'Henry is <code>le / 1000</code>; the answer in farad times a million is µF.', 'A real voice coil is not a pure coil, because of the iron around it. So measure, and trim the two values by hand.'] },
      { say: `<p>In a shop you find a ready-made crossover: "2 kHz, 8 ohm". Your drivers are 4 ohm. What happens?</p>
          <p>It's first order: 0.637 mH in front of the woofer, 9.95 µF in front of the tweeter. The woofer's end lies where <code>2πfL = R</code>, the tweeter's start where <code>1 / (2πfC) = R</code>.</p>`,
        task: 'Write <code>ends(R)</code> with <code>[woofer end, tweeter start]</code> in Hz for a load of R ohm.',
        code: js`
const L = 0.637e-3, CAP = 9.95e-6

function ends(R) {
  return [2000, 2000]
}

print('on 8 ohm:', ends(8))
print('on 4 ohm:', ends(4))
print('on 6 ohm:', ends(6))
`,
        solution: js`
const L = 0.637e-3, CAP = 9.95e-6

function ends(R) {
  const w = 2 * Math.PI
  return [R / (w * L), 1 / (w * CAP * R)]
}

print('on 8 ohm:', ends(8))
print('on 4 ohm:', ends(4))
print('on 6 ohm:', ends(6))
`,
        ...tries(['ends(8)', [1999, 2000]], ['ends(4)', [999.4, 3999], 'Half the ohms: the woofer stops an octave sooner, the tweeter starts an octave later.']),
        hints: ['Solve each for f.', 'On 4 ohm there is a hole two octaves wide in the middle. On 16 ohm they would overlap instead.'] },
      { say: `<p>One more check before you solder. The amplifier must still see 8 ohms through the L-pad. This function says 20, so either the pad or the function is wrong.</p>`,
        task: 'Repair <code>seen(Rs, Rp, Z)</code>.',
        code: js`
function seen(Rs, Rp, Z) {
  return Rs + Rp + Z
}

print('4 and 8 on an 8 ohm tweeter:', seen(4, 8, 8))
`,
        solution: js`
function seen(Rs, Rp, Z) {
  return Rs + Rp * Z / (Rp + Z)
}

print('4 and 8 on an 8 ohm tweeter:', seen(4, 8, 8))
`,
        ...tries(['seen(4, 8, 8)', 8, 'Rp stands beside the tweeter, not behind it.'], ['seen(2, 24, 8)', 8]),
        hints: ['Two things side by side: product over sum.', 'Then add what is in the line.'] },
      { say: `<p>A horn is often much louder than the woofer beside it, and turning it down by 6 dB in resistors burns three quarters of its power. There is a part that hardly burns anything: one coil on an iron core, with taps along the winding. It's an <b>autotransformer</b>.</p>
          <p>A tap halfway gives half the voltage. The amplifier then sees more ohms, because the driver takes half the current at twice the voltage: <code>Z / a²</code>, where <code>a</code> is the part of the voltage that is left.</p>`,
        task: 'Write <code>tap(dB, Z)</code> and give back <code>[a, ohms the filter sees]</code>.',
        code: js`
function tap(dB, Z) {
  const a = 10 ** (-dB / 20)
  return [a, Z]
}

for (const dB of [3, 6, 9])
  print(dB, 'dB down on 16 ohm:', tap(dB, 16))
`,
        solution: js`
function tap(dB, Z) {
  const a = 10 ** (-dB / 20)
  return [a, Z / a ** 2]
}

for (const dB of [3, 6, 9])
  print(dB, 'dB down on 16 ohm:', tap(dB, 16))
`,
        ...tries(['tap(6, 16)', [0.5012, 63.7], 'Half the voltage: four times the ohms.'], ['tap(9, 16)', [0.3548, 127.1]]),
        hints: ['<code>Z / a ** 2</code>', 'The woofer keeps a direct line to the amplifier, and the driver behind the tap still feels a low resistance behind it. Resistors in the line would take that away.'] },
      { say: `<p>So a different tap means different ohms, and you know what that does to a crossover. A capacitor of 13 µF in front of 32 ohm starts at 383 Hz. Move the tap 3 dB down and it sees 64 ohm: the start drops a whole octave.</p>
          <p>The cure is a resistor of about 10 ohm across the input of the transformer. The filter then sees the two side by side, and the 10 ohm does most of the talking. It gets hot, because it takes most of the watts. A sensitive horn needs so few that this is a fair price.</p>`,
        task: 'Write <code>seen(Z, R)</code>: the ohms of a tap <code>Z</code> with a resistor <code>R</code> beside it. Watch how far the crossover still moves.',
        code: js`
function seen(Z, R) {
  return Z
}

const start = (ohm, uF) => 1e6 / (2 * Math.PI * uF * ohm)
print('without, tap 1:', start(32, 13), 'Hz')
print('without, tap 2:', start(64, 13), 'Hz')
// 8 ohm now, so the capacitor has to be bigger
print('with 10 ohm, tap 1:', start(seen(32, 10), 50), 'Hz')
print('with 10 ohm, tap 2:', start(seen(64, 10), 50), 'Hz')
`,
        solution: js`
function seen(Z, R) {
  return Z * R / (Z + R)
}

const start = (ohm, uF) => 1e6 / (2 * Math.PI * uF * ohm)
print('without, tap 1:', start(32, 13), 'Hz')
print('without, tap 2:', start(64, 13), 'Hz')
// 8 ohm now, so the capacitor has to be bigger
print('with 10 ohm, tap 1:', start(seen(32, 10), 50), 'Hz')
print('with 10 ohm, tap 2:', start(seen(64, 10), 50), 'Hz')
`,
        ...tries(['seen(32, 10)', 7.619, 'Side by side: product over sum.'], ['seen(64, 10)', 8.649]),
        hints: ['<code>Z * R / (Z + R)</code>', 'The octave shrinks to about two semitones. Now you can turn the horn up and down by ear and the crossover stays where it is.'] },
      { ...quiz('Your friend puts the padding resistor between the amplifier and the whole speaker, woofer included, "because it is easier to reach". What happens to the bass?',
          ['It gets boomier: the amplifier loses its grip and Qes goes up', 'Yes. Resistance in series with the driver adds to Re, and Qes grows along with it. A long thin cable does the same on a small scale, and so does a woofer coil wound with thin wire.'],
          ['Nothing, everything gets equally quieter', 'It would, if the impedance were the same at every pitch. It has a hump at the resonance, so there less is lost.'],
          ['The bass disappears', 'At the resonance the impedance is highest, so the resistor takes the least there. The bass gets relatively louder.'],
          ['The tweeter breaks', 'It gets less power than before.']),
        say: '<p>Resistors can stand in more than one place.</p>', check: null },
    ],
    outro: '<p>Load first, filter second. When a driver behaves like a resistor, the tables begin to tell the truth.</p>' },

  { id: 'wood', title: 'wood, glue and a cutting list', minutes: 24, bench: 'calc', blurb: 'from litres to panels, with room for the braces and all your fingers',
    steps: [
      { fig: cabinet, say: `<p>A good box is <b>stiff</b>, <b>airtight</b> and a little dull when you knock on it. MDF of 18 or 22 mm and birch ply are the usual choices. Butt joints with plenty of glue are strong enough: the glue holds, screws or clamps only press while it dries.</p>
          <p>Before the first cut, three warnings. The dust of MDF and hardwood is bad for your lungs: wear a real dust mask (FFP2 or better), use a vacuum at the saw, work outside if you can. A panel saw takes fingers: push sticks, no gloves, and if you're unsure, let the shop cut the panels. And a sheet of 22 mm MDF can weigh 50 kg and more, so lift with two.</p>`,
        ...quiz('You can have the panels cut at the shop, to the millimetre, for a small sum per cut. What is the best argument for it?',
          ['Square, equal panels make tight joints, and most of the dust stays there', 'Yes. Two sides of exactly the same height do more for the box than any fancy joint.'],
          ['Shop saws make the box sound better', 'Only because the joints close. The box does not know who sawed.'],
          ['It is always cheaper', 'Not if you count only money. If you count your fingers, perhaps.'],
          ['You need no glue then', 'You need glue for the strength and for the seal.']), check: null },
      { say: `<p>The litres from the sums are <b>air</b>. Inside you also put a driver, a brace, a port, a crossover. They take room, so the box must be bigger.</p>`,
        task: 'Write <code>gross(net, things)</code>: the inner volume you have to build, in litres. <code>things</code> is a list of litres.',
        code: js`
function gross(net, things) {
  return net
}

// driver 1.1, port 1.6, brace 0.7, crossover 0.3
print(gross(20, [1.1, 1.6, 0.7, 0.3]), 'L')
`,
        solution: js`
function gross(net, things) {
  let sum = net
  for (const t of things) sum += t
  return sum
}

// driver 1.1, port 1.6, brace 0.7, crossover 0.3
print(gross(20, [1.1, 1.6, 0.7, 0.3]), 'L')
`,
        ...tries(['gross(20, [1.1, 1.6, 0.7, 0.3])', 23.7, 'Add everything that takes room.', 0.1], ['gross(10, [])', 10, '', 0.1], ['gross(8, [2])', 10, '', 0.1]),
        hints: ['A <code>for</code> loop over <code>things</code>, adding.'] },
      { say: `<p>Next: three sides. Avoid a cube, where the waves between all pairs of walls have the same pitch. You choose the inner width and height, for looks and to fit the driver. The depth follows.</p>`,
        task: 'Write <code>depth(litres, w, h)</code>, everything inside, in mm. Round to whole millimetres.',
        code: js`
function depth(litres, w, h) {
  return w
}

print('23.7 L, 200 by 420:', depth(23.7, 200, 420), 'mm')
`,
        solution: js`
function depth(litres, w, h) {
  return Math.round(litres * 1e6 / (w * h))
}

print('23.7 L, 200 by 420:', depth(23.7, 200, 420), 'mm')
`,
        ...tries(['depth(23.7, 200, 420)', 282, 'A litre is a million cubic millimetres.', 0], ['depth(12, 200, 300)', 200, '', 0]),
        hints: ['<code>litres * 1e6 / (w * h)</code>, inside <code>Math.round</code>.'] },
      { say: `<p>Now the cutting list. Look at the drawing: top and bottom lie <b>over</b> the sides, and front and back cover everything. With <code>w</code>, <code>h</code>, <code>d</code> for the inside and <code>t</code> for the thickness:</p>
          <p>front and back: <code>w + 2t</code> by <code>h + 2t</code>.</p>
          <p>The other two pairs are yours to work out. Draw it on paper if you like. Everyone does.</p>`,
        fig: cabinet,
        task: 'Fill in the list. Each line is <code>[name, how many, one side, other side]</code>.',
        code: js`
function cuts(w, h, d, t) {
  return [
    ['front and back', 2, w + 2 * t, h + 2 * t],
    ['top and bottom', 2, w, d],
    ['sides', 2, h, h],
  ]
}

for (const c of cuts(200, 420, 282, 18)) print(...c)
`,
        solution: js`
function cuts(w, h, d, t) {
  return [
    ['front and back', 2, w + 2 * t, h + 2 * t],
    ['top and bottom', 2, w + 2 * t, d],
    ['sides', 2, h, d],
  ]
}

for (const c of cuts(200, 420, 282, 18)) print(...c)
`,
        ...tries(['cuts(200, 420, 282, 18)[1].slice(2).sort((a, b) => a - b)', [236, 282], 'The top reaches over both sides, so it is two thicknesses wider than the inside.', 0], ['cuts(200, 420, 282, 18)[2].slice(2).sort((a, b) => a - b)', [282, 420], 'The sides stand between top and bottom, and between front and back.', 0], ['cuts(100, 200, 150, 22)[0].slice(2).sort((a, b) => a - b)', [144, 244], '', 0]),
        hints: ['Top and bottom are as wide as the front and as deep as the inside.', 'The sides are as high as the inside and as deep as the inside.'] },
      { say: `<p>Big flat walls sing along. How high they sing goes with the thickness, and with <b>one over the square of the free span</b>. A brace across the middle halves the span.</p>
          <p>You want them high up, where they are easier to damp and there is less travel to excite them. The program below believes that thicker wood beats a brace. Check its sum.</p>`,
        task: 'Repair <code>higher</code>: how many times higher does the wall sing, going from thickness t1 and span s1 to t2 and s2?',
        code: js`
function higher(t1, s1, t2, s2) {
  return (t2 / t1) ** 2 * (s1 / s2)
}

print('18 to 22 mm:  ', higher(18, 420, 22, 420), 'times')
print('a brace:      ', higher(18, 420, 18, 210), 'times')
`,
        solution: js`
function higher(t1, s1, t2, s2) {
  return (t2 / t1) * (s1 / s2) ** 2
}

print('18 to 22 mm:  ', higher(18, 420, 22, 420), 'times')
print('a brace:      ', higher(18, 420, 18, 210), 'times')
`,
        ...tries(['higher(18, 420, 18, 210)', 4, 'Half the span: the square of two.'], ['higher(18, 420, 36, 420)', 2, 'Twice as thick is only twice as high.']),
        hints: ['Thickness counts once, span counts twice. Which one has the square?', 'Put the brace a little off the middle, so the two halves do not sing the same note.'] },
      { say: '<p>Last: can you lift it? MDF weighs about 750 kg per cubic metre, birch ply about 680. Work it out before you promise to bring it upstairs.</p>',
        task: 'Write <code>weight(list, t, density)</code> in kg, for a list like the one you made.',
        code: js`
const list = [
  ['front and back', 2, 236, 456],
  ['top and bottom', 2, 236, 282],
  ['sides', 2, 420, 282],
]

function weight(list, t, density) {
  let mm3 = 0
  return mm3
}

print('MDF:', weight(list, 18, 750), 'kg')
print('ply:', weight(list, 18, 680), 'kg')
`,
        solution: js`
const list = [
  ['front and back', 2, 236, 456],
  ['top and bottom', 2, 236, 282],
  ['sides', 2, 420, 282],
]

function weight(list, t, density) {
  let mm3 = 0
  for (const [name, count, a, b] of list)
    mm3 += count * a * b * t
  return mm3 / 1e9 * density
}

print('MDF:', weight(list, 18, 750), 'kg')
print('ply:', weight(list, 18, 680), 'kg')
`,
        ...tries(['weight(list, 18, 750)', 7.9, 'Count times length times width times thickness. A cubic metre is 1e9 cubic millimetres.'], ["weight([['x', 1, 1000, 1000]], 10, 750)", 7.5]),
        hints: ['<code>for (const [name, count, a, b] of list)</code>', 'Then <code>mm3 / 1e9 * density</code>.'] },
      { ...quiz('The box is glued. You lean on the woofer with a gentle, steady push. First it resists, then the cone slowly sinks further in while you press just as hard. In a closed box, what does that tell you?',
          ['Air is getting out somewhere: look at joints, terminals and the driver\'s gasket', 'Yes. In a tight box the squeezed air keeps pushing back just as hard. Search with a wet finger or a thin strip of tissue while a slow, quiet tone plays.'],
          ['It is fine: the suspension is warming up', 'Your hand does not warm it noticeably in a few seconds. The air spring is what gives way.'],
          ['The box is too small', 'A small box pushes back harder. It would keep doing so.'],
          ['There is too much wool inside', 'Wool does not let air out.']),
        say: '<p>A first test that needs only a flat hand. (Press near the middle with spread fingers. Some drivers leak a little through the dust cap, so compare two.)</p>', check: null },
    ],
    outro: '<p>You have a list you could take to a shop today. Seal everything, let the glue dry overnight, and only then cut the hole for the driver you measured. Measured, not looked up.</p>' },
];
