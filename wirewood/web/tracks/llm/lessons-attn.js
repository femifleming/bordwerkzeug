// Chapter 2: attention, the transformer block, a tiny GPT, and BERT against GPT.
import { S, eq } from '../maths/lib.js';
import { st, quiz, lesson, TORCH, NP } from './kit.js';

const SOFT = S`
import numpy as np
def softmax(z):
    z = z - z.max(-1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(-1, keepdims=True)
`;

const attention = lesson('llm-attention', 'attention by hand', 28, 'queries, keys and values in a few lines of numpy', [
  st(`<p>A token’s vector should depend on the tokens around it. <b>Attention</b> lets each position choose where to look.
    Every position makes two new vectors: a <b>query</b>, what I am looking for, and a <b>key</b>, what I offer.</p>
    <p>The score between a query and a key is their dot product. A softmax turns one position’s scores into shares that add to 1.</p>`,
  'Given one query <code>q</code> and the keys <code>K</code> (one row each), return the shares.',
  SOFT + S`
def shares(q, K):
    return ⟪softmax(K @ q)¦K @ q⟫

K = np.array([[1., 0], [0, 1], [1, 1]])
print(shares(np.array([2., 0]), K).round(3))
`, [['float(shares(np.array([2., 0]), K).sum())', 1, 'Shares add up to 1.'], ['int(shares(np.array([0., 3]), K).argmax()) in (1, 2)', true], ['float(shares(np.array([2., 0]), K)[1])', 1 / (1 + 2 * Math.exp(2)), 'One dot product per key, then softmax.']],
  ['<code>K @ q</code> is every dot product at once.']),
  st(`<p>Each position also makes a <b>value</b>: what it hands over when looked at. The result for a query is the values mixed
    in the proportions of the shares. With all queries stacked in Q it is one line of matrix work.</p>
    ${eq('Attention(Q, K, V) = softmax( Q Kᵀ / √d ) V', 'd is how long a key is')}`,
  'Write the whole of <code>attention</code>. Return the mixed values and the table of shares.',
  SOFT + S`
def attention(Q, K, V):
    ⟪d = K.shape[-1]
    W = softmax(Q @ K.swapaxes(-1, -2) / np.sqrt(d))
    return W @ V, W¦return V, Q⟫

rng = np.random.default_rng(0)
Q, K, V = rng.normal(size=(3, 5, 4))
out, W = attention(Q, K, V)
import show
show.matrix(W.round(2), title="who looks at whom")
`, [['attention(Q, K, V)[1].shape', [5, 5]], ['np.allclose(attention(Q, K, V)[1], softmax(Q @ K.T / 2))', true, 'Divide the scores by √d before the softmax. d is 4 here.'], ['np.allclose(attention(Q, K, V)[0], softmax(Q @ K.T / 2) @ V)', true, 'The output is W @ V.']],
  ['<code>Q @ K.swapaxes(-1, -2)</code> gives all the scores.', 'Rows of W are queries, columns are keys.']),
  st(`<p>Why divide by √d? A dot product of two random vectors of length d adds up d terms, so its typical size grows like √d.
    A softmax of large scores puts nearly everything on one winner, and then its slope is almost zero: nothing learns.</p>`,
  'Measure it. For each d, take the standard deviation of 4000 dot products, raw and then scaled.',
  S`
import numpy as np
rng = np.random.default_rng(1)

def spread(d, scaled):
    q, k = rng.standard_normal((2, 4000, d))
    dots = (q * k).sum(1)
    if scaled:
        dots = ⟪dots / np.sqrt(d)¦dots / d⟫
    return float(dots.std())

for d in (4, 64, 1024):
    raw, small = spread(d, False), spread(d, True)
    print(d, round(raw, 2), round(small, 2))
`, [['0.9 < spread(512, True) < 1.1', true, 'The scaled spread should stay near 1 whatever d is.'], ['0.9 < spread(16, True) < 1.1', true]],
  ['The raw column grows like √d, so divide by that.']),
  quiz(`<p>Q, K and V all come from the same token vectors, through three different learned matrices.</p>`,
    'Why not compare the token vectors with each other directly?',
    [['What a token searches for and what it offers differ: an adjective may look for a noun, which does not look for itself.'],
      ['Three matrices make it faster.', 'They cost extra work. They buy freedom in what gets matched.'],
      ['The dot product needs different shapes.', 'A dot product needs equal lengths. The matrices change what the numbers mean.']],
    'With one matrix for both, the score table would be symmetric and every token would attend strongly to itself.'),
], { chapter: 'attention', chapterNote: 'the transformer, part by part, then trained' });

