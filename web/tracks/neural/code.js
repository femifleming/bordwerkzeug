// neural: the code each step starts from (…_START) and a solution that passes its check.
// Kept apart from track.js so the lessons read as prose there.
const C = String.raw;

// ------------------------------------------------------------------ 1 a line that learns

export const DATA1 = [[0.0, 0.62], [0.1, 0.81], [0.2, 1.17], [0.3, 1.38], [0.4, 1.70], [0.5, 1.98], [0.6, 2.31], [0.7, 2.52], [0.8, 2.93], [0.9, 3.12]];
const DATA = `// each point: [knob position, the cutoff you heard in kHz]
let data = [[0.0, 0.62], [0.1, 0.81], [0.2, 1.17], [0.3, 1.38], [0.4, 1.70],
            [0.5, 1.98], [0.6, 2.31], [0.7, 2.52], [0.8, 2.93], [0.9, 3.12]]
`;

export const L1_HAND = DATA + `
let w = 1      // the weight: how steeply the cutoff climbs with the knob
let b = 0      // the bias: where the line starts, at knob 0

function predict(x) {
  return w * x + b
}

dots(data)
line(predict)
`;

const LOSS = `function loss(w, b) {
  let total = 0
  for (let i = 0; i < data.length; i++) {
    let x = data[i][0]
    let y = data[i][1]
    let error = (w * x + b) - y      // prediction minus what really happened
    total = total + error * error
  }
  return total / data.length
}
`;
export const L1_LOSS_START = DATA + `
function loss(w, b) {
  let total = 0
  for (let i = 0; i < data.length; i++) {
    let x = data[i][0]
    let y = data[i][1]
    let error = (w * x + b) - y      // prediction minus what really happened
    // add error * error to total
  }
  return total
}

print('a flat line at 0:', loss(0, 0))
print('your line by hand:', loss(2.8, 0.6))
`;
export const L1_LOSS = DATA + '\n' + LOSS + `
print('a flat line at 0:', loss(0, 0))
print('your line by hand:', loss(2.8, 0.6))
`;

export const L1_DESCENT = rate => DATA + '\n' + LOSS + `
let w = 0        // start knowing nothing
let b = 0
let rate = ${rate}   // the learning rate
let losses = []

for (let epoch = 0; epoch < 200; epoch++) {
  let h = 0.0001
  let gw = (loss(w + h, b) - loss(w, b)) / h     // the slope for w
  let gb = (loss(w, b + h) - loss(w, b)) / h     // the slope for b
  w = w - rate * gw                              // downhill
  b = b - rate * gb
  losses.push(loss(w, b))
}

curve(losses)
print('w', w, 'b', b, 'loss', loss(w, b))
dots(data)
line(x => w * x + b)
`;

export const L1_GRAD_START = DATA + '\n' + LOSS + `
function grad(w, b) {
  let gw = 0, gb = 0
  for (let i = 0; i < data.length; i++) {
    let x = data[i][0]
    let y = data[i][1]
    let error = (w * x + b) - y
    // add this point's slopes to gw and gb
  }
  return [gw / data.length, gb / data.length]
}

let w = 0, b = 0, rate = 0.5, losses = []
for (let epoch = 0; epoch < 100; epoch++) {
  let g = grad(w, b)
  w = w - rate * g[0]
  b = b - rate * g[1]
  losses.push(loss(w, b))
}
curve(losses)
print('w', w, 'b', b)
`;
export const L1_GRAD = L1_GRAD_START.replace('    // add this point\'s slopes to gw and gb', '    gw += 2 * error * x\n    gb += 2 * error');

// ------------------------------------------------------------------ 2 one neuron

export const L2_ACTS_START = `function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))      // Math.exp(z) is e (2.718...) to the power z
}

function relu(z) {
  return z      // your turn: below 0 should come out as 0
}

line(sigmoid)
line(Math.tanh)
`;
export const L2_ACTS = L2_ACTS_START.replace('return z      // your turn: below 0 should come out as 0', 'return Math.max(0, z)') + 'line(relu)\n';

export const L2_SHAPE_START = `function shaped(gain) {
  // a 220 Hz sine, made louder by gain, then bent by tanh
  return sound(n => Math.tanh(gain * Math.sin(2 * Math.PI * 220 * n / SR)) * 0.5, 1)
}

shaped(1)
`;
export const L2_SHAPE = L2_SHAPE_START + 'shaped(8)\n';

const DRUMS = `let data = []
for (let i = 0; i < 30; i++) {
  data.push([0.25 + 0.1 * randn(), 0.7 + 0.1 * randn(), 0])    // a kick: dark and loud, label 0
  data.push([0.7 + 0.1 * randn(), 0.35 + 0.1 * randn(), 1])    // a hat: bright and quieter, label 1
}

function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))
}
`;
export const L2_HAND_START = DRUMS + `
let w1 = 0, w2 = 0, b = 0      // your knobs

function neuron(x1, x2) {
  return sigmoid(w1 * x1 + w2 * x2 + b)
}

boundary(neuron)    // the background: what the neuron says everywhere
dots(data, data.map(p => p[2]))
`;
export const L2_HAND = L2_HAND_START.replace('let w1 = 0, w2 = 0, b = 0', 'let w1 = 10, w2 = -10, b = 0.5');

export const L2_TRAIN_START = DRUMS + `
let w1 = 0, w2 = 0, b = 0
function neuron(x1, x2) {
  return sigmoid(w1 * x1 + w2 * x2 + b)
}

let rate = 0.5, losses = []
for (let epoch = 0; epoch < 100; epoch++) {
  let total = 0
  for (let [x1, x2, label] of data) {
    let p = neuron(x1, x2)
    total += -(label * Math.log(p) + (1 - label) * Math.log(1 - p))    // cross-entropy
    let err = p - label
    // three updates: w1, w2 and b, each downhill
  }
  losses.push(total / data.length)
}

curve(losses, 'cross-entropy')
boundary(neuron)
dots(data, data.map(p => p[2]))
print('w1', w1, 'w2', w2, 'b', b)
`;
export const L2_TRAIN = L2_TRAIN_START.replace('    // three updates: w1, w2 and b, each downhill', '    w1 -= rate * err * x1\n    w2 -= rate * err * x2\n    b -= rate * err');

// ------------------------------------------------------------------ 3 layers

export const L3_DENSE_START = `// W: one row of weights per output. b: one bias per output. x: the inputs. act: the activation
function dense(W, b, x, act) {
  let y = []
  for (let o = 0; o < W.length; o++) {
    let z = b[o]
    // add W[o][i] * x[i] for every input i
    y.push(act(z))
  }
  return y
}

let W = [[1, 2], [-1, 0.5], [0, 3]]    // 3 neurons, 2 inputs each
let b = [0.5, 0, -1]
print(dense(W, b, [2, 4], z => z))     // z => z: no bend at all, to check the sums
`;
const DENSE = L3_DENSE_START.split('\nlet W = ')[0].replace('    // add W[o][i] * x[i] for every input i', '    for (let i = 0; i < x.length; i++) z += W[o][i] * x[i]');
export const L3_DENSE = DENSE + `
let W = [[1, 2], [-1, 0.5], [0, 3]]    // 3 neurons, 2 inputs each
let b = [0.5, 0, -1]
print(dense(W, b, [2, 4], z => z))     // z => z: no bend at all, to check the sums
`;

