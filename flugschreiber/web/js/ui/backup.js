// Backups by hand, a notebook as a file, and the way back. A restore never works on what is on disk before a fresh
// backup of all of it was made, and a text that is replaced is kept as a version of its note first.
import { S, emit, notebook, notesIn, flush, call, log } from './state.js';
import { el, clear, toast, scan, fmtWhen, spaced } from './fx.js';
import { countFor } from '../core/text.js';
import { fmtDate, todayIso, noteTitle, fileName } from '../core/model.js';
import * as Archive from '../core/archive.js';
import { panel, reader } from './dialogs.js';
import { writeInto } from './apps.js';

const why = (r, plain) => (r && r.error ? String(r.error).slice(0, 160) : plain);
const home = (p) => String(p || '').replace(/^\/Users\/[^/]+/, '~');
const many = (n, one, more) => `${spaced(n)} ${n === 1 ? one : more}`;
async function ask(cmd, args = {}) {
  try { return (await call(cmd, args)) || {}; } catch (e) { log(cmd, String(e)); return { ok: false, error: String((e && e.message) || e) }; }
}

// ---- making them --------------------------------------------------------------------------------------------------
// a copy of everything, versions included. What is still being typed is written down first.
async function safety() {
  try { await flush(); } catch (e) { return { ok: false, error: 'the last changes could not be saved' }; }
  const r = await ask('backup.now');
  if (r.ok) emit('backups');
  return r;
}
export async function backupNow() {
  const r = await safety();
  toast(r.ok ? 'backed up to ' + home(r.path) : 'no backup was made: ' + why(r, 'the app did not answer'), r.ok ? undefined : 6000);
  return r;
}
export async function listBackups() {
  const l = await call('backup.list');
  return (Array.isArray(l) ? l : []).sort((a, b) => (b.at || 0) - (a.at || 0));
}

// one notebook with its notes, their versions and its dates in the calendar, as a file
export async function saveNotebook(id) {
  const nb = notebook(id);
  if (!nb) return null;
  await flush();
  const versions = {};
  for (const n of notesIn(id)) {
    try {
      const list = (await call('store.versions', { noteId: n.id })) || [];
      const full = (await Promise.all(list.map((v) => call('store.version', { noteId: n.id, ts: v.ts })))).filter((v) => v && typeof v.body === 'string');
      if (full.length) versions[n.id] = full;
    } catch (e) { log('versions', String(e)); }
  }
  const r = await ask('backup.save', { name: fileName(nb.name), archive: Archive.pack(S.lib, [...S.notes.values()], [id], versions) });
  if (r.ok) toast('saved to ' + home(r.path));
  else if (!r.cancelled) toast('not saved: ' + why(r, 'the file could not be written'), 6000);
  return r;
}

// a version that is certainly on disk; anything else is an error, so that nothing is replaced without one
export async function keepVersion(noteId, version) {
  if ((await call('store.saveVersion', { noteId, version })) !== true) throw new Error('the version could not be written');
  emit('versions');
}

// ---- the way back ------------------------------------------------------------------------------------------------
function sheet(title, cls, build) {
  return panel(title, (body, close, dialog) => {
    dialog.classList.add('backup', cls);
    dialog.parentNode.querySelector('.veil')?.addEventListener('mousedown', (e) => { e.stopImmediatePropagation(); e.preventDefault(); }, true);
    build(body, (r) => { if (dialog.isConnected) close(r); }, dialog);
  }, { wide: true });
}
const buttons = (dialog, ...kids) => dialog.append(el('div.btns', {}, ...kids));
const btn = (text, fn, more = {}) => el('button.btn', { type: 'button', text, onclick: fn, ...more });

export async function openRestore() {
  for (;;) {
    const picked = await chooseBackup();
    if (!picked) return null;
    const got = await readIn(picked);
    if (!got) continue;
    const plan = await chooseNotebooks(got);
    if (plan === 'back') continue;
    if (!plan) return null;
    return carryOut(got, plan);
  }
}

// a panel that only says what is going on. The returned function takes it away; it answers true when the person closed it first.
function waiting(text) {
  let shut = null, over = false;
  const p = sheet('Restore', 'bk-wait', (body, close) => { body.append(el('div.hint', { text })); const off = scan(body); shut = () => { if (off) off(); close('end'); }; });
  p.then(() => { over = true; });
  return async () => { await Promise.resolve(); if (over) return true; shut(); await p; return false; };
}

