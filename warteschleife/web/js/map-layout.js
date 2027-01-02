// Where everything on the map goes. No page in here: it runs as the map's worker and in node tests.
import { AT } from './earth.js';
/** a country's place on a flat earth, in layout units; north is up */
const Q = 2 / 180, PLACE = (() => { const r = new Intl.DisplayNames(['en'], { type: 'region' }), m = new Map(); for (const c in AT) try { m.set(r.of(c), AT[c]); } catch {} return m; })();
export const placeOf = (name) => { const p = PLACE.get(name); return p && [p[0] * Q, -p[1] * Q]; };
const range = (v, edges, names) => { let i = 0; while (i < edges.length && v >= edges[i]) i++; return [i, names[i]]; };
/** what can pull songs together: of(song) is a name, or [place in order, name] for the ordered ones; open ones only get their `max` biggest hubs */
export const CONNECTORS = [
  { id: 'genre', of: (s) => (s.fam && s.fam !== 'no genre' ? s.fam : '') },
  { id: 'bpm', ordered: true, of: (s) => (s.bpm ? [Math.floor(s.bpm / 8), `${Math.floor(s.bpm / 8) * 8} bpm`] : '') },
  { id: 'length', ordered: true, of: (s) => (s.ms ? range(s.ms / 60000, [2, 3, 4, 5, 6, 8, 10], ['under 2 min', '2 to 3 min', '3 to 4 min', '4 to 5 min', '5 to 6 min', '6 to 8 min', '8 to 10 min', 'over 10 min']) : '') },
  { id: 'year', ordered: true, of: (s) => (s.y > 1000 ? [s.y, String(s.y)] : '') },
  { id: 'vibe', of: (s) => s.vibe || '' },
  { id: 'label', max: 250, min: 4, of: (s) => s.label || '' },
  { id: 'artist', max: 300, min: 5, of: (s) => s.a || '' },
  { id: 'country', of: (s) => s.land || '' },
  { id: 'album', max: 250, min: 6, of: (s) => s.al || '' },
  { id: 'key', of: (s) => (s.key ? String(s.key) : '') },
];

/** the hubs of every connector with a strength above 0, and for every song which hub it belongs to (-1: none) */
export function hubsOf(songs, weights) {
  const kinds = [];
  for (const c of CONNECTORS) {
    const w = weights[c.id] | 0; if (!w) continue;
    const seen = new Map(), mine = songs.map((s) => { const v = c.of(s); if (!v) return null; const [at, name] = Array.isArray(v) ? v : [0, v]; let h = seen.get(name); if (!h) seen.set(name, (h = { name, at, n: 0, i: -1 })); h.n++; return h; });
    let list = [...seen.values()];
    if (c.max) list = list.filter((h) => h.n >= c.min);
    list.sort((a, b) => (c.ordered ? a.at - b.at : b.n - a.n || (a.name < b.name ? -1 : 1)));
    if (c.max) list = list.slice(0, c.max);
    if (!list.length) continue;
    list.forEach((h, i) => (h.i = i));
    kinds.push({ id: c.id, w, ordered: !!c.ordered, names: list.map((h) => h.name), count: list.map((h) => h.n), of: Int32Array.from(mine, (h) => (h ? h.i : -1)) });
  }
  return kinds;
}

