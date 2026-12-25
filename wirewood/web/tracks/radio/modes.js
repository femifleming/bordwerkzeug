// radio, going deep (part 1): filters to a bandwidth, decimating in stages, a CIC, and two digital
// modes from the air to text: RTTY (bits by frequency) and PSK31 (bits by phase). No page, no sound
// card: the bench merges these into `rf`, the checks call them, and node tests them
// (tests/radio-deep.test.mjs). Every signal is made here from a seed; nothing comes from the network.
//
//   filters     WINDOWS, fir, gainDb, filter, level, crowd, adc, fast, cic
//   seeing      hz (how fast the arrow turns), at (a value between two samples), eyeData
//   RTTY        LTRS, FIGS, baudotEncode, baudotDecode, rtty, rttySoft, rttyCodes, rttyDecode
//   PSK31       VARICODE, varicodeEncode, varicodeDecode, shape, psk31, pskFront, square, carrierOffset, costas, clock,
//               dbits, psk31Decode
//   noise       gauss, erfc, berTheory
import * as rf from './rf.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ filters, designed to a bandwidth

/** windows: k runs 0..m (m = taps - 1). The numbers are the classic ones (Hamming 1977, Blackman 1958) */
export const WINDOWS = {
  rect: () => 1,
  hann: (k, m) => 0.5 - 0.5 * Math.cos(TAU * k / m),
  hamming: (k, m) => 0.54 - 0.46 * Math.cos(TAU * k / m),
  blackman: (k, m) => 0.42 - 0.5 * Math.cos(TAU * k / m) + 0.08 * Math.cos(2 * TAU * k / m),
};
/** a windowed-sinc lowpass: n taps, half strength (-6 dB) at `cut` Hz, exactly 1 at 0 Hz */
export function fir(cut, rate, n = 101, window = 'blackman') {
  n = Math.max(3, Math.round(n));
  const w = WINDOWS[window];
  if (!w) throw new Error(`there's no window "${window}": try ${Object.keys(WINDOWS).join(', ')}`);
  const h = new Float64Array(n), mid = (n - 1) / 2, fc = cut / rate;
  let sum = 0;
  for (let k = 0; k < n; k++) {
    const x = k - mid;
    h[k] = (Math.abs(x) < 1e-9 ? 2 * fc : Math.sin(TAU * fc * x) / (Math.PI * x)) * w(k, n - 1);
    sum += h[k];
  }
  for (let k = 0; k < n; k++) h[k] /= sum;
  return h;
}
/** how much of frequency hz a set of taps lets through, in dB (0 = all of it): one DFT bin of the taps */
export function gainDb(h, hz, rate) {
  let re = 0, im = 0;
  for (let k = 0; k < h.length; k++) { const a = -TAU * hz * k / rate; re += h[k] * Math.cos(a); im += h[k] * Math.sin(a); }
  return 20 * Math.log10(Math.hypot(re, im) + 1e-15);
}
/** the loudest leak of taps h anywhere from `from` Hz up to rate/2, in dB */
export function worst(h, from, rate, step = 0) {
  step = step || rate / (h.length * 16);
  let top = -Infinity;
  for (let f = from; f <= rate / 2; f += step) top = Math.max(top, gainDb(h, f, rate));
  return top;
}
/** filter a sound or an IQ signal with taps h (centred: the output lines up with the input) */
export function filter(s, h) {
  if (rf.isIQ(s)) { const o = rf.blankIQ(0, s.rate, s.center); o.i = rf.convolve(s.i, h); o.q = rf.convolve(s.q, h); return o; }
  const out = rf.convolve(s, h);
  if (s.rate) out.rate = s.rate;
  return out;
}
/**
 * How strong one frequency is in a signal, in dB (a tone of length 1 gives 0, a tenth gives -20):
 * one DFT bin at any frequency, under a Blackman window so a strong neighbour doesn't smear over it.
 * IQ: hz may be negative. A sound: a sine of amplitude 1 gives 0.
 */
