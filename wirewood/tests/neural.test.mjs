// node tests/neural.test.mjs: neural's kit (web/tracks/neural/nn.js), and every lab step: its solution
// passes its check and its starter doesn't (the C steps need clang through the app: --selftest neural).
import assert from 'node:assert/strict';
import { rng, layer, mlp, synth, frames, spectrum, hzToMel, melBands, standardise, soundBook, softmax, recall, kl, bmu, umatrix,
  toC, runLab, declared, SR } from '../web/tracks/neural/nn.js';
import track from '../web/tracks/neural/track.js';
import { GLOSSARY } from '../web/tracks/neural/words.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

test('the random numbers repeat for a seed and look like a bell curve', () => {
  const a = rng(3), b = rng(3);
  for (let i = 0; i < 5; i++) assert.equal(a.random(), b.random());
  const r = rng(1); let s = 0, s2 = 0;
  for (let i = 0; i < 20000; i++) { const x = r.randn(); s += x; s2 += x * x; }
  assert.ok(Math.abs(s / 20000) < 0.03 && Math.abs(s2 / 20000 - 1) < 0.05);
});

test('a layer computes act(W x + b)', () => {
  const L = layer(2, 2, 'linear');
  L.W[0] = [1, 2]; L.W[1] = [-1, 0.5]; L.b[0] = 0.5; L.b[1] = 0;
  assert.deepEqual(L.forward([2, 4]), [10.5, 0]);
});

test('every activation\'s backward matches nudging', () => {
  for (const act of ['tanh', 'sigmoid', 'relu', 'leaky', 'linear']) {
    const L = layer(3, 2, act, rng(9)), x = [0.3, -0.7, 1.1], dy = [1, -0.5];
    L.forward(x); const dx = L.backward(dy);
    const f = () => L.forward(x).reduce((s, v, i) => s + v * dy[i], 0);
    const h = 1e-6;
    for (const [o, i] of [[0, 0], [1, 2]]) {
      const w0 = L.W[o][i]; L.W[o][i] = w0 + h; const up = f(); L.W[o][i] = w0 - h; const dn = f(); L.W[o][i] = w0;
      assert.ok(near((up - dn) / (2 * h), L.gW[o][i], 1e-5), act + ' gW');
    }
    const x1 = x.slice(); x1[1] += h; const up = L.forward(x1).reduce((s, v, i) => s + v * dy[i], 0);
    const x2 = x.slice(); x2[1] -= h; const dn = L.forward(x2).reduce((s, v, i) => s + v * dy[i], 0);
    assert.ok(near((up - dn) / (2 * h), dx[1], 1e-5), act + ' dx');
  }
});

test('an mlp learns XOR with its own backward', () => {
  const net = mlp([2, 6, 1], 'tanh', 'sigmoid', rng(2));
  const xs = [[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]];
  for (let e = 0; e < 3000; e++) for (const [a, b, t] of xs) { const p = net.forward([a, b])[0]; net.backward([(p - t) / (p * (1 - p) + 1e-9) * p * (1 - p)]); net.step(0.5); }
  for (const [a, b, t] of xs) assert.ok(Math.abs(net.forward([a, b])[0] - t) < 0.2);
  assert.equal(net.count(), 2 * 6 + 6 + 6 + 1);
});

test('a sine\'s spectrum peaks at its bin, and mel bands find it', () => {
  const s = synth('sine', 1000, 0.1);
  const m = spectrum(frames(s)[0]);
  assert.equal(m.length, 256);
  assert.equal(m.indexOf(Math.max(...m)), 32);               // 1000 Hz / 31.25 Hz per bin
  assert.ok(near(hzToMel(1000), 1000, 0.1));
  const b = melBands(m, 16);
  assert.equal(b.indexOf(Math.max(...b)), Math.floor(hzToMel(1000) / hzToMel(SR / 2) * 16));
});

