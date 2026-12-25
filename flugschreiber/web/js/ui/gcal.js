// The calendars of this Mac, Google's among them, beside the planner. The shell asks macOS (app/Sources/Calendars.swift),
// core/gcal.js decides what has to happen, and this file does it: it reads the ticked calendars, changes the one event
// somebody is editing, and keeps what was sent up to date. Nobody is asked for anything before `connect` is pressed, and
// nothing is written before a calendar is picked and sending is on.
import { S, on, emit, call, log, set, saveLib } from './state.js';
import { el, toast, row } from './fx.js';
import { panel, menu, confirmBox, layerOpen } from './dialogs.js';
import { setPage } from './shell.js';
import { todayIso } from '../core/model.js';
import * as G from '../core/gcal.js';

const dayNo = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const plus = (iso, n) => isoOf(dayNo(iso) + n);
const some = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const cfg = () => G.settingsOf(set());

let permission = '';                  // '' = not looked yet
let calendars = [];
let listed = false;                   // a list came at least once
let windows = [];                     // the days that were read: { from, to, events }
let asking = new Set();
let notes = { ask: [], gone: [], orphan: [], failed: [], lost: '' };
let hook = { undo() {}, reveal() {}, readDate: () => '', readTime: () => '', long: (d) => d };

export const plannerHook = (h) => { hook = { ...hook, ...h }; };
export const granted = () => permission === 'granted';
export const writable = () => (granted() ? calendars.filter((c) => c.writable) : []);
// where a new entry goes that is made in the calendar lane
export const usual = () => { const c = cfg(), w = writable(); return (w.find((x) => x.id === c.to) || w.find((x) => c.show.includes(x.id)) || w[0] || {}).id || ''; };
const nameOf = (id) => { const c = calendars.find((x) => x.id === id); return c ? c.name : (cfg().names[id] || {}).name || 'the calendar'; };
const used = () => { const c = cfg(); return !!(c.show.length || c.to || G.links(S.lib).length); };
const put = (c) => { set().cal = c; saveLib(); emit('settings', 'cal'); };
async function ask(cmd, args = {}) {
  try { return (await call(cmd, args)) || { ok: false, error: 'no answer' }; }
  catch (e) { log('ERROR calendar', cmd, String(e)); return { ok: false, error: String((e && e.message) || e) }; }
}

export function init() {
  if (used()) wake();
  on('lib', () => soon());
  on('settings', (key) => { if (key === 'cal') { read(true); soon(200); } });
  on('page', (p) => { if (p === 'setup') wake(); });
  addEventListener('focus', () => { if (S.ui.page === 'setup' || (used() && !granted())) wake(); });      // back from System Settings
}

// permission, the list, the days, what has to be sent
let waking = null;
export function wake() {
  return (waking ||= (async () => {
    const was = permission;
    permission = (await ask('cal.state')).permission || 'unknown';
    if (granted()) { await list(); await read(true); await sync(); } else { windows = []; calendars = []; listed = false; }
    if (was !== permission || granted()) emit('cal');
  })().finally(() => { waking = null; }));
}
// the store says that something changed, here or elsewhere
let wakeTimer = 0;
export function changedOutside() { clearTimeout(wakeTimer); wakeTimer = setTimeout(() => (waking ? changedOutside() : wake()), 150); }

async function list() {
  const r = await ask('cal.list');
  if (!r.ok) return;
  calendars = r.calendars || []; listed = true;
  const c = G.relink(cfg(), calendars);
  notes.lost = cfg().to && c.lost.includes(cfg().to) ? cfg().to : '';
  if (c.changed && used()) { set().cal = c.cal; saveLib(); }
}