export function level(s, hz, rate = s.rate || 12000) {
  const iq = rf.isIQ(s), n = iq ? s.i.length : s.length;
  let re = 0, im = 0, ws = 0;
  for (let k = 0; k < n; k++) {
    const w = WINDOWS.blackman(k, n - 1), a = -TAU * hz * k / rate, c = Math.cos(a), d = Math.sin(a);
    const x = iq ? s.i[k] : s[k], y = iq ? s.q[k] : 0;
    re += w * (x * c - y * d); im += w * (x * d + y * c); ws += w;
  }
  return 20 * Math.log10((iq ? 1 : 2) * Math.hypot(re, im) / (ws || 1) + 1e-15);
}
/** a crowded slice of band for the filter lessons: a quiet wanted tone among loud neighbours (IQ at 48 kHz) */
export const CROWD = [{ hz: 700, amp: 0.1 }, { hz: 4500, amp: 1 }, { hz: -7300, amp: 1 }, { hz: 13000, amp: 0.5 }];
export function crowd(seconds = 0.5, tones = CROWD, rate = 48000, noise = 0.0003) {
  const n = Math.round(seconds * rate), s = rf.blankIQ(n, rate);
  for (let k = 0; k < n; k++) {
    let I = noise * rf.noiseAt(k, 41), Q = noise * rf.noiseAt(k, 42);
    for (const t of tones) { const a = TAU * (t.hz * k / rate + (t.phase || 0)); I += t.amp * Math.cos(a); Q += t.amp * Math.sin(a); }
    s.i[k] = I; s.q[k] = Q;
  }
  return s;
}
/** what an analogue-to-digital converter hands over: whole numbers, `bits` wide (12 bits: -2047..2047) */
export function adc(x, bits = 12) {
  const top = 2 ** (bits - 1) - 1, out = new Int32Array(x.length);
  for (let k = 0; k < x.length; k++) out[k] = Math.max(-top, Math.min(top, Math.round(x[k] * top)));
  if (x.rate) out.rate = x.rate;
  return out;
}
/** a fast converter's output for the CIC step: 12-bit whole numbers at 768 kHz; tones as [{ hz, amp }] */
export const FAST = [{ hz: 2000, amp: 0.2 }, { hz: 45500, amp: 0.5 }, { hz: 99000, amp: 0.2 }];
export function fast(seconds = 0.1, tones = FAST, rate = 768000) {
  const n = Math.round(seconds * rate), x = new Float64Array(n);
  for (let k = 0; k < n; k++) { let v = 0.002 * rf.noiseAt(k, 43); for (const t of tones) v += t.amp * Math.sin(TAU * t.hz * k / rate); x[k] = v; }
  x.rate = rate;
  return adc(x, 12);
}
/**
 * A CIC decimator (Hogenauer, 1981): N running sums at the fast rate, keep every R-th, N differences at
 * the slow rate. No multiplies. The sums overflow and wrap round, and it doesn't matter: whole numbers
 * that wrap (here 32 bits) give the right differences as long as the answer itself fits.
 */
export function cic(x, R, N = 3) {
  const a = Int32Array.from(x);
  for (let s = 0; s < N; s++) for (let k = 1; k < a.length; k++) a[k] = (a[k] + a[k - 1]) | 0;
  const b = new Int32Array(Math.floor(a.length / R));
  for (let k = 0; k < b.length; k++) b[k] = a[k * R + R - 1];
  for (let s = 0; s < N; s++) for (let k = b.length - 1; k > 0; k--) b[k] = (b[k] - b[k - 1]) | 0;
  const out = new Float64Array(b.length), g = R ** N;
  for (let k = 0; k < b.length; k++) out[k] = b[k] / g;
  if (x.rate) out.rate = x.rate / R;
  return out;
}

// ------------------------------------------------------------------ seeing

