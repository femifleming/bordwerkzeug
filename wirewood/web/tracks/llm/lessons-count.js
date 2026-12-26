// Chapter 1: counting. n-gram models, perplexity, tokenization, embeddings.
import { S, eq } from '../maths/lib.js';
import { st, quiz, lesson, TXT, NP } from './kit.js';

const counting = lesson('llm-counting', 'guessing the next letter', 20, 'a language model made of nothing but counting', [
  st(`<p>A <b>language model</b> answers one question: given the text so far, how likely is each thing that could come next?
    Everything in this module is a better way of answering it.</p>
    <p>The simplest answer looks at one letter. After a <code>q</code>, what usually follows? Count every pair of neighbours in
    a text. Such a pair is a <b>bigram</b>.</p>
    <p>The text, <code>tiny.txt</code>, is a few lines about recording rain and playing small halls. Open it above the editor.</p>`,
  'Finish <code>count_pairs</code>: <code>counts[a][b]</code> is how many times letter b came right after letter a.',
  S`
text = open("tiny.txt").read().replace("\n", " ")

def count_pairs(s):
    counts = {}
    for a, b in zip(s, s[1:]):
        ⟪row = counts.setdefault(a, {})
        row[b] = row.get(b, 0) + 1¦pass⟫
    return counts

counts = count_pairs(text)
print(sorted(counts.get("t", {}).items()))
`, [['count_pairs("abab")', v => v.a && v.a.b === 2 && v.b && v.b.a === 1 || 'In "abab", b follows a twice and a follows b once.'], ['count_pairs("aaa")["a"]["a"]', 2]],
  ['<code>counts.setdefault(a, {})</code> gives the row for a, making it if needed.', 'Inside the row: <code>row[b] = row.get(b, 0) + 1</code>.'], TXT),
  st(`<p>Counts become <b>probabilities</b> when each is divided by the total, so that they add up to 1. Which total matters.
    The question is “given that the last letter was a, what comes next?”, so only the row for a counts.</p>`,
  'This runs, and its numbers are far too small. Find why.',
  S`
counts = {"a": {"b": 3, "c": 1}, "b": {"a": 4}}

def next_probs(counts, a):
    row = counts[a]
    total = ⟪sum(row.values())¦sum(sum(r.values()) for r in counts.values())⟫
    return {b: n / total for b, n in row.items()}

print(next_probs(counts, "a"))
`, [['next_probs(counts, "a")["b"]', 0.75, 'After a, b came 3 times out of 4.'], ['sum(next_probs(counts, "b").values())', 1, 'A row of probabilities adds up to 1.']],
  ['Add up the probabilities it prints. What do they come to?'], TXT),
  st(`<p>A model that predicts can also write. Draw a letter according to the probabilities, append it, and ask again. This loop is
    how every language model produces text, the large ones too.</p>
    <p><code>rng.choices(letters, weights)</code> draws one letter, the heavier ones more often. The <b>seed</b> fixes the dice, so a
    run can be repeated.</p>`,
  'Finish <code>write</code> so that each new letter is drawn from the row of the last one.',
  S`
import random
text = open("tiny.txt").read().replace("\n", " ")
counts = {}
for a, b in zip(text, text[1:]):
    row = counts.setdefault(a, {})
    row[b] = row.get(b, 0) + 1

def write(start, n, seed=0):
    rng = random.Random(seed)
    out = start
    for _ in range(n):
        row = counts[⟪out[-1]¦start[0]⟫]
        out += rng.choices(list(row), list(row.values()))[0]
    return out

print(write("t", 200))
`, [['len(write("t", 50))', 51], ['all(b in counts[a] for a, b in zip(write("t", 300), write("t", 300)[1:]))', true, 'Every neighbouring pair in the output should be one the text contains. Which letter chooses the row?']],
  ['The row belongs to the last letter written so far.'], TXT),
  quiz(`<p>The output looks like the text seen through frosted glass: real letter habits, nonsense words.</p>`,
    'Why can this model never learn that “the rain” is likelier than “the raib”?',
    [['It sees one letter of history, so by the time it picks the last letter it has forgotten “the rai”.'],
      ['The text is too short.', 'A million times more text would give better pair counts, and still one letter of memory.'],
      ['It draws at random.', 'Randomness is how it writes. What limits it is what the probabilities are allowed to depend on.']],
    'What a model can condition on is called its <b>context</b>. Here it is one letter. An n-gram model uses n − 1.'),
], { chapter: 'counting', chapterNote: 'from letter pairs to vectors' });

