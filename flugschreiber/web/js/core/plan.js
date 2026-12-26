// The planner's arithmetic: which dates there are, what has to be done when, what collides, what to be reminded of.
// Dates are plain 'YYYY-MM-DD' strings and are counted as day numbers, so a change of the clocks cannot move them.
// Nothing here changes the library.
import { statusOf, todayIso } from './model.js';
import { countFor } from './text.js';

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();             // m = 1..12
const make = (y, m, d) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`;
// a real day, or ''. The 30th of February becomes the last of the month: too early is safer than too late.
const day = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(typeof s === 'string' ? s : ''); return m && +m[1] > 1000 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? make(+m[1], +m[2], +m[3]) : ''; };
const num = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const plus = (iso, n) => isoOf(num(iso) + n);
const later = (a, b) => (a > b ? a : b);
const clock = (s) => { const m = /^(\d{1,2}):(\d\d)$/.exec(typeof s === 'string' ? s : ''); return m && +m[1] < 24 && +m[2] < 60 ? `${pad(+m[1])}:${m[2]}` : ''; };
const str = (s) => (typeof s === 'string' ? s : s === null || s === undefined ? '' : String(s));
const asDay = (d) => (d instanceof Date ? todayIso(d) : day(d) || todayIso());
const fmt = (iso, year = true) => `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]}${year ? ' ' + iso.slice(0, 4) : ''}`;

const events = (lib) => ((lib && lib.calendar && Array.isArray(lib.calendar.events) && lib.calendar.events) || []).filter((e) => e && typeof e === 'object' && day(e.date));
const apps = (lib) => ((lib && Array.isArray(lib.notebooks) && lib.notebooks) || []).filter((n) => n && n.kind === 'application' && n.app && typeof n.app === 'object');
const noteOf = (notes, id) => (id && notes && typeof notes.get === 'function' ? notes.get(id) : null) || null;
const status = (nb) => statusOf(nb.app.status).id;
const OVER = ['sent', 'accepted', 'declined'];
const over = (nb) => OVER.includes(status(nb));

// ---- events, with their repeats written out ----------------------------------------------------------------------
// a monthly event on the 31st falls on the last day of a shorter month and goes back to the 31st after it
function occurrences(ev, from, to) {
  const first = day(ev.date), len = day(ev.end) > first ? num(day(ev.end)) - num(first) : 0;
  const rep = ['weekly', 'monthly', 'yearly'].includes(ev.repeat) ? ev.repeat : '';
  const out = [], put = (d) => { const end = len ? plus(d, len) : ''; if (d <= to && (end || d) >= from) out.push({ date: d, end }); };
  if (!rep) { put(first); return out; }
  const [y, m, d] = first.split('-').map(Number);
  const at = (k) => { if (rep === 'weekly') return plus(first, 7 * k); const all = rep === 'yearly' ? y * 12 + m - 1 + 12 * k : y * 12 + m - 1 + k; return make(Math.floor(all / 12), (all % 12) + 1, d); };
  const gap = num(from) - len - num(first);
  let k = Math.max(0, Math.floor(gap / { weekly: 7, monthly: 31, yearly: 366 }[rep]) - 1);
  for (let n = 0; n < 4000; n++, k++) { const x = at(k); if (x > to) break; put(x); }
  return out;
}

function eventItem(ev, o, now) {
  const kind = str(ev.kind) || 'event', id = str(ev.id) || `evt-${o.date}-${str(ev.title)}`;
  return { key: `event:${id}${ev.repeat ? ':' + o.date : ''}`, id, source: 'event', kind, title: str(ev.title) || 'untitled', date: o.date, end: o.end, time: clock(ev.time), zone: '', appId: str(ev.appId), eventId: id,
    done: !!ev.done, late: !ev.done && !ev.repeat && (kind === 'task' || kind === 'reminder') && (o.end || o.date) < now, place: [str(ev.place), str(ev.city)].filter(Boolean).join(', '), city: str(ev.city),
    color: str(ev.color), url: str(ev.url), note: str(ev.note), repeat: str(ev.repeat), remind: Array.isArray(ev.remind) ? ev.remind : [7, 1] };
}

// ---- the steps of one application --------------------------------------------------------------------------------
const LETTERS = /\breferences?\b|\breferees?\b|recommend|letters?\s+of\s+(?:support|reference)/i;
// how much there is to write, in words, when the call gives no limit
const SIZE = [[/work\s+samples?$|portfolio/i, 250], [/image\s+list|sample\s+descriptions?/i, 150], [/\bcv\b|r[ée]sum[ée]/i, 120], [/website|links/i, 30], [/\bbio\b/i, 120], [/proposal|project\s+description/i, 600], [/budget/i, 250], [/statement|letter|goals/i, 350]];
function toWrite(r, notes) {
  if (r.done) return 0;
  const l = r.limit && +r.limit.n > 0 ? r.limit : null, pages = /(\d+)\s*pages?/i.exec(str(r.note));
  const full = l ? (l.unit === 'words' ? +l.n : +l.n / 6) : pages && !/samples?|cv/i.test(str(r.label)) ? +pages[1] * 400 : (SIZE.find(([re]) => re.test(str(r.label))) || [0, 200])[1];
  const n = noteOf(notes, r.noteId), have = n && !n.trashed ? countFor(str(n.body), 'words') : 0;
  return Math.max(full - have, full * 0.12, 15);                  // a full page still has to be read again
}

// back from the deadline: letters are asked for three weeks before, the writing is spread over the time that is left
// by how much of it there still is (at most eight weeks), the last look comes three days and the sending one day before.
export function steps(nb, notes, today = todayIso()) {
  const a = nb && nb.app, due = a && day(a.deadline), now = asDay(today);
  if (!due || over(nb)) return [];
  const moved = a.steps && typeof a.steps === 'object' ? a.steps : {}, ticked = a.stepsDone && typeof a.stepsDone === 'object' ? a.stepsDone : {};
  const reqs = (Array.isArray(a.requirements) ? a.requirements : []).filter((r) => r && typeof r === 'object');
  const missed = due < now, ready = status(nb) === 'ready';
  const out = [];
  const add = (id, label, date, kind, done, more) => {
    const own = day(moved[id]);
    if (missed && !own) return;                                    // the deadline is behind: there is nothing left to plan
    out.push({ id, label, date: own || later(date, now), done: !!done, moved: !!own, kind, ...more });
  };
  const letters = reqs.filter((r) => LETTERS.test(str(r.label)));
  if (letters.length) add('letters', 'ask for letters', plus(due, -21), 'letters', ticked.letters || letters.every((r) => r.done), { requirements: letters.map((r) => r.id).filter(Boolean) });
  const write = reqs.filter((r) => !letters.includes(r));
  const end = later(plus(due, -4), now), start = later(plus(due, -56), now), span = num(end) - num(start);
  const size = write.map((r) => toWrite(r, notes)), all = size.reduce((x, y) => x + y, 0) || 1;
  let sum = 0;
  write.forEach((r, i) => { sum += size[i]; const id = str(r.id) || `doc:${str(r.label)}`; add(id, str(r.label) || 'document', plus(isoOf(num(start)), Math.round((sum / all) * span)), 'write', r.done || ticked[id]); });
  add('check', 'read everything once more', plus(due, -3), 'check', ticked.check || ready);
  add('send', 'send it', plus(due, -1), 'send', ticked.send);
  const order = { letters: 0, write: 1, check: 2, send: 3 };
  return out.map((s, i) => [s, i]).sort(([x, i], [y, j]) => x.date.localeCompare(y.date) || order[x.kind] - order[y.kind] || i - j).map(([s]) => s);
}

function appItems(nb, notes, now) {
  const a = nb.app, st = status(nb), out = [], due = day(a.deadline), done = over(nb);
  const put = (kind, date, more) => out.push({ key: `${kind}:${nb.id}`, id: str(nb.id), source: 'app', kind, title: str(nb.name) || 'untitled', date, end: '', time: '', zone: '', appId: str(nb.id), eventId: '', done, late: false, place: '', city: '', color: str(nb.color), url: str(a.url), status: st, ...more });
  if (due) put('deadline', due, { time: clock(a.deadlineTime), zone: str(a.deadlineZone), late: !done && due < now });
  if (st === 'declined') return out;
  if (day(a.opens)) put('opens', day(a.opens));
  if (day(a.notify)) put('notify', day(a.notify), { done: st === 'accepted' });
  if (day(a.starts) || day(a.ends)) { const s = day(a.starts) || day(a.ends), e = day(a.ends); put('stay', s, { end: e > s ? e : '', done: false, place: str(a.location), city: str(a.location).split(',')[0].trim() }); }
  for (const s of steps(nb, notes, now)) if (!s.done || s.moved) put('step', s.date, { key: `step:${nb.id}:${s.id}`, id: s.id, stepId: s.id, step: s.kind, title: s.label, app: str(nb.name), done: s.done, moved: s.moved, late: !s.done && s.date < now });
  return out;
}

const RANK = { deadline: 0, notify: 2, opens: 3, stay: 4, step: 6 };
const inOrder = (x, y) => x.date.localeCompare(y.date) || (RANK[x.kind] ?? 1) - (RANK[y.kind] ?? 1) || (x.time || '99').localeCompare(y.time || '99') || x.title.localeCompare(y.title) || x.key.localeCompare(y.key);

// everything with a date between two days, both included; what began before and still runs is part of it
export function items(lib, notes, from, to, today = todayIso()) {
  const a = day(from) || '1900-01-01', b = day(to) || '2199-12-31', now = asDay(today), out = [], seen = new Map();
  for (const ev of events(lib)) for (const o of occurrences(ev, a, b)) out.push(eventItem(ev, o, now));
  for (const nb of apps(lib)) for (const i of appItems(nb, notes, now)) if (i.date <= b && (i.end || i.date) >= a) out.push(i);
  for (const i of out) { const n = seen.get(i.key) || 0; seen.set(i.key, n + 1); if (n) i.key += `#${n}`; }        // two entries with one id stay two
  return out.sort(inOrder);
}

