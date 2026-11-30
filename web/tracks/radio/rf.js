// radio's pure helpers: no page, no sound card, just numbers. The bench, the checks and node
// (tests/radio.test.mjs) all use them. Everything here is a small, honest version of what
// Neurosonde's radio does in C++ (~/neural-instrument/Source/radio and Source/weather).
//
//   signals     an IQ signal is { i: Float32Array, q: Float32Array, rate } (+ center in kHz when it
//               came from the band). A sound is a Float32Array, often with a .rate on it.
//   the band    bandIQ(centerKHz, rate, seconds): a pretend 40 m band with four stations
//   receiving   mix, taps/lowpass, smooth, decimate, am, usb, lsb, fm, agc, squelch, blank, sUnits
//   seeing      dft bin, fft, rows (a waterfall), welch (a spectrum), strongest
//   matching    pursuit (matching pursuit, as Neurosonde's shortwave engine picks receivers)
//   decoding    goertzel, afsk, afskBits, toBytes, parseSame, morse
//   talking     KiwiServer (a pretend KiwiSDR), msgBytes, parseMsg, unpackSnd
//   live data   WEATHER, KP, SOLAR_XML (recorded answers), fakeFetch, map
export const TAU = Math.PI * 2;
const frac = x => x - Math.floor(x);

// ------------------------------------------------------------------ chance, but always the same

/** a seeded random number generator: the same seed gives the same numbers every time */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** noise for sample n (a hash, so any sample can be made on its own): about unit variance */
export function noiseAt(n, salt = 0) {
  let s = 0;
  for (let k = 0; k < 4; k++) {
    let h = Math.imul((n * 4 + k) ^ (salt * 0x9E3779B1), 0x85EBCA6B);
    h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16;
    s += (h >>> 0) / 4294967296;
  }
  return (s - 2) * Math.sqrt(3);
}

// ------------------------------------------------------------------ signals

export const blankIQ = (n, rate, center) => { const s = { i: new Float32Array(n), q: new Float32Array(n), rate }; if (center !== undefined) s.center = center; return s; };
export const isIQ = s => !!(s && s.i && s.q && s.i.length !== undefined);
const withRate = (x, rate) => { if (rate) x.rate = rate; return x; };

/** a complex tone: an arrow going round hz times a second (negative hz: the other way round) */
export function spin(hz, seconds = 0.1, rate = 48000, amp = 1, phase = 0) {
  const n = Math.round(seconds * rate), s = blankIQ(n, rate);
  for (let k = 0; k < n; k++) { const a = TAU * (hz * k / rate + phase); s.i[k] = amp * Math.cos(a); s.q[k] = amp * Math.sin(a); }
  return s;
}
export function addIQ(a, b) {
  const n = Math.min(a.i.length, b.i.length), s = blankIQ(n, a.rate, a.center);
  for (let k = 0; k < n; k++) { s.i[k] = a.i[k] + b.i[k]; s.q[k] = a.q[k] + b.q[k]; }
  return s;
}

// ------------------------------------------------------------------ the band: four pretend stations

const AM_NOTES = [523.25, 659.26, 783.99, 659.26];     // C E G E, a quarter second each
const USB_NOTES = [600, 900, 750, 1200];               // a "voice": four tones, 0.3 s each
export const CW_TEXT = 'CQ CQ DE WW';
export const STATIONS = [
  { kHz: 7085, mode: 'cw', name: 'a ham calling CQ in morse', amp: 0.35, bw: 200 },
  { kHz: 7094, mode: 'usb', name: 'a voice on upper sideband', amp: 0.3, bw: 1400 },
  { kHz: 7110, mode: 'am', name: 'a broadcast in AM', amp: 0.4, bw: 900 },
  { kHz: 7121, mode: 'fm', name: 'a narrow FM link', amp: 0.3, bw: 2450 },
];
export const CENTER = 7100;

/** where a looping melody's phase is (in turns) at time t, and which note is playing */
export function melody(notes, dur, t) {
  const L = notes.length * dur;
  let per = 0; for (const f of notes) per += f * dur;
  const k = Math.floor(t / L), r = t - k * L, j = Math.min(notes.length - 1, Math.floor(r / dur));
  let p = frac(k * per);
  for (let x = 0; x < j; x++) p += notes[x] * dur;
  p += notes[j] * (r - j * dur);
  return { turns: frac(p), hz: notes[j], note: j };
}

const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--',
  N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };
export { MORSE };
/** morse as on/off units: a dot is 1 on, a dash 3 on, 1 off between parts, 3 between letters, 7 between words */
export function morseUnits(text) {
  const out = [];
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  words.forEach((w, wi) => {
    [...w].forEach((ch, ci) => {
      const code = MORSE[ch] || '';
      [...code].forEach((m, mi) => { out.push([1, m === '.' ? 1 : 3]); if (mi < code.length - 1) out.push([0, 1]); });
      if (ci < w.length - 1) out.push([0, 3]);
    });
    out.push([0, 7]);
  });
  return out;
}
const CW_KEY = (() => { const u = morseUnits(CW_TEXT); let total = 0; const edges = []; for (const [on, n] of u) { edges.push([total, total + n, on]); total += n; } return { edges, total }; })();
/** the key (0..1) of a morse schedule at time t, with 5 ms soft edges so it doesn't click */
export function keyAt(sched, unit, t) {
  const u = (t / unit) % sched.total;
  for (const [a, b, on] of sched.edges) if (u >= a && u < b) {
    if (!on) return 0;
    const ramp = 0.005 / unit, x = Math.min(u - a, b - u) / ramp;
    return Math.min(1, x);
  }
  return 0;
}
export function cwSchedule(text) { const u = morseUnits(text); let total = 0; const edges = []; for (const [on, n] of u) { edges.push([total, total + n, on]); total += n; } return { edges, total }; }

/** one station's complex sample at time t, `off` Hz from where we listen */
function stationAt(st, off, t) {
  let a = st.amp, turns = off * t;
  if (st.mode === 'am') a *= 1 + 0.6 * Math.sin(TAU * melody(AM_NOTES, 0.25, t).turns), turns += 0.1;
  else if (st.mode === 'usb') turns += melody(USB_NOTES, 0.3, t).turns;
  else if (st.mode === 'fm') turns += 2000 * (1 - Math.cos(TAU * 440 * t)) / (TAU * 440);
  else if (st.mode === 'cw') a *= keyAt(CW_KEY, 0.06, t);
  return [a * Math.cos(TAU * turns), a * Math.sin(TAU * turns)];
}

/**
 * The band as a receiver tuned to centerKHz would hand it over: IQ at `rate`, starting at sample
 * `start`. Stations that don't fit inside ±rate/2 are left out (a real receiver filters them away
 * before it samples). noise: the level of the hiss.
 */
export function bandIQ(centerKHz = CENTER, rate = 48000, seconds = 1, start = 0, noise = 0.02) {
  const n = Math.round(seconds * rate), s = blankIQ(n, rate, centerKHz);
  const live = STATIONS.map(st => ({ st, off: (st.kHz - centerKHz) * 1000 })).filter(({ st, off }) => Math.abs(off) + st.bw < rate / 2 * 0.98);
  for (let k = 0; k < n; k++) {
    const t = (start + k) / rate;
    let I = noise * noiseAt(start + k, 1), Q = noise * noiseAt(start + k, 2);
    for (const { st, off } of live) { const [a, b] = stationAt(st, off, t); I += a; Q += b; }
    s.i[k] = I; s.q[k] = Q;
  }
  return s;
}
export const stationNear = (kHz, tol = 1.5) => STATIONS.find(s => Math.abs(s.kHz - kHz) <= tol) || null;

// ------------------------------------------------------------------ test signals the checks use