export const L3_XOR_START = DENSE + `
function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))
}

let W1 = [[6, 6], [-6, -6]], b1 = [-3, 9]    // hidden: "at least one" (OR) and "not both" (NAND)
let W2 = [[8, 8]], b2 = [-12]                // out: "both of those" (AND)

function forward(x1, x2) {
  // the hidden layer, then the output layer on what it gives
  return 0
}

for (let [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) print(a, c, '->', forward(a, c))
boundary(forward)
dots([[0, 0], [1, 1], [0, 1], [1, 0]], [0, 0, 1, 1])
`;
export const L3_XOR = L3_XOR_START.replace('  // the hidden layer, then the output layer on what it gives\n  return 0', '  let hidden = dense(W1, b1, [x1, x2], sigmoid)\n  return dense(W2, b2, hidden, sigmoid)[0]');

export const L3_COUNT_START = `function count(sizes) {
  let total = 0
  // for each layer: sizes[k] in, sizes[k + 1] out
  return total
}

print('XOR net', count([2, 2, 1]))
print('Neurosonde encoder', count([84, 128, 64, 32]))
print('Neurosonde decoder', count([16, 128, 128, 164]))
`;
export const L3_COUNT = L3_COUNT_START.replace('  // for each layer: sizes[k] in, sizes[k + 1] out', '  for (let k = 0; k + 1 < sizes.length; k++) {\n    total += sizes[k] * sizes[k + 1] + sizes[k + 1]\n  }');

export const L3_KIT_START = `let net = mlp([2, 4, 1], 'tanh', 'sigmoid')

print('knobs:', net.count())
for (let [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) print(a, c, '->', net.forward([a, c]))
heat(net.layers[0].W, 'the first layer\\'s weights')
`;

// ------------------------------------------------------------------ 4 backprop

export const L4_SLOPE_START = `function slope(f, x) {
  let h = 0.0001
  return 0      // your turn
}

print(slope(x => x * x, 3))
print(slope(Math.sin, 0))
`;
export const L4_SLOPE = L4_SLOPE_START.replace('return 0      // your turn', 'return (f(x + h) - f(x - h)) / (2 * h)');

const AG_TOP = `function value(data, kids = []) {
  return { data: data, grad: 0, kids: kids, back: () => {} }
}

function add(a, b) {
  let out = value(a.data + b.data, [a, b])
  out.back = () => {
    a.grad += out.grad
    b.grad += out.grad
  }
  return out
}
`;
const MUL_OPEN = `
function mul(a, b) {
  let out = value(a.data * b.data, [a, b])
  out.back = () => {
    // your turn: pass the gradient on to a and to b
  }
  return out
}
`;
const MUL = MUL_OPEN.replace('    // your turn: pass the gradient on to a and to b', '    a.grad += b.data * out.grad\n    b.grad += a.data * out.grad');
const BACKWARD = `
// the walk: every value after the ones it was made from, then back() from the end
function backward(out) {
  let order = [], seen = new Set()
  function visit(v) {
    if (seen.has(v)) return
    seen.add(v)
    for (let k of v.kids) visit(k)
    order.push(v)
  }
  visit(out)
  out.grad = 1
  for (let i = order.length - 1; i >= 0; i--) order[i].back()
}
`;
const AG_TRY = `
let a = value(2), b = value(-3), c = value(10)
let d = add(mul(a, b), c)          // d = a * b + c
backward(d)
print('d', d.data, ' a.grad', a.grad, ' b.grad', b.grad, ' c.grad', c.grad)
`;
export const L4_AG_START = AG_TOP + MUL_OPEN + BACKWARD + AG_TRY;
export const L4_AG = AG_TOP + MUL + BACKWARD + AG_TRY;

const TANH_OPEN = `
function tanhOf(a) {
  let t = Math.tanh(a.data)
  let out = value(t, [a])
  out.back = () => {
    // your turn: the slope of tanh is 1 - t * t
  }
  return out
}
`;
const TANH = TANH_OPEN.replace('    // your turn: the slope of tanh is 1 - t * t', '    a.grad += (1 - t * t) * out.grad');
const TANH_TRY = `
function slope(f, x) {
  let h = 0.0001
  return (f(x + h) - f(x - h)) / (2 * h)
}
for (let x of [-1.5, 0, 0.7]) {
  let a = value(x)
  backward(tanhOf(a))
  print('at', x, ' autograd', a.grad, ' nudging', slope(Math.tanh, x))
}
`;
export const L4_TANH_START = AG_TOP + MUL + TANH_OPEN + BACKWARD + TANH_TRY;
export const L4_TANH = AG_TOP + MUL + TANH + BACKWARD + TANH_TRY;

const XOR_NET = `
let params = []
function param() {                  // a knob: a value starting at a small random number
  let v = value(randn())
  params.push(v)
  return v
}
let hidden = []
for (let k = 0; k < 3; k++) hidden.push({ w1: param(), w2: param(), b: param() })
let top = { w: [param(), param(), param()], b: param() }

function net(x1, x2) {
  let sum = top.b
  for (let k = 0; k < 3; k++) {
    let n = hidden[k]
    let act = tanhOf(add(add(mul(n.w1, value(x1)), mul(n.w2, value(x2))), n.b))
    sum = add(sum, mul(top.w[k], act))
  }
  return tanhOf(sum)
}

let xor = [[0, 0, -1], [0, 1, 1], [1, 0, 1], [1, 1, -1]]
let rate = 0.1, losses = []
for (let epoch = 0; epoch < 300; epoch++) {
  let loss = value(0)
  for (let [x1, x2, t] of xor) {
    let e = add(net(x1, x2), value(-t))      // the error
    loss = add(loss, mul(e, e))              // squared, added up
  }
  backward(loss)
  for (let q of params) {
    // your turn: one step downhill, then zero the grad
  }
  losses.push(loss.data)
}

curve(losses)
for (let [x1, x2, t] of xor) print(x1, x2, '->', net(x1, x2).data, ' (want', t + ')')
boundary((x, y) => (net(x, y).data + 1) / 2)
dots(xor, xor.map(p => (p[2] + 1) / 2))
`;
export const L4_XOR_START = AG_TOP + MUL + TANH + BACKWARD + XOR_NET;
export const L4_XOR = L4_XOR_START.replace('    // your turn: one step downhill, then zero the grad', '    q.data -= rate * q.grad\n    q.grad = 0');

// ------------------------------------------------------------------ 5 ears

export const L5_SPEC = kind => `let s = synth('${kind}', 220, 1)
play(s)

let pic = []
for (let f of frames(s)) pic.push(spectrum(f))
heat(pic, 'spectrogram: time across, frequency up')
print(pic.length, 'frames of', pic[0].length, 'bins')
`;

