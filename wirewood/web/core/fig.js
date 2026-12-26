// Figures: small moving pictures for lessons and benches, all drawn from plain data, so that a lesson, a bench and a
// learner's own Python (through its show module) can draw the same ones.
//
//   figure(host, { kind, ... }) -> { stop(), show(frame) }
//
//   plot    { series: [{ name, x: [], y: [], as: 'line' | 'dots' | 'bars' | 'step' }], xlabel, ylabel, xr: [lo, hi], yr, marks: [{ x | y, name }] }
//   matrix  { rows: [[...]], rowNames, colNames, values: true, digits: 2, lo, hi }        shade = size; below zero is blue
//   table   { columns: [...], rows: [[...]], mark: [row, ...] }
//   cells   { frames: [{ cells: [...], marks: { 0: 'here' }, pointers: { lo: 0 }, say }] }     arrays, memory, tokens, a queue
//   tree    { root: { v, id, kids: [...] } , frames: [{ marks: { id: 'here' }, say }] }        (or root inside each frame)
//   graph   { nodes: [{ id, label, tag, x, y }], edges: [[from, to, label]], directed, frames: [{ marks, edges: { 'a>b': 'here' }, move: ['a', 'b', 'GET /'], say }] }
//           x and y count columns and rows (0, 1, 2 ...); with no x the nodes stand on a circle
//   tokens  { items: [['The', 0.9], ...] , title }     words with a bar each (0..1), arriving one at a time
//   any     { title }  above it;  frames give it a player (back, play, on) and a sentence a frame
//
// marks are: 'here' (orange), 'done' (solid), 'look' (outlined in orange), 'bad' (red), 'good' (green), 'dim', 'cool' (blue)
import { h } from './ww.js';
import { motion, grow, rise, crosshair, scramble } from './motion.js';

export const COLORS = Array.from({ length: 8 }, (_, i) => `var(--fig-${i})`);     // css/themes.css has them, for each set of colours
export function svg(tag, attrs = {}, ...kids) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
export const num = v => { if (typeof v !== 'number') return String(v); if (!isFinite(v)) return String(v); const a = Math.abs(v); return a !== 0 && (a < 0.001 || a >= 1e6) ? v.toExponential(1) : String(+v.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : 3)); };

function ticks(lo, hi, n = 5) {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, out = [];
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) out.push(+v.toFixed(12));
  return out;
}
const spread = list => { let lo = Infinity, hi = -Infinity; for (const l of list) for (const v of l) if (isFinite(v) && v !== null) { if (v < lo) lo = v; if (v > hi) hi = v; } return lo === Infinity ? [0, 1] : lo === hi ? [lo - 1, hi + 1] : [lo, hi]; };

