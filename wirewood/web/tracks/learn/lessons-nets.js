// Chapter 3: an autograd of your own, then PyTorch: tensors, modules, the loop and what to do when it won't learn.
import { S, eq, code, quiz } from './lib.js';

const VALUE = `import math

class Value:
    def __init__(self, data, parents=()):
        self.data, self.grad = float(data), 0.0
        self.parents = parents    # (node, local slope)

    def __add__(self, o):
        o = o if isinstance(o, Value) else Value(o)
        return Value(self.data + o.data,
                     ((self, 1), (o, 1)))
    __radd__ = __add__

    def __mul__(self, o):
        o = o if isinstance(o, Value) else Value(o)
        return Value(self.data * o.data,
                     ((self, o.data), (o, self.data)))
    __rmul__ = __mul__

    def __sub__(self, o):
        return self + o * -1

    def tanh(self):
        t = math.tanh(self.data)
        return Value(t, ((self, 1 - t * t),))

    def backward(self):
        order, seen = [], set()
        def visit(v):
            if v not in seen:
                seen.add(v)
                for p, _ in v.parents:
                    visit(p)
                order.append(v)
        visit(self)
        self.grad = 1.0
        for v in reversed(order):
            for p, local in v.parents:
                p.grad += local * v.grad
`;

const autograd = {
  id: 'autograd', title: 'a network from nothing', minutes: 36, bench: 'python', lang: 'python',
  chapter: 'networks', chapterNote: 'backprop by hand, then pytorch',
  blurb: 'build a tiny autograd, make neurons out of it, and learn a problem no straight line can',
  steps: [
    code(`<p>A network is many logistic-like units feeding one another. To train it you need the slope of the loss with
      respect to every weight. <b>Backpropagation</b> is the chain rule run backwards over the record of what was
      computed. Make each number remember what it came from and the local slope to each of those.</p>`,
    'Write <code>__mul__</code>: the result, its two parents, and the slope of the product with respect to each.',
    S`
class Value:
    def __init__(self, data, parents=()):
        self.data, self.grad = data, 0.0
        self.parents = parents   # (node, local slope)

    def __add__(self, o):
        return Value(self.data + o.data,
                     ((self, 1), (o, 1)))

    def __mul__(self, o):
        ⟪return Value(self.data * o.data,
                     ((self, o.data), (o, self.data)))¦return Value(0)⟫

a, b = Value(3), Value(-2)
c = a * b
print(c.data, [(p.data, s) for p, s in c.parents])
`, [['(Value(3)*Value(-2)).data', -6], ['[(p.data, s) for p, s in (Value(3)*Value(-2)).parents]', [[3, -2], [-2, 3]]]],
    ['Nudge a in a·b and the product moves b times as much.']),
    code(`<p>Going backwards, a node’s slope must be complete before it is passed on. So list the nodes parents first
      (a <b>topological order</b>), then walk the list in reverse. A node used twice gets two contributions, which must
      be <b>added</b>.</p>`,
    'This backward pass gets <code>a * a</code> wrong, and anything else that reuses a node. Fix it.',
    S`
class Value:
    def __init__(self, data, parents=()):
        self.data, self.grad = data, 0.0
        self.parents = parents
    def __add__(self, o):
        return Value(self.data + o.data,
                     ((self, 1), (o, 1)))
    def __mul__(self, o):
        return Value(self.data * o.data,
                     ((self, o.data), (o, self.data)))

    def backward(self):
        order, seen = [], set()
        def visit(v):
            if v not in seen:
                seen.add(v)
                for p, _ in v.parents:
                    visit(p)
                order.append(v)
        visit(self)
        self.grad = 1.0
        for v in reversed(order):
            for p, local in v.parents:
                ⟪p.grad += local * v.grad¦p.grad = local * v.grad⟫

def slope(f, x):
    v = Value(x)
    f(v).backward()
    return v.grad
`, [['slope(lambda a: a*a, 3)', 6], ['slope(lambda a: a*a + a, 3)', 7], ['slope(lambda a: (a+a)*(a+a), 1)', 8]],
    ['Each route from the output back to a adds its own share.']),
    code(`<p>A <b>neuron</b> is a weighted sum plus a bias, bent by a curve such as <code>tanh</code>. Without the bend,
      stacked layers collapse into one straight line. A <b>layer</b> is several neurons; a network of layers is a
      <b>multilayer perceptron</b>. Your <code>Value</code> class, with <code>tanh</code> added, is in
      <code>value.py</code>.</p>`,
    'Write the forward pass of a network with one hidden layer.',
    S`
import random
from value import Value

def neuron(w, x):
    """w holds one weight per input, then the bias"""
    ⟪total = w[-1]
    for wi, xi in zip(w, x):
        total = total + wi * xi
    return total¦return w[-1]⟫

def net(hidden, out, x):
    ⟪h = [neuron(w, x).tanh() for w in hidden]
    return neuron(out, h)¦return neuron(out, x)⟫
`, [['neuron([Value(2), Value(-1), Value(0.5)], [3, 4]).data', 2.5],
      ['net([[Value(1),Value(0),Value(0)], [Value(0),Value(1),Value(0)]], [Value(1),Value(1),Value(0)], [1, -2]).data', Math.tanh(1) + Math.tanh(-2)]],
    ['Hidden neurons read x and are bent by tanh; the output neuron reads their results.'], { need: [], files: { 'value.py': VALUE } }),
    code(`<p>Now XOR: yes when exactly one of two inputs is on. No straight line separates it. A few hidden units can.
      Start from small random weights: if every unit starts the same, every unit gets the same slope and stays the same.
      Each step: forward, loss, <b>zero the old slopes</b>, backward, nudge.</p>`,
    'Complete the training step: clear the slopes, run backward, move each weight downhill.',
    S`
import random
from value import Value
import show

random.seed(1)
new = lambda: Value(random.uniform(-1, 1))
hidden = [[new(), new(), new()] for _ in range(3)]
out = [new() for _ in range(4)]
params = [p for w in hidden for p in w] + out
data = [((-1,-1), -1), ((-1,1), 1),
        ((1,-1), 1), ((1,1), -1)]

def net(x):
    h = [(w[0]*x[0] + w[1]*x[1] + w[2]).tanh()
         for w in hidden]
    return (out[0]*h[0] + out[1]*h[1]
            + out[2]*h[2] + out[3]).tanh()

losses = []
for step in range(150):
    loss = Value(0)
    for x, y in data:
        miss = net(x) - y
        loss = loss + miss * miss
    ⟪for p in params:
        p.grad = 0.0
    loss.backward()
    for p in params:
        p.data -= 0.05 * p.grad¦pass⟫
    losses.append(loss.data)

show.plot(losses, name="loss")
print([round(net(x).data, 2) for x, _ in data])
`, [['all((net(x).data > 0) == (y > 0) for x, y in data)', true, 'All four should have the right sign.'], ['losses[-1] < 0.1', true, 'The loss should fall below 0.1.']],
    ['Without zeroing, slopes from every earlier step pile up.'], { need: [], files: { 'value.py': VALUE } }),
    quiz(`<p>What you wrote is what deep learning libraries do, with arrays in place of single numbers. The cost of one
      backward pass is about the cost of a few forward passes, however many weights there are. That is why this works
      at all.</p>`,
    'You start every weight at exactly zero in a network with a tanh hidden layer. What happens?', [
      ['it learns the same, more slowly', 'The slopes to the hidden weights are zero or identical, so the units never become different.'],
      ['the hidden units cannot become different from one another', null], ['the loss becomes nan', 'Nothing overflows here. It simply sits still.'],
    ], 'Random starting weights break the symmetry. Libraries pick their scale so signals neither vanish nor blow up.'),
  ],
  outro: `<p>Forty lines of autograd, and it learns. From here the arrays do the arithmetic and you do the deciding.</p>`,
};

