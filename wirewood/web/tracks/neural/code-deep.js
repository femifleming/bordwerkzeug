// neural, the deep chapter: the code each step starts from (…_START) and a solution that passes its check.
// Same pattern as code.js: kept apart from lessons-deep.js so the lessons read as prose there.
const C = String.raw;
/** put a solution where a starter says "your turn"; throws if the marker isn't there (so a typo can't hide) */
const fill = (code, pairs) => pairs.reduce((s, [from, to]) => {
  if (!s.includes(from)) throw new Error('code-deep: marker not found: ' + from.slice(0, 50));
  return s.replace(from, () => to);
}, code);

// ================================================================== 12 better ways downhill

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
const RMS_TRY = `
let rolling = descend(momentum, { rate: 0.018, mu: 0.9, m: [0, 0] }, 100)
let scaled = descend(rmsprop, { rate: 0.05, decay: 0.9, eps: 1e-8, v: [0, 0] }, 100)

boundary((x, y) => Math.min(1, Math.sqrt(loss([x, y])) / 8))
path(rolling.trail)
path(scaled.trail)
curve(rolling.losses, 'momentum')
curve(scaled.losses, 'rmsprop')
print('after 100 steps   momentum:', rolling.end, '  rmsprop:', scaled.end)
print('rmsprop, its first three points:', scaled.trail.slice(0, 3))
`;
export const L12_RMS_START = RAVINE + MOM + RMS_OPEN + RMS_TRY;
export const L12_RMS = RAVINE + MOM + RMSP + RMS_TRY;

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

// ================================================================== 13 not fooling yourself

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
const STOP = body => DRUM_TOP + `
let net = mlp([16, 24, 4], 'tanh', 'linear')
let rate = 0.05, patience = 10
let trainLoss = [], validLoss = []
let best = Infinity, bestEpoch = 0, saved = null, waited = 0

for (let epoch = 0; epoch < 300; epoch++) {
  for (let take of book.train) {             // one epoch: every training take once
    let p = softmax(net.forward(take.x))
    p[take.label] -= 1                       // p - target
    net.backward(p)
    net.step(rate)
  }
  let v = lossOn(net, book.valid)
  trainLoss.push(lossOn(net, book.train))
  validLoss.push(v)
${body}
}
if (saved) putBack(net, saved)               // back to the best epoch's weights

curve(trainLoss, 'train')
curve(validLoss, 'validation')
print('ran', validLoss.length, 'epochs. Best validation loss', best, 'at epoch', bestEpoch)
print('validation loss of the net as it is now:', lossOn(net, book.valid))
`;
export const L13_STOP_START = STOP(`  // your turn: early stopping
  //   if v is under best: best becomes v, bestEpoch becomes epoch, saved = copyOf(net), and waited goes back to 0
  //   otherwise: waited goes up by 1, and once it reaches patience: break (leave the loop)`);
export const L13_STOP = STOP(`  if (v < best) {
    best = v
    bestEpoch = epoch
    saved = copyOf(net)
    waited = 0
  } else {
    waited++
    if (waited >= patience) break
  }`);

const DECAY = body => DRUM_TOP + `
function shrink(net, rate, decay) {
  for (let L of net.layers) {
    for (let row of L.W) {
${body}
    }
  }
}
function sizeOf(net) {                       // how big the weights are, all in one number: the root of the sum of their squares
  let total = 0
  for (let L of net.layers) for (let row of L.W) for (let w of row) total += w * w
  return Math.sqrt(total)
}

let rate = 0.05
let start = copyOf(mlp([16, 24, 4], 'tanh', 'linear'))

function fit(decay) {
  let net = mlp([16, 24, 4], 'tanh', 'linear'), losses = []
  putBack(net, start)                        // both runs begin from the very same weights
  for (let epoch = 0; epoch < 200; epoch++) {
    for (let take of book.train) {
      let p = softmax(net.forward(take.x))
      p[take.label] -= 1
      net.backward(p)
      shrink(net, rate, decay)               // first every weight gives up a sliver of itself
      net.step(rate)                         // then the ordinary step
    }
    losses.push(lossOn(net, book.valid))
  }
  return { net: net, losses: losses }
}

let free = fit(0), held = fit(0.02)
curve(free.losses, 'no decay')
curve(held.losses, 'decay 0.02')
print('validation loss after 200 epochs   no decay:', free.losses[199], '  decay 0.02:', held.losses[199])
print('size of the weights                no decay:', sizeOf(free.net), '  decay 0.02:', sizeOf(held.net))
`;
export const L13_DECAY_START = DECAY(`      // your turn: every weight row[i] becomes (1 - rate * decay) times itself`);
export const L13_DECAY = DECAY(`      for (let i = 0; i < row.length; i++) row[i] *= 1 - rate * decay`);

