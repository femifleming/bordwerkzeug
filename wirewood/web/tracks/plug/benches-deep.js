// The bench of plug's second half: what the test host saw. Tests, curves, readings, and the sound to play again.
import { runDeep } from './deep.js';
import { figure } from '../../core/fig.js';

export function deepBench(el, ww) {
  const { h, audio } = ww, body = h('div', {});
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the test host'), body);
  let step = null, handle = null;
  const quiet = () => { handle && handle.stop(); handle = null; };
  const play = r => { quiet(); if (!audio.muted) handle = audio.play(r.samples, r.sr); };
  const idle = () => body.replaceChildren(h('div', { class: 'note-empty' }, 'press ▶ run: your C is compiled together with a small host, and what the host sees lands here'));

  function draw(r) {
    if (r.stage === 'missing') return body.replaceChildren(h('div', { class: 'note-empty' }, r.output));
    if (r.stage === 'compile') return body.replaceChildren(h('div', { class: 'note-empty' }, 'it didn\'t compile yet: the console says where'));
    const kids = [];
    if ((r.tests || []).length) kids.push(h('div', { class: 'plug-tests' }, r.tests.map(t => h('div', { class: t.ok ? 'good' : 'bad' }, h('i', {}, t.ok ? '✓' : '✗'), h('span', {}, t.name)))));
    for (const s of r.san || []) kids.push(h('div', { class: 'plug-tests' }, h('div', { class: 'bad' }, h('i', {}, s.line ? 'line ' + s.line : s.tool), h('span', {}, s.msg))));
    if (r.samples) kids.push(h('button', { class: 'btn ghost small', onclick: () => play(r) }, 'play it again'));
    body.replaceChildren(...kids);
    const groups = {};
    for (const [k, y] of Object.entries(r.plots || {})) { const [g, name] = k.split('/'); (groups[g] = groups[g] || []).push({ name: (name || g).replace(/_/g, ' '), x: y.map((_, i) => i), y, as: 'line' }); }
    for (const [g, series] of Object.entries(groups)) figure(body, { kind: 'plot', title: g.replace(/_/g, ' '), series, xlabel: (step && step.across) || 'sample' });
    const vals = Object.entries(r.notes || {});
    if (vals.length) body.append(h('div', { class: 'plug-vals' }, vals.map(([k, v]) => h('div', {}, h('span', {}, k.replace(/_/g, ' ')), h('b', {}, v.text), ' ' + v.unit))));
  }

  idle();
  return {
    page: true,
    step(s) { step = s; quiet(); idle(); },
    async run(code, s) { step = s || step || {}; const r = await runDeep(ww, code, step); draw(r); if (r.samples) play(r); return r; },
    stop() { quiet(); audio.stopAll(); },
    destroy: quiet,
  };
}
