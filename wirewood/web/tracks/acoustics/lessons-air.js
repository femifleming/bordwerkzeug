// Chapter 1: sound in air. From a push to a wave, decibels, distance, two waves meeting, a wall, and an ear.
import * as A from './air.js';
import { fn, held, all, quiz, fmt } from './checks.js';

export const push = {
  id: 'push', title: 'air that pushes', minutes: 12, bench: 'air', chapter: 'sound in air', chapterNote: 'pressure, decibels, distance, walls, ears',
  blurb: 'what a sound is before anyone hears it: pressure that comes and goes',
  steps: [
    { pic: 'pipe', start: { hz: 80 },
      say: `<p>Push a loudspeaker cone forward and the air in front of it is squeezed. That squeezed bit pushes its neighbour, which pushes the next one, and the squeeze travels. Pull the cone back and a thinned bit follows.</p>
        <p>The picture is a pipe 3.43 metres long. Follow one orange speck: it only rocks on its spot. What crosses the pipe is the <b>pattern</b>, not the air.</p>
        <p><b>hz</b> is how often the cone goes in and out each second, its <b>frequency</b> in hertz.</p>`,
      task: 'Set hz so that exactly two waves fit in the pipe. One wave is one warm hump and one dip.',
      check: s => Math.abs(s.waves - 2) < 0.03 ? true : `I count ${s.waves.toFixed(2)} waves in the pipe. ${s.waves < 2 ? 'More pushes a second make shorter waves.' : 'Fewer pushes a second make longer waves.'}`,
      hints: ['At 100 Hz one wave fits. Twice as many pushes in the same time?'], solution: { hz: 200 } },
    { say: `<p>Stand still in that pipe and measure. The pressure at your spot rises and falls around the pressure of the day. It is counted in <b>pascal</b> (Pa). The air around you presses with about 101 325 Pa. A loud voice close by adds and takes away roughly a tenth of one pascal.</p>
        <p>The purest sound follows a sine: <code>size * Math.sin(2 * Math.PI * f * t)</code>. Here <code>t</code> is the time in seconds, <code>f</code> the frequency, and <code>size</code> the furthest it gets from the middle. 2π is one full turn, in the unit sine wants.</p>`,
      task: 'Finish <code>p(t)</code>: a sine of 100 Hz with a size of 0.1 Pa. The chart shows 30 thousandths of a second.',
      code: `// the extra pressure at your spot, in pascal,
// t seconds after the start
function p(t) {
  return 0
}

let t = [], y = []
for (let i = 0; i < 300; i++) {
  t.push(i / 10000)
  y.push(p(i / 10000))
}
chart('at one spot', 'seconds', 'pascal')
plot(t, y)
`,
      check: fn('p', t => 0.1 * Math.sin(A.TAU * 100 * t), [[0.0025], [0.0075], [0.0013]], 'At t = 0.0025 a 100 Hz sine is at its top.'),
      hints: ['One wave of 100 Hz lasts a hundredth of a second.', '0.1 * Math.sin(2 * Math.PI * 100 * t)'],
      solution: `function p(t) {
  return 0.1 * Math.sin(2 * Math.PI * 100 * t)
}

let t = [], y = []
for (let i = 0; i < 300; i++) {
  t.push(i / 10000)
  y.push(p(i / 10000))
}
chart('at one spot', 'seconds', 'pascal')
plot(t, y)
` },
    { say: `<p>How strong is a pressure that is above the middle half the time and below it the other half? The plain average is zero, whatever the loudness.</p>
        <p>So square every value first (a minus becomes a plus), take the average of those, and undo the square with a square root. That is the <b>root mean square</b>, rms. Every sound level is built on it. For a sine it comes to 0.707 of the size.</p>`,
      task: 'Finish <code>rms(x)</code> for a list of pressures.',
      code: `function rms(x) {
  let sum = 0
  for (let v of x) sum += v
  return sum / x.length
}

let x = []
for (let i = 0; i < 1000; i++)
  x.push(0.1 * Math.sin(2 * Math.PI * i / 100))
print('rms:', rms(x), 'Pa')
`,
      check: fn('rms', x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), [[[3, -3, 3, -3]], [[1, 2, -2, 0]]], 'Square first, then average, then the root.'),
      hints: ['sum += v * v', 'return Math.sqrt(sum / x.length)'],
      solution: `function rms(x) {
  let sum = 0
  for (let v of x) sum += v * v
  return Math.sqrt(sum / x.length)
}

let x = []
for (let i = 0; i < 1000; i++)
  x.push(0.1 * Math.sin(2 * Math.PI * i / 100))
print('rms:', rms(x), 'Pa')
` },
    { say: `<p>One more thing about the specks. In a very loud sound at 100 Hz (1 Pa) the air moves about four thousandths of a millimetre. A door slamming at the end of a corridor doesn't blow air at you.</p>
        <p>This is why sound gets through a curtain that stops a draught, and why a real opening matters more than it looks: a gap lets the pattern through.</p>`,
      quiz: quiz('A speaker plays 50 Hz at the far end of a 40 m hall. What arrives at your seat?', ['Air that left the cone a moment ago', 'The pattern of squeezes, carried on by air that stays near its place', 'A steady wind that is too weak to feel', 'Pressure that is always above the pressure of the day'], 1,
        'Each bit of air rocks around its own spot and hands the squeeze on. Forty metres away, the air that moves your eardrum was next to your ear all along.',
        { 0: 'That would be wind. The orange speck in the pipe never left its place.', 2: 'On average the air goes nowhere, so there is no wind to feel, weak or not.', 3: 'It goes above and below in turn: every squeeze is followed by a thinning.' }) },
  ],
};

