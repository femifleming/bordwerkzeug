// What the lessons' checks share. ask() asks the learner's program questions after it ran and compares the answers.
export const S = String.raw;
const isNum = v => typeof v === 'number';
export const near = (a, b, t = 1e-6) => isNum(a) && isNum(b) && Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
export function same(got, want, t = 1e-6) {
  if (Array.isArray(want)) return Array.isArray(got) && got.length === want.length && want.every((w, i) => same(got[i], w, t));
  if (isNum(want)) return near(got === true ? 1 : got === false ? 0 : got, want, t);
  return got === want;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function show(v) {
  if (Array.isArray(v)) { const s = v.slice(0, 6).map(show).join(', ') + (v.length > 6 ? ', …' : ''); return `[${s}]`; }
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True'; if (v === false) return 'False';
  return isNum(v) ? String(+v.toPrecision(6)) : esc(v);
}
export const stopped = r => r.ok === false ? (r.timedOut ? 'It was still running when its time was up.' : 'It stopped before the end: the console says where and why.') : null;
/**
 * [[expression, what it should be (a value, or got => true | 'why not'), a hint, tolerance]], py options
 * gives { py, check } to spread into a step.
 */
export function ask(list, py = {}) {
  const probe = Object.fromEntries(list.map(([x], i) => ['q' + i, x]));
  return {
    py: { ...py, probe: { ...probe, ...(py.probe || {}) } },
    check: r => {
      const s = stopped(r); if (s) return s;
      if (r.errors && r.errors._setup) return 'My questions couldn\'t start: ' + esc(r.errors._setup);
      for (const [i, [x, want, hint, tol]] of list.entries()) {
        const k = 'q' + i, label = `<code>${esc(x)}</code>`;
        if (r.errors && r.errors[k]) return `I asked for ${label} and Python said: ${esc(r.errors[k])}` + (hint ? '. ' + hint : '');
        const got = r.values ? r.values[k] : undefined;
        if (got === null && want !== null) return `${label} gave <code>None</code>: is the line that works it out still missing, or the <code>return</code>?`;
        if (typeof want === 'function') { const v = want(got, r); if (v !== true) return v; continue; }
        if (!same(got, want, tol)) return `${label} gave ${show(got)}, and it should be ${show(want)}. ${hint || ''}`;
      }
      return true;
    },
  };
}
/** a formula set large, with how to say it aloud under it */
export const eq = (f, aloud) => `<div class="maths-eq">${f}${aloud ? `<small>${aloud}</small>` : ''}</div>`;
/** python for the checks: raises(f) is the name of the error f() stops with, or 'nothing' */
export const RAISES = S`
def raises(f):
    try:
        f()
    except Exception as e:
        return type(e).__name__
    return "nothing"
`;
