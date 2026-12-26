// The one bench of this module. A step with `pic` shows a moving picture with sliders (pics.js) and reports its state;
// a step with `code` runs your JavaScript (run.js) and draws what it plotted.
import { h } from '../../core/ww.js';
import { figure, svg, COLORS } from '../../core/fig.js';
import { motion } from '../../core/motion.js';
import { hearRow } from '../../core/hear.js';
import { runAir } from './run.js';
import { PICS, cells } from './pics.js';

const canvas = () => h('canvas', { class: 'acoustics-canvas', width: 1600, height: 940 });
function loop(draw) {
  let raf = 0, last = 0, on = true; const t0 = performance.now();
  const go = now => { if (!on) return; if (now - last > 30) { last = now; draw((now - t0) / 1000); } raf = requestAnimationFrame(go); };
  draw(globalThis.WIREWOOD_SHOT ? 0.4 : 0); if (motion()) raf = requestAnimationFrame(go);
  return () => { on = false; cancelAnimationFrame(raf); };
}
export function picture(host, name, start, report = () => {}) {
  const P = PICS[name], v = { ...Object.fromEntries(P.controls.map(c => [c.name, c.value])), ...start }, c = canvas(), g = c.getContext('2d'), mem = {}, say = h('div', { class: 'acoustics-read' }), rows = [];
  g.scale(2, 2);
  const paint = t => { g.fillStyle = '#0d0d0c'; g.fillRect(0, 0, 800, 470); P.draw(g, 800, 470, v, t, mem); };
  const read = () => { say.textContent = P.read(P.state(v)); if (!motion()) paint(0.4); };
  host.append(c, say, h('div', { class: 'acoustics-knobs' }, P.controls.map(k => { const b = h('b', {}, String(v[k.name])), i = h('input', { type: 'range', min: k.min, max: k.max, step: k.step, value: v[k.name], 'aria-label': k.name, oninput: e => { v[k.name] = +e.target.value; b.textContent = e.target.value; read(); report(P.state(v)); } }); rows.push([k.name, i, b]); return h('label', {}, h('span', {}, k.name), i, b); })));
  const stop = loop(paint); read();
  return { stop, state: () => P.state(v), set(p) { Object.assign(v, p); for (const [n, i, b] of rows) { i.value = v[n]; b.textContent = String(v[n]); } read(); report(P.state(v)); } };
}
function polar(host, f) {
  const at = (d, dB) => { const r = 92 * Math.max(0, 1 + dB / 30), a = d * Math.PI / 180; return `${(110 + Math.sin(a) * r).toFixed(1)} ${(110 - Math.cos(a) * r).toFixed(1)}`; }, ring = q => 'M' + Array.from({ length: 73 }, (_, i) => at(i * 5, q)).join('L');
  const top = Math.max(...f.series.flatMap(s => s.dB));
  host.append(h('figure', { class: 'fig' }, h('figcaption', {}, 'polar plot: the edge is the loudest, each ring is 6 dB less'), svg('svg', { viewBox: '0 0 220 220', class: 'acoustics-polar', role: 'img' }, [0, -6, -12, -18, -24].map(q => svg('path', { d: ring(q), class: 'fig-grid', fill: 'none' })), svg('path', { d: `M${at(0, 0)}L${at(180, 0)}M${at(90, 0)}L${at(270, 0)}`, class: 'fig-axis' }),
    f.series.map((s, i) => svg('path', { d: 'M' + s.deg.map((d, k) => at(d, s.dB[k] - top)).join('L'), fill: 'none', class: 'fig-line', stroke: COLORS[i % 8] })), svg('text', { x: 110, y: 12, class: 'fig-num mid' }, 'front')),
  h('div', { class: 'fig-key' }, f.series.map((s, i) => s.name ? h('span', {}, h('i', { style: { background: COLORS[i % 8] } }), s.name) : null))));
}
function map(host, f) {
  const c = h('canvas', { class: 'acoustics-canvas', width: 800, height: Math.round(800 * f.rows.length / f.rows[0].length) }), all = f.rows.flat().filter(Number.isFinite), lo = Math.min(...all), hi = Math.max(...all), two = lo < 0 && hi > 0;
  cells(c.getContext('2d'), f.rows[0].length, f.rows.length, (i, j) => two ? f.rows[j][i] / Math.max(hi, -lo) : (f.rows[j][i] - lo) / (hi - lo || 1), 0, 0, c.width, c.height);
  host.append(h('figure', { class: 'fig' }, f.title ? h('figcaption', {}, f.title) : null, c, h('div', { class: 'acoustics-read' }, two ? 'orange above zero, blue below' : `dark is ${lo.toFixed(1)}, bright orange is ${hi.toFixed(1)}`)));
}
function plan(host, f) {
  const [w, d] = f.room, k = 440 / w, P = p => [10 + p[0] * k, 14 + p[1] * k];
  host.append(h('figure', { class: 'fig' }, h('figcaption', {}, `from above: ${w} by ${d} m`), svg('svg', { viewBox: `0 0 460 ${d * k + 28}`, class: 'fig-graph', role: 'img' }, svg('rect', { x: 10, y: 14, width: 440, height: d * k, class: 'acoustics-room' }),
    f.lines.map(l => svg('path', { d: 'M' + l.map(p => P(p).join(' ')).join('L'), class: 'fig-edge' })), f.points.map(p => { const [x, y] = P(p); return [svg('rect', { x: x - 5, y: y - 5, width: 10, height: 10, class: 'acoustics-spot' }), svg('text', { x: x > 380 ? x - 9 : x + 9, y: y + 4, class: 'fig-num' + (x > 380 ? ' end' : '') }, p[2] || '')]; }))));
}
function movie(host, f) {
  const n = f.series.length, W = f.series[0].W, H = Math.round(f.series[0].p.length / W), c = h('canvas', { class: 'acoustics-canvas', width: 800, height: Math.round(800 * H / W) }), g = c.getContext('2d');
  host.append(h('figure', { class: 'fig' }, h('figcaption', {}, `${n} pictures of the grid`), c)); let i = 0;
  return loop(() => { const s = f.series[globalThis.WIREWOOD_SHOT ? Math.floor(n / 2) : i]; i = (i + 1) % n; let top = 1e-9; for (const v of s.p) top = Math.max(top, Math.min(1e6, Math.abs(v))); cells(g, W, H, (x, y) => Math.sign(s.p[y * W + x]) * Math.sqrt(Math.abs(s.p[y * W + x]) / top), 0, 0, c.width, c.height); });
}
const DRAW = { polar, map, plan, movie };