/** an AM station at 0 Hz (rate 12000), its carrier a little off and turning; returns { sig, msg } */
export function testAM(rate = 12000, seconds = 0.5, msgHz = 400, drift = 3) {
  const n = Math.round(rate * seconds), sig = blankIQ(n, rate), msg = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / rate, m = Math.sin(TAU * msgHz * t) * 0.7 + 0.3 * Math.sin(TAU * msgHz * 1.5 * t);
    const a = 0.5 * (1 + 0.6 * m), th = TAU * (drift * t + 0.37);
    sig.i[k] = a * Math.cos(th) + 0.003 * noiseAt(k, 7); sig.q[k] = a * Math.sin(th) + 0.003 * noiseAt(k, 8); msg[k] = m;
  }
  return { sig, msg };
}
/** upper sideband tones (heard) plus lower sideband tones (a neighbour you must not hear) */
export function testSSB(rate = 12000, seconds = 0.5, upper = [700], lower = [1300]) {
  const n = Math.round(rate * seconds), sig = blankIQ(n, rate);
  for (let k = 0; k < n; k++) {
    const t = k / rate;
    for (const f of upper) { sig.i[k] += 0.3 * Math.cos(TAU * f * t); sig.q[k] += 0.3 * Math.sin(TAU * f * t); }
    for (const f of lower) { sig.i[k] += 0.3 * Math.cos(TAU * f * t); sig.q[k] -= 0.3 * Math.sin(TAU * f * t); }
  }
  return { sig };
}
/** FM: the arrow turns faster and slower with the message */
export function testFM(rate = 12000, seconds = 0.5, msgHz = 300, dev = 2500) {
  const n = Math.round(rate * seconds), sig = blankIQ(n, rate), msg = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / rate, turns = dev * Math.sin(TAU * msgHz * t) / (TAU * msgHz) + 0.2;
    sig.i[k] = 0.4 * Math.cos(TAU * turns); sig.q[k] = 0.4 * Math.sin(TAU * turns);
    msg[k] = Math.cos(TAU * msgHz * t);          // the turning speed is the derivative of the phase
  }
  return { sig, msg };
}
/** an AM station with impulse clicks (lightning, a car's ignition) */
export function testClicks(rate = 12000, seconds = 0.5) {
  const { sig, msg } = testAM(rate, seconds, 350, 0);
  const hits = [];
  for (let k = 300; k < sig.i.length; k += 577) { sig.i[k] += 12; sig.q[k] -= 9; hits.push(k); }
  return { sig, msg, hits };
}
/** demodulated audio that fades away (QSB): starts loud, ends at a twentieth */
export function fading(rate = 12000, seconds = 2) {
  const n = Math.round(rate * seconds), x = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / rate, g = Math.exp(Math.log(0.05) * t / seconds);
    x[k] = g * 0.8 * Math.sin(TAU * melody(AM_NOTES, 0.25, t).turns);
  }
  return withRate(x, rate);
}
/** hiss, then a station, then hiss again: for the squelch */
export function squelchy(rate = 12000) {
  const n = rate, x = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const t = k / rate;
    x[k] = t >= 0.3 && t < 0.7 ? 0.45 * Math.sin(TAU * 600 * t) : 0.003 * noiseAt(k, 11);
  }
  return withRate(x, rate);
}
/** NOAA weather radio: hiss, and the 1050 Hz warning alarm from `on` to `off` seconds */
export function alarm(rate = 48000, seconds = 3, on = 1, off = 2) {
  const n = Math.round(rate * seconds), x = new Float32Array(n);
  for (let k = 0; k < n; k++) { const t = k / rate; x[k] = 0.05 * noiseAt(k, 5) + (t >= on && t < off ? 0.4 * Math.sin(TAU * 1050 * t) : 0); }
  return withRate(x, rate);
}
/** a CW station at 0 Hz as IQ (rate 12000), keyed with `text` */
export function cwIQ(text = CW_TEXT, rate = 12000, unit = 0.06, noise = 0.01) {
  const sched = cwSchedule(text), seconds = sched.total * unit + 0.1;
  const n = Math.round(rate * seconds), s = blankIQ(n, rate);
  for (let k = 0; k < n; k++) {
    const t = k / rate, a = t < sched.total * unit ? 0.4 * keyAt(sched, unit, t) : 0;
    s.i[k] = a * Math.cos(TAU * (5 * t + 0.2)) + noise * noiseAt(k, 3); s.q[k] = a * Math.sin(TAU * (5 * t + 0.2)) + noise * noiseAt(k, 4);
  }
  return s;
}

// ------------------------------------------------------------------ receiving

