// Chapter 3, first half: how sources aim. A cone, a baffle, a row, subwoofers; then waves on a grid.
import * as A from './air.js';
import { fn, held, all, quiz, same } from './checks.js';

const J1 = A.J1, k0 = A.TAU / A.C;
export const polar = {
  id: 'polar', title: 'where a cone aims', minutes: 15, bench: 'air', chapter: 'going deep', chapterNote: 'directivity, arrays, simulation, measuring, one room for one evening',
  blurb: 'size against wavelength: the number ka, polar plots, and where a loudspeaker narrows',
  steps: [
    { pic: 'cone', start: { hz: 500, cm: 30 },
      say: `<p>A cone much smaller than the wave sends it everywhere, like a stone dropped in a pond. A cone larger than the wave behaves like many small sources side by side. Straight ahead they agree. To the side their paths differ, and they cancel.</p>
        <p>This half circle is a <b>polar plot</b>: for each direction, the distance from the middle shows the level. The bright ring is 6 dB below the loudest. The angle between the two places where the curve crosses it is the <b>coverage</b>.</p>`,
      task: 'Keep the 30 cm cone. Find a frequency where its loud part is between 80 and 100 degrees wide.',
      check: s => s.cm !== 30 ? 'Put the cone back to 30 cm.' : s.width >= 80 && s.width <= 100 ? true : `At ${s.hz} Hz it is ${s.width.toFixed(0)} degrees wide. ${s.width > 100 ? 'Shorter waves make it narrower.' : 'Longer waves make it wider.'}`,
      hints: ['A little above 1000 Hz.'], solution: { hz: 1200, cm: 30 } },
    { say: `<p>Only the ratio of size to wave counts. The usual way to write it is <code>ka</code>: the way around the cone, divided by the wavelength.</p>
        <p><code>ka = 2π * a / λ = 2π * f * a / c</code></p><p>with <code>a</code> the <b>radius</b> in metres. Below ka = 1 a cone spreads evenly, by ka = 3 it clearly aims.</p>`,
      task: 'This gives numbers twice too big. Repair <code>ka(f, cm)</code>, where <code>cm</code> is the full width of the cone, as people say it.',
      code: `function ka(f, cm) {
  let a = cm / 100
  return 2 * Math.PI * f * a / 343
}

for (let cm of [46, 30, 13, 2.5])
  print(cm, 'cm at 1000 Hz: ka =', ka(1000, cm))
`,
      check: fn('ka', (f, cm) => A.ka(f, cm / 200), [[1000, 30], [364, 30], [5000, 2.5]], 'What is a, and what do you have?'),
      hints: ['The radius is half the width: cm / 200.'],
      solution: `function ka(f, cm) {
  let a = cm / 200
  return 2 * Math.PI * f * a / 343
}

for (let cm of [46, 30, 13, 2.5])
  print(cm, 'cm at 1000 Hz: ka =', ka(1000, cm))
` },
    { say: `<p>Add up all the little sources on a flat round plate, and out comes a known curve. <code>J1</code> is a <b>Bessel function</b>, a relative of the sine that turns up wherever things are round. It is here ready for use:</p>
        <p><code>x = ka * sin(angle)</code>, strength = <code>|2 * J1(x) / x|</code></p><p>Straight ahead x is 0, and 0 divided by 0 is no number. The strength there is 1.</p>`,
      task: 'Write <code>strength(ka, deg)</code>, straight ahead included. <code>Math.sin</code> wants radians: degrees times π / 180.',
      code: `function strength(ka, deg) {
  let x = 1
  return Math.abs(2 * J1(x) / x)
}

for (let k of [1, 3, 8]) {
  let deg = [], dB = []
  for (let d = -90; d <= 90; d += 2) {
    deg.push(d)
    dB.push(20 * Math.log10(strength(k, d) + 0.001))
  }
  polar(deg, dB, 'ka ' + k)
}
print('30 degrees off, ka 3:', strength(3, 30))
`,
      check: fn('strength', A.piston, [[3, 30], [3, 0], [8, 60], [1, 90]], 'Straight ahead must be exactly 1.'),
      hints: ['let x = ka * Math.sin(deg * Math.PI / 180)', 'if (Math.abs(x) < 1e-6) return 1'],
      solution: `function strength(ka, deg) {
  let x = ka * Math.sin(deg * Math.PI / 180)
  if (Math.abs(x) < 1e-6) return 1
  return Math.abs(2 * J1(x) / x)
}

for (let k of [1, 3, 8]) {
  let deg = [], dB = []
  for (let d = -90; d <= 90; d += 2) {
    deg.push(d)
    dB.push(20 * Math.log10(strength(k, d) + 0.001))
  }
  polar(deg, dB, 'ka ' + k)
}
print('30 degrees off, ka 3:', strength(3, 30))
` },
    { say: `<p>The curve falls to half (6 dB down) where x = 2.215. Turned around, that tells you up to which frequency a cone still reaches people at a given angle to the side:</p><p><code>ka * sin(angle) = 2.215</code></p>`,
      task: 'Write <code>highest(cm, deg)</code>: the frequency where a cone of cm wide is 6 dB down at deg to the side.',
      code: `function highest(cm, deg) {
  return 1000
}

for (let cm of [38, 20, 13, 2.5])
  print(cm, 'cm reaches 45 degrees up to',
    highest(cm, 45), 'Hz')
`,
      check: fn('highest', (cm, d) => 2.215 * 343 / (A.TAU * cm / 200 * Math.sin(d * Math.PI / 180)), [[38, 45], [2.5, 45], [20, 30]], 'Put 2πfa / c in place of ka and solve for f.'),
      hints: ['f = 2.215 * 343 / (2 * Math.PI * a * sin)'],
      solution: `function highest(cm, deg) {
  let a = cm / 200
  let s = Math.sin(deg * Math.PI / 180)
  return 2.215 * 343 / (2 * Math.PI * a * s)
}

for (let cm of [38, 20, 13, 2.5])
  print(cm, 'cm reaches 45 degrees up to',
    highest(cm, 45), 'Hz')
` },
    { say: `<p>This is a large part of why loudspeakers have more than one driver. How to split the work between them is in <b>speakers</b>.</p>`,
      quiz: quiz('A speaker hands over from a 38 cm cone to a small tweeter at 2500 Hz. Straight ahead it measures perfectly flat. How does it sound in a lively room?', ['Flat, since that is what it measures', 'Dull around 1000 to 2500 Hz: the room gets too little there, then plenty again above', 'Too loud in the bass, because of the large cone', 'The same in every chair'], 1,
        'Most of what you hear in a lively room is the total sent out in all directions. The big cone narrows before the hand-over and the small one starts wide again, so the room gets a dent.',
        { 0: 'That is the direct sound. The echoes are made of what leaves at other angles.', 2: 'Size doesn’t make it louder in itself, and the measurement was flat.', 3: 'Straight in front and 45 degrees to the side differ by much more than 6 dB just below 2500 Hz.' }) },
  ],
};

