// More ways to see the words. words(v) and the faces come from pics-lyrics.js.
import { register } from './visuals.js';
import { words, face, big, fit, start, quiet, tick, low } from './pics-lyrics.js';
import { sandbox } from './pics-sand.js';
const G = 'lyrics', MONO = 'ui-monospace, Menlo, monospace', add = (name, info, draw) => register(name, info, draw, G);
/** the words in rows of about the same length */
const rowsOf = (list, per) => { const rows = []; for (const x of list) { const l = rows.at(-1); if (l && l.join(' ').length + x.length < per) l.push(x); else rows.push([x]); } return rows; };
/** seconds since the line changed */
const since = (v, s, key) => { if (s.key !== key) { s.key = key; s.age = 0; s.no = (s.no || 0) + 1; } else s.age += v.dt; return s.age; };

add('one word', 'only the word that is sung now, as large as it goes', (v, s, ctx) => {
  const w = words(v), n = Math.max(0, w.shown - 1), word = w.words[n] || '', age = since(v, s, w.key + n), f = face(w.key), odd = s.no % 2; v.clear(); start(ctx);
  if (odd && word) { ctx.fillStyle = v.col(.7, .9); ctx.fillRect(0, 0, v.w, v.h); }
  if (word) { const size = fit(ctx, big(word, f), v.w * .94, v.h * .8, f); ctx.font = `700 ${size * (1 + .12 * Math.max(0, 1 - age * 7) + .03 * low(v))}px ${f}`; ctx.fillStyle = odd ? '#000' : v.col(.2, 1); ctx.fillText(big(word, f), v.w / 2, v.h / 2); }
  quiet(v, ctx, w);
});

add('three lines', 'the line before, now and next; the words light up as they are sung', (v, s, ctx) => {
  const w = words(v), age = since(v, s, w.key), up = v.isCalm ? 0 : Math.max(0, 1 - age * 4) ** 2; v.clear(); start(ctx); const f = face('three'), each = v.h * .24;
  for (const [text, k] of [[w.prev, -1], [w.next, 1]]) if (text) { fit(ctx, text, v.w * .8, v.h * .06, f); ctx.fillStyle = v.col(.6, .45); ctx.fillText(text, v.w / 2, v.h / 2 + (k + up) * each * 1.15); }
  const rows = rowsOf(w.words, 24), h = Math.min(v.h * .13, each * 1.5 / rows.length); let n = 0;
  rows.forEach((r, k) => {
    const text = r.join(' '), size = fit(ctx, text, v.w * .9, h * .85, f), wide = ctx.measureText(text).width, y = v.h / 2 + (k - (rows.length - 1) / 2 + up) * h; ctx.textAlign = 'left'; let x = v.w / 2 - wide / 2;
    for (const word of r) { const on = n < w.shown, now = n === w.shown - 1; ctx.fillStyle = v.col(now ? .15 : .5, on ? 1 : .3); ctx.fillText(word, x, y - (now ? tick(v) * size * .12 : 0)); x += ctx.measureText(word + ' ').width; n++; }
    ctx.textAlign = 'center';
  });
  quiet(v, ctx, w);
});

add('word wall', 'the line over and over in rows that slide, each row with its own part of the sound', (v, s, ctx) => {
  const w = words(v), f = face(w.key), text = big((s.text = w.text || s.text || '·'), f) + '   ', N = 9, h = v.h / N; s.x ||= new Float32Array(N); v.clear(); start(ctx); ctx.textAlign = 'left';
  ctx.font = `700 ${h * .82}px ${f}`; const wide = Math.max(20, ctx.measureText(text).width), mid = N >> 1;
  for (let k = 0; k < N; k++) {
    const e = v.b[Math.floor((k + .5) / N * 80)] || 0; if (!v.isCalm && !v.rest) s.x[k] += (k % 2 ? 1 : -1) * v.dt * v.w * (.02 + .3 * e * e); const from = ((s.x[k] % wide) + wide) % wide - wide;
    ctx.fillStyle = v.col(k / N, k === mid ? 1 : .18 + .7 * e); if (k === mid) { ctx.fillRect(0, k * h, v.w, h); ctx.fillStyle = '#000'; }
    for (let x = from; x < v.w; x += wide) ctx.fillText(text, x, (k + .53) * h);
  }
  quiet(v, ctx, w);
});

