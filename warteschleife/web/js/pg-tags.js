// Tags of many files at once. Everything done here only changes the table; the files change when you press save, and undo puts them back.
import { S, D, ask, go, load, save as keep, menu, foot, clock } from './app.js';
import { $, el, clear, toast, rise } from './fx.js';
import { Table, style } from './ui.js';
import { hooks } from './pages.js';
const COLS = ['title', 'artist', 'album', 'albumartist', 'track', 'disc', 'date', 'genre', 'bpm', 'key', 'label', 'comment'], SIDE = [...COLS, 'tracks', 'discs', 'composer', 'remixer', 'catalog', 'grouping', 'mood', 'isrc', 'barcode', 'country', 'released', 'copyright', 'language', 'compilation', 'lyrics'];
const MANY = new Set(['artist', 'albumartist', 'genre', 'composer', 'label', 'mood', 'remixer', 'mbartist']);
let rows = [], table = null, side = null, pg = null, busy = '';
const tell = (e) => toast(e.message || String(e)), base = (p) => p.slice(p.lastIndexOf('/') + 1), stem = (p) => base(p).replace(/\.[^.]+$/, '');
export const val = (r, k) => (r.set[k] ?? r.f[k] ?? []).join('; ');
export const put = (r, k, v) => { const l = (MANY.has(k) ? String(v).split(/\s*;\s*/) : [String(v)]).filter((x) => x.trim()); if (l.join('; ') === (r.f[k] || []).join('; ')) delete r.set[k]; else r.set[k] = l; };
/** pattern with %fields% → the values in a text, or null */
export function match(pattern, text) { const names = [], x = pattern.split(/(%\w+%)/).map((p) => (/^%\w+%$/.test(p) ? (names.push(p.slice(1, -1)), '(.+?)') : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join(''), m = text.match(new RegExp('^' + x + '$')); return m && Object.fromEntries(names.map((n, i) => [n, m[i + 1].trim()])); }
export const fill = (pattern, r) => pattern.replace(/%(\w+)%/g, (_, k) => (k === 'track' ? val(r, k).split('/')[0].padStart(2, '0') : val(r, k)));
export const CASES = { 'lower case': (s) => s.toLowerCase(), 'UPPER CASE': (s) => s.toUpperCase(), 'Every Word': (s) => s.toLowerCase().replace(/(^|[\s([{/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()), 'First letter': (s) => s.toLowerCase().replace(/\p{L}/u, (c) => c.toUpperCase()) };
export function boot() { hooks.songMenu.push((l) => { const p = l.map((s) => s.path).filter(Boolean); return p.length ? [['edit tags', '', () => go('tags', true, p)]] : []; }); }
const picked = () => { const p = table.picked(); return p.length ? p : rows; }, dirty = () => rows.filter((r) => Object.keys(r.set).length || r.cover);
const shown = () => { table.set(rows); edit(); bar(); };
async function open(paths) {
  const l = [...new Set(paths)].slice(0, 5000); busy = 'reading'; bar(); const got = []; // shortcut: 5000 files at once, page through them if that is not enough
  try { for (let i = 0; i < l.length; i += 100) got.push(...await ask('tags.read', { paths: l.slice(i, i + 100) })); } catch (e) { tell(e); }
  busy = ''; const bad = got.filter((r) => r.error); if (bad.length) toast(`${bad.length} not read: ${bad[0].error}`); rows = got.filter((r) => !r.error).map((r) => ({ ...r, set: {} })); shown();
}
function cell(r, k) {
  const n = el('span' + (r.set[k] ? '.changed' : ''), { text: val(r, k) || '\u00a0', title: 'double click to change' });
  n.ondblclick = (e) => { e.stopPropagation(); const i = el('input', { value: val(r, k), 'aria-label': k }); let done = false; const end = (yes) => { if (done) return; done = true; if (yes) put(r, k, i.value); shown(); }; i.onkeydown = (x) => { x.stopPropagation(); if (x.key === 'Enter') end(true); if (x.key === 'Escape') end(false); }; i.onblur = () => end(true); i.onmousedown = (x) => x.stopPropagation(); n.replaceWith(i); i.focus(); i.select(); }; return n;
}
/** the fields of the chosen files; what differs is left alone unless something is typed */
function edit() {
  if (!side) return; const p = table.picked(); if (!p.length) return void clear(side).append(el('div.empty', { text: rows.length ? 'choose files to see their fields; hold shift or command for several' : '' }));
  const names = [...new Set([...SIDE, ...p.flatMap((r) => [...Object.keys(r.f), ...Object.keys(r.set)])])];
  clear(side).append(el('div.head', { text: p.length === 1 ? base(p[0].path) : p.length + ' files' }), el('div.hint', { text: p.some((r) => r.cover) ? 'cover will change' : `${p[0].covers} cover${p[0].covers === 1 ? '' : 's'}` }), ...names.map((k) => { const v = new Set(p.map((r) => val(r, k))), one = v.size === 1, i = el('input', { value: one ? [...v][0] : '', placeholder: one ? '' : 'several', 'aria-label': k }); i.onchange = () => { for (const r of p) put(r, k, i.value); table.fresh(); bar(); i.parentNode.classList.add('changed'); }; return el('label.fld' + (p.some((r) => r.set[k]) ? '.changed' : ''), {}, el('span', { text: k, title: k }), i); }),
    el('button.tab', { text: 'another field', onclick: () => form('another field', { name: '', value: '' }, (a) => { if (!a.name.trim()) throw Error('give it a name'); for (const r of p) put(r, a.name.trim(), a.value); }) }));
}
/** a small form in the side field; `see` shows what would happen */
function form(title, start, done, see) {
  const a = { ...start }, out = el('div.hint', { style: 'white-space:pre-wrap' }), look = () => { try { out.textContent = see ? see(a) : ''; } catch (e) { out.textContent = e.message; } };
  clear(side).append(el('div.head', { text: title }), ...Object.keys(start).map((k) => { const i = el('input', { value: a[k], 'aria-label': k }); i.oninput = () => { a[k] = i.value; look(); }; return el('label.fld', {}, el('span', { text: k }), i); }), out, el('div.acts', {}, el('button.tab', { text: 'do it', onclick: async () => { try { await done(a); shown(); } catch (e) { tell(e); } } }), el('button.tab', { text: 'back', onclick: edit }))); look(); side.querySelector('input')?.focus();
}
const TOOLS = () => { const p = picked(), few = (f) => p.slice(0, 8).map(f).join('\n'); return [
  ['letters', 'case', (e) => menu(e, ['title, artist and album', ...Object.keys(CASES).map((c) => [c, '', () => { for (const r of p) for (const k of ['title', 'artist', 'album', 'albumartist']) if (val(r, k)) put(r, k, CASES[c](val(r, k))); shown(); }])])],
  ['file name to tags', '', () => form('file name to tags', { pattern: '%artist% - %title%' }, (a) => { let n = 0; for (const r of p) { const m = match(a.pattern, stem(r.path)); if (m) { n++; for (const k in m) put(r, k, m[k]); } } toast(`${n} of ${p.length} fit`); }, (a) => few((r) => { const m = match(a.pattern, stem(r.path)); return m ? Object.entries(m).map((x) => x.join(': ')).join('  ') : 'does not fit: ' + stem(r.path); }))],
  ['tags to file name', '', () => { if (dirty().length) return toast('save the tags first'); form('tags to file name', { pattern: '%track% %artist% - %title%' }, async (a) => { const r = await ask('tags.rename', { files: p.map((r) => ({ path: r.path, to: fill(a.pattern, r) })) }), to = new Map(r.done.map((d) => [d.path, d.error ? d.path : d.to])), bad = r.done.filter((d) => d.error); toast(bad.length ? `${bad.length} kept their name: ${bad[0].error}` : 'renamed'); await open(rows.map((x) => to.get(x.path) || x.path)); await load(true, true); }, (a) => few((r) => fill(a.pattern, r))); }],
  ['find and replace', '', () => form('find and replace', { field: 'title', find: '\\s*\\(official.*?\\)', with: '' }, (a) => { const x = new RegExp(a.find, 'giu'); for (const r of p) if (val(r, a.field)) put(r, a.field, val(r, a.field).replace(x, a.with)); }, (a) => { const x = new RegExp(a.find, 'giu'); return few((r) => val(r, a.field).replace(x, a.with)); })],
  ['number the tracks', '', () => { p.forEach((r, i) => { put(r, 'track', i + 1); put(r, 'tracks', p.length); }); shown(); }],
  ['cover from a file', '', async () => { const [file] = await ask('choose', { kind: 'file', text: 'a jpeg or png picture' }); if (file) { for (const r of p) r.cover = { file }; shown(); } }],
  ['make covers smaller', '800 px', () => { for (const r of p) if (r.covers) r.cover = { resize: 800 }; shown(); }], ['take covers out', '', () => { for (const r of p) if (r.covers) r.cover = { remove: true }; shown(); }],
  ['save a cover as a file', '', async () => { const [to] = await ask('choose', { kind: 'save', text: 'where to', name: 'cover.jpg' }); if (to) { await ask('tags.extract', { path: p[0].path, to }); toast('saved'); } }],
  ['save this list', 'csv', async () => { const [to] = await ask('choose', { kind: 'save', text: 'where to', name: 'songs.csv' }), q = (s) => '"' + String(s).replace(/"/g, '""') + '"'; if (to) { await ask('tags.write', { to, text: [[...COLS, 'file'].join(','), ...p.map((r) => [...COLS.map((k) => q(val(r, k))), q(r.path)].join(','))].join('\n') }); toast('saved'); } }],
].map(([a, b, f]) => [a, b, async (e) => { try { await f(e); } catch (x) { tell(x); } }]); };

/** the files in albums, the way their tags say */
export const albums = (l) => { const m = new Map(); for (const r of l) { const k = (val(r, 'album') + '|' + (val(r, 'albumartist') || val(r, 'artist'))).toLowerCase(); (m.get(k) || m.set(k, []).get(k)).push(r); } return [...m.values()].sort((a, b) => b.length - a.length); };
async function lookup() {
  const g = albums(picked()); if (g.length > 1) return void clear(side).append(el('div.head', { text: 'which album' }), ...g.map((l) => el('div.row.act', { onclick: () => find(l) }, el('span.l', { text: val(l[0], 'album') || 'without an album' }), el('span.v', { text: String(l.length) }))), el('button.tab', { text: 'back', onclick: edit })); if (g.length) find(g[0]);
}
function find(l) {
  form('look up at musicbrainz', { album: val(l[0], 'album') || val(l[0], 'title'), artist: val(l[0], 'albumartist') || val(l[0], 'artist') }, () => {}); const go2 = side.querySelector('.acts button'), [al, ar] = side.querySelectorAll('input'), b = el('button.tab', { text: 'search' }); go2.replaceWith(b); const res = el('div'); side.append(res);
  b.onclick = async () => { res.textContent = 'searching'; try { const r = await ask('tags.find', { album: al.value, artist: ar.value, tracks: l.length }); clear(res).append(...(r.length ? r : [null]).map((x) => (x ? el('div.row.act', { title: [x.label, x.catalog, x.country, x.format].filter(Boolean).join(', '), onclick: () => compare(l, x.id) }, el('span.l', { text: `${x.title}, ${x.artist}` }), el('span.v', { text: `${x.date?.slice(0, 4) || ''} ${x.tracks} tr ${x.score}` })) : el('div.hint', { text: 'nothing found; try fewer words' })))); } catch (e) { res.textContent = e.message; } };
  side.append(...(l.length === 1 ? [el('button.tab', { text: 'by its sound (acoustid)', onclick: () => sound(l[0], res) })] : []));
}
async function sound(r, res) {
  const key = D().set.acoustid; if (!key) return form('your acoustid key', { key: '' }, (a) => { D().set.acoustid = a.key.trim(); keep(); toast('kept; press by its sound again'); }, () => 'free at acoustid.org; it also needs fpcalc (brew install chromaprint)');
  res.textContent = 'listening'; try { const l = await ask('tags.fingerprint', { path: r.path, key }); clear(res).append(...l.map((x) => el('div.row.act', { onclick: () => (x.release ? compare([r], x.release) : (put(r, 'title', x.title), put(r, 'artist', x.artist || ''), shown())) }, el('span.l', { text: `${x.title}, ${x.artist || ''}` }), el('span.v', { text: String(x.score) })))); if (!l.length) res.textContent = 'acoustid does not know this sound'; } catch (e) { res.textContent = e.message; }
}
/** old on the left, new on the right; a click leaves a field out; taking them only fills the table */
async function compare(l, id) {
  clear(side).append(el('div.hint', { text: 'getting the album' })); let v; try { v = await ask('tags.release', { id, files: l.map((r) => ({ title: val(r, 'title') || stem(r.path), track: val(r, 'track'), disc: val(r, 'disc'), ms: r.ms })) }); } catch (e) { tell(e); return edit(); }
  if (!v.pairs.length) { toast('no track of this release fits these files'); return edit(); }
  const out = new Set(), fields = Object.keys(v.list[0].f).filter((k) => v.pairs.some(([i, j]) => v.list[j].f[k] && v.list[j].f[k] !== val(l[i], k))), art = el('input', { type: 'checkbox', style: 'width:auto' }); art.checked = v.cover;
  clear(side).append(el('div.head', { text: v.title }), el('div.hint', { text: `${v.pairs.length} of ${l.length} files fit. click a field to leave it out` }), ...fields.map((k) => { const [i, j] = v.pairs.find(([i, j]) => v.list[j].f[k] !== val(l[i], k)) || v.pairs[0], n = el('div.cmp', { title: k, onclick: () => { out.has(k) ? out.delete(k) : out.add(k); n.classList.toggle('off', out.has(k)); } }, el('span'), el('span', { text: val(l[i], k) || '-' }), el('span', { text: k.slice(0, 7) }), el('span', { text: v.list[j].f[k] })); return n; }),
    ...v.pairs.map(([i, j, s]) => el('div.row', {}, el('span.l', { text: `${stem(l[i].path)} → ${v.list[j].f.title}` }), el('span.v', { text: String(s) }))), v.cover ? el('label.hint', {}, art, ' cover too') : null,
    el('div.acts', {}, el('button.tab', { text: 'take these', onclick: () => { for (const [i, j] of v.pairs) { for (const k of fields) if (!out.has(k) && v.list[j].f[k]) put(l[i], k, v.list[j].f[k]); if (v.cover && art.checked) l[i].cover = { url: `https://coverartarchive.org/release/${v.id}/front-1200` }; } shown(); toast('look it over, then save'); } }), el('button.tab', { text: 'back', onclick: edit }))); rise([...side.children].slice(0, 30));
}
async function write() {
  const l = dirty(); if (!l.length || busy) return; busy = 'saving'; bar(); let bad = [], n = 0;
  try { for (let i = 0; i < l.length; i += 25) { const r = await ask('tags.save', { name: 'tags', files: l.slice(i, i + 25).map((r) => ({ path: r.path, set: r.set, cover: r.cover })) }); for (const d of r.done) { const x = l.find((r) => r.path === d.path); if (d.error) bad.push(d); else { n++; x.ok = true; } } } } catch (e) { tell(e); }
  const again = await ask('tags.read', { paths: l.filter((r) => r.ok).map((r) => r.path) }).catch(() => []); for (const a of again) { const x = rows.find((r) => r.path === a.path); if (!a.error) Object.assign(x, a, { set: {}, cover: undefined, ok: false }); }
  busy = ''; toast(bad.length ? `${n} saved, ${bad.length} not: ${bad[0].error}` : `${n} saved`); shown(); await load(true, true);
}
async function undo(e) {
  const l = await ask('tags.undos').catch(() => []); if (!l.length) return toast('nothing to take back');
  menu(e, ['put back the old values', ...l.slice(0, 12).map((u) => [`${u.name || 'tags'}, ${u.files} file${u.files === 1 ? '' : 's'}`, new Date(u.at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), async () => { try { const r = await ask('tags.undo', { id: u.id }), bad = r.done.filter((d) => d.error); toast(bad.length ? `${bad.length} not put back: ${bad[0].error}` : 'as it was'); await open(rows.map((x) => r.done.find((d) => d.path === x.path && d.to)?.to || x.path)); await load(true, true); } catch (x) { tell(x); } }])]);
}
function bar() {
  const b = pg && $('.acts', pg); if (!b) return; const n = dirty().length;
  clear(b).append(el('button.tab', { text: 'choose files', onclick: async () => { try { const p = await ask('choose', { kind: 'file', text: 'sound files', many: true }); if (p.length) open(p); } catch (e) { tell(e); } } }), ...(rows.length ? [el('button.tab', { text: 'tools', onclick: (e) => menu(e, [`${picked().length} files`, ...TOOLS().map(([a, r, f]) => [a, r, () => f(e)])]) }), el('button.tab', { text: 'look up', onclick: lookup })] : []), el('button.tab', { text: 'undo', onclick: undo }), ...(n ? [el('button.tab', { text: 'forget changes', onclick: () => { for (const r of rows) { r.set = {}; r.cover = undefined; } shown(); } }), el('button.tab.on', { text: `save ${n} file${n === 1 ? '' : 's'}`, onclick: write })] : [])); $('.note', pg).textContent = busy || (n ? 'not saved yet' : 'saved'); $('.n', pg).textContent = rows.length;
}
export function draw(node, fresh) {
  style('workshop'); pg = node;
  if (!table) { table = new Table([...COLS.map((k) => ({ id: k, name: k, w: ['title', 'artist', 'album'].includes(k) ? 'minmax(0,2fr)' : ['track', 'disc', 'date', 'bpm', 'key'].includes(k) ? '54px' : 'minmax(0,1fr)', get: (r) => val(r, k), show: (r) => cell(r, k) })), { id: 'ms', name: 'time', w: '54px', right: true, get: (r) => r.ms, show: (r) => clock(r.ms / 1000) }], { key: 'tags', pick: edit, menu: (e) => menu(e, TOOLS().map(([a, r, f]) => [a, r, () => f(e)])), empty: 'choose files, or right click songs anywhere and take edit tags' }); side = el('div.scrolls'); }
  if (!node.firstChild) node.append(el('div.mainfield.ws', {}, el('div.top', {}, el('span.n'), el('span.name', { text: 'tags' }), el('span.note')), el('div.acts'), table.node), el('div.side.ws', {}, side));
  const a = S.arg; if (Array.isArray(a) && a.length) { S.arg = null; if (dirty().length) toast('save or forget the changes first'); else open(a); } else shown(); foot();
}
