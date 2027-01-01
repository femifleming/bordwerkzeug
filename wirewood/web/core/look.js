// The colours: which set (flight, ink, sand, cobalt, signal) and dark, light or auto. The values are in css/themes.css;
// this only writes the two attributes they hang on, and remembers the choice in the progress file.
//
// A module's own device (an emulator, a synth, a circuit) was drawn for a dark ground, so it stays dark, in the same set.
// A bench made only of variables and figures can say  page: true  in what it returns, and then follows the page.
//
// Over all of that lies the theme the Bordwerkzeug apps share (themes.js, kit/themes/THEMES.md) while one is chosen: the
// same variables, set on the same elements. Choosing a set or dark / light here puts it away again, in every app.
import { h, progress, api, toast } from './ww.js';
import './themes.js';

const B = globalThis.BordThemes;

export const SCHEMES = [
  { id: 'flight', note: 'warm greys and orange' }, { id: 'ink', note: 'black, white and hairlines' }, { id: 'sand', note: 'beige with a strong orange' },
  { id: 'cobalt', note: 'deep blue with yellow' }, { id: 'signal', note: 'near-black with red' }];
export const THEMES = ['dark', 'light', 'auto'];

const night = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : { matches: true };
let early = {};                          // the copy in the page's own storage, so a light set doesn't start with a dark flash
try { early = JSON.parse(localStorage.getItem('wirewood') || '{}').look || {}; } catch (e) {}
const asked = () => new URLSearchParams(location.hash.split('?')[1] || '');      // a photograph can ask: #/?scheme=sand&theme=light
export function look() {
  const kept = globalThis.WIREWOOD_TEST ? {} : progress.data.look || early, q = asked();
  const scheme = [q.get('scheme'), kept.scheme].find(x => SCHEMES.some(s => s.id === x)) || 'flight';
  const theme = [q.get('theme'), kept.theme].find(x => THEMES.includes(x)) || 'dark';
  return { scheme, theme, shown: B.current ? (B.roles(B.current).dark ? 'dark' : 'light') : theme === 'auto' ? (night.matches ? 'dark' : 'light') : theme };
}
const themeVars = (s, device) => {
  const r = B.roles(s, device), ink = { text: r.ink, 'head-ink': r.ink, 't-n': r.ink, 't-v': r.ink }, soft = { dim: r.soft, faint: r.soft, 't-s': r.soft, 't-m': r.soft }, lit = { signal: r.signal, 'head-signal': r.signal, blue: r.signal, 't-k': r.signal, 't-f': r.signal };
  const fields = [r.a, r.b, r.c], clear = (x, grounds) => grounds.every(g => B.contrast(x, g) >= 4.5);
  const over = (colour, t) => [t, t / 2, t / 4].find(k => fields.every(f => clear(r.ink, [B.mix(f, colour, k)])));      // how much of a colour can lie under the type
  const veil = over(r.ink, 0.07), sel = over(r.accent, 0.35);
  // the lines of one figure must differ: these hues are the house's own (like good and bad), a dark and a light one of each
  const hue = (...xs) => xs.find(x => clear(x, fields)) || r.ink;
  const fig = { 'fig-1': r.signal === r.ink ? r.soft : r.ink, 'fig-2': hue('#8fc7e8', '#0f4a78'), 'fig-4': hue('#c3b3f6', '#5230a8'), 'fig-5': hue('#ef9a7b', '#8f2a10'), 'fig-6': hue('#e0a3cd', '#8a1f63') };
  return { 'field-a': r.a, 'field-b': r.b, 'field-c': r.c, head: r.c, 'head-dim': r.soft, 'head-hover': B.tint(r.c, r.ink, [r.ink], 0.16), ghost: r.dim, num: r.ink, bowl: 'transparent', rule: B.alpha(r.ink, r.dark ? 0.13 : 0.16),
    veil: veil ? B.alpha(r.ink, veil) : B.alpha(r.dark ? '#000000' : '#ffffff', 0.2), sel: B.alpha(r.accent, sel || 0), ...fig,
    orange: r.accent, 'on-orange': r.onAccent, bad: r.bad, 'on-bad': B.on(s, r.bad), good: r.good, ...ink, ...soft, ...lit };
};
const VARS = Object.keys(themeVars(B.bundled('orca')));
/** the shared theme on the page or on a device, or none of it */
function dress(el) {
  const v = B.current && themeVars(B.current, !!el.dataset.device);
  for (const k of VARS) if (v) el.style.setProperty('--' + k, v[k]); else el.style.removeProperty('--' + k);
}
export function applyLook() {
  const l = look();
  for (const el of [document.body, ...document.querySelectorAll('[data-device]')]) {
    el.dataset.scheme = l.scheme; el.dataset.theme = el.dataset.device ? 'dark' : l.shown; dress(el);
  }
  for (const f of changed) f(l);
  return l;
}
/** a bench's box: a device keeps its dark ground, a page bench has none of its own */
export function groundOf(el, page) {
  if (page) { for (const k of VARS) el.style.removeProperty('--' + k); delete el.dataset.device; delete el.dataset.scheme; delete el.dataset.theme; return; }
  el.dataset.device = 'dark'; el.dataset.scheme = look().scheme; el.dataset.theme = 'dark'; dress(el);
}
const changed = new Set();
export function setLook(part) {
  const { scheme, theme } = look();
  progress.data.look = { scheme, theme, ...part };
  if (asked().has('scheme') || asked().has('theme')) history.replaceState(null, '', location.hash.split('?')[0]);
  progress.save();
  B.choose('');
  return applyLook();
}
export const flipLook = () => B.current ? toast('a shared theme is on: it has no dark or light of its own') : setLook({ theme: look().shown === 'dark' ? 'light' : 'dark' });
if (typeof document !== 'undefined') B.start({
  text: globalThis.WIREWOOD_THEME || '', change: applyLook, bad: () => toast('that is not a theme file'),
  save: async text => { const r = await api('theme.save', { text }); if (!r.ok) toast('the theme could not be saved'); },
});
if (night.addEventListener) night.addEventListener('change', () => { if (look().theme === 'auto') applyLook(); });