const wallSum = (f, ds) => { let re = 1, im = 0; for (const d of ds) { re += Math.cos(2 * k0 * f * d); im -= Math.sin(2 * k0 * f * d); } return 20 * Math.log10(Math.hypot(re, im)); };
export const baffle = {
  id: 'baffle', title: 'the wall around it', minutes: 16, bench: 'air', blurb: 'front and back of a cone, open baffles, the baffle step, and speakers near walls',
  steps: [
    { say: `<p>A bare driver pushes in front while it pulls behind. The two waves are each other's opposite, and at low notes the back one slips round and cancels the front. So people mount it in a board, a <b>baffle</b>, which makes the way round longer.</p>
        <p>A driver in an open board is a <b>dipole</b>: two opposite sources a distance <code>D</code> apart, the way round. Toward an angle the paths differ <code>D * cos(angle)</code>, and what remains is</p><p><code>2 * |sin(π * f * D * cos(angle) / c)|</code></p><p>where 1 is one source by itself.</p>`,
      task: 'Write <code>dipole(f, D, deg)</code> and look at the figure of eight. A number that ends in e-17 is as good as 0.',
      code: `function dipole(f, D, deg) {
  return 1
}

let deg = [], dB = []
for (let d = 0; d <= 360; d += 3) {
  deg.push(d)
  dB.push(20 * Math.log10(dipole(200, 0.4, d) + 0.001))
}
polar(deg, dB, '200 Hz')
print('front:', dipole(200, 0.4, 0))
print('side:', dipole(200, 0.4, 90))
`,
      check: fn('dipole', A.dipole, [[200, 0.4, 0], [200, 0.4, 90], [500, 0.3, 45]], 'To the side it is silent: both ways are equally long.'),
      hints: ['Math.cos(deg * Math.PI / 180) for the angle.', '2 * Math.abs(Math.sin(Math.PI * f * D * co / 343))'],
      solution: `function dipole(f, D, deg) {
  let co = Math.cos(deg * Math.PI / 180)
  return 2 * Math.abs(Math.sin(Math.PI * f * D * co / 343))
}

let deg = [], dB = []
for (let d = 0; d <= 360; d += 3) {
  deg.push(d)
  dB.push(20 * Math.log10(dipole(200, 0.4, d) + 0.001))
}
polar(deg, dB, '200 Hz')
print('front:', dipole(200, 0.4, 0))
print('side:', dipole(200, 0.4, 90))
` },
    { say: `<p>In front it is loudest where D is half a wave. Below that it loses 6 dB for every halving of the frequency, and at a full wave it vanishes. So a dipole for the bass needs a wide board, or a lot of cone and a lot of travel.</p>`,
      task: 'Write <code>boost(f, D)</code>: how many dB of lift a dipole needs in front at f to be as loud as at its peak. It is 0 at the peak and grows below it.',
      code: `function boost(f, D) {
  let now = 2 * Math.abs(Math.sin(Math.PI * f * D / 343))
  return now
}

let D = 0.4
print('the peak is at', 343 / (2 * D), 'Hz')
for (let f of [200, 100, 50, 25])
  print(f, 'Hz needs', boost(f, D), 'dB')
`,
      check: fn('boost', (f, D) => 20 * Math.log10(2 / A.dipole(f, D, 0)), [[200, 0.4], [50, 0.4], [100, 0.3]], 'At the peak the strength is 2. Compare with that, in dB.'),
      hints: ['return 20 * Math.log10(2 / now)'],
      solution: `function boost(f, D) {
  let now = 2 * Math.abs(Math.sin(Math.PI * f * D / 343))
  return 20 * Math.log10(2 / now)
}

let D = 0.4
print('the peak is at', 343 / (2 * D), 'Hz')
for (let f of [200, 100, 50, 25])
  print(f, 'Hz needs', boost(f, D), 'dB')
` },
    { say: `<p>A closed box has no back wave, yet its front still matters. High notes bounce off the front panel and all go forward. Low notes don't notice the panel and go round, so they fill the whole space and lose up to 6 dB in front. This slope is the <b>baffle step</b>. It is halfway (3 dB) near</p><p><code>f = 115 / width</code>, the width in metres.</p>`,
      task: 'Write <code>stepAt(cm)</code> for a width in centimetres.',
      code: `function stepAt(cm) {
  return 115 / cm
}

for (let cm of [15, 25, 50, 100])
  print(cm, 'cm wide:', stepAt(cm), 'Hz')
`,
      check: fn('stepAt', cm => 11500 / cm, [[25], [100]]), hints: ['The rule wants metres: cm / 100.'],
      solution: `function stepAt(cm) {
  return 115 / (cm / 100)
}

for (let cm of [15, 25, 50, 100])
  print(cm, 'cm wide:', stepAt(cm), 'Hz')
` },
    { say: `<p>Now the room's own walls. Low notes go all round, meet the floor, the wall behind and the wall beside, and come back <code>2 * d</code> later in the way. Each hard surface is one more copy of the speaker.</p>
        <p>Very low they all agree: a corner lifts the bass by many dB. Somewhat higher each surface makes a dip. If all distances are the same, the dips fall on one spot.</p>`,
      task: 'The author of this sum wrote the path to the wall, and forgot the way back. Repair <code>walls(f, ds)</code>. Then make <code>good</code> three distances between 0.3 and 1.5 m with no dip deeper than 7 dB between 30 and 300 Hz.',
      code: `// ds: distances to floor, back wall, side wall
function walls(f, ds) {
  let re = 1, im = 0
  for (let d of ds) {
    let turn = 2 * Math.PI * f * d / 343
    re += Math.cos(turn)
    im -= Math.sin(turn)
  }
  return 20 * Math.log10(Math.hypot(re, im))
}

let good = [0.8, 0.8, 0.8]

let f = [], y = []
for (let k = 30; k <= 300; k += 2) {
  f.push(k)
  y.push(walls(k, good))
}
chart('next to a speaker in the open', 'Hz', 'dB')
plot(f, y)
print('deepest:', Math.min(...y))
`,
      check: all(fn('walls', wallSum, [[60, [0.8, 0.5, 1]], [100, [0.4, 0.6, 1.1]]], 'There and back is 2 * d.'), r => {
        const g = r.vars.good; if (!Array.isArray(g) || g.length !== 3 || g.some(d => !(d >= 0.3 && d <= 1.5))) return 'good should be three distances between 0.3 and 1.5 m.';
        let low = 99, at = 0; for (let f = 30; f <= 300; f += 2) { const v = wallSum(f, g); if (v < low) { low = v; at = f; } }
        return low >= -7 ? true : `The deepest dip with these is ${low.toFixed(1)} dB, at ${at} Hz. Make the three distances differ more.`;
      }),
      hints: ['let turn = 2 * Math.PI * f * 2 * d / 343', 'Try one close, one twice as far, one in between.'], solution: '' },
    { say: `<p>A dipole near the wall behind it behaves the other way round. Its back wave starts out upside down, so a quarter wave from the wall it <b>helps</b>, and where a normal box gets its next lift the dipole gets a dip.</p>`,
      task: 'Write <code>dips(d, top)</code>: the frequencies up to <code>top</code> where the returning back wave cancels the front of a dipole d metres from the wall. There, <code>2 * d</code> is a whole number of waves.',
      code: `function dips(d, top) {
  let out = []
  return out
}

print('1 m from the wall:', dips(1, 1000))
print('0.5 m:', dips(0.5, 1000))
`,
      check: fn('dips', (d, top) => { const o = []; for (let n = 1; n * 171.5 / d <= top; n++) o.push(n * 171.5 / d); return o; }, [[1, 1000], [0.7, 900]], 'The first one is 343 / (2 * d); 0 Hz doesn\'t count.'),
      hints: ['One wave: f = 343 / (2 * d). Two waves: twice that.'],
      solution: `function dips(d, top) {
  let out = []
  let first = 343 / (2 * d)
  for (let f = first; f <= top; f += first) out.push(f)
  return out
}

print('1 m from the wall:', dips(1, 1000))
print('0.5 m:', dips(0.5, 1000))
` },
    { say: `<p>Moving a speaker costs nothing, and it changes the bass more than most things you can buy.</p>`,
      quiz: quiz('Large open-baffle speakers stand 1.2 m from a bare wall. The owner wants less slap from the room but likes how wide it all sounds. What is worth trying first?', ['Cover the wall behind them completely with thick wool', 'Soft panels where the side walls reflect, a rough surface behind, and moving the speakers', 'Close the backs with a box', 'Turn them to face each other'], 1,
        'A dipole gives as much to the rear as to the front, and that late, scattered part makes the width. Keep it but break it up, and take away the early reflections that come from the side.',
        { 0: 'This takes the slap away, and most of the width with it. It is a fair second experiment, with a part of the wall at a time.', 2: 'Then they aren’t dipoles any more, and a driver chosen for an open board rarely suits a box.', 3: 'The silent sides of the eight would point at the listener, and the fronts at each other.' }) },
  ],
};
baffle.steps[3].solution = baffle.steps[3].code.replace('f * d / 343', 'f * 2 * d / 343').replace('[0.8, 0.8, 0.8]', '[0.3, 0.6, 1.2]');

