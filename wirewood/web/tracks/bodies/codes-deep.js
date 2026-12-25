// The programs of the deep chapter (lessons 10 to 15) and their answers. Plain text, no page:
// node tests import this file too. Every starter is its answer with one part taken out again.

/** replace one exact piece of a program; a typo here must fail loudly, not silently change nothing */
function swap(src, from, to) {
  if (!src.includes(from)) throw new Error('codes-deep: this line is not in the program: ' + from);
  return src.replace(from, () => to);
}

// ------------------------------------------------------------------ 10 stiff strings: a piano

export const STIFF_SOL = `// a string with stiffness, built from modes (lesson 4): where does partial n ring?
let f0 = 220
let B = 0.001  // the inharmonicity coefficient: how stiff the string is for its length and tension
let c = [], r2 = [], b = [], y1 = [], y2 = []
for (let n = 1; n <= 24; n++) {
  let f = n * f0 * Math.sqrt(1 + B * n * n)  // stiffness pushes partial n up
  let w = 2 * Math.PI * f / SR
  let r = Math.pow(0.001, 1 / ((0.3 + 2 / n) * SR))  // high partials die sooner
  c.push(2 * r * Math.cos(w)); r2.push(r * r); b.push(Math.sin(w) / n)
  y1.push(0); y2.push(0)
}

let s = sound(n => {
  let x = n === 0 ? 1 : 0, out = 0
  for (let i = 0; i < c.length; i++) {  // lesson 4's resonator, with its numbers worked out once
    let y = c[i] * y1[i] - r2[i] * y2[i] + x * b[i]
    y2[i] = y1[i]; y1[i] = y; out += y
  }
  return out * 0.4
}, 2)

let f1 = ear.peak(s, 200, 240), f10 = ear.peak(s, 2100, 2450)  // the bench's ear: the loudest frequency in a range
print('partial 1 at', f1, 'Hz, partial 10 at', f10, 'Hz: that is', f10 / f1, 'times partial 1')
`;
export const STIFF = swap(STIFF_SOL, '  let f = n * f0 * Math.sqrt(1 + B * n * n)  // stiffness pushes partial n up',
  '  let f = n * f0  // an ideal string: partial n at exactly n times f0');

export const ALLPASS_SOL = `// an allpass filter: every frequency leaves as loud as it came in, but not at the same time
let a = -0.6  // its one number, between -1 and 1
let stages = 16  // how many of them in a row
let x1 = new Array(400).fill(0), y1 = new Array(400).fill(0)  // each stage remembers its last input and its last output

function disperse(x) {
  for (let i = 0; i < stages; i++) {
    let y = a * x + x1[i] - a * y1[i]  // the allpass
    x1[i] = x
    y1[i] = y
    x = y  // this stage's output is the next stage's input
  }
  return x
}

let out = [], energy = 0, tallest = 0
for (let n = 0; n < 2400; n++) {
  let y = disperse(n === 0 ? 1 : 0)  // one click goes in
  out.push(y)
  energy += y * y
  tallest = Math.max(tallest, Math.abs(y))
}
show(out.slice(0, 200))
play(out)
print('energy in: 1   energy out:', energy, '  tallest sample:', tallest)
`;
export const ALLPASS = swap(ALLPASS_SOL, '    let y = a * x + x1[i] - a * y1[i]  // the allpass',
  '    let y = x1[i]  // a plain one-sample delay: write the allpass here');

export const STIFF_KS_SOL = `// a plucked string with stiffness: Karplus-Strong (lesson 2) with allpass filters in the loop
let N = 218  // the delay line: tuned for 220 Hz, as in lesson 2
let a = -0.6, stages = 8
let x1 = new Array(stages).fill(0), y1 = new Array(stages).fill(0)
function disperse(x) {  // the chain you wrote
  for (let i = 0; i < stages; i++) {
    let y = a * x + x1[i] - a * y1[i]
    x1[i] = x; y1[i] = y; x = y
  }
  return x
}

let buf = []
for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)
let at = 0
let s = sound(n => {
  let y = buf[at]
  let back = 0.8 * y + 0.2 * buf[(at + 1) % N]  // the loss filter: a gentler average than lesson 2's
  buf[at] = 0.9985 * disperse(back)  // through the allpasses on the way back in
  at = (at + 1) % N
  return y * 0.5
}, 2)

let f1 = ear.peak(s, 150, 260)
print('partial 1 at', f1, 'Hz')
for (let n of [2, 4, 8, 12]) {
  let fn = ear.peak(s, (n - 0.4) * f1, (n + 0.6) * f1, 0, 0.3)
  let ratio = fn / (n * f1)
  print('partial', n, 'at', fn, 'Hz:', ratio, 'x a perfect string. B is about', (ratio * ratio - 1) / (n * n - 1))
}
`;
export const STIFF_KS = swap(STIFF_KS_SOL, '  buf[at] = 0.9985 * disperse(back)  // through the allpasses on the way back in',
  '  buf[at] = 0.9985 * back  // send this through disperse( ) on the way back in');
export const STIFF_TUNED = swap(STIFF_KS_SOL, 'let N = 218  // the delay line: tuned for 220 Hz, as in lesson 2',
  'let N = 218 - 32  // 220 Hz, less the 8 x 4 samples the allpasses hold the lows back');

export const HAMMER_SOL = `// a piano hammer: a small mass with felt on it, thrown at a waveguide string
let hz = 220
let N = SR / hz
let pos = 0.12  // where it strikes: about an eighth of the way along
let near = new Float32Array(Math.round(N * pos))  // from the hammer to the near end and back
let far = new Float32Array(Math.round(N * (1 - pos)))  // from the hammer to the bridge and back
let ni = 0, fi = 0, lp = 0
let mass = 8, K = 0.25, p = 2.5  // the hammer's weight, and its felt: stiffness and exponent
let Z = 1  // the string's wave impedance: how hard it is to shove
let yh = 0, vh = 0, ys = 0  // hammer position and speed, and the string's position under it
let contact = 0, times = []

function hit(speed) { yh = ys; vh = speed; contact = 0 }  // throw the hammer from where the string is

hit(0.02)  // a soft note
sound(n => {
  if (n === SR) { times.push(contact); hit(0.16) }  // a second later, eight times harder
  let fromNear = near[ni], fromFar = far[fi]  // the waves coming back to the hammer
  lp = 0.35 * lp + 0.65 * fromFar  // the bridge's loss filter
  let a = -fromNear, b = -lp * 0.998  // both ends flip them (lesson 3)
  let squash = yh - ys  // how far the felt is pressed in
  let F = squash > 0 ? K * Math.pow(squash, p) : 0  // felt: the harder you press, the stiffer it gets
  if (F > 0) contact++
  let vs = a + b + F / (2 * Z)  // how fast the string moves here: the waves, plus the hammer's shove
  ys += vs
  vh -= F / mass  // the string shoves the hammer back just as hard
  yh += vh
  near[ni] = b + F / (2 * Z)  // the shove sets off down both sides
  far[fi] = a + F / (2 * Z)
  ni = (ni + 1) % near.length
  fi = (fi + 1) % far.length
  return fromFar * (n < SR ? 8 : 1)  // (the soft note turned up, so you can compare the colour)
}, 2)
times.push(contact)
print('felt on string for', times[0], 'samples (soft) and', times[1], 'samples (hard)')
`;
export const HAMMER = swap(HAMMER_SOL, '  let F = squash > 0 ? K * Math.pow(squash, p) : 0  // felt: the harder you press, the stiffer it gets',
  '  let F = squash > 0 ? 0.03 * squash : 0  // a plain spring: twice the squash, twice the force');

