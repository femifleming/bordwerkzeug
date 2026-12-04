// node tests/radio-net.test.mjs: the pretend flaky internet and the match atlas (web/tracks/radio/net.js)
import assert from 'node:assert/strict';
import * as net from '../web/tracks/radio/net.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };

test('a socket without NOSIGPIPE dies when the receiver hangs up; with it, the write says -1', () => {
  const s = net.socket('hangup', 2500);
  assert.throws(() => { let sent = 0; while (sent < 5000) sent += s.write(new Uint8Array(5000), sent); }, /SIGPIPE/);
  assert.equal(s.host, 'killed by SIGPIPE');
  const t = net.socket('hangup', 2500);
  assert.equal(net.writeAll(t, new Uint8Array(5000)), false);
  assert.equal(t.host, 'running'); assert.equal(t.received, 2500);
  const f = net.socket('fine');
  assert.equal(net.writeAll(f, new Uint8Array(7000)), true); assert.equal(f.received, 7000);
});

test('backoff: 5, 10, 20, 40, then 40 (Kiwi.h)', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(net.backoff), [5, 10, 20, 40, 40, 40]);
});

test('connect: waits longer each time, knows a refusal at once, gives up on a password', () => {
  const w = net.world({ shy: 'flaky:2', dead: 'refused', locked: 'password', mute: 'silent' });
  assert.equal(net.connect(w, 'shy', 4).ok, true);
  assert.deepEqual(w.waits(), [5000, 10000]);
  const t = w.now;
  assert.equal(net.connect(w, 'dead', 3).ok, false);
  assert.ok(w.now - t < 40000 && !w.connects('dead').length, 'no timeouts on a refused server');
  assert.equal(net.connect(w, 'locked', 4).why, 'password'); assert.equal(w.connects('locked').length, 1);
  const before = w.now; net.connect(w, 'mute', 2);
  assert.equal(w.now - before, 4020 + 5000 + 4020);
});

test('pick: nearest that fits; a session ends on a working receiver without trying one twice', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const s = net.session(net.pick, seed);
    assert.ok(s.ok, 'seed ' + seed);
    assert.equal(new Set(s.tried).size, s.tried.length);
    for (const u of s.tried) { const r = s.list.find(x => x.url === u); assert.ok(r.online && r.users < r.max && r.lo <= 7110); }
  }
  assert.equal(net.pick([{ url: 'a', online: false, users: 0, max: 4, lo: 0, hi: 30000, km: 1 }], new Set(), 7110), null);
});

test('parseFrame: waits for the rest, refuses a lying length at once', () => {
  const f = net.frame(new Uint8Array(300));
  assert.equal(net.parseFrame(f, 8192).length, 300);
  assert.equal(net.parseFrame(f.slice(0, 100), 8192), 'wait');
  assert.equal(net.parseFrame(net.frame(new Uint8Array(0), 60000).slice(0, 4), 8192), 'too big');
  assert.equal(net.parseFrame(net.frame(new Uint8Array(0), 100000).slice(0, 3), 8192), 'too big');
  assert.equal(net.parseFrame(Uint8Array.from([0x82]), 8192), 'wait');
  assert.deepEqual(Array.from(net.clean(Float32Array.from([NaN, Infinity, 0.5, 3, -2]))), [0, 0, 0.5, 1, -1]);
});

test('match: judging as wide as the input reaches finds 16 of 16; over all 4.5 kHz, 5 (as Neurosonde 1.3 measured)', () => {
  assert.equal(net.found(net.score, net.CELLS), 5);
  assert.equal(net.found(net.score, t => net.reach(t)), 16);
  for (let s = 1; s <= 16; s++) assert.equal(net.reach(net.atlas(s).target), 120);
  near(net.score([1, 2, 3, 4], [2, 4, 6, 8], 4), 1); near(net.score([1, 2, 3, 4], [4, 3, 2, 1], 4), -1);
  assert.equal(net.score([1, 1, 1], [1, 2, 3], 3), 0);
});

test('decide: measured staying stops the stutter; an unmeasured one (-1) hops', () => {
  assert.ok(net.shimmer(net.decide).moves <= 2);
  const naive = (t, p, here, cells) => { const b = net.best(t, p, cells); return b.place !== here && b.score >= 0.35 && b.score > -1 + 0.085 ? b.place : here; };
  assert.ok(net.shimmer(naive).moves > 10);
  assert.equal(net.decide(net.hiss(3), [net.hiss(5), net.hiss(6), net.hiss(7)], 0, 120), 0, 'nothing scores 0.35: hold');
});

function near(a, b) { assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`); }
console.log(`radio-net: ${n} tests passed`);
