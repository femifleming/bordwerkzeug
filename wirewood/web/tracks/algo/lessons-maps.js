// algo, chapter 2 (second part): graphs and shortest paths.
import { py, pre, asks, quiz } from './kit.js';

// ------------------------------------------------------------------ graphs
const graphs = {
  id: 'graphs', title: 'things that are connected', minutes: 34, bench: 'python',
  blurb: 'graphs: patch cables, train lines, and what has to happen before what',
  steps: [
    {
      say: `<p>A modular synth is a pile of modules and a tangle of cables. Friends, web pages, stations and files that import each other are the
        same thing: <b>nodes</b> with <b>edges</b> between them. Together that's a <b>graph</b>. If an edge goes one way only, as a cable
        does, the graph is <b>directed</b>.</p>
        <p>The usual way to store one is a dictionary from each node to a list of its neighbours, an <b>adjacency list</b>:</p>
        ${pre`{"osc": ["filter"], "filter": ["amp"], ...}`}
        <p>It takes as much room as there are nodes and edges. The other way is a table of every node against every node, an <b>adjacency
        matrix</b>. That answers "is there a cable from a to b?" in one step, but 10,000 nodes need 100 million cells.</p>`,
      task: 'Write <code>graph(cables)</code>. Every module gets an entry, also one that only has a cable coming in.',
      code: py`
import show

def graph(cables):
    g = {}
    for a, b in cables:
        pass          # b belongs in the list of a
    return g

cables = [("osc", "filter"), ("lfo", "filter"),
          ("filter", "amp"), ("env", "amp"),
          ("lfo", "amp")]
g = graph(cables)
print(g)
show.graph(list(g), cables, directed=True,
           title="the patch")
`,
      ...asks([
        ['graph([("a", "b"), ("a", "c")])["a"]', ['b', 'c']],
        ['graph([("a", "b")])', { a: ['b'], b: [] }, 'b has no outgoing cable, but it exists: it needs an empty list.'],
        ['graph([])', {}], ['g', { osc: ['filter'], filter: ['amp'], lfo: ['filter', 'amp'], amp: [], env: ['amp'] }]]),
      hints: ['<code>g.setdefault(a, [])</code> gives the list of a, and makes an empty one first if there is none.', 'So: <code>g.setdefault(a, []).append(b)</code>, and <code>g.setdefault(b, [])</code>.'],
      solution: py`
import show

def graph(cables):
    g = {}
    for a, b in cables:
        g.setdefault(a, []).append(b)
        g.setdefault(b, [])
    return g

cables = [("osc", "filter"), ("lfo", "filter"),
          ("filter", "amp"), ("env", "amp"),
          ("lfo", "amp")]
g = graph(cables)
print(g)
show.graph(list(g), cables, directed=True,
           title="the patch")
`,
    },
    {
      say: `<p>You know this method already: it's going through a tree level by level, with a queue. On a graph it's called <b>breadth-first
        search</b>, BFS. First everything one step away, then everything two steps away. So the first time you reach a node, you got
        there by a <b>shortest</b> route.</p>
        <p>There's one difference with a tree: you can meet a node twice, so you have to remember where you've been. We remember a bit
        more, <b>where we came from</b>. That marks a node as seen, and at the end it gives you the way back.</p>`,
      task: 'Finish <code>route(g, start, goal)</code>: a shortest list of stops, or <code>None</code> if you can\'t get there.',
      code: py`
from collections import deque
import show

def route(g, start, goal):
    came = {start: None}
    waiting = deque([start])
    while waiting:
        here = waiting.popleft()
        order.append(here)            # for the film
        # a neighbour not in came: remember and queue it
    if goal not in came:
        return None
    path = [goal]
    while path[-1] != start:
        path.append(came[path[-1]])
    return path[::-1]                 # turned round

g = {"home": ["park", "bridge"],
     "park": ["pond", "bridge"], "bridge": ["harbour"],
     "pond": ["tower"],
     "harbour": ["tower", "club"], "tower": ["club"],
     "club": []}
order = []
print(route(g, "home", "club"))
lines = [(a, b) for a in g for b in g[a]]
with show.film("one ring after another", ms=800) as f:
    for k, n in enumerate(order):
        f.graph(list(g), lines, directed=True, here=[n],
                done=order[:k], say=f"at {n}")
`,
      ...asks([
        ['route(g, "home", "club")', ['home', 'bridge', 'harbour', 'club']], ['route(g, "home", "home")', ['home']], ['route(g, "club", "home")', null],
        ['route({"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": ["a"]}, "a", "d")', ['a', 'b', 'd'], 'Remember only the <b>first</b> way you came to a place.', 'route on a diamond that loops back'],
        ['_grid()', 39, 'A grid of 20 by 20 has a shortest route of 39 stops from corner to corner.', 'stops on a route through a 20 by 20 grid']],
      { seconds: 5, setup: py`
def _grid():
    G = {(x, y): [(x + a, y + b) for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1)) if 0 <= x + a < 20 and 0 <= y + b < 20] for x in range(20) for y in range(20)}
    return len(route(G, (0, 0), (19, 19)))
` }),
      hints: ['<code>for there in g[here]:</code> and then <code>if there not in came:</code>', 'Two lines inside: <code>came[there] = here</code> and <code>waiting.append(there)</code>.'],
      solution: py`
from collections import deque
import show

def route(g, start, goal):
    came = {start: None}
    waiting = deque([start])
    while waiting:
        here = waiting.popleft()
        order.append(here)            # for the film
        for there in g[here]:
            if there not in came:
                came[there] = here
                waiting.append(there)
    if goal not in came:
        return None
    path = [goal]
    while path[-1] != start:
        path.append(came[path[-1]])
    return path[::-1]                 # turned round

g = {"home": ["park", "bridge"],
     "park": ["pond", "bridge"], "bridge": ["harbour"],
     "pond": ["tower"],
     "harbour": ["tower", "club"], "tower": ["club"],
     "club": []}
order = []
print(route(g, "home", "club"))
lines = [(a, b) for a in g for b in g[a]]
with show.film("one ring after another", ms=800) as f:
    for k, n in enumerate(order):
        f.graph(list(g), lines, directed=True, here=[n],
                done=order[:k], say=f"at {n}")
`,
    },
    {
      say: `<p>The other way to explore is to follow one path until it ends, then step back and try the next: <b>depth-first search</b>, DFS.
        With recursion it's a few lines. It doesn't find shortest routes, but it's the easiest way to answer "what can I reach from
        here?"</p>
        <p>This one lists every module that the sound of the oscillator passes through. It worked until somebody patched a feedback
        loop.</p>`,
      task: 'Repair <code>reach</code>, so it survives loops, and lists each module once.',
      code: py`
def reach(g, start):
    found = [start]
    for there in g[start]:
        found += reach(g, there)
    return found

plain = {"osc": ["filter"], "filter": ["delay"],
         "delay": []}
print(reach(plain, "osc"))

loop = {"osc": ["filter"], "filter": ["delay"],
        "delay": ["filter", "out"], "out": []}
print(reach(loop, "osc"))
`,
      ...asks([
        ['sorted(reach(plain, "osc"))', ['delay', 'filter', 'osc']], ['sorted(reach(loop, "osc"))', ['delay', 'filter', 'osc', 'out']],
        ['sorted(reach({"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": []}, "a"))', ['a', 'b', 'c', 'd'], 'Two ways lead to d, and it should be listed once.'], ['list(reach({"a": ["a"]}, "a"))', ['a']],
        ['sorted(reach(loop, "osc"))', ['delay', 'filter', 'osc', 'out'], 'The second time gave something else. If you use <code>seen=set()</code> as a default, Python makes that set once and keeps it between calls. Use <code>None</code>, and make a new set inside.', 'reach(loop, "osc"), asked again']]),
      hints: ['Keep a set of modules you\'ve been to, and pass the same set along to every call: <code>def reach(g, start, seen=None)</code>, with <code>if seen is None: seen = set()</code>.',
        'Mark first, then follow: <code>seen.add(start)</code>, and call <code>reach</code> only for neighbours that aren\'t in <code>seen</code>.'],
      solution: py`
def reach(g, start, seen=None):
    if seen is None:
        seen = set()
    seen.add(start)
    found = [start]
    for there in g[start]:
        if there not in seen:
            found += reach(g, there, seen)
    return found

plain = {"osc": ["filter"], "filter": ["delay"],
         "delay": []}
print(reach(plain, "osc"))

loop = {"osc": ["filter"], "filter": ["delay"],
        "delay": ["filter", "out"], "out": []}
print(reach(loop, "osc"))
`,
    },
    {
      say: `<p>To set up an exhibition, some things have to happen before others: paint before hanging, power before sound. An arrow from a to b
        means "a before b". Which order works?</p>
        <p>Start with everything that waits for nothing. When something is done, cross it off for the ones behind it. If one of those now
        waits for nothing, it's next. That's a <b>topological order</b>, and package managers, spreadsheets and build tools work one out
        all day long.</p>
        <p>If things are left over that all wait for each other, there's a <b>cycle</b>, and no order exists.</p>`,
      task: 'Write <code>order(g)</code>: a list in which every arrow points forward, or <code>None</code> when there\'s a cycle.',
      code: py`
from collections import deque

def order(g):
    waits = {n: 0 for n in g}    # how many come before it
    for n in g:
        for after in g[n]:
            waits[after] += 1
    ready = deque(n for n in g if waits[n] == 0)
    out = []
    while ready:
        n = ready.popleft()
        out.append(n)
        # n is done: what does that free?
    return out

show_up = {"paint": ["hang"],
           "power": ["lights", "sound"],
           "hang": ["lights"],
           "lights": ["open"],
           "sound": ["open"], "open": []}
print(order(show_up))
print(order({"egg": ["hen"], "hen": ["egg"]}))
`,
      ...asks([
        ['_ok(show_up)', true, '', 'order(show_up)'], ['order({"egg": ["hen"], "hen": ["egg"]})', null, 'Here nothing can start. If fewer things came out than there are, there is a cycle.'],
        ['order({})', []], ['_ok({"c": [], "b": ["c"], "a": ["b", "c"]})', true, '', 'order on a → b → c with a → c'], ['order({"a": ["b"], "b": ["c"], "c": ["b"]})', null, 'a is fine, but b and c wait for each other.'],
        ['_many()', true, '', '100 random plans']],
      { setup: py`
import random
def _ok(g):
    o = order({k: list(v) for k, v in g.items()})
    if o is None or sorted(o) != sorted(g): return o
    at = {n: i for i, n in enumerate(o)}
    return all(at[a] < at[b] for a in g for b in g[a]) or o
def _many():
    rng = random.Random(7)
    for _ in range(100):
        ns = list(range(8)); rng.shuffle(ns)
        g = {n: [] for n in range(8)}
        for i in range(8):
            for j in range(i + 1, 8):
                if rng.random() < .3: g[ns[i]].append(ns[j])
        if _ok(g) is not True: return g
    return True
` }),
      hints: ['For each <code>after</code> in <code>g[n]</code>: <code>waits[after] -= 1</code>, and if that\'s 0 now, <code>ready.append(after)</code>.', 'At the end: <code>return out if len(out) == len(g) else None</code>.'],
      solution: py`
from collections import deque

def order(g):
    waits = {n: 0 for n in g}    # how many come before it
    for n in g:
        for after in g[n]:
            waits[after] += 1
    ready = deque(n for n in g if waits[n] == 0)
    out = []
    while ready:
        n = ready.popleft()
        out.append(n)
        for after in g[n]:
            waits[after] -= 1
            if waits[after] == 0:
                ready.append(after)
    return out if len(out) == len(g) else None

show_up = {"paint": ["hang"],
           "power": ["lights", "sound"],
           "hang": ["lights"],
           "lights": ["open"],
           "sound": ["open"], "open": []}
print(order(show_up))
print(order({"egg": ["hen"], "hen": ["egg"]}))
`,
    },
    {
      say: `<p>Now cables that go both ways, and a question asked over and over while cables are added: <b>are these two connected?</b> A search
        each time works, and does the same walking again and again.</p>
        <p><b>Union-find</b> gives every group a chief. Each node points to a boss, and following the bosses leads to the chief. Two nodes
        are connected when they have the same chief. Joining two groups is one change: one chief gets the other as boss.</p>
        <p>One trick makes it nearly free. While walking up to the chief, let every node you pass point to it directly. That's
        <b>path compression</b>.</p>`,
      task: 'Write <code>find</code> (with compression) and <code>join</code>. <code>join</code> returns <code>False</code> when the two were connected already.',
      code: py`
class Groups:
    def __init__(self, nodes):
        self.boss = {n: n for n in nodes}   # own chief
        self.count = len(self.boss)

    def find(self, n):
        return n

    def join(self, a, b):
        return True

g = Groups(["desk", "amp", "synth", "loop", "radio"])
for a, b in [("desk", "amp"), ("synth", "loop"),
             ("amp", "loop"), ("desk", "synth")]:
    print(a, b, "new" if g.join(a, b) else "known")
print(g.count, "groups")
`,
      ...asks([
        ['_talk([["a", "b"], ["c", "d"], ["b", "c"], ["a", "d"]])', [true, true, true, false], 'The last cable joins two that are connected already.', 'join a-b, c-d, b-c, a-d'],
        ['g.count', 2, 'Each join that connects two groups makes one group fewer. The radio is still alone.'],
        ['_same()', true, 'The <b>chiefs</b> have to be joined: <code>find</code> both ends first.', 'the same answers as a search, on random cables'],
        ['_deep()', v => v <= 2 ? true : `After asking for the chief, that node was still ${v} steps away from it. Let the nodes on the way point straight at the chief.`]],
      { setup: py`
import random
def _talk(ps):
    G = Groups("abcde")
    return [G.join(a, b) for a, b in ps]
def _same():
    rng = random.Random(4)
    for _ in range(50):
        G, sets = Groups(range(10)), [{i} for i in range(10)]
        for _ in range(9):
            a, b = rng.randrange(10), rng.randrange(10)
            A, B = [next(s for s in sets if x in s) for x in (a, b)]
            if G.join(a, b) is not (A is not B): return [a, b]
            if A is not B: sets.remove(B); A |= B
            if G.count != len(sets) or any((G.find(x) == G.find(y)) != any(x in s and y in s for s in sets) for x in range(10) for y in range(10)): return [a, b, "joined"]
    return True
def _deep():
    G = Groups(range(300))
    for i in range(299): G.boss[i] = i + 1
    G.find(0); n, steps = 0, 0
    while G.boss[n] != n: n = G.boss[n]; steps += 1
    return steps
` }),
      hints: ['<code>top = n</code>, then <code>while self.boss[top] != top: top = self.boss[top]</code>. A second loop from n sets each boss to top.', 'join: <code>a, b = self.find(a), self.find(b)</code>. Equal: return False. Else <code>self.boss[a] = b</code>, one group fewer, return True.'],
      solution: py`
class Groups:
    def __init__(self, nodes):
        self.boss = {n: n for n in nodes}   # own chief
        self.count = len(self.boss)

    def find(self, n):
        top = n
        while self.boss[top] != top:
            top = self.boss[top]
        while n != top:                     # compress
            self.boss[n], n = top, self.boss[n]
        return top

    def join(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        self.boss[a] = b
        self.count -= 1
        return True

g = Groups(["desk", "amp", "synth", "loop", "radio"])
for a, b in [("desk", "amp"), ("synth", "loop"),
             ("amp", "loop"), ("desk", "synth")]:
    print(a, b, "new" if g.join(a, b) else "known")
print(g.count, "groups")
`,
    },
    quiz(`<p>BFS and DFS both visit everything once: with V nodes and E edges that's <b>O(V + E)</b>. Which one you take depends on what you
        want to know.</p>`,
      'A plug-in host lets people patch anything into anything. Before it accepts a new cable from a to b, it has to refuse one that would make a loop. What does it check?',
      ['whether a or b already has a cable', 'whether you can get from b to a along the cables that are there', 'whether b has been visited before', 'whether a and b are in the same group, with union-find'], 1,
      'Yes. If b already leads to a, then a to b closes the ring. One DFS or BFS from b.',
      { 0: 'Having cables is normal. A loop is about a way back.', 2: 'Being reached twice isn\'t a loop. A sound can split in two and come together again: that\'s a diamond, and it\'s fine.', 3: 'Tempting, but union-find forgets direction. It would refuse the harmless diamond too.' }),
  ],
  outro: 'Queue for nearest, recursion for reach, crossing off for order, chiefs for groups.',
};

