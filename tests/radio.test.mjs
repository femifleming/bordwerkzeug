// node tests/radio.test.mjs: radio's pure helpers (web/tracks/radio/rf.js) and the bench's code wrapper
import assert from 'node:assert/strict';
import * as rf from '../web/tracks/radio/rf.js';
import { declared, wrap } from '../web/tracks/radio/bench.js';

let n = 0;
const test = async (name, f) => { await f(); n++; console.log('ok  ', name); };
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

await test('the seeded generator and the noise hash repeat exactly', () => {
  const a = rf.rng(5), b = rf.rng(5);
  for (let k = 0; k < 10; k++) assert.equal(a(), b());
  assert.equal(rf.noiseAt(1234, 3), rf.noiseAt(1234, 3));
  let s = 0, q = 0; for (let k = 0; k < 20000; k++) { const v = rf.noiseAt(k, 1); s += v; q += v * v; }
  near(s / 20000, 0, 0.03, 'noise mean'); near(q / 20000, 1, 0.05, 'noise variance');
});

await test('wavelength: 7.1 MHz is the 40 metre band', () => { near(rf.wavelength(7.1), 42.22, 0.01); near(rf.wavelength(14.2), 21.11, 0.01); });

await test('a spinning arrow lands on its own frequency, negative on the left', () => {
  near(rf.strongest(rf.welch(rf.spin(3000, 0.1))), 3000, 50);
  near(rf.strongest(rf.welch(rf.spin(-3000, 0.1))), -3000, 50);
});

await test('the band has its four stations where they should be, and the AM carrier is loudest', () => {
  const b = rf.bandIQ(7100, 48000, 1);
  assert.equal(b.i.length, 48000); assert.equal(b.center, 7100);
  const sp = rf.welch(b);
  near(rf.strongest(sp), 10000, 50);
  const at = hz => sp.db[sp.hz.reduce((best, f, k) => (Math.abs(f - hz) < Math.abs(sp.hz[best] - hz) ? k : best), 0)];
  const floor = [...sp.db].sort((x, y) => x - y)[sp.db.length >> 1];
  for (const hz of [-15000, -5400, 10000]) assert.ok(at(hz) > floor + 20, 'a station near ' + hz);
  assert.deepEqual(rf.bandIQ(7100, 48000, 0.01).i, rf.bandIQ(7100, 48000, 0.01).i);   // the same every time
});

await test('a station that does not fit is left out (no aliases)', () => {
  const s = rf.bandIQ(7094, 12000, 0.5);          // the CW station at 7085 is 9 kHz away: outside ±6
  const sp = rf.welch(s);
  assert.ok(Math.abs(rf.strongest(sp)) < 1500, 'the USB voice is the loudest, not a folded CW');
});

await test('mix moves a tone to 0 Hz, and keeps the centre up to date', () => {
  const m = rf.mix(rf.spin(5000, 0.05, 48000, 0.5), 5000);
  near(mean(Array.from(m.i)), 0.5, 1e-3); near(mean(Array.from(m.q)), 0, 1e-3);
  assert.equal(rf.mix(rf.bandIQ(7100, 48000, 0.01), 10000).center, 7110);
});

await test('the lowpass keeps 0 Hz and kills 10 kHz; smooth kills exactly one turn', () => {
  const x = rf.addIQ(rf.spin(0, 0.05, 48000, 0.5), rf.spin(10000, 0.05, 48000, 0.5));
  const y = rf.lowpass(x, 5000);
  for (let k = 200; k < 2200; k += 50) { near(y.i[k], 0.5, 0.01); near(y.q[k], 0, 0.01); }
  const z = rf.smooth(rf.addIQ(rf.spin(0, 0.01, 48000, 0.5), rf.spin(6000, 0.01, 48000, 0.5)), 8);
  for (let k = 8; k < 400; k++) near(z.i[k], 0.5, 1e-5);
});

await test('decimate keeps every m-th sample and divides the rate', () => {
  const s = rf.bandIQ(7100, 48000, 0.01), d = rf.decimate(s, 4);
  assert.equal(d.rate, 12000); assert.equal(d.i.length, 120);
  assert.equal(d.i[7], s.i[28]); assert.equal(d.q[7], s.q[28]);
});

await test('AM, FM and both sidebands demodulate their test signals', () => {
  const a = rf.testAM(); assert.ok(rf.corr(rf.am(a.sig), a.msg) > 0.99);
  near(mean(Array.from(rf.am(a.sig))), 0, 1e-6);
  const f = rf.testFM(); assert.ok(rf.corr(rf.fm(f.sig), f.msg, 1) > 0.99);
  const s = rf.testSSB(), u = rf.usb(s.sig), l = rf.lsb(s.sig);
  assert.ok(rf.goertzel(u, 700, 12000, 600) > 0.25 && rf.goertzel(u, 1300, 12000, 600) < 0.01);
  assert.ok(rf.goertzel(l, 1300, 12000, 600) > 0.25 && rf.goertzel(l, 700, 12000, 600) < 0.01);
});

