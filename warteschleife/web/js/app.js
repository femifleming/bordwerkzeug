// The interface. What a song is and how songs are sorted lives in core.js, motion in fx.js, pictures in visuals.js.
import * as C from './core.js';
import * as T from './taste.js';
import { THEMES, B, wear, readCover } from './themes.js';
import { drawRadio, tune, neural, feedRadio, lesson, forgetSongs } from './radio.js';
import { drawDiscover, goLook, stale } from './discover.js';
import { player, place, listen, sounding, artImg, artUrl, noArt, live, ctx, tempo } from './sound.js';
import * as L from './lands.js';
import { cover, links } from './onair.js';
import { sortable, ordered, sorted, style } from './ui.js';
import { TOP, SUBS, BOOT, hooks } from './pages.js';
import { meters } from './meters.js';
import { setScheme } from './ambient.js';
import { $, el, row, clear, scramble, typewriter, rise, grow, countTo, toast, spaced, setMotion, motion } from './fx.js';

const native = window.webkit?.messageHandlers?.warte, OLD = { save: (m) => ['data.write', { name: 'state', value: m.state }], saveNet: (m) => ['data.write', { name: 'net', value: m.net }], web: (m) => ['web.get', m] };
/** Asks for something to be done: names with a dot go to the helper, play and seek to the sound engine, the rest to the Mac shell. */
export const ask = async (op, more = {}) => {
  if (player[op]) return player[op]({ ...more, song: S.byId.get(more.id) });
  if (OLD[op]) [op, more] = OLD[op](more);
  const r = op.includes('.') || !native ? await (await fetch('/op', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...more, op: op.includes('.') ? op : 'host.' + op }) })).json() : JSON.parse(await native.postMessage({ op, ...more }));
  if (r && r.error) throw new Error(r.error);
  return r;
};
export { hooks };
const S = { songs: [], byId: new Map(), heard: {}, looked: {}, tagLabels: {}, lists: [], crates: [], others: [], favs: new Set(), ideas: [], page: 'library',
  filter: { library: {}, favourites: { fav: true } }, editing: null, seed: 1, ready: false,
  q: { src: [], ids: [], i: -1, name: '' }, next: -1, playing: false, t: 0, fails: 0, job: { listen: null, labels: null, lands: null }, lands: {} };
let D = { playlists: [], own: {}, favs: [], unsent: {}, set: { motion: true, theme: 'dark', token: '', vol: 0.8, shuffle: 'off', repeat: 'off', visual: 'flow', palette: 'signal', scheme: 'flight', auto: true, tour: false, idle: true, idleMin: 10, tabs: {}, sorts: {} }, queue: null, log: [], weekly: null, finds: null };
const state = () => D;
export { S, state as D };

let saving = 0;
export const save = () => { clearTimeout(saving); saving = setTimeout(() => ask('save', { state: { ...D, favs: [...S.favs] } }).catch((e) => toast('not saved: ' + e.message)), 300); };
export const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const fine = (s) => clock(s) + '.' + String(Math.floor((Math.max(0, s) % 1) * 1000)).padStart(3, '0');
export const long = (ids) => { const m = Math.round(ids.reduce((n, i) => n + (S.byId.get(i)?.ms || 0), 0) / 60000); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
const newSeed = () => (Math.random() * 1e9) | 0;
export const song = () => S.byId.get(S.q.ids[S.q.i]);

// ---- songs -----------------------------------------------------------------------------------------------------
export function prepare() {
  const labels = { ...S.looked };
  for (const [id, label] of Object.entries(S.tagLabels)) labels[id] = { genres: [], ...labels[id], label };   // the file knows best
  C.prepare(S.songs, S.heard, labels, S.favs, D.own); C.prepare(S.others, S.heard, labels, S.favs, D.own);
  const from = new Map(); for (const s of S.songs) { let c = from.get(s.a); if (c === undefined) from.set(s.a, (c = L.of(s.a, S.lands))); s.land = c; }
  S.ideas = C.suggest(S.songs); S.taste = T.learn(S.songs, D.log); for (const k in T.count) delete T.count[k]; stale(); forgetSongs();
}
const M = {}, OWN = { library: drawLibrary, favourites: drawLibrary, playlists: drawPlaylists, radio: drawRadio, discover: drawDiscover, playing: (f) => drawPlaying(f), setup: (f) => drawSetup(f) };
export const redraw = (fresh = false) => { if (!S.ready) return; if (OWN[S.page]) OWN[S.page](fresh); else M[S.page]?.draw?.($('#pg-' + S.page), fresh); };

// ---- the board: only the rows in sight exist --------------------------------------------------------------------
const HEADS = [['', (s) => (s.fav ? 1 : 0)], ['label', (s) => s.label], ['genre', (s) => s.fam], ['artist', (s) => s.a], ['bpm', (s) => s.bpm], ['title', (s) => s.t], ['vibe', (s) => s.vibe], ['album', (s) => s.al], ['time', (s) => s.ms]];
export class Board {
  constructor({ menu, name }) {
    this.rows = []; this.sel = new Set(); this.anchor = -1; this.name = name; this.more = menu; this.pool = new Map(); this.H = 28;
    this.head = el('div.bhead'); this.by = null; this.heads();
    this.tall = el('div.tall'); this.scroll = el('div.bscroll', { tabindex: '0', role: 'listbox', 'aria-label': 'songs' }, this.tall);
    this.node = el('div.board', {}, this.head, this.scroll);
    this.scroll.addEventListener('scroll', () => this.paint()); new ResizeObserver(() => this.paint()).observe(this.scroll);
    this.scroll.addEventListener('keydown', (e) => this.key(e));
  }
  heads() { clear(this.head).append(...HEADS.map(([t], i) => el('span.act', { text: (t || '■') + (this.by?.[0] === i ? (this.by[1] > 0 ? ' ▲' : ' ▼') : ''), title: 'sort', onclick: () => { this.by = this.by?.[0] !== i ? [i, 1] : this.by[1] > 0 ? [i, -1] : null; this.heads(); this.set(this.src, true); } }))); }
  set(ids, fresh) { this.src = ids; if (this.by) ids = sorted(ids, (id) => HEADS[this.by[0]][1](S.byId.get(id)), this.by[1]); this.rows = ids; this.sel = new Set([...this.sel].filter((i) => ids[i])); if (fresh) { this.sel.clear(); this.scroll.scrollTop = 0; } this.tall.style.height = ids.length * this.H + 'px'; this.wipe(); this.paint(); if (fresh) this.flap(); }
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
      el('span.f', { text: s.fav ? '■' : '' }), el('span.d', { text: s.label }), el('span.d', { text: s.fam }), el('span', { text: s.a || '-' }), el('span.d', { text: s.bpm ? Math.round(s.bpm) : '-' }), el('span', { text: s.t || '-' }), el('span.d', { text: s.vibe }), el('span.d', { text: s.al }), el('span.d', { text: clock(s.ms / 1000) }));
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
  flap() { for (const [, r] of [...this.pool].slice(0, 26)) for (const k of [3, 5]) scramble(r.children[k], r.children[k].textContent, { force: true }); }
}

