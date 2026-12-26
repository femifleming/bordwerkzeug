// What the lesson files of `work` share.
import { fill } from '../../core/fill.js';
import { S, ask } from '../maths/lib.js';
export { S };
/** a step where the learner writes or repairs Python; `asks` are [[expression, wanted, hint]] */
export const code = (say, task, src, asks, more = {}) => ({ say, task, ...fill(src), ...ask(asks, more.py), ...(more.hints ? { hints: more.hints } : {}) });
export const q = (question, options, answer, why, wrong) => ({ quiz: { q: question, options, answer, why, wrong } });
export const lesson = (id, title, minutes, blurb, steps, more) => ({ id, title, minutes, blurb, bench: 'python', lang: 'python', steps, ...more });
