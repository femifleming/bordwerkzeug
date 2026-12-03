// The lab bench: runs your JavaScript with the kit from nn.js, then draws whatever it recorded.
// A panel only shows up when your code uses it:
//   curve(values, name)        the loss panel: lines over epochs (several names overlay: train, held out)
//   dots / line / path / boundary   the plane: points, a function of x, a path, a 0..1 field behind
//   heat(rows, name)           a picture of a matrix (spectrograms, weights)
//   constellation(u, hits)     a self-organising map: U-matrix shade, dots for visits
//   bars(values, name)         a bar chart (attention weights, a mel frame)
//   play(samples), sound(fn)   what you played, drawn, and played (16000 samples a second)
import { runLab, SR } from './nn.js';
import { overview } from '../iron/cbench.js';

export const PALETTE = ['#e7a6c8', '#7fd1c1', '#f2c46a', '#7fb2e5', '#ef7d6b', '#b9a3f0', '#a9d98a', '#e4e4e4'];
const INK = '#e4e4e4', FAINT = '#646464', GRID = 'rgba(255,255,255,0.08)';
const font = (px = 11) => `${Math.round(px * 2.4)}px Plex, ui-monospace, Menlo, monospace`;
const short = v => (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(1) : (+v.toPrecision(3)).toString());