// ---- reading -----------------------------------------------------------------------------------------------------
const wide = () => ({ from: plus(todayIso(), -500), to: plus(todayIso(), 900) });          // under the four years that EventKit answers for
let run = 0;
async function read(fresh = false, w = wide()) {
  const ids = cfg().show.filter((id) => calendars.some((c) => c.id === id)), key = `${w.from} ${w.to}`;
  if (!granted() || !ids.length) { if (windows.length) { windows = []; emit('cal'); } return; }
  if (!fresh && asking.has(key)) return;
  asking.add(key);
  const mine = fresh ? ++run : run, r = await ask('cal.events', { ...w, ids });
  asking.delete(key);
  if (mine !== run) return;                              // a later question is on its way
  if (!r.ok) { log('calendar', r.error || ''); return; }
  windows = [...(fresh ? [] : windows.slice(-5)), { ...w, events: r.events || [] }];
  emit('cal');
}
// what is known now, at once; days that were never read are asked for and come later
export function outside(from, to) {
  if (!granted() || !cfg().show.length) return [];
  const w = windows.find((x) => x.from <= from && x.to >= to), W = wide();
  if (!w) read(false, from >= W.from && to <= W.to ? W : { from: plus(from, -30), to: plus(to, 200) });
  const events = w ? w.events : windows.flatMap((x) => x.events);
  return G.toItems(G.hideSent(events, G.links(S.lib)), calendars).filter((i) => i.date <= to && (i.end || i.date) >= from);
}

// ---- one event of somebody's calendar ---------------------------------------------------------------------------------
const no = (what, r) => toast(`${what}: ${r.error || 'the calendar did not take it'}`);
// a repeating event: this one, or this and the later ones. '' = neither
async function whichOnes(e, verb) {
  if (e.people && !(await confirmBox('other people take part in this', `${e.title || 'no title'}. They may be told that you ${verb} it.`, `${verb} it`))) return '';
  if (!e.repeats) return 'this';
  return (await panel(`${verb} which ones?`, (body, close, d) => {
    d.id = 'pl-cal-span';
    body.append(el('div.hint', { text: `${e.title || 'no title'} repeats.` }));
    d.append(el('div.btns', {}, el('button.btn', { id: 'cal-none', text: 'cancel', onclick: () => close('') }), el('span.gap'),
      el('button.btn', { id: 'cal-future', text: 'this and later ones', onclick: () => close('future') }), el('button.btn.main', { id: 'cal-this', text: 'only this one', onclick: () => close('this') })));
    setTimeout(() => d.querySelector('#cal-this').focus(), 0);
  })) || '';
}
const refOf = (e) => ({ id: e.id, ext: e.ext, calendarId: e.calendarId, was: e.date });
const TIMES = ['date', 'end', 'time', 'endTime', 'allDay'];
const readOnly = (i) => toast(`“${i.calendar}” can only be read`);

async function write(i, patch, span, said) {
  const e = i.outside, r = await ask('cal.save', { event: { ...refOf(e), ...patch }, span });
  if (!r.ok) { no('not saved', r); await read(true); return null; }
  await read(true);
  const back = Object.fromEntries(Object.keys(patch).map((k) => [k, e[k]]));
  hook.undo(said, async () => { const b = await ask('cal.save', { event: { ...refOf(r.event), id: r.id, ext: r.ext, ...back }, span }); if (!b.ok) no('not undone', b); await read(true); });
  hook.reveal({ key: G.itemKey(r.event), date: r.event.date });
  return r;
}

export async function move(i, iso) {
  const e = i.outside;
  if (!iso || iso === i.date) return false;
  if (!i.writable) { readOnly(i); return false; }
  const span = await whichOnes(e, 'move');
  if (!span) return false;
  return !!(await write(i, G.shift(e, iso), span, `moved: ${i.title}, ${hook.long(iso)}`));
}

