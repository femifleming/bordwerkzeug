// pixels, the deep chapter: the reference answers and what the checks measure. No page, no canvas:
// node tests it (tests/pixels-deep.test.mjs). Every check reads the frames a program drew (levels 0..15)
// and, where a count matters, what it printed; none of them reads the program's text.
//   3-D        CUBE, rotX, rotY, project, wireShare, the starfield
//   automata   eca (a 1-D rule), lifeRun (Life, dead or wrap-around edges), rdRun (Gray-Scott)
//   flocks     noise2, the flow field, crowding in a flock
//   dither     densities, block means, clumps and weave, time averages
//   distance   signed distances for the circle, the box and their blends
//   slow       the scenes of the dirty-rectangle and e-ink steps, and the pixel budget
import { W, H, px, count, diff, greys, hash, rand, smooth, SINE64, BAYER } from './pix.js';

const F = (r, i) => (r.frames || [])[i];
export const ran = r => (r.ok === false && !(r.frames || []).length ? (r.error || 'It didn\'t run yet.') : null);
export const need = (r, n) => ran(r) || ((r.frames || []).length < n ? (r.error || `I only got ${(r.frames || []).length} frames.`) : null);
/** the brightest level within rad pixels of (x, y) */
export function around(f, x, y, rad = 1) {
  let m = 0;
  for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) m = Math.max(m, px(f, x + i, y + j));
  return m;
}
const printed = (r, re) => { for (const l of (r.prints || []).slice().reverse()) { const m = String(l).match(re); if (m) return +m[1]; } return null; };
const fmt = n => Number(n).toLocaleString('en');

// ------------------------------------------------------------------ three dimensions
export const FOCAL = 64, DIST = 48;
export const CUBE = Array.from({ length: 8 }, (_, i) => [i & 1 ? 12 : -12, i & 2 ? 12 : -12, i & 4 ? 12 : -12]);
export const EDGES = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (a < (a ^ bit)) EDGES.push([a, a ^ bit]);
export const PYRAMID = [[-12, -10, -12], [12, -10, -12], [12, -10, 12], [-12, -10, 12], [0, 14, 0]];
export const PYRAMID_EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 4], [2, 4], [3, 4]];
const sin = a => SINE64[a & 63], cos = a => SINE64[(a + 16) & 63];
export const rotY = (p, a) => [Math.round((p[0] * cos(a) - p[2] * sin(a)) / 127), p[1], Math.round((p[0] * sin(a) + p[2] * cos(a)) / 127)];
export const rotX = (p, a) => [p[0], Math.round((p[1] * cos(a) - p[2] * sin(a)) / 127), Math.round((p[1] * sin(a) + p[2] * cos(a)) / 127)];
export const project = p => [64 + Math.round(p[0] * FOCAL / (p[2] + DIST)), 32 - Math.round(p[1] * FOCAL / (p[2] + DIST))];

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
const turned = a => CUBE.map(p => rotY(p, a));

export function checkProject(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0), s = CUBE.map(project);
  const flat = CUBE.every(p => px(f, 64 + p[0], 32 - p[1]));
  for (const [i, p] of s.entries()) if (!around(f, p[0], p[1], 1))
    return flat ? 'Still flat: the near and far corners land on the same four pixels. Divide by z: 64 + Math.round(p[0] * F / z).'
      : `The ${i < 4 ? 'near' : 'far'} corner (${CUBE[i]}) should land near x ${p[0]}, y ${p[1]}.`;
  return count(f) <= 16 ? true : 'Just the eight corners for now.';
}
export function checkEdges(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0), share = wireShare(f, CUBE);
  if (share < 0.95) return `I can follow ${Math.round(share * 100)}% of the twelve edges: each corner a joins a ^ 1, a ^ 2 and a ^ 4.`;
  if (around(f, 64, 32, 2)) return 'Something crosses the middle of the near face: only corners that differ in one bit are joined.';
  return count(f) < 420 ? true : 'That is more than twelve edges.';
}
/** a cube turning about the y axis: `per` frames for each step of the table */
export function checkSpin(r, per = 1, rad = 1) {
  const n = 64 * per + 1;
  if (need(r, n)) return need(r, n);
  const f0 = F(r, 0), f8 = F(r, 8 * per);
  if (wireShare(f0, turned(0), EDGES, rad) < 0.9) return 'The first frame should be the cube face on (angle 0).';
  if (wireShare(f8, turned(8), EDGES, rad) < 0.9 || !around(f8, 64, 32, 1))
    return diff(f0, f8) === 0 ? 'It isn\'t turning yet: x and z have to mix.' : 'An eighth of a turn in, an edge should stand in the middle of the screen: x\' = (x * c - z * s) / 127, z\' = (x * s + z * c) / 127.';
  if (count(f8) > 460) return 'Clear the screen each frame.';
  return diff(f0, F(r, 64 * per)) === 0 ? true : 'After 64 steps of the table (one whole turn) the picture should be the first frame again.';
}
export function checkNoDrift(r) {
  if (need(r, 130)) return need(r, 130);
  const a = wireShare(F(r, 128), turned(0)), b = wireShare(F(r, 72), turned(8));
  if (a < 0.9) return `After two whole turns only ${Math.round(a * 100)}% of the cube is where it started: the rounding errors are still piling up in the corners themselves.`;
  if (b < 0.9) return 'Keep it turning: one step of the table a frame.';
  return true;
}

