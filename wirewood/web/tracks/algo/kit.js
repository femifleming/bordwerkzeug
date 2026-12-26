// What algo's lessons share: Python in a template string, and checks that ask the learner's program questions.
// No page here: node imports it.
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Python source, as written (backslashes and all), without the first line break */
export const py = (s, ...v) => String.raw(s, ...v).replace(/^\n/, '');
/** the same inside a lesson's text */
export const pre = (s, ...v) => `<pre>${esc(py(s, ...v).replace(/\n$/, ''))}</pre>`;

/** a problem that stopped the program, or '' */
export function ran(r) {
  if (r.timedOut) return 'It was still running when its time was up. Look for a loop that never gets closer to its end, or a method that takes far more steps than this input allows.';
  if (r.error) return `It stopped with an error: <b>${esc(String(r.error).split('\n')[0])}</b>. The console has the whole message.`;
  return '';
}
/** a value the way Python writes it, cut short when it's long */
export function show(v) {
  const w = x => x === null || x === undefined ? 'None' : x === true ? 'True' : x === false ? 'False' : typeof x === 'string' ? JSON.stringify(x)
    : Array.isArray(x) ? `[${x.map(w).join(', ')}]` : typeof x === 'object' ? `{${Object.entries(x).map(([k, y]) => `${w(k)}: ${w(y)}`).join(', ')}}` : String(x);
  const s = w(v); return s.length > 110 ? s.slice(0, 107) + '...' : s;
}
export function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') { const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => x in b && same(a[x], b[x])); }
  return a === b;
}
/**
 * A step's `py` and `check` from a list of questions put to the learner's program after it has run:
 *   [expression, wanted, note, label]      wanted: a value, or v => true | 'what is wrong with it'
 * o: { files, setup, seconds, stdin, also: r => true | 'why not' }      setup: Python run before the questions
 */
export function asks(list, o = {}) {
  const probe = Object.fromEntries(list.map(([x], i) => ['q' + i, x]));
  return {
    py: { files: o.files || {}, setup: o.setup || '', seconds: o.seconds || 10, probe },
    check: async (r, ctx) => {
      const bad = ran(r); if (bad) return bad;
      if (r.errors._setup) return `The check couldn't start: <b>${esc(r.errors._setup)}</b>. Keep the names the step began with.`;
      for (const [i, [x, want, note, label]] of list.entries()) {
        const k = 'q' + i, name = `<code>${esc(label || x)}</code>`, more = note ? ' ' + note : '';
        if (k in r.errors) return `${name} stopped with <b>${esc(r.errors[k])}</b>.${more}`;
        const v = r.values[k];
        if (typeof want === 'function') { const w = want(v, r); if (w !== true) return (w || `${name} gave ${esc(show(v))}.`) + more; }
        else if (!same(v, want)) return `${name} gave <b>${esc(show(v))}</b>, and it should be <b>${esc(show(want))}</b>.${more}`;
      }
      return o.also ? o.also(r, ctx) : true;
    },
  };
}
/** a check for tests the learner wrote: they pass on the good file, and at least one fails on each broken one */
export function catches(run, main, file, good, broken, extra = {}) {
  return async (r, ctx) => {
    if (r.missing) return true;
    if (!r.tests.length) return r.error ? ran(r) : 'No tests were found: a test is a function whose name starts with <code>test_</code>.';
    const f = r.tests.find(t => t.ok === false);
    if (f) return `<b>${esc(f.name)}</b> fails, but the code it tests is right. What did the test expect? The console shows both sides.`;
    const all = await Promise.all(broken.map(async ([why, src]) => [why, await run(ctx.code, { ...extra, pytest: true, main, files: { ...(extra.files || {}), [file]: src } })]));
    const missed = all.filter(([, b]) => !b.failed && !b.timedOut).map(([why]) => why);
    return missed.length ? `Your tests pass on the good version. But they also pass on a broken one that <b>${missed[0]}</b>: add a test that would notice.` : true;
  };
}
/** a quiz step */
export const quiz = (say, q, options, answer, why, wrong = {}, more = {}) => ({ say, quiz: { q, options, answer, why, wrong }, ...more });