const MEL_FN = `function hzToMel(hz) {
  return 2595 * Math.log10(1 + hz / 700)
}
`;
export const L5_MEL_START = `function hzToMel(hz) {
  return hz      // your turn
}

for (let hz of [100, 200, 1000, 2000, 4000, 8000]) print(hz, 'Hz is', hzToMel(hz), 'mel')
`;
export const L5_MEL = MEL_FN + `
for (let hz of [100, 200, 1000, 2000, 4000, 8000]) print(hz, 'Hz is', hzToMel(hz), 'mel')
`;

const BANDS_OPEN = `
// mags: one spectrum (256 numbers). n: how many bands. Gives back n numbers in dB
function melBands(mags, n) {
  let top = hzToMel(SR / 2)                // the highest frequency there is, in mel
  let energy = []
  for (let b = 0; b < n; b++) energy.push(0)
  for (let k = 0; k < mags.length; k++) {
    let hz = k * SR / (2 * mags.length)    // bin k's frequency
    // which band? then add mags[k] squared to it
  }
  return energy.map(e => 10 * Math.log10(e + 1e-9))
}
`;
const BANDS = BANDS_OPEN.replace('    // which band? then add mags[k] squared to it', '    let band = Math.min(n - 1, Math.floor(hzToMel(hz) / top * n))\n    energy[band] += mags[k] * mags[k]');
const BANDS_TRY = `
let s = synth('pluck', 220, 1)
let pic = []
for (let f of frames(s)) pic.push(melBands(spectrum(f), 16))
heat(pic, 'mel spectrogram: 16 bands')
`;
export const L5_BANDS_START = MEL_FN + BANDS_OPEN + BANDS_TRY;
export const L5_BANDS = MEL_FN + BANDS + BANDS_TRY;

const STD_OPEN = `function standardise(rows) {
  let d = rows[0].length, mean = [], std = []
  for (let j = 0; j < d; j++) {
    let sum = 0
    for (let r of rows) sum += r[j]
    mean.push(sum / rows.length)
  }
  for (let j = 0; j < d; j++) {
    // the spread of column j: square root of the average of (r[j] - mean[j]) squared
    std.push(1)
  }
  let out = []
  for (let r of rows) {
    let row = []
    for (let j = 0; j < d; j++) row.push(r[j])      // your turn: shift and scale
    out.push(row)
  }
  return out
}
`;
const STD = STD_OPEN
  .replace('    // the spread of column j: square root of the average of (r[j] - mean[j]) squared\n    std.push(1)', '    let sq = 0\n    for (let r of rows) sq += (r[j] - mean[j]) ** 2\n    std.push(Math.sqrt(sq / rows.length) || 1)')
  .replace('row.push(r[j])      // your turn: shift and scale', 'row.push((r[j] - mean[j]) / std[j])');
const STD_TRY = `
let mels = melFrames(synth('saw', 110, 0.5))     // the kit's version of your melBands, for every frame
let st = standardise(mels)
print('before:', mels[3].slice(0, 4))
print('after: ', st[3].slice(0, 4))
heat(st, 'standardised')
`;
export const L5_STD_START = STD_OPEN + STD_TRY;
export const L5_STD = STD + STD_TRY;

const CLASS_TOP = `let book = soundBook()
print(book.x.length, 'frames:', book.names)

function softmax(z) {
  let m = Math.max(...z)                   // ...z spreads the list out: Math.max(z[0], z[1], ...)
  let e = z.map(v => Math.exp(v - m))
  let sum = e.reduce((a, b) => a + b, 0)   // add them all up
  return e.map(v => v / sum)
}

let train = [], valid = []
for (let i = 0; i < book.x.length; i++) {
`;
const CLASS_REST = `}

let net = mlp([16, 12, 4], 'tanh', 'linear')
let rate = 0.02, trainLoss = [], validLoss = []

function lossOf(i, learn) {
  let p = softmax(net.forward(book.x[i]))
  let label = book.labels[i]
  if (learn) {
    let dz = p.slice()       // p - target: the target is 1 at the label, 0 elsewhere
    dz[label] -= 1
    net.backward(dz)
    net.step(rate)
  }
  return -Math.log(p[label])
}

for (let epoch = 0; epoch < 30; epoch++) {
  let t = 0, v = 0
  for (let i of train) t += lossOf(i, true)
  for (let i of valid) v += lossOf(i, false)   // held out: measured, never learned from
  trainLoss.push(t / Math.max(1, train.length))
  validLoss.push(v / Math.max(1, valid.length))
}
curve(trainLoss, 'train')
curve(validLoss, 'held out')

let right = 0
for (let i of valid) {
  let p = softmax(net.forward(book.x[i]))
  if (p.indexOf(Math.max(...p)) === book.labels[i]) right++
}
print('held-out frames recognised:', right, 'of', valid.length)
`;
export const L5_CLASS_START = CLASS_TOP + '  // every 10th frame (i % 10 === 9) to valid, the rest to train\n' + CLASS_REST;
export const L5_CLASS = CLASS_TOP + '  if (i % 10 === 9) valid.push(i)\n  else train.push(i)\n' + CLASS_REST;

// ------------------------------------------------------------------ 6 latent

const AE_OPEN = `let book = soundBook()
let enc = mlp([16, 8, 2], 'tanh', 'linear')     // 16 mel bands -> 2 latent numbers
let dec = mlp([2, 8, 16], 'tanh', 'linear')     // 2 -> 16 again
let rate = 0.03, losses = []

for (let epoch = 0; epoch < 100; epoch++) {
  let total = 0
  for (let x of book.x) {
    let z = enc.forward(x)
    let y = dec.forward(z)
    let dy = []
    for (let j = 0; j < 16; j++) {
      let e = y[j] - x[j]
      total += e * e / 16
      dy.push(2 * e / 16)
    }
    let dz = dec.backward(dy)
    // the encoder's turn
    dec.step(rate)
    enc.step(rate)
  }
  losses.push(total / book.x.length)
}
curve(losses, 'reconstruction')
`;
export const L6_AE_START = AE_OPEN;
export const L6_AE = AE_OPEN.replace('    // the encoder\'s turn', '    enc.backward(dz)');
export const L6_PLOT_START = `
let points = book.x.map(x => enc.forward(x))
// draw them, coloured by book.labels
print(book.names)
`;
export const L6_PLOT = L6_PLOT_START.replace('// draw them, coloured by book.labels', 'dots(points, book.labels)');
export const L6_WALK_START = `
let points = book.x.map(x => enc.forward(x))
dots(points, book.labels)

// walk from (-2, 0) to (2, 0): decode each step and hear it
let walk = []
for (let k = 0; k < 5; k++) walk.push([-2 + k, 0])
path(walk)
// for each point p in walk: play(book.hear(dec.forward(p)))
`;
export const L6_WALK = L6_WALK_START.replace('// for each point p in walk: play(book.hear(dec.forward(p)))', 'for (let p of walk) play(book.hear(dec.forward(p)))');