export async function remove(i) {
  const e = i.outside;
  if (!i.writable) { readOnly(i); return false; }
  let span = 'this';
  if (e.repeats) { span = await whichOnes(e, 'delete'); if (!span) return false; }
  if (!(await confirmBox('delete this from the calendar?', `${i.title}, ${hook.long(i.date)}, in “${i.calendar}”${span === 'future' ? '. The later ones go too' : ''}${e.people ? '. Other people take part and may be told' : ''}`, 'delete'))) return false;
  const r = await ask('cal.remove', { id: e.id, ext: e.ext, calendarId: e.calendarId, date: e.date, span });
  if (!r.ok) { no('not deleted', r); await read(true); return false; }
  await read(true);
  hook.undo(`deleted from “${i.calendar}”: ${i.title}`, async () => {
    const b = await ask('cal.restore', { undo: r.undo });
    if (!b.ok) no('not brought back', b);
    await read(true);
    if (b.ok) hook.reveal({ key: G.itemKey(b.event), date: b.event.date });
  });
  return true;
}

// a new one, straight into a calendar: nothing of it stays in the library
export async function create(fields, calendarId) {
  const w = G.whenOf(fields);
  if (w.error) { toast(w.error[1]); return null; }
  const r = await ask('cal.save', { event: { calendarId, ...w, title: fields.title, place: [fields.place, fields.city].filter(Boolean).join(', '), url: fields.url || '', note: fields.note || '', repeat: fields.repeat || '' }, span: 'future' });
  if (!r.ok) { no('not made', r); return null; }
  const c = cfg();
  if (!c.show.includes(calendarId)) { c.show.push(calendarId); const at = calendars.find((x) => x.id === calendarId); if (at) c.names[calendarId] = { name: at.name, account: at.account }; put(c); }      // made and out of sight would look like a failure
  await read(true);
  hook.reveal({ key: G.itemKey(r.event), date: r.event.date });
  toast(`${fields.title}: in “${nameOf(calendarId)}”`);
  return r;
}

export async function edit(i) {
  const e = i.outside, can = i.writable, inp = {};
  const res = await panel(can ? 'calendar entry' : 'calendar entry, only to read', (body, close, d) => {
    d.id = 'pl-cal-edit';
    const field = (key, name, value, o = {}) => {
      const f = el(o.area ? 'textarea' : 'input', { type: o.area ? null : 'text', spellcheck: 'false', autocomplete: 'off', placeholder: can ? o.placeholder : null, readonly: can ? null : 'readonly', data: { key } });
      f.value = value || ''; inp[key] = f;
      const say = o.read && can ? el('i.lbl.sub') : null;
      const check = () => { if (!say) return; const t = f.value.trim(), r = t ? o.read(t) : ''; say.textContent = r ? (r === t ? '' : o.say ? o.say(r) : r) : t ? 'cannot read this' : ''; say.classList.toggle('bad', !!t && !r); };
      f.addEventListener('input', check); check();
      f.addEventListener('keydown', (x) => { if (can && x.key === 'Enter' && (!o.area || x.metaKey)) { x.preventDefault(); save(); } });
      return el('label.pl-f' + (o.cls ? '.' + o.cls : ''), {}, el('span.lbl', {}, name, say ? ' ' : null, say), f);
    };
    const day = { read: hook.readDate, say: hook.long }, hour = { read: hook.readTime };
    body.append(
      el('div.pl-calin', {}, el('span.lbl', { text: 'in' }), el('b', { text: i.calendar }), i.account && i.account !== i.calendar ? el('span', { text: i.account }) : null, e.repeats ? el('span', { text: 'repeats' }) : null, e.people ? el('span', { text: 'with other people' }) : null),
      el('div.pl-form', {},
        field('title', 'what', e.title, { cls: 'title' }),
        field('date', 'date', e.date, day), field('end', 'last day', e.end > e.date ? e.end : '', { ...day, placeholder: 'if it takes longer' }),
        field('time', 'from', e.time, { ...hour, placeholder: 'empty: the whole day' }), field('endTime', 'until', e.endTime, { ...hour, placeholder: 'an hour later' }),
        field('place', 'place', e.place, { cls: 'wide' }), field('url', 'link', e.url, { cls: 'wide' }), field('note', 'note', e.note, { area: true, cls: 'wide' })));
    const save = () => {
      const g = (k) => inp[k].value.trim(), rd = (k, f) => (g(k) ? f(g(k)) : '');
      const v = { date: rd('date', hook.readDate), end: rd('end', hook.readDate), time: rd('time', hook.readTime), endTime: rd('endTime', hook.readTime) };
      const bad = !g('title') ? ['title', 'it needs a name'] : ['date', 'end', 'time', 'endTime'].filter((k) => g(k) && !v[k]).map((k) => [k, 'cannot read this'])[0];
      const w = bad ? { error: bad } : G.whenOf(v);
      if (w.error) { toast(w.error[1]); inp[w.error[0]].focus(); return; }
      const patch = {};
      if (TIMES.some((k) => (k === 'allDay' ? !!e[k] !== w[k] : (e[k] || '') !== w[k]))) Object.assign(patch, w);
      let url = g('url'); if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
      for (const [k, x] of [['title', g('title')], ['place', g('place')], ['url', url], ['note', inp.note.value]]) if (x !== (e[k] || '')) patch[k] = x;
      close(patch);
    };
    const btn = (id, text, fn, main) => el('button.btn' + (main ? '.main' : ''), { id, text, type: 'button', onclick: fn });
    d.append(el('div.btns', {}, can ? btn('cal-del', 'delete', () => close('delete')) : null, /^https?:/i.test(e.url || '') ? btn('cal-open', 'open link', () => call('sys.open', { url: e.url }).catch(() => {})) : null, el('span.gap'),
      btn('cal-cancel', can ? 'cancel' : 'close', () => close(null), !can), can ? btn('dlg-ok', 'save', save, true) : null));
    setTimeout(() => { inp.title.focus(); if (can) inp.title.select(); }, 0);
  }, { wide: true });
  if (res === 'delete') return remove(i);
  if (!res || !Object.keys(res).length) return null;
  const span = await whichOnes(e, 'change');
  return span ? write(i, res, span, `changed: ${res.title || i.title}`) : null;
}

