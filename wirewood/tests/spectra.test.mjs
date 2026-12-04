// node tests/spectra.test.mjs: spectra's maths (web/tracks/spectra/dsp.js), its lab runner (lab.js), and every
// JavaScript lesson step and puzzle: each solution must pass its own check, and each "your turn" starter must not.
import assert from 'node:assert/strict';
import * as D from '../web/tracks/spectra/dsp.js';
import { runLab, declared, PHONE } from '../web/tracks/spectra/lab.js';
import { leakage, binLines } from '../web/tracks/spectra/bench.js';
import track from '../web/tracks/spectra/track.js';
import * as M from '../web/tracks/spectra/lessons4.js';

let n = 0;
const test = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const noise = (len, seed) => { const r = D.rng(seed); return Array.from({ length: len }, () => r() * 2 - 1); };

// ------------------------------------------------------------------ the maths

await test('fft agrees with the dft, ifft undoes it', () => {
  for (const N of [1, 2, 8, 64, 512]) {
    const x = noise(N, N), a = D.dft(x), b = D.fft(x);
    assert.ok(D.maxDiff(a.re, b.re) < 1e-9 && D.maxDiff(a.im, b.im) < 1e-9, 'N ' + N);
    assert.ok(D.maxDiff(D.ifft(b.re, b.im).re, x) < 1e-12);
  }
  assert.throws(() => D.fft([1, 2, 3]), /power of two/);
});
await test('a sine at bin k lands in bin k at amplitude N/2', () => {
  const N = 64, x = Array.from({ length: N }, (_, i) => Math.sin(2 * Math.PI * 5 * i / N)), m = D.mags(D.fft(x));
  assert.equal(m.length, 33);
  assert.equal(D.peakBin(m), 5);
  assert.ok(Math.abs(m[5] - 32) < 1e-9);
});
await test('strength and level measure amplitudes', () => {
  assert.ok(Math.abs(D.strength(D.sine(1200, 4800, 0.3), 1200) - 0.3) < 1e-6);
  assert.ok(D.strength(D.sine(1200, 4800, 0.3), 900) < 1e-6);
  assert.ok(Math.abs(D.level(D.sine(333, 20000, 0.4), 333) - 0.4) < 0.005);
});
await test('hann: periodic, starts at 0, peaks at the middle', () => {
  const w = D.hann(8);
  assert.equal(w[0], 0); assert.ok(Math.abs(w[4] - 1) < 1e-12); assert.ok(Math.abs(w[2] - 0.5) < 1e-12);
});
await test('leakage: whole cycles clean, half cycles leak, windows tame it', () => {
  assert.ok(leakage(10, 'rect').far < -200);
  assert.ok(leakage(10.5, 'rect').far > -25);
  assert.ok(leakage(10.5, 'hann').far < -40);
  assert.ok(leakage(10.5, 'blackman').far < leakage(10.5, 'hann').far);
});
await test('stft: frame count and contents', () => {
  const x = D.chirp(100, 1000, 0.5), f = D.stft(x, 512, 128);
  assert.equal(f.length, Math.floor((x.length - 512) / 128) + 1);
  assert.equal(f[0].length, 257);
  assert.ok(D.peakBin(f[f.length - 1]) > D.peakBin(f[0]));
  assert.equal(D.stft(new Float32Array(100), 512, 128).length, 0);
});
await test('mel: round trip, 66 edges from 30 Hz to 16 kHz, a 1 kHz sine in the right band', () => {
  for (const f of [0, 30, 700, 5000]) assert.ok(Math.abs(D.melToHz(D.hzToMel(f)) - f) < 1e-6);
  const e = D.melEdges(30, 16000, 64);
  assert.equal(e.length, 66); assert.ok(Math.abs(e[0] - 30) < 1e-9 && Math.abs(e[65] - 16000) < 1e-6);
  const b = D.melBands(D.mags(D.fft(D.sine(1000, 2048))), 2048, D.SR, e), top = b.indexOf(Math.max(...b));
  assert.ok(e[top] < 1000 && e[top + 2] > 1000, 'band ' + top);
});
await test('three convolutions agree', () => {
  const x = noise(3000, 1), h = noise(1000, 2), a = D.convolve(x, h);
  assert.equal(a.length, 3999);
  assert.ok(D.maxDiff(a, D.fastConvolve(x, h)) < 1e-9);
  assert.ok(D.maxDiff(a, D.partConvolve(x, h, 256)) < 1e-9);
  assert.ok(D.maxDiff(D.convolve(noise(10, 3), noise(40, 4)), D.partConvolve(noise(10, 3), noise(40, 4), 16)) < 1e-12);
});
await test('YIN hears notes to a fraction of a percent', () => {
  for (const f of [82.4, 110, 220.5, 330, 523.25]) {
    const x = Float64Array.from({ length: 2048 }, (_, i) => Math.sin(2 * Math.PI * f * i / D.SR) + 0.4 * Math.sin(4 * Math.PI * f * i / D.SR));
    const y = D.yin(x);
    assert.ok(Math.abs(y.f0 / f - 1) < 0.002 && y.clarity > 0.9, f + ' -> ' + y.f0);
  }
});
await test('the tune\'s notes can be tracked', () => {
  const t = D.tuneSound(), per = Math.round(D.NOTE_SEC * D.SR);
  D.TUNE_NOTES.forEach((m, j) => assert.ok(Math.abs(D.yin(t.subarray(j * per + 3000, j * per + 4536), D.SR, 80).f0 / D.mtof(m) - 1) < 0.01));
});
await test('freeze holds a sine at its pitch and level', () => {
  const y = D.freeze(D.sine(440, D.SR, 0.5), 20000, 1);
  assert.equal(y.length, D.SR);
  assert.ok(Math.abs(D.level(y, 440, D.SR, 4800, D.SR) - 0.5) < 0.02);
  assert.ok(Math.abs(D.rms(y, 6000, 18000) / D.rms(y, 30000, 42000) - 1) < 0.05);
});
await test('paint and listen are each other\'s way back', () => {
  const g = [[1, 0, 0.5], [0, 1, 0]], x = D.paint(g, 200, 0.05), l = D.listen(x, 200, 2, 0.05);
  assert.equal(x.length, 3 * 2400);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) assert.ok(Math.abs(l[r][c] - g[r][c] * 0.2) < 0.01, `${r},${c}: ${l[r][c]}`);
  assert.deepEqual(D.art(['#.', '.+']), [[0, 0.5], [1, 0]]);
});
await test('touch tones and the mystery chord are what they say', () => {
  assert.equal(D.dtmf(PHONE).length, PHONE.length * 7200);
  const N = 65536, p = new Float64Array(N); p.set(D.mysterySound());
  const notes = D.peaks(D.mags(D.fft(p)), 3).map(k => Math.round(69 + 12 * Math.log2(k * D.SR / N / 440))).sort((a, b) => a - b);
  assert.deepEqual(notes, D.MYSTERY);
});
await test('binLines reads "k value" lines', () => {
  assert.deepEqual(binLines('0 0.0000\n5 1.0000\nhello\n12 0.5000'), [[0, 0], [5, 1], [12, 0.5]]);
});