const VAE_OPEN = `let book = soundBook()
let enc = mlp([16, 8, 4], 'tanh', 'linear')     // 4 out: mu1, mu2, lv1, lv2
let dec = mlp([2, 8, 16], 'tanh', 'linear')
let beta = 0.05

function kl(mu, lv) {
  let total = 0
  // your turn: add -0.5 * (1 + lv[j] - mu[j] * mu[j] - Math.exp(lv[j])) for each j
  return total
}

let rate = 0.03, recLoss = [], klLoss = []
for (let epoch = 0; epoch < 100; epoch++) {
  let rec = 0, kls = 0
  for (let x of book.x) {
    let h = enc.forward(x)
    let mu = [h[0], h[1]], lv = [h[2], h[3]]
    let eps = [randn(), randn()]
    let z = [mu[0], mu[1]]          // your turn: mu + sigma * eps, sigma = Math.exp(0.5 * lv)
    let y = dec.forward(z)
    let dy = []
    for (let j = 0; j < 16; j++) {
      let e = y[j] - x[j]
      rec += e * e / 16
      dy.push(2 * e / 16)
    }
    kls += kl(mu, lv)
    let dz = dec.backward(dy)
    let dh = []                     // Neurosonde's two lines: the gradients for mu and for lv
    for (let j = 0; j < 2; j++) {
      let sd = Math.exp(0.5 * lv[j])
      dh[j] = dz[j] + beta * mu[j]
      dh[j + 2] = dz[j] * eps[j] * 0.5 * sd + beta * 0.5 * (sd * sd - 1)
    }
    enc.backward(dh)
    dec.step(rate)
    enc.step(rate)
  }
  recLoss.push(rec / book.x.length)
  klLoss.push(kls / book.x.length)
}
curve(recLoss, 'reconstruction')
curve(klLoss, 'KL')
dots(book.x.map(x => enc.forward(x).slice(0, 2)), book.labels)
`;
export const L6_VAE_START = VAE_OPEN;
export const L6_VAE = VAE_OPEN
  .replace('  // your turn: add -0.5 * (1 + lv[j] - mu[j] * mu[j] - Math.exp(lv[j])) for each j', '  for (let j = 0; j < mu.length; j++) total += -0.5 * (1 + lv[j] - mu[j] * mu[j] - Math.exp(lv[j]))')
  .replace('let z = [mu[0], mu[1]]          // your turn: mu + sigma * eps, sigma = Math.exp(0.5 * lv)', 'let z = [mu[0] + Math.exp(0.5 * lv[0]) * eps[0], mu[1] + Math.exp(0.5 * lv[1]) * eps[1]]');
export const L6_DREAM_START = `
// dreaming: z from a bell curve, no input at all
let temperature = 1
let dreams = []
// make four or more: z = [randn() * temperature, randn() * temperature], decode, play(book.hear(...))
path(dreams)
`;
export const L6_DREAM = L6_DREAM_START.replace('// make four or more: z = [randn() * temperature, randn() * temperature], decode, play(book.hear(...))', 'for (let k = 0; k < 6; k++) {\n  let z = [randn() * temperature, randn() * temperature]\n  dreams.push(z)\n  play(book.hear(dec.forward(z)))\n}');

// ------------------------------------------------------------------ 7 constellation

const SOM_TOP = `let book = soundBook()
let rows = 8, cols = 8
let nodes = []                       // 64 codebook vectors, 16 numbers each, small and random to start
for (let i = 0; i < rows * cols; i++) {
  let w = []
  for (let j = 0; j < 16; j++) w.push(0.1 * randn())
  nodes.push(w)
}
`;
const BMU_OPEN = `
function bmu(nodes, x) {
  let best = 0, bestD = Infinity
  for (let i = 0; i < nodes.length; i++) {
    let d = 0
    // add up (nodes[i][j] - x[j]) squared over j; keep i if d is the smallest so far
  }
  return best
}
`;
const BMU = BMU_OPEN.replace('    // add up (nodes[i][j] - x[j]) squared over j; keep i if d is the smallest so far', '    for (let j = 0; j < x.length; j++) d += (nodes[i][j] - x[j]) ** 2\n    if (d < bestD) {\n      bestD = d\n      best = i\n    }');
export const L7_BMU_START = SOM_TOP + BMU_OPEN + `
print('frame 0 is nearest node', bmu(nodes, book.x[0]))
print('frame 60 is nearest node', bmu(nodes, book.x[60]))
`;
export const L7_BMU = L7_BMU_START.replace(BMU_OPEN, BMU);

const LEARN_OPEN = `
function learn(x, sigma, eta) {
  let b = bmu(nodes, x)
  let br = Math.floor(b / cols), bc = b % cols      // the BMU's row and column
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let d2 = (r - br) ** 2 + (c - bc) ** 2         // ** 2: squared
      let w = nodes[r * cols + c]
      // your turn: h from d2, sigma and eta; then pull every w[j] towards x[j]
    }
  }
}

let t = 0, hits = []
for (let r = 0; r < rows; r++) hits.push(new Array(cols).fill(0))
for (let epoch = 0; epoch < 10; epoch++) {
  for (let k = 0; k < book.x.length; k++) {
    let x = book.x[Math.floor(random() * book.x.length)]
    learn(x, Math.max(0.7, 3 * Math.exp(-t / 400)), Math.max(0.02, 0.3 * Math.exp(-t / 400)))
    t++
  }
}
for (let x of book.x) {
  let b = bmu(nodes, x)
  hits[Math.floor(b / cols)][b % cols]++
}
heat(nodes, 'the 64 codebook vectors')
`;
const LEARN = LEARN_OPEN.replace('      // your turn: h from d2, sigma and eta; then pull every w[j] towards x[j]', '      let h = eta * Math.exp(-d2 / (2 * sigma * sigma))\n      for (let j = 0; j < w.length; j++) w[j] += h * (x[j] - w[j])');
export const L7_LEARN_START = SOM_TOP + BMU + LEARN_OPEN;
export const L7_LEARN = SOM_TOP + BMU + LEARN;

const U_OPEN = `
function umatrix(nodes, rows, cols) {
  let u = []
  for (let r = 0; r < rows; r++) {
    let row = []
    for (let c = 0; c < cols; c++) {
      let sum = 0, count = 0
      for (let [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let rr = r + dr, cc = c + dc
        if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue    // off the edge: skip
        // your turn: the distance from nodes[r * cols + c] to nodes[rr * cols + cc]; add it, count it
      }
      row.push(sum / count)
    }
    u.push(row)
  }
  return u
}

constellation(umatrix(nodes, rows, cols), hits)
`;
const U = U_OPEN.replace('        // your turn: the distance from nodes[r * cols + c] to nodes[rr * cols + cc]; add it, count it', '        let a = nodes[r * cols + c], b = nodes[rr * cols + cc], d = 0\n        for (let j = 0; j < a.length; j++) d += (a[j] - b[j]) ** 2\n        sum += Math.sqrt(d)\n        count++');
export const L7_U_START = U_OPEN;
export const L7_U = U;
export const L7_WALK_START = `
// walk along row 3 of the map, hearing every other star
let r = 3
// for c = 0, 2, 4, 6: play(book.hear(nodes[r * cols + c]))
`;
export const L7_WALK = L7_WALK_START.replace('// for c = 0, 2, 4, 6: play(book.hear(nodes[r * cols + c]))', 'for (let c = 0; c < cols; c += 2) play(book.hear(nodes[r * cols + c]))');

