// Chapter 2: rooms. Modes, reverberation and its limits, first reflections, soft and rough walls, and keeping noise out.
import * as A from './air.js';
import { fn, held, all, quiz, same, fmt } from './checks.js';

export const modes = {
  id: 'modes', title: 'a room has notes', minutes: 16, bench: 'air', chapter: 'rooms', chapterNote: 'modes, reverberation, reflections, materials, noise',
  blurb: 'standing waves between the walls: which notes, where they are loud, and up to where it matters',
  steps: [
    { pic: 'modes', start: { along: 1, across: 0, x: 1, y: 1 },
      say: `<p>One wall gave a standing wave. Two walls facing each other keep one alive, if the wave fits: pressure is highest at both walls, so half a wave has to fit between them, or two halves, or three. Each fit is a <b>mode</b> of the room.</p>
        <p>This is a room of 6 by 4.2 metres from above. <b>along</b> counts the half waves over the 6 metres, <b>across</b> those over the 4.2. Dark places are silent at that note.</p>`,
      task: 'Leave the mode at 1 along and 0 across, and walk to where you hear (almost) nothing of it: under 5 percent.',
      check: s => s.n[0] !== 1 || s.n[1] !== 0 ? 'Set along to 1 and across to 0 again.' : s.here < 0.05 ? true : `At x = ${s.x} m you still get ${(s.here * 100).toFixed(0)} percent. Look for the dark band.`,
      hints: ['Half a wave has its silent spot in the middle.'], solution: { along: 1, across: 0, x: 3, y: 1 } },
    { say: `<p>One half wave in L metres means λ = 2L, so f = c / (2L). For n halves: n times that. A mode may also run over two or three directions at once, and then the parts combine like the sides of a right angle:</p>
        <p><code>f = c/2 * sqrt((nx/Lx)² + (ny/Ly)² + (nz/Lz)²)</code></p><p>The n's are whole numbers, 0 meaning "nothing happens in this direction".</p>`,
      task: 'Write <code>modeHz(n, room)</code>. Both are lists of three.',
      code: `// n: [1, 0, 0]   room: [6, 4.2, 2.7] metres
function modeHz(n, room) {
  let sum = 0
  for (let i = 0; i < 3; i++) sum += n[i] / room[i]
  return 343 / 2 * sum
}

let room = [6, 4.2, 2.7]
print('along:', modeHz([1, 0, 0], room))
print('across:', modeHz([0, 1, 0], room))
print('both:', modeHz([1, 1, 0], room))
`,
      check: fn('modeHz', A.modeHz, [[[1, 0, 0], [6, 4.2, 2.7]], [[1, 1, 0], [6, 4.2, 2.7]], [[2, 1, 3], [5, 4, 3]]], 'Square each part before adding, then take the root.', 0.003),
      hints: ['sum += (n[i] / room[i]) ** 2', 'return 343 / 2 * Math.sqrt(sum)'],
      solution: `// n: [1, 0, 0]   room: [6, 4.2, 2.7] metres
function modeHz(n, room) {
  let sum = 0
  for (let i = 0; i < 3; i++) sum += (n[i] / room[i]) ** 2
  return 343 / 2 * Math.sqrt(sum)
}

let room = [6, 4.2, 2.7]
print('along:', modeHz([1, 0, 0], room))
print('across:', modeHz([0, 1, 0], room))
print('both:', modeHz([1, 1, 0], room))
` },
    { say: `<p>Now all of them. Low down the notes are few, with gaps in between, and a bass line falls into them: one note booms, the next is gone. Higher up they crowd together and nobody hears them apart.</p>`,
      task: 'Finish <code>all(room, top)</code>: a sorted list of every mode up to <code>top</code> Hz. Leave out 0,0,0, which is no sound at all.',
      code: `function modeHz(n, room) {
  return 343 / 2 * Math.hypot(
    n[0] / room[0], n[1] / room[1], n[2] / room[2])
}

function all(room, top) {
  let out = []
  for (let x = 0; x <= 12; x++) {
    let f = modeHz([x, 0, 0], room)
    if (f <= top) out.push(f)
  }
  return out.sort((a, b) => a - b)
}

let f = all([6, 4.2, 2.7], 150)
print(f.length, 'modes, the first:', f.slice(0, 6))
chart('modes up to 150 Hz', 'Hz', 'how many so far')
plot(f, f.map((v, i) => i + 1), '', 'step')
`,
      check: fn('all', A.modes, [[[6, 4.2, 2.7], 100], [[5, 4, 3], 120], [[4, 4, 4], 90]], 'Three loops inside each other, and skip the one where x, y and z are all 0.', 0.003),
      hints: ['for x, for y, for z, each from 0 to 12.', 'if (x + y + z > 0 && f <= top) out.push(f)'],
      solution: `function modeHz(n, room) {
  return 343 / 2 * Math.hypot(
    n[0] / room[0], n[1] / room[1], n[2] / room[2])
}

function all(room, top) {
  let out = []
  for (let x = 0; x <= 12; x++)
    for (let y = 0; y <= 12; y++)
      for (let z = 0; z <= 12; z++) {
        let f = modeHz([x, y, z], room)
        if (x + y + z > 0 && f <= top) out.push(f)
      }
  return out.sort((a, b) => a - b)
}

let f = all([6, 4.2, 2.7], 150)
print(f.length, 'modes, the first:', f.slice(0, 6))
chart('modes up to 150 Hz', 'Hz', 'how many so far')
plot(f, f.map((v, i) => i + 1), '', 'step')
` },
    { say: `<p>How much of a mode you get depends on two places. At x metres from the wall its pressure is <code>cos(n π x / L)</code>: 1 at the wall, 0 in a silent spot. The same number says how well a loudspeaker standing there can <b>wake</b> the mode. So what you hear is one times the other.</p>
        <p>That gives a cheap cure for a boom: put the speaker, or the chair, in the silent spot of that mode.</p>`,
      task: 'Write <code>heard(n, L, sub, chair)</code> for one direction: how much of mode n reaches the chair, between 0 and 1. The map shows chairs from left to right and speakers from top to bottom.',
      code: `// L: length. sub, chair: metres from the same wall
function heard(n, L, sub, chair) {
  return 1
}

let rows = []
for (let sub = 0; sub <= 6; sub += 0.1) {
  let row = []
  for (let chair = 0; chair <= 6; chair += 0.1)
    row.push(heard(2, 6, sub, chair))
  rows.push(row)
}
map(rows, 'mode 2 of a 6 m room')
print('both at a wall:', heard(2, 6, 0, 0))
print('sub at 1.5 m:', heard(2, 6, 1.5, 0))
`,
      check: fn('heard', (n, L, s, c) => Math.abs(Math.cos(n * Math.PI * s / L) * Math.cos(n * Math.PI * c / L)), [[2, 6, 0, 0], [2, 6, 1.5, 0], [1, 5, 1, 4], [3, 6, 0.5, 5.2]], 'Two cosines multiplied, without the sign.'),
      hints: ['Math.cos(n * Math.PI * sub / L) for the speaker, the same for the chair.', 'Math.abs(a * b)'],
      solution: `// L: length. sub, chair: metres from the same wall
function heard(n, L, sub, chair) {
  let a = Math.cos(n * Math.PI * sub / L)
  let b = Math.cos(n * Math.PI * chair / L)
  return Math.abs(a * b)
}

let rows = []
for (let sub = 0; sub <= 6; sub += 0.1) {
  let row = []
  for (let chair = 0; chair <= 6; chair += 0.1)
    row.push(heard(2, 6, sub, chair))
  rows.push(row)
}
map(rows, 'mode 2 of a 6 m room')
print('both at a wall:', heard(2, 6, 0, 0))
print('sub at 1.5 m:', heard(2, 6, 1.5, 0))
` },
    { say: `<p>Up to where do you have to care? Manfred Schroeder gave a rule: above</p><p><code>fs = 2000 * sqrt(T / V)</code></p><p>so many modes overlap that the room behaves smoothly. <code>V</code> is the volume in cubic metres, <code>T</code> the reverberation time in seconds (next lesson). Below it, think in modes. Above it, think in rays and averages.</p>`,
      task: 'Write <code>border(T, V)</code> and compare a bedroom with a church.',
      code: `function border(T, V) {
  return 2000
}

print('bedroom, 0.4 s, 35 m3:', border(0.4, 35))
print('black box, 0.8 s, 900 m3:', border(0.8, 900))
print('church, 4 s, 12000 m3:', border(4, 12000))
`,
      check: fn('border', A.schroederHz, [[0.4, 35], [4, 12000]]),
      hints: ['return 2000 * Math.sqrt(T / V)'],
      solution: `function border(T, V) {
  return 2000 * Math.sqrt(T / V)
}

print('bedroom, 0.4 s, 35 m3:', border(0.4, 35))
print('black box, 0.8 s, 900 m3:', border(0.8, 900))
print('church, 4 s, 12000 m3:', border(4, 12000))
` },
    { say: `<p>The bedroom is a modal room up to over 200 Hz, the whole bass. The church stops being one at 37 Hz, below the lowest string of a bass guitar.</p>`,
      quiz: quiz('You may choose the shape of a listening room of about 70 m3. Which is the safest for the bass?', ['A cube, 4.1 m each way: simple and even', 'About 6.2 by 4.4 by 2.6 m', '8 by 4 by 2.2 m: each side twice the next, or nearly', 'A round plan, so that there are no parallel walls'], 1,
        'You want the modes spread out as evenly as they can be. Sides that aren’t simple multiples of each other put their notes in different places.',
        { 0: 'In a cube all three directions have the same notes. They pile up, with large gaps between.', 2: 'When 8 is twice 4, every mode over the 4 metres lands on one over the 8. The pile-up is back.', 3: 'A round room has modes too, and its wall gathers sound in the middle like a curved mirror.' }) },
  ],
};

