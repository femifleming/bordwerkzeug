import test from 'node:test'; import assert from 'node:assert/strict'; import { entry, fromHit, choose, owned, pressed } from '../web/js/crate.js';
const r = (i, t, a, f, y = 2000, text) => entry({ instance_id: i, id: i, folder_id: i % 2 + 1, rating: i, date_added: '202' + i, notes: [{ field_id: 1, value: 'Mint' }], basic_information: { id: 100 + i, title: t, year: y, artists: [{ name: a }], labels: [{ name: 'L (3)', catno: 'X1' }], formats: [{ name: f, qty: '2', descriptions: ['LP'], text }], styles: ['Dub'] } });
const all = [r(1, 'Öne', 'Basic (2)', 'Vinyl', 0, 'Dark Blue Marbled'), r(2, 'Two', 'Cee', 'CD'), r(3, 'Three', 'Abe', 'Vinyl', 1990)];
test('a copy', () => { assert.deepEqual([all[0].a, all[0].l, all[0].v, all[1].v, all[0].n[1], all[0].fm], ['Basic', 'L', true, false, 'Mint', '2 x Vinyl, LP, Dark Blue Marbled']); assert.equal(pressed(all[0]), '#2a5599'); assert.equal(pressed(all[2]), '#141414'); });
test('order and filters', () => { const ids = (o) => choose(all, o).map((x) => x.i); assert.deepEqual(ids({}), [3, 1]); assert.deepEqual(ids({ by: 'artist', dir: 1, vinyl: false }), [3, 1, 2]); assert.deepEqual(ids({ by: 'year', dir: 1 }), [3, 1]); assert.deepEqual(ids({ q: 'one bas' }), [1]); assert.deepEqual(ids({ folder: 1, vinyl: false }), [2]); });
test('a hit', () => { const x = fromHit({ id: 5, title: 'A (2) - B - C', year: '1999', format: ['Vinyl'] }, 9, 1, 'x'); assert.deepEqual([x.a, x.t, x.v, x.y], ['A', 'B - C', true, 1999]); });
test('songs of the record', () => { assert.deepEqual(owned(all[0], [{ title: 'Song' }, { title: 'Gone' }, { title: 'Other' }], [{ id: 'a', t: 'song', a: 'BASIC', al: '' }, { id: 'b', t: 'Other', a: 'Nobody', al: '' }]), ['a', undefined, undefined]); });
test('a record plays by album and artist when the track list finds nothing', async () => {
  const { albumSongs } = await import('../web/js/crate.js'), x = { t: 'Post', a: 'Björk' };
  assert.deepEqual(albumSongs(x, [{ id: 1, al: 'post', a: 'bjork' }, { id: 2, al: 'Post', a: 'Other' }, { id: 3, al: 'Debut', a: 'Björk' }, { id: 4, al: 'Post', a: 'x', aa: 'Björk' }]), [1, 4]);
});
