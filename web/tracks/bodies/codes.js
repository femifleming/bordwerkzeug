// The programs the bodies lessons start from (and their answers). Plain text, no page:
// node tests import this file too.

// ------------------------------------------------------------------ 1 a mass on a spring

export const SPRING = `// a mass on a spring, moved one tiny step of time at a time
let m = 1  // mass: how heavy it is
let k = (2 * Math.PI * 220) ** 2  // stiffness: how hard the spring pulls
let dt = 1 / SR  // one step of time: 1/48000 of a second
let x = 1  // displacement: how far from rest (we start it pulled out)
let v = 0  // velocity: how fast it moves, and which way

sound(n => {
  let force = -k * x  // the spring pulls back towards rest
  let a = force / m  // acceleration = force / mass (Newton)
  v = v + a * dt  // acceleration changes the velocity a little...
  x = x + v * dt  // ...and velocity changes the displacement a little
  show(x)
  return x * 0.5
}, 1)
`;
export const SPRING_330 = SPRING.replace('(2 * Math.PI * 220) ** 2', '(2 * Math.PI * 330) ** 2');

export const EULER = SPRING.replace(`  let force = -k * x  // the spring pulls back towards rest
  let a = force / m  // acceleration = force / mass (Newton)
  v = v + a * dt  // acceleration changes the velocity a little...
  x = x + v * dt  // ...and velocity changes the displacement a little`,
`  let a = -k * x / m  // the pull, as before
  x = x + v * dt  // move with the old velocity first...
  v = v + a * dt  // ...then change the velocity`);
export const EULER_FIXED = SPRING.replace(`  let force = -k * x  // the spring pulls back towards rest
  let a = force / m  // acceleration = force / mass (Newton)
  v = v + a * dt  // acceleration changes the velocity a little...
  x = x + v * dt  // ...and velocity changes the displacement a little`,
`  let a = -k * x / m  // the pull, as before
  v = v + a * dt  // change the velocity first...
  x = x + v * dt  // ...then move with the new one`);

export const DAMPED = SPRING
  .replace('let v = 0  // velocity: how fast it moves, and which way',
    'let v = 0  // velocity: how fast it moves, and which way\nlet c = 0  // damping: how much the air (or anything) slows it')
  .replace('  let force = -k * x  // the spring pulls back towards rest',
    '  let force = -k * x - c * v  // the spring pulls back; damping drags against the motion');
export const DAMPED_SOL = DAMPED.replace('let c = 0  ', 'let c = 20 ');

// ------------------------------------------------------------------ 2 the pluck (Karplus-Strong)

export const KS = `// a delay line: an array the sound goes round and round in
let N = 100  // how long it is, in samples
let buf = []
for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)  // fill it with noise: the pluck
let at = 0  // where we're reading

sound(n => {
  let y = buf[at]  // take the oldest sample out...
  buf[at] = y  // ...and put it straight back
  at = (at + 1) % N  // step along; % N wraps round to 0 at the end
  if (n % 20 === 0) show(buf)
  return y * 0.5
}, 1)
`;
export const KS_220 = KS.replace('let N = 100 ', 'let N = 218 ');
export const KS_AVG = KS_220.replace('  buf[at] = y  // ...and put it straight back',
  '  buf[at] = 0.996 * 0.5 * (y + buf[(at + 1) % N])  // ...averaged with its neighbour, a little quieter').replace('}, 1)', '}, 2)');
export const KS_NOTE = KS_AVG.replace('let N = 218  // how long it is, in samples',
  'let note = 57  // a MIDI note: 57 is the A below middle C (220 Hz)\nlet N = Math.round(SR / mtof(note) + 0.5)  // its length: SR / Hz, plus the half sample the averaging takes')
  .replace("for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)  // fill it with noise: the pluck",
    "for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)  // fill it with noise: the pluck\nprint('aiming for', mtof(note), 'Hz; the string is', N, 'samples long')");
export const KS_NOTE_SOL = KS_NOTE.replace('let note = 57 ', 'let note = 64 ');
export const KS_SOFT = KS_AVG.replace("for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)  // fill it with noise: the pluck",
  "for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)  // fill it with noise: the pluck\n// the pick: smooth the noise here for a softer pluck");
