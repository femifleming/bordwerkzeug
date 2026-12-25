// The frame around the writing: the header with its tabs, the sidebar of notebooks and applications, the list of
// notes, the footer. And every operation on notes and notebooks, so that menus, clicks and the palette all go
// through the same few functions.
import { saveNotebook } from './backup.js';
import { S, on, emit, note, set, notebook, byKind, liveNotes, notesIn, allTags, saveNote, saveLib, saveUi, call, limitState, noteTitle, flush } from './state.js';
import { el, $, clear, row, scramble, fmtWhen, fmtTime, spaced, toast, bar, rise, blockwipe, crosshair, motion } from './fx.js';
import { newNote, newNotebook, search, hitSnippet, countdown, daysUntil, boardOrder, TEMPLATES, fileName } from '../core/model.js';
import { snippet, countFor, clean, isOrca, looksLikeCode } from '../core/text.js';
import { menu, ask, confirmBox } from './dialogs.js';
import * as E from './editor.js';
import * as Organise from './organise.js';

export const PAGES = ['write', 'planner', 'board', 'dossier', 'review', 'setup', 'organise', 'ask'];

export function init() {
  const tabs = $('#tabs');
  PAGES.forEach((p, i) => tabs.append(el('button.tab', { text: p, data: { page: p, n: i + 1 }, onclick: () => setPage(p) })));
  const search$ = $('#search');
  search$.addEventListener('input', () => { S.ui.query = search$.value; saveUi(); renderList(); });
  search$.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { search$.value = ''; S.ui.query = ''; saveUi(); renderList(); E.focus(); }
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); const first = visibleNotes()[0]; if (first) { selectNote(first.id); E.focus(); } }
  });
  $('#sort').onclick = () => { const order = ['modified', 'created', 'title']; S.ui.sort = order[(order.indexOf(S.ui.sort) + 1) % order.length]; saveUi(); renderList(); };

  on('notes', () => { renderSidebar(); renderList(); });
  on('lib', () => { renderSidebar(); renderList(); });
  on('sorted', renderSidebar);
  on('note-meta', (n) => { updateCard(n); headerStatus(); });
  on('issues', headerStatus);
  on('saved', headerStatus);
  on('move-menu', (n, at) => moveMenu(n, at));
  on('open-link', (title) => openLink(title));
  on('ask-limit', (n) => askLimit(n));
  setInterval(headerStatus, 30000);
  // while the window is not the one in use, nothing flows
  const away = () => document.body.classList.toggle('away', !document.hasFocus());
  window.addEventListener('blur', away); window.addEventListener('focus', away);
  // the board is a table: the crosshair says which line and which column you are on
  const board = $('#page-board');
  crosshair(board, (x, y, e) => {
    const r = e.target.closest && e.target.closest('.brow');
    if (!r) return null;
    const box = board.getBoundingClientRect(), hr = $('#board-head').getBoundingClientRect();
    const atY = r.getBoundingClientRect().bottom - box.top - 1, end = $('#board-rows').getBoundingClientRect().bottom;
    board.style.setProperty('--cross-top', `${hr.top - box.top}px`);              // the lines keep to the table: not over what stands above its head or below its rows
    board.style.setProperty('--cross-h', `${end - hr.top}px`);
    if (r.classList.contains('next')) return { x: '', y: '', atX: 0, atY };
    const head = [...$('#board-head').children].find((h) => x < h.offsetLeft + h.offsetWidth);
    return { x: head ? head.textContent : '', y: r.children[1].textContent || r.children[0].textContent, atX: head ? head.offsetLeft + 5 : x, atY };
  });
}
// how a page comes in: uncovered in blocks, its lines rising one after another. The writing page just appears.
const ARRIVE = { board: '#page-board .brow', dossier: '#dos-left .slab', setup: '#page-setup .row', organise: '#org-list .org-row' };
function arrive(p) {
  if (!motion() || p === 'write') return;
  blockwipe($('#page-' + p));
  if (ARRIVE[p]) rise(document.querySelectorAll(ARRIVE[p]));
}

