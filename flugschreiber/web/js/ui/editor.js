// The writing surface. A plain textarea does the typing (so undo, the input methods and the clipboard are the
// Mac's own); its letters are invisible, and an exact copy of the text underneath it is what you see. That copy
// can be coloured, range by range, without ever touching what you typed: section headers, notes to self, and
// the proofreader's marks all live there.
import { S, on, emit, note, set, saveNote, saveUi, limitState, saveVersion, notebook, call, noteTitle } from './state.js';
import { el, $, clear, fmtWhen, spaced, toast } from './fx.js';
import * as T from '../core/text.js';

let ta, mirror, sheet, scroll, overlay;
let chunks = [];        // the copy underneath, as text nodes of about CHUNK letters each
let text = '';
let loadedId = '';
let sessionVersioned = false;
let ghost = null, completion = null, compToken = 0;
let seltag = null;
let lastCaret = [-1, -1];
let ms = [];
const find = { on: false, hits: [], cur: -1 };

export const isPatch = (n = note()) => !!(n && n.mode === 'code');

export const ed = {
  get text() { return text; },
  get ta() { return ta; },
  get overlay() { return overlay; },
  get scroller() { return scroll; },
  get sheet() { return sheet; },
};

export function init() {
  ta = $('#ta'); mirror = $('#mirror'); sheet = $('#sheet'); scroll = $('#scroll'); overlay = $('#overlay');
  fill('');

  ta.addEventListener('input', onInput);
  ta.addEventListener('keydown', onKey);
  ta.addEventListener('click', onClick);
  ta.addEventListener('paste', onPaste);
  for (const ev of ['keyup', 'mouseup', 'focus']) ta.addEventListener(ev, () => onCaret());
  document.addEventListener('selectionchange', () => { if (document.activeElement === ta) onCaret(); });
  scroll.addEventListener('mousedown', (e) => {
    if (e.target === scroll || e.target === sheet) { e.preventDefault(); ta.focus(); ta.setSelectionRange(text.length, text.length); onCaret(); }
  });
  scroll.addEventListener('scroll', () => { const n = note(); if (n && loadedId === n.id) n.scroll = scroll.scrollTop; queueWindow(); emit('scroll'); }, { passive: true });
  new ResizeObserver(() => emit('layout')).observe(sheet);

  const title = $('#title');
  title.addEventListener('input', () => { const n = note(); if (!n) return; n.title = title.value; saveNote(n); emit('note-meta', n); footer(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); focus(); } });

  $('#find-q').addEventListener('input', () => runFind(0));
  $('#find-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') closeFind(); });
  $('#find-r').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(); } if (e.key === 'Escape') closeFind(); });
  $('#find-prev').onclick = () => stepFind(-1);
  $('#find-next').onclick = () => stepFind(1);
  $('#find-one').onclick = replaceOne;
  $('#find-all').onclick = replaceAll;
  $('#find-x').onclick = closeFind;

  on('flush', stash);
  on('theme', () => { requestAnimationFrame(() => emit('layout')); });
  on('layout', queueWindow);
  on('note-meta', () => { renderMeta(); });
}

