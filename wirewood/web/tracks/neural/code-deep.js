// neural, the deep chapter: the code each step starts from (…_START) and a solution that passes its check.
// Same pattern as code.js: kept apart from lessons-deep.js so the lessons read as prose there.
const C = String.raw;
/** put a solution where a starter says "your turn"; throws if the marker isn't there (so a typo can't hide) */
const fill = (code, pairs) => pairs.reduce((s, [from, to]) => {
  if (!s.includes(from)) throw new Error('code-deep: marker not found: ' + from.slice(0, 50));
  return s.replace(from, () => to);
}, code);

// ================================================================== better ways downhill

const RAVINE = `// the loss surface: a ravine. Gentle along p[0], a hundred times steeper along p[1]
function loss(p) {
  return 0.5 * (p[0] * p[0] + 100 * p[1] * p[1])
}
function grad(p) {
  return [p[0], 100 * p[1]]                 // the slope for each of the two parameters
}

// walk downhill from the same start with any step rule. A rule gets the parameters p, their
// gradient g and its own state s (its settings, and whatever it remembers), and moves p
function descend(rule, s, steps) {
  let p = [-4, 1], trail = [p.slice()], losses = [loss(p)]     // p.slice(): a copy of p as it is now
  for (let t = 0; t < steps; t++) {
    rule(p, grad(p), s)
    trail.push(p.slice())
    losses.push(loss(p))
  }
  return { trail: trail, losses: losses, end: loss(p) }
}

function sgd(p, g, s) {                     // plain gradient descent, as in lesson 1
  for (let i = 0; i < p.length; i++) p[i] -= s.rate * g[i]
}
`;
const MOM_OPEN = `
function momentum(p, g, s) {
  for (let i = 0; i < p.length; i++) {
    // your turn, two lines:
    //   s.m[i] keeps s.mu of itself and adds g[i]        (the velocity)
    //   p[i] goes down by s.rate times s.m[i]
  }
}
`;
const MOM = fill(MOM_OPEN, [[`    // your turn, two lines:
    //   s.m[i] keeps s.mu of itself and adds g[i]        (the velocity)
    //   p[i] goes down by s.rate times s.m[i]`, `    s.m[i] = s.mu * s.m[i] + g[i]
    p[i] -= s.rate * s.m[i]`]]);
const MOM_TRY = `
let plain = descend(sgd, { rate: 0.018 }, 100)
let rolling = descend(momentum, { rate: 0.018, mu: 0.9, m: [0, 0] }, 100)

boundary((x, y) => Math.min(1, Math.sqrt(loss([x, y])) / 8))    // the ravine, shaded
path(plain.trail)
path(rolling.trail)
curve(plain.losses, 'plain')
curve(rolling.losses, 'momentum')
print('after 100 steps   plain:', plain.end, '  momentum:', rolling.end)
`;
export const L12_MOM_START = RAVINE + MOM_OPEN + MOM_TRY;
export const L12_MOM = RAVINE + MOM + MOM_TRY;

const RMS_OPEN = `
function rmsprop(p, g, s) {
  for (let i = 0; i < p.length; i++) {
    // your turn, two lines:
    //   s.v[i] keeps s.decay of itself and adds (1 - s.decay) of g[i] * g[i]     (how big this slope usually is, squared)
    //   p[i] goes down by s.rate * g[i] / (Math.sqrt(s.v[i]) + s.eps)
  }
}
`;
const RMSP = fill(RMS_OPEN, [[`    // your turn, two lines:
    //   s.v[i] keeps s.decay of itself and adds (1 - s.decay) of g[i] * g[i]     (how big this slope usually is, squared)
    //   p[i] goes down by s.rate * g[i] / (Math.sqrt(s.v[i]) + s.eps)`, `    s.v[i] = s.decay * s.v[i] + (1 - s.decay) * g[i] * g[i]
    p[i] -= s.rate * g[i] / (Math.sqrt(s.v[i]) + s.eps)`]]);
const ADAM_OPEN = `
function adam(p, g, s) {
  s.t++                                     // which step this is: 1, 2, 3 ...
  for (let i = 0; i < p.length; i++) {
    // your turn, five lines:
    //   s.m[i] keeps s.b1 of itself and adds (1 - s.b1) of g[i]
    //   s.v[i] keeps s.b2 of itself and adds (1 - s.b2) of g[i] * g[i]
    //   let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t))        the bias correction
    //   let vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
    //   p[i] goes down by s.rate * mhat / (Math.sqrt(vhat) + s.eps)
  }
}
`;
const ADAM_BODY = `    s.m[i] = s.b1 * s.m[i] + (1 - s.b1) * g[i]
    s.v[i] = s.b2 * s.v[i] + (1 - s.b2) * g[i] * g[i]
    let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t))
    let vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
    p[i] -= s.rate * mhat / (Math.sqrt(vhat) + s.eps)`;
const ADAM = fill(ADAM_OPEN, [[`    // your turn, five lines:
    //   s.m[i] keeps s.b1 of itself and adds (1 - s.b1) of g[i]
    //   s.v[i] keeps s.b2 of itself and adds (1 - s.b2) of g[i] * g[i]
    //   let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t))        the bias correction
    //   let vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
    //   p[i] goes down by s.rate * mhat / (Math.sqrt(vhat) + s.eps)`, ADAM_BODY]]);
const RACE = `
// the race: the same start, the same 100 steps, four rules
let runs = [
  ['plain', descend(sgd, { rate: 0.018 }, 100)],
  ['momentum', descend(momentum, { rate: 0.018, mu: 0.9, m: [0, 0] }, 100)],
  ['rmsprop', descend(rmsprop, { rate: 0.05, decay: 0.9, eps: 1e-8, v: [0, 0] }, 100)],
  ['adam', descend(adam, { rate: 0.3, b1: 0.9, b2: 0.999, eps: 1e-8, t: 0, m: [0, 0], v: [0, 0] }, 100)],
]
boundary((x, y) => Math.min(1, Math.sqrt(loss([x, y])) / 8))
for (let [name, run] of runs) {
  path(run.trail)
  curve(run.losses, name)
  print(name, 'ends at', run.end)
}
`;
export const L12_ADAM_START = RAVINE + MOM + RMSP + ADAM_OPEN + RACE;
export const L12_ADAM = RAVINE + MOM + RMSP + ADAM + RACE;

