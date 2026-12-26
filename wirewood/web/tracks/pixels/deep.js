// pixels, the deep chapter: what its checks measure. No page, no canvas: node tests it (tests/pixels-deep.test.mjs).
// A check reads the frames a program drew, or asks the program for a value with probe(). Never its text.
import { W, H, px, count, diff, greys, hash, instance } from './pix.js';

const F = (r, i) => (r.frames || [])[i];
export const ran = r => (r.ok === false && !(r.frames || []).length ? (r.error || 'It didn\'t run yet.') : null);
export const need = (r, n) => ran(r) || ((r.frames || []).length < n ? (r.error || `I only got ${(r.frames || []).length} frames.`) : null);
const printed = (r, re) => { for (const l of (r.prints || []).slice().reverse()) { const m = String(l).match(re); if (m) return +m[1]; } return null; };
export const n2 = v => (typeof v === 'number' ? String(+v.toFixed(2)) : v === undefined ? 'nothing (is there a return?)' : JSON.stringify(v));
const fmt = n => Number(n).toLocaleString('en');
export const near = (a, b, tol = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= tol;

/** a fresh copy of the learner's program, asked for the value of one expression: { value } or { error } */
export function probe(r, expr) {
  const it = instance(r.code + `\n;screen.probe = (${expr})`);
  return it.error ? { error: it.error } : { value: it.screen.probe };
}
/** the brightest level within rad pixels of (x, y) */
export function around(f, x, y, rad = 1) {
  let m = 0;
  for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) m = Math.max(m, px(f, x + i, y + j));
  return m;
}
const FOCAL = 64, DIST = 48;
export const CUBE = Array.from({ length: 8 }, (_, i) => [i & 1 ? 12 : -12, i & 2 ? 12 : -12, i & 4 ? 12 : -12]);
export const EDGES = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (a < (a ^ bit)) EDGES.push([a, a ^ bit]);
export const turnY = (p, a) => [p[0] * Math.cos(a) - p[2] * Math.sin(a), p[1], p[0] * Math.sin(a) + p[2] * Math.cos(a)];
export const project = p => [64 + p[0] * FOCAL / (p[2] + DIST), 32 - p[1] * FOCAL / (p[2] + DIST)];
/** how much of a wireframe is on the glass: the share of points along its edges that are lit (within rad pixels) */
export function wireShare(f, pts, edges = EDGES, rad = 1) {
  const s = pts.map(project);
  let ok = 0, n = 0;
  for (const [a, b] of edges) for (let k = 0; k <= 4; k++) {
    const x = Math.round(s[a][0] + (s[b][0] - s[a][0]) * k / 4), y = Math.round(s[a][1] + (s[b][1] - s[a][1]) * k / 4);
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    n++; if (around(f, x, y, rad)) ok++;
  }
  return n ? ok / n : 0;
}
export const GW = 64, GH = 32;
export function lifeStep(g, wrap) {
  const n = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      let u = x + dx, v = y + dy;
      if (wrap) { u = (u + GW) % GW; v = (v + GH) % GH; } else if (u < 0 || u >= GW || v < 0 || v >= GH) continue;
      k += g[v * GW + u];
    }
    n[y * GW + x] = k === 3 || (g[y * GW + x] && k === 2) ? 1 : 0;
  }
  return n;
}
export function lifeRun(cells, gens, wrap) {
  let g = new Uint8Array(GW * GH);
  for (const [x, y] of cells) g[y * GW + x] = 1;
  for (let i = 0; i < gens; i++) g = lifeStep(g, wrap);
  return g;
}
/** the grid a frame shows: every cell is 2 x 2 pixels */
export const cellsOf = f => { const g = new Uint8Array(GW * GH); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) g[y * GW + x] = px(f, x * 2, y * 2) > 0 ? 1 : 0; return g; };
const gridDiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
export const GLIDER = [[3, 2], [4, 3], [2, 4], [3, 4], [4, 4]];
export const RPENT = [[41, 14], [42, 14], [40, 15], [41, 15], [41, 16]];
export const CORNER_GLIDER = [[59, 26], [60, 27], [58, 28], [59, 28], [60, 28]];
export function checkLife(r) {
  if (need(r, 41)) return need(r, 41);
  const seeds = [...GLIDER, ...RPENT];
  if (gridDiff(cellsOf(F(r, 0)), lifeRun(seeds, 0, false))) return 'Frame 0 should show the glider and the R-pentomino as they were seeded.';
  for (const g of [1, 4, 20, 40]) {
    const d = gridDiff(cellsOf(F(r, g)), lifeRun(seeds, g, false));
    if (d) return `Generation ${g} has ${d} cells wrong. Every cell has to count its neighbours in the old generation: write the new one into a second list, then swap.`;
  }
  return true;
}
export function checkWrap(r) {
  if (need(r, 121)) return need(r, 121);
  for (const g of [8, 60, 120]) {
    const got = cellsOf(F(r, g)), d = gridDiff(got, lifeRun(CORNER_GLIDER, g, true));
    if (d) {
      const n = got.reduce((t, v) => t + v, 0);
      return g > 8 && n === 4 ? `By generation ${g} the glider has hit the edge and frozen into a block: off the grid should mean the other side.`
        : `Generation ${g} has ${d} cells wrong${n ? '' : ' (nothing is alive)'}. Wrap both ways: (x + GW) % GW and (y + GH) % GH.`;
    }
  }
  return true;
}
/** Gray-Scott reaction-diffusion with Karl Sims' numbers, on the 64 x 32 grid with wrap-around edges */
const RD = {};
export function rdRun(frames, perFrame = 8) {
  const key = frames + ':' + perFrame;
  if (RD[key]) return RD[key];
  const DA = 1.0, DB = 0.5, FEED = 0.055, KILL = 0.062, n = GW * GH;
  let A = new Float64Array(n).fill(1), B = new Float64Array(n), A2 = new Float64Array(n), B2 = new Float64Array(n);
  for (let y = 13; y < 19; y++) for (let x = 29; x < 35; x++) B[y * GW + x] = 1;
  const lap = (g, x, y) => {
    let sum = -g[y * GW + x];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 || dy !== 0) sum += g[((y + dy + GH) % GH) * GW + (x + dx + GW) % GW] * (dx === 0 || dy === 0 ? 0.2 : 0.05);
    }
    return sum;
  };
  const out = [];
  for (let fr = 0; fr < frames; fr++) {
    for (let k = 0; k < perFrame; k++) {
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
        const i = y * GW + x, a = A[i], b = B[i];
        A2[i] = a + DA * lap(A, x, y) - a * b * b + FEED * (1 - a);
        B2[i] = b + DB * lap(B, x, y) + a * b * b - (KILL + FEED) * b;
      }
      let t = A; A = A2; A2 = t; t = B; B = B2; B2 = t;
    }
    out.push(Uint8Array.from(B, b => Math.max(0, Math.min(15, Math.floor(b * 40)))));
  }
  return (RD[key] = out);
}
export function checkRD(r) {
  if (need(r, 60)) return need(r, 60);
  const ref = rdRun(60);
  const level = (f, i) => px(f, (i % GW) * 2, Math.floor(i / GW) * 2);
  const alive = f => { let n = 0; for (let i = 0; i < GW * GH; i++) if (level(f, i) >= 4) n++; return n; };
  if (alive(F(r, 59)) === 0) return 'By frame 59 the B has died out. Both lines need all four parts: what was there, what spreads in, the reaction, and the feed or the kill.';
  for (const fr of [10, 59]) {
    let ok = 0;
    for (let i = 0; i < GW * GH; i++) if (Math.abs(level(F(r, fr), i) - ref[fr][i]) <= 1) ok++;
    if (ok < 0.97 * GW * GH) return alive(F(r, 59)) <= alive(F(r, 2)) ? 'The drop of B isn\'t growing: check the signs (A loses a * b * b, B gains it).'
      : `Frame ${fr} matches the chemistry in ${Math.round(ok / (GW * GH) * 100)}% of the cells: A' = a + DA * lap(A) - a*b*b + FEED * (1 - a), B' = b + DB * lap(B) + a*b*b - (KILL + FEED) * b.`;
  }
  return alive(F(r, 59)) > alive(F(r, 2)) ? true : 'The drop of B should grow.';
}

