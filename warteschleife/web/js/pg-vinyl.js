// The listener's Discogs collection as a crate: flip through it, pull a record out, add, edit, take away.
// Discogs is always changed first and the page after it; data/discogs.json is only a copy for the next start.
import { S, D, save, ask, playList } from './app.js';
import { el, clear, row, toast } from './fx.js';
import { style } from './ui.js';
import { entry, fromHit, choose, owned, albumSongs, pressed, SORTS } from './crate.js';

const API = 'https://api.discogs.com', BACK = 12, set = () => (D().set.vinyl ||= { by: 'added', dir: -1, folder: 0, vinyl: true });
let V = null, C = null, list = [], at = 0, out = false, q = '', busy = '', hits = null, sure = 0, checked = '', rest = 0; const more = new Map(), pool = new Map();

async function api(path, method, body) {
  const r = await ask('web.get', { url: path.startsWith('http') ? path : API + path, token: D().set.token, method, body });
  if (r.code >= 200 && r.code < 300) { try { return JSON.parse(r.text || '{}'); } catch { return {}; } }
  throw new Error({ 0: 'discogs does not answer', 401: 'discogs does not accept the token', 403: 'discogs does not allow this', 404: 'discogs does not know this any more', 429: 'discogs asks for a pause, try again in a minute' }[r.code] || 'discogs says ' + r.code);
}
const home = () => `/users/${encodeURIComponent(C.user)}/collection`, copy = (x) => `${home()}/folders/${x.f}/releases/${x.id}/instances/${x.i}`;
const keep = () => ask('data.write', { name: 'discogs', value: C }).catch((e) => toast('not kept: ' + e.message));
/** reads the collection; only when something changed there, unless asked for */
async function read(all) {
  if (busy) return; if (!D().set.token) return paint(); busy = 'asking discogs'; checked = D().set.token; side();
  try {
    const user = (await api('/oauth/identity')).username; if (C?.user !== user) { C = { user, all: [], folders: [], fields: [] }; all = true; }
    const page = (n) => api(`${home()}/folders/0/releases?per_page=100&page=${n}&sort=added&sort_order=desc`), one = await page(1), n = one.pagination?.items ?? 0;
    if (all || n !== C.all.length || (n && !C.all.some((x) => x.i === one.releases[0].instance_id))) {
      const got = one.releases.map(entry); for (let p = 2; p <= (one.pagination?.pages || 1); p++) { busy = `${got.length} of ${n}`; if (!C.all.length) pick(got); side(); got.push(...(await page(p)).releases.map(entry)); }
      C.folders = ((await api(home() + '/folders')).folders || []).filter((f) => f.id).map((f) => ({ id: f.id, name: f.name })); C.fields = ((await api(home() + '/fields')).fields || []).map((f) => ({ id: f.id, name: f.name, options: f.options }));
      C.all = [...new Map(got.map((x) => [x.i, x])).values()]; keep();
    }
  } catch (e) { toast(e.message); } finally { busy = ''; paint(true); }
}
function pick(from = C?.all || []) { const was = list[at]?.i; list = choose(from, { ...set(), q }); const n = list.findIndex((x) => x.i === was); at = n < 0 ? 0 : n; if (n < 0) out = false; crate(); }

