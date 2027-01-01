// Runs in the sound thread. `warte-deck` sits in every deck: it lets the player through, or plays decoded sound itself, to the sample,
// at any speed, with the tape tricks; `warte-verb` is the reverb; `warte-limit` the limiter at the end of the master.
const TAPS = 32, PH = 512, SINC = new Float32Array((PH + 1) * TAPS);
for (let p = 0; p <= PH; p++) for (let k = 0; k < TAPS; k++) { const x = k - TAPS / 2 + 1 - p / PH, w = x / (TAPS / 2); SINC[p * TAPS + k] = Math.abs(w) >= 1 ? 0 : (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (0.42 + 0.5 * Math.cos(Math.PI * w) + 0.08 * Math.cos(2 * Math.PI * w)); }
const RING = 65536, FADE = 256;

class Deck extends AudioWorkletProcessor {
  constructor(o) { super(); this.ring = new Float32Array(RING); this.w = 0; this.shift = 0; this.held = Infinity; this.go = Infinity; this.m = 0; this.to = 0; this.reset(); this.port.onmessage = (e) => this.on(e.data); for (const m of o.processorOptions?.first || []) this.on(m); }
  reset() { this.pcm = null; this.base = 0; this.rate = 1; this.want = 1; this.step = 0; this.start = 0; this.glideAt = Infinity; this.nudge = 0; this.fx = []; this.head = null; this.old = null; this.xf = 0; this.seg = null; this.keep = false; this.ready = false; this.joining = false; this.loopAt = undefined; }
  /** pcm {l, r}; play {pos, f: at which frame that place is heard, rate, keep}; glide {at, len}; fx [{f, k, ...}]; hold / go: frames; live: back to the player; near: join the player, which is so many samples ahead; tap */
  on(m) {
    if (m.pcm) { this.reset(); this.pcm = m.pcm; this.n = m.pcm.l.length; }
    if (m.play && this.pcm) { const p = m.play; this.start = p.f; this.base = p.pos; this.rate = this.want = p.rate || 1; this.keep = !!p.keep; const late = currentFrame - this.shift - p.f; if (late > 0) { this.base += late * this.rate; this.start = p.f + late; } this.ready = true; this.now = p.now; }
    if (m.glide) { this.glideAt = m.glide.at; this.glideLen = Math.max(1, m.glide.len); } if (m.fx) this.fx = m.fx.slice().sort((a, b) => a.f - b.f);
    if (m.hold !== undefined) { this.held = m.hold; this.go = Infinity; } if (m.go !== undefined) this.go = m.go; if (m.live) { this.to = 0; this.ready = this.joining = false; this.done = this.m > 0; if (!this.m) this.pcm = null; this.fx = []; this.held = this.go = Infinity; } if (m.near !== undefined) { this.nudge = m.near; this.joining = true; }
    if (m.tap) { const x = new Float32Array(m.n); for (let i = 0; i < m.n; i++) x[i] = this.ring[(this.w - m.n + i + RING) % RING]; const c = Math.round(m.about ?? this.base) - m.n, y0 = Math.max(0, c - m.reach), y = this.pcm ? new Float32Array(Math.max(0, Math.min(this.n, c + m.n + m.reach) - y0)) : new Float32Array(0); for (let i = 0; i < y.length; i++) y[i] = 0.5 * (this.pcm.l[y0 + i] + this.pcm.r[y0 + i]); this.port.postMessage({ tap: m.tap, f: currentFrame - this.shift, x, y, y0, base: this.base, rate: this.rate }, [x.buffer, y.buffer]); }
  }
  read(p) {   // a place between two samples; sets L, R
    const i = Math.floor(p), l = this.pcm.l, r = this.pcm.r; if (p === i) { this.L = l[i] || 0; this.R = r[i] || 0; return; } if (i < -TAPS || i > this.n + TAPS) { this.L = this.R = 0; return; }
    const q = (p - i) * PH, a = q | 0, t = q - a; let k = a * TAPS, j = i - TAPS / 2 + 1, sl = 0, sr = 0; for (let n = 0; n < TAPS; n++, k++, j++) { if (j < 0 || j >= this.n) continue; const c = SINC[k] + t * (SINC[k + TAPS] - SINC[k]); sl += c * l[j]; sr += c * r[j]; } this.L = sl; this.R = sr;
  }
  // tempo without pitch: short stretches of the song laid over each other where their waveforms agree
  stretch() {
    const W = 3840, V = 960; let s = this.seg; if (!s) s = this.seg = { at: Math.round(this.base), age: 0, was: 0, on: false };
    if (s.age >= W) { const from = s.at + s.age, ideal = Math.round(this.base), l = this.pcm.l; let best = -2, at = ideal; if (Math.abs(this.rate - 1) > 1e-7) for (let d = -384; d <= 384; d += 4) { let c = 0, e = 1e-9; for (let i = 0; i < V; i += 5) { const v = l[ideal + d + i] || 0; c += v * (l[from + i] || 0); e += v * v; } c /= Math.sqrt(e); if (c > best) { best = c; at = ideal + d; } } s.was = from; s.at = at; s.age = 0; s.on = true; }
    const i = s.at + s.age, l = this.pcm.l, r = this.pcm.r; let a = l[i] || 0, b = r[i] || 0; if (s.on && s.age < V) { const t = s.age / V, j = s.was + s.age; a = a * t + (l[j] || 0) * (1 - t); b = b * t + (r[j] || 0) * (1 - t); } s.age++; this.L = a; this.R = b;
  }
  play() { if (this.keep && (this.rate !== 1 || this.seg)) { this.stretch(); if (this.rate === 1 && !this.joining && this.seg.age === 960 && this.seg.at === Math.round(this.base) - 960) this.seg = null; } else this.read(this.base); }
  /** one sample of a tape trick; h its state */
  trick(h) {
    const t = h.t++, len = h.len;
    if (!h.k) return this.play();
    if (h.k === 'stop') { const y = Math.min(1, t / len), v = h.to + (1 - h.to) * (1 - y) ** 1.4; this.read(h.pos); h.pos += v; const g = h.to ? 1 : Math.min(1, v * 6); this.L *= g; this.R *= g; return; }
    if (h.k === 'spin') { const y = Math.min(1, t / len), v = y < 0.12 ? 1 - (y / 0.12) * 5 : -4 * (1 - (y - 0.12) / 0.88) ** 1.6; this.read(h.pos); h.pos += v; const g = y < 0.12 ? 1 : Math.min(1, -v * 3); this.L *= g; this.R *= g; return; }
    if (h.k === 'loop') { const c = Math.min(200, len >> 3), p = t % len; this.read(h.pos + p); if (p < c && t >= len) { const a = this.L, b = this.R, g = p / c; this.read(h.pos + len + p); this.L = a * g + this.L * (1 - g); this.R = b * g + this.R * (1 - g); } return; }
    // grains: more and more scattered in time, crossing over from the song itself
    if (t % h.every === 0) { const spread = (0.25 + 2.5 * Math.min(1, t / len)) * sampleRate; h.v.push({ p: Math.max(0, Math.floor(this.base - Math.random() * spread)), a: 0, l: 0.7 + 0.3 * Math.random(), r: 0.7 + 0.3 * Math.random() }); }
    let l = 0, r = 0; for (const g of h.v) { const e = 0.5 - 0.5 * Math.cos((2 * Math.PI * g.a) / h.size); l += (this.pcm.l[g.p + g.a] || 0) * e * g.l; r += (this.pcm.r[g.p + g.a] || 0) * e * g.r; g.a++; } if (h.v[0]?.a >= h.size) h.v.shift();
    const x = (Math.PI / 2) * Math.min(1, t / (len * 0.4)), c = Math.cos(x), s = Math.sin(x) / 1.3; this.play(); this.L = this.L * c + l * s; this.R = this.R * c + r * s;
  }
  process(inp, outp) {
    const il = inp[0][0], ir = inp[0][1] || il, ol = outp[0][0], or = outp[0][1], N = ol.length; for (let i = 0; i < N; i++) this.ring[(this.w + i) & (RING - 1)] = il ? 0.5 * (il[i] + ir[i]) : 0; this.w = (this.w + N) & (RING - 1);
    if (currentFrame >= this.go) { this.shift += this.go - this.held; this.held = this.go = Infinity; }
    const stop = currentFrame >= this.held;
    if (stop) return true; if (this.ready && currentFrame - this.shift + N > this.start) { this.ready = false; this.to = 1; if (this.now) this.m = 1; }
    if (!this.pcm || (!this.m && !this.to)) { if (il) { ol.set(il); or.set(ir); } if (this.m === 0 && this.done) { this.pcm = null; this.done = false; } return true; }
    for (let i = 0, f = currentFrame - this.shift; i < N; i++, f++) {
      let l = 0, r = 0;
      if (f >= this.start) {
        while (this.fx.length && f >= this.fx[0].f) { const e = this.fx.shift(); this.old = this.head || { k: '', t: 0 }; this.xf = FADE; if (e.k === 'loop') this.loopAt ??= this.base; this.head = { ...e, t: 0, pos: e.k === 'loop' ? this.loopAt : this.old.pos ?? this.base, v: [], size: 6000, every: 1000 }; }
        if (this.head) { this.trick(this.head); l = this.L; r = this.R; if (this.xf) { this.trick(this.old); const g = --this.xf / FADE; l = l * (1 - g) + this.L * g; r = r * (1 - g) + this.R * g; } } else { this.play(); l = this.L; r = this.R; }
        if (f >= this.glideAt && this.rate !== 1) { const left = this.glideAt + this.glideLen - f; if (left <= 0) this.rate = 1; else this.rate += (1 - this.rate) / left; }
        let v = this.rate; if (this.nudge) { const d = Math.max(-0.003, Math.min(0.003, this.nudge)); v += d; this.nudge = Math.abs(this.nudge) < 0.003 ? 0 : this.nudge - d; } this.base += v;
        if (this.joining && !this.nudge) { this.joining = false; this.to = 0; this.done = true; this.port.postMessage({ joined: true }); }
      }
      if (this.m !== this.to) this.m = this.to > this.m ? Math.min(1, this.m + 1 / 960) : Math.max(0, this.m - 1 / 960);
      const g = 1 - this.m; ol[i] = l * this.m + (il ? il[i] * g : 0); or[i] = r * this.m + (ir ? ir[i] * g : 0);
    }
    return true;
  }
}
registerProcessor('warte-deck', Deck);

/** sixteen delay lines that feed each other through a Hadamard matrix, behind four diffusers a side. hold 1: nothing in, nothing lost */
class Verb extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'hold', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, { name: 'decay', defaultValue: 4, minValue: 0.2, maxValue: 30, automationRate: 'k-rate' }, { name: 'damp', defaultValue: 0.35, minValue: 0, maxValue: 0.95, automationRate: 'k-rate' }]; }
  constructor() {
    super(); const s = sampleRate / 48000, len = [1433, 1601, 1777, 1949, 2153, 2347, 2557, 2767, 2999, 3251, 3517, 3769, 4027, 4289, 4561, 4831].map((x) => Math.round(x * s)); this.len = len; this.b = len.map((n) => new Float32Array(n)); this.p = new Int32Array(16); this.lp = new Float32Array(16); this.v = new Float32Array(16); this.g = new Float32Array(16); this.quiet = 1e9;
    this.ap = [[142, 379, 107, 277], [151, 389, 113, 293]].map((c) => c.map((n) => ({ b: new Float32Array(Math.round(n * s)), i: 0 })));
  }
  process(inp, outp, P) {
    const il = inp[0][0], ir = inp[0][1] || il, [ol, or] = outp[0], hold = P.hold[0], decay = P.decay[0], damp = P.damp[0] * (1 - hold), v = this.v, N = ol.length; if (!il && this.quiet > 1e6 && !hold) return true;
    let e = 0; for (let k = 0; k < 16; k++) { const g = 10 ** ((-3 * this.len[k]) / (decay * sampleRate)); this.g[k] = g + (0.99999 - g) * hold; }
    for (let i = 0; i < N; i++) {
      let a = (il ? il[i] : 0) * (1 - hold), b = (ir ? ir[i] : 0) * (1 - hold);
      for (let d = 0; d < 4; d++) { const x = this.ap[0][d], y = this.ap[1][d]; let z = x.b[x.i], u = a + 0.62 * z; x.b[x.i] = u; a = z - 0.62 * u; if (++x.i === x.b.length) x.i = 0; z = y.b[y.i]; u = b + 0.62 * z; y.b[y.i] = u; b = z - 0.62 * u; if (++y.i === y.b.length) y.i = 0; }
      let l = 0, r = 0; for (let k = 0; k < 16; k++) { const o = this.b[k][this.p[k]], y = o + (this.lp[k] - o) * damp; this.lp[k] = y; v[k] = y * this.g[k]; if (k & 1) r += k & 2 ? -y : y; else l += k & 2 ? -y : y; }
      for (let h = 1; h < 16; h <<= 1) for (let k = 0; k < 16; k++) if (!(k & h)) { const x = v[k], y = v[k | h]; v[k] = x + y; v[k | h] = x - y; }
      for (let k = 0; k < 16; k++) { this.b[k][this.p[k]] = v[k] * 0.25 + (k & 1 ? b : a) * (k & 4 ? -0.35 : 0.35); if (++this.p[k] === this.len[k]) this.p[k] = 0; }
      ol[i] = l * 0.5; or[i] = r * 0.5; e += l * l + r * r;
    }
    this.quiet = e < 1e-12 && !il ? this.quiet + N : 0; return true;
  }
}
registerProcessor('warte-verb', Verb);

