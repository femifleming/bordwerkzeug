// acoustics' puzzles (today's patch): each stands on its own
import * as A from './air.js';
import { fn } from './checks.js';

const MICS = [[0, 0], [10, 0], [0, 8]];
const heard = p => { const t = MICS.map(m => A.dist(m, p) / A.C), low = Math.min(...t); return t.map(v => v - low); };
const stairs = (d, tread, rise, n) => Array.from({ length: n }, (_, i) => 2 * Math.hypot(d + i * tread, i * rise) / A.C);
const machine = (on, off) => 10 * Math.log10(10 ** (on / 10) - 10 ** (off / 10));

export const puzzles = [
  { id: 'acoustics-stairs', title: 'the staircase that chirps', bench: 'air',
    say: `<p>Clap in front of a long stone staircase and it answers with a short falling note. Every step sends back its own echo, each a little later than the one before.</p>
      <p>You stand d metres from the first step, with your hands at its height. Step number i is <code>i * tread</code> further away and <code>i * rise</code> higher. Sound goes there and back at 343 m/s.</p>`,
    task: 'Write <code>echoes(d, tread, rise, n)</code>: the times in seconds of the first n echoes, i from 0.',
    code: `function echoes(d, tread, rise, n) {
  return []
}

let t = echoes(5, 0.3, 0.17, 40), note = []
for (let i = 1; i < t.length; i++)
  note.push(1 / (t[i] - t[i - 1]))
chart('what you hear', 'step', 'Hz')
plot(note.map((v, i) => i), note)
`,
    check: fn('echoes', stairs, [[5, 0.3, 0.17, 6], [2, 0.3, 0, 4]], 'There and back: twice the distance, over 343.'),
    hints: ['The distance to step i is Math.hypot(d + i * tread, i * rise).'],
    solution: `function echoes(d, tread, rise, n) {
  let out = []
  for (let i = 0; i < n; i++) {
    let r = Math.hypot(d + i * tread, i * rise)
    out.push(2 * r / 343)
  }
  return out
}

let t = echoes(5, 0.3, 0.17, 40), note = []
for (let i = 1; i < t.length; i++)
  note.push(1 / (t[i] - t[i - 1]))
chart('what you hear', 'step', 'Hz')
plot(note.map((v, i) => i), note)
` },
  { id: 'acoustics-pipe', title: 'how long is that pipe?', bench: 'air',
    say: `<p>A pipe disappears into a wall. You can't see whether its far end is open or shut. But you tapped it, and wrote down a few resonances that follow each other, in hertz.</p>`,
    task: 'Write <code>pipe(list)</code>: the length in metres. One rule covers both kinds of pipe.',
    code: `function pipe(list) {
  return 343 / (2 * list[0])
}

print('open:', pipe([100, 200, 300]), 'm')
print('shut at one end:', pipe([50, 150, 250]), 'm')
`,
    check: fn('pipe', l => 343 / (2 * (l[1] - l[0])), [[[100, 200, 300]], [[50, 150, 250]], [[210, 350, 490]]], 'Your list may start anywhere in the row. What do both kinds have in common?'),
    hints: ['Open: n * c / 2L. Shut: the odd ones of c / 4L. How far apart are neighbours?', 'Neighbours are always c / (2 * L) apart.'],
    solution: `function pipe(list) {
  return 343 / (2 * (list[1] - list[0]))
}

print('open:', pipe([100, 200, 300]), 'm')
print('shut at one end:', pipe([50, 150, 250]), 'm')
` },
  { id: 'acoustics-whisper', title: 'the whispering room', bench: 'air',
    say: `<p>In a room shaped like an ellipse there are two places where a whisper at one is clear at the other, however far apart. From those two places every path by way of the wall is equally long, so all reflections arrive at once.</p>
      <p>The room is <code>2 * a</code> long and <code>2 * b</code> wide, with a the larger.</p>`,
    task: 'Write <code>whisper(a, b)</code>: a pair of how far each place is from the middle (m), and how late all the reflections come after the straight sound (ms).',
    code: `function whisper(a, b) {
  return [a / 2, 0]
}

print(whisper(12, 8))
`,
    check: fn('whisper', (a, b) => { const f = Math.sqrt(a * a - b * b); return [f, (2 * a - 2 * f) / 0.343]; }, [[12, 8], [5, 3]], 'Take the path by the end of the long side, and the one by the middle of the wide side. They must be equal.'),
    hints: ['By the far end the path is 2 * a. By the side it is 2 * hypot(place, b).', 'So place = sqrt(a² - b²), and the straight way is 2 * place.'],
    solution: `function whisper(a, b) {
  let place = Math.sqrt(a * a - b * b)
  return [place, (2 * a - 2 * place) / 343 * 1000]
}

print(whisper(12, 8))
` },
  { id: 'acoustics-machine', title: 'the machine behind the noise', bench: 'air',
    say: `<p>A projector hums in a room that is itself not quiet. With the projector on, the meter shows <code>on</code> dB. With it off, <code>off</code> dB. You want the projector by itself.</p>`,
    task: 'Write <code>alone(on, off)</code> in dB. If the two are less than 3 dB apart the answer isn\'t worth much: return <code>null</code>.',
    code: `function alone(on, off) {
  return on - off
}

print(alone(46, 42))
print(alone(43, 42))
`,
    check: fn('alone', (on, off) => (on - off < 3 ? null : machine(on, off)), [[46, 42], [43, 42], [60, 40], [50, 47]], 'Decibels can\'t be subtracted. Powers can.'),
    hints: ['10 ** (on / 10) - 10 ** (off / 10) is its power.', 'Then back to dB with 10 * Math.log10.'],
    solution: `function alone(on, off) {
  if (on - off < 3) return null
  return 10 * Math.log10(10 ** (on / 10) - 10 ** (off / 10))
}

print(alone(46, 42))
print(alone(43, 42))
` },
  { id: 'acoustics-where', title: 'where was that?', bench: 'air',
    say: `<p>Three microphones stand in the corners [0, 0], [10, 0] and [0, 8] of a room of 10 by 8 metres. Something fell. You know only how much later each heard it than the first one did, in seconds.</p>`,
    task: 'Write <code>where(late)</code>, which gives <code>[x, y]</code> to within 15 cm. Trying every place is allowed.',
    code: `let mics = [[0, 0], [10, 0], [0, 8]]

function heard(x, y) {
  let t = mics.map(m =>
    Math.hypot(m[0] - x, m[1] - y) / 343)
  let first = Math.min(...t)
  return t.map(v => v - first)
}

function where(late) {
  return [5, 4]
}

print(where(heard(7, 2)))
`,
    check: r => {
      if (!r.ok) return r.error;
      for (const p of [[7, 2], [2.3, 5.1], [6.4, 6.6]]) { const g = r.call('where', heard(p)); if (g.error) return g.error; const v = g.value; if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) return 'where should give back [x, y].'; if (A.dist(v, p) > 0.15) return `Something fell at [${p}] and you say [${v.map(q => +q.toFixed(2))}]. For each place, compare heard(x, y) with late.`; }
      return true;
    },
    hints: ['Two loops, x and y, in steps of 0.1.', 'Add up the squares of the three differences and keep the place with the smallest sum.'],
    solution: `let mics = [[0, 0], [10, 0], [0, 8]]

function heard(x, y) {
  let t = mics.map(m =>
    Math.hypot(m[0] - x, m[1] - y) / 343)
  let first = Math.min(...t)
  return t.map(v => v - first)
}

function where(late) {
  let best = Infinity, at = null
  for (let x = 0; x <= 10; x += 0.1)
    for (let y = 0; y <= 8; y += 0.1) {
      let miss = 0
      heard(x, y).forEach((v, i) => {
        miss += (v - late[i]) ** 2
      })
      if (miss < best) {
        best = miss
        at = [x, y]
      }
    }
  return at
}

print(where(heard(7, 2)))
` },
];
