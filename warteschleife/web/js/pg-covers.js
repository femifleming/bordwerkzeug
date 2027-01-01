// Albums by their covers: only the tiles in sight exist, thumbnails are made here from /art, a few at a time.
import { S, D, save, ask, songMenu, playList, enqueue, addPlaylist, long, clock, song } from './app.js';
import { el, clear, row, spaced, rise, toast } from './fx.js';
import { tabs, style, sorted } from './ui.js';
import { artUrl, musicArt, noArt } from './sound.js';

const SORTS = ['artist', 'album', 'year', 'genre', 'label', 'bpm', 'added', 'plays', 'colour'], SIZES = { small: 116, medium: 164, large: 236 }, THUMB = 320, KEEP = 320;
const set = () => (D().set.covers ||= { by: 'artist', dir: 1, size: 'medium' });
let V = null, all = [], shown = [], built = null, open = '', tint = null, q = '', tinting = 0;

const top = (list, key) => { const n = new Map(); for (const s of list) { const v = s[key]; if (v && v !== 'no genre') n.set(v, (n.get(v) || 0) + 1); } let best = '', c = 0; for (const [v, k] of n) if (k > c) { best = v; c = k; } return best; };
function build() {
  if (built === S.songs) return; built = S.songs; const by = new Map();
  for (const s of S.songs) { const who = s.aa || s.a, key = s.al ? who + '\u0001' + s.al : '\u0002' + s.a; let a = by.get(key); if (!a) by.set(key, (a = { key: key.toLowerCase(), al: s.al, a: who, songs: [] })); a.songs.push(s); }
  // two spellings of the same album become one
  const one = new Map(); for (const a of by.values()) { const b = one.get(a.key); b ? b.songs.push(...a.songs) : one.set(a.key, a); }
  all = [...one.values()];
  for (const a of all) {
    const bpm = a.songs.map((s) => s.bpm).filter(Boolean).sort((x, y) => x - y);
    Object.assign(a, { y: Math.max(0, ...a.songs.map((s) => s.y || 0)), fam: top(a.songs, 'fam'), label: top(a.songs, 'label'), bpm: bpm[bpm.length >> 1] || 0, ad: a.songs.reduce((m, s) => Math.max(m, s.ad || 0), 0), p: a.songs.reduce((n, s) => n + (s.p || 0), 0), name: a.al || 'no album' });
    a.songs.sort((x, y) => (x.path || '').localeCompare(y.path || '', 'en', { numeric: true }));   // file names carry the track numbers
    a.hay = a.songs.map((s) => s.hay).join(' ');
  }
}
// hues first round the circle, then the greys from dark to light; covers not looked at yet come last
const hue = (a) => { const c = tint?.[a.key]; return c ? (c[1] < 0.16 || c[2] < 0.1 ? 1000 + c[2] * 100 : 1 + c[0]) : ''; };
const GET = { artist: (a) => a.a, album: (a) => a.al, year: (a) => a.y, genre: (a) => a.fam, label: (a) => a.label, bpm: (a) => a.bpm, added: (a) => a.ad, plays: (a) => a.p, colour: hue };
function choose(fresh) {
  const s = set(), words = q.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/\s+/).filter(Boolean);
  const list = sorted(words.length ? all.filter((a) => words.every((w) => a.hay.includes(w))) : all, GET.artist, 1);
  shown = s.by === 'artist' && s.dir > 0 ? list : sorted(list, GET[s.by], s.dir);
  V.num.textContent = spaced(shown.length) + ' albums'; V.name.textContent = 'covers'; V.sub.textContent = s.by + (s.dir > 0 ? ' ▲' : ' ▼');
  if (fresh) V.scroll.scrollTop = 0;
  V.none.textContent = shown.length ? '' : 'nothing fits this.';
  layout(true); if (fresh) rise([...V.pool.values()].map((t) => t.node), { by: 16, step: 26 });
}

