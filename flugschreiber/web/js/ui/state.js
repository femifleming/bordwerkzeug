// The one place that holds what the app knows while it runs, talks to the Mac shell, and writes things down.
// Saving is automatic: a change is on disk a fraction of a second later, and again when the app quits.
import '../themes.js';
import { DEFAULT_SETTINGS, newLibrary, seed, newNote, noteTitle } from '../core/model.js';
import { countFor } from '../core/text.js';

const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.flug;
export async function call(cmd, args = {}) {
  if (!handler) throw new Error('no shell');
  return JSON.parse(await handler.postMessage({ cmd, json: JSON.stringify(args) }));
}
export const log = (...a) => { const msg = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); if (handler) call('sys.log', { msg }).catch(() => {}); else console.log(msg); };
window.addEventListener('error', (e) => log('ERROR', e.message, (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => log('REJECTION', String(e.reason && e.reason.stack ? e.reason.stack : e.reason)));

export const S = {
  info: { version: '', selftest: false, phase: 1, dataDir: '', languages: [], backups: 0 },
  lib: null,
  notes: new Map(),
  ui: null,
  issues: [],
  language: '',
  savedAt: 0,
};

export const DEFAULT_UI = {
  page: 'write', sel: { type: 'all', id: '' }, noteId: '', appId: '', query: '', sort: 'modified',
  sidebar: true, inspector: false, inspTab: 'info', markers: true, focus: false, lens: false,
};

// ---- events ----
const listeners = {};
export const on = (ev, fn) => { (listeners[ev] ||= []).push(fn); };
export const emit = (ev, ...a) => { for (const fn of listeners[ev] || []) { try { fn(...a); } catch (e) { log('ERROR in', ev, String(e && e.stack ? e.stack : e)); } } };

// ---- loading ----
export async function load() {
  S.info = await call('sys.info');
  const data = await call('store.load');
  S.info.dataDir = data.dataDir;
  let fresh = false;
  S.damage = { files: data.damaged || [], library: '' };
  if (data.library && Array.isArray(data.library.notebooks)) S.lib = data.library;
  else {
    // no library. A new person gets the welcome notes. But when notes are there, the library was lost or damaged:
    // take the newest backup that can be read, and never pretend this is a first start.
    const hasNotes = (data.notes || []).length > 0 || !!data.libraryDamaged;
    S.lib = hasNotes ? await rescueLibrary(data.notes || []) : newLibrary();
    fresh = !hasNotes;
    if (hasNotes) await call('store.saveLibrary', { library: S.lib });
  }
  S.lib.settings = { ...DEFAULT_SETTINGS, ...(S.lib.settings || {}) };
  S.lib.dictionary ||= [];
  S.lib.calendar ||= { events: [] };
  if (!Array.isArray(S.lib.calendar.events)) S.lib.calendar.events = [];
  for (const kind of ['inbox', 'materials']) {
    if (!S.lib.notebooks.some((n) => n.kind === kind)) S.lib.notebooks.unshift({ id: kind + Date.now().toString(36), name: kind === 'inbox' ? 'Inbox' : 'Materials', kind, created: Date.now() });
  }
  S.notes = new Map();
  for (const n of data.notes || []) if (n && n.id) S.notes.set(n.id, { ...newNote(n.notebookId), ...n });
  if (fresh) {
    for (const n of seed(S.lib)) { S.notes.set(n.id, n); await call('store.saveNote', { note: n }); }
    await call('store.saveLibrary', { library: S.lib });
  }
  // imported PDF text: the joined letters some PDFs use (ﬀ, ﬁ, ﬂ) are ordinary letters. Mended once, dates left alone.
  const LIG = { '\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi', '\uFB04': 'ffl', '\uFB05': 'st', '\uFB06': 'st' };
  for (const n of S.notes.values()) {
    if (!n.source || n.mode === 'code' || !/[\uFB00-\uFB06]/.test(n.body)) continue;
    n.body = n.body.replace(/[\uFB00-\uFB06]/g, (c) => LIG[c]);
    await call('store.saveNote', { note: n });
  }
  S.ui = { ...DEFAULT_UI, ...(data.state || {}) };
  S.ui.sel = { ...DEFAULT_UI.sel, ...(S.ui.sel || {}) };
  if (fresh) { S.ui.noteId = [...S.notes.values()].find((n) => n.title === 'Welcome')?.id || ''; }
}

// the list of notebooks from the newest readable backup; notes whose notebook is unknown go into one called 'Found notes'
async function rescueLibrary(notes) {
  let lib = null;
  try {
    for (const b of await call('backup.list')) {
      const got = await call('backup.read', { name: b.name });
      if (got && got.library && Array.isArray(got.library.notebooks) && got.library.notebooks.length) { lib = got.library; S.damage.library = b.name; break; }
    }
  } catch (e) { log('rescue', String(e)); }
  if (!lib) { lib = newLibrary(); S.damage.library = 'none'; }
  const known = new Set(lib.notebooks.map((n) => n.id));
  const lost = notes.filter((n) => n && n.notebookId && !known.has(n.notebookId));
  for (const id of new Set(lost.map((n) => n.notebookId))) lib.notebooks.push({ id, name: 'Found notes', kind: 'notebook', created: Date.now() });
  return lib;
}

// ---- saving ----
const pending = { notes: new Map(), lib: null, ui: null };
const run = { notes: new Map() };
function stamp() { S.savedAt = Date.now(); emit('saved'); }

export function saveNote(note, { touch = true, now = false } = {}) {
  if (touch) note.modified = Date.now();
  clearTimeout(pending.notes.get(note.id));
  const write = () => { pending.notes.delete(note.id); const p = call('store.saveNote', { note }).then(stamp).catch((e) => log('save failed', String(e))); run.notes.set(note.id, p); return p; };
  if (now) return write();
  pending.notes.set(note.id, setTimeout(write, 350));
}
// the shell refuses a library that would wipe out a damaged one; say so once instead of pretending it was saved
let refused = false;
async function writeLib() {
  const ok = await call('store.saveLibrary', { library: S.lib });
  if (ok === false && !refused) { refused = true; log('library not saved'); emit('save-refused'); }
  return ok;
}
export function saveLib() {
  clearTimeout(pending.lib);
  pending.lib = setTimeout(() => { pending.lib = null; writeLib().then(stamp); }, 250);
}
export function saveUi() {
  clearTimeout(pending.ui);
  pending.ui = setTimeout(() => { pending.ui = null; call('store.saveState', { state: S.ui }); }, 250);
}
export async function flush() {
  emit('flush');
  const jobs = [];
  for (const [id, t] of pending.notes) { clearTimeout(t); const n = S.notes.get(id); if (n) jobs.push(call('store.saveNote', { note: n })); }
  pending.notes.clear();
  clearTimeout(pending.lib); pending.lib = null; jobs.push(writeLib());
  clearTimeout(pending.ui); pending.ui = null; jobs.push(call('store.saveState', { state: S.ui }));
  await Promise.all([...jobs, ...run.notes.values()]);
  stamp();
}
window.fsFlush = flush;

// ---- small getters ----
export const set = () => S.lib.settings;
export const note = () => S.notes.get(S.ui.noteId) || null;
export const notebook = (id) => S.lib.notebooks.find((n) => n.id === id) || null;
export const byKind = (kind) => S.lib.notebooks.find((n) => n.kind === kind);
export const liveNotes = () => [...S.notes.values()].filter((n) => !n.trashed);
export const notesIn = (nbId) => liveNotes().filter((n) => n.notebookId === nbId);
export const allTags = () => { const m = new Map(); for (const n of liveNotes()) for (const t of n.tags || []) m.set(t, (m.get(t) || 0) + 1); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])); };
export const limitState = (n) => { if (!n || !n.limit || !n.limit.n) return null; const count = countFor(n.body, n.limit.unit, n.mode === 'code'); return { count, max: n.limit.n, unit: n.limit.unit, over: count > n.limit.n, pct: Math.min(1, count / n.limit.n) }; };
export { noteTitle };

