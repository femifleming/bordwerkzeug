// pixels' pure logic: no page, no canvas. The benches and the checks use it; node tests it
// (tests/pixels.test.mjs).
//
//   runProgram(code, {frames})  run the learner's JavaScript: draw(screen, frame) for frames 0..n-1
//   parseFrames(stdout)         frames printed by a C program (hex rows, or a P2 PGM) -> levels
//   dreamFrame(ms)              the Teletype's dream.c, ported pixel for pixel (integers only)
//   check helpers               px, count, diff, centroid, greys, mean, tops, bestShift
export const W = 128, H = 64;
export const level = v => (v > 15 ? 15 : v >= 0 ? Math.round(v) : 0);       // NaN and negatives -> 0

// ------------------------------------------------------------------ dream.c's tools, in JavaScript
/** dream.c's hash: three whole numbers in, one "random" whole number out (always the same one) */
export function hash(a, b, c) {
  let h = (Math.imul(a >>> 0, 0x9E3779B1) ^ Math.imul((b + 0x7F4A7C15) >>> 0, 0x85EBCA77) ^ Math.imul((c + 0x165667B1) >>> 0, 0xC2B2AE3D)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D) >>> 0;
  h ^= h >>> 12; h = Math.imul(h, 0x297A2D39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}
/** a "random" number 0..1 for whole number i (the same i and seed always give the same number) */
export const rand = (i, seed = 0) => hash(seed >>> 0, Math.floor(i) >>> 0, 0) / 4294967296;
/** value noise 0..1: rand at every whole x, eased in between (smoothstep) */
export function smooth(x, seed = 0) {
  const i = Math.floor(x), f = x - i, a = rand(i, seed), b = rand(i + 1, seed);
  return a + (b - a) * f * f * (3 - 2 * f);
}
/** AERIA's ordered-dither matrix (cloudfin/parts/head.c) */
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dither = (x, y, lv) => BAYER[(y & 3) * 4 + (x & 3)] < lv;
/** AERIA's sine table: a turn in 64 steps, -127..127 */
export const SINE64 = [0, 12, 25, 37, 49, 60, 71, 81, 90, 98, 106, 112, 117, 122, 125, 126, 127, 126, 125, 122, 117, 112, 106, 98, 90, 81, 71, 60, 49, 37, 25, 12,
  0, -12, -25, -37, -49, -60, -71, -81, -90, -98, -106, -112, -117, -122, -125, -126, -127, -126, -125, -122, -117, -112, -106, -98, -90, -81, -71, -60, -49, -37, -25, -12];

// ------------------------------------------------------------------ the reference dream (module/dream.c, 2024-10-08)
const tr = Math.trunc;
function inoise(seed, x, range) {
  const i = x >> 8, f = x & 255;
  const a = hash(seed, i >>> 0, 0) % range, b = hash(seed, (i + 1) >>> 0, 0) % range;
  const s = tr(f * f * (768 - 2 * f) / 65536);
  return a + tr((b - a) * s / 256);
}
export function dreamFrame(ms) {
  const T = 240000, SHORE = 40, LEN = 46, TY = 33;
  const pass = Math.floor(ms / T), tms = ms % T, seed = hash(pass, 0x5EA, 1);
  const dusk = 16 - tr(tms * 13 / T);
  const fade = tms < 6000 ? tr(tms * 16 / 6000) : tms > T - 6000 ? tr((T - tms) * 16 / 6000) : 16;
  const farShift = tr(tms / 160), nearShift = tr(tms / 70), far = new Int16Array(W), near = new Int16Array(W);
  for (let x = 0; x < W; x++) {
    const fx = tr((x + farShift) * 256 / 22), nx = tr((x + nearShift) * 256 / 15);
    far[x] = 14 + inoise(seed, fx, 14) + inoise((seed + 7) >>> 0, fx * 3, 4);
    near[x] = 24 + inoise((seed + 1) >>> 0, nx, 12) + inoise((seed + 9) >>> 0, nx * 4, 3);
  }
  const tt = (tms + 20000) % 40000, trainX = tt < 16000 ? tr(tt * (W + LEN + 20) / 16000) - 10 : -10000;
  const train = (x, y) => {
    const back = trainX - LEN;
    if (x < back || x > trainX || y > TY || y < TY - 6) return -1;
    if (y === TY - 6 && (x === back || x === trainX)) return -1;
    if (y === TY && ((x - back) % 15) < 2) return -1;
    if (y >= TY - 4 && y <= TY - 3) { const k = (x - back) % 15; if (k >= 3 && k <= 12 && k % 3 !== 0) return 11; }
    if (x === trainX && y === TY - 2) return 15;
    return 1;
  };
  const above = (x, y) => {
    if (x < 0) x = 0; if (x >= W) x = W - 1;
    let v = tr(y * y * 9 * dusk / (SHORE * SHORE * 16));
    if (dusk < 9 && y < 20) {
      const h = hash(seed, (x + tr(tms / 160)) >>> 0, y);
      if (h % 157 === 0) v = (h >>> 12) % 3 + 2 + (((tr(tms / 700) + h) >>> 0) % 7 === 0 ? 2 : 0);
    }
    if (y >= far[x]) v = tr(5 * dusk / 16) + 1;
    if (y >= near[x]) v = 1;
    if (y >= 27) {
      const d = inoise((seed + 3) >>> 0, tr((x * 256 + tms * 2) / 18), 6) + inoise((seed + 4) >>> 0, tr((x * 256 + tms * 3) / 7), 3);
      const fog = tr((d - 2 - tr((SHORE - y) / 2)) * dusk / 16);
      if (fog > v) v = fog;
    }
    const t = train(x, y);
    if (t >= 0) v = t;
    return v < 0 ? 0 : v > 15 ? 15 : v;
  };
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    if (y <= SHORE) { for (let x = 0; x < W; x++) out[y * W + x] = (above(x, y) * fade) >> 4; continue; }
    const my = 2 * SHORE - y, ripple = (hash(seed, y, tr(tms / 240)) % 3) - 1;
    for (let x = 0; x < W; x++) {
      let v = above(x + ripple * (tr((y - SHORE) / 5) + 1), my);
      v = tr(v * 2 / 3);
      if (hash(seed, (x * 64 + y) >>> 0, tr(tms / 300)) % 900 === 0) v += 4;
      out[y * W + x] = ((v > 15 ? 15 : v) * fade) >> 4;
    }
  }
  return out;
}