export const KS_SOFT_SOL = KS_SOFT.replace('// the pick: smooth the noise here for a softer pluck',
  '// the pick: smooth the noise here for a softer pluck\nfor (let i = 1; i < N; i++) buf[i] = 0.5 * (buf[i] + buf[i - 1])\nfor (let i = 1; i < N; i++) buf[i] = 0.5 * (buf[i] + buf[i - 1])');

// ------------------------------------------------------------------ 3 the waveguide string

export const WG = `// a string as two travelling waves (d'Alembert saw this in 1747)
let M = 109  // steps from one end of the string to the other
let R = new Array(M).fill(0)  // the wave moving right, towards the bridge
let L = new Array(M).fill(0)  // the wave moving left, towards the nut
let pluckAt = 0.2  // where you pluck: 0 is the nut, 1 the bridge

// pull the string into a triangle and let go: half the shape sets off each way
for (let k = 0; k < M; k++) {
  let p = pluckAt * M
  let y = k < p ? k / p : (M - k) / (M - p)
  R[k] = y / 2
  L[k] = y / 2
}

sound(n => {
  let toBridge = R[M - 1], toNut = L[0]  // what has reached each end
  for (let k = M - 1; k > 0; k--) R[k] = R[k - 1]  // everything moves one step right...
  for (let k = 0; k < M - 1; k++) L[k] = L[k + 1]  // ...or one step left
  R[0] = -toNut  // the nut: bounce back, upside down
  L[M - 1] = -toBridge * 0.995  // the bridge: the same, losing a little
  if (n < 3000 && n % 2 === 0) show(R.map((r, k) => r + L[k]))  // the string: both waves added
  return toBridge * 0.5
}, 1.5)
`;
export const WG_MID = WG.replace('let pluckAt = 0.2 ', 'let pluckAt = 0.5 ');
export const WG_LOSS = WG.replace('let pluckAt = 0.2  // where you pluck: 0 is the nut, 1 the bridge',
  'let pluckAt = 0.2  // where you pluck: 0 is the nut, 1 the bridge\nlet last = 0  // the last sample that reached the bridge');
export const WG_LOSS_SOL = WG_LOSS.replace('  L[M - 1] = -toBridge * 0.995  // the bridge: the same, losing a little',
  '  L[M - 1] = -0.5 * (toBridge + last) * 0.999  // the bridge: averaged, so the highs lose more\n  last = toBridge');
export const WG_TUNE = `// tuning a waveguide between the samples
let hz = 1100
let M = Math.ceil(SR / hz / 2)  // rounded up: the loop (2 * M) is a little too long
let frac = 2 * M - SR / hz  // how much too long, in samples (between 0 and 2)
print('the loop wants', SR / hz, 'samples; it has', 2 * M, '; too long by', frac)
let R = new Array(M).fill(0), L = new Array(M).fill(0)
for (let k = 0; k < M; k++) {
  let p = 0.2 * M
  let y = k < p ? k / p : (M - k) / (M - p)
  R[k] = y / 2
  L[k] = y / 2
}

sound(n => {
  let toBridge = R[M - 1]  // read exactly at the end: whole samples only
  let toNut = L[0]
  for (let k = M - 1; k > 0; k--) R[k] = R[k - 1]
  for (let k = 0; k < M - 1; k++) L[k] = L[k + 1]
  R[0] = -toNut
  L[M - 1] = -toBridge * 0.998
  return toBridge * 0.5
}, 1)
`;
export const WG_TUNE_SOL = WG_TUNE.replace('  let toBridge = R[M - 1]  // read exactly at the end: whole samples only',
  '  let toBridge = R[M - 1] * (1 - frac) + R[M - 2] * frac  // read a little before the end');

// ------------------------------------------------------------------ 4 modes

export const MODE = `// one mode: a mass on a spring again, solved exactly, as a filter (a two-pole resonator)
let f = 440  // its frequency, in Hz
let t60 = 1.5  // seconds to fall 60 decibels (to a thousandth)
let w = 2 * Math.PI * f / SR  // how far round the circle it turns each sample
let r = Math.pow(0.001, 1 / (t60 * SR))  // how much of it is left after each sample
let y1 = 0, y2 = 0  // its memory: the last two outputs

sound(n => {
  let x = n === 0 ? 1 : 0  // the strike: a single 1, then nothing
  let y = 2 * r * Math.cos(w) * y1 - r * r * y2 + x * Math.sin(w)
  y2 = y1
  y1 = y
  return y * 0.5
}, 2)
`;
export const MODE_SOL = MODE.replace('let f = 440 ', 'let f = 330 ').replace('let t60 = 1.5 ', 'let t60 = 4.0 ');

