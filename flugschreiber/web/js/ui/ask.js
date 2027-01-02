// The ask page: one line that takes a question, something to look for, a sentence with a day in it, or a link. Below it
// what was found, always with the notes it came from. Before anything is asked: what is coming, days that stand in notes
// and not in the planner, words that come back in dreams, what was written on this day in other years.
// The reading is in core/mind.js; a model only puts found passages into a sentence and is never needed.
import { plain } from '../core/text.js';
import { S, on, emit, saveLib, saveUi, notebook, liveNotes, noteTitle, log } from './state.js';
import { el, $, clear, row, rise, countTo, scan, toast, spaced, typewriter } from './fx.js';
import { fmtDate, countdown, todayIso } from '../core/model.js';
import * as M from '../core/mind.js';
import { today as briefing } from '../core/plan.js';
import { brain, askBrain, mayLeave } from './brain.js';
import { setPage, selectNote } from './shell.js';
import { openDossier } from './apps.js';
import { newEvent, addEvent, openDay, parseQuick, editEvent } from './planner.js';
import { readLink } from './intake.js';
import * as E from './editor.js';

const index = new M.Index();
export function look() { index.update(liveNotes().filter((n) => n.mode !== 'code')); return index; }
// reading every note for the first time takes a fifth of a second: done a few at a time after the start, so the page opens at once
export function warm() {
  const todo = liveNotes().filter((n) => n.mode !== 'code');
  const some = () => { for (const end = performance.now() + 6; todo.length && performance.now() < end;) { const n = todo.pop(); if (!index.docs.has(n.id)) index.add(n); } if (todo.length) setTimeout(some, 40); };
  some();
}
let ui = null, run = 0, now = null;
export const last = () => now;

export function init() {
  const page = $('#page-ask');
  const q = el('input', { id: 'ask-q', type: 'text', placeholder: 'ask your notes, or type a day to remember', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'a question, words to look for, a day to remember or a link' });
  ui = { q, num: el('div.num', { id: 'ask-num' }), sub: el('div', { id: 'ask-sub' }), side: el('div', { id: 'ask-side' }), mid: el('div', { id: 'ask-mid', tabindex: '-1' }), right: el('div', { id: 'ask-right' }) };
  page.append(el('div', { id: 'ask-top' }, q, el('button.btn.main', { id: 'ask-go', text: 'ask', onclick: () => go(q.value) }), el('button.btn', { id: 'ask-x', text: 'clear', onclick: reset })),
    el('div', { id: 'ask-cols' }, el('div', { id: 'ask-left' }, ui.num, ui.sub, ui.side), ui.mid, ui.right));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); go(q.value); }
    if (e.key === 'Escape' && (q.value || now)) { e.preventDefault(); reset(); }
    if (e.key === 'ArrowDown') { const r = $('button.src, button.day', ui.mid); if (r) { e.preventDefault(); r.focus(); } }
  });
  page.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('button.src, button.day');
    if (!b || !/^Arrow(Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    const all = [...ui.mid.querySelectorAll('button.src, button.day')], to = all[all.indexOf(b) + (e.key === 'ArrowDown' ? 1 : -1)];
    (to || (e.key === 'ArrowUp' ? q : b)).focus();
  });
  on('page', (p) => { if (p === 'ask') { draw(true); q.focus(); } });
  let late = 0;
  const again = () => { clearTimeout(late); late = setTimeout(() => { if (S.ui.page === 'ask') { drawRight(); if (!now) drawMid(); } }, 200); };
  for (const ev of ['lib', 'notes', 'sorted']) on(ev, again);
}
export function reset() { run++; now = null; ui.q.value = ''; draw(); ui.q.focus(); }

