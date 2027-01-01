// A picture as sand: a block of the cover slides in from above, heavy colours sink through light ones, the sides slump, sheets tear off.
import { register } from './visuals.js';
import { cover } from './gl.js';
const R = Math.random, any = (a, b) => a + (b - a) * R(), MAX = 16000;
const WEIGHTS = [[.3, .59, .11], [.1, .2, .7], [.75, .2, .05], [-.3, -.59, -.11], [.6, -.5, .3]];   // what is heavy: bright, blue, red, dark, pink
// as in a sandbox game a colour is a material: blue is water and finds its level, green is a plant that hangs on and drinks, the rest is sand
const water = (p) => (p >> 16 & 255) > (p & 255) + 40 && (p >> 16 & 255) > (p >> 8 & 255) + 12, plant = (p) => (p >> 8 & 255) > (p & 255) + 24 && (p >> 8 & 255) > (p >> 16 & 255) + 12;
/** a grain is its colour with the weight, 1..255, where the opacity was; 0 is an empty place */
export function sandbox(W, H) {
  let c = new Uint32Array(W * H), rate = new Float32Array(W); const px = new Float32Array(MAX * 4), pc = new Uint32Array(MAX);
  let n = 0, block = null, age = 0, row = 0, wind = 0, flip = false, ph = R() * 99, pull = 1, stick = 0;
  const fly = (x, y, vx, vy, col) => { if (n < MAX) { px.set([x, y, vx, vy], n * 4); pc[n++] = col; } };
  return {
    get c() { return c; }, get W() { return W; }, get H() { return H; }, px, pc, get flying() { return n; }, get age() { return age; }, get landed() { return row >= H; },
    /** a hard cut to a new block; at(u, w), both 0..1, gives a grain */
    drop(at) { const w = Math.round(W * any(.42, .6)); c.fill(0); n = 0; age = row = 0; ph = R() * 99; block = { at, w, x: Math.round(W / 2 - w / 2 + W * any(-.07, .07)) }; },
    /** gravity turns: the grains stay where they are on screen, so the box turns k quarters clockwise under them and they fall to a new side */
    tilt(k) {
      k = ((k % 4) + 4) % 4; if (!k) return; let w = W, h = H, a = c;
      for (; k > 0; k--) { const b = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[x * h + (h - 1 - y)] = a[y * w + x]; a = b; [w, h] = [h, w]; }
      c = a; W = w; H = h; rate = new Float32Array(W); n = 0; row = H; if (block) { block.w = Math.min(block.w, W); block.x = Math.round((W - block.w) / 2); }
    },
    /** an empty box for grains put in by hand: it only ever holds a heap, the floor lets the rest through */
    open() { block = { at: () => 0, w: W, x: 0, open: true }; row = H; },
    /** one step; everything 0..1, `now` on a loud moment */
    step(level, low, hit, now) {
      if (!block) return; age++; wind += (any(-1, 1) * (.3 + level) - wind) * .01;
      pull = .55 + .45 * Math.sin(age * .0017 + ph) * Math.sin(age * .00063 + ph * 3) + .35 * low; stick = .5 + .5 * Math.sin(age * .0011 - ph * 2);   // modulators: how hard it falls, how much it holds together
      for (let x = 0; x < W; x++) { const q = x / W; rate[x] = Math.max(.05, .5 + .3 * Math.sin(q * 17 + ph + age * .003) + .3 * Math.sin(q * 41 - ph * 2 - age * .005)); }   // neighbours move alike: curtains, not noise
      if (row < H) { c.copyWithin(W, 0, W * (H - 1)); for (let x = 0; x < W; x++) c[x] = 0; for (let k = 0; k < block.w; k++) { const x = block.x + k; if (x >= 0 && x < W) c[x] = block.at(k / block.w, 1 - row / H); } row++; }
      const down = row >= H, sink = (.03 + .5 * low * low + .25 * hit) * pull, slump = (.12 + .5 * level) * (1.25 - .8 * stick);
      for (let y = H - 2; y >= 0; y--) { flip = !flip; for (let k = 2; k < W - 2; k++) {
        const x = flip ? k : W - 1 - k, i = y * W + x, a = c[i]; if (!a) continue; const j = i + W, b = c[j];
        const wet = water(a), hangs = !wet && plant(a);
        if (hangs && down && b && R() < .02 + .2 * low) { const q = i + (R() * 3 - 1 | 0) + (R() < .6 ? -W : 0); if (c[q] && water(c[q])) c[q] = a; }   // it grows, mostly upwards, out of the water
        if (b) { if ((a >>> 24) > (b >>> 24) + 14 && R() < sink * rate[x]) { c[j] = a; c[i] = b; continue; } if (!down) continue; }
        else { if (down && R() < rate[x] * (.35 + .5 * level) * pull * (hangs ? .04 : 1)) { c[j] = a; c[i] = 0; } continue; }
        const d = R() < .5 ? 1 : -1; if (c[i + d] || R() > (wet ? .9 : hangs ? .01 : slump)) continue;
        if (!c[j + d]) { c[j + d] = a; c[i] = 0; } else if (!c[i + 2 * d] && !c[j + 2 * d]) { c[j + 2 * d] = a; c[i] = 0; }   // two aside, one down: a soft slope
        else if (wet) { let e = d; while (Math.abs(e) < 6 && x + e + d > 0 && x + e + d < W - 1 && !c[i + e + d]) e += d; c[i + e] = a; c[i] = 0; }
      } }
      if (block.open) { let k = 0; for (let i = W * (H * .55 | 0); i < W * H; i += 7) k += c[i] > 0; if (k * 7 > W * H * .2) for (let x = 0; x < W; x++) if (R() < .3) c[(H - 1) * W + x] = 0; }
      if (down && now && low > .55) for (let k = W * H * .04 * low | 0; k > 0; k--) { const i = W + (R() * (W * (H - 2)) | 0), d = R() < .5 ? 1 : -1; if (c[i] && !c[i + d] && (i % W) + d > 0 && (i % W) + d < W - 1) { c[i + d] = c[i]; c[i] = 0; } }   // a quake on the bass
      // fine rain of the same colours settles on top
      if (down) for (let k = R() * (1 + 5 * level) | 0; k > 0; k--) { const g = block.at(R(), R()); if (g) fly(block.x + any(-.1, 1.1) * block.w, 0, wind, any(.3, 1), g); }
      // a sheet tears off at the surface and holds together for a while
      if (now && down) {
        const x0 = block.x + R() * block.w | 0; let y0 = 0; while (y0 < H - 1 && !c[y0 * W + x0]) y0++;
        const r = H * any(.07, .13 + .12 * hit), s = R() < .5 ? -1 : 1, vx = s * any(.2, .9), vy = -any(.35, 1.1), slim = any(.35, .7), tilt = any(-.9, .9);
        for (let y = Math.max(0, y0 - r | 0); y < Math.min(H, y0 + r); y++) for (let x = Math.max(0, x0 - r | 0); x < Math.min(W, x0 + r); x++) {
          const u = (x - x0) / r, w = (y - y0) / r, p = u * Math.cos(tilt) + w * Math.sin(tilt), q = (w * Math.cos(tilt) - u * Math.sin(tilt)) / slim, i = y * W + x;
          if (c[i] && n < MAX && p * p + q * q < 1 - .3 * R()) { fly(x, y, vx - s * w * .35 + any(-.05, .05), vy - Math.abs(u) * .3 + any(-.05, .05), c[i]); c[i] = 0; }
        }
      }
      for (let k = n - 1; k >= 0; k--) {
        const o = k * 4, x0 = px[o] | 0, y0 = px[o + 1] | 0; px[o + 3] = Math.min(1.3, px[o + 3] + .006); px[o + 2] += (wind - px[o + 2]) * .008 + any(-.012, .012); px[o] += px[o + 2]; px[o + 1] += px[o + 3];
        const x = Math.floor(px[o]), y = Math.floor(px[o + 1]), i = y * W + x; let end = x < 0 || x >= W || y < -H * .4;
        if (!end && y >= 0 && (y >= H || (c[i] && px[o + 3] > 0))) { end = true; if (y0 >= 0 && y0 < H && !c[y0 * W + x0]) c[y0 * W + x0] = pc[k]; }   // on its way up it passes in front
        if (end) { n--; px.copyWithin(o, n * 4, n * 4 + 4); pc[k] = pc[n]; }
      }
    },
  };
}
/** the cover as grains: its darkest parts are holes, and every block sees another part of it and sorts it another way */
function grains(img) {
  const S = 512, g = Object.assign(document.createElement('canvas'), { width: S, height: S }).getContext('2d'); g.filter = 'saturate(1.4) contrast(1.1)'; g.drawImage(img, 0, 0, S, S);
  const d = new Uint32Array(g.getImageData(0, 0, S, S).data.buffer), light = (p) => .3 * (p & 255) + .59 * (p >> 8 & 255) + .11 * (p >> 16 & 255), dark = Math.min(38, Float32Array.from(d, light).sort()[S * S * .3 | 0]);
  return () => {
    const z = R() < .4 ? 1 : any(.55, .9), x = R() * (1 - z), y = R() * (1 - z), m = WEIGHTS[R() * WEIGHTS.length | 0], add = m.reduce((t, k) => t - Math.min(0, k), 0);
    return (u, w) => { const at = (q) => Math.max(0, Math.min(S - 1, q * S + R() * 2 - 1)) | 0, p = d[at(y + w * z) * S + at(x + u * z)]; if (light(p) < dark) return 0; const h = m[0] * (p & 255) + m[1] * (p >> 8 & 255) + m[2] * (p >> 16 & 255) + add * 255; return ((Math.max(1, Math.min(255, h)) << 24) | (p & 0xffffff)) >>> 0; };
  };
}
register('landslide', 'a block of the cover slides in and turns to sand: heavy colours sink through light ones, and loud moments tear sheets off.', (v, s, g) => {
  if (!s.box) {
    const H = Math.min(300, v.h / v.d | 0), W = Math.min(720, Math.max(8, Math.round(H * v.w / v.h))); s.box = sandbox(W, H); s.c = Object.assign(document.createElement('canvas'), { width: W, height: H }); s.g = s.c.getContext('2d', { alpha: false });
    s.img = s.g.createImageData(W, H); s.px = new Uint32Array(s.img.data.buffer); s.left = 0; s.was = 0;
  }
  const b = s.box; if (s.c.width !== b.W) { s.c.width = b.W; s.c.height = b.H; s.img = s.g.createImageData(b.W, b.H); s.px = new Uint32Array(s.img.data.buffer); }
  const W = s.c.width, H = s.c.height, img = cover(v), path = v.song?.path; if (img !== s.of || path !== s.path) { s.of = img; s.path = path; s.art = grains(img); b.tilt(s.q | 0); s.q = 0; b.drop(s.art()); }
  if (!v.rest) {
    s.left = Math.min(3, s.left + v.dt * (v.isCalm ? 15 : 60)); let now = v.hit > .6 && s.was <= .6; s.was = v.hit; if ((now && b.age > 5400) || b.age > 9000) b.drop(s.art());
    // gravity turns now and then, sooner when it is loud; it always settles a while first
    s.calm = (s.calm ?? 900) - 1; if (s.calm <= 0 || (now && v.low > .8 && s.calm < 600 && R() < .3)) { const k = R() < .3 ? 2 : R() < .5 ? 1 : 3; b.tilt(-k); s.q = ((s.q | 0) + k) % 4; s.calm = any(900, 3000); }
    for (; s.left >= 1; s.left--) { b.step(v.level, v.low, v.hit, now); now = false; }
  }
  for (let i = 0; i < s.px.length; i++) s.px[i] = b.c[i] | 0xff000000;
  for (let k = 0; k < b.flying; k++) { const x = b.px[k * 4] | 0, y = Math.floor(b.px[k * 4 + 1]); if (y >= 0 && y < H && x >= 0 && x < W) s.px[y * W + x] = b.pc[k] | 0xff000000; }
  s.g.putImageData(s.img, 0, 0); g.imageSmoothingEnabled = false; const q = s.q | 0, odd = q % 2; g.save(); g.translate(v.w / 2, v.h / 2); g.rotate(q * Math.PI / 2); g.drawImage(s.c, -(odd ? v.h : v.w) / 2, -(odd ? v.w : v.h) / 2, odd ? v.h : v.w, odd ? v.w : v.h); g.restore(); g.imageSmoothingEnabled = true;
}, 'covers');