const mask = lesson('llm-mask', 'no peeking, many heads', 26, 'the causal mask and multi-head attention', [
  st(`<p>A model that predicts the next token must not see it. In training, every position of a text is a question at once, so
    position 3 has to be blind to positions 4 and later. The <b>causal mask</b> sets those scores to minus infinity
    <b>before</b> the softmax, which turns them into shares of exactly 0.</p>`,
  'This masks in the wrong place, and the rows no longer add to 1. Fix it.',
  SOFT + S`
def masked_shares(scores):
    T = len(scores)
    future = np.triu(np.ones((T, T), bool), k=1)
    ⟪return softmax(np.where(future, -np.inf, scores))¦return np.where(future, 0, softmax(scores))⟫

W = masked_shares(np.zeros((4, 4)))
print(W.round(2))
`, [['np.allclose(masked_shares(np.zeros((4, 4))).sum(1), 1)', true, 'Every row must add up to 1.'], ['float(masked_shares(np.ones((5, 5)))[1, 3])', 0, 'The future gets no share.'], ['float(masked_shares(np.ones((5, 5)))[3, 1])', 0.25]],
  ['<code>np.where(future, -np.inf, scores)</code>, and only then softmax.']),
  st(`<p>The test that catches leaks in any language model: change a later token and check that the earlier outputs stay
    exactly the same.</p>`,
  'Write <code>leaks(f)</code>: <code>f</code> takes T rows and returns T rows. Return True if changing only the last input row changes any earlier output row.',
  S`
import numpy as np

def leaks(f, T=6, d=3):
    x = np.random.default_rng(0).normal(size=(T, d))
    y = x.copy()
    y[-1] += 1
    ⟪return not np.allclose(f(x)[:-1], f(y)[:-1])¦return False⟫

count = lambda x: np.arange(1, len(x) + 1)[:, None]
running_mean = lambda x: np.cumsum(x, 0) / count(x)
whole_mean = lambda x: x - x.mean(0)
print(leaks(running_mean), leaks(whole_mean))
`, [['leaks(running_mean)', false], ['leaks(whole_mean)', true, 'Subtracting the mean of the whole sequence lets the end reach the start.'], ['leaks(lambda x: x[::-1])', true]],
  ['Compare <code>f(x)</code> and <code>f(y)</code> without their last row.']),
  st(`<p>One attention gives each position a single way of looking. <b>Multi-head</b> attention cuts the d numbers into h
    pieces and runs attention on each separately: one head may follow the previous letter, another the start of the sentence.</p>`,
  'Turn <code>(T, d)</code> into <code>(h, T, d // h)</code>: head 0 gets the first d // h columns of every position.',
  S`
import numpy as np

def split(x, h):
    T, d = x.shape
    return ⟪x.reshape(T, h, d // h).swapaxes(0, 1)¦x.reshape(h, T, d // h)⟫

x = np.arange(12).reshape(3, 4)     # 3 positions, d = 4
print(split(x, 2))
`, [['split(x, 2)[0].tolist()', [[0, 1], [4, 5], [8, 9]], 'Reshape alone deals the numbers out in the wrong order. Split the last axis, then move it forward.'], ['split(x, 2)[1].tolist()', [[2, 3], [6, 7], [10, 11]]]],
  ['First <code>(T, h, d // h)</code>, then swap the first two axes.']),
  quiz(`<p>The table of scores has one cell for every pair of positions.</p>`,
    'You double the length of the text given to attention. What happens to that table?',
    [['It grows four times.'], ['It doubles.', 'Both sides of the table double.'], ['It stays, only the heads grow.', 'Heads are fixed when the model is built. The table is T by T.']],
    'This square is why long contexts are costly, and why the last chapter spends a lesson on them.'),
]);

