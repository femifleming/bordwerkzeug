// The arithmetic of the equaliser: the shapes and their exact curves, impulse responses, imports. The formulas are those of
// Umleitung (engine/Dsp.h, Correction.h), so a setting sounds the same in both.
export const SHAPES = ['bell', 'low shelf', 'high shelf', 'low cut', 'high cut', 'notch', 'band pass', 'all-pass', 'tilt'];
export const TEN = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const THIRDS = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];
const SPREAD = { bass: [1, 1, 1, 0.5, 0, 0, 0, 0, 0, 0], mid: [0, 0, 0, 0.5, 1, 1, 0.5, 0, 0, 0], treble: [0, 0, 0, 0, 0, 0, 0.5, 1, 1, 1] };
export const PRESETS = { flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'bass boost': [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], 'bass cut': [-6, -5, -3, -1, 0, 0, 0, 0, 0, 0], 'treble boost': [0, 0, 0, 0, 0, 0, 1.5, 3, 4.5, 5], 'treble cut': [0, 0, 0, 0, 0, 0, -1.5, -3, -4.5, -6], vocal: [-3, -2, -1, 1, 3, 3.5, 3, 1, 0, -1], loudness: [6, 4, 0, -1, -2, -1, 0, 2, 4, 5], podcast: [-6, -3, 0, 1, 2, 3, 3, 2, 0, -2], acoustic: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1], electronic: [4.5, 4, 1, 0, -2, 1, 0.5, 1, 4, 5], rock: [5, 4, 3, 1, -1, -1, 1, 2.5, 3.5, 4.5], classical: [4.5, 3.5, 3, 2.5, -1.5, -1.5, 0, 2, 3, 3.5], 'late night': [-8, -6, -3, -1, 0, 1, 1, 0, -1, -2], 'laptop speakers': [0, 0, 2, 3, 1, 0, 0, 1, 2, 1] };
export const band = (shape = 0, freq = 1000, db = 0, q = 1, more = {}) => ({ shape, freq, db, q, on: true, slope: 24, kind: 0, ch: 0, ...more });
export const FLAT = () => ({ graphic: { on: true, g10: TEN.map(() => 0), g31: THIRDS.map(() => 0), basic: { bass: 0, mid: 0, treble: 0 }, use: 'basic' }, tone: { on: true, pre: 0, bands: [] }, room: { on: true, gain: 0, bands: [], name: '' }, speakers: { on: true, ch: [0, 1].map(() => ({ trim: 0, delay: 0, invert: false, mute: false })) }, phase: 'min', auto: true });

/** a band as sections in s, where 1 is its frequency: [b2, b1, b0, a2, a1, a0] */
export function sections(b) {
  const A = 10 ** (b.db / 40), s = Math.sqrt(A), q = Math.max(0.05, b.q);
  switch (b.shape) {
    case 0: return [[1, A / q, 1, 1, 1 / (A * q), 1]];
    case 1: return [[A, (A * s) / q, A * A, A, s / q, 1]];
    case 2: return [[A * A, (A * s) / q, A, 1, s / q, A]];
    case 5: return [[1, 0, 1, 1, 1 / q, 1]];
    case 6: return [[0, 1 / q, 0, 1, 1 / q, 1]];
    case 7: return [[1, -1 / q, 1, 1, 1 / q, 1]];
    case 8: return [[A, s / 0.5, 1, 1, s / 0.5, A]];
  }
  const low = b.shape === 3; let n = Math.max(1, Math.min(8, Math.round(b.slope / 6))), out = [];
  const butter = (n, own) => { const o = []; if (n & 1) o.push(low ? [0, 1, 0, 0, 1, 1] : [0, 0, 1, 0, 1, 1]); for (let k = 0; k < n >> 1; k++) { const Q = own ?? 1 / (2 * Math.cos((Math.PI * (2 * k + 1 + (n & 1))) / (2 * n))); o.push(low ? [1, 0, 0, 1, 1 / Q, 1] : [0, 0, 1, 1, 1 / Q, 1]); } return o; };
  if (b.kind) { n = Math.max(2, n + (n & 1)); const h = butter(n / 2); out = [...h, ...h]; } else out = butter(n, n === 2 ? q : undefined); return out;
}
/** response of the sections at f as [re, im] */
export function response(secs, f0, f) { const w = f / f0, w2 = w * w; let re = 1, im = 0; for (const [b2, b1, b0, a2, a1, a0] of secs) { const nr = b0 - b2 * w2, ni = b1 * w, dr = a0 - a2 * w2, di = a1 * w, d = dr * dr + di * di || 1e-30, r = (nr * dr + ni * di) / d, i = (ni * dr - nr * di) / d; [re, im] = [re * r - im * i, re * i + im * r]; } return [re, im]; }
const mag2 = (sec, w) => { const [r, i] = response([sec], 1, w); return r * r + i * i; };
export const bandDb = (b, f) => { let s = 0; const w = f / b.freq; for (const x of sections(b)) s += 10 * Math.log10(Math.max(1e-16, mag2(x, w))); return s; };