// ---- pages ----------------------------------------------------------------------------------------------------
export function setPage(p) {
  if (!PAGES.includes(p)) return;
  const was = S.ui.page;
  S.ui.page = p;
  for (const s of document.querySelectorAll('.page')) { s.classList.toggle('on', s.id === 'page-' + p); s.classList.remove('under'); }
  if (p === 'review') $('#page-write').classList.add('under');
  for (const t of $('#tabs').children) t.classList.toggle('on', t.dataset.page === p);
  $('#h-pill').textContent = `${PAGES.indexOf(p) + 1}/${PAGES.length}`;
  saveUi();
  emit('page', p, was);
  headerStatus(); renderFooter(); headerLine();
  if (was !== p) arrive(p);
  if (p === 'write') { E.renderLine(); requestAnimationFrame(() => { emit('layout'); }); }
}

function headerLine() {
  if (S.ui.page === 'write') { E.renderLine(); return; }
  const tab = [...$('#tabs').children].find((t) => t.dataset.page === S.ui.page);
  const line = $('#hline');
  line.classList.remove('over');
  if (tab) { line.style.left = tab.offsetLeft + 'px'; line.style.width = tab.offsetWidth + 'px'; }
}

export function headerStatus() {
  const n = note();
  $('#h-note').textContent = n ? noteTitle(n) : '';
  const hi = $('#h-issues');
  const count = S.issues.length;
  hi.classList.toggle('has', count > 0);
  scramble(hi, n ? (count ? `${count} ${count === 1 ? 'mark' : 'marks'}` : 'clean') : '');
  $('#h-saved').textContent = S.savedAt ? 'saved ' + fmtTime(S.savedAt) : '';
}

export function renderFooter() {
  if (S.ui.page === 'write') { E.renderFooter(); return; }
  const apps = boardOrder(S.lib.notebooks);
  const next = apps.find((a) => { const d = daysUntil(a.app.deadline); return d !== null && d >= 0 && !['sent', 'accepted', 'declined'].includes(a.app.status); });
  $('#f-left').textContent = S.info.dataDir.replace(/^\/Users\/[^/]+/, '~');
  $('#f-mid').textContent = `${liveNotes().length} notes  ${apps.length} ${apps.length === 1 ? 'application' : 'applications'}` + (next ? `  next ${next.name} ${countdown(next.app.deadline)}` : '');
  $('#f-right').textContent = 'Flugschreiber ' + S.info.version;
}

// ---- which notes are showing -----------------------------------------------------------------------------------
export function visibleNotes() {
  const sel = S.ui.sel;
  let list;
  if ((S.ui.query || '').trim()) return search(liveNotes(), S.ui.query);
  if (sel.type === 'trash') list = [...S.notes.values()].filter((n) => n.trashed);
  else if (sel.type === 'notebook') list = notesIn(sel.id);
  else if (sel.type === 'tag') list = liveNotes().filter((n) => (n.tags || []).includes(sel.id));
  else if (sel.type === 'pinned') list = liveNotes().filter((n) => n.pinned);
  else if (sel.type === 'patches') list = liveNotes().filter((n) => n.mode === 'code');
  else list = liveNotes();
  const key = S.ui.sort;
  const cmp = key === 'title' ? (a, b) => noteTitle(a).localeCompare(noteTitle(b)) : key === 'created' ? (a, b) => b.created - a.created : (a, b) => b.modified - a.modified;
  return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a, b));
}

function selTitle() {
  const s = S.ui.sel;
  if ((S.ui.query || '').trim()) return 'found';
  if (s.type === 'notebook') return (notebook(s.id) || { name: '?' }).name.toLowerCase();
  if (s.type === 'tag') return '#' + s.id;
  return { all: 'all notes', pinned: 'pinned', patches: 'patches', trash: 'trash' }[s.type] || 'notes';
}

