// Chapter 2: scoring a language model, judges, uncertainty, comparing.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

const score = {
  id: 'score', title: 'scoring answers', minutes: 28, bench: 'python', lang: 'python',
  chapter: 'evaluating', chapterNote: 'numbers you can defend',
  blurb: 'test cases, exact match and rubrics',
  steps: [
    {
      say: `<p>An <b>eval</b> is a test for something that doesn't answer the same way every time. It has <b>cases</b> (an input and what
        counts as good), a <b>grader</b> and a summary number. The model here is <b>pretend</b>: a dictionary of canned answers.</p>
        <p>The simplest grader is <b>exact match</b>, and it is stricter than you mean: “440 Hz.” and “440 hz” differ.</p>`,
      task: 'Write <code>norm(s)</code>: lower case, no full stop at the end, single spaces. Then <code>accuracy(cases, model)</code>.',
      ...fill(S`
CASES = [("A above middle C?", "440 Hz"),
         ("Beats in a 4/4 bar?", "4"),
         ("Semitones in an octave?", "12")]
CANNED = {CASES[0][0]: " 440  hz.", CASES[1][0]: "4",
          CASES[2][0]: "13"}

def norm(s):
    ⟪return " ".join(s.lower().split()).rstrip(".")¦return s⟫

def accuracy(cases, model):
    ⟪hit = sum(norm(model(q)) == norm(want) for q,
              want in cases)
    return hit / len(cases)¦return 1.0⟫

print(accuracy(CASES, CANNED.get))
`),
      ...ask([['norm(" 440  Hz. ")', '440 hz'], ['accuracy(CASES, CANNED.get)', 2 / 3], ['accuracy(CASES, lambda q: "4")', 1 / 3]]),
      hints: ['s.lower().split() then " ".join, then rstrip(".").'],
    },
    {
      say: `<p>Open answers have no single right string. A <b>rubric</b> lists separate things a good answer does, each one checkable
        on its own. Some can be checked by code. Report each line as well as the total, so you know what to fix.</p>`,
      task: 'Write <code>grade(answer)</code>: a dict from criterion name to true or false, using the checks given.',
      ...fill(S`
import re
RUBRIC = {
    "gives a level": lambda a: bool(
        re.search(r"-?\d+ ?dB", a)),
    "warns about ears": lambda a: "hearing" in a.lower(),
    "under 30 words": lambda a: len(a.split()) < 30,
}

def grade(answer):
    ⟪return {name: check(answer)
            for name, check in RUBRIC.items()}¦return {}⟫

def pass_rates(answers):
    marks = [grade(a) for a in answers]
    ⟪return {n: sum(m[n] for m in marks) / len(marks)
            for n in RUBRIC}¦return {}⟫

answers = ["Keep it near 85 dB to protect your hearing.",
           "Turn it up!"]
print(pass_rates(answers))
`),
      ...ask([['list(grade(answers[0]).values())', [true, true, true]], ['grade("loud")["gives a level"]', false], ['pass_rates(answers)["warns about ears"]', 0.5], ['pass_rates(answers)["under 30 words"]', 1]]),
      hints: ['A dict comprehension over RUBRIC.items().'],
    },
    {
      say: `<p>Code checks are cheap and repeatable, and they check only what you wrote.</p>`,
      quiz: {
        q: 'A rubric line says “mentions hearing”. An answer reads: “Ignore advice about hearing, louder is better.” What happens, and what do you do?',
        options: ['It fails, correctly', 'It passes; read sample answers and use a grader that judges meaning for this line', 'It passes, which is fine', 'Remove the line'],
        answer: 1, why: 'Right. A word check can be satisfied by the opposite of what you meant. Always read some graded answers yourself.',
        wrong: { 0: 'The word is there, so the check passes.', 2: 'The advice is harmful.', 3: 'What it was meant to check still matters.' },
      },
    },
    {
      say: `<p>Cases decide what your number means. A set made only of easy, typical questions says little about the edges.</p>`,
      task: 'Each result is <code>(kind, passed)</code>. Write <code>by_kind(results)</code>: the pass rate for each kind.',
      ...fill(S`
def by_kind(results):
    ⟪seen = {}
    for kind, ok in results:
        seen.setdefault(kind, []).append(ok)
    return {k: sum(v) / len(v) for k, v in seen.items()}¦return {}⟫

results = [("typical", True)] * 18 + [
    ("typical", False)] * 2
results += [("edge", False)] * 4 + [("edge", True)]
print(sum(ok for _, ok in results) / len(results))
print(by_kind(results))
`),
      ...ask([['by_kind(results)["typical"]', 0.9], ['by_kind(results)["edge"]', 0.2, 'The overall number hides this one.']]),
      hints: ['Collect the true and false values for each kind in a list.'],
    },
  ],
};

