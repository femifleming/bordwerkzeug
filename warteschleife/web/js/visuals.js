// canvas visualizers. The canvas must get its size from CSS; the backing store follows it times devicePixelRatio.
export const VISUALS = ['spectrogram', 'bars', 'meters', 'scope', 'tunnel', 'board', 'ridges', 'flow'];

const INFO = {
  spectrogram: 'a scrolling waterfall of pitch over time, with the live spectrum at its edge.',
  bars: 'ninety-six columns of square cells with falling peak caps and a dim reflection.',
  meters: 'stereo level, peak hold, clipping, stereo correlation and the last minute of loudness.',
  scope: 'the left and right waveforms beside a vectorscope that shows the stereo width.',
  tunnel: 'rectangles born in the centre carry the spectrum outwards.',
  board: 'a departure board whose flaps grow denser with the energy of each band.',
  ridges: 'the recent spectrum stacked line behind line.',
  flow: 'a field of squares that breathes with the bands and ripples on the beat.',
};

const BG = '#0d0d0c', FB = '#1a1917', FA = '#252321', INK = '#e9e5dc', DIM = '#716c66', ORANGE = '#f2a71d', RED = '#e5484d';
const HAIR = 'rgba(233,229,220,.13)';
const HUES = ['#a95a49', '#c4813d', '#c2a24d', '#7e9266', '#5b8787', '#7b7f9d'];
const FREQS = [[50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k']];
const fpos = hz => Math.log(hz / 30) / Math.log(16000 / 30);

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
function ramp(stops, e) {
  let i = 1;
  while (i < stops.length - 1 && e > stops[i][0]) i++;
  const [a, ca] = stops[i - 1], [b, cb] = stops[i];
  return mix(ca, cb, clamp((e - a) / (b - a)));
}
// table[hue 0..5][level 0..31]; in 'orange' every hue row is the same ramp.
function makeTable(name) {
  return HUES.map(h => {
    const hue = rgb(h), bg = rgb(BG);
    const stops = name === 'signal'
      ? [[0, bg], [.18, rgb(FA)], [.55, mix(bg, hue, .7)], [.82, hue], [1, mix(hue, rgb(INK), .65)]]
      : [[0, bg], [.18, rgb(FA)], [.42, rgb(DIM)], [.72, rgb(ORANGE)], [1, rgb(INK)]];
    return Array.from({ length: 32 }, (_, i) => {
      const c = ramp(stops, i / 31);
      return { c, css: `rgb(${c})` };
    });
  });
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return [c, c.getContext('2d')];
}

export class Visuals {
  constructor(el) {
    this.el = el;
    this.ctx = el.getContext('2d', { alpha: false });
    this.name = VISUALS[0];
    this.pal = 'orange';
    this.table = makeTable(this.pal);
    this.isCalm = false;
    this.b = new Float32Array(96);
    this.wl = new Float32Array(256); this.wr = new Float32Array(256);
    this.l = this.r = this.pl = this.pr = -60;
    this.beat = this.t = this.quiet = 0;
    this.frame = null; this.fedAt = -1e9; this.last = 0; this.raf = 0; this.running = false;
    this.tick = this.tick.bind(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    document.fonts?.load('10px Plex').then(() => this.redraw(), () => {});
  }

  set(name) { if (VISUALS.includes(name)) { this.name = name; this.redraw(); } }
  palette(name) { this.pal = name === 'signal' ? 'signal' : 'orange'; this.table = makeTable(this.pal); this.redraw(); }
  calm(on) { this.isCalm = !!on; this.redraw(); }
  info(name) { return INFO[name] || ''; }

  feed(f) {
    this.frame = f;
    this.fedAt = performance.now();
    if (f.l > -59 || f.r > -59 || f.bands.some(x => x > 5)) this.wake();
  }
  start() { this.running = true; this.wake(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.stop(); this.ro.disconnect(); }

  wake() {
    this.quiet = 0;
    if (this.running && !this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
  }
  // forget the picture's own state (caches, trails) and paint once, even while stopped or at rest.
  redraw() {
    this.s = {};
    this.paint(0);
    this.wake();
  }
  resize() {
    const d = this.d = window.devicePixelRatio || 1;
    const w = Math.round(this.el.clientWidth * d), h = Math.round(this.el.clientHeight * d);
    if (w === this.el.width && h === this.el.height && this.s) return;
    this.el.width = this.w = w; this.el.height = this.h = h;
    this.redraw();
  }

  tick(ts) {
    this.raf = 0;
    if (!this.running) return;
    if ((window.devicePixelRatio || 1) !== this.d) this.resize();
    const dt = this.last ? clamp((ts - this.last) / 1000, 0, .05) : 1 / 60;
    this.last = ts;
    this.ease(dt);
    const still = !(this.l > -59 || this.r > -59 || this.b.some(x => x > .02));
    this.quiet = still ? this.quiet + dt : 0;
    const rest = this.quiet > 5;
    this.paint(dt, rest);
    if (!rest && !this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  ease(dt) {
    const live = this.live = performance.now() - this.fedAt < 250;
    const f = live ? this.frame : null;
    const up = 1 - Math.exp(-dt / .015), down = 1 - Math.exp(-dt / .13);
    const go = (a, b) => a + (b - a) * (b > a ? up : down);
    for (let i = 0; i < 96; i++) this.b[i] = go(this.b[i], f ? f.bands[i] / 255 : 0);
    for (const k of ['l', 'r', 'pl', 'pr']) this[k] = go(this[k], f ? clamp(f[k], -60, 0) : -60);
    const w = 1 - Math.exp(-dt / .02);
    for (let i = 0; i < 256; i++) {
      this.wl[i] += ((f ? f.wl[i] / 127 : 0) - this.wl[i]) * w;
      this.wr[i] += ((f ? f.wr[i] / 127 : 0) - this.wr[i]) * w;
    }
    if (f) { this.beat = f.beat; this.t = f.t; }
  }

  paint(dt, rest = false) {
    if (!this.w || !this.h) return;
    this.dt = dt; this.rest = rest;
    this.ctx.imageSmoothingEnabled = false;
    DRAW[this.name](this, this.s, this.ctx);
  }

  // f: position on the frequency axis 0..1, e: energy 0..1
  cell(f, e) { return this.table[clamp(f * 6 | 0, 0, 5)][clamp(e * 31 | 0, 0, 31)]; }
  col(f, e) { return this.cell(f, e).css; }
  band(f) { // interpolated band value at frequency position f
    const x = clamp(f) * 95, i = x | 0, j = Math.min(95, i + 1);
    return this.b[i] + (this.b[j] - this.b[i]) * (x - i);
  }
  clear(c = BG) { this.ctx.fillStyle = c; this.ctx.fillRect(0, 0, this.w, this.h); }
  box(x, y, w, h, c, g = this.ctx) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  text(s, x, y, c = DIM, align = 'left', size = 9, weight = 400, g = this.ctx) {
    g.font = `${weight} ${size * this.d}px Plex, ui-monospace, monospace`;
    g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(s, Math.round(x), Math.round(y));
  }
}

const DRAW = {
  spectrogram(v, s, g) {
    const { w, h, d } = v, small = h < 200 * d;
    const left = 26 * d, bottom = small ? 0 : 16 * d, side = Math.round(Math.min(130 * d, w * .15));
    const pw = Math.max(1, w - left - side - 3 * d), ph = Math.max(1, h - bottom);
    if (!s.c) {
      [s.c, s.g] = canvas(pw, ph);
      s.g.fillStyle = BG; s.g.fillRect(0, 0, pw, ph);
      [s.col, s.cg] = canvas(1, ph);
      s.img = s.g.createImageData(1, ph);
      s.x = 0; s.acc = 0; s.peak = new Float32Array(96);
      v.clear();
    }
    s.acc += v.live ? v.dt * 60 * d : 0;
    let n = s.acc | 0;
    s.acc -= n;
    if (n) {
      const px = s.img.data;
      for (let y = 0; y < ph; y++) {
        const f = 1 - y / ph, c = v.cell(f, v.band(f) ** 1.5).c;
        px[y * 4] = c[0]; px[y * 4 + 1] = c[1]; px[y * 4 + 2] = c[2]; px[y * 4 + 3] = 255;
      }
      // through a one-pixel canvas: writing pixels straight into the big one re-uploads all of it
      s.cg.putImageData(s.img, 0, 0);
      while (n--) { s.g.drawImage(s.col, s.x, 0); s.x = (s.x + 1) % pw; }
    }
    g.drawImage(s.c, s.x, 0, pw - s.x, ph, left, 0, pw - s.x, ph);
    if (s.x) g.drawImage(s.c, 0, 0, s.x, ph, left + pw - s.x, 0, s.x, ph);
    v.box(0, 0, left, h, BG); v.box(left, ph, w - left, bottom, BG); v.box(left + pw, 0, w - left - pw, ph, BG);
    let lastY = 1e9;
    for (const [hz, label] of FREQS) {
      const y = ph * (1 - fpos(hz));
      if (lastY - y < 11 * d) continue;
      lastY = y;
      v.box(left, y, pw, 1, HAIR); v.box(left - 3 * d, y, 3 * d, d, DIM);
      v.text(label, left - 5 * d, y, DIM, 'right');
    }
    if (!small) for (let sec = 0; sec * 60 * d < pw - 30 * d; sec += 5) {
      const x = left + pw - sec * 60 * d;
      v.box(x - d, ph, d, 4 * d, DIM);
      v.text(sec ? `-${sec}s` : 'now', x - 3 * d, ph + 9 * d, DIM, 'right');
    }
    const x0 = left + pw + 3 * d, row = ph / 96;
    for (let i = 0; i < 96; i++) {
      s.peak[i] = Math.max(v.b[i], s.peak[i] - v.dt * .3);
      const y = Math.round(ph - (i + 1) * row), rh = Math.max(1, Math.round(ph - i * row) - y - (row > 3 ? d : 0));
      v.box(x0, y, v.b[i] * side, rh, v.col(i / 96, .3 + v.b[i] * .65));
      if (s.peak[i] > .02) v.box(x0 + s.peak[i] * (side - 2 * d), y, 2 * d, rh, INK);
    }
  },

  bars(v, s, g) {
    const { w, h, d } = v;
    if (!s.lit) {
      const cw = Math.max(2, Math.floor(w / 96)), gap = Math.max(1, Math.round(cw * .2));
      const label = h < 200 * d ? 0 : 16 * d;
      const rows = Math.max(1, Math.floor((h - label) * .72 / cw)), low = Math.max(0, Math.floor((h - label - rows * cw) / cw));
      const x0 = Math.floor((w - cw * 96) / 2), y0 = Math.floor((h - (rows + low) * cw - label) / 2);
      Object.assign(s, { cw, gap, rows, low, x0, y0, label, mid: y0 + rows * cw, cap: new Float32Array(96), fall: new Float32Array(96) });
      // pre-render every cell off, lit and reflected once; a frame is then just column slices.
      const sheet = (n, colour) => {
        const [c, cg] = canvas(cw * 96, n * cw);
        for (let i = 0; i < 96; i++) for (let j = 0; j < n; j++) v.box(i * cw, j * cw, cw - gap, cw - gap, colour(i / 96, j), cg);
        return c;
      };
      s.off = sheet(rows, () => FB);
      s.lit = sheet(rows, (f, j) => v.col(f, .42 + .58 * ((rows - 1 - j) / rows) ** 1.3));
      s.dim = low ? sheet(low, (f, j) => v.col(f, .42 - .28 * j / low)) : null;
    }
    const { cw, rows, low, x0, y0, mid, label } = s;
    v.clear();
    g.drawImage(s.off, x0, y0);
    for (let i = 0; i < 96; i++) {
      const e = v.b[i], n = Math.round(e * rows), x = x0 + i * cw;
      if (n) g.drawImage(s.lit, i * cw, (rows - n) * cw, cw, n * cw, x, y0 + (rows - n) * cw, cw, n * cw);
      const m = s.dim ? Math.round(e * low) : 0;
      if (m) g.drawImage(s.dim, i * cw, 0, cw, m * cw, x, mid + label, cw, m * cw);
      if (e >= s.cap[i]) { s.cap[i] = e; s.fall[i] = -.25; }
      else { s.fall[i] += v.dt * 1.4; s.cap[i] = Math.max(0, s.cap[i] - Math.max(0, s.fall[i]) * v.dt); }
      const top = Math.round(s.cap[i] * rows);
      if (top) v.box(x, mid - top * cw, cw - s.gap, Math.max(1, (cw - s.gap) / 2), INK);
    }
    if (label) {
      for (const [hz, t] of FREQS) v.text(t, x0 + fpos(hz) * cw * 96, mid + label / 2 - d, DIM, 'center');
      for (const db of [0, -12, -24, -36]) v.text(String(db), x0 + 2 * d, mid - (1 + db / 60) * rows * cw + 6 * d, DIM);
    }
  },

  meters(v, s) {
    const { w, h, d } = v;
    if (!s.hist) Object.assign(s, { hist: [], acc: 0, hold: [-60, -60], age: [0, 0], clip: [0, 0], corr: 0 });
    const small = h < 220 * d, pad = (small ? 5 : 16) * d, lab = 14 * d;
    const big = w > 560 * d && !small, read = big ? 150 * d : 0;
    const bx = pad + lab, bw = w - bx - pad - read - 14 * d, top = h * (small ? .56 : .5);
    const bh = (top - pad - (small ? 10 * d : 26 * d)) / 2;
    const N = clamp(Math.floor(bw / (5 * d)), 20, 120), step = bw / N, seg = Math.max(1, step - Math.max(1, d * 1.5));
    const colour = db => db > -3 ? RED : v.pal === 'signal' ? v.col((db + 60) / 60, .82) : db > -18 ? ORANGE : '#8e8982';
    v.clear();
    [[v.l, v.pl, 'l'], [v.r, v.pr, 'r']].forEach(([rms, peak, name], c) => {
      if (peak >= s.hold[c]) { s.hold[c] = peak; s.age[c] = 0; }
      else if ((s.age[c] += v.dt) > 1.5 || v.rest) s.hold[c] = v.rest ? -60 : Math.max(-60, s.hold[c] - v.dt * 24);
      s.clip[c] = v.rest ? 0 : peak > -.4 ? 2 : Math.max(0, s.clip[c] - v.dt);
      const y = pad + c * (bh + (small ? 10 : 26) * d);
      for (let i = 0; i < N; i++) {
        const db = -60 + 60 * (i + .5) / N, x = bx + i * step;
        v.box(x, y, seg, bh * .68, db <= rms ? colour(db) : db > -3 ? '#2b1718' : FB);
        v.box(x, y + bh * .76, seg, bh * .24, db <= peak ? (db > -3 ? RED : DIM) : FB);
      }
      if (s.hold[c] > -59) v.box(bx + (s.hold[c] + 60) / 60 * (bw - 3 * d), y, 3 * d, bh, s.hold[c] > -3 ? RED : INK);
      v.box(bx + bw + 4 * d, y, 9 * d, bh, s.clip[c] ? RED : FA);
      v.text(name, pad, y + bh / 2, DIM, 'left', 11);
      if (big) {
        v.text(rms > -59.5 ? rms.toFixed(1) : '−∞', w - pad - 44 * d, y + bh / 2, INK, 'right', Math.min(30, bh / d * .7), 300);
        v.text(s.hold[c] > -59.5 ? s.hold[c].toFixed(1) : '−∞', w - pad, y + bh / 2, s.hold[c] > -3 ? RED : DIM, 'right', 11);
      }
    });
    if (!small) {
      for (const db of [-60, -48, -36, -24, -18, -12, -6, -3, 0]) {
        const x = bx + (db + 60) / 60 * bw;
        v.box(Math.min(x, bx + bw - d), pad + bh + 3 * d, d, 4 * d, DIM);
        v.text(String(db), x, pad + bh + 14 * d, db > -3 ? RED : DIM, db === -60 ? 'left' : db === 0 ? 'right' : 'center');
      }
      v.text('clip', bx + bw + 4 * d, pad + bh + 14 * d, DIM, 'left', 8);
      if (big) { v.text('rms', w - pad - 44 * d, pad + bh + 14 * d, DIM, 'right'); v.text('peak db', w - pad, pad + bh + 14 * d, DIM, 'right'); }
    }
    // correlation of the current window: +1 mono, 0 wide, -1 out of phase
    let lr = 0, ll = 0, rr = 0;
    for (let i = 0; i < 256; i++) { lr += v.wl[i] * v.wr[i]; ll += v.wl[i] ** 2; rr += v.wr[i] ** 2; }
    const now = ll * rr > 1e-4 ? lr / Math.sqrt(ll * rr) : 0;
    s.corr = v.rest ? 0 : s.corr + (now - s.corr) * Math.min(1, v.dt * 8);
    const cy = top + (small ? 3 : 8) * d, ch = (small ? 4 : 10) * d;
    const M = N % 2 ? N : N + 1, mid = M >> 1, at = Math.round(mid + s.corr * mid);
    for (let i = 0; i < M; i++) {
      const on = i >= Math.min(at, mid) && i <= Math.max(at, mid);
      v.box(bx + i * bw / M, cy, Math.max(1, bw / M - 1.5 * d), ch, i === at ? INK : on ? (s.corr < 0 ? RED : ORANGE) : FB);
    }
    if (!small) {
      v.text('-1 out', bx, cy + ch + 9 * d); v.text('correlation ' + s.corr.toFixed(2), bx + bw / 2, cy + ch + 9 * d, DIM, 'center');
      v.text('mono +1', bx + bw, cy + ch + 9 * d, DIM, 'right');
    }
    // loudness over the last minute, ten samples a second
    s.acc += v.live ? v.dt : 0;
    if (s.acc >= .1) { s.acc %= .1; s.hist.push([Math.max(v.l, v.r), Math.max(v.pl, v.pr)]); if (s.hist.length > 600) s.hist.shift(); }
    const hy = cy + ch + (small ? 4 : 22) * d, hx = bx, hw = w - hx - pad, hh = h - hy - (small ? 3 : 18) * d;
    if (hh < 4 * d) return;
    v.box(hx, hy, hw, hh, FB);
    for (const db of [-12, -24, -36, -48]) {
      const y = hy - db / 60 * hh;
      v.box(hx, y, hw, 1, HAIR);
      if (hh > 90 * d) v.text(String(db), hx - 3 * d, y, DIM, 'right', 8);
    }
    s.hist.forEach(([rms, peak], i) => {
      const x = hx + hw - (s.hist.length - i) * hw / 600, y = hy + hh * -rms / 60;
      v.box(x, y, Math.max(1, hw / 600 - (hw > 1200 * d ? d : 0)), hy + hh - y, colour(rms));
      v.box(x, hy + hh * -peak / 60, Math.max(1, hw / 600), d, peak > -.4 ? RED : DIM);
    });
    if (!small) [['-60s', 0, 'left'], ['-30s', .5, 'center'], ['loudness  now', 1, 'right']].forEach(([t, p, a]) => v.text(t, hx + p * hw, h - 9 * d, DIM, a));
  },

  scope(v, s, g) {
    const { w, h, d } = v, small = h < 200 * d, pad = (small ? 3 : 14) * d;
    const side = Math.round(Math.min(h - pad * 2, w * .42)), sx = w - side - pad, sy = Math.round((h - side) / 2);
    const ww = sx - pad * 2;
    if (!s.c) { [s.c, s.g] = canvas(side, side); s.g.fillStyle = BG; s.g.fillRect(0, 0, side, side); s.old = []; s.acc = 0; }
    v.clear();
    s.acc += v.dt;
    if (s.acc > .06) { s.acc = 0; s.old.unshift([v.wl.slice(), v.wr.slice()]); s.old.length = Math.min(s.old.length, 3); }
    if (v.rest) { s.old = []; s.g.fillStyle = BG; s.g.fillRect(0, 0, side, side); }
    const trace = (a, mid, amp, colour, thick) => {
      let prev = mid - a[0] * amp;
      for (let i = 0; i < 256; i++) {
        const x = pad + Math.round(i * ww / 256), x2 = pad + Math.round((i + 1) * ww / 256), y = mid - a[i] * amp;
        v.box(x, Math.min(prev, y), Math.max(1, x2 - x), Math.abs(y - prev) + thick, colour);
        prev = y;
      }
    };
    [v.wl, v.wr].forEach((a, c) => {
      const mid = Math.round(h * (c ? .74 : .26)), amp = h * .22;
      for (let i = 0; i <= 20; i++) v.box(pad + i * ww / 20, mid - amp, 1, amp * 2, FB);
      v.box(pad, mid, ww, 1, HAIR);
      // energy of the trace itself as a dim body behind the line
      for (let i = 0; i < 256; i += 2) v.box(pad + i * ww / 256, mid - Math.abs(a[i]) * amp, Math.max(1, ww / 128 - d), Math.abs(a[i]) * amp * 2, FA);
      for (let k = s.old.length - 1; k >= 0; k--) trace(s.old[k][c], mid, amp, v.col(c * .5 + .1, .45 - k * .1), d);
      trace(a, mid, amp, v.col(c * .5 + .1, c ? 1 : .75), 2 * d);
      v.text(c ? 'right' : 'left', pad + 2 * d, mid - amp + 5 * d);
    });
    const q = s.g, half = side / 2, dot = Math.max(1, Math.round((small ? 1.5 : 2.5) * d));
    q.fillStyle = `rgba(13,13,12,${Math.min(1, v.dt * 9)})`; q.fillRect(0, 0, side, side);
    if (!v.rest) for (let i = 0; i < 255; i++) for (let k = 0; k < 1; k += .25) {
      const l = v.wl[i] + (v.wl[i + 1] - v.wl[i]) * k, r = v.wr[i] + (v.wr[i + 1] - v.wr[i]) * k;
      const x = (r - l) * .5, y = (l + r) * .5, e = Math.hypot(x, y);
      q.fillStyle = v.col(Math.abs(x) * 3, .55 + e * .7);
      q.fillRect(Math.round(half + x * side * .66), Math.round(half - y * side * .48), dot, dot);
    }
    g.drawImage(s.c, sx, sy);
    for (let i = 0; i <= side; i += 7 * d) { v.box(sx + i, sy + half, d, d, DIM); v.box(sx + half, sy + i, d, d, DIM); }
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      v.box(sx + x * (side - 8 * d), sy + y * (side - d), 8 * d, d, DIM);
      v.box(sx + x * (side - d), sy + y * (side - 8 * d), d, 8 * d, DIM);
    }
    if (!small) {
      v.text('mono', sx + half + 5 * d, sy + 7 * d); v.text('l', sx + 3 * d, sy + half - 8 * d); v.text('r', sx + side - 3 * d, sy + half - 8 * d, DIM, 'right');
    }
  },

  tunnel(v, s, g) {
    const { w, h, d } = v, W = Math.max(1, Math.round(w / d)), H = Math.max(1, Math.round(h / d));
    if (!s.c) { [s.c, s.g] = canvas(W, H); s.g.fillStyle = BG; s.g.fillRect(0, 0, W, H); s.rings = []; s.wait = 0; s.n = 0; }
    const q = s.g, cx = W / 2, cy = H / 2;
    // r: half size as a fraction of the picture, vals: 12 band values from bass to treble
    const ring = (r, vals, dim, odd) => {
      const rx = r * cx, ry = r * cy, n = 24;
      for (let k = 0; k < n; k++) {
        const j = Math.abs(k - 11.5) | 0, e = vals[odd ? 11 - j : j], f = (odd ? 11 - j : j) / 12;
        const t = Math.max(1, Math.round(e * e * Math.min(cy, 14 + r * cy * .22)));
        q.fillStyle = v.col(f, (.28 + e * .72) * dim);
        const x = Math.round(cx - rx + k * 2 * rx / n), bw = Math.max(1, Math.round(2 * rx / n) - 2);
        const y = Math.round(cy - ry + k * 2 * ry / n), bh = Math.max(1, Math.round(2 * ry / n) - 2);
        q.fillRect(x, Math.round(cy - ry - t), bw, t); q.fillRect(x, Math.round(cy + ry), bw, t);
        q.fillRect(Math.round(cx - rx - t), y, t, bh); q.fillRect(Math.round(cx + rx), y, t, bh);
      }
    };
    const vals = (from = 0) => Array.from({ length: 12 }, (_, i) => v.b[Math.min(95, from + i * 8 + 3)]);
    if (v.isCalm || v.rest) {
      q.fillStyle = BG; q.fillRect(0, 0, W, H);
      const now = vals();
      for (let k = 1; k <= 6; k++) ring(k * .14, now.map((e, i) => v.rest ? 0 : e * (.45 + .55 * now[(i + k * 2) % 12])), 1, k & 1);
      s.rings = [];
    } else {
      const z = 1 + v.dt * 1.5;
      q.imageSmoothingEnabled = false;
      q.drawImage(s.c, cx - cx * z, cy - cy * z, W * z, H * z);
      q.fillStyle = `rgba(13,13,12,${Math.min(1, v.dt * 17)})`; q.fillRect(0, 0, W, H);
      s.wait -= v.dt;
      if (s.wait <= 0 && v.live) {
        s.wait = v.beat ? 30 / v.beat : .24;
        s.rings.push({ r: .03, vals: vals(), odd: s.n++ & 1 });
      }
      for (const o of s.rings) { o.r *= 1 + v.dt * .85; ring(o.r, o.vals, Math.min(1, .55 + o.r), o.odd); }
      s.rings = s.rings.filter(o => o.r < 1.25);
      ring(.03, vals(), 1, 0);
    }
    g.drawImage(s.c, 0, 0, w, h);
  },

  board(v, s, g) {
    const { w, h, d } = v, RAMP = ' ·:-=+x*%&#▮';
    if (!s.cur) {
      const small = h < 200 * d;
      const cw = Math.round(clamp(w / d / 80, 7, 16) * d), ch = Math.round(cw * (small ? 1.25 : 1.4));
      const cols = Math.floor((w - 8 * d) / cw), rows = Math.max(3, Math.floor((h - 8 * d) / ch) - 2);
      Object.assign(s, { cw, ch, cols, rows, x0: Math.floor((w - cols * cw) / 2), y0: Math.floor((h - (rows + 2) * ch) / 2), cur: new Map(), acc: 0, atlas: new Map() });
      v.clear();
    }
    s.acc += v.dt;
    const step = v.isCalm ? .12 : .035, flip = s.acc >= step;
    if (flip) s.acc = 0;
    else if (v.dt) return;
    const { cw, ch, cols, rows, x0, y0 } = s;
    const tile = (ch_, colour) => {
      const key = ch_ + colour;
      let t = s.atlas.get(key);
      if (!t) {
        const [c, q] = canvas(cw, ch);
        v.box(0, 0, cw, ch, BG, q); v.box(0, 0, cw - d, ch - d, FB, q);
        if (ch_ === '▮') v.box(cw * .2, ch * .16, cw * .55, ch * .66, colour, q);
        else v.text(ch_, (cw - d) / 2, ch / 2, colour, 'center', cw / d * .95, 500, q);
        v.box(0, (ch - d) / 2, cw - d, Math.max(1, d / 2), BG, q); // hinge
        s.atlas.set(key, t = c);
      }
      return t;
    };
    // show glyph index `to` of `set` in a cell, flapping forward through the set to get there
    const put = (col, row, set, to, colour) => {
      const k = row * cols + col, old = s.cur.get(k) || { i: -1, c: '' };
      let i = old.i < 0 || v.isCalm || v.rest || !v.dt ? to : old.i;
      if (i !== to) i = (i + Math.min(2, (to - i + set.length) % set.length)) % set.length;
      if (i === old.i && colour === old.c) return;
      s.cur.set(k, { i, c: colour });
      g.drawImage(tile(set[i], colour), x0 + col * cw, y0 + row * ch);
    };
    const write = (text, row, colour) => {
      const abc = ' abcdefghijklmnopqrstuvwxyz0123456789:.-';
      for (let c = 0; c < cols; c++) put(c, row, abc, Math.max(0, abc.indexOf(text[c] || ' ')), colour);
    };
    for (let c = 0; c < cols; c++) {
      const f = c / Math.max(1, cols - 1), e = v.band(f), top = Math.round(e * rows);
      for (let j = 0; j < rows; j++) {
        const under = top - j; // cells below the tip of this column
        const to = under <= 0 ? 0 : under === 1 ? 11 : clamp(Math.round(e * 13 - under / rows * 6), 1, 10);
        put(c, rows - j, RAMP, to, under === 1 ? v.col(f, .72 + e * .28) : v.col(f, .34 + j / rows * .55));
      }
    }
    const mmss = `${v.t / 60 | 0}:${String(v.t % 60 | 0).padStart(2, '0')}`;
    const head = ` band ${cols > 40 ? 'level   ' : ''}${v.beat ? Math.round(v.beat) + ' bpm' : '--- bpm'}`;
    write(head.padEnd(cols - mmss.length - 1) + mmss, 0, INK);
    const foot = Array(cols).fill(' ');
    let free = 0;
    for (const [hz, t] of FREQS) {
      const c = Math.round(fpos(hz) * (cols - 1) - t.length / 2);
      if (c >= free && c + t.length <= cols) { foot.splice(c, t.length, ...t); free = c + t.length + 1; }
    }
    write(foot.join(''), rows + 1, DIM);
  },

  ridges(v, s, g) {
    const { w, h, d } = v, small = h < 200 * d;
    const N = clamp(Math.floor(h / (13 * d)), 9, 40), every = v.isCalm ? .4 : .1;
    if (!s.hist) { s.hist = []; s.acc = 0; s.flat = new Float32Array(96); }
    s.acc += v.live || v.quiet ? v.dt : 0;
    if (s.acc >= every) { s.acc %= every; s.hist.unshift(v.b.slice()); s.hist.length = Math.min(s.hist.length, N); }
    if (v.rest) s.hist = [];
    v.clear();
    const bottom = (small ? 4 : 20) * d, amp = h * .24, dy = (h - bottom - amp - 3 * d) / N, pad = (small ? 3 : 28) * d;
    const slide = v.isCalm || v.rest ? 0 : s.acc / every;
    for (let i = N; i >= 0; i--) {
      const vals = (i ? s.hist[i - 1] : v.b) || s.flat, age = i ? (i - 1 + slide) / N : 0;
      const inset = pad + age * w * .2, y = Math.round(h - bottom - (i ? (i - 1 + slide + 1) * dy : 0)), sw = (w - 2 * inset) / 96;
      const x = k => Math.round(inset + k * sw), top = k => Math.round(y - vals[k] ** 1.6 * amp * (1 - age * .45));
      // occlude what is behind, then draw the stepped crest
      g.beginPath(); g.moveTo(x(0), y + 2 * d);
      for (let k = 0; k < 96; k++) { g.lineTo(x(k), top(k)); g.lineTo(x(k + 1), top(k)); }
      g.lineTo(x(96), y + 2 * d); g.fillStyle = i ? BG : FB; g.fill();
      const t = i ? 1 : Math.max(2, 2 * d), lw = i && i < 4 ? Math.max(1, d) : i ? Math.max(1, d / 2 | 0) : t;
      let colour = '';
      g.beginPath();
      for (let k = 0; k < 96; k++) {
        const a = top(k), next = v.col(k / 96, i ? .82 - age * .52 : .72 + vals[k] * .28);
        if (next !== colour) { g.fill(); g.beginPath(); g.fillStyle = colour = next; }
        g.rect(x(k), a, x(k + 1) - x(k), lw);
        if (k) { const b = top(k - 1); g.rect(x(k), Math.min(a, b), lw, Math.abs(a - b) + lw); }
      }
      g.fill();
      if (!small && i > 1 && i % 10 === 1) v.text(`-${((i - 1) * every).toFixed(0)}s`, inset - 4 * d, y, DIM, 'right', 8);
    }
    if (!small) for (const [hz, t] of FREQS) v.text(t, pad + fpos(hz) * (w - 2 * pad), h - bottom / 2, DIM, 'center');
  },

  flow(v, s, g) {
    const { w, h, d } = v;
    const size = Math.max(8, Math.round(Math.max(8 * d, Math.min(w / 72, h / 30))));
    const cols = Math.ceil(w / size), rows = Math.ceil(h / size), x0 = (w - cols * size) / 2, y0 = (h - rows * size) / 2;
    if (!s.ripples) Object.assign(s, { ripples: [], time: 0, beat: 0 });
    let bass = 0, all = 0;
    for (let i = 0; i < 96; i++) { if (i < 16) bass += v.b[i] / 16; all += v.b[i] / 96; }
    if (!v.isCalm && !v.rest) {
      s.time += v.dt * (all * 2 + bass);
      if (v.live && v.beat && (s.beat += v.dt * v.beat / 60) >= 1) { s.beat %= 1; s.ripples.push({ r: 0, e: bass }); }
      for (const p of s.ripples) p.r += v.dt * 1.3;
      s.ripples = s.ripples.filter(p => p.r < 1.5);
    } else s.ripples = [];
    const t = s.time, bins = new Map();
    const add = (colour, x, y, a, b) => { let l = bins.get(colour); if (!l) bins.set(colour, l = []); l.push(x, y, a, b); };
    v.clear();
    for (let i = 0; i < cols; i++) {
      const u = (i + .5) / cols * 2 - 1, au = Math.abs(u), e = v.band(au);
      for (let j = 0; j < rows; j++) {
        const q = ((j + .5) / rows * 2 - 1) * rows / cols, dist = Math.hypot(u, q), qn = Math.abs((j + .5) / rows * 2 - 1);
        const wave = (Math.sin(u * 5 + t * 1.1 + Math.sin(q * 7 - t * .6)) + Math.sin(q * 11 - t * .9) + Math.sin(dist * 13 - t * 1.7)) / 6 + .5;
        let ripple = 0;
        for (const p of s.ripples) { const x = Math.abs(dist - p.r); if (x < .09) ripple = Math.max(ripple, (1 - x / .09) * p.e * (1 - p.r / 1.5)); }
        // the spectrum as a mirrored silhouette, woven into the plasma
        const inside = clamp((e * (.55 + wave * .75) - qn) * 3 + .5);
        const lvl = clamp(e * wave * .45 + inside * (.18 + e * .38) + wave ** 3 * (.12 + all * .9) + ripple * .6);
        const side = Math.max(Math.round(d), Math.round(size * clamp(.1 + lvl * .9 + ripple * .25, 0, .9)));
        const shift = v.isCalm ? 0 : Math.round(Math.sin(u * 9 + q * 6 + t * 2) * e * size * .45);
        const x = Math.round(x0 + i * size + (size - side) / 2), y = Math.round(y0 + j * size + (size - side) / 2) + shift;
        const colour = v.col(au, .2 + lvl * .8);
        if (side > size * .5 && wave > .62) { // hollow squares where the field crests
          const b = Math.max(1, Math.round(side * .18));
          add(colour, x, y, side, b); add(colour, x, y + side - b, side, b);
          add(colour, x, y + b, b, side - 2 * b); add(colour, x + side - b, y + b, b, side - 2 * b);
          if (lvl > .6) add(colour, x + 2 * b, y + 2 * b, side - 4 * b, side - 4 * b);
        } else add(colour, x, y, side, side);
      }
    }
    for (const [colour, l] of bins) {
      g.fillStyle = colour;
      for (let i = 0; i < l.length; i += 4) g.fillRect(l[i], l[i + 1], l[i + 2], l[i + 3]);
    }
  },
};
