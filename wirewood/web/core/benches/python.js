// The Python bench, shared by every module that teaches with Python: runs the learner's program with the computer's
// own Python 3 and shows what it drew (import show), its tests and its other files.
//
//   benches: { python: pythonBench({ need: [], files: {}, seconds: 10 }) }
//
// A step may add:
//   py: { files: { 'util.py': '…', 'data.csv': '…' },   other files in the folder (shown as tabs, read only)
//         need: ['numpy'],                               packages it can't do without ('numpy', 'torch', 'pandas')
//         main: 'main.py',                               the editor's file name ('test_x.py' with pytest: true)
//         pytest: true | '-v',                           run the tests in test_*.py instead of the program (see the hidden `tests`)
//         tests: { 'test_hidden.py': '…' },              extra test files, run but not shown
//         probe: { mean: 'mean([1, 2, 3])' },            expressions worked out in the program after it ran -> r.values.mean
//         setup: 'import random',                        lines run before the probes
//         stdin: '…', args: ['…'], seconds: 20 },
//   fig:  { kind: 'plot', … } or (el, ww) => stop        a figure to look at before anything has run (see core/fig.js)
//
// run() answers { ok, output, error, line, stdout, stderr, values, errors: { probe: why }, figs: [...], tests: [{ name, ok, why }], passed, failed, missing, version, timedOut }.
import { h, api } from '../ww.js';
import { figure } from '../fig.js';
import { blockwipe } from '../motion.js';

const helpers = {};
const helper = name => helpers[name] || (helpers[name] = fetch(new URL('./py/' + name, import.meta.url)).then(r => r.text()));

/** a gentle second line for the errors beginners meet most */
const KIND = {
  NameError: 'Python doesn\'t know that name yet: check the spelling, and that the line that makes it comes earlier.',
  IndentationError: 'The spaces at the start of a line are part of the language: lines of one block start at the same column.',
  TabError: 'Tabs and spaces are mixed: use four spaces.',
  IndexError: 'That position isn\'t in the list. A list of 3 has positions 0, 1 and 2.',
  KeyError: 'The dictionary has no such key. d.get(key) gives None instead of stopping.',
  ZeroDivisionError: 'Something was divided by zero.',
  ModuleNotFoundError: 'There is no file or package with that name here.',
  RecursionError: 'The function keeps calling itself: it needs a case where it stops.',
};

export function parsePython(r) {
  const figs = [], out = []; let tests = null, probe = {}, err = null;
  for (const l of String(r.stdout || '').split('\n')) {
    const at = l.indexOf('\x1e');
    if (at < 0) { out.push(l); continue; }
    if (at > 0) out.push(l.slice(0, at));
    const body = l.slice(at + 3); let v = null; try { v = JSON.parse(body); } catch (e) { continue; }
    if (l[at + 1] === 'W') figs.push(v); else if (l[at + 1] === 'T') tests = v; else if (l[at + 1] === 'P') probe = v; else if (l[at + 1] === 'E') err = v;
  }
  const values = {}, errors = {};
  for (const [k, v] of Object.entries(probe)) { if (v && typeof v === 'object' && 'v' in v) values[k] = v.v; else errors[k] = v && v.e || String(v); }
  const res = { ok: !!r.ok, stdout: out.join('\n'), stderr: r.stderr || '', figs, values, errors, tests: tests || [], passed: (tests || []).filter(t => t.ok).length, failed: (tests || []).filter(t => t.ok === false).length, version: r.version, timedOut: !!r.timedOut, missing: r.missing };
  res.output = res.stdout.replace(/\n+$/, '');
  if (r.missing) res.error = r.errors;
  else if (r.timedOut) res.error = 'it was still running when its time was up: is there a loop that never ends?';
  else if (err) { res.error = `${err.type}${err.message ? ': ' + err.message : ''}` + (err.line ? ` (line ${err.line})` : '') + (KIND[err.type] ? '\n' + KIND[err.type] : ''); res.errorType = err.type; if (err.line) res.line = err.line; }
  else if (tests && res.failed) { res.ok = false; res.error = `${res.failed} of ${tests.length} tests failed`; }
  else if (!r.ok) res.error = (r.stderr || '').trim().split('\n').slice(-3).join('\n') || r.errors || 'it stopped with an error';
  return res;
}

