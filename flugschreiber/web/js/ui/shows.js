// Your shows, taken from a web page into the planner. The page is only read; nothing in the planner is removed.
import { S, set, saveLib, emit, call, log, flush } from './state.js';
import { toast } from './fx.js';
import { ask, confirmBox } from './dialogs.js';
import { uid, todayIso } from '../core/model.js';
import { entries, compare, keyOf } from '../core/shows.js';
import { trouble } from './intake.js';

// every line with a <time datetime> in it. The page is parsed without being run: no scripts, no pictures.
export function linesOf(html, base = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html'), out = [], seen = new Set();
  for (const t of doc.querySelectorAll('time[datetime]')) {
    const line = t.closest('li, p, tr, article, dd') || t.parentElement;
    if (!line || seen.has(line)) continue;
    seen.add(line);
    const links = [...line.querySelectorAll('a[href]')].map((a) => { try { return new URL(a.getAttribute('href'), base || undefined).href; } catch { return ''; } });
    const c = line.cloneNode(true);
    for (const x of c.querySelectorAll('time, script, style, img')) x.remove();
    const note = [...c.querySelectorAll('i, em, small')].map((x) => { const s = x.textContent; x.remove(); return s; }).join(' ');
    out.push({ date: t.getAttribute('datetime'), cls: line.className, text: c.textContent, note, url: links.find((u) => /^https?:/i.test(u)) || '' });
  }
  return out;
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function bring(url = '', { quiet = false } = {}) {
  let link = url;
  if (!link) {
    const r = await ask({ title: 'Shows from a web page', ok: 'read', wide: true, fields: [{ key: 'url', label: 'Link', value: set().showsUrl || '', placeholder: 'the page on your site that lists your shows' }],
      note: 'Each line needs its day in a <time datetime="2026-12-20"> tag. The page is only read, and what is in the planner already stays as it is.' });
    if (!r || !r.url.trim()) return null;
    link = r.url.trim();
  }
  if (!/^https?:\/\//i.test(link)) link = 'https://' + link;
  if (!quiet) toast('reading the page');
  const got = await call('net.read', { url: link }).catch((e) => ({ ok: false, error: String(e) }));
  if (!got || !got.ok || !got.html) { toast(trouble(got || {}) || 'there are no shows on this page'); return { ok: false, add: 0, move: 0, same: 0, noDay: [] }; }
  const { list, noDay } = entries(linesOf(got.html, got.url || link));
  if (!S.lib.calendar || !Array.isArray(S.lib.calendar.events)) S.lib.calendar = { ...(S.lib.calendar || {}), events: [] };
  const events = S.lib.calendar.events, c = compare(events, list);
  const told = { ok: true, add: c.add.length, move: c.move.length, same: c.same, noDay };
  if (!list.length) { toast('no line on this page has a day in a time tag'); return told; }
  if (!c.add.length && !c.move.length) { toast(`nothing new: ${count(c.same, 'show is', 'shows are')} in the planner already`); return told; }
  if (!quiet) {
    const days = c.add.map((e) => e.date).sort();
    const text = [c.add.length ? `${count(c.add.length, 'show', 'shows')} to add, ${days[0]} to ${days[days.length - 1]}.` : '', c.move.length ? `${count(c.move.length, 'show has', 'shows have')} another day now and will be moved.` : '',
      c.same ? `${c.same} already here.` : '', noDay.length ? `${count(noDay.length, 'line has', 'lines have')} no full day and will be left out: ${noDay.slice(0, 4).map((n) => n.title).join('; ')}.` : ''].filter(Boolean).join(' ');
    if (!(await confirmBox('Shows from a web page', text, 'add to the planner'))) return null;
  }
  const now = todayIso();
  for (const e of c.add) events.push({ id: 'evt-' + uid(), title: e.title, date: e.date, end: '', time: e.time, kind: e.kind, place: e.place, city: e.city, url: e.url, note: e.note, color: '', appId: '', repeat: '', remind: e.date >= now ? [7, 1] : [], done: false, web: keyOf(e) });
  for (const m of c.move) { m.ev.date = m.to.date; m.ev.web = keyOf(m.to); }
  set().showsUrl = link;
  saveLib(); emit('lib');
  await flush();
  toast(`${count(c.add.length, 'show', 'shows')} added` + (c.move.length ? `, ${c.move.length} moved` : ''));
  log('SHOWS', JSON.stringify(told));
  return told;
}
