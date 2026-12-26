// amps: the simulator. Waveforms worked out from models of the parts: transistors, MOSFETs, tubes, an output
// transformer, a supply, a loudspeaker. No DOM, so node tests can compare it with the data sheets.
// Everything is in volts, amps, ohms, watts, hertz, degrees Celsius. Waves are one cycle of N samples.
export const N = 256;
const { PI, sin, cos, sqrt, log, exp, atan, tanh, abs, min, max, floor, hypot } = Math;
const TAU = 2 * PI;

// ------------------------------------------------------------------ measuring a wave
export const sine = (amp = 1, n = N) => Array.from({ length: n }, (_, i) => amp * sin(TAU * i / n));
export const mean = w => w.reduce((a, b) => a + b, 0) / w.length;
export const rms = w => sqrt(w.reduce((a, b) => a + b * b, 0) / w.length);
export const peak = w => w.reduce((a, b) => max(a, abs(b)), 0);
export const dB = ratio => 20 * Math.log10(ratio);
/** peak size of harmonic 0 (the DC), 1 (the note itself), 2, 3 ... of one cycle */
export function harmonics(w, count = 10) {
  const out = [];
  for (let k = 0; k <= count; k++) {
    let a = 0, b = 0;
    for (let i = 0; i < w.length; i++) { a += w[i] * cos(TAU * k * i / w.length); b += w[i] * sin(TAU * k * i / w.length); }
    out.push(hypot(a, b) * (k ? 2 : 1) / w.length);
  }
  return out;
}
/** total harmonic distortion in percent, harmonics 2 to 40 against the first */
export function thd(w) { const h = harmonics(w, 40); return 100 * sqrt(h.slice(2).reduce((a, b) => a + b * b, 0)) / h[1]; }
/** find x in lo..hi where f crosses zero; f must fall as x grows */
export function solve(f, lo, hi, turns = 44) { for (let i = 0; i < turns; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; } return (lo + hi) / 2; }

// ------------------------------------------------------------------ transistors
/** thermal voltage kT/q */
export const vt = (temp = 25) => 8.617e-5 * (temp + 273.15);
/** a big audio transistor: about 0.6 V at 100 mA and 25 C, 2 mV less for every degree */
const VBE0 = 0.6, I0 = 0.1;
export const vbe = (amps, temp = 25) => VBE0 - 0.002 * (temp - 25) + vt(temp) * log(max(amps, 1e-12) / I0);
export const bjt = (v, temp = 25) => I0 * exp(min(60, (v - VBE0 + 0.002 * (temp - 25)) / vt(temp)));
/** a switching MOSFET used in an output stage: nothing below 3.5 V, then a square law. 7 S at 12 A, like an IRFP240 */
const K = 2;
export const mosfet = v => (v > 3.5 ? K / 2 * (v - 3.5) ** 2 : 0);
/** the same MOSFET with its drain voltage counted: below the knee the current falls away */
export const fet = (vds, vgs) => { const u = vgs - 3.5; return u <= 0 || vds <= 0 ? 0 : vds < u ? K * (u * vds - vds * vds / 2) : K / 2 * u * u; };
/** current in one half of an output stage: the drive has to cover the junction and the emitter resistor */
function half(v, re, temp, device) {
  if (device === 'mosfet') { const u = v - 3.5; if (u <= 0) return 0; if (!re) return mosfet(v); const s = (-1 + sqrt(1 + 2 * K * re * u)) / (K * re); return K / 2 * s * s; }
  if (!re) return min(bjt(v, temp), 1e4);
  const V = vt(temp), a = v - VBE0 + 0.002 * (temp - 25);           // re*i + V ln(i/I0) = a, by Newton in u = ln i
  let u = a / V > 3 ? log(max(a / re, 1e-9)) : a / V + log(I0);
  u = min(u, a / V + log(I0));
  for (let k = 0; k < 40; k++) { const i = exp(u), d = (re * i + V * (u - log(I0)) - a) / (re * i + V); u -= max(-3, min(3, d)); if (abs(d) < 1e-12) break; }
  return exp(u);
}

/**
 * Two followers, one that pushes and one that pulls. `bias` is the voltage between their two inputs, `amp` the peak
 * drive. With `gain` it sits in a feedback loop: open-loop gain `gain`, closed-loop gain `closed`, and `amp` is
 * still the peak output asked for.
 */
