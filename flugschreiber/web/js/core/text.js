// Plain-text tools: words, sentences, statistics, the section markers of a note, and the clean copy that goes
// into an application form. No DOM in here, so node can test all of it.

export const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

export function words(text) {
  const out = [];
  for (const m of text.matchAll(WORD_RE)) out.push({ start: m.index, len: m[0].length, text: m[0] });
  return out;
}

// lines that are notes to yourself ("-- check the fee") never count and never get exported
export const isComment = (line) => /^\s*--(\s|$)/.test(line);

// what would be pasted into a form: no comment lines, no header marks, no checkbox marks
export function clean(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (isComment(line)) continue;
    out.push(line.replace(/^#{1,3}\s+/, '').replace(/^(\s*)[-*]\s\[[ xX]\]\s/, '$1'));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function countWords(text) {
  let n = 0;
  for (const _ of text.matchAll(WORD_RE)) n++;
  return n;
}

// the number an application limit is measured against
export function countFor(text, unit, exact = false) {
  const c = exact ? text : clean(text);
  if (unit === 'chars') return c.length;
  if (unit === 'chars-nospace') return c.replace(/\s/g, '').length;
  return countWords(c);
}

const ABBR = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'vs', 'etc', 'e.g', 'i.e', 'no', 'fig', 'inc', 'ltd', 'jr', 'sr', 'ca', 'approx', 'vol', 'ed', 'eds', 'p', 'pp']);