const block = lesson('llm-block', 'the transformer block', 26, 'residuals, layer norm and the little network after attention', [
  st(`<p>Stack many layers and the numbers drift: huge here, tiny there. <b>Layer norm</b> takes one position’s vector,
    subtracts its mean and divides by its standard deviation, then applies a learned gain and shift.</p>`,
  'Normalise along the last axis. <code>eps</code> saves you from dividing by zero.',
  S`
import numpy as np

def layer_norm(x, gain=1.0, shift=0.0, eps=1e-5):
    ⟪mean = x.mean(-1, keepdims=True)
    var = x.var(-1, keepdims=True)
    return gain * (x - mean) / np.sqrt(var + eps) + shift¦return (x - x.mean()) / x.std()⟫

x = np.array([[1., 2, 3], [100, 200, 300]])
print(layer_norm(x).round(3))
`, [['np.allclose(layer_norm(x)[0], layer_norm(x)[1], atol=1e-3)', true, 'Each row is normalised by itself, so these two come out alike.'], ['float(abs(layer_norm(x, 2.0, 5.0).mean() - 5))', 0, 'Apply gain and shift.'], ['float(layer_norm(np.zeros((1, 3))).sum())', 0]],
  ['<code>axis=-1, keepdims=True</code> for both the mean and the variance.']),
  st(`<p>A block has two halves. Attention <b>moves</b> information between positions. Then a small two-layer network, the
    <b>MLP</b>, works on each position alone. Each half is wrapped the same way: normalise, do the work, and <b>add the result
    to what came in</b>. That addition is the <b>residual connection</b>.</p>
    ${eq('x ← x + attention(norm(x)) ;  x ← x + mlp(norm(x))')}`,
  'Write <code>block</code>, with <code>attend</code>, <code>mlp</code> and <code>norm</code> passed in.',
  S`
import numpy as np

def block(x, attend, mlp, norm):
    ⟪x = x + attend(norm(x))
    return x + mlp(norm(x))¦return mlp(attend(x))⟫

nothing = lambda a: np.zeros_like(a)
same = lambda a: a
x = np.array([[1., 2]])
print(block(x, nothing, nothing, same))
`, [['block(x, nothing, nothing, same).tolist()', [[1, 2]], 'If both halves output zero, the input must pass through untouched.'], ['block(x, same, nothing, same).tolist()', [[2, 4]]], ['block(x, nothing, same, lambda a: a * 10).tolist()', [[11, 22]], 'Norm goes inside each branch, never on the path that is added to.']],
  ['Two lines, each of the form <code>x = x + something(norm(x))</code>.']),
  st(`<p>Why residuals? Backprop multiplies slopes layer after layer. Say each layer’s own slope is small, 0.5. Without the
    addition, twenty layers leave 0.5²⁰. With it, each layer’s slope is 1 + something, and the straight path always carries
    the signal back.</p>`,
  'A layer is f(x) = w·tanh(x). Return the slope of the whole stack with respect to its input, with and without residuals.',
  S`
import numpy as np

def stack_slope(x, w, depth, residual):
    slope = 1.0
    for _ in range(depth):
        here = w * (1 - np.tanh(x) ** 2)       # slope of f
        step = w * np.tanh(x)
        if residual:
            x, slope = x + step, slope * ⟪(1 + here)¦here⟫
        else:
            x, slope = step, slope * here
    return float(slope)

print(stack_slope(0.5, 0.5, 20, False))
print(stack_slope(0.5, 0.5, 20, True))
`, [['stack_slope(0.5, 0.5, 20, False) < 1e-5', true], ['stack_slope(0.5, 0.5, 20, True) >= 1', true, 'The slope of x + f(x) is not the slope of f.']],
  ['d/dx of x + f(x) is 1 + f′(x).']),
  quiz(`<p>Take the MLP out and keep only attention layers.</p>`,
    'What is lost?',
    [['Work on each position: attention mostly averages values, and the MLP holds most of the weights that transform them.'],
      ['The ability to see other positions.', 'That is attention’s job. The MLP never looks sideways.'],
      ['Nothing but speed.', 'The MLP is usually about two thirds of a block’s weights.']],
    'Its hidden layer is often four times as wide as d.'),
]);