const BUG_ADAM = (first, vLine, last) => RAVINE + `
// Adam, typed in from the paper. Two lines are wrong
function adam(p, g, s) {
${first}  for (let i = 0; i < p.length; i++) {
    s.m[i] = s.b1 * s.m[i] + (1 - s.b1) * g[i]
    ${vLine}
    let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t))
    let vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
    p[i] -= s.rate * mhat / (Math.sqrt(vhat) + s.eps)
  }
${last}}

let run = descend(adam, { rate: 0.3, b1: 0.9, b2: 0.999, eps: 1e-8, t: 0, m: [0, 0], v: [0, 0] }, 100)
print('the first four points:', run.trail.slice(0, 4))
print('the loss after 100 steps:', run.end)
curve(run.losses, 'adam')
`;
export const L12_BUG_START = BUG_ADAM('', 's.v[i] = s.b2 * s.v[i] + (1 - s.b2) * g[i]', '  s.t++\n');
export const L12_BUG = BUG_ADAM('  s.t++\n', 's.v[i] = s.b2 * s.v[i] + (1 - s.b2) * g[i] * g[i]', '');

const SCHED = body => `function loss(p) {
  return 0.5 * (p[0] * p[0] + 100 * p[1] * p[1])
}
function grad(p) {
  return [p[0], 100 * p[1]]
}
function adam(p, g, s) {
  s.t++
  for (let i = 0; i < p.length; i++) {
${ADAM_BODY}
  }
}

// the rate for step t: a warm-up, then a slow fall
function rateAt(t, peak, warm, total) {
${body}
}

// Adam on the ravine again, with the rate set fresh before every step
function descend(schedule, steps) {
  let p = [-4, 1], losses = []
  let s = { rate: 0, b1: 0.9, b2: 0.999, eps: 1e-8, t: 0, m: [0, 0], v: [0, 0] }
  for (let t = 0; t < steps; t++) {
    s.rate = schedule(t)
    adam(p, grad(p), s)
    losses.push(loss(p))
  }
  return losses
}

let steady = descend(t => 0.3, 200)                          // the same rate all the way
let shaped = descend(t => rateAt(t, 0.3, 10, 200), 200)      // 10 steps of warm-up, then the cosine
let rates = []
for (let t = 0; t < 200; t++) rates.push(rateAt(t, 0.3, 10, 200))

curve(steady, 'steady')
curve(shaped, 'scheduled')
print('the rate at steps 0, 5, 10, 100, 199:', [0, 5, 10, 100, 199].map(t => rates[t]))
print('after 200 steps   steady:', steady[199], '  scheduled:', shaped[199])
`;
export const L12_SCHED_START = SCHED(`  // your turn:
  //   while t < warm: peak * (t + 1) / warm                       a straight climb up to peak
  //   after that: let f = (t - warm) / (total - warm)             how far through the rest, 0 to 1
  //               peak * 0.5 * (1 + Math.cos(Math.PI * f))        half a cosine, from peak down to 0
  return peak`);
export const L12_SCHED = SCHED(`  if (t < warm) return peak * (t + 1) / warm
  let f = (t - warm) / (total - warm)
  return peak * 0.5 * (1 + Math.cos(Math.PI * f))`);

const CLIP = body => `// another surface: nearly flat in the middle, with walls that get steeper and steeper
function loss(p) {
  return (p[0] ** 4 + p[1] ** 4) / 4        // ** 4: to the fourth power
}
function grad(p) {
  return [p[0] ** 3, p[1] ** 3]
}

// keep the gradient's direction, limit its length. Gives back the length it had
function clip(g, max) {
  let norm = 0
  for (let v of g) norm += v * v
  norm = Math.sqrt(norm)                     // the length of the whole gradient: its norm
${body}
  return norm
}

function descend(max) {                     // max 0: no clipping
  let p = [5, -3], losses = []
  for (let t = 0; t < 100; t++) {
    let g = grad(p)
    if (max > 0) clip(g, max)
    for (let i = 0; i < p.length; i++) p[i] -= 0.1 * g[i]
    losses.push(loss(p))
  }
  return losses
}

let wild = descend(0), held = descend(1)
print('no clipping, the loss after steps 1 to 5:', wild.slice(0, 5))
print('clipped to length 1, after 100 steps:', held[99])
curve(held, 'clipped to 1')
print(clip([3, 4], 1), 'was the length of [3, 4]')
`;
export const L12_CLIP_START = CLIP(`  // your turn: if norm is over max, multiply every g[i] by max / norm`);
export const L12_CLIP = CLIP(`  if (norm > max) {
    for (let i = 0; i < g.length; i++) g[i] *= max / norm
  }`);

// ================================================================== trained in one room

const DRUM_TOP = `let book = drumBook()     // four drums (kick, tom, snare, hat) as takes: 24 to train on, 32 to validate, 100 to test

function softmax(z) {
  let m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / sum)
}
function lossOn(net, set) {                  // the mean cross-entropy over a set of takes: measuring, no learning
  let total = 0
  for (let take of set) total += -Math.log(softmax(net.forward(take.x))[take.label])
  return total / set.length
}
function copyOf(net) {                       // a copy of every weight and bias
  return net.layers.map(L => ({ W: L.W.map(row => row.slice()), b: L.b.slice() }))
}
function putBack(net, copy) {                // and the copy put back into a net
  net.layers.forEach((L, k) => {
    copy[k].W.forEach((row, o) => row.forEach((v, i) => { L.W[o][i] = v }))
    copy[k].b.forEach((v, o) => { L.b[o] = v })
  })
}
`;
const DRUM_FIT = DRUM_TOP + `
function fit(set) {                          // a fresh net trained on a list of takes
  let net = mlp([16, 24, 4], 'tanh', 'linear'), rate = 0.05
  for (let epoch = 0; epoch < 60; epoch++) {
    for (let take of set) {
      let p = softmax(net.forward(take.x))
      p[take.label] -= 1
      net.backward(p)
      for (let L of net.layers) for (let row of L.W) for (let i = 0; i < row.length; i++) row[i] *= 1 - rate * 0.02
      net.step(rate)
    }
  }
  return net
}
function guessOf(net, x) {                   // which drum the net says: the index of its biggest output
  let z = net.forward(x)
  return z.indexOf(Math.max(...z))
}
function accuracy(net, set) {                // the share of a set it gets right
  let right = 0
  for (let take of set) if (guessOf(net, take.x) === take.label) right++
  return right / set.length
}
`;

