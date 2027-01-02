// The inspector (cmd-I): what there is to know about the open note. info = limit, prompt, the numbers;
// marks = everything the proofreader found; versions = the saves you can go back to; words = alternatives and
// the words you lean on; assist = an optional language model on this Mac.
import { S, on, emit, note, set, saveNote, saveUi, saveLib, call, saveVersion, hue, liveNotes, noteTitle, limitState } from './state.js';
import { el, $, clear, row, fmtWhen, fmtTime, spaced, toast, rise } from './fx.js';
import { backlinks } from '../core/model.js';
import { fmtDuration, wordAt, frequency, clean, countFor } from '../core/text.js';
import { stateOf } from '../core/correct.js';
import * as E from './editor.js';
import * as C from './check.js';
import { selectNote, askLimit, togglePin, duplicateNote, copyClean, exportNote, trashNote, setPage } from './shell.js';
import { confirmBox } from './dialogs.js';
import { brain, noAnswer, mayLeave } from './brain.js';
import { look, openNote } from './ask.js';
import { draftPrompt, invented, mayAsk } from '../core/mind.js';
import { todayIso } from '../core/model.js';

const TABS = ['info', 'marks', 'versions', 'words', 'related', 'assist'];
let preview = null;          // the version being looked at
let near = { word: '', list: [], at: null };
let nearTimer = 0;

export function init() {
  const insp = $('#inspector');
  insp.append(el('div', { id: 'insp-tabs' }, TABS.map((t) => el('button.tab', { text: t, data: { tab: t }, onclick: () => show(t) }))), el('div', { id: 'insp-body' }));
  const again = () => { if (S.ui.inspector) render(); };
  on('note', () => { preview = null; near = { word: '', list: [], at: null }; assist.text = ''; assist.error = ''; again(); });
  on('issues', () => { if (S.ui.inspector && S.ui.inspTab === 'marks') render(); });
  on('stats', () => { if (S.ui.inspector && S.ui.inspTab === 'info' && document.activeElement?.id !== 'insp-prompt') render(); });
  on('versions', () => { if (S.ui.inspector && S.ui.inspTab === 'versions') render(); });
  on('caret', () => { if (S.ui.inspector && S.ui.inspTab === 'words') { clearTimeout(nearTimer); nearTimer = setTimeout(loadNear, 260); } });
  window.fsAssist = onAssist;
}

export function toggle(force) {
  S.ui.inspector = force === undefined ? !S.ui.inspector : !!force;
  $('#inspector').classList.toggle('on', S.ui.inspector);
  saveUi();
  if (S.ui.inspector) render();
  requestAnimationFrame(() => emit('layout'));
}
export function show(tab) {
  if (TABS.includes(tab)) S.ui.inspTab = tab;
  if (!S.ui.inspector) toggle(true); else { saveUi(); render(); }
  rise($('#insp-body').children, { ms: 200, step: 12, by: 5 });
}

export function render() {
  $('#inspector').classList.toggle('on', !!S.ui.inspector);
  for (const t of $('#insp-tabs').children) t.classList.toggle('on', t.dataset.tab === S.ui.inspTab);
  const body = clear($('#insp-body'));
  const n = note();
  if (!n) { body.append(el('div.hint', { text: 'no note is open' })); return; }
  ({ info, marks, versions, words, related, assist: assistTab })[S.ui.inspTab](body, n);
}