// ------------------------------------------------------------------ running the learner's JavaScript
/** before running: every for/while loop gets a counter, so a loop that never ends stops kindly */
export function guard(code) {
  const stop = ` if (++__g.n > __g.max) throw new Error('a loop went round and round and never ended (or this frame does far too much): is something counting the wrong way?');`;
  let out = '', i = 0;
  const n = code.length;
  while (i < n) {
    const c = code[i], d = code[i + 1];
    if (c === '/' && d === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? n : j; out += code.slice(i, e); i = e; continue; }
    if (c === '/' && d === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += code.slice(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; } out += code.slice(i, j + 1); i = j + 1; continue; }
    const m = /^(?:for|while)\s*\(/.exec(code.slice(i, i + 16));
    if (m && !/[\w$.]/.test(code[i - 1] || '')) {
      let j = i + m[0].length, depth = 1;
      while (j < n && depth) { if (code[j] === '(') depth++; else if (code[j] === ')') depth--; j++; }
      let k = j; while (k < n && (code[k] === ' ' || code[k] === '\t')) k++;
      if (code[k] === '{') { out += code.slice(i, k + 1) + stop; i = k + 1; continue; }
      out += code.slice(i, j); i = j; continue;
    }
    out += c; i++;
  }
  return out;
}

/** the words a program can use without making them (they work like the ones you write in lesson 1) */
export function tools(screen, prints = []) {
  const p = screen.px;
  const set = (x, y, v) => { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && x < W && y >= 0 && y < H) p[y * W + x] = v; };
  const get = (x, y) => { x = Math.floor(x); y = Math.floor(y); return x >= 0 && x < W && y >= 0 && y < H ? level(p[y * W + x]) : 0; };
  const line = (x0, y0, x1, y1, v = 15) => {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let k = 0; k < 1000; k++) {
      set(x0, y0, v);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  const box = (x, y, w, h, v = 15) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, v); };
  const rect = (x, y, w, h, v = 15) => { line(x, y, x + w - 1, y, v); line(x, y + h - 1, x + w - 1, y + h - 1, v); line(x, y, x, y + h - 1, v); line(x + w - 1, y, x + w - 1, y + h - 1, v); };
  const circle = (cx, cy, r, v = 15) => { for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) if (Math.abs(Math.hypot(x - cx, y - cy) - r) < 0.5) set(x, y, v); };
  const disk = (cx, cy, r, v = 15) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(x, y, v); };
  const clear = (v = 0) => p.fill(v);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const print = (...a) => { if (prints.length < 60) prints.push(a.map(x => (typeof x === 'object' && x ? JSON.stringify(x) : String(x))).join(' ')); };
  return { W, H, screen, set, get, clear, line, rect, box, circle, disk, hash, rand, smooth, BAYER, dither, clamp, print };
}
export const WORDS = Object.keys(tools({ px: new Float64Array(1) }));

