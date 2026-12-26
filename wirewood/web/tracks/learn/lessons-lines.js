// Chapter 1: what learning means, splitting data, a fitted line, and a yes-or-no line.
import { S, eq, code, quiz } from './lib.js';

// plays against ticket sales for twelve nights (made up)
const X = [1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10], Y = [22, 25, 31, 30, 38, 41, 37, 48, 50, 57, 58, 66];
const nights = { kind: 'plot', title: 'posters up against tickets sold (made up)', xlabel: 'posters', h: 240, series: [{ name: 'one night each', x: X, y: Y, as: 'dots' }] };
const NIGHTS = `posters = [${X}]\ntickets = [${Y}]\n`;

const kinds = {
  id: 'kinds', title: 'what learning means', minutes: 18, bench: 'python', lang: 'python',
  chapter: 'from examples', chapterNote: 'data, splits, lines and yes-or-no',
  blurb: 'a rule you write against a rule fitted to examples, the kinds of problem, and the baseline',
  steps: [
    code(`<p>You want a program that says whether a recorded hit is a kick or a hat. You could write the rule yourself:
      “if most of the energy is low, it is a kick”. Then you have to choose what “most” means.</p>
      <p><b>Machine learning</b> is letting examples choose that number. Each example has <b>features</b> (what is
      measured, here the share of energy below 200 Hz) and a <b>label</b> (the right answer). The rule with its number
      is the <b>model</b>; choosing the number from examples is <b>training</b>.</p>`,
    'Finish <code>learn</code>: try every value in <code>tries</code> and return the one that gets most examples right.',
    S`
low = [0.91, 0.84, 0.77, 0.69, 0.58, 0.31, 0.22, 0.18, 0.09]
kind = ["kick"] * 5 + ["hat"] * 4

def right(t, xs, ys):
    said = ["kick" if x > t else "hat" for x in xs]
    return sum(a == b for a, b in zip(said, ys))

def learn(xs, ys):
    tries = [i / 100 for i in range(101)]
    ⟪return max(tries, key=lambda t: right(t, xs, ys))¦return 0.9⟫

print(learn(low, kind))
`, [['right(learn(low, kind), low, kind)', 9, 'Some threshold gets all nine.'],
      ['right(learn([.1,.2,.3], ["hat","kick","kick"]), [.1,.2,.3], ["hat","kick","kick"])', 3, 'It has to work on other examples too.']],
    ['<code>max(tries, key=...)</code> gives the try with the biggest key.']),
    quiz(`<p>Problems come in kinds, and the kind decides the tools. <b>Regression</b> predicts a number.
      <b>Classification</b> picks one of a few names. Both learn from labelled examples, which is called
      <b>supervised</b> learning. <b>Unsupervised</b> learning gets no labels and looks for structure, for instance
      <b>clustering</b> a folder of field recordings into groups that sound alike.</p>`,
    'You want to guess how many tickets a night will sell. What kind of problem is it?', [
      ['regression', null], ['classification', 'Classification picks a name from a short list. A ticket count is a quantity: being 3 out is better than being 30 out.'],
      ['clustering', 'Clustering has no right answers to learn from. Here past nights came with their counts.'],
    ], 'The answer is a number with a sense of distance, so it is regression.'),
    code(`<p>A model is only good compared with something. The <b>baseline</b> is the dumbest answer that uses no
      features at all: for classification, always say the commonest label; for regression, always say the average.</p>
      <p>If 95 takes in 100 are fine, a “detector” that says <i>fine</i> every time is 95% right and finds nothing.</p>`,
    'Write both baselines. Each takes the labels it has seen and returns the one answer it will always give.',
    S`
def usual_label(ys):
    ⟪return max(set(ys), key=ys.count)¦return ys[0]⟫

def usual_number(ys):
    ⟪return sum(ys) / len(ys)¦return ys[0]⟫
`, [['usual_label(["bad","ok","ok","ok","bad"])', 'ok'], ['usual_label(["x","y","y"])', 'y'], ['usual_number([10, 20, 60])', 30]],
    ['<code>ys.count(v)</code> says how often v appears.']),
    code(`<p>Regression needs its own way of being wrong. Take each miss (guess minus truth), and either average their
      sizes, the <b>mean absolute error</b>, or average their squares, the <b>mean squared error</b>. Squaring makes one
      big miss cost far more than several small ones. The square root of it, <b>RMSE</b>, is back in tickets.</p>
      ${eq('mse = (1/n) Σ (guess<sub>i</sub> − y<sub>i</sub>)²')}`,
    'Write <code>mae</code> and <code>rmse</code>.',
    S`
def mae(guess, y):
    ⟪miss = [abs(a - b) for a, b in zip(guess, y)]
    return sum(miss) / len(y)¦return 0⟫

def rmse(guess, y):
    ⟪s = sum((g - t) ** 2 for g, t in zip(guess, y))
    return (s / len(y)) ** 0.5¦return 0⟫

print(mae([10, 10], [11, 17]), rmse([10, 10], [11, 17]))
`, [['mae([10, 10], [11, 7])', 2], ['rmse([10, 10], [11, 7])', Math.sqrt(5)], ['rmse([0,0,0,0], [0,0,0,8])', 4], ['mae([0,0,0,0], [0,0,0,8])', 2]],
    ['Errors are <code>g - t</code>. Take abs for one, square for the other, then average.']),
  ],
  outro: `<p>Features, labels, a model with numbers to choose, a score, and a baseline to beat. Everything later is a
    bigger version of this.</p>`,
};

