// circuit, the deep chapter: the arithmetic behind the analog edge of a digital instrument.
// No DOM anywhere in this file, so node tests can check every number the lessons state.
import * as E from './elec.js';

// ------------------------------------------------------------------ capacitors with AC

/** a capacitor's opposition to a sine at f, in ohms */
export const reactance = (f, c) => 1 / (2 * Math.PI * f * c);
/** how much of a sine at f gets through a first-order high-pass with corner fc (0..1) */
export const hpGain = (f, fc) => (f / fc) / Math.sqrt(1 + (f / fc) ** 2);
export const db = g => 20 * Math.log10(g);
/** the coefficient of the one-line digital high-pass: a = RC / (RC + one sample) */
export const hpCoef = (fc, sr = 48000) => 1 / (1 + 2 * Math.PI * fc / sr);
/** the digital twin of a coupling capacitor */
export function onePoleHigh(x, a) {
  const y = new Array(x.length);
  let lastX = 0, lastY = 0;
  for (let i = 0; i < x.length; i++) { lastY = a * (lastY + x[i] - lastX); lastX = x[i]; y[i] = lastY; }
  return y;
}
/** run a sine at f through `filter` (a list in, a list out) and compare loudness: its gain at f */
export function measureGain(filter, f, sr = 48000, n = 24576) {
  const x = new Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin(2 * Math.PI * f * i / sr);
  let y;
  try { y = filter(x); } catch (e) { return NaN; }
  if (!y || y.length !== n) return NaN;
  let sx = 0, sy = 0;
  for (let i = n / 2; i < n; i++) { sx += x[i] * x[i]; sy += y[i] * y[i]; }
  return Math.sqrt(sy / sx);
}
export const SLOPE_FC = 1000, SLOPE_LO = 31.25, SLOPE_HI = 62.5, SLOPE_PASS = 8000;
/** measure a high-pass an octave apart, far below its corner, and once in the passband (all in dB) */
export function measureSlope(filter) {
  const lo = db(measureGain(filter, SLOPE_LO)), hi = db(measureGain(filter, SLOPE_HI)), pass = db(measureGain(filter, SLOPE_PASS));
  return { lo, hi, pass, slope: hi - lo };
}

// ------------------------------------------------------------------ op-amps

/** what the output can reach: a TL072 on ±12 V stops about 1.5 V short of each rail; a rail-to-rail part on 3.3 V reaches both */
export const SUPPLIES = {
  pm12: { name: 'TL072 on ±12 V', lo: -10.5, hi: 10.5, railLo: -12, railHi: 12 },
  single: { name: 'rail-to-rail op-amp on 3.3 V', lo: 0, hi: 3.3, railLo: 0, railHi: 3.3 },
};
export const opampGain = (mode, r1, rf) => (mode === 'buffer' ? 1 : mode === 'inv' ? -rf / r1 : 1 + rf / r1);
/** a sine of `amp` volts peak through one op-amp stage */
export function opamp({ mode = 'buffer', r1 = 10000, rf = 10000, amp = 1, supply = 'pm12', bias = 0 }) {
  const s = SUPPLIES[supply] || SUPPLIES.pm12, gain = opampGain(mode, r1, rf);
  const centre = supply === 'single' ? bias : 0;
  const wantHi = centre + Math.abs(gain) * amp, wantLo = centre - Math.abs(gain) * amp;
  return { mode, r1, rf, amp, supply, bias, gain, centre, wantHi, wantLo, lo: s.lo, hi: s.hi, railLo: s.railLo, railHi: s.railHi,
    clipped: wantHi > s.hi + 1e-9 || wantLo < s.lo - 1e-9 };
}
/** an inverting summing mixer: every input has its own resistor into the − input */
export const mixer = (rf, v1, r1, v2, r2) => -rf * (v1 / r1 + v2 / r2);

// ------------------------------------------------------------------ Eurorack in, Eurorack out

