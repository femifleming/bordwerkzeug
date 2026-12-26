// Chapter 2: trees and their crowds, counting mistakes, curves and calibration, overfitting.
import { S, eq, code, quiz } from './lib.js';

const TAKES = `import numpy as np
rng = np.random.default_rng(3)
# 300 takes: peak level (dB), noise floor (dB), seconds long
X = np.column_stack([rng.uniform(-20, 0, 300),
                     rng.uniform(-80, -30, 300),
                     rng.uniform(1, 60, 300)])
# a take is kept if it is quiet enough behind and not clipped
y = ((X[:, 0] < -2) & (X[:, 1] < -50)).astype(int)
flip = rng.random(300) < 0.05
y = np.where(flip, 1 - y, y)
`;

const trees = {
  id: 'trees', title: 'trees, forests, boosting', minutes: 32, bench: 'python', lang: 'python',
  chapter: 'honest scores', chapterNote: 'trees, mistakes, curves, overfitting',
  blurb: 'splits chosen by impurity, a tree grown by recursion, and two ways to add trees up',
  steps: [
    code(`<p>A <b>decision tree</b> asks yes-or-no questions (“is the noise floor below −50?”) until it reaches a leaf
      with an answer. A good question leaves each side less mixed. The usual measure of mixed is the <b>Gini
      impurity</b>: the chance that two draws from the pile disagree.</p>
      ${eq('gini = 1 − Σ p<sub>k</sub>²', 'p is the share of each class')}`,
    'Write <code>gini</code> for an array of 0s and 1s, and <code>cost</code> for a split: the two impurities weighted by the size of each side.',
    S`
import numpy as np

def gini(y):
    if len(y) == 0:
        return 0.0
    p = y.mean()
    ⟪return float(1 - p**2 - (1 - p)**2)¦return float(p)⟫

def cost(y, left):
    """left: a True/False array saying who goes left"""
    a, b = y[left], y[~left]
    ⟪return (len(a)*gini(a) + len(b)*gini(b)) / len(y)¦return gini(a) + gini(b)⟫
`, [['gini(np.array([0,1,0,1]))', 0.5], ['gini(np.array([1,1,1]))', 0], ['cost(np.array([0,0,0,1]), np.array([True,True,False,False]))', 0.25]],
    ['Weight each side by its count divided by all of them.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p>To find the best question, try every feature and every value it takes as a threshold, and keep the cheapest.
      To grow a tree, split, then do the same inside each side, until a pile is pure or you hit a maximum depth.</p>`,
    'Finish <code>best_split</code> and the two recursive calls in <code>grow</code>.',
    S`
import numpy as np
from takes import X, y

def gini(y):
    p = y.mean() if len(y) else 0
    return 2 * p * (1 - p)

def best_split(X, y):
    best = (gini(y), None, None)
    for f in range(X.shape[1]):
        for t in np.unique(X[:, f])[:-1]:
            left = X[:, f] <= t
            ⟪c = (left.sum()*gini(y[left])
                 + (~left).sum()*gini(y[~left])) / len(y)
            if c < best[0]:
                best = (c, f, t)¦pass⟫
    return best

def grow(X, y, depth):
    _, f, t = best_split(X, y)
    if depth == 0 or f is None:
        return int(y.mean() > 0.5)
    left = X[:, f] <= t
    ⟪return (f, t, grow(X[left], y[left], depth - 1),
            grow(X[~left], y[~left], depth - 1))¦return int(y.mean() > 0.5)⟫

def ask(tree, row):
    while isinstance(tree, tuple):
        f, t, lo, hi = tree
        tree = lo if row[f] <= t else hi
    return tree

tree = grow(X, y, 2)
print(tree)
print(np.mean([ask(tree, r) for r in X] == y))
`, [['best_split(np.array([[1.],[2.],[3.],[4.]]), np.array([0,0,1,1]))[2]', 2], ['float(np.mean([ask(grow(X,y,2), r) for r in X] == y))', v => v > 0.9 || `Depth 2 gets ${v}; above 0.9 is there to be had.`]],
    ['Same cost as the last step.', '<code>grow</code> returns <code>(feature, threshold, left tree, right tree)</code>.'], { need: ['numpy'], files: { 'takes.py': TAKES } }),
    quiz(`<p>A tree needs no standardising, takes mixed kinds of column and can be read aloud. A deep one also memorises
      noise, and a small change in the data can give a very different tree.</p>`,
    'Your tree scores 100% on training and 71% on validation. What would you try first?', [
      ['grow it deeper', 'It already fits the training set perfectly. Depth is what let it memorise.'],
      ['limit depth or ask for a minimum number of rows in a leaf', null],
      ['standardise the features', 'A tree only compares a value with a threshold, so scaling changes nothing.'],
    ], 'A big gap between train and validation is memorising. Make the model smaller, or average many.'),
    code(`<p>A <b>random forest</b> (Breiman, 2001) grows many deep trees, each on a random resample of the rows (drawn
      with replacement, called <b>bootstrap</b>) and looking at a random few features at each split. Their mistakes
      differ, so a vote cancels much of them. Making many models and averaging is called <b>bagging</b>.</p>`,
    'Write the two pieces: a bootstrap sample of row numbers, and the majority vote over a table of predictions (one row per tree).',
    S`
import numpy as np

def bootstrap(n, rng):
    ⟪return rng.integers(0, n, n)¦return np.arange(n)⟫

def vote(preds):
    """preds: (trees, rows) of 0 and 1"""
    ⟪return (preds.mean(0) > 0.5).astype(int)¦return preds[0]⟫
`, [['len(bootstrap(1000, np.random.default_rng(0)))', 1000], ['len(set(bootstrap(1000, np.random.default_rng(0)).tolist()))', v => (v > 550 && v < 720) || `${v} different rows out of 1000; drawing with replacement gives about 632.`],
      ['vote(np.array([[1,0,0],[1,1,0],[0,1,0]])).tolist()', [1, 1, 0]]],
    ['<code>rng.integers(0, n, n)</code> draws n row numbers, repeats allowed.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p><b>Boosting</b> builds small trees one after another, each fitted to what the ones before still get wrong,
      and adds a fraction of it. For squared error that is simply the residual (Friedman’s <b>gradient boosting</b>).
      A one-question tree is called a <b>stump</b>.</p>`,
    'Each round fits a stump to the residual. Write the two missing lines.',
    S`
import numpy as np
import show

def stump(x, r):
    best = None
    for t in x[:-1]:
        a, b = r[x <= t].mean(), r[x > t].mean()
        err = ((np.where(x <= t, a, b) - r) ** 2).sum()
        if best is None or err < best[0]:
            best = (err, t, a, b)
    _, t, a, b = best
    return np.where(x <= t, a, b)

def boost(x, y, rounds, rate=0.3):
    guess = np.full(len(y), y.mean())
    for _ in range(rounds):
        ⟪resid = y - guess
        guess = guess + rate * stump(x, resid)¦pass⟫
    return guess

x = np.linspace(0, 6, 60)
y = np.sin(x)
show.lines({"truth": (x, y), "1": (x, boost(x, y, 1)),
            "50": (x, boost(x, y, 50))})
`, [['float(((boost(x, y, 50) - y)**2).mean())', v => v < 0.01 || `After 50 rounds the error is ${v}; it should be under 0.01.`], ['float(((boost(x, y, 0) - y)**2).mean())', v => v > 0.3 || 'With no rounds the guess should still be the mean.']],
    ['The residual is truth minus the current guess. Add <code>rate</code> times the stump.'], { need: ['numpy'] }),
    quiz(`<p>For tables of mixed columns, boosted trees and forests are very strong, often ahead of neural networks. A forest
      is hard to get badly wrong. Boosting can score higher and needs care: rounds, rate and depth trade against each
      other, and too many rounds start fitting noise.</p>`,
    'A tree-based model learned prices between 5 and 30. Asked about a case where the truth is 60, what does it say?', [
      ['about 60, by following the trend', 'A tree has no slope to follow. Outside its thresholds it returns a leaf it already has.'],
      ['something within what it saw, around 30', null], ['it raises an error', 'It answers without complaint, which is the danger.'],
    ], 'Trees do not extrapolate. If the future will be outside the past, use a model with a slope, or predict a change.'),
  ],
  outro: `<p>A single tree explains itself; many trees together score better. Real libraries do the same with far
      better split finding than yours.</p>`,
};

const counting = {
  id: 'counting', title: 'counting mistakes', minutes: 26, bench: 'python', lang: 'python',
  blurb: 'the confusion matrix, precision, recall, F1, and choosing a threshold by cost',
  steps: [
    code(`<p>A detector listens for clipped takes. It can be right in two ways and wrong in two. A <b>true positive</b>
      is a clipped take it flagged. A <b>false positive</b> is a false alarm. A <b>false negative</b> is a clipped take
      it missed. A <b>true negative</b> is a clean take left alone. Together they are the <b>confusion matrix</b>.</p>`,
    'Return the four counts as <code>tp, fp, fn, tn</code>.',
    S`
import numpy as np

def confusion(y, said):
    ⟪tp = ((said == 1) & (y == 1)).sum()
    fp = ((said == 1) & (y == 0)).sum()
    fn = ((said == 0) & (y == 1)).sum()
    tn = ((said == 0) & (y == 0)).sum()¦tp = fp = fn = tn = 0⟫
    return int(tp), int(fp), int(fn), int(tn)
`, [['list(confusion(np.array([1,1,1,0,0,0,0]), np.array([1,0,0,1,0,0,0])))', [1, 1, 2, 3]]],
    ['Each count is one <code>&amp;</code> of two comparisons, then <code>.sum()</code>.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p><b>Precision</b>: of those I flagged, how many were real. <b>Recall</b>: of the real ones, how many I found.
      <b>Accuracy</b> is the share right overall, which flatters a detector when the thing is rare. <b>F1</b> is the
      harmonic mean of precision and recall, so it is low if either is low.</p>
      ${eq('precision = tp/(tp+fp) &nbsp; recall = tp/(tp+fn) &nbsp; F1 = 2PR/(P+R)')}
      <p>With nothing flagged, precision is 0/0. Here call it 0.</p>`,
    'Write <code>scores</code> returning accuracy, precision, recall and F1, with no crash on zeros.',
    S`
def ratio(a, b):
    ⟪return a / b if b else 0.0¦return a / b⟫

def scores(tp, fp, fn, tn):
    acc = ratio(tp + tn, tp + fp + fn + tn)
    ⟪p = ratio(tp, tp + fp)
    r = ratio(tp, tp + fn)
    f1 = ratio(2 * p * r, p + r)¦p = r = f1 = acc⟫
    return acc, p, r, f1

print(scores(0, 0, 5, 95))
`, [['list(scores(0, 0, 5, 95))', [0.95, 0, 0, 0], 'The detector that never flags: 95% accurate and useless.'], ['list(scores(8, 2, 8, 82))', [0.9, 0.8, 0.5, 8 / 13]]],
    ['<code>ratio</code> needs to answer 0 when the bottom is 0.']),
    quiz(`<p>Which mistake hurts is a fact about your situation, not about the model.</p>`,
    'A detector marks recordings to be deleted automatically as “silence”. Which do you care most about?', [
      ['precision: what it marks must really be silent', null],
      ['recall: catch every silent file', 'A missed silent file wastes a little space. A wrong deletion loses a recording.'],
      ['accuracy', 'It mixes both mistakes with equal weight, and they are not equal here.'],
    ], 'When acting on a positive is costly, ask for precision. When missing one is costly, ask for recall.'),
    code(`<p>Most classifiers give a score, and you choose the <b>threshold</b> above which it counts as yes. Lower it
      for more recall, raise it for more precision. If you can price the two mistakes, choose the threshold with the
      smallest total cost on the <b>validation</b> set.</p>`,
    'Return the threshold in <code>ts</code> with the lowest cost. A miss costs <code>miss</code>, a false alarm costs 1.',
    S`
import numpy as np
import show

def cost(y, p, t, miss):
    said = p >= t
    ⟪return float(((y == 1) & ~said).sum() * miss
                 + ((y == 0) & said).sum())¦return float((said != y).sum())⟫

def pick(y, p, miss):
    ts = np.linspace(0, 1, 101)
    ⟪return float(min(ts, key=lambda t: cost(y, p, t, miss)))¦return 0.5⟫

rng = np.random.default_rng(2)
y = (rng.random(500) < 0.2).astype(int)
p = np.clip(0.25 + 0.4*y + rng.normal(0, .15, 500), 0, 1)
ts = np.linspace(0, 1, 101)
show.plot(ts, [cost(y, p, t, 10) for t in ts], name="cost")
print(pick(y, p, 1), pick(y, p, 10))
`, [['cost(np.array([1,1,0]), np.array([.2,.9,.8]), 0.5, 10)', 11], ['pick(y, p, 10) < pick(y, p, 1)', true, 'Expensive misses should pull the threshold down.'],
      ['cost(y, p, pick(y, p, 10), 10) <= min(cost(y, p, t, 10) for t in ts)', true]],
    ['Count the misses and the false alarms separately, then price them.'], { need: ['numpy'] }),
    code(`<p>With more than two classes, compute these per class. The <b>macro</b> average gives each class one vote, so
      a rare class that fails is visible. Plain accuracy lets the common classes hide it.</p>`,
    'Write the macro average of recall.',
    S`
import numpy as np

def macro_recall(y, said):
    ⟪each = [(said[y == k] == k).mean()
            for k in np.unique(y)]
    return float(np.mean(each))¦return float((said == y).mean())⟫
`, [['macro_recall(np.array([0]*8+[1,2]), np.array([0]*10))', 1 / 3], ['macro_recall(np.array([0,0,1,1]), np.array([0,0,1,0]))', 0.75]],
    ['For each class k, look only at rows whose truth is k.'], { need: ['numpy'], setup: 'import numpy as np' }),
  ],
  outro: `<p>Say which mistake matters, then pick the number and the threshold to match. Always show the counts next
      to the ratios: a recall of 100% on three examples is three examples.</p>`,
};

const curves = {
  id: 'curves', title: 'curves and trust', minutes: 24, bench: 'python', lang: 'python',
  blurb: 'ROC and AUC, precision against recall, and whether 80% means 80%',
  steps: [
    code(`<p>Instead of one threshold, sweep them all. Plot the <b>true positive rate</b> (recall) against the <b>false
      positive rate</b> (share of negatives flagged). That is the <b>ROC curve</b>. Guessing at random gives the
      diagonal; a perfect score reaches the top left corner.</p>`,
    'Return the two lists for the thresholds given, from strictest to loosest.',
    S`
import numpy as np
import show

def roc(y, s):
    fpr, tpr = [0.0], [0.0]
    for t in np.sort(np.unique(s))[::-1]:
        said = s >= t
        ⟪tpr.append(float(said[y == 1].mean()))
        fpr.append(float(said[y == 0].mean()))¦pass⟫
    return fpr, tpr

rng = np.random.default_rng(5)
y = np.repeat([0, 1], 100)
s = rng.normal(y * 1.5, 1)
f, t = roc(y, s)
show.lines({"model": (f, t), "guessing": ([0, 1], [0, 1])})
`, [['list(roc(np.array([1,0,1,0]), np.array([.9,.8,.7,.1])))', [[0, 0, .5, .5, 1], [0, .5, .5, 1, 1]]]],
    ['<code>said[y == 1].mean()</code> is the share of real positives flagged.'], { need: ['numpy'] }),
    code(`<p>The area under it, <b>AUC</b>, has a plain meaning: take one positive and one negative at random; AUC is the
      chance the positive scored higher, counting a tie as half. 0.5 is guessing, 1 is a perfect ordering.</p>`,
    'Compute AUC straight from that meaning.',
    S`
import numpy as np

def auc(y, s):
    pos, neg = s[y == 1], s[y == 0]
    d = pos[:, None] - neg[None]
    ⟪return float((d > 0).mean() + 0.5 * (d == 0).mean())¦return 0.0⟫
`, [['auc(np.array([1,0,1,0]), np.array([.9,.8,.7,.1]))', 0.75], ['auc(np.array([1,0]), np.array([.5,.5]))', 0.5], ['auc(np.array([1,1,0]), np.array([30.,20.,10.]))', 1]],
    ['<code>d</code> holds every positive minus every negative.'], { need: ['numpy'], setup: 'import numpy as np' }),
    quiz(`<p>AUC only looks at the order of the scores. It says nothing about which threshold to use. When positives are
      very rare, a tiny false positive rate is still many false alarms, so also draw <b>precision against recall</b>.</p>`,
    'One in 10,000 seconds holds a bird call. A detector flags 1% of the other seconds by mistake and finds every call. About what is its precision?', [
      ['99%', 'That treats the 1% as a share of the flags. It is a share of the negatives.'],
      ['about 1%', null], ['50%', 'Count them: about 100 false flags for each real call.'],
    ], 'Per 10,000 seconds: 1 real call, about 100 false alarms. The ROC looks superb and the flags are nearly all wrong.'),
    code(`<p>A model is <b>calibrated</b> if, among the times it says 80%, it is right about 80% of the time. Check it by
      sorting predictions into bins and comparing the average prediction with the share that happened. The average gap,
      weighted by bin size, is the <b>expected calibration error</b>. It depends somewhat on the bins.</p>`,
    'Write the gap for equal-width bins.',
    S`
import numpy as np

def ece(y, p, bins=10):
    which = np.minimum((p * bins).astype(int), bins - 1)
    total = 0.0
    for k in range(bins):
        m = which == k
        if m.any():
            ⟪gap = abs(y[m].mean() - p[m].mean())
            total += m.mean() * gap¦total += 0⟫
    return float(total)
`, [['ece(np.array([1,1,1,0]), np.array([.75,.75,.75,.75]))', 0], ['ece(np.array([1,0,1,0]), np.array([.95,.95,.95,.95]))', 0.45], ['ece(np.array([0,0,1,1]), np.array([.15,.15,.85,.85]))', 0.15]],
    ['<code>m.mean()</code> is the share of all rows that fell in this bin.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p>Large networks tend to be overconfident (Guo and others, 2017). A simple repair is <b>temperature
      scaling</b>: divide every logit by one number T, chosen on validation data to give the lowest log loss. It moves
      confidence without changing the order, so AUC and the 0.5 decisions stay as they were.</p>`,
    'Pick the T from <code>Ts</code> with the lowest log loss.',
    S`
import numpy as np

def loss(y, z):
    return float(np.mean(np.logaddexp(0, z) - y * z))

def temperature(y, z):
    Ts = np.linspace(0.25, 8, 156)
    ⟪return float(min(Ts, key=lambda T: loss(y, z / T)))¦return 1.0⟫

rng = np.random.default_rng(6)
true = rng.normal(0, 1.5, 3000)
y = (rng.random(3000) < 1/(1 + np.exp(-true))).astype(int)
z = 4 * true          # a model four times too sure
print(temperature(y, z))
`, [['temperature(y, z)', v => (v > 3.4 && v < 4.6) || `You chose ${v}; the logits were stretched by about 4.`]],
    ['Divide z by T before taking the loss.'], { need: ['numpy'] }),
  ],
  outro: `<p>AUC judges the ordering and calibration judges the number itself. A model can pass one and fail
      the other.</p>`,
};

const WIG = `import numpy as np
rng = np.random.default_rng(11)
x = np.sort(rng.uniform(-1, 1, 30))
y = np.sin(3 * x) + rng.normal(0, 0.25, 30)
xv = np.linspace(-0.98, 0.98, 100)
yv = np.sin(3 * xv) + rng.normal(0, 0.25, 100)

def poly(x, degree):
    return np.vander(x, degree + 1)
`;

const overfit = {
  id: 'overfit', title: 'too good to be true', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'overfitting seen, held back with a penalty, and measured by cross-validation',
  steps: [
    code(`<p>Fit a polynomial to 30 noisy points. A low degree cannot bend enough: <b>underfitting</b>. A high degree
      threads through the noise: training error keeps falling while error on new points climbs. That is
      <b>overfitting</b>.</p>`,
    'Return <code>(train error, validation error)</code> as mean squared errors for a degree.',
    S`
import numpy as np
import show
from wiggle import x, y, xv, yv, poly

def errors(degree):
    w = np.linalg.lstsq(poly(x, degree), y, rcond=None)[0]
    def mse(x, y):
        ⟪guess = poly(x, degree) @ w
        return float(((guess - y) ** 2).mean())¦return 0.0⟫
    return mse(x, y), mse(xv, yv)

d = list(range(1, 16))
show.lines({"train": (d, [errors(k)[0] for k in d]),
            "validation": (d, [errors(k)[1] for k in d])})
`, [['errors(1)[0] > errors(5)[0] > 0.02', true], ['errors(15)[1] > errors(5)[1]', true, 'The very wiggly fit should be worse on new points.']],
    ['Predictions are <code>poly(x, degree) @ w</code>.'], { need: ['numpy'], files: { 'wiggle.py': WIG } }),
    code(`<p><b>Regularisation</b> makes wild answers expensive. <b>Ridge</b>, or L2, adds λ times the sum of squared
      weights to the loss, and there is still a formula. L1 adds the sizes instead and tends to set some weights to
      exactly zero. The constant term is normally left unpunished.</p>
      ${eq('w = (XᵀX + λI)⁻¹ Xᵀy')}`,
    'Write ridge with <code>np.linalg.solve</code>. The last column of X is the constant: do not penalise it.',
    S`
import numpy as np

def ridge(X, y, lam):
    I = np.eye(X.shape[1])
    ⟪I[-1, -1] = 0
    return np.linalg.solve(X.T @ X + lam * I, X.T @ y)¦return np.linalg.lstsq(X, y, rcond=None)[0]⟫
`, [['ridge(np.array([[1.,1.],[-1.,1.]]), np.array([7.,3.]), 0.0).tolist()', [2, 5]], ['ridge(np.array([[1.,1.],[-1.,1.]]), np.array([7.,3.]), 2.0).tolist()', [1, 5], 'The slope halves; the constant stays at 5.']],
    ['<code>I[-1, -1] = 0</code> before you solve.'], { need: ['numpy'], setup: 'import numpy as np' }),
    code(`<p>With little data one validation split is luck. <b>k-fold cross-validation</b> cuts the training data into k
      parts, trains k times with a different part held out each time, and averages the scores. The test set is still not
      touched.</p>`,
    'Finish <code>cross_validate</code>: each fold is validation once.',
    S`
import numpy as np
from wiggle import x, y, poly

def folds(n, k, seed=0):
    order = np.random.default_rng(seed).permutation(n)
    return np.array_split(order, k)

def cross_validate(degree, lam, k=5):
    X, scores = poly(x, degree), []
    I = np.eye(degree + 1)
    I[-1, -1] = 0
    for held in folds(len(x), k):
        ⟪rest = np.setdiff1d(np.arange(len(x)), held)¦rest = np.arange(len(x))⟫
        w = np.linalg.solve(
            X[rest].T @ X[rest] + lam * I,
            X[rest].T @ y[rest])
        ⟪on = held¦on = rest⟫
        scores.append(((X[on] @ w - y[on])**2).mean())
    return float(np.mean(scores))

for lam in [1e-6, 1e-3, 0.1, 10]:
    print(lam, cross_validate(15, lam))
`, [['cross_validate(15, 1e-3) < cross_validate(15, 100)', true, 'A huge penalty flattens the curve and should score badly.'], ['cross_validate(1, 0.0)', v => (v > 0.12 && v < 0.6) || `A straight line gave ${v}.`],
      ['cross_validate(15, 1e-9) > cross_validate(5, 1e-9)', true, 'Are you scoring on the held-out part?']],
    ['Train on every row that is not in <code>held</code>, score on <code>held</code>.'], { need: ['numpy'], files: { 'wiggle.py': WIG } }),
    quiz(`<p>Cross-validation obeys the leak rules. Standardising and choosing features happen inside each fold, and
      grouped data needs grouped folds.</p>`,
    'From 5000 columns of noise you pick the 20 that best match the labels on all rows, then cross-validate on those 20. The score?', [
      ['about chance, as noise should', 'It would be, if the picking had happened inside each fold.'],
      ['far above chance, falsely', null], ['below chance', 'The columns were chosen to agree with the labels, so it is pushed upwards.'],
    ], 'The held-out rows helped choose the columns. Every choice made from labels belongs inside the fold.'),
    quiz(`<p>Other brakes: more data (the best one), a smaller model, and stopping training when validation stops
      improving (<b>early stopping</b>).</p>`,
    'Training and validation error are both high and close together. What helps?', [
      ['a stronger penalty', 'The model is already too stiff. A penalty stiffens it further.'],
      ['a more flexible model or better features', null], ['more of the same data', 'With no gap between the two, more rows of the same kind change little.'],
    ], 'Close and high is underfitting. A gap is overfitting. Read the two numbers together.'),
  ],
  outro: `<p>Always look at two numbers, training and held-out. Their sizes and the gap between them tell you which
      way to move.</p>`,
};

export default [trees, counting, curves, overfit];
