// Other people's calendars beside ours: what an event from Google or iCloud looks like in the planner, and what has
// to be written when deadlines, steps and events of ours are sent there. Pure arithmetic: ui/gcal.js does the asking.
//
// An outside event: { id, ext, calendarId, title, date, end, time, endTime, allDay, place, url, note, repeats, people, at, till }.
// `end` is the last day itself; `at` and `till` are the moments in seconds, which stay the same when this Mac travels.
// What was sent remembers a link { calendarId, id, ext, sent, was }: `sent` is what we asked for, `was` what the
// calendar made of it. Comparing both sides with these two tells who changed something since.
import { items } from './plan.js';
import { todayIso } from './model.js';

export const DEFAULTS = Object.freeze({ show: [], to: '', send: Object.freeze({ deadlines: false, steps: false, events: false }) });
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const str = (s) => (typeof s === 'string' ? s : s === null || s === undefined ? '' : String(s));
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const num = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const plus = (iso, n) => isoOf(num(iso) + n);
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
const clock = (s) => (/^\d\d:\d\d$/.test(str(s)) ? s : '');
const pad = (n) => String(n).padStart(2, '0');

// ---- the settings ------------------------------------------------------------------------------------------------
// a whole one, whatever is saved; never the shared default itself, so that it can be written to
export function settingsOf(set) {
  const c = (set && set.cal && typeof set.cal === 'object' && set.cal) || {}, s = (c.send && typeof c.send === 'object' && c.send) || {};
  return { ...c, show: Array.isArray(c.show) ? c.show.filter((x) => typeof x === 'string' && x) : [], to: str(c.to), send: { ...s, deadlines: s.deadlines === true, steps: s.steps === true, events: s.events === true },
    names: c.names && typeof c.names === 'object' ? { ...c.names } : {} };
}
export const sending = (cal) => !!cal.to && (cal.send.deadlines || cal.send.steps || cal.send.events);

// A full sync can give a calendar another number. Its name and account are kept beside it, so it is found again; two of
// the same name are nobody's guess and stay lost.
export function relink(cal, calendars) {
  const out = settingsOf({ cal }), moved = {}, lost = [];
  const is = (id) => calendars.some((c) => c.id === id);
  for (const id of new Set([...out.show, out.to].filter(Boolean))) {
    if (is(id)) continue;
    const n = out.names[id], same = n ? calendars.filter((c) => c.name === n.name && c.account === n.account) : [];
    if (same.length === 1) moved[id] = same[0].id; else lost.push(id);
  }
  out.show = [...new Set(out.show.map((id) => moved[id] || id))];
  out.to = moved[out.to] || out.to;
  const names = {};
  for (const id of new Set([...out.show, out.to].filter(Boolean))) { const c = calendars.find((x) => x.id === id); const n = c ? { name: c.name, account: c.account } : out.names[id]; if (n) names[id] = n; }
  const changed = Object.keys(moved).length > 0 || JSON.stringify(names) !== JSON.stringify(out.names);
  out.names = names;
  return { cal: out, moved, lost, changed };
}

// ---- outside events in the planner ----------------------------------------------------------------------------------
// something that ends at midnight does not take part in the day after it
const lastOf = (e) => { const end = isDay(e.end) && e.end > e.date ? e.end : e.date; return !e.allDay && e.endTime === '00:00' && end > e.date ? plus(end, -1) : end; };
export const itemKey = (e) => `cal:${e.calendarId}:${e.id}:${e.date}${e.time ? 'T' + e.time : ''}`;
export function toItems(events, calendars = []) {
  const by = new Map(calendars.map((c) => [c.id, c])), out = [], seen = new Set();
  for (const e of events || []) {
    if (!e || !isDay(e.date)) continue;
    const key = itemKey(e), c = by.get(e.calendarId) || {}, last = lastOf(e);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, id: key, source: 'cal', kind: 'calendar', title: str(e.title).trim() || 'no title', date: e.date, end: last > e.date ? last : '', time: e.allDay ? '' : clock(e.time), zone: '', appId: '', eventId: '',
      done: false, late: false, place: str(e.place), city: '', color: '', url: str(e.url), note: str(e.note), repeat: '', remind: [], calendar: str(c.name), account: str(c.account), writable: c.writable === true, quiet: c.type === 'birthday' || c.type === 'subscribed', outside: e });
  }
  return out;
}

