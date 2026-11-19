// keys: the keyboard map, scoring, learning weak keys, picking warm-up lines.
import assert from 'node:assert';
import { keyOf, score, learn, weakest, pickLines, toType, shiftSide } from '../web/tracks/keys/drill.js';
assert.deepEqual(keyOf('f'), { row: 2, col: 3, shift: false, finger: 3 });
assert.equal(keyOf('(').shift, true); assert.equal(keyOf('(').finger, 6);
assert.equal(keyOf('{').finger, 7); assert.equal(keyOf(' ').finger, 8);
assert.equal(shiftSide('('), 'left'); assert.equal(shiftSide('#'), 'right'); assert.equal(shiftSide('a'), null);
assert.deepEqual(toType('a\n  b'), ['a', '\n', 'b'], 'leading spaces are typed for you');
// a perfect run: 10 chars in 6 s = 2 words in 0.1 minute = 20 wpm
const ev = [...'abcdefghij'].map((c, i) => ({ ch: c, want: c, t: i * 666.67 }));
let s = score(ev, 'abcdefghij');
assert.equal(s.done, true); assert.equal(s.accuracy, 100); assert.ok(Math.abs(s.wpm - 20) < 0.5, 'wpm ' + s.wpm);
// one wrong key, then right
s = score([{ ch: 'x', want: 'a', t: 0 }, { ch: 'a', want: 'a', t: 100 }, { ch: 'b', want: 'b', t: 200 }], 'ab');
assert.equal(s.accuracy, 66.7); assert.equal(s.done, true);
// learning: ( is missed, so it's the weakest
let st = {};
for (let k = 0; k < 4; k++) st = learn(st, [{ ch: '9', want: '(', t: 0 }, { ch: '(', want: '(', t: 500 }, { ch: 'a', want: 'a', t: 600 }, { ch: 'b', want: 'b', t: 700 }]);
assert.equal(weakest(st)[0], '(');
const picked = pickLines(['let a = 1', 'tone(440, 1)', 'note(60, 0.2)', 'xx', 'print("hello there")', 'a very long line '.repeat(8)], st, { count: 2, seed: 3 });
assert.equal(picked.length, 2); assert.ok(picked.every(l => l.length >= 8 && l.length <= 64));
assert.ok(picked.some(l => l.includes('(')), 'leans on the weak key');
console.log('keys: all good');
