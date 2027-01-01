// Which country an artist is from, asked at MusicBrainz, eight names to a question. No page in here (node tests it).
import { fold } from './about.js';
const UK = ['England', 'Scotland', 'Wales', 'Northern Ireland'], region = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const land = (a) => { const c = a.country || (UK.includes(a.area?.name) ? 'GB' : ''); if (!c || /^X[^K]$/.test(c)) return ''; try { return region.of(c) || ''; } catch { return ''; } };   // XE is europe, XW the whole world
/** the first name of a credit: "a & b", "a feat. b" */
export const lead = (a) => String(a || '').split(/\s*[,;/&+]\s*|\s+(?:feat\.?|ft\.?|featuring|vs\.?|x|and|with|presents|pres\.?)\s+/i)[0].trim();
/** the country of this name among what was found; '' when nobody has it or two namesakes are about as likely; undefined when the name is not there */
export function pick(found, name) {
  const n = fold(name), own = found.filter((a) => fold(a.name) === n), all = (own.length ? own : found.filter((a) => a.aliases?.some((x) => fold(x.name) === n))).sort((a, b) => b.score - a.score);
  if (!all.length) return undefined;
  return all[1] && all[0].score - all[1].score < 10 && land(all[1]) !== land(all[0]) ? '' : land(all[0]);
}
/** the names still to be asked, most songs first */
export function open(songs, known) {
  const n = new Map(); for (const s of songs) for (const a of new Set([s.a, lead(s.a)])) { const k = fold(a); if (k && !(k in known) && !/^(various|various artists|unknown|unknown artist)$/.test(k)) { const x = n.get(k) || { a, n: 0 }; x.n++; n.set(k, x); } }
  return [...n.values()].sort((a, b) => b.n - a.n).map((x) => x.a);
}
/** the country of a credit, from what is known */
export const of = (a, known) => known[fold(a)] || known[fold(lead(a))] || '';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** asks for all of them; on(new, done, total) after every answer; `web(url)` gives { code, text }. Stops when on() returns false */
export async function askAll(web, names, on, pause = 2000) {
  const alone = []; let done = 0;
  const some = async (list) => {
    const url = 'https://musicbrainz.org/ws/2/artist?fmt=json&limit=100&query=' + encodeURIComponent('artist:(' + list.map((a) => '"' + a.replace(/[\\"]/g, '\\$&') + '"').join(' OR ') + ')');
    let r; for (let i = 0; i < 12; i++) { r = await web(url); if (r.code === 200) break; await wait(Math.min(30000, pause * 2 ** i)); }   // it is often too busy for a moment
    if (r.code !== 200) throw new Error('musicbrainz did not answer (' + (r.code || 'no answer') + '). it goes on later where it was');
    const d = JSON.parse(r.text), now = {};
    for (const a of list) { const c = pick(d.artists || [], a); if (c === undefined && d.count > 100 && list.length > 1) alone.push(a); else { now[fold(a)] = c || ''; done++; } }   // others may have crowded it out
    return on(now, done, names.length) !== false;
  };
  for (let i = 0; i < names.length; i += 8) if (!await some(names.slice(i, i + 8))) return false;
  for (const a of alone) if (!await some([a])) return false;
  return true;
}