// ---- the copy underneath -------------------------------------------------------------------------------------
// It is cut into pieces because WebKit places each highlight by walking the lines of the text node it is in: in one node
// as long as the note, every mark cost a walk through the whole note. Pieces end after a space or a line break, so the
// cuts never fall inside a word and the page looks the same.
const CHUNK = 2000;
function cutsOf(t, from = 0) {
  const out = [];
  let i = from;
  while (t.length - i > CHUNK * 1.5) {
    let j = i + CHUNK;
    while (j < t.length && !/\s/.test(t[j - 1])) j++;
    if (j >= t.length) break;
    out.push(j); i = j;
  }
  return out;
}
function fill(t) {
  const all = t + '\u200b';
  let a = 0;
  chunks = [];
  for (const b of [...cutsOf(all), all.length]) { chunks.push(document.createTextNode(all.slice(a, b))); a = b; }
  mirror.replaceChildren(...chunks);
}
// the piece a text index falls in, and where in it (an index at a cut belongs to the piece after it)
function locate(i) {
  for (let k = 0; k < chunks.length; k++) { if (i < chunks[k].length || k === chunks.length - 1) return [k, Math.min(i, chunks[k].length)]; i -= chunks[k].length; }
}
function edit(at, removed, inserted) {
  const [k, o] = locate(at);
  const c = chunks[k];
  let left = removed - Math.min(removed, c.length - o);
  c.replaceData(o, removed - left, inserted);
  while (left > 0) {
    const n = chunks[k + 1], t = Math.min(left, n.length);
    if (t === n.length) { n.remove(); chunks.splice(k + 1, 1); } else n.deleteData(0, t);
    left -= t;
  }
  if (!c.length && chunks.length > 1) { c.remove(); chunks.splice(k, 1); return; }
  // a long paste is cut up again; splitText keeps every range where it was
  const cuts = c.length > CHUNK * 3 ? cutsOf(c.data) : [];
  for (let x = cuts.length - 1; x >= 0; x--) chunks.splice(k + 1, 0, c.splitText(cuts[x]));
}
export function range(start, len) {
  const r = new Range();
  const a = Math.max(0, Math.min(start, text.length)), b = Math.max(a, Math.min(start + len, text.length + 1));
  const [ka, oa] = locate(a), [kb, ob] = locate(b);
  r.setStart(chunks[ka], oa); r.setEnd(chunks[kb], ob);
  return r;
}
// WebKit measures every highlight range again after any change to the page, at a cost that grows with the length of the
// note: thousands of marks in a long note held each key press for seconds. So only the marks near the screen are given
// to it; the whole lists are kept here (their offsets follow the typing) and put up again when the view moves on.
const hls = new Map();            // name -> { list, priority }
let win = [0, Infinity];          // the stretch of text on screen
const NEAR = 6000;                // characters either side of it that are painted too
// a short list costs nothing, and is never lost to a stale window (one left from a longer text)
const near = (list) => (win[1] === Infinity || list.length <= 200 ? list : list.filter(([s, l]) => s + l >= win[0] - NEAR && s <= win[1] + NEAR));
function putHL(name, { list, priority }) {
  const h = new Highlight(...near(list).map(([s, l]) => range(s, l)));
  h.priority = priority;
  CSS.highlights.set(name, h);
}
export function setHL(name, list, priority = 0) {
  if (!list || !list.length) { hls.delete(name); CSS.highlights.delete(name); return; }
  const one = { list: list.map(([s, l]) => [s, l]), priority };
  hls.set(name, one);
  putHL(name, one);
}
function shiftHL(at, removed, delta) {
  for (const { list } of hls.values()) for (const r of list) if (r[0] >= at + removed) r[0] += delta;
}
function reWindow(force = false) {
  const [a, b] = visibleRange();
  if (!force && Math.abs(a - win[0]) < NEAR / 2 && Math.abs(b - win[1]) < NEAR / 2) return;
  win = [a, b];
  for (const [name, one] of hls) putHL(name, one);
}
let winQueued = false;
const queueWindow = () => { if (!winQueued) { winQueued = true; requestAnimationFrame(() => { winQueued = false; reWindow(); }); } };
// rectangles of a stretch of text, relative to the sheet (so they can be used to place things in the overlay)
export function rects(start, len) {
  const base = sheet.getBoundingClientRect();
  const all = [];
  for (const r of range(start, Math.max(1, len)).getClientRects()) all.push({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
  if (len <= 0) return all.slice(0, 1);
  const solid = all.filter((r) => r.w >= 0.5);
  return solid.length ? solid : all.slice(0, 1);
}
export function caretRect(index) {
  const r = rects(index, 0)[0];
  return r || { x: 0, y: 0, w: 0, h: parseFloat(getComputedStyle(sheet).lineHeight) || 24 };
}
export function indexAt(clientX, clientY) {
  ta.style.pointerEvents = 'none';
  const r = document.caretRangeFromPoint(clientX, clientY);
  ta.style.pointerEvents = '';
  const k = r ? chunks.indexOf(r.startContainer) : -1;
  if (k < 0) return -1;
  let base = r.startOffset;
  for (let i = 0; i < k; i++) base += chunks[i].length;
  return Math.min(base, text.length);
}
// the stretch of text that is on screen right now
export function visibleRange() {
  const v = scroll.getBoundingClientRect(), s = sheet.getBoundingClientRect();
  const x0 = s.left + 2, x1 = s.right - 2;
  let a = indexAt(x0, Math.max(v.top + 4, s.top + 2)), b = indexAt(x1, Math.min(v.bottom - 4, s.bottom - 2));
  if (a < 0) a = 0;
  if (b < 0 || b < a) b = text.length;
  return [a, b];
}
export function scrollToIndex(index, { center = false } = {}) {
  const r = caretRect(index);
  const top = sheet.offsetTop + r.y;
  const view = scroll.clientHeight;
  if (center || top < scroll.scrollTop + 20 || top + r.h > scroll.scrollTop + view - 40) scroll.scrollTop = Math.max(0, top - (center ? view * 0.38 : 70));
}

// ---- loading a note, and remembering where you were in it ------------------------------------------------------
export function stash() {
  const n = S.notes.get(loadedId);
  if (!n) return;
  const c = [ta.selectionStart, ta.selectionEnd];
  if (n.scroll !== scroll.scrollTop || !n.caret || n.caret[0] !== c[0] || n.caret[1] !== c[1]) {
    n.caret = c; n.scroll = scroll.scrollTop;
    saveNote(n, { touch: false });
  }
}

export function load() {
  stash();
  const n = note();
  hideGhost(); hideSelTag(); closeFind();
  $('#editor').classList.toggle('empty', !n);
  loadedId = n ? n.id : '';
  hist = histories.get(loadedId) || { undo: [], redo: [] };
  if (n) histories.set(loadedId, hist);
  selBefore = null; editing = false;
  sessionVersioned = false;
  text = n ? n.body : '';
  ta.value = text;
  fill(text);
  $('#title').value = n ? n.title : '';
  $('#ed-empty').textContent = 'no note here yet\ncmd-N starts one';
  applyMode();
  renderMeta(); renderLimit(); renderPrompt();
  mdHighlights(); renderMarkers(true); stats(true);
  lastCaret = [-1, -1];
  if (n) {
    const c = n.caret || [0, 0];
    const a = Math.min(c[0] || 0, text.length), b = Math.min(c[1] || 0, text.length);
    ta.setSelectionRange(a, b);
    const want = n.scroll || 0;
    scroll.scrollTop = want;
    reWindow(true);
    requestAnimationFrame(() => { if (loadedId === n.id) { scroll.scrollTop = want; onCaret(true); } });
  }
  footer();
  emit('editor-load', n);
}

export function focus() { ta.focus({ preventScroll: true }); }
export const sel = () => [ta.selectionStart, ta.selectionEnd];
export function setSel(a, b = a, { reveal = true, center = false } = {}) {
  ta.setSelectionRange(Math.min(a, text.length), Math.min(b, text.length));
  if (reveal) scrollToIndex(a, { center });
  onCaret();
}

// ---- undo ------------------------------------------------------------------------------------------------------
// The app keeps its own history of every change (typing, corrections, restores), one per note for as long as the
// app is open. WebKit's own undo lumps everything done from script into a single step, which would make cmd-Z
// after a correction take the whole paragraph with it.
const histories = new Map();
let hist = { undo: [], redo: [] };
let histMode = false, selBefore = null, editing = false;

function record(at, del, ins, kind) {
  const before = selBefore || (lastCaret[0] >= 0 ? [...lastCaret] : [at + del.length, at + del.length]);
  selBefore = null;
  if (histMode) return;
  const now = performance.now();
  const last = hist.undo[hist.undo.length - 1];
  hist.redo.length = 0;
  if (last && kind && last.kind === kind && now - last.t < 1500) {
    if (kind === 'type' && !del && at === last.at + last.ins.length && !ins.includes('\n') && !last.ins.includes('\n')) { last.ins += ins; last.t = now; return; }
    if (kind === 'erase' && !ins && at + del.length === last.at) { last.at = at; last.del = del + last.del; last.t = now; return; }
    if (kind === 'erase' && !ins && at === last.at) { last.del += del; last.t = now; return; }
    if (kind === 'compose' && at === last.at && del === last.ins) { last.ins = ins; last.t = now; return; }
  }
  hist.undo.push({ at, del, ins, kind, t: now, before });
  if (hist.undo.length > 600) hist.undo.shift();
}
function applyHist(start, end, str) {
  histMode = true;
  ta.setRangeText(str, start, end, 'end');
  onInput({ inputType: 'history' });
  histMode = false;
}
export function undo() {
  const h = hist.undo.pop();
  if (!h) return false;
  applyHist(h.at, h.at + h.ins.length, h.del);
  hist.redo.push(h);
  setSel(Math.min(h.before[0], text.length), Math.min(h.before[1], text.length));
  return true;
}
export function redo() {
  const h = hist.redo.pop();
  if (!h) return false;
  applyHist(h.at, h.at + h.del.length, h.ins);
  hist.undo.push(h);
  setSel(h.at + h.ins.length);
  return true;
}
export const historyDepth = () => [hist.undo.length, hist.redo.length];

// change the text from the app (a correction, a restore, a list item): one step for cmd-Z
export function replace(start, end, str) {
  if (text.slice(start, end) === str) return false;
  selBefore = [ta.selectionStart, ta.selectionEnd];
  ta.setRangeText(str, start, end, 'end');
  onInput({ inputType: 'insertReplacementText' });
  return true;
}
export const setText = (t) => replace(0, text.length, t);
export function insert(str) { const [a, b] = sel(); replace(a, b, str); }

// ---- typing --------------------------------------------------------------------------------------------------
function onInput(e) {
  const n = note();
  if (!n) return;
  const now = ta.value, old = text;
  if (now === old) return;
  let at = 0;
  const max = Math.min(old.length, now.length);
  while (at < max && old.charCodeAt(at) === now.charCodeAt(at)) at++;
  let tail = 0;
  while (tail < max - at && old.charCodeAt(old.length - 1 - tail) === now.charCodeAt(now.length - 1 - tail)) tail++;
  const removed = old.length - at - tail, inserted = now.slice(at, now.length - tail);

  // keep what the note was before this sitting, once, so there is something to go back to
  if (!sessionVersioned) {
    sessionVersioned = true;
    if (T.countWords(old) >= 20 && (!n.lastVersion || n.modified > n.lastVersion) && n.versionedLen !== old.length) {
      saveVersion(n, { auto: true, body: old });
    } else if (!n.lastVersion) n.lastVersion = Date.now();
  } else if (set().autoVersion > 0 && n.lastVersion && Date.now() - n.lastVersion > set().autoVersion * 60000 && T.countWords(now) >= 20) {
    saveVersion(n, { auto: true });
  }

  const it = (e && e.inputType) || '';
  record(at, old.slice(at, at + removed), inserted, it === 'insertText' ? 'type' : it === 'insertCompositionText' ? 'compose' : /^deleteContent/.test(it) ? 'erase' : '');
  editing = true;
  text = now;
  edit(at, removed, inserted);     // live ranges (every highlight) move along by themselves
  shiftHL(at, removed, inserted.length - removed);
  n.body = now;
  saveNote(n);
  const typed = !!(e && e.inputType && /^insert(Text|CompositionText)$/.test(e.inputType));
  emit('text', { at, removed, inserted, typed });
  mdHighlights(); renderLimit(); stats(); renderMarkers();
  if (find.on) runFind(0, true);
  if (typed && inserted.length === 1) suggest(); else hideGhost();
  requestAnimationFrame(() => { scrollToIndex(ta.selectionStart); onCaret(); queueWindow(); });
  emit('note-meta', n);
}

// A patch (Orca, Teletype, any code) is kept exactly as it is: one fixed-width letter per cell, lines never
// wrapped, nothing completed, continued or proofread.
function applyMode() {
  const p = isPatch();
  sheet.classList.toggle('patch', p);
  ta.wrap = p ? 'off' : 'soft';
  $('#ed-body').classList.toggle('patch', p);
}
export function setPatch(on, { quiet = false } = {}) {
  const n = note();
  if (!n || isPatch(n) === !!on) return;
  if (on) n.mode = 'code'; else delete n.mode;
  saveNote(n, { touch: false });
  applyMode(); mdHighlights(); renderMarkers(true); renderMeta(); renderLimit(); stats(true);
  emit('note-meta', n); emit('mode', n); emit('layout');
  if (!quiet) toast(on ? 'kept as a patch: exact text, nothing wrapped, nothing checked' : 'back to writing: wrapped and checked');
}
function onPaste(e) {
  const n = note();
  const t = e.clipboardData && e.clipboardData.getData('text/plain');
  if (!n || !t || isPatch(n) || text.trim()) return;
  // pasting a patch or a piece of code into an empty note makes it a patch
  if (T.isOrca(t) || T.looksLikeCode(t)) setTimeout(() => setPatch(true), 0);
}

function lineBounds(index) {
  const s = text.lastIndexOf('\n', index - 1) + 1;
  let e = text.indexOf('\n', index);
  if (e < 0) e = text.length;
  return [s, e];
}

function onKey(e) {
  if (e.defaultPrevented) return;
  if (e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    if (completion) { const c = completion; hideGhost(); replace(c.start, c.end, c.word); return; }
    if (!e.shiftKey) insert(isPatch() && /\t/.test(text) ? '\t' : '  ');
    return;
  }
  if (e.key === 'Escape') { if (completion) { e.preventDefault(); hideGhost(); } emit('escape'); return; }
  if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); toggleBox(ta.selectionStart, true); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.metaKey && ta.selectionStart === ta.selectionEnd && !isPatch()) {
    // lists go on by themselves; an empty item ends the list
    const [ls, le] = lineBounds(ta.selectionStart);
    const line = text.slice(ls, le);
    const m = /^(\s*)([-*] \[[ xX]\] |[-*] |(\d+)\. )(.*)$/.exec(line);
    if (m && ta.selectionStart === le) {
      e.preventDefault();
      if (!m[4].trim()) { replace(ls, le, ''); return; }
      const next = m[3] ? (+m[3] + 1) + '. ' : m[2].replace(/\[[xX]\]/, '[ ]');
      insert('\n' + m[1] + next);
    }
  }
}

