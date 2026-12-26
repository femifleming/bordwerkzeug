// ship's benches: what you see on the right. The work happens in run.js (no DOM); these draw it.
//   git     a pretend Terminal + repository: the commit graph, your folder, and GitHub
//   yaml    a workflow checker: which jobs run on which machines, on a push, a tag, a pull request
//   ci      CMake read by three systems, then a pretend CI run with real-looking logs
//   flaky   your test, run five times on three pretend machines
//   js      JavaScript with sha256( ) and a release's files
//   cask    a Homebrew cask held up against a GitHub release
//   device  a Kindle's KUAL menu, a screen saver's Info.plist, a Fire tablet over adb
import { runGit, startWorld, runYaml, runCi, runTests, runJs, runCask, runDevice, RELEASES } from './run.js';
import { graph, headTree, ignored, short } from './git.js';
import { EVENTS } from './yaml.js';
import { OSES, mb, formatsOn } from './cmake.js';
import { MACHINES, JITTER } from './flaky.js';
import { kualRows, WAKECLOCK, DRIFT, tablet } from './devices.js';
import { ARTIFACTS } from './cask.js';

import { runBox, runInno, startBox, listing, WIN_BUILD } from './box.js';
import { runPipeline } from './pipeline.js';

const LANE = ['#a8c4b8', '#f2c46a', '#7fb2e5', '#e59ac0', '#c8a2f0', '#8fd18a'];

// ------------------------------------------------------------------ git

function drawGraph(canvas, w) {
  const g = graph(w), lanes = Math.max(1, ...g.map(c => c.lane + 1));
  const W = Math.max(320, Math.min(900, ((canvas.parentElement && canvas.parentElement.clientWidth) || 590) - 32)), top = 28 + 20 * Math.max(1, ...g.map(c => c.labels.length)), H = Math.max(140, top + 30 + lanes * 48);
  const dpr = globalThis.devicePixelRatio || 1;
  canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const x = canvas.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#060606'; x.fillRect(0, 0, W, H);
  if (!g.length) {
    x.fillStyle = '#646464'; x.font = '13px Plex, Menlo, monospace';
    x.fillText(w.repo ? 'no commits yet: git add, then git commit -m "..."' : 'not a repository yet: git init', 20, H / 2);
    return;
  }
  const dx = Math.min(120, (W - 90) / Math.max(1, g.length - 1)), pos = {};
  g.forEach(c => { pos[c.id] = [44 + c.x * dx, top + c.lane * 48]; });
  x.lineWidth = 2.5;
  for (const c of g) for (const p of c.parents) if (pos[p]) {
    const [x1, y1] = pos[p], [x2, y2] = pos[c.id];
    x.strokeStyle = LANE[(y1 === y2 ? c.lane : Math.max(c.lane, g.find(q => q.id === p).lane)) % LANE.length];
    x.beginPath(); x.moveTo(x1, y1);
    if (y1 === y2) x.lineTo(x2, y2); else x.bezierCurveTo(x1 + dx * 0.6, y1, x2 - dx * 0.6, y2, x2, y2);
    x.stroke();
  }
  x.font = '12px Plex, Menlo, monospace'; x.textBaseline = 'middle';
  for (const c of g) {
    const [cx, cy] = pos[c.id], col = LANE[c.lane % LANE.length];
    x.beginPath(); x.arc(cx, cy, 9, 0, Math.PI * 2);
    if (c.web) { x.fillStyle = '#060606'; x.fill(); x.strokeStyle = col; x.lineWidth = 2.5; x.stroke(); }
    else { x.fillStyle = col; x.fill(); }
    x.fillStyle = '#828282'; x.fillText(c.short, cx - 24, cy + 21);
    // labels above the dot, stacked
    let ly = cy - 22;
    for (const l of c.labels.slice().reverse()) {
      const tag = l.startsWith('tag: '), remote = l.includes('/'), text = tag ? '⌂ ' + l.slice(5) : l.replace('HEAD -> ', '● ');
      const tw = x.measureText(text).width + 10;
      x.fillStyle = tag ? '#f2c46a' : remote ? '#2b3a46' : l.startsWith('HEAD') ? '#e4e4e4' : '#313131';
      x.fillRect(cx - tw / 2, ly - 9, tw, 18);
      x.fillStyle = tag || l.startsWith('HEAD') ? '#0a0a0a' : remote ? '#9fc6ea' : '#e4e4e4';
      x.fillText(text, cx - tw / 2 + 5, ly);
      ly -= 20;
    }
  }
  // the newest commit's message, small, at the bottom
  const last = g[g.length - 1];
  x.fillStyle = '#949494'; x.fillText(`newest: ${last.short} "${last.msg.slice(0, Math.floor(W / 9))}"`, 12, H - 12);
}

