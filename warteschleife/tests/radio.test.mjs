import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../web/js/kiwi.js';
import { hourOf, skyOf, pick } from '../web/js/skies.js';
import * as W from '../web/js/words.js';

test('kiwi: adpcm, tuning, frames, list', () => {
  assert.deepEqual([...K.adpcm(new Uint8Array([0x07]))], [11, 13]);
  assert.equal(K.tuneCmd('cw', 1000, 500), 'SET mod=cw low_cut=250 high_cut=750 freq=999.500');
  assert.deepEqual(K.passband('lsb', 2400), [-2700, -300]);
  assert.equal(K.sUnits(-73), 'S9'); assert.equal(K.wfStart(0, 30000, 14, 5), 5);
  const u8 = new Uint8Array(12); u8.set([83, 78, 68]); u8[9] = 100; u8[10] = 0x40;
  assert.equal(K.parseSnd(u8, { i: 0, p: 0 }).pcm[0], 0.5);
  assert.equal(K.parseList('var a =\n[{"status":"active","offline":"no","url":"http://x.org:8073","users_max":"4",},\n];').length, 1);
  assert.equal(K.parseList('[{"status":"active","offline":"no","url":"http://x.org:8073","users_max":"4","ext_api":"0"}]').length, 0);   // its owner takes no apps
});
test('skies and words', () => {
  assert.equal(hourOf(3)[1], 'small hours'); assert.equal(hourOf(23)[1], 'night'); assert.equal(skyOf(61)[0], 'rain');
  const songs = [{ id: 'a', t: 'x', vibe: 'hard', bpm: 150, tags: [] }, { id: 'b', t: 'y', vibe: 'still', bpm: 80, tags: ['ambient'] }];
  assert.equal(pick(songs, ['still', 'deep'], 80, 1, () => 0)[0], 'b');
  W.use({}); assert.equal(W.match('calm sleep', songs, null, 2, () => 0)[0].song.id, 'b');
  W.learn('calm', songs[1], true); assert.deepEqual(W.leanings(), ['ambient']);
});

test('kiwi: the blanker takes clicks and leaves signals, the sky is read', () => {
  const tone = Float32Array.from({ length: 6000 }, (_, i) => 0.05 * Math.sin(i / 3)), hit = tone.slice(); hit[3000] = 1;
  const plain = K.blank(tone, {}, 0.9), out = K.blank(hit, {}, 0.9);
  assert.ok(Math.max(...out.map(Math.abs)) < 0.06); assert.ok(Math.abs(plain[2008] - tone[2000]) < 1e-6);
  const loud = Float32Array.from({ length: 24000 }, (_, i) => (i < 6000 ? 0.001 : 0.5) * Math.sin(i / 3)), kept = K.blank(loud, {}, 0.9); assert.ok(Math.max(...kept.slice(20000)) > 0.45);
  assert.deepEqual(K.parseSky('<solar><solarflux> 150</solarflux><kindex>2</kindex><band name="80m-40m" time="day">Fair</band><band name="80m-40m" time="night">Good</band></solar>'), [['solar flux', '150'], ['k index', '2'], ['80m-40m', 'fair / good']]);
  assert.match(K.tuneCmd('sam', 6070, 9000), /mod=sam low_cut=-4500 high_cut=4500 freq=6070/);
});
