// The organiser page: what kind of note is this, where is it, and would you like it in a notebook. The judgement is in
// core/organise.js. Sorting only writes the key `sorted` on a note; its text, title, notebook and date stay as they are.
// Notes move only when somebody presses the button on the right, and every such move can be taken back, also later.
import { S, on, emit, call, log, set, saveNote, saveLib, saveUi, saveVersion, flush, notebook, byKind, liveNotes, noteTitle } from './state.js';
import { el, $, clear, scramble, grow, countTo, scan, bar, toast, fmtWhen, spaced, sleep } from './fx.js';
import { confirmBox, panel, layerOpen } from './dialogs.js';
import { newNote, uid, hitSnippet, search } from '../core/model.js';
import * as O from '../core/organise.js';
import * as E from './editor.js';
import { brain, models, noAnswer, askBrain } from './brain.js';
import { setPage, selectNote, createNotebook } from './shell.js';

let ui = null, rows = [], at = 0, q = '', shown = 0, picks = null, target = '', busy = null, timer = 0, late = 0;
const SHOW = 200, BATCH = 20;
// the one door to the outside of this page, so that a test can stand in for it
export const net = { read: (url) => call('net.read', { url }), pause: 1100 };

// ---- what is where ----------------------------------------------------------------------------------------------
const list = () => O.sectionList(S.lib.sections);
const setting = (key, or) => (set()[key] === undefined ? or : set()[key]);
export function inScope(n) {
  if (!n || n.trashed || n.collected) return false;
  const nb = notebook(n.notebookId);
  return !!nb && nb.kind !== 'application' && nb.kind !== 'materials' && !!((n.title || '').trim() || (n.body || '').trim());
}
const scope = () => liveNotes().filter(inScope);
const stale = (n) => !n.sorted || n.sorted.hash !== O.hashOf(n);
let ids = null;
const seen = (id) => { ids ||= new Map(list().map((s) => [s.id, s.hidden ? 'unsorted' : s.id])); return ids.get(id) || 'unsorted'; };
export function sectionOf(n) { return inScope(n) && n.sorted ? seen(n.sorted.section) : ''; }

// every section with how many notes and how many single lines of other notes it holds
export function sections() {
  ids = null;
  const by = new Map(list().map((s) => [s.id, { ...s, count: 0, lines: 0, sure: 0 }]));
  for (const n of scope()) {
    const id = sectionOf(n);
    if (!id) continue;
    by.get(id).count++;
    if (n.sorted.sure === 'high') by.get(id).sure++;
    for (const l of n.sorted.lines || []) { const k = seen(l.section); if (k !== id && k !== 'unsorted') by.get(k).lines++; }
  }
  return [...by.values()];
}

// the rows in the middle: whole notes first, then lines that stand in notes about something else
function rowsOf(id) {
  let notes = scope().filter((n) => n.sorted);
  if (q.trim()) notes = search(notes, q);
  const whole = notes.filter((n) => q.trim() || sectionOf(n) === id).map((n) => ({ n, s: n.sorted, key: n.id }));
  if (!q.trim()) whole.sort((a, b) => (a.s.sure === 'high') - (b.s.sure === 'high') || b.n.modified - a.n.modified);
  if (q.trim() || id === 'unsorted') return whole;
  const parts = [];
  for (const n of notes) {
    if (!n.sorted.lines || sectionOf(n) === id || stale(n)) continue;
    const text = new Map(O.splitLines(n.body).map((l) => [O.hash(l.text), l.text]));
    for (const l of n.sorted.lines) if (seen(l.section) === id && text.has(l.h)) parts.push({ n, s: l, line: text.get(l.h), key: n.id + '#' + l.h });
  }
  return [...whole, ...parts];
}

// ---- writing a guess down ------------------------------------------------------------------------------------------
const same = (a, b) => { const plain = (x) => { const { at: _, ...rest } = x || {}; return JSON.stringify(rest, Object.keys(rest).sort()) + JSON.stringify(rest.lines || 0); }; return !!a && !!b && plain(a) === plain(b); };
function put(n, sorted) {
  if (same(n.sorted, sorted)) return false;
  n.sorted = sorted;
  saveNote(n, { touch: false });
  return true;
}
const withLine = (s, h, more) => ({ ...s, lines: s.lines.map((l) => (l.h === h ? { ...l, ...more } : l)) });

// rules and the Mac's name tagger, on this computer, quick
async function ruleSort(notes, step) {
  const own = list();
  let done = 0, changed = 0;
  for (let i = 0; i < notes.length; i += 120) {
    if (busy && busy.stop) break;
    const part = notes.slice(i, i + 120), texts = part.map((n) => O.textOf(n));
    let names = [];
    try { names = await call('ling.names', { texts }); } catch (e) { log('no names', String(e)); }
    part.forEach((n, k) => {
      // it may have been changed or thrown away in the meantime; then the next round takes it
      if (S.notes.get(n.id) !== n || !inScope(n) || O.textOf(n) !== texts[k]) return;
      const g = O.guess(n.body, { title: n.title, names: (Array.isArray(names) && names[k]) || null, code: n.mode === 'code', sections: own });
      if (put(n, O.retally(O.settle(n.sorted, g, O.hashOf(n))))) changed++;
    });
    done += part.length;
    if (step) step(done, notes.length);
    await sleep(0);
  }
  return changed;
}