const DROP = body => DRUM_TOP + `
// a mask for n neurons: each one silenced (0) with chance p, the others made a little louder
function dropMask(n, p) {
  let mask = []
${body}
  return mask
}

let rate = 0.05
let start = copyOf(mlp([16, 24, 4], 'tanh', 'linear'))

function fit(p) {
  let net = mlp([16, 24, 4], 'tanh', 'linear'), losses = []
  let l1 = net.layers[0], l2 = net.layers[1]
  putBack(net, start)
  for (let epoch = 0; epoch < 200; epoch++) {
    for (let take of book.train) {
      let mask = dropMask(24, p)                         // a fresh mask for every take
      let h = l1.forward(take.x).map((v, j) => v * mask[j])
      let out = softmax(l2.forward(h))
      out[take.label] -= 1
      let dh = l2.backward(out)
      l1.backward(dh.map((v, j) => v * mask[j]))         // the gradient takes the same road back
      net.step(rate)
    }
    losses.push(lossOn(net, book.valid))                 // measuring: no mask, every neuron plays
  }
  return losses
}

let whole = fit(0), dropped = fit(0.3)
curve(whole, 'no dropout')
curve(dropped, 'dropout 0.3')
print('validation loss after 200 epochs   no dropout:', whole[199], '  dropout 0.3:', dropped[199])
print('one mask:', dropMask(8, 0.3))
`;
export const L13_DROP_START = DROP(`  // your turn: n numbers. Each is 0 when random() < p, and 1 / (1 - p) otherwise
  for (let i = 0; i < n; i++) mask.push(1)`);
export const L13_DROP = DROP(`  for (let i = 0; i < n; i++) mask.push(random() < p ? 0 : 1 / (1 - p))`);

// the trained classifier the next steps measure: decay 0.02, 60 epochs (stopped early by hand)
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
const CONF = (a, b, c) => DRUM_FIT + `
let net = fit(book.train)

// m[truth][guess]: how often a drum that really was "truth" got called "guess"
function confusion(net, set) {
  let m = []
  for (let k = 0; k < 4; k++) m.push([0, 0, 0, 0])
${a}
  return m
}
// of the takes that really were drum k, the share the net found
function recall(m, k) {
${b}
}
// of the takes the net called drum k, the share that really were
function precision(m, k) {
${c}
}

let m = confusion(net, book.test)
heat(m, 'confusion: the real drum across, the guess up (kick, tom, snare, hat)')
print('accuracy on the test takes:', accuracy(net, book.test))
for (let k = 0; k < 4; k++) print(book.names[k], m[k], '  recall', recall(m, k), '  precision', precision(m, k))
`;
export const L13_CONF_START = CONF(`  // your turn: for every take in set, add 1 to m[take.label][guessOf(net, take.x)]`,
  `  // your turn: m[k][k] divided by the sum of row k
  return 0`,
  `  // your turn: m[k][k] divided by the sum of column k (m[0][k] + m[1][k] + ...)
  return 0`);
export const L13_CONF = CONF(`  for (let take of set) m[take.label][guessOf(net, take.x)]++`,
  `  let row = 0
  for (let j = 0; j < m[k].length; j++) row += m[k][j]
  return row > 0 ? m[k][k] / row : 0`,
  `  let col = 0
  for (let j = 0; j < m.length; j++) col += m[j][k]
  return col > 0 ? m[k][k] / col : 0`);