await test('microsound: grains are windowed, a FOF train has its formant, wavesets stretch and reverse', () => {
  const g = M.grain(500, 10);
  assert.equal(g.length, 480); assert.equal(g[0], 0);
  const x = M.fofTrain(100, 700, 80, 0.5), h = [];
  for (let k = 1; k <= 30; k++) h.push(D.level(x, k * 100, D.SR, 4000, x.length));
  assert.equal(h.indexOf(Math.max(...h)) + 1, 7);
  assert.deepEqual(M.crossings([0.5, -1, 0, 0.2, -0.3, -0.1, 0.4, 0, -2, 1]), [2, 6, 9]);
  const s = Float64Array.from({ length: 4800 }, (_, n) => Math.sin(2 * Math.PI * 100 * n / D.SR + 0.5)), at = M.crossings(s);
  assert.equal(at.length, 10);
  assert.equal(M.stretch(s).length, 2 * (at[at.length - 1] - at[0]));
  assert.deepEqual(M.reverseSets([-1, 1, 2, 3, -1, 5, 6, -2, 0]), [-1, 3, 2, 1, -2, 6, 5]);
});
await test('gain staging: match settles on the target, no boost on a short ring-out, safe is soft and bounded', () => {
  const y = M.match(D.sine(220, 2 * D.SR, 0.05), 0.2);
  assert.ok(Math.abs(D.rms(y, 1.5 * D.SR) - 0.2) < 0.01);
  const c = M.corrections([...Array(20).fill(-20), ...Array(150).fill(-60)], -20);
  assert.ok(Math.max(...c.slice(0, 69)) <= 0 && c[169] > 17);
  assert.equal(M.safe(2.5), 2.5); assert.equal(M.safe(-3), -3);
  assert.ok(M.safe(3.0001) > 3 && M.safe(1e9) <= 3.9 && M.safe(-1e9) >= -3.9 && M.safe(4) < M.safe(5));
});

