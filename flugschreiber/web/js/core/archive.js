// Notebooks as a file, and back again. Packing and restoring only work out what has to be written; the page does
// the writing. Two rules hold everywhere: no text is replaced without a saved version of it, and nothing here
// throws a note away.
import { uid, noteTitle } from './model.js';
import { countFor } from './text.js';

const FORMAT = 'flugschreiber', KIND = 'notebooks', VERSION = 1;
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const obj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const safeId = (id) => typeof id === 'string' && /^[0-9a-z-]{1,64}$/.test(id);       // ids become file names; the store takes no others
const asMap = (notes) => (notes instanceof Map ? notes : new Map(list(notes).filter(obj).map((n) => [n.id, n])));
const eventsOf = (lib) => list(lib && lib.calendar && lib.calendar.events).filter(obj);
const text = (n) => (n && typeof n.body === 'string' ? n.body : '');
const title = (n) => (n && typeof n.title === 'string' ? n.title : '');
const sameText = (a, b) => text(a) === text(b) && title(a) === title(b);
const dayName = (ms) => { const d = new Date(ms); return Number.isFinite(d.getTime()) ? `${d.getDate()} ${MON[d.getMonth()]}` : ''; };

export function pack(lib, notes, notebookIds, versionsByNote) {
  const all = list(lib && lib.notebooks), want = new Set(notebookIds || all.map((n) => n.id));
  const notebooks = all.filter((n) => want.has(n.id)), ids = new Set(notebooks.map((n) => n.id));
  const mine = [...asMap(notes).values()].filter((n) => ids.has(n.notebookId));
  const whole = all.length > 0 && all.every((n) => ids.has(n.id));               // everything: the loose events come along
  const versions = {};
  for (const n of mine) { const v = versionsByNote instanceof Map ? versionsByNote.get(n.id) : obj(versionsByNote) ? versionsByNote[n.id] : null; if (Array.isArray(v) && v.length) versions[n.id] = v; }
  return copy({ format: FORMAT, kind: KIND, version: VERSION, made: Date.now(), notebooks, notes: mine,
    events: eventsOf(lib).filter((e) => (e.appId ? ids.has(e.appId) : whole)), versions, dictionary: list(lib && lib.dictionary) });
}

// is this a file we can restore from? Half a file is refused as a whole, with the reason in plain words.
export function check(a) {
  const no = (error) => ({ ok: false, error, notebooks: [] });
  if (!obj(a)) return no('this is not a notebook file');
  if (a.format !== FORMAT || a.kind !== KIND) return no('this file was not made by flugschreiber');
  if (!Number.isInteger(a.version) || a.version < 1) return no('the file does not say which version it is');
  if (a.version > VERSION) return no('this file was made by a newer flugschreiber');
  if (!Array.isArray(a.notebooks) || !Array.isArray(a.notes)) return no('the file is damaged: its notebooks or notes are missing');
  if (!a.notebooks.length) return no('there is no notebook in this file');
  const books = new Map(), seen = new Set();
  for (const n of a.notebooks) {
    if (!obj(n) || !safeId(n.id) || typeof n.name !== 'string') return no('the file is damaged: a notebook in it cannot be read');
    if (books.has(n.id)) return no('the file is damaged: a notebook is in it twice');
    if (n.kind === 'application' && !obj(n.app)) return no(`the file is damaged: the dossier of "${n.name}" is missing`);
    books.set(n.id, { id: n.id, name: n.name, kind: n.kind || 'notebook', notes: 0 });
  }
  for (const n of a.notes) {
    if (!obj(n) || !safeId(n.id) || typeof n.body !== 'string') return no('the file is damaged: a note in it cannot be read');
    if (seen.has(n.id)) return no('the file is damaged: a note is in it twice');
    if (!books.has(n.notebookId)) return no('the file is damaged: a note in it belongs to no notebook');
    seen.add(n.id);
    books.get(n.notebookId).notes++;
  }
  if (a.events !== undefined && !Array.isArray(a.events)) return no('the file is damaged: its calendar cannot be read');
  if (a.versions !== undefined && !obj(a.versions)) return no('the file is damaged: its saved versions cannot be read');
  return { ok: true, error: '', notebooks: [...books.values()] };
}

// there is one inbox and one materials: those of another library go into the ones that are here
const homeOf = (nb, lib) => list(lib.notebooks).find((x) => x.id === nb.id) || (['inbox', 'materials'].includes(nb.kind) ? list(lib.notebooks).find((x) => x.kind === nb.kind) : null) || null;

// a copy of this note that an earlier restore put beside the present one, unchanged since
const copyOf = (n, notes) => { let bin = null; for (const x of notes.values()) if (x.backupOf === n.id && text(x) === text(n)) { if (!x.trashed) return x; bin = x; } return bin; };

