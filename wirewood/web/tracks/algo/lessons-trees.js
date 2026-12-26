// algo, chapter 1 (second half): recursion, trees, heaps.
import { py, pre, asks, quiz } from './kit.js';
import { WATCH, CALLS, HEAPDRAW } from './files.js';

// ------------------------------------------------------------------ recursion
const recurse = {
  id: 'recurse', title: 'a function that calls itself', minutes: 26, bench: 'python',
  blurb: 'recursion, the stack of open calls, and what to do when it gets too deep',
  steps: [
    {
      say: `<p>You have folders of recordings, and folders inside folders. Written as a list, a number is a file's length in minutes, and a
        list is a folder:</p>
        ${pre`[3, [4, 1], [2, [5, 5]]]`}
        <p>How long is it all together? Notice that a folder inside is <b>the same problem, smaller</b>. So the function that adds up a
        folder can hand each inner folder to itself. That's <b>recursion</b>.</p>
        <p>It needs a case that's small enough to answer without calling again, the <b>base case</b>. Here it's an empty folder, or one
        with only files: the loop ends by itself.</p>
        <p>Every open call waits for the one it made. They pile up like a stack, and you can watch it: <code>calls.film</code> shows the
        open calls, newest on the right.</p>`,
      task: 'Finish <code>total</code> for folders inside folders. <code>isinstance(x, list)</code> asks whether x is a list.',
      code: py`
import calls

@calls.watched
def total(folder):
    minutes = 0
    for x in folder:
        if isinstance(x, list):
            pass             # a folder: how long is it?
        else:
            minutes += x
    return minutes

print(total([3, [4, 1], [2, [5, 5]]]))
calls.film(total)
calls.tree(total)
`,
      ...asks([
        ['total([3, [4, 1], [2, [5, 5]]])', 20], ['total([])', 0], ['total([1, 2])', 3], ['total([[[[7]]]])', 7, 'Let <code>total</code> itself add up the inner folder, however deep.'],
        ['total([[], [1, []]])', 1]], { files: { 'calls.py': CALLS } }),
      hints: ['You already have a function that adds up a folder. You\'re inside it.', '<code>minutes += total(x)</code>'],
      solution: py`
import calls

@calls.watched
def total(folder):
    minutes = 0
    for x in folder:
        if isinstance(x, list):
            minutes += total(x)
        else:
            minutes += x
    return minutes

print(total([3, [4, 1], [2, [5, 5]]]))
calls.film(total)
calls.tree(total)
`,
    },
    {
      say: `<p>How do you get 2¹⁰⁰⁰? Multiplying by 2 a thousand times works, one call each. But look:</p>
        ${pre`2^1000 = 2^500 × 2^500`}
        <p>Work out the half <b>once</b>, and multiply it by itself. Each call halves the problem, so about 10 calls do it, because
        1000 can be halved about 10 times. Halving is what <b>O(log n)</b> means.</p>
        <p>When n is odd, one factor is left over.</p>`,
      task: 'Rewrite <code>power(x, n)</code> so that it halves n. Its calls are counted.',
      code: py`
import calls

@calls.watched
def power(x, n):
    if n == 0:
        return 1
    return x * power(x, n - 1)

print(power(2, 10), "in", power.calls, "calls")
calls.tree(power)
`,
      ...asks([
        ['power(2, 10)', 1024], ['power(3, 5)', 243, 'When n is odd, multiply by x once more.'], ['power(7, 0)', 1], ['power(2, 1)', 2], ['power(0.5, 2)', 0.25],
        ['_calls()', v => v <= 12 ? true : `Right answers, but 2 to the 500 took ${v} calls. Two things to check: does each call halve n, and does it call itself only <b>once</b> and keep the answer?`]],
      { files: { 'calls.py': CALLS }, setup: py`
def _calls():
    before = power.calls
    power(2, 500)
    return power.calls - before
` }),
      hints: ['<code>half = power(x, n // 2)</code>, where <code>//</code> divides and rounds down.', 'Then <code>half * half</code> for even n, and <code>half * half * x</code> for odd n. <code>n % 2</code> is 1 when n is odd.'],
      solution: py`
import calls

@calls.watched
def power(x, n):
    if n == 0:
        return 1
    half = power(x, n // 2)
    if n % 2 == 1:
        return half * half * x
    return half * half

print(power(2, 10), "in", power.calls, "calls")
calls.tree(power)
`,
    },
    quiz(`<p>The shape of the calls is the cost. One call that makes <b>one</b> smaller call is a line. One that makes <b>two</b> is a tree,
        and trees get big fast.</p>
        <p>The picture is the famous example: each number is the sum of the two before it, <code>fib(n) = fib(n-1) + fib(n-2)</code>,
        written exactly like that. Count how often <code>fib(2)</code> is worked out, just for 6.</p>`,
      '<code>fib(6)</code> needs 25 calls. What happens at <code>fib(40)</code>?',
      ['about 40 calls', 'about 1,600 calls', 'more than 300 million calls'], 2,
      'Yes: 331,160,281. Each step up multiplies the work by about 1.6, which is exponential growth. The cure isn\'t avoiding recursion, it\'s remembering answers. That\'s a lesson of its own, in the next chapter.',
      { 0: 'It would be, if every number were worked out once. Look at the picture: it isn\'t.', 1: '40² would be a pair for every pair. But the tree nearly doubles with each step.' },
      { fig: { kind: 'tree', title: 'fib(6)', root: fibTree(6) } }),
    {
      say: `<p>Open calls take memory, and Python stops you at about a thousand of them, with a <code>RecursionError</code>. For folders
        that's plenty. For a chain of 5,000 linked things it isn't.</p>
        <p>The way out: a stack of your own. The things you still have to look at go on a list, and a loop takes one off at a time. It's
        the same method, and your list can hold millions.</p>`,
      task: 'Write <code>deepest(folder)</code> without any call to itself: how many folders are inside each other? <code>[]</code> is 1, <code>[1, [2]]</code> is 2. It\'s tested on 5,000 levels.',
      code: py`
def deepest(folder):
    most = 0
    for x in folder:
        if isinstance(x, list):
            most = max(most, deepest(x))
    return 1 + most

nest = []
for _ in range(5000):
    nest = [nest]

print(deepest([1, [2, [3]], [4]]))
print(deepest(nest))
`,
      ...asks([
        ['deepest([])', 1], ['deepest([1, [2, [3]], [4]])', 3], ['deepest([[], [[]], 5])', 3],
        ['deepest(_nest(5000))', 5001, '', 'deepest on 5,000 levels'], ['deepest(_nest(20000))', 20001, '', 'deepest on 20,000 levels']],
      { setup: py`
def _nest(n):
    a = []
    for _ in range(n): a = [a]
    return a
` }),
      hints: ['Put pairs on the pile: a folder, and how deep it is. Start with <code>todo = [(folder, 1)]</code>.',
        '<code>while todo: f, depth = todo.pop()</code>. Keep the biggest depth, and for every list x in f: <code>todo.append((x, depth + 1))</code>.'],
      solution: py`
def deepest(folder):
    todo = [(folder, 1)]
    most = 0
    while todo:
        f, depth = todo.pop()
        most = max(most, depth)
        for x in f:
            if isinstance(x, list):
                todo.append((x, depth + 1))
    return most

nest = []
for _ in range(5000):
    nest = [nest]

print(deepest([1, [2, [3]], [4]]))
print(deepest(nest))
`,
    },
    {
      say: `<p>Recursion is at its best when you have to go through <b>every possibility</b>. You own three pedals. Which sets could you take
        to a gig? For each pedal there are two answers, in or out, so 2 × 2 × 2 = 8 sets.</p>
        <p>Think of it as: decide about the first pedal, then let the function handle the rest. Every set of the rest appears twice, once
        without the first pedal and once with it.</p>`,
      task: 'Write <code>sets(things)</code>: a list of all the sets, each a list. The empty one counts too. The order doesn\'t matter.',
      code: py`
def sets(things):
    if not things:
        return [[]]      # nothing left: one empty set
    first, rest = things[0], things[1:]
    # all the sets of the rest, without and with the first
    return []

for s in sets(["delay", "fuzz", "loop"]):
    print(s)
`,
      ...asks([
        ['sets([])', [[]]], ['_norm(["a"])', [[], ['a']], '', 'sets(["a"])'], ['_norm(["a", "b"])', [[], ['a'], ['a', 'b'], ['b']], '', 'sets(["a", "b"])'],
        ['len(sets(list(range(10))))', 1024, 'Ten things give 2 to the 10th.'], ['len({tuple(sorted(s)) for s in sets([1, 2, 3, 4])})', 16, 'Every set should be there once.']],
      { setup: 'def _norm(t): return sorted(sorted(s) for s in sets(t))\n' }),
      hints: ['<code>without = sets(rest)</code>', '<code>return without + [[first] + s for s in without]</code>'],
      solution: py`
def sets(things):
    if not things:
        return [[]]      # nothing left: one empty set
    first, rest = things[0], things[1:]
    without = sets(rest)
    return without + [[first] + s for s in without]

for s in sets(["delay", "fuzz", "loop"]):
    print(s)
`,
    },
    quiz(`<p>Anything a loop can do, recursion can, and the other way round. So choose by the shape of the data: a flat row suits a loop,
        something that contains smaller copies of itself suits recursion.</p>`,
      'Which of these would you write with a plain loop?',
      ['printing a folder with everything inside it', 'listing every order of five songs', 'adding up a million numbers in a list', 'working out <code>2 * (3 + (4 - 1))</code> from its text'], 2,
      'Yes. A list is flat, so recursion gains nothing, and a million open calls would hit the limit.',
      { 0: 'Folders contain folders, so recursion fits it like a glove.', 1: 'Choose a first song, then solve the same problem for the other four: recursion.', 3: 'Brackets contain expressions, which contain brackets. Recursion again.' }),
  ],
  outro: 'Smaller copy, base case, trust. And when it gets too deep, a pile of your own.',
};
function fibTree(n) { return n < 2 ? { v: 'fib ' + n } : { v: 'fib ' + n, mark: n === 2 ? 'here' : '', kids: [fibTree(n - 1), fibTree(n - 2)] }; }