function toggleBox(index, anywhere = false) {
  const [ls, le] = lineBounds(index);
  const m = /^(\s*[-*] )\[([ xX])\]/.exec(text.slice(ls, le));
  if (!m) return false;
  const box = ls + m[1].length;
  if (!anywhere && (index < box - 1 || index > box + 4)) return false;
  const [a, b] = sel();
  replace(box + 1, box + 2, m[2] === ' ' ? 'x' : ' ');
  ta.setSelectionRange(a, b);
  return true;
}

function onClick(e) {
  if (!e.metaKey) return;
  const i = ta.selectionStart;
  if (toggleBox(i)) return;
  const [ls, le] = lineBounds(i);
  for (const m of text.slice(ls, le).matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    if (i >= ls + m.index && i <= ls + m.index + m[0].length) { emit('open-link', m[1].trim()); return; }
  }
}

// ---- caret, footer, selection tag ------------------------------------------------------------------------------
function onCaret(force = false) {
  const a = ta.selectionStart, b = ta.selectionEnd;
  if (!force && a === lastCaret[0] && b === lastCaret[1]) return;
  const moved = lastCaret[0] !== a && !editing;   // the cursor moving because you typed is not "moving the cursor"
  editing = false;
  lastCaret = [a, b];
  if (completion && (a !== b || a !== completion.end)) hideGhost();
  footer();
  markCurrent();
  if (a !== b) showSelTag(a, b); else hideSelTag();
  renderLine();
  if (moved) emit('caret', a, b);
}