const gainOf = `function gain(f, s, delays, deg) {
  let re = 0, im = 0
  let sin = Math.sin(deg * Math.PI / 180)
  for (let i = 0; i < delays.length; i++) {
    let a = 2 * Math.PI * f * (i * s * sin / 343 - delays[i])
    re += Math.cos(a)
    im += Math.sin(a)
  }
  return Math.hypot(re, im) / delays.length
}
`;
const drawRow = `
let deg = [], dB = []
for (let d = -90; d <= 90; d++) {
  deg.push(d)
  dB.push(20 * Math.log10(0.001 +
    `;
export const arrays = {
  id: 'arrays', title: 'a row that aims', minutes: 18, bench: 'air', blurb: 'line arrays from the sum: beams, unwanted beams, and steering with delay',
  steps: [
    { pic: 'row', start: { hz: 1000, boxes: 8, cm: 40, ms: 0 },
      say: `<p>Put equal speakers in a row and play the same signal. Straight ahead they agree and make a beam. To the side they get out of step.</p>
        <p>Here is a trap. If the boxes are far enough apart, there is a second direction where each is exactly one wave behind its neighbour. There they agree again, and a beam appears that nobody asked for: a <b>grating lobe</b>.</p>`,
      task: 'Keep 1000 Hz and at least 6 boxes. Get rid of the two extra beams.',
      check: s => s.hz !== 1000 ? 'Put hz back to 1000.' : s.boxes < 6 ? 'Use at least 6 boxes.' : s.ms ? 'Leave the delay (ms) at 0 for now.' : s.peaks.length === 1 ? true : `There are still ${s.peaks.length} beams. How far apart are the boxes, next to a wave of 34 cm?`,
      hints: ['Closer together.'], solution: { hz: 1000, boxes: 8, cm: 17, ms: 0 } },
    { say: `<p>The sum behind it: box number i sits <code>i * s</code> metres along the row. Toward an angle its path is shorter by <code>i * s * sin(angle)</code>. Turn that into a part of a circle and add arrows.</p>
        <p>Each arrow has a sideways part (cos) and an upward part (sin). Add the two parts separately. The length of the total is how loud it gets. This works for any set of sources, in any place.</p>`,
      task: 'Finish <code>gain(f, s, n, deg)</code>: 1 when all n boxes agree.',
      code: `function gain(f, s, n, deg) {
  let re = 0, im = 0
  let sin = Math.sin(deg * Math.PI / 180)
  for (let i = 0; i < n; i++) {
    let a = 0
    re += Math.cos(a)
    im += Math.sin(a)
  }
  return Math.hypot(re, im) / n
}
${drawRow}gain(1000, 0.17, 8, d)))
}
polar(deg, dB, '8 boxes, 17 cm')
`,
      check: fn('gain', (f, s, n, d) => A.rowGain(f, s, Array(n).fill(0), d), [[1000, 0.17, 8, 20], [500, 0.3, 4, 60], [1000, 0.4, 8, 59], [800, 0.2, 5, 0]], 'The angle a is 2π * f * (path) / 343.'),
      hints: ['The path is i * s * sin.', 'let a = 2 * Math.PI * f * i * s * sin / 343'],
      solution: `function gain(f, s, n, deg) {
  let re = 0, im = 0
  let sin = Math.sin(deg * Math.PI / 180)
  for (let i = 0; i < n; i++) {
    let a = 2 * Math.PI * f * i * s * sin / 343
    re += Math.cos(a)
    im += Math.sin(a)
  }
  return Math.hypot(re, im) / n
}
${drawRow}gain(1000, 0.17, 8, d)))
}
polar(deg, dB, '8 boxes, 17 cm')
` },
    { say: `<p>To aim sideways without turning a box, let each speak a little later than its neighbour, by exactly the time its sound is ahead in the direction you want: <code>s * sin(angle) / 343</code> seconds.</p>
        <p>For an angle to the left the outcome is below zero. No box can play before the signal exists. But only the differences matter, so you may add the same amount to all.</p>`,
      task: 'Repair <code>steer(n, s, deg)</code> (a list of seconds): the smallest delay must always be 0.',
      code: gainOf + `
function steer(n, s, deg) {
  let out = []
  let one = s * Math.sin(deg * Math.PI / 180) / 343
  for (let i = 0; i < n; i++) out.push(i * one)
  return out
}

let delays = steer(8, 0.17, -30)
print(delays.map(d => d * 1000), 'ms')
${drawRow}gain(1000, 0.17, delays, d)))
}
polar(deg, dB, 'aimed at -30 degrees')
`,
      check: fn('steer', (n, s, d) => { const v = A.steer(n, s, d), m = Math.min(...v); return v.map(x => x - m); }, [[8, 0.17, -30], [8, 0.17, 30], [4, 0.5, -60]], 'Find the smallest and take it off every one.', 0.002),
      hints: ['let low = Math.min(...out)', 'return out.map(d => d - low)'], solution: '' },
    { say: `<p>Steering brings the extra beams in sooner. With the beam at an angle, the safe distance between the boxes is</p><p><code>s = λ / (1 + |sin(angle)|)</code></p>`,
      task: 'Write <code>spacing(f, deg)</code>, and see how small a row that steers high notes has to be built.',
      code: `function spacing(f, deg) {
  return 343 / f
}

for (let f of [500, 1000, 4000, 12000])
  print(f, 'Hz, 45 degrees:', spacing(f, 45) * 100, 'cm')
`,
      check: fn('spacing', (f, d) => 343 / f / (1 + Math.abs(Math.sin(d * Math.PI / 180))), [[1000, 0], [1000, 90], [4000, -45]], 'Left and right are the same case.'),
      hints: ['Divide by 1 + Math.abs(Math.sin(deg * Math.PI / 180)).'],
      solution: `function spacing(f, deg) {
  let s = Math.abs(Math.sin(deg * Math.PI / 180))
  return 343 / f / (1 + s)
}

for (let f of [500, 1000, 4000, 12000])
  print(f, 'Hz, 45 degrees:', spacing(f, 45) * 100, 'cm')
` },
    { pic: 'row', start: { hz: 1000, boxes: 8, cm: 40, ms: 0.1 },
      say: `<p>Now by hand. The white squares are the boxes, seen from above, and <b>ms</b> is how much later each one is than its left neighbour.</p>`,
      task: 'At 1000 Hz with at least 6 boxes: make one single beam that points 30 degrees to the right (28 to 32 is fine).',
      check: s => s.hz !== 1000 ? 'Put hz back to 1000.' : s.boxes < 6 ? 'Use at least 6 boxes.' : s.peaks.length !== 1 ? `That gives ${s.peaks.length} beams. The rule of the step before says under 23 cm.` : Math.abs(s.peaks[0] - 30) <= 2 ? true : `The beam points at ${s.peaks[0].toFixed(0)} degrees. More delay pushes it further right.`,
      hints: ['Choose the distance first: 17 cm.', 'Then the delay is 0.17 * sin(30°) / 343 = 0.00025 s.'], solution: { hz: 1000, boxes: 8, cm: 17, ms: 0.25 } },
    { say: `<p>A row stood upright is a <b>line array</b>. It throws narrowly up and down and widely left and right. The beam is roughly λ divided by the length of the row, so the same column that is a searchlight at 4000 Hz is an ordinary speaker at 80.</p>`,
      quiz: quiz('You have eight small speakers and a wide, low gallery with a hard ceiling. People sit from 2 to 15 metres. How do you set them up for a talk?', ['In a horizontal row over the stage, for more width', 'In one upright column, tilted or delayed a little downward', 'Spread out, two in each corner, all at the same time', 'All eight in one block, as close as possible, facing up'], 1,
        'The column stays off the ceiling and the floor and covers the width. The far seats lie in the middle of the beam, the near ones at its edge, so the level is more even too.',
        { 0: 'A horizontal row is narrow from left to right, just where you need width, and it splashes over ceiling and floor.', 2: 'Every seat would get four arrivals from four distances: combs, and speech that smears.', 3: 'Then the talk comes off the ceiling, for everyone.' }) },
  ],
};
arrays.steps[2].solution = arrays.steps[2].code.replace('  return out\n}\n\nlet delays', '  let low = Math.min(...out)\n  return out.map(d => d - low)\n}\n\nlet delays');

