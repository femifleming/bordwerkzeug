// The two devices of this module, both on the page's own ground (page: true).
//   amp    the learner's code with the simulator at hand: step.fig above, step.draw(result) after a run, a table or printed lines
//   dial   sliders over a model: step.knobs, step.model(values), step.pics(state), step.read(state); a check gets the state
import { h } from '../../core/ww.js';
import { figure, num } from '../../core/fig.js';
import { runAmp, call, near, nice, dialState } from './run.js';

const list = x => (x ? (Array.isArray(x) ? x : [x]) : []);
function pictures(host, figs, still) {
  const on = [];
  for (const f of list(figs)) { const g = typeof f === 'function' ? f(host) : figure(host, f); if (g && g.stop) on.push(g); }
  if (still && host.getAnimations) host.getAnimations({ subtree: true }).forEach(a => a.finish());   // a slider redraws many times a second
  return () => on.forEach(g => g.stop());
}
/** buttons that play one cycle as a tone. Only a press makes sound */
function ears(host, ww, waves) {
  if (!waves || !waves.length) return;
  host.append(h('div', { class: 'amps-ears' }, waves.map(([name, w, hz = 220]) => h('button', { class: 'btn ghost small', onclick: () => {
    const sr = 48000, n = sr * 1.2, m = w.reduce((a, b) => a + b, 0) / w.length, r = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / w.length) || 1;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * hz / sr % 1 * w.length, k = Math.floor(p), a = w[k], b = w[(k + 1) % w.length]; out[i] = (a + (b - a) * (p - k) - m) / r * 0.1 * Math.min(1, i / 960, (n - i) / 960); }
    ww.audio.stopAll(); ww.audio.play(out, sr);
  } }, 'hear ' + name))));
}

export function ampBench(el, ww) {
  const pic = h('div'), out = h('div'); el.replaceChildren(pic, out);
  let step = null, offA = null, offB = null;
  const drop = () => { offA && offA(); offB && offB(); offA = offB = null; };
  function show(r) {
    offB && offB(); offB = null; out.replaceChildren();
    if (r && r.ok && step.draw) { let f = null; try { f = step.draw(r); } catch (e) { f = null; } offB = pictures(out, f); }
    if (r && step.hear) { let w = null; try { w = step.hear(r); } catch (e) { w = null; } ears(out, ww, w); }
    const t = step.table;
    if (t) out.append(h('table', { class: 'amps-table' }, h('tr', {}, h('th', {}, 'call'), h('th', {}, 'yours'), h('th', {}, 'should be')), t.inputs.map(a => {
      const got = r ? call(r, t.fn, ...a) : undefined, want = t.want(...a), ok = typeof want === 'number' ? near(got, want, t.tol) : got === want;
      return h('tr', { class: got === undefined ? '' : ok ? 'ok' : 'off' }, h('td', {}, `${t.fn}(${a.map(nice).join(', ')})`), h('td', {}, got === undefined ? '...' : nice(got)), h('td', {}, nice(want)));
    })));
    if (r && r.prints.length) out.append(h('pre', { class: 'amps-out' }, r.prints.join('\n')));
    else if (!r && !t && step.code !== undefined && !step.fig) out.append(h('p', { class: 'amps-empty' }, 'run your code: what it makes is measured and drawn here'));
  }
  return { page: true,
    step(s) { drop(); step = s || {}; pic.replaceChildren(); offA = pictures(pic, step.fig); show(null); },
    async run(code, s) { step = s || step || {}; const r = runAmp(code, step); show(r); return r; },
    stop() {}, destroy: drop };
}

export function dialBench(el, ww, ctx) {
  const knobs = h('div', { class: 'fig-sliders' }), read = h('div', { class: 'amps-read' }), verdict = h('p', { class: 'amps-verdict', 'aria-live': 'polite' }), out = h('div');
  el.replaceChildren(knobs, read, verdict, out);
  let step = null, now = {}, set = () => {}, off = null;
  const draw = tell => {
    const s = dialState(step, now); off && off(); out.replaceChildren();
    read.replaceChildren(...(step.read ? step.read(s) : []).map(([k, v, bad]) => h('span', { class: bad ? 'bad' : '' }, k + ' ', h('b', {}, v))));
    off = pictures(out, step.pics && step.pics(s), tell); ears(out, ww, step.hear && step.hear(s));
    if (tell && step.check) { const v = step.check(s); verdict.textContent = v === true ? 'yes: that is it' : v; ctx.report(s); }
    return s;
  };
  return { page: true, noRun: true,
    step(s) {
      step = s; now = {}; verdict.textContent = ''; off && off(); off = null; const fs = [];
      if (!s.knobs) { knobs.replaceChildren(); read.replaceChildren(); out.replaceChildren(); off = pictures(out, s.fig); return; }
      knobs.replaceChildren(...s.knobs.map(k => { const b = h('b'), i = h('input', { type: 'range', 'aria-label': k.name, min: k.min, max: k.max, step: k.step || (k.max - k.min) / 100, oninput: e => { now[k.name] = +e.target.value; b.textContent = num(now[k.name]) + ' ' + (k.unit || ''); draw(true); } });
        fs.push(() => { const v = now[k.name] ?? k.value; i.value = v; b.textContent = num(v) + ' ' + (k.unit || ''); }); return h('label', {}, h('span', {}, k.name), i, b); }));
      set = () => fs.forEach(f => f()); set(); draw(false);
    },
    load(v) { now = { ...v }; set(); draw(true); },
    async run(v) { if (v && typeof v === 'object') { now = { ...v }; set(); } return draw(false); },
    stop() {}, destroy() { off && off(); } };
}