export const fast = {
  id: 'fast', title: 'how fast, how long', minutes: 12, bench: 'air', blurb: 'the speed of sound, wavelength in metres, and distance as delay',
  steps: [
    { say: `<p>The squeeze travels at about 343 metres a second in a room of 20 degrees. Warm air passes it on faster, because its molecules are quicker already. Near room temperature a straight line is good enough:</p>
        <p><code>c = 331.3 + 0.606 * T</code></p><p>with <code>c</code> the speed in metres a second and <code>T</code> the temperature in degrees Celsius. How loud or how high the sound is makes no difference.</p>`,
      task: 'Write <code>speed(T)</code>.',
      code: `function speed(T) {
  return 343
}

for (let T of [0, 10, 20, 35]) print(T, 'degrees:', speed(T))
`,
      check: fn('speed', A.speed, [[0], [20], [35]], 'Start from 331.3 and add 0.606 for every degree.', 0.002),
      hints: ['return 331.3 + 0.606 * T'],
      solution: `function speed(T) {
  return 331.3 + 0.606 * T
}

for (let T of [0, 10, 20, 35]) print(T, 'degrees:', speed(T))
` },
    { say: `<p>In one second sound covers 343 metres, and a 100 Hz sine makes 100 waves in that second. So each wave is 3.43 metres long. That is the <b>wavelength</b>, written λ (lambda):</p><p><code>λ = c / f</code></p>
        <p>This one length decides most of what follows. A thing much smaller than the wave is passed as if it weren't there. A thing much larger throws a shadow. You know the sizes: a brick, a door, a room.</p>`,
      task: 'Write <code>wavelength(f)</code> with c = 343 and look at the list.',
      code: `function wavelength(f) {
  return f
}

for (let f of [20, 50, 100, 500, 1000, 5000, 20000])
  print(f, 'Hz is', wavelength(f), 'm long')
`,
      check: fn('wavelength', A.wavelength, [[100], [1000], [40]], 'Metres a second, shared out over f waves a second.'),
      hints: ['return 343 / f'],
      solution: `function wavelength(f) {
  return 343 / f
}

for (let f of [20, 50, 100, 500, 1000, 5000, 20000])
  print(f, 'Hz is', wavelength(f), 'm long')
` },
    { say: `<p>Turned around, distance is time. Ten metres take 10 / 343 = 0.029 seconds, or 29 <b>milliseconds</b> (thousandths of a second). A handy one to remember: about 3 ms for each metre.</p>
        <p>Someone set up a second pair of speakers halfway down a hall. It has to wait for the sound of the stage, or the audience hears the stage twice.</p>`,
      task: 'This delay is wrong. The mixer wants milliseconds. Find the slip and repair it.',
      code: `// how long to hold back a speaker that stands
// this many metres in front of the stage
function delayMs(metres) {
  return metres * 343 / 1000
}

print('a speaker at 18 m waits', delayMs(18), 'ms')
`,
      check: fn('delayMs', m => m / 343 * 1000, [[18], [3.43], [40]], 'Time is distance divided by speed. After that, seconds become milliseconds.'),
      hints: ['3.43 metres should give 10 ms. What does this one give?', 'metres / 343 is in seconds.'],
      solution: `function delayMs(metres) {
  return metres / 343 * 1000
}

print('a speaker at 18 m waits', delayMs(18), 'ms')
` },
    { say: `<p>An outdoor evening. At the sound check it was 32 degrees, at the concert it is 14. A row of delayed speakers stands 60 metres from the stage. How far off are they now?</p>`,
      task: 'Work out <code>shift</code>: how many milliseconds later the sound of the stage arrives at 60 m in the evening than at the check. Use <code>speed</code> at both temperatures.',
      code: `function speed(T) {
  return 331.3 + 0.606 * T
}

let shift = 0
print('the evening is', shift, 'ms later')
`,
      check: held('shift', (60 / A.speed(14) - 60 / A.speed(32)) * 1000, 'It is the time at 14 degrees minus the time at 32, in milliseconds. It comes out above zero.'),
      hints: ['The time at one temperature is 60 / speed(T) * 1000.', 'shift = (60 / speed(14) - 60 / speed(32)) * 1000'],
      solution: `function speed(T) {
  return 331.3 + 0.606 * T
}

let shift = (60 / speed(14) - 60 / speed(32)) * 1000
print('the evening is', shift, 'ms later')
` },
    { say: `<p>Five and a half milliseconds is nearly two metres of air. You will use λ and delay as one idea from here on: a delay is a distance, and a distance is a part of a wave.</p>`,
      quiz: quiz('A column 30 cm wide stands between a speaker and a chair. What does the person in the chair miss most?', ['The bass, because it carries the most energy', 'Everything equally: a column is solid', 'The high end: its waves are much shorter than 30 cm', 'Nothing, because sound bends around everything'], 2,
        'At 5000 Hz a wave is 7 cm, small next to the column, so there is a shadow. At 100 Hz it is 3.4 m and flows around the column as if it were a pencil.',
        { 0: 'Energy isn’t what gets blocked. Bass waves are metres long and pass a column unharmed.', 1: 'Solid, yes, but the wave only notices things that are large next to its own length.', 3: 'It bends around things smaller than a wavelength. For a cymbal the column is large.' }) },
  ],
};

