// plug's benches.
//   cpp   C++ through clang, sound drawn and played (iron's C bench, in C++)
//   rig   a plug-in recipe: run tries it in a test rig in a second; "build" makes the real
//         VST3 + AU with JUCE (ww.api('plugin.build')), showing the build log as it goes
import { makeCBench } from '../iron/cbench.js';
import { parseRecipe, rigSource, rigLine, fillPlugin } from './examples.js';

export const cppBench = makeCBench({ lang: 'cpp', color: '#ef7d6b' });

// a build keeps going on the Mac if you leave the page: remember it so coming back shows it
let lastBuild = null;           // { job, name, folder, log, done, built }

export function rigBench(el, ww, ctx) {
  const { h, api } = ww;
  const top = h('div'), panel = h('div', { class: 'plug-panel' });
  el.replaceChildren(top, panel);
  const inner = makeCBench({ lang: 'cpp', color: '#ef7d6b', title: 'the test rig: your process code, on a test sound',
    prepare: code => rigSource(code), map: (code, f, l) => (f === 'members' || f === 'process' ? rigLine(code, f, l) : undefined) })(top, ww, ctx);

  const card = h('div', { class: 'plug-card' });
  const log = h('pre', { class: 'plug-log' }, '');
  const status = h('div', { class: 'plug-status' }, '');
  const buildBtn = h('button', { class: 'btn small', onclick: () => build() }, '⚒ build the real plug-in');
  const srcBtn = h('button', { class: 'btn ghost small', onclick: () => showSource() }, 'see the Plugin.cpp it makes');
  const srcBox = h('pre', { class: 'plug-src', style: { display: 'none' } });
  panel.append(h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'the plug-in'), card, h('div', { class: 'knob-row' }, buildBtn, srcBtn), status, log, srcBox);
  let timer = 0, alive = true;

  function showRecipe(r) {
    card.replaceChildren(
      h('div', { class: 'plug-name' }, h('b', {}, r.name), h('span', { class: 'plug-kind' }, r.kind === 'synth' ? 'instrument (VST3 + AU)' : 'effect (VST3 + AU)')),
      h('div', { class: 'plug-knobs' }, r.params.length ? r.params.map(p => h('div', { class: 'plug-knob' }, h('i', { style: { '--a': ((p[4] - p[2]) / (p[3] - p[2]) * 270 - 135) + 'deg' } }), h('span', {}, p[1]), h('small', {}, `${p[2]}…${p[3]}`))) : h('span', { class: 'note-empty' }, 'no knobs: add // param: lines')));
  }
  async function showSource() {
    if (srcBox.style.display !== 'none') { srcBox.style.display = 'none'; return; }
    let tmpl = '';
    try { tmpl = await (await fetch('examples/plugin/Plugin.cpp')).text(); } catch (e) { tmpl = '// could not read examples/plugin/Plugin.cpp'; }
    srcBox.textContent = fillPlugin(tmpl, ctx.code || '');
    srcBox.style.display = '';
  }
  function showBuild(b) {
    log.textContent = b.log || '';
    log.scrollTop = 1e9;
    status.className = 'plug-status' + (b.done ? (b.built ? ' good' : ' bad') : ' busy');
    status.textContent = !b.done ? `building ${b.name}… (the first build compiles JUCE too: a few minutes; after that, seconds)`
      : b.built ? `✓ ${b.name} is built and installed in ~/Library/Audio/Plug-Ins. Rescan in your DAW.` : `✗ the build stopped: the first "error:" in the log is the one to fix`;
    buildBtn.disabled = !b.done;
  }
  function poll() {
    clearInterval(timer);
    timer = setInterval(async () => {
      if (!lastBuild || lastBuild.done) { clearInterval(timer); return; }
      const r = await api('plugin.status', { job: lastBuild.job });
      if (!r.ok) { lastBuild.done = true; lastBuild.log += '\n(the Mac lost track of this build)'; }
      else Object.assign(lastBuild, { log: r.log, done: r.done, built: r.built });
      if (alive) showBuild(lastBuild);
      if (lastBuild.done) { clearInterval(timer); if (lastBuild.built && alive) ww.celebrate(status); }
    }, 1500);
  }
  async function build() {
    const r = parseRecipe(ctx.code || '');
    if (r.problems.length) { status.className = 'plug-status bad'; status.textContent = `line ${r.problems[0][0]}: ${r.problems[0][1]}`; return; }
    const t = await api('tools');
    if (t.ok && !t.juce) { status.className = 'plug-status bad'; status.textContent = 'JUCE isn\'t on this Mac (Wirewood looks in ~/partials/JUCE).'; return; }
    status.className = 'plug-status busy'; status.textContent = 'checking it in the test rig first…';
    const test = await inner.run(ctx.code || '', {});
    if (!test.ok) { status.className = 'plug-status bad'; status.textContent = 'Fix the test rig first (the console says why): the real build would stop at the same place.'; return; }
    const b = await api('plugin.build', { name: r.name, kind: r.kind, process: r.process, members: r.members, params: r.params });
    if (!b.ok) { status.className = 'plug-status bad'; status.textContent = b.error || 'the build didn\'t start'; return; }
    lastBuild = { job: b.job, name: r.name, folder: b.folder, log: '', done: false, built: false };
    showBuild(lastBuild);
    poll();
  }
  if (lastBuild) { showBuild(lastBuild); if (!lastBuild.done) poll(); }

  return {
    step(s) { inner.step(s); setTimeout(() => showRecipe(parseRecipe(ctx.code || (s && s.code) || '')), 0); },
    async run(code, s) {
      const r = parseRecipe(code);
      showRecipe(r);
      if (r.problems.length) return { ok: false, error: r.problems[0][1], line: r.problems[0][0], recipe: r };
      const res = await inner.run(code, s || {});
      return { ...res, recipe: r };
    },
    stop() { inner.stop(); },
    destroy() { alive = false; clearInterval(timer); inner.destroy(); },
  };
}