export function select(type, id = '') {
  S.ui.sel = { type, id };
  if (S.ui.query) { S.ui.query = ''; $('#search').value = ''; }
  saveUi();
  renderSidebar(); renderList();
  const list = visibleNotes();
  if (!list.some((n) => n.id === S.ui.noteId)) selectNote(list[0] ? list[0].id : '');
}

export function selectNote(id, { reveal = false } = {}) {
  if (reveal) {
    const n = S.notes.get(id);
    if (n && !visibleNotes().some((x) => x.id === id)) { S.ui.sel = n.trashed ? { type: 'trash', id: '' } : { type: 'notebook', id: n.notebookId }; S.ui.query = ''; $('#search').value = ''; renderSidebar(); }
  }
  if (S.ui.noteId === id && E.ed.text === (note() ? note().body : '')) { renderList(); return; }
  S.ui.noteId = id;
  saveUi();
  E.load();
  renderList();
  headerStatus();
  emit('note', note());
}

// ---- sidebar ----------------------------------------------------------------------------------------------------
export function renderSidebar() {
  const sb = clear($('#sidebar'));
  const sel = S.ui.sel;
  const is = (type, id = '') => sel.type === type && (sel.id || '') === id && !(S.ui.query || '').trim();
  const live = liveNotes();
  const add = (label, value, type, id, opts = {}) => {
    const r = row(label, value, () => select(type, id), { cls: is(type, id) ? 'on' : '', ...opts, data: { sel: type + ':' + (id || '') } });
    sb.append(r);
    return r;
  };
  sb.append(row('new note', 'cmd N', () => createNote(), { id: 'sb-new' }));
  sb.append(row('quick thought', 'shift cmd N', () => quickThought()));
  sb.append(el('div.cap', { text: 'notes' }));
  const inbox = byKind('inbox');
  add('Inbox', String(notesIn(inbox.id).length), 'notebook', inbox.id);
  add('All notes', String(live.length), 'all', '');
  const pinned = live.filter((n) => n.pinned).length;
  if (pinned) add('Pinned', String(pinned), 'pinned', '');
  const patches = live.filter((n) => n.mode === 'code').length;
  if (patches) add('Patches', String(patches), 'patches', '');

  sb.append(el('div.cap', { text: 'applications' }));
  for (const nb of boardOrder(S.lib.notebooks)) {
    const d = daysUntil(nb.app.deadline);
    const over = ['sent', 'accepted', 'declined'].includes(nb.app.status);
    add(nb.name, over ? nb.app.status : countdown(nb.app.deadline) || 'no date', 'notebook', nb.id,
      { vcls: !over && d !== null && d <= 14 ? (d < 0 ? 'late' : 'due') : '', oncontext: (e) => notebookMenu(nb, e), title: nb.name });
  }
  sb.append(row('new application', '+', () => emit('command', 'newApplication'), { id: 'sb-newapp' }));

  sb.append(el('div.cap', { text: 'notebooks' }));
  const mat = byKind('materials');
  add(mat.name, String(notesIn(mat.id).length), 'notebook', mat.id, { title: 'your reusable texts: bio, statement, CV' });
  for (const nb of S.lib.notebooks.filter((n) => n.kind === 'notebook')) add(nb.name, String(notesIn(nb.id).length), 'notebook', nb.id, { oncontext: (e) => notebookMenu(nb, e) });
  sb.append(row('new notebook', '+', () => emit('command', 'newNotebook'), { id: 'sb-newnb' }));

  // what the organiser made of the notes; a click opens the section on its page
  if (S.lib.sortedAt) {
    sb.append(el('div.cap', { text: 'sorted' }));
    for (const s of Organise.sections()) if (!s.hidden && s.count) sb.append(row(s.name, String(s.count), () => Organise.openSection(s.id), { title: s.about, data: { sorted: s.id } }));
  }

  const tags = allTags();
  if (tags.length) {
    sb.append(el('div.cap', { text: 'tags' }));
    for (const [t, c] of tags) add('#' + t, String(c), 'tag', t);
  }
  const trash = [...S.notes.values()].filter((n) => n.trashed).length;
  if (trash) { sb.append(el('div.cap', { text: ' ' })); add('Trash', String(trash), 'trash', '', { oncontext: (e) => menu([{ label: 'empty the trash', fn: emptyTrash }], { x: e.clientX, y: e.clientY }) }); }
}