// ---- info ---------------------------------------------------------------------------------------------------------
function info(body, n) {
  const st = E.currentStats();
  const ls = limitState(n);
  body.append(el('div.head', { text: 'Limit' }));
  body.append(row('Limit', n.limit ? `${spaced(n.limit.n)} ${n.limit.unit}` : 'none', () => askLimit(n), { id: 'in-limit' }));
  if (ls) body.append(row(ls.over ? 'Over by' : 'Left', spaced(Math.abs(ls.max - ls.count)), null, { cls: '' }));
  body.append(el('div.cap', { text: 'the question you are answering' }));
  const ta = el('textarea', { id: 'insp-prompt', placeholder: 'paste the prompt from the application here; it stays in view above the text', spellcheck: 'false' });
  ta.value = n.prompt || '';
  ta.addEventListener('input', () => { n.prompt = ta.value; saveNote(n, { touch: false }); E.renderPrompt(); });
  body.append(ta);
  body.append(el('div.head', { text: 'Numbers' }));
  body.append(row('Words', spaced(st.words)), row('Characters', spaced(st.chars)), row('Without spaces', spaced(st.charsNoSpace)), row('Sentences', spaced(st.sentences)),
    row('Paragraphs', spaced(st.paragraphs)), row('Words a sentence', String(st.avgSentence)), row('Longest sentence', st.longestSentence + ' w'),
    row('Different words', spaced(st.vocab)), row('To read', fmtDuration(st.readSeconds)), row('To say aloud', fmtDuration(st.speakSeconds)),
    row('School grade', String(st.grade), null, { title: 'Flesch-Kincaid: roughly the school year a reader needs. 8 to 10 reads easily.' }));
  body.append(el('div.head', { text: 'Note' }));
  body.append(row('Kind', n.mode === 'code' ? 'patch, exact text' : 'writing', () => { E.setPatch(n.mode !== 'code'); render(); }, { id: 'in-kind', title: 'a patch (code, Orca) is kept exactly: not wrapped, not completed, not checked' }));
  body.append(row('Made', fmtWhen(n.created)), row('Edited', fmtWhen(n.modified)));
  body.append(row(n.pinned ? 'Unpin' : 'Pin to the top', '', () => { togglePin(n.id); render(); }), row('Duplicate', '', () => duplicateNote(n.id)),
    row('Copy clean text', 'shift cmd C', () => copyClean(n)), row('Export', 'cmd E', () => exportNote(n)), row('Move to trash', '', () => trashNote(n.id)));
  const back = backlinks(n, liveNotes());
  if (back.length) {
    body.append(el('div.head', { text: 'Linked from' }));
    for (const b of back) body.append(row(noteTitle(b), '', () => selectNote(b.id, { reveal: true })));
  }
}

// ---- marks --------------------------------------------------------------------------------------------------------
function marks(body, n) {
  const list = C.shownIssues();
  body.append(row('Check the whole note', 'cmd ;', () => C.sweep(), { id: 'in-sweep' }), row('Review one by one', 'shift cmd ;', () => setPage('review'), { id: 'in-review' }));
  const kinds = {};
  for (const i of list) kinds[i.kind] = (kinds[i.kind] || 0) + 1;
  body.append(el('div.head', { text: list.length ? `${list.length} ${list.length === 1 ? 'mark' : 'marks'}` : 'Clean' }));
  if (!list.length) body.append(el('div.hint', { text: 'nothing to mark in this note' }));
  for (const [k, c] of Object.entries(kinds)) body.append(el('div.row', {}, el('span.l', {}, el('span.tag', { text: k, style: `background:${hue(k)};margin-right:8px` })), el('span.v', { text: String(c) })));
  body.append(el('div.cap', { text: ' ' }));
  for (const i of list.slice(0, 200)) {
    const d = el('div.iss', { title: i.message }, el('span.dot', { style: `background:${hue(i.kind)}` }), el('span.w', { text: (i.text || '').replace(/\s+/g, ' ').slice(0, 26) || '(space)' }), el('span.d', { text: i.message }));
    d.addEventListener('click', () => { E.focus(); E.setSel(i.start + i.len, undefined, { center: true }); if (i.kind !== 'long') C.showPop(i, { keys: true }); });
    body.append(d);
  }
  if ((n.ignored || []).length) body.append(el('div.cap', { text: ' ' }), row('Bring back what you ignored', String(n.ignored.length), () => { n.ignored = []; saveNote(n, { touch: false }); C.runCheck({ announce: false }); }, { id: 'in-unignore' }));
  corrections(body, n);
}