// ---- asking the model ----------------------------------------------------------------------------------------------
// what is still unsure and has not been asked about: whole notes, or the single lines of a note about several things
function open(kind) {
  const out = [], mark = kind === 'lookup' ? 'looked' : 'asked';
  const wants = (s) => s.sure !== 'high' && s.by !== 'you' && s.by !== 'lookup' && (kind === 'lookup' || s.by !== 'model') && !s[mark];
  for (const n of scope()) {
    if (stale(n) || !O.askable(n)) continue;
    if (n.sorted.lines && n.sorted.lines.length) {
      const text = new Map(O.splitLines(n.body).map((l) => [O.hash(l.text), l.text]));
      if (n.sorted.by === 'you') continue;
      for (const l of n.sorted.lines) if (wants(l) && text.has(l.h) && O.askable(n, text.get(l.h))) out.push({ id: n.id + '#' + l.h, n, h: l.h, text: text.get(l.h), hash: n.sorted.hash });
    } else if (wants(n.sorted)) out.push({ id: n.id, n, h: '', text: O.textOf(n), hash: n.sorted.hash });
  }
  return out;
}
// an answer for a note or a line, unless the note has changed or been decided since the question
function take(item, answer, mark) {
  const n = S.notes.get(item.id.split('#')[0]);
  if (!n || !n.sorted || n.sorted.hash !== item.hash || stale(n) || n.sorted.by === 'you') return false;
  const old = item.h ? (n.sorted.lines || []).find((l) => l.h === item.h) : n.sorted;
  if (!old || old.by === 'you') return false;
  // 'no idea' does not wipe out a hint the rules had
  const better = answer && !(answer.section === 'unsorted' && old.section !== 'unsorted') ? answer : null;
  const more = { ...(better || {}), [mark]: true };
  put(n, item.h ? O.retally(withLine(n.sorted, item.h, more)) : { ...n.sorted, ...more, at: Date.now() });
  return !!better;
}

const askModel = (messages, to, job) => askBrain(messages, { to, stopped: () => job.stop, silent: 180000 });

async function modelSort(items, job) {
  const own = list();
  let done = 0, got = 0, none = 0;
  const total = items.length;
  job.show(0, total);
  const size = job.to.mac ? 6 : BATCH;      // the Mac's own model reads less at a time
  const round = async (part) => {
    const p = O.prompt(part.map((x) => ({ id: x.id, text: x.text })), { sections: own });
    if (!p.batch.length) return [];
    const r = O.readAnswer(await askModel(p.messages, job.to, job), p.batch, { sections: own });
    const by = new Map(part.map((x) => [x.id, x]));
    for (const [id, a] of r.answers) if (take(by.get(id), a, 'asked')) got++;
    return r.missing.map((id) => by.get(id));
  };
  for (let i = 0; i < total && !job.stop; i += size) {
    let left = await round(items.slice(i, i + size));
    // what came back broken is asked once more in small handfuls, and then left alone until the next time
    for (let k = 0; k < left.length && !job.stop; k += 5) none += (await round(left.slice(k, k + 5))).length;
    if (job.stop) break;
    done = Math.min(total, i + size);
    job.show(done, total);
    refresh();
  }
  return { done, got, none, total };
}

// ---- looking names up ----------------------------------------------------------------------------------------------
const lookable = () => open('lookup').map((x) => ({ ...x, name: O.lookupName(x.n, x.h ? x.text : null) })).filter((x) => x.name);
async function lookupSort(items, job) {
  const known = new Map();
  let done = 0, got = 0;
  job.show(0, items.length);
  for (const x of items) {
    if (job.stop) break;
    const key = x.name.toLowerCase();
    if (!known.has(key)) {
      if (known.size) await sleep(net.pause);
      if (job.stop) break;
      const r = await net.read(O.lookupUrl(x.name));
      if (!r || r.error || typeof r.text !== 'string') throw new Error((r && r.error) || 'no answer');
      known.set(key, O.readLookup(r.text, x.name));
    }
    if (take(x, known.get(key), 'looked')) got++;
    done++;
    job.show(done, items.length);
  }
  return { done, got, total: items.length };
}

// ---- one job at a time ---------------------------------------------------------------------------------------------
async function run(name, work, to = null) {
  if (busy) { toast('one thing at a time'); return null; }
  const job = { name, to, stop: false, done: 0, total: 0, show(d, t) { job.done = d; job.total = t; drawJob(); } };
  busy = job;
  drawJob();
  const end = ui ? scan(ui.head) : () => {};
  try { return await work(job); } catch (e) { log('organise', name, String(e)); return { error: String((e && e.message) || e) }; } finally { end(); busy = null; refresh(); }
}
export const working = () => (busy ? busy.name : '');
export const stop = () => { if (busy) { busy.stop = true; drawJob(); } };

