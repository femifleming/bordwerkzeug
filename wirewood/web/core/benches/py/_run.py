# runs main.py as itself, and afterwards answers the lesson's questions about it (its probes)
import json, linecache, os, sys, traceback, types
opts = json.load(open("_run.json"))
name = opts["main"]
sys.path.insert(0, os.getcwd()); sys.argv = [name] + sys.argv[1:]
mod = types.ModuleType("__main__"); mod.__file__ = name; me = sys.modules["__main__"]; sys.modules["__main__"] = mod
def plain(v, depth=0):
    if v is None or isinstance(v, (bool, int, str)): return v if not isinstance(v, int) or isinstance(v, bool) or abs(v) < 2 ** 53 else str(v)
    if isinstance(v, float): return v if v == v and abs(v) != float("inf") else str(v)
    if depth > 8: return repr(v)
    if hasattr(v, "detach"): v = v.detach().cpu()
    if hasattr(v, "tolist"): return plain(v.tolist(), depth + 1)
    if isinstance(v, dict): return {str(k): plain(x, depth + 1) for k, x in v.items()}
    if isinstance(v, (list, tuple)): return [plain(x, depth + 1) for x in v]
    if isinstance(v, (set, frozenset)): return sorted((plain(x, depth + 1) for x in v), key=str)
    return repr(v)
code = 0
try:
    src = open(name, encoding="utf-8").read()
    exec(compile(src, name, "exec"), mod.__dict__)
except SystemExit as e: code = e.code if isinstance(e.code, int) else 0 if e.code is None else 1
except BaseException as e:
    code = 1; tb = e.__traceback__.tb_next
    sys.stdout.flush(); traceback.print_exception(type(e), e, tb)
    here = [f.lineno for f in traceback.extract_tb(tb) if os.path.basename(f.filename) == name]
    ln = e.lineno if isinstance(e, SyntaxError) and os.path.basename(e.filename or "") == name else here[-1] if here else None
    sys.stdout.write("\x1eEE" + json.dumps({"type": type(e).__name__, "message": str(e.msg if isinstance(e, SyntaxError) else e), "line": ln}) + "\n")
out = {}
if opts.get("probe") and code == 0:
    import contextlib, io
    if opts.get("setup"):
        try: exec(compile(opts["setup"], "<check>", "exec"), mod.__dict__)
        except BaseException as e: out["_setup"] = f"{type(e).__name__}: {e}"
    for k, x in opts["probe"].items():
        try:
            with contextlib.redirect_stdout(io.StringIO()): out[k] = {"v": plain(eval(x, mod.__dict__))}
        except BaseException as e: out[k] = {"e": f"{type(e).__name__}: {e}"}
sys.stdout.flush(); sys.stdout.write("\x1ePP" + json.dumps(out) + "\n"); sys.stdout.flush()
sys.exit(code)