/** multiply by an NCO's arrow turning at -hz: everything moves down by hz (what was at hz is now at 0) */
export function mix(s, hz) {
  const n = s.i.length, out = blankIQ(n, s.rate, s.center !== undefined ? s.center + hz / 1000 : undefined);
  let ph = 0;
  const step = hz / s.rate;
  for (let k = 0; k < n; k++) {
    const c = Math.cos(TAU * ph), sn = -Math.sin(TAU * ph);
    out.i[k] = s.i[k] * c - s.q[k] * sn;
    out.q[k] = s.i[k] * sn + s.q[k] * c;
    ph += step; ph -= Math.floor(ph);
  }
  return out;
}
/** a windowed-sinc lowpass: n taps that let through below `cut` Hz (Blackman window, unity at 0 Hz) */
export function taps(cut, rate, n = 101) {
  const h = new Float64Array(n), m = (n - 1) / 2, fc = cut / rate;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const x = k - m, s = x === 0 ? 2 * fc : Math.sin(TAU * fc * x) / (Math.PI * x);
    const w = 0.42 - 0.5 * Math.cos(TAU * k / (n - 1)) + 0.08 * Math.cos(2 * TAU * k / (n - 1));
    h[k] = s * w; sum += h[k];
  }
  for (let k = 0; k < n; k++) h[k] /= sum;
  return h;
}
/** filter x with taps h, centred (so the output lines up with the input) */
export function convolve(x, h) {
  const n = x.length, m = h.length, half = (m - 1) >> 1, out = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let acc = 0;
    const lo = Math.max(0, k + half - (n - 1)), hi = Math.min(m - 1, k + half);
    for (let j = lo; j <= hi; j++) acc += h[j] * x[k + half - j];
    out[k] = acc;
  }
  return out;
}
export function lowpass(s, hz, n = 101) {
  if (isIQ(s)) { const h = taps(hz, s.rate, n), o = blankIQ(0, s.rate, s.center); o.i = convolve(s.i, h); o.q = convolve(s.q, h); return o; }
  const rate = s.rate || 12000;
  return withRate(convolve(s, taps(hz, rate, n)), rate);
}
/** a moving average of k samples (a running sum: add the new one, take away the one k ago) */
export function smooth(s, k) {
  const one = x => { const out = new Float32Array(x.length); let acc = 0; for (let n = 0; n < x.length; n++) { acc += x[n]; if (n >= k) acc -= x[n - k]; out[n] = acc / k; } return out; };
  if (isIQ(s)) { const o = blankIQ(0, s.rate, s.center); o.i = one(s.i); o.q = one(s.q); return o; }
  return withRate(one(s), s.rate);
}
export function decimate(s, m) {
  const one = x => { const out = new Float32Array(Math.ceil(x.length / m)); for (let n = 0; n < out.length; n++) out[n] = x[n * m]; return out; };
  if (isIQ(s)) { const o = blankIQ(0, s.rate / m, s.center); o.i = one(s.i); o.q = one(s.q); return o; }
  return withRate(one(s), s.rate ? s.rate / m : undefined);
}
const meanOut = x => { let m = 0; for (const v of x) m += v; m /= x.length || 1; for (let k = 0; k < x.length; k++) x[k] -= m; return x; };
/** AM: the length of the arrow, minus its average (the carrier) */
export function am(s) {
  const x = new Float32Array(s.i.length);
  for (let k = 0; k < x.length; k++) x[k] = Math.hypot(s.i[k], s.q[k]);
  return withRate(meanOut(x), s.rate);
}
/** FM: how far the arrow turned since the last sample (3 kHz of turning = 1.0) */
export function fm(s) {
  const x = new Float32Array(s.i.length), g = s.rate / (TAU * 3000);
  for (let k = 1; k < x.length; k++) {
    const re = s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1], im = s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1];
    x[k] = Math.atan2(im, re) * g;
  }
  return withRate(x, s.rate);
}
/** a sideband: slide the wanted half (0..3 kHz, or -3..0) to the middle, lowpass, slide back, keep I */
function sideband(s, sign, width = 3000) {
  const c = sign * width / 2;
  const back = mix(lowpass(mix(s, c), width / 2), -c);
  return withRate(Float32Array.from(back.i), s.rate);
}
export const usb = s => sideband(s, 1);
export const lsb = s => sideband(s, -1);

/** AGC: follow the loudness (attack at once, hold, then let go slowly) and divide it out */
export function agc(x, rate = x.rate || 12000, target = 0.3, hold = 0.1, release = 0.25) {
  const out = new Float32Array(x.length), dec = Math.exp(-1 / (release * rate)), hs = Math.round(hold * rate);
  let env = 1e-4, left = 0;
  for (let k = 0; k < x.length; k++) {
    const a = Math.abs(x[k]);
    if (a >= env) { env = a; left = hs; } else if (left > 0) left--; else env *= dec;
    out[k] = x[k] * Math.min(100, target / Math.max(env, 1e-4));
  }
  return withRate(out, rate);
}
export const db = amp => 20 * Math.log10(Math.max(amp, 1e-12));
export function rms(x, a = 0, b = x.length) { let s = 0; a = Math.max(0, Math.floor(a)); b = Math.min(x.length, Math.floor(b)); for (let k = a; k < b; k++) s += x[k] * x[k]; return b > a ? Math.sqrt(s / (b - a)) : 0; }
/** squelch: in 10 ms blocks, silence any block quieter than `threshold` dB */
export function squelch(x, rate = x.rate || 12000, threshold = -30) {
  const out = new Float32Array(x.length), block = Math.round(rate / 100);
  for (let a = 0; a < x.length; a += block) {
    const b = Math.min(x.length, a + block);
    if (db(rms(x, a, b)) >= threshold) for (let k = a; k < b; k++) out[k] = x[k];
  }
  return withRate(out, rate);
}
/** S-units, as Neurosonde's s-meter: S9 is -73 dBm, 6 dB a unit; above S9 "S9+NN" */
export function sUnits(dbm) {
  if (dbm > -73 + 0.5) return 'S9+' + Math.round(dbm + 73);
  return 'S' + Math.max(0, Math.min(9, Math.floor(9 + (dbm + 73) / 6 + 0.5)));
}
/** noise blanker: a sample far louder than the running average is a click: blank it */
export function blank(s, times = 8) {
  const o = blankIQ(s.i.length, s.rate, s.center);
  let avg = Math.hypot(s.i[0], s.q[0]) || 1e-3;
  for (let k = 0; k < s.i.length; k++) {
    const m = Math.hypot(s.i[k], s.q[k]);
    if (m > avg * times) continue;
    avg += 0.01 * (m - avg);
    o.i[k] = s.i[k]; o.q[k] = s.q[k];
  }
  return o;
}

// ------------------------------------------------------------------ seeing: spectra and the waterfall