await test('the whole chain hears the band\'s AM broadcast', () => {
  const x = rf.am(rf.decimate(rf.lowpass(rf.mix(rf.bandIQ(7100, 48000, 1), 10000), 5000), 4));
  assert.equal(x.rate, 12000);
  assert.ok(rf.goertzel(x, 523.25, 12000, 300, 3000) > 0.1, 'the C at the start of the tune');
});

await test('AGC levels a fade; squelch mutes hiss; the blanker removes clicks', () => {
  const g = rf.agc(rf.fading());
  const ratio = rf.rms(g, 21600, 24000) / rf.rms(g, 0, 2400);
  assert.ok(ratio > 0.8 && ratio < 1.25, 'agc ratio ' + ratio);
  const q = rf.squelch(rf.squelchy(), 12000, -30);
  assert.equal(rf.rms(q, 0, 3500), 0); assert.ok(rf.rms(q, 3700, 8300) > 0.3); assert.equal(rf.rms(q, 8500, 12000), 0);
  const c = rf.testClicks(), b = rf.blank(c.sig);
  let mx = 0; for (let k = 0; k < b.i.length; k++) mx = Math.max(mx, Math.hypot(b.i[k], b.q[k]));
  assert.ok(mx < 1, 'clicks gone'); assert.ok(rf.corr(rf.am(b), c.msg) > 0.95);
});

await test('S-units follow Neurosonde\'s rule', () => {
  const want = { '-73': 'S9', '-79': 'S8', '-85': 'S7', '-97': 'S5', '-127': 'S0', '-140': 'S0', '-63': 'S9+10', '-53': 'S9+20', '-72.6': 'S9' };
  for (const [d, s] of Object.entries(want)) assert.equal(rf.sUnits(+d), s, d);
});

await test('one DFT bin by hand agrees with the FFT', () => {
  const s = rf.addIQ(rf.spin(48000 / 64 * 5, 64 / 48000, 48000, 0.7), rf.spin(-48000 / 64 * 3, 64 / 48000, 48000, 0.2, 0.3));
  near(rf.bin(s, 5), 0.7, 1e-6); near(rf.bin(s, 61), 0.2, 1e-6); near(rf.bin(s, 9), 0, 1e-6);
  const re = Float64Array.from(s.i), im = Float64Array.from(s.q);
  rf.fft(re, im);
  for (const k of [0, 5, 9, 61]) near(Math.hypot(re[k], im[k]) / 64, rf.bin(s, k), 1e-9);
  assert.throws(() => rf.fft(new Float64Array(10), new Float64Array(10)), /power-of-two/);
});

await test('waterfall rows put negative frequencies on the left', () => {
  const r = rf.rows(rf.spin(3000, 0.1, 48000, 0.5), 256);
  assert.equal(r.length, 18);
  const top = r[0].indexOf(Math.max(...r[0]));
  assert.equal(top, 144); near(rf.binHz(top, 256, 48000), 3000, 1e-9);
});

await test('matching pursuit finds the three atoms of every target, with their gains', () => {
  for (const seed of [1, 2, 4, 7, 9]) {
    const d = rf.pursuitData(seed), p = rf.pursuit(d.target, d.atoms, 3).picks;
    assert.deepEqual(p.map(x => x.index), d.truth.map(t => t[0]), 'seed ' + seed);
    p.forEach((x, k) => near(x.gain, d.truth[k][1], 0.2, 'gain'));     // greedy gains lean when atoms overlap (Neurosonde refits them with NNLS)
  }
});

await test('Goertzel measures a tone\'s amplitude; the alarm is found where it is', () => {
  const a = rf.alarm();
  near(rf.goertzel(a, 1050, 48000, 48000, 50400), 0.4, 0.02);
  assert.ok(rf.goertzel(a, 1050, 48000, 0, 2400) < 0.02);
  assert.ok(rf.goertzel(a, 900, 48000, 48000, 50400) < 0.03);
});