export function labBench(el, ww, ctx) {
  const { h, audio } = ww;
  const panel = (title, w, hh, extra = {}) => {
    const canvas = h('canvas', { class: 'nn-canvas', width: w, height: hh, ...extra });
    const box = h('div', { class: 'nn-panel', style: { display: 'none' } }, h('div', { class: 'panel-title' }, title), canvas);
    return { box, canvas };
  };
  const loss = panel('loss', 1000, 420), plane = panel('plane', 1000, 680), heat = panel('picture', 1000, 420),
    cons = panel('constellation', 800, 800, { class: 'nn-canvas nn-square' }), bars = panel('bars', 1000, 320), snd = panel('sound', 1000, 200);
  let last = null, handle = null;
  const again = h('button', { class: 'btn ghost small', onclick: () => playAll() }, '▶ play again');
  snd.box.append(h('div', { class: 'knob-row' }, again));
  const empty = h('div', { class: 'note-empty nn-empty' }, 'run your code: loss curves, points, maps and sounds appear here as you make them');
  el.replaceChildren(empty, loss.box, plane.box, cons.box, heat.box, bars.box, snd.box);
  el.classList.add('nn-bench');

  function playAll() {
    if (!last || audio.muted) return;
    handle && handle.stop();
    handle = audio.play(last, SR);
  }

  return {
    async run(code) {
      const r = runLab(code);
      const show = (p, on) => { p.box.style.display = on ? '' : 'none'; return on; };
      let any = false;
      if (show(loss, r.curves.length)) { drawCurves(loss.canvas, r.curves); any = true; }
      const pl = r.plane;
      if (show(plane, pl.dots.length || pl.lines.length || pl.paths.length || pl.boundary)) { safe(() => drawPlane(plane.canvas, pl)); any = true; }
      if (show(cons, !!r.cons)) { drawCons(cons.canvas, r.cons); any = true; }
      if (show(heat, r.heats.length)) { drawHeat(heat.canvas, r.heats[r.heats.length - 1]); heat.box.firstChild.textContent = r.heats[r.heats.length - 1].name; any = true; }
      if (show(bars, r.bars.length)) { drawBars(bars.canvas, r.bars[r.bars.length - 1]); bars.box.firstChild.textContent = r.bars[r.bars.length - 1].name; any = true; }
      if (show(snd, r.sounds.length)) {
        const gap = Math.round(SR * 0.06), total = Math.min(SR * 20, r.sounds.reduce((s, x) => s + x.length + gap, 0));
        last = new Float32Array(total);
        let at = 0;
        for (const s of r.sounds) { if (at >= total) break; last.set(s.subarray(0, total - at), at); at += s.length + gap; }
        overview(snd.canvas, last, PALETTE[0]);
        playAll(); any = true;
      } else last = null;
      empty.style.display = any ? 'none' : '';
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
}

function safe(f) { try { f(); } catch (e) { /* a function you gave line( ) or boundary( ) broke: the plane stays as far as it got */ } }

function frame(g, w, hh) {
  g.clearRect(0, 0, w, hh);
  g.fillStyle = '#060606'; g.fillRect(0, 0, w, hh);
}

function drawCurves(c, curves) {
  const g = c.getContext('2d'), w = c.width, hh = c.height, L = 120, Rm = 20, T = 36, B = 46;
  frame(g, w, hh);
  const all = curves.flatMap(k => k.values).filter(Number.isFinite);
  if (!all.length) return;
  let lo = Math.min(...all), hi = Math.max(...all);
  const log = lo > 0 && hi / lo > 30;
  const tf = v => (log ? Math.log10(v) : v);
  let a = tf(lo), b = tf(hi);
  if (a === b) { a -= 1; b += 1; }
  const n = Math.max(...curves.map(k => k.values.length));
  const X = i => L + (n > 1 ? i / (n - 1) : 0.5) * (w - L - Rm), Y = v => T + (1 - (tf(v) - a) / (b - a)) * (hh - T - B);
  g.strokeStyle = GRID; g.lineWidth = 2; g.fillStyle = FAINT; g.font = font(10); g.textAlign = 'right';
  for (let k = 0; k <= 4; k++) {
    const y = T + k / 4 * (hh - T - B), v = log ? Math.pow(10, b - k / 4 * (b - a)) : b - k / 4 * (b - a);
    g.beginPath(); g.moveTo(L, y); g.lineTo(w - Rm, y); g.stroke();
    g.fillText(short(v), L - 10, y + 7);
  }
  g.textAlign = 'center'; g.fillText(`${n} ${n === 1 ? 'step' : 'steps'}${log ? '  ·  log scale' : ''}`, (L + w) / 2, hh - 12);
  curves.forEach((k, ci) => {
    g.strokeStyle = PALETTE[ci % PALETTE.length]; g.lineWidth = 3; g.beginPath();
    let started = false;
    k.values.forEach((v, i) => { if (!Number.isFinite(v)) return; const x = X(i), y = Y(v); started ? g.lineTo(x, y) : g.moveTo(x, y); started = true; });
    g.stroke();
    g.fillStyle = PALETTE[ci % PALETTE.length]; g.textAlign = 'left'; g.font = font(11);
    const lastV = k.values[k.values.length - 1];
    g.fillText(`${k.name}  ${Number.isFinite(lastV) ? short(lastV) : String(lastV)}`, L + 8 + ci * 260, T - 6);
  });
}

function drawPlane(c, pl) {
  const g = c.getContext('2d'), w = c.width, hh = c.height, P = 40;
  frame(g, w, hh);
  const pts = pl.dots.flatMap(d => d.points).concat(pl.paths.flat()).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  let x0, x1, y0, y1;
  if (pts.length) {
    x0 = Math.min(...pts.map(p => p[0])); x1 = Math.max(...pts.map(p => p[0]));
    y0 = Math.min(...pts.map(p => p[1])); y1 = Math.max(...pts.map(p => p[1]));
  } else { x0 = -4; x1 = 4; y0 = Infinity; y1 = -Infinity; }
  if (x1 - x0 < 1e-9) { x0 -= 1; x1 += 1; }
  const samples = pl.lines.map(fn => { const s = []; for (let i = 0; i <= 200; i++) { const x = x0 + (x1 - x0) * i / 200, y = +fn(x); s.push([x, y]); } return s; });
  if (!pts.length) for (const s of samples) for (const [, y] of s) if (Number.isFinite(y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!Number.isFinite(y0)) { y0 = -1; y1 = 1; }
  if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
  const px = (x1 - x0) * 0.08, py = (y1 - y0) * 0.1;
  x0 -= px; x1 += px; y0 -= py; y1 += py;
  const X = x => P + (x - x0) / (x1 - x0) * (w - 2 * P), Y = y => hh - P - (y - y0) / (y1 - y0) * (hh - 2 * P);
  if (pl.boundary) {
    const nx = 100, ny = 68, cw = (w - 2 * P) / nx, ch = (hh - 2 * P) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = x0 + (i + 0.5) / nx * (x1 - x0), y = y1 - (j + 0.5) / ny * (y1 - y0);
      let v = +pl.boundary(x, y); v = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
      g.fillStyle = mix('#3a2431', '#1d3a35', v);
      g.fillRect(P + i * cw, P + j * ch, cw + 1, ch + 1);
    }
  }
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2;
  if (x0 < 0 && x1 > 0) { g.beginPath(); g.moveTo(X(0), P); g.lineTo(X(0), hh - P); g.stroke(); }
  if (y0 < 0 && y1 > 0) { g.beginPath(); g.moveTo(P, Y(0)); g.lineTo(w - P, Y(0)); g.stroke(); }
  g.fillStyle = FAINT; g.font = font(10); g.textAlign = 'left';
  g.fillText(`x ${short(x0)} … ${short(x1)}   y ${short(y0)} … ${short(y1)}`, P, hh - 10);
  samples.forEach((s, k) => {
    g.strokeStyle = PALETTE[(k + 2) % PALETTE.length]; g.lineWidth = 4; g.beginPath();
    let on = false;
    for (const [x, y] of s) { if (!Number.isFinite(y) || y < y0 - 10 * (y1 - y0) || y > y1 + 10 * (y1 - y0)) { on = false; continue; } on ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)); on = true; }
    g.stroke();
  });
  pl.paths.forEach((s, k) => {
    g.strokeStyle = PALETTE[(k + 1) % PALETTE.length]; g.lineWidth = 3; g.beginPath();
    s.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.stroke();
    if (s.length) { const [x, y] = s[s.length - 1]; g.fillStyle = PALETTE[(k + 1) % PALETTE.length]; g.fillRect(X(x) - 7, Y(y) - 7, 14, 14); }
  });
  const kinds = [...new Set(pl.dots.flatMap(d => d.labels.map(l => l | 0)))].sort((a, b) => a - b);
  if (kinds.length > 1) {                                   // a key: which colour is which label
    g.font = font(10); g.textAlign = 'left';
    kinds.slice(0, 8).forEach((k, i) => {
      g.fillStyle = PALETTE[((k % PALETTE.length) + PALETTE.length) % PALETTE.length];
      g.beginPath(); g.arc(P + 10 + i * 90, 22, 7, 0, 2 * Math.PI); g.fill();
      g.fillStyle = FAINT; g.fillText(String(k), P + 24 + i * 90, 30);
    });
  }
  for (const d of pl.dots) d.points.forEach(([x, y], i) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    g.fillStyle = PALETTE[((d.labels[i] | 0) % PALETTE.length + PALETTE.length) % PALETTE.length];
    g.beginPath(); g.arc(X(x), Y(y), 7, 0, 2 * Math.PI); g.fill();
    g.strokeStyle = '#060606'; g.lineWidth = 2; g.stroke();
  });
}