export const decibel = {
  id: 'decibel', title: 'decibels done right', minutes: 14, bench: 'air', blurb: 'levels as ratios, adding sounds, and the averages that go wrong',
  steps: [
    { say: `<p>The softest sound a young ear can catch at 1000 Hz is about 0.00002 Pa. A painful one is about 20 Pa, a million times more. Nobody wants to write that down all day, so we count in factors instead: every time the pressure gets ten times bigger, add 20.</p>
        <p>That is the <b>decibel</b>, dB. It is always a comparison. For sound in air we compare with 0.00002 Pa, and call it <b>sound pressure level</b> (dB SPL):</p><p><code>L = 20 * log10(p / 0.00002)</code></p><p><code>log10</code> answers: how many times do I multiply by ten to get here? The 20 has a reason, and the next step shows it.</p>`,
      task: 'Write <code>level(p)</code> for a pressure p (rms, in Pa).',
      code: `const softest = 0.00002

function level(p) {
  return p / softest
}

print('a quiet room, 0.0006 Pa:', level(0.0006))
print('talking, 0.02 Pa:', level(0.02))
print('one pascal:', level(1))
`,
      check: fn('level', A.spl, [[1], [0.02], [0.0006]], 'One pascal is just about 94 dB.', 0.003),
      hints: ['Math.log10(p / softest) says how many tens.', 'return 20 * Math.log10(p / softest)'],
      solution: `const softest = 0.00002

function level(p) {
  return 20 * Math.log10(p / softest)
}

print('a quiet room, 0.0006 Pa:', level(0.0006))
print('talking, 0.02 Pa:', level(0.02))
print('one pascal:', level(1))
` },
    { say: `<p>There are two families of numbers. <b>Pressure</b> (or voltage, or a sample value) is what pushes. <b>Power</b> is energy per second, and it goes with the pressure squared: twice the push, four times the power.</p>
        <p>The decibel is made so that both give the same answer. A power ratio uses 10, a pressure ratio 20, because squaring inside a logarithm is doubling outside it.</p>`,
      task: 'Write both. <code>dbPressure(k)</code>: the dB for a pressure k times as big. <code>dbPower(k)</code>: the same for a power.',
      code: `function dbPressure(k) {
  return 10 * Math.log10(k)
}

function dbPower(k) {
  return 10 * Math.log10(k)
}

print('double pressure:', dbPressure(2))
print('double power:', dbPower(2))
print('10 x the power:', dbPower(10))
`,
      check: all(fn('dbPressure', k => 20 * Math.log10(k), [[2], [10], [0.5]], 'Pressure takes 20.'), fn('dbPower', k => 10 * Math.log10(k), [[2], [100]], 'Power takes 10.')),
      hints: ['Only one of the two is wrong at the start.'],
      solution: `function dbPressure(k) {
  return 20 * Math.log10(k)
}

function dbPower(k) {
  return 10 * Math.log10(k)
}

print('double pressure:', dbPressure(2))
print('double power:', dbPower(2))
print('10 x the power:', dbPower(10))
` },
    { say: `<p>Two fridges hum at 60 dB each. Together they make 63 dB, not 120. They know nothing of each other, so their pushes sometimes help and sometimes fight, and on average the <b>powers</b> add.</p>
        <p>So go back from dB to power, add, and return: <code>10 ** (L / 10)</code> is the power of a level L (<code>**</code> means "to the power of").</p>`,
      task: 'Write <code>together(levels)</code> for a list of any length.',
      code: `// sounds that have nothing to do with each other
function together(levels) {
  let power = 0
  for (let L of levels) power += L
  return power
}

print(together([60, 60]))
print(together([60, 50]))
print(together([60, 60, 60, 60, 60, 60, 60, 60, 60, 60]))
`,
      check: fn('together', A.addDb, [[[60, 60]], [[60, 50]], [[72, 70, 65, 40]]], 'Two equal levels should give 3 dB more than one.', 0.002),
      hints: ['power += 10 ** (L / 10)', 'return 10 * Math.log10(power)'],
      solution: `// sounds that have nothing to do with each other
function together(levels) {
  let power = 0
  for (let L of levels) power += 10 ** (L / 10)
  return 10 * Math.log10(power)
}

print(together([60, 60]))
print(together([60, 50]))
print(together([60, 60, 60, 60, 60, 60, 60, 60, 60, 60]))
` },
    { say: `<p>Now the average level over an evening. A quiet hour at 60 dB, then an hour at 100 dB. The official sort of average is called <b>Leq</b>, the equivalent level: the steady level that would carry the same energy.</p>`,
      task: 'This one averages the decibels. Repair it: <code>leq([60, 100])</code> should be near 97. All parts last equally long.',
      code: `function leq(levels) {
  let sum = 0
  for (let L of levels) sum += L
  return sum / levels.length
}

print('one quiet, one loud hour:', leq([60, 100]))
`,
      check: fn('leq', L => A.addDb(L) - 10 * Math.log10(L.length), [[[60, 100]], [[80, 80, 80]], [[90, 70, 85, 95]]], 'Average the powers, then go back to dB.', 0.002),
      hints: ['Everything between the first and the last line happens in powers.', 'return 10 * Math.log10(sum / levels.length)'],
      solution: `function leq(levels) {
  let sum = 0
  for (let L of levels) sum += 10 ** (L / 10)
  return 10 * Math.log10(sum / levels.length)
}

print('one quiet, one loud hour:', leq([60, 100]))
` },
    { say: `<p>The loud hour decides nearly everything. The same goes for the noise of a street, and for what your ears collect in a night.</p>`,
      quiz: quiz('Ten equal machines make 80 dB in a workshop. The owner removes five. What does the meter say?', ['40 dB', '77 dB', '74 dB', '75 dB'], 1,
        'Half the machines is half the power, and half the power is 3 dB less. To get to 70 dB nine of the ten would have to go.',
        { 0: 'Half the number of machines isn’t half the number of decibels. The scale counts factors.', 2: '6 dB is half the pressure. Sounds that have nothing to do with each other add as power.', 3: 'It isn’t one dB per machine: the step depends on the ratio, and 5 of 10 is a factor 2.' }) },
  ],
};

