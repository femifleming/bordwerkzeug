// Chapter 4: using it. Sampling, positions and context, evaluation, and the LoRA capstone.
import { S, eq } from '../maths/lib.js';
import { st, quiz, lesson, TORCH, NP } from './kit.js';

const P = S`
import numpy as np
def softmax(z):
    e = np.exp(z - z.max())
    return e / e.sum()
`;

const sampling = lesson('llm-sampling', 'choosing the next token', 28, 'temperature, top-k, top-p, min-p and repetition penalty', [
  st(`<p>The model gives a score (a <b>logit</b>) for every token. How you pick from them changes the text as much as the model
    does. <b>Temperature</b> divides the logits before the softmax: below 1 favours the leaders, above 1 evens things out. As it
    approaches 0 it always takes the top one (<b>greedy</b>).</p>`,
  'Write it.',
  P + S`
def temperature(logits, t):
    return ⟪softmax(logits / t)¦softmax(logits) / t⟫

z = np.array([3.0, 2.0, 1.0, 0.0])
for t in (0.2, 1, 5):
    print(t, temperature(z, t).round(3))
`, [['float(temperature(z, 0.5).sum())', 1], ['float(temperature(z, 0.05)[0]) > 0.999', true], ['float(temperature(z, 100).max()) < 0.27', true, 'A very high temperature should be nearly even.']],
  ['Divide inside the softmax.']),
  st(`<p>A long tail of bad tokens can together hold much probability. <b>Top-k</b> keeps only the k likeliest. <b>Top-p</b>, or
    nucleus sampling (Holtzman and colleagues, 2019), keeps the fewest likeliest tokens whose probabilities reach p, so the
    number kept follows the model’s certainty. Then rescale what is left.</p>`,
  'Finish both. In top-p, the token that takes the total to p or past it is kept.',
  P + S`
def top_k(p, k):
    keep = np.argsort(-p)[:k]
    out = np.zeros_like(p)
    out[keep] = p[keep]
    return ⟪out / out.sum()¦out⟫

def top_p(p, limit):
    order = np.argsort(-p)
    before = np.cumsum(p[order]) - p[order]
    keep = order[⟪before < limit¦before + p[order] < limit⟫]
    out = np.zeros_like(p)
    out[keep] = p[keep]
    return out / out.sum()

p = np.array([0.5, 0.25, 0.15, 0.07, 0.03])
print(top_k(p, 2).round(3))
print(top_p(p, 0.8).round(3))
`, [['float(top_k(p, 2).sum())', 1, 'Rescale after cutting.'], ['(top_p(p, 0.8) > 0).tolist()', [true, true, true, false, false], 'The third token takes the total from 0.75 to 0.9. It stays.'], ['(top_p(p, 0.3) > 0).tolist()', [true, false, false, false, false], 'At least one token must always remain.']],
  ['A token is kept if the total <i>before</i> it was still under the limit.']),
  st(`<p><b>Min-p</b> (Nguyen and colleagues, 2024) sets the bar relative to the leader: keep tokens at least
    <code>min_p</code> times as likely as the best one. A sure model gets a high bar, an unsure one a low bar.</p>`,
  'Write it.',
  P + S`
def min_p(p, m):
    out = np.where(p >= ⟪m * p.max()¦m⟫, p, 0)
    return out / out.sum()

sure = np.array([0.9, 0.06, 0.04])
unsure = np.array([0.3, 0.25, 0.2, 0.15, 0.08, 0.02])
print(min_p(sure, 0.1).round(3))
print(min_p(unsure, 0.1).round(3))
`, [['(min_p(sure, 0.1) > 0).tolist()', [true, false, false], 'The bar here is a tenth of 0.9.'], ['int((min_p(np.array([0.04, 0.03, 0.02, 0.001]), 0.5) > 0).sum())', 3]],
  ['The threshold is <code>m * p.max()</code>.']),
  st(`<p>Small models get stuck repeating. A <b>repetition penalty</b> (from the CTRL paper, 2019) makes tokens already used less
    likely. In the common form, a positive logit is divided by θ and a negative one is <b>multiplied</b> by it.</p>`,
  'This version makes some used tokens <i>likelier</i>. Fix it.',
  S`
import numpy as np

def penalise(logits, used, theta=1.3):
    out = logits.copy()
    for i in set(used):
        ⟪if out[i] > 0:
            out[i] /= theta
        else:
            out[i] *= theta¦out[i] = out[i] / theta⟫
    return out

z = np.array([2.0, -2.0, 1.0])
print(penalise(z, [0, 1, 0]))
`, [['bool((penalise(z, [0, 1])[:2] < z[:2]).all())', true, 'Dividing −2 by 1.3 gives a bigger number.'], ['float(penalise(z, [0, 0, 0])[0])', 2 / 1.3, 'Once per token, however often it was used.'], ['float(penalise(z, [0])[2])', 1]],
  ['Treat the two signs differently.']),
  quiz(`<p>A model is asked to read a serial number back from a note in its prompt.</p>`,
    'Which settings suit this?',
    [['Temperature near 0 and no repetition penalty.'],
      ['High temperature with top-p.', 'There is one right answer, and variety only moves away from it.'],
      ['A strong repetition penalty.', 'A serial number may repeat digits. The penalty would push the model to change them.']],
    'Sampling settings are not quality knobs. They trade variety against reliability, and each task wants its own.'),
], { chapter: 'using it', chapterNote: 'sampling, long inputs, measuring, capstone' });

