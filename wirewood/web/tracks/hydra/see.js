// hydra: what the lessons' checks share. They look at pictures, never at what was typed.
import { sketch } from './engine.js';
import { shot, still, look, mean, bright, at, diff, spread, chroma, lum, detail, rises, flashes, film } from './measure.js';
export { sketch, shot, still, look, mean, bright, at, diff, spread, chroma, lum, detail, rises, flashes, film };
export const PI = Math.PI;

export const n2 = v => String(Math.round(v * 100) / 100);
const saved = new Map();                                       // the wanted pictures don't change: draw each once
/** the learner's picture at second t */
export const pic = (r, t = 1, o = {}) => shot(r.code, t, o);
export const want = (code, t = 1, o = {}) => { const k = JSON.stringify([code, t, o]); if (!saved.has(k)) saved.set(k, shot(code, t, o)); return saved.get(k); };

/** did it run, and is there something to see? a string says why not, null says go on */
export function ran(r, { t = 1, flat = false, o = {} } = {}) {
  if (!r.ok) return r.error ? (r.line ? `Line ${r.line}: ` : '') + r.error : 'It did not run yet.';
  if (!r.code.replace(/\/\/.*$/gm, '').trim()) return 'The editor is still empty.';
  const p = pic(r, t, o);
  if (p.error) return p.error;
  if (!flat && spread(p) < 0.004) return bright(p) < 0.01 ? 'The screen is black. Does the chain end with .out( )?' : 'The whole screen is one flat colour.';
  return null;
}
/** the picture has to be this one, however it was written */
export const same = (code, { at: times = [1], tol = 0.02, not = '', flat = false, o = {} } = {}) => r => {
  const no = ran(r, { t: times[0], flat, o }); if (no) return no;
  const mine = sketch(r.code, o), good = sketch(code, o);         // each played once, stopping at every time asked for
  for (const t of times) {
    const d = diff(still(mine, t), still(good, t));
    if (d > tol) return `${times.length > 1 ? `At second ${t} your` : 'Your'} picture is ${Math.max(1, Math.round(d * 100))}% away from the one asked for. ${not}`.trim();
  }
  return true;
};
/** where the light is: the middle of the bright part, x and y from 0 to 1, and how much of the screen it covers */
export function middle(p) {
  let s = 0, x = 0, y = 0;
  for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) { const v = lum(p.d, (j * p.w + i) * 4); s += v; x += v * (i + 0.5) / p.w; y += v * (j + 0.5) / p.h; }
  return { x: x / (s || 1), y: y / (s || 1), size: s / (p.w * p.h) };
}
/** how far the picture slid sideways from a to b, in screen widths (looks up to 1/8 either way) */
export function slid(a, b) {
  let best = [9, 0];
  for (let k = -8; k <= 8; k++) {
    let s = 0, n = 0;
    for (let y = 2; y < a.h; y += 4) for (let x = 8; x < a.w - 8; x++) { s += Math.abs(lum(a.d, (y * a.w + x) * 4) - lum(b.d, (y * b.w + x + k) * 4)); n++; }
    if (s / n < best[0] - 1e-6) best = [s / n, k];
  }
  return best[1] / a.w;
}
/** lit share of the middle row and of the middle column, in pixels */
export const reach = p => { let x = 0, y = 0; for (let i = 0; i < p.w; i++) if (lum(at(p, (i + 0.5) / p.w, 0.5), 0) > 0.5) x++; for (let j = 0; j < p.h; j++) if (lum(at(p, 0.5, (j + 0.5) / p.h), 0) > 0.5) y++; return { x, y }; };
/** share of pixels whose brightness is between two values */
export const share = (p, lo, hi) => { let c = 0; for (let i = 0; i < p.d.length; i += 4) { const v = lum(p.d, i); if (v >= lo && v <= hi) c++; } return c / (p.w * p.h); };
export const calm = (code, sec = 6) => { const f = flashes(code, sec); return f > 3 ? `The flash meter counts ${f} flashes in one second, and 3 is the most that is safe. Make it slower, smaller or softer.` : null; };

// ------------------------------------------------------------------ the editor's words
const SOURCES = 'osc noise voronoi shape gradient solid src prev', REST = 'rotate scale pixelate repeat repeatX repeatY scroll scrollX scrollY kaleid color brightness contrast invert saturate hue posterize thresh luma colorama shift r g b a add sub mult blend diff layer mask modulate modulateScale modulateRotate modulateKaleid modulatePixelate modulateRepeat modulateRepeatX modulateRepeatY modulateScrollX modulateScrollY modulateHue out render hush setFunction setBins setSmooth setCutoff setScale fast smooth ease offset fit';
export const HYDRA_LANG = {
  rules: [
    [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
    [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined)\b/, 'k'],
    [new RegExp(`\\b(?:${SOURCES.replace(/ /g, '|')})\\b(?=\\s*\\()`), 'm'], [/\b(?:o[0-3]|s[0-3]|time|mouse|width|height|bpm|speed|a)\b/, 'v'],
    [/\b\d+(?:\.\d+)?\b|\.\d+\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
  ],
  words: [...SOURCES.split(' '), ...REST.split(' '), 'time', 'mouse', 'width', 'height', 'bpm', 'speed', 'update', 'Math.sin', 'Math.cos', 'Math.PI', 'Math.min', 'Math.max', 'Math.floor', 'let', 'const', 'function', 'return', 'print'],
  snippets: { osc: 'osc($)', out: '.out($)', fn: '() => $', sin: '() => Math.sin(time)$', trail: 'src(o0).scale(1.02).blend($, 0.1).out()' },
  comment: '//', pairs: '()[]{}""\'\'``',
};
