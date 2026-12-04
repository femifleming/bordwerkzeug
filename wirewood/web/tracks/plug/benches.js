// plug's benches.
//   cpp   C++ through clang, sound drawn and played (iron's C bench, in C++)
//   rig   a plug-in recipe: run tries it in a test rig in a second; "build" makes the real
//         VST3 + AU with JUCE (ww.api('plugin.build')), showing the build log as it goes
//   window  JavaScript about a plug-in's window: layout( ) drawn as rectangles at ten window sizes,
//           health words over a made-up 40 seconds, a status text fitted beside the rec button
import { makeCBench } from '../iron/cbench.js';
import { parseRecipe, rigSource, rigLine, fillPlugin } from './examples.js';
import { runWindow, viewOf, SIZES, measure } from './window.js';

export const cppBench = makeCBench({ lang: 'cpp', color: '#ef7d6b' });

// ------------------------------------------------------------------ window

const INK = { header: '#3a3a3a', footer: '#3a3a3a', left: '#262626', right: '#262626', hud: '#ef7d6b', map: '#7fb2e5', middle: '#1a1a1a', rest: '#1a1a1a' };
const WORD = { ok: '#5f8f5b', recovering: '#f2c46a', damaged: '#ef7d6b', fresh: '#2e2e2e', stale: '#7fb2e5' };

function sizeCanvas(canvas, W, H) {
  const dpr = globalThis.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const x = canvas.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#060606'; x.fillRect(0, 0, W, H);
  return x;
}
const widthOf = canvas => Math.max(300, Math.min(760, ((canvas.parentElement && canvas.parentElement.clientWidth) || 560) - 2));

function drawLayout(canvas, v) {
  const W = widthOf(canvas), s = W / v.vw, H = Math.round(v.vh * s);
  const x = sizeCanvas(canvas, W, H);
  const R = r => [r.x * s, r.y * s, r.w * s, r.h * s];
  const ok = r => r && typeof r === 'object' && ['x', 'y', 'w', 'h'].every(k => typeof r[k] === 'number' && isFinite(r[k]));
  const named = Object.entries(v.rects).filter(([k, r]) => k !== 'cells' && ok(r)).sort((a, b) => (a[0] === 'hud') - (b[0] === 'hud') || b[1].w * b[1].h - a[1].w * a[1].h);
  x.font = '11px Plex, Menlo, monospace'; x.textBaseline = 'top';
  for (const [k, r] of named) {
    const c = INK[k] || '#4a4a4a', [a, b, w, h] = R(r);
    x.globalAlpha = k === 'hud' ? 0.55 : k === 'map' ? 0.18 : 1; x.fillStyle = c; x.fillRect(a, b, w, h); x.globalAlpha = 1;
    x.strokeStyle = k === 'hud' || k === 'map' ? c : '#5a5a5a'; x.lineWidth = 1; x.setLineDash(k === 'middle' || k === 'rest' ? [4, 3] : []);
    x.strokeRect(a + 0.5, b + 0.5, Math.max(0, w - 1), Math.max(0, h - 1)); x.setLineDash([]);
  }
  const cells = Array.isArray(v.rects.cells) ? v.rects.cells.filter(ok) : [];
  if (cells.length) {
    x.strokeStyle = 'rgba(127,178,229,0.55)'; x.lineWidth = 1;
    for (const c of cells) { const [a, b, w, h] = R(c); x.strokeRect(a + 0.5, b + 0.5, Math.max(0, w - 1), Math.max(0, h - 1)); }
    x.fillStyle = 'rgba(127,178,229,0.12)'; for (const c of cells.filter((_, i) => (i + (i >> 4)) % 2)) { const [a, b, w, h] = R(c); x.fillRect(a, b, w, h); }
  }
  // overlaps in red: between named rectangles, and cells under anything but the map
  const hit = (p, q) => { const a = Math.max(p.x, q.x), b = Math.max(p.y, q.y), e = Math.min(p.x + p.w, q.x + q.w), f = Math.min(p.y + p.h, q.y + q.h); return e > a && f > b ? { x: a, y: b, w: e - a, h: f - b } : null; };
  x.fillStyle = 'rgba(239,60,50,0.6)';
  for (let i = 0; i < named.length; i++) for (let j = i + 1; j < named.length; j++) {
    if (['middle', 'rest'].includes(named[i][0]) || ['middle', 'rest'].includes(named[j][0])) continue;
    const o = hit(named[i][1], named[j][1]); if (o) x.fillRect(...R(o));
  }
  for (const c of cells) for (const [k, r] of named) if (!['map', 'middle', 'rest'].includes(k)) { const o = hit(c, r); if (o) x.fillRect(...R(o)); }
  for (const [k, r] of named) {
    const [a, b, w, h] = R(r);
    if (w < 24 || h < 9) continue;
    x.fillStyle = k === 'hud' ? '#ffd9d2' : k === 'map' ? '#b9d6f2' : '#a8a8a8';
    x.font = (h < 22 ? 9 : 11) + 'px Plex, Menlo, monospace';
    x.fillText(k, a + 5, h < 22 ? b + (h - 9) / 2 : b + (k === 'map' && cells.length ? h - 14 : 4), w - 8);
  }
  x.strokeStyle = '#646464'; x.strokeRect(0.5, 0.5, W - 1, H - 1);
}