// step 1: which backup
async function chooseBackup() {
  let list = [], failed = '';
  try { list = await listBackups(); } catch (e) { failed = 'the list of backups could not be read'; }
  return sheet('Restore', 'bk-list', (body, close, dialog) => {
    const rows = el('div.bk-rows');
    for (const b of list) {
      rows.append(el('button.bk-row', { type: 'button', data: { backup: b.name }, onclick: () => close({ name: b.name, at: b.at }) },
        el('b', { text: b.manual ? fmtWhen(b.at) : fmtDate(todayIso(new Date(b.at))).toLowerCase() }), el('span', { text: b.manual ? 'made by hand' : 'daily' }),
        el('span.n', { text: many(b.notebooks || 0, 'notebook', 'notebooks') }), el('span.n', { text: many(b.notes || 0, 'note', 'notes') })));
    }
    if (!list.length) rows.append(el('div.hint', { text: failed || 'there is no backup yet; the first daily one is made when the app starts' }));
    body.append(rows, el('div.hint', { text: 'Nothing is put back yet. The next step shows what is in it beside what you have now.' }));
    buttons(dialog, btn('cancel', () => close(null)), btn('a file...', () => close({ file: true }), { id: 'bk-file' }));
    (rows.querySelector('button') || dialog.querySelector('#bk-file')).focus();
    arrows(rows, '.bk-row');
  });
}
// up and down go from row to row, as in every list of the app
function arrows(host, sel) {
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...host.querySelectorAll(sel)], i = all.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
}

// the chosen backup or file as an archive, or null when it cannot be used (and the reason was shown)
export async function readIn(picked) {
  let r, archive = null, title = '';
  if (picked.file) {
    r = await ask('backup.open', picked.path ? { path: picked.path } : {});
    if (r.cancelled) return null;
    archive = r.ok ? r.archive : null;
    title = home(r.path).split('/').pop();
  } else {
    const end = waiting('reading the backup');
    r = await ask('backup.read', { name: picked.name });
    if (await end()) return null;
    if (r.ok) archive = Archive.pack(r.library, r.notes || [], (r.library.notebooks || []).map((n) => n.id), r.versions || {});
    if (archive && picked.at) archive.made = picked.at;           // copies are named after the day of the backup
    title = 'backup of ' + fmtWhen(picked.at);
  }
  const seen = archive ? Archive.check(archive) : { ok: false, error: why(r, 'it cannot be read') };
  if (!seen.ok) {
    await sheet('This cannot be restored', 'bk-bad', (body, close, dialog) => { body.append(el('div.hint', { text: seen.error || 'it is not a backup of this app' })); buttons(dialog, btn('back', () => close(null), { id: 'dlg-ok' })); dialog.querySelector('#dlg-ok').focus(); });
    return null;
  }
  return { archive, title, notebooks: seen.notebooks || [], damaged: (r.damaged || []).length };
}

// how a note of the archive stands to the one here
export function standing(n) {
  const now = S.notes.get(n.id);
  if (!now) return 'missing';
  if (now.body !== n.body || (now.title || '') !== (n.title || '')) return 'changed';
  return now.trashed && !n.trashed ? 'trashed' : 'same';
}
const WORDS = { missing: 'missing here', trashed: 'in the trash here', same: 'the same', changed: 'different' };
const count = (x) => (Array.isArray(x) ? x.length : Number(x) || 0);

// step 2: what is in it, beside what is here
async function chooseNotebooks(got) {
  const cmp = Archive.compare(got.archive, S.lib, S.notes).notebooks || [];
  const st = { ticked: new Set(cmp.filter((c) => !c.exists || cmp.length === 1).map((c) => c.id)), open: cmp.length === 1 ? cmp[0].id : '', look: '', mode: 'add', at: '', top: 0 };
  for (;;) {
    const r = await sheet('Restore', 'bk-books', (body, close, dialog) => drawBooks(got, cmp, st, body, close, dialog));
    if (!r || !r.read) return r;
    await readThrough(r.read);           // the reader takes the whole layer; after it the same panel comes back
  }
}
function readThrough(text) {
  return new Promise((done) => {
    reader(text);
    const box = document.getElementById('reader');
    if (!box) { done(); return; }
    const host = box.parentNode;
    const mo = new MutationObserver(() => { if (!box.isConnected) { mo.disconnect(); done(); } });
    mo.observe(host, { childList: true });
  });
}

