// Helpers for running real gforth (through the Mac) and reading what it says. No DOM: node tests use it.

export const MARK = '%%ww-events';

/** your program, plus a last line that prints pebble's event list (if pebble was loaded) for the bench to draw */
export function wrap(code) {
  return code.replace(/\s*$/, '') + `\n[defined] .events [if] cr ." ${MARK}" cr .events [then]\n`;
}

/** splits gforth's output into what you printed and the bench's event list */
export function split(stdout = '') {
  const k = stdout.indexOf(MARK);
  if (k < 0) return { text: stdout, events: parseEvents(stdout) };
  return { text: stdout.slice(0, k).replace(/\n$/, ''), events: parseEvents(stdout.slice(k)) };
}

/** pebble's .events prints lines like "tick   3  note 60" */
export function parseEvents(text = '') {
  const out = [];
  for (const m of String(text).matchAll(/tick\s+(-?\d+)\s+note\s+(-?\d+)/g)) out.push({ tick: +m[1], note: +m[2] });
  return out;
}

/** turns gforth's error report into a line number and a kinder sentence */
export function parseGforthError(stderr = '', code = '') {
  const s = String(stderr);
  const all = [...s.matchAll(/^([\w.\-/ *]+?):(-?\d+):(?:\d+:)?\s*(?:error:\s*)?(.+)$/gm)].filter(m => !/OS command line/.test(m[1]));
  if (!all.length) return s.trim() ? { error: s.trim().split('\n').slice(0, 3).join('\n') } : null;
  const last = all[all.length - 1];
  const mine = all.find(m => /main\.fs$/.test(m[1]));
  const msg = last[3].trim();
  const line = mine ? +mine[2] : undefined;
  const where = line ? `line ${line}` : last[1] + ' line ' + last[2];
  const text = line ? (String(code).split('\n')[line - 1] || '').trim() : '';
  let error;
  if (/Undefined word/i.test(msg)) error = `gforth doesn't know one of the words on ${where}${text ? ` (${text})` : ''}. Check the spelling, and that require pebble.fs comes before pebble's words.`;
  else if (/Stack underflow/i.test(msg)) error = `a word on ${where} wanted more numbers than the stack had (stack underflow).`;
  else if (/compile-only/i.test(msg)) error = `${where} uses a word like if, do, begin or i outside a definition. Put it inside : name ... ; and run name.`;
  else if (/Division by zero/i.test(msg)) error = `${where} divides by 0.`;
  else if (/Unstructured|control structure/i.test(msg)) error = `on ${where}, an if / then or do / loop or begin / until doesn't pair up.`;
  else if (/Invalid memory address/i.test(msg)) error = `${where} used a number as an address that isn't one (a ! or @ with things in the wrong order?).`;
  else error = `${where}: ${msg}`;
  if (mine && last !== mine) error += `  (gforth stopped inside ${last[1]}, line ${last[2]})`;
  return { error, line, raw: msg };
}

/** the ticks where pebble's  k n e  is true, over `ticks` ticks: (t*k) mod n < k */
export function euclid(k, n, ticks) {
  const out = [];
  for (let t = 0; t < ticks; t++) if ((t * k) % n < k) out.push(t);
  return out;
}

/** ticks with a given note, sorted */
export const ticksOf = (events, note) => events.filter(e => note === undefined || e.note === note).map(e => e.tick).sort((a, b) => a - b);
