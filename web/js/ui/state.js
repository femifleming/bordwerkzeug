// The one place that holds what the app knows while it runs, talks to the Mac shell, and writes things down.
// Saving is automatic: a change is on disk a fraction of a second later, and again when the app quits.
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
  if (data.library && Array.isArray(data.library.notebooks)) S.lib = data.library;
  else { S.lib = newLibrary(); fresh = true; }
  S.lib.settings = { ...DEFAULT_SETTINGS, ...(S.lib.settings || {}) };
  S.lib.dictionary ||= [];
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
export function saveLib() {
  clearTimeout(pending.lib);
  pending.lib = setTimeout(() => { pending.lib = null; call('store.saveLibrary', { library: S.lib }).then(stamp); }, 250);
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
  clearTimeout(pending.lib); pending.lib = null; jobs.push(call('store.saveLibrary', { library: S.lib }));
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

// ---- colours: the three fields come from CSS, the proofreading hues are set here so that the highlight rules
// (which cannot read CSS variables everywhere) and the pills use the same numbers ----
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
export const themeName = () => (set().theme === 'auto' ? (dark.matches ? 'dark' : 'light') : set().theme === 'light' ? 'light' : 'dark');
export const hue = (name) => HUES[themeName()][name] || HUES[themeName()].other;

export function applyTheme() {
  const t = themeName(), H = HUES[t];
  document.body.dataset.theme = t;
  const root = document.documentElement.style;
  for (const k of [...KIND_NAMES, ...POS_NAMES]) root.setProperty('--k-' + k, H[k]);
  const bold = '0.42px 0 0 currentColor, -0.42px 0 0 currentColor';
  let css = '';
  for (const k of KIND_NAMES) {
    css += k === 'long'
      ? `::highlight(k-long) { background-color: ${rgba(H.long, t === 'dark' ? 0.16 : 0.2)}; }\n`
      : `::highlight(k-${k}) { color: ${H[k]}; background-color: ${rgba(H[k], t === 'dark' ? 0.24 : 0.18)}; }\n`;
  }
  for (const p of POS_NAMES) css += `::highlight(pos-${p}) { color: ${H[p]}; text-shadow: ${bold}; }\n`;
  css += `::highlight(md-h) { text-shadow: ${bold}; }\n`;
  css += `::highlight(md-mark) { color: ${H.orange}; }\n`;
  css += `::highlight(md-comment) { color: ${H.dim}; }\n`;
  css += `::highlight(md-done) { color: ${H.dim}; text-decoration: line-through; }\n`;
  css += `::highlight(md-link) { color: ${H.orange}; text-decoration: underline; }\n`;
  css += `::highlight(wave) { color: ${HUES.dark.orange}; text-shadow: ${bold}; }\n`;
  css += `::highlight(find) { background-color: ${rgba(HUES.dark.orange, 0.3)}; }\n`;
  css += `::highlight(find-cur) { background-color: ${HUES.dark.orange}; color: #131311; }\n`;
  css += `::highlight(hide) { color: transparent; background-color: transparent; }\n`;
  document.getElementById('hl-style').textContent = css;
  document.body.classList.toggle('nomotion', !set().motion);
  root.setProperty('--ed-size', set().size + 'px');
  root.setProperty('--ed-font', set().font === 'sans' ? 'var(--sans)' : 'var(--mono)');
  root.setProperty('--measure', set().measure + 'ch');
  emit('theme');
}
dark.addEventListener('change', () => { if (S.lib && set().theme === 'auto') applyTheme(); });