const FOLD = body => DRUM_FIT + `
let all = book.train.concat(book.valid)      // 56 takes: everything that isn't the test set

// fold f of k: which takes to train on, which to hold out (as lists of indexes into all)
function fold(n, k, f) {
  let train = [], valid = []
${body}
  return { train: train, valid: valid }
}

let k = 5, scores = []
for (let f = 0; f < k; f++) {
  let parts = fold(all.length, k, f)
  let net = fit(parts.train.map(i => all[i]))
  scores.push(accuracy(net, parts.valid.map(i => all[i])))
}
let mean = scores.reduce((a, b) => a + b, 0) / k
let spread = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / k)

bars(scores, 'accuracy on each of the 5 folds')
print('the folds:', scores)
print('mean', mean, ' spread', spread)
`;
export const L13_FOLD_START = FOLD(`  // your turn: for every i from 0 to n - 1: held out (valid) when i % k === f, trained on otherwise`);
export const L13_FOLD = FOLD(`  for (let i = 0; i < n; i++) {
    if (i % k === f) valid.push(i)
    else train.push(i)
  }`);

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

// ================================================================== 14 convolution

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

const STRIDE = (a, b) => LOUD + `
// how many numbers come out: n in, a kernel of K, stepping by stride, with pad zeros added at each end
function outLength(n, K, stride, pad) {
${a}
}

function conv(x, k, stride, pad) {
  let out = []
  for (let at = -pad; at + k.length <= x.length + pad; at += stride) {     // at: where the kernel's first number sits
    let sum = 0
    for (let j = 0; j < k.length; j++) {
      let i = at + j
${b}
    }
    out.push(sum)
  }
  return out
}

let k = [-1, 0, 1]
for (let [stride, pad] of [[1, 0], [1, 1], [2, 0], [2, 1], [4, 1]]) {
  print('stride', stride, 'pad', pad, ':', conv(loud, k, stride, pad).length, 'out. outLength says', outLength(loud.length, 3, stride, pad))
}
curve(loud, 'loudness')
curve(conv(loud, k, 1, 1), 'rising, stride 1, pad 1')
`;
export const L14_STRIDE_START = STRIDE(`  return n      // your turn: Math.floor((n + 2 * pad - K) / stride) + 1`,
  `      // your turn: add k[j] * x[i], but only when i is inside x (i >= 0 and i < x.length). Outside counts as 0`);
export const L14_STRIDE = STRIDE(`  return Math.floor((n + 2 * pad - K) / stride) + 1`, `      if (i >= 0 && i < x.length) sum += k[j] * x[i]`);

const LAYER14 = (a, b) => `let clip = sweepBook().early[1]       // a quarter second with one rising chirp in it: 15 frames of 16 mel bands
let x = clip.x
play(clip.s)

// three kernels, each 2 frames long and 16 bands tall: minus the frame before, plus the frame after = "what just arrived?"
let W = [[], [], []]
for (let j = 0; j < 2; j++) {
  let sign = j === 0 ? -1 : 1
  W[0].push(Array.from({ length: 16 }, () => sign / 16))                     // anything arriving
  W[1].push(Array.from({ length: 16 }, (v, c) => (c < 8 ? sign / 8 : 0)))    // bass arriving
  W[2].push(Array.from({ length: 16 }, (v, c) => (c >= 8 ? sign / 8 : 0)))   // treble arriving
}
let b = [0, 0, 0]

// x[t][c]: frame t, band c.  W[o][j][c]: kernel o, its frame j, band c.  out[t][o]: kernel o's answer at frame t
function convLayer(x, W, b) {
  let K = W[0].length, out = []
  for (let t = 0; t + K <= x.length; t++) {
    let row = []
    for (let o = 0; o < W.length; o++) {
      let z = b[o]
${a}
      row.push(Math.max(0, z))               // ReLU
    }
    out.push(row)
  }
  return out
}

// how many knobs a convolution layer has
function count(nIn, nOut, K) {
${b}
}

let maps = convLayer(x, W, b)
heat(maps, 'three feature maps: time across; anything, bass, treble arriving')
print('this layer:', count(16, 3, 2), 'weights')
print('a dense layer from the same 15 x 16 picture to the same 14 x 3 answers:', 15 * 16 * 14 * 3 + 14 * 3)
`;
export const L14_LAYER_START = LAYER14(`      // your turn: add W[o][j][c] * x[t + j][c] for every kernel frame j (0 to K - 1) and every band c`,
  `  return 0      // your turn: each of the nOut kernels has K * nIn weights, and one bias`);
export const L14_LAYER = LAYER14(`      for (let j = 0; j < K; j++) {
        for (let c = 0; c < x[0].length; c++) z += W[o][j][c] * x[t + j][c]
      }`, `  return nOut * (K * nIn + 1)`);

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