const HELD = S`
import math, random
text = open("tiny.txt").read().replace("\n", " ")
train, held = text[:600], text[600:]
alphabet = sorted(set(text))
def counts_of(s, n):
    c = {}
    for i in range(n - 1, len(s)):
        row = c.setdefault(s[i - n + 1:i], {})
        row[s[i]] = row.get(s[i], 0) + 1
    return c
`;

const surprise = lesson('llm-surprise', 'how surprised was it', 22, 'log loss, perplexity, smoothing and held-out text', [
  st(`<p>To compare two models, ask each how likely it found a real text. A probability of 0.5 for the right letter is good,
    0.01 is a shock. The <b>surprise</b> of one letter is −ln p, and the <b>loss</b> is its average. It is the same
    cross-entropy you trained with before.</p>
    <p><b>Perplexity</b> is e raised to that loss. It reads as “the model was as unsure as if it were choosing evenly between
    this many letters”.</p>
    ${eq('perplexity = exp( −(1/N) Σ ln p<sub>i</sub> )', '“e to the average surprise”')}`,
  'Write <code>perplexity(ps)</code>, where <code>ps</code> holds the probability the model gave to each letter that really came.',
  S`
import math

def perplexity(ps):
    ⟪loss = -sum(math.log(p) for p in ps) / len(ps)
    return math.exp(loss)¦return sum(ps) / len(ps)⟫

print(perplexity([0.5, 0.25, 0.9]))
`, [['perplexity([0.25] * 10)', 4, 'Always a quarter means choosing between four.'], ['perplexity([1.0, 1.0])', 1], ['perplexity([0.5, 0.125])', 4, 'Average the logs, not the probabilities.']],
  ['First the loss: minus the mean of the logs. Then <code>math.exp</code> of it.'], TXT),
  st(`<p>One pair that never appeared in training gets probability 0, and ln 0 is minus infinity: one surprise ruins the whole
    score. The oldest repair is <b>add-k smoothing</b>. Pretend every letter was seen k more times than it was.</p>
    ${eq('p = (count + k) / (total + k × V)', 'V is the size of the alphabet')}`,
  'Write the smoothed probability.',
  S`
def prob(row, ch, V, k):
    """row: {next letter: count} for one context"""
    total = sum(row.values())
    return ⟪(row.get(ch, 0) + k) / (total + k * V)¦row.get(ch, 0) / total⟫

print(prob({"a": 3, "b": 1}, "z", V=26, k=1))
`, [['prob({"a": 3, "b": 1}, "z", 26, 1)', 1 / 30, 'An unseen letter still gets a little.'], ['sum(prob({"a": 3}, c, 3, 0.5) for c in "abc")', 1, 'They must still add up to 1.'], ['prob({}, "a", 4, 1)', 0.25, 'A context never seen knows nothing: every letter is equal.']],
  ['k goes on top once, and V times underneath.'], TXT),
  st(`<p>Now the experiment that matters. Count on the first part of the text, then score on a part the counts never saw: the
    <b>held-out</b> text. Longer context helps at first. Then most contexts were seen once or never, and the model has
    memorised its training text and learned nothing general.</p>`,
  'The loop scores every n on both parts. Set <code>best_n</code> to choose the n a sensible person would use, by code.',
  HELD + S`
def score(c, s, n, k=0.1):
    total = 0
    for i in range(n - 1, len(s)):
        row = c.get(s[i - n + 1:i], {})
        bottom = sum(row.values()) + k * len(alphabet)
        p = (row.get(s[i], 0) + k) / bottom
        total -= math.log(p)
    return math.exp(total / (len(s) - n + 1))

on_train, on_held = {}, {}
for n in range(1, 8):
    c = counts_of(train, n)
    on_train[n] = score(c, train, n)
    on_held[n] = score(c, held, n)

best_n = min(on_held, key=⟪on_held¦on_train⟫.get)
import show
show.lines({"train": list(on_train.values()),
            "held out": list(on_held.values())},
           x=list(on_train), title="perplexity by n")
print("best n:", best_n)
`, [['best_n == min(on_held, key=on_held.get) and best_n < 7', true, 'Which of the two curves says how the model does on new text?']],
  ['The training curve only ever goes down. A score you can get by memorising tells you nothing.'], TXT),
  quiz(`<p>A friend reports perplexity 9 for their model. Yours, on the same file, scores 40, but it predicts whole words.</p>`,
    'Who has the better model?',
    [['It can’t be said: a perplexity per letter and one per word count different things.'],
      ['Your friend, 9 is lower than 40.', 'A word holds several letters. Nine per letter, over five letters, is far worse than 40 per word.'],
      ['You, words are harder.', 'Harder, yes, but that is no measurement. Turn both into total surprise for the same text.']],
    'Compare perplexities only with the same tokenizer and the same text. Otherwise compare bits per byte.'),
]);