const gpt = lesson('llm-tinygpt', 'train a tiny GPT', 30, 'the whole model in PyTorch, on a page of text', [
  st(`<p>All the parts are now yours. <code>tiny.py</code> (open it above) puts them together: token embeddings, position
    embeddings, two blocks, and a last layer that gives one score per character. A <b>GPT</b> is this, scaled up.</p>
    <p>A training example is a slice of text. The target is <b>the same slice moved one character on</b>, so every position
    asks “what comes next?”.</p>`,
  'Write <code>make_batch</code>. <code>data</code> holds the character ids of the text.',
  S`
import torch
from tiny import *
data = torch.tensor(encode(text))

def make_batch(data, starts, size):
    x = torch.stack([data[s:s + size] for s in starts])
    y = torch.stack(
        [⟪data[s + 1:s + size + 1]¦data[s:s + size]⟫
         for s in starts])
    return x, y

x, y = make_batch(data, [0, 50], 12)
print(repr(decode(x[0])), "->", repr(decode(y[0])))
`, [['bool((make_batch(data, [3], 8)[1][0] == data[4:12]).all())', true, 'The target starts one character later than the input.'], ['list(make_batch(data, [0, 9], 8)[0].shape)', [2, 8]]],
  ['Same length, start <code>s + 1</code>.'], TORCH),
  st(`<p>Before training, a model knows nothing and should give every character about the same probability. Its loss is then
    near <code>ln V</code>. Checking this catches many mistakes before you spend an hour on them.</p>`,
  'Set <code>expected</code> to the loss a know-nothing model has over V characters, and compare.',
  S`
import math
from tiny import *
torch.manual_seed(0)
model = GPT()
x, y = batches(text)

expected = ⟪math.log(V)¦V⟫
print("expected", expected)
print("measured", loss_of(model, x, y).item())
print(sum(p.numel() for p in model.parameters()), "weights")
`, [['abs(expected - math.log(V)) < 1e-9', true, 'Loss is −ln p, and p is one in V.'], ['abs(loss_of(model, x, y).item() - expected) < 0.8', true]],
  ['−ln(1 / V) = ln V.'], TORCH),
  st(`<p>The training loop is the one you know: batch, loss, zero the gradients, backward, step. <code>AdamW</code> is Adam with
    weight decay done properly.</p>`,
  'Fill in the three lines that learn. The loss should fall from above 3 to well under 2.',
  S`
from tiny import *
torch.manual_seed(0)
model = GPT()
opt = torch.optim.AdamW(model.parameters(), lr=1e-2)
losses = []
for step in range(120):
    x, y = batches(text)
    loss = loss_of(model, x, y)
    ⟪opt.zero_grad()
    loss.backward()
    opt.step()¦pass⟫
    losses.append(loss.item())

import show
show.plot(losses, name="loss")
print(write(model, "the ", 80))
`, [['losses[-1] < 2.0', true, 'The loss did not move. Which three calls change the weights?'], ['len(losses)', 120]],
  ['<code>zero_grad</code>, <code>backward</code>, <code>step</code>.'], TORCH),
  quiz(`<p>This model has tens of thousands of weights and a few hundred characters of new information per page. Its training
    loss can go very low.</p>`,
    'What does a very low training loss on this text show?',
    [['That it can recite the text. Whether it learned anything general needs text it never saw.'],
      ['That it understands rain.', 'It has seen a handful of sentences about rain and may simply repeat them.'],
      ['That the model is too small.', 'The opposite: it has room to memorise.']],
    'This is <b>overfitting</b>. A tiny model on a tiny text is a fine way to see the machinery, and a poor judge of quality.'),
]);