export const STARS = Array.from({ length: 120 }, (_, i) => ({ x: hash(i, 1, 0) % 128 - 64, y: hash(i, 2, 0) % 64 - 32, z: 1 + hash(i, 3, 0) % 64 }));
/** the stars after k steps towards the eye: [sx, sy, z] for those on the glass */
export function starsAfter(k) {
  const out = [];
  for (const s of STARS) {
    const z = ((((s.z - 1 - k) % 64) + 64) % 64) + 1;
    const sx = 64 + Math.round(s.x * FOCAL / z), sy = 32 + Math.round(s.y * FOCAL / z);
    if (sx >= 0 && sx < W && sy >= 0 && sy < H) out.push([sx, sy, z]);
  }
  return out;
}
export function checkStars(r) {
  if (need(r, 50)) return need(r, 50);
  for (const fr of [20, 45]) {
    const f = F(r, fr);
    let best = null;
    for (const k of [fr, fr + 1]) {
      const ref = starsAfter(k).filter(s => s[2] < 60);
      const hit = ref.filter(s => around(f, s[0], s[1], 1)).length / ref.length;
      if (!best || hit > best.hit) best = { hit, ref };
    }
    if (best.hit < 0.85) return diff(F(r, 20), F(r, 21)) === 0 ? 'The stars stand still: take 1 off each z every frame.'
      : `In frame ${fr} only ${Math.round(best.hit * 100)}% of the stars are where I expect: z falls by 1 a frame (back to 64 below 1), and the place is 64 + x * F / z, 32 + y * F / z.`;
    const lv = s => around(f, s[0], s[1], 1), mean = a => a.reduce((t, v) => t + v, 0) / (a.length || 1);
    const nearStars = best.ref.filter(s => s[2] <= 14).map(lv), farStars = best.ref.filter(s => s[2] >= 40).map(lv);
    if (mean(nearStars) < mean(farStars) + 3) return 'Near stars should be the bright ones and far ones dim: a level that falls as z grows.';
    if (count(f) > 140) return 'Clear the screen each frame.';
  }
  return true;
}
export function checkPyramid(r) {
  if (need(r, 65)) return need(r, 65);
  if (wireShare(F(r, 0), PYRAMID, PYRAMID_EDGES) < 0.9) return 'Frame 0 should be the pyramid upright.';
  const at = (fr, sign) => wireShare(F(r, fr), PYRAMID.map(p => rotX(p, sign * fr)), PYRAMID_EDGES);
  const sign = at(16, 1) >= at(16, -1) ? 1 : -1;
  if (at(16, sign) < 0.9) return diff(F(r, 0), F(r, 16)) === 0 ? 'It doesn\'t tumble yet: rotX has to mix y and z.'
    : 'A quarter turn in (frame 16) you should look straight down on it: a square with its diagonals. y\' = (y * c - z * s) / 127, z\' = (y * s + z * c) / 127.';
  if (at(8, sign) < 0.9) return 'Frame 16 is right but frame 8 isn\'t: check the sines and cosines.';
  return diff(F(r, 0), F(r, 64)) === 0 ? true : 'After 64 frames it should be upright again.';
}