function plot(host, d) {
  const W = d.w || 460, H = d.h || 230, L = 44, R = 12, T = d.ylabel ? 24 : 10, B = 30;
  const S = (d.series || []).map(s => ({ ...s, x: s.x || s.y.map((_, i) => i) }));
  const bars = S.some(s => s.as === 'bars');
  let xr = d.xr || spread(S.map(s => s.x)), yr = d.yr || spread([...S.map(s => s.y), ...(bars ? [[0]] : [])]);
  if (!d.xr && bars) xr = [xr[0] - 0.5, xr[1] + 0.5];
  if (!d.yr) { const m = (yr[1] - yr[0]) * 0.06; yr = [bars && yr[0] === 0 ? 0 : yr[0] - m, yr[1] + m]; }
  const px = x => L + (x - xr[0]) / (xr[1] - xr[0]) * (W - L - R), py = y => H - B - (y - yr[0]) / (yr[1] - yr[0]) * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fig-plot', role: 'img', 'aria-label': d.title || 'a plot' });
  const names = d.xnames;
  for (const v of ticks(yr[0], yr[1], 4)) g.append(svg('line', { x1: L, x2: W - R, y1: py(v), y2: py(v), class: 'fig-grid' }), svg('text', { x: L - 6, y: py(v) + 3, class: 'fig-num end' }, num(v)));
  if (names) names.forEach((n, i) => g.append(svg('text', { x: px(i), y: H - B + 13, class: 'fig-num mid' }, n)));
  else for (const v of ticks(xr[0], xr[1], 6)) g.append(svg('text', { x: px(v), y: H - B + 13, class: 'fig-num mid' }, num(v)));
  g.append(svg('line', { x1: L, x2: W - R, y1: py(Math.max(yr[0], Math.min(yr[1], 0))), y2: py(Math.max(yr[0], Math.min(yr[1], 0))), class: 'fig-axis' }));
  if (d.xlabel) g.append(svg('text', { x: W - R, y: H - 4, class: 'fig-num end' }, d.xlabel));
  if (d.ylabel) g.append(svg('text', { x: 4, y: 11, class: 'fig-num' }, d.ylabel));
  const nb = S.filter(s => s.as === 'bars').length; let b = 0;
  const drawn = [];
  S.forEach((s, i) => {
    const c = s.color || COLORS[i % COLORS.length], ok = s.y.map((y, k) => [s.x[k], y]).filter(([x, y]) => x != null && y != null && isFinite(x) && isFinite(y));
    if (s.as === 'bars') {
      const w = Math.max(1, (px(1) - px(0)) * Math.min(1, ...s.x.slice(1).map((x, k) => Math.abs(x - s.x[k]) || 1)) * 0.8 / nb), z = py(Math.max(yr[0], Math.min(yr[1], 0)));
      ok.forEach(([x, y]) => { const r = svg('rect', { x: px(x) - w * nb / 2 + b * w, width: Math.max(0.6, w - 1), y: Math.min(z, py(y)), height: Math.abs(z - py(y)), fill: c }); g.append(r); drawn.push(r); }); b++;
    } else if (s.as === 'dots') ok.forEach(([x, y]) => g.append(svg('rect', { x: px(x) - 2.5, y: py(y) - 2.5, width: 5, height: 5, fill: c, opacity: ok.length > 200 ? 0.5 : 0.9 })));
    else if (ok.length) {
      const p = svg('path', { d: 'M' + ok.map(([x, y], k) => (s.as === 'step' && k ? `${px(x).toFixed(1)} ${py(ok[k - 1][1]).toFixed(1)}L` : '') + `${px(x).toFixed(1)} ${py(y).toFixed(1)}`).join('L'), stroke: c, class: 'fig-line', 'stroke-dasharray': s.dash ? '4 4' : null });
      g.append(p);
      if (motion() && !s.dash) { p.setAttribute('pathLength', 1); p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 700, easing: 'ease-out' }).onfinish = () => p.removeAttribute('pathLength'); }
    }
  });
  for (const m of d.marks || []) {
    const at = m.x != null ? { x1: px(m.x), x2: px(m.x), y1: T, y2: H - B } : { x1: L, x2: W - R, y1: py(m.y), y2: py(m.y) };
    g.append(svg('line', { ...at, class: 'fig-mark' }), svg('text', { x: m.x != null ? px(m.x) + 4 : W - R, y: m.x != null ? T + 18 : py(m.y) - 4, class: 'fig-num hot' + (m.x != null ? '' : ' end') }, m.name || ''));
  }
  const box = h('div', { class: 'fig-box' }, g);
  host.append(box);
  if (S.filter(s => s.name).length) host.append(h('div', { class: 'fig-key' }, S.map((s, i) => s.name ? h('span', {}, h('i', { style: { background: s.color || COLORS[i % COLORS.length] } }), s.name) : null)));
  if (host.isConnected) { grow(drawn, { axis: 'y' }); }
  return crosshair(box, (x, y) => {
    const k = W / box.clientWidth, X = x * k, Y = y * k;
    if (X < L || X > W - R || Y < T || Y > H - B) return null;
    return { x: num(xr[0] + (X - L) / (W - L - R) * (xr[1] - xr[0])), y: num(yr[0] + (H - B - Y) / (H - T - B) * (yr[1] - yr[0])) };
  });
}

