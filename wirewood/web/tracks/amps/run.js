// amps: running the learner's code with the simulator's functions at hand, and the helpers the checks share. No DOM.
import { runLab, tryLab } from '../circuit/deep.js';
import { guard } from '../signal/dsp.js';
import * as SIM from './sim.js';

export function runAmp(code, step = {}) {
  const r = runLab('let __ww = 0;\n' + guard(String(code)), { ...SIM, ...(step && step.tools) });
  delete r.vars.__ww; if (r.line) r.line -= 1;
  return r;
}
export const near = (a, b, tol = 0.01) => typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b));
export const nice = x => (typeof x !== 'number' ? String(x) : !isFinite(x) ? String(x) : x === 0 ? '0' : Math.abs(x) >= 1e5 || Math.abs(x) < 1e-3 ? x.toExponential(2) : String(+x.toPrecision(4)));
/** the function made by the learner, safe to call; or a sentence that says what is missing */
export const call = (r, name, ...a) => tryLab(r, name, ...a);
export const ready = (r, ...fns) => { if (!r.ok) return 'It didn\'t run yet: the console says why.'; const f = fns.find(n => typeof r.fn[n] !== 'function'); return f ? `Make a function called ${f}.` : null; };
/** a step that asks for one function: a table on the bench and a check that tries every case. hint(args, got, want) may explain a miss */
export function tabled(fn, inputs, want, { tol = 0.01, hint, more } = {}) {
  const list = inputs.map(a => (Array.isArray(a) ? a : [a]));
  return { table: { fn, inputs: list, want, tol }, check(r) {
    const no = ready(r, fn); if (no) return no;
    for (const a of list) { const got = call(r, fn, ...a), w = want(...a);
      if (!(typeof w === 'number' ? near(got, w, tol) : got === w)) return `${fn}(${a.map(nice).join(', ')}) gave ${got === undefined ? 'nothing (is there a return?)' : nice(got)}, and it should be ${nice(w)}.${hint ? ' ' + (hint(a, got, w) || '') : ''}`; }
    return more ? more(r) : true;
  } };
}
/** the value of a let in the learner's code, or a sentence */
export const need = (r, ...names) => { if (!r.ok) return 'It didn\'t run yet: the console says why.'; const n = names.find(k => typeof r.vars[k] !== 'number' || !isFinite(r.vars[k])); return n ? `Give ${n} a number.` : null; };
/** the state of a step with sliders */
export const dialState = (step, now = {}) => { const v = { ...Object.fromEntries(step.knobs.map(k => [k.name, k.value])), ...now }; return { v, ...(step.model ? step.model(v) : {}) }; };
export const t256 = Array.from({ length: 257 }, (_, i) => i * 360 / 256);
/** one cycle as a line for a plot, closed at the end */
export const trace = (name, w, extra = {}) => ({ name, x: t256, y: [...w, w[0]], ...extra });
export const logs = (lo, hi, n = 60) => Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1)));
/** bars for harmonics 1..n as a percentage of the first */
export const bars = (harm, n = 9) => ({ kind: 'plot', h: 130, title: 'harmonics, percent of the note', xlabel: 'harmonic', series: [{ as: 'bars', x: Array.from({ length: n - 1 }, (_, i) => i + 2), y: harm.slice(2, n + 1).map(v => 100 * v / harm[1]) }] });