/** the same section as a digital filter whose curve follows the analogue one up to the top (Vicanek): [b0, b1, b2, a1, a2] */
export function matched(sec, f0, sr) {
  const T = (2 * Math.PI * f0) / sr, [b2, b1, b0, a2, a1, a0] = sec, top = sr / 2 / f0;
  if (!a2) { const p = Math.exp((-a0 / a1) * T), h0 = b0 / a0, hn = Math.sqrt(mag2(sec, top)), s = (1 - p) * h0, d = (1 + p) * hn; return [(s + d) / 2, (s - d) / 2, 0, -p, 0]; }
  const c = a1 / a2 / 2, w0 = a0 / a2, e = Math.exp(-c * T), y = w0 - c * c, r1 = -2 * e * (y >= 0 ? Math.cos(Math.sqrt(y) * T) : Math.cosh(Math.sqrt(-y) * T)), r2 = e * e; if (b2 === a2 && b1 === -a1 && b0 === a0) return [r2, r1, 1, r1, r2];
  const A0 = (1 + r1 + r2) ** 2, A1 = (1 - r1 + r2) ** 2, A2 = -4 * r2, at = Math.min(1, 0.98 * top), w = T * at, p1 = Math.sin(w / 2) ** 2, p0 = 1 - p1, p2 = 4 * p0 * p1;
  const B0 = mag2(sec, 0) * A0, B1 = mag2(sec, top) * A1, B2 = (mag2(sec, at) * (A0 * p0 + A1 * p1 + A2 * p2) - B0 * p0 - B1 * p1) / p2, u = Math.sqrt(B0), v = Math.sqrt(B1), W = 0.5 * (u + v), x = 0.5 * (W + Math.sqrt(Math.max(0, W * W + B2))); return [x, 0.5 * (u - v), W - x, r1, r2];
}
export const digitalDb = ([b0, b1, b2, a1, a2], f, sr) => { const w = (2 * Math.PI * f) / sr, c = Math.cos(w), s = Math.sin(w), C = Math.cos(2 * w), Z = Math.sin(2 * w); return 10 * Math.log10(Math.max(1e-16, ((b0 + b1 * c + b2 * C) ** 2 + (b1 * s + b2 * Z) ** 2) / ((1 + a1 * c + a2 * C) ** 2 + (a1 * s + a2 * Z) ** 2))); };

