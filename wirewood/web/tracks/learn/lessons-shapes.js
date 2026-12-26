// Chapter 4: networks that share weights over space and over time, and one whole project reported honestly.
import { S, eq, code, quiz } from './lib.js';

const T = { need: ['torch'], setup: 'import torch\nfrom torch import nn' };

const PICS = `import torch
# 16 x 16 pictures, time across and pitch up: class 0 is a
# held tone (a flat stripe), class 1 a click (upright stripe)
def make(n, seed):
    g = torch.Generator().manual_seed(seed)
    y = torch.randint(0, 2, (n,), generator=g)
    X = torch.randn(n, 1, 16, 16, generator=g) * 0.4
    at = torch.randint(1, 15, (n,), generator=g)
    for i in range(n):
        if y[i] == 0:
            X[i, 0, at[i], :] += 1.5
        else:
            X[i, 0, :, at[i]] += 1.5
    return X, y
`;

const cnn = {
  id: 'cnn', title: 'sliding windows', minutes: 32, bench: 'python', lang: 'python',
  chapter: 'shared weights', chapterNote: 'over space, over time, and a whole project',
  blurb: 'convolutional networks: one small filter used everywhere, shapes, pooling and training',
  steps: [
    code(`<p>A dense layer gives every input its own weight, so a click learned at one moment means nothing at another.
      A <b>convolution</b> slides one small set of weights, the <b>kernel</b>, along the input and takes a weighted sum
      at each place. Deep learning skips the flip that signal processing does.</p>`,
    'Write the sliding sum, with no padding.',
    S`
import numpy as np
import show

def slide(x, k):
    n = len(x) - len(k) + 1
    ⟪m = len(k)
    return np.array([(x[i:i+m] * k).sum()
                     for i in range(n)])¦return x⟫

x = np.array([0, 0, 0, 5, 5, 5, 0, 0.])
edges = slide(x, np.array([-1, 1.]))
show.lines({"input": x, "edges": edges}, how="step")
`, [['slide(np.array([0,0,5,5.]), np.array([-1,1.])).tolist()', [0, 5, 0]], ['slide(np.array([1,2,3,4.]), np.array([1,1,1.])).tolist()', [6, 9]]],
    ['Take <code>x[i:i+len(k)]</code>, multiply by k, add.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p><b>Padding</b> adds zeros at the ends, <b>stride</b> is how far the window jumps. They fix the output
      length.</p>
      ${eq('out = ⌊(n + 2·pad − k) / stride⌋ + 1')}
      <p>A layer has many kernels, giving many <b>channels</b>. Each kernel spans all input channels.</p>`,
    'Write the output length and the number of weights (with biases) of a 2-D convolution with square kernels.',
    S`
def out_length(n, k, pad=0, stride=1):
    ⟪return (n + 2 * pad - k) // stride + 1¦return n⟫

def conv_params(channels_in, channels_out, k):
    ⟪return channels_out * (channels_in * k * k + 1)¦return k * k⟫
`, [['out_length(16, 3)', 14], ['out_length(16, 3, pad=1)', 16], ['out_length(100, 5, 2, 2)', 50], ['conv_params(1, 8, 3)', 80], ['conv_params(8, 16, 5)', 3216]],
    ['One kernel holds channels_in × k × k weights and one bias.']),
    code(`<p><code>nn.Conv2d</code> takes <code>(batch, channels, height, width)</code>. <b>Max pooling</b> keeps the
      largest value in each small square, halving the size and forgiving small shifts. A <b>global</b> average over
      what is left asks “did this pattern appear anywhere”.</p>`,
    'Build: convolution 1→8 (kernel 3, padding 1), ReLU, then the given global pooling and a linear layer to 2.',
    S`
import torch
from torch import nn
from pics import make

def build():
    torch.manual_seed(0)
    return nn.Sequential(
        ⟪nn.Conv2d(1, 8, 3, padding=1), nn.ReLU(),
        nn.AdaptiveMaxPool2d(1), nn.Flatten(),
        nn.Linear(8, 2))¦nn.Flatten(),
        nn.Linear(256, 2))⟫

torch.set_num_threads(1)
Xtr, ytr = make(128, 1)
Xva, yva = make(200, 2)
net = build()
opt = torch.optim.Adam(net.parameters(), lr=0.05)
for step in range(60):
    opt.zero_grad()
    nn.functional.cross_entropy(net(Xtr), ytr).backward()
    opt.step()
with torch.no_grad():
    acc = (net(Xva).argmax(1) == yva).float().mean().item()
print(acc, sum(p.numel() for p in net.parameters()))
`, [['acc', v => v > 0.95 || `Validation accuracy ${v}. A convolution finds a stripe wherever it is.`], ['sum(p.numel() for p in build().parameters())', v => v < 200 || `${v} weights. This job needs under 200.`]],
    ['<code>nn.Conv2d(1, 8, 3, padding=1)</code> then <code>nn.ReLU()</code>, <code>nn.AdaptiveMaxPool2d(1)</code>, <code>nn.Flatten()</code>, <code>nn.Linear(8, 2)</code>.'], { need: ['torch'], files: { 'pics.py': PICS } }),
    quiz(`<p>A dense layer on the raw pixels has to learn each stripe position separately. The convolution learns a
      stripe once. That built-in assumption, that a pattern means the same wherever it is, is its strength.</p>`,
    'When is that assumption wrong?', [
      ['when position itself carries the meaning, as with pitch on a picture whose height is frequency', null],
      ['when the picture is large', 'Large pictures are where sharing weights saves the most.'],
      ['when there is little data', 'Sharing weights helps most when data is short.'],
    ], 'A pooled network cannot tell high from low if it forgets where things were. Keep position when it matters.'),
    code(`<p>Deep stacks add each layer’s input back to its output, a <b>residual connection</b> (He and others, 2015).
      The layers only learn a correction, and slopes have a straight road back through the sum.</p>`,
    'Write the block’s forward: two convolutions with a ReLU between, added to the input.',
    S`
import torch
from torch import nn

class Block(nn.Module):
    def __init__(self, c):
        super().__init__()
        self.a = nn.Conv2d(c, c, 3, padding=1)
        self.b = nn.Conv2d(c, c, 3, padding=1)

    def forward(self, x):
        y = self.b(torch.relu(self.a(x)))
        return ⟪x + y¦y⟫

print(Block(4)(torch.ones(1, 4, 8, 8)).shape)
`, [['(lambda m: (nn.init.zeros_(m.b.weight), nn.init.zeros_(m.b.bias), bool(torch.equal(m(torch.ones(1,2,4,4)), torch.ones(1,2,4,4))))[2])(Block(2))', true, 'With the second convolution set to zero, the block should pass its input through unchanged.']],
    ['The shapes match because padding is 1, so they can be added.'], T),
  ],
  outro: `<p>A small kernel, used everywhere, then pooled. When data has neighbours, use the fact.</p>`,
};

const memory = {
  id: 'memory', title: 'carrying a memory', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'recurrent networks, why they forget, and the gates of the LSTM and GRU',
  steps: [
    code(`<p>For a sequence, a <b>recurrent network</b> (RNN) reads one step at a time and keeps a <b>hidden state</b>,
      its running summary. The same weights are used at every step, so any length fits.</p>
      ${eq('h<sub>t</sub> = tanh(w x<sub>t</sub> + u h<sub>t−1</sub> + b)')}`,
    'Run the one-number recurrence over a sequence and return every state.',
    S`
import numpy as np
import show

def run(xs, w, u, b=0.0):
    h, states = 0.0, []
    for x in xs:
        ⟪h = float(np.tanh(w * x + u * h + b))¦h = float(np.tanh(w * x + b))⟫
        states.append(h)
    return states

ping = [1] + [0] * 29
show.lines({"u = 0.5": run(ping, 2, 0.5),
            "u = 1.5": run(ping, 2, 1.5)})
`, [['run([1, 0], 1.0, 1.0)', [Math.tanh(1), Math.tanh(Math.tanh(1))]], ['abs(run([1]+[0]*29, 2, 0.5)[-1]) < 1e-6', true]],
    ['The old h goes into the new one, multiplied by u.'], { need: ['numpy'] }),
    quiz(`<p>Training unrolls the loop and backpropagates through every step. The slope from the end to the start is a
      product of one factor per step. Factors below 1 shrink it to nothing, the <b>vanishing gradient</b>; above 1 it
      can explode. A plain RNN therefore struggles to learn links across many steps. Clipping tames explosions and does
      nothing for vanishing.</p>`,
    'Each step multiplies the slope by 0.8. After 50 steps, about how much is left?', [
      ['about a hundred thousandth', null], ['about 0.4', 'That would be a fifth taken away a few times. It compounds: 0.8 to the power 50.'],
      ['exactly zero', 'Small, about 0.000014, though not zero.'],
    ], '0.8⁵⁰ ≈ 1.4 × 10⁻⁵. The first step barely hears about the final mistake.'),
    code(`<p>The <b>LSTM</b> (Hochreiter and Schmidhuber, 1997; the forget gate came in 2000) keeps a second memory, the
      <b>cell</b> c, changed by adding. <b>Gates</b>, each a sigmoid between 0 and 1, decide what to keep, what to write
      and what to show.</p>
      ${eq('c = f · c<sub>old</sub> + i · new &nbsp; h = o · tanh(c)')}`,
    'Gate values arrive ready made. Write the two updates.',
    S`
import numpy as np

def cell_step(c_old, f, i, o, new):
    ⟪c = f * c_old + i * new
    h = o * np.tanh(c)¦c = new
    h = np.tanh(c)⟫
    return float(c), float(h)

c = 0.9
for _ in range(100):
    c, h = cell_step(c, f=1.0, i=0.0, o=1.0, new=-1.0)
print(c, h)
`, [['cell_step(0.9, 1, 0, 0, -1)[0]', 0.9, 'Keep all, write nothing: the memory stays.'], ['cell_step(0.9, 0, 1, 1, -0.5)', [-0.5, Math.tanh(-0.5)]], ['cell_step(1.0, 0.5, 0.5, 0.5, 1.0)', [1, 0.5 * Math.tanh(1)]]],
    ['f scales the old memory, i scales the new candidate.'], { need: ['numpy'] }),
    code(`<p>The <b>GRU</b> (Cho and others, 2014) is a lighter cousin with two gates and no separate cell. In PyTorch,
      with <code>batch_first=True</code>, both take <code>(batch, time, features)</code>. They return every step’s output
      and the final state; an LSTM’s state is the pair <code>(h, c)</code>.</p>`,
    'Task: the first step of each sequence is +1 or −1 and the rest is noise. Classify which. Return logits from the <b>last</b> time step of the LSTM.',
    S`
import torch
from torch import nn

def make(n, T, seed):
    g = torch.Generator().manual_seed(seed)
    x = torch.randn(n, T, 1, generator=g) * 0.1
    y = torch.randint(0, 2, (n,), generator=g)
    x[:, 0, 0] = y * 2.0 - 1
    return x, y

class Recall(nn.Module):
    def __init__(self):
        super().__init__()
        self.lstm = nn.LSTM(1, 16, batch_first=True)
        self.head = nn.Linear(16, 2)

    def forward(self, x):
        out, _ = self.lstm(x)
        return self.head(⟪out[:, -1]¦out[:, 0]⟫)

torch.manual_seed(0)
net = Recall()
x, y = make(128, 20, 1)
opt = torch.optim.Adam(net.parameters(), lr=0.03)
for step in range(100):
    opt.zero_grad()
    nn.functional.cross_entropy(net(x), y).backward()
    nn.utils.clip_grad_norm_(net.parameters(), 1.0)
    opt.step()
xv, yv = make(200, 20, 2)
with torch.no_grad():
    acc = (net(xv).argmax(1) == yv).float().mean().item()
print(acc)
`, [['acc', v => v > 0.95 || `Accuracy ${v}.`], ['(lambda a: bool(torch.equal(net(a[:, :1]), net(a))))(x[:4])', false, 'The answer is read from the first step only, so the network has no chance to remember anything.']],
    ['<code>out[:, -1]</code> is the last time step of every sequence.'], T),
    code(`<p>Recurrent layers are small in weights and slow to train, because step 10 waits for step 9. A gate layer is
      about an RNN layer four times over (LSTM) or three (GRU).</p>`,
    'Count the weights as PyTorch does, where each set has two bias vectors.',
    S`
def params(kind, inputs, hidden):
    sets = {"rnn": 1, "gru": 3, "lstm": 4}[kind]
    ⟪one = inputs * hidden + hidden * hidden + 2 * hidden¦one = inputs * hidden⟫
    return sets * one

print(params("lstm", 1, 16))
`, [['params("rnn", 3, 5)', 50], ['params("gru", 3, 5)', 150], ['params("lstm", 1, 16)', 1216]],
    ['Weights from the input, weights from the old state, and two biases per unit.']),
    quiz(`<p>Today most long sequence work uses <b>transformers</b>, which you meet in a later module. Recurrence still
      suits streams on small hardware, where you carry a fixed state and handle one step at a time.</p>`,
    'You tag each moment of a live signal as it arrives. Which fits?', [
      ['a one-direction GRU carrying its state', null],
      ['a bidirectional LSTM', 'The backward half needs the future, which has not happened yet.'],
      ['an LSTM restarted from zero at each sample', 'With the state thrown away there is no memory.'],
    ], 'Live use must be causal: only the past. Keep the state between calls.'),
  ],
  outro: `<p>A state carried forward by the same weights at every step, with gates to protect it.</p>`,
};

const GIGS = `import numpy as np
# 1200 nights at 40 venues. Invented for this lesson.
rng = np.random.default_rng(8)
venue = np.repeat(np.arange(40), 30)
pull = np.repeat(rng.normal(0, 0.7, 40), 30)
posters = rng.integers(0, 40, 1200)
price = rng.uniform(4, 20, 1200).round(1)
weekend = rng.integers(0, 2, 1200)
z = 0.11*posters - 0.25*price + 1.6*weekend + pull - 1.0
sold_out = (rng.random(1200) < 1/(1+np.exp(-z))).astype(int)
bar_takings = (200 + 500*sold_out
               + rng.normal(0, 60, 1200)).round()
columns = {"posters": posters, "price": price,
           "weekend": weekend, "bar_takings": bar_takings}
`;

const KIT = `import numpy as np
from gigs import *

X = np.column_stack([posters, price, weekend]).astype(float)

def masks():
    ids = np.random.default_rng(0).permutation(40)
    return [np.isin(venue, ids[a:b])
            for a, b in ((0, 24), (24, 32), (32, 40))]

def train(X, y):
    mean, std = X.mean(0), X.std(0)
    ones = np.ones(len(X))
    A = np.column_stack([(X - mean)/std, ones])
    w = np.zeros(A.shape[1])
    for _ in range(500):
        p = 1 / (1 + np.exp(-A @ w))
        w -= 0.5 * A.T @ (p - y) / len(y)
    def chance(X):
        ones = np.ones(len(X))
        A = np.column_stack([(X - mean)/std, ones])
        return 1 / (1 + np.exp(-A @ w))
    return chance

def f1(y, said):
    tp = (said & (y == 1)).sum()
    return float(2*tp / max(said.sum() + (y == 1).sum(), 1))
`;
const G = { need: ['numpy'], files: { 'gigs.py': GIGS } }, K = { need: ['numpy'], files: { 'gigs.py': GIGS, 'kit.py': KIT } };

const project = {
  id: 'project', title: 'will it sell out', minutes: 45, bench: 'python', lang: 'python',
  blurb: 'capstone: a whole project on invented gig data, from the leak hunt to an honest report',
  steps: [
    code(`<p>A promoter wants to know at noon whether tonight will sell out, to decide on extra door staff. You have
      past nights in <code>gigs.py</code> (invented). Start by asking of each column whether it exists at noon, and be
      suspicious of one that predicts too well.</p>`,
    'Look at how well each column alone orders the nights, then return the names you are allowed to use.',
    S`
import numpy as np
from gigs import columns, sold_out

def alone(v):
    """AUC of one column on its own"""
    a, b = v[sold_out == 1], v[sold_out == 0]
    d = a[:, None] - b[None]
    return (d > 0).mean() + 0.5 * (d == 0).mean()

for name, v in columns.items():
    print(name, round(float(alone(v)), 2))

def usable():
    return ⟪["posters", "price", "weekend"]¦list(columns)⟫
`, [['sorted(usable())', ['posters', 'price', 'weekend']]],
    ['One column is written down after the doors close.'], G),
    code(`<p>The promoter will use this at venues it has never seen, so split by venue: most to train, some to choose on,
      some locked away. Then the number to beat, the share right if you always say the commonest answer.</p>`,
    'Return boolean masks for 24, 8 and 8 venues, and the baseline accuracy on test (commonest answer from train).',
    S`
import numpy as np
from gigs import venue, sold_out

def masks():
    ids = np.random.default_rng(0).permutation(40)
    ⟪return [np.isin(venue, ids[a:b])
            for a, b in ((0, 24), (24, 32), (32, 40))]¦return [venue >= 0] * 3⟫

def baseline():
    train, val, test = masks()
    ⟪usual = int(sold_out[train].mean() > 0.5)
    return float((sold_out[test] == usual).mean())¦return 0.0⟫

print([int(m.sum()) for m in masks()], baseline())
`, [['[int(m.sum()) for m in masks()]', [720, 240, 240]], ['[len(set(venue[m])) for m in masks()]', [24, 8, 8]], ['int(sum(m.astype(int) for m in masks()).max())', 1, 'A night may be in one pile only.'],
      ['baseline()', v => v > 0.5 || `${v} is below one half: take the commoner answer.`]],
    ['Slice the shuffled venue ids, then <code>np.isin</code>.'], G),
    code(`<p><code>kit.py</code> holds your earlier work: the split, a logistic trainer and F1. Door staff who are missing
      hurt more than idle ones, so the threshold is yours to choose, on validation.</p>`,
    'Fit on train, pick the threshold with the best F1 on validation.',
    S`
import numpy as np
from kit import X, sold_out as y, masks, train, f1

tr, va, te = masks()
chance = train(X[tr], y[tr])

def pick():
    ts = np.linspace(0.05, 0.95, 91)
    ⟪p = chance(X[va])
    return float(max(ts, key=lambda t: f1(y[va], p >= t)))¦return 0.5⟫

t = pick()
print(t, f1(y[va], chance(X[va]) >= t))
`, [['f1(y[va], chance(X[va]) >= pick()) >= max(f1(y[va], chance(X[va]) >= s) for s in np.linspace(.05,.95,91)) - 1e-12', true, 'Another threshold does better on validation.']],
    ['Score every t on the validation rows and keep the best.'], K),
    code(`<p>One number from 8 venues wobbles. A <b>bootstrap interval</b> shows how much: resample the test
      <i>venues</i> with replacement many times, score each resample, and take the middle 95%. Resampling venues
      respects that nights in one venue are alike. With 8 of them the interval is itself rough.</p>`,
    'Write <code>interval</code> for accuracy.',
    S`
import numpy as np
from kit import X, sold_out as y, venue, masks, train

tr, va, te = masks()
chance = train(X[tr], y[tr])
right = (chance(X) >= 0.5) == y

def interval(times=1000, seed=0):
    rng = np.random.default_rng(seed)
    groups = [right[te & (venue == v)]
              for v in set(venue[te])]
    got = []
    for _ in range(times):
        ⟪which = rng.integers(0, len(groups), len(groups))
        got.append(np.concatenate(
            [groups[i] for i in which]).mean())¦got.append(right[te].mean())⟫
    ⟪q = np.percentile(got, [2.5, 97.5])
    return q.tolist()¦return [0.0, 1.0]⟫

print(right[te].mean(), interval())
`, [['(lambda a, b: bool(a < right[te].mean() < b and 0.01 < b - a < 0.3))(*interval())', true, 'The interval should surround the test accuracy and have a believable width.']],
    ['Draw as many venues as there are, with repeats, and score their nights together.'], K),
    code(`<p>Last, the report: what the model beat, how it errs, and how sure you are. These numbers are for the test
      venues, used once.</p>`,
    'Return the dictionary for the test rows. The promoter, shown what validation gave, asked for fewer false alarms than your F1 pick and settled on 0.4 before the test was opened.',
    S`
import numpy as np
from kit import X, sold_out as y, masks, train

tr, va, te = masks()
chance = train(X[tr], y[tr])

def report(t=0.4):
    p, truth = chance(X[te]), y[te]
    said = p >= t
    ⟪tp = (said & (truth == 1)).sum()
    usual = int(y[tr].mean() > 0.5)
    return {"n": int(len(truth)),
            "baseline": float((truth == usual).mean()),
            "accuracy": float((said == truth).mean()),
            "precision": float(tp / said.sum()),
            "recall": float(tp / (truth == 1).sum())}¦return {"accuracy": 1.0}⟫

print(report())
`, [['sorted(report())', ['accuracy', 'baseline', 'n', 'precision', 'recall']], ['report()["n"]', 240],
      ['(lambda r, s: bool(abs(r["accuracy"] - (s == y[te]).mean()) < 1e-9 and abs(r["recall"] - s[y[te] == 1].mean()) < 1e-9 and abs(r["precision"] - y[te][s].mean()) < 1e-9))(report(), chance(X[te]) >= 0.4)', true, 'Accuracy, precision or recall does not match the predictions at 0.4 on test.'],
      ['report()["accuracy"] > report()["baseline"]', true]],
    ['Count true positives first; the rest are shares.'], K),
    quiz(`<p>A report says what the thing is for, what data it saw, how it was split, the scores beside the baseline,
      and where it should not be trusted. Write the limits before anyone asks.</p>`,
    'Which sentence belongs in the report?', [
      ['“Tested on nights at venues absent from training; not checked for festivals or for later years.”', null],
      ['“The model is highly accurate and ready for any venue.”', 'No test covered any venue. It claims what was never measured.'],
      ['“We tried thresholds on the test set and report the best.”', 'That is fitting to the test set, and the number would be too hopeful.'],
    ], 'Say what was tested and what was not. A reader can then decide how far to lean on it.'),
  ],
  outro: `<p>A leak found, a split that matches real use, a baseline, a threshold chosen fairly, an interval and stated
      limits. That is the job, at any size of model. Do it next on data of your own, such as takes you have labelled.</p>`,
};

export default [cnn, memory, project];
