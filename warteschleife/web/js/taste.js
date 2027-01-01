// What someone likes, worked out from favourites, plays, skips and what was played here lately. Stations, the weekly
// list and the suggestions all lean on it. Pure logic: no DOM.
import { normLabel, shuffled, rng } from './core.js';

const DAY = 86400;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = (a) => a.reduce((n, x) => n + x, 0);

// the monday a date belongs to, as yyyy-mm-dd in local time
export function weekOf(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const seedOf = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const features = (s) => [s.a && 'a:' + s.a, s.label && 'l:' + normLabel(s.label), s.al && 'r:' + s.a + '\x01' + s.al, s.fam !== 'no genre' && 'f:' + s.fam,
  s.bpm && 'b:' + Math.round(s.bpm / 8), ...s.tags.map((t) => 't:' + t)].filter(Boolean);
const WEIGHT = { a: 0.9, l: 0.6, r: 0.3, f: 0.5, b: 0.3 };

/** log: [song id, unix time, 1 heard or -1 skipped] */
export function learn(songs, log = [], now = Date.now() / 1000) {
  const recent = new Map(), last = new Map();
  for (const [id, at, v] of log) {
    recent.set(id, (recent.get(id) ?? 0) + 1.5 * v * Math.exp(-(now - at) / (21 * DAY)));
    if (v > 0) last.set(id, Math.max(at, last.get(id) ?? 0));
  }
  const heat = new Map(), of = new Map();
  let all = 0;
  for (const s of songs) {
    const at = Math.max(s.lp || 0, last.get(s.id) ?? 0);
    if (at) last.set(s.id, at);
    const h = (s.fav ? 4 : 0) + Math.log2(1 + s.p) + (at ? Math.exp(-(now - at) / (30 * DAY)) : 0) + (recent.get(s.id) ?? 0) - (s.sk > s.p ? 0.5 : 0);
    heat.set(s.id, h); all += Math.max(0, h);
    for (const k of features(s)) { const e = of.get(k) ?? of.set(k, { h: 0, n: 0 }).get(k); e.h += h; e.n++; }
  }
  const mean = Math.max(all / Math.max(1, songs.length), 0.01);
  const like = new Map(); // how much warmer than the average song, with small numbers held back
  for (const [k, { h, n }] of of) { const m = k[0] === 'a' || k[0] === 'r' ? 3 : 8; like.set(k, clamp(Math.log(Math.max(0.05, h + m * mean) / ((n + m) * mean)), -2, 3)); }
  const score = (s) => {
    let x = 0; const tags = [];
    for (const k of features(s)) { const v = like.get(k) ?? 0; if (k[0] === 't') tags.push(v); else x += WEIGHT[k[0]] * v; }
    tags.sort((a, b) => b - a);
    return x + (tags.length ? 0.5 * sum(tags.slice(0, 2)) / Math.min(2, tags.length) : 0) + clamp(recent.get(s.id) ?? 0, -2, 0);
  };
  const top = (kind, n, least = 3) => [...of].filter(([k, e]) => k[0] === kind && e.n >= least && like.get(k) > 0).map(([k, e]) => [k.slice(2), like.get(k) * Math.sqrt(Math.max(0, e.h))]).sort((a, b) => b[1] - a[1]).slice(0, n);
  return { heat, last, like, score, top, now, labelKey };
}

export const labelKey = (s) => normLabel(s.label);
export const count = {}; // songs per station, for the page; emptied when the library changes
const music = (s) => s.fam !== 'spoken' && s.ms > 60000;
const fresh = (s) => s.p <= 1 && !s.fav;
// weighted draw without putting back; at most `per` of one artist
function draw(list, n, weight, rand, { per = 1, perLabel = 2, used = { a: new Map(), l: new Map() } } = {}) {
  const out = [];
  // the exponential trick: one pass gives a weighted order
  for (const [, s] of list.map((s) => [-Math.log(1 - rand()) / Math.max(1e-9, weight(s)), s]).sort((a, b) => a[0] - b[0])) {
    if (out.length >= n) break;
    const a = s.a || s.id, l = s.label ? normLabel(s.label) : '';
    if ((used.a.get(a) ?? 0) >= per || (l && (used.l.get(l) ?? 0) >= perLabel)) continue;
    used.a.set(a, (used.a.get(a) ?? 0) + 1); if (l) used.l.set(l, (used.l.get(l) ?? 0) + 1);
    out.push(s);
  }
  return out;
}

/** Thirty songs of the library: mostly unplayed and close to the taste, some by loved artists, a few from further away. */
export function weekly(songs, t, week, old = []) {
  const rand = rng(seedOf(week)), gone = new Set(old), used = { a: new Map(), l: new Map() };
  const pool = songs.filter((s) => music(s) && s.ms < 900000 && fresh(s) && !gone.has(s.id));
  const best = pool.map((s) => [t.score(s), s]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(300, pool.length / 8)).map((x) => x[1]);
  const pick = draw(best, 20, (s) => Math.exp(t.score(s)), rand, { used });
  const left = () => pool.filter((s) => !pick.includes(s));
  pick.push(...draw(left().filter((s) => (t.like.get('a:' + s.a) ?? 0) > 0.7), 6, (s) => Math.exp(t.like.get('a:' + s.a)), rand, { used }));
  pick.push(...draw(left(), 30 - pick.length, () => 1, rand, { used }));
  return shuffled(pick.map((s) => s.id), new Map(pick.map((s) => [s.id, s])), 'tempo', seedOf(week));
}

export function mightLike(songs, t, seed, n = 100) {
  const rand = rng(seed), used = { a: new Map(), l: new Map() };
  const best = songs.filter((s) => music(s) && fresh(s)).map((s) => [t.score(s) + rand() * 0.6, s]).sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const [, s] of best) { if (out.length >= n) break; const a = s.a || s.id, l = normLabel(s.label || ''); if ((used.a.get(a) ?? 0) >= 2 || (l && (used.l.get(l) ?? 0) >= 6)) continue; used.a.set(a, (used.a.get(a) ?? 0) + 1); used.l.set(l, (used.l.get(l) ?? 0) + 1); out.push(s.id); }
  return out;
}
export function longAgo(songs, t, seed, n = 100) {
  const rand = rng(seed);
  return draw(songs.filter((s) => music(s) && (s.fav || s.p >= 3) && t.now - (t.last.get(s.id) ?? 0) > 60 * DAY), n, (s) => t.heat.get(s.id) ** 2, rand, { per: 4, perLabel: 12 }).map((s) => s.id);
}

