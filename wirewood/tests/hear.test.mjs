// what the "hear it" buttons play: the noise follows the curve, and an even curve gives even noise
import assert from 'node:assert';
import { noiseThrough } from '../web/core/hear.js';
const x = Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199)), sr = 48000;
const band = (y, lo, hi) => { let e = 0; for (let f = lo; f < hi; f += 2) { let c = 0, s = 0; for (let i = 2000; i < 26000; i++) { c += y[i] * Math.cos(2 * Math.PI * f * i / sr); s += y[i] * Math.sin(2 * Math.PI * f * i / sr); } e += c * c + s * s; } return 10 * Math.log10(e); };
const even = noiseThrough(x, x.map(() => 90)), cut = noiseThrough(x, x.map(f => f < 1000 ? 90 : 70));
const low = band(cut, 300, 400) - band(even, 300, 400), high = band(cut, 3000, 3400) - band(even, 3000, 3400);
assert(Math.abs(low) < 0.5 && Math.abs(high + 20) < 0.5, `low ${low}, high ${high}`);
assert(even.every(v => Math.abs(v) < 1) && even[0] === 0, 'never too loud, and it starts softly');
console.log('hear: ok');
