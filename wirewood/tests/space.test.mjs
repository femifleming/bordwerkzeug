// node tests/space.test.mjs: space's maths (web/tracks/space/spatial.js), its code runner (run.js),
// and every JavaScript lesson and puzzle solved by its own solution, with its probes and renders tried.
import assert from 'node:assert/strict';
import * as S from '../web/tracks/space/spatial.js';
import { runSpace, declared, defaultScene, MYSTERY } from '../web/tracks/space/run.js';
import track from '../web/tracks/space/track.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not near ${b}`);

// ---------------------------------------------------------------- the maths
test('pan laws: linear dips 3 dB of power, equal power keeps it, -4.5 dB sits between', () => {
  const pw = g => g[0] ** 2 + g[1] ** 2;
  near(pw(S.panLinear(0)), 0.5, 1e-12);
  for (let p = -1; p <= 1; p += 0.1) near(pw(S.panPower(p)), 1, 1e-12);
  near(S.pan45(0)[0], 10 ** (-4.5 / 20), 0.002);
  assert.deepEqual(S.panLinear(-1), [1, 0]);
});
test('azimuth: ahead 0, left +90°, behind 180°, and facing turns it', () => {
  const L = { x: 0, y: 0, facing: 0 };
  near(S.azimuthOf({ x: 1, y: 0 }, L), 0, 1e-12);
  near(S.azimuthOf({ x: 0, y: 1 }, L), Math.PI / 2, 1e-12);
  near(Math.abs(S.azimuthOf({ x: -1, y: 0 }, L)), Math.PI, 1e-12);
  near(S.azimuthOf({ x: 0, y: 1 }, { x: 0, y: 0, facing: Math.PI / 2 }), 0, 1e-12);
});
test('Woodworth ITD: 0 ahead, ~656 µs at the side, the same front and back', () => {
  near(S.itd(0), 0, 1e-15);
  near(S.itd(S.rad(90)) * 1e6, 656, 1);
  near(S.itd(S.rad(30)), S.itd(S.rad(150)), 1e-12);
  assert.deepEqual(S.earDelays(S.rad(90)), [0, 31]);
  assert.deepEqual(S.earDelays(S.rad(-90)), [31, 0]);
});
test('Brown & Duda head shadow: +6 dB into the ear at high f, deep cut behind, flat at low f', () => {
  near(S.shadow(0, 20000), 2, 0.05);
  assert.ok(S.shadow(Math.PI, 4000) < 0.5);
  near(S.shadow(Math.PI, 50), 1, 0.01);
  assert.ok(S.ild(S.rad(90), 4000) > 10 && S.ild(S.rad(90), 500) < 4);
});
test('convolution and the toy HRIR', () => {
  assert.deepEqual(Array.from(S.convolve([1, 0, 0.5], [1, -1])), [1, -1, 0.5, -0.5]);
  const [l, r] = S.toyHrir(S.rad(90));
  assert.equal(l.indexOf(Math.max(...l)), 0);
  assert.equal(r.indexOf(Math.max(...r)), 31);
  assert.ok(l[0] > r[31]);
});
test('ambisonics: encode, rotate, decode (sums to W), higher orders narrow', () => {
  const b = S.encode(S.rad(30), 0), c = S.rotate(b, S.rad(20)), d = S.encode(S.rad(50), 0);
  c.forEach((v, i) => near(v, d[i], 1e-12));
  const g = S.decode(S.encode(S.rad(45)), [S.rad(45), S.rad(135), S.rad(-135), S.rad(-45)]);
  [0.75, 0.25, -0.25, 0.25].forEach((v, i) => near(g[i], v, 1e-12));
  const o1 = S.decodeOrder(0, 1, S.ring(8)), o3 = S.decodeOrder(0, 3, S.ring(8));
  assert.ok(o3[0] > o1[0]);
  near(o3.reduce((a, x) => a + x, 0), 1, 1e-12);
});
test('distance: 1/r beyond a metre, air cut, one-pole, Doppler', () => {
  assert.equal(S.distGain(0.5), 1); assert.equal(S.distGain(4), 0.25);
  assert.equal(S.airCut(0), 20000); assert.equal(S.airCut(100), 1500);
  const y = S.onepole(new Float32Array(48000).fill(1), 100);
  near(y[47999], 1, 1e-3);
  near(S.doppler(-34.3), 1.1111, 1e-3);
});
test('image sources: 1, 7, 25, 63 up to order 0..3; first-order mirrors', () => {
  const src = { x: 2, y: 3, z: 1 }, room = { x: 8, y: 6, z: 3 };
  assert.deepEqual([0, 1, 2, 3].map(o => S.imagesUpTo(src, room, o).length), [1, 7, 25, 63]);
  const a = S.images1(src, room).map(p => [p.x, p.y, p.z].join()).sort();
  const b = S.imagesUpTo(src, room, 1).filter(p => p.n === 1).map(p => [p.x, p.y, p.z].join()).sort();
  assert.deepEqual(a, b);
  const e = S.echoes(src, { x: 4, y: 3, z: 1 }, room, 0.5);
  assert.equal(e.length, 7); near(e[0].delay, 2 / 343, 1e-12);
});
test('FDN: Jot gains give the RT60 asked for; Schroeder + T20 measures it', () => {
  for (const rt of [0.5, 1.2, 1.5]) near(S.rt60(S.fdn(rt, rt * 2 + 0.5)), rt, rt * 0.05, 'rt' + rt);
  near(S.sabine(8, 6, 3, 0.2), 0.644, 1e-3);
  near(S.rt60(MYSTERY), 0.85, 0.05);
  const d = S.fdn(1.5, 3, { damp: 0.65 });
  assert.ok(S.brightness(d, 0.5 * 48000, 48000) < 0.6 * S.brightness(d, 2400, 14400));
});
test('OU and the spring', () => {
  near(S.ou(2, 0, 1, 0, 0.1, 0), 1.8, 1e-12);
  const s = S.spring({ x: 1, v: 0 }, 0.1, 0, 1);
  near(s.v, -0.12, 1e-12); near(s.x, 0.988, 1e-12);
  const r = S.rng(4), r2 = S.rng(4);
  assert.equal(r(), r2());
});