// ------------------------------------------------------------------ 11 tubes and reeds

export const TUBE_SOL = `// a tube of air as a waveguide: pressure waves going down it and coming back
let cm = 58.5  // how long the tube is
let c = 34300  // the speed of sound, in cm per second
let M = Math.round(cm / c * SR)  // the tube's length in samples
let down = new Array(M).fill(0), up = new Array(M).fill(0)  // towards the bell, and back towards the mouth
let last = 0
print('the tube is', M, 'samples long')

sound(n => {
  let atBell = down[M - 1], atMouth = up[0]  // what has reached each end
  for (let k = M - 1; k > 0; k--) down[k] = down[k - 1]
  for (let k = 0; k < M - 1; k++) up[k] = up[k + 1]
  up[M - 1] = -0.5 * (atBell + last) * 0.97  // the open end: pressure comes back upside down, a little duller
  last = atBell
  let puff = n < 24 ? 0.5 * (1 - Math.cos(2 * Math.PI * n / 24)) : 0  // one soft puff into the mouth end
  down[0] = atMouth * 0.97 + puff  // the mouth end is closed: pressure bounces back the same way up
  if (n < 1500) show(down.map((d, k) => d + up[k]))  // the pressure along the tube
  return atBell
}, 1)
`;
export const TUBE = swap(TUBE_SOL, '  down[0] = atMouth * 0.97 + puff  // the mouth end is closed: pressure bounces back the same way up',
  '  down[0] = -atMouth * 0.97 + puff  // the mouth end is open too: upside down again');

const REED_BODY = (hz, n, table) => `// a clarinet: a tube with a reed at the closed end (after Smith, and Cook's STK clarinet)
let hz = ${hz}
let N = Math.round(${n})  // the bore: down the tube and back, in samples
let bore = new Float32Array(N), at = 0, last = 0

function reed(diff) {  // how much of the returning wave the reed sends back, for a pressure difference
  return ${table}
}

sound(n => {
  let breath = Math.min(1, n / 2400) * 0.75  // the pressure in your mouth, rising over 50 ms
  breath += breath * 0.05 * (Math.random() * 2 - 1)  // breath is never perfectly steady
  let back = bore[at]  // the wave coming back up the tube
  let refl = -0.95 * 0.5 * (back + last)  // it has been to the open end: flipped, and a little duller
  last = back
  let diff = refl - breath  // pressure in the tube against pressure in the mouth
  bore[at] = breath + diff * reed(diff)  // what goes into the tube: your breath, and what the reed lets bounce
  at = (at + 1) % N
  return back * 0.5
}, 2)
`;
export const REED = REED_BODY('146.8', 'SR / hz / 2 - 1.5', '0.7  // a stiff reed that never moves: always the same');
export const REED_SOL = REED_BODY('146.8', 'SR / hz / 2 - 1.5', 'Math.max(-1, Math.min(1, 0.7 - 0.3 * diff))  // the reed table: a slope, kept between -1 and 1');
export const REED_LOW = REED_BODY('196', 'SR / hz - 1.5', 'Math.max(-1, Math.min(1, 0.7 - 0.3 * diff))  // the reed table: a slope, kept between -1 and 1');
export const REED_LOW_SOL = REED_BODY('196', 'SR / hz / 2 - 1.5', 'Math.max(-1, Math.min(1, 0.7 - 0.3 * diff))  // the reed table: a slope, kept between -1 and 1');

export const HOLES_SOL = `// tone holes: opening a hole ends the tube there, so every note is a length
let c = 34300  // the speed of sound, cm per second
function lengthFor(hz) {  // how long a closed-open tube must be to play hz, in cm
  return c / (4 * hz)
}
let tune = [146.83, 174.61, 220]  // D3, F3, A3
let bore = new Float32Array(1024), w = 0, last = 0
let N = 1
let every = 28800  // a new note every 0.6 s

function reed(diff) { return Math.max(-1, Math.min(1, 0.7 - 0.3 * diff)) }

sound(n => {
  if (n % every === 0) {  // a finger lifts: a new length
    let cm = lengthFor(tune[n / every])
    N = Math.round(2 * cm / c * SR - 1.5)  // down and back, in samples (less the 1.5 the filters add)
    print('tube', cm, 'cm:', N, 'samples')
  }
  let breath = 0.75 + 0.04 * (Math.random() * 2 - 1)
  let back = bore[(w - N + 1024) % 1024]
  let refl = -0.95 * 0.5 * (back + last)
  last = back
  let diff = refl - breath
  bore[w] = breath + diff * reed(diff)
  w = (w + 1) % 1024
  return back * 0.5
}, 1.8)
`;
export const HOLES = swap(HOLES_SOL, '  return c / (4 * hz)', '  return 58.4  // every note the same length: write the rule');

// ------------------------------------------------------------------ 12 finite differences, done properly

const GRID_HEAD = (f0, n) => `let f0 = ${f0}
let N = ${n}
let lam = 2 * f0 * N / SR  // the Courant number: how many grid spaces a wave crosses in one step of time
print('N =', N, ' lambda =', lam)
let u = new Float64Array(N + 1), prev = new Float64Array(N + 1), next = new Float64Array(N + 1)  // now, one step ago, one step ahead
for (let i = 1; i < N; i++) {  // the pluck: a triangle, standing still (now and before are the same)
  let p = 0.23 * N
  u[i] = prev[i] = i < p ? i / p : (N - i) / (N - p)
}
`;
const SCHEME = 'next[i] = 2 * u[i] - prev[i] + lam * lam * (u[i + 1] - 2 * u[i] + u[i - 1])';

