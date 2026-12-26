// radio, going deep: catching and repairing errors, and aeroplanes (Mode S / ADS-B). No page: the bench merges
// these into `rf`, the checks call them, node tests them (tests/radio-deep.test.mjs).
import * as rf from './rf.js';

const TAU = Math.PI * 2;
export const mod = (a, b) => ((a % b) + b) % b;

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

// ------------------------------------------------------------------ repairing errors: a convolutional code and Viterbi

/** the two bits sent for data bit b when the last two were s = 2 * last + the one before (the code called 7, 5) */
export const branch = (s, b) => [b ^ (s >> 1) ^ (s & 1), b ^ (s & 1)];
/** data -> twice as many bits. Two 0s on the end bring the encoder back to rest */
export function convolve2(data) {
  const out = []; let s = 0;
  for (const b of [...data, 0, 0]) { out.push(...branch(s, b)); s = 2 * b + (s >> 1); }
  return out;
}
/** the most likely data behind received values (above 0 = 1, below = 0; further from 0 = surer), after Andrew Viterbi, 1967 */
export function viterbi(r) {
  let cost = [0, 1e9, 1e9, 1e9]; const back = [];
  for (let k = 0; k + 1 < r.length; k += 2) {
    const next = [], from = [];
    for (let n = 0; n < 4; n++) {
      next[n] = Infinity;
      for (const s of [2 * (n & 1), 2 * (n & 1) + 1]) {
        const o = branch(s, n >> 1), c = cost[s] + (r[k] - (o[0] ? 1 : -1)) ** 2 + (r[k + 1] - (o[1] ? 1 : -1)) ** 2;
        if (c < next[n]) { next[n] = c; from[n] = s; }
      }
    }
    back.push(from); cost = next;
  }
  const out = [];
  for (let k = back.length - 1, s = 0; k >= 0; k--) { out.unshift(s >> 1); s = back[k][s]; }
  return out.slice(0, -2);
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
/** three aeroplanes that don't exist */
export const PLANES = [
  { icao: 'F00D01', name: 'WREN1', feet: 12400, lat: 51.3012, lon: 3.2101 },
  { icao: 'F00D02', name: 'HERON22', feet: 37000, lat: 51.8804, lon: -1.4417 },
  { icao: 'F00D03', name: 'SWIFT7', feet: 2850, lat: 50.9533, lon: 5.0702 },
];
/**
 * A few milliseconds of 1090 MHz: who, and both halves of where, from each plane, in mixed order. Then two messages
 * damaged on the way: one with a wrong address in it, one with a wrong height.
 */
export function sky(planes = PLANES, { noise = 0.03, seed = 61 } = {}) {
  const hexes = [], hurt = (hex, k) => hexOf(burst(bitsOf(hex), k, 1));
  for (const p of planes) hexes.push(positionMsg(p.icao, p.feet, p.lat, p.lon, 1));
  for (const p of planes) hexes.push(identMsg(p.icao, p.name));
  for (const p of planes) hexes.push(positionMsg(p.icao, p.feet, p.lat, p.lon, 0));
  hexes.push(hurt(identMsg(planes[0].icao, planes[0].name), 27), hurt(positionMsg(planes[1].icao, planes[1].feet, planes[1].lat, planes[1].lon, 0), 43));
  const r = rf.rng(seed); let at = 100;
  const messages = hexes.map(hex => { const x = { hex, at, amp: 0.4 + 0.6 * r() }; at += 260 + Math.floor(120 * r()); return x; });
  return ppm(messages, at + 60, noise, seed);
}