const bpe = lesson('llm-tokens', 'tokens', 25, 'byte pair encoding by hand, and the traps it sets', [
  st(`<p>Real models read neither letters nor words but <b>tokens</b>: common chunks. Letters make sequences long. Words leave
    no way to write a new one. <b>Byte pair encoding</b> (BPE) is the usual middle way: start with single characters, find the
    most frequent neighbouring pair, glue it into one token, repeat.</p>`,
  'Write <code>top_pair</code>: the most frequent neighbouring pair in a list of tokens, as a tuple. On a tie, the one that appears first.',
  S`
def top_pair(toks):
    ⟪seen = {}
    for pair in zip(toks, toks[1:]):
        seen[pair] = seen.get(pair, 0) + 1
    return max(seen, key=seen.get)¦return (toks[0], toks[1])⟫

print(top_pair(list("the theme of the thing")))
`, [['top_pair(list("abcbcbc"))', ['b', 'c']], ['top_pair(list("xyzz zz"))', ['z', 'z']]],
  ['Count pairs in a dictionary, with <code>zip(toks, toks[1:])</code>.', '<code>max(d, key=d.get)</code> returns the first of equals.'], TXT),
  st(`<p>Gluing means walking the list and replacing each occurrence of the pair with one token. The trap is overlap: in
    <code>a a a</code> the pair (a, a) is there twice, but the middle letter can only be used once.</p>`,
  'This merge duplicates letters. Repair it.',
  S`
def merge(toks, pair):
    out, i = [], 0
    while i < len(toks):
        if tuple(toks[i:i + 2]) == pair:
            out.append(pair[0] + pair[1])
            i += ⟪2¦1⟫
        else:
            out.append(toks[i])
            i += 1
    return out

print(merge(list("aaab"), ("a", "a")))
`, [['merge(list("aaab"), ("a", "a"))', ['aa', 'a', 'b']], ['"".join(merge(list("banana"), ("a", "n")))', 'banana', 'Joining the tokens must give the text back.']],
  ['After gluing two tokens, how far should <code>i</code> move?'], TXT),
  st(`<p>Training a tokenizer records the merges in order. Encoding new text <b>replays them in that same order</b>. Decoding is
    only joining. A tokenizer that loses or changes a character is broken.</p>`,
  'Write <code>encode</code>: start from characters and apply every learned merge, first learned first.',
  S`
text = open("tiny.txt").read().replace("\n", " ")

def merge(toks, pair):
    out, i = [], 0
    while i < len(toks):
        hit = tuple(toks[i:i + 2]) == pair
        out.append(pair[0] + pair[1] if hit else toks[i])
        i += 2 if hit else 1
    return out

toks, merges = list(text), []
for _ in range(60):
    seen = {}
    for p in zip(toks, toks[1:]):
        seen[p] = seen.get(p, 0) + 1
    best = max(seen, key=seen.get)
    merges.append(best)
    toks = merge(toks, best)

def encode(s):
    t = list(s)
    ⟪for pair in merges:
        t = merge(t, pair)¦⟫
    return t

import show
show.tokens(encode("the rain taps the roof."))
print(len(text), "characters,", len(toks), "tokens")
`, [['"".join(encode("zebras hum")) == "zebras hum"', true], ['encode(text) == toks', true, 'Encoding the training text must give the tokens training ended with.'], ['len(encode("the rain")) < 6', true, 'Common chunks should have become single tokens.']],
  ['Loop over <code>merges</code> in order, merging each into <code>t</code>.'], TXT),
  quiz(`<p>Tokens are where several odd behaviours of chat models begin. Real tokenizers work on bytes, so any text can be
    encoded, and usually keep the space in front of a word, so <code>" rain"</code> and <code>"rain"</code> are different tokens.</p>`,
    'A model is bad at counting the letter r in a word. What is the likeliest reason?',
    [['It receives the word as one or two token numbers, and the letters inside are never shown to it directly.'],
      ['It cannot count at all.', 'It can often count items that each have their own token.'],
      ['The tokenizer deletes letters.', 'Tokenizing is lossless: decoding gives every byte back.']],
    'Other traps of the same family: arithmetic on oddly split numbers, a much higher token cost for languages rare in the tokenizer’s training text, and prompts ending in a space.'),
]);

