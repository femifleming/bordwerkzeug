// Small DOM helpers, and all the motion of the app: the flap-board scramble for values that change, the typewriter
// for headlines, bars that grow, rows that rise, wipes in blocks, the crosshair. Every one of them is short, and
// every one of them is off when motion is off in the setup or in the Mac's own settings.
import { S, set } from './state.js';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
export const motion = () => !!(S.lib && set().motion) && !calm.matches;

export function el(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'data') for (const [d, dv] of Object.entries(v)) e.dataset[d] = dv;
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (e) => { while (e.firstChild) e.removeChild(e.firstChild); return e; };

// a row in the specimen's manner: label left, value right
export function row(label, value, onclick, opts = {}) {
  const r = el('div.row' + (onclick ? '.act' : '') + (opts.cls ? '.' + opts.cls : ''), { title: opts.title },
    el('span.l', { text: label }), value !== undefined && value !== null ? el('span.v' + (opts.vcls ? '.' + opts.vcls : ''), { text: value }) : null);
  if (onclick) r.addEventListener('click', (e) => onclick(e, r));
  if (opts.oncontext) r.addEventListener('contextmenu', (e) => { e.preventDefault(); opts.oncontext(e, r); });
  if (opts.id) r.id = opts.id;
  if (opts.data) for (const [k, v] of Object.entries(opts.data)) r.dataset[k] = v;
  return r;
}

const POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+-/';
const flaps = new WeakMap();
// flap-board scramble: the text cycles through glyphs and settles left to right
export function scramble(node, target, { force = false } = {}) {
  target = String(target);
  if (!motion()) { node.textContent = target; return; }
  const prev = flaps.get(node);
  if (prev && prev.target === target && !force) return;
  if (prev) cancelAnimationFrame(prev.raf);
  if (!force && node.textContent === target) { flaps.set(node, { target, raf: 0 }); return; }
  const t0 = performance.now();
  const st = { target, raf: 0 };
  flaps.set(node, st);
  const step = (now) => {
    const age = (now - t0) / 1000;
    let out = '', done = true;
    for (let i = 0; i < target.length; i++) {
      const c = target[i];
      if (c === ' ' || age >= 0.1 + 0.022 * i) out += c;
      else { out += POOL[(Math.random() * POOL.length) | 0]; done = false; }
    }
    node.textContent = out;
    if (!done) st.raf = requestAnimationFrame(step);
  };
  st.raf = requestAnimationFrame(step);
}

// typewriter: a headline appears at ~30 characters a second behind a block cursor, which blinks a while and goes
export function typewriter(node, text) {
  const old = node._tw;
  if (old) { clearInterval(old.timer); }
  node.textContent = '';
  const span = document.createElement('span');
  const cur = el('span.cursor');
  node.append(span, cur);
  if (!motion()) { span.textContent = text; cur.remove(); return; }
  let i = 0, blinks = 0;
  const st = { timer: 0 };
  node._tw = st;
  st.timer = setInterval(() => {
    if (i < text.length) { i += 1; span.textContent = text.slice(0, i); return; }
    blinks++;
    cur.style.visibility = blinks % 8 < 4 ? 'visible' : 'hidden';
    if (blinks > 28) { clearInterval(st.timer); cur.remove(); }
  }, 33);
}

// ---- the instrument's own motion ------------------------------------------------------------------------------
// each takes elements that are already in the page and already in their final state, and only animates towards it;
// if motion is off, nothing happens and the final state simply shows
const many = (x) => (!x ? [] : x instanceof Element ? [x] : [...x]).filter(Boolean);
const SNAP = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