let statTimer = 0, lastStats = null;
function stats(now = false) {
  clearTimeout(statTimer);
  const go = () => { lastStats = T.stats(text); footer(); emit('stats', lastStats); };
  if (now) go(); else statTimer = setTimeout(go, 140);
}
export const currentStats = () => lastStats || T.stats(text);

const plural = (n, w) => `${spaced(n)} ${w}${n === 1 ? '' : 's'}`;
function footer() {
  const n = note();
  const fl = $('#f-left'), fm = $('#f-mid'), fr = $('#f-right');
  if (S.ui.page !== 'write') return;
  if (!n) { fl.textContent = ''; fm.textContent = ''; fr.textContent = ''; return; }
  const nb = notebook(n.notebookId);
  fl.textContent = (nb ? nb.name : '') + '  /  ' + noteTitle(n);
  const a = ta.selectionStart, b = ta.selectionEnd;
  if (a !== b) {
    const s = text.slice(Math.min(a, b), Math.max(a, b));
    fm.innerHTML = `<b>selection</b>  ${plural(T.countWords(s), 'word')}  ${plural(s.length, 'character')}`;
  } else {
    const st = lastStats || T.stats(text);
    const g = isPatch(n) ? T.gridSize(text) : null;
    fm.textContent = isPatch(n)
      ? `${plural(text.length, 'character')}  ${plural(text ? text.split('\n').length : 0, 'line')}${g ? `  grid ${g.w} × ${g.h}` : ''}`
      : `${plural(st.words, 'word')}  ${plural(st.chars, 'character')}  ${plural(st.lines, 'line')}  ${T.fmtDuration(st.readSeconds)} read`;
  }
  const before = text.slice(0, a);
  const line = before.split('\n').length, col = a - before.lastIndexOf('\n');
  const pct = text.length ? Math.round((a / text.length) * 100) : 0;
  fr.textContent = `LN ${String(line).padStart(3, '0')}  COL ${String(col).padStart(3, '0')}  ${pct}%`;
}
export { footer as renderFooter };

