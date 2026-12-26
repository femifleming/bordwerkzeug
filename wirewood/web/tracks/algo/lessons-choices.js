// algo, chapter 2 (last part) and chapter 3: choosing well, then trusting what you wrote.
import { py, asks, quiz, catches } from './kit.js';
import { fill } from '../../core/fill.js';
import { python } from '../../core/benches/python.js';
const go = (src, list, o) => ({ ...fill(src), ...asks(list, o) });
const R = String.raw;

const backtrack = {
  id: 'backtrack', title: 'try, and take it back', minutes: 28, bench: 'python',
  blurb: 'listing every choice, giving up early, and when the greedy choice is enough',
  steps: [
    {
      say: `<p>Some questions only yield to trying. Which records fill a side of exactly 22 minutes? For each record there are two choices, in or out, so
        n records have 2ⁿ sets. Twenty records make a million.</p>
        <p>The tidy way to try them all is <b>backtracking</b>: make a choice, solve the rest by calling yourself, then <em>undo the choice</em>
        and make the other one. One list is enough for the whole search, as long as you leave it as you found it.</p>`,
      task: 'Write <code>subsets(items)</code>: a list with every set of items, the empty one too, in any order.',
      ...go(R`
def subsets(items):
    out, chosen = [], []

    def choose(i):
        if i == len(items):
            out.append(⟪chosen[:]¦chosen⟫)
            return
        choose(i + 1)            # without item i
        ⟪chosen.append(items[i])
        choose(i + 1)            # with it
        chosen.pop()             # and take it back¦# and with it?⟫

    choose(0)
    return out

print(subsets(["a", "b", "c"]))
`, [['sorted(map(sorted, subsets(["a", "b", "c"])))', [[], ['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', 'c'], ['b'], ['b', 'c'], ['c']], 'If they are all the same, you stored the one list itself, and it went on changing. Store a copy.'], ['subsets([])', [[]]], ['len(subsets(list(range(10))))', 1024]]),
      hints: ['Append, call for i + 1, pop.', '<code>chosen[:]</code> is a copy of the list as it is now.'],
    },
    {
      say: `<p>Trying everything is hopeless for 40 items, unless you see early that a branch can't work and drop it. That is <b>pruning</b>. If the
        lengths are positive and you're already past the total, nothing further down can repair it.</p>`,
      task: 'Write <code>fits(lengths, total)</code>: one list of lengths that add up to the total exactly, or <code>None</code>. The check uses 34 records, so prune.',
      ...go(R`
def fits(lengths, total):
    lengths = sorted(lengths, reverse=True)

    def look(i, left):
        if left == 0:
            return []
        ⟪if left < 0 or sum(lengths[i:]) < left:
            return None      # too much, or never enough
        with_it = look(i + 1, left - lengths[i])
        if with_it is not None:
            return [lengths[i]] + with_it
        return look(i + 1, left)¦return None⟫

    return look(0, total)

print(fits([7, 3, 5, 12, 4], 22))
`, [['sum(fits([7, 3, 5, 12, 4], 22))', 22], ['fits([5, 5, 5], 7)', null, 'No set works, so the answer is None.'], ['fits([], 0)', [], 'Nothing adds up to 0: the empty list is a real answer.'], ['fits([10] * 33 + [9], 335)', null, 'No multiple of ten, with or without a 9, ends in 5.'], ['sum(fits(list(range(1, 35)), 594))', 594]],
        { seconds: 6 }),
      hints: ['Stop when left is below 0, and when everything still available together is less than left.', 'Try with item i first. If that gives None, try without.', 'Careful: <code>[]</code> counts as false in Python. Compare with <code>is not None</code>.'],
    },
    {
      say: `<p>Sometimes you needn't search at all. You have one stage and many acts, each with a start and an end, and want as many acts as
        possible. <b>Greedy</b>: take what looks best now and never look back.</p>
        <p>But best by which measure? The shortest act can block two others. The earliest <em>start</em> may play all night. The act that <em>ends</em> first
        always leaves the most room, and you can prove it: swap it for the first act of any best plan, and the plan still works.</p>`,
      task: 'Write <code>most(acts)</code> for a list of <code>(start, end)</code>. An act may start the minute another ends.',
      ...go(R`
def most(acts):
    plan, free = [], 0
    for start, end in ⟪sorted(acts, key=lambda a: a[1])¦sorted(acts)⟫:
        ⟪if start >= free:
            plan.append((start, end))
            free = end¦pass⟫
    return plan

acts = [(0, 30), (1, 4), (4, 7), (3, 5), (7, 9), (8, 30)]
print(most(acts))
`, [['len(most(acts))', 3], ['most([])', []], ['len(most([(0, 5), (4, 6), (5, 10)]))', 2, 'The short one in the middle blocks two.'], ['len(most([(0, 100), (1, 2), (2, 3)]))', 2, 'The one that starts first plays far too long.']]),
      hints: ['<code>sorted(acts, key=lambda a: a[1])</code>', 'Take it when <code>start &gt;= free</code>, then move free to its end.'],
    },
    quiz('<p>Greedy is short, quick and often wrong. A single counterexample is enough to throw it out.</p>',
      'You give change by always taking the largest coin that fits. With which coins does this use too many?',
      ['1, 2, 5, 10', '1, 5, 10, 25', '1, 3, 4', '1, 2, 4, 8'], 2,
      'For 6 it takes 4 + 1 + 1, three coins, where 3 + 3 is two. The next lesson finds the best with any coins.',
      { 0: 'These are chosen so that greedy works. Try amounts up to 10 if you doubt it.', 1: 'Greedy works here too. Which set has two middle coins that beat the largest?', 3: 'Each coin is twice the last, so using one twice is never better than the next one up.' }),
  ],
  outro: 'Try everything, drop what can\'t work, and only be greedy when you can say why.',
};