const AUG = (a, b) => DRUM_FIT + `
// a new version of a take: the same hit, as if recorded another day
function augment(s) {
${a}
${b}
  let out = new Float32Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = gain * s[i] + hiss * randn()
  return out
}

// the training takes, plus two augmented versions of each
let wideSet = book.train.slice()
for (let take of book.train) {
  for (let copy = 0; copy < 2; copy++) {
    let s = augment(take.s)
    wideSet.push({ s: s, x: book.features(s), label: take.label })     // features: 16 mel bands, standardised like the rest
  }
}

let narrow = fit(book.train), wide = fit(wideSet)
print('trained on', book.train.length, 'takes:   close', accuracy(narrow, book.test), '  across the room', accuracy(narrow, book.far))
print('trained on', wideSet.length, 'takes:   close', accuracy(wide, book.test), '  across the room', accuracy(wide, book.far))
play(book.test[2].s)
play(book.far[2].s)
play(augment(book.test[2].s))
`;
export const L13_AUG_START = AUG(`  let gain = 1          // your turn: somewhere between 0 dB and -26 dB: Math.pow(10, -26 * random() / 20)`,
  `  let hiss = 0          // your turn: a little noise, a different amount each time: 0.008 * random()`);
export const L13_AUG = AUG(`  let gain = Math.pow(10, -26 * random() / 20)`, `  let hiss = 0.008 * random()`);

// ================================================================== convolution

const LOUD = `// a little drum pattern, and how loud each frame of it is
let parts = [synth('kick', 0, 0.3), synth('hat', 0, 0.25), synth('pluck', 330, 0.35), synth('kick', 0, 0.3)]
let s = []
for (let part of parts) for (let v of part) s.push(v)
let loud = frames(s).map(f => Math.sqrt(f.reduce((a, v) => a + v * v, 0) / f.length))
`;
const CONV1 = body => LOUD + `
// slide the kernel k along x: every output is the kernel times the stretch of x under it, added up
function conv(x, k) {
  let out = []
  for (let t = 0; t + k.length <= x.length; t++) {
    let sum = 0
${body}
    out.push(sum)
  }
  return out
}

curve(loud, 'loudness')
curve(conv(loud, [1 / 3, 1 / 3, 1 / 3]), 'smoothed')
curve(conv(loud, [-1, 0, 1]), 'rising')
print(loud.length, 'frames in,', conv(loud, [-1, 0, 1]).length, 'out')
play(s)
`;
export const L14_CONV_START = CONV1(`    // your turn: add k[j] * x[t + j] for every j in the kernel`);
export const L14_CONV = CONV1(`    for (let j = 0; j < k.length; j++) sum += k[j] * x[t + j]`);

const POOL = (a, b) => `// x: frames x channels. Every size frames become one, each channel keeping its biggest value
function maxPool(x, size) {
  let out = []
  for (let t = 0; t + size <= x.length; t += size) {
    let row = x[t].slice()
${a}
    out.push(row)
  }
  return out
}

// stack: a list of [kernel, stride] layers, first to last. How many input frames does one output number see?
function field(stack) {
  let r = 1, jump = 1                        // jump: how many input frames lie between two neighbouring outputs
  for (let [K, stride] of stack) {
${b}
  }
  return r
}

let x = [[1, 0], [3, 2], [2, 9], [0, 1], [5, 5], [4, 6], [7, 0]]
print(maxPool(x, 2))

let conv3 = [3, 1], pool2 = [2, 2]           // pooling is a kernel of 2 with a stride of 2
for (let stack of [[conv3], [conv3, conv3], [conv3, pool2, conv3], [conv3, pool2, conv3, pool2, conv3]]) {
  let r = field(stack)
  print(stack.length, 'layers see', r, 'frames:', (r - 1) * 16 + 32, 'ms')    // a frame is 32 ms long, a new one every 16 ms
}
`;
export const L14_POOL_START = POOL(`    // your turn: for the other frames of this group (j from 1 to size - 1), keep the bigger value in every channel c:
    //   if x[t + j][c] is over row[c], it becomes row[c]`,
  `    // your turn: r grows by (K - 1) * jump; then jump is multiplied by stride`);
export const L14_POOL = POOL(`    for (let j = 1; j < size; j++) {
      for (let c = 0; c < row.length; c++) if (x[t + j][c] > row[c]) row[c] = x[t + j][c]
    }`, `    r += (K - 1) * jump
    jump *= stride`);

