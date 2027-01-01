import test from 'node:test'; import assert from 'node:assert';
import { cover, heardAs, links, match } from '../web/js/onair.js';
test('what a station says', async () => {
  assert.deepEqual(heardAs('Jay-Z - 99 Problems - Live'), { a: 'Jay-Z', t: '99 Problems - Live' }); assert.deepEqual(heardAs('the news'), { a: '', t: 'the news' });
  assert.deepEqual(heardAs('Radio Paradise - Nils Frahm - Says', 'Radio Paradise'), { a: 'Nils Frahm', t: 'Says' }); assert.deepEqual(heardAs('FIP', 'FIP'), { a: '', t: '' });
  assert.deepEqual(heardAs('Now playing: Burial - Archangel | www.rinse.fm', 'Rinse FM'), { a: 'Burial', t: 'Archangel' }); assert.deepEqual(heardAs('Teardrop by Massive Attack'), { a: 'Massive Attack', t: 'Teardrop' });
  assert.ok(links('A & B', 'C (Extended Mix)')[0][1].endsWith('A%20%26%20B%20C'));
  const l = [{ artistName: 'Karaoke Band', artworkUrl100: 'x' }, { artistName: 'Björk', artworkUrl100: 'y' }]; assert.equal(match(l, 'Bjork').artworkUrl100, 'y'); assert.equal(match(l, 'Or'), null);
  let n = 0; const ask = async () => (n++, { code: 200, text: '{"results":[]}' }); assert.equal(await cover(ask, 'q', 'r'), null); await cover(ask, 'q', 'r'); assert.equal(n, 1);
});