// the same event moved to another first day: its hours and its length stay, also over a change of the clocks
export function shift(e, date) {
  const by = num(date) - num(e.date);
  return { date, end: plus(isDay(e.end) && e.end >= e.date ? e.end : e.date, by), time: str(e.time), endTime: str(e.endTime), allDay: !!e.allDay };
}

// what somebody typed, made whole: { date, end, time, endTime, allDay }, or { error: [field, words] }
export function whenOf({ date, end, time, endTime }) {
  if (!isDay(date)) return { error: ['date', 'it needs a date'] };
  if (end && !isDay(end)) return { error: ['end', 'cannot read the last day'] };
  if (end && end < date) return { error: ['end', 'the last day is before the first'] };
  if (!clock(time)) return endTime ? { error: ['time', 'it has an end but no beginning'] } : { date, end: end || date, time: '', endTime: '', allDay: true };
  let last = end || date, till = clock(endTime);
  if (!till) { if (last > date) till = time; else { const m = mins(time) + 60; till = `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; if (m >= 1440) last = plus(date, 1); } }
  else if (last === date && till < time) last = plus(date, 1);        // from ten in the evening to three: the night after
  return { date, end: last, time, endTime: till, allDay: false };
}

// ---- what we would send ---------------------------------------------------------------------------------------------
const LABEL = { deadline: 'deadline: ', opens: 'opens: ', notify: 'answer due: ' };
const WHEN = ['date', 'end', 'time', 'endTime', 'allDay', 'repeat'], TEXT = ['title', 'place', 'url', 'note'];
export const markOf = (slot) => `flugschreiber ${slot}`;
// an outside event carries our mark when its note ends with it: how a sent one is found again after a lost number
export const marked = (e, slot) => str(e && e.note).split('\n').some((l) => l.trim() === markOf(slot));
const notebooks = (lib) => ((lib && Array.isArray(lib.notebooks) && lib.notebooks) || []).filter((n) => n && n.app && typeof n.app === 'object');
const ownEvents = (lib) => ((lib && lib.calendar && Array.isArray(lib.calendar.events) && lib.calendar.events) || []).filter((e) => e && typeof e === 'object' && e.id);
const link = (l) => (l && typeof l === 'object' && (l.id || l.ext) ? l : null);
const webUrl = (u) => (/^https?:\/\/[^\s"<>\\^`{|}]+$/i.test(str(u)) ? str(u) : '');

function ofEvent(ev) {
  let end = isDay(ev.end) && ev.end > ev.date ? ev.end : '', till = clock(ev.endTime);
  const time = clock(ev.time);
  if (till && !end && till <= time && till > '12:00') till = '';       // an end that was left behind when the beginning moved
  const w = whenOf({ date: ev.date, end, time, endTime: time ? till : '' }), slot = `event:${ev.id}`;
  return { slot, group: 'events', kind: 'event', name: str(ev.title) || 'untitled', done: !!ev.done, event: { ...w, repeat: ['weekly', 'monthly', 'yearly'].includes(ev.repeat) ? ev.repeat : '',
    title: str(ev.title) || 'untitled', place: [str(ev.place), str(ev.city)].filter(Boolean).join(', '), url: webUrl(ev.url), note: [str(ev.note), markOf(slot)].filter(Boolean).join('\n\n') } };
}

// Everything that could be sent, with its link if it was. A deadline is a whole day: its hour belongs to another time
// zone and is written out in words, as in the calendar file.
export function outgoing(lib, notes, today = todayIso()) {
  const out = [];
  for (const ev of ownEvents(lib)) if (isDay(ev.date)) out.push({ ...ofEvent(ev), link: link(ev.cal) });
  const by = new Map(notebooks(lib).map((n) => [n.id, n]));
  for (const i of items({ ...lib, calendar: { events: [] } }, notes, '1900-01-01', '2199-12-31', today)) {
    if (i.source !== 'app' || !by.has(i.appId)) continue;
    const at = i.kind === 'step' ? i.step && i.id : i.kind, slot = `app:${i.appId}:${at}`, has = link((by.get(i.appId).app.cal || {})[at]);
    if (i.kind === 'stay' && i.status !== 'accepted') continue;         // nobody is going yet
    const hour = i.kind === 'deadline' && i.time ? ` (${i.time}${i.zone ? ' ' + i.zone : ''})` : '';
    out.push({ slot, group: i.kind === 'step' ? 'steps' : i.kind === 'stay' ? 'events' : 'deadlines', kind: i.kind, appId: i.appId, name: i.kind === 'step' ? `${i.title} (${i.app})` : i.title, done: i.done, link: has,
      event: { date: i.date, end: isDay(i.end) && i.end > i.date ? i.end : i.date, time: '', endTime: '', allDay: true, repeat: '', title: `${LABEL[i.kind] || ''}${i.title}${i.kind === 'step' && i.app ? ` (${i.app})` : ''}${hour}`, place: str(i.place), url: webUrl(i.url), note: markOf(slot) } });
  }
  return out;
}

// every link there is, also of things that are no longer in the planner
export function links(lib) {
  const out = [];
  for (const ev of ownEvents(lib)) if (link(ev.cal)) out.push({ slot: `event:${ev.id}`, link: ev.cal, name: str(ev.title) || 'untitled' });
  for (const nb of notebooks(lib)) for (const [at, l] of Object.entries(nb.app.cal && typeof nb.app.cal === 'object' ? nb.app.cal : {})) if (link(l)) out.push({ slot: `app:${nb.id}:${at}`, link: l, name: str(l.sent && l.sent.title) || str(nb.name) || 'untitled' });
  return out;
}
const spot = (lib, slot) => {
  if (slot.startsWith('event:')) { const ev = ownEvents(lib).find((e) => e.id === slot.slice(6)); return ev ? { get: () => ev.cal, set: (l) => { if (l) ev.cal = l; else delete ev.cal; } } : null; }
  const [, id, ...rest] = slot.split(':'), at = rest.join(':'), nb = notebooks(lib).find((n) => n.id === id);
  return nb ? { get: () => (nb.app.cal || {})[at], set: (l) => { const c = { ...(nb.app.cal || {}) }; if (l) c[at] = l; else delete c[at]; if (Object.keys(c).length) nb.app.cal = c; else delete nb.app.cal; } } : null;
};
export const getLink = (lib, slot) => { const s = spot(lib, slot); return s ? link(s.get()) : null; };
export const setLink = (lib, slot, l) => { const s = spot(lib, slot); if (s) s.set(l); return !!s; };

// What was sent and has nothing left in the planner: a deadline that was cleared, a dossier that was thrown away, the steps
// of an application that is already out. A step that is simply done stays where it is, and so does everything past.
export function orphans(lib, out, today = todayIso()) {
  const have = new Set(out.map((w) => w.slot)), books = new Map(notebooks(lib).map((n) => [n.id, n]));
  return links(lib).filter(({ slot, link: l }) => {
    if (have.has(slot) || l.gone || l.left || ((l.was && (l.was.end || l.was.date)) || '') < today) return false;
    const [, id, ...rest] = slot.split(':'), at = rest.join(':'), a = (books.get(id) || {}).app || {};
    const done = (a.stepsDone || {})[at] || (Array.isArray(a.requirements) && a.requirements.some((r) => r && r.id === at && r.done));
    return !(done && !['sent', 'accepted', 'declined'].includes(a.status));
  });
}

const pick = (e, keys) => Object.fromEntries(keys.map((k) => [k, k === 'allDay' ? !!e[k] : str(e[k])]));
const snap = (e) => ({ ...pick(e, ['date', 'end', 'time', 'endTime', 'allDay']), ...(e.allDay ? {} : { at: e.at, till: e.till }) });
// the link after something was written: `event` is what the calendar gave back
export const linkFor = (want, saved, calendarId) => ({ calendarId: str(saved.event && saved.event.calendarId) || calendarId, id: str(saved.id), ext: str(saved.ext), sent: pick(want, [...WHEN, ...TEXT]), was: snap(saved.event || want) });

// the times differ from the last time we looked. The same moment read in another time zone is not a change.
export function movedOutside(e, was) {
  if (!was) return false;
  if (!!e.allDay !== !!was.allDay) return true;
  if (!e.allDay && Number.isFinite(e.at) && Number.isFinite(was.at)) return e.at !== was.at || e.till !== was.till;
  return e.date !== was.date || e.end !== was.end || (!e.allDay && (e.time !== was.time || e.endTime !== was.endTime));
}

// What to do about one thing of ours. `found` is the outside event of its link, or null when it is not there.
//   create | keep | update {patch} | pull {patch?} | ask {patch?} | gone
// Hours and days are weighed as one: both changed, both different: that is a question, never a guess.
export function decide(want, found, today = todayIso()) {
  const l = want.link, e = want.event, over = !e.repeat && (e.end || e.date) < today;
  if (!l) return { act: over || want.done ? 'keep' : 'create' };
  if (l.gone) return { act: 'keep' };
  if (!found) return { act: over || want.done ? 'keep' : 'gone' };
  const sent = l.sent || {}, patch = {};
  for (const k of TEXT) if (e[k] !== str(sent[k])) patch[k] = e[k];
  const ours = WHEN.some((k) => pick(e, WHEN)[k] !== pick(sent, WHEN)[k]), theirs = movedOutside(found, l.was);
  const agree = found.date === e.date && !!found.allDay === !!e.allDay && found.end === e.end && (e.allDay || (found.time === e.time && found.endTime === e.endTime));
  const more = Object.keys(patch).length ? { patch } : {};
  if (theirs && !agree) return { act: ours || want.kind !== 'event' ? 'ask' : 'pull', ...more };
  if (ours && !agree) Object.assign(patch, pick(e, WHEN));
  else if (pick(sent, ['repeat']).repeat !== e.repeat) patch.repeat = e.repeat;
  if (patch.repeat !== undefined && patch.repeat === str(sent.repeat)) delete patch.repeat;       // a rule made finer elsewhere is left as it is
  if (Object.keys(patch).length) return { act: 'update', patch };
  return { act: 'keep', settle: theirs || ours || found.id !== l.id || str(found.ext) !== str(l.ext) };
}

// take the times of the calendar over into our own entry. False when there is nothing to put them in.
export function takeDate(lib, slot, e) {
  if (!isDay(e.date)) return false;
  const end = isDay(e.end) && e.end > e.date ? e.end : '';
  if (slot.startsWith('event:')) {
    const ev = ownEvents(lib).find((x) => x.id === slot.slice(6));
    if (!ev) return false;
    const night = !e.allDay && end === plus(e.date, 1) && e.endTime <= '12:00' && e.endTime <= e.time;      // it runs into the morning: one evening, not two days
    ev.date = e.date; ev.end = night ? '' : end; ev.time = e.allDay ? '' : clock(e.time);
    delete ev.endTime;
    if (!e.allDay && ofEvent(ev).event.endTime !== e.endTime) ev.endTime = e.endTime;
    return true;
  }
  const [, id, ...rest] = slot.split(':'), at = rest.join(':'), nb = notebooks(lib).find((n) => n.id === id);
  if (!nb) return false;
  if (at === 'deadline' || at === 'opens' || at === 'notify') nb.app[at] = e.date;
  else if (at === 'stay') { nb.app.starts = e.date; if (end || nb.app.ends) nb.app.ends = end || e.date; }
  else nb.app.steps = { ...(nb.app.steps || {}), [at]: e.date };
  return true;
}

// a pulled event that is one we sent ourselves is not shown a second time
export function hideSent(events, list) {
  const ids = new Set(), exts = new Set();
  for (const { link: l } of list) { if (l.gone) continue; if (l.id) ids.add(l.id); if (l.ext) exts.add(`${l.calendarId}|${l.ext}`); }
  return events.filter((e) => !(ids.has(e.id) || (e.ext && exts.has(`${e.calendarId}|${e.ext}`))));
}

// how a time reads in a question
export function say(e) {
  const d = (iso) => `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`, last = lastOf(e);
  return `${d(e.date)}${last > e.date ? ` to ${d(last)}` : ''}${!e.allDay && e.time ? `, ${e.time}` : ''}`;
}
