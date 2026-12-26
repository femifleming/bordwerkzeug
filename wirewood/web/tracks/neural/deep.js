// neural, the deep chapter's share of the lab kit: no page, no sound card. The little datasets the lessons
// train on (drumBook, sweepBook, rhythmBook) and two layers handed over once you have written their core
// yourself (conv1d, gruNet). Loops over arrays; node runs it (tests/neural-deep.test.mjs).
import { rng, SR, melBands, softmax, layer, extendKit } from './nn.js';

// ------------------------------------------------------------------ a fast spectrum (the same numbers as nn.js's spectrum)

const hann = new Map();
/** Hann window, FFT, magnitudes / (N / 4): N / 2 numbers, exactly what spectrum(frame) gives, only quicker */
function fftMag(frame) {
  const N = frame.length;
  if (N & (N - 1)) throw new Error('fftMag wants a frame whose length is a power of two');
  if (!hann.has(N)) hann.set(N, Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)));
  const w = hann.get(N), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {                      // bit-reversed order in
    re[j] = frame[i] * w[i];
    let m = N >> 1;
    while (m >= 1 && j & m) { j ^= m; m >>= 1; }
    j |= m;
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let at = 0; at < N; at += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = at + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const n = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = n;
      }
    }
  }
  const out = new Array(N / 2);
  for (let k = 0; k < N / 2; k++) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / (N / 4);
  return out;
}

/** mel frames of a sound: n bands in dB for every frame of `size` samples, a new one every `hop` */
function melPicture(s, n = 16, size = 512, hop = 256) {
  const out = [];
  for (let at = 0; at + size <= s.length; at += hop) out.push(melBands(fftMag(s.subarray ? s.subarray(at, at + size) : s.slice(at, at + size)), n));
  return out;
}
/** one row for a whole sound: each band's dB, averaged over the frames */
function melMean(s, n = 16) {
  const pic = melPicture(s, n), m = new Array(n).fill(0);
  for (const f of pic) for (let j = 0; j < n; j++) m[j] += f[j] / pic.length;
  return m;
}

// ------------------------------------------------------------------ Adam, for gruNet

/** a small Adam for a list of flat parameter arrays (the kit's conv, GRU and transformer use it), with global-norm clipping */
function makeAdam(params, { rate = 0.01, b1 = 0.9, b2 = 0.999, eps = 1e-8, clip = 1 } = {}) {
  const m = params.map(p => new Float64Array(p.w.length)), v = params.map(p => new Float64Array(p.w.length));
  let t = 0;
  return {
    step(lr = rate) {
      let n = 0;
      for (const p of params) for (let i = 0; i < p.g.length; i++) n += p.g[i] * p.g[i];
      n = Math.sqrt(n);
      const k = clip > 0 && n > clip ? clip / n : 1;
      t++;
      const c1 = 1 - Math.pow(b1, t), c2 = 1 - Math.pow(b2, t);
      params.forEach((p, a) => {
        for (let i = 0; i < p.w.length; i++) {
          const g = p.g[i] * k;
          m[a][i] = b1 * m[a][i] + (1 - b1) * g;
          v[a][i] = b2 * v[a][i] + (1 - b2) * g * g;
          p.w[i] -= lr * (m[a][i] / c1) / (Math.sqrt(v[a][i] / c2) + eps);
          p.g[i] = 0;
        }
      });
      return n;
    },
  };
}
const param = (n, R, scale) => ({ w: Float64Array.from({ length: n }, () => (scale ? R.randn() * scale : 0)), g: new Float64Array(n) });

// ------------------------------------------------------------------ honest tests: four drums, many takes

const DRUMS = ['kick', 'tom', 'snare', 'hat'];
/** one take of a drum, 2048 samples at SR. Every take is a little different (tuning, length, level, hiss, a
    duller or brighter microphone), and the kinds overlap: a low tom is nearly a kick, a toneless snare nearly a hat */
