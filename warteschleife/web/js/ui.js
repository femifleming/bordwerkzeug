// Building blocks every page uses: tabs whose order is yours, tables that sort by every column.
import { el, clear, spaced } from './fx.js';
import { D, save } from './app.js';

/** loads css/<name>.css once */
export const style = (name) => { if (!document.getElementById('css-' + name)) document.head.append(el('link', { id: 'css-' + name, rel: 'stylesheet', href: `/css/${name}.css` })); };

/** the items in the order the listener dragged them to; new ones come last */
export const ordered = (key, items, id = (x) => x.id ?? x) => { const o = D().set.tabs?.[key] || [], at = (x) => { const i = o.indexOf(id(x)); return i < 0 ? 1e6 : i; }; return items.map((x, i) => [x, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]); };
/** makes the children of `host` draggable; each needs data-id. `group` lets two hosts share one order */
export function sortable(key, hosts, done) {
  hosts = [hosts].flat(); const kids = () => hosts.flatMap((h) => [...h.children].filter((c) => c.dataset.id));
  for (const h of hosts) h.onpointerdown = (e) => {
    const t = e.target.closest('[data-id]'); if (!t || e.button || !h.contains(t)) return; const x0 = e.clientX, y0 = e.clientY; let moving = false;
    const move = (m) => {
      if (!moving && Math.hypot(m.clientX - x0, m.clientY - y0) < 7) return; if (!moving) { moving = true; t.classList.add('drag'); document.body.classList.add('dragging'); }
      const o = document.elementsFromPoint(m.clientX, m.clientY).map((n) => n.closest?.('[data-id]')).find((n) => n && n !== t && hosts.includes(n.parentNode)); if (!o) return;
      const r = o.getBoundingClientRect(); o.parentNode.insertBefore(t, m.clientX > r.left + r.width / 2 ? o.nextSibling : o);
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (!moving) return; t.classList.remove('drag'); document.body.classList.remove('dragging');
      addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true }); setTimeout(() => {}, 0); (D().set.tabs ||= {})[key] = kids().map((k) => k.dataset.id); save(); done?.(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
}
/** a row of tabs: items [{id, name, title}], `on` the chosen id, `pick(id)` */
export function tabs(host, key, items, on, pick) {
  clear(host).append(...ordered(key, items).map((x) => el('button.tab' + (x.id === on ? '.on' : ''), { text: x.name ?? x.id, title: x.title || '', 'data-id': x.id, onclick: () => pick(x.id) }))); sortable(key, host); return host;
}

/** A table that holds any number of rows and sorts by every column. cols: [{id, name, w: '1fr', get: (row) => value, show: (row) => text or node, right, num}]
 *  opts: {key: name to remember the sorting under, open: (row, i, rows) on double click or enter, menu: (event, rows), on: (row) is it marked, h: row height, empty} */
export class Table {
  constructor(cols, opts = {}) {
    this.cols = cols; this.o = opts; this.h = opts.h || 28; this.rows = this.all = []; this.sel = new Set(); this.pool = new Map(); this.by = D().set.sorts?.[opts.key] || opts.by || null;
    this.head = el('div.thead'); this.tall = el('div.tall'); this.scroll = el('div.tscroll', { tabindex: '0', role: 'grid' }, this.tall); this.node = el('div.table', { style: `--cols:${cols.map((c) => c.w || 'minmax(0,1fr)').join(' ')}` }, this.head, this.scroll);
    this.scroll.addEventListener('scroll', () => this.paint()); new ResizeObserver(() => this.paint()).observe(this.scroll); this.scroll.addEventListener('keydown', (e) => this.key(e)); this.heads();
  }
  heads() { clear(this.head).append(...this.cols.map((c) => el('span' + (c.name ? '.act' : '') + (c.right ? '.r' : '') + (this.by?.[0] === c.id ? '.on' : ''), { text: (c.name || '') + (this.by?.[0] === c.id ? (this.by[1] > 0 ? ' ▲' : ' ▼') : ''), onclick: c.name ? () => this.order(c.id) : null }))); }
  order(id) { this.by = this.by?.[0] !== id ? [id, 1] : this.by[1] > 0 ? [id, -1] : null; if (this.o.key) { (D().set.sorts ||= {})[this.o.key] = this.by; save(); } this.heads(); this.set(this.all); this.scroll.scrollTop = 0; }
  /** the rows in their own order; the chosen sorting is laid over it */
  set(rows) { const picked = new Set(this.picked()); this.all = rows; const c = this.by && this.cols.find((x) => x.id === this.by[0]); this.rows = c ? sorted(rows, c.get || ((r) => r[c.id]), this.by[1]) : rows; this.sel = new Set(picked.size ? this.rows.flatMap((r, i) => (picked.has(r) ? [i] : [])) : []); this.tall.style.height = this.rows.length * this.h + 'px'; this.fresh(); }
  fresh() { for (const r of this.pool.values()) r.remove(); this.pool.clear(); this.paint(); this.none ||= el('div.empty'); this.none.textContent = this.rows.length ? '' : this.o.empty || 'nothing here yet'; this.rows.length ? this.none.remove() : this.scroll.append(this.none); }
  paint() {
    const a = Math.max(0, Math.floor(this.scroll.scrollTop / this.h) - 4), b = Math.min(this.rows.length, a + Math.ceil(this.scroll.clientHeight / this.h) + 9);
    for (const [i, r] of this.pool) if (i < a || i >= b) { r.remove(); this.pool.delete(i); }
    for (let i = a; i < b; i++) if (!this.pool.has(i)) { const r = this.make(this.rows[i], i); this.pool.set(i, r); this.tall.append(r); }
  }
  make(x, i) {
    const r = el('div.trow' + (this.sel.has(i) ? '.sel' : '') + (this.o.on?.(x) ? '.now' : ''), { role: 'row', style: `top:${i * this.h}px;height:${this.h}px` }, ...this.cols.map((c) => { const v = c.show ? c.show(x) : c.get ? c.get(x) : x[c.id]; return v instanceof Node ? el('span' + (c.right ? '.r' : ''), {}, v) : el('span' + (c.right ? '.r' : '') + (c.dim ? '.d' : ''), { text: v ?? '' }); }));
    r.addEventListener('mousedown', (e) => { if (!e.button) this.pick(i, e.shiftKey, e.metaKey || e.ctrlKey); }); r.addEventListener('dblclick', () => this.o.open?.(x, i, this.rows));
    if (this.o.menu) r.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(i)) this.pick(i); this.o.menu(e, this.picked()); }); return r;
  }
  picked() { return [...this.sel].sort((a, b) => a - b).map((i) => this.rows[i]).filter(Boolean); }
  pick(i, shift, more) { if (shift && this.anchor >= 0) { this.sel.clear(); for (let k = Math.min(i, this.anchor); k <= Math.max(i, this.anchor); k++) this.sel.add(k); } else if (more) { this.sel.has(i) ? this.sel.delete(i) : this.sel.add(i); this.anchor = i; } else { this.sel = new Set([i]); this.anchor = i; } for (const [k, r] of this.pool) r.classList.toggle('sel', this.sel.has(k)); this.o.pick?.(this.picked()); }
  key(e) {
    const i = this.anchor ?? -1; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (e.metaKey) return; e.preventDefault(); const k = Math.max(0, Math.min(this.rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); if (!this.rows[k]) return; this.pick(k); const y = k * this.h, t = this.scroll; if (y < t.scrollTop) t.scrollTop = y; else if (y + this.h > t.scrollTop + t.clientHeight) t.scrollTop = y + this.h - t.clientHeight; }
    else if (e.key === 'Enter' && this.rows[i]) this.o.open?.(this.rows[i], i, this.rows); else if (e.key === 'a' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); this.sel = new Set(this.rows.keys()); this.fresh(); this.o.pick?.(this.picked()); }
  }
}
/** by value, empty ones last whichever way it goes; stable */
export function sorted(rows, get, d) {
  const none = (v) => v === undefined || v === null || v === '' || v === '-' || (typeof v === 'number' && !v), c = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  return rows.map((r, i) => [get(r), i, r]).sort(([a, i], [b, j]) => none(a) - none(b) || (none(a) ? 0 : d * (typeof a === 'number' && typeof b === 'number' ? a - b : c.compare(a, b))) || i - j).map((x) => x[2]);
}
export { spaced };
