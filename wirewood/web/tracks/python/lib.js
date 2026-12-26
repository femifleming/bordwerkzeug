// What the checks of this module share. No DOM here.
//
//   P`...`                          a program: backslashes stay as they are, the first empty line goes
//   ask([[expr, want, hint, label], ...], py)   -> { py, check }: works out each expression in the learner's
//                                   program after it ran and compares the answer. `want` is a value, or a function
//                                   (value) => true | 'what is wrong'.
//   asserts({ files, broken, enough }, py)      -> { py, check }: the learner writes tests. They must pass on the real
//                                   file, and fail on every broken version of it.
import { python } from '../../core/benches/python.js';

export const P = (s, ...v) => String.raw(s, ...v).replace(/^\n/, '');
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** a value the way Python writes it (true -> True, null -> None), cut short when long */
export function repr(v) {
  const w = x => x === null || x === undefined ? 'None' : x === true ? 'True' : x === false ? 'False'
    : typeof x === 'string' ? (x.includes("'") && !x.includes('"') ? `"${x}"` : `'${x.replace(/\n/g, '\\n').replace(/'/g, "\\'")}'`)
    : Array.isArray(x) ? `[${x.map(w).join(', ')}]`
    : typeof x === 'object' ? `{${Object.entries(x).map(([k, y]) => `${w(k)}: ${w(y)}`).join(', ')}}` : String(x);
  const s = w(v); return s.length > 140 ? s.slice(0, 137) + '...' : s;
}
/** the same value? numbers may differ in the last decimals; the order of a dictionary's keys doesn't count */
export function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => x in b && same(a[x], b[x])); }
  return a === b;
}
export const lines = r => String(r.stdout || '').split('\n').map(l => l.trimEnd()).filter(Boolean);

const stopped = r => r.timedOut ? 'It was still running when its time was up. Is there a loop that never ends?'
  : `It stopped before the end${r.errorType ? ` with a <b>${esc(r.errorType)}</b>` : ''}${r.line ? ` on line ${r.line}` : ''}. The message under your code says why.`;

export function ask(rows, py = {}, also = null) {
  return {
    py: { ...py, probe: Object.fromEntries(rows.map(([x], i) => ['q' + i, x])) },
    check(r, ctx) {
      if (r.timedOut || r.errorType || r.error) return stopped(r);
      for (const [i, [expr, want, hint = '', label]] of rows.entries()) {
        const name = `<code>${esc(label || expr)}</code>`, bad = r.errors['q' + i];
        if (bad !== undefined) {
          const n = /^NameError: name '(\w+)'/.exec(bad);
          if (n && !n[1].startsWith('_')) return `There is no <code>${esc(n[1])}</code> in your program yet (names are spelled exactly, capitals too). ${hint}`;
          return `${name} stopped with <code>${esc(bad)}</code>. ${hint}`;
        }
        const got = r.values['q' + i];
        if (typeof want === 'function') { const v = want(got, r); if (v !== true) return `${v}${hint ? ' ' + hint : ''}`; }
        else if (!same(got, want)) return `${name} is <code>${esc(repr(got))}</code>, and it should be <code>${esc(repr(want))}</code>. ${hint}`;
      }
      return also ? also(r, ctx) : true;
    },
  };
}

/** run the program's text again with other values for some of its first names: _with("light", level=-30) */
export const WITH = `
def _with(_want, **_new):
    out, left = [], dict(_new)
    for line in open("main.py", encoding="utf-8").read().split("\\n"):
        name = line.split("=")[0].strip()
        if name in left and line[:1].strip() and line.split("=")[1:2] != [""]:
            line = name + " = " + repr(left.pop(name))
        out.append(line)
    if left: raise LookupError("keep the line that starts with " + list(left)[0] + " =")
    g = {"__name__": "__main__"}
    exec("\\n".join(out), g)
    return g[_want]
`;
/** _try(f, ...) -> ['ValueError', 'the message'] or ['no error', the answer] */
export const TRY = `
def _try(_f, *a, **k):
    try: v = _f(*a, **k)
    except Exception as e: return [type(e).__name__, str(e)]
    return ["no error", v]
`;

export function asserts({ files, broken, enough = 1, also }, py = {}) {
  const opts = { ...py, files, pytest: true, main: py.main || 'test_it.py' };
  return {
    py: opts,
    async check(r, ctx) {
      if (r.timedOut) return stopped(r);
      const no = r.tests.find(t => t.ok === false);
      if (no && /autouse/.test(ctx.code)) return 'The small pytest in these lessons doesn\'t know <code>autouse</code>. The real one does. Here, name the fixture as a parameter of each test.';
      if (no) return `<code>${esc(no.name)}</code> fails, and the file it tests is right: so the test expects the wrong thing. ${esc((no.why || '').split('\n').pop().replace(/^E\s+/, ''))}`;
      if (r.error) return stopped(r);
      if (r.passed < enough) return r.passed ? `${r.passed} passed. Write at least ${enough}.` : 'No test ran. pytest looks for functions whose name starts with <code>test_</code>.';
      if (also) { const v = also(r, ctx); if (v !== true) return v; }
      for (const [f, what] of broken) {
        const m = await python(ctx.code, { ...opts, files: { ...files, ...f } });
        if (!m.missing && !m.failed) return `Your tests pass, and they also pass on a broken copy that ${what}. Add a test that would notice.`;
      }
      return true;
    },
  };
}
/** code that must make the tests it is given pass */
export function passes(files, py = {}, also = null) {
  return {
    py: { ...py, files, pytest: true },
    check(r) {
      if (r.timedOut) return stopped(r);
      const no = r.tests.find(t => t.ok === false);
      if (no) return `<code>${esc(no.name)}</code> still fails: ${esc((no.why || '').split('\n').pop().replace(/^E\s+/, ''))}`;
      if (!r.passed) return 'No test ran: read the message under your code.';
      return also ? also(r) : true;
    },
  };
}
