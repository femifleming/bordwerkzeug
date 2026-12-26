// puzzles, the playground, links and the app's own tests
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { TORCH, TXT } from './kit.js';

const pz = (id, title, say, task, src, list, hints, py) => ({ id: 'llm-' + id, title, bench: 'python', lang: 'python', say, task, ...fill(src), ...ask(list, py), hints });

export const puzzles = [
  pz('decode', 'untokenize', '<p>A tokenizer learned the merges below. Run them backwards.</p>', 'Write <code>unmerge(token)</code>: the characters a token was built from, as a list.',
    S`
merges = {"<1>": ("t", "h"),
          "<2>": ("<1>", "e"),
          "<3>": ("<2>", " ")}

def unmerge(token):
    ⟪if token not in merges:
        return [token]
    a, b = merges[token]
    return unmerge(a) + unmerge(b)¦return [token]⟫

print(unmerge("<3>"))
`, [['unmerge("<3>")', ['t', 'h', 'e', ' ']], ['unmerge("x")', ['x']]], ['A token is either a single character or two smaller tokens.'], { need: [] }),
  pz('bits', 'bits per byte', '<p>Perplexities from different tokenizers cannot be compared. Bits per byte can.</p>', 'Turn a total loss in nats and a text into bits per byte of its UTF-8 form.',
    S`
import math

def bits_per_byte(total_nats, text):
    return ⟪total_nats / math.log(2) / len(text.encode())¦total_nats / len(text)⟫

print(bits_per_byte(10, "café"))
`, [['bits_per_byte(8 * __import__("math").log(2), "ab")', 4], ['bits_per_byte(5 * __import__("math").log(2), "café")', 1, 'é takes two bytes.']], ['1 bit is ln 2 nats.'], { need: [] }),
  pz('kv', 'room for the cache', '<p>While writing, a model keeps the keys and values of every earlier token so it need not work them out again.</p>', 'Bytes for that cache: one key and one value per layer, head and token, each head_dim numbers of 2 bytes.',
    S`
def cache_bytes(layers, heads, head_dim, tokens, size=2):
    return ⟪2 * layers * heads * head_dim * tokens * size¦layers * tokens⟫

print(cache_bytes(32, 32, 128, 8000) / 1e9, "GB")
`, [['cache_bytes(1, 1, 4, 10)', 160], ['cache_bytes(2, 8, 64, 100)', 409600]], ['Keys and values make the factor 2.'], { need: [] }),
  pz('greedy', 'greedy is not best', '<p>Taking the likeliest token each time need not give the likeliest sentence.</p>', 'Return the two-token sequence with the highest total probability.',
    S`
first = {"a": 0.6, "b": 0.4}
then = {"a": {"x": 0.5, "y": 0.5},
        "b": {"x": 0.9, "y": 0.1}}

def best():
    ⟪pairs = [(a, b) for a in first for b in then[a]]
    odds = lambda p: first[p[0]] * then[p[0]][p[1]]
    return max(pairs, key=odds)¦a = max(first, key=first.get)
    return a, max(then[a], key=then[a].get)⟫

print(best())
`, [['best()', ['b', 'x'], '0.4 × 0.9 beats 0.6 × 0.5.']], ['Score every pair.'], { need: [] }),
];

export const playground = {
  bench: 'gpt', lang: 'python',
  about: '<p>A tiny GPT and its text are here as <code>tiny.py</code> and <code>tiny.txt</code>. Change the size, the steps and the temperature, or paste in a text of your own.</p>',
  starter: `from tiny import *
torch.manual_seed(0)
model = GPT(d=48, heads=4, layers=2)
print("loss", train(model, text, steps=150))
for t in (0.2, 0.7, 1.5):
    print(t, write(model, "the ", 60, temp=t))
`,
};

export const links = [
  ['Attention Is All You Need', 'https://arxiv.org/abs/1706.03762'], ['BERT', 'https://arxiv.org/abs/1810.04805'],
  ['BPE for translation', 'https://arxiv.org/abs/1508.07909'], ['Kaplan scaling laws', 'https://arxiv.org/abs/2001.08361'],
  ['Chinchilla', 'https://arxiv.org/abs/2203.15556'], ['Chinchilla replication', 'https://arxiv.org/abs/2404.10102'],
  ['LoRA', 'https://arxiv.org/abs/2106.09685'], ['QLoRA', 'https://arxiv.org/abs/2305.14314'], ['DPO', 'https://arxiv.org/abs/2305.18290'],
  ['Constitutional AI', 'https://arxiv.org/abs/2212.08073'], ['RoPE', 'https://arxiv.org/abs/2104.09864'], ['ALiBi', 'https://arxiv.org/abs/2108.12409'],
  ['PyTorch docs', 'https://pytorch.org/docs/stable/index.html'],
];

export const tests = [{ name: 'the little text has no stray letters', run: async () => TXT.files['tiny.txt'].match(/^[a-z .\n]+$/) !== null || 'the text has other characters' }];