add('word wave', 'the letters ride on the wave of the sound', (v, s, ctx) => {
  const w = words(v), f = face(w.key), rows = rowsOf(w.words, 20), each = Math.min(v.h * .3, v.h * .86 / rows.length); v.clear(); start(ctx); ctx.textAlign = 'left'; let n = 0;
  rows.forEach((r, k) => {
    const text = big(r.join(' '), f), size = fit(ctx, text, v.w * .88, each * .7, f), wave = k % 2 ? v.wr : v.wl; let x = v.w / 2 - ctx.measureText(text).width / 2, word = 0;
    for (const ch of text) { if (ch === ' ') word++; const at = wave?.length ? wave[Math.min(wave.length - 1, Math.max(0, x / v.w * wave.length | 0))] || 0 : 0, on = n + word < w.shown; ctx.fillStyle = v.col(.1 + .8 * x / v.w, on ? 1 : .22); ctx.fillText(ch, x, v.h / 2 + (k - (rows.length - 1) / 2) * each - at * size * .9); x += ctx.measureText(ch).width; }
    n += r.length;
  });
  quiet(v, ctx, w);
});

add('word rings', 'the lines written on turning rings; the new one starts in the middle', (v, s, ctx) => {
  const w = words(v); s.rings ||= []; if (w.text && s.key !== w.key) { s.key = w.key; s.rings.unshift({ text: w.text, r: 0, a: Math.random() * 6.3, f: face(w.key), d: (s.no = (s.no || 0) + 1) % 2 ? 1 : -1 }); s.rings.length = Math.min(7, s.rings.length); }
  v.clear(); start(ctx); const R = Math.hypot(v.w, v.h) / 2, gap = R / 5.2;
  s.rings.forEach((g, k) => {
    const to = gap * (k + .75); g.r += (to - g.r) * Math.min(1, v.dt * 3); if (!v.isCalm && !v.rest) g.a += g.d * v.dt * (.12 + .5 * low(v)) / (k + 1); const line = (big(g.text, g.f) + ' · ').repeat(Math.max(1, Math.round(2 * Math.PI * g.r / (gap * .32 * Math.max(4, g.text.length))))), size = Math.min(gap * .62, 2 * Math.PI * g.r / line.length * 1.75);
    ctx.font = `700 ${size}px ${g.f}`; ctx.fillStyle = v.col(.15 + k * .11, Math.max(.2, 1 - k * .13)); [...line].forEach((ch, i) => { if (ch === ' ') return; ctx.save(); ctx.translate(v.w / 2, v.h / 2); ctx.rotate(g.a + i / line.length * Math.PI * 2); ctx.fillText(ch, 0, -g.r); ctx.restore(); });
  });
  quiet(v, ctx, w);
});

add('departure board', 'split flaps turn until the line is there', (v, s, ctx) => {
  const w = words(v), COLS = 22, ROWS = 7, cw = Math.min(v.w * .94 / COLS, v.h * .9 / ROWS / 1.45), ch = cw * 1.45, A = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'?!.,-"; s.now ||= Array(COLS * ROWS).fill(0); s.left = Math.min(.2, (s.left || 0) + v.dt);
  if (s.key !== w.key) { s.key = w.key; const rows = rowsOf(w.text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().split(/\s+/), COLS).slice(0, ROWS), top = (ROWS - rows.length) >> 1; s.to = Array(COLS * ROWS).fill(' '); rows.forEach((r, k) => { const t = r.join(' ').slice(0, COLS), x = (COLS - t.length) >> 1; [...t].forEach((c, i) => { s.to[(k + top) * COLS + x + i] = c; }); }); }
  for (; s.left >= .028; s.left -= .028) s.now = s.now.map((n, i) => { const want = A.indexOf(s.to[i]); return want < 0 ? s.to[i] : n === want ? n : typeof n === 'string' ? 0 : (n + 1) % A.length; });   // a sign that is not on the flaps is simply there
  v.clear(); start(ctx); ctx.font = `600 ${ch * .72}px ${MONO}`; const x0 = v.w / 2 - COLS * cw / 2, y0 = v.h / 2 - ROWS * ch / 2;
  s.now.forEach((n, i) => { const x = x0 + (i % COLS) * cw, y = y0 + (i / COLS | 0) * ch, c = typeof n === 'string' ? n : A[n], turns = c !== s.to[i]; ctx.fillStyle = v.col(.5, turns ? .3 : .1 + .12 * (v.b[(i % COLS) * 4] || 0)); ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2); ctx.fillStyle = v.col(.25, 1); if (c !== ' ') ctx.fillText(c, x + cw / 2, y + ch / 2); ctx.fillStyle = '#000'; ctx.fillRect(x, y + ch / 2 - .5, cw, 1); });
  quiet(v, ctx, w);
});

