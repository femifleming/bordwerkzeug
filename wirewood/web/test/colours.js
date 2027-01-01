// Can everything be read, in every set of colours? Opens pages and lesson steps, puts each of the ten looks and the
// bundled shared themes on them and measures the contrast of every piece of text against the ground it stands on.
//   Wirewood --selftest colours            the shared pages, and the first lesson of every module
//   Wirewood --selftest colours:orca       every step of one module
import { SCHEMES } from '../core/look.js';

const chan = c => {
  let m = /^rgba?\(([^)]+)\)/.exec(c); if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }
  m = /^color\(srgb ([^)]+)\)/.exec(c); if (m) { const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; }
  return null;
};
const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function ground(el) {
  const layers = [];
  for (let e = el; e; e = e.parentElement) {
    const cs = getComputedStyle(e), c = chan(cs.backgroundColor);
    if (cs.backgroundImage !== 'none' && e !== el) return null;                    // a picture or a gradient: not ours to judge
    if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
  }
  let g = [0, 0, 0]; for (const l of layers.reverse()) g = over(l, g);
  return g;
}
const nameOf = el => { const own = e => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : e.className && e.className.baseVal ? '.' + e.className.baseVal.trim().split(/\s+/).join('.') : ''); return (el.parentElement ? own(el.parentElement) + ' > ' : '') + own(el); };

/** every piece of text that shows, with what it stands on: [name, ratio, words, in a device] */
export function measure(root = document.body) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), seen = new Set(), out = [];
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement, words = walk.currentNode.data.trim();
    if (!words || !el || seen.has(el) || el.closest('script, style, option, .ed-text, svg:not(.fig-plot)')) continue; seen.add(el);
    if (!el.getClientRects().length) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue;
    let see = 1; for (let e = el; e; e = e.parentElement) see *= +getComputedStyle(e).opacity;
    if (see < 0.99) continue;                                                      // faded on purpose: switched off
    const ink = chan(el.closest('svg') ? cs.fill : cs.color), g = ground(el.closest('svg') ? el.closest('svg').parentElement : el);
    if (!ink || !g || !ink[3] || el.closest(':disabled')) continue;
    out.push([nameOf(el), contrast(over(ink, g), g), words.slice(0, 24), !!el.closest('[data-device]')]);
  }
  return out;
}

export async function run({ only, tracks, log, go, lessonView, stop }) {
  const worst = new Map(), B = globalThis.BordThemes; let texts = 0;
  const wear = (scheme, theme) => { for (const el of [document.body, ...document.querySelectorAll('[data-device]')]) { el.dataset.scheme = scheme; el.dataset.theme = el.dataset.device ? 'dark' : theme; } };
  const all = where => {
    const looks = [...SCHEMES.flatMap(s => ['dark', 'light'].map(t => [s.id + ' ' + t, () => wear(s.id, t)])), ...B.names.map(n => [n, () => B.got(B.svg(B.bundled(n)))])];
    for (const [set, put] of looks) {
      put();
      for (const [name, r, words, device] of measure()) {
        texts++; if (r >= (device ? 3 : 4.5)) continue;
        const k = (device ? 'device ' : '') + name, had = worst.get(k);
        if (!had || r < had.r) worst.set(k, { r, words, where, device, sets: (had ? had.sets : new Set()).add(set) }); else had.sets.add(set);
      }
    }
    B.got('');
  };
  const breathe = () => new Promise(r => setTimeout(r, 15));
  if (!only) for (const p of ['#/', '#/today', '#/files', '#/colours', ...tracks.map(t => '#/track/' + t.id)]) { go(p); await breathe(); all(p); }
  for (const t of tracks) {
    if (only && t.id !== only) continue;
    for (const l of only ? t.lessons : t.lessons.slice(0, 1)) {
      const v = lessonView(t, l);
      for (let i = 0; i < l.steps.length; i++) {
        try { v.show(i); } catch (e) { continue; }
        await breathe();
        document.querySelectorAll('.helpers .btn').forEach(b => { if (b.textContent === 'a hint') b.click(); });
        document.querySelectorAll('.quiz .opt').forEach((b, k) => k < 2 && b.click());
        const c = document.querySelector('.console'); if (c) { c.textContent = 'words'; c.className = 'console ' + ['bad', 'good', 'busy'][i % 3]; }
        all(`${t.id}/${l.id} step ${i + 1}`);
      }
      stop();
    }
  }
  wear('flight', 'dark');
  for (const [name, w] of [...worst].sort((a, b) => a[1].r - b[1].r)) log(false, `colours: ${w.r.toFixed(2)} ${name} "${w.words}" at ${w.where} in ${w.sets.size === 10 + B.names.length ? 'every set' : [...w.sets].join(', ')}`);
  if (!worst.size) log(true, `colours: ${texts} pieces of text can be read, in all ten looks and ${B.names.length} shared themes`);
}