function folderView(h, w) {
  const head = headTree(w), rows = [];
  const paths = [...new Set([...Object.keys(w.files), ...Object.keys(w.index), ...Object.keys(head)])].sort();
  for (const p of paths) {
    let st, cls;
    if (w.files[p] == null) { st = 'deleted'; cls = 'del'; }
    else if (w.index[p] == null) { if (ignored(w, p)) { st = 'ignored'; cls = 'ign'; } else { st = 'untracked'; cls = 'new'; } }
    else if (w.unmerged.has(p)) { st = 'conflict'; cls = 'del'; }
    else if (w.files[p] !== w.index[p]) { st = 'changed'; cls = 'mod'; }
    else if (w.index[p] !== head[p]) { st = 'staged'; cls = 'stg'; }
    else { st = 'saved'; cls = 'ok'; }
    rows.push(h('div', { class: 'ship-file ship-' + cls }, h('span', {}, p), h('i', {}, st)));
  }
  return rows.length ? rows : [h('div', { class: 'note-empty' }, 'empty folder')];
}

function githubView(h, w) {
  const repos = Object.values(w.github.repos);
  if (!repos.length) return [h('div', { class: 'note-empty' }, 'nothing on GitHub yet')];
  return repos.map(r => h('div', { class: 'ship-gh' },
    h('div', { class: 'ship-gh-name' }, h('b', {}, r.name), h('span', { class: 'ship-vis ship-' + r.visibility }, r.visibility)),
    h('div', { class: 'ship-gh-row' }, 'branches: ', Object.entries(r.branches).map(([b, id]) => `${b} @ ${short(id)}`).join(', ') || '—'),
    h('div', { class: 'ship-gh-row' }, 'tags: ', Object.keys(r.tags).join(', ') || '—'),
    ...r.releases.slice().reverse().map(rel => h('div', { class: 'ship-rel' },
      h('div', {}, h('b', {}, rel.title), rel.latest ? h('span', { class: 'ship-latest' }, 'Latest') : null, h('small', {}, ' ' + rel.tag)),
      ...rel.assets.map(a => h('div', { class: 'ship-asset' }, '⬇ ' + a.name, h('small', {}, ` ${a.size} B`)))))));
}