add('credits', 'the lines roll away into the distance', (v, s, ctx) => {
  const w = words(v); s.l ||= []; if (s.key !== w.key) { s.key = w.key; const f = face('credits'); for (const r of rowsOf(w.words, 26)) { const last = s.l.at(-1); s.l.push({ text: r.join(' '), y: Math.min(0, last ? last.y - 1 : 0), f }); } }
  if (!v.rest) { const low1 = s.l.at(-1)?.y ?? 0, go = v.dt * (v.isCalm ? .3 : .42 + .3 * low(v)) + (low1 < 0 ? -low1 * v.dt * 1.5 : 0); for (const l of s.l) l.y += go; } s.l = s.l.filter((l) => l.y < 14);
  v.clear(); start(ctx); for (const l of s.l) { const k = 1 / (1 + Math.max(-.4, l.y) * .28), y = v.h * (.12 + .74 * k); ctx.font = `700 ${v.h * .13 * k}px ${l.f}`; const m = ctx.measureText(l.text).width, wide = Math.min(1, v.w * .92 * k / Math.max(1, m)); ctx.save(); ctx.translate(v.w / 2, y); ctx.scale(wide, .8); ctx.fillStyle = v.col(.2 + l.y * .05, Math.min(1, 1.3 - l.y / 11)); ctx.fillText(l.text, 0, 0); ctx.restore(); }
  quiet(v, ctx, w);
});

add('word sand', 'each word is sand: it stands while it is sung, then it runs down onto the heap', (v, s, ctx) => {
  const w = words(v, .1), H = 240, W = Math.min(640, Math.round(H * v.w / v.h));
  if (!s.box || s.W !== W) { s.W = W; s.box = sandbox(W, H); s.box.open(); s.c = Object.assign(document.createElement('canvas'), { width: W, height: H }); s.g = s.c.getContext('2d', { willReadFrequently: true }); s.o = Object.assign(document.createElement('canvas'), { width: W, height: H }); s.og = s.o.getContext('2d', { alpha: false }); s.img = s.og.createImageData(W, H); s.px = new Uint32Array(s.img.data.buffer); s.left = 0; }
  const key = w.key + w.shown; if (s.key !== key && w.shown) {
    s.key = key; const word = w.words[w.shown - 1], f = face(w.key), g = s.g; g.clearRect(0, 0, W, H); start(g); fit(g, big(word, f), W * .8, H * .34, f); g.fillStyle = v.col(((s.no = (s.no || 0) + 1) * .381) % 1, 1); g.fillText(big(word, f), W / 2, H * .24);
    const d = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), heavy = 40 + (s.no * 67) % 200; if (s.ink) for (let i = 0; i < d.length; i++) if (s.ink[i] && !s.box.c[i]) s.box.c[i] = s.ink[i];   // the word before lets go
    s.ink = d.map((p) => (p >>> 24 > 120 ? ((heavy << 24) | (p & 0xffffff)) >>> 0 : 0));
  }
  if (!v.rest) { s.left = Math.min(3, s.left + v.dt * (v.isCalm ? 20 : 60)); const now = v.hit > .6 && !(s.was > .6); s.was = v.hit; for (; s.left >= 1; s.left--) s.box.step(v.level, v.low, v.hit, now && s.left < 2); }
  const { c, px, pc } = s.box, p = s.px; for (let i = 0; i < p.length; i++) p[i] = (c[i] || s.ink?.[i] || 0) | 0xff000000; for (let k = 0; k < s.box.flying; k++) { const x = px[k * 4] | 0, y = Math.floor(px[k * 4 + 1]); if (y >= 0 && y < H && x >= 0 && x < W) p[y * W + x] = pc[k] | 0xff000000; }
  s.og.putImageData(s.img, 0, 0); v.clear(); ctx.imageSmoothingEnabled = false; ctx.drawImage(s.o, 0, 0, v.w, v.h); ctx.imageSmoothingEnabled = true; quiet(v, ctx, w);
});
