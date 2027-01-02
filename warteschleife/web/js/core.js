// Pure logic: genre families, tempo, labels, smart playlists, shuffle. No DOM.

// tier 0 names a genre, 1 only hints at one, 2 is plain electronic, 3 only counts if there is nothing else
const WORDS = {
  techno: ['techno|tekno|schranz', 'minimal|minimalistic|acid|hypnotic'],
  house: ['house|microhouse|tech house|tech-house|deephouse'],
  electro: ['electro|electroclash|ebm|synthwave'],
  ambient: ['ambient|drone|new age|newage', 'chill|chillout|chill out|downtempo'],
  experimental: ['experimental|avant garde|avant-garde|avantgarde|noise|japanoise|industrial|electroacoustic|electro-acoustic|electro acoustic|musique concrete|leftfield|sound art|sound collage|field recording|field recordings|fieldrecording|power electronics|computer music|broken transmission', 'abstract|modular|modular synth|generative'],
  'drum & bass': ['drum & bass|drum&bass|drum and bass|drum n bass|drum\'n\'bass|drum\'n bass|drum \'n\' bass|dnb|d&b|jungle|darkstep|hardstep|skullstep|techstep|neurofunk|liquid funk'],
  bass: ['bass|dubstep|brostep|grime|future garage|future bass|uk bass|footwork|juke|halftime|wonky'],
  idm: ['idm|i.d.m.|glitch|braindance'],
  breaks: ['breaks|breakbeat|breakbeats|garage|uk garage|2-step|big beat'],
  trance: ['trance|psytrance|goa'],
  hardcore: ['hardcore|gabber|breakcore|speedcore'],
  disco: ['disco|italo|nu-disco'],
  'hip hop': ['hip hop|hip-hop|hiphop|trip hop|trip-hop|rap|trap|chillhop|boom bap', 'beats|lo-fi|lofi|freestyle'],
  jazz: ['jazz|nu-jazz|bebop|swing'],
  classical: ['classical|baroque|opera|orchestral|modern composition'],
  rock: ['rock|punk|post-punk|metal|grunge|grindcore|mathcore|shoegaze|post-rock|no wave|new wave', '', '', 'alternative|indie'],
  pop: ['pop|synthpop|synth-pop|dreampop|electropop|k-pop'],
  soul: ['soul|funk|r&b|r & b|rnb|gospel|blues|motown'],
  world: ['world|world music|afrobeat|mpb|bossa nova|samba|latin|folk|country|gamelan'],
  dub: ['dub|reggae|dancehall|lovers rock|ska'],
  soundtrack: ['soundtrack|score|game|anime|stage & screen|ost'],
  spoken: ['spoken|spoken word|speech|lesson|audiobook|podcast|comedy|interview'],
  electronic: ['', '', 'electronic|electronica|electronique|electronics|dance|edm|synth|vaporwave'],
};

export const FAMILIES = [...Object.keys(WORDS), 'no genre'];
export const VIBES = ['still', 'deep', 'warm', 'driving', 'bright', 'dark', 'hard'];

const WORD = new Map();
for (const [fam, tiers] of Object.entries(WORDS)) tiers.forEach((list, tier) => list && list.split('|').forEach(w => WORD.set(w, [fam, tier])));
// longest first, so "drum & bass" is seen before "bass"
const FIND = new RegExp(`(?<![a-z0-9])(?:${[...WORD.keys()].sort((a, b) => b.length - a.length).map(w => w.replace(/\./g, '\\.')).join('|')})(?![a-z0-9])`, 'g');

