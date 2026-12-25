// radio, going deep (part 2): catching and fixing errors, aeroplanes (Mode S / ADS-B), the numbers of a real
// front end, and control data over a network that loses, repeats and shuffles. No page, no sound card, no
// network: the bench merges these into `rf`, the checks call them, node tests them (tests/radio-deep.test.mjs).
//
//   bits        bitsOf, hexOf, num, flip, burst
//   errors      crc, CRC16, hammingEncode, hammingFix, hammingData, interleave, deinterleave
//   aeroplanes  MODES_POLY, AIS, modesParity, modesOk, identMsg, positionMsg, callsign, altitude,
//               cprNL, cprEncode, cprDecode, ppm, ppmFind, ppmBits, sky
//   the world   fspl, thermal, friis, antenna, digitise, snr
//   networks    OSC_T0, oscPad, oscMessage, oscBundle, oscParse, oscTime, udpLink
import * as rf from './rf.js';

const TAU = Math.PI * 2;
const mod = (a, b) => ((a % b) + b) % b;
export { mod };

// ------------------------------------------------------------------ bits

/** hex text (or a list of bytes) -> bits, most significant first: '8D' -> 1,0,0,0,1,1,0,1 */
export function bitsOf(x) {
  const bytes = typeof x === 'string' ? (x.replace(/\s+/g, '').match(/../g) || []).map(h => parseInt(h, 16)) : Array.from(x);
  const out = [];
  for (const b of bytes) for (let k = 7; k >= 0; k--) out.push((b >> k) & 1);
  return out;
}
/** bits -> hex text (four bits a digit) */
export function hexOf(bits) {
  let out = '';
  for (let k = 0; k + 4 <= bits.length; k += 4) out += (bits[k] * 8 + bits[k + 1] * 4 + bits[k + 2] * 2 + bits[k + 3]).toString(16).toUpperCase();
  return out;
}
/** the number that `len` bits starting at `from` spell, most significant first */
export function num(bits, from = 0, len = bits.length - from) {
  let v = 0;
  for (let k = 0; k < len; k++) v = v * 2 + (bits[from + k] ? 1 : 0);
  return v;
}
/** a noisy channel: each bit is flipped with chance p (the same flips every time for the same seed) */
export function flip(bits, p, seed = 1) {
  const r = rf.rng(seed), out = bits.slice();
  for (let k = 0; k < out.length; k++) if (r() < p) out[k] ^= 1;
  return out;
}
/** a burst: `len` bits in a row from `from`, all flipped (a crash of static, a fade) */
export function burst(bits, from, len) {
  const out = bits.slice();
  for (let k = from; k < Math.min(out.length, from + len); k++) out[k] ^= 1;
  return out;
}

// ------------------------------------------------------------------ catching errors: the CRC

/**
 * The remainder of bits divided by poly, both as lists of bits, where "subtract" is XOR: long division without
 * carries. poly includes its leading 1 (a 16-bit CRC has a 17-bit poly). Gives back poly.length - 1 bits.
 * To make a check for a message, divide the message with that many 0s on its end; a message with its check on
 * the end then divides with nothing left over.
 */