// every word that was corrected, by you or by itself, newest first; each can be taken back and put right again
function corrections(body, n) {
  const list = n.corrections || [];
  if (!list.length) return;
  const text = E.ed.text;
  body.append(el('div.head', { text: `${list.length} corrected` }));
  for (const c of [...list].reverse()) {
    const st = stateOf(c, text), line = text.slice(0, c.at).split('\n').length;
    const r = row(`${c.was} → ${c.now}`, { there: 'take back', back: 'put right', changed: 'changed since' }[st],
      () => { E.focus(); E.setSel(c.at + (st === 'back' ? c.was : st === 'there' ? c.now : '').length, undefined, { center: true }); },
      { cls: 'corr', title: `line ${line}, ${fmtWhen(c.ts)} ${fmtTime(c.ts)}, ${c.auto ? 'by itself' : 'by you'}` });
    r.append(el('span.where', { text: `line ${line}, ${c.auto ? 'by itself' : 'by you'}` }));
    if (st !== 'changed') r.querySelector('.v').addEventListener('click', (e) => {
      e.stopPropagation();
      const [from, to] = st === 'there' ? [c.now, c.was] : [c.was, c.now];
      if (stateOf(c, E.ed.text) === st) E.replace(c.at, c.at + from.length, to);
      render();
    });
    body.append(r);
  }
}

// ---- versions -----------------------------------------------------------------------------------------------------
async function versions(body, n) {
  body.append(row('Save a version now', 'cmd S', async () => { await saveVersion(n, { label: 'saved' }); toast('version saved'); }, { id: 'in-save' }));
  body.append(el('div.hint', { text: 'Everything you write is saved by itself. A version is a copy of the note as it is now, to go back to: one is kept when you start editing, and every ' + set().autoVersion + ' minutes while you write.' }));
  let list = [];
  try { list = await call('store.versions', { noteId: n.id }); } catch (e) { list = []; }
  if (note() !== n || S.ui.inspTab !== 'versions') return;
  body.append(el('div.head', { text: list.length ? `${list.length} ${list.length === 1 ? 'version' : 'versions'}` : 'No versions yet' }));
  for (const v of list) {
    const r = row(fmtWhen(v.ts) + (fmtWhen(v.ts).includes(':') ? '' : ' ' + fmtTime(v.ts)), `${spaced(v.words || 0)} w  ${v.auto ? 'auto' : v.label || 'saved'}`, async () => {
      preview = await call('store.version', { noteId: n.id, ts: v.ts });
      render();
    }, { cls: preview && preview.ts === v.ts ? 'on' : '', data: { ts: String(v.ts) } });
    body.append(r);
    if (preview && preview.ts === v.ts) {
      body.append(el('div.preview', { text: preview.body || '(empty)' }));
      body.append(row('Go back to this version', 'restore', () => restore(n, preview), { id: 'in-restore' }),
        row('Copy its text', '', async () => { await call('sys.copy', { text: preview.body || '' }); toast('copied'); }),
        row('Delete this version', '', async () => { await call('store.deleteVersion', { noteId: n.id, ts: v.ts }); preview = null; render(); }));
    }
  }
}
export async function restore(n, v) {
  if (!v) return;
  if (n.body !== v.body) await saveVersion(n, { label: 'before going back' });
  E.setText(v.body || '');
  preview = null;
  toast('back to the version of ' + fmtWhen(v.ts) + '  ·  cmd-Z undoes this');
  render();
}