/** one DFT bin, the slow honest way: mix bin k down to 0 Hz and average. Gives back the arrow's length */
export function bin(s, k) {
  const N = s.i.length;
  let re = 0, im = 0;
  for (let n = 0; n < N; n++) {
    const a = -TAU * k * n / N, c = Math.cos(a), d = Math.sin(a);
    re += s.i[n] * c - s.q[n] * d; im += s.i[n] * d + s.q[n] * c;
  }
  return Math.hypot(re, im) / N;
}
/** radix-2 FFT, in place on re and im (lengths a power of two); gives them back */
export function fft(re, im) {
  const n = re.length;
  if (n & (n - 1)) throw new Error('fft wants a power-of-two length (64, 128, 256, 512, 1024...), not ' + n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -TAU / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const xr = re[i + k + len / 2], xi = im[i + k + len / 2];
        const vr = xr * cr - xi * ci, vi = xr * ci + xi * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  return { re, im };
}
export const hann = (k, n) => 0.5 - 0.5 * Math.cos(TAU * k / n);
/** a waterfall: rows of n-bin spectra in dB, lowest frequency (-rate/2) on the left */
export function rows(s, n = 256) {
  const out = [], frames = Math.floor(s.i.length / n);
  for (let f = 0; f < frames; f++) {
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let k = 0; k < n; k++) { const w = hann(k, n); re[k] = s.i[f * n + k] * w; im[k] = s.q[f * n + k] * w; }
    fft(re, im);
    const row = new Float32Array(n);
    for (let k = 0; k < n; k++) row[(k + n / 2) % n] = 10 * Math.log10((re[k] * re[k] + im[k] * im[k]) / (n * n) + 1e-20);
    out.push(row);
  }
  return out;
}
export const binHz = (k, n, rate) => (k - n / 2) * rate / n;
/** an averaged spectrum (Welch): IQ gives -rate/2..rate/2, a real sound 0..rate/2 */
export function welch(x, n = 1024) {
  const iq = isIQ(x), len = iq ? x.i.length : x.length;
  n = Math.min(n, 1 << Math.floor(Math.log2(Math.max(16, len))));
  const acc = new Float64Array(n);
  let frames = 0;
  const hop = n / 2;
  for (let a = 0; a + n <= len && frames < 64; a += hop * Math.max(1, Math.floor((len - n) / hop / 64))) {
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let k = 0; k < n; k++) { const w = hann(k, n); re[k] = (iq ? x.i[a + k] : x[a + k]) * w; im[k] = iq ? x.q[a + k] * w : 0; }
    fft(re, im);
    for (let k = 0; k < n; k++) acc[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  const rate = x.rate || 12000;
  const dbs = new Float32Array(iq ? n : n / 2), hz = new Float32Array(dbs.length);
  for (let k = 0; k < dbs.length; k++) {
    const src = iq ? (k + n / 2) % n : k;
    dbs[k] = 10 * Math.log10(acc[src] / Math.max(1, frames) / (n * n / 4) + 1e-20);
    hz[k] = iq ? binHz(k, n, rate) : k * rate / n;
  }
  return { db: dbs, hz, iq, rate, n };
}
/** the frequency of the loudest bin of a spectrum */
export function strongest(spec) { let b = 0; for (let k = 1; k < spec.db.length; k++) if (spec.db[k] > spec.db[b]) b = k; return spec.hz[b]; }

// ------------------------------------------------------------------ matching pursuit

const dot = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; };
/**
 * Matching pursuit: k times, pick the atom that points most the way the residual (what's still
 * missing) points, take as much of it as fits, and subtract. Neurosonde's shortwave engine does
 * this with receivers: voice 1 matches the target, voices 2-4 match what's left.
 */
export function pursuit(target, atoms, k = 3) {
  let res = Float64Array.from(target);
  const picks = [];
  for (let t = 0; t < k; t++) {
    let best = -1, score = -Infinity;
    atoms.forEach((a, j) => { if (picks.some(p => p.index === j)) return; const s = dot(res, a) / Math.sqrt(dot(a, a) || 1); if (s > score) { score = s; best = j; } });
    if (best < 0) break;
    const a = atoms[best], g = Math.max(0, dot(res, a) / (dot(a, a) || 1));
    picks.push({ index: best, gain: g });
    res = res.map((v, x) => Math.max(0, v - g * a[x]));
  }
  return { picks, residual: res };
}
/** little station spectra (atoms) and a target made of three of them, for the checks */
export function pursuitData(seed = 4) {
  const r = rng(seed), K = 48, atoms = [];
  const bump = (c, w, h = 1) => Array.from({ length: K }, (_, x) => h * Math.exp(-0.5 * ((x - c) / w) ** 2));
  const centers = [5, 11, 17, 23, 29, 35, 41, 45];
  for (let j = 0; j < 8; j++) {
    const a = bump(centers[j], 1.2 + r() * 1.5);
    if (j % 3 === 0) { const b = bump(centers[j] + 3, 1, 0.4); for (let x = 0; x < K; x++) a[x] += b[x]; }
    atoms.push(a);
  }
  const order = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let j = 7; j > 0; j--) { const x = Math.floor(r() * (j + 1)); [order[j], order[x]] = [order[x], order[j]]; }
  const mix3 = [[order[0], 1.0], [order[1], 0.6], [order[2], 0.3]];
  const target = new Array(K).fill(0).map(() => 0.01 * r());
  for (const [j, g] of mix3) for (let x = 0; x < K; x++) target[x] += g * atoms[j][x];
  return { atoms, target, truth: mix3 };
}