export function airBench(el, ww, ctx) {
  const pic = h('div', {}), out = h('div', { class: 'acoustics-out' }); let live = null, stops = [];
  el.replaceChildren(pic, out);
  const clear = () => { stops.forEach(f => f && f()); stops = []; out.replaceChildren(); };
  const drop = () => { live && live.stop(); live = null; pic.replaceChildren(); };
  return {
    page: true,
    step(s) { clear(); drop(); if (s.pic) live = picture(pic, s.pic, s.start, ctx.report); else out.append(h('div', { class: 'acoustics-empty' }, s.code ? 'run it: numbers go to the console, pictures come here' : '')); },
    load(v) { live && live.set(v); },
    async run(code) {
      if (live) { if (code && typeof code === 'object') live.set(code); return live.state(); }
      const r = runAir(code); clear();
      for (const f of r.figs.slice(0, 8)) { if (f.kind === 'plot') { if (f.series.length) { const q = figure(out, f); stops.push(() => q.stop());
        const ears = f.xlabel === 'Hz' && /^(dB|size)$/.test(f.ylabel) && hearRow(f.series.map(s => ({ ...s, y: f.ylabel === 'dB' ? s.y : s.y.map(v => 20 * Math.log10(Math.max(1e-4, Math.abs(v)))) }))); if (ears) out.append(ears); } } else stops.push(DRAW[f.kind](out, f)); }
      return r;
    },
    stop() {}, destroy() { clear(); drop(); },
  };
}