export const away = {
  id: 'away', title: 'further away', minutes: 12, bench: 'air', blurb: 'why each doubling of distance costs 6 dB, and when it costs less',
  steps: [
    { say: `<p>A small source in the open sends its power out in all directions. At one metre that power is spread over a ball with a radius of one metre. At two metres the ball has four times the skin, so each patch gets a quarter: 6 dB less.</p>
        <p>In pressure: half. So the level at r metres, when you know the level at 1 metre, is</p><p><code>L = L1 - 20 * log10(r)</code></p>`,
      task: 'Write <code>levelAt(L1, r)</code>, and look at how the curve flattens.',
      code: `// L1: the level at 1 metre. r: metres from the source
function levelAt(L1, r) {
  return L1 - r
}

let r = [], L = []
for (let m = 1; m <= 32; m++) {
  r.push(m)
  L.push(levelAt(94, m))
}
chart('one small speaker outdoors', 'metres', 'dB')
plot(r, L)
print('8 m:', levelAt(94, 8), ' 16 m:', levelAt(94, 16))
`,
      check: fn('levelAt', A.pointLevel, [[94, 2], [94, 16], [100, 5]], 'From 1 to 2 metres: 6 dB less.', 0.002),
      hints: ['return L1 - 20 * Math.log10(r)'],
      solution: `function levelAt(L1, r) {
  return L1 - 20 * Math.log10(r)
}

let r = [], L = []
for (let m = 1; m <= 32; m++) {
  r.push(m)
  L.push(levelAt(94, m))
}
chart('one small speaker outdoors', 'metres', 'dB')
plot(r, L)
print('8 m:', levelAt(94, 8), ' 16 m:', levelAt(94, 16))
` },
    { say: `<p>Near a speaker those doublings come thick and fast. From half a metre to one metre costs as much as from 20 to 40 metres. That is why the front row suffers while the back asks for more.</p>`,
      task: 'A room has its first listener at 2 m and its last at 14 m from the speaker. Work out <code>spread</code>, the difference between them in dB, and <code>spreadUp</code>: the same with the speaker hung up, so the distances are 5 m and 15 m.',
      code: `let spread = 0
let spreadUp = 0
print('on the floor:', spread, 'dB. hung up:', spreadUp, 'dB')
`,
      check: all(held('spread', 20 * Math.log10(7), 'It depends only on the ratio, 14 / 2.'), held('spreadUp', 20 * Math.log10(3), 'The ratio is now 15 / 5.')),
      hints: ['The level at 1 metre drops out: 20 * Math.log10(far / near).'],
      solution: `let spread = 20 * Math.log10(14 / 2)
let spreadUp = 20 * Math.log10(15 / 5)
print('on the floor:', spread, 'dB. hung up:', spreadUp, 'dB')
` },
    { say: `<p>A long row of sources spreads its sound over a cylinder instead of a ball. Twice as far is then twice the skin, not four times: 3 dB per doubling. Traffic on a long road behaves so, and a tall column of speakers too, up to a point.</p>
        <p>The point is this: far enough away, every row looks small. A useful guide for a row <code>H</code> metres long is that the line ends about <code>H * H * f / (2 * c)</code> metres out. After it, 6 dB per doubling again.</p>`,
      task: 'Write <code>border(H, f)</code> with c = 343, and see how a 3 metre column treats low and high notes.',
      code: `function border(H, f) {
  return H
}

for (let f of [100, 500, 2000, 8000])
  print(f, 'Hz: a line until', border(3, f), 'm')
`,
      check: fn('border', (H, f) => H * H * f / 686, [[3, 500], [1, 2000], [4, 100]]),
      hints: ['return H * H * f / (2 * 343)'],
      solution: `function border(H, f) {
  return H * H * f / (2 * 343)
}

for (let f of [100, 500, 2000, 8000])
  print(f, 'Hz: a line until', border(3, f), 'm')
` },
    { say: `<p>At 100 Hz the 3 metre column gives up after 1.3 metres, at 8000 Hz it is a line for a hundred metres. So its sound changes colour as you walk back. The <i>arrays</i> lesson picks this up.</p>`,
      quiz: quiz('A long, narrow room for 60 people. One speaker at the front is too loud in row 1 and too soft in row 12. Best first move?', ['Turn it up, and ask row 1 to move back', 'A second speaker halfway, delayed to match, with the front one turned down', 'A larger speaker of the same kind in the same place', 'Boost the high tones, since they get lost'], 1,
        'Nobody sits near one source and far from it at the same time when there are two. Each covers a small ratio of distances, and that ratio is what makes the spread. Hanging the front one higher helps in the same way.',
        { 0: 'The difference between row 1 and row 12 stays the same whatever the volume.', 2: 'More power lifts both rows by the same amount. Distances decide the difference.', 3: 'Over ten metres air takes very little of the high end. The loss here is distance, for all tones.' }) },
  ],
};