export const reverb = {
  id: 'reverb', title: 'how long it lingers', minutes: 15, bench: 'air', blurb: 'reverberation time after Sabine and Eyring, where they fail, and the distance where the room takes over',
  steps: [
    { say: `<p>Clap in an empty hall. The sound runs into walls again and again and loses a little each time. The time it needs to fall by 60 dB is the <b>reverberation time</b>, T or RT60.</p>
        <p>Around 1900 Wallace Sabine carried seat cushions in and out of a lecture hall at night with a stopwatch, and found that only two things count: how large the room is, and how much it swallows.</p>
        <p><code>T = 0.161 * V / A</code></p><p><code>V</code>: volume in m³. <code>A</code>: <b>absorption</b>, counted in square metres of open window, since a window gives nothing back.</p>`,
      task: 'Write <code>sabine(V, A)</code>.',
      code: `function sabine(V, A) {
  return V / A
}

print('320 m3, 20 m2:', sabine(320, 20), 's')
print('twice the absorption:', sabine(320, 40), 's')
`,
      check: fn('sabine', A.sabine, [[320, 20], [5000, 400]], '', 0.005),
      hints: ['return 0.161 * V / A'],
      solution: `function sabine(V, A) {
  return 0.161 * V / A
}

print('320 m3, 20 m2:', sabine(320, 20), 's')
print('twice the absorption:', sabine(320, 40), 's')
` },
    { say: `<p>Each material swallows a part of what hits it: its <b>absorption coefficient</b> α (alpha), from 0 to 1. Ten square metres with α = 0.3 do the work of 3 m² of open window. Add this up over all surfaces.</p>
        <p>α depends on the frequency. A curtain does little at 125 Hz and a lot at 2000. So one room has several reverberation times.</p>`,
      task: 'Write <code>absorption(parts, band)</code>: the total A in one band. A part has an <code>area</code> and a list <code>a</code>, one α for each band.',
      code: `let bands = [125, 500, 2000]
let parts = [
  { area: 80, a: [0.02, 0.03, 0.04] },  // plaster
  { area: 80, a: [0.15, 0.1, 0.07] },   // wood floor
  { area: 60, a: [0.07, 0.49, 0.7] },   // curtain
]

// band is 0, 1 or 2: the place in the list a
function absorption(parts, band) {
  return 10
}

let T = [0, 1, 2].map(b =>
  0.161 * 320 / absorption(parts, b))
bars(bands, T, 'seconds in each band')
print(T)
`,
      check: fn('absorption', (p, b) => p.reduce((s, q) => s + q.area * q.a[b], 0), [[[{ area: 80, a: [0.02, 0.5] }, { area: 10, a: [1, 0.1] }], 0], [[{ area: 80, a: [0.02, 0.5] }, { area: 10, a: [1, 0.1] }], 1]], 'For each part: area times its α in this band.'),
      hints: ['Start with sum = 0 and loop over the parts.', 'sum += p.area * p.a[band]'],
      solution: `let bands = [125, 500, 2000]
let parts = [
  { area: 80, a: [0.02, 0.03, 0.04] },  // plaster
  { area: 80, a: [0.15, 0.1, 0.07] },   // wood floor
  { area: 60, a: [0.07, 0.49, 0.7] },   // curtain
]

// band is 0, 1 or 2: the place in the list a
function absorption(parts, band) {
  let sum = 0
  for (let p of parts) sum += p.area * p.a[band]
  return sum
}

let T = [0, 1, 2].map(b =>
  0.161 * 320 / absorption(parts, b))
bars(bands, T, 'seconds in each band')
print(T)
` },
    { say: `<p>Put the two together, the way you would for a real living room. It is 9 by 5 by 2.8 m with plasterboard, a wood floor and a lot of glass. A first try is a big rug, and 12 m² of 5 cm polyester wool on the wall behind the speakers.</p>
        <p>A piece you add also hides what was there. So the plasterboard shrinks by 12 m² and the floor by the size of the rug.</p>`,
      task: 'Fill <code>after</code> with four parts: wall and ceiling, floor, rug (10 m²) and wool (12 m²). The glass stays as it is. Compare the two sets of bars.',
      code: `let V = 9 * 5 * 2.8
// alpha at 125, 500 and 2000 Hz
let board = [0.25, 0.05, 0.06]
let wood = [0.15, 0.1, 0.06]
let glass = [0.1, 0.04, 0.03]
let rug = [0.05, 0.3, 0.6]
let wool = [0.4, 0.95, 0.95]

let before = [[108, board], [45, wood], [15, glass]]
let after = [[108, board], [45, wood], [15, glass]]

function times(parts) {
  return [0, 1, 2].map(b => {
    let A = 0
    for (let [area, a] of parts) A += area * a[b]
    return 0.161 * V / A
  })
}
bars([125, 500, 2000], times(before), 'before, seconds')
bars([125, 500, 2000], times(after), 'after, seconds')
print(times(before), times(after))
`,
      check: r => {
        if (!r.ok) return r.error; const p = r.vars.after; if (!Array.isArray(p)) return 'I can\'t find the list called after.';
        const area = p.reduce((s, q) => s + q[0], 0); if (Math.abs(area - 168) > 0.01) return `The surfaces add up to ${+area.toFixed(1)} m². The room has 168, before and after: what you add has to cover something.`;
        const g = r.call('times', p); if (g.error) return g.error; const want = [0.5627, 0.8706, 0.789];
        return same(g.value, want, 0.01) ? true : `I get ${fmt(g.value)} seconds and expected ${fmt(want)}. The wall loses 12 to the wool, the floor loses 10 to the rug.`;
      },
      hints: ['The wall becomes 96 m² and the floor 35.', 'Then add [10, rug] and [12, wool].'],
      solution: `let V = 9 * 5 * 2.8
// alpha at 125, 500 and 2000 Hz
let board = [0.25, 0.05, 0.06]
let wood = [0.15, 0.1, 0.06]
let glass = [0.1, 0.04, 0.03]
let rug = [0.05, 0.3, 0.6]
let wool = [0.4, 0.95, 0.95]

let before = [[108, board], [45, wood], [15, glass]]
let after = [[96, board], [35, wood], [15, glass],
  [10, rug], [12, wool]]

function times(parts) {
  return [0, 1, 2].map(b => {
    let A = 0
    for (let [area, a] of parts) A += area * a[b]
    return 0.161 * V / A
  })
}
bars([125, 500, 2000], times(before), 'before, seconds')
bars([125, 500, 2000], times(after), 'after, seconds')
print(times(before), times(after))
` },
    { say: `<p>Test the formula at its edge. Take away all the walls, α = 1 everywhere: nothing comes back, so T must be 0. Sabine's formula still gives a tail.</p>
        <p>Carl Eyring looked at the bounces one by one. Each leaves a part <code>1 - α</code>, so the decay is a repeated multiplication, and that brings in a logarithm:</p><p><code>T = 0.161 * V / (-S * ln(1 - α))</code></p><p><code>S</code> is the whole surface, α the average, and <code>ln</code> is <code>Math.log</code>.</p>`,
      task: 'Write <code>eyring(V, S, a)</code> and see where the two lines part.',
      code: `function sabine(V, S, a) {
  return 0.161 * V / (S * a)
}
function eyring(V, S, a) {
  return sabine(V, S, a)
}

let a = [], s = [], e = []
for (let k = 0.05; k < 0.96; k += 0.05) {
  a.push(k)
  s.push(sabine(320, 304, k))
  e.push(eyring(320, 304, k))
}
chart('a room of 320 m3', 'average alpha', 'seconds')
plot(a, s, 'Sabine')
plot(a, e, 'Eyring')
`,
      check: fn('eyring', A.eyring, [[320, 304, 0.5], [320, 304, 0.1], [1000, 600, 0.9]], 'The logarithm of a number below 1 is negative; the minus in front turns it round.'),
      hints: ['-S * Math.log(1 - a) takes the place of S * a.'],
      solution: `function sabine(V, S, a) {
  return 0.161 * V / (S * a)
}
function eyring(V, S, a) {
  return 0.161 * V / (-S * Math.log(1 - a))
}

let a = [], s = [], e = []
for (let k = 0.05; k < 0.96; k += 0.05) {
  a.push(k)
  s.push(sabine(320, 304, k))
  e.push(eyring(320, 304, k))
}
chart('a room of 320 m3', 'average alpha', 'seconds')
plot(a, s, 'Sabine')
plot(a, e, 'Eyring')
` },
    { say: `<p>The sound straight from a speaker gets weaker as you walk away. The sound of the room is about equally strong everywhere. Where the two are equal is the <b>critical distance</b>:</p>
        <p><code>rc = 0.057 * sqrt(Q * V / T)</code></p><p><code>Q</code> says how much a speaker aims: 1 for all round, 10 or more for a horn. Beyond this distance you listen to the room more than to the speaker.</p>`,
      task: 'This one says that a longer reverberation lets you sit further away. That can\'t be right. Repair it.',
      code: `function critical(Q, V, T) {
  return 0.057 * Math.sqrt(Q * V * T)
}

print('a dry studio:', critical(3, 70, 0.3), 'm')
print('a church:', critical(3, 12000, 5), 'm')
print('a church, with a horn:', critical(20, 12000, 5), 'm')
`,
      check: fn('critical', (Q, V, T) => A.criticalDistance(V, T, Q), [[3, 70, 0.3], [20, 12000, 5]], 'More T should bring it closer.'),
      hints: ['T belongs under the line.'],
      solution: `function critical(Q, V, T) {
  return 0.057 * Math.sqrt(Q * V / T)
}

print('a dry studio:', critical(3, 70, 0.3), 'm')
print('a church:', critical(3, 12000, 5), 'm')
print('a church, with a horn:', critical(20, 12000, 5), 'm')
` },
    { say: `<p>In that church you are in the room's sound after about five metres. More volume doesn't help: the room gets louder by as much. Aim, or come closer.</p>
        <p>Both formulas assume that sound arrives from all sides in equal parts, a <b>diffuse</b> field.</p>`,
      quiz: quiz('For which of these is the calculated T the most trustworthy?', ['A 35 m3 bedroom at 50 Hz', 'A long corridor with a carpet and bare walls', 'A hall of 2000 m3 with furniture and scattered soft surfaces, at 1000 Hz', 'A bare concrete room with all the absorption on the ceiling'], 2,
        'Large next to the wave, irregular, and with its absorption spread out: there the average is close to the truth. In the others you measure, or simulate.',
        { 0: 'Far below the border of 2000 * sqrt(T / V). There are only a few modes, each with its own decay.', 1: 'In a corridor the sound along it lives much longer than the sound across it. One number can’t say that.', 3: 'Sound that goes back and forth between the bare walls hardly meets the ceiling, so it rings on longer than the formula says.' }) },
  ],
};