// ------------------------------------------------------------------ automata
/** an elementary (1-D) automaton down the screen: one live cell at (64, 0), each row the next generation */
export function eca(rule) {
  const f = new Uint8Array(W * H);
  f[64] = 1;
  for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) {
    const l = x > 0 ? f[(y - 1) * W + x - 1] : 0, c = f[(y - 1) * W + x], rr = x < W - 1 ? f[(y - 1) * W + x + 1] : 0;
    f[y * W + x] = (rule >> (l * 4 + c * 2 + rr)) & 1;
  }
  return f;
}
export function checkEca(r, rule) {
  if (ran(r)) return ran(r);
  const f = F(r, 0), ref = eca(rule);
  let wrong = 0, first = null;
  for (let i = 0; i < W * H; i++) if ((f[i] > 0 ? 1 : 0) !== ref[i]) { wrong++; if (!first) first = [i % W, Math.floor(i / W)]; }
  if (!wrong) return true;
  if (count(f) <= 1) return 'Only the first cell is alive: the next cell is bit n of RULE, (RULE >> n) & 1.';
  return `${fmt(wrong)} cells differ from rule ${rule}; the first is at x ${first[0]}, row ${first[1]}.`;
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

// ------------------------------------------------------------------ flocks and fields
export function checkBounce(r) {
  if (need(r, 200)) return need(r, 200);
  const balls = f => count(f, v => v === 15), meanY = f => { let s = 0, n = 0; for (let i = 0; i < W * H; i++) if (f[i] === 15) { s += Math.floor(i / W); n++; } return n ? s / n : 99; };
  const top = f => { for (let i = 0; i < W * H; i++) if (f[i] === 15) return Math.floor(i / W); return 99; };
  if (meanY(F(r, 30)) < meanY(F(r, 0)) + 5) return 'They should fall, faster and faster: add 0.08 to vy every frame.';
  for (let i = 0; i < 200; i += 3) if (balls(F(r, i)) < 18) return `In frame ${i} only ${balls(F(r, i))} of the 30 balls are on the screen: at the floor, set y back to FLOOR and turn vy round.`;
  let high = 99;
  for (let i = 60; i < 200; i++) high = Math.min(high, meanY(F(r, i)));
  if (high > 52) return 'They land and lie still: a bounce sends them back up (vy = -vy * 0.8).';
  let peak = 99;
  for (let i = 90; i < 200; i++) peak = Math.min(peak, top(F(r, i)));
  return peak >= 8 ? true : 'They bounce back as high as they started: lose a little each time (times 0.8).';
}

export const corner = (ix, iy) => hash(ix >>> 0, iy >>> 0, 9) / 4294967296;
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = corner(ix, iy), b = corner(ix + 1, iy), c = corner(ix, iy + 1), d = corner(ix + 1, iy + 1);
  const top = a + (b - a) * fx, bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}
