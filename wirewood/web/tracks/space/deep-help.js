// What the second chapter's checks share: the same small helpers as track.js, in a file of their own
// so the lesson files can import them (no page needed).
import * as S from './spatial.js';
import { copyScene } from './run.js';

export class Hint extends Error {}
export const show = v => { try { return JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(4) : x)); } catch (e) { return String(v); } };
/** run a check body; a Hint (or any slip in your code) becomes the "not yet" text */
export function attempt(r, body) {
  if (!r || r.ok === false) return r && r.error ? 'Fix this first: ' + r.error : 'Run it first.';
  try { return body(); } catch (e) { return e instanceof Hint ? e.message : 'The check tripped over something: ' + (e.message || e); }
}
export function get(r, name, ...args) { const o = r.call(name, ...args); if (o.err) throw new Hint(o.err); return o.v; }
export function num(v, what) { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Hint(`${what} gave back ${show(v)}: I wanted a number.`); return v; }
export function list(v, what, n) {
  if (!v || typeof v.length !== 'number') throw new Hint(`${what} should give back a list. It gave ${show(v)}.`);
  if (n != null && v.length !== n) throw new Hint(`${what} should give back ${n} numbers; it gave ${v.length}.`);
  const out = new Array(v.length);
  for (let i = 0; i < v.length; i++) { const x = +v[i]; if (!Number.isFinite(x)) throw new Hint(`${what} has ${show(v[i])} at place ${i}: I wanted a number there.`); out[i] = x; }
  return out;
}
/** a list the learner's code left in a name (let h = ...) */
export function named(r, name, min = 1) {
  const v = r.fns[name];
  if (!v || typeof v.length !== 'number') throw new Hint(`Keep the name <code>${name}</code> in your code: the check looks at it.`);
  if (v.length < min) throw new Hint(`<code>${name}</code> is only ${v.length} numbers long: I expected at least ${min}.`);
  return list(v, name);
}
export const close = (a, b, tol) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);
/** the biggest difference between two lists over their first n places */
export function gap(a, b, n = Math.min(a.length, b.length)) { let w = 0; for (let i = 0; i < n; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; }
export const f1 = x => (Number.isFinite(+x) ? (+x).toFixed(1) : '?'), f2 = x => (Number.isFinite(+x) ? (+x).toFixed(2) : '?'), f3 = x => (Number.isFinite(+x) ? (+x).toFixed(3) : '?');
export const dB = g => (g > 1e-6 ? (20 * Math.log10(g)).toFixed(1) + ' dB' : '-∞ dB');
export const azOf = sc => S.azimuthOf(sc.sources[0], sc.listener);
export const power = g => { let p = 0; for (const v of g) p += v * v; return p; };
/** run the animations with frame times of your choosing, from the scene as it is; the scene is put back after. Gives [{ sources, room }] */
export function frames(r, dts) {
  const sc = r.scene, before = copyScene(sc), out = [];
  let t = 0, err = null;
  try {
    for (const dt of dts) {
      r.reset();
      for (const a of r.animations) a(t, dt);
      t += dt;
      out.push({ sources: sc.sources.map(s => ({ x: +s.x, y: +s.y, z: +(s.z || 0) })), room: { ...sc.room } });
    }
  } catch (e) { err = String(e.message || e); }
  Object.assign(sc.room, before.room); Object.assign(sc.listener, before.listener);
  sc.sources.length = Math.min(sc.sources.length, before.sources.length);
  before.sources.forEach((s, i) => (sc.sources[i] ? Object.assign(sc.sources[i], s) : sc.sources.push(s)));
  out.error = err;
  return out;
}
