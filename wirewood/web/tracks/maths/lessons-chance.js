// maths, chapter 4: chance. What to believe, how sure to be, and how surprised.
import { S, ask, eq } from './lib.js';
import { play } from './figs.js';
import { fill } from '../../core/fill.js';
const py = (src, list, o) => ({ ...fill(src), ...ask(list, o) });

const chance = {
  id: 'chance', title: 'what an alarm is worth', minutes: 28, bench: 'python', lang: 'python', chapter: 'chance',
  chapterNote: 'counting what can happen, and being honest about how sure you are',
  blurb: 'probability, conditions, and Bayes turning a question around',
  steps: [
    {
      say: `<p>A <b>probability</b> is a share of all the things that could happen, from 0 (never) to 1 (always). A step sequencer that
        fires a step 3 times in 4 has probability 0.75 there.</p>
        <p>You can get at one in two ways. <b>Count</b>, when every outcome is equally likely: 2 of the 6 faces of a die are above 4,
        so 2/6. Or <b>try it many times</b> and see what share came out. The second way is called <b>Monte Carlo</b>, and it works
        when counting is too hard.</p>
        <p>Two rules do most of the work. For things that don't affect each other (<b>independent</b>), "both" is a product:
        P(A and B) = P(A) · P(B). And "at least one" is easiest from behind: 1 − P(none).</p>`,
      task: 'Four steps each fire with probability p. Write <code>any_of(p, n)</code>, the chance that at least one of n fires, and <code>tried(p, n, times)</code>, the same by trying.',
      ...py(S`
import random

def any_of(p, n):
    ⟪return 1 - (1 - p) ** n¦return 0⟫

def tried(p, n, times):
    random.seed(1)
    hits = 0
    for _ in range(times):
        steps = [random.random() < p for _ in range(n)]
        ⟪hits += any(steps)¦pass          # count it if one of them fired⟫
    return hits / times

print(any_of(0.25, 4), tried(0.25, 4, 20000))
`, [['any_of(0.25, 4)', 0.68359375, 'None of them fires with chance 0.75 · 0.75 · 0.75 · 0.75.'], ['any_of(1, 2)', 1], ['any_of(0, 5)', 0],
        ['tried(0.25, 4, 20000)', v => Math.abs(v - 0.6836) < 0.015 || `Trying gave ${v}; it should come out near 0.68. Count a round once, however many steps fired.`]]),
      hints: ['The chance that one step stays silent is 1 − p. All n silent: that, n times multiplied.', '<code>any(steps)</code> is True when at least one is. True counts as 1.'],
    },
    {
      say: `<p>Now a <b>condition</b>. P(A | B), said "A given B", is the share of A <em>among the cases where B happened</em>. You throw
        away every case without B and count again:</p>
        ${eq('P(A | B) = P(A and B) / P(B)')}
        <p>Which side of the bar a thing is on matters enormously. Nearly every clip of a nightingale was recorded at night. Very few
        clips recorded at night have a nightingale.</p>`,
      task: 'Write <code>given(clips, a, b)</code>: the share of clips with tag a among those with tag b. If nothing has tag b, there is no answer: return <code>None</code>.',
      ...py(S`
clips = [
    {"night", "nightingale"}, {"night"}, {"night", "rain"},
    {"night"}, {"day", "rain"}, {"day"}, {"day", "tram"},
    {"night", "tram"}, {"night"}, {"day"},
]

def given(clips, a, b):
    ⟪kept = [c for c in clips if b in c]
    if not kept:
        return None
    return sum(a in c for c in kept) / len(kept)¦return sum(a in c for c in clips) / len(clips)⟫

print(given(clips, "night", "nightingale"))
print(given(clips, "nightingale", "night"))
`, [['given(clips, "night", "nightingale")', 1], ['given(clips, "nightingale", "night")', 1 / 6, 'First keep only the clips with tag b, then look for a in those.'], ['given(clips, "rain", "day")', 0.25],
        ['given(clips, "rain", "snow") is None', true, 'No clip has snow, so there is nothing to take a share of.']]),
      hints: ['<code>kept = [c for c in clips if b in c]</code>', 'Then the share of those that also contain a.'],
    },
    {
      bench: 'play', fig: play('alarm'),
      say: `<p>You leave a recorder in a wood for a month. A detector listens for a rare bird. It hears 95% of the clips that have the
        bird, and goes off wrongly in 20% of the rest. That sounds decent.</p>
        <p>The bird is in 2% of the clips. When the detector goes off, how likely is the bird? Look at the areas: the thin strip is
        nearly all orange, but the wide part's blue is far larger.</p>
        <p>The share of clips that have the bird to begin with is the <b>base rate</b>. Forgetting it is the best known mistake in all of
        probability.</p>`,
      task: 'Leave the bird as rare as it is (2% or less). Get the detector to be right at least three times in four when it goes off.',
      check: v => v['how common'] > 0.0205 ? 'You made the bird common. It is rare: bring it back to 0.02 or less and improve the detector.' : v.right >= 0.75 ? true : `It is right ${Math.round(100 * v.right)}% of the time. Which slider moves that most?`,
      hints: ['Hearing more of the birds hardly helps: that strip is nearly full.', 'False alarms have to go below about 0.006.'],
      solution: { 'how common': 0.02, 'heard when there': 0.95, 'false alarms': 0.005 },
    },
    {
      say: `<p>What you did with areas is <b>Bayes' rule</b>. It turns P(alarm | bird), which the maker of the detector can tell you, into
        P(bird | alarm), which is what you want:</p>
        ${eq('P(bird | alarm) = P(alarm | bird) · P(bird) / P(alarm)', 'and P(alarm) is both kinds of alarm together')}
        <p>The belief before the alarm is the <b>prior</b>, the one after it the <b>posterior</b>. The posterior can be the prior for the next
        piece of evidence. Two alarms from two <em>independent</em> microphones say much more than one.</p>`,
      task: 'Write <code>update(prior, hit, false)</code> for one alarm, and <code>after(prior, hit, false, n)</code> for n independent ones.',
      ...py(S`
def update(prior, hit, false):
    ⟪seen = prior * hit
    wrong = (1 - prior) * false
    return seen / (seen + wrong)¦return hit⟫

def after(prior, hit, false, n):
    ⟪for _ in range(n):
        prior = update(prior, hit, false)
    return prior¦return update(prior, hit, false)⟫

for n in range(4):
    print(n, after(0.02, 0.95, 0.2, n))
`, [['update(0.02, 0.95, 0.2)', 0.0883720930, 'Rightly heard, over all the alarms: rightly and wrongly heard.'], ['update(0.5, 0.9, 0.1)', 0.9], ['after(0.02, 0.95, 0.2, 0)', 0.02, 'No alarm: the belief stays the prior.'], ['after(0.02, 0.95, 0.2, 3)', 0.6862412, 'The posterior of one alarm is the prior of the next.', 1e-5]]),
      hints: ['Rightly heard: <code>prior * hit</code>. Wrongly heard: <code>(1 - prior) * false</code>.', 'In a loop: <code>prior = update(prior, hit, false)</code>.'],
    },
    {
      say: `<p>That calculation multiplied. It was allowed to because the microphones were independent. The same mistake turns up in papers,
        courtrooms and dashboards.</p>`,
      quiz: { q: 'The same detector runs three times on the <em>same</em> clip and goes off three times. How sure are you now?',
        options: ['As sure as after three microphones, about 69%', 'As sure as after one alarm, about 9%', 'Completely sure: three out of three', 'Less sure than after one'], answer: 1,
        why: 'The same clip through the same program gives the same answer. The second and third runs told you nothing. Independence is a claim about the world, never a free gift.',
        wrong: { 0: 'That product needs three independent alarms. What could make the second run differ from the first?', 2: 'Three out of three of what? A tram that fools it once fools it every time.', 3: 'It didn\'t count against the bird either.' } },
    },
  ],
  outro: 'Before you believe any alarm, ask how common the thing is.',
};