function drumTake(kind, R) {
  const n = 2048, s = new Float32Array(n), u = () => R.random();
  const level = 0.35 + 0.65 * u(), hiss = 0.001 + 0.005 * u(), dull = 0.75 * u();
  let ph = 0, prev = 0, lp = 0;
  let f0, f1, sweep, decay, tone, noise, nd, bright;
  if (kind === 0) { f0 = 40 + 45 * u(); f1 = f0 + 40 + 90 * u(); sweep = 18 + 25 * u(); decay = 8 + 12 * u(); tone = 1; noise = 0.02 + 0.2 * u(); nd = 30 + 40 * u(); bright = u(); }
  else if (kind === 1) { f0 = 60 + 70 * u(); f1 = f0 + 20 + 80 * u(); sweep = 10 + 20 * u(); decay = 7 + 11 * u(); tone = 1; noise = 0.03 + 0.25 * u(); nd = 25 + 35 * u(); bright = u(); }
  else if (kind === 2) { f0 = 140 + 90 * u(); f1 = f0 + 30 + 60 * u(); sweep = 30; decay = 14 + 16 * u(); tone = 0.05 + 0.6 * u(); noise = 0.3 + 0.6 * u(); nd = 12 + 20 * u(); bright = 0.3 + 0.7 * u(); }
  else { f0 = 200 + 200 * u(); f1 = f0; sweep = 1; decay = 20 + 20 * u(); tone = 0.12 * u(); noise = 0.4 + 0.6 * u(); nd = 14 + 34 * u(); bright = 0.55 + 0.45 * u(); }
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = f0 + (f1 - f0) * Math.exp(-t * sweep);
    ph += f / SR;
    const w = R.random() * 2 - 1, hp = (w - prev) * 0.7;
    prev = w;
    const v = tone * Math.sin(2 * Math.PI * ph) * Math.exp(-t * decay) + noise * (bright * hp + (1 - bright) * w * 0.6) * Math.exp(-t * nd);
    lp += (v - lp) * 0.25;                                  // the microphone: a one-pole low-pass, mixed in by `dull`
    s[i] = level * 0.7 * ((1 - dull) * v + dull * lp) + hiss * (R.random() * 2 - 1);
  }
  return s;
}
/** the same take heard from across the room: much quieter, and under more hiss */
function farTake(s, R) {
  const out = new Float32Array(s.length), g = 0.06 + 0.06 * R.random(), hiss = 0.004 + 0.004 * R.random();
  for (let i = 0; i < s.length; i++) out[i] = g * s[i] + hiss * (R.random() * 2 - 1);
  return out;
}

let drums = null;
const DRUM_SEED = 11;
/**
 * four drums as takes: { names, train (24), valid (32), test (100), far (the test takes from across the room),
 * features(sound) }. A take is { s: the sound, x: 16 standardised mel bands (averaged over its frames), label }.
 * The mean and spread used to standardise come from the training takes only.
 */
function drumBook() {
  if (!drums) {
    const R = rng(DRUM_SEED);
    const make = per => { const out = []; for (let k = 0; k < per; k++) for (let c = 0; c < 4; c++) { const s = drumTake(c, R); out.push({ s, raw: melMean(s), label: c }); } return out; };
    const train = make(6), valid = make(8), test = make(25);
    const d = 16, mean = new Array(d).fill(0), std = new Array(d).fill(0);
    for (const t of train) for (let j = 0; j < d; j++) mean[j] += t.raw[j] / train.length;
    for (const t of train) for (let j = 0; j < d; j++) std[j] += (t.raw[j] - mean[j]) ** 2 / train.length;
    for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
    const features = s => melMean(s).map((v, j) => (v - mean[j]) / std[j]);
    const fin = set => set.map(t => ({ s: t.s, x: t.raw.map((v, j) => (v - mean[j]) / std[j]), label: t.label }));
    const far = test.map(t => { const s = farTake(t.s, R); return { s, x: features(s), label: t.label }; });
    drums = { names: DRUMS.slice(), train: fin(train), valid: fin(valid), test: fin(test), far, features, mean, std };
  }
  const copy = set => set.map(t => ({ s: t.s, x: t.x.slice(), label: t.label }));
  return { names: drums.names.slice(), train: copy(drums.train), valid: copy(drums.valid), test: copy(drums.test), far: copy(drums.far),
    features: drums.features, mean: drums.mean.slice(), std: drums.std.slice() };
}

// ------------------------------------------------------------------ convolution