export function outputStage({ supply = 30, load = 8, bias = 1.2, re = 0.22, amp = 20, temp = 25, device = 'bjt', gain = 0, closed = 20, lose = 1.5 } = {}) {
  const top = supply - lose;
  const up = d => half(d + bias / 2, re, temp, device), down = d => half(bias / 2 - d, re, temp, device);
  // what drive (relative to the output) gives this load current
  const need = i => solve(d => i - (up(d) - down(d)), -supply, supply, 60);
  const vin = sine(amp), out = [], iu = [], id = [];
  const follow = v => solve(vo => up(v - vo) - down(v - vo) - vo / load, -supply, supply);
  for (const v of vin) {
    let vo;
    if (gain) { vo = solve(o => gain * (v / closed - o / closed) - need(o / load) - o, -top, top, 46); }
    else vo = max(-top, min(top, follow(v)));
    out.push(vo);
    const clipped = abs(vo) >= top - 1e-6, d = need(vo / load);
    iu.push(clipped ? max(0, vo / load) : up(d)); id.push(clipped ? max(0, -vo / load) : down(d));
  }
  const pOut = rms(out) ** 2 / load, pIn = supply * (mean(iu) + mean(id));
  return { drive: vin, out, up: iu, down: id, supply, load, pOut, pIn, heat: pIn - pOut, efficiency: pIn ? 100 * pOut / pIn : 0, thd: thd(out), harm: harmonics(out, 9), idle: up(0), gain: harmonics(out, 1)[1] / amp, clipped: peak(out) >= top - 1e-6 };
}

/** one follower standing on a constant current: the simplest class A */
export function follower({ supply = 15, load = 8, idle = 1, amp = 5, temp = 25 } = {}) {
  const drive = sine(amp), out = [], iu = [];
  for (const v of drive) {
    const vo = max(-supply + 1, min(supply - 1, solve(o => bjt(v + vbe(idle, temp) - o, temp) - idle - o / load, -supply, supply)));
    const o = max(vo, -idle * load);
    out.push(o); iu.push(idle + o / load);
  }
  const pOut = rms(out) ** 2 / load, pIn = 2 * supply * idle + supply * (mean(iu) - idle);
  return { drive, out, up: iu, pOut, pIn, heat: pIn - pOut, efficiency: 100 * pOut / pIn, thd: thd(out), harm: harmonics(out, 9) };
}

/** a tuned stage: a device that conducts for `angle` degrees of each cycle, with or without a resonant circuit after it */
export function classC({ angle = 120, tuned = true, q = 20 } = {}) {
  const c = cos(angle / 2 * PI / 180), i = Array.from({ length: N }, (_, k) => max(0, (sin(TAU * k / N) - c) / (1 - c))), h = harmonics(i, 40);
  // the tuned circuit passes harmonic 1 and turns the others down by about q (k - 1/k)
  const out = tuned ? i.map((_, k) => { let s = 0; for (let m = 1; m <= 40; m++) s += h[m] / hypot(1, m === 1 ? 0 : q * (m - 1 / m)) * cos(TAU * m * (k - N / 4) / N) * (m === 1 ? 1 : Math.sign(h1sign(i, m))); return s; }) : i.map(x => x - h[0]);
  return { current: i, out, thd: thd(out), efficiency: tuned ? 100 * h[1] / (2 * h[0]) : 0, dc: h[0], harm: h.slice(0, 10) };
}
function h1sign(w, k) { let a = 0; for (let i = 0; i < w.length; i++) a += w[i] * cos(TAU * k * (i - N / 4) / N); return a; }

/** a long-tailed pair: two transistors sharing one tail current; the difference out for a difference in */
export const pair = (v, tail = 2e-3, re = 0, temp = 25) => {
  if (!re) return tail * tanh(v / (2 * vt(temp)));
  const V = vt(temp);                                               // i1 - i2 = d: v = d re + V ln((tail + d) / (tail - d))
  return solve(d => v - d * re - V * log((tail + d) / (tail - d)), -tail * (1 - 1e-12), tail * (1 - 1e-12), 60);
};