// bars grow out of their left end: give it one .bar3, or anything that holds some
export function grow(node, { ms = 600, step = 30 } = {}) {
  if (!motion()) return;
  const bars = many(node).flatMap((n) => (n.matches('.bar3') ? [...n.children] : n.querySelector('.bar3') ? [...n.querySelectorAll('.bar3 > i')] : [n]));
  bars.slice(0, 80).forEach((b, i) => { b.style.transformOrigin = 'left'; b.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: ms, delay: Math.min(i, 14) * step, easing: SNAP, fill: 'backwards' }); });
}
// rows come up one after another; past the first dozen or so they arrive together
export function rise(nodes, { ms = 300, step = 22, by = 8 } = {}) {
  if (!motion()) return;
  many(nodes).slice(0, 60).forEach((n, i) => n.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { duration: ms, delay: Math.min(i, 14) * step, easing: SNAP, fill: 'backwards' }));
}
export function pop(node, { ms = 220 } = {}) {
  if (!motion()) return;
  for (const n of many(node)) n.animate([{ opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1 }], { duration: ms, easing: 'ease-out' });
}
// the area is uncovered block by block, each block one module wide, left to right
let wipes = new WeakMap();
export function blockwipe(node, { ms = 260 } = {}) {
  const old = node && wipes.get(node);
  if (old) old.remove();
  if (!motion() || !node) return;
  const r = node.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const w = el('div.wipe', { 'aria-hidden': 'true', style: `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px` });
  const n = Math.ceil(r.width / 102);
  for (let i = 0; i < n; i++) {
    const b = el('i');
    w.append(b);
    b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay: (i / n) * ms, fill: 'both', easing: 'steps(1, end)' });
  }
  document.body.append(w);
  wipes.set(node, w);
  setTimeout(() => w.remove(), ms + 40);
}
// two hairlines and two tags that follow the pointer over a drawing or a table. label(x, y) gets the place inside
// the host in px and answers { x: 'text', y: 'text' } (or null: hide). Returns a function that takes it away again.
export function crosshair(host, label) {
  if (host._cross) { host._cross.label = label; return host._cross.off; }
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const cx = el('i.cx'), cy = el('i.cy'), tx = el('b'), ty = el('b');
  const layer = el('div.cross', { 'aria-hidden': 'true' }, cx, cy, tx, ty);
  const st = { label, off: null };
  let raf = 0, ev = null;
  const draw = () => {
    raf = 0;
    if (!ev || !motion()) { layer.classList.remove('on'); return; }
    if (layer.parentNode !== host) host.append(layer);          // the host was drawn anew
    const r = host.getBoundingClientRect(), sx = host.scrollLeft, sy = host.scrollTop;
    let x = Math.round(ev.clientX - r.left), y = Math.round(ev.clientY - r.top);
    const t = st.label(x + sx, y + sy, ev);
    if (!t) { layer.classList.remove('on'); return; }
    if (t.atX !== undefined) x = Math.round(t.atX - sx);         // the caller may hold a line to an edge, so it never runs through type
    if (t.atY !== undefined) y = Math.round(t.atY - sy);
    layer.style.transform = sx || sy ? `translate(${sx}px, ${sy}px)` : '';
    cx.style.transform = `translateX(${x}px)`;
    cy.style.transform = `translateY(${y}px)`;
    tx.textContent = t.x || ''; ty.textContent = t.y || '';
    tx.style.transform = `translate(min(${x + 5}px, ${r.width}px - 100%), 0)`;
    ty.style.transform = `translate(0, min(${y + 5}px, ${r.height}px - 100%))`;
    layer.classList.add('on');
  };
  const move = (e) => { ev = e; if (!raf) raf = requestAnimationFrame(draw); };
  const leave = () => { ev = null; layer.classList.remove('on'); };
  host.addEventListener('pointermove', move, { passive: true });
  host.addEventListener('pointerleave', leave);
  st.off = () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); layer.remove(); delete host._cross; };
  host._cross = st;
  return st.off;
}
// a line that runs down the element for as long as it is being read. Returns a function that ends it.
export function scan(node) {
  const line = el('div.scanline', { 'aria-hidden': 'true' });
  node.classList.add('scan');
  if (motion()) node.append(line);
  return () => { line.remove(); node.classList.remove('scan'); };
}
// a figure runs up (or down) to its value
export function countTo(node, n, { ms = 500, from = 0, format = spaced } = {}) {
  cancelAnimationFrame(node._count || 0);
  n = Number(n) || 0;
  if (!motion() || n === from) { node.textContent = format(n); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, now - t0) / ms), e = 1 - (1 - t) ** 3;
    node.textContent = format(Math.round(from + (n - from) * e));
    if (t < 1) node._count = requestAnimationFrame(step);
  };
  node.textContent = format(from);
  node._count = requestAnimationFrame(step);
}
// a small svg helper: svg('path.wire', { d }) inside svg('svg', { viewBox }, …)
export function svg(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  if (cls.length) e.setAttribute('class', cls.join(' '));
  for (const [k, v] of Object.entries(props || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
export const bar = (pct, cls = '') => el('span.bar3' + (cls ? '.' + cls : ''), {}, el('i', { style: `width:${Math.max(0, Math.min(100, pct))}%` }));

let toastTimer = 0;
export function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = el('div', { id: 'toast' }); document.getElementById('layer').append(t); }
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 1900);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
export const fmtTime = (ts) => { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
export function fmtWhen(ts) {
  const d = new Date(ts), now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (days === 0) return fmtTime(ts);
  if (days === 1) return 'yesterday';
  if (days < 7) return days + ' d ago';
  const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  return d.getDate() + ' ' + M[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}
export const spaced = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