const onOff = f => count(f, v => v !== 0 && v !== 15) === 0;
export function checkGamma(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  if (!onOff(f)) return 'Only 0 and 15: this screen has one bit.';
  for (let s = 0; s < 16; s++) {
    const got = count(f, v => v > 0, s * 8, 0, s * 8 + 7, H - 1) / (8 * H), want = Math.pow(s / 15, 2.2);
    if (Math.abs(got - want) > 0.07) return `Grey ${s} of 15 is ${Math.round(want * 100)}% of full light, but ${Math.round(got * 100)}% of its strip is lit: light = Math.pow(v / 15, 2.2).`;
  }
  return true;
}
export function picture(x, y) {
  let v = x / 127 * 0.8 + 0.1;
  const dx = x - 88, dy = y - 30;
  if (dx * dx + dy * dy < 400) v = 1 - v;
  return v;
}
/** the worst 16 x 16 block: how far the share of lit pixels is from the picture's mean light */
export function worstBlock(f, pic) {
  let worst = { err: 0 };
  for (let by = 0; by < H; by += 16) for (let bx = 0; bx < W; bx += 16) {
    let lit = 0, want = 0;
    for (let y = by; y < by + 16; y++) for (let x = bx; x < bx + 16; x++) { if (px(f, x, y) > 0) lit++; want += pic(x, y); }
    const err = Math.abs(lit - want) / 256;
    if (err > worst.err) worst = { err, bx, by, lit: lit / 256, want: want / 256 };
  }
  return worst;
}
export function checkDiffusion(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  if (!onOff(f)) return 'Only 0 and 15.';
  const w = worstBlock(f, picture);
  return w.err <= 0.04 ? true : `The block at x ${w.bx}, y ${w.by} should be ${Math.round(w.want * 100)}% lit and is ${Math.round(w.lit * 100)}%: some of the error is being dropped. All four neighbours: 7, 3, 5 and 1 sixteenths.`;
}
export function moonPicture(x, y, frame) {
  let v = 0.15 + y / 63 * 0.5;
  const dx = x - (20 + frame * 2), dy = y - 24;
  if (dx * dx + dy * dy < 100) v = 0.9;
  return v;
}
export function checkStill(r) {
  if (need(r, 6)) return need(r, 6);
  const a = F(r, 2), b = F(r, 3);
  if (!onOff(a)) return 'Only 0 and 15.';
  let moved = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x >= 12 && x <= 38 && y >= 12 && y <= 36) continue;            // where the moon is in frames 2 and 3
    if (px(a, x, y) !== px(b, x, y)) moved++;
  }
  if (moved) return `Between frames 2 and 3 the moon moved two pixels, and ${fmt(moved)} pixels of still sky changed with it. Use a dither where each pixel decides alone.`;
  const w = worstBlock(a, (x, y) => moonPicture(x, y, 2));
  return w.err <= 0.09 ? true : `Still, but the block at x ${w.bx}, y ${w.by} is ${Math.round(w.lit * 100)}% lit for ${Math.round(w.want * 100)}% light: compare BAYER with the picture times 16.`;
}
export const sdCircle = (x, y, cx, cy, rad) => Math.hypot(x - cx, y - cy) - rad;
export function sdBox(x, y, cx, cy, w, h) {
  const dx = Math.abs(x - cx) - w, dy = Math.abs(y - cy) - h;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
export function lightCentre(f) { let s = 0, n = 0; for (let i = 0; i < W * H; i++) { s += (i % W) * f[i]; n += f[i]; } return n ? s / n : -1; }
export function checkAA(r) {
  if (need(r, 41)) return need(r, 41);
  let worst = 0, at = 0;
  for (let i = 0; i <= 40; i += 2) { const e = Math.abs(lightCentre(F(r, i)) - (40 + i * 0.1)); if (e > worst) { worst = e; at = i; } }
  if (greys(F(r, 7)) < 4) return 'Every pixel is still all or nothing: the edge pixels should take a share, 15 * clamp(0.5 - d, 0, 1).';
  if (worst > 0.06) return `In frame ${at} the moon's light sits ${worst.toFixed(2)} of a pixel from where the moon is. An edge pixel's share is 0.5 - d, held between 0 and 1.`;
  const light = Array.from({ length: 41 }, (_, i) => { let s = 0; const f = F(r, i); for (let k = 0; k < W * H; k++) s += f[k]; return s / 15; });
  const swing = (Math.max(...light) - Math.min(...light)) / (Math.PI * 144);
  return swing < 0.02 ? true : 'The moon\'s size flickers as it creeps: check the edge.';
}
export function checkRings(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0), small = count(f, v => v > 0, 0, 0, 55, 63), big = count(f, v => v > 0, 56, 0, 127, 63);
  const wantSmall = Math.PI * 6 * 6, wantBig = Math.PI * 6 * 24;
  if (Math.abs(small - wantSmall) > wantSmall * 0.12 || Math.abs(big - wantBig) > wantBig * 0.12)
    return `A ring 3 pixels wide has about ${Math.round(wantSmall)} pixels at radius 6 and ${Math.round(wantBig)} at radius 24; yours have ${small} and ${big}. Is d really a distance in pixels?`;
  return px(f, 88 + 24, 32) && px(f, 24, 32 - 6) ? true : 'Keep the rings where they were.';
}

