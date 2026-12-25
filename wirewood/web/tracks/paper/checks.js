// What the second chapter's checks share: small ways of looking at a result from the paper bench.
// A result has: ok, error, printed, stack (bottom first, as text), page {w, h}, ink(x, y, w, h), pixel(x, y), bytes.
// No DOM here, so the node test can run every solution through these.
import { MM, parsePs } from './deep.js';

export const failed = r => r.ok === false ? 'It stopped with an error: read the red line under the code, fix that first.' : null;
export const drew = r => failed(r) || (r.png ? null : 'Nothing came back from Ghostscript: press run again?');
export const printed = r => String(r.printed || r.output || '');
/** what the program printed, a line at a time, without the empty ones */
export const lines = r => printed(r).split('\n').map(s => s.trim()).filter(Boolean);
/** is there ink in the little square centred on x y (points)? */
export const inked = (r, x, y, s = 6, min = 0.04) => r.ink(x - s / 2, y - s / 2, s, s) > min;
/** the same, for a spot given in millimetres from a corner that sits `off` mm into the page */
export const inkedMm = (r, x, y, s = 3, min = 0.03, off = 0) => inked(r, (x + off) * MM, (y + off) * MM, s, min);
/** is the square round x y (points) painted solid? */
export const solid = (r, x, y, s = 6) => r.ink(x - s / 2, y - s / 2, s, s) > 0.9;
/** how thick the ink is across a strip: `along` is 'x' or 'y', the strip is `len` long and 2 points wide */
export const thickness = (r, x, y, along, len = 24) => (along === 'x' ? r.ink(x - len / 2, y - 1, len, 2) : r.ink(x - 1, y - len / 2, 2, len)) * len;
/** everything on the operand stack, read back into JavaScript values (bottom first) */
export const stackValues = r => (r.stack || []).map(s => parsePs(s)[0]);
export const near = (a, b, tol = 0.01) => typeof a === 'number' && Math.abs(a - b) <= tol;
export const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Array.isArray(v) ? sameList(v, b[i]) : v === b[i]);
/** a point at `radius` and `degrees` round a centre, PostScript's way (counter-clockwise from 3 o'clock) */
export const polar = (cx, cy, radius, degrees) => [cx + radius * Math.cos(degrees * Math.PI / 180), cy + radius * Math.sin(degrees * Math.PI / 180)];
/** [red, green, blue] (0..255) -> is it roughly this colour? */
export const isColour = (px, [R, G, B], tol = 40) => Math.abs(px[0] - R) <= tol && Math.abs(px[1] - G) <= tol && Math.abs(px[2] - B) <= tol;
/** where the ink sits inside a square of half-width `half` round x y (points): [x, y] of its middle, or null if there is none */
export function centroid(r, x, y, half, cells = 9) {
  let sum = 0, sx = 0, sy = 0;
  const c = 2 * half / cells;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const px = x - half + i * c, py = y - half + j * c, k = r.ink(px, py, c, c);
    sum += k; sx += k * (px + c / 2); sy += k * (py + c / 2);
  }
  return sum > 0.05 ? [sx / sum, sy / sum] : null;
}
