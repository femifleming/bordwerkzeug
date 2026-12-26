// The colours: which set (flight, ink, sand, cobalt, signal) and dark, light or auto. The values are in css/themes.css;
// this only writes the two attributes they hang on, and remembers the choice in the progress file.
//
// A module's own device (an emulator, a synth, a circuit) was drawn for a dark ground, so it stays dark, in the same set.
// A bench made only of variables and figures can say  page: true  in what it returns, and then follows the page.
import { h, progress } from './ww.js';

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
  return { scheme, theme, shown: theme === 'auto' ? (night.matches ? 'dark' : 'light') : theme };
}
export function applyLook() {
  const l = look();
  for (const el of [document.body, ...document.querySelectorAll('[data-device]')]) {
    el.dataset.scheme = l.scheme; el.dataset.theme = el.dataset.device ? 'dark' : l.shown;
  }
  for (const f of changed) f(l);
  return l;
}
/** a bench's box: a device keeps its dark ground, a page bench has none of its own */
export function groundOf(el, page) {
  if (page) { delete el.dataset.device; delete el.dataset.scheme; delete el.dataset.theme; return; }
  el.dataset.device = 'dark'; el.dataset.scheme = look().scheme; el.dataset.theme = 'dark';
}
const changed = new Set();
export function setLook(part) {
  const { scheme, theme } = look();
  progress.data.look = { scheme, theme, ...part };
  if (asked().has('scheme') || asked().has('theme')) history.replaceState(null, '', location.hash.split('?')[0]);
  progress.save();
  return applyLook();
}
export const flipLook = () => setLook({ theme: look().shown === 'dark' ? 'light' : 'dark' });
if (night.addEventListener) night.addEventListener('change', () => { if (look().theme === 'auto') applyLook(); });

/** the page: a row for each set with its own colours, dark / light / auto, and a sample of a lesson */
export function lookPage(main, { figure, paint }) {
  main.dataset.view = 'look';
  const sets = h('div', { class: 'look-sets', role: 'radiogroup', 'aria-label': 'colours' }), modes = h('div', { class: 'look-modes', role: 'radiogroup', 'aria-label': 'dark or light' });
  const draw = l => {
    if (!sets.isConnected && sets.childNodes.length) { changed.delete(draw); return; }
    const had = sets.contains(document.activeElement);
    sets.replaceChildren(...SCHEMES.map(s => h('button', { class: 'look-set' + (s.id === l.scheme ? ' on' : ''), role: 'radio', 'aria-checked': String(s.id === l.scheme), tabindex: s.id === l.scheme ? 0 : -1, 'data-set': s.id, onclick: () => setLook({ scheme: s.id }) },
      ...['dark', 'light'].map(t => h('span', { class: 'look-sw', 'data-scheme': s.id, 'data-theme': t, 'aria-hidden': 'true' }, ['a', 'b', 'c', 'ink', 'orange'].map(k => h('i', { class: 'sw-' + k })))),
      h('b', {}, s.id), h('small', {}, s.note))));
    modes.replaceChildren(...THEMES.map(t => h('button', { class: 'btn ghost' + (t === l.theme ? ' on' : ''), role: 'radio', 'aria-checked': String(t === l.theme), 'data-mode': t, onclick: () => setLook({ theme: t }) }, t)));
    if (had) sets.querySelector('.on').focus();
  };
  sets.addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const i = SCHEMES.findIndex(s => s.id === look().scheme); setLook({ scheme: SCHEMES[(i + d + SCHEMES.length) % SCHEMES.length].id });
  });
  const code = '# a sine wave, one number at a time\nimport math\n\ndef sine(freq, rate=48000):\n    for n in range(rate):\n        yield math.sin(2 * math.pi * freq * n / rate)\n\nprint("first:", next(sine(220)))';
  const fig = h('div', {});
  main.replaceChildren(h('div', { class: 'look-page' },
    h('div', { class: 'look-side' }, h('h1', {}, 'colours'), h('p', {}, 'Five sets, each dark and light. Auto follows the computer. A module\'s own device (an emulator, a synth) keeps a dark screen in every set.'),
      sets, modes, h('p', { class: 'look-key' }, h('kbd', {}, navigator.platform.startsWith('Mac') ? '⇧⌘D' : 'ctrl shift D'), ' turns dark to light and back, anywhere')),
    h('div', { class: 'look-sample' }, h('div', { class: 'panel-title' }, 'a sample'), h('pre', { class: 'look-code', html: paint(code, 'python') }), fig,
      h('div', { class: 'task' }, h('b', {}, 'your turn '), h('span', {}, 'Press ', h('code', {}, 'run'), ', then change one thing.')), h('div', { class: 'look-marks' }, h('span', { class: 'm-good' }, 'right'), h('span', { class: 'm-bad' }, 'not yet'), h('span', { class: 'm-look' }, 'look here'), h('span', { class: 'm-dim' }, 'a side note')))));
  const xs = Array.from({ length: 60 }, (_, i) => i / 10);
  const f = figure(fig, { kind: 'plot', title: 'two waves and their sum', series: [{ name: 'one', x: xs, y: xs.map(Math.sin) }, { name: 'two', x: xs, y: xs.map(x => Math.sin(2 * x) / 2) }, { name: 'sum', x: xs, y: xs.map(x => Math.sin(x) + Math.sin(2 * x) / 2) }] });
  changed.add(draw); draw(look());
  return { stop() { changed.delete(draw); f && f.stop && f.stop(); } };
}
