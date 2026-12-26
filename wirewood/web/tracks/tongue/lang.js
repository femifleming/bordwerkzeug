// tongue's pure core: the little languages the lessons build, written out in full (the "kit"),
// and the machinery that loads your code and tries your functions on examples. No page, no
// sound card: node imports this file in tests/tongue.test.mjs.
//
// The kit (what the lessons build, step by step):
//   NOTES, meaning(word), notes(text)          lesson 1: a word means a note
//   tokenize(text), kind(token)                lesson 2: text cut into tokens (; starts a comment)
//   pitch(token), run(tokens)                  lesson 3: c e g . c' g, x3 repeats
//   WORDS, machine(text)                       lessons 4-5: a stack language with : name ... ;
//   GRID, move(head, grid), turn(head, glyph), step(head, grid)    lesson 6: a playhead on a grid
//   dream(text)                                lesson 7: `the moon is e'` and then `moon moon`
//   count(text), chain(line)                   puzzles
//
// The machinery:
//   load(code, kitNames, api)   run your code, give back the functions it made
//   check(f, cases, code)       try them on examples: [{ label, ok, got, want, error }]
//   trace(machineFn, text)      the stack after every token (for the picture)
//   walk(stepFn, grid, n)       where the playhead goes and what it plays
import { guard } from '../signal/dsp.js';

// ------------------------------------------------------------------ lesson 1
export const NOTES = { c: 60, d: 62, e: 64, f: 65, g: 67, a: 69, b: 71 };
export function meaning(word) { return NOTES[word]; }
export function notes(text) { return text.split(' ').map(meaning); }

// ------------------------------------------------------------------ lesson 2
export function tokenize(text) {
  const tokens = [];
  let word = '', comment = false;
  for (const ch of String(text)) {
    if (ch === '\n') comment = false;
    if (ch === ';') comment = true;
    if (comment || ch === ' ' || ch === '\n' || ch === '\t') {
      if (word !== '') tokens.push(word);
      word = '';
    } else word += ch;
  }
  if (word !== '') tokens.push(word);
  return tokens;
}
export function kind(token) {
  if (token === '.') return 'rest';
  if (/^x\d+$/.test(token)) return 'repeat';
  if (/^[a-g]['',]*$/.test(token)) return 'note';
  return 'unknown';
}
/** for the stack language's token strip */
export function stackKind(token) {
  if (token === ':' || token === ';') return 'mark';
  if (token !== '' && !isNaN(token)) return 'number';
  if (token === 'play' || token === 'rest') return 'note';
  return 'word';
}

// ------------------------------------------------------------------ lesson 3
export function pitch(token) {
  let p = NOTES[token[0]];
  for (const ch of token.slice(1)) {
    if (ch === "'") p += 12;
    if (ch === ',') p -= 12;
  }
  return p;
}
export function run(tokens) {
  const out = [];
  for (const t of tokens) {
    if (t === '.') out.push(null);
    else if (t[0] === 'x') {
      const times = Number(t.slice(1)), last = out[out.length - 1];
      for (let k = 1; k < times; k++) out.push(last);
    } else if (NOTES[t[0]] !== undefined) out.push(pitch(t));
    else throw new Error(`I don't know '${t}'`);
  }
  return out;
}

// ------------------------------------------------------------------ lessons 4 and 5
const pop = s => { if (!s.length) throw new Error('the stack is empty'); return s.pop(); };
export const WORDS = {
  '+': s => s.push(pop(s) + pop(s)),
  '-': s => { const b = pop(s), a = pop(s); s.push(a - b); },
  '*': s => s.push(pop(s) * pop(s)),
  dup: s => { const a = pop(s); s.push(a, a); },
  swap: s => { const b = pop(s), a = pop(s); s.push(b, a); },
  drop: s => { pop(s); },
  over: s => { const b = pop(s), a = pop(s); s.push(a, b, a); },
  play: (s, n) => n.push(pop(s)),
  rest: (s, n) => n.push(null),
};
export function machine(text) {
  const stack = [], notes = [], defs = {};
  const tokens = String(text).trim().split(/\s+/).filter(t => t !== '');
  let budget = 10000;
  while (tokens.length > 0) {
    if (--budget < 0) throw new Error('this program never ends');
    const t = tokens.shift();
    if (t === ':') {
      const name = tokens.shift(), body = [];
      while (tokens.length > 0 && tokens[0] !== ';') body.push(tokens.shift());
      tokens.shift();
      defs[name] = body;
    } else if (defs[t]) tokens.unshift(...defs[t]);
    else if (WORDS[t]) WORDS[t](stack, notes);
    else if (!isNaN(t)) stack.push(Number(t));
    else throw new Error(`I don't know the word '${t}'`);
  }
  return { stack, notes };
}