// ---- being in two places at once ----------------------------------------------------------------------------------
const AWAY = ['stay', 'residency', 'show', 'workshop', 'talk', 'travel'];
const same = (x, y) => !!x && !!y && x.trim().toLowerCase() === y.trim().toLowerCase();
// `others` are items from outside calendars (core/gcal.js): each is weighed against our own, never against another of them
export function clashes(lib, today = todayIso(), others = []) {
  const now = asDay(today), horizon = plus(now, 760);
  const list = items(lib, null, now, horizon, now).filter((i) => AWAY.includes(i.kind) && !(i.source === 'event' && i.done));
  const dead = new Set(apps(lib).filter((nb) => !over(nb) && day(nb.app.deadline) && day(nb.app.deadline) < now).map((nb) => str(nb.id)));   // never sent: nobody is going
  const go = list.filter((i) => !(i.source === 'app' && dead.has(i.appId))), out = [], seen = new Set();
  for (let x = 0; x < go.length; x++) for (let y = x + 1; y < go.length; y++) {
    const a = go[x], b = go[y], ea = a.end || a.date, eb = b.end || b.date;
    if (b.date > ea) break;                                         // sorted by first day: nothing after this one touches it
    const pair = [`${a.source}${a.id}`, `${b.source}${b.id}`].sort().join('|');
    if (seen.has(pair) || (a.source === b.source && a.id === b.id) || (a.appId && a.appId === b.appId) || same(a.city, b.city)) continue;
    const from = later(a.date, b.date), to = ea < eb ? ea : eb;
    // the journey there on the first day and home on the last one belong to the stay
    if ((a.kind === 'travel' || b.kind === 'travel') && from === to && (from === ea || from === eb || a.date === b.date)) { const [t, s] = a.kind === 'travel' ? [a, b] : [b, a]; if (t.kind === s.kind || from === s.date || from === (s.end || s.date)) continue; }
    if (a.time && b.time && !a.end && !b.end && !(a.city && b.city) && Math.abs(mins(a.time) - mins(b.time)) >= 120) continue;
    seen.add(pair);
    out.push({ a, b, from, to });
  }
  for (const o of others) {
    const eo = o.end || o.date;
    if (o.quiet || eo < now || o.date > horizon) continue;               // birthdays and holidays ask nobody to be anywhere
    for (const a of go) {
      const ea = a.end || a.date;
      if (a.date > eo) break;
      if (ea < o.date) continue;
      const series = o.outside ? o.outside.ext || o.outside.id : o.id, pair = `${a.source}${a.id}|cal${series}`;
      if (seen.has(pair)) continue;                                      // every week during a stay is said once
      if (a.time && o.time && !a.end && !o.end && Math.abs(mins(a.time) - mins(o.time)) >= 120) continue;
      seen.add(pair);
      out.push({ a, b: o, from: later(a.date, o.date), to: ea < eo ? ea : eo });
    }
  }
  return out;
}
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);