export function checkNoise2(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  let close = 0, jump = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (Math.abs(px(f, x, y) - Math.floor(noise2(x / 16, y / 16) * 16)) <= 1) close++;
    if (x && Math.abs(px(f, x, y) - px(f, x - 1, y)) > jump) jump = Math.abs(px(f, x, y) - px(f, x - 1, y));
    if (y && Math.abs(px(f, x, y) - px(f, x, y - 1)) > jump) jump = Math.abs(px(f, x, y) - px(f, x, y - 1));
  }
  if (close >= 0.99 * W * H) return true;
  if (jump > 3) return `It is still blocky: neighbouring pixels jump by ${jump} levels. Blend a to b along x (twice: top and bottom), then top to bottom along y.`;
  return `Smooth, but ${Math.round((1 - close / (W * H)) * 100)}% of it isn't the blend of the four corners: top = a + (b - a) * fx, bottom = c + (d - c) * fx, then top + (bottom - top) * fy.`;
}
/** the flow-field dots after `frames` frames */
export function flowDots(frames) {
  const d = Array.from({ length: 150 }, (_, i) => ({ x: rand(i, 1) * W, y: rand(i, 2) * H }));
  for (let fr = 0; fr <= frames; fr++) for (const p of d) {
    const a = Math.floor(noise2(p.x / 24, p.y / 24) * 128);
    p.x = (p.x + SINE64[(a + 16) & 63] / 127 + W) % W;
    p.y = (p.y + SINE64[a & 63] / 127 + H) % H;
  }
  return d;
}
export function checkFlow(r) {
  if (need(r, 41)) return need(r, 41);
  for (const fr of [12, 40]) {
    const f = F(r, fr), ref = flowDots(fr);
    const hit = ref.filter(p => around(f, Math.floor(p.x), Math.floor(p.y), 1) >= 13).length / ref.length;
    if (hit < 0.85) return `In frame ${fr}, ${Math.round(hit * 100)}% of the dots are where the field takes them: a = Math.floor(noise2(p.x / 24, p.y / 24) * 128).`;
  }
  return count(F(r, 40), v => v > 0 && v < 13) > 150 ? true : 'Keep the trails: fade the screen instead of clearing it.';
}
/** how crowded a flock is: heads (level 15) missing because they share a pixel, plus heads that touch */
export function crowding(f, n) {
  let heads = 0, touching = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (px(f, x, y) !== 15) continue;
    heads++;
    let t = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && px(f, x + i, y + j) === 15) t = 1;
    touching += t;
  }
  return { heads, touching, crowd: (n - heads) + touching };
}
export function checkBoids(r) {
  if (need(r, 200)) return need(r, 200);
  let crowd = 0, heads = 0, k = 0;
  for (let i = 120; i < 200; i += 4) { const c = crowding(F(r, i), 24); crowd += c.crowd; heads += c.heads; k++; }
  crowd /= k; heads /= k;
  if (heads < 8) return 'The boids have gone: keep the drawing as it was.';
  if (crowd > 6) return `From frame 120 on, about ${Math.round(crowd)} of the 24 boids sit on or against another one: push away from any neighbour nearer than 4 pixels (sx -= dx, sy -= dy).`;
  return diff(F(r, 150), F(r, 151)) > 0 ? true : 'They should keep flying.';
}
export function checkPool(r) {
  if (need(r, 300)) return need(r, 300);
  const kept = printed(r, /memory\D*(\d+)/);
  if (kept === null) return 'Keep the print line at the end: it is how you (and I) see what the list holds.';
  for (const fr of [100, 299]) if (count(F(r, fr)) < 30) return `In frame ${fr} the fountain has almost stopped: keep two new sparks a frame.`;
  if (kept > 100) return `After 300 frames the list holds ${fmt(kept)} sparks, and only about 80 can be alight at once. Give it a fixed size and write each new spark over the oldest.`;
  return kept >= 40 ? true : 'The list is too small now: 2 sparks a frame for 40 frames is 80.';
}

// ------------------------------------------------------------------ dithering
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
/** of the lit pixels in a region, the share that touch another lit pixel (up, down, left or right) */
export function touching(f, x0, y0, x1, y1) {
  let lit = 0, t = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!px(f, x, y)) continue;
    lit++;
    if (px(f, x - 1, y) || px(f, x + 1, y) || px(f, x, y - 1) || px(f, x, y + 1)) t++;
  }
  return lit ? t / lit : 0;
}
/** the share of pixels in a region that equal the pixel `step` to their right: 1 for a regular weave */
export function weave(f, x0, y0, x1, y1, step = 4) {
  let same = 0, n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1 - step; x++) { n++; if ((px(f, x, y) > 0) === (px(f, x + step, y) > 0)) same++; }
  return same / n;
}
export function checkBlue(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  if (!onOff(f)) return 'Only 0 and 15.';
  const left = count(f, v => v > 0, 0, 0, 63, 63) / 4096, right = count(f, v => v > 0, 64, 0, 127, 63) / 4096;
  if (Math.abs(left - 0.25) > 0.02 || Math.abs(right - 0.5) > 0.02) return `The left half should be a quarter lit and the right half a half; they are ${Math.round(left * 100)}% and ${Math.round(right * 100)}%.`;
  const t = touching(f, 1, 1, 62, 62), w = weave(f, 0, 0, 63, 63);
  if (w > 0.93) return 'That is a regular weave (every fourth pixel repeats): the dots should be evenly spread but not in rows.';
  return t <= 0.34 ? true : `In the quarter-lit half, ${Math.round(t * 100)}% of the dots touch another dot: clumps. Try more candidates and keep the one with the most room.`;
}
export function checkTemporal(r) {
  if (need(r, 16)) return need(r, 16);
  let worst = 0, at = 0;
  for (let x = 0; x < W; x++) for (let y = 0; y < 8; y++) {
    let s = 0;
    for (let k = 0; k < 16; k++) s += px(F(r, k), x, y);
    const e = Math.abs(s / 16 - x * 15 / 127);
    if (e > worst) { worst = e; at = x; }
  }
  if (worst > 0.09) return `Over 16 frames the pixels in column ${at} average ${worst.toFixed(2)} of a level away from the grey they want (${(at * 15 / 127).toFixed(2)}): each one has to be low + 1 for the right share of the frames.`;
  const means = []; for (let k = 0; k < 16; k++) { let s = 0; const f = F(r, k); for (let i = 0; i < W * H; i++) s += f[i]; means.push(s / (W * H)); }
  const swing = Math.max(...means) - Math.min(...means);
  return swing <= 0.03 ? true : `The averages are right, but the whole screen pulses: its light swings by ${swing.toFixed(2)} of a level from frame to frame. Give each pixel its own turn: add BAYER to the frame count.`;
}
export function atkinsonPicture(x, y) { return (Math.floor(x / 8) + 0.5) / 16 * 0.96 + 0.02 + (y - 32) / 6400; }
export function checkAtkinson(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  if (!onOff(f)) return 'Only 0 and 15.';
  const strip = s => count(f, v => v > 0, s * 8, 0, s * 8 + 7, H - 1) / (8 * H), want = s => atkinsonPicture(s * 8, 32);
  const mid = (strip(7) + strip(8)) / 2;
  if (Math.abs(mid - 0.5) > 0.08) return `The middle greys should stay about half lit; they are ${Math.round(mid * 100)}%.`;
  const dark = (strip(0) + strip(1) + strip(2)) / 3, wantDark = (want(0) + want(1) + want(2)) / 3;
  const light = (strip(13) + strip(14) + strip(15)) / 3, wantLight = (want(13) + want(14) + want(15)) / 3;
  if (dark > wantDark * 0.7 || 1 - light > (1 - wantLight) * 0.7)
    return `The darkest strips are ${Math.round(dark * 100)}% lit and the lightest ${Math.round(light * 100)}%: that still keeps all the error (Floyd-Steinberg gives ${Math.round(wantDark * 100)}% and ${Math.round(wantLight * 100)}%). Atkinson hands on six eighths: one eighth to each of six neighbours.`;
  return true;
}