const BANK = (ratios, t60s, amps, strike = 'n === 0 ? 1 : 0', comment = 'a free bar (Rayleigh): a marimba, a glockenspiel') => `// a bank of modes: every one a resonator, all struck at once
let f0 = 220
let ratios = [${ratios}]  // ${comment}
let t60s =   [${t60s}]
let amps =   [${amps}]
let modes = ratios.map((q, i) => ({
  w: 2 * Math.PI * f0 * q / SR,
  r: Math.pow(0.001, 1 / (t60s[i] * SR)),
  g: amps[i],
  y1: 0, y2: 0,
}))

sound(n => {
  let x = ${strike}
  let out = 0
  for (let m of modes) {
    let y = 2 * m.r * Math.cos(m.w) * m.y1 - m.r * m.r * m.y2 + x * Math.sin(m.w) * m.g
    m.y2 = m.y1
    m.y1 = y
    out += y
  }
  return out * 0.3
}, 2)
`;
export const BAR = BANK('1, 2.756, 5.404, 8.933', '1.2, 0.6, 0.3, 0.15', '1, 0.5, 0.3, 0.2');
export const BAR5 = BANK('1, 2.756, 5.404, 8.933, 13.34', '1.2, 0.6, 0.3, 0.15, 0.1', '1, 0.5, 0.3, 0.2, 0.15');
export const BELL = BANK('0.5, 1, 1.2, 1.5, 2, 2.5, 3', '4, 3, 2.5, 2, 1.6, 1.2, 0.8', '0.6, 0.8, 0.7, 0.5, 1, 0.4, 0.3', undefined, 'a church bell: hum, prime, tierce, quint, nominal...');
export const BELL_STRIKE = BELL;
export const BELL_STIR = BANK('0.5, 1, 1.2, 1.5, 2, 2.5, 3', '4, 3, 2.5, 2, 1.6, 1.2, 0.8', '0.6, 0.8, 0.7, 0.5, 1, 0.4, 0.3', 'n < SR ? (Math.random() * 2 - 1) * 0.03 : 0', 'a church bell: hum, prime, tierce, quint, nominal...');

// ------------------------------------------------------------------ 5 a drum skin

export const DRUM = `// a drum skin: a grid of points, each pulled by its four neighbours
let G = 16  // 16 x 16 points; the outside ring is the rim (it never moves)
let u = new Float32Array(G * G)  // where each point is now: its displacement
let prev = new Float32Array(G * G)  // where it was one step ago
let next = new Float32Array(G * G)  // where it will be
let c2 = 0.03  // tension: how far a wave gets in one step (squared)
let loss = 0.9999  // a little damping every step
let mass = new Float32Array(G * G).fill(1)  // how heavy each point is
// (the syahi goes here)

// the strike: press a small patch down, then let go
for (let y = 4; y <= 6; y++) for (let x = 5; x <= 7; x++) { u[y * G + x] = 1; prev[y * G + x] = 1 }

sound(n => {
  for (let y = 1; y < G - 1; y++) {
    for (let x = 1; x < G - 1; x++) {
      let i = y * G + x  // the point's place in the flat array
      let pull = u[i - 1] + u[i + 1] + u[i - G] + u[i + G] - 4 * u[i]  // the neighbours, minus me
      next[i] = (2 * u[i] - prev[i] + c2 / mass[i] * pull) * loss
    }
  }
  let t = prev; prev = u; u = next; next = t  // now becomes before; next becomes now
  if (n % 4 === 0) show(u, G)
  return u[4 * G + 4]  // listen at one point near the edge
}, 1)
`;
export const DRUM_EDGE = DRUM.replace('let c2 = 0.03 ', 'let c2 = 0.5  ');
export const DRUM_LOW = DRUM.replace('let c2 = 0.03 ', 'let c2 = 0.008');
export const DRUM_SYAHI = DRUM.replace('// (the syahi goes here)',
  `// the syahi: the black paste in the middle of a tabla's dayan makes those points heavier
let mid = (G - 1) / 2
for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
  if ((x - mid) ** 2 + (y - mid) ** 2 < 9) mass[y * G + x] = 4
}`);

// ------------------------------------------------------------------ 6 the bow