// ------------------------------------------------------------------ tubes (Norman Koren's equations)
// 12AX7, 12AU7, KT88: Koren's published numbers. 300B, 6V6, EL34: fitted for this app to points in the data sheets.
export const TUBES = {
  '12AX7': { mu: 100, ex: 1.4, kg1: 1060, kp: 600, kvb: 300, maxP: 1, maxV: 300 },
  '12AU7': { mu: 21.5, ex: 1.3, kg1: 1180, kp: 84, kvb: 300, maxP: 2.75, maxV: 300 },
  '300B': { mu: 4.1055, ex: 1.43795, kg1: 1410.47, kp: 37.734, kvb: 299.09, maxP: 36, maxV: 400 },
  '6V6': { mu: 9.809, ex: 1.26756, kg1: 1774.65, kp: 57.088, kvb: 14, kg2: 4500, maxP: 14, maxV: 350, pentode: true },
  EL34: { mu: 11, ex: 1.2374, kg1: 476.6, kp: 80.64, kvb: 20, kg2: 4200, maxP: 25, maxV: 800, pentode: true },
  KT88: { mu: 8.8, ex: 1.35, kg1: 730, kp: 32, kvb: 16, kg2: 4200, maxP: 42, maxV: 800, pentode: true },
};
const soft = (kp, x) => { const a = kp * x; return a > 60 ? a : log(1 + exp(a)); };
/** plate current in amps: plate volts, grid volts and (for a pentode) screen volts, all measured from the cathode */
export function tube(name, vp, vg, vs) {
  const t = TUBES[name]; if (!t) throw new Error(`no tube called ${name}: try ${Object.keys(TUBES).join(', ')}`);
  if (vp <= 0) return 0;
  if (!t.pentode || vs === undefined) {                             // a triode, or a pentode with its screen tied to the plate
    if (t.pentode) return pent(t, vp, vg, vp) + screenOf(t, vg, vp);
    return 2 * (vp / t.kp * soft(t.kp, 1 / t.mu + vg / sqrt(t.kvb + vp * vp))) ** t.ex / t.kg1;
  }
  return pent(t, vp, vg, vs);
}
const pent = (t, vp, vg, vs) => (vs <= 0 ? 0 : 2 * (vs / t.kp * soft(t.kp, 1 / t.mu + vg / vs)) ** t.ex / t.kg1 * atan(vp / t.kvb));
const screenOf = (t, vg, vs) => (vs <= 0 ? 0 : (vs / t.kp * soft(t.kp, 1 / t.mu + vg / vs)) ** t.ex / t.kg2);
export const screen = (name, vg, vs) => screenOf(TUBES[name], vg, vs);
/** gm (amps per volt), rp (ohms) and mu at one point */
export function smallSignal(name, vp, vg, vs) {
  const f = (p, g) => tube(name, p, g, vs), gm = (f(vp, vg + 0.05) - f(vp, vg - 0.05)) / 0.1, rp = 1 / ((f(vp + 0.5, vg) - f(vp - 0.5, vg)));
  return { gm, rp, mu: gm * rp };
}
/** a family of curves for a picture: [{ name, x: volts, y: mA }] */
export const curves = (name, grids, vmax, vs) => grids.map(g => { const x = Array.from({ length: 60 }, (_, i) => vmax * i / 59); return { name: g + ' V', x, y: x.map(v => tube(name, v, g, vs) * 1000) }; });

/** resistor-loaded triode stage with a cathode resistor. `rk` with `bypass` is bridged by a big capacitor. `leak`: volts that reach the grid by mistake */
export function triodeStage({ tube: name = '12AX7', supply = 300, rp = 100e3, rk = 1500, bypass = true, amp = 1, load = 1e6, leak = 0 } = {}) {
  const iq = solve(i => tube(name, supply - i * (rp + rk), leak - i * rk) - i, 0, supply / (rp + rk));
  const vk = iq * rk, vpq = supply - iq * rp, rac = rp * load / (rp + load), drive = sine(amp), plate = [], cur = [];
  for (const v of drive) {
    // the grid can't go above the cathode: it starts to draw current, and the source gives way
    const g = i => min(0, leak + v - (bypass ? vk : vk + (i - iq) * rk));
    const i = solve(i => tube(name, vpq - (i - iq) * rac - (bypass ? vk : vk + (i - iq) * rk), g(i)) - i, 0, 1);
    cur.push(i); plate.push(vpq - (i - iq) * rac);
  }
  const out = plate.map(v => v - vpq), ss = smallSignal(name, vpq - vk, leak - vk);
  return { idle: iq, vk, vp: vpq, heat: (vpq - vk) * iq, drive, out, plate, current: cur, gain: harmonics(out, 1)[1] / amp, thd: thd(out), harm: harmonics(out, 9), ...ss };
}

