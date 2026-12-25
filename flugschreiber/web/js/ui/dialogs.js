// Everything that floats above the pages: question dialogs, pop-up menus, the go-to-anything palette, and the
// reader that plays a text back one word at a time.
import { el, $, clear, pop, motion } from './fx.js';
import { clean, WORD_RE } from '../core/text.js';

const layer = () => document.getElementById('layer');
let closer = null;

export function closeLayer(result = null) {
  const c = closer;
  closer = null;
  for (const k of [...layer().children]) if (k.id !== 'toast') k.remove();
  if (c) c(result);
}
export const layerOpen = () => [...layer().children].some((k) => k.id !== 'toast');

function open(nodes, onClose, { veil = true } = {}) {
  closeLayer();
  if (veil) { const v = el('div.veil'); v.addEventListener('mousedown', () => closeLayer(null)); layer().append(v); }
  for (const n of nodes) { layer().append(n); if (n.classList.contains('dialog')) pop(n, { ms: 160 }); }
  closer = onClose;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && layerOpen()) { e.preventDefault(); e.stopPropagation(); closeLayer(null); } }, true);

// a small form. fields: [{ key, label, value, placeholder, area }]. Resolves to { key: value } or null.
export function ask({ title, fields = [], ok = 'ok', note = '', wide = false }) {
  return new Promise((resolve) => {
    const inputs = {};
    const d = el('div.dialog', wide ? { style: 'width:720px' } : {}, el('h2', { text: title }));
    const body = el('div.scroll');
    for (const f of fields) {
      const inp = f.area ? el('textarea', { placeholder: f.placeholder || '', spellcheck: 'false' }) : el('input', { type: 'text', placeholder: f.placeholder || '', spellcheck: 'false', autocomplete: 'off' });
      inp.value = f.value || '';
      inp.dataset.key = f.key;
      inputs[f.key] = inp;
      if (f.area) { if (f.label) body.append(el('div.cap', { text: f.label, style: 'padding-left:12px' })); body.append(inp); }
      else body.append(el('label.field', {}, el('span', { text: f.label }), inp));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (!f.area || e.metaKey)) { e.preventDefault(); done(); } });
    }
    if (note) body.append(el('div.hint', { text: note, style: 'padding-left:12px' }));
    d.append(body);
    const done = () => { const out = {}; for (const [k, i] of Object.entries(inputs)) out[k] = i.value; closer = null; closeLayer(); resolve(out); };
    d.append(el('div.btns', {}, el('button.btn', { text: 'cancel', onclick: () => closeLayer(null) }), el('button.btn.main', { text: ok, id: 'dlg-ok', onclick: done })));
    open([d], (r) => resolve(r));
    const first = Object.values(inputs)[0];
    if (first) { first.focus(); if (first.select && !fields[0].area) first.select(); }
  });
}

export function confirmBox(title, text, ok = 'ok') {
  return new Promise((resolve) => {
    const d = el('div.dialog', { style: 'width:440px' }, el('h2', { text: title }), el('div.hint', { text, style: 'padding:0 12px 4px;font-size:12px' }));
    d.append(el('div.btns', {}, el('button.btn', { text: 'cancel', onclick: () => closeLayer(false) }),
      el('button.btn.main', { text: ok, id: 'dlg-ok', onclick: () => { closer = null; closeLayer(); resolve(true); } })));
    open([d], (r) => resolve(!!r));
  });
}

// a free-form dialog: the caller builds the body and gets a close function
export function panel(title, build, { wide = false } = {}) {
  return new Promise((resolve) => {
    const d = el('div.dialog', wide ? { style: 'width:720px' } : {}, el('h2', { text: title }));
    const body = el('div.scroll');
    d.append(body);
    open([d], (r) => resolve(r));
    build(body, (result) => { closer = null; closeLayer(); resolve(result); }, d);
  });
}

// items: [{ label, hint, fn } | { sep: true }]. at: an element, or { x, y }.
export function menu(items, at) {
  const m = el('div.menu');
  for (const it of items) {
    if (!it) continue;
    if (it.sep) { m.append(el('div.sep')); continue; }
    const r = el('div.row.act', {}, el('span.l', { text: it.label }), it.hint ? el('span.v', { text: it.hint }) : null);
    r.addEventListener('click', () => { closeLayer(); it.fn(); });
    m.append(r);
  }
  const catcher = el('div', { style: 'position:absolute;inset:0' });
  catcher.addEventListener('mousedown', () => closeLayer());
  catcher.addEventListener('contextmenu', (e) => { e.preventDefault(); closeLayer(); });
  open([catcher, m], () => {}, { veil: false });
  let x, y;
  if (at instanceof Element) { const r = at.getBoundingClientRect(); x = r.left; y = r.bottom + 2; } else { x = at.x; y = at.y; }
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(4, Math.min(x, innerWidth - w - 6)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - h - 6)) + 'px';
  return m;
}