const convCount = (nIn, nOut, K) => nOut * (K * nIn + 1);
/** the kit's convolution layer: conv1d(nIn, nOut, K, act). x is frames x nIn; forward gives (frames - K + 1) x nOut */
function conv1d(nIn, nOut, K, act = 'relu', R = rng(1)) {
  if (act !== 'relu' && act !== 'linear') throw new Error('conv1d( ) knows the activations relu and linear');
  const scale = Math.sqrt((act === 'relu' ? 2 : 1) / (nIn * K));
  const W = [], gW = [], b = new Array(nOut).fill(0), gb = new Array(nOut).fill(0);
  for (let o = 0; o < nOut; o++) {
    W.push([]); gW.push([]);
    for (let j = 0; j < K; j++) { W[o].push(Array.from({ length: nIn }, () => R.randn() * scale)); gW[o].push(new Array(nIn).fill(0)); }
  }
  const L = {
    nIn, nOut, K, act, W, b, gW, gb, x: null, y: null,
    forward(x) {
      if (!x || !x.length || x[0].length !== nIn) throw new Error(`this convolution takes frames of ${nIn} numbers; it got ${x && x[0] ? x[0].length : 'nothing'}`);
      if (x.length < K) throw new Error(`a kernel ${K} frames long needs at least ${K} frames; it got ${x.length}`);
      const y = [];
      for (let t = 0; t + K <= x.length; t++) {
        const row = new Array(nOut);
        for (let o = 0; o < nOut; o++) {
          let z = b[o];
          for (let j = 0; j < K; j++) { const w = W[o][j], f = x[t + j]; for (let c = 0; c < nIn; c++) z += w[c] * f[c]; }
          row[o] = act === 'relu' && z < 0 ? 0 : z;
        }
        y.push(row);
      }
      L.x = x; L.y = y;
      return y.map(r => r.slice());
    },
    backward(dy) {
      const dx = L.x.map(() => new Array(nIn).fill(0));
      for (let t = 0; t < L.y.length; t++) for (let o = 0; o < nOut; o++) {
        const dz = act === 'relu' && L.y[t][o] <= 0 ? 0 : dy[t][o];
        if (!dz) continue;
        gb[o] += dz;
        for (let j = 0; j < K; j++) { const w = W[o][j], g = gW[o][j], f = L.x[t + j], d = dx[t + j]; for (let c = 0; c < nIn; c++) { g[c] += dz * f[c]; d[c] += w[c] * dz; } }
      }
      return dx;
    },
    step(lr) {
      for (let o = 0; o < nOut; o++) {
        b[o] -= lr * gb[o]; gb[o] = 0;
        for (let j = 0; j < K; j++) for (let c = 0; c < nIn; c++) { W[o][j][c] -= lr * gW[o][j][c]; gW[o][j][c] = 0; }
      }
    },
    count: () => convCount(nIn, nOut, K),
  };
  return L;
}

let sweeps = null;
/**
 * short clips (4096 samples, 15 frames of 16 mel bands), each with one 80 ms chirp in it: label 0 falls, label 1 rises.
 * In `early` the chirp sits near the start of the clip; in `late`, near the end. { early (40), late (40), names }
 */
function sweepBook() {
  if (!sweeps) {
    const R = rng(404);
    const clip = (label, from, to) => {
      const n = 4096, len = 1280, s = new Float32Array(n), at = Math.floor(from + (to - from) * R.random());
      const lo = 450 + 250 * R.random(), hi = 2400 + 1200 * R.random(), amp = 0.3 + 0.4 * R.random();
      let ph = 0;
      for (let i = 0; i < n; i++) s[i] = 0.01 * (R.random() * 2 - 1);
      for (let i = 0; i < len; i++) {
        const u = i / len, f = label ? lo * Math.pow(hi / lo, u) : hi * Math.pow(lo / hi, u);
        ph += f / SR;
        s[at + i] += amp * Math.sin(2 * Math.PI * ph) * (0.5 - 0.5 * Math.cos(2 * Math.PI * u));
      }
      return { s, raw: melPicture(s), label, at };
    };
    const make = (count, from, to) => Array.from({ length: count }, (_, i) => clip(i % 2, from, to));
    const early = make(40, 0, 900), late = make(40, 1900, 2800);
    let mean = 0, sq = 0, cnt = 0;
    for (const c of early) for (const f of c.raw) for (const v of f) { mean += v; cnt++; }
    mean /= cnt;
    for (const c of early) for (const f of c.raw) for (const v of f) sq += (v - mean) ** 2;
    const std = Math.sqrt(sq / cnt) || 1;
    const fin = set => set.map(c => ({ s: c.s, x: c.raw.map(f => f.map(v => (v - mean) / std)), label: c.label }));
    sweeps = { early: fin(early), late: fin(late) };
  }
  const copy = set => set.map(c => ({ s: c.s, x: c.x.map(f => f.slice()), label: c.label }));
  return { early: copy(sweeps.early), late: copy(sweeps.late), names: ['falling', 'rising'] };
}