// ---- the day ------------------------------------------------------------------------------------------------------
export function today(lib, notes, date = todayIso()) {
  const now = asDay(date), all = items(lib, notes, plus(now, -400), plus(now, 760), now), end = (i) => i.end || i.date;
  const open = all.filter((i) => !i.done), ahead = open.filter((i) => i.date >= now);
  const next = ahead.find((i) => i.kind === 'deadline') || ahead.find((i) => i.kind !== 'step' && i.kind !== 'notify') || null;
  const waiting = apps(lib).filter((nb) => status(nb) === 'sent').map((nb) => {
    const a = nb.app, n = day(a.notify), d = n || day(a.submitted) || day(a.deadline);
    return d ? { key: `waiting:${nb.id}`, id: str(nb.id), source: 'app', kind: n ? 'notify' : 'deadline', title: str(nb.name) || 'untitled', date: d, end: '', time: '', zone: '', appId: str(nb.id), eventId: '', done: false, late: false, place: '', city: '', color: str(nb.color) } : null;
  }).filter(Boolean).sort((x, y) => (x.kind === 'notify' ? 0 : 1) - (y.kind === 'notify' ? 0 : 1) || x.date.localeCompare(y.date));
  return { next, now: open.filter((i) => i.date <= now && end(i) >= now), week: open.filter((i) => i.date > now && i.date <= plus(now, 7)), waiting,
    late: open.filter((i) => i.late && i.date >= plus(now, -60)) };      // older than two months: it is not late any more, it is over
}