await test('SAME: AFSK out and back in gives the header, and it parses', () => {
  const x = rf.afsk(rf.HEADER);
  near(x.length / 48000, (16 + rf.HEADER.length) * 8 / rf.SAME.baud, 1e-3);
  const bytes = rf.toBytes(rf.afskBits(x));
  assert.deepEqual(bytes.slice(0, 16), new Array(16).fill(0xAB));
  assert.equal(String.fromCharCode(...bytes.slice(16)), rf.HEADER);
  assert.deepEqual(rf.parseSame(rf.HEADER), { org: 'WXR', event: 'TOR', areas: ['011001', '011003'], purge: '0030', issued: '3341705', station: 'KLWX/NWS' });
  assert.equal(rf.parseSame('NNNN'), null);
  assert.deepEqual(rf.toBytes([1, 1, 0, 1, 0, 1, 0, 1]), [0xAB]);        // least significant bit first
});

await test('morse: keyed IQ reads back as its text', () => {
  assert.equal(rf.morse(rf.cwIQ('SOS TEST')), 'SOS TEST');
  assert.equal(rf.morse(rf.cwIQ()), rf.CW_TEXT);
  assert.deepEqual(rf.morseUnits('E T').map(u => u.join(':')), ['1:1', '0:7', '1:3', '0:7']);
});

await test('the pretend KiwiSDR: auth, AR, mod, then SND frames a client can unpack', () => {
  const s = new rf.KiwiServer('/42/SND');
  assert.equal(s.receive('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000').length, 0);   // ignored before auth
  assert.equal(s.streaming, false);
  const hello = s.receive('SET auth t=kiwi p=').map(b => String.fromCharCode(...b));
  assert.ok(hello.some(t => t === 'MSG sample_rate=12000.000'));
  s.receive('SET AR OK in=12000 out=48000');
  s.receive('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000');
  assert.ok(s.streaming);
  const f1 = rf.unpackSnd(s.next()), f2 = rf.unpackSnd(s.next());
  assert.equal(f1.tag, 'SND'); assert.equal(f1.flags, 0x0c); assert.equal(f2.flags, 0x08);
  assert.equal(f1.seq, 0); assert.equal(f2.seq, 1); assert.equal(f1.i.length, 256);
  near(f1.dbm, -73, 4);
  assert.equal(new rf.KiwiServer('/nope').receive('SET auth t=kiwi p=').map(b => String.fromCharCode(...b))[0], 'MSG badp=3');
});

await test('SND frames round-trip, and MSG values are url-decoded', () => {
  const s = rf.spin(700, 64 / 12000, 12000, 0.4, 0.1), u = rf.unpackSnd(rf.sndFrame(77, s, 0x0c, -80.3));
  assert.equal(u.seq, 77); near(u.dbm, -80.3, 0.051);
  for (let k = 0; k < 64; k++) { near(u.i[k], s.i[k], 1e-4); near(u.q[k], s.q[k], 1e-4); }
  assert.deepEqual(rf.parseMsg('MSG load_cfg=%7B%22x%22%3A1%7D badp=0'), { load_cfg: '{"x":1}', badp: '0' });
});

await test('the recorded internet answers like fetch, and map holds its range', async () => {
  const a = await (await rf.fakeFetch('https://api.open-meteo.com/v1/forecast?latitude=38.9&longitude=-77.04')).json();
  assert.equal(a.current.temperature_2m, 14.2);
  const b = await (await rf.fakeFetch('https://api.open-meteo.com/v1/forecast?latitude=52.37')).json();
  assert.equal(b.current.wind_speed_10m, 31.7);
  b.current.wind_speed_10m = 0;                         // a copy: the recording itself is untouched
  assert.equal(rf.WEATHER.amsterdam.current.wind_speed_10m, 31.7);
  const kp = await (await rf.fakeFetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')).json();
  assert.equal(kp[kp.length - 1][1], '4.67');
  assert.equal((await rf.fakeFetch('https://example.com')).status, 404);
  assert.equal(rf.map(12.5, -10, 35, 110, 880), 495); assert.equal(rf.map(-50, -10, 35, 110, 880), 110); assert.equal(rf.map(50, 0, 100, 1, 0), 0.5);
});

await test('the bench wrapper finds outer names and hands them back', async () => {
  assert.deepEqual(declared('function a() {}\nlet b = 1\n  let c = 2\nconst e = 3\nasync function f() {}\nlet print = 1'), ['a', 'b', 'e', 'f']);
  const AF = Object.getPrototypeOf(async function () {}).constructor;
  const fns = await new AF('rf', wrap('let mix = 3\nfunction twice(x) {\n  return x * 2\n}\nawait null\nfor (let k = 0; k < 3; k++) {\n  mix++\n}'))(rf);
  assert.equal(fns.mix, 6); assert.equal(fns.twice(4), 8);
  await assert.rejects(new AF(wrap('while (true) {\n}')), /never ended/);
});

console.log(`\n${n} radio tests passed`);
