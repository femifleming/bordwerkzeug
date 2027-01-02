// The planner: what is next, how long is left, what to do today, who still has to answer, and what collides.
// Left: the next deadline as one huge figure, the steps towards it, and short lists. Right: the same days three
// times over, as a timeline, a month or an agenda, and the sky over them (ui/sky.js). Everything is computed in core/plan.js; this file only draws it.
import { rx } from '../core/rx.js';
import { S, on, emit, call, log, set, saveLib, saveUi, notebook } from './state.js';
import { el, $, clear, scramble, toast, svg, crosshair, grow, rise, pop, blockwipe, countTo, motion } from './fx.js';
import { panel, menu, layerOpen, confirmBox } from './dialogs.js';
import { setPage } from './shell.js';
import { apps, openDossier, openRequirement } from './apps.js';
import { uid, todayIso, parseDate, statusOf } from '../core/model.js';
import * as P from '../core/plan.js';
import * as Sky from './sky.js';
import * as Gcal from './gcal.js';

// ---- days ------------------------------------------------------------------------------------------------------
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WD = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const ISO = /^\d{4}-\d\d-\d\d$/;
const isIso = (s) => typeof s === 'string' && ISO.test(s);
const dayNo = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const plus = (iso, n) => isoOf(dayNo(iso) + n);
const wdOf = (n) => (n + 4) % 7;                       // 0 = sunday; 1 jan 1970 was a thursday
const mondayOf = (n) => n - ((wdOf(n) + 6) % 7);
const today = () => todayIso();
const until = (iso) => dayNo(iso) - dayNo(today());
const dm = (iso) => (isIso(iso) ? `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]}` + (iso.slice(0, 4) !== today().slice(0, 4) && Math.abs(until(iso)) > 300 ? ` ${iso.slice(0, 4)}` : '') : '');
const long = (iso) => `${WD[wdOf(dayNo(iso))]} ${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const left = (iso) => { const n = until(iso); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} d ago` : `${n} d`; };
const lc = (s) => String(s || '').toLowerCase();

export const KINDS = ['event', 'show', 'workshop', 'talk', 'exhibition', 'residency', 'travel', 'task', 'reminder'];
const KIND_NAMES = { deadline: 'deadline', opens: 'opens', notify: 'answer due', stay: 'stay', step: 'step' };
const kindName = (k) => KIND_NAMES[k] || k || 'event';
const VIEWS = ['timeline', 'month', 'agenda', 'sky'];
const LANES = [['applications', 'applications'], ['stays', 'stays and travel'], ['shows', 'shows, workshops, talks'], ['own', 'your own'], ['cal', 'calendar']];
const laneOf = (k) => (['stay', 'residency', 'exhibition', 'travel'].includes(k) ? 'stays' : ['show', 'workshop', 'talk'].includes(k) ? 'shows' : 'own');
// days per module of 102 px, from half a day to eight weeks
const ZOOM = [[0.5, 'half a day'], [1, '1 day'], [3.5, 'half a week'], [7, '1 week'], [14, '2 weeks'], [28, '4 weeks'], [56, '8 weeks']];
const MOD = 102;

// ---- the data --------------------------------------------------------------------------------------------------
const events = () => { S.lib.calendar ||= { events: [] }; if (!Array.isArray(S.lib.calendar.events)) S.lib.calendar.events = []; return S.lib.calendar.events; };
const eventBy = (id) => events().find((e) => e && e.id === id) || null;
const changed = () => { saveLib(); emit('lib'); };
const safe = (fn, or) => { try { return fn() ?? or; } catch (e) { log('ERROR planner', String((e && e.stack) || e)); return or; } };
const itemsIn = (from, to) => safe(() => P.items(S.lib, S.notes, from, to), []).filter((i) => i && isIso(i.date));
// the same with what stands in the ticked calendars of the Mac; for looking at, never for the planner's own lists and files
const cals = (from, to) => safe(() => Gcal.outside(from, to), []);
const TOP = { deadline: 0, calendar: 1 };
function shown(from, to) {
  const own = itemsIn(from, to), other = cals(from, to);
  return other.length ? [...own, ...other].sort((x, y) => x.date.localeCompare(y.date) || (TOP[x.kind] ?? 1) - (TOP[y.kind] ?? 1) || (x.time || '99').localeCompare(y.time || '99')) : own;
}
const spanEnd = (i) => (isIso(i.end) && i.end > i.date ? i.end : i.date);
const endTime = (i) => (i.time && ((i.outside || (i.source === 'event' && eventBy(i.eventId || i.id)) || {}).endTime)) || '';
const movable = (i) => (i.source === 'cal' ? i.writable : i.source === 'event' ? !!eventBy(i.eventId || i.id) : i.kind === 'step');
const stepId = (i) => i.stepId || i.id;

let ui = null;            // the fixed parts of the page
let intake = null;        // ui/intake.js, once it is there
let monthAt = '';         // YYYY-MM on show
let dayAt = '';           // the day with the keyboard in the month
let earlier = false;      // agenda: past days too
let tl = null;            // the timeline as last drawn
let tlAt = null;          // the day at the left edge, kept between draws
let lastDay = '';

export function init() {
  S.ui.planView = VIEWS.includes(S.ui.planView) ? S.ui.planView : 'timeline';
  if (!S.ui.planFine) { S.ui.planZoom += 2; S.ui.planFine = true; }       // the two closest steps came later
  if (!(S.ui.planZoom >= 0 && S.ui.planZoom < ZOOM.length)) S.ui.planZoom = 4;
  build();
  import('./intake.js').then((m) => { intake = m; }).catch(() => {});
  on('page', (p) => { if (p === 'planner') renderPlanner(true); });
  on('lib', () => { if (S.ui.page === 'planner') renderPlanner(); syncReminders(); });
  on('settings', () => { if (S.ui.page === 'planner') renderPlanner(); syncReminders(); });
  on('theme', () => { if (S.ui.page === 'planner' && ui) drawView(); });
  document.addEventListener('keydown', keys);
  // the calendars answer in their own time; a date that is being typed is not taken away for it
  let later = 0;
  const redraw = () => { clearTimeout(later); if (S.ui.page !== 'planner') return; if ($('.pl-dateedit') || $('.drag')) later = setTimeout(redraw, 400); else renderPlanner(); };
  on('cal', redraw);
  Gcal.plannerHook({ undo: offerUndo, reveal, readDate, readTime, long });
  Gcal.init();
  // a page left open over midnight has to count anew
  const wake = () => { if (lastDay && lastDay !== today()) { if (S.ui.page === 'planner') renderPlanner(); syncReminders(); } };
  addEventListener('focus', wake);
  setInterval(wake, 60000);
  let raf = 0;
  addEventListener('resize', () => { if (S.ui.page !== 'planner' || raf) return; raf = requestAnimationFrame(() => { raf = 0; drawView(); }); });
  call('remind.state').then((r) => { permission = (r && r.permission) || 'unknown'; drawRemind(); }).catch(() => {});
  syncReminders();
  if (S.ui.page === 'planner') renderPlanner(true);
}

function build() {
  const page = clear($('#page-planner'));
  const q = el('input', { id: 'pl-quick', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'add to the planner', placeholder: 'paste a link to an open call, or type: show at X, 14 mar, providence' });
  const echo = el('div', { id: 'pl-echo', 'aria-live': 'polite' });
  q.addEventListener('input', () => showEcho(q.value));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); takeQuick(); }
    else if (e.key === 'Escape') { e.preventDefault(); q.value = ''; showEcho(''); q.blur(); }
  });
  q.addEventListener('paste', (e) => {
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (isLink(text) || text.length > 240 || text.trim().split('\n').length > 2) { e.preventDefault(); toIntake(text); }
  });
  const tabs = el('div', { id: 'pl-tabs', role: 'tablist' }, VIEWS.map((v, i) => el('button.pl-tab', { text: v, role: 'tab', title: `${i + 1} or ${v[0]}`, data: { view: v }, onclick: () => showView(v) })));
  const tools = el('div', { id: 'pl-tools' });
  const view = el('div', { id: 'pl-view' });
  ui = { page, q, echo, tabs, tools, view, leftCol: el('div', { id: 'pl-lists' }), foot: el('div', { id: 'pl-foot' }), undo: el('div', { id: 'pl-undo', role: 'status' }) };
  page.append(
    el('div', { id: 'pl-top' }, el('label.lbl', { for: 'pl-quick', text: 'add' }), q, echo),
    el('div', { id: 'pl-cols' }, el('div', { id: 'pl-left' }, ui.leftCol, ui.foot), el('div', { id: 'pl-right' }, el('div', { id: 'pl-bar' }, tabs, tools), view)),
    ui.undo);
}

export function renderPlanner(flap = false) {
  if (!ui || !S.lib) return;
  lastDay = today();
  const at = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : '';
  drawLeft(flap);
  drawFoot(flap);
  drawView(flap);
  if (at && !layerOpen()) { const back = ui.page.querySelector(`[data-fk="${CSS.escape(at)}"]`); if (back) back.focus({ preventScroll: true }); }
}

export function showView(v) {
  if (!VIEWS.includes(v)) return;
  S.ui.planView = v; saveUi();
  drawView(true);
  blockwipe(ui.view);
}

// ---- one row, wherever it stands ---------------------------------------------------------------------------------
function open(i) {
  if (i.source === 'cal') return Gcal.edit(i);
  if (i.source === 'event') return editEvent(i.eventId || i.id);
  const nb = notebook(i.appId);
  if (!nb) return;
  const q = i.kind === 'step' && (nb.app.requirements || []).find((r) => r.id === stepId(i));
  if (q) openRequirement(nb, q); else openDossier(nb.id);
}