// ---- reminders ----------------------------------------------------------------------------------------------------
const days = (list, or) => [...new Set((Array.isArray(list) ? list : or).map((x) => Math.round(Number(x))).filter((n) => n >= 0 && n <= 365))];
export function reminders(lib, notes, now = new Date()) {
  const set = (lib && lib.settings) || {};
  if (set.reminders === false) return [];
  const t0 = now instanceof Date ? now.getTime() : +now, today0 = todayIso(new Date(t0)), out = [];
  const hour = Number.isFinite(+set.remindHour) && set.remindHour !== '' && set.remindHour !== null ? Math.min(23, Math.max(0, Math.round(+set.remindHour))) : 9;
  const in_ = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  const add = (i, n, title, body) => {
    const d = plus(i.date, -n);
    let h = hour, m = 0;
    if (n === 0 && i.time && mins(i.time) <= hour * 60) { const b = Math.max(0, mins(i.time) - 120); h = Math.floor(b / 60); m = b % 60; }      // something early in the morning
    const at = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), h, m).getTime();
    if (at > t0) out.push({ id: `${i.key}:${i.date}:${n}`, title, body, at });
  };
  const left = new Map(apps(lib).map((nb) => [str(nb.id), (Array.isArray(nb.app.requirements) ? nb.app.requirements : []).filter((r) => r && !r.done).length]));
  for (const i of items(lib, notes, today0, plus(today0, 760), today0)) {
    if (i.done) continue;
    const when = `${fmt(i.date)}${i.time ? `, ${i.time}${i.zone ? ' ' + i.zone : ''}` : ''}`;
    if (i.kind === 'deadline') for (const n of days(set.remindDays, [14, 7, 2, 0])) { const l = left.get(i.appId); add(i, n, i.title, `deadline ${in_(n)}: ${when}${l ? `. ${l} ${l === 1 ? 'document' : 'documents'} still open` : ''}`); }
    else if (i.kind === 'opens') add(i, 0, i.title, 'applications open today');
    else if (i.kind === 'stay') { if (i.status === 'accepted') for (const n of [7, 1]) add(i, n, i.title, `begins ${in_(n)}: ${when}${i.place ? `, ${i.place}` : ''}`); }
    else if (i.kind === 'step') { if (i.moved || i.step === 'letters') add(i, 0, i.title, i.app); }      // the other steps move along with the days
    else if (i.source === 'event') for (const n of days(i.remind, [7, 1])) add(i, n, i.title, `${in_(n)}: ${when}${i.place ? `, ${i.place}` : ''}`);
  }
  return out.sort((x, y) => x.at - y.at || x.id.localeCompare(y.id)).slice(0, 60);
}