const PLACES = new Set(('amsterdam|australia|austria|belgium|bergamo|berlin|brazil|brighton|bristol|brooklyn|brussels|bucharest|budapest|canada|chicago|china|cleveland|cologne|copenhagen|' +
  'denmark|detroit|england|finland|france|germany|glasgow|gothenburg|groningen|hamburg|helsinki|italy|japan|kingston|leipzig|lisbon|london|los angeles|manchester|melbourne|mexico|milan|' +
  'montreal|moscow|netherlands|new york|oslo|paris|perth|philadelphia|poland|porto|portland|providence|rome|russia|san francisco|scotland|seattle|spain|stockholm|sweden|switzerland|' +
  'tokyo|toronto|uk|ukraine|united kingdom|united states|usa|vienna|vilnius').split('|'));
const JUNK = /^(other|others|genre|music|misc|miscellaneous|various|unknown|none|\d+)$/;

// where a heard tempo of a family usually lies; families without an entry are never folded
const RANGE = { techno: [120, 150], house: [112, 135], electro: [105, 140], 'drum & bass': [155, 185], bass: [125, 165], breaks: [115, 140],
  trance: [128, 150], hardcore: [150, 200], disco: [105, 130], 'hip hop': [70, 115], rock: [90, 175], pop: [80, 145], soul: [70, 130],
  dub: [65, 110], idm: [80, 165], electronic: [90, 175] };

const RELATED = [['house', 'techno', 'electro', 'disco', 'breaks', 'trance', 'electronic'], ['drum & bass', 'bass', 'breaks', 'hardcore'],
  ['ambient', 'experimental', 'idm', 'classical', 'soundtrack', 'dub', 'electronic'], ['hip hop', 'soul', 'jazz', 'dub', 'world'], ['rock', 'pop', 'hardcore']];

const fold = s => {
  s = String(s ?? '');
  if (/[^\x00-\x7f]/.test(s)) s = s.normalize('NFD').replace(/\p{M}/gu, '');
  return s.toLowerCase();
};

const labelKeys = new Map();
export function normLabel(s) {
  let k = labelKeys.get(s);
  if (k === undefined) {
    const all = fold(s).trim();
    const short = all.replace(/([\s,]+(records|recordings|record|recs?|music|label|ltd|inc|gmbh)\.?)+$/, '');
    k = (short || all).replace(/[^\p{L}\p{N}]/gu, '') || all;
    labelKeys.set(s, k);
  }
  return k;
}

// raw genre tags -> {fam ('' if none), tags}
function readGenre(raw, artists) {
  const parts = String(raw ?? '').split(/[\0,;/|[\]()]+| - |: /).map(p => p.trim()).filter(Boolean);
  // Bandcamp writes lower-case tags and then the capitalised place
  const last = parts.at(-1);
  if (parts.length > 1 && /^\p{Lu}/u.test(last) && parts.slice(0, -1).every(p => p === p.toLowerCase()) && !fold(last).match(FIND)) parts.pop();
  const tags = new Set();
  let fam = '', best = 4;
  for (const part of parts) {
    const tag = fold(part).replace(/^(dnb|drum ?(and|&|'?n'?) ?bass)$/, 'drum & bass').replace(/^hip-?hop$/, 'hip hop');
    let hit = null;
    for (const [w] of tag.matchAll(FIND)) { // the last word is the head: "dub techno" is techno
      const e = WORD.get(w);
      if (!hit || e[1] <= hit[1]) hit = e;
    }
    if (!hit && (PLACES.has(tag) || JUNK.test(tag) || artists.has(tag))) continue;
    tags.add(tag);
    if (hit && hit[1] < best) [fam, best] = hit;
  }
  return { fam, tags: [...tags] };
}

function tempo(own, tag, h, fam) {
  const round = b => Math.round(b * 10) / 10;
  if (own > 0) return round(own);
  if (tag > 0) return round(tag);
  if (!h || !(h.b > 0) || !(h.s >= 0.12) || (h.s < 0.25 && ['ambient', 'classical', 'spoken'].includes(fam))) return 0;
  let b = h.b;
  const range = RANGE[fam], inside = x => x >= range[0] && x <= range[1];
  if (range && !inside(b)) b = [b * 2, b / 2].find(inside) ?? b;
  return round(b);
}