function notebookMenu(nb, e) {
  const items = [
    { label: 'rename', fn: () => renameNotebook(nb) },
    nb.kind === 'application' ? { label: 'open dossier', fn: () => { S.ui.appId = nb.id; setPage('dossier'); } } : { label: 'make it an application', fn: () => { nb.kind = 'application'; nb.app = newNotebook('', 'application').app; saveLib(); emit('lib'); S.ui.appId = nb.id; setPage('dossier'); } },
    { label: 'save this notebook to a file…', fn: () => saveNotebook(nb.id) },
    { sep: true },
    { label: 'delete, notes to trash', fn: () => deleteNotebook(nb.id) },
  ];
  menu(items, { x: e.clientX, y: e.clientY });
}

// ---- list -------------------------------------------------------------------------------------------------------
function card(n) {
  const q = (S.ui.query || '').trim();
  const nb = notebook(n.notebookId);
  const ls = limitState(n);
  const patch = n.mode === 'code';
  const words = patch ? 0 : countFor(n.body, 'words');
  const showNb = q || ['all', 'tag', 'pinned', 'patches', 'trash'].includes(S.ui.sel.type);
  const c = el('div.card' + (n.id === S.ui.noteId ? '.on' : ''), { data: { id: n.id } },
    el('div.t', {}, n.pinned ? el('span.pin', { text: '● ' }) : null, noteTitle(n)),
    el('div.s', { text: q ? hitSnippet(n, q) : snippet(n.body, 110) }),
    el('div.m', {},
      el('span', { text: fmtWhen(n.modified) }),
      ls ? el('span' + (ls.over ? '.over' : ''), { text: `${spaced(ls.count)}/${spaced(ls.max)} ${ls.unit === 'words' ? 'w' : 'c'}` }) : patch ? el('span.patch', { text: 'patch  ' + spaced(n.body.length) + ' c' }) : el('span', { text: spaced(words) + ' w' }),
      showNb && nb ? el('span', { text: nb.name.toLowerCase() }) : null,
      (n.tags || []).length ? el('span', { text: n.tags.map((t) => '#' + t).join(' ') }) : null),
    ls ? bar(ls.pct * 100, ls.over ? 'red' : '') : null);
  c.addEventListener('click', () => { selectNote(n.id); });
  c.addEventListener('dblclick', () => E.focus());
  c.addEventListener('contextmenu', (e) => { e.preventDefault(); noteMenu(n, { x: e.clientX, y: e.clientY }); });
  return c;
}

export function renderList() {
  const cards = clear($('#cards'));
  const list = visibleNotes();
  $('#list-title').textContent = `${selTitle()}  ${list.length}`;
  $('#sort').textContent = 'by ' + (S.ui.sort === 'modified' ? 'edited' : S.ui.sort);
  if ($('#search').value !== (S.ui.query || '')) $('#search').value = S.ui.query || '';
  if (!list.length) {
    cards.append(el('div.none', { text: (S.ui.query || '').trim() ? 'nothing found' : S.ui.sel.type === 'trash' ? 'the trash is empty' : 'no notes here yet' }));
    return;
  }
  const cap = shownCap.key === capKey() ? shownCap.n : 150;
  shownCap = { key: capKey(), n: cap };
  for (const n of list.slice(0, cap)) cards.append(card(n));
  if (list.length > cap) {
    const more = el('div.card.more', { text: `show ${Math.min(300, list.length - cap)} more of ${spaced(list.length - cap)}` });
    more.addEventListener('click', () => { shownCap.n += 300; renderList(); });
    cards.append(more);
  }
}
let shownCap = { key: '', n: 150 };
const capKey = () => `${S.ui.sel.type}:${S.ui.sel.id}:${S.ui.query || ''}:${S.ui.sort}`;

