// circuit, "electronics by hand": the sums behind benches-hand.js and the lab steps of lessons-handmade.js.
// Batteries, coils, contact microphones, fingers, light, one-transistor stages, feedback, a whole instrument. No DOM.
import { rcCutoff, rcGain } from './elec.js';
import { hpGain } from './deep.js';
import { oscFreq } from '../cmos/sim.js';

const TAU = 2 * Math.PI;

// ------------------------------------------------------------------ batteries
/** ri: what the cell itself puts in the way, ohms (fresh, round numbers) */
export const CELLS = [
  { name: '9 V block', v: 9, ri: 2, mah: 500 },
  { name: 'four AA', v: 6, ri: 0.6, mah: 2000 },
  { name: 'LiPo', v: 3.7, ri: 0.05, mah: 1000 },
];
export const WIRE = 0.05;
/** a cell, a guard resistor in its lead, and whatever is across it */
export function cell({ kind = 0, load = 1800, guard = 0 }) {
  const b = CELLS[kind], i = b.v / (b.ri + guard + load), slip = b.v / (b.ri + guard + WIRE);
  return { kind, load, guard, name: b.name, volts: i * load, ma: i * 1000, heat: i * i * (b.ri + load), slipMa: slip * 1000, slipW: slip * slip * (b.ri + guard), hours: b.mah / (i * 1000) };
}
export const bodyMa = (volts, ohms) => volts / ohms * 1000;

// ------------------------------------------------------------------ coils, speakers, motors
/** peak volts in a coil: turns, area in square metres, field in tesla, hertz */
export const coilVolts = (turns, area, tesla, hz) => TAU * hz * turns * area * tesla;
export const FIELDS = [
  { name: 'mains transformer', hz: 50, tesla: 10e-6 },
  { name: 'small motor', hz: 300, tesla: 2e-6 },
  { name: 'laptop', hz: 1000, tesla: 0.4e-6 },
];
const HUM = 1.2e-6, HUM_FROM = 60;          // a room's stray 50 Hz field, arriving 60 degrees round from the source
export function field({ src = 0, turns = 1000, cm = 10, angle = 0, gain = 1 }) {
  const s = FIELDS[src], cos = a => Math.abs(Math.cos(a * Math.PI / 180)), area = 1e-4;
  const mv = coilVolts(turns, area, s.tesla * (10 / cm) ** 3, s.hz) * 1000 * cos(angle);
  const hum = coilVolts(turns, area, HUM, 50) * 1000 * cos(angle - HUM_FROM);
  const out = (mv + hum) * gain / 1000;
  return { src, turns, cm, angle, gain, name: s.name, hz: s.hz, mv, hum, ratio: mv / Math.max(hum, 1e-6), out, clipped: out > 3 };
}
export const stepUp = (volts, low, high) => volts * Math.sqrt(high / low);
export const motorHz = (rpm, bars) => rpm / 60 * bars * (bars % 2 ? 2 : 1);
/** two coils in the same hum, with their magnets opposite ways round */
export function twoCoils(n = 960, sr = 48000) {
  const a = [], b = [];
  for (let i = 0; i < n; i++) { const hum = Math.sin(TAU * 50 * i / sr), note = 0.1 * Math.sin(TAU * 400 * i / sr); a.push(hum + note); b.push(hum - note); }
  return { a, b };
}
/** how much of one frequency is in a list: its peak level */
export function levelOf(x, hz, sr = 48000) {
  let c = 0, s = 0;
  for (let i = 0; i < x.length; i++) { c += x[i] * Math.cos(TAU * hz * i / sr); s += x[i] * Math.sin(TAU * hz * i / sr); }
  return 2 * Math.hypot(c, s) / x.length;
}

// ------------------------------------------------------------------ contact microphones
export const DISC = 20e-9;                  // a 27 mm brass disc: about 20 nF, give or take a third
/** disc -> (buffer with gain) -> whatever it's plugged into. hit: the tap, in millivolts */
export function contact({ load = 10e3, buf = 0, rb = 1e6, gain = 1, hit = 60 }) {
  const sees = buf ? rb : load, g = buf ? gain : 1, fc = rcCutoff(sees, DISC), want = hit / 1000 * g;
  return { load, buf, rb, gain, hit, sees, g, fc, bass: hpGain(100, fc), want, out: Math.min(3, want), clipped: want > 3 };
}

// ------------------------------------------------------------------ a finger on a clock
export const TOY_C = 10e-9, NOBODY = 1e9;
export const parallel = (a, b) => a * b / (a + b);
/** where: 0 across the resistor, 1 in its place in series, 2 across the capacitor (a leak to ground) */
export function touch({ r = 100e3, finger = NOBODY, where = 0, stop = 0 }) {
  const path = finger + stop, base = oscFreq(r, TOY_C);
  let ohms = r, hz = base, state = 'runs';
  if (where === 0) { ohms = parallel(r, path); hz = oscFreq(ohms, TOY_C); }
  else if (where === 1) { ohms = finger === NOBODY ? r : r + path; hz = oscFreq(ohms, TOY_C); }
  else {
    ohms = parallel(r, path);
    const top = path / (r + path);          // the capacitor can only climb this far (a fraction of the supply)
    if (top <= 0.6) { hz = 0; state = 'stuck'; }
    else hz = 1 / (ohms * TOY_C * (Math.log((top - 0.4) / (top - 0.6)) + Math.log(1.5)));
  }
  if (ohms < 1000) { hz = 0; state = 'crashed'; }
  return { r, finger, where, stop, ohms, hz, base, times: hz / base, state };
}