// ---- versions: the saves of a note ----
export async function saveVersion(n, { auto = false, label = '', body = null } = {}) {
  if (!n) return false;
  const text = body === null ? n.body : body;
  const version = { ts: Date.now(), auto, label, title: n.title, body: text, words: countFor(text, 'words') };
  n.lastVersion = version.ts;
  n.versionedLen = text.length;
  await call('store.saveVersion', { noteId: n.id, version });
  saveNote(n, { touch: false });
  emit('versions');
  return true;
}

// ---- colours: the fields and the type come from CSS (data-scheme and data-theme on the body), the proofreading hues
// are set here so that the highlight rules, which cannot read CSS variables everywhere, and the pills use the same
// numbers ----
export const SCHEMES = [{ id: 'flight', name: 'flight' }, { id: 'ink', name: 'ink' }, { id: 'sand', name: 'sand' }, { id: 'cobalt', name: 'cobalt' }, { id: 'signal', name: 'signal' }, { id: 'mono', name: 'mono' }];
// without colour the kinds of marks are told apart by the line under them
const MONO_LINE = { spelling: 'wavy', grammar: 'solid', punctuation: 'dotted', repeat: 'double', style: 'dashed', jargon: 'dashed', long: '' };
export const HUES = {
  dark: { spelling: '#f0503a', grammar: '#5b74ff', punctuation: '#b7dd4f', repeat: '#a66bf0', style: '#f0b929', jargon: '#ee5fa7', long: '#8e8982',
    noun: '#5b74ff', verb: '#f0503a', adjective: '#f0b929', adverb: '#4fc47a', pronoun: '#a66bf0', preposition: '#3fb8b0', conjunction: '#ee5fa7', determiner: '#9a958e', number: '#f2a71d', other: '#b7dd4f',
    ink: '#e9e5dc', dim: '#716c66', orange: '#f2a71d' },
  light: { spelling: '#c8321e', grammar: '#2f47d8', punctuation: '#5a8200', repeat: '#7a3fd0', style: '#a06f00', jargon: '#c2317f', long: '#6f6964',
    noun: '#2f47d8', verb: '#c8321e', adjective: '#a06f00', adverb: '#1f8f4a', pronoun: '#7a3fd0', preposition: '#0f8a82', conjunction: '#c2317f', determiner: '#6f6964', number: '#b06a00', other: '#5a8200',
    ink: '#131311', dim: '#7a746f', orange: '#c47f00' },
};
export const KIND_NAMES = ['spelling', 'grammar', 'punctuation', 'repeat', 'style', 'jargon', 'long'];
export const POS_NAMES = ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'determiner', 'number', 'other'];
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
const dark = window.matchMedia('(prefers-color-scheme: dark)');
// the suite's shared colour theme (kit/themes/THEMES.md): while one is chosen it goes over the schemes below
const B = globalThis.BordThemes;
export async function startTheme() {
  const text = () => call('sys.theme').catch(() => '');
  B.start({ text: await text(), save: (svg) => call('sys.themeSave', { text: svg }).catch((e) => log('theme', String(e))),
    change: () => { applyTheme(); emit('settings', 'shared'); }, bad: () => emit('badtheme') });
  window.addEventListener('focus', async () => B.got(await text()));
}
const SHARED = ['a', 'b', 'c', 'ink', 'dim', 'faint', 'line', 'line2', 'orange', 'signal', 'red', 'blue', 'yellow', 'on-orange', 'on-red', 'on-hue', 'ed-ink', 'sel'];
function wearShared() {
  const st = document.body.style, s = B.current;
  for (const k of SHARED) st.removeProperty('--' + k);
  if (!s) return;
  const r = B.roles(s), put = (o) => { for (const [k, v] of Object.entries(o)) st.setProperty('--' + k, v); };
  const sel = [0.32, 0.16, 0.08].find((k) => B.contrast(r.ink, B.mix(r.c, r.accent, k)) >= 4.5) || 0.08;
  put({ a: r.a, b: r.b, c: r.c, ink: r.ink, dim: r.soft, faint: r.soft, line: B.alpha(r.ink, 0.14), line2: B.alpha(r.ink, 0.32), orange: r.accent, signal: r.signal,
    red: r.bad, 'on-orange': r.onAccent, 'on-red': B.on(s, r.bad), 'on-hue': r.dark ? '#131311' : '#ffffff', 'ed-ink': r.ink, sel: B.alpha(r.accent, sel) });
  const h = hues();
  put({ blue: h.grammar, yellow: h.style });
}
export const themeName = () => (B.current ? (B.roles(B.current).dark ? 'dark' : 'light') : set().theme === 'auto' ? (dark.matches ? 'dark' : 'light') : set().theme === 'light' ? 'light' : 'dark');
export const schemeName = () => (SCHEMES.some((s) => s.id === set().scheme) ? set().scheme : SCHEMES[0].id);