// rare tags say more about a song than common ones
export function likeness(songs) {
  const n = new Map(); for (const s of songs) for (const g of s.tags) n.set(g, (n.get(g) ?? 0) + 1);
  const idf = (g) => Math.log(songs.length / (n.get(g) ?? 1)) / 4;
  return (a, b) => {
    let x = a.fam === b.fam && a.fam !== 'no genre' ? 1 : 0;
    for (const g of a.tags) if (b.tags.includes(g)) x += idf(g);
    if (a.label && normLabel(a.label) === normLabel(b.label)) x += 1.5;
    if (a.vibe && a.vibe === b.vibe) x += 0.5;
    if (a.bpm && b.bpm) { const d = Math.abs(Math.log2(a.bpm / b.bpm)) % 1; x += Math.min(d, 1 - d) < 0.06 ? 1 : -0.4; }
    if (a.y && b.y) x += 0.4 * Math.exp(-Math.abs(a.y - b.y) / 8);
    return x;
  };
}
/** Songs by others that sit close to what an artist here sounds like. */
export function because(songs, artist, t, seed, n = 40) {
  const own = songs.filter((s) => s.a === artist).sort((a, b) => t.heat.get(b.id) - t.heat.get(a.id)).slice(0, 4), close = likeness(songs), rand = rng(seed), per = new Map();
  if (!own.length) return [];
  return songs.filter((s) => music(s) && s.a !== artist && !s.fav).map((s) => [sum(own.map((o) => close(o, s))) / own.length + 0.4 * t.score(s) + rand() * 0.4, s]).sort((a, b) => b[0] - a[0])
    .filter(([, s]) => { const k = per.get(s.a) ?? 0; per.set(s.a, k + 1); return k < 2; }).slice(0, n).map((x) => x[1].id);
}