const BACK14 = body => `function conv(x, k) {
  let out = []
  for (let t = 0; t + k.length <= x.length; t++) {
    let sum = 0
    for (let j = 0; j < k.length; j++) sum += k[j] * x[t + j]
    out.push(sum)
  }
  return out
}

// backward: dOut[t] says how much the loss moves per nudge of out[t]. Hand that on to the kernel and to the input
function convBack(x, k, dOut) {
  let dk = new Array(k.length).fill(0), dx = new Array(x.length).fill(0)
  for (let t = 0; t < dOut.length; t++) {
    for (let j = 0; j < k.length; j++) {
${body}
    }
  }
  return { dk: dk, dx: dx }
}

// the gradient check: a loss made from the output, its slope found by nudging, against yours
let x = [0.2, -0.5, 0.9, 0.4, -0.3, 0.8, 0.1], k = [0.5, -1, 0.25]
function lossOf(x, k) {
  let total = 0
  for (let v of conv(x, k)) total += v * v / 2      // so dLoss/dOut[t] is just out[t]
  return total
}
let mine = convBack(x, k, conv(x, k)), h = 0.0001
for (let j = 0; j < k.length; j++) {
  let up = k.slice(), down = k.slice()
  up[j] += h
  down[j] -= h
  print('kernel', j, '  backward', mine.dk[j], '  nudging', (lossOf(x, up) - lossOf(x, down)) / (2 * h))
}
for (let i of [0, 3, 6]) {
  let up = x.slice(), down = x.slice()
  up[i] += h
  down[i] -= h
  print('input', i, '   backward', mine.dx[i], '  nudging', (lossOf(up, k) - lossOf(down, k)) / (2 * h))
}
`;
export const L14_BACK_START = BACK14(`      // your turn: out[t] was made with k[j] * x[t + j]. So:
      //   dk[j] gets dOut[t] * x[t + j] added
      //   dx[t + j] gets dOut[t] * k[j] added`);
export const L14_BACK = BACK14(`      dk[j] += dOut[t] * x[t + j]
      dx[t + j] += dOut[t] * k[j]`);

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

// ================================================================== 15 sequences

const RNN = body => `// a recurrent cell, one number wide. h is its memory: what it knew before this step
function rnnStep(h, x, P) {
${body}
}

function run(xs, P) {                        // feed a whole sequence through, remembering every state
  let h = 0, states = []
  for (let x of xs) {
    h = rnnStep(h, x, P)
    states.push(h)
  }
  return states
}

// one hit at step 0, then thirty steps of silence: how long does the cell remember the hit?
let xs = [1]
for (let t = 0; t < 30; t++) xs.push(0)

curve(run(xs, { wx: 1, wh: 0.9, b: 0 }), 'wh 0.9')
curve(run(xs, { wx: 1, wh: 0.5, b: 0 }), 'wh 0.5')
print('wh 0.9, the state at steps 0, 10, 20, 30:', [0, 10, 20, 30].map(t => run(xs, { wx: 1, wh: 0.9, b: 0 })[t]))
`;
export const L15_RNN_START = RNN(`  return 0      // your turn: Math.tanh of (P.wx * x + P.wh * h + P.b)`);
export const L15_RNN = RNN(`  return Math.tanh(P.wx * x + P.wh * h + P.b)`);

const RNN_FNS = `function rnnStep(h, x, P) {
  return Math.tanh(P.wx * x + P.wh * h + P.b)
}
function run(xs, P) {
  let h = 0, states = []
  for (let x of xs) {
    h = rnnStep(h, x, P)
    states.push(h)
  }
  return states
}
`;
const VANISH = body => RNN_FNS + `
// how much does the last state move when the first state moves a hair? The chain rule, walked backwards:
// every step from the end down to step 1 multiplies in its own little slope
function gradThrough(states, P) {
  let g = 1
  for (let t = states.length - 1; t >= 1; t--) {
${body}
  }
  return g
}

let P = { wx: 1, wh: 0.9, b: 0 }
let xs = []
for (let t = 0; t < 60; t++) xs.push(0.5 * Math.sin(0.3 * t))      // a slow wobble going in

// the same thing by nudging: start from a given first state, run the rest, see where the last state lands
function lastFrom(h0, n) {
  let h = h0
  for (let t = 1; t < n; t++) h = rnnStep(h, xs[t], P)
  return h
}

let sizes = []
for (let n of [2, 5, 10, 20, 40, 60]) {
  let states = run(xs.slice(0, n), P), e = 0.0001
  let nudged = (lastFrom(states[0] + e, n) - lastFrom(states[0] - e, n)) / (2 * e)
  print(n, 'steps:   backwards', gradThrough(states, P), '  nudging', nudged)
}
for (let n = 2; n <= 60; n++) sizes.push(Math.abs(gradThrough(run(xs.slice(0, n), P), P)))
curve(sizes, 'the gradient that reaches back n steps')
print('and with no squash and wh = 1.2, 40 steps multiply to', Math.pow(1.2, 40))
`;
export const L15_VANISH_START = VANISH(`    // your turn: g is multiplied by P.wh * (1 - states[t] * states[t])     (the tanh's slope, times the weight)`);
export const L15_VANISH = VANISH(`    g *= P.wh * (1 - states[t] * states[t])`);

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