// ------------------------------------------------------------------ sequences

const sig = z => 1 / (1 + Math.exp(-z));
const gruCount = (nIn, nH) => 3 * nH * nIn + 3 * nH * nH + 6 * nH;

/**
 * the kit's GRU with a linear layer on top: gruNet(nIn, nHidden, nOut).
 *   forward(inputs)   every step's output for a list of inputs, starting from an empty memory
 *   backward(dOuts)   backpropagation through time; step(rate) one Adam step (gradient clipped to length 1)
 *   start()           empty the memory;  next(x)  one step that carries the memory on (for dreaming)
 */
function gruNet(nIn, nH, nOut, R = rng(1)) {
  const I = nIn, H = nH, O = nOut;
  const Wx = param(3 * H * I, R, Math.sqrt(1 / I)), Uh = param(3 * H * H, R, Math.sqrt(1 / H)), bx = param(3 * H, R, 0), bh = param(3 * H, R, 0);
  const Wo = param(O * H, R, Math.sqrt(1 / H)), bo = param(O, R, 0);
  for (let j = 0; j < H; j++) bx.w[j] = 1;                 // the update gate starts out leaning towards "remember", as in Neurosonde
  const adam = makeAdam([Wx, Uh, bx, bh, Wo, bo], { rate: 0.01, clip: 1 });
  let cache = null, mem = new Float64Array(H);
  function cell(x, h) {
    const z = new Float64Array(H), r = new Float64Array(H), n = new Float64Array(H), u = new Float64Array(H), out = new Float64Array(H);
    for (let j = 0; j < H; j++) {
      let az = bx.w[j] + bh.w[j], ar = bx.w[H + j] + bh.w[H + j], an = bx.w[2 * H + j], au = bh.w[2 * H + j];
      for (let i = 0; i < I; i++) { az += Wx.w[j * I + i] * x[i]; ar += Wx.w[(H + j) * I + i] * x[i]; an += Wx.w[(2 * H + j) * I + i] * x[i]; }
      for (let i = 0; i < H; i++) { az += Uh.w[j * H + i] * h[i]; ar += Uh.w[(H + j) * H + i] * h[i]; au += Uh.w[(2 * H + j) * H + i] * h[i]; }
      z[j] = sig(az); r[j] = sig(ar); u[j] = au; n[j] = Math.tanh(an + r[j] * au);
      out[j] = (1 - z[j]) * n[j] + z[j] * h[j];
    }
    return { z, r, n, u, h: out };
  }
  function head(h) {
    const y = new Array(O);
    for (let o = 0; o < O; o++) { let s = bo.w[o]; for (let j = 0; j < H; j++) s += Wo.w[o * H + j] * h[j]; y[o] = s; }
    return y;
  }
  const net = {
    nIn, nH, nOut, params: { Wx, Uh, bx, bh, Wo, bo },
    forward(inputs) {
      let h = new Float64Array(H);
      cache = { xs: inputs, hs: [h], steps: [] };
      const outs = [];
      for (const x of inputs) {
        if (!x || x.length !== I) throw new Error(`this GRU takes ${I} numbers a step; it got ${x ? x.length : 'nothing'}`);
        const c = cell(x, h);
        cache.steps.push(c); h = c.h; cache.hs.push(h);
        outs.push(head(h));
      }
      return outs;
    },
    backward(dOuts) {
      if (!cache || dOuts.length !== cache.steps.length) throw new Error('backward( ) wants one gradient for every step of the last forward( )');
      let dh = new Float64Array(H);
      for (let t = cache.steps.length - 1; t >= 0; t--) {
        const { z, r, n, u } = cache.steps[t], hp = cache.hs[t], hn = cache.hs[t + 1], x = cache.xs[t], dO = dOuts[t];
        for (let o = 0; o < O; o++) { bo.g[o] += dO[o]; for (let j = 0; j < H; j++) { Wo.g[o * H + j] += dO[o] * hn[j]; dh[j] += Wo.w[o * H + j] * dO[o]; } }
        const prev = new Float64Array(H);
        for (let j = 0; j < H; j++) {
          const d = dh[j];
          const dz = d * (hp[j] - n[j]) * z[j] * (1 - z[j]), dn = d * (1 - z[j]) * (1 - n[j] * n[j]), dr = dn * u[j] * r[j] * (1 - r[j]);
          const gx = [dz, dr, dn], gh = [dz, dr, dn * r[j]];
          for (let k = 0; k < 3; k++) {
            const row = k * H + j;
            bx.g[row] += gx[k]; bh.g[row] += gh[k];
            for (let i = 0; i < I; i++) Wx.g[row * I + i] += gx[k] * x[i];
            for (let i = 0; i < H; i++) { Uh.g[row * H + i] += gh[k] * hp[i]; prev[i] += Uh.w[row * H + i] * gh[k]; }
          }
          prev[j] += d * z[j];
        }
        dh = prev;
      }
    },
    step(rate = 0.01) { return adam.step(rate); },
    start() { mem = new Float64Array(H); },
    next(x) { mem = cell(x, mem).h; return head(mem); },
    count: () => gruCount(I, H) + O * H + O,
  };
  return net;
}