/** JavaScript's messages, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  let v;
  if ((v = m.match(/Can't find variable: (\w+)|(\w+) is not defined/))) return `I don't know "${v[1] || v[2]}". Is it spelled the same everywhere (capitals count)? Did you make it with let first?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|Cannot read propert|Cannot set propert/.test(m)) return m + ': something here is empty (undefined). A list index past the end?';
  return m;
}
const lineOf = (e, base = 3) => {
  const l = e && e.line ? e.line - base : +((String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1]) - base;
  return l > 0 ? l : undefined;
};

/** make a running copy of a program: { screen, frame(i) } or { error, line } */
export function instance(code, prints = []) {
  const screen = { w: W, h: H, px: new Float64Array(W * H) };
  const t = tools(screen, prints);
  const g = { n: 0, max: 5e6 };
  let make;
  try {
    make = new Function(...Object.keys(t), '__g', '"use strict"; {\n' + guard(code) + '\n;return typeof draw === "function" ? draw : null }');
  } catch (e) { return { error: friendly(e), line: lineOf(e) }; }
  let draw;
  try { draw = make(...Object.values(t), g); } catch (e) { return { error: friendly(e), line: lineOf(e) }; }
  g.max = 3e6;
  return {
    screen, hasDraw: !!draw,
    frame(i) {
      if (!draw) return;
      g.n = 0;
      draw(screen, i);
    },
    snap() { const s = new Uint8Array(W * H), p = screen.px; for (let k = 0; k < s.length; k++) s[k] = level(p[k]); return s; },
  };
}

/** run code for frames 0..n-1 and keep every frame (as levels 0..15): what the checks read */
export function runProgram(code, { frames = 60 } = {}) {
  const prints = [];
  const it = instance(code, prints);
  const res = { code, prints, frames: [], ok: true };
  if (it.error) return Object.assign(res, { ok: false, error: it.error, line: it.line, output: prints.join('\n') });
  const t0 = Date.now();
  try {
    for (let i = 0; i < frames; i++) { it.frame(i); res.frames.push(it.snap()); if (Date.now() - t0 > 20000) throw new Error('drawing took more than 20 seconds: something in draw is far too slow'); }
  } catch (e) { Object.assign(res, { ok: false, error: friendly(e) + ` (in frame ${res.frames.length})`, line: lineOf(e) }); }
  res.msPerFrame = res.frames.length ? (Date.now() - t0) / res.frames.length : 0;
  res.noDraw = !it.hasDraw;
  const f0 = res.frames[0];
  res.output = [...prints, res.ok ? `✓ drew ${res.frames.length} frames` + (f0 ? ` · frame 0 has ${count(f0)} lit pixels, ${greys(f0)} greys` : '') + (res.noDraw ? ' (no draw function: one still picture)' : '') : ''].filter(Boolean).join('\n');
  return res;
}