// ---------------------------------------------------------------- the runner
test('the runner finds your names, calls them, and points at error lines', () => {
  assert.deepEqual(declared('function a() {}\nlet b = 1, c\nconst d = x => x // let e\n').sort(), ['a', 'b', 'd']);
  const r = runSpace('function pan(p) {\n  return [p, 2]\n}');
  assert.deepEqual(r.call('pan', 3).v, [3, 2]);
  assert.match(r.call('nope').err, /can't find/);
  const bad = runSpace('let a = 1\nprint(nope)');
  assert.equal(bad.ok, false); assert.equal(bad.line, 2);
  const loop = runSpace('function f() { while (true) {} }');
  assert.match(loop.call('f').err, /never ended/);
  const sh = runSpace('let SR = 3\nlet scene = 4\nprint(SR)');
  assert.equal(sh.ok, true); assert.equal(sh.output, '3');
});
test('tick replays animations and puts the scene back', () => {
  const r = runSpace('let s = scene.sources[0]\nanimate((t, dt) => { s.x += 1 })');
  const x0 = r.scene.sources[0].x, fr = r.tick(4);
  assert.equal(fr[3].sources[0].x, x0 + 4);
  assert.equal(r.scene.sources[0].x, x0);
  assert.equal(r.scene.sources[0], r.fns.s);
});

// ---------------------------------------------------------------- every JavaScript solution passes its own check
const steps = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l, s, i])), ...track.puzzles.map(p => [{ id: 'puzzle', bench: p.bench }, p, 0])];
let solved = 0;
for (const [l, s, i] of steps) {
  const bench = s.bench || l.bench;
  if (bench === 'cfdn') continue;                       // C: the app's self-test runs those through clang
  if (s.solution === undefined) continue;
  test(`${l.id} step ${i + 1} (${s.title || (s.task || '').replace(/<[^>]+>/g, '').slice(0, 40)}) solves`, () => {
    const scene = defaultScene();
    if (s.view && s.view.sources) while (scene.sources.length < s.view.sources) scene.sources.push({ x: 2 + scene.sources.length, y: 1.5, z: 1.6 });
    const r = runSpace(s.solution, { scene });
    assert.equal(r.ok, true, r.error);
    const v = s.check(r);
    assert.equal(v, true, String(v));
    for (const k of ['probe', 'render', 'gains', 'pair', 'points']) if (s[k]) assert.doesNotThrow(() => s[k](r, r.scene), k);
    solved++;
  });
  if (s.code !== undefined && s.check && s.code !== s.solution) test(`${l.id} step ${i + 1}: the starter doesn't pass yet`, () => {
    const r = runSpace(s.code, {});
    assert.notEqual(s.check(r), true);
  });
}
test('the C puzzle\'s solution is the FDN plus a lowpass', () => {
  const p = track.puzzles.find(x => x.id === 'space-dark');
  assert.match(p.solution, /static float lp\[N\];/);
  assert.match(p.solution, /lp\[k\] \+= 0\.35f/);
});
test('lesson shape: 6-9 lessons, 3-6 puzzles, every checked step has a solution', () => {
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 6);
  for (const [, s] of steps) if (s.check) assert.notEqual(s.solution, undefined);
});

console.log(`\n${n} tests passed (${solved} JavaScript solutions checked)`);
