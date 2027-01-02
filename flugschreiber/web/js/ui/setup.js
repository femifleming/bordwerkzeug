// Setup: three columns of rows, like Luftlinie's last page. Click a switch to flip it, click a choice to step it
// (right-click steps back), click a number or an address to type a new one.
import { PLANETS } from '../core/sky.js';
import { S, SCHEMES, schemeName, on, emit, set, saveLib, saveUi, applyTheme, call, liveNotes, log } from './state.js';
import { el, $, clear, row, toast, fmtWhen } from './fx.js';
import { todayIso } from '../core/model.js';
import { panel } from './dialogs.js';
import { exportAll } from './shell.js';
import { backupNow, openRestore, listBackups } from './backup.js';
import { setupRows } from './gcal.js';
import { brain, macHasOne, noAnswer } from './brain.js';

let modelStatus = '';
let models = [];
let backups = null;       // what backup.list answered; null = not asked yet
let allowed = '';         // what the Mac says about notifications: granted, denied, unknown

export function init() {
  on('page', (p) => { if (p === 'setup') { render(); refresh(); } });
  on('backups', () => refresh());
  // the app stays open for days: the second folder gets each day's backup all the same
  setInterval(() => mirrorDaily(), 3600 * 1000);
  on('settings', () => { if (S.ui.page === 'setup') render(); });
  on('badtheme', () => toast('that is not a colour theme'));
  on('cal', () => { if (S.ui.page === 'setup' && !$('#page-setup input.edit')) render(); });
}

export function change(key, value) {
  set()[key] = value;
  saveLib();
  if (key === 'theme' || key === 'scheme') BordThemes.choose('');   // an own look again, in the whole suite
  if (['theme', 'scheme', 'font', 'size', 'measure', 'motion'].includes(key)) applyTheme();
  emit('settings', key);
}

// how many backups there are and whether reminders may show: asked when the page opens
async function refresh() {
  try { backups = await listBackups(); } catch (e) { backups = null; }
  try { allowed = (await call('remind.state')).permission || ''; } catch (e) { allowed = ''; }
  if (S.ui.page === 'setup' && !$('#page-setup input.edit')) render();
}

// each day's backup also goes into the second folder, once a day. That folder may be on a drive that is not there:
// then it says so once and tries again later.
let mirrorTold = '';
export async function mirrorDaily({ force = false } = {}) {
  const dir = set().mirrorDir;
  const day = todayIso();
  if (!dir || (!force && S.ui.mirrored === day + ' ' + dir)) return null;
  let r;
  try { r = await call('backup.mirror', { dir }); } catch (e) { r = { ok: false, error: String(e) }; }
  if (r && r.ok) { S.ui.mirrored = day + ' ' + dir; S.ui.mirroredAt = Date.now(); saveUi(); mirrorTold = ''; }
  else { log('mirror', (r && r.error) || ''); if (force || mirrorTold !== day) { mirrorTold = day; toast('the second backup folder cannot be reached' + (r && r.error ? ': ' + String(r.error).slice(0, 80) : '')); } }
  if (S.ui.page === 'setup' && !$('#page-setup input.edit')) render();
  return r;
}
async function pickMirror() {
  let r = {};
  try { r = await call('sys.pickFolder'); } catch (e) { r = {}; }
  if (!r || !r.path) return;
  change('mirrorDir', r.path);
  const m = await mirrorDaily({ force: true });
  if (m && m.ok) toast('today\u2019s backup is there too now');
}

