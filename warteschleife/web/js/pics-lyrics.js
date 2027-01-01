// The words as pictures. Without words they take the title and artist and say so, small. Nothing here keeps or logs words.
import { register, Visuals, VISUALS, GROUPS } from './visuals.js';
import { D, ask, song } from './app.js';
import { ear } from './sound.js';
import * as L from './lyrics.js';

const MONO = 'ui-monospace, Menlo, monospace';
// faces out of the owner's own font library (fonts/words, not free to hand on: a public build goes without them and uses the plain one)
const FACES = [], salt = Math.random() * 1e9; let asked = false;
const CURSIVE = new Set([1, 11, 12, 34, 37, 42, 44]);
export function face(key) {
  if (!asked) { asked = true; for (let i = 0; i < 64; i++) { const name = 'words' + i; new FontFace(name, `url(fonts/words/${String(i).padStart(2, '0')}.woff2)`, { weight: '100 900' }).load().then((f) => { document.fonts.add(f); FACES.push(name); }, () => {}); } }
  let h = salt | 0; for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; return FACES.length ? `${FACES[(h >>> 0) % FACES.length]}, ${MONO}` : MONO;
}
// written letters are not made for capitals
export const big = (text, f) => (CURSIVE.has(+f.match(/^words(\d+)/)?.[1]) ? text : text.toUpperCase());
/** `lead`: seconds a picture needs until its words can be read */
export function words(v, lead = 0.06) {
  const s = song(); if (s && L.now.id !== s.id) L.follow(s, ask);
  const m = s && L.now.id === s.id ? L.moment(L.now, ear() + lead, s.ms / 1000) : null;
  if (m) return { ...m, key: m.i + m.text, own: true, guess: !L.now.synced };
  const text = s ? `${s.t} ${s.a || ''}`.trim() : 'nothing is playing', list = text.split(/\s+/), b = Math.floor((v.t * (v.beat || 120)) / 60);
  return { i: -1, text, words: list, shown: 1 + (b % list.length), prev: '', next: '', key: text, own: false, none: s && !L.now.loading };
}
export const low = (v) => { let n = 0; for (let i = 0; i < 10; i++) n += v.b[i]; return Math.max(0, Math.min(1, n / 10)); };
// how far into the beat: 1 at the start, falling to 0
export const tick = (v) => { const p = (v.t * (v.beat || 120)) / 60; return Math.max(0, 1 - (p - Math.floor(p)) * 2.4); };
export function quiet(v, ctx, w) { if (!w.none && !w.guess) return; ctx.fillStyle = v.col(0.9, 0.5); ctx.globalAlpha = 0.6; ctx.font = `${12 * v.d}px ${MONO}`; ctx.textAlign = 'center'; ctx.fillText(w.guess ? 'these words came without times, the place is a guess' : 'no lyrics for this song', v.w / 2, v.h - 18 * v.d); ctx.globalAlpha = 1; }
export const fit = (ctx, text, width, max, f) => { ctx.font = `700 100px ${f}`; const m = ctx.measureText(text), size = Math.min(max, (100 * width) / Math.max(1, m.width), (100 * max) / Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)); ctx.font = `700 ${size}px ${f}`; return size; };
export function start(ctx) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; }

// the line builds word by word, one row each, the newest one jumping with the beat
register('lyric words', 'the line builds up with the beat', (v, s, ctx) => {
  const w = words(v); v.clear(); start(ctx); const list = w.words.slice(0, w.shown);
  if (list.length) {
    const rows = []; for (const word of w.words) { const last = rows.at(-1); if (last && last.join(' ').length + word.length < 9) last.push(word); else rows.push([word]); }
    const each = Math.min(v.h * 0.3, (v.h * 0.86) / rows.length); let n = 0;
    rows.forEach((r, k) => {
      const text = r.join(' '), here = r.slice(0, Math.max(0, list.length - n)).join(' '); n += r.length; if (!here) return;
      const f = face(w.key + k), size = fit(ctx, big(text, f), v.w * 0.9, each * 0.95, f), newest = n >= list.length && n - r.length < list.length, jump = newest ? 1 + tick(v) * 0.08 + low(v) * 0.05 : 1;
      ctx.font = `700 ${size * jump}px ${f}`; ctx.fillStyle = v.col(newest ? 0.15 : 0.5 + 0.4 * (k / rows.length), 1); ctx.fillText(big(here, f), v.w / 2, v.h / 2 + (k - (rows.length - 1) / 2) * each);
    });
  }
  quiet(v, ctx, w);
}, 'lyrics');

