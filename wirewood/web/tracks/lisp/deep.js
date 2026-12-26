// lisp, the deep chapter: the pure parts. No page and no sound card here: node imports this file
// in tests/lisp-deep.test.mjs. The finished pieces of the deep lessons live here (the "deep kit"),
// next to the machinery that loads a step's code and tries it on examples.
//
//   readAll(text), read(text)            the reader again, with ' ` , ,@ as shorthands
//   Closure, evaluate(x, env), apply     an evaluator with quote, quasiquote, set!, begin, real tail calls
//   expand(x, macros), runProgram(text)  macros: code that writes code, gone before anything runs
//   stackNeed(program)                   how deep a flat program's stack gets, worked out before it runs
//   makeArena, cons, mark, sweep ...     a fixed arena of cells and a mark-and-sweep collector
//   fold, simplify, share, rates ...     an optimiser: trees, then a graph, then two rates
//   crc16, frame, receiver, admit ...    the wire: framing, a checksum, a budget
//   judge(code, lab, api)                run a step's code and its checks (the bench and the tests share it)
import * as K from './minnow.js';
import { analyse } from '../signal/dsp.js';

export const SR = K.SR;

// ------------------------------------------------------------------ the reader, with shorthands
const TOKEN = /,@|[()'`,]|[^\s()'`,]+/g;
const SUGAR = new Map([["'", 'quote'], ['`', 'quasiquote'], [',', 'unquote'], [',@', 'unquote-splicing']]);
function at(e, line) { if (line && e && typeof e === 'object' && !e.yourLine) e.yourLine = line; return e; }

/** several expressions, ; comments, and the shorthands 'x `x ,x ,@x. Gives back a list with .lines (list -> line). */
export function readAll(text) {
  const toks = [];
  String(text).split('\n').forEach((line, i) => { for (const m of line.split(';')[0].matchAll(TOKEN)) toks.push({ t: m[0], line: i + 1 }); });
  const lines = new WeakMap();
  let k = 0;
  function one() {
    const tok = toks[k++];
    if (tok.t === '(') {
      const list = [];
      lines.set(list, tok.line);
      for (;;) {
        if (k >= toks.length) throw at(new Error('a ( is never closed: a ) is missing'), tok.line);
        if (toks[k].t === ')') { k++; return list; }
        list.push(one());
      }
    }
    if (tok.t === ')') throw at(new Error('a ) with no ( before it'), tok.line);
    if (SUGAR.has(tok.t)) {
      if (k >= toks.length || toks[k].t === ')') throw at(new Error(`a ${tok.t} with nothing after it`), tok.line);
      const list = [SUGAR.get(tok.t), one()];
      lines.set(list, tok.line);
      return list;
    }
    const n = Number(tok.t);
    return isNaN(n) ? tok.t : n;
  }
  const out = [];
  while (k < toks.length) out.push(one());
  out.lines = lines;
  return out;
}
export function read(text) {
  const forms = readAll(text);
  if (forms.length === 0) throw new Error('there is nothing to read');
  return forms[0];
}

/** a value written back as Lisp text (with the shorthands) */
export function lisp(v) {
  if (Array.isArray(v)) {
    if (v.length === 2 && typeof v[0] === 'string') {
      for (const [mark, word] of SUGAR) if (v[0] === word) return mark + lisp(v[1]);
    }
    return '(' + v.map(lisp).join(' ') + ')';
  }
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(4));
  if (typeof v === 'string') return v;
  if (typeof v === 'function' || v instanceof Closure) return '<a word>';
  if (v === true) return 'true';
  if (v === false) return 'false';
  if (v === undefined) return '<nothing>';
  return String(v);
}
/** the same, broken over lines when it gets long */
export function pretty(v, width = 44, indent = 0) {
  const flat = lisp(v);
  if (!Array.isArray(v) || flat.length + indent <= width || v.length < 2) return flat;
  if (v.length === 2 && typeof v[0] === 'string' && [...SUGAR.values()].includes(v[0])) return flat[0] + pretty(v[1], width, indent + 1);
  const pad = ' '.repeat(indent + 2);
  let head = Array.isArray(v[0]) ? pretty(v[0], width, indent + 1) : lisp(v[0]), from = 1;
  if (typeof v[0] === 'string' && v.length > 2) {                    // (lambda (k) stays on one line; the body goes under it
    const first = lisp(v[1]);
    if (first.length <= 24 && indent + head.length + first.length + 2 <= width) { head += ' ' + first; from = 2; }
  }
  return '(' + head + '\n' + v.slice(from).map(x => pad + pretty(x, width, indent + 2)).join('\n') + ')';
}