// ------------------------------------------------------------------ frames printed by C
/** "F <bytes>" lines, then 64 lines of 128 hex digits per frame; or P2 PGMs. -> { frames, bytes } */
export function parseFrames(text) {
  const frames = [], src = String(text || '');
  let bytes = 0, rows = [];
  for (const raw of src.split('\n')) {
    const l = raw.trim();
    let m;
    if ((m = l.match(/^F\s+(\d+)$/))) { bytes = +m[1]; rows = []; continue; }
    if (/^[0-9a-fA-F]{128}$/.test(l)) {
      rows.push(l);
      if (rows.length === H) { const f = new Uint8Array(W * H); rows.forEach((r, y) => { for (let x = 0; x < W; x++) f[y * W + x] = parseInt(r[x], 16); }); frames.push(f); rows = []; }
    } else rows = [];
  }
  if (!frames.length && /(^|\n)P2\s/.test(src)) {
    const tok = src.replace(/#.*$/gm, '').split(/\s+/).filter(Boolean);
    for (let i = 0; i < tok.length; i++) {
      if (tok[i] !== 'P2') continue;
      const w = +tok[i + 1], h = +tok[i + 2], max = +tok[i + 3] || 15;
      if (w !== W || h !== H) continue;
      const f = new Uint8Array(W * H);
      for (let k = 0; k < W * H; k++) f[k] = level((+tok[i + 4 + k] || 0) * 15 / max);
      frames.push(f); i += 3 + W * H;
    }
  }
  return { frames, bytes };
}

/** clang's messages -> { line, error, lines } */
export function clangProblem(errors) {
  const all = [];
  const re = /(?:^|[\s/])main\.c:(\d+):(\d+): (error|warning|fatal error): (.*)$/gm;
  let m;
  while ((m = re.exec(String(errors || '')))) all.push({ line: +m[1], kind: m[3], msg: m[4] });
  const errs = all.filter(e => e.kind !== 'warning');
  const kind = msg => {
    let x;
    if ((x = msg.match(/use of undeclared identifier '(\w+)'/))) return `I don't know "${x[1]}". Spelled the same everywhere, and made above this line?`;
    if ((x = msg.match(/(?:call to undeclared function|implicit declaration of function) '(\w+)'/))) return `C doesn't know a function called "${x[1]}": a spelling slip, or a missing #include?`;
    if (/expected ';'/.test(msg)) return 'A semicolon is missing: in C every instruction ends with ;';
    if (/expected '\}'/.test(msg)) return 'A { never got its closing }.';
    if (/expected '\)'/.test(msg)) return 'A ( never got its closing ).';
    return msg;
  };
  const first = errs[0] || all[0];
  if (!first) return { error: 'It didn\'t compile: ' + String(errors || '').split('\n').filter(Boolean).slice(0, 3).join(' / ') };
  return { line: first.line, error: `line ${first.line}: ` + kind(first.msg), lines: errs.slice(0, 6).map(e => [e.line, kind(e.msg)]) };
}

/** compile and run C through ww.api('c.run') with oled.h, and read the frames it printed */
export async function runOledC(api, code) {
  const r = await api('c.run', { code, lang: 'c', mode: 'main', includes: ['tracks/pixels/sim'] });
  if (!r || r.ok === undefined) return { ok: false, frames: [], error: 'the Mac didn\'t answer' };
  if (r.stage === 'compile') return { ok: false, stage: 'compile', frames: [], code, ...clangProblem(r.errors), output: String(r.errors || '').replace(/\/[^\s:]*\/main\.c/g, 'main.c').split('\n').slice(0, 14).join('\n') };
  const { frames, bytes } = parseFrames(r.stdout);
  const text = String(r.stdout || '').split('\n').filter(l => !/^[0-9a-fA-F]{128}$/.test(l.trim()) && !/^F \d+$/.test(l.trim())).join('\n').trim();
  const res = { ok: !!r.ok, stage: 'run', frames, bytes, stdout: r.stdout || '', code };
  res.output = (text ? text.slice(0, 3000) + '\n' : '') + (frames.length ? `✓ ${frames.length} frame${frames.length === 1 ? '' : 's'}` + (bytes ? ` · framebuffer ${bytes.toLocaleString('en')} bytes` : '') : 'no frames printed') + (r.stderr ? '\n' + String(r.stderr).slice(0, 800) : '');
  if (r.timedOut) res.error = 'It ran for 10 seconds without finishing: is there a loop that never ends?';
  else if (!r.ok) res.error = r.status > 128 || r.status < 0 ? 'The program crashed. Often that\'s writing past the end of an array.' : 'main gave back ' + r.status;
  return res;
}

// ------------------------------------------------------------------ what checks read
export const px = (f, x, y) => (f && x >= 0 && x < W && y >= 0 && y < H ? f[y * W + x] : 0);
export function count(f, test = v => v > 0, x0 = 0, y0 = 0, x1 = W - 1, y1 = H - 1) {
  let n = 0; if (!f) return 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (test(f[y * W + x], x, y)) n++;
  return n;
}
export function diff(a, b, y0 = 0, y1 = H - 1) { let n = 0; if (!a || !b) return -1; for (let i = y0 * W; i < (y1 + 1) * W; i++) if (a[i] !== b[i]) n++; return n; }
export function centroid(f, min = 1) {
  let sx = 0, sy = 0, n = 0;
  if (f) for (let i = 0; i < f.length; i++) if (f[i] >= min) { sx += i % W; sy += Math.floor(i / W); n++; }
  return n ? { x: sx / n, y: sy / n, n } : { x: -1, y: -1, n: 0 };
}
export const greys = f => (f ? new Set(f).size : 0);
export function mean(f, y0 = 0, y1 = H - 1) { let s = 0; for (let i = y0 * W; i < (y1 + 1) * W; i++) s += f[i]; return s / ((y1 - y0 + 1) * W); }
/** per column: the first row (from y0) whose value passes test, or -1 */
export function tops(f, test, y0 = 0, y1 = H - 1) {
  const out = [];
  for (let x = 0; x < W; x++) { let t = -1; for (let y = y0; y <= y1; y++) if (test(f[y * W + x])) { t = y; break; } out.push(t); }
  return out;
}
/** how far b is a's curve slid left: the s in -range..range for which a[x + s] matches b[x] best */
export function bestShift(a, b, range = 30) {
  let best = 0, err = Infinity;
  for (let s = -range; s <= range; s++) {
    let e = 0, n = 0;
    for (let x = 0; x < W; x++) { const u = a[x + s], v = b[x]; if (u === undefined || u < 0 || v < 0) continue; e += Math.abs(u - v); n++; }
    if (n > 20 && e / n < err) { err = e / n; best = s; }
  }
  return best;
}
