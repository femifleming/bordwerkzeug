// hifi: every solution passes its own check, no starter does, and the reference numbers are the published ones.
import assert from 'node:assert';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests
globalThis.document ??= { createElement: () => ({ setAttribute() {}, append() {}, style: { setProperty() {} }, addEventListener() {}, classList: { add() {}, toggle() {} } }), querySelector: () => null, createTextNode: () => ({}), addEventListener() {} };
globalThis.window ??= globalThis; globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: track } = await import('../web/tracks/hifi/track.js'), { runCalc } = await import('../web/tracks/speakers/calc.js');
const { labState } = await import('../web/tracks/speakers/labs.js'), { runLab } = await import('../web/tracks/spectra/lab.js');
const RUN = { calc: runCalc, lab: c => runLab(c), knobs: (v, s) => labState(s.lab, v || {}) };
let n = 0; const long = [];
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s, s.bench || l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
for (const [at, s, bench] of all) {
  assert(!/—/.test(JSON.stringify(s)), at + ': em dash');
  for (const line of String(s.solution || '').split('\n').concat(String(s.code || '').split('\n'))) if (line.length > 58) long.push(`${at}: ${line}`);
  if (s.quiz) { assert(Object.keys(s.quiz.wrong || {}).length === s.quiz.options.length - 1 && !(s.quiz.answer in s.quiz.wrong), at + ': a wrong option has no text'); continue; }
  if (!s.check) { assert(s.fig, at + ': nothing to do and nothing to see'); continue; }
  const t0 = cpu(), good = s.check(RUN[bench](s.solution, s));
  assert.equal(good, true, `${at}: ${good}`);
  const start = s.check(RUN[bench](s.code, s));
  assert(typeof start === 'string', `${at}: the starter passes`);
  assert(cpu() - t0 < 4000, `${at}: slow, ${cpu() - t0} ms`);
  n++;
}
assert.deepEqual([...new Set(long)], [], 'lines too wide for the column');
assert.equal(track.lessons.filter((l, i) => l.chapter && i).length <= 1, true, 'two chapters at most');
console.log(`hifi: ${track.lessons.length} lessons, ${track.puzzles.length} puzzles, ${n} solutions pass and their starters don't`);
