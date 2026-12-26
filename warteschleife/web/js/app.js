// The interface. What a song is and how songs are sorted lives in core.js, motion in fx.js, pictures in visuals.js.
import * as C from './core.js';
import { VISUALS, Visuals } from './visuals.js';
import { $, el, row, clear, scramble, typewriter, rise, grow, blockwipe, countTo, toast, spaced, setMotion, motion } from './fx.js';

const ask = async (op, more = {}) => {
  const r = JSON.parse(await window.webkit.messageHandlers.warte.postMessage({ op, ...more }));
  if (r && r.error) throw new Error(r.error);
  return r;
};
const PAGES = ['library', 'favourites', 'playlists', 'playing', 'visuals', 'setup'];
const S = { songs: [], byId: new Map(), heard: {}, looked: {}, tagLabels: {}, lists: [], favs: new Set(), ideas: [], page: 'library',
  filter: { library: {}, favourites: { fav: true } }, editing: null, seed: 1, ready: false,
  q: { src: [], ids: [], i: -1, name: '' }, next: -1, playing: false, t: 0, fails: 0, job: { listen: null, labels: null } };
let D = { playlists: [], own: {}, favs: [], set: { motion: true, theme: 'dark', token: '', vol: 0.8, shuffle: 'off', repeat: 'off', visual: 'flow', palette: 'signal' }, queue: null };
export { S, C, ask };

let saving = 0;
const save = () => { clearTimeout(saving); saving = setTimeout(() => ask('save', { state: { ...D, favs: [...S.favs] } }).catch((e) => toast('not saved: ' + e.message)), 300); };
const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const long = (ids) => { const m = Math.round(ids.reduce((n, i) => n + (S.byId.get(i)?.ms || 0), 0) / 60000); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
const newSeed = () => (Math.random() * 1e9) | 0;
const song = () => S.byId.get(S.q.ids[S.q.i]);

// ---- songs -----------------------------------------------------------------------------------------------------
function prepare() {
  const labels = { ...S.looked };
  for (const [id, label] of Object.entries(S.tagLabels)) labels[id] = { genres: [], ...labels[id], label };   // the file knows best
  C.prepare(S.songs, S.heard, labels, S.favs, D.own);
  S.ideas = C.suggest(S.songs);
}
const redraw = (fresh = false) => { if (S.ready) ({ library: drawLibrary, favourites: drawLibrary, playlists: drawPlaylists, playing: drawPlaying, visuals: drawVisuals, setup: drawSetup })[S.page](fresh); };

// ---- the board: only the rows in sight exist --------------------------------------------------------------------
class Board {
  constructor({ sort, menu, name }) {
    this.rows = []; this.sel = new Set(); this.anchor = -1; this.name = name; this.more = menu; this.pool = new Map(); this.H = 28;
    this.head = el('div.bhead', {}, ...[['', ''], ['title', 'title'], ['artist', 'artist'], ['genre', ''], ['bpm', 'bpm up'], ['vibe', ''], ['label', 'label'], ['time', '']]
      .map(([t, o]) => el('span' + (o && sort ? '.act' : ''), { text: t, onclick: o && sort ? () => sort(o) : null })));
    this.tall = el('div.tall'); this.scroll = el('div.bscroll', { tabindex: '0', role: 'listbox', 'aria-label': 'songs' }, this.tall);
    this.node = el('div.board', {}, this.head, this.scroll);
    this.scroll.addEventListener('scroll', () => this.paint()); new ResizeObserver(() => this.paint()).observe(this.scroll);
    this.scroll.addEventListener('keydown', (e) => this.key(e));
  }
  set(ids, fresh) { this.rows = ids; this.sel = new Set([...this.sel].filter((i) => ids[i])); if (fresh) { this.sel.clear(); this.scroll.scrollTop = 0; } this.tall.style.height = ids.length * this.H + 'px'; this.wipe(); this.paint(); if (fresh) this.flap(); }
  wipe() { for (const r of this.pool.values()) r.remove(); this.pool.clear(); }
  paint() {
    const a = Math.max(0, Math.floor(this.scroll.scrollTop / this.H) - 4), b = Math.min(this.rows.length, a + Math.ceil(this.scroll.clientHeight / this.H) + 9);
    for (const [i, r] of this.pool) if (i < a || i >= b) { r.remove(); this.pool.delete(i); }
    for (let i = a; i < b; i++) if (!this.pool.has(i)) { const r = this.make(i); this.pool.set(i, r); this.tall.append(r); }
  }
  make(i) {
    const s = S.byId.get(this.rows[i]);
    const now = song()?.id === s.id;
    const r = el('div.brow' + (this.sel.has(i) ? '.sel' : '') + (now ? '.now' : ''), { style: `top:${i * this.H}px`, role: 'option', title: `${s.t}\n${s.a}\n${s.al}${s.y ? ' ' + s.y : ''}` },
      el('span.f', { text: s.fav ? '■' : '' }), el('span', { text: s.t || '-' }), el('span.d', { text: s.a || '-' }), el('span.d', { text: s.fam }), el('span.n', { text: s.bpm ? Math.round(s.bpm) : '-' }), el('span.d', { text: s.vibe }), el('span.d', { text: s.label }), el('span.n.d', { text: clock(s.ms / 1000) }));
    r.addEventListener('mousedown', (e) => { if (e.button === 0) this.pick(i, e.shiftKey, e.metaKey); });
    r.addEventListener('dblclick', () => this.play(i));
    r.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(i)) this.pick(i); songMenu(e, [...this.sel].sort((x, y) => x - y).map((k) => this.rows[k]), this); });
    return r;
  }
  pick(i, shift, meta) {
    if (shift && this.anchor >= 0) { this.sel.clear(); for (let k = Math.min(i, this.anchor); k <= Math.max(i, this.anchor); k++) this.sel.add(k); }
    else if (meta) { this.sel.has(i) ? this.sel.delete(i) : this.sel.add(i); this.anchor = i; }
    else { this.sel = new Set([i]); this.anchor = i; }
    for (const [k, r] of this.pool) r.classList.toggle('sel', this.sel.has(k));
  }
  key(e) {
    const i = this.anchor;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (e.metaKey) return;
      const k = Math.max(0, Math.min(this.rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); if (!this.rows[k]) return;
      this.pick(k); const y = k * this.H, t = this.scroll; if (y < t.scrollTop) t.scrollTop = y; else if (y + this.H > t.scrollTop + t.clientHeight) t.scrollTop = y + this.H - t.clientHeight;
    } else if (e.key === 'Enter' && this.rows[i]) this.play(i);
    else if (e.key === 'a' && e.metaKey) { e.preventDefault(); this.sel = new Set(this.rows.keys()); this.wipe(); this.paint(); }
  }
  play(i) { this.jump ? this.jump(i) : playList(this.rows, this.name(), this.rows[i]); }
  now() { this.wipe(); this.paint(); }
  flap() { for (const [, r] of [...this.pool].slice(0, 26)) for (const k of [1, 4]) scramble(r.children[k], r.children[k].textContent, { force: true }); }
}