const dynamic = {
  id: 'dynamic', title: 'never solve it twice', minutes: 36, bench: 'python',
  blurb: 'dynamic programming, from a slow recursion to a table you can read',
  steps: [
    {
      say: `<p>How many ways are there to fill n steps of a pattern with short notes (1 step) and long ones (2 steps)? The last note is short or long, so</p>
        <p><code>ways(n) = ways(n − 1) + ways(n − 2)</code></p>
        <p>Written like that, it asks for ways(30) once, and for ways(2) hundreds of thousands of times. <b>Memoizing</b> writes each answer down the first time.
        Python has it ready: <code>@functools.cache</code>. You write it once yourself, to know what it does.</p>`,
      task: 'Give <code>ways</code> a notebook, so that <code>ways(300)</code> is instant.',
      ...go(R`
calls = 0

def ways(n, seen=None):
    global calls
    calls += 1
    ⟪if seen is None:
        seen = {}¦⟫
    if n <= 1:
        return 1
    ⟪if n not in seen:
        seen[n] = ways(n - 1, seen) + ways(n - 2, seen)
    return seen[n]¦return ways(n - 1) + ways(n - 2)⟫

print(ways(24), "in", calls, "calls")
`, [['ways(4)', 5], ['ways(24)', 75025], ['str(ways(300))[:6]', '359579', 'This one needs the notebook.'], ['calls < 3000', true, 'Still far too many calls. Is the answer written down, and looked up before working?']], { seconds: 5 }),
      hints: ['If n is in <code>seen</code>, return what it says.', 'Pass the same <code>seen</code> on to both calls.'],
    },
    {
      say: `<p>That is <b>dynamic programming</b>. It needs two things: the best answer is built from answers to smaller questions of the same kind, and
        those questions come back again and again. The work lies in four sentences:</p>
        <p>What does an entry <b>mean</b>? Which <b>choice</b> comes last? What is known <b>from the start</b>? In which <b>order</b> can you fill it so that what you
        need is there?</p>
        <p>For coins: <code>best[a]</code> is the fewest coins for amount a. The last coin is some c, so best[a] = 1 + the smallest best[a − c]. Best[0] is 0. Go
        upwards.</p>`,
      task: 'Write <code>fewest(coins, amount)</code>, with <code>None</code> if it can\'t be paid.',
      ...go(R`
import show

def fewest(coins, amount):
    never = float("inf")
    best = [0] + [never] * amount
    ⟪for a in range(1, amount + 1):
        for c in coins:
            if c <= a:
                best[a] = min(best[a], best[a - c] + 1)¦# fill best[1], best[2], ...⟫
    show.cells(best, title="fewest coins")
    return best[amount] if best[amount] < never else None

print(fewest([1, 3, 4], 6))
`, [['fewest([1, 3, 4], 6)', 2, '3 + 3.'], ['fewest([5, 10], 3)', null], ['fewest([2], 0)', 0], ['fewest([1, 7, 10], 14)', 2], ['fewest([2, 5], 11)', 4]]),
      hints: ['Two loops: every amount from 1, and every coin that fits.', '<code>best[a] = min(best[a], best[a - c] + 1)</code>'],
    },
    {
      say: `<p>Often one number isn't enough to say where you are. How different are two words? The <b>edit distance</b> counts the fewest letters to put in, take
        out or change. Here an entry needs two numbers: <code>d[i][j]</code> is the distance between the first i letters of a and the first j of b.</p>
        <p>The last move was one of these: a letter taken out (from the entry above), put in (from the left), or kept or changed (from the corner, costing 0 if the
        letters are the same).</p>
        <p>Spell checkers do this, and <code>diff</code>, and people lining up DNA or two takes of a melody.</p>`,
      task: 'Fill the table.',
      ...go(R`
import show

def distance(a, b):
    d = [[i + j if i == 0 or j == 0 else 0
          for j in range(len(b) + 1)]
         for i in range(len(a) + 1)]
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            ⟪same = a[i - 1] == b[j - 1]
            d[i][j] = min(d[i - 1][j] + 1,
                          d[i][j - 1] + 1,
                          d[i - 1][j - 1] + (not same))¦pass⟫
    show.matrix(d, rows_named=["-", *a],
                cols_named=["-", *b])
    return d[-1][-1]

print(distance("sampler", "simple"))
`, [['distance("sampler", "simple")', 2, 'Read the table: each entry looks at the three around it, above, left and corner.'], ['distance("", "abc")', 3], ['distance("kitten", "sitting")', 3], ['distance("abc", "abc")', 0], ['distance("ab", "ba")', 2]]),
      hints: ['Letter i of a is <code>a[i - 1]</code>: row 0 is the empty word.', 'The smallest of: above + 1, left + 1, corner + (0 or 1).'],
    },
    {
      say: `<p>The <b>knapsack</b>: a case that carries so many kilos, and gear with a weight and a worth. This version keeps one row and reuses it. It runs, and it
        gives answers that are too good to be true.</p>`,
      task: 'Find the bug. A thing can be packed once.',
      ...go(R`
def pack(gear, limit):
    best = [0] * (limit + 1)
    for weight, worth in gear:
        for w in ⟪range(limit, weight - 1, -1)¦range(weight, limit + 1)⟫:
            best[w] = max(best[w],
                          best[w - weight] + worth)
    return best[limit]

print(pack([(3, 40), (4, 50), (5, 70)], 9))
`, [['pack([(3, 40), (4, 50), (5, 70)], 9)', 120, 'The 4 and the 5. Going upwards, does <code>best[w - weight]</code> perhaps hold this very thing already?'], ['pack([(1, 10)], 5)', 10, 'One thing, worth 10. It was packed five times.'], ['pack([], 5)', 0], ['pack([(6, 99)], 5)', 0]]),
      hints: ['Print <code>pack([(1, 10)], 5)</code>. How can it be more than 10?', 'Go through the weights from heavy to light: then <code>best[w - weight]</code> is still the row from before this thing.'],
    },
    quiz('<p>Now a judgement you\'ll make in every coding interview and quite a few real evenings.</p>',
      'Which of these can\'t be solved with a table over smaller answers?',
      ['The cheapest way through a grid, moving right or down', 'The longest melody two songs share, notes in order', 'The longest path in a graph with cycles, visiting no node twice', 'The best score with moves that each cost time'], 2,
      'Whether a node may be used depends on all nodes visited so far, so "the best from here" isn\'t one question. You\'d need an entry per set of nodes, 2ⁿ of them.',
      { 0: 'Each cell needs only the one above and the one to the left.', 1: 'That is edit distance\'s sister, with the same table.', 3: 'Time left is the entry. It is the knapsack in other clothes.' }),
  ],
  outro: 'Say what one entry means, in a sentence. When you can, the code nearly writes itself.',
};