// ---- the crate: the front sleeve faces the listener, the others stand behind it, the flipped ones have tipped over
function crate() {
  const x = list[at]; V.stage.classList.toggle('out', out && !!x); V.none.textContent = hits ? '' : list.length ? '' : busy || (!D().set.token ? 'give a discogs token on the right' : C?.all.length ? 'nothing like that in the crate' : 'no records yet');
  const want = new Set(); for (let k = -2; k <= BACK; k++) { const y = list[at + k]; if (y) { want.add(y.i); sleeve(y, k); } } for (const [i, n] of pool) if (!want.has(i)) { n.remove(); pool.delete(i); }
  V.disc.style.display = x ? '' : 'none'; if (x) { V.disc.style.setProperty('--press', pressed(x)); V.label.style.backgroundImage = x.th || x.img ? `url("${encodeURI(x.th || x.img)}")` : ''; }
  V.slide.max = Math.max(0, list.length - 1); V.slide.value = at; V.slide.disabled = list.length < 2; V.count.textContent = list.length ? `${at + 1} / ${list.length}` : ''; V.name.replaceChildren(el('b', { text: x?.t || '' }), el('i', { text: x ? [x.a, x.l, x.c, x.y || ''].filter(Boolean).join('  ') : '' }));
}
function sleeve(x, k) {
  let n = pool.get(x.i);
  if (!n) { n = el('button.sleeve', { title: `${x.t}\n${x.a}`, onclick: () => { const i = list.indexOf(x); i === at ? pull() : flip(i - at); }, ondblclick: () => play(x) }, el('span', { text: `${x.a}\n${x.t}` })); if (x.img || x.th) { const i = el('img', { src: x.img || x.th, alt: '' }); i.onerror = () => i.remove(); n.append(i); } pool.set(x.i, n); n.style.cssText = place(k < 0 ? k : k + 1); V.stage.append(n); n.offsetWidth; }
  n.tabIndex = k ? -1 : 0; n.style.cssText = place(k);
}
const place = (k) => `z-index:${100 - 2 * k};--far:${Math.max(0, k) / BACK};opacity:${k < -1 || k >= BACK ? 0 : 1};transform:` + (k < 0 ? 'translate3d(0,6%,60px) rotateX(-90deg)' : `translate3d(0,${-k * 15}px,${-k * 46}px)`);
function flip(d) { const n = Math.max(0, Math.min(list.length - 1, at + d)); if (n === at) return; at = n; out = false; sure = 0; crate(); clearTimeout(rest); rest = setTimeout(info, 120); }
function pull() { if (!list[at]) return; out = !out; crate(); if (out) tracks(list[at]); }
async function tracks(x) {
  if (more.has(x.id)) return; more.set(x.id, null); info();
  try { const r = await api('/releases/' + x.id); more.set(x.id, (r.tracklist || []).filter((t) => t.type_ !== 'heading')); } catch (e) { more.delete(x.id); toast(e.message); } info();
}

/** plays the songs of the library that are on the record: by its track list from discogs, else by album and artist */
async function play(x) {
  if (!more.has(x.id)) await tracks(x);
  const t = more.get(x.id); let ids = t ? owned(x, t, S.songs).filter(Boolean) : []; if (!ids.length) ids = albumSongs(x, S.songs);
  if (ids.length) playList(ids, x.t); else toast('none of its songs are in the library');
}

// ---- changes
async function change(x, what, path, method, body, then) { try { await api(path, method, body); then(); keep(); paint(true); } catch (e) { toast(`${what}: ${e.message}`); info(); } }
const rate = (x, r) => change(x, 'rating', copy(x), 'POST', { rating: r }, () => { x.r = r; });
const move = (x, f) => change(x, 'folder', copy(x), 'POST', { folder_id: f }, () => { x.f = f; });
const note = (x, f, v) => change(x, f.name.toLowerCase(), `${copy(x)}/fields/${f.id}?value=${encodeURIComponent(v)}`, 'POST', {}, () => { x.n[f.id] = v; });
function drop(x) { if (Date.now() > sure) { sure = Date.now() + 4000; info(); setTimeout(() => { if (sure && Date.now() >= sure) { sure = 0; info(); } }, 4050); return; } sure = 0; change(x, 'not taken out', copy(x), 'DELETE', undefined, () => { C.all = C.all.filter((y) => y !== x); toast('taken out of the collection'); }); }
async function look(text) {
  text = text.trim(); if (!text) { hits = null; return paint(); } if (!D().set.token) return toast('discogs needs a token first');
  V.none.textContent = ''; hits = []; found('looking'); const p = new URLSearchParams({ type: 'release', per_page: 40, [/^\d[\d ]{7,14}$/.test(text) ? 'barcode' : 'q']: text }); if (set().vinyl) p.set('format', 'Vinyl');
  try { hits = (await api('/database/search?' + p)).results || []; found(hits.length ? '' : 'discogs has nothing like that'); } catch (e) { found(e.message); }
}
async function add(h) {
  if (!C) return toast('the collection is not read yet'); if (h.adding) return; h.adding = true; found(); const f = set().folder || 1;
  try { const r = await api(`${home()}/folders/${f}/releases/${h.id}`, 'POST', {}); const x = fromHit(h, r.instance_id, f, new Date().toISOString()); C.all.push(x); keep(); toast('in the collection: ' + x.t); q = V.search.value = ''; } catch (e) { toast('not added: ' + e.message); }
  h.adding = false; pick(); found();
}
function found(say = '') {
  V.found.classList.toggle('on', !!hits); if (!hits) return;
  clear(V.found).append(row(say || `${hits.length} found at discogs`, 'back to the crate', () => { hits = null; V.add.value = ''; paint(); }), ...hits.map((h) => { const n = (C?.all || []).filter((x) => x.id === h.id).length;
    return el('div.hit', {}, el('div.pic', {}, h.thumb ? el('img', { src: h.thumb, alt: '', loading: 'lazy' }) : null), el('div', {}, el('b', { text: h.title }), el('i', { text: [h.year, h.country, h.label?.[0], h.catno, (h.format || []).join(', ')].filter(Boolean).join('  ') })), el('button.tab', { text: h.adding ? 'adding' : n ? `add another, ${n} here` : 'add', onclick: () => add(h) })); }));
}

