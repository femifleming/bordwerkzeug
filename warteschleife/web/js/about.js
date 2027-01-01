// What other sites say about an artist, a label or an album. No page in here (node tests it); `web(url, token)` fetches.
// Everything that comes back is plain text and is only ever put into the page as text.
const MONTH = 30 * 86400e3;
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KIND = {
  artist: /\b(band|musician|singer|rapper|producer|dj|composer|duo|trio|group|songwriter|music|musical|ensemble)\b/i,
  label: /\b(record label|label|record company)\b/i,
  album: /\b(album|ep|compilation|mixtape|soundtrack|record)\b/i,
};
/** the Wikipedia article that is about this name and nothing that only shares it; null when unsure */
export function pickArticle(cands, name, kind, hints = []) {
  let best = null, top = 2;
  for (const c of cands || []) {
    const m = /^(.*?)\s*(?:\(([^)]*)\))?$/.exec(c.title), paren = m[2] || '';
    if (fold(m[1]) !== fold(name) && fold(c.title) !== fold(name)) continue;
    const desc = c.description || '', text = (c.extract || '').slice(0, 600), head = desc + ' ' + text.split(/(?<=\.)\s/).slice(0, 2).join(' ');
    if (/disambiguation|may refer to/i.test(desc + ' ' + text.slice(0, 120))) continue;
    if (!KIND[kind].test(head)) continue;
    let score = 3 + (paren ? (KIND[kind].test(paren) || /music/i.test(paren) ? 3 : -5) : 0) + (desc && KIND[kind].test(desc) ? 1 : 0);
    for (const h of hints) if (h && fold(h).length > 3 && fold(c.extract + ' ' + desc).includes(fold(h))) score += 2;
    if (score > top) { top = score; best = c; }
  }
  return best;
}
export const unHtml = (s) => String(s || '').replace(/<(br|\/p)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[e.toLowerCase()] ?? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1))).trim();
export const unDiscogs = (s) => String(s || '').replace(/\[a=([^\]]+)\]/g, '$1').replace(/\[l=([^\]]+)\]/g, '$1').replace(/\[url=[^\]]*\]([^[]*)\[\/url\]/g, '$1').replace(/\[(a|l|m|r)\d+\]/g, '').replace(/\[\/?(b|i|u|url)\]/g, '').replace(/\r/g, '').trim();
export function cut(text, max = 900) {
  const t = String(text || '').trim(); if (t.length <= max) return t;
  const head = t.slice(0, max), end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('.\n'));
  return end > max / 3 ? head.slice(0, end + 1) : head.slice(0, head.lastIndexOf(' ')) + ' …';
}
/** the paragraphs of an article worth showing on their own */
export function paragraphs(text) {
  const out = []; let skip = false;
  for (const line of String(text || '').split('\n')) {
    const h = /^=+\s*(.*?)\s*=+$/.exec(line.trim()); if (h) { skip = /discograph|reference|external|track ?list|see also|notes|charts|certification|award|personnel|bibliograph|further|credits|filmograph/i.test(h[1]); continue; }
    if (!skip && line.trim().length >= 120) out.push(cut(line.trim()));
  }
  return out.slice(0, 40);
}

