import test from 'node:test'; import assert from 'node:assert/strict';
import * as C from '../web/js/core.js';
test('album and country rules', () => {
  const s = (id, a, al, aa, land) => ({ _k: { artist: a }, id, t: id, a, al, aa, land, tags: [], hay: '', label: '' }), all = [s('1', 'x', 'hits', 'x', 'Peru'), s('2', 'y', 'hits', 'y', 'Chad'), s('3', 'z', 'hits', 'x', 'Peru')];
  const ids = (r) => C.select(all, { order: 'artist', ...r }).map((x) => x.id).sort().join('');
  assert.equal(ids({ albums: [C.albumKey(all[0])] }), '13'); assert.equal(ids({ lands: ['Chad'] }), '2');
  assert.equal(C.nameFor({ albums: [C.albumKey(all[0])] }), 'hits'); assert.equal(C.nameFor({ lands: ['Peru'] }), 'peru');
});