/** where a song leans inside its group: slow left, fast right, old down, new up, long songs a little further out; songs of one artist lean the same way */
export function leanOf(songs) {
  const n = songs.length, out = new Float32Array(n * 2), z = (of) => {
    const v = songs.map(of), have = v.filter((x) => x > 0), m = have.reduce((a, b) => a + b, 0) / (have.length || 1), sd = Math.sqrt(have.reduce((a, b) => a + (b - m) ** 2, 0) / (have.length || 1)) || 1;
    return v.map((x) => (x > 0 ? Math.max(-2.5, Math.min(2.5, (x - m) / sd)) : 0));
  };
  const bpm = z((s) => s.bpm), year = z((s) => (s.y > 1000 ? s.y : 0)), long = z((s) => (s.ms ? Math.log(s.ms) : 0)), artist = new Map();
  songs.forEach((s, i) => { const l = 1 + 0.25 * long[i]; out[i * 2] = bpm[i] * l; out[i * 2 + 1] = -year[i] * l; if (!s.a) return; const a = artist.get(s.a) || [0, 0, 0]; a[0] += out[i * 2]; a[1] += out[i * 2 + 1]; a[2]++; artist.set(s.a, a); });
  songs.forEach((s, i) => { const a = artist.get(s.a); if (a) for (const k of [0, 1]) out[i * 2 + k] = 0.4 * out[i * 2 + k] + 0.6 * (a[k] / a[2]); });
  return out;
}
/** pushes points apart until they are about `gap` from each other; crowded places grow outward and keep the outline they had */
export function spread(px, py, gap, rounds = 60) {
  const n = px.length, next = new Int32Array(n), head = new Map(), at = (x, y) => Math.floor(x / gap) * 65536 + Math.floor(y / gap);
  for (let it = 0; it < rounds; it++) {
    head.clear(); let moved = 0;
    for (let i = 0; i < n; i++) { const c = at(px[i], py[i]), h = head.get(c); next[i] = h === undefined ? -1 : h; head.set(c, i); }
    for (let i = 0; i < n; i++) {
      let mx = 0, my = 0, seen = 0;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let j = head.get(at(px[i] + a * gap, py[i] + b * gap)) ?? -1, c = 0; j >= 0 && c < 12; j = next[j], c++) {
        if (j === i) continue;
        let x = px[i] - px[j], y = py[i] - py[j], d = Math.hypot(x, y); if (d >= gap) continue;
        if (d < gap * 1e-3) { const t = i * GOLD; x = Math.cos(t); y = Math.sin(t); d = 1; mx += x * gap * 0.5; my += y * gap * 0.5; } else { mx += (x / d) * (gap - d) * 0.5; my += (y / d) * (gap - d) * 0.5; }
        seen++;
      }
      if (seen) { const d = Math.hypot(mx, my), q = d > gap ? gap / d : 1; px[i] += mx * q; py[i] += my * q; moved++; }
    }
    if (!moved) break;
  }
}

