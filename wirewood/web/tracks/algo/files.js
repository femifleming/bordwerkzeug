// The Python files algo lends its steps. They appear as tabs beside the editor, so they are written to be read.
import { py } from './kit.js';

export const WATCH = py`
"""watch: a list that counts and films what you do to it.

  a = watch.List([5, 2, 9])
  a[0]    a[0] = 7    a[0], a[1] = a[1], a[0]    len(a)
  a.reads, a.writes       how often it was read and written
  a.point(lo=0, hi=2)     names under the cells from now on
  a.done(0, 1)            these cells are finished
  a.note("a sentence")    said with the next thing you do
  a.film("my sort")       shows it all, one frame a move

  watch.Key(5)            a value that counts comparisons
  watch.compares(sorted, data)   how many a function makes
"""
import show

class List:
    def __init__(self, items=()):
        self._a = list(items)
        self._first = list(self._a)
        self.reads = self.writes = 0
        self._log, self._ptr, self._done = [], {}, set()
        self._say = None

    def _keep(self, kind, i):
        if len(self._a) > 40 or len(self._log) >= 900: return
        i = i + len(self._a) if i < 0 else i
        self._log.append((kind, i, list(self._a),
                          dict(self._ptr), set(self._done), self._say))
        self._say = None

    def __len__(self): return len(self._a)
    def __repr__(self): return repr(self._a)
    def __eq__(self, other):
        return self._a == (other._a if isinstance(other, List) else other)
    def __iter__(self):
        for i in range(len(self._a)): yield self[i]
    def __getitem__(self, i):
        v = self._a[i]
        if isinstance(i, slice): self.reads += len(v); return v
        self.reads += 1; self._keep("look", i)
        return v
    def __setitem__(self, i, v):
        if isinstance(i, slice):
            v = list(v); self._a[i] = v; self.writes += len(v)
            return
        self._a[i] = v; self.writes += 1; self._keep("write", i)

    def point(self, **names):
        self._ptr = {k: v for k, v in names.items() if v is not None}
    def done(self, *cells): self._done |= set(cells)
    def note(self, text): self._say = text
    def plain(self): return list(self._a)

    def film(self, title=None):
        frames, log, k, before = [], self._log, 0, self._first
        while k < len(log):
            kind, i, now, ptr, done, say = log[k]
            at = [i]
            if k + 1 < len(log) and log[k + 1][0] == kind and log[k + 1][1] != i:
                kind2, j, now2, ptr2, done2, say2 = log[k + 1]
                swap = kind == "write" and now2[i] == before[j] and now2[j] == before[i]
                if (kind == "look" and ptr2 == ptr and not say2) or swap:
                    at.append(j); now, ptr, done = now2, ptr2, done2; k += 1
            k += 1
            if kind == "look":
                same = frames and set(frames[-1]["at"]) >= set(at) and frames[-1]["cells"] == now
                if same and not say and frames[-1]["ptr"] == ptr: before = now; continue
                words = "look at " + " and ".join(str(now[x]) for x in at)
            elif len(at) == 2: words = f"swap {now[at[0]]} and {now[at[1]]}"
            else: words = f"write {now[at[0]]} at position {at[0]}"
            frames.append(dict(cells=now, at=at, ptr=ptr, kind=kind, done=done, say=say or words))
            before = now
        with show.film(title, ms=max(140, min(900, 24000 // max(1, len(frames))))) as f:
            for x in frames[:300]:
                mark = {"look": x["at"]} if x["kind"] == "look" else {"here": x["at"]}
                f.cells(x["cells"], pointers=x["ptr"], done=sorted(x["done"]), say=x["say"], **mark)
            f.cells(self._a, done=range(len(self._a)),
                    say=f"finished: {self.reads} reads, {self.writes} writes")

class Key:
    """a value that counts how often it is compared"""
    count = 0
    def __init__(self, v): self.v = v
    def __lt__(self, o): Key.count += 1; return self.v < o.v
    def __gt__(self, o): Key.count += 1; return self.v > o.v
    def __le__(self, o): Key.count += 1; return self.v <= o.v
    def __ge__(self, o): Key.count += 1; return self.v >= o.v
    def __eq__(self, o): Key.count += 1; return self.v == o.v
    def __hash__(self): return hash(self.v)
    def __repr__(self): return repr(self.v)

def compares(function, items):
    Key.count = 0
    function([Key(v) for v in items])
    return Key.count
`;

export const CHAIN = py`
"""chain: draws a linked list. Each box holds a value and knows only the next box."""
import show

def draw(head, title=None):
    values, seen = [], set()
    while head is not None and id(head) not in seen and len(values) < 12:
        seen.add(id(head)); values.append(head.value); head = head.next
    boxes = [{"id": str(i), "label": str(v), "x": i, "y": 0} for i, v in enumerate(values)]
    boxes.append({"id": "end", "label": "None", "x": len(values), "y": 0})
    names = [b["id"] for b in boxes]
    show.graph(boxes, list(zip(names, names[1:])), directed=True, title=title, gapx=84)
`;

export const CALLS = py`
"""calls: watches a function that calls itself.

  @calls.watched            above a def: keeps a record of every call
  calls.film(f)             shows the stack of open calls growing and shrinking
  calls.tree(f)             shows who called whom
  f.calls                   how many calls there were
"""
import functools, show

def watched(function):
    @functools.wraps(function)
    def wrap(*args):
        wrap.calls += 1
        name = f"{function.__name__}({', '.join(short(a) for a in args)})"
        node = {"v": name, "id": str(wrap.calls), "kids": []}
        (wrap.open[-1]["kids"] if wrap.open else wrap.roots).append(node)
        wrap.open.append(node)
        note(wrap, f"{name} starts")
        try:
            answer = function(*args)
            note(wrap, f"{name} answers {short(answer)}")
            return answer
        finally: wrap.open.pop()
    wrap.calls, wrap.open, wrap.roots, wrap.log = 0, [], [], []
    return wrap

def short(v):
    s = repr(v)
    return s if len(s) < 16 else s[:13] + "..."

def note(w, say):
    if len(w.log) < 200: w.log.append(([n["v"] for n in w.open], say))

def film(f, title="the call stack"):
    with show.film(title, ms=700) as out:
        for stack, say in f.log: out.cells(stack, here=len(stack) - 1, say=say)

def tree(f, title="who called whom"):
    show.tree(f.roots[0], title=title)
`;

export const HEAPDRAW = py`
"""heapdraw: a heap is a list. This draws the tree it stands for.
Every node says position: value."""
import show

def node(a, i, marks):
    if i >= len(a): return None
    kids = [node(a, 2 * i + 1, marks), node(a, 2 * i + 2, marks)]
    return {"v": f"{i}: {a[i]}", "id": str(i),
            "kids": kids if any(kids) else [],
            "mark": "here" if i in marks else ""}

def draw(a, title=None, here=()):
    show.cells(a, title=title, here=list(here))
    if len(a): show.tree(node(a, 0, set(here)))

def film(steps, title=None):
    """steps: [(list, positions to mark, sentence)]"""
    with show.film(title, ms=900) as f:
        for a, here, say in steps: f.tree(node(a, 0, set(here)), say=say)
`;
