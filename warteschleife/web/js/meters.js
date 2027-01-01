// The two level meters of the deck, drawn on every frame: the bar moves like a real VU meter (300 ms), the bright line is the
// peak and stays for a second. Louder is further from the middle, on both sides.
import { $ } from './fx.js';
const st = [{ v: 0, p: 0, at: 0 }, { v: 0, p: 0, at: 0 }], pos = (db) => { const x = Math.max(0, Math.min(1, (db + 48) / 48)); return x * x * 0.45 + x * 0.55; };
let css = null, seen = 0;
export function meters(f, dt) {
  const now = performance.now(); if (!css || now - seen > 400) { const s = getComputedStyle(document.body); css = [s.getPropertyValue('--rule'), s.getPropertyValue('--orange'), s.getPropertyValue('--ink')]; seen = now; }
  let moving = false;
  ['#vu-l', '#vu-r'].forEach((id, k) => {
    const c = $(id), s = st[k], d = devicePixelRatio || 1, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const v = pos(f ? (k ? f.r : f.l) + 3 : -60), p = pos(f ? (k ? f.pr : f.pl) : -60);
    s.v += (v - s.v) * (1 - Math.exp(-dt / (v > s.v ? 0.055 : 0.16))); if (p >= s.p) { s.p = p; s.at = now; } else if (now - s.at > 900) s.p = Math.max(p, s.p - dt * 0.55); if (s.v > 0.001 || s.p > 0.001) moving = true;
    const g = c.getContext('2d'), X = (x, n) => (k ? x : w - x - n); g.clearRect(0, 0, w, h); g.fillStyle = css[0]; g.fillRect(0, 0, w, h);
    for (let i = 1; i < 12; i++) g.fillRect(X(pos(-48 + i * 4) * w, d), 0, d, h * 0.45);
    g.fillStyle = css[1]; g.fillRect(X(0, s.v * w), 0, s.v * w, h); g.fillStyle = css[2]; if (s.p > 0.004) g.fillRect(X(s.p * w - 2 * d, 2 * d), 0, 2 * d, h);
  });
  return moving;
}