// ================================================================== 16 attention

const ATT_TOP = `function softmax(z) {
  let m = Math.max(...z), e = z.map(v => Math.exp(v - m)), sum = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / sum)
}
function dot(a, b) {                         // the dot product: matching numbers multiplied, all added up
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
`;
const ATTEND = (a, b) => ATT_TOP + `
function attend(q, keys, values) {
  let d = q.length
  let scores = []
${a}
  let weights = softmax(scores)
  let out = new Array(values[0].length).fill(0)
${b}
  return { weights: weights, out: out }
}

// four remembered moments. The key is what a moment can be found by; the value is what it gives back
let keys = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0.7, 0.7, 0, 0]]
let values = [[110, 0.2], [220, 0.9], [330, 0.5], [440, 0.1]]       // say: a pitch and a brightness

let found = attend([4, 0, 0, 0], keys, values)
bars(found.weights, 'how much each memory gets')
print('weights', found.weights)
print('what comes back', found.out)
`;
export const L16_ATTEND_START = ATTEND(`  // your turn: for every key k, push dot(q, k) / Math.sqrt(d)`,
  `  // your turn: for every memory i and every number j: out[j] gets weights[i] * values[i][j] added`);
export const L16_ATTEND = ATTEND(`  for (let k of keys) scores.push(dot(q, k) / Math.sqrt(d))`,
  `  for (let i = 0; i < values.length; i++) {
    for (let j = 0; j < out.length; j++) out[j] += weights[i] * values[i][j]
  }`);

const TIE = body => ATT_TOP + `
// Neurosonde's grain picker, from the memory lesson: closer keys score higher
function recall(q, keys, beta) {
  let scores = []
  for (let k of keys) {
    let d2 = 0
    for (let j = 0; j < q.length; j++) d2 += (q[j] - k[j]) ** 2
    scores.push(-0.5 * beta * d2)
  }
  return softmax(scores)
}

// the same thing written with dot products
function dotScores(q, keys, beta) {
  let scores = []
  for (let k of keys) {
${body}
  }
  return scores
}

let keys = [[0, 0], [1, 0], [0, 2], [-1, -1], [0.9, 0.3]]
let q = [0.8, 0.2]
print('by distance:   ', recall(q, keys, 3))
print('by dot product:', softmax(dotScores(q, keys, 3)))
bars(softmax(dotScores(q, keys, 3)), 'the same weights, by dot product')
`;
export const L16_TIE_START = TIE(`    // your turn: beta * dot(q, k), minus 0.5 * beta * dot(k, k)
    scores.push(0)`);
export const L16_TIE = TIE(`    scores.push(beta * dot(q, k) - 0.5 * beta * dot(k, k))`);