const NET14 = body => `let book = sweepBook()        // clips with one chirp each: label 0 falls, 1 rises. early: the chirp is near the start. late: near the end

function softmax(z) {
  let m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / sum)
}

// each channel's biggest value over all frames ("did this kernel fire anywhere?"), and the frame it was in
function poolMax(y) {
  let best = [], where = []
  for (let c = 0; c < y[0].length; c++) {
    let b = 0
${body}
    best.push(y[b][c])
    where.push(b)
  }
  return { best: best, where: where }
}

let cv = conv1d(16, 4, 3)                    // your convLayer with its backward: 16 bands in, 4 kernels of 3 frames
let top = layer(4, 2, 'linear')              // 4 numbers in, 2 answers out

function run(x) {
  let y = cv.forward(x)                      // 13 frames x 4 channels
  let pool = poolMax(y)
  return { y: y, pool: pool, z: top.forward(pool.best) }
}
function guess(x) {
  let z = run(x).z
  return z[1] > z[0] ? 1 : 0
}

for (let epoch = 0; epoch < 30; epoch++) {
  for (let clip of book.early) {             // it only ever trains on early chirps
    let r = run(clip.x)
    let p = softmax(r.z)
    p[clip.label] -= 1
    let dBest = top.backward(p)
    let dy = r.y.map(row => row.map(() => 0))                         // zeros, the shape of y
    for (let c = 0; c < 4; c++) dy[r.pool.where[c]][c] = dBest[c]     // max's backward: only the winning frame gets the gradient
    cv.backward(dy)
    cv.step(0.02)
    top.step(0.02)
  }
}

// the rival: a dense net on the whole picture, flattened to 240 numbers
let dense = mlp([240, 8, 2], 'tanh', 'linear')
for (let epoch = 0; epoch < 30; epoch++) {
  for (let clip of book.early) {
    let p = softmax(dense.forward(clip.x.flat()))                     // .flat(): the rows laid end to end
    p[clip.label] -= 1
    dense.backward(p)
    dense.step(0.02)
  }
}
function guessDense(x) {
  let z = dense.forward(x.flat())
  return z[1] > z[0] ? 1 : 0
}
function score(fn, set) {
  return set.filter(clip => fn(clip.x) === clip.label).length / set.length
}

print('convolution,', cv.count() + top.count(), 'weights:   early', score(guess, book.early), '  late', score(guess, book.late))
print('dense,', dense.count(), 'weights:        early', score(guessDense, book.early), '  late', score(guessDense, book.late))
heat(run(book.late[1].x).y, 'the 4 feature maps for a late rising chirp')
play(book.early[1].s)
play(book.late[1].s)
`;
export const L14_NET_START = NET14(`    // your turn: find the frame t where y[t][c] is biggest, and keep it in b`);
export const L14_NET = NET14(`    for (let t = 1; t < y.length; t++) if (y[t][c] > y[b][c]) b = t`);

// ================================================================== a network that keeps time

const GRU = (a, b, c) => `function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))
}

// a GRU cell, one number wide. P holds its ten knobs
function gruStep(h, x, P) {
${a}
${b}
${c}
  return (1 - z) * n + z * h                 // keep z of the old memory, take (1 - z) of the new idea
}

function make(bz) {                          // a cell whose update gate leans towards "keep" by bz
  return { wz: 0.5, uz: 0.5, bz: bz, wr: 0.5, ur: 0.5, br: 0, wn: 1, un: 0.9, bn: 0, bhn: 0 }
}
let xs = []
for (let t = 0; t < 40; t++) xs.push(0.5 * Math.sin(0.3 * t))

// how much of a nudge to the first memory is still there 40 steps later?
function reach(P) {
  let e = 0.0001, ends = []
  for (let h0 of [0.2 + e, 0.2 - e]) {
    let h = h0
    for (let t = 1; t < 40; t++) h = gruStep(h, xs[t], P)
    ends.push(h)
  }
  return (ends[0] - ends[1]) / (2 * e)
}
for (let bz of [0, 1, 2, 4]) print('update bias', bz, ' gate about', sigmoid(bz), ' reach over 40 steps:', reach(make(bz)))

// one hit, then silence: the memory of it, for a forgetful gate and a keeping one
let hit = [1]
for (let t = 0; t < 40; t++) hit.push(0)
for (let bz of [0, 4]) {
  let h = 0, states = []
  for (let x of hit) {
    h = gruStep(h, x, make(bz))
    states.push(h)
  }
  curve(states, 'update bias ' + bz)
}
`;
export const L15_GRU_START = GRU(`  let z = 0      // your turn, the update gate: sigmoid(P.wz * x + P.uz * h + P.bz)`,
  `  let r = 0      // your turn, the reset gate:  sigmoid(P.wr * x + P.ur * h + P.br)`,
  `  let n = 0      // your turn, the new idea:    Math.tanh(P.wn * x + P.bn + r * (P.un * h + P.bhn))`);
export const L15_GRU = GRU(`  let z = sigmoid(P.wz * x + P.uz * h + P.bz)`, `  let r = sigmoid(P.wr * x + P.ur * h + P.br)`,
  `  let n = Math.tanh(P.wn * x + P.bn + r * (P.un * h + P.bhn))`);

const TRAIN15 = (a, b) => `let book = rhythmBook()       // a one-bar drum loop of 16 steps, played six times: 96 steps, each 8 mel bands
let frames = book.frames
print('the bar:', book.steps.slice(0, 16).join(' '))

// teacher forcing: at every step the net is given the TRUE frame, and asked for the next one
${a}
${b}

let net = gruNet(8, 12, 8)                   // 8 bands in, a memory of 12 numbers, 8 bands out
let losses = []
for (let epoch = 0; epoch < 200; epoch++) {
  let outs = net.forward(inputs), total = 0, dOuts = []
  for (let t = 0; t < outs.length; t++) {
    let d = []
    for (let j = 0; j < 8; j++) {
      let e = outs[t][j] - targets[t][j]
      total += e * e / 8
      d.push(2 * e / 8 / outs.length)
    }
    dOuts.push(d)
  }
  net.backward(dOuts)                        // backpropagation through time: from the last step back to the first
  net.step(0.01)                             // one Adam step, the gradient clipped to length 1
  losses.push(total / outs.length)
}

// the rival has no memory: a small net from this frame to the next, nothing carried over
let plain = mlp([8, 12, 8], 'tanh', 'linear'), plainLosses = []
for (let epoch = 0; epoch < 200; epoch++) {
  let total = 0
  for (let t = 0; t < inputs.length; t++) {
    let y = plain.forward(inputs[t]), d = []
    for (let j = 0; j < 8; j++) {
      let e = y[j] - targets[t][j]
      total += e * e / 8
      d.push(2 * e / 8)
    }
    plain.backward(d)
    plain.step(0.02)
  }
  plainLosses.push(total / Math.max(1, inputs.length))
}

curve(losses, 'GRU')
curve(plainLosses, 'no memory')
print('error on the next frame   GRU:', losses[199], '  no memory:', plainLosses[199])
print('GRU:', net.count(), 'weights')
`;
export const L15_TRAIN_START = TRAIN15(`let inputs = []       // your turn: the first four bars but for the last step: frames.slice(0, 63)`,
  `let targets = []      // your turn: the same, one step later: frames.slice(1, 64)`);