// ------------------------------------------------------------------ shapes from distance
export const sdCircle = (x, y, cx, cy, rad) => Math.hypot(x - cx, y - cy) - rad;
export function sdBox(x, y, cx, cy, w, h) {
  const dx = Math.abs(x - cx) - w, dy = Math.abs(y - cy) - h;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; }
export function checkGlow(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  if (px(f, 64, 32) !== 15) return 'The middle of the circle should be solid (15): inside, the distance is negative.';
  const inside = count(f, v => v === 15);
  if (inside < 585 || inside > 650) return `A circle of radius 14 holds about 616 pixels; ${fmt(inside)} are solid. The distance to the edge is the distance to the middle, minus the radius.`;
  for (const [x, y, want] of [[80, 32, 6], [64, 14, 2], [84, 32, 0], [48, 32, 6], [64, 49, 4]])
    if (Math.abs(px(f, x, y) - want) > 1) return `At x ${x}, y ${y} the glow should be about ${want} and is ${px(f, x, y)}.`;
  return true;
}
const bands = d => (d < 0 ? 15 : Math.floor(d / 3) % 2 === 0 ? 5 : 0);
export function checkBox(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  let wrong = 0, first = null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = sdBox(x, y, 64, 32, 20, 10);
    if (Math.abs(d / 3 - Math.round(d / 3)) < 0.06 || Math.abs(d) < 0.2) continue;       // right on a band's edge: either side is fine
    if (px(f, x, y) !== bands(d)) { wrong++; if (!first) first = [x, y]; }
  }
  if (!wrong) return true;
  return px(f, 64, 32) !== 15 ? 'Keep the inside solid: there the distance is Math.min(Math.max(dx, dy), 0).'
    : `${fmt(wrong)} pixels are in the wrong band, the first at x ${first[0]}, y ${first[1]}: beyond a corner the distance is Math.hypot(dx, dy), with each held at 0 or more.`;
}
export function checkCrescent(r) {
  if (ran(r)) return ran(r);
  const f = F(r, 0);
  let wrong = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = sdCircle(x, y, 64, 32, 14), b = sdCircle(x, y, 71, 28, 12), d = Math.max(a, -b);
    if (Math.abs(a) < 0.2 || Math.abs(b) < 0.2) continue;
    if ((px(f, x, y) > 0) !== (d < 0)) wrong++;
  }
  if (!wrong) return true;
  return px(f, 71, 28) ? 'The bite is still filled in: "a but not b" is Math.max(a, -b).' : `${fmt(wrong)} pixels are wrong: lit where a is negative and b is positive, and nowhere else.`;
}
export function checkSmin(r) {
  if (need(r, 30)) return need(r, 30);
  const f0 = F(r, 0), f26 = F(r, 26);
  const discs = count(f0);
  if (!px(f0, 40, 32) || !px(f0, 88, 32)) return 'Keep the two blobs.';
  if (px(f0, 64, 32) || discs > 660) return `Far apart, the blobs should be plain circles (about 630 pixels); ${fmt(discs)} are lit. h is 0 unless a and b are within k of each other.`;
  if (!px(f26, 64, 32)) return 'In frame 26 the blobs are 2 pixels apart: with a smooth minimum a neck has already grown between them. h = Math.max(k - Math.abs(a - b), 0) / k, then Math.min(a, b) - h * h * k / 4.';
  return px(f26, 64, 20) ? 'The blend reaches too far: only near where the two distances are alike.' : true;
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
  const wantSmall = Math.PI * 18 * 6, wantBig = Math.PI * 18 * 24;
  if (Math.abs(small - wantSmall) > wantSmall * 0.12 || Math.abs(big - wantBig) > wantBig * 0.12)
    return `A ring 3 pixels wide has about ${Math.round(wantSmall)} pixels at radius 6 and ${Math.round(wantBig)} at radius 24; yours have ${small} and ${big}. Is d really a distance in pixels?`;
  return px(f, 88 + 24, 32) && px(f, 24, 32 - 6) ? true : 'Keep the rings where they were.';
}