const spread = {
  id: 'spread', title: 'middles and spreads', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'mean, variance, the bell, why averages make bells, and things that move together',
  steps: [
    {
      say: `<p>Measure the same hammer strike 400 times and you get 400 numbers. Two of them say most of it. The <b>mean</b> is the
        middle. The <b>variance</b> is the average squared distance from it, and its square root, the <b>standard deviation</b> (σ, "sigma"), is a
        typical distance in the units you measured in.</p>
        <p>When all you have is a <b>sample</b>, dividing by n comes out a little too small: the mean was fitted to those same numbers,
        so they lie closer to it than to the true middle. Dividing by n − 1 repairs that on average.</p>`,
      task: 'Write <code>variance(xs, sample)</code>, with n − 1 when <code>sample</code> is True.',
      ...py(S`
import random

def mean(xs):
    return sum(xs) / len(xs)

def variance(xs, sample=False):
    ⟪m = mean(xs)
    n = len(xs) - 1 if sample else len(xs)
    return sum((x - m) ** 2 for x in xs) / n¦return 0⟫

# true variance 1: average what samples of 4 say
random.seed(2)
rolls = [[random.gauss(0, 1) for _ in range(4)]
         for _ in range(5000)]
print("by n    ", mean([variance(r) for r in rolls]))
print("by n - 1", mean([variance(r, True) for r in rolls]))
`, [['variance([1, 2, 3, 4])', 1.25], ['variance([1, 2, 3, 4], True)', 5 / 3], ['variance([7, 7])', 0]]),
      hints: ['The mean first, then the mean of <code>(x - m) ** 2</code>.'],
    },
    {
      bench: 'play', fig: play('bell'),
      say: `<p>The bell curve, or <b>normal distribution</b>, is set by exactly those two numbers. About 68% of it lies within one σ of the
        middle, 95% within two and 99.7% within three. Its height is a <b>density</b>: the chance is the <em>area</em> over a stretch, so a narrow bell can be
        higher than 1.</p>`,
      task: 'Lay the bell over the measurements: the right middle and the right spread.',
      check: v => Math.abs(v.middle - 1.5) > 0.16 ? 'The middle is off: slide it to where the bars are highest.' : Math.abs(v.spread - 0.7) > 0.11 ? (v.spread > 0.7 ? 'Too wide: it puts chance where no strike ever fell.' : 'Too narrow: strikes at the edges would be next to impossible.') : true,
      hints: ['Middle first, then spread.', 'About 1.5 and 0.7.'], solution: { middle: 1.5, spread: 0.7 },
    },
    {
      say: `<p>Why is the bell everywhere? Because so many things are sums of small independent pushes, and <b>sums of many independent things become
        bells</b>, whatever shape the things had. That is the <b>central limit theorem</b>.</p>
        <p>Variances of independent things add. So the mean of n of them has variance σ²/n, and spread</p>
        ${eq('σ / √n', 'the <b>standard error</b> of a mean: four times the data, half the wobble')}`,
      task: 'Write <code>means(n, times)</code>: a list with the mean of n dice, <code>times</code> times over. Then watch the shape as n grows.',
      ...py(S`
import random, show

def die():
    return random.randint(1, 6)

def means(n, times):
    random.seed(3)
    ⟪return [sum(die() for _ in range(n)) / n
            for _ in range(times)]¦return [die() for _ in range(times)]⟫

def sd(xs):
    m = sum(xs) / len(xs)
    return (sum((x - m) ** 2 for x in xs) / len(xs)) ** 0.5

for n in (1, 2, 16):
    got = means(n, 4000)
    bins = [0] * 21
    for x in got:
        bins[round((x - 1) * 4)] += 1
    names = [1 + k / 4 for k in range(21)]
    show.bars(bins, names, title=f"{n} dice, sd {sd(got):.2f}")
`, [['len(means(5, 300))', 300], ['sd(means(1, 4000))', v => Math.abs(v - 1.708) < 0.05 || `One die should spread about 1.71, this spreads ${v}.`],
        ['sd(means(16, 4000))', v => Math.abs(v - 0.427) < 0.02 || `The mean of 16 dice should spread 1.708 / 4, about 0.43. This spreads ${(+v).toFixed(2)}.`, 'Each entry is one mean of n dice.']]),
      hints: ['One entry: <code>sum(die() for _ in range(n)) / n</code>.', 'A list of those, <code>times</code> long.'],
    },
    {
      bench: 'play', fig: play('cloud'),
      say: `<p>Two measurements can move together: longer strings, lower notes. <b>Covariance</b> is the mean of (x − its mean)(y − its mean):
        positive when they go up together. Divide by both spreads and you get the <b>correlation</b>, from −1 to 1.</p>
        <p>With several measurements you put every pair in a <b>covariance matrix</b>. It is symmetric, and its eigenvectors are the long and
        short axes of the cloud. Finding them has a name you may have heard, <b>PCA</b>.</p>`,
      task: 'Fit the two rings to the cloud: the spread across, the spread up, and how much they go together.',
      check: v => Math.abs(v.across - 1.6) > 0.26 ? 'Look at left and right only: the outer ring is two spreads out and should hold most of the dots.' : Math.abs(v.up - 0.8) > 0.21 ? 'Now up and down only: the outer ring should just hold them.' : Math.abs(v.together + 0.7) > 0.21 ? 'The rings lean the wrong way, or not as much as the cloud does.' : true,
      hints: ['When dots further right are lower, the two go together negatively.', 'About 1.6, 0.8 and −0.7.'], solution: { across: 1.6, up: 0.8, together: -0.7 },
    },
    {
      say: `<p>Correlation only sees straight lines, and it never says why.</p>`,
      quiz: { q: 'Across 500 songs, y = x² exactly, with x spread evenly from −1 to 1. What is the correlation of x and y?',
        options: ['1: y is completely decided by x', 'About 0', '0.5', 'It can\'t be worked out'], answer: 1,
        why: 'Going up on the right is cancelled by going down on the left. No correlation doesn\'t mean no connection. Always plot the dots.',
        wrong: { 0: 'It is decided by x, but not along a line. What does the left half do to the sum?', 2: 'Try three points: −1, 0 and 1.', 3: 'It can: the mean of x times (y − mean y).' } },
    },
  ],
  outro: 'A mean without a spread is half a measurement.',
};