const TOOLS = py`
def bars(seconds, bpm, beats=4):
    """How many whole bars fit in this many seconds."""
    if bpm <= 0:
        raise ValueError("bpm must be above 0")
    return int(seconds * bpm / 60 / beats + 1e-9)
`;
const testing = {
  id: 'testing', title: 'tests that would notice', minutes: 30, bench: 'python', chapter: 'trusting it',
  chapterNote: 'tests that catch things, finding bugs with a method, and a whole tool built with both',
  blurb: 'edge cases, properties, and trying a slow honest version against a fast clever one',
  steps: [
    {
      say: `<p>A test is a small program that uses yours and complains when the answer is wrong. With <b>pytest</b> it's a function whose name starts with
        <code>test_</code>, and <code>assert</code> does the complaining.</p>
        <p>A test is worth what it would <em>notice</em>. So I'm going to break the function in four ways. Your tests have to pass on the good one and fail on each broken
        one. (Changing the code to test the tests is called <b>mutation testing</b>.)</p>
        <p>Look at <code>tools.py</code> beside the editor. Think of the edges: exactly one bar, just less than one, other numbers of beats, a bpm of 0.</p>`,
      task: 'Write tests until all four broken versions are caught.',
      ...fill(R`
import pytest
from tools import bars

def test_one_minute():
    assert bars(60, 120) == 30

⟪def test_edges():
    assert bars(2, 120) == 1
    assert bars(1.99, 120) == 0
    assert bars(0, 120) == 0

def test_beats():
    assert bars(60, 120, beats=3) == 40

def test_no_tempo():
    with pytest.raises(ValueError):
        bars(10, 0)¦# more tests here⟫
`),
      py: { pytest: true, main: 'test_tools.py', files: { 'tools.py': TOOLS } },
      check: catches((code, o) => python(code, o), 'test_tools.py', 'tools.py', TOOLS, [
        ['forgets the beats argument', TOOLS.replace('/ beats', '/ 4')], ['rounds up', TOOLS.replace('return int(seconds * bpm / 60 / beats + 1e-9)', 'return -int(-seconds * bpm / 60 / beats // 1)')],
        ['lets a bpm of 0 through', TOOLS.replace('bpm <= 0', 'bpm < 0').replace('return int', 'return 0 if bpm == 0 else int')], ['rounds to the nearest bar', TOOLS.replace('return int(', 'return round(')]]),
      hints: ['Just under one bar at 120 is 1.99 seconds: that should be 0.', '<code>with pytest.raises(ValueError):</code> passes only when the line inside raises it.', 'One test with <code>beats=3</code>.'],
    },
    {
      say: `<p>Examples only test what you thought of. A <b>property</b> is something that is true for <em>every</em> input: sorting keeps the same items; decoding what you encoded
        gives back the original. Then let the computer make up inputs, hundreds of them. That is <b>property-based testing</b>, and the library for it is called Hypothesis.
        You can do the heart of it with <code>random</code>.</p>
        <p>When it finds a failure, hunt for the <em>smallest</em> one. That one usually tells you the bug.</p>`,
      task: 'This run-length coder loses something. Write <code>find()</code>, which returns the shortest text of a, b and 1 that doesn\'t survive the round trip. Leave the coder alone.',
      ...go(R`
from itertools import product

def squeeze(text):
    out, i = "", 0
    while i < len(text):
        n = 1
        while text[i + n:i + n + 1] == text[i]:
            n += 1
        out += text[i] + (str(n) if n > 1 else "")
        i += n
    return out

def unsqueeze(code):
    out = ""
    for c in code:
        if c.isdigit() and out:
            c = out[-1] * (int(c) - 1)
        out += c
    return out

def find():
    ⟪for n in range(8):
        for letters in product("ab1", repeat=n):
            text = "".join(letters)
            if unsqueeze(squeeze(text)) != text:
                return text¦return "aaaa"⟫

bad = find()
code = squeeze(bad)
print(repr(bad), "->", code, "->", unsqueeze(code))
`, [['unsqueeze(squeeze(find())) != find()', true, 'This text does survive. Compare the round trip with the original.'], ['len(find())', 2, 'There is a shorter one. Try all texts of 0 letters, then 1, then 2.']]),
      hints: ['<code>product("ab1", repeat=n)</code> gives every combination of n letters.', 'Begin with n = 0 and return the first failure: that one is the shortest.'],
    },
    {
      say: `<p>The strongest property of all: <b>the fast version agrees with a slow one that is too simple to be wrong</b>. The slow one is called an <b>oracle</b>.</p>
        <p>The loudest stretch: the largest sum of neighbours in a list. The slow way tries every start and end. The quick one (Kadane's algorithm) goes through once and at each number asks: go on, or start afresh here?</p>`,
      task: 'The quick version has a bug. Finish <code>slow</code>, let the two argue, then repair <code>quick</code>. A stretch has at least one number.',
      ...go(R`
import random

def slow(xs):
    ⟪return max(sum(xs[i:j]) for i in range(len(xs))
               for j in range(i + 1, len(xs) + 1))¦return 0⟫

def quick(xs):
    best = here = ⟪xs[0]¦0⟫
    for x in ⟪xs[1:]¦xs⟫:
        here = max(x, here + x)
        best = max(best, here)
    return best

def argue(tries=500):
    random.seed(7)
    for _ in range(tries):
        xs = [random.randint(-5, 5)
              for _ in range(random.randint(1, 5))]
        if slow(xs) != quick(xs):
            return xs
    return None

print("they disagree on", argue())
`, [['slow([1, -3, 4, 2, -1])', 6, 'Every start i, every end j after it, the largest sum.'], ['slow([-3, -2])', -2], ['quick([-3, -2])', -2, 'With only negative numbers the best is the least bad one, not 0.'], ['quick([1, -3, 4, 2, -1])', 6], ['argue()', null, 'They still disagree about this list.']]),
      hints: ['In slow: <code>sum(xs[i:j])</code> for every i, and every j from i + 1 up to and including the length.', 'All the failing lists have only negative numbers. What does <code>best</code> start as?'],
    },
    quiz('<p>And how much is enough? There is no number, but there are bad answers.</p>',
      'A colleague shows 100% <em>coverage</em>: every line ran during the tests. What do you know?',
      ['The code is correct', 'No line crashed on the inputs they tried', 'Every edge case is tested', 'The tests would notice a changed line'], 1,
      'Coverage says what ran, not what was checked. Tests with no assert at all can reach 100%. Low coverage is a warning. High coverage is no proof.',
      { 0: 'Does running a line check its answer?', 2: 'One line can hold ten edge cases: think of a division.', 3: 'That is what mutation testing measures. Coverage doesn\'t.' }),
  ],
  outro: 'Ask of every test: which mistake would make you fail?',
};

