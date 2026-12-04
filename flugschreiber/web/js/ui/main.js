// Start-up, and the list of commands. The menu bar, the palette and the interface all run the same commands.
import { S, on, emit, load, flush, applyTheme, note, set, saveUi, saveVersion, byKind, notesIn, liveNotes, noteTitle, notebook, log, themeName, call } from './state.js';
import { $, toast } from './fx.js';
import { TEMPLATES } from '../core/model.js';
import * as E from './editor.js';
import * as C from './check.js';
import * as Shell from './shell.js';
import * as Apps from './apps.js';
import * as Review from './review.js';
import * as Insp from './inspector.js';
import * as Setup from './setup.js';
import * as Import from './import.js';
import { palette, reader, ask, menu, closeLayer, layerOpen } from './dialogs.js';

function applyChrome() {
  document.body.classList.toggle('focus', !!S.ui.focus);
  document.body.classList.toggle('lens', !!S.ui.lens);
  $('#markers').classList.toggle('off', !S.ui.markers);
  $('#inspector').classList.toggle('on', !!S.ui.inspector);
  requestAnimationFrame(() => emit('layout'));
}

export const commands = {
  undo: () => editCommand('undo'),
  redo: () => editCommand('redo'),
  newNote: () => Shell.createNote(),
  quickThought: () => Shell.quickThought(),
  newNotebook: async () => {
    const r = await ask({ title: 'New notebook', ok: 'create', fields: [{ key: 'name', label: 'Name', value: '' }] });
    if (!r || !r.name.trim()) return null;
    const nb = Shell.createNotebook(r.name.trim());
    Shell.select('notebook', nb.id);
    return nb;
  },
  newApplication: () => Apps.newApplication(),
  fromCall: () => Apps.fromCall(),
  templates: () => palette(() => TEMPLATES.map((t) => ({ label: t.name, hint: t.limit ? `${t.limit.n} ${t.limit.unit}` : 'template', fn: () => Shell.fromTemplate(t.id) })), { placeholder: 'new note from a template' }),
  saveVersion: async () => { const n = note(); if (!n) return; await flush(); await saveVersion(n, { label: 'saved' }); toast('version saved  ·  see inspector > versions'); },
  copyClean: () => Shell.copyClean(),
  pasteNew: () => Shell.pasteNew(),
  patch: () => { if (note()) { if (S.ui.page !== 'write') Shell.setPage('write'); E.setPatch(!E.isPatch()); Shell.renderSidebar(); Shell.renderList(); } },
  importFolder: () => Import.importFolder(),
  importAppleNotes: () => Import.importAppleNotes(),
  exportNote: () => Shell.exportNote(),
  exportAll: () => Shell.exportAll(),
  trashNote: () => { const n = note(); if (n && S.ui.page === 'write') { if (n.trashed) Shell.deleteNote(n.id); else Shell.trashNote(n.id); } },
  find: () => { if (S.ui.page !== 'write') Shell.setPage('write'); if (note()) E.openFind(); },
  search: () => { if (S.ui.page !== 'write') Shell.setPage('write'); if (S.ui.focus) commands.focus(); $('#search').focus(); $('#search').select(); },
  palette: () => palette(paletteItems),
  check: () => { if (S.ui.page !== 'write') Shell.setPage('write'); return C.sweep(); },
  review: () => Shell.setPage('review'),
  fixHere: () => { if (S.ui.page !== 'write') Shell.setPage('write'); return C.fixHere(); },
  lens: () => { if (S.ui.page !== 'write') Shell.setPage('write'); C.toggleLens(); },
  nearby: () => { if (S.ui.page !== 'write') Shell.setPage('write'); Insp.show('words'); },
  reader: () => { const n = note(); if (!n) return null; const [a, b] = E.sel(); return reader(a !== b ? E.ed.text.slice(Math.min(a, b), Math.max(a, b)) : n.body); },
  prevMarker: () => E.jumpMarker(-1),
  nextMarker: () => E.jumpMarker(1),
  sectionUp: () => { if (!E.moveSection(-1)) toast('this section is already first'); },
  sectionDown: () => { if (!E.moveSection(1)) toast('this section is already last'); },
  focus: () => { S.ui.focus = !S.ui.focus; saveUi(); applyChrome(); if (S.ui.page !== 'write') Shell.setPage('write'); E.focus(); },
  inspector: () => { if (S.ui.page !== 'write') Shell.setPage('write'); if (S.ui.focus) { S.ui.focus = false; applyChrome(); } Insp.toggle(); },
  markers: () => { S.ui.markers = !S.ui.markers; saveUi(); applyChrome(); },
  theme: () => Setup.change('theme', themeName() === 'dark' ? 'light' : 'dark'),
  bigger: () => Setup.change('size', Math.min(28, set().size + 1)),
  smaller: () => Setup.change('size', Math.max(11, set().size - 1)),
};

