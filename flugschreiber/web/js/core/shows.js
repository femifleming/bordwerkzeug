// Shows from a web page: a list where every line has its day in a <time datetime="2026-12-20"> tag.
// No window here: the page is taken apart in ui/shows.js, this gets its lines as { date, cls, text, note, url }.

const KIND = [[/^(ex|exh|exhibitions?)$/i, 'exhibition'], [/^(ws|workshops?)$/i, 'workshop'], [/^(talks?|lectures?)$/i, 'talk'], [/^(res|residenc(y|ies))$/i, 'residency'], [/^(p|fest|tours?|shows?|gigs?|performances?|festivals?|concerts?|live)$/i, 'show']];
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\s+([,.;:)])/g, '$1').trim();
const plain = (s) => tidy(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function kindOf(cls, text = '') {
  for (const c of String(cls || '').split(/\s+/)) for (const [re, k] of KIND) if (re.test(c)) return k;
  return /\bworkshop\b/i.test(text) ? 'workshop' : /\b(exhibition|biennial|biennale)\b/i.test(text) ? 'exhibition' : /\b(talk|lecture)\b/i.test(text) ? 'talk' : 'show';
}

// a real day, written in full; a year or a month alone is not enough to stand in a calendar
export function dayOf(s) {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}:\d{2}))?/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] || '' } : null;
}

// "title @ venue ~ city (remark)": the last @ is the venue, what follows the ~ after it is the city
export function split(text) {
  let t = tidy(text), note = '', place = '', city = '', url = '';
  const at = t.lastIndexOf(' @ ');
  const cut = (s) => { const i = s.lastIndexOf(' ~ '); return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 3)]; };
  if (at > 0) { const rest = t.slice(at + 3), i = rest.indexOf(' ~ '); t = t.slice(0, at); [place, city] = i < 0 ? [rest, ''] : [rest.slice(0, i), rest.slice(i + 3)]; }
  else [t, city] = cut(t);
  const m = /^(.*?)\s*\((.+)\)$/.exec(city);
  if (m) { city = m[1]; note = m[2]; }
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(city.trim())) { url = /^http/i.test(city) ? city.trim() : 'https://' + city.trim(); city = ''; }
  return { title: tidy(t), place: tidy(place), city: tidy(city), note: tidy(note), url };
}

// the lines of a page -> what goes into the planner, and the lines without a full day
export function entries(rows) {
  const out = [], noDay = [];
  for (const r of rows || []) {
    const s = split(r.text), d = dayOf(r.date);
    if (!s.title) continue;
    if (!d) { noDay.push({ said: tidy(r.date), title: s.title, place: s.place }); continue; }
    out.push({ ...s, ...d, kind: kindOf(r.cls, r.text), url: r.url || s.url, note: [s.note, tidy(r.note)].filter(Boolean).join('. ') });
  }
  return { list: out, noDay };
}

const nameOf = (e) => `${plain(e.title)}|${plain(e.place)}`;
export const keyOf = (e) => `${e.date}|${nameOf(e)}`;

// what is new, what is here already, and what only got another day on the page. Nothing is ever taken away.
export function compare(events, list) {
  const here = new Set(), add = [], move = [], onPage = new Set(list.map(keyOf));
  for (const e of events || []) if (e) { here.add(keyOf(e)); if (e.web) here.add(e.web); }
  const moved = new Set();
  let same = 0;
  for (const s of list) {
    const k = keyOf(s);
    if (here.has(k)) { same++; continue; }
    here.add(k);
    // the page now gives another day for one of its own lines, and the entry was not moved by hand since
    const old = (events || []).filter((e) => e && e.web && !moved.has(e) && !onPage.has(e.web) && e.web.slice(11) === nameOf(s) && e.web.slice(0, 10) === e.date);
    if (old.length === 1) { moved.add(old[0]); move.push({ ev: old[0], to: s }); } else add.push(s);
  }
  return { add, move, same };
}