export function compare(archive, lib, notesMap) {
  const c = check(archive), notes = asMap(notesMap);
  if (!c.ok) return { notebooks: [] };
  return { notebooks: archive.notebooks.map((nb) => {
    const out = { id: nb.id, name: nb.name, exists: !!homeOf(nb, lib || {}), same: 0, missing: 0, changed: 0, trashed: 0 };
    for (const n of archive.notes) {
      if (n.notebookId !== nb.id) continue;
      const here = notes.get(n.id);
      out[!here ? 'missing' : !sameText(here, n) ? 'changed' : here.trashed && !n.trashed ? 'trashed' : 'same']++;
    }
    return out;
  }) };
}

const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

// what has to be written to bring notebooks back. Nothing that comes in is changed: the answer holds a new library,
// the notes to write, and the versions to save before those notes are written.
export function restore(archive, lib, notesMap, { notebookIds, mode = 'add' } = {}) {
  const c = check(archive);
  if (!c.ok) throw new Error(c.error);
  if (mode !== 'add' && mode !== 'replace') throw new Error(`unknown way to restore: ${mode}`);
  const notes = asMap(notesMap), out = copy(lib) || {}, want = new Set(notebookIds || archive.notebooks.map((n) => n.id));
  const write = [], versions = [], report = { added: 0, copied: 0, replaced: 0, same: 0 }, now = Date.now(), made = dayName(archive.made);
  out.notebooks = list(out.notebooks);
  const home = new Map();
  for (const nb of archive.notebooks) {
    if (!want.has(nb.id)) continue;
    let here = homeOf(nb, out);
    if (!here) { here = copy(nb); out.notebooks.push(here); }
    else if (mode === 'replace' && obj(nb.app) && obj(here.app)) {
      // the dossier has no saved versions, so what is filled in now stays: the file only fills what is empty
      for (const [k, v] of Object.entries(nb.app)) if (k !== 'requirements' && empty(here.app[k]) && !empty(v)) here.app[k] = copy(v);
      const have = list(here.app.requirements), gone = list(nb.app.requirements).filter((r) => obj(r) && !have.some((h) => obj(h) && ((r.id && h.id === r.id) || h.label === r.label)));
      if (gone.length) here.app.requirements = [...have, ...copy(gone)];
    }
    home.set(nb.id, here.id);
  }
  const there = (id) => out.notebooks.some((n) => n.id === id);
  const back = (here, target) => { const n = { ...copy(here), trashed: false }; if (!there(n.notebookId)) n.notebookId = target; return n; };
  for (const n of archive.notes) {
    if (!home.has(n.notebookId)) continue;
    const target = home.get(n.notebookId), here = notes.get(n.id);
    if (!here) {
      write.push({ ...copy(n), notebookId: target });
      const had = archive.versions && Object.hasOwn(archive.versions, n.id) ? list(archive.versions[n.id]) : [];
      for (const v of had) if (obj(v) && Number.isFinite(v.ts)) versions.push({ noteId: n.id, version: copy(v) });
      report.added++;
    } else if (sameText(here, n)) {
      // in the trash, or left behind by a notebook that is gone: it comes back as it is
      if ((here.trashed && !n.trashed) || !there(here.notebookId)) { write.push({ ...back(here, target), trashed: !!here.trashed && !!n.trashed }); report.added++; } else report.same++;
    } else if (mode === 'replace') {
      versions.push({ noteId: n.id, version: { ts: now, auto: false, label: `before the backup${made ? ` of ${made}` : ''} came back`, title: title(here), body: text(here), words: countFor(text(here), 'words') } });
      write.push({ ...copy(n), ...back(here, target), trashed: !!here.trashed && !!n.trashed, title: title(n), body: text(n), modified: now, lastVersion: now, versionedLen: text(here).length, caret: [0, 0], scroll: 0 });
      report.replaced++;
    } else {
      const twin = copyOf(n, notes);
      if (twin && !twin.trashed && there(twin.notebookId)) { report.same++; continue; }
      if (twin) { write.push(back(twin, target)); report.copied++; continue; }
      const beside = { ...copy(n), id: uid(), notebookId: target, trashed: false, title: `${noteTitle(n)} (backup${made ? ' ' + made : ''})`, backupOf: n.id };
      delete beside.lastVersion; delete beside.versionedLen;
      write.push(beside);
      report.copied++;
    }
  }
  // dates of the calendar that are gone come back; the ones that are here stay as they are
  const whole = archive.notebooks.every((n) => want.has(n.id)), ids = new Set(eventsOf(out).map((e) => e.id));
  const dates = eventsOf({ calendar: { events: archive.events } }).filter((e) => e.id && !ids.has(e.id) && (e.appId && archive.notebooks.some((n) => n.id === e.appId) ? home.has(e.appId) : whole));
  if (dates.length) { if (!obj(out.calendar)) out.calendar = {}; out.calendar.events = [...list(out.calendar.events), ...copy(dates)]; }
  const words = list(archive.dictionary).filter((w) => typeof w === 'string' && !list(out.dictionary).includes(w));
  if (words.length) out.dictionary = [...list(out.dictionary), ...words];
  return { lib: out, write, versions, report };
}
