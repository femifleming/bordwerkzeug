// The proofreader, as it shows in the text. Its look and motion come from the screen recording the app was made
// after: a word with a problem gets a block of its kind's colour and a small pill naming the kind; pills fly from
// find to find; a correction is typed back into its block, which then closes around the new word; a full check
// is a wave of orange running down the page; and the lens shows the part of speech of whatever is under it.
import { S, on, emit, note, set, saveNote, saveLib, saveUi, call, hue } from './state.js';
import { el, $, sleep, toast, motion } from './fx.js';
import * as E from './editor.js';
import { lint, merge, issueKey, applyFix, skipRanges, FIELD } from '../core/rules.js';
import { KEEP, safeFix, typedWords, shiftRecord } from '../core/correct.js';
import * as T from '../core/text.js';

let raw = [];                 // every issue in the note
let shown = [];               // the ones on display
let token = 0, timer = 0;
let lastTyped = false;
let seen = new Set();         // issues that have already been pointed out
let revealFrom = Infinity;    // during a sweep: only issues before this index are on display yet
let sweepToken = 0;
let overPop = false;
let hoverTimer = 0, hideTimer = 0, pop = null, popIssue = null, popKeys = false, popHot = 0, popRows = [];
const pills = [];
let typedNow = [], laterTimer = 0, composing = false;      // the words typed in this sitting, for spelling that is put right by itself
let moveQueued = false, lastMove = null;

export const allIssues = () => raw;
export const shownIssues = () => shown;

export function init() {
  on('text', (change) => {
    const { at, removed, inserted, typed } = change, n = note();
    if (n.corrections) shiftRecord(n.corrections, change, E.ed.text);
    typedNow = set().correctAfter > 0 && n.mode !== 'code' ? typedWords(typedNow, change, E.ed.text, Date.now()) : [];
    lastTyped = typed;
    sweepToken++;
    const delta = inserted.length - removed;
    const out = [];
    for (const i of raw) {
      const end = i.start + i.len;
      if (end < at) out.push(i);
      else if (i.start > at + removed) { i.start += delta; out.push(i); }
      else if (i.kind === 'long' && i.start <= at && end >= at + removed) { i.len += delta; if (i.len > 0) out.push(i); }
    }
    raw = out;
    hidePop();
    paint(false);
    posFor = null; boxes = null;
    schedule(set().live ? 1500 : -1);
  });
  on('caret', () => { if (lastTyped) { lastTyped = false; paint(true); } if (popKeys) hidePop(); });
  on('editor-load', () => { token++; raw = []; typedNow = []; clearTimeout(laterTimer); seen = new Set(); revealFrom = Infinity; hidePop(); clearPills(); paint(false); posFor = null; boxes = null; runCheck({ announce: false }); });
  on('scroll', () => { boxes = null; if (!overPop) hidePop(true); });
  on('layout', () => { boxes = null; });
  on('escape', () => hidePop());
  on('settings', () => schedule(60));

  const ta = E.ed.ta;
  ta.addEventListener('mousemove', (e) => { lastMove = e; if (!moveQueued) { moveQueued = true; requestAnimationFrame(() => { moveQueued = false; onMove(lastMove); }); } });
  ta.addEventListener('mouseleave', () => { clearTimeout(hoverTimer); leavePop(); hideLens(); });
  ta.addEventListener('keydown', onPopKey, true);
  ta.addEventListener('compositionstart', () => { composing = true; });
  ta.addEventListener('compositionend', () => { composing = false; });
  window.addEventListener('keyup', (e) => { if (e.key === 'Alt' && tempLens) { tempLens = false; hideLens(); } });
}

function schedule(ms) {
  clearTimeout(timer);
  if (ms < 0) return;
  timer = setTimeout(() => runCheck(), ms);
}

