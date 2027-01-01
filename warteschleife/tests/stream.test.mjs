import test from 'node:test'; import assert from 'node:assert/strict';
import { head, frames, icy } from '../web/js/stream.js';
const mp3 = () => { const b = new Uint8Array(417); b.set([0xff, 0xfb, 0x90, 0x64]); return b; }, aac = (n) => { const b = new Uint8Array(n); b.set([0xff, 0xf1, 0x5c, 0x80, n >> 3, (n & 7) << 5, 0xfc]); return b; };
const join = (...l) => { const b = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { b.set(x, i); i += x.length; } return b; };
test('frames are found, also after noise, a tag and a cut', () => {
  assert.deepEqual(head(mp3(), 0), { kind: 'mp3', rate: 44100, n: 1152, size: 417 }); assert.equal(head(aac(50), 0).rate, 22050);
  const s = join(new Uint8Array([1, 0xff, 0xfb]), mp3(), mp3(), mp3().subarray(0, 100)), a = frames(s); assert.equal(a.list.length, 2); assert.equal(a.rest.length, 100);
  assert.equal(frames(join(a.rest, mp3().subarray(100), mp3())).list.length, 1);
  assert.equal(frames(join(aac(60), new TextEncoder().encode('ID3.......'), aac(40), aac(30))).list.length, 2);
});
test('titles come out of the sound, however it is cut', () => {
  const t = new Uint8Array(32); t.set(new TextEncoder().encode("StreamTitle='a - b';")); const s = join(new Uint8Array(10).fill(7), [2], t, new Uint8Array(10).fill(8), [0], new Uint8Array(3).fill(9));
  for (const n of [1, 5, 13, 99]) { const said = [], f = icy(10, (x) => said.push(x)), out = []; for (let i = 0; i < s.length; i += n) for (const p of f(s.subarray(i, i + n))) out.push(...p); assert.deepEqual(said, ['a - b']); assert.equal(out.join(''), '7'.repeat(10) + '8'.repeat(10) + '999'); }
});