// the button 'sort': rules and names for everything, or the model for what is unsure
export async function sortNow({ model = false, quiet = false, only = null } = {}) {
  if (model) return sortByModel(quiet, only);
  const notes = only || scope();
  const r = await run('sorting', async (job) => ({ total: notes.length, changed: await ruleSort(notes, (d, t) => job.show(d, t)), stopped: job.stop }));
  if (!r || r.error) { if (r && !quiet) say('it could not be sorted: ' + r.error); return r; }
  if (!S.lib.sortedAt) { S.lib.sortedAt = Date.now(); saveLib(); }
  emit('sorted');
  if (!quiet) { const u = sections().find((s) => s.id === 'unsorted').count; say(`${spaced(r.total)} notes looked at. ${spaced(u)} of them say too little and are in unsorted.`); }
  return r;
}
async function sortByModel(quiet, only) {
  if (busy) { toast('one thing at a time'); return null; }
  const to = brain(), own = to.local;
  const items = open('model').filter((x) => !only || only.includes(x.n));
  if (!items.length) { if (!quiet) say('nothing left to ask the model about'); return { total: 0 }; }
  if (!own) {
    if (quiet) return null;                                      // never on its own to another computer
    if (!(await confirmBox('This model is not on this Mac', `The text of ${spaced(items.length)} unsure notes and lines would be sent to ${to.name}. Notes that look private are left out. Go on?`, 'send them'))) return null;
  }
  const r = await run('asking the model', async (job) => {
    const m = await models(to);
    if (!m.length) throw new Error(noAnswer(to));
    if (!to.model && !to.mac) to.model = m[0];
    return { ...(await modelSort(items, job)), stopped: job.stop };
  }, to);
  if (!r) { set().lookup = false; saveLib(); emit('settings'); } return r;
  if (r.error) { if (!quiet) say(r.error); return r; }
  await flush();
  emit('sorted');
  if (!quiet) say(`${r.stopped ? 'stopped. ' : ''}the model had an answer for ${spaced(r.got)} of ${spaced(r.stopped ? r.done : r.total)}${r.none ? `, and nothing readable for ${r.none}` : ''}${r.stopped ? '. start it again and it goes on from here' : ''}.`);
  return r;
}
export async function lookupNow() {
  if (busy) { toast('one thing at a time'); return null; }
  if (!setting('lookup', false)) {
    if (!(await confirmBox('Look names up on Wikidata?', 'For a short line that reads like a name or a title, the name itself is sent to wikidata.org, one a second. Nothing else of the note goes with it, and never anything from dreams, private or work. You can turn this off again here.', 'turn it on'))) return null;
    set().lookup = true; saveLib(); emit('settings'); drawTools();
  }
  const items = lookable();
  if (!items.length) { say('no names left to look up'); set().lookup = false; saveLib(); emit('settings'); return { total: 0 }; }
  const r = await run('looking names up', async (job) => ({ ...(await lookupSort(items, job)), stopped: job.stop }));
  if (!r) { set().lookup = false; saveLib(); emit('settings'); } return r;
  emit('sorted');
  say(r.error ? 'the lookup stopped: ' + r.error : `${r.stopped ? 'stopped. ' : ''}${spaced(r.got)} of ${spaced(r.done)} names found.`);
  set().lookup = false; saveLib(); emit('settings');
  return r;
}

// ---- on its own, a little after a note is left ------------------------------------------------------------------------
// only once somebody has used the organiser: the first sorting of a whole library is not done behind anyone's back
export function noteSaved() { if (S.lib && S.lib.sortedAt && setting('autosort', true)) { clearTimeout(late); late = setTimeout(catchUp, 4000); } }
async function catchUp() {
  if (busy) { noteSaved(); return; }
  const writing = S.ui.page === 'write' ? S.ui.noteId : '';
  const some = scope().filter((n) => n.id !== writing && stale(n));
  if (!some.length) return;
  await sortNow({ quiet: true, only: some });
  if (setting('autosortModel', true) && brain().local) await sortNow({ model: true, quiet: true, only: some });
}

// ---- saying that it is something else ----------------------------------------------------------------------------------
const back = [];
export function correct(row, id) {
  if (!row || !list().some((s) => s.id === id)) return;
  const n = row.n, said = { section: id, sure: 'high', why: 'you said so', by: 'you' };
  back.push({ id: n.id, was: n.sorted, key: row.key });
  put(n, row.line ? withLine(n.sorted, row.s.h, said) : { ...n.sorted, ...said, at: Date.now(), hash: O.hashOf(n) });
  emit('sorted');
  redraw(true);
}
export function undoCorrect() {
  const b = back.pop(), n = b && S.notes.get(b.id);
  if (!n) { toast('nothing to take back'); return; }
  put(n, b.was); emit('sorted'); redraw(true);
  const k = rows.findIndex((r) => r.key === b.key);
  if (k >= 0) pick(k);
}