/** the classic input stage: an inverting op-amp, 100 k in, 33 k feedback, + input held at vref */
export const adcIn = (v, rin = 100e3, rf = 33e3, mid = 1.65) => mid - v * rf / rin;
/** the voltage the + input needs so that 0 V in comes out at `mid` */
export const vrefFor = (mid, rin, rf) => mid / (1 + rf / rin);
/** firmware's way back: ADC count (3.6 V window, 12 bits) -> the volts on the jack */
export const jackVolts = count => (1.65 - E.adcVolts(count)) * 100 / 33;
/** current through a clamp diode (mA) when `v` tries to leave the window lo..hi behind a series resistor r */
export const clampMa = (v, r, lo = -0.3, hi = 3.6) => (v > hi ? (v - hi) / r * 1000 : v < lo ? (lo - v) / r * 1000 : 0);

/** a 12-bit DAC (0..3.3 V) behind a gain-of-3 op-amp: on paper, and a "real" one with 1 % parts */
export const DAC_IDEAL = { slope: 9.9 / 4095, offset: 0 };
export const DAC_REAL = { slope: 9.9 / 4095 * 1.012, offset: -0.0123 };
export const dacOut = (code, d = DAC_REAL) => d.offset + d.slope * Math.max(0, Math.min(4095, Math.round(code)));
/** play every semitone of `octaves` octaves through codeFor(volts) and the real DAC: the errors in cents */
export function tuningErrors(codeFor, dac = DAC_REAL, octaves = 8) {
  const out = [];
  for (let k = 0; k <= octaves * 12; k++) {
    const want = k / 12;
    let code; try { code = codeFor(want); } catch (e) { code = NaN; }
    out.push(Number.isFinite(code) ? (dacOut(code, dac) - want) * 1200 : NaN);
  }
  return out;
}
export const worst = list => list.reduce((m, x) => (Number.isFinite(x) ? Math.max(m, Math.abs(x)) : Infinity), 0);

// ------------------------------------------------------------------ transistors

/** the base resistor that switches an NPN hard on: base current = load ÷ force (10 is the textbook number) */
export const baseResistor = (vpin, loadMa, force = 10, vbe = 0.7) => (vpin - vbe) / (loadMa / force / 1000);
/** an NPN low-side switch: a 3.3 V pin, a base resistor, a load that wants loadMa from 5 V */
export function bjtSwitch({ rb = 1000, load = 50, on = true, vpin = 3.3, hfe = 100 }) {
  const ib = on ? Math.max(0, (vpin - 0.7) / rb * 1000) : 0;       // mA
  const can = hfe * ib, ic = Math.min(load, can);
  const state = !on ? 'off' : can < load ? 'starved' : ib < load / 20 ? 'thin' : 'solid';
  // a starved transistor sits half way: it drops the volts the load doesn't, and turns them into heat
  const vce = !on ? 5 : state === 'starved' ? 5 - 4.8 * ic / load : 0.2;
  return { rb, load, on, ib, can, ic, state, vce, heatMw: vce * ic, pinOver: ib > 5 };
}
export const fetHeat = (amps, rdsOn) => amps * amps * rdsOn;
/** the BQ24232's two open-drain status pins, both active low (read through pull-ups) */
export const chargerState = (nchg, npgood) => (npgood === 1 ? 'battery' : nchg === 0 ? 'charging' : 'full');
/** a vactrol VCA: the light-dependent resistor in series, a fixed resistor to ground */
export const vcaGain = (rLdr, r2) => r2 / (rLdr + r2);

// ------------------------------------------------------------------ buses

export const addressByte = (addr, read) => addr * 2 + read;
/** a write: START, address+W, the data bytes, STOP. `nack` lists byte positions nobody acknowledges */
export const i2cWrite = (addr, data, nack = []) => [{ start: true }, { byte: addressByte(addr, 0), ack: !nack.includes(0) },
  ...data.map((b, i) => ({ byte: b, ack: !nack.includes(i + 1) })), { stop: true }];
/** a register read: write the register number, START again, address+R, the chip answers, the master NACKs the last byte */
export const i2cRead = (addr, reg, answer) => [{ start: true }, { byte: addressByte(addr, 0), ack: true }, { byte: reg, ack: true },
  { start: true }, { byte: addressByte(addr, 1), ack: true }, { byte: answer, ack: false }, { stop: true }];

