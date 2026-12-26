// Runs a learner's JavaScript for this module: pure, so node's tests and the page use the very same thing.
//   runCalc(code, step) -> { ok, prints, output, plots, values, errors, error, line }
// step.probe  { name: 'an expression' }  worked out after the program, in its own scope; read as r.values.name (or r.errors.name)
// step.use    { name: value }            extra names the program may use (say so in the lesson)
import { guard } from '../signal/dsp.js';
import { blame } from '../signal/modules.js';
import { friendly } from '../signal/bench.js';
import * as M from './model.js';

const show = x => typeof x === 'number' && !Number.isInteger(x) && isFinite(x) ? String(+x.toPrecision(6)) : typeof x === 'object' && x !== null ? JSON.stringify(x, (k, v) => typeof v === 'number' ? +v.toPrecision(5) : v) : String(x);
/** the names every program has: print, plot, freqs, C, RHO, drivers and complex numbers as [real, imaginary] pairs */
const WORDS = ['C', 'RHO', 'drivers', 'freqs', 'add', 'sub', 'mul', 'div', 'mag', 'arg', 'db', 'turn'];

export function runCalc(code, step = {}) {
  const prints = [], plots = [], values = {}, errors = {};
  const api = { ...Object.fromEntries(WORDS.map(k => [k, M[k]])),
    drivers: structuredClone(M.drivers),
    print: (...a) => { if (prints.length < 400) prints.push(a.map(show).join(' ')); },
    // plot('level, dB', { name: f => number, ... }, from, to)   or one function instead of the { }
    plot(title, fns, from = 20, to = 20000) {
      const x = freqs(from, to), list = typeof fns === 'function' ? { '': fns } : fns;
      plots.push({ title: String(title), series: Object.entries(list).map(([name, fn]) => ({ name, x, y: x.map(f => +fn(f)) })) });
    },
    ...(step.use || {}) };
  const freqs = M.freqs, probes = Object.entries(step.probe || {});
  const out = more => ({ ok: true, prints, output: prints.join('\n'), plots, values, errors, code, ...more });
  try {
    const tail = probes.map(([k, e]) => `;__probe(${JSON.stringify(k)}, () => (${e}));`).join('');
    let f;
    try { f = new Function(...Object.keys(api), '__probe', '"use strict"; let __ww = 0; {\n' + guard(code, '__ww', 5e6) + '\n' + tail + '}'); } catch (e) { throw blame(e, code); }
    f(...Object.values(api), (k, fn) => { try { values[k] = fn(); } catch (e) { errors[k] = friendly(e); } });
  } catch (e) {
    const line = e.at ? e.at : e.kind ? 0 : e.line ? e.line - 3 : (String(e.stack).match(/<anonymous>:(\d+)/) || [])[1] - 3;
    return out({ ok: false, error: friendly(e), line: line > 0 ? line : undefined });
  }
  return out();
}

/** a number close enough? pct is how many per cent it may be off */
export const near = (a, b, pct = 2) => a === b || typeof a === 'number' && Math.abs(a - b) <= Math.abs(b) * pct / 100 + 1e-12;
const say = v => v === undefined ? 'nothing' : show(v);
/** a check made of [probe name, right value, what it is, percent]: the first that is off is named, with what was seen and `look` */
export const wants = (...list) => r => {
  if (r.error) return 'It stopped: ' + r.error;
  for (const [k, want, what, pct = 2, look = ''] of list) {
    if (r.errors[k]) return `I tried <code>${what}</code> and it broke: ${r.errors[k]}`;
    const got = r.values[k];
    if (Array.isArray(want) ? !(Array.isArray(got) && got.length === want.length && want.every((w, i) => near(got[i], w, pct))) : typeof want === 'number' ? !near(got, want, pct) : got !== want)
      return `<code>${what}</code> gives ${say(got)}. ${look || 'Look at the formula and at the units.'}`;
  }
  return true;
};