/** how fast the arrow is turning at each sample, in Hz (lesson 4's FM demodulator, in Hz) */
export function hz(s) {
  const out = new Float32Array(s.i.length), g = s.rate / TAU;
  for (let k = 1; k < out.length; k++) {
    const re = s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1], im = s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1];
    out[k] = Math.atan2(im, re) * g;
  }
  out[0] = out[1] || 0;
  out.rate = s.rate;
  return out;
}
/** the value of list x at a place between two samples (a straight line between the neighbours) */
export function at(x, t) {
  if (!(t > 0)) return x[0] || 0;
  if (t >= x.length - 1) return x[x.length - 1] || 0;
  const k = Math.floor(t), f = t - k;
  return x[k] + f * (x[k + 1] - x[k]);
}
/**
 * An eye diagram's numbers: the wave cut into pieces two symbols long, one every `per` samples from `start`.
 * `opening` is how far apart the highs and lows stay at the best moment to look (0 = shut, 2 = wide open
 * for a wave between -1 and +1); `best` is that moment, in samples after each piece's start.
 */
export function eyeData(x, per, start = 0) {
  const all = [], w = Math.round(2 * per);
  let top = 0;
  for (let a = start; a + w < x.length && all.length < 600; a += per) {
    const t = new Float32Array(w + 1);
    let pk = 0;
    for (let k = 0; k <= w; k++) { t[k] = at(x, a + k); pk = Math.max(pk, Math.abs(t[k])); }
    t.peak = pk; top = Math.max(top, pk);
    all.push(t);
  }
  const traces = all.filter(t => t.peak > 0.3 * top);              // pieces with no signal in them are left out
  let opening = 0, best = 0;
  for (let k = 0; k <= w; k++) {
    const mags = traces.map(t => Math.abs(t[k])).sort((p, q) => p - q);
    const o = mags.length ? 2 * mags[Math.floor(mags.length * 0.05)] : 0;     // nearly the weakest: 1 in 20 may be worse
    if (o > opening) { opening = o; best = k; }
  }
  return { traces, per, opening, best, top };
}

// ------------------------------------------------------------------ RTTY: Baudot's five bits, sent by frequency

/** ITA2 ("Baudot", really Murray's code): a five-bit code picks a place in LTRS or FIGS. 27 = FIGS, 31 = LTRS.
 *  Figures that differ between the international and the US alphabet are left out ('\0'). */
export const LTRS = '\0E\nA SIU\rDRJNFCKTZLWHYPQOBG\0MXV\0';
export const FIGS = '\x003\n- \x0087\r\x004\0,\0:(5\0)2\x006019?\0\0./\0\0';
export const SHIFT_FIGS = 27, SHIFT_LTRS = 31;
/** text -> five-bit codes, with a shift code whenever the alphabet has to change (and LTRS to begin with) */
export function baudotEncode(text) {
  const out = [SHIFT_LTRS];
  let figs = false;
  for (const ch of String(text).toUpperCase()) {
    const l = LTRS.indexOf(ch), f = FIGS.indexOf(ch);
    if (ch === '\0' || (l < 0 && f < 0)) continue;
    if (l >= 0 && f >= 0) { out.push(l); continue; }               // space and the line ends live in both
    if (l >= 0) { if (figs) { out.push(SHIFT_LTRS); figs = false; } out.push(l); }
    else { if (!figs) { out.push(SHIFT_FIGS); figs = true; } out.push(f); }
  }
  return out;
}
/** five-bit codes -> text: 27 and 31 print nothing, they change which alphabet the next codes mean */
export function baudotDecode(codes) {
  let out = '', figs = false;
  for (const c of codes) {
    if (c === SHIFT_FIGS) figs = true;
    else if (c === SHIFT_LTRS) figs = false;
    else { const ch = (figs ? FIGS : LTRS)[c & 31]; if (ch && ch !== '\0') out += ch; }
  }
  return out;
}
export const RTTY = { baud: 1000 / 22, shift: 170, mark: 85, space: -85, bits: 5, stop: 1.5 };
/**
 * RTTY as IQ: mark (1, and the rest between letters) 85 Hz above the middle, space (0) 85 Hz below, 45.45 baud.
 * Each letter: a start bit (space), five bits least significant first, one and a half stop bits (mark).
 * clock: how far off the sender's clock is (0.01 = 1 % slow). reverse: mark and space swapped (the wrong sideband).
 */