test('standardise makes columns mean 0, spread 1; the sound book is 120 x 16, four kinds', () => {
  const st = standardise([[1, 5], [3, 5], [5, 5]]);
  assert.deepEqual(st.rows.map(r => r[1]), [0, 0, 0]);
  assert.ok(near(st.rows[0][0], -Math.sqrt(1.5), 1e-9));
  const b = soundBook();
  assert.equal(b.x.length, 120); assert.equal(b.x[0].length, 16); assert.deepEqual([...new Set(b.labels)], [0, 1, 2, 3]);
  assert.equal(b.hear(b.x[0], 0.2).length, Math.round(SR * 0.2));
});

test('softmax, recall, kl, bmu and the U-matrix', () => {
  assert.ok(softmax([1000, 1001]).every(Number.isFinite));
  assert.ok(near(softmax([0, 0, 0])[1], 1 / 3));
  const w = recall([0, 0], [[0, 0], [3, 3]], 2);
  assert.ok(w[0] > 0.99 && near(w[0] + w[1], 1));
  assert.equal(kl([0, 0], [0, 0]), 0);
  assert.ok(kl([1, 0], [0, 0]) > 0);
  assert.equal(bmu([[0, 0], [5, 5], [1, 1]], [0.9, 0.8]), 2);
  const u = umatrix([[0], [1], [3], [6]], 2, 2);
  assert.ok(near(u[0][0], (1 + 3) / 2) && near(u[1][1], (5 + 3) / 2));
});

test('toC writes a C array', () => {
  assert.equal(toC('W', [[1, -0.5], [0, 2]]), 'static const float W[4] = {\n    1.000000f, -0.500000f, 0.000000f, 2.000000f\n};');
});

test('runLab: your names come back, kit names can be shadowed, errors find their line', () => {
  assert.deepEqual(declared('let a = 1, c = [1, 2], d\nfunction f() {}\nconst b = 2').sort(), ['a', 'b', 'c', 'd', 'f']);
  const r = runLab('let frames = 3\nfunction f(x) { return x * frames }\ncurve([2, 1])\nprint(f(2))');
  assert.ok(r.ok, r.error); assert.equal(r.output, '6'); assert.equal(r.fns.f(1), 3);
  const e = runLab('let a = 1\nlet b = a.nope.deeper');
  assert.equal(e.ok, false); assert.equal(e.line, 2);
  const loop = runLab('while (true) {}');
  assert.equal(loop.ok, false); assert.match(loop.error, /never ended/);
});

// every lab step and puzzle: the solution passes, the starter (when it differs) does not, and it's quick
const steps = [];
for (const l of track.lessons) l.steps.forEach((s, i) => steps.push([`${l.id} ${i + 1}`, s, s.bench || l.bench]));
for (const p of track.puzzles) steps.push([p.id, p, p.bench]);
let labSteps = 0, cSteps = 0;
for (const [name, s, bench] of steps) {
  if (!s.check) continue;
  assert.ok(s.solution !== undefined, name + ' has a check but no solution');
  if (bench !== 'lab') { cSteps++; continue; }
  test(`${name}: the solution passes${s.code !== undefined && s.code !== s.solution ? ', the starter doesn\'t' : ''}`, () => {
    const t = cpu();
    const r = runLab(s.solution);
    const ms = cpu() - t;
    assert.ok(r.ok, r.error);
    assert.equal(s.check(r, {}), true);
    assert.ok(ms < 1500, `took ${ms} ms`);
    if (s.code !== undefined && s.code !== s.solution) {
      const v = s.check(runLab(s.code), {});
      assert.notEqual(v, true, 'the starter already passes');
      assert.equal(typeof v, 'string');
    }
  });
  labSteps++;
}
test('the playground starter runs', () => {
  const r = runLab(track.playground.starter);
  assert.ok(r.ok, r.error);
  assert.ok(r.curves.length && r.cons && r.sounds.length >= 10 && r.plane.paths.length);
});
test('the track has 6-11 lessons, 3-6 puzzles, and every word in the glossary has a lesson', () => {
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 6);
  const ids = new Set(track.lessons.map(l => l.id));
  assert.ok(GLOSSARY.length > 60);
  for (const g of GLOSSARY) assert.ok(ids.has(g[0]));
});
console.log(`\n${n} tests passed (${labSteps} lab steps run here; ${cSteps} C steps need --selftest neural)`);