const likely = {
  id: 'likely', title: 'the story that fits best', minutes: 26, bench: 'python', lang: 'python',
  blurb: 'likelihood, why everybody takes logs, and where squared error comes from',
  steps: [
    {
      bench: 'play', fig: play('coin'),
      say: `<p>You throw a bent coin 10 times: 7 heads. What is its p? Turn the question round. For every p you can say how likely
        it makes <em>what you saw</em>: p·p·p·p·p·p·p·(1 − p)(1 − p)(1 − p). As a function of p, that's the <b>likelihood</b>. The p that makes it
        largest is the <b>maximum likelihood estimate</b>.</p>
        <p>The figure shows its logarithm. A log turns the product into a sum and keeps the top in the same place.</p>`,
      task: 'Find the p that makes these ten throws most likely.',
      check: v => Math.abs(v.p - 0.7) < 0.0101 ? true : v.p < 0.7 ? 'It can still go higher, to the right.' : 'You passed the top.',
      hints: ['It is the share of heads you saw.'], solution: { p: 0.7 },
    },
    {
      say: `<p>Logs aren't only convenient. Multiply a thousand chances and the computer runs out of small numbers: the
        product becomes 0, for every p. That is <b>underflow</b>. Sums of logs don't have it.</p>
        <p>By habit it is flipped, so that better is lower: the <b>negative log likelihood</b>, or NLL.</p>`,
      task: 'This tries to find p for 2,000 throws and says 0.01. Find out why, and repair <code>nll</code>.',
      ...py(S`
import math

throws = [1, 1, 1, 0, 1, 0, 1, 1, 0, 1] * 200

def nll(p, throws):
    ⟪return -sum(math.log(p if t else 1 - p)
                for t in throws)¦like = 1
    for t in throws:
        like = like * (p if t else 1 - p)
    return -like⟫

tries = [k / 100 for k in range(1, 100)]
best = min(tries, key=lambda p: nll(p, throws))
print("best p:", best)
`, [['best', 0.7, 'Print <code>nll(0.7, throws)</code>: what is left of the product?'], ['nll(0.5, [1, 0])', 1.3862943611, 'Minus the sum of the logs.'], ['nll(0.9, [1])', 0.1053605157]]),
      hints: ['2,000 numbers below 1 multiplied give exactly 0.0 here.', 'Add <code>math.log(...)</code> of each factor, and put a minus in front.'],
    },
    {
      say: `<p>Now a surprise. Say your measurements are a line plus bell-shaped noise. The log of the bell at y is</p>
        ${eq('−(y − guess)² / 2σ² − log(σ √2π)')}
        <p>The second part doesn't depend on the guess. So the most likely line is the one with the smallest <b>sum of squared errors</b>.
        Squared error isn't a taste, it is the claim "my noise is a bell". If your data has wild outliers the claim is false,
        and one of them can drag the line away.</p>`,
      task: 'Write <code>score(guess, ys, sd)</code>, the NLL of bell noise around one number. See which guess wins, with and without the outlier.',
      ...py(S`
import math

def score(guess, ys, sd=1):
    ⟪return sum((y - guess) ** 2 / (2 * sd ** 2)
               + math.log(sd * math.sqrt(2 * math.pi))
               for y in ys)¦return 0⟫

def best(ys):
    return min((k / 100 for k in range(0, 2001)),
               key=lambda g: score(g, ys))

ys = [4.0, 4.2, 3.9, 4.1]
print(best(ys), best(ys + [19.0]))
`, [['score(0, [0])', 0.9189385332, 'For y equal to the guess only log(σ√2π) is left.'], ['score(1, [3], 2)', 2.1120857, 'Squared distance over 2σ², plus the log.', 1e-6], ['best(ys)', 4.05, 'It should be the mean.'], ['best(ys + [19.0])', 7.04]]),
      hints: ['One term: <code>(y - guess) ** 2 / (2 * sd ** 2) + math.log(sd * math.sqrt(2 * math.pi))</code>'],
    },
    {
      say: '<p>So each loss hides a belief about the noise. A bell gives squared error. Noise with long tails, the Laplace kind, gives absolute error.</p>',
      quiz: { q: 'You estimate one number from takes in which now and then a door slams. Which number do you report?',
        options: ['The mean, the least squares answer', 'The median, the least absolute error answer', 'The largest', 'The mean of only the takes you like'], answer: 1,
        why: 'A slam can pull a mean as far as it likes. The median only counts how many lie on each side.',
        wrong: { 0: 'You just saw one 19 move it from 4 to 7.', 2: 'That is the slam.', 3: 'Choosing after you looked is how people fool themselves. Decide the rule first.' } },
    },
  ],
  outro: 'Training a model is this lesson: find the numbers that make the data least surprising.',
};