/** looks 4 ms ahead, so nothing passes -1 dB and nothing is bent; below that it does not touch the sound. Short peaks let go quickly, long ones slowly */
class Limit extends AudioWorkletProcessor {
  constructor() { super(); this.n = Math.round(sampleRate * 0.004); this.l = new Float32Array(this.n); this.r = new Float32Array(this.n); this.w = new Float32Array(this.n).fill(1); this.i = 0; this.sum = this.n; this.env = 1; this.slow = 1; this.q = []; this.t = 0; }
  process(inp, outp) {
    const a = inp[0][0], b = inp[0][1] || a, [ol, or] = outp[0], n = this.n, top = 0.891; 
    for (let k = 0; k < ol.length; k++) {
      const x = a ? a[k] : 0, y = b ? b[k] : 0, p = Math.max(Math.abs(x), Math.abs(y)), g = p > top ? top / p : 1, q = this.q; while (q.length && q[q.length - 1][0] >= g) q.pop(); q.push([g, this.t]); if (q[0][1] <= this.t - n) q.shift(); this.t++;
      const m = q[0][0]; this.slow += (Math.min(1, m) - this.slow) * 0.00002; const back = Math.min(1, this.slow + 0.02); this.env = m < this.env ? m : this.env + (Math.min(m, Math.max(back, m < 1 ? m : 1)) - this.env) * (this.env < back ? 0.0003 : 0.00004);
      this.sum += this.env - this.w[this.i]; this.w[this.i] = this.env; const s = Math.min(1, this.sum / n); ol[k] = this.l[this.i] * s; or[k] = this.r[this.i] * s; this.l[this.i] = x; this.r[this.i] = y; if (++this.i === n) { this.i = 0; this.sum = 0; for (let j = 0; j < n; j++) this.sum += this.w[j]; }
    }
    return true;
  }
}
registerProcessor('warte-limit', Limit);