// the four colours of every scheme, read from the stylesheet itself: each is put on the page for a moment, without
// motion and before anything is painted, and the present one comes back
function swatches() {
  const b = document.body, was = b.dataset.scheme, still = b.classList.contains('nomotion'), worn = b.style.cssText;
  b.classList.add('nomotion');
  b.style.cssText = '';                                      // a shared theme would cover them
  const out = {};
  for (const s of SCHEMES) {
    b.dataset.scheme = s.id;
    const cs = getComputedStyle(b);
    out[s.id] = ['--a', '--c', '--ink', '--orange'].map((v) => cs.getPropertyValue(v).trim());
  }
  if (was === undefined) delete b.dataset.scheme; else b.dataset.scheme = was;
  b.style.cssText = worn;
  void getComputedStyle(b).color;
  if (!still) b.classList.remove('nomotion');
  return out;
}
function coloursRow() {
  const now = schemeName(), cols = swatches();
  const host = el('div.schemes', { role: 'radiogroup', 'aria-label': 'Colours', data: { key: 'scheme' } });
  const pick = (id, focus) => { if (id !== set().scheme || BordThemes.current) change('scheme', id); if (focus) $(`#page-setup .scheme[data-scheme-id="${id}"]`)?.focus(); };
  for (const s of SCHEMES) {
    const on = s.id === now && !BordThemes.current;
    host.append(el('button.scheme' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(on), tabindex: s.id === now ? '0' : '-1', data: { schemeId: s.id }, onclick: () => pick(s.id, true) },
      el('span.sw', { 'aria-hidden': 'true' }, ...cols[s.id].map((c) => el('i', { style: 'background:' + c }))), s.name));
  }
  host.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = SCHEMES.findIndex((s) => s.id === schemeName());
    pick(SCHEMES[(i + d + SCHEMES.length) % SCHEMES.length].id, true);
  });
  return host;
}
// one theme for every app of the suite: a bundled one, or a theme file of the Hundred Rabbits kind
function sharedRow() {
  const pick = el('select.edit', { id: 'shared-theme', 'aria-label': 'Theme for all Bordwerkzeug apps', onchange: () => { if (pick.value !== 'your own') BordThemes.choose(pick.value); } });
  pick.innerHTML = BordThemes.options("Flugschreiber's own");
  return el('div.row', { title: 'the other Bordwerkzeug apps wear it too; a theme file can also be dropped on the window' }, el('span.l', { text: 'Theme for all apps' }), pick);
}
function themeFile() {
  const inp = el('input', { type: 'file', accept: '.svg,.json', onchange: () => { if (inp.files[0]) BordThemes.read(inp.files[0]); } });
  inp.click();
}

const LANGS = ['auto', 'en', 'en_GB', 'nl', 'de', 'fr', 'es', 'it', 'pt_BR', 'sv', 'da'];

