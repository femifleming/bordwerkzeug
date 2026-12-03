// Setup: three columns of rows, like Luftlinie's last page. Click a switch to flip it, click a choice to step it
// (right-click steps back), click a number or an address to type a new one.
import { S, on, emit, set, saveLib, applyTheme, call, liveNotes } from './state.js';
import { el, $, clear, row, toast } from './fx.js';
import { panel } from './dialogs.js';
import { exportAll } from './shell.js';

let modelStatus = '';
let models = [];

export function init() {
  on('page', (p) => { if (p === 'setup') render(); });
  on('settings', () => { if (S.ui.page === 'setup') render(); });
}

export function change(key, value) {
  set()[key] = value;
  saveLib();
  if (['theme', 'font', 'size', 'measure', 'motion'].includes(key)) applyTheme();
  emit('settings', key);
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
    const r = row(label, o[key] + suffix, () => {
      const v = r.querySelector('.v');
      if (!v) return;
      const inp = el('input.edit', { type: 'text', spellcheck: 'false' });
      inp.value = String(o[key]);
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
  choice(look, 'Theme', 'theme', ['dark', 'light', 'auto'], 'auto follows the Mac');
  choice(look, 'Writing type', 'font', ['mono', 'sans']);
  typed(look, 'Type size', 'size', { suffix: ' px', parse: num(11, 28) });
  typed(look, 'Line length', 'measure', { suffix: ' characters', parse: num(40, 120) });
  toggle(look, 'Motion', 'motion', 'the flaps, the wave, the flying pills');
  look.append(el('div.head', { text: 'Writing' }));
  toggle(look, 'Finish words', 'autocomplete', 'offers the rest of a word as you type; tab takes it');
  typed(look, 'Keep a version every', 'autoVersion', { suffix: ' min', parse: num(0, 240), title: '0 = only when you start editing and when you press cmd-S' });

  const chk = col('Checking');
  toggle(chk, 'While typing', 'live', 'off = only when you press cmd-;');
  toggle(chk, 'Spelling', 'spelling');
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
  typed(as, 'Address', 'endpoint', { title: 'an OpenAI-style server; LM Studio listens at http://localhost:1234/v1' });
  as.append(row('Model', o.model || 'whichever is loaded', () => { if (models.length) change('model', models[(models.indexOf(o.model) + 1) % models.length]); else testAssist(); }, { data: { key: 'model' }, oncontext: () => change('model', '') }));
  as.append(row('Test the connection', modelStatus || 'not tried', testAssist, { id: 'su-test' }));
  as.append(el('div.head', { text: 'Your data' }));
  as.append(row('Notes', String(liveNotes().length)));
  as.append(row('Applications', String(S.lib.notebooks.filter((n) => n.kind === 'application').length)));
  as.append(row('Daily backups kept', String(S.info.backups)));
  as.append(row('Show the folder', S.info.dataDir.replace(/^\/Users\/[^/]+/, '~').slice(-34), () => call('sys.reveal'), { id: 'su-reveal' }));
  as.append(row('Export everything', 'as text files', () => exportAll(), { id: 'su-export' }));
  as.append(row('Version', S.info.version));
}

export async function testAssist() {
  modelStatus = 'asking…';
  if (S.ui.page === 'setup') render();
  let r = {};
  try { r = await call('assist.models', { endpoint: set().endpoint }); } catch (e) { r = { error: String(e) }; }
  models = r.models || [];
  modelStatus = r.error ? 'no answer' : `${models.length} ${models.length === 1 ? 'model' : 'models'}`;
  if (r.error) toast('no model is answering at ' + set().endpoint);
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