function matrix(host, d) {
  const all = d.rows.flat().filter(v => typeof v === 'number' && isFinite(v)), top = Math.max(1e-12, d.hi ?? Math.max(...all.map(Math.abs))), n = d.rows[0] ? d.rows[0].length : 0;
  const shade = v => typeof v !== 'number' ? '' : `color-mix(in srgb, ${v < 0 ? 'var(--blue)' : 'var(--orange)'} ${Math.round(Math.min(1, Math.abs(v) / top) * 100)}%, var(--field-c))`;
  const show = d.values !== false && n <= 16;
  host.append(h('div', { class: 'fig-matrix' + (show ? '' : ' dense'), style: { 'grid-template-columns': (d.rowNames ? 'auto ' : '') + `repeat(${n}, minmax(${show ? 34 : 3}px, 1fr))` } },
    d.colNames ? [d.rowNames ? h('b', {}) : null, d.colNames.map(c => h('b', {}, c))] : null,
    d.rows.map((r, i) => [d.rowNames ? h('b', { class: 'row' }, d.rowNames[i] ?? '') : null,
      r.map((v, j) => h('i', { style: { background: shade(v), color: typeof v === 'number' && Math.abs(v) / top > 0.55 ? (v < 0 ? 'var(--on-bad)' : 'var(--on-orange)') : '' }, class: (d.marks || []).some(m => m[0] === i && m[1] === j) ? 'look' : '', title: `${d.rowNames ? d.rowNames[i] : i}, ${d.colNames ? d.colNames[j] : j}: ${num(v)}` }, show ? (typeof v === 'number' ? (d.digits != null ? v.toFixed(d.digits) : num(+v.toFixed(2))) : String(v ?? '')) : ''))])));
}
function table(host, d) {
  const rows = d.rows.slice(0, 200);
  const t = h('table', { class: 'fig-table' }, d.columns ? h('thead', {}, h('tr', {}, d.columns.map(c => h('th', {}, c)))) : null,
    h('tbody', {}, rows.map((r, i) => h('tr', { class: (d.mark || []).includes(i) ? 'here' : '' }, r.map(v => h('td', { class: typeof v === 'number' ? 'n' : v === null ? 'null' : '' }, v === null ? 'NULL' : typeof v === 'number' ? num(v) : String(v)))))));
  host.append(h('div', { class: 'fig-scroll' }, t));
  if (d.rows.length > 200) host.append(h('div', { class: 'fig-say' }, `the first 200 of ${d.rows.length} rows`));
  if (host.isConnected) rise(t.querySelectorAll('tbody tr'));
}
function cells(host, f) {
  const at = {};
  for (const [name, i] of Object.entries(f.pointers || {})) (at[i] = at[i] || []).push(name);
  const many = f.cells.length > 24;
  host.append(h('div', { class: 'fig-cells' + (many ? ' many' : '') }, f.cells.map((c, i) => h('div', { class: 'fig-cell' },
    h('i', { class: (f.marks || {})[i] || '' }, c === null || c === undefined ? '' : String(c)),
    many ? null : h('small', {}, (f.names || {})[i] ?? i), at[i] ? h('b', {}, at[i].join(' ')) : null)),
    f.pointers && f.pointers.end != null && f.pointers.end >= f.cells.length ? h('div', { class: 'fig-cell' }, h('i', { class: 'dim' }, ''), h('small', {}, f.cells.length), h('b', {}, 'end')) : null));
}
function layoutTree(root) {
  let col = 0; const out = [], lines = [];
  (function walk(n, depth, path) {
    if (!n) return null;
    const kids = (n.kids || (n.left || n.right ? [n.left, n.right] : [])), two = kids.length === 2, key = n.id ?? path;
    const me = { key, v: n.v ?? n.label ?? '', mark: n.mark, y: depth, note: n.note }, ks = [];
    const go = k => { const c = walk(kids[k], depth + 1, path + '.' + k); if (c) { ks.push(c); lines.push([me, c]); } };
    if (two) { go(0); if (!ks.length) me.x = col++; else if (!kids[1]) me.x = col++; const lone = me.x != null; go(1); if (!lone) me.x = ks.length ? (ks[0].x + ks[ks.length - 1].x) / 2 : col++; if (lone && kids[1] && !kids[0]) me.x = me.x; }
    else { kids.forEach((_, k) => go(k)); me.x = ks.length ? (ks[0].x + ks[ks.length - 1].x) / 2 : col++; }
    out.push(me); return me;
  })(root, 0, 'r');
  return { nodes: out, lines, cols: Math.max(1, col), depth: Math.max(0, ...out.map(n => n.y)) + 1 };
}
function tree(host, d) {
  const T = layoutTree(d.root), longest = Math.max(1, ...T.nodes.map(n => String(n.v).length)), bw = Math.max(30, longest * 7.5 + 12), cw = bw + 10, rh = 46, W = Math.max(200, T.cols * cw + 10), H = T.depth * rh;
  const X = n => 5 + n.x * cw + cw / 2, Y = n => n.y * rh + 14, g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fig-graph', style: `max-width:${Math.round(W * 1.15)}px` });
  for (const [a, b] of T.lines) g.append(svg('path', { d: `M${X(a)} ${Y(a) + 11}V${Y(a) + 23}H${X(b)}V${Y(b) - 11}`, class: 'fig-edge' }));
  for (const n of T.nodes) { const m = (d.marks || {})[n.key] || (d.marks || {})[n.v] || n.mark || ''; g.append(svg('g', { class: 'fig-node ' + m }, svg('rect', { x: X(n) - bw / 2, y: Y(n) - 11, width: bw, height: 22 }), svg('text', { x: X(n), y: Y(n) + 4 }, n.v), n.note != null ? svg('text', { x: X(n) + bw / 2 + 3, y: Y(n) - 4, class: 'fig-num' }, n.note) : null)); }
  host.append(h('div', { class: 'fig-scroll' }, g));
}
function graph(host, d) {
  const N = d.nodes.map(n => typeof n === 'object' ? { ...n } : { id: n }), ring = N.some(n => n.x == null);
  const w = Math.max(56, ...N.map(n => String(n.label ?? n.id).length * 7.2 + 18)), gx = d.gapx || w + 58, gy = d.gapy || 74;
  N.forEach((n, i) => { if (ring) { const r = Math.max(1, N.length / 5.2), a = -Math.PI / 2 + i / N.length * 2 * Math.PI; n.x = (1 + Math.cos(a)) * r; n.y = (1 + Math.sin(a)) * r; } });
  const cols = Math.max(...N.map(n => n.x)), rows = Math.max(...N.map(n => n.y)), W = cols * gx + w + 12, H = rows * gy + 52;
  const X = n => 6 + w / 2 + n.x * gx, Y = n => 30 + n.y * gy, by = Object.fromEntries(N.map(n => [n.id, n]));
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fig-graph', style: `max-width:${Math.round(W * 1.25)}px` }), routes = {};
  // a wire leaves a box at its side and turns square corners; on a circle it goes straight
  const route = (a, b) => {
    if (ring) { const dx = X(b) - X(a), dy = Y(b) - Y(a), k = Math.min(1, 1 / Math.max(Math.abs(dx) / (w / 2 + 2), Math.abs(dy) / 14)); return [[X(a) + dx * k, Y(a) + dy * k], [X(b) - dx * k, Y(b) - dy * k]]; }
    const s = Math.sign(b.x - a.x), v = Math.sign(b.y - a.y);
    if (!s) return Math.abs(b.y - a.y) > 1.01 ? [[X(a) + w / 2, Y(a)], [X(a) + w / 2 + 14, Y(a)], [X(a) + w / 2 + 14, Y(b)], [X(b) + w / 2, Y(b)]] : [[X(a), Y(a) + 13 * v], [X(b), Y(b) - 13 * v]];
    if (!v) return Math.abs(b.x - a.x) > 1.01 ? [[X(a), Y(a) + 13], [X(a), Y(a) + 26], [X(b), Y(a) + 26], [X(b), Y(b) + 13]] : [[X(a) + w / 2 * s, Y(a)], [X(b) - w / 2 * s, Y(b)]];
    const mid = X(a) + (X(b) - X(a)) / 2; return [[X(a) + w / 2 * s, Y(a)], [mid, Y(a)], [mid, Y(b)], [X(b) - w / 2 * s, Y(b)]];
  };
  for (const [a, b, label] of d.edges || []) {
    if (!by[a] || !by[b]) continue;
    const p = route(by[a], by[b]), m = (d.emarks || {})[`${a}>${b}`] || (d.directed ? '' : (d.emarks || {})[`${b}>${a}`]) || ''; routes[`${a}>${b}`] = p;
    g.append(svg('path', { d: 'M' + p.map(q => q.join(' ')).join('L'), class: 'fig-edge ' + m }));
    if (d.directed) { const [q, e] = p.slice(-2), l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1; g.append(svg('rect', { x: e[0] - (e[0] - q[0]) / l * 3 - 2.5, y: e[1] - (e[1] - q[1]) / l * 3 - 2.5, width: 5, height: 5, class: 'fig-end ' + m })); }
    if (label != null) { const k = p.length === 2 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] : [(p[1][0] + p[2][0]) / 2, (p[1][1] + p[2][1]) / 2]; g.append(svg('text', { x: k[0], y: k[1] - 4, class: 'fig-num mid' }, label)); }
  }
  for (const n of N) g.append(svg('g', { class: 'fig-node ' + ((d.marks || {})[n.id] || n.mark || '') }, svg('rect', { x: X(n) - w / 2, y: Y(n) - 13, width: w, height: 26 }), svg('text', { x: X(n), y: Y(n) + 4 }, n.label ?? n.id), n.tag != null || (d.tags || {})[n.id] != null ? svg('text', { x: X(n) - w / 2, y: Y(n) - 17, class: 'fig-num' }, (d.tags || {})[n.id] ?? n.tag) : null));
  if (d.move) {                                              // something travels along a wire
    const [a, b, what] = d.move, p = routes[`${a}>${b}`] || (routes[`${b}>${a}`] && [...routes[`${b}>${a}`]].reverse()) || (by[a] && by[b] && route(by[a], by[b]));
    if (p) {
      const tw = String(what ?? '').length * 6.2 + 10, pk = svg('g', { class: 'fig-packet' }, svg('rect', { x: -tw / 2, y: -8, width: tw, height: 16 }), svg('text', { x: 0, y: 3.5 }, what ?? '')), end = p[p.length - 1], mid = p.length === 2 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2] : p[Math.floor(p.length / 2)];
      g.append(pk);
      if (motion() && host.isConnected) { const run = pk.animate([...p.map(q => ({ transform: `translate(${q[0]}px, ${q[1]}px)` }))], { duration: 620, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' }); run.onfinish = () => { run.cancel(); pk.setAttribute('transform', `translate(${end[0]} ${end[1]})`); }; }
      else pk.setAttribute('transform', `translate(${mid[0]} ${mid[1]})`);
    }
  }
  host.append(h('div', { class: 'fig-scroll' }, g));
}
function tokens(host, d) {
  const row = h('div', { class: 'fig-tokens' }, d.items.map(it => { const [w, v, tag] = Array.isArray(it) ? it : [it]; return h('div', { class: 'fig-token ' + (d.marks || {})[w] }, tag != null ? h('small', {}, tag) : null, h('span', {}, w), v != null ? h('i', { style: { width: Math.round(Math.max(0, Math.min(1, v)) * 100) + '%' } }) : null); }));
  host.append(row);
  if (host.isConnected) rise(row.children, { step: 60 });
}

const KINDS = { plot, matrix, table, cells, tree, graph, tokens };

export function figure(host, d) {
  const make = KINDS[d.kind];
  const box = h('figure', { class: 'fig is-' + d.kind }), body = h('div', { class: 'fig-body' });
  if (d.title) box.append(h('figcaption', {}, d.title));
  box.append(body); host.append(box);
  if (!make) { body.append(h('div', { class: 'fig-say' }, `no figure called "${d.kind}"`)); return { el: box, stop() {}, show() {} }; }
  let off = null, timer = 0;
  if (!d.frames || !d.frames.length) { off = make(body, d); return { el: box, stop() { off && off(); }, show() {} }; }
  const F = d.frames, say = h('div', { class: 'fig-say' }), n = h('span', { class: 'fig-n' });
  let at = 0;
  const show = i => { at = Math.max(0, Math.min(F.length - 1, i)); off && off(); body.replaceChildren(); const f = F[at]; off = make(body, { ...d, ...f, emarks: f.edges && !Array.isArray(f.edges) ? f.edges : d.emarks, edges: Array.isArray(f.edges) ? f.edges : d.edges }) || null; say.innerHTML = f.say || '&nbsp;'; n.textContent = `${at + 1}/${F.length}`; back.disabled = at === 0; on.disabled = at === F.length - 1; };
  const halt = () => { clearInterval(timer); timer = 0; play.textContent = 'play'; };
  const start = () => { if (at === F.length - 1) show(0); play.textContent = 'pause'; timer = setInterval(() => { if (!box.isConnected) return halt(); if (at >= F.length - 1) return halt(); show(at + 1); }, d.ms || 1100); };
  const back = h('button', { class: 'btn ghost small', onclick: () => { halt(); show(at - 1); } }, '←'), on = h('button', { class: 'btn ghost small', onclick: () => { halt(); show(at + 1); } }, '→');
  const play = h('button', { class: 'btn ghost small', onclick: () => (timer ? halt() : start()) }, 'play');
  if (F.length > 1) box.append(h('div', { class: 'fig-player' }, back, play, on, n));
  box.append(say);
  show(globalThis.WIREWOOD_SHOT ? Math.floor(F.length / 2) : 0);
  if (motion() && F.length > 1 && d.auto !== false) setTimeout(() => { if (box.isConnected && !timer && at === 0) start(); }, 500);
  return { el: box, stop() { halt(); off && off(); }, show(i) { halt(); show(i); } };
}

/** sliders over a figure: controls [{ name, min, max, value, step }], draw({ name: value }) -> figure data */
export function sliders(host, controls, draw) {
  const v = Object.fromEntries(controls.map(c => [c.name, c.value])), out = h('div', {}); let f = null;
  const again = () => { f && f.stop(); out.replaceChildren(); f = figure(out, draw({ ...v })); };
  host.append(h('div', { class: 'fig-sliders' }, controls.map(c => { const b = h('b', {}, num(c.value)); return h('label', {}, h('span', {}, c.name), h('input', { type: 'range', min: c.min, max: c.max, step: c.step || (c.max - c.min) / 100, value: c.value, oninput: e => { v[c.name] = +e.target.value; b.textContent = num(v[c.name]); again(); } }), b); })), out);
  again();
  return { stop() { f && f.stop(); }, get values() { return { ...v }; } };
}
export { scramble };