// ---- sending ---------------------------------------------------------------------------------------------------------
let timer = 0, busy = null, again = false;
const soon = (wait = 1500) => { clearTimeout(timer); if (G.sending(cfg()) && granted()) timer = setTimeout(sync, wait); };
export function sync() {
  if (busy) { again = true; return busy; }
  busy = (async () => {
    let n = 0;
    do { again = false; await round(); } while (again && ++n < 5);
  })().catch((e) => log('ERROR sending', String((e && e.stack) || e))).finally(() => { busy = null; emit('cal'); });
  return busy;
}

// the days around, to look for something of ours that lost its number
async function search(dates, ids) {
  const l = dates.filter(Boolean).sort();
  if (!l.length || !ids.length) return [];
  const from = plus(l[0], -370), r = await ask('cal.events', { from, to: plus(l[l.length - 1], 370) < plus(from, 1400) ? plus(l[l.length - 1], 370) : plus(from, 1400), ids });
  return r.ok ? r.events || [] : null;
}

async function round() {
  const c = cfg();
  notes = { ask: [], gone: [], orphan: [], failed: [], lost: notes.lost };
  if (!granted() || !listed || !G.sending(c)) return;
  if (!calendars.some((x) => x.id === c.to && x.writable)) { notes.lost = c.to; return; }
  notes.lost = '';
  const here = (l) => calendars.some((x) => x.id === l.calendarId);
  const mine = () => G.outgoing(S.lib, S.notes).filter((w) => c.send[w.group] && (!w.link || here(w.link)));      // an account that is switched off has deleted nothing
  const asked = mine().filter((w) => w.link && !w.link.gone), r = await ask('cal.find', { items: asked.map((w) => ({ id: w.link.id, ext: w.link.ext, calendarId: w.link.calendarId })) });
  if (!r.ok) return;
  const found = new Map(asked.map((w, k) => [w.slot, (r.items || [])[k] || null]));
  // what is missing, and what is about to be made, may be there under another number: our mark in the note tells
  const wants = mine(), missing = wants.filter((w) => (w.link ? !w.link.gone && !found.get(w.slot) : G.decide(w, null).act === 'create'));
  if (missing.length) {
    const there = await search(missing.flatMap((w) => [w.event.date, w.link && w.link.was && w.link.was.date]), calendars.filter((x) => x.writable).map((x) => x.id));
    if (!there) return;                                 // not being able to look is not the same as not being there
    for (const w of missing) {
      const e = there.find((x) => G.marked(x, w.slot));
      if (!e) continue;
      const f = await ask('cal.find', { items: [{ id: e.id, ext: e.ext, calendarId: e.calendarId }] }), at = (f.items || [])[0] || e;
      found.set(w.slot, at);
      if (!w.link) { G.setLink(S.lib, w.slot, { ...G.linkFor(w.event, { id: at.id, ext: at.ext, event: at }, at.calendarId), sent: {} }); saveLib(); }
    }
  }
  let pulled = false;
  for (const { slot } of wants) {
    const w = mine().find((x) => x.slot === slot);       // as it is now: somebody may have typed in the meantime
    if (!w || (w.link && !w.link.gone && !found.has(slot))) { if (w) again = true; continue; }
    const at = w.link ? found.get(slot) || null : null, d = G.decide(w, at), home = w.link ? w.link.calendarId : c.to;
    const keep = (saved, cal = home) => { const l = G.linkFor(w.event, saved, cal), ok = G.setLink(S.lib, slot, l); if (ok) saveLib(); return ok; };
    if (d.act === 'create') {
      const s = await ask('cal.save', { event: { ...w.event, calendarId: c.to }, span: 'future' });
      if (!s.ok) { notes.failed.push({ slot, name: w.name, error: s.error }); continue; }
      if (!keep(s)) await ask('cal.remove', { id: s.id, ext: s.ext, calendarId: c.to, span: 'future' });       // ours was deleted while it was on its way
    } else if (d.act === 'update') {
      const s = await ask('cal.save', { event: { id: at.id, ext: at.ext, calendarId: at.calendarId, ...d.patch }, span: 'future' });
      if (s.ok) keep(s, at.calendarId); else notes.failed.push({ slot, name: w.name, error: s.error });
    } else if (d.act === 'pull') {
      if (!G.takeDate(S.lib, slot, at)) continue;
      const now = mine().find((x) => x.slot === slot);
      G.setLink(S.lib, slot, { ...G.linkFor(now ? now.event : w.event, { id: at.id, ext: at.ext, event: at }, at.calendarId), sent: { ...(now || w).event, ...Object.fromEntries(Object.keys(d.patch || {}).map((k) => [k, (w.link.sent || {})[k]])) } });
      if (d.patch) again = true;
      pulled = true;
      toast(`${w.name}: now ${G.say(at)}, as in “${nameOf(at.calendarId)}”`);
    } else if (d.act === 'ask') notes.ask.push({ slot, name: w.name, event: w.event, there: at });
    else if (d.act === 'gone') notes.gone.push({ slot, name: w.name, calendarId: home });
    else if (d.settle && at) keep({ id: at.id, ext: at.ext, event: at }, at.calendarId);
  }
  notes.orphan = G.orphans(S.lib, G.outgoing(S.lib, S.notes)).filter((o) => here(o.link));
  if (pulled) { saveLib(); emit('lib'); }
}