/** one output tube and a transformer: the plate rests at `plate` volts and can swing above it */
export function singleEnded({ tube: name = '300B', plate = 350, grid = -74, load = 4000, amp = 74, screen: vs, ul = 0 } = {}) {
  const p = TUBES[name].pentode && vs === undefined && !ul ? undefined : vs, sc = v => (ul ? (p ?? plate) + ul * (v - plate) : p);
  const iq = tube(name, plate, grid, sc(plate)), drive = sine(amp); let idc = iq, cur, volts;
  for (let k = 0; k < 12; k++) {                                    // the average current moves with the signal: find where it settles
    cur = drive.map(v => solve(i => { const vp = plate - (i - idc) * load; return tube(name, vp, min(0, grid + v), sc(vp)) - i; }, 0, 2));
    const next = mean(cur); if (abs(next - idc) < 1e-7) break; idc = next;
  }
  volts = cur.map(i => plate - (i - idc) * load);
  const out = cur.map(i => (i - idc) * load), pOut = rms(out) ** 2 / load, pIn = plate * idc;
  return { idle: iq, average: idc, drive, out, volts, current: cur, pOut, pIn, heat: pIn - pOut, idleHeat: plate * iq, efficiency: 100 * pOut / pIn, thd: thd(out), harm: harmonics(out, 9), ...smallSignal(name, plate, grid, sc(plate)) };
}

/** two output tubes and a centre-tapped transformer. `load` is plate to plate. ul: how much of the plate swing the screen gets (0 pentode, 0.43 ultralinear, 1 triode) */
export function pushPull({ tube: name = 'EL34', plate = 400, screen: vs, grid = -36, load = 3400, amp = 36, ul = 0, match = 1 } = {}) {
  const pentode = TUBES[name].pentode, s0 = vs ?? plate, sc = v => (pentode ? s0 + ul * (v - plate) : undefined), drive = sine(amp), a = [], b = [], out = [];
  const at = v => { const f = x => { const v1 = plate - x, v2 = plate + x; return tube(name, v1, min(0, grid + v), sc(v1)) - match * tube(name, v2, min(0, grid - v), sc(v2)) - 4 * x / load; }; return solve(f, -plate, plate); };
  for (const v of drive) { const x = at(v); a.push(tube(name, plate - x, min(0, grid + v), sc(plate - x))); b.push(match * tube(name, plate + x, min(0, grid - v), sc(plate + x))); out.push(2 * x); }
  const pOut = rms(out) ** 2 / load, sup = plate * (mean(a) + mean(b)), idle = tube(name, plate, grid, sc(plate));
  // output resistance plate to plate, from a small push at rest
  const d = 1, i1 = tube(name, plate - d, grid, sc(plate - d)) - tube(name, plate + d, grid, sc(plate + d));
  return { idle, idleHeat: plate * idle, drive, out, up: a, down: b, pOut, pIn: sup, heat: (sup - pOut) / 2, efficiency: 100 * pOut / sup, thd: thd(out), harm: harmonics(out, 9), rout: 4 * d / -i1 };
}

/** size of the signal through an output transformer at f: primary inductance lp takes the bass, leakage inductance the treble. source and load in ohms at the primary */
export function transformer(f, { lp = 20, leak = 0.02, source = 1000, load = 4000 } = {}) {
  const w = TAU * f, rp = source * load / (source + load), low = w * lp / rp, high = w * leak / (source + load);
  return low / hypot(1, low) / hypot(1, high);
}

// ------------------------------------------------------------------ the supply
/**
 * Mains transformer, full-wave rectifier, reservoir capacitor. vac: rms volts of one winding (half of a centre-tapped one).
 * kind 'silicon' drops 0.8 V, 'tube' follows a big rectifier tube (17 V at 225 mA). An LC filter may follow.
 */
