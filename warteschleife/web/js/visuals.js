import { shader, kit } from './gl.js';
// canvas visualizers. The canvas must get its size from CSS; the backing store follows it times devicePixelRatio.
export const VISUALS = ['spectrogram', 'bars', 'tunnel', 'board', 'ridges', 'flow',
  'alchemy', 'battery', 'ambience', 'plenoptic', 'spikes', 'particles', 'kaleidoscope'];

const INFO = {
  spectrogram: 'a scrolling waterfall of pitch over time, with the live spectrum at its edge.',
  bars: 'ninety-six columns of square cells with falling peak caps and a dim reflection.',
  tunnel: 'rectangles born in the centre carry the spectrum outwards.',
  board: 'a departure board whose flaps grow denser with the energy of each band.',
  ridges: 'the recent spectrum stacked line behind line.',
  flow: 'a field of squares that breathes with the bands and ripples on the beat.',
  alchemy: 'the waveform bent into rosettes that leave a trail as they grow.',
  battery: 'rings charged by the bands, stirred towards the middle line from both sides.',
  ambience: 'slow veils, one for each part of the spectrum, above and below the horizon.',
  plenoptic: 'every band is a ray from the centre, and older rays keep flying outwards.',
  spikes: 'a star whose points are the loudest bands.',
  particles: 'sparks thrown up by the bass, falling the same way on both sides.',
  kaleidoscope: 'twelve mirrored sectors of the same moving shapes.',
};

// ground, two raised grounds, quiet text, accent, text; then one hue per sixth of the spectrum if the bands are told apart by colour
const GROUND = ['#0d0d0c', '#1a1917', '#252321', '#716c66', '#f2a71d', '#e9e5dc'];
const COLOURS = {
  orange: GROUND, signal: [...GROUND, ['#a95a49', '#c4813d', '#c2a24d', '#7e9266', '#5b8787', '#7b7f9d']],
  ember: ['#0f0807', '#20100d', '#3a1712', '#8f6a5e', '#ee5a2a', '#ffe3bd'], ocean: ['#060c12', '#0e1a24', '#12303f', '#5f7f8f', '#2fb3c9', '#e2f6f2'],
  neon: ['#0a0812', '#17132a', '#241d42', '#7d74a3', '#ff4fa3', '#f4f0ff', ['#ff3f7f', '#ff8a3c', '#e8e04a', '#3fe08a', '#39b8ff', '#a66bff']],
  ice: ['#0b0e12', '#171c23', '#242d38', '#74808f', '#a9cdf2', '#ffffff'], forest: ['#090d09', '#141c14', '#1f3021', '#6d8168', '#8fc25a', '#eff3d8'],
  spectrum: ['#08070c', '#14121f', '#221d38', '#7a7396', '#ff8a3c', '#fff6ec', ['#e0245e', '#ff6b2c', '#ffc62e', '#22c58b', '#1e9bff', '#8a4dff']],
  patina: ['#0a0907', '#1d150f', '#3a2a20', '#7d6a55', '#a7a583', '#e6e3c4', ['#3b2418', '#6d5a3c', '#8d8a5e', '#b08a86', '#86a19a', '#c9c39a']],
  alchemy: ['#050812', '#0c1530', '#17275a', '#6b7fa8', '#37d6c8', '#f3fbff', ['#2440d8', '#1f8fff', '#22d6c9', '#5fe08a', '#d9c34a', '#c04be0']],
  oil: ['#0a080c', '#1b1420', '#33223a', '#86738a', '#d6a24a', '#fff3dc', ['#3b1f6e', '#8c2a7c', '#d8495a', '#e8a13c', '#6fae6a', '#1f7f8c']],
  dusk: ['#0a0710', '#1c1026', '#38194a', '#8f6f93', '#ff7a59', '#ffeadb', ['#4a1e78', '#a02c86', '#e8456b', '#ff7a4d', '#ffb45c', '#6f7fe0']],
  mono: ['#0c0c0c', '#1a1a1a', '#272727', '#767676', '#c4c4c4', '#ffffff'],
};
export const PALETTES = Object.keys(COLOURS);
let [BG, FB, FA, DIM, ORANGE, INK, HUES] = GROUND;
const RED = '#e5484d', HAIR = 'rgba(233,229,220,.13)';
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
// table[hue 0..5][level 0..31]; without hues every row is the same ramp.
// shortcut: the colours belong to the module, so two pictures on one page share a palette; move them into the class when that has to differ
function makeTable(name) {
  [BG, FB, FA, DIM, ORANGE, INK, HUES] = COLOURS[name];
  return (HUES || Array(6).fill(ORANGE)).map(h => {
    const hue = rgb(h), bg = rgb(BG);
    const stops = HUES
      ? [[0, bg], [.18, rgb(FA)], [.55, mix(bg, hue, .7)], [.82, hue], [1, mix(hue, rgb(INK), .65)]]
      : [[0, bg], [.18, rgb(FA)], [.42, rgb(DIM)], [.72, rgb(ORANGE)], [1, rgb(INK)]];
    return Array.from({ length: 32 }, (_, i) => {
      const c = ramp(stops, i / 31);
      return { c, css: `rgb(${c})` };
    });
  });
}

