// what the going-deep lessons share: code with its answer in it, and checks that try the learner's functions
import { friendly } from '../signal/bench.js';
export { fill } from '../../core/fill.js';

export const S = String.raw;
/** the learner's function by name, called; says why when it can't be */
export function call(r, name, ...args) {
  if (r.ok === false) return { why: r.error || 'It stopped with a problem: the console says why.' };
  const f = r.fns && typeof r.fns[name] === 'function' ? r.fns[name] : null;
  if (!f) return { why: `I can't find a function called <code>${name}</code>. Keep that name, at the left edge of a line.` };
  try { return { v: f(...args) }; } catch (e) { return { why: `Your <code>${name}</code> broke: ` + friendly(e) }; }
}
export const isList = x => !!x && typeof x === 'object' && typeof x.length === 'number';
export const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;
export const show = x => (isList(x) ? (x.length > 24 ? Array.from(x).slice(0, 24).join(' ') + ' …' : Array.from(x).join(' ')) : typeof x === 'number' ? String(+x.toPrecision(5)) : JSON.stringify(x) ?? 'nothing');
export const same = (a, b) => isList(a) && a.length === b.length && b.every((v, k) => a[k] === v);
/** a check: try the function on each [what it is, the arguments, good(answer) => true or why not] */
export const tries = (name, list) => r => {
  for (const [what, args, good] of typeof list === 'function' ? list() : list) {
    const a = call(r, name, ...args);
    if (a.why) return a.why;
    const g = good(a.v);
    if (g !== true) return `${what}: ${g || `your <code>${name}</code> gave ${show(a.v)}`}.`.replace(/\?\.$/, '?');
  }
  return true;
};
export const equals = want => got => (isList(want) ? same(got, want) : got === want) || `expected ${show(want)}, and yours gave ${show(got)}`;
export const about = (want, tol, unit = '') => got => near(got, want, tol) || `expected about ${show(want)}${unit}, and yours gave ${show(got)}`;