const sure = {
  id: 'sure', title: 'is it real, or luck?', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'the bootstrap, shuffling as a test, power, and the ways to fool yourself',
  steps: [
    {
      say: `<p>Your detector got 41 of 50 clips right: 82%. Another fifty would have given another number. How different? You can't
        record fifty more, but you can <b>draw 50 from the ones you have, with putting back</b>, and do it a thousand times. That is the
        <b>bootstrap</b>. The middle 95% of what comes out is a <b>95% confidence interval</b>.</p>
        <p>What the 95% means: do this whole routine on many data sets, and about 95% of the intervals hold the truth. It's a promise about
        the routine.</p>`,
      task: 'Write <code>interval(xs)</code>: the ends of the middle 95% of 2,000 resampled means.',
      ...py(S`
import random

right = [1] * 41 + [0] * 9

def interval(xs, times=2000):
    random.seed(4)
    means = []
    for _ in range(times):
        ⟪again = random.choices(xs, k=len(xs))¦again = xs⟫
        means.append(sum(again) / len(again))
    means.sort()
    ⟪return [means[int(0.025 * times)],
            means[int(0.975 * times)]]¦return [means[0], means[-1]]⟫

print(interval(right))
`, [['interval(right)', v => !Array.isArray(v) || v.length !== 2 ? 'Give back a list with the low end and the high end.' : v[0] === v[1] ? 'Both ends are the same: every round drew the same clips. Draw with putting back.' : Math.abs(v[0] - 0.71) < 0.025 && Math.abs(v[1] - 0.92) < 0.025 ? true : `The ends came out at ${v.map(x => (+x).toFixed(2)).join(' and ')}. About 0.71 and 0.92 is expected: cut 2.5% off each side.`]]),
      hints: ['<code>random.choices(xs, k=len(xs))</code> draws with putting back.', 'After sorting, the entries at 2.5% and 97.5% of the way.'],
    },
    {
      say: `<p>Two versions of a mix, 12 listeners each, marks out of ten. B is 1.1 better on average. Luck?</p>
        <p>Suppose the version made no difference. Then the labels A and B are only stickers, and any way of sticking them is as good. So
        shuffle the stickers many times and count how often the difference is at least as large as the one you saw. That
        share is the <b>p-value</b>, and this is a <b>permutation test</b>.</p>
        <p>A small p says: this would be rare if there were no difference. It doesn't say how likely the difference is, and it doesn't say the difference
        matters.</p>`,
      task: 'Finish <code>pvalue(a, b)</code>. Count differences in either direction.',
      ...py(S`
import random

a = [5, 6, 6, 7, 5, 6, 4, 7, 6, 5, 6, 6]
b = [7, 6, 8, 7, 6, 8, 7, 5, 8, 7, 6, 7]

def mean(xs):
    return sum(xs) / len(xs)

def pvalue(a, b, times=4000):
    random.seed(5)
    seen = abs(mean(b) - mean(a))
    both, hits = a + b, 0
    for _ in range(times):
        ⟪random.shuffle(both)
        gap = mean(both[:len(a)]) - mean(both[len(a):])
        hits += abs(gap) >= seen - 1e-9¦pass⟫
    return hits / times

print(mean(b) - mean(a), pvalue(a, b))
`, [['pvalue(a, b)', v => v > 0 && v < 0.02 || `This came to ${v}. It should be small, under 0.02, but not 0.`, 'Shuffle, cut into two groups of the old sizes, compare the gap with the one you saw.'], ['pvalue(a, a)', 1, 'With no gap at all, every shuffle has one at least as large.'], ['pvalue([1, 9, 5, 4], [2, 8, 6, 5])', v => v > 0.5 || `For two groups this alike p should be large. It came to ${v}.`]]),
      hints: ['<code>random.shuffle(both)</code>, then <code>both[:len(a)]</code> and <code>both[len(a):]</code>.', 'Count it when <code>abs(gap) &gt;= seen - 1e-9</code>. The tiny number is for rounding.'],
    },
    {
      bench: 'play', fig: play('power'),
      say: `<p>The other mistake is missing a real difference. The chance of noticing one that is there is the <b>power</b>. It depends on how
        big the difference is, in spreads, and on how many you measured. 80% is a common aim.</p>`,
      task: 'The difference you care about is 0.3 spreads. How many per group for a power of at least 80%, without wasting more than 40 people a group?',
      check: v => Math.abs(v.d - 0.3) > 0.001 ? 'Leave the difference at 0.3: that is the world. Change how many you ask.' : v.power < 0.8 ? `Power is ${Math.round(v.power * 100)}%: you'd miss it too often.` : v.n > 215 ? 'Enough, but more than you need. Come down.' : true,
      hints: ['More than 170, fewer than 180 is the edge.'], solution: { difference: 0.3, 'per group': 180 },
    },
    {
      say: `<p>Test twenty settings that do nothing, and at p &lt; 0.05 you expect one to "work". That is the <b>multiple comparisons</b>
        problem. The bluntest repair divides the limit by the number of tests (<b>Bonferroni</b>).</p>`,
      task: 'Write <code>fluke(tests, limit)</code>, the chance that at least one useless setting passes, and <code>strict(tests, limit)</code>, the limit per test after Bonferroni.',
      ...py(S`
def fluke(tests, limit=0.05):
    ⟪return 1 - (1 - limit) ** tests¦return limit⟫

def strict(tests, limit=0.05):
    ⟪return limit / tests¦return limit⟫

print(fluke(20), fluke(20, strict(20)))
`, [['fluke(1)', 0.05], ['fluke(20)', 0.6415140776, 'At least one: from behind, one minus none.'], ['strict(20)', 0.0025], ['fluke(20, strict(20))', 0.0488301, '', 1e-5]]),
      hints: ['It is <code>any_of</code> from the first lesson of this chapter.'],
    },
    {
      say: '<p>One more way to fool yourself, and it doesn\'t feel like cheating at all.</p>',
      quiz: { q: 'You check p every evening and stop the experiment the first evening it is under 0.05. What happened to your 5% of false alarms?',
        options: ['Nothing: each check is a 5% test', 'It went up, and keeps going up with every look', 'It went down, because you gathered more data', 'It is exactly 5% times the evenings'], answer: 1,
        why: 'Each look is another chance for luck to cross the line. Fix the number of measurements beforehand, or use a method made for looking early (a sequential test).',
        wrong: { 0: 'Each one is, but you stop at the first success.', 2: 'More data helps a test done once, at the end.', 3: 'The looks share most of their data, so it is less than that sum. But the direction is right.' } },
    },
  ],
  outro: 'Decide what you\'ll measure, how many and how you\'ll judge it before you look.',
};

