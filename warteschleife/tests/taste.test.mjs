import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, rng } from '../web/js/core.js';
import * as T from '../web/js/taste.js';
import { Net, Reader, Trainer, examples, choose, H } from '../web/js/net.js';

const NOW = 1_800_000_000, G = ['dub techno', 'jazz', 'harsh noise', 'chillwave', 'house'];
function library(n = 1500) { // artists stay in one genre; techno and jazz are played, noise is not
  const r = rng(3), songs = Array.from({ length: n }, (_, i) => { const a = i % 90, g = a % 5; return { id: 's' + i, t: 'song ' + i, a: 'artist ' + a, al: 'album ' + (i % 180), aa: '', g: G[g], y: 2000 + g, b: 0, ms: 240000, ad: 0, p: g < 2 && r() < 0.3 ? 5 : 0, lp: 0, sk: 0 }; });
  return prepare(songs, {}, {}, new Set(['s0', 's1', 's5']));
}
const songs = library(), byId = new Map(songs.map((s) => [s.id, s])), t = T.learn(songs, [], NOW);

test('week starts on monday', () => { assert.equal(T.weekOf(new Date(2026, 11, 27)), '2026-12-21'); assert.equal(T.weekOf(new Date(2026, 11, 28, 0, 1)), '2026-12-28'); });
test('taste prefers what is played, and skips count against', () => {
  const by = (g) => songs.filter((s) => s.g === g && !s.p && !s.fav), mean = (l, f = t) => l.reduce((n, s) => n + f.score(s), 0) / l.length;
  assert.ok(mean(by('jazz')) > mean(by('harsh noise')) + 0.5);
  const s = by('jazz')[0], u = T.learn(songs, [[s.id, NOW - 60, -1], [s.id, NOW - 30, -1]], NOW); assert.ok(u.score(s) < t.score(s) - 1);
});
test('weekly: thirty unplayed songs, one per artist, same all week, new next week', () => {
  const a = T.weekly(songs, t, '2026-12-21'), b = T.weekly(songs, t, '2026-12-21'), c = T.weekly(songs, t, '2026-12-28', a);
  assert.equal(a.length, 30); assert.deepEqual(a, b); assert.ok(a.every((i) => byId.get(i).p === 0 && !byId.get(i).fav)); assert.equal(new Set(a.map((i) => byId.get(i).a)).size, 30); assert.ok(!c.some((i) => a.includes(i)));
  assert.ok(a.filter((i) => ['jazz', 'dub techno'].includes(byId.get(i).g)).length >= 15);
});
test('a tiny or empty library does not hang', () => { for (const n of [0, 1, 3]) { const x = songs.slice(0, n), l = T.learn(x, [], NOW); T.weekly(x, l, 'w'); T.mightLike(x, l, 1); T.longAgo(x, l, 1); assert.ok(T.onAir(x.map((s) => [s, 1]), l, x.slice(0, 1), 9).length <= 9); } });
test('stations stay on topic and spread artists', () => {
  const pool = T.tuned('station:chillwave', songs, byId); assert.ok(pool.length > 100 && pool.every(([s]) => s.g === 'chillwave'));
  const x = T.onAir(pool, t, [], 40, rng(1)); assert.equal(new Set(x.map((s) => s.id)).size, 40); x.forEach((s, i) => assert.ok(!x.slice(Math.max(0, i - 6), i).some((o) => o.a === s.a)));
  assert.ok(T.tuned('song:s0', songs, byId).slice(0, 50).every(([s]) => s.g === 'dub techno')); assert.equal(T.tuned('song:gone', songs, byId).length, 0);
});
test('because: others, close by', () => { const x = T.because(songs, 'artist 0', t, 1); assert.equal(x.length, 40); assert.ok(x.slice(0, 20).every((i) => byId.get(i).g === 'dub techno' && byId.get(i).a !== 'artist 0')); });
test('bandcamp page: grid, extra data, odd addresses', () => {
  const x = T.bandcampPage(`<meta property="og:title" content="A &amp; B"><li class="music-grid-item x"><a href="/album/one"><p class="title"> One &lt;1&gt; </p></a></li><li class="music-grid-item"><a href="https://z.bandcamp.com/album/two?label=1&amp;tab=music"><p class="title">Two<br><span class="artist-override"> Zed </span></p></a></li><li class="music-grid-item"><a href="javascript:alert(1)"><p class="title">bad</p></a></li><ol data-client-items="[{&quot;artist&quot;:&quot;Y&quot;,&quot;title&quot;:&quot;Three&quot;,&quot;page_url&quot;:&quot;/album/three&quot;}]">`, 'https://a.bandcamp.com/music');
  assert.deepEqual(x, [{ artist: 'A & B', title: 'One <1>', link: 'https://a.bandcamp.com/album/one' }, { artist: 'Zed', title: 'Two', link: 'https://z.bandcamp.com/album/two' }, { artist: 'Y', title: 'Three', link: 'https://a.bandcamp.com/album/three' }]);
  const o = T.owned([{ a: 'Björk', aa: '', al: 'Post (Remastered)', t: 'Army of Me' }]); assert.ok(o.artist('bjork') && o.album('POST') && !o.album('Debut'));
});
test('network: backpropagation agrees with the measured slope', () => {
  const net = new Net(6, 2), a = [0, 1, 3, -0.5], b = [1, 0.7, 3, 0.4, 5, 1], loss = () => { const z = net.logit(a, b); return Math.log1p(Math.exp(-z)); };
  net.w.set(Float32Array.from(net.w, (x, i) => x + 0.01 * (i % 7))); net.back(a, b, 1); const g = Float32Array.from(net.g); let most = 0;
  for (let i = 0; i < net.w.length; i++) { const w = net.w[i], d = 0.01; net.w[i] = w + d; const up = loss(); net.w[i] = w - d; const down = loss(); net.w[i] = w; most = Math.max(most, Math.abs((up - down) / (2 * d) - g[i])); }
  assert.ok(most < 0.002, 'off by ' + most);
});
test('network: learns from plays which song follows, on pairs it has never seen', () => {
  const r = rng(8), log = []; let at = NOW, g = 0; // a listener who stays in a genre for five songs
  for (let i = 0; i < 1500; i++) { if (i % 5 === 0) g = Math.floor(r() * 5); let s; do s = songs[Math.floor(r() * songs.length)]; while (s.g !== G[g]); log.push([s.id, at += i % 5 ? 240 : 9000, 1]); }
  const reader = new Reader(Reader.tagsOf(songs)), net = new Net(reader.size), tr = new Trainer(net, reader, songs, examples(songs, byId, [], log));
  assert.ok(tr.exam.length > 50 && !tr.exam.some((x) => tr.yes.includes(x))); const before = tr.test(); for (let i = 0; i < 400; i++) tr.batch(); const after = tr.test();
  // one rival in five shares the genre, so about 0.9 is the best there is
  assert.ok(after > 0.85 && after > before + 0.05, `${before} -> ${after}`);
  const c = choose(net, reader, songs.filter((s) => s.g === 'jazz').slice(0, 4), songs, { rand: rng(1) }); assert.ok(c.list.filter((x) => x.song.g === 'jazz').length >= 9); assert.ok(Math.abs(c.list.reduce((n, x) => n + x.p, 0) - 1) < 1e-6);
});
test('network: a skip after a play becomes a lesson against that song', () => {
  const [a, b, c] = songs, { yes, no } = examples(songs, byId, [], [[a.id, NOW, 1], [b.id, NOW + 200, -1], [c.id, NOW + 400, 1]]);
  assert.ok(no.some(([before, s]) => s.id === b.id && before[0].id === a.id), 'the skipped song is a no');
  assert.ok(yes.some(([, s]) => s.id === c.id) && !yes.some(([, s]) => s.id === b.id));
});