// take the date of the calendar, or put ours there again
async function settle(n, theirs) {
  const w = G.outgoing(S.lib, S.notes).find((x) => x.slot === n.slot);
  if (!w || !w.link) return sync();
  const at = n.there;
  if (theirs) {
    if (!G.takeDate(S.lib, n.slot, at)) return sync();
    const now = G.outgoing(S.lib, S.notes).find((x) => x.slot === n.slot);
    G.setLink(S.lib, n.slot, G.linkFor((now || w).event, { id: at.id, ext: at.ext, event: at }, at.calendarId));
    saveLib(); emit('lib');
  } else {
    const s = await ask('cal.save', { event: { id: at.id, ext: at.ext, calendarId: at.calendarId, ...w.event }, span: 'future' });
    if (!s.ok) { no('not changed there', s); return sync(); }
    G.setLink(S.lib, n.slot, G.linkFor(w.event, s, at.calendarId)); saveLib();
  }
  return sync();
}
const sendAgain = (n) => { G.setLink(S.lib, n.slot, null); saveLib(); return sync(); };
const leaveIt = (n, how) => { const l = G.getLink(S.lib, n.slot); if (l) { G.setLink(S.lib, n.slot, { ...l, [how]: true }); saveLib(); } return sync(); };

// One of ours is being deleted and stands in a calendar too: it goes from there as well. Gives back how to undo that.
export const sentTo = (ev) => { const l = ev && ev.cal && !ev.cal.gone && (ev.cal.id || ev.cal.ext) ? ev.cal : null; return l ? nameOf(l.calendarId) : ''; };
export function removeSent(l, title) {
  const done = ask('cal.remove', { id: l.id, ext: l.ext, calendarId: l.calendarId, span: 'future' });
  done.then((r) => { if (!r.ok && r.code !== 'gone') no(`${title} is still in “${nameOf(l.calendarId)}”`, r); });
  return async () => {
    const r = await done;
    if (!r.ok) return l;                                // it never went, or it was not there
    const b = await ask('cal.restore', { undo: r.undo });
    if (!b.ok) { no('not brought back in the calendar', b); return null; }
    return { ...l, id: b.id, ext: b.ext };
  };
}

