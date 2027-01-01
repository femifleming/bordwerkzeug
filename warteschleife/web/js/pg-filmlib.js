// The film collection: posters in the middle, searching and sorting on the left, genres and people on the right.
import { el, clear, toast, row } from './fx.js';
import { ask, D, S, save, menu, clock, go } from './app.js';
import { mediaUrl } from './sound.js';
import { style } from './ui.js';
import { openUrl } from './pg-films.js';
import * as F from './films-lib.js';

const web = (url) => ask('web.get', { url }), set = () => (D().set.filmlib ||= { folders: [], sort: 'title', show: 'all' });
const want = { q: '', by: {} };
let known = null, files = [], all = [], far = null, away = [], job = null, read = false, page, grid, L, R, input, one = null, turn = 0;
const keep = () => ask('data.write', { name: 'films', value: known }).catch((e) => toast('films: ' + e.message));
const sum = () => { const s = D().set.films || {}; all = F.gather(files, known, s.seen, s.recent); };

async function scan() {
  const my = ++turn; try { const r = set().folders.length ? await ask('film.scan', { folders: set().folders }) : { films: [], away: [] }; if (my !== turn) return; files = r.films; away = r.away; read = true; sum(); paint(); lookUp(); } catch (e) { toast('films: ' + e.message); }
}
/** asks for every film nobody asked about yet, one after the other */
async function lookUp() {
  const l = all.filter((x) => !x.asked && !x.own); if (job || !l.length) return; const me = (job = { done: 0, total: l.length }); let sad = 0;
  for (const x of l) {
    if (job !== me) return; side();
    try { known[x.key] = (await F.look(web, x.guess)) || {}; sad = 0; } catch (e) { if (++sad === 3) { toast(e.message); break; } }   // not written down: asked again next time
    me.done++; if (me.done % 5 === 0) { keep(); sum(); if (S.page === 'filmlib' && !one) tiles(); }
  }
  if (job === me) { job = null; keep(); sum(); paint(); }
}
const folder = async () => { try { for (const p of (await ask('choose', { kind: 'folder', text: 'a folder with films', many: true })) || []) if (!set().folders.includes(p)) set().folders.push(p); save(); scan(); } catch (e) { toast(e.message); } };
/** plays a file; the rest of a series stands behind it */
const play = (x, f) => go('films', false, { open: (x.show ? x.files.slice(x.files.indexOf(f)) : [f]).map((y) => y.path) });
const next = (x) => x.files.find((f) => f.t > 30 && !f.seen) || x.files.find((f) => !f.seen) || x.files[0];
async function start(x) { if (x.id) { try { const u = await F.address(web, x.id); await go('films'); openUrl(u); } catch (e) { toast(e.message); } } else play(x, next(x)); }
const seen = (x, v) => { const s = (D().set.films ||= {}).seen ||= {}; for (const f of x.files) v ? (s[f.path] = 1) : delete s[f.path]; save(); sum(); paint(); if (one) detail(all.find((y) => y.key === x.key)); };
function again(x) {
  const i = el('input.fl-in', { value: `${x.title} ${x.year || ''}`.trim(), 'aria-label': 'look up under another name', onkeydown: async (e) => {
    e.stopPropagation(); if (e.key !== 'Enter') return; const y = i.value.match(/^(.*?)\s*\(?((?:19|20)\d\d)?\)?$/);
    try { const r = await F.look(web, { ...(x.show ? { show: y[1] } : { title: y[1] }), year: +y[2] || 0 }); if (!r) return toast('nothing found under this name'); known[x.key] = r; keep(); sum(); paint(); detail(all.find((z) => z.key === x.key)); } catch (e) { toast(e.message); } } });
  return i;
}
const more = (e, x) => menu(e, [x.title, [x.id ? 'watch' : 'play', '', () => start(x)], ...(x.id ? [['its page', '', () => ask('open', { url: 'https://archive.org/details/' + x.id })]] : [[x.seen ? 'not seen' : 'seen', '', () => seen(x, !x.seen)], ['show in finder', '', () => ask('reveal', { path: x.files[0].path }).catch((y) => toast(y.message))]])]);
const by = (g, v) => { want.by[g] = want.by[g] === v ? '' : v; one = null; paint(); };