function tick(i, to = !i.done) {
  if (i.source === 'event') { const ev = eventBy(i.eventId || i.id); if (!ev) return; ev.done = to; changed(); return; }
  const nb = notebook(i.appId);
  if (!nb || i.kind !== 'step') return;
  const id = stepId(i), q = (nb.app.requirements || []).find((r) => r.id === id);
  if (q) q.done = to;
  else { nb.app.stepsDone = { ...(nb.app.stepsDone || {}), [id]: to }; if (!to) delete nb.app.stepsDone[id]; }
  changed();
  if (to && id === 'send' && ['idea', 'research', 'draft', 'review', 'ready'].includes(nb.app.status)) {
    confirmBox('sent?', `mark ${nb.name} as sent today, so it moves to the answers you wait for`, 'yes, sent').then((yes) => { if (yes) { nb.app.status = 'sent'; nb.app.submitted ||= today(); changed(); } });
  }
}

// a date moved by hand. An empty date gives a step back to the plan.
function moveTo(i, iso) {
  if (iso && !isIso(iso)) return false;
  if (i.source === 'cal') { if (!iso || iso === i.date) return false; Gcal.move(i, iso).then((ok) => { if (!ok) renderPlanner(); }); return true; }
  if (i.source === 'event') {
    const ev = eventBy(i.eventId || i.id);
    if (!ev || !iso) return false;
    const by = dayNo(iso) - dayNo(i.date);
    if (!by) return false;
    ev.date = plus(ev.date, by);
    if (isIso(ev.end)) ev.end = plus(ev.end, by);
  } else if (i.kind === 'step') {
    const nb = notebook(i.appId);
    if (!nb) return false;
    nb.app.steps = { ...(nb.app.steps || {}) };
    if (iso) nb.app.steps[stepId(i)] = iso; else delete nb.app.steps[stepId(i)];
  } else { toast('this date belongs to the call: change it in the dossier'); return false; }
  changed();
  toast(iso ? `${i.title}: ${long(iso)}` : `${i.title}: back to the planned date`);
  return true;
}

function editDate(i, node) {
  if (!movable(i)) return moveTo(i, i.date);
  const inp = el('input.pl-dateedit', { type: 'text', value: dm(i.date), spellcheck: 'false', 'aria-label': 'new date', title: 'a date, +3, fri' + (i.kind === 'step' ? '; empty: back to the plan' : '') });
  let over = false;
  const end = (take) => {
    if (over) return; over = true;
    const v = inp.value.trim();
    if (take && v !== dm(i.date)) {
      const iso = v ? readDate(v) : '';
      if ((iso || (!v && i.kind === 'step')) && moveTo(i, iso)) return;
      if (v && !iso) toast('cannot read that date');
    }
    inp.replaceWith(node);
  };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') end(true); else if (e.key === 'Escape') { e.preventDefault(); end(false); } });
  inp.addEventListener('blur', () => end(true));
  inp.addEventListener('click', (e) => e.stopPropagation());
  node.replaceWith(inp);
  inp.focus(); inp.select();
}

function rowMenu(i, at) {
  if (i.source === 'cal') return kmenu([
    { label: i.writable ? 'edit' : 'look', fn: () => open(i) },
    i.writable ? { label: 'a day later', hint: '⌥→', fn: () => moveTo(i, plus(i.date, 1)) } : null,
    i.writable ? { label: 'a week later', fn: () => moveTo(i, plus(i.date, 7)) } : null,
    i.writable ? { sep: true } : null,
    i.writable ? { label: `delete from “${i.calendar}”`, fn: () => Gcal.remove(i) } : null,
  ], at);
  kmenu([
    { label: i.source === 'event' ? 'edit' : i.kind === 'step' ? 'open' : 'open the dossier', fn: () => open(i) },
    i.source === 'event' || i.kind === 'step' ? { label: i.done ? 'not done' : 'done', fn: () => tick(i) } : null,
    movable(i) ? { label: 'a day later', hint: '⌥→', fn: () => moveTo(i, plus(i.date, 1)) } : null,
    movable(i) ? { label: 'a week later', fn: () => moveTo(i, plus(i.date, 7)) } : null,
    i.kind === 'step' && i.moved ? { label: 'back to the planned date', fn: () => moveTo(i, '') } : null,
    { label: 'calendar file (.ics)', fn: () => sendIcs([i], i.title) },
    i.source === 'event' ? { sep: true } : null,
    i.source === 'event' ? { label: 'delete', fn: () => removeEvent(i.eventId || i.id) } : null,
  ], at);
}

// a menu that answers the keyboard as well
function kmenu(list, at) {
  const m = menu(list, at);
  const rows = [...m.querySelectorAll('.row')];
  rows.forEach((r) => { r.tabIndex = 0; });
  m.addEventListener('keydown', (e) => {
    const k = rows.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); rows[(k + 1) % rows.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); rows[(k - 1 + rows.length) % rows.length].focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (k >= 0) rows[k].click(); }
    e.stopPropagation();
  });
  if (rows[0]) rows[0].focus({ preventScroll: true });
  return m;
}

// what every drawn item has in common: a name for the tests, the mouse and the keys
let quiet = 0;                            // the click that ends a drag is not a click
function wire(node, i, section) {
  node.tabIndex = 0;
  Object.assign(node.dataset, { key: i.key, kind: i.kind, fk: `${section}:${i.key}` });
  if (i.eventId) node.dataset.event = i.eventId;
  if (i.appId) node.dataset.app = i.appId;
  if (i.kind === 'step') node.dataset.step = stepId(i);
  node.setAttribute('role', 'button');
  if (i.source === 'cal') { node.dataset.calendar = i.outside.calendarId; node.classList.toggle('read', !i.writable); }
  node.setAttribute('aria-label', `${i.source === 'cal' ? i.calendar : kindName(i.kind)}: ${i.title}, ${long(i.date)}${i.done ? ', done' : i.late ? ', late' : ''}`);
  node.classList.toggle('done', !!i.done);
  node.classList.toggle('late', !!i.late && !i.done);
  node.addEventListener('click', (e) => { e.stopPropagation(); if (performance.now() < quiet) return; open(i); });
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); rowMenu(i, { x: e.clientX, y: e.clientY }); });
  node.addEventListener('keydown', (e) => {
    if (e.target !== node) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) rowMenu(i, node); else open(i); }
    else if (e.key === ' ' && (i.source === 'event' || i.kind === 'step')) { e.preventDefault(); tick(i); }
    else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && movable(i)) { e.preventDefault(); e.stopPropagation(); moveTo(i, plus(i.date, e.key === 'ArrowLeft' ? -1 : 1)); }
    else if (e.key === 'Backspace' && i.source === 'event') { e.preventDefault(); removeEvent(i.eventId || i.id); }
    else if (e.key === 'Backspace' && i.source === 'cal' && i.writable) { e.preventDefault(); Gcal.remove(i); }
  });
  return node;
}

function listRow(i, section, value) {
  const can = i.source === 'event' || i.kind === 'step';
  const box = el('i.pl-box', { role: 'checkbox', 'aria-checked': String(!!i.done), title: i.done ? 'not done after all' : 'done', onclick: (e) => { e.stopPropagation(); if (can) tick(i); else open(i); } });
  if (!can) box.classList.add('no');
  const d = el('span.d', { text: value || dm(i.date), title: movable(i) ? 'move it to another date' : long(i.date), onclick: (e) => { if (!movable(i)) return; e.stopPropagation(); editDate(i, d); } });
  if (i.moved) d.classList.add('moved');
  const sub = i.source === 'cal' ? i.place || i.calendar : i.kind === 'step' && section !== 'step' ? (notebook(i.appId) || {}).name : i.place || i.city || '';
  return wire(el('div.pl-row', { title: i.title }, box, el('span.t', {}, el('b', { text: i.title }), sub && !i.title.includes(sub) ? el('small', { text: sub }) : null), d), i, section);
}

// ---- left: the figure, the steps, the lists ------------------------------------------------------------------------
let allLate = false;
function drawLeft(flap) {
  const box = ui.leftCol, scroll = box.scrollTop;
  clear(box);
  const t = safe(() => P.today(S.lib, S.notes, today()), {}) || {};
  const ahead = itemsIn(today(), plus(today(), 730)).filter((i) => !i.done);
  const next = (t.next && isIso(t.next.date) ? t.next : null) || ahead.find((i) => i.kind === 'deadline') || ahead.find((i) => i.kind !== 'step') || null;
  if (next) box.append(...drawNext(next, flap));
  else box.append(el('div', { id: 'pl-none' }, el('div.lbl', { text: 'nothing ahead yet' }), el('p', { text: 'Paste the link of an open call in the line above, or type a show with its date, and it will count down here.' })));

  const word = safe(() => Gcal.notices(), null);
  if (word) box.append(word);

  // appointments stand under today and this week too; birthdays and holidays do not
  const T = today(), near = cals(T, plus(T, 7)).filter((i) => !i.quiet);
  const secs = [['late', 'late', t.late], ['now', 'today', [...(t.now || []), ...near.filter((i) => i.date <= T)]], ['week', 'this week', [...(t.week || []), ...near.filter((i) => i.date > T)].sort((x, y) => x.date.localeCompare(y.date))], ['wait', 'waiting to hear', t.waiting]];
  for (const [id, name, list] of secs) {
    const l = (list || []).filter((i) => i && isIso(i.date));
    if (!l.length && (id === 'late' || id === 'wait' || !next)) continue;
    const sec = el('section', { id: 'pl-' + id }, el('div.lbl', {}, name, el('i', { text: l.length ? ' ' + l.length : '' })));
    if (!l.length) sec.append(el('div.pl-nil', { text: id === 'now' ? 'nothing you have to do today' : 'a free week' }));
    // a long list of late things must not push today out of sight: the three newest, the older ones on request
    const old = id === 'late' && !allLate && l.length > 4 ? l.length - 3 : 0;
    for (const i of l.slice(old)) {
      sec.append(listRow(i, id, id === 'now' ? i.time || (i.source === 'cal' ? 'all day' : kindName(i.kind)) : id === 'week' ? WD[wdOf(dayNo(i.date))] + ' ' + dm(i.date) : id === 'wait' ? waitText(i) : left(i.date)));
    }
    if (old) sec.append(el('button.pl-more', { id: 'pl-older', text: `${old} older`, data: { fk: 'older' }, onclick: () => { allLate = true; drawLeft(); $('#pl-late .pl-row')?.focus(); } }));
    box.append(sec);
  }
  const clash = clashList();
  if (clash.length) {
    const sec = el('section', { id: 'pl-clash' }, el('div.lbl', {}, 'at the same time', el('i', { text: ' ' + clash.length })));
    for (const c of clash) {
      const go = () => { tlAt = dayNo(c.from) - ZOOM[S.ui.planZoom][0]; showView('timeline'); };
      sec.append(el('div.pl-row.late', { tabindex: 0, role: 'button', data: { fk: 'clash:' + c.a.key + c.b.key }, title: 'show it on the timeline', onclick: go, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } } },
        el('i.pl-x', { text: '×' }), el('span.t', {}, el('b', { text: c.a.title }), el('b', { text: c.b.title })), el('span.d', { text: c.from === c.to ? dm(c.from) : `${dm(c.from)} – ${dm(c.to)}` })));
    }
    // it stands after what has to be done today
    const first = $('#pl-week', box) || $('#pl-wait', box);
    if (first) box.insertBefore(sec, first); else box.append(sec);
  }
  const now = Sky.drawNow(openSky);
  if (now) box.append(now);
  box.scrollTop = scroll;
  if (flap) rise(box.querySelectorAll('.pl-row'));
}

