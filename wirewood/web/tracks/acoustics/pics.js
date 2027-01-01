// The moving pictures. Each: controls (sliders), state(values) (pure: the checks judge it, node runs it) and
// draw(g, W, H, values, t, mem). Colour is pressure: warm = squeezed, blue = thinned.
import * as A from './air.js';
const { C, TAU } = A, WARM = [242, 167, 29], COOL = [110, 150, 255], BG = [13, 13, 12], INK = '#e9e5dc', DIM = '#a39d95', HOT = '#f2a71d';
export const tint = v => { const a = Math.min(1, Math.abs(v)), c = v < 0 ? COOL : WARM; return BG.map((b, i) => Math.round(b + (c[i] - b) * a)); };
const words = (g, t, x, y, c = DIM, align = 'left') => { g.fillStyle = c; g.font = '17px Plex, ui-monospace, Menlo, monospace'; g.textAlign = align; g.fillText(t, x, y); };
const box = (g, x, y, s, c) => { g.fillStyle = c; g.fillRect(x - s / 2, y - s / 2, s, s); };
const line = (g, pts, c, w = 2, dash = []) => { g.strokeStyle = c; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]); };
/** a field of cells: at(i, j) -> -1..1, drawn w x h cells into a rectangle */
export function cells(g, w, h, at, X, Y, W, H) {
  const c = window.OffscreenCanvas ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h }), k = c.getContext('2d'), im = k.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = tint(at(i, j)), o = (j * w + i) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255; }
  k.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(c, X, Y, W, H);
}
/** the steady wave of some point sources [{ x, y, delay, sign }], worked out once, then turned in time */
function steady(mem, key, w, h, m, x0, y0, hz, src) {
  if (mem.key === key) return mem;
  const re = new Float32Array(w * h), im = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (const s of src) { const r = Math.max(0.15, Math.hypot(x0 + i * m - s.x, y0 + j * m - s.y)), a = TAU * hz * (r / C + (s.delay || 0)), q = (s.sign || 1) / Math.sqrt(r) / Math.sqrt(src.length); re[j * w + i] += q * Math.cos(a); im[j * w + i] += q * Math.sin(a); }
  return Object.assign(mem, { key, re, im });
}
const turning = (g, mem, w, h, W, H, t) => { const c = Math.cos(t * 5), s = Math.sin(t * 5); cells(g, w, h, (i, j) => 0.9 * (mem.re[j * w + i] * c + mem.im[j * w + i] * s), 0, 0, W, H); };
const hz = v => `${Math.round(v)} Hz`, PIPE = 3.43, PLAN = [6, 4.2], SEAT = [4.4, 1.5];