// ------------------------------------------------------------------ trees
const NODE = py`
"""node: a tree node, and a way to write trees down.

  Node(5, left, right)
  tree(5, tree(2), tree(9))     the same, shorter to type
"""
class Node:
    def __init__(self, value, left=None, right=None):
        self.value = value
        self.left = left
        self.right = right

def tree(value, left=None, right=None):
    return Node(value, left, right)
`;
const treeSetup = py`
def _in(t): return _in(t.left) + [t.value] + _in(t.right) if t else []
def _shape(t): return [t.value, _shape(t.left), _shape(t.right)] if t else None
def _hi(t):
    best, todo = 0, [(t, 1)]
    while todo:
        n, d = todo.pop()
        if n: best = max(best, d); todo += [(n.left, d + 1), (n.right, d + 1)]
    return best
`;
const trees = {
  id: 'trees', title: 'trees', minutes: 32, bench: 'python',
  blurb: 'walk a tree four ways, build a search tree, and see why it has to stay balanced',
  steps: [
    {
      say: `<p>A <b>tree</b> is a linked list that branches. Each node holds a value and links to its children. The one on top is the
        <b>root</b>, and nodes without children are <b>leaves</b>. In a <b>binary tree</b> there are at most two children, left and
        right.</p>
        <p>To visit every node you go left, go right, and use the node itself. The only question is when you use it:</p>
        <ul><li><b>preorder</b>: the node, then left, then right</li><li><b>inorder</b>: left, then the node, then right</li>
        <li><b>postorder</b>: left, then right, then the node</li></ul>
        <p>Folders need postorder for their size, because you must know the insides first. Run the film to see preorder.</p>`,
      task: 'Write <code>inorder</code> and <code>postorder</code>. Each gives a list of values.',
      code: py`
import show
from node import tree

def preorder(n):
    if n is None:
        return []
    left, right = preorder(n.left), preorder(n.right)
    return [n.value] + left + right

def inorder(n):
    return []

def postorder(n):
    return []

t = tree(5, tree(2, tree(1), tree(4)),
            tree(8, None, tree(9)))
for walk in [preorder, inorder, postorder]:
    order = walk(t)
    print(walk.__name__, order)
    with show.film(walk.__name__, ms=600) as f:
        for k, v in enumerate(order):
            f.tree(t, here=[v], done=order[:k],
                   say=f"use {v}")
`,
      ...asks([
        ['inorder(tree(2, tree(1), tree(3)))', [1, 2, 3]], ['postorder(tree(2, tree(1), tree(3)))', [1, 3, 2]],
        ['inorder(t)', [1, 2, 4, 5, 8, 9]], ['postorder(t)', [1, 4, 2, 9, 8, 5]], ['inorder(None)', []], ['postorder(None)', [], 'An empty tree gives an empty list: that\'s the base case.']],
      { files: { 'node.py': NODE } }),
      hints: ['Copy <code>preorder</code>, call the new name, and change the order in the last line.'],
      solution: py`
import show
from node import tree

def preorder(n):
    if n is None:
        return []
    left, right = preorder(n.left), preorder(n.right)
    return [n.value] + left + right

def inorder(n):
    if n is None:
        return []
    left, right = inorder(n.left), inorder(n.right)
    return left + [n.value] + right

def postorder(n):
    if n is None:
        return []
    left, right = postorder(n.left), postorder(n.right)
    return left + right + [n.value]

t = tree(5, tree(2, tree(1), tree(4)),
            tree(8, None, tree(9)))
for walk in [preorder, inorder, postorder]:
    order = walk(t)
    print(walk.__name__, order)
    with show.film(walk.__name__, ms=600) as f:
        for k, v in enumerate(order):
            f.tree(t, here=[v], done=order[:k],
                   say=f"use {v}")
`,
    },
    {
      say: `<p>Those three go deep first. The fourth way goes <b>level by level</b>: the root, then its children, then theirs. For that,
        recursion is the wrong shape. You need a <b>queue</b>: take a node from the front, put its children at the back.</p>
        <p>Remember this one. Swap the tree for a map, and it finds the shortest route.</p>`,
      task: 'Write <code>levels(root)</code>: a list of levels, each a list of values from left to right.',
      code: py`
from collections import deque
from node import tree

def levels(root):
    out = []
    waiting = deque([root] if root else [])
    while waiting:
        row = []
        for _ in range(len(waiting)):    # just this level
            n = waiting.popleft()
            # keep its value, and let its children wait
        out.append(row)
    return out

t = tree(5, tree(2, tree(1), tree(4)),
            tree(8, None, tree(9)))
print(levels(t))
`,
      ...asks([
        ['levels(t)', [[5], [2, 8], [1, 4, 9]]], ['levels(None)', []], ['levels(tree(1, None, tree(2, None, tree(3))))', [[1], [2], [3]], 'Skip the children that are <code>None</code>.'],
        ['levels(tree(1, tree(2, tree(3)), tree(4, tree(5))))', [[1], [2, 4], [3, 5]]]], { files: { 'node.py': NODE } }),
      hints: ['<code>row.append(n.value)</code>', 'Then for each of <code>n.left</code> and <code>n.right</code>: if it isn\'t <code>None</code>, <code>waiting.append(...)</code>.'],
      solution: py`
from collections import deque
from node import tree

def levels(root):
    out = []
    waiting = deque([root] if root else [])
    while waiting:
        row = []
        for _ in range(len(waiting)):    # just this level
            n = waiting.popleft()
            row.append(n.value)
            for kid in (n.left, n.right):
                if kid is not None:
                    waiting.append(kid)
        out.append(row)
    return out

t = tree(5, tree(2, tree(1), tree(4)),
            tree(8, None, tree(9)))
print(levels(t))
`,
    },
    {
      say: `<p>Now give the tree one rule: <b>everything on the left is smaller than the node, everything on the right is bigger</b>. That's a
        <b>binary search tree</b>. To find a value you ask one question at each node, and drop a whole side with the answer. And walking it
        inorder gives everything sorted.</p>
        <p>Adding works the same way: walk down as if you were looking for it, and hang it where you fell off the tree.</p>`,
      task: 'Write <code>insert(n, value)</code>, which returns the tree with the value in it. If it\'s already there, change nothing.',
      code: py`
import show
from node import Node

def insert(n, value):
    if n is None:
        return Node(value)
    # smaller: somewhere in n.left. bigger: in n.right
    return n

root = None
with show.film("a search tree grows", ms=900) as f:
    for v in [50, 20, 70, 10, 30, 60, 90, 35]:
        root = insert(root, v)
        f.tree(root, here=[v], say=f"insert {v}")
`,
      ...asks([
        ['_shape(_grow([2, 1, 3]))', [2, [1, null, null], [3, null, null]], '<code>n.left = insert(n.left, value)</code> hangs the new part back on.', 'insert 2, 1, 3'],
        ['_in(_grow([5, 2, 8, 1, 9, 3]))', [1, 2, 3, 5, 8, 9], '', 'insert 5, 2, 8, 1, 9, 3, then read inorder'],
        ['_in(_grow([4, 4, 4]))', [4], 'The same value again should change nothing.', 'insert 4 three times'],
        ['_shape(_grow([1, 2, 3]))', [1, null, [2, null, [3, null, null]]], '', 'insert 1, 2, 3']],
      { files: { 'node.py': NODE }, setup: treeSetup + py`
def _grow(vs):
    r = None
    for v in vs: r = insert(r, v)
    return r
` }),
      hints: ['<code>if value &lt; n.value: n.left = insert(n.left, value)</code>', 'And <code>elif value &gt; n.value:</code> for the other side. Equal falls through to <code>return n</code>.'],
      solution: py`
import show
from node import Node

def insert(n, value):
    if n is None:
        return Node(value)
    if value < n.value:
        n.left = insert(n.left, value)
    elif value > n.value:
        n.right = insert(n.right, value)
    return n

root = None
with show.film("a search tree grows", ms=900) as f:
    for v in [50, 20, 70, 10, 30, 60, 90, 35]:
        root = insert(root, v)
        f.tree(root, here=[v], say=f"insert {v}")
`,
    },
    {
      say: `<p>A bug hunt. <code>is_search_tree</code> checks every node against its two children, and it says this tree is fine. It isn't: 60
        sits in the <b>left</b> half of 50. Looking for 60, you'd go right and never find it.</p>
        <p>The rule is about everything on a side, not only the child. So hand down the limits: going left from 50, everything has to
        stay below 50, all the way down.</p>`,
      task: 'Repair <code>is_search_tree</code>. The two extra parameters are there for the limits.',
      code: py`
import show
from node import tree

def is_search_tree(n, low=None, high=None):
    if n is None:
        return True
    if n.left and n.left.value >= n.value:
        return False
    if n.right and n.right.value <= n.value:
        return False
    return (is_search_tree(n.left)
            and is_search_tree(n.right))

bad = tree(50, tree(20, tree(10), tree(60)), tree(70))
show.tree(bad, bad=[60], title="60 is in the wrong half")
print(is_search_tree(bad))
`,
      ...asks([
        ['is_search_tree(bad)', false, '60 is under 50\'s left side, so its high limit is 50.'],
        ['is_search_tree(tree(5, tree(2, tree(1), tree(4)), tree(8, tree(6), tree(9))))', true],
        ['is_search_tree(tree(5, tree(2), tree(8, tree(3))))', false, '3 is on the right side of 5.'],
        ['is_search_tree(None)', true], ['is_search_tree(tree(5, tree(5)))', false, 'Equal isn\'t smaller.'],
        ['is_search_tree(tree(0, tree(-5, None, tree(3))))', false, 'Careful: 0 counts as false in an <code>if</code>. Ask <code>is not None</code>.']],
      { files: { 'node.py': NODE } }),
      hints: ['At each node: if <code>low is not None and n.value &lt;= low</code>, it breaks the rule. The same for high.', 'Go left with <code>(n.left, low, n.value)</code> and right with <code>(n.right, n.value, high)</code>.'],
      solution: py`
import show
from node import tree

def is_search_tree(n, low=None, high=None):
    if n is None:
        return True
    if low is not None and n.value <= low:
        return False
    if high is not None and n.value >= high:
        return False
    return (is_search_tree(n.left, low, n.value)
            and is_search_tree(n.right, n.value, high))

bad = tree(50, tree(20, tree(10), tree(60)), tree(70))
show.tree(bad, bad=[60], title="60 is in the wrong half")
print(is_search_tree(bad))
`,
    },
    {
      say: `<p>Insert 1, 2, 3, 4, 5, 6, 7 in that order, and every value goes right. The tree is a stick, and finding something is a walk along
        a chain again: O(n). Put 4 on top and the same seven values are 3 levels high.</p>
        <p>What you need is a move that lowers a tall side and keeps the rule. It's called a <b>rotation</b>. To rotate left at
        <code>a</code>, its right child <code>b</code> becomes the top, and <code>a</code> becomes b's left child. The only thing in the
        way is what b already had on its left. Those values lie between a and b, so they fit exactly on a's right.</p>
        <p>With your rotation, the film below turns the stick into a balanced tree.</p>`,
      task: 'Write <code>rotate_left(a)</code>. It returns the new top.',
      code: py`
import show
from node import tree

def rotate_left(a):
    b = a.right
    # b's left part moves to a, then a hangs under b
    return a

t = None
for v in range(7, 0, -1):
    t = tree(v, None, t)        # a stick, 1 to 7
top = tree(0, None, t)          # a handle above the root
with show.film("from a stick to a tree", ms=1300) as f:
    f.tree(t, say="every value went right")
    for turns in [3, 1]:
        at = top
        for _ in range(turns):
            at.right = rotate_left(at.right)
            at = at.right
            f.tree(top.right, here=[at.value],
                   say=f"rotated: {at.value} moves up")
            if at.right is None: break
`,
      ...asks([
        ['_shape(rotate_left(tree(1, None, tree(2, None, tree(3)))))', [2, [1, null, null], [3, null, null]], '2 on top, 1 on its left, 3 on its right.', 'rotate 1-2-3 left'],
        ['_shape(rotate_left(tree(10, tree(5), tree(20, tree(15), tree(30)))))', [20, [10, [5, null, null], [15, null, null]], [30, null, null]], '15 was on b\'s left. It belongs on a\'s right now.', 'rotate with something in between'],
        ['_in(rotate_left(tree(1, None, tree(4, tree(2), tree(5)))))', [1, 2, 4, 5], 'Nothing should get lost, and the order stays.', 'the values inorder after rotating'],
        ['_hi(top.right)', 3, 'Seven values fit in three levels.', 'levels at the end of the film']],
      { files: { 'node.py': NODE }, setup: treeSetup }),
      hints: ['Three moves: <code>a.right = b.left</code>, then <code>b.left = a</code>, then return b.', 'The order matters: do it the other way round and b\'s left part is gone.'],
      solution: py`
import show
from node import tree

def rotate_left(a):
    b = a.right
    a.right = b.left
    b.left = a
    return b

t = None
for v in range(7, 0, -1):
    t = tree(v, None, t)        # a stick, 1 to 7
top = tree(0, None, t)          # a handle above the root
with show.film("from a stick to a tree", ms=1300) as f:
    f.tree(t, say="every value went right")
    for turns in [3, 1]:
        at = top
        for _ in range(turns):
            at.right = rotate_left(at.right)
            at = at.right
            f.tree(top.right, here=[at.value],
                   say=f"rotated: {at.value} moves up")
            if at.right is None: break
`,
    },
    quiz(`<p>Trees that do this by themselves have names. An <b>AVL tree</b> never lets two sides differ by more than one level. A
        <b>red-black tree</b> is a little looser and rotates less often. A <b>B-tree</b> puts many keys in one node, which suits disks, and
        most databases use a relative of it for their indexes.</p>
        <p>Python has none of them built in. For sorted data that rarely changes, a sorted list does the job, and you'll search it next
        chapter.</p>`,
      'A plain search tree, without rotations, gets a million gig dates. Which order of adding them gives the slowest tree?',
      ['shuffled', 'from old to new', 'the middle date first, then the middles of both halves'], 1,
      'Yes, and that\'s what real life does: dates, ids and file names nearly always arrive sorted. That\'s why libraries use trees that balance themselves.',
      { 0: 'Random order works out well: the tree gets a few times higher than the best one, but not a stick.', 2: 'That gives the lowest tree there is, about 20 levels.' }),
  ],
  outro: 'One rule makes a tree searchable, and rotations keep it low.',
};

