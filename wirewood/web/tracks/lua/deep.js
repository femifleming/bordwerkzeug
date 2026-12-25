// The deep chapter's pure half (no DOM: node tests import it): small readers that the checks use
// to measure what a Lua program printed. A result `r` is what runLua() in proto.js returns.

/** the printed lines that were not note / rest / hit / hz / at, trimmed */
export const textLines = r => ((r && r.text) || []).map(l => String(l).trim());

/** the rest of the first printed line that starts with `key ` ("calls 4" -> "4"), or undefined */
export function val(r, key) {
  const l = textLines(r).find(l => l === key || l.startsWith(key + ' '));
  return l === undefined ? undefined : l.slice(key.length).trim();
}

/** the same, as a number ("slow 7978 KB" -> 7978); NaN when the line is missing */
export function num(r, key) {
  const v = val(r, key);
  return v === undefined ? NaN : parseFloat(v);
}

/** does any printed text line match? */
export const has = (r, re) => textLines(r).some(l => re.test(l));

/** every printed text line that matches */
export const all = (r, re) => textLines(r).filter(l => re.test(l));

/** what was played, in order, as one string: "60 . 64 kick 220" (a dot is a rest, hz is rounded) */
export const shape = r => ((r && r.events) || []).map(e =>
  e.kind === 'rest' ? '.' : e.kind === 'note' ? e.midi : e.kind === 'hit' ? e.drum : Math.round(e.hz)).join(' ');

/** the last "N passed, M failed" line of a test run, or null */
export function tally(r) {
  const lines = textLines(r);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^(\d+) passed, (\d+) failed$/);
    if (m) return { passed: +m[1], failed: +m[2] };
  }
  return null;
}

/** do these lines appear among the printed text, in this order (other lines may sit between)? */
export function inOrder(r, wanted) {
  let k = 0;
  for (const l of textLines(r)) if (k < wanted.length && l === wanted[k]) k++;
  return k === wanted.length;
}

/** a few words to add to a "not yet" when the program stopped with an error */
export const stopped = r => (r && r.ok === false) ? ' (It stopped with a problem: the console says which line.)' : '';

/** the notes with the time each one starts: [[60, 0], [64, 0.25]] */
export const timed = r => ((r && r.events) || []).filter(e => e.kind === 'note').map(e => [e.midi, Math.round(e.at * 1000) / 1000]);