// ------------------------------------------------------------------ 8 memory

export const L8_RES_START = `let kept = [], seen = 0, size = 50

function keep(item) {
  seen++
  if (kept.length < size) {           // still room: just keep it
    kept.push(item)
    return                            // return: leave the function here
  }
  // full: your turn
}

for (let i = 0; i < 5000; i++) keep(i)     // a stream of 5000 frames, numbered

let counts = new Array(10).fill(0)
for (let k of kept) counts[Math.floor(k / 500)]++
bars(counts, 'kept from each 500 of the stream')
print('kept', kept.length, 'of', seen)
`;
export const L8_RES = L8_RES_START.replace('  // full: your turn', '  let j = Math.floor(random() * seen)\n  if (j < size) kept[j] = item');

const RECALL_OPEN = `function recall(q, keys, beta) {
  let scores = []
  for (let k of keys) {
    let d2 = 0
    for (let j = 0; j < q.length; j++) d2 += (q[j] - k[j]) ** 2
    scores.push(-0.5 * beta * d2)
  }
  // your turn: softmax of scores (subtract the biggest first), one weight per key
  return scores
}
`;
const RECALL = RECALL_OPEN.replace('  // your turn: softmax of scores (subtract the biggest first), one weight per key\n  return scores', '  let m = Math.max(...scores)\n  let e = scores.map(s => Math.exp(s - m))\n  let sum = e.reduce((a, b) => a + b, 0)\n  return e.map(v => v / sum)');
const RECALL_TRY = `
let keys = [[0, 0], [1, 0], [0, 2], [-1, -1]]
bars(recall([0.8, 0.2], keys, 4), 'attention: how much each memory gets')
print(recall([0.8, 0.2], keys, 1))
print(recall([0.8, 0.2], keys, 1000))
`;
export const L8_RECALL_START = RECALL_OPEN + RECALL_TRY;
export const L8_RECALL = RECALL + RECALL_TRY;

const PICK_OPEN = `
let memory = [
  { key: [-1, -1], sound: synth('kick', 0, 0.2) },
  { key: [-1, 1], sound: synth('pluck', 220, 0.2) },
  { key: [1, 1], sound: synth('bell', 660, 0.2) },
  { key: [1, -1], sound: synth('hat', 0, 0.2) },
  { key: [0, 0], sound: synth('saw', 110, 0.2) },
]

function pick(weights) {
  let u = random()
  // your turn: walk along the weights, taking each one off u; stop where u runs out
  return 0
}

let q = [0.8, 0.9]                  // the query: where in latent space the sound is now
let w = recall(q, memory.map(m => m.key), 3)
bars(w, 'attention')
for (let g = 0; g < 8; g++) play(memory[pick(w)].sound)
`;
const PICK = PICK_OPEN.replace('  // your turn: walk along the weights, taking each one off u; stop where u runs out\n  return 0', '  let i = 0\n  while (i < weights.length - 1 && u > weights[i]) {\n    u -= weights[i]\n    i++\n  }\n  return i');
export const L8_PICK_START = RECALL + PICK_OPEN;
export const L8_PICK = RECALL + PICK;

const DREAM_OPEN = `// a path through latent space: a slow circle, the way a held sound drifts
let trail = []
for (let t = 0; t < 60; t++) trail.push([Math.cos(t * 0.3), Math.sin(t * 0.3)])

// learn to predict the next point from this one
let model = layer(2, 2, 'linear')
let rate = 0.1, losses = []
for (let epoch = 0; epoch < 100; epoch++) {
  let total = 0
  for (let t = 0; t + 1 < trail.length; t++) {
    let guess = model.forward(trail[t])
    let dy = []
    for (let j = 0; j < 2; j++) {
      let e = guess[j] - trail[t + 1][j]
      total += e * e
      dy.push(2 * e)
    }
    model.backward(dy)
    model.step(rate)
  }
  losses.push(total / (trail.length - 1))
}
curve(losses, 'prediction')

function dream(temperature, steps) {
  let z = [1, 0], out = [z]
  for (let s = 0; s < steps; s++) {
    // your turn: the model's guess from z, plus temperature * randn() on each number
    out.push(z)
  }
  return out
}

let walk = dream(0.05, 40)
path(walk)

// hear it: x bends the pitch, y the brightness
let phase = 0
sound(n => {
  let s = Math.min(walk.length - 1, Math.floor(n / (SR * 0.15)))
  let x = walk[s][0], y = walk[s][1]
  phase += 220 * Math.pow(2, x) / SR
  return 0.3 * Math.sin(2 * Math.PI * phase + (1.2 + y) * Math.sin(4 * Math.PI * phase))
}, 6)
`;
export const L8_DREAM_START = DREAM_OPEN;
export const L8_DREAM = DREAM_OPEN.replace('    // your turn: the model\'s guess from z, plus temperature * randn() on each number', '    let g = model.forward(z)\n    z = [g[0] + temperature * randn(), g[1] + temperature * randn()]');

// ------------------------------------------------------------------ 9 real time

const XOR_C_TOP = C`#include <stdio.h>
#include <math.h>

/* y = sigmoid(W x + b). W is nOut rows of nIn, one after another */
static void dense(const float *W, const float *b, const float *x, float *y, int nIn, int nOut)
{
    for (int o = 0; o < nOut; o++) {
        float z = b[o];
`;
const XOR_C_BOTTOM = C`        y[o] = 1.0f / (1.0f + expf(-z));
    }
}

static const float W1[4] = { 6, 6, -6, -6 }, b1[2] = { -3, 9 };   /* OR and NAND */
static const float W2[2] = { 8, 8 }, b2[1] = { -12 };             /* AND */

int main(void)
{
    float corners[4][2] = { { 0, 0 }, { 0, 1 }, { 1, 0 }, { 1, 1 } };
    for (int k = 0; k < 4; k++) {
        float hidden[2], out[1];                       /* on the stack: no malloc */
        dense(W1, b1, corners[k], hidden, 2, 2);
        dense(W2, b2, hidden, out, 2, 1);
        printf("%d %d -> %.3f\n", (int)corners[k][0], (int)corners[k][1], out[0]);
    }
    return 0;
}
`;
export const L9_XOR_START = XOR_C_TOP + '        /* your turn: add W[o * nIn + i] * x[i] for every input i */\n' + XOR_C_BOTTOM;
export const L9_XOR = XOR_C_TOP + '        for (int i = 0; i < nIn; i++) z += W[o * nIn + i] * x[i];\n' + XOR_C_BOTTOM;