const GOLD = Math.PI * (3 - Math.sqrt(5));
/** same input, same picture: hubs settle like a web (shared songs pull), songs sit between their hubs, the strongest connector most */
export function layout(n, kinds, lean = new Float32Array(n * 2), height = null) {
  const H = [], base = [];
  kinds.forEach((k) => { base.push(H.length); k.count.forEach((c, i) => H.push({ k, i, n: c })); });
  const m = H.length, top = Math.max(0, ...kinds.map((k) => k.w));
  // every song lives with its strongest hub; m is the place for songs that nothing pulls
  const dom = new Int32Array(n).fill(-1), lives = new Int32Array(m + 1);
  for (let s = 0; s < n; s++) { let best = 0; kinds.forEach((k, ki) => { if (k.of[s] >= 0 && k.w > best) { best = k.w; dom[s] = base[ki] + k.of[s]; } }); lives[dom[s] < 0 ? m : dom[s]]++; }
  const rad = Array.from(lives, (c) => 0.9 * Math.sqrt(c / Math.max(1, n)) + 0.01);
  const x = new Float64Array(m), y = new Float64Array(m);
  [...H.keys()].sort((a, b) => H[b].n - H[a].n || a - b).forEach((h, r) => { const d = 1.6 * Math.sqrt((r + 0.5) / m), a = r * GOLD; x[h] = d * Math.cos(a); y[h] = d * Math.sin(a); });
  // arranged by country first: every country starts at its place on the earth and is held there
  const geo = kinds.find((k) => k.w === top)?.id === 'country', pin = H.map((h) => (geo && h.k.id === 'country' ? placeOf(h.k.names[h.i]) : null));
  pin.forEach((p, h) => { if (p) { x[h] = p[0]; y[h] = p[1]; } });
  // which hubs share songs
  const edges = [];
  if (m) {
    const share = new Float32Array(m * m), mine = new Int32Array(kinds.length);
    for (let s = 0; s < n; s++) { let c = 0; for (let k = 0; k < kinds.length; k++) { const h = kinds[k].of[s]; if (h >= 0) mine[c++] = base[k] + h; } for (let i = 0; i < c; i++) for (let j = i + 1; j < c; j++) share[mine[i] * m + mine[j]]++; }
    const seen = new Set(), best = Array.from({ length: m }, () => []);
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) { const c = share[a * m + b]; if (!c) continue; const e = (c / Math.sqrt(H[a].n * H[b].n)) * Math.min(H[a].k.w, H[b].k.w) / 4; best[a].push([e, b]); best[b].push([e, a]); }
    best.forEach((l, a) => { for (const [e, b] of l.sort((p, q) => q[0] - p[0] || p[1] - q[1]).slice(0, 5)) { const key = a < b ? a * m + b : b * m + a; if (!seen.has(key)) { seen.add(key); edges.push([a, b, e]); } } });
    kinds.forEach((k, ki) => { if (k.ordered) for (let i = 1; i < k.names.length; i++) edges.push([base[ki] + i - 1, base[ki] + i, k.w / 2]); });
  }
  const dx = new Float64Array(m), dy = new Float64Array(m), push = H.map((h, i) => (lives[i] ? 1 : 0.15)), rounds = m > 500 ? 140 : 260, K = 1.6 / Math.sqrt(m || 1);
  for (let it = 0; it < rounds; it++) {
    dx.fill(0); dy.fill(0); const cool = 0.12 * (1 - it / rounds) + 0.004;
    for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) {
      let ux = x[a] - x[b], uy = y[a] - y[b]; const d = Math.sqrt(ux * ux + uy * uy) || 1e-4; ux /= d; uy /= d;
      let f = (K * K * 0.35 * push[a] * push[b]) / d; const room = (rad[a] + rad[b]) * 1.15; if (lives[a] && lives[b] && d < room) f += (room - d) * 0.5;
      dx[a] += ux * f; dy[a] += uy * f; dx[b] -= ux * f; dy[b] -= uy * f;
    }
    for (const [a, b, e] of edges) { const ux = x[b] - x[a], uy = y[b] - y[a], f = 0.09 * Math.min(1, e); dx[a] += ux * f; dy[a] += uy * f; dx[b] -= ux * f; dy[b] -= uy * f; }
    for (let a = 0; a < m; a++) { if (pin[a]) { dx[a] += (pin[a][0] - x[a]) * 0.5; dy[a] += (pin[a][1] - y[a]) * 0.5; } else { dx[a] -= x[a] * 0.06; dy[a] -= y[a] * 0.06; } const d = Math.hypot(dx[a], dy[a]); if (d > cool) { dx[a] *= cool / d; dy[a] *= cool / d; } x[a] += dx[a]; y[a] += dy[a]; }
  }
  // songs: a group gets as much room as it has songs and grows lobes toward what they lean to: tempo, year and their other hubs
  const px = new Float32Array(n), py = new Float32Array(n), SECT = 48, mine = Array.from({ length: m + 1 }, () => []);
  let low = 0; for (let h = 0; h < m; h++) if (lives[h]) low = Math.max(low, y[h] + rad[h]);
  for (let s = 0; s < n; s++) mine[dom[s] < 0 ? m : dom[s]].push(s);
  mine.forEach((list, h) => {
    if (!list.length) return;
    const cx = h < m ? x[h] : 0, cy = h < m ? y[h] : m ? low + rad[m] * 0.8 : 0, vx = new Float64Array(list.length), vy = new Float64Array(list.length); let ax = 0, ay = 0;
    list.forEach((s, i) => {
      vx[i] = lean[s * 2]; vy[i] = lean[s * 2 + 1];
      kinds.forEach((k, ki) => { const o = k.of[s] < 0 ? -1 : base[ki] + k.of[s]; if (o < 0 || o === h) return; const ux = x[o] - cx, uy = y[o] - cy, d = Math.hypot(ux, uy) || 1, q = (1.5 * k.w) / top; vx[i] += (ux / d) * q; vy[i] += (uy / d) * q; });
      ax += vx[i]; ay += vy[i];
    });
    ax /= list.length; ay /= list.length;
    const room = new Float64Array(SECT), ang = new Float64Array(list.length), far = new Float64Array(list.length);
    list.forEach((s, i) => { const a = ((s * 0.618034) % 1) * 2 * Math.PI, b = 0.4 * Math.sqrt((s * 0.754878) % 1), ux = vx[i] - ax + b * Math.cos(a), uy = vy[i] - ay + b * Math.sin(a); ang[i] = ((Math.atan2(uy, ux) / (2 * Math.PI) + 1) % 1) * SECT; far[i] = Math.hypot(ux, uy); for (let q = -4; q <= 4; q++) room[(Math.floor(ang[i]) + q + SECT) % SECT] += (5 - Math.abs(q)) / 25; });
    // how far out a song is among those that lean the same way decides its distance, so the density is even
    const by = Array.from({ length: SECT }, () => []); list.forEach((s, i) => by[Math.floor(ang[i]) % SECT].push(i));
    by.forEach((l) => l.sort((p, q) => far[p] - far[q] || p - q).forEach((i, nth) => {
      const at = ang[i] - 0.5, a = Math.floor(at), f = at - a, wide = room[(a + SECT) % SECT] * (1 - f) + room[(a + 1) % SECT] * f, d = rad[h] * Math.sqrt((wide * SECT) / list.length) * Math.sqrt((nth + 0.5) / l.length), th = (ang[i] / SECT) * 2 * Math.PI;
      px[list[i]] = cx + d * Math.cos(th); py[list[i]] = cy + d * Math.sin(th);
    }));
  });
  const gap = 1.3 / Math.sqrt(n || 1); 
  // songs next to each other in tempo or in year inside a hub hold on to each other: coasts, bays and bridges come from that
  const ties = [];
  const tie = (list, w) => {
    for (const l of list) for (const o of [0, 1]) { l.sort((a, b) => lean[a * 2 + o] - lean[b * 2 + o] || a - b); for (let i = 1; i < l.length; i++) ties.push([l[i - 1], l[i], w]); }
  };
  const lead = kinds.find((k) => k.w === top);
  kinds.forEach((k) => { const list = k.names.map(() => []); for (let s = 0; s < n; s++) if (k.of[s] >= 0) list[k.of[s]].push(s); tie(list, k === lead ? 0.22 : 0.05 * (k.w / top) ** 2); });
  tie([mine[m]], 0.22);
  for (let it = 0; it < 70; it++) {
    const cool = 1 - it / 70;
    for (const [a, b, w] of ties) { const ux = px[b] - px[a], uy = py[b] - py[a], d = Math.hypot(ux, uy); if (d < gap) continue; const f = Math.min(w * cool * (d - gap), gap * 3) / d; px[a] += ux * f; py[a] += uy * f; px[b] -= ux * f; py[b] -= uy * f; }
    spread(px, py, gap, 2);
  }
  spread(px, py, gap, 30);
  // a hub is named where its songs ended up
  const mid = Array.from({ length: m }, () => [0, 0, 0]);
  kinds.forEach((k, ki) => { for (let s = 0; s < n; s++) if (k.of[s] >= 0) { const c = mid[base[ki] + k.of[s]]; c[0] += px[s]; c[1] += py[s]; c[2]++; } });
  mid.forEach((c, h) => { if (c[2]) { x[h] = c[0] / c[2]; y[h] = c[1] / c[2]; } });
  // one size for every arrangement: nearly everything within 1000
  const dist = Float32Array.from(px, (v, i) => Math.hypot(v, py[i])).sort(), scale = 1000 / (dist[Math.floor(dist.length * 0.98)] || 1);
  for (let s = 0; s < n; s++) { px[s] *= scale; py[s] *= scale; }
  const main = kinds.reduce((a, k) => (k.w > (a?.w ?? 0) ? k : a), null), land = geo ? null : landOf(px, py, gap * scale, height, main?.of);
  return { land, x: px, y: py, dom, hx: Float32Array.from(x, (v) => v * scale), hy: Float32Array.from(y, (v) => v * scale), hr: Float32Array.from(rad, (v) => v * scale), edges: edges.sort((a, b) => b[2] - a[2]).slice(0, 500).map((e) => [e[0], e[1]]), gap: gap * scale, earth: geo ? Q * scale : 0 };
}

