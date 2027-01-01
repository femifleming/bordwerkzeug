// A small neural network that learns which song goes after what has been playing. Nothing here is a lookup or a rule:
// the weights start at random and are trained by backpropagation (Adam) on what was really played, on this computer.
//
// The same encoder reads both sides: the last songs (a) and one candidate (b).
//   h = tanh(W1 x + b1)   e = tanh(W2 h + b2)   p = sigmoid( sum m*ea*eb + sum q*eb + c )
import { FAMILIES, VIBES, rng } from './core.js';

export const H = 24, E = 12;
const NOTES = 8, ARTIST = 24, LABEL = 12;
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** Turns songs into numbers. The tag list belongs to the trained weights and is kept with them. */
export class Reader {
  constructor(tags) {
    this.tags = tags; this.at = new Map(tags.map((t, i) => [t, i]));
    this.names = [...FAMILIES, ...tags, ...VIBES, ...Array.from({ length: NOTES }, (_, i) => 'bpm ' + Math.round(80 * 2 ** (i / NOTES))), 'loud', 'bright', 'steady', 'year', ...Array(ARTIST).fill('artist'), ...Array(LABEL).fill('label')];
    this.size = this.names.length; this.memo = new Map();
  }
  static tagsOf(songs, n = 64) {
    const c = new Map(); for (const s of songs) for (const t of s.tags) if (!FAMILIES.includes(t)) c.set(t, (c.get(t) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
  }
  // [place, value, place, value, ...]
  read(s, heard) {
    let v = this.memo.get(s.id); if (v) return v; v = [];
    let i = FAMILIES.indexOf(s.fam); if (i >= 0) v.push(i, 1);
    i = FAMILIES.length; const known = s.tags.filter((t) => this.at.has(t)); for (const t of known) v.push(i + this.at.get(t), 1 / Math.sqrt(known.length));
    i += this.tags.length; if (s.vibe) v.push(i + VIBES.indexOf(s.vibe), 1);
    i += VIBES.length;
    if (s.bpm) { const at = ((Math.log2(s.bpm / 80) % 1) + 1) % 1 * NOTES; for (let k = 0; k < NOTES; k++) { let d = Math.abs(at - k); d = Math.min(d, NOTES - d); if (d < 2) v.push(i + k, Math.exp(-d * d)); } }
    i += NOTES; if (heard && Number.isFinite(heard.e)) v.push(i, clip((heard.e + 20) / 10), i + 1, clip((heard.c - 2000) / 1500), i + 2, clip(heard.s * 2 - 0.5));
    if (s.y > 1900) v.push(i + 3, clip((s.y - 2005) / 15));
    i += 4; const sign = (name, n, from) => { for (let k = 0; k < 3; k++) { const h = hash(k + name); v.push(from + (h >>> 1) % n, h & 1 ? 0.6 : -0.6); } };
    if (s.a) sign(s.a, ARTIST, i); if (s.label) sign(s.label, LABEL, i + ARTIST);
    this.memo.set(s.id, v); return v;
  }
  // the last few songs as one input; the newest counts most
  context(songs, heardOf) {
    const x = new Map(); let w = 1, all = 0; const last = songs.slice(-5);
    for (let k = last.length - 1; k >= 0; k--, w *= 0.6) { all += w; const v = this.read(last[k], heardOf?.(last[k].id)); for (let i = 0; i < v.length; i += 2) x.set(v[i], (x.get(v[i]) ?? 0) + w * v[i + 1]); }
    const out = []; for (const [i, y] of x) out.push(i, y / all); return out;
  }
}
const clip = (x) => Math.max(-1.5, Math.min(1.5, x));

export class Net {
  constructor(size, seed = 1) {
    this.F = size; this.steps = 0; const r = rng(seed), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    this.at = { b1: size * H, W2: size * H + H, b2: size * H + H + H * E }; this.at.m = this.at.b2 + E; this.at.q = this.at.m + E; this.at.c = this.at.q + E;
    const n = this.at.c + 1; this.w = new Float32Array(n); this.g = new Float32Array(n); this.m1 = new Float32Array(n); this.m2 = new Float32Array(n);
    for (let i = 0; i < size * H; i++) this.w[i] = g() * 0.25;
    for (let i = this.at.W2; i < this.at.b2; i++) this.w[i] = g() / Math.sqrt(H);
    this.w.fill(1, this.at.m, this.at.q); this.A = this.side(); this.B = this.side();
  }
  side() { return { h: new Float32Array(H), e: new Float32Array(E), de: new Float32Array(E), dh: new Float32Array(H) }; }
  encode(x, s) {
    const { w, at } = this, { h, e } = s;
    for (let j = 0; j < H; j++) h[j] = w[at.b1 + j];
    for (let k = 0; k < x.length; k += 2) for (let j = 0, o = x[k] * H, v = x[k + 1]; j < H; j++) h[j] += v * w[o + j];
    for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
    for (let i = 0; i < E; i++) { let z = w[at.b2 + i]; for (let j = 0, o = at.W2 + i * H; j < H; j++) z += w[o + j] * h[j]; e[i] = Math.tanh(z); }
    return s;
  }
  join(ea, eb) { const { w, at } = this; let z = w[at.c]; for (let i = 0; i < E; i++) z += (w[at.m + i] * ea[i] + w[at.q + i]) * eb[i]; return z; }
  logit(a, b) { return this.join(this.encode(a, this.A).e, this.encode(b, this.B).e); }
  // adds the slope of the loss for one example; returns the loss
  back(a, b, y, weight = 1) {
    const { w, g, at, A, B } = this, z = this.logit(a, b), p = 1 / (1 + Math.exp(-z)), d = (p - y) * weight;
    g[at.c] += d;
    for (let i = 0; i < E; i++) {
      g[at.m + i] += d * A.e[i] * B.e[i]; g[at.q + i] += d * B.e[i];
      A.de[i] = d * w[at.m + i] * B.e[i] * (1 - A.e[i] ** 2); B.de[i] = d * (w[at.m + i] * A.e[i] + w[at.q + i]) * (1 - B.e[i] ** 2);
    }
    for (const [s, x] of [[A, a], [B, b]]) {
      for (let j = 0; j < H; j++) { let t = 0; for (let i = 0; i < E; i++) t += s.de[i] * w[at.W2 + i * H + j]; s.dh[j] = t * (1 - s.h[j] ** 2); g[at.b1 + j] += s.dh[j]; }
      for (let i = 0; i < E; i++) { g[at.b2 + i] += s.de[i]; for (let j = 0, o = at.W2 + i * H; j < H; j++) g[o + j] += s.de[i] * s.h[j]; }
      for (let k = 0; k < x.length; k += 2) for (let j = 0, o = x[k] * H, v = x[k + 1]; j < H; j++) g[o + j] += s.dh[j] * v;
    }
    return weight * (y ? Math.log1p(Math.exp(-z)) : z > 30 ? z : Math.log1p(Math.exp(z)));
  }
  step(n, rate = 0.003, decay = 0.0002) { // Adam
    const { w, g, m1, m2 } = this, t = ++this.steps, r = rate * Math.sqrt(1 - 0.999 ** t) / (1 - 0.9 ** t);
    for (let i = 0; i < w.length; i++) { const d = g[i] / n; m1[i] += 0.1 * (d - m1[i]); m2[i] += 0.001 * (d * d - m2[i]); w[i] -= r * m1[i] / (Math.sqrt(m2[i]) + 1e-8) + rate * decay * w[i]; g[i] = 0; }
  }
}

/** Real pairs [songs before, the song that came next, weight]: played one after another, side by side in a playlist, heard here. */
export function examples(songs, byId, lists = [], log = []) {
  const yes = [], no = [];
  const known = (id) => { const s = byId.get(id); return s && s.fam !== 'spoken' ? s : null; };
  const line = songs.filter((s) => s.lp).sort((a, b) => a.lp - b.lp); let run = [];
  for (const s of line) { if (run.length && s.lp - run.at(-1).lp > 1500) run = []; if (run.length && run.at(-1).a + run.at(-1).al !== s.a + s.al) yes.push([run.slice(-4), s, 1]); else if (run.length) yes.push([run.slice(-4), s, 0.4]); run.push(s); }
  for (const l of lists) { if (l.ids.length < 4 || l.ids.length > 1200) continue; const x = l.ids.map(known).filter(Boolean); for (let i = 1; i < x.length; i++) yes.push([x.slice(Math.max(0, i - 3), i), x[i], 0.6]); }
  run = []; let last = 0;
  for (const [id, at, v] of log) { const s = known(id); if (!s) continue; if (at - last > 3600) run = []; if (run.length) (v > 0 ? yes : no).push([run.slice(-4), s, 2.5]); if (v > 0) { run.push(s); last = at; } }
  return { yes, no };
}

/** Trains in small portions, so that the page stays alive and shows it happening. */
export class Trainer {
  constructor(net, reader, songs, data, heardOf, seed = 1) {
    this.net = net; this.r = reader; this.heardOf = heardOf; this.rand = rng(seed); this.songs = songs.filter((s) => s.fam !== 'spoken'); this.loss = []; this.seen = 0; this.right = null;
    this.set(data);
  }
  set({ yes, no }) { // every tenth pair is never trained on: it is the exam
    const held = (x) => hash(x[1].id + x[0].at(-1).id) % 10 === 0;
    this.yes = yes.filter((x) => !held(x)); this.exam = yes.filter(held).slice(0, 400); this.no = no;
    const r = rng(5); this.rival = this.exam.map(() => yes[Math.floor(r() * yes.length)][1]);
  }
  any(a) { return a[Math.floor(this.rand() * a.length)]; }
  pair(x, y, w) { const a = this.r.context(x[0], this.heardOf), b = this.r.read(x[1], this.heardOf?.(x[1].id)); this.last = { a, b, y, before: x[0], song: x[1] }; return this.net.back(a, b, y, w); }
  batch(n = 24) {
    if (!this.yes.length) return 0;
    let loss = 0, k = 0;
    for (let i = 0; i < n; i++) {
      const x = this.any(this.yes);
      loss += this.pair(x, 1, x[2]); k += x[2];
      // the wrong answers: any song, and a song that is played often but came after something else
      for (const s of [this.any(this.songs), this.any(this.yes)[1]]) if (s !== x[1]) { loss += this.pair([x[0], s], 0, x[2] / 2); k += x[2] / 2; }
      if (this.no.length && i % 4 === 0) { const s = this.any(this.no); loss += this.pair(s, 0, s[2]); k += s[2]; }
    }
    this.net.step(k); this.seen += n; loss /= k; this.smooth = this.smooth === undefined ? loss : this.smooth * 0.97 + loss * 0.03; return loss;
  }
  // the true next song against one that was played too, but after something else: how often does it prefer the true one?
  test() {
    if (!this.exam.length) return null; let ok = 0;
    this.exam.forEach((x, i) => { const a = this.r.context(x[0], this.heardOf), of = (s) => this.net.logit(a, this.r.read(s, this.heardOf?.(s.id))); const p = of(x[1]), q = of(this.rival[i]); ok += p > q ? 1 : p === q ? 0.5 : 0; });
    return (this.right = ok / this.exam.length);
  }
}

/** Every candidate through the network; the chances are the softmax of its scores. */
export function choose(net, reader, before, songs, { heardOf, avoid = new Set(), n = 12, warm = 0.6, rand = Math.random } = {}) {
  const ea = Float32Array.from(net.encode(reader.context(before, heardOf), net.A).e), near = new Set(before.slice(-8).map((s) => s.a));
  const all = []; for (const s of songs) if (!avoid.has(s.id) && !near.has(s.a) && s.fam !== 'spoken' && s.ms > 60000 && s.ms < 1500000) all.push([net.join(ea, net.encode(reader.read(s, heardOf?.(s.id)), net.B).e), s]);
  all.sort((a, b) => b[0] - a[0]);
  const top = [], artists = new Set(); for (const x of all) { if (artists.has(x[1].a)) continue; artists.add(x[1].a); top.push(x); if (top.length >= n) break; }
  if (!top.length) return null;
  const e = top.map((x) => Math.exp((x[0] - top[0][0]) / warm)), t = e.reduce((a, b) => a + b, 0), list = top.map((x, i) => ({ song: x[1], z: x[0], p: e[i] / t }));
  let r = rand(), pick = 0; while (pick < list.length - 1 && (r -= list[pick].p) > 0) pick++;
  return { list, pick, of: all.length };
}