export function rtty(text, { rate = 12000, baud = RTTY.baud, shift = RTTY.shift, noise = 0.02, lead = 0.3, tail = 0.2, clock = 0, reverse = false, amp = 0.4, stop = 1.5, seed = 31, codes = null } = {}) {
  const levels = [[1, lead * baud]];
  for (const c of codes || baudotEncode(text)) {
    levels.push([0, 1]);
    for (let b = 0; b < 5; b++) levels.push([(c >> b) & 1, 1]);
    levels.push([1, stop]);
  }
  levels.push([1, tail * baud]);
  const bit = (1 + clock) * rate / baud;                         // samples in one bit, on the sender's clock
  let total = 0; for (const l of levels) total += l[1];
  const n = Math.round(total * bit), s = rf.blankIQ(n, rate);
  let ph = 0.21, j = 0, end = levels[0][1] * bit;
  for (let k = 0; k < n; k++) {
    while (k >= end && j < levels.length - 1) { j++; end += levels[j][1] * bit; }
    const up = (levels[j][0] === 1) !== reverse;
    ph += (up ? shift / 2 : -shift / 2) / rate; ph -= Math.floor(ph);
    s.i[k] = amp * Math.cos(TAU * ph) + noise * rf.noiseAt(k, seed); s.q[k] = amp * Math.sin(TAU * ph) + noise * rf.noiseAt(k, seed + 1);
  }
  return s;
}
/** the RTTY receiver's front: slow down to 1200 a second, read the turning speed, smooth it: +1 mark, -1 space */
export function rttySoft(s, reverse = false) {
  const m = Math.max(1, Math.round(s.rate / 1200));
  const x = m > 1 ? rf.decimate(filter(s, fir(300, s.rate, 201)), m) : s;
  const f = filter(hz(x), fir(45, x.rate, 101));
  const out = new Float32Array(f.length), g = (reverse ? -1 : 1) / RTTY.mark;
  for (let k = 0; k < f.length; k++) out[k] = f[k] * g;
  out.rate = x.rate;
  return out;
}
/**
 * Start-stop timing, as every teleprinter and every UART does it: wait for the edge where mark falls to
 * space (a start bit), then look in the middle of each of the five bits: 1.5, 2.5 ... 5.5 bits after the edge.
 * The stop bit (6.5 bits after) must be mark, or it wasn't a letter. where: 0.5 = the middle of each bit.
 */
export function rttyCodes(x, per, where = 0.5) {
  const codes = [];
  let k = 1;
  while (k + 7 * per < x.length) {
    if (x[k - 1] > 0 && x[k] <= 0 && x[Math.round(k + 0.5 * per)] <= 0) {
      let v = 0;
      for (let b = 0; b < 5; b++) if (x[Math.round(k + (1 + where + b) * per)] > 0) v |= 1 << b;
      if (x[Math.round(k + 6.5 * per)] > 0) { codes.push(v); k = Math.round(k + 6.5 * per); continue; }
    }
    k++;
  }
  return codes;
}
export function rttyDecode(s, reverse = false) {
  const x = rttySoft(s, reverse);
  return baudotDecode(rttyCodes(x, x.rate / RTTY.baud));
}

// ------------------------------------------------------------------ PSK31: bits by phase, letters by Varicode