// ---- placing ---------------------------------------------------------------------------------------------------------
const NEW = '+new';
const placeable = (id) => (['unsorted'].includes(id) ? [] : scope().filter((n) => sectionOf(n) === id && n.notebookId !== target));
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export async function placeNow(id = cur()) {
  const sec = list().find((s) => s.id === id), go = placeable(id).filter((n) => picks.has(n.id));
  if (!go.length || !sec) return null;
  let nb = target === NEW ? null : notebook(target), made = false;
  if (!nb) { nb = createNotebook(upper(sec.name)); made = true; }
  const p = O.place(go, { section: id, notebookId: nb.id, made });
  if (!p) return null;
  (S.lib.placed ||= []).push(p.record);
  saveLib();
  for (const c of p.changes) { const n = S.notes.get(c.id); n.placedFrom = c.placedFrom; n.notebookId = c.notebookId; saveNote(n, { touch: false }); }
  await flush();
  target = nb.id;
  emit('notes'); emit('lib');
  say(`${count(p.changes.length, 'note')} put in “${nb.name}”. it can be taken back on the right.`);
  redraw();
  return p.record;
}
export async function unplaceNow(record) {
  const r = O.unplace(record, S.notes, S.lib.notebooks), home = notebook(record.notebookId);
  for (const c of r.changes) { const n = S.notes.get(c.id); n.notebookId = c.notebookId; delete n.placedFrom; saveNote(n, { touch: false }); }
  S.lib.placed = (S.lib.placed || []).filter((x) => x !== record);
  // a notebook that was made for this goes again, if nothing at all is in it, the trash included
  if (record.made && home && home.kind === 'notebook' && ![...S.notes.values()].some((n) => n.notebookId === home.id)) {
    S.lib.notebooks = S.lib.notebooks.filter((x) => x !== home);
    if (S.ui.sel && S.ui.sel.type === 'notebook' && S.ui.sel.id === home.id) { S.ui.sel = { type: 'all', id: '' }; saveUi(); }
  }
  saveLib();
  await flush();
  target = '';
  emit('notes'); emit('lib');
  say(`${count(r.changes.length, 'note')} back where ${r.changes.length === 1 ? 'it was' : 'they were'}.` + (r.left.length ? ` ${count(r.left.length, 'other')} moved on since and ${r.left.length === 1 ? 'stays' : 'stay'}.` : ''));
  redraw();
  return r;
}

// ---- one note with all the loose lines ----------------------------------------------------------------------------------
let unsureToo = true;
const loose = (id) => O.looseLines(scope().filter((n) => !stale(n)), id, { unsure: unsureToo, sectionOf });
const collection = (id) => liveNotes().find((n) => n.collected && n.collected.section === id);
const fresh = (id) => { const c = collection(id); return O.collect(loose(id), { body: c ? c.body : '', have: c ? c.collected.have : [] }).added; };
export async function collectNow(id = cur()) {
  const sec = list().find((s) => s.id === id);
  if (!sec) return null;
  E.stash();
  let n = collection(id);
  const r = O.collect(loose(id), { body: n ? n.body : '', have: n ? n.collected.have : [] });
  if (!r.added) { say('nothing new to collect'); return { added: 0, id: n ? n.id : '' }; }
  if (n) {
    await saveVersion(n, { auto: true, label: 'before collecting' });
    n.body = r.body; n.collected = { ...n.collected, have: r.have };
    saveNote(n);
  } else {
    const nb = O.matchNotebook(sec, S.lib.notebooks) || byKind('inbox');
    n = newNote(nb.id, { title: O.collectTitle(sec.name), body: r.body, collected: { section: id, have: r.have } });
    S.notes.set(n.id, n);
    saveNote(n);
  }
  await flush();
  if (S.ui.noteId === n.id) E.load();
  emit('notes');
  say(`${count(r.added, 'line')} added to “${n.title}”. the notes they come from are as they were.`);
  redraw();
  return { added: r.added, id: n.id };
}

// ---- your own sections ---------------------------------------------------------------------------------------------------
const mine = () => { const m = (S.lib.sections ||= {}); m.names ||= {}; m.hidden ||= []; m.added ||= []; return m; };
export function renameSection(id, name) { const m = mine(), v = name.trim().slice(0, 40); if (!v || v === (O.SECTIONS.find((s) => s.id === id) || {}).name) delete m.names[id]; else m.names[id] = v; changedSections(); }
export function hideSection(id, hide) { const m = mine(); if (id === 'unsorted') return; m.hidden = m.hidden.filter((x) => x !== id); if (hide) m.hidden.push(id); if (hide && cur() === id) S.ui.orgSection = 'unsorted'; changedSections(); }
export function addSection(name) { const v = name.trim().slice(0, 40); if (!v) return ''; const id = 'own-' + uid(); mine().added.push({ id, name: v }); changedSections(); return id; }
function changedSections() { ids = null; saveLib(); emit('sorted'); redraw(); }
function editSections() {
  panel('Sections', (body, done) => {
    const draw = () => {
      clear(body);
      for (const s of list()) {
        const inp = el('input.edit', { type: 'text', value: s.name, 'aria-label': 'name of ' + s.name, spellcheck: 'false', data: { section: s.id } });
        inp.addEventListener('change', () => renameSection(s.id, inp.value));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
        body.append(el('div.row' + (s.hidden ? '.off' : ''), {}, el('span.org-k', { text: s.key }), inp,
          s.id === 'unsorted' ? el('span.v', { text: 'always there' }) : el('button.mini', { text: s.hidden ? 'show' : 'hide', data: { hide: s.id }, onclick: () => { hideSection(s.id, !s.hidden); draw(); } })));
      }
      const add = el('input', { type: 'text', id: 'org-add', placeholder: 'a section of your own', 'aria-label': 'a section of your own', spellcheck: 'false' });
      add.addEventListener('keydown', (e) => { if (e.key === 'Enter' && add.value.trim()) { e.preventDefault(); addSection(add.value); draw(); $('#org-add').focus(); } });
      body.append(el('div.row', {}, el('span.org-k', { text: '+' }), add));
      body.append(el('div.hint', { text: 'Hiding a section loses nothing: its notes show under unsorted until you bring it back. A section of your own takes notes that name it, notes the model puts there, and those you put there.' }));
      body.append(el('div.btns', {}, el('button.btn.main', { text: 'done', id: 'dlg-ok', onclick: () => done(true) })));
    };
    draw();
  });
}