export const GRID_SOL = `// the wave equation on a grid: a string as points 0 to N, stepped through time
${GRID_HEAD('220', '109  // the spaces between the points')}
sound(n => {
  for (let i = 1; i < N; i++) {  // points 0 and N are the fixed ends: they stay 0
    ${SCHEME}
  }
  let t = prev; prev = u; u = next; next = t  // one step: now becomes before, ahead becomes now
  if (n < 2000 && n % 4 === 0) show(u)
  return u[N - 1] * N * 0.1  // listen right next to the bridge
}, 1)
`;
export const GRID = swap(GRID_SOL, `    ${SCHEME}`, '    next[i] = u[i]  // nothing moves yet: write the scheme here');

export const CFL_SOL = `// middle C on a grid. Whoever wrote it liked round numbers.
${GRID_HEAD('261.63', 'Math.floor(SR / (2 * f0))  // the most points the limit allows')}
sound(n => {
  for (let i = 1; i < N; i++) {
    ${SCHEME}
  }
  let t = prev; prev = u; u = next; next = t
  if (n < 2000 && n % 4 === 0) show(u)
  return u[N - 1] * N * 0.1
}, 1)
`;
export const CFL = swap(CFL_SOL, 'Math.floor(SR / (2 * f0))  // the most points the limit allows', '100  // a nice round number of spaces');

export const DISP_SOL = `// a coarse grid: 64 spaces, lambda = 0.8. Where do its partials really ring?
${GRID_HEAD('300', '64')}
function predict(p) {  // where the grid puts partial p, in Hz
  return SR / Math.PI * Math.asin(lam * Math.sin(p * Math.PI / (2 * N)))
}

let s = sound(n => {
  for (let i = 1; i < N; i++) {
    ${SCHEME}
  }
  let t = prev; prev = u; u = next; next = t
  return u[N - 1] * N * 0.1
}, 1)

let look = [[1, 250, 350], [10, 2850, 3130], [20, 5770, 6050], [30, 8530, 8800]]  // roughly where to listen
for (let [p, lo, hi] of look) {
  print('partial', p, ' ideal', p * f0, ' predicted', predict(p), ' measured', ear.peak(s, lo, hi))
}
`;
export const DISP = swap(DISP_SOL, '  return SR / Math.PI * Math.asin(lam * Math.sin(p * Math.PI / (2 * N)))',
  '  return p * f0  // what a perfect string would do: write what the grid does');

export const ENERGY_SOL = `// the energy of a grid string: it must not change by a hair
${GRID_HEAD('300', '64')}
function energy() {
  let kinetic = 0, potential = 0
  for (let i = 0; i <= N; i++) kinetic += (u[i] - prev[i]) ** 2  // moving: how far each point went in one step
  for (let i = 0; i < N; i++) potential += (u[i + 1] - u[i]) * (prev[i + 1] - prev[i])  // stretched: now times a step ago
  return 0.5 * kinetic + 0.5 * lam * lam * potential
}

let E = []
sound(n => {
  for (let i = 1; i < N; i++) {
    ${SCHEME}
  }
  let t = prev; prev = u; u = next; next = t
  if (n % 16 === 0) E.push(energy())
  return u[N - 1] * N * 0.1
}, 1)

let drift = E.map(e => e / E[0] - 1)  // how far the energy strayed from where it began
show(drift)
print('energy at the start', E[0], ' biggest drift', Math.max(...drift.map(Math.abs)))
`;
export const ENERGY = swap(ENERGY_SOL, '  for (let i = 0; i < N; i++) potential += (u[i + 1] - u[i]) * (prev[i + 1] - prev[i])  // stretched: now times a step ago',
  '  for (let i = 0; i < N; i++) potential += (u[i + 1] - u[i]) ** 2  // stretched: how far apart neighbours are');

export const LOSS_SOL = `// a string with damping, and an energy meter on it
${GRID_HEAD('220', 'Math.floor(SR / (2 * f0))')}
let sigma = 0.00002  // damping: a little energy taken every step
function energy() {
  let kinetic = 0, potential = 0
  for (let i = 0; i <= N; i++) kinetic += (u[i] - prev[i]) ** 2
  for (let i = 0; i < N; i++) potential += (u[i + 1] - u[i]) * (prev[i + 1] - prev[i])
  return 0.5 * kinetic + 0.5 * lam * lam * potential
}

let E = []
sound(n => {
  for (let i = 1; i < N; i++) {
    next[i] = (2 * u[i] - (1 - sigma) * prev[i] + lam * lam * (u[i + 1] - 2 * u[i] + u[i - 1])) / (1 + sigma)
  }
  let t = prev; prev = u; u = next; next = t
  if (n % 64 === 0) E.push(energy())
  return u[N - 1] * N * 0.04
}, 2)

show(E.map(e => e / E[0]))  // the energy over two seconds, against where it began
print('energy at the end, against the start:', E[E.length - 1] / E[0])
`;
export const LOSS = swap(LOSS_SOL, '    next[i] = (2 * u[i] - (1 - sigma) * prev[i] + lam * lam * (u[i + 1] - 2 * u[i] + u[i - 1])) / (1 + sigma)',
  '    next[i] = (2 * u[i] - (1 + sigma) * prev[i] + lam * lam * (u[i + 1] - 2 * u[i] + u[i - 1])) / (1 - sigma)');

export const FREE_SOL = `// the ends of a grid: fixed, or free
${GRID_HEAD('220', '109')}
sound(n => {
  for (let i = 1; i < N; i++) {
    ${SCHEME}
  }
  next[N] = 2 * u[N] - prev[N] + 2 * lam * lam * (u[N - 1] - u[N])  // the right end, free: its missing neighbour mirrors the one inside
  let t = prev; prev = u; u = next; next = t
  if (n < 3000 && n % 4 === 0) show(u)
  return u[30] * 0.4  // listen a little way in
}, 1)
`;
export const FREE = swap(FREE_SOL, '  next[N] = 2 * u[N] - prev[N] + 2 * lam * lam * (u[N - 1] - u[N])  // the right end, free: its missing neighbour mirrors the one inside',
  '  next[N] = 0  // the right end: fixed');

// ------------------------------------------------------------------ 13 plates and bars