// everything that was ever sent leaves the calendars again, after it was shown
export async function takeBack(only = null) {
  const l = (only || G.links(S.lib)).filter((x) => !x.link.gone);
  if (!l.length) { toast('nothing was sent'); return false; }
  const yes = await panel('take back what was sent', (body, close, d) => {
    d.id = 'pl-cal-back';
    body.append(el('div.hint', { text: `${some(l.length, 'entry', 'entries')} that this app made ${l.length === 1 ? 'goes' : 'go'} from the calendar. Your planner keeps everything.${only ? '' : ' Sending is turned off.'}` }),
      el('div.pl-back', {}, l.map((x) => el('div.row', { data: { slot: x.slot } }, el('span', { text: (x.link.sent && x.link.sent.title) || x.name }), el('span.v', { text: `${x.link.was ? G.say(x.link.was) : ''}  ${nameOf(x.link.calendarId)}` })))));
    d.append(el('div.btns', {}, el('span.gap'), el('button.btn', { id: 'cal-cancel', text: 'cancel', onclick: () => close(false) }), el('button.btn.main', { id: 'dlg-ok', text: `take back ${l.length}`, onclick: () => close(true) })));
  }, { wide: true });
  if (!yes) return false;
  if (busy) await busy;
  const before = cfg().send, gone = [];
  let bad = '';
  if (!only) { const c = cfg(); c.send = { ...c.send, deadlines: false, steps: false, events: false }; put(c); }
  for (const { slot } of l) {
    const x = G.getLink(S.lib, slot);
    if (!x) continue;
    const r = await ask('cal.remove', { id: x.id, ext: x.ext, calendarId: x.calendarId, span: 'future' });
    if (r.ok || r.code === 'gone') { G.setLink(S.lib, slot, null); if (r.ok) gone.push({ slot, link: x, undo: r.undo }); } else bad = r.error || 'failed';
  }
  saveLib();
  await read(true); await sync();
  if (bad) toast(`some are still there: ${bad}`);
  if (gone.length) hook.undo(`taken back: ${some(gone.length, 'entry', 'entries')}`, async () => {
    let lost = 0;
    for (const x of gone) { const b = await ask('cal.restore', { undo: x.undo }); if (b.ok) G.setLink(S.lib, x.slot, { ...x.link, id: b.id, ext: b.ext }); else lost++; }
    const c = cfg(); c.send = before; put(c);
    if (lost) toast(`${some(lost, 'entry', 'entries')} could not be brought back`);
    await sync();
  });
  return !bad;
}

