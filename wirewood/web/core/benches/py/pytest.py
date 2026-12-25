"""A small stand-in for pytest, for lessons: the same names and the same habits (test_*.py files, plain assert,
raises, approx, fixtures, parametrize, monkeypatch, capsys, tmp_path), in one file. The real one: pip install pytest."""
import ast, contextlib, inspect, io, json, linecache, os, re, shutil, sys, tempfile, traceback, types
from pathlib import Path
_abs = abs

class approx:
    def __init__(self, want, rel=1e-6, abs=1e-12): self.want, self.rel, self.abs = want, rel, abs
    def _near(self, a, b): return a == b or _abs(a - b) <= max(self.rel * _abs(b), self.abs)
    def __eq__(self, got):
        if isinstance(self.want, dict): return set(got) == set(self.want) and all(self._near(got[k], v) for k, v in self.want.items())
        if isinstance(self.want, (list, tuple)): return len(got) == len(self.want) and all(self._near(a, b) for a, b in zip(got, self.want))
        return self._near(got, self.want)
    def __repr__(self): return f"approx({self.want!r})"

class _Info: value = None; type = None
class raises:
    def __init__(self, kind, match=None): self.kind, self.match, self.info = kind, match, _Info()
    def __enter__(self): return self.info
    def __exit__(self, t, e, tb):
        if t is None: raise AssertionError(f"DID NOT RAISE {getattr(self.kind, '__name__', self.kind)}")
        if not issubclass(t, self.kind): return False
        self.info.value, self.info.type = e, t
        if self.match and not re.search(self.match, str(e)): raise AssertionError(f"the message {str(e)!r} doesn't match {self.match!r}")
        return True

def fixture(f=None, scope="function", **_):
    def mark(g): g._fixture = scope; return g
    return mark(f) if f else mark
class param:
    def __init__(self, *values, id=None, marks=()): self.values, self.id = values, id
class _Mark:
    def parametrize(self, names, rows, ids=None):
        names = [n.strip() for n in names.split(",")] if isinstance(names, str) else list(names)
        def wrap(f):
            cases = []
            for i, r in enumerate(rows):
                label = r.id if isinstance(r, param) else ids[i] if ids else None
                if isinstance(r, param): r = r.values if len(names) > 1 else r.values[0]
                vals = [r] if len(names) == 1 else list(r)
                cases.append((label or "-".join(str(v) if isinstance(v, (int, float, str, bool, type(None))) else f"{n}{i}" for n, v in zip(names, vals)), dict(zip(names, vals))))
            old = getattr(f, "_cases", [("", {})])
            f._cases = [("-".join(x for x in (b, a) if x), {**ka, **kb}) for a, ka in old for b, kb in cases]
            return f
        return wrap
    def skip(self, reason=""):
        def w(f): f._skip = reason or True; return f
        return w(reason) if callable(reason) else w
    def __getattr__(self, name): return lambda *a, **k: a[0] if a and callable(a[0]) else (lambda f: f)
mark = _Mark()
class _Skip(Exception): pass
def skip(reason=""): raise _Skip(reason)
def fail(reason=""): raise AssertionError(reason)

class MonkeyPatch:
    def __init__(self): self.undo_ = []
    def setattr(self, obj, name, value=None):
        if isinstance(obj, str): value, (mod, name) = name, obj.rsplit(".", 1); __import__(mod); obj = sys.modules[mod]
        old = getattr(obj, name); self.undo_.append(lambda: setattr(obj, name, old)); setattr(obj, name, value)
    def setenv(self, k, v): old = os.environ.get(k); self.undo_.append(lambda: os.environ.__setitem__(k, old) if old is not None else os.environ.pop(k, None)); os.environ[k] = str(v)
    def delenv(self, k, raising=True): old = os.environ.pop(k, None); self.undo_.append(lambda: os.environ.__setitem__(k, old) if old is not None else None)
    def setitem(self, d, k, v): had, old = k in d, d.get(k); self.undo_.append(lambda: d.__setitem__(k, old) if had else d.pop(k, None)); d[k] = v
    def undo(self):
        while self.undo_: self.undo_.pop()()
class _Cap:
    def __init__(self): self.out, self.err = io.StringIO(), io.StringIO()
    def readouterr(self):
        r = types.SimpleNamespace(out=self.out.getvalue(), err=self.err.getvalue()); self.out.seek(0); self.out.truncate(); self.err.seek(0); self.err.truncate(); return r

def _explain(tb, e):
    """the line that failed, and what its parts were"""
    while tb.tb_next and os.path.basename(tb.tb_next.tb_frame.f_code.co_filename) not in ("pytest.py",) and os.path.dirname(os.path.abspath(tb.tb_next.tb_frame.f_code.co_filename)) == os.getcwd(): tb = tb.tb_next
    f, file, n = tb.tb_frame, os.path.basename(tb.tb_frame.f_code.co_filename), tb.tb_lineno
    line = linecache.getline(file, n).strip(); out = [f">   {line}"]
    if isinstance(e, AssertionError) and line.startswith("assert"):
        with contextlib.suppress(Exception):
            node = ast.parse(line).body[0].test
            ev = lambda x: eval(compile(ast.Expression(x), "<assert>", "eval"), f.f_globals, f.f_locals)
            if isinstance(node, ast.Compare) and len(node.ops) == 1:
                op = {ast.Eq: "==", ast.NotEq: "!=", ast.Lt: "<", ast.LtE: "<=", ast.Gt: ">", ast.GtE: ">=", ast.In: "in", ast.NotIn: "not in", ast.Is: "is", ast.IsNot: "is not"}[type(node.ops[0])]
                out.append(f"E   assert {ev(node.left)!r} {op} {ev(node.comparators[0])!r}"[:300])
            else: out.append(f"E   assert {ev(node)!r}"[:300])
        if str(e): out.insert(1, f"E   {type(e).__name__}: {e}")
    else: out.append(f"E   {type(e).__name__}: {e}")
    return "\n".join(out), file, n