// ---- stations ---------------------------------------------------------------------------------------------------
// tags decide first; a family lets songs in that have no finer tag; bpm and vibe weigh in where they are known
const st = (name, text, tags, fams = '', bpm = null, vibes = '') => ({ id: name, name, text, tags: new RegExp(`(?<![a-z])(?:${tags})(?![a-z])`), fams: fams ? fams.split(',') : [], bpm, vibes: vibes ? vibes.split(',') : [] });
export const STATIONS = [
  st('chillwave', 'hazy, slow, sunburnt', 'chillwave|synthwave|dream ?pop|chill ?out|chill|downtempo|lo-?fi|vaporwave|chillhop|future beats|shoegaze|balearic|hypnagogic pop', '', [58, 118], 'warm,deep,still'),
  st('dub techno', 'chords in fog', 'dub techno|deep techno|dub house|ambient techno', 'dub', [108, 132], 'deep,dark'),
  st('microhouse', 'small sounds, long nights', 'microhouse|minimal house|minimal techno|minimal|deep tech minimal|tech house|clicks', 'house', [116, 132], 'deep,driving'),
  st('beat tapes', 'loops and dust', 'instrumental hip-?hop|hip hop instrumentals|beats|chillhop|boom bap|trip-?hop|sampledelica|loops|abstract hip hop', 'hip hop', [64, 104], 'warm,deep'),
  st('beatless', 'no drums, or nearly none', 'ambient|drone|dark ambient|new age|fourth world|field recordings?|minimalist|soundscapes?', 'ambient', null, 'still,deep'),
  st('after hours', 'jazz and soul, late', 'jazz|ethio-?jazz|fusion|soul|neo soul|bossa nova|blues|lovers rock', 'jazz,soul', [60, 125], 'warm,deep,still'),
  st('far away', 'music from elsewhere', 'world|gamelan|africa|tuareg|mali|niger|mpb|exotica|afrobeat|ethio-?jazz|folk|bali|indonesia|latin|fourth world', 'world'),
  st('cartridge', 'games and chips', 'chiptune|game|video game|bitpop|game soundtrack|video game music|video game soundtrack|anime', 'soundtrack'),
  st('peak time', 'loud room, no talking', 'techno|acid|house|uk techno|german techno|club|electro house|hard techno', 'techno,house,trance', [124, 150], 'driving,hard'),
  st('night drive', 'electro, italo, chrome', 'electro|synthwave|italo|disco|electroclash|darkwave|ebm|french house|nu-disco|synthpop|new wave', 'electro,disco', [96, 140], 'driving,bright,dark'),
  st('jungle', 'fast drums, low bass', 'jungle|drum (?:&|and|n) bass|darkstep|techstep|neurofunk|hardstep|skullstep|breakcore|breakbeat|liquid funk', 'drum & bass,breaks', [155, 185], 'driving,hard'),
  st('bass weight', 'garage, dubstep, footwork', 'dubstep|grime|uk garage|future garage|footwork|juke|halftime|bass music|future bass|wonky|uk bass|2-step', 'bass', [126, 164], 'dark,driving'),
  st('brain dance', 'crooked machines', 'idm|braindance|glitch|glitch hop|leftfield|electronica|colundi', 'idm', null, 'bright,driving'),
  st('patch cables', 'modular, tape, computers', 'modular|modular synth|computer music|generative(?: music)?|electronics|early electronics|electroacoustic|musique concrete|synth|avant-?garde', 'experimental', null, 'still,dark,bright'),
  st('noise floor', 'for the brave', 'noise|harsh noise|power electronics|industrial|japanoise|post-industrial|noise rock|no wave|free jazz|skronk', 'hardcore', null, 'hard,dark,bright'),
  st('loud guitars', 'amps, not ambience', 'rock|metal|punk|grunge|grindcore|math ?rock|mathcore|post-?punk|hardcore|death metal|indie rock|doom|emo|shoegaze', 'rock', null, 'hard,driving'),
];
export function fit(station, s) {
  if (!music(s) || s.ms > 1500000) return 0;
  const tag = s.tags.some((g) => station.tags.test(g)), fam = station.fams.includes(s.fam);
  if (!tag && !fam) return 0;
  let x = tag ? 2.4 : 1;
  if (station.bpm && s.bpm) x += [s.bpm, s.bpm * 2, s.bpm / 2].some((b) => b >= station.bpm[0] && b <= station.bpm[1]) ? 0.8 : -1.4;
  if (station.vibes.length && s.vibe) x += station.vibes.includes(s.vibe) ? 0.6 : -0.6;
  return Math.max(0, x);
}
/** key: 'station:chillwave', 'artist:..', 'label:..', 'song:<id>', 'taste:' -> [song, how well it belongs] */
export function tuned(key, songs, byId) {
  const i = key.indexOf(':'), kind = key.slice(0, i), what = key.slice(i + 1), close = kind === 'artist' || kind === 'song' ? likeness(songs) : null;
  if (kind === 'station') { const x = STATIONS.find((s) => s.id === what); return x ? songs.map((s) => [s, fit(x, s)]).filter((p) => p[1] > 0.4) : []; }
  if (kind === 'taste') return songs.filter((s) => music(s) && s.ms < 1500000).map((s) => [s, 1]);
  const seeds = kind === 'song' ? [byId.get(what)].filter(Boolean) : kind === 'artist' ? songs.filter((s) => s.a === what).slice(0, 5) : songs.filter((s) => normLabel(s.label) === what);
  if (!seeds.length) return [];
  if (kind === 'label') return seeds.filter(music).map((s) => [s, 1.5]);
  return songs.filter(music).map((s) => [s, sum(seeds.map((o) => close(o, s))) / seeds.length + (s.a === seeds[0].a ? 1 : 0)]).sort((a, b) => b[1] - a[1]).slice(0, 400);
}
/** The next songs of a station: fitting, liked, close in tempo to the one before, no artist twice in a while. */
export function onAir(pool, t, before, n, rand = Math.random) {
  const out = [], ids = new Set(before.map((s) => s.id)), now = t.now, gap = Math.min(12, new Set(pool.map(([s]) => s.a)).size >> 1);
  let some = pool;
  while (out.length < n) {
    const line = [...before, ...out], prev = line.at(-1), near = new Set(line.slice(-gap || line.length).map((s) => s.a));
    if (pool.length > 600) some = Array.from({ length: 500 }, () => pool[Math.floor(rand() * pool.length)]);
    let best = null, top = -Infinity;
    for (const [s, f] of some) {
      if (ids.has(s.id)) continue;
      let x = f * 0.9 + 0.6 * t.score(s) + (fresh(s) ? 0.25 : 0);
      if (gap && near.has(s.a)) x -= 6;
      if (now - (t.last.get(s.id) ?? 0) < 3 * DAY) x -= 2;
      if (prev?.bpm && s.bpm) { const d = Math.abs(Math.log2(s.bpm / prev.bpm)) % 1; x -= 3 * Math.min(d, 1 - d); }
      x -= Math.log(-Math.log(1 - rand() * 0.999999)); // a draw in proportion to e^x, in one pass
      if (x > top) top = x, best = s;
    }
    if (!best) { if (!ids.size || pool.length <= out.length) break; if (some === pool) { ids.clear(); for (const s of [...before.slice(-1), ...out]) ids.add(s.id); if (pool.every(([s]) => ids.has(s.id))) break; } continue; }
    ids.add(best.id); out.push(best);
  }
  return out;
}