// share of the sorted values below x
function rank(sorted, x) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid + 1; else hi = mid;
  }
  return lo / sorted.length;
}

function vibeOf(h, bpm, fam, es, cs) {
  const loud = rank(es, h.e), bright = rank(cs, h.c);
  if (loud < 0.5 && ['ambient', 'classical', 'spoken'].includes(fam) || h.s < 0.12 && loud < 0.35) return 'still';
  if (loud > 0.75 && (bpm >= 135 || fam === 'hardcore')) return 'hard';
  if (loud > 0.55 && bpm >= 118 && h.s >= 0.12) return 'driving';
  if (bright < 0.25) return 'dark';
  if (bright > 0.75) return 'bright';
  return loud < 0.5 ? 'deep' : 'warm';
}

/** the Music app's songs have ids of sixteen hex digits; songs from elsewhere have others */
export const inMusic = (id) => /^[0-9A-F]{16}$/i.test(id);
/** songs only rekordbox knows whose album has fewer than three such songs, or none: sent to Music, they go into one compilation instead of many broken albums */
export function lone(songs) {
  const key = (s) => (s.al || '').trim().toLowerCase(), n = new Map(), out = new Set(), rb = songs.filter((s) => !inMusic(s.id) && s.path);
  for (const s of rb) n.set(key(s), (n.get(key(s)) || 0) + 1);
  for (const s of rb) if (!key(s) || n.get(key(s)) < 3) out.add(s.id);
  return out;
}
/** what Music answers, with the favourites it cannot know and the changes it has not taken yet: {id: on} */
export function mergeFavs(music, mine, unsent) {
  const f = new Set([...music, ...[...mine].filter((i) => !inMusic(i))]);
  for (const [i, on] of Object.entries(unsent)) on ? f.add(i) : f.delete(i);
  return f;
}
export function prepare(songs, heard = {}, labels = {}, favs = new Set(), own = {}) {
  const artists = new Set();
  for (const s of songs) artists.add(fold(s.a)).add(fold(s.aa));
  const memo = new Map();
  const read = raw => memo.get(raw) ?? memo.set(raw, readGenre(raw, artists)).get(raw);
  const es = [], cs = [];
  for (const s of songs) if (heard[s.id]) es.push(heard[s.id].e), cs.push(heard[s.id].c);
  es.sort((a, b) => a - b);
  cs.sort((a, b) => a - b);

  const spellings = new Map(); // key -> spelling -> weight
  for (const s of songs) {
    const o = own[s.id] ?? {}, found = labels[s.id], h = heard[s.id];
    let g = read(s.g);
    if (!g.fam && found?.genres?.length) {
      const f = read(found.genres.join(', '));
      g = { fam: f.fam, tags: g.tags.length ? g.tags : f.tags };
    }
    s.fam = o.fam || g.fam || 'no genre';
    s.tags = g.tags;
    s.bpm = tempo(o.bpm, s.b, h, s.fam);
    s.label = String(o.label ?? found?.label ?? '').trim();
    s.vibe = o.vibe ?? (h ? vibeOf(h, s.bpm, s.fam, es, cs) : '');
    s.fav = favs.has(s.id);
    if (s.label) {
      const key = normLabel(s.label);
      const m = spellings.get(key) ?? spellings.set(key, new Map()).get(key);
      m.set(s.label, (m.get(s.label) ?? 0) + (o.label ? 1e9 : 1)); // a corrected spelling beats any count
    }
  }
  const shown = new Map([...spellings].map(([key, m]) => [key, [...m].reduce((a, b) => b[1] > a[1] ? b : a)[0]]));
  for (const s of songs) {
    if (s.label) s.label = shown.get(normLabel(s.label));
    s.hay = fold([s.t, s.a, s.al, s.aa, s.label, s.fam, ...s.tags].join(' '));
    // one plain string per order: a collator is too slow for 20 000; songs without a label go last
    const [who, al, t] = [s.a || s.aa, s.al, s.t].map(fold), artist = `${who}\x01${al}\x01${t}`;
    s._k = { artist, title: `${t}\x01${who}`, album: `${al}\x01${t}`, label: `${fold(s.label) || '\uffff'}\x01${artist}` };
  }
  return songs;
}

