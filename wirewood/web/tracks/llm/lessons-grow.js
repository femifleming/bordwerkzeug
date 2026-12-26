// Chapter 3: growing up. Scaling laws, fine-tuning with LoRA, and learning from preferences.
import { S, eq } from '../maths/lib.js';
import { st, quiz, lesson, TORCH, NP } from './kit.js';

const scaling = lesson('llm-scaling', 'how big, how much text', 28, 'pretraining and the scaling laws of Kaplan and Chinchilla', [
  st(`<p><b>Pretraining</b> is what you just did at a vastly larger size: predict the next token over a very large pile of text.
    It is the expensive part, so people wanted to know the result before paying. In 2020 Kaplan and colleagues found that loss
    falls as a <b>power law</b> in model size N, when data is plentiful.</p>
    ${eq('L(N) = (N<sub>c</sub> / N)<sup>α</sup>', 'α = 0.076, N_c = 8.8 × 10¹³, loss in nats per token')}
    <p>These constants are fitted to their data and tokenizer. They are not laws of nature.</p>`,
  'Write the law, then see what ten times more weights buys.',
  S`
def loss_of_size(N, alpha=0.076, Nc=8.8e13):
    return ⟪(Nc / N) ** alpha¦Nc / N * alpha⟫

for N in (1e8, 1e9, 1e10, 1e11):
    print(f"{N:.0e}  loss {loss_of_size(N):.2f}")
ratio = loss_of_size(1e10) / loss_of_size(1e9)
print("ratio for 10x:", ratio)
`, [['loss_of_size(8.8e13)', 1, 'At N = Nc the law gives 1.'], ['loss_of_size(1e10) / loss_of_size(1e9)', Math.pow(10, -0.076), 'The exponent belongs on the whole fraction.']],
  ['<code>**</code> is “to the power of”.']),
  st(`<p>A power law never says stop, and it never pays much: every tenfold step takes off the same <i>fraction</i>. In 2022
    Hoffmann and colleagues (the <b>Chinchilla</b> paper) fitted size and data together, with a floor E that no amount of either
    removes.</p>
    ${eq('L(N, D) = E + A / N<sup>α</sup> + B / D<sup>β</sup>', 'N weights, D training tokens')}`,
  'Write it, with the constants given.',
  S`
def chinchilla(N, D, E=1.6934, A=406.4, B=410.7,
               a=0.3392, b=0.2849):
    return ⟪E + A / N ** a + B / D ** b¦E + A / N + B / D⟫

print(chinchilla(70e9, 1.4e12))     # Chinchilla itself
print(chinchilla(280e9, 300e9))  # Gopher, earlier
`, [['chinchilla(70e9, 1.4e12) < chinchilla(280e9, 300e9)', true, 'The smaller model on more text should win.'], ['abs(chinchilla(1e40, 1e40) - 1.6934) < 0.001', true], ['abs(chinchilla(1e9, 1e10) - (1.6934 + 406.4 / 1e9 ** .3392 + 410.7 / 1e10 ** .2849)) < 1e-9', true]],
  ['Raise N to a and D to b before dividing.']),
  st(`<p>Training costs about <b>C = 6ND</b> floating point operations. So for a fixed budget, a bigger model means fewer
    tokens. Somewhere between a huge model that read little and a tiny one that read everything lies the best split.</p>
    <p>Kaplan’s answer put most new compute into size, N ∝ C<sup>0.73</sup>. Chinchilla’s is that size and data should grow
    about equally.</p>`,
  'Try every N in <code>sizes</code>, give each the D it can afford, and return the best <code>(N, D)</code>.',
  S`
import numpy as np

def loss(N, D):
    return (1.6934 + 406.4 / N ** 0.3392
            + 410.7 / D ** 0.2849)

def best_split(C):
    sizes = np.logspace(7, 13, 3000)
    ⟪Ds = C / (6 * sizes)
    i = np.argmin(loss(sizes, Ds))
    return float(sizes[i]), float(Ds[i])¦return 1e9, C / 6e9⟫

for C in (1e21, 1e23, 1e25):
    N, D = best_split(C)
    print(f"C={C:.0e} N={N:.2g} D={D:.2g}",
          f"D/N={D / N:.0f}")
`, [['(lambda N, D: abs(6 * N * D / 1e23 - 1) < 1e-6)(*best_split(1e23))', true, 'The pair must spend exactly the budget.'], ['(lambda N: loss(N, 1e23 / (6 * N)) <= min(loss(N * 1.05, 1e23 / (6.3 * N)), loss(N * .95, 1e23 / (5.7 * N))))(best_split(1e23)[0])', true, 'A slightly bigger or smaller model should not do better.'], ['best_split(1e25)[0] > best_split(1e23)[0]', true]],
  ['D = C / (6 N) for every size at once, then <code>np.argmin</code>.']),
  st(`<p>The paper is remembered for “about <b>20 tokens per weight</b>”: Chinchilla has 70 billion weights and saw 1.4 trillion
    tokens. Yet the printed formula does not say 20. In 2024 Besiroglu and colleagues refitted the paper’s data and got other
    constants. Compare both.</p>`,
  'Run it, then set <code>agrees</code> to the name of the fit whose best split at 70 billion weights is near 20 tokens per weight.',
  S`
import numpy as np
fits = {"printed": (406.4, 410.7, 0.3392, 0.2849),
        "refit": (482.01, 2085.43, 0.3478, 0.3658)}

def tokens_per_weight(A, B, a, b, N=70e9):
    # at the best split: a A / N^a = b B / D^b
    D = (b * B / (a * A / N ** a)) ** (1 / b)
    return float(D / N)

for name, f in fits.items():
    print(name, round(tokens_per_weight(*f)))

agrees = ⟪"refit"¦""⟫
`, [['agrees', 'refit', 'Read the two printed numbers.']],
  ['One gives about 66, the other about 18.']),
  quiz(`<p>A model that people use millions of times costs compute on every answer, as well as once in training.</p>`,
    'Why might a team train a small model on far more than 20 tokens per weight?',
    [['It costs more to train for the same loss, and is cheaper every time it runs afterwards.'],
      ['The law says small models learn faster.', 'The law says this is not the cheapest way to reach a loss in training. It says nothing about running costs.'],
      ['More tokens make the weights smaller.', 'The number of weights is fixed by the architecture.']],
    '“Compute-optimal” means optimal for training compute only. Many open models are trained far past it.'),
], { chapter: 'growing up', chapterNote: 'scale, fine-tuning and preferences' });

