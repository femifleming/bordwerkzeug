// Puzzles of this module (the horns have their own, in lessons-horns.js).
import { js, tries } from './kit.js';
import * as M from './model.js';

const { wren } = M.drivers, box = { vb: 0.022, fb: 43, ql: 10, le: false };
const ohms = f => M.mag(M.boxAt(wren, f, box).z);
let dip = 43; for (let f = 35; f < 55; f += 0.1) if (ohms(f) < ohms(dip)) dip = f;

export const puzzles = [
  { id: 'speakers-dip', title: 'where is it tuned?', bench: 'calc', use: { ohms },
    say: '<p>A second-hand vented box, no papers. You measured its impedance: <code>ohms(f)</code>. A vented box shows two humps, and the lowest point <b>between</b> them is its tuning.</p>',
    task: 'Write <code>tuning()</code>, in Hz, to half a hertz. Let the program find it.',
    code: js`
function tuning() {
  return 0
}

print('tuned to', tuning(), 'Hz')
plot('impedance, ohms', ohms, 10, 200)
`,
    solution: js`
function tuning() {
  let f = 10
  while (ohms(f + 0.1) > ohms(f)) f += 0.1  // up
  while (ohms(f + 0.1) < ohms(f)) f += 0.1  // down
  return f
}

print('tuned to', tuning(), 'Hz')
plot('impedance, ohms', ohms, 10, 200)
`,
    ...tries(['tuning()', dip, 'Run the plot. Which pitch lies in the valley between the two humps?', 1.2]),
    hints: ['Walk up from 10 Hz as long as it rises. Then walk on as long as it falls.', 'Two <code>while</code> loops with steps of 0.1 Hz.'] },
  { id: 'speakers-wire', title: 'eight drivers, one amplifier', bench: 'calc',
    say: '<p>You have <code>n</code> equal drivers and an amplifier that wants at least <code>least</code> ohms. All drivers must play, in equal rows: so many in a row, so many rows side by side.</p>',
    task: 'Write <code>wire(n, ohm, least)</code>, giving <code>[inARow, rows]</code> with the lowest load that is still allowed.',
    code: js`
function wire(n, ohm, least) {
  return [n, 1]
}

print(wire(8, 8, 4))
print(wire(12, 8, 4))
`,
    solution: js`
function wire(n, ohm, least) {
  for (let row = 1; row <= n; row++) {
    const rows = n / row
    if (Number.isInteger(rows) && row * ohm / rows >= least)
      return [row, rows]
  }
}

print(wire(8, 8, 4))
print(wire(12, 8, 4))
`,
    ...tries(['wire(8, 8, 4)', [2, 4], 'Two in a row are 16 ohm, four of those side by side are 4.', 0], ['wire(12, 8, 4)', [3, 4], '', 0], ['wire(4, 8, 2)', [1, 4], 'Is all of them side by side allowed here?', 0], ['wire(6, 4, 4)', [3, 2], '', 0]),
    hints: ['The load is <code>row * ohm / rows</code>, and it rises with <code>row</code>.', 'Try 1, 2, 3 ... in a row, skip what does not divide evenly, and stop at the first that is allowed.'] },
  { id: 'speakers-parts', title: 'the parts that were too big', bench: 'calc',
    say: '<p>A coil and a capacitor for a simple crossover, each on its own ohms. The shop laughed at the order: a coil of twelve and a half million mH and a capacitor of 63 µF, for 4 ohm at 2 kHz.</p><p>Right would be about 0.32 mH and 19.9 µF.</p>',
    task: 'Repair both functions.',
    code: js`
// a coil passes the lows: ohm = 2 pi f L
const coil = (ohm, f) => 1000 * ohm / 2 * Math.PI * f
// a capacitor passes the highs: ohm = 1 / (2 pi f C)
const cap = (ohm, f) => 1e6 / (2 * f * ohm)

print(coil(4, 2000), 'mH')
print(cap(4, 2000), 'uF')
`,
    solution: js`
// a coil passes the lows: ohm = 2 pi f L
const coil = (ohm, f) => 1000 * ohm / (2 * Math.PI * f)
// a capacitor passes the highs: ohm = 1 / (2 pi f C)
const cap = (ohm, f) => 1e6 / (2 * Math.PI * f * ohm)

print(coil(4, 2000), 'mH')
print(cap(4, 2000), 'uF')
`,
    ...tries(['coil(4, 2000)', 0.3183, 'What does / 2 * 3 do: divide by six, or by two and then times three?'], ['cap(4, 2000)', 19.89, 'It is 3.14 times too big.']),
    hints: ['Without brackets, JavaScript divides by 2 and then multiplies by the rest.', 'The other one is off by exactly π.'] },
  { id: 'speakers-late', title: 'who has to wait?', bench: 'calc',
    say: '<p>A sub stands against the back wall, the tops hang nearer to the public. In the processor you can delay one of the two, in whole samples.</p>',
    task: 'Write <code>wait(sub, top, rate)</code> from the two distances to the listener in metres. A positive number delays the tops, a negative one the sub.',
    code: js`
function wait(sub, top, rate) {
  return 0
}

print(wait(9.5, 7, 48000), 'samples')
`,
    solution: js`
function wait(sub, top, rate) {
  return Math.round((sub - top) / C * rate)
}

print(wait(9.5, 7, 48000), 'samples')
`,
    ...tries(['wait(9.5, 7, 48000)', Math.round(2.5 / M.C * 48000), 'The one that is nearer has to wait.', 0.3], ['wait(5, 6, 96000)', -Math.round(96000 / M.C), 'Now the sub is nearer.', 0.3]),
    hints: ['Metres divided by <code>C</code> are seconds. Seconds times <code>rate</code> are samples.', 'Round with <code>Math.round</code>.'] },
];
