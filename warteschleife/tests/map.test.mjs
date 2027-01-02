import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hubsOf, layout, leanOf, walk } from '../web/js/map-layout.js';

const songs = Array.from({ length: 600 }, (_, i) => ({ fam: ['house', 'techno', 'jazz', 'no genre'][i % 4], bpm: 60 + (i % 7) * 20, label: i % 5 ? 'L' + (i % 3) : '', a: 'A' + (i % 40), al: '', y: i % 9 ? 1990 + (i % 30) : 0, ms: 60000 + i * 900, vibe: i % 2 ? 'calm' : '' }));
const W = { genre: 4, bpm: 2, label: 1 };

test('hubs: only chosen connectors, ordered ones in order, rare labels left out', () => {
  const k = hubsOf(songs, { ...W, vibe: 0, year: 1, artist: 1 });
  assert.deepEqual(k.map((x) => x.id), ['genre', 'bpm', 'year', 'label', 'artist']);
  assert.deepEqual(k[1].names.map((n) => parseInt(n)), [56, 80, 96, 120, 136, 160, 176]);
  assert.equal(k[0].of[3], -1);
  assert.equal(k[0].count.reduce((a, b) => a + b), 450);
});
test('layout: the same input gives the same picture, everything finite, songs near their strongest hub', () => {
  const a = layout(songs.length, hubsOf(songs, W)), b = layout(songs.length, hubsOf(songs, W));
  assert.deepEqual(a.x, b.x); assert.deepEqual(a.y, b.y); assert.deepEqual(a.hx, b.hx);
  assert.ok([...a.x, ...a.y, ...a.hx, ...a.hy].every(Number.isFinite));
  const top = [0, 1, 2], to = (i, h) => Math.hypot(a.x[i] - a.hx[h], a.y[i] - a.hy[h]), in3 = songs.map((_, i) => i).filter((i) => top.includes(a.dom[i]));
  const own = in3.filter((i) => top.every((h) => to(i, a.dom[i]) <= to(i, h))).length / in3.length;
  assert.ok(own > 0.7, String(own));
});
test('layout: nothing to pull gives a ring, no songs gives nothing', () => {
  const a = layout(3, []); assert.ok([...a.x, ...a.y].every(Number.isFinite));
  assert.equal(layout(0, []).x.length, 0);
});
test('walk: starts where asked, never twice, and mostly stays among shared hubs', () => {
  const k = hubsOf(songs, W), l = layout(songs.length, k), path = walk(k, l.x, l.y, songs.map((s) => s.a), 1, 30);
  assert.equal(path[0], 1); assert.equal(path.length, 30); assert.equal(new Set(path).size, 30);
  const shared = path.slice(1).filter((s, i) => songs[s].fam === songs[path[i]].fam).length;
  assert.ok(shared > 20, String(shared));
});
test('layout: tempo and year shape a group, and points keep some room', () => {
  const lean = leanOf(songs), k = hubsOf(songs, { genre: 4 }), l = layout(songs.length, k, lean), mean = (f, v) => { const m = songs.map((s, i) => i).filter((i) => songs[i].fam === 'house' && f(songs[i])); return m.reduce((a, i) => a + v[i], 0) / m.length; };
  assert.ok(mean((s) => s.bpm > 140, l.x) > mean((s) => s.bpm < 90, l.x) + 5);
  assert.ok(mean((s) => s.y > 2010, l.y) < mean((s) => s.y > 0 && s.y < 2000, l.y));
  let close = 0; for (let i = 0; i < songs.length; i++) for (let j = i + 1; j < songs.length; j++) if (Math.hypot(l.x[i] - l.x[j], l.y[i] - l.y[j]) < l.gap * 0.3) close++;
  assert.ok(close < songs.length * 0.1, String(close));
});

test('groups far apart become islands with sea between them', async () => {
  const { landOf } = await import('../web/js/map-layout.js');
  const px = [], py = [];
  for (let i = 0; i < 200; i++) { const g = i % 2 ? 600 : -600; px.push(g + (i % 14) * 10); py.push(Math.floor(i / 14) * 10); }
  const L = landOf(Float32Array.from(px), Float32Array.from(py), 10, null), red = (x, y) => L.data[(Math.floor((y - L.y0) / (L.size / L.N)) * L.N + Math.floor((x - L.x0) / (L.size / L.N))) * 4];
  assert.ok(red(-530, 70) > 51, 'land on the left island');
  assert.ok(red(670, 70) > 51, 'land on the right island');
  assert.ok(red(50, 70) < 20, 'sea between them');
  const lone = landOf(Float32Array.of(0), Float32Array.of(0), 10, null);
  assert.ok(lone.data[((lone.N >> 1) * lone.N + (lone.N >> 1)) * 4] > 51, 'a lone song is a small island');
});

test('two groups that touch are cut apart by sea', async () => {
  const { landOf } = await import('../web/js/map-layout.js');
  const px = [], py = [], g = [];
  for (let i = 0; i < 400; i++) { px.push((i % 40) * 10); py.push(Math.floor(i / 40) * 10); g.push(i % 40 < 20 ? 0 : 1); }
  const L = landOf(Float32Array.from(px), Float32Array.from(py), 10, null, Int32Array.from(g)), c = L.size / L.N;
  const row = Math.floor((45 - L.y0) / c), red = (x) => L.data[(row * L.N + Math.floor((x - L.x0) / c)) * 4];
  assert.ok(red(50) > 51 && red(350) > 51, 'both halves are land');
  let water = false; for (let x = 150; x < 250; x += c / 2) if (red(x) < 51) water = true;
  assert.ok(water, 'a channel between them');
});