const T = { need: ['torch'] }, TS = { need: ['torch'], setup: 'import torch\nfrom torch import nn' };

const tensors = {
  id: 'tensors', title: 'pytorch: tensors and modules', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'tensors and their shapes, autograd that you already understand, and nn.Module',
  steps: [
    code(`<p><b>PyTorch</b> gives you arrays called <b>tensors</b>. They behave much like numpy’s, can live on a graphics
      card, and can record what was done to them. Decimals default to <code>float32</code>. Read <code>shape</code>
      often: most bugs are shape bugs.</p>`,
    'Make a batch of 4 stereo clips of 1000 samples into its peak per clip and channel, and its loudest channel per clip.',
    S`
import torch

def peaks(batch):
    """(clips, channels, samples) -> (clips, channels)"""
    ⟪return batch.abs().amax(dim=2)¦return batch⟫

def loudest(batch):
    """-> for each clip, the number of the louder channel"""
    ⟪return peaks(batch).argmax(dim=1)¦return peaks(batch)⟫

x = torch.zeros(4, 2, 1000)
x[:, 1, 10] = -0.5
x[0, 0, 3] = 0.9
print(peaks(x).shape, loudest(x))
`, [['list(peaks(torch.tensor([[[1.,-3.],[2.,0.]]])).tolist())', [[3, 2]]], ['loudest(x).tolist()', [0, 1, 1, 1]]],
    ['<code>dim=2</code> is the one that gets squeezed away.', 'A peak is the largest size, so take <code>abs</code> first.'], T),
    code(`<p>A tensor made with <code>requires_grad=True</code> records operations, and <code>backward()</code> fills
      <code>.grad</code>. It is your <code>Value</code> class with arrays. Slopes <b>accumulate</b>, so clear them, and
      update inside <code>torch.no_grad()</code> so the update itself is not recorded.</p>`,
    'Fit w and b with autograd and no library optimiser.',
    S`
import torch

x = torch.linspace(-1, 1, 50)
y = 3 * x + 2
w = torch.zeros((), requires_grad=True)
b = torch.zeros((), requires_grad=True)

for step in range(200):
    loss = ((w * x + b - y) ** 2).mean()
    ⟪loss.backward()
    with torch.no_grad():
        w -= 0.1 * w.grad
        b -= 0.1 * b.grad
    w.grad = None
    b.grad = None¦pass⟫

print(w.item(), b.item(), loss.item())
`, [['w.item()', 3, 'w should arrive at 3. If it flies off, are the old slopes cleared?', 1e-3], ['b.item()', 2, '', 1e-3]],
    ['backward, then step inside <code>no_grad</code>, then set both <code>.grad</code> to None.'], T),
    code(`<p>An <code>nn.Module</code> holds parameters and a <code>forward</code>. Layers assigned in
      <code>__init__</code> are found automatically, so <code>parameters()</code> can hand them all to an optimiser.
      <code>nn.Linear(n, m)</code> is m neurons without the bend; <code>nn.ReLU</code> is the usual bend, which keeps
      positives and zeroes negatives.</p>`,
    'Build a classifier: <code>inputs</code> to <code>hidden</code> with ReLU, then to <code>classes</code> logits. No softmax at the end.',
    S`
import torch
from torch import nn

class Net(nn.Module):
    def __init__(self, inputs, hidden, classes):
        super().__init__()
        ⟪self.body = nn.Sequential(
            nn.Linear(inputs, hidden), nn.ReLU(),
            nn.Linear(hidden, classes))¦self.body = nn.Linear(inputs, classes)⟫

    def forward(self, x):
        return self.body(x)

net = Net(8, 16, 3)
print(net(torch.zeros(5, 8)).shape)
print(sum(p.numel() for p in net.parameters()))
`, [['list(Net(8,16,3)(torch.zeros(5,8)).shape)', [5, 3]], ['sum(p.numel() for p in Net(8,16,3).parameters())', 195, 'That is 8·16 + 16 and then 16·3 + 3.'],
      ['any(isinstance(m, nn.ReLU) for m in Net(8,16,3).modules())', true, 'Without a bend the two layers are one line.']],
    ['<code>nn.Sequential(a, b, c)</code> runs them in order.'], TS),
    code(`<p>The hidden-list trap: modules kept in a plain Python list are invisible to <code>parameters()</code>, so
      they are never trained and never saved. Nothing warns you.</p>`,
    'This model has three layers, and the optimiser can see none of them. Fix it.',
    S`
import torch
from torch import nn

class Deep(nn.Module):
    def __init__(self):
        super().__init__()
        layers = [nn.Linear(4, 4) for _ in range(3)]
        self.layers = ⟪nn.ModuleList(layers)¦layers⟫

    def forward(self, x):
        for layer in self.layers:
            x = torch.relu(layer(x))
        return x

print(len(list(Deep().parameters())))
`, [['len(list(Deep().parameters()))', 6, 'Three weights and three biases.'], ['len(Deep().state_dict())', 6]],
    ['<code>nn.ModuleList</code> is a list the module knows about.'], TS),
    quiz(`<p><code>nn.CrossEntropyLoss</code> takes raw logits and class numbers, and does the softmax and log inside,
      in a numerically safe way. For yes-or-no use <code>nn.BCEWithLogitsLoss</code>.</p>`,
    'Your network ends in softmax and you train with CrossEntropyLoss. What happens?', [
      ['it raises an error', 'It cannot tell probabilities from logits, so it accepts them.'],
      ['it trains, badly: softmax is applied twice and the slopes are flattened', null], ['nothing, the two cancel', 'A second softmax does not undo the first. It squashes the numbers towards one another.'],
    ], 'Return logits. Apply softmax only when you need probabilities to show.'),
  ],
  outro: `<p>You have the parts. The next lesson adds the loop around them.</p>`,
};