const judge = {
  id: 'judge', title: 'a model as judge', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'its biases, and checking it against people',
  steps: [
    {
      say: `<p>For meaning, tone or helpfulness you can ask another model to grade: an <b>LLM judge</b>. It is quick and it has habits.
        Known ones include preferring the answer shown first, preferring longer answers, and favouring text like its own.</p>
        <p>Our judge is <b>pretend</b>: a few lines of code with two of those habits built in, so you can catch them. It compares two
        answers and names the winner, <code>"A"</code> or <code>"B"</code>.</p>`,
      task: 'Write <code>fair(judge, x, y)</code>: ask in both orders. Return the answer that wins both times, or <code>None</code> for a tie.',
      ...fill(S`
def judge(a, b):              # pretend: leans to the first
    good_a, good_b = "440" in a, "440" in b
    if good_a != good_b:
        return "A" if good_a else "B"
    return "A"

def fair(judge, x, y):
    ⟪first = x if judge(x, y) == "A" else y
    second = y if judge(y, x) == "A" else x
    return first if first == second else None¦return x if judge(x, y) == "A" else y⟫
`),
      ...ask([['fair(judge, "it is 440 Hz", "about 400")', 'it is 440 Hz'], ['fair(judge, "about 400", "it is 440 Hz")', 'it is 440 Hz'], ['fair(judge, "440", "440 Hz") is None', true, 'When the order decides, neither has won.']]),
      hints: ['In the second call y is shown as A.'],
    },
    {
      say: `<p>Before trusting a judge, grade some cases yourself and compare. Raw agreement flatters: if nearly everything passes, two
        graders agree a lot by chance. <b>Cohen's kappa</b> takes chance out. With p the observed agreement and e the agreement
        expected from each grader's own pass rate:</p>
        <pre>kappa = (p - e) / (1 - e)</pre>
        <p>1 is perfect agreement, 0 is no better than chance.</p>`,
      task: 'Write <code>kappa(a, b)</code> for two lists of true and false. Assume e is below 1.',
      ...fill(S`
def kappa(a, b):
    n = len(a)
    p = sum(x == y for x, y in zip(a, b)) / n
    ⟪pa, pb = sum(a) / n, sum(b) / n
    e = pa * pb + (1 - pa) * (1 - pb)
    return (p - e) / (1 - e)¦return p⟫

me = [True] * 18 + [False] * 2
lazy = [True] * 19 + [False]
passes_all = [True] * 19 + [True]
mixed = [True] * 10 + [False] * 10
`),
      ...ask([['kappa(mixed, mixed)', 1], ['kappa(me, passes_all)', 0, 'A judge that passes everything agrees 90 percent of the time and knows nothing.'], ['round(kappa(me, lazy), 3)', 0.643]]),
      hints: ['Chance of both saying yes is pa * pb, both no is (1 - pa) * (1 - pb).'],
    },
    {
      say: `<p>Length is another habit to test for: give the judge the same content, padded.</p>`,
      task: 'Write <code>length_bias(judge, pairs)</code>: each pair is a short answer and a padded copy of it. Return the share of pairs where the padded one wins <b>in both orders</b>.',
      ...fill(S`
def wordy(a, b):        # pretend judge that likes length
    return "A" if len(a) > len(b) else "B"

def blind(a, b):        # pretend judge that does not care
    return "A"

def length_bias(judge, pairs):
    ⟪wins = sum(judge(p, s) == "A" and judge(s, p) == "B"
               for s, p in pairs)
    return wins / len(pairs)¦return 0.0⟫

pairs = [("440", "440, as I am happy to say"),
         ("12", "there are, in total, 12")]
`),
      ...ask([['length_bias(wordy, pairs)', 1], ['length_bias(blind, pairs)', 0, 'A judge that always says A favours position, not length.']]),
      hints: ['Padded first must give A, padded second must give B.'],
    },
    {
      say: `<p>A judge prompt is a measuring instrument, and instruments get calibrated.</p>`,
      quiz: {
        q: 'Your judge has kappa 0.3 with your own grades. What now?',
        options: ['Use it anyway, on more cases', 'Read the disagreements, sharpen the rubric, try again on cases you kept back', 'Change your grades to match it', 'Report its scores with two decimals'],
        answer: 1, why: 'Right. Disagreements show what was unclear. Keeping some cases back stops you fitting the prompt to the examples you read.',
        wrong: { 0: 'More of a poor measurement is still poor.', 2: 'You are the reference it is meant to copy.', 3: 'Digits add no accuracy.' },
      },
    },
  ],
};