export function supply({ vac = 28, farads = 10e-3, amps = 1, ohms = 0.5, kind = 'silicon', hz = 50, choke = 0, farads2 = 0 } = {}) {
  const dt = 1 / (hz * 1000), cycles = max(12, Math.ceil(12 * ohms * farads * hz) + (choke ? 40 : 0)), n = cycles * 1000, pv = 0.225 / 17 ** 1.5;
  let v = vac * sqrt(2) * 0.9, i2 = amps, v2 = v; const wave = [], cur = [], after = [];
  for (let k = 0; k < n; k++) {
    const e = abs(sin(TAU * hz * k * dt)) * vac * sqrt(2); let i = 0;
    if (kind === 'tube') { if (e > v) i = solve(i => e - v - i * ohms - (i / pv) ** (2 / 3), 0, 20, 30); } else i = max(0, (e - 0.8 - v) / max(ohms, 1e-3));
    v += (i - (choke ? i2 : amps)) * dt / farads; if (v < 0) v = 0;
    if (choke) { i2 = max(0, i2 + (v - v2 - i2 * 2 * sqrt(choke)) * dt / choke); v2 += (i2 - amps) * dt / farads2; }
    if (k >= n - 2000) { wave.push(v); cur.push(i); after.push(v2); }
  }
  const o = choke ? after : wave;
  return { wave, after: o, current: cur, dc: mean(o), ripple: max(...o) - min(...o), low: min(...o), firstRipple: max(...wave) - min(...wave), peakCurrent: max(...cur) };
}
/** seconds until a charged capacitor has fallen to `safe` volts through a resistor */
export const bleed = (volts, farads, ohms, safe = 50) => ohms * farads * log(volts / safe);

// ------------------------------------------------------------------ the loudspeaker
/** impedance of a driver in a closed box at f: { ohms, phase (degrees), re, im } */
export function speaker(f, { r = 6, fs = 45, qms = 4, qes = 0.5, le = 0.4e-3 } = {}) {
  const peakR = r * qms / qes, x = qms * (f / fs - fs / f), d = 1 + x * x, re = r + peakR / d, im = TAU * f * le - peakR * x / d;
  return { ohms: hypot(re, im), phase: Math.atan2(im, re) * 180 / PI, re, im };
}
/** level in dB at the speaker's terminals, compared with a perfect amplifier, for an output resistance */
export function level(f, rout, spk) { const z = speaker(f, spk); return dB(z.ohms / hypot(z.re + rout, z.im)); }

// ------------------------------------------------------------------ the loop
/** open-loop gain at f. a0: gain at DC; p1: the compensation pole; p2, p3: poles nobody asked for */
export function openLoop(f, { a0 = 1e5, p1 = 20, p2 = 2e6, p3 = 1e7 } = {}) {
  return { gain: a0 / hypot(1, f / p1) / hypot(1, f / p2) / hypot(1, f / p3), phase: -(atan(f / p1) + atan(f / p2) + atan(f / p3)) * 180 / PI };
}
/** the pole a capacitive load makes with the amplifier's own output resistance */
export const loadPole = (ro, farads) => 1 / (TAU * ro * farads);
/** where the loop gain reaches 1, and how many degrees are left before 180 */
export function margin({ closed = 20, ...o } = {}) {
  let lo = 0, hi = 9;                                               // log10 of hertz
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (openLoop(10 ** m, o).gain / closed > 1) lo = m; else hi = m; }
  const f = 10 ** lo; return { hz: f, phase: 180 + openLoop(f, o).phase };
}
/** a small step through the closed loop: { t (us), v (1 = where it should settle), overshoot (percent), rings } */
export function step({ closed = 20, a0 = 1e5, p1 = 20, p2 = 2e6, p3 = 1e7 } = {}, micro = 4) {
  const n = 400, sub = max(20, Math.ceil(micro * 1e-6 / n * TAU * max(p2, p3) * 8)), dt = micro * 1e-6 / n / sub, t = [], v = []; let x = 0, y = 0, z = 0;
  for (let k = 0; k < n; k++) { t.push(k * micro / n); v.push(z); for (let s = 0; s < sub; s++) { x += dt * TAU * p1 * (a0 / closed * (1 - z) - x); y += dt * TAU * p2 * (x - y); z += dt * TAU * p3 * (y - z); if (abs(z) > 10) z = 10 * Math.sign(z); } }
  const last = v.slice(300), swing = max(...last) - min(...last);
  return { t, v, overshoot: max(0, (max(...v) - 1) * 100), rings: swing > 0.2 };
}
/** play two tones through a function volts -> volts, and measure what comes out at a list of frequencies (20 Hz steps) */
export function twoTone(f, f1, f2, a1, a2, ask) {
  const sr = 384000, n = 19200, y = []; for (let k = 0; k < n; k++) y.push(f(a1 * sin(TAU * f1 * k / sr) + a2 * sin(TAU * f2 * k / sr)));
  return ask.map(q => { let a = 0, b = 0; for (let k = 0; k < n; k++) { a += y[k] * cos(TAU * q * k / sr); b += y[k] * sin(TAU * q * k / sr); } return 2 * hypot(a, b) / n; });
}