// words fly out of the middle, older ones have come closest
register('word tunnel', 'words come towards you out of the dark', (v, s, ctx) => {
  const w = words(v); s.fly ||= []; s.turn ||= 0;
  if (s.key !== w.key) { s.key = w.key; s.said = 0; }
  while (s.said < w.shown) { s.turn += 2.39996; s.fly.push({ text: w.words[s.said++], z: 0.16, a: s.turn, age: 0, f: face(w.key + s.said) }); }
  s.wait = (s.wait || 0) + v.dt; if (s.wait > 60 / (v.beat || 120) && w.words.length) { s.wait = 0; s.turn += 2.39996; s.fly.push({ text: w.words[(s.echo = (s.echo || 0) + 1) % w.words.length], z: 1, a: s.turn, faint: true, age: 1, f: face(s.turn) }); }
  v.clear(); start(ctx); const cx = v.w / 2, cy = v.h / 2, R = Math.min(v.w, v.h), speed = v.dt * (0.18 + low(v) * 0.55);
  ctx.lineWidth = 1; for (let i = 0; i < 9; i++) { const z = ((i / 9 - (v.t * 0.12)) % 1 + 1) % 1, k = 0.06 / (z + 0.04); ctx.strokeStyle = v.col(z, 0.3 * (1 - z)); ctx.strokeRect(cx - v.w * 0.5 * k, cy - v.h * 0.5 * k, v.w * k, v.h * k); }
  for (const f of s.fly) { f.z -= speed * (f.faint ? 1 : 0.22); f.age += v.dt; }
  s.fly = s.fly.filter((f) => f.z > 0.02).slice(-70);
  for (const f of [...s.fly].sort((a, b) => b.z - a.z)) {
    const k = 0.12 / (f.z + 0.06), x = cx + Math.cos(f.a) * R * 0.22 * k, y = cy + Math.sin(f.a) * R * 0.18 * k;
    ctx.font = `700 ${R * (f.faint ? 0.075 : 0.13) * k * (1 + 0.4 * Math.max(0, 1 - f.age * 6))}px ${f.f}`; ctx.globalAlpha = Math.min(1, (1 - f.z) * 3, f.age * 14) * Math.min(1, (f.z - 0.02) * (f.faint ? 6 : 30)) * (f.faint ? 0.25 : 1); ctx.fillStyle = v.col(f.faint ? 1 - f.z : 0.2, 1); ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1; quiet(v, ctx, w);
}, 'lyrics');

// words fall into one wedge, mirrors make the rest of the round
register('word kaleidoscope', 'falling words, mirrored all round', (v, s, ctx) => {
  const w = words(v); s.drop ||= []; if (s.key !== w.key) { s.key = w.key; s.said = 0; }
  const add = (text, big) => s.drop.push({ text, big, age: 0, f: face(text + s.drop.length), x: Math.random() * 0.8 + 0.1, y: big ? 0.42 : -0.05, sp: 0.1 + Math.random() * 0.16, a: (Math.random() - 0.5) * 1.6, va: (Math.random() - 0.5) * 0.8 });
  while (s.said < w.shown) add(w.words[s.said++], true);
  s.wait = (s.wait || 0) + v.dt; if (s.wait > 30 / (v.beat || 120) && w.words.length) { s.wait = 0; add(w.words[(s.n = (s.n || 0) + 1) % w.words.length], false); }
  const R = Math.hypot(v.w, v.h) / 2, N = 12, wedge = (Math.PI * 2) / N, push = 1 + low(v) * 1.6;
  for (const d of s.drop) { d.y += d.sp * v.dt * push; d.a += d.va * v.dt; d.age += v.dt; }
  s.drop = s.drop.filter((d) => d.y < 1.05).slice(-24);
  v.clear(); start(ctx);
  for (let i = 0; i < N; i++) {
    ctx.save(); ctx.translate(v.w / 2, v.h / 2); ctx.rotate(i * wedge + v.t * 0.05); if (i % 2) ctx.scale(1, -1);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, -wedge / 2, wedge / 2); ctx.closePath(); ctx.clip();
    for (const d of s.drop) {
      const r = (1 - d.y) * R, side = (d.x - 0.5) * r * wedge;
      ctx.save(); ctx.translate(r, side); ctx.rotate(d.a); ctx.font = `700 ${(d.big ? 0.085 : 0.045) * R * (0.35 + 0.65 * (1 - d.y))}px ${d.f}`; ctx.fillStyle = v.col(d.big ? 0.2 : d.x, 1); ctx.globalAlpha = d.big ? Math.min(1, d.age * 12) : 0.55; ctx.fillText(d.text, 0, 0); ctx.restore();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1; quiet(v, ctx, w);
}, 'lyrics');

// the letters of the line, made of grains: the bands kick them, they find their way back
const off = document.createElement('canvas'), og = off.getContext('2d', { willReadFrequently: true });
function grains(text, W, H, f) {
  off.width = W; off.height = H; og.clearRect(0, 0, W, H); start(og); og.fillStyle = '#000';
  const list = text.split(/\s+/), rows = []; const per = Math.max(8, Math.ceil(Math.sqrt(text.length * 7)));
  for (const word of list) { const last = rows.at(-1); if (last !== undefined && last.length + word.length < per) rows[rows.length - 1] = last + ' ' + word; else rows.push(word); }
  const each = Math.min(H / 4, (H * 0.9) / rows.length);
  rows.forEach((r, k) => { fit(og, big(r, f), W * 0.9, each * 0.95, f); og.lineWidth = 2; for (const how of ['strokeText', 'fillText']) og[how](big(r, f), W / 2, H / 2 + (k - (rows.length - 1) / 2) * each); });
  const data = og.getImageData(0, 0, W, H).data, pts = [];
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) if (data[(y * W + x) * 4 + 3] > 140) pts.push([x / W, y / H]);
  const skip = Math.max(1, pts.length / 3200), out = []; for (let i = 0; i < pts.length; i += skip) out.push(pts[Math.floor(i)]);
  return out;
}
register('letter particles', 'letters of grains, pushed around by the sound', (v, s, ctx) => {
  const w = words(v, 0.3), W = 480, H = Math.max(120, Math.round((480 * v.h) / v.w)), key = w.key + ' ' + H;
  if (s.key !== key) {
    s.key = key; const to = grains(w.text || '·', W, H, face(w.key)), old = s.p || [];
    s.p = to.map((t, i) => { const o = old[Math.floor((i * old.length) / to.length)]; return { x: o ? o.x : Math.random(), y: o ? o.y : Math.random(), vx: 0, vy: 0, tx: t[0], ty: t[1], band: Math.floor(t[0] * 95) }; });
  }
  v.clear(); const beat = tick(v), size = Math.max(2, v.w / 420), dt = Math.min(0.05, v.dt || 0.016);
  for (let i = 0; i < s.p.length; i++) {
    const p = s.p[i], e = v.b[p.band] || 0, kick = e * e * (0.35 + beat) * dt * 1.5, a = i * 2.39996 + v.t * 3;
    p.vx = (p.vx + (p.tx - p.x) * dt * 90 + Math.cos(a) * kick * 0.35) * 0.86; p.vy = (p.vy + (p.ty - p.y) * dt * 90 + (Math.sin(a) - 0.6) * kick) * 0.86;
    p.x += p.vx * dt * 8; p.y += p.vy * dt * 8;
    ctx.fillStyle = v.col(0.15 + p.tx * 0.7, 1); ctx.fillRect(p.x * v.w, p.y * v.h, size * (1 + e), size * (1 + e));
  }
  quiet(v, ctx, w);
}, 'lyrics');

// any other picture runs beneath; inside the letters it is seen shifted and larger, like through thick glass
const mask = document.createElement('canvas'), mg = mask.getContext('2d');
function beneath(v, s) {
  const chosen = D().set.lyrics?.under, name = VISUALS.includes(chosen) && GROUPS[chosen] !== 'lyrics' ? chosen : VISUALS.find((n) => GROUPS[n] !== 'lyrics');
  if (!s.under) { s.under = new Visuals(document.createElement('canvas')); s.under.ro.disconnect(); }
  const u = s.under;
  u.palette(D().set.palette || 'orange');
  if (u.el.width !== v.el.width || u.el.height !== v.el.height) { u.el.width = v.el.width; u.el.height = v.el.height; }
  if (u.name !== name) u.s = {};
  Object.assign(u, { name, w: v.w, h: v.h, d: v.d, b: v.b, wl: v.wl, wr: v.wr, l: v.l, r: v.r, pl: v.pl, pr: v.pr, beat: v.beat, t: v.t, rest: v.rest, isCalm: v.isCalm, live: v.live, table: v.table, low: v.low, mid: v.mid, high: v.high, level: v.level, hit: v.hit, four: v.four, kick: v.kick, walk: v.walk });
  u.paint(v.dt); return u.el;
}
register('words over', 'the words bend another picture', (v, s, ctx) => {
  const w = words(v), under = beneath(v, s);
  v.clear(); ctx.drawImage(under, 0, 0, under.width, under.height, 0, 0, v.w, v.h);
  const W = Math.round(v.w), H = Math.round(v.h);
  if (mask.width !== W || mask.height !== H) { mask.width = W; mask.height = H; }
  mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, W, H); start(mg); mg.globalCompositeOperation = 'source-over'; mg.fillStyle = '#000';
  const f = face(w.key), line = big(w.text || '·', f), list = line.split(/\s+/), rows = [];
  for (const word of list) { const last = rows.at(-1); if (last !== undefined && last.length + word.length < 14) rows[rows.length - 1] = last + ' ' + word; else rows.push(word); }
  const each = Math.min(v.h * 0.28, (v.h * 0.9) / rows.length), sizes = rows.map((r) => fit(mg, r, v.w * 0.92, each * 0.95, f));
  const letters = (c, paint) => rows.forEach((r, k) => { c.font = `700 ${sizes[k]}px ${f}`; c[paint](r, v.w / 2, v.h / 2 + (k - (rows.length - 1) / 2) * each); });
  letters(mg, 'fillText');
  // the picture again, pushed, only where the letters are
  const k = 1.12 + low(v) * 0.16, shift = v.h * 0.02 + tick(v) * v.h * 0.025;
  mg.globalCompositeOperation = 'source-in'; mg.setTransform(k, 0, 0, k, (W * (1 - k)) / 2 + shift, (H * (1 - k)) / 2 - shift); mg.drawImage(under, 0, 0, W, H);
  mg.globalCompositeOperation = 'source-atop'; mg.setTransform(1, 0, 0, 1, 0, 0); mg.fillStyle = v.col(0.2, 0.4); mg.fillRect(0, 0, W, H);
  ctx.drawImage(mask, 0, 0);
  start(ctx); ctx.lineWidth = Math.max(1, v.h / 500); ctx.strokeStyle = v.col(0.2, 0.95); letters(ctx, 'strokeText');
  quiet(v, ctx, w);
}, 'lyrics');