// ------------------------------------------------------------------ light
export const ldr = lux => 10000 * (10 / lux) ** 0.7;
export const LIGHT_C = 100e-9;
export function sense({ lux = 100, ser = 0, par = NOBODY }) {
  const f = l => oscFreq(ser + parallel(par, ldr(l)), LIGHT_C);
  return { lux, ser, par, ohms: ldr(lux), hz: f(lux), dark: f(0.1), bright: f(1000) };
}
export const bestFixed = (dark, bright) => Math.sqrt(dark * bright);
/** a light sensor read 1000 times a second under a mains lamp: a level with 100 Hz on it */
export const lampReadings = (n = 200) => Array.from({ length: n }, (_, i) => 500 + 60 * Math.sin(TAU * 100 * i / 1000 + 0.4));
export const wobble = (x, from = 60) => { const y = x.slice(from); return Math.max(...y) - Math.min(...y); };

// ------------------------------------------------------------------ one JFET
export const FETS = [{ name: 'A', idss: 1, vp: -0.8 }, { name: 'B', idss: 3, vp: -2 }, { name: 'C', idss: 5, vp: -4 }];
const drainMa = (f, vgs) => (vgs <= f.vp ? 0 : f.idss * (1 - Math.min(vgs, 0.5) / f.vp) ** 2);
/** a common-source stage on 9 V, its source resistor bypassed by a big capacitor. amp: peak millivolts in */
export function stage({ fet = 1, rd = 1000, rs = 1000, amp = 50 }) {
  const f = FETS[fet];
  let lo = 0, hi = f.idss;                   // the current at which Id x Rs is the very voltage that lets Id through
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (drainMa(f, -m * rs / 1000) > m) lo = m; else hi = m; }
  const ma = lo, vs = ma * rs / 1000, low = Math.min(9, vs + 0.2), out = x => Math.max(low, 9 - drainMa(f, x - vs) * rd / 1000);
  const vd = out(0), wave = Array.from({ length: 256 }, (_, i) => out(amp / 1000 * Math.sin(TAU * i / 256)));
  const up = Math.max(...wave) - vd, down = vd - Math.min(...wave);
  const h = harmonics(i => wave[i] - vd), gain = h[0] / (amp / 1000);
  return { fet, rd, rs, amp, name: f.name, ma, vs, vd, wave, up, down, gain, h, dist: h[0] > 0 ? Math.hypot(...h.slice(1)) / h[0] : 1 };
}
/** the first eight harmonics of one cycle, given as a function of the sample number (256 a cycle) */
export function harmonics(at) {
  const x = Array.from({ length: 256 }, (_, i) => at(i));
  return Array.from({ length: 8 }, (_, k) => levelOf(x, k + 1, 256));
}
export function fuzzHarmonics(clip) {
  try { const h = harmonics(i => clip(3 * Math.sin(TAU * i / 256))); return h.every(Number.isFinite) ? h : null; } catch (e) { return null; }
}

// ------------------------------------------------------------------ feedback
const SR = 8000;
/** a loop: delay -> tone -> a coupling capacitor -> gain -> soft clipping -> back. Kicked once, then listened to for 1.2 s */
export function howl({ gain = 0.5, ms = 5, tone = 1000 }) {
  const n = Math.round(ms / 1000 * SR), line = new Float64Array(n), k = 1 - Math.exp(-TAU * tone / SR), a = 1 / (1 + TAU * 80 / SR), out = new Float32Array(SR * 1.2);
  let lp = 0, hp = 0, last = 0;
  for (let i = 0; i < out.length; i++) {
    lp += k * (line[i % n] - lp);
    hp = a * (hp + lp - last); last = lp;
    out[i] = Math.tanh(gain * hp + (i < 8 ? 0.2 : 0));
    line[i % n] = out[i];
  }
  const rms = (p, q) => { let s = 0; const A = Math.round(p * SR), B = Math.round(q * SR); for (let i = A; i < B; i++) s += out[i] ** 2; return Math.sqrt(s / (B - A)); };
  const early = rms(0.1, 0.3), late = rms(0.9, 1.1), drop = 20 * Math.log10(early / Math.max(late, 1e-12));
  const level = rms(1, 1.2) * Math.SQRT2, ring = level > 0.05 ? Infinity : 60 / (drop / 0.8);
  let up = 0; for (let i = SR; i < out.length; i++) if (out[i - 1] <= 0 && out[i] > 0) up++;
  return { gain, ms, tone, level, howls: level > 0.05, ring, hz: level > 0.05 ? up / 0.2 : 0, wave: out };
}
export const mixRow = (ins, row) => ins.reduce((s, x, i) => s + x * row[i], 0);
/**
 * A 3 x 3 matrix with two boxes on it. Rows are outputs, columns inputs.
 * ins: the guitar, box 1's output, box 2's output. outs: the speaker, box 1's input, box 2's input.
 * Box 1 is a delay with a dark tone, box 2 a mild fuzz. The guitar plays for half a second of the two.
 */
