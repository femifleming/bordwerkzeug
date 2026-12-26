// Small helpers for writing the lessons: a dedenting template, checks made of expressions, and quizzes.
import { wants } from './calc.js';
/** js`...`: code without the first line break */
export const js = s => s.raw[0].replace(/^\n/, '').replace(/\s*$/, '\n');
/** tries([expression, right value, what to look at, percent], ...): the probes and the check of a code step */
export const tries = (...list) => ({
  probe: Object.fromEntries(list.map(([e], i) => ['p' + i, e])),
  check: wants(...list.map(([e, want, look, pct], i) => ['p' + i, want, e.replace(/</g, '&lt;'), pct ?? 2, look])),
});
/** quiz(question, [right option, why], [wrong option, why not], ...): the app shuffles them */
export const quiz = (q, [right, why], ...bad) => ({ quiz: { q, options: [right, ...bad.map(b => b[0])], answer: 0, why, wrong: Object.fromEntries(bad.map((b, i) => [i + 1, b[1]])) } });