// ------------------------------------------------------------------ the evaluator
/** a function the language made: what C would keep (minilisp's TFUNCTION): its names, its body, and the room it was made in */
export class Closure {
  constructor(params, body, env) { this.params = params; this.body = body; this.env = env; }
}
const budget = { n: 0, limit: 400000 };
const tooLong = () => new Error(`that took more than ${budget.limit} steps: does every word that calls itself eventually stop?`);

function bind(f, args) {
  const room = Object.create(f.env);
  const p = f.params;
  if (typeof p === 'string') { room[p] = args; return room; }       // (lambda all ...): every value, as one list
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '.') { room[p[i + 1]] = args.slice(i); break; }     // (a . more): the rest, as a list
    room[p[i]] = args[i];
  }
  return room;
}
/** call a word (a built-in or a Closure) with values */
export function apply(f, args) {
  if (typeof f === 'function') return f(...args);
  if (!(f instanceof Closure)) throw new Error(`${lisp(f)} isn't a word that does something`);
  const room = bind(f, args);
  let v;
  for (const b of f.body) v = evaluate(b, room);
  return v;
}
export function quasi(x, env) {
  if (!Array.isArray(x)) return x;
  if (x[0] === 'unquote') return evaluate(x[1], env);
  const out = [];
  for (const y of x) {
    if (Array.isArray(y) && y[0] === 'unquote-splicing') {
      const v = evaluate(y[1], env);
      if (!Array.isArray(v)) throw new Error(',@ wants a list to pour in, but got ' + lisp(v));
      out.push(...v);
    } else out.push(quasi(y, env));
  }
  return out;
}
function owner(env, name) {
  for (let room = env; room; room = Object.getPrototypeOf(room)) if (Object.prototype.hasOwnProperty.call(room, name)) return room;
  return null;
}
/** the evaluator: a loop, so a call in tail position costs no stack */
export function evaluate(x, env) {
  for (;;) {
    if (++budget.n > budget.limit) throw tooLong();
    if (typeof x === 'number') return x;
    if (typeof x === 'string') {
      if (!(x in env)) throw new Error(`nothing called "${x}" lives here`);
      return env[x];
    }
    if (!Array.isArray(x)) return x;
    if (x.length === 0) throw new Error('an empty list ( ) has nothing to do (write \'() for an empty list of data)');
    const head = x[0];
    if (head === 'quote') return x[1];
    if (head === 'quasiquote') return quasi(x[1], env);
    if (head === 'define') {
      if (typeof x[1] !== 'string') throw new Error('define wants a name first, like (define x 5)');
      env[x[1]] = evaluate(x[2], env);
      return env[x[1]];
    }
    if (head === 'set!') {
      const room = owner(env, x[1]);
      if (!room) throw new Error(`nothing called "${x[1]}" to change (define it first)`);
      room[x[1]] = evaluate(x[2], env);
      return room[x[1]];
    }
    if (head === 'if') { x = evaluate(x[1], env) ? x[2] : (x.length > 3 ? x[3] : 0); continue; }
    if (head === 'lambda') {
      if (!Array.isArray(x[1]) && typeof x[1] !== 'string') throw new Error('lambda wants a list of names first, like (lambda (x) (* x x))');
      return new Closure(x[1], x.slice(2), env);
    }
    if (head === 'begin') {
      for (let i = 1; i < x.length - 1; i++) evaluate(x[i], env);
      x = x.length > 1 ? x[x.length - 1] : 0;
      continue;
    }
    if (head === 'defmacro') throw new Error('defmacro only works at the top of a program, not inside something');
    const f = evaluate(head, env);
    const args = [];
    for (let i = 1; i < x.length; i++) args.push(evaluate(x[i], env));
    if (typeof f === 'function') return f(...args);
    if (!(f instanceof Closure)) throw new Error(`"${Array.isArray(head) ? 'that list' : head}" isn't a word that does something, so it can't start a list`);
    if (f.body.length === 0) return 0;
    env = bind(f, args);
    for (let i = 0; i < f.body.length - 1; i++) evaluate(f.body[i], env);
    x = f.body[f.body.length - 1];
  }
}

