import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMILIES, VIBES, prepare, match, select, facets, shuffled, suggest, nameFor, normLabel, clipSpot } from '../web/js/core.js';

const NOW = 1_800_000_000;
let n = 0;
const song = (o = {}) => ({ id: 's' + n++, t: 'Title', a: 'Artist', al: 'Album', aa: '', g: '', y: 0, b: 0, ms: 200000, ad: 0, p: 0, ...o });
const one = (o, ...extra) => {
  const s = song(o);
  const [heard, labels, own] = extra;
  const by = v => v ? { [s.id]: v } : {};
  prepare([s], by(heard), by(labels), new Set(), by(own));
  return s;
};

// deterministic invented library
function library(size) {
  let x = 7;
  const r = k => (x = (x * 48271) % 2147483647) % k;
  const genres = ['techno', 'deep house', 'Drum & Bass', 'ambient', 'hip hop, trap, London', 'electronic, Pakaa', 'Jazz', 'idm', ''];
  const songs = [], heard = {}, labels = {};
  for (let i = 0; i < size; i++) {
    const s = song({ t: 'Song ' + r(9999), a: 'Band ' + r(size / 10 | 0), al: 'Record ' + r(500), g: genres[r(genres.length)], b: r(5) ? 80 + r(100) : 0, ad: NOW - r(400) * 86400, p: r(3), y: 1990 + r(36) });
    songs.push(s);
    heard[s.id] = { b: 90 + r(80), s: r(100) / 100, e: -30 + r(25), c: 500 + r(4000) };
    if (r(2)) labels[s.id] = { label: 'Imprint ' + r(30), genres: ['house'] };
  }
  const favs = new Set(songs.filter((_, i) => i % 50 === 0).map(s => s.id));
  return prepare(songs, heard, labels, favs);
}

test('families from messy tags', () => {
  const cases = {
    'electronic, Pakaa': 'electronic', 'Electronic': 'electronic', 'Electronica': 'electronic', 'Électronique': 'electronic',
    'hip hop, trap, London': 'hip hop', 'Jazz\0Avant-Garde': 'jazz', 'Electronic / House': 'house', 'Drum & Bass': 'drum & bass',
    'electronic, drum&bass, electro': 'drum & bass', 'Darkstep': 'drum & bass', 'tech house': 'house', 'dub techno': 'techno',
    'Trip-Hop': 'hip hop', 'trip hop': 'hip hop', 'deep house, techno': 'house', 'electronic, minimal, house': 'house',
    'alternative, electronic': 'electronic', 'Alternative': 'rock', 'alternative, electronic, ambient, dub': 'ambient',
    'electroacoustic': 'experimental', 'Minimal': 'techno', 'Speech': 'spoken', 'Game': 'soundtrack', 'R&B': 'soul',
    'Paris': 'no genre', 'Other': 'no genre', 'Genre': 'no genre', '': 'no genre',
  };
  for (const [g, fam] of Object.entries(cases)) assert.equal(one({ g }).fam, fam, JSON.stringify(g));
  for (const f of Object.values(cases)) assert.ok(FAMILIES.includes(f));
});

test('tags drop places, junk and artist names', () => {
  assert.deepEqual(one({ g: 'electronic, Pakaa' }).tags, ['electronic']);
  assert.deepEqual(one({ g: 'Paris' }).tags, []);
  assert.deepEqual(one({ a: 'Nobody Much', g: 'electronic, nobody much, dnb, Somewhere' }).tags, ['electronic', 'drum & bass']);
  assert.deepEqual(one({ g: 'House, Electro, Deep House' }).tags, ['house', 'electro', 'deep house']);
});

test('label genres fill an empty tag; own wins', () => {
  assert.equal(one({ g: '' }, null, { label: 'X', genres: ['dub techno'] }).fam, 'techno');
  assert.equal(one({ g: 'jazz' }, null, { label: 'X', genres: ['techno'] }).fam, 'jazz');
  const s = one({ g: 'jazz', b: 100 }, { b: 1, s: 1, e: 0, c: 0 }, { label: 'Found' }, { bpm: 133.33, fam: 'house', label: 'Mine', vibe: 'hard' });
  assert.deepEqual([s.fam, s.bpm, s.label, s.vibe], ['house', 133.3, 'Mine', 'hard']);
});

