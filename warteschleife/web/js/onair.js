// What a radio station says it plays: the artist and the song in it, a cover for them, and where to find them. No imports, so node can test it.
const plain = (s) => (s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const bare = (s) => s.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\s(feat|ft|featuring)\.?\s.*$/i, ' ').replace(/\s+/g, ' ').trim();
/** "artist - song" as stations write it, without the station's own name, greetings or web addresses; without a dash only the words are known */
export function heardAs(title, station = '') {
  const me = plain(station), junk = (p) => { const x = plain(p); return !x || /^(www|https?)\b|\.(com|net|org|fm|de|nl|uk)\b|\b\d+ ?k(bps)?$|^(on air|now playing|playing|stream|radio)$/i.test(p.trim()) || (me.length > 2 && (x === me || x.includes(me) || (x.length > 3 && me.includes(x)))); };
  const clean = (title || '').replace(/^\s*(now playing|now|playing|on air|current(ly)? playing)\s*[:>\-–]\s*/i, '').trim(), parts = clean.split(/\s+[-–—|~]\s+/).filter((p) => !junk(p));
  if (!parts.length) return { a: '', t: '' };
  if (parts.length === 1) { const by = /^(.+?)\s+by\s+(.+)$/i.exec(parts[0]); return by ? { a: by[2].trim(), t: by[1].trim() } : { a: '', t: parts[0].trim() }; }
  return { a: parts[0].trim(), t: parts.slice(1).join(' - ').trim() };
}
export const links = (a, t) => { const q = encodeURIComponent(`${a} ${bare(t)}`.trim()); return [['bandcamp', 'https://bandcamp.com/search?q='], ['discogs', 'https://www.discogs.com/search/?type=all&q='], ['beatport', 'https://www.beatport.com/search?q='], ['youtube', 'https://www.youtube.com/results?search_query='], ['soundcloud', 'https://soundcloud.com/search?q=']].map(([n, u]) => [n, u + q]); };
/** the first hit whose artist is really the one that was asked for */
export const match = (list, a) => { const x = plain(a); return (list || []).find((r) => { const y = plain(r.artistName); return r.artworkUrl100 && x && y && (` ${y} `.includes(` ${x} `) || ` ${x} `.includes(` ${y} `)); }) || null; };
const json = async (ask, url, again = 2) => { const r = await ask('web.get', { url }); if (r.code === 200) return JSON.parse(r.text); if (again && (r.code === 503 || r.code === 429)) { await new Promise((ok) => setTimeout(ok, 1500)); return json(ask, url, again - 1); } throw new Error('no answer: ' + r.code); };
const seen = new Map();
/** the first release on discogs with this song whose artist is the one asked for */
async function discogs(ask, a, t, token) {
  const r = await ask('web.get', { url: 'https://api.discogs.com/database/search?' + new URLSearchParams({ type: 'release', artist: bare(a), track: bare(t), per_page: 8 }), token }); if (r.code !== 200) return null;
  const x = plain(bare(a)), hit = (JSON.parse(r.text).results || []).find((h) => { const y = plain(String(h.title).split(' - ')[0]); return h.cover_image && !/spacer\.gif/.test(h.cover_image) && x && y && (` ${y} `.includes(` ${x} `) || ` ${x} `.includes(` ${y} `)); });
  return hit && { art: '/proxy?url=' + encodeURIComponent(hit.cover_image), al: String(hit.title).split(' - ').slice(1).join(' - '), url: 'https://www.discogs.com' + hit.uri, label: hit.label?.[0], year: hit.year };
}
/** {art, al, url} or null; asked once for every song; discogs first when there is a token */
export function cover(ask, a, t, token) {
  if (!a || !t) return Promise.resolve(null); const k = plain(a + ' ' + bare(t)); if (seen.has(k)) return seen.get(k); if (seen.size > 500) seen.clear();
  const p = (token ? discogs(ask, a, t, token).catch(() => null) : Promise.resolve(null)).then((d) => d || json(ask, 'https://itunes.apple.com/search?' + new URLSearchParams({ media: 'music', entity: 'song', limit: 8, term: `${bare(a)} ${bare(t)}` })).then((r) => { const x = match(r?.results, bare(a)); return x && { art: '/proxy?url=' + encodeURIComponent(x.artworkUrl100.replace('100x100', '600x600')), al: x.collectionName, url: x.trackViewUrl }; }));
  p.catch(() => seen.delete(k)); seen.set(k, p); return p;
}
/** names of artists that are heard by the same people */
export async function similar(ask, a) {
  const r = await json(ask, 'https://musicbrainz.org/ws/2/artist?' + new URLSearchParams({ fmt: 'json', limit: 3, query: `artist:"${a.replace(/["\\]/g, ' ')}"` })), hit = r?.artists?.find((x) => plain(x.name) === plain(a)); if (!hit) return [];
  const l = await json(ask, `https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${encodeURIComponent(hit.id)}&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`); return Array.isArray(l) ? [...new Set(l.map((x) => x.name).filter(Boolean))].slice(0, 12) : [];
}