// cmd-Z in the note uses the app's own history; in any other field (title, search, a dialog) it is the field's own
function editCommand(which) {
  const a = document.activeElement;
  if (a && a !== E.ed.ta && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return document.execCommand(which);
  if (S.ui.page !== 'write' || !note()) return false;
  return which === 'undo' ? E.undo() : E.redo();
}

export function command(name) {
  if (name.startsWith('page:')) { Shell.setPage(name.slice(5)); return null; }
  const fn = commands[name];
  if (!fn) { log('unknown command', name); return null; }
  if (layerOpen() && !['palette', 'undo', 'redo'].includes(name)) closeLayer();
  return fn();
}
window.fsCommand = command;
on('command', (name) => command(name));

const LABELS = { newNote: 'New note', quickThought: 'Quick thought', newNotebook: 'New notebook', newApplication: 'New application', fromCall: 'New application from call text',
  templates: 'New from template', saveVersion: 'Save a version', copyClean: 'Copy clean text', pasteNew: 'Paste as a new note', patch: 'Patch: keep this note as exact text (code, Orca)', importFolder: 'Import a folder of documents', importAppleNotes: 'Import from the Notes app', exportNote: 'Export this note', exportAll: 'Export everything',
  find: 'Find in this note', check: 'Check spelling and grammar', review: 'Review one by one', lens: 'Lens: parts of speech', nearby: 'Nearby words', reader: 'Read back',
  focus: 'Focus: only the writing', inspector: 'Inspector', markers: 'Sections column', theme: 'Dark / light', sectionUp: 'Move section up', sectionDown: 'Move section down' };

function paletteItems() {
  const items = [];
  for (const n of liveNotes().sort((a, b) => b.modified - a.modified)) items.push({ label: noteTitle(n), hint: (notebook(n.notebookId) || { name: '' }).name.toLowerCase(), fn: () => { if (S.ui.page !== 'write') Shell.setPage('write'); Shell.selectNote(n.id, { reveal: true }); E.focus(); } });
  const cur = note();
  if (cur) for (const m of notesIn(byKind('materials').id)) if (m.id !== cur.id) items.push({ label: 'Insert: ' + noteTitle(m), hint: 'material, at the cursor', fn: () => { E.focus(); E.insert(m.body.split('\n').filter((l) => !/^\s*--(\s|$)/.test(l)).join('\n').trim()); } });
  for (const nb of S.lib.notebooks.filter((x) => x.kind === 'application')) items.push({ label: 'Dossier: ' + nb.name, hint: 'application', fn: () => Apps.openDossier(nb.id) });
  for (const [k, label] of Object.entries(LABELS)) items.push({ label, hint: 'command', fn: () => command(k) });
  for (const p of Shell.PAGES) items.push({ label: 'Go to ' + p, hint: 'page', fn: () => Shell.setPage(p) });
  for (const t of TEMPLATES) items.push({ label: 'Template: ' + t.name, hint: 'new note', fn: () => Shell.fromTemplate(t.id) });
  return items;
}

async function boot() {
  await load();
  applyTheme();
  E.init(); C.init(); Shell.init(); Apps.init(); Review.init(); Insp.init(); Setup.init();
  applyChrome();
  Shell.renderSidebar();
  // back to where you were: the same list, the same note, the same place in it, the same page
  if (!S.notes.get(S.ui.noteId)) { const first = Shell.visibleNotes()[0]; S.ui.noteId = first ? first.id : ''; }
  E.load();
  Shell.renderList();
  emit('note', note());
  Shell.setPage(Shell.PAGES.includes(S.ui.page) && S.ui.page !== 'review' ? S.ui.page : 'write');
  if (S.ui.inspector) Insp.render();
  on('note-meta', () => {});
  window.addEventListener('beforeunload', () => { flush(); });
  window.addEventListener('blur', () => { E.stash(); flush(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  setInterval(() => { E.stash(); }, 5000);
  if (S.ui.page === 'write' && note()) E.focus();
  S.bootMs = Math.round(performance.now());     // from the first byte of the page to the place you left off
  // cmd-V with no field in focus: the clipboard becomes a new note
  document.addEventListener('paste', (e) => {
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    const t = e.clipboardData && e.clipboardData.getData('text/plain');
    if (t && t.trim() && S.ui.page === 'write' && !layerOpen()) { e.preventDefault(); Shell.pasteNew(t); }
  });
  on('mode', () => { Shell.renderSidebar(); Shell.renderList(); C.runCheck({ announce: false }); });
  // started with --import-folder / --import-notes: bring those in, then leave
  if (!S.info.selftest && (S.info.importFolder || S.info.importNotes)) {
    try {
      if (S.info.importFolder) { const [path, as] = S.info.importFolder.split('::'); log('IMPORT folder', JSON.stringify(await Import.importFolder(path, { as: as || '', quiet: true }))); }
      if (S.info.importNotes) log('IMPORT notes', JSON.stringify(await Import.importAppleNotes(S.info.importNotes, { quiet: true })));
    } catch (e) { log('IMPORT FAILED', String(e && e.stack ? e.stack : e)); }
    await flush();
    await call('sys.quit');
    return;
  }
  if (S.info.selftest) {
    const t = await import('../test/e2e.js');
    t.run({ S, E, C, Shell, Apps, Review, Insp, Setup, Import, command, commands });
  }
}
boot().catch((e) => log('BOOT FAILED', String(e && e.stack ? e.stack : e)));