export const subs = {
  id: 'subs', title: 'more than one sub', minutes: 17, bench: 'air', blurb: 'coupling, the loud stripe in the middle, cardioid pairs, and subs against modes',
  steps: [
    { say: `<p>Bass waves are metres long, so two subs side by side are nearly one source, and give 6 dB more than one, everywhere. Pull them to both sides of a stage and that ends. In the middle they still agree. Off to the side there is an angle where they are half a wave apart: silence. That loud stripe in the middle is known as the <b>power alley</b>.</p>
        <p>The first silent angle is where <code>s * sin(angle) = λ / 2</code>.</p>`,
      task: 'Write <code>silent(f, s)</code> in degrees. When there is no such angle, because the subs are close enough, return <code>null</code>.',
      code: `function silent(f, s) {
  let x = 343 / f / 2 / s
  return Math.asin(x) * 180 / Math.PI
}

print('60 Hz, 8 m apart:', silent(60, 8))
print('60 Hz, 4 m apart:', silent(60, 4))
print('60 Hz, 1 m apart:', silent(60, 1))
`,
      check: fn('silent', (f, s) => { const x = 171.5 / f / s; return x > 1 ? null : Math.asin(x) * 180 / Math.PI; }, [[60, 8], [60, 1], [100, 3]], 'A sine is never above 1. What does asin say when it is?'),
      hints: ['if (x > 1) return null'],
      solution: `function silent(f, s) {
  let x = 343 / f / 2 / s
  if (x > 1) return null
  return Math.asin(x) * 180 / Math.PI
}

print('60 Hz, 8 m apart:', silent(60, 8))
print('60 Hz, 4 m apart:', silent(60, 4))
print('60 Hz, 1 m apart:', silent(60, 1))
` },
    { say: `<p>You can also use cancelling. Put one sub behind the other, <code>s</code> metres back. Let the rear one play late by the time sound needs for that distance, and turn its polarity over: it pushes when the other pulls.</p>
        <p>Behind the pair the two now arrive at the same moment and opposite: silence. In front they are apart in time and don't cancel. The pattern looks a bit like a heart, hence <b>cardioid</b>.</p>`,
      task: 'Write <code>pair(f, s, delay, deg)</code>: the strength toward an angle, with 0 in front. The rear sub is late by <code>delay</code> seconds plus <code>s * cos(angle) / 343</code> for its place.',
      code: `function pair(f, s, delay, deg) {
  let co = Math.cos(deg * Math.PI / 180)
  let late = 0
  let a = 2 * Math.PI * f * late
  // the front sub is 1. the rear one is turned over: minus
  let re = 1 - Math.cos(a)
  let im = 0 + Math.sin(a)
  return Math.hypot(re, im)
}

let deg = [], dB = []
for (let d = 0; d <= 360; d += 3) {
  deg.push(d)
  dB.push(20 * Math.log10(
    pair(60, 1.2, 1.2 / 343, d) + 0.001))
}
polar(deg, dB, '60 Hz')
print('front:', pair(60, 1.2, 1.2 / 343, 0))
print('back:', pair(60, 1.2, 1.2 / 343, 180))
`,
      check: fn('pair', (f, s, d, g) => A.gradient(f, s, d, g), [[60, 1.2, 1.2 / 343, 0], [60, 1.2, 1.2 / 343, 180], [60, 1.2, 1.2 / 343, 90], [80, 0.8, 0.001, 45]], 'Behind (180 degrees) cos is -1, and the two parts of the delay cancel.'),
      hints: ['let late = delay + s * co / 343'], solution: '' },
    { say: `<p>It isn't free. At very low notes the two are nearly opposite in front as well, and little is left. In front the pair is loudest when the distance is a quarter of a wave, where it makes the full +6 dB.</p>`,
      task: 'Write <code>front(f, s)</code>: the level in front in dB next to one sub, with the right delay for s. With delay and distance together, the rear one is <code>2 * s / 343</code> seconds late there.',
      code: `function front(f, s) {
  return 6
}

let f = [], a = [], b = []
for (let k = 20; k <= 160; k += 2) {
  f.push(k)
  a.push(front(k, 0.8))
  b.push(front(k, 1.4))
}
chart('a cardioid pair, in front', 'Hz', 'dB')
plot(f, a, '0.8 m')
plot(f, b, '1.4 m')
print('30 Hz at 0.8 m:', front(30, 0.8))
`,
      check: fn('front', (f, s) => 20 * Math.log10(A.gradient(f, s, s / 343, 0)), [[30, 0.8], [60, 1.4], [100, 0.8]], 'Two opposite sources with a delay t: 2 * |sin(π f t)|.'),
      hints: ['The strength is 2 * Math.abs(Math.sin(Math.PI * f * 2 * s / 343)).', 'Then 20 * Math.log10 of it.'],
      solution: `function front(f, s) {
  let x = Math.sin(Math.PI * f * 2 * s / 343)
  return 20 * Math.log10(2 * Math.abs(x))
}

let f = [], a = [], b = []
for (let k = 20; k <= 160; k += 2) {
  f.push(k)
  a.push(front(k, 0.8))
  b.push(front(k, 1.4))
}
chart('a cardioid pair, in front', 'Hz', 'dB')
plot(f, a, '0.8 m')
plot(f, b, '1.4 m')
print('30 Hz at 0.8 m:', front(30, 0.8))
` },
    { say: `<p>In a small room the game is different: there the modes rule. A sub at place x wakes mode n by <code>cos(n π x / L)</code>, and this number has a <b>sign</b>. Subs at opposite ends push the first mode in opposite ways, so it hardly wakes at all.</p>`,
      task: 'This says that two subs always wake a mode more than one. Repair <code>drive(n, L, xs)</code>, the average push on mode n from subs at the places xs.',
      code: `function drive(n, L, xs) {
  let sum = 0
  for (let x of xs)
    sum += Math.abs(Math.cos(n * Math.PI * x / L))
  return sum / xs.length
}

let sets = { 'one, at the wall': [0],
  'both ends': [0, 6], 'at a quarter': [1.5, 4.5] }
for (let name in sets) bars([1, 2, 3, 4],
  [1, 2, 3, 4].map(n => drive(n, 6, sets[name])), name)
`,
      check: fn('drive', (n, L, xs) => Math.abs(xs.reduce((s, x) => s + Math.cos(n * Math.PI * x / L), 0)) / xs.length, [[1, 6, [0, 6]], [2, 6, [0, 6]], [2, 6, [1.5, 4.5]], [3, 5, [1, 2, 4]]], 'Plus and minus have to be able to cancel before you drop the sign.'),
      hints: ['Take Math.abs away inside the loop, and put it around the total.'], solution: '' },
    { say: `<p>Two subs at a quarter and three quarters of the length leave modes 1, 2 and 3 of that direction asleep. Four subs do it in both directions.</p>`,
      quiz: quiz('A courtyard concert with houses behind the stage, 25 metres away. The neighbours fear the bass. You have four equal subs. What do you do?', ['Two on each side of the stage, as loud as needed', 'Two cardioid pairs next to each other, in the middle, with the delay checked on the spot', 'All four in the middle, facing away from the houses', 'High-pass everything at 100 Hz'], 1,
        'Behind the pairs it can be 10 to 20 dB softer over the range they are built for. It costs a little level in front and a little work: a wrong delay turns the pattern around.',
        { 0: 'One sub sends the same bass forward and back. Left and right also gives the audience a loud stripe with holes.', 2: 'At 60 Hz a box of half a metre is far smaller than the wave. Which way it faces makes no difference.', 3: 'This helps the neighbours, and there is no concert left for whoever came for the bass.' }) },
  ],
};
subs.steps[1].solution = subs.steps[1].code.replace('let late = 0', 'let late = delay + s * co / 343');
subs.steps[3].solution = subs.steps[3].code.replace('sum += Math.abs(Math.cos(n * Math.PI * x / L))', 'sum += Math.cos(n * Math.PI * x / L)').replace('return sum / xs.length', 'return Math.abs(sum) / xs.length');