const debugging = {
  id: 'debugging', title: 'finding it on purpose', minutes: 30, bench: 'python',
  blurb: 'reading a traceback, halving the search, and keeping a bug fixed',
  steps: [
    {
      say: `<p>When Python stops it prints a <b>traceback</b>. Read it from the bottom: the last line is what went wrong, the line above it where. Going up, you see
        who called whom.</p>
        <p>The place where it stops is often not the place where it went wrong. A wrong value was made earlier and carried along. Your question is always: <em>where was it last right?</em></p>`,
      task: 'Run it and read upwards. One recording has no length. Repair <code>read</code>, where the bad value is born: skip lines without a number. Leave the others alone.',
      ...go(R`
def read(lines):
    out = []
    for line in lines:
        name, _, length = line.partition(",")
        ⟪if not length.strip():
            continue
        out.append((name, float(length)))¦length = float(length) if length else None
        out.append((name, length))⟫
    return out

def total(takes):
    return sum(length for _, length in takes)

def report(lines):
    takes = read(lines)
    return f"{len(takes)} takes, {total(takes):.1f} s"

print(report(["rain,12.5", "tram,", "bell,3"]))
`, [['report(["rain,12.5", "tram,", "bell,3"])', '2 takes, 15.5 s'], ['read(["a, ", "b"])', [], 'A space or no comma at all: also no length.'], ['read(["a,1"])', [['a', 1]]]]),
      hints: ['The last line complains about None. Who made the None?', '<code>length.strip()</code> is empty when there is nothing but spaces.'],
    },
    {
      say: `<p>If you have no idea where to look, <b>halve</b>. Look at the value in the middle of the work. Right? The bug is after it. Wrong? Before it. Ten looks search a thousand
        places. <code>git bisect</code> does the same with versions.</p>
        <p>One of these 1,000 stages adds a click. <code>clean(n)</code> tells you whether the sound is still clean after the first n stages. It's slow, so you get 12 looks.</p>`,
      task: 'Write <code>culprit(clean, stages)</code>: the number of the first bad stage, counted from 1.',
      ...go(R`
def culprit(clean, stages):
    good, bad = 0, stages    # clean(good), not clean(bad)
    ⟪while bad - good > 1:
        mid = (good + bad) // 2
        if clean(mid):
            good = mid
        else:
            bad = mid¦pass⟫
    return bad

def rig(broken):
    looks = []
    def clean(n):
        looks.append(n)
        if len(looks) > 12:
            raise RuntimeError("out of looks")
        return n < broken
    return clean

print(culprit(rig(618), 1000))
`, [['[culprit(rig(b), 1000) for b in (618, 1, 1000, 2)]', [618, 1, 1000, 2], 'Keep two marks, one known good and one known bad, and look halfway until they are neighbours.']]),
      hints: ['Always true: clean at <code>good</code>, not clean at <code>bad</code>.', 'Stop when they are next to each other.'],
    },
    {
      say: `<p>Good debugging is a small science. Make it happen every time. Make it <em>small</em>. Then guess <b>one</b> cause, and think of a test that would prove you wrong. Change one thing at a time.
        If you're stuck, explain it aloud to anyone, a rubber duck too.</p>
        <p>This echo is meant to give each voice its own memory.</p>`,
      task: 'Two fresh echoes know about each other. Find out how, and repair it.',
      ...go(R`
⟪def echo(sound, memory=None):
    if memory is None:
        memory = []¦def echo(sound, memory=[]):⟫
    memory.append(sound)
    return memory

left = echo("ping")
right = echo("pong")
print(left, right)
`, [['echo("a")', ['a'], 'A fresh echo already remembers something. When is the <code>[]</code> in the first line made: at each call, or once?'], ['(left, right)', [['ping'], ['pong']]], ['echo("b", ["a"])', ['a', 'b'], 'A memory that is handed in must still be used.']]),
      hints: ['A default value is made once, when Python reads the <code>def</code>. All calls share that one list.', 'Use <code>memory=None</code> and make a new list inside.'],
    },
    quiz('<p>Then, before you repair it, one habit that separates people who fix bugs from people who fix the same bug again.</p>',
      'You know the cause. What first?', ['Repair it, quickly', 'Write a test that fails because of it, then repair it', 'Rewrite the function more cleanly', 'Add a <code>try</code> around it'], 1,
      'The failing test proves that you understood it, going green proves the repair, and it stays behind as a guard. It\'s called a <b>regression test</b>.',
      { 0: 'And how will you know that it\'s gone, and stays gone?', 2: 'Then you have two changes at once, and don\'t know which one did what.', 3: 'That hides the message and keeps the bug.' }),
  ],
  outro: 'Where was it last right? Keep asking that and you\'ll always get there.',
};