const LIN = S`
import torch
import torch.nn as nn
torch.manual_seed(0)
`;

const lora = lesson('llm-lora', 'teaching it: SFT and LoRA', 28, 'supervised fine-tuning, LoRA written by hand, QLoRA', [
  st(`<p>A pretrained model continues text. It does not answer. <b>Supervised fine-tuning</b> (SFT) trains it further on examples
    of the behaviour wanted, same loss, far less data.</p>
    <p>Updating every weight of a large model needs a lot of memory. <b>LoRA</b> (Hu and colleagues, 2021) freezes a weight
    matrix W and learns a small correction made of two thin matrices: B of shape (out, r) and A of shape (r, in), with r small.</p>
    ${eq('y = W x + (alpha / r) · B (A x)')}
    <p>B starts at zero, so at first the layer behaves exactly as before.</p>`,
  'Write the <code>forward</code> of <code>LoRA</code>.',
  LIN + S`
class LoRA(nn.Module):
    def __init__(self, base, r=4, alpha=4):
        super().__init__()
        self.base = base
        for p in base.parameters():
            p.requires_grad = False
        self.A = nn.Parameter(
            torch.randn(r, base.in_features) * 0.01)
        self.B = nn.Parameter(
            torch.zeros(base.out_features, r))
        self.scale = alpha / r

    def forward(self, x):
        ⟪extra = x @ self.A.T @ self.B.T
        return self.base(x) + self.scale * extra¦return self.base(x)⟫

layer = LoRA(nn.Linear(6, 5))
x = torch.randn(3, 6)
print(layer(x).shape)
`, [['torch.allclose(layer(x), layer.base(x))', true, 'With B at zero nothing should change.'], ['(layer.B.data.fill_(1), torch.allclose(layer(x), layer.base(x) + x @ layer.A.T @ layer.B.T))[1]', true, 'Once B is not zero, the correction must show: scale × B (A x).']],
  ['Rows of x are examples, so A x is written <code>x @ self.A.T</code>.'], TORCH),
  st(`<p>Count what is saved. A layer of 4096 by 4096 holds about 17 million weights.</p>`,
  'Return the number of weights LoRA trains for a layer, ignoring any bias.',
  S`
def lora_weights(n_in, n_out, r):
    return ⟪r * n_in + n_out * r¦n_in * n_out⟫

full = 4096 * 4096
for r in (4, 8, 64):
    n = lora_weights(4096, 4096, r)
    print(r, n, f"{n / full:.2%}")
`, [['lora_weights(10, 20, 2)', 60], ['lora_weights(4096, 4096, 8)', 65536]],
  ['A is r by n_in, B is n_out by r.']),
  st(`<p>After training, the correction can be added into W once. The merged layer computes the same thing with no extra cost,
    and no sign that LoRA was there.</p>`,
  'Return the merged weight matrix.',
  S`
import numpy as np
rng = np.random.default_rng(0)
W = rng.normal(size=(5, 6))
A, B = rng.normal(size=(2, 6)), rng.normal(size=(5, 2))

def merge(W, A, B, alpha, r):
    return ⟪W + (alpha / r) * B @ A¦W + B @ A⟫

x = rng.normal(size=6)
print(merge(W, A, B, 8, 2) @ x)
`, [['np.allclose(merge(W, A, B, 8, 2) @ x, W @ x + 4 * B @ (A @ x))', true, 'The scale alpha / r is part of the correction.'], ['np.allclose(merge(W, A, B, 2, 2), W + B @ A)', true]],
  ['<code>(alpha / r) * B @ A</code> has the same shape as W.']),
  st(`<p><b>QLoRA</b> (Dettmers and colleagues, 2023) also shrinks the frozen part: the base weights are stored in 4 bits and
    unpacked as they are used, while the LoRA matrices stay at higher precision. Their paper reports fine-tuning a 65 billion
    weight model on one 48 GB GPU.</p>
    <p>Their 4-bit format, NF4, spaces its 16 levels to suit bell-shaped weights. Yours here is the simpler <b>uniform</b> one:
    16 evenly spaced levels.</p>`,
  'Snap every weight to the nearest of 16 even levels between the smallest and largest.',
  S`
import numpy as np
w = np.random.default_rng(0).normal(0, 0.02, 10000)

def quantise(w, bits=4):
    lo, hi = w.min(), w.max()
    step = (hi - lo) / (2 ** bits - 1)
    codes = ⟪np.round((w - lo) / step)¦w⟫
    return lo + codes * step

q = quantise(w)
print(len(np.unique(q)), "levels")
print("typical error", np.abs(q - w).mean())
`, [['len(np.unique(quantise(w)))', 16, 'Each code must be a whole number from 0 to 15.'], ['bool(np.abs(quantise(w) - w).max() <= (w.max() - w.min()) / 30 + 1e-9)', true], ['len(np.unique(quantise(w, 2)))', 4]],
  ['Distance from lo, measured in steps, rounded.']),
  quiz(`<p>You want a model to answer questions about your own field log, which changes every week.</p>`,
    'Is fine-tuning the first thing to try?',
    [['No. Put the relevant entries into the prompt, or search for them first. Fine-tune for behaviour and style.'],
      ['Yes, so it remembers the entries.', 'Fine-tuning stores facts unreliably, and you would repeat it weekly and still not know what it kept.'],
      ['Yes, but only with QLoRA.', 'The memory saving changes the cost, not what fine-tuning is good at.']],
    'Also expect <b>forgetting</b>: a fine-tune can make other abilities worse. Measure both sides, as you will in the capstone.'),
]);

