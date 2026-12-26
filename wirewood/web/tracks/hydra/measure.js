// hydra: looking at pictures with numbers, for the checks and the flash meter. Pure: no page.
import { sketch } from './engine.js';

export const lum = (d, i) => 0.2125 * d[i] + 0.7154 * d[i + 1] + 0.0721 * d[i + 2];

/** a still: { w, h, d, t }. t seconds into the sketch; a sketch that reads its own buffers is played from the start */
export function shot(code, t = 1, opts = {}) {
  const s = sketch(code, opts);
  return s.ok || opts.anyway ? { ...still(s, t, opts.fps || 30), s } : { s, error: s.error };
}
/** play an opened sketch up to second t and look */
export function still(s, t, fps = 30, out) {
  const n = Math.round((t - s.clock) * fps);
  if (!s.remembers && n > 14 && s.parts.length < 2 && !s.scope.a.shown) s.jump(t - 12 / fps);
  const left = Math.max(0, Math.round((t - s.clock) * fps));
  for (let i = 0; i < left; i++) s.step(1 / fps, s.remembers || s.parts.length > 1 || i >= left - 2);
  return look(s, out);
}
export const look = (s, out) => ({ w: s.w, h: s.h, d: s.pixels(out).slice(), t: s.clock });

/** the mean colour [r, g, b] of the picture, or of a part (0..1 from the left, 0..1 from the top) */
export function mean(p, x0 = 0, y0 = 0, x1 = 1, y1 = 1) {
  const o = [0, 0, 0]; let n = 0;
  for (let y = Math.floor(y0 * p.h); y < Math.ceil(y1 * p.h); y++) for (let x = Math.floor(x0 * p.w); x < Math.ceil(x1 * p.w); x++) { const i = (y * p.w + x) * 4; o[0] += p.d[i]; o[1] += p.d[i + 1]; o[2] += p.d[i + 2]; n++; }
  return o.map(v => v / (n || 1));
}
export const bright = (p, ...area) => lum(mean(p, ...area), 0);
/** the colour at one place */
export function at(p, x, y) { const i = (Math.min(p.h - 1, Math.floor(y * p.h)) * p.w + Math.min(p.w - 1, Math.floor(x * p.w))) * 4; return [p.d[i], p.d[i + 1], p.d[i + 2]]; }

/** how different two pictures are: 0 the same, 1 black against white */
export function diff(a, b) {
  let s = 0; const n = a.w * a.h;
  for (let i = 0; i < n * 4; i += 4) s += Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 1] - b.d[i + 1]) + Math.abs(a.d[i + 2] - b.d[i + 2]);
  return s / (3 * n);
}
/** the spread of brightness: 0 for one flat colour */
export function spread(p) {
  let a = 0, b = 0; const n = p.w * p.h;
  for (let i = 0; i < n * 4; i += 4) { const v = lum(p.d, i); a += v; b += v * v; }
  return Math.sqrt(Math.max(0, b / n - (a / n) ** 2));
}
/** how much colour (0 grey, towards 1 full) on average */
export function chroma(p) {
  let s = 0; const n = p.w * p.h;
  for (let i = 0; i < n * 4; i += 4) s += Math.max(p.d[i], p.d[i + 1], p.d[i + 2]) - Math.min(p.d[i], p.d[i + 1], p.d[i + 2]);
  return s / n;
}
/** how much two neighbours differ: high for fine detail */
export function detail(p) {
  let s = 0, n = 0;
  for (let y = 0; y < p.h - 1; y++) for (let x = 0; x < p.w - 1; x++) { const i = (y * p.w + x) * 4, v = lum(p.d, i); s += Math.abs(lum(p.d, i + 4) - v) + Math.abs(lum(p.d, i + p.w * 4) - v); n += 2; }
  return s / n;
}
/** how many times a row (at height y) or a column (at x) goes from dark to light */
export function rises(p, { y, x }) {
  const n = y !== undefined ? p.w : p.h, line = [];
  for (let k = 0; k < n; k++) line.push(lum(at(p, y !== undefined ? (k + 0.5) / n : x, y !== undefined ? y : (k + 0.5) / n), 0));
  const mid = (Math.min(...line) + Math.max(...line)) / 2, gap = (Math.max(...line) - Math.min(...line)) * 0.15;
  let c = 0, low = line[0] < mid;
  for (const v of line) { if (low && v > mid + gap) { c++; low = false; } else if (!low && v < mid - gap) low = true; }
  return c;
}

