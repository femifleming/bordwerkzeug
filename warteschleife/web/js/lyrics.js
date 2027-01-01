// Words of songs: reading .lrc, finding them (file, then lrclib.net), keeping them. No page in here, so node can test it.
// They are only shown to the listener; nothing here logs them.
export function parseLrc(raw = '') {
  const lines = [], rest = []; let off = 0;
  for (const row of String(raw).replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const times = []; let s = row.trim(), m;
    while ((m = /^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/.exec(s))) { times.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.'))); s = s.slice(m[0].length); }
    if (!times.length) { const o = /^\[offset:\s*([+-]?\d+)\s*\]/i.exec(s); if (o) off = +o[1] / 1000; else if (!/^\[[a-z#]+:.*\]$/i.test(s)) rest.push(s); continue; }
    const text = s.replace(/<\d{1,3}:\d{1,2}(\.\d{1,3})?>/g, '').replace(/\s+/g, ' ').trim();   // word stamps are dropped
    for (const t of times) lines.push({ t, text });
  }
  if (!lines.length) { while (rest.length && !rest[0]) rest.shift(); while (rest.length && !rest.at(-1)) rest.pop(); return { synced: false, lines: rest.map((text) => ({ t: null, text })) }; }
  // in an lrc a positive offset brings the words sooner
  return { synced: true, lines: lines.map((l) => ({ t: Math.max(0, l.t - off), text: l.text })).sort((a, b) => a.t - b.t) };
}
export const toLrc = (lines) => lines.map((l) => { const t = Math.max(0, l.t), m = Math.floor(t / 60), s = (t - m * 60).toFixed(2).padStart(5, '0'); return `[${String(m).padStart(2, '0')}:${s}]${l.text}`; }).join('\n');

/** which line is sung at `time`; -1 before the first */
export function lineAt(lines, time) { let a = 0, b = lines.length; while (a < b) { const m = (a + b) >> 1; if (lines[m].t <= time) a = m + 1; else b = m; } return a - 1; }
/** what a picture needs: the line, its words, how many of them have arrived. Plain words are spread over the song, a guess. */
export function moment(cur, time, length) {
  const lines = cur?.lines || []; if (!lines.length) return null;
  let i, t0, t1;
  if (cur.synced) { const at = time - (cur.offset || 0); i = lineAt(lines, at); t0 = i < 0 ? 0 : lines[i].t; t1 = lines[i + 1]?.t ?? t0 + 6; time = at; }
  else { const each = Math.max(1, (length || 180) / lines.length); i = Math.min(lines.length - 1, Math.floor(time / each)); t0 = i * each; t1 = t0 + each; }
  const text = lines[i]?.text || '', words = text.split(' ').filter(Boolean), long = words.map((w) => 0.14 + 0.05 * Math.min(10, w.length)), sum = long.reduce((a, b) => a + b, 0);
  // a long word takes longer to sing than a short one; a line is over before the next begins, and does not fill a pause after it
  const frac = Math.max(0, Math.min(1, (time - t0) / Math.max(0.3, Math.min((t1 - t0) * 0.92, sum * 1.1)))); let n = 0, at = 0; while (n < words.length && at <= frac * sum + 1e-6) at += long[n++];
  return { i, text, words, shown: n, frac, prev: lines[i - 1]?.text || '', next: lines[i + 1]?.text || '' };
}

// ---- which answer of lrclib is this song ----------------------------------------------------------------------------
export const plainName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s*[([][^)\]]*(feat|ft\.|remaster|original|radio|edit|version|mix|mono|stereo)[^)\]]*[)\]]/g, '').replace(/\s+(feat|ft)\.? .*$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** timed words fit a song when the lengths differ by no more than this, in seconds */
const FITS = 3;
export function rank(results, song) {
  const t = plainName(song.t), a = plainName(song.a), len = song.ms / 1000;
  // versions of the same length can be seconds apart (another edit, a video's intro): the timing most of them agree on is taken
  const first = (r) => parseLrc(r.syncedLyrics).lines.find((l) => l.text)?.t ?? 0, near = (r) => !!r.syncedLyrics && Math.abs((r.duration || 0) - len) <= FITS, timed = (results || []).filter(near).map(first);
  const votes = (r) => Math.min(30, timed.filter((t0) => Math.abs(t0 - first(r)) < 0.7).length);
  return (results || []).filter((r) => (r.syncedLyrics || r.plainLyrics) && plainName(r.trackName) === t && (plainName(r.artistName).includes(a) || a.includes(plainName(r.artistName))))
    .map((r) => [(near(r) ? 100 + votes(r) * 3 : 0) - Math.min(99, Math.abs((r.duration || len) - len)), r]).sort((x, y) => y[0] - x[0]).map((x) => x[1]);
}
const rawOf = (r) => r?.syncedLyrics || r?.plainLyrics || '';

// ---- the store: data/lyrics.json, {song id: {raw, from, offset, at}} --------------------------------------------------
// shortcut: one file, rewritten whole; split it per song when it grows past some megabytes
let store = null, ask = null, saving = 0;
export const now = { id: '', synced: false, lines: [], offset: 0, from: '', loading: false, versions: [] };
const listeners = new Set();
export const changed = (f) => listeners.add(f);
const tell = () => { for (const f of listeners) f(now); };
async function open(a) { ask = a; store ||= (async () => (await ask('data.read', { name: 'lyrics' }).catch(() => null)) || {})(); return store; }
const write = (all) => { clearTimeout(saving); saving = setTimeout(() => ask('data.write', { name: 'lyrics', value: all }).catch(() => {}), 400); };
function show(id, e) { Object.assign(now, parseLrc(e?.raw || ''), { id, offset: e?.offset || 0, from: e?.raw ? e.from : '', loading: false }); tell(); }
const get = async (path, q) => { const r = await ask('web.get', { url: 'https://lrclib.net/api/' + path + '?' + new URLSearchParams(q) }); if (!r.code || r.code >= 500) throw new Error('no answer from lrclib.net'); try { return r.code === 200 ? JSON.parse(r.text) : null; } catch { return null; } };
export async function search(song) { const q = { track_name: song.t.replace(/\s*[([].*$/, '') || song.t, artist_name: song.a }; return rank(await get('search', q), song); }
async function find(song) {
  const tag = await ask('tags.read', { path: song.path }).then((r) => r?.lyrics || r?.fields?.lyrics || '', () => '');   // the workshop may not be there
  if (tag && parseLrc(tag).synced) return { raw: tag, from: 'the file' };
  let hit = null, failed = null;
  try {
    hit = song.a && (await get('get', { artist_name: song.a, track_name: song.t, album_name: song.al || '', duration: Math.round(song.ms / 1000) }));
    if (song.a) hit = rank([...await search(song), hit].filter(Boolean), song)[0] || hit;
  } catch (e) { failed = e; }
  // the times of a longer or shorter version are wrong here: only its words are used
  if (hit?.syncedLyrics && Math.abs((hit.duration || 0) - song.ms / 1000) > FITS) hit = { plainLyrics: hit.plainLyrics || parseLrc(hit.syncedLyrics).lines.map((l) => l.text).join('\n') };
  if (hit?.syncedLyrics) return { raw: hit.syncedLyrics, from: 'lrclib.net' };
  if (tag) return { raw: tag, from: 'the file' };
  if (rawOf(hit)) return { raw: rawOf(hit), from: 'lrclib.net' };
  if (failed) throw failed;   // no answer is not the same as no words
  return { raw: '' };
}
/** makes `now` the words of this song; looks them up when they are not kept yet */
export async function follow(song, a, again) {
  if (!song || (now.id === song.id && !again)) return;
  Object.assign(now, { id: song.id, lines: [], synced: false, offset: 0, from: '', loading: true, versions: [], error: '' }); tell();
  const all = await open(a); let e = all[song.id];
  if (again || !e || (e.from === 'lrclib.net' && !e.v && !e.offset) || (!e.raw && Date.now() - e.at > 7 * 86400e3)) {
    try { e = { ...(await find(song)), offset: 0, at: Date.now(), v: 2 }; all[song.id] = e; write(all); } catch (x) { if (now.id === song.id) { now.loading = false; now.error = x.message; tell(); } return; }
  }
  if (now.id === song.id) show(song.id, e);
}
/** words chosen by the listener: an import, another version, tapped times */
export async function keep(id, raw, from, a) { const all = await open(a); all[id] = { raw, from, offset: 0, at: Date.now(), v: 2 }; write(all); if (now.id === id) { now.error = ''; show(id, all[id]); } }
export async function shift(d, a) { const all = await open(a), e = all[now.id]; if (!e) return; e.offset = now.offset = d === 0 ? 0 : +((e.offset || 0) + d).toFixed(2); write(all); tell(); }
export async function versions(song, a) { await open(a); now.versions = await search(song); return now.versions; }
export const rawVersion = rawOf;