export const GRIP = `// the bow's grip: how much of the speed difference it passes on, for each difference
function grip(dv, slope) {
  return Math.min(1, Math.pow(Math.abs(dv * slope) + 0.75, -4))
}

let slope = 4  // smaller slope = more bow pressure
let curve = []
for (let i = 0; i <= 200; i++) curve.push(grip(i / 100 - 1, slope))  // dv from -1 to 1
show(curve)
print('sticking (dv = 0):', grip(0, slope), '  sliding (dv = 0.5):', grip(0.5, slope))
`;
export const GRIP_SOL = GRIP.replace('let slope = 4 ', 'let slope = 2 ');

export const BOW = `// a bowed string: two delay lines meeting at the bow (McIntyre, Schumacher, Woodhouse; Smith)
let hz = 196  // a violin's open G
let N = SR / hz  // samples for one trip along the string and back
let beta = 0.13  // where the bow is: 0.13 of the way from the bridge
let bridge = new Array(Math.round(N * beta)).fill(0)  // bow to bridge and back
let neck = new Array(Math.round(N * (1 - beta))).fill(0)  // bow to nut and back
let bi = 0, ni = 0, lp = 0

function grip(dv, slope) {
  return Math.min(1, Math.pow(Math.abs(dv * slope) + 0.75, -4))
}

sound(n => {
  let bowSpeed = 0.3
  let fromBridge = bridge[bi], fromNut = neck[ni]  // the waves arriving back at the bow
  lp = 0.6 * lp + 0.4 * fromBridge  // the string's losses: a soft lowpass
  let bridgeRefl = -lp * 0.995, nutRefl = -fromNut  // both ends bounce them back, upside down
  let stringVel = bridgeRefl + nutRefl  // how fast the string moves under the bow
  let dv = bowSpeed - stringVel  // the bow's speed against the string's
  let push = dv * grip(dv, 3)  // grips: passes it on; slips: hardly at all
  neck[ni] = bridgeRefl + push
  bridge[bi] = nutRefl + push
  bi = (bi + 1) % bridge.length
  ni = (ni + 1) % neck.length
  return fromBridge * 0.5
}, 2)
`;
export const BOW_LIFT = BOW.replace('  let bowSpeed = 0.3', '  let bowSpeed = n < SR ? 0.3 : 0  // bow for one second, then lift');
export const BOW_PONT = BOW.replace('let beta = 0.13 ', 'let beta = 0.06 ');

// ------------------------------------------------------------------ 7 scanned synthesis

export const SCAN = `// scanned synthesis (Verplank, Mathews, Shaw): a slow ring of masses, read fast as a wave
let K = 32  // masses in the ring
let x = [], v = []
for (let i = 0; i < K; i++) {
  x.push(Math.exp(-((i - 8) ** 2) / 6) - Math.exp(-((i - 24) ** 2) / 6))  // a bump up, a bump down
  v.push(0)
}
let stiff = 0.002, centre = 0.0004, damp = 0.0008  // springs to the neighbours, to rest, and drag
let hz = 110, phase = 0

function move() {  // one slow step of the ring (1000 a second: hand speed)
  let a = []
  for (let i = 0; i < K; i++) {
    let left = x[(i + K - 1) % K], right = x[(i + 1) % K]
    a.push(stiff * (left + right - 2 * x[i]) - centre * x[i] - damp * v[i])
  }
  for (let i = 0; i < K; i++) { v[i] += a[i]; x[i] += v[i] }
}

sound(n => {
  if (n % 48 === 0) { move(); if (n % 240 === 0) show(x, 'ring') }
  phase = (phase + hz / SR) % 1  // the scanner goes round the ring hz times a second
  let p = phase * K, i = Math.floor(p), f = p - i
  return 0.5 * (x[i] * (1 - f) + x[(i + 1) % K] * f)  // read between two masses
}, 3)
`;
export const SCAN_220 = SCAN.replace('let hz = 110,', 'let hz = 220,');
export const SCAN_PUSH = SCAN.replace("  if (n % 48 === 0) { move(); if (n % 240 === 0) show(x, 'ring') }",
  "  if (n > 0 && n % SR === 0) for (let i = 3; i < 7; i++) v[i] += 0.04  // a hand pushes the ring\n  if (n % 48 === 0) { move(); if (n % 240 === 0) show(x, 'ring') }");

// ------------------------------------------------------------------ 8 the sitar