// ---- thumbnails: the newest wish first, six at a time, kept while they are likely to be seen again ---------------------
const thumbs = new Map(), wish = [], waiting = new Map(); let busy = 0;
function thumb(a, done) {
  const have = thumbs.get(a.key); if (have !== undefined) { thumbs.delete(a.key); thumbs.set(a.key, have); return done(have); }
  if (waiting.has(a.key)) { waiting.get(a.key).push(done); return; }
  waiting.set(a.key, [done]); wish.push(a); pump();
}
async function load(a) {
  try {
    // the first song may be the one without a cover
    let r; for (const s of a.songs.slice(0, 6)) { r = await fetch(artUrl(s)); if (r.ok) break; }
    if (!r?.ok) for (const s of a.songs.slice(0, 6)) if (await musicArt(s)) { r = await fetch(artUrl(s)); break; }
    if (!r?.ok) return null;
    const bmp = await createImageBitmap(await r.blob()), side = Math.min(bmp.width, bmp.height), c = document.createElement('canvas'); c.width = c.height = Math.min(THUMB, side);
    c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, c.width, c.height); bmp.close(); return c;
  } catch { return null; }
}
function pump() {
  while (busy < 6 && wish.length) {
    const a = wish.pop(); if (!waiting.has(a.key)) continue; busy++;
    load(a).then((c) => { busy--; thumbs.set(a.key, c); if (thumbs.size > KEEP) thumbs.delete(thumbs.keys().next().value); const back = waiting.get(a.key) || []; waiting.delete(a.key); for (const f of back) f(c); pump(); });   // who waits now: the page may have been laid out again meanwhile
  }
}
// ---- the colour of every cover, looked at once and remembered ---------------------------------------------------------
const one = document.createElement('canvas'); one.width = one.height = 1; const og = one.getContext('2d', { willReadFrequently: true });
export function hslOf(r, g, b) { r /= 255; g /= 255; b /= 255; const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo; if (!d) return [0, 0, l]; const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d / (1 - Math.abs(2 * l - 1)), l]; }
async function colours() {
  const me = ++tinting; tint ||= (await ask('data.read', { name: 'covers' }).catch(() => null)) || {};
  const todo = all.filter((a) => !tint[a.key]); if (!todo.length) return choose();
  let done = 0, saved = performance.now();
  const work = async () => {
    for (let a; me === tinting && set().by === 'colour' && (a = todo.pop()); ) {
      const c = thumbs.get(a.key) ?? (await load(a)); if (c) { og.drawImage(c, 0, 0, 1, 1); tint[a.key] = hslOf(...og.getImageData(0, 0, 1, 1).data).map((v) => +v.toFixed(2)); } else tint[a.key] = null;
      if (++done % 40 === 0 && S.page === 'covers') V.sub.textContent = `looking at covers ${spaced(done)} / ${spaced(done + todo.length)}`;
      if (performance.now() - saved > 8000) { saved = performance.now(); ask('data.write', { name: 'covers', value: tint }); if (S.page === 'covers') choose(); }
    }
  };
  await Promise.all([work(), work(), work(), work()]); ask('data.write', { name: 'covers', value: tint }); if (me === tinting && S.page === 'covers') choose();
}