/**
 * What a logic analyser would capture: two lists of 0/1 samples, four samples per clock.
 * SDA only moves while SCL is low, except for START (SDA falls while SCL is high) and STOP (it rises).
 * cells: where each thing sits, for drawing: { kind: 'start'|'bit'|'ack'|'stop', at, n, bit, byte, index }
 */
export function i2cWave(items) {
  const scl = [1, 1], sda = [1, 1], cells = [];
  let byteIndex = 0, begun = false;
  const push = (c, d, n = 1) => { for (let i = 0; i < n; i++) { scl.push(c); sda.push(d); } };
  for (const it of items) {
    if (it.start) {
      const at = scl.length;
      if (begun) { push(0, 1, 2); push(1, 1, 2); }       // a repeated START: let SDA go high first, with the clock low
      else push(1, 1, 2);
      push(1, 0, 2);
      cells.push({ kind: 'start', at, n: scl.length - at });
      begun = true;
    } else if (it.stop) {
      const at = scl.length;
      push(0, 0, 2); push(1, 0, 2); push(1, 1, 2);
      cells.push({ kind: 'stop', at, n: scl.length - at });
    } else {
      for (let b = 7; b >= 0; b--) {
        const bit = (it.byte >> b) & 1, at = scl.length;
        push(0, bit, 2); push(1, bit, 2);
        cells.push({ kind: 'bit', at, n: 4, bit, byte: it.byte, index: byteIndex, place: b });
      }
      const at = scl.length, bit = it.ack ? 0 : 1;
      push(0, bit, 2); push(1, bit, 2);
      cells.push({ kind: 'ack', at, n: 4, bit, byte: it.byte, index: byteIndex });
      byteIndex++;
    }
  }
  push(1, 1, 2);
  return { scl, sda, cells, bytes: items.filter(it => it.byte !== undefined).map(it => it.byte), acks: items.filter(it => it.byte !== undefined).map(it => !!it.ack) };
}

/** the reference decoder: every byte between START and STOP, and whether it was acknowledged */
export function i2cDecode(scl, sda) {
  const bytes = [], acks = [];
  let started = false, bits = 0, value = 0, starts = 0, stops = 0;
  for (let i = 1; i < scl.length; i++) {
    const sclHigh = scl[i] === 1 && scl[i - 1] === 1;
    const sclRose = scl[i] === 1 && scl[i - 1] === 0;
    if (sclHigh && sda[i] === 0 && sda[i - 1] === 1) { started = true; bits = 0; value = 0; starts++; }
    else if (sclHigh && sda[i] === 1 && sda[i - 1] === 0) { started = false; stops++; }
    else if (started && sclRose) {
      if (bits < 8) { value = value * 2 + sda[i]; bits++; }
      else { bytes.push(value); acks.push(sda[i] === 0); bits = 0; value = 0; }
    }
  }
  return { bytes, acks, starts, stops };
}

/** the captures the lessons use. Real traffic from the SP-1's codec bring-up (sleepcousonique/firmware/app/src/sp1_audio.c). */
export const CAPTURES = {
  // TAS2505 (0x18), page 0, register 0x41 (DAC volume, signed, 0.5 dB a step) = -12: the speaker's -6 dB trim
  trim: () => i2cWave(i2cWrite(0x18, [0x41, 0xF4])),
  // CS42L42 (0x48): choose page 0x10
  page: () => i2cWave(i2cWrite(0x48, [0x00, 0x10])),
  // CS42L42: read register 0x01 of that page (the device ID, 0x1001): it answers 0x42
  id: () => i2cWave(i2cRead(0x48, 0x01, 0x42)),
  // the bug: someone typed 0x49. Nobody is home at that address, so the 9th bit stays high
  nobody: () => i2cWave(i2cWrite(0x49, [], [0])),
  // TAS2505: software reset (page 0, register 1 = 1)
  reset: () => i2cWave(i2cWrite(0x18, [0x01, 0x01])),
};