const embed = lesson('llm-embeddings', 'tokens become arrows', 22, 'embeddings: a vector per token, and what nearness means', [
  st(`<p>A token id is a name tag: token 7 is not “more” than token 3. A network needs numbers that can be near or far, so each
    token gets a row of its own in a table. The row is its <b>embedding</b>, and the table is learned like any other weights.</p>`,
  'Look up the rows for <code>ids</code> in <code>E</code>, without a loop.',
  S`
import numpy as np
E = np.arange(20.0).reshape(5, 4)   # 5 tokens, 4 each
ids = np.array([3, 0, 3])
x = ⟪E[ids]¦ids⟫
print(x.shape)
print(x)
`, [['x.shape', [3, 4], 'Three tokens in, three rows out.'], ['x[0].tolist()', [12, 13, 14, 15]]],
  ['numpy takes an array of indices inside the brackets.']),
  st(`<p>Where do good rows come from? An old idea: a word is known by the company it keeps. Count which words appear next to
    which. Words used alike get rows that point alike, even if they never touch each other.</p>`,
  'Fill <code>C</code>: for each word, add one for its left neighbour and one for its right neighbour.',
  S`
import numpy as np
words = open("tiny.txt").read().replace(".", " .").split()
vocab = sorted(set(words))
at = {w: i for i, w in enumerate(vocab)}
C = np.zeros((len(vocab), len(vocab)))
for a, b in zip(words, words[1:]):
    ⟪C[at[a], at[b]] += 1
    C[at[b], at[a]] += 1¦pass⟫
print(vocab[:12], C.sum())
`, [['bool((C == C.T).all())', true, 'Neighbourhood goes both ways.'], ['float(C.sum()) == 2 * (len(words) - 1)', true, 'Each neighbouring pair should add two counts.']],
  ['<code>C[at[a], at[b]]</code> is the cell for “b seen next to a”.'], { need: ['numpy'], files: TXT.files }),
  st(`<p>“Point alike” is the <b>cosine</b>: the dot product of two arrows after each is made 1 long. 1 means the same direction,
    0 means nothing in common.</p>`,
  'Write <code>nearest(word, E)</code>: the other word whose row has the highest cosine with this one.',
  S`
import numpy as np
vocab = ["rain", "wind", "amp", "fridge"]
E = np.array([[9., 1, 0], [2, .3, 0], [0, 1, 5], [6, 2, 8]])

def nearest(word, E):
    U = ⟪E / np.linalg.norm(E, axis=1, keepdims=True)¦E⟫
    sims = U @ U[vocab.index(word)]
    sims[vocab.index(word)] = -9      # not itself
    return vocab[int(sims.argmax())]

for w in vocab:
    print(w, "->", nearest(w, E))
`, [['nearest("rain", E)', 'wind', 'The longest row is not the nearest one. Make every row 1 long first.'], ['nearest("fridge", E)', 'amp']],
  ['<code>np.linalg.norm(E, axis=1, keepdims=True)</code> gives each row’s length.']),
  quiz(`<p>In a trained model the table gives <code>bank</code> one row, whether it is a river bank or a savings bank.</p>`,
    'What tells the two apart later?',
    [['Layers above the table mix in the surrounding tokens, so the vector for the same token differs by sentence.'],
      ['The tokenizer gives them different ids.', 'The same spelling gets the same id. The tokenizer knows nothing of meaning.'],
      ['Nothing, the model cannot.', 'It can: that mixing is the subject of the next chapter.']],
    'Early methods such as word2vec (2013) stopped at one vector per word. <b>Attention</b> is how a vector takes in its context.'),
]);

export default [counting, surprise, bpe, embed];