const waitText = (i) => (i.kind === 'notify' && i.date >= today() ? 'by ' + dm(i.date) : i.kind === 'notify' ? `due ${dm(i.date)}` : `since ${dm(i.date)}`);

function drawNext(next, flap) {
  const n = Math.max(0, until(next.date));
  const nb = next.appId ? notebook(next.appId) : null;
  const zone = nb && nb.app ? nb.app.deadlineZone : '';
  // on the last day the hours count, but only where the clock of the call is ours
  let fig = n, unit = n === 1 ? 'day left' : 'days left';
  if (n === 0) {
    const now = new Date(), [h, m] = (next.time || '').split(':').map(Number);
    const hours = next.time && !zone ? Math.floor((h * 60 + m - now.getHours() * 60 - now.getMinutes()) / 60) : -1;
    if (hours > 0) { fig = hours; unit = hours === 1 ? 'hour left' : 'hours left'; } else unit = 'today';
  }
  const num = el('div.num', { id: 'pl-num', text: String(fig) });
  const steps = nb && next.kind === 'deadline' ? stepsOf(nb) : [];
  const done = steps.filter((s) => s.done).length;
  const card = wire(el('div.corner', { id: 'pl-next', class: 'corner' + (n <= 3 ? ' near' : '') },
    el('div.lbl', {}, 'next ' + kindName(next.kind), el('i', { text: nb ? ' ' + statusOf(nb.app.status).label : '' })),
    el('div.pl-fig', {}, num, el('span.lbl', { text: unit })),
    el('div.pl-name', { text: nb ? nb.name : next.title }),
    el('div.pl-when', { text: [long(next.date), next.time, zone, next.place].filter(Boolean).join('  ') })), next, 'next');
  const out = [card];
  if (steps.length) {
    const fill = el('i', { style: `width:${Math.round((done / steps.length) * 100)}%` });
    const sec = el('section', { id: 'pl-steps' }, el('div.lbl', {}, 'steps', el('i', { text: ` ${done} of ${steps.length}` })), el('span.bar3', {}, fill));
    for (const s of steps) sec.append(listRow(s, 'step'));
    out.push(sec);
    if (flap) grow(sec);
  }
  if (flap) countTo(num, fig, { from: Math.min(fig + 40, fig * 2 + 6), format: String });
  return out;
}

// the steps of one application, in the shape of items, so that one kind of row serves both
function stepsOf(nb) {
  return safe(() => P.steps(nb, S.notes, today()), []).filter((s) => s && isIso(s.date)).map((s) => ({
    key: `step:${nb.id}:${s.id}`, id: s.id, stepId: s.id, source: 'app', kind: 'step', step: s.kind, title: s.label, date: s.date, appId: nb.id,
    done: !!(s.done || (nb.app.stepsDone || {})[s.id]), moved: s.moved, late: !(s.done || (nb.app.stepsDone || {})[s.id]) && s.date < today(),
  }));
}

function clashList() {
  const by = new Map();
  const get = (x) => {
    if (x && typeof x === 'object') return { ...x, title: x.title || x.name || '' };
    if (!by.size) for (const i of itemsIn(plus(today(), -400), plus(today(), 900))) { by.set(i.key, i); if (!by.has(i.id)) by.set(i.id, i); }
    return by.get(x);
  };
  return safe(() => P.clashes(S.lib, today(), cals(plus(today(), -30), plus(today(), 900))), []).map((c) => ({ ...c, a: get(c.a), b: get(c.b) })).filter((c) => c.a && c.b && isIso(c.from) && isIso(c.to) && c.to >= today());
}

// ---- left, below: the year, the files, the reminders ------------------------------------------------------------------
let permission = 'unknown';
function drawFoot(flap) {
  const st = safe(() => P.stats(S.lib), {}) || {};
  const byMonth = Array.isArray(st.byMonth) ? st.byMonth : [];
  const top = Math.max(1, ...byMonth.map((n) => +n || 0)), m0 = +today().slice(5, 7) - 1;
  clear(ui.foot).append(
    el('div', { id: 'pl-year', title: 'applications sent, by month of their deadline' },
      el('div.lbl', {}, 'sent ', el('b', { text: st.sent || 0 }), el('i', { text: ' accepted ' }), el('b', { text: st.accepted || 0 }), el('i', { text: ' declined ' }), el('b', { text: st.declined || 0 }), el('i', { text: ' waiting ' }), el('b', { text: st.waiting || 0 })),
      el('div.pl-months', { 'aria-hidden': 'true' }, MON.map((m, k) => el('span' + (k === m0 ? '.now' : ''), {}, el('u', { style: `height:${Math.round(((+byMonth[k] || 0) / top) * 18)}px` }), el('em', { text: m[0] }))))),
    el('div', { id: 'pl-acts' },
      el('button.mini', { id: 'pl-ics', text: 'calendar file', title: 'everything ahead as one .ics file, for Calendar or a phone', onclick: () => sendIcs(null, 'planner') }),
      el('button.mini', { id: 'pl-shows', text: 'shows from a page', title: 'bring in the shows listed on a web page of yours', onclick: () => emit('command', 'shows') }),
      el('button.mini', { id: 'pl-cv', text: 'copy cv lines', title: 'past shows, workshops, talks and residencies, ready to paste', onclick: (e) => cvMenu(e.currentTarget) }),
      el('button.mini', { id: 'pl-remind', onclick: toggleRemind })));
  drawRemind();
  if (flap && motion()) for (const u of ui.foot.querySelectorAll('u')) u.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 400, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
}

function drawRemind() {
  const b = $('#pl-remind');
  if (!b) return;
  const wanted = set().reminders !== false;
  b.dataset.state = !wanted ? 'off' : permission === 'denied' ? 'refused' : 'on';
  b.textContent = { off: 'reminders off', refused: 'reminders refused', on: 'reminders on' }[b.dataset.state];
  b.title = { off: 'click to be reminded before deadlines and shows', refused: 'macOS holds them back: allow Flugschreiber in System Settings, Notifications. Click to try again.', on: 'macOS tells you before deadlines and shows. Click to turn it off.' }[b.dataset.state];
}

function toggleRemind() {
  if (set().reminders !== false && permission === 'denied') { toast('allow Flugschreiber in System Settings, Notifications'); lastSent = ''; syncReminders(0); return; }
  set().reminders = set().reminders === false;
  saveLib(); emit('settings', 'reminders');
}

let remindTimer = 0, lastSent = '';
export function syncReminders(wait = 1500) {
  clearTimeout(remindTimer);
  remindTimer = setTimeout(async () => {
    const list = set().reminders === false ? [] : safe(() => P.reminders(S.lib, S.notes, new Date()), []);
    const as = JSON.stringify(list);
    if (as === lastSent) return;
    try {
      const r = await call('remind.set', { items: list });
      lastSent = as;
      if (r && r.permission) permission = r.permission;
    } catch (e) { log('reminders', String(e)); }
    drawRemind();
  }, wait);
}

async function sendIcs(list, name) {
  const l = list || itemsIn(today(), plus(today(), 730)).filter((i) => !i.done);
  if (!l.length) return toast('nothing ahead to send');
  const text = safe(() => P.toIcs(l, new Date()), '');
  if (!text) return toast('could not make the calendar file');
  try {
    const r = await call('sys.saveText', { name: lc(name).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) + '.ics', text });
    if (r && r.ok) toast(`calendar file saved, ${l.length} ${l.length === 1 ? 'entry' : 'entries'}`);
  } catch (e) { log('ics', String(e)); toast('could not save the calendar file'); }
}

function cvMenu(at) {
  const years = safe(() => P.cvLines(S.lib), []).filter((y) => y && y.lines && y.lines.length);
  if (!years.length) return toast('nothing past to list yet');
  const copy = async (list) => { await call('sys.copy', { text: list.map((y) => `${y.year}\n${y.lines.join('\n')}`).join('\n\n') }); const n = list.reduce((a, y) => a + y.lines.length, 0); toast(`${n} ${n === 1 ? 'line' : 'lines'} copied`); };
  kmenu([{ label: 'all years', hint: String(years.reduce((a, y) => a + y.lines.length, 0)), fn: () => copy(years) }, { sep: true }, ...years.map((y) => ({ label: String(y.year), hint: String(y.lines.length), fn: () => copy([y]) }))], at);
}