function updateCard(n) {
  const old = $(`.card[data-id="${n.id}"]`);
  if (old) old.replaceWith(card(n));
}

export function noteMenu(n, at) {
  const items = n.trashed
    ? [{ label: 'put back', fn: () => restoreNote(n.id) }, { label: 'delete for good', fn: () => deleteNote(n.id) }]
    : [
      { label: n.pinned ? 'unpin' : 'pin to the top', fn: () => togglePin(n.id) },
      { label: 'move to…', fn: () => moveMenu(n, at) },
      { label: 'duplicate', fn: () => duplicateNote(n.id) },
      { label: 'copy clean text', fn: () => copyClean(n) },
      { label: 'export…', fn: () => exportNote(n) },
      { sep: true },
      { label: 'move to trash', fn: () => trashNote(n.id) },
    ];
  menu(items, at);
}

function moveMenu(n, at) {
  const items = S.lib.notebooks.filter((nb) => nb.id !== n.notebookId).map((nb) => ({ label: nb.name, hint: nb.kind === 'application' ? 'application' : '', fn: () => moveNote(n.id, nb.id) }));
  menu(items, at);
}

// ---- operations on notes ------------------------------------------------------------------------------------------
function targetNotebook() {
  const s = S.ui.sel;
  if (s.type === 'notebook' && notebook(s.id)) return s.id;
  const n = note();
  if (n && notebook(n.notebookId)) return n.notebookId;
  return (S.lib.notebooks.find((nb) => nb.kind === 'notebook') || byKind('inbox')).id;
}

export function createNote(fields = {}, { focus = 'title' } = {}) {
  const n = newNote(fields.notebookId || targetNotebook(), fields);
  S.notes.set(n.id, n);
  saveNote(n, { touch: false, now: true });
  if (!visibleNotes().some((x) => x.id === n.id)) { S.ui.sel = { type: 'notebook', id: n.notebookId }; S.ui.query = ''; }
  renderSidebar();
  selectNote(n.id);
  if (S.ui.page !== 'write') setPage('write');
  if (focus === 'title') { $('#title').focus(); $('#title').select(); } else if (focus === 'body') { E.focus(); E.setSel(n.body.length); }
  emit('notes');
  return n;
}

export function quickThought() {
  const d = new Date();
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return createNote({ notebookId: byKind('inbox').id, title: `Thought, ${d.getDate()} ${M[d.getMonth()]} ${fmtTime(d.getTime())}` }, { focus: 'body' });
}

// the clipboard as a new note, exactly as it is: the quick way to keep a patch
export async function pasteNew(text) {
  if (text === undefined) text = await call('sys.clipboard');
  text = String(text || '').replace(/\r\n?/g, '\n');
  if (!text.trim()) { toast('nothing on the clipboard'); return null; }
  const patch = isOrca(text) || looksLikeCode(text);
  const d = new Date();
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const first = text.split('\n').find((l) => l.trim()) || '';
  const title = patch ? `${isOrca(text) ? 'Orca patch' : 'Patch'}, ${d.getDate()} ${M[d.getMonth()]} ${fmtTime(d.getTime())}` : first.replace(/^#+\s*/, '').slice(0, 60);
  const fields = { title, body: patch ? text.replace(/\n+$/, '') : text };
  if (patch) fields.mode = 'code';
  const n = createNote(fields, { focus: 'title' });
  toast(patch ? 'kept as a patch: exact text, nothing wrapped, nothing checked  ·  name it' : 'pasted as a new note');
  return n;
}

export function fromTemplate(id, fields = {}) {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) return null;
  return createNote({ title: t.name, body: t.body, limit: t.limit ? { ...t.limit } : null, ...fields }, { focus: 'body' });
}