// ---- words --------------------------------------------------------------------------------------------------------
async function loadNear() {
  const n = note();
  if (!n) return;
  const [a] = E.sel();
  const w = wordAt(E.ed.text, a);
  if (!w.text || w.text.length < 3) {
    if (near.word) { near = { word: '', list: [], at: null }; if (S.ui.inspector && S.ui.inspTab === 'words') render(); }
    return;
  }
  if (w.text === near.word) return;
  const list = await C.nearby(w.text);
  near = { word: w.text, list, at: w };
  if (S.ui.inspector && S.ui.inspTab === 'words') render();
  emit('nearby', near);
}
export const nearState = () => near;
export function useNear(word) {
  const cur = wordAt(E.ed.text, E.sel()[0]);
  const w = cur.text === near.word ? cur : near.at;
  if (!w || E.ed.text.slice(w.start, w.end) !== near.word) return false;
  const out = /^\p{Lu}/u.test(near.word) ? word[0].toUpperCase() + word.slice(1) : word;
  E.replace(w.start, w.end, out);
  near = { word: '', list: [], at: null };
  return true;
}
function words(body, n) {
  body.append(el('div.head', { text: near.word ? `Near “${near.word}”` : 'Nearby words' }));
  if (!near.word) { body.append(el('div.hint', { text: 'Put the cursor in a word to see words that live near it. They are neighbours in meaning, not always synonyms: pick with care.' })); clearTimeout(nearTimer); nearTimer = setTimeout(loadNear, 0); }
  else if (!near.list.length) body.append(el('div.hint', { text: 'nothing nearby in the dictionary' }));
  else {
    const box = el('div.words');
    for (const w of near.list) box.append(el('span.wd', { text: w, onclick: () => { useNear(w); render(); } }));
    body.append(box);
  }
  const freq = frequency(E.ed.text, 14);
  body.append(el('div.head', { text: 'Words you lean on' }));
  if (!freq.length) body.append(el('div.hint', { text: 'no word is used more than once yet' }));
  for (const f of freq) body.append(row(f.word, '× ' + f.n, () => { E.openFind(); $('#find-q').value = f.word; $('#find-q').dispatchEvent(new Event('input')); }));
}

// ---- related: notes that speak of the same things --------------------------------------------------------------------
function related(body, n) {
  const list = look().related(n.id, { limit: 14 });
  body.append(el('div.head', { text: 'Speaks of the same things' }));
  if (!list.length) body.append(el('div.hint', { text: 'No other note shares enough with this one yet.' }));
  for (const r of list) {
    const o = S.notes.get(r.id); if (!o) continue;
    const said = look().search(r.words.join(' '), { limit: 1, only: (x) => x.id === r.id })[0];
    body.append(el('button.rel', { type: 'button', data: { note: r.id }, onclick: () => openNote(r.id, said ? said.at : -1) }, el('span.t', { text: noteTitle(o) }), el('span.w', { text: r.words.slice(0, 5).join('  ') })));
  }
}

// ---- assist -------------------------------------------------------------------------------------------------------
export const assist = { busy: false, text: '', error: '', id: '', action: '', resolve: null, range: null, from: [], check: [] };
const SYSTEM = 'You are a careful, plain-spoken editor helping an artist with an application (a residency, a grant, an open call). Be concrete and brief. Quote the words you are talking about. Never invent facts about the applicant or their work. Answer in plain text without tables.';
const ACTIONS = [
  { id: 'panel', label: 'Read it as the panel would', ask: (c) => `Read this draft the way a tired selection panel member would. What is the strongest sentence? What is vague or generic? What question does it leave unanswered? Give at most six short points.${c.promptPart}\n\nDRAFT:\n${c.text}` },
  { id: 'prompt', label: 'Does it answer the prompt?', need: 'prompt', ask: (c) => `The application asks:\n${c.prompt}\n\nDoes the draft below answer every part of that? List each part of the question and say where the draft answers it, or that it does not.\n\nDRAFT:\n${c.text}` },
  { id: 'tighten', label: 'Tighten to the limit', need: 'limit', replaces: true, ask: (c) => `Shorten the text below to at most ${c.limit.n} ${c.limit.unit === 'words' ? 'words' : 'characters'}. Keep the writer's voice and every concrete fact; cut filler, hedges and repetition. Return only the shortened text.\n\nTEXT:\n${c.text}` },
  { id: 'proof', label: 'Proofread', ask: (c) => `Proofread the text below. List each error as: the wrong words, then the correction, then a few words on why. Only real errors of spelling, grammar and punctuation. If there are none, say so.\n\nTEXT:\n${c.text}` },
  { id: 'outline', label: 'Suggest a structure', ask: (c) => `Suggest a clear order for the points in the draft below, as a short list of section headers with one line each on what goes there.${c.promptPart}\n\nDRAFT:\n${c.text}` },
];

