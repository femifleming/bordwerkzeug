// Applications. The board is Luftlinie's departures board with deadlines in place of flights: one row each, what
// is due next on top, values that flap when they change. The dossier is its flight page: the name typed out, the
// stacked fields, the orange slab with the countdown and the phase cells, and the table of everything about it.
import { S, on, emit, notebook, notesIn, saveLib, saveUi, saveNote, call } from './state.js';
import { el, $, clear, row, scramble, typewriter, spaced, toast, grow } from './fx.js';
import { STATUSES, todayIso, statusOf, TYPES, REQUIREMENTS, TEMPLATES, boardOrder, countdown, daysUntil, fmtDate, parseDate, requirementProgress, uid, noteTitle } from '../core/model.js';
import { countFor } from '../core/text.js';
import { parseCall } from '../core/call.js';
import * as Plan from '../core/plan.js';
import { fit } from '../core/mind.js';
import { ask, menu, panel, confirmBox } from './dialogs.js';
import { setPage, selectNote, createNotebook, parseLimit, setLimit, deleteNotebook } from './shell.js';
import * as E from './editor.js';
import { keepVersion } from './backup.js';
import { readLink, looksLikeLink, parseTime, review } from './intake.js';

let typedFor = '';
let linkDraft = '';               // what stands in the board's link field, kept while the board is drawn anew
let askNotify = '';               // the application that was just marked as sent: when do they answer?
const fitOpen = new Map();        // document id -> the text from elsewhere that is being looked at, or 'all'

export function init() {
  on('page', (p) => { if (p === 'board') renderBoard(true); if (p === 'dossier') renderDossier(true); });
  on('lib', () => { if (S.ui.page === 'board') renderBoard(); if (S.ui.page === 'dossier') renderDossier(); });
  on('notes', () => { if (S.ui.page === 'board') renderBoard(); if (S.ui.page === 'dossier') renderDossier(); });
}

export const apps = () => boardOrder(S.lib.notebooks);
export const currentApp = () => { const nb = notebook(S.ui.appId); return nb && nb.kind === 'application' ? nb : null; };
const changed = () => { saveLib(); emit('lib'); };

// ---- board ------------------------------------------------------------------------------------------------------
export function renderBoard(flap = false) {
  const host = $('#page-board');
  const typing = document.activeElement && document.activeElement.id === 'board-link';
  const page = clear(host);
  const everything = apps();
  const f = FILTERS[S.ui.boardFilter] ? S.ui.boardFilter : 'all';
  const list = everything.filter(FILTERS[f]);
  if (everything.length) page.append(boardFilter(everything, f));
  const head = el('div', { id: 'board-head' });
  for (const h of ['deadline', 't', 'application', 'organisation', 'kind', 'phs', 'docs', 'words']) head.append(el('span', { text: h }));
  page.append(head);
  if (!list.length && everything.length) page.append(el('div', { id: 'board-empty', text: { open: 'NOTHING OPEN', waiting: 'NOBODY OWES YOU AN ANSWER', past: 'NOTHING DECIDED YET' }[f] || '' }));
  else if (!list.length) {
    page.append(el('div', { id: 'board-empty', text: 'NO APPLICATIONS YET\npaste the link of an open call below, or start one by hand' }));
  } else {
    const rows = el('div', { id: 'board-rows' });
    const nextUp = list.find((a) => { const d = daysUntil(a.app.deadline); return d !== null && d >= 0 && !['sent', 'accepted', 'declined'].includes(a.app.status); });
    for (const nb of list) {
      const a = nb.app, d = daysUntil(a.deadline), st = statusOf(a.status);
      const prog = requirementProgress(nb, S.notes);
      const gone = ['accepted', 'declined'].includes(a.status) || (a.status === 'sent');
      const late = d !== null && d < 0 && !gone;
      const r = el('div.brow' + (gone ? '.gone' : '') + (nb === nextUp ? '.next' : ''), { data: { id: nb.id }, title: nb.name });
      const cells = el('span.cells');
      for (const q of a.requirements.slice(0, 7)) cells.append(el('i' + (q.done ? '.f' : '')));
      const vals = [fmtDate(a.deadline || a.submitted) || (a.rolling ? 'ROLLING' : '-'), gone ? '' : countdown(a.deadline), nb.name, a.org || '-', a.type, st.code];
      vals.forEach((v, i) => { const s = el('span' + (i === 1 && late ? '.late' : '')); r.append(s); if (flap) scramble(s, v, { force: true }); else s.textContent = v; });
      r.append(cells, el('span', { text: prog.words ? spaced(prog.words) : '' }));
      r.addEventListener('click', () => openDossier(nb.id));
      r.addEventListener('contextmenu', (e) => { e.preventDefault(); menu([{ label: 'open dossier', fn: () => openDossier(nb.id) }, { label: 'show its notes', fn: () => showNotes(nb.id) }, { sep: true }, { label: 'delete, notes to trash', fn: () => deleteNotebook(nb.id) }], { x: e.clientX, y: e.clientY }); });
      rows.append(r);
    }
    page.append(rows);
  }
  const link = el('input', { id: 'board-link', type: 'text', spellcheck: 'false', autocomplete: 'off', placeholder: 'paste the link of an open call, return reads it', 'aria-label': 'link of an open call' });
  link.value = linkDraft;
  const go = () => { const v = link.value.trim(); if (v && !v.split(/\s+/).some(looksLikeLink)) { toast('that does not look like a link'); link.focus(); return; } linkDraft = ''; link.value = ''; readLink(v); };
  link.addEventListener('input', () => { linkDraft = link.value; });
  link.addEventListener('paste', (e) => {               // several links, one per line: a single line field would run them together
    const t = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (!/\n/.test(t.trim())) return;
    e.preventDefault();
    link.value = linkDraft = [link.value.trim(), ...t.trim().split(/\s+/)].filter(Boolean).join(' ');
  });
  link.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  page.append(el('div', { id: 'board-foot' },
    el('div', { id: 'board-read' }, link, el('button.btn', { id: 'board-go', type: 'button', text: 'read', onclick: go })),
    row('New application', 'opt cmd N', () => newApplication(), { id: 'board-new' }),
    row('New from call text', 'paste an open call', () => fromCall(), { id: 'board-call' })));
  if (everything.length) page.append(boardStats(flap));
  if (typing) { link.focus(); link.setSelectionRange(link.value.length, link.value.length); }
}