export function crc(bits, poly) {
  const r = bits.slice(), n = poly.length;
  for (let k = 0; k + n <= r.length; k++) if (r[k]) for (let j = 0; j < n; j++) r[k + j] ^= poly[j];
  return r.slice(Math.max(0, r.length - (n - 1)));
}
/** x^16 + x^12 + x^5 + 1: the CCITT polynomial of XMODEM, X.25, Bluetooth... */
export const CRC16 = [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// ------------------------------------------------------------------ fixing errors: Hamming(7,4) and interleaving

/** four data bits -> seven: places 1, 2 and 4 are parity; 3, 5, 6, 7 carry the data (Richard Hamming, 1950) */
export function hammingEncode(d) {
  const p1 = d[0] ^ d[1] ^ d[3], p2 = d[0] ^ d[2] ^ d[3], p4 = d[1] ^ d[2] ^ d[3];
  return [p1, p2, d[0], p4, d[1], d[2], d[3]];
}
/** the syndrome: three parity checks read as a number. 0: all well. Otherwise it IS the place (1..7) of the wrong bit */
export function hammingSyndrome(w) {
  const s1 = w[0] ^ w[2] ^ w[4] ^ w[6], s2 = w[1] ^ w[2] ^ w[5] ^ w[6], s4 = w[3] ^ w[4] ^ w[5] ^ w[6];
  return s1 + 2 * s2 + 4 * s4;
}
/** seven bits, one of which may be wrong -> the seven as sent */
export function hammingFix(w) {
  const out = w.slice(0, 7), s = hammingSyndrome(out);
  if (s) out[s - 1] ^= 1;
  return out;
}
export const hammingData = w => [w[2], w[4], w[5], w[6]];
/** many data bits -> Hamming words end to end (pads the last four with 0s) */
export function hammingSend(data) {
  const out = [];
  for (let k = 0; k < data.length; k += 4) out.push(...hammingEncode([data[k] || 0, data[k + 1] || 0, data[k + 2] || 0, data[k + 3] || 0]));
  return out;
}
/** Hamming words end to end -> the data, each word fixed first */
export function hammingReceive(bits) {
  const out = [];
  for (let k = 0; k + 7 <= bits.length; k += 7) out.push(...hammingData(hammingFix(bits.slice(k, k + 7))));
  return out;
}
/** a block interleaver: write `rows` words of `cols` bits as rows, send them column by column */
export function interleave(bits, rows, cols = 7) {
  const out = new Array(bits.length), size = rows * cols;
  for (let k = 0; k < bits.length; k++) {
    const b = Math.floor(k / size) * size, at = k - b, r = Math.floor(at / cols), c = at % cols;
    out[b + c * rows + r] = bits[k];
  }
  return out;
}
/** the other way: what arrived column by column, back into rows */
export function deinterleave(bits, rows, cols = 7) {
  const out = new Array(bits.length), size = rows * cols;
  for (let k = 0; k < bits.length; k++) {
    const b = Math.floor(k / size) * size, at = k - b, c = Math.floor(at / rows), r = at % rows;
    out[b + r * cols + c] = bits[k];
  }
  return out;
}

// ------------------------------------------------------------------ aeroplanes: Mode S extended squitter (ADS-B)

/** the Mode S generator, 25 bits: 0x1FFF409 */
export const MODES_POLY = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
/** the six-bit letters of a callsign: 1..26 are A..Z, 32 is a space, 48..57 are 0..9 */
export const AIS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ##### ###############0123456789######';
/** the 24 check bits for 88 bits of message */
export const modesParity = bits88 => crc([...bits88, ...new Array(24).fill(0)], MODES_POLY);
/** is this 112-bit message whole? (the remainder of all of it is zero) */
export const modesOk = bits => bits.length === 112 && crc(bits, MODES_POLY).every(b => b === 0);
const put = (bits, v, len) => { for (let k = len - 1; k >= 0; k--) bits.push(Math.floor(v / 2 ** k) % 2); };
function squitter(icao, me) {
  const bits = [];
  put(bits, 17, 5); put(bits, 5, 3); put(bits, parseInt(icao, 16), 24);
  bits.push(...me);
  return hexOf([...bits, ...modesParity(bits)]);
}
/** an identification message (type code 4): who is this? */
export function identMsg(icao, call, category = 0) {
  const me = [];
  put(me, 4, 5); put(me, category, 3);
  for (const ch of String(call).toUpperCase().padEnd(8, ' ').slice(0, 8)) put(me, Math.max(0, AIS.indexOf(ch === '#' ? ' ' : ch)), 6);
  return squitter(icao, me);
}
/** an airborne position message (type code 11): altitude in feet, and half of a position (odd: 0 or 1) */
export function positionMsg(icao, feet, lat, lon, odd) {
  const me = [], n = Math.round((feet + 1000) / 25), c = cprEncode(lat, lon, odd);
  put(me, 11, 5); put(me, 0, 2); put(me, 0, 1);
  put(me, n >> 4, 7); me.push(1); put(me, n & 15, 4);              // 11 bits with the Q bit pushed in after the 7th
  me.push(0, odd ? 1 : 0);
  put(me, c.lat, 17); put(me, c.lon, 17);
  return squitter(icao, me);
}
/** the callsign in an identification message's bits */
export function callsign(bits) {
  let out = '';
  for (let k = 0; k < 8; k++) out += AIS[num(bits, 40 + 6 * k, 6)];
  return out;
}
/** the altitude in feet in a position message's bits (null when the Q bit says the old 100 ft code is in use) */
export function altitude(bits) {
  const f = bits.slice(40, 52);
  if (!f[7]) return null;
  return num([...f.slice(0, 7), ...f.slice(8)]) * 25 - 1000;
}
/** how many longitude zones there are at a latitude: 59 at the equator, down to 1 at the poles */
export function cprNL(lat) {
  if (Math.abs(lat) < 1e-9) return 59;
  if (Math.abs(lat) >= 87) return Math.abs(lat) > 87 ? 1 : 2;
  const a = 1 - Math.cos(Math.PI / 30), b = Math.cos(Math.PI / 180 * lat) ** 2;
  return Math.floor(TAU / Math.acos(1 - a / b));
}
/** compact position reporting: a position -> two 17-bit numbers (where am I inside my zone?) */
export function cprEncode(lat, lon, odd) {
  const i = odd ? 1 : 0, dLat = 360 / (60 - i);
  const yz = Math.floor(131072 * mod(lat, dLat) / dLat + 0.5);
  const rlat = dLat * (yz / 131072 + Math.floor(lat / dLat));
  const nl = cprNL(rlat) - i, dLon = 360 / (nl > 0 ? nl : 1);
  const xz = Math.floor(131072 * mod(lon, dLon) / dLon + 0.5);
  return { lat: mod(yz, 131072), lon: mod(xz, 131072) };
}
/**
 * The two-message position decode. even and odd are { lat, lon }: the 17-bit numbers of an even and an odd
 * message from the same aeroplane, seconds apart. newest: 'even' or 'odd'. Gives { lat, lon } in degrees,
 * or null when the two halves straddle a change of zone count and can't be used together.
 */
export function cprDecode(even, odd, newest = 'even') {
  const le = even.lat / 131072, lo = odd.lat / 131072;
  const j = Math.floor(59 * le - 60 * lo + 0.5);
  let latE = 6 * (mod(j, 60) + le), latO = 360 / 59 * (mod(j, 59) + lo);
  if (latE >= 270) latE -= 360;
  if (latO >= 270) latO -= 360;
  if (cprNL(latE) !== cprNL(latO)) return null;
  const lat = newest === 'even' ? latE : latO, nl = cprNL(lat);
  const m = Math.floor(even.lon / 131072 * (nl - 1) - odd.lon / 131072 * nl + 0.5);
  const n = Math.max(1, newest === 'even' ? nl : nl - 1);
  let lon = 360 / n * (mod(m, n) + (newest === 'even' ? even.lon : odd.lon) / 131072);
  if (lon >= 180) lon -= 360;
  return { lat, lon };
}
/** the 17-bit numbers in a position message's bits, and whether it is the odd kind */
export const cprOf = bits => ({ odd: bits[53], lat: num(bits, 54, 17), lon: num(bits, 71, 17) });

/** the preamble at two million samples a second: pulses at samples 0, 2, 7 and 9 of 16 */
export const PREAMBLE = [1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0];
/**
 * Pulse position: what a 1090 MHz receiver's strength looks like at 2 000 000 samples a second. Each message is
 * the preamble (16 samples), then 112 bits of two samples each: pulse first = 1, pulse second = 0.
 * messages: [{ hex, at (sample), amp }]. Gives a list of strengths with .rate.
 */
export function ppm(messages, n = 1600, noise = 0.03, seed = 61) {
  const lv = new Float32Array(n), m = new Float32Array(n);
  for (const msg of messages) {
    const bits = bitsOf(msg.hex), a = msg.amp || 1;
    let at = Math.round(msg.at);
    for (const p of PREAMBLE) { if (p && at < n) lv[at] = a; at++; }
    for (const b of bits) { if (at + 1 < n) lv[at + (b ? 0 : 1)] = a; at += 2; }
  }
  for (let k = 0; k < n; k++) m[k] = Math.hypot(lv[k] + noise * rf.noiseAt(k, seed), noise * rf.noiseAt(k, seed + 1));
  m.rate = 2000000;
  return m;
}
/** does a preamble start at sample `at`? the four pulses must all stand well clear of the gaps between them */
export function isPreamble(m, at) {
  if (at < 0 || at + 16 > m.length) return false;
  let lo = Infinity, hi = 0;
  for (let k = 0; k < 16; k++) { if (PREAMBLE[k]) lo = Math.min(lo, m[at + k]); else hi = Math.max(hi, m[at + k]); }
  return lo > 2 * hi;
}
/** every place a preamble starts */
export function ppmFind(m) {
  const out = [];
  for (let at = 0; at + 16 + 224 <= m.length; at++) if (isPreamble(m, at)) out.push(at);
  return out;
}
/** the 112 bits after a preamble at `at`: which of each pair of samples is the stronger? */
export function ppmBits(m, at) {
  const out = [];
  for (let k = 0; k < 112; k++) out.push(m[at + 16 + 2 * k] > m[at + 17 + 2 * k] ? 1 : 0);
  return out;
}
/** the lesson's sky: three messages from the textbook (Junzi Sun, "The 1090 MHz Riddle") in 0.8 ms of 1090 MHz */
export const SKY = {
  ident: '8D4840D6202CC371C32CE0576098',        // 4840D6 says: I am KLM1023
  even: '8D40621D58C382D690C8AC2863A7',         // 40621D, 38000 ft, the even half of where
  odd: '8D40621D58C386435CC412692AD6',          // 40621D, 38000 ft, the odd half
};
export function sky(noise = 0.03) {
  return ppm([{ hex: SKY.ident, at: 141, amp: 0.8 }, { hex: SKY.odd, at: 603, amp: 0.5 }, { hex: SKY.even, at: 1127, amp: 0.55 }], 1600, noise);
}

// ------------------------------------------------------------------ the real world, in decibels

/** free-space path loss in dB between two antennas km apart, at mhz */
export const fspl = (km, mhz) => 20 * Math.log10(km) + 20 * Math.log10(mhz) + 32.45;
/** the hiss of a warm world (290 K) in a bandwidth of hz, in dBm: -174 dBm in every hertz */
export const thermal = hz => -174 + 10 * Math.log10(hz);
/** the noise figure (dB) of stages in a row, each { gain, nf } in dB, first stage first (Friis, 1944) */
export function friis(stages) {
  let f = 1, g = 1;
  stages.forEach((s, k) => { const fs = 10 ** (s.nf / 10); f = k === 0 ? fs : f + (fs - 1) / g; g *= 10 ** (s.gain / 10); });
  return 10 * Math.log10(f);
}
/** what an antenna hands a receiver (IQ at 48 kHz, in volts): a strong station, a weak one, and the band's own hiss */
export const ANTENNA = { strong: { hz: 9000, amp: 0.02 }, weak: { hz: -5000, amp: 0.00004 }, hiss: 0.00015 };
export function antenna(seconds = 0.25, rate = 48000, a = ANTENNA) {
  const n = Math.round(seconds * rate), s = rf.blankIQ(n, rate);
  for (let k = 0; k < n; k++) {
    const p = TAU * a.strong.hz * k / rate, w = TAU * a.weak.hz * k / rate;
    s.i[k] = a.strong.amp * Math.cos(p) + a.weak.amp * Math.cos(w) + a.hiss * rf.noiseAt(k, 71);
    s.q[k] = a.strong.amp * Math.sin(p) + a.weak.amp * Math.sin(w) + a.hiss * rf.noiseAt(k, 72);
  }
  return s;
}
/**
 * An amplifier and a converter: `gain` dB of gain, then whole steps only: `bits` of them (8 bits: -127..127),
 * and anything past full scale (1.0) is cut flat. Gives the IQ back as fractions of full scale, with
 * .clipped (how many samples hit the ends).
 */
export function digitise(s, gain = 0, bits = 8) {
  const g = 10 ** (gain / 20), top = 2 ** (bits - 1) - 1, o = rf.blankIQ(s.i.length, s.rate, s.center);
  let clipped = 0;
  const one = v => { let x = Math.round(v * g * top); if (x > top) { x = top; clipped++; } else if (x < -top) { x = -top; clipped++; } return x / top; };
  for (let k = 0; k < o.i.length; k++) { o.i[k] = one(s.i[k]); o.q[k] = one(s.q[k]); }
  o.clipped = clipped;
  return o;
}
/** how far a tone at hz stands above the hiss around it, in dB (the hiss is measured 400 to 1600 Hz either side) */
export function snr(s, hz) {
  const near = [];
  for (let d = 400; d <= 1600; d += 150) near.push(levelOf(s, hz + d), levelOf(s, hz - d));
  near.sort((a, b) => a - b);
  return levelOf(s, hz) - near[near.length >> 1];
}
function levelOf(s, hz) {                                             // one DFT bin under a Hann window, in dB
  const n = s.i.length;
  let re = 0, im = 0, ws = 0;
  for (let k = 0; k < n; k++) {
    const w = 0.5 - 0.5 * Math.cos(TAU * k / (n - 1)), a = -TAU * hz * k / s.rate, c = Math.cos(a), d = Math.sin(a);
    re += w * (s.i[k] * c - s.q[k] * d); im += w * (s.i[k] * d + s.q[k] * c); ws += w;
  }
  return 20 * Math.log10(Math.hypot(re, im) / ws + 1e-15);
}

// ------------------------------------------------------------------ control data over a network: OSC

/** the second this pretend session began, on OSC's clock (seconds since 1 January 1900): 1 January 2026, 00:00 UTC */
export const OSC_T0 = 3976214400;
/** how many bytes a text of n letters takes in OSC: the letters, at least one 0, then 0s up to a multiple of four */
export const oscPad = n => (n + 4) & ~3;
const text4 = s => { const b = new Uint8Array(oscPad(s.length)); for (let k = 0; k < s.length; k++) b[k] = s.charCodeAt(k) & 127; return b; };
const join = parts => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
/** an OSC message: the address, the type tags (',' then i = whole number, f = float, s = text), then the values */
export function oscMessage(address, types = '', args = []) {
  const parts = [text4(address), text4(',' + types)];
  [...types].forEach((t, k) => {
    if (t === 's') return parts.push(text4(String(args[k])));
    const b = new Uint8Array(4), v = new DataView(b.buffer);
    if (t === 'i') v.setInt32(0, args[k] | 0); else v.setFloat32(0, +args[k]);
    parts.push(b);
  });
  return join(parts);
}
/** an OSC bundle: "#bundle", a time tag (when to do it: ms after OSC_T0), then each message with its size before it */
export function oscBundle(ms, messages) {
  const head = new Uint8Array(8), v = new DataView(head.buffer), sec = Math.floor(ms / 1000);
  v.setUint32(0, OSC_T0 + sec); v.setUint32(4, Math.round((ms / 1000 - sec) * 4294967296) >>> 0);
  const parts = [text4('#bundle'), head];
  for (const m of messages) { const size = new Uint8Array(4); new DataView(size.buffer).setInt32(0, m.length); parts.push(size, m); }
  return join(parts);
}
/** a time tag's eight bytes (at `at` in bytes) -> ms after OSC_T0 */
export function oscTime(bytes, at = 8) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return (v.getUint32(at) - OSC_T0) * 1000 + v.getUint32(at + 4) / 4294967296 * 1000;
}
const readText = (b, at) => {
  let end = at;
  while (end < b.length && b[end] !== 0) end++;
  if (end >= b.length) throw new Error('a text runs off the end of the packet');
  return { text: String.fromCharCode(...b.subarray(at, end)), next: at + oscPad(end - at) };
};
function parseMessage(b) {
  const a = readText(b, 0);
  if (a.text[0] !== '/') throw new Error('an address starts with /');
  const t = readText(b, a.next);
  if (t.text[0] !== ',') throw new Error('the type tags start with a comma');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), args = [];
  let at = t.next;
  for (const ch of t.text.slice(1)) {
    if (ch === 's') { const s = readText(b, at); args.push(s.text); at = s.next; continue; }
    if (ch !== 'i' && ch !== 'f') throw new Error('a type this reader does not know: ' + ch);
    if (at + 4 > b.length) throw new Error('a value runs off the end of the packet');
    args.push(ch === 'i' ? v.getInt32(at) : v.getFloat32(at)); at += 4;
  }
  return { address: a.text, types: t.text.slice(1), args };
}
/**
 * Read a packet: a message gives { address, types, args }; a bundle gives { time (ms after OSC_T0), messages }.
 * Anything that isn't sound OSC gives null: this reader never throws and never reads past the end.
 */