// what a first draft may be made of: texts of your own, from materials and other applications
function draftFrom(n, room, here) {
  const kind = new Map(S.lib.notebooks.map((b) => [b.id, b.kind]));
  const only = (x) => x.id !== n.id && x.notebookId !== (kind.get(n.notebookId) === 'application' ? n.notebookId : '') && ['materials', 'application'].includes(kind.get(x.notebookId)) && !/^the call\b/i.test(x.title || '') && mayAsk(x, here);
  const found = look().search(`${n.title} ${n.title} ${n.prompt || ''} ${clean(n.body).slice(0, 400)}`, { limit: 12, each: 3, only });
  return draftPrompt({ ask: (n.prompt || '').trim(), title: noteTitle(n), limit: n.limit, room, sources: found.map((f) => { const o = S.notes.get(f.id); return { id: f.id, title: noteTitle(o), date: todayIso(new Date(o.modified || Date.now())), text: f.text }; }) });
}

function context(n) {
  const [a, b] = E.sel();
  const selected = a !== b ? E.ed.text.slice(Math.min(a, b), Math.max(a, b)) : '';
  return { text: selected ? clean(selected) : clean(n.body), range: selected ? [Math.min(a, b), Math.max(a, b)] : null, prompt: (n.prompt || '').trim(),
    promptPart: (n.prompt || '').trim() ? `\n\nThe application asks:\n${n.prompt.trim()}` : '', limit: n.limit };
}