// ---- menus -----------------------------------------------------------------------------------------------------
function menu(e, items) {
  const m = clear($('#menu'));
  for (const it of items) if (it) m.append(typeof it === 'string' ? el('div.cap', { text: it }) : row(it[0], it[1] ?? '', () => { shut(); it[2](); }));
  m.classList.add('on');
  const r = m.getBoundingClientRect(), at = e.currentTarget?.getBoundingClientRect?.(), x = e.clientX || at?.left || 0, y = e.clientY || at?.bottom || 0;
  m.style.left = Math.max(0, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(0, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
const shut = () => $('#menu').classList.remove('on');
addEventListener('mousedown', (e) => { if (!e.target.closest('#menu')) shut(); }, true);

function songMenu(e, ids, board) {
  const s = S.byId.get(ids[0]), one = ids.length === 1, pl = board.list;
  const own = (key, v) => { for (const id of ids) { const o = D.own[id] ||= {}; if (v === null) delete o[key]; else o[key] = typeof v === 'function' ? v(S.byId.get(id)) : v; if (!Object.keys(o).length) delete D.own[id]; } prepare(); save(); redraw(); };
  menu(e, [one ? s.t.toLowerCase().slice(0, 40) : ids.length + ' songs',
    ['play', 'enter', () => playList(one ? board.rows : ids, board.name(), ids[0])], ['play next', '', () => enqueue(ids, true)], ['play last', '', () => enqueue(ids, false)],
    ['more like this', 'bpm, genre', () => likeThis(s)],
    [ids.every((i) => S.favs.has(i)) ? 'not a favourite' : 'favourite', '⌘L', () => setFav(ids, !ids.every((i) => S.favs.has(i)))],
    'put in a playlist', ...D.playlists.filter((p) => p.kind === 'fixed').map((p) => [p.name, p.ids.length, () => { p.ids.push(...ids.filter((i) => !p.ids.includes(i))); save(); toast(`in ${p.name}`); redraw(); }]),
    ['new playlist', '+', () => addPlaylist({ kind: 'fixed', name: one ? 'new playlist' : 'new playlist', ids: [...ids] }, true)],
    pl?.kind === 'fixed' && ['take out of this playlist', '', () => { const x = new Set(ids); pl.ids = pl.ids.filter((i) => !x.has(i)); save(); redraw(); }],
    'correct', ['bpm is double', s.bpm ? Math.round(s.bpm * 2) : '', () => own('bpm', (x) => x.bpm * 2)], ['bpm is half', s.bpm ? Math.round(s.bpm / 2) : '', () => own('bpm', (x) => x.bpm / 2)],
    ['genre', s.fam, () => menu(e, ['genre', ...C.FAMILIES.map((f) => [f, '', () => own('fam', f)])])], ['vibe', s.vibe, () => menu(e, ['vibe', ...C.VIBES.map((v) => [v, '', () => own('vibe', v)])])],
    ids.some((i) => D.own[i]) && ['forget corrections', '', () => { for (const i of ids) delete D.own[i]; prepare(); save(); redraw(); }],
    one && ['show in finder', '', () => ask('reveal', { id: s.id })]]);
}
function likeThis(s) {
  const rule = { fams: [s.fam], order: 'mixed', limit: 100 };
  if (s.bpm) rule.bpm = [Math.floor(s.bpm * 0.96), Math.ceil(s.bpm * 1.04)];
  S.filter.library = rule; S.editing = null; go('library', true);
}
async function setFav(ids, on) {
  for (const id of ids) { on ? S.favs.add(id) : S.favs.delete(id); S.byId.get(id).fav = on; }
  redraw(); drawDeck(); save();
  try { for (const id of ids) await ask('fav', { id, on }); toast(on ? 'favourite, in Music too' : 'no favourite any more, in Music too'); } catch (e) { toast('Music: ' + e.message); }
}

// ---- library and favourites -------------------------------------------------------------------------------------
let lib = null;
function drawLibrary(fresh) {
  const pg = $('#pg-library'), f = S.filter[S.page];
  if (!lib) {
    lib = { side: el('aside.side'), name: el('div.name'), num: el('div.num'), sub: el('div.sub'), acts: el('div.acts'), found: [], open: false };
    lib.search = el('input.search', { type: 'text', placeholder: 'search', spellcheck: 'false', 'aria-label': 'search', oninput: () => { S.filter[S.page].q = lib.search.value; clearTimeout(lib.wait); lib.wait = setTimeout(() => drawLibrary(), 120); } });
    lib.facets = el('div'); lib.side.append(lib.search, lib.facets);
    lib.board = new Board({ name: () => title(S.filter[S.page]), sort: (o) => { const x = S.filter[S.page]; x.order = o === 'bpm up' && x.order === 'bpm up' ? 'bpm down' : o; drawLibrary(true); } });
    pg.append(lib.side, el('div.mainfield', {}, el('div.top', {}, lib.name, el('div', {}, lib.num, lib.sub)), lib.acts, lib.board.node));
  }
  if (document.activeElement !== lib.search) lib.search.value = f.q || '';
  const found = lib.found = C.select(S.songs, { order: 'artist', ...f }, S.seed), ids = found.map((s) => s.id);
  if (fresh) { scramble(lib.name, title(f), { force: true }); countTo(lib.num, ids.length); } else { lib.name.textContent = title(f); cancelAnimationFrame(lib.num._count || 0); lib.num.textContent = spaced(ids.length); }
  lib.sub.textContent = long(ids);
  const set = (k, v) => { if (v === undefined) delete f[k]; else f[k] = v; drawLibrary(true); };
  const pickOne = (k, cap, opts) => (e) => menu(e, [cap, ...opts.map(([l, v]) => [l, '', () => set(k, v)])]);
  const active = Object.keys(f).some((k) => !['order', 'fav'].includes(k) && (Array.isArray(f[k]) ? f[k].length : f[k]));
  clear(lib.acts).append(...[row('play', '', () => playList(ids, title(f))), row('shuffle', D.set.shuffle === 'off' ? 'all' : D.set.shuffle, () => { if (D.set.shuffle === 'off') D.set.shuffle = 'all'; playList(ids, title(f)); }),
    row('order', f.order || 'artist', pickOne('order', 'order', ['artist', 'title', 'album', 'label', 'added', 'plays', 'bpm up', 'bpm down', 'arc', 'mixed'].map((o) => [o, o]))),
    row('at most', f.limit || 'all', pickOne('limit', 'how many songs', [['all', undefined], ...[25, 50, 100, 200, 500].map((n) => [String(n), n])])),
    f.order === 'mixed' || f.limit ? row('mix again', '', () => { S.seed = newSeed(); drawLibrary(true); }) : null,
    S.editing ? row('save the rules', S.editing.name, () => { S.editing.rule = structuredClone(f); S.editing.seed = S.seed; const p = S.editing; S.editing = null; save(); open(p); }) : null,
    row('smart playlist', '+', () => { addPlaylist({ kind: 'smart', name: C.nameFor(f), rule: structuredClone(f), seed: S.seed }); }),
    active ? row('clear', '', () => { S.filter[S.page] = S.page === 'favourites' ? { fav: true } : {}; S.editing = null; drawLibrary(true); }) : null].filter(Boolean));
  drawFacets(f, fresh); lib.board.set(ids, fresh);
  if (!ids.length) lib.board.tall.append(el('div.empty', { text: S.page === 'favourites' && !S.favs.size ? 'no favourites yet.\nMark a song with ⌘L here, or with the star in Music.' : 'nothing fits all of this.' })); else lib.board.tall.querySelector('.empty')?.remove();
  foot();
}
const title = (f) => { const n = C.nameFor(f); return Object.keys(f).some((k) => k !== 'order' && f[k] !== undefined) ? n : 'everything'; };
function drawFacets(f, fresh) {
  const x = C.facets(S.songs, f), box = el('div');
  const list = (cap, key, rows, max) => {
    if (!rows.length) return;
    const on = f[key] || [], shown = rows.filter(([n, c], i) => i < max || on.includes(n)), top = Math.max(...rows.map((r) => r[1]), 1);
    box.append(el('div.cap', {}, el('span', { text: cap })));
    for (const [n, c] of shown) {
      const r = row(n, spaced(c), () => { const v = on.includes(n) ? on.filter((y) => y !== n) : [...on, n]; if (v.length) f[key] = v; else delete f[key]; drawLibrary(true); }, { cls: on.includes(n) ? 'on' : '' });
      r.append(el('i.under', { style: `width:${(c / top) * 88}%` })); box.append(r);
    }
    if (rows.length > max) box.append(row('more', rows.length - shown.length, (e) => menu(e, [cap, ...rows.slice(max, max + 300).map(([n, c]) => [n, c, () => { f[key] = [...on, n]; drawLibrary(true); }])])));
  };
  const top = Math.max(...x.hist, 1), bpm = f.bpm, note = el('span', { text: bpm ? `${bpm[0]} to ${bpm[1]}` : 'drag to choose' });
  box.append(el('div.cap', {}, el('span', { text: 'bpm' }), note));
  const hist = el('div.hist', { role: 'group', 'aria-label': 'tempo range' }, ...x.hist.map((n, i) => el('i' + (bpm && 60 + i * 2 >= bpm[0] && 60 + i * 2 < bpm[1] ? '.in' : ''), { style: `height:${(n / top) * 100}%` })));
  const at = (e) => { const r = hist.getBoundingClientRect(); return 60 + Math.max(0, Math.min(64, Math.floor(((e.clientX - r.left) / r.width) * 65))) * 2; };
  hist.onpointerdown = (e) => {
    const a = at(e); let b = a; hist.setPointerCapture(e.pointerId);
    const show = () => { const lo = Math.min(a, b), hi = Math.max(a, b) + 2; [...hist.children].forEach((c, i) => c.classList.toggle('in', 60 + i * 2 >= lo && 60 + i * 2 < hi)); note.textContent = `${lo} to ${hi}`; return [lo, hi]; };
    hist.onpointermove = (m) => { b = at(m); show(); };
    hist.onpointerup = () => { hist.onpointermove = hist.onpointerup = null; f.bpm = show(); if (a === b) f.bpm = [a - 3, a + 3]; drawLibrary(true); };
  };
  box.append(hist, el('div.scale', {}, ...[60, 90, 120, 150, 190].map((n) => el('span', { text: n }))));
  if (bpm) box.append(row('any bpm', '', () => { delete f.bpm; drawLibrary(true); }));
  list('genre', 'fams', x.fams, 24); list('vibe', 'vibes', x.vibes, 7); list('label', 'labels', x.labels, 12);
  box.append(el('div.cap', {}, el('span', { text: 'also' })));
  const flip = (l, k) => row(l, f[k] ? 'on' : 'off', () => { if (f[k]) delete f[k]; else f[k] = true; drawLibrary(true); }, { cls: f[k] ? 'on' : '' });
  if (S.page === 'library') box.append(flip('favourites', 'fav'));
  box.append(flip('never played', 'unplayed'),
    row('added', f.days ? `last ${f.days} d` : 'any time', (e) => menu(e, ['added in the last', ['any time', '', () => { delete f.days; drawLibrary(true); }], ...[7, 30, 90, 365].map((d) => [d + ' days', '', () => { f.days = d; drawLibrary(true); }])])),
    row('years', f.years ? f.years.join('-') : 'all', (e) => menu(e, ['years', ['all', '', () => { delete f.years; drawLibrary(true); }], ...[2020, 2010, 2000, 1990, 1980, 1970].map((y) => [y + 's', '', () => { f.years = [y, y + 9]; drawLibrary(true); }]), ['before 1970', '', () => { f.years = [1, 1969]; drawLibrary(true); }]])));
  const y = lib.side.scrollTop; lib.facets.replaceChildren(box); lib.side.scrollTop = y;
  if (fresh && motion()) grow(box.querySelectorAll('.under'), { ms: 260, step: 8 });
}

// ---- playlists --------------------------------------------------------------------------------------------------
let pls = null, openList = null;
const idsOf = (p) => (p.kind === 'smart' ? C.select(S.songs, { order: 'artist', ...p.rule }, p.seed || 1).map((s) => s.id) : p.ids.filter((i) => S.byId.has(i)));
function addPlaylist(p, stay) {
  p.id = 'p' + Date.now().toString(36) + newSeed().toString(36); let n = p.name, k = 2;
  while (D.playlists.some((x) => x.name === p.name)) p.name = `${n} ${k++}`;
  D.playlists.unshift(p); save(); toast(`playlist ${p.name}`); if (!stay) open(p); else redraw();
}
const open = (p) => { openList = p; go('playlists', true); };
function drawPlaylists(fresh) {
  if (!pls) {
    pls = { side: el('aside.side'), top: el('div.top'), acts: el('div.acts') };
    pls.board = new Board({ name: () => openList?.name || '' }); pls.none = el('div.empty', { text: 'choose a playlist on the left.\nThe suggestions are made from what is in your library; press keep to make one yours.' });
    $('#pg-playlists').append(pls.side, el('div.mainfield', {}, pls.top, pls.acts, pls.none, pls.board.node));
  }
  const y = pls.side.scrollTop; clear(pls.side);
  const item = (p, n) => pls.side.append(row(p.name, n, () => { openList = p; drawPlaylists(true); }, { cls: openList === p ? 'on' : '' }));
  pls.side.append(el('div.cap', { text: 'yours' }));
  if (!D.playlists.length) pls.side.append(el('div.hint', { text: 'none yet' }));
  for (const p of D.playlists) item(p, p.kind === 'smart' ? 'smart' : p.ids.length);
  if (D.playlists.length) pls.side.append(row('send all to Music', '>', () => sendMany(D.playlists)));
  pls.side.append(el('div.cap', { text: 'suggested' })); for (const p of S.ideas) { p.kind = 'smart'; p.idea = true; item(p, p.n); }
  pls.side.append(el('div.cap', { text: 'from Music' })); for (const p of S.lists) { p.kind = 'music'; item(p, p.ids.length); }
  pls.side.scrollTop = y;
  const p = openList; pls.none.style.display = p ? 'none' : ''; pls.top.style.display = pls.acts.style.display = pls.board.node.style.display = p ? '' : 'none';
  if (!p) { foot(); return; }
  const ids = idsOf(p), mine = D.playlists.includes(p), name = el('div.name'), num = el('div.num');
  clear(pls.top).append(name, el('div', {}, num, el('div.sub', { text: long(ids) })));
  if (fresh) { typewriter(name, p.name); countTo(num, ids.length); } else { name.textContent = p.name; num.textContent = spaced(ids.length); }
  const rename = () => { const i = el('input.name', { value: p.name, 'aria-label': 'name' }); name.replaceWith(i); i.focus(); i.select(); let end = false; const done = (ok) => { if (end) return; end = true; if (ok && i.value.trim()) { p.name = i.value.trim(); save(); } drawPlaylists(); }; i.onblur = () => done(true); i.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); }; };
  clear(pls.acts).append(...[row('play', '', () => playList(ids, p.name)), row('shuffle', D.set.shuffle === 'off' ? 'all' : D.set.shuffle, () => { if (D.set.shuffle === 'off') D.set.shuffle = 'all'; playList(ids, p.name); }),
    p.idea ? row('keep', '+', () => addPlaylist({ kind: 'smart', name: p.name, rule: structuredClone(p.rule), seed: newSeed() })) : null,
    p.kind === 'music' ? row('copy to yours', '+', () => addPlaylist({ kind: 'fixed', name: p.name, ids: [...ids] })) : null,
    mine ? row('send to Music', p.sent ? (p.sentIds === sign(ids) ? 'up to date' : 'changed') : '>', () => sendMany([p])) : null,
    mine && p.kind === 'smart' ? row('rules', C.nameFor(p.rule), () => { S.filter.library = structuredClone(p.rule); S.seed = p.seed || 1; S.editing = p; go('library', true); }) : null,
    mine && p.kind === 'smart' && (p.rule.limit || p.rule.order === 'mixed') ? row('mix again', '', () => { p.seed = newSeed(); save(); drawPlaylists(true); }) : null,
    mine ? row('rename', '', rename) : null, mine ? row('remove', 'only here', () => { const i = D.playlists.indexOf(p); D.playlists.splice(i, 1); openList = null; save(); drawPlaylists(); toast(`removed ${p.name}; in Music it stays`); }) : null].filter(Boolean));
  pls.board.list = p; pls.board.set(ids, fresh); foot();
}
const sign = (ids) => { let h = ids.length; for (const i of ids) for (let k = 8; k < 16; k++) h = (h * 31 + i.charCodeAt(k)) | 0; return h; };
let sending = false;
async function sendMany(list) {
  if (sending) return toast('still sending'); sending = true;
  try {
    for (const p of list) {
      const ids = idsOf(p); $('#h-work').textContent = `to Music: ${p.name}`;
      const r = await ask('send', { name: p.name, ids, musicId: p.musicId || '' });
      p.musicId = r.id; p.sent = Date.now(); p.sentIds = sign(ids); save();
      toast(r.count === ids.length ? `${p.name}: ${r.count} songs in Music` : `${p.name}: ${r.count} of ${ids.length} songs arrived in Music`);
    }
  } catch (e) { toast('Music: ' + e.message); } finally { sending = false; work(); redraw(); }
}

// ---- playing ----------------------------------------------------------------------------------------------------
function playList(ids, name, first) {
  if (!ids.length) return;
  const mode = D.set.shuffle; let src = [...ids];
  S.q = { src, name, ids: mode === 'off' ? src : order(src, mode, first), i: 0 };
  if (mode === 'off' && first) S.q.i = src.indexOf(first);
  start();
}
// a walk by tempo through the whole library would take long: 2 000 songs are days of music
function order(ids, mode, first) { let x = ids; if (mode === 'tempo' && ids.length > 2000) { x = C.shuffled(ids, S.byId, 'all', newSeed(), first).slice(0, 2000); } return C.shuffled(x, S.byId, mode, newSeed(), first); }
async function start(t = 0, paused = false) {
  const s = song(); if (!s) return;
  if (await ask('play', { id: s.id, t, paused }) !== 1) return failed();
  S.t = t; S.playing = !paused; onSong();
}
function failed() {
  const s = song(); toast(`cannot play ${s ? s.t : 'this'}`);
  if (++S.fails > 5) { S.fails = 0; ask('stop'); S.playing = false; drawDeck(); return; }
  step(1);
}
function after() { const q = S.q; if (D.set.repeat === 'one') return q.i; return q.i + 1 < q.ids.length ? q.i + 1 : D.set.repeat === 'all' ? 0 : -1; }
function ahead() { S.next = after(); ask('next', { id: S.q.ids[S.next] || '' }); }
function step(d) {
  const q = S.q; if (!q.ids.length) return;
  if (d < 0 && S.t > 4) { S.t = 0; ask('seek', { t: 0 }); drawTime(); return; }
  let i = q.i + d; if (i >= q.ids.length) { if (D.set.repeat !== 'all') { ask('stop'); S.playing = false; drawDeck(); return; } i = 0; }
  q.i = Math.max(0, i); start();
}
function toggle() {
  if (!song()) return playList(lib?.found.map((s) => s.id) || S.songs.map((s) => s.id), 'everything');
  if (S.playing) ask('pause'); else if (S.stopped) { S.stopped = false; start(); return; } else ask('resume');
  S.playing = !S.playing; drawDeck();
}
function enqueue(ids, next) { const q = S.q; if (!song()) return playList(ids, 'queue'); if (next) q.ids.splice(q.i + 1, 0, ...ids); else q.ids.push(...ids); ahead(); toast(`${ids.length === 1 ? S.byId.get(ids[0]).t : ids.length + ' songs'} ${next ? 'next' : 'at the end'}`); if (S.page === 'playing') redraw(); }
function shuffleMode(m) {
  D.set.shuffle = m || { off: 'all', all: 'tempo', tempo: 'off' }[D.set.shuffle];
  const s = song(), q = S.q;
  if (s) { q.ids = D.set.shuffle === 'off' ? [...q.src] : order(q.src, D.set.shuffle, s.id); q.i = Math.max(0, q.ids.indexOf(s.id)); ahead(); }
  save(); drawDeck(); redraw(); toast({ off: 'in order', all: 'shuffle: everything, artists spread out', tempo: 'shuffle: the next song is always close in tempo' }[D.set.shuffle]);
}
function repeatMode() { D.set.repeat = { off: 'all', all: 'one', one: 'off' }[D.set.repeat]; if (song()) ahead(); save(); drawDeck(); }
function onSong() { S.stopped = false; ahead(); drawDeck(true); D.queue = { src: S.q.src, ids: S.q.ids, i: S.q.i, name: S.q.name }; save(); if (S.page === 'playing') drawPlaying(true); else { lib?.board.now(); pls?.board.now(); } foot(); }

const keys = {};
function buildDeck() {
  const k = (id, label, fn) => { keys[id] = el('button', { text: label, onclick: fn }); $('#d-keys').append(keys[id]); };
  k('prev', 'prev', () => step(-1)); k('play', 'play', toggle); k('next', 'next', () => step(1)); k('shuffle', '', () => shuffleMode()); k('repeat', '', repeatMode); k('fav', 'favourite', () => song() && setFav([song().id], !song().fav));
  $('#d-keys').append(el('span', { id: 'd-time' }));
  const slide = (box, n, fn, keyStep) => {
    for (let i = 0; i < n; i++) box.append(el('i'));
    const at = (e) => { const r = box.getBoundingClientRect(); fn(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
    box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); at(e); box.onpointermove = at; }; box.onpointerup = () => { box.onpointermove = null; };
    box.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); keyStep(d); } };
  };
  const seek = (t) => { const s = song(); if (!s) return; S.t = Math.max(0, Math.min(s.ms / 1000 - 1, t)); ask('seek', { t: S.t }); drawTime(); };
  slide($('#d-bar'), 80, (f) => song() && seek((f * song().ms) / 1000), (d) => seek(S.t + d * 10));
  const vol = (v) => { D.set.vol = Math.max(0, Math.min(1, v)); ask('volume', { v: D.set.vol }); save(); drawVol(); };
  slide($('#d-vol'), 16, (f) => vol(f < 0.03 ? 0 : f), (d) => vol(D.set.vol + d / 16));
}
function drawVol() { const n = Math.round(D.set.vol * 16); [...$('#d-vol').children].forEach((c, i) => c.classList.toggle('f', i < n)); $('#d-vol').setAttribute('aria-valuenow', Math.round(D.set.vol * 100)); }
function drawTime() {
  const s = song(), dur = s ? s.ms / 1000 : 0, n = dur ? Math.min(79, Math.floor((S.t / dur) * 80)) : -1, b = $('#d-bar');
  if (b._n !== n) { b._n = n; [...b.children].forEach((c, i) => { c.className = i < n ? 'f' : i === n ? 'h' : ''; }); }
  $('#d-time').textContent = s ? `${clock(S.t)} / ${clock(dur)}` : '';
}
function drawDeck(fresh) {
  const s = song();
  scramble($('#d-title'), s ? s.t : 'nothing playing'); scramble($('#d-artist'), s ? s.a || '-' : 'press play or double click a song');
  if (fresh || !s) { const a = clear($('#d-art')); if (s) { const i = el('img', { src: '/art/' + s.id, alt: '' }); i.onerror = () => i.remove(); a.append(i); } }
  keys.play.textContent = S.playing ? 'pause' : 'play'; keys.shuffle.textContent = 'shuffle ' + D.set.shuffle; keys.shuffle.classList.toggle('on', D.set.shuffle !== 'off');
  keys.repeat.textContent = 'repeat ' + D.set.repeat; keys.repeat.classList.toggle('on', D.set.repeat !== 'off'); keys.fav.classList.toggle('on', !!s?.fav);
  if (!S.playing) for (const v of ['#vu-l', '#vu-r']) $(v).style.transform = 'scaleX(0)';
  drawTime();
}
let ply = null;
function drawPlaying(fresh) {
  const pg = $('#pg-playing');
  if (!ply) {
    ply = { s: [1, 2, 3].map((n) => el(`div.slab.s${n}`)), big: el('div.big'), sub: el('div.sub'), led: el('div.led', {}, ...Array.from({ length: 16 }, () => el('i'))), art: el('div') };
    ply.four = el('div.slab.s4', {}, el('div.words', {}, ply.big, ply.sub, ply.led)); ply.board = new Board({ name: () => S.q.name }); ply.cap = el('div.cap');
    ply.board.jump = (i) => { S.q.i += i; start(); };
    pg.append(el('div', { id: 'slabs' }, ...ply.s, ply.four), el('div.mainfield', {}, ply.cap, ply.board.node));
  }
  const s = song(); ply.four.querySelector('img')?.remove();
  if (!s) { ply.s[0].textContent = 'nothing playing'; ply.s[1].textContent = ply.s[2].textContent = ply.big.textContent = ply.sub.textContent = ''; ply.cap.textContent = ''; ply.board.set([], true); foot(); return; }
  if (fresh) { typewriter(ply.s[0], s.t); scramble(ply.s[1], s.a || '-', { force: true }); scramble(ply.s[2], s.label || s.al || '-', { force: true }); countTo(ply.big, Math.round(s.bpm), { from: 60, format: (n) => (s.bpm ? n : '-') }); }
  else { [s.t, s.a || '-', s.label || s.al || '-'].forEach((x, i) => { if (!i && ply.s[0]._tw) return; ply.s[i].textContent = x; }); ply.big.textContent = s.bpm ? Math.round(s.bpm) : '-'; }
  ply.sub.textContent = [`bpm   ${s.fam}${s.vibe ? ', ' + s.vibe : ''}`, `${s.al || '-'}${s.y ? ' ' + s.y : ''}`, s.tags?.slice(0, 5).join(', '), `played ${s.p}×`].filter(Boolean).join('\n');
  const i = el('img', { src: '/art/' + s.id, alt: '' }); i.onerror = () => i.remove(); ply.four.append(i);
  const rest = S.q.ids.slice(S.q.i, S.q.i + 2000); ply.cap.textContent = `up next, from ${S.q.name}`; ply.board.set(rest, fresh); foot();
}

