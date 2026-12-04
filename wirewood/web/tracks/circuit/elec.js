// circuit's arithmetic: the formulas behind every sim, with no DOM, so node tests can check them.

export const ohm = { current: (v, r) => v / r, voltage: (i, r) => i * r, resistance: (v, i) => v / i, power: (v, i) => v * i };

/** two resistors in series between vin and ground: the voltage in the middle */
export const divider = (vin, r1, r2) => vin * r2 / (r1 + r2);

/** the nRF52840's ADC as the SP-1 sets it up: 12 bits over 3.6 V (gain 1/6, 0.6 V reference) */
export const ADC_FULL = 3.6, ADC_MAX = 4095;
export const adc = (volts, full = ADC_FULL, max = ADC_MAX) => Math.max(0, Math.min(max, Math.round(volts / full * max)));
export const adcVolts = (count, full = ADC_FULL, max = ADC_MAX) => count * full / max;
/** what sp1_batt.c does: count -> volts at the pin -> volts at the cell (its divider halves) */
export const batteryVolts = (count, ratio = 2) => adcVolts(count) * ratio;

// ------------------------------------------------------------------ the SP-1's button ladder (P0.02)
// Measured on real units (sleepcousonique/firmware/app/src/sp1_controls.c). Each button puts its
// own resistor in parallel, so conductances add: with x = r / (A - r) for each single reading r,
// a chord reads A * X / (1 + X) where X is the sum of the pressed buttons' x. A = 3604.
export const LADDER_A = 3604;
export const LADDER_SINGLE = { T1: 210, T2: 399, T3: 728, T4: 1215, PLAY: 1813 };
export const LADDER_PLAY_YOURS = 1850;          // the user's own unit: PLAY reads 1847-1852
export const LADDER_B = { RWD: 403, 'VOL-': 729, FFWD: 1216, 'VOL+': 1817 };

export function ladderReading(pressed, { yours = false } = {}) {
  const single = { ...LADDER_SINGLE, PLAY: yours ? LADDER_PLAY_YOURS : LADDER_SINGLE.PLAY };
  const list = [...pressed].filter(b => single[b] !== undefined);
  if (!list.length) return 0;
  if (list.length === 1) return single[list[0]];
  const X = list.reduce((s, b) => s + single[b] / (LADDER_A - single[b]), 0);
  return Math.round(LADDER_A * X / (1 + X));
}

/** the firmware's way: nearest centre, but only within 40 counts (else: no press) */
export function nearestButton(v, table = { ...LADDER_SINGLE, PLAY2: LADDER_PLAY_YOURS }, maxDist = 40) {
  let best = null, d = Infinity;
  for (const [k, c] of Object.entries(table)) { const e = Math.abs(v - c); if (e < d) { d = e; best = k; } }
  if (best === 'PLAY2') best = 'PLAY';
  return d <= maxDist ? best : 'none';
}

// ------------------------------------------------------------------ LEDs
export const LED_VF = { red: 1.8, yellow: 2.0, green: 2.1, blue: 3.0, white: 3.0 };
/** current through an LED and its resistor, in amps (0 when the supply can't reach the LED's voltage) */
export const ledCurrent = (supply, vf, r) => Math.max(0, (supply - vf) / r);
export const ledResistor = (supply, vf, amps) => (supply - vf) / amps;

// ------------------------------------------------------------------ sampling
export const levels = bits => 2 ** bits;
/** round x (-1..1) to the nearest of 2^bits steps */
export function quantize(x, bits) {
  const steps = 2 ** bits - 1;
  return Math.round((Math.max(-1, Math.min(1, x)) + 1) / 2 * steps) / steps * 2 - 1;
}
/** the frequency you actually hear when a tone f is sampled at rate sr */
export function alias(f, sr) {
  const r = f % sr;
  return Math.abs(r > sr / 2 ? sr - r : r);
}
export const nyquist = sr => sr / 2;

// ------------------------------------------------------------------ RC filter
export const rcCutoff = (r, c) => 1 / (2 * Math.PI * r * c);
/** how much of a sine at f gets through a first-order low-pass at fc (0..1) */
export const rcGain = (f, fc) => 1 / Math.sqrt(1 + (f / fc) ** 2);
/** a one-pole low-pass run over samples: the digital twin of an RC */
export function onePole(samples, fc, sr = 48000) {
  const a = 1 - Math.exp(-2 * Math.PI * fc / sr), out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) { y += a * (samples[i] - y); out[i] = y; }
  return out;
}

// ------------------------------------------------------------------ Eurorack
export const voctHz = (volts, base = 261.63) => base * 2 ** volts;      // 0 V = C4 here
export const hzVolts = (hz, base = 261.63) => Math.log2(hz / base);

/** E-series values for sliders */
export const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
export const E6 = [1.0, 1.5, 2.2, 3.3, 4.7, 6.8];
export function series(base, from, to) {
  const out = [];
  for (let d = from; d <= to * 1.0001; d *= 10) for (const b of base) { const v = +(b * d).toPrecision(3); if (v >= from * 0.999 && v <= to * 1.0001) out.push(v); }
  return out;
}

/** 1500 -> "1.5 k", 0.0000001 -> "100 n" */
export function si(x, unit = '') {
  if (x === 0) return '0 ' + unit;
  const p = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  for (const [m, s] of p) if (Math.abs(x) >= m * 0.9995) return +(x / m).toPrecision(3) + ' ' + s + unit;
  return x.toExponential(2) + ' ' + unit;
}