// ---- the two sides
function side() {
  const s = set(), again = () => { save(); side(); pick(); info(); }, n = (f) => (C?.all || []).filter((x) => (!s.vinyl || x.v) && (!f || x.f === f)).length, r = (t, v, on, f) => row(t, v, f, { cls: on ? 'on' : '' });
  clear(V.left).append(el('div.cap', { text: 'crate' }), r('vinyl', '', s.vinyl, () => { s.vinyl = true; again(); }), r('every format', '', !s.vinyl, () => { s.vinyl = false; again(); }),
    el('div.cap', { text: 'folders' }), r('all', n(0), !s.folder, () => { s.folder = 0; again(); }), ...(C?.folders || []).map((f) => r(f.name.toLowerCase(), n(f.id), s.folder === f.id, () => { s.folder = f.id; again(); })),
    el('div.cap', { text: 'order' }), ...Object.keys(SORTS).map((k) => r(k, s.by === k ? (s.dir > 0 ? '▲' : '▼') : '', s.by === k, () => { if (s.by === k) s.dir = -s.dir; else { s.by = k; s.dir = ['added', 'year', 'rating'].includes(k) ? -1 : 1; } again(); })),
    el('div.cap', { text: 'discogs' }), row(busy || 'read everything again', '', () => read(true)));
}
function info() {
  if (!V || S.page !== 'vinyl') return; const x = list[at]; clear(V.right);
  if (!D().set.token) return V.right.append(el('div.cap', { text: 'discogs' }), el('div.hint', { text: 'a token lets the app read and change your collection. discogs.com, settings, developers, generate new token.' }), el('input.fl-in', { type: 'password', placeholder: 'token', 'aria-label': 'discogs token', onchange: (e) => { D().set.token = e.target.value.trim(); save(); read(); } }));
  if (!x) return;
  const t = more.get(x.id), own = t ? owned(x, t, S.songs) : [], ids = own.filter(Boolean);
  V.right.append(el('div.cap', { text: 'record' }), el('div.hint.big', { text: x.t }), el('div.hint', { text: [x.a, [x.l, x.c].filter(Boolean).join(' '), x.fm, x.y || '', x.g.join(', ')].filter(Boolean).join('\n') }),
    row('play the record', ids.length || '', () => play(x)), row(out ? 'put it back' : 'pull it out', '', pull), row('open at discogs', '', () => ask('open', { url: 'https://www.discogs.com/release/' + Number(x.id) }).catch((e) => toast(e.message))),
    ...(more.has(x.id) ? [el('div.cap', { text: 'tracks' }), ...(t ? t.map((y, i) => own[i] ? row(`${y.position || ''}  ${y.title}`.trim(), y.duration || 'play', () => playList(ids, x.t, own[i])) : el('div.trk', {}, el('span', { text: `${y.position || ''}  ${y.title}`.trim() }), el('i', { text: y.duration || '' }))) : [el('div.hint', { text: 'asking discogs' })])] : []),
    el('div.cap', { text: 'rating' }), el('div.pull', {}, el('span', { text: x.r ? x.r + ' of 5' : 'none' }), el('span.cells.stars', {}, ...[1, 2, 3, 4, 5].map((r) => el('button' + (r <= x.r ? '.on' : ''), { 'aria-label': `${r} of 5`, onclick: () => rate(x, r === x.r ? 0 : r) })))),
    el('div.cap', { text: 'folder' }), select('folder', C.folders.map((f) => [f.id, f.name]), x.f, (v) => move(x, +v)),
    ...C.fields.flatMap((f) => [el('div.cap', { text: f.name.toLowerCase() }), f.options ? select(f.name, [['', '-'], ...f.options.map((o) => [o, o])], x.n[f.id] || '', (v) => note(x, f, v)) : el('input.fl-in', { value: x.n[f.id] || '', placeholder: '-', 'aria-label': f.name, onchange: (e) => note(x, f, e.target.value.trim()), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } })]),
    el('div.cap', { text: 'collection' }), row(sure > Date.now() ? 'really? click again' : 'take it out', '', () => drop(x)));
}
const select = (name, items, on, f) => { const s = el('select.pickone', { 'aria-label': name, onchange: () => f(s.value) }, ...items.map(([v, t]) => el('option', { value: v, text: t }))); s.value = on; return s; };
const paint = (fresh) => { if (!V || S.page !== 'vinyl') return; side(); if (fresh || !list.length) pick(); else crate(); info(); found(); };

