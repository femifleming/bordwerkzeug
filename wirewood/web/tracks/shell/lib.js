// Step shapes for the terminal lessons.
import { fill } from '../../core/fill.js';

export const t = (say, task, solution, check, hints, box = {}) => ({ say, task, solution, check, hints, box });
export const sc = (say, task, src, check, hints, box = {}, go) =>
  ({ say, task, ...fill(src), check, hints, box, go, bench: 'script', lang: 'sh' });
export const q = (say, ask, options, answer, why, wrong = {}) => ({ say, quiz: { q: ask, options, answer, why, wrong } });

export const ran = (r, re) => r.runs.some(x => re.test(x.line));
export const printed = (r, re) => r.runs.some(x => re.test(x.out));
/** did some command print exactly these lines? spaces around each line don't count */
export const gave = (r, text) => {
  const tidy = s => s.trim().split('\n').map(l => l.trim().replace(/\s+/g, ' ')).join('\n');
  return r.runs.some(x => tidy(x.out) === tidy(text));
};
