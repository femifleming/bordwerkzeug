// algo, chapter 1 (first half): counting work, rows and chains, two fingers, hash tables.
import { py, pre, asks, quiz } from './kit.js';
import { WATCH, CHAIN } from './files.js';

const watch = { 'watch.py': WATCH };

// ------------------------------------------------------------------ counting the work
const count = {
  id: 'count', title: 'counting the work', minutes: 22, bench: 'python', chapter: 'shapes for data',
  chapterNote: 'how to count work, and the containers that make it less',
  blurb: 'how long will it take? count steps, then ask what happens when the list doubles',
  steps: [
    {
      say: `<p>You have a list of field recordings and you want the one called "gulls". The simplest way is to start at the
        front and look at each name until you meet it.</p>
        <p>How long does that take? In seconds, it depends on the computer and on what else it's doing. So we count something
        that is the same everywhere: how many names were <b>looked at</b>.</p>
        <p>An <b>algorithm</b> is a method, written out exactly enough for a machine to follow. Counting its steps is how you
        compare two of them.</p>`,
      task: 'Make <code>find</code> return two things: the position, and how many names it looked at. When the name isn\'t there, the position is <code>-1</code>.',
      code: py`
def find(names, want):
    looks = 0
    for i in range(len(names)):
        if names[i] == want:
            return i, looks
    return -1, looks

takes = ["rain", "tram", "gulls", "kettle", "bells"]
print(find(takes, "gulls"))
print(find(takes, "owl"))
`,
      ...asks([
        ['find(["rain", "tram", "gulls"], "rain")', [0, 1], 'Finding it straight away still means one look.'],
        ['find(["rain", "tram", "gulls"], "gulls")', [2, 3], 'Add one to <code>looks</code> each time round, before you compare.'],
        ['find(["rain", "tram", "gulls"], "owl")', [-1, 3], 'To be sure a name is missing you have to look at all of them.'],
        ['find([], "owl")', [-1, 0]]]),
      hints: ['<code>looks += 1</code> belongs inside the loop, above the <code>if</code>.'],
      solution: py`
def find(names, want):
    looks = 0
    for i in range(len(names)):
        looks += 1
        if names[i] == want:
            return i, looks
    return -1, looks

takes = ["rain", "tram", "gulls", "kettle", "bells"]
print(find(takes, "gulls"))
print(find(takes, "owl"))
`,
    },
    quiz(`<p>The same method on the same list costs 1 look or 5, depending on what you ask for. So there are three honest answers
        for a list of <code>n</code> names:</p>
        <ul><li><b>best case</b>: 1. It was the first one.</li><li><b>worst case</b>: n. It was last, or not there.</li>
        <li><b>average case</b>: about n / 2, if every name is asked for equally often.</li></ul>
        <p>The average always leans on a guess about what will be asked. The worst case leans on nothing.</p>`,
      'A sampler must find a sound by name before the next beat, 200 milliseconds away, all night. Which count do you design with?',
      ['the best case', 'the average case', 'the worst case'], 2,
      'Yes. One late sound is a mistake everybody hears, so you want a promise that holds for every request. For a report that runs overnight, the average would do.',
      { 0: 'The best case tells you almost nothing: nearly every method has a lucky input.', 1: 'On average it\'s in time, and once in a while it\'s late. Here once in a while is a wrong note.' }),
    {
      say: `<p>Here's the question that separates methods: <b>when the list gets twice as long, what happens to the work?</b></p>
        <p><code>slow_twin</code> asks whether any name appears twice by comparing every pair. The list is wrapped in
        <code>watch.List</code>, from the file beside the editor: it behaves like a list and counts every read.</p>
        <p>A <code>set</code> remembers values and answers "have I seen this?" in about one step, however much it holds. (You'll
        build one two lessons from now.)</p>`,
      task: 'Write <code>twin</code>: the same answer, reading each name only once. Then compare the two columns as n doubles.',
      code: py`
import watch, show

def slow_twin(names):
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            if names[i] == names[j]:
                return True
    return False

def twin(names):
    seen = set()
    # your turn

rows = []
for n in [50, 100, 200, 400]:
    a, b = watch.List(range(n)), watch.List(range(n))
    slow_twin(a)
    twin(b)
    rows.append([n, a.reads, b.reads])
show.table(rows, columns=["n", "every pair", "one pass"])
`,
      ...asks([
        ['twin(["rain", "tram", "rain"])', true],
        ['twin(["rain", "tram", "gulls"])', false, 'With no twins, return <code>False</code> after the loop.'],
        ['twin([])', false],
        ['twin(watch.List([1, 2, 3, 4, 4]))', true],
        ['_reads()', v => v[0] !== false ? 'A list of 400 different names has no twins, but <code>twin</code> said it has.' : v[1] <= 400 ? true : `The answers are right, but a list of 400 took ${v[1]} reads. One pass is 400: use <code>for name in names</code>, and ask the set instead of the list.`, '', 'twin on 400 names']],
      { files: watch, setup: py`
def _reads():
    a = watch.List(range(400))
    return [twin(a), a.reads]
` }),
      hints: ['For each name: if it\'s in <code>seen</code>, the answer is <code>True</code>. Otherwise <code>seen.add(name)</code>.'],
      solution: py`
import watch, show

def slow_twin(names):
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            if names[i] == names[j]:
                return True
    return False

def twin(names):
    seen = set()
    for name in names:
        if name in seen:
            return True
        seen.add(name)
    return False

rows = []
for n in [50, 100, 200, 400]:
    a, b = watch.List(range(n)), watch.List(range(n))
    slow_twin(a)
    twin(b)
    rows.append([n, a.reads, b.reads])
show.table(rows, columns=["n", "every pair", "one pass"])
`,
    },
    {
      say: `<p>Double n, and the pairs column goes up about four times. The other column doubles. That growth has a notation,
        <b>Big-O</b>: write the count, keep only the part that grows fastest, drop the number in front. Every pair is
        n(n-1)/2 comparisons, so <b>O(n²)</b>. One pass is <b>O(n)</b>.</p>
        <p>You can read it off real measurements. Take <b>logarithms</b>: <code>log2(8)</code> is 3, because 8 is three doublings
        up from 1. Then ask how many doublings of work you got for each doubling of n:</p>
        ${pre`doublings of work / doublings of n`}
        <p>1 means O(n), 2 means O(n²). On a chart with both axes in logs it's the steepness of the line, so people call it the
        <b>log-log slope</b>.</p>`,
      task: 'Write <code>slope(ns, counts)</code> from the first and last measurement. <code>log2(b) - log2(a)</code> is how many doublings there are from a to b.',
      code: py`
from math import log2
import show

def slope(ns, counts):
    return 0

ns = [100, 200, 400, 800]
measured = {
    "one pass": [100, 200, 400, 800],
    "every pair": [4950, 19900, 79800, 319600],
    "a good sort": [541, 1277, 2964, 6735],
}
for name, counts in measured.items():
    print(name, round(slope(ns, counts), 2))
logs = {name: [log2(c) for c in counts]
        for name, counts in measured.items()}
show.lines(logs, x=[log2(n) for n in ns],
           xlabel="log2 of n", title="log2 of the work")
`,
      ...asks([
        ['slope([10, 100], [10, 100])', 1, 'Ten times the list, ten times the work.'],
        ['slope([1, 2, 4], [3, 12, 48])', 2, 'Two doublings of n gave four doublings of work.'],
        ['slope([100, 800], [7, 7])', 0, 'Work that never grows has slope 0: O(1).'],
        ['slope([1, 4], [1, 64])', 3]]),
      hints: ['<code>up = log2(counts[-1]) - log2(counts[0])</code> is the doublings of work.', 'Divide by the same thing for <code>ns</code>.'],
      solution: py`
from math import log2
import show

def slope(ns, counts):
    up = log2(counts[-1]) - log2(counts[0])
    along = log2(ns[-1]) - log2(ns[0])
    return up / along

ns = [100, 200, 400, 800]
measured = {
    "one pass": [100, 200, 400, 800],
    "every pair": [4950, 19900, 79800, 319600],
    "a good sort": [541, 1277, 2964, 6735],
}
for name, counts in measured.items():
    print(name, round(slope(ns, counts), 2))
logs = {name: [log2(c) for c in counts]
        for name, counts in measured.items()}
show.lines(logs, x=[log2(n) for n in ns],
           xlabel="log2 of n", title="log2 of the work")
`,
    },
    {
      say: `<p>The good sort came out at about 1.2. That's <b>O(n log n)</b>: a little worse than a straight pass, far better than
        pairs. You'll meet it often.</p>
        <p>Now a cost that comes in lumps. A list lives in one block of memory with a fixed number of cells. When it's full,
        <code>append</code> has to get a bigger block and <b>copy everything over</b>. How much bigger?</p>
        <p>This <code>Row</code> grows by 10 cells each time. Run it: 10,000 appends make millions of copies.</p>`,
      task: 'Change how it grows, so that 10,000 appends make fewer than 30,000 copies in total, without ever reserving more than four times the cells it needs.',
      code: py`
import show

class Row:
    def __init__(self):
        self.cells = [None] * 4      # the block we own
        self.used = 0
        self.copies = 0

    def append(self, value):
        if self.used == len(self.cells):
            bigger = [None] * (len(self.cells) + 10)
            for i in range(self.used):
                bigger[i] = self.cells[i]
                self.copies += 1
            self.cells = bigger
        self.cells[self.used] = value
        self.used += 1

r, cost = Row(), []
for n in range(10000):
    before = r.copies
    r.append(n)
    cost.append(r.copies - before)
print(r.copies, "copies,", r.copies / 10000, "per append")
show.bars(cost[:80], title="copies made by each append")
`,
      ...asks([
        ['_row()[0]', true, 'After growing, every value should still be at its position.', 'every value still in its place'],
        ['_row()[1]', v => v < 30000 ? true : `10,000 appends made ${v} copies. Adding a fixed amount means the full copies come at regular intervals, and each is bigger than the last. What if the block grew in proportion to its size?`],
        ['_row()[2]', v => v <= 4 ? true : `At its worst it had ${v.toFixed(1)} cells for every value. That's a lot of empty memory: grow by less.`]],
      { setup: py`
def _row():
    r, wide = Row(), 0
    for n in range(10000):
        r.append(n)
        if n > 20: wide = max(wide, len(r.cells) / r.used)
    return [[r.cells[i] for i in range(10000)] == list(range(10000)), r.copies, wide]
` }),
      hints: ['Make the new block a multiple of the old one.', '<code>[None] * (len(self.cells) * 2)</code>'],
      solution: py`
import show

class Row:
    def __init__(self):
        self.cells = [None] * 4      # the block we own
        self.used = 0
        self.copies = 0

    def append(self, value):
        if self.used == len(self.cells):
            bigger = [None] * (len(self.cells) * 2)
            for i in range(self.used):
                bigger[i] = self.cells[i]
                self.copies += 1
            self.cells = bigger
        self.cells[self.used] = value
        self.used += 1

r, cost = Row(), []
for n in range(10000):
    before = r.copies
    r.append(n)
    cost.append(r.copies - before)
print(r.copies, "copies,", r.copies / 10000, "per append")
show.bars(cost[:80], title="copies made by each append")
`,
    },
    quiz(`<p>One append in a while is expensive, and the rest are nearly free. Spread out, it's less than two copies each, however long
        the list gets. That's an <b>amortised</b> cost: <code>append</code> is amortised O(1). Python's own list does this, growing
        by roughly an eighth each time to waste less memory.</p>
        <p>Memory gets a Big-O too. <code>slow_twin</code> needs no extra memory, O(1). <code>twin</code> keeps a set that can grow
        to n names, O(n). You often buy speed with space.</p>
        <p>And remember what Big-O throws away: the number in front.</p>`,
      'Method A takes 3n² steps. Method B takes 200n steps. This program only ever sorts out the 40 channels of a mixing desk. Which is quicker?',
      ['B, because O(n) beats O(n²)', 'A', 'they take the same time'], 1,
      'Yes: 3 × 40 × 40 is 4,800 steps, and 200 × 40 is 8,000. B wins from 67 channels up. Big-O tells you who wins in the end, not where the end begins.',
      { 0: 'It does in the end. Put n = 40 in both and work them out.', 2: 'Put n = 40 in both: 3 × 40 × 40, and 200 × 40.' }),
  ],
  outro: 'You can count work, say how it grows, and tell when the growth doesn\'t matter yet.',
};

