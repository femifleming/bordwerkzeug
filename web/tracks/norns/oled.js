// The norns screen, in pure JavaScript (no DOM: node tests import it).
// A 128 x 64 framebuffer of levels 0..15. `Oled.cmd(line)` takes the draw commands the harness
// prints (clear, level, move, line, rect, circle, arc, stroke, fill, text, update...) and draws
// them roughly the way cairo does on norns, without anti-aliasing. `update` copies the drawing to
// the visible frame. The font is a simple 3x5 pixel font (norns uses 04B_03 and friends).

export const W = 128, H = 64;

// 3 x 5 glyphs: five rows, each a number 0..7 (4 = left pixel, 2 = middle, 1 = right)
const G = {
  A: '25755', B: '67576', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11153',
  K: '55655', L: '44447', M: '57755', N: '75555', O: '25552', P: '65644', Q: '25563', R: '65655', S: '34216', T: '72222',
  U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71122', 8: '75757', 9: '75716',
  ' ': '00000', '.': '00002', ',': '00024', ':': '02020', ';': '02024', '-': '00700', '+': '02720', '=': '07070', '_': '00007',
  '/': '11244', '\\': '44211', '(': '24442', ')': '42224', '[': '64446', ']': '31113', '!': '22202', '?': '61202', "'": '22000',
  '"': '55000', '#': '57575', '%': '41247', '*': '05250', '<': '12421', '>': '42124', '|': '22222', '&': '25357', '^': '25000',
  '~': '03600', '@': '25743', $: '36736', '{': '32623', '}': '62326', '`': '42000',
};
export function glyph(ch) { const g = G[ch] || G[ch.toUpperCase()] || G['?']; return [...g].map(Number); }
export const textWidth = s => Math.max(0, String(s).length * 4 - 1);