export const early = {
  id: 'early', title: 'the first echoes', minutes: 14, bench: 'air', blurb: 'mirrors in the walls, how late and how loud, and where to hang the panel',
  steps: [
    { pic: 'bounce', start: { x: 0.6, y: 2.1 },
      say: `<p>Before the lingering there are a few separate echoes, one from each wall. They decide much of what a small room sounds like. Orange goes straight to you, blue goes by way of a wall. The line below shows when each one arrives and how strong it is.</p>
        <p>An echo within a couple of milliseconds colours the sound: it makes a comb. After about 5 ms it adds width more than colour.</p>`,
      task: 'Stay at least 2 m away from the chair and place the speaker so that the first echo is at least 5 ms late.',
      check: s => s.away < 2 ? `You are ${s.away.toFixed(1)} m from the chair; keep 2 m or more.` : s.late >= 5 ? true : `The first echo comes after ${s.late.toFixed(1)} ms. Which wall is closest to the speaker, or to the straight line?`,
      hints: ['Keep it away from every wall, so towards the middle.', 'Watch the shortest blue line. It is often the wall near the chair.'], solution: { x: 2.8, y: 2.8 } },
    { say: `<p>To find the length of a path with a bounce, use a mirror. Put a copy of the speaker as far behind the wall as the real one is in front. The way from the copy to the ear, straight through the wall, is exactly as long as the way with the bounce. This copy is an <b>image source</b>.</p>
        <p>For a wall along y = 0, a speaker at <code>[x, y]</code> has its image at <code>[x, -y]</code>.</p>`,
      task: 'Write <code>late(src, ear)</code>: how many ms after the direct sound the echo of the wall y = 0 arrives. <code>dist</code> is there for you.',
      code: `function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function late(src, ear) {
  let image = src
  return (dist(image, ear) - dist(src, ear)) / 343 * 1000
}

print(late([1, 1], [4, 1.5]), 'ms')
plan([6, 4], [[1, 1, 'speaker'], [4, 1.5, 'you']],
  [[[1, 1], [4, 1.5]]])
`,
      check: fn('late', (s, e) => (A.dist([s[0], -s[1]], e) - A.dist(s, e)) / 0.343, [[[1, 1], [4, 1.5]], [[2, 3], [5, 0.5]]], 'Only the y of the speaker changes sign.'),
      hints: ['let image = [src[0], -src[1]]'],
      solution: `function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

function late(src, ear) {
  let image = [src[0], -src[1]]
  return (dist(image, ear) - dist(src, ear)) / 343 * 1000
}

print(late([1, 1], [4, 1.5]), 'ms')
plan([6, 4], [[1, 1, 'speaker'], [4, 1.5, 'you']],
  [[[1, 1], [4, 1.5]]])
` },
    { say: `<p>The echo is weaker for two reasons. Its path is longer, and the wall keeps a part α of the power. In dB, next to the direct sound:</p>
        <p><code>20 * log10(direct / echo) + 10 * log10(1 - α)</code></p><p>with the lengths of the two paths. Length is about pressure, so 20. α is about power, so 10.</p>`,
      task: 'Write <code>echoDb(direct, echo, a)</code>.',
      code: `function echoDb(direct, echo, a) {
  return 0
}

print('bare wall:', echoDb(3, 4, 0.05))
print('with a thick panel:', echoDb(3, 4, 0.9))
`,
      check: fn('echoDb', (d, e, a) => 20 * Math.log10(d / e) + 10 * Math.log10(1 - a), [[3, 4, 0.05], [3, 4, 0.9], [2, 8, 0.5]], 'The echo is always weaker, so below zero.'),
      hints: ['Two terms added. Copy them from the text and keep the 20 and the 10 in place.'],
      solution: `function echoDb(direct, echo, a) {
  return 20 * Math.log10(direct / echo)
    + 10 * Math.log10(1 - a)
}

print('bare wall:', echoDb(3, 4, 0.05))
print('with a thick panel:', echoDb(3, 4, 0.9))
` },
    { say: `<p>One panel is enough for one echo, if it hangs in the right spot: where the line from the image to the ear crosses the wall. By hand you find it with a mirror. A friend slides it along the wall, and where you see the speaker from your chair, that is it.</p>`,
      task: 'Somebody put the panel halfway between the speaker and the chair. That only works when both are equally far from the wall. Repair <code>spot(src, ear)</code>, which gives the x along the wall y = 0.',
      code: `function spot(src, ear) {
  return (src[0] + ear[0]) / 2
}

let src = [1, 0.8], ear = [4.5, 2.4]
let x = spot(src, ear)
print('hang it at', x, 'm')
plan([6, 4], [[...src, 'speaker'], [...ear, 'you'],
  [x, 0, 'panel']], [[src, [x, 0], ear]])
`,
      check: fn('spot', (s, e) => s[0] + (e[0] - s[0]) * s[1] / (s[1] + e[1]), [[[1, 0.8], [4.5, 2.4]], [[0, 1], [3, 1]], [[5, 3], [1, 1]]], 'The angle in and the angle out are equal, so the one closer to the wall is also closer to the spot.'),
      hints: ['The line starts src[1] behind the wall and has src[1] + ear[1] to go in total.', 'let part = src[1] / (src[1] + ear[1])', 'return src[0] + (ear[0] - src[0]) * part'],
      solution: `function spot(src, ear) {
  let part = src[1] / (src[1] + ear[1])
  return src[0] + (ear[0] - src[0]) * part
}

let src = [1, 0.8], ear = [4.5, 2.4]
let x = spot(src, ear)
print('hang it at', x, 'm')
plan([6, 4], [[...src, 'speaker'], [...ear, 'you'],
  [x, 0, 'panel']], [[src, [x, 0], ear]])
` },
    { say: `<p>Clap between two bare walls that face each other and you may hear a rattle or a zing: the clap going back and forth. This is a <b>flutter echo</b>. At one spot in the middle it passes every L / c seconds.</p>`,
      quiz: quiz('A gallery has two bare parallel walls, 5 m apart, and rattles when you clap. You can treat one square metre for every three of wall. What works best?', ['Cover the top third of both walls, out of reach', 'Spread the panels over both walls at ear height, so that each bare patch faces a panel', 'Put all of it on the ceiling', 'Paint the walls with a thick textured paint'], 1,
        'A flutter needs two bare patches that see each other. When every bare patch looks at a soft one, the echo loses strength at each return, and you need only half of the wall.',
        { 0: 'The clap goes back and forth at the height of the hands, below the panels.', 2: 'The sound that goes between the walls doesn’t meet the ceiling.', 3: 'Texture of a millimetre or two is nothing for waves of centimetres and longer.' }) },
  ],
};