// the rule as separate tests, so facets can leave one out
/** two albums can have one title, so the album's artist is part of it when the file names one */
export const albumKey = s => (s.al || '') + (s.aa ? '\n' + s.aa : '');

function compile(rule = {}, now = Date.now() / 1000) {
  const tests = {};
  const list = (key, test) => { if (rule[key]?.length) tests[key] = test(new Set(rule[key])); };
  const words = fold(rule.q).split(/\s+/).filter(Boolean);
  if (words.length) tests.q = s => words.every(w => s.hay.includes(w));
  list('fams', set => s => set.has(s.fam));
  list('vibes', set => s => set.has(s.vibe));
  if (rule.labels?.length) {
    const set = new Set(rule.labels.map(normLabel));
    tests.labels = s => set.has(normLabel(s.label));
  }
  list('tags', set => s => s.tags.some(t => set.has(t)));
  list('artists', set => s => set.has(s.a) || set.has(s.aa));
  list('albums', set => s => set.has(albumKey(s)));
  list('lands', set => s => set.has(s.land));
  if (rule.bpm) tests.bpm = s => s.bpm > 0 && s.bpm >= rule.bpm[0] && s.bpm <= rule.bpm[1];
  if (rule.years) tests.years = s => s.y > 0 && s.y >= rule.years[0] && s.y <= rule.years[1];
  if (rule.fav) tests.fav = s => s.fav;
  if (rule.days) tests.days = s => s.ad >= now - rule.days * 86400;
  if (rule.unplayed) tests.unplayed = s => !s.p;
  return tests;
}

const every = tests => s => tests.every(t => t(s));

export function match(song, rule, now) {
  return every(Object.values(compile(rule, now)))(song);
}

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// seeded order with each artist spread evenly over the whole length
function mix(songs, rand) {
  const out = songs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const total = new Map(), seen = new Map();
  for (const s of out) total.set(s.a, (total.get(s.a) ?? 0) + 1);
  const placed = out.map(s => {
    const n = seen.get(s.a) ?? 0;
    seen.set(s.a, n + 1);
    return [(n + rand()) / total.get(s.a), s];
  }).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  for (let i = 1; i < placed.length; i++) {
    if (placed[i].a !== placed[i - 1].a) continue;
    for (let j = i + 1; j < placed.length && j < i + 50; j++) {
      if (placed[j].a !== placed[i - 1].a) { [placed[i], placed[j]] = [placed[j], placed[i]]; break; }
    }
  }
  return placed;
}

const text = (x, y) => x < y ? -1 : x > y ? 1 : 0;
// songs without the name in question come last
const by = (key, of) => (a, b) => !a[of] - !b[of] || text(a._k[key], b._k[key]);
const ORDERS = {
  artist: by('artist', 'a'),
  title: by('title', 't'),
  album: by('album', 'al'),
  label: by('label', 'label'),
  added: (a, b) => b.ad - a.ad,
  plays: (a, b) => b.p - a.p || b.ad - a.ad,
  'bpm up': (a, b) => !a.bpm - !b.bpm || a.bpm - b.bpm || ORDERS.artist(a, b),
  'bpm down': (a, b) => !a.bpm - !b.bpm || b.bpm - a.bpm || ORDERS.artist(a, b),
};

function arrange(songs, order, rand) {
  if (order === 'mixed') return mix(songs, rand);
  if (order !== 'arc') return songs.sort(ORDERS[order] ?? ORDERS.artist);
  songs.sort(ORDERS['bpm up']);
  const timed = songs.filter(s => s.bpm);
  // every third song is kept back for the way down
  return [...timed.filter((_, i) => i % 3 !== 2), ...timed.filter((_, i) => i % 3 === 2).reverse(), ...songs.slice(timed.length)];
}