/** run Python once, outside a bench */
export async function python(code, py = {}) {
  const main = py.main || 'main.py', files = { ...(py.files || {}), ...(py.tests || {}) };
  const own = Object.keys(files);
  files['show.py'] = await helper('show.py'); files['pytest.py'] = await helper('pytest.py');
  if (code != null) files[main] = code;
  let r;
  if (py.pytest) r = await api('py.run', { files, main: 'pytest.py', args: typeof py.pytest === 'string' ? py.pytest.split(' ') : [], need: py.need || [], seconds: py.seconds || 10, stdin: py.stdin || '' });
  else {
    files['_run.py'] = await helper('_run.py');
    files['_run.json'] = JSON.stringify({ main, probe: py.probe || {}, setup: py.setup || '' });
    r = await api('py.run', { files, main: '_run.py', args: py.args || [], need: py.need || [], seconds: py.seconds || 10, stdin: py.stdin || '' });
  }
  return parsePython(r || {});
}

export function pythonBench(base = {}) {
  return (el, ww, ctx) => {
    const tabs = h('div', { class: 'py-tabs' }), file = h('pre', { class: 'py-file' }), stage = h('div', { class: 'py-stage' }), foot = h('div', { class: 'py-foot' });
    el.replaceChildren(h('div', { class: 'py' }, tabs, file, stage, foot));
    let running = [], step = {}, open = null;
    const clear = () => { running.forEach(f => f && f.stop && f.stop()); running = []; stage.replaceChildren(); };
    const draw = fig => {
      if (typeof fig === 'function') { const stop = fig(stage, ww); running.push({ stop: typeof stop === 'function' ? stop : stop && stop.stop }); }
      else if (fig) running.push(figure(stage, fig));
    };
    const opts = () => ({ ...base, ...(step.py || {}), files: { ...(base.files || {}), ...((step.py || {}).files || {}) }, need: [...new Set([...(base.need || []), ...((step.py || {}).need || [])])] });
    const tab = name => { open = open === name ? null : name; paint(); };
    const paint = () => {
      const files = opts().files, names = Object.keys(files);
      tabs.style.display = names.length ? '' : 'none';
      tabs.replaceChildren(h('span', {}, 'also here'), ...names.map(n => h('button', { class: 'btn ghost small' + (n === open ? ' on' : ''), onclick: () => tab(n) }, n)));
      file.style.display = open ? '' : 'none'; file.textContent = open ? files[open] : '';
    };
    const results = r => {
      if (!r.tests.length) return;
      stage.append(h('div', { class: 'py-tests' }, r.tests.map(t => h('div', { class: t.ok ? 'ok' : t.ok === false ? 'no' : 'skip' }, h('i'), h('span', {}, t.name), t.ok === false ? h('small', {}, (t.why || '').split('\n').pop().replace(/^E\s+/, '')) : null))));
    };
    return {
      page: true,
      step(s) { step = s || {}; open = null; paint(); clear(); foot.textContent = ''; draw(step.fig); if (!step.fig) stage.append(h('div', { class: 'py-idle' }, h('span', {}, step.py && step.py.pytest ? 'the tests report here' : 'what your program draws appears here'))); },
      async run(code, s) {
        step = s || step;
        const t0 = Date.now(), r = await python(code, opts());
        if (!el.isConnected) return r;
        const drew = r.figs.length || r.tests.length;
        if (drew) { clear(); results(r); r.figs.slice(0, 24).forEach(draw); blockwipe(stage); }
        foot.textContent = r.version ? `Python ${r.version}  ${((Date.now() - t0) / 1000).toFixed(2)} s` : '';
        return r;
      },
      stop() {}, destroy() { clear(); },
    };
  };
}

/** a bench with no code: only a step's `fig` (a figure, or a function that builds something to play with and may call ctx.report) */
export function figureBench() {
  return (el, ww, ctx) => {
    let stop = null;
    const clear = () => { stop && stop(); stop = null; el.replaceChildren(); };
    return {
      noRun: true, ownsEditor: false, page: true,
      step(s) { clear(); const box = h('div', { class: 'py' }); el.append(box); if (typeof s.fig === 'function') { const f = s.fig(box, ww, ctx); stop = typeof f === 'function' ? f : f && f.stop ? () => f.stop() : null; } else if (s.fig) { const f = figure(box, s.fig); stop = () => f.stop(); } },
      load(v) { ctx._load = v; }, async run(code) { return { ok: true, code }; }, stop() {}, destroy() { clear(); },
    };
  };
}