/** Varicode (Peter Martinez G3PLX, 1998): common letters are short, no code has two 0s in a row, and 00 ends a letter */
export const VARICODE = {
  '\n': '11101', '\r': '11111', ' ': '1', '!': '111111111', '"': '101011111', '#': '111110101', $: '111011011', '%': '1011010101',
  '&': '1010111011', "'": '101111111', '(': '11111011', ')': '11110111', '*': '101101111', '+': '111011111', ',': '1110101', '-': '110101',
  '.': '1010111', '/': '110101111', 0: '10110111', 1: '10111101', 2: '11101101', 3: '11111111', 4: '101110111', 5: '101011011',
  6: '101101011', 7: '110101101', 8: '110101011', 9: '110110111', ':': '11110101', ';': '110111101', '<': '111101101', '=': '1010101',
  '>': '111010111', '?': '1010101111', '@': '1010111101', A: '1111101', B: '11101011', C: '10101101', D: '10110101', E: '1110111',
  F: '11011011', G: '11111101', H: '101010101', I: '1111111', J: '111111101', K: '101111101', L: '11010111', M: '10111011', N: '11011101',
  O: '10101011', P: '11010101', Q: '111011101', R: '10101111', S: '1101111', T: '1101101', U: '101010111', V: '110110101', W: '101011101',
  X: '101110101', Y: '101111011', Z: '1010101101', '[': '111110111', '\\': '111101111', ']': '111111011', '^': '1010111111', _: '101101101',
  '`': '1011011111', a: '1011', b: '1011111', c: '101111', d: '101101', e: '11', f: '111101', g: '1011011', h: '101011', i: '1101',
  j: '111101011', k: '10111111', l: '11011', m: '111011', n: '1111', o: '111', p: '111111', q: '110111111', r: '10101', s: '10111',
  t: '101', u: '110111', v: '1111011', w: '1101011', x: '11011111', y: '1011101', z: '111010101', '{': '1010110111', '|': '110111011',
  '}': '1010110101', '~': '1011010111',
};
/** text -> bits: each letter's code, then 00 */
export function varicodeEncode(text) {
  const out = [];
  for (const ch of String(text)) { const c = VARICODE[ch]; if (!c) continue; for (const b of c) out.push(+b); out.push(0, 0); }
  return out;
}
/** bits -> text: cut at every 00, look each piece up; pieces that are no letter are dropped */
export function varicodeDecode(bits) {
  const back = {};
  for (const ch in VARICODE) back[VARICODE[ch]] = ch;
  let out = '', cur = '', zeros = 0;
  for (const b of bits) {
    if (b) { if (zeros === 1) cur += '0'; cur += '1'; zeros = 0; }
    else if (++zeros === 2) { if (back[cur]) out += back[cur]; cur = ''; }
  }
  return out;
}
export const PSK31 = { baud: 31.25, tone: 1000 };
/** symbols (+1 / -1) -> a smooth wave, `per` samples a symbol: between two symbols the level glides along half a cosine */
export function shape(symbols, per) {
  const out = new Float32Array((symbols.length - 1) * per + 1);
  for (let n = 0; n < out.length; n++) {
    const k = Math.min(symbols.length - 2, Math.floor(n / per)), u = (n - k * per) / per;
    const w = 0.5 - 0.5 * Math.cos(Math.PI * u);                   // 0 at symbol k, 1 at symbol k + 1
    out[n] = symbols[k] * (1 - w) + symbols[k + 1] * w;
  }
  return out;
}
/** the same symbols switched hard, no gliding: what not to send */
export function hard(symbols, per) {
  const out = new Float32Array((symbols.length - 1) * per + 1);
  for (let n = 0; n < out.length; n++) out[n] = symbols[Math.min(symbols.length - 1, Math.round(n / per))];
  return out;
}
/** how much of a wave's power lies further than `beyond` Hz from 0, in dB below the whole (a wave at `rate`) */
export function outside(x, rate, beyond) {
  let n = 1; while (n < x.length) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < x.length; k++) re[k] = x[k] * WINDOWS.hann(k, x.length - 1);
  rf.fft(re, im);
  let all = 0, out = 0;
  for (let k = 0; k < n; k++) { const f = (k < n / 2 ? k : k - n) * rate / n, p = re[k] * re[k] + im[k] * im[k]; all += p; if (Math.abs(f) > beyond) out += p; }
  return 10 * Math.log10(out / (all || 1) + 1e-15);
}
/** bits -> PSK31 symbols: a 0 turns the arrow round (a reversal), a 1 leaves it where it was */
export function pskSymbols(bits) {
  const out = [1];
  for (const b of bits) out.push(b ? out[out.length - 1] : -out[out.length - 1]);
  return out;
}
/**
 * PSK31 as IQ at 8000 a second: a tone `tone` Hz from the middle whose arrow reverses for every 0.
 * It begins with `lead` zeros (steady reversals: something to lock onto) and ends with `tail` ones.
 * offset: how far the tone really is from where it says (Hz). clock: the sender's clock error.
 */