// ---- the page --------------------------------------------------------------------------------------------------------------
const cur = () => { const l = list(), id = S.ui.orgSection; return l.some((s) => s.id === id && !s.hidden) ? id : 'dreams'; };
const count = (n, word) => `${spaced(n)} ${word}${n === 1 ? '' : 's'}`;
function say(text) { if (S.ui.page === 'organise' && ui) { ui.say.textContent = text; ui.say.classList.add('on'); } else toast(text); }

export function init() {
  build();
  on('page', (p, was) => {
    if (p === 'organise') arrive();
    else if (was === 'write') noteSaved();
  });
  on('note', noteSaved);
  on('notes', () => { noteSaved(); refresh(); });
  on('lib', refresh);
  on('settings', () => { if (S.ui.page === 'organise') drawTools(); });
  document.addEventListener('keydown', keys);
  if (S.ui.page === 'organise') arrive();
}
const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { if (S.ui.page === 'organise') redraw(); }, 60); };

async function arrive() {
  target = ''; picks = null;
  renderOrganise(true);
  // the first time everything, later only what is new. Rules and names only, on this Mac.
  const some = scope().filter(stale);
  if (some.length && !busy && setting('autosort', true)) await sortNow({ only: some, quiet: some.length < 20 });
}

function build() {
  const page = $('#page-organise');
  if (!page) return;
  clear(page);
  const search2 = el('input', { id: 'org-q', type: 'text', placeholder: 'search all sorted notes', 'aria-label': 'search all sorted notes', spellcheck: 'false', autocomplete: 'off' });
  search2.addEventListener('input', () => { q = search2.value; at = 0; shown = 0; redraw(); });
  search2.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); search2.value = ''; q = ''; at = 0; search2.blur(); redraw(); }
    else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); search2.blur(); pick(0); }
  });
  ui = {
    page, q: search2,
    say: el('div', { id: 'org-say', role: 'status' }), job: el('div', { id: 'org-job' }), tools: el('div', { id: 'org-tools' }),
    left: el('div', { id: 'org-sections', role: 'listbox', 'aria-label': 'sections' }),
    head: el('div', { id: 'org-head' }), num: el('span.num', { id: 'org-num' }), name: el('div', { id: 'org-name' }), about: el('div', { id: 'org-about' }),
    list: el('div', { id: 'org-list', role: 'listbox', 'aria-label': 'notes', tabindex: '0' }), keys: el('div', { id: 'org-keys' }),
    right: el('div', { id: 'org-place' }),
  };
  ui.head.append(ui.num, el('div.org-title', {}, ui.name, ui.about));
  page.append(
    el('div', { id: 'org-top' }, ui.say, ui.job, ui.tools),
    el('div', { id: 'org-cols' },
      el('div', { id: 'org-left' }, ui.left, el('div.org-foot', {}, el('button.mini', { id: 'org-edit', text: 'rename, hide or add', onclick: editSections }))),
      el('div', { id: 'org-mid' }, ui.head, el('div', { id: 'org-find' }, ui.q), ui.list, ui.keys), ui.right));
  ui.list.addEventListener('focus', () => { if (!rows.length) return; mark(); });
}

export function renderOrganise(flap = false) {
  if (!ui) build();
  if (!ui) return;
  redraw(false, flap);
  if (flap) grow(ui.left);
}
export function openSection(id) {
  S.ui.orgSection = id; saveUi();
  q = ''; if (ui) ui.q.value = '';
  at = 0; shown = 0; target = ''; picks = null;
  if (S.ui.page !== 'organise') setPage('organise'); else renderOrganise();
}

