// Bringing in what already exists. Nothing here touches the Mac: the shell hands over the text of the documents
// in a folder (or the notes of the Notes app) and these functions decide what becomes which notebook, which
// application and which note. The words themselves are never rewritten, only cut apart and un-wrapped.
import { rx } from './rx.js';
import { findDates, findLimit, parseCall } from './call.js';
import { countWords, isOrca, looksLikeCode, STOP } from './text.js';

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// "maximum five hundred words", "up to 1,500 characters", "(250 words)"
export function limitIn(s) {
  const t = String(s || '').replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(hundred|thousand)\b/gi, (m, a, b) => String(NUM[a.toLowerCase()] * (b.toLowerCase() === 'hundred' ? 100 : 1000)))
    .replace(/\b(\d+)\s*w\b/gi, '$1 words');
  const l = findLimit(t);
  return l && l.unit !== 'pages' && l.n >= 20 ? l : null;
}

// ---- the Notes app ---------------------------------------------------------------------------------------------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const entities = (s) => s.replace(/&quot(?=[^;]|$)/g, '&quot;').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] !== undefined ? ENT[e.toLowerCase()] : m;
});
export function htmlToText(html) {
  // \u0001 = the end of a line (several in a row are still one), \u0002 = an empty line
  let s = String(html || '').replace(/\r/g, '');
  s = s.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<img\b[^>]*>/gi, '').replace(/<\/?object\b[^>]*>/gi, '');
  s = s.replace(/\n/g, ' ');
  s = s.replace(/<div>\s*<br\s*\/?>\s*<\/div>/gi, '\u0002').replace(/<br\s*\/?>\s*(<\/(?:div|p|li|h[1-6])>)/gi, '$1');
  let n = 0;
  s = s.replace(/<(\/?)(ol|ul)\b[^>]*>|<li\b[^>]*>/gi, (m, close, list) => {
    if (list) { n = !close && list.toLowerCase() === 'ol' ? 1 : 0; return '\u0001'; }
    return n ? `\u0001${n++}. ` : '\u0001- ';
  });
  s = s.replace(/<h1\b[^>]*>/gi, '\u0001# ').replace(/<h[2-6]\b[^>]*>/gi, '\u0001## ');
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (m, href, inner) => { const t = inner.replace(/<[^>]+>/g, ''); return !href || t.includes(href.replace(/^https?:\/\//, '').replace(/\/$/, '')) || /^(applewebdata|x-apple)/.test(href) ? t : `${t} ${href}`; });
  s = s.replace(/<\/td>/gi, '\t').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|h[1-6]|li|tr|table|blockquote|pre)>/gi, '\u0001').replace(/<[^>]+>/g, '');
  s = entities(s).replace(/ /g, ' ');
  s = s.replace(/[\u0001\u0002]+/g, (run) => '\n' + (run.includes('\u0002') ? '\n' : ''));
  return s.split('\n').map((l) => l.replace(/[ \t]+$/, '').replace(/^(- |\d+\. |#+ )\s+/, '$1')).filter((l) => !/^(- |\d+\. |#+ )$/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

export function planAppleNotes(dump) {
  const plan = { notebooks: [], notes: [], skipped: { locked: 0, empty: 0 }, texts: [] };
  const nbOf = new Map();
  for (const a of (dump && dump.notes) || []) {
    if (a.locked) { plan.skipped.locked++; continue; }
    let body = htmlToText(a.html);
    const title = String(a.name || '').trim();
    const first = body.split('\n')[0].replace(/^#+\s*/, '').trim();
    if (title && (first === title || first.startsWith(title.slice(0, 40)))) body = body.slice(body.indexOf('\n') < 0 ? body.length : body.indexOf('\n') + 1).replace(/^\n+/, '');
    if (!body.trim() && !title) { plan.skipped.empty++; continue; }
    if (!body.trim()) body = title;
    const folder = a.folder || 'Notes';
    if (!nbOf.has(folder)) { nbOf.set(folder, plan.notebooks.length); plan.notebooks.push({ name: folder === 'Notes' ? 'Notes app' : folder, kind: 'notebook', source: 'apple:' + folder }); }
    plan.notes.push({ nb: nbOf.get(folder), title: title || first.slice(0, 60) || 'Untitled', body, created: a.created || 0, modified: a.modified || a.created || 0,
      source: 'apple:' + a.id, mode: isOrca(body) || looksLikeCode(body) ? 'code' : '' });
    if (!plan.notes[plan.notes.length - 1].mode) plan.texts.push(body);
  }
  return plan;
}

// ---- documents -------------------------------------------------------------------------------------------------
const NOISE = [/^https?:\/\/\S+\s+\d+\/\d+$/, /^\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}\s*(AM|PM)?\b.*$/i, /^Printed \w+ \d.*$/i, /^Page \d+ of \d+$/i, /^\d+ ?\/ ?\d+$/];
const LIG = { '\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl', '\uFB05': 'st', '\uFB06': 'st' };
// a page break is not a paragraph break; the object marks PDFs leave behind are nothing; ligatures are letters;
// a closing quote that a PDF dropped onto a line of its own belongs to the line above
const tidy = (text) => String(text || '').replace(/\r/g, '').replace(/\uFFFC/g, '').replace(/[\uFB00-\uFB06]/g, (c) => LIG[c]).replace(/\n?\f\n?/g, '\n').replace(/[ \t]*\n[ \t]*([”’"])[ \t]*(?=\n)/g, '$1');
const rawLines = (text) => tidy(text).split('\n').filter((l) => !NOISE.some((r) => r.test(l.trim())));

// lines that a PDF broke to fit its page are joined back into paragraphs; lists, short lines and headings stay
export function unwrap(text) {
  const lines = tidy(text).split('\n').map((l) => l.replace(/\s+$/, ''));
  const lens = lines.map((l) => l.trim().length).filter((n) => n > 30).sort((a, b) => a - b);
  const full = lens.length ? lens[Math.floor(lens.length * 0.8)] : 0;
  const out = [];
  let cur = '';
  const flush = () => { if (cur) out.push(cur); cur = ''; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim().replace(/ {2,}/g, ' ');
    if (!l.trim()) { flush(); if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    const starts = /^\s*([-*•‣◦]\s|\d+[.)]\s|#{1,3}\s|--\s)/.test(l);
    if (starts) flush();
    if (!cur) cur = l.replace(/^\s*[•‣◦]\s/, '- ');
    else cur += (/[-‐]$/.test(cur) && /^[a-z]/.test(l.trim()) && !/\s[-‐]$/.test(cur) ? '' : ' ') + l.trim();
    if (/-$/.test(cur) && cur.length > 1 && /[a-z]-$/.test(cur) && lines[i + 1] && /^[a-z]/.test(lines[i + 1].trim())) { /* a word broken at the line end: keep the hyphen, join without a space */ }
    const short = full && l.trim().length < full * 0.72;
    const ends = /[.!?:)"”’\]]$/.test(l.trim());
    if (short && (ends || l.trim().length < full * 0.45)) flush();
  }
  flush();
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

const LABELS = /^(artist(?:'s)? statement|statement of (?:interest|intent|purpose|need)|project (?:title|description|proposal|summary|narrative)|proposal|workshop proposal|technical (?:support )?(?:needs|requirements|rider)|work samples?(?:\/supporting materials)?|supporting materials|short bio|bio(?:graphy)?|budget|timeline|community engagement|application narrative|cover letter|letter of (?:intent|interest|motivation)|motivation|references?|how did you (?:hear|learn)|describe your|residency goals|[a-z ]{3,30}: (?:project title|date selection|work samples.*))\b.{0,60}$/i;

function header(lines) {
  const head = lines.slice(0, 60).map((l) => l.trim().replace(/(\d)\s{2,}(\d)/g, '$1$2'));
  const text = head.join('\n');
  const h = { org: '', program: '', submitted: '' };
  let m;
  if ((m = /^(.*?)\s{2,}Powered by Submittable/m.exec(lines.slice(0, 6).join('\n')))) h.org = m[1].trim();
  const by = head.findIndex((l) => /^by .+? in \S/.test(l));
  if (by >= 0) {
    h.program = head[by].replace(/^by .+? in /, '').replace(/\s+id\. \d+.*$/, '');
    for (let k = by + 1; k < by + 3 && head[k] && !/^\d|^id\. /.test(head[k]); k++) h.program += ' ' + head[k];
    h.program = h.program.replace(/\s+/g, ' ').trim();
  }
  if ((m = /^(?:\d{1,2}\/\d{1,2}\/\d{2,4},? [\d:]+ (?:AM|PM)\s+)?(.+?) - SlideRoom - Submission/m.exec(text))) {
    h.org = m[1].trim();
    const i = head.findIndex((l) => l === h.org);
    if (i >= 0) h.program = (head.slice(i + 1).find((l) => l) || '').trim();
  }
  if ((m = /Your (.+?) Application submission/i.exec(text))) h.program = m[1].replace(/\s+/g, ' ').trim();
  if ((m = /Thanks for filling out this form: (.+)/i.exec(text))) h.program = m[1].trim();
  const when = /(?:Original Submission|Submitted:?)\s+(.+)/i.exec(text) || /\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w{3} \d{1,2}, \d{4})/.exec(text) || /^Title\s+.*?(\d{1,2}\/\d{1,2}\/\d{4})\s*$/m.exec(text);
  if (when) {
    const us = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(when[1]);
    if (us) h.submitted = `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
    else { const d = findDates(when[1], new Date(2000, 0, 1))[0]; if (d) h.submitted = d.date; }
  }
  return h;
}

// a form printed in two columns: the question on the left, the answer on the right
function columns(lines) {
  const hist = new Map();
  for (const l of lines) { const m = /^(\S.*?)(\s{2,})(\S)/.exec(l); if (m) { const c = m[1].length + m[2].length; hist.set(c, (hist.get(c) || 0) + 1); } }
  let X = 0, best = 0;
  for (const [c] of hist) { let n = 0; for (let d = -2; d <= 2; d++) n += hist.get(c + d) || 0; if (n > best || (n === best && c < X)) { best = n; X = c; } }
  if (best < 5) return null;
  const fields = [];
  let cur = null, prevL = false;
  const near = (c) => Math.abs(c - X) <= 3;
  const os = lines.slice(0, 40).findIndex((l) => /^\s*Original Submission\b/.test(l));     // above it: name and address, not answers
  for (const line of lines.slice(os + 1)) {
    if (!line.trim()) { if (cur && cur.v.length) cur.v.push(''); continue; }
    const indent = line.search(/\S/);
    let L = '', V = '';
    const m = /^(\S.*?)(\s{2,})(\S.*)$/.exec(line);
    if (indent >= X - 3) V = line.trim();
    else if (m && near(m[1].length + m[2].length)) { L = m[1].trim(); V = m[3].trim(); }
    else if (line.trimEnd().length <= X + 1) L = line.trim();
    else if (m && m[1].length + m[2].length > X) { L = m[1].trim(); V = m[3].trim(); }
    else if (/\s/.test(line[X - 1] || ' ') && line.slice(0, X).trim()) { L = line.slice(0, X).trim(); V = line.slice(X).trim(); }
    else if (indent > 0 && cur) V = line.trim();
    else L = line.trim();
    if (L) {
      const caps = !V && /[A-Z]{3}/.test(L) && L === L.toUpperCase();
      if (caps) {
        if (cur && cur.section && !cur.v.length) cur.label += ' ' + L; else { cur = { label: L, section: true, v: [] }; fields.push(cur); }
      } else if (cur && !cur.section && (cur.v.length === 0 || (prevL && (!V || /^[a-z(]/.test(L))))) {
        cur.label += ' ' + L; if (V) cur.v.push(V);
      } else { cur = { label: L, v: V ? [V] : [] }; fields.push(cur); }
      prevL = true;
    } else if (V) {
      if (!cur) { cur = { label: '', v: [] }; fields.push(cur); }
      cur.v.push(V); prevL = false;
    }
  }
  return fields.map((f) => ({ section: '', label: f.label.replace(/\s+/g, ' ').trim(), value: unwrap(f.v.join('\n')), aside: !!f.section }));
}

// a form printed as "1. question" followed by the answer
function numbered(lines) {
  const fields = [];
  let section = '', cur = null, portfolio = null, pending = false, prev = '';
  const open = (t) => (t.match(/\(/g) || []).length > (t.match(/\)/g) || []).length;
  for (const raw of lines) {
    const l = raw.trim();
    let m;
    if (!l) { if (portfolio) portfolio.v.push(''); else if (cur && !cur.labelOpen && cur.v.length) cur.v.push(''); continue; }
    if (portfolio) { portfolio.v.push(raw); continue; }
    if (/^PORTFOLIO$/.test(l)) { portfolio = { v: [] }; cur = null; continue; }
    if ((m = /^(.*?)\s*\* indicates a required field$/i.exec(l))) {
      if (m[1].trim()) section = m[1].trim();
      else if (cur && !cur.labelOpen && cur.v.length && countWords(prev) <= 4 && !/[.,;:]$/.test(prev)) { section = prev; cur.v.pop(); }   // the section's name came on the line before
      else pending = true;
      cur = null; prev = l; continue;
    }
    if (pending) { if (/^Forms$/i.test(l)) continue; pending = false; if (!/^\d+(\.\d+)*\./.test(l)) { section = l; prev = l; continue; } }
    if ((m = /^(\d+(?:\.\d+)*)\.\s*(.*)$/.exec(l)) && (m[2] === '' || /^[A-Z(]/.test(m[2])) && m[1].length <= 5) {
      cur = { section, label: m[2].trim(), v: [], labelOpen: true }; fields.push(cur); prev = l; continue;
    }
    if (!cur) { prev = l; continue; }
    if (cur.labelOpen) {
      const lab = cur.label;
      const helper = /^\(/.test(l) || (/^(check|select|choose) /i.test(l) && l.length < 60);
      const wrapped = !/[.?:!)]$/.test(lab) && /^[a-z]/.test(l);
      if (!lab || helper || wrapped || open(lab)) { cur.label = (lab ? lab + ' ' : '') + l; prev = l; continue; }
      cur.labelOpen = false;
    }
    cur.v.push(raw); prev = l;
  }
  const out = fields.map((f) => ({ section: f.section, label: f.label, value: unwrap(f.v.join('\n')) }));
  if (portfolio) out.push({ section: 'Portfolio', label: 'Work descriptions', value: unwrap(portfolio.v.join('\n').replace(/^.*\d{8,}\s*$/m, '')) });
  return out;
}

// a receipt by mail, or a printed web form: the question on one line, the answer under it
function blocks(lines) {
  const start = lines.findIndex((l) => /^(Your responses|Here's what was received\.?|\* ?Indicates required question)$/i.test(l.trim()));
  let body = lines.slice(start + 1).map((l) => l.trim());
  const fields = [];
  // a Google form repeats the whole call before the answers begin
  const rec = body.findIndex((l) => /^Your email \(.*\) was recorded/i.test(l));
  let intro = rec >= 0 ? body.slice(0, rec) : [];
  if (rec >= 0) body = body.slice(rec + 1);
  if (/^\* ?Indicates required question$/i.test((lines[start] || '').trim())) intro = lines.slice(0, start).filter((l) => !/@|Switch account|will be recorded|submit this form/i.test(l));
  if (intro.join(' ').split(/\s+/).length > 60) fields.push({ label: 'The call', v: intro, call: true });
  const lens = body.map((l) => l.length).filter((n) => n > 30).sort((a, b) => a - b);
  const full = lens.length ? lens[Math.floor(lens.length * 0.8)] : 80;
  let cur = null, prev = '', blank = false;
  const ended = () => blank || !prev || /[.!?)\]]$/.test(prev) || prev.length < full * 0.62;
  const looksLabel = (l) => {
    if (/^(yes|no|n\/?a|none|other|add file|submit)$/i.test(l)) return false;
    if (/\*$/.test(l) && l.length < 90) return true;                                      // marked as required
    if (LABELS.test(l) && l.length < 80 && !/[.,;]$/.test(l)) return true;
    if (/\?$/.test(l) && l.length < 110 && /^[A-Z]/.test(l) && ended()) return true;
    if (/^(Please (?:submit|upload|outline|describe|provide|tell|share)|Upload (?:\d|up to|a )|Describe |Explain |Tell us )/.test(l) && ended()) return true;
    if (/^[A-Z][\w'’/&-]*(?: [\w'’/&-]+){0,4} (?:Title|Description|Statement|Proposal|Bio|Link|Password|Images?|Time|Track|Needs|List)(?: \([^)]*\))?$/.test(l) && l.length < 70) return true;
    return ended() && l.length < 70 && /^[A-Z0-9]/.test(l) && !/[.,;!_…]$/.test(l) && !/https?:|@|\d{4}|^\d+$|\.\w{2,4}$/.test(l) && countWords(l) <= 12;
  };
  const open = (f) => f && !f.v.length && !f.call && f.last >= full * 0.7 && !/[.?!:*]$/.test(f.label);
  for (const l of body) {
    if (!l) { blank = true; continue; }
    if (/^(Make your own Fillout form|Report abuse|Create your own Google Form.*|Powered by .*|Does this form look suspicious.*|Never submit passwords through Google Forms\.?)$/i.test(l)) break;
    if (l === '*') {
      // the star of a required question, printed on its own line: the paragraph above it was the question
      if (cur && cur.v.length && !cur.call) {
        let k = cur.v.length - 1;
        while (k > 0 && cur.v[k - 1] && cur.v[k - 1].length >= full * 0.6 && !/[.!?]$/.test(cur.v[k - 1])) k--;
        const q = cur.v.splice(k).join(' ');
        while (cur.v.length && !cur.v[cur.v.length - 1]) cur.v.pop();
        cur = { label: q, v: [], last: 0 }; fields.push(cur);
      }
      blank = false; continue;
    }
    if (!cur || cur.call) { cur = { label: l, v: [], last: l.length }; fields.push(cur); }
    else if (!blank && open(cur)) { cur.label += ' ' + l; cur.last = l.length; }
    else if (!cur.v.length && !blank && /\?$/.test(l) && !/\?$/.test(cur.label) && l.length < 60 && cur.label.length > 40) cur.label += ' ' + l;
    else if (!cur.v.length && !(blank && looksLabel(l))) cur.v.push(l);
    else if (looksLabel(l)) { cur = { label: l, v: [], last: l.length }; fields.push(cur); }
    else { if (blank && cur.v.length) cur.v.push(''); cur.v.push(l); }
    blank = false; prev = l;
  }
  return fields.map((f) => ({ section: '', label: f.label.replace(/\s*\*$/, ''), value: unwrap(f.v.join('\n')), call: !!f.call }));
}

export function parseForm(text) {
  const lines = rawLines(text);
  const joined = lines.slice(0, 60).join('\n');
  let kind = '', fields = null;
  if (/SlideRoom|\* indicates a required field/.test(joined) && lines.filter((l) => /^\s*\d+(\.\d+)*\.(\s|$)/.test(l)).length >= 4) { kind = 'numbered'; fields = numbered(lines); }
  else if (lines.some((l) => /^\s*(Your responses|Here's what was received\.?|\* ?Indicates required question)\s*$/i.test(l))) { kind = 'receipt'; fields = blocks(lines); }
  else if (/Powered by Submittable|Original Submission/.test(joined)) { kind = 'columns'; fields = columns(lines); }
  if (!fields || fields.length < 3) return null;
  return { kind, ...header(tidy(text).split('\n')), fields: fields.filter((f) => f.label || f.value) };
}

// what a label or a file name is about, in the app's own words
const KINDS = [
  ['Artist statement', /artist'?s? statement|statement of (?:practice|work)|about your (?:work|practice)|describe your (?:work|practice)/i],
  ['Bio', /\bbio(?:graphy)?\b/i],
  ['CV', /\bcv\b|c\.v\.|resum[eé]|résumé|curriculum vitae/i],
  ['Project proposal', /propos(?:al|ed)|project (?:description|narrative|summary|statement)|what (?:do|will|would) you (?:plan|propose|like) to/i],
  ['Statement of interest', /statement of (?:interest|intent|purpose)|letter of (?:intent|interest|motivation)|motivation|why (?:are you|do you|this)|application narrative|narrative/i],
  ['Residency goals', /goals?\b|benefit|hope to (?:achieve|accomplish)/i],
  ['Technical needs', /technical|equipment|facilities|space (?:needs|requirements)/i],
  ['Work sample descriptions', /work samples?[^a-z]*desc|descriptions?\b|image list|inventory|work descriptions/i],
  ['Community', /communit|collaborat|engage|workshop|public program/i],
  ['Portfolio', /portfolio/i], ['Budget', /budget/i], ['Timeline', /timeline|schedule/i], ['References', /references?\b/i], ['Cover letter', /cover letter/i],
];
export function kindOf(label) {
  for (const [k, re] of KINDS) if (re.test(label)) return k;
  return '';
}
export function titleOf(label, section = '') {
  const clean = String(label || '').replace(/^\d+(\.\d+)*[.)]\s*/, '').replace(/\s*\((?:\d+|(?:max|maximum|up to|limit|no more than)[^)]*|\d[^)]*(?:words?|characters?))\)\s*$/i, '').replace(/[*:]+$/, '').replace(/\s+/g, ' ').trim();
  if (clean && clean.length <= 48 && countWords(clean) <= 7) return clean;
  const k = kindOf(clean) || kindOf(section);
  if (k) return k === 'Community' ? 'Community and collaboration' : k;
  if (section && section.length <= 48) return section;
  return clean ? clean.split(' ').slice(0, 7).join(' ') + '…' : 'Answer';
}

export function cleanName(file) {
  let n = String(file || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s*-\s*SlideRoom\s*-\s*Submission/i, '').replace(/Submission(?!s)[\s:_]*/i, ' ').replace(/^Gmail\s*-\s*/i, '')
    .replace(/^open call\s*[-:]\s*/i, '').replace(/\*/g, '').replace(/(\d{4})(?=[A-Za-z])/g, '$1 ').replace(/\s+/g, ' ').replace(/^[\s\-:]+|[\s\-:]+$/g, '').trim();
  // SHOUTED NAMES are set in ordinary capitals
  if (n.length > 3 && n === n.toUpperCase() && /\p{L}{3}/u.test(n)) n = n.toLowerCase().replace(/(^|[\s\-(])(\p{L})/gu, (m, a, c) => a + c.toUpperCase());
  return n;
}
// a name taken from a file or folder, spelled the way the documents themselves spell it ("SoMad", not "Somad")
function spelled(name, text) {
  return name.split(' ').map((w) => {
    if (w.length < 4 || !/^\p{L}+$/u.test(w) || w === w.toUpperCase()) return w;
    const seen = new Map();
    for (const m of String(text).matchAll(rx(`(?<![\\p{L}])${w}(?![\\p{L}])`, 'giu'))) if (m[0] !== m[0].toUpperCase() && m[0] !== m[0].toLowerCase()) seen.set(m[0], (seen.get(m[0]) || 0) + 1);
    const best = [...seen].sort((a, b) => b[1] - a[1])[0];
    return best ? best[0] : w;
  }).join(' ');
}
const squash = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const shares = (a, b, n = 6) => { a = squash(a); b = squash(b); for (let i = 0; i + n <= a.length; i++) if (b.includes(a.slice(i, i + n))) return true; return false; };
// what to call an application that is one printed form
function formName(f, fileName) {
  const generic = /^(open call|application|submission|form|general)$/i;
  const prog = (f.program || '').replace(/^(the\s+)?\d{4}(-\d{2})?\s+/i, '').replace(/\s+(Research and Production )?Program$/i, '');
  if (f.org && (!f.program || !shares(fileName, f.program) || shares(fileName, f.org))) return f.org;
  if (prog && !generic.test(prog.trim())) {
    const words = [];
    for (const w of prog.split(/\s+/)) { if (/^(artist|artists'?|residency|application|program|general)[,:]?$/i.test(w) && words.length) break; words.push(w); if (/[,:]$/.test(w)) break; }
    const n = words.join(' ').replace(/[,:]$/, '');
    if (n.length > 2) return n;
  }
  return fileName;
}
export function typeOf(s) {
  const t = String(s || '').toLowerCase();
  if (/fellowship/.test(t)) return 'fellowship';
  if (/admission|university|college|\bmfa\b|\buni\b/.test(t)) return 'school';
  if (/open call|exhibition|festival|biennial/.test(t)) return 'open call';
  if (/commission/.test(t)) return 'commission';
  if (/prize|award/.test(t)) return 'prize';
  if (/grant|fund(?:ing)?\b/.test(t) && !/residen/.test(t)) return 'grant';
  return 'residency';
}
const looksLikeCall = (name, text) => /open call|call for|guidelines|how to apply/i.test(name) || (/\b(deadline|eligib|to apply|applications? (?:are|is|will be)|we invite|invites)\b/i.test(text) && !/^(I|My)\b/m.test(text.slice(0, 400)) && /\bdeadline\b/i.test(text));
const applicationFolder = (dir, docs) => /resid|grant|fellow|open call|application|\bapps?\b|submission|award|commission/i.test(dir) || docs.some((d) => d.form || d.call || ['Artist statement', 'Project proposal', 'CV', 'Bio', 'Statement of interest'].includes(d.kind));

// from the scan of a folder to a plan: notebooks, applications, notes
export function planFolder(scan, today = new Date()) {
  const plan = { notebooks: [], notes: [], texts: [], skipped: { locked: 0, empty: 0 } };
  const docs = (scan.docs || []).map((d) => {
    const parts = d.rel.split('/');
    const file = parts.pop();
    const form = parseForm(d.text);
    const name = cleanName(file);
    const plain = form ? '' : unwrap(d.text);
    const top = plain.split('\n').filter((l) => l.trim()).slice(0, 3).filter((l) => l.length < 40).join(' ');
    return { ...d, dir: parts.join('/'), file, name, form, plain, kind: kindOf(name) || kindOf(top), call: !form && looksLikeCall(name, d.text) };
  });
  // a name that starts most files ("Lastname Firstname ...") says nothing: drop it from the titles
  const starts = new Map();
  for (const d of docs) { const w = d.name.split(' '); if (w.length > 2) { const k = w.slice(0, 2).join(' '); starts.set(k, (starts.get(k) || 0) + 1); } }
  for (const [k, n] of starts) if (n >= 3) for (const d of docs) if (d.name.startsWith(k + ' ')) { d.name = d.name.slice(k.length + 1).replace(/^[a-z]/, (c) => c.toUpperCase()); if (!d.kind) d.kind = kindOf(d.name); }
  const byDir = new Map();
  for (const d of docs) { if (!byDir.has(d.dir)) byDir.set(d.dir, []); byDir.get(d.dir).push(d); }
  const filesIn = (dir) => (scan.files || []).filter((f) => (dir ? f.rel.startsWith(dir + '/') : !f.rel.includes('/')));
  const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const todayIso = iso(today.getTime());

  const addNotebook = (nb) => { plan.notebooks.push(nb); return plan.notebooks.length - 1; };
  const addNote = (nb, n) => {
    const body = (n.body || '').trim();
    if (!body) return -1;
    if (plan.notes.some((x) => x.nb === nb && x.body === body)) return -1;      // the same answer given twice
    const { quiet, ...rest } = n;
    plan.notes.push({ nb, tags: [], prompt: '', limit: null, mode: '', ...rest, body });
    if (!quiet && !n.mode) plan.texts.push(body);
    return plan.notes.length - 1;
  };
  const titles = new Map();      // one notebook never has two notes of the same name
  const unique = (nb, title) => { const k = nb + '\n' + title.toLowerCase(); const n = (titles.get(k) || 0) + 1; titles.set(k, n); return n > 1 ? `${title} ${n}` : title; };
  const addForm = (nb, d, app) => {
    const f = d.form;
    const short = [];
    f.fields.forEach((fld, i) => {
      const words = fld.value.split(/\s+/).filter(Boolean).length;
      const label = fld.label || fld.section;
      if (fld.call) { addNote(nb, { title: 'The call', body: fld.value, created: d.modified, modified: d.modified, source: `folder:${d.rel}#call`, tags: ['call'], quiet: true }); return; }
      const kind = kindOf(label) || kindOf(fld.section);
      const personal = /\b(address|phone|e-?mail|pronoun|birth|demographic|gender|race|ethnic|personal info|reference|contact)/i.test(label);
      const files = /^(upload|please upload|submitted files|files uploaded)\b/i.test(label) || /^(Submitted files|Files uploaded|Upload \d)/i.test(fld.value);
      const formal = /^name\b|how did you hear|agree|acknowledg|certif|signature|terms/i.test(label);
      if (!fld.aside && !personal && !files && !formal && ((kind && words >= 5 && /https?:/.test(fld.value)) || (kind && words >= 25) || words >= 60)) {
        const base = titleOf(label, fld.section);
        const title = unique(nb, base);
        const idx = addNote(nb, { title, body: fld.value, prompt: countWords(label) > 3 ? label : '', limit: limitIn(label), created: d.modified, modified: d.modified, source: `folder:${d.rel}#${i}` });
        if (idx >= 0 && app) app.requirements.push({ label: kind && base !== title ? title : kind && !app.requirements.some((r) => r.label === kind) ? kind : title, limit: limitIn(label), note: '', done: app.status === 'sent', noteIndex: idx, kind });
      } else if (fld.value && label) short.push(`${label.replace(/\s+/g, ' ')}\n${fld.value}\n`);
    });
    if (short.length) addNote(nb, { title: 'Form: the short answers', body: short.join('\n'), created: d.modified, modified: d.modified, source: `folder:${d.rel}#short`, tags: ['form'], quiet: true });
    if (app && !app.deadline && /deadline/i.test(d.text)) { const c = parseCall(tidy(d.text), new Date(2000, 0, 1)); if (c.deadline) app.deadline = c.deadline; }
  };
  const addDoc = (nb, d, app) => {
    const mode = !d.form && (CODE.has(d.ext) || isOrca(d.text) || (['txt', 'text', 'md', 'markdown'].includes(d.ext) && looksLikeCode(d.text))) ? 'code' : '';
    const idx = addNote(nb, { title: d.name, body: mode ? d.text.replace(/\s+$/, '') : d.plain, created: d.modified, modified: d.modified, source: `folder:${d.rel}`, tags: d.call ? ['call'] : [], mode });
    if (idx >= 0 && app && d.kind && !d.call) app.requirements.push({ label: app.requirements.some((r) => r.label === d.kind) ? d.name : d.kind, limit: limitIn(d.name), note: '', done: app.status === 'sent', noteIndex: idx, kind: d.kind });
    return idx;
  };
  const newApp = (name, src, fields = {}) => ({ name, kind: 'application', source: src,
    app: { org: '', type: typeOf(name), deadline: '', status: 'sent', location: '', amount: '', fee: '', url: '', notes: '', requirements: [], ...fields } });

  let materials = -1, loose = new Map();
  for (const [dir, list] of byDir) {
    const forms = list.filter((d) => d.form);
    const rest = list.filter((d) => !d.form);
    const last = dir.split('/').pop();
    const single = dir && forms.length <= 1 && applicationFolder(dir, list);
    if (single) {
      const f = forms[0] && forms[0].form;
      const call = rest.find((d) => d.call);
      const parsed = call ? parseCall(call.text, today) : null;
      const onlyForm = f && list.length === 1;
      const nbDef = newApp(spelled(onlyForm ? formName(f, cleanName(last)) : cleanName(last), list.map((d) => d.text).join('\n')), 'folder:' + dir, { org: f ? f.org : (parsed && parsed.org) || '', folder: (scan.path || '') + '/' + dir });
      const a = nbDef.app;
      a.type = typeOf(`${last} ${f ? f.program : ''} ${call ? call.name : ''}`);
      if (f && f.submitted) { a.submitted = f.submitted; a.notes = `submitted ${f.submitted}${f.program ? ' · ' + f.program : ''}`; }
      else if (f && f.program) a.notes = f.program;
      if (parsed) { a.deadline = parsed.deadline || ''; a.fee = parsed.fee || ''; a.amount = parsed.amount || ''; a.url = parsed.url || ''; }
      if (!f && a.deadline && a.deadline >= todayIso) a.status = 'draft';
      const nb = addNotebook(nbDef);
      for (const d of forms) addForm(nb, d, a);
      for (const d of rest) addDoc(nb, d, a);
      const others = filesIn(dir);
      if (others.length) addNote(nb, { title: 'Files in the folder', body: others.map((x) => '- ' + x.rel.slice(dir.length + 1)).join('\n'), created: 0, modified: 0, source: `folder:${dir}#files`, tags: ['files'], mode: 'code' });
    } else {
      for (const d of forms) {
        const f = d.form;
        const name = spelled(formName(f, d.name), d.text);
        const nbDef = newApp(name, 'folder:' + d.rel, { org: f.org && f.org !== name ? f.org : '', folder: (scan.path || '') + (dir ? '/' + dir : '') });
        nbDef.app.type = typeOf(`${name} ${f.program} ${d.name}`);
        if (f.submitted) nbDef.app.submitted = f.submitted;
        nbDef.app.notes = [f.submitted ? 'submitted ' + f.submitted : '', f.program].filter(Boolean).join(' · ');
        addForm(addNotebook(nbDef), d, nbDef.app);
      }
      if (rest.length) {
        let nb;
        if (!dir) { if (materials < 0) materials = addNotebook({ name: 'Materials', kind: 'materials', source: 'materials' }); nb = materials; }
        else { if (!loose.has(dir)) loose.set(dir, addNotebook({ name: cleanName(last), kind: 'notebook', source: 'folder:' + dir })); nb = loose.get(dir); }
        for (const d of rest) addDoc(nb, d, null);
      }
    }
  }
  // Materials: the newest version of each thing you keep being asked for, copied where it is easy to reuse
  const newest = new Map();
  plan.notebooks.forEach((def, k) => {
    if (!def.app) return;
    for (const r of def.app.requirements) {
      if (!['Artist statement', 'Bio', 'Project proposal', 'Statement of interest', 'Technical needs', 'Work sample descriptions', 'Residency goals'].includes(r.kind)) continue;
      const n = plan.notes[r.noteIndex];
      if (!n || n.body.split(/\s+/).length < 40) continue;
      const when = def.app.submitted ? Date.parse(def.app.submitted) : n.modified || 0;
      const cur = newest.get(r.kind);
      if (!cur || when > cur.when) newest.set(r.kind, { when, n, from: def.name });
    }
  });
  if (newest.size) {
    if (materials < 0) materials = addNotebook({ name: 'Materials', kind: 'materials', source: 'materials' });
    for (const [kind, x] of newest) addNote(materials, { title: `${kind}, as sent to ${x.from}`, body: x.n.body, prompt: x.n.prompt, limit: x.n.limit, created: x.n.created, modified: x.n.modified, source: `material:${kind}`, tags: ['latest'], quiet: true });
  }
  for (const def of plan.notebooks) if (def.app) for (const r of def.app.requirements) delete r.kind;
  return plan;
}
const CODE = new Set(['orca', 'tt', 'scd', 'lua', 'tal', 'fs', 'fth', 'ps', 'csv', 'json', 'yaml', 'yml', 'pd', 'maxpat', 'ck', 'tidal', 'js', 'py', 'c', 'h', 'cpp', 'swift', 'sh']);

// words that come back again and again in what was imported: candidates for the personal dictionary
export function vocabulary(texts, { minDocs = 2, minTotal = 4, max = 600, properOnly = false } = {}) {
  const docs = new Map(), total = new Map(), shape = new Map();
  for (const t of texts) {
    const seen = new Set();
    const plainText = String(t).replace(/\S*(?:https?:|www\.|@)\S*|\S+\.(?:com|org|net|edu|io|pdf|wav|aif|png|jpe?g|webp|mov|mp[34])\S*|&[a-z]+;?/gi, ' ');
    for (const m of plainText.matchAll(rx(String.raw`(?<![=&/_?#%\d.\-\p{L}])[\p{L}][\p{L}'’-]*[\p{L}](?![=&/_#%\d\p{L}])`, 'gu'))) {
      const w = m[0].replace(/’/g, "'");
      if (w.length < 4 || w.length > 28 || /^https?$/i.test(w)) continue;
      if (/[bcdfghjklmnpqrstvwxz]{5}|(.)\1\1|^[^aeiouyäöüéèáíóú]+$|^(?:quot|nbsp|ltbr|ltimg|ltspan|amp)/i.test(w) || (w.match(/-/g) || []).length > 1) continue;   // not a word a person says
      const k = w.toLowerCase();
      total.set(k, (total.get(k) || 0) + 1);
      if (!shape.has(k) || (shape.get(k) !== k && w === k)) shape.set(k, w);
      if (!seen.has(k)) { seen.add(k); docs.set(k, (docs.get(k) || 0) + 1); }
    }
  }
  let keys = [...total.keys()].filter((k) => docs.get(k) >= minDocs || total.get(k) >= minTotal).sort((a, b) => total.get(b) - total.get(a));
  if (properOnly) keys = keys.filter((k) => shape.get(k) !== k);            // only words that are never written small: names
  // a word one letter away from a commoner one is more likely its misspelling than a term of its own
  const near = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  };
  const kept = [];
  for (const k of keys) { if (k.length > 6 && kept.some((c) => total.get(c) > total.get(k) && near(c, k))) continue; kept.push(k); }
  return kept.slice(0, max * 6).map((k) => shape.get(k));
}

// the words a body of writing is about: said in many of the texts, and often
export function subjects(texts, max = 70) {
  const docs = new Map(), total = new Map();
  for (const t of texts) {
    const seen = new Set();
    for (const m of String(t).toLowerCase().matchAll(/[\p{L}][\p{L}'-]*[\p{L}]/gu)) {
      const k = m[0];
      if (k.length < 5 || STOP.has(k)) continue;
      total.set(k, (total.get(k) || 0) + 1);
      if (!seen.has(k)) { seen.add(k); docs.set(k, (docs.get(k) || 0) + 1); }
    }
  }
  const need = Math.max(3, Math.ceil(texts.length / 6));
  return [...total.keys()].filter((k) => docs.get(k) >= need && total.get(k) >= need * 2).sort((a, b) => total.get(b) - total.get(a)).slice(0, max);
}