export const meet = {
  id: 'meet', title: 'two waves meet', minutes: 15, bench: 'air', blurb: 'adding pushes that belong together: from +6 dB to silence',
  steps: [
    { pic: 'two', start: { hz: 500, seat: 0 },
      say: `<p>Two speakers, two metres apart, play the very same tone. You sit four metres away, on the right. On the middle line both waves travel equally far and arrive in step: they add up to twice the pressure, +6 dB.</p>
        <p>Move aside and one path gets longer than the other. When the difference is half a wave, a squeeze arrives together with a thinning, and they cancel.</p>`,
      task: 'Keep 500 Hz and move your seat until the tone is nearly gone: at least 20 dB softer than one speaker alone.',
      check: s => s.hz !== 500 ? 'Put hz back to 500, so the seat does the work.' : s.level <= -20 ? true : `The paths differ ${(s.diff * 100).toFixed(1)} cm here, which gives ${s.level.toFixed(1)} dB. Half a wave at 500 Hz is ${(A.C / 1000 * 100).toFixed(1)} cm.`,
      hints: ['Go slowly around 0.7 m from the middle.'], solution: { hz: 500, seat: 0.72 } },
    { say: `<p>To work that out: a path difference <code>d</code> is <code>d / λ</code> of a wave, and a whole wave is a full turn, 2π. So the angle between the two is <code>2π d / λ</code>, the <b>phase</b> difference. Two equal sines with that angle between them add up to a sine of size</p>
        <p><code>2 * |cos(angle / 2)|</code></p><p>where one alone would be 1. The bars around it mean: drop the minus (<code>Math.abs</code>).</p>`,
      task: 'Write <code>sum(f, d)</code>: the size of the two together at frequency f, with paths that differ d metres. c is 343.',
      code: `function sum(f, d) {
  let angle = 0
  return 2 * Math.abs(Math.cos(angle / 2))
}

print('in step:', sum(500, 0))
print('half a wave apart:', sum(500, 0.343))
let f = [], y = []
for (let k = 20; k < 3000; k += 5) {
  f.push(k)
  y.push(sum(k, 0.5))
}
chart('paths that differ 50 cm', 'Hz', 'size')
plot(f, y)
`,
      check: fn('sum', (f, d) => 2 * Math.abs(Math.cos(Math.PI * f * d / 343)), [[500, 0], [500, 0.2], [1000, 0.5], [120, 1]], 'At 500 Hz and 0.343 m it should vanish.'),
      hints: ['One wave is 343 / f metres.', 'let angle = 2 * Math.PI * d * f / 343'],
      solution: `function sum(f, d) {
  let angle = 2 * Math.PI * d * f / 343
  return 2 * Math.abs(Math.cos(angle / 2))
}

print('in step:', sum(500, 0))
print('half a wave apart:', sum(500, 0.343))
let f = [], y = []
for (let k = 20; k < 3000; k += 5) {
  f.push(k)
  y.push(sum(k, 0.5))
}
chart('paths that differ 50 cm', 'Hz', 'size')
plot(f, y)
` },
    { say: `<p>That chart is a <b>comb filter</b>: the same sound twice, a little apart in time, always leaves teeth like these. The first hole is where the difference is half a wave, the next ones at one and a half, two and a half, and so on:</p><p><code>f = (n + 0.5) * c / d</code> for n = 0, 1, 2, ...</p>`,
      task: 'Write <code>holes(d, top)</code>: a list of all the holes up to <code>top</code> Hz.',
      code: `function holes(d, top) {
  let out = []
  // add (n + 0.5) * 343 / d for n = 0, 1, 2 ...
  // as long as it isn't above top
  return out
}

print('1 m apart:', holes(1, 2000))
print('10 cm apart:', holes(0.1, 20000))
`,
      check: fn('holes', A.nulls, [[1, 2000], [0.25, 5000], [0.1, 1000]], 'For 1 m the first hole is at 171.5 Hz, the next at 514.5.'),
      hints: ['let f = 0.5 * 343 / d, then a while loop that adds 343 / d.', 'while (f <= top) { out.push(f); f += 343 / d }'],
      solution: `function holes(d, top) {
  let out = []
  let f = 0.5 * 343 / d
  while (f <= top) {
    out.push(f)
    f += 343 / d
  }
  return out
}

print('1 m apart:', holes(1, 2000))
print('10 cm apart:', holes(0.1, 20000))
` },
    { say: `<p>Two unrelated sounds of 60 dB make 63. Two copies of one sound, in step, make 66. Out of step they can make almost nothing. Which sum to use depends on one question: do the two belong together?</p>`,
      task: 'Write <code>two(L, f, d, same)</code>: the level of two sources of L dB each. If <code>same</code> is true they play one signal with paths that differ d metres; if false they are unrelated.',
      code: `function sum(f, d) {
  return 2 * Math.abs(Math.cos(Math.PI * d * f / 343))
}

function two(L, f, d, same) {
  return L + 6
}

print('copies, in step:', two(60, 500, 0, true))
print('copies, 20 cm:', two(60, 500, 0.2, true))
print('strangers:', two(60, 500, 0.2, false))
`,
      check: fn('two', (L, f, d, s) => s ? L + A.pairLevel(f, d) : L + 10 * Math.log10(2), [[60, 500, 0, true], [60, 500, 0.2, true], [70, 300, 0.7, false], [80, 1000, 0.1, true]], 'Copies: 20 * log10 of the size. Strangers: 3 dB more, wherever you sit.', 0.003),
      hints: ['if (!same) return L + 10 * Math.log10(2)', 'return L + 20 * Math.log10(sum(f, d))'],
      solution: `function sum(f, d) {
  return 2 * Math.abs(Math.cos(Math.PI * d * f / 343))
}

function two(L, f, d, same) {
  if (!same) return L + 10 * Math.log10(2)
  return L + 20 * Math.log10(sum(f, d))
}

print('copies, in step:', two(60, 500, 0, true))
print('copies, 20 cm:', two(60, 500, 0.2, true))
print('strangers:', two(60, 500, 0.2, false))
` },
    { say: `<p>In a small space many speakers with one signal give many combs at once, a different set in every chair. In an installation you can use the same fact the other way round: speakers that play different material don't comb.</p>`,
      quiz: quiz('At one seat there is a deep hole at 343 Hz because of two speakers with one signal. The technician boosts 343 Hz by 12 dB in both. What happens?', ['The hole fills up at that seat', 'Nothing much at that seat, and too much 343 Hz everywhere else', 'The hole moves to another frequency', 'Both speakers get out of step'], 1,
        'At the hole the two cancel. Making both louder makes both halves of the cancelling louder. Move the seat, move a speaker, or give the job to one of them.',
        { 0: 'Twice as much plus minus twice as much is still about nothing.', 2: 'The path difference decides where the hole is. An equaliser doesn’t change a distance.', 3: 'Both get the same treatment, so what is between them stays the same.' }) },
  ],
};