function drawHealth(canvas, v) {
  const W = widthOf(canvas), left = 96, plotW = W - left - 10, top = 14, plotH = 70, rowH = 30;
  const H = top + plotH + 24 + v.rows.length * (rowH + 8) + 24;
  const x = sizeCanvas(canvas, W, H), n = v.ages.length;
  const X = i => left + (i / n) * plotW, Y = a => top + plotH - Math.min(7, a) / 7 * plotH;
  x.font = '11px Plex, Menlo, monospace'; x.textBaseline = 'middle';
  x.fillStyle = '#949494'; x.fillText('seconds since', 6, top + 22); x.fillText('new weights', 6, top + 36);
  for (const [a, label] of [[1, '1'], [3, '3'], [5, '5']]) {
    x.strokeStyle = '#2e2e2e'; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(left, Y(a)); x.lineTo(left + plotW, Y(a)); x.stroke(); x.setLineDash([]);
    x.fillStyle = '#646464'; x.fillText(label + ' s', left + plotW - 26, Y(a) - 6);
  }
  x.strokeStyle = '#e4e4e4'; x.lineWidth = 1.5; x.beginPath();
  v.ages.forEach((a, i) => (i ? x.lineTo(X(i), Y(a)) : x.moveTo(X(i), Y(a)))); x.stroke(); x.lineWidth = 1;
  let y = top + plotH + 18;
  for (const row of v.rows) {
    x.fillStyle = '#e4e4e4'; x.fillText(row.name, 6, y + rowH / 2 - 6);
    x.fillStyle = '#646464'; x.fillText(row.error ? 'broke' : `${row.changes} changes`, 6, y + rowH / 2 + 8);
    if (row.error) { x.fillStyle = '#ef7d6b'; x.fillText(row.error.slice(0, 60), left, y + rowH / 2); }
    else row.words.forEach((w, i) => { x.fillStyle = WORD[w] || '#ff00ff'; x.fillRect(X(i), y, plotW / n + 0.6, rowH); });
    y += rowH + 8;
  }
  x.fillStyle = '#949494'; let lx = left;
  for (const [w, c] of Object.entries(WORD)) { x.fillStyle = c; x.fillRect(lx, y + 4, 10, 10); x.fillStyle = '#949494'; x.fillText(w, lx + 14, y + 9); lx += 30 + w.length * 7; }
  for (let s = 0; s <= 40; s += 10) { x.fillStyle = '#646464'; x.fillText(s + ' s', X(s * 4) - (s === 40 ? 26 : 6), top + plotH + 8); }
}