const SELF = idx => ATT_TOP + `function times(W, x) {                       // a matrix times a vector: one dot product per row
  return W.map(row => dot(row, x))
}

// self-attention: every row of X asks, every row answers
function selfAttention(X, Wq, Wk, Wv) {
  let Q = X.map(x => times(Wq, x))           // each row's question
  let K = X.map(x => times(Wk, x))           // each row's label: what it can be found by
  let V = X.map(x => times(Wv, x))           // each row's content: what it gives when found
  let T = X.length, d = Q[0].length, A = [], out = []
  for (let t = 0; t < T; t++) {
    let scores = []
    for (let s = 0; s < T; s++) scores.push(dot(Q[t], K[s]) / Math.sqrt(d))
    A.push(softmax(scores))                  // row t of A: how much step t listens to every step s
  }
  for (let t = 0; t < T; t++) {
    let o = new Array(V[0].length).fill(0)
    for (let s = 0; s < T; s++) {
      for (let j = 0; j < o.length; j++) o[j] += ${idx} * V[s][j]
    }
    out.push(o)
  }
  return { A: A, out: out }
}

// a test with a known answer. Every row of X ends in a 1, and Wv picks out just that 1:
// so every value is [1], and any honest mix of them must come out as exactly 1
let X = [[0.5, -1, 1], [2, 0.3, 1], [-1, 1.5, 1], [0.2, 0.2, 1]]
let Wq = [[1, 0, 0], [0, 1, 0]], Wk = [[0, 2, 0], [2, 0, 0]], Wv = [[0, 0, 1]]
let r = selfAttention(X, Wq, Wk, Wv)
heat(r.A, 'attention: who listens to whom')
print('each of these should be exactly 1:', r.out.map(o => o[0]))
`;
export const L16_SELF_START = SELF('A[s][t]');
export const L16_SELF = SELF('A[t][s]');

const POS = body => `// where am I in the sequence? d numbers for position pos: pairs of sin and cos, each pair turning slower
function posEnc(pos, d) {
  let pe = []
  for (let j = 0; j < d; j++) {
    let pair = Math.floor(j / 2)                       // numbers 0 and 1 are pair 0, 2 and 3 are pair 1 ...
    let speed = 1 / Math.pow(10000, 2 * pair / d)      // pair 0 turns fastest
${body}
  }
  return pe
}

let table = []
for (let pos = 0; pos < 48; pos++) table.push(posEnc(pos, 16))
heat(table, 'positions 0 to 47 across; the 16 numbers of each, up')
print('position 0:', posEnc(0, 8))
print('position 1:', posEnc(1, 8))
print('position 2:', posEnc(2, 8))
`;
export const L16_POS_START = POS(`    // your turn: an even j gets Math.sin(pos * speed), an odd j gets Math.cos(pos * speed)
    pe.push(0)`);
export const L16_POS = POS(`    pe.push(j % 2 === 0 ? Math.sin(pos * speed) : Math.cos(pos * speed))`);

const POS_FN = `function posEnc(pos, d) {
  let pe = []
  for (let j = 0; j < d; j++) {
    let speed = 1 / Math.pow(10000, 2 * Math.floor(j / 2) / d)
    pe.push(j % 2 === 0 ? Math.sin(pos * speed) : Math.cos(pos * speed))
  }
  return pe
}
`;
const FORMER = pos => POS_FN + `
// the task: a motif of 6 notes (4 pitches, numbered 0 to 3) played backwards. A retrograde
let T = 6
function motif() {
  let m = []
  for (let t = 0; t < T; t++) m.push(Math.floor(random() * 4))
  return m
}
function backwards(m) {
  return m.slice().reverse()
}

// one transformer block: 16 numbers a note. pos says how a position is written into them (null: not at all)
let model = former({ d: 16, symbols: 4, length: T, pos: ${pos} })

let losses = []
for (let step = 0; step < 800; step++) {
  let m = motif()
  losses.push(model.learn(m, backwards(m)))  // forward, cross-entropy on all 6 notes, backward, one Adam step
}
curve(losses, 'cross-entropy')

let right = 0
for (let k = 0; k < 100; k++) {
  let m = motif(), g = model.forward(m).guess, want = backwards(m)
  for (let t = 0; t < T; t++) if (g[t] === want[t]) right++
}
print('notes right:', right, 'of', 100 * T)

let show = [0, 1, 2, 3, 3, 1]
let f = model.forward(show)
print(show, 'backwards, says the model:', f.guess)
heat(f.attention, 'attention: the note being written across, the note it listens to up')
print(model.count(), 'weights')

let hz = [220, 277, 330, 415]                // hear it: the motif, then the model's answer
for (let note of show.concat(f.guess)) play(synth('pluck', hz[note], 0.18))
`;
export const L16_FORMER_START = FORMER('null');
export const L16_FORMER = FORMER('posEnc');