export function select(songs, rule = {}, seed = 1, now) {
  const found = songs.filter(every(Object.values(compile(rule, now))));
  const { order, limit } = rule, rand = rng(seed);
  if (!(limit > 0) || found.length <= limit) return arrange(found, order, rand);
  if (order === 'added' || order === 'plays') return arrange(found, order, rand).slice(0, limit);
  const some = mix(found, rand).slice(0, limit);
  return order === 'mixed' ? some : arrange(some, order, rand);
}

export const NEWEST = new Date().getFullYear();
export function facets(songs, rule = {}, now) {
  const tests = compile(rule, now);
  const own = ['fams', 'vibes', 'labels', 'bpm', 'fav', 'years'];
  const rest = every(Object.keys(tests).filter(k => !own.includes(k)).map(k => tests[k]));
  const active = own.filter(k => tests[k]);
  const fams = new Map(), vibes = new Map(), labels = new Map(), hist = new Array(65).fill(0), years = new Array(65).fill(0);
  let nobpm = 0, favs = 0;
  const add = (map, k) => { if (k) map.set(k, (map.get(k) ?? 0) + 1); };
  for (const s of songs) {
    if (!rest(s)) continue;
    let failed = '', n = 0;
    for (const k of active) if (!tests[k](s)) failed = k, n++;
    if (n > 1) continue;
    // counts for a facet if nothing, or only that facet's own key, rejects the song
    if (!n || failed === 'fams') add(fams, s.fam);
    if (!n || failed === 'vibes') add(vibes, s.vibe);
    if (!n || failed === 'labels') add(labels, s.label);
    if (!n || failed === 'bpm') {
      if (!s.bpm) nobpm++;
      else if (s.bpm >= 60 && s.bpm <= 190) hist[Math.min(64, Math.floor((s.bpm - 60) / 2))]++;
    }
    if ((!n || failed === 'years') && s.y > 0) { const i = s.y - (NEWEST - 64); if (i >= 0 && i < 65) years[i]++; }
    if ((!n || failed === 'fav') && s.fav) favs++;
  }
  const most = map => [...map].sort((a, b) => b[1] - a[1] || text(a[0], b[0]));
  return { fams: most(fams), vibes: most(vibes), labels: most(labels), hist, years, nobpm, favs };
}

export function shuffled(ids, byId, mode, seed = 1, firstId) {
  const get = byId instanceof Map ? id => byId.get(id) : id => byId[id];
  const rand = rng(seed);
  const first = firstId == null ? null : get(firstId);
  const songs = mix(ids.filter(id => id !== firstId).map(get).filter(Boolean), rand);
  if (mode !== 'tempo') {
    if (first) {
      const j = songs.findIndex(s => s.a !== first.a);
      if (j > 0) [songs[0], songs[j]] = [songs[j], songs[0]];
      songs.unshift(first);
    }
    return songs.map(s => s.id);
  }

  // tempo on a circle, one turn per doubling, so half and double time are neighbours; buckets keep 20 000 songs quick
  const N = 36, CLOSE = Math.log2(1.04);
  const at = s => ((Math.log2(s.bpm) % 1) + 1) % 1;
  const buckets = Array.from({ length: N }, () => []);
  let left = 0;
  for (const s of songs) if (s.bpm) buckets[Math.floor(at(s) * N) % N].push(s), left++;
  const related = (a, b) => a === b ? 0 : RELATED.some(g => g.includes(a) && g.includes(b)) ? 1 : 2;
  const out = first ? [first] : [];
  let cur = first?.bpm ? first : null;
  while (left) {
    let best = null, bestCost = Infinity;
    const here = cur ? Math.floor(at(cur) * N) % N : Math.floor(rand() * N);
    for (let r = 0; r <= N / 2 && bestCost > 2; r++) {
      if (r > 3 && bestCost < 10) break;
      for (const b of r ? [(here + r) % N, (here - r + N) % N] : [here]) {
        for (let i = 0; i < buckets[b].length && i < 60 && bestCost > 0; i++) {
          const s = buckets[b][i];
          let cost = 0;
          if (cur) {
            const d = Math.abs(at(s) - at(cur));
            cost = (s.a === cur.a ? 10 : 0) + (Math.min(d, 1 - d) > CLOSE ? 3 + r / N : 0) + related(s.fam, cur.fam);
          }
          if (cost < bestCost) best = [b, i], bestCost = cost;
        }
      }
    }
    cur = buckets[best[0]].splice(best[1], 1)[0];
    out.push(cur);
    left--;
  }
  return [...out, ...songs.filter(s => !s.bpm)].map(s => s.id);
}