export const TARAF = `// one played string and three taraf (sympathetic) strings, all on one bridge
function string(N, loss) {
  return { buf: new Float32Array(N), at: 0, before: 0, loss }
}
function tick(s, input) {  // one step of a string, with something shaking it
  let next = (s.at + 1) % s.buf.length
  let y = s.buf[s.at]
  s.buf[s.at] = s.loss * (0.25 * s.before + 0.5 * y + 0.25 * s.buf[next]) + input
  s.before = y
  s.at = next
  return y
}

let main = string(216, 0.998)  // Sa: 48000 / 216 = 222.2 Hz
for (let i = 0; i < 216; i++) main.buf[i] = Math.random() * 2 - 1  // pluck it
let avg = main.buf.reduce((a, b) => a + b) / 216
for (let i = 0; i < 216; i++) main.buf[i] -= avg  // (a string can't sag: no average)
let taraf = [108, 144, 162].map(N => string(N, 0.999))  // upper Sa, Pa, Ma: 216/2, 216/1.5, 216/(4/3)
let drive = 0  // how much the bridge shakes them

sound(n => {
  if (n === SR / 2) main.loss = 0.9  // half a second in, your hand stops the played string
  let bridge = tick(main, 0)
  let sym = 0
  for (let s of taraf) sym += tick(s, bridge * drive)
  return 0.4 * bridge + 0.6 * sym
}, 2)
`;
export const TARAF_ON = TARAF.replace('let drive = 0 ', 'let drive = 0.01 ');
export const TARAF_PA = TARAF_ON.replace('[108, 144, 162]', '[108, 144, 162, 72]');

export const JAWARI = `// the jawari: a string that hits its bridge
let M = 163  // Sa, lower: 48000 / 326 = 147 Hz
let R = new Float32Array(M), L = new Float32Array(M)
let strength = 1  // how hard you pluck
for (let k = 0; k < M; k++) {
  let p = 0.3 * M
  let y = strength * (k < p ? k / p : (M - k) / (M - p))
  R[k] = y / 2
  L[k] = y / 2
}
let floor = 0.1  // how far below the string the bridge's surface is
let last = 0, hx = 0, hy = 0

sound(n => {
  let toBridge = R[M - 1], toNut = L[0]
  for (let k = M - 1; k > 0; k--) R[k] = R[k - 1]
  for (let k = 0; k < M - 1; k++) L[k] = L[k + 1]
  R[0] = -toNut
  // the jawari goes here
  let lp = 0.8 * toBridge + 0.2 * last; last = toBridge  // the bridge's loss filter
  hy = lp - hx + 0.9995 * hy; hx = lp  // keeps the string centred (no drift)
  L[M - 1] = -hy * 0.999
  return hy
}, 2)
`;
export const JAWARI_SOL = JAWARI.replace('  // the jawari goes here',
  '  if (toBridge < -floor) toBridge = -floor - (toBridge + floor) * 0.5  // below the surface? bounce off it');
export const JAWARI_SOFT = JAWARI_SOL.replace('let strength = 1 ', 'let strength = 0.3 ');

// ------------------------------------------------------------------ 9 the real thing: C and a plug-in

export const C_KS = `#include "wirewood.h"

// Karplus-Strong in C: the same lines as your JavaScript, with types
#define N 218  // the delay line's length: 48000 / 217.5 = 220.7 Hz
static float buf[N];  // static: kept between calls (and all zero to start)
static int at = 0;

float sound(long n)
{
    if (n == 0)  // the pluck: fill it with noise
        for (int i = 0; i < N; i++) buf[i] = rnd() * 2 - 1;
    int next = (at + 1) % N;
    float y = buf[at];
    buf[at] = 0.996f * 0.5f * (y + buf[next]);
    at = next;
    return y * 0.5f;
}
`;
export const C_KS_330 = C_KS.replace('#define N 218  // the delay line\'s length: 48000 / 217.5 = 220.7 Hz',
  '#define N 146  // the delay line\'s length: 48000 / 145.5 = 329.9 Hz');

