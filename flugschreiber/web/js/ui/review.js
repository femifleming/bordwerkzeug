// Review: every mark of the note, one at a time, large. This is the third scene of the recording: three lines of
// big monospace, the line in question in its colour under a pill that names the problem, the others dimmed; and
// when a correction is taken, the letters the two words share slide to their new places while the rest arrive
// and leave as outlines.
import { S, on, emit, note, set, hue } from './state.js';
import { el, $, clear, sleep, frame, toast, motion } from './fx.js';
import { morphPlan } from '../core/model.js';
import * as E from './editor.js';
import * as C from './check.js';
import { setPage } from './shell.js';

let list = [], idx = 0, hot = 0, busy = false, fixes = [], counts = { fixed: 0, skipped: 0, ignored: 0 };
let cw = 38, shownText = '';

export function init() {
  on('page', (p) => { if (p === 'review') enter(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', () => { if (S.ui.page === 'review' && !busy) render(); });
}

export const state = () => ({ idx, total: list.length, hot, busy, fixes, counts, issue: list[idx] || null, shownText });

async function enter() {
  idx = 0; hot = 0; busy = false; counts = { fixed: 0, skipped: 0, ignored: 0 };
  clear($('#page-review')).append(el('div', { id: 'rv-done' }, 'Reading', el('small', { text: 'checking the note' })));
  await C.runCheck({ announce: false });
  list = [...C.allIssues()];
  render();
  emit('review-ready');
}

function context(text, issue, room) {
  const ls = text.lastIndexOf('\n', issue.start - 1) + 1;
  let le = text.indexOf('\n', issue.start + issue.len);
  if (le < 0) le = text.length;
  let before = text.slice(ls, issue.start).trimEnd(), after = text.slice(issue.start + issue.len, le).trimStart();
  while (before.length > room && before.includes(' ')) before = before.slice(before.indexOf(' ') + 1);
  if (before.length > room) before = before.slice(-room);
  while (after.length > room && after.includes(' ')) after = after.slice(0, after.lastIndexOf(' '));
  if (after.length > room) after = after.slice(0, room);
  return [before, after];
}

function letters(line, str) {
  [...str].forEach((ch, i) => {
    const s = el('span.ch', { text: ch });
    s.style.transform = `translateX(${i * cw}px)`;
    line.append(s);
  });
}

export function render() {
  const page = clear($('#page-review'));
  const n = note();
  if (!n || idx >= list.length) {
    const total = counts.fixed + counts.skipped + counts.ignored;
    page.append(el('div', { id: 'rv-done' }, !n ? 'No note' : list.length === 0 && total === 0 ? 'Clean' : 'Done',
      el('small', { text: !n ? 'open a note first' : total === 0 ? 'nothing to mark in this note  ·  esc goes back' : `${counts.fixed} fixed  ${counts.skipped} left as they are  ${counts.ignored} ignored  ·  esc goes back` })));
    $('#hline').style.width = '100%'; $('#hline').style.left = '0';
    return;
  }
  const issue = list[idx];
  const text = E.ed.text;
  const stage = el('div', { id: 'rv-stage' });
  const side = el('div', { id: 'rv-side' });
  page.append(stage, side);

  // the size of the type follows the length of what has to fit
  const roomPx = Math.max(260, stage.clientWidth - 44);
  shownText = issue.text.replace(/\s+/g, ' ');
  if (shownText.length > 46) shownText = shownText.slice(0, 44).trimEnd() + '…';
  if (shownText === ' ' || shownText === '') shownText = '␣'.repeat(Math.max(1, issue.len));
  const longest = Math.max(shownText.length, ...(issue.fixes || []).map((f) => f.length), 6);
  const size = Math.max(22, Math.min(168, Math.floor(roomPx / (longest * 0.6))));
  cw = size * 0.6;
  const room = Math.floor(roomPx / 13.2);        // the lines around it are 22 px
  const [before, after] = context(text, issue, room);

  const lines = el('div', { id: 'rv-lines', style: `font-size:${size}px` });
  const cur = el('div.rv-line.cur', { style: `color:${hue(issue.kind)};--kc:${hue(issue.kind)}` });
  cur.append(el('span', { id: 'rv-pill', text: issue.kind, style: `background:${hue(issue.kind)}` }));
  letters(cur, shownText);
  lines.append(el('div.rv-line', { text: before || ' ' }), cur, el('div.rv-line', { text: after || ' ' }));
  stage.append(el('div', { id: 'rv-count', text: `${String(idx + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}   ${issue.kind}` }), lines, el('div', { id: 'rv-msg', text: issue.message }));

  fixes = (issue.fixes || []).slice(0, 6);
  hot = Math.min(hot, Math.max(0, fixes.length - 1));
  fixes.forEach((f, i) => {
    const label = f === '' ? 'take it out' : f === ' ' ? 'one space' : f;
    const r = el('div.rrow' + (i === hot ? '.hot' : ''), { data: { fix: String(i) } }, el('span', { text: label }), el('span.k', { text: i === hot ? 'return' : String(i + 1) }));
    r.addEventListener('click', () => apply(f));
    r.addEventListener('mouseenter', () => { if (hot !== i && !busy) { hot = i; paintHot(); } });
    side.append(r);
  });
  const small = (label, key, fn, id) => { const r = el('div.rrow.small', { id }, el('span', { text: label }), el('span.k', { text: key })); r.addEventListener('click', fn); side.append(r); };
  small(fixes.length ? 'leave it as it is' : 'next', 'right', skip, 'rv-skip');
  if (idx > 0) small('previous', 'left', back, 'rv-back');
  if (/^[\p{L}'’-]+$/u.test(issue.text)) small('nearby words', 'n', nearby, 'rv-near');
  if (issue.kind === 'spelling') small('learn this word', 'l', learn, 'rv-learn');
  small('ignore in this note', 'i', ignore, 'rv-ignore');
  small('show it in the note', 'e', () => { const at = issue.start; setPage('write'); E.focus(); E.setSel(at, at + issue.len, { center: true }); }, 'rv-show');
  small('back to writing', 'esc', () => setPage('write'), 'rv-exit');
  const line = $('#hline');
  line.style.left = '0'; line.classList.remove('over');
  line.style.width = ((idx / list.length) * 100).toFixed(1) + '%';
}

function paintHot() {
  for (const r of document.querySelectorAll('#rv-side .rrow[data-fix]')) {
    const on = +r.dataset.fix === hot;
    r.classList.toggle('hot', on);
    r.lastChild.textContent = on ? 'return' : String(+r.dataset.fix + 1);
  }
}

// the letters of the old word become the letters of the new one
async function morph(from, to) {
  const cur = $('.rv-line.cur');
  if (!cur) return;
  const old = [...cur.querySelectorAll('.ch')];
  const plan = morphPlan(from, to);
  const arrivals = [];
  for (const p of plan) {
    if (p.from >= 0) {
      const s = old[p.from];
      if (!s) continue;
      if (p.to >= 0) { s._to = p.to; s._ch = p.ch; } else { s._to = -1; }
    } else {
      const s = el('span.ch.hollow.gone', { text: p.ch });
      s.style.transform = `translateX(${p.to * cw}px)`;
      cur.append(s);
      arrivals.push(s);
    }
  }
  void cur.offsetWidth;
  await frame();
  for (const s of old) {
    if (s._to === undefined) continue;
    if (s._to < 0) s.classList.add('hollow', 'gone');
    else { s.style.transform = `translateX(${s._to * cw}px)`; if (s._ch !== s.textContent) s.textContent = s._ch; }
  }
  for (const s of arrivals) s.classList.remove('gone');
  await sleep(430);
  for (const s of arrivals) s.classList.remove('hollow');
  await sleep(330);
}

export async function apply(fixStr) {
  if (busy || idx >= list.length) return false;
  busy = true;
  const issue = list[idx];
  if (motion() && fixStr.trim() && shownText === issue.text) await morph(issue.text, fixStr);
  const ok = C.fix(issue, fixStr, { quiet: true });
  if (ok) counts.fixed++;
  await C.runCheck({ announce: false });
  list = [...C.allIssues()];
  if (!ok) idx++;
  hot = 0; busy = false;
  render();
  emit('review-step');
  return ok;
}
export function skip() { if (busy) return; counts.skipped++; idx++; hot = 0; render(); emit('review-step'); }
export function back() { if (busy || idx === 0) return; idx--; hot = 0; render(); emit('review-step'); }
export async function ignore() {
  if (busy || idx >= list.length) return;
  busy = true;
  await C.ignore(list[idx]);
  counts.ignored++;
  list = [...C.allIssues()];
  hot = 0; busy = false; render(); emit('review-step');
}
export async function learn() {
  if (busy || idx >= list.length) return;
  busy = true;
  await C.learn(list[idx]);
  counts.ignored++;
  list = [...C.allIssues()];
  hot = 0; busy = false; render(); emit('review-step');
}
export async function nearby() {
  if (busy || idx >= list.length) return;
  const issue = list[idx];
  const words = await C.nearby(issue.text);
  if (list[idx] !== issue) return;
  if (!words.length) { toast('no nearby words for “' + issue.text + '”'); return; }
  issue.fixes = [...new Set([...(issue.fixes || []), ...words.slice(0, 6).map((w) => (/^\p{Lu}/u.test(issue.text) ? w[0].toUpperCase() + w.slice(1) : w))])].slice(0, 6);
  render(); emit('review-step');
}

function onKey(e) {
  if (S.ui.page !== 'review' || e.metaKey || e.ctrlKey || document.getElementById('layer').querySelector('.dialog, .menu, #reader')) return;
  const k = e.key;
  const stop = () => { e.preventDefault(); e.stopPropagation(); };
  if (k === 'Escape') { stop(); setPage('write'); E.focus(); return; }
  if (busy) { stop(); return; }
  if (k === 'ArrowDown') { stop(); if (fixes.length) { hot = (hot + 1) % fixes.length; paintHot(); } }
  else if (k === 'ArrowUp') { stop(); if (fixes.length) { hot = (hot - 1 + fixes.length) % fixes.length; paintHot(); } }
  else if (k === 'Enter') { stop(); if (idx >= list.length) { setPage('write'); E.focus(); } else if (fixes.length) apply(fixes[hot]); else skip(); }
  else if (k === 'ArrowRight' || k === ' ') { stop(); skip(); }
  else if (k === 'ArrowLeft') { stop(); back(); }
  else if (/^[1-6]$/.test(k) && fixes[+k - 1] !== undefined) { stop(); apply(fixes[+k - 1]); }
  else if (k === 'i') { stop(); ignore(); }
  else if (k === 'l' && list[idx] && list[idx].kind === 'spelling') { stop(); learn(); }
  else if (k === 'n') { stop(); nearby(); }
  else if (k === 'e') { stop(); const r = $('#rv-show'); if (r) r.click(); }
}