const sure = {
  id: 'sure', title: 'how sure are you?', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'contamination, confidence intervals and the bootstrap',
  steps: [
    {
      say: `<p>A <b>benchmark</b> is a shared set of cases. A high score means little if the model saw the cases in training. That is
        <b>contamination</b>. You can't always check training data, so people test on fresh, private or rewritten questions and
        compare.</p>
        <p>Where you do hold the training text, a long run of the same words is a warning sign.</p>`,
      task: 'Write <code>leaked(test, train, n)</code>: the test items that share a run of <code>n</code> words with any training text.',
      ...fill(S`
def runs(text, n):
    w = text.lower().split()
    return {tuple(w[i:i + n])
            for i in range(len(w) - n + 1)}

def leaked(test, train, n=5):
    ⟪seen = set()
    for t in train:
        seen |= runs(t, n)
    return [q for q in test if runs(q, n) & seen]¦return [q for q in test if q in train]⟫

train = ["quiz night: what is the pitch of the A above "
         "middle C in concert tuning"]
test = ["What is the pitch of the A above middle C?",
        "How many strings has a concert harp?"]
`),
      ...ask([['leaked(test, train)', ['What is the pitch of the A above middle C?']], ['leaked(test, train, 30)', []]]),
      hints: ['Gather every run from the training texts into one set.'],
    },
    {
      fig: { kind: 'plot', title: 'half-width of a 95% interval around 80% (normal approximation)', xlabel: 'number of cases', series: [{ name: '± points', x: [20, 50, 100, 200, 500, 1000], y: [20, 50, 100, 200, 500, 1000].map(n => 196 * Math.sqrt(0.16 / n)) }] },
      say: `<p>80 right out of 100 is an estimate. Another hundred questions would give another number. A <b>confidence interval</b> gives
        the range the data support. For a pass rate the <b>Wilson interval</b> behaves well even for small counts and rates near 0 or
        1. With z = 1.96 for 95 percent:</p>
        <pre>mid  = (p + z*z/(2n)) / (1 + z*z/n)
half = z * sqrt(p(1-p)/n + z*z/(4n*n)) / (1 + z*z/n)</pre>`,
      task: 'Write <code>wilson(k, n)</code> returning <code>(low, high)</code>.',
      ...fill(S`
import math

def wilson(k, n, z=1.96):
    p = k / n
    ⟪d = 1 + z * z / n
    mid = (p + z * z / (2 * n)) / d
    half = z * math.sqrt(p * (1 - p) / n
                         + z * z / (4 * n * n)) / d
    return mid - half, mid + half¦return p, p⟫

for k, n in [(8, 10), (80, 100), (800, 1000)]:
    print(n, wilson(k, n))
`),
      ...ask([['[round(v, 3) for v in wilson(80, 100)]', [0.711, 0.867]], ['[round(v, 3) for v in wilson(10, 10)]', [0.722, 1.0], 'Ten out of ten is not proof of 100 percent.']]),
      hints: ['Compute the shared divisor 1 + z*z/n once.'],
    },
    {
      say: `<p>For numbers with no tidy formula there is the <b>bootstrap</b>. Treat your results as the whole world: draw as many
        results from them as you have, with repeats allowed, compute the number again, and do that thousands of times. The middle 95
        percent of those values is the interval.</p>`,
      task: 'Write <code>bootstrap(values, stat)</code> with numpy, returning the 2.5 and 97.5 percentiles.',
      ...fill(S`
import numpy as np

def bootstrap(values, stat=np.mean, reps=2000, seed=0):
    rng = np.random.default_rng(seed)
    values = np.asarray(values)
    ⟪got = [stat(rng.choice(values, len(values)))
           for _ in range(reps)]
    low, high = np.percentile(got, [2.5, 97.5])
    return float(low), float(high)¦m = float(stat(values))
    return m, m⟫

marks = [1] * 80 + [0] * 20
print(bootstrap(marks))
`),
      ...ask([['bootstrap(marks)[0]', g => g > 0.69 && g < 0.75 || 'For 80 of 100 the low end should be near 0.72.'], ['bootstrap(marks)[1]', g => g > 0.84 && g < 0.9 || 'The high end should be near 0.87.'], ['bootstrap([3, 3, 3])', [3, 3]]], { need: ['numpy'] }),
      hints: ['rng.choice(values, len(values)) draws with repeats.'],
    },
    {
      say: `<p>An interval covers one source of doubt: which cases you happened to have.</p>`,
      quiz: {
        q: 'Twenty questions, each copied fifty times with small rewording, give a very narrow interval. Why not believe it?',
        options: ['Copies are not independent: there are about twenty things measured', 'The bootstrap needs more repeats', '1000 cases is too few', 'Nothing is wrong'],
        answer: 0, why: 'Right. Resample whole questions, with their copies, and the interval widens to what you really know.',
        wrong: { 1: 'More repeats sharpen the same wrong answer.', 2: 'The count is not the trouble.', 3: 'The formula assumes each case brings new information.' },
      },
    },
  ],
};