/** how high a song stands: how often it was played, more for a favourite */
export const heightOf = (songs) => Float32Array.from(songs, (s) => Math.log1p(s.p || 0) + (s.fav ? 2 : 0));
/** a blur that costs the same for any radius: a running sum along rows, then along columns */
function blur(v, N, r) {
  const t = new Float32Array(N * N), w = 2 * r + 1;
  for (const [a, b] of [[N, 1], [1, N]]) {
    const from = a === N ? v : t, to = a === N ? t : v;
    for (let i = 0; i < N; i++) { let sum = 0; for (let j = -r; j <= r; j++) sum += from[i * a + Math.max(0, Math.min(N - 1, j)) * b];
      for (let j = 0; j < N; j++) { to[i * a + j * b] = sum / w; sum += from[i * a + Math.min(N - 1, j + r + 1) * b] - from[i * a + Math.max(0, j - r) * b]; } }
  }
}
/** the islands as a picture: red is land (a lone song reaches 0.5, the coast is at 0.2), green how high it stands */
export function landOf(px, py, gap, height, group = null, N = 384) {
  const n = px.length; if (!n) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, px[i]); x1 = Math.max(x1, px[i]); y0 = Math.min(y0, py[i]); y1 = Math.max(y1, py[i]); }
  const pad = gap * 4, size = Math.max(x1 - x0, y1 - y0) + 2 * pad, cell = size / N; x0 -= pad + (size - 2 * pad - (x1 - x0)) / 2; y0 -= pad + (size - 2 * pad - (y1 - y0)) / 2;
  const at = (i) => Math.floor((py[i] - y0) / cell) * N + Math.floor((px[i] - x0) / cell);
  const once = (weigh, r, passes) => { const v = new Float32Array(N * N); for (let i = 0; i < n; i++) v[at(i)] += weigh(i); for (let p = 0; p < passes; p++) blur(v, N, r); return v; };
  const r = Math.max(1, Math.round((0.55 * gap) / cell)), here = once(() => 1, r, 3), high = once((i) => (height ? height[i] : 1), Math.max(2, r * 3), 3);
  const lone = new Float32Array(N * N); lone[(N >> 1) * N + (N >> 1)] = 1; for (let p = 0; p < 3; p++) blur(lone, N, r);
  const one = lone[(N >> 1) * N + (N >> 1)], data = new Uint8Array(N * N * 4);
  let top = 1e-9; for (let i = 0; i < N * N; i++) if (here[i] > one * 0.4 && high[i] > top) top = high[i];
  for (let i = 0; i < N * N; i++) { data[i * 4] = Math.min(255, (here[i] / one) * 127.5); data[i * 4 + 1] = Math.min(255, (high[i] / top) * 255); data[i * 4 + 3] = 255; }
  if (group) sea(data, N, px.map((v, i) => at(i)), group);
  return { x0, y0, size, N, data };
}
/** every land cell goes to the nearest group; where two groups meet the land is cut by a channel of sea */
function sea(data, N, cells, group) {
  const own = new Int32Array(N * N).fill(-1), q = [];
  for (let i = 0; i < cells.length; i++) if (group[i] >= 0 && own[cells[i]] < 0 && data[cells[i] * 4] >= 51) { own[cells[i]] = group[i]; q.push(cells[i]); }
  for (let h = 0; h < q.length; h++) { const j = q[h], x = j % N;
    for (const m of [x > 0 ? j - 1 : -1, x < N - 1 ? j + 1 : -1, j - N, j + N]) if (m >= 0 && m < N * N && own[m] < 0 && data[m * 4] >= 51) { own[m] = own[j]; q.push(m); } }
  const cut = [];
  for (let j = 0; j < N * N; j++) { const o = own[j], x = j % N; if (o < 0) continue;
    if ((x < N - 1 && own[j + 1] >= 0 && own[j + 1] !== o) || (j + N < N * N && own[j + N] >= 0 && own[j + N] !== o)) cut.push(j); }
  for (const j of cut) for (const m of [j, j + 1, j + N, j + N + 1]) if (m < N * N) data[m * 4] = 0;
}