export const L15_TRAIN = TRAIN15(`let inputs = frames.slice(0, 63)`, `let targets = frames.slice(1, 64)`);

const DREAM15 = body => `let book = rhythmBook()
let frames = book.frames
let inputs = frames.slice(0, 63), targets = frames.slice(1, 64)

let net = gruNet(8, 12, 8)
for (let epoch = 0; epoch < 200; epoch++) {
  let outs = net.forward(inputs)
  net.backward(outs.map((y, t) => y.map((v, j) => 2 * (v - targets[t][j]) / 8 / outs.length)))
  net.step(0.01)
}

// dreaming: listen to one true bar to fill the memory, then go on alone for some steps
function dream(net, steps) {
  net.start()                                // empty the memory
  let guess = null
  for (let t = 0; t < 16; t++) guess = net.next(frames[t])      // the warm-up: true frames in, guesses ignored but the last
  let out = []
  for (let t = 16; t < 16 + steps; t++) {
    out.push(guess)                          // the dream's frame for step t
${body}
  }
  return out
}

function miss(a, b) {                        // the mean squared difference between two frames
  let total = 0
  for (let j = 0; j < a.length; j++) total += (a[j] - b[j]) ** 2 / a.length
  return total
}

let dreamt = dream(net, 64)
let errors = dreamt.map((f, i) => miss(f, frames[16 + i]))
curve(errors, 'the dream against the real loop, step by step')
print('the loop  ', book.steps.slice(16, 80).join(''))
print('the dream ', dreamt.map(f => book.nameOf(f)).join(''))
print('error in the first bar of the dream:', errors.slice(0, 16).reduce((a, b) => a + b, 0) / 16, '  in the fourth:', errors.slice(48, 64).reduce((a, b) => a + b, 0) / 16)
play(book.hear(dreamt.slice(0, 32)))
`;
export const L15_DREAM_START = DREAM15(`    guess = net.next(frames[t])              // then one more step`);
export const L15_DREAM = DREAM15(`    guess = net.next(guess)                  // then one more step, fed its own guess`);

// ================================================================== small enough for a chip

const QUANT = (a, b) => `// a real number to an 8-bit whole number and back
function quantise(x, scale, zero) {
${a}
  return Math.max(-128, Math.min(127, q))    // an int8 holds -128 to 127 and nothing else
}
function dequantise(q, scale, zero) {
${b}
}

// spread the range lo..hi over the 256 levels an int8 has
function rangeFor(lo, hi) {
  let scale = (hi - lo) / 255                // how much one level is worth
  let zero = Math.round(-128 - lo / scale)   // the zero point: the level that stands for 0.0
  return { scale: scale, zero: zero }
}

let r = rangeFor(-1, 3)
print('scale', r.scale, ' zero point', r.zero)
let worst = 0, errors = []
for (let x = -1; x <= 3; x += 0.05) {
  let q = quantise(x, r.scale, r.zero), back = dequantise(q, r.scale, r.zero)
  errors.push(back - x)
  worst = Math.max(worst, Math.abs(back - x))
}
for (let x of [-1, 0, 0.7071, 3, 10]) {
  let q = quantise(x, r.scale, r.zero)
  print(x, '-> level', q, '-> back as', dequantise(q, r.scale, r.zero))
}
curve(errors, 'rounding error across the range')
print('worst error inside the range', worst, '  half a level is', r.scale / 2)
`;
export const L17_QUANT_START = QUANT(`  let q = 0      // your turn: Math.round(x / scale) + zero`, `  return 0       // your turn: (q - zero) * scale`);
export const L17_QUANT = QUANT(`  let q = Math.round(x / scale) + zero`, `  return (q - zero) * scale`);

// a ReLU net for the drums: 16 -> 12 -> 4 (what the C in the next steps runs)
const RELU_NET = `let book = drumBook()

function softmax(z) {
  let m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / sum)
}
let net = mlp([16, 12, 4], 'relu', 'linear')
for (let epoch = 0; epoch < 60; epoch++) {
  for (let take of book.train) {
    let p = softmax(net.forward(take.x))
    p[take.label] -= 1
    net.backward(p)
    for (let L of net.layers) for (let row of L.W) for (let i = 0; i < row.length; i++) row[i] *= 1 - 0.05 * 0.02
    net.step(0.05)
  }
}
function guessOf(net, x) {
  let z = net.forward(x)
  return z.indexOf(Math.max(...z))
}
function accuracy(net, set) {
  let right = 0
  for (let take of set) if (guessOf(net, take.x) === take.label) right++
  return right / set.length
}
`;
const BITS = body => RELU_NET + `
// round a list of weights to what "bits" bits can hold: whole steps of one scale, zero staying exactly zero
function roundTo(values, bits) {
  let top = Math.pow(2, bits - 1) - 1        // the biggest level: 127 for 8 bits, 7 for 4 bits
  let biggest = 0
  for (let v of values) biggest = Math.max(biggest, Math.abs(v))
  let scale = biggest / top                  // the biggest weight lands exactly on the top level
${body}
}

let floatScore = accuracy(net, book.test)
let original = net.layers.map(L => L.W.map(row => row.slice()))
let scores = [], errors = []
for (let bits of [8, 6, 5, 4, 3, 2]) {
  let worst = 0
  net.layers.forEach((L, k) => {
    let rounded = roundTo(original[k].flat(), bits)             // one scale for the whole layer
    L.W.forEach((row, o) => row.forEach((v, i) => {
      row[i] = rounded[o * row.length + i]
      worst = Math.max(worst, Math.abs(row[i] - original[k][o][i]))
    }))
  })
  scores.push(accuracy(net, book.test))
  errors.push(worst)
  print(bits, 'bits:   accuracy', accuracy(net, book.test), '  worst weight error', worst)
}
net.layers.forEach((L, k) => L.W.forEach((row, o) => row.forEach((v, i) => { row[i] = original[k][o][i] })))    // the floats back

bars(scores, 'test accuracy at 8, 6, 5, 4, 3 and 2 bits')
print('as floats:', floatScore, ' with', net.count(), 'weights:', net.count() * 4, 'bytes as float,', net.count(), 'as int8')
`;
export const L17_BITS_START = BITS(`  // your turn: every v becomes Math.round(v / scale) * scale
  return values`);