// subsequence match with a score: earlier and tighter is better
export function fuzzy(q, s) {
  if (!q) return 1;
  q = q.toLowerCase(); s = s.toLowerCase();
  const at = s.indexOf(q);
  if (at >= 0) return 1000 - at - s.length * 0.01;
  let i = 0, score = 0, last = -1;
  for (let k = 0; k < s.length && i < q.length; k++) {
    if (s[k] === q[i]) { score += last === k - 1 ? 5 : 1; last = k; i++; }
  }
  return i === q.length ? score : 0;
}

// cmd-K. provider() returns [{ label, hint, fn }]
export function palette(provider, { placeholder = 'go to a note, run a command, insert a material' } = {}) {
  const d = el('div.dialog', { style: 'padding:0' });
  const q = el('input', { id: 'pal-q', type: 'text', placeholder, spellcheck: 'false', autocomplete: 'off' });
  const list = el('div', { id: 'pal-list' });
  d.append(q, list);
  const all = provider();
  let rows = [], hot = 0;
  const render = () => {
    const scored = all.map((it) => ({ it, s: fuzzy(q.value.trim(), it.label + ' ' + (it.hint || '')) })).filter((x) => x.s > 0);
    if (q.value.trim()) scored.sort((a, b) => b.s - a.s);
    rows = scored.slice(0, 60).map((x) => x.it);
    clear(list);
    hot = Math.min(hot, Math.max(0, rows.length - 1));
    rows.forEach((it, i) => {
      const r = el('div.row.act' + (i === hot ? '.hot' : ''), {}, el('span.l', { text: it.label }), el('span.v', { text: it.hint || '' }));
      r.addEventListener('click', () => run(i));
      list.append(r);
    });
    if (!rows.length) list.append(el('div.hint', { text: 'nothing by that name', style: 'padding:10px 14px' }));
  };
  const run = (i) => { const it = rows[i]; if (!it) return; closeLayer(); it.fn(); };
  q.addEventListener('input', () => { hot = 0; render(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); hot = Math.min(rows.length - 1, hot + 1); render(); list.children[hot]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hot = Math.max(0, hot - 1); render(); list.children[hot]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); run(hot); }
  });
  open([d], () => {});
  render();
  q.focus();
  return { input: q, list, run: (i) => run(i) };
}

// read back: the text one word at a time, large, so the eye cannot skip what the hand wrote
export function reader(text, { wpm = 260 } = {}) {
  const src = clean(text);
  const ws = [...src.matchAll(WORD_RE)].map((m) => ({ w: m[0], at: m.index, end: m.index + m[0].length }));
  const box = el('div', { id: 'reader' });
  const word = el('div.rw'), ctx = el('div.rc'), status = el('div.rs'), prog = el('div.rp');
  box.append(word, ctx, status, prog);
  const st = { i: 0, playing: true, wpm, timer: 0, total: ws.length };
  const show = () => {
    const cur = ws[st.i];
    if (!cur) { word.textContent = ws.length ? 'end' : 'nothing to read'; ctx.textContent = ''; st.playing = false; paint(); return; }
    const w = cur.w, o = Math.min(w.length - 1, Math.floor((w.length + 2) / 4));   // the letter the eye rests on
    clear(word).append(w.slice(0, o), el('b', { text: w[o] }), w.slice(o + 1));
    const a = ws[Math.max(0, st.i - 6)].at, b = ws[Math.min(ws.length - 1, st.i + 9)].end;
    clear(ctx).append(src.slice(a, cur.at).replace(/\s+/g, ' '), el('b', { text: w }), src.slice(cur.end, b).replace(/\s+/g, ' '));
    paint();
  };
  const paint = () => {
    status.textContent = `${st.playing ? 'reading' : 'paused'}  ${Math.min(st.i + 1, ws.length)}/${ws.length}  ${st.wpm} wpm     space pause   arrows step and speed   esc close`;
    prog.style.width = (ws.length ? ((st.i + 1) / ws.length) * 100 : 0) + '%';
  };
  const tick = () => {
    clearTimeout(st.timer);
    if (!st.playing) return;
    const cur = ws[st.i];
    if (!cur) return;
    const after = src.slice(cur.end, cur.end + 2);
    const pause = /^[.!?…]/.test(after) || after.includes('\n') ? 2.2 : /^[,;:]/.test(after) ? 1.5 : 1;
    st.timer = setTimeout(() => { st.i++; show(); tick(); }, (60000 / st.wpm) * pause * (cur.w.length > 9 ? 1.25 : 1));
  };
  const key = (e) => {
    if (e.key === ' ') { e.preventDefault(); st.playing = !st.playing; if (st.playing && st.i >= ws.length) st.i = 0; show(); tick(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); st.playing = false; st.i = Math.min(ws.length - 1, st.i + 1); show(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); st.playing = false; st.i = Math.max(0, st.i - 1); show(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); st.wpm = Math.min(700, st.wpm + 20); paint(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); st.wpm = Math.max(80, st.wpm - 20); paint(); }
  };
  document.addEventListener('keydown', key, true);
  open([box], () => { clearTimeout(st.timer); document.removeEventListener('keydown', key, true); }, { veil: false });
  box.addEventListener('click', () => { st.playing = !st.playing; show(); tick(); });
  if (!motion()) st.playing = false;
  show(); tick();
  return st;
}