const FILTERS = {
  open: (nb) => !['sent', 'accepted', 'declined'].includes(nb.app.status),
  waiting: (nb) => nb.app.status === 'sent',
  past: (nb) => ['accepted', 'declined'].includes(nb.app.status),
  all: () => true,
};
function boardFilter(everything, f) {
  const bar = el('div', { id: 'board-filter', role: 'group', 'aria-label': 'which applications' });
  for (const k of Object.keys(FILTERS)) {
    const b = el('button.bf' + (k === f ? '.on' : ''), { type: 'button', data: { f: k }, 'aria-pressed': String(k === f) }, el('i'), k, el('small', { text: String(everything.filter(FILTERS[k]).length) }));
    b.addEventListener('click', () => { S.ui.boardFilter = k; saveUi(); renderBoard(true); $(`.bf[data-f="${k}"]`)?.focus(); });
    bar.append(b);
  }
  return bar;
}
// one line of figures: what was sent and what came of it, and the year's months as bars
function boardStats(flap) {
  const s = Plan.stats(S.lib);
  const line = el('div', { id: 'board-stats' });
  const cell = (label, value) => { if (value !== '' && value !== undefined && value !== null) line.append(el('span', { data: { stat: label } }, el('b', { text: String(value) }), ' ' + label)); };
  cell('sent', s.sent); cell('waiting', s.waiting); cell('accepted', s.accepted); cell('declined', s.declined);
  if (s.fees) cell('paid in fees', typeof s.fees === 'number' ? '$' + spaced(s.fees) : s.fees);
  const by = s.byMonth || [], top = Math.max(1, ...by);
  const M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  if (by.some(Boolean)) {
    const bars = el('span.months', { role: 'img', 'aria-label': 'per month: ' + by.map((n, i) => (n ? `${M[i]} ${n}` : '')).filter(Boolean).join(', ') });
    by.forEach((n, i) => bars.append(el('i', { title: `${M[i]}: ${n}`, style: `--h:${n / top}` })));
    line.append(bars);
    if (flap) bars.classList.add('fresh');
  }
  return line;
}

export function openDossier(id) { S.ui.appId = id; saveUi(); typedFor = ''; setPage('dossier'); if (S.ui.page === 'dossier') renderDossier(true); }
function showNotes(id) { S.ui.sel = { type: 'notebook', id }; S.ui.query = ''; saveUi(); setPage('write'); emit('lib'); const first = notesIn(id)[0]; if (first) selectNote(first.id); }

// ---- dossier ----------------------------------------------------------------------------------------------------
// a value that is edited in place: click, type, return
function editable(r, value, commit, placeholder = '') {
  const v = r.querySelector('.v');
  if (!v || r.querySelector('input')) return;
  const inp = el('input.edit', { type: 'text', spellcheck: 'false', placeholder });
  inp.value = value || '';
  v.replaceWith(inp);
  inp.focus(); inp.select();
  let done = false;
  const finish = (ok) => { if (done) return; done = true; if (ok) commit(inp.value.trim()); else renderDossier(); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } e.stopPropagation(); });
  inp.addEventListener('blur', () => finish(true));
  inp.addEventListener('click', (e) => e.stopPropagation());
}