export const bounce = {
  id: 'bounce', title: 'a wall answers', minutes: 13, bench: 'air', blurb: 'one wall, a standing wave, and why a quarter of a wave matters',
  steps: [
    { pic: 'wall', start: { hz: 100, mic: 2.6 },
      say: `<p>A wave runs into a hard wall and comes back. The way there and the way back are drawn thin, and what the microphone gets is their sum, thick and orange. It doesn't travel any more. It swings in place: a <b>standing wave</b>.</p>
        <p>At the wall itself the pressure is always double. A little way off is a spot where the tone is silent, however loud it plays.</p>`,
      task: 'Keep 100 Hz. Find the silent spot closest to the wall (at least 20 dB down).',
      check: s => s.hz !== 100 ? 'Put hz back to 100.' : s.level > -20 ? `At ${s.mic.toFixed(2)} m it is ${s.level.toFixed(1)} dB. Look for where the orange line never moves.` : s.mic < 1.2 ? true : 'Silent, but there is one closer to the wall.',
      hints: ['It is less than a metre from the wall.'], solution: { hz: 100, mic: 0.86 } },
    { say: `<p>The silent spot was at 86 cm, and a 100 Hz wave is 3.43 m. A quarter. It has to be: a quarter of a wave to the wall and a quarter back is half a wave late.</p>
        <p>This turns up whenever something stands near something hard: a speaker before a wall, a microphone over a table, a chair by a window.</p>`,
      task: 'Write <code>firstHole(d)</code>: the lowest frequency that cancels at d metres from a hard wall, for a sound that comes straight at it.',
      code: `function firstHole(d) {
  return 343 / d
}

for (let d of [0.05, 0.2, 0.5, 1, 2])
  print(d, 'm from the wall:', firstHole(d), 'Hz')
`,
      check: fn('firstHole', d => 343 / (4 * d), [[1], [0.2], [0.8575]], 'At this frequency d is a quarter of a wave.'),
      hints: ['λ = 4 * d, and f = 343 / λ.'],
      solution: `function firstHole(d) {
  return 343 / (4 * d)
}

for (let d of [0.05, 0.2, 0.5, 1, 2])
  print(d, 'm from the wall:', firstHole(d), 'Hz')
` },
    { say: `<p>Real walls give back a part. Give the returning wave a strength <code>g</code> between 0 (nothing comes back) and 1 (all of it). In the middle of a hole the two still fight, and what is left is <code>1 - g</code>. At a bump they help: <code>1 + g</code>.</p>`,
      task: 'Write <code>hole(g)</code> and <code>bump(g)</code> in dB next to no wall at all.',
      code: `function hole(g) {
  return -6
}

function bump(g) {
  return 6
}

let g = [], down = [], up = []
for (let k = 0; k < 0.99; k += 0.01) {
  g.push(k)
  down.push(hole(k))
  up.push(bump(k))
}
chart('a wall that gives back g', 'g', 'dB')
plot(g, down, 'in the hole')
plot(g, up, 'on the bump')
`,
      check: all(fn('hole', g => 20 * Math.log10(1 - g), [[0.5], [0.9], [0.1]], 'What is left is 1 - g, as a pressure.'), fn('bump', g => 20 * Math.log10(1 + g), [[0.5], [1]], 'Together they make 1 + g.')),
      hints: ['20 * Math.log10(1 - g)'],
      solution: `function hole(g) {
  return 20 * Math.log10(1 - g)
}

function bump(g) {
  return 20 * Math.log10(1 + g)
}

let g = [], down = [], up = []
for (let k = 0; k < 0.99; k += 0.01) {
  g.push(k)
  down.push(hole(k))
  up.push(bump(k))
}
chart('a wall that gives back g', 'g', 'dB')
plot(g, down, 'in the hole')
plot(g, up, 'on the bump')
` },
    { pic: 'gap', start: { hz: 2400, gap: 1 },
      say: `<p>Now a wall with an opening, seen from above. The wave comes from the left. When the opening is wide next to a wave, a beam goes straight through and leaves shadows beside it. When it is narrow, the opening becomes a small source of its own and sends sound everywhere. This is <b>diffraction</b>.</p>`,
      task: 'Make the sound fan out evenly behind the wall: the opening should be at most half a wave wide. Either slider can do it.',
      check: s => s.ratio <= 0.5 ? true : `The opening is ${s.ratio.toFixed(2)} waves wide. Make the waves longer or the opening smaller.`,
      hints: ['At 400 Hz a wave is 86 cm.'], solution: { hz: 500, gap: 0.3 } },
    { say: `<p>A door left ajar is such an opening for every tone below a few thousand hertz. So the shape of a gap hardly matters, but having one does.</p>`,
      quiz: quiz('You put a sheet of felt, 1 cm thick, flat on a concrete wall to stop a 100 Hz boom. What will it do?', ['It takes out most of the boom, felt is soft', 'Almost nothing at 100 Hz: at the wall the air hardly moves, and a quarter wave is 86 cm', 'It turns the boom into heat after a while', 'It works, but only if it covers the whole wall'], 1,
        'Soft material works by friction, and friction needs air that moves. At a hard wall the pressure is largest and the movement is zero; it is largest a quarter wave out. Thin felt catches only short waves.',
        { 0: 'Soft isn’t the point. At 100 Hz the felt lies where the air stands still.', 2: 'Friction does make heat, but there has to be movement first, and here there is almost none.', 3: 'More area helps a material that works. Here every square metre does next to nothing.' }) },
  ],
};