const positions = lesson('llm-positions', 'where am I: RoPE and ALiBi', 28, 'positions written by hand, and the context window', [
  st(`<p>Attention alone cannot tell the order of tokens. Your tiny GPT adds a learned vector per position, so it has nothing for
    position 33 when it was built for 32. That limit is its <b>context window</b>.</p>
    <p><b>RoPE</b>, rotary position embedding (Su and colleagues, 2021), turns each query and key instead. Take the numbers two
    by two, and rotate pair i by the angle position × 10000<sup>−2i/d</sup>.</p>`,
  'Write the rotation: (a, b) becomes (a cos θ − b sin θ, a sin θ + b cos θ).',
  S`
import numpy as np

def rope(x, pos):
    d = len(x)
    theta = pos * 10000.0 ** (-np.arange(0, d, 2) / d)
    a, b = x[0::2], x[1::2]
    out = np.empty(d)
    out[0::2] = ⟪a * np.cos(theta) - b * np.sin(theta)¦a * np.cos(theta)⟫
    out[1::2] = ⟪a * np.sin(theta) + b * np.cos(theta)¦b * np.cos(theta)⟫
    return out

x = np.array([1., 0, 1, 0])
for p in (0, 1, 2):
    print(p, rope(x, p).round(3))
`, [['np.allclose(rope(x, 0), x)', true], ['float(np.linalg.norm(rope(x, 7)))', Math.SQRT2, 'A rotation never changes a length.'], ['float(rope(x, 1)[1])', Math.sin(1)]],
  ['Both output lines use both a and b.']),
  st(`<p>Why rotate? Turn the query by its position and the key by its own, and their dot product depends only on the
    <b>distance</b> between them. The model learns “three back” once, and it holds everywhere.</p>`,
  'Write <code>score(q, k, m, n)</code> for a query at position m and a key at position n.',
  S`
import numpy as np

def rope(x, pos):
    d = len(x)
    t = pos * 10000.0 ** (-np.arange(0, d, 2) / d)
    z = (x[0::2] + 1j * x[1::2]) * np.exp(1j * t)
    return np.stack([z.real, z.imag], 1).ravel()

def score(q, k, m, n):
    return float(⟪rope(q, m) @ rope(k, n)¦q @ k⟫)

q, k = np.random.default_rng(0).normal(size=(2, 8))
for m, n in ((5, 2), (105, 102), (9, 2)):
    print(m, n, score(q, k, m, n))
`, [['abs(score(q, k, 5, 2) - score(q, k, 105, 102)) < 1e-9', true], ['abs(score(q, k, 5, 2) - score(q, k, 9, 2)) > 1e-3', true, 'Different distances should score differently.']],
  ['Rotate each, then take the dot product.']),
  st(`<p><b>ALiBi</b> (Press, Smith and Lewis, 2021) adds no position vectors at all. It subtracts from each attention score a
    penalty that grows with distance. Each head has its own slope: for H heads, head h (counted from 1) gets
    2<sup>−8h/H</sup>.</p>`,
  'Build the bias table for one head. Cell (i, j) is −slope × (i − j) for the past, minus infinity for the future.',
  S`
import numpy as np

def alibi(T, h, H):
    slope = 2.0 ** (-8 * h / H)
    i, j = np.indices((T, T))
    return ⟪np.where(j <= i, -slope * (i - j), -np.inf)¦-slope * (i - j)⟫

import show
print(alibi(4, 1, 8))
`, [['float(alibi(5, 1, 8)[4, 1])', -1.5, 'Head 1 of 8 has slope 1/2.'], ['bool(np.isneginf(alibi(5, 1, 8)[1, 4]))', true, 'The future stays masked.'], ['float(alibi(5, 8, 8)[4, 0])', -4 / 256]],
  ['<code>np.where(j <= i, past, -np.inf)</code>.']),
  quiz(`<p>A model says it accepts very long inputs.</p>`,
    'How do you find out whether it uses them?',
    [['Hide one fact at the start, middle and end of long inputs, ask for it, and count how often it comes back.'],
      ['Check that it does not crash.', 'Accepting tokens and using them are different things.'],
      ['Read its window size on the model card.', 'That is a limit, not a measurement.']],
    'Models can lose facts buried in the middle. Attention also costs the square of the length, and the stored keys and values grow with every token.'),
]);