const bert = lesson('llm-bert', 'BERT-style and GPT-style', 22, 'two ways to make a transformer learn from plain text', [
  st(`<p><b>GPT</b> (2018 onwards) reads left to right with a causal mask and predicts the next token. <b>BERT</b> (2018) uses no
    causal mask: every position sees both sides. It learns by having some tokens hidden and guessing them.</p>
    <p>BERT’s paper picks 15% of positions. Of those, 80% are replaced by a <code>[MASK]</code> token, 10% by a random token, and
    10% are left as they were.</p>`,
  'Make the inputs. <code>pick</code> and <code>how</code> are random numbers between 0 and 1, one per position.',
  S`
import numpy as np
MASK, V = 0, 30
rng = np.random.default_rng(0)

def corrupt(ids, pick, how, random_ids):
    x = ids.copy()
    chosen = pick < 0.15
    ⟪x[chosen & (how < 0.8)] = MASK
    swap = chosen & (how >= 0.8) & (how < 0.9)
    x[swap] = random_ids[swap]¦x[chosen] = MASK⟫
    return x, chosen

n = 20000
ids = rng.integers(1, V, n)
x, chosen = corrupt(ids, rng.random(n), rng.random(n),
                    rng.integers(1, V, n))
print(chosen.mean(), (x[chosen] == MASK).mean())
`, [['bool(0.77 < (x[chosen] == MASK).mean() < 0.83)', true, 'About 80% of the chosen positions should show MASK.'], ['bool(0.08 < (x[chosen] == ids[chosen]).mean() < 0.16)', true, 'About one in ten stays as it was.'], ['bool((x[~chosen] == ids[~chosen]).all())', true]],
  ['Use <code>how</code> to split the chosen positions into three groups.']),
  st(`<p>The loss counts <b>only the chosen positions</b>, including the ones left unchanged. Otherwise the model would score
    well by copying. PyTorch skips any target equal to <code>-100</code>.</p>`,
  'Write the targets: the true id where chosen, -100 everywhere else.',
  S`
import numpy as np

def targets(ids, chosen):
    return ⟪np.where(chosen, ids, -100)¦ids⟫

ids = np.array([5, 9, 2, 7])
chosen = np.array([False, True, False, True])
print(targets(ids, chosen))
`, [['targets(ids, chosen).tolist()', [-100, 9, -100, 7]]],
  ['<code>np.where(condition, this, otherwise)</code>.']),
  st(`<p>The difference between the two families is one mask. Watch what the first position can see in each.</p>`,
  'Set the flag in each model so that <code>gpt_like</code> is blind to the future and <code>bert_like</code> is not.',
  S`
import torch
import torch.nn.functional as F
torch.manual_seed(0)
x = torch.randn(1, 5, 8)

def attend(x, causal):
    return F.scaled_dot_product_attention(
        x, x, x, is_causal=causal)

gpt_like = lambda x: attend(x, ⟪True¦False⟫)
bert_like = lambda x: attend(x, False)

y = x.clone()
y[0, -1] += 3
for f in (gpt_like, bert_like):
    print((f(x)[0, 0] - f(y)[0, 0]).abs().max().item())
`, [['bool(torch.allclose(gpt_like(x)[0, 0], gpt_like(y)[0, 0]))', true, 'The first position of a GPT must not notice the last one.'], ['bool(torch.allclose(bert_like(x)[0, 0], bert_like(y)[0, 0]))', false]],
  ['<code>is_causal=True</code> is the whole difference.'], TORCH),
  quiz(`<p>You are building two tools for a sound archive: one tags each catalogue note as “music” or “weather”, the other
    drafts a description from a few keywords.</p>`,
    'Which style suits which?',
    [['A BERT-style encoder for tagging, a GPT-style model for drafting.'],
      ['A BERT-style one for drafting, since it sees both sides.', 'While writing there is no right side yet. It was not trained to extend text.'],
      ['Neither can tag.', 'Both can. An encoder is small, cheap and good at reading a whole text to label it.']],
    'Large chat models are GPT-style (<b>decoder-only</b>). Encoders remain common for search, tagging and embeddings.'),
]);

export default [attention, mask, block, gpt, bert];