const surprise = {
  id: 'surprise', title: 'counting surprise', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'entropy, cross-entropy, KL and softmax: the loss of every language model',
  steps: [
    {
      bench: 'play', fig: play('bits'),
      say: `<p>How surprised are you by something with probability p? Certain things: not at all. Rare ones: a lot. And two independent surprises should
        add. Only one shape does all of that: −log(p). With the logarithm to base 2 it's counted in <b>bits</b>: a coin is 1 bit, one step
        in 8 is 3 bits.</p>
        <p>The average surprise of a source is its <b>entropy</b>:</p>${eq('H = −Σ p · log₂ p')}
        <p>It is also the fewest bits per symbol any lossless code can reach on average.</p>`,
      task: 'Make a drum pattern of kick, snare, hat and rest with an entropy between 0.9 and 1.1 bits.',
      check: v => v.bits >= 0.9 && v.bits <= 1.1 ? true : v.bits > 1.1 ? `${v.bits.toFixed(2)} bits: still too hard to predict. Favour one or two of them.` : `${v.bits.toFixed(2)} bits: too predictable.`,
      hints: ['Two that are equally likely, and nothing else, is exactly one coin.'], solution: { w: [4, 4, 0, 0] },
    },
    {
      say: `<p>Your model says q, the world does p. The average surprise you'll suffer is the <b>cross-entropy</b>, −Σ p · log q. It is never less than
        the world's own entropy. What you pay extra for being wrong is the <b>KL divergence</b>:</p>
        ${eq('KL(p ‖ q) = Σ p · log(p / q)', 'zero only when q is p; and not the same both ways round')}
        <p>Machine learning uses the natural logarithm, and then it is counted in <b>nats</b>. Same thing, other ruler.</p>`,
      task: 'Write <code>cross(p, q)</code> and <code>kl(p, q)</code> in nats. Where p is 0 a term counts 0.',
      ...py(S`
import math

def cross(p, q):
    ⟪return -sum(a * math.log(b)
                for a, b in zip(p, q) if a > 0)¦return 0⟫

def kl(p, q):
    ⟪return cross(p, q) - cross(p, p)¦return 0⟫

world = [0.5, 0.25, 0.25, 0.0]
model = [0.25, 0.25, 0.25, 0.25]
print(cross(world, model), kl(world, model))
`, [['cross([1, 0], [0.5, 0.5])', 0.6931471806], ['cross(world, model)', 1.3862943611], ['kl(world, model)', 0.3465735903, 'Cross-entropy minus the world\'s own entropy.'], ['kl(world, world)', 0], ['kl([0.9, 0.1], [0.5, 0.5]) != kl([0.5, 0.5], [0.9, 0.1])', true]]),
      hints: ['Skip terms with <code>if a &gt; 0</code>, or log 0 stops you.', 'kl is <code>cross(p, q) - cross(p, p)</code>.'],
    },
    {
      say: `<p>A model doesn't produce probabilities. It produces any numbers at all, called <b>logits</b>. <b>Softmax</b> makes them
        probabilities: e to the power of each, divided by the total.</p>
        ${eq('softmax(z)ₖ = e^zₖ / Σ e^z')}
        <p>Only differences count: add 5 to all and nothing changes. That is lucky, because e^1000 doesn't fit in a computer's number.</p>`,
      task: 'This softmax breaks on large logits. Repair it without changing any answer.',
      ...py(S`
import math, show

def softmax(z):
    ⟪top = max(z)
    e = [math.exp(x - top) for x in z]¦e = [math.exp(x) for x in z]⟫
    return [x / sum(e) for x in e]

z = [2.0, 1.0, 0.0, -1.0]
show.bars(softmax(z), ["la", "le", "lu", "li"])
print(softmax([1000.0, 999.0]))
`, [['softmax([0.0, 0.0])', [0.5, 0.5]], ['softmax([1000.0, 999.0])', [0.7310585786, 0.2689414214], 'Take the largest off all of them first.'], ['softmax([-1000.0, -1000.0])', [0.5, 0.5], 'Now everything became 0. Subtract the largest, whatever its sign.'], ['sum(softmax([3.0, 1.0, 2.0]))', 1]]),
      hints: ['Adding or taking away the same number everywhere changes nothing.', '<code>top = max(z)</code>, then <code>math.exp(x - top)</code>.'],
    },
    {
      say: `<p>Put them together and you have the loss that nearly every classifier and language model is trained on: softmax, then the surprise at the
        right answer. Its gradient is one of the kindest results in the subject:</p>
        ${eq('∂L/∂z = softmax(z) − y', 'what you said, minus what it was')}
        <p>Here y is 1 at the right answer and 0 elsewhere (<b>one-hot</b>).</p>`,
      task: 'Write <code>loss(z, right)</code> and <code>grad(z, right)</code>. The last line checks your gradient by nudging, as you did for slopes.',
      ...py(S`
import math

def softmax(z):
    top = max(z)
    e = [math.exp(x - top) for x in z]
    return [x / sum(e) for x in e]

def loss(z, right):
    ⟪return -math.log(softmax(z)[right])¦return 0⟫

def grad(z, right):
    ⟪return [p - (k == right)
            for k, p in enumerate(softmax(z))]¦return [0 for _ in z]⟫

def nudged(z, right, h=1e-5):
    out = []
    for k in range(len(z)):
        up, down = z[:], z[:]
        up[k] += h
        down[k] -= h
        out.append((loss(up, right) - loss(down, right))
                   / (2 * h))
    return out

z = [2.0, 0.5, -1.0]
print(grad(z, 1))
print(nudged(z, 1))
`, [['loss([0.0, 0.0, 0.0, 0.0], 2)', 1.3862943611, 'Four equal answers: the surprise is log 4.'], ['loss([2.0, 0.5, -1.0], 1)', 1.7413113, 'Minus the log of the probability given to the right answer.', 1e-5], ['max(abs(a - b) for a, b in zip(grad(z, 1), nudged(z, 1))) < 1e-6', true, 'The gradient and the nudges disagree.'], ['max(grad(z, 1)) > 0.5', true]]),
      hints: ['<code>-math.log(softmax(z)[right])</code>', '<code>(k == right)</code> is True or False, and Python subtracts those as 1 and 0.'],
    },
    {
      say: `<p>e to the power of the cross-entropy is the <b>perplexity</b>: "as unsure as between that many equal choices". An untrained model of
        50 symbols should start near a perplexity of 50.</p>`,
      quiz: { q: 'A model of 100 symbols starts training with a loss of 9.2 nats. log(100) is 4.6. What do you make of that?',
        options: ['Normal: it hasn\'t learned anything yet', 'It starts worse than knowing nothing, so it is confidently wrong: look at the starting weights', 'Good: a higher loss leaves more to learn', 'The logarithm must be base 2'], answer: 1,
        why: 'Knowing nothing costs log(100) = 4.6. Twice that needs large logits at wrong places, which nearly always means the starting weights are too big. Checking the first loss is a habit worth having.',
        wrong: { 0: 'A model that knows nothing says 1 in 100 to all. What does that cost?', 2: 'It only means the first stretch is spent unlearning.', 3: 'In bits, knowing nothing is 6.6. That still isn\'t 9.2.' } },
    },
  ],
  outro: 'Arrows, slopes and surprise: with these you can read what a training script does, line by line.',
};

