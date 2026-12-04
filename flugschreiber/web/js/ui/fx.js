// Small DOM helpers and the motion borrowed from Luftlinie: the flap-board scramble for values that change, and
// the typewriter with its block cursor for headlines.
import { set } from './state.js';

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
  if (!set().motion) { node.textContent = target; return; }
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
  if (!set().motion) { span.textContent = text; cur.remove(); return; }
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