function mix(a, b, t) {
  const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
const ramp = t => {                                       // dark -> plum -> pink -> cream
  const stops = [[11, 10, 9], [74, 38, 66], [231, 166, 200], [250, 240, 225]];
  t = Math.max(0, Math.min(1, t)) * 3;
  const i = Math.min(2, Math.floor(t)), f = t - i, A = stops[i], B = stops[i + 1];
  return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * f)).join(',')})`;
};

function drawHeat(c, { rows }) {
  const g = c.getContext('2d'), w = c.width, hh = c.height;
  frame(g, w, hh);
  if (!rows.length || !rows[0].length) return;
  const vals = rows.flat().filter(Number.isFinite);
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const nx = rows.length, ny = Math.max(...rows.map(r => r.length)), cw = w / nx, ch = (hh - 24) / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < rows[i].length; j++) {
    const v = rows[i][j];
    g.fillStyle = Number.isFinite(v) ? ramp((v - lo) / span) : '#000';
    g.fillRect(Math.floor(i * cw), Math.floor(hh - 24 - (j + 1) * ch), Math.ceil(cw), Math.ceil(ch));
  }
  g.fillStyle = FAINT; g.font = font(9); g.textAlign = 'left';
  g.fillText(`${nx} × ${ny}   ${short(lo)} … ${short(hi)}`, 6, hh - 4);
}

function drawCons(c, { u, hits }) {
  const g = c.getContext('2d'), w = c.width, hh = c.height;
  frame(g, w, hh);
  const rows = u.length, cols = u[0] ? u[0].length : 0;
  if (!rows || !cols) return;
  const vals = u.flat().filter(Number.isFinite), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const cw = w / cols, ch = hh / rows;
  const top = hits ? Math.max(1e-9, ...hits.flat()) : 1;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const t = (u[r][k] - lo) / span;
    const v = Math.round(18 + t * 150);
    g.fillStyle = `rgb(${v},${Math.round(v * 0.93)},${Math.round(v * 0.88)})`;          // light walls: the borders between kinds of sound
    g.fillRect(k * cw + 1, r * ch + 1, cw - 2, ch - 2);
    const hcount = hits && hits[r] ? hits[r][k] : 0;
    const rad = hits ? 3 + 18 * Math.sqrt(hcount / top) : 4;
    g.fillStyle = hits && hcount > 0 ? '#e7a6c8' : 'rgba(228,228,228,0.35)';
    g.beginPath(); g.arc((k + 0.5) * cw, (r + 0.5) * ch, rad, 0, 2 * Math.PI); g.fill();
  }
}

function drawBars(c, { values }) {
  const g = c.getContext('2d'), w = c.width, hh = c.height, B = 30;
  frame(g, w, hh);
  if (!values.length) return;
  const f = values.filter(Number.isFinite);
  const lo = Math.min(0, ...f), hi = Math.max(0, ...f), span = hi - lo || 1;
  const Y = v => 10 + (1 - (v - lo) / span) * (hh - 10 - B), bw = w / values.length;
  g.fillStyle = PALETTE[0];
  values.forEach((v, i) => { if (!Number.isFinite(v)) return; const y = Y(v), y0 = Y(0); g.fillRect(i * bw + bw * 0.12, Math.min(y, y0), Math.max(1, bw * 0.76), Math.max(2, Math.abs(y0 - y))); });
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(w, Y(0)); g.stroke();
  g.fillStyle = FAINT; g.font = font(9); g.textAlign = 'left';
  g.fillText(`${values.length} values   ${short(lo)} … ${short(hi)}`, 6, hh - 6);
}