export async function draw(node) {
  style('web'); style('vinyl');
  if (!V) {
    let roll = 0, wait = 0; V = { left: el('div.side'), right: el('div.side.flip'), stage: el('div.crate', { tabindex: 0, 'aria-label': 'records, arrow keys to flip, enter to pull one out' }), none: el('div.empty'), found: el('div.found'), count: el('span'), name: el('div.which'), label: el('div.lab') };
    V.disc = el('div.disc', {}, el('div.spin', {}, V.label)); V.stage.append(V.disc);
    V.slide = el('input', { type: 'range', min: 0, max: 0, step: 1, 'aria-label': 'through the crate', oninput: () => flip(+V.slide.value - at) });
    V.search = el('input.search', { type: 'text', placeholder: 'search the crate', spellcheck: 'false', 'aria-label': 'search the crate', oninput: () => { q = V.search.value; clearTimeout(wait); wait = setTimeout(() => { pick(); info(); }, 140); } });
    V.add = el('input.search', { type: 'text', placeholder: 'add: artist, title, number, barcode', spellcheck: 'false', 'aria-label': 'look for a record to add', onkeydown: (e) => { if (e.key === 'Enter') look(V.add.value); } });
    V.stage.addEventListener('wheel', (e) => { e.preventDefault(); roll += e.deltaY + e.deltaX; const n = Math.trunc(roll / 45); if (n) { roll -= n * 45; flip(n); } }, { passive: false });
    V.stage.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -1e6, End: 1e6 }[e.key]; if (d) { e.preventDefault(); V.stage.focus(); flip(d); } else if (e.key === 'Enter' && e.target === V.stage) pull(); });
    node.append(V.left, el('div.mainfield', {}, el('div.wallbar', {}, V.search, V.add), V.stage, V.none, V.found, V.name, el('div.slide.through', {}, V.slide, V.count)), V.right);
  }
  if (!C) C = await ask('data.read', { name: 'discogs' }).catch(() => null);
  paint(true); V.stage.focus({ preventScroll: true }); if (checked !== D().set.token) read();
}
export const leave = () => { if (out) { out = false; crate(); } };
export const probe = { get list() { return list; }, get at() { return at; }, get out() { return out; }, get c() { return C; }, get hits() { return hits; }, get busy() { return busy; }, flip, pull, look, add, rate, move, note, drop, read };