/** list words for programs that build programs */
const needList = (l, word) => { if (!Array.isArray(l)) throw new Error(`${word} wants a list, but got ${lisp(l)}`); return l; };
export const LISTS = {
  list: (...xs) => xs,
  first: l => needList(l, 'first')[0],
  second: l => needList(l, 'second')[1],
  third: l => needList(l, 'third')[2],
  rest: l => needList(l, 'rest').slice(1),
  cons: (a, l) => [a, ...needList(l, 'cons')],
  append: (...ls) => [].concat(...ls.map(l => needList(l, 'append'))),
  length: l => needList(l, 'length').length,
  nth: (l, i) => needList(l, 'nth')[i],
  iota: n => Array.from({ length: Math.max(0, Math.round(n)) }, (_, i) => i + 1),
  'null?': l => Array.isArray(l) && l.length === 0,
  'list?': l => Array.isArray(l),
  'number?': v => typeof v === 'number',
  'symbol?': v => typeof v === 'string',
  map: (f, l) => needList(l, 'map').map(v => apply(f, [v])),
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  not: a => !a,
};
/** a room with the numbers, the list words, a gensym, and (with sound) the words that build patches */
export function baseEnv(sound = true) {
  const e = Object.create(sound ? K.soundEnv() : K.STD);
  Object.assign(e, LISTS);
  let g = 0;
  e.gensym = () => 'g__' + (++g);
  return e;
}

/** macros: rewrite every list whose first word is a macro, until none are left. Data in a quote is left alone. */
export function expand(x, macros, depth = 0) {
  if (depth > 200) throw new Error('a macro that keeps turning into itself: it never finishes');
  if (!Array.isArray(x) || x.length === 0) return x;
  const head = x[0];
  if (head === 'quote') return x;
  if (head === 'quasiquote') return ['quasiquote', expandHoles(x[1], macros, depth)];
  if (head === 'lambda') return ['lambda', x[1], ...x.slice(2).map(y => expand(y, macros, depth))];
  if (head === 'defmacro') return ['defmacro', x[1], x[2], ...x.slice(3).map(y => expand(y, macros, depth))];
  if (head === 'define' || head === 'set!') return [head, x[1], ...x.slice(2).map(y => expand(y, macros, depth))];
  if (typeof head === 'string' && Object.prototype.hasOwnProperty.call(macros, head)) return expand(macros[head](...x.slice(1)), macros, depth + 1);
  return x.map(y => expand(y, macros, depth));
}
function expandHoles(x, macros, depth) {
  if (!Array.isArray(x)) return x;
  if (x[0] === 'unquote' || x[0] === 'unquote-splicing') return [x[0], expand(x[1], macros, depth)];
  return x.map(y => expandHoles(y, macros, depth));
}

/**
 * Read, expand and evaluate a whole program, one top-level form at a time (so a macro can use
 * what was defined above it). Gives back { value, forms, expanded, env, macros }.
 */
export function runProgram(text, { sound = true, limit = 400000, env = null, macros = null } = {}) {
  const forms = readAll(text);
  const room = env || baseEnv(sound);
  const M = macros || Object.create(null);
  budget.n = 0; budget.limit = limit;
  const expanded = [];
  let value;
  for (const form of forms) {
    try {
      const e = expand(form, M);
      expanded.push(e);
      if (Array.isArray(e) && e[0] === 'defmacro') {
        if (typeof e[1] !== 'string') throw new Error('defmacro wants a name first, like (defmacro twice (x) ...)');
        const c = new Closure(e[2], e.slice(3), room);
        M[e[1]] = (...args) => apply(c, args);
        value = e[1];
        continue;
      }
      value = evaluate(e, room);
    } catch (err) {
      const deep = /call stack|too much recursion/i.test(String(err && err.message));
      throw at(deep ? new Error('a word that keeps calling itself and never stops (it went thousands of calls deep): does every path reach an end?') : err,
        typeof form === 'object' ? forms.lines.get(form) : undefined);
    }
  }
  return { value, forms, expanded, env: room, macros: M };
}

