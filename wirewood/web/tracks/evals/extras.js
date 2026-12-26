// Puzzles and playground.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

const p = (id, title, say, task, src, checks, py) => ({ id, title, bench: 'python', lang: 'python', say: `<p>${say}</p>`, task, ...fill(src), ...ask(checks, py) });

export const puzzles = [
  p('split', 'the split that stays put', 'You split data into train and test with a random draw, and every new file reshuffles everything, so test items drift into training.', 'Write <code>is_test(name)</code> so that about one name in five is test, decided by the name alone and the same on every computer.', S`
import hashlib

def is_test(name):
    ⟪digest = hashlib.sha256(name.encode()).digest()
    return int.from_bytes(digest[:8], "big") % 5 == 0¦return len(name) % 5 == 0⟫

names = [f"take{i}" for i in range(1000)]
`, [['150 < sum(map(is_test, names)) < 250', true], ['is_test("take1") == is_test("take1")', true], ['len({is_test(f"abcd{i}") for i in range(50)})', 2, 'Names of one length must not all land on one side.']]),
  p('simpson', 'the better one that scores worse', 'Model B beats model A on easy cases and on hard ones, and still has the lower total. The two were run on different mixes.', 'Write <code>fair_rate(results, mix)</code>: the pass rate each kind would give under a shared mix. Results map a kind to (passed, tried); mix maps a kind to its share.', S`
def fair_rate(results, mix):
    ⟪return sum(mix[k] * p / n for k, (p, n) in results.items())¦return (sum(p for p, n in results.values())
            / sum(n for p, n in results.values()))⟫

A = {"easy": (81, 90), "hard": (2, 10)}
B = {"easy": (10, 10), "hard": (27, 90)}
half = {"easy": 0.5, "hard": 0.5}
`, [['fair_rate(A, half)', 0.55], ['fair_rate(B, half)', 0.65]]),
  p('topk', 'two in three', 'Some graders give one point if the right answer is among the first k guesses.', 'Write <code>top_k(ranked, truth, k)</code>: the share of cases whose truth is in the first k.', S`
def top_k(ranked, truth, k):
    ⟪return sum(t in r[:k] for r, t in zip(ranked, truth)) / len(truth)¦return 0⟫

ranked = [["rain", "fire"], ["tram", "train"],
          ["owl", "dove"]]
truth = ["fire", "tram", "crow"]
`, [['top_k(ranked, truth, 1)', 1 / 3], ['top_k(ranked, truth, 2)', 2 / 3]]),
];

export const playground = {
  bench: 'python', lang: 'python', file: 'mine.py',
  about: '<p>numpy is here. Try how wide an interval is for your own counts.</p>',
  starter: S`import numpy as np

rng = np.random.default_rng()
marks = rng.random(50) < 0.8
means = [rng.choice(marks, len(marks)).mean()
         for _ in range(2000)]
print(marks.mean(), np.percentile(means, [2.5, 97.5]))
`,
};