// ------------------------------------------------------------------ rows and chains
const rows = {
  id: 'rows', title: 'rows and chains', minutes: 24, bench: 'python',
  blurb: 'arrays, linked lists, stacks, queues, and the loop of tape called a ring buffer',
  steps: [
    {
      say: `<p>A Python list is an <b>array</b>: a row of cells side by side in memory. Because they're side by side, the computer can
        work out where cell 5,000 is without passing the others. Reading any position is O(1).</p>
        <p>The price is paid at the front. To put something first, everything else has to move up one cell.</p>
        <p>This <code>put_first</code> gets a row with one spare cell at the end, and it has a famous bug. Run it and watch the
        film: where does the 5 go wrong?</p>`,
      task: 'Repair <code>put_first</code>, so <code>[5, 2, 9, None]</code> with a 7 becomes <code>[7, 5, 2, 9]</code>.',
      code: py`
import watch

def put_first(a, value):
    for i in range(1, len(a)):
        a[i] = a[i - 1]
    a[0] = value

a = watch.List([5, 2, 9, 4, None])
put_first(a, 7)
a.film("make room at the front")
`,
      ...asks([
        ['_put([5, 2, 9, None], 7)', [7, 5, 2, 9], 'Each write lands on a value that hasn\'t been saved yet. Which end has the free cell?'],
        ['_put([None], 1)', [1]], ['_put(["a", None], "b")', ['b', 'a']]],
      { files: watch, setup: py`
def _put(a, v):
    put_first(a, v)
    return a
` }),
      hints: ['The only cell you may safely write to at first is the last one.', '<code>range(len(a) - 1, 0, -1)</code> counts down, from the last position to 1.'],
      solution: py`
import watch

def put_first(a, value):
    for i in range(len(a) - 1, 0, -1):
        a[i] = a[i - 1]
    a[0] = value

a = watch.List([5, 2, 9, 4, None])
put_first(a, 7)
a.film("make room at the front")
`,
    },
    {
      say: `<p>The other way to hold a sequence is a <b>linked list</b>. Each value sits in its own small box, a <b>node</b>, together
        with a link to the next node. The last link is <code>None</code>. The nodes can be anywhere in memory; you only keep hold of
        the first one, the <b>head</b>.</p>
        ${pre`
gulls = Node("gulls", None)
rain = Node("rain", gulls)   # then gulls`}
        <p>Now putting something first moves nothing: make one node whose link is the old head. O(1), at any length. But to reach
        number 5,000 you have to walk there, one link at a time: O(n).</p>`,
      task: 'Write <code>push_front</code>, which returns the new head, and <code>to_list</code>, which walks the chain and collects its values.',
      code: py`
import chain

class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

def push_front(head, value):
    return head

def to_list(head):
    values = []
    node = head
    return values

takes = None
for name in ["bells", "gulls", "rain"]:
    takes = push_front(takes, name)
chain.draw(takes, "the last one pushed comes first")
print(to_list(takes))
`,
      ...asks([
        ['to_list(Node(1, Node(2, Node(3))))', [1, 2, 3], 'While <code>node</code> isn\'t <code>None</code>: keep its value, then step to <code>node.next</code>.'],
        ['to_list(None)', []],
        ['to_list(push_front(Node(2), 1))', [1, 2], 'The new node\'s link is the old head.'],
        ['to_list(push_front(None, 1))', [1]],
        ['to_list(takes)', ['rain', 'gulls', 'bells']]], { files: { 'chain.py': CHAIN } }),
      hints: ['<code>return Node(value, head)</code>', '<code>while node is not None:</code> then two lines: append, and <code>node = node.next</code>.'],
      solution: py`
import chain

class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

def push_front(head, value):
    return Node(value, head)

def to_list(head):
    values = []
    node = head
    while node is not None:
        values.append(node.value)
        node = node.next
    return values

takes = None
for name in ["bells", "gulls", "rain"]:
    takes = push_front(takes, name)
chain.draw(takes, "the last one pushed comes first")
print(to_list(takes))
`,
    },
    {
      say: `<p>Turning a chain round is the best exercise there is for thinking in links, and interviewers still ask for it. No node
        moves. You walk along and turn each link to point <b>back</b>.</p>
        <p>The catch: the moment you turn a node's link, you've lost the way forward. So you keep three names: <code>back</code>
        (what's already turned), <code>node</code> (where you are) and <code>ahead</code> (saved before you cut).</p>`,
      task: 'Write <code>reverse(head)</code>. It returns the new head and makes no new nodes.',
      code: py`
import chain

class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

def reverse(head):
    back = None
    node = head
    while node is not None:
        ahead = node.next        # save the way forward
        # turn this link, then step along
        break
    return back

song = Node("intro", Node("verse", Node("end")))
chain.draw(song, "before")
song = reverse(song)
chain.draw(song, "after")
`,
      ...asks([
        ['_turn([1, 2, 3, 4])[0]', [4, 3, 2, 1], 'After turning a link, <code>back</code> becomes this node, and <code>node</code> becomes <code>ahead</code>.', 'reverse on 1, 2, 3, 4'],
        ['_turn([1])[0]', [1], '', 'reverse on one node'], ['_turn([])[0]', [], '', 'reverse on an empty chain'],
        ['_turn([1, 2, 3])[1]', v => v ? true : 'The order is right, but some of the nodes are new ones. Turn the links you have: then it needs no extra memory at all.']],
      { files: { 'chain.py': CHAIN }, setup: py`
def _turn(values):
    head, nodes = None, []
    for v in reversed(values):
        head = Node(v, head); nodes.append(head)
    n, out, kept = reverse(head), [], True
    while n is not None and len(out) < 20:
        out.append(n.value); kept = kept and any(n is m for m in nodes); n = n.next
    return [out, kept]
` }),
      hints: ['Turning the link is <code>node.next = back</code>.', 'Then two steps: <code>back = node</code>, <code>node = ahead</code>. And the <code>break</code> goes.'],
      solution: py`
import chain

class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next

def reverse(head):
    back = None
    node = head
    while node is not None:
        ahead = node.next        # save the way forward
        node.next = back
        back = node
        node = ahead
    return back

song = Node("intro", Node("verse", Node("end")))
chain.draw(song, "before")
song = reverse(song)
chain.draw(song, "after")
`,
    },
    {
      say: `<p>Often you don't want every position, only an end. A <b>stack</b> is a pile: the last thing you put on is the first you
        take off. A Python list is a perfect stack: <code>append</code> puts on, <code>pop()</code> takes off, both at the cheap
        end.</p>
        <p>Stacks are how you match things that nest. Your editor checks brackets with one: every opening bracket goes on the pile,
        and every closing one must fit the bracket on top.</p>`,
      task: 'Write <code>balanced(text)</code>: <code>True</code> when every bracket is closed, by its own kind, in the right order. Ignore everything else.',
      code: py`
CLOSES = {")": "(", "]": "[", "}": "{"}

def balanced(text):
    pile = []
    for c in text:
        if c in "([{":
            pile.append(c)
        elif c in CLOSES:
            pile.pop()
    return True

for t in ["mix(a[0], {b})", "(]", "((", "a)"]:
    try:
        print(t, balanced(t))
    except IndexError:
        print(t, "stopped: the pile was empty")
`,
      ...asks([
        ['balanced("mix(a[0], {b})")', true], ['balanced("(]")', false, 'The bracket you take off should be the one that <code>CLOSES[c]</code> says.'],
        ['balanced("([)]")', false, 'The right number of each isn\'t enough: they cross.'],
        ['balanced("((")', false, 'At the end the pile should be empty.'],
        ['balanced("a)")', false, 'A closing bracket with an empty pile has nothing to match.'], ['balanced("")', true]]),
      hints: ['Before you pop, ask whether there is anything: <code>if not pile or pile.pop() != CLOSES[c]: return False</code>.', 'At the end, <code>return not pile</code>: true when nothing is left.'],
      solution: py`
CLOSES = {")": "(", "]": "[", "}": "{"}

def balanced(text):
    pile = []
    for c in text:
        if c in "([{":
            pile.append(c)
        elif c in CLOSES:
            if not pile or pile.pop() != CLOSES[c]:
                return False
    return not pile

for t in ["mix(a[0], {b})", "(]", "((", "a)"]:
    print(t, balanced(t))
`,
    },
    {
      say: `<p>A <b>queue</b> is the other way round: first in, first out, like people at a door. <code>a.pop(0)</code> on a list works but
        moves everything down, O(n). Python's <code>collections.deque</code> ("deck", a double-ended queue) is quick at both ends.</p>
        <p>When a queue has a fixed size, there is something even simpler, and it's inside every delay pedal: the <b>ring buffer</b>. A
        fixed row of cells, and one position where the next value goes. Past the last cell it wraps round to 0, writing over the oldest,
        like a loop of tape.</p>
        <p>The wrap is one operator: <code>(i + 1) % size</code>, where <code>%</code> is the remainder after dividing.</p>`,
      task: 'Finish <code>Ring</code>. <code>items()</code> gives what it holds, oldest first.',
      code: py`
import show

class Ring:
    def __init__(self, size):
        self.cells = [None] * size
        self.at = 0            # where the next value goes
        self.count = 0         # how many it holds

    def push(self, value):
        self.cells[self.at] = value
        # move on, wrap round, and count

    def items(self):
        size = len(self.cells)
        start = 0              # where is the oldest?
        return [self.cells[(start + k) % size]
                for k in range(self.count)]

r = Ring(4)
with show.film("a loop of tape", ms=800) as f:
    for n in range(1, 8):
        r.push(n)
        f.cells(r.cells, say=f"push {n}",
                pointers={"at": r.at})
print(r.items())
`,
      ...asks([
        ['_ring(3, [1, 2])', [1, 2], 'Not full yet: only what was pushed.'],
        ['_ring(3, [1, 2, 3])', [1, 2, 3]],
        ['_ring(3, [1, 2, 3, 4, 5])', [3, 4, 5], 'Full: 4 and 5 wrote over 1 and 2, so the oldest is now 3. Where is it, compared with <code>at</code>?'],
        ['_ring(1, [7, 8])', [8]],
        ['_cells()', 4, 'The row of cells should never grow: write over the oldest.', 'cells in Ring(4) after 100 pushes']],
      { setup: py`
def _ring(size, values):
    r = Ring(size)
    for v in values: r.push(v)
    return r.items()
def _cells():
    r = Ring(4)
    for v in range(100): r.push(v)
    return len(r.cells)
` }),
      hints: ['In push: <code>self.at = (self.at + 1) % len(self.cells)</code>, and <code>count</code> goes up but never past the size.',
        'The oldest is <code>count</code> cells behind <code>at</code>: <code>start = (self.at - self.count) % size</code>. In Python the remainder of a negative number comes out positive, so this wraps too.'],
      solution: py`
import show

class Ring:
    def __init__(self, size):
        self.cells = [None] * size
        self.at = 0            # where the next value goes
        self.count = 0         # how many it holds

    def push(self, value):
        size = len(self.cells)
        self.cells[self.at] = value
        self.at = (self.at + 1) % size
        self.count = min(self.count + 1, size)

    def items(self):
        size = len(self.cells)
        start = (self.at - self.count) % size
        return [self.cells[(start + k) % size]
                for k in range(self.count)]

r = Ring(4)
with show.film("a loop of tape", ms=800) as f:
    for n in range(1, 8):
        r.push(n)
        f.cells(r.cells, say=f"push {n}",
                pointers={"at": r.at})
print(r.items())
`,
    },
    quiz(`<p>What each one is good at:</p><table><tr><th></th><th>first</th><th>last</th><th>any position</th></tr>
        <tr><td>list (array)</td><td>O(n)</td><td>O(1)</td><td>O(1)</td></tr>
        <tr><td>linked list</td><td>O(1)</td><td>O(n), or O(1) if you keep the tail</td><td>O(n)</td></tr>
        <tr><td>deque</td><td>O(1)</td><td>O(1)</td><td>O(n) in the middle</td></tr>
        <tr><td>ring buffer</td><td>O(1)</td><td>O(1)</td><td>O(1), but its size is fixed</td></tr></table>
        <p>The first two columns are about adding and removing, the last about reading.</p>`,
      'A meter keeps the newest 1,000,000 readings. One arrives every millisecond and pushes out the oldest, and a chart keeps reading values from anywhere in the middle. What do you store them in?',
      ['a list: <code>append</code>, then <code>pop(0)</code>', '<code>deque(maxlen=1000000)</code>', 'a linked list', 'a ring buffer over a fixed list'], 3,
      'Yes. Adding, dropping and reading anywhere are all O(1), and it never asks for memory while it runs. That last part is why audio code is full of them.',
      { 0: 'Every <code>pop(0)</code> moves a million values down one cell, a thousand times a second.', 1: 'A tempting one: both ends are fine, and <code>maxlen</code> drops the oldest for you. But a deque is a chain of blocks, so reading in the middle means walking there.', 2: 'The ends are fine. The chart has to walk half a million links for one value.' }),
  ],
  outro: 'Row or chain, pile or queue: you choose by asking which end you\'ll touch.',
};

// ------------------------------------------------------------------ two fingers
const windowLesson = {
  id: 'window', title: 'two fingers', minutes: 22, bench: 'python',
  blurb: 'two pointers and sliding windows: one pass where the obvious way needs many',
  steps: [
    {
      say: `<p>A side of a tape is 30 minutes. You have the lengths of your recordings, <b>sorted</b> from short to long, and you want
        two that fill the side exactly.</p>
        <p>Trying every pair is O(n²). Instead, put one finger on the shortest and one on the longest, and add them up:</p>
        <ul><li>too long: move the right finger down to something shorter</li>
        <li>too short: move the left finger up to something longer</li></ul>
        <p>Each move uses up one recording, so there are at most n moves. This is the <b>two pointers</b> pattern.</p>`,
      task: 'Write <code>pair(a, total)</code>. Return the two positions, or <code>None</code> when no two of them fit.',
      code: py`
import watch

def pair(a, total):
    lo, hi = 0, len(a) - 1
    while lo < hi:
        a.point(lo=lo, hi=hi)          # for the film
        both = a[lo] + a[hi]
        # exactly right? too long? too short?
        break
    return None

lengths = watch.List([3, 5, 8, 11, 14, 17, 21, 26])
print(pair(lengths, 30))
lengths.film("two that make 30")
`,
      ...asks([
        ['_pair([1, 2, 4, 9], 6)', true, '2 and 4 make 6.', 'pair([1, 2, 4, 9], 6)'],
        ['_pair([5, 5], 10)', true, '', 'pair([5, 5], 10)'],
        ['_pair([1, 2, 4], 100)', null, 'Nothing fits: the fingers meet, and the loop ends.', 'pair([1, 2, 4], 100)'],
        ['_pair([5], 10)', null, 'One recording can\'t be used twice.', 'pair([5], 10)'], ['_pair([], 3)', null, '', 'pair([], 3)'],
        ['_many()', v => v[0] === true ? v[1] <= 8000 ? true : `Right answers, but ${v[1]} reads for a list of 1,000. Two fingers need a few thousand.` : `On 300 random lists it was wrong for ${show2(v[0])}.`, '', '300 random lists']],
      { files: watch, setup: py`
import random
def _pair(a, t):
    p = pair(watch.List(a), t)
    if p is None: return None
    i, j = p
    return True if i != j and a[i] + a[j] == t else [i, j]
def _many():
    rng = random.Random(4)
    for _ in range(300):
        a = sorted(rng.randrange(40) for _ in range(rng.randrange(9)))
        t = rng.randrange(80)
        can = any(a[i] + a[j] == t for i in range(len(a)) for j in range(i))
        if _pair(a, t) is not (True if can else None): return [[a, t], 0]
    big = watch.List(range(0, 2000, 2))
    pair(big, 1999)
    return [True, big.reads]
` }),
      hints: ['Three cases: <code>if both == total: return lo, hi</code>, then <code>if both &gt; total</code>, else.', 'Too long: <code>hi -= 1</code>. Too short: <code>lo += 1</code>. And take the <code>break</code> out.'],
      solution: py`
import watch

def pair(a, total):
    lo, hi = 0, len(a) - 1
    while lo < hi:
        a.point(lo=lo, hi=hi)          # for the film
        both = a[lo] + a[hi]
        if both == total:
            return lo, hi
        if both > total:
            hi -= 1
        else:
            lo += 1
    return None

lengths = watch.List([3, 5, 8, 11, 14, 17, 21, 26])
print(pair(lengths, 30))
lengths.film("two that make 30")
`,
    },
    quiz(`<p>It looks reckless. When 3 + 26 is too short, we drop the 3 for good, without trying it with anything else. A fast method is
        nearly always fast because it <b>throws things away unseen</b>, and you need a reason why that's safe.</p>`,
      'lo is on 3, hi is on 26, and the sum is too small for 30. Why can the 3 never be half of the answer?',
      ['because we\'d have found it earlier', 'because 26 is the longest partner still left, and even that isn\'t enough', 'because small numbers rarely make the total', 'it might be, but the loop comes back to it'], 1,
      'Yes. If the best possible partner fails, all the others do. That sentence is the whole proof, and it only works because the list is sorted.',
      { 0: 'We haven\'t tried 3 with 5 or 8, and we never will. Why is that fine?', 2: '"Rarely" isn\'t a reason to drop something for good.', 3: 'The fingers never turn back. That\'s what makes it one pass.' }),
    {
      say: `<p>Next: find the loudest stretch. You have a loudness reading for every second of a recording, and want the
        <code>k</code> seconds in a row with the biggest total.</p>
        <p>This version adds up every stretch from nothing, k reads each time. But two neighbouring stretches share almost everything.
        When the <b>window</b> slides one step, one reading leaves on the left and one arrives on the right.</p>`,
      task: 'Keep the answers, and lose the work: slide the window instead of adding it up again. Return where the loudest stretch starts (the first, if some are equal).',
      code: py`
import watch

def loudest(levels, k):
    best, where = None, 0
    for start in range(len(levels) - k + 1):
        total = 0
        for i in range(start, start + k):
            total += levels[i]
        if best is None or total > best:
            best, where = total, start
    return where

levels = watch.List([2, 3, 9, 4, 1, 7, 8, 6, 2, 1])
print("starts at", loudest(levels, 3))
print("reads:", levels.reads)
levels.film("the loudest three seconds")
`,
      ...asks([
        ['loudest([1, 5, 5, 1], 2)', 1], ['loudest([4, 1, 1], 1)', 0], ['loudest([1, 2, 3], 3)', 0, 'When the window is as wide as the list there is one stretch.'],
        ['loudest([3, 3, 3], 2)', 0, 'Equal stretches: keep the first.'],
        ['_same()', true, 'Check what leaves and what arrives: when the window starts at <code>s</code>, the reading that left is at <code>s - 1</code> and the new one at <code>s + k - 1</code>.', 'the same answers as adding up, on 200 lists'],
        ['_reads()', v => v <= 6000 ? true : `Right answers, but 2,000 readings with a window of 500 took ${v.toLocaleString('en')} reads. Each reading needs to arrive once and leave once.`, '', 'reads']],
      { files: watch, setup: py`
import random
def _same():
    rng = random.Random(2)
    for _ in range(200):
        a = [rng.randrange(10) for _ in range(rng.randrange(1, 12))]; k = rng.randrange(1, len(a) + 1)
        sums = [sum(a[s:s + k]) for s in range(len(a) - k + 1)]
        if loudest(list(a), k) != sums.index(max(sums)): return [a, k, loudest(list(a), k)]
    return True
def _reads():
    a = watch.List([(i * 37) % 101 for i in range(2000)])
    loudest(a, 500)
    return a.reads
` }),
      hints: ['Add up the first window once, before the loop.', 'Then for each later start: <code>total += levels[start + k - 1] - levels[start - 1]</code>.'],
      solution: py`
import watch

def loudest(levels, k):
    total = 0
    for i in range(k):
        total += levels[i]
    best, where = total, 0
    for start in range(1, len(levels) - k + 1):
        total += levels[start + k - 1] - levels[start - 1]
        if total > best:
            best, where = total, start
    return where

levels = watch.List([2, 3, 9, 4, 1, 7, 8, 6, 2, 1])
print("starts at", loudest(levels, 3))
print("reads:", levels.reads)
levels.film("the loudest three seconds")
`,
    },
    {
      say: `<p>A window can also stretch and shrink. Question: what's the longest run of notes in which <b>no note repeats</b>?</p>
        <p>The right finger takes in one new note at a time. If that note is already in the window, the left finger lets notes go until
        it isn't. A set knows what's inside.</p>
        <p>There's a loop inside a loop here, but it isn't O(n²): each note comes in once and goes out at most once, so 2n moves in
        all. Count what the fingers do, not how deep the loops are.</p>`,
      task: 'Write <code>longest(notes)</code>: how long the longest run without a repeat is.',
      code: py`
def longest(notes):
    inside = set()
    lo = 0
    best = 0
    for hi in range(len(notes)):
        # let notes go until notes[hi] fits, then add it
        best = max(best, hi - lo + 1)
    return best

print(longest(["C", "E", "G", "E", "A", "B", "C"]))
`,
      ...asks([
        ['longest(["C", "E", "G", "E", "A", "B", "C"])', 5, 'G E A B C is five different notes in a row.'],
        ['longest(["C", "C", "C"])', 1], ['longest([])', 0], ['longest("abba")', 2, 'When the second b arrives, both the a and the first b have to go.'],
        ['longest("abcdef")', 6],
        ['_same()', true, 'Let notes go one by one from <code>lo</code>, and take each out of the set too.', '300 random melodies']],
      { setup: py`
import random
def _same():
    rng = random.Random(6)
    for _ in range(300):
        a = [rng.choice("ABCDE") for _ in range(rng.randrange(12))]
        want = max([j - i for i in range(len(a)) for j in range(i, len(a) + 1) if len(set(a[i:j])) == j - i] or [0])
        if longest(a) != want: return ["".join(a), "gave", longest(a), "not", want]
    return True
` }),
      hints: ['<code>while notes[hi] in inside:</code> take <code>notes[lo]</code> out of the set and move <code>lo</code> up.', 'After the while: <code>inside.add(notes[hi])</code>.'],
      solution: py`
def longest(notes):
    inside = set()
    lo = 0
    best = 0
    for hi in range(len(notes)):
        while notes[hi] in inside:
            inside.remove(notes[lo])
            lo += 1
        inside.add(notes[hi])
        best = max(best, hi - lo + 1)
    return best

print(longest(["C", "E", "G", "E", "A", "B", "C"]))
`,
    },
    {
      say: `<p>A bug hunt. <code>shortest</code> should give the smallest number of recordings in a row that add up to at least
        <code>need</code> minutes, or 0 when even all of them don't.</p>
        <p>It passes the first example, and it's wrong on the second: the 10 alone would do.</p>`,
      task: 'Find the one word that is wrong, and repair it.',
      code: py`
def shortest(minutes, need):
    lo, total, best = 0, 0, 0
    for hi in range(len(minutes)):
        total += minutes[hi]
        if total >= need:
            size = hi - lo + 1
            best = size if best == 0 else min(best, size)
            total -= minutes[lo]
            lo += 1
    return best

print(shortest([4, 3, 5, 2], 8), "should be 2")
print(shortest([1, 1, 1, 10], 10), "should be 1")
`,
      ...asks([
        ['shortest([4, 3, 5, 2], 8)', 2], ['shortest([1, 1, 1, 10], 10)', 1, 'After the 10 arrives the window can shrink more than one step. How often does the code let it?'],
        ['shortest([1, 2], 50)', 0], ['shortest([], 5)', 0], ['shortest([2, 2, 2, 9, 2], 9)', 1], ['shortest([5, 1, 3, 5, 10, 7, 4, 9, 2, 8], 15)', 2]]),
      hints: ['One new recording can make several old ones unnecessary.', 'An <code>if</code> happens once. Which word happens as long as it\'s true?'],
      solution: py`
def shortest(minutes, need):
    lo, total, best = 0, 0, 0
    for hi in range(len(minutes)):
        total += minutes[hi]
        while total >= need:
            size = hi - lo + 1
            best = size if best == 0 else min(best, size)
            total -= minutes[lo]
            lo += 1
    return best

print(shortest([4, 3, 5, 2], 8), "should be 2")
print(shortest([1, 1, 1, 10], 10), "should be 1")
`,
    },
    quiz(`<p>A window that grows and shrinks rests on a promise: taking something in pushes the total one way, letting something go pushes it
        back. When the promise breaks, the method gives wrong answers and says nothing.</p>`,
      'For which of these does <code>shortest</code>, as you repaired it, quietly go wrong?',
      ['the same number many times: [2, 2, 2, 2]', 'money in and out: [5, -4, 7, -2, 6]', 'a list with zeros: [0, 3, 0, 5]', 'a list that isn\'t sorted: [9, 1, 4]'], 1,
      'Yes. With negative numbers, letting go of a -4 makes the total bigger, so "stop shrinking when it\'s too small" throws away good windows. Running totals and a different structure solve that one.',
      { 0: 'Repeats are fine: each still adds something.', 2: 'Zeros don\'t push the total the wrong way, so the promise holds.', 3: 'Two pointers from both ends needed sorting. A window over neighbours doesn\'t: the order is part of the question.' }),
  ],
  outro: 'When a question says "in a row", or the list is sorted, try two fingers before two loops.',
};
const show2 = v => JSON.stringify(v);

// ------------------------------------------------------------------ hash tables
const TABLE = py`
"""tabledraw: draws a hash table made of rows of (key, value) pairs."""
import show

def draw(rows, title=None):
    show.table([[i, "   ".join(f"{k}: {v}" for k, v in row)]
                for i, row in enumerate(rows)],
               columns=["slot", "what is in it"], title=title)
`;
const NAMES = py`
def _names(n): return [f"take {i:04d}" for i in range(n)]
`;
const hash = {
  id: 'hash', title: 'a table that knows where', minutes: 30, bench: 'python',
  blurb: 'build your own dictionary: hashing, collisions, growing, deleting, and keys that attack',
  steps: [
    {
      say: `<p>A dictionary finds one name among a million in about one step. How? It doesn't look. It <b>works out</b> where the name must
        be.</p>
        <p>Take a row of cells, called <b>slots</b>. Turn the key into a number, then use the remainder <code>% size</code> to land on
        a slot. The function that turns a key into a number is a <b>hash function</b>.</p>
        <p>This one uses the length of the name. It's a poor choice: "rain", "tram" and every other four-letter name land in the same
        slot. A good hash uses every letter <i>and</i> its place, so "tar" and "rat" differ. The usual recipe:</p>
        ${pre`
h = 0
for c in key:
    h = h * 31 + ord(c)`}<p><code>ord</code> gives the number of a letter: <code>ord("a")</code> is 97.</p>`,
      task: 'Repair <code>slot</code>, so a thousand names spread out over a hundred slots.',
      code: py`
import show

def slot(key, size):
    return len(key) % size

piles = [0] * 100
for n in range(1000):
    piles[slot(f"take {n:04d}", 100)] += 1
show.bars(piles, title="names in each slot")
print("the biggest pile:", max(piles))
`,
      ...asks([
        ['slot("rain", 100) == slot("rain", 100)', true, 'The same key must always give the same slot, or you\'ll never find it again.'],
        ['all(0 <= slot(k, 7) < 7 for k in ["a", "gulls", ""])', true, 'The answer has to be a slot: 0 up to size - 1. End with <code>% size</code>.'],
        ['slot("tar", 1009) != slot("rat", 1009)', true, 'The same letters in another order should land elsewhere. Multiply before you add.'],
        ['_worst()', v => v <= 30 ? true : `The biggest pile holds ${v} of the 1,000 names. Spread evenly it would be 10, and up to 30 is fine.`, '', 'the biggest pile']],
      { setup: py`
def _worst():
    p = [0] * 100
    for n in range(1000): p[slot(f"take {n:04d}", 100)] += 1
    return max(p)
` }),
      hints: ['Put the four lines of the recipe in the function, and return <code>h % size</code>.'],
      solution: py`
import show

def slot(key, size):
    h = 0
    for c in key:
        h = h * 31 + ord(c)
    return h % size

piles = [0] * 100
for n in range(1000):
    piles[slot(f"take {n:04d}", 100)] += 1
show.bars(piles, title="names in each slot")
print("the biggest pile:", max(piles))
`,
    },
    {
      say: `<p>Even a good hash sends two keys to the same slot sometimes. With 23 people in a room, two probably share a birthday, and
        slots are no different. That's a <b>collision</b>, and a table has to live with it.</p>
        <p>The simplest way is <b>chaining</b>: each slot holds a small list of <code>(key, value)</code> pairs. To find a key you go
        to its slot and look through that short list only.</p>`,
      task: 'Write <code>put</code> and <code>get</code>. Putting a key that\'s already there replaces its value. Getting one that isn\'t gives <code>None</code>.',
      code: py`
import tabledraw

def slot(key, size):
    h = 0
    for c in key:
        h = h * 31 + ord(c)
    return h % size

class Table:
    def __init__(self, size=8):
        self.rows = [[] for _ in range(size)]

    def put(self, key, value):
        row = self.rows[slot(key, len(self.rows))]
        # replace the pair if the key is here, else append

    def get(self, key):
        row = self.rows[slot(key, len(self.rows))]

names = ["rain", "tram", "gulls", "kettle",
         "bells", "owl", "pier", "frost"]
t = Table()
for i, name in enumerate(names):
    t.put(name, i)
tabledraw.draw(t.rows, "eight names, eight slots")
print(t.get("gulls"), t.get("whale"))
`,
      ...asks([
        ['_t([["a", 1], ["b", 2]], ["a", "b"])', [1, 2]],
        ['_t([["a", 1]], ["z"])', [null], 'A missing key gives <code>None</code>.'],
        ['_t([["a", 1], ["a", 5]], ["a"])', [5], 'Putting a key again replaces the old value.'],
        ['_one()', 1, 'There should be one pair for a key, however often you put it.', 'pairs after putting "a" three times'],
        ['_t([["a", 1], ["b", 2], ["c", 3]], ["a", "b", "c"], 1)', [1, 2, 3], 'With one slot, everything collides. Compare the keys in the row: don\'t trust the slot alone.', 'three keys in a table of one slot'],
        ['_t([["a", 0]], ["a"])', [0], 'The value 0 is a value too.']],
      { files: { 'tabledraw.py': TABLE }, setup: py`
def _t(pairs, ask, size=8):
    t = Table(size)
    for k, v in pairs: t.put(k, v)
    return [t.get(k) for k in ask]
def _one():
    t = Table()
    for v in range(3): t.put("a", v)
    return sum(len(r) for r in t.rows)
` }),
      hints: ['<code>for i, (k, v) in enumerate(row):</code> then <code>if k == key: row[i] = (key, value); return</code>. After the loop, append.', 'get: the same loop, returning <code>v</code>. A function that ends without <code>return</code> gives <code>None</code>.'],
      solution: py`
import tabledraw

def slot(key, size):
    h = 0
    for c in key:
        h = h * 31 + ord(c)
    return h % size

class Table:
    def __init__(self, size=8):
        self.rows = [[] for _ in range(size)]

    def put(self, key, value):
        row = self.rows[slot(key, len(self.rows))]
        for i, (k, v) in enumerate(row):
            if k == key:
                row[i] = (key, value)
                return
        row.append((key, value))

    def get(self, key):
        row = self.rows[slot(key, len(self.rows))]
        for k, v in row:
            if k == key:
                return v

names = ["rain", "tram", "gulls", "kettle",
         "bells", "owl", "pier", "frost"]
t = Table()
for i, name in enumerate(names):
    t.put(name, i)
tabledraw.draw(t.rows, "eight names, eight slots")
print(t.get("gulls"), t.get("whale"))
`,
    },
    {
      say: `<p>Put 2,000 names in 8 slots and every slot holds 250. We're back to looking through a list. What matters is the <b>load
        factor</b>: how many keys there are for each slot. Keep it below about 1 and the rows stay short.</p>
        <p>So the table grows, the way your <code>Row</code> did: when it gets too full, make twice as many slots. There's one trap. You
        can't copy the rows across, because the slot depends on the size: 11 % 8 is 3, but 11 % 16 is 11. Every key has to be
        <b>placed again</b>.</p>`,
      task: 'Write <code>grow</code>: twice the slots, every pair placed again. <code>put</code> already calls it when there are more keys than slots.',
      code: py`
def slot(key, size):
    h = 0
    for c in key:
        h = h * 31 + ord(c)
    return h % size

class Table:
    def __init__(self, size=8):
        self.rows = [[] for _ in range(size)]
        self.count = 0

    def grow(self):
        pass

    def put(self, key, value):
        row = self.rows[slot(key, len(self.rows))]
        for i, (k, v) in enumerate(row):
            if k == key:
                row[i] = (key, value)
                return
        row.append((key, value))
        self.count += 1
        if self.count > len(self.rows):
            self.grow()

    def get(self, key):
        for k, v in self.rows[slot(key, len(self.rows))]:
            if k == key:
                return v

t = Table()
for n in range(2000):
    t.put(f"take {n:04d}", n)
print("slots:", len(t.rows))
print("longest row:", max(len(r) for r in t.rows))
`,
      ...asks([
        ['_big()[0]', v => v === 2000 ? true : `After 2,000 puts only ${v} keys can still be found. A key's slot changes when the size does: work it out again with the new size.`, '', 'keys found'],
        ['_big()[1]', v => v >= 1000 ? true : `2,000 keys, and there are ${v} slots. <code>grow</code> should double them every time it's called.`],
        ['_big()[2]', v => v <= 12 ? true : `The longest row holds ${v} pairs.`],
        ['_big()[3]', 2000, 'The count should still be the number of keys: growing adds none.', 'count']],
      { setup: NAMES + py`
def _big():
    t = Table()
    for i, k in enumerate(_names(2000)): t.put(k, i)
    return [sum(t.get(k) == i for i, k in enumerate(_names(2000))), len(t.rows), max(map(len, t.rows)), t.count]
` }),
      hints: ['Keep the old rows: <code>old = self.rows</code>. Then make new empty ones, twice as many.', 'For every <code>(k, v)</code> in every old row: <code>self.rows[slot(k, len(self.rows))].append((k, v))</code>.'],
      solution: py`
def slot(key, size):
    h = 0
    for c in key:
        h = h * 31 + ord(c)
    return h % size

class Table:
    def __init__(self, size=8):
        self.rows = [[] for _ in range(size)]
        self.count = 0

    def grow(self):
        old = self.rows
        self.rows = [[] for _ in range(2 * len(old))]
        for row in old:
            for k, v in row:
                at = slot(k, len(self.rows))
                self.rows[at].append((k, v))

    def put(self, key, value):
        row = self.rows[slot(key, len(self.rows))]
        for i, (k, v) in enumerate(row):
            if k == key:
                row[i] = (key, value)
                return
        row.append((key, value))
        self.count += 1
        if self.count > len(self.rows):
            self.grow()

    def get(self, key):
        for k, v in self.rows[slot(key, len(self.rows))]:
            if k == key:
                return v

t = Table()
for n in range(2000):
    t.put(f"take {n:04d}", n)
print("slots:", len(t.rows))
print("longest row:", max(len(r) for r in t.rows))
`,
    },
    {
      say: `<p>The other family is <b>open addressing</b>: no lists, one key in each slot. If your slot is taken, try the next one, and the
        next, wrapping round at the end. That's <b>linear probing</b>. Everything sits in one row of memory, which computers read very
        quickly, and Python's own dictionary is of this family (with a cleverer order of trying).</p>
        <p>To find a key, walk the same way from its home slot. If you reach an <b>empty</b> slot, you can stop: it isn't here, because
        it would have been put there.</p>
        <p>The keys here are whole numbers and a key's home is <code>key % size</code>, so you can follow it by eye.</p>`,
      task: 'Write <code>probe(cells, key)</code>: the position where the key is, or the first empty one on its way. If it\'s neither (the row is full), <code>None</code>.',
      code: py`
import show

def probe(cells, key):
    size = len(cells)
    home = key % size
    return home

cells = [None] * 8
with show.film("each key finds a place", ms=1200) as f:
    for key in [3, 11, 6, 19, 14, 7]:
        at = probe(cells, key)
        cells[at] = key
        f.cells(cells, here=at, look=key % 8,
                say=f"{key}: home {key % 8}, now in {at}")
`,
      ...asks([
        ['probe([None] * 8, 3)', 3],
        ['probe([None, None, None, 3, None, None, None, None], 11)', 4, '11 has home 3, which is taken by another key: try the next.'],
        ['probe([None, None, None, 3, 11, 19, None, None], 19)', 5, 'It\'s already there: give its position.'],
        ['probe([None, None, None, None, None, None, None, 7], 15)', 0, 'After the last slot comes slot 0.'],
        ['probe([0, 1, 2], 5)', null, 'Full, and 5 isn\'t in it: give <code>None</code> after <code>size</code> tries.'],
        ['probe([0, 1, 2], 1)', 1]]),
      hints: ['<code>for step in range(size):</code> look at <code>at = (home + step) % size</code>.', 'Return <code>at</code> when the cell is <code>None</code> or equal to <code>key</code>.'],
      solution: py`
import show

def probe(cells, key):
    size = len(cells)
    home = key % size
    for step in range(size):
        at = (home + step) % size
        if cells[at] is None or cells[at] == key:
            return at

cells = [None] * 8
with show.film("each key finds a place", ms=1200) as f:
    for key in [3, 11, 6, 19, 14, 7]:
        at = probe(cells, key)
        cells[at] = key
        f.cells(cells, here=at, look=key % 8,
                say=f"{key}: home {key % 8}, now in {at}")
`,
    },
    {
      say: `<p>A bug hunt, and a famous one. 3, 11 and 19 all have home 3, so they sit in slots 3, 4 and 5. We remove 11, and suddenly 19
        has vanished, though it's still in the row.</p>
        <p>Run it. The walk towards 19 meets the hole that 11 left, and stops: "empty, so it isn't here".</p>
        <p>The usual repair is a <b>tombstone</b>: a mark that says "something was here, keep walking".</p>`,
      task: 'Make <code>remove</code> leave <code>GONE</code> behind instead of a hole. Check that <code>find</code> walks past it.',
      code: py`
import show
GONE = "x"

def find(cells, key):
    for step in range(len(cells)):
        at = (key + step) % len(cells)
        if cells[at] is None:
            return None
        if cells[at] == key:
            return at
    return None

def remove(cells, key):
    at = find(cells, key)
    if at is not None:
        cells[at] = None

cells = [None, None, None, 3, 11, 19, None, None]
remove(cells, 11)
at = find(cells, 19)
print("19 is at", at)
show.cells(cells, look=[5], title="after removing 11")
`,
      ...asks([
        ['_after(11, 19)', 5, 'Walking from slot 3, <code>find</code> should pass slot 4 and reach 5.', 'where 19 is after removing 11'],
        ['_after(11, 11)', null, '11 was removed, so it shouldn\'t be found.', 'where 11 is after removing it'],
        ['_after(3, 19)', 5, '', 'where 19 is after removing 3'], ['_after(11, 27)', null, '27 was never there.', 'where 27 is']],
      { setup: py`
def _after(out, key):
    c = [None, None, None, 3, 11, 19, None, None]
    remove(c, out)
    return find(c, key)
` }),
      hints: ['Only one line changes. <code>GONE</code> is not <code>None</code> and never equals a key, so <code>find</code> walks on by itself.'],
      solution: py`
import show
GONE = "x"

def find(cells, key):
    for step in range(len(cells)):
        at = (key + step) % len(cells)
        if cells[at] is None:
            return None
        if cells[at] == key:
            return at
    return None

def remove(cells, key):
    at = find(cells, key)
    if at is not None:
        cells[at] = GONE

cells = [None, None, None, 3, 11, 19, None, None]
remove(cells, 11)
at = find(cells, 19)
print("19 is at", at)
show.cells(cells, look=[5], title="after removing 11")
`,
    },
    {
      say: `<p>A hash table is O(1) on average, and O(n) when every key lands in the same slot. By accident that never happens. On purpose it
        does: if a stranger chooses the keys (names in a web form, say) and knows your hash, they can send thousands that collide and
        your server spends its day walking one row.</p>
        <p>With the recipe <code>h * 31 + ord(c)</code> it's easy. "Aa" gives 65 × 31 + 97 = 2112, and "BB" gives 66 × 31 + 66 = 2112.
        And if two pieces hash the same, you can swap one for the other <i>anywhere</i> in a text without changing its hash.</p>`,
      task: 'Write <code>attack(blocks)</code>: all the texts made of that many blocks, each block "Aa" or "BB". 6 blocks give 64 different keys with one single hash.',
      code: py`
def h(key):
    total = 0
    for c in key:
        total = total * 31 + ord(c)
    return total

def attack(blocks):
    keys = [""]
    # for each block, every key so far gets both endings
    return keys

keys = attack(6)
print(len(set(keys)), "different keys")
print(len({h(k) for k in keys}), "different hashes")
print(keys[:4])
`,
      ...asks([
        ['len(set(attack(1)))', 2], ['len(set(attack(6)))', 64, 'Every block doubles the number of keys.'],
        ['len({h(k) for k in attack(6)})', 1, 'They should all have the same hash. Build them from whole blocks, "Aa" or "BB".'], ['len(set(attack(10)))', 1024]]),
      hints: ['Repeat <code>blocks</code> times: <code>keys = [k + end for k in keys for end in ("Aa", "BB")]</code>.'],
      solution: py`
def h(key):
    total = 0
    for c in key:
        total = total * 31 + ord(c)
    return total

def attack(blocks):
    keys = [""]
    for _ in range(blocks):
        keys = [k + end for k in keys
                for end in ("Aa", "BB")]
    return keys

keys = attack(6)
print(len(set(keys)), "different keys")
print(len({h(k) for k in keys}), "different hashes")
print(keys[:4])
`,
    },
    quiz(`<p>Python's answer is a secret. When it starts, it picks a random number and mixes it into the hash of every text, so
        <code>hash("rain")</code> is different each time you run a program and nobody can prepare keys in advance. (Set the environment
        variable <code>PYTHONHASHSEED</code> to switch that off when you need two runs to be alike.) One lesson follows: never save the
        result of <code>hash()</code> in a file.</p>
        <p>A hash table has one more weakness, and it's the opposite of its strength: it scatters keys on purpose.</p>`,
      'Which of these is a dictionary the <b>wrong</b> tool for?',
      ['counting how often each word appears', 'the next gig after a given date', 'finding a recording by its exact name', 'remembering which files were already copied'], 1,
      'Yes. "Next after" is a question about order, and hashing destroys order. A sorted list or a search tree keeps neighbours together: both are coming up.',
      { 0: 'Perfect for it: one step to find each word\'s counter.', 2: 'This is exactly what it does best.', 3: 'A set, which is a dictionary with only keys. Good choice.' }),
  ],
  outro: 'You\'ve built the thing behind every <code>{}</code>, and you know the two ways it can go wrong.',
};

export const containers = [count, rows, windowLesson, hash];