// the orange line under the header: how full the limit is, or how far down the note the cursor is
export function renderLine() {
  const line = $('#hline');
  if (S.ui.page !== 'write') return;
  const n = note();
  const ls = limitState(n);
  line.style.left = '0';
  if (!n) { line.style.width = '0'; return; }
  line.classList.toggle('over', !!(ls && ls.over));
  line.style.width = ((ls ? ls.pct : text.length ? ta.selectionStart / text.length : 0) * 100).toFixed(2) + '%';
}

function showSelTag(a, b) {
  const s = text.slice(Math.min(a, b), Math.max(a, b));
  const w = T.countWords(s);
  if (w < 2) { hideSelTag(); return; }
  if (!seltag) { seltag = el('span.tag.seltag'); overlay.append(seltag); }
  seltag.textContent = `${plural(w, 'word')}  ${plural(s.length, 'character')}`;
  const rs = rects(Math.max(a, b) - 1, 1);
  const r = rs[rs.length - 1] || caretRect(Math.max(a, b));
  seltag.style.left = Math.min(r.x + r.w + 6, sheet.clientWidth - 90) + 'px';
  seltag.style.top = (r.y + r.h + 2) + 'px';
}
function hideSelTag() { if (seltag) { seltag.remove(); seltag = null; } }