function redraw(keep = false, flap = false) {
  if (!ui) return;
  const all = sections(), id = cur(), sec = all.find((s) => s.id === id), was = rows[at] && rows[at].key;
  drawTools(); drawJob();
  // left
  clear(ui.left);
  const top = Math.max(1, ...all.map((s) => s.count));
  for (const s of all) {
    if (s.hidden) continue;
    const r = el('button.org-sec' + (s.id === id && !q.trim() ? '.on' : '') + (s.count ? '' : '.nil'), { role: 'option', 'aria-selected': String(s.id === id), data: { id: s.id }, title: s.about, onclick: () => openSection(s.id) },
      el('span.org-k', { text: s.key }), el('span.l', { text: s.name }), el('span.v', { text: s.count || s.lines ? spaced(s.count) + (s.lines ? ` +${s.lines}` : '') : '' }), bar(100 * s.count / top));
    ui.left.append(r);
  }
  // middle
  rows = rowsOf(id);
  const k = !keep && was ? rows.findIndex((r) => r.key === was) : -1;
  at = Math.max(0, Math.min(k >= 0 ? k : at, rows.length - 1));
  shown = Math.max(SHOW, shown, at + 20);
  const whole = rows.filter((r) => !r.line).length, lines = rows.length - whole;
  if (flap) countTo(ui.num, q.trim() ? rows.length : sec.count); else { cancelAnimationFrame(ui.num._count || 0); ui.num.textContent = spaced(q.trim() ? rows.length : sec.count); }
  const name = q.trim() ? 'found' : sec.name;
  if (flap) scramble(ui.name, name); else ui.name.textContent = name;
  ui.about.textContent = q.trim() ? 'in all sections' : [sec.id === 'unsorted' ? 'too little to go by, or two things at once' : sec.about, sec.count ? `sure of ${spaced(sec.sure)}` : '', lines ? `${count(lines, 'line')} in other notes` : ''].filter(Boolean).join('. ');
  drawList();
  drawKeys(all);
  drawPlace(sec);
}

function drawList() {
  const keep = ui.list.scrollTop;
  clear(ui.list);
  if (!rows.length) {
    const total = scope().length, sorted = scope().filter((n) => n.sorted).length;
    ui.list.append(el('div.org-nil', { text: q.trim() ? 'nothing found' : !total ? 'no notes yet. what you write outside applications and materials is sorted here.' : !sorted ? 'nothing is sorted yet. press sort above: it reads the notes on this Mac and changes nothing in them.' : 'nothing here' }));
    return;
  }
  rows.slice(0, shown).forEach((r, i) => ui.list.append(drawRow(r, i)));
  if (rows.length > shown) ui.list.append(el('button.org-more', { text: `show ${spaced(Math.min(SHOW, rows.length - shown))} more of ${spaced(rows.length)}`, onclick: () => { shown += SHOW; drawList(); } }));
  ui.list.scrollTop = keep;
  mark();
}
const BY = { rules: '', names: 'a name found by the Mac', model: 'the model', lookup: 'looked up', you: '' };
function drawRow(r, i) {
  const { n, s } = r, first = r.line || (O.splitLines(n.body)[0] || { text: '' }).text, title = noteTitle(n);
  const main = r.line || (q.trim() ? hitSnippet(n, q) || first : first) || title;
  const more = r.line ? `in “${title}”` : title && !main.startsWith(title.replace(/\u2026$/, '')) ? title : '';
  const nb = notebook(n.notebookId);
  return el('div.org-row' + (r.line ? '.part' : ''), { role: 'option', id: 'org-r' + i, data: { i, id: n.id }, onclick: () => pick(i, false), ondblclick: () => enter(i) },
    el('span.org-sure', { title: s.by === 'you' ? 'you said so' : s.sure === 'high' ? 'sure' : 'a guess', data: { sure: s.by === 'you' ? 'you' : s.sure } }),
    el('div.t', {}, el('b', { text: main.slice(0, 260) }), el('small', {}, el('span', { text: [q.trim() ? list().find((x) => x.id === sectionOf(n)).name : '', s.sure === 'high' ? '' : 'perhaps', BY[s.by], s.why].filter(Boolean).join(': ').replace('perhaps: ', 'perhaps. ') }))),
    el('div.w', {}, more ? el('span', { text: more }) : null, el('span', { text: `${nb ? nb.name : ''}  ${fmtWhen(n.created || n.modified)}` })));
}
function mark() {
  for (const x of ui.list.querySelectorAll('.org-row.on')) { x.classList.remove('on'); x.removeAttribute('aria-selected'); }
  const r = ui.list.querySelector(`.org-row[data-i="${at}"]`);
  if (!r) return;
  r.classList.add('on'); r.setAttribute('aria-selected', 'true');
  ui.list.setAttribute('aria-activedescendant', r.id);
}
function pick(i, reveal = true) {
  if (!rows.length) return;
  at = Math.max(0, Math.min(rows.length - 1, i));
  if (at >= shown) { shown = at + SHOW; drawList(); }
  mark();
  drawKeys();
  const r = ui.list.querySelector(`.org-row[data-i="${at}"]`);
  if (reveal && r) r.scrollIntoView({ block: 'nearest' });
}
function enter(i = at) { const r = rows[i]; if (!r) return; setPage('write'); selectNote(r.n.id, { reveal: true }); }