// ------------------------------------------------------------------ shortest paths
const MAPDRAW = py`
"""mapdraw: draws a grid of streets, and which cells a search looked at.
'.' street   '#' wall   a search marks the rest"""
import show

def draw(rows, seen, path, title):
    grid = []
    for y, row in enumerate(rows):
        line = []
        for x, c in enumerate(row):
            p = (x, y)
            line.append(4 if p in path else 2 if p in seen
                        else -3 if c == "#" else 0)
        grid.append(line)
    show.matrix(grid, title=title)
`;
const NIGHT = py`
rows = ["............",
        "......#.....",
        "......#.....",
        "..#####.....",
        "............",
        "............"]
`;
const ASTAR = guess => py`
import heapq
import mapdraw

${NIGHT.trim()}

def ahead(p, goal):
    """how far from p to the goal, at the very least"""
${guess}

def walk(rows, start, goal):
    best, came, seen = {start: 0}, {}, set()
    heap = [(ahead(start, goal), start)]
    while heap:
        _, p = heapq.heappop(heap)
        if p in seen:
            continue
        seen.add(p)
        if p == goal:
            break
        x, y = p
        for q in (x+1, y), (x-1, y), (x, y+1), (x, y-1):
            if not (0 <= q[1] < len(rows)
                    and 0 <= q[0] < len(rows[0])):
                continue
            if rows[q[1]][q[0]] == "#":
                continue
            far = best[p] + 1
            if far < best.get(q, float("inf")):
                best[q], came[q] = far, p
                guess = far + ahead(q, goal)
                heapq.heappush(heap, (guess, q))
    path = [goal]
    while path[-1] != start:
        path.append(came[path[-1]])
    return path, seen

path, seen = walk(rows, (4, 1), (10, 1))
print(len(path) - 1, "steps,", len(seen), "cells seen")
mapdraw.draw(rows, seen, path, "looked at, and the way")
`;
const paths = {
  id: 'paths', title: 'the shortest way', minutes: 32, bench: 'python',
  blurb: 'Dijkstra, A* and Bellman-Ford, and how to know which one you need',
  steps: [
    {
      say: `<p>BFS counts stops. But one stop can take 2 minutes and another 40. With numbers on the edges, called <b>weights</b>, the first
        way you find isn't always the quickest.</p>
        <p><b>Dijkstra's algorithm</b> is BFS with a heap in place of the queue. Always go on from the place that's <b>nearest to the
        start</b> so far. When a place comes off the heap for the first time, its time is final: every other way there passes through
        something that is already further.</p>`,
      task: 'Finish <code>times(g, start)</code>: the shortest time to every place you can reach.',
      code: py`
import heapq, show

def times(g, start):
    best = {start: 0}
    heap, done = [(0, start)], []
    while heap:
        t, here = heapq.heappop(heap)
        if here in done:
            continue               # an old, slower entry
        done.append(here)
        frame(g, best, done)
        for there, minutes in g[here]:
            pass      # quicker than we knew? keep it
    return best

def frame(g, best, done):
    lines = [(a, b, m) for a in g for b, m in g[a]]
    film.graph(places, lines, directed=True,
               here=done[-1:], done=done[:-1],
               tags=dict(best),
               say=f"{done[-1]} is final")

g = {"home": [("bus", 4), ("bike", 1)],
     "bike": [("bus", 2), ("club", 9)],
     "bus": [("tram", 1)], "tram": [("club", 3)],
     "club": []}
spots = [("home", 0, 1), ("bike", 1, 2), ("bus", 1, 0),
         ("tram", 2, 0), ("club", 3, 1)]
places = [{"id": n, "x": x, "y": y} for n, x, y in spots]
with show.film("minutes from home", ms=1300) as film:
    print(times(g, "home"))
`,
      ...asks([
        ['_t(g, "home")', { home: 0, bike: 1, bus: 3, tram: 4, club: 7 }, 'The bus is 4 minutes away directly, but 1 + 2 by bike.', 'times(g, "home")'],
        ['_t({"a": [], "b": [("a", 1)]}, "a")', { a: 0 }, 'b can\'t be reached from a, so it isn\'t in the answer.', 'times from a place with no way out'],
        ['_same()', true, '', '60 random maps, compared with trying everything']],
      { setup: py`
import random
class _Quiet:
    def graph(self, *a, **k): pass
def _t(G, s):
    global film
    film = _Quiet()
    return times(G, s)
def _same():
    rng = random.Random(3)
    for _ in range(60):
        n = 7; G = {i: [(j, rng.randrange(1, 12)) for j in range(n) if j != i and rng.random() < .35] for i in range(n)}
        D = {0: 0}
        for _ in range(n):
            for a in G:
                for b, m in G[a]:
                    if a in D and D[a] + m < D.get(b, 1e9): D[b] = D[a] + m
        got = _t(G, 0)
        if dict(got) != D: return G
    return True
` }),
      hints: ['The time to <code>there</code> through here is <code>t + minutes</code>.', '<code>if t + minutes &lt; best.get(there, float("inf")):</code> then put it in <code>best</code>, and push <code>(t + minutes, there)</code>.'],
      solution: py`
import heapq, show

def times(g, start):
    best = {start: 0}
    heap, done = [(0, start)], []
    while heap:
        t, here = heapq.heappop(heap)
        if here in done:
            continue               # an old, slower entry
        done.append(here)
        frame(g, best, done)
        for there, minutes in g[here]:
            new = t + minutes
            if new < best.get(there, float("inf")):
                best[there] = new
                heapq.heappush(heap, (new, there))
    return best

def frame(g, best, done):
    lines = [(a, b, m) for a in g for b, m in g[a]]
    film.graph(places, lines, directed=True,
               here=done[-1:], done=done[:-1],
               tags=dict(best),
               say=f"{done[-1]} is final")

g = {"home": [("bus", 4), ("bike", 1)],
     "bike": [("bus", 2), ("club", 9)],
     "bus": [("tram", 1)], "tram": [("club", 3)],
     "club": []}
spots = [("home", 0, 1), ("bike", 1, 2), ("bus", 1, 0),
         ("tram", 2, 0), ("club", 3, 1)]
places = [{"id": n, "x": x, "y": y} for n, x, y in spots]
with show.film("minutes from home", ms=1300) as film:
    print(times(g, "home"))
`,
    },
    {
      say: `<p>Knowing it takes 7 minutes doesn't get you there. As in BFS, note where you came from. But careful: here you may find a better way
        to a place later, and then the note has to change too.</p>
        <p>This version works on simple maps and sometimes gives a route that isn't the quickest, though its minutes are right. Find out
        why.</p>`,
      task: 'Repair <code>quickest</code>, so that the route belongs to the minutes.',
      code: py`
import heapq

def quickest(g, start, goal):
    best, came = {start: 0}, {}
    heap = [(0, start)]
    while heap:
        t, here = heapq.heappop(heap)
        if t > best[here]:
            continue               # an old, slower entry
        for there, minutes in g[here]:
            new = t + minutes
            if there not in came:
                came[there] = here
            if new < best.get(there, float("inf")):
                best[there] = new
                heapq.heappush(heap, (new, there))
    path = [goal]
    while path[-1] != start:
        path.append(came[path[-1]])
    return best[goal], path[::-1]

g = {"home": [("bus", 4), ("bike", 1)],
     "bike": [("bus", 2), ("club", 9)],
     "bus": [("tram", 1)], "tram": [("club", 3)],
     "club": []}
print(quickest(g, "home", "club"))
`,
      ...asks([
        ['quickest(g, "home", "club")', [7, ['home', 'bike', 'bus', 'tram', 'club']], 'home, bus, tram, club takes 8 minutes. When a better time to the bus turned up, was <code>came</code> changed as well?'],
        ['_adds()', true, '', 'the route adds up to the minutes, on 100 random maps']],
      { setup: py`
import random
def _adds():
    rng = random.Random(11)
    for _ in range(100):
        G = {i: [(j, rng.randrange(1, 20)) for j in range(8) if j != i] for i in range(8)}
        t, p = quickest(G, 0, 7)
        if p[0] != 0 or p[-1] != 7 or sum(dict(G[a])[b] for a, b in zip(p, p[1:])) != t: return [t, p]
    return True
` }),
      hints: ['There are two notes about a place: how long, and from where. They should change at the same moment.', 'Move <code>came[there] = here</code> under the <code>if new &lt; ...</code>, and drop the other if.'],
      solution: py`
import heapq

def quickest(g, start, goal):
    best, came = {start: 0}, {}
    heap = [(0, start)]
    while heap:
        t, here = heapq.heappop(heap)
        if t > best[here]:
            continue               # an old, slower entry
        for there, minutes in g[here]:
            new = t + minutes
            if new < best.get(there, float("inf")):
                best[there] = new
                came[there] = here
                heapq.heappush(heap, (new, there))
    path = [goal]
    while path[-1] != start:
        path.append(came[path[-1]])
    return best[goal], path[::-1]

g = {"home": [("bus", 4), ("bike", 1)],
     "bike": [("bus", 2), ("club", 9)],
     "bus": [("tram", 1)], "tram": [("club", 3)],
     "club": []}
print(quickest(g, "home", "club"))
`,
    },
    {
      say: `<p>Dijkstra looks in every direction, also away from the goal. On a map you know more: the goal is over there. <b>A*</b>, said "A
        star", adds a guess of how far it still is, and always goes on with the smallest <b>way so far + guess</b>.</p>
        <p>The picture shows a grid with a wall. Every step costs 1, no diagonals. With a guess of 0 it's plain Dijkstra, and it looks at
        most of the map.</p>
        <p>The guess is called a <b>heuristic</b>. It must never be more than the truth, and then the route is still the shortest. On a
        grid without diagonals the way is at least the columns plus the rows between you and the goal.</p>`,
      task: 'Write <code>ahead(p, goal)</code>. Both are pairs <code>(x, y)</code>. The rest is done.',
      code: ASTAR('    return 0'),
      ...asks([
        ['ahead((2, 3), (2, 3))', 0], ['ahead((0, 0), (3, 4))', 7, '3 columns and 4 rows.'], ['ahead((3, 4), (0, 0))', 7, 'A distance is never negative: <code>abs</code> drops the minus.'],
        ['len(path) - 1', 8, 'The way round the wall takes 8 steps.', 'steps'], ['len(seen)', v => v < 30 ? true : `The route is right, but it looked at ${v} cells.`]],
      { files: { 'mapdraw.py': MAPDRAW } }),
      hints: ['<code>abs(p[0] - goal[0])</code> is the number of columns between them.'],
      solution: ASTAR('    return abs(p[0] - goal[0]) + abs(p[1] - goal[1])'),
    },
    quiz(`<p>A guess that never says too much is called <b>admissible</b>. A bigger guess, as long as it stays honest, means fewer places to look
        at.</p>`,
      'For a train planner, the edges are minutes. Which guess of the time still to go is safe?',
      ['the straight-line distance divided by the speed of the fastest train', 'the straight-line distance divided by the average speed', 'the number of stations still to come, times 10 minutes'], 0,
      'Yes. Nothing can beat the fastest train on a straight line, so the guess never says too much.',
      { 1: 'Half the trains are faster than average. For those the guess is too high, and A* may turn away from the best route.', 2: 'Some stations are 3 minutes apart. Then 10 is too much, and the best route can be missed.' }),
    {
      say: `<p>Dijkstra calls a place final early, and that's only fair if going further can't make a way shorter. With <b>negative</b> weights
        it can. They exist: think of money, where one step costs and another pays you.</p>
        <p><b>Bellman-Ford</b> gives up on being clever. Go over <b>all</b> edges and improve what you can. Do that again, and again. A
        shortest way passes each of the n places at most once, so it has at most n - 1 edges, and n - 1 rounds are enough.</p>
        <p>If a further round still improves something, there's a loop that pays you every time you go round it. Then there is no cheapest
        way at all.</p>`,
      task: 'Write <code>costs(places, edges, start)</code>: the lowest cost to each place you can reach, or <code>None</code> if there\'s a loop that keeps paying.',
      code: py`
def costs(places, edges, start):
    best = {start: 0}
    for _ in range(len(places) - 1):
        for a, b, cost in edges:
            pass   # is it cheaper to reach b by way of a?
    # one more round: does anything still get better?
    return best

edges = [("rent", "paint", 5), ("rent", "frame", 2),
         ("paint", "frame", -4), ("frame", "sell", 1)]
print(costs(["rent", "paint", "frame", "sell"],
            edges, "rent"))
`,
      ...asks([
        ['costs(["rent", "paint", "frame", "sell"], edges, "rent")', { rent: 0, paint: 5, frame: 1, sell: 2 }, 'Through paint, the frame costs 5 - 4 = 1.'],
        ['costs("abc", [("a", "b", 1), ("b", "c", -3), ("c", "a", 1)], "a")', null, 'Round the loop costs 1 - 3 + 1 = -1, so every lap is cheaper.'],
        ['costs("abc", [("a", "b", 1), ("b", "c", -3), ("c", "a", 2)], "a")', { a: 0, b: 1, c: -2 }, 'This loop costs exactly 0: allowed.'],
        ['costs("abcd", [("c", "d", 1), ("b", "c", 1), ("a", "b", 1)], "a")', { a: 0, b: 1, c: 2, d: 3 }, 'The edges come in an unlucky order, and that\'s what the rounds are for.'],
        ['costs("abc", [("b", "c", 2)], "a")', { a: 0 }, 'You can\'t go through a place you haven\'t reached.']]),
      hints: ['<code>if a in best and best[a] + cost &lt; best.get(b, float("inf")):</code> then <code>best[b] = best[a] + cost</code>.', 'After the rounds, go over the edges once more with the same question. If the answer is ever yes, return <code>None</code>.'],
      solution: py`
def costs(places, edges, start):
    far = float("inf")
    best = {p: far for p in places}
    best[start] = 0
    for _ in range(len(places) - 1):
        for a, b, cost in edges:
            if best[a] + cost < best[b]:
                best[b] = best[a] + cost
    for a, b, cost in edges:
        if best[a] + cost < best[b]:
            return None
    return {p: c for p, c in best.items() if c < far}

edges = [("rent", "paint", 5), ("rent", "frame", 2),
         ("paint", "frame", -4), ("frame", "sell", 1)]
print(costs(["rent", "paint", "frame", "sell"],
            edges, "rent"))
`,
    },
    quiz(`<table><tr><th></th><th>weights</th><th>steps</th></tr><tr><td>BFS</td><td>none, or all equal</td><td>O(V + E)</td></tr>
        <tr><td>Dijkstra</td><td>0 or more</td><td>O((V + E) log V)</td></tr><tr><td>A*</td><td>0 or more, and you have a guess</td><td>the same at worst, usually far fewer</td></tr>
        <tr><td>Bellman-Ford</td><td>anything</td><td>O(V × E)</td></tr></table>`,
      'You want the fewest changes between two lines in a metro. It doesn\'t matter how long anything takes. Which one?',
      ['BFS, with lines as nodes, and an edge where two lines meet', 'Dijkstra, with minutes on the edges', 'A*, with the distance as its guess', 'Bellman-Ford, to be safe'], 0,
      'Yes. Every change counts the same, so there are no weights. Often the hard part is not the algorithm but choosing what the nodes are.',
      { 1: 'That finds the quickest trip, which may have more changes.', 2: 'The distance in kilometres says nothing about the number of changes.', 3: 'It would give the right answer with every weight 1, and do far more work than needed.' }),
  ],
  outro: 'Weights decide the algorithm: none, positive, positive with a hunch, or anything at all.',
};

export const maps = [graphs, paths];