export function oscParse(bytes) {
  try {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b.length < 4 || b.length % 4) return null;
    if (b[0] !== 0x23) return parseMessage(b);
    if (b.length < 16 || readText(b, 0).text !== '#bundle') return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), messages = [];
    let at = 16;
    while (at < b.length) {
      if (at + 4 > b.length) return null;
      const size = v.getInt32(at); at += 4;
      if (size <= 0 || size % 4 || at + size > b.length) return null;
      messages.push(parseMessage(b.subarray(at, at + size))); at += size;
    }
    const time = oscTime(b, 8);
    if (!Number.isFinite(time) || messages.some(m => m.args.some(x => typeof x === 'number' && !Number.isFinite(x)))) return null;
    return { time, messages };
  } catch (e) { return null; }
}
/**
 * A pretend UDP link carrying a tune: one note every `every` ms, each as an OSC bundle stamped with the time it
 * should sound, holding one message /note ,ii <seq> <pitch>. The link delays every packet by a different amount
 * (so some overtake others), loses a few, sends a few twice, and now and then delivers rubbish.
 * Gives { sent: [{ seq, time, pitch }], got: [{ at (ms it arrived), bytes }] in the order they arrived }.
 */
export function udpLink(seed = 1, { notes = 64, every = 125, base = 8, jitter = 30, loss = 0.05, twice = 0.08, rubbish = 0.06 } = {}) {
  const r = rf.rng(seed * 7919 + 11), sent = [], got = [];
  const scale = [57, 60, 62, 64, 67, 69, 72, 74];
  for (let seq = 0; seq < notes; seq++) {
    const time = 500 + seq * every, pitch = scale[Math.floor(r() * scale.length)];
    const bytes = oscBundle(time, [oscMessage('/note', 'ii', [seq, pitch])]);
    const lost = r() < loss, dup = r() < twice, d1 = base + jitter * r() * r() * 1.6, d2 = base + jitter * r() + 20 * r();
    sent.push({ seq, time, pitch, lost });
    if (!lost) got.push({ at: time - 20 + d1, bytes });             // it was sent 20 ms before it should sound
    if (!lost && dup) got.push({ at: time - 20 + d2, bytes: bytes.slice() });
    if (r() < rubbish) {
      const kind = Math.floor(r() * 4), junk = bytes.slice();
      if (kind === 0) got.push({ at: time - 10, bytes: junk.slice(0, 22) });                               // cut short
      else if (kind === 1) { new DataView(junk.buffer).setInt32(16, 4000); got.push({ at: time - 10, bytes: junk }); }   // a size that lies
      else if (kind === 2) got.push({ at: time - 10, bytes: Uint8Array.from({ length: 24 }, () => Math.floor(r() * 256)) });   // noise
      else got.push({ at: time - 10, bytes: oscMessage('/hello', 's', ['pilot']) });                       // sound OSC, but not a note
    }
  }
  got.sort((a, b) => a.at - b.at);
  return { sent, got };
}
/**
 * The reference player: read every packet that is sound, keep the first of each seq, play each `latency` ms after
 * its stamp, drop what arrives later than that. Gives the notes in the order they sound: [{ seq, pitch, at }].
 */
export function oscPlayer(got, latency = 40) {
  const seen = new Set(), out = [];
  for (const p of got) {
    const b = oscParse(p.bytes);
    if (!b || !b.messages) continue;
    for (const m of b.messages) {
      if (m.address !== '/note' || m.types !== 'ii') continue;
      const [seq, pitch] = m.args;
      if (seen.has(seq)) continue;
      const at = b.time + latency;
      if (p.at > at) continue;
      seen.add(seq); out.push({ seq, pitch, at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
