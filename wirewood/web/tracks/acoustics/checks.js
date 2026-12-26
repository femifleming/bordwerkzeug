// What the checks share. A "no" says what came out, what was expected and, when it can tell, which slip it looks like.
const f = v => typeof v === 'number' ? (Number.isFinite(v) ? String(+v.toPrecision(4)) : String(v)) : Array.isArray(v) || ArrayBuffer.isView(v) ? '[' + Array.from(v).slice(0, 6).map(f).join(', ') + (v.length > 6 ? ', ...' : '') + ']' : v && typeof v === 'object' ? '{ ' + Object.entries(v).map(([k, x]) => `${k}: ${f(x)}`).join(', ') + ' }' : typeof v === 'function' ? 'a function' : JSON.stringify(v);
export { f as fmt };
const slips = [[1000, 'a thousand times too big: milliseconds and seconds, or metres and millimetres?'], [0.001, 'a thousand times too small: seconds and milliseconds?'], [-1, 'the right size with the wrong sign.'], [2, 'exactly twice too big.'], [0.5, 'exactly half.']];
export function same(got, want, tol = 0.01) {
  if (typeof want === 'number') return typeof got === 'number' && Math.abs(got - want) <= tol * Math.abs(want) + 1e-6;
  if (Array.isArray(want) || ArrayBuffer.isView(want)) return !!got && got.length === want.length && Array.from(want).every((w, i) => same(got[i], w, tol));
  if (want && typeof want === 'object') return !!got && Object.keys(want).every(k => same(got[k], want[k], tol));
  return got === want;
}
export function why(got, want) {
  if (got === undefined) return 'nothing came back: is there a return?';
  if (typeof want === 'number' && typeof got === 'number') { const s = slips.find(([k]) => want && same(got, want * k, 0.002)); return s ? s[1] : ''; }
  if (want && want.length !== undefined && got && got.length !== undefined && got.length !== want.length) return `that is ${got.length} long and should be ${want.length}.`;
  return '';
}
/** your function `name`, against the reference, on each list of arguments; `tip` says where to look */
export const fn = (name, ref, cases, tip = '', tol = 0.01) => r => {
  if (!r.ok) return r.error || 'It has not run yet.';
  for (const args of cases) {
    const g = r.call(name, ...args); if (g.error) return g.error;
    const want = ref(...structuredClone(args));
    if (!same(g.value, want, tol)) return `${name}(${args.map(f).join(', ')}) gave ${f(g.value)}; I expected ${f(want)}. ${why(g.value, want)} ${tip}`.trim();
  }
  return true;
};
/** a number or list your code keeps in a name */
export const held = (name, want, tip = '', tol = 0.01) => r => {
  if (!r.ok) return r.error || 'It has not run yet.';
  if (!(name in r.vars)) return `I can't find ${name}. Keep that name, with let in front, at the left edge.`;
  const g = r.vars[name]; return same(g, want, tol) ? true : `${name} is ${f(g)}, and that isn't it. ${why(g, want)} ${tip}`.trim();
};
export const all = (...checks) => r => { for (const c of checks) { const v = c(r); if (v !== true) return v; } return true; };
export const quiz = (q, options, answer, why, wrong) => ({ q, options, answer, why, wrong });