export const soak = {
  id: 'soak', title: 'soft, hollow and rough', minutes: 17, bench: 'air', blurb: 'how thick is thick enough, how many panels, resonators, and surfaces that scatter',
  steps: [
    { say: `<p>Mineral wool works by friction: air that moves in and out between the fibres turns into a trace of heat. At the wall itself the air stands still, and it moves most a quarter of a wave away.</p>
        <p>So a panel begins to work well for waves up to four times as long as the distance from the wall to its front. Air behind it counts too. 5 cm of wool with 5 cm of air behind it does nearly as well as 10 cm of wool.</p>`,
      task: 'Write <code>from(thick, gap)</code>: the frequency above which it works well. Both are in centimetres.',
      code: `function from(thick, gap) {
  return 343 / (4 * thick)
}

print('carpet, 1 cm:', from(1, 0), 'Hz')
print('5 cm on the wall:', from(5, 0), 'Hz')
print('5 cm, 15 cm away:', from(5, 15), 'Hz')
print('50 cm deep:', from(50, 0), 'Hz')
`,
      check: fn('from', (t, g) => 343 / (4 * (t + g) / 100), [[5, 0], [5, 15], [50, 0]], 'Centimetres to metres first, and the gap belongs to the distance.'),
      hints: ['let d = (thick + gap) / 100', 'return 343 / (4 * d)'],
      solution: `function from(thick, gap) {
  let d = (thick + gap) / 100
  return 343 / (4 * d)
}

print('carpet, 1 cm:', from(1, 0), 'Hz')
print('5 cm on the wall:', from(5, 0), 'Hz')
print('5 cm, 15 cm away:', from(5, 15), 'Hz')
print('50 cm deep:', from(50, 0), 'Hz')
` },
    { say: `<p>How many panels for a room? Go through Sabine backwards. The absorption you have is <code>0.161 * V / now</code>, the absorption you want is <code>0.161 * V / goal</code>. The panels supply the difference.</p>`,
      task: 'This count comes out too low. A panel also <b>covers</b> a piece of wall that was swallowing something already. Repair <code>area</code>.',
      code: `// V in m3, now and goal in seconds,
// wall and panel: alpha of the bare wall and the panel
function area(V, now, goal, wall, panel) {
  let need = 0.161 * V / goal - 0.161 * V / now
  return need / panel
}

print(area(320, 2.4, 1.0, 0.1, 0.8), 'm2 of panels')
`,
      check: fn('area', (V, n, g, w, p) => (0.161 * V / g - 0.161 * V / n) / (p - w), [[320, 2.4, 1, 0.1, 0.8], [900, 3, 1.2, 0.3, 0.9]], 'What one square metre adds is the new α minus the old one.'),
      hints: ['return need / (panel - wall)'],
      solution: `// V in m3, now and goal in seconds,
// wall and panel: alpha of the bare wall and the panel
function area(V, now, goal, wall, panel) {
  let need = 0.161 * V / goal - 0.161 * V / now
  return need / (panel - wall)
}

print(area(320, 2.4, 1.0, 0.1, 0.8), 'm2 of panels')
` },
    { say: `<p>For one low boom half a metre of wool is a lot of room to give away. A bottle does it smaller. The plug of air in the neck is a weight, the air in the belly a spring, and together they swing at one note:</p>
        <p><code>f = c / (2π) * sqrt(S / (V * l))</code></p><p><code>S</code> is the opening in m², <code>V</code> the belly in m³, and <code>l</code> the length of the neck. The plug sticks out a little at both ends, so add 1.7 times the radius to the neck. This is a <b>Helmholtz resonator</b>. With some wool in it, it swallows sound around that note.</p>`,
      task: 'Write <code>bottle(r, neck, V)</code>, with r and neck in metres and V in m³. Then try to get near the first mode of the 6 m room, 28.6 Hz.',
      code: `function bottle(r, neck, V) {
  let S = Math.PI * r * r
  let l = neck
  return 343 / (2 * Math.PI) * Math.sqrt(S / (V * l))
}

// a beer bottle
print(bottle(0.009, 0.06, 0.00033), 'Hz')
// a box of 100 litres with a pipe
print(bottle(0.04, 0.1, 0.1), 'Hz')
`,
      check: fn('bottle', (r, n, V) => 343 / A.TAU * Math.sqrt(Math.PI * r * r / (V * (n + 1.7 * r))), [[0.009, 0.06, 0.00033], [0.04, 0.1, 0.1]], 'The neck still has its bare length.', 0.005),
      hints: ['let l = neck + 1.7 * r'],
      solution: `function bottle(r, neck, V) {
  let S = Math.PI * r * r
  let l = neck + 1.7 * r
  return 343 / (2 * Math.PI) * Math.sqrt(S / (V * l))
}

// a beer bottle
print(bottle(0.009, 0.06, 0.00033), 'Hz')
// a box of 100 litres with a pipe
print(bottle(0.04, 0.1, 0.1), 'Hz')
` },
    { say: `<p>Sometimes you want an echo to disappear as an echo, without losing its energy. A surface with wells of different depths sends each strip of the wave back at another moment, so it leaves in many directions. This is a <b>diffuser</b>.</p>
        <p>Schroeder found depths in number theory. Take a prime number N, and for well n the remainder of n² after dividing by N (<code>n * n % N</code>). For N = 7: 0 1 4 2 2 4 1. Multiply each by λ / (2N), where λ is the longest wave it should handle.</p>`,
      task: 'Write <code>wells(N, f)</code>: the depths in metres for a lowest frequency f.',
      code: `function wells(N, f) {
  let out = []
  for (let n = 0; n < N; n++) out.push(0)
  return out
}

let d = wells(7, 600)
print(d)
bars(d.map((v, i) => i), d, 'depth of each well, m')
`,
      check: fn('wells', (N, f) => A.diffuser(N).map(v => v * 343 / f / (2 * N)), [[7, 600], [11, 1000]], 'λ = 343 / f, and each step is λ / (2N).'),
      hints: ['let step = 343 / f / (2 * N)', 'out.push(n * n % N * step)'],
      solution: `function wells(N, f) {
  let out = []
  let step = 343 / f / (2 * N)
  for (let n = 0; n < N; n++) out.push(n * n % N * step)
  return out
}

let d = wells(7, 600)
print(d)
bars(d.map((v, i) => i), d, 'depth of each well, m')
` },
    { say: `<p>So there are three tools: friction for everything above a border, a resonator for one low note, and a rough surface to spread what you want to keep.</p>`,
      quiz: quiz('A small rehearsal room, 3 by 4 m, booms at the low end and sounds dull at the top. The walls are full of 3 cm foam. What do you advise?', ['More foam, for the boom', 'Take part of the foam away, and build a few deep absorbers in the corners', 'Diffusers on all the walls, 40 cm deep', 'Turn the treble up on the amplifier'], 1,
        'The foam works from about 2900 Hz fully, and somewhat below, so it ate the top and left the bass. Deep absorbers in corners work where every mode has its pressure peak and there is depth to spare.',
        { 0: 'The boom has waves of several metres. 3 cm of foam doesn’t meet moving air there, however much you hang.', 2: 'In a room of 3 m you sit too close for them to work, and they eat the floor space. They don’t take away a boom either.', 3: 'This changes what goes into the room, while the lingering of the bass stays.' }) },
    { say: `<p>There is a fourth tool, and it has a plug: an <b>active absorber</b>. A closed box with a loudspeaker stands in a corner, with a small microphone right in front of the cone. When the pressure rises, the amplifier pulls the cone back a little. For low notes the corner now behaves like a hole in the wall.</p>
        <p>Nelson Pass wrote about the idea in 1988, and rstaudio.de (see the links) shows a home-made one with a 30 cm driver, 100 watts and a small sound processor that is tuned at the listening seat. Tuned wrongly, the loop of microphone and speaker howls, so begin quietly.</p>
        <p>What does it bring? A mode that rings for <code>T</code> seconds is <code>2.2 / T</code> Hz wide. An absorber makes it wider, and a wider mode rings shorter.</p>`,
      task: 'Write <code>rings(T, extra)</code>: how long the mode rings once the absorber has added <code>extra</code> Hz to its width.',
      code: `function rings(T, extra) {
  let width = 2.2 / T
  return 2.2 / width
}

for (let extra of [0, 1, 3, 6])
  print(extra, 'Hz wider:', rings(1.1, extra), 's')
`,
      check: fn('rings', (T, e) => 2.2 / (2.2 / T + e), [[1.1, 3], [0.8, 1]], 'Add the extra width first, then turn it back into seconds.'),
      hints: ['return 2.2 / (width + extra)'],
      solution: `function rings(T, extra) {
  let width = 2.2 / T
  return 2.2 / (width + extra)
}

for (let extra of [0, 1, 3, 6])
  print(extra, 'Hz wider:', rings(1.1, extra), 's')
` },
  ],
};

