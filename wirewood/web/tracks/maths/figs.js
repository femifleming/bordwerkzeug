// The figures you play with. play('name', { start }) is a step's `fig` on the 'play' bench: it draws, reports its state
// (math.js: STATES) when something moves, and can be set from outside ("show me", and the self-test).
import { h } from '../../core/ww.js';
import { svg, num, sliders } from '../../core/fig.js';
import { figureBench } from '../../core/benches/python.js';
import * as M from './math.js';

/** the shared figure bench, plus: a step's solution (a state) is put into the figure, and run() answers with its state */
export function playBench() {
  return (el, ww, ctx) => {
    let live = null; const base = figureBench()(el, ww, ctx);
    return { ...base,
      step(s) { live = null; base.step({ ...s, fig: typeof s.fig === 'function' ? (box, w, c) => (live = s.fig(box, w, c)) : s.fig }); },
      load(v) { live && live.set && live.set(v); },
      async run(v) { if (live && live.set) { if (v && typeof v === 'object') live.set(v); return live.state(); } return { ok: true }; } };
  };
}

export function play(name, { start } = {}) {
  const from = { ...START[name], ...(start || {}) };
  const fig = (host, ww, ctx) => {
    const v = structuredClone(from), state = () => M.STATES[name](v);
    const change = p => { Object.assign(v, p); ui.paint(); ctx.report(state()); };
    const ui = DRAW[name](host, v, change, ww);
    ui.paint();
    return { stop() { ui.stop && ui.stop(); }, state, set(p) { Object.assign(v, structuredClone(p)); ui.sync && ui.sync(); ui.paint(); ctx.report(state()); } };
  };
  fig.start = from; fig.state = p => M.STATES[name]({ ...structuredClone(from), ...p });
  return fig;
}

