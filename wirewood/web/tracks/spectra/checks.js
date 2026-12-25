// Little helpers the checks share (no page: node uses them too).
import * as D from './dsp.js';

/** null when the code ran; otherwise what went wrong */
export const ran = r => (r.ok ? null : r.error || 'It didn\'t run yet: press run.');

/** two lists close enough? (relative to the size of the numbers) */
export function listClose(got, want, tol = 1e-6) {
  if (!D.isList(got)) return false;
  if (got.length !== want.length) return false;
  return D.maxDiff(got, want) <= tol * (1 + D.peakAbs(want));
}

/** run your function `name` on args and compare what it gives back with `want` (or test it with a function) */
export function agrees(r, name, cases) {
  const bad = ran(r);
  if (bad) return bad;
  for (const c of cases) {
    const got = r.call(name, ...c.args);
    if (got.error) return got.error;
    const v = c.test(got.value);
    if (v !== true) return v;
  }
  return true;
}

/** a { re, im } spectrum close to the reference one? */
export function spectrumIs(want, tol = 1e-6, what = 'it') {
  return v => {
    if (!v || !D.isList(v.re) || !D.isList(v.im)) return `${what} should give back { re, im }: two lists (return { re, im } at the end).`;
    if (v.re.length !== want.re.length) return `${what} gave back ${v.re.length} bins; I expected ${want.re.length} (one per sample).`;
    if (!listClose(v.re, want.re, tol) || !listClose(v.im, want.im, tol)) {
      let k = 0;
      for (; k < want.re.length; k++) if (Math.abs(v.re[k] - want.re[k]) + Math.abs(v.im[k] - want.im[k]) > tol * 10 * (1 + D.peakAbs(want.re))) break;
      return `Close, but bin ${k} is (${fmt(v.re[k])}, ${fmt(v.im[k])}) and should be (${fmt(want.re[k])}, ${fmt(want.im[k])}).`;
    }
    return true;
  };
}

/** a list close to the reference one? say where it first goes wrong */
export function listIs(want, tol = 1e-6, what = 'it') {
  return v => {
    if (!D.isList(v)) return `${what} should give back a list of numbers; it gave ${typeof v === 'object' ? 'something else' : String(v)}.`;
    if (v.length !== want.length) return `${what} gave back ${v.length} numbers; I expected ${want.length}.`;
    if (!listClose(v, want, tol)) {
      let i = 0;
      for (; i < want.length; i++) if (!(Math.abs(v[i] - want[i]) <= tol * 10 * (1 + Math.abs(want[i])))) break;
      if (i >= want.length) i = 0;
      return `Close: number ${i} is ${fmt(v[i])} and should be ${fmt(want[i])}.`;
    }
    return true;
  };
}

export const fmt = v => (typeof v === 'number' ? String(+v.toPrecision(5)) : String(v));
export const near = (a, b, tol) => Math.abs(a - b) <= tol;
export const list = (r, name) => (D.isList(r.vars && r.vars[name]) ? r.vars[name] : null);
export const lastPlayed = r => (r.played && r.played.length ? r.played[r.played.length - 1].x : null);
export const midiOf = f => 69 + 12 * Math.log2(f / 440);

/** deterministic test lists */
export function noise(n, seed = 7) { const r = D.rng(seed); return Array.from({ length: n }, () => r() * 2 - 1); }

/** a starter made from a solution: swap one stretch of it for a "your turn" note (and shout if the stretch isn't there) */
export function gap(src, from, to) {
  if (!src.includes(from)) throw new Error('gap: this text is not in the solution:\n' + from);
  return src.replace(from, () => to);
}
/** dB between two levels (for messages and loose checks) */
export const dbOf = (a, b = 1) => 20 * Math.log10(Math.max(1e-12, Math.abs(a)) / Math.max(1e-12, Math.abs(b)));