// ---- right: the three views ----------------------------------------------------------------------------------------
function drawView(flap = false) {
  const v = S.ui.planView;
  for (const t of ui.tabs.children) { const is = t.dataset.view === v; t.classList.toggle('on', is); t.setAttribute('aria-selected', String(is)); }
  clear(ui.tools);
  ui.view.className = 'v-' + v;
  if (v !== 'timeline') tl = null;
  if (v === 'timeline') drawTimeline(flap); else if (v === 'month') drawMonth(flap); else if (v === 'sky') drawSky(flap); else drawAgenda(flap);
}
// the planets: which of them run backwards, and what of yours falls into it
const openSky = (planet) => { S.ui.skyPlanet = planet; showView('sky'); };
function drawSky(flap) {
  const go = (by) => () => { Sky.step(by); drawView(true); };
  if (Sky.skyOn()) ui.tools.append(tool('←', 'a year back', go(-1), 'pl-prev'), tool('today', 'the year from this month (0)', go(0), 'pl-today'), tool('→', 'a year on', go(1), 'pl-next-year'));
  Sky.drawSky(ui.view, { items: itemsIn, open, redraw: () => { saveUi(); drawView(); }, change: (key, v) => { set()[key] = v; saveLib(); emit('settings', key); } }, flap);
}
const tool = (text, title, fn, id) => el('button.mini', { text, title, onclick: fn, id });

// ---- timeline: a score with today as the playhead ----
function rangeOf() {
  const t = dayNo(today());
  let a = t - 60, b = t + 400;
  const see = (iso) => { if (isIso(iso)) { const n = dayNo(iso); if (n < a) a = n - 14; if (n > b) b = n + 30; } };
  for (const e of events()) { see(e && e.date); see(e && e.end); }
  for (const nb of S.lib.notebooks) if (nb.kind === 'application' && nb.app) { see(nb.app.deadline); see(nb.app.starts); see(nb.app.ends); }
  return [mondayOf(Math.max(a, t - 400)), Math.min(b, t + 900)];
}