// ---- completion: the rest of the word, offered quietly; tab takes it --------------------------------------------
let suggestTimer = 0;
function suggest() {
  hideGhost();
  clearTimeout(suggestTimer);                       // the word scan and the completion call are not worth doing on every keystroke
  suggestTimer = setTimeout(suggestNow, 150);
}
async function suggestNow() {
  if (!set().autocomplete || isPatch()) return;
  const i = ta.selectionStart;
  if (i !== ta.selectionEnd) return;
  if (/[\p{L}\p{N}]/u.test(text[i] || '')) return;
  const w = T.wordAt(text, i);
  if (w.end !== i || w.text.length < 3 || /\d/.test(w.text)) return;
  const token = ++compToken;
  let word = T.completeFromText(text, w.text, w.start);
  if (!word) {
    let list = [];
    try { list = await call('ling.complete', { prefix: w.text }); } catch (e) { list = []; }
    if (token !== compToken || ta.selectionStart !== i) return;
    word = (list || []).find((c) => c.length > w.text.length + 1 && c.toLowerCase().startsWith(w.text.toLowerCase())) || '';
    if (word) word = w.text + word.slice(w.text.length);
  }
  if (!word || word.toLowerCase() === w.text.toLowerCase()) return;
  completion = { start: w.start, end: i, word };
  const r = caretRect(i);
  ghost = el('div.ghost', {}, el('b', { text: w.text }), word.slice(w.text.length) + '  tab');
  ghost.style.left = Math.max(0, r.x - w.text.length * 2) + 'px';
  ghost.style.top = (r.y + r.h + 3) + 'px';
  overlay.append(ghost);
  emit('completion', completion);
}
function hideGhost() { compToken++; completion = null; if (ghost) { ghost.remove(); ghost = null; } }
export const currentCompletion = () => completion;