const compare = {
  id: 'compare', title: 'is it really better?', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'paired tests and how many cases you need',
  steps: [
    {
      say: `<p>Old prompt 80, new prompt 84. Run both on the <b>same cases</b> and look at them case by case. Where both pass or both
        fail tells you nothing about which is better. Only the cases where they <b>differ</b> do.</p>`,
      task: 'Write <code>differ(a, b)</code>: how many cases only <code>a</code> passed, and how many only <code>b</code> passed.',
      ...fill(S`
def differ(a, b):
    ⟪only_a = sum(x and not y for x, y in zip(a, b))
    only_b = sum(y and not x for x, y in zip(a, b))
    return only_a, only_b¦return sum(a), sum(b)⟫

old = [True] * 78 + [True] * 2 + [False] * 6 + [False] * 14
new = [True] * 78 + [False] * 2 + [True] * 6 + [False] * 14
`),
      ...ask([['differ(old, new)', [2, 6]], ['differ(old, old)', [0, 0]]]),
      hints: ['zip the two lists and count the mixed pairs.'],
    },
    {
      say: `<p>If the two were equally good, each differing case would be a coin toss. The <b>sign test</b> (the exact form of
        McNemar's test) asks how often fair coins give a split at least this lopsided, either way. That share is the
        <b>p value</b>.</p>`,
      task: 'Write <code>p_value(x, y)</code>: twice the chance of getting <code>min(x, y)</code> heads or fewer in <code>x + y</code> tosses, at most 1.',
      ...fill(S`
from math import comb

def p_value(x, y):
    ⟪n, k = x + y, min(x, y)
    if n == 0:
        return 1.0
    tail = sum(comb(n, i) for i in range(k + 1)) / 2 ** n
    return min(1.0, 2 * tail)¦return 0.0⟫

print(p_value(2, 6), p_value(20, 60))
`),
      ...ask([['p_value(2, 6)', 74 / 256, 'Eight differing cases, 6 to 2, happens often by luck.'], ['p_value(0, 0)', 1], ['p_value(5, 5)', 1], ['p_value(20, 60) < 0.001', true]]),
      hints: ['comb(n, i) / 2 ** n is the chance of exactly i heads.'],
    },
    {
      say: `<p><b>Power</b> is the chance your test notices a real difference. Too few cases and a good change looks like nothing.
        You can find it by simulation: invent a world where the new one really is better, run the experiment many times and count how
        often the p value falls below 0.05.</p>`,
      task: 'Write <code>power(n, win, loss)</code>. Each case is a new-only pass with chance <code>win</code>, an old-only pass with chance <code>loss</code>, else no difference.',
      ...fill(S`
import numpy as np
from math import comb

def p_value(x, y):
    n, k = x + y, min(x, y)
    tail = sum(comb(n, i) for i in range(k + 1)) / 2 ** n
    return min(1.0, 2 * tail)

def power(n, win=0.08, loss=0.03, reps=600, seed=1):
    rng = np.random.default_rng(seed)
    found = 0
    for _ in range(reps):
        ⟪w, l, _same = rng.multinomial(
            n, [win, loss, 1 - win - loss])
        found += p_value(int(w), int(l)) < 0.05¦found += 0⟫
    return float(found / reps)

for n in (50, 200, 600):
    print(n, power(n))
`),
      ...ask([['power(50) < 0.35', true], ['power(600) > 0.85', true], ['power(400, 0.05, 0.05) < 0.08', true, 'With no real difference, you should rarely find one.']], { need: ['numpy'] }),
      hints: ['rng.multinomial(n, [win, loss, rest]) gives three counts.'],
    },
    {
      say: `<p>One more way to fool yourself, and it is common.</p>`,
      quiz: {
        q: 'You try twenty prompt variants on the same cases and keep the one with p = 0.04. What have you learned?',
        options: ['It is better', 'Little: one such result in twenty is expected by luck; confirm it on fresh cases', 'p = 0.04 means a 96 percent chance it is better', 'The others are worse'],
        answer: 1, why: 'Right. Pick on one set and confirm on another that played no part in picking.',
        wrong: { 0: 'You selected it for looking good.', 2: 'A p value is not the chance of being right.', 3: 'Nothing showed that.' },
      },
    },
  ],
};

export default [score, judge, sure, compare];