function drawTimeline(flap) {
  const [per, perName] = ZOOM[S.ui.planZoom], ppd = MOD / per;
  const [d0, d1] = rangeOf(), W = Math.ceil((d1 - d0) * ppd), T = dayNo(today());
  const X = (n) => Math.round((n - d0) * ppd);
  const days = ppd >= 20, hours = ppd >= 100, clock = (s) => (hours && /^\d\d:\d\d/.test(s || '') ? (+s.slice(0, 2) + s.slice(3, 5) / 60) / 24 : 0);   // what there is room to show
  const all = shown(isoOf(d0), isoOf(d1));
  if (tlAt === null) tlAt = T - per;
  ui.tools.append(
    tool('today', 'back to today (0)', () => goTimeline(T - per), 'pl-today'),
    tool('−', 'wider (-)', () => zoom(1), 'pl-zoomout'), el('span.pl-scale.lbl', { text: perName }), tool('+', 'closer (+)', () => zoom(-1), 'pl-zoomin'));

  const host = clear(ui.view);
  const H0 = 38, ROW = 24, AROW = 36;
  const scroller = el('div', { id: 'pl-tl', tabindex: -1 });
  const sheet = el('div.pl-sheet', { style: `width:${W}px` });
  // the head: months, a tick for every day (or week), the date at every module
  const head = el('div.pl-head');
  let ticks = '', months = '', lines = '';
  for (let n = d0; n <= d1; n++) {
    const iso = isoOf(n), x = X(n) + 0.5, monday = wdOf(n) === 1;
    if (days) lines += `M${x} ${H0}V9999`;
    if (iso.endsWith('-01')) months += `M${x} 0V9999`;
    if (ppd >= 3) ticks += `M${x} ${H0}v${monday ? -9 : -4}`; else if (monday) ticks += `M${x} ${H0}v-6`;
  }
  for (let n = d0; n <= d1;) {
    const iso = isoOf(n), y = +iso.slice(0, 4), m = +iso.slice(5, 7), next = dayNo(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`);
    const w = (Math.min(next, d1) - n) * ppd;
    head.append(el('div.pl-mon', { style: `left:${X(n)}px;width:${Math.round(w)}px` }, el('b.lbl', {}, MON[m - 1], m === 1 || n === d0 ? el('i', { text: ' ' + y }) : null)));
    n = next;
  }
  const stepD = days ? 1 : Math.max(7, Math.round(per / 7) * 7);
  for (let n = d0; n < d1; n += stepD) head.append(el('span.pl-day', { style: `left:${X(n)}px`, text: (hours ? WD[wdOf(n)] + ' ' : '') + +isoOf(n).slice(8) }));
  const clockface = svg('svg.pl-ticks', { width: W, height: H0, 'aria-hidden': 'true' });
  if (hours) {                             // one day of hours, repeated by the pattern
    const by = ppd >= 200 ? 2 : 4, at = ppd >= 200 ? [6, 12, 18] : [12], px = (h) => (h * ppd) / 24;
    let d = '';
    for (let h = by; h < 24; h += by) d += `M${px(h) + 0.5} ${H0}v${at.includes(h) ? -7 : -4}`;
    clockface.append(svg('pattern', { id: 'pl-hours', width: ppd, height: H0, patternUnits: 'userSpaceOnUse' }, svg('path', { d }), at.map((h) => svg('text', { x: px(h) + 3, y: 25, text: `${h}:00`.padStart(5, '0') }))), svg('rect', { width: W, height: H0, fill: 'url(#pl-hours)' }));
  }
  clockface.append(svg('path', { d: ticks }));
  head.append(clockface);
  sheet.append(head);

  const where = new Map();                 // item key -> its place on the sheet, for the wires between clashes
  let y = H0;
  const lane = (id, name, rows, rowH) => {
    const h = 20 + Math.max(1, rows) * rowH + 8;
    const l = el('div.pl-lane', { data: { lane: id }, style: `height:${h}px` }, el('div.lbl.pl-lname', { text: name }));
    const top = y; y += h;
    sheet.append(l);
    return { l, top, at: (r) => 20 + r * rowH };
  };

  // applications: one row each
  const A = appRows(all, T);
  if (A.length) {
    const L = lane('applications', LANES[0][1], A.length, AROW);
    A.forEach((a, r) => L.l.append(...drawApp(a, L.at(r), X, T, d1)));
  }
  // the other lanes: packed, each in the first row where its line and its name have room
  const label = (i) => (days && i.time && spanEnd(i) === i.date ? i.time + '  ' : '') + i.title;
  const wideOf = (i) => Math.max(9, i.time ? Math.round((clock(endTime(i)) - clock(i.time)) * ppd) : 0);      // as wide as it takes, where the hours show
  const rest = { stays: [], shows: [], own: [], cal: [] }, row = (i) => (i.repeat ? i.eventId : i.source === 'cal' && i.outside.repeats ? `${i.outside.calendarId} ${i.outside.ext || i.outside.id}` : '');
  for (const i of all) if (i.source === 'cal') rest.cal.push(i); else if (i.source === 'event' || i.kind === 'stay') rest[laneOf(i.kind)].push(i);
  for (const [id, name] of LANES.slice(1)) {
    const ends = [], put = [], series = new Map();
    for (const i of rest[id]) if (row(i) && !series.has(row(i))) { series.set(row(i), series.size); ends.push(Infinity); }
    for (const i of rest[id]) {
      const one = spanEnd(i) === i.date, a = X(dayNo(i.date) + (one ? clock(i.time) : 0)), b = X(dayNo(spanEnd(i)) + 1);
      if (row(i)) { put.push([i, series.get(row(i)), a, b]); continue; }
      const need = Math.max(one && hours ? a : b, a + 9 + wideOf(i) + label(i).length * 6.3) + 8;
      let r = ends.findIndex((e) => e <= a);
      if (r < 0) { r = ends.length; ends.push(0); }
      ends[r] = need;
      put.push([i, r, a, b]);
    }
    if (!put.length && id !== 'own' && all.length) continue;
    const L = lane(id, name, ends.length, ROW);
    for (const [ev, r] of series) L.l.append(el('div.pl-series', { style: `top:${L.at(r)}px` }, el('span', { text: (rest[id].find((i) => row(i) === ev) || {}).title })));
    for (const [i, r, a, b] of put) {
      const span = spanEnd(i) !== i.date, wide = wideOf(i), w = span ? Math.max(6, b - a) : wide;
      const node = wire(el('div.pl-item' + (span ? '.span' : '.pt'), { style: `left:${a}px;top:${L.at(r)}px;width:${w}px`, title: `${i.title}  ${long(i.date)}${span ? ' to ' + long(i.end) : ''}${i.time ? '  ' + i.time : ''}${i.source === 'cal' ? '  ' + i.calendar : ''}` },
        span ? el('i.hatch') : el('i.sq', { style: `width:${wide}px` }), row(i) ? null : el('span.pl-lab', { text: label(i), style: span ? '' : `left:${wide + 5}px` })), i, 'tl');
      if (movable(i)) dragX(node, i, ppd);
      where.set(i.key, { top: L.top + L.at(r), h: ROW - 4 });
      L.l.append(node);
    }
  }
  // today: its name in the head, its line behind everything that has words
  const sky = Sky.laneRows(isoOf(d0), isoOf(d1));
  if (sky.rows) { const L = lane('sky', 'the sky, retrograde', sky.rows, ROW); for (const [r, k] of sky.list) L.l.append(...Sky.laneNode(r, X, L.at(k), (q) => openSky(q.planet))); }
  head.append(el('div.pl-play', { style: `left:${X(T)}px` }, el('b.tag', { text: 'today' })));
  sheet.prepend(el('div.pl-play.pl-line', { style: `left:${X(T)}px`, 'aria-hidden': 'true' }));

  // what collides: both framed in red over the days they share, a wire from one to the other
  const over = svg('svg.pl-over', { width: W, height: y, 'aria-hidden': 'true' });
  for (const c of clashList()) {
    const p = where.get(c.a.key), q = where.get(c.b.key);
    if (!p || !q) continue;
    const [u, d] = p.top <= q.top ? [p, q] : [q, p], x1 = X(dayNo(c.from)), x2 = Math.max(x1 + 9, X(dayNo(c.to) + 1)), mid = Math.round((x1 + x2) / 2) + 0.5;
    for (const o of [u, d]) over.append(svg('rect.red', { x: x1 - 1.5, y: o.top - 1.5, width: x2 - x1 + 3, height: o.h + 3 }));
    over.append(svg('path.wire.red', { d: `M${mid} ${u.top + u.h + 2}V${d.top - 2}` }));
    const days = dayNo(c.to) - dayNo(c.from) + 1;
    sheet.append(el('b.tag.red.pl-ctag', { style: `left:${mid + 4}px;top:${u.top + u.h + 1}px`, text: days === 1 ? 'same day' : `${days} days shared` }));
  }
  sheet.append(over);
  sheet.prepend(svg('svg.pl-over.pl-under', { width: W, height: y, 'aria-hidden': 'true' }, svg('path.dline', { d: lines.replaceAll('9999', String(y)) }), svg('path.mline', { d: months.replaceAll('9999', String(y)) })));
  scroller.append(sheet);
  host.append(scroller);
  tl = { scroller, d0, ppd, per };
  scroller.scrollLeft = X(tlAt);
  scroller.addEventListener('scroll', () => { if (tl && tl.scroller === scroller) tlAt = d0 + scroller.scrollLeft / ppd; }, { passive: true });
  scroller.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); wheelZoom(e); }, { passive: false });
  scroller.addEventListener('dblclick', (e) => { if (e.target.closest('.pl-item,.pl-app,.sk-run')) return; const ln = e.target.closest('.pl-lane'); newEvent({ date: isoOf(dayAtX(e.clientX)), into: ln && ln.dataset.lane === 'cal' ? Gcal.usual() : '', kind: { stays: 'residency', shows: 'show' }[ln && ln.dataset.lane] || 'event' }); });
  pan(scroller);
  crosshair(scroller, (x, yy, e) => {
    const n = d0 + Math.floor(x / ppd), hit = e.target.closest && e.target.closest('.pl-item,.pl-app,.pl-step');
    return { x: `${long(isoOf(n))}  ${hours ? String(Math.floor((x / ppd % 1) * 24)).padStart(2, '0') + ':00' : left(isoOf(n))}`, y: hit ? hit.dataset.kind || '' : '' };
  });
  // the frame grows, not the sheet: from close by that is a hundred thousand pixels wide, and took up to a second to show
  if (flap) { grow(scroller); rise(sheet.querySelectorAll('.pl-app, .pl-item'), { by: 5, step: 12 }); }
}

// which applications have a line, and what is on it
function appRows(all, T) {
  const m = new Map();
  for (const i of all) {
    if (i.source !== 'app' || !i.appId || i.kind === 'stay') continue;
    let a = m.get(i.appId);
    if (!a) { const nb = notebook(i.appId); if (!nb) continue; a = { nb, steps: [] }; m.set(i.appId, a); }
    if (i.kind === 'step') a.steps.push(i); else a[i.kind] = i;
  }
  return [...m.values()].filter((a) => {
    const st = a.nb.app.status;
    if (st === 'accepted' || st === 'declined') return false;
    a.end = a.deadline ? dayNo(a.deadline.date) : null;
    a.sent = st === 'sent';
    if (a.sent) return a.end !== null || !!a.notify;
    return (a.end !== null && a.end >= T - 30) || (a.opens && dayNo(a.opens.date) >= T);
  }).sort((p, q) => (p.sent - q.sent) || ((p.end ?? 1e9) - (q.end ?? 1e9)));
}

function drawApp(a, top, X, T, d1) {
  const out = [], nb = a.nb, main = a.deadline || a.notify || a.opens;
  const opens = a.opens ? dayNo(a.opens.date) : null;
  let from = a.sent ? Math.min(a.end ?? T, T) : Math.max(T, opens ?? T), to = a.sent ? Math.max(a.notify ? dayNo(a.notify.date) : T, T) : a.end ?? Math.min(from + 30, d1);
  const late = !a.sent && a.end !== null && a.end < T;
  if (late) { from = a.end; to = T; }
  const x1 = X(from), x2 = Math.max(x1 + 3, X(to)), n = a.end === null ? null : a.end - T;
  const node = wire(el('div.pl-app' + (a.sent ? '.sent' : '') + (a.sent && !a.notify ? '.open' : '') + (late ? '.red' : '') + (n !== null && n >= 0 && n <= 7 && !a.sent ? '.near' : ''), { style: `left:${x1}px;top:${top}px;width:${x2 - x1}px`, title: `${nb.name}  ${kindName(main.kind)} ${long(main.date)}` },
    el('span.pl-lab', {}, el('b', { text: nb.name }), el('i', { text: a.sent ? (a.notify ? ' answer by ' + dm(a.notify.date) : ' waiting') : n === null ? ' no deadline yet' : ' ' + left(a.deadline.date) })),
    a.sent ? el('div.wire.h') : el('span.bar3' + (late ? '.red' : ''), {}, el('i', { style: 'width:100%' })),
    el('i.pl-end')), { ...main, title: nb.name }, 'tl');
  out.push(node);
  for (const s of a.steps) {
    if (a.sent) break;
    const x = X(dayNo(s.date)), t = wire(el('div.pl-step', { style: `left:${x}px;top:${top + 17}px`, title: `${s.title}  ${long(s.date)}` }), s, 'tl');
    dragX(t, s, tlPpd());
    out.push(t);
  }
  return out;
}
const tlPpd = () => MOD / ZOOM[S.ui.planZoom][0];
const dayAtX = (cx) => { const r = tl.scroller.getBoundingClientRect(); return Math.floor(tl.d0 + (cx - r.left + tl.scroller.scrollLeft) / tl.ppd); };

function goTimeline(n) {
  tlAt = n;
  if (!tl) return;
  const x = Math.round((n - tl.d0) * tl.ppd);
  if (motion()) tl.scroller.scrollTo({ left: x, behavior: 'smooth' }); else tl.scroller.scrollLeft = x;
}
function zoom(by, clientX = null) {
  const z = Math.max(0, Math.min(ZOOM.length - 1, S.ui.planZoom + by));
  if (z === S.ui.planZoom || !tl) return;
  const r = tl.scroller.getBoundingClientRect();
  // the day under the pointer stays there; from the keys it is today while today is in sight, else the middle
  const xT = (dayNo(today()) - tl.d0) * tl.ppd - tl.scroller.scrollLeft;
  const px = clientX !== null ? clientX - r.left : xT >= 0 && xT <= r.width ? xT : r.width / 2;
  const day = tl.d0 + (tl.scroller.scrollLeft + px) / tl.ppd, top = tl.scroller.scrollTop;
  S.ui.planZoom = z; saveUi();
  tlAt = day - px / tlPpd();
  drawView();
  tl.scroller.scrollTop = top;
}
let wheelSum = 0;
function wheelZoom(e) { wheelSum += e.deltaY; if (Math.abs(wheelSum) < 24) return; const by = Math.sign(wheelSum); wheelSum = 0; zoom(by, e.clientX); }

// the empty ground can be pulled along
function pan(sc) {
  sc.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('.pl-item,.pl-app,.pl-step') || e.offsetX > sc.clientWidth + sc.scrollLeft) return;
    const r = sc.getBoundingClientRect();
    if (e.clientY > r.top + sc.clientHeight || e.clientX > r.left + sc.clientWidth) return;       // the scroll bar
    const x = e.clientX, y = e.clientY, l = sc.scrollLeft, t = sc.scrollTop;
    const move = (m) => { sc.scrollLeft = l - (m.clientX - x); sc.scrollTop = t - (m.clientY - y); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}

// pull something along the timeline, a day at a time
function dragX(node, i, ppd) {
  node.classList.add('can');
  node.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.stopPropagation();
    const x = e.clientX;
    let by = 0, tag = null;
    const move = (m) => {
      if (!tag && Math.abs(m.clientX - x) < 4) return;
      if (!tag) { tag = el('b.tag.pl-dtag'); node.append(tag); node.classList.add('drag'); }
      by = Math.round((m.clientX - x) / ppd);
      node.style.transform = `translateX(${Math.round(by * ppd)}px)`;
      tag.textContent = long(plus(i.date, by));
    };
    const up = (u) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!tag) return;
      tag.remove(); node.classList.remove('drag'); node.style.transform = '';
      quiet = performance.now() + 60;
      if (u.type === 'pointerup' && by) moveTo(i, plus(i.date, by));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}

// ---- month: seven columns of days, what happens in them inverted ----
function stepMonth(by) {
  let y = +monthAt.slice(0, 4), m = +monthAt.slice(5, 7) - 1 + by;
  y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
  monthAt = `${y}-${String(m + 1).padStart(2, '0')}`;
  dayAt = monthAt === today().slice(0, 7) ? today() : monthAt + '-01';
  drawView(true);
}
const FULL = 8;
const more = (i) => [endTime(i) ? 'to ' + endTime(i) : '', i.place, i.source === 'cal' ? i.calendar : kindName(i.kind)].filter(Boolean).join('  ');
const weekNo = (monday) => Math.floor((monday + 3 - dayNo(isoOf(monday + 3).slice(0, 4) + '-01-01')) / 7) + 1;
// how high the browser makes rows of minmax(need, 1fr) in a height
function rowsOf(need, height) {
  const full = new Set();
  for (;;) {
    const share = (height - [...full].reduce((s, k) => s + need[k], 0)) / (need.length - full.size);
    const k = need.findIndex((h, j) => !full.has(j) && h > share);
    if (k >= 0) full.add(k);
    if (k < 0 || full.size === need.length) return need.map((h, j) => (full.has(j) ? h : share));
  }
}
function drawMonth(flap) {
  if (!monthAt) { monthAt = today().slice(0, 7); dayAt = today(); }
  const first = dayNo(monthAt + '-01'), y = +monthAt.slice(0, 4), m = +monthAt.slice(5, 7) - 1, last = dayNo(m === 11 ? `${y + 1}-01-01` : `${y}-${String(m + 2).padStart(2, '0')}-01`) - 1;
  const a = mondayOf(first), weeks = Math.ceil((last - a + 1) / 7), b = a + weeks * 7 - 1;
  ui.tools.append(tool('←', 'the month before', () => stepMonth(-1), 'pl-prev'), tool('today', 'this month (0)', () => { monthAt = ''; drawView(true); }, 'pl-today'), tool('→', 'the month after', () => stepMonth(1), 'pl-next-month'));
  const name = el('span', { text: `${MON[m]} ${y}` });
  const was = $('#pl-month') ? $('#pl-month').scrollTop : 0, host = clear(ui.view);
  host.append(el('div.pl-mhead', {}, el('div.pl-mname', {}, name), el('div.pl-wds', {}, [1, 2, 3, 4, 5, 6, 0].map((d) => el('span.lbl', { text: WD[d] })))));
  // a stay reaches over many days: ask from well before the first one on show
  const byDay = new Map(), add = (n, i, part) => { if (n < a || n > b) return; if (!byDay.has(n)) byDay.set(n, []); byDay.get(n).push([i, part]); };
  for (const i of shown(isoOf(a - 200), isoOf(b))) {
    const s = dayNo(i.date), e = dayNo(spanEnd(i));
    for (let n = Math.max(s, a); n <= Math.min(e, b); n++) add(n, i, s === e ? '' : n === s ? 'from' : n === e ? 'to' : 'in');
  }
  const hot = new Set();
  for (const c of clashList()) for (let n = Math.max(a, dayNo(c.from)); n <= Math.min(b, dayNo(c.to)); n++) hot.add(n);
  // a week is as high as its fullest day, up to FULL entries; where there is room over, each entry gets a second line
  const need = Array.from({ length: weeks }, (_, w) => 26 + 18 * Math.min(FULL, Math.max(1, ...[0, 1, 2, 3, 4, 5, 6].map((d) => (byDay.get(a + w * 7 + d) || []).length))));
  const grid = el('div', { id: 'pl-month', role: 'grid', style: `grid-template-rows:${need.map((h) => `minmax(${h}px, 1fr)`).join(' ')}` });
  host.append(grid);
  const high = rowsOf(need, grid.clientHeight || 500);
  const sky = Sky.month(isoOf(a), isoOf(b));
  const T = dayNo(today());
  for (let n = a; n <= b; n++) {
    const iso = isoOf(n), list = (byDay.get(n) || []).sort((p, q) => (q[1] ? 1 : 0) - (p[1] ? 1 : 0));
    const cell = el('div.pl-cell', { role: 'gridcell', tabindex: iso === dayAt ? 0 : -1, data: { day: iso, fk: 'day:' + iso }, 'aria-label': `${long(iso)}, ${list.length} ${list.length === 1 ? 'entry' : 'entries'}` },
      el('span.n', { text: String(+iso.slice(8)) }), wdOf(n) === 1 ? el('span.wk', { text: 'week ' + weekNo(n) }) : null, n === T ? el('b.tag', { text: 'today' }) : hot.has(n) ? el('b.tag.red', { text: 'collides' }) : null);
    cell.classList.toggle('out', n < first || n > last);
    cell.classList.toggle('past', n < T);
    cell.classList.toggle('now', n === T);
    sky.mark(cell, iso, openSky);
    const rowH = high[Math.floor((n - a) / 7)], room = Math.max(1, Math.floor((rowH - 24) / 18));
    const two = 24 + list.length * 18 + list.filter(([, part]) => !part).length * 13 <= rowH;
    const show = list.length > room ? list.slice(0, Math.max(1, room - 1)) : list;
    for (const [i, part] of show) {
      const named = !part || part === 'from' || wdOf(n) === 1;
      const c = wire(el('div.pl-chip' + (part ? '.long.' + part : '') + (named ? '' : '.bare'), { title: `${i.source === 'cal' ? i.calendar : kindName(i.kind)}: ${i.title}${i.time ? '  ' + i.time : ''}` }, el('span', { text: named ? (i.time ? i.time + ' ' : '') + i.title : '\u00a0' }), two && !part ? el('i', { text: more(i) }) : null), i, 'm' + n);
      if (two && !part) c.classList.add('two');
      if (movable(i)) dragDay(c, i, n - dayNo(i.date));
      cell.append(c);
    }
    if (show.length < list.length) cell.append(el('button.pl-more', { text: `${list.length - show.length} more`, tabindex: -1, onclick: (e) => { e.stopPropagation(); dayMenu(list, e.currentTarget); } }));
    cell.addEventListener('click', () => { if (performance.now() < quiet) return; dayAt = iso; newEvent({ date: iso }); });
    cell.addEventListener('keydown', (e) => { if (e.target === cell) cellKeys(e, iso, list); });
    grid.append(cell);
  }
  if (!flap) grid.scrollTop = was;
  ui.view.querySelector('.pl-wds').style.paddingRight = grid.offsetWidth - grid.clientWidth + 'px';
  if (flap) scramble(name, `${MON[m]} ${y}`, { force: true });
  if (flap) pop(grid.querySelectorAll('.pl-chip'));
}
const dayMenu = (list, at) => kmenu(list.map(([i]) => ({ label: i.title, hint: i.time || i.calendar || kindName(i.kind), fn: () => open(i) })), at);
function cellKeys(e, iso, list) {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (by && !e.altKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); openDay(plus(iso, by)); }
  else if (e.key === 'Enter') { e.preventDefault(); newEvent({ date: iso }); }
  else if (e.key === ' ' && list.length) { e.preventDefault(); dayMenu(list, e.currentTarget); }
}
// `into` = how many days after its first day it was taken hold of
function dragDay(node, i, into) {
  node.classList.add('can');
  node.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const x = e.clientX, y = e.clientY;
    let ghost = null, over = null;
    const move = (m) => {
      if (!ghost) { if (Math.hypot(m.clientX - x, m.clientY - y) < 5) return; ghost = el('div.pl-ghost', { text: i.title }); document.body.append(ghost); node.classList.add('drag'); }
      ghost.style.transform = `translate(${m.clientX + 8}px, ${m.clientY + 8}px)`;
      const at = document.elementFromPoint(m.clientX, m.clientY), cell = at && at.closest('[data-day]');
      if (cell !== over) { if (over) over.classList.remove('over'); over = cell; if (over) over.classList.add('over'); }
    };
    const up = (u) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!ghost) return;
      ghost.remove(); node.classList.remove('drag');
      quiet = performance.now() + 60;
      if (over) { over.classList.remove('over'); if (u.type === 'pointerup') moveTo(i, plus(over.dataset.day, -into)); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
export function openDay(iso) {
  if (!isIso(iso)) return;
  monthAt = iso.slice(0, 7); dayAt = iso;
  S.ui.planView = 'month'; saveUi();
  if (S.ui.page !== 'planner') setPage('planner'); else drawView();
  const c = ui.view.querySelector(`[data-day="${iso}"]`);
  if (c) c.focus({ preventScroll: true });
}

// ---- agenda: a departures board, month by month ----
const firstDay = (t) => events().reduce((a, e) => (e && isIso(e.date) && e.date < a ? e.date : a), plus(t, -730));
function drawAgenda(flap) {
  const host = clear(ui.view), t = today();
  const list = shown(earlier ? firstDay(t) : plus(t, -60), plus(t, 730)).filter((i) => earlier || spanEnd(i) >= t || (i.late && !i.done));
  ui.tools.append(tool(earlier ? 'from today' : 'earlier too', 'show what is past', () => { earlier = !earlier; drawView(true); if (earlier) { const r = ui.view.querySelector('.pl-dep.ahead'); if (r) r.scrollIntoView({ block: 'center' }); } }, 'pl-earlier'));
  const body = el('div', { id: 'pl-agenda' });
  if (!list.length) body.append(el('div.pl-nil', { text: 'nothing written down yet. type it in the line at the top' }));
  let month = '', first = true;
  const flaps = [];
  // the days a planet turns stand between the dates, quietly, as far as there are dates
  const turns = list.length ? Sky.stations(earlier ? list[0].date : t, list[list.length - 1].date) : [];
  for (const i of [...list, ...turns.map((s) => ({ date: s.date, turn: s }))].sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : (p.turn ? 1 : 0) - (q.turn ? 1 : 0)))) {
    if (i.date.slice(0, 7) !== month) { month = i.date.slice(0, 7); body.append(el('div.pl-amon', {}, el('b', { text: MON[+month.slice(5) - 1] }), el('i.lbl.sub', { text: month.slice(0, 4) }))); }
    if (i.turn) { body.append(Sky.agendaRow(i.turn, `${String(+i.date.slice(8)).padStart(2, '0')} ${WD[wdOf(dayNo(i.date))]}`, left(i.date), openSky)); continue; }
    const nb = i.appId ? notebook(i.appId) : null, ahead = i.date >= t && !i.done;
    const day = el('span.d', { text: `${String(+i.date.slice(8)).padStart(2, '0')} ${WD[wdOf(dayNo(i.date))]}` }), cd = el('span.c', { text: left(i.date) });
    body.append(wire(el('div.pl-dep' + (ahead ? '.ahead' : '') + (ahead && first ? '.first' : ''), {}, day, el('span.h', { text: i.time || '' }),
      el('span.t', { text: i.title }), el('span.p', { text: i.kind === 'step' || (nb && nb.name !== i.title) ? (nb || {}).name || '' : i.place || i.city || (spanEnd(i) !== i.date ? 'to ' + dm(i.end) : '') }), el('span.k', { text: i.calendar || kindName(i.kind) }), cd), i, 'ag'));
    if (ahead) first = false;
    if (flaps.length < 48) flaps.push(day, cd);
  }
  host.append(body);
  if (flap) for (const f of flaps) scramble(f, f.textContent, { force: true });
}

// ---- the line at the top: a link, a long text, or something with a date ----------------------------------------------
const MONTHS = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAYS = '(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
const DATE = `(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTHS}\\b\\.?(?:,?\\s+20\\d\\d\\b(?!:))?|${MONTHS}\\b\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?![:.]\\d)(?:,?\\s+20\\d\\d\\b(?!:))?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?)`;
const TO = '\\s*(?:-|–|—|\\bto\\b|\\buntil\\b|\\btill\\b)\\s*';
const reShort = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?${TO}(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTHS}\\b\\.?(?:,?\\s+(20\\d\\d)\\b(?!:))?`, 'i');
const reShort2 = new RegExp(`\\b${MONTHS}\\b\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${TO}(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d\\d)\\b(?!:))?`, 'i');
const reRange = rx(`(?:\\bfrom\\s+)?(?<![\\d/])(${DATE})${TO}(${DATE})`, 'i');
const reOne = rx(`(?:\\bon\\s+)?(?<![\\d/])(${DATE})`, 'i');
const reDay = new RegExp(`\\b(?:(on|next|this)\\s+)?${DAYS}\\b`, 'i');
const reEvery = new RegExp(`\\b(?:every\\s+(?:(day)|(week)|(month)|(year)|${DAYS})|(weekly)|(monthly)|(yearly|annually))\\b`, 'i');
const KIND_WORDS = [['workshop', /\b(workshop|masterclass|class)\b/i], ['talk', /\b(talk|lecture|panel|keynote|reading)\b/i], ['residency', /\bresidenc(y|ies)\b/i], ['exhibition', /\b(exhibition|opening|vernissage|installation)\b/i],
  ['travel', /\b(travel|train|flight|fly|bus|ferry|drive)\b/i], ['show', /\b(show|concert|gig|performance|perform|set|soundcheck|premiere|dj)\b/i], ['task', /^(task|to ?do)\b/i], ['reminder', /^(remind( me)?|remember|reminder)\b/i]];

