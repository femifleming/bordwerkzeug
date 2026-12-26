// Short ways to write this module's steps. Pure: the node test runs the same steps.
import { fill } from '../../core/fill.js';
import { wants } from '../speakers/calc.js';

/** rows of [expression, right value, what to look at, per cent it may be off (1)] -> the step's probe and its check */
export const ask = rows => ({
  probe: Object.fromEntries(rows.map((r, i) => ['p' + i, r[0]])),
  check: wants(...rows.map(([e, want, look, pct = 1], i) => ['p' + i, want, e.replace(/</g, '&lt;'), pct, look])),
});
/** a step on the calc bench. src marks the learner's part: ⟪answer¦starter⟫ */
export const calc = (say, task, src, rows, hints, more) => ({ bench: 'calc', lang: 'js', say, task, ...fill(src), ...ask(rows), hints, ...more });
/** a step on the sound lab, with a check of its own */
export const lab = (say, task, src, check, hints, more) => ({ bench: 'lab', lang: 'spectra', say, task, ...fill(src), check: r => r.ok ? check(r) : 'It stopped: ' + r.error, hints, ...more });
export const quiz = (say, q, options, answer, why, wrong, more) => ({ bench: 'calc', say, quiz: { q, options, answer, why, wrong }, ...more });
export const read = (say, fig, more) => ({ bench: 'calc', say, fig, ...more });
export const dB = x => 20 * Math.log10(Math.max(1e-12, Math.abs(x)));