const capstone = {
  id: 'setlist', title: 'capstone: the night planner', minutes: 40, bench: 'python',
  blurb: 'a small tool from the parts of this module: a heap, a graph, a table and tests',
  steps: [
    {
      say: `<p>You're planning a night of sets in several rooms. The first question: how many rooms do you need so that nobody has to wait?</p>
        <p>Take the sets by starting time. Keep a <b>heap</b> with the times at which rooms become free: the smallest is always on top. If that room is free in time, reuse it. If not, open a new
        one.</p>`,
      task: 'Write <code>rooms(sets)</code>: how many rooms. A set may start the minute another ends.',
      ...go(R`
import heapq

def rooms(sets):
    ends = []
    for start, end in sorted(sets):
        ⟪if ends and ends[0] <= start:
            heapq.heapreplace(ends, end)
        else:
            heapq.heappush(ends, end)¦heapq.heappush(ends, end)⟫
    return len(ends)

print(rooms([(20, 22), (21, 23), (22, 24), (23, 25)]))
`, [['rooms([(20, 22), (21, 23), (22, 24), (23, 25)])', 2], ['rooms([])', 0], ['rooms([(1, 9), (2, 3), (4, 5), (6, 7)])', 2], ['rooms([(1, 5)] * 4)', 4]]),
      hints: ['<code>ends[0]</code> is the room that becomes free first.', '<code>heapq.heapreplace(ends, end)</code> takes the smallest off and puts the new one in.'],
    },
    {
      say: `<p>Some things have to happen before others: soundcheck before doors, cables before soundcheck. That's a directed graph, and an order that respects every arrow is a <b>topological
        order</b>. Start with everything that waits for nothing. Doing it frees others.</p>
        <p>If things are left at the end that all wait for each other, there is a <b>cycle</b>, and no order exists. Say so, loudly.</p>`,
      task: 'Write <code>order(before)</code>. <code>before["doors"]</code> lists what must be done before doors. Raise <code>ValueError</code> on a cycle.',
      ...go(R`
def order(before):
    waits = {job: set(needs)
             for job, needs in before.items()}
    for needs in before.values():
        for job in needs:
            waits.setdefault(job, set())
    done = []
    ⟪while waits:
        ready = sorted(j for j in waits if not waits[j])
        if not ready:
            raise ValueError(f"cycle: {sorted(waits)}")
        for job in ready:
            done.append(job)
            del waits[job]
        for w in waits.values():
            w.difference_update(ready)¦done = list(waits)⟫
    return done

night = {"doors": ["soundcheck", "tickets"],
         "soundcheck": ["cables"], "cables": ["van"]}
print(order(night))
`, [['good(order(night), night)', true, 'Something comes before a thing it needs.'], ['len(order(night))', 5], ['order({})', []], ['raises({"a": ["b"], "b": ["a"]})', 'ValueError', 'a waits for b and b for a: that needs a ValueError.'], ['order({"x": ["y"]})', ['y', 'x']]],
        { setup: py`
def good(done, before):
    return all(done.index(n) < done.index(j)
               for j, needs in before.items() for n in needs)
def raises(g):
    try:
        order(g)
    except Exception as e:
        return type(e).__name__
    return "nothing"
` }),
      hints: ['Ready is every job whose set of needs is empty.', 'After doing them, take them out of everybody else\'s set.', 'Still jobs left but none ready: that is the cycle.'],
    },
    {
      say: `<p>Last: sets have a worth (how much the audience wants them) and may overlap. For one room, which sets give the most? Greedy fails as soon as worths differ. A table does it:</p>
        <p>Sort by end. <code>best[i]</code> is the most you can get from the first i sets. Either skip set i, or take it, plus the best of all sets that end before it starts. Finding those is a
        <b>binary search</b> in the ends. So O(n log n) in all.</p>`,
      task: 'Write <code>night(sets)</code> for <code>(start, end, worth)</code>. The check has 20,000 sets, so really use <code>bisect</code>.',
      ...go(R`
from bisect import bisect_right

def night(sets):
    sets = sorted(sets, key=lambda s: s[1])
    ends = [end for _, end, _ in sets]
    best = [0]
    for i, (start, end, worth) in enumerate(sets):
        ⟪fits = bisect_right(ends, start, 0, i)
        best.append(max(best[i], best[fits] + worth))¦best.append(best[i])⟫
    return best[-1]

print(night([(1, 3, 5), (2, 5, 6), (4, 6, 5), (6, 7, 4)]))
`, [['night([(1, 3, 5), (2, 5, 6), (4, 6, 5), (6, 7, 4)])', 14], ['night([])', 0], ['night([(0, 10, 3), (0, 1, 1), (1, 2, 1)])', 3], ['all(night(s) == slow(s) for s in made(200))', true, 'I compared it with a slow, honest version on 200 small nights, and they disagree somewhere.'], ['night(big)', v => v > 0 || 'It gave nothing for a long list.']],
        { seconds: 6, setup: py`
import random
from itertools import combinations
random.seed(8)
def one(n):
    a = random.randint(0, n)
    return (a, a + random.randint(1, 4), random.randint(1, 9))
def made(k):
    return [[one(9) for _ in range(random.randint(1, 6))] for _ in range(k)]
def ok(c):
    c = sorted(c)
    return all(a[1] <= b[0] for a, b in zip(c, c[1:]))
def slow(s):
    return max((sum(x[2] for x in c) for k in range(len(s) + 1)
                for c in combinations(s, k) if ok(c)), default=0)
big = [one(50000) for _ in range(20000)]
` }),
      hints: ['<code>bisect_right(ends, start, 0, i)</code> is how many of the earlier sets end at or before this start.', 'Take it: <code>best[fits] + worth</code>. Skip it: <code>best[i]</code>.'],
    },
    quiz('<p>You compared a clever version with an honest one, used a heap, a graph, a table and a halving, and every part of it can be tested on its own. That\'s the craft.</p>',
      'The planner is slow for a festival with a million sets. What first?', ['Rewrite it in C', 'Measure which part takes the time', 'Cache everything', 'Replace the sort'], 1,
      'A <b>profiler</b> (<code>python -m cProfile plan.py</code>) says where the time goes. Guessing right is rarer than you\'d think, also for people who do this for a living.',
      { 0: 'Perhaps in the end. But which part?', 2: 'Memory is also slow, and a cache is a new place for bugs.', 3: 'With what? Sorting a million things takes Python about a second.' }),
  ],
  outro: 'From here a new problem is mostly a question: which of these shapes is it?',
};

