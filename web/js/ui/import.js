// Import: a folder of documents (past applications, statements, CVs, patches) and the notes of the Notes app.
// What goes where is decided in core/importer.js; here the plan is carried out. Importing the same thing twice
// adds nothing twice: every note remembers where it came from.
import { S, emit, call, saveLib, byKind, flush, log } from './state.js';
import { el, toast, row, spaced } from './fx.js';
import { newNote, newNotebook, TEMPLATES } from '../core/model.js';
import { planFolder, planAppleNotes, vocabulary, subjects } from '../core/importer.js';
import { panel } from './dialogs.js';

export async function apply(plan, { learn = true, minDocs = 2, properOnly = false } = {}) {
  const res = { notebooks: 0, applications: 0, notes: 0, already: 0, learned: 0, locked: plan.skipped ? plan.skipped.locked : 0 };
  const have = new Set();
  for (const n of S.notes.values()) if (n.source) have.add(n.source);
  const nbIds = plan.notebooks.map((def) => {
    let nb = def.kind === 'materials' ? byKind('materials') : S.lib.notebooks.find((x) => x.source && x.source === def.source);
    if (!nb) {
      nb = newNotebook(def.name, def.kind);
      nb.source = def.source;
      if (def.app) { nb.app = { ...nb.app, ...def.app, requirements: [] }; res.applications++; } else res.notebooks++;
      nb.fresh = true;
      S.lib.notebooks.push(nb);
    }
    return nb;
  });
  const made = new Map();
  const jobs = [];
  plan.notes.forEach((p, i) => {
    if (have.has(p.source)) { res.already++; const old = [...S.notes.values()].find((n) => n.source === p.source); if (old) made.set(i, old.id); return; }
    const nb = nbIds[p.nb];
    const now = Date.now();
    const n = newNote(nb.id, { title: p.title, body: p.body, prompt: p.prompt || '', limit: p.limit || null, tags: p.tags || [], created: p.created || now, modified: p.modified || p.created || now, source: p.source });
    if (p.mode) n.mode = p.mode;
    S.notes.set(n.id, n);
    made.set(i, n.id);
    have.add(p.source);
    res.notes++;
    jobs.push(n);
  });
  for (let i = 0; i < jobs.length; i += 40) await Promise.all(jobs.slice(i, i + 40).map((n) => call('store.saveNote', { note: n })));
  // the documents of each application point at the notes that were just made
  plan.notebooks.forEach((def, k) => {
    const nb = nbIds[k];
    if (!def.app || !nb.app || !nb.fresh) return;
    nb.app.requirements = def.app.requirements.filter((r) => made.has(r.noteIndex)).map((r) => ({ label: r.label, limit: r.limit || null, note: r.note || '', done: !!r.done, noteId: made.get(r.noteIndex) }));
  });
  for (const nb of nbIds) delete nb.fresh;
  // the empty example notes in Materials make way for the real ones
  const mat = byKind('materials');
  if (mat && jobs.some((n) => n.notebookId === mat.id)) {
    for (const n of [...S.notes.values()]) if (n.notebookId === mat.id && !n.source && TEMPLATES.some((t) => t.body === n.body)) { S.notes.delete(n.id); await call('store.deleteNote', { id: n.id }); }
  }
  if (learn && plan.texts && plan.texts.length) res.learned = await learnWords(plan.texts, minDocs, properOnly);
  // what you write about: these words may come back as often as the writing needs
  if (learn && !properOnly && plan.texts && plan.texts.length >= 6) S.lib.subjects = [...new Set([...(S.lib.subjects || []), ...subjects(plan.texts)])].slice(0, 120);
  saveLib();
  await flush();
  emit('lib'); emit('notes'); emit('settings', 'dictionary');
  return res;
}

// words that keep coming back in your own writing and that the Mac does not know: your names, your terms
export async function learnWords(texts, minDocs = 2, properOnly = false) {
  const cand = vocabulary(texts, { minDocs, minTotal: minDocs + 2, properOnly });
  const known = new Set(S.lib.dictionary || []);
  let added = 0;
  for (let i = 0; i < cand.length && added < 800; i += 300) {
    const chunk = cand.slice(i, i + 300).filter((w) => !known.has(w.toLowerCase()));
    if (!chunk.length) continue;
    const cap = (w) => w[0].toUpperCase() + w.slice(1);
    // each word alone on a line, then the same words capitalised: "america" is not unknown, only written small
    const text = chunk.join('\n') + '\n' + chunk.map(cap).join('\n');
    let issues = [];
    try { issues = (await call('ling.check', { text, language: 'en', grammar: false })).issues || []; } catch (e) { log('learn failed', String(e)); }
    const flagged = new Set();
    for (const it of issues) if (it.kind === 'spelling') flagged.add(text.substr(it.start, it.len));
    for (const w of chunk) {
      if (!flagged.has(w) || (w !== cap(w) && !flagged.has(cap(w)))) continue;
      const k = w.toLowerCase();
      if (!known.has(k)) { known.add(k); added++; }
    }
  }
  S.lib.dictionary = [...known].sort();
  return added;
}

function report(title, res, extra = []) {
  panel(title, (body, close, dialog) => {
    body.append(row('Applications', String(res.applications)), row('Notebooks', String(res.notebooks)), row('Notes', spaced(res.notes)));
    if (res.already) body.append(row('Already here, left alone', spaced(res.already)));
    if (res.locked) body.append(row('Locked notes, not read', String(res.locked)));
    if (res.learned) body.append(row('Words learned from your writing', String(res.learned)));
    for (const x of extra) body.append(el('div.hint', { text: x, style: 'padding-left:12px' }));
    dialog.append(el('div.btns', {}, el('button.btn.main', { text: 'done', id: 'dlg-ok', onclick: () => close(true) })));
  });
}

export async function importFolder(path = '', { as = '', quiet = false } = {}) {
  if (!path) path = await call('import.pick');
  if (!path) return null;
  toast('reading the folder…');
  const scan = await call('import.scan', { path });
  if (!scan || scan.error) { toast(scan && scan.error ? scan.error : 'could not read that folder'); return null; }
  if (as) scan.path = as;
  const plan = planFolder(scan);
  if (!plan.notes.length) { toast('no documents with text in that folder'); return null; }
  const res = await apply(plan);
  if (!quiet) report('Imported ' + (scan.root || 'folder'), res, ['Applications are on the board (cmd-2). Each answer you gave is its own note, with the question above it.']);
  return res;
}

export async function importAppleNotes(file = '', { quiet = false } = {}) {
  toast('asking the Notes app…');
  const dump = await call('import.appleNotes', { file });
  if (!dump || dump.error || !dump.notes) {
    toast(dump && dump.error ? 'the Notes app did not answer: allow Flugschreiber under System Settings > Privacy > Automation' : 'the Notes app did not answer');
    return null;
  }
  const res = await apply(planAppleNotes(dump), { minDocs: 3, properOnly: true });
  if (!quiet) report('Imported from the Notes app', res, ['Your notes in the Notes app are untouched. Here they sit in notebooks named after their folders.']);
  return res;
}