function render() {
  const page = clear($('#page-setup'));
  const o = set();
  const col = (title) => { const c = el('div.col', {}, el('div.head', { text: title })); page.append(c); return c; };
  const toggle = (c, label, key, title) => c.append(row(label, o[key] ? 'on' : 'off', () => change(key, !o[key]), { data: { key }, title }));
  const choice = (c, label, key, list, title) => {
    const step = (back) => change(key, list[(list.indexOf(o[key]) + (back ? list.length - 1 : 1) + list.length) % list.length]);
    c.append(row(label, String(o[key]), () => step(false), { data: { key }, title, oncontext: () => step(true) }));
  };
  const typed = (c, label, key, { suffix = '', parse = (v) => v, title } = {}) => {
    const r = row(label, (Array.isArray(o[key]) ? o[key].join(', ') : o[key]) + suffix, () => {
      const v = r.querySelector('.v');
      if (!v) return;
      const inp = el('input.edit', { type: 'text', spellcheck: 'false' });
      inp.value = Array.isArray(o[key]) ? o[key].join(', ') : String(o[key]);
      v.replaceWith(inp); inp.focus(); inp.select();
      let done = false;
      const fin = (ok) => { if (done) return; done = true; const p = ok ? parse(inp.value.trim()) : null; if (p !== null && p !== undefined && p !== '') change(key, p); else render(); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); e.stopPropagation(); });
      inp.addEventListener('blur', () => fin(true));
      inp.addEventListener('click', (e) => e.stopPropagation());
    }, { data: { key }, title });
    c.append(r);
  };
  const num = (min, max) => (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null; };

  const look = col('Look');
  look.append(el('div.schemes-l', { text: 'Colours' }), coloursRow());
  look.append(sharedRow(), row('Theme from a file', 'open', themeFile));
  choice(look, 'Light or dark', 'theme', ['dark', 'light', 'auto'], 'auto follows the Mac');
  choice(look, 'Writing type', 'font', ['mono', 'sans', 'serif']);
  typed(look, 'Type size', 'size', { suffix: ' px', parse: num(11, 28) });
  typed(look, 'Line length', 'measure', { suffix: ' characters', parse: num(40, 120) });
  toggle(look, 'Motion', 'motion', 'the flaps, the wave, the flying pills');
  look.append(el('div.head', { text: 'Writing' }));
  toggle(look, 'Finish words', 'autocomplete', 'offers the rest of a word as you type; tab takes it');
  typed(look, 'Keep a version every', 'autoVersion', { suffix: ' min', parse: num(0, 240), title: '0 = only when you start editing and when you press cmd-S' });
  look.append(el('div.head', { text: 'Reminders' }));
  toggle(look, 'Before deadlines and events', 'reminders', 'notifications from the Mac, also when this window is closed');
  typed(look, 'Days before a deadline', 'remindDays', { title: 'one or more numbers; 0 is the day itself', parse: (v) => { const l = [...new Set((v.match(/\d+/g) || []).map(Number).filter((n) => n <= 365))].sort((a, b) => b - a); return l.length ? l : null; } });
  typed(look, 'At', 'remindHour', { suffix: ':00', parse: (v) => num(0, 23)(v) });
  toggle(look, 'Retrogrades in the planner', 'sky', 'the days a planet turns, and a page of the sky');
  if (o.sky !== false) typed(look, 'Which planets', 'skyPlanets', { title: 'names, or all', parse: (v) => { const l = /\ball\b/i.test(v) ? PLANETS : PLANETS.filter((p) => v.toLowerCase().includes(p)); return l.length ? [...l] : null; } });
  if (o.reminders && allowed === 'denied') look.append(el('div.hint', { id: 'su-denied', text: 'The Mac does not let this app show notifications. System Settings, Notifications, Flugschreiber turns them on.' }));

  setupRows(look);

  const chk = col('Checking');
  toggle(chk, 'While typing', 'live', 'off = only when you press cmd-;');
  toggle(chk, 'Spelling', 'spelling');
  typed(chk, 'Correct spelling after', 'correctAfter', { suffix: o.correctAfter ? ' seconds' : ' = never', parse: num(0, 600), title: 'puts right a misspelt word you just typed, this long after you typed it. only spelling, never names or wording; each one is listed in inspector > marks. works with While typing on' });
  toggle(chk, 'Grammar', 'grammar');
  toggle(chk, 'Punctuation and spaces', 'punctuation');
  toggle(chk, 'Style', 'style', 'hedges, filler, passive voice, the same opener three times');
  toggle(chk, 'Worn phrases', 'jargon', 'the phrases every application uses');
  toggle(chk, 'Repeated words', 'repeat', 'the same word three times within fifty');
  typed(chk, 'Long sentence from', 'long', { suffix: ' words', parse: num(0, 200), title: '0 = never mark long sentences' });
  const langs = LANGS.filter((l) => l === 'auto' || (S.info.languages || []).includes(l));
  choice(chk, 'Language', 'language', langs, 'auto recognises the language of each note');
  chk.append(row('Your dictionary', `${S.lib.dictionary.length} ${S.lib.dictionary.length === 1 ? 'word' : 'words'}`, dictionary, { id: 'su-dict' }));

  const as = col('Assist');
  as.append(row('Who answers', brain().mac ? 'this Mac\'s own model' : 'a server', () => change('brain', o.brain === 'server' ? 'mac' : 'server'), { data: { key: 'brain' }, title: macHasOne() ? 'the Mac\'s own model runs here and sends nothing anywhere' : 'the Mac\'s own model: ' + (S.info.apple || 'not there') }));
  if (!brain().mac) typed(as, 'Address', 'endpoint', { title: 'an OpenAI-style server; LM Studio listens at http://localhost:1234/v1' });
  if (!brain().mac) as.append(row('Model', o.model || 'whichever is loaded', () => { if (models.length) change('model', models[(models.indexOf(o.model) + 1) % models.length]); else testAssist(); }, { data: { key: 'model' }, oncontext: () => change('model', '') }));
  as.append(row('Test the connection', modelStatus || 'not tried', testAssist, { id: 'su-test' }));
  as.append(el('div.head', { text: 'Organiser' }));
  toggle(as, 'Sort changed notes', 'autosort', 'a note that changed is read again by itself; nothing is moved');
  toggle(as, 'Ask the model when unsure', 'autosortModel', 'only a model that runs on this computer is asked by itself');
  toggle(as, 'Look names up', 'lookup', 'the names in short notes are looked up in Wikidata when you press the button for it');
  as.append(el('div.head', { text: 'Your data' }));
  as.append(row('Notes', String(liveNotes().length)));
  as.append(row('Applications', String(S.lib.notebooks.filter((n) => n.kind === 'application').length)));
  const last = backups && backups.length ? Math.max(...backups.map((b) => Number(b.at) || 0)) : 0;
  as.append(row('Backups', backups ? `${backups.length}${last ? ', last ' + fmtWhen(last) : ''}` : String(S.info.backups), () => openRestore(), { id: 'su-backups', title: 'one a day by itself, and one each time you ask' }));
  as.append(row('Back up now', '', () => backupNow(), { id: 'su-backup' }));
  as.append(row('Restore', 'from a backup or a file', () => openRestore(), { id: 'su-restore' }));
  as.append(row('Second backup folder', o.mirrorDir ? o.mirrorDir.replace(/^\/Users\/[^/]+/, '~').slice(-30) : 'none', () => pickMirror(), { id: 'su-mirror', data: { key: 'mirrorDir' }, title: o.mirrorDir ? o.mirrorDir + '\nclick picks another, right-click stops it' : 'a folder on another drive or in a synced folder gets a copy of each day\u2019s backup', oncontext: () => change('mirrorDir', '') }));
  if (o.mirrorDir) as.append(row('Last copy there', S.ui.mirroredAt ? fmtWhen(S.ui.mirroredAt) : 'not yet', () => mirrorDaily({ force: true }), { id: 'su-mirror-last' }));
  as.append(row('Show the folder', S.info.dataDir.replace(/^\/Users\/[^/]+/, '~').slice(-34), () => call('sys.reveal'), { id: 'su-reveal' }));
  as.append(row('Export everything', 'as text files', () => exportAll(), { id: 'su-export' }));
  as.append(row('Version', S.info.version));
}

export async function testAssist() {
  modelStatus = 'asking…';
  if (S.ui.page === 'setup') render();
  let r = {};
  try { r = await call('assist.models', { endpoint: brain().endpoint }); } catch (e) { r = { error: String(e) }; }
  models = r.models || [];
  modelStatus = r.error ? 'no answer' : `${models.length} ${models.length === 1 ? 'model' : 'models'}`;
  if (r.error) toast(noAnswer());
  if (S.ui.page === 'setup') render();
  return r;
}

function dictionary() {
  panel('Your dictionary', (body, close, dialog) => {
    const draw = () => {
      clear(body);
      if (!S.lib.dictionary.length) body.append(el('div.hint', { text: 'Words you teach the app (“learn this word”) are kept here.', style: 'padding-left:12px' }));
      for (const w of S.lib.dictionary) body.append(row(w, 'remove', () => { S.lib.dictionary = S.lib.dictionary.filter((x) => x !== w); saveLib(); emit('settings', 'dictionary'); draw(); }));
    };
    draw();
    dialog.append(el('div.btns', {}, el('button.btn.main', { text: 'done', onclick: () => close(true) })));
  });
}