export function psk31(text, { rate = 8000, tone = PSK31.tone, offset = 0, noise = 0.01, lead = 32, tail = 16, phase = 0.13, clock = 0, amp = 0.4, delay = 0.11, seed = 51, bits = null } = {}) {
  const data = bits || varicodeEncode(text);
  const sym = pskSymbols([...new Array(lead).fill(0), ...data, ...new Array(tail).fill(1)]);
  const per = (1 + clock) * rate / PSK31.baud, d = Math.round(delay * rate);
  const n = d + Math.round((sym.length - 1) * per) + Math.round(0.1 * rate), s = rf.blankIQ(n, rate);
  for (let k = 0; k < n; k++) {
    const t = (k - d) / per;
    let b = 0;
    if (t >= 0 && t <= sym.length - 1) {
      const j = Math.min(sym.length - 2, Math.floor(t)), w = 0.5 - 0.5 * Math.cos(Math.PI * (t - j));
      b = sym[j] * (1 - w) + sym[j + 1] * w;
    }
    const a = TAU * ((tone + offset) * k / rate + phase);
    s.i[k] = amp * b * Math.cos(a) + noise * rf.noiseAt(k, seed); s.q[k] = amp * b * Math.sin(a) + noise * rf.noiseAt(k, seed + 1);
  }
  return s;
}
/**
 * The PSK31 receiver's front: bring the tone to 0 Hz, slow down to 500 a second (16 samples a symbol) in two
 * stages, and set the level so the arrows are about 1 long in the middle of a symbol.
 */
export function pskFront(s, tone = PSK31.tone) {
  let x = rf.mix(s, tone);
  x = rf.decimate(filter(x, fir(400, x.rate, 61)), 4);              // 8000 -> 2000
  x = rf.decimate(filter(x, fir(60, x.rate, 121)), 4);              // 2000 -> 500
  const mags = Array.from(x.i, (v, k) => Math.hypot(v, x.q[k])).sort((p, q) => p - q);
  const top = mags[Math.floor(mags.length * 0.9)] || 1;
  for (let k = 0; k < x.i.length; k++) { x.i[k] /= top; x.q[k] /= top; }
  return x;
}
/** every sample times itself: the angle doubles, so a reversal (half a turn) becomes a whole turn and vanishes */
export function square(s) {
  const o = rf.blankIQ(s.i.length, s.rate);
  for (let k = 0; k < o.i.length; k++) { o.i[k] = s.i[k] * s.i[k] - s.q[k] * s.q[k]; o.q[k] = 2 * s.i[k] * s.q[k]; }
  return o;
}
/** how far off 0 Hz a two-phase signal's carrier is: square it, find the loudest line, halve its frequency */
export function carrierOffset(s) {
  const sq = square(s);
  let n = 1; while (n * 2 <= sq.i.length) n *= 2;
  n = Math.min(n, 4096);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < n; k++) { const w = WINDOWS.hann(k, n - 1); re[k] = sq.i[k] * w; im[k] = sq.q[k] * w; }
  rf.fft(re, im);
  let best = 0, top = -1;
  for (let k = 0; k < n; k++) { const p = re[k] * re[k] + im[k] * im[k]; if (p > top) { top = p; best = k; } }
  return (best < n / 2 ? best : best - n) * s.rate / n / 2;
}
/**
 * A Costas loop for two-phase PSK (John P. Costas, 1956): an NCO turns the signal back; the error is I times Q
 * (0 when the arrows lie along the I axis, whichever way they point); the error nudges the NCO's phase a little
 * (alpha) and its speed a very little (beta). The speed is held within +-limit Hz of where it started: further
 * out a loop like this can settle on a sideband instead (a false lock). start: a first guess of the offset, in Hz.
 * Gives back the straightened signal, with .hz (the offset it settled on) and .speed (its whole journey).
 */