export function blockAt(frame) { const x0 = 8 + frame, y0 = 26 + Math.round(10 * Math.sin(frame / 5)); return [x0, y0, x0 + 7, y0 + 7]; }
export function wirePicture(frame) {
  const f = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) f[i] = hash(i, 4, 0) % 53 === 0 ? 3 : 0;
  const b = blockAt(frame);
  for (let y = b[1]; y <= b[3]; y++) for (let x = b[0]; x <= b[2]; x++) f[y * W + x] = 15;
  return f;
}
export function checkDirty(r, limit) {
  if (need(r, 60)) return need(r, 60);
  for (const fr of [0, 1, 17, 40, 59]) {
    const d = diff(F(r, fr), wirePicture(fr));
    if (d) return fr === 0 ? 'The first frame has to send everything.' : `In frame ${fr} the glass shows ${fmt(d)} pixels that aren't in the picture: the place the block left was never sent again.`;
  }
  const sent = printed(r, /sent\D*(\d+)/);
  if (sent === null) return 'Keep the print line: it says how much went down the wire.';
  return sent <= limit ? true : `${fmt(sent)} pixels went down the wire in 60 frames; the block is 64 pixels and moves a step a frame, so ${fmt(limit)} is plenty.`;
}
export const BUDGET = 1024;
export function checkBudget(r) {
  if (need(r, 160)) return need(r, 160);
  let worst = 0, at = 0, quiet = 0;
  const blocks = new Set();
  for (let i = 1; i < 160; i++) {
    const a = F(r, i - 1), b = F(r, i);
    let n = 0;
    for (let k = 0; k < W * H; k++) if (a[k] !== b[k]) { n++; if (i > 8) blocks.add((Math.floor(k / W) >> 4) * 8 + ((k % W) >> 4)); }
    if (n > worst) { worst = n; at = i; }
    if (n < 4) quiet++;
  }
  const f = F(r, 120);
  if (count(f) < 300) return 'Almost nothing is lit: draw your scene.';
  if (greys(f) < 4) return `I see ${greys(f)} greys in frame 120: use at least 4.`;
  if (worst > BUDGET) return `Frame ${at} changed ${fmt(worst)} pixels; the budget is ${fmt(BUDGET)} a frame. What is being redrawn that hardly moved? Spread it over several frames, or slow it down.`;
  if (quiet > 16) return `${quiet} of the frames change almost nothing: something should always be moving, a little.`;
  return blocks.size >= 16 ? true : `Only ${blocks.size} of the screen's 32 squares (16 × 16) ever change: let the picture wander, so no part of the glass does all the work.`;
}