const weekday = (name) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(lc(name).slice(0, 3));
const nextDay = (name, more = 0) => { const n = dayNo(today()); return isoOf(n + ((weekday(name) - wdOf(n) + 7) % 7 || (more ? 7 : 0))); };
const real = (iso) => (isIso(iso) && isoOf(dayNo(iso)) === iso ? iso : '');       // no 31 feb
// one date as a person writes it, weekdays included; '' when it cannot be read
export function readDate(s) {
  s = lc(s).trim().replace(/^on\s+/, '').replace(/\b(\d{1,2}|[a-z]+)\s*,\s*/g, '$1 ');
  s = s.replace(new RegExp(`^${DAYS}\\s+(?=\\S)`), '');
  const m = new RegExp(`^(next\\s+)?${DAYS}$`).exec(s);
  if (m) return nextDay(m[2], 1);
  return real(parseDate(s) || '');
}
export function readTime(s) {
  s = lc(s).trim();
  let m = /^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?$/.exec(s.replace(/^(at|@)\s*/, '').replace(/^noon$/, '12:00').replace(/(\d)\s*h$/, '$1:00'));
  if (!m) return '';
  let h = +m[1]; const min = +(m[2] || 0);
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : '';
}
// "show at X, 14 mar, providence" -> an event. Whatever is not a date or a time is words: title, place, city.
export function parseQuick(text) {
  let s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  const out = { title: '', date: '', end: '', time: '', kind: 'event', place: '', city: '', repeat: '' };
  const cut = (m) => { s = s.slice(0, m.index) + ' , ' + s.slice(m.index + m[0].length); };
  let m;
  if ((m = reEvery.exec(s)) && !m[1]) {
    out.repeat = m[2] || m[5] || m[6] ? 'weekly' : m[3] || m[7] ? 'monthly' : 'yearly';
    if (m[5]) out.date = nextDay(m[5]);
    cut(m);
  }
  if ((m = reShort.exec(s))) { const y = m[4] ? ' ' + m[4] : ''; out.date = readDate(`${m[1]} ${m[3]}${y}`); out.end = readDate(`${m[2]} ${m[3]}${y}`); cut(m); }
  else if ((m = reShort2.exec(s))) { const y = m[4] ? ' ' + m[4] : ''; out.date = readDate(`${m[2]} ${m[1]}${y}`); out.end = readDate(`${m[3]} ${m[1]}${y}`); cut(m); }
  else if ((m = reRange.exec(s))) { out.date = readDate(m[1]); out.end = readDate(m[4]); cut(m); }
  else if ((m = reOne.exec(s))) { out.date = readDate(m[1]); cut(m); }
  else if ((m = /\b(today|tomorrow|tonight)\b/i.exec(s))) { out.date = lc(m[1]) === 'tomorrow' ? plus(today(), 1) : today(); cut(m); }
  else if ((m = /(?:^|\s)\+(\d{1,3})\b|\bin (\d{1,3}) days?\b/i.exec(s))) { out.date = plus(today(), +(m[1] || m[2])); cut(m); }
  else if ((m = /\bin (\d{1,2}) weeks?\b/i.exec(s))) { out.date = plus(today(), 7 * m[1]); cut(m); }
  else if (!out.date && (m = reDay.exec(s))) { out.date = nextDay(m[2], lc(m[1]) === 'next'); cut(m); }
  // an end before its start: the year turns in between
  if (out.end && out.date && out.end < out.date) out.end = real(`${+out.end.slice(0, 4) + 1}${out.end.slice(4)}`);
  if (out.end === out.date) out.end = '';
  if ((m = /(?:\bat\s+|@\s*)?\b(\d{1,2}:\d{2}\s*(?:[ap]m\b)?|\d{1,2}[.]\d{2}\s*[ap]m\b|\d{1,2}\s*[ap]m\b|\d{1,2}h(?:\d{2})?\b|noon\b)(?:\s*(?:-|–|to|until)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:[ap]m\b)?)?/i.exec(s))) { const t = readTime(m[1]); if (t) { out.time = t; cut(m); } }
  const bits = s.split(/\s*,\s*/).map((b) => b.replace(/^\s*(?:on|at|from|-|–|:)?\s*$/i, '').replace(/\s+(?:on|at|from|every)\s*$/i, '').trim()).filter(Boolean);
  out.title = bits.shift() || '';
  for (const [k, re] of KIND_WORDS) if (re.test(out.title)) { out.kind = k; break; }
  if (out.kind === 'task' || out.kind === 'reminder') out.title = out.title.replace(/^(task|to ?do|remind( me)?|remember|reminder)\b\s*(?::|to\b)?\s*/i, '') || out.title;
  const at = /\s(?:at|@)\s+(.+)$/i.exec(out.title);
  if (at) { out.place = at[1].trim(); out.city = bits.join(', '); }
  else { out.place = bits.shift() || ''; out.city = bits.join(', '); }
  return out;
}
const isLink = (t) => (intake && intake.looksLikeLink ? intake.looksLikeLink(t) : /^\s*(https?:\/\/|www\.)\S+\s*$/i.test(t || ''));