// ---- a calendar file (RFC 5545) -----------------------------------------------------------------------------------
const bytes = (c) => { const n = c.codePointAt(0); return n < 0x80 ? 1 : n < 0x800 ? 2 : n < 0x10000 ? 3 : 4; };
function fold(line) {
  let out = '', n = 0;
  for (const c of line) { const b = bytes(c); if (n + b > 75) { out += '\r\n '; n = 1; } out += c; n += b; }
  return out;
}
const esc = (s) => str(s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
export function toIcs(list, now = new Date()) {
  const stamp = new Date(now instanceof Date ? now.getTime() : +now).toISOString().replace(/[-:]|\.\d+/g, ''), flat = (d) => d.replace(/-/g, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flugschreiber//planner//EN', 'CALSCALE:GREGORIAN'], ids = new Set();
  const LABEL = { deadline: 'deadline: ', opens: 'opens: ', notify: 'answer due: ' };
  for (const i of list || []) {
    const date = i && day(i.date);
    if (!date) continue;
    // a deadline is a whole day here: its hour belongs to another time zone and is written out in words
    const end = day(i.end) > date ? day(i.end) : '', time = i.source === 'app' ? '' : clock(i.time);
    let id = `${str(i.key) || `${i.id}:${date}`}`.replace(/[^\w:#.-]+/g, '-');
    while (ids.has(id)) id += '-x';
    ids.add(id);
    const hour = i.source === 'app' && clock(i.time) ? `${clock(i.time)}${i.zone ? ' ' + i.zone : ''}` : '';
    const title = `${LABEL[i.kind] || ''}${str(i.title) || 'untitled'}${i.kind === 'step' && i.app ? ` (${i.app})` : ''}${hour ? ` (${hour})` : ''}`;
    L.push('BEGIN:VEVENT', `UID:${id}@flugschreiber`, `DTSTAMP:${stamp}`);
    if (time) { const hm = time.replace(':', '') + '00'; L.push(`DTSTART:${flat(date)}T${hm}`, end ? `DTEND:${flat(end)}T${hm}` : 'DURATION:PT1H'); }
    else L.push(`DTSTART;VALUE=DATE:${flat(date)}`, `DTEND;VALUE=DATE:${flat(plus(end || date, 1))}`);
    L.push(`SUMMARY:${esc(title)}`);
    if (i.place) L.push(`LOCATION:${esc(i.place)}`);
    if (i.note) L.push(`DESCRIPTION:${esc(i.note)}`);
    if (/^https?:\/\/[^\s"<>\\^`{|}]+$/i.test(str(i.url))) L.push(`URL:${encodeURI(decode(i.url))}`);
    L.push(`TRANSP:${AWAY.includes(i.kind) || time ? 'OPAQUE' : 'TRANSPARENT'}`);
    // whole days ring at nine in the morning, hours an hour before and at the chosen days
    const at = i.source === 'event' ? days(i.remind, [7, 1]) : i.kind === 'deadline' ? [14, 7, 2, 0] : i.kind === 'opens' || i.kind === 'step' ? [0] : i.kind === 'stay' ? [7, 1] : [];
    if (!i.done) for (const n of at) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:${time ? (n ? `-P${n}D` : '-PT1H') : n ? `-PT${n * 24 - 9}H` : 'PT9H'}`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
const decode = (u) => { try { return decodeURI(u); } catch { return u; } };

// ---- behind you ---------------------------------------------------------------------------------------------------
const CV = ['show', 'workshop', 'talk', 'exhibition', 'residency'];
const span = (a, b) => (!b || b === a ? fmt(a, false) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${fmt(b, false)}` : `${fmt(a, a.slice(0, 4) !== b.slice(0, 4))} – ${fmt(b, a.slice(0, 4) !== b.slice(0, 4))}`);
export function cvLines(lib, today = todayIso()) {
  const now = asDay(today), rows = [], told = new Set();
  const add = (date, title, place, when, city) => rows.push({ date, line: `${title}${place ? ` @ ${place}` : ''}${when ? `, ${when}` : ''}${city ? ` ~ ${city}` : ''}` });
  for (const ev of events(lib)) {
    if (!CV.includes(ev.kind)) continue;
    const past = occurrences(ev, '1900-01-01', now).filter((o) => (o.end || o.date) < now);
    const years = new Map();
    for (const o of past) { const y = o.date.slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(o); }
    // a series is one line a year
    for (const l of years.values()) add(l[0].date, str(ev.title) || 'untitled', str(ev.place), l.length > 1 ? `${span(l[0].date, l[l.length - 1].end || l[l.length - 1].date)}, ${l.length} times` : span(l[0].date, l[0].end), str(ev.city));
    if (past.length && ev.appId) told.add(str(ev.appId));
  }
  for (const nb of apps(lib)) {
    if (status(nb) !== 'accepted' || told.has(str(nb.id))) continue;
    const a = nb.app, s = day(a.starts), e = day(a.ends), d = s || e || day(a.notify) || day(a.deadline) || day(a.submitted);
    if (!d || (s || e ? (e || s) >= now : false)) continue;             // the stay is still ahead, or runs
    add(d, str(nb.name) || 'untitled', same(str(a.org), str(nb.name)) ? '' : str(a.org), s ? span(s, e) : '', str(a.location));
  }
  const by = new Map();
  for (const r of rows.sort((x, y) => y.date.localeCompare(x.date) || x.line.localeCompare(y.line))) { const y = +r.date.slice(0, 4); if (!by.has(y)) by.set(y, []); by.get(y).push(r.line); }
  return [...by].map(([year, lines]) => ({ year, lines }));
}

export function stats(lib) {
  const out = { sent: 0, accepted: 0, declined: 0, waiting: 0, fees: '', byMonth: Array(12).fill(0) }, sums = new Map();
  for (const nb of apps(lib)) {
    const st = status(nb), a = nb.app, d = day(a.deadline) || day(a.submitted);
    if (!OVER.includes(st)) continue;
    out.sent++;
    if (st === 'sent') out.waiting++; else out[st]++;
    if (d) out.byMonth[+d.slice(5, 7) - 1]++;
    const m = /(US\$|CA\$|[$€£¥]|\b[A-Z]{3}\b)?\s*(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)(?![\d.,]*\d)\s*([€£]|\b[A-Z]{3}\b)?/.exec(str(a.fee));
    if (!m) continue;
    const n = parseFloat(m[2].replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.')), c = (m[1] || m[3] || '').replace(/^USD$|^US\$$/, '$').replace(/^EUR$/, '€').replace(/^GBP$/, '£');
    if (n > 0) sums.set(c, (sums.get(c) || 0) + n);
  }
  out.fees = [...sums].map(([c, n]) => `${/^[A-Z]{3}$/.test(c) ? c + ' ' : c}${Number.isInteger(n) ? n : n.toFixed(2)}`).join(' + ');      // what was paid, one sum for each currency
  return out;
}