// ------------------------------------------------------------------ class D
/** gain of the coil and capacitor after a class D stage, into a load */
export function lcFilter(f, { L = 10e-6, C = 1e-6, load = 4 } = {}) { const w = TAU * f; return 1 / hypot(1 - w * w * L * C, w * L / load); }
/** one cycle of a tone as pulses, and after the filter. depth 0..1, dead: seconds in which neither switch is on */
export function classD({ supply: vs = 30, hz = 10000, carrier = 400000, depth = 0.6, L = 10e-6, C = 1e-6, load = 4, dead = 0 } = {}) {
  const m = Math.round(carrier / hz), per = 200, n = m * per, dt = 1 / hz / n, pulses = [], out = [], coil = []; let i = 0, v = 0, d = 0;
  for (let c = 0; c < 3; c++) for (let k = 0; k < n; k++) {
    const ph = (k % per) / per, tri = 4 * abs(ph - 0.5) - 1;
    if (k % per === 0) d = depth * sin(TAU * k / n);
    let s = d > tri ? vs : -vs;
    // while both switches are off the coil's own current decides, through the diodes
    if (dead) { const edge = abs(d - tri) * per * dt / 4; if (edge < dead / 2) s = i > 0 ? -vs : vs; }
    i += (s - v) / L * dt; v += (i - v / load) / C * dt;
    if (c === 2) { pulses.push(s); out.push(v); coil.push(i); }
  }
  const h = harmonics(out, 9), ripple = harmonics(out, m)[m];
  return { pulses, out, coil, harm: h, thd: 100 * sqrt(h.slice(2).reduce((a, b) => a + b * b, 0)) / h[1], ripple, level: h[1] };
}

// ------------------------------------------------------------------ noise and heat
/** the hiss of a resistor, volts rms */
export const hiss = (ohms, band = 20000, temp = 25) => sqrt(4 * 1.380649e-23 * (temp + 273.15) * ohms * band);
/** watts in through resistances in a row: how hot is the junction */
export const junction = (watts, path, ambient = 25) => ambient + watts * path.reduce((a, b) => a + b, 0);

/** warm an output stage up, second by second: idle current heats the junction, heat lowers Vbe, lower Vbe is more current. track: how much of the heat the bias maker feels, 0..1 */
export function warmUp({ supply: vs = 40, bias = 1.2, re = 0.22, track = 0, toSink = 1.2, sink = 2, seconds = 300, ambient = 25 } = {}) {
  let tj = ambient, ts = ambient; const t = [], amps = [], temp = []; let burnt = false;
  for (let k = 0; k <= seconds; k++) {
    const b = bias - 0.004 * track * (ts - 25), i = min(20, half(b / 2, re, tj, 'bjt')), p = vs * i;          // one device
    if (k % 2 === 0) { t.push(k); amps.push(i); temp.push(tj); }
    const goal = ts + p * toSink; tj += (goal - tj) * 0.6; ts += (2 * p - (ts - ambient) / sink) / 120;
    if (tj > 200) { burnt = true; break; }
  }
  return { t, amps, temp, burnt, final: amps[amps.length - 1], hot: temp[temp.length - 1] };
}
