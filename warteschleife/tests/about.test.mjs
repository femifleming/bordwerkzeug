import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickArticle, unDiscogs, unHtml, cut, paragraphs, mix, kept, lookUp } from '../web/js/about.js';

const c = (title, description, extract = '') => ({ title, description, extract });
test('article: the music one, not the namesake', () => {
  const cands = [c('Burial', 'ritual act of placing the dead', 'Burial is the method of final disposition.'), c('Burial (musician)', 'British electronic musician', 'William is a British producer.'), c('Burial (film)', '2022 film with music', 'Burial is a film.')];
  assert.equal(pickArticle(cands, 'Burial', 'artist').title, 'Burial (musician)');
  assert.equal(pickArticle([cands[0], cands[2]], 'Burial', 'artist'), null);
  assert.equal(pickArticle([c('The Field (musician)', 'Swedish producer')], 'Field', 'artist').title, 'The Field (musician)');
  assert.equal(pickArticle([c('Warp (record label)', 'British record label'), c('Warp', 'topics referred to by the same term', 'Warp may refer to:')], 'Warp', 'label').title, 'Warp (record label)');
  const two = [c('Nirvana (British band)', 'British rock band'), c('Nirvana (band)', 'American rock band', 'Nirvana released Nevermind.')];
  assert.equal(pickArticle(two, 'Nirvana', 'artist', ['Nevermind']).title, 'Nirvana (band)');
  assert.equal(pickArticle([c('Burial Hex', 'American musician')], 'Burial', 'artist'), null);
});
test('other sites’ markup becomes plain text', () => {
  assert.equal(unDiscogs('[b]A[/b] of [a=Someone] on [l=Label] [url=http://x.y]here[/url] [a123]'), 'A of Someone on Label here');
  assert.equal(unHtml('<img src=x onerror=alert(1)>a &amp; &#39;b&#x27;'), "a & 'b'");
  assert.equal(cut('One sentence here. ' + 'x'.repeat(100), 30), 'One sentence here.');
  assert.deepEqual(paragraphs('p'.repeat(130) + '\n== Discography ==\n' + 'd'.repeat(130)), ['p'.repeat(130)]);
});
test('mix takes from different sources first and not the same again', () => {
  const p = ['a', 'a', 'a', 'b', 'c'].map((source, i) => ({ source, text: String(i) }));
  const first = mix(p, 3); assert.equal(new Set(first.map((x) => x.source)).size, 3);
  assert.ok(mix(p, 2, first).every((x) => !first.includes(x)));
});
test('a site that does not answer is named, and nothing empty is kept', async () => {
  const store = {}, web = async () => ({ code: 0, text: '' });
  const r = await kept(store, web, { kind: 'artist', name: 'Someone' }, () => {});
  assert.ok(r.failed.includes('musicbrainz.org') && r.failed.includes('wikipedia.org'));
  assert.deepEqual(store, {});
  const none = await lookUp(async () => ({ code: 404, text: '' }), { kind: 'label', name: 'Nobody' });
  assert.deepEqual(none.failed, []);
});