function drawKeys(all = list()) {
  clear(ui.keys);
  const r = rows[at];
  if (!r) return;
  ui.keys.append(el('div.lbl', { text: r.line ? 'this line is' : 'this one is' }));
  const box = el('div.org-kk');
  const now = seen(r.s.section);
  for (const s of all) if (!s.hidden) box.append(el('button.org-key' + (s.id === now ? '.on' : ''), { data: { to: s.id }, title: s.id === now ? 'where it is now; press to say that this is right' : 'put it in ' + s.name, onclick: () => correct(rows[at], s.id) }, el('b', { text: s.key }), el('span', { text: s.name })));
  ui.keys.append(box, el('div.org-help', { text: 'letter: move it   ↑ ↓ next   ← → section   return opens it   z takes back   / search' }));
}

function drawTools() {
  if (!ui) return;
  clear(ui.tools);
  if (busy) { ui.tools.append(el('button.btn.main', { id: 'org-stop', text: busy.stop ? 'stopping' : 'stop', onclick: stop })); return; }
  const m = open('model').length, looked = setting('lookup', false), names = looked ? lookable().length : 0;
  const own = brain().local;
  ui.tools.append(...[
    el('button.btn', { id: 'org-sort', text: 'sort again', title: 'rules and names, on this Mac. what you decided stays', onclick: () => sortNow() }),
    el('button.btn', { id: 'org-model', text: m ? `ask the model about ${spaced(m)}` : 'ask the model', title: own ? 'the model on this Mac reads the unsure ones; never the private ones' : 'this model is on another computer; you are asked before anything is sent', onclick: () => sortNow({ model: true }) }),
    el('button.btn', { id: 'org-lookup', text: looked ? `look up ${count(names, 'name')}` : 'look names up: off', title: 'sends short names to wikidata.org, one a second', onclick: lookupNow }),
    looked ? el('button.mini', { id: 'org-lookup-off', text: 'off', title: 'turn the lookup off', onclick: () => { set().lookup = false; saveLib(); emit('settings'); drawTools(); } }) : null].filter(Boolean));
  if (!S.lib.sortedAt) $('#org-sort', ui.tools).textContent = 'sort';
}
function drawJob() {
  if (!ui) return;
  ui.page.classList.toggle('busy', !!busy);
  if (!busy) { clear(ui.job); return; }
  const text = `${busy.name}${busy.total ? `, ${spaced(busy.done)} of ${spaced(busy.total)}` : ''}`;
  let t = ui.job.querySelector('span');
  if (!t) { ui.say.classList.remove('on'); ui.say.textContent = ''; ui.job.append(t = el('span', {}), el('span.bar3.sig', {}, el('i', {}))); drawTools(); }
  t.textContent = text;
  ui.job.querySelector('i').style.width = (busy.total ? Math.round(100 * busy.done / busy.total) : 0) + '%';
  if (busy.stop) { const b = $('#org-stop', ui.tools); if (b) b.textContent = 'stopping'; }
}

