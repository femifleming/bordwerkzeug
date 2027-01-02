// Colour schemes: [field a, field b, field c, ink, faint ink, accent, ink on accent, header field, header ink], dark and light.
import './bord-themes.js';
/** the theme shared by all Bordwerkzeug apps (bord-themes.js is a copy of kit/themes/themes.js); while one is chosen it goes over the schemes */
export const B = globalThis.BordThemes;
export const THEMES = {
  flight: [['#252321', '#1a1917', '#0d0d0c', '#e9e5dc', '#8e8982', '#f2a71d', '#131311', '#0d0d0c', '#e9e5dc'], ['#b5aea9', '#d3cec6', '#edeae2', '#131311', '#433f3b', '#f2a71d', '#131311', '#131311', '#e9e5dc']],
  ink: [['#141414', '#0b0b0b', '#000000', '#f4f4f4', '#8a8a8a', '#f2a71d', '#000000', '#000000', '#f4f4f4'], ['#e8e8e8', '#f4f4f4', '#ffffff', '#000000', '#5c5c5c', '#f2a71d', '#000000', '#000000', '#f4f4f4']],
  sand: [['#33291c', '#251d13', '#17120b', '#f0e4cd', '#a89a80', '#ff6b1a', '#17120b', '#17120b', '#f0e4cd'], ['#e4d8bd', '#eee5d0', '#f7f1e3', '#17120b', '#615641', '#ff6b1a', '#17120b', '#17120b', '#f0e4cd']],
  cobalt: [['#14308f', '#0e2575', '#081a59', '#eef1ff', '#aab8ee', '#ffc21a', '#081a59', '#081a59', '#eef1ff'], ['#d3dcf8', '#e2e9fc', '#f1f4ff', '#081a59', '#475a9e', '#ffc21a', '#081a59', '#081a59', '#eef1ff']],
  signal: [['#221c1b', '#181413', '#0d0a0a', '#f1e9e7', '#978c89', '#ff4530', '#0d0a0a', '#0d0a0a', '#f1e9e7'], ['#e0dad8', '#ebe7e5', '#f6f3f2', '#140d0c', '#615653', '#ff4530', '#0d0a0a', '#0d0a0a', '#f1e9e7']],
  corona: [['#14261a', '#0d1b12', '#050d08', '#d9f7df', '#7da588', '#5cf08a', '#05140a', '#050d08', '#d9f7df'], ['#c5dcc9', '#d8e9da', '#eef7ee', '#07180c', '#40604a', '#2fc765', '#04120a', '#07180c', '#d9f7df']],
  media: [['#1f3a5c', '#152a45', '#0a1729', '#e8f1fb', '#93aecb', '#7fc4ff', '#06101d', '#0a1729', '#e8f1fb'], ['#b9cbe0', '#d0dded', '#ebf1f8', '#0a1a2e', '#3b5473', '#3f9be8', '#04101e', '#17385f', '#e8f1fb']],
  mono: [['#141414', '#0b0b0b', '#000000', '#f4f4f4', '#9a9a9a', '#f4f4f4', '#000000', '#000000', '#f4f4f4'], ['#e8e8e8', '#f4f4f4', '#ffffff', '#000000', '#555555', '#000000', '#ffffff', '#000000', '#f4f4f4']],
  plum: [['#37203f', '#28162f', '#170b1c', '#f6e6fa', '#b598bd', '#ff8ad1', '#1c0a1c', '#170b1c', '#f6e6fa'], ['#dcc7e2', '#e9daee', '#f7eff9', '#210d28', '#664a6e', '#e85fb3', '#1c0a1c', '#210d28', '#f6e6fa']],
};
// Two schemes are made from the sound: `pulse` turns its colour with the balance of low and high and breathes with the level,
// `prism` walks round the colour circle at the speed of the music and pulls the fields apart when it gets loud.
THEMES.pulse = [['#241a1c', '#181214', '#0c090a', '#f1e8e6', '#97898a', '#ff6a3d', '#120c0a', '#0c090a', '#f1e8e6'], ['#dfd3d0', '#ebe2df', '#f6f0ee', '#160e0c', '#5f5250', '#ff6a3d', '#120c0a', '#160e0c', '#f1e8e6']];
THEMES.prism = [['#1b1d2a', '#12141d', '#090a10', '#e8ebf6', '#878da3', '#7ad7ff', '#090a10', '#090a10', '#e8ebf6'], ['#d3d8e6', '#e2e6f0', '#f2f4f9', '#0d1018', '#4f566b', '#58b8e8', '#090a10', '#0d1018', '#e8ebf6']];
export const REACTIVE = ['pulse', 'prism'];
const hsl = (h, s, l) => { h = ((h % 1) + 1) % 1; const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
let turn = 0, hue = 0.05;
export function wearLive(name, { low, high, level, dt }, dark) {
  if (B.current) return;
  const st = document.body.style, set = (n, v) => st.setProperty('--' + n, v); let h, field;
  if (name === 'pulse') { hue += ((0.02 + high * 0.5 - low * 0.12) - hue) * 0.04; h = hue; field = h; } else { turn += dt * (0.008 + level * 0.09); h = turn; field = turn + 0.5; }
  const s = 0.14 + level * 0.32, up = dark ? low * 0.07 : -low * 0.05;
  if (dark) { set('a', hsl(field, s, 0.12 + up)); set('b', hsl(field + 0.04, s, 0.08 + up * 0.6)); set('c', hsl(field + 0.08, s, 0.045 + up * 0.25)); } else { set('a', hsl(field, s, 0.84 + up)); set('b', hsl(field + 0.04, s, 0.89 + up * 0.6)); set('c', hsl(field + 0.08, s, 0.95 + up * 0.25)); }
  set('orange', hsl(h, 0.9, 0.6 + level * 0.1)); st.setProperty('--beat', low.toFixed(3)); st.setProperty('--level', level.toFixed(3));
}
// `cover` takes its colours from the cover of the playing song: its commonest colour for the fields, its strongest one for what is lit
THEMES.cover = THEMES.flight;
/** a scheme out of the pixels of a picture (rgba, any size) */
export function fromPixels(d) {
  const bins = Array.from({ length: 24 }, () => ({ much: 0, vivid: 0, x: 0, y: 0, s: 0 })); let all = 0, grey = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo; all++; if (c < 0.07) { grey++; continue; }
    const h = (((hi === r ? (g - b) / c : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) / 6) + 1) % 1, o = bins[Math.floor(h * 24) % 24]; o.much++; o.vivid += c * c; o.x += Math.cos(h * 2 * Math.PI) * c; o.y += Math.sin(h * 2 * Math.PI) * c; o.s += c;
  }
  const hue = (o) => Math.atan2(o.y, o.x) / (2 * Math.PI), top = (k) => bins.reduce((a, o) => (o[k] > a[k] ? o : a)), colour = 1 - grey / Math.max(1, all);
  if (colour < 0.03) return THEMES.ink;
  const f = top('much'), v = top('vivid'), h = hue(f), a = hue(v), s = Math.min(0.5, 0.12 + (f.s / f.much) * 0.7) * Math.min(1, 0.35 + colour), k = Math.min(0.95, 0.5 + v.s / v.much);
  return [[hsl(h, s, 0.17), hsl(h, s, 0.115), hsl(h, s, 0.06), hsl(h, 0.35, 0.93), hsl(h, 0.16, 0.62), hsl(a, k, 0.64), '#0c0b0b', hsl(h, s, 0.05), hsl(h, 0.35, 0.93)],
    [hsl(h, s, 0.8), hsl(h, s, 0.87), hsl(h, s, 0.94), hsl(h, 0.4, 0.08), hsl(h, 0.2, 0.32), hsl(a, k, 0.58), '#0c0b0b', hsl(h, 0.4, 0.09), hsl(h, 0.35, 0.93)]];
}
/** `img` has loaded */
export function readCover(img) { const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48); THEMES.cover = fromPixels(g.getImageData(0, 0, 48, 48).data); }
const NAMES = ['a', 'b', 'c', 'ink', 'dimink', 'orange', 'on-orange', 'head', 'head-ink'];
export function wear(name, dark) {
  const r = B.current && B.roles(B.current); if (r) dark = r.dark;
  const t = r ? [r.a, r.b, r.c, r.ink, r.soft, r.accent, r.onAccent, r.c, r.ink] : (THEMES[name] || THEMES.flight)[dark ? 0 : 1];
  NAMES.forEach((n, i) => document.body.style.setProperty('--' + n, t[i])); document.body.dataset.theme = dark ? 'dark' : 'light'; document.body.classList.toggle('mono', !r && name === 'mono'); return t;
}