/** {name, kind, pieces:[{text,source,url}], facts:[[k,v]], links:[[name,url]], image, at, failed} */
export async function lookUp(web, { kind, name, artist = '', hints = [], track = '', token = '', onUpdate = () => {} }) {
  const R = { name, kind, pieces: [], facts: [], links: [], image: null, at: Date.now(), failed: [] };
  const link = (label, url) => { if (url && /^https:/.test(url) && !R.links.some((l) => l[1] === url)) R.links.push([label, url]); };
  const piece = (text, source, url) => { const t = cut(text); if (t.length > 40 && !R.pieces.some((p) => p.text === t)) R.pieces.push({ text: t, source, url }); };
  const fact = (k, v) => { if (v && !R.facts.some((f) => f[0] === k)) R.facts.push([k, v]); };
  const json = async (url, tok) => { const r = await web(url, tok); if (r.code !== 200) { const e = new Error(r.code ? 'code ' + r.code : 'no answer'); e.code = r.code; throw e; } return JSON.parse(r.text); };
  // a slow site must not hold the page: after 9 s it counts as not answering
  const tryIt = async (site, f) => { let t; try { await Promise.race([f(), new Promise((_, no) => (t = setTimeout(() => no(new Error('too slow')), 9000)))]); clearTimeout(t); } catch (e) { if (e.code !== 404 && !R.failed.includes(site)) R.failed.push(site); } onUpdate(R); };
  const q = (s) => '"' + String(s).replace(/["\\]/g, ' ') + '"';
  // MusicBrainz says 503 when it is busy: ask once more
  const mb = (path) => { const url = 'https://musicbrainz.org/ws/2/' + path + (path.includes('?') ? '&' : '?') + 'fmt=json'; return json(url).catch((e) => (e.code === 503 ? new Promise((ok) => setTimeout(ok, 1500)).then(() => json(url)) : Promise.reject(e))); };

  // MusicBrainz first: it says which of the namesakes this is and where the other pages are
  const urls = {};
  await tryIt('musicbrainz.org', async () => {
    const type = kind === 'album' ? 'release-group' : kind;
    let id = '';
    if (kind === 'artist' && track) {
      const found = (await mb(`recording?limit=5&query=${encodeURIComponent(`recording:${q(track)} AND artist:${q(name)}`)}`)).recordings || [];
      id = found.flatMap((r) => r['artist-credit'] || []).find((c) => fold(c.name) === fold(name) || fold(c.artist?.name) === fold(name))?.artist?.id || '';
    }
    if (!id) {
      const query = kind === 'album' ? `releasegroup:${q(name)} AND artist:${q(artist)}` : `${kind}:${q(name)}`;
      const found = (await mb(`${type}?limit=8&query=${encodeURIComponent(query)}`))[type + 's'] || [];
      id = found.find((x) => fold(x.name || x.title) === fold(name) && x.score > 80)?.id || '';
    }
    if (!id) return;
    const inc = kind === 'artist' ? 'url-rels+artist-rels+genres' : kind === 'label' ? 'url-rels+genres' : 'url-rels+genres+artist-credits';
    const d = await mb(`${type}/${id}?inc=${inc}`);
    link('musicbrainz', `https://musicbrainz.org/${type}/${id}`);
    fact('from', d['begin-area']?.name && d.area?.name && d['begin-area'].name !== d.area.name ? `${d['begin-area'].name}, ${d.area.name}` : d.area?.name);
    fact(kind === 'album' ? 'released' : d.type === 'Person' ? 'born' : 'since', (d['first-release-date'] || d['life-span']?.begin || '').slice(0, 4));
    fact('until', (d['life-span']?.end || '').slice(0, 4));
    fact('kind', String(d['primary-type'] || d.type || '').toLowerCase());
    fact('genres', (d.genres || []).sort((a, b) => b.count - a.count).slice(0, 5).map((g) => g.name).join(', '));
    const rel = (d.relations || []).filter((r) => r.artist);
    const who = (f) => [...new Set(rel.filter(f).map((r) => r.artist.name + (r.ended ? ' (past)' : '')))].slice(0, 14).join(', ');
    fact('members', who((r) => r.type === 'member of band' && r.direction === 'backward'));
    fact('member of', who((r) => r.type === 'member of band' && r.direction === 'forward'));
    for (const r of d.relations || []) {
      const u = r.url?.resource; if (!u) continue;
      if (r.type === 'wikipedia') urls.wikipedia = u; else if (r.type === 'wikidata') urls.wikidata = u; else if (r.type === 'discogs') urls.discogs = u; else if (r.type === 'bandcamp') urls.bandcamp = u.replace(/^http:/, 'https:'); else if (r.type === 'official homepage') link('home page', u);
    }
    link('bandcamp', urls.bandcamp); link('discogs', urls.discogs);
  });

  const wiki = (params) => json('https://en.wikipedia.org/w/api.php?format=json&action=query&' + new URLSearchParams(params));
  const jobs = [
    tryIt('wikipedia.org', async () => {
      let title = '';
      const direct = /en\.wikipedia\.org\/wiki\/([^?#]+)/.exec(urls.wikipedia || '');
      if (direct) title = decodeURIComponent(direct[1]).replace(/_/g, ' ');
      else if (urls.wikidata) { const qid = urls.wikidata.split('/').pop(), d = await json(`https://www.wikidata.org/w/api.php?format=json&action=wbgetentities&props=sitelinks&ids=${encodeURIComponent(qid)}`); title = d.entities?.[qid]?.sitelinks?.enwiki?.title || ''; }
      if (!title) {
        const word = { artist: 'music', label: 'record label', album: `album ${artist}` }[kind];
        const found = await wiki({ generator: 'search', gsrsearch: `${name} ${word}`, gsrlimit: '8', prop: 'extracts|description', exintro: '1', explaintext: '1', exlimit: '8' });
        title = pickArticle(Object.values(found.query?.pages || {}), name, kind, hints)?.title || '';
      }
      if (!title) return;
      const d = await wiki({ prop: 'extracts|pageimages', explaintext: '1', redirects: '1', titles: title, piprop: 'thumbnail', pithumbsize: '600', pilicense: 'free' });
      const page = Object.values(d.query?.pages || {})[0]; if (!page?.extract) return;
      const url = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replace(/ /g, '_'));
      link('wikipedia', url); for (const p of paragraphs(page.extract)) piece(p, 'wikipedia', url);
      if (page.thumbnail?.source) R.image = { src: page.thumbnail.source, from: 'wikimedia, free licence', url };
    }),
    tryIt('discogs.com', async () => {
      let path = /discogs\.com\/(?:[a-z]{2}\/)?(artist|label|master)\/(\d+)/.exec(urls.discogs || '');
      if (!path && token) {
        const type = kind === 'album' ? 'master' : kind, found = await json(`https://api.discogs.com/database/search?type=${type}&per_page=5&q=${encodeURIComponent(kind === 'album' ? `${artist} ${name}` : name)}`, token);
        const hit = found.results?.find((r) => { const t = fold(r.title.replace(/\s*\(\d+\)$/, '')); return kind === 'album' ? t.endsWith(fold(name)) && t.startsWith(fold(artist)) : t === fold(name); });
        if (hit) path = [0, type, hit.id];
      }
      if (!path) return;
      const d = await json(`https://api.discogs.com/${path[1]}s/${path[2]}`, token || undefined), url = `https://www.discogs.com/${path[1]}/${path[2]}`;
      link('discogs', url);
      for (const p of unDiscogs(d.profile || d.notes).split(/\n{2,}/)) piece(p, 'discogs', url);
      if (d.members?.length) fact('members', d.members.map((m) => m.name.replace(/\s*\(\d+\)$/, '') + (m.active === false ? ' (past)' : '')).slice(0, 14).join(', '));
      if (d.realname) fact('name', d.realname);
      if (d.sublabels?.length) fact('sublabels', d.sublabels.slice(0, 8).map((x) => x.name).join(', '));
      if (d.parent_label) fact('part of', d.parent_label.name);
    }),
    tryIt('bandcamp.com', async () => {
      if (!urls.bandcamp || !/^https:\/\/[^/]+\.bandcamp\.com/.test(urls.bandcamp)) return;
      const r = await web(urls.bandcamp); if (r.code !== 200) throw Object.assign(new Error(), { code: r.code });
      const bio = /id="bio-text"[^>]*>([\s\S]*?)<\/p>/.exec(r.text)?.[1] || /<meta property="og:description" content="([^"]*)"/.exec(r.text)?.[1] || '';
      piece(unHtml(bio.replace(/<span class="peekaboo-ellipsis">[\s\S]*?<\/span>/g, '')), 'bandcamp', urls.bandcamp);
    }),
    tryIt('reddit.com', async () => {
      const found = await json(`https://www.reddit.com/search.json?limit=25&sort=relevance&q=${encodeURIComponent(q(name) + ' ' + (kind === 'label' ? 'label' : kind === 'album' ? artist || 'album' : 'music'))}`);
      const posts = (found.data?.children || []).map((c) => c.data).filter((p) => !p.over_18 && p.selftext?.length > 160 && fold(p.title).includes(fold(name)) && /music|listen|album|record|hop|techno|house|jazz|metal|punk|indie|vinyl|head|dnb|ambient/i.test(p.subreddit + ' ' + p.selftext.slice(0, 600)));
      for (const p of posts.slice(0, 4)) piece(`${p.title}\n\n${unHtml(p.selftext).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/[*_#>]+/g, '')}`, `reddit r/${p.subreddit}`, 'https://www.reddit.com' + p.permalink);
    }),
  ];
  await Promise.all(jobs);
  return R;
}

/** the kept answer if it is under a month old, else a new look. `store` is {key: result} */
export async function kept(store, web, ask, save, again) {
  const key = fold(`${ask.kind} ${ask.name} ${ask.artist || ''}`), old = store[key];
  if (old && !again && Date.now() - old.at < MONTH) return old;
  const r = await lookUp(web, ask);
  if (r.pieces.length || r.facts.length || !r.failed.length) {
    store[key] = r; const keys = Object.keys(store); if (keys.length > 300) for (const k of keys.sort((a, b) => store[a].at - store[b].at).slice(0, keys.length - 300)) delete store[k];
    save(store);
  }
  return r;
}
/** a few pieces from as many different sources as there are, not the ones just shown */
export function mix(pieces, n = 3, not = []) {
  const bag = pieces.filter((p) => !not.includes(p)); const from = new Map();
  for (const p of (bag.length >= n ? bag : pieces).map((p) => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1])) { const s = p.source.split(' ')[0]; if (!from.has(s)) from.set(s, []); from.get(s).push(p); }
  const out = [], lists = [...from.values()];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}