export function nameFor(rule = {}) {
  const some = a => (a ?? []).slice(0, 3).join(' + ');
  const fams = some(rule.fams);
  const bpm = rule.bpm ? `${rule.bpm[0]}-${rule.bpm[1]}${fams ? '' : ' bpm'}` : '';
  const parts = [
    [fams, bpm].filter(Boolean).join(' '),
    some(rule.vibes),
    rule.labels?.length ? 'label: ' + some(rule.labels.map(l => l || 'unknown')) : '',
    some(rule.tags),
    some(rule.artists),
    some(rule.albums?.map(a => a.split('\n')[0])),
    some(rule.lands),
    rule.years ? [...new Set(rule.years)].join('-') : '',
    rule.fav ? 'favourites' : '',
    rule.unplayed ? 'unplayed' : '',
    rule.days ? (rule.days === 30 ? 'newly added' : `last ${rule.days} days`) : '',
    rule.q?.trim() ?? '',
  ];
  return parts.filter(Boolean).join(', ').toLowerCase() || 'all songs';
}

export function suggest(songs) {
  const now = Date.now() / 1000;
  const bands = new Map(), moods = new Map(), labels = new Map();
  const add = (map, key, rule) => {
    const e = map.get(key) ?? map.set(key, { rule, n: 0 }).get(key);
    e.n++;
  };
  for (const s of songs) {
    if (s.label) add(labels, s.label, { labels: [s.label] });
    if (s.fam === 'no genre') continue;
    if (s.vibe) add(moods, s.fam + s.vibe, { fams: [s.fam], vibes: [s.vibe] });
    if (s.bpm) {
      const lo = Math.floor(s.bpm / 6) * 6;
      // both ends of a band belong to it
      for (const from of s.bpm === lo ? [lo - 6, lo] : [lo]) add(bands, s.fam + from, { fams: [s.fam], bpm: [from, from + 6], order: 'arc' });
    }
  }
  const named = (rule, n) => ({ name: nameFor(rule), rule, n });
  const top = map => [...map.values()].filter(e => e.n >= 15).sort((a, b) => b.n - a.n).map(e => named(e.rule, e.n));
  const fixed = [{ fav: true }, { days: 30, order: 'added' }, { unplayed: true, limit: 100, order: 'mixed' }]
    .map(rule => named(rule, Math.min(songs.filter(every(Object.values(compile(rule, now)))).length, rule.limit ?? Infinity)))
    .filter(p => p.n >= 15);
  const groups = [[top(bands), 18], [top(moods), 10], [top(labels), 9]];
  const out = [...fixed, ...groups.flatMap(([list, quota]) => list.slice(0, quota))];
  const spare = groups.flatMap(([list, quota]) => list.slice(quota)).sort((a, b) => b.n - a.n);
  return [...out, ...spare].slice(0, 40);
}

/** the place in a music video for a place in the song; null: the video has not begun, or is over and does not go round */
export const clipSpot = (t, offset, length, round) => { const p = t + offset; return p < 0 || (!round && p >= length) ? null : p % length; };