// ------------------------------------------------------------------ the lab runner

await test('declared finds top-level names', () => {
  assert.deepEqual(declared('let a = 1, b = [1, 2], c\nfunction f(x) {\n  let inner = 2\n}\nconst g = x => x').sort(), ['a', 'b', 'c', 'f', 'g']);
});
await test('the lab lends its words, records drawing and playing, and can call your functions', () => {
  const r = runLab('let x = new Float32Array(10).fill(2)\nshow(x)\nplay(x)\nfunction twice(v) { return v * 2 }\nprint(SR, rand() === rand())');
  assert.ok(r.ok, r.error);
  assert.equal(r.output, '48000 false');
  assert.ok(r.shown.wave && r.played.length === 1 && r.played[0].peak === 2);
  assert.equal(r.call('twice', 21).value, 42);
  assert.match(r.call('nope').error, /can't find/);
});
await test('rand is the same every run', () => {
  assert.equal(runLab('print(rand())').output, runLab('print(rand())').output);
});
await test('errors carry a line, endless loops stop, your names win over lent ones', () => {
  const e = runLab('let a = 1\nlet b = a +\n');
  assert.ok(!e.ok);
  const loop = runLab('for (let i = 0; i < 10; i--) {\n}');
  assert.ok(!loop.ok && /never ended/.test(loop.error));
  const mine = runLab('const hann = N => "mine"\nprint(hann(4))');
  assert.equal(mine.output, 'mine');
  assert.equal(runLab('print(nope)').line, 1);
});
await test('a function that loops forever when the check calls it is stopped too', () => {
  const r = runLab('function f() { while (true) {} }');
  assert.match(r.call('f').error, /never ended/);
});

// ------------------------------------------------------------------ every lesson and puzzle

const steps = [];
for (const l of track.lessons) l.steps.forEach((s, i) => steps.push({ where: `${l.id} step ${i + 1}`, bench: s.bench ?? l.bench, s }));
for (const p of track.puzzles) steps.push({ where: 'puzzle ' + p.id, bench: p.bench, s: p });

await test(`${track.lessons.length} lessons (6-11), ${track.puzzles.length} puzzles (3-6), 3-7 steps each`, () => {
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 11);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 6);
  for (const l of track.lessons) assert.ok(l.steps.length >= 3 && l.steps.length <= 7, l.id + ' has ' + l.steps.length);
  for (const { where, s } of steps) {
    if (s.check) assert.ok(s.solution !== undefined, where + ' has a check but no solution');
    if (s.quiz) assert.ok(s.quiz.answer >= 0 && s.quiz.answer < s.quiz.options.length, where);
  }
});

for (const { where, bench, s } of steps) {
  if (!s.check) continue;
  if (bench === 'lab') {
    await test(`${where} solves`, () => {
      const t0 = Date.now();
      const r = runLab(s.solution);
      const v = s.check(r);
      assert.equal(v, true, `${where}: ${v}${r.error ? ' | ' + r.error : ''}`);
      assert.ok(Date.now() - t0 < 8000, `${where} took ${Date.now() - t0} ms`);
    });
    if (s.code !== undefined && /your turn/.test(s.code)) {
      await test(`${where}: the starter isn't already a pass`, () => {
        const v = s.check(runLab(s.code));
        assert.notEqual(v, true, where + ': its starter already passes');
      });
    }
  } else if (bench === 'leak') {
    await test(`${where} solves (leak toy)`, () => {
      const st = { bin: 10, window: 'rect', ...JSON.parse(s.solution) };
      const state = { ...st, far: leakage(st.bin, st.window).far, frac: Math.abs(st.bin - Math.round(st.bin)) };
      assert.equal(s.check(state), true);
      assert.notEqual(s.check({ bin: 10, window: 'rect', far: -300, frac: 0 }), true, 'the starting state already passes');
    });
  }
}

console.log(`\n${n} passed`);