export const hex = x => (Array.isArray(x) ? '[' + x.map(hex).join(', ') + ']' : typeof x === 'number' && Number.isFinite(x) ? '0x' + (x >>> 0).toString(16).toUpperCase().padStart(2, '0') : String(x));

/** I2S: one bit-clock tick for every bit of every channel of every frame */
export const bitClock = (rate, bits, channels) => rate * bits * channels;
/** I2C pull-ups (the bus specification): strong enough to rise in time, weak enough for a chip to pull low (3 mA at 0.4 V) */
export const pullupMin = vdd => (vdd - 0.4) / 0.003;
export const pullupMax = (riseSeconds, busFarads) => riseSeconds / (0.8473 * busFarads);

// ------------------------------------------------------------------ power

/** a linear regulator: steady while the input is at least dropout above the output, else it just follows */
export const ldoOut = (vin, vout, dropout) => (vin >= vout + dropout ? vout : Math.max(0, vin - dropout));
export const ldoHeat = (vin, vout, amps) => (vin - vout) * amps;
/** resting cell millivolts -> percent: the table in sleepcousonique/firmware/app/src/sp1_batt.c */
export const SOC = [[3300, 0], [3500, 5], [3620, 10], [3700, 20], [3740, 30], [3780, 40], [3820, 50], [3880, 60], [3950, 70], [4000, 80], [4100, 90], [4200, 100]];
export function socPercent(mv, curve = SOC) {
  if (mv <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (mv <= curve[i][0]) { const [m0, p0] = curve[i - 1], [m1, p1] = curve[i]; return p0 + (mv - m0) * (p1 - p0) / (m1 - m0); }
  }
  return curve[curve.length - 1][1];
}
export const hours = (mAh, mA) => mAh / mA;

// ------------------------------------------------------------------ a board on the bench, and what the meter says
// A small battery instrument, drawn generic on purpose (it is not the SP-1's schematic):
// USB -> charger -> cell -> 3.3 V regulator (with an enable pin held high by a pull-up) -> the chips.

export const POINTS = {
  USB: { label: 'USB 5 V', healthy: 'about 5 V when plugged in', mode: 'V' },
  BAT: { label: 'battery +', healthy: '3.0 to 4.2 V', mode: 'V' },
  IN: { label: 'regulator IN', healthy: 'the same as the battery', mode: 'V' },
  EN: { label: 'regulator EN', healthy: 'high: the same as IN', mode: 'V' },
  OUT: { label: '3.3 V rail', healthy: '3.30 V', mode: 'V' },
  OHM: { label: 'rail to ground, power off', healthy: 'kilohms, not near zero', mode: 'Ω' },
};
export const NAMES = {
  enable: 'the regulator is switched off: its EN pin is low',
  short: 'something shorts the 3.3 V rail to ground',
  dropout: 'the battery is too low: the regulator has dropped out',
  flat: 'the battery is dead or unplugged',
  usb: 'no power is arriving from USB',
};
export const FAULTS = {
  enable: {
    symptom: 'Dead. No lights, no sound, nothing on USB.',
    readings: { USB: '5.02 V', BAT: '3.91 V', IN: '3.91 V', EN: '0.02 V', OUT: '0.00 V', OHM: '2.1 kΩ' },
    need: ['EN', 'OUT'],
    why: 'Power reaches the regulator (3.91 V at IN) and nothing shorts the rail (2.1 kΩ), but EN sits at 0.02 V: the regulator has been told to stay off. Its pull-up resistor has a cold joint. Reflow it and the rail comes back.',
  },
  short: {
    symptom: 'Dead, and the regulator is too hot to touch.',
    readings: { USB: '5.01 V', BAT: '3.71 V', IN: '3.69 V', EN: '3.69 V', OUT: '0.12 V', OHM: '0.4 Ω' },
    need: ['OUT', 'OHM'],
    why: 'The regulator is on (EN is high) and trying, but the rail only reaches 0.12 V and measures 0.4 Ω to ground with the power off. That is a short: a solder bridge, or a cracked capacitor. The regulator is pouring its current limit into it, which is the heat.',
  },
  dropout: {
    symptom: 'It plays, but crackles and restarts on loud notes. USB is unplugged.',
    readings: { USB: '0.00 V', BAT: '3.36 V', IN: '3.36 V', EN: '3.36 V', OUT: '3.16 V', OHM: '2.1 kΩ' },
    need: ['BAT', 'OUT'],
    why: 'Nothing is broken. A 3.3 V regulator with 0.2 V of dropout needs 3.5 V; the cell is at 3.36 V, so the rail follows it down (3.16 V) and dips further on every loud peak until the chip resets. Charge it.',
  },
};
/** the fault-finding check: you have to have measured what tells this fault from its neighbours, then name it */
export function judgeFault(fault, d) {
  const f = FAULTS[fault];
  if (!f) return 'no such fault';
  const seen = d.seen || [];
  const missing = f.need.filter(p => !seen.includes(p));
  if (!d.named) return seen.length < 2 ? 'Touch the probe to a few points first.' : 'Now name the fault (the buttons under the meter).';
  if (d.named !== fault) {
    if (d.named === 'flat') return `The battery reads ${f.readings.BAT}: it isn't dead.`;
    if (d.named === 'usb') return fault === 'dropout' ? 'USB is unplugged on purpose: it should run from the battery.' : `USB reads ${f.readings.USB}: that's fine.`;
    if (d.named === 'short') return `Measure rail to ground with the power off: ${seen.includes('OHM') ? f.readings.OHM + ' is not a short.' : 'a short would read near 0 Ω.'}`;
    if (d.named === 'enable') return `Measure EN: ${seen.includes('EN') ? f.readings.EN + ' is high, so the regulator is switched on.' : 'is it high or low?'}`;
    return 'Compare the battery with what a 3.3 V regulator needs at its input.';
  }
  if (missing.length) return `Right, but prove it: measure ${missing.map(p => POINTS[p].label).join(' and ')} too.`;
  return true;
}