export const L17_BITS = BITS(`  return values.map(v => Math.round(v / scale) * scale)`);

// the int8 drum net: trained as in RELU_NET, rounded with the scales below (see tests/neural-deep.test.mjs, which runs it)
export const Q = {
  W1: [-10, -47, 19, -6, -6, 1, -5, -11, 11, 0, -9, 2, -11, 10, 8, 10, 29, -6, -2, -10, 13, 8, -16, 13, -3, -10, -3, 9, -19, -8, -12, -9, -26, -7, 14, 8, 10, -4, 1, 22, 8, 18, 6, -5, 15, 15, 22, 14, -2, -26, 17, -3, -7, 4, -7, -13, 3, -1, 6, -2, 5, -1, 15, 4, -4, 16, -3, 5, 5, 2, -1, -7, 5, 6, 4, 5, 11, 10, 0, 14, -14, 54, 6, 24, 26, 10, 23, 30, 20, 5, 19, 21, 6, 10, 23, 23, 10, 20, -5, -5, 12, 9, -3, 5, 7, -9, 16, 3, 5, 2, 15, 28, 62, -64, 8, -14, 28, -1, 10, 9, -6, -2, -3, 12, -40, 1, -32, -23, -12, -10, 7, -1, -2, -4, -8, 11, 6, 14, 14, -2, 4, 5, 14, 9, -29, -108, 25, 5, -1, -9, 7, -12, 0, 9, 3, 13, -4, 6, 7, -1, -27, 127, -37, -1, -45, 16, 4, -38, -6, -12, -2, -26, 41, -19, 17, 22, 1, 63, -9, -10, -16, -15, -6, -20, -12, -12, 6, -9, 13, 8, 13, 9],
  b1: [839, 1090, 1422, 231, 43, 806, 201, 633, 645, 559, 625, 769],
  W2: [-10, 56, -35, -4, 11, -33, -10, 80, -15, -24, -36, 6, -32, 33, -30, -5, 6, -37, -10, -5, -8, -16, 97, 66, -33, -48, 44, -16, 38, 96, 26, -45, 19, -67, -27, -41, 54, -41, 35, 34, 2, -44, -25, -45, 29, 127, -51, -53],
  b2: [937, -152, -689, -96],
  m1: 242,
  xs: [[48, 35, -29, -45, -49, -43, -47, -43, -46, -49, -42, -48, -45, -44, -46, -47], [30, -3, -36, -30, -26, -37, -34, -32, -34, -34, -36, -34, -35, -35, -34, -35], [40, 4, -34, -38, -38, -39, -40, -35, -36, -32, -33, -32, -29, -32, -29, -29], [11, 40, -18, -26, -30, -37, -38, -34, -32, -31, -30, -31, -26, -29, -27, -28], [42, 46, -13, -17, -12, -5, -13, -12, -9, -7, -4, -8, -8, -7, -7, -2], [27, 43, -12, -15, -18, -14, -18, -24, -18, -23, -24, -23, -26, -25, -26, -27], [-36, 13, -13, 5, 13, 13, 9, 15, 19, 19, 21, 23, 21, 24, 23, 25], [-26, -2, 21, 29, 37, 29, 33, 36, 35, 33, 31, 32, 34, 34, 34, 32], [-44, -16, -15, -9, -11, -12, -1, 3, 0, -4, -1, 1, 1, 0, -1, 1], [-45, -54, 16, -1, 4, 11, 16, 19, 20, 29, 23, 27, 29, 33, 30, 31], [-31, -34, 8, 23, 29, 21, 33, 31, 29, 35, 33, 37, 34, 36, 36, 38], [-34, -46, 50, 10, 16, 22, 25, 23, 31, 27, 29, 35, 32, 36, 35, 34]],
  labels: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3],
  floatSays: [1, 0, 1, 1, 1, 1, 2, 2, 3, 3, 3, 3],
  scales: { x: 0.0314961, w1: 0.0110855, hidden: 0.0473239, w2: 0.00850286 },
};
const cRows = (xs, per, indent = '    ') => { const out = []; for (let i = 0; i < xs.length; i += per) out.push(indent + xs.slice(i, i + per).map(v => String(v).padStart(4)).join(',')); return out.join(',\n'); };
const Q_TABLES = (w = 'static const int8_t ') => `${w}W1[12 * 16] = {
${cRows(Q.W1, 16)}
};
static const int32_t b1[12] = { ${Q.b1.join(', ')} };
${w}W2[4 * 12] = {
${cRows(Q.W2, 12)}
};
static const int32_t b2[4] = { ${Q.b2.join(', ')} };
`;
const FIXED = (a, b) => C`#include <stdio.h>
#include <stdint.h>

/* a drum classifier, 16 -> 12 -> 4, trained in the lab and rounded to int8.
   real value = level * scale. The scales: input ${Q.scales.x}, W1 ${Q.scales.w1}, hidden ${Q.scales.hidden}, W2 ${Q.scales.w2} */
` + Q_TABLES() + C`
#define M1 ${Q.m1}        /* scale_x * scale_W1 / scale_hidden = 0.00738, as a whole number over 32768 */

/* twelve test takes, already as int8: three kicks, three toms, three snares, three hats */
static const int8_t takes[12][16] = {
${Q.xs.map(x => '    {' + x.map(v => String(v).padStart(4)).join(',') + ' }').join(',\n')}
};
static const int label[12]      = { ${Q.labels.join(', ')} };
static const int float_says[12] = { ${Q.floatSays.join(', ')} };    /* what the float network answers for each */

/* layer 1: int8 in, int8 out, nothing but whole numbers on the way */
static void layer1(const int8_t *x, int8_t *h)
{
    for (int o = 0; o < 12; o++) {
        int32_t acc = b1[o];                       /* 32 bits: room for sixteen int8 * int8 products */
${a}
        int32_t v = 0;
${b}
        if (v < 0) v = 0;                          /* ReLU */
        if (v > 127) v = 127;                      /* and the top of an int8 */
        h[o] = (int8_t)v;
    }
}

/* layer 2: only the biggest of the four matters, so the sums can stay as they are */
static int layer2(const int8_t *h)
{
    int best = 0;
    int32_t top = 0;
    for (int o = 0; o < 4; o++) {
        int32_t acc = b2[o];
        for (int i = 0; i < 12; i++) acc += W2[o * 12 + i] * h[i];
        if (o == 0 || acc > top) { top = acc; best = o; }
    }
    return best;
}

int main(void)
{
    const char *name[4] = { "kick", "tom", "snare", "hat" };
    int agree = 0, sum = 0;
    for (int k = 0; k < 12; k++) {
        int8_t h[12];
        layer1(takes[k], h);
        int says = layer2(h);
        for (int o = 0; o < 12; o++) sum += h[o];
        if (says == float_says[k]) agree++;
        printf("take %2d  a %-5s  float says %-5s  int8 says %s\n", k, name[label[k]], name[float_says[k]], name[says]);
    }
    printf("agree %d of 12\n", agree);
    printf("hidden sum %d\n", sum);                /* every hidden level added up: a fingerprint of layer 1 */
    return 0;
}
`;
export const L17_FIXED_START = FIXED(`        /* your turn: add W1[o * 16 + i] * x[i] to acc, for every input i */`,
  `        /* your turn: rescale to the hidden layer's levels:
           v = (int32_t)(((int64_t)acc * M1 + (1 << 14)) >> 15);        times M1, then divided by 32768, rounded */`);