const RINGS = `import torch
g = torch.Generator().manual_seed(0)
X = torch.randn(600, 2, generator=g)
y = (X.norm(dim=1) > 1.1).long()   # inside or outside
Xtr, ytr, Xva, yva = X[:400], y[:400], X[400:], y[400:]
`;
const TR = { need: ['torch'], files: { 'rings.py': RINGS } };

const training = {
  id: 'training', title: 'pytorch: the training loop', minutes: 36, bench: 'python', lang: 'python',
  blurb: 'batches, optimisers, evaluating, saving, and finding out why a run will not learn',
  steps: [
    code(`<p>You rarely use all the data for one step. You take a <b>mini-batch</b>, which is cheap and noisy and works
      well. One pass over everything is an <b>epoch</b>. A <code>Dataset</code> answers “how many” and “give me number
      i”; a <code>DataLoader</code> shuffles and stacks them into batches.</p>`,
    'Finish the Dataset, then make a shuffled loader of 32.',
    S`
import torch
from torch.utils.data import Dataset, DataLoader
from rings import Xtr, ytr

class Points(Dataset):
    def __init__(self, X, y):
        self.X, self.y = X, y

    def __len__(self):
        ⟪return len(self.y)¦return 0⟫

    def __getitem__(self, i):
        ⟪return self.X[i], self.y[i]¦return self.X, self.y⟫

def loader():
    torch.manual_seed(0)
    return DataLoader(Points(Xtr, ytr),
                      ⟪batch_size=32, shuffle=True¦batch_size=1⟫)
`, [['len(Points(Xtr, ytr))', 400], ['list(next(iter(loader()))[0].shape)', [32, 2]], ['len(loader())', 13], ['bool((next(iter(loader()))[0] == Xtr[:32]).all())', false, 'Ask the loader to shuffle.']],
    ['<code>__getitem__</code> returns one example and its label.'], TR),
    code(`<p>The loop is five lines: <code>zero_grad</code>, forward, loss, <code>backward</code>, <code>step</code>.
      The <b>optimiser</b> does the nudging. <b>SGD</b> follows the slope, usually with momentum. <b>Adam</b> scales each
      weight’s step by its recent slopes and is a forgiving first choice; <b>AdamW</b> applies weight decay
      separately.</p>`,
    'Write the loop body.',
    S`
import torch
from torch import nn
from rings import Xtr, ytr, Xva, yva
import show

torch.manual_seed(0)
net = nn.Sequential(nn.Linear(2, 16), nn.ReLU(),
                    nn.Linear(16, 2))
opt = torch.optim.Adam(net.parameters(), lr=0.03)
loss_fn = nn.CrossEntropyLoss()
seen = []

for epoch in range(20):
    for i in torch.randperm(400).split(50):
        ⟪opt.zero_grad()
        loss = loss_fn(net(Xtr[i]), ytr[i])
        loss.backward()
        opt.step()¦loss = loss_fn(net(Xtr[i]), ytr[i])⟫
    seen.append(loss.item())

net.eval()
with torch.no_grad():
    acc = (net(Xva).argmax(1) == yva).float().mean().item()
show.plot(seen, name="loss")
print(acc)
`, [['acc', v => v > 0.92 || `Validation accuracy is ${v}; this net can pass 0.92.`]],
    ['Five calls in the order the text gives them.'], TR),
    code(`<p>Some layers act differently while training. <b>Dropout</b> silences random units as a brake on memorising;
      <b>batch norm</b> uses the batch’s own statistics. <code>model.eval()</code> switches both to their settled
      behaviour. <code>torch.no_grad()</code> is a different switch: it stops recording. To evaluate you want both.</p>`,
    'This gives a different answer each time you ask. Fix <code>predict</code> so it is steady, and leave the model in training mode afterwards.',
    S`
import torch
from torch import nn

torch.manual_seed(0)
net = nn.Sequential(nn.Linear(4, 32), nn.ReLU(),
                    nn.Dropout(0.5), nn.Linear(32, 1))

def predict(model, x):
    ⟪model.eval()
    with torch.no_grad():
        out = model(x)
    model.train()¦out = model(x)⟫
    return out

x = torch.ones(1, 4)
print(predict(net, x).item(), predict(net, x).item())
`, [['predict(net, x).item() == predict(net, x).item()', true], ['predict(net, x).requires_grad', false, 'Also stop the recording.'], ['net.training', true, 'Put it back in training mode.']],
    ['eval, then <code>with torch.no_grad():</code>, then train.'], T),
    code(`<p>To keep a model, save its <code>state_dict</code>, the named weights, and load them into a freshly built one.
      Keep whatever else you need to use it: the standardising numbers and the class names. To resume training, save the
      optimiser’s state too. Loading a whole pickled object can run code, so load only files you trust;
      <code>torch.load</code> defaults to weights only.</p>`,
    'Write <code>save</code> and <code>load</code> so a new model answers like the old one.',
    S`
import io
import torch
from torch import nn

def make():
    return nn.Linear(3, 2)

def save(model, mean, std):
    buffer = io.BytesIO()   # stands in for a file
    ⟪torch.save({"model": model.state_dict(),
                "mean": mean, "std": std}, buffer)¦pass⟫
    return buffer.getvalue()

def load(blob):
    saved = torch.load(io.BytesIO(blob))
    model = make()
    ⟪model.load_state_dict(saved["model"])¦pass⟫
    return model, saved["mean"], saved["std"]

a = make()
b = load(save(a, torch.zeros(3), torch.ones(3)))[0]
print(a.weight, b.weight)
`, [['bool(torch.equal(load(save(a, torch.zeros(3), torch.ones(3)))[0].weight, a.weight))', true, 'The loaded weights should equal the saved ones.'], ['load(save(a, torch.arange(3.), torch.ones(3)))[1].tolist()', [0, 1, 2]]],
    ['Save a dictionary. Load the state into the new module.'], T),
    code(`<p>When a run will not learn, check in this order. Look at a batch: are inputs sensible and labels matched? Check
      the loss at the start: with k balanced classes it should be near ln k. Then <b>overfit one small batch</b>. If the
      loss will not go to nearly zero, the bug is in your code, not your data size. Then try learning rates ten times
      apart.</p>`,
    'This run is broken in two places. Fix it so one batch can be memorised.',
    S`
import torch
from torch import nn
from rings import Xtr, ytr

torch.manual_seed(0)
net = nn.Sequential(nn.Linear(2, 32), nn.ReLU(),
                    nn.Linear(32, 2))
opt = torch.optim.Adam(net.parameters(), ⟪lr=0.02¦lr=20.0⟫)
xb, yb = Xtr[:32], ytr[:32]

for step in range(300):
    opt.zero_grad()
    target = ⟪yb¦yb[torch.randperm(32)]⟫
    loss = nn.functional.cross_entropy(net(xb), target)
    loss.backward()
    opt.step()

final = nn.functional.cross_entropy(net(xb), yb).item()
print(final)
`, [['final < 0.05', true, 'The loss against the true labels should go nearly to zero. Read the step size, and what the loss compares.']],
    ['One number is far too large.', 'Are the labels still paired with their rows?'], TR),
    quiz(`<p>Read the two curves together. Training falling and validation rising is overfitting. Both flat and high is
      a bug, a bad rate or features that carry nothing. A loss that jumps to <code>nan</code> usually means the rate is
      too high or a log of zero; <b>gradient clipping</b> limits the damage from a rare huge slope.</p>`,
    'A 10-class classifier starts with a loss of 9.0. What does that suggest?', [
      ['normal for an untrained net', 'Guessing evenly gives ln 10, about 2.3.'],
      ['it is confidently wrong at the start: inputs or initial weights are badly scaled', null], ['the data is too small', 'The first loss is computed before any learning, so the amount of data cannot set it.'],
    ], 'A first loss far above ln k means large logits from the start. Check the scale of the inputs.'),
  ],
  outro: `<p>Seed it, look at a batch, check the first loss, overfit one batch, then train. Most of the craft is
      refusing to skip those.</p>`,
};

export default [autograd, tensors, training];