export const C_BAR = `#include "wirewood.h"

// a bank of modes in C: one struct per mode
typedef struct {
    float w, r, g;  // turn per sample, what's left per sample, loudness
    float y1, y2;  // its memory: the last two outputs
} mode;

#define MODES 4
static mode m[MODES];
static const float ratio[MODES] = { 1.0f, 2.756f, 5.404f, 8.933f };  // a free bar
static const float t60[MODES]   = { 1.5f, 0.8f, 0.4f, 0.2f };
static const float amp[MODES]   = { 1.0f, 0.5f, 0.3f, 0.2f };

float sound(long n)
{
    const float f0 = 220.0f;
    if (n == 0)
        for (int i = 0; i < MODES; i++) {
            m[i].w = 2 * PI * f0 * ratio[i] / SR;
            m[i].r = powf(0.001f, 1.0f / (t60[i] * SR));
            m[i].g = amp[i];
        }
    float x = n == 0 ? 1.0f : 0.0f;  // the strike
    float out = 0;
    for (int i = 0; i < MODES; i++) {
        mode *p = &m[i];  // p points at one mode; -> reaches inside it
        float y = 2 * p->r * cosf(p->w) * p->y1 - p->r * p->r * p->y2 + x * sinf(p->w) * p->g;
        p->y2 = p->y1;
        p->y1 = y;
        out += y;
    }
    return out * 0.3f;
}
`;
export const C_BELL = C_BAR.replace('#define MODES 4', '#define MODES 5')
  .replace('static const float ratio[MODES] = { 1.0f, 2.756f, 5.404f, 8.933f };  // a free bar', 'static const float ratio[MODES] = { 0.5f, 1.0f, 1.2f, 1.5f, 2.0f };  // a bell')
  .replace('static const float t60[MODES]   = { 1.5f, 0.8f, 0.4f, 0.2f };', 'static const float t60[MODES]   = { 4.0f, 3.0f, 2.5f, 2.0f, 1.6f };')
  .replace('static const float amp[MODES]   = { 1.0f, 0.5f, 0.3f, 0.2f };', 'static const float amp[MODES]   = { 0.6f, 0.8f, 0.7f, 0.5f, 1.0f };');

export const PLUCKBOX = `// name: Pluckbox
// kind: synth
// param: decay   Decay   0.9   0.9999  0.996
// param: volume  Volume  0     1       0.6

// ---- members: memory kept between blocks
float buf[2048] = {};  // the string: a delay line (long enough for 24 Hz)
int len = 100, at = 0;
float wasGate = 0;
unsigned seed = 1;

// ---- process: runs for every block
const float decay = p("decay"), volume = p("volume");
if (gate > 0 && wasGate == 0) {  // a key went down: pluck
    len = std::max(2, std::min(2047, (int) std::lround(sr / hz + 0.5f)));
    for (int k = 0; k < len; k++) {
        seed = seed * 1664525u + 1013904223u;  // a tiny random number maker
        buf[k] = (seed >> 8) / 8388608.0f - 1.0f;  // -1 to 1
    }
    at = 0;
}
wasGate = gate;
for (int i = 0; i < n; i++) {
    int next = (at + 1) % len;
    float y = buf[at];
    buf[at] = decay * y;  // round and round: not a string yet
    at = next;
    left[i] = right[i] = y * velocity * volume;
}
`;
export const PLUCKBOX_SOL = PLUCKBOX.replace('    buf[at] = decay * y;  // round and round: not a string yet',
  '    buf[at] = decay * 0.5f * (y + buf[next]);  // averaged with its neighbour: a string');

// ------------------------------------------------------------------ puzzles

export const P_STRUM = `// three plucks into one long tape, a quarter of a second apart
let out = new Float32Array(SR * 2)

function pluck(hz, startSeconds) {
  // make a Karplus-Strong string at hz and add it into out, starting at startSeconds
}

play(out)
`;
export const P_STRUM_SOL = `// three plucks into one long tape, a quarter of a second apart
let out = new Float32Array(SR * 2)

function pluck(hz, startSeconds) {
  let N = Math.round(SR / hz + 0.5)
  let buf = []
  for (let i = 0; i < N; i++) buf.push(Math.random() * 2 - 1)
  let at = 0
  for (let n = Math.round(startSeconds * SR); n < out.length; n++) {
    let next = (at + 1) % N
    let y = buf[at]
    buf[at] = 0.996 * 0.5 * (y + buf[next])
    at = next
    out[n] += y * 0.3
  }
}

pluck(220, 0)
pluck(277.2, 0.25)
pluck(329.6, 0.5)
play(out)
`;
export const P_MUTE = KS_AVG.replace('  let y = buf[at]  // take the oldest sample out...',
  '  // half a second in, rest your palm on the string\n  let y = buf[at]  // take the oldest sample out...');