// ---- finding the issues ---------------------------------------------------------------------------------------
export async function runCheck({ announce = true } = {}) {
  clearTimeout(timer);
  const n = note();
  if (!n || n.mode === 'code') { token++; raw = []; paint(false); return raw; }
  const mine = ++token;
  const text = E.ed.text, o = set();
  let sys = [];
  if ((o.spelling || o.grammar) && text.trim()) {
    try {
      const r = await call('ling.check', { text, language: o.language, grammar: !!o.grammar });
      sys = r.issues || [];
      if (r.language) S.language = r.language;
    } catch (e) { sys = []; }
  }
  if (mine !== token || text !== E.ed.text || note() !== n) return raw;
  const dict = new Set((S.lib.dictionary || []).map((w) => w.toLowerCase()));
  // your own terms and the subjects you always write about are not "repeated words"
  const subject = new Set([...dict, ...(S.lib.subjects || [])]);
  const own = lint(text, { grammar: o.grammar, punctuation: o.punctuation, style: o.style, jargon: o.jargon, repeat: o.repeat, long: o.long, own: subject });
  const skip = skipRanges(text);
  sys = sys.filter((i) => (i.kind === 'spelling' ? o.spelling : o.grammar))
    .filter((i) => !skip.some(([a, b]) => i.start < b && i.start + i.len > a))
    .filter((i) => { if (i.kind !== 'spelling') return true; const w = text.substr(i.start, i.len).toLowerCase(); return !(dict.has(w) || FIELD.has(w) || FIELD.has(w.replace(/['’]s$|s$/, ''))); });
  // a misspelling of one of your own words: offer your word first
  for (const i of sys) {
    if (i.kind !== 'spelling') continue;
    const w = text.substr(i.start, i.len), k = w.toLowerCase();
    if (k.length < 5) continue;
    const mine = [...dict, ...FIELD].filter((d) => Math.abs(d.length - k.length) <= 2 && d[0] === k[0] && distance(d, k) <= (k.length > 8 ? 2 : 1));
    if (mine.length) i.fixes = [...new Set([...mine.map((d) => (/^\p{Lu}/u.test(w) ? d[0].toUpperCase() + d.slice(1) : d)), ...(i.fixes || [])])].slice(0, 6);
  }
  const ignored = new Set(n.ignored || []);
  raw = merge([...sys, ...own]).filter((i) => !ignored.has(issueKey(text, i)));
  for (const i of raw) { i.key = issueKey(text, i); i.text = text.substr(i.start, i.len); }
  paint(announce);
  if (!announce) for (const i of raw) seen.add(i.key);
  correctTyped(true);
  return raw;
}

// Spelling that is put right by itself: only words typed in this sitting, once they have been left alone for the time set
// in Setup. checked = the marks belong to the text as it is now, so a word that is due and has no mark needs no more looking at.
function correctTyped(checked = false) {
  clearTimeout(laterTimer);
  const n = note(), wait = set().correctAfter * 1000;
  if (!(wait > 0) || !set().live || !set().spelling || !n || !typedNow.length || S.ui.page !== 'write' || E.historyDepth()[1]) return;
  const [a, b] = E.sel(), now = Date.now();
  if (!composing && !pop && a === b) {
    for (const w of [...typedNow]) {
      if (now - w.t < wait || (a >= w.start && a <= w.start + w.len)) continue;
      const issue = raw.find((i) => i.start === w.start && i.len === w.len);
      const f = issue && safeFix(issue, E.ed.text, n.corrections);
      if (f) fix(issue, f, { auto: true });
      if (f || checked) typedNow = typedNow.filter((x) => x !== w);
    }
  }
  if (typedNow.length) laterTimer = setTimeout(correctTyped, Math.max(500, Math.min(...typedNow.map((w) => w.t)) + wait - now));
}

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

function paint(announce) {
  const caret = E.ed.ta.selectionStart;
  shown = raw.filter((i) => i.start < revealFrom && !(lastTyped && i.kind === 'spelling' && caret === i.start + i.len));
  const by = {};
  for (const i of shown) (by[i.kind] ||= []).push([i.start, i.len]);
  for (const k of ['spelling', 'grammar', 'punctuation', 'repeat', 'style', 'jargon', 'long']) E.setHL('k-' + k, by[k] || [], k === 'long' ? 0 : 3);
  S.issues = shown;
  emit('issues', shown);
  if (announce && motion()) {
    const fresh = shown.filter((i) => i.kind !== 'long' && !seen.has(i.key));
    fresh.slice(0, 4).forEach((i, k) => setTimeout(() => { if (raw.includes(i)) { pill(i); flash(i); } }, k * 90));
  }
  if (announce) for (const i of shown) seen.add(i.key);
}

// ---- pills and flashes ----------------------------------------------------------------------------------------
function pill(issue, { hold = 1500, label = null, color = null } = {}) {
  const r = E.rects(issue.start, issue.len)[0];
  if (!r) return null;
  let p = pills.find((x) => !x.busy);
  if (!p) {
    if (pills.length < 7) { p = { el: el('div.pill'), busy: false, timer: 0, at: 0 }; E.ed.overlay.append(p.el); pills.push(p); }
    else p = pills.reduce((a, b) => (a.at < b.at ? a : b));
  }
  const x = Math.max(-4, r.x - 4), y = r.y - 8;
  p.el.textContent = label || issue.kind;
  p.el.style.background = color || hue(issue.kind);
  if (!p.el.classList.contains('on') && !p.at) {          // a new pill drops in from just above
    p.el.style.transition = 'none';
    p.el.style.transform = `translate(${x}px, ${y - 10}px)`;
    void p.el.offsetWidth;
    p.el.style.transition = '';
  }
  p.el.style.transform = `translate(${x}px, ${y}px)`;
  p.el.classList.add('on');
  p.busy = true; p.at = performance.now();
  clearTimeout(p.timer);
  p.timer = setTimeout(() => { p.el.classList.remove('on'); p.busy = false; }, hold);
  return p;
}
function clearPills() { for (const p of pills) { clearTimeout(p.timer); p.el.classList.remove('on'); p.busy = false; p.at = 0; } }
function flash(issue) {
  for (const r of E.rects(issue.start, issue.len).slice(0, 3)) {
    const f = el('div.flash');
    f.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;background:${hue(issue.kind)}`;
    E.ed.overlay.append(f);
    setTimeout(() => f.remove(), 750);
  }
}
export const pillCount = () => pills.filter((p) => p.el.classList.contains('on')).length;

// ---- the popover: what is wrong, and what to do about it ---------------------------------------------------------
function issueAtPoint(e) {
  const idx = E.indexAt(e.clientX, e.clientY);
  if (idx < 0) return null;
  const cand = shown.find((i) => i.kind !== 'long' && idx >= i.start && idx <= i.start + i.len);
  if (!cand) return null;
  const base = E.ed.sheet.getBoundingClientRect();
  const x = e.clientX - base.left, y = e.clientY - base.top;
  return E.rects(cand.start, cand.len).some((r) => x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 2 && y <= r.y + r.h + 2) ? cand : null;
}

function onMove(e) {
  if (!e) return;
  if (S.ui.lens || (e.altKey && !e.metaKey && !e.buttons)) { if (!S.ui.lens) tempLens = true; clearTimeout(hoverTimer); moveLens(e); return; }
  if (tempLens) { tempLens = false; hideLens(); }
  if (e.buttons) return;
  const hit = issueAtPoint(e);
  if (hit) {
    clearTimeout(hideTimer);
    if (hit !== popIssue) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => showPop(hit), 240); }
  } else {
    clearTimeout(hoverTimer);
    leavePop();
  }
}
// the mouse is off the word: the menu stays long enough to be reached, and for as long as the mouse is on it
function leavePop() {
  clearTimeout(hideTimer);
  if (pop && !popKeys && !overPop) hideTimer = setTimeout(() => { if (!overPop) hidePop(); }, 650);
}

const fixLabel = (f) => (f === '' ? 'take it out' : f === ' ' ? 'one space' : /^[.,;:!?…]$/.test(f) ? `“${f}”` : /^\S+ $/.test(f) ? `“${f.trim()}” and a space` : f);

export function showPop(issue, { keys = false, fixes = null } = {}) {
  hidePop();
  if (!raw.includes(issue)) return;
  const r = E.rects(issue.start, issue.len)[0];
  if (!r) return;
  popIssue = issue; popKeys = keys; popHot = 0; popRows = [];
  pop = el('div', { id: 'pop' });
  const msg = el('div.pm', {}, el('span.pk', { text: issue.kind, style: `background:${hue(issue.kind)}` }), issue.message);
  pop.append(msg);
  const addRow = (label, hint, fn, cls = '') => {
    const row = el('div.row.act' + cls, {}, el('span.l', { text: label }), el('span.v', { text: hint }));
    row.addEventListener('mousedown', (e) => { e.preventDefault(); fn(); });
    pop.append(row); popRows.push({ row, fn });
  };
  const list = fixes || issue.fixes || [];
  list.slice(0, 7).forEach((f, k) => addRow(fixLabel(f), String(k + 1), () => fix(issue, f)));
  if (list.length) pop.append(el('div.sep'));
  const single = /^[\p{L}'’-]+$/u.test(issue.text || '');
  if (single && !fixes && issue.kind !== 'spelling') addRow('nearby words', 'n', () => nearbyFor(issue, keys));
  if (issue.kind === 'spelling') addRow('learn this word', 'l', () => learn(issue));
  addRow('ignore', 'i', () => ignore(issue));
  pop.addEventListener('mouseenter', () => { overPop = true; clearTimeout(hideTimer); });
  pop.addEventListener('mousemove', () => { overPop = true; clearTimeout(hideTimer); });
  pop.addEventListener('mouseleave', () => { overPop = false; leavePop(); });
  E.ed.overlay.append(pop);
  const sheetW = E.ed.sheet.clientWidth;
  pop.style.left = Math.max(0, Math.min(r.x, sheetW - 268)) + 'px';
  let top = r.y + r.h + 5;
  const sc = E.ed.scroller, viewBottom = sc.scrollTop + sc.clientHeight - E.ed.sheet.offsetTop;
  if (top + pop.offsetHeight > viewBottom - 6 && r.y - pop.offsetHeight - 5 > sc.scrollTop - E.ed.sheet.offsetTop) top = r.y - pop.offsetHeight - 5;
  pop.style.top = top + 'px';
  if (keys) hot(0);
  pill(issue, { hold: 60000 });
  emit('pop', issue);
}
function hot(k) { popHot = (k + popRows.length) % popRows.length; popRows.forEach((r, i) => r.row.classList.toggle('hot', i === popHot)); }
export function hidePop(keepIfKeys = false) {
  clearTimeout(hoverTimer); clearTimeout(hideTimer);
  if (!pop || (keepIfKeys && popKeys)) return;
  pop.remove(); pop = null; popIssue = null; popKeys = false; popRows = []; overPop = false;
  for (const p of pills) if (p.busy) { clearTimeout(p.timer); p.el.classList.remove('on'); p.busy = false; }
}
export const popOpen = () => !!pop;
export const popLabels = () => popRows.map((r) => r.row.firstChild.textContent);

function onPopKey(e) {
  if (!pop || !popKeys) return;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === 'ArrowDown') { stop(); hot(popHot + 1); }
  else if (e.key === 'ArrowUp') { stop(); hot(popHot - 1); }
  else if (e.key === 'Enter') { stop(); popRows[popHot] && popRows[popHot].fn(); }
  else if (e.key === 'Escape') { stop(); hidePop(); }
  else if (/^[1-7]$/.test(e.key) && popRows[+e.key - 1] && +e.key <= (popIssue.fixes || []).length) { stop(); popRows[+e.key - 1].fn(); }
  else if (!e.metaKey && !e.ctrlKey && e.key.length === 1) {
    const r = popRows.find((x) => x.row.lastChild.textContent === e.key.toLowerCase());
    if (r) { stop(); r.fn(); } else hidePop();
  }
}

// cmd-. : the issue under the cursor, or the next one after it
export function fixHere() {
  const c = E.ed.ta.selectionStart;
  const list = shown.filter((i) => i.kind !== 'long');
  let issue = list.find((i) => c >= i.start && c <= i.start + i.len) || list.find((i) => i.start >= c) || list[0];
  if (!issue) { toast('nothing to fix'); return null; }
  E.focus();
  if (!(c >= issue.start && c <= issue.start + issue.len)) E.setSel(issue.start + issue.len, undefined, { center: false });
  showPop(issue, { keys: true });
  return issue;
}

async function nearbyFor(issue, keys) {
  const words = await nearby(issue.text);
  if (!raw.includes(issue)) return;
  if (!words.length) { toast('no nearby words for “' + issue.text + '”'); return; }
  showPop(issue, { keys, fixes: words.slice(0, 7).map((w) => (/^\p{Lu}/u.test(issue.text) ? w[0].toUpperCase() + w.slice(1) : w)) });
}
export async function nearby(word) {
  try { return await call('ling.neighbors', { word, language: S.language || 'auto' }); } catch (e) { return []; }
}

// ---- acting on an issue ----------------------------------------------------------------------------------------
export function fix(issue, fixStr, { quiet = false, auto = false } = {}) {
  hidePop();
  const text = E.ed.text;
  if (!raw.includes(issue) || text.substr(issue.start, issue.len) !== issue.text) return false;
  const old = E.rects(issue.start, issue.len)[0];
  const res = applyFix(text, issue, fixStr);
  let a = 0;
  const max = Math.min(text.length, res.text.length);
  while (a < max && text[a] === res.text[a]) a++;
  let tail = 0;
  while (tail < max - a && text[text.length - 1 - tail] === res.text[res.text.length - 1 - tail]) tail++;
  const [s0, s1] = E.sel();
  const delta = res.text.length - text.length, top = E.ed.scroller.scrollTop, typing = lastTyped;
  E.replace(a, text.length - tail, res.text.slice(a, res.text.length - tail));
  if (auto) { lastTyped = typing; requestAnimationFrame(() => { E.ed.scroller.scrollTop = top; }); }      // you may be reading or typing elsewhere
  if (s0 >= issue.start + issue.len) E.ed.ta.setSelectionRange(s0 + delta, s1 + delta);
  else if (auto) E.ed.ta.setSelectionRange(s0, s1);
  else E.ed.ta.setSelectionRange(res.end, res.end);
  raw = raw.filter((x) => x !== issue);
  if (!quiet && motion() && fixStr.trim() && old) retype(res.start, fixStr, issue.kind, old.w);
  schedule(auto ? 1500 : 260);
  if (/\p{L}/u.test(issue.text) && /\p{L}/u.test(fixStr)) {
    const n = note(), same = (c) => c.at === res.start && c.was === issue.text && c.now === fixStr;
    n.corrections = [...(n.corrections || []).filter((c) => !same(c)), { at: res.start, was: issue.text, now: fixStr, ts: Date.now(), auto }].slice(-KEEP);
    saveNote(n, { touch: false });
  }
  emit('fixed', issue, fixStr);
  return true;
}

// the correction is typed into the block the wrong word left; the block then closes around it and lets go
async function retype(start, word, kind, oldW) {
  const r = E.rects(start, word.length)[0];
  if (!r) return;
  const b = el('div.retype');
  b.style.cssText = `left:${r.x}px;top:${r.y}px;height:${r.h}px;line-height:${r.h}px;width:${Math.max(oldW, r.w) + 1}px;color:${hue(kind)}`;
  E.ed.overlay.append(b);
  pill({ start, len: word.length, kind }, { hold: 26 * word.length + 700 });
  for (let i = 1; i <= word.length; i++) { b.textContent = word.slice(0, i); await sleep(26); }
  await sleep(110);
  b.style.width = (r.w + 1) + 'px';
  await sleep(230);
  b.style.opacity = '0';
  await sleep(240);
  b.remove();
}

export function learn(issue) {
  const w = (issue.text || '').toLowerCase();
  if (w && !S.lib.dictionary.includes(w)) { S.lib.dictionary.push(w); S.lib.dictionary.sort(); saveLib(); }
  hidePop();
  toast(`“${issue.text}” is in your dictionary now`);
  emit('settings');
  return runCheck({ announce: false });
}
export function ignore(issue) {
  const n = note();
  if (!n) return;
  n.ignored = [...new Set([...(n.ignored || []), issue.key])];
  saveNote(n, { touch: false });
  hidePop();
  return runCheck({ announce: false });
}

// ---- cmd-; : the whole note, as a wave --------------------------------------------------------------------------
export async function sweep() {
  const n = note();
  if (!n) return 0;
  if (n.mode === 'code') { toast('a patch is kept exactly as it is: nothing is checked'); return 0; }
  hidePop(); clearPills();
  const mine = ++sweepToken;
  const [a, b] = E.visibleRange();
  revealFrom = a;
  paint(false);
  await runCheck({ announce: false });
  if (motion() && mine === sweepToken) {
    const text = E.ed.text;
    const ws = T.words(text.slice(a, b)).map((w) => [w.start + a, w.len]);
    if (ws.length) {
      const band = Math.max(5, Math.round(ws.length * 0.16));
      const dur = Math.max(520, Math.min(1300, ws.length * 5));
      const t0 = performance.now();
      await new Promise((done) => {
        const step = (now) => {
          if (mine !== sweepToken) { done(); return; }
          const p = Math.min(1, (now - t0) / dur);
          const k = Math.round(p * (ws.length + band));
          const from = Math.max(0, k - band), to = Math.min(ws.length, k);
          E.setHL('wave', ws.slice(from, to), 8);
          const next = from >= ws.length ? Infinity : ws[from][0];
          if (next !== revealFrom) { revealFrom = next; paint(false); }
          if (p < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
    }
  }
  E.setHL('wave', []);
  revealFrom = Infinity;
  paint(false);
  if (motion()) shown.filter((i) => i.kind !== 'long' && i.start >= a && i.start <= b).slice(0, 6).forEach((i, k) => setTimeout(() => { if (raw.includes(i)) { pill(i, { hold: 1800 }); flash(i); } }, k * 70));
  for (const i of raw) seen.add(i.key);
  const count = raw.length;
  toast(count ? `${count} ${count === 1 ? 'mark' : 'marks'}  ·  shift-cmd-; reviews them one by one` : 'clean: nothing to mark');
  emit('swept', count);
  return count;
}

// ---- the lens: parts of speech under the pointer ------------------------------------------------------------------
let posTags = null, posFor = null, boxes = null, tempLens = false, lensPill = null, lensBusy = false;
const POS = { Noun: 'noun', Verb: 'verb', Adjective: 'adjective', Adverb: 'adverb', Pronoun: 'pronoun', Determiner: 'determiner', Preposition: 'preposition',
  Conjunction: 'conjunction', Number: 'number', Particle: 'other', Interjection: 'other', Classifier: 'other', Idiom: 'other', OtherWord: 'other' };
const POS_ALL = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'number', 'other'];

let tagging = null;
export function tagText() {
  const text = E.ed.text;
  if (posFor === text && posTags) return Promise.resolve(posTags);
  if (tagging && tagging.text === text) return tagging.p;
  const p = (async () => {
    try {
      const r = await call('ling.pos', { text });
      if (text === E.ed.text) { posFor = text; posTags = r.map(([start, len, t]) => ({ start, len, cls: POS[t] })).filter((x) => x.cls); boxes = null; }
    } catch (e) { /* the lens simply shows nothing */ }
    if (tagging && tagging.p === p) tagging = null;
    return posTags;
  })();
  tagging = { text, p };
  return p;
}

export function toggleLens(force) {
  S.ui.lens = force === undefined ? !S.ui.lens : !!force;
  document.body.classList.toggle('lens', S.ui.lens);
  if (S.ui.lens) { hidePop(); tagText(); toast('lens on: move over the text  ·  cmd-L to leave'); } else hideLens();
  saveUi();
  emit('lens', S.ui.lens);
}

function hideLens() {
  $('#lens').classList.remove('on');
  for (const p of POS_ALL) E.setHL('pos-' + p, []);
  if (lensPill) { lensPill.classList.remove('on'); }
}

export function moveLens(e) {
  const lens = $('#lens');
  const edRect = $('#editor').getBoundingClientRect();
  lens.style.left = (e.clientX - edRect.left) + 'px';
  lens.style.top = (e.clientY - edRect.top) + 'px';
  lens.classList.add('on');
  if (posFor !== E.ed.text || !posTags) { tagText().then(() => { if (lastMove === e) moveLens(e); }); if (!posTags) return; }
  if (!boxes) {
    const [a, b] = E.visibleRange();
    boxes = [];
    for (const w of posTags) {
      if (w.start + w.len < a || w.start > b) continue;
      const r = E.rects(w.start, w.len)[0];
      if (r) boxes.push({ ...w, cx: r.x + r.w / 2, cy: r.y + r.h / 2 });
    }
  }
  const base = E.ed.sheet.getBoundingClientRect();
  const x = e.clientX - base.left, y = e.clientY - base.top, W = 102, H = 68;      // half the frame: css #lens
  const by = {};
  let best = null, bestD = 1e9;
  for (const w of boxes) {
    const d = Math.hypot(w.cx - x, w.cy - y);
    if (Math.abs(w.cx - x) > W || Math.abs(w.cy - y) > H) continue;
    (by[w.cls] ||= []).push([w.start, w.len]);
    if (d < bestD) { bestD = d; best = w; }
  }
  for (const p of POS_ALL) E.setHL('pos-' + p, by[p] || [], 9);
  if (!lensPill) { lensPill = el('div.pill'); lensPill.style.transition = 'opacity 0.15s'; E.ed.overlay.append(lensPill); }
  if (best && bestD < 46) {
    const r = E.rects(best.start, best.len)[0];
    lensPill.textContent = best.cls;
    lensPill.style.background = hue(best.cls);
    lensPill.style.transform = `translate(${Math.max(-4, r.x - 4)}px, ${r.y - 8}px)`;
    lensPill.classList.add('on');
  } else lensPill.classList.remove('on');
  emit('lens-move', { count: Object.values(by).reduce((n, l) => n + l.length, 0), best });
}
