import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, toLrc, lineAt, moment, rank, plainName } from '../web/js/lyrics.js';

test('lrc: stamps, several per line, offset, metadata, word stamps', () => {
  const r = parseLrc('\uFEFF[ar:someone]\r\n[offset:+500]\r\n[00:10.00][01:10.50]alpha beta\n[00:05.5]<00:05.50>gamma <00:06.00>delta\n[00:20:25]\n');
  assert.equal(r.synced, true);
  assert.deepEqual(r.lines.map((l) => [l.t, l.text]), [[5, 'gamma delta'], [9.5, 'alpha beta'], [19.75, ''], [70, 'alpha beta']]);
  assert.equal(lineAt(r.lines, 0), -1);
  assert.equal(lineAt(r.lines, 9.5), 1);
  assert.equal(lineAt(r.lines, 999), 3);
});
test('lrc: plain words stay plain, and writing and reading agree', () => {
  assert.deepEqual(parseLrc('\none\n\ntwo\n'), { synced: false, lines: [{ t: null, text: 'one' }, { t: null, text: '' }, { t: null, text: 'two' }] });
  const lines = [{ t: 0, text: 'a' }, { t: 61.25, text: 'b c' }];
  assert.deepEqual(parseLrc(toLrc(lines)).lines, lines);
});
test('moment: words arrive one after the other, the listener offset moves them', () => {
  const cur = { synced: true, offset: 0, lines: [{ t: 10, text: 'one two three' }, { t: 16, text: 'four' }] };
  assert.equal(moment(cur, 5, 100).i, -1);
  assert.equal(moment(cur, 10, 100).shown, 1);
  assert.equal(moment(cur, 15.9, 100).shown, 3);
  assert.equal(moment({ ...cur, offset: 2 }, 17, 100).i, 0);
  assert.equal(moment({ synced: false, lines: [{ text: 'a' }, { text: 'b' }] }, 60, 100).i, 1);
  assert.equal(moment({ lines: [] }, 0, 1), null);
});
test('lrclib answers: only this song, the timed one of the right length first', () => {
  const song = { t: 'Name (Original Mix)', a: 'Somé One', ms: 200000 };
  const r = (id, o) => ({ id, trackName: 'Name', artistName: 'Some One', duration: 200, ...o });
  const got = rank([r(1, { plainLyrics: 'x' }), r(2, { syncedLyrics: 'x', duration: 260 }), r(3, { syncedLyrics: 'x', duration: 201 }), r(4, { trackName: 'Other', syncedLyrics: 'x' }), r(5, { artistName: 'Nobody', syncedLyrics: 'x' }), r(6, {})], song);
  assert.deepEqual(got.map((x) => x.id), [3, 1, 2]);
  assert.equal(plainName('Name (feat. X)'), 'name');
});

test('versions of one length: the timing most agree on, never one of another length', () => {
  const song = { t: 'A Song', a: 'Someone', ms: 200000 }, r = (id, at, duration = 200) => ({ id, trackName: 'A Song', artistName: 'Someone', duration, syncedLyrics: `[00:${at}]words` });
  assert.equal(rank([r(1, '02.00'), r(2, '11.00'), r(3, '11.20'), r(4, '30.00', 206), r(5, '30.00', 206), r(6, '30.00', 206)], song)[0].id, 2);
});

test('words arrive while the line is sung: not late before a pause, all there before the next line', () => {
  const eight = 'one two three four five six seven eight', at = (gap, t) => moment({ synced: true, lines: [{ t: 0, text: eight }, { t: gap, text: 'x' }] }, t, 100).shown;
  assert.equal(at(12, 3.6), 8); assert.equal(at(1.5, 1.4), 8); assert.equal(at(12, 0), 1); assert.ok(at(3, 1.4) >= 4 && at(3, 1.4) <= 5);
});