const mixHex = (a, b) => mix(rgb(a), rgb(b), .5);
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return [c, c.getContext('2d')];
}

/** bass to 150 Hz, low mids to 800, high mids to 4000, highs: of the 96 bands. KICKS: how fast a kick falls, the least time between two */
const FOUR = [[0, 24], [24, 50], [50, 75], [75, 96]], KICKS = [[.16, .24], [.14, .18], [.1, .14], [.06, .09]], EXACT = new Set(['spectrogram', 'bars']);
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
    this.low = this.mid = this.high = this.level = this.hit = 0; this.top = [.3, .3, .3, .3, .4]; this.floor = [0, 0, 0, 0, 0]; this.was = new Float32Array(96); this.flux = .02; this.gap = 9; this.four = [0, 0, 0, 0]; this.kick = [0, 0, 0, 0]; this.walk = [0, 0, 0, 0]; this.rise = [.02, .02, .02, .02]; this.since = [9, 9, 9, 9]; this.morph = { on: false, way: 'by itself', length: 20, pool: null }; this.M = null; this.song = null; this.host = null;
    this.frame = null; this.fedAt = -1e9; this.last = 0; this.raf = 0; this.running = false;
    this.tick = this.tick.bind(this);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    document.fonts?.load('10px Plex').then(() => this.redraw(), () => {});
  }

  set(name) { if (!DRAW[name]) name = VISUALS[0]; if (name === this.name && this.s && this.shown === name) return; this.name = name; this.M = null; this.enter(); this.redraw(); }
  /** a picture may bring HTML of its own: draw.enter(host) when it is shown, draw.leave() when it goes */
  enter(on = true) { const next = on && this.running ? this.name : null; if (next === this.shown) return; if (this.shown) try { DRAW[this.shown]?.leave?.(); } catch (e) { console.error(e); } this.shown = next; if (next && this.host) try { DRAW[next].enter?.(this.host); } catch (e) { console.error(e); } }
  palette(name) { name = COLOURS[name] ? name : 'orange'; if (name === this.pal && this.dressed) return; this.pal = name; this.dressed = true; this.table = makeTable(this.pal); this.redraw(); }
  calm(on) { if (this.isCalm === !!on) return; this.isCalm = !!on; this.redraw(); }
  info(name) { return INFO[name] || ''; }

  feed(f) {
    this.frame = f;
    this.fedAt = performance.now();
    if (f.l > -59 || f.r > -59 || f.bands.some(x => x > 5)) this.wake();
  }
  start() { this.running = true; this.enter(); this.wake(); }
  stop() { this.running = false; this.enter(false); cancelAnimationFrame(this.raf); this.raf = 0; }
  destroy() { this.stop(); this.ro.disconnect(); }

  wake() {
    this.quiet = 0;
    if (this.running && !this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
  }
  // forget the picture's own state (caches, trails) and paint once, even while stopped or at rest.
  redraw() {
    this.s = {}; this.M = null; this.bad = '';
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
    this.hear(dt, f);
  }

  // four bands, each by itself: four (0..1 against its own loudest of the last half minute), kick (1 when that band alone gains energy, then falls), walk (time that only
  // passes while the band sounds). low, mid, high, level and hit are made of these; hit is the bass, and any band when there has been no bass drum for three seconds
  hear(dt, f) {
    const of = (a, b) => { let n = 0; for (let i = a; i < b; i++) n += this.b[i]; return n / (b - a); }, now = [...FOUR.map(([a, b]) => of(a, b)), of(0, 96)];
    now.forEach((x, i) => { this.top[i] = Math.max(x, .22, this.top[i] * Math.exp(-dt / 25)); this.floor[i] = Math.min(x, this.floor[i] + (x - this.floor[i]) * dt / 6); });
    // loud music hardly moves on a dB scale, so most of the value is where it stands between its own quiet and loud
    const y = now.map((x, i) => { const t = this.top[i], f = this.floor[i]; return clamp(x / t * .35 + (x - f) / Math.max(.12, t - f) * .65 * Math.min(1, x * 5)); });
    for (let i = 0; i < 4; i++) { this.four[i] = y[i]; this.kick[i] *= Math.exp(-dt / KICKS[i][0]); this.since[i] += dt; this.walk[i] = (this.walk[i] + dt * y[i] * (this.isCalm ? .3 : 1)) % 4000; }
    this.low = y[0]; this.mid = (y[1] + y[2]) / 2; this.high = y[3]; this.level = y[4];
    this.hit *= Math.exp(-dt / .12); if (!f) return;
    const up = FOUR.map(([a, b]) => { let n = 0; for (let i = a; i < b; i++) { const x = f.bands[i] / 255; n += Math.max(0, x - this.was[i]); this.was[i] = x; } return n / (b - a); }); if (!up.some((n) => n)) return;   // the same reading as last time
    up.forEach((n, i) => {
      if (n > this.rise[i] * 2.8 + .03 && this.since[i] > KICKS[i][1]) { const k = clamp(.5 + (n - this.rise[i] * 2.8) * 4); this.kick[i] = Math.max(this.kick[i], k); if (!i || this.since[0] > 3) this.hit = Math.max(this.hit, k); this.since[i] = 0; }
      this.rise[i] += (n - this.rise[i]) * .06;
    });
  }
  /** the palette as 256 pixels, dark to light, for the shaders */
  strip() {
    const stops = (HUES ? [BG, FA, ...HUES, INK] : [BG, FA, DIM, ORANGE, mixHex(ORANGE, INK), INK]).map((c) => typeof c === 'string' ? rgb(c) : c), out = new Uint8Array(1024).fill(255), n = stops.length - 1;
    for (let i = 0; i < 256; i++) { const x = i / 255 * n, k = Math.min(n - 1, x | 0); mix(stops[k], stops[k + 1], x - k).forEach((c, j) => { out[i * 4 + j] = c; }); } return out;
  }
  /** two pictures at once, each on its own canvas, put together by MERGE. Every way shows only the first at 0 and only the second at 1,
   *  so nothing jumps when the way or the partner changes; it lingers in between and waits for a hit to finish. */
  merge(dt) {
    const o = this.morph, all = (o.pool?.length ? o.pool : everything()).filter(mixes), any = (not) => { const l = all.filter((n) => !not.includes(n)); return l.length ? l[Math.random() * l.length | 0] : VISUALS.find((n) => mixes(n) && !not.includes(n)); };
    const k = Math.min(1, 1000 / this.w), W = Math.max(2, Math.round(this.w * k)), H = Math.max(2, Math.round(this.h * k)), side = (name) => { const [c, g] = canvas(W, H), v = Object.create(this); return Object.assign(v, { direct: !!DRAW[name].error, tex: null, el: c, ctx: g, w: W, h: H, d: this.d * k, name, s: {} }); };
    let m = this.M; if (!m || m.w !== W || m.h !== H) m = this.M = { w: W, h: H, a: side(mixes(this.name) ? this.name : any([])), x: 0, s: {}, n: 0 };
    const way = () => WAYS.includes(o.way) ? o.way : ((l) => l[Math.random() * l.length | 0])(WAYS.filter((w) => w !== m.way && !PLAIN.includes(w)));
    if (!m.b) { m.b = side(any([m.a.name])); m.way = way(); this.onmorph?.(); }
    // the first and last fifth pass quickly, the middle slowly
    const go = dt / Math.max(4, o.length), wait = m.x >= .8 && !m.end; if (wait) { m.n += dt; if (this.hit > .7 || m.n > 5) m.end = true; } else m.x += m.end ? dt / 1.6 * .2 : m.x < .2 ? dt / 2 * .2 : go * .6;
    if (this.isCalm) m.x = Math.min(m.x, .8);
    if (m.x >= 1) { m.a = m.b; m.a.shown = false; m.b = side(any([m.a.name])); m.x = m.n = 0; m.end = false; m.way = way(); this.onmorph?.(); }
    const x = m.x < .2 ? m.x * 1.75 : m.x < .8 ? .35 + (m.x - .2) * .5 : .65 + (m.x - .8) * 1.75;
    const slow = !m.a.direct && !m.b.direct, turn = m.turn = !m.turn;   // a 2D canvas is slow to hand to the shader: two of them take turns
    for (const v of [m.a, m.b]) { v.due = (v.due || 0) + dt; v.skip = slow && v.shown && turn === (v === m.a); if (v.skip) continue; v.shown = !v.direct; v.dt = v.due; v.due = 0; v.rest = this.rest; v.ctx.imageSmoothingEnabled = false; v.ctx.globalAlpha = 1; DRAW[v.name](v, v.s, v.ctx); }
    MERGE(this, m.s, this.ctx, { A: m.a.tex ? m.a : m.a.skip ? { still: 1 } : m.a.el, B: m.b.tex ? m.b : m.b.skip ? { still: 1 } : m.b.el, M: clamp(x), WAY: WAYS.indexOf(m.way) });
  }
  /** what is morphing now: {a, b, way} */
  get pair() { return this.M?.b ? { a: this.M.a.name, b: this.M.b.name, way: this.M.way } : null; }

  paint(dt, rest = false) {
    if (!this.w || !this.h) return;
    this.dt = dt; this.rest = rest;
    this.ctx.imageSmoothingEnabled = false;
    try { this.morph.on && mixes(this.name) ? this.merge(dt) : DRAW[this.name](this, this.s, this.ctx); this.lean(); }
    catch (e) { if (this.bad !== this.name) console.error(this.name, e); this.bad = this.name; this.clear(); this.text(`${this.name}: ${e.message}`, this.w / 2, this.h / 2, DIM, 'center', 12); }
  }

  /** a picture without a shader gets its size from the bass and its light from the highs here; the measuring ones stay exact */
  lean() {
    const st = this.el.style, on = !this.morph.on && !DRAW[this.name].error && !DRAW[this.name].enter && !EXACT.has(this.name) && !this.rest, k = this.isCalm ? .3 : 1;
    st.scale = on ? (1 + k * (.03 * this.four[0] + .04 * this.kick[0])).toFixed(4) : ''; st.filter = on ? `brightness(${(1 + k * (.12 * this.four[3] + .3 * this.kick[3])).toFixed(3)})` : '';
  }
  // f: position on the frequency axis 0..1, e: energy 0..1
  cell(f, e) { return this.table[EXACT.has(this.name) ? clamp(f * 6 | 0, 0, 5) : (clamp(f * 6 | 0, 0, 5) + (this.walk[2] * .6 + this.kick[2] | 0)) % 6][clamp(e * 31 | 0, 0, 31)]; }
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

// The older pictures live on in a feedback loop: each frame is the last one, a little larger, turned and fainter, with something new on top.
// Only the right half is computed; the left is its reflection. Returns the context to draw into, origin in the middle, one unit = half the height.
function trail(v, s, zoom, fade, turn = 0) {
  const W = Math.min(900, v.w), H = Math.max(1, Math.round(W * v.h / Math.max(1, v.w)));
  if (!s.c) { [s.c, s.g] = canvas(W, H); [s.c2, s.g2] = canvas(W, H); s.g.fillStyle = BG; s.g.fillRect(0, 0, W, H); }
  [s.c, s.c2, s.g, s.g2] = [s.c2, s.c, s.g2, s.g];
  const q = s.g, n = v.dt * 60;
  q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.fillStyle = BG; q.fillRect(0, 0, W, H);
  if (!v.isCalm && !v.rest) for (const side of [1, -1]) {
    q.save(); q.translate(W / 2, H / 2); q.scale(side, 1); q.beginPath(); q.rect(-.5, -H, W, H * 2); q.clip();
    q.rotate(turn * n); q.scale(zoom ** n, zoom ** n); q.globalAlpha = fade ** n; q.drawImage(s.c2, -W / 2, -H / 2); q.restore();
  }
  q.translate(W / 2, H / 2); q.scale(H / 2, H / 2); q.lineJoin = q.lineCap = 'round';
  return q;
}
const show = (v, s, g) => g.drawImage(s.c, 0, 0, v.w, v.h);
const both = (q, fn) => { for (const side of [1, -1]) { q.save(); q.scale(side, 1); fn(); q.restore(); } };
const bassOf = v => { let n = 0; for (let i = 0; i < 16; i++) n += v.b[i] / 16; return n; };
const clockOf = (v, s, speed = 1) => s.time = (s.time || 0) + (v.isCalm || v.rest ? 0 : v.dt * speed * (.45 + 1.1 * v.four[1]));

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
      v.box(x0, y, v.b[i] * side, rh, v.col(i / 96, .15 + v.b[i] * .25));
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

  alchemy(v, s, g) {
    const bass = bassOf(v), t = clockOf(v, s, .3 + bass), q = trail(v, s, 1.022 + bass * .02, .95, .003);
    for (let k = 0; k < 3; k++) {
      const petals = [3, 5, 8][k], base = [.2, .42, .66][k] * (.8 + bass * .5), wave = k % 2 ? v.wr : v.wl;
      q.strokeStyle = v.col(k / 3 + .1, .55 + v.band(k / 3 + .1) * .45); q.lineWidth = .008 + bass * .014;
      both(q, () => {
        q.beginPath();
        for (let i = 0; i <= 128; i++) {
          const a = i / 128 * Math.PI, ends = Math.sin(a);   // the sample fades out at the seam, so both halves meet
          const rad = base * (1 + .28 * Math.cos(a * petals + Math.sin(t + k) * 2) * ends + wave[i] * .9 * ends);
          q.lineTo(Math.sin(a) * rad, -Math.cos(a) * rad);
        }
        q.stroke();
      });
    }
    show(v, s, g);
  },

  battery(v, s, g) {
    const bass = bassOf(v), t = clockOf(v, s, .4 + bass), q = trail(v, s, 1.008, .93, .012 + bass * .02);
    both(q, () => {
      for (let k = 0; k < 9; k++) {
        const f = k / 9, e = v.band(f + .05), rad = .12 + f * .85, a = t * (k % 2 ? 1 : -1) * (1.2 - f) + k;
        q.strokeStyle = v.col(f, .35 + e * .65); q.lineWidth = .012 + e * .06;
        q.beginPath(); q.arc(0, 0, rad * (.9 + bass * .2), a, a + .25 + e * 1.6); q.stroke();
        if (e > .45) { q.fillStyle = v.col(f, 1); q.beginPath(); q.arc(Math.cos(a) * rad, Math.sin(a) * rad, e * .035, 0, 7); q.fill(); }
      }
    });
    q.fillStyle = v.col(0, .5 + bass * .5); q.beginPath(); q.arc(0, 0, .03 + bass * .12, 0, 7); q.fill();
    show(v, s, g);
  },

  ambience(v, s, g) {
    const { w, h } = v, t = clockOf(v, s, .35); v.clear();
    g.save(); g.translate(w / 2, h / 2); g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 6; k++) {
      const f = k / 6, e = v.band(f + .08), top = [];
      for (let i = 0; i <= 48; i++) { const x = i / 48; top.push([x * w / 2, h * .5 * (.05 + e * .8) * (1 - x * x * .75) * (.62 + .38 * Math.sin(x * (4 + k * 1.7) + t * (1 + k * .23) + k))]); }
      g.globalAlpha = .2 + e * .22; g.fillStyle = v.col(f, .45 + e * .5); g.beginPath();
      for (const [sx, sy] of [[1, -1], [-1, 1]]) {   // round the outline once: right above, right below, left below, left above
        const a = top.map(([x, y]) => [x * sx, y * sy]), b = top.map(([x, y]) => [x * sx, -y * sy]);
        for (const p of a) g.lineTo(...p); for (const p of b.reverse()) g.lineTo(...p);
      }
      g.fill();
    }
    g.restore();
  },

  plenoptic(v, s, g) {
    const bass = bassOf(v), t = clockOf(v, s, .12 + bass * .2), q = trail(v, s, 1.045 + bass * .03, .94), n = 48;
    both(q, () => {
      for (let i = 0; i < n; i++) {
        const f = i / n, e = v.band(f), a = f * Math.PI + Math.sin(t) * .5 * Math.sin(f * Math.PI), from = .05 + bass * .06, to = from + e * e * .42;
        q.strokeStyle = v.col(f, .3 + e * .7); q.lineWidth = .006 + e * .018;
        q.beginPath(); q.moveTo(Math.sin(a) * from, Math.cos(a) * from); q.lineTo(Math.sin(a) * to, Math.cos(a) * to); q.stroke();
      }
    });
    show(v, s, g);
  },

  spikes(v, s, g) {
    const bass = bassOf(v), q = trail(v, s, .975, .86), n = 40;
    for (const [size, lvl] of [[1, .4], [.72, .68], [.4, .95]]) {
      q.fillStyle = v.col(.1, lvl); q.beginPath();
      for (let i = 0; i <= n * 4; i++) {
        const k = i <= n * 2 ? i : n * 4 - i, a = i / (n * 2) * Math.PI, e = v.band(k / (n * 2));
        const rad = size * (i % 2 ? .12 + bass * .14 : .14 + bass * .12 + e * 1.15);
        q.lineTo(Math.sin(a) * rad, Math.cos(a) * rad);
      }
      q.fill();
    }
    show(v, s, g);
  },

  particles(v, s, g) {
    const bass = bassOf(v), q = trail(v, s, 1.002, .9), live = !v.isCalm && !v.rest; s.p ||= [];
    s.slow = (s.slow || 0) + (bass - (s.slow || 0)) * Math.min(1, v.dt * 3);
    if (live) for (let i = 0; i < 2 + (bass > s.slow + .06 ? 14 : 0); i++) {
      const f = Math.random(), e = v.band(f); if (s.p.length < 420 && e > .12) s.p.push({ x: f * .06, y: .75, vx: f * 1.1 + Math.random() * .25, vy: -(.7 + e * 1.7) * (.6 + Math.random() * .5), f, e, n: 1 });
    }
    for (const p of s.p) { p.x += p.vx * v.dt; p.y += p.vy * v.dt; p.vy += 1.5 * v.dt; p.n -= v.dt * .45; } s.p = live ? s.p.filter(p => p.n > 0 && p.y < 1.1) : [];
    both(q, () => {
      for (const p of s.p) { q.fillStyle = v.col(p.f, .35 + p.n * .65); q.beginPath(); q.arc(p.x, p.y, .005 + p.e * .02 * p.n, 0, 7); q.fill(); }
      for (let i = 0; i < 48; i++) { const e = v.b[i * 2]; q.fillStyle = v.col(i / 48, .25 + e * .7); q.fillRect(i / 48 * v.w / v.h, .96 - e * .22, v.w / v.h / 60, .005 + e * .22); }
    });
    show(v, s, g);
  },

  kaleidoscope(v, s, g) {
    const { w, h } = v, t = clockOf(v, s, .25 + bassOf(v) * .6), R = Math.hypot(w, h) / 2, A = Math.PI / 6; v.clear();
    const [c, q] = s.c ? [s.c, s.g] : [s.c, s.g] = canvas(Math.min(640, R), Math.min(640, R) * Math.sin(A)); const k = c.width;
    q.fillStyle = BG; q.fillRect(0, 0, k, c.height);
    for (let i = 0; i < 16; i++) {
      const f = i / 16, e = v.band(f), x = k * (((f + t * .05 * (i % 3 + 1)) % 1)), y = c.height * (.5 + .5 * Math.sin(t * (1 + f) + i * 2)), size = k * (.03 + e * .2);
      q.fillStyle = v.col(f, .25 + e * .75); q.strokeStyle = v.col(f, .5 + e * .5); q.lineWidth = k * .006; q.beginPath();
      if (i % 3 === 0) q.arc(x, y, size, 0, 7); else { const n = 3 + i % 3; for (let j = 0; j < n; j++) q.lineTo(x + Math.cos(j / n * 6.283 + t) * size, y + Math.sin(j / n * 6.283 + t) * size); q.closePath(); }
      i % 2 ? q.fill() : q.stroke();
    }
    for (let i = 0; i < 12; i++) {
      g.save(); g.translate(w / 2, h / 2); g.rotate((i >> 1) * A * 2 - Math.PI / 2); if (i % 2) g.scale(1, -1);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(R * 1.2, -R * .002); g.lineTo(R * 1.2, R * 1.2 * Math.tan(A) + R * .002); g.closePath(); g.clip();
      g.drawImage(c, 0, 0, R * 1.001, R * 1.001 * c.height / k); g.restore();
    }
  },

};

