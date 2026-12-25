// Measuring a rendered sound: how high, how loud, how clean. No DOM: node tests use it.
// The deep chapter's checks use these on the WAV your Forth wrote, so "it plays 440 Hz" is a
// number that was measured, not a promise.

const span = (s, from, to) => [Math.max(0, Math.floor(from ?? 0)), Math.min(s.length, Math.floor(to ?? s.length))];

/** the biggest sample (0..1) */
export function peak(s, from, to) {
  const [a, b] = span(s, from, to);
  let p = 0;
  for (let i = a; i < b; i++) { const v = Math.abs(s[i]); if (v > p) p = v; }
  return p;
}

/** root mean square: the usual measure of loudness */
export function rms(s, from, to) {
  const [a, b] = span(s, from, to);
  if (b <= a) return 0;
  let e = 0;
  for (let i = a; i < b; i++) e += s[i] * s[i];
  return Math.sqrt(e / (b - a));
}

/** the pitch in Hz, from the upward zero crossings (0 when there are too few to tell) */
export function freqOf(s, rate, from, to) {
  const [a, b] = span(s, from, to);
  let first = -1, last = -1, n = 0;
  for (let i = a + 1; i < b; i++) {
    if (s[i - 1] < 0 && s[i] >= 0) {
      const x = i - 1 + (-s[i - 1]) / (s[i] - s[i - 1]);      // where the line between the two samples crosses 0
      if (first < 0) first = x;
      last = x; n++;
    }
  }
  return n < 2 ? 0 : (n - 1) * rate / (last - first);
}

/** how much of one frequency is in the sound (its amplitude, 0..1): the Goertzel sum */
export function partial(s, rate, hz, from, to) {
  const [a, b] = span(s, from, to);
  if (b <= a) return 0;
  const w = 2 * Math.PI * hz / rate;
  let re = 0, im = 0;
  for (let i = a; i < b; i++) { re += s[i] * Math.cos(w * (i - a)); im -= s[i] * Math.sin(w * (i - a)); }
  return 2 * Math.hypot(re, im) / (b - a);
}

/** harmonics 2..n of f0, in dB next to the fundamental (0 dB); a clean sine has them all far below */
export function harmonics(s, rate, f0, n = 5, from, to) {
  let [a, b] = span(s, from, to);
  const cycle = rate / f0;
  b = a + Math.floor(Math.floor((b - a) / cycle) * cycle);     // whole cycles, so the sums don't leak
  const base = partial(s, rate, f0, a, b) || 1e-9;
  const out = [];
  for (let k = 2; k <= n; k++) out.push(20 * Math.log10(Math.max(1e-9, partial(s, rate, f0 * k, a, b)) / base));
  return out;
}

/** the MIDI note in each window of `win` seconds (null where it is too quiet to say) */
export function pitches(s, rate, win = 0.05, quiet = 0.02) {
  const step = Math.floor(rate * win), out = [];
  for (let a = 0; a + step <= s.length; a += step) {
    const f = rms(s, a, a + step) > quiet ? freqOf(s, rate, a, a + step) : 0;
    out.push(f > 20 ? Math.round(69 + 12 * Math.log2(f / 440)) : null);
  }
  return out;
}

export const db = x => 20 * Math.log10(Math.max(1e-9, x));
