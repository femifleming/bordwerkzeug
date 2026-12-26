// What learn's lessons share: the checks come from maths, plus two small builders.
import { S, ask, eq, stopped, RAISES } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
export { S, ask, eq, stopped, RAISES, fill };

/** a step where the learner writes code: source with ⟪answer¦stub⟫, questions for ask(), hints */
export const code = (say, task, src, asks, hints, py = {}, extra = {}) => ({ say, task, ...fill(src), ...ask(asks, py), hints, ...extra });

/** a quiz step: options are [text, why it is wrong], with null for the right one */
export const quiz = (say, q, options, why) => ({
  say,
  quiz: { q, options: options.map(o => o[0]), answer: options.findIndex(o => o[1] === null), why,
    wrong: Object.fromEntries(options.flatMap((o, i) => (o[1] === null ? [] : [[i, o[1]]]))) },
});