export function gitBench(el, ww, ctx) {
  const { h } = ww;
  const canvas = h('canvas', { class: 'ship-graph' });
  const folder = h('div', { class: 'ship-list' }), hub = h('div', { class: 'ship-list' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'commits'), canvas,
    h('div', { class: 'ship-two' }, h('div', {}, h('div', { class: 'panel-title' }, 'your folder'), folder), h('div', {}, h('div', { class: 'panel-title' }, 'github.com'), hub)));
  let step = {};
  const draw = w => { drawGraph(canvas, w); folder.replaceChildren(...folderView(h, w)); hub.replaceChildren(...githubView(h, w)); };
  return {
    step(s) { step = s || {}; try { draw(startWorld(step)); } catch (e) { folder.textContent = String(e.message); } },
    async run(code, s) { if (s) step = s; const r = runGit(code, step); draw(r.w); return r; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ yaml

export function yamlBench(el, ww, ctx) {
  const { h } = ww;
  let which = 'push', last = null;
  const tabs = h('div', { class: 'ship-tabs' });
  const board = h('div', { class: 'ship-board' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'when this happens on GitHub'), tabs, board);
  function drawTabs() {
    tabs.replaceChildren(...Object.entries(EVENTS).map(([k, ev]) => h('button', { class: 'ship-tab' + (k === which ? ' on' : ''), onclick: () => { which = k; drawTabs(); draw(); } }, ev.label)));
  }
  function draw() {
    if (!last) { board.replaceChildren(h('div', { class: 'note-empty' }, 'run the workflow to see its jobs')); return; }
    if (!last.ok) { board.replaceChildren(h('div', { class: 'ship-bad' }, 'GitHub would refuse this file:'), ...(last.errors || []).map(([l, m]) => h('div', { class: 'ship-err' }, h('b', {}, 'line ' + l), ' ' + m))); return; }
    const s = last.runs[which];
    if (!s.triggered) { board.replaceChildren(h('div', { class: 'ship-skip' }, 'nothing starts: ' + s.why)); return; }
    const cards = s.jobs.map(j => h('div', { class: 'ship-job' + (j.ran ? '' : ' off') },
      h('div', { class: 'ship-job-head' }, h('b', {}, j.name), h('span', { class: 'ship-os ship-' + j.os }, j.os)),
      j.ran ? h('div', { class: 'ship-steps' }, j.steps.map(st => h('div', { class: 'ship-step' + (st.ran ? '' : ' off') }, (st.ran ? '● ' : '○ ') + st.name))) : h('div', { class: 'ship-skip' }, j.reason)));
    const extra = [];
    if (s.artifacts.length) extra.push(h('div', { class: 'ship-arts' }, h('div', { class: 'panel-title' }, 'artifacts'), s.artifacts.map(a => h('span', { class: 'ship-chip' }, '⬇ ' + a.name))));
    if (s.release) extra.push(h('div', { class: 'ship-arts' }, h('div', { class: 'panel-title' }, 'release'), h('span', { class: 'ship-chip gold' }, `${s.release.tag}${s.checksums ? ' + SHA256SUMS' : ''}`)));
    board.replaceChildren(h('div', { class: 'ship-why' }, '▶ ' + s.why), h('div', { class: 'ship-jobs' }, cards), ...extra);
  }
  drawTabs(); draw();
  return {
    step(s) { if (s && s.event) { which = s.event; drawTabs(); } last = null; draw(); },
    async run(code) { last = runYaml(code); draw(); return last; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ ci (CMake on three systems)

function logView(h, text) {
  return text.split('\n').filter(l => l !== '##[endgroup]').map(l => {
    if (l.startsWith('##[group]')) return h('div', { class: 'ship-log-run' }, '▾ ' + l.slice(9));
    if (l.startsWith('##[error]')) return h('div', { class: 'ship-log-err' }, 'Error: ' + l.slice(9));
    const bad = /error|FAILED|Exception|Not Run|tests failed|Exit code|SegFault/i.test(l) && !/0 tests failed/.test(l);
    return h('div', { class: bad ? 'ship-log-bad' : /Passed|100% tests passed/.test(l) ? 'ship-log-ok' : '' }, l || ' ');
  });
}

export function ciBench(el, ww, ctx) {
  const { h } = ww;
  let pick = null, last = null;
  const cols = h('div', { class: 'ship-oses' }), log = h('div', { class: 'ship-log' }), title = h('div', { class: 'panel-title' }, 'log');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'one CMakeLists.txt, three machines'), cols, title, log);
  function draw() {
    if (!last) { cols.replaceChildren(...OSES.map(o => h('div', { class: 'ship-oscol' }, h('div', { class: 'ship-osname' }, h('i', { class: 'ship-lamp' }), o), h('div', { class: 'note-empty' }, 'not run yet')))); log.replaceChildren(); return; }
    const runs = last.runs;
    if (!pick || !runs[pick]) pick = OSES.find(o => !runs[o].green) || 'macOS';
    cols.replaceChildren(...OSES.map(o => {
      const r = runs[o], t = r.config ? Object.values(r.config.targets) : [];
      return h('div', { class: 'ship-oscol' + (o === pick ? ' on' : ''), onclick: () => { pick = o; draw(); } },
        h('div', { class: 'ship-osname' }, h('i', { class: 'ship-lamp ' + (r.green ? 'good' : 'bad') }), o),
        h('div', { class: 'ship-stage' }, r.green ? 'built and tested' : r.stage + ' failed'),
        ...t.filter(x => x.kind === 'plugin').map(x => h('div', { class: 'ship-small' }, 'formats: ' + (formatsOn(x, o).join(' ') || '—'))),
        ...r.outputs.map(f => h('div', { class: 'ship-out' }, f)),
        ...r.tests.map(x => h('div', { class: 'ship-small ' + (x.pass ? 'ok' : 'bad') }, `${x.pass ? '✓' : '✗'} ${x.name}` + (x.need && !x.pass ? ` (needs ${mb(x.need)} of stack, has ${mb(x.have)})` : ''))));
    }));
    title.textContent = `log: ${pick}`;
    log.replaceChildren(...logView(h, runs[pick].log));
    log.scrollTop = 1e9;
  }
  draw();
  return {
    step() { last = null; pick = null; draw(); },
    async run(code, s) { last = runCi(code, s || {}); pick = null; draw(); return last; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ flaky tests

export function flakyBench(el, ww, ctx) {
  const { h } = ww;
  const grid = h('div', { class: 'ship-grid' }), note = h('div', { class: 'ship-small' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your test, 5 runs on each machine'), grid, note);
  function draw(r) {
    const head = h('div', { class: 'ship-grow head' }, h('span', {}, ''), ...JITTER.map(j => h('span', {}, j === 1 ? 'normal' : j < 1 ? 'quiet' : j > 2 ? 'very busy' : 'busy')));
    grid.replaceChildren(head, ...OSES.map(os => h('div', { class: 'ship-grow' }, h('span', { class: 'ship-osn' }, os),
      ...JITTER.map((j, k) => { const x = r && r.grid ? r.grid[os][k] : null; return h('span', { class: 'ship-dot ' + (!x ? '' : x.pass ? 'good' : 'bad'), title: x ? (x.error || 'passed') : '' }, x ? `${Math.round(x.ms)} ms` : ''); }))));
    if (!r) note.textContent = `How slow each machine is (the radio takes this long to connect on a normal day): ${Object.entries(MACHINES).map(([o, m]) => `${o} ${m.radio} ms`).join(', ')}.`;
    else if (!r.ok) note.textContent = '✗ ' + r.error;
    else note.textContent = r.green ? `all ${r.runs} green; total time on the pretend clock ${Math.round(r.ms)} ms` : `${r.passes} of ${r.runs} green` + (r.flaky ? ': flaky (the same code passes and fails)' : '');
  }
  draw(null);
  return { step() { draw(null); }, async run(code) { const r = await runTests(code); draw(r); return r; }, stop() {}, destroy() {} };
}

// ------------------------------------------------------------------ js with sha256

function releaseCard(h, rel, opts = {}) {
  return h('div', { class: 'ship-relcard' },
    h('div', { class: 'ship-gh-name' }, h('b', {}, `${rel.repo}`), h('span', { class: 'ship-latest' }, 'Latest'), h('small', {}, ' ' + rel.tag)),
    ...rel.assets.map(a => h('div', { class: 'ship-asset' }, h('div', {}, '⬇ ' + a.name, h('small', {}, ` ${a.size} bytes`)),
      opts.contents ? h('div', { class: 'ship-tree' }, a.contents.map(c => h('div', { style: { paddingLeft: (c.split('/').length - (c.endsWith('/') ? 2 : 1)) * 12 + 'px' } }, c.replace(/\/$/, '').split('/').pop() + (c.endsWith('/') ? '/' : '')))) : null)));
}
function fingerprint(h, hex) {
  const cells = [];
  for (let i = 0; i < 64; i++) { const v = parseInt(hex[i], 16); cells.push(h('i', { style: { background: `hsl(${v * 22} 45% ${22 + v * 3}%)` } })); }
  return h('div', { class: 'ship-print' }, cells);
}

export function jsBench(el, ww, ctx) {
  const { h } = ww;
  const card = h('div'), out = h('div', { class: 'ship-hashes' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the release on GitHub'), card, h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'fingerprints'), out);
  let step = {};
  const drawCard = () => card.replaceChildren(releaseCard(h, RELEASES[step.release || 'glimmer']));
  drawCard();
  return {
    step(s) { step = s || {}; drawCard(); out.replaceChildren(h('div', { class: 'note-empty' }, 'print(await sha256(...)) to see one')); },
    async run(code, s) {
      if (s) step = s;
      drawCard();
      const r = await runJs(code, step);
      out.replaceChildren(...(r.hashes.length ? r.hashes.slice(-4).map(x => h('div', { class: 'ship-hash' }, fingerprint(h, x), h('code', {}, x.replace(/(.{16})/g, '$1 ').trim()))) : [h('div', { class: 'note-empty' }, 'no sha256 yet')]));
      return r;
    },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ cask

export function caskBench(el, ww, ctx) {
  const { h } = ww;
  const card = h('div'), out = h('div', { class: 'ship-log' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the release your cask downloads'), card, h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'brew install --cask'), out);
  let step = {};
  const drawCard = () => card.replaceChildren(releaseCard(h, RELEASES[step.release || 'glimmer'], { contents: true }));
  drawCard();
  return {
    step(s) { step = s || {}; drawCard(); out.replaceChildren(h('div', { class: 'note-empty' }, 'run the cask to try installing it')); },
    async run(code, s) {
      if (s) step = s;
      drawCard();
      const r = runCask(code, step);
      if (r.ok) out.replaceChildren(...r.check.install.split('\n').map(l => h('div', { class: /successfully/.test(l) ? 'ship-log-ok' : l.startsWith('==>') ? 'ship-log-run' : '' }, l)));
      else out.replaceChildren(...(r.lines || [[r.line, r.error]]).map(([l, m]) => h('div', { class: 'ship-err' }, h('b', {}, 'line ' + l), ' ' + m)));
      return r;
    },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ devices

export function deviceBench(el, ww, ctx) {
  const { h } = ww;
  let step = {};
  const box = h('div');
  el.replaceChildren(box);
  const kindle = rows => h('div', { class: 'ship-kindle' }, h('div', { class: 'ship-eink' },
    h('div', { class: 'ship-kual-top' }, 'KUAL', h('small', {}, 'Kindle Unified Application Launcher')),
    ...(rows && rows.length ? rows.map(r => h('div', { class: 'ship-kual-row', style: { paddingLeft: 10 + r.depth * 18 + 'px' } }, (r.sub ? '▸ ' : '') + r.name)) : [h('div', { class: 'ship-kual-row dim' }, '(no extensions yet)')]),
    h('div', { class: 'ship-kual-foot' }, `/mnt/us/${WAKECLOCK.folder}/`)), h('div', { class: 'ship-kindle-btn' }));
  const saver = (p) => h('div', { class: 'ship-saver' },
    h('div', { class: 'ship-tree big' }, [DRIFT.bundle + '/', ...DRIFT.files].map((f, k) => h('div', { style: { paddingLeft: (k ? f.split('/').length * 14 : 0) + 'px' } }, (k ? f.split('/').pop() : f) + (f.endsWith('Contents/MacOS') ? '/' : '')))),
    h('div', { class: 'ship-tile' }, h('div', { class: 'ship-tile-img' }, p ? '' : '?'), h('div', {}, p ? `${p.CFBundleName || '?'} ${p.CFBundleShortVersionString || ''}` : 'Drift'), h('small', {}, p ? p.CFBundleIdentifier || '' : 'not loaded yet')));
  const fire = (t, r) => {
    const app = t.packages[t.foreground];
    const screen = !t.awake ? h('div', { class: 'ship-screen off' }, 'screen off') :
      t.foreground === 'com.femi.uniqlo' ? h('div', { class: 'ship-screen uq' }, h('b', {}, 'UNIQLOCK'), h('div', { class: 'ship-uq-clock' }, '10:42'), h('small', {}, 'PM')) :
        h('div', { class: 'ship-screen' }, h('div', {}, app ? app.label || t.foreground : t.foreground));
    const set = Object.entries(t.settings).flatMap(([ns, kv]) => Object.entries(kv).map(([k, v]) => h('div', {}, `${ns}/${k} = ${v}`)));
    return h('div', { class: 'ship-fire-wrap' },
      h('div', { class: 'ship-fire' }, screen),
      h('div', { class: 'ship-small' }, `${t.model} · ${t.os} · API ${t.api}`),
      h('div', { class: 'ship-two' },
        h('div', {}, h('div', { class: 'panel-title' }, 'apps'), ...Object.entries(t.packages).map(([p, x]) => h('div', { class: 'ship-small' + (p === 'com.femi.uniqlo' ? ' hi' : '') }, `${p}${x.version ? ' ' + x.version : ''}${p === 'com.femi.uniqlo' ? ` (signed: ${x.sig})` : ''}`))),
        h('div', {}, h('div', { class: 'panel-title' }, 'settings + /sdcard'), ...set.map(e => { e.className = 'ship-small'; return e; }), ...Object.keys(t.files).filter(f => f.length > 8).map(f => h('div', { class: 'ship-small' }, f)))));
  };
  function draw(r) {
    const k = step.device || 'kual';
    if (k === 'kual') box.replaceChildren(h('div', { class: 'panel-title' }, 'a jailbroken Kindle (KT2), KUAL open'), kindle(r && r.rows));
    else if (k === 'saver') box.replaceChildren(h('div', { class: 'panel-title' }, 'the bundle, and System Settings → Screen Saver'), saver(r && r.ok ? r.saver.plist : null));
    else box.replaceChildren(h('div', { class: 'panel-title' }, 'a Kindle Fire HD 7 on a USB cable (pretend)'), fire(r && r.tablet ? r.tablet : tablet(), r));
  }
  draw(null);
  return {
    step(s) { step = s || {}; draw(null); },
    async run(code, s) { if (s) step = s; const r = runDevice(code, step); draw(r); return r; },
    stop() {}, destroy() {},
  };
}

export { ARTIFACTS };

// ------------------------------------------------------------------ releasing: a folder and its signatures, an installer, a whole pipeline

const logLine = h => l => h('div', { class: /^\s*(✗|error|ERROR|.*rror:)/.test(l) ? 'ship-err' : /^\s*(✓|🎉)|accepted|Accepted|worked!|Successful/.test(l) ? 'ship-log-ok' : /^(\$|—|==>)/.test(l) ? 'ship-log-run' : '' }, l || ' ');
function releaseBench(run, top) {
  return (el, ww) => {
    const { h } = ww, card = h('div'), out = h('div', { class: 'ship-log' });
    el.replaceChildren(card, h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'what it said'), out);
    let step = {};
    const show = r => { card.replaceChildren(...[].concat(top(h, step, r))); out.replaceChildren(...(r ? ((r.output || '') + (r.error ? '\n✗ ' + r.error : '')).trim().split('\n').map(logLine(h)) : [h('div', { class: 'note-empty' }, 'nothing has run yet')])); };
    return { step(s) { step = s || {}; show(null); }, async run(code, s) { if (s) step = s; const r = run(code, step); show(r); return r; }, stop() {}, destroy() {} };
  };
}
const treeView = (h, S) => h('div', { class: 'ship-tree' }, listing(S).map(r => h('div', { style: { paddingLeft: r.depth * 14 + 'px' } }, r.name + (r.dir ? '/' : ''))));
export const boxBench = releaseBench(runBox, (h, step, r) => [h('div', { class: 'panel-title' }, (step.box || {}).kind === 'linux' ? 'a Linux build machine' : 'your Mac'), treeView(h, r && r.S || startBox(step.box || {})),
  r && r.friend ? h('div', { class: 'ship-small hi', style: { marginTop: '10px' } }, 'the friend sees: ' + r.friend.dialog.split('\n')[0]) : null].filter(Boolean));
export const innoBench = releaseBench(runInno, (h, step, r) => [h('div', { class: 'panel-title' }, 'what the Windows build left behind'), h('div', { class: 'ship-tree' }, WIN_BUILD.map(f => h('div', {}, f)))]);
export const pipeBench = releaseBench((code, step) => runPipeline(code, step.pipe || {}), (h, step, r) => r && r.runs
  ? Object.entries(r.runs).map(([k, x]) => h('div', { style: { marginBottom: '10px' } }, h('div', { class: 'panel-title' }, `${r.events[k].label} · ${x.triggered ? x.minutes + ' min' : 'not started'}`),
    ...x.jobs.map(j => h('div', {}, h('div', { class: !j.ran ? 'ship-small' : j.ok ? 'ship-log-ok' : 'ship-err' }, `${!j.ran ? '○' : j.ok ? '✓' : '✗'} ${j.name} ${j.ran ? j.minutes + ' min' : j.reason}`),
      ...j.steps.filter(s => s.ran && !s.ok).map(s => h('pre', { class: 'ship-small', style: { whiteSpace: 'pre-wrap' } }, s.log.slice(-6).join('\n')))))))
  : h('div', { class: 'panel-title' }, 'a push, a tag and a pull request will arrive'));