export const BAR_FD_SOL = `// a bar on a grid: no tension at all, only stiffness
let f1 = 110
let N = Math.floor(Math.sqrt(SR * Math.PI / (4 * f1)))  // the most points the bar's own limit allows
let mu = Math.sin(Math.PI * f1 / SR) / (2 * Math.sin(Math.PI / (2 * N)) ** 2)  // then mu, for exactly f1
print('N =', N, ' mu =', mu, '(it must stay under 0.5)')
let u = new Float64Array(N + 1), prev = new Float64Array(N + 1), next = new Float64Array(N + 1)
for (let i = 1; i < N; i++) u[i] = prev[i] = Math.exp(-((i - 0.3 * N) ** 2) / 2)  // a dent a third of the way along

function at(i) {  // the bar at point i; past a hinged end, it's the mirror image, upside down
  return i < 0 ? -u[-i] : i > N ? -u[2 * N - i] : u[i]
}

let s = sound(n => {
  for (let i = 1; i < N; i++) {
    let bend = at(i + 2) - 4 * at(i + 1) + 6 * at(i) - 4 * at(i - 1) + at(i - 2)  // 1 -2 1, done twice
    next[i] = (2 * u[i] - prev[i] - mu * mu * bend) * 0.99995 + 0.00005 * prev[i]
  }
  let t = prev; prev = u; u = next; next = t
  if (n < 3000 && n % 2 === 0) show(u)
  return u[2] * 0.5
}, 1.5)

let a = ear.peak(s, 80, 150), b = ear.peak(s, 300, 600), c = ear.peak(s, 800, 1200)
print('modes at', a, b, c, 'Hz: 1 :', b / a, ':', c / a)
`;
export const BAR_FD = swap(BAR_FD_SOL, '    let bend = at(i + 2) - 4 * at(i + 1) + 6 * at(i) - 4 * at(i - 1) + at(i - 2)  // 1 -2 1, done twice',
  '    let bend = 0  // how sharply the bar is bent here: write it with at( )');

export const BAR_MODES_SOL = `// a bar as modes: mode p of a hinged bar has the shape sin(p * pi * x), x from 0 to 1 along it
let f1 = 220
let strikeAt = 1 / 3, listenAt = 0.07  // where the mallet lands, and where the pickup sits
let bank = []
for (let p = 1; p <= 8; p++) {
  let f = f1 * p * p  // a hinged bar: 1, 4, 9, 16...
  let w = 2 * Math.PI * f / SR, r = Math.pow(0.001, 1 / (1.6 / p * SR))
  let weight = Math.sin(p * Math.PI * strikeAt) * Math.sin(p * Math.PI * listenAt)  // the mode's shape at the mallet, times its shape at the pickup
  bank.push({ c: 2 * r * Math.cos(w), r2: r * r, b: Math.sin(w) * weight, y1: 0, y2: 0 })
}

sound(n => {
  let x = n === 0 ? 1 : 0, out = 0
  for (let m of bank) {
    let y = m.c * m.y1 - m.r2 * m.y2 + x * m.b
    m.y2 = m.y1; m.y1 = y; out += y
  }
  return out * 0.3
}, 2)
`;
export const BAR_MODES = swap(swap(BAR_MODES_SOL, 'let strikeAt = 1 / 3, listenAt = 0.07', 'let strikeAt = 0.5, listenAt = 0.07'),
  '  let weight = Math.sin(p * Math.PI * strikeAt) * Math.sin(p * Math.PI * listenAt)  // the mode\'s shape at the mallet, times its shape at the pickup',
  '  let weight = 1  // every mode struck and heard alike: write the real weight');

export const PLATE_FD_SOL = `// a plate on a grid: the drum skin's pull (lesson 5), done twice
let G = 21  // 21 x 21 points; the outside ring is the hinged edge
let mu = 0.25  // stiffness against the grid: 0.25 is this grid's limit
let u = new Float64Array(G * G), prev = new Float64Array(G * G), next = new Float64Array(G * G)
let lap = new Float64Array(G * G)  // the pull of the four neighbours, kept for every point
for (let y = 5; y <= 7; y++) for (let x = 4; x <= 6; x++) { u[y * G + x] = 1; prev[y * G + x] = 1 }  // the strike

let s = sound(n => {
  for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
    let i = y * G + x
    lap[i] = u[i - 1] + u[i + 1] + u[i - G] + u[i + G] - 4 * u[i]  // pass one: the neighbours, minus me
  }
  for (let y = 1; y < G - 1; y++) for (let x = 1; x < G - 1; x++) {
    let i = y * G + x
    let bend = lap[i - 1] + lap[i + 1] + lap[i - G] + lap[i + G] - 4 * lap[i]  // pass two: the same sum, of the pulls
    next[i] = (2 * u[i] - prev[i] - mu * mu * bend) * 0.9999 + 0.0001 * prev[i]
  }
  let t = prev; prev = u; u = next; next = t
  if (n % 8 === 0) show(u, G)
  return u[3 * G + 4] * 0.5
}, 1)

let a = ear.peak(s, 60, 130), b = ear.peak(s, 180, 290)
print('the two lowest modes:', a, 'and', b, 'Hz: 1 :', b / a)
`;
export const PLATE_FD = swap(swap(PLATE_FD_SOL, '    let bend = lap[i - 1] + lap[i + 1] + lap[i - G] + lap[i + G] - 4 * lap[i]  // pass two: the same sum, of the pulls\n', ''),
  '    next[i] = (2 * u[i] - prev[i] - mu * mu * bend) * 0.9999 + 0.0001 * prev[i]',
  '    next[i] = (2 * u[i] - prev[i] + mu * lap[i]) * 0.9999 + 0.0001 * prev[i]  // one pass only: still a drum skin');