function drawBooks(got, cmp, st, body, close, dialog) {
  const notes = (id) => (got.archive.notes || []).filter((n) => n.notebookId === id);
  const rows = el('div.bk-rows');
  const sum = el('div.bk-sum', { id: 'bk-sum', 'aria-live': 'polite' });
  const go = btn('restore', () => { if (st.ticked.size) close({ ids: [...st.ticked], mode: st.mode }); }, { id: 'dlg-ok' });
  const leave = (r) => { st.top = body.scrollTop; close(r); };

  const again = (focus) => {
    const top = body.scrollTop;
    clear(rows);
    for (const c of cmp) {
      const on = st.ticked.has(c.id), open = st.open === c.id;
      const parts = [['missing', count(c.missing)], ['changed', count(c.changed)], ['trashed', count(c.trashed)], ['same', count(c.same)]].filter(([, n]) => n);
      const r = el('div.bk-book' + (on ? '.on' : ''), { data: { book: c.id } },
        el('button.bk-tick', { type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': 'restore ' + c.name, data: { at: 'tick ' + c.id }, onclick: () => { if (on) st.ticked.delete(c.id); else st.ticked.add(c.id); again('tick ' + c.id); } }),
        el('button.bk-name', { type: 'button', 'aria-expanded': String(open), data: { at: 'name ' + c.id }, onclick: () => { st.open = open ? '' : c.id; st.look = ''; again('name ' + c.id); } }, el('b', { text: c.name }), c.exists ? '' : el('small', { text: 'not here any more' })),
        el('span.bk-counts', {}, ...parts.map(([k, n]) => el('span', { data: { state: k }, text: `${n} ${WORDS[k]}` })), parts.length ? '' : el('span', { text: 'no notes' })));
      rows.append(r);
      if (open) for (const n of notes(c.id)) rows.append(...noteRow(n));
    }
    let add = 0, other = 0;
    for (const c of cmp) if (st.ticked.has(c.id)) { add += count(c.missing) + count(c.trashed); other += count(c.changed); }
    const does = [];
    if (add) does.push(`${many(add, 'note comes', 'notes come')} back`);
    if (other) does.push(st.mode === 'add' ? `${many(other, 'note is', 'notes are')} put beside yours as a copy` : `${many(other, 'note takes', 'notes take')} the text of the backup`);
    sum.textContent = !st.ticked.size ? 'tick the notebooks to restore' : does.length ? does.join(', ') : 'everything ticked is already here as it was';
    go.disabled = !st.ticked.size || !does.length;
    for (const m of modes.querySelectorAll('button')) { const y = m.dataset.mode === st.mode; m.classList.toggle('on', y); m.setAttribute('aria-checked', String(y)); m.tabIndex = y ? 0 : -1; }
    body.scrollTop = top;
    if (focus) { st.at = focus; [...rows.querySelectorAll('[data-at]')].find((x) => x.dataset.at === focus)?.focus(); }
  };
  const noteRow = (n) => {
    const s = standing(n), now = S.notes.get(n.id), looking = st.look === n.id;
    const words = countFor(n.body, 'words');
    const out = [el('div.bk-note', { data: { note: n.id, state: s } }, el('span.t', { text: noteTitle(n) }), el('span.s', { text: WORDS[s] }),
      el('span.n', { text: s === 'changed' ? `${spaced(words)} words, ${spaced(countFor(now.body, 'words'))} now` : many(words, 'word', 'words') }),
      el('button.bk-b', { type: 'button', text: looking ? 'close' : 'look', 'aria-label': (looking ? 'close ' : 'look into ') + noteTitle(n), data: { at: 'look ' + n.id }, onclick: () => { st.look = looking ? '' : n.id; again('look ' + n.id); } }),
      el('button.bk-b', { type: 'button', text: 'read', 'aria-label': 'read ' + noteTitle(n), data: { at: 'read ' + n.id }, onclick: () => { st.at = 'read ' + n.id; leave({ read: n.body }); } }))];
    if (looking) out.push(el('div.bk-look' + (s === 'changed' ? '.two' : ''), {}, el('div', {}, el('small', { text: 'in the backup' }), el('div.peek', { text: n.body || 'empty' })), s === 'changed' ? el('div', {}, el('small', { text: 'now' }), el('div.peek', { text: now.body || 'empty' })) : ''));
    return out;
  };

  const modes = el('div.bk-modes', { role: 'radiogroup', 'aria-label': 'how to restore' });
  const mode = (id, name, text) => el('button', { type: 'button', role: 'radio', data: { mode: id }, onclick: () => { st.mode = id; again(); } }, el('b', { text: name }), el('span', { text }));
  modes.append(mode('add', 'add', 'Missing notes come back. A note that is different is put beside yours as a copy.'),
    mode('replace', 'replace', 'A note that is different takes the text of the backup. Your text now stays in its versions.'));
  modes.addEventListener('keydown', (e) => { if (!/^Arrow/.test(e.key)) return; e.preventDefault(); st.mode = st.mode === 'add' ? 'replace' : 'add'; again(); modes.querySelector('.on').focus(); });

  body.append(el('div.bk-title', { text: got.title }));
  if (got.damaged) body.append(el('div.hint.bad', { text: `${many(got.damaged, 'note', 'notes')} in this backup cannot be read and ${got.damaged === 1 ? 'is' : 'are'} left out` }));
  body.append(rows, modes, sum);
  buttons(dialog, btn('cancel', () => close(null)), btn('back', () => close('back'), { id: 'bk-back' }), go);
  again();
  body.scrollTop = st.top;
  ([...rows.querySelectorAll('[data-at]')].find((x) => x.dataset.at === st.at) || rows.querySelector('.bk-tick') || go).focus({ preventScroll: true });
  arrows(rows, '.bk-tick');
}

// step 3: a backup of now, then the versions, the notebooks, the notes. Stops where something cannot be written.
export async function carryOut(got, { ids, mode }) {
  const end = waiting('first a backup of everything as it is now, then the notes');
  const out = await work(got, ids, mode).catch((e) => { log('restore', String((e && e.stack) || e)); return { ok: false, error: String((e && e.message) || e) }; });
  await end();
  await report(out);
  return out;
}
async function work(got, ids, mode) {
  const now = await safety();
  if (!now.ok) return { ok: false, untouched: true, error: 'no backup of the present state could be made: ' + why(now, 'the app did not answer') };
  const out = { ok: true, path: now.path, failed: [] };
  const plan = Archive.restore(got.archive, S.lib, S.notes, { notebookIds: ids, mode });
  // 1. what is about to be replaced, and the older versions the archive brought along
  const stuck = new Set(), used = new Map();
  for (const { noteId, version } of plan.versions || []) {
    const v = { auto: false, label: '', words: countFor(version.body || '', 'words'), ...version };
    if (!used.has(noteId)) used.set(noteId, new Set());
    v.ts = Number(v.ts) || Date.now();
    while (used.get(noteId).has(v.ts)) v.ts++;
    used.get(noteId).add(v.ts);
    try { await keepVersion(noteId, v); } catch (e) { stuck.add(noteId); }
  }
  // 2. the notebooks. Settings are the person's own and stay as they are.
  const settings = S.lib.settings;
  S.lib = Object.assign(plan.lib, { settings });
  if ((await call('store.saveLibrary', { library: S.lib })) === false) throw new Error('the list of notebooks could not be written');
  // 3. the notes. One whose present text could not be kept is left alone.
  for (const w of plan.write || []) {
    const here = S.notes.get(w.id);
    if (stuck.has(w.id) && here && here.body !== w.body) { out.failed.push(noteTitle(w)); continue; }
    if (here) { writeInto(here, w.body); Object.assign(here, w); } else S.notes.set(w.id, w);
    if ((await call('store.saveNote', { note: S.notes.get(w.id) })) === false) out.failed.push(noteTitle(w));
  }
  await flush();
  out.report = plan.report || {};
  redraw();
  return out;
}
function redraw() {
  if (S.ui.noteId && !S.notes.has(S.ui.noteId)) S.ui.noteId = '';
  import('./editor.js').then((E) => E.load());
  emit('lib'); emit('notes'); emit('versions'); emit('backups');
}

function report(r) {
  return sheet(r.ok ? 'Restored' : 'Not restored', 'bk-report', (body, close, dialog) => {
    const line = (k, v) => body.append(el('div.bk-line', { data: { line: k } }, el('span', { text: k }), el('b', { text: String(v) })));
    if (r.ok) {
      const p = r.report;
      line('came back', count(p.added)); line('put beside yours', count(p.copied)); line('replaced', count(p.replaced)); line('already the same', count(p.same));
      if (r.failed.length) body.append(el('div.hint.bad', { text: 'could not be written: ' + r.failed.join(', ') }));
      if (count(p.replaced)) body.append(el('div.hint', { text: 'The texts that were replaced are in the versions of their notes.' }));
    } else body.append(el('div.hint.bad', { text: r.error }), el('div.hint', { text: r.untouched ? 'Nothing was changed.' : 'What was there before is in the backup below.' }));
    if (r.path) body.append(el('div.hint', { id: 'bk-safe', text: 'Everything as it was a moment ago: ' + home(r.path) }));
    buttons(dialog, r.path ? btn('show that backup', () => call('sys.reveal', { path: r.path }), { id: 'bk-reveal' }) : '', btn('done', () => close(true), { id: 'dlg-ok' }));
    dialog.querySelector('#dlg-ok').focus();
  });
}