/** gains of the bells so that the curve goes through every fader; neighbours overlap, so they are solved together */
export function graphic(want) {
  const f = want.length === 31 ? THIRDS : TEN, q = want.length === 31 ? 4.318 : 1.414, n = f.length, g = [...want]; if (want.every((x) => !x)) return [];
  for (let it = 0; it < 8; it++) {
    const M = f.map((x, i) => { let s = 0; const row = f.map((y, j) => { const b = band(0, y, g[j], q), v = bandDb(b, x); s += v; b.db += 0.01; return (bandDb(b, x) - v) / 0.01; }); return [...row, want[i] - s]; }); if (Math.max(...M.map((r) => Math.abs(r[n]))) < 1e-4) break;
    for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; for (let k = i + 1; k < n; k++) { const t = M[k][i] / M[i][i]; if (t) for (let j = i; j <= n; j++) M[k][j] -= t * M[i][j]; } }
    for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * M[j][n]; M[i][n] = s / M[i][i]; g[i] = Math.max(-48, Math.min(48, g[i] + M[i][n])); }
  }
  return f.map((x, i) => band(0, x, g[i], q));
}
/** the faders that are in force: the three basic knobs are laid over the ten bands */
export const faders = (g) => (g.use === '31' ? g.g31 : g.use === '10' ? g.g10 : TEN.map((_, i) => Math.max(-12, Math.min(12, ['bass', 'mid', 'treble'].reduce((s, k) => s + SPREAD[k][i] * g.basic[k], 0)))));
/** ten values read at the thirds, along the logarithm of the frequency */
export const toThirds = (ten) => THIRDS.map((f) => { const x = Math.max(0, Math.min(9, Math.log2(f / 32))), i = Math.min(8, x | 0); return Math.round((ten[i] + (ten[i + 1] - ten[i]) * (x - i)) * 10) / 10; });

/** everything that is on, for one channel: {bands, gain (dB)} */
export function chain(e, ch) {
  const mine = (l) => l.filter((b) => b.on && (!b.ch || b.ch === ch + 1)), bands = []; let gain = 0;
  if (e.graphic.on) bands.push(...graphic(faders(e.graphic))); if (e.tone.on) { bands.push(...mine(e.tone.bands)); gain += e.tone.pre; } if (e.room.on) { bands.push(...mine(e.room.bands)); gain += e.room.gain; } return { bands, gain };
}
export const chainDb = (c, f) => c.bands.reduce((s, b) => s + bandDb(b, f), c.gain);
const GRID = Array.from({ length: 480 }, (_, i) => 20 * 1000 ** (i / 479)), K = GRID.map((f) => { const h = f ** 2 / (f * f + 38.1 ** 2), s = 1 + (10 ** 0.4 - 1) / (1 + (1682 / f) ** 2); return h * h * s; });
/** highest point of both channels in dB, and how much louder music gets on average (pink noise through a K weighting) */
export function levels(e) { let peak = -200, on = 0, off = 0; for (const ch of [0, 1]) { const c = chain(e, ch), s = e.speakers.on ? e.speakers.ch[ch] : null, t = s ? (s.mute ? -200 : s.trim) : 0; GRID.forEach((f, i) => { const d = chainDb(c, f) + t; if (d > peak) peak = d; on += K[i] * 10 ** (d / 10); off += K[i]; }); } return { peak, loud: 10 * Math.log10(Math.max(1e-12, on / off)) }; }