const HITS = `import numpy as np
rng = np.random.default_rng(4)
# 40 recordings, 10 hits cut from each
rec = np.repeat(np.arange(40), 10)
label = np.repeat(rng.integers(0, 2, 40), 10)
# the room colours every hit cut from one recording
room = np.repeat(rng.normal(0, 1, (40, 3)), 10, 0)
feats = room + rng.normal(0, .05, (400, 3))
`;

const splits = {
  id: 'splits', title: 'splits and leaks', minutes: 26, bench: 'python', lang: 'python',
  blurb: 'keeping data aside, and the ways the answer sneaks into training',
  steps: [
    code(`<p>A model that has memorised its examples can score full marks on them and fail on the next one. So before
      anything else you set some examples aside. The model learns from the <b>training set</b>. The <b>test set</b> is
      opened once, at the end, to estimate how it does on new things.</p>
      <p>Shuffle before cutting, or a file sorted by label gives you a test set of one kind. A seeded generator makes the
      shuffle repeatable.</p>`,
    'Return two arrays of row numbers: a shuffled <code>train</code> and <code>test</code>, with <code>share</code> of the rows in test.',
    S`
import numpy as np

def split(n, share=0.2, seed=0):
    ⟪order = np.random.default_rng(seed).permutation(n)
    cut = round(n * share)
    return order[cut:], order[:cut]¦order = np.arange(n)
    return order, order⟫
`, [['[len(a) for a in split(100, 0.2)]', [80, 20]], ['len(set(split(50)[0]) & set(split(50)[1]))', 0, 'No row may be in both.'],
      ['sorted(np.concatenate(split(30)).tolist()) == list(range(30))', true],
      ['split(100)[1].tolist() != list(range(20))', true, 'Shuffle first: rng.permutation(n).'],
      ['split(40, seed=3)[1].tolist() == split(40, seed=3)[1].tolist()', true]],
    ['<code>np.random.default_rng(seed).permutation(n)</code> is the numbers 0 to n−1 in a random order.'], { need: ['numpy'] }),
    code(`<p>Now a trap. These 400 hits were cut from only 40 recordings. Hits from one recording share a room, so a
      model can score well by recognising <i>the room</i> and remembering what was in it. A random split puts hits from
      one room on both sides. This is <b>leakage</b>: something in training that you would not have in real use.</p>
      <p>The cure is a <b>group split</b>: whole recordings go to one side.</p>`,
    'Split by recording: pick a share of the recordings for test and return boolean masks over the rows.',
    S`
import numpy as np
from hits import rec, label, feats

def group_split(groups, share=0.25, seed=0):
    ids = np.random.default_rng(seed).permutation(
        np.unique(groups))
    ⟪held = ids[:round(len(ids) * share)]
    test = np.isin(groups, held)¦test = np.arange(len(groups)) % 4 == 0⟫
    return ~test, test

def nearest(train, test):
    """answers with the label of the closest training row"""
    gap = feats[test][:, None] - feats[train][None]
    said = label[train][(gap ** 2).sum(2).argmin(1)]
    return float((said == label[test]).mean())

i = np.random.default_rng(0).permutation(len(rec))
rand = np.zeros(len(rec), bool)
rand[i[:100]] = True
print("random rows:", nearest(~rand, rand))
tr, te = group_split(rec)
print("whole recordings:", nearest(tr, te))
`, [['len(set(rec[group_split(rec)[0]]) & set(rec[group_split(rec)[1]]))', 0, 'Some recording has hits on both sides.'],
      ['int(group_split(rec)[1].sum())', 100, 'A quarter of 40 recordings, 10 hits each.']],
    ['<code>np.isin(groups, held)</code> is True where the row’s recording is one of the held ones.'], { need: ['numpy'], files: { 'hits.py': HITS } }),
    code(`<p>A quieter leak: preparing the numbers. Features are usually <b>standardised</b> (take away the mean, divide
      by the standard deviation) so that hertz and decibels arrive at a similar size. Those two numbers are learned from
      data. Learn them from everything and the test set has shaped your training.</p>
      <p>The rule: fit every preparation on train, then apply the same numbers to whatever comes later.</p>`,
    'This works and leaks. Fix <code>prepare</code> so the mean and spread come from the training rows only.',
    S`
import numpy as np

def prepare(train, test):
    ⟪seen = train¦seen = np.concatenate([train, test])⟫
    mean, std = seen.mean(0), seen.std(0)
    return (train - mean) / std, (test - mean) / std
`, [['prepare(np.array([1., 3.]), np.array([100.]))[0].tolist()', [-1, 1], 'The training rows should come out centred whatever the test set holds.'],
      ['prepare(np.array([1., 3.]), np.array([100.]))[1].tolist()', [98]]],
    ['Only one line decides what the mean is taken over.'], { need: ['numpy'], setup: 'import numpy as np' }),
    quiz(`<p>The third leak is a feature that already knows the answer because it was written down afterwards.</p>`,
    'You predict at noon whether tonight will sell out. Which column must go?', [
      ['day of the week', 'You know the day at noon.'], ['bar takings for the night', null],
      ['tickets sold by 11 in the morning', 'This is known before noon, so it is fair to use.'],
      ['room capacity', 'Known long before the night.'],
    ], 'Takings are recorded after the doors close. Ask of every column: would I have this at the moment of predicting?'),
    quiz(`<p>One more rule. If you try twenty models and keep the one with the best test score, you have fitted your
      choice to the test set. So a third pile, the <b>validation set</b>, is used for choosing, and the test set waits.
      When the data is ordered in time, split by time too: train on the past, test on what came later.</p>`,
    'You tuned a threshold until the test score stopped rising. What is that score now?', [
      ['a fair estimate, since the model never trained on those rows', 'The weights did not, but you did: your choices were fitted to them.'],
      ['likely too hopeful', null], ['likely too gloomy', 'Choosing the best of many tries pushes the number up.'],
    ], 'Choose on validation. Report test once.'),
  ],
  outro: `<p>Most results that are too good are leaks. Split by the thing that will be new in real use (a recording, a
    venue, a week), fit preparation on train, and ask when each column was written.</p>`,
};

