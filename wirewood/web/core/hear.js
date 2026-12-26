// Hear a curve of loudness over frequency: even noise, and the same noise with each pitch as loud as the curve says.
import { h, audio } from './ww.js';

/** x in Hz (rising), dB per x, top = the dB that counts as full. The phases never change, so only the curve makes two of these differ */
export function noiseThrough(x, dB, top = Math.max(...dB), sr = 48000, dur = 1.6) {
  const lo = Math.max(30, x[0]), hi = Math.min(16000, x[x.length - 1]), N = 200, n = Math.round(sr * dur), out = new Float32Array(n);
  let k = 0, seed = 7;
  for (let i = 0; i < N; i++) {
    const f = lo * (hi / lo) ** ((i + 0.5) / N); while (k < x.length - 2 && x[k + 1] < f) k++;
    const level = dB[k] + (dB[k + 1] - dB[k]) * (f - x[k]) / (x[k + 1] - x[k]), a = 0.012 * 10 ** (Math.min(0, level - top) / 20);
    seed = seed * 16807 % 2147483647; const p = seed / 2147483647 * 2 * Math.PI, w = 2 * Math.PI * f / sr;
    if (a > 1e-7) for (let j = 0; j < n; j++) out[j] += a * Math.sin(w * j + p);
  }
  for (let j = 0; j < 960; j++) { out[j] *= j / 960; out[n - 1 - j] *= j / 960; }
  return out;
}
/** the buttons under such a chart: series = [{ name, x, y }], y in dB. Only a press makes sound */
export function hearRow(series) {
  const S = series.filter(s => s.x.length > 2 && s.y.every(isFinite)).slice(0, 4), top = Math.max(...S.flatMap(s => s.y));
  if (!S.length || S[0].x[S[0].x.length - 1] < 400) return null;   // a curve of deep bass only: most speakers stay silent
  const b = (name, s, y) => h('button', { class: 'btn ghost small', onclick: () => { audio.stopAll(); audio.play(noiseThrough(s.x, y, top)); } }, name);
  return h('div', { class: 'knob-row' }, b('▶ hear even noise', S[0], S[0].x.map(() => top)), S.map(s => b('▶ hear ' + (s.name || 'this curve'), s, s.y)));
}
