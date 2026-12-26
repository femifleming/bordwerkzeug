// What the checks of this module share. No DOM here.
//   ask({ tests, imports, out, race, left })  -> { go, check }
//     tests:   the body of a hidden test file: functions TestX(t *testing.T) that call the learner's code.
//              Their messages go to the learner, so they say what was asked, what came and what to look at.
//     out:     the exact lines the program prints, or (text, r) => true | 'why not'
//     race, left:  true when a data race or a stuck goroutine is allowed
import { fill } from '../../core/fill.js';
export { fill };
export const S = String.raw;
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** what stopped the program, in a sentence, or '' */
export function stumble(r) {
  if (r.hidden) return `I tried to use your code from outside and it does not fit: <code>${esc(r.why.replace(/^calling your code did not compile: /, ''))}</code>. Look at the names and the types in the task.`;
  if (r.ok || r.tests.length && !/^(panic|fatal|runtime|stopped)/.test(r.why)) return '';
  const first = esc(r.why.split('\n')[0].replace(/^\.\/\S+?:(\d+):\d+: /, 'line $1: '));
  return r.stage === 'build' ? `It does not compile yet. ${first}` : `It compiles, but it stopped while running${r.line ? ` on line ${r.line}` : ''}: ${first}`;
}
export function ask({ tests = '', imports = [], out = null, race = false, left = false, go = {} } = {}) {
  const src = tests && `package main\n\nimport (\n${['testing', ...imports].map(i => `\t"${i}"\n`).join('')})\n${tests}`;
  return {
    go: { ...go, ...(src ? { tests: src } : {}) },
    check(r) {
      const s = stumble(r); if (s) return s;
      const bad = r.tests.find(t => !t.ok);
      if (bad) return esc(bad.log.split('\n').pop().replace(/^\S+\.go:\d+: /, '')) || `The test ${esc(bad.name)} fails.`;
      if (typeof out === 'string') {
        const want = out.trim().split('\n'), got = r.run.trim().split('\n').map(l => l.trimEnd());
        for (let i = 0; i < Math.max(want.length, got.length); i++) if (want[i] !== got[i]) return got[i] === undefined || (!got[i] && got.length === 1) ? `The output stops before <code>${esc(want[i])}</code>.` : want[i] === undefined ? `There is a line too many: <code>${esc(got[i])}</code>.` : `Line ${i + 1} of the output is <code>${esc(got[i])}</code>, and it should be <code>${esc(want[i])}</code>.`;
      } else if (out) { const w = out(r.run, r); if (w !== true) return w; }
      if (!race && r.race) return `The answer is right this time, but there is a data race on <code>${esc(r.race.name)}</code>: ${r.race.line === r.race.other ? `line ${r.race.line} runs in two goroutines` : `lines ${r.race.line} and ${r.race.other} both touch it`}, with nothing to put them in order.`;
      if (!left && r.left.length) return `The program ended while a goroutine was still waiting (${esc(r.left[0].why)}${r.left[0].line ? `, line ${r.left[0].line}` : ''}). Who should have met it there?`;
      return true;
    },
  };
}