export const L17_FIXED = FIXED(`        for (int i = 0; i < 16; i++) acc += W1[o * 16 + i] * x[i];`,
  `        v = (int32_t)(((int64_t)acc * M1 + (1 << 14)) >> 15);`);

const BUDGET = (a, b) => `// a dense network as a list of sizes, like [16, 12, 4]

// multiply-adds in one pass: every weight is used once
function macs(sizes) {
  let total = 0
${a}
  return total
}

// milliseconds for one pass: cycles a multiply-add, on a chip running at mhz million cycles a second
function millis(sizes, perMac, mhz) {
${b}
}

let nets = [
  ['your drum net', [16, 12, 4]],
  ['Neurosonde\\'s encoder', [84, 128, 64, 32]],
  ['Neurosonde\\'s decoder', [16, 128, 128, 164]],
]
let share = []
for (let [name, sizes] of nets) {
  let ms = millis(sizes, 10, 64)             // the SP-1: 64 MHz. Budget: 10 cycles a multiply-add
  share.push(ms / 10 * 100)                  // as a percentage of a 10 ms hop
  print(name, sizes, ':', macs(sizes), 'multiply-adds,', ms, 'ms,', ms / 10 * 100, '% of a 10 ms hop')
}
bars(share, 'percent of a 10 ms hop on the SP-1: drum net, encoder, decoder')
`;
export const L17_BUDGET_START = BUDGET(`  // your turn: for each layer k, add sizes[k] * sizes[k + 1]`,
  `  return 0      // your turn: macs(sizes) * perMac cycles, divided by (mhz * 1000) cycles in a millisecond`);
export const L17_BUDGET = BUDGET(`  for (let k = 0; k + 1 < sizes.length; k++) total += sizes[k] * sizes[k + 1]`,
  `  return macs(sizes) * perMac / (mhz * 1000)`);

// ------------------------------------------------------------------ one room

const LEVEL = body => `let book = drumBook()

// how loud a sound is, in decibels below full scale
function rmsDb(s) {
${body}
}

function median(list) {
  let v = list.slice().sort((a, b) => a - b)
  return v[Math.floor(v.length / 2)]
}
let close = book.test.map(t => rmsDb(t.s)), far = book.far.map(t => rmsDb(t.s))
print('median level, close:', median(close), 'dB   across the room:', median(far), 'dB')
curve(close, 'close takes, dB')
curve(far, 'far takes, dB')
play(book.test[0].s)
play(book.far[0].s)
`;
export const ROOM_LEVEL_START = LEVEL(`  return 0      // your turn: 20 * Math.log10 of the root of the mean of s[i] * s[i]`);
export const ROOM_LEVEL = LEVEL(`  let sum = 0
  for (let v of s) sum += v * v
  return 20 * Math.log10(Math.sqrt(sum / s.length))`);

const SPLIT = body => `let book = drumBook()

function augment(s) {                        // a light new version: a touch quieter, a touch of noise
  let gain = Math.pow(10, -3 * random() / 20)
  return s.map(v => gain * v + 0.001 * randn())
}

// 56 takes, and two copies of each. id says which hit a take came from
let takes = []
book.train.concat(book.valid).forEach((t, i) => {
  takes.push({ id: i, label: t.label, x: t.x })
  for (let c = 0; c < 2; c++) takes.push({ id: i, label: t.label, x: book.features(augment(t.s)) })
})

// hold out about a quarter for validation
function split(takes) {
  let train = [], valid = []
${body}
  return { train: train, valid: valid }
}

// the simplest classifier there is: answer with the label of the closest stored take
function guess(stored, x) {
  let best = 1e9, label = 0
  for (let t of stored) {
    let d = 0
    for (let j = 0; j < x.length; j++) d += (x[j] - t.x[j]) ** 2
    if (d < best) { best = d; label = t.label }
  }
  return label
}
function accuracy(stored, set) {
  return set.filter(t => guess(stored, t.x) === t.label).length / set.length
}

let parts = split(takes)
print('validation:', accuracy(parts.train, parts.valid))
print('the 100 untouched test takes:', accuracy(parts.train, book.test))
`;
export const ROOM_SPLIT_START = SPLIT(`  for (let i = 0; i < takes.length; i++) {
    if (i % 4 === 3) valid.push(takes[i])
    else train.push(takes[i])
  }`);