// ---- markers: the map of the note ------------------------------------------------------------------------------
let mdTimer = 0;
function mdHighlights(soft = false) {
  if (soft) { clearTimeout(mdTimer); mdTimer = setTimeout(() => mdHighlights(), 120); return; }   // while typing, the highlights may lag the text a beat
  clearTimeout(mdTimer);
  const h = [], mark = [], comment = [], done = [], link = [];
  if (isPatch()) { for (const k of ['md-h', 'md-mark', 'md-comment', 'md-done', 'md-link']) setHL(k, []); return; }
  let pos = 0;
  for (const line of text.split('\n')) {
    let m;
    if ((m = /^(#{1,3})\s+\S/.exec(line))) { mark.push([pos, m[1].length]); h.push([pos + m[1].length, line.length - m[1].length]); }
    else if (T.isComment(line)) comment.push([pos, line.length]);
    else if ((m = /^(\s*[-*] )\[([ xX])\]/.exec(line))) { mark.push([pos + m[1].length, 3]); if (m[2] !== ' ') done.push([pos + m[0].length, line.length - m[0].length]); }
    if (line.includes('[[')) for (const l of line.matchAll(/\[\[[^\]\n]+\]\]/g)) link.push([pos + l.index, l[0].length]);
    pos += line.length + 1;
  }
  setHL('md-h', h); setHL('md-mark', mark, 1); setHL('md-comment', comment); setHL('md-done', done); setHL('md-link', link);
}

let markerTimer = 0;
function renderMarkers(now = false) {
  clearTimeout(markerTimer);
  const go = () => {
    ms = isPatch() ? [] : T.markers(text);
    const nav = clear($('#markers'));
    nav.classList.toggle('off', !S.ui.markers);
    if (isPatch()) { const g = T.gridSize(text); nav.append(el('div.none', { text: 'patch\nexact text' + (g ? `\n\ngrid ${g.w} × ${g.h}` : '') })); return; }
    if (!ms.length) { nav.append(el('div.none', { text: '# a line like this\nmakes a section' })); return; }
    const most = Math.max(1, ...ms.map((m) => m.words || 0));
    ms.forEach((m, i) => {
      const d = el('div.mk.l' + m.level, { data: { i }, title: m.title },
        el('span', { text: m.title }), m.kind === 'header' ? el('span.w', { text: m.words ? String(m.words) : '' }) : null);
      d.addEventListener('click', () => { focus(); setSel(m.start + (m.kind === 'header' ? m.level + 1 : 0), undefined, { center: true }); });
      if (m.words) d.style.setProperty('--n', Math.max(0.03, m.words / most).toFixed(3));   // the bar in the margin
      nav.append(d);
    });
    markCurrent();
    emit('markers', ms);
  };
  if (now) go(); else markerTimer = setTimeout(go, 160);
}
function markCurrent() {
  const cur = T.markerAt(ms, ta.selectionStart);
  const nav = $('#markers');
  for (const d of nav.children) d.classList.toggle('on', +d.dataset.i === cur);
}
export const currentMarkers = () => ms;
export function jumpMarker(dir) {
  const heads = T.markers(text);
  if (!heads.length) return;
  const i = ta.selectionStart;
  let target = null;
  if (dir > 0) target = heads.find((m) => m.start > i);
  else { const lineStart = lineBounds(i)[0]; target = [...heads].reverse().find((m) => m.start < lineStart); }
  if (target) { focus(); setSel(target.start + (target.kind === 'header' ? target.level + 1 : 0), undefined, { center: true }); }
}
export function moveSection(dir) {
  const heads = T.markers(text).filter((m) => m.kind === 'header');
  const i = ta.selectionStart;
  const cur = [...heads].reverse().find((m) => m.start <= i);
  if (!cur) return false;
  const res = T.moveSection(text, cur.start, dir);
  if (!res) return false;
  setText(res.text);
  renderMarkers(true);
  setSel(res.start + cur.level + 1, undefined, { center: true });
  return true;
}

// ---- header of the note: tags, limit, prompt -------------------------------------------------------------------
function renderMeta() {
  const n = note();
  const meta = clear($('#meta'));
  if (!n) return;
  const nb = notebook(n.notebookId);
  meta.append(el('button.mini', { text: (nb ? nb.name : 'no notebook').toLowerCase(), title: 'move to another notebook', id: 'meta-nb', onclick: (e) => emit('move-menu', n, e.currentTarget) }));
  meta.append(el('span', { text: 'edited ' + fmtWhen(n.modified) }));
  if (n.pinned) meta.append(el('span', { text: 'pinned' }));
  if (isPatch(n)) meta.append(el('button.mini.on', { text: 'patch', id: 'meta-patch', title: 'exact text: not wrapped, not checked. Click to make it ordinary writing again.', onclick: () => setPatch(false) }));
  for (const t of n.tags || []) meta.append(el('span.chip', { text: '#' + t, title: 'click to remove', onclick: () => { n.tags = n.tags.filter((x) => x !== t); saveNote(n); emit('note-meta', n); emit('notes'); } }));
  const inp = el('input', { type: 'text', placeholder: '+ tag', spellcheck: 'false', id: 'tag-in' });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault();
      const t = inp.value.trim().replace(/^#/, '').toLowerCase();
      if (t && !(n.tags || []).includes(t)) { n.tags = [...(n.tags || []), t]; saveNote(n); emit('notes'); }
      inp.value = '';
      emit('note-meta', n);
      requestAnimationFrame(() => { const x = $('#tag-in'); if (x) x.focus(); });
    } else if (e.key === 'Escape') { inp.value = ''; focus(); }
  });
  meta.append(inp);
}