export const quiet = {
  id: 'quiet', title: 'keeping it out', minutes: 14, bench: 'air', blurb: 'weight, leaks and double walls: isolation is a different job from absorption',
  steps: [
    { say: `<p>To keep sound from passing through a wall, the wall must be hard to move. That takes <b>weight</b>. A single wall lets through less when it is heavier and when the tone is higher:</p>
        <p><code>R = 20 * log10(m * f) - 47</code></p><p><code>R</code> is how many dB are lost on the way through, <code>m</code> the weight of one square metre in kg. Foam weighs nothing, so foam stops nothing. That is a different job from soaking up echoes.</p>
        <p class="note">This <b>mass law</b> is a first guess. Real walls do worse near a frequency where they bend along with the wave.</p>`,
      task: 'Write <code>loss(m, f)</code>.',
      code: `function loss(m, f) {
  return m
}

print('plasterboard 10 kg, 500 Hz:', loss(10, 500))
print('twice as heavy:', loss(20, 500))
print('concrete 460 kg, 500 Hz:', loss(460, 500))
print('concrete, 63 Hz:', loss(460, 63))
`,
      check: fn('loss', A.massLaw, [[10, 500], [460, 63]], 'Doubling the weight should add 6 dB.', 0.003),
      hints: ['return 20 * Math.log10(m * f) - 47'],
      solution: `function loss(m, f) {
  return 20 * Math.log10(m * f) - 47
}

print('plasterboard 10 kg, 500 Hz:', loss(10, 500))
print('twice as heavy:', loss(20, 500))
print('concrete 460 kg, 500 Hz:', loss(460, 500))
print('concrete, 63 Hz:', loss(460, 63))
` },
    { say: `<p>Now the gap under the door. A part with loss R lets a share <code>10 ** (-R / 10)</code> of the power through. An open gap has R = 0, so all of it. For a wall of several parts: add area times share, divide by the whole area, and go back to dB.</p>`,
      task: 'Write <code>whole(parts)</code>. A part is <code>[area, R]</code>.',
      code: `function whole(parts) {
  let area = 0, through = 0
  for (let [S, R] of parts) {
    area += S
    through += S * R
  }
  return through / area
}

print('wall alone:', whole([[10, 50]]))
print('with a door:', whole([[8, 50], [2, 30]]))
print('and a 1 cm gap:',
  whole([[8, 50], [2, 30], [0.009, 0]]))
`,
      check: fn('whole', A.mixTL, [[[[10, 50]]], [[[8, 50], [2, 30], [0.009, 0]]], [[[5, 40], [5, 20]]]], 'Average what comes through, not the dB.', 0.004),
      hints: ['through += S * 10 ** (-R / 10)', 'return -10 * Math.log10(through / area)'],
      solution: `function whole(parts) {
  let area = 0, through = 0
  for (let [S, R] of parts) {
    area += S
    through += S * 10 ** (-R / 10)
  }
  return -10 * Math.log10(through / area)
}

print('wall alone:', whole([[10, 50]]))
print('with a door:', whole([[8, 50], [2, 30]]))
print('and a 1 cm gap:',
  whole([[8, 50], [2, 30], [0.009, 0]]))
` },
    { say: `<p>Two light walls with air between them can beat a heavy one, because the sound has to start afresh in the second. But the two are weights with a spring of air between, so there is one note where they swing together and let it through:</p>
        <p><code>f = 60 * sqrt((m1 + m2) / (m1 * m2 * d))</code></p><p>m1 and m2 are in kg per m², <code>d</code> is the gap in <b>metres</b>. The double wall helps from about one and a half times that note upward. Below it, it is no better than one wall of the same weight.</p>`,
      task: 'This says that a plasterboard wall with a 10 cm gap resonates at under 3 Hz. Find out why and repair <code>resonance(m1, m2, mm)</code>, which takes the gap in millimetres.',
      code: `function resonance(m1, m2, mm) {
  let d = mm
  return 60 * Math.sqrt((m1 + m2) / (m1 * m2 * d))
}

print('10 + 10 kg, 100 mm:', resonance(10, 10, 100), 'Hz')
print('10 + 10 kg, 10 mm:', resonance(10, 10, 10), 'Hz')
print('25 + 25 kg, 200 mm:', resonance(25, 25, 200), 'Hz')
`,
      check: fn('resonance', (a, b, mm) => A.doubleWallHz(a, b, mm / 1000), [[10, 10, 100], [25, 25, 200], [10, 30, 50]], 'The formula wants metres.'),
      hints: ['let d = mm / 1000'],
      solution: `function resonance(m1, m2, mm) {
  let d = mm / 1000
  return 60 * Math.sqrt((m1 + m2) / (m1 * m2 * d))
}

print('10 + 10 kg, 100 mm:', resonance(10, 10, 100), 'Hz')
print('10 + 10 kg, 10 mm:', resonance(10, 10, 10), 'Hz')
print('25 + 25 kg, 200 mm:', resonance(25, 25, 200), 'Hz')
` },
    { say: `<p>For quiet music the room itself has to be quiet. A listening room should stay around 25 to 30 dBA with nobody in it. Every source of noise uses up some of that. So you can ask what is left for the ventilation.</p>`,
      task: 'Write <code>room(goal, others)</code>: how many dB the ventilation may make, so that everything together is exactly <code>goal</code>. When the others are already over it, give back <code>null</code>.',
      code: `function room(goal, others) {
  return goal
}

print('left:', room(30, [24, 25]))
print('no room left:', room(30, [31, 20]))
`,
      check: fn('room', (g, o) => { const p = 10 ** (g / 10) - o.reduce((s, L) => s + 10 ** (L / 10), 0); return p > 0 ? 10 * Math.log10(p) : null; }, [[30, [24, 25]], [30, [31, 20]], [40, [30]]], 'Powers can be subtracted, decibels can\'t.', 0.004),
      hints: ['let left = 10 ** (goal / 10), then take off 10 ** (L / 10) for each of the others.', 'if (left <= 0) return null'],
      solution: `function room(goal, others) {
  let left = 10 ** (goal / 10)
  for (let L of others) left -= 10 ** (L / 10)
  if (left <= 0) return null
  return 10 * Math.log10(left)
}

print('left:', room(30, [24, 25]))
print('no room left:', room(30, [31, 20]))
` },
    { say: `<p>On a floor plan all of this is cheaper than in a wall. A store, a corridor or a cupboard between two rooms gives you two walls and a wide gap.</p>`,
      quiz: quiz('You draw a building with a listening room and a room for the ventilation machines. Where do the machines go?', ['Right next to it, with foam on the shared wall', 'On the roof just above, on the same concrete slab', 'On the far side of a store room, on springs, with wide slow ducts', 'Anywhere, as long as the door is heavy'], 2,
        'Distance, two walls, and springs against the shaking that runs through the building itself. Slow air in wide ducts makes little hiss.',
        { 0: 'Foam soaks up echoes in the machine room and lets the rest through. It has no weight.', 1: 'Shaking travels very well through concrete and comes out of the ceiling as sound.', 3: 'The door is one path. Floor, wall and duct are three more, and the weakest one decides.' }) },
  ],
};

export const roomLessons = [modes, reverb, early, soak, quiet];