// ---- a square paper with arrows on it
function plane(host, { r = 4, w = 460, tall = 400, tick = true } = {}) {
  const k = Math.min(w, tall) / 2 / r, X = x => w / 2 + x * k, Y = y => tall / 2 - y * k, rx = w / 2 / k, ry = tall / 2 / k;
  const paper = svg('g'), ink = svg('g'), grips = svg('g');
  const el = svg('svg', { viewBox: `0 0 ${w} ${tall}`, class: 'maths-plane', role: 'img' }, paper, ink, grips);
  for (let i = -Math.floor(rx); i <= rx; i++) paper.append(svg('line', { x1: X(i), x2: X(i), y1: 0, y2: tall, class: i ? 'fig-grid' : 'fig-axis' }));
  for (let i = -Math.floor(ry); i <= ry; i++) paper.append(svg('line', { x1: 0, x2: w, y1: Y(i), y2: Y(i), class: i ? 'fig-grid' : 'fig-axis' }));
  if (tick) for (const i of [1, 2, 3]) if (i < r) paper.append(svg('text', { x: X(i) - 3, y: Y(0) + 13 }, i), svg('text', { x: X(0) - 12, y: Y(i) + 4 }, i));
  host.append(el);
  const P = {
    el, X, Y, rx, ry, k, ink,
    clear() { ink.replaceChildren(); },
    line(a, b, o = {}) { ink.append(svg('line', { x1: X(a[0]), y1: Y(a[1]), x2: X(b[0]), y2: Y(b[1]), stroke: o.color || 'var(--faint)', 'stroke-width': o.width || 1.4, 'stroke-dasharray': o.dash ? '4 4' : null })); },
    box(p, o = {}) { const s = o.size || 7; ink.append(svg('rect', { x: X(p[0]) - s / 2, y: Y(p[1]) - s / 2, width: s, height: s, fill: o.open ? 'none' : o.color || 'var(--text)', stroke: o.open ? o.color || 'var(--orange)' : 'none', 'stroke-width': 2, opacity: o.opacity || 1 })); },
    // a label stays on the paper, also when what it names points off it
    text(p, t, o = {}) { ink.append(svg('text', { x: Math.max(2, Math.min(w - 8 * String(t).length, X(p[0]) + (o.dx ?? 8))), y: Math.max(14, Math.min(tall - 6, Y(p[1]) + (o.dy ?? -7))), class: o.hot ? 'maths-hot' : '', style: o.color ? `fill:${o.color}` : null }, t)); },
    path(pts, o = {}) { if (pts.length) ink.append(svg('path', { d: 'M' + pts.map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('L') + (o.close ? 'Z' : ''), fill: o.fill || 'none', 'fill-opacity': o.fade || 0.25, stroke: o.color || 'var(--faint)', 'stroke-width': o.width || 1.4, 'stroke-dasharray': o.dash ? '4 4' : null })); },
    arrow(a, b, o = {}) { P.line(a, b, { width: 2.4, ...o }); P.box(b, { color: o.color, size: 8 }); if (o.name) P.text(b, o.name, { color: o.color }); },
    /** a square you can drag (or move with the arrow keys): get() is where it is, set(p) moves it, in steps of `snap` */
    grip(get, set, { name = '', color = 'var(--orange)', snap = 0.1 } = {}) {
      const q = v => Math.round(Math.round(v / snap) * snap * 1e6) / 1e6, lim = p => [Math.max(-rx, Math.min(rx, p[0])), Math.max(-ry, Math.min(ry, p[1]))];
      const at = e => { const b = el.getBoundingClientRect(), s = w / b.width; return lim([((e.clientX - b.left) * s - w / 2) / k, (tall / 2 - (e.clientY - b.top) * s) / k]).map(q); };
      const g = svg('g', { class: 'maths-grip', tabindex: 0, role: 'slider', 'aria-label': name || 'a point to drag' }, svg('rect', { class: 'maths-halo', x: -17, y: -17, width: 34, height: 34 }), svg('rect', { x: -6.5, y: -6.5, width: 13, height: 13, fill: color }));
      let held = false;
      g.addEventListener('pointerdown', e => { held = true; g.setPointerCapture(e.pointerId); e.preventDefault(); g.focus(); });
      g.addEventListener('pointermove', e => { if (held) set(at(e)); });
      for (const t of ['pointerup', 'pointercancel']) g.addEventListener(t, () => { held = false; });
      g.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); const p = get(); set(lim([p[0] + d[0] * snap, p[1] + d[1] * snap]).map(q)); });
      grips.append(g);
      const put = () => { const p = get(); g.setAttribute('transform', `translate(${X(p[0])} ${Y(p[1])})`); g.setAttribute('aria-valuetext', p.map(x => num(x)).join(', ')); };
      put(); return put;
    },
  };
  return P;
}
/** a line of numbers over a figure: put({ name: value }), names that start with ! are the ones to watch */
function readout(host) {
  const el = h('div', { class: 'maths-read' }); host.append(el);
  return o => el.replaceChildren(...Object.entries(o).map(([k, v]) => h('span', { class: k[0] === '!' ? 'hot' : '' }, k.replace('!', '') + ' ', h('b', {}, typeof v === 'number' ? num(M.round(v, 3)) : Array.isArray(v) ? '[' + v.map(x => num(M.round(x))).join(', ') + ']' : v))));
}
const note = (host, text) => host.append(h('div', { class: 'maths-say' }, text));
/** the shared sliders, with a way to set them from outside and no line that redraws itself while you drag */
function slid(host, v, change, controls, draw, put) {
  const box = h('div', {}); let quiet = true, s = null;
  const still = () => box.getAnimations && box.getAnimations({ subtree: true }).forEach(a => a.finish());
  host.append(box);
  s = sliders(box, controls.map(c => ({ ...c, value: v[c.name] })), now => { Object.assign(v, now); return draw(now); });
  box.addEventListener('input', () => { still(); if (!quiet) change({ ...s.values }); });
  quiet = false;
  return { paint() { put && put(); }, stop() { s.stop(); },
    sync() { quiet = true; const want = { ...v }; [...box.querySelectorAll('input[type=range]')].forEach((e, i) => { e.value = want[controls[i].name]; e.dispatchEvent(new Event('input', { bubbles: true })); }); Object.assign(v, want); quiet = false; } };
}
const O = 'var(--orange)', B = 'var(--blue)', T = 'var(--text)', D = 'var(--dim)', Z = [0, 0];
const ring = (i, j, n = 72) => M.range(0, M.TAU, n).map(t => M.move(i, j, [Math.cos(t), Math.sin(t)]));
const PLAN = [[0, 0], [1.5, 0], [1.5, 0.6], [0.6, 0.6], [0.6, 1.2], [0, 1.2]];          // a small L shaped room

