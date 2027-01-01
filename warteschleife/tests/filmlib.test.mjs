import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, extra, nfo, best, gather, sift, count } from '../web/js/films-lib.js';
const t = (p) => { const c = clean(p); return [c.title, c.year]; };

test('a file name gives a title and a year', () => {
  assert.deepEqual(t('/f/Blade.Runner.2049.2017.1080p.BluRay.x264-GRP.mkv'), ['Blade Runner 2049', 2017]);
  assert.deepEqual(t('/f/2001 A Space Odyssey (1968) [2160p].mkv'), ['2001 A Space Odyssey', 1968]);
  assert.deepEqual(t('/f/1917.mkv'), ['1917', 0]);
  assert.deepEqual(t('/f/[grp] Paprika_720p.mkv'), ['Paprika', 0]);
  assert.deepEqual(t('/f/Stalker (1979)/cd1.avi'), ['Stalker', 1979]);
  assert.deepEqual(t('/f/Stalker (1979)/stalker-hd.mkv'), ['Stalker', 1979]);
});
test('episodes know their show, also from the folder', () => {
  assert.deepEqual(clean('/tv/Twin.Peaks.S02E07.Lonely.Souls.720p.mkv'), { show: 'Twin Peaks', year: 0, season: 2, episode: 7, title: 'Lonely Souls' });
  const c = clean('/tv/Dark (2017)/Season 1/1x03.mkv'); assert.deepEqual([c.show, c.year, c.season, c.episode], ['Dark', 2017, 1, 3]);
  assert.ok(extra('/f/Sample/x.mkv')); assert.ok(extra('/f/sample.mp4')); assert.ok(extra('/f/Film-trailer.mp4'));
});
test('a .nfo is read, an advert is not', () => {
  const n = nfo('<movie><title>A &amp; B</title><year>1999</year><genre>Drama / Crime</genre><director>D</director><actor><name>N</name><role>r</role></actor><plot><![CDATA[p <b>q</b>]]></plot></movie>');
  assert.deepEqual([n.title, n.year, n.genres, n.directors, n.cast, n.plot], ['A & B', 1999, ['drama', 'crime'], ['D'], ['N'], 'p q']);
  assert.equal(nfo('greetings from the group'), null);
});
test('the page about the film is chosen, not the book', () => {
  const pages = [{ title: 'Solaris (novel)', extract: 'Solaris is a 1961 novel', index: 1 }, { title: 'Solaris (2002 film)', extract: 'a 2002 American film', index: 2 }, { title: 'Solaris (1972 film)', extract: 'a 1972 Soviet film', index: 3 }];
  assert.equal(best(pages, { title: 'Solaris', year: 1972 }).title, 'Solaris (1972 film)');
  assert.equal(best(pages.slice(0, 1), { title: 'Solaris', year: 1972 }), null);
  assert.equal(best(pages, { title: 'My holiday', year: 0 }), null);
});
test('searching goes over titles, people and groups', () => {
  const files = ['/f/Alien (1979).mkv', '/f/The Abyss (1989).mkv', '/tv/Show.S01E02.mkv', '/tv/Show.S01E01.mkv'].map((path, i) => ({ path, added: i }));
  const all = gather(files, { '/f/Alien (1979).mkv': { genres: ['horror'], directors: ['Ridley Scott'], cast: ['Sigourney Weaver'] } }, { '/f/Alien (1979).mkv': 1 }, [{ path: '/tv/Show.S01E01.mkv', t: 60, d: 100 }]);
  assert.equal(all.length, 3); assert.deepEqual(all.find((x) => x.show).files.map((f) => f.episode), [1, 2]);
  const n = (o) => sift(all, o).map((x) => x.title);
  assert.deepEqual(n({}), ['The Abyss', 'Alien', 'Show']); assert.deepEqual(n({ q: 'sigourney hor' }), ['Alien']); assert.deepEqual(n({ by: { decade: '1980s' } }), ['The Abyss']);
  assert.deepEqual(n({ show: 'in progress' }), ['Show']); assert.deepEqual(n({ show: 'unseen', sort: 'year' }), ['The Abyss', 'Show']); assert.deepEqual(count(all, 'director'), [['Ridley Scott', 1]]);
});
