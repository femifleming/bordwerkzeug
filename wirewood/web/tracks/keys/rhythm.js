// Rhythm: what a run's timing says besides speed. No page in here (node tests it).
//
// A run is a list of keystrokes { ch: pressed, want: what the text wanted, t: milliseconds }.
// A wrong key doesn't move you on, so the time from one right key to the next right key (a "gap")
// already holds whatever a slip cost you.
//
//   steadiness   how even the gaps are: the share of them between half and double your median gap
//   pairs        two keys in a row (a bigram) and the gap between them: where your time really goes
//   pairDrill    lines that practise your slowest pairs

import { toType } from './drill.js';

/** the right presses of a run, in order: [{ ch, t }] */
export function rights(events) {
  return (events || []).filter(e => e.ch !== '\b' && e.ch === e.want).map(e => ({ ch: e.want, t: e.t }));
}

/** gaps in ms between one right key and the next */
export function gaps(events) {
  const r = rights(events), out = [];
  for (let i = 1; i < r.length; i++) out.push(r[i].t - r[i - 1].t);
  return out;
}

export function median(list) {
  if (!list.length) return 0;
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * How steady a run was: { steady: 0..100, median: ms, late: gaps over double the median, rushed: under half }.
 * The median (the middle gap) is the beat, not the average: one long pause to think moves an average
 * a lot and a median hardly at all, so a pause costs you one gap, not the whole run.
 */
export function steadiness(events) {
  const g = gaps(events);
  if (g.length < 4) return { steady: 100, median: Math.round(median(g)), late: 0, rushed: 0, gaps: g.length };
  const m = median(g);
  const late = g.filter(x => x > m * 2).length, rushed = g.filter(x => x < m / 2).length;
  return { steady: Math.round(100 * (g.length - late - rushed) / g.length), median: Math.round(m), late, rushed, gaps: g.length };
}

/** the pairs of a run: [[pair, ms]] (pairs across a line end are left out: Enter is its own move) */
export function pairsOf(events) {
  const r = rights(events), out = [];
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1].ch, b = r[i].ch;
    if (a === '\n' || b === '\n') continue;
    out.push([a + b, r[i].t - r[i - 1].t]);
  }
  return out;
}

/** add a run to your pair stats: { 'ab': [times typed, total ms] } (a gap counts for 3 s at most; the rarest pairs are dropped past `cap`) */
export function learnPairs(stats, events, cap = 900) {
  const s = Object.assign({}, stats);
  for (const [p, ms] of pairsOf(events)) {
    const v = s[p] ? s[p].slice() : [0, 0];
    v[0]++; v[1] += Math.min(3000, Math.max(0, ms));
    s[p] = v;
  }
  const keys = Object.keys(s);
  if (keys.length > cap) for (const k of keys.sort((a, b) => s[a][0] - s[b][0]).slice(0, keys.length - cap)) delete s[k];
  return s;
}

/** your slowest pairs, slowest first: [[pair, average ms, times typed]]; a pair needs `min` goes to be judged */
export function slowest(stats, n = 6, min = 3) {
  return Object.entries(stats || {}).filter(([, v]) => v[0] >= min).map(([p, v]) => [p, Math.round(v[1] / v[0]), v[0]])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);
}

/** the average gap over all your pairs, in ms (0 with no stats) */
export function averagePair(stats) {
  let n = 0, ms = 0;
  for (const v of Object.values(stats || {})) { n += v[0]; ms += v[1]; }
  return n ? Math.round(ms / n) : 0;
}

/**
 * Lines to practise your slowest pairs: for each slow pair, the line of `corpus` that holds it most
 * often (each line used once). Returns '' when there is nothing to go on yet.
 */
export function pairDrill(stats, corpus, { count = 4, pairs = 6, min = 3 } = {}) {
  const slow = slowest(stats, pairs, min).map(x => x[0]);
  const pool = [...new Set((corpus || []).map(l => l.trim()).filter(l => l.length >= 6 && l.length <= 64))];
  const times = (line, p) => line.split(p).length - 1;
  const out = [];
  for (const p of slow) {
    if (out.length >= count) break;
    const best = pool.filter(l => !out.includes(l)).map(l => [l, times(l, p)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0];
    if (best) out.push(best[0]);
  }
  return out.join('\n');
}

/** seconds a text takes at a speed (5 characters to the word, leading spaces not typed) */
export function secondsAt(text, wpm) { return Math.ceil(toType(text).length / 5 / wpm * 60); }

/** a name for a speed on code (95% right or better is assumed) */
export function level(wpm) { return wpm >= 40 ? 'at speed' : wpm >= 25 ? 'fluent' : wpm >= 15 ? 'working pace' : 'finding the keys'; }