// ------------------------------------------------------------------ decoding: Goertzel, AFSK, SAME

/** Goertzel: how strong one frequency is in x[from..to) (a sine of amplitude A gives about A) */
export function goertzel(x, hz, rate, from = 0, to = x.length) {
  from = Math.max(0, Math.floor(from)); to = Math.min(x.length, Math.floor(to));
  const N = Math.max(1, to - from), c = 2 * Math.cos(TAU * hz / rate);
  let s1 = 0, s2 = 0;
  for (let k = from; k < to; k++) { const s0 = x[k] + c * s1 - s2; s2 = s1; s1 = s0; }
  return 2 * Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / N;
}
export const SAME = { baud: 520 + 5 / 6, mark: 2083 + 1 / 3, space: 1562.5, alarm: 1050 };
export const HEADER = 'ZCZC-WXR-TOR-011001-011003+0030-3341705-KLWX/NWS-';
/** text (or bytes) as SAME sends it: 16 bytes of 0xAB, then the bytes, each LSB first, 1 = mark */
export function afsk(text, rate = 48000, preamble = 16, amp = 0.5) {
  const bytes = [...new Array(preamble).fill(0xAB), ...(typeof text === 'string' ? [...text].map(c => c.charCodeAt(0)) : text)];
  const nb = bytes.length * 8, n = Math.ceil(nb * rate / SAME.baud), x = new Float32Array(n);
  let ph = 0;
  for (let k = 0; k < n; k++) {
    const b = Math.min(nb - 1, Math.floor(k * SAME.baud / rate));
    const bit = (bytes[b >> 3] >> (b & 7)) & 1;
    ph += (bit ? SAME.mark : SAME.space) / rate; ph -= Math.floor(ph);
    x[k] = amp * Math.sin(TAU * ph);
  }
  return withRate(x, rate);
}
/** one bit per 1/520.83 s: is mark or space stronger in that slice? */
export function afskBits(x, rate = x.rate || 48000) {
  const per = rate / SAME.baud, nb = Math.floor(x.length / per), out = [];
  for (let b = 0; b < nb; b++) {
    const a = Math.floor(b * per), e = Math.floor((b + 1) * per);
    out.push(goertzel(x, SAME.mark, rate, a, e) > goertzel(x, SAME.space, rate, a, e) ? 1 : 0);
  }
  return out;
}
/** bits -> bytes, eight at a time, least significant bit first */
export function toBytes(bits) {
  const out = [];
  for (let k = 0; k + 8 <= bits.length; k += 8) { let v = 0; for (let b = 0; b < 8; b++) v |= bits[k + b] << b; out.push(v); }
  return out;
}
/** ZCZC-ORG-EEE-PSSCCC-PSSCCC+TTTT-JJJHHMM-LLLLLLLL- -> its parts (null if it isn't one) */
export function parseSame(text) {
  const m = /^ZCZC-([A-Z]{3})-([A-Z]{3})-((?:\d{6}-?)+)\+(\d{4})-(\d{7})-([^-]{1,8})-/.exec(String(text || ''));
  if (!m) return null;
  return { org: m[1], event: m[2], areas: m[3].split('-').filter(Boolean), purge: m[4], issued: m[5], station: m[6] };
}
/** morse from a CW station: key on/off runs -> dots, dashes, gaps -> text */
export function morse(s, threshold = 0.5) {
  const env = smooth(Float32Array.from(s.i, (v, k) => Math.hypot(v, s.q[k])), Math.round(s.rate * 0.004));
  let mx = 0; for (const v of env) mx = Math.max(mx, v);
  const runs = [];
  let on = env[0] > mx * threshold, len = 0;
  for (const v of env) { const o = v > mx * threshold; if (o === on) len++; else { runs.push([on, len]); on = o; len = 1; } }
  runs.push([on, len]);
  const ons = runs.filter(r => r[0]).map(r => r[1]);
  const unit = Math.min(...ons);
  const table = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
  let out = '', cur = '';
  for (const [o, n] of runs) {
    const u = n / unit;
    if (o) cur += u < 2 ? '.' : '-';
    else if (u >= 2) { if (cur) out += table[cur] || '?'; cur = ''; if (u >= 5) out += ' '; }
  }
  if (cur) out += table[cur] || '?';
  return out.trim();
}