// ------------------------------------------------------------------ the stack, known before the first sample
/** how many values deep a flat program's stack gets (and an error if an op takes more than is there) */
export function stackNeed(program) {
  let depth = 0, most = 0;
  for (const [word, n] of program) {
    if (word === 'num') depth += 1;
    else {
      if (n > depth) throw new Error(`stack underflow: ${word} takes ${n} but only ${depth} ${depth === 1 ? 'is' : 'are'} there`);
      depth += 1 - n;
    }
    if (depth > most) most = depth;
  }
  return most;
}
/** the stack's height after each op */
export function stackHeights(program) {
  let depth = 0;
  return program.map(([word, n]) => (depth += word === 'num' ? 1 : 1 - n));
}
export function trampoline(f, ...args) {
  let r = f(...args);
  while (typeof r === 'function') r = r();
  return r;
}

// ------------------------------------------------------------------ a fixed arena of cells
// A value is one whole number: above 0 it is that number; 0 is nil (the empty list, and "false");
// below 0 it points at a cell: -3 means "cell 3". A cell is two values: car[i] and cdr[i].
// Free cells are chained through cdr (plain cell numbers; 0 ends the chain), starting at A.free.
export function makeArena(n = 16) {
  const A = { n, car: new Int32Array(n + 1), cdr: new Int32Array(n + 1), mark: new Uint8Array(n + 1), free: 1, roots: [], allocs: 0, collections: 0, visited: 0 };
  for (let i = 1; i <= n; i++) A.cdr[i] = i < n ? i + 1 : 0;
  return A;
}
export function cons(A, a, d) {
  if (A.free === 0) throw new Error('out of cells');
  const i = A.free;
  A.free = A.cdr[i];
  A.car[i] = a;
  A.cdr[i] = d;
  A.allocs++;
  return -i;
}
export function mark(A, v) {
  while (v < 0) {                       // down the cdr in a loop; only the car costs stack
    const i = -v;
    if (A.mark[i]) return;
    A.mark[i] = 1;
    A.visited++;
    mark(A, A.car[i]);
    v = A.cdr[i];
  }
}
export function sweep(A) {
  A.free = 0;
  for (let i = A.n; i >= 1; i--) {
    A.visited++;
    if (A.mark[i]) A.mark[i] = 0;
    else { A.car[i] = 0; A.cdr[i] = A.free; A.free = i; }
  }
}
export function collect(A) {
  for (const r of A.roots) mark(A, r);
  sweep(A);
  A.collections++;
}
/** a cell, collecting first if there are none left (anything not reachable from A.roots is lost) */
export function alloc(A, a, d, consFn = cons, collectFn = collect) {
  if (A.free === 0) {
    collectFn(A);
    if (A.free === 0) throw new Error('out of cells: everything in the arena is still in use');
  }
  return consFn(A, a, d);
}
export function freeCount(A) {
  let n = 0;
  for (let i = A.free; i !== 0 && n <= A.n; i = A.cdr[i]) n++;
  return n;
}
/** a JavaScript list as cells: [1, 2, 3] -> a pointer to (1 2 3) */
export function fromList(A, list, consFn = cons) {
  let v = 0;
  for (let i = list.length - 1; i >= 0; i--) v = consFn(A, Array.isArray(list[i]) ? fromList(A, list[i], consFn) : list[i], v);
  return v;
}
/** cells back into a JavaScript list (stops with an error if the list never ends) */
export function toList(A, v, limit = A.n + 1) {
  const out = [];
  while (v < 0) {
    if (out.length >= limit) throw new Error('this list never ends: a cell in it was freed and used again');
    const a = A.car[-v];
    out.push(a < 0 ? toList(A, a, limit) : a);
    v = A.cdr[-v];
  }
  return out;
}
/** what each cell is just now: 'free', 'live' (reachable from the roots) or 'lost' (garbage) */
export function cellStates(A) {
  const s = new Array(A.n + 1).fill('lost');
  for (let i = A.free, n = 0; i !== 0 && n <= A.n; i = A.cdr[i], n++) s[i] = 'free';
  const seen = new Uint8Array(A.n + 1);
  const walk = v => { while (v < 0 && -v <= A.n && !seen[-v]) { seen[-v] = 1; if (s[-v] !== 'free') s[-v] = 'live'; walk(A.car[-v]); v = A.cdr[-v]; } };
  for (const r of A.roots) walk(r);
  return s;
}
// ------------------------------------------------------------------ an optimiser
export const PURE = ['mul', 'add', 'range'];           // the same values in, the same value out, no memory
export const FRESH = ['noise'];                        // every copy is meant to be different: never merge these
export const BLOCK = 32;