/** the page: a row for each set with its own colours, dark / light / auto, and a sample of a lesson */
export function lookPage(main, { figure, paint }) {
  main.dataset.view = 'look';
  const sets = h('div', { class: 'look-sets', role: 'radiogroup', 'aria-label': 'colours' }), modes = h('div', { class: 'look-modes', role: 'radiogroup', 'aria-label': 'dark or light' });
  const shared = h('select', { id: 'shared-theme', onchange: () => { if (shared.value !== 'your own') B.choose(shared.value); } });
  const file = h('input', { type: 'file', accept: '.svg', hidden: true, onchange: () => { if (file.files[0]) B.read(file.files[0]); file.value = ''; } });
  const draw = l => {
    if (!sets.isConnected && sets.childNodes.length) { changed.delete(draw); return; }
    const had = sets.contains(document.activeElement), on = x => !B.current && x;
    shared.innerHTML = B.options("wirewood's own");
    sets.replaceChildren(...SCHEMES.map(s => h('button', { class: 'look-set' + (on(s.id === l.scheme) ? ' on' : ''), role: 'radio', 'aria-checked': String(on(s.id === l.scheme)), tabindex: s.id === l.scheme ? 0 : -1, 'data-set': s.id, onclick: () => setLook({ scheme: s.id }) },
      ...['dark', 'light'].map(t => h('span', { class: 'look-sw', 'data-scheme': s.id, 'data-theme': t, 'aria-hidden': 'true' }, ['a', 'b', 'c', 'ink', 'orange'].map(k => h('i', { class: 'sw-' + k })))),
      h('b', {}, s.id), h('small', {}, s.note))));
    modes.replaceChildren(...THEMES.map(t => h('button', { class: 'btn ghost' + (on(t === l.theme) ? ' on' : ''), role: 'radio', 'aria-checked': String(on(t === l.theme)), 'data-mode': t, onclick: () => setLook({ theme: t }) }, t)));
    if (had) sets.querySelector('[tabindex="0"]').focus();
  };
  sets.addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const i = SCHEMES.findIndex(s => s.id === look().scheme); setLook({ scheme: SCHEMES[(i + d + SCHEMES.length) % SCHEMES.length].id });
  });
  const code = '# a sine wave, one number at a time\nimport math\n\ndef sine(freq, rate=48000):\n    for n in range(rate):\n        yield math.sin(2 * math.pi * freq * n / rate)\n\nprint("first:", next(sine(220)))';
  const fig = h('div', {});
  main.replaceChildren(h('div', { class: 'look-page' },
    h('div', { class: 'look-side' }, h('h1', {}, 'colours'), h('p', {}, 'Five sets, each dark and light. Auto follows the computer. A module\'s own device (an emulator, a synth) keeps a dark screen in every set.'),
      sets, modes, h('p', { class: 'look-shared' }, h('label', { for: 'shared-theme' }, 'one theme for all bordwerkzeug apps '), shared, ' ', h('button', { class: 'btn ghost', onclick: () => file.click() }, 'open a file'), file),
      h('p', { class: 'look-key' }, h('kbd', {}, navigator.platform.startsWith('Mac') ? '⇧⌘D' : 'ctrl shift D'), ' turns dark to light and back, anywhere')),
    h('div', { class: 'look-sample' }, h('div', { class: 'panel-title' }, 'a sample'), h('pre', { class: 'look-code', html: paint(code, 'python') }), fig,
      h('div', { class: 'task' }, h('b', {}, 'your turn '), h('span', {}, 'Press ', h('code', {}, 'run'), ', then change one thing.')), h('div', { class: 'look-marks' }, h('span', { class: 'm-good' }, 'right'), h('span', { class: 'm-bad' }, 'not yet'), h('span', { class: 'm-look' }, 'look here'), h('span', { class: 'm-dim' }, 'a side note')))));
  const xs = Array.from({ length: 60 }, (_, i) => i / 10);
  const f = figure(fig, { kind: 'plot', title: 'two waves and their sum', series: [{ name: 'one', x: xs, y: xs.map(Math.sin) }, { name: 'two', x: xs, y: xs.map(x => Math.sin(2 * x) / 2) }, { name: 'sum', x: xs, y: xs.map(x => Math.sin(x) + Math.sin(2 * x) / 2) }] });
  changed.add(draw); draw(look());
  return { stop() { changed.delete(draw); f && f.stop && f.stop(); } };
}