function afterRemoval(id) {
  emit('notes');
  if (S.ui.noteId === id || !S.notes.get(S.ui.noteId)) { const list = visibleNotes(); selectNote(list[0] ? list[0].id : ''); }
}
export function trashNote(id) {
  const n = S.notes.get(id);
  if (!n) return;
  n.trashed = true; saveNote(n, { touch: false });
  toast('moved to trash');
  afterRemoval(id);
}
export function restoreNote(id) {
  const n = S.notes.get(id);
  if (!n) return;
  n.trashed = false;
  if (!notebook(n.notebookId)) n.notebookId = byKind('inbox').id;
  saveNote(n, { touch: false });
  afterRemoval(id);
}
export async function deleteNote(id) {
  S.notes.delete(id);
  for (const nb of S.lib.notebooks) if (nb.app) for (const r of nb.app.requirements) if (r.noteId === id) r.noteId = '';
  await call('store.deleteNote', { id });
  saveLib();
  afterRemoval(id);
}
export async function emptyTrash() {
  const ids = [...S.notes.values()].filter((n) => n.trashed).map((n) => n.id);
  if (!ids.length) return;
  if (!S.info.selftest && !(await confirmBox('Empty the trash?', `${ids.length} ${ids.length === 1 ? 'note' : 'notes'} and their saved versions will be gone for good.`, 'empty it'))) return;
  for (const id of ids) { S.notes.delete(id); await call('store.deleteNote', { id }); }
  if (S.ui.sel.type === 'trash') S.ui.sel = { type: 'all', id: '' };
  emit('notes');
  afterRemoval('');
}
export function moveNote(id, nbId) {
  const n = S.notes.get(id);
  if (!n || !notebook(nbId)) return;
  n.notebookId = nbId; saveNote(n, { touch: false });
  emit('notes'); emit('note-meta', n);
  if (!visibleNotes().some((x) => x.id === S.ui.noteId)) { const list = visibleNotes(); selectNote(list[0] ? list[0].id : ''); }
}
export function duplicateNote(id) {
  const n = S.notes.get(id);
  if (!n) return null;
  return createNote({ notebookId: n.notebookId, title: noteTitle(n) + ' copy', body: n.body, tags: [...(n.tags || [])], limit: n.limit ? { ...n.limit } : null, prompt: n.prompt }, { focus: 'body' });
}
export function togglePin(id) {
  const n = S.notes.get(id);
  if (!n) return;
  n.pinned = !n.pinned; saveNote(n, { touch: false });
  emit('notes'); emit('note-meta', n);
}
export async function copyClean(n = note()) {
  if (!n) return '';
  const patch = n.mode === 'code';
  const text = patch ? n.body : clean(n.body);
  await call('sys.copy', { text });
  toast(patch ? `copied the patch, exactly: ${spaced(text.length)} characters` : `copied ${spaced(countFor(n.body, 'words'))} words, ${spaced(text.length)} characters, without your notes to self`);
  return text;
}
export async function exportNote(n = note()) {
  if (!n) return '';
  const patch = n.mode === 'code';
  const path = await call('sys.export', { name: fileName(noteTitle(n)) + (patch && isOrca(n.body) ? '.orca' : '.txt'), text: (patch ? n.body.replace(/\n+$/, '') : clean(n.body)) + '\n' });
  if (path) toast('exported');
  return path;
}
export async function exportAll() {
  await flush();
  const files = [];
  const used = new Set();
  for (const n of liveNotes()) {
    const nb = notebook(n.notebookId);
    let path = fileName(nb ? nb.name : 'Notes') + '/' + fileName(noteTitle(n));
    let k = 2;
    while (used.has(path.toLowerCase())) path = path.replace(/( \d+)?$/, ' ' + k++);
    used.add(path.toLowerCase());
    const head = [n.prompt ? '-- prompt: ' + n.prompt.replace(/\n/g, ' ') : '', n.limit ? `-- limit: ${n.limit.n} ${n.limit.unit}` : '', (n.tags || []).length ? '-- tags: ' + n.tags.join(', ') : ''].filter(Boolean).join('\n');
    if (n.mode === 'code') files.push({ path: path + (isOrca(n.body) ? '.orca' : '.txt'), text: n.body.replace(/\n+$/, '') + '\n' });
    else files.push({ path: path + '.md', text: (n.title ? '# ' + n.title + '\n\n' : '') + (head ? head + '\n\n' : '') + n.body + '\n' });
  }
  const apps = S.lib.notebooks.filter((nb) => nb.kind === 'application');
  if (apps.length) files.push({ path: 'applications.json', text: JSON.stringify(apps, null, 2) });
  const count = await call('sys.exportAll', { files });
  if (count) toast(`exported ${count} files`);
  return count;
}

