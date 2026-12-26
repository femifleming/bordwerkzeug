// algo, chapter 2 (first part): halving, sorting.
import { py, pre, asks, quiz } from './kit.js';
import { WATCH } from './files.js';

const watch = { 'watch.py': WATCH };

// ------------------------------------------------------------------ halving
const halves = {
  id: 'halves', title: 'halving', minutes: 26, bench: 'python', chapter: 'searching and deciding',
  chapterNote: 'halving, sorting, maps, and choosing well when there are too many choices to try',
  blurb: 'binary search, its two classic bugs, and searching for an answer instead of a thing',
  steps: [
    {
      say: `<p>Think of a number below 1,000. I guess 500, you say "higher". Half the numbers are gone. Ten guesses are always enough,
        because 1,000 halved ten times is less than 1.</p>
        <p><b>Binary search</b> does this with a sorted list. Two fingers, <code>lo</code> and <code>hi</code>, mark the part where the value
        can still be. Look in the middle, and drop the half where it can't be. A million values take 20 looks.</p>
        <p>The list has to be sorted, or "drop that half" is a lie.</p>`,
      task: 'Write <code>search(a, want)</code>: its position, or -1. Here <code>hi</code> is a position that can still hold the value.',
      code: py`
import watch

def search(a, want):
    lo, hi = 0, len(a) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        a.point(lo=lo, mid=mid, hi=hi)     # for the film
        value = a[mid]
        # found? too small? too big?
        break
    return -1

freqs = watch.List([55, 110, 165, 220, 262, 294, 330,
                    392, 440, 494, 587, 660, 880])
print(search(freqs, 587))
freqs.film("looking for 587")
`,
      ...asks([
        ['_s([1, 3, 5, 7], 7)', 3, '', 'search([1, 3, 5, 7], 7)'], ['_s([1, 3, 5, 7], 1)', 0, '', 'search([1, 3, 5, 7], 1)'], ['_s([1, 3, 5, 7], 4)', -1, '', 'search([1, 3, 5, 7], 4)'],
        ['_s([], 4)', -1, '', 'search([], 4)'], ['_s([4], 4)', 0, 'With one value left, lo and hi are the same, and it still has to be looked at.', 'search([4], 4)'],
        ['_all()', true, 'When the value in the middle is too small, the answer is to the right of it: <code>lo = mid + 1</code>.', 'every value in lists of 0 to 20'],
        ['_reads()', v => v <= 24 ? true : `Right answers, but it read ${v} of 100,000 values. Halving takes about 17.`]],
      { files: watch, setup: py`
def _s(a, w): return search(watch.List(a), w)
def _all():
    for n in range(21):
        a = list(range(0, 2 * n, 2))
        for w in range(-1, 2 * n + 1):
            want = a.index(w) if w in a else -1
            if _s(a, w) != want: return [a, w, _s(a, w)]
    return True
def _reads():
    a = watch.List(range(100000)); search(a, 77777)
    return a.reads
` }),
      hints: ['<code>if value == want: return mid</code>', 'Too small: <code>lo = mid + 1</code>. Too big: <code>hi = mid - 1</code>. The middle itself was looked at, so it goes too.'],
      solution: py`
import watch

def search(a, want):
    lo, hi = 0, len(a) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        a.point(lo=lo, mid=mid, hi=hi)     # for the film
        value = a[mid]
        if value == want:
            return mid
        if value < want:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

freqs = watch.List([55, 110, 165, 220, 262, 294, 330,
                    392, 440, 494, 587, 660, 880])
print(search(freqs, 587))
freqs.film("looking for 587")
`,
    },
    {
      say: `<p>Everybody gets binary search wrong at some point, and always in the same places: the edges. This one asks something slightly
        different: <b>where would this value go</b>, so that the list stays sorted? With equal values, before the first of them.</p>
        <p>Here <code>hi</code> starts one <b>past</b> the end, because a new value can go there. The answer is somewhere from lo up to hi,
        and the loop stops when they meet.</p>
        <p>It never finishes on some inputs. Try it by hand with lo = 2 and hi = 3: what is mid, and what is lo afterwards?</p>`,
      task: 'Repair <code>place</code>. The program is stopped after three seconds, so an endless loop does no harm.',
      code: py`
def place(a, value):
    lo, hi = 0, len(a)
    while lo < hi:
        mid = (lo + hi) // 2
        if a[mid] < value:
            lo = mid
        else:
            hi = mid
    return lo

print(place([1, 3, 5], 0))
print(place([1, 3, 5], 4))
`,
      ...asks([
        ['place([1, 3, 5], 4)', 2], ['place([1, 3, 5], 0)', 0], ['place([1, 3, 5], 9)', 3, 'After the last one is a place too.'], ['place([], 1)', 0],
        ['place([2, 2, 2], 2)', 0, 'With equal values: before the first.'], ['place([1, 2, 2, 2, 3], 2)', 1],
        ['_all()', true, 'When <code>a[mid] &lt; value</code>, mid itself can\'t be the place.', 'every value in 200 random lists']],
      { seconds: 3, setup: py`
import random, bisect
def _all():
    rng = random.Random(5)
    for _ in range(200):
        a = sorted(rng.randrange(12) for _ in range(rng.randrange(12)))
        for v in range(-1, 13):
            if place(a, v) != bisect.bisect_left(a, v): return [a, v, place(a, v)]
    return True
` }),
      hints: ['With lo = 2 and hi = 3, mid is 2. Then <code>lo = mid</code> changes nothing, for ever.', 'Every round has to make the part smaller: <code>lo = mid + 1</code>.'],
      solution: py`
def place(a, value):
    lo, hi = 0, len(a)
    while lo < hi:
        mid = (lo + hi) // 2
        if a[mid] < value:
            lo = mid + 1
        else:
            hi = mid
    return lo

print(place([1, 3, 5], 0))
print(place([1, 3, 5], 4))
`,
    },
    quiz(`<p>Two questions settle every binary search. Does the part between lo and hi always contain the answer? And does it get
        <b>smaller every round</b>? The first makes it right, the second makes it stop.</p>`,
      'Which pair belongs together?',
      ['<code>hi = len(a)</code>, <code>while lo &lt;= hi</code>, <code>hi = mid - 1</code>', '<code>hi = len(a)</code>, <code>while lo &lt; hi</code>, <code>hi = mid</code>', '<code>hi = len(a) - 1</code>, <code>while lo &lt; hi</code>, <code>hi = mid - 1</code>'], 1,
      'Yes. hi is one past the part, all the way: at the start, in the test, and when it moves. Pick one meaning for hi and hold on to it.',
      { 0: 'When lo reaches len(a), mid can be len(a), and <code>a[mid]</code> is past the end.', 2: 'Here hi may hold the value, but the loop stops when lo == hi, so the last one is never looked at.' }),
    {
      say: `<p>Python has that function: <code>bisect_left(a, x)</code> from the <code>bisect</code> module, the place before any equal values.
        <code>bisect_right</code> gives the place after them.</p>
        <p>Together they answer range questions on a sorted list. How many recordings are between 60 and 120 seconds? You don't count
        them: you find two places and subtract.</p>`,
      task: 'Write <code>between(a, low, high)</code>: how many values are from low up to and including high.',
      code: py`
from bisect import bisect_left, bisect_right

def between(a, low, high):
    return len([x for x in a if low <= x <= high])

lengths = [12, 40, 60, 60, 75, 90, 120, 120, 121, 300]
print(between(lengths, 60, 120))
`,
      ...asks([
        ['between([12, 40, 60, 60, 75, 90, 120, 120, 121, 300], 60, 120)', 6, 'Both ends count, so the high end needs the place <b>after</b> the last equal value.'], ['between([1, 2, 3], 5, 9)', 0], ['between([1, 2, 2, 2, 3], 2, 2)', 3], ['between([], 0, 1)', 0],
        ['_reads()', v => v <= 60 ? true : `Right, but it read ${v} of 50,000 values. Two halvings need about 32: find both ends with bisect.`]],
      { files: watch, setup: py`
import watch
def _reads():
    a = watch.List(range(50000)); between(a, 1000, 40000)
    return a.reads
` }),
      hints: ['The number is <code>end - start</code>, two places in the list.', 'start is <code>bisect_left(a, low)</code>, end is <code>bisect_right(a, high)</code>.'],
      solution: py`
from bisect import bisect_left, bisect_right

def between(a, low, high):
    return bisect_right(a, high) - bisect_left(a, low)

lengths = [12, 40, 60, 60, 75, 90, 120, 120, 121, 300]
print(between(lengths, 60, 120))
`,
    },
    {
      say: `<p>Now the idea grows up. You want to put an album's songs on <code>k</code> tapes, <b>in order</b>, on tapes as short as possible. How
        short?</p>
        <p>There's no list to search in. But try a length: does it fit on k tapes? If 40 minutes fits, 41 does too. If 30 doesn't, 29
        won't. So the answers are: no, no, no, yes, yes, yes. That's sorted, and you're looking for the first yes.</p>
        <p>This is called <b>searching on the answer</b>. It works whenever checking a guess is easy and the answers flip only once.</p>`,
      task: '<code>fits</code> is done. Write <code>shortest</code> with halving. A tape can never be shorter than the longest song, or longer than all of them together.',
      code: py`
calls = 0

def fits(songs, k, length):
    global calls
    calls += 1
    tapes, used = 1, 0
    for s in songs:
        if used + s > length:       # start a new tape
            tapes, used = tapes + 1, 0
        used += s
    return tapes <= k

def shortest(songs, k):
    length = max(songs)
    while not fits(songs, k, length):
        length += 1
    return length

album = [310, 245, 402, 188, 530, 275, 360, 298]
answer = shortest(album, 3)
print(answer, "seconds, after", calls, "tries")
`,
      ...asks([
        ['shortest([310, 245, 402, 188, 530, 275, 360, 298], 3)', 957], ['shortest([5, 5, 5], 1)', 15, 'One tape holds everything.'], ['shortest([5, 9, 5], 3)', 9], ['shortest([5, 9, 5], 10)', 9, 'More tapes than songs: the longest song decides.'],
        ['_same()', true, 'You want the <b>smallest</b> length that fits: when it fits, keep it as a candidate and look lower.', '150 random albums'],
        ['_tries()', v => v <= 25 ? true : `Right, but 20 songs took ${v} tries. Halving needs about 13: guess the middle between the shortest and the longest possible.`]],
      { setup: py`
import random
def _same():
    rng = random.Random(1)
    for _ in range(150):
        s = [rng.randrange(1, 30) for _ in range(rng.randrange(1, 9))]; k = rng.randrange(1, 5)
        n = max(s)
        while not fits(s, k, n): n += 1
        if shortest(list(s), k) != n: return [s, k, shortest(list(s), k), "should be", n]
    return True
def _tries():
    global calls
    calls = 0; shortest([200 + 17 * i for i in range(20)], 2)
    return calls
` }),
      hints: ['<code>lo, hi = max(songs), sum(songs)</code>. The answer is somewhere from lo to hi, both included.', 'While lo &lt; hi: if the middle fits, <code>hi = mid</code>, because mid may be the answer. If not, <code>lo = mid + 1</code>.'],
      solution: py`
calls = 0

def fits(songs, k, length):
    global calls
    calls += 1
    tapes, used = 1, 0
    for s in songs:
        if used + s > length:       # start a new tape
            tapes, used = tapes + 1, 0
        used += s
    return tapes <= k

def shortest(songs, k):
    lo, hi = max(songs), sum(songs)
    while lo < hi:
        mid = (lo + hi) // 2
        if fits(songs, k, mid):
            hi = mid
        else:
            lo = mid + 1
    return lo

album = [310, 245, 402, 188, 530, 275, 360, 298]
answer = shortest(album, 3)
print(answer, "seconds, after", calls, "tries")
`,
    },
    quiz(`<p>Halving needs one promise: once the answer turns to yes, it stays yes. When you're not sure, look for a counterexample before you
        trust it.</p>`,
      'For which question can you <b>not</b> search on the answer by halving?',
      ['the slowest upload speed that finishes before midnight', 'the pan position from 0 to 100 that sounds best to you', 'the fewest chairs so that nobody at the concert stands', 'the first version of a program in which a bug appears'], 1,
      'Yes. "Sounds best" can go up, down and up again, so hearing 50 tells you nothing sure about either half.',
      { 0: 'If a speed is quick enough, every faster one is too. One flip.', 2: 'If 80 chairs are enough, so are 81. One flip.', 3: 'Good before, broken after, as long as the bug stays in: one flip. You\'ll do precisely this in the lesson on debugging.' }),
  ],
  outro: 'Whenever a question has the shape no, no, no, yes, yes, you can halve it.',
};