/** work out, once, every pure list whose values are all numbers */
export function fold(x) {
  if (!Array.isArray(x)) return x;
  const args = x.slice(1).map(fold);
  if (PURE.includes(x[0]) && args.every(a => typeof a === 'number')) return K.OPS[x[0]](args);
  return [x[0], ...args];
}
/** times 1, plus 0, times 0: lists that change nothing, or that nothing can come out of */
export function simplify(x) {
  if (!Array.isArray(x)) return x;
  const word = x[0];
  let args = x.slice(1).map(simplify);
  if (word === 'mul') {
    if (args.includes(0)) return 0;
    args = args.filter(a => a !== 1);
    if (args.length === 0) return 1;
    if (args.length === 1) return args[0];
  }
  if (word === 'add') {
    args = args.filter(a => a !== 0);
    if (args.length === 0) return 0;
    if (args.length === 1) return args[0];
  }
  return [word, ...args];
}
/** a tree as a graph: every different thing once (hash-consing). The last node is the output. */
export function share(tree) {
  const nodes = [], seen = new Map();
  function visit(x) {
    let key, node;
    if (typeof x === 'number') { key = 'num ' + x; node = { op: 'num', value: x, args: [] }; }
    else {
      if (!Array.isArray(x) || x.length === 0) throw new Error(`I can't make a node out of ${lisp(x)}`);
      const args = x.slice(1).map(visit);
      key = x[0] + ' ' + args.join(',');
      if (FRESH.includes(x[0])) key += ' #' + nodes.length;
      node = { op: x[0], args };
    }
    if (seen.has(key)) return seen.get(key);
    nodes.push(node);
    seen.set(key, nodes.length - 1);
    return nodes.length - 1;
  }
  visit(tree);
  return nodes;
}
/** each node's rate: 'const' (worked out once), 'control' (once a block) or 'audio' (every sample) */
export function rates(nodes) {
  const r = [];
  for (const node of nodes) {
    const inside = node.args.map(a => r[a]);
    if (node.op === 'num') r.push('const');
    else if (node.op === 'knob') r.push('control');
    else if (PURE.includes(node.op) && !inside.includes('audio')) r.push(inside.includes('control') ? 'control' : 'const');
    else r.push('audio');
  }
  return r;
}
/** ops run for each sample: every audio node, and a block's worth of the control nodes shared out */
export function costPerSample(nodes, rate, block = BLOCK) {
  let audio = 0, control = 0;
  nodes.forEach((n, i) => { if (rate[i] === 'audio') audio++; else if (rate[i] === 'control') control++; });
  return audio + control / block;
}
/** how many ops a graph runs each sample when everything that isn't a number runs every sample */