const evaluating = lesson('llm-evaluating', 'did it get better', 26, 'held-out tests, contamination and honest error bars', [
  st(`<p>A score on examples the model trained on measures memory. Test text can also leak into training without anyone meaning
    it to, which is called <b>contamination</b>. A simple check: does any long stretch of a test line appear in the training text?</p>`,
  'Return the test lines that share a run of n characters with the training text.',
  S`
def leaked(train, tests, n=16):
    ⟪return [t for t in tests
            if any(t[i:i + n] in train
                   for i in range(len(t) - n + 1))]¦return [t for t in tests if t in train]⟫

train = "the fridge hums all night. the old amp hums too."
tests = ["does the old amp hums too much?",
         "the river is loud today.",
         "the fridge hums all night."]
print(leaked(train, tests))
`, [['leaked(train, tests)', ['does the old amp hums too much?', 'the fridge hums all night.'], 'A partial copy counts too.'], ['leaked("abc", ["xyz"], 2)', []]],
  ['Slide a window of n characters along each test line.']),
  st(`<p>For questions with one answer, count <b>exact matches</b>. But decide first what counts as the same: “A bell.” and
    “a bell” should not differ.</p>`,
  'Write <code>accuracy</code>: ignore capitals, spaces at the ends and a final full stop.',
  S`
def accuracy(got, want):
    ⟪def tidy(s):
        return s.strip().lower().rstrip(".").strip()
    hits = [tidy(g) == tidy(w) for g, w in zip(got, want)]
    return sum(hits) / len(hits)¦hits = [g == w for g, w in zip(got, want)]
    return sum(hits) / len(hits)⟫

print(accuracy(["A bell.", " the gate", "a dog"],
               ["a bell", "the gate", "the dog"]))
`, [['accuracy(["A bell.", " the gate", "a dog"], ["a bell", "the gate", "the dog"])', 2 / 3], ['accuracy(["no"], ["yes"])', 0]],
  ['Tidy both sides the same way before comparing.']),
  st(`<p>7 right out of 10 is not “70%”, it is somewhere around 70%. The <b>bootstrap</b> shows how far around: draw as many
    results as you have, with repeats, take the mean, do that thousands of times, and read off the middle 95%.</p>`,
  'Draw with repeats inside the loop, and return the 2.5th and 97.5th percentiles.',
  S`
import numpy as np

def interval(results, times=4000, seed=0):
    rng = np.random.default_rng(seed)
    r = np.array(results, float)
    n = len(r)
    means = [⟪rng.choice(r, n).mean()¦r.mean()⟫
             for _ in range(times)]
    lo, hi = np.percentile(means, [2.5, 97.5])
    return float(lo), float(hi)

print(interval([1] * 7 + [0] * 3))
print(interval([1] * 700 + [0] * 300))
`, [['(lambda lo, hi: hi - lo > 0.4)(*interval([1] * 7 + [0] * 3))', true, 'With 10 results the interval should be wide.'], ['(lambda lo, hi: hi - lo < 0.08 and lo < 0.7 < hi)(*interval([1] * 700 + [0] * 300))', true]],
  ['<code>rng.choice(r, len(r))</code> draws with repeats.']),
  quiz(`<p>Model A scores 72 and model B 70 on a test of 50 questions.</p>`,
    'What may you say?',
    [['The test is too small to separate them.'],
      ['A is better.', 'On 50 questions 2 points is one answer. Chance covers that easily.'],
      ['B is better on harder questions.', 'Nothing here says which questions either got right.']],
    'Use more questions, compare the two on the same ones, and read some of the answers. No single number, perplexity included, says a model is useful.'),
]);

const BASE = S`
from tiny import *
import torch
torch.manual_seed(0)
qa = open("qa.txt").read().replace("\n", " ")
held = open("held.txt").read().replace("\n", " ")
model = GPT()
train(model, text, steps=120)
`;

const LORA = S`
class LoRA(nn.Module):
    def __init__(self, base, r=4):
        super().__init__()
        self.base = base
        self.A = nn.Parameter(
            torch.randn(r, base.in_features) * 0.01)
        self.B = nn.Parameter(
            torch.zeros(base.out_features, r))
    def forward(self, x):
        return self.base(x) + x @ self.A.T @ self.B.T
`;

const WRAP = S`
def add_lora(model):
    for p in model.parameters():
        p.requires_grad = False
    for block in model.blocks:
        block.att.qkv = LoRA(block.att.qkv)
        block.att.out = LoRA(block.att.out)
    model.head = LoRA(model.head)
    return model
`;