const START = {
  line: { a: 1, b: 0 }, circle: { angle: 0.3 }, sum: { a: [2, 0.5], b: [1, -1.5] }, shadow: { a: [2, 2], b: [3, 0.5] },
  grid: { i: [1, 0], j: [0, 1] }, hold: { angle: 1.9 }, pluck: { at: 0.2 }, tangent: { x: 0.2, h: 1.6 }, bowl: { p: [-2.2, 2.4] },
  bars: { bars: 3 }, walk: { rate: 0.02 }, alarm: { 'how common': 0.02, 'heard when there': 0.95, 'false alarms': 0.2 },
  bell: { middle: 0, spread: 1.4 }, cloud: { 'across': 1, 'up': 1.4, 'together': 0.3 }, coin: { p: 0.2 },
  power: { 'difference': 0.3, 'per group': 20 }, bits: { w: [4, 3, 2, 1] },
};

const DRAW = {
  line: (host, v, change) => slid(host, v, change, [{ name: 'a', min: -2, max: 2, step: 0.1 }, { name: 'b', min: -4, max: 4, step: 0.1 }],
    n => ({ kind: 'plot', title: 'y = a x + b', xr: [-4, 4], yr: [-4, 4], xlabel: 'x', ylabel: 'y', series: [{ name: 'yours', x: [-4, 4], y: [-4 * n.a + n.b, 4 * n.a + n.b] }, { name: 'lay it on this one', x: [-4, 4], y: [4, 0], dash: true }] })),
  circle(host, v, change) {
    const put = readout(host), p = plane(host, { r: 1.6, tick: false });
    const at = () => [Math.cos(v.angle), Math.sin(v.angle)];
    const g = p.grip(at, q => { let a = Math.atan2(q[1], q[0]); if (a < 0) a += M.TAU; change({ angle: a }); }, { name: 'the point on the circle', snap: 0.01 });
    return { paint() { p.clear(); const q = at(); p.path(ring([1, 0], [0, 1])); p.line(Z, [1, 0], { color: T, width: 2.4 }); p.line(Z, q, { color: T, width: 2.4 });
      p.path(M.range(0, v.angle, 60).map(t => [Math.cos(t), Math.sin(t)]), { color: O, width: 4 });
      p.line(q, [q[0], 0], { color: B, dash: true }); p.text([q[0], q[1] / 2], 'sin', { color: B }); p.text([0.5, 0], 'radius 1', { dy: 16, dx: -26 });
      put({ '!arc': v.angle, degrees: v.angle * 360 / M.TAU, 'of a turn': v.angle / M.TAU, sin: q[1], cos: q[0] }); g(); } };
  },
  sum(host, v, change) {
    const put = readout(host), p = plane(host), goal = [1, 3];
    const gs = [p.grip(() => v.a, a => change({ a }), { name: 'arrow a', color: B }), p.grip(() => v.b, b => change({ b }), { name: 'arrow b', color: T })];
    return { paint() { p.clear(); const s = M.add(v.a, v.b); p.box(goal, { open: true, size: 20 }); p.line(v.a, s, { color: T, dash: true }); p.line(v.b, s, { color: B, dash: true });
      p.arrow(Z, v.a, { color: B, name: 'a' }); p.arrow(Z, v.b, { color: T, name: 'b' }); p.arrow(Z, s, { color: O, name: 'a + b' }); put({ a: v.a, b: v.b, '!a + b': s }); gs.forEach(g => g()); } };
  },
  shadow(host, v, change) {
    const put = readout(host), p = plane(host);
    const gs = [p.grip(() => v.a, a => change({ a }), { name: 'arrow a' }), p.grip(() => v.b, b => change({ b }), { name: 'arrow b', color: T })];
    return { paint() { p.clear(); const s = M.STATES.shadow(v), k = s.dot / (s.lb ** 2 || 1), foot = M.scale(k, v.b);
      if (s.lb) p.line(M.scale(-9 / s.lb, v.b), M.scale(9 / s.lb, v.b), { dash: true }); p.line(v.a, foot, { dash: true, color: O }); p.arrow(Z, v.b, { color: T, name: 'b' }); p.arrow(Z, v.a, { color: O, name: 'a' });
      p.line(Z, foot, { color: B, width: 5 }); put({ a: v.a, b: v.b, '!a · b': s.dot, angle: num(M.round(s.angle, 1)) + '°', shadow: s.lb ? s.dot / s.lb : 0 }); gs.forEach(g => g()); } };
  },
  grid(host, v, change) {
    const put = readout(host), p = plane(host);
    const gs = [p.grip(() => v.i, i => change({ i }), { name: 'where the arrow i lands', color: O }), p.grip(() => v.j, j => change({ j }), { name: 'where the arrow j lands', color: B })];
    return { paint() { p.clear(); const s = M.STATES.grid(v), m = q => M.move(v.i, v.j, q);
      for (let n = -6; n <= 6; n++) { p.line(m([n, -6]), m([n, 6]), { color: 'rgba(127,178,229,.28)', width: 1 }); p.line(m([-6, n]), m([6, n]), { color: 'rgba(242,167,29,.28)', width: 1 }); }
      p.path([[0, 0], [1, 0], [1, 1], [0, 1]].map(m), { close: true, fill: O, color: 'none' }); p.path(PLAN.map(m), { close: true, color: T, width: 2 }); p.path(ring(v.i, v.j), { color: D });
      p.arrow(Z, v.i, { color: O, name: 'i' }); p.arrow(Z, v.j, { color: B, name: 'j' });
      put({ matrix: `[[${num(v.i[0])}, ${num(v.j[0])}], [${num(v.i[1])}, ${num(v.j[1])}]]`, '!area (det)': s.det, 'longest reach': s.s[0], 'shortest reach': s.s[1] }); gs.forEach(g => g()); } };
  },
  hold(host, v, change) {
    const put = readout(host), p = plane(host, { r: 2.4 });
    const g = p.grip(() => [Math.cos(v.angle), Math.sin(v.angle)], q => { if (M.len(q) > 0.05) change({ angle: (Math.atan2(q[1], q[0]) + M.TAU) % M.TAU }); }, { name: 'the arrow v', color: T, snap: 0.01 });
    return { paint() { p.clear(); const s = M.STATES.hold(v); p.path(ring([1, 0], [0, 1])); p.path(ring(M.EIG[0], M.EIG[1]), { dash: true }); p.arrow(Z, s.q, { color: O, name: 'A v' }); p.arrow(Z, s.p, { color: T, name: 'v' });
      put({ v: s.p, 'A v': s.q, '!turned by': num(M.round(s.off, 1)) + '°', 'length of A v': M.len(s.q) }); g(); } };
  },
  pluck(host, v, change, ww) {
    const F0 = 110, pic = h('div', {});
    const ui = slid(host, v, change, [{ name: 'at', min: 0.05, max: 0.95, step: 0.01 }], n => ({ kind: 'plot', title: 'how loud each mode is', yr: [0, 1], xnames: M.pluck(0.5).map((_, i) => i + 1), xlabel: 'mode', series: [{ as: 'bars', y: M.pluck(n.at).map(Math.abs) }] }));
    host.append(h('div', { class: 'maths-row' }, h('button', { class: 'btn small', onclick: () => { M.pluck(v.at).forEach((a, k) => ww.audio.tone(F0 * (k + 1), 1.6 / Math.sqrt(k + 1), { type: 'sine', gain: 0.35 * Math.abs(a) })); } }, 'hear it')), pic);
    const draw = () => { const W = 460, H = 90, X = x => 10 + x * (W - 20), y = 70, s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'maths-plane' }, svg('line', { x1: X(0), x2: X(1), y1: y, y2: y, class: 'fig-axis' }), svg('path', { d: `M${X(0)} ${y}L${X(v.at)} 18L${X(1)} ${y}`, fill: 'none', stroke: O, 'stroke-width': 2 }), ...[1, 2].map(k => svg('rect', { x: X(k / 3) - 2, y: y - 2, width: 4, height: 4, fill: T })), svg('text', { x: X(1 / 3) - 10, y: y + 16 }, '1/3'), svg('text', { x: X(2 / 3) - 10, y: y + 16 }, '2/3'), svg('rect', { x: X(v.at) - 5, y: 13, width: 10, height: 10, fill: O })); pic.replaceChildren(s); };
    return { ...ui, paint: draw };
  },
  tangent: (host, v, change) => { const put = readout(host); return slid(host, v, change, [{ name: 'x', min: -3, max: 3, step: 0.01 }, { name: 'h', min: 0.01, max: 2, step: 0.01 }], n => {
    const s = M.STATES.tangent(n), y = M.HILL(n.x), xs = M.range(-4, 4, 120), L = t => y + s.slope * (t - n.x), cut = Y => n.x + (Y - y) / (s.slope || 1e-9), ends = [Math.max(-4, Math.min(cut(-3.2), cut(3.2))), Math.min(4, Math.max(cut(-3.2), cut(3.2)))];
    return { kind: 'plot', title: 'a hill, and the line through two of its points', xr: [-4, 4], yr: [-3.2, 3.2], h: 280, series: [{ x: xs, y: xs.map(M.HILL), color: '#e9e5dc', name: 'f(x)' }, { x: ends, y: ends.map(L), dash: true, color: '#f2a71d', name: 'the line through both' }, { as: 'dots', x: [n.x, n.x + n.h], y: [y, M.HILL(n.x + n.h)], color: '#f2a71d' }] };
  }, () => put({ '!slope': M.STATES.tangent(v).slope, rise: M.HILL(v.x + v.h) - M.HILL(v.x), run: v.h })); },
  bowl(host, v, change) {
    const put = readout(host), p = plane(host), { v: dirs } = M.svd2(M.BOWL.H[0], M.BOWL.H[1]);
    const g = p.grip(() => v.p, q => change({ p: q }), { name: 'where you stand', color: T });
    return { paint() { p.clear(); for (const lev of [0.1, 0.5, 1.5, 3, 5, 8, 12, 17, 23]) p.path(M.range(0, M.TAU, 80).map(t => { const d = M.add(M.scale(Math.cos(t), dirs[0]), M.scale(Math.sin(t), dirs[1])), q = 0.5 * (M.dot(M.BOWL.H[0], d) * d[0] + M.dot(M.BOWL.H[1], d) * d[1]); return M.add(M.BOWL.at, M.scale(Math.sqrt(lev / q), d)); }), { close: true, color: `rgba(233,229,220,${(0.5 - lev / 60).toFixed(2)})` });
      const s = M.STATES.bowl(v); p.arrow(v.p, M.add(v.p, M.scale(0.25, s.slope)), { color: O, name: 'uphill' }); put({ 'you are at': v.p, 'height f': s.f, '!gradient': s.slope }); g(); } };
  },
  bars: (host, v, change) => { const put = readout(host); return slid(host, v, change, [{ name: 'bars', min: 1, max: 40, step: 1 }], n => { const w = Math.PI / n.bars, x = [], y = []; for (let k = 0; k < n.bars; k++) { const t = Math.sin((k + 0.5) * w); x.push(k * w, k * w, (k + 1) * w, (k + 1) * w); y.push(0, t, t, 0); } const xs = M.range(0, Math.PI, 90); return { kind: 'plot', title: 'sin(x) from 0 to π, filled with bars', xr: [0, Math.PI], yr: [0, 1.1], series: [{ x, y, name: 'bars' }, { x: xs, y: xs.map(Math.sin), name: 'sin(x)' }] }; }, () => { const s = M.STATES.bars(v); put({ '!area of the bars': num(M.round(s.area, 4)), 'the true area': 2, 'off by': num(M.round(s.off, 4)) }); }); },
  walk: (host, v, change) => { const put = readout(host); return slid(host, v, change, [{ name: 'rate', min: 0.02, max: 1.1, step: 0.01 }], n => { const xs = M.range(-5, 5, 80), p = M.walk(n.rate).filter(x => Math.abs(x) <= 5); return { kind: 'plot', title: '20 steps down f(x) = x²', xr: [-5, 5], yr: [-1, 25], h: 260, series: [{ x: xs, y: xs.map(x => x * x), color: '#8e8982', name: 'f(x)' }, { x: p, y: p.map(x => x * x), color: '#f2a71d', dash: true, name: 'the walk' }, { as: 'dots', x: p, y: p.map(x => x * x), color: '#f2a71d' }] }; }, () => { const s = M.STATES.walk(v); put({ start: -4, 'after 1 step': s.path[1], '!after 20': Math.abs(s.end) > 1e4 ? 'far off the page' : s.end }); }); },
  alarm(host, v, change) {
    const put = readout(host), pic = h('div', {}), names = ['how common', 'heard when there', 'false alarms'];
    const box = h('div', { class: 'fig-sliders' }), ins = names.map(n => { const b = h('b', {}, num(v[n])), i = h('input', { type: 'range', min: n === 'heard when there' ? 0.5 : 0.001, max: n === 'heard when there' ? 1 : n === 'how common' ? 0.1 : 0.3, step: 0.001, value: v[n], oninput: () => { b.textContent = i.value; change({ [n]: +i.value }); } }); box.append(h('label', {}, h('span', {}, n), i, b)); return [n, i, b]; });
    host.append(box, pic); note(host, 'Every clip is somewhere in the square. The thin strip on the left holds the clips with the bird in them. Filled parts are the clips where the detector went off: orange rightly, blue wrongly.');
    return { sync() { ins.forEach(([n, i, b]) => { i.value = v[n]; b.textContent = num(v[n]); }); }, paint() {
      const s = M.STATES.alarm(v), W = 460, H = 250, x = W * s['how common'], hit = H * s['heard when there'], al = H * s['false alarms'];
      pic.replaceChildren(svg('svg', { viewBox: `0 0 ${W} ${H + 2}`, class: 'maths-plane' }, svg('rect', { x: 0.5, y: 0.5, width: W - 1, height: H, fill: 'var(--field-c)', stroke: 'var(--faint)' }), svg('rect', { x: 0, y: H - hit, width: x, height: hit, fill: O }), svg('rect', { x: x + 1, y: H - al, width: W - x - 1, height: al, fill: B }), svg('line', { x1: x, x2: x, y1: 0, y2: H, stroke: T })));
      put({ 'rightly heard': s['how common'] * s['heard when there'], 'wrongly heard': (1 - s['how common']) * s['false alarms'], '!when it goes off, the bird is there': num(M.round(100 * s.right, 1)) + '%' }); } };
  },
  bell: (host, v, change) => { const w = 0.25, x = M.range(-1.875, 4.875, 27), y = x.map(c => M.BELLDATA.filter(d => d >= c - w / 2 && d < c + w / 2).length / M.BELLDATA.length / w); return slid(host, v, change, [{ name: 'middle', min: -1, max: 4, step: 0.05 }, { name: 'spread', min: 0.2, max: 2, step: 0.05 }], n => { const xs = M.range(-2, 5, 140); return { kind: 'plot', title: '400 measured hammer strikes, and your bell', xr: [-2, 5], yr: [0, 0.8], series: [{ as: 'bars', x, y, color: '#716c66', name: 'strikes' }, { x: xs, y: xs.map(t => M.bell(t, n.middle, n.spread)), color: '#f2a71d', name: 'yours' }] }; }); },
  cloud(host, v, change) {
    const pic = h('div', {}), names = [['across', 0.2, 2.5], ['up', 0.2, 2.5], ['together', -0.95, 0.95]], box = h('div', { class: 'fig-sliders' });
    const ins = names.map(([n, lo, hi]) => { const b = h('b', {}, num(v[n])), i = h('input', { type: 'range', min: lo, max: hi, step: 0.05, value: v[n], oninput: () => { b.textContent = i.value; change({ [n]: +i.value }); } }); box.append(h('label', {}, h('span', {}, n), i, b)); return [n, i, b]; });
    host.append(box, pic); const p = plane(pic, { r: 4 });
    return { sync() { ins.forEach(([n, i, b]) => { i.value = v[n]; b.textContent = num(v[n]); }); }, paint() { p.clear(); for (const q of M.CLOUD) p.box(q, { size: 4, color: T, opacity: 0.65 }); const r = v.together, i = [v.across, r * v.up], j = [0, Math.sqrt(1 - r * r) * v.up]; for (const k of [1, 2]) p.path(ring(M.scale(k, i), M.scale(k, j)), { color: O, width: 2, dash: k === 2 }); } };
  },
  coin: (host, v, change) => { const put = readout(host); return slid(host, v, change, [{ name: 'p', min: 0.01, max: 0.99, step: 0.01 }], n => { const xs = M.range(0.02, 0.98, 96); return { kind: 'plot', title: 'log of the chance of 7 heads and 3 tails', xr: [0, 1], yr: [-30, 0], xlabel: 'p', series: [{ x: xs, y: xs.map(M.coin), color: '#e9e5dc' }, { as: 'dots', x: [n.p], y: [M.coin(n.p)], color: '#f2a71d' }], marks: [{ x: n.p }] }; }, () => put({ 'chance of exactly these throws': Math.exp(M.coin(v.p)).toExponential(2), '!its log': M.coin(v.p) })); },
  power: (host, v, change) => { const put = readout(host); return slid(host, v, change, [{ name: 'difference', min: 0.1, max: 1, step: 0.05 }, { name: 'per group', min: 5, max: 1000, step: 5 }], n => { const c = n['difference'] * Math.sqrt(n['per group'] / 2), xs = M.range(-4, 8, 160); return { kind: 'plot', title: 'the measured difference, counted in standard errors', xr: [-4, 8], yr: [0, 0.45], series: [{ x: xs, y: xs.map(t => M.bell(t)), color: '#8e8982', name: 'if there were no difference' }, { x: xs, y: xs.map(t => M.bell(t, c)), color: '#f2a71d', name: 'if there is this one' }], marks: [{ x: 1.96, name: 'called real from here' }] }; }, () => { const s = M.STATES.power(v); put({ '!power': num(M.round(100 * s.power, 1)) + '%', 'missed anyway': num(M.round(100 - 100 * s.power, 1)) + '%' }); }); },
  bits(host, v, change) {
    const put = readout(host), W = 460, H = 220, names = ['kick', 'snare', 'hat', 'rest'], el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'maths-plane' }), ink = svg('g'), grips = svg('g'); el.append(ink, grips); host.append(el);
    note(host, 'Drag the top of a bar (or use the up and down keys). The four are always rescaled so that they add up to 1.');
    const top = 180, hi = 150, bw = 80, X = k => 20 + k * 110, Y = w => top - w / 8 * hi;
    const gs = names.map((name, k) => { const g = svg('g', { class: 'maths-grip', tabindex: 0, role: 'slider', 'aria-label': name }, svg('rect', { class: 'maths-halo', x: -4, y: -16, width: bw + 8, height: 32 }), svg('rect', { y: -4, width: bw, height: 8, fill: O })); let held = false;
      const put1 = w => { const n = v.w.slice(); n[k] = Math.max(0, Math.min(8, Math.round(w * 4) / 4)); if (n.some(x => x > 0)) change({ w: n }); };
      g.addEventListener('pointerdown', e => { held = true; g.setPointerCapture(e.pointerId); e.preventDefault(); g.focus(); }); g.addEventListener('pointermove', e => { if (!held) return; const b = el.getBoundingClientRect(); put1((top - (e.clientY - b.top) * W / b.width) / hi * 8); });
      for (const t of ['pointerup', 'pointercancel']) g.addEventListener(t, () => { held = false; }); g.addEventListener('keydown', e => { const d = { ArrowUp: 0.25, ArrowDown: -0.25 }[e.key]; if (d) { e.preventDefault(); put1(v.w[k] + d); } }); grips.append(g); return g; });
    return { paint() { const s = M.STATES.bits(v); ink.replaceChildren(svg('line', { x1: 10, x2: W - 10, y1: top, y2: top, class: 'fig-axis' }), ...names.flatMap((n, k) => [svg('rect', { x: X(k), y: Y(v.w[k]), width: bw, height: top - Y(v.w[k]), fill: 'var(--text)', opacity: 0.8 }), svg('text', { x: X(k), y: top + 16 }, n), svg('text', { x: X(k), y: top + 31 }, num(M.round(s.p[k], 3)))])); gs.forEach((g, k) => g.setAttribute('transform', `translate(${X(k)} ${Y(v.w[k])})`)); put({ 'chances add up to': 1, '!entropy': num(M.round(s.bits, 3)) + ' bits' }); } };
  },
};