export const WORK = { n: 0 };
/** a graph's memory: a value for every node, and each node's own drawer (every noise starts from its own seed) */
export function graphMemory(nodes) {
  const state = new Array(nodes.length).fill(0);
  nodes.forEach((n, i) => { if (n.op === 'noise') state[i] = Math.imul(i + 1, 0x9E3779B1) >>> 0; });
  return { vals: new Float64Array(nodes.length), state };
}
/** work out one node from the values of the nodes it uses */
export function step(nodes, id, vals, state) {
  const node = nodes[id];
  if (node.op === 'num') { vals[id] = node.value; return; }
  const op = K.OPS[node.op];
  if (!op) throw new Error(`there's no op called "${node.op}"`);
  WORK.n++;
  const a = node.args, args = new Array(a.length);
  for (let k = 0; k < a.length; k++) args[k] = vals[a[k]];
  vals[id] = op(args, state, id);
}
/** every node, every sample */
export function renderGraph(nodes, seconds = 1, onBlock = null) {
  const n = Math.round(SR * seconds), out = new Float32Array(n), { vals, state } = graphMemory(nodes);
  WORK.n = 0;
  for (let i = 0; i < n; i++) {
    if (onBlock && i % BLOCK === 0) onBlock(i);
    for (let id = 0; id < nodes.length; id++) step(nodes, id, vals, state);
    const v = vals[nodes.length - 1];
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return { samples: out, work: n ? WORK.n / n : 0 };
}
export function runBlock(nodes, rate, vals, state, out, start, block = BLOCK) {
  for (let id = 0; id < nodes.length; id++) if (rate[id] === 'control') step(nodes, id, vals, state);
  for (let s = 0; s < block; s++) {
    for (let id = 0; id < nodes.length; id++) if (rate[id] === 'audio') step(nodes, id, vals, state);
    out[start + s] = vals[nodes.length - 1];
  }
}
/** drive a runBlock: the constants once, then block after block. onBlock(i) is called before each (to move a knob). */
export function renderBlocks(runBlockFn, nodes, rate, seconds = 1, block = BLOCK, onBlock = null) {
  const blocks = Math.floor(SR * seconds / block), n = blocks * block;
  const out = new Float32Array(n), { vals, state } = graphMemory(nodes);
  WORK.n = 0;
  for (let id = 0; id < nodes.length; id++) if (rate[id] === 'const') step(nodes, id, vals, state);
  const primed = WORK.n;
  for (let b = 0; b < blocks; b++) {
    if (onBlock) onBlock(b * block);
    runBlockFn(nodes, rate, vals, state, out, b * block, block);
  }
  for (let i = 0; i < n; i++) if (!Number.isFinite(out[i])) out[i] = 0;
  return { samples: out, work: n ? (WORK.n - primed) / n : 0 };
}
// ------------------------------------------------------------------ the wire
/** CRC-16/CCITT-FALSE: polynomial 0x1021, starting from 0xFFFF. crc16 of the text "123456789" is 0x29B1. */
export function crc16(bytes) {
  let crc = 0xFFFF;
  for (const b of bytes) {
    crc ^= (b & 0xFF) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc;
}
export const ascii = text => [...String(text)].map(c => c.charCodeAt(0) & 0xFF);
export const SYNC = 0xA5;
export const TYPES = { hello: 0x01, info: 0x02, patch: 0x03, ok: 0x04, no: 0x05 };
/** a message for the wire: A5, its type, its length (low byte, high byte), the bytes, then their CRC (low, high) */
export function frame(type, payload = [], crcFn = crc16) {
  const body = [type & 0xFF, payload.length & 0xFF, (payload.length >> 8) & 0xFF, ...payload];
  const c = crcFn(body);
  return [SYNC, ...body, c & 0xFF, (c >> 8) & 0xFF];
}
/** what each byte of a frame is, for the picture */
export function frameRoles(bytes) {
  const len = bytes.length >= 4 ? bytes[2] + bytes[3] * 256 : 0;
  return bytes.map((b, i) => i === 0 ? 'sync' : i === 1 ? 'type' : i < 4 ? 'len' : i < 4 + len ? 'data' : 'crc');
}
/** the device's end: feed it one byte at a time; it gives back a message when one is whole */
export function receiver(max = 1024, crcFn = crc16) {
  let state = 'sync', type = 0, len = 0, got = [], crc = 0;
  return {
    feed(b) {
      if (state === 'sync') { if (b === SYNC) state = 'type'; return undefined; }
      if (state === 'type') { type = b; state = 'len1'; return undefined; }
      if (state === 'len1') { len = b; state = 'len2'; return undefined; }
      if (state === 'len2') {
        len += b * 256; got = [];
        if (len > max) { state = 'sync'; return { error: 'too long' }; }
        state = len > 0 ? 'data' : 'crc1';
        return undefined;
      }
      if (state === 'data') { got.push(b); if (got.length === len) state = 'crc1'; return undefined; }
      if (state === 'crc1') { crc = b; state = 'crc2'; return undefined; }
      state = 'sync';
      crc += b * 256;
      if (crc !== crcFn([type, len & 0xFF, len >> 8, ...got])) return { error: 'checksum' };
      return { type, payload: got };
    },
  };
}
/** feed a receiver many bytes; gives back every message (and error) that came out */
export function feedAll(rx, bytes) {
  const out = [];
  for (const b of bytes) { const m = rx.feed(b); if (m) out.push(m); }
  return out;
}
/**
 * A price list for the budget: rough cycles for each op on a Cortex-M4F, the VM's own
 * fetch-and-switch included. These are estimates in the right proportions (a call to sinf or
 * expf dwarfs a multiply), not measurements: on the real chip you count with its cycle counter.
 */
export const PRICE = { num: 4, sine: 110, saw: 30, square: 30, tri: 30, noise: 12, lp: 130, mul: 8, add: 8, knob: 10, range: 12 };
export function cost(program, price = PRICE) {
  let c = 0;
  for (const [word] of program) c += price[word] ?? 50;
  return c;
}
/** may this patch go to this device? 'ok', or the first reason why not */
export function admit(device, patch) {
  if (device.major !== patch.major) return 'version';
  for (const [word] of patch.program) if (word !== 'num' && !device.words.includes(word)) return 'word';
  if (patch.bytes.length > device.maxBytes) return 'size';
  if (stackNeed(patch.program) > device.stack) return 'stack';
  if (cost(patch.program) > Math.floor(device.hz / device.sr) * 0.7) return 'budget';
  return 'ok';
}
// ------------------------------------------------------------------ the machinery
/** names the deep steps look for in your code, on top of the first chapter's */
export const COLLECT = ['quasi', 'expand', 'apply', 'trampoline', 'isEven', 'isOdd', 'stackNeed', 'cons', 'mark', 'sweep', 'collect', 'pair',
  'fold', 'share', 'rates', 'runBlock', 'crc16', 'receiver', 'admit', 'ship'];
export const KIT = { quasi, expand, apply, trampoline, stackNeed, stackHeights, evaluate, env: K.STD, read, readAll, lisp,
  makeArena, cons, mark, sweep, collect, alloc, freeCount, fromList, toList,
  PURE, FRESH, BLOCK, fold, simplify, share, rates, step, OPS: K.OPS, compile: K.compile, assemble: K.assemble,
  crc16, frame, receiver, admit, cost, PRICE, SYNC, TYPES };

/**
 * Run a step's code and its checks. With lab.lisp the code is minnow Lisp (run by the kit, macros
 * and all); otherwise it is JavaScript that defines pieces. Gives back
 *   { error, line, f, out, results }   results: K.check's rows, one per case
 */
export function judge(code, lab = {}, api = {}) {
  const counter = api.__ww || { n: 0, limit: 5e6 };
  const reset = () => { counter.n = 0; };
  if (lab.lisp) {
    const out = {};
    let r;
    try { r = runProgram(code); }
    catch (e) { return { error: K.friendly(e), line: e && e.yourLine, out, results: [] }; }
    out.value = r.value; out.expanded = r.expanded; out.forms = r.forms;
    if (K.isPatch(r.value)) {
      try {
        out.tree = r.value;
        out.samples = K.render(K.build(r.value), lab.seconds || 1);
        out.info = analyse(out.samples);
      } catch (e) { return { error: K.friendly(e), out, results: [] }; }
    }
    const f = { ...K.KIT, ...KIT, program: code, out,
      run: extra => runProgram(code + '\n' + extra).value,
      expanded: extra => { const p = runProgram(code + '\n' + extra); return p.expanded[p.expanded.length - 1]; } };
    return { f, out, results: K.check(f, lab.cases || [], code, reset) };
  }
  let f;
  try { f = K.load(code, lab.kit || [], { print() {}, Math, SR, CONTROLS: K.CONTROLS, ...api, __ww: counter }, { collect: COLLECT, kit: KIT }); }
  catch (e) { return { error: K.friendly(e), line: K.lineOf(e), results: [] }; }
  const missing = (lab.need || []).filter(n => f[n] === undefined);
  if (missing.length) return { f, missing, results: [] };
  return { f, results: K.check(f, lab.cases || [], code, reset) };
}