def main(args=None):
    args = [a for a in (args if args is not None else sys.argv[1:])]
    words = [a for a in args if not a.startswith("-")]; k = args[args.index("-k") + 1] if "-k" in args else None
    if k in words: words.remove(k)
    verbose, stop = "-v" in args, "-x" in args
    files = sorted(p.name for p in Path(".").iterdir() if re.fullmatch(r"test_.*\.py|.*_test\.py", p.name) or p.name in words)
    if words: files = [f for f in files if f in [w.split("::")[0] for w in words]]
    cases, fails, loud = [], [], sys.stdout
    shared, shared_undo = {}, []
    def load(name):
        mod = types.ModuleType(name[:-3]); mod.__file__ = os.path.abspath(name); sys.modules[name[:-3]] = mod
        exec(compile(Path(name).read_text(), name, "exec"), mod.__dict__); return mod
    base = {}
    if Path("conftest.py").exists(): base = {n: f for n, f in vars(load("conftest.py")).items() if hasattr(f, "_fixture")}
    for name in files:
        try: mod = load(name)
        except BaseException as e:
            cases.append({"name": name, "ok": False, "why": f"{type(e).__name__}: {e}", "file": name, "line": getattr(e, "lineno", None)}); fails.append((name, "couldn't import " + name + "\n" + "".join(traceback.format_exception_only(type(e), e)))); loud.write(name + " E\n"); continue
        fixtures = {**base, **{n: f for n, f in vars(mod).items() if hasattr(f, "_fixture")}}
        tests = [(n, f) for n, f in vars(mod).items() if n.startswith("test") and inspect.isfunction(f)]
        for n, c in vars(mod).items():
            if n.startswith("Test") and inspect.isclass(c): tests += [(f"{n}::{m}", getattr(c(), m)) for m in vars(c) if m.startswith("test")]
        marks = ""
        for n, f in tests:
            for label, given in getattr(f, "_cases", [("", {})]):
                full = f"{n}[{label}]" if label else n
                if k and k not in full: continue
                undo, cap, ok, why = [], _Cap(), True, ""; where = (name, None)
                def get(want, got):
                    if want in got: return got[want]
                    if want in shared: return shared[want]
                    if want == "monkeypatch": m = MonkeyPatch(); undo.append(m.undo); got[want] = m; return m
                    if want == "capsys": got[want] = cap; return cap
                    if want == "tmp_path": d = Path(tempfile.mkdtemp(dir=".")).resolve(); undo.append(lambda: shutil.rmtree(d, True)); got[want] = d; return d
                    if want not in fixtures: raise LookupError(f"fixture '{want}' not found")
                    fx = fixtures[want]; v = fx(**{p: get(p, got) for p in inspect.signature(fx).parameters})
                    wide = fx._fixture != "function"
                    if inspect.isgenerator(v): g = v; v = next(g); (shared_undo if wide else undo).append(lambda: next(g, None))
                    (shared if wide else got)[want] = v; return v
                try:
                    if getattr(f, "_skip", None): raise _Skip(f._skip)
                    with contextlib.redirect_stdout(cap.out), contextlib.redirect_stderr(cap.err):
                        got = dict(given); f(**{p: get(p, got) for p in inspect.signature(f).parameters})
                except _Skip as e: ok = None
                except (Exception, SystemExit) as e:
                    ok = False; why, file, ln = _explain(e.__traceback__.tb_next or e.__traceback__, e); where = (file, ln)
                    said = cap.out.getvalue(); fails.append((full, f"{why}\n{file}:{ln}" + (f"\n--- it printed\n{said.rstrip()}" if said else "")))
                finally:
                    for u in reversed(undo):
                        with contextlib.suppress(Exception): u()
                cases.append({"name": full, "ok": ok, "why": why, "file": where[0], "line": where[1]})
                m = "." if ok else "s" if ok is None else "F"; marks += m
                if verbose: loud.write(f"{name}::{full} {'PASSED' if ok else 'SKIPPED' if ok is None else 'FAILED'}\n")
                if stop and ok is False: break
            if stop and fails: break
        if not verbose: loud.write(f"{name} {marks}\n")
        for u in reversed(shared_undo):
            with contextlib.suppress(Exception): u()
        shared.clear(); shared_undo.clear()
        if stop and fails: break
    for n, w in fails: loud.write(f"\n____ {n} ____\n{w}\n")
    p, q, s = (sum(c["ok"] is v for c in cases) for v in (True, False, None))
    loud.write("\n" + (", ".join(x for x in (f"{q} failed" if q else "", f"{p} passed" if p else "", f"{s} skipped" if s else "") if x) or "no tests ran") + "\n")
    loud.write("\x1eTT" + json.dumps(cases) + "\n"); loud.flush()
    return 1 if q else 0 if cases else 5
if __name__ == "__main__": sys.modules["pytest"] = sys.modules["__main__"]; sys.exit(main())
