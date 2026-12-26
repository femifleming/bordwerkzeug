// signal, chapter 2: the small helpers its checks share. Pure, so node can run every check too.
export const near = (a, b, tol) => Math.abs(a - b) <= tol;
export const midi = t => Math.round(69 + 12 * Math.log2(t.freq / 440));
/** the pitched notes of a run (or of a replay), in the order they sound */
export const pitched = list => list.filter(t => t.freq > 0 && !t.drum).slice().sort((a, b) => a.at - b.at);
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** a value, short, as it would look in code (safe to put in a message) */
export const say = x => { let s; try { s = JSON.stringify(x); } catch (e) { s = String(x); } s = s === undefined ? 'nothing (undefined)' : s; return '<code>' + esc(s.length > 90 ? s.slice(0, 88) + '…' : s) + '</code>'; };
export const equal = (a, b, eps = 1e-6) => !!a && !!b && a.length === b.length && Array.from(a).every((x, i) => typeof x === 'number' && typeof b[i] === 'number' ? Math.abs(x - b[i]) < eps : x === b[i]);
/** at most n things from anything that can be walked (an endless one too) */
export function take(it, n) {
  const out = [];
  if (n > 0) for (const x of it) { out.push(x); if (out.length >= n) break; }
  return out;
}
export const isFn = f => typeof f === 'function';

/**
 * A check for the lab. First the things every program needs: it ran to the end, nothing is still waiting, no promise
 * was lost. Then f(r), hushed: whatever it tries makes no sound and prints nothing. If the learner's own code throws while
 * it is being tried, that is an answer to them, not a broken check.
 */
export const lab = f => async (r, ctx) => {
  if (!r || r.ok === undefined) return 'Run it first.';
  if (r.error) return `It stopped before the end${r.line ? ' (line ' + r.line + ')' : ''}. The console under the editor says why: start there.`;
  if (r.lost) return 'A promise failed and nobody was listening. The console has its message: is there an <code>await</code> missing in front of it?';
  if (r.world && r.world.stuck) return 'The program is still waiting for something that never comes: a promise whose <code>resolve</code> is never called?';
  r.hush && r.hush(true);
  try { return await f(r, ctx); } catch (e) { return 'I tried your code with other values and it stopped: ' + esc(e && e.message || e); } finally { r.hush && r.hush(false); }
};
