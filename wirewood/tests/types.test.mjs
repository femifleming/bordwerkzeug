// The typescript module: every solution passes its check, no starting code does, quizzes and prose are well formed.
import assert from 'node:assert/strict';
import { checkTypescript } from '../web/core/benches/typescript.js';
globalThis.document ??= { createElement: () => ({ style: {}, setAttribute() {}, append() {}, classList: { add() {}, toggle() {} } }), querySelector: () => null, addEventListener() {} };
const track = (await import('../web/tracks/types/track.js')).default, bad = [], only = process.argv[2] || '';

for (const l of track.lessons) {
  if (!/^[a-z]+$/.test(l.id) || l.title !== l.title.toLowerCase().replace('javascript', 'JavaScript')) bad.push(`${l.id}: id or title`);
  if (l.steps.length < 4 || l.steps.length > 7) bad.push(`${l.id}: ${l.steps.length} steps`);
  if (!l.outro || !l.blurb || !l.minutes) bad.push(`${l.id}: outro, blurb or minutes missing`);
}
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s])), ...(track.puzzles || []).map(p => [`puzzle ${p.id}`, p])];
for (const [name, s] of all) {
  if (s.check && (!s.task || !s.solution || !s.hints?.length)) bad.push(`${name}: a task, a solution and hints go with a check`);
  if (s.quiz) { const q = s.quiz; if (!(q.answer in q.options) || !q.why) bad.push(`${name}: quiz`); q.options.forEach((_, i) => { if (i !== q.answer && !q.wrong?.[i]) bad.push(`${name}: nothing explains wrong option ${i + 1}`); }); if (q.wrong && q.answer in q.wrong) bad.push(`${name}: the right answer has a "wrong" text`); }
  for (const t of [s.say, s.task, s.quiz?.q, s.quiz?.why, ...(s.hints || []), s.code, s.solution, ...Object.values(s.ts?.files || {})]) if (/[–—]|\/Users\//.test(t || '')) bad.push(`${name}: a long dash or a path: ${/.{20}[–—].{10}/.exec(t)?.[0]}`);
  for (const t of [s.code, s.solution]) for (const l of (t || '').split('\n')) if (l.length > 60) bad.push(`${name}: ${l.length} characters: ${l}`);
  for (const t of [s.say, s.task, s.quiz?.q, ...(s.quiz?.options || []), ...(s.hints || [])]) { const m = /<(?!\/?(p|b|i|code|pre|ul|ol|li|table|tr|td|th|small|br|a|span|h3)\b)[^>]{0,20}/.exec(t || ''); if (m) bad.push(`${name}: raw < in the text: ${m[0]}`); }
}
const quizzes = all.filter(([, s]) => s.quiz).map(([, s]) => s.quiz.answer);
if (process.argv.includes('-v')) console.log('answers', quizzes.join(''));
const r = await checkTypescript(track, { only });
bad.push(...r.bad, ...r.easy.map(n => `${n}: the starting code already passes`), ...r.slow.map(n => 'slow: ' + n));
for (const b of bad) console.error('✗ ' + b);
console.log(`types: ${track.lessons.length} lessons, ${all.length - (track.puzzles || []).length} steps, ${(track.puzzles || []).length} puzzles, ${r.ok} solutions pass`);
process.exit(bad.length ? 1 : 0);