// sentences with their place in the text; a line break always ends one
export function sentences(text) {
  const out = [];
  let start = -1;
  const push = (end) => {
    if (start < 0) return;
    let e = end;
    while (e > start && /\s/.test(text[e - 1])) e--;
    if (e > start) out.push({ start, end: e, text: text.slice(start, e) });
    start = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\n') { push(i); continue; }
    if (start < 0) { if (!/\s/.test(ch)) start = i; else continue; }
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') {
      let j = i + 1;
      while (j < text.length && /[.!?…"'”’)\]]/.test(text[j])) j++;
      if (j < text.length && !/\s/.test(text[j])) continue;          // "3.5", "example.com"
      if (ch === '.') {
        const before = text.slice(Math.max(start, i - 12), i).match(/([\p{L}.]+)$/u);
        if (before && ABBR.has(before[1].toLowerCase())) continue;   // "e.g." "Dr."
        if (before && before[1].length === 1 && /\p{Lu}/u.test(before[1])) continue;   // an initial
      }
      push(j);
      i = j - 1;
    }
  }
  push(text.length);
  return out;
}

export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return w ? 1 : 0;
  const groups = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function stats(text) {
  const body = text.split('\n').filter((l) => !isComment(l)).join('\n');
  const ws = words(body);
  const vocab = new Set(ws.map((w) => w.text.toLowerCase()));
  const sens = sentences(body).filter((s) => /\p{L}/u.test(s.text));
  const paragraphs = body.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const syl = ws.reduce((a, w) => a + syllables(w.text), 0);
  const wps = sens.length ? ws.length / sens.length : 0;
  // Flesch-Kincaid grade: a rough school-year measure of how hard the text reads
  const grade = ws.length && sens.length ? Math.max(0, 0.39 * wps + 11.8 * (syl / ws.length) - 15.59) : 0;
  let longest = 0;
  for (const s of sens) longest = Math.max(longest, countWords(s.text));
  return {
    lines: text.length ? text.split('\n').length : 0,
    words: ws.length,
    vocab: vocab.size,
    chars: body.length,
    charsNoSpace: body.replace(/\s/g, '').length,
    sentences: sens.length,
    paragraphs,
    avgSentence: Math.round(wps * 10) / 10,
    longestSentence: longest,
    grade: Math.round(grade * 10) / 10,
    readSeconds: Math.round((ws.length / 230) * 60),
    speakSeconds: Math.round((ws.length / 140) * 60),
  };
}

// the words used most, without the small ones: shows what a text keeps saying
export const STOP = new Set(('a an and are as at be been but by for from had has have he her his i if in into is it its me my no not of on or our she so ' +
  'that the their them then there these they this to was we were what when which who will with you your also than too very can could would should ' +
  'may might must do does did done just about over under after before more most some any each other such only own same up out off down how why all ' +
  'am being both between during through while where here those because until again further once nor s t don now us him himself herself itself ' +
  'myself ourselves yourself themselves een het de en van ik je dat die niet').split(' '));

export function frequency(text, max = 12) {
  const count = new Map();
  for (const w of words(text)) {
    const k = w.text.toLowerCase();
    if (k.length < 4 || STOP.has(k) || /^\d+$/.test(k)) continue;
    count.set(k, (count.get(k) || 0) + 1);
  }
  return [...count.entries()].filter((e) => e[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max)
    .map(([word, n]) => ({ word, n }));
}

// markers: "# header", "## sub", "### sub-sub" and "-- note to self" lines. They are the map of a note.
export function markers(text) {
  const out = [];
  let pos = 0, line = 0;
  for (const l of text.split('\n')) {
    const h = l.match(/^(#{1,3})\s+(.*\S)\s*$/);
    if (h) out.push({ kind: 'header', level: h[1].length, title: h[2], start: pos, line });
    else {
      const c = l.match(/^\s*--\s+(.*\S)\s*$/);
      if (c) out.push({ kind: 'comment', level: 4, title: c[1], start: pos, line });
    }
    pos += l.length + 1; line++;
  }
  // a header's section runs to the next header of the same or a higher level
  const heads = out.filter((m) => m.kind === 'header');
  for (let i = 0; i < heads.length; i++) {
    let end = text.length;
    for (let j = i + 1; j < heads.length; j++) if (heads[j].level <= heads[i].level) { end = heads[j].start; break; }
    heads[i].end = end;
    heads[i].words = countFor(text.slice(heads[i].start, end).replace(/^.*\n?/, ''), 'words');
  }
  for (const m of out) if (m.kind === 'comment') { m.end = m.start + (text.indexOf('\n', m.start) < 0 ? text.length - m.start : text.indexOf('\n', m.start) - m.start); m.words = 0; }
  return out;
}

export function markerAt(ms, index) {
  let cur = -1;
  for (let i = 0; i < ms.length; i++) if (ms[i].start <= index) cur = i; else break;
  return cur;
}

// swap a header's section with its neighbour of the same level. Returns { text, start } or null if it can't move.
export function moveSection(text, headerStart, dir) {
  const heads = markers(text).filter((m) => m.kind === 'header');
  const i = heads.findIndex((h) => h.start === headerStart);
  if (i < 0) return null;
  const me = heads[i];
  let other = null;
  if (dir < 0) {
    for (let j = i - 1; j >= 0; j--) {
      if (heads[j].level < me.level) break;
      if (heads[j].level === me.level) { other = heads[j]; break; }
    }
  } else {
    for (let j = i + 1; j < heads.length; j++) {
      if (heads[j].level < me.level) break;
      if (heads[j].level === me.level) { other = heads[j]; break; }
    }
  }
  if (!other) return null;
  const [a, b] = dir < 0 ? [other, me] : [me, other];
  let A = text.slice(a.start, a.end), B = text.slice(b.start, b.end);
  // keep a blank line between sections whichever way round they end up
  if (!B.endsWith('\n')) { B += A.endsWith('\n\n') ? '\n\n' : '\n'; A = A.replace(/\n+$/, ''); }
  const out = text.slice(0, a.start) + B + A + text.slice(b.end);
  return { text: out, start: dir < 0 ? a.start : a.start + B.length };
}

// the first words of a note, for the list
// '&quot' and its like, left behind by an old import, as the signs they stand for. Without the ';' only where no word can be meant.
const CODES = { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", '#39': "'", nbsp: ' ' };
const CODE_RE = /&(quot|apos|#39|nbsp);?|&(amp|lt|gt)(?:;|(?![a-z]))/g;
export const plain = (text) => { const s = String(text || ''); return s.includes('&') ? s.replace(CODE_RE, (m, a, b) => CODES[a || b]) : s; };
export function snippet(text, max = 120) {
  const s = plain(text).split('\n').filter((l) => l.trim() && !isComment(l)).join(' ').replace(/^#{1,3}\s+/, '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

export function fmtDuration(sec) {
  if (sec < 60) return sec + ' s';
  const m = Math.floor(sec / 60), s = sec % 60;
  return m + ':' + String(s).padStart(2, '0');
}

// the word around an index, for completion and nearby words
export function wordAt(text, index) {
  let s = index, e = index;
  const isW = (c) => c !== undefined && /[\p{L}\p{N}'’\-]/u.test(c);
  while (s > 0 && isW(text[s - 1])) s--;
  while (e < text.length && isW(text[e])) e++;
  return { start: s, end: e, text: text.slice(s, e) };
}

// Left-style completion from the note's own vocabulary: the most used word that starts with what is being typed
export function completeFromText(text, prefix, skipStart = -1) {
  if (prefix.length < 2) return '';
  const p = prefix.toLowerCase();
  const count = new Map();
  for (const w of words(text)) {
    if (w.start === skipStart) continue;
    const k = w.text;
    if (k.length > prefix.length + 1 && k.toLowerCase().startsWith(p)) count.set(k, (count.get(k) || 0) + 1);
  }
  let best = '', n = 0;
  for (const [k, c] of count) if (c > n || (c === n && k.length < best.length)) { best = k; n = c; }
  return best;
}

// ---- patches and code ------------------------------------------------------------------------------------------
// An Orca patch is a grid: every line as long as the others, mostly dots.
export function gridSize(text) {
  const lines = String(text || '').replace(/\n+$/, '').split('\n');
  if (lines.length < 2) return null;
  const w = lines[0].length;
  if (w < 4 || lines.some((l) => l.length !== w)) return null;
  return { w, h: lines.length };
}
export function isOrca(text) {
  const t = String(text || '').replace(/\n+$/, '');
  const lines = t.split('\n').filter((l) => l.length);
  if (lines.length < 3) return false;
  const counts = new Map();
  for (const l of lines) counts.set(l.length, (counts.get(l.length) || 0) + 1);
  const [w, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (w < 8 || n / lines.length < 0.8) return false;
  const body = lines.join('');
  const dots = (body.match(/\./g) || []).length;
  return dots / body.length > 0.35 && !/[a-z]{4,} [a-z]{4,} [a-z]{4,}/.test(body.replace(/#[^#]*#/g, ''));
}
// Does this read as code rather than prose? Deliberately cautious: a wrong yes would switch the proofreader off.
export function looksLikeCode(text) {
  const t = String(text || '');
  if (/^```/m.test(t) && (t.match(/^```/gm) || []).length >= 2 && t.replace(/```[\s\S]*?```/g, '').trim().length < t.length * 0.3) return true;
  const lines = t.split('\n').filter((l) => l.trim());
  if (lines.length < 3) return false;
  if (/^\s*(<!DOCTYPE|<\?xml|<html|<svg)\b/i.test(t)) return true;
  let score = 0, upper = 0;
  for (const l of lines) {
    const s = l.trim();
    if (/[;{}]$|^\s*[})\]]|^\s*(\/\/|\/\*|#include|#define|#!|import |from \S+ import|def |class |function |local |const |let |var |return\b|if\s*\(|for\s*\(|while\s*\(|end$|fn |pub |use |SynthDef|~\w+\s*=|\(\s*$)|=>|::|->|\w\(.*\)\s*[;{]?$|^\s*[\w.\[\]]+\s*[-+*\/]?=\s*\S/.test(s) && !/^[A-Z][a-z]+ [a-z]+ [a-z]+.*[.!?]$/.test(s)) score++;
    else if (/^(\t| {2,})\S/.test(l) && /[=(){}\[\];]/.test(s)) score++;
    // Teletype, Forth, Uxntal, assembly: short lines of capitals, numbers and signs
    if (s.length <= 40 && /[A-Z]/.test(s) && !/[a-z]{3,}/.test(s) && /^[A-Z0-9 .:;$#@|&%+\-*\/<>=!?,'()\[\]_]+$/.test(s)) upper++;
  }
  return score / lines.length >= 0.45 || (upper / lines.length >= 0.7 && lines.length >= 3);
}