// ------------------------------------------------------------------ lesson 6
export const GRID = [
  '> c . e . g . v',
  '. . . . . . . .',
  '^ . a . f . . <',
].map(r => r.replace(/ /g, ''));
export const START = () => ({ x: 0, y: 0, dx: 1, dy: 0 });
export function move(head, grid) {
  const w = grid[0].length, h = grid.length;
  return { x: (head.x + head.dx + w) % w, y: (head.y + head.dy + h) % h, dx: head.dx, dy: head.dy };
}
export function turn(head, glyph) {
  if (glyph === '>') return { x: head.x, y: head.y, dx: 1, dy: 0 };
  if (glyph === '<') return { x: head.x, y: head.y, dx: -1, dy: 0 };
  if (glyph === '^') return { x: head.x, y: head.y, dx: 0, dy: -1 };
  if (glyph === 'v') return { x: head.x, y: head.y, dx: 0, dy: 1 };
  return head;
}
export function step(head, grid) {
  const glyph = grid[head.y][head.x];
  const note = NOTES[glyph];
  head = turn(head, glyph);
  head = move(head, grid);
  return { head, note };
}

// ------------------------------------------------------------------ lesson 7 and puzzles
export function dream(text) {
  const names = {}, out = [];
  for (let line of String(text).split('\n')) {
    line = line.split(';')[0];
    const words = line.split(' ').filter(w => w !== '');
    if (words.length === 0) continue;
    if (words[0] === 'the') { names[words[1]] = pitch(words[3]); continue; }
    for (const w of words) {
      if (names[w] !== undefined) out.push(names[w]);
      else if (w === '.') out.push(null);
      else if (NOTES[w[0]] !== undefined) out.push(pitch(w));
      else throw new Error(`nothing called '${w}' lives here`);
    }
  }
  return out;
}
export function count(text) { return tokenize(text).filter(t => kind(t) === 'note').length; }
export function chain(line) {
  const t = String(line).split(' ').filter(w => w !== '');
  const pairs = [];
  for (let i = 1; i + 1 < t.length; i += 2) if (t[i][0] === '-' && t[i].endsWith('>')) pairs.push([t[i - 1], t[i + 1]]);
  return pairs;
}

export const KIT = { NOTES, meaning, notes, tokenize, kind, pitch, run, WORDS, machine, GRID, move, turn, step, dream, count, chain };

// ------------------------------------------------------------------ the machinery

/** the names the bench looks for in your code */
export const COLLECT = ['NOTES', 'meaning', 'notes', 'tokenize', 'kind', 'pitch', 'run', 'WORDS', 'machine', 'song', 'program',
  'GRID', 'move', 'turn', 'step', 'dream', 'LANG', 'count', 'chain'];

/**
 * Runs your code once and gives back what it defined. kitNames: pieces from earlier lessons
 * that are there for you to use (your own definition wins). Throws on mistakes, with .line.
 */
