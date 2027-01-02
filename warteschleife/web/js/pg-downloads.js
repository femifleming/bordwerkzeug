// Downloads: torrents, web addresses that resume, a page address through yt-dlp, and places that give things away.
import { el, clear, toast, row } from './fx.js';
import { ask, D, S, save, menu, go, clock } from './app.js';
import { Table, style } from './ui.js';

const set = () => (D().set.downloads ||= { dir: '', down: 0, up: 0, sources: [] });
const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b ? (b / 1e6).toFixed(1) + ' MB' : '');
const VIDEO = /\.(mkv|mp4|m4v|mov|webm|avi|mpg|mpeg|ts|m2ts|ogv)$/i;
let page, panel, extra, note, box, table, found, peeked = null, rows = [], pickedFiles = null;

const run = (p) => p.then(refresh, (e) => toast(e.message));
const act = (op, r) => run(ask('load.' + op, { id: r.id }));
async function refresh() {
  if (S.page !== 'downloads') return;
  rows = await ask('load.list').catch(() => rows);
  table.set(rows); note.textContent = rows.length ? '' : 'paste a magnet link, a hash or a web address above';
}
async function add(v) {
  v = v.trim(); if (!v) return;
  const dir = set().dir;
  if (v.startsWith('magnet:') || /^[0-9a-f]{40}$/i.test(v) || /\.torrent($|\?)/i.test(v)) return peek(v);
  if (!/^https?:\/\//i.test(v)) return search(v, 'archive');
  // a file is fetched as it is; a page goes to yt-dlp
  if (/\.(mp3|m4a|flac|wav|aiff?|ogg|opus|mp4|mkv|mov|webm|avi|zip|iso|dmg|pdf|cue|7z|rar|gz|jpg|png)($|\?)/i.test(v)) return run(ask('load.http', { url: v, dir }));
  extra.replaceChildren(el('div.cap', { text: 'this is a page' }), el('div.dl-pick', {},
    el('button', { text: 'take the video', onclick: () => { clear(extra); run(ask('load.page', { url: v, dir })); } }),
    el('button', { text: 'take the sound', onclick: () => { clear(extra); run(ask('load.page', { url: v, dir, audio: true })); } }),
    el('button', { text: 'fetch the address as it is', onclick: () => { clear(extra); run(ask('load.http', { url: v, dir })); } }),
    el('button', { text: 'cancel', onclick: () => clear(extra) })));
}
/** the files of a torrent, to choose from */
async function peek(what) {
  extra.replaceChildren(el('div.cap', { text: 'asking for the list of files' }));
  try {
    const p = await ask('load.peek', { what }), on = new Set(p.files.map((_, i) => i));
    const list = el('div.dl-files', {}, ...p.files.map((f, i) => row([f.name].flat().join('/'), mb(f.size), (e, r) => { on.has(i) ? on.delete(i) : on.add(i); r.classList.toggle('on', on.has(i)); }, { cls: 'on' })));
    extra.replaceChildren(el('div.cap', { text: p.name || 'torrent' }), list, el('div.dl-pick', {},
      el('button', { text: 'fetch the marked files', onclick: () => { if (!on.size) return toast('mark at least one file'); clear(extra); run(ask('load.torrent', { what, files: [...on], dir: set().dir })); } }),
      el('button', { text: 'cancel', onclick: () => clear(extra) })));
  } catch (e) { clear(extra); toast(e.message); }
}
async function search(q, where) {
  extra.replaceChildren(el('div.cap', { text: 'searching' }));
  try {
    const r = await ask('load.search', { q, where });
    const t = new Table(where === 'films' ? [{ id: 'name', name: 'name', w: '3fr' }, { id: 'by', name: 'by', w: '1fr', show: (x) => String(x.by ?? x.year ?? '') }, { id: 'from', name: 'from', w: '14ch' }, { id: 'size', name: 'size', w: '10ch', num: true, show: (x) => x.length ? clock(x.length) : mb(x.size) }]
      : where === 'video' ? [{ id: 'name', name: 'name', w: '3fr' }, { id: 'by', name: 'channel', w: '1fr' }, { id: 'length', name: 'length', w: '8ch', num: true, show: (x) => (x.length ? clock(x.length) : '') }]
      : [{ id: 'name', name: 'name', w: '3fr' }, { id: 'by', name: 'by', w: '1fr', show: (x) => String(x.by ?? '') }, { id: 'type', name: 'kind', w: '8ch' }, { id: 'size', name: 'size', w: '10ch', num: true, show: (x) => mb(x.size) }],
    { key: 'found', open: (x) => where === 'films' ? (x.item ? item(x) : x.from === 'youtube' ? add(x.url) : run(ask('load.http', { url: x.url, dir: set().dir }))) : where === 'video' ? add(x.url) : where === 'magnet' ? peek(x.url) : item(x) });
    t.set(r); found = t;
    extra.replaceChildren(el('div.cap', { text: `${r.length} found, double click to take` }), el('div.dl-found', {}, t.node), el('div.dl-pick', {}, el('button', { text: 'close', onclick: () => clear(extra) })));
  } catch (e) { clear(extra); toast(e.message); }
}
async function item(x) {
  try {
    const files = await ask('load.item', { item: x.item });
    extra.replaceChildren(el('div.cap', { text: String(x.name) }), el('div.dl-files', {}, ...files.map((f) => row(f.name, mb(f.size), () => run(ask('load.http', { url: f.url, dir: set().dir }))))), el('div.dl-pick', {}, el('button', { text: 'close', onclick: () => clear(extra) })));
  } catch (e) { toast(e.message); }
}
function actions(e, r) {
  menu(e, [r.name.slice(0, 50),
    ['pause', '', () => act('pause', r)], ['resume', '', () => act('resume', r)],
    r.kind === 'torrent' ? ['check the files again', '', () => act('recheck', r)] : null,
    r.magnet ? ['copy the magnet link', '', () => navigator.clipboard.writeText(r.magnet).then(() => toast('copied'))] : null,
    ['send to films', '', () => { const p = r.path; if (!p || !VIDEO.test(p)) return ask1Film(p); go('films', true, { open: p }); }],
    ['add its folder to the music', '', () => ask('folders.add', { path: r.kind === 'torrent' ? r.path : r.path.replace(/\/[^/]*$/, '') }).then(() => toast('folder added'), (x) => toast(x.message))],
    ['remove from the list (files stay)', '', () => act('remove', r)],
  ].filter(Boolean));
}
/** a torrent is a folder: say which film in it */
async function ask1Film(from) {
  const got = await ask('choose', { kind: 'file', many: true, text: 'films from ' + (from || 'your downloads') });
  if (got?.length) go('films', true, { open: got });
}
function side() {
  const s = set(), num = (label, key) => el('label.fl-slide', {}, el('span', { text: label }), el('input.fl-in', { type: 'number', min: 0, value: s[key], onchange: (e) => { s[key] = Math.max(0, +e.target.value || 0); save(); run(ask('load.limits', { down: s.down, up: s.up })); } }));
  clear(panel).append(el('div.cap', { text: 'add' }),
    row('a .torrent file', '', async () => { const p = await ask('choose', { kind: 'file', text: 'a .torrent file' }); if (p?.length) peek(p[0]); }),
    row('make a torrent of a folder', '', () => make('folder')), row('make a torrent of a file', '', () => make('file')),
    row('save into', s.dir ? s.dir.split('/').pop() : 'Downloads/warteschleife', async () => { const p = await ask('choose', { kind: 'folder' }); if (p?.length) { s.dir = p[0]; save(); side(); } }),
    el('div.cap', { text: 'torrent limits, KB/s, 0 is none' }), num('down', 'down'), num('up', 'up'));
  clear(box).append(el('div.cap', { text: 'search' }),
    row('films', 'all places', () => input.value.trim() && search(input.value.trim(), 'films')),
    row('internet archive', '', () => input.value.trim() && search(input.value.trim(), 'archive')),
    row('magnet search', '', () => input.value.trim() && search(input.value.trim(), 'magnet')),
    row('video sites', 'yt-dlp', () => input.value.trim() && search(input.value.trim(), 'video')),
    el('div.cap', { text: 'your addresses' }),
    ...s.sources.map((u) => row(u.replace(/^https?:\/\/(www\.)?/, ''), '', () => add(u), { oncontext: (e) => menu(e, [['forget', '', () => { s.sources = s.sources.filter((x) => x !== u); save(); side(); }]]) })),
    row('keep the address above', '', () => { const u = input.value.trim(); if (!/^(https?:|magnet:)/.test(u)) return toast('write a web address above first'); if (!s.sources.includes(u)) s.sources.push(u); save(); side(); }),
    el('div.cap', { text: 'only fetch what you may' }));
}
async function make(kind) {
  const p = await ask('choose', { kind, text: 'what to share' }); if (!p?.length) return;
  try { const r = await ask('load.make', { path: p[0], dir: set().dir }); await navigator.clipboard.writeText(r.magnet).catch(() => {}); toast('seeding. magnet link copied, .torrent saved'); refresh(); } catch (e) { toast(e.message); }
}
let input;
function build(node) {
  style('films'); page = node;
  input = el('input.fl-in', { placeholder: 'magnet, hash, web address, or words to search', 'aria-label': 'address or search', spellcheck: 'false', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') add(input.value); } });
  table = new Table([
    { id: 'name', name: 'name', w: '3fr' }, { id: 'kind', name: 'kind', w: '8ch' },
    { id: 'part', name: 'done', w: '7ch', num: true, get: (r) => (r.total ? r.done / r.total : 0), show: (r) => (r.total ? Math.floor((r.done / r.total) * 100) + ' %' : mb(r.done)) },
    { id: 'total', name: 'size', w: '10ch', num: true, show: (r) => mb(r.total) },
    { id: 'speed', name: 'down', w: '10ch', num: true, show: (r) => (r.speed > 1000 ? mb(r.speed) + '/s' : '') },
    { id: 'upSpeed', name: 'up', w: '10ch', num: true, show: (r) => (r.upSpeed > 1000 ? mb(r.upSpeed) + '/s' : '') },
    { id: 'state', name: 'state', w: '2fr' },
  ], { key: 'transfers', menu: (e, picked) => actions(e, picked[0]), open: (r) => { if (r.path && VIDEO.test(r.path)) go('films', true, { open: r.path }); } });
  panel = el('div.side'); box = el('div.side.flip'); extra = el('div.dl-extra'); note = el('div.fl-note');
  node.append(panel, el('div.fl-mid', {}, el('form', { onsubmit: (e) => { e.preventDefault(); add(input.value); } }, input), extra, el('div.dl-table', {}, table.node), note), box);
  setInterval(refresh, 1000);
}
export function draw(node) {
  if (page !== node) build(node); side(); refresh();
  if (S.arg?.magnet) { const m = S.arg.magnet; S.arg = null; add(m); }   // a magnet link from a browser: approve its files before anything is fetched
 if (set().down || set().up) ask('load.limits', { down: set().down, up: set().up }).catch(() => {}); }
export const boot = () => {};