// ---- menus -----------------------------------------------------------------------------------------------------
export function menu(e, items) {
  const m = clear($('#menu'));
  for (const it of items) if (it) m.append(typeof it === 'string' ? el('div.cap', { text: it }) : row(it[0], it[1] ?? '', () => { shut(); it[2](); }));
  m.classList.add('on');
  const r = m.getBoundingClientRect(), at = e.currentTarget?.getBoundingClientRect?.(), x = e.clientX || at?.left || 0, y = e.clientY || at?.bottom || 0;
  m.style.left = Math.max(0, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(0, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
const shut = () => $('#menu').classList.remove('on');
addEventListener('mousedown', (e) => { if (!e.target.closest('#menu')) shut(); }, true);

export function songMenu(e, ids, board) {
  const s = S.byId.get(ids[0]), one = ids.length === 1, pl = board.list;
  const own = (key, v) => { for (const id of ids) { const o = D.own[id] ||= {}; if (v === null) delete o[key]; else o[key] = typeof v === 'function' ? v(S.byId.get(id)) : v; if (!Object.keys(o).length) delete D.own[id]; } prepare(); save(); redraw(); };
  const at = { clientX: e.clientX, clientY: e.clientY }; menu(e, [one ? s.t.toLowerCase().slice(0, 40) : ids.length + ' songs',
    ['play', 'enter', () => playList(one ? board.rows : ids, board.name(), ids[0])], ['play next', '', () => enqueue(ids, true)], ['play last', '', () => enqueue(ids, false)],
    ['more like this', 'bpm, genre', () => likeThis(s)], one && ['radio like this', '', () => tune('song:' + s.id)], one && ['artist radio', s.a.slice(0, 18), () => tune('artist:' + s.a)], one && s.label && ['label radio', s.label.slice(0, 18), () => tune('label:' + T.labelKey(s))],
    [ids.every((i) => S.favs.has(i)) ? 'not a favourite' : 'favourite', '⌘L', () => setFav(ids, !ids.every((i) => S.favs.has(i)))],
    ...(one ? goTo(s) : []),
    'put in a playlist', ...D.playlists.filter((p) => p.kind === 'fixed').map((p) => [p.name, p.ids.length, () => { p.ids.push(...ids.filter((i) => !p.ids.includes(i))); save(); toast(`in ${p.name}`); redraw(); spread(p); }]),
    ['new playlist', '+', () => addPlaylist({ kind: 'fixed', name: one ? 'new playlist' : 'new playlist', ids: [...ids] }, true)],
    ...hooks.songMenu.flatMap((f) => f(ids.map((i) => S.byId.get(i)), at) || []),
    pl?.kind === 'fixed' && ['take out of this playlist', '', () => { const x = new Set(ids); pl.ids = pl.ids.filter((i) => !x.has(i)); save(); redraw(); spread(pl); }],
    'correct', ['bpm is double', s.bpm ? Math.round(s.bpm * 2) : '', () => own('bpm', (x) => x.bpm * 2)], ['bpm is half', s.bpm ? Math.round(s.bpm / 2) : '', () => own('bpm', (x) => x.bpm / 2)],
    ['genre', s.fam, () => menu(at, ['genre', ...C.FAMILIES.map((f) => [f, '', () => own('fam', f)])])], ['vibe', s.vibe, () => menu(at, ['vibe', ...C.VIBES.map((v) => [v, '', () => own('vibe', v)])])],
    ids.some((i) => D.own[i]) && ['forget corrections', '', () => { for (const i of ids) delete D.own[i]; prepare(); save(); redraw(); }],
    one && ['show in finder', '', () => ask('reveal', { id: s.id })]]);
}
/** the library with only these songs; one that is in rekordbox and not in Music is looked for there too */
function show(rule, s) { S.filter.library = { ...rule, ...(s && !C.inMusic(s.id) ? { all: true } : {}) }; S.editing = null; go('library', true); }
function goTo(s) {
  const first = L.lead(s.a), names = [s.a, first !== s.a && S.songs.some((x) => x.a === first) && first].filter(Boolean);
  return [s.al && ['go to album', s.al, () => show({ albums: [C.albumKey(s)], order: 'album' }, s)], s.a && ['go to artist', s.a, () => show({ artists: names, order: 'album' }, s)],
    s.label && ['go to label', s.label, () => show({ labels: [s.label], order: 'album' }, s)], s.a && ['go to country', s.land || 'look up', () => goLand(s)]].filter(Boolean);
}
async function goLand(s) {
  if (!s.land) {
    const [name] = L.open([s], S.lands); if (!name) return toast('no country is known for ' + s.a); toast('asking musicbrainz about ' + name);
    try { await L.askAll((url) => ask('web.get', { url }), [name], (now) => { Object.assign(S.lands, now); }); } catch (e) { return toast(e.message); }
    ask('data.write', { name: 'lands', value: S.lands }).catch((e) => toast(e.message)); prepare(); if (!s.land) return toast('musicbrainz does not say where ' + name + ' is from');
  }
  show({ lands: [s.land] }, s);
}
/** right click on the cover of what is heard, in the bar and on the now page */
function coverMenu(e) {
  e.preventDefault(); const s = song(), x = S.air, at = { clientX: e.clientX, clientY: e.clientY };
  if (x) { const find = (q) => () => show({ q }); return menu(at, [(x.t || x.station).toLowerCase().slice(0, 40), x.a && ['go to artist', x.a, find(x.a)], x.al && ['go to album', x.al, find(x.al)], x.t && 'find this song', ...(x.t ? links(x.a, x.t).map(([n, url]) => [n, '', () => ask('open', { url })]) : [])]); }
  if (s) menu(at, [s.t.toLowerCase().slice(0, 40), ...goTo(s), ['more', '', () => songMenu(at, [s.id], { rows: S.q.ids, name: () => S.q.name })]]);
}
function likeThis(s) {
  const rule = { fams: [s.fam], order: 'mixed', limit: 100 };
  if (s.bpm) rule.bpm = [Math.floor(s.bpm * 0.96), Math.ceil(s.bpm * 1.04)];
  S.filter.library = rule; S.editing = null; go('library', true);
}
export async function setFav(ids, on) {
  const word = on ? 'favourite' : 'no favourite any more';
  for (const id of ids) { on ? S.favs.add(id) : S.favs.delete(id); const s = S.byId.get(id); if (s) s.fav = on; if (C.inMusic(id)) D.unsent[id] = on; }
  redraw(); drawDeck(); save();
  if (!ids.some(C.inMusic)) return toast(word);
  try { await sendFavs(); toast(word + ', in Music too'); } catch (e) { toast(`${word} here. Music did not take it yet: ${e.message}`); }
}
/** what Music refuses stays in D.unsent and goes again the next time the favourites are read */
async function sendFavs() {
  let bad;
  for (const id of Object.keys(D.unsent)) {
    if (!(id in D.unsent)) continue; const on = D.unsent[id];   // read now: it may have changed while the one before was on its way
    try { if (S.byId.has(id)) await ask('fav', { id, on }); if (D.unsent[id] === on) delete D.unsent[id]; } catch (e) { bad = e; }
  }
  save(); if (bad) throw bad;
}
/** the button marks what is heard: a song of the library, or the one on the air, which goes to the kept finds */
const airKept = () => D.finds?.kept.find((k) => k.artist === S.air.a && k.title === S.air.t);
function favNow() {
  if (!S.air) { const s = song(); if (s) setFav([s.id], !S.favs.has(s.id)); return; }
  const x = S.air; if (!x.t) return toast('this station does not say what it plays');
  const f = (D.finds ||= { at: 0, items: [], gone: [], kept: [] }), k = airKept();
  if (k) f.kept.splice(f.kept.indexOf(k), 1); else f.kept.unshift({ artist: x.a, title: x.t, link: x.url || links(x.a, x.t)[0][1], why: 'heard on ' + x.station, kind: 'air' });
  save(); drawDeck(); toast(k ? 'taken out of the kept songs' : 'kept, see discover');
}

// ---- library and favourites -------------------------------------------------------------------------------------
let lib = null;
function drawLibrary(fresh) {
  const pg = $('#pg-library'), f = S.filter[S.page];
  if (!lib) {
    lib = { side: el('aside.side'), flip: el('aside.side.flip'), name: el('div.name'), num: el('div.num'), sub: el('div.sub'), acts: el('div.acts'), found: [], open: false };
    lib.search = el('input.search', { type: 'text', placeholder: 'search', spellcheck: 'false', 'aria-label': 'search', oninput: () => { S.filter[S.page].q = lib.search.value; clearTimeout(lib.wait); lib.wait = setTimeout(() => drawLibrary(), 120); } });
    lib.facets = el('div'); lib.facets2 = el('div'); lib.side.append(lib.search, lib.facets); lib.flip.append(lib.facets2);
    lib.board = new Board({ name: () => title(S.filter[S.page]) });
    pg.append(lib.side, el('div.mainfield', {}, el('div.top', {}, lib.num, lib.name, lib.sub), lib.acts, lib.board.node), lib.flip);
  }
  if (document.activeElement !== lib.search) lib.search.value = f.q || '';
  const found = lib.found = C.select(f.fav || f.all ? [...S.songs, ...S.others] : S.songs, { order: 'artist', ...f }, S.seed), ids = found.map((s) => s.id);
  const songs = (n) => spaced(n) + ' songs'; if (fresh) { scramble(lib.name, title(f), { force: true }); countTo(lib.num, ids.length, { format: songs }); } else { lib.name.textContent = title(f); cancelAnimationFrame(lib.num._count || 0); lib.num.textContent = songs(ids.length); }
  lib.sub.textContent = long(ids);
  const set = (k, v) => { if (v === undefined) delete f[k]; else f[k] = v; drawLibrary(true); };
  const pickOne = (k, cap, opts) => (e) => menu(e, [cap, ...opts.map(([l, v]) => [l, '', () => set(k, v)])]);
  const active = Object.keys(f).some((k) => !['order', 'fav', 'all'].includes(k) && (Array.isArray(f[k]) ? f[k].length : f[k]));
  clear(lib.acts).append(...[row('play', '', () => playList([...lib.board.rows], title(f))), row('shuffle', D.set.shuffle === 'off' ? 'all' : D.set.shuffle, () => { if (D.set.shuffle === 'off') D.set.shuffle = 'all'; playList(ids, title(f)); }),
    row('order', f.order || 'artist', pickOne('order', 'order', ['artist', 'title', 'album', 'label', 'added', 'plays', 'bpm up', 'bpm down', 'arc', 'mixed'].map((o) => [o, o]))),
    row('at most', f.limit || 'all', pickOne('limit', 'how many songs', [['all', undefined], ...[25, 50, 100, 200, 500].map((n) => [String(n), n])])),
    f.order === 'mixed' || f.limit ? row('mix again', '', () => { S.seed = newSeed(); drawLibrary(true); }) : null,
    S.editing ? row('save the rules', S.editing.name, () => { S.editing.rule = structuredClone(f); S.editing.seed = S.seed; const p = S.editing; S.editing = null; save(); open(p); }) : null,
    row('smart playlist', '+', () => { addPlaylist({ kind: 'smart', name: C.nameFor(f), rule: structuredClone(f), seed: S.seed }); }),
  ].filter(Boolean));
  lib.active = active;
  drawFacets(f, fresh); lib.board.set(ids, fresh);
  if (!ids.length) lib.board.tall.append(el('div.empty', { text: S.page === 'favourites' && !S.favs.size ? 'no favourites yet.\nMark a song with ⌘L here, or with the star in Music.' : 'nothing fits all of this.' })); else lib.board.tall.querySelector('.empty')?.remove();
  foot();
}
const title = (f) => { const n = C.nameFor(f); return Object.keys(f).some((k) => !['order', 'all'].includes(k) && f[k] !== undefined) ? n : 'everything'; };
function drawFacets(f, fresh) {
  const x = C.facets(S.songs, f), left = el('div'), right = el('div');
  const list = (box, cap, key, rows, max) => {
    if (!rows.length) return;
    const on = f[key] || [], shown = rows.filter(([n], i) => i < max || on.includes(n)), top = Math.max(...rows.map((r) => r[1]), 1);
    box.append(el('div.cap', {}, el('span', { text: cap })));
    for (const [n, c] of shown) {
      const r = row(n, spaced(c), () => { const v = on.includes(n) ? on.filter((y) => y !== n) : [...on, n]; if (v.length) f[key] = v; else delete f[key]; drawLibrary(true); }, { cls: on.includes(n) ? 'on' : '' });
      r.append(el('i.under', { style: `width:${(c / top) * 88}%` })); box.append(r);
    }
    if (rows.length > max) box.append(row('more', rows.length - shown.length, (e) => menu(e, [cap, ...rows.slice(max, max + 300).map(([n, c]) => [n, c, () => { f[key] = [...on, n]; drawLibrary(true); }])])));
  };
  // a range is chosen by dragging over its histogram; the last cell counts as the end of the range when `wide` is 1
  const range = (box, cap, key, counts, from, wide, scale) => {
    const top = Math.max(...counts, 1), r0 = f[key], end = wide > 1 ? wide : 0, lit = (v, lo, hi) => v >= lo && (end ? v < hi : v <= hi), note = el('span', { text: r0 ? `${r0[0]} to ${r0[1]}` : 'drag to choose' });
    const hist = el('div.hist', { role: 'group', 'aria-label': cap + ' range' }, ...counts.map((n, i) => el('i' + (r0 && lit(from + i * wide, ...r0) ? '.in' : ''), { style: `height:${(n / top) * 100}%` })));
    const at = (e) => { const r = hist.getBoundingClientRect(); return from + Math.max(0, Math.min(64, Math.floor(((e.clientX - r.left) / r.width) * 65))) * wide; };
    hist.onpointerdown = (e) => {
      const a = at(e); let b = a; hist.setPointerCapture(e.pointerId);
      const show = () => { const lo = Math.min(a, b), hi = Math.max(a, b) + end; [...hist.children].forEach((c, i) => c.classList.toggle('in', lit(from + i * wide, lo, hi))); note.textContent = `${lo} to ${hi}`; return [lo, hi]; };
      hist.onpointermove = (m) => { b = at(m); show(); };
      hist.onpointerup = () => { hist.onpointermove = hist.onpointerup = null; f[key] = show(); if (a === b && end) f[key] = [a - 3, a + 3]; drawLibrary(true); };
    };
    box.append(el('div.cap', {}, el('span', { text: cap }), note), hist, el('div.scale', {}, ...scale.map((n) => el('span', { text: n }))));
    if (r0) box.append(row('any ' + cap, '', () => { delete f[key]; drawLibrary(true); }));
  };
  range(left, 'bpm', 'bpm', x.hist, 60, 2, [60, 90, 120, 150, 190]); list(left, 'genre', 'fams', x.fams, 24);
  right.append(row(lib.active ? 'clear the choice' : 'choose on both sides', '', lib.active ? () => { S.filter[S.page] = S.page === 'favourites' ? { fav: true } : {}; S.editing = null; drawLibrary(true); } : null, { cls: 'reset' }));
  const y0 = C.NEWEST - 64; range(right, 'years', 'years', x.years, y0, 1, [0, 16, 32, 48, 64].map((n) => y0 + n));
  list(right, 'vibe', 'vibes', x.vibes, 7); list(right, 'label', 'labels', x.labels, x.vibes.length ? 12 : 18);
  right.append(el('div.cap', {}, el('span', { text: 'also' })));
  const flip = (l, k) => row(l, f[k] ? 'on' : 'off', () => { if (f[k]) delete f[k]; else f[k] = true; drawLibrary(true); }, { cls: f[k] ? 'on' : '' });
  if (S.page === 'library') right.append(flip('favourites', 'fav'));
  right.append(flip('never played', 'unplayed'),
    row('added', f.days ? `last ${f.days} d` : 'any time', (e) => menu(e, ['added in the last', ['any time', '', () => { delete f.days; drawLibrary(true); }], ...[7, 30, 90, 365].map((d) => [d + ' days', '', () => { f.days = d; drawLibrary(true); }])])));
  for (const [side, host, box] of [[lib.side, lib.facets, left], [lib.flip, lib.facets2, right]]) { const y = side.scrollTop; host.replaceChildren(box); side.scrollTop = y; if (fresh && motion()) grow(box.querySelectorAll('.under'), { ms: 260, step: 8 }); }
}

// ---- playlists --------------------------------------------------------------------------------------------------
let pls = null, openList = null;
const idsOf = (p) => (p.kind === 'smart' ? C.select(S.songs, { order: 'artist', ...p.rule }, p.seed || 1).map((s) => s.id) : p.ids.filter((i) => S.byId.has(i)));
export function addPlaylist(p, stay) {
  p.id = 'p' + Date.now().toString(36) + newSeed().toString(36); let n = p.name, k = 2;
  while (D.playlists.some((x) => x.name === p.name)) p.name = `${n} ${k++}`;
  D.playlists.unshift(p); save(); toast(`playlist ${p.name}`); if (!stay) open(p); else redraw();
}
const open = (p) => { openList = p; go('playlists', true); };
function drawPlaylists(fresh) {
  if (!pls) {
    pls = { side: el('aside.side'), flip: el('aside.side.flip'), top: el('div.top'), acts: el('div.acts') };
    pls.board = new Board({ name: () => openList?.name || '' }); pls.none = el('div.empty', { text: 'choose a playlist: yours are on the left, suggestions and those from Music on the right.\nThe suggestions are made from what is in your library; press keep to make one yours.' });
    $('#pg-playlists').append(pls.side, el('div.mainfield', {}, pls.top, pls.acts, pls.none, pls.board.node), pls.flip);
  }
  const y = pls.side.scrollTop, y2 = pls.flip.scrollTop; clear(pls.side); clear(pls.flip);
  const item = (p, n, side = pls.flip) => side.append(row(p.name, n, () => { openList = p; drawPlaylists(true); }, { cls: openList === p ? 'on' : '' }));
  pls.side.append(el('div.cap', { text: 'yours' }));
  if (!D.playlists.length) pls.side.append(el('div.hint', { text: 'none yet' }));
  for (const p of D.playlists) item(p, p.kind === 'smart' ? 'smart' : p.ids.length, pls.side);
  if (D.playlists.length) pls.side.append(row('send all to Music', '>', () => sendMany(D.playlists)));
  pls.flip.append(el('div.cap', { text: 'suggested' })); for (const p of S.ideas) { p.kind = 'smart'; p.idea = true; item(p, p.n); }
  pls.flip.append(el('div.cap', { text: 'from Music' })); for (const p of S.lists) { p.kind = 'music'; item(p, p.ids.length); }
  if (S.crates.length) pls.flip.append(el('div.cap', { text: 'from rekordbox' })); for (const p of S.crates) item(p, p.ids.length);
  pls.side.scrollTop = y; pls.flip.scrollTop = y2;
  const p = openList; pls.none.style.display = p ? 'none' : ''; pls.top.style.display = pls.acts.style.display = pls.board.node.style.display = p ? '' : 'none';
  if (!p) { foot(); return; }
  const ids = idsOf(p), mine = D.playlists.includes(p), name = el('div.name'), num = el('div.num');
  const songs = (n) => spaced(n) + ' songs'; clear(pls.top).append(num, name, el('div.sub', { text: long(ids) + (p.away ? ` · ${spaced(p.away)} songs are not on this computer` : '') }));
  if (fresh) { typewriter(name, p.name); countTo(num, ids.length, { format: songs }); } else { name.textContent = p.name; num.textContent = songs(ids.length); }
  const rename = () => { const i = el('input.name', { value: p.name, 'aria-label': 'name' }); name.replaceWith(i); i.focus(); i.select(); let end = false; const done = (ok) => { if (end) return; end = true; if (ok && i.value.trim()) { p.name = i.value.trim(); save(); } drawPlaylists(); }; i.onblur = () => done(true); i.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); }; };
  clear(pls.acts).append(...[row('play', '', () => playList([...pls.board.rows], p.name)), row('shuffle', D.set.shuffle === 'off' ? 'all' : D.set.shuffle, () => { if (D.set.shuffle === 'off') D.set.shuffle = 'all'; playList(ids, p.name); }),
    p.idea ? row('keep', '+', () => addPlaylist({ kind: 'smart', name: p.name, rule: structuredClone(p.rule), seed: newSeed() })) : null,
    p.kind === 'music' ? row('copy to yours', '+', () => addPlaylist({ kind: 'fixed', name: p.name, ids: [...ids] })) : null,
    mine ? row('send to Music', p.sent ? (p.sentIds === sign(ids) ? 'up to date' : 'changed') : '>', () => sendMany([p])) : null,
    mine && p.kind === 'smart' ? row('rules', C.nameFor(p.rule), () => { S.filter.library = structuredClone(p.rule); S.seed = p.seed || 1; S.editing = p; go('library', true); }) : null,
    mine && p.kind === 'smart' && (p.rule.limit || p.rule.order === 'mixed') ? row('mix again', '', () => { p.seed = newSeed(); save(); drawPlaylists(true); }) : null,
    mine ? row('rename', '', rename) : null, mine ? row('remove', 'only here', () => { const i = D.playlists.indexOf(p); D.playlists.splice(i, 1); openList = null; save(); drawPlaylists(); toast(`removed ${p.name}; in Music it stays`); }) : null].filter(Boolean));
  pls.board.list = p; pls.board.set(ids, fresh); foot();
}
export const sign = (ids) => { let h = ids.length; for (const i of ids) for (let k = 8; k < 16; k++) h = (h * 31 + i.charCodeAt(k)) | 0; return h; };
let sending = false, note = '';
const say = (t) => { note = t; foot(); };
/** Playlists that were sent once follow their rules in Music too, whenever Music is open. */
function keepUp() {
  if (!D.set.auto || !S.music || sending) return;
  const list = [...D.playlists.filter((p) => p.kind === 'smart'), D.weekly].filter((p) => p?.sent && p.sentIds !== sign(idsOf(p)) && idsOf(p).length); if (list.length) sendMany(list);
}
/** a playlist that changed goes on to Music (once it was sent there, or when sending is on) and to the rekordbox xml */
export function spread(p) { if (p.sent || D.set.auto) sendMany([p]); toRekordbox(); }
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** every playlist made here, as the xml rekordbox imports: under "warteschleife" in rekordbox's imported library */
export function rekordboxXml(lists, byId) {
  const key = new Map(), tracks = [], nodes = lists.map((p) => { const ids = idsOf(p).filter((i) => byId.get(i)?.path); for (const i of ids) if (!key.has(i)) { key.set(i, key.size + 1); const x = byId.get(i); tracks.push(`<TRACK TrackID="${key.get(i)}" Name="${esc(x.t)}" Artist="${esc(x.a)}" Album="${esc(x.al)}" Genre="${esc(x.g)}" TotalTime="${Math.round((x.ms || 0) / 1000)}"${x.bpm ? ` AverageBpm="${(+x.bpm).toFixed(2)}"` : ''} Location="file://localhost${esc(encodeURI(x.path.normalize('NFC')).replace(/#/g, '%23').replace(/\?/g, '%3F'))}"/>`); }
    return `<NODE Name="${esc(p.name)}" Type="1" KeyType="0" Entries="${ids.length}">${ids.map((i) => `<TRACK Key="${key.get(i)}"/>`).join('')}</NODE>`; });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="warteschleife" Version="2.14.0" Company=""/><COLLECTION Entries="${tracks.length}">${tracks.join('')}</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Type="0" Name="warteschleife" Count="${nodes.length}">${nodes.join('')}</NODE></NODE></PLAYLISTS></DJ_PLAYLISTS>\n`;
}
let rbSoon = 0;
function toRekordbox() { clearTimeout(rbSoon); rbSoon = setTimeout(() => ask('rekordbox.xml', { xml: rekordboxXml(D.playlists.filter((p) => p.kind === 'fixed' || p.kind === 'smart'), S.byId) }).catch((e) => toast('rekordbox xml: ' + e.message)), 1500); }
export async function sendMany(list) {
  if (sending) return toast('still sending'); sending = true;
  try {
    for (const p of list) {
      const ids = idsOf(p); say(`to Music: ${p.name}`);
      const few = C.lone(S.songs), r = await ask('send', { name: p.name, ids: ids.map((i) => C.inMusic(i) ? i : S.byId.get(i)?.path).filter(Boolean), lone: ids.filter((i) => few.has(i)).map((i) => S.byId.get(i).path), musicId: p.musicId || '' }); // a song only rekordbox knows goes as its file: Music adds it to the library
      p.musicId = r.id; p.sent = Date.now(); p.sentIds = sign(ids); save();
      toast((r.count === ids.length ? `${p.name}: ${r.count} songs in Music` : `${p.name}: ${r.count} of ${ids.length} songs arrived in Music`) + (r.compiled ? `, ${r.compiled} in the album ${p.name} (singles)` : ''));
    }
  } catch (e) { toast('Music: ' + e.message); } finally { sending = false; work(); redraw(); }
}

// ---- playing ----------------------------------------------------------------------------------------------------
export function playList(ids, name, first) {
  if (!ids.length) return;
  const mode = D.set.shuffle; let src = [...ids];
  S.q = { src, name, ids: mode === 'off' ? src : order(src, mode, first), i: 0 };
  if (mode === 'off' && first) S.q.i = src.indexOf(first);
  start();
}
// a walk by tempo through the whole library would take long: 2 000 songs are days of music
function order(ids, mode, first) { let x = ids; if (mode === 'tempo' && ids.length > 2000) { x = C.shuffled(ids, S.byId, 'all', newSeed(), first).slice(0, 2000); } return C.shuffled(x, S.byId, mode, newSeed(), first); }
export async function start(t = 0, paused = false) {
  const s = song(); if (!s) return;
  if (await ask('play', { id: s.id, t, paused }) !== 1) return failed();
  S.t = t; S.playing = !paused; onSong();
}
function failed() {
  const s = song(); toast(`cannot play ${s ? s.t : 'this'}`);
  if (++S.fails > 5) { S.fails = 0; ask('stop'); S.playing = false; drawDeck(); return; }
  step(1, false);
}
function after() { const q = S.q; if (D.set.repeat === 'one') return q.i; return q.i + 1 < q.ids.length ? q.i + 1 : D.set.repeat === 'all' ? 0 : -1; }
export function ahead() { S.next = after(); ask('next', { id: S.q.ids[S.next] || '' }); const n = S.byId.get(S.q.ids[S.next]); if (n) artImg(n); }
export function step(d, chosen = true) {
  const q = S.q; if (!q.ids.length) return; if (d > 0 && chosen && S.t < 30) wrote(-1);
  if (d < 0 && S.t > 4) { S.t = 0; ask('seek', { t: 0 }); drawTime(); return; }
  let i = q.i + d; if (i >= q.ids.length) { if (D.set.repeat !== 'all') { ask('stop'); S.playing = false; drawDeck(); return; } i = 0; }
  q.i = Math.max(0, i); start();
}
export function toggle() {
  if (!song()) return playList(lib?.found.map((s) => s.id) || S.songs.map((s) => s.id), 'everything');
  if (S.playing) ask('pause'); else if (S.stopped) { S.stopped = false; start(); return; } else ask('resume');
  S.playing = !S.playing; drawDeck();
}
export function enqueue(ids, next) { const q = S.q; if (!song()) return playList(ids, 'queue'); if (next) q.ids.splice(q.i + 1, 0, ...ids); else q.ids.push(...ids); ahead(); toast(`${ids.length === 1 ? S.byId.get(ids[0]).t : ids.length + ' songs'} ${next ? 'next' : 'at the end'}`); if (S.page === 'playing') redraw(); }
function shuffleMode(m) {
  D.set.shuffle = m || { off: 'all', all: 'tempo', tempo: 'off' }[D.set.shuffle];
  const s = song(), q = S.q;
  if (s && !q.radio) { q.ids = D.set.shuffle === 'off' ? [...q.src] : order(q.src, D.set.shuffle, s.id); q.i = Math.max(0, q.ids.indexOf(s.id)); ahead(); }
  save(); drawDeck(); redraw(); toast({ off: 'in order', all: 'shuffle: everything, artists spread out', tempo: 'shuffle: the next song is always close in tempo' }[D.set.shuffle]);
}
function repeatMode() { D.set.repeat = { off: 'all', all: 'one', one: 'off' }[D.set.repeat]; if (song()) ahead(); save(); drawDeck(); }
// what was heard for half a minute or half its length, and what was skipped before that, is remembered to learn from
function wrote(v) { const s = song(); if (!s || S.noted) return; S.noted = true; D.log.push([s.id, Math.round(Date.now() / 1000), v]); if (D.log.length > 6000) D.log.splice(0, 1000); S.taste = T.learn(S.songs, D.log); save(); lesson(); }
function onSong() { S.stopped = false; S.noted = false; feedRadio(); ahead(); for (const f of hooks.song) try { f(song()); } catch (e) { console.error(e); } drawDeck(true); D.queue = { ...S.q }; save(); if (S.page === 'playing') drawPlaying(true); else if (S.page === 'radio') drawRadio(); else if (M[S.page]?.onSong) M[S.page].onSong(song()); else { lib?.board.now(); pls?.board.now(); } foot(); }

const keys = {};
function buildDeck() {
  const k = (side, id, label, fn) => { keys[id] = el('button', { text: label, onclick: fn }); keys[id].dataset.k = id; $('#d-keys-' + side).append(keys[id]); };
  k('l', 'fav', 'favourite', favNow); k('l', 'shuffle', '', () => shuffleMode()); k('l', 'prev', 'previous', () => step(-1)); k('m', 'play', 'play', toggle); k('r', 'next', 'next', () => step(1)); k('r', 'repeat', '', repeatMode); k('r', 'radio', 'radio', () => { if (S.q.radio) go('radio'); else if (song()) tune('song:' + song().id); else go('radio'); });
  // both sliders run from the middle outwards, on both sides at once
  const slide = (box, at, keyStep) => {
    box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); at(e); box.onpointermove = at; }; box.onpointerup = () => { box.onpointermove = null; };
    box.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); keyStep(d); } };
  };
  const x = (e, box) => { const r = box.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const seek = (t) => { const s = song(); if (!s) return; S.t = Math.max(0, Math.min(s.ms / 1000 - 1, t)); ask('seek', { t: S.t }); drawTime(); };
  slide($('#d-bar'), (e) => song() && seek((Math.abs(x(e, $('#d-bar')) - 0.5) * 2 * song().ms) / 1000), (d) => seek(S.t + d * 10));
  const vol = (v) => { D.set.vol = v < 0.03 ? 0 : Math.min(1, v); ask('volume', { v: D.set.vol }); save(); drawVol(); };
  slide($('#d-vol'), (e) => vol(1 - x(e, $('#d-vol'))), (d) => vol(D.set.vol + d / 20)); slide($('#d-vol2'), (e) => vol(x(e, $('#d-vol2'))), () => {});
}
function drawVol() { for (const b of ['#d-vol', '#d-vol2']) $(b).style.setProperty('--v', D.set.vol); $('#d-vol').setAttribute('aria-valuenow', Math.round(D.set.vol * 100)); }
function drawTime() {
  const s = S.air ? null : song(), dur = s ? s.ms / 1000 : 0, k = dur ? Math.min(1, S.t / dur) : 0, b = $('#d-bar');
  b.style.setProperty('--at', k.toFixed(5)); b.classList.toggle('some', !!s); const n = Math.round(k * 100); if (b._n !== n) { b._n = n; b.setAttribute('aria-valuenow', n); }
  $('#d-t0').textContent = s ? fine(S.t) : ''; $('#d-t1').textContent = s ? '-' + fine(Math.max(0, dur - S.t)) : '';
}
/** the world radio has another song, or stopped */
export function onAir() { drawDeck(true); if (S.page === 'playing') drawPlaying(true); }
const airArt = (x) => { const i = new Image(); i.alt = ''; i.onerror = () => { i.onerror = null; i.src = noArt({ al: x.station }); }; i.src = x.art || noArt({ al: x.station }); return i; };
/** the song's cover; where the file has none, one is looked up */
const art = (s) => artImg(s, (i) => cover(ask, s.a, s.t, D.set.token).then((c) => { if (c) i.src = c.art; }).catch(() => {}));
function drawDeck(fresh) {
  if (S.air) { const x = S.air; scramble($('#d-artist'), x.a || x.station); scramble($('#d-title'), x.t || x.station); if (fresh) clear($('#d-art')).append(airArt(x)); keys.play.textContent = 'play'; keys.fav.classList.toggle('on', !!airKept()); drawTime(); return; }
  const s = song();
  scramble($('#d-artist'), s ? s.a || '-' : 'nothing playing'); scramble($('#d-title'), s ? s.t : 'choose a song');
  if (fresh || !s) { const a = clear($('#d-art')); if (s) { const i = art(s); i.onload = () => { readCover(i); if (D.set.scheme === 'cover' && song()?.id === s.id) wear('cover', D.set.theme === 'dark'); }; a.append(i); } }
  keys.play.textContent = S.playing ? 'pause' : 'play'; keys.play.dataset.on = S.playing ? '1' : ''; keys.shuffle.textContent = 'shuffle ' + D.set.shuffle; keys.shuffle.classList.toggle('on', D.set.shuffle !== 'off');
  keys.repeat.textContent = 'repeat ' + D.set.repeat; keys.repeat.classList.toggle('on', D.set.repeat !== 'off'); keys.fav.classList.toggle('on', !!s && S.favs.has(s.id)); keys.radio.classList.toggle('on', !!S.q.radio);
  drawTime();
}
let ply = null;
/** the speed of songs, over the list of what played before */
function speedBox() {
  const say = (v) => (+v).toFixed(1) + ' %', out = el('span'), i = el('input', { type: 'range', min: 50, max: 150, step: 0.5, 'aria-label': 'speed', oninput: (e) => { out.textContent = say(e.target.value); }, onchange: (e) => set(e.target.value / 100) });   // set on release: each change is 0.2 s of silence in the web view
  const b = (text, title, f) => el('button.tab', { text, title, onclick: f }), keep = b('keep the pitch', 'off: the pitch goes along, as on a turntable', () => set(tempo.v, !tempo.keep));
  const show = () => { i.value = tempo.v * 100; out.textContent = say(i.value); keep.classList.toggle('on', tempo.keep); if (song()?.bpm && !S.air) ply.big.textContent = Math.round(song().bpm * tempo.v); }, set = (v, k) => { tempo.set(v, k); show(); };
  const box = el('div', {}, el('label.slide', { title: 'transitions rest while this is not 100 %' }, el('span', { text: 'speed' }), out, i), el('div.picks3', {}, keep, b('usual', 'back to 100 %', () => set(1)))); show(); return box;
}
function drawPlaying(fresh) {
  if (!ply) {
    ply = { s: [1, 2, 3].map((n) => el(`div.slab.s${n}`)), big: el('div.big'), l: el('div.sub.l'), r: el('div.sub.r'), cover: el('div.cover'), led: el('div.led', {}, ...Array.from({ length: 32 }, () => el('i'))), was: el('aside.side.flip'), next: el('aside.side') };
    $('#pg-playing').append(ply.was, el('div', { id: 'slabs' }, ...ply.s, el('div.slab.s4', {}, ply.cover, ply.l, ply.big, ply.r, ply.led)), ply.next);
  }
  const s = song(), q = S.q, set = (i, x) => { ply.s[i].textContent = x; }; clear(ply.cover); clear(ply.was).append(speedBox(), el('div.cap', { text: 'before' })); clear(ply.next).append(el('div.cap', { text: s ? `next, from ${q.name}` : 'next' }));
  if (S.air) {
    const x = S.air; typewriter(ply.s[0], x.t || x.station); scramble(ply.s[1], x.a || '-', { force: true }); scramble(ply.s[2], x.station, { force: true }); ply.big.textContent = 'on air'; ply.l.textContent = (x.tags || '').split(',').slice(0, 3).join('\n'); ply.r.textContent = [x.al, x.country].filter(Boolean).join('\n'); ply.cover.append(airArt(x));
    clear(ply.next).append(el('div.cap', { text: x.title ? 'find this song' : 'this station does not say what it plays' })); import('./pg-world.js').then((w) => { if (S.air === x) ply.next.append(...w.seek(x)); }); foot(); return;
  }
  if (!s) { set(0, 'nothing playing'); set(1, ''); set(2, ''); ply.big.textContent = ply.l.textContent = ply.r.textContent = ''; foot(); return; }
  if (fresh) { typewriter(ply.s[0], s.t); scramble(ply.s[1], s.a || '-', { force: true }); scramble(ply.s[2], s.label || s.al || '-', { force: true }); countTo(ply.big, Math.round(s.bpm * tempo.v), { from: 60, format: (n) => (s.bpm ? n : '-') }); }
  else { if (!ply.s[0]._tw) set(0, s.t); set(1, s.a || '-'); set(2, s.label || s.al || '-'); ply.big.textContent = s.bpm ? Math.round(s.bpm * tempo.v) : '-'; }
  ply.l.textContent = [s.fam, s.vibe || s.tags?.find((t) => t !== s.fam) || '-', `played ${s.p}×`].join('\n'); ply.r.textContent = [s.al || '-', s.y || '-', 'bpm' + (s.bpm ? '' : ' unknown')].join('\n');
  ply.cover.classList.toggle('record', !!D.set.record); ply.cover.append(D.set.record ? el('div.groove', {}, art(s)) : art(s)); // the cover as the label of a record that turns while the song plays
  const line = (k) => { const x = S.byId.get(q.ids[k]); if (!x) return null; const r = row(x.t || '-', '', () => { q.i = k; start(); }); r.append(el('div.what', { text: x.a || '-' })); r.classList.add('tall'); return r; };
  const n = q.ids.length, list = (from, to, d) => { const a = []; for (let k = from; k !== to && a.length < 60; k += d) if (k >= 0 && k < n) a.push(line(k)); else break; return a.filter(Boolean); };
  ply.was.append(...list(q.i - 1, -1, -1)); ply.next.append(...list(q.i + 1, n, 1)); if (fresh) { rise(ply.was.children); rise(ply.next.children); } foot();
}

// ---- every frame: meters, the clock, whatever the open page wants to hear ----------------------------------------
let before = 0;
function frame(ts) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (ts - before) / 1000 || 0.016); before = ts;
  if (ply) ply.cover.classList.toggle('turn', S.playing && S.page === 'playing');
  const f = sounding() ? listen() : null; meters(f, dt); if (S.playing && song()) { S.t = place(); drawTime(); } if (!f) return;
  if (S.page === 'playing' && ply) { const n = [f.l, f.r].map((v) => Math.round(Math.max(0, (v + 42) / 42) * 16)); [...ply.led.children].forEach((c, i) => c.classList.toggle('f', i < 16 ? 15 - i < n[0] : i - 16 < n[1])); }
  M[S.page]?.sound?.(f, S.t);
}
requestAnimationFrame(frame);

// ---- nobody here: back to the pictures ----------------------------------------------------------------------------
let touched = Date.now();
for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
setInterval(() => { if (D.set.idle && S.ready && sounding() && !['visuals', 'films'].includes(SUBS[S.page].top) && !document.querySelector('#menu.on') && Date.now() - touched > D.set.idleMin * 60000) go('visuals'); }, 5000);

// ---- setup and the long jobs ------------------------------------------------------------------------------------
const unheard = () => S.songs.filter((s) => !S.heard[s.id]);
const unlabelled = () => S.songs.filter((s) => !s.label || s.fam === 'no genre');
function hearTempo() { const songs = unheard().filter((s) => s.path).map((s) => [s.id, s.path, s.a + ' - ' + s.t]); if (!songs.length) return toast('every song has been listened to'); S.job.listen = { done: 0, total: songs.length }; ask('listen', { songs }).catch((e) => { S.job.listen = null; toast(e.message); work(); redraw(); }); work(); redraw(); }
function lookUp() { const x = unlabelled(); if (!x.length) return toast('every song has a label and a genre'); S.job.labels = { done: 0, total: x.length, found: 0 }; ask('labels', { ids: x.map((s) => s.id), bare: x.filter((s) => s.fam === 'no genre').map((s) => s.id), token: D.set.token }); work(); redraw(); }
async function findLands() {
  const names = L.open(S.songs, S.lands); if (!names.length) return toast('every artist has been asked'); const me = (S.job.lands = { done: 0, total: names.length }); let kept = 0, sad = ''; work(); drawSetup();
  const keep = () => ask('data.write', { name: 'lands', value: S.lands });
  try { await L.askAll((url) => ask('web.get', { url }), names, (now, done) => { Object.assign(S.lands, now); if (S.job.lands !== me) return false; me.done = done; if (done - kept >= 200) { kept = done; keep(); prepare(); } work(); if (S.page === 'setup') drawSetup(); }); } catch (e) { sad = e.message; }
  await keep(); if (S.job.lands === me) { S.job.lands = null; toast(sad || 'countries looked up'); } prepare(); work(); redraw();
}
function work() { const { listen: a, labels: b, lands: c } = S.job, pc = (j) => Math.floor((j.done / Math.max(1, j.total)) * 100) + ' %'; say([a && `listening ${pc(a)}`, b && `labels ${pc(b)}`, c && `countries ${pc(c)}`].filter(Boolean).join('  ')); }
let lastPrep = 0;
function progress(kind, e) {
  if (!S.job[kind]) return;
  Object.assign(kind === 'listen' ? S.heard : S.looked, e.new || {}); S.job[kind] = e.finished ? null : { done: e.done, total: e.total, now: e.now, found: e.found };
  if (e.finished || performance.now() - lastPrep > 20000) { lastPrep = performance.now(); prepare(); if (['library', 'favourites', 'playlists', 'setup'].includes(S.page) && !document.querySelector('#menu.on, input.name')) redraw(); }
  if (e.finished) toast(e.error ? `labels: ${e.error}` : kind === 'listen' ? 'all songs listened to' : 'labels looked up');
  work(); if (S.page === 'setup') drawSetup();
}
function drawSetup(fresh) {
  const pg = $('#pg-setup'); if (pg.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const n = S.songs.length, pc = (k) => `${spaced(k)} / ${spaced(n)}`, sq = (j) => { const f = Math.floor((j.done / Math.max(1, j.total)) * 40); return el('div.squares', {}, ...Array.from({ length: 40 }, (_, i) => el('i' + (i < f ? '.f' : '')))); };
  const job = (kind, label, fn, stop) => { const j = S.job[kind]; return j ? [row(`stop ${label}`, `${spaced(j.done)} / ${spaced(j.total)}`, () => { if (stop) ask(stop); S.job[kind] = null; prepare(); work(); drawSetup(); }), sq(j), el('div.hint', { text: j.now || '' })] : [row(label, 'start', fn)]; };
  const token = el('input.edit', { type: 'password', value: D.set.token, placeholder: 'none', 'aria-label': 'discogs token', onchange: (e) => { D.set.token = e.target.value.trim(); save(); } });
  const flip = (l, v, fn) => row(l, v, () => { fn(); save(); look(); drawSetup(); });
  clear(pg).append(el('div.col', {}, el('div.head', { text: 'Tempo and vibe' }), row('songs with a bpm', pc(S.songs.filter((s) => s.bpm).length)), row('songs listened to', pc(n - unheard().length)), ...job('listen', 'listen to the songs', hearTempo, 'listenStop'),
    el('div.hint', { text: 'reads a minute from the middle of each file, on this computer. a bpm written in the file always wins. the files are not changed. wrong? right click a song: double, half, genre, vibe.' }),
    el('div.head', { text: 'Labels' }), row('songs with a label', pc(S.songs.filter((s) => s.label).length)), row('songs with a genre', pc(S.songs.filter((s) => s.fam !== 'no genre').length)), ...job('labels', 'look up labels', lookUp, 'labelsStop'),
    el('div.row', {}, el('span.l', { text: 'discogs token' }), token),
    el('div.hint', { text: 'labels in the files come first. the rest is asked at bandcamp and musicbrainz, and at discogs if you give a token (discogs.com, settings, developers). artist and album names are sent there, nothing else. it asks politely and slowly; you can stop, and it goes on later where it was.' }),
    el('div.head', { text: 'Countries' }), row('songs with a country', pc(S.songs.filter((s) => s.land).length)), ...job('lands', 'look up countries', findLands),
    el('div.hint', { text: 'where the artists are from, for the map. artist names are sent to musicbrainz, nothing else. two artists with one name stay without a country.' })),
  el('div.col.flip', {}, el('div.head', { text: 'To the iPhone' }), el('div.hint', { text: 'send a playlist to Music and it appears there in the folder "warteschleife". then connect the phone, open it in Finder, tab music, choose selected playlists and tick that folder. from then on: send again here, sync there.' }),
    el('div.head', { text: 'Music' }), row('read the library again', `${spaced(n)} songs`, () => load(true)), row('read favourites again', S.favs.size, readFavs), flip('keep sent playlists up to date', D.set.auto ? 'on' : 'off', () => { D.set.auto = !D.set.auto; keepUp(); }),
    el('div.hint', { text: 'new songs and play counts arrive by themselves. while Music is open, smart playlists and the discover weekly that you sent before are filled anew there when they change.' }),
    el('div.head', { text: 'Look' }), el('div.swatches', {}, ...Object.entries(THEMES).map(([n, t]) => { const c = t[D.set.theme === 'dark' ? 0 : 1]; return el('button' + (n === D.set.scheme && !B.current ? '.on' : ''), { onclick: () => { D.set.scheme = n; if (n === 'mono') D.set.palette = 'mono'; B.choose(''); save(); look(); drawSetup(); } }, el('div.chip', {}, ...[c[2], c[0], c[5]].map((x) => el('i', { style: 'background:' + x }))), el('span', { text: n })); })), row('theme for all bordwerkzeug apps', B.name() || 'own look', (e) => menu(e, [['own look', '', () => B.choose('')], ...B.names.map((n) => [n, '', () => B.choose(n)]), ['from a file', '', themeFile]])), flip('light or dark', D.set.theme, () => { B.choose(''); D.set.theme = D.set.theme === 'dark' ? 'light' : 'dark'; }), flip('motion', D.set.motion ? 'on' : 'off', () => { D.set.motion = !D.set.motion; }), flip('skin: windows vista', D.set.skin === 'vista' ? 'on' : 'off', () => { D.set.skin = D.set.skin === 'vista' ? '' : 'vista'; }), flip('now playing as a spinning record', D.set.record ? 'on' : 'off', () => { D.set.record = !D.set.record; }), flip('back to the pictures by itself', D.set.idle ? 'on' : 'off', () => { D.set.idle = !D.set.idle; }), D.set.idle ? row('after', D.set.idleMin + ' min without a touch', (e) => menu(e, ['after', ...[1, 5, 10, 15, 30, 60].map((n) => [n + ' min', '', () => { D.set.idleMin = n; save(); drawSetup(); }])])) : null, ...hooks.setup.flatMap((f) => f() || []),
    el('div.head', { text: 'Keys' }), ...[['play, pause', 'space'], ['next, previous', '⌘→ ⌘←'], ['full screen', '⌘F'], ['out of full screen', 'esc'], ['visuals: next, morph, picture only', '→ m f'], ['search', '⌘K or /'], ['favourite', '⌘L'], ['shuffle mode', '⇧⌘S'], ['repeat mode', '⇧⌘R'], ['pages', '⌘1 to ⌘0'], ['order of tabs', 'drag them'], ['sort a list', 'click its heading'], ['song menu', 'right click']].map(([a, b]) => row(a, b))));
  if (fresh) rise(pg.querySelectorAll('.row')); foot();
}
const themeFile = () => { const i = el('input', { type: 'file', accept: '.svg,.json', onchange: () => { if (i.files[0]) B.read(i.files[0]); } }); i.click(); };
const look = () => { if (D.set.skin === 'vista') style('vista'); document.body.classList.toggle('vista', D.set.skin === 'vista'); wear(D.set.scheme, D.set.theme === 'dark'); setScheme(D.set.scheme); setMotion(D.set.motion); };

async function sharedTheme() {
  const text = () => ask('theme').then((r) => r.text || '', () => '');
  B.start({ text: await text(), save: (svg) => ask('themeSave', { text: svg }).catch((e) => toast(String(e.message || e))), change: () => { look(); if (S.page === 'setup') drawSetup(); }, bad: () => toast('that is not a colour theme') });
  addEventListener('focus', async () => B.got(await text()));
}

// ---- pages, start, events ----------------------------------------------------------------------------------------
export async function go(p, fresh = p !== S.page, arg) {
  const x = SUBS[p]; if (!x) return; shut(); if (S.page !== p) { document.body.classList.remove('full'); M[S.page]?.leave?.(); }
  S.page = p; S.arg = arg; (S.last ||= {})[x.top] = p; const id = 'pg-' + (p === 'favourites' ? 'library' : p);
  if (!$('#' + id)) $('#main').append(el('section.page', { id }));
  for (const n of document.querySelectorAll('.page')) n.classList.toggle('on', n.id === id);
  tops(); subs(); document.body.dataset.page = p;
  if (x.from && !M[p]) { try { M[p] = await import(x.from); } catch (e) { console.error(e); clear($('#' + id)).append(el('div.empty', { text: `${x.name || p}: ${e.message}`, style: 'margin:auto' })); } if (S.page !== p) return; }
  redraw(fresh);
}
function tops() {
  const line = () => { const t = document.querySelector('#header .tab.on'); if (t) { $('#hline').style.left = t.offsetLeft + 'px'; $('#hline').style.width = t.offsetWidth + 'px'; } }, top = SUBS[S.page].top;
  if (!$('#tabs-l').children.length) { const all = ordered('top', TOP); all.forEach((t, i) => $(i < all.length / 2 ? '#tabs-l' : '#tabs-r').append(el('button.tab', { text: t.id, 'data-id': t.id, onclick: () => go(S.last?.[t.id] || t.subs[0].id) }))); sortable('top', [$('#tabs-l'), $('#tabs-r')], () => { const k = [...document.querySelectorAll('#header .tab')]; k.forEach((n, i) => $(i < k.length / 2 ? '#tabs-l' : '#tabs-r').append(n)); line(); }); }
  for (const t of document.querySelectorAll('#header .tab')) t.classList.toggle('on', t.dataset.id === top); line();
}
function subs() {
  const t = TOP.find((x) => x.id === SUBS[S.page].top), h = clear($('#subs')); h.classList.toggle('on', t.subs.length > 1); if (t.subs.length < 2) return;
  h.append(...ordered('sub-' + t.id, t.subs).map((x) => el('button.tab' + (x.id === S.page ? '.on' : ''), { text: x.name || x.id, 'data-id': x.id, onclick: () => go(x.id) }))); sortable('sub-' + t.id, h);
}
export function foot() { const s = song(); $('#f-left').textContent = note || `${spaced(S.songs.length)} songs`; $('#f-mid').textContent = s ? `${S.q.i + 1} of ${spaced(S.q.ids.length)} in ${S.q.name}` : ''; $('#f-right').textContent = 'warteschleife 2.14.0'; }
async function readFavs() { try { await sendFavs().catch(() => {}); const said = await ask('favs'); S.favs = C.mergeFavs(said.filter((i) => S.byId.has(i)), S.favs, D.unsent); for (const s of S.byId.values()) s.fav = S.favs.has(s.id); S.ideas = C.suggest(S.songs); S.taste = T.learn(S.songs, D.log); save(); redraw(); drawDeck(); } catch (e) { toast('favourites: ' + e.message); } }
/** rekordbox's playlists. Their songs can be played and seen without joining the library */
function crates(r) {
  S.others = []; const at = new Map(S.songs.map((s) => [s.path?.normalize(), s.id])), was = S.crates.indexOf(openList);
  for (const s of r.songs) { const k = s.path.normalize(); if (!at.has(k)) { at.set(k, s.id); S.byId.set(s.id, s); S.others.push(s); } }
  S.crates = r.lists.map((p) => { const ids = p.paths.map((x) => at.get(x.normalize())).filter(Boolean); return { kind: 'music', id: 'rb' + p.id, name: p.name, ids, away: p.paths.length - ids.length }; });
  if (was >= 0) openList = S.crates.find((p) => p.id === openList.id) || null;
}
const STEPS = ['music library', 'your folders', 'rekordbox', 'sorting', 'first page'], BAR = [0, 32, 34, 36, 38, 40], READ = [];   // the library takes most of the time, so most of the bar
/** the screen in front of everything until the first page stands: step i begins, `had` is what the step before found */
async function opening(i, had = '') {
  const o = $('#opening'); if (!o) return; if (i) READ[i - 1] = had || 'done';
  bar(BAR[i]);
  o.querySelector('.o-steps').replaceChildren(...STEPS.map((s, k) => el('div' + (k < i ? '.f' : k === i ? '.now' : ''), {}, el('span', { text: s }), el('span', { text: k < i ? READ[k] : k === i ? 'reading' : '' }))));
  await new Promise((r) => setTimeout(r, 20));   // sorting holds the page up: let it be painted first
}
const bar = (n) => $('#opening .squares').replaceChildren(...Array.from({ length: 40 }, (_, k) => el('i' + (k < n ? '.f' : k === n ? '.now' : ''))));
function unopened(sad) { const o = $('#opening'); if (!o) return; o.classList.add('on'); o.querySelector('.squares').replaceChildren(); o.querySelector('.o-steps').replaceChildren(el('p', { text: 'the Music library could not be read.\n' + sad }), el('button', { text: 'try again', onclick: () => location.reload() })); }
/** the pictures of the first page get a moment too, then the screen goes */
async function opened() {
  const o = $('#opening'); if (!o) return; const pics = [...document.querySelectorAll('.page.on img, #deck img')].filter((x) => !x.complete);
  await Promise.race([Promise.all(pics.map((x) => new Promise((r) => { x.onload = x.onerror = r; }))), new Promise((r) => setTimeout(r, 1000))]);
  o.classList.add('done'); setTimeout(() => o.remove(), 260);
}
export async function load(again, quiet) {
  if (!again) { const s = (await ask('data.read', { name: 'state' }).catch(() => null))?.set; if (s) D.set = { ...D.set, ...s }; await sharedTheme(); look(); $('#opening')?.classList.add('on'); }   // the colours first, the rest takes longer
  opening(0); if (!quiet) say('reading the library');
  const rb = ask('dj.lists').catch(() => ({ lists: [], songs: [] })), r = await ask('load', { again: !!again }), many = (n, x) => n.toLocaleString('en') + ' ' + x; opening(1, many(r.songs.length, 'songs')); const own = r.songs.length;
  const have = new Set(r.songs.map((s) => s.path?.normalize())); for (const s of await ask('folders.songs').catch(() => [])) if (!have.has(s.path.normalize())) { have.add(s.path.normalize()); r.songs.push(s); }   // from other folders and rekordbox
  const cur = song()?.id; S.songs = r.songs; S.byId = new Map(r.songs.map((s) => [s.id, s])); S.lists = r.lists; S.tagLabels = r.tagLabels; S.hosts = r.hosts; S.music = r.music;
  if (!again) { S.net = r.net; S.heard = r.heard; S.looked = r.labels; S.lands = (await ask('data.read', { name: 'lands' }).catch(() => null)) || {}; const st = r.state || {}; D = { ...D, ...st, set: { ...D.set, ...st.set } }; S.favs = new Set(D.favs); D.log = Array.isArray(D.log) ? D.log : []; }
  opening(2, many(r.songs.length - own, 'more')); const boxes = await rb; look(); await opening(3, many(boxes.lists.length, 'playlists')); crates(boxes); prepare(); S.ready = true;
  if (again) { for (const k of ['src', 'ids']) S.q[k] = S.q[k].filter((i) => S.byId.has(i)); S.q.i = S.q.ids.indexOf(cur); }
  else if (D.queue) { S.q = { ...D.queue, src: D.queue.src.filter((i) => S.byId.has(i)), ids: D.queue.ids }; const c = S.q.ids[S.q.i]; S.q.ids = S.q.ids.filter((i) => S.byId.has(i)); S.q.i = S.q.ids.indexOf(c); S.stopped = true; }
  work(); if (quiet) { drawDeck(); if (!$('#menu.on, input.name') && !SUBS[S.page].from) redraw(); } else { drawDeck(true); go(S.page, true); }
  opening(4); window.warte.ready = true; // from now on a film or magnet link the app was opened with may go to its page
  if (S.music || !S.favs.size) { const f = readFavs().then(keepUp); if (again) await f; else f.catch((e) => console.error(e)); } else keepUp();   // asking for the favourites would start Music
}
let busy = false;
async function refresh() { if (!S.ready || busy || sending) return; busy = true; try { await load(true, true); } catch (e) { toast('library: ' + e.message); } finally { busy = false; } }
const CMD = { play: () => !S.playing && toggle(), pause: () => S.playing && toggle(), toggle, next: () => step(1), prev: () => step(-1), shuffle: () => shuffleMode(), repeat: repeatMode, fav: () => { const b = { library: lib, favourites: lib, playlists: pls }[S.page]?.board, ids = b ? [...b.sel].map((i) => b.rows[i]) : []; if (ids.length) setFav(ids, !ids.every((i) => S.favs.has(i))); else favNow(); }, search: () => { if (!['library', 'favourites'].includes(S.page)) go('library'); lib.search.focus(); lib.search.select(); } };
const LISTEN = {};
/** hears events of the helper: on('disc', (e) => ...) */
export const on = (ev, f) => (LISTEN[ev] ||= []).push(f);
window.warte = (e) => {
  if (e.ev === 'time') { if (document.hidden) S.t = e.t; if (e.t > 1) S.fails = 0; if (!S.noted && song() && e.t > Math.min(30, song().ms / 2000)) wrote(1); drawTime(); }
  else if (e.ev === 'song') { if (S.next >= 0 && S.q.ids[S.next] === e.id) S.q.i = S.next; S.t = 0; onSong(); }
  else if (e.ev === 'again') { S.t = 0; ahead(); }
  else if (e.ev === 'state') { if (S.playing !== e.playing) { S.playing = e.playing; drawDeck(); } }
  else if (e.ev === 'end') { S.playing = false; S.stopped = true; S.t = 0; drawDeck(); }
  else if (e.ev === 'fail') failed();
  else if (e.ev === 'magnet') { go('downloads', true, { magnet: e.url }); }
  else if (e.ev === 'films') { go('films', true, { open: e.paths }); }
  else if (e.ev === 'read') { const n = $('#opening .o-steps .now span + span'); if (n) { n.textContent = e.n.toLocaleString('en'); if (e.of) bar(Math.min(31, Math.floor((e.n / e.of) * 32))); } }
  else if (e.ev === 'library') refresh();
  else if (e.ev === 'music') { S.music = true; refresh(); }
  else if (e.ev === 'listen' || e.ev === 'labels') progress(e.ev, e);
  else if (e.ev === 'cmd') { if (!S.ready) return; if (e.name.startsWith('page:')) document.querySelectorAll('#header .tab')[+e.name.slice(5)]?.click(); else CMD[e.name]?.(); }
  for (const f of LISTEN[e.ev] || []) f(e);
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { shut(); ask('full', { on: false }).catch(() => {}); document.body.classList.remove('full'); if (document.activeElement === lib?.search) lib.search.blur(); }
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
  if (e.key === '/' && !typing) { e.preventDefault(); CMD.search(); }
  if (e.key === ' ' && !typing && document.activeElement.tagName !== 'BUTTON' && SUBS[S.page].top !== 'films') { e.preventDefault(); toggle(); }
});
new EventSource('/events').onmessage = (e) => window.warte(JSON.parse(e.data));
for (const h of ['#header', '#opening']) $(h).addEventListener('mousedown', (e) => { if (!e.target.closest('.tab, button') && native) ask('drag').catch(() => {}); });
$('#header').addEventListener('dblclick', (e) => { if (!e.target.closest('.tab')) ask('zoom').catch(() => {}); });
const ms = navigator.mediaSession; if (ms) { for (const [a, c] of [['play', 'play'], ['pause', 'pause'], ['nexttrack', 'next'], ['previoustrack', 'prev']]) ms.setActionHandler(a, () => CMD[c]()); ms.setActionHandler('seekto', (e) => ask('seek', { t: e.seekTime })); hooks.song.push((s) => { ms.metadata = new MediaMetadata({ title: s.t, artist: s.a, album: s.al, artwork: [{ src: location.origin + artUrl(s) }] }); }); }
buildDeck(); drawDeck(true); tops(); for (const n of ['#d-art', '#d-artist', '#d-title', '#pg-playing']) $(n).addEventListener('contextmenu', (e) => { if (n !== '#pg-playing' || e.target.closest('#slabs')) coverMenu(e); });
window.app = { S, D: () => D, C, go, playList, addPlaylist, sendMany, idsOf, shuffleMode, listen: hearTempo, step, redraw, prepare, tune, neural, goLook };
load().then(async () => { ask('volume', { v: D.set.vol }); drawVol(); for (const m of BOOT) try { (await import(m)).boot?.(); } catch (e) { console.error(m, e); S.broken = [...(S.broken || []), m + ': ' + e.message]; } if (!S.playing) redraw(); await opened(); window.loaded = true; }, (e) => { say(''); unopened(e.message); });