const PLATE_BANK = (f11, top, t60) => `let f11 = ${f11}  // the lowest mode
let aspect = 2  // twice as wide as it is tall
let strike = [0.31, 0.37], pickup = [0.83, 0.61]  // places on the plate, 0 to 1 each way
function modeHz(m, n) {  // m half-waves across, n half-waves up
  return f11 * (m * m / (aspect * aspect) + n * n) / (1 / (aspect * aspect) + 1)
}

let c = [], r2 = [], bIn = [], gOut = []
for (let m = 1; m <= 60; m++) for (let n = 1; n <= 60; n++) {
  let f = modeHz(m, n)
  if (f > ${top}) continue
  let w = 2 * Math.PI * f / SR, r = Math.pow(0.001, 1 / (${t60} * SR))
  c.push(2 * r * Math.cos(w)); r2.push(r * r)
  bIn.push(Math.sin(w) * Math.sin(m * Math.PI * strike[0]) * Math.sin(n * Math.PI * strike[1]))  // the mode's shape where it's driven
  gOut.push(Math.sin(m * Math.PI * pickup[0]) * Math.sin(n * Math.PI * pickup[1]))  // and where it's heard
}
let M = c.length, y1 = new Float64Array(M), y2 = new Float64Array(M)
print(M, 'modes below', ${top}, 'Hz')
`;
export const PLATE_MODES_SOL = `// a plate as modes: no grid, no limit, every mode exactly where the maths puts it
${PLATE_BANK('55', '8000', '(0.2 + 2.5 / (1 + f / 500))')}
sound(n => {
  let x = n === 0 ? 1 : 0, out = 0
  for (let i = 0; i < M; i++) {
    let y = c[i] * y1[i] - r2[i] * y2[i] + x * bIn[i]
    y2[i] = y1[i]; y1[i] = y; out += y * gOut[i]
  }
  return out * 0.06
}, 2)
`;
export const PLATE_MODES = swap(PLATE_MODES_SOL, '  return f11 * (m * m / (aspect * aspect) + n * n) / (1 / (aspect * aspect) + 1)',
  '  return f11 * m * n  // wrong: write the plate\'s rule');

export const VERB_SOL = `// a plate reverb: the plate is driven by a sound instead of struck
// the dry sound: three plucked notes (lesson 2), 0.2 s apart
let dry = new Float32Array(SR * 2)
function pluck(hz, startSeconds) {
  let N = Math.round(SR / hz + 0.5), buf = [], at = 0
  for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)
  let start = Math.round(startSeconds * SR)
  for (let n = start; n < start + 0.22 * SR; n++) {
    let next = (at + 1) % N, y = buf[at]
    buf[at] = 0.99 * 0.5 * (y + buf[next])
    at = next
    dry[n] += y * 0.4 * Math.min(1, (start + 0.22 * SR - n) / 800)
  }
}
pluck(220, 0); pluck(277.2, 0.2); pluck(329.6, 0.4)

${PLATE_BANK('20', '6000', '(0.3 + 2.2 / (1 + f / 1500))')}
sound(n => {
  let x = dry[n]  // the driver: the dry sound shakes the plate
  let wet = 0
  for (let i = 0; i < M; i++) {
    let y = c[i] * y1[i] - r2[i] * y2[i] + x * bIn[i]
    y2[i] = y1[i]; y1[i] = y; wet += y * gOut[i]
  }
  return dry[n] * 0.6 + wet * 0.004
}, 2)
`;
export const VERB = swap(VERB_SOL, '  let x = dry[n]  // the driver: the dry sound shakes the plate',
  '  let x = 0  // nothing drives the plate yet');

export const GHOST_SOL = `// a glockenspiel bar, free at both ends, tuned to a high A
let f1 = 1760
let ratios = [1, 2.757, 5.404, 8.933, 13.345, 18.64, 24.81]  // a free bar's modes
let bank = []
for (let i = 0; i < ratios.length; i++) {
  let f = f1 * ratios[i]
  if (f >= SR / 2) continue  // 48000 samples a second can't hold anything above 24000 Hz
  let w = 2 * Math.PI * f / SR, r = Math.pow(0.001, 1 / (1.5 / Math.sqrt(i + 1) * SR))
  bank.push({ c: 2 * r * Math.cos(w), r2: r * r, b: Math.sin(w) / Math.sqrt(i + 1), y1: 0, y2: 0 })
}

let s = sound(n => {
  let x = n === 0 ? 1 : 0, out = 0
  for (let m of bank) {
    let y = m.c * m.y1 - m.r2 * m.y2 + x * m.b
    m.y2 = m.y1; m.y1 = y; out += y
  }
  return out * 0.3
}, 1)
let gap = ear.peak(s, 2000, 4600, 0, 0.3)  // between the bar's first two modes there should be nothing
print(bank.length, 'modes ringing. Between 2 and 4.6 kHz the loudest thing is at', gap, 'Hz, strength', ear.level(s, gap, 0, 0.3))
`;
export const GHOST = swap(GHOST_SOL, '  if (f >= SR / 2) continue  // 48000 samples a second can\'t hold anything above 24000 Hz\n', '');

// ------------------------------------------------------------------ 14 collisions

const STOP_BODY = (kc, sub, push) => `// lesson 1's weight on its spring, with a wall in the way
let m = 1, k = (2 * Math.PI * 220) ** 2
let wall = 0.3  // the wall sits 0.3 below rest
let Kc = ${kc}  // how hard the wall is: a spring that only exists while the weight is inside it
let sub = ${sub}  // steps of physics for every sample of sound
let dt = 1 / SR / sub
let x = 1, v = 0
let furthest = 0

sound(n => {
  for (let j = 0; j < sub; j++) {
    let dent = -wall - x  // how far into the wall (less than 0: not touching)
    let push = ${push}
    v += (-k * x + push) / m * dt
    x += v * dt
  }
  furthest = Math.max(furthest, Math.abs(x))
  if (n < 1500) show(x)
  return x * 0.5
}, 1)
print('it was let go at 1. The furthest it ever got:', furthest)
`;
export const STOP = STOP_BODY('1e8', '1', '0  // no wall yet: write its push');
export const STOP_SOL = STOP_BODY('1e8', '1', 'dent > 0 ? Kc * dent : 0  // only while it\'s touching');
export const STIFF_WALL = STOP_BODY('4e9', '1', 'dent > 0 ? Kc * dent : 0  // only while it\'s touching');
export const STIFF_WALL_SOL = STOP_BODY('4e9', '8', 'dent > 0 ? Kc * dent : 0  // only while it\'s touching');