export const PICS = {
  pipe: {
    controls: [{ name: 'hz', min: 50, max: 400, value: 100, step: 10 }, { name: 'push', min: 0.1, max: 1, value: 0.6, step: 0.1 }],
    state: v => ({ hz: v.hz, waves: PIPE * v.hz / C }), read: s => `${hz(s.hz)}: ${s.waves.toFixed(1)} waves fit in the pipe`,
    draw(g, W, H, v, t) {
      const k = TAU * v.hz / C, r = A.rng(4), y0 = 30, tall = H * 0.42, mid = H * 0.78, wave = x => Math.sin(k * x - t * 3);
      line(g, [[0, y0 - 4], [W, y0 - 4]], DIM); line(g, [[0, y0 + tall + 4], [W, y0 + tall + 4]], DIM);
      for (let i = 0; i < 900; i++) { const x = r() * 1.1 * PIPE - 0.1, y = r(), at = x + v.push * 0.25 / k * Math.cos(k * x - t * 3); box(g, at / PIPE * W, y0 + y * tall, 3, i % 45 ? INK : HOT); }
      line(g, [[0, mid], [W, mid]], DIM, 1); line(g, Array.from({ length: 200 }, (_, i) => [i / 199 * W, mid - wave(i / 199 * PIPE) * v.push * H * 0.16]), HOT, 3);
      words(g, 'the air: follow one orange speck', 8, 18); words(g, 'the pressure at the same places', 8, H - 8); words(g, '3.43 m', W - 8, H - 8, DIM, 'right');
    } },
  two: {
    controls: [{ name: 'hz', min: 200, max: 1500, value: 500, step: 10 }, { name: 'seat', min: -1.4, max: 1.4, value: 0, step: 0.02 }],
    state(v) { const a = Math.hypot(4, v.seat - 1), b = Math.hypot(4, v.seat + 1); return { hz: v.hz, seat: v.seat, diff: Math.abs(a - b), level: A.pairLevel(v.hz, Math.abs(a - b)) }; },
    read: s => `${hz(s.hz)}, the paths differ ${(s.diff * 100).toFixed(0)} cm: ${s.level.toFixed(1)} dB next to one speaker`,
    draw(g, W, H, v, t, mem) {
      const w = 150, h = 90, m = 5 / w, Y = y => (y + 1.5) / 3 * H, X = x => (x + 0.5) / 5 * W;
      steady(mem, v.hz, w, h, m, -0.5, -1.5, v.hz, [{ x: 0, y: -1 }, { x: 0, y: 1 }]); turning(g, mem, w, h, W, H, t);
      for (const y of [-1, 1]) { line(g, [[X(0), Y(y)], [X(4), Y(v.seat)]], INK, 1, [5, 5]); box(g, X(0), Y(y), 18, INK); } box(g, X(4), Y(v.seat), 20, HOT); words(g, 'you', X(4) + 16, Y(v.seat) + 6, INK);
    } },
  wall: {
    controls: [{ name: 'hz', min: 50, max: 400, value: 100, step: 5 }, { name: 'mic', min: 0, max: 4, value: 3, step: 0.02 }],
    state: v => ({ hz: v.hz, mic: v.mic, level: A.pairLevel(v.hz, 2 * v.mic), quarter: C / v.hz / 4 }), read: s => `${hz(s.hz)}, microphone ${s.mic.toFixed(2)} m from the wall: ${s.level.toFixed(1)} dB next to no wall`,
    draw(g, W, H, v, t) {
      const L = 4, k = TAU * v.hz / C, X = d => W - 30 - d / L * (W - 60), mid = H * 0.5, a = H * 0.18, at = d => 2 * Math.cos(k * d) * Math.cos(t * 4);
      cells(g, 200, 1, i => at((1 - i / 199) * L) / 2, X(L), 0, X(0) - X(L), H); g.fillStyle = 'rgba(13,13,12,0.55)'; g.fillRect(0, 0, W, H);
      const ds = Array.from({ length: 200 }, (_, i) => i / 199 * L);
      line(g, ds.map(d => [X(d), mid - Math.cos(k * d + t * 4) * a]), '#6e96ff', 1.5); line(g, ds.map(d => [X(d), mid - Math.cos(k * d - t * 4) * a]), DIM, 1.5); line(g, ds.map(d => [X(d), mid - at(d) * a]), HOT, 3);
      g.fillStyle = INK; g.fillRect(X(0), 0, 12, H); box(g, X(v.mic), mid - at(v.mic) * a, 16, INK); line(g, [[X(v.mic), 0], [X(v.mic), H]], INK, 1, [5, 5]);
      words(g, 'there and back (thin), together (orange)', X(L), H - 10);
    } },
  gap: {
    controls: [{ name: 'hz', min: 300, max: 3000, value: 2400, step: 100 }, { name: 'gap', min: 0.1, max: 1.2, value: 1, step: 0.05 }],
    state: v => ({ hz: v.hz, gap: v.gap, ratio: v.gap / (C / v.hz) }), read: s => `${hz(s.hz)}: a wave is ${(C / s.hz * 100).toFixed(0)} cm, the opening ${(s.gap * 100).toFixed(0)} cm`,
    draw(g, W, H, v, t, mem) {
      const w = 170, h = 100, m = 0.025, wall = 45, key = v.hz + '/' + v.gap, open = j => Math.abs(j - h / 2) * m < v.gap / 2;
      if (mem.key !== key) Object.assign(mem, { key, p: new Float64Array(w * h), old: new Float64Array(w * h), n: 0 });
      const turns = mem.n ? 3 : globalThis.WIREWOOD_SHOT ? 230 : 40, om = TAU * v.hz * m / C * Math.sqrt(0.45);
      for (let q = 0; q < turns; q++) {
        const nx = A.waveStep(mem.p, mem.old, w, h, 0.45);
        for (let j = 0; j < h; j++) { nx[j * w] = Math.sin(om * mem.n); if (!open(j)) for (const i of [wall, wall + 1]) nx[j * w + i] = 0;
          for (let i = 0; i < w; i++) { const e = Math.min(w - 1 - i, i > wall ? Math.min(j, h - 1 - j) : 99, 12); if (e < 12) { const s = 1 - 0.09 * ((12 - e) / 12) ** 2; nx[j * w + i] *= s; mem.p[j * w + i] *= s; } } }
        mem.old = mem.p; mem.p = nx; mem.n++;
      }
      cells(g, w, h, (i, j) => mem.p[j * w + i] * (i > wall ? 1.4 : 0.7), 0, 0, W, H);
      g.fillStyle = INK; const sx = W / w, sy = H / h; for (let j = 0; j < h; j++) if (!open(j)) g.fillRect(wall * sx, j * sy, 2 * sx, sy + 1);
    } },
  modes: {
    controls: [{ name: 'along', min: 0, max: 4, value: 1, step: 1 }, { name: 'across', min: 0, max: 4, value: 0, step: 1 }, { name: 'x', min: 0, max: 6, value: 1, step: 0.05 }, { name: 'y', min: 0, max: 4.2, value: 1, step: 0.05 }],
    state(v) { const n = [v.along, v.across]; return { n, x: v.x, y: v.y, hz: A.modeHz(n, PLAN), here: Math.abs(A.modeAt(n, PLAN, [v.x, v.y])) }; },
    read: s => `mode ${s.n.join(',')} at ${s.hz.toFixed(1)} Hz; your ears get ${(s.here * 100).toFixed(0)} % of the corner's pressure`,
    draw(g, W, H, v, t) {
      const h = H - 10, w = h * PLAN[0] / PLAN[1], x0 = (W - w) / 2, n = [v.along, v.across];
      cells(g, 120, 84, (i, j) => A.modeAt(n, PLAN, [(i + 0.5) / 120 * 6, (j + 0.5) / 84 * 4.2]) * Math.cos(t * 4), x0, 5, w, h);
      g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(x0, 5, w, h); box(g, x0 + v.x / 6 * w, 5 + v.y / 4.2 * h, 18, INK); words(g, 'you', x0 + v.x / 6 * w + 14, 11 + v.y / 4.2 * h, INK); words(g, '6 m', x0 + w + 8, H / 2); words(g, '4.2 m', x0 - 8, H / 2, DIM, 'right');
    } },
  bounce: {
    controls: [{ name: 'x', min: 0.3, max: 5.7, value: 0.6, step: 0.05 }, { name: 'y', min: 0.3, max: 3.9, value: 2.1, step: 0.05 }],
    state(v) { const a = A.arrivals([v.x, v.y], SEAT, PLAN, 1, 0.9), d = a[0].t; return { x: v.x, y: v.y, late: (a[1].t - d) * 1000, away: d * C, times: a.map(q => (q.t - d) * 1000) }; },
    read: s => `${s.away.toFixed(1)} m to you; the first echo is ${s.late.toFixed(1)} ms behind the sound itself`,
    draw(g, W, H, v, t) {
      const h = H * 0.62, k = h / PLAN[1], x0 = (W - PLAN[0] * k) / 2, y0 = 10, P = p => [x0 + p[0] * k, y0 + p[1] * k];
      const walls = [[0, 0], [0, PLAN[0]], [1, 0], [1, PLAN[1]]], src = [v.x, v.y];
      g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(x0, y0, PLAN[0] * k, h);
      const paths = [{ d: A.dist(src, SEAT), pts: [src, SEAT] }];
      for (const [ax, L] of walls) { const im = [...src]; im[ax] = 2 * L - src[ax]; const f = (L - im[ax]) / (SEAT[ax] - im[ax]), hit = im.map((q, i) => q + (SEAT[i] - q) * f); paths.push({ d: A.dist(im, SEAT), pts: [src, hit, SEAT] }); }
      paths.forEach((p, i) => line(g, p.pts.map(P), i ? '#6e96ff' : HOT, i ? 1.5 : 3)); box(g, ...P(src), 18, INK); box(g, ...P(SEAT), 18, HOT);
      const far = 9 / C, now = globalThis.WIREWOOD_SHOT ? far : (t * 0.012) % (far * 1.5), X = s => 30 + s / 0.045 * (W - 60), y1 = H - 26;
      paths.forEach((p, i) => { let left = Math.min(now * C, p.d); for (let q = 1; q < p.pts.length; q++) { const a = p.pts[q - 1], b = p.pts[q], l = A.dist(a, b); if (left <= l || q === p.pts.length - 1) { box(g, ...P(a.map((c, j) => c + (b[j] - c) * Math.min(1, left / l))), 8, i ? '#6e96ff' : HOT); break; } left -= l; }
        const s = p.d / C; if (s <= now || i === 0) { g.fillStyle = i ? '#6e96ff' : HOT; g.fillRect(X(s) - 2, y1 - (i ? 0.9 : 1) / p.d * 150, 4, (i ? 0.9 : 1) / p.d * 150); } });
      line(g, [[30, y1], [W - 30, y1]], DIM, 1); words(g, 'what reaches you: time since it was made, 45 ms wide', 30, H - 7);
    } },
  cone: {
    controls: [{ name: 'hz', min: 100, max: 8000, value: 500, step: 100 }, { name: 'cm', min: 5, max: 46, value: 30, step: 1 }],
    state: v => ({ hz: v.hz, cm: v.cm, ka: A.ka(v.hz, v.cm / 200), width: A.beamwidth(v.hz, v.cm / 200) }), read: s => `${s.cm} cm across at ${hz(s.hz)}: ka ${s.ka.toFixed(2)}, ${s.width >= 180 ? 'sound to all of the front half' : `the loud part is ${s.width.toFixed(0)} degrees wide`}`,
    draw(g, W, H, v) {
      const k = A.ka(v.hz, v.cm / 200), cx = W / 2, cy = H / 2, R = H / 2 - 24, at = (d, r) => [cx + Math.sin(d * Math.PI / 180) * r, cy - Math.cos(d * Math.PI / 180) * r];
      for (const q of [0, -6, -12, -18]) line(g, A.range(-90, 90, 91).map(d => at(d, R * (1 + q / 24))), q === -6 ? INK : '#4b4742', 1); for (const q of [0, -6, -12]) words(g, `${q} dB`, cx + 6, cy - R * (1 + q / 24) - 4);
      line(g, A.range(-90, 90, 361).map(d => at(d, R * Math.max(0, 1 + 20 * Math.log10(Math.max(1e-6, A.piston(k, d))) / 24))), HOT, 3); line(g, [at(-90, R), at(90, R)], DIM, 1); words(g, 'straight ahead', cx, 16, DIM, 'center'); g.fillStyle = INK; g.fillRect(cx - v.cm, cy, 2 * v.cm, 8);
    } },
  row: {
    controls: [{ name: 'hz', min: 200, max: 4000, value: 1000, step: 50 }, { name: 'boxes', min: 1, max: 12, value: 8, step: 1 }, { name: 'cm', min: 5, max: 60, value: 40, step: 1 }, { name: 'ms', min: 0, max: 0.5, value: 0, step: 0.01 }],
    state(v) {
      const s = v.cm / 100, d = Array.from({ length: v.boxes }, (_, i) => i * v.ms / 1000), g = A.range(-90, 90, 721).map(a => A.rowGain(v.hz, s, d, a)), peaks = A.range(-90, 90, 721).filter((a, i) => g[i] > 0.7 && g[i] >= (g[i - 1] ?? 0) && g[i] > (g[i + 1] ?? 0));
      return { ...v, peaks, beam: Math.asin(Math.min(1, v.ms / 1000 * C / s)) * 180 / Math.PI };
    },
    read: s => `${s.boxes} boxes, ${s.cm} cm apart, each ${s.ms} ms after its neighbour: ${s.peaks.length} beam${s.peaks.length === 1 ? '' : 's'}${s.peaks.length && s.peaks.length < 5 ? ' at ' + s.peaks.map(p => Math.round(p)).join(', ') + ' degrees' : ''}`,
    draw(g, W, H, v, t, mem) {
      const w = 160, h = 90, m = 8 / w, s = v.cm / 100, src = Array.from({ length: v.boxes }, (_, i) => ({ x: (i - (v.boxes - 1) / 2) * s, y: 0, delay: i * v.ms / 1000 }));
      steady(mem, JSON.stringify(v), w, h, m, -4, -0.2, v.hz, src); turning(g, mem, w, h, W, H, t); src.forEach(q => box(g, (q.x + 4) / 8 * W, 0.2 / 4.5 * H, 12, INK));
    } },
};