// ---- things that are not in the library -------------------------------------------------------------------------
const bare = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(ep|lp|remixe?s?|remastered|deluxe|edition|vol|volume|feat|the|and)\b/g, ' ').replace(/[^\p{L}\p{N}]/gu, '');
export function owned(songs) {
  const artists = new Set(), albums = new Set();
  for (const s of songs) { for (const a of [s.a, s.aa]) if (a) artists.add(bare(a)); if (s.al) albums.add(bare(s.al)); if (s.t) albums.add(bare(s.t)); }
  return { artist: (a) => artists.has(bare(a)), album: (t) => { const k = bare(t); return k.length > 2 && albums.has(k); } };
}
const untangle = (s) => s.replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const plain = (s) => untangle(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** The releases on a Bandcamp /music page: a grid, and the rest as data beside it. */
export function bandcampPage(html, root) {
  const out = [], seen = new Set(), who = untangle(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? '');
  const add = (artist, title, href) => { let u; try { u = new URL(untangle(href), root); } catch { return; } const link = u.origin + u.pathname; if (title && u.protocol === 'https:' && !seen.has(link)) { seen.add(link); out.push({ artist: artist || who, title, link }); } };
  for (const [li] of html.matchAll(/<li[^>]*music-grid-item[\s\S]*?<\/li>/g)) {
    const p = /<p class="title">([\s\S]*?)<\/p>/.exec(li)?.[1] ?? '', by = /<span class="artist-override">([\s\S]*?)<\/span>/.exec(p);
    add(by ? plain(by[1]) : '', plain(by ? p.replace(by[0], '') : p), /href="([^"]*)"/.exec(li)?.[1] ?? '');
  }
  try { for (const x of JSON.parse(untangle(/data-client-items="([^"]*)"/.exec(html)?.[1] ?? '[]'))) add(x.artist, x.title, x.page_url); } catch { /* the grid alone will do */ }
  return out;
}
/** Choose from a list: the newest few, and some from deeper down. */
export function some(list, newest, deeper, rand = Math.random) {
  const out = list.slice(0, newest), rest = list.slice(newest);
  while (deeper-- > 0 && rest.length) out.push(...rest.splice(Math.floor(rand() * rest.length), 1));
  return out;
}