export const BRIDGE_SOL = `// a string that lies down on a curved bridge: the jawari, on a grid
let f0 = 146.8
let N = Math.floor(0.9 * SR / (2 * f0))  // fewer points than the limit allows: room to spare
let lam = 2 * f0 * N / SR
let u = new Float64Array(N + 1), prev = new Float64Array(N + 1), next = new Float64Array(N + 1)
for (let i = 1; i < N; i++) { let p = 0.4 * N; u[i] = prev[i] = i < p ? i / p : (N - i) / (N - p) }
let K = 16  // how many points, counting back from the bridge, have bone under them
let curve = 0.0008  // the bone drops away as j * j: Tantri's h = c * j * j
let Kc = 0.2  // how hard the bone is

function energy() {  // the string's energy, as in lesson 12
  let e = 0
  for (let i = 0; i <= N; i++) e += 0.5 * (u[i] - prev[i]) ** 2
  for (let i = 0; i < N; i++) e += 0.5 * lam * lam * (u[i + 1] - u[i]) * (prev[i + 1] - prev[i])
  return e
}

let E0 = energy(), top = 0
sound(n => {
  for (let i = 1; i < N; i++) {
    next[i] = (2 * u[i] - prev[i] + lam * lam * (u[i + 1] - 2 * u[i] + u[i - 1])) * 0.99997 + 0.00003 * prev[i]
  }
  for (let j = 1; j <= K; j++) {  // the bridge: every point near it, against the bone under it
    let dent = -curve * j * j - u[N - j]
    if (dent > 0) next[N - j] += Kc * dent
  }
  let t = prev; prev = u; u = next; next = t
  if (n % 32 === 0) top = Math.max(top, energy() / E0)
  if (n < 6000 && n % 8 === 0) show(u)
  return u[N - 1] * 3
}, 1.5)
print('lambda', lam, ' the most energy the string ever had, against the start:', top)
`;
export const BRIDGE = swap(BRIDGE_SOL, `  for (let j = 1; j <= K; j++) {  // the bridge: every point near it, against the bone under it
    let dent = -curve * j * j - u[N - j]
    if (dent > 0) next[N - j] += Kc * dent
  }`, '  // the bridge goes here: for j from 1 to K, point N - j against the bone under it');

const TENSION_BODY = (n, lam2) => `// a string that tightens when it's pulled far: the pitch glide of a hard pluck
let f0 = 196, strength = 1  // how hard you pluck
let N = ${n}
let lam0 = 2 * f0 * N / SR  // the Courant number at rest
let u = new Float64Array(N + 1), prev = new Float64Array(N + 1), next = new Float64Array(N + 1)
for (let i = 1; i < N; i++) { let p = 0.4 * N; u[i] = prev[i] = strength * (i < p ? i / p : (N - i) / (N - p)) }
let g = 3.4  // how much a stretch tightens it
let stretch = 0, highest = 0

let s = sound(n => {
  let sum = 0
  for (let i = 0; i < N; i++) sum += (u[i + 1] - u[i]) ** 2  // how much longer than straight the string is, about
  stretch += 0.002 * (sum - stretch)  // the tension follows the average stretch, not every wiggle
  let lam2 = ${lam2}
  highest = Math.max(highest, lam2)
  for (let i = 1; i < N; i++) {
    next[i] = (2 * u[i] - prev[i] + lam2 * (u[i + 1] - 2 * u[i] + u[i - 1])) * 0.99996 + 0.00004 * prev[i]
  }
  let t = prev; prev = u; u = next; next = t
  return u[N - 1] * N * 0.1 / strength
}, 2)
print('lambda squared at rest:', lam0 * lam0, ' the highest it reached:', highest)
print('pitch at the start', ear.pitch(s, 0.02, 0.12), 'Hz, a second later', ear.pitch(s, 1.0, 1.1), 'Hz')
`;
export const TENSION = TENSION_BODY('Math.floor(0.85 * SR / (2 * f0))  // room to spare (you\'ll see why)', 'lam0 * lam0  // the same tension whatever the string does: write the stretch in');
export const TENSION_SOL = TENSION_BODY('Math.floor(0.85 * SR / (2 * f0))  // room to spare (you\'ll see why)', 'lam0 * lam0 * (1 + g * stretch)  // tighter while it\'s stretched');
export const TENSION_BUG = TENSION_BODY('Math.floor(SR / (2 * f0))  // the most points the limit allows, as lesson 12 said', 'lam0 * lam0 * (1 + g * stretch)  // tighter while it\'s stretched');

const RATTLE_BODY = force => `// a rattle: a wire pressed against a drum head, free to bounce (the smallest snare)
let modes = [[180, 0.5, 1], [287, 0.35, 0.7], [385, 0.3, 0.5], [414, 0.25, 0.4], [528, 0.2, 0.3]].map(([f, t60, g]) => {
  let w = 2 * Math.PI * f / SR, r = Math.pow(0.001, 1 / (t60 * SR))
  return { c: 2 * r * Math.cos(w), r2: r * r, b: Math.sin(w) * g, y1: 0, y2: 0 }
})
let wire = 0, wv = 0  // where the wire is, and how fast it's moving
let Kc = 0.3  // how hard the two are where they meet
let press = 0.0002  // the spring that holds the wire against the head
let touching = 0

sound(n => {
  let hit = n === 0 ? 1 : 0  // the stick
  let head = 0
  for (let m of modes) head += m.y1  // where the head is now
  let dent = head - wire  // how far the head has pushed into the wire
  let F = ${force}
  if (F > 0) touching++
  wv = (wv + F - press) * 0.9995  // the wire: pushed off by the head, pressed back by its spring
  wire += wv
  let out = 0
  for (let m of modes) {
    let y = m.c * m.y1 - m.r2 * m.y2 + (hit - F) * m.b  // the head: the stick, and the wire pushing back
    m.y2 = m.y1; m.y1 = y; out += y
  }
  if (n < 6000 && n % 4 === 0) show([head, wire])
  return out * 0.25 + F * 10  // the head, and the slap itself
}, 1)
print('head and wire were touching for', touching, 'of 48000 samples')
`;
export const RATTLE = RATTLE_BODY('0  // they pass through each other: write the collision');
export const RATTLE_SOL = RATTLE_BODY('dent > 0 ? Kc * dent : 0  // a one-sided spring again');

// ------------------------------------------------------------------ 15 the voice, and the finish