export const L9_TRAIN = `// a knob (0..1) -> how loud each of 4 harmonics is: a harmonic distribution, like Neurosonde's
let examples = [
  [0.0, [0.85, 0.10, 0.03, 0.02]],    // nearly a sine
  [0.5, [0.50, 0.04, 0.42, 0.04]],    // hollow: odd harmonics, a clarinet
  [1.0, [0.40, 0.25, 0.20, 0.15]],    // bright: a saw's falling series
]
let net = mlp([1, 6, 4], 'tanh', 'linear')

function softmax(z) {
  let m = Math.max(...z), e = z.map(v => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / s)
}

let rate = 0.1, losses = []
for (let epoch = 0; epoch < 2000; epoch++) {
  let total = 0
  for (let [m, target] of examples) {
    let p = softmax(net.forward([m]))
    let dz = []
    for (let k = 0; k < 4; k++) {
      total -= target[k] * Math.log(p[k])      // cross-entropy against the target distribution
      dz.push(p[k] - target[k])                // p - target, as always
    }
    net.backward(dz)
    net.step(rate)
  }
  losses.push(total / examples.length)
}
curve(losses, 'cross-entropy')
for (let k = 0; k <= 4; k++) bars(softmax(net.forward([k / 4])), 'harmonics at knob ' + k / 4)

print(toC('W1', net.layers[0].W))
print(toC('b1', net.layers[0].b))
print(toC('W2', net.layers[1].W))
print(toC('b2', net.layers[1].b))
`;

const SYNTH_TOP = C`#include "wirewood.h"

/* your decoder, trained in the lab: 1 knob in, 6 tanh, 4 harmonic levels out */
static const float W1[6] = {
    3.783110f, 0.844189f, 1.405518f, 0.464259f, 1.918322f, 0.435181f
};
static const float b1[6] = {
    -0.674913f, -0.252992f, 0.259773f, -0.644378f, -1.457453f, 0.076903f
};
static const float W2[24] = {
    -0.486605f, -0.529519f, 0.285719f, -0.394017f, -0.725619f, -0.153381f,
    -1.879914f, 0.706751f, 0.410738f, 0.432289f, 0.963300f, 0.517091f,
    2.013149f, -1.094916f, 0.449864f, 0.680367f, -1.825621f, -0.049930f,
    -0.201782f, 0.028506f, 0.182860f, 1.042249f, 0.244033f, 0.267886f
};
static const float b2[4] = {
    1.250805f, 0.499688f, -1.165579f, -0.584914f
};

static float harm[4];                      /* the network's answer, kept between calls */

static void decode(float knob)
{
    float h[6], z[4];                      /* on the stack: nothing to malloc or free */
    for (int o = 0; o < 6; o++) h[o] = tanhf(W1[o] * knob + b1[o]);
    for (int k = 0; k < 4; k++) {
        z[k] = b2[k];
        for (int i = 0; i < 6; i++) z[k] += W2[k * 6 + i] * h[i];
    }
`;
const SYNTH_BOTTOM = C`}

float sound(long n)
{
    if (n % 480 == 0) {                    /* every 10 ms: Neurosonde's hop */
        float t = (float)n / SR;
        decode(0.5f - 0.5f * cosf(2 * PI * 0.5f * t));   /* the knob: 0 -> 1 -> 0 every 2 seconds */
    }
    float out = 0;
    for (int k = 0; k < 4; k++) out += harm[k] * sinf(2 * PI * 110.0f * (k + 1) * n / SR);
    return 0.5f * out;
}
`;
export const L9_SYNTH_START = SYNTH_TOP + C`    /* softmax: your turn. For now all four are equal */
    for (int k = 0; k < 4; k++) harm[k] = 0.25f;
` + SYNTH_BOTTOM;
export const L9_SYNTH = SYNTH_TOP + C`    float big = z[0];
    for (int k = 1; k < 4; k++) if (z[k] > big) big = z[k];
    float sum = 0;
    for (int k = 0; k < 4; k++) {
        harm[k] = expf(z[k] - big);
        sum += harm[k];
    }
    for (int k = 0; k < 4; k++) harm[k] /= sum;
` + SYNTH_BOTTOM;

// ------------------------------------------------------------------ puzzles

export const P_AND_START = `function sigmoid(z) {
  return 1 / (1 + Math.exp(-z))
}

let w1 = 0, w2 = 0, b = 0

function neuron(x1, x2) {
  return sigmoid(w1 * x1 + w2 * x2 + b)
}

for (let [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) print(a, c, '->', neuron(a, c))
boundary(neuron)
dots([[0, 0], [0, 1], [1, 0], [1, 1]], [0, 0, 0, 1])
`;

export const P_RATE = rate => DATA + '\n' + LOSS + `
let w = 0, b = 0
let rate = ${rate}
let losses = []
for (let epoch = 0; epoch < 60; epoch++) {
  let gw = 0, gb = 0
  for (let [x, y] of data) {
    let error = w * x + b - y
    gw += 2 * error * x / data.length
    gb += 2 * error / data.length
  }
  w -= rate * gw
  b -= rate * gb
  losses.push(loss(w, b))
}
curve(losses)
print('loss', loss(w, b))
`;

export const P_SOFT_START = `function softmax(xs, temp) {
  // your turn
  return xs
}

print(softmax([1, 2, 3], 1))
print(softmax([1000, 1001, 1002], 1))
print(softmax([1, 2, 3], 0.1))
bars(softmax([0.5, -1, 2, 1], 0.5), 'temperature 0.5')
`;
export const P_SOFT = P_SOFT_START.replace('  // your turn\n  return xs', '  let s = xs.map(x => x / temp)\n  let m = Math.max(...s)\n  let e = s.map(v => Math.exp(v - m))\n  let sum = e.reduce((a, b) => a + b, 0)\n  return e.map(v => v / sum)');

export const P_COS_START = `function nearest(q, keys) {
  let best = 0, bestSim = -Infinity
  for (let i = 0; i < keys.length; i++) {
    // your turn: cosine similarity of q and keys[i]
  }
  return best
}

let keys = [[1, 0, 0], [0, 10, 0], [1, 1, 0], [0, 0, -1]]
print(nearest([2, 2.1, 0], keys))
`;
export const P_COS = P_COS_START.replace('    // your turn: cosine similarity of q and keys[i]', '    let k = keys[i], dot = 0, a = 0, b = 0\n    for (let j = 0; j < q.length; j++) {\n      dot += q[j] * k[j]\n      a += q[j] * q[j]\n      b += k[j] * k[j]\n    }\n    let sim = dot / (Math.sqrt(a) * Math.sqrt(b))\n    if (sim > bestSim) {\n      bestSim = sim\n      best = i\n    }');

