// The two devices of this module, both on the page's own ground (page: true).
//   calc   a program's printed lines and its plots over frequency (calc.js), with the step's picture (step.fig) above them
//   lab    sliders over a loudspeaker model (labs.js): step.lab = { model: 'vented' | { knobs, measure }, at: { ... }, knobs: ['vb', ...] }
import { h } from '../../core/ww.js';
import { svg, num, figure } from '../../core/fig.js';
import { hearRow } from '../../core/hear.js';
import { runCalc } from './calc.js';
import { LABS, labState } from './labs.js';

const nice = [1, 2, 5, 10, 20, 50, 100];
/** curves over a logarithmic frequency axis: d = { title, x, series: [{ name, x, y, dash }], yr, limit: { y, name }, marks: [{ x, name }] } */
export function curves(host, d) {
  const Wd = 460, H = d.h || 190, L = 38, R = 10, T = 12, B = 22, S = d.series.map(s => ({ ...s, x: s.x || d.x }));
  const xs = S[0].x, lo = xs[0], hi = xs[xs.length - 1], all = S.flatMap(s => s.y).filter(isFinite);
  let [y0, y1] = d.yr || [Math.min(...all), Math.max(...all)];
  if (!d.yr) { const m = (y1 - y0) * 0.08 || 1; y0 -= y0 >= 0 && y0 < m * 3 ? y0 : m; y1 += m; }
  const px = f => L + Math.log(f / lo) / Math.log(hi / lo) * (Wd - L - R), py = y => H - B - (Math.max(y0, Math.min(y1, y)) - y0) / (y1 - y0) * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${Wd} ${H}`, class: 'fig-plot', role: 'img', 'aria-label': d.title });
  const raw = (y1 - y0) / 5, p = 10 ** Math.floor(Math.log10(raw)), st = /dB/.test(d.title) && raw > 1.5 ? (raw > 6 ? 12 : raw > 3 ? 6 : 3) : nice.find(k => k * p >= raw) * p;
  for (let v = Math.ceil(y0 / st - 1e-9) * st; v <= y1 + st * 1e-6; v += st) g.append(svg('line', { x1: L, x2: Wd - R, y1: py(v), y2: py(v), class: 'fig-grid' }), svg('text', { x: L - 5, y: py(v) + 3, class: 'fig-num end' }, num(+v.toFixed(9))));
  for (let e = 1; e < 1e5; e *= 10) for (let k = 1; k < 10; k++) { const f = e * k; if (f < lo * 0.999 || f > hi * 1.001) continue;
    g.append(svg('line', { x1: px(f), x2: px(f), y1: T, y2: H - B, class: 'fig-grid', opacity: k === 1 ? 1 : 0.5 }));
    if (k === 1 || k === 2 || k === 5) g.append(svg('text', { x: px(f), y: H - 8, class: 'fig-num mid' }, f >= 1000 ? f / 1000 + 'k' : f)); }
  if (d.limit) g.append(svg('line', { x1: L, x2: Wd - R, y1: py(d.limit.y), y2: py(d.limit.y), class: 'fig-mark' }), svg('text', { x: Wd - R, y: py(d.limit.y) - 4, class: 'fig-num hot end' }, d.limit.name));
  for (const m of d.marks || []) if (m.x > lo && m.x < hi) g.append(svg('line', { x1: px(m.x), x2: px(m.x), y1: T, y2: H - B, class: 'fig-mark' }), svg('text', { x: px(m.x) + 4, y: H - B - 5, class: 'fig-num hot' }, m.name));
  S.forEach((s, i) => { const pts = s.y.map((y, k) => isFinite(y) ? `${px(s.x[k]).toFixed(1)} ${py(y).toFixed(1)}` : null).filter(Boolean); if (pts.length) g.append(svg('path', { d: 'M' + pts.join('L'), class: 'fig-line', stroke: `var(--fig-${i % 8})`, 'stroke-dasharray': s.dash ? '4 4' : null })); });
  host.append(h('figure', { class: 'fig' }, h('figcaption', {}, d.title), h('div', { class: 'fig-box' }, g),
    S.some(s => s.name) ? h('div', { class: 'fig-key' }, S.map((s, i) => s.name ? h('span', {}, h('i', { style: { background: `var(--fig-${i % 8})` } }), s.name) : null)) : null));
  const ears = /\bdB\b/.test(d.title) && hearRow(S); if (ears) host.append(ears);
}
/** a step's picture: a function(host), or what core/fig.js draws */
function picture(host, fig) { if (typeof fig === 'function') { const f = fig(host); return f && f.stop ? f : null; } return fig ? figure(host, fig) : null; }

export function calcBench(el) {
  const pic = h('div'), out = h('div'); el.replaceChildren(pic, out);
  let f = null; const drop = () => { f && f.stop(); f = null; };
  return { page: true,
    step(s) { drop(); pic.replaceChildren(); out.replaceChildren(); f = picture(pic, s.fig); if (!s.fig && s.code) out.append(h('p', { class: 'speakers-empty' }, 'what you print stands under your code; what you plot( ) is drawn here')); },
    async run(code, step) { const r = runCalc(code, step); out.replaceChildren(); for (const p of r.plots) curves(out, p); if (!r.plots.length && r.prints.length) out.append(h('pre', { class: 'speakers-out' }, r.output)); return r; },
    stop() {}, destroy: drop };
}

export function labBench(el, ww, ctx) {
  let lab = null, now = {}, check = null, paint = () => {};
  const pic = h('div'), knobs = h('div', { class: 'fig-sliders' }), read = h('div', { class: 'speakers-read' }), verdict = h('p', { class: 'speakers-verdict', 'aria-live': 'polite' }), out = h('div');
  el.replaceChildren(pic, knobs, read, verdict, out);
  const state = () => labState(lab, now);
  const draw = (tell = true) => {
    const s = state(); read.replaceChildren(...s.read.map(([k, v, bad]) => h('span', { class: bad ? 'bad' : '' }, k + ' ', h('b', {}, v)))); out.replaceChildren(); s.curves.forEach(c => curves(out, c));
    if (tell && check) { const v = check(s); verdict.textContent = v === true ? 'yes: that is it' : ''; if (v !== true) verdict.innerHTML = v; ctx.report(s); }
    return s;
  };
  return { page: true, noRun: true,
    step(s) {
      pic.replaceChildren(); verdict.textContent = ''; if (!s.lab) { knobs.replaceChildren(); read.replaceChildren(); out.replaceChildren(); picture(pic, s.fig); return; }
      picture(pic, s.fig); lab = s.lab; now = {}; check = s.check;
      const all = (typeof lab.model === 'string' ? LABS[lab.model] : lab.model).knobs, keys = lab.knobs || Object.keys(all), set = [];
      knobs.replaceChildren(...keys.map(k => { const c = all[k], b = h('b'), log = c.log, to = v => log ? Math.log(v) : v;
        const i = h('input', { type: 'range', 'aria-label': c.name, min: to(c.min), max: to(c.max), step: log ? 0.005 : c.step || 0.1, oninput: e => { now[k] = +(log ? Math.exp(+e.target.value) : +e.target.value).toPrecision(3); b.textContent = `${num(now[k])} ${c.unit}`; draw(); } });
        set.push(() => { const v = now[k] ?? lab.at[k]; i.value = to(v); b.textContent = `${num(v)} ${c.unit}`; });
        return h('label', {}, h('span', {}, c.name), i, b); }));
      paint = () => set.forEach(f => f()); paint(); draw(false);
    },
    load(v) { now = { ...v }; paint(); draw(); },
    async run(v) { if (v && typeof v === 'object') { now = { ...v }; paint(); } return draw(false); },
    stop() {}, destroy() {} };
}