// ------------------------------------------------------------------ slow screens
export function blockAt(frame) { const x0 = 8 + frame, y0 = 26 + Math.round(SINE64[(frame * 2) & 63] / 10); return [x0, y0, x0 + 7, y0 + 7]; }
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
export function inkPicture(frame) {
  const f = new Uint8Array(W * H).fill(15);
  for (let x = 0; x < W; x++) { f[10 * W + x] = 0; f[53 * W + x] = 0; }
  const x0 = (frame % 16) * 8;
  for (let y = 22; y < 42; y++) for (let x = x0; x < x0 + 8; x++) f[y * W + x] = 0;
  return f;
}
export function checkInk(r) {
  if (need(r, 80)) return need(r, 80);
  let worst = 0, at = 0;
  for (let fr = 0; fr < 80; fr++) { const d = diff(F(r, fr), inkPicture(fr)); if (d > worst) { worst = d; at = fr; } }
  const flashes = printed(r, /flashes\D*(\d+)/);
  if (flashes === null) return 'Keep the print line: it counts the flashes.';
  if (worst > 1300) return `In frame ${at}, ${fmt(worst)} pixels are a ghost of something that isn't there any more. Every eighth frame, flash() instead of partial().`;
  if (flashes > 14) return `Clean, but ${flashes} flashes in 80 frames: each one blinks the whole page for about half a second. About one in eight is enough.`;
  return flashes >= 4 ? true : 'Too few flashes to keep the ghosts down.';
}
export const cloud = (x, y, t) => Math.floor((smooth((x + t) / 20, 1) + smooth((y * 2 + t) / 26 + x / 40, 2)) * 5);
export function checkSlice(r) {
  if (need(r, 40)) return need(r, 40);
  const worst = printed(r, /worst\D*(\d+)/);
  if (worst === null) return 'Keep the print line: it says how much the worst frame cost.';
  const f = F(r, 39);
  for (let b = 0; b < 8; b++) {
    let ok = 0;
    for (let y = b * 8; y < b * 8 + 8; y++) for (let x = 0; x < W; x++) if (px(f, x, y) === cloud(x, y, 32 + b)) ok++;
    if (ok < 1000) return worst > 1100 ? `The worst frame made ${fmt(worst)} calls; the budget is 1,024. Draw only the band whose turn it is: rows band * 8 to band * 8 + 7, with band = frame % 8.`
      : `In frame 39, band ${b} (rows ${b * 8} to ${b * 8 + 7}) should still show what it drew in frame ${32 + b}. Don't clear: the screen keeps the other bands.`;
  }
  return worst <= 1100 ? true : `The picture is right, but the worst frame made ${fmt(worst)} calls; the budget is 1,024.`;
}
/** pixels that differ between two frames */
export const changed = (a, b) => diff(a, b);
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

export { W, H, px, count, diff, greys, BAYER };