// ------------------------------------------------------------------ sorting
const sorting = {
  id: 'sorting', title: 'sorting', minutes: 34, bench: 'python',
  blurb: 'insertion, merge, quick and counting sort, what stable means, and what Python does',
  steps: [
    {
      say: `<p>This is how most people sort a hand of cards: take the next one, and slide it left until it's in place. The cards on the left
        are always in order. That's <b>insertion sort</b>.</p>
        <p>With a list in reverse it's O(n²), because every card slides all the way. With a list that's nearly sorted it's close to one
        straight pass, and no other sort is simpler or quicker for small, nearly sorted lists.</p>`,
      task: 'Finish <code>insertion_sort</code>, using swaps, and watch it.',
      code: py`
import watch

def insertion_sort(a):
    for i in range(1, len(a)):
        j = i
        # while a[j] is smaller than its left neighbour:
        # swap them, and follow it to the left

a = watch.List([5, 2, 8, 1, 9, 3])
insertion_sort(a)
a.film("insertion sort")
`,
      ...asks([
        ['_sorted([5, 2, 8, 1, 9, 3])', [1, 2, 3, 5, 8, 9]], ['_sorted([2, 1])', [1, 2], 'The value may have to go all the way to position 0.'], ['_sorted([1, 2, 3])', [1, 2, 3]], ['_sorted([])', []], ['_sorted([3, 3, 1, 1])', [1, 1, 3, 3]],
        ['_near()', v => v <= 5000 ? true : `It sorts, but a list of 1,000 that was already in order took ${v.toLocaleString('en')} reads. Stop sliding as soon as the left neighbour isn't bigger.`]],
      { files: watch, setup: py`
def _sorted(a):
    insertion_sort(a)
    return a
def _near():
    a = watch.List(range(1000)); insertion_sort(a)
    return a.reads
` }),
      hints: ['<code>while j &gt; 0 and a[j] &lt; a[j - 1]:</code>', 'Inside: <code>a[j], a[j - 1] = a[j - 1], a[j]</code>, then <code>j -= 1</code>.'],
      solution: py`
import watch

def insertion_sort(a):
    for i in range(1, len(a)):
        j = i
        while j > 0 and a[j] < a[j - 1]:
            a[j], a[j - 1] = a[j - 1], a[j]
            j -= 1

a = watch.List([5, 2, 8, 1, 9, 3])
insertion_sort(a)
a.film("insertion sort")
`,
    },
    {
      say: `<p>Two sorted piles make one sorted pile easily: compare the two tops, take the smaller, repeat. So: split the list in halves, sort
        each half <b>the same way</b>, and zip them together. That's <b>merge sort</b>. The list halves log2(n) times and every level
        costs n steps, so it's O(n log n), whatever the input.</p>
        <p>One detail matters a lot. When the two tops are <b>equal</b>, take the left one. Then things that count as equal keep the order
        they came in, and a sort that promises that is called <b>stable</b>.</p>
        <p>Your check sorts gigs by month and looks whether gigs in the same month stay in place.</p>`,
      task: 'Write <code>merge(left, right, key)</code>. <code>key(x)</code> gives the thing to compare by.',
      code: py`
def merge(left, right, key):
    out = []
    i = j = 0
    # take the smaller top until one pile is empty
    return out + left[i:] + right[j:]    # the rest

def merge_sort(a, key=lambda x: x):
    if len(a) < 2:
        return a
    mid = len(a) // 2
    left = merge_sort(a[:mid], key)
    right = merge_sort(a[mid:], key)
    return merge(left, right, key)

gigs = [(3, "Ghent"), (1, "Lille"), (3, "Bern"),
        (1, "Turin"), (2, "Porto"), (3, "Arles")]
print(merge_sort([5, 2, 8, 1, 9, 3]))
print(merge_sort(gigs, key=lambda g: g[0]))
`,
      ...asks([
        ['merge_sort([5, 2, 8, 1, 9, 3])', [1, 2, 3, 5, 8, 9]], ['merge([1, 4], [2, 3, 9], lambda x: x)', [1, 2, 3, 4, 9]], ['merge_sort([])', []], ['merge_sort([2, 2, 1])', [1, 2, 2]],
        ['[g[1] for g in merge_sort(gigs, key=lambda g: g[0])]', ['Lille', 'Turin', 'Porto', 'Ghent', 'Bern', 'Arles'], 'Within a month they should keep their order: Ghent, Bern, Arles. When the keys are equal, take from the left.', 'the towns, sorted by month'],
        ['_random()', true, '', '200 random lists']],
      { setup: py`
import random
def _random():
    rng = random.Random(9)
    for _ in range(200):
        a = [(rng.randrange(6), i) for i in range(rng.randrange(15))]
        if merge_sort(a, key=lambda x: x[0]) != sorted(a): return a
    return True
` }),
      hints: ['<code>while i &lt; len(left) and j &lt; len(right):</code>', '<code>if key(left[i]) &lt;= key(right[j]):</code> take left and move i. Else take right and move j. The <code>=</code> is what makes it stable.'],
      solution: py`
def merge(left, right, key):
    out = []
    i = j = 0
    while i < len(left) and j < len(right):
        if key(left[i]) <= key(right[j]):
            out.append(left[i])
            i += 1
        else:
            out.append(right[j])
            j += 1
    return out + left[i:] + right[j:]    # the rest

def merge_sort(a, key=lambda x: x):
    if len(a) < 2:
        return a
    mid = len(a) // 2
    left = merge_sort(a[:mid], key)
    right = merge_sort(a[mid:], key)
    return merge(left, right, key)

gigs = [(3, "Ghent"), (1, "Lille"), (3, "Bern"),
        (1, "Turin"), (2, "Porto"), (3, "Arles")]
print(merge_sort([5, 2, 8, 1, 9, 3]))
print(merge_sort(gigs, key=lambda g: g[0]))
`,
    },
    {
      say: `<p><b>Quicksort</b> works the other way round. Pick one value, the <b>pivot</b>. Move everything smaller to its left and the rest to
        its right. The pivot is now in its final place, and each side gets the same treatment. It works inside the list itself, so it
        needs hardly any extra memory.</p>
        <p>It's fast when the pivot lands near the middle. This one always takes the <b>last</b> value. Give it a list that is already
        sorted, and one side is empty every time: n levels instead of log2(n), and Python runs out of open calls.</p>
        <p>(Many equal values are a trap of the same kind. Real versions give them a middle part of their own.)</p>`,
      task: 'Run it, read the error, then choose the pivot in a way that sorted input can\'t spoil.',
      code: py`
import random
import watch

def quick(a, lo, hi):
    if lo >= hi:
        return
    pivot = a[hi]
    edge = lo                    # left of edge: smaller
    for i in range(lo, hi):
        if a[i] < pivot:
            a[i], a[edge] = a[edge], a[i]
            edge += 1
    a[edge], a[hi] = a[hi], a[edge]
    quick(a, lo, edge - 1)
    quick(a, edge + 1, hi)

small = watch.List([6, 2, 8, 1, 9, 3, 7, 5])
quick(small, 0, 7)
small.film("quicksort")

big = list(range(3000))          # sorted already
quick(big, 0, len(big) - 1)
print("sorted 3000 values that were sorted already")
`,
      ...asks([
        ['_sort([6, 2, 8, 1, 9, 3, 7, 5])', [1, 2, 3, 5, 6, 7, 8, 9]], ['_sort([2, 1])', [1, 2]], ['_sort([])', []], ['_sort([4, 4, 1, 4])', [1, 4, 4, 4]],
        ['_down()', true, 'A list in reverse should be no problem either.', '3,000 values in reverse']],
      { files: watch, setup: py`
random.seed(12)
def _sort(a):
    quick(a, 0, len(a) - 1)
    return a
def _down(): return _sort(list(range(3000, 0, -1))) == list(range(1, 3001))
` }),
      hints: ['The rest of the code expects the pivot at <code>hi</code>. So first swap another value there.', '<code>k = random.randint(lo, hi)</code>, then <code>a[k], a[hi] = a[hi], a[k]</code>, before <code>pivot = a[hi]</code>. No input is always unlucky then.'],
      solution: py`
import random
import watch

def quick(a, lo, hi):
    if lo >= hi:
        return
    k = random.randint(lo, hi)
    a[k], a[hi] = a[hi], a[k]
    pivot = a[hi]
    edge = lo                    # left of edge: smaller
    for i in range(lo, hi):
        if a[i] < pivot:
            a[i], a[edge] = a[edge], a[i]
            edge += 1
    a[edge], a[hi] = a[hi], a[edge]
    quick(a, lo, edge - 1)
    quick(a, edge + 1, hi)

small = watch.List([6, 2, 8, 1, 9, 3, 7, 5])
quick(small, 0, 7)
small.film("quicksort")

big = list(range(3000))          # sorted already
quick(big, 0, len(big) - 1)
print("sorted 3000 values that were sorted already")
`,
    },
    {
      say: `<p>How good can a sort get? A list of n different values can arrive in n × (n-1) × ... × 1 orders, written <b>n!</b>, "n factorial".
        Each comparison has two outcomes, so it can at best halve the orders still possible. That makes <code>log2(n!)</code> a floor: no
        sort that compares can promise to need fewer. For 1,000 values it's about 8,530.</p>
        <p><code>watch.compares(fn, items)</code> counts the comparisons a sort really makes. Python's own <code>sorted</code> uses
        <b>Timsort</b> and its later refinements: it finds stretches that are already in order, and merges them. It's stable.</p>`,
      task: 'Write <code>least(n)</code>: log2 of n factorial, rounded up. Adding up log2(1), log2(2), up to log2(n) is easier than making the giant number.',
      code: py`
import random
from math import ceil, log2
import show, watch

def least(n):
    return n

random.seed(1)
n = 1000
mixed = random.sample(range(n), n)
nearly = list(range(n))
nearly[10], nearly[700] = nearly[700], nearly[10]
rows = []
for name, items in [("mixed", mixed),
                    ("nearly sorted", nearly),
                    ("in reverse", range(n, 0, -1))]:
    made = watch.compares(sorted, items)
    rows.append([name, made, least(n)])
show.table(rows, columns=["1000 values", "comparisons",
                          "least(n)"])
`,
      ...asks([
        ['least(1)', 0], ['least(2)', 1], ['least(3)', 3, '3! is 6, and 2 comparisons can only tell 4 orders apart.'], ['least(4)', 5], ['least(1000)', 8530]], { files: watch }),
      hints: ['<code>sum(log2(k) for k in range(1, n + 1))</code>', '<code>ceil</code> rounds up.'],
      solution: py`
import random
from math import ceil, log2
import show, watch

def least(n):
    return ceil(sum(log2(k) for k in range(1, n + 1)))

random.seed(1)
n = 1000
mixed = random.sample(range(n), n)
nearly = list(range(n))
nearly[10], nearly[700] = nearly[700], nearly[10]
rows = []
for name, items in [("mixed", mixed),
                    ("nearly sorted", nearly),
                    ("in reverse", range(n, 0, -1))]:
    made = watch.compares(sorted, items)
    rows.append([name, made, least(n)])
show.table(rows, columns=["1000 values", "comparisons",
                          "least(n)"])
`,
    },
    {
      say: `<p>Mixed input comes within a few percent of the limit, and input with some order in it goes far below. No contradiction: the limit is
        a promise for <b>every</b> order.</p>
        <p>There's a way past it, though: don't compare. MIDI notes are whole numbers from 0 to 127. Count how often each one occurs, then
        write them out in order. That's <b>counting sort</b>, O(n + 128).</p>
        <p>And with big numbers, sort by one digit at a time, <b>last digit first</b>. Each round has to be stable, so that it keeps what the
        rounds before it did. That's <b>radix sort</b>, and it's as old as punched cards.</p>`,
      task: 'Write <code>by_digit(a, place)</code>: sort by one digit, stable, without comparing. place is 1, 10, 100. The digit is <code>x // place % 10</code>.',
      code: py`
def by_digit(a, place):
    piles = [[] for _ in range(10)]
    # every number goes on the pile of its digit
    return a

def radix_sort(a):
    place = 1
    while place <= max(a, default=0):
        a = by_digit(a, place)
        print("by the", place, "digit:", a)
        place *= 10
    return a

radix_sort([170, 45, 75, 90, 802, 24, 2, 66])
`,
      ...asks([
        ['by_digit([21, 11, 30, 41], 1)', [30, 21, 11, 41], '21, 11 and 41 all end in 1, so they stay in the order they came in.'], ['by_digit([15, 21, 9], 10)', [9, 15, 21], '9 has 0 tens.'],
        ['radix_sort([170, 45, 75, 90, 802, 24, 2, 66])', [2, 24, 45, 66, 75, 90, 170, 802]], ['radix_sort([])', []], ['radix_sort([5, 5, 1])', [1, 5, 5]]]),
      hints: ['<code>for x in a: piles[x // place % 10].append(x)</code>', '<code>return [x for pile in piles for x in pile]</code>: pile 0 first, each from the bottom.'],
      solution: py`
def by_digit(a, place):
    piles = [[] for _ in range(10)]
    for x in a:
        piles[x // place % 10].append(x)
    return [x for pile in piles for x in pile]

def radix_sort(a):
    place = 1
    while place <= max(a, default=0):
        a = by_digit(a, place)
        print("by the", place, "digit:", a)
        place *= 10
    return a

radix_sort([170, 45, 75, 90, 802, 24, 2, 66])
`,
    },
    {
      say: `<p>In real work you call <code>sorted(things, key=...)</code>. What's left to get wrong is the order of the keys, and stability helps
        you there.</p>
        <p>This list should be sorted by <b>year, newest first</b>, and within a year by <b>town, from A to Z</b>. Whoever wrote it used the
        right two sorts in the wrong order: the second one hides the first.</p>`,
      task: 'Repair it. Swap the two sorts, or use one sort with a pair as its key.',
      code: py`
def order(gigs):
    gigs = sorted(gigs, key=lambda g: g["year"],
                  reverse=True)
    gigs = sorted(gigs, key=lambda g: g["town"])
    return gigs

gigs = [{"town": "Porto", "year": 2024},
        {"town": "Lille", "year": 2026},
        {"town": "Bern", "year": 2024},
        {"town": "Turin", "year": 2026},
        {"town": "Bern", "year": 2025}]
for g in order(gigs):
    print(g["year"], g["town"])
`,
      ...asks([
        ['[(g["year"], g["town"]) for g in order(gigs)]', [[2026, 'Lille'], [2026, 'Turin'], [2025, 'Bern'], [2024, 'Bern'], [2024, 'Porto']], 'The sort you do <b>last</b> is the one that rules. The earlier one survives only among equals.', 'order(gigs)'],
        ['[g["town"] for g in order([{"town": t, "year": 1} for t in "cab"])]', ['a', 'b', 'c'], '', 'three gigs in one year'], ['order([])', []]]),
      hints: ['Sort by the less important thing first.', 'Or in one go: <code>key=lambda g: (-g["year"], g["town"])</code>. The minus turns the years round.'],
      solution: py`
def order(gigs):
    gigs = sorted(gigs, key=lambda g: g["town"])
    gigs = sorted(gigs, key=lambda g: g["year"],
                  reverse=True)
    return gigs

gigs = [{"town": "Porto", "year": 2024},
        {"town": "Lille", "year": 2026},
        {"town": "Bern", "year": 2024},
        {"town": "Turin", "year": 2026},
        {"town": "Bern", "year": 2025}]
for g in order(gigs):
    print(g["year"], g["town"])
`,
    },
    quiz(`<table><tr><th></th><th>usually</th><th>worst</th><th>extra memory</th><th>stable</th></tr>
        <tr><td>insertion</td><td>O(n²)</td><td>O(n²)</td><td>none</td><td>yes</td></tr>
        <tr><td>merge</td><td>O(n log n)</td><td>O(n log n)</td><td>n</td><td>yes</td></tr>
        <tr><td>quick</td><td>O(n log n)</td><td>O(n²)</td><td>log n</td><td>no</td></tr>
        <tr><td>heap</td><td>O(n log n)</td><td>O(n log n)</td><td>none</td><td>no</td></tr>
        <tr><td>counting</td><td>O(n + range)</td><td>O(n + range)</td><td>n + range</td><td>yes</td></tr></table>
        <p><b>Heapsort</b> is the one you can now invent yourself: make the list a heap with the biggest on top, then move the top to the
        end, again and again.</p>`,
      'A small synth has 2 kB of memory free, a list that nearly fills it, and a deadline it may never miss. Which one?',
      ['merge sort', 'quicksort', 'heapsort', 'counting sort'], 2,
      'Yes. It\'s often slower than quicksort on average, but it needs no extra memory and has no bad day. Those were the two demands.',
      { 0: 'No bad day, but it wants a second list as big as the first.', 1: 'Little memory and usually the fastest, but it can go O(n²). "May never miss" rules that out, however rare a random pivot makes it.', 3: 'It needs counters for the whole range of values, and a place to write the result.' }),
  ],
  outro: 'You\'ll call <code>sorted</code>, and you\'ll know what it promises.',
};

export const searching = [halves, sorting];