function showEcho(text) {
  const box = clear(ui.echo), t = text.trim();
  if (!t) return;
  const bit = (name, value, cls = '') => el('span.pl-bit' + cls, {}, el('i.lbl.sub', { text: name }), el('b', { text: value }));
  if (isLink(t)) { box.append(bit('link', 'return reads the call and fills in the dossier')); return; }
  if (t.length > 240) { box.append(bit('text', 'return reads it as an open call')); return; }
  const p = parseQuick(t);
  box.append(bit(p.kind, p.title || '…'));
  if (p.date) box.append(bit(p.end ? 'from' : 'date', long(p.date), '.lit')); else box.append(bit('date', 'write a day: 14 mar, fri, +10', '.no'));
  if (p.end) box.append(bit('to', long(p.end), '.lit'));
  for (const [k, n] of [['time', 'time'], ['repeat', 'repeats'], ['place', 'place'], ['city', 'city']]) if (p[k]) box.append(bit(n, p[k]));
  if (p.date && p.title) box.append(el('span.pl-bit.go', {}, el('b.tag', { text: 'return adds it' })));
}

function takeQuick() {
  const t = ui.q.value.trim();
  if (!t) return;
  if (isLink(t) || t.length > 240) { toIntake(t); return; }
  const p = parseQuick(t);
  if (!p.date || !p.title) { toast(p.date ? 'what is it?' : 'it needs a date: 14 mar, fri, +10'); showEcho(t); return; }
  const ev = addEvent(p);
  ui.q.value = ''; showEcho('');
  toast(`${ev.title}: ${long(ev.date)}`);
  reveal(ev);
}

async function toIntake(text) {
  if (!intake) { try { intake = await import('./intake.js'); } catch (e) { log('intake', String(e)); } }
  if (!intake) return toast('reading a call is not ready yet');
  ui.q.value = ''; showEcho('');
  try {
    if (isLink(text)) return await intake.readLink(text.trim());
    const { parseCall } = await import('../core/call.js');
    return await intake.review(parseCall(text), text);
  } catch (e) { log('ERROR intake', String((e && e.stack) || e)); toast('could not read that call'); }
}

export function addEvent(fields) {
  const ev = { id: 'evt-' + uid(), title: '', date: today(), end: '', time: '', kind: 'event', place: '', city: '', url: '', note: '', color: '', appId: '', repeat: '', remind: [7, 1], done: false, ...fields };
  events().push(ev);
  changed();
  return ev;
}

// bring something new into sight and mark it for a moment
function reveal(ev) {
  if (S.ui.page !== 'planner') return;
  if (S.ui.planView === 'timeline' && tl) { const x = (dayNo(ev.date) - tl.d0) * tl.ppd - tl.scroller.scrollLeft; if (x < 20 || x > tl.scroller.clientWidth - 160) { tlAt = dayNo(ev.date) - tl.per; drawView(); } }
  if (S.ui.planView === 'month' && monthAt !== ev.date.slice(0, 7)) { monthAt = ev.date.slice(0, 7); dayAt = ev.date; drawView(); }
  const n = ui.view.querySelector(ev.key ? `[data-key="${CSS.escape(ev.key)}"]` : `[data-event="${ev.id}"]`);
  if (!n) return;
  n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  n.classList.add('fresh'); pop(n); setTimeout(() => n.classList.remove('fresh'), 1400);
}

// ---- one event, all its fields ----------------------------------------------------------------------------------------
export function newEvent(fields = {}) {
  return eventPanel({ title: '', date: today(), end: '', time: '', kind: 'event', place: '', city: '', url: '', note: '', appId: '', repeat: '', remind: [7, 1], done: false, ...fields }, true);
}
export function editEvent(id) {
  const ev = eventBy(id);
  return ev ? eventPanel(ev, false) : Promise.resolve(null);
}