// ------------------------------------------------------------------ talking: a pretend KiwiSDR

const enc = s => { const b = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) b[k] = s.charCodeAt(k) & 255; return b; };
/** a Kiwi text message: the bytes "MSG " then key=value pairs */
export const msgBytes = text => enc(text);
/** "MSG a=1 b=two" -> { a: '1', b: 'two' } */
export function parseMsg(text) {
  const out = {};
  for (const kv of String(text).replace(/^MSG\s+/, '').split(' ')) {
    if (!kv) continue;
    const eq = kv.indexOf('=');
    out[eq < 0 ? kv : kv.slice(0, eq)] = eq < 0 ? '' : decodeURIComponent(kv.slice(eq + 1));
  }
  return out;
}
/**
 * an SND frame, laid out as a KiwiSDR sends IQ (Kiwi.h handleSnd):
 *   0..2 "SND"   3 flags (0x08 IQ, 0x04 first frame at a new frequency)   4..7 sequence (little-endian)
 *   8..9 s-meter (big-endian: dBm = value / 10 - 127)   10..19 GPS time (zeros here)
 *   20.. IQ pairs, 16-bit signed, big-endian: I, Q, I, Q...
 */
export function sndFrame(seq, s, flags = 0x08, dbm = -73) {
  const n = s.i.length, b = new Uint8Array(20 + n * 4), v = new DataView(b.buffer);
  b.set(enc('SND')); b[3] = flags;
  v.setUint32(4, seq >>> 0, true);
  v.setUint16(8, Math.max(0, Math.min(65535, Math.round((dbm + 127) * 10))), false);
  const q16 = x => Math.max(-32768, Math.min(32767, Math.round(x * 16384)));
  for (let k = 0; k < n; k++) { v.setInt16(20 + k * 4, q16(s.i[k]), false); v.setInt16(22 + k * 4, q16(s.q[k]), false); }
  return b;
}
export function unpackSnd(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = (b.length - 20) >> 2, i = new Float32Array(n), q = new Float32Array(n);
  for (let k = 0; k < n; k++) { i[k] = v.getInt16(20 + k * 4, false) / 16384; q[k] = v.getInt16(22 + k * 4, false) / 16384; }
  return { tag: String.fromCharCode(b[0], b[1], b[2]), flags: b[3], seq: v.getUint32(4, true), dbm: v.getUint16(8, false) / 10 - 127, i, q };
}
/** The server's side of a KiwiSDR audio socket (/<timestamp>/SND): what it answers, what it streams */
export class KiwiServer {
  constructor(path = '/0/SND', { rate = 12000, frame = 256 } = {}) {
    this.path = path; this.rate = rate; this.frame = frame; this.log = [];
    this.authed = false; this.ar = false; this.freq = null; this.mode = null; this.seq = 0; this.sample = 0; this.retuned = false; this.frames = 0;
    this.ok = /^\/\d+\/SND$/.test(path);
  }
  receive(text) {
    text = String(text); this.log.push(text);
    if (!this.ok) return [msgBytes('MSG badp=3')];
    const m = /^SET\s+(.*)$/.exec(text);
    if (!m) return [];
    const kv = parseMsg(m[1]);
    if ('auth' in kv) {
      this.authed = true;
      return ['MSG version_maj=1 version_min=902', 'MSG badp=0', 'MSG bandwidth=30000000', 'MSG sample_rate=12000.000', 'MSG audio_rate=12000',
        'MSG load_cfg=%7B%22inactivity_timeout_mins%22%3A30%7D'].map(msgBytes);
    }
    if (!this.authed) return [];
    if (text.startsWith('SET AR OK')) { this.ar = true; return []; }
    if ('mod' in kv && 'freq' in kv) {
      const f = parseFloat(kv.freq);
      if (Number.isFinite(f) && f >= 0 && f <= 30000) { if (f !== this.freq) this.retuned = true; this.freq = f; this.mode = kv.mod; }
      return [];
    }
    return [];
  }
  get streaming() { return this.authed && this.ar && this.freq !== null; }
  next() {
    const s = bandIQ(this.freq, this.rate, this.frame / this.rate, this.sample);
    this.sample += this.frame;
    const p = rms(s.i) ** 2 + rms(s.q) ** 2;
    const dbm = -73 + 10 * Math.log10(Math.max(p, 1e-12) / 0.16);
    const f = sndFrame(this.seq++, s, 0x08 | (this.retuned ? 0x04 : 0), dbm);
    this.retuned = false; this.frames++;
    return f;
  }
}

// ------------------------------------------------------------------ live data: recorded answers