// ------------------------------------------------------------------ heaps
const heaps = {
  id: 'heaps', title: 'the most urgent first', minutes: 28, bench: 'python',
  blurb: 'heaps and priority queues: always know the smallest, without sorting everything',
  steps: [
    {
      say: `<p>A sequencer has events waiting, each with a time. It never needs them all in order. It needs one thing again and again:
        <b>which is next?</b> And new events keep arriving in between.</p>
        <p>A <b>heap</b> does exactly that. It's a tree with a loose rule: <b>no child is smaller than its parent</b>. So the smallest is
        on top, and the rest is only roughly sorted.</p>
        <p>The beautiful part: it needs no nodes and no links. Fill the tree level by level and write it down as a list. Then sums tell you
        who belongs to whom:</p>
        ${pre`
children of i:  2 * i + 1  and  2 * i + 2
parent of i:    (i - 1) // 2`}
        <p>In the picture every node says its position, then its value: <code>3: 9</code> is the 9 at position 3.</p>`,
      task: 'Write <code>is_heap(a)</code>: <code>True</code> when no value is smaller than its parent.',
      code: py`
import heapdraw

def is_heap(a):
    return True

good = [2, 5, 3, 9, 6, 8]
bad = [2, 5, 3, 4, 6, 8]
heapdraw.draw(good, "a heap")
heapdraw.draw(bad, "not a heap: 4 is under 5", here=[3])
print(is_heap(good), is_heap(bad))
`,
      ...asks([
        ['is_heap(good)', true], ['is_heap(bad)', false, 'Position 3 holds 4, and its parent, position 1, holds 5.'], ['is_heap([])', true], ['is_heap([7])', true],
        ['is_heap([1, 1, 1])', true, 'Equal is allowed.'], ['is_heap([1, 2, 0])', false, 'Position 2 is a child of position 0.'], ['is_heap([1, 5, 2, 6, 7, 3, 2, 8])', true]], { files: { 'heapdraw.py': HEAPDRAW } }),
      hints: ['Every position from 1 up has a parent. Position 0 has none.', '<code>for i in range(1, len(a)): if a[i] &lt; a[(i - 1) // 2]: return False</code>'],
      solution: py`
import heapdraw

def is_heap(a):
    for i in range(1, len(a)):
        if a[i] < a[(i - 1) // 2]:
            return False
    return True

good = [2, 5, 3, 9, 6, 8]
bad = [2, 5, 3, 4, 6, 8]
heapdraw.draw(good, "a heap")
heapdraw.draw(bad, "not a heap: 4 is under 5", here=[3])
print(is_heap(good), is_heap(bad))
`,
    },
    {
      say: `<p>Adding a value: put it at the end, the next free place in the tree. It may be smaller than its parent. Then swap them, and
        look again from there. It <b>rises</b> until its parent is small enough, or it's on top.</p>
        <p>The tree is as low as it can be, about log2(n) levels. So a million events mean at most 20 swaps.</p>`,
      task: 'Write <code>push(a, value)</code>, which changes the list itself.',
      code: py`
import heapdraw

def push(a, value):
    a.append(value)
    i = len(a) - 1
    # while there is a parent and it's bigger: swap, go up

heap, steps = [], []
for t in [9, 5, 8, 2, 6, 3]:
    push(heap, t)
    at = heap.index(t)
    steps.append((list(heap), [at], f"push {t}"))
heapdraw.film(steps, "each new value finds its level")
print(heap)
`,
      ...asks([
        ['_pushes([3, 2])', [2, 3]], ['_pushes([9, 5, 8, 2, 6, 3])', [2, 5, 3, 9, 6, 8]],
        ['_random()', true, 'After every push, no value may be smaller than its parent.', '200 random heaps'],
        ['_cost()', v => v <= 60 ? true : `The heap is right, but one push onto 5,000 values took ${v} reads. It only has to look at the parents on its way up.`]],
      { files: { 'heapdraw.py': HEAPDRAW, 'watch.py': WATCH }, setup: py`
import random, watch
def _pushes(vs):
    a = []
    for v in vs: push(a, v)
    return a
def _random():
    rng = random.Random(3)
    for _ in range(200):
        vs = [rng.randrange(50) for _ in range(rng.randrange(1, 20))]; a = []
        for k, v in enumerate(vs):
            push(a, v)
            if sorted(a) != sorted(vs[:k + 1]) or any(a[i] < a[(i - 1) // 2] for i in range(1, len(a))): return a
    return True
class _L(watch.List):
    def append(self, v): self._a.append(v)
def _cost():
    a = _L(range(1, 5001)); push(a, 0)
    return a.reads
` }),
      hints: ['<code>while i &gt; 0:</code> work out the parent <code>p = (i - 1) // 2</code>.', 'If <code>a[p] &lt;= a[i]</code>, stop with <code>break</code>. Otherwise <code>a[p], a[i] = a[i], a[p]</code> and <code>i = p</code>.'],
      solution: py`
import heapdraw

def push(a, value):
    a.append(value)
    i = len(a) - 1
    while i > 0:
        p = (i - 1) // 2
        if a[p] <= a[i]:
            break
        a[p], a[i] = a[i], a[p]
        i = p

heap, steps = [], []
for t in [9, 5, 8, 2, 6, 3]:
    push(heap, t)
    at = heap.index(t)
    steps.append((list(heap), [at], f"push {t}"))
heapdraw.film(steps, "each new value finds its level")
print(heap)
`,
    },
    {
      say: `<p>Taking the smallest leaves a hole on top. The trick: move the <b>last</b> value there, because the last place is the one that has to
        go, and let it <b>sink</b>. Swap it with a child until no child is smaller.</p>
        <p>This <code>pop</code> has a bug. It works on small heaps and then hands out events in the wrong order. Run it.</p>`,
      task: 'Repair <code>pop</code>. Think about which of the two children should move up.',
      code: py`
def pop(a):
    top = a[0]
    last = a.pop()
    if a:
        a[0] = last
        i = 0
        while 2 * i + 1 < len(a):
            kid = 2 * i + 1
            if a[i] <= a[kid]:
                break
            a[i], a[kid] = a[kid], a[i]
            i = kid
    return top

heap = [1, 6, 2, 9, 7, 5, 3]
out = []
while heap:
    out.append(pop(heap))
print(out)
`,
      ...asks([
        ['_drain([1, 6, 2, 9, 7, 5, 3])', [1, 2, 3, 5, 6, 7, 9], 'If the bigger child moves up, it lands on top of the smaller one. Choose the smaller of the two.'],
        ['_drain([1, 2])', [1, 2], 'Mind the edge: the last parent may have only one child.'], ['_drain([4])', [4]],
        ['_random()', true, '', '200 random heaps']],
      { setup: py`
import random, heapq
def _drain(a):
    out = []
    while a: out.append(pop(a))
    return out
def _random():
    rng = random.Random(8)
    for _ in range(200):
        a = [rng.randrange(30) for _ in range(rng.randrange(20))]; heapq.heapify(a); want = sorted(a); had = list(a)
        got = _drain(a)
        if got != want: return ["from", had, "came", got]
    return True
` }),
      hints: ['After <code>kid = 2 * i + 1</code>, look at the right child, <code>kid + 1</code>. It might not exist.', '<code>if kid + 1 &lt; len(a) and a[kid + 1] &lt; a[kid]: kid += 1</code>'],
      solution: py`
def pop(a):
    top = a[0]
    last = a.pop()
    if a:
        a[0] = last
        i = 0
        while 2 * i + 1 < len(a):
            kid = 2 * i + 1
            if kid + 1 < len(a) and a[kid + 1] < a[kid]:
                kid += 1
            if a[i] <= a[kid]:
                break
            a[i], a[kid] = a[kid], a[i]
            i = kid
    return top

heap = [1, 6, 2, 9, 7, 5, 3]
out = []
while heap:
    out.append(pop(heap))
print(out)
`,
    },
    {
      say: `<p>You've built Python's <code>heapq</code> module. It works on plain lists too: <code>heapq.heappush(a, x)</code>,
        <code>heapq.heappop(a)</code>, and <code>heapq.heapify(a)</code>, which turns a whole list into a heap in O(n).</p>
        <p>A heap used like this is a <b>priority queue</b>. Things are usually stored as pairs, <code>(time, event)</code>, because Python
        compares pairs by the first item, and by the second only when the first are equal.</p>
        <p>That "only when" is a trap. Two events at the same time, and Python tries to compare two dictionaries. Run it and read the
        error.</p>`,
      task: 'Make <code>Agenda</code> work for events at the same time. They should come out in the order they were added.',
      code: py`
import heapq

class Agenda:
    def __init__(self):
        self.heap = []

    def add(self, time, event):
        heapq.heappush(self.heap, (time, event))

    def next(self):
        time, event = heapq.heappop(self.heap)
        return time, event

a = Agenda()
a.add(2, {"note": "E"})
a.add(1, {"note": "C"})
a.add(2, {"note": "G"})
for _ in range(3):
    print(a.next())
`,
      ...asks([
        ['_play([[2, "E"], [1, "C"], [2, "G"]])', [[1, 'C'], [2, 'E'], [2, 'G']], '', 'E at 2, C at 1, G at 2'],
        ['_play([[1, "z"], [1, "a"], [1, "m"]])', [[1, 'z'], [1, 'a'], [1, 'm']], 'Equal times come out in the order they went in.', 'z, a, m, all at 1'],
        ['_mixed()', [[0, 'x'], [1, 'a'], [1, 'b'], [1, 'c']], 'The order should hold when you add in between, too: a number that never repeats, even after something was taken out.', 'adding between nexts']],
      { setup: py`
def _play(es):
    a = Agenda()
    for t, n in es: a.add(t, {"note": n})
    return [[t, e["note"]] for t, e in (a.next() for _ in es)]
def _mixed():
    a = Agenda(); out = []
    a.add(1, {"note": "a"}); a.add(0, {"note": "x"}); out.append(a.next()); a.add(1, {"note": "b"})
    a.add(1, {"note": "c"}); out += [a.next(), a.next(), a.next()]
    return [[t, e["note"]] for t, e in out]
` }),
      hints: ['Put something between the time and the event that is never equal: a counter.', 'Keep <code>self.count</code>, push <code>(time, self.count, event)</code>, and raise it. When popping, unpack three things and return two.'],
      solution: py`
import heapq

class Agenda:
    def __init__(self):
        self.heap = []
        self.count = 0

    def add(self, time, event):
        entry = (time, self.count, event)
        heapq.heappush(self.heap, entry)
        self.count += 1

    def next(self):
        time, _, event = heapq.heappop(self.heap)
        return time, event

a = Agenda()
a.add(2, {"note": "E"})
a.add(1, {"note": "C"})
a.add(2, {"note": "G"})
for _ in range(3):
    print(a.next())
`,
    },
    {
      say: `<p>Four microphones recorded the same night, and each wrote its own log, already sorted by time. You want one log. Putting them
        together and sorting works, and ignores what you know.</p>
        <p>Instead: the next line is always the first unread line of <b>one</b> of the logs. Keep just those in a heap, one for each log.
        Take the smallest, then push the next line of the log it came from. With k logs and n lines that's O(n log k), and it never needs
        more than k lines in memory, so the files can be bigger than your computer's memory.</p>`,
      task: 'Write <code>merge(logs)</code>: one sorted list from many sorted lists.',
      code: py`
import heapq

def merge(logs):
    heap = []
    for which, log in enumerate(logs):
        if log:
            heapq.heappush(heap, (log[0], which, 0))
    out = []
    while heap:
        value, which, at = heapq.heappop(heap)
        # keep the value, then push that log's next one
    return out

print(merge([[1, 5, 9], [2, 3], [], [4, 8, 10, 11]]))
`,
      ...asks([
        ['merge([[1, 5, 9], [2, 3], [], [4, 8, 10, 11]])', [1, 2, 3, 4, 5, 8, 9, 10, 11]], ['merge([])', []], ['merge([[1, 1], [1]])', [1, 1, 1]], ['merge([[], [3]])', [3]],
        ['merge([[0, 100], list(range(1, 60))]) == list(range(60)) + [100]', true, 'After taking position <code>at</code>, the next one of that log is <code>at + 1</code>, if there is one.', 'a short log and a long one']]),
      hints: ['<code>out.append(value)</code>, then <code>log = logs[which]</code>.', '<code>if at + 1 &lt; len(log): heapq.heappush(heap, (log[at + 1], which, at + 1))</code>'],
      solution: py`
import heapq

def merge(logs):
    heap = []
    for which, log in enumerate(logs):
        if log:
            heapq.heappush(heap, (log[0], which, 0))
    out = []
    while heap:
        value, which, at = heapq.heappop(heap)
        out.append(value)
        log = logs[which]
        if at + 1 < len(log):
            entry = (log[at + 1], which, at + 1)
            heapq.heappush(heap, entry)
    return out

print(merge([[1, 5, 9], [2, 3], [], [4, 8, 10, 11]]))
`,
    },
    quiz(`<p>One more pattern, asked everywhere: the best few out of very many.</p>`,
      'You want the 10 loudest moments out of a billion readings that stream past. What do you keep?',
      ['everything, and sort it at the end', 'a heap of all readings with the loudest on top', 'a heap of 10 with the <b>quietest</b> of them on top'], 2,
      'Yes. The one on top is the one to beat: louder than that, and it replaces it. You hold 10 values, and each reading costs at most a few swaps. <code>heapq.nlargest(10, readings)</code> does this for you.',
      { 0: 'It gives the right answer, and needs memory for a billion values to find ten.', 1: 'Finding the top 10 is quick then, but you still hold all billion. Which ones can you forget as they pass?' }),
  ],
  outro: 'When you keep asking "what\'s next?", you want a heap.',
};

export const treesAndHeaps = [recurse, trees, heaps];