async function eventPanel(ev, fresh) {
  const had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : '';
  const v = { kind: ev.kind || 'event', repeat: ev.repeat || '', remind: Array.isArray(ev.remind) ? [...ev.remind] : [7, 1], done: !!ev.done };
  const places = fresh ? Gcal.writable() : [];           // a new one may go straight into a calendar
  if (places.length) v.into = places.some((c) => c.id === ev.into) ? ev.into : '';
  const inp = {};
  const res = await panel(fresh ? 'new entry' : 'entry', (body, close, d) => {
    d.id = 'pl-edit';
    const field = (key, name, value, o = {}) => {
      const i = el(o.area ? 'textarea' : 'input', { type: o.area ? null : 'text', spellcheck: o.spell ? 'true' : 'false', autocomplete: 'off', placeholder: o.placeholder, data: { key } });
      i.value = value || '';
      inp[key] = i;
      const say = o.read ? el('i.lbl.sub') : null;
      const check = () => { if (!say) return; const t = i.value.trim(), r = t ? o.read(t) : ''; say.textContent = r ? o.say(r, t) : t ? 'cannot read this' : ''; say.classList.toggle('bad', !!t && !r); };
      i.addEventListener('input', check); check();
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (!o.area || e.metaKey)) { e.preventDefault(); save(); } });
      return el('label.pl-f' + (o.cls ? '.' + o.cls : ''), {}, el('span.lbl', {}, name, say ? ' ' : null, say), i);
    };
    // a row of words to choose from; `many` lets several be lit
    const pick = (key, name, opts, many) => {
      const box = el('div.pl-pick', { role: many ? 'group' : 'radiogroup', 'aria-label': name, data: { key } });
      const paint = () => { for (const b of box.children) { const val = JSON.parse(b.dataset.v), is = many ? v[key].includes(val) : v[key] === val; b.classList.toggle('on', is); b.setAttribute('aria-pressed', String(is)); } if (key === 'into') d.classList.toggle('out', !!v.into); };
      for (const [val, label] of opts) box.append(el('button', { type: 'button', text: label, data: { v: JSON.stringify(val) }, onclick: () => { if (many) v[key] = v[key].includes(val) ? v[key].filter((x) => x !== val) : [...v[key], val].sort((a, b) => b - a); else v[key] = val; paint(); } }));
      paint();
      return el('div.pl-f.wide', {}, el('span.lbl', { text: name }), box);
    };
    const sel = el('select', { data: { key: 'appId' } }, el('option', { value: '', text: 'none' }), apps().map((nb) => el('option', { value: nb.id, text: nb.name })));
    sel.value = ev.appId || ''; if (sel.selectedIndex < 0) sel.value = '';
    const days = { read: readDate, say: long };
    body.append(el('div.pl-form', {},
      field('title', 'what', ev.title, { cls: 'title', placeholder: 'show at X', spell: true }),
      field('date', 'date', isIso(ev.date) ? ev.date : '', { ...days, placeholder: '14 mar' }), field('end', 'last day', isIso(ev.end) ? ev.end : '', { ...days, placeholder: 'if it takes longer' }),
      field('time', 'time', ev.time, { read: readTime, say: (t, raw) => (t === raw ? '' : t), placeholder: '20:00' }), field('place', 'place', ev.place), field('city', 'city', ev.city), field('url', 'link', ev.url),
      places.length ? pick('into', 'in', [['', 'this planner'], ...places.map((c) => [c.id, c.name])]) : null,
      pick('kind', 'kind', KINDS.map((k) => [k, k])),
      pick('repeat', 'repeats', [['', 'no'], ['weekly', 'every week'], ['monthly', 'every month'], ['yearly', 'every year']]),
      pick('remind', 'remind me before', [[30, '30 days'], [14, '14 days'], [7, '7 days'], [2, '2 days'], [1, '1 day'], [0, 'on the day']], true),
      el('label.pl-f.wide', {}, el('span.lbl', { text: 'belongs to application' }), sel),
      field('note', 'note', ev.note, { area: true, cls: 'wide', spell: true })));
    const save = () => {
      const g = (k) => inp[k].value.trim(), date = readDate(g('date')), end = g('end') ? readDate(g('end')) : '', time = g('time') ? readTime(g('time')) : '';
      const bad = !g('title') ? ['title', 'it needs a name'] : !date ? ['date', 'cannot read the date'] : g('end') && !end ? ['end', 'cannot read the last day'] : end && end < date ? ['end', 'the last day is before the first'] : g('time') && !time ? ['time', 'cannot read the time'] : null;
      if (bad) { toast(bad[1]); inp[bad[0]].focus(); return; }
      let url = g('url'); if (url && !/^[a-z]+:/i.test(url)) url = 'https://' + url;
      close({ title: g('title'), date, end: end === date ? '' : end, time, place: g('place'), city: g('city'), url, note: inp.note.value, appId: sel.value, ...v });
    };
    const btn = (id, text, fn, main) => el('button.btn' + (main ? '.main' : ''), { id, text, type: 'button', onclick: fn });
    const doneBtn = btn('pl-done', '', () => { v.done = !v.done; paintDone(); });
    const paintDone = () => { doneBtn.textContent = v.done ? 'done: yes' : 'done: no'; doneBtn.setAttribute('aria-pressed', String(v.done)); };
    paintDone();
    const openUrl = ev.url ? btn('pl-open', 'open link', () => call('sys.open', { url: ev.url }).catch(() => {})) : null;
    d.append(el('div.btns', {}, fresh ? null : btn('pl-del', 'delete', () => close('delete')), fresh ? null : btn('pl-one', '.ics', () => { const i = itemsIn(ev.date, ev.date).find((x) => x.eventId === ev.id || x.id === ev.id); if (i) sendIcs([i], ev.title); }), openUrl,
      el('span.gap'), doneBtn, btn('pl-cancel', 'cancel', () => close(null)), btn('dlg-ok', fresh ? 'add' : 'save', save, true)));
    setTimeout(() => { inp.title.focus(); inp.title.select(); }, 0);
  }, { wide: true });
  let id = null;
  if (res === 'delete') await removeEvent(ev.id);
  else if (res && fresh && res.into) { if (!(await Gcal.create(res, res.into))) return eventPanel({ ...ev, ...res }, true); }      // not made: what was typed is still there
  else if (res && fresh) { const { into, ...own } = { ...ev, ...res }, made = addEvent(own); id = made.id; reveal(made); }
  else if (res) { const now = eventBy(ev.id); if (now) { Object.assign(now, res); changed(); id = now.id; reveal(now); } }
  if (had && !layerOpen() && S.ui.page === 'planner') { const back = ui.page.querySelector(`[data-fk="${CSS.escape(had)}"]`); if (back) back.focus({ preventScroll: true }); }
  return id;
}

let undoTimer = 0;
async function removeEvent(id) {
  const ev = eventBy(id);
  const there = Gcal.sentTo(ev);
  if (!ev || !(await confirmBox('delete this entry?', `${ev.title || 'untitled'}, ${isIso(ev.date) ? long(ev.date) : 'no date'}${ev.repeat ? '. It repeats: every one of them goes' : ''}${there ? `. It goes from “${there}” too` : ''}`, 'delete'))) return false;
  const at = events().indexOf(ev);
  if (at < 0) return false;
  events().splice(at, 1);
  changed();
  const copy = there ? Gcal.removeSent(ev.cal, ev.title || 'untitled') : null;
  offerUndo(`deleted: ${ev.title || 'untitled'}`, async () => {
    if (eventBy(ev.id)) return;
    if (copy) { const l = await copy(); if (l) ev.cal = l; else delete ev.cal; }
    if (!eventBy(ev.id)) { events().splice(Math.min(at, events().length), 0, ev); changed(); reveal(ev); }
  });
  return true;
}
function offerUndo(text, back) {
  clear(ui.undo).append(el('span', { text }), el('button.btn', { id: 'pl-undo-btn', text: 'undo', title: 'u', onclick: () => { hideUndo(); back(); } }));
  ui.undo.classList.add('on');
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 12000);
}
const hideUndo = () => { clearTimeout(undoTimer); ui.undo.classList.remove('on'); clear(ui.undo); };

// ---- keys ----------------------------------------------------------------------------------------------------------------
function keys(e) {
  if (S.ui.page !== 'planner' || layerOpen() || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  const f = document.activeElement;
  if (f && (f.tagName === 'INPUT' || f.tagName === 'TEXTAREA' || f.tagName === 'SELECT' || f.isContentEditable)) return;
  const v = { 1: 'timeline', 2: 'month', 3: 'agenda', 4: 'sky', t: 'timeline', m: 'month', a: 'agenda', s: 'sky' }[e.key];
  const rows = '.pl-row, .pl-dep, .pl-item, .pl-app, .pl-step, .sk-run, .sk-it, #pl-next';
  const go = () => { e.preventDefault(); };
  if (v) { go(); showView(v); }
  else if (e.key === '/') { go(); ui.q.focus(); ui.q.select(); }
  else if (e.key === 'n') { go(); newEvent(S.ui.planView === 'month' && dayAt ? { date: dayAt } : {}); }
  else if (e.key === 'u' && ui.undo.classList.contains('on')) { go(); $('#pl-undo-btn').click(); }
  else if (e.key === '0') { go(); $('#pl-today') ? $('#pl-today').click() : drawView(true); }
  else if (S.ui.planView === 'timeline' && (e.key === '+' || e.key === '=')) { go(); zoom(-1); }
  else if (S.ui.planView === 'timeline' && e.key === '-') { go(); zoom(1); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    // from row to row, in the column where the focus is
    const side = f && f.closest && f.closest('#pl-left, #pl-view') || ui.leftCol;
    const l = [...side.querySelectorAll(rows)], k = l.indexOf(f), n = l[k < 0 ? 0 : Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { go(); n.focus(); }
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const by = e.key === 'ArrowLeft' ? -1 : 1;
    if (S.ui.planView === 'timeline' && tl) { go(); goTimeline(tlAt + by * tl.per); }
    else if (S.ui.planView === 'month') { go(); const c = ui.view.querySelector(`[data-day="${dayAt}"]`); if (c && f !== c) c.focus(); else stepMonth(by); }
    else if (S.ui.planView === 'sky') { go(); Sky.step(by); drawView(true); }
  }
}