// ---- what the planner has to say about it ----------------------------------------------------------------------------
export function notices() {
  const box = [], add = (id, slot, words, ...btns) => box.push(el('div.pl-cnote', { data: { cal: id, slot } }, el('span', { text: words }), el('span.pl-cbtns', {}, btns.map(([t, fn, bid]) => el('button.mini', { text: t, data: { act: bid || t, fk: `cn:${slot}:${t}` }, onclick: (e) => { e.stopPropagation(); for (const b of e.currentTarget.parentNode.children) b.disabled = true; fn(); } })))));
  if (used() && permission && !granted()) add('permission', '', 'the calendar cannot be read: macOS does not allow it any more', ['open settings', () => call('cal.settings', { what: 'privacy' }), 'settings']);
  if (!granted()) return box.length ? section(box) : null;
  if (notes.lost) add('lost', '', `“${nameOf(notes.lost)}” is not on this Mac or cannot be written to: nothing is sent`, ['setup', () => setPage('setup')]);
  for (const n of notes.ask) add('ask', n.slot, `${n.name}: ${G.say(n.there)} in “${nameOf(n.there.calendarId)}”, ${G.say(n.event)} here`, ['take that date', () => settle(n, true), 'theirs'], ['keep mine', () => settle(n, false), 'mine']);
  for (const n of notes.gone) add('gone', n.slot, `${n.name} was deleted in “${nameOf(n.calendarId)}”. It is still here.`, ['send it again', () => sendAgain(n), 'again'], ['leave it', () => leaveIt(n, 'gone'), 'leave']);
  if (notes.orphan.length) { const l = notes.orphan; add('orphan', '', l.length === 1 ? `${l[0].name} is not in the planner any more, but still in “${nameOf(l[0].link.calendarId)}”` : `${l.length} entries are not in the planner any more, but still in the calendar`, ['take back', () => takeBack(l).then((y) => { if (!y) emit('cal'); }), 'back'], ['leave', () => { for (const o of l) { G.setLink(S.lib, o.slot, { ...o.link, left: true }); } saveLib(); sync(); }]); }
  if (notes.failed.length) add('failed', '', `${notes.failed.length === 1 ? notes.failed[0].name + ' was' : notes.failed.length + ' entries were'} not sent: ${notes.failed[0].error || 'the calendar did not take it'}`, ['try again', () => sync(), 'retry']);
  return box.length ? section(box) : null;
}
const section = (rows) => el('section', { id: 'pl-cal' }, el('div.lbl', { text: 'calendar' }), rows);

// ---- setup -----------------------------------------------------------------------------------------------------------
export async function connect() {
  const r = await ask('cal.ask');
  permission = r.permission || 'unknown';
  if (granted()) { await list(); await read(true); toast(calendars.length ? `${some(calendars.length, 'calendar')} found: tick the ones to show` : 'connected, but there is no calendar on this Mac'); }
  else toast('macOS did not allow it');
  emit('cal');
  return permission;
}
export function show(id, yes) {
  const c = cfg(), k = calendars.find((x) => x.id === id);
  c.show = yes ? [...new Set([...c.show, id])] : c.show.filter((x) => x !== id);
  if (yes && k) c.names[id] = { name: k.name, account: k.account };
  put(c);
}
export function sendTo(id) {
  const c = cfg(), k = calendars.find((x) => x.id === id);
  c.to = id;
  if (k) c.names[id] = { name: k.name, account: k.account }; else c.send = { ...c.send, deadlines: false, steps: false, events: false };
  put(c);
}
const WHAT = { deadlines: 'deadlines, opening days and answers', steps: 'the steps towards a deadline', events: 'your own entries and accepted stays' };
export async function send(what, yes) {
  const c = cfg();
  if (yes && !c.to) { toast('pick a calendar to send to first'); return false; }
  if (yes) {
    const n = G.outgoing(S.lib, S.notes).filter((w) => w.group === what && G.decide(w, null).act === 'create').length;
    if (!(await confirmBox(`send ${what}?`, `${n ? some(n, 'entry', 'entries') + ' now, and later ones as they come,' : 'What comes later'} will be written to “${nameOf(c.to)}”: ${WHAT[what]}. Everybody who sees that calendar sees them.`, 'send'))) return false;
  }
  const now = cfg();
  now.send = { ...now.send, [what]: !!yes };
  put(now);
  if (!yes) toast('what was sent stays there; take it back below');
  return true;
}