/** a walk along the connections: the next song shares as much as possible with this one and lies near it */
export function walk(kinds, x, y, who, start, len = 40) {
  const out = [start], been = new Uint8Array(x.length); been[start] = 1; let at = start;
  while (out.length < len) {
    let best = -1, top = -Infinity; const a = who[at], b = who[out[out.length - 2]];
    for (let j = 0; j < x.length; j++) {
      if (been[j]) continue;
      let v = -Math.hypot(x[j] - x[at], y[j] - y[at]) / 60 - (who[j] === a ? 6 : who[j] === b ? 3 : 0) + (((j * 2654435761 + out.length * 40503) >>> 0) / 4294967296) * 1.5;
      for (let k = 0; k < kinds.length; k++) { const h = kinds[k].of[at]; if (h >= 0 && kinds[k].of[j] === h) v += kinds[k].w; }
      if (v > top) { top = v; best = j; }
    }
    if (best < 0) break;
    out.push((at = best)); been[best] = 1;
  }
  return out;
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = (e) => { const r = layout(e.data.n, e.data.kinds, e.data.lean, e.data.height); self.postMessage({ ...r, job: e.data.job }, [...(r.land ? [r.land.data.buffer] : []), r.x.buffer, r.y.buffer, r.dom.buffer, r.hx.buffer, r.hy.buffer, r.hr.buffer]); };
