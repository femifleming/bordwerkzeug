// Applications. The board is Luftlinie's departures board with deadlines in place of flights: one row each, what
// is due next on top, values that flap when they change. The dossier is its flight page: the name typed out, the
// stacked fields, the orange slab with the countdown and the phase cells, and the table of everything about it.
import { S, on, emit, set, notebook, notesIn, saveLib, saveUi, saveNote, call } from './state.js';
import { el, $, clear, row, scramble, typewriter, spaced, toast } from './fx.js';
import { STATUSES, statusOf, TYPES, REQUIREMENTS, TEMPLATES, boardOrder, countdown, daysUntil, fmtDate, parseDate, requirementProgress, uid, noteTitle } from '../core/model.js';
import { countFor } from '../core/text.js';
import { parseCall } from '../core/call.js';
import { ask, menu, panel, confirmBox } from './dialogs.js';
import { setPage, createNote, selectNote, createNotebook, parseLimit, setLimit, deleteNotebook } from './shell.js';

let typedFor = '';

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
  const page = clear($('#page-board'));
  const list = apps();
  const head = el('div', { id: 'board-head' });
  for (const h of ['deadline', 't', 'application', 'organisation', 'kind', 'phs', 'docs', 'words']) head.append(el('span', { text: h }));
  page.append(head);
  if (!list.length) {
    page.append(el('div', { id: 'board-empty', text: 'NO APPLICATIONS YET\nstart one below, or let the app read an open call' }));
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
      const vals = [fmtDate(a.deadline || a.submitted) || '-', gone ? '' : countdown(a.deadline), nb.name, a.org || '-', a.type, st.code];
      vals.forEach((v, i) => { const s = el('span' + (i === 1 && late ? '.late' : '')); r.append(s); if (flap) scramble(s, v, { force: true }); else s.textContent = v; });
      r.append(cells, el('span', { text: prog.words ? spaced(prog.words) : '' }));
      r.addEventListener('click', () => openDossier(nb.id));
      r.addEventListener('contextmenu', (e) => { e.preventDefault(); menu([{ label: 'open dossier', fn: () => openDossier(nb.id) }, { label: 'show its notes', fn: () => showNotes(nb.id) }, { sep: true }, { label: 'delete, notes to trash', fn: () => deleteNotebook(nb.id) }], { x: e.clientX, y: e.clientY }); });
      rows.append(r);
    }
    page.append(rows);
  }
  page.append(el('div', { id: 'board-foot' },
    row('New application', 'opt cmd N', () => newApplication(), { id: 'board-new' }),
    row('New from call text', 'paste an open call', () => fromCall(), { id: 'board-call' })));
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

export function renderDossier(type = false) {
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
    ph.addEventListener('click', () => { a.status = s.id; changed(); });
    phases.append(ph);
  });
  const bigEl = el('div.big', { id: 'dos-count' });
  scramble(bigEl, big, { force: type });
  left.append(s1,
    el('div.slab.s2', { text: a.org || 'organisation' }),
    el('div.slab.s3', { text: [a.type, a.location].filter(Boolean).join(', ') }),
    el('div.slab.s4', {}, bigEl, el('div', { text: over ? (fmtDate(a.deadline) || '') : st.label }),
      el('div.sub', { text: [fmtDate(a.deadline), countdown(a.deadline), `${prog.done}/${prog.total} documents`, prog.words ? spaced(prog.words) + ' words' : ''].filter(Boolean).join('   ') }), phases));

  const right = el('div', { id: 'dos-right' });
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
  const statusRow = row('Phase', st.label, () => { a.status = step(ids, a.status, false); changed(); }, { data: { key: 'status' }, oncontext: () => { a.status = step(ids, a.status, true); changed(); } });
  right.append(nameRow, field('Organisation', 'org'), typeRow, dl, statusRow, field('Place', 'location'), field('Award', 'amount', '$2,500 stipend'), field('Fee', 'fee', 'none'),
    row('Link', a.url ? a.url.replace(/^https?:\/\//, '').slice(0, 44) : '-', (e, r) => { if (a.url && !e.altKey) call('sys.open', { url: a.url }); else editable(r, a.url, (v) => { a.url = v; changed(); }, 'https://'); }, { data: { key: 'url' }, title: a.url ? 'click opens it; alt-click edits' : '', oncontext: (e, r) => editable(r, a.url, (v) => { a.url = v; changed(); }, 'https://') }),
    field('Remarks', 'notes'));
  if (a.submitted) right.append(field('Sent on', 'submitted', '2026-05-14'));
  if (a.folder) right.append(row('Folder', a.folder.replace(/^\/Users\/[^/]+/, '~').slice(-40), async () => { if (!(await call('sys.reveal', { path: a.folder }))) toast('that folder is not there right now (a drive that is not plugged in?)'); }, { data: { key: 'folder' }, title: a.folder }));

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
  }
  right.append(row('Add a document', '+', (e, r) => addRequirementMenu(nb, r), { id: 'dos-add' }));
  right.append(el('div.head', { text: ' ' }));
  right.append(row('Show all notes of this application', String(notesIn(nb.id).length), () => showNotes(nb.id), { id: 'dos-notes' }));
  right.append(row('Read an open call into this application', 'paste', () => fromCall(nb), { id: 'dos-call' }));
  right.append(row('Delete this application', 'notes go to trash', () => deleteNotebook(nb.id), { id: 'dos-delete' }));
  page.append(left, right);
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
function createNoteQuiet(fields) {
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
  if (!into) a.status = 'research';
  const have = new Set(a.requirements.map((r) => r.label.toLowerCase()));
  for (const q of p.requirements) if (!have.has(q.label.toLowerCase())) addRequirement(nb, q.label, { limit: q.limit, note: q.note });
  if (text.trim()) createNoteQuiet({ notebookId: nb.id, title: 'The call', body: text.trim() + '\n' });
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
      el('button.btn.main', { text: into ? 'add to it' : 'create', id: 'dlg-ok', onclick: () => { if (!area.value.trim()) return; close(createFromCall(area.value, parseCall(area.value), into)); } })));
    show();
    area.focus();
  }, { wide: true });
  if (nb) openDossier(nb.id);
  return nb;
}
