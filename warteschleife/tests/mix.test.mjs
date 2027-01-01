import test from 'node:test'; import assert from 'node:assert/strict';
import { KINDS, LANES, RATE, beats, ends, enters, folded, lanes, locate, plan, rng } from '../web/js/mixcore.js';
const SET = { kind: 'fade', bars: 16, secs: 8, range: 6, phrase: 16, skip: true, not: [] };
const track = (bpm, first, secs, r = rng(1)) => { const x = new Float32Array(secs * RATE), P = 60 / bpm; for (let t = first; t < secs - 0.3; t += P) { const o = Math.round(t * RATE); for (let i = 0; i < 1500; i++) x[o + i] += 0.8 * Math.sin((2 * Math.PI * 55 * i) / RATE) * Math.exp(-i / 500); for (let i = 0; i < 300; i++) x[Math.min(x.length - 1, o + Math.round((P / 2) * RATE) + i)] += 0.2 * (r() - 0.5) * Math.exp(-i / 90); } return x; };
test('beats are found to the millisecond, and two songs meet on them', () => {
  const a = track(120, 0.35, 90), b = track(124, 0.21, 90), ta = beats(a, 120.4, 20, 90), tb = beats(b, 123.7, 0, 60);
  assert.ok(Math.abs(ta.bpm - 120) < 0.02 && Math.abs(tb.bpm - 124) < 0.02, `${ta.bpm} ${tb.bpm}`); assert.ok(ta.conf > 0.5 && tb.conf > 0.5);
  const err = (g, f, P) => { const d = (((g.phase - f) % P) + P) % P; return d > P / 2 ? d - P : d; }, ea = err(ta, 0.35, 0.5), eb = err(tb, 0.21, 60 / 124); assert.ok(Math.abs(ea - eb) < 0.003, `${ea} ${eb}`);
  const p = plan({ start: 0, end: 90, dur: 90, tail: ta, first: 0.35 }, { start: 0, end: 90, dur: 90, head: tb, first: 0.21 }, SET); assert.ok(p.matched); assert.equal(p.bars, 16); assert.ok(Math.abs(p.ratio - 120 / 124) < 1e-3);
  for (const t of [0, p.dur]) { const pa = (p.at + t - 0.35) / 0.5, pb = (p.into + t * p.ratio - 0.21) / (60 / 124), d = pa - Math.round(pa) - (pb - Math.round(pb)); assert.ok(Math.abs(d) * 500 < 8, `off by ${d * 500} ms after ${t} s`); }
  const n = Math.round((p.at - 0.35) / 0.5); assert.equal(n % 16, 0);
});
test('noise has no beat', () => { const r = rng(3), x = new Float32Array(60 * RATE).map(() => r() - 0.5), g = beats(x, 120, 0, 60); assert.ok(!g || g.conf < 0.3, String(g?.conf)); });
test('half and double are the same dance; no room, no transition', () => { assert.equal(folded(140, 70), 140); assert.equal(folded(85, 170), 85); assert.equal(plan({ start: 0, end: 60, dur: 60 }, { start: 0, end: 60, dur: 60 }, SET, { from: 59.8 }), null); });
test('silence at the ends', () => { const x = new Float32Array(10 * RATE); for (let i = 2 * RATE; i < 7 * RATE; i++) x[i] = Math.sin(i); const e = ends(x); assert.ok(Math.abs(e.start - 2) < 0.05 && Math.abs(e.end - 7) < 0.08); });
test('every kind begins with the old song alone and ends with the new one alone', () => {
  for (const kind of Object.keys(KINDS)) for (const seed of [1, 2, 3]) { const L = lanes({ kind, dur: 16, beat: 0.5, seed }), level = (l, x) => l.vol(x) * Math.max(l.low(x), l.mid(x), l.high(x)); assert.ok(level(L.a, 0) > 0.99, kind); assert.ok(level(L.b, 1) > 0.99 && L.b.hp(1) < 0.01 && L.b.lp(1) > 0.99, kind + ' new');
    const gone = (l, x) => level(l, x) < 0.02 || l.hp(x) > 0.99 || l.lp(x) < 0.01; assert.ok(gone(L.a, 1), kind + ' old stays'); assert.ok(gone(L.b, 0), kind + ' new too early'); for (const l of LANES) for (let x = 0; x <= 1; x += 0.01) assert.ok(L.a[l](x) >= -1e-6 && L.a[l](x) <= 1.0001 && L.b[l](x) >= -1e-6 && L.b[l](x) <= 1.0001, kind + l); } });
test('blends keep their loudness', () => { for (const [k, K] of Object.entries(KINDS)) if (K.pair && !['cross', 'crossdown', 'bands'].includes(k)) { const L = lanes({ kind: k, dur: 32, beat: 0.5, seed: 5 }); for (let x = 0; x <= 1; x += 0.005) for (const b of ['low', 'mid', 'high']) { const v = (L.a.vol(x) * L.a[b](x)) ** 2 + (L.b.vol(x) * L.b[b](x)) ** 2; assert.ok(Math.abs(10 * Math.log10(v)) < 0.05, `${k} ${b} ${x} ${v}`); } } });
test('a second of a song is found again to the sample', () => { const r = rng(9), y = new Float32Array(48000 * 2).map((_, i) => Math.sin(i / 30) * Math.exp(-(i % 9000) / 2000) + 0.1 * (r() - 0.5)); assert.equal(locate(y.subarray(31234, 31234 + 48000), y).at, 31234); });
test('the new song starts on a beat', () => { const p = { kind: 'echo', matched: true, dur: 16, beat: 0.5 }; assert.equal((enters(p) * 16) % 0.5, 0); });