export function renderLimit() {
  const n = note();
  const box = clear($('#limit'));
  box.className = '';
  if (!n) return;
  const ls = limitState(n);
  if (!ls) { box.append(el('button.mini', { text: 'set a limit', id: 'limit-set', onclick: () => emit('ask-limit', n) })); renderLine(); return; }
  box.classList.toggle('over', ls.over);
  const u = ls.unit === 'words' ? 'w' : 'c';
  box.append(el('span.n', { text: spaced(ls.count) }), ` / ${spaced(ls.max)} ${u}  `,
    el('span.state', { text: ls.over ? `${spaced(ls.count - ls.max)} over` : `${spaced(ls.max - ls.count)} left` }),
    el('span.bar', {}, el('i', { style: `width:${(ls.pct * 100).toFixed(1)}%` })));
  box.onclick = () => emit('ask-limit', n);
  box.title = 'click to change the limit';
  renderLine();
}

export function renderPrompt() {
  const n = note();
  const p = clear($('#prompt'));
  const has = !!(n && n.prompt && n.prompt.trim());
  p.classList.toggle('on', has);
  if (has) p.append(el('span.tag', { text: 'PROMPT' }), n.prompt.trim());
}

// ---- find in the note ------------------------------------------------------------------------------------------
export function openFind() {
  find.on = true;
  $('#find').classList.add('on');
  const q = $('#find-q');
  const [a, b] = sel();
  if (a !== b && b - a < 80 && !text.slice(a, b).includes('\n')) q.value = text.slice(a, b);
  q.focus(); q.select();
  runFind(0);
}
export function closeFind() {
  if (!find.on) return;
  find.on = false; find.hits = []; find.cur = -1;
  $('#find').classList.remove('on');
  setHL('find', []); setHL('find-cur', []);
  $('#find-n').textContent = '';
}
function runFind(step, keep = false) {
  const q = $('#find-q').value;
  find.hits = [];
  if (q) {
    const hay = text.toLowerCase(), needle = q.toLowerCase();
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) find.hits.push(i);
  }
  if (!find.hits.length) find.cur = -1;
  else if (!keep || find.cur < 0 || find.cur >= find.hits.length) { const from = ta.selectionStart; find.cur = Math.max(0, find.hits.findIndex((h) => h >= from)); }
  paintFind(q, !keep);
}
function paintFind(q, reveal = true) {
  setHL('find', find.hits.map((h) => [h, q.length]), 5);
  setHL('find-cur', find.cur >= 0 ? [[find.hits[find.cur], q.length]] : [], 6);
  $('#find-n').textContent = find.hits.length ? `${find.cur + 1}/${find.hits.length}` : q ? '0' : '';
  if (reveal && find.cur >= 0) scrollToIndex(find.hits[find.cur], { center: true });
}
export function stepFind(dir) {
  if (!find.hits.length) return;
  find.cur = (find.cur + dir + find.hits.length) % find.hits.length;
  paintFind($('#find-q').value);
}
function replaceOne() {
  const q = $('#find-q').value;
  if (find.cur < 0 || !q) return;
  const at = find.hits[find.cur];
  replace(at, at + q.length, $('#find-r').value);
  ta.setSelectionRange(at + $('#find-r').value.length, at + $('#find-r').value.length);
  runFind(0);
  $('#find-r').focus();
}
function replaceAll() {
  const q = $('#find-q').value, r = $('#find-r').value;
  if (!q || !find.hits.length) return 0;
  const n = find.hits.length;
  let out = '', last = 0;
  for (const h of find.hits) { out += text.slice(last, h) + r; last = h + q.length; }
  out += text.slice(last);
  setText(out);
  runFind(0);
  return n;
}
export const findState = () => ({ on: find.on, hits: find.hits.length, cur: find.cur });
