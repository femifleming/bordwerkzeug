// Chapter 1: what fits on a GPU and what limits its speed.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

export default [
  { id: 'fits', title: 'does it fit', minutes: 16, bench: 'python', lang: 'python',
    chapter: 'the chip', chapterNote: 'memory, bandwidth and arithmetic',
    blurb: 'weights, bytes and the memory a model needs before it says a word',
    steps: [
      { say: `<p>A <b>GPU</b> is a processor with thousands of small arithmetic units and its own fast memory. A language model is,
          to the machine, a few large tables of numbers (its <b>weights</b>, also called parameters) plus the multiplications
          that use them. To answer, the weights must sit in the GPU's memory.</p>
          <p>Each number takes bytes: <code>fp32</code> 4, <code>bf16</code> 2, <code>int8</code> 1, a 4-bit format half a byte.</p>`,
        task: 'Write <code>weights_gb</code> (1 GB = 10⁹ bytes).',
        ...fill(S`
BYTES = {"fp32": 4, "bf16": 2, "int8": 1, "int4": 0.5}

def weights_gb(params, kind):
    ⟪return params * BYTES[kind] / 1e9¦return 0⟫

print(weights_gb(8e9, "bf16"))
`), ...ask([['weights_gb(8e9, "bf16")', 16], ['weights_gb(70e9, "fp32")', 280], ['weights_gb(70e9, "int4")', 35]]) },
      { say: `<p>Weights are not all. Every request being served keeps a <b>KV cache</b> (its memory of the text so far, built in a
          later lesson), and the software needs room to work. A common 80 GB server card, the H100 SXM, must hold all three.</p>`,
        task: 'How many requests fit, if each needs <code>per_request</code> GB of cache and 10% of the card is kept free?',
        ...fill(S`
def slots(card_gb, weights, per_request, spare=0.10):
    ⟪free = card_gb * (1 - spare) - weights
    return max(0, int(free // per_request))¦return int(card_gb // per_request)⟫

print(slots(80, 16, 1.0))
`), ...ask([['slots(80, 16, 1.0)', 56], ['slots(24, 16, 0.5)', 11], ['slots(24, 35, 0.5)', 0, 'A model that does not fit serves nobody: never a negative number.']]) },
      { say: `<p>Memory fills in a fixed order: first weights, then whatever is left is shared by the caches of all requests.</p>`,
        quiz: { q: 'A server runs out of memory only when many long conversations arrive together. Why?', options: ['Each conversation adds its own KV cache, which grows with its length', 'The weights grow as more people talk', 'The GPU gets hot'], answer: 0,
          why: 'Weights are fixed; caches scale with requests times tokens.', wrong: { 1: 'Serving never changes the weights.', 2: 'Heat slows a card, it does not fill it.' } } },
      { say: `<p><b>Bug hunt.</b> This estimate says a 30 billion parameter model in bf16 fits a 24 GB card.</p>`,
        task: 'Repair it.',
        ...fill(S`
def fits(params, bytes_each, card_gb):
    size_gb = params * bytes_each ⟪/ 1e9¦/ 8 / 1e9⟫
    return size_gb < card_gb
`), ...ask([['fits(30e9, 2, 24)', false, 'Is the second argument in bits or in bytes?'], ['fits(8e9, 2, 24)', true]]) },
    ] },

  { id: 'roofline', title: 'compute-bound or memory-bound', minutes: 20, bench: 'python', lang: 'python',
    blurb: 'one division tells you what a faster chip would buy',
    steps: [
      { say: `<p>A chip has two speed limits: how many operations it can do a second (<b>FLOPS</b>), and how many bytes it can
          fetch from memory a second (<b>bandwidth</b>). Whichever takes longer sets the time. For the H100 SXM, NVIDIA gives
          3.35 TB/s of bandwidth and about 990 TFLOPS in bf16 (the headline 1979 assumes sparse matrices).</p>`,
        task: 'Write <code>seconds</code>: the longer of the two times.',
        ...fill(S`
PEAK = 990e12      # operations a second
BW = 3.35e12       # bytes a second

def seconds(flops, bytes_read):
    ⟪return max(flops / PEAK, bytes_read / BW)¦return flops / PEAK⟫

print(seconds(16e9, 16e9))
`), ...ask([['seconds(990e12, 0)', 1], ['seconds(1e9, 3.35e12)', 1, 'Fetching takes longer here.']]) },
      { say: `<p><b>Intensity</b> is operations per byte fetched. Below <code>PEAK / BW</code> (about 300 here) the chip waits for
          memory; above it, arithmetic is the limit. This picture is the <b>roofline</b>.</p>
          <p>To write the next token, a model reads all its weights once. With P parameters in bf16 that is 2P bytes, and about
          2P operations for each request in the batch. (Simplified: the cache reads are left out.)</p>`,
        task: 'Compute the intensity of one decoding step for a batch of <code>b</code>, and say which limit it is.',
        ...fill(S`
import show
RIDGE = 990e12 / 3.35e12

def intensity(b, P=8e9):
    ⟪return (2 * P * b) / (2 * P)¦return 1⟫

def bound(b):
    ⟪return "memory" if intensity(b) < RIDGE else "compute"¦return "compute"⟫

bs = [1, 4, 16, 64, 256, 1024]
show.plot(bs, [min(990, 3.35 * intensity(b)) for b in bs],
          title="reachable TFLOPS by batch size")
`), ...ask([['intensity(64)', 64], ['bound(1)', 'memory'], ['bound(1024)', 'compute']]) },
      { say: `<p>A single user's reply is memory-bound: the card does under 1% of its arithmetic. Batching many users reuses each
          fetched weight many times, so throughput rises almost for free. <b>Prefill</b>, reading a long prompt, handles many
          tokens at once and leans on arithmetic instead.</p>`,
        task: 'Estimate tokens a second: one step produces <code>b</code> tokens (one each) in <code>seconds</code>.',
        ...fill(S`
def tokens_per_s(b, P=8e9, peak=990e12, bw=3.35e12):
    ⟪step = max(2 * P * b / peak, 2 * P / bw)
    return b / step¦return b⟫

for b in (1, 32, 512):
    print(b, round(tokens_per_s(b)))
`), ...ask([['round(tokens_per_s(1))', 209], ['tokens_per_s(32) / tokens_per_s(1)', 32, 'While memory is the limit, a bigger batch costs no extra time.', 0.01], ['round(tokens_per_s(512))', 61875]]) },
      { say: `<p>Real speeds come in below these ceilings. Use them to know which way to push.</p>`,
        quiz: { q: 'Your single-user chat model is too slow. Which change helps most?', options: ['Halve the bytes per weight, or get more memory bandwidth', 'A chip with twice the FLOPS and the same memory', 'More CPU cores'], answer: 0,
          why: 'Memory-bound work speeds up with fewer bytes or faster memory.', wrong: { 1: 'The arithmetic units are already waiting.', 2: 'The wait is on the GPU\'s memory.' } } },
    ] },
];