const RELU_TOP = C`#include <stdio.h>

static const float W[9] = {  1.0f, -1.0f, 0.5f,
                            -2.0f,  1.0f, 1.0f,
                             0.5f,  0.5f, 0.5f };
static const float b[3] = { 0.0f, 0.5f, -4.0f };

static void layer(const float *x, float *y)
{
    for (int o = 0; o < 3; o++) {
`;
const RELU_BOTTOM = C`    }
}

int main(void)
{
    float x[3] = { 1, 2, 3 }, y[3];
    layer(x, y);
    printf("%.3f %.3f %.3f\n", y[0], y[1], y[2]);
    return 0;
}
`;
export const P_RELU_START = RELU_TOP + '        y[o] = 0;   /* your turn */\n' + RELU_BOTTOM;
export const P_RELU = RELU_TOP + '        float z = b[o];\n        for (int i = 0; i < 3; i++) z += W[o * 3 + i] * x[i];\n        y[o] = z > 0 ? z : 0;\n' + RELU_BOTTOM;

// ------------------------------------------------------------------ the playground

export const PLAY = `// a little Neurosonde: learn four sounds, fold a constellation over the latent space, dream through it.
let book = soundBook()                          // 120 frames of 16 mel bands: low tone, high tone, noise, pluck

// 1. the autoencoder: 16 -> 2 -> 16
let enc = mlp([16, 8, 2], 'tanh', 'linear')
let dec = mlp([2, 8, 16], 'tanh', 'linear')
let rate = 0.03, losses = []
for (let epoch = 0; epoch < 80; epoch++) {
  let total = 0
  for (let x of book.x) {
    let y = dec.forward(enc.forward(x))
    let dy = y.map((v, j) => 2 * (v - x[j]) / 16)
    total += y.reduce((s, v, j) => s + (v - x[j]) ** 2 / 16, 0)
    enc.backward(dec.backward(dy))
    dec.step(rate)
    enc.step(rate)
  }
  losses.push(total / book.x.length)
}
curve(losses, 'reconstruction')

// 2. the latent space, and a constellation (6 x 6) over it
let points = book.x.map(x => enc.forward(x))
dots(points, book.labels)
let rows = 6, cols = 6, nodes = []
for (let i = 0; i < rows * cols; i++) nodes.push([randn() * 0.1, randn() * 0.1])
function nearestNode(z) {
  let best = 0, bd = Infinity
  nodes.forEach((w, i) => { let d = (w[0] - z[0]) ** 2 + (w[1] - z[1]) ** 2; if (d < bd) { bd = d; best = i } })
  return best
}
for (let t = 0; t < 1500; t++) {
  let z = points[Math.floor(random() * points.length)], b = nearestNode(z)
  let sigma = Math.max(0.6, 2.5 * Math.exp(-t / 400)), eta = Math.max(0.02, 0.3 * Math.exp(-t / 400))
  nodes.forEach((w, i) => {
    let d2 = (Math.floor(i / cols) - Math.floor(b / cols)) ** 2 + (i % cols - b % cols) ** 2
    let h = eta * Math.exp(-d2 / (2 * sigma * sigma))
    w[0] += h * (z[0] - w[0]); w[1] += h * (z[1] - w[1])
  })
}
let u = [], hits = []
for (let r = 0; r < rows; r++) { u.push([]); hits.push(new Array(cols).fill(0)) }
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  let me = nodes[r * cols + c], s = 0, k = 0
  for (let [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let o = nodes[(r + dr) * cols + (c + dc)]
    if (r + dr < 0 || r + dr >= rows || c + dc < 0 || c + dc >= cols) continue
    s += Math.hypot(me[0] - o[0], me[1] - o[1]); k++
  }
  u[r].push(s / k)
}
for (let z of points) { let b = nearestNode(z); hits[Math.floor(b / cols)][b % cols]++ }
constellation(u, hits)

// 3. a dream: a slow wander (drift) between the stars, decoded and heard
let z = points[0].slice(), walk = [z.slice()], vel = [0, 0]
for (let s = 0; s < 12; s++) {
  let star = nodes[Math.floor(random() * nodes.length)]        // gravity towards a random star
  for (let j = 0; j < 2; j++) {
    vel[j] = 0.6 * vel[j] + 0.3 * (star[j] - z[j]) + 0.1 * randn()
    z[j] += vel[j]
  }
  walk.push(z.slice())
  play(book.hear(dec.forward(z), 0.3))
}
path(walk)
`;

// ------------------------------------------------------------------ 9 when learning blows up (Neurosonde 1.3)

const RLS_TOP = `// recursive least squares (RLS) in one dimension: learn w so that y = w * x, one frame at a time.
// s holds what it knows: w (the weight) and P (how unsure it still is about w)
let lambda = 0.9995               // the forgetting factor: every frame, the past counts a little less

function rls(s, x, y) {
  let k = s.P * x / (lambda + x * s.P * x)     // the gain: how far this one frame may move w
  s.w = s.w + k * (y - s.w * x)                // move w towards what this frame says
`;
const RLS_P_OPEN = `  // your turn: s.P becomes (s.P - k * x * s.P) / lambda, kept as a float with Math.fround( )
}
`;
const RLS_P = `  s.P = Math.fround((s.P - k * x * s.P) / lambda)
}
`;
const RLS_BOUND_OPEN = `  s.P = Math.fround((s.P - k * x * s.P) / lambda)
  // your turn: if s.P is over maxP, scale it back: s.P = s.P * (maxP / s.P)
}
`;
const RLS_BOUND = `  s.P = Math.fround((s.P - k * x * s.P) / lambda)
  if (s.P > maxP) s.P = s.P * (maxP / s.P)
}
`;
const RLS_STORY = `
// a long session, 100 frames a second. The true rule is y = 0.5 * x
let s = { w: 0, P: 100 }
let story = [], frame = 0          // log10 of P, every 1000 frames (10 seconds)
function hear(x, y) {
  rls(s, x, y)
  if (frame % 1000 === 0) story.push(Math.log10(s.P))
  frame++
}
for (let i = 0; i < 6000; i++) { let x = Math.sin(i * 0.1); hear(x, 0.5 * x) }      // one minute of a moving note
print('after a minute of sound:   w =', s.w, '  P =', s.P)
for (let i = 0; i < 240000; i++) hear(0, 0)                                             // forty still minutes
print('after forty still minutes: P =', s.P)
for (let i = 0; i < 100; i++) { let x = Math.sin(i * 0.1); hear(x, 0.5 * x) }         // the sound comes back
print('when the sound comes back: w =', s.w)
curve(story, 'log10 of P')
`;
export const L10_RLS_START = RLS_TOP + RLS_P_OPEN + RLS_STORY;
export const L10_RLS = RLS_TOP + RLS_P + RLS_STORY;
const MAXP = `let maxP = 150                     // the bound: a little over where P starts (Neurosonde: 40 000 for a trace that starts at 25 700)
`;
export const L10_BOUND_START = MAXP + RLS_TOP + RLS_BOUND_OPEN + RLS_STORY;
export const L10_BOUND = MAXP + RLS_TOP + RLS_BOUND + RLS_STORY;