const small = (() => { const r = A.rng(8); return Array.from({ length: 12 }, () => Math.round(r() * 9)); })(), prev = small.map((v, i) => (v * 3 + i) % 7);
export const ripple = {
  id: 'ripple', title: 'waves in a grid', minutes: 18, bench: 'air', blurb: 'write a ripple tank in twenty lines, and learn when not to trust it',
  steps: [
    { say: `<p>All these formulas fit simple shapes. For an odd-shaped room, let the computer play air. Cut the floor into small squares, and keep one number for each: its pressure.</p>
        <p>What a square does next depends on two things. It keeps going the way it was going: <code>2 * now - before</code>. And it is pulled toward its four neighbours: if together they are higher than it is, it goes up. <code>k2</code> says how strong the pull is.</p>
        <p><code>next = 2 * now - before + k2 * (around - 4 * now)</code></p><p>with <code>around</code> the sum of the four neighbours. That is the whole <b>wave equation</b>, on squared paper.</p>`,
      task: 'Write <code>next(now, before, around, k2)</code> for one square.',
      code: `function next(now, before, around, k2) {
  return now
}

// one square was pushed up to 1, the others lie still
print('itself:', next(1, 1, 0, 0.5))
print('its neighbour:', next(0, 0, 1, 0.5))
`,
      check: fn('next', (n, b, a, k) => 2 * n - b + k * (a - 4 * n), [[1, 1, 0, 0.5], [0, 0, 1, 0.5], [0.3, 0.1, 2, 0.25]]),
      hints: ['It is the line from the text, word for word.'],
      solution: `function next(now, before, around, k2) {
  return 2 * now - before + k2 * (around - 4 * now)
}

// one square was pushed up to 1, the others lie still
print('itself:', next(1, 1, 0, 0.5))
print('its neighbour:', next(0, 0, 1, 0.5))
` },
    { say: `<p>Now the entire floor. The squares lie in one long list, row after row, <code>W</code> in a row. The one at column x and row y is number <code>y * W + x</code>. Left and right are 1 away, up and down are W away.</p>
        <p>At a hard wall nothing flows through. That comes down to: a neighbour outside the room has the same pressure as the square itself.</p>`,
      task: 'Finish <code>step(p, old, W, H)</code>. Leave the walls hard. <code>k2</code> is 0.45. Then watch it run.',
      code: `function step(p, old, W, H) {
  let out = []
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let i = y * W + x, now = p[i]
      let left = x > 0 ? p[i - 1] : now
      let right = 0
      let up = 0
      let down = 0
      let around = left + right + up + down
      out.push(2 * now - old[i] + 0.45 * (around - 4 * now))
    }
  return out
}

let W = 80, H = 50
// start with a soft bump, a few squares wide
let p = Array.from({ length: W * H }, (_, i) => {
  let r = Math.hypot(i % W - 20, Math.floor(i / W) - 25)
  return Math.exp(-r * r / 6)
})
let old = p.slice()
for (let n = 0; n < 160; n++) {
  let q = step(p, old, W, H)
  old = p
  p = q
  if (n % 2 == 0) show(p, W)
}
`,
      check: fn('step', (p, o, W, H) => A.waveStep(p, o, W, H, 0.45), [[small, prev, 4, 3], [small, prev, 3, 4]], 'Right exists when x < W - 1, up when y > 0, down when y < H - 1. Outside, use now.'),
      hints: ['let right = x < W - 1 ? p[i + 1] : now', 'let up = y > 0 ? p[i - W] : now, and down is p[i + W].'], solution: '' },
    { say: `<p>Each step of time must be short. If sound could travel further than the next square within one step, the grid can't follow, and it explodes. For a flat grid with squares of <code>dx</code> metres:</p>
        <p><code>dt</code> at most <code>dx / (c * sqrt(2))</code></p><p>and <code>k2 = (c * dt / dx)²</code>, which can then be 0.5 at most.</p>`,
      task: 'Somebody wanted to save time. Run it and look at the numbers. Repair <code>pick(dx)</code>, so that it gives the largest safe dt.',
      code: `function pick(dx) {
  return dx / 343
}

let dx = 0.05, dt = pick(dx)
let k2 = (343 * dt / dx) ** 2
print('k2 =', k2)
let W = 20, H = 20, p = Array(400).fill(0)
p[210] = 1
let old = p.slice(), at = (q, x, y, i) =>
  x < 0 || y < 0 || x >= W || y >= H ? q[i] : q[y * W + x]
for (let n = 1; n <= 60; n++) {
  let q = p.map((v, i) => {
    let x = i % W, y = (i - x) / W
    let a = at(p, x - 1, y, i) + at(p, x + 1, y, i) +
      at(p, x, y - 1, i) + at(p, x, y + 1, i)
    return 2 * v - old[i] + k2 * (a - 4 * v)
  })
  old = p; p = q
  if (n % 20 == 0) print('largest:', Math.max(...p))
}
`,
      check: fn('pick', dx => dx / (343 * Math.SQRT2), [[0.05], [0.1]], 'The square root of 2 is missing: a wave can also go diagonally.', 0.002),
      hints: ['return dx / (343 * Math.sqrt(2))'], solution: '' },
    { say: `<p>And the squares must be small. A wave needs about ten of them to be drawn well, or it travels too slowly. So the highest note you can trust is <code>c / (10 * dx)</code>.</p>
        <p>In a real room there are cubes, not squares. Half the size means eight times as many cubes, and twice as many steps.</p>`,
      task: 'Write <code>top(dx)</code>, the highest note to trust, and <code>cubes(V, f)</code>, how many cubes a room of V m³ needs to be right up to f.',
      code: `function top(dx) {
  return 343 / dx
}
function cubes(V, f) {
  return V
}

print('5 cm squares:', top(0.05), 'Hz')
for (let f of [100, 200, 500, 5000])
  print('70 m3 up to', f, 'Hz:', cubes(70, f), 'cubes')
`,
      check: all(fn('top', dx => 34.3 / dx, [[0.05], [0.2]]), fn('cubes', (V, f) => V / (34.3 / f) ** 3, [[70, 200], [300, 1000]], 'First the size: dx = 343 / (10 * f). One cube is dx³.')),
      hints: ['top: 343 / (10 * dx)', 'let dx = 343 / (10 * f), then V / dx ** 3'],
      solution: `function top(dx) {
  return 343 / (10 * dx)
}
function cubes(V, f) {
  let dx = 343 / (10 * f)
  return V / dx ** 3
}

print('5 cm squares:', top(0.05), 'Hz')
for (let f of [100, 200, 500, 5000])
  print('70 m3 up to', f, 'Hz:', cubes(70, f), 'cubes')
` },
    { say: `<p>Fourteen thousand cubes at 200 Hz, and over two hundred million at 5000. So waves are for the low end, and the high end is left to mirrors and rays, which come next.</p>`,
      quiz: quiz('You simulate an L-shaped gallery on a grid, up to 150 Hz, and the result shows a boom at 41 Hz. What should you do with that?', ['Trust it to the decimal: the equation is exact', 'Trust the pattern and roughly the note, then measure, because the real walls bend and swallow', 'Throw it away, simulations never fit', 'Run it again up to 5000 Hz to be sure'], 1,
        'Shape and size are what the model knows, and they set the note. How strong and how long it rings depends on walls, windows and furniture, which the model took as hard.',
        { 0: 'The equation is good, but the squares are coarse and real walls aren’t perfectly hard.', 2: 'For low notes in an odd shape it is the best tool there is before you can measure.', 3: 'This costs around a million times the work, and tells you nothing new about 41 Hz.' }) },
  ],
};
ripple.steps[1].solution = ripple.steps[1].code.replace('let right = 0', 'let right = x < W - 1 ? p[i + 1] : now').replace('let up = 0', 'let up = y > 0 ? p[i - W] : now').replace('let down = 0', 'let down = y < H - 1 ? p[i + W] : now');
ripple.steps[2].solution = ripple.steps[2].code.replace('return dx / 343', 'return dx / (343 * Math.sqrt(2))');

export const deepLessons = [polar, baffle, arrays, subs, ripple];