const capstone = lesson('llm-capstone', 'capstone: fine-tune your model', 35, 'LoRA on the tiny GPT, measured before and after', [
  st(`<p>The job: your tiny GPT has read notes about rain and rooms. Teach it a form it has never seen, questions and answers
    (<code>qa.txt</code>), training only LoRA matrices. Questions kept aside in <code>held.txt</code> will judge it.</p>
    <p>First the surgery. Freeze everything, then wrap the chosen layers.</p>`,
  'Write <code>add_lora</code>: freeze the model, then wrap <code>qkv</code> and <code>out</code> in every block, and <code>head</code>.',
  BASE + LORA + S`
def add_lora(model):
    ⟪for p in model.parameters():
        p.requires_grad = False
    for block in model.blocks:
        block.att.qkv = LoRA(block.att.qkv)
        block.att.out = LoRA(block.att.out)
    model.head = LoRA(model.head)¦pass⟫
    return model

add_lora(model)
ps = list(model.parameters())
new = sum(p.numel() for p in ps if p.requires_grad)
print("training", new, "of", sum(p.numel() for p in ps))
`, [['all(isinstance(m, LoRA) for b in model.blocks for m in (b.att.qkv, b.att.out)) and isinstance(model.head, LoRA)', true, 'Five layers should be wrapped.'], ['all(n.endswith((".A", ".B")) for n, p in model.named_parameters() if p.requires_grad)', true, 'Only A and B may train. Freeze before wrapping.']],
  ['<code>requires_grad = False</code> on every parameter first. The new A and B are made afterwards, so they stay trainable.'], TORCH),
  st(`<p>Measure <b>before</b> you train. Two numbers: the loss on the held-out questions (what you want to improve) and the loss
    on the original text (what you do not want to lose). <code>score</code> gives the mean loss over a whole string.</p>`,
  'Fill in <code>report</code>, then fine-tune on <code>qa</code> and report again.',
  BASE + LORA + WRAP + S`
def report(m):
    return ⟪{"held": score(m, held), "text": score(m, text)}¦{"held": 0, "text": 0}⟫

before = report(model)
add_lora(model)
train(model, ⟪qa¦text⟫, steps=100)
after = report(model)
import show
rows = [[name, before[k], after[k]] for name, k in
        [("held-out questions", "held"),
         ("original text", "text")]]
show.table(rows,
           columns=["loss on", "before", "after"])
print(write(model, "q: what hums? a:", 20, temp=0.3))
`, [['before["held"] > 1 and before["text"] > 0', true, 'Use score(m, held) and score(m, text).'], ['after["held"] < before["held"] - 0.3', true, 'The held-out questions did not improve. Which text is it training on?']],
  ['<code>score(m, held)</code> and <code>score(m, text)</code>.'], TORCH),
  st(`<p>A lower loss can hide a plain fact: the model may have learned the <i>shape</i> of an answer and none of the answers.
    Ask it the held-out questions and count.</p>`,
  'Finish <code>answer</code>: generate after the question, and keep what comes before the first full stop.',
  BASE + LORA + WRAP + S`
add_lora(model)
train(model, qa, steps=100)

def answer(question):
    torch.manual_seed(1)
    start = "q: " + question + " a:"
    out = write(model, start, 16, temp=0.05)
    return ⟪out[len(start):].split(".")[0].strip()¦out⟫

tests = [("who taps?", "the drummer"),
         ("what is loud?", "the river")]
right = 0
for q, want in tests:
    got = answer(q)
    right += got == want
    print(q, "->", got, "| wanted", want)
print(right, "of", len(tests))
`, [['"q:" not in answer("what hums?") and len(answer("what hums?")) <= 16', true, 'Cut off the question, and stop at the full stop.'], ['"." not in answer("what hums?")', true]],
  ['<code>out[len(start):]</code>, then <code>split(".")[0]</code>.'], TORCH),
  quiz(`<p>A typical result: the held-out loss falls a lot, the loss on the original text rises, the answers look like answers and
    the held-out ones are mostly wrong.</p>`,
    'What is the honest report?',
    [['It learned the question and answer form, lost some of the old text, and there is no evidence it can answer new questions.'],
      ['The fine-tune worked: the loss fell.', 'The loss includes easy things such as “q:” and “a:”. That is the form, not the answers.'],
      ['LoRA failed.', 'It did what a few thousand weights and a few lines of data can do. The claim has to match the measurement.']],
    'You now have the whole path: tokens, attention, pretraining, fine-tuning and measurement. Real work changes the sizes, and keeps the habit of checking both sides.'),
]);

export default [sampling, positions, evaluating, capstone];