export const ROOM_SPLIT = SPLIT(`  for (let t of takes) {
    if (Math.floor(t.id / 4) % 4 === 3) valid.push(t)   // ids go kick, tom, snare, hat
    else train.push(t)
  }`);

// ------------------------------------------------------------------ streaming

const STREAM = body => `// a filter a network learned, run two ways: on the whole clip at once, and block by block as audio arrives
let kernel = [0.5, -0.25, 1, -0.75, 0.25, 0.5, -0.5]      // 7 weights
let K = kernel.length

// causal: out[t] looks at x[t] and the K - 1 samples before it, never ahead. Before the start counts as 0
function whole(x) {
  let out = []
  for (let t = 0; t < x.length; t++) {
    let sum = 0
    for (let j = 0; j < K; j++) {
      let i = t - (K - 1) + j
      if (i >= 0) sum += kernel[j] * x[i]
    }
    out.push(sum)
  }
  return out
}

// history: the last K - 1 samples seen, oldest first. It lives outside process( )
let history = new Array(K - 1).fill(0)
function process(block) {
${body}
}
function reset() { history = new Array(K - 1).fill(0) }

let x = []
for (let t = 0; t < 96; t++) x.push(Math.sin(t * 0.35) + 0.3 * Math.sin(t * 1.9))
let want = whole(x), got = []
reset()
for (let at = 0; at < x.length; at += 16) got.push(...process(x.slice(at, at + 16)))
let worst = 0
for (let t = 0; t < x.length; t++) worst = Math.max(worst, Math.abs(got[t] - want[t]))
curve(want, 'whole clip')
curve(got, 'block by block')
print('worst difference:', worst)
`;
export const STREAM_START = STREAM(`  let buf = new Array(K - 1).fill(0).concat(block)
  let out = []
  for (let t = 0; t < block.length; t++) {
    let sum = 0
    for (let j = 0; j < K; j++) sum += kernel[j] * buf[t + j]
    out.push(sum)
  }
  return out`);
export const STREAM_OK = STREAM(`  let buf = history.concat(block)
  let out = []
  for (let t = 0; t < block.length; t++) {
    let sum = 0
    for (let j = 0; j < K; j++) sum += kernel[j] * buf[t + j]
    out.push(sum)
  }
  history = buf.slice(buf.length - (K - 1))
  return out`);

// ------------------------------------------------------------------ the capstone

const SHIP = (aug, card) => RELU_NET.replace('let net = mlp', 'let unused = mlp').replace(/for \(let epoch = 0; epoch < 60[\s\S]*?\n\}\nfunction/, 'function') + `
// 1. another day, another room: a new version of a take
function augment(s) {
${aug}
}

// 2. train on the takes and two new versions of each
let set = book.train.slice()
for (let take of book.train) {
  for (let c = 0; c < 2; c++) set.push({ x: book.features(augment(take.s)), label: take.label })
}
let net = mlp([16, 24, 4], 'relu', 'linear')
for (let epoch = 0; epoch < 60; epoch++) {
  for (let take of set) {
    let p = softmax(net.forward(take.x))
    p[take.label] -= 1
    net.backward(p)
    for (let L of net.layers) for (let row of L.W) for (let i = 0; i < row.length; i++) row[i] *= 1 - 0.03 * 0.02
    net.step(0.03)
  }
}

// 3. shrink it: every weight to one of 255 levels, a scale per layer
for (let L of net.layers) {
  let top = 0
  for (let row of L.W) for (let v of row) top = Math.max(top, Math.abs(v))
  let scale = top / 127
  for (let row of L.W) for (let i = 0; i < row.length; i++) row[i] = Math.round(row[i] / scale) * scale
}

// 4. measure what you will actually ship
let close = accuracy(net, book.test), far = accuracy(net, book.far)
let m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
for (let take of book.test) m[take.label][guessOf(net, take.x)]++
let recalls = m.map((row, k) => row[k] / row.reduce((a, b) => a + b, 0))
print('close', close, '  across the room', far)
for (let k = 0; k < 4; k++) print(book.names[k], 'recall', recalls[k])
heat(m, 'confusion: the real drum across, the guess up')

// 5. the model card
let card = {
${card}
}
for (let key in card) print(key + ':', card[key])
`;
const SHIP_EMPTY = `  close: 0,           // accuracy on the 100 close takes, as measured
  far: 0,             // and across the room
  worst: '',          // the drum with the lowest recall, by name
  bytes: 0,           // size of the weights as int8: one byte each
  data: '',           // what it learned from, and how much
  fails: '',          // where it fails: what would you warn a friend about?`;
export const SHIP_START = SHIP(`  return s      // your turn: a random gain (0 to -26 dB) and a little random noise`, SHIP_EMPTY);
export const SHIP_OK = SHIP(`  let gain = Math.pow(10, -26 * random() / 20), hiss = 0.008 * random()
  return s.map(v => gain * v + hiss * randn())`, `  close: close,
  far: far,
  worst: book.names[recalls.indexOf(Math.min(...recalls))],
  bytes: net.layers.reduce((n, L) => n + L.W.length * L.W[0].length, 0),
  data: '24 synthetic takes, six of each drum, recorded close, plus two louder or quieter noisy versions of each.',
  fails: 'Synthetic drums only. It has not heard a real room, a real microphone or two drums at once.',`);