export class Oled {
  constructor() { this.back = new Uint8Array(W * H); this.front = new Uint8Array(W * H); this.reset(); this.frames = 0; }
  reset() {
    this.lv = 15; this.x = 0; this.y = 0; this.path = []; this.sub = null; this.scale = 1; this.lw = 1;
    this.texts = []; this.shown = { texts: [], rects: 0 }; this.rects = 0;
  }
  set(x, y, l = this.lv) { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && x < W && y >= 0 && y < H) this.back[y * W + x] = l; }
  /** one command line; gives back true when a frame was shown */
  cmd(line) {
    const sp = line.indexOf(' '), c = sp < 0 ? line : line.slice(0, sp), rest = sp < 0 ? '' : line.slice(sp + 1);
    const n = rest.split(' ').map(Number);
    switch (c) {
      case 'clear': this.back.fill(0); this.path = []; this.sub = null; this.texts = []; this.rects = 0; return false;
      case 'level': this.lv = Math.max(0, Math.min(15, Math.round(n[0]) || 0)); return false;
      case 'move': this.x = n[0]; this.y = n[1]; this.sub = null; return false;
      case 'move_rel': this.x += n[0]; this.y += n[1]; this.sub = null; return false;
      case 'line': case 'line_rel': {
        const [tx, ty] = c === 'line' ? n : [this.x + n[0], this.y + n[1]];
        if (!this.sub) { this.sub = { kind: 'poly', pts: [[this.x, this.y]] }; this.path.push(this.sub); }
        this.sub.pts.push([tx, ty]); this.x = tx; this.y = ty; return false;
      }
      case 'close': if (this.sub) this.sub.closed = true; return false;
      case 'rect': this.path.push({ kind: 'rect', x: n[0], y: n[1], w: n[2], h: n[3] }); this.sub = null; this.x = n[0]; this.y = n[1]; this.rects++; return false;
      case 'circle': this.path.push({ kind: 'arc', x: n[0], y: n[1], r: n[2], a1: 0, a2: Math.PI * 2 }); this.sub = null; return false;
      case 'arc': this.path.push({ kind: 'arc', x: n[0], y: n[1], r: n[2], a1: n[3], a2: n[4] }); this.sub = null; return false;
      case 'stroke': this.stroke(); return false;
      case 'fill': this.fill(); return false;
      case 'line_width': this.lw = Math.max(1, Math.round(n[0]) || 1); return false;
      case 'font_size': this.scale = Math.max(1, Math.floor((n[0] || 8) / 8)); return false;
      case 'text': case 'text_right': case 'text_center': this.text(rest, c); return false;
      case 'update': this.front.set(this.back); this.frames++; this.shown = { texts: this.texts.slice(), rects: this.rects }; return true;
    }
    return false;
  }
  line(x0, y0, x1, y1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy, guard = 0;
    for (;;) {
      for (let a = 0; a < this.lw; a++) for (let b = 0; b < this.lw; b++) this.set(x0 + a, y0 + b);
      if ((x0 === x1 && y0 === y1) || guard++ > 600) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  arcPts(p) {
    const pts = [], steps = Math.max(12, Math.ceil(Math.abs(p.a2 - p.a1) * p.r * 1.5));
    for (let i = 0; i <= steps; i++) { const a = p.a1 + (p.a2 - p.a1) * i / steps; pts.push([p.x + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r]); }
    return pts;
  }
  stroke() {
    for (const p of this.path) {
      if (p.kind === 'rect') {
        const x0 = Math.round(p.x), y0 = Math.round(p.y), x1 = x0 + Math.round(p.w) - 1, y1 = y0 + Math.round(p.h) - 1;
        this.line(x0, y0, x1, y0); this.line(x1, y0, x1, y1); this.line(x1, y1, x0, y1); this.line(x0, y1, x0, y0);
      } else {
        const pts = p.kind === 'arc' ? this.arcPts(p) : p.pts;
        for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (p.closed) this.line(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]);
      }
    }
    this.path = []; this.sub = null;
  }
  fill() {
    for (const p of this.path) {
      if (p.kind === 'rect') {
        let x0 = Math.round(p.x), y0 = Math.round(p.y), w = Math.round(p.w), h = Math.round(p.h);
        if (w < 0) { x0 += w; w = -w; } if (h < 0) { y0 += h; h = -h; }
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) this.set(x, y);
      } else this.poly(p.kind === 'arc' ? this.arcPts(p) : p.pts);
    }
    this.path = []; this.sub = null;
  }
  poly(pts) {                               // even-odd scanline fill, sampled at pixel centres
    if (pts.length < 3) { for (let i = 1; i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); return; }
    const ys = pts.map(p => p[1]), top = Math.max(0, Math.floor(Math.min(...ys))), bot = Math.min(H - 1, Math.ceil(Math.max(...ys)));
    for (let y = top; y <= bot; y++) {
      const cy = y + 0.5, xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + (cy - ay) / (by - ay) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this.set(x, y);
    }
  }
  text(s, how) {
    const sc = this.scale, w = textWidth(s) * sc;
    let x = Math.round(this.x);
    if (how === 'text_right') x -= w; else if (how === 'text_center') x -= Math.floor(w / 2);
    const y = Math.round(this.y) - 5 * sc;                  // the baseline is y: letters sit just above it
    [...s].forEach((ch, i) => {
      const g = glyph(ch);
      for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (g[r] & (4 >> b))
        for (let a = 0; a < sc; a++) for (let d = 0; d < sc; d++) this.set(x + (i * 4 + b) * sc + a, y + r * sc + d);
    });
    this.texts.push({ x, y: Math.round(this.y), s, level: this.lv });
    if (how === 'text') this.x += w + sc;
  }
  /** the frame a C program printed: 64 lines of 128 hex digits */
  static fromHex(rows) {
    const fb = new Uint8Array(W * H);
    rows.slice(0, H).forEach((r, y) => { for (let x = 0; x < W && x < r.length; x++) fb[y * W + x] = parseInt(r[x], 16) || 0; });
    return fb;
  }
}

/** facts about a frame, for checks */
export function stats(fb) {
  let lit = 0; const levels = new Set();
  for (const v of fb) if (v) { lit++; levels.add(v); }
  return { lit, levels: levels.size, max: levels.size ? Math.max(...levels) : 0 };
}
export const at = (fb, x, y) => fb[y * W + x];
export const rowLit = (fb, y) => { let n = 0; for (let x = 0; x < W; x++) if (fb[y * W + x]) n++; return n; };
export function diff(a, b) { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; }