const VOICE_BODY = (s, area, junction) => `// a voice: a pulse from the vocal folds, through a tube of sections (Kelly and Lochbaum, 1962)
let S = ${s}  // sections; sound crosses one in one sample, so each is 350 / 48000 m: 7.3 mm
let area = ${area}
let k = []  // one reflection for every join between two sections
for (let i = 0; i < S - 1; i++) k.push((area[i] - area[i + 1]) / (area[i] + area[i + 1]))
let R = new Float64Array(S), L = new Float64Array(S)  // the wave going to the lips, the wave coming back
let nr = new Float64Array(S), nl = new Float64Array(S)
let hz = 100, phase = 0, lastLip = 0

function glottis() {  // the vocal folds: open slowly, snap shut, stay shut (after Rosenberg, 1971)
  phase += hz / SR
  if (phase >= 1) phase -= 1
  if (phase < 0.4) return 0.5 * (1 - Math.cos(Math.PI * phase / 0.4))
  if (phase < 0.56) return Math.cos(Math.PI * (phase - 0.4) / 0.32)
  return 0
}

let out = [], loudest = 0
for (let n = 0; n < SR; n++) {
  nr[0] = glottis() + 0.9 * L[0]  // the folds end: nearly closed, so the returning wave bounces back
  for (let i = 0; i < S - 1; i++) {  // every join between section i and section i + 1
${junction}
  }
  let lip = R[S - 1]
  nl[S - 1] = -0.9 * lip  // the lips: an open end, like the clarinet's bell
  let t = R; R = nr; nr = t
  t = L; L = nl; nl = t
  out.push(lip - lastLip)  // what leaves the mouth is the change in pressure
  lastLip = lip
  loudest = Math.max(loudest, Math.abs(out[n]))
}
play(out.map(x => x * 0.5 / loudest))  // turned up to a comfortable level
`;
const KL_PLAIN = '    nr[i + 1] = R[i]  // straight through to the next section\n    nl[i] = L[i + 1]  // and straight back';
const KL_SCATTER = '    let w = k[i] * (R[i] - L[i + 1])  // what the change of width turns round\n    nr[i + 1] = R[i] + w\n    nl[i] = L[i + 1] + w';
export const VOICE = VOICE_BODY('12', 'new Array(S).fill(3)  // every section 3 square cm wide: a plain pipe', KL_PLAIN);
export const VOICE_SOL = VOICE_BODY('24', 'new Array(S).fill(3)  // every section 3 square cm wide: a plain pipe', KL_PLAIN);
const AH = '[0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]  // "ah": tight throat, open mouth';
export const VOWEL = VOICE_BODY('24', AH, KL_PLAIN);
export const VOWEL_SOL = VOICE_BODY('24', AH, KL_SCATTER);

const COUNT_TRIG = `static long trig = 0;  // counts every cosf and sinf
static float count_cos(float x) { trig++; return cosf(x); }
static float count_sin(float x) { trig++; return sinf(x); }
#define cosf count_cos
#define sinf count_sin
`;
const C_TIMING = `    long frames = 2 * SR;
    double sum = 0;
    clock_t t0 = clock();
    for (long n = 0; n < frames; n++) sum += fabsf(tick(n == 0 ? 1.0f : 0.0f));
    double ns = (double)(clock() - t0) / CLOCKS_PER_SEC * 1e9 / ((double)frames * MODES);
    printf("checksum %.2f\\n", sum);
    printf("trig calls %ld\\n", trig);
    printf("%.2f ns for one mode, one sample: %.0f modes would fill one core at 48 kHz\\n", ns, 1e9 / 48000 / ns);
    return 0;
}
`;
export const C_SLOW = `#include "wirewood.h"
#include <time.h>

// a bank of 64 modes, timed. It works. It is also several times slower than it has to be.
${COUNT_TRIG}
#define MODES 64
typedef struct { float w, r, g, s1, s2; } mode;  // one struct per mode: an array of structs
static mode m[MODES];

static float tick(float x)
{
    float out = 0;
    for (int i = 0; i < MODES; i++) {
        mode *p = &m[i];
        float y = 2 * p->r * cosf(p->w) * p->s1 - p->r * p->r * p->s2 + x * sinf(p->w) * p->g;
        p->s2 = p->s1;
        p->s1 = y;
        out += y;
    }
    return out;
}

int main(void)
{
    for (int i = 0; i < MODES; i++) {  // a stiff string (lesson 10): partial n at n * f0 * sqrt(1 + B n n)
        float n = i + 1, f = 110.0f * n * sqrtf(1 + 0.0004f * n * n);
        m[i].w = 2 * PI * f / SR;
        m[i].r = powf(0.001f, 1.0f / ((0.1f + 2.0f / n) * SR));
        m[i].g = 1.0f / n;
    }
${C_TIMING}`;
export const C_FAST = `#include "wirewood.h"
#include <time.h>

// a bank of 64 modes, timed: everything that never changes is worked out once
${COUNT_TRIG}
#define MODES 64
static float c1[MODES], c2[MODES], b[MODES];  // one array per number: a struct of arrays
static float s1[MODES], s2[MODES];  // the modes' memory

static float tick(float x)
{
    float out = 0;
    for (int i = 0; i < MODES; i++) {
        float y = c1[i] * s1[i] - c2[i] * s2[i] + x * b[i];
        s2[i] = s1[i];
        s1[i] = y;
        out += y;
    }
    return out;
}

int main(void)
{
    for (int i = 0; i < MODES; i++) {  // a stiff string (lesson 10): partial n at n * f0 * sqrt(1 + B n n)
        float n = i + 1, f = 110.0f * n * sqrtf(1 + 0.0004f * n * n);
        float w = 2 * PI * f / SR, r = powf(0.001f, 1.0f / ((0.1f + 2.0f / n) * SR));
        c1[i] = 2 * r * cosf(w);
        c2[i] = r * r;
        b[i] = sinf(w) / n;
    }
${C_TIMING}`;

const C_DENORMAL_BODY = guard => `#include "wirewood.h"

// one strike, then four seconds of what should be silence
#define MODES 32
static float c1[MODES], c2[MODES], b[MODES], s1[MODES], s2[MODES];

int main(void)
{
    for (int i = 0; i < MODES; i++) {
        float n = i + 1, w = 2 * PI * 150.0f * n / SR;
        float r = powf(0.001f, 1.0f / ((0.05f + 0.4f / n) * SR));  // short rings: gone in half a second
        c1[i] = 2 * r * cosf(w); c2[i] = r * r; b[i] = sinf(w) / n;
    }
    long tiny = 0;
    double loud = 0;
    for (long n = 0; n < 4 * SR; n++) {
        float x = n == 0 ? 1.0f : 0.0f, out = 0;
        for (int i = 0; i < MODES; i++) {
            float y = c1[i] * s1[i] - c2[i] * s2[i] + x * b[i];
${guard}            if (fpclassify(y) == FP_SUBNORMAL) tiny++;  // fpclassify says what kind of number a float is
            s2[i] = s1[i];
            s1[i] = y;
            out += y;
        }
        if (n < SR) loud += out * out;
    }
    printf("first second, rms %.5f\\n", sqrt(loud / SR));
    printf("subnormal numbers met: %ld\\n", tiny);
    return 0;
}
`;
export const C_DENORMAL = C_DENORMAL_BODY('');
export const C_DENORMAL_SOL = C_DENORMAL_BODY('            if (fabsf(y) < 1e-18f) y = 0;  // far below anything a speaker can play: call it silence\n');