export function runMatrix(m, opts = {}) {
  const n = 160, line = new Float64Array(n), N = SR * 2, spk = new Float32Array(N);
  let lp = 0, b1 = 0, b2 = 0, dry = 0, top = 0;
  for (let i = 0; i < N; i++) {
    const g = i < SR / 2 ? 0.5 * Math.sin(TAU * 220 * i / SR) : 0, ins = [g, b1, b2];
    const o = m.map(r => mixRow(ins, r));
    spk[i] = o[0]; if (i < SR / 2) dry += (g * m[0][0]) ** 2;
    lp += 0.5 * (line[i % n] - lp); line[i % n] = Math.max(-4, Math.min(4, o[1])); b1 = lp; b2 = Math.tanh(1.5 * o[2]);
    if (i > SR * 1.7) top = Math.max(top, Math.abs(b1), Math.abs(b2));
  }
  const rms = (p, q) => { let s = 0; for (let i = p * SR; i < q * SR; i++) s += spk[Math.round(i)] ** 2; return Math.sqrt(s / ((q - p) * SR)); };
  return { dry: Math.sqrt(dry / (SR / 2)), sound: rms(0.1, 0.5), after: rms(0.6, 0.8), end: top, wave: opts.wave ? spk : null };
}

// ------------------------------------------------------------------ building
export const groundVolts = (ma, ohms, gain) => ma / 1000 * ohms * gain;
/** the reservoir that keeps the sag of a 100 Hz supply under `sag` volts */
export const reservoir = (ma, sag) => ma / 1000 * 0.01 / sag;
/** boards to beep: which points should be joined, and what the solder really did */
export const JOINS = [['battery+', 'pin8'], ['ground', 'pin4'], ['input', 'pin3'], ['output', 'pin1'], ['pin1', 'pin2']];
export const PADS = ['battery+', 'ground', 'input', 'output', 'pin1', 'pin2', 'pin3', 'pin4', 'pin8'];
export const BOARDS = {
  yours: [['battery+', 'pin8'], ['ground', 'pin4'], ['input', 'pin3'], ['output', 'pin1'], ['pin1', 'pin2'], ['pin3', 'pin4']],
  good: JOINS,
  other: [['battery+', 'pin8'], ['ground', 'pin4'], ['output', 'pin1'], ['pin1', 'pin2'], ['input', 'pin2']],
};
export function groups(joins) {
  const g = Object.fromEntries(PADS.map(p => [p, p]));
  for (const [a, b] of joins) { const from = g[a], to = g[b]; for (const p of PADS) if (g[p] === from) g[p] = to; }
  return g;
}
export const beeper = joins => { const g = groups(joins); return (a, b) => g[a] !== undefined && g[a] === g[b]; };
export function wrongPairs(joins) {
  const is = beeper(joins), should = beeper(JOINS), out = [];
  for (let i = 0; i < PADS.length; i++) for (let j = i + 1; j < PADS.length; j++) if (is(PADS[i], PADS[j]) !== should(PADS[i], PADS[j])) out.push([PADS[i], PADS[j]]);
  return out;
}

// ------------------------------------------------------------------ the whole instrument
export const LM386 = { ground: 4, supply: 6, input: 3, minus: 2, output: 5, bypass: 7 };
export const PACKS = { block: { name: '9 V block', mah: 500 }, six: { name: 'six AA', mah: 2000 } };
export const MOST = 2.8;                     // peak volts an LM386 on 9 V gives 8 ohms cleanly: about half a watt
/** disc -> buffer and gain (TL072) -> two diodes -> tone -> volume -> LM386 -> speaker */
export function instrument(d) {
  const low1 = rcCutoff(d.rin, DISC), pre = 1 + d.rf / d.r1, high = rcCutoff(d.toneR, d.toneC), low2 = rcCutoff(8, d.cout);
  const boxed = mv => { const x = Math.min(3, mv / 1000 * pre); return 0.6 * Math.tanh(x / 0.6); };
  const spk = mv => boxed(mv) * d.volume * d.amp, soft = spk(20), hard = spk(500);
  const out = Math.min(MOST, hard), idle = 7, ma = idle + 0.2 * out / (Math.PI * 8) * 1000, pack = PACKS[d.pack] || { mah: 0 };
  return { low1, low2, low: Math.max(low1, low2), high, pre, boxed: boxed(20), soft, hard, clipped: hard > MOST, watts: out * out / 16, ma, hours: pack.mah / ma };
}
export const instrumentGain = (d, hz) => hpGain(hz, rcCutoff(d.rin, DISC)) * rcGain(hz, rcCutoff(d.toneR, d.toneC)) * hpGain(hz, rcCutoff(8, d.cout));