// ---- the grid ----------------------------------------------------------------------------------------------------------
let PANEL = 340;   // never taller than what is in sight
function layout(wipe) {
  const want = SIZES[set().size], w = V.scroll.clientWidth - 16; if (w <= 0) return;
  PANEL = Math.max(220, Math.min(340, V.scroll.clientHeight - 6));
  V.cols = Math.max(2, Math.floor(w / want)); V.cw = w / V.cols; V.rh = V.cw + 40;
  if (wipe) { for (const t of V.pool.values()) t.node.remove(); V.pool.clear(); V.panel?.remove(); V.panel = null; wish.length = 0; waiting.clear(); }
  V.at = shown.findIndex((a) => a.key === open); V.tall.style.height = Math.ceil(shown.length / V.cols) * V.rh + (V.at >= 0 ? PANEL : 0) + 16 + 'px';
  paint();
}
const rowY = (r) => 8 + r * V.rh + (V.at >= 0 && r > Math.floor(V.at / V.cols) ? PANEL : 0);
function paint() {
  if (!V.cols) return;
  const y = V.scroll.scrollTop - (V.at >= 0 && V.scroll.scrollTop > rowY(Math.floor(V.at / V.cols)) + V.rh ? PANEL : 0), a = Math.max(0, Math.floor(y / V.rh) - 1) * V.cols, b = Math.min(shown.length, a + (Math.ceil(V.scroll.clientHeight / V.rh) + 4) * V.cols);
  for (const [i, t] of V.pool) if (i < a || i >= b) { t.node.remove(); V.pool.delete(i); const x = shown[i]; if (x && waiting.has(x.key)) waiting.delete(x.key); }
  for (let i = a; i < b; i++) if (!V.pool.has(i)) { const t = tile(shown[i], i); V.pool.set(i, t); V.tall.append(t.node); }
  if (V.at >= 0) { V.panel ||= panel(shown[V.at]); V.panel.style.top = rowY(Math.floor(V.at / V.cols)) + V.rh + 'px'; if (!V.panel.isConnected) V.tall.append(V.panel); }
}
const idsOf = (a) => a.songs.map((s) => s.id);
function tile(a, i) {
  const art = el('div.tart', {}, el('span', { text: a.name.slice(0, 40).toLowerCase() }));
  const node = el('button.tile' + (a.key === open ? '.on' : ''), { style: `left:${8 + (i % V.cols) * V.cw}px;top:${rowY(Math.floor(i / V.cols))}px;width:${V.cw}px;height:${V.rh}px`, title: `${a.name}\n${a.a}${a.y ? ' ' + a.y : ''}`, onclick: () => toggle(a), ondblclick: () => playList(idsOf(a), a.name) }, art, el('b', { text: a.name }), el('i', { text: a.a || '-' }));
  node.oncontextmenu = (e) => { e.preventDefault(); songMenu(e, idsOf(a), { rows: idsOf(a), name: () => a.name }); };
  thumb(a, (c) => { if (!c) { art.replaceChildren(el('img', { src: noArt(a.songs[0]), alt: '' })); return; } const copy = el('canvas'); copy.width = c.width; copy.height = c.height; copy.getContext('2d').drawImage(c, 0, 0); art.replaceChildren(copy); });
  return { node };
}
function toggle(a) {
  open = open === a.key ? '' : a.key; layout(true);
  if (open) { const y = rowY(Math.floor(V.at / V.cols)); V.scroll.scrollTo({ top: Math.max(0, Math.min(y + V.rh, Math.max(y - 8, y + V.rh + PANEL - V.scroll.clientHeight))), behavior: 'smooth' }); V.panel?.animate?.([{ opacity: 0, transform: 'scaleY(0.9)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: 'ease-out' }); rise(V.panel.querySelectorAll('.row'), { step: 14 }); }
}
// the cover in the middle, the songs on both sides of it
function panel(a) {
  const ids = idsOf(a), half = Math.ceil(a.songs.length / 2), now = song()?.id;
  const line = (s, i) => { const r = row(`${i + 1}  ${s.t}`, clock(s.ms / 1000), () => playList(ids, a.name, s.id), { cls: s.id === now ? 'on' : '' }); r.title = s.a; r.oncontextmenu = (e) => { e.preventDefault(); songMenu(e, [s.id], { rows: ids, name: () => a.name }); }; return r; };
  const big = el('div.tart', {}, el('img'));
  thumb(a, (c) => { big.firstChild.src = c ? c.toDataURL() : noArt(a.songs[0]); });
  big.style.width = Math.min(190, PANEL - 124) + 'px';
  return el('div.album', { style: `height:${PANEL}px` },
    el('div.half', {}, ...a.songs.slice(0, half).map(line)),
    el('div.mid', {}, big, el('b', { text: a.name }), el('i', { text: [a.a, a.y || '', a.label, long(ids)].filter(Boolean).join('  ') }),
      el('div.acts', {}, row('play', '', () => playList(ids, a.name)), row('next', '', () => enqueue(ids, true)), row('playlist', '+', () => addPlaylist({ kind: 'fixed', name: a.name.toLowerCase(), ids }, true)), row('close', '', () => toggle(a)))),
    el('div.half', {}, ...a.songs.slice(half).map((s, i) => line(s, i + half))));
}

function bar() {
  const s = set();
  tabs(V.sorts, 'covers-sort', SORTS.map((id) => ({ id, name: id + (s.by === id ? (s.dir > 0 ? ' ▲' : ' ▼') : '') })), s.by, (id) => { if (s.by === id) s.dir = -s.dir; else { s.by = id; s.dir = ['added', 'plays', 'year'].includes(id) ? -1 : 1; } save(); bar(); choose(true); if (id === 'colour') colours(); });
  clear(V.sizes).append(...Object.keys(SIZES).map((n) => el('button.tab' + (n === s.size ? '.on' : ''), { text: n, onclick: () => { s.size = n; save(); bar(); choose(true); } })));
}
export function draw(node, fresh) {
  style('web');
  if (!V) {
    V = { pool: new Map(), num: el('div.num'), name: el('div.name'), sub: el('div.sub'), sorts: el('nav.chips'), sizes: el('nav.chips'), tall: el('div.tall'), none: el('div.empty') };
    V.scroll = el('div.wall', {}, V.tall, V.none);
    V.search = el('input.search', { type: 'text', placeholder: 'search albums, songs, labels', spellcheck: 'false', 'aria-label': 'search albums', oninput: () => { q = V.search.value; clearTimeout(V.wait); V.wait = setTimeout(() => choose(true), 140); } });
    node.append(el('div.mainfield', {}, el('div.top', {}, V.num, V.name, V.sub), el('div.wallbar', {}, V.sorts, V.search, V.sizes), V.scroll));
    V.scroll.addEventListener('scroll', paint, { passive: true }); new ResizeObserver(() => { const w = V.scroll.clientWidth; if (w && w !== V.w) { V.w = w; layout(true); } }).observe(V.scroll);
  }
  if (!S.songs.length) return;
  const old = built; build(); bar();
  if (fresh || old !== built) { choose(old !== built); if (set().by === 'colour') colours(); } else layout(true);
}
export const onSong = () => { if (V?.panel) { V.panel.remove(); V.panel = null; paint(); } };
export const leave = () => { tinting++; };
export const probe = { get count() { return all.length; }, get shown() { return shown; }, get tiles() { return V.pool.size; }, get made() { return thumbs.size; }, scroll: () => V.scroll, toggle, sort: (by) => { set().by = by; set().dir = 1; bar(); choose(true); if (by === 'colour') colours(); } };
