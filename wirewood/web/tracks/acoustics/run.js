// Runs the learner's JavaScript with the lesson's words and gives back what it made. No page: node uses it too.
//   runAir(code) -> { ok, error, line, output, figs, vars, call(name, ...args) -> { value } | { error } }
import { guard } from '../signal/dsp.js';
import { friendly } from '../bodies/phys.js';
import { declared, show } from '../spectra/lab.js';
import { fft, ifft } from '../spectra/dsp.js';
import * as A from './air.js';

export const SR = 8000;                                                  // plenty for rooms, and quick
/** what the hidden room answers: your signal through it, with a little hiss */
export const HALL = (() => { const h = A.fakeRoom(0.8, SR, 1.2, { tail: 0.09, seed: 9, late: 0.01 }); for (let i = 0; i < 80; i++) h[i] = 0; h[80] = 1; h[128] += 0.6; h[176] -= 0.4; return h; })();
export function measure(x, hiss = 0.02) {
  let N = 1; while (N < x.length + HALL.length) N *= 2;
  const pad = v => { const o = new Float64Array(N); o.set(v); return o; }, X = fft(pad(x)), H = fft(pad(HALL)), r = A.rng(3);
  const y = ifft(X.re.map((v, i) => v * H.re[i] - X.im[i] * H.im[i]), X.re.map((v, i) => v * H.im[i] + X.im[i] * H.re[i])).re;
  return Array.from(y, v => v + (r() * 2 - 1) * hiss);
}

export function runAir(code) {
  const prints = [], figs = [], count = { n: 0 }, M = Object.create(Math); M.random = A.rng(1);
  const list = (v, who) => { if (!v || typeof v === 'string' || v.length === undefined) throw new Error(`${who} wants lists of numbers, like [1, 2, 3]`); return Array.from(v, Number); };
  const last = kind => { const f = figs[figs.length - 1]; if (f && f.kind === kind && !f.closed) return f; const n = { kind, series: [] }; figs.push(n); return n; };
  const api = {
    print: (...a) => { if (prints.length < 300) prints.push(a.map(v => show(v)).join(' ')); },
    chart: (title, xlabel, ylabel) => figs.push({ kind: 'plot', title, xlabel, ylabel, series: [] }),
    plot: (x, y, name, as) => last('plot').series.push({ x: list(x, 'plot'), y: list(y, 'plot'), name, as }),
    bars: (names, y, title) => figs.push({ kind: 'plot', closed: true, title, xnames: names.map(String), series: [{ y: list(y, 'bars'), as: 'bars' }] }),
    polar: (deg, dB, name) => last('polar').series.push({ deg: list(deg, 'polar'), dB: list(dB, 'polar'), name }),
    map: (rows, title) => figs.push({ kind: 'map', closed: true, title, rows: Array.from(rows, r => list(r, 'map')) }),
    show: (p, W) => { const f = last('movie'); if (f.series.length < 400) f.series.push({ W: +W, p: Float32Array.from(p, Number) }); },
    plan: (room, points = [], lines = []) => figs.push({ kind: 'plan', closed: true, room, points, lines }),
    measure, fft, ifft, J1: A.J1, SR, Math: M, __ww: count,
  };
  const names = declared(code), out = { code, figs, vars: {} };
  const fail = e => { const line = (String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1] - (typeof window === 'undefined' ? 3 : e && e.line ? 0 : 3); return friendly(e) + (line > 0 ? ` (near line ${line})` : ''); };
  out.call = (name, ...args) => {
    const f = out.vars[name];
    if (typeof f !== 'function') return { error: out.ok === false ? out.error : `I can't find a function called ${name}. Keep its name, and start the line at the left edge.` };
    count.n = 0;
    try { return { value: f(...structuredClone(args)) }; } catch (e) { return { error: `${name} stopped: ${friendly(e)}` }; }
  };
  try {
    const f = new Function(...Object.keys(api), '"use strict";\n' + guard(code, '__ww.n', 3e8) + `\n;return { ${names.join(', ')} }`);
    out.vars = f(...Object.values(api)) || {}; out.ok = true;
  } catch (e) { out.ok = false; out.error = fail(e); }
  out.output = prints.join('\n');
  return out;
}