// ---- pictures from other files join here: register('chrome', 'one line about it', (v, s, ctx) => {...}, 'album covers')
/** kaleidoscopes and mirrors live in one group, wherever they were made, so they can morph among themselves */
const MIRRORS = new Set(['kaleidoscope', 'cover glass', 'rose window', 'anemone', 'peacock acid', 'mirror howl']);
export const GROUPS = Object.fromEntries(VISUALS.map((n) => [n, MIRRORS.has(n) ? 'mirrors' : 'classic']));
/** what "all" means: every picture but the lyrics, which come only when chosen */
export const everything = () => VISUALS.filter((n) => GROUPS[n] !== 'lyrics');
export function register(name, info, draw, group = 'more') { if (!DRAW[name]) VISUALS.push(name); DRAW[name] = draw; INFO[name] = info; GROUPS[name] = MIRRORS.has(name) ? 'mirrors' : group; }
/** the colours of the chosen palette, as css colours, darkest first; HUES is a list */
export const tones = () => ({ BG, FB, FA, DIM, ORANGE, INK, HUES });

// ---- two pictures as one
export const WAYS = ['bend', 'light', 'bands', 'mirrors', 'melt', 'slices', 'trails', 'swap', 'difference', 'cells', 'swallow', 'lens', 'howlround', 'mirror howl', 'ooze', 'fever'];
/** still there to choose, but not taken by itself */
const PLAIN = ['slices', 'swap'];
const mixes = (n) => DRAW[n] && !DRAW[n].enter && !DRAW[n].solo && GROUPS[n] !== 'hydra';
/** can this picture take part in a morph */
export const canMix = (n) => !!mixes(n);
const MERGE = shader(kit + `
uniform sampler2D A, B; uniform float M; uniform int WAY;
vec3 a(vec2 u){ return clamp(texture(A, abs(mod(u + 1., 2.) - 1.)).rgb, 0., 1.); }
vec3 b(vec2 u){ return clamp(texture(B, abs(mod(u + 1., 2.) - 1.)).rgb, 0., 1.); }
vec2 at(vec2 p){ return vec2(p.x * R.y / R.x, p.y) * .5 + .5; }
vec3 back(vec2 p){ return texture(BEFORE, abs(mod(at(p) + 1., 2.) - 1.)).rgb; }
vec4 pic(vec2 p, vec2 uv){
  float k = sin(3.14159 * M), S = R.x / R.y, h = HIT * k; vec2 q = vec2(abs(p.x), p.y), p0 = p; float side = p.x < 0. ? -1. : 1.;
  // everything is poured first: no way of changing keeps a straight edge (the feedback ways, from 12, and slices do this for themselves or not at all)
  if (WAY < 12 && WAY != 5) { vec2 w = q; for (float i = 1.; i < 5.; i++) w += k * (.2 + .12 * LOW) / i * vec2(sin(i * 2.3 * w.y + T * .45 + i * 1.7), cos(i * 1.9 * w.x - T * .37 + i)); w += k * .16 * (vec2(fbm(q * 2.2 + T * .08), fbm(q * 2.2 + 7. - T * .07)) - .47); w.x = mix(q.x, w.x, smoothstep(0., .35, q.x)); q = vec2(abs(w.x), w.y); p = vec2(w.x * side, w.y); uv = at(p); }
  vec3 A0 = a(uv), B0 = b(uv), c;
  if (WAY == 0) { vec2 da = (B0.rg - B0.b) * .5 + .12 * lum(B0), db = (A0.rg - A0.b) * .5 + .12 * lum(A0); da.x *= side; db.x *= side; vec3 x = a(uv + da * k * (.5 + LOW)), y = b(uv - db * k * (.5 + MID)); c = mix(x, y, M) + x * y * k; }
  else if (WAY == 1) { float l = lum(a(uv + (B0.rg - .5) * .04 * k)); float w = smoothstep(0., .22, M * 1.22 - l + h * .12); c = mix(A0, B0, w) + tone(l + T * .1) * w * (1. - w) * 2. * k; }
  else if (WAY == 2) { float e = band(q.x / S), z = clamp(.25 + abs(p.y) * .75 + (.3 - e * .8) * k, 0., 1.); float w = smoothstep(0., .4, M * 1.4 - z); c = mix(a(uv + vec2(0, e * .15 * k * sign(p.y))), b(uv), w); }
  else if (WAY == 3) { float n = 5. + floor(mod(T * .1, 3.)); vec2 f = fold(turn(T * .1 * k) * q, n); f.x *= 1.; float g = abs(atan(f.x, f.y)) / (3.14159 / n), w = smoothstep(0., .45, M * 1.45 - .5 + .5 * cos(6.2832 * (g + length(p) * .7 * k))); vec2 z = mix(p, f * (1. - .3 * h), k); c = mix(a(at(z)), b(at(mix(p, f.yx, k))), w); }
  else if (WAY == 4) { float n = fbm(vec2(q.x * 5., 3.)) * 1.6, off = M * M * (1. + n * 1.5) + k * .06 * sin(q.x * 14. + T * 2.) * (.4 + LOW), y = uv.y + max(0., off); float w = smoothstep(.72, 1., y - (1. - M) * .03); c = mix(a(vec2(uv.x, min(y, 1.))), b(uv + vec2(0, .12 * k * n * (1. - w))), M >= 1. ? 1. : w * smoothstep(0., .2, M)); c += tone(n) * exp(-abs(y - .9) * 14.) * k * .35; }
  else if (WAY == 5) { float i = floor(uv.y * 26.), z = hash(vec2(i, 7.)), m = smoothstep(z * .5, z * .5 + .5, M), odd = mod(i, 2.); float w = odd > .5 ? step(q.x / S, m) : step(1. - m, q.x / S); w = M <= 0. ? 0. : M >= 1. ? 1. : w; float sh = side * k * (z - .5) * (.2 + h * .5); c = mix(a(uv + vec2(sh, 0)), b(uv - vec2(sh, 0)), w); }
  else if (WAY == 6) { vec3 n = mix(A0, B0, M); vec2 w = (B0.rg - A0.gb) * .02; w.x *= side; vec3 o = texture(BEFORE, (uv - .5) * (1. - .012 - .02 * LOW) + .5 + w).rgb; c = mix(n, max(n, o * (.97 - .03 * HIGH)), min(1., k * 1.6)); }
  else if (WAY == 7) { float r = length(p), t = atan(q.x, p.y) / 3.14159; vec2 z = vec2(.5 + side * t * .5, fract(1. - r * .6 + GO * .05 * k)); float w = smoothstep(0., .25, M * 1.25 - r / length(vec2(S, 1.)) + h * .1); c = mix(a(mix(uv, z, k * smoothstep(.0, .5, r))), b(mix(uv, at(q * (1. - .3 * k * sin(r * 6. - T))), k)), w); }
  else if (WAY == 8) { vec3 d = abs(a(uv) - b((uv - .5) * (1. - h * .1) + .5)); c = mix(mix(A0, B0, M), d * 1.5, min(1., k * 1.2)); }
  else if (WAY == 9) { vec2 g = q * (3.4 + 1.6 * k), i = floor(g), z = vec2(0); float s0 = 1e-5, s2 = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 j = i + vec2(x, y), o = j + .5 + .42 * sin(T * .5 + 6.28 * vec2(hash(j), hash(j + 9.))); float e = exp(-dot(g - o, g - o) * 5.); s0 += e; s2 += e * e; z += e * vec2(hash(j + 3.), hash(j + 5.)); } z /= s0; float w = smoothstep(0., .5, M * 1.5 - z.x + h * .15 * k), skin = 1. - s2 / (s0 * s0); vec2 s = (z - .5) * .4 * k; s.x *= side; c = mix(a(uv + s), b(uv - s), w) + tone(z.x + T * .05) * smoothstep(.35, .7, skin) * k * (.12 + .5 * HIT); }
  else if (WAY == 10) { vec3 x = a(uv), y = b(uv); vec2 u = vec2(.5 + side * .5 * lum(x), .5 + .5 * (y.g - x.r)); vec3 in1 = b(mix(uv, u, .55 * k)), in2 = a(mix(uv, vec2(.5 + side * .5 * lum(y), lum(in1)), .4 * k)); c = mix(in2, in1, smoothstep(0., 1., M)); }
  else if (WAY == 12) { vec2 c0 = .35 * vec2(sin(T * .17), cos(T * .13)); vec2 z = turn((.05 + .16 * sin(T * .11) + .1 * h) * k) * (p - c0) * (1. - (.03 + .05 * LOW) * k) + c0; float s = .006 * k; vec3 o = vec3(back(z * (1. + s)).r, back(z).g, back(z * (1. - s)).b); o = max(vec3(0), o * .955 - .006); vec3 n = mix(a(mix(uv, at(p * 1.25), k)), b(mix(uv, at(p.yx * vec2(1.2, -1.2)), k)), smoothstep(.2, .8, M + (fbm(q * 2.5 + T * .1) - .47) * k)); float key = smoothstep(.12, .5, lum(n) + h * .3) * smoothstep(1.3, .3, length(p)); c = mix(mix(A0, B0, M), max(o, n * mix(1., key, k)), min(1., k * 1.6)); }
  else if (WAY == 13) { float n = 2. + floor(mod(T * .08, 5.)); vec2 z = fold(turn(T * .07) * p, n); z = turn(.3 * sin(T * .13)) * (z - vec2(0, .3)) * (1.12 - .12 * LOW); vec3 o = back(mix(p, z, k)), x = a(mix(uv, at(fold(p, n)), k)), y = b(mix(uv, at(fold(turn(-T * .05) * p, n)), k)); vec3 m = mix(x, y, smoothstep(.3, .7, M + (lum(o) - .5) * .5 * k)); m = mix(mix(A0, B0, M), m, min(1., k * 1.6)); c = mix(m, max(m * smoothstep(.15, .6, lum(m)), o * .94 - .004), .85 * min(1., k * 1.3)); }
  else if (WAY == 14) { float e = .02; vec2 g = vec2(lum(back(p + vec2(e, 0))) - lum(back(p - vec2(e, 0))), lum(back(p + vec2(0, e))) - lum(back(p - vec2(0, e)))); vec2 fl = vec2(-g.y, g.x) * .05 - g * .035 + (vec2(fbm(q * 2.5 + T * .1), fbm(q * 2.5 + 9. - T * .1)) - .47) * vec2(side, 1.) * (.03 + .04 * LOW); vec3 o = back(p * (1. - .006 * k) + fl * k), n = mix(a(uv + fl * k * 2.), b(uv - fl * k * 2.), smoothstep(.35, .65, M + (fbm(q * 3. + fl * 8.) - .47) * 1.2 * k)); n = mix(mix(A0, B0, M), n, min(1., k * 1.5)); c = mix(n, o * 1.004, (.88 - .5 * h) * min(1., k * 1.3)); }
  else if (WAY == 15) { vec2 w = q; for (float i = 1.; i < 5.; i++) w += k * .4 / i * vec2(sin(i * 2. * w.y + T * .5 + i), cos(i * 1.7 * w.x - T * .4)); w.x *= side; vec3 x = a(mix(uv, at(w), k)), y = b(mix(uv, at(w.yx * vec2(side, 1.) * .9), k)); float l = lum(x) * 2. + lum(y) * 2. + length(w) * .7 - T * .25, f = abs(fract(l) * 2. - 1.); vec3 m = mix(x, y, smoothstep(.2, .8, M + (f - .5) * k)); m += tone(l * .3) * smoothstep(.12, 0., f) * k * (.3 + HIT); c = mix(mix(A0, B0, M), max(m * .85, back(p * .985) * .8 * k), min(1., k * 1.6)); }
  else { float r = length(p), rr = M * 1.25 * length(vec2(S, 1.)), e = exp(-abs(r - rr) * 5.) * k * (1. + HIT); vec2 d = p * e * .5; c = mix(a(at(p - d)), b(at(p * mix(1., .6 + .4 * r / max(rr, .01), k) - d)), smoothstep(-.17, .17, rr - r - .03) * smoothstep(0., .12, M)); c += tone(r + T * .1) * exp(-abs(r - rr) * 9.) * k * .5; if (M <= 0.) c = A0; if (M >= 1.) c = B0; }
  if (WAY < 12 && WAY != 5) { vec2 f = (p - p0) * .06; c = mix(c, back(p0 * (1. - .012 * k) - f), .55 * smoothstep(0., .5, k) * (1. - .5 * h)); }
  return vec4(c, 1);
}`, { px: 1.4e6, flat: true });