export default [chance, spread, likely, sure, surprise];

export const puzzles = [
  { id: 'maths-monty', title: 'three doors', bench: 'python', lang: 'python',
    say: '<p>A prize is behind one of three doors. You pick one. The host, who knows, opens another that has nothing behind it, and offers you the last door. Swap?</p>',
    task: 'Write <code>play(swap)</code>, which returns True for a win, so that the shares come out right.',
    ...py(S`
import random

def play(swap):
    prize, pick = random.randrange(3), random.randrange(3)
    ⟪opened = next(d for d in range(3)
                  if d != pick and d != prize)
    if swap:
        pick = next(d for d in range(3)
                    if d != pick and d != opened)
    return pick == prize¦return pick == prize⟫

def share(swap, n=9000):
    random.seed(6)
    return sum(play(swap) for _ in range(n)) / n

print(share(False), share(True))
`, [['share(False)', v => Math.abs(v - 1 / 3) < 0.03 || `Staying won ${v}`], ['share(True)', v => Math.abs(v - 2 / 3) < 0.03 || `Swapping won ${v}. Play it out exactly as told.`]]),
    hints: ['The host opens a door that is neither yours nor the prize.', 'Swapping means the one door that is neither yours nor opened.'] },
  { id: 'maths-power', title: 'the strongest direction', bench: 'python', lang: 'python',
    say: '<p>Multiply any arrow by a symmetric matrix again and again, setting its length back to 1 each time, and it turns towards the eigenvector with the largest value. This is <b>power iteration</b>.</p>',
    task: 'Write <code>strongest(m)</code>, giving <code>(value, arrow)</code> for a 2 by 2 matrix, the arrow with length 1 and a positive first part.',
    ...py(S`
def strongest(m, steps=200):
    x, y = 1.0, 0.3
    ⟪for _ in range(steps):
        x, y = (m[0][0] * x + m[0][1] * y,
                m[1][0] * x + m[1][1] * y)
        size = (x * x + y * y) ** 0.5
        x, y = x / size, y / size
    if x < 0:
        x, y = -x, -y
    value = (x * (m[0][0] * x + m[0][1] * y)
             + y * (m[1][0] * x + m[1][1] * y))
    return value, [x, y]¦return 0, [x, y]⟫

print(strongest([[2, 1], [1, 2]]))
`, [['strongest([[2, 1], [1, 2]])[0]', 3], ['strongest([[2, 1], [1, 2]])[1]', [Math.SQRT1_2, Math.SQRT1_2], '', 1e-5], ['strongest([[5, 0], [0, 1]])[0]', 5]]),
    hints: ['When the arrow has settled, the value is arrow · (matrix · arrow).'] },
  { id: 'maths-newton', title: 'a root in five steps', bench: 'python', lang: 'python',
    say: '<p>Newton\'s way to solve f(x) = 0: follow the tangent down to where it hits the axis, and start again from there. x ← x − f(x) / f′(x).</p>',
    task: 'Write <code>root(a)</code>, the square root of a, with only + − * and /, and no more than 40 rounds.',
    ...py(S`
def root(a):
    x = a if a > 1 else 1.0
    ⟪for _ in range(40):
        x = x - (x * x - a) / (2 * x)
    return x¦return x⟫

print(root(2), root(144))
`, [['root(2)', Math.SQRT2], ['root(144)', 12], ['root(0.25)', 0.5]]), hints: ['f(x) = x² − a, so f′(x) = 2x.'] },
];