function drawPlace(sec) {
  const side = ui.right, keep = side.querySelector('#org-ticks') ? side.querySelector('#org-ticks').scrollTop : 0, fk = document.activeElement && side.contains(document.activeElement) ? document.activeElement.id : '';
  clear(side);
  if (sec.id !== 'unsorted' && !q.trim()) {
    const fit = O.matchNotebook(sec, S.lib.notebooks);
    if (!target || (target !== NEW && !notebook(target))) target = fit ? fit.id : NEW;
    const can = placeable(sec.id);
    if (!picks || picks.of !== sec.id) { picks = new Set(can.filter((n) => n.sorted.sure === 'high').map((n) => n.id)); picks.of = sec.id; picks.known = new Set(can.map((n) => n.id)); }
    for (const n of can) if (!picks.known.has(n.id)) { picks.known.add(n.id); if (n.sorted.sure === 'high') picks.add(n.id); }
    const on2 = () => can.filter((n) => picks.has(n.id)).length;
    const choose = el('select', { id: 'org-target', 'aria-label': 'notebook' }, fit ? null : el('option', { value: NEW, text: `a new one, “${upper(sec.name)}”` }),
      S.lib.notebooks.filter((x) => x.kind === 'notebook' || x.kind === 'inbox').map((x) => el('option', { value: x.id, text: x.name })), fit ? el('option', { value: NEW, text: `a new one, “${upper(sec.name)}”` }) : null);
    choose.value = target;
    choose.addEventListener('change', () => { target = choose.value; redraw(); });
    const go = el('button.btn.main', { id: 'org-go', onclick: () => placeNow(sec.id) });
    const label = () => { const k = on2(); go.textContent = k ? `put ${count(k, 'note')} there` : 'nothing ticked'; go.disabled = !k; };
    const ticks = el('div', { id: 'org-ticks' });
    for (const n of can.slice().sort((a, b) => (b.sorted.sure === 'high') - (a.sorted.sure === 'high') || b.modified - a.modified)) {
      const box = el('input', { type: 'checkbox', 'aria-label': noteTitle(n), data: { id: n.id } });
      box.checked = picks.has(n.id);
      box.addEventListener('change', () => { if (box.checked) picks.add(n.id); else picks.delete(n.id); label(); });
      const nb = notebook(n.notebookId);
      ticks.append(el('label.org-tick' + (n.sorted.sure === 'high' ? '' : '.un'), {}, box, el('i', {}), el('span.l', { text: noteTitle(n) }), el('span.v', { text: nb ? nb.name : '' })));
    }
    label();
    const all = (f) => { for (const n of can) if (f(n)) picks.add(n.id); else picks.delete(n.id); redraw(); };
    side.append(el('div.org-box.corner', { id: 'org-put' }, el('div.lbl', { text: 'put them in a notebook' }), el('div.org-pick', {}, choose, el('span.lbl.sub', { text: 'change' })),
      can.length ? [el('div.org-which', {}, el('span', { text: 'only the sure ones are ticked' }), el('button.mini', { text: 'sure', id: 'org-sure', onclick: () => all((n) => n.sorted.sure === 'high') }), el('button.mini', { text: 'all', id: 'org-all', onclick: () => all(() => true) }), el('button.mini', { text: 'none', id: 'org-none', onclick: () => all(() => false) })), ticks, go]
        : el('p', { text: sec.count ? 'they are all there already.' : 'no notes to put anywhere yet.' })));
    if (sec.id !== 'private' && sec.id !== 'dreams' && sec.id !== 'work') {
      const c = collection(sec.id), k = fresh(sec.id);
      const un = el('input', { type: 'checkbox', id: 'org-unsure' });
      un.checked = unsureToo;
      un.addEventListener('change', () => { unsureToo = un.checked; redraw(); });
      side.append(el('div.org-box', { id: 'org-coll' }, el('div.lbl', { text: 'one note with the loose lines' }),
        el('p', { text: c ? `“${c.title}” is there. new lines go at its end, the rest is left as you have it.` : `short notes and single lines, copied into “${O.collectTitle(sec.name)}”. the notes themselves stay.` }),
        el('label.org-tick', {}, un, el('i', {}), el('span.l', { text: 'the unsure ones as well' })),
        el('div.org-two', {}, el('button.btn', { id: 'org-collect', text: k ? (c ? `add ${count(k, 'line')}` : `collect ${count(k, 'line')}`) : 'nothing new', onclick: () => collectNow(sec.id), disabled: k ? null : 'disabled' }),
          c ? el('button.mini', { text: 'open it', id: 'org-opencoll', onclick: () => { setPage('write'); selectNote(c.id, { reveal: true }); } }) : null)));
    }
  } else side.append(el('div.org-box', {}, el('div.lbl', { text: 'putting notes in notebooks' }), el('p', { text: q.trim() ? 'close the search to do this for a section.' : 'pick a section on the left. what is unsorted stays where it is.' })));
  const past = (S.lib.placed || []).slice(-6).reverse();
  if (past.length) side.append(el('div.org-box', { id: 'org-past' }, el('div.lbl', { text: 'put in a notebook before' }), past.map((p) => {
    const nb = notebook(p.notebookId);
    return el('div.org-was', {}, el('span.l', { text: `${count((p.notes || []).length, 'note')} in ${nb ? nb.name : 'a notebook that is gone'}` }), el('span.v', { text: fmtWhen(p.at) }), el('button.mini.org-undo', { text: 'take back', data: { at: p.at }, onclick: () => unplaceNow(p) }));
  })));
  const t2 = side.querySelector('#org-ticks'); if (t2) t2.scrollTop = keep;
  if (fk && document.getElementById(fk)) document.getElementById(fk).focus();
}

// ---- keys ----------------------------------------------------------------------------------------------------------------
function keys(e) {
  if (S.ui.page !== 'organise' || !ui || layerOpen() || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  const t = e.target, field = t && /^(?:INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  if (field && !(t.type === 'checkbox' && /^[a-z/]$/.test(e.key))) return;
  const onButton = t && t.tagName === 'BUTTON';
  const go = (fn) => { e.preventDefault(); fn(); };
  if (e.key === 'ArrowDown') return go(() => pick(at + 1));
  if (e.key === 'ArrowUp') return go(() => pick(at - 1));
  if (e.key === 'PageDown') return go(() => pick(at + 12));
  if (e.key === 'PageUp') return go(() => pick(at - 12));
  if (e.key === 'Home') return go(() => pick(0));
  if (e.key === 'End') return go(() => pick(rows.length - 1));
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return go(() => { const l = list().filter((s) => !s.hidden), k = l.findIndex((s) => s.id === cur()); openSection(l[(k + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length].id); });
  if (e.key === 'Enter' && !onButton) return go(() => enter());
  if (e.key === '/') return go(() => { ui.q.focus(); ui.q.select(); });
  if (e.key === 'Escape' && busy) return go(stop);
  if (e.key === 'z') return go(undoCorrect);
  if (e.repeat) return;
  const s = list().find((x) => !x.hidden && x.key && x.key === e.key.toLowerCase());
  if (s && rows[at]) go(() => correct(rows[at], s.id));
}
