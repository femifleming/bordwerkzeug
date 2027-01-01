// The film collection without a page (node tests it): what a file name says, what a .nfo says, what Wikipedia and Wikidata
// say, and searching in all of it. The ideas are Kodi's: clean the name, look it up, then browse by what was found.
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const TAG = /[\s([]+(?:2160p|1080[pi]|720p|576p|480p|4k|uhd|blu-?ray|b[dr]-?rip|web-?dl|web-?rip|web|hdtv|hd-?rip|dvd-?rip|dvd-?scr|dvd|[xh] ?26[45]|hevc|avc|xvid|divx|remux|unrated|extended|remastered|director'?s cut|criterion|proper|repack|multi|ac3|dts|aac|10bit|hdr|imax|cd ?\d)(?=[\s)\].-]|$)/i;
const words = (s) => s.replace(/^\[[^\]]*\]\s*/, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
const trim = (s) => s.replace(/[\s([{-]+$/, '').replace(/^[\s)\]}-]+/, '').trim();
function split(s) {
  const cut = s.search(TAG); if (cut > 0) s = s.slice(0, cut);
  const y = [...s.matchAll(/(?<!\d)(19\d\d|20\d\d)(?!\d)/g)].filter((m) => m.index > 0).pop();   // the last one: "blade runner 2049 2017"; never the first word: "1917"
  return { title: trim(y ? s.slice(0, y.index) : s), year: y ? +y[1] : 0 };
}
/** what the path of a film says: { title, year } and for an episode { show, season, episode } */
export function clean(path) {
  const parts = path.split('/').filter(Boolean), base = words(parts.pop().replace(/\.[^.]*$/, '')), up = parts.map(words);
  const e = base.match(/^(.*?)[\s-]*(?:\bs(\d{1,2})[\s-]*e(\d{1,3})|\b(\d{1,2})x(\d{2,3})\b)(.*)$/i);
  if (e) {
    let dir = up.pop() || ''; if (/^(season|series|staffel|seizoen|s)\s*\d+$/i.test(dir)) dir = up.pop() || '';
    const s = split(e[1] || dir), tail = trim(split(' ' + e[6]).title.replace(/^[\s-]+/, ''));
    return { show: s.title, year: s.year, season: +(e[2] || e[4]), episode: +(e[3] || e[5]), title: tail };
  }
  const own = split(base), dir = split(up.pop() || '');
  return (!own.year && dir.year && dir.title) || /^(movie|film|video|title\d*|cd ?\d)$/i.test(own.title) ? dir : own;
}
/** a sample or a trailer is not a film */
export const extra = (path) => /(^|[\s._/-])(sample|trailer)s?([\s._-]|\/|$)/i.test(path.split('/').slice(-2).join('/').replace(/\.[^.]*$/, ''));

const plain = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&(lt|gt|quot|apos|amp);/g, (_, x) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[x]).replace(/\s+/g, ' ').trim();
/** what a .nfo in Kodi's form says; null when it is something else */
export function nfo(text) {
  const x = String(text || ''); if (!/<(movie|episodedetails|tvshow)[\s>]/.test(x)) return null;
  const cast = [...x.matchAll(/<actor>([\s\S]*?)<\/actor>/g)].map((m) => plain(m[1].match(/<name>([\s\S]*?)<\/name>/)?.[1] || '')).filter(Boolean), top = x.replace(/<actor>[\s\S]*?<\/actor>/g, '');
  const all = (t) => [...top.matchAll(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'g'))].map((m) => plain(m[1])).filter(Boolean), one = (t) => all(t)[0] || '';
  return { title: one('title'), year: +(one('year') || one('premiered').slice(0, 4)) || 0, plot: one('plot') || one('outline'), genres: all('genre').flatMap((g) => g.toLowerCase().split(/\s*[/,]\s*/)), directors: all('director'), cast: cast.slice(0, 12), lands: all('country'), mins: parseInt(one('runtime')) || 0 };
}

const j = async (web, url) => { const r = await web(url); if (r.code !== 200) throw new Error('the look-up did not answer (' + (r.code || 'no answer') + ')'); return JSON.parse(r.text); };
/** which of the pages found is about this film; null when none is close */
export function best(pages, { title, year, show }) {
  const want = fold(show || title), kind = show ? /television|series|sitcom|anime|miniseries/i : /\bfilms?\b|movie|documentary/i;
  const mark = (p) => { const t = fold(p.title.replace(/\s*\([^)]*\)$/, '')), said = (p.extract || '').slice(0, 400);
    if (!kind.test(said) && !kind.test(p.title)) return 0;
    return (t === want ? 3 : t.startsWith(want + ' ') || want.startsWith(t + ' ') ? 1 : 0) + (year && [year - 1, year, year + 1].some((y) => (p.title + said).includes(y)) ? 2 : 0) - (p.index || 0) * 0.01; };
  const l = pages.map((p) => [mark(p), p]).sort((a, b) => b[0] - a[0]); return l[0]?.[0] >= 1.9 ? l[0][1] : null;
}
/** looks one film or show up; null when nobody knows it */
export async function look(web, guess) {
  const q = guess.show ? `${guess.show} television series` : `${guess.title} ${guess.year || ''} film`;
  const d = await j(web, 'https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=5&prop=pageimages|extracts|pageprops&exintro=1&explaintext=1&exlimit=5&exsentences=4&pilicense=any&pithumbsize=400&ppprop=wikibase_item&gsrsearch=' + encodeURIComponent(q));
  const p = best(Object.values(d.query?.pages || {}), guess); if (!p) return null;
  const r = { title: p.title.replace(/\s*\([^)]*\)$/, ''), year: guess.year, plot: p.extract || '', poster: p.thumbnail?.source || '', page: 'https://en.wikipedia.org/?curid=' + p.pageid, genres: [], directors: [], cast: [], lands: [], mins: 0 };
  const id = p.pageprops?.wikibase_item; if (!id) return r;
  const c = (await j(web, 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=' + id)).entities?.[id]?.claims || {};
  const val = (k) => (c[k] || []).filter((x) => x.rank !== 'deprecated').map((x) => x.mainsnak?.datavalue?.value).filter(Boolean), ids = (k, n) => val(k).slice(0, n).map((v) => v.id);
  const want = { genres: ids('P136', 4), directors: ids('P57', 3), cast: ids('P161', 12), lands: ids('P495', 3) }, every = [...new Set(Object.values(want).flat())];
  const said = every.length ? (await j(web, 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=en|mul&ids=' + every.join('|'))).entities || {} : {};
  for (const k in want) r[k] = want[k].map((i) => said[i]?.labels?.en?.value || said[i]?.labels?.mul?.value).filter(Boolean);
  r.genres = [...new Set(r.genres.map((g) => g.replace(/\s+(film|television series|series)$/i, '').toLowerCase()))];
  const years = [...val('P577'), ...val('P580')].map((v) => +v.time?.slice(1, 5)).filter(Boolean); if (years.length) r.year = Math.min(...years);
  r.mins = Math.round(+val('P2047')[0]?.amount) || 0; return r;
}

/** files and what is known about them become films; the episodes of one show become one */
export function gather(files, known, seen = {}, recent = []) {
  const at = new Map(recent.map((x) => [x.path, x])), shows = new Map(), out = [];
  for (const f of files) {
    if (extra(f.path)) continue;
    const g = clean(f.path), key = g.show ? 'show:' + fold(g.show) : f.path, own = nfo(f.nfo), k = known[key] || {}, r = at.get(f.path);
    const file = { path: f.path, season: g.season, episode: g.episode, title: (g.show && own?.title) || g.title, t: r?.t || 0, d: r?.d || 0, seen: !!seen[f.path] };
    if (g.show && shows.has(key)) { const s = shows.get(key); s.files.push(file); s.added = Math.max(s.added, f.added); continue; }
    const has = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => (Array.isArray(v) ? v.length : v)));
    const x = { title: g.show || g.title, year: g.year, plot: '', genres: [], directors: [], cast: [], lands: [], mins: 0, ...has(k), ...(g.show ? {} : has(own)), key, guess: g, show: !!g.show, asked: key in known, own: !!own, added: f.added, files: [file] };
    if (f.poster) x.local = f.poster; if (g.show) shows.set(key, x); out.push(x);
  }
  for (const s of shows.values()) s.files.sort((a, b) => a.season - b.season || a.episode - b.episode);
  for (const x of out) { x.seen = x.files.every((f) => f.seen); x.going = !x.seen && x.files.some((f) => f.t > 30 || f.seen); x.hay = fold([x.title, x.year, x.plot, ...x.genres, ...x.directors, ...x.cast, ...x.lands, ...x.files.map((f) => f.title + ' ' + f.path.split('/').pop())].join(' ')); }
  return out;
}
const sortKey = (t) => fold(t).replace(/^(the|a|an|der|die|das|de|het|le|la|les) (?=.)/, '');
export const SORTS = { title: (a, b) => sortKey(a.title).localeCompare(sortKey(b.title), 'en', { numeric: true }), year: (a, b) => b.year - a.year, added: (a, b) => b.added - a.added, length: (a, b) => (a.mins || 1e9) - (b.mins || 1e9) };
const decade = (y) => (y ? Math.floor(y / 10) * 10 + 's' : '');
export const GROUPS = { genre: (x) => x.genres, decade: (x) => [decade(x.year)].filter(Boolean), director: (x) => x.directors, actor: (x) => x.cast, country: (x) => x.lands };
export const SHOW = { all: () => true, unseen: (x) => !x.seen, 'in progress': (x) => x.going, seen: (x) => x.seen, films: (x) => !x.show, series: (x) => x.show };
/** the films that fit: every word somewhere, and every chosen group */
export function sift(all, { q = '', show = 'all', by = {}, sort = 'title' } = {}) {
  const w = fold(q).split(' ').filter(Boolean);
  return all.filter((x) => SHOW[show](x) && w.every((k) => x.hay.includes(k)) && Object.entries(by).every(([g, v]) => !v || GROUPS[g](x).includes(v))).sort((a, b) => SORTS[sort](a, b) || SORTS.title(a, b));
}
/** how often each value of a group occurs, most first */
export function count(list, g) { const n = new Map(); for (const x of list) for (const v of GROUPS[g](x)) n.set(v, (n.get(v) || 0) + 1); return [...n].sort((a, b) => (g === 'decade' ? b[0].localeCompare(a[0]) : b[1] - a[1] || a[0].localeCompare(b[0]))); }

/** films that the Internet Archive has and gives away */
export async function archive(web, q) {
  const w = fold(q); if (!w) return [];
  const d = await j(web, 'https://archive.org/advancedsearch.php?output=json&rows=40&sort[]=downloads+desc&fl[]=identifier&fl[]=title&fl[]=year&fl[]=description&q=' + encodeURIComponent(`mediatype:movies AND collection:(feature_films OR silent_films OR animationandcartoons OR prelinger) AND (${w})`));
  return (d.response?.docs || []).map((x) => ({ key: 'archive:' + x.identifier, id: x.identifier, title: String([x.title].flat()[0] || x.identifier), year: +x.year || 0, plot: plain([x.description].flat().join(' ')).slice(0, 900), poster: 'https://archive.org/services/img/' + encodeURIComponent(x.identifier), genres: [], directors: [], cast: [], lands: [], mins: 0, files: [] }));
}
/** the address of the film itself: the largest mp4 */
export async function address(web, id) {
  const d = await j(web, 'https://archive.org/metadata/' + encodeURIComponent(id) + '/files'), l = (d.result || []).filter((f) => /\.(mp4|m4v)$/i.test(f.name)).sort((a, b) => b.size - a.size);
  if (!l.length) throw new Error('there is no mp4 of this film'); return 'https://archive.org/download/' + encodeURIComponent(id) + '/' + l[0].name.split('/').map(encodeURIComponent).join('/');
}
