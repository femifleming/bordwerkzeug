"""show: pictures from your program, drawn beside the code.

    import show
    show.plot([3, 1, 4])                      a line       show.plot(xs, ys, name="loss")
    show.dots(xs, ys)   show.bars(ys, names=["a", "b"])    show.lines({"train": a, "test": b})
    show.matrix(rows)   show.table(rows, columns=["id", "name"])
    show.tree({"v": 8, "kids": [{"v": 3}, None]})          show.graph(nodes, edges, directed=True)
    show.cells([1, 2, 3], here=1)   show.tokens([("The", 0.9), ("cat", 0.4)])
    with show.film("bubble sort") as f: f.cells(a, look=[i, i + 1], say="compare")     one frame a call
"""
import json as _json, sys as _sys

def _plain(v):
    if v is None or isinstance(v, (str, bool, int)): return v
    if isinstance(v, float): return v if v == v and abs(v) != float("inf") else None
    if hasattr(v, "detach"): v = v.detach().cpu()
    if hasattr(v, "tolist"): return _plain(v.tolist())
    if isinstance(v, dict): return {str(k): _plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, range, set, frozenset)) or hasattr(v, "__iter__"): return [_plain(x) for x in v]
    return str(v)

def _send(d):
    _sys.stdout.flush()
    _sys.stdout.write("\x1eWW" + _json.dumps(_plain(d)) + "\n"); _sys.stdout.flush()

def _marks(**groups):
    m = {}
    for how, which in groups.items():
        if which is None: continue
        for i in (which if isinstance(which, (list, tuple, set, range)) else [which]): m[str(i)] = how
    return m

def figure(kind, **d): _send({"kind": kind, **d})

def _series(a, b, name, how):
    a = _plain(a); b = _plain(b)
    return {"name": name, "as": how, **({"x": a, "y": b} if b is not None else {"y": a})}
def plot(x, y=None, name=None, title=None, **o): _send({"kind": "plot", "title": title, "series": [_series(x, y, name, "line")], **o})
def dots(x, y=None, name=None, title=None, **o): _send({"kind": "plot", "title": title, "series": [_series(x, y, name, "dots")], **o})
def bars(y, names=None, title=None, **o): _send({"kind": "plot", "title": title, "series": [_series(y, None, None, "bars")], "xnames": names, **o})
def lines(series, x=None, title=None, how="line", **o):
    """lines({"name": ys}) or lines({"name": (xs, ys)}); how: "line", "dots", "bars", "step", or {"name": how}"""
    out = []
    for n, s in series.items():
        two = isinstance(s, tuple) and len(s) == 2 and hasattr(s[0], "__iter__")
        out.append(_series(s[0] if two else (x if x is not None else s), s[1] if two else (s if x is not None else None), n, how.get(n, "line") if isinstance(how, dict) else how))
    _send({"kind": "plot", "title": title, "series": out, **o})
def matrix(rows, title=None, rows_named=None, cols_named=None, **o): _send({"kind": "matrix", "title": title, "rows": rows, "rowNames": rows_named, "colNames": cols_named, **o})
def table(rows, columns=None, title=None, **o):
    rows = list(rows)
    if rows and isinstance(rows[0], dict): columns = columns or list(rows[0]); rows = [[r.get(c) for c in columns] for r in rows]
    _send({"kind": "table", "title": title, "columns": columns, "rows": [list(r) for r in rows], **o})
def _cells(cells, title=None, here=None, look=None, done=None, bad=None, good=None, dim=None, cool=None, pointers=None, say=None, **o):
    return {"kind": "cells", "title": title, "cells": list(cells), "marks": _marks(dim=dim, done=done, cool=cool, look=look, good=good, bad=bad, here=here), "pointers": pointers or {}, "say": say, **o}
def cells(cells, **o): d = _cells(cells, **o); _send({**d, "frames": [{"cells": d["cells"], "marks": d["marks"], "pointers": d["pointers"], "say": d["say"]}]})
def _tree(root, title=None, here=None, look=None, done=None, bad=None, good=None, dim=None, cool=None, say=None, **o):
    def walk(n):
        if n is None: return None
        if isinstance(n, dict): return {**n, "kids": [walk(k) for k in n.get("kids", [])]}
        kids = getattr(n, "kids", None) or getattr(n, "children", None)
        if kids is None: kids = [getattr(n, "left", None), getattr(n, "right", None)]
        kids = [walk(k) for k in kids]
        v = next((getattr(n, a) for a in ("v", "value", "key", "name", "data") if hasattr(n, a)), n)
        return {"v": _plain(v), "kids": kids if any(k is not None for k in kids) else []}
    return {"kind": "tree", "title": title, "root": walk(root), "marks": _marks(dim=dim, done=done, cool=cool, look=look, good=good, bad=bad, here=here), "say": say, **o}
def tree(root, **o): _send(_tree(root, **o))
def _graph(nodes, edges, title=None, directed=False, here=None, look=None, done=None, bad=None, good=None, dim=None, cool=None, say=None, **o):
    return {"kind": "graph", "title": title, "nodes": list(nodes), "edges": [list(e) for e in edges], "directed": directed, "marks": _marks(dim=dim, done=done, cool=cool, look=look, good=good, bad=bad, here=here), "say": say, **o}
def graph(nodes, edges, **o): _send(_graph(nodes, edges, **o))
def tokens(items, title=None, **o): _send({"kind": "tokens", "title": title, "items": [list(i) if isinstance(i, (list, tuple)) else [i] for i in items], **o})

class film:
    """frames of one figure: with show.film("title") as f: f.cells(...), f.tree(...) or f.graph(...), once a frame"""
    def __init__(self, title=None, ms=None): self.title, self.ms, self.frames = title, ms, []
    def __enter__(self): return self
    def _add(self, d):
        if len(self.frames) < 400: self.frames.append(_plain(d))
    def cells(self, cells, **o): self._add(_cells(cells, **o))
    def tree(self, root, **o): self._add(_tree(root, **o))
    def graph(self, nodes, edges, **o): self._add(_graph(nodes, edges, **o))
    def matrix(self, rows, say=None, **o): self._add({"kind": "matrix", "rows": rows, "say": say, **o})
    def __exit__(self, *e):
        if self.frames: _send({"kind": self.frames[0]["kind"], "title": self.title, "ms": self.ms, "frames": self.frames})
        return False