async function openLink(title) {
  const t = title.toLowerCase();
  const hit = liveNotes().find((n) => noteTitle(n).toLowerCase() === t);
  if (hit) selectNote(hit.id, { reveal: true });
  else createNote({ title }, { focus: 'body' });
}

export async function askLimit(n) {
  const cur = n.limit ? `${n.limit.n} ${n.limit.unit}` : '';
  const r = await ask({ title: 'Limit for this note', fields: [{ key: 'limit', label: 'Limit', value: cur, placeholder: '500 words, or 2000 chars; empty for none' }],
    note: 'Notes to self (lines that start with --) are not counted.' });
  if (!r) return;
  setLimit(n, parseLimit(r.limit));
}
export function parseLimit(s) {
  const m = /(\d[\d,. ]*)\s*([a-z]*)/i.exec(s || '');
  if (!m) return null;
  const num = parseInt(m[1].replace(/[,. ]/g, ''), 10);
  if (!num) return null;
  return { n: num, unit: /^c/i.test(m[2]) ? 'chars' : 'words' };
}
export function setLimit(n, limit) {
  n.limit = limit;
  for (const nb of S.lib.notebooks) if (nb.app) for (const r of nb.app.requirements) if (r.noteId === n.id) r.limit = limit ? { ...limit } : null;
  saveNote(n, { touch: false }); saveLib();
  E.renderLimit(); emit('note-meta', n); emit('lib');
}

// ---- operations on notebooks ---------------------------------------------------------------------------------------
export function createNotebook(name, kind = 'notebook', app = {}) {
  const nb = newNotebook(name || (kind === 'application' ? 'New application' : 'New notebook'), kind);
  if (nb.app) Object.assign(nb.app, app);
  S.lib.notebooks.push(nb);
  saveLib();
  emit('lib');
  return nb;
}
export async function renameNotebook(nb) {
  const r = await ask({ title: 'Rename', fields: [{ key: 'name', label: 'Name', value: nb.name }] });
  if (!r || !r.name.trim()) return;
  nb.name = r.name.trim(); saveLib(); emit('lib');
}
export async function deleteNotebook(id, { sure = false } = {}) {
  const nb = notebook(id);
  if (!nb || nb.kind === 'inbox' || nb.kind === 'materials') return false;
  const notes = notesIn(id);
  if (!sure && !S.info.selftest && !(await confirmBox(`Delete “${nb.name}”?`, notes.length ? `Its ${notes.length} ${notes.length === 1 ? 'note goes' : 'notes go'} to the trash, where you can still get them back.` : 'It has no notes.', 'delete'))) return false;
  for (const n of notes) { n.trashed = true; saveNote(n, { touch: false }); }
  S.lib.notebooks = S.lib.notebooks.filter((x) => x.id !== id);
  if (S.ui.appId === id) S.ui.appId = '';
  if (S.ui.sel.type === 'notebook' && S.ui.sel.id === id) S.ui.sel = { type: 'all', id: '' };
  saveLib(); saveUi();
  emit('lib'); emit('notes');
  afterRemoval('');
  return true;
}
