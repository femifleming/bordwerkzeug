import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, at } from '../web/js/films-subs.js';

test('srt, vtt, sub and ass give the same cues', () => {
  const srt = parse('1\n00:00:01,500 --> 00:00:03,000\n<i>one</i>\n<font color=red>two</font>\n');
  assert.deepEqual(srt, [{ a: 1.5, b: 3, t: '<i>one</i>\ntwo' }]);
  assert.deepEqual(parse('WEBVTT\n\n01.000 --> 00:02.000 line:0\nhi\n'), [{ a: 1, b: 2, t: 'hi' }]);
  assert.deepEqual(parse('{1}{1}10\n{10}{30}a|b\n'), [{ a: 1, b: 3, t: 'a\nb' }]);
  const ass = parse('[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:01.00,0:00:02.50,D,{\\an8}x, y\\Nz\nDialogue: 0,0:00:01.00,0:00:02.00,D,{\\p1}m 0 0{\\p0}\n');
  assert.deepEqual(ass, [{ a: 1, b: 2.5, t: 'x, y\nz' }]);
  assert.equal(at(srt, 2).length, 1); assert.equal(at(srt, 3).length, 0);
});
