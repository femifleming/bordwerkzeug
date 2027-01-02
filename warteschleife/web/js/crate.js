// What a Discogs collection is made of, without page or network.
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const who = (l) => (l || []).map((a) => (a.anv || a.name || '').replace(/\s*\(\d+\)$/, '')).join(', ');
/** one copy as discogs lists it, made small */
export function entry(r) {
  const b = r.basic_information || {}, f = b.formats || [];
  return { i: r.instance_id, id: b.id ?? r.id, f: r.folder_id, r: r.rating || 0, t: b.title || '', a: who(b.artists), y: b.year || 0, l: (b.labels?.[0]?.name || '').replace(/\s*\(\d+\)$/, ''), c: b.labels?.[0]?.catno || '',
    fm: f.map((x) => [+x.qty > 1 ? x.qty + ' x ' + x.name : x.name, ...(x.descriptions || []), x.text].filter(Boolean).join(', ')).join(' + '), v: f.some((x) => /vinyl|lathe cut|flexi|shellac|acetate/i.test(x.name)), col: f.map((x) => x.text || '').join(' ').toLowerCase(),
    g: [...(b.styles || []), ...(b.genres || [])], img: b.cover_image || '', th: b.thumb || '', ad: r.date_added || '', n: Object.fromEntries((r.notes || []).map((n) => [n.field_id, n.value])) };
}
/** one hit of the search, once it is in the collection as copy `i` */
export function fromHit(h, i, f, ad) {
  const at = h.title.indexOf(' - '), fm = h.format || [];
  return { i, id: h.id, f, r: 0, t: at < 0 ? h.title : h.title.slice(at + 3), a: at < 0 ? '' : h.title.slice(0, at).replace(/\s*\(\d+\)$/, ''), y: +h.year || 0, l: h.label?.[0] || '', c: h.catno || '', fm: fm.join(', '), v: fm.some((x) => /vinyl|lathe cut|flexi|shellac|acetate/i.test(x)), col: '', g: [...(h.style || []), ...(h.genre || [])], img: h.cover_image || '', th: h.thumb || '', ad, n: {} };
}
export const SORTS = { added: (x) => x.ad, artist: (x) => plain(x.a), title: (x) => plain(x.t), label: (x) => plain(x.l) + ' ' + plain(x.c), year: (x) => x.y, style: (x) => plain(x.g[0]), rating: (x) => x.r };
export function choose(all, { by = 'added', dir = -1, folder = 0, vinyl = true, q = '' } = {}) {
  const words = plain(q).split(' ').filter(Boolean), g = SORTS[by] || SORTS.added;
  return all.filter((x) => (!vinyl || x.v) && (!folder || x.f === folder) && (!words.length || words.every((w) => plain([x.a, x.t, x.l, x.c, x.y, x.fm, ...x.g].join(' ')).includes(w))))
    .sort((a, b) => { const p = g(a), q = g(b); return (!p - !q) || (p < q ? -dir : p > q ? dir : a.i - b.i); });   // what has no value comes last either way
}
/** the songs of this library that are on the record: one id or nothing for every track */
export function owned(x, tracks, songs) {
  const by = new Map(); for (const s of songs) { const k = plain(s.t); by.has(k) ? by.get(k).push(s) : by.set(k, [s]); }
  return tracks.map((t) => { const a = plain(who(t.artists) || x.a), l = by.get(plain(t.title)) || []; return (l.find((s) => plain(s.al) === plain(x.t)) || l.find((s) => a && plain(s.a) && (a.includes(plain(s.a)) || plain(s.a).includes(a))))?.id; });
}
/** when the track list finds nothing: the songs of this library on an album of that name by that artist */
export function albumSongs(x, songs) {
  const t = plain(x.t), a = plain(x.a);
  return songs.filter((s) => plain(s.al) === t && (!a || [s.aa, s.a].some((n) => { n = plain(n); return n && (a.includes(n) || n.includes(a)); }))).map((s) => s.id);
}
const COLOURS = { red: '#b3202a', orange: '#d8691d', yellow: '#dcb92c', gold: '#b8923a', green: '#2d7a48', turquoise: '#2c9a98', blue: '#2a5599', purple: '#6a3d8f', violet: '#6a3d8f', pink: '#d77a9d', white: '#e6e3da', clear: '#c9cfd0', transparent: '#c9cfd0', silver: '#a5a8aa', grey: '#85888a', gray: '#85888a', brown: '#6b4630' };
/** what colour the record is pressed in, as far as discogs says; black otherwise */
export const pressed = (x) => COLOURS[x.col.match(/\p{L}+/gu)?.find((w) => Object.hasOwn(COLOURS, w))] || '#141414';