export function setStatus(nb, status) {
  const a = nb.app, was = a.status;
  if (was === status) return;
  a.status = status;
  if (status === 'sent') {
    if (!a.submitted) { a.submitted = todayIso(); a.sentByPhase = true; }
    if (!a.notify && !a.notifyAsked) { askNotify = nb.id; a.notifyAsked = true; }
  } else {
    // stepping back over 'sent' takes the day away again, if it was the app that wrote it
    if (a.sentByPhase && !['accepted', 'declined'].includes(status)) { a.submitted = ''; delete a.sentByPhase; if (askNotify === nb.id) delete a.notifyAsked; }
    if (askNotify === nb.id) askNotify = '';
  }
  changed();
}

export function renderDossier(type = false) {
  const scrolled = type ? 0 : $('#dos-right')?.scrollTop || 0;
  const page = clear($('#page-dossier'));
  let nb = currentApp();
  if (!nb) { nb = apps()[0] || null; if (nb) S.ui.appId = nb.id; }
  if (!nb) {
    page.append(el('div', { id: 'dos-none' }, el('div', {}, 'no application is open\n', row('New application', '+', () => newApplication()), row('New from call text', '+', () => fromCall()))));
    return;
  }
  const a = nb.app, d = daysUntil(a.deadline), st = statusOf(a.status);
  const prog = requirementProgress(nb, S.notes);
  const over = ['sent', 'accepted', 'declined'].includes(a.status);

  const left = el('div', { id: 'dos-left' });
  const s1 = el('div.slab.s1', { id: 'dos-name' });
  if (type || typedFor !== nb.id + nb.name) { typedFor = nb.id + nb.name; typewriter(s1, nb.name); } else s1.textContent = nb.name;
  const big = over ? st.label : d === null ? 'no deadline' : d === 0 ? 'due today' : d > 0 ? `${d} ${d === 1 ? 'day' : 'days'}` : `${-d} ${d === -1 ? 'day' : 'days'} late`;
  const phases = el('div.phases');
  const cur = STATUSES.findIndex((s) => s.id === a.status);
  STATUSES.forEach((s, i) => {
    const ph = el('div.ph' + (i === cur ? '.on' : i < cur && !(s.id === 'accepted' && a.status === 'declined') ? '.past' : ''), { title: s.label, data: { status: s.id } }, el('i'), s.code);
    ph.addEventListener('click', () => setStatus(nb, s.id));
    phases.append(ph);
  });
  const bigEl = el('div.big', { id: 'dos-count' });
  scramble(bigEl, big, { force: type });
  left.append(s1,
    el('div.slab.s2', { text: a.org || 'organisation' }),
    el('div.slab.s3', { text: [a.type, a.location].filter(Boolean).join(', ') }),
    el('div.slab.s4', {}, bigEl, el('div', { text: over ? (fmtDate(a.deadline) || '') : st.label }),
      el('div.sub', { text: [fmtDate(a.deadline), over ? '' : [a.deadlineTime, a.deadlineZone].filter(Boolean).join(' '), a.rolling ? 'rolling' : '', countdown(a.deadline), `${prog.done}/${prog.total} documents`, prog.words ? spaced(prog.words) + ' words' : ''].filter(Boolean).join('   ') }), phases));

  const right = el('div', { id: 'dos-right' });
  if (askNotify === nb.id) right.append(notifyStrip(nb));
  const dateField = (label, key) => {
    const r = row(label, a[key] ? fmtDate(a[key]) : '-', () => editable(r, a[key], (v) => {
      const p = parseDate(v);
      if (p === null) { toast('could not read that date: try 15 jan 2027 or 2027-01-15'); renderDossier(); return; }
      a[key] = p;
      if (key === 'submitted') delete a.sentByPhase;      // a day written by hand stays, whatever the phase
      changed();
    }, '15 jan 2027'), { data: { key } });
    return r;
  };
  const field = (label, key, placeholder = '') => {
    const r = row(label, a[key] || '-', () => editable(r, a[key], (v) => { a[key] = v; changed(); }, placeholder), { data: { key } });
    return r;
  };
  const nameRow = row('Name', nb.name, () => editable(nameRow, nb.name, (v) => { if (v) nb.name = v; changed(); }), { data: { key: 'name' } });
  const dl = row('Deadline', a.deadline ? `${fmtDate(a.deadline)}  ${countdown(a.deadline)}` : '-', () => editable(dl, a.deadline, (v) => {
    const p = parseDate(v);
    if (p === null) { toast('could not read that date: try 15 jan 2027 or 2027-01-15'); renderDossier(); return; }
    a.deadline = p; changed();
  }, '15 jan 2027'), { data: { key: 'deadline' } });
  const step = (list, cur2, back) => list[(list.indexOf(cur2) + (back ? list.length - 1 : 1)) % list.length];
  const typeRow = row('Kind', a.type, () => { a.type = step(TYPES, a.type, false); changed(); }, { data: { key: 'type' }, oncontext: () => { a.type = step(TYPES, a.type, true); changed(); } });
  const ids = STATUSES.map((s) => s.id);
  const statusRow = row('Phase', st.label, () => setStatus(nb, step(ids, a.status, false)), { data: { key: 'status' }, oncontext: () => setStatus(nb, step(ids, a.status, true)) });
  const timeText = [a.deadlineTime, a.deadlineZone].filter(Boolean).join(' ');
  const timeRow = row('Time', timeText || '-', () => editable(timeRow, timeText, (v) => {
    const m = /^(\d{1,2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?|noon|midnight)?\s*(.*)$/i.exec(v);
    const t = parseTime(m[1] || '');
    if (t === null) { toast('could not read that time: try 23:59 ET or 5 pm'); renderDossier(); return; }
    a.deadlineTime = t; a.deadlineZone = m[2].trim(); changed();
  }, '23:59 ET'), { data: { key: 'deadlineTime' } });
  const rollRow = row('Rolling', a.rolling ? 'yes' : 'no', () => { a.rolling = !a.rolling; changed(); }, { data: { key: 'rolling' }, title: 'they read applications as they come in' });
  right.append(nameRow, field('Organisation', 'org'), typeRow, dl, timeRow, rollRow, statusRow, dateField('Opens', 'opens'), dateField('Hear back by', 'notify'), dateField('Stay from', 'starts'), dateField('Stay to', 'ends'));
  for (const c of clashesOf(nb)) right.append(c);
  right.append(field('Place', 'location'), field('Award', 'amount', '$2,500 stipend'), field('Fee', 'fee', 'none'), field('Who can apply', 'eligibility'), field('Contact', 'contact', 'name@place.org'),
    row('Link', a.url ? a.url.replace(/^https?:\/\//, '').slice(0, 44) : '-', (e, r) => { if (a.url && !e.altKey) call('sys.open', { url: a.url }); else editable(r, a.url, (v) => { a.url = v; changed(); }, 'https://'); }, { data: { key: 'url' }, title: a.url ? 'click opens it; alt-click edits' : '', oncontext: (e, r) => editable(r, a.url, (v) => { a.url = v; changed(); }, 'https://') }),
    field('Remarks', 'notes'));
  if (a.submitted) right.append(dateField('Sent on', 'submitted'));
  if (a.folder) right.append(row('Folder', a.folder.replace(/^\/Users\/[^/]+/, '~').slice(-40), async () => { if (!(await call('sys.reveal', { path: a.folder }))) toast('that folder is not there right now (a drive that is not plugged in?)'); }, { data: { key: 'folder' }, title: a.folder }));

  right.append(...theCall(nb), ...inCommon(nb));
  if (!over) right.append(...stepRows(nb));
  right.append(el('div.head', { text: 'Documents' }));
  for (const q of a.requirements) {
    const n = q.noteId ? S.notes.get(q.noteId) : null;
    let val = q.note || '';
    let isOver = false;
    if (n && !n.trashed) {
      const lim = n.limit || q.limit;
      const count = countFor(n.body, lim ? lim.unit : 'words');
      isOver = !!(lim && count > lim.n);
      val = lim ? `${spaced(count)}/${spaced(lim.n)} ${lim.unit === 'words' ? 'w' : 'c'}` : `${spaced(count)} w`;
    } else if (q.limit) val = `0/${spaced(q.limit.n)} ${q.limit.unit === 'words' ? 'w' : 'c'}`;
    const r = el('div.row.act.req' + (q.done ? '.done' : ''), { data: { req: q.id } });
    const box = el('span.box', { title: 'done' });
    box.addEventListener('click', (e) => { e.stopPropagation(); q.done = !q.done; changed(); });
    const x = el('span.x', { text: 'remove', title: 'take this document off the list (its note stays)' });
    x.addEventListener('click', (e) => { e.stopPropagation(); a.requirements = a.requirements.filter((y) => y !== q); changed(); });
    const v = el('span.v' + (isOver ? '.over' : ''), { text: val || 'open' });
    v.addEventListener('click', (e) => { e.stopPropagation(); editable(r, q.limit ? `${q.limit.n} ${q.limit.unit}` : '', (s) => { const lim = parseLimit(s); q.limit = lim; if (n) setLimit(n, lim); else changed(); }, '500 words'); });
    r.append(el('span.l', {}, box, q.label), x, v);
    r.addEventListener('click', () => openRequirement(nb, q));
    right.append(r);
    if (!q.done && !over) right.append(...fitRows(nb, q));
  }
  right.append(row('Add a document', '+', (e, r) => addRequirementMenu(nb, r), { id: 'dos-add' }));
  right.append(el('div.head', { text: ' ' }));
  right.append(row('Show all notes of this application', String(notesIn(nb.id).length), () => showNotes(nb.id), { id: 'dos-notes' }));
  right.append(row('Read an open call into this application', 'paste', () => fromCall(nb), { id: 'dos-call' }));
  right.append(row('Delete this application', 'notes go to trash', () => deleteNotebook(nb.id), { id: 'dos-delete' }));
  page.append(left, right);
  right.scrollTop = scrolled;
  if (type) grow(left);
}

// marked as sent: one question, once, that can be left unanswered
function notifyStrip(nb) {
  const inp = el('input', { id: 'dos-notify', type: 'text', spellcheck: 'false', placeholder: '15 mar 2027', 'aria-label': 'when do they answer' });
  const done = (v) => { askNotify = ''; if (v) nb.app.notify = v; changed(); };
  const save = () => { const p = parseDate(inp.value); if (!p) { toast('could not read that date: try 15 mar 2027'); inp.focus(); return; } done(p); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { e.preventDefault(); done(''); } e.stopPropagation(); });
  return el('div.dos-ask', { id: 'dos-ask' }, el('div', { text: `Sent on ${fmtDate(nb.app.submitted).toLowerCase()}. When do they answer?` }),
    el('div.in-line', {}, inp, el('button.btn', { type: 'button', id: 'dos-notify-ok', text: 'save', onclick: save }), el('button.btn', { type: 'button', id: 'dos-notify-no', text: 'they do not say', onclick: () => done('') })));
}

// two stays, shows or journeys on the same days
function clashesOf(nb) {
  let all = [];
  try { all = Plan.clashes(S.lib) || []; } catch (e) { all = []; }
  const mine = (x) => x && (x.appId === nb.id || x.id === nb.id);
  return all.filter((c) => mine(c.a) || mine(c.b)).map((c) => {
    const o = mine(c.a) ? c.b : c.a;
    const span = c.from === c.to ? fmtDate(c.from) : `${fmtDate(c.from)} to ${fmtDate(c.to)}`;
    return el('div.dos-clash', { data: { clash: o.id || o.eventId || o.appId || '' } }, el('b', { text: 'clash' }), ` with ${o.title || o.name}, ${span.toLowerCase()}`);
  });
}

// the text of the call as it was read, and the way to read it again
const callNotes = (nb) => notesIn(nb.id).filter((n) => /^the call\b/i.test(n.title || '')).sort((x, y) => (y.created || 0) - (x.created || 0));
function theCall(nb) {
  const list = callNotes(nb), a = nb.app;
  const link = (a.callRead && a.callRead.url) || a.url || '';
  if (!list.length && !link) return [];
  const out = [el('div.head', { text: 'The call' })];
  list.forEach((n, i) => { if (i < 3) out.push(row(i ? 'An older reading' : 'Open the saved text', fmtDate(todayIso(new Date(n.created))).toLowerCase(), () => showNote(nb, n), { id: i ? '' : 'dos-calltext', data: { note: n.id } })); });
  if (link) out.push(row('Read the link again', 'shows what changed', () => readLink(link, nb), { id: 'dos-again', title: link }));
  return out;
}
// what the call and your own texts both speak of. Words in common, not chances
function inCommon(nb) {
  const call = callNotes(nb)[0];
  if (!call) return [];
  const home = new Map(S.lib.notebooks.map((b) => [b.id, b.kind]));
  const texts = [...S.notes.values()].filter((n) => !n.trashed && n.mode !== 'code' && n.notebookId !== nb.id && ['materials', 'application'].includes(home.get(n.notebookId)) && !/^the call\b/i.test(n.title || ''));
  const f = fit(call.body, texts);
  if (!f) return [];
  const out = [el('div.head', { text: 'You and this call' })];
  out.push(el('div.hint', { id: 'dos-fit', text: f.shared.length ? 'Both speak of: ' + f.shared.slice(0, 10).join(', ') : 'Your texts share hardly a word with this call.' }));
  if (f.missing.length) out.push(el('div.hint', { id: 'dos-unsaid', text: 'Only the call says: ' + f.missing.slice(0, 8).join(', ') }));
  for (const t of f.texts.slice(0, 3)) { const n = S.notes.get(t.id); out.push(row(n.title || 'untitled', t.words.slice(0, 3).join(', '), () => { S.ui.query = ''; setPage('write'); selectNote(n.id, { reveal: true }); }, { data: { fitnote: n.id } })); }
  return out;
}
function showNote(nb, n) { S.ui.sel = { type: 'notebook', id: nb.id }; S.ui.query = ''; setPage('write'); emit('notes'); selectNote(n.id); }

// the way back from the deadline, one row per step. A date typed here is kept in app.steps and wins from then on.
function stepRows(nb) {
  let list = [];
  try { list = Plan.steps(nb, S.notes, todayIso()) || []; } catch (e) { list = []; }
  if (!list.length) return [];
  const a = nb.app;
  const out = [el('div.head', { text: 'Steps' })];
  for (const s of list) {
    const late = !s.done && daysUntil(s.date) < 0;
    const r = row(s.label[0].toUpperCase() + s.label.slice(1), '', () => editable(r, s.moved ? s.date : fmtDate(s.date).toLowerCase(), (v) => {
      const p = parseDate(v);
      if (p === null) { toast('could not read that date: try 15 jan 2027'); renderDossier(); return; }
      if (p === s.date) { renderDossier(); return; }
      a.steps = { ...(a.steps || {}) };
      if (p) a.steps[s.id] = p; else delete a.steps[s.id];
      changed();
    }, 'empty: the app picks the day'), { cls: 'step' + (s.done ? '.done' : ''), vcls: late ? 'over' : '', data: { step: s.id }, title: s.moved ? 'moved by you; empty it to let the app pick the day' : 'click to move it' });
    r.querySelector('.v').textContent = s.done ? 'done' : `${s.moved ? 'set  ' : ''}${fmtDate(s.date).toLowerCase()}  ${countdown(s.date)}`;
    out.push(r);
  }
  return out;
}

// ---- what is written already ------------------------------------------------------------------------------------------
// titles that mean the same document; the longest name that stands in a title decides
const SAME = [['artist statement', 'artistic statement', 'statement', 'artist statements'], ['project proposal', 'proposal', 'project description', 'project statement', 'project plan', 'research proposal', 'statement of intent', 'statement of interest', 'statement of purpose', 'letter of intent'],
  ['cover letter', 'motivation letter', 'motivation', 'letter of motivation'], ['bio', 'biography', 'bios'], ['cv', 'c v', 'curriculum vitae', 'resume', 'résumé'], ['work samples', 'work sample', 'portfolio', 'documentation'],
  ['image list', 'image descriptions', 'work sample descriptions', 'inventory list'], ['budget'], ['timeline', 'schedule', 'work plan', 'workplan'], ['references', 'reference', 'recommendations'], ['website and links', 'links', 'website']];
const plainTitle = (s) => ' ' + String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
const kindOf = (title) => {
  const t = plainTitle(title);
  let best = -1, len = 0;
  SAME.forEach((names, i) => { for (const n of names) if (n.length > len && t.includes(' ' + n + ' ')) { best = i; len = n.length; } });
  return best;
};
// words of one's own: the headings and hints of a template are not writing
const written = (body) => countFor(String(body || '').replace(/^#.*$/gm, ''), 'words');
export function fitting(nb, q) {
  const own = q.noteId ? S.notes.get(q.noteId) : null;
  const kind = kindOf(q.label), plain = plainTitle(q.label);
  const lim = (own && own.limit) || q.limit || null;
  const unit = lim ? lim.unit : 'words';
  const out = [];
  for (const n of S.notes.values()) {
    if (n.trashed || n === own || n.notebookId === nb.id || n.mode === 'code') continue;
    const home = notebook(n.notebookId);
    if (!home || (home.kind !== 'materials' && home.kind !== 'application')) continue;
    if (/^the call\b/i.test(n.title || '')) continue;
    if (kind >= 0 ? kindOf(n.title) !== kind : !plainTitle(n.title).includes(plain)) continue;
    if (written(n.body) < 8 || (own && own.body === n.body)) continue;
    const count = countFor(n.body, unit);
    out.push({ note: n, from: home.name, count, unit, limit: lim ? lim.n : 0, fits: !lim || count <= lim.n });
  }
  return out.sort((x, y) => y.fits - x.fits || (y.note.modified || 0) - (x.note.modified || 0));
}
function fitRows(nb, q) {
  const list = fitting(nb, q);
  if (!list.length) return [];
  const own = q.noteId ? S.notes.get(q.noteId) : null;
  const begun = own && !own.trashed && written(own.body) >= 8;
  const open = fitOpen.get(q.id) || '';
  const u = (x) => (x === 'chars' ? 'c' : 'w');
  const out = [];
  const draw = () => renderDossier();
  const most = open ? list.length : begun ? 0 : 2;
  for (const f of list.slice(0, most)) {
    const looking = open === f.note.id;
    const r = el('div.fit', { data: { fit: q.id, note: f.note.id } }, el('span.fit-t', { text: f.note.title || 'untitled', title: f.note.title }), el('span.fit-f', { text: f.from }),
      el('span.fit-n' + (f.fits ? '' : '.over'), { text: f.limit ? `${spaced(f.count)}/${spaced(f.limit)} ${u(f.unit)}` : `${spaced(f.count)} ${u(f.unit)}` }),
      el('button.fit-b', { type: 'button', text: looking ? 'close' : 'look', 'aria-label': (looking ? 'close ' : 'look at ') + f.note.title, onclick: () => { fitOpen.set(q.id, looking ? 'all' : f.note.id); draw(); } }),
      el('button.fit-b.use', { type: 'button', text: 'use a copy', 'aria-label': 'use a copy of ' + f.note.title, onclick: () => useCopy(nb, q, f.note) }));
    out.push(r);
    if (looking) out.push(el('div.peek', { text: f.note.body }));
  }
  if (list.length > most || open) out.push(el('button.fit-more', { type: 'button', data: { more: q.id }, text: open ? 'fewer' : begun ? `${list.length} written elsewhere` : `${list.length - most} more`, onclick: () => { if (open) fitOpen.delete(q.id); else fitOpen.set(q.id, 'all'); draw(); } }));
  return out;
}
// a copy of a text goes into the document's own note. What stood there is kept as a version first.
export async function useCopy(nb, q, src) {
  let n = q.noteId ? S.notes.get(q.noteId) : null;
  if (n && n.trashed) n.trashed = false;
  if (!n) { n = createNoteQuiet({ notebookId: nb.id, title: q.label, body: '', limit: q.limit ? { ...q.limit } : null }); q.noteId = n.id; }
  try { if (n.body.trim() && n.body !== src.body) { const ts = Date.now(); await keepVersion(n.id, { ts, auto: false, label: 'before the copy of ' + (src.title || 'untitled'), title: n.title, body: n.body, words: countFor(n.body, 'words') }); n.lastVersion = ts; n.versionedLen = n.body.length; } } catch (e) { toast('the text that was there could not be kept, so nothing was copied'); return false; }
  writeInto(n, src.body);
  fitOpen.delete(q.id);
  await saveNote(n, { now: true });
  changed(); emit('notes');
  toast('copied into ' + (n.title || q.label) + (n.limit && countFor(n.body, n.limit.unit) > n.limit.n ? ', over its limit' : ''));
  return true;
}
// puts a text into a note through the editor, so that cmd-Z in that note keeps working on the right letters
export function writeInto(n, body) {
  if (n.body === body) return;
  const was = S.ui.noteId;
  if (was !== n.id) { S.ui.noteId = n.id; }
  E.load();
  E.setText(body);
  n.body = body;
  if (was !== n.id) { S.ui.noteId = was; E.load(); }
}

// ---- documents an application asks for -------------------------------------------------------------------------------
export function addRequirement(nb, label, { limit = null, note = '', makeNote = true } = {}) {
  const preset = REQUIREMENTS.find((r) => r.label.toLowerCase() === label.toLowerCase());
  const q = { id: uid(), label, noteId: '', limit, done: false, note };
  if (makeNote && preset && preset.template) {
    const t = TEMPLATES.find((x) => x.id === preset.template);
    const lim = limit || (t.limit ? { ...t.limit } : null);
    const n = createNoteQuiet({ notebookId: nb.id, title: `${label}`, body: t.body, limit: lim });
    q.noteId = n.id; q.limit = lim;
  }
  nb.app.requirements.push(q);
  changed();
  return q;
}
// a note made in the background: nothing on screen changes
export function createNoteQuiet(fields) {
  const now = Date.now();
  const n = { id: uid(), tags: [], pinned: false, created: now, modified: now, limit: null, prompt: '', trashed: false, ignored: [], caret: [0, 0], scroll: 0, title: '', body: '', ...fields };
  S.notes.set(n.id, n);
  saveNote(n, { touch: false, now: true });
  return n;
}
function addRequirementMenu(nb, at) {
  const have = new Set(nb.app.requirements.map((r) => r.label.toLowerCase()));
  const items = REQUIREMENTS.filter((r) => !have.has(r.label.toLowerCase())).map((r) => ({ label: r.label, hint: r.template ? 'with a note' : '', fn: () => { addRequirement(nb, r.label); emit('notes'); } }));
  items.push({ sep: true }, { label: 'something else…', fn: async () => { const r = await ask({ title: 'Add a document', fields: [{ key: 'label', label: 'What do they ask for?', value: '' }, { key: 'limit', label: 'Limit', value: '', placeholder: '500 words; empty for none' }] }); if (r && r.label.trim()) { addRequirement(nb, r.label.trim(), { limit: parseLimit(r.limit) }); emit('notes'); } } });
  menu(items, at);
}
export function openRequirement(nb, q) {
  let n = q.noteId ? S.notes.get(q.noteId) : null;
  if (n && n.trashed) { n.trashed = false; saveNote(n, { touch: false }); }
  if (!n) {
    n = createNoteQuiet({ notebookId: nb.id, title: q.label, body: '', limit: q.limit ? { ...q.limit } : null });
    q.noteId = n.id; saveLib();
  }
  S.ui.sel = { type: 'notebook', id: nb.id }; S.ui.query = '';
  setPage('write');
  emit('notes');
  selectNote(n.id);
}

// ---- starting an application --------------------------------------------------------------------------------------
// the text of a call goes into a note. A second reading makes a second note with the day in its title.
export function addCallText(nb, text, url = '') {
  const day = fmtDate(todayIso()).toLowerCase();
  const titles = new Set(notesIn(nb.id).map((n) => (n.title || '').toLowerCase()));
  let title = 'The call';
  if (callNotes(nb).length) { title = `The call, ${day}`; for (let i = 2; titles.has(title.toLowerCase()); i++) title = `The call, ${day} (${i})`; }
  return createNoteQuiet({ notebookId: nb.id, title, body: (url ? `-- read from ${url} on ${day}\n\n` : '') + text.trim() + '\n' });
}

export async function newApplication() {
  const r = await ask({ title: 'New application', ok: 'create', fields: [
    { key: 'name', label: 'Name', value: '', placeholder: 'Harbor Light Residency' },
    { key: 'org', label: 'Organisation', value: '' },
    { key: 'deadline', label: 'Deadline', value: '', placeholder: '15 jan 2027' },
  ], note: 'You can fill in everything else on its dossier page.' });
  if (!r || !r.name.trim()) return null;
  const nb = createNotebook(r.name.trim(), 'application', { org: r.org.trim(), deadline: parseDate(r.deadline) || '' });
  openDossier(nb.id);
  return nb;
}

// what was read from a call becomes an application: fields, documents with limits and notes, and the call itself
export function createFromCall(text, parsed, into = null) {
  const p = parsed || parseCall(text);
  const nb = into || createNotebook(p.name || 'New application', 'application');
  const a = nb.app;
  if (p.deadline) a.deadline = p.deadline;
  if (p.fee) a.fee = p.fee;
  if (p.amount) a.amount = p.amount;
  if (p.url) a.url = p.url;
  // the rest only where nothing stands yet
  for (const k of ['org', 'location', 'deadlineTime', 'deadlineZone', 'rolling', 'opens', 'notify', 'starts', 'ends', 'eligibility']) if (p[k] && !a[k]) a[k] = p[k];
  if (p.email && !a.contact) a.contact = p.email;
  if (!into && TYPES.includes(p.type)) a.type = p.type;
  if (!into) a.status = 'research';
  const have = new Set(a.requirements.map((r) => r.label.toLowerCase()));
  for (const q of p.requirements) if (!have.has(q.label.toLowerCase())) addRequirement(nb, q.label, { limit: q.limit, note: q.note });
  if (text.trim()) addCallText(nb, text);
  changed(); emit('notes');
  return nb;
}

export async function fromCall(into = null) {
  let clip = '';
  try { clip = await call('sys.clipboard'); } catch (e) { clip = ''; }
  const start = clip && clip.length > 200 && /deadline|appl|residen|grant|submit/i.test(clip) ? clip : '';
  const nb = await panel(into ? 'Read an open call into ' + into.name : 'New application from call text', (body, close, dialog) => {
    const area = el('textarea', { placeholder: 'paste the text of the open call here', spellcheck: 'false', id: 'call-text' });
    area.value = start;
    const out = el('div', { id: 'call-out' });
    const show = () => {
      clear(out);
      const p = parseCall(area.value);
      if (!area.value.trim()) { out.append(el('div.hint', { text: 'The app looks for the deadline, the fee, the award, and each document they ask for with its word limit.\nYou can correct everything afterwards.', style: 'padding-left:12px' })); return p; }
      out.append(row('Name', p.name || '-'), row('Deadline', p.deadline ? `${fmtDate(p.deadline)}  ${countdown(p.deadline)}` : 'not found'), row('Award', p.amount || '-'), row('Fee', p.fee || '-'), row('Link', p.url || '-'));
      for (const q of p.requirements) out.append(row(q.label, q.limit ? `${q.limit.n} ${q.limit.unit}` : q.note || 'no limit found'));
      if (!p.requirements.length) out.append(el('div.hint', { text: 'no documents recognised', style: 'padding-left:12px' }));
      return p;
    };
    area.addEventListener('input', show);
    body.append(area, out);
    dialog.append(el('div.btns', {}, el('button.btn', { text: 'cancel', onclick: () => close(null) }),
      el('button.btn', { text: 'look it over first', id: 'call-review', onclick: () => { if (area.value.trim()) close({ look: area.value }); } }),
      el('button.btn.main', { text: into ? 'add to it' : 'create', id: 'dlg-ok', onclick: () => { if (!area.value.trim()) return; if (looksLikeLink(area.value)) { close({ link: area.value }); return; } close(createFromCall(area.value, parseCall(area.value), into)); } })));
    show();
    area.focus();
  }, { wide: true });
  if (nb && nb.link) return readLink(nb.link, into);
  if (nb && nb.look) return review(parseCall(nb.look), nb.look, { url: '', title: '', site: '' }, into);
  if (nb) openDossier(nb.id);
  return nb;
}