export const WEATHER = {
  amsterdam: { latitude: 52.366, longitude: 4.901, elevation: 13, timezone: 'Europe/Amsterdam',
    current_units: { time: 'iso8601', temperature_2m: '°C', relative_humidity_2m: '%', wind_speed_10m: 'km/h', wind_direction_10m: '°', surface_pressure: 'hPa', cloud_cover: '%', precipitation: 'mm' },
    current: { time: '2026-11-29T14:00', interval: 900, temperature_2m: 6.8, relative_humidity_2m: 88, wind_speed_10m: 31.7, wind_direction_10m: 236, surface_pressure: 1003.1, cloud_cover: 96, precipitation: 0.4 } },
  washington: { latitude: 38.895, longitude: -77.036, elevation: 18, timezone: 'America/New_York',
    current_units: { time: 'iso8601', temperature_2m: '°C', relative_humidity_2m: '%', wind_speed_10m: 'km/h', wind_direction_10m: '°', surface_pressure: 'hPa', cloud_cover: '%', precipitation: 'mm' },
    current: { time: '2026-11-29T08:00', interval: 900, temperature_2m: 14.2, relative_humidity_2m: 47, wind_speed_10m: 8.3, wind_direction_10m: 182, surface_pressure: 1021.6, cloud_cover: 12, precipitation: 0 } },
};
export const KP = [['time_tag', 'Kp', 'a_running', 'station_count'],
  ['2026-11-28 09:00:00.000', '1.67', '6', '8'], ['2026-11-28 12:00:00.000', '2.00', '7', '8'], ['2026-11-28 15:00:00.000', '2.33', '9', '8'],
  ['2026-11-28 18:00:00.000', '3.00', '15', '8'], ['2026-11-28 21:00:00.000', '3.67', '22', '8'], ['2026-11-29 00:00:00.000', '4.33', '32', '8'],
  ['2026-11-29 03:00:00.000', '5.00', '48', '8'], ['2026-11-29 06:00:00.000', '4.67', '39', '8']];
export const SOLAR_XML = `<?xml version="1.0" encoding="ISO-8859-1"?>
<solar><solardata><source url="http://www.hamqsl.com/solar.html">N0NBH</source><updated>29 Nov 2026 0600 GMT</updated>
<solarflux>148</solarflux><aindex>39</aindex><kindex>5</kindex><kindexnt>No Report</kindexnt><xray>C2.1</xray><sunspots>121</sunspots>
<solarwind>612.4</solarwind><magneticfield>-7.9</magneticfield><aurora>8</aurora><geomagfield>MINOR STORM</geomagfield><signalnoise>S6-S9</signalnoise>
<calculatedconditions><band name="80m-40m" time="day">Poor</band><band name="30m-20m" time="day">Fair</band><band name="17m-15m" time="day">Good</band>
<band name="12m-10m" time="day">Fair</band><band name="80m-40m" time="night">Fair</band><band name="30m-20m" time="night">Poor</band></calculatedconditions></solardata></solar>`;
/** a pretend fetch: answers from the recordings above, a little later, like the internet would */
export function fakeFetch(url) {
  url = String(url);
  const answer = (status, body, type = 'application/json') => ({ ok: status === 200, status, url, headers: { get: k => (/content-type/i.test(k) ? type : null) },
    json: async () => { if (typeof body !== 'string') return JSON.parse(JSON.stringify(body)); return JSON.parse(body); },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  if (/open-meteo\.com/.test(url)) {
    const lat = parseFloat((/latitude=(-?[\d.]+)/.exec(url) || [])[1]);
    return answer(200, Math.abs(lat - 38.9) < 5 ? WEATHER.washington : WEATHER.amsterdam);
  }
  if (/planetary-k-index/.test(url)) return answer(200, KP);
  if (/hamqsl\.com/.test(url)) return answer(200, SOLAR_XML, 'text/xml');
  return answer(404, { error: 'not found (the recorded internet only knows open-meteo.com, NOAA SWPC\'s k-index and hamqsl.com)' });
}
/** x from a..b onto lo..hi, held inside lo..hi */
export function map(x, a, b, lo, hi) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return lo + t * (hi - lo); }

// ------------------------------------------------------------------ checking helpers

/** how alike two sounds are (-1..1), ignoring loudness and any steady offset; skip the first `skip` samples */
export function corr(a, b, skip = 0) {
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0, c = 0;
  for (let k = skip; k < n; k++) { ma += a[k]; mb += b[k]; }
  ma /= Math.max(1, n - skip); mb /= Math.max(1, n - skip);
  let sa = 0, sb = 0;
  for (let k = skip; k < n; k++) { const x = a[k] - ma, y = b[k] - mb; c += x * y; sa += x * x; sb += y * y; }
  return sa > 0 && sb > 0 ? c / Math.sqrt(sa * sb) : 0;
}
export const wavelength = mhz => 299792458 / (mhz * 1e6);