let rhythm = null;
const RHYTHM = 'K.P.KKB.P.K.BBP.';
/**
 * a one-bar drum loop of 16 steps, played six times: { frames (96 steps of 8 standardised mel bands), steps (which
 * sound each step is: 'K' kick, 'P' pluck, 'B' bell, '.' rest), pattern, sounds (one per kind), hear(frames) }
 */
function rhythmBook() {
  if (!rhythm) {
    const R = rng(77), n = 2048;
    const make = kind => {
      const s = new Float32Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let v = 0;
        if (kind === 'K') { ph += (55 + 120 * Math.exp(-t * 30)) / SR; v = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 14); }
        else if (kind === 'P') { ph += 330 / SR; const p = ph - Math.floor(ph); v = (2 * p - 1) * Math.exp(-t * 22); }
        else if (kind === 'B') v = (Math.sin(2 * Math.PI * 880 * t) + 0.6 * Math.sin(2 * Math.PI * 880 * 2.76 * t)) / 1.6 * Math.exp(-t * 18);
        s[i] = 0.6 * v * Math.min(1, i / 16);
      }
      return s;
    };
    const sounds = { K: make('K'), P: make('P'), B: make('B'), '.': make('.') };
    const steps = [], raw = [];
    for (let bar = 0; bar < 6; bar++) for (const ch of RHYTHM) {
      const s = Float32Array.from(sounds[ch], v => v * (0.9 + 0.1 * R.random()) + 0.002 * (R.random() * 2 - 1));   // each hit a hair different
      steps.push(ch); raw.push(melMean(s, 8));
    }
    const d = 8, mean = new Array(d).fill(0), std = new Array(d).fill(0);
    for (const f of raw) for (let j = 0; j < d; j++) mean[j] += f[j] / raw.length;
    for (const f of raw) for (let j = 0; j < d; j++) std[j] += (f[j] - mean[j]) ** 2 / raw.length;
    for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
    const frames = raw.map(f => f.map((v, j) => (v - mean[j]) / std[j]));
    const typical = {};
    for (const ch of 'KPB.') { const idx = steps.indexOf(ch); typical[ch] = frames[idx]; }
    rhythm = { frames, steps, sounds, typical };
  }
  const r = rhythm;
  /** which sound a frame is nearest to */
  const nameOf = f => { let best = '.', bd = Infinity; for (const ch of 'KPB.') { const d = r.typical[ch].reduce((s, v, j) => s + (v - f[j]) ** 2, 0); if (d < bd) { bd = d; best = ch; } } return best; };
  /** a list of frames as sound: each frame becomes the drum it is nearest to, 128 ms a step */
  const hear = fs => { const out = new Float32Array(fs.length * 2048); fs.forEach((f, i) => out.set(r.sounds[nameOf(f)], i * 2048)); return out; };
  return { frames: r.frames.map(f => f.slice()), steps: r.steps.slice(), pattern: RHYTHM, nameOf, hear };
}

// ------------------------------------------------------------------ the kit's share

extendKit(R => ({
  drumBook, sweepBook, rhythmBook,
  conv1d: (nIn, nOut, K, act) => conv1d(nIn, nOut, K, act, R),
  gruNet: (nIn, nH, nOut) => gruNet(nIn, nH, nOut, R),
}));
