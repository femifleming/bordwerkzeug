// Spelling put right by itself, a while after a word was typed, and the record of every correction. Pure functions.
// Only a word typed in this sitting, in small letters, with one clear nearest spelling is ever touched: names, words
// with capitals or figures, and anything that would become two words are left to the writer.
const LETTER = /[\p{L}\p{M}'’]/u;
const WORD = /^[\p{Ll}\p{M}'’]+$/u;
export const KEEP = 300;          // corrections remembered in a note

// how far a slip of the keys is from a word: two letters the wrong way round is the smallest, another letter the largest
export function slip(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i * 0.8]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j * 0.8;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const gone = d[i - 1][j] + (a[i - 1] === a[i - 2] ? 0.7 : 0.8), come = d[i][j - 1] + (b[j - 1] === b[j - 2] ? 0.7 : 0.8);
    d[i][j] = Math.min(gone, come, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 0.6);
  }
  return d[a.length][b.length];
}

// the one spelling this mark may be given without asking, or ''
export function safeFix(issue, text, history = []) {
  const w = issue.text || '', f = (issue.fixes || [])[0] || '';
  if (issue.kind !== 'spelling' || w.length < 3 || !WORD.test(w) || !WORD.test(f)) return '';
  if (/[\p{L}\p{N}@#/\\_-]/u.test((text[issue.start - 1] || '') + (text[issue.start + issue.len] || ''))) return '';
  const far = slip(w, f);
  if (far > (w.length < 8 ? 1 : 2) || issue.fixes.slice(1).some((x) => slip(w, x.toLowerCase()) <= far)) return '';
  return history.some((c) => c.was === w && stateOf(c, text) === 'back') ? '' : f;
}

// the words typed in this sitting, moved along with every change: [{ start, len, t }]
export function typedWords(list, { at, removed, inserted, typed }, text, now) {
  const out = [], touched = new Set(), delta = inserted.length - removed;
  for (const w of list) {
    if (w.start + w.len < at) out.push(w);
    else if (w.start > at + removed) out.push({ ...w, start: w.start + delta });
    else touched.add(w.start);
  }
  if (!typed) return out;
  let a = at, b = at + inserted.length;
  while (a > 0 && LETTER.test(text[a - 1])) a--;
  while (b < text.length && LETTER.test(text[b])) b++;
  for (const m of text.slice(a, b).matchAll(/[\p{L}\p{M}'’]+/gu)) {
    const start = a + m.index, end = start + m[0].length;
    if ((end > at && start < at + inserted.length) || touched.has(start)) out.push({ start, len: m[0].length, t: now });
  }
  return out;
}

// ---- the record: [{ at, was, now, ts, auto }] ------------------------------------------------------------------
const holds = (text, at, w) => text.startsWith(w, at) && !LETTER.test(text[at + w.length] || '') && !LETTER.test(text[at - 1] || '');
// what became of a correction is read from the text itself, so it is right after any undo or redo: there | back | changed
export const stateOf = (c, text) => (holds(text, c.at, c.now) ? 'there' : holds(text, c.at, c.was) ? 'back' : 'changed');
export function shiftRecord(list, { at, removed, inserted }, text) {
  for (const c of list) {
    if (at + removed > c.at || at > c.at) { if (at < c.at) c.at = at; continue; }
    // letters put in right where the word begins are either new text before it or its own first letters coming back
    if (!removed && at === c.at && stateOf(c, text) !== 'changed') continue;
    c.at += inserted.length - removed;
  }
}