// ------------------------------------------------------------------ flashes
// WCAG 2.3.1: no more than three flashes in any one second. A flash is a pair of opposite changes in brightness of a tenth or more
// of the full range where the darker picture is below 0.8, over more than a quarter of a middling part of the view.
// shortcut: 16 x 9 areas and a quarter of the whole picture, not of any 10-degree field; and brightness only, not the extra
// rule for saturated red. Good enough to teach with; a broadcast needs a real analyser.
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const TABLE = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));
export class FlashMeter {
  constructor(cols = 16, rows = 9) { this.c = cols; this.r = rows; this.clear(); }
  clear() { this.cells = Array.from({ length: this.c * this.r }, () => ({ v: null, edge: 0, dir: 0 })); this.turns = []; this.worst = 0; }
  /** one picture at time t (seconds); d is 0..1 floats or 0..255 bytes. Gives back how many flashes the last second held */
  look(d, w, h, t) {
    const { c, r } = this, k = d instanceof Uint8Array || d instanceof Uint8ClampedArray ? 1 : 255;
    let up = 0, down = 0;
    for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
      let s = 0, n = 0;
      const x0 = Math.floor(i * w / c), x1 = Math.max(x0 + 1, Math.floor((i + 1) * w / c)), y0 = Math.floor(j * h / r), y1 = Math.max(y0 + 1, Math.floor((j + 1) * h / r));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const q = (y * w + x) * 4; s += 0.2126 * TABLE[Math.round(d[q] * k)] + 0.7152 * TABLE[Math.round(d[q + 1] * k)] + 0.0722 * TABLE[Math.round(d[q + 2] * k)]; n++; }
      const v = s / n, a = this.cells[j * c + i];
      if (a.v === null) { a.v = a.edge = v; continue; }
      // edge: the furthest point since the last turn; a change counts once it is a tenth away from it
      if (a.dir > 0 && v > a.edge) a.edge = v; else if (a.dir < 0 && v < a.edge) a.edge = v;
      if (a.dir >= 0 && a.edge - v >= 0.1 && v < 0.8) { down++; a.dir = -1; a.edge = v; }
      else if (a.dir <= 0 && v - a.edge >= 0.1 && a.edge < 0.8) { up++; a.dir = 1; a.edge = v; }
      a.v = v;
    }
    const area = c * r / 4;
    for (const [n, dir] of [[up, 1], [down, -1]]) {
      // a change that rolls over the picture in a few frames is one change
      const last = this.turns[this.turns.length - 1];
      if (!n) continue;
      if (last && last.dir === dir && t - last.t < 0.12) last.n += n; else this.turns.push({ t, dir, n });
    }
    this.turns = this.turns.filter(x => t - x.t < 1);
    const big = this.turns.filter(x => x.n >= area);
    let pairs = 0, was = 0;
    for (const x of big) if (x.dir !== was) { pairs++; was = x.dir; }
    const now = Math.floor(pairs / 2);
    this.worst = Math.max(this.worst, now);
    return now;
  }
}
/** the most flashes in any second of the first `seconds` of a sketch */
export function flashes(code, seconds = 6, { fps = 30, ...opts } = {}) {
  const s = typeof code === 'string' ? sketch(code, { w: 32, h: 18, ...opts }) : code, m = new FlashMeter();
  for (let i = 0; i < seconds * fps; i++) { s.step(1 / fps); m.look(s.pixels(), s.w, s.h, s.clock); }
  return m.worst;
}
/** a list of stills, one every `every` seconds */
export function film(code, seconds, { fps = 30, every = 0.5, ...opts } = {}) {
  const s = sketch(code, opts), out = [], k = Math.max(1, Math.round(every * fps));
  if (s.ok || opts.anyway) for (let i = 1; i <= Math.round(seconds * fps); i++) { s.step(1 / fps); if (i % k === 0) out.push(look(s)); }
  out.s = s; return out;
}

/** what the bench gives the checks: did it run, and what did it print. The checks then look at r.code with shot( ) and film( ) */
export function runHydra(code, opts = {}) {
  const s = sketch(code, { w: 16, h: 9, ...opts });
  if (s.ok) for (let i = 0; i < 3; i++) s.step(1 / 30);
  return { ok: s.ok, error: s.error, line: s.line, prints: s.prints, output: s.prints.join('\n'), code, scope: s.scope };
}
