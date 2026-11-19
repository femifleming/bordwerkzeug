// The thinking behind the typing drills, with no page in it (so node can test it).
//
// A Mac keyboard (US layout), which finger presses what, how a run is scored, which keys
// are your weak ones, and how a warm-up picks lines that practise them.

// each row: [plain, shifted] per key
export const ROWS = [
  ['`~', '1!', '2@', '3#', '4$', '5%', '6^', '7&', '8*', '9(', '0)', '-_', '=+'],
  ['qQ', 'wW', 'eE', 'rR', 'tT', 'yY', 'uU', 'iI', 'oO', 'pP', '[{', ']}', '\\|'],
  ['aA', 'sS', 'dD', 'fF', 'gG', 'hH', 'jJ', 'kK', 'lL', ';:', '\'"'],
  ['zZ', 'xX', 'cC', 'vV', 'bB', 'nN', 'mM', ',<', '.>', '/?'],
];
// fingers: 0..3 left pinky..index, 4..7 right index..pinky, 8 thumbs
const FINGER_ROWS = [
  [0, 0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7],
  [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7, 7, 7],
  [0, 1, 2, 3, 3, 4, 4, 5, 6, 7, 7],
  [0, 1, 2, 3, 3, 4, 4, 5, 6, 7],
];
export const FINGER_NAMES = ['left pinky', 'left ring', 'left middle', 'left index', 'right index', 'right middle', 'right ring', 'right pinky', 'thumb'];

/** where a character is: { row, col, shift, finger } (or null: Enter is '\n', space is the thumb) */
export function keyOf(ch) {
  if (ch === ' ') return { row: 4, col: 0, shift: false, finger: 8 };
  if (ch === '\n') return { row: 2, col: 11, shift: false, finger: 7, enter: true };
  for (let r = 0; r < ROWS.length; r++)
    for (let c = 0; c < ROWS[r].length; c++) {
      const k = ROWS[r][c].indexOf(ch);
      if (k >= 0) return { row: r, col: c, shift: k === 1, finger: FINGER_ROWS[r][c] };
    }
  return null;
}
/** the shift key to use: the other hand's */
export function shiftSide(ch) { const k = keyOf(ch); return k && k.shift ? (k.finger <= 3 ? 'right' : 'left') : null; }

/**
 * Score a run. `events` are keystrokes in order: { ch: what you pressed, want: what the text
 * wanted, t: milliseconds }. Wrong keys don't move you on (you fix them), so the text is done
 * when every wanted character was pressed right once.
 */
export function score(events, text) {
  const presses = events.filter(e => e.ch !== '\b');
  const right = presses.filter(e => e.ch === e.want).length;
  const wrong = presses.length - right;
  const t0 = events.length ? events[0].t : 0, t1 = events.length ? events[events.length - 1].t : 0;
  const minutes = Math.max((t1 - t0) / 60000, 1 / 600);
  const chars = right;
  return {
    done: right >= countTyped(text),
    chars, wrong,
    accuracy: presses.length ? Math.round(1000 * right / presses.length) / 10 : 100,
    wpm: Math.round(10 * (chars / 5) / minutes) / 10,          // a "word" is 5 characters, by tradition
    seconds: Math.round((t1 - t0) / 100) / 10,
  };
}
/** how many characters you type: leading spaces on a line are filled in for you */
export function countTyped(text) { return toType(text).length; }
export function toType(text) {
  const out = [];
  let lineStart = true;
  for (const ch of text) {
    if (lineStart && ch === ' ') continue;
    lineStart = ch === '\n';
    out.push(ch);
  }
  return out;
}

/** add a run to your key stats: { ch: [presses, misses, total ms] } */
export function learn(stats, events) {
  const s = Object.assign({}, stats);
  let prev = events.length ? events[0].t : 0, missed = new Set();
  for (const e of events) {
    if (e.ch === '\b') continue;
    const k = e.want;
    const v = s[k] ? s[k].slice() : [0, 0, 0];
    if (e.ch !== e.want) { if (!missed.has(k)) { v[1]++; missed.add(k); } }
    else { v[0]++; v[2] += Math.min(3000, e.t - prev); missed.delete(k); }
    s[k] = v; prev = e.t;
  }
  return s;
}

/** your weakest keys, worst first: misses count most, then slowness (needs a few presses to judge) */
export function weakest(stats, n = 8) {
  const all = Object.entries(stats || {}).filter(([k, v]) => v[0] + v[1] >= 3 && k !== '\n' && k !== ' ');
  const avg = all.reduce((a, [, v]) => a + v[2], 0) / Math.max(1, all.reduce((a, [, v]) => a + v[0], 0));
  const badness = ([, v]) => v[1] / (v[0] + v[1]) * 3 + (v[0] ? (v[2] / v[0]) / (avg || 1) : 2);
  return all.sort((a, b) => badness(b) - badness(a)).slice(0, n).map(([k]) => k);
}

/** pick lines to practise: real code, leaning towards lines with your weak keys */
export function pickLines(lines, stats, { count = 5, seed = 1 } = {}) {
  const weak = new Set(weakest(stats, 10));
  let r = seed >>> 0 || 1;
  const rand = () => { r ^= r << 13; r ^= r >>> 17; r ^= r << 5; return (r >>> 0) / 4294967296; };
  const pool = [...new Set(lines.map(l => l.trim()).filter(l => l.length >= 8 && l.length <= 64))];
  const scored = pool.map(l => [l, [...l].filter(c => weak.has(c)).length + rand() * 2]);
  scored.sort((a, b) => b[1] - a[1]);
  const top = scored.slice(0, Math.max(count * 3, 12)).map(x => x[0]);
  const out = [];
  while (out.length < count && top.length) out.push(top.splice(Math.floor(rand() * top.length), 1)[0]);
  return out;
}
