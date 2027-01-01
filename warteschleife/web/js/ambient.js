// The ground behind every page: a few dark clouds that drift and change into each other, mirrored around the middle, slow
// enough not to be noticed as movement. And the two themes that follow the sound.
import { listen, sounding } from './sound.js';
import { motion } from './fx.js';
import { REACTIVE, wearLive } from './themes.js';
const W = 48, H = 60, c = document.createElement('canvas'); c.id = 'ambient'; c.width = W * 2; c.height = H; document.body.prepend(c);
const g = c.getContext('2d'), im = g.createImageData(W * 2, H); let t = Math.random() * 1000, last = 0, level = 0, low = 0, high = 0, theme = '';
export const setScheme = (n) => { theme = n; };
function draw(ink, tint) {
  const d = im.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / 17, v = y / 15, a = Math.sin(u * 1.3 + t * 0.11 + Math.sin(v * 1.1 - t * 0.07) * 1.8), b = Math.sin(v * 1.7 - t * 0.09 + Math.sin(u * 0.8 + t * 0.05) * 2.1), e = Math.sin((u + v) * 0.9 + t * 0.06 + a);
    const z = (a + b + e) / 6 + 0.5, k = z * z; for (const px of [W - 1 - x, W + x]) { const i = (y * W * 2 + px) * 4; for (let n = 0; n < 3; n++) d[i + n] = ink[n] * k * 0.55 + tint[n] * k * k * 0.75; d[i + 3] = 255; }
  }
  g.putImageData(im, 0, 0);
}
const rgb = (v) => { const m = /^#(..)(..)(..)/.exec(v.trim()); return m ? m.slice(1).map((x) => parseInt(x, 16)) : [128, 128, 128]; };
function tick(ts) {
  requestAnimationFrame(tick); const live = REACTIVE.includes(theme), gap = live ? 32 : 66; if (ts - last < gap) return; const dt = Math.min(0.2, (ts - last) / 1000); last = ts;
  if (document.hidden) return;
  if (sounding()) { const f = listen(); let a = 0, b = 0; for (let i = 4; i < 26; i++) a += f.bands[i]; for (let i = 60; i < 92; i++) b += f.bands[i]; low += (a / 22 / 255 - low) * 0.3; high += (b / 32 / 255 - high) * 0.3; level += (Math.max(0, (Math.max(f.l, f.r) + 42) / 42) - level) * 0.2; } else { low *= 0.94; high *= 0.94; level *= 0.94; }
  if (live) wearLive(theme, { low, high, level, dt }, document.body.dataset.theme === 'dark');
  if (!motion()) { if (c._still === theme) return; c._still = theme; } else c._still = '';
  t += dt * (1 + (live ? level * 5 : 0)); const s = getComputedStyle(document.body); draw(rgb(s.getPropertyValue('--dimink')), rgb(s.getPropertyValue('--orange')));
}
requestAnimationFrame(tick);