export function costas(s, start = 0, alpha = 0.02, beta = 0.0004, limit = 10) {
  const o = rf.blankIQ(s.i.length, s.rate);
  const s0 = start / s.rate, lim = limit / s.rate;
  let phase = 0, speed = s0, peak = 1e-3;
  const track = new Float32Array(s.i.length);
  for (let k = 0; k < s.i.length; k++) {
    const c = Math.cos(TAU * phase), d = -Math.sin(TAU * phase);
    const i = s.i[k] * c - s.q[k] * d, q = s.i[k] * d + s.q[k] * c;
    o.i[k] = i; o.q[k] = q;
    peak = Math.max(i * i + q * q, peak * 0.998);                   // how strong it has been lately
    const err = i * q / peak;
    speed = Math.max(s0 - lim, Math.min(s0 + lim, speed + beta * err));
    phase += speed + alpha * err;
    phase -= Math.floor(phase);
    track[k] = speed * s.rate;
  }
  o.speed = track; o.hz = track[track.length - 1];
  let m = 0, c2 = 0;                                                 // the offset over the last third, averaged
  for (let k = Math.floor(track.length * 2 / 3); k < track.length; k++) { m += track[k]; c2++; }
  o.hz = c2 ? m / c2 : 0;
  return o;
}
/**
 * An early-late symbol clock. At each symbol it looks a quarter symbol early and a quarter late: at the right
 * moment the two are equally strong; if the late one is stronger the peak is still to come, so it steps a little
 * later. Gives back one arrow per symbol (and .when: where it looked).
 */
export function clock(s, per, gain = 0.5) {
  const I = [], Q = [], when = [];
  let t = per / 2;
  const q4 = per / 4, mag = x => Math.hypot(at(s.i, x), at(s.q, x));
  while (t + q4 < s.i.length - 1) {
    const early = mag(t - q4), late = mag(t + q4);
    I.push(at(s.i, t)); Q.push(at(s.q, t)); when.push(t);
    t += per + gain * q4 * (late - early) / (late + early + 1e-9);
  }
  return { i: Float32Array.from(I), q: Float32Array.from(Q), rate: s.rate / per, when };
}
/**
 * Differential bits: is this symbol's arrow on the same side as the last one's (1) or the opposite side (0)?
 * squelch: symbols weaker than this (the arrows are about 1 long) give no bit at all, so hiss prints nothing.
 */
export function dbits(sym, squelch = 0) {
  const out = [];
  for (let k = 1; k < sym.i.length; k++) {
    if (squelch && (Math.hypot(sym.i[k], sym.q[k]) < squelch || Math.hypot(sym.i[k - 1], sym.q[k - 1]) < squelch)) continue;
    out.push(sym.i[k] * sym.i[k - 1] + sym.q[k] * sym.q[k - 1] > 0 ? 1 : 0);
  }
  return out;
}
/** the whole PSK31 receiver: front, a first guess by squaring, Costas, clock, differential bits, Varicode */
export function psk31Decode(s, tone = PSK31.tone) {
  const f = pskFront(s, tone);
  const x = costas(f, carrierOffset(f));
  return varicodeDecode(dbits(clock(x, x.rate / PSK31.baud), 0.3));
}

// ------------------------------------------------------------------ noise you can count on

/** n numbers from a bell curve (average 0, spread 1), the same every time for the same seed (Box and Muller, 1958) */
export function gauss(n, seed = 1) {
  const r = rf.rng(seed), out = new Float64Array(n);
  for (let k = 0; k < n; k += 2) {
    const u = Math.max(r(), 1e-12), v = r(), m = Math.sqrt(-2 * Math.log(u));
    out[k] = m * Math.cos(TAU * v);
    if (k + 1 < n) out[k + 1] = m * Math.sin(TAU * v);
  }
  return out;
}
/** n random bits, the same every time for the same seed */
export function randomBits(n, seed = 1) { const r = rf.rng(seed), out = new Array(n); for (let k = 0; k < n; k++) out[k] = r() < 0.5 ? 0 : 1; return out; }
/** the complementary error function (Abramowitz and Stegun 7.1.26: good to about 1.5e-7) */
export function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + 0.3275911 * z);
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return x >= 0 ? y : 2 - y;
}
/** the bit error rate theory promises two-phase PSK at a given Eb/N0 (in dB): half of erfc(sqrt(Eb/N0)) */
export const berTheory = ebn0 => 0.5 * erfc(Math.sqrt(10 ** (ebn0 / 10)));