export function load(code, kitNames = [], api = {}, more = null) {   // more: { kit, collect } for the deep chapter
  const kit = kitNames.map(n => (more ? more.kit : KIT)[n]);
  const ret = (more ? more.collect : COLLECT).map(n => `${JSON.stringify(n)}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ');
  const body = `"use strict"; let __ww = 0; return (function () {\n${guard(String(code), '__ww', 5e6)}\n;return { ${ret} };\n})()`;
  let f;
  try { f = new Function(...Object.keys(api), ...kitNames, body); }
  catch (e) { throw mark(e); }
  try { return f(...Object.values(api), ...kit); }
  catch (e) { throw mark(e); }
}
/** which line of your code an error came from (1-based), when we can tell */
export function lineOf(e) {
  if (!e) return undefined;
  if (e.yourLine) return e.yourLine;
  let n;
  if (e.line && !(e.sourceURL && /\.m?js$/.test(e.sourceURL))) n = e.line - 3;
  else { const m = String(e.stack || '').match(/<anonymous>:(\d+)/); if (m) n = +m[1] - 3; }
  return n > 0 ? n : undefined;
}
function mark(e) { if (e && typeof e === 'object') { const l = lineOf(e); if (l) e.yourLine = l; } return e; }

/** JavaScript's complaints, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  const v = m.match(/Can't find variable: (\w+)/)?.[1] || m.match(/(\w+) is not defined/)?.[1];
  if (v) return `I don't know "${v}". Is it spelled the same everywhere (capitals count)? Did you make it with let or function first?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { [ or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError|Unexpected keyword/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|null is not an object|Cannot read propert/.test(m)) return m + ': something here is empty (undefined). Past the end of a list? A name with no value yet?';
  if (/Maximum call stack/.test(m)) return 'A word that uses itself forever (the call stack overflowed): does every word eventually stop?';
  return m;
}

/** a value written out the way you'd type it */
export function show(v, depth = 0) {
  if (v === undefined) return 'nothing (undefined)';
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(4));
  if (typeof v === 'function') return 'a function';
  if (Array.isArray(v)) return depth > 3 ? '[…]' : '[' + v.map(x => x === undefined ? 'undefined' : show(x, depth + 1)).join(', ') + ']';
  if (typeof v === 'object') return depth > 3 ? '{…}' : '{ ' + Object.entries(v).map(([k, x]) => k + ': ' + show(x, depth + 1)).join(', ') + ' }';
  return String(v);
}

/** the same value? (lists and objects compared inside; numbers to 1e-9) */
export function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 || (a !== a && b !== b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
  }
  return a === b;
}

/**
 * Tries your functions on examples. A case is
 *   { label, run: (f, code) => value, want }        the value should be `want`
 *   { label, run, throws: true | 'words' }           it should stop with an error (whose message includes 'words')
 *   { label, run, test: value => true | 'why not' }  anything else
 */
export function check(f, cases = [], code = '') {
  return cases.map(c => {
    const r = { label: c.label, want: c.want, ok: false };
    try {
      r.got = c.run(f, code);
      if (c.throws) r.why = 'it should have stopped with an error, but it gave back ' + show(r.got);
      else if (c.test) { const v = c.test(r.got); r.ok = v === true; if (!r.ok) r.why = typeof v === 'string' ? v : 'not quite'; }
      else { r.ok = same(r.got, c.want); if (!r.ok) r.why = `got ${show(r.got)}, wanted ${show(c.want)}`; }
    } catch (e) {
      const msg = String(e && e.message || e);
      if (c.throws) {
        r.ok = c.throws === true || msg.toLowerCase().includes(String(c.throws).toLowerCase());
        r.got = 'error: ' + msg;
        if (!r.ok) r.why = `it stopped, but the message ("${msg}") should mention ${show(c.throws)}`;
      } else { r.error = friendly(e); r.line = lineOf(e); r.why = 'it stopped with: ' + r.error; }
    }
    return r;
  });
}

/** for the picture: the stack after each token (by running the first k tokens) */
export function trace(machineFn, text) {
  const tokens = String(text).trim().split(/\s+/).filter(t => t !== '');
  const out = [];
  for (let k = 1; k <= tokens.length && k <= 40; k++) {
    let stack = null, error = null;
    try { const r = machineFn(tokens.slice(0, k).join(' ')); stack = r && r.stack ? r.stack.slice() : null; }
    catch (e) { error = String(e && e.message || e); }
    out.push({ token: tokens[k - 1], stack, error });
  }
  return out;
}

/** n steps of a playhead: [{ x, y, note }] (stops early, with .error, if a step breaks) */
export function walk(stepFn, grid, n = 32, head = START()) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let r;
    try { r = stepFn(head, grid); }
    catch (e) { out.error = friendly(e); out.line = lineOf(e); break; }
    if (!r || !r.head) { out.error = 'step( ) should give back { head, note }'; break; }
    out.push({ x: head.x, y: head.y, note: r.note });
    head = r.head;
    if (!(head.x >= 0 && head.y >= 0 && head.y < grid.length && head.x < grid[0].length)) { out.error = 'the playhead walked off the grid at ' + show({ x: head.x, y: head.y }); break; }
  }
  return out;
}