const BLOCK = (a, b) => ATT_TOP + `function times(W, x) {
  return W.map(row => dot(row, x))
}
function add(a, b) {                         // two vectors added, number by number
  return a.map((v, j) => v + b[j])
}
` + POS_FN + `
function selfAttention(X, Wq, Wk, Wv) {
  let Q = X.map(x => times(Wq, x)), K = X.map(x => times(Wk, x)), V = X.map(x => times(Wv, x))
  let d = Q[0].length
  let A = Q.map(q => softmax(K.map(k => dot(q, k) / Math.sqrt(d))))
  return A.map(w => {
    let o = new Array(d).fill(0)
    w.forEach((a, s) => { for (let j = 0; j < d; j++) o[j] += a * V[s][j] })
    return o
  })
}

// train the kit's block on the retrograde, as before
let T = 6
let model = former({ d: 16, symbols: 4, length: T, pos: posEnc })
for (let step = 0; step < 800; step++) {
  let m = []
  for (let t = 0; t < T; t++) m.push(Math.floor(random() * 4))
  model.learn(m, m.slice().reverse())
}
let w = model.weights()                      // every learned matrix, as plain lists: E, Wq, Wk, Wv, W1, b1, W2, b2, Wo, bo

// the whole block, by hand, from those weights
function block(notes) {
  // 1. each note's embedding (a learned row of E), plus its position
  let X = notes.map((note, t) => add(w.E[note], posEnc(t, 16)))
  // 2. self-attention, added back on to what came in: a residual connection
  let att = selfAttention(X, w.Wq, w.Wk, w.Wv)
${a}
  // 3. a little two-layer network on every row (ReLU in the middle), added back on as well
  let x2 = x1.map(x => {
    let hidden = add(times(w.W1, x), w.b1).map(v => Math.max(0, v))
    let m = add(times(w.W2, hidden), w.b2)
${b}
  })
  // 4. a last layer scores the four pitches for every row
  return x2.map(x => softmax(add(times(w.Wo, x), w.bo)))
}

let show = [2, 0, 3, 3, 1, 0]
let mine = block(show).map(p => p.indexOf(Math.max(...p)))
print('the motif        ', show)
print('the kit\\'s block  ', model.forward(show).guess)
print('yours, by hand   ', mine)
`;
export const L16_BLOCK_START = BLOCK(`  let x1 = att                               // your turn: every row of X plus its row of att: X.map((x, t) => add(x, att[t]))`,
  `    return m                                 // your turn: add(x, m)`);
export const L16_BLOCK = BLOCK(`  let x1 = X.map((x, t) => add(x, att[t]))`, `    return add(x, m)`);

// ================================================================== 17 small and fast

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

const CHIP = w => C`#include <stdint.h>

/* the same network, compiled for the SP-1's chip (a Cortex-M4F). No main, no printf: just the tables and the code */
` + Q_TABLES(w) + C`
#define M1 ${Q.m1}

int classify(const int8_t *x)
{
    int8_t h[12];                                  /* the only working memory: 12 bytes on the stack */
    for (int o = 0; o < 12; o++) {
        int32_t acc = b1[o];
        for (int i = 0; i < 16; i++) acc += W1[o * 16 + i] * x[i];
        int32_t v = (int32_t)(((int64_t)acc * M1 + (1 << 14)) >> 15);
        if (v < 0) v = 0;
        if (v > 127) v = 127;
        h[o] = (int8_t)v;
    }
    int best = 0;
    int32_t top = 0;
    for (int o = 0; o < 4; o++) {
        int32_t acc = b2[o];
        for (int i = 0; i < 12; i++) acc += W2[o * 12 + i] * h[i];
        if (o == 0 || acc > top) { top = acc; best = o; }
    }
    return best;
}
`;
export const L17_CHIP_START = CHIP('int8_t ');
export const L17_CHIP = CHIP('const int8_t ');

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

const CARD = body => RELU_NET + `
// measure it, once, on takes nothing has touched
let m = []
for (let k = 0; k < 4; k++) m.push([0, 0, 0, 0])
for (let take of book.test) m[take.label][guessOf(net, take.x)]++
let recalls = m.map((row, k) => row[k] / row.reduce((a, b) => a + b, 0))

print('test accuracy', accuracy(net, book.test), '  across the room', accuracy(net, book.far))
for (let k = 0; k < 4; k++) print(book.names[k], m[k], '  recall', recalls[k])
print(net.count(), 'weights')
heat(m, 'confusion: the real drum across, the guess up')

// the model card: what someone needs to know before they trust this model
let card = {
${body}
}
for (let key in card) print(key + ':', card[key])
`;
export const L17_CARD_START = CARD(`  name: '',           // what you call it
  does: '',           // one sentence: what goes in, what comes out
  data: '',           // what it learned from, and how much of it
  accuracy: 0,        // on the 100 test takes, as measured above (0 to 1)
  far: 0,             // and on the takes from across the room
  worst: '',          // the drum it misses most often: the name with the lowest recall
  fails: '',          // where it fails, in your own words: what would you warn a friend about?
  bytes: 0,           // its size as int8: one byte a weight`);
