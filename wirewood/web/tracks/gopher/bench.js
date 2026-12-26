// The Go bench: runs the learner's program with the small Go in ./go (no Go needed on the computer).
// A step may add:
//   go: { files: { 'notes_test.go': '…' },   other files of the package, shown as tabs (read only)
//         main: 'main.go',                    the editor's file name ('deck_test.go' when the learner writes tests)
//         tests: '…',                         a hidden _test.go file: package main, called after the program ran
//         seed: 3 },                          fixes the scheduler and the order of maps
// run() answers { ok, stage, output, error, line, lines, tests: [{ name, ok, log }], race, left, code }
import { h } from '../../core/ww.js';
import { runGo } from './go/run.js';

/** a gentle second line for the errors beginners meet most */
const KIND = [
  [/declared and not used/, 'Go wants every local variable to be used. Use it, or take the line out.'],
  [/imported and not used/, 'Take the import out, or use the package.'],
  [/^\S+ undefined: |: undefined: /m, 'That name does not exist here. Check the spelling, and that := made it earlier.'],
  [/all goroutines are asleep/, 'Everybody is waiting for somebody else. The line shows who waits for what.'],
  [/nil pointer dereference/, 'A pointer was nil: it pointed at nothing when the program used it.'],
  [/index out of range/, 'A slice of 3 has positions 0, 1 and 2.'],
  [/assignment to entry in nil map/, 'The map was never made. make(map[K]V) or a literal makes one.'],
];
const HIDDEN = 'check_test.go';

export function golang(code, go = {}) {
  const main = go.main || 'main.go', files = { ...(go.files || {}), [main]: code };
  const seed = go.seed ?? Math.floor(Math.random() * 1e6) + 1;
  const visible = Object.keys(files).some(f => f.endsWith('_test.go'));
  const hasMain = Object.entries(files).some(([f, s]) => !f.endsWith('_test.go') && /^func main\(/m.test(s));
  let r = hasMain || !(visible || go.tests) ? runGo(files, { seed }) : { ok: true, output: '', error: '', tests: [], race: null, left: [], lines: [] };
  if (r.ok && (visible || go.tests)) {
    const t = runGo(go.tests ? { ...files, [HIDDEN]: go.tests } : files, { seed, test: true });
    const hidden = t.stage === 'build' && t.file === HIDDEN;
    r = { ...t, output: r.output + (visible ? t.output : ''), run: r.output, race: r.race || t.race, left: r.left, hidden };
    if (hidden) { r.line = null; r.lines = []; r.error = 'calling your code did not compile: ' + t.error.split('\n')[0].replace(/^\S+ /, ''); }
    if (!r.ok && !r.error) r.error = `${r.tests.filter(x => !x.ok).length} of ${r.tests.length} tests failed`;
  } else r.run = r.output;
  if (r.file && r.file !== main) r.line = null;
  r.lines = (r.lines || []).filter(l => !l[2] || l[2] === main).map(l => [l[0], l[1]]);
  const k = r.error && KIND.find(([re]) => re.test(r.error));
  r.why = r.error || '';
  if (k) r.error += '\n' + k[1];
  r.code = code;
  return r;
}

export function goBench() {
  return (el, ww) => {
    const tabs = h('div', { class: 'py-tabs' }), file = h('pre', { class: 'py-file' }), stage = h('div', { class: 'py-stage' }), foot = h('div', { class: 'py-foot' });
    el.replaceChildren(h('div', { class: 'py' }, tabs, file, stage, foot));
    let step = {}, open = null;
    const idle = () => stage.replaceChildren(h('div', { class: 'py-idle' }, h('span', {}, 'tests, races and stuck goroutines report here')));
    const paint = () => {
      const files = (step.go || {}).files || {}, names = Object.keys(files);
      tabs.style.display = names.length ? '' : 'none';
      tabs.replaceChildren(h('span', {}, 'also here'), ...names.map(n => h('button', { class: 'btn ghost small' + (n === open ? ' on' : ''), onclick: () => { open = open === n ? null : n; paint(); } }, n)));
      file.style.display = open ? '' : 'none'; file.textContent = open ? files[open] : '';
    };
    return {
      page: true,
      step(s) { step = s || {}; open = null; paint(); idle(); foot.textContent = ''; },
      async run(code, s) {
        step = s || step;
        const t0 = Date.now(), r = golang(code, step.go);
        const rows = r.tests.map(t => [t.ok, t.name, t.ok ? '' : t.log.split('\n').pop().replace(/^\S+_test\.go:\d+: /, '')]);
        if (r.race) rows.push([false, `data race on ${r.race.name}`, `line ${r.race.line} (${r.race.kind}) and line ${r.race.other} (${r.race.otherKind}), and nothing puts them in order`]);
        for (const g of r.left.slice(0, 5)) rows.push([false, `a goroutine is still waiting: ${g.why}`, g.line ? `line ${g.line}` : '']);
        if (rows.length) stage.replaceChildren(h('div', { class: 'py-tests' }, rows.map(([ok, name, why]) => h('div', { class: ok ? 'ok' : 'no' }, h('i'), h('span', {}, name), why ? h('small', {}, why) : null)))); else idle();
        foot.textContent = `small Go, inside the app  ${((Date.now() - t0) / 1000).toFixed(2)} s`;
        return r;
      },
      stop() {}, destroy() { el.replaceChildren(); },
    };
  };
}
