// Chapter 3: the service: latency, cost, many GPUs, and a plan.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

export default [
  { id: 'latency', title: 'latency', minutes: 20, bench: 'python', lang: 'python',
    chapter: 'the service', chapterNote: 'what users feel and what it costs',
    blurb: 'first token, next token, and the slow tail',
    steps: [
      { say: `<p>A streamed reply has two waits. <b>TTFT</b>, time to first token: queueing plus reading the prompt. <b>Inter-token
          latency</b>: the gap between tokens after that, which sets how fast the text seems to type.</p>`,
        task: 'From the time a request was sent and the time each token arrived, return both (the gap as a mean).',
        ...fill(S`
def timings(sent, arrived):
    ⟪ttft = arrived[0] - sent
    itl = (arrived[-1] - arrived[0]) / (len(arrived) - 1)¦ttft = arrived[-1] - sent
    itl = 0⟫
    return ttft, itl

print(timings(0.0, [0.8, 0.85, 0.9, 0.95]))
`), ...ask([['timings(1.0, [1.5, 1.6, 1.7])[0]', 0.5], ['timings(1.0, [1.5, 1.6, 1.7])[1]', 0.1, 'Three tokens have two gaps.']]) },
      { say: `<p>Report <b>percentiles</b>, not means: p50 is the usual experience, p99 the bad one. Also report them at a stated
          load, since a quiet server flatters everyone.</p>`,
        task: 'Write the check: does at least <code>share</code> of requests meet both limits?',
        ...fill(S`
def meets(requests, ttft_max, itl_max, share=0.95):
    """requests: list of (ttft, itl) seconds"""
    ⟪good = sum(t <= ttft_max and i <= itl_max for t, i in requests)
    return good >= share * len(requests)¦return sum(t for t, i in requests) / len(requests) <= ttft_max⟫

fast, slow = (0.3, 0.02), (6.0, 0.02)
`), ...ask([['meets([fast] * 90 + [slow] * 10, 1, 0.05)', false, 'The mean looks fine while one user in ten waits 6 s.'], ['meets([fast] * 99 + [slow], 1, 0.05)', true], ['meets([(0.3, 0.2)] * 10, 1, 0.05)', false]]) },
      { say: `<p>Decoding is memory-bound, so checking several tokens in one step costs little more than one.
          <b>Speculative decoding</b> lets a small draft model (or a guess from the text) propose tokens; the big model scores
          them all at once and keeps the good start. An accept/reject rule keeps the output distributed exactly as the big
          model's.</p>`,
        task: 'Greedy version: keep drafted tokens while they match, then add the big model\'s own token.',
        ...fill(S`
def speculate(draft, target):
    """target: the big model's choice at each draft position,
    and one more after the last"""
    kept = []
    for d, t in zip(draft, target):
        ⟪if d != t:
            break¦⟫
        kept.append(d)
    ⟪kept.append(target[len(kept)])¦⟫
    return kept
`), ...ask([['speculate(list("abc"), list("abXd"))', ['a', 'b', 'X']], ['speculate(list("abc"), list("abcd"))', ['a', 'b', 'c', 'd']], ['speculate(list("abc"), list("Zbcd"))', ['Z'], 'Even a total miss still gains one token.']]) },
      { say: `<p>If each drafted token is accepted with chance a, and k are drafted, the expected tokens per step are
          <code>(1 − a^(k+1)) / (1 − a)</code>.</p>`,
        quiz: { q: 'Acceptance drops to 10% on a new kind of request. What should you expect?', options: ['Little or no speed gain, possibly a loss, since drafting costs time and memory', 'Wrong text', 'The same speed-up as before'], answer: 0,
          why: 'About 1.1 tokens a step, with the draft work on top. Watch the acceptance rate.', wrong: { 1: 'Rejection keeps the output right.', 2: 'The gain comes from accepted tokens.' } } },
    ] },

  { id: 'cost', title: 'cost per token', minutes: 14, bench: 'python', lang: 'python',
    blurb: 'turn an hourly price into a price for a million tokens',
    steps: [
      { say: `<p>You pay for a GPU by the hour, used or not. So the price of a token is the hour's price divided by the tokens made
          in it. The prices here are invented; look up your own.</p>`,
        task: 'Cost of a million output tokens, given the throughput at full load and how busy you are on average.',
        ...fill(S`
def per_million(dollars_hour, tokens_s, busy):
    ⟪return dollars_hour / (tokens_s * busy * 3600) * 1e6¦return dollars_hour⟫

print(per_million(3.6, 2000, 0.5))
`), ...ask([['per_million(3.6, 2000, 0.5)', 1], ['per_million(3.6, 2000, 1.0)', 0.5]]) },
      { say: `<p>Bigger batches lower cost and raise latency. Pick the cheapest batch that still meets the target.</p>`,
        task: 'From measurements, choose it. Return <code>None</code> if none qualifies.',
        ...fill(S`
runs = [  # batch, tokens/s in total, p95 gap between tokens (s)
    (1, 110, 0.009), (8, 800, 0.011), (32, 2400, 0.016),
    (128, 5200, 0.038), (256, 6000, 0.090)]

def best(runs, itl_max):
    ⟪ok = [r for r in runs if r[2] <= itl_max]
    return max(ok, key=lambda r: r[1])[0] if ok else None¦return max(runs, key=lambda r: r[1])[0]⟫
`), ...ask([['best(runs, 0.05)', 128], ['best(runs, 0.012)', 8], ['best(runs, 0.001)', null]]) },
      { say: `<p>Idle time is the quiet cost.</p>`,
        quiz: { q: 'Your own GPU server is busy 5% of the time. Compared with a per-token service, it is likely', options: ['dearer per token, unless you have another reason such as keeping data in house', 'cheaper, because you own the throughput', 'the same'], answer: 0,
          why: 'At 5% busy each token carries twenty times the full-load cost.', wrong: { 1: 'You pay for idle hours too.', 2: 'Utilisation changes it greatly.' } } },
    ] },

  { id: 'many', title: 'many GPUs', minutes: 18, bench: 'python', lang: 'python',
    blurb: 'split the model, split the layers, or copy the whole thing',
    steps: [
      { say: `<p><b>Data parallel</b>: each GPU has a whole copy and takes different requests. <b>Tensor parallel</b>: every layer's
          matrices are split, all GPUs work on the same token and must exchange results constantly. <b>Pipeline parallel</b>:
          GPU 1 holds the first layers, GPU 2 the next, passing activations on.</p>`,
        task: 'Do a tensor-parallel matrix product: split the columns of <code>W</code> between <code>n</code> pretend GPUs and add the partial results.',
        ...fill(S`
import numpy as np

def parallel(W, x, n):
    Ws = np.array_split(W, n, axis=1)
    xs = np.array_split(x, n)
    parts = [w @ v for w, v in zip(Ws, xs)]   # one per GPU
    ⟪return sum(parts)¦return parts[0]⟫

W = np.arange(24.0).reshape(3, 8)
x = np.arange(8.0)
`), ...ask([['np.allclose(parallel(W, x, 4), W @ x)', true, 'Each GPU has only part of the sum.']], { need: ['numpy'] }) },
      { say: `<p>That last sum is a <b>collective</b>: <b>all-reduce</b> adds everyone's numbers and gives everyone the total;
          <b>all-gather</b> glues everyone's pieces together. They run over links between the cards, far slower than the memory
          on each card.</p>`,
        task: 'Write both for a list of per-GPU lists.',
        ...fill(S`
def all_reduce(per_gpu):
    total = ⟪[sum(col) for col in zip(*per_gpu)]¦per_gpu[0]⟫
    return [list(total) for _ in per_gpu]

def all_gather(per_gpu):
    whole = ⟪[x for piece in per_gpu for x in piece]¦per_gpu[0]⟫
    return [list(whole) for _ in per_gpu]
`), ...ask([['all_reduce([[1, 2], [10, 20]])', [[11, 22], [11, 22]]], ['all_gather([[1], [2], [3]])', [[1, 2, 3], [1, 2, 3], [1, 2, 3]]]]) },
      { say: `<p>vLLM's advice in short: one GPU if the model fits; tensor parallel across the GPUs of one machine if not; add
          pipeline parallel across machines; data parallel for more requests.</p>`,
        task: 'Encode it.',
        ...fill(S`
def plan(model_gb, gpu_gb, gpus_per_node):
    """'one', 'tensor' or 'tensor+pipeline' (weights only)"""
    ⟪if model_gb <= 0.9 * gpu_gb:
        return "one"
    if model_gb <= 0.9 * gpu_gb * gpus_per_node:
        return "tensor"
    return "tensor+pipeline"¦return "one"⟫
`), ...ask([['plan(16, 80, 8)', 'one'], ['plan(140, 80, 8)', 'tensor'], ['plan(1400, 80, 8)', 'tensor+pipeline']]) },
      { say: `<p>More cards do not always mean faster replies.</p>`,
        quiz: { q: 'The model fits one GPU and you have eight, with far too many requests. Best first choice?', options: ['Eight copies behind a load balancer (data parallel)', 'Tensor parallel over all eight', 'Pipeline parallel over all eight'], answer: 0,
          why: 'No exchange between cards, and one failure loses one eighth.', wrong: { 1: 'It adds communication to every layer for a model that did not need splitting.', 2: 'Cards wait on each other and one failure stops all.' } } },
    ] },

  { id: 'serve-capstone', title: 'capstone: a capacity plan', minutes: 35, bench: 'python', lang: 'python',
    blurb: 'from a traffic forecast to a number of cards and a price',
    steps: [
      { say: `<p>A museum's audio guide answers visitors' questions. At the peak: 20 requests a second, each with a 1500 token
          prompt and a 300 token answer. An answer should take about 6 s. <b>Little's law</b> says how many requests are in
          progress at once: rate × time each takes.</p>`,
        task: 'Compute the concurrency and the output tokens a second needed.',
        ...fill(S`
def load(rate, answer_tokens, seconds):
    ⟪return rate * seconds, rate * answer_tokens¦return rate, answer_tokens⟫
`), ...ask([['load(20, 300, 6)', [120, 6000]]]) },
      { say: `<p>Memory: 16 GB of weights, an 80 GB card with 10% spare, and 131072 bytes of cache for each token a request holds
          (prompt plus answer).</p>`,
        task: 'How many requests can one card hold, and how many cards does memory demand for 120 at once?',
        ...fill(S`
import math

def per_card(tokens=1800, weights=16e9, card=80e9):
    ⟪return int((card * 0.9 - weights) // (tokens * 131072))¦return 0⟫

def cards_for_memory(concurrent=120):
    ⟪return math.ceil(concurrent / per_card())¦return 1⟫
`), ...ask([['per_card()', 237], ['cards_for_memory()', 1], ['cards_for_memory(500)', 3]]) },
      { say: `<p>Speed: suppose your load test shows one card sustaining 2500 output tokens a second while meeting the latency
          target. Plan to run at no more than 70% of that, keep one spare card, and never fewer than memory needs.</p>`,
        task: 'Finish the plan and the monthly price (730 hours, at an invented $3 per card hour).',
        ...fill(S`
import math

def cards(need_tps, card_tps, mem_cards, headroom=0.7, spare=1):
    ⟪return max(math.ceil(need_tps / (card_tps * headroom)),
               mem_cards) + spare¦return mem_cards⟫

def monthly(n, dollars_hour=3, hours=730):
    ⟪return n * dollars_hour * hours¦return 0⟫

n = cards(6000, 2500, 1)
print(n, monthly(n))
`), ...ask([['cards(6000, 2500, 1)', 5], ['cards(100, 2500, 3)', 4, 'Memory can be the tighter limit.'], ['monthly(5)', 10950]]) },
      { say: `<p>A plan is a guess with its working shown. State the assumptions, then load test with real prompt lengths.</p>`,
        quiz: { q: 'The museum adds 8000 token documents to every prompt. What must you redo?', options: ['Both the memory sum and the load test', 'Nothing: the answers are the same length', 'Only the price'], answer: 0,
          why: 'Longer prompts mean more cache per request and more prefill work (less if the documents are shared and prefix cached).', wrong: { 1: 'Prompt tokens cost memory and time.', 2: 'The price follows from the other two.' } } },
    ] },
];