const CARRY = (body) => `// a recurrent state, like one number of the GRU's memory: each hop it keeps 90% of itself
// and takes in 10% of the new input
let recovered = 0                  // how many times a broken state was caught (Neurosonde shows this on its health panel)

function carry(h, x) {
  let next = 0.9 * h + 0.1 * Math.tanh(x)
${body}
}

// 300 hops of input; at hop 100 the broken readout hands over one NaN
let h = 0, states = []
for (let n = 0; n < 300; n++) {
  let x = 2 * Math.sin(n * 0.05)
  if (n === 100) x = NaN
  h = carry(h, x)
  states.push(h)
}
curve(states, 'the hidden state')
print('at the end h =', h, '  recoveries:', recovered)
`;
export const L10_NAN_START = CARRY(`  // your turn: if next is not a finite number, add 1 to recovered and give back 0 instead
  return next`);
export const L10_NAN = CARRY(`  if (!Number.isFinite(next)) {
    recovered++
    return 0
  }
  return next`);

// ------------------------------------------------------------------ 10 when to learn, and how fast

const RMS = (body) => `// how loud is a frame? RMS ("root mean square"): square every sample, take the mean, then the square root.
// Then decibels: 20 * log10(rms). 0 dB is full scale, -20 dB ten times smaller, -60 dB a thousand times
function rmsDb(frame) {
  let sum = 0
${body}
  let rms = Math.sqrt(sum / frame.length)
  return 20 * Math.log10(rms + 1e-9)              // the tiny number keeps log10 away from 0
}

let loud = frames(synth('sine', 220, 0.1))[0]
let faint = loud.map(v => v * 0.001)              // the same sine, a thousand times smaller
let still = new Float32Array(512)                 // 512 zeros: silence
print('loud  ', rmsDb(loud), 'dB')
print('faint ', rmsDb(faint), 'dB')
print('still ', rmsDb(still), 'dB')
`;
export const L11_RMS_START = RMS(`  // your turn: add frame[i] * frame[i] to sum for every sample`);
export const L11_RMS = RMS(`  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i]`);

const VOICE = (body) => `// voicing: does the frame look like itself shifted by one period? Try every lag (shift) from
// 16 samples (1000 Hz) to 256 (62.5 Hz), and keep the best match. 1: a clear pitch. Near 0: noise
function voicing(frame) {
  let best = 0
  for (let lag = 16; lag <= 256; lag++) {
    let ab = 0, aa = 0, bb = 0
    for (let i = 0; i + lag < frame.length; i++) {
      let a = frame[i], b = frame[i + lag]
      ab += a * b                                 // how much they agree
      aa += a * a                                 // and how big each one is
      bb += b * b
    }
${body}
  }
  return best
}

let kinds = ['sine', 'saw', 'pluck', 'bell', 'noise', 'hat']
let scores = kinds.map(k => voicing(frames(synth(k, 220, 0.2))[3]))
bars(scores, 'voicing: ' + kinds.join(', '))
for (let i = 0; i < kinds.length; i++) print(kinds[i], scores[i])
print('silence', voicing(new Float32Array(512)))
`;
export const L11_VOICE_START = VOICE(`    // your turn: if aa * bb is 0, skip this lag (continue); else r = ab / Math.sqrt(aa * bb),
    // and if r is bigger than best, it becomes best`);
export const L11_VOICE = VOICE(`    if (aa * bb === 0) continue
    let r = ab / Math.sqrt(aa * bb)
    if (r > best) best = r`);

const GATE = (body) => L11_RMS.split('\nlet loud')[0] + '\n' + L11_VOICE.split('\nlet kinds')[0] + `
let gateDb = -58, learnVoicing = 0.6             // Neurosonde's loudness gate, and a voicing gate set to 0.6

function why(frame) {
${body}
}

// a stream: a sine, silence, a faint sine, noise, a pluck. Each sound gives 4 frames
let sounds = [synth('sine', 220, 0.2), new Float32Array(3200), synth('sine', 220, 0.2).map(v => v * 0.0005),
  synth('noise', 0, 0.2), synth('pluck', 330, 0.2)]
let learned = []
for (let s of sounds) for (let f of frames(s).slice(0, 4)) {
  let w = why(f)
  learned.push(w === 'learning' ? 1 : 0)
  print(w)
}
bars(learned, 'which frames it learns from')
`;
export const L11_GATE_START = GATE(`  // your turn: the first rule that says no, in Neurosonde's order:
  //   rmsDb(frame) under gateDb: 'under the gate'
  //   voicing(frame) under learnVoicing: 'not voiced'
  //   otherwise: 'learning'
  return 'learning'`);
export const L11_GATE = GATE(`  if (rmsDb(frame) < gateDb) return 'under the gate'
  if (voicing(frame) < learnVoicing) return 'not voiced'
  return 'learning'`);

const GLIDE = (body) => `// the dreamer's targets: where each dream step lands (here a fixed little tune, so you can compare)
let tune = [0.8, -0.5, 0.2, -0.9, 0.6]

function dreamWalk(speed, hops) {
  let phase = 0, k = 0, target = 0, cur = 0, out = []
  for (let n = 0; n < hops; n++) {
${body}
    while (phase >= 1) {                       // the phase passed 1: the dreamer takes a step
      target = tune[k % tune.length]
      k++
      phase -= 1
    }
    cur += Math.min(1, speed) * (target - cur) // glide: a fraction of the way there, every hop
    out.push(cur)
  }
  return out
}

let fast = dreamWalk(0.25, 300), slow = dreamWalk(0.03, 300)
path(fast.map((v, n) => [n, v]))
path(slow.map((v, n) => [n, v]))

// hear both: the latent bends the pitch, one hop is 10 ms
for (let walk of [fast, slow]) {
  let phase = 0
  sound(i => {
    let v = walk[Math.min(walk.length - 1, Math.floor(i / 160))]
    phase += 330 * Math.pow(2, v) / SR
    return 0.3 * Math.sin(2 * Math.PI * phase)
  }, 3)
}
`;
export const L11_GLIDE_START = GLIDE(`    // your turn: the phase moves on by speed every hop`);
export const L11_GLIDE = GLIDE(`    phase += speed`);

export const P_HALF_START = `// after how many frames does an old frame count half as much?
// each frame, everything older is multiplied by lambda
function halfLife(lambda) {
  let weight = 1, n = 0
  // your turn: multiply weight by lambda and count, until weight is 0.5 or less
  return n
}

print(halfLife(0.9), 'frames at lambda 0.9')
print(halfLife(0.9995), 'frames at lambda 0.9995: at 100 frames a second, that many seconds:', halfLife(0.9995) / 100)
`;
export const P_HALF = P_HALF_START.replace('  // your turn: multiply weight by lambda and count, until weight is 0.5 or less', '  while (weight > 0.5) {\n    weight *= lambda\n    n++\n  }');