export const choosing = [backtrack, dynamic], trusting = [testing, debugging, capstone];
export const puzzles = [
  { id: 'algo-pairs', title: 'two notes that make the sum', bench: 'python', say: '<p>Given notes and a sum, find the positions of two that add up to it. In one pass.</p>',
    task: 'Write <code>pair(xs, want)</code>: <code>[i, j]</code> with i &lt; j, or None. 100,000 numbers must be no trouble.',
    ...go(R`
def pair(xs, want):
    ⟪seen = {}
    for j, x in enumerate(xs):
        if want - x in seen:
            return [seen[want - x], j]
        seen.setdefault(x, j)
    return None¦return [0, 1]⟫

print(pair([60, 64, 67, 72], 131))
`, [['pair([60, 64, 67, 72], 131)', [1, 2]], ['pair([5, 5], 10)', [0, 1]], ['pair([5], 10)', null, 'One note can\'t be used twice.'], ['pair(list(range(100000)), 199997)', [99998, 99999]]], { seconds: 5 }), hints: ['For each x ask: did I already see want − x?'] },
  { id: 'algo-brackets', title: 'do the brackets close?', bench: 'python', say: '<p>The first thing every compiler and every editor does.</p>',
    task: 'Write <code>closed(text)</code> for <code>()[]{}</code>. Ignore all other characters.',
    ...go(R`
def closed(text):
    ⟪pairs, open_ = {")": "(", "]": "[", "}": "{"}, []
    for c in text:
        if c in "([{":
            open_.append(c)
        elif c in pairs:
            if not open_ or open_.pop() != pairs[c]:
                return False
    return not open_¦return text.count("(") == text.count(")")⟫

print(closed("play([1, 2], {3})"), closed("(]"))
`, [['[closed(t) for t in ("", "()", "([)]", "(", ")(", "f(x[0]) {}")]', [true, true, false, false, false, true], 'In the order "", (), ([)], (, )(, f(x[0]) {}.']]), hints: ['The one opened last must close first. That\'s a stack.'] },
  { id: 'algo-top', title: 'the k most played', bench: 'python', say: '<p>A log of a night, one name per play. Who was played most?</p>',
    task: 'Write <code>top(plays, k)</code>: the k names played most, most first. Equal counts go by the alphabet.',
    ...go(R`
def top(plays, k):
    ⟪count = {}
    for name in plays:
        count[name] = count.get(name, 0) + 1
    return sorted(count, key=lambda n: (-count[n], n))[:k]¦return list(set(plays))[-k:]⟫

print(top("kick hat hat snare hat kick".split(), 2))
`, [['top("kick hat hat snare hat kick".split(), 2)', ['hat', 'kick']], ['top(["b", "a"], 5)', ['a', 'b']], ['top([], 3)', []], ['top(["a", "z", "z", "m", "m"], 2)', ['m', 'z']]]), hints: ['A key can be a tuple: <code>(-count, name)</code>.'] },
  { id: 'algo-merge', title: 'join the silences', bench: 'python', say: '<p>A detector marks silences as (from, to), in any order, and some overlap or touch.</p>',
    task: 'Write <code>merge(spans)</code>: as few spans as possible covering the same, in order, as lists.',
    ...go(R`
def merge(spans):
    out = []
    for a, b in sorted(spans):
        ⟪if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])¦out.append([a, b])⟫
    return out

print(merge([(8, 10), (1, 3), (2, 6), (15, 18)]))
`, [['merge([(8, 10), (1, 3), (2, 6), (15, 18)])', [[1, 6], [8, 10], [15, 18]]], ['merge([(1, 9), (2, 3)])', [[1, 9]], 'The second lies inside the first: the end mustn\'t move back.'], ['merge([(1, 2), (2, 3)])', [[1, 3]]], ['merge([])', []]]), hints: ['Sorted by start, a span can only join the last one.'] },
];