// ---- impulse responses
export function fft(re, im, back) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, a = ((back ? 2 : -2) * Math.PI) / s, C = new Float64Array(h), S = new Float64Array(h); for (let k = 0; k < h; k++) { C[k] = Math.cos(a * k); S[k] = Math.sin(a * k); } for (let i = 0; i < n; i += s) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, x = re[q] * C[k] - im[q] * S[k], y = re[q] * S[k] + im[q] * C[k]; re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** the response of a channel as n/2 samples. linear: same delay for every frequency; else the shortest there is. extra: {gain dB, delay samples, invert, mute}; lag: samples added so that a delay between two samples keeps its first ripples; light: only the extras */
export function impulse(c, sr, { n = 65536, linear = false, extra = {}, lag = 0, light = false } = {}) {
  const re = new Float64Array(n), im = new Float64Array(n), h = n >> 1, out = new Float32Array(h), g = c.gain + (extra.gain || 0), bands = light ? [] : c.bands, ap = bands.filter((b) => b.shape === 7), rest = bands.filter((b) => b.shape !== 7), L = Math.log(10) / 20;
  if (rest.length) {
    const pre = rest.map((b) => [b.freq, sections(b)]); for (let i = 0; i <= h; i++) { const f = Math.max(0.1, (i * sr) / n); let p = 1; for (const [f0, s] of pre) for (const x of s) p *= Math.max(1e-16, mag2(x, f / f0)); re[i] = re[(n - i) % n] = Math.log(Math.max(1e-7, Math.sqrt(p))); }
    if (!linear) { fft(re, im, true); for (let i = 1; i < h; i++) { re[i] *= 2; re[n - i] = 0; } im.fill(0); fft(re, im); }
  }
  const bent = linear && !light, shift = (extra.delay || 0) + lag + (bent ? h >> 1 : 0), aps = ap.map((b) => [b.freq, sections(b)]);
  for (let i = 0; i <= h; i++) { let ph = im[i] - (2 * Math.PI * i * shift) / n; for (const [f0, s] of aps) { const [r, m] = response(s, f0, Math.max(0.1, (i * sr) / n)); ph += Math.atan2(m, r); } const a = Math.exp(re[i] + g * L) * (extra.mute ? 0 : extra.invert ? -1 : 1); re[i] = a * Math.cos(ph); im[i] = i % h ? a * Math.sin(ph) : 0; if (i % h) { re[n - i] = re[i]; im[n - i] = -im[i]; } }
  fft(re, im, true); const fade = h >> 3; for (let i = 0; i < h; i++) out[i] = re[i] * (i > h - fade ? 0.5 + 0.5 * Math.cos((Math.PI * (i - h + fade)) / fade) : 1); if (bent) for (let i = 0; i < fade; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade); return out;
}

/** reads the filter texts of Room EQ Wizard, Equalizer APO and AutoEQ: {pre, bands, read, skipped} */
export function parseFilters(text) {
  let pre = 0, ch = 0, read = 0, skipped = 0; const bands = [];
  for (const line of text.split(/\r?\n/)) {
    let m; if ((m = line.match(/^\s*preamp:\s*([-+\d.]+)/i))) { pre = +m[1] || 0; continue; } if ((m = line.match(/^\s*channel:\s*(\S+)/i))) { ch = /^(l|1)$/i.test(m[1]) ? 1 : /^(r|2)$/i.test(m[1]) ? 2 : 0; continue; }
    if (!(m = line.match(/^\s*filter\s*\d*:\s*(on|off)\s+(\S+)(.*)$/i)) || /off/i.test(m[1])) continue; const type = m[2].toUpperCase(), rest = m[3], num = (re) => { const x = rest.match(re); return x ? +x[1].replace(',', '.') : NaN; };
    const f = num(/fc\s+([\d.,]+)/i), g = num(/gain\s+([-+\d.,]+)/i) || 0, bw = num(/bw\s+oct\s+([\d.,]+)/i); let q = num(/\bq\s+([\d.,]+)/i); if (!(q > 0) && bw > 0) q = Math.sqrt(2 ** bw) / (2 ** bw - 1);
    const shelf = type.includes('6') ? 0.5 : Math.SQRT1_2, shape = [/^(PK|PEQ|MODAL)/, /^LS/, /^HS/, /^HP/, /^LP/, /^NO/, /^BP/, /^AP/].findIndex((r) => r.test(type));
    if (shape < 0 || !(f > 0) || f > 24000 || Math.abs(g) > 48) { skipped++; continue; } read++; bands.push(band(shape, f, g, q > 0 ? q : shape === 0 ? 1 : shape < 3 ? shelf : Math.SQRT1_2, { ch, slope: 12 }));
  }
  return { pre, bands, read, skipped };
}