export async function runAssist(actionId, question = '') {
  const n = note(), b = brain();
  if (!n || assist.busy) return null;
  if (!(await mayLeave('This note', b, ''))) return null;
  if (note() !== n || assist.busy) return null;
  const c = context(n);
  const act = ACTIONS.find((x) => x.id === actionId);
  const content = act ? act.ask(c) : `${question}${c.promptPart}\n\nTEXT:\n${c.text}`;
  Object.assign(assist, { busy: true, text: '', error: '', id: 'a' + Date.now().toString(36), action: actionId, range: c.range, from: [], check: [] });
  let messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content }], refuse = '';
  if (actionId === 'draft') {
    const d = draftFrom(n, b.room, b.local);
    messages = d.messages; assist.from = d.used;
    if (!d.used.length) refuse = 'There is nothing to draft from yet. Texts in your materials and in other applications are used for this.';
  } else if (content.length > b.room * 1.6) refuse = 'This is too long for ' + b.name + ' in one go. Select a part of it and ask again.';
  if (S.ui.inspector && S.ui.inspTab === 'assist') render();
  return new Promise((resolve) => {
    assist.resolve = resolve;
    if (refuse) { onAssist({ id: assist.id, error: refuse }); return; }
    call('assist.chat', { id: assist.id, endpoint: b.endpoint, model: b.model, temperature: 0.3, messages })
      .catch((e) => onAssist({ id: assist.id, error: String(e) }));
  });
}
function onAssist(m) {
  if (!m || m.id !== assist.id) return;
  if (m.delta) { assist.text += m.delta; const a = $('#as-answer'); if (a) a.textContent = assist.text; return; }
  if (m.error) assist.error = /could not connect|refused|offline|timed out/i.test(m.error) ? noAnswer() : m.error;
  assist.busy = false;
  if (assist.action === 'draft' && !assist.error) assist.check = invented(assist.text, assist.from.map((f) => f.title + '\n' + f.text).join('\n') + '\n' + ((note() || {}).prompt || ''));
  const r = assist.resolve; assist.resolve = null;
  if (S.ui.inspector && S.ui.inspTab === 'assist') render();
  if (r) r(assist.error ? null : assist.text);
  emit('assist-done', assist);
}
function assistTab(body, n) {
  body.append(el('div.hint', { text: brain().mac ? 'The Mac\'s own model reads the note, or what you have selected. Nothing leaves the computer.' : brain().local ? 'Optional. Sends the note (or what you have selected) to a language model running on this computer, at ' + brain().endpoint + '. Nothing leaves it unless you change that address in setup.' : 'Sends the note (or what you have selected) to ' + brain().name + ', which is not this computer.' }));
  if (assist.busy) body.append(row('Stop', 'working…', () => { call('assist.cancel', { id: assist.id }); }, { id: 'as-stop' }));
  else {
    body.append(row('Draft it from your earlier texts', '', () => runAssist('draft'), { data: { act: 'draft' } }));
    for (const a of ACTIONS) {
      const off = (a.need === 'prompt' && !(n.prompt || '').trim()) || (a.need === 'limit' && !n.limit);
      body.append(row(a.label, off ? 'needs a ' + a.need : '', off ? null : () => runAssist(a.id), { cls: off ? 'off' : '', data: { act: a.id } }));
    }
    const q = el('textarea', { id: 'as-q', placeholder: 'or ask something about this text, and press cmd-return', spellcheck: 'false', style: 'min-height:54px;margin-top:8px' });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.metaKey && q.value.trim()) { e.preventDefault(); runAssist('ask', q.value.trim()); } });
    body.append(q);
  }
  if (assist.error) body.append(el('div.answer', { text: assist.error, id: 'as-error' }));
  if (assist.text || assist.busy) body.append(el('div.answer', { id: 'as-answer', text: assist.text }));
  if (assist.text && !assist.busy) {
    if (assist.action === 'draft') {
      body.append(el('div.hint', { text: 'Made from texts you wrote for other places. Check that what it says about this one is true.' }));
      if (assist.check.length) body.append(el('div.hint', { id: 'as-check', text: 'Not in your own texts, check before you use it: ' + assist.check.join(', ') }));
      const seen = new Set();
      for (const f of assist.from) if (!seen.has(f.id) && seen.add(f.id)) body.append(row('from ' + f.title, fmtWhen(S.notes.get(f.id)?.modified || 0), () => openNote(f.id)));
      body.append(row('Put it at the end of the note', '', async () => { await saveVersion(n, { label: 'before the draft' }); E.setText((E.ed.text.trimEnd() ? E.ed.text.trimEnd() + '\n\n' : '') + assist.text.trim() + '\n'); toast('added  \u00b7  the old text is in versions'); }, { id: 'as-draft' }));
    }
    body.append(row('Copy the answer', '', async () => { await call('sys.copy', { text: assist.text }); toast('copied'); }));
    if (assist.action === 'tighten') {
      body.append(row(assist.range ? 'Replace the selection with it' : 'Replace the note with it', `${spaced(countFor(assist.text, n.limit ? n.limit.unit : 'words'))} ${n.limit && n.limit.unit === 'chars' ? 'c' : 'w'}`, async () => {
        await saveVersion(n, { label: 'before tightening' });
        if (assist.range) E.replace(assist.range[0], assist.range[1], assist.text.trim()); else E.setText(assist.text.trim() + '\n');
        toast('replaced  ·  the old text is in versions');
      }, { id: 'as-apply' }));
    }
    body.append(row('Put it at the cursor as a note to self', '', () => { E.focus(); E.insert('\n' + assist.text.trim().split('\n').map((l) => (l.trim() ? '-- ' + l : '')).join('\n') + '\n'); }));
  }
}