function draw(first = false) {
  const n = look().docs.size;
  if (first) countTo(ui.num, n); else ui.num.textContent = spaced(n);
  const b = brain();
  ui.sub.textContent = `${n === 1 ? 'note' : 'notes'} read on this computer`;
  clear(ui.side);
  ui.side.append(el('div.hint', { text: b.mac ? 'Answers are put into words by the Mac\'s own model. Nothing is sent anywhere.' : b.local ? `Answers are put into words by the model at ${b.name}, if one is running.` : `Answers can be put into words by ${b.name}. That is another computer: you are asked first.` }));
  const old = (S.ui.asked || []).slice(0, 6);
  if (old.length) ui.side.append(el('div.ask-lab', { text: 'asked before' }), ...old.map((t) => row(t, null, () => go(t), { cls: 'ask-old', title: t })));
  drawMid(first);
  // the page is there first; what the notes say by themselves comes right after it
  if (first) requestAnimationFrame(() => setTimeout(() => { if (S.ui.page === 'ask') drawRight(true); })); else drawRight();
}

// ---- opening what was found ------------------------------------------------------------------------------------------
export function openNote(id, at = -1, len = 0) {
  if (!S.notes.get(id)) { toast('that note is not there any more'); return; }
  setPage('write');
  selectNote(id, { reveal: true });
  requestAnimationFrame(() => { E.focus(); if (at >= 0 && at <= E.ed.text.length) E.setSel(at, Math.min(E.ed.text.length, at + len), { center: true }); });
}
const where = (n) => { const nb = notebook(n.notebookId); return [nb ? nb.name : '', fmtDate(todayIso(new Date(n.modified || n.created || Date.now())))].filter(Boolean).join('  '); };
function openFact(r) {
  if (r.eventId) { openDay(r.date); editEvent(r.eventId); } else if (r.noteId && r.kind === 'document') openNote(r.noteId); else if (r.appId) openDossier(r.appId); else if (r.date) openDay(r.date);
}
// a passage as it reads: no leftover codes, no lines with only a sign on them
const tidy = (t) => plain(t).split('\n').map((l) => l.replace(/^\s*#+\s*/, '')).filter((l) => l.trim()).join('\n');
// a passage with the words that were looked for lit up
function lit(text, words) {
  const out = el('span.p'); let from = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}]+(?:['\u2019][a-z]+)?/gu)) {
    if (!words.has((M.terms(m[0])[0]) || '')) continue;
    out.append(text.slice(from, m.index), el('mark', { text: m[0] })); from = m.index + m[0].length;
  }
  out.append(text.slice(from));
  return out;
}
function around(text, words, size = 330) {
  if (text.length <= size) return text;
  const hit = [...text.matchAll(/[\p{L}\p{N}]+/gu)].find((m) => words.has(M.terms(m[0])[0] || ''));
  const a = Math.max(0, Math.min((hit ? hit.index : 0) - 90, text.length - size));
  return (a ? '…' : '') + text.slice(a, a + size).trim() + (a + size < text.length ? '…' : '');
}

// ---- asking --------------------------------------------------------------------------------------------------------------
export async function go(text) {
  const t = String(text || '').trim();
  if (!t) { ui.q.focus(); return null; }
  ui.q.value = t;
  const me = ++run, gone = () => me !== run;
  const kind = M.intent(t);
  if (kind === 'link') { ui.q.value = ''; return readLink(t); }
  S.ui.asked = [t, ...(S.ui.asked || []).filter((x) => x !== t)].slice(0, 12); saveUi();
  look();
  now = { q: t, kind, facts: null, found: [], answer: null, state: '', error: '', left: 0, day: null };
  if (kind === 'day') { const p = parseQuick(t); if (p && p.date) now.day = p; }
  try { now.facts = M.facts(t, { lib: S.lib, notes: S.notes }); } catch (e) { log('ERROR in facts', String(e && e.stack || e)); }
  now.found = index.search(t);
  drawMid(true);
  const mine = now;
  if (kind !== 'question' || (now.facts && now.facts.sure)) return mine;
  await inWords(mine, gone);
  return mine;
}
const EXTRA = 'Somebody looks something up in their own notes. Give up to eight other single words that could stand in the note they are looking for: other names for the same thing, and the same words in Dutch if the question is in Dutch. Only the words, separated by commas.';
async function inWords(mine, gone) {
  const b = brain();
  const may = (list) => list.filter((f) => M.mayAsk(S.notes.get(f.id), b.local, f.text));
  if (!b.local) { mine.state = 'offer'; if (!gone()) drawMid(); return; }
  await say(mine, gone, b, may);
}
async function say(mine, gone, b, may) {
  mine.state = 'reading'; mine.error = '';
  if (gone()) return;
  drawMid();
  try {
    // few of the words were found: ask for other words first
    const best = mine.found[0];
    if (!best || best.hits < Math.min(2, best.of)) {
      const more = (await askBrain([{ role: 'system', content: EXTRA }, { role: 'user', content: mine.q }], { stopped: gone, to: b })).replace(/[^\p{L}\p{N},' -]/gu, ' ').split(/[,\n]/).map((w) => w.trim()).filter((w) => w && w.length < 30 && w.split(/\s+/).length < 3).slice(0, 8);
      if (gone()) return;
      if (more.length) {
        const have = new Set(mine.found.map((f) => f.id + ':' + f.at));
        const add = index.search(more.join(' '), { limit: 8 }).filter((f) => !have.has(f.id + ':' + f.at));
        mine.found = [...mine.found, ...add].slice(0, 14); mine.also = more;
      }
    }
    const list = may(mine.found);
    mine.left = mine.found.length - list.length;
    if (!list.length) { mine.state = ''; drawMid(); return; }
    const p = M.prompt(mine.q, list.map((f) => { const n = S.notes.get(f.id); return { f, title: noteTitle(n), date: todayIso(new Date(n.created || n.modified || Date.now())), text: tidy(f.text) }; }), { room: b.room });
    mine.used = p.used.map((u) => u.f);
    const raw = await askBrain(p.messages, { stopped: gone, to: b, onDelta: (t) => { if (gone()) return; const a = $('#ask-answer', ui.mid); if (a) { a.classList.remove('wait'); a.textContent = t.replace(/\[[\d, ]*\]?/g, ''); } } });
    if (gone()) return;
    mine.answer = M.readAnswer(raw, p.used.length);
    mine.state = 'done';
  } catch (e) {
    if (gone()) return;
    mine.state = 'none'; mine.error = String(e && e.message || e);
  }
  drawMid();
}

// ---- the middle ------------------------------------------------------------------------------------------------------------
function factRow(r) {
  const b = el('button.day' + (r.late ? '.late' : ''), { type: 'button', data: { kind: r.kind }, onclick: () => openFact(r) }, el('span.d', { text: r.date ? fmtDate(r.date) + (r.end && r.end !== r.date ? ' to ' + fmtDate(r.end) : '') : '' }), el('span.t', { text: r.text || 'untitled' }), el('span.w', { text: [r.time, r.done ? 'done' : r.date && r.date >= todayIso() ? countdown(r.date) : '', r.place].filter(Boolean).join('  ') }));
  return b;
}
function source(f, i, words) {
  const n = S.notes.get(f.id);
  if (!n) return null;
  return el('button.src', { type: 'button', data: { n: i + 1, note: f.id }, onclick: () => openNote(f.id, f.at, 0) }, el('b', { text: String(i + 1) }), el('span.b', {}, el('span.t', { text: noteTitle(n) }), lit(around(tidy(f.text), words), words)), el('span.w', { text: where(n) }));
}
function drawMid(fresh = false) {
  const m = clear(ui.mid);
  if (!now) { start(m); if (fresh) rise(m.querySelectorAll('.day, .ask-try')); return; }
  const words = new Set([...M.terms(now.q), ...(now.also ? M.terms(now.also.join(' ')) : [])]);
  if (now.day) {
    const d = now.day;
    m.append(el('div.ask-add.corner', { id: 'ask-day' }, el('div', {}, el('b', { text: d.title || now.q }), el('span', { text: [fmtDate(d.date) + (d.end ? ' to ' + fmtDate(d.end) : ''), d.time, d.place, d.city, countdown(d.date)].filter(Boolean).join('  ') })),
      el('button.btn.main', { id: 'ask-add', text: 'add to the planner', onclick: () => { addEvent({ ...d, title: d.title || now.q }); toast('in the planner'); reset(); } }),
      el('button.btn', { text: 'change it first', onclick: async () => { const r = await newEvent({ ...d, title: d.title || now.q }); if (r) reset(); } })));
  }
  if (now.facts) {
    m.append(el('div.ask-say', { id: 'ask-facts' }));
    if (fresh) typewriter($('#ask-facts', m), now.facts.head); else $('#ask-facts', m).textContent = now.facts.head;
    const rows = now.facts.rows.slice(0, now.all ? 1000 : 14);
    m.append(...rows.map(factRow));
    if (now.facts.rows.length > rows.length) m.append(el('button.ask-more', { type: 'button', text: `${now.facts.rows.length - rows.length} more`, onclick: () => { now.all = true; drawMid(); } }));
  }
  if (now.state === 'reading') { const a = el('div.ask-say.wait', { id: 'ask-answer', text: 'reading' }); m.append(a); scan(a); } else if (now.answer && !now.answer.none) {
    const a = el('div.ask-say', { id: 'ask-answer' }); let from = 0; const t = now.answer.text;
    for (const c of t.matchAll(/\[(\d+)\]/g)) { const i = now.found.indexOf(now.used[c[1] - 1]); a.append(t.slice(from, c.index).trimEnd()); if (i >= 0) a.append(el('button.cite', { type: 'button', text: String(i + 1), title: 'where this is from', onclick: () => { const s = $(`.src[data-n="${i + 1}"]`, ui.mid); if (s) { s.scrollIntoView({ block: 'center' }); s.focus(); } } })); from = c.index + c[0].length; }
    a.append(t.slice(from)); m.append(a);
    m.append(el('div.hint', { id: 'ask-note', text: (now.answer.loose || !now.answer.cited.length ? 'Part of this names no note: check it below. ' : 'Put together from the notes below. ') + leftOut() }));
  } else if (now.answer) m.append(el('div.ask-say', { id: 'ask-answer', text: 'The notes do not say.' }), el('div.hint', { text: (now.found.length ? 'These come closest. ' : '') + leftOut() }));
  else if (now.state === 'offer' && now.found.length) m.append(el('div.ask-offer', {}, el('button.btn', { id: 'ask-send', text: `let ${brain().name} answer`, onclick: offer })));
  else if (now.state === 'none' && now.found.length) m.append(el('div.hint', { id: 'ask-note', text: `No sentence this time (${now.error}). What was found:` }));
  if (now.found.length && !(now.facts && now.facts.sure && now.kind === 'question' && !now.showAll)) {
    m.append(el('div.ask-lab', { text: `${now.found.length} ${now.found.length === 1 ? 'passage' : 'passages'}` }));
    m.append(...now.found.map((f, i) => source(f, i, words)).filter(Boolean));
  } else if (now.found.length) m.append(el('button.ask-more', { type: 'button', id: 'ask-also', text: `${now.found.length} ${now.found.length === 1 ? 'passage' : 'passages'} in notes`, onclick: () => { now.showAll = true; drawMid(); } }));
  if (!now.found.length && !now.facts && !now.day && now.state !== 'reading') m.append(el('div.ask-say', { text: 'nothing found' }), el('div.hint', { text: 'Other words may find it: a name, a place, something that stands in the note itself.' }));
  if (fresh) rise(m.querySelectorAll('.src, .day'));
}
const leftOut = () => (now.left ? `${now.left} ${now.left === 1 ? 'passage' : 'passages'} from private notes ${now.left === 1 ? 'was' : 'were'} not shown to the model.` : '');
async function offer() {
  const mine = now, me = run, b = brain();
  if (!(await mayLeave('Your question and the passages found for it', b))) return;
  if (me === run) await say(mine, () => me !== run, b, (l) => l.filter((f) => M.mayAsk(S.notes.get(f.id), false, f.text)));
}
const TRY = ['what is due this month?', 'what is still missing for ', 'which applications am i waiting for?', 'when is my next show?', 'how many shows did i play last year?', 'what did i write about '];
function start(m) {
  const t = briefing(S.lib, S.notes);
  const seen = new Set(), list = [...t.late.slice(0, 4), ...t.now, ...(t.next ? [t.next] : []), ...t.week].filter((i) => !seen.has(i.key) && seen.add(i.key)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12);
  m.append(el('div.ask-say', { id: 'ask-start', text: list.length ? 'coming up' : 'nothing is coming up' }));
  m.append(...list.map((i) => factRow({ text: i.kind === 'step' ? `${i.title}, ${i.app || ''}`.replace(/, $/, '') : i.title, date: i.date, end: i.end, time: i.time, place: i.place, appId: i.appId, eventId: i.eventId, kind: i.kind, late: i.late })));
  m.append(el('div.ask-lab', { text: 'things to ask' }));
  const app = S.lib.notebooks.find((n) => n.kind === 'application' && n.app && ['idea', 'drafting', 'review', 'ready'].includes(n.app.status));
  for (const x of TRY) {
    if (/missing/.test(x) && !app) continue;
    const full = /missing/.test(x) ? `${x}${app.name}?` : x;
    m.append(el('button.ask-try', { type: 'button', text: full.trim() + (/about $/.test(x) ? ' …' : ''), onclick: () => { if (/about $/.test(x)) { ui.q.value = x; ui.q.focus(); } else go(full); } }));
  }
}

// ---- the right: what the notes say by themselves ----------------------------------------------------------------------------
const kept = () => (S.lib.mind && typeof S.lib.mind === 'object' ? S.lib.mind : (S.lib.mind = {}));
export const days = () => M.openDays(S.notes, S.lib, { skip: kept().skip || [] });
export function skipDay(key) { const k = kept(); k.skip = [...(k.skip || []).filter((x) => x !== key), key].slice(-3000); saveLib(); }
function drawRight(first = false) {
  const r = clear(ui.right), list = days();
  r.append(el('div.head', { text: 'Days in your notes' }));
  if (!list.length) r.append(el('div.hint', { text: 'Days you mention in a note and have not put in the planner are listed here.' }));
  for (const d of list.slice(0, allDays ? 60 : 8)) {
    const box = el('div.fd', { data: { key: d.key } }, el('button.fd-t', { type: 'button', title: d.line, onclick: () => openNote(d.noteId, d.at) }, el('b', { text: [fmtDate(d.date), d.time].filter(Boolean).join('  ') }), el('span', { text: d.title })),
      el('div.fd-b', {}, el('button.mini.fd-add', { type: 'button', text: 'add', 'aria-label': `add ${d.title} to the planner`, onclick: () => { addEvent({ title: d.title, date: d.date, time: d.time, kind: d.kind, noteId: d.noteId }); toast('in the planner'); drawRight(); } }),
        el('button.mini', { type: 'button', text: 'change', onclick: async () => { if (await newEvent({ title: d.title, date: d.date, time: d.time, kind: d.kind })) { skipDay(d.key); drawRight(); } } }),
        el('button.mini.fd-no', { type: 'button', text: 'not this', 'aria-label': `leave out ${d.title}`, onclick: () => { skipDay(d.key); drawRight(); } })));
    r.append(box);
  }
  if (list.length > 8) r.append(el('button.ask-more', { type: 'button', text: allDays ? 'fewer' : `${list.length - 8} more`, onclick: () => { allDays = !allDays; drawRight(); } }));
  const all = liveNotes(), dreams = all.filter((n) => n.sorted && n.sorted.section === 'dreams');
  if (dreams.length > 3) {
    const mo = M.motifs(dreams, all.filter((n) => !(n.sorted && n.sorted.section === 'dreams') && n.mode !== 'code'));
    if (mo.length) {
      r.append(el('div.head', { text: 'Back in your dreams' }));
      const top = mo[0].ids.length;
      r.append(el('div.motifs', {}, mo.slice(0, 14).map((x) => el('button.motif', { type: 'button', title: `in ${x.ids.length} dreams`, style: `--s:${Math.round(13 + 15 * (x.ids.length / top))}px`, onclick: () => { ui.q.value = x.word; run++; now = { q: x.word, kind: 'words', facts: null, found: index.search(x.word, { limit: 40, only: (n) => x.ids.includes(n.id) }), state: '', left: 0 }; drawMid(true); } }, x.word, el('i', { text: String(x.ids.length) })))));
    }
  }
  const e = M.echoes(S.notes);
  if (e.length) { r.append(el('div.head', { text: 'On this day' })); for (const x of e) r.append(row(noteTitle(S.notes.get(x.id)), `${x.years} ${x.years === 1 ? 'year' : 'years'} ago`, () => openNote(x.id))); }
  if (first) rise(r.querySelectorAll('.fd, .row'));
}
let allDays = false;