export const P_MUTE_SOL = P_MUTE.replace('  buf[at] = 0.996 * 0.5 * (y + buf[(at + 1) % N])',
  '  let loss = n < SR / 2 ? 0.996 : 0.95\n  buf[at] = loss * 0.5 * (y + buf[(at + 1) % N])');
export const P_GLOCK = BAR.replace('let f0 = 220', 'let f0 = 440');
export const P_GLOCK_SOL = BAR.replace('let f0 = 220', 'let f0 = 880');
export const P_OCTAVE_SOL = KS_AVG.replace('let N = 218 ', 'let N = 110 ');
export const C_LOW = C_KS.replace('#define N 218  // the delay line\'s length: 48000 / 217.5 = 220.7 Hz',
  '#define N 437  // the delay line\'s length: 48000 / 436.5 = 110 Hz').replace('0.996f * 0.5f', '0.998f * 0.5f');

// ------------------------------------------------------------------ the playground

export const PLAYGROUND = `// a small sitar and a small tabla, made of everything in bodies
// (run it; then change the raga, the rhythm, the jawari, the taraf)

// ---- strings (lesson 8): three-neighbour strings, exactly N long
function string(N, loss) { return { buf: new Float32Array(N), at: 0, before: 0, loss } }
function tick(s, input, floor = 9) {
  let next = (s.at + 1) % s.buf.length
  let y = s.buf[s.at]
  let z = s.loss * (0.25 * s.before + 0.5 * y + 0.25 * s.buf[next]) + input
  if (z < -floor) z = -floor - (z + floor) * 0.5  // the jawari: bounce off the bridge
  s.buf[s.at] = z
  s.before = y
  s.at = next
  return y
}
function pluck(s, strength) {
  let sum = 0
  for (let i = 0; i < s.buf.length; i++) { s.buf[i] = (Math.random() * 2 - 1) * strength; sum += s.buf[i] }
  for (let i = 0; i < s.buf.length; i++) s.buf[i] -= sum / s.buf.length
}

// Sa is a string 216 samples long (222 Hz). Bhupali: Sa Re Ga Pa Dha
let raga = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2]
let phrase = [0, 1, 2, 3, 2, 4, 3, 5, 3, 2, 1, 0]  // which swara, in turn
let taraf = [216, 108, 144, 192, 173, 130].map(N => string(N, 0.9993))
let main = string(216, 0.997)
let floor = 0.25  // the jawari: lower = more buzz

// ---- the tabla (lesson 4): two banks of modes
function drum(f0, ratios, t60s) {
  return ratios.map((q, i) => ({ w: 2 * Math.PI * f0 * q / SR, r: Math.pow(0.001, 1 / (t60s[i] * SR)), y1: 0, y2: 0 }))
}
let dayan = drum(222.2, [1, 2, 3, 4, 5], [0.8, 0.5, 0.35, 0.25, 0.2])  // Raman: the loaded head is harmonic
let bayan = drum(98, [1, 1.59, 2.14], [0.9, 0.4, 0.25])  // the bass drum: a plain membrane
let bols = 'dha dhin dhin dha dha dhin dhin dha dha tin tin ta ta dhin dhin dha'.split(' ')  // teentaal
function ring(bank, hit) {
  let out = 0
  for (let m of bank) {
    let y = 2 * m.r * Math.cos(m.w) * m.y1 - m.r * m.r * m.y2 + hit * Math.sin(m.w)
    m.y2 = m.y1; m.y1 = y; out += y
  }
  return out
}

let beat = Math.round(SR * 0.3)
sound(n => {
  let step = Math.floor(n / beat)
  if (n % beat === 0) {
    if (step % 2 === 0 && step / 2 < phrase.length) {
      main = string(Math.round(216 / raga[phrase[step / 2]]), 0.997)
      pluck(main, 0.8)
    }
  }
  let y = tick(main, 0, floor)
  let sym = 0
  for (let s of taraf) sym += tick(s, y * 0.004)

  let bol = bols[step % 16], hit = n % beat === 0 ? 1 : 0
  let open = bol === 'dha' || bol === 'dhin' || bol === 'ta'
  let tabla = ring(dayan, open ? hit * 0.6 : hit * 0.2) + ring(bayan, bol.startsWith('dh') ? hit * 0.8 : 0)
  if (n % 32 === 0) show(main.buf)  // watch the played string
  return 0.2 * y + 0.25 * sym + 0.18 * tabla
}, 8)
`;
