import test from 'node:test'; import assert from 'node:assert/strict';
import * as L from '../web/js/lands.js';
const a = (name, country, score = 100, x = {}) => ({ name, country, score, ...x });
test('country of a name', () => {
  assert.equal(L.pick([a('Oval', 'DE'), a('Oval', 'US', 80)], 'oval'), 'Germany');
  assert.equal(L.pick([a('Oval', 'DE'), a('Oval', 'US', 95)], 'Oval'), '');
  assert.equal(L.pick([a('Autechre', '', 100, { area: { name: 'England' } })], 'Autechre'), 'United Kingdom');
  assert.equal(L.pick([a('Aphex Twin', 'GB', 90, { aliases: [{ name: 'AFX' }] })], 'AFX'), 'United Kingdom');
  assert.equal(L.pick([a('X', 'XW')], 'X'), ''); assert.equal(L.pick([], 'X'), undefined);
});
test('names to ask', () => {
  assert.equal(L.lead('Oval feat. Eriko Toyoda'), 'Oval');
  assert.deepEqual(L.open([{ a: 'B' }, { a: 'A' }, { a: 'A' }, { a: 'Known' }, { a: 'Various Artists' }], { known: '' }), ['A', 'B']);
});
test('asks in groups, tries again when busy, stops when told', async () => {
  let busy = 1, calls = 0; const names = Array.from({ length: 10 }, (_, i) => 'n' + i), got = {};
  const web = async (u) => { calls++; if (busy-- > 0) return { code: 503, text: '' }; const q = decodeURIComponent(u); return { code: 200, text: JSON.stringify({ count: 2, artists: names.filter((n) => q.includes('"' + n + '"')).map((n) => a(n, 'FI')) }) }; };
  assert.equal(await L.askAll(web, names, (now) => { Object.assign(got, now); }, 1), true);
  assert.equal(calls, 3); assert.equal(Object.values(got).filter((c) => c === 'Finland').length, 10);
  assert.equal(await L.askAll(web, names, () => false, 1), false); assert.equal(calls, 4);
});