const hoursOf = `function hours(L) {
  return 8 / 2 ** ((L - 85) / 3)
}
`;
export const ears = {
  id: 'ears', title: 'what an ear makes of it', minutes: 16, bench: 'air', blurb: 'loudness, dBA and dBC, first arrivals, and how long is safe',
  steps: [
    { say: `<p>An ear isn't a microphone. As a rough rule, 10 dB more sounds about twice as loud, though it is ten times the power. 1 dB is hard to notice, 3 dB is clear.</p>
        <p>And an ear is poor at bass when things are soft. A meter copies that with a filter: <b>A-weighting</b>, written dBA. At 1000 Hz it does nothing, at 63 Hz it takes 26 dB away. <b>C-weighting</b> (dBC) leaves nearly all the bass in.</p>`,
      task: 'A room has three bands of sound. Write <code>dBA(bands)</code>: apply each band\'s correction, then add the powers. A band is <code>{ L, a }</code> with its level and its correction.',
      code: `function dBA(bands) {
  let power = 0
  for (let b of bands) power += 10 ** (b.L / 10)
  return 10 * Math.log10(power)
}

let club = [
  { L: 105, a: -26.2 },  // 63 Hz
  { L: 92, a: -8.7 },    // 250 Hz
  { L: 88, a: 0 },       // 1000 Hz
]
print('the club in dBA:', dBA(club))
`,
      check: fn('dBA', b => A.addDb(b.map(q => q.L + q.a)), [[[{ L: 105, a: -26.2 }, { L: 92, a: -8.7 }, { L: 88, a: 0 }]], [[{ L: 70, a: -16.2 }, { L: 60, a: 1.2 }]]], 'The correction is added to the level before it becomes a power.', 0.002),
      hints: ['10 ** ((b.L + b.a) / 10)'],
      solution: `function dBA(bands) {
  let power = 0
  for (let b of bands) power += 10 ** ((b.L + b.a) / 10)
  return 10 * Math.log10(power)
}

let club = [
  { L: 105, a: -26.2 },  // 63 Hz
  { L: 92, a: -8.7 },    // 250 Hz
  { L: 88, a: 0 },       // 1000 Hz
]
print('the club in dBA:', dBA(club))
` },
    { say: `<p>That club reads 90 dBA while its bass alone is 105 dB. Remember this when a neighbour complains and the meter says all is well.</p>
        <p>Hearing damage follows dBA and <b>time</b>. A widely used limit for work (NIOSH, the American institute for safety at work) is 85 dBA for 8 hours a day. Every 3 dB more is twice the energy, so half the time.</p>
        <p class="note">These numbers lower a risk, they don't rule it out. A ringing ear afterwards means it was too much. Phone meters can be many dB off, so for a public event use a calibrated one.</p>`,
      task: 'Write <code>hours(L)</code>: how long a day at L dBA.',
      code: `function hours(L) {
  return 8
}

for (let L of [85, 88, 94, 100, 106])
  print(L, 'dBA:', hours(L) * 60, 'minutes')
`,
      check: fn('hours', A.safeHours, [[85], [88], [100], [82]], '88 dBA should give 4 hours.'),
      hints: ['How many steps of 3 dB above 85? (L - 85) / 3', 'Each step halves: 8 / 2 ** steps'],
      solution: hoursOf + `
for (let L of [85, 88, 94, 100, 106])
  print(L, 'dBA:', hours(L) * 60, 'minutes')
` },
    { say: `<p>A day has several parts. Each uses up a share of what is allowed: 2 hours at a level that allows 4 is half. Add the shares and you have the <b>dose</b>. 100 percent is the daily limit.</p>`,
      task: 'This dose is wrong. Repair it, and see what a rehearsal, a sound check and a concert make together.',
      code: hoursOf + `
// parts: [level in dBA, hours]
function dose(parts) {
  let sum = 0
  for (let [L, h] of parts) sum += hours(L) / h
  return sum
}

let day = [[88, 2], [94, 0.5], [97, 1.5]]
print('the day:', dose(day), '%')
`,
      check: fn('dose', A.dose, [[[[85, 8]]], [[[88, 2], [94, 0.5], [97, 1.5]]], [[[85, 4], [100, 0.1]]]], 'Eight hours at 85 dBA should be exactly 100 percent. A share is time spent over time allowed.'),
      hints: ['The share is h / hours(L).', 'And the answer is in percent: times 100.'],
      solution: hoursOf + `
// parts: [level in dBA, hours]
function dose(parts) {
  let sum = 0
  for (let [L, h] of parts) sum += h / hours(L)
  return 100 * sum
}

let day = [[88, 2], [94, 0.5], [97, 1.5]]
print('the day:', dose(day), '%')
` },
    { say: `<p>The World Health Organization's standard for venues asks for no more than 100 dBA averaged over any 15 minutes, watched on a meter by someone with that task, together with quiet areas and ear protection for the public.</p><p>At 100 dBA the daily work limit is used up in a quarter of an hour. So the venue limit is a ceiling for the loud moments, not a level for the whole night.</p>`,
      quiz: quiz('You plan a 3 hour listening evening and want visitors to stay under 100 percent of a day\'s dose. Roughly which average level is the most you can allow?', ['100 dBA, the venue limit', '95 dBA', '89 dBA', '80 dBA'], 2,
        '3 hours is 8 / 2.67, which is 1.4 halvings, and 1.4 times 3 dB above 85 is about 89 dBA. Lower is still better, because visitors have a day behind them.',
        { 0: '100 dBA gives 15 minutes. Three hours of it is twelve days’ worth.', 1: 'At 95 dBA the day is used up after about 48 minutes.', 3: 'Safe and comfortable, but not the most: at 80 dBA you could stay for 25 hours.' }) },
    { say: `<p>One more habit of the ear. When the same sound comes from two places a few milliseconds apart, you hear it at the <b>first</b> one, even when the second is somewhat louder. This is the <b>precedence effect</b>. It works from about 1 ms to a few tens of milliseconds. After that you start to hear an echo.</p>
        <p>For someone who works with many speakers it cuts both ways. A visitor who stands near one box hears everything there, however well you panned it. And a delayed helper speaker disappears if it speaks 5 to 20 ms after the main one.</p>`,
      task: 'Write <code>from(times)</code>: given arrival times in ms for the same sound from several speakers, give back the number of the one it seems to come from (the first is 0).',
      code: `function from(times) {
  return 0
}

// a visitor near the third of four speakers
print('speaker', from([14, 11, 3, 9]))
`,
      check: fn('from', t => t.indexOf(Math.min(...t)), [[[14, 11, 3, 9]], [[5, 2]], [[4, 6, 8]]], 'Counting starts at 0, so the third speaker is number 2.'),
      hints: ['Math.min(...times) is the smallest.', 'times.indexOf(v) says where v is.'],
      solution: `function from(times) {
  return times.indexOf(Math.min(...times))
}

// a visitor near the third of four speakers
print('speaker', from([14, 11, 3, 9]))
` },
    { say: `<p>Before the rooms: ten minutes without a computer. Sit somewhere, close your eyes and make a list of everything you hear. Then sort it four ways: near or far, steady or once only, wanted or not, and what the room adds to it. Do the same in a stairwell and outdoors. R. Murray Schafer collected a hundred such exercises, and Hildegard Westerkamp turned them into walks.</p>
        <p>The next chapter is about that last column, what the room adds.</p>`,
      quiz: quiz('With your eyes closed you guess how far away someone is who speaks in a hall. What tells you most?', ['How loud it is', 'How much of the room you hear next to the voice itself', 'The pitch of the voice', 'Which ear gets it first'], 1,
        'The room\'s sound is about equally strong everywhere, while the voice itself fades with distance. The mix between the two gives it away, also when you don\'t know how loud the person speaks.',
        { 0: 'It helps when you know the source. A whisper nearby and a shout far off can be equally loud.', 2: 'Pitch doesn’t change with distance.', 3: 'That tells you the direction, not how far.' }) },
  ],
};

export const airLessons = [push, fast, decibel, away, meet, bounce, ears];
