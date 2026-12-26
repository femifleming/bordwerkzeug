// pixels, the deep chapter: what its checks measure. No page, no canvas: node tests it (tests/pixels-deep.test.mjs).
// A check reads the frames a program drew, or asks the program for a value with probe(). Never its text.
import { instance } from './pix.js';

export const ran = r => (r.ok === false && !(r.frames || []).length ? (r.error || 'It didn\'t run yet.') : null);
export const need = (r, n) => ran(r) || ((r.frames || []).length < n ? (r.error || `I only got ${(r.frames || []).length} frames.`) : null);
export const near = (a, b, tol = 1e-6) => typeof a === 'number' && Math.abs(a - b) <= tol;

/** a fresh copy of the learner's program, asked for the value of one expression: { value } or { error } */
export function probe(r, expr) {
  const it = instance(r.code + `\n;screen.probe = (${expr})`);
  return it.error ? { error: it.error } : { value: it.screen.probe };
}