test('bpm: tag, heard, folding', () => {
  const h = (b, s = 0.5) => ({ b, s, e: -10, c: 1000 });
  assert.equal(one({ b: 90, g: 'house' }, h(124)).bpm, 90);
  assert.equal(one({ g: 'drum & bass' }, h(86)).bpm, 172);
  assert.equal(one({ g: 'house' }, h(62)).bpm, 124);
  assert.equal(one({ g: 'hip hop' }, h(170)).bpm, 85);
  assert.equal(one({ g: 'house' }, h(100)).bpm, 100);
  assert.equal(one({ g: 'house' }, h(124, 0.1)).bpm, 0);
  assert.equal(one({ g: 'ambient' }, h(100, 0.2)).bpm, 0);
  assert.equal(one({ g: 'ambient' }, h(100, 0.3)).bpm, 100);
});

test('vibes, fav, hay, label spelling', () => {
  assert.equal(one({}).vibe, '');
  assert.ok(library(300).every(s => VIBES.includes(s.vibe)));
  assert.equal(normLabel('Perlon Records'), normLabel('PERLON'));
  const songs = [song({ t: 'Été' }), song(), song()];
  prepare(songs, {}, { [songs[0].id]: { label: 'PERLON' }, [songs[1].id]: { label: 'Perlon' }, [songs[2].id]: { label: 'Perlon' } }, new Set([songs[0].id]));
  assert.deepEqual(songs.map(s => s.label), ['Perlon', 'Perlon', 'Perlon']);
  assert.deepEqual(songs.map(s => s.fav), [true, false, false]);
  assert.ok(match(songs[0], { q: 'ete PERL', labels: ['perlon records'], fav: true }));
  assert.ok(!match(songs[0], { labels: [''] }));
});

test('match: or within a key, and between keys', () => {
  const s = one({ g: 'techno', b: 128, y: 2001, ad: NOW - 86400 * 10 });
  assert.ok(match(s, {}, NOW));
  assert.ok(match(s, { fams: ['house', 'techno'], bpm: [126, 132], years: [2000, 2005], days: 30, unplayed: true, labels: [''], artists: ['Artist'], tags: ['techno'] }, NOW));
  assert.ok(!match(s, { fams: ['techno'], bpm: [130, 132] }, NOW));
  assert.ok(!match(s, { days: 5 }, NOW));
});

test('orders and limits', () => {
  const lib = library(600);
  const bpms = o => select(lib, { order: o }, 1, NOW).map(s => s.bpm);
  const up = bpms('bpm up'), known = up.filter(Boolean);
  assert.deepEqual(up, [...known.toSorted((a, b) => a - b), ...up.filter(b => !b)]);
  assert.deepEqual(bpms('bpm down').slice(0, known.length), known.toReversed());
  const arc = bpms('arc').filter(Boolean), peak = arc.indexOf(Math.max(...arc));
  assert.ok(Math.abs(peak / arc.length - 2 / 3) < 0.05);
  assert.ok(arc.slice(1, peak).every((b, i) => b >= arc[i]));
  const newest = select(lib, { order: 'added', limit: 10 }, 1, NOW);
  assert.deepEqual(newest.map(s => s.ad), lib.map(s => s.ad).sort((a, b) => b - a).slice(0, 10));
  const a = select(lib, { limit: 50, order: 'mixed' }, 3, NOW), b = select(lib, { limit: 50, order: 'mixed' }, 3, NOW);
  assert.equal(a.length, 50);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, select(lib, { limit: 50, order: 'mixed' }, 4, NOW));
  assert.ok(a.every((s, i) => !i || s.a !== a[i - 1].a));
});

test('facets ignore their own key', () => {
  const lib = library(1000);
  const f = facets(lib, { fams: ['techno'], fav: true }, NOW);
  assert.equal(f.fams.reduce((t, [, c]) => t + c, 0), lib.filter(s => s.fav).length);
  assert.equal(f.favs, lib.filter(s => s.fam === 'techno' && s.fav).length);
  assert.equal(f.hist.length, 65);
  assert.ok(f.labels.every(([name, c], i) => name && (!i || c <= f.labels[i - 1][1])));
  assert.equal(f.nobpm, lib.filter(s => s.fam === 'techno' && s.fav && !s.bpm).length);
});

test('shuffle modes', () => {
  const lib = library(2000), ids = lib.map(s => s.id), byId = new Map(lib.map(s => [s.id, s]));
  for (const mode of ['all', 'tempo']) {
    const out = shuffled(ids, byId, mode, 5, ids[42]);
    assert.equal(out[0], ids[42]);
    assert.equal(out.length, ids.length);
    assert.equal(new Set(out).size, ids.length);
    assert.deepEqual(out, shuffled(ids, Object.fromEntries(byId), mode, 5, ids[42]));
  }
  const timed = shuffled(ids, byId, 'tempo', 5).map(id => byId.get(id)).filter(s => s.bpm);
  const close = timed.slice(1).filter((s, i) => [0.5, 1, 2].some(k => Math.abs(s.bpm * k / timed[i].bpm - 1) < 0.045)).length;
  assert.ok(close / (timed.length - 1) > 0.95, `close ${close}/${timed.length}`);
  assert.ok(timed.slice(1).filter((s, i) => s.a === timed[i].a).length < 5);
});