function drawFit(canvas, v) {
  const W = widthOf(canvas), H = 26 + v.rows.length * 44;
  const x = sizeCanvas(canvas, W, H);
  x.textBaseline = 'middle';
  v.rows.forEach((row, i) => {
    const y = 14 + i * 44, bx = 70, recX = bx + row.width + 8, tooWide = measure(row.text) > row.width;
    x.font = '11px Plex, Menlo, monospace'; x.fillStyle = '#949494'; x.fillText(`room ${row.width}`, 6, y + 12);
    x.strokeStyle = '#3a3a3a'; x.setLineDash([3, 3]); x.strokeRect(bx + 0.5, y + 0.5, row.width, 24); x.setLineDash([]);
    x.font = '10px Menlo, monospace'; x.fillStyle = tooWide ? '#ef7d6b' : '#e4e4e4';
    if (row.text) x.fillText(row.text, bx + 4, y + 12);
    else { x.fillStyle = row.error ? '#ef7d6b' : '#646464'; x.fillText(row.error ? 'broke: ' + row.error : 'nothing fits: nothing drawn', recX + 56, y + 12); }
    x.fillStyle = tooWide ? 'rgba(239,60,50,0.7)' : '#262626'; x.fillRect(recX, y, 46, 24);
    x.fillStyle = '#ef7d6b'; x.beginPath(); x.arc(recX + 11, y + 12, 4, 0, 7); x.fill();
    x.fillStyle = '#e4e4e4'; x.fillText('rec', recX + 19, y + 12);
  });
}

export function windowBench(el, ww, ctx) {
  const { h } = ww;
  const canvas = h('canvas', { class: 'plug-win' });
  const sizes = h('div', { class: 'plug-sizes' });
  const note = h('div', { class: 'plug-probs' });
  const title = h('div', { class: 'panel-title' }, 'the window');
  el.replaceChildren(title, sizes, canvas, note);
  let last = null, size = [1280, 800];
  const draw = () => {
    const v = viewOf(last, size);
    sizes.style.display = v && v.kind === 'layout' ? '' : 'none';
    for (const b of sizes.children) b.classList.toggle('on', b.dataset.s === size.join('×'));
    if (!v) { sizeCanvas(canvas, widthOf(canvas), 120); note.replaceChildren(h('span', { class: 'note-empty' }, last && !last.ok ? 'fix the red line, then run again' : 'run to see it drawn')); return; }
    if (v.kind === 'layout') {
      title.textContent = `the window at ${size[0]}×${size[1]} (laid out on a ${v.vw}×${v.vh} canvas)`;
      drawLayout(canvas, v);
      note.replaceChildren(v.error ? h('div', { class: 'bad' }, 'layout broke: ' + v.error)
        : v.problems.length ? h('div', { class: 'bad' }, ...v.problems.slice(0, 5).map(p => h('div', {}, '✗ ' + p)), v.problems.length > 5 ? h('div', {}, `…and ${v.problems.length - 5} more`) : null)
          : h('div', { class: 'good' }, '✓ nothing overlaps, everything is inside the window'));
    } else if (v.kind === 'health') {
      title.textContent = 'the footer word, over 40 made-up seconds';
      drawHealth(canvas, v);
      note.replaceChildren(h('div', { class: 'note-empty' }, 'each band is one word a quarter second; fewer changes is calmer'));
    } else {
      title.textContent = 'the header status, beside the rec button';
      drawFit(canvas, v);
      note.replaceChildren(h('div', { class: 'note-empty' }, 'the dashed box is the room left; red means it runs into rec'));
    }
  };
  for (const [w, hh] of SIZES) sizes.append(h('button', { class: 'btn ghost small', 'data-s': `${w}×${hh}`, onclick: () => { size = [w, hh]; draw(); } }, `${w}×${hh}`));
  return {
    step() { last = null; size = [1280, 800]; title.textContent = 'the window'; draw(); },
    async run(code, s) {
      last = await runWindow(code, s || {});
      draw();
      return last;
    },
    stop() {}, destroy() {},
  };
}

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
      h('div', { class: 'plug-knobs' }, r.params.length ? r.params.map(p => h('div', { class: 'plug-knob' }, h('i', { style: { '--a': ((p[4] - p[2]) / (p[3] - p[2]) * 270 - 135) + 'deg', '--v': (p[4] - p[2]) / (p[3] - p[2]) } }), h('span', {}, p[1]), h('small', {}, `${p[2]}…${p[3]}`))) : h('span', { class: 'note-empty' }, 'no knobs: add // param: lines')));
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