// The hues start from HUES. Only their lightness moves, a hundredth at a time, until they read at 4.5 to 1 on the
// ground, on their own tint and under a label, so red stays red. A new scheme needs its CSS block and its name here.
const TINT = { dark: 0.16, light: 0.1 };
const chan = (hex) => { const h = hex.trim().slice(1), f = h.length === 3 ? [...h].map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const lighter = (c, by) => {                                 // the same hue and saturation, by hundredths of lightness
  const [r, g, b] = c.map((v) => v / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const L = Math.min(1, Math.max(0, l + by / 100)), k = sat * Math.min(L, 1 - L);
  return [0, 8, 4].map((n) => { const q = (n + h * 2) % 12; return Math.round(255 * (L - k * Math.max(-1, Math.min(q - 3, 9 - q, 1)))); });
};
const fitted = {};
const isMono = () => !B.current && schemeName() === 'mono';
function hues() {
  const t = themeName(), id = B.current ? JSON.stringify(B.current) : `${schemeName()} ${t}`;
  if (fitted[id]) return fitted[id];
  const css = getComputedStyle(document.body), read = (v) => css.getPropertyValue(v).trim();
  if (!/^#/.test(read('--a'))) return HUES[t];           // the stylesheet is not there yet
  const ground = chan(read('--a')), label = chan(read('--on-hue')), out = {};
  for (const [k, hex] of Object.entries(HUES[t])) {
    const from = isMono() ? chan(hex).fill(Math.round(chan(hex).reduce((s, v) => s + v, 0) / 3)) : chan(hex);
    let c = from;
    for (let i = 1; i <= 90 && Math.min(contrast(c, ground), contrast(c, mix(ground, c, TINT[t])), contrast(c, label)) < 4.55; i++) c = lighter(from, t === 'dark' ? i : -i);
    out[k] = '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }
  return (fitted[id] = Object.assign(out, { ink: read('--ink'), dim: out.dim, orange: read('--signal'), signal: read('--orange'), onSignal: read('--on-orange') }));
}
export const hue = (name) => hues()[name] || hues().other;

export function nextScheme() {
  const i = SCHEMES.findIndex((s) => s.id === schemeName()), next = SCHEMES[(i + 1) % SCHEMES.length];
  set().scheme = next.id;
  B.choose('');
  applyTheme();
  saveLib();
  return next;
}

export function applyTheme() {
  const t = themeName();
  document.body.dataset.scheme = schemeName();
  document.body.dataset.theme = t;
  wearShared();
  const H = hues(), signal = H.signal || H.orange;
  const root = document.documentElement.style;
  for (const k of [...KIND_NAMES, ...POS_NAMES]) root.setProperty('--k-' + k, H[k]);
  const bold = '0.42px 0 0 currentColor, -0.42px 0 0 currentColor';
  let css = '';
  for (const k of KIND_NAMES) {
    css += k === 'long'
      ? `::highlight(k-long) { background-color: ${rgba(H.long, t === 'dark' ? 0.16 : 0.2)}; }\n`
      : `::highlight(k-${k}) { color: ${H[k]}; background-color: ${rgba(H[k], TINT[t])};${isMono() ? ` text-decoration: underline ${MONO_LINE[k]};` : ''} }\n`;
  }
  for (const p of POS_NAMES) css += `::highlight(pos-${p}) { color: ${H[p]}; text-shadow: ${bold}; }\n`;
  css += `::highlight(md-h) { text-shadow: ${bold}; }\n`;
  css += `::highlight(md-mark) { color: ${H.orange}; }\n`;
  css += `::highlight(md-comment) { color: ${H.dim}; }\n`;
  css += `::highlight(md-done) { color: ${H.dim}; text-decoration: line-through; }\n`;
  css += `::highlight(md-link) { color: ${H.orange}; text-decoration: underline; }\n`;
  css += `::highlight(wave) { color: ${H.orange}; text-shadow: ${bold}; }\n`;
  css += `::highlight(find) { background-color: ${rgba(signal, 0.3)}; }\n`;
  css += `::highlight(find-cur) { background-color: ${signal}; color: ${H.onSignal || '#000'}; }\n`;
  css += `::highlight(hide) { color: transparent; background-color: transparent; }\n`;
  document.getElementById('hl-style').textContent = css;
  document.body.classList.toggle('nomotion', !set().motion);
  root.setProperty('--ed-size', set().size + 'px');
  root.setProperty('--ed-font', { sans: 'var(--sans)', serif: 'var(--serif)' }[set().font] || 'var(--mono)');
  root.setProperty('--measure', set().measure + 'ch');
  emit('theme');
}
dark.addEventListener('change', () => { if (S.lib && set().theme === 'auto') applyTheme(); });
