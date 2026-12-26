// Chapter 2: the engine: batching, the KV cache, quantisation.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

const TINY = S`
import torch
torch.manual_seed(0)
D = 16
emb, out = torch.nn.Embedding(50, D), torch.nn.Linear(D, 50)
q, k, v = (torch.nn.Linear(D, D, bias=False) for _ in range(3))
made = {"keys": 0}

def keys_values(x):
    made["keys"] += x.shape[0]
    return k(x), v(x)

def head(x, K, V):
    w = torch.softmax(q(x) @ K.T / D ** 0.5, dim=-1)
    return out(w @ V)
`;

export default [
  { id: 'batching', title: 'continuous batching', minutes: 24, bench: 'python', lang: 'python',
    chapter: 'the engine', chapterNote: 'what the serving software does all day',
    blurb: 'keep the card full while requests of every length come and go',
    steps: [
      { say: `<p>A model writes one <b>token</b> (a word piece) per step, and each step can serve a whole <b>batch</b> of requests.
          <b>Static batching</b> takes B requests and waits for the longest to finish before starting more. Short answers leave
          empty seats.</p>`,
        task: 'Count the steps static batching takes. Each number in <code>lengths</code> is the tokens one request wants.',
        ...fill(S`
def static_steps(lengths, B):
    ⟪return sum(max(lengths[i:i + B]) for i in range(0, len(lengths), B))¦return sum(lengths)⟫

print(static_steps([2, 9, 3, 2, 8, 1], 2))
`), ...ask([['static_steps([2, 9, 3, 2, 8, 1], 2)', 20], ['static_steps([5, 5, 5, 5], 4)', 5]]) },
      { say: `<p><b>Continuous batching</b> (also called iteration-level scheduling) decides again at <i>every</i> step: a finished
          request leaves and a waiting one takes its seat at once. Serving engines such as vLLM work this way.</p>`,
        task: 'Simulate it: fill free seats from the queue, take one token from each, drop the finished.',
        ...fill(S`
def continuous_steps(lengths, B):
    queue, running, steps = list(lengths), [], 0
    while queue or running:
        ⟪while queue and len(running) < B:
            running.append(queue.pop(0))
        running = [n - 1 for n in running if n > 1]
        steps += 1¦running = [queue.pop(0)]
        steps += running[0]
        running = []⟫
    return steps
`), ...ask([['continuous_steps([2, 9, 3, 2, 8, 1], 2)', 15], ['continuous_steps([5, 5, 5, 5], 4)', 5], ['continuous_steps([1, 100], 2)', 100]]) },
      { say: `<p>Seats are really memory. Cache is handed out in small blocks as each request grows (<b>PagedAttention</b>), so no
          room is reserved for text not yet written. If blocks run out, the engine <b>preempts</b> a request: it frees that cache
          and recomputes it later (vLLM's current default).</p>`,
        task: 'Each running request gains one block a step. When there are not enough, preempt the newest until there are. Return the names still running.',
        ...fill(S`
def make_room(running, free):
    """running: [name, blocks] oldest first; each needs 1 more"""
    ⟪running = list(running)
    while running and len(running) > free:
        name, blocks = running.pop()
        free += blocks¦⟫
    return [r[0] for r in running]
`), ...ask([['make_room([["a", 4], ["b", 2]], 2)', ['a', 'b']], ['make_room([["a", 4], ["b", 2], ["c", 3]], 0)', ['a', 'b'], 'Freeing c gives 3 blocks, enough for two requests.'], ['make_room([["a", 4]], 0)', []]]) },
      { say: `<p>Preemption keeps the server alive, at a price.</p>`,
        quiz: { q: 'Latency has long spikes and the preemption counter keeps rising. What helps?', options: ['Allow fewer requests at once, or give the cache more memory', 'Allow more requests at once', 'Raise the request timeout'], answer: 0,
          why: 'Preempted work is done twice. Stop admitting more than fits.', wrong: { 1: 'That is what causes it.', 2: 'It hides the errors and keeps the waste.' } } },
    ] },

  { id: 'kvcache', title: 'the KV cache', minutes: 24, bench: 'python', lang: 'python',
    blurb: 'build it in a tiny model, then count its bytes',
    steps: [
      { say: `<p>To write the next token, <b>attention</b> compares the newest position (its <i>query</i>) with every earlier one
          (their <i>keys</i>) and mixes their <i>values</i>. The naive loop recomputes all keys and values at every step, although
          old ones never change. <code>tiny.py</code> is a one-layer model that counts them.</p>`,
        task: 'Generate with a cache: compute keys and values only for the new token and append them.',
        ...fill(S`
import torch
from tiny import *

@torch.no_grad()
def generate(prompt, n):
    ids, K, V = list(prompt), torch.empty(0, D), torch.empty(0, D)
    new = ids
    for _ in range(n):
        x = emb(torch.tensor(new))
        k_new, v_new = keys_values(x)
        ⟪K, V = torch.cat([K, k_new]), torch.cat([V, v_new])¦K, V = k_new, v_new⟫
        nxt = int(head(x[-1:], K, V).argmax())
        ids.append(nxt)
        new = ⟪[nxt]¦ids⟫
    return ids

print(generate([1, 2, 3], 5))
`), ...ask([['generate([1,2,3], 5) == slow([1,2,3], 5)', true, 'The cache must give exactly the tokens the slow way gives.'], ['(made.update(keys=0), generate([1,2,3], 5), made["keys"])[2]', 7, '3 for the prompt, then 1 for each of the 4 later steps.']],
          { need: ['torch'], files: { 'tiny.py': TINY }, setup: S`
import torch
def slow(p, n):
    ids = list(p)
    with torch.no_grad():
        for _ in range(n):
            x = emb(torch.tensor(ids))
            ids.append(int(head(x[-1:], k(x), v(x)).argmax()))
    return ids
` }) },
      { say: `<p>The cache holds a key and a value, for each token of each request, in every layer and every key/value head:</p>
          <p><code>2 × layers × kv_heads × head_dim × tokens × bytes</code></p>`,
        task: 'Write it. Try the shape of a common 8 billion parameter model: 32 layers, 8 key/value heads of 128, bf16.',
        ...fill(S`
def kv_bytes(layers, kv_heads, head_dim, tokens, bytes_each=2):
    ⟪return 2 * layers * kv_heads * head_dim * tokens * bytes_each¦return 0⟫

print(kv_bytes(32, 8, 128, 1) / 1024, "KiB a token")
`), ...ask([['kv_bytes(32, 8, 128, 1)', 131072], ['kv_bytes(32, 8, 128, 8192) / 2**30', 1]]) },
      { say: `<p>So one 8k conversation costs about a gibibyte. <b>Grouped-query attention</b> shares each key/value head among
          several query heads to shrink it. <b>Prefix caching</b> goes further: requests that begin with the same text, such as
          a system prompt, share those blocks.</p>`,
        task: 'How many leading tokens of a new prompt are already cached, counting only whole blocks?',
        ...fill(S`
def reused(cached, prompt, block=4):
    n = 0
    while n < min(len(cached), len(prompt)) and cached[n] == prompt[n]:
        n += 1
    return ⟪n - n % block¦n⟫
`), ...ask([['reused(list(range(20)), list(range(10)) + [99])', 8, 'Only full blocks can be shared.'], ['reused([1,2,3,4], [9,2,3,4])', 0]]) },
      { say: `<p>Order your prompts with this in mind.</p>`,
        quiz: { q: 'Where should today\'s date go in a long, fixed system prompt, for prefix caching?', options: ['At the end, after the fixed text', 'On the first line', 'It makes no difference'], answer: 0,
          why: 'Sharing stops at the first token that differs.', wrong: { 1: 'Everything after it would differ too.', 2: 'Only a shared beginning counts.' } } },
    ] },

  { id: 'quantise', title: 'quantisation by hand', minutes: 24, bench: 'python', lang: 'python',
    blurb: 'store weights in fewer bits, and measure what it cost',
    steps: [
      { say: `<p>Like sampling audio at a lower bit depth: <b>quantisation</b> stores each number as a small integer plus a shared
          <b>scale</b>. For symmetric int8: <code>scale = max|x| / 127</code>, <code>q = round(x / scale)</code>, and back with
          <code>q × scale</code>.</p>`,
        task: 'Write both directions.',
        ...fill(S`
import numpy as np

def quantise(x):
    ⟪scale = np.abs(x).max() / 127
    q = np.clip(np.round(x / scale), -127, 127).astype(np.int8)¦scale = 1.0
    q = x.astype(np.int8)⟫
    return q, scale

def back(q, scale):
    return q.astype(np.float32) * scale

x = np.array([-0.5, 0.0, 0.11, 1.0], dtype=np.float32)
print(back(*quantise(x)))
`), ...ask([['str(quantise(x)[0].dtype)', 'int8'], ['int(quantise(x)[0].max())', 127], ['bool(np.abs(back(*quantise(x)) - x).max() <= quantise(x)[1] / 2 + 1e-7)', true, 'Rounding can be wrong by at most half a step.']], { need: ['numpy'] }) },
      { say: `<p>Data that is not centred on zero wastes half the range. The <b>affine</b> form adds a <b>zero point</b>, the
          integer that means 0.0: <code>scale = (max − min) / 255</code>, <code>q = round(x / scale) + zero</code>.</p>`,
        task: 'Quantise to unsigned 8 bits with a zero point.',
        ...fill(S`
import numpy as np

def affine(x):
    lo, hi = min(x.min(), 0), max(x.max(), 0)
    scale = (hi - lo) / 255
    zero = ⟪int(round(float(-lo / scale)))¦0⟫
    q = np.clip(np.round(x / scale) + zero, 0, 255).astype(np.uint8)
    return q, scale, zero

def back(q, scale, zero):
    return (q.astype(np.float32) - ⟪zero¦0⟫) * scale

x = np.linspace(-1, 3, 50).astype(np.float32)
`), ...ask([['bool(np.abs(back(*affine(x)) - x).max() < affine(x)[1])', true, 'Negative numbers need the zero point to sit above 0.'], ['affine(x)[2]', 64]], { need: ['numpy'] }) },
      { say: `<p>One scale for a whole table is set by its largest value, so rows of small numbers get crushed. <b>Per-channel</b>
          quantisation gives each output row its own scale.</p>`,
        task: 'Return the reconstruction with one scale per row. The error is measured for you.',
        ...fill(S`
import numpy as np, show
rng = np.random.default_rng(0)
W = rng.normal(size=(8, 64)) * np.array([[0.01]] * 4 + [[1.0]] * 4)

def per_channel(W):
    scale = ⟪np.abs(W).max(axis=1, keepdims=True) / 127¦np.abs(W).max() / 127⟫
    return np.round(W / scale) * scale

def error(W, R):
    """worst row: error size relative to the row's size"""
    return float((np.linalg.norm(W - R, axis=1) / np.linalg.norm(W, axis=1)).max())

print(error(W, per_channel(W)))
`), ...ask([['error(W, per_channel(W)) < 0.02', true, 'The quiet rows still lose too much: one scale per row.']], { need: ['numpy'] }) },
      { say: `<p>In practice teams often quantise weights to 8 or 4 bits with methods such as GPTQ or AWQ, which use sample data to
          protect what matters. Small weight error does not promise the same answers.</p>`,
        quiz: { q: 'How do you decide a 4-bit model is good enough to ship?', options: ['Run your own task tests on both and compare, and measure speed too', 'Check that the average weight error is small', 'Trust the file name'], answer: 0,
          why: 'Only your task shows what was lost.', wrong: { 1: 'It does not tell you how outputs change.', 2: 'The same label covers very different methods.' } } },
    ] },
];
