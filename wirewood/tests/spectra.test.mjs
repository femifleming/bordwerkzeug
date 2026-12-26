// node tests/spectra.test.mjs: spectra's maths (web/tracks/spectra/dsp.js), its lab runner (lab.js), and every
// JavaScript lesson step and puzzle: each solution must pass its own check, and each "your turn" starter must not.
// The deep chapter's maths is web/tracks/spectra/deep.js.
import assert from 'node:assert/strict';
import * as D from '../web/tracks/spectra/dsp.js';
import { runLab, declared, PHONE } from '../web/tracks/spectra/lab.js';
import { leakage, binLines } from '../web/tracks/spectra/bench.js';
import track from '../web/tracks/spectra/track.js';
import * as M from '../web/tracks/spectra/lessons4.js';
import * as P from '../web/tracks/spectra/deep.js';
import { buzzCheck, buzzThrough } from '../web/tracks/spectra/lessons-deep2.js';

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

// ------------------------------------------------------------------ the deep chapter's maths (deep.js)

const SR = 48000, dB = v => 20 * Math.log10(v);
const tone = (f, len, a = 0.5, sr = SR) => Float64Array.from({ length: len }, (_, i) => a * Math.sin(2 * Math.PI * f * i / sr));
const mid = (x, f, sr = SR) => D.level(x, f, sr, Math.floor(x.length / 4), Math.floor(x.length * 3 / 4));
const close = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} should be ${b} (within ${tol})`);

await test('a filter does to a sine what its response says', () => {
  for (const q of [P.resonator(1000, 0.98), P.notch(1000, 0.95), P.lowpass(1000, 2), P.peaking(3000, 1, 6)]) {
    for (const f of [300, 1100, 6000]) close(mid(P.filter(q.b, q.a, tone(f, 24000)), f) / 0.5, P.response(q.b, q.a, f).mag, 1e-3, f);
    assert.ok(P.poleRadius(q.a) < 1);
  }
});
await test('biquads by formula: gain Q at the cutoff, 12 dB an octave, a peak that can be undone, blocks of any size', () => {
  for (const Q of [0.5, 1, 4]) close(P.response(P.lowpass(1000, Q).b, P.lowpass(1000, Q).a, 1000).mag, Q, 1e-9);
  const q = P.lowpass(500, Math.SQRT1_2), oct = f => dB(P.response(q.b, q.a, f).mag);
  close(oct(2000) - oct(4000), 12, 0.5);
  const up = P.peaking(2000, 1.5, 9), down = P.peaking(2000, 1.5, -9);
  close(dB(P.response(up.b, up.a, 2000).mag), 9, 1e-9);
  for (const f of [500, 2000, 2500]) close(P.response(up.b, up.a, f).mag * P.response(down.b, down.a, f).mag, 1, 1e-9);
  const x = Float64Array.from(noise(1000, 2)), whole = P.biquad(up)(x), run = P.biquad(up), parts = [];
  for (const [a, b] of [[0, 1], [1, 130], [130, 1000]]) parts.push(...run(x.slice(a, b)));
  assert.ok(D.maxDiff(parts, whole) < 1e-12 && D.maxDiff(whole, P.filter(up.b, up.a, x)) < 1e-12);
});
await test('the windowed sinc: flat, half at the cutoff, deep beyond, the same delay for all', () => {
  const h = P.sincLowpass(129, 4000), at = f => P.response(h, [1], f).mag;
  close(h.reduce((a, b) => a + b, 0), 1, 1e-9); close(at(1000), 1, 0.001); close(at(4000), 0.5, 0.01);
  assert.ok(dB(at(6000)) < -70);
  for (let n = 0; n < 64; n++) close(h[n], h[128 - n], 1e-12);
});
await test('the vocoder: a true frequency from two phases, length and pitch apart', () => {
  const x = tone(445.3, SR);
  close(P.trueFreq(x, 5000, Math.round(445.3 * 2048 / SR)), 445.3, 0.05);
  for (const lock of [false, true]) {
    const y = P.pvStretch(x, 1.5, { lock });
    close(y.length / SR, 1.5, 0.1); close(D.yin(y.slice(30000, 32048)).f0, 445.3, 2);
  }
  close(D.yin(P.pitchShift(x, 7).slice(20000, 22048)).f0, 445.3 * 2 ** (7 / 12), 3);
});
await test('sines plus noise: peaks between bins, whole tracks, the tone and the breath kept apart', () => {
  const w = D.hann(2048), pk = P.findPeaks(D.mags(D.fft(tone(441.3, 2048).map((v, i) => v * w[i]))), 2048);
  assert.equal(pk.length, 1); close(pk[0].f, 441.3, 0.5); close(pk[0].a, 0.5, 0.01);
  const z = noise(SR, 4), r = P.sinesPlusNoise(tone(660, SR, 0.3).map((v, i) => v + 0.02 * z[i]));
  assert.equal(r.tracks.length, 1);
  close(dB(D.rms(r.noise, 8000, 40000) / (0.02 / Math.sqrt(3))), 0, 1);
  close(D.rms(r.sines, 8000, 40000), 0.3 / Math.SQRT2, 0.01);
});
await test('linear prediction finds the filter, and the formants of three vowels', () => {
  const made = P.resonator(1000, 0.98), got = P.levinson(P.autocorr(P.filter(made.b, made.a, noise(20000, 6)), 2), 2);
  close(got.a[1], made.a[1], 0.02); close(got.a[2], made.a[2], 0.02);
  assert.ok(P.lpc(noise(2000, 7), 24).a.length === 25 && P.levinson(P.autocorr(noise(2000, 7), 24), 24).k.every(k => Math.abs(k) < 1));
  for (const v of Object.keys(P.VOWELS)) {
    const f = P.formants(P.lpc(P.vowelSound(v, 0.4).slice(9000, 10920), 24).a);
    P.VOWELS[v].forEach((want, i) => close(f[i], want, want * 0.06, v));
  }
});
await test('the cepstrum: pitch and envelope, and cross-synthesis moves the envelope', () => {
  const w = D.hann(4096), x = P.vowelSound('a').slice(9000, 13096), m = D.mags(D.fft(x.map((v, i) => v * w[i])));
  close(P.cepPitch(m), 110, 1);
  const e = P.cepEnvelope(m, 60), at = f => dB(e[Math.round(f * 4096 / SR)]);
  assert.ok(at(1090) - at(1750) > 15);
  const buzz = new Float64Array(24000); for (let t = 0; t < 24000; t += SR / 150) buzz[Math.round(t)] = 0.5;
  const i = P.vowelSound('i'), y = P.crossSynth(i, buzz), slope = s => dB(P.bandLevel(s, 2100, 2500, 4000, 20000) / P.bandLevel(s, 900, 1500, 4000, 20000));
  close(slope(y), slope(i), 5, 'the modulator\'s slope'); assert.ok(slope(y) - slope(buzz) > 8, slope(y) + ' ' + slope(buzz));
  close(D.yin(y.slice(12000, 14048)).f0, 150, 2);
});
await test('rates: folding, decimation, resampling, oversampling, a shifter with one side', () => {
  assert.deepEqual([P.alias(7000, 12000), P.alias(30000), P.alias(100000, 44100)], [5000, 18000, 11800]);
  assert.ok(mid(P.decimate(tone(7000, 24000), 4), 5000, 12000) < 0.001);
  close(mid(P.decimate(tone(1000, 24000), 4), 1000, 12000), 0.5, 0.002);
  const y = P.resample(tone(15000, 20000, 0.5, 44100), 44100 / 48000);
  close(mid(y, 15000), 0.5, 0.001); assert.ok(mid(y, 18900) < 0.0005);
  const clip = v => Math.max(-1, Math.min(1, 4 * v)), x = tone(5000, 24000, 1);
  assert.ok(dB(mid(x.map(clip), 13000)) > -22 && dB(mid(P.decimate(P.upsample(x, 4).map(clip), 4), 13000)) < -50);
  const s = P.freqShift(tone(1000, 24000), 300);
  close(mid(s, 1300), 0.5, 0.005); assert.ok(mid(s, 700) < 0.005);
});
await test('the live stream gives its input back N samples late, whatever the blocks', () => {
  const x = Float64Array.from(noise(6000, 5)), a = P.stream(x, 64, 512, 128), b = P.stream(x, 333, 512, 128);
  assert.ok(D.maxDiff(a, b) < 1e-12);
  for (let i = 512; i < x.length; i++) close(a[i], x[i - 512], 1e-9);
  close(P.olaGain(2048, 512).gain, 1.5, 1e-9); assert.ok(P.olaGain(2048, 512).ripple < 1e-9);
});
await test('quell takes the ringing and leaves the rest; wet plus delta is the input', () => {
  const x = P.harsh(), q = P.quell(x), cut = (lo, hi) => dB(P.bandLevel(q.wet, lo, hi, 42048) / P.bandLevel(q.dry, lo, hi, 42048));
  assert.equal(q.latency, 2048);
  assert.ok(cut(3000, 3200) < -5 && cut(600, 2000) > -2 && cut(5000, 9000) > -2);
  for (let i = 0; i < x.length; i += 97) close(q.wet[i] + q.delta[i], q.dry[i], 1e-9);
});
await test('the C biquad\'s check: the right sound passes, silence, no filter and a swapped sign do not', () => {
  const q = P.lowpass(800, 4);
  assert.equal(buzzCheck(buzzThrough(q)), true);
  assert.notEqual(buzzCheck(new Float32Array(SR)), true);
  assert.notEqual(buzzCheck(buzzThrough(null)), true);
  assert.notEqual(buzzCheck(buzzThrough({ b: q.b, a: [1, -q.a[1], q.a[2]] })), true);
});

// ------------------------------------------------------------------ every lesson and puzzle

const steps = [], skipped = [];
for (const l of track.lessons) {
  const deep = track.lessons.indexOf(l) >= 11;
  l.steps.forEach((s, i) => steps.push({ where: `${l.id} step ${i + 1}`, bench: s.bench ?? l.bench, s, deep }));
}
for (const p of track.puzzles) steps.push({ where: 'puzzle ' + p.id, bench: p.bench, s: p });

await test(`${track.lessons.length} lessons (11, 6-8 deep ones, 6 on tuning), ${track.puzzles.length} puzzles (6-9), 3-7 steps each`, () => {
  const at = track.lessons.findIndex(l => l.chapter);
  assert.equal(at, 11, 'the deep chapter starts after the first eleven lessons');
  assert.deepEqual(track.lessons.filter(l => l.chapter).map(l => l.id), ['poles', 'beats']);
  const tuning = track.lessons.findIndex(l => l.id === 'beats');
  assert.deepEqual(track.lessons.slice(0, 11).map(l => l.id), ['sines', 'dft', 'fft', 'windows', 'stft', 'mel', 'partials', 'convolve', 'freeze', 'microsound', 'gainstage']);
  assert.ok(tuning - at >= 6 && tuning - at <= 8);
  assert.deepEqual(track.lessons.slice(tuning).map(l => l.id), ['beats', 'hum', 'third', 'backwards', 'stairs', 'study']);
  assert.ok(track.puzzles.length >= 6 && track.puzzles.length <= 9);
  for (const what of [track.lessons, track.puzzles]) assert.equal(new Set(what.map(l => l.id)).size, what.length, 'an id is used twice');
  for (const l of track.lessons) assert.ok(l.steps.length >= 3 && l.steps.length <= 7, l.id + ' has ' + l.steps.length);
  for (const { where, s } of steps) {
    if (s.check) assert.ok(s.solution !== undefined, where + ' has a check but no solution');
    if (s.quiz) assert.ok(s.quiz.answer >= 0 && s.quiz.answer < s.quiz.options.length, where);
  }
});

for (const { where, bench, s, deep } of steps) {
  if (!s.check) continue;
  if (bench === 'c') { skipped.push(where); continue; }
  if (bench === 'lab') {
    await test(`${where} solves`, () => {
      const t0 = Date.now();
      const r = runLab(s.solution);
      const v = s.check(r);
      assert.equal(v, true, `${where}: ${v}${r.error ? ' | ' + r.error : ''}`);
      assert.ok(Date.now() - t0 < 8000, `${where} took ${Date.now() - t0} ms`);
    });
    if (s.code !== undefined && (deep || /your turn/.test(s.code))) {        // in the deep chapter: bug hunts too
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

console.log(`\nskipped here (they need a C compiler; the app's self-test runs them): ${skipped.join(', ')}`);
console.log(`${n} passed`);