const prefs = lesson('llm-preferences', 'learning from preferences', 30, 'reward models, PPO, DPO and constitutional AI', [
  st(`<p>Some qualities are hard to show by example and easy to judge: this answer is better than that one. <b>RLHF</b>
    (reinforcement learning from human feedback) starts by training a <b>reward model</b> on such pairs. It gives a score r to
    an answer, and learns to score the chosen one higher.</p>
    ${eq('loss = − ln σ( r(chosen) − r(rejected) )', 'σ is the sigmoid, 1 / (1 + e^−z)')}`,
  'Write the loss, averaged over pairs.',
  S`
import numpy as np

def sigmoid(z):
    return 1 / (1 + np.exp(-z))

def reward_loss(r_chosen, r_rejected):
    gap = r_chosen - r_rejected
    return float(⟪-np.log(sigmoid(gap)).mean()¦(-gap).mean()⟫)

print(reward_loss(np.array([2., 0]), np.array([0., 0])))
`, [['reward_loss(np.array([1.]), np.array([1.]))', Math.log(2), 'Equal scores are a coin toss: ln 2.'], ['reward_loss(np.array([8.]), np.array([0.])) < 0.001', true], ['reward_loss(np.array([0.]), np.array([3.])) > 3', true]],
  ['Sigmoid of the difference, then minus its log.']),
  st(`<p>Then the model writes answers, the reward model scores them, and the model is pushed towards what scored well. The usual
    method was <b>PPO</b> (Schulman and colleagues, 2017). Its idea: do not move far from the model that wrote the samples.</p>
    <p>The <b>ratio</b> says how much likelier an action is now than then. The <b>advantage</b> says how much better than usual
    it was. PPO takes the smaller of the plain gain and the gain with the ratio clipped to 1 ± 0.2.</p>`,
  'Write the clipped objective for each sample (higher is better).',
  S`
import numpy as np

def ppo(ratio, adv, eps=0.2):
    clipped = ⟪np.clip(ratio, 1 - eps, 1 + eps)¦ratio⟫
    return np.minimum(ratio * adv, clipped * adv)

print(ppo(np.array([1., 3., 0.2]), np.array([1., 1., -1.])))
`, [['ppo(np.array([3.]), np.array([2.])).tolist()', [2.4], 'A good action earns nothing more once the ratio passes 1.2.'], ['ppo(np.array([3.]), np.array([-1.])).tolist()', [-3], 'A bad action made likelier keeps its full penalty.'], ['ppo(np.array([0.2]), np.array([-1.])).tolist()', [-0.8]]],
  ['<code>np.clip(ratio, low, high)</code>.']),
  st(`<p><b>DPO</b>, direct preference optimisation (Rafailov and colleagues, 2023), skips both the reward model and the
    sampling loop. Each input is the log-probability of a whole answer: under the model being trained, and under a frozen copy of
    where it started.</p>
    ${eq('loss = − ln σ( β [ (π<sub>w</sub> − ref<sub>w</sub>) − (π<sub>l</sub> − ref<sub>l</sub>) ] )', 'w the preferred answer, l the other; all are log-probabilities')}`,
  'Write it.',
  S`
import numpy as np

def dpo(pol_w, pol_l, ref_w, ref_l, beta=0.1):
    ⟪z = beta * ((pol_w - ref_w) - (pol_l - ref_l))
    return float(np.log1p(np.exp(-z)).mean())¦return float(np.mean(pol_l - pol_w))⟫

print(dpo(-10., -12., -11., -11.))
`, [['dpo(-5., -9., -5., -9.)', Math.log(2), 'A model equal to its reference has loss ln 2, whatever the answers cost.'], ['dpo(-10., -12., -11., -11.)', Math.log(1 + Math.exp(-0.2))], ['dpo(-8., -12., -11., -11., 1.0) < dpo(-10., -12., -11., -11., 1.0)', true]],
  ['−ln σ(z) is the same as <code>np.log1p(np.exp(-z))</code>.']),
  st(`<p>Human labels are slow and uneven. Anthropic’s <b>constitutional AI</b> (Bai and colleagues, 2022) writes the principles
    down. First the model criticises and revises its own answers by those principles, and is fine-tuned on the revisions. Then a
    model judges pairs of answers by the principles, and those AI labels train the preference model (<b>RLAIF</b>).</p>`,
  'Put the four steps in order in <code>order</code>.',
  S`
steps = {
    "a": "train a preference model on AI labels, do RL",
    "b": "write down the principles",
    "c": "fine-tune on the revised answers",
    "d": "the model critiques and revises its own answers",
}
order = ⟪["b", "d", "c", "a"]¦["a", "b", "c", "d"]⟫
for k in order:
    print(steps[k])
`, [['order', ['b', 'd', 'c', 'a'], 'Principles come first, then supervised revision, then reinforcement learning.']],
  ['Nothing can be critiqued before there is something to critique it by.'], { need: [] }),
  quiz(`<p>A reward model tends to give longer, more confident answers higher scores.</p>`,
    'What will a model optimised against it for a long time do?',
    [['Grow longer and surer of itself, whether or not it is more correct.'],
      ['Ignore the habit.', 'Optimisation finds whatever raises the score, habits included.'],
      ['Become more accurate.', 'Only where the score tracks accuracy.']],
    'This is <b>reward hacking</b>. It shows as a rising reward while held-out human judgement stalls or falls. The limit on change in PPO and the reference model in DPO slow it down.'),
]);

export default [scaling, lora, prefs];