const C_GLIDE_BODY = when => `#include "wirewood.h"

// a hard-plucked string as 24 modes, with lesson 14's pitch glide: the tuning changes as it rings
${COUNT_TRIG}
#define MODES 24
static float c1[MODES], c2[MODES], b[MODES], s1[MODES], s2[MODES];
static float rr[MODES];  // what's left of each mode after one sample (that never changes)

static void retune(float f0)  // new coefficients for a new pitch
{
    for (int i = 0; i < MODES; i++) {
        float w = 2 * PI * f0 * (i + 1) / SR;
        c1[i] = 2 * rr[i] * cosf(w);
        b[i] = sinf(w) / (i + 1);
    }
}

float sound(long n)
{
    if (n == 0)
        for (int i = 0; i < MODES; i++) {
            rr[i] = powf(0.001f, 1.0f / ((0.2f + 2.0f / (i + 1)) * SR));
            c2[i] = rr[i] * rr[i];
        }
    float glide = 1 + 0.04f * expf(-n / (0.25f * SR));  // 4% sharp at the pluck, settling in a quarter second
    ${when}
    float x = n == 0 ? 1.0f : 0.0f, out = 0;
    for (int i = 0; i < MODES; i++) {
        float y = c1[i] * s1[i] - c2[i] * s2[i] + x * b[i];
        s2[i] = s1[i];
        s1[i] = y;
        out += y;
    }
    if (n == 2 * SR - 1) printf("trig calls %ld\\n", trig);
    return out * 0.3f;
}
`;
export const C_GLIDE = C_GLIDE_BODY('retune(196.0f * glide);  // every sample');
export const C_GLIDE_SOL = C_GLIDE_BODY('if (n % 32 == 0) retune(196.0f * glide);  // 1500 times a second: the control rate');

const C_BODY_BODY = (refuse, guard, build) => `#include "wirewood.h"

// the capstone: a body of your own, as a bank of modes that is cheap, safe and in tune
${COUNT_TRIG}
#define MAXMODES 64
static float c1[MAXMODES], c2[MAXMODES], b[MAXMODES], s1[MAXMODES], s2[MAXMODES];
static int modes = 0;
static long tiny = 0;

// one mode: where it rings (Hz), how long (seconds to fall 60 dB), how loud
static void add_mode(float hz, float t60, float gain)
{
    if (modes >= MAXMODES) return;
${refuse}    float w = 2 * PI * hz / SR, r = powf(0.001f, 1.0f / (t60 * SR));
    c1[modes] = 2 * r * cosf(w);
    c2[modes] = r * r;
    b[modes] = sinf(w) * gain;
    modes++;
}

static void build(void)
{
${build}
}

float sound(long n)
{
    if (n == 0) build();
    float x = n < 24 ? (1 - cosf(2 * PI * n / 24)) / 24 : 0;  // a felt mallet: half a millisecond of push
    float out = 0;
    for (int i = 0; i < modes; i++) {
        float y = c1[i] * s1[i] - c2[i] * s2[i] + x * b[i];
${guard}        if (fpclassify(y) == FP_SUBNORMAL) tiny++;
        s2[i] = s1[i];
        s1[i] = y;
        out += y;
    }
    if (n == 2 * SR - 1) printf("REPORT modes %d trig %ld subnormal %ld\\n", modes, trig, tiny);
    return out * 0.25f;
}
`;
export const C_BODY = C_BODY_BODY('', '', `    // describe your body here: one add_mode(hz, t60, gain) for every mode
    add_mode(220.0f, 1.5f, 1.0f);`);
export const C_BODY_SOL = C_BODY_BODY('    if (hz >= SR / 2) return;  // 48 kHz can\'t hold it: it would fold back as a ghost\n',
  '        if (fabsf(y) < 1e-18f) y = 0;  // silence, before the numbers go subnormal\n',
  `    // a small steel plate, hinged, 1.5 times as wide as tall (lesson 13)
    const float f11 = 180.0f, a = 1.5f;
    for (int m = 1; m <= 8; m++)
        for (int n = 1; n <= 6; n++) {
            float f = f11 * (m * m / (a * a) + n * n) / (1 / (a * a) + 1);
            float shape = sinf(m * PI * 0.31f) * sinf(n * PI * 0.37f);  // struck off-centre
            add_mode(f, 0.06f + 1.5f / (1 + f / 400), shape / (m * n));
        }`);

// ------------------------------------------------------------------ puzzles

export const P_A440_SOL = `// a grid string that must play exactly 440 Hz
let f0 = 440
let N = Math.floor(SR / (2 * f0))  // whole spaces only: round down, never up
let lam = 2 * f0 * N / SR  // and let lambda carry the fraction
print('N =', N, ' lambda =', lam)
let u = new Float64Array(N + 1), prev = new Float64Array(N + 1), next = new Float64Array(N + 1)
for (let i = 1; i < N; i++) { let p = 0.23 * N; u[i] = prev[i] = i < p ? i / p : (N - i) / (N - p) }

let s = sound(n => {
  for (let i = 1; i < N; i++) {
    ${SCHEME}
  }
  let t = prev; prev = u; u = next; next = t
  return u[N - 1] * N * 0.1
}, 1)
print('it rings at', ear.peak(s, 400, 480), 'Hz')
`;
export const P_A440 = swap(swap(P_A440_SOL, 'let N = Math.floor(SR / (2 * f0))  // whole spaces only: round down, never up', 'let N = Math.round(SR / (2 * f0))  // 54.5 spaces, rounded'),
  'let lam = 2 * f0 * N / SR  // and let lambda carry the fraction', 'let lam = 1  // the perfect Courant number');

export const P_THREE_SOL = swap(swap(BAR_MODES_SOL, 'let strikeAt = 1 / 3, listenAt = 0.07', 'let strikeAt = 0.5, listenAt = 1 / 3'),
  '// a bar as modes: mode p of a hinged bar has the shape sin(p * pi * x), x from 0 to 1 along it',
  '// a hinged bar, eight modes. Where do you hit it, and where do you listen?');
export const P_THREE = swap(P_THREE_SOL, 'let strikeAt = 0.5, listenAt = 1 / 3', 'let strikeAt = 0.31, listenAt = 0.07');
