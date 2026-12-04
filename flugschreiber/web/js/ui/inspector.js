// The inspector (cmd-I): what there is to know about the open note. info = limit, prompt, the numbers;
// marks = everything the proofreader found; versions = the saves you can go back to; words = alternatives and
// the words you lean on; assist = an optional language model on this Mac.
import { S, on, emit, note, set, saveNote, saveUi, saveLib, call, saveVersion, hue, liveNotes, noteTitle, limitState } from './state.js';
import { el, $, clear, row, fmtWhen, fmtTime, spaced, toast } from './fx.js';
import { backlinks } from '../core/model.js';
import { fmtDuration, wordAt, frequency, clean, countFor } from '../core/text.js';
import * as E from './editor.js';
import * as C from './check.js';
import { selectNote, askLimit, togglePin, duplicateNote, copyClean, exportNote, trashNote, setPage } from './shell.js';
import { confirmBox } from './dialogs.js';

const TABS = ['info', 'marks', 'versions', 'words', 'assist'];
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
}

export function render() {
  $('#inspector').classList.toggle('on', !!S.ui.inspector);
  for (const t of $('#insp-tabs').children) t.classList.toggle('on', t.dataset.tab === S.ui.inspTab);
  const body = clear($('#insp-body'));
  const n = note();
  if (!n) { body.append(el('div.hint', { text: 'no note is open' })); return; }
  ({ info, marks, versions, words, assist: assistTab })[S.ui.inspTab](body, n);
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

// ---- assist -------------------------------------------------------------------------------------------------------
export const assist = { busy: false, text: '', error: '', id: '', action: '', resolve: null, range: null };
const SYSTEM = 'You are a careful, plain-spoken editor helping an artist with an application (a residency, a grant, an open call). Be concrete and brief. Quote the words you are talking about. Never invent facts about the applicant or their work. Answer in plain text without tables.';
const ACTIONS = [
  { id: 'panel', label: 'Read it as the panel would', ask: (c) => `Read this draft the way a tired selection panel member would. What is the strongest sentence? What is vague or generic? What question does it leave unanswered? Give at most six short points.${c.promptPart}\n\nDRAFT:\n${c.text}` },
  { id: 'prompt', label: 'Does it answer the prompt?', need: 'prompt', ask: (c) => `The application asks:\n${c.prompt}\n\nDoes the draft below answer every part of that? List each part of the question and say where the draft answers it, or that it does not.\n\nDRAFT:\n${c.text}` },
  { id: 'tighten', label: 'Tighten to the limit', need: 'limit', replaces: true, ask: (c) => `Shorten the text below to at most ${c.limit.n} ${c.limit.unit === 'words' ? 'words' : 'characters'}. Keep the writer's voice and every concrete fact; cut filler, hedges and repetition. Return only the shortened text.\n\nTEXT:\n${c.text}` },
  { id: 'proof', label: 'Proofread', ask: (c) => `Proofread the text below. List each error as: the wrong words, then the correction, then a few words on why. Only real errors of spelling, grammar and punctuation. If there are none, say so.\n\nTEXT:\n${c.text}` },
  { id: 'outline', label: 'Suggest a structure', ask: (c) => `Suggest a clear order for the points in the draft below, as a short list of section headers with one line each on what goes there.${c.promptPart}\n\nDRAFT:\n${c.text}` },
];

function context(n) {
  const [a, b] = E.sel();
  const selected = a !== b ? E.ed.text.slice(Math.min(a, b), Math.max(a, b)) : '';
  return { text: selected ? clean(selected) : clean(n.body), range: selected ? [Math.min(a, b), Math.max(a, b)] : null, prompt: (n.prompt || '').trim(),
    promptPart: (n.prompt || '').trim() ? `\n\nThe application asks:\n${n.prompt.trim()}` : '', limit: n.limit };
}

export function runAssist(actionId, question = '') {
  const n = note();
  if (!n || assist.busy) return Promise.resolve(null);
  const c = context(n);
  const act = ACTIONS.find((x) => x.id === actionId);
  const content = act ? act.ask(c) : `${question}${c.promptPart}\n\nTEXT:\n${c.text}`;
  Object.assign(assist, { busy: true, text: '', error: '', id: 'a' + Date.now().toString(36), action: actionId, range: c.range });
  if (S.ui.inspector && S.ui.inspTab === 'assist') render();
  return new Promise((resolve) => {
    assist.resolve = resolve;
    call('assist.chat', { id: assist.id, endpoint: set().endpoint, model: set().model, temperature: 0.3, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }] })
      .catch((e) => onAssist({ id: assist.id, error: String(e) }));
  });
}
function onAssist(m) {
  if (!m || m.id !== assist.id) return;
  if (m.delta) { assist.text += m.delta; const a = $('#as-answer'); if (a) a.textContent = assist.text; return; }
  if (m.error) assist.error = /could not connect|refused|offline|timed out/i.test(m.error) ? 'No model is answering at ' + set().endpoint + '. Start the local server in LM Studio (Developer > Start Server) and load a model, or change the address in setup.' : m.error;
  assist.busy = false;
  const r = assist.resolve; assist.resolve = null;
  if (S.ui.inspector && S.ui.inspTab === 'assist') render();
  if (r) r(assist.error ? null : assist.text);
  emit('assist-done', assist);
}
function assistTab(body, n) {
  body.append(el('div.hint', { text: 'Optional. Sends the note (or what you have selected) to a language model running on this Mac, at ' + set().endpoint + '. Nothing leaves the computer unless you change that address in setup.' }));
  if (assist.busy) body.append(row('Stop', 'working…', () => { call('assist.cancel', { id: assist.id }); }, { id: 'as-stop' }));
  else {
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