const line = {
  id: 'line', title: 'the fitted line', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'linear regression solved exactly, then walked to by gradient descent',
  steps: [
    code(`<p><b>Linear regression</b> says the answer is a straight line: <code>w * x + b</code>. The <b>weight</b> w is
      tickets per extra poster, the <b>bias</b> b is what you would sell with none. For one feature the line with the
      smallest mean squared error has a formula.</p>
      ${eq('w = Σ(x − x̄)(y − ȳ) / Σ(x − x̄)² &nbsp; b = ȳ − w x̄', 'x̄ is the average of x')}`,
    'Write <code>fit</code> so it returns <code>w, b</code>.',
    S`
import numpy as np
import show
from nights import posters, tickets

def fit(x, y):
    x, y = np.array(x, float), np.array(y, float)
    ⟪dx = x - x.mean()
    w = (dx * (y - y.mean())).sum() / (dx ** 2).sum()
    b = y.mean() - w * x.mean()¦w, b = 1.0, 0.0⟫
    return float(w), float(b)

w, b = fit(posters, tickets)
show.lines({"nights": (posters, tickets),
            "line": (posters, [w*x+b for x in posters])},
           how={"nights": "dots"})
`, [['fit([0, 1, 2], [1, 3, 5])', [2, 1]], ['fit([1, 2, 3, 4], [2, 2, 4, 4])', [0.8, 1]]],
    ['<code>dx</code> is how far each x is from the average; do the same for y.'], { need: ['numpy'], files: { 'nights.py': NIGHTS } }, { fig: nights }),
    code(`<p>With several features (posters, support acts, ticket price) there is one weight for each. Put the rows in
      a matrix X, add a column of ones to carry the bias, and ask numpy for the <b>least squares</b> answer, the w that
      makes <code>X @ w</code> as close to y as it can.</p>`,
    'Add the column of ones and use <code>np.linalg.lstsq</code>. Return the weights with the bias last.',
    S`
import numpy as np

def fit_many(X, y):
    ⟪A = np.column_stack([X, np.ones(len(X))])
    return np.linalg.lstsq(A, y, rcond=None)[0]¦return np.zeros(X.shape[1] + 1)⟫

rng = np.random.default_rng(1)
X = rng.uniform(0, 10, (30, 2))
y = 4 * X[:, 0] - 2 * X[:, 1] + 7 + rng.normal(0, 1, 30)
print(fit_many(X, y).round(2))
`, [['fit_many(np.array([[0,0],[1,0],[0,1],[1,1.]]), np.array([5,7,4,6.])).tolist()', [2, -1, 5]]],
    ['<code>np.column_stack([X, np.ones(len(X))])</code>', '<code>lstsq</code> returns several things; the weights are the first.'], { need: ['numpy'] }),
    code(`<p>Most models have no formula, so you walk downhill, as in the maths module. The slope of the mean squared
      error for a line is the miss, fed back through whatever multiplied each knob.</p>
      ${eq('∂/∂w = 2 · mean(miss · x) &nbsp; ∂/∂b = 2 · mean(miss)', 'miss = w x + b − y')}
      <p>One pass over the data and one small step against the slope is repeated until it settles.</p>`,
    'Fill in the two slopes and the step downhill.',
    S`
import numpy as np
import show

def descend(x, y, rate=0.1, steps=200):
    w, b, losses = 0.0, 0.0, []
    for _ in range(steps):
        miss = w * x + b - y
        losses.append((miss ** 2).mean())
        ⟪dw = 2 * (miss * x).mean()
        db = 2 * miss.mean()
        w -= rate * dw
        b -= rate * db¦pass⟫
    return float(w), float(b), losses

x = np.linspace(-1, 1, 20)
show.plot(descend(x, 3 * x + 2)[2], name="loss")
`, [['descend(np.linspace(-1,1,20), 3*np.linspace(-1,1,20)+2)[:2]', [3, 2], 'It should arrive at w = 3, b = 2.', 1e-3],
      ['descend(np.array([-1.,1.]), np.array([0.,4.]), 0.1, 1)[:2]', [0.4, 0.4], 'After one step only.']],
    ['Both slopes are computed from the same miss, before either knob moves.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p>Here is the same walk on a feature measured in hertz, around 5000. The slope for w is enormous, the step
      overshoots, and the loss grows until it is <code>inf</code> or <code>nan</code>. You could shrink the rate, and
      then the bias crawls. The better cure is to standardise the feature, train, and keep the two numbers so new data
      gets the same treatment.</p>`,
    'This blows up. Fix it: standardise x inside <code>fit</code> and use the same mean and spread in <code>predict</code>.',
    S`
import numpy as np

def fit(x, y, rate=0.1, steps=200):
    ⟪mean, std = x.mean(), x.std()¦mean, std = 0.0, 1.0⟫
    z = (x - mean) / std
    w, b = 0.0, 0.0
    for _ in range(steps):
        miss = w * z + b - y
        w -= rate * 2 * (miss * z).mean()
        b -= rate * 2 * miss.mean()
    return w, b, mean, std

def predict(model, x):
    w, b, mean, std = model
    ⟪return w * (x - mean) / std + b¦return w * x + b⟫

hz = np.linspace(2000, 8000, 30)
bright = 0.01 * hz - 10
print(predict(fit(hz, bright), 5000.0))
`, [['float(predict(fit(np.linspace(2000,8000,30), 0.01*np.linspace(2000,8000,30)-10), 5000.0))', 40, 'At 5000 Hz the answer is 40.', 1e-3],
      ['float(predict(fit(np.linspace(100,200,9), np.linspace(0,8,9)), 125.0))', 2, 'Other ranges must work too.', 1e-3]],
    ['z is the standardised x. <code>predict</code> gets raw x, so it has to make its own z.'], { need: ['numpy'], setup: 'import numpy as np' }),
    quiz(`<p>A line is cheap to fit and can be read: each weight says what one unit of a feature does,
      with the others held still. It fails when the truth bends, and one wild point can drag it, because the miss is
      squared. Look at the <b>residuals</b> (the misses) plotted against the prediction: a shapeless cloud is good,
      a curve means the model is missing something.</p>`,
    'Residuals are negative for small predictions, positive in the middle and negative for large ones. What does that say?', [
      ['the truth bends and a straight line cannot follow', null],
      ['the learning rate was too high', 'A bad rate shows in the loss curve. A pattern in residuals is about the shape of the model.'],
      ['there is not enough data', 'More data would draw the same arch more clearly.'],
    ], 'An arch in the residuals is the part of the signal the model has no way to say. Add a feature such as x², or change model.'),
  ],
  outro: `<p>You solved a line exactly and then found it by walking. Everything bigger in this module is found by
    walking. Try a line first: if a network cannot beat it, keep the line.</p>`,
};

const HATS = `import numpy as np
rng = np.random.default_rng(7)
# two measurements of 200 hits: brightness, length (scaled)
y = np.repeat([0, 1], 100)
X = rng.normal(0, 1, (200, 2)) + np.where(y[:, None], 1.2, -1.2)
`;

const logistic = {
  id: 'logistic', title: 'yes or no', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'logistic regression: a line squashed into a probability, its loss, and its boundary',
  steps: [
    code(`<p>For a yes-or-no answer a line is awkward: it runs to minus and plus infinity. <b>Logistic regression</b>
      takes the line’s output z, called the <b>logit</b>, and squashes it into 0 to 1 with the <b>sigmoid</b>.</p>
      ${eq('p = 1 / (1 + e<sup>−z</sup>)', 'z = w · x + b')}
      <p>z = 0 gives one half; big positive z is nearly 1.</p>`,
    'Write <code>sigmoid</code> and <code>chance</code>, which works on many rows at once.',
    S`
import numpy as np

def sigmoid(z):
    ⟪return 1 / (1 + np.exp(-z))¦return z⟫

def chance(X, w, b):
    ⟪return sigmoid(X @ w + b)¦return X⟫
`, [['float(sigmoid(0.0))', 0.5], ['float(sigmoid(2.0))', 0.880797], ['chance(np.array([[1.,0.],[0.,1.]]), np.array([2.,-2.]), 0.0).tolist()', [0.880797, 0.119203]]],
    ['<code>np.exp(-z)</code> is e to the minus z, for every entry.'], { need: ['numpy'] }),
    code(`<p>How wrong is a probability? <b>Log loss</b>, also called <b>cross-entropy</b>, charges the minus log of the
      chance you gave to what really happened. Saying 0.99 and being right costs almost nothing. Saying 0.99 and being
      wrong costs a lot.</p>
      ${eq('loss = −mean( y ln p + (1 − y) ln(1 − p) )')}
      <p><code>ln 0</code> is minus infinity, so p is clipped a hair inside 0 and 1.</p>`,
    'Write <code>log_loss</code>.',
    S`
import numpy as np

def log_loss(p, y):
    p = np.clip(p, 1e-12, 1 - 1e-12)
    ⟪nll = -(y * np.log(p) + (1 - y) * np.log(1 - p))
    return float(nll.mean())¦return float(((p - y) ** 2).mean())⟫
`, [['log_loss(np.array([0.5, 0.5]), np.array([1, 0]))', Math.LN2], ['log_loss(np.array([0.99]), np.array([0]))', -Math.log(0.01)], ['log_loss(np.array([1.0]), np.array([1]))', 0]],
    ['For each row only one of the two terms is switched on, by y.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p>Here is something pleasant. The slope of the log loss with respect to the logit is just
      <code>p − y</code>. So the training step looks like the line’s, with p in place of the guess.</p>`,
    'Write the two slopes, then look at how many the trained model gets right.',
    S`
import numpy as np
from hats import X, y

def train(X, y, rate=0.5, steps=300):
    w, b = np.zeros(X.shape[1]), 0.0
    for _ in range(steps):
        p = 1 / (1 + np.exp(-(X @ w + b)))
        ⟪dw = X.T @ (p - y) / len(y)
        db = (p - y).mean()¦dw, db = w * 0, 0.0⟫
        w -= rate * dw
        b -= rate * db
    return w, b

w, b = train(X, y)
print(w, b, ((X @ w + b > 0) == y).mean())
`, [['float(((X @ train(X, y)[0] + train(X, y)[1] > 0) == y).mean())', v => v > 0.93 || `It gets ${v} right; more than 0.93 is within reach.`],
      ['train(np.array([[1.],[-1.]]), np.array([1,0]), 1.0, 1)[0].tolist()', [0.5], 'After one step from zero, p is 0.5 for both rows.']],
    ['<code>X.T @ (p - y)</code> gives one slope per feature; divide by the number of rows.'], { need: ['numpy'], files: { 'hats.py': HATS } }),
    quiz(`<p>The model says yes when p is above some threshold. At 0.5 that is where z = 0, and
      <code>w₁x₁ + w₂x₂ + b = 0</code> is a straight line: the <b>decision boundary</b>. With more features it is a flat
      sheet.</p>`,
    'Hats sit in a ring all around a cluster of kicks in your two features. What can logistic regression do?', [
      ['draw the ring if trained long enough', 'Its boundary is straight however long it trains.'],
      ['not separate them, unless you add a feature such as the distance from the middle', null],
      ['separate them with a threshold other than 0.5', 'Moving the threshold slides the straight line; it does not bend it.'],
    ], 'A new feature can make a ring into a line. Networks learn such features for you.'),
    code(`<p>More than two names? Give each class its own logit and share out probability with <b>softmax</b>: exponentiate
      and divide by the total. Subtracting the largest logit first changes nothing in the answer and stops
      <code>exp</code> from overflowing.</p>`,
    'This overflows on big logits. Make it safe.',
    S`
import numpy as np

def softmax(z):
    ⟪z = z - z.max()¦z = z * 1.0⟫
    e = np.exp(z)
    return e / e.sum()

print(softmax(np.array([2.0, 1.0, 0.0])))
`, [['softmax(np.array([2.,1.,0.])).tolist()', [0.665241, 0.244728, 0.090031]], ['softmax(np.array([1000.,1000.])).tolist()', [0.5, 0.5], 'exp(1000) is infinite.']],
    ['Take the largest logit away from all of them before <code>exp</code>.'], { need: ['numpy'], setup: 'import numpy as np' }),
  ],
  outro: `<p>Logistic regression is the classifier to try first, and the last layer of most networks is exactly this.
    It fails when the classes cannot be split by a flat cut in the features you gave it.</p>`,
};

export default [kinds, splits, line, logistic];