function face(x) {
  const src = x.local ? mediaUrl(x.local) : x.poster, name = el('b', { text: x.title });
  return el('div.fb-face', {}, name, src ? el('img', { src, loading: 'lazy', alt: '', onerror: (e) => e.target.remove() }) : null);
}
function tiles() {
  const l = far || F.sift(all, { ...want, ...set() });
  clear(grid).append(...(l.length ? l.map((x) => el('button.fb-tile', { onclick: () => detail(x), ondblclick: () => start(x), oncontextmenu: (e) => { e.preventDefault(); more(e, x); } }, face(x), el('span.fb-t', { text: x.title }), el('span.fb-y', { text: [x.year || '', x.show ? x.files.length + ' episodes' : x.mins ? x.mins + ' min' : '', x.seen ? 'seen' : x.going ? 'started' : ''].filter(Boolean).join('  ') })))
    : [el('div.empty', { text: far ? 'the internet archive has nothing under these words' : !set().folders.length ? 'add a folder with films on the left.\nor type a title and search the internet archive.' : !read ? 'looking through the folders' : 'no film fits' })]));
}
function detail(x) {
  if (!x) { one = null; return tiles(); } one = x;
  const tags = (label, g, l) => (l.length ? el('div.fb-tags', {}, el('span', { text: label }), ...l.map((v) => el('button', { text: v, onclick: () => by(g, v) }))) : null), f = x.id ? null : next(x);
  clear(grid).append(el('div.fb-one', {}, face(x), el('div', {}, el('h2', { text: x.title }), el('p.fb-y', { text: [x.year || '', x.mins ? x.mins + ' min' : '', x.seen ? 'seen' : ''].filter(Boolean).join('  ') }),
    el('div.fb-keys', {}, el('button', { text: x.id ? 'watch' : f.t > 30 && !f.seen ? 'go on at ' + clock(f.t) : x.show && x.files.length > 1 ? `play ${f.season}x${String(f.episode).padStart(2, '0')}` : 'play', onclick: () => start(x) }), x.id ? null : el('button', { text: x.seen ? 'not seen' : 'seen', onclick: () => seen(x, !x.seen) }), x.page ? el('button', { text: 'wikipedia', onclick: () => ask('open', { url: x.page }) }) : null, el('button', { text: 'back', onclick: () => { one = null; tiles(); } })),
    x.plot ? el('p', { text: x.plot }) : null, tags('by', 'director', x.directors), tags('with', 'actor', x.cast), tags('genre', 'genre', x.genres), tags('from', 'country', x.lands),
    ...(x.show ? x.files.map((y) => row(`${y.season}x${String(y.episode).padStart(2, '0')}  ${y.title}`, y.seen ? 'seen' : y.t > 30 ? clock(y.t) : '', () => play(x, y))) : []),
    x.id || x.own ? null : el('div.fb-again', {}, el('span', { text: 'wrong film? type its name and year, then enter' }), again(x)))));
}
function side() {
  const s = set(), cap = (t) => el('div.cap', { text: t }), pick = (label, key, l) => row(label, s[key], (e) => menu(e, [label, ...l.map((v) => [v, s[key] === v ? '●' : '', () => { s[key] = v; save(); one = null; paint(); }])]));
  const focus = document.activeElement === input, at = input.selectionStart;
  clear(L).append(input, row('search the internet archive', '', elsewhere), far ? row('back to your films', '', () => { far = null; one = null; paint(); }) : '',
    cap('order'), pick('sorted by', 'sort', Object.keys(F.SORTS)), pick('show', 'show', Object.keys(F.SHOW)), row('something at random', '', () => { const l = F.sift(all, { ...want, ...s }); l.length ? detail(l[Math.floor(Math.random() * l.length)]) : toast('no film fits'); }),
    cap('folders'), ...s.folders.map((p) => row(p.split('/').pop(), away.includes(p) ? 'away' : '', (e) => menu(e, [p.slice(-40), ['take out', '', () => { s.folders = s.folders.filter((x) => x !== p); save(); scan(); }]]), { title: p })), row('add a folder', '', folder), s.folders.length ? row('look again', '', scan) : '',
    job ? row('stop looking up', `${job.done} / ${job.total}`, () => { job = null; keep(); sum(); paint(); }) : all.some((x) => !x.asked && !x.own) ? row('look films up', 'start', lookUp) : '', el('div.hint', { text: 'the title and year come from the file name or a .nfo beside it. what the film is about comes from wikipedia and wikidata.' }));
  if (focus) { input.focus(); input.setSelectionRange(at, at); }
  const l = F.sift(all, { ...want, show: s.show }); clear(R).append(...Object.keys(F.GROUPS).flatMap((g) => { const c = F.count(l, g).slice(0, g === 'genre' || g === 'decade' ? 14 : 8), v = want.by[g]; return c.length || v ? [cap(g), ...(v && !c.some((x) => x[0] === v) ? [row(v, 'x', () => by(g, v), { cls: 'on' })] : []), ...c.map(([n, k]) => row(n, String(k), () => by(g, n), { cls: n === v ? 'on' : '' }))] : []; }));
}
async function elsewhere() { if (!want.q.trim()) return toast('type a title first'); try { toast('asking the internet archive'); far = await F.archive(web, want.q); one = null; paint(); } catch (e) { toast(e.message); } }
const paint = () => { if (!page || S.page !== 'filmlib') return; side(); one ? detail(one.id ? one : all.find((x) => x.key === one.key)) : tiles(); };

export async function draw(node) {
  if (page !== node) {
    style('films'); page = node;
    input = el('input.fl-in', { type: 'search', placeholder: 'title, person, genre', 'aria-label': 'search films', oninput: () => { want.q = input.value; far = null; one = null; side(); tiles(); }, onkeydown: (e) => { if (e.key === 'Enter') elsewhere(); } });
    node.append((L = el('div.side')), (grid = el('div.fb-grid')), (R = el('div.side.flip')));
  }
  if (!known) { known = (await ask('data.read', { name: 'films' }).catch(() => null)) || {}; scan(); }
  sum(); paint();
}
