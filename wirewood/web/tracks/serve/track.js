// serve: running language models for other people. Hardware figures from vendor pages; the engine is simulated.
import { pythonBench } from '../../core/benches/python.js';
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import chip from './lessons-chip.js';
import engine from './lessons-engine.js';
import service from './lessons-service.js';

const puzzle = (id, title, say, task, src, list, hints, opts) => ({ id: 'serve-' + id, title, bench: 'python', lang: 'python', say, task, ...fill(src), ...ask(list, opts), hints });

export default {
  id: 'serve', name: 'serving models', tagline: 'from the GPU to the price of a token', glyph: '⫴', color: '#d9b08f', ink: '#1f130a', order: 42, hp: 10,
  lang: 'python',
  about: '<p>How a language model is run for many people at once: what fits on a card and what limits its speed; how serving engines batch and cache; how to shrink weights; how to plan capacity and cost. The engine is simulated in plain Python and a tiny torch model; no GPU is needed.</p>',
  benches: { python: pythonBench({ seconds: 15 }) },
  lessons: [...chip, ...engine, ...service],
  playground: { bench: 'python', lang: 'python', file: 'sketch.py', about: 'Try your own model shape and card.',
    starter: 'layers, kv_heads, head_dim = 32, 8, 128\nfor tokens in (1000, 8000, 128000):\n    b = 2 * layers * kv_heads * head_dim * tokens * 2\n    print(tokens, "tokens:", round(b / 1e9, 2), "GB")\n' },
  puzzles: [
    puzzle('little', 'the queue law', '<p>Little\'s law: in progress = arrival rate × time in the system.</p>', 'A server holds 64 requests at once and each takes 8 s. What rate can it keep up?',
      S`
def max_rate(seats, seconds):
    ⟪return seats / seconds¦return seats⟫
`, [['max_rate(64, 8)', 8]], ['Turn the law round.']),
    puzzle('speed', 'what speculation buys', '<p>With acceptance a and k drafted tokens.</p>', 'Return the expected tokens per step: 1 + a + a² + … + aᵏ.',
      S`
def expected(a, k):
    ⟪return sum(a ** i for i in range(k + 1))¦return k⟫
`, [['expected(0.5, 2)', 1.75], ['expected(0, 5)', 1], ['expected(1, 4)', 5]], ['Each further token needs all the ones before it.']),
    puzzle('pad', 'wasted seats', '<p>Static batching pads every answer to the longest.</p>', 'What share of the work is wasted for one batch of answer lengths?',
      S`
def wasted(lengths):
    ⟪return 1 - sum(lengths) / (max(lengths) * len(lengths))¦return 0⟫
`, [['wasted([10, 10])', 0], ['wasted([1, 9, 2])', 1 - 12 / 27]], ['Useful work over seats times steps.']),
  ],
  tests: [{ name: 'a token of the 8B shape costs 128 KiB of cache', run: async () => 2 * 32 * 8 * 128 * 2 === 131072 || 'wrong' }],
  links: [
    ['NVIDIA H100 specifications', 'https://www.nvidia.com/en-us/data-center/h100/'],
    ['PagedAttention (the vLLM paper)', 'https://arxiv.org/abs/2309.06180'],
    ['vLLM: optimization and preemption', 'https://docs.vllm.ai/en/stable/configuration/optimization/'],
    ['vLLM: parallelism and scaling', 'https://docs.vllm.ai/en/stable/serving/parallelism_scaling/'],
    ['vLLM: speculative decoding', 'https://docs.vllm.ai/en/latest/features/speculative_decoding/'],
    ['Fast inference via speculative decoding', 'https://arxiv.org/abs/2211.17192'],
    ['PyTorch: quantization', 'https://docs.pytorch.org/docs/stable/quantization.html'],
    ['PyTorch: distributed communication', 'https://docs.pytorch.org/docs/stable/distributed.html'],
  ],
};
