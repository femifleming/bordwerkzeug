// What the checks of this module share. No DOM here.
//
//   T`...`                 a program: backslashes stay as they are, the first empty line goes
//   ask({ values, types, tests, out, broken, ts })   -> { ts, check }
//     values: [[expression, wanted, hint, label]]    worked out in the learner's program after it ran; `wanted` is a value, or
//                                                    (value, r) => true | 'what is wrong'
//     types:  [[expression or 'type: …', wanted, sentence]]   what the compiler makes of it: 'true', 'string', or (text) => true | 'why not'
//     allow:  true                                   type errors are fine here (they are the subject)
//     out:    (r) => true | 'why not'                asked last
//   suite({ file, good, broken })   -> { ts, check }: the learner writes tests; they must pass on the good file and catch every broken one
import { typescript, inspect, same } from '../../core/benches/typescript.js';

export const T = (s, ...v) => String.raw(s, ...v).replace(/^\n/, '');
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const near = (a, b) => typeof a === 'number' && typeof b === 'number' ? a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : same(a, b);
const show = v => { const s = inspect(v, 1); return esc(s.length > 160 ? s.slice(0, 157) + '…' : s); };
const cut = s => String(s).split('\n')[0];

/** the first thing the checker or the program stumbled over, in a sentence, or '' */
export function stumble(r, allow = false) {
  const e = (r.errors || [])[0];
  if (e && !allow) return `The checker ${r.errors.length === 1 ? 'still has a problem' : `still has ${r.errors.length} problems; the first is`} on line ${e.line}${e.file === 'main.ts' ? '' : ` of ${esc(e.file)}`}: ${esc(e.plain || cut(e.message))}`;
  if (r.dead === 'loop') return 'It was still running when its time was up. Is there a loop that never ends?';
  if (r.dead === 'until') return 'It never finished by itself. Is there a timer that starts again for ever?';
  if (r.threw) return r.threw.name === 'Unsettled' ? 'The program waits for a promise that nothing ever settles: is there a <code>resolve</code> that is never called?'
    : `The types are fine, but the program stopped${r.threw.line ? ` on line ${r.threw.line}` : ''}${r.threw.floating ? ' because a promise was rejected and nobody caught it' : ''}: <code>${esc(r.threw.name)}: ${esc(cut(r.threw.message))}</code>`;
  return '';
}
export function ask({ values = [], types = [], allow = false, out = null, ts = {}, tests } = {}) {
  return {
    ts: { ...ts, ...(tests ? { tests } : {}), ...(allow ? { expectErrors: ts.expectErrors ?? true } : {}), probe: { ...(ts.probe || {}), ...Object.fromEntries(values.map(([x], i) => ['q' + i, x])) }, types: { ...(ts.types || {}), ...Object.fromEntries(types.map(([x], i) => ['t' + i, x])) } },
    check(r, ctx) {
      const s = stumble(r, allow); if (s) return s;
      for (const [i, [expr, want, hint = '', label]] of values.entries()) {
        const name = `<code>${esc(label || expr)}</code>`, bad = (r.probeErrors || {})['q' + i];
        if (bad) return `I tried ${name} and it stopped: <code>${esc(cut(bad))}</code>. ${hint}`;
        const v = r.values['q' + i];
        if (typeof want === 'function') { const w = want(v, r); if (w !== true) return `${w} ${hint}`.trim(); } else if (!near(v, want)) return `${name} gives <code>${show(v)}</code>, and it should be <code>${show(want)}</code>. ${hint}`;
      }
      for (const [i, [, want, why = '']] of types.entries()) {
        const t = (r.typeOf || {})['t' + i], bad = (r.typeErrors || {})['t' + i];
        if (typeof want === 'function') { const w = want(t, bad); if (w !== true) return `${w} ${why}`.trim(); }
        else if (t !== want) return `${why}${bad ? ` <small>(${esc(cut(bad))})</small>` : ''}`;
      }
      const t = (r.tests || []).find(t => !t.ok); if (t) return `The test "${esc(t.name)}" fails: ${esc(cut(t.why))}.`;
      return out ? out(r, ctx) : true;
    },
  };
}
/** the learner's tests, tried on a good file and on broken ones: broken is [[name of the fault, the file]] */
export function suite({ file, good, broken, ts = {}, least = 1 }) {
  const main = file.replace(/\.ts$/, '.test.ts'), with_ = text => ({ ...ts, main, entry: main, files: { ...(ts.files || {}), [file]: text } });
  return {
    ts: with_(good),
    async check(r) {
      const s = stumble(r); if (s) return s;
      if (r.tests.length < least) return `I count ${r.tests.length} test${r.tests.length === 1 ? '' : 's'}. Write at least ${least}: <code>test("what it should do", () =&gt; { … })</code>.`;
      const t = r.tests.find(t => !t.ok); if (t) return `Your test "${esc(t.name)}" fails on the code that is right: ${esc(cut(t.why))}.`;
      for (const [name, text] of broken) {
        const b = await typescript(r.code, { ...with_(text), seconds: 1 });
        if (!b.threw && !b.dead && b.tests.every(t => t.ok)) return `I broke ${esc(file)} on purpose: ${name}. All your tests still pass. Write one that notices.`;
      }
      return true;
    },
  };
}
