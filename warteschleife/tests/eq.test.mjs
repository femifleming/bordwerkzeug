import test from 'node:test'; import assert from 'node:assert/strict';
import { TEN, THIRDS, FLAT, band, bandDb, chain, chainDb, digitalDb, graphic, impulse, levels, matched, parseFilters, sections } from '../web/js/eqcore.js';
const near = (a, b, e, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} is not ${b}`), dig = (b, f, sr = 48000) => sections(b).reduce((s, x) => s + digitalDb(matched(x, b.freq, sr), f, sr), 0);
const curve = (ir, f, sr = 48000) => { let r = 0, i = 0; for (let k = 0; k < ir.length; k++) { const w = (-2 * Math.PI * f * k) / sr; r += ir[k] * Math.cos(w); i += ir[k] * Math.sin(w); } return 10 * Math.log10(r * r + i * i); };
test("the values of umleitung's own tests", () => {
  near(bandDb(band(0, 1000, 6, 1), 1000), 6, 1e-6); near(dig(band(0, 1000, 6, 1), 1000), 6, 0.01); for (const f of [100, 500, 2000, 8000, 16000]) near(dig(band(0, 1000, 3, 0.7), f), bandDb(band(0, 1000, 3, 0.7), f), 0.03, 'bell ' + f);
  near(bandDb(band(4, 1000), 1000), -3.0103, 0.001); near(bandDb(band(4, 1000, 0, 0.7, { kind: 1 }), 1000), -6.0206, 0.001); near(bandDb(band(3, 30, 0, 0.7, { slope: 48 }), 30), -3.0103, 0.001); assert.ok(bandDb(band(3, 30, 0, 0.7, { slope: 48 }), 15) < -45);
  near(bandDb(band(1, 100, 6, 0.7), 5), 6, 0.05); near(bandDb(band(2, 5000, -4, 0.7), 192000), -4, 0.05); near(bandDb(band(8, 1000, 6), 1000), 0, 1e-6); near(bandDb(band(8, 1000, 6), 20) + bandDb(band(8, 1000, 6), 50000), 0, 0.01);
});
test('the curve goes through every fader', () => { for (const [f, w] of [[TEN, [6, -3, 4, 12, -12, 0, 5, -7, 3, 2]], [THIRDS, THIRDS.map((_, i) => (i % 3) * 4 - 4)]]) { const b = graphic(w); f.forEach((x, i) => near(b.reduce((s, y) => s + bandDb(y, x), 0), w[i], 0.01, 'at ' + x)); } });
test('impulse responses follow the curve; delay to a part of a sample; linear phase', () => {
  const e = FLAT(); e.tone.bands = [band(0, 60, 5, 2), band(2, 6000, -4, 0.7), band(0, 12000, 6, 1.4)]; e.tone.pre = -3; const c = chain(e, 0); for (const linear of [false, true]) { const ir = impulse(c, 48000, { linear }); for (const f of [25, 40, 60, 100, 1000, 6000, 12000, 18000]) near(curve(ir, f), chainDb(c, f), 0.05, (linear ? 'linear ' : 'min ') + f); if (linear) for (let i = 1; i < 3000; i++) near(ir[16384 - i], ir[16384 + i], 1e-6); }
  const flat = { bands: [], gain: 0 }, d = impulse(flat, 48000, { extra: { gain: -6.0206, delay: 48, invert: true } }); near(d[48], -0.5, 0.001); const h = impulse(flat, 48000, { extra: { delay: 10.5 }, lag: 64 }); for (const f of [100, 5000, 18000]) near(curve(h, f), 0, 0.05, 'half sample ' + f);
});
test('peak and loudness', () => { const e = FLAT(); near(levels(e).peak, 0, 1e-9); near(levels(e).loud, 0, 1e-9); e.tone.bands = [band(0, 1000, 6, 1)]; near(levels(e).peak, 6, 0.01); e.tone.bands = []; e.tone.pre = -5; near(levels(e).loud, -5, 0.001); });
test('filter texts', () => {
  const r = parseFilters('Filter Settings file\nPreamp: -6.5 dB\nChannel: L\nFilter  1: ON  PK       Fc   63.50 Hz  Gain  -4.30 dB  Q  2.500\nFilter  2: ON  LSC      Fc   105 Hz  Gain  5.5 dB  Q 0.71\nChannel: R\nFilter 3: ON HS Fc 8000 Hz Gain -2 dB\nFilter 4: ON PK Fc 1000 Hz Gain 2 dB BW Oct 1\nFilter 5: OFF PK Fc 500 Hz Gain 9 dB Q 1\nFilter 6: ON HP Fc 25 Hz\nFilter 7: ON XYZ Fc 1 Hz\n');
  assert.deepEqual([r.read, r.skipped, r.pre, r.bands[0].ch, r.bands[0].freq, r.bands[0].db, r.bands[0].q, r.bands[4].shape], [5, 1, -6.5, 1, 63.5, -4.3, 2.5, 3]); near(r.bands[3].q, 1.4142, 1e-4);
});