// ---- visuals ----------------------------------------------------------------------------------------------------
let vis = null;
function drawVisuals() {
  if (!vis) { vis = new Visuals($('#canvas')); $('#canvas').ondblclick = () => document.body.classList.toggle('full'); }
  vis.set(D.set.visual); vis.palette(D.set.palette); vis.calm(!motion()); vis.start();
  clear($('#vis-tabs')).append(...VISUALS.map((v) => el('button.tab' + (v === D.set.visual ? '.on' : ''), { text: v, onclick: () => { D.set.visual = v; save(); drawVisuals(); } })),
    el('span.hint', { text: vis.info(D.set.visual) }), el('button.tab', { text: 'colours: ' + D.set.palette, onclick: () => { D.set.palette = D.set.palette === 'orange' ? 'signal' : 'orange'; save(); drawVisuals(); } }), el('button.tab', { text: 'only the picture', title: 'or double click; esc brings everything back', onclick: () => document.body.classList.add('full') }));
  foot();
}
function onSound(f) {
  $('#vu-l').style.transform = `scaleX(${Math.max(0, (f.l + 48) / 48)})`; $('#vu-r').style.transform = `scaleX(${Math.max(0, (f.r + 48) / 48)})`;
  if (S.page === 'playing' && ply) { const n = Math.round(Math.max(0, (Math.max(f.l, f.r) + 42) / 42) * 16); [...ply.led.children].forEach((c, i) => c.classList.toggle('f', i < n)); }
  if (S.page === 'visuals' && vis) vis.feed({ ...f, bands: Uint8Array.from(f.bands), wl: Int8Array.from(f.wl), wr: Int8Array.from(f.wr), beat: song()?.bpm || 0, t: S.t });
}

