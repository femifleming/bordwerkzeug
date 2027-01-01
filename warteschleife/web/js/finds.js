// Goes looking outside the library: the catalogues of labels and artists that are liked, new things under liked tags,
// artists that people hear next to the liked ones. Names of labels, artists and tags are sent, nothing else.
import { bandcampPage, owned, some } from './taste.js';
import { leanings } from './words.js';

const key = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\b(records|recordings|music|label)\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');
export const findKey = (x) => key(x.artist) + '|' + key(x.title);
/** The Bandcamp site of a label or an artist, from the addresses inside the files. */
export function siteOf(name, songs, hosts) {
  const k = key(name); if (!k) return ''; const n = new Map();
  for (const s of songs) { const h = hosts[s.id]; if (h) n.set(h, (n.get(h) ?? 0) + 1); }
  for (const [h] of [...n].sort((a, b) => b[1] - a[1])) { const c = key(h.replace('.bandcamp.com', '')); if (c.length > 2 && (c.includes(k) || (k.includes(c) && c.length >= k.length * 0.6))) return h; }
  return '';
}
const pickSome = (a, n) => { const x = [...a], out = []; while (out.length < n && x.length) out.push(...x.splice(Math.floor(Math.random() ** 1.6 * x.length), 1)); return out; };

/** @returns {Promise<{asked:number, failed:string[]}>} */
export async function look({ songs, taste, hosts, token, web, add, say, stopped }) {
  const mine = owned(songs), failed = new Set(); let asked = 0;
  const get = async (url, body) => { if (stopped()) throw 'stop'; asked++; const r = await web(url, body); if (stopped()) throw 'stop'; if (r.code !== 200) { failed.add(new URL(url).host.replace(/^.*?(\w+\.\w+)$/, '$1')); return null; } return r.text; };
  const json = async (url, body) => { const t = await get(url, body); try { return t && JSON.parse(t); } catch { return null; } };
  const site = async (name, own, label) => {
    const h = siteOf(name, own, hosts); if (h) return h;
    const r = await json('https://bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic', { search_text: name, search_filter: 'b', full_page: false, fan_id: null });
    const b = r?.auto?.results?.find((x) => key(x.name) === key(name) && (!label || x.is_label)); try { return b ? new URL(b.item_url_root).host : ''; } catch { return ''; }
  };
  const give = (x) => { if (x.title ? !mine.album(x.title) : !mine.artist(x.artist)) add(x); };
  const discogs = async (label) => {
    if (!token) return; const q = await json(`https://api.discogs.com/database/search?type=label&per_page=5&q=${encodeURIComponent(label)}`), hit = q?.results?.find((x) => key(x.title) === key(label)); if (!hit?.id) return;
    const r = await json(`https://api.discogs.com/labels/${Number(hit.id)}/releases?per_page=100&sort=year&sort_order=desc`), seen = new Set();
    const l = (r?.releases || []).filter((x) => { const k = key(x.artist + x.title); if (seen.has(k) || mine.album(x.title)) return false; seen.add(k); return true; });
    for (const x of some(l, 2, 3)) give({ kind: 'labels', artist: x.artist.replace(/\s*\(\d+\)$/, ''), title: x.title, link: `https://www.discogs.com/release/${Number(x.id)}`, why: `on ${label}${x.year ? ', ' + x.year : ''}`, from: 'discogs' });
  };
  try {
    const labels = pickSome(taste.top('l', 30, 4).map((x) => x[0]), 9), artists = pickSome(taste.top('a', 40, 4).map((x) => x[0]), 9), tags = [...new Set([...leanings(2), ...pickSome(taste.top('t', 24, 12).map((x) => x[0]), 6)])].slice(0, 7);
    for (const l of labels) {
      const own = songs.filter((s) => s.label && taste.labelKey(s) === l), name = own[0]?.label || l; say(`label ${name}`);
      const h = await site(name, own, true), page = h && await get(`https://${h}/music`), list = page ? bandcampPage(page, `https://${h}/music`).filter((x) => !mine.album(x.title)) : [];
      for (const x of some(list, 2, 3)) give({ ...x, kind: 'labels', why: `on ${name}`, from: 'bandcamp' });
      await discogs(name);
    }
    for (const a of artists) {
      say(a); const own = songs.filter((s) => s.a === a), h = await site(a, own, false), page = h && await get(`https://${h}/music`);
      for (const x of some(page ? bandcampPage(page, `https://${h}/music`).filter((y) => !mine.album(y.title)) : [], 1, 1)) give({ ...x, artist: x.artist || a, kind: 'artists', why: `more by ${a}`, from: 'bandcamp' });
    }
    for (const t of tags) for (const slice of ['new', 'top']) {
      say(`${t}, ${slice}`); const r = await json('https://bandcamp.com/api/discover/1/discover_web', { category_id: 0, tag_norm_names: [t.replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, '-')], geoname_id: 0, slice, time_facet_id: null, cursor: '*', size: 30, include_result_types: ['a'] });
      let n = 0; for (const x of some(r?.results || [], 0, 30)) { const artist = x.albumArtist || x.bandName; if (n >= 3 || !artist || !x.title || mine.artist(artist)) continue; let u; try { u = new URL(x.itemUrl); } catch { continue; } if (u.protocol !== 'https:') continue; n++; give({ kind: 'tags', artist, title: x.title, link: u.origin + u.pathname, why: `${t}, ${slice === 'new' ? 'just out' : 'much bought'}`, from: 'bandcamp' }); }
    }
    for (const a of artists.slice(0, 5)) {
      say(`near ${a}`); const q = await json(`https://musicbrainz.org/ws/2/artist?fmt=json&limit=3&query=${encodeURIComponent('artist:"' + a.replace(/["\\]/g, ' ') + '"')}`), hit = q?.artists?.find((x) => key(x.name) === key(a)); if (!hit) continue;
      const near = await json(`https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=${encodeURIComponent(hit.id)}&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`);
      for (const x of some((Array.isArray(near) ? near : []).filter((y) => y.name && !mine.artist(y.name)).slice(0, 40), 1, 3)) give({ kind: 'near', artist: x.name, title: '', link: 'https://bandcamp.com/search?q=' + encodeURIComponent(x.name), why: `heard next to ${a}`, from: 'listenbrainz' });
    }
  } catch (e) { if (e !== 'stop') throw e; }
  return { asked, failed: [...failed] };
}