// ------------------------------------------------------------------ running the learner's JavaScript, with tools on the bench

/**
 * Like circuit's calculator (runJs), plus: `tools` become names the code can use (a captured waveform,
 * hex()), and every top-level let/const comes back in `vars`, so a check can read an answer.
 */
export function runLab(code, tools = {}) {
  const prints = [];
  const show = x => (typeof x === 'number' ? +x.toFixed(6) : typeof x === 'object' ? JSON.stringify(x) : String(x));
  const print = (...a) => prints.push(a.map(show).join(' '));
  const src = String(code);
  const fns = [...new Set([...src.matchAll(/function\s+([A-Za-z_$][\w$]*)|(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g)].map(m => m[1] || m[2]))];
  const vars = [...new Set([...src.matchAll(/^(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=/gm)].map(m => m[1]))].filter(n => !fns.includes(n));
  const names = Object.keys(tools).filter(n => !fns.includes(n) && !vars.includes(n));
  try {
    const f = new Function('print', 'Math', ...names, '"use strict";\n' + src + '\n;return {fn: {' +
      fns.map(n => `${n}: typeof ${n} === 'function' ? ${n} : undefined`).join(',') + '}, vars: {' +
      vars.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(',') + '}};');
    const got = f(print, Math, ...names.map(n => tools[n])) || {};
    return { ok: true, prints, fn: got.fn || {}, vars: got.vars || {}, output: prints.join('\n') };
  } catch (e) {
    const m = String(e && e.message || e);
    const line = (e && e.line) || (String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1];
    let msg = m;
    const v = m.match(/Can't find variable: (\w+)|(\w+) is not defined/);
    if (v) msg = `I don't know "${v[1] || v[2]}". Spelled the same everywhere? Made with let, or a function's name?`;
    else if (/Unexpected end/.test(m)) msg = 'The code stops in the middle: is a ( or { missing its partner?';
    return { ok: false, prints, fn: {}, vars: {}, error: msg, line: line ? +line - 3 : undefined, output: prints.join('\n') };
  }
}
export function tryLab(r, name, ...args) {
  const f = r && r.fn && r.fn[name];
  if (typeof f !== 'function') return undefined;
  try { return f(...args); } catch (e) { return undefined; }
}