// the rows of the setup page
export function setupRows(c) {
  const o = cfg(), n = G.links(S.lib).filter((x) => !x.link.gone).length;
  const hint = (id, text) => c.append(el('div.hint', { id, text }));
  c.append(el('div.head', { text: 'Calendar' }));
  if (!granted()) {
    c.append(row('Google calendar', { denied: 'not allowed', writeonly: 'may only write' }[permission] || 'connect', () => (permission === 'denied' || permission === 'writeonly' ? call('cal.settings', { what: 'privacy' }) : connect()), { id: 'cal-connect', title: 'reads the calendars that this Mac knows; macOS asks you once' }));
    if (permission === 'denied' || permission === 'writeonly') hint('cal-denied', 'macOS does not let Flugschreiber read the calendar. System Settings, Privacy & Security, Calendars: give Flugschreiber full access. A click above opens it.');
    else hint('cal-how', 'Shows your Google calendar in the planner, through the account in System Settings, Internet Accounts. iCloud works too. macOS asks for permission once.');
    return;
  }
  c.append(row('Google calendar', calendars.some((x) => x.google) ? 'connected' : 'connected, no google yet', () => wake(), { id: 'cal-connect', title: 'look again' }));
  if (!calendars.some((x) => x.google)) hint('cal-nogoogle', 'No Google calendar is on this Mac yet. Add the account in System Settings, Internet Accounts, and turn Calendars on for it. It appears here by itself.');
  c.append(row('Add an account', 'system settings', () => call('cal.settings', { what: 'accounts' }), { id: 'cal-accounts' }));
  for (const k of calendars) {
    const is = o.show.includes(k.id);
    c.append(row(k.name, is ? 'shown' : 'hidden', () => show(k.id, !is), { data: { calendar: k.id }, title: [k.account, k.writable ? '' : 'can only be read'].filter(Boolean).join(', ') }));
  }
  for (const id of o.show) if (!calendars.some((x) => x.id === id)) c.append(row(nameOf(id), 'not on this Mac', () => show(id, false), { data: { calendar: id }, title: 'click takes it off the list' }));
  const to = row('Send to', o.to ? nameOf(o.to) : 'nowhere', () => menu([{ label: 'nowhere', fn: () => sendTo('') }, { sep: true }, ...writable().map((k) => ({ label: k.name, hint: k.account, fn: () => sendTo(k.id) }))], to), { id: 'cal-to', title: 'the calendar that deadlines and entries are written to' });
  c.append(to);
  for (const w of ['deadlines', 'steps', 'events']) c.append(row(`Send ${w}`, o.send[w] ? 'on' : 'off', () => send(w, !o.send[w]), { id: 'cal-send-' + w, title: WHAT[w] }));
  if (n) c.append(row('Take back what was sent', some(n, 'entry', 'entries'), () => takeBack(), { id: 'cal-back' }));
}

// for the tests: until nothing is on its way any more
export async function settled() { for (let k = 0; k < 40 && (waking || busy); k++) await Promise.all([waking, busy]); }
export const state = () => ({ permission, calendars, notes, windows: windows.length, layer: layerOpen() });
