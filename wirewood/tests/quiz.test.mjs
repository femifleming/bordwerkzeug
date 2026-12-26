// Every quiz in the app, in the one shape the lesson page draws: text options, a right answer that exists.
import { TRACKS } from '../web/tracks/index.js';
const bad = []; let n = 0;
for (const id of TRACKS) {
  let t; try { t = (await import(`../web/tracks/${id}/track.js`)).default; } catch (e) { bad.push(`${id}: ${e.message}`); continue; }
  for (const l of [...t.lessons, ...(t.puzzles || []).map(p => ({ id: p.id, steps: [p] }))]) l.steps.forEach((s, i) => {
    const at = `${id}/${l.id} ${i + 1}`;
    for (const k of ['say', 'task', 'html', 'body']) if (typeof s[k] === 'string' && /\[object Object\]/.test(s[k])) bad.push(`${at}: odd text in ${k}`);
    if (!s.quiz) return;
    n++;
    const q = s.quiz;
    if (typeof q.q !== 'string') bad.push(`${at}: no question`);
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.some(o => typeof o !== 'string')) bad.push(`${at}: an option is not text`);
    if (!Number.isInteger(q.answer) || !(q.answer in (q.options || []))) bad.push(`${at}: answer ${q.answer} is not one of the options`);
    if (q.why !== undefined && typeof q.why !== 'string') bad.push(`${at}: why is not text`);
  });
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`quiz: ${n} quizzes in order`);