export const L17_CARD = CARD(`  name: 'four drums, small',
  does: 'Takes 16 mel bands averaged over a 128 ms drum hit and says kick, tom, snare or hat.',
  data: '24 synthetic takes, six of each drum, all recorded close and loud. Validated on 32 more, tested on 100.',
  accuracy: accuracy(net, book.test),
  far: accuracy(net, book.far),
  worst: book.names[recalls.indexOf(Math.min(...recalls))],
  fails: 'Mixes up kicks and low toms. From across the room (20 dB quieter, more hiss) it is right little more than half the time: it never heard a quiet take.',
  bytes: net.count(),`);

// ================================================================== puzzles

const ADAMW = body => `// two weights that start the same. One sits on a steep slope (big gradients), one on a gentle one.
// Their gradients here pull neither up nor down on average: only the decay should move them
function run(rule) {
  let p = [1, 1], s = { rate: 0.01, b1: 0.9, b2: 0.999, eps: 1e-8, decay: 0.1, t: 0, m: [0, 0], v: [0, 0] }
  for (let t = 0; t < 500; t++) {
    let wobble = Math.sin(t)                 // a gradient that averages out to nothing
    rule(p, [100 * wobble, 0.01 * wobble], s)
  }
  return p
}

// the old way: the decay is added to the gradient, and goes through Adam's scaling with it
function adamL2(p, g, s) {
  s.t++
  for (let i = 0; i < p.length; i++) {
    let gi = g[i] + s.decay * p[i]
    s.m[i] = s.b1 * s.m[i] + (1 - s.b1) * gi
    s.v[i] = s.b2 * s.v[i] + (1 - s.b2) * gi * gi
    let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t)), vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
    p[i] -= s.rate * mhat / (Math.sqrt(vhat) + s.eps)
  }
}

// AdamW: the decay kept apart from the gradient
function adamW(p, g, s) {
  s.t++
  for (let i = 0; i < p.length; i++) {
    s.m[i] = s.b1 * s.m[i] + (1 - s.b1) * g[i]
    s.v[i] = s.b2 * s.v[i] + (1 - s.b2) * g[i] * g[i]
    let mhat = s.m[i] / (1 - Math.pow(s.b1, s.t)), vhat = s.v[i] / (1 - Math.pow(s.b2, s.t))
${body}
  }
}

print('decay through the gradient: steep, gentle =', run(adamL2))
print('AdamW:                      steep, gentle =', run(adamW))
`;
export const P_ADAMW_START = ADAMW(`    p[i] -= s.rate * mhat / (Math.sqrt(vhat) + s.eps)      // your turn: the weight should also lose s.rate * s.decay * p[i]`);
export const P_ADAMW = ADAMW(`    p[i] -= s.rate * (mhat / (Math.sqrt(vhat) + s.eps) + s.decay * p[i])`);

export const P_FIELD = stack => `// a snare lasts about 200 ms. Frames are 32 ms long and a new one starts every 16 ms,
// so a network has to see at least 12 frames at once to hear a whole one.
// Design the stack: each layer is [kernel, stride, channels out]. The picture going in is 32 frames of 16 bands.
let stack = ${stack}

let r = 1, jump = 1, frames = 32, bands = 16, weights = 0
for (let [K, stride, out] of stack) {
  r += (K - 1) * jump
  jump *= stride
  frames = Math.floor((frames - K) / stride) + 1
  weights += out * (K * bands + 1)
  bands = out
}
print('sees', r, 'frames:', (r - 1) * 16 + 32, 'ms')
print(frames, 'frames come out,', weights, 'weights')
`;
export const P_FIELD_START = P_FIELD(`[
  [3, 1, 8],
]`);
export const P_FIELD_SOLVED = P_FIELD(`[
  [3, 2, 6],
  [3, 2, 6],
  [3, 1, 6],
]`);