// ---- setup and the long jobs ------------------------------------------------------------------------------------
const unheard = () => S.songs.filter((s) => !S.heard[s.id]);
const unlabelled = () => S.songs.filter((s) => !s.label || s.fam === 'no genre');
function listen() { const ids = unheard().map((s) => s.id); if (!ids.length) return toast('every song has been listened to'); S.job.listen = { done: 0, total: ids.length }; ask('listen', { ids }); work(); redraw(); }
function lookUp() { const x = unlabelled(); if (!x.length) return toast('every song has a label and a genre'); S.job.labels = { done: 0, total: x.length, found: 0 }; ask('labels', { ids: x.map((s) => s.id), bare: x.filter((s) => s.fam === 'no genre').map((s) => s.id), token: D.set.token }); work(); redraw(); }
function work() { const { listen: a, labels: b } = S.job, pc = (j) => Math.floor((j.done / Math.max(1, j.total)) * 100) + ' %'; $('#h-work').textContent = [a && `listening ${pc(a)}`, b && `labels ${pc(b)}`].filter(Boolean).join('  '); }
let lastPrep = 0;
function progress(kind, e) {
  if (!S.job[kind]) return;
  Object.assign(kind === 'listen' ? S.heard : S.looked, e.new || {}); S.job[kind] = e.finished ? null : { done: e.done, total: e.total, now: e.now, found: e.found };
  if (e.finished || performance.now() - lastPrep > 20000) { lastPrep = performance.now(); prepare(); if (S.page !== 'playing' && !document.querySelector('#menu.on, input.name')) redraw(); }
  if (e.finished) toast(e.error ? `labels: ${e.error}` : kind === 'listen' ? 'all songs listened to' : 'labels looked up');
  work(); if (S.page === 'setup') drawSetup();
}
function drawSetup(fresh) {
  const pg = $('#pg-setup'); if (pg.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const n = S.songs.length, pc = (k) => `${spaced(k)} / ${spaced(n)}`, sq = (j) => { const f = Math.floor((j.done / Math.max(1, j.total)) * 40); return el('div.squares', {}, ...Array.from({ length: 40 }, (_, i) => el('i' + (i < f ? '.f' : '')))); };
  const job = (kind, label, fn, stop) => { const j = S.job[kind]; return j ? [row(`stop ${label}`, `${spaced(j.done)} / ${spaced(j.total)}`, () => { ask(stop); S.job[kind] = null; prepare(); work(); drawSetup(); }), sq(j), el('div.hint', { text: j.now || '' })] : [row(label, 'start', fn)]; };
  const token = el('input.edit', { type: 'password', value: D.set.token, placeholder: 'none', 'aria-label': 'discogs token', onchange: (e) => { D.set.token = e.target.value.trim(); save(); } });
  const flip = (l, v, fn) => row(l, v, () => { fn(); save(); look(); drawSetup(); });
  clear(pg).append(el('div.col', {}, el('div.head', { text: 'Tempo and vibe' }), row('songs with a bpm', pc(S.songs.filter((s) => s.bpm).length)), row('songs listened to', pc(n - unheard().length)), ...job('listen', 'listen to the songs', listen, 'listenStop'),
    el('div.hint', { text: 'reads a minute from the middle of each file, on this computer. a bpm written in the file always wins. the files are not changed. wrong? right click a song: double, half, genre, vibe.' }),
    el('div.head', { text: 'Labels' }), row('songs with a label', pc(S.songs.filter((s) => s.label).length)), row('songs with a genre', pc(S.songs.filter((s) => s.fam !== 'no genre').length)), ...job('labels', 'look up labels', lookUp, 'labelsStop'),
    el('div.row', {}, el('span.l', { text: 'discogs token' }), token),
    el('div.hint', { text: 'labels in the files come first. the rest is asked at bandcamp and musicbrainz, and at discogs if you give a token (discogs.com, settings, developers). artist and album names are sent there, nothing else. it asks politely and slowly; you can stop, and it goes on later where it was.' })),
  el('div.col', {}, el('div.head', { text: 'To the iPhone' }), el('div.hint', { text: 'send a playlist to Music and it appears there in the folder "warteschleife". then connect the phone, open it in Finder, tab music, choose selected playlists and tick that folder. from then on: send again here, sync there.' }),
    el('div.head', { text: 'Music' }), row('read the library again', `${spaced(n)} songs`, () => load(true)), row('read favourites again', S.favs.size, readFavs),
    el('div.head', { text: 'Look' }), flip('theme', D.set.theme, () => { D.set.theme = D.set.theme === 'dark' ? 'light' : 'dark'; }), flip('motion', D.set.motion ? 'on' : 'off', () => { D.set.motion = !D.set.motion; }),
    el('div.head', { text: 'Keys' }), ...[['play, pause', 'space'], ['next, previous', '⌘→ ⌘←'], ['search', '⌘F'], ['favourite', '⌘L'], ['shuffle mode', '⇧⌘S'], ['repeat mode', '⇧⌘R'], ['pages', '⌘1 to ⌘6'], ['song menu', 'right click']].map(([a, b]) => row(a, b))));
  if (fresh) rise(pg.querySelectorAll('.row')); foot();
}
const look = () => { document.body.dataset.theme = D.set.theme; setMotion(D.set.motion); };

// ---- pages, start, events ----------------------------------------------------------------------------------------
function go(p, fresh = p !== S.page) {
  shut(); document.body.classList.remove('full'); if (S.page === 'visuals' && p !== 'visuals') vis?.stop();
  S.page = p; const host = p === 'favourites' ? 'library' : p;
  for (const x of document.querySelectorAll('.page')) x.classList.toggle('on', x.id === 'pg-' + host);
  [...$('#tabs').children].forEach((t, i) => { t.classList.toggle('on', PAGES[i] === p); if (PAGES[i] === p) { $('#hline').style.left = t.offsetLeft + 'px'; $('#hline').style.width = t.offsetWidth + 'px'; } });
  scramble($('#h-pill'), `${PAGES.indexOf(p) + 1}/${PAGES.length}`); redraw(fresh); if (fresh && p !== 'visuals') blockwipe($('#main'));
}
function foot() { const s = song(); $('#f-left').textContent = `${spaced(S.songs.length)} songs`; $('#f-mid').textContent = s ? `${S.q.i + 1} of ${spaced(S.q.ids.length)} in ${S.q.name}` : ''; $('#f-right').textContent = 'warteschleife 1.0.0'; }
async function readFavs() { try { S.favs = new Set((await ask('favs')).filter((i) => S.byId.has(i))); for (const s of S.songs) s.fav = S.favs.has(s.id); S.ideas = C.suggest(S.songs); save(); redraw(); drawDeck(); } catch (e) { toast('favourites: ' + e.message); } }
async function load(again) {
  $('#h-work').textContent = 'reading the library';
  const r = await ask('load');
  const cur = song()?.id; S.songs = r.songs; S.byId = new Map(r.songs.map((s) => [s.id, s])); S.lists = r.lists; S.tagLabels = r.tagLabels;
  if (!again) { S.heard = r.heard; S.looked = r.labels; const st = r.state || {}; D = { ...D, ...st, set: { ...D.set, ...st.set } }; S.favs = new Set(D.favs); }
  look(); prepare(); S.ready = true;
  if (again) { for (const k of ['src', 'ids']) S.q[k] = S.q[k].filter((i) => S.byId.has(i)); S.q.i = S.q.ids.indexOf(cur); }
  else if (D.queue) { S.q = { ...D.queue, src: D.queue.src.filter((i) => S.byId.has(i)), ids: D.queue.ids }; const c = S.q.ids[S.q.i]; S.q.ids = S.q.ids.filter((i) => S.byId.has(i)); S.q.i = S.q.ids.indexOf(c); S.stopped = true; }
  work(); drawDeck(true); go(S.page, true); await readFavs();
}
const CMD = { play: () => !S.playing && toggle(), pause: () => S.playing && toggle(), toggle, next: () => step(1), prev: () => step(-1), shuffle: () => shuffleMode(), repeat: repeatMode, fav: () => { const b = { library: lib, favourites: lib, playlists: pls }[S.page]?.board, ids = b ? [...b.sel].map((i) => b.rows[i]) : []; const x = ids.length ? ids : song() ? [song().id] : []; if (x.length) setFav(x, !x.every((i) => S.favs.has(i))); }, search: () => { if (!['library', 'favourites'].includes(S.page)) go('library'); lib.search.focus(); lib.search.select(); } };
window.warte = (e) => {
  if (e.ev === 'sound') onSound(e);
  else if (e.ev === 'time') { S.t = e.t; if (e.t > 1) S.fails = 0; drawTime(); }
  else if (e.ev === 'song') { if (S.next >= 0 && S.q.ids[S.next] === e.id) S.q.i = S.next; S.t = 0; onSong(); }
  else if (e.ev === 'again') { S.t = 0; ahead(); }
  else if (e.ev === 'state') { if (S.playing !== e.playing) { S.playing = e.playing; drawDeck(); } }
  else if (e.ev === 'end') { S.playing = false; S.stopped = true; S.t = 0; drawDeck(); }
  else if (e.ev === 'fail') failed();
  else if (e.ev === 'listen' || e.ev === 'labels') progress(e.ev, e);
  else if (e.ev === 'cmd') { if (!S.ready) return; if (e.name.startsWith('page:')) go(e.name.slice(5)); else CMD[e.name]?.(); }
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { shut(); document.body.classList.remove('full'); if (document.activeElement === lib?.search) lib.search.blur(); }
  if (e.key === ' ' && !/INPUT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); toggle(); }
});
document.addEventListener('visibilitychange', () => ask('watch', { on: !document.hidden }));
for (const p of PAGES) $('#tabs').append(el('button.tab', { text: p, onclick: () => go(p) }));
buildDeck(); drawDeck(true);
window.app = { S, D: () => D, C, go, playList, addPlaylist, sendMany, idsOf, shuffleMode, listen, step, redraw, prepare };
load().then(() => { ask('volume', { v: D.set.vol }); drawVol(); ask('watch', { on: true }); window.loaded = true; }, (e) => { $('#h-work').textContent = ''; $('#main').append(el('div.empty', { text: 'the Music library could not be read.\n' + e.message })); });