test('suggestions and names', () => {
  const lib = library(3000);
  const out = suggest(lib);
  assert.ok(out.length > 10 && out.length <= 40);
  assert.equal(new Set(out.map(p => p.name)).size, out.length);
  for (const p of out) {
    assert.ok(p.n >= 15 && p.name === p.name.toLowerCase());
    assert.equal(select(lib, p.rule, 1).length, p.n, p.name);
  }
  assert.equal(nameFor({ fams: ['techno'], bpm: [126, 132] }), 'techno 126-132');
  assert.equal(nameFor({ fams: ['house'], vibes: ['deep'] }), 'house, deep');
  assert.equal(nameFor({ labels: ['Perlon'] }), 'label: perlon');
  assert.equal(nameFor({}), 'all songs');
});

test('songs without an artist come last', () => {
  const two = library(2); two[0].a = ''; two[1].a = 'zz';
  prepare(two);
  assert.equal(select(two, { order: 'artist' }, 1)[0].a, 'zz');
});

test('fast enough on 20 000 songs', () => {
  const lib = library(20000), byId = new Map(lib.map(s => [s.id, s]));
  const time = f => { // best of three, so a busy machine does not fail it
    let best = Infinity;
    for (let i = 0; i < 3; i++) { const t = performance.now(); f(); best = Math.min(best, performance.now() - t); }
    return best;
  };
  const rules = [{}, { q: 'song 1' }, { fams: ['techno', 'house'], order: 'arc' }, { order: 'mixed' }, { order: 'bpm up' }, { order: 'label' }, { limit: 100, order: 'title' }];
  for (const rule of rules) {
    const ms = time(() => select(lib, rule, 1, NOW));
    assert.ok(ms < 30, `${JSON.stringify(rule)} took ${ms.toFixed(1)} ms`);
  }
  const some = lib.slice(0, 2000).map(s => s.id);
  for (const mode of ['all', 'tempo']) assert.ok(time(() => shuffled(some, byId, mode, 1)) < 200);
});

test('a scheme from a cover: fields in its commonest hue, light in its strongest; grey covers stay grey', async () => {
  const { fromPixels, THEMES } = await import('../web/js/themes.js'), px = (n, c) => Array.from({ length: n }, () => [...c, 255]).flat();
  const [dark] = fromPixels([...px(80, [30, 60, 120]), ...px(20, [250, 40, 20])]), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(rgb(dark[0])[2] > rgb(dark[0])[0]); assert.ok(rgb(dark[5])[0] > rgb(dark[5])[2]); assert.equal(fromPixels(px(50, [90, 90, 92])), THEMES.ink);
});

test('favourites survive a slow or refusing Music', async () => {
  const { mergeFavs } = await import('../web/js/core.js'), A = 'A'.repeat(16), B = 'B'.repeat(16), E = 'C'.repeat(16);
  // Music says A and B. A was taken off here and not sent yet, C put on; l7 is not a song of Music
  assert.deepEqual([...mergeFavs([A, B], new Set([A, 'l7']), { [A]: false, [E]: true })].sort(), [B, E, 'l7']);
});

test('rekordbox songs from albums under three tracks, or with no album, go into a compilation', async () => {
  const { lone } = await import('../web/js/core.js');
  const s = (id, al) => ({ id, al, path: '/x/' + id });
  const few = lone([s('a1', 'Whole'), s('a2', 'whole '), s('a3', 'Whole'), s('b1', 'Half'), s('b2', 'Half'), s('c1', ''), s('0123456789ABCDEF', 'Half')]);
  assert.deepEqual([...few].sort(), ['b1', 'b2', 'c1']);
});

test('the place in a music video', () => {
  assert.equal(clipSpot(10, 0, 200, false), 10);
  assert.equal(clipSpot(10, 12.5, 200, false), 22.5);   // an intro of 12.5 s is jumped over
  assert.equal(clipSpot(3, -5, 200, true), null);       // the song began before the video
  assert.equal(clipSpot(199, 5, 200, false), null);     // the video is over
  assert.equal(clipSpot(199, 5, 200, true), 4);         // a short one goes round
});
