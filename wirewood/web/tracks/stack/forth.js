// A small Forth, written in JavaScript, for the stack bench. No DOM here: node tests import it.
//
// It reads your text as words separated by spaces. A number goes on the stack; any other word is
// looked up in the dictionary and run. `: name ... ;` adds a word to the dictionary. That's it:
// that is the whole of Forth's grammar, and why you can grow a music language out of it.
//
//   const vm = makeForth()
//   const r = vm.run('3 4 + .')      -> { ok, out: '7 ', stack: [], trace: [...], events: [...], error, line }
//   vm.run('5 square')                runs more code in the same dictionary (checks use this)
//
// The trace is what the bench animates: one entry for every word that ran, with the stack after it.
// Each stack cell has an id, so the bench can tell a cell that moved from a cell that was made.
//
// Like gforth: / and mod round down (floored), true is -1, words are case-insensitive, and
// if / do / begin only work inside a definition.

export const CELL = 8;                       // bytes in a cell, as on a 64-bit gforth
const MAX_STEPS = 200000;                    // a loop that never ends stops here
const MAX_TRACE = 3000;
const MAX_EVENTS = 512;

class ForthError extends Error {
  constructor(msg, tok) { super(msg); this.tok = tok; }
}

/** what each built-in word does to the stack, and in a few words what it's for (the bench shows it) */
export const DOCS = {
  '+': ['( a b -- a+b )', 'adds the top two'], '-': ['( a b -- a-b )', 'takes the top from the one under it'],
  '*': ['( a b -- a*b )', 'multiplies'], '/': ['( a b -- a/b )', 'divides, whole numbers only (rounds down)'],
  'mod': ['( a b -- rest )', 'what is left over after a / b'], '/mod': ['( a b -- rest quotient )', 'both at once'],
  'negate': ['( a -- -a )', 'flips the sign'], 'abs': ['( a -- |a| )', 'drops the minus sign'],
  'min': ['( a b -- smaller )', 'keeps the smaller'], 'max': ['( a b -- bigger )', 'keeps the bigger'],
  '1+': ['( a -- a+1 )', 'one more'], '1-': ['( a -- a-1 )', 'one less'], '2*': ['( a -- a*2 )', 'doubles'], '2/': ['( a -- a/2 )', 'halves'],
  'dup': ['( a -- a a )', 'copies the top'], 'drop': ['( a -- )', 'throws the top away'],
  'swap': ['( a b -- b a )', 'swaps the top two'], 'over': ['( a b -- a b a )', 'copies the second one to the top'],
  'rot': ['( a b c -- b c a )', 'pulls the third one up to the top'], '-rot': ['( a b c -- c a b )', 'pushes the top down to third'],
  'nip': ['( a b -- b )', 'throws away the second'], 'tuck': ['( a b -- b a b )', 'tucks a copy of the top under the second'],
  '2dup': ['( a b -- a b a b )', 'copies the top two'], '2drop': ['( a b -- )', 'throws away the top two'],
  '2swap': ['( a b c d -- c d a b )', 'swaps two pairs'], '2over': ['( a b c d -- a b c d a b )', 'copies the second pair'],
  '?dup': ['( a -- a a | 0 )', 'copies the top, unless it is 0'], 'pick': ['( ... n -- ... x )', 'copies the item n down'],
  'depth': ['( -- n )', 'how many things are on the stack'], 'clearstack': ['( ... -- )', 'empties the stack'],
  '.': ['( a -- )', 'prints the top and takes it away'], '.s': ['( -- )', 'shows the whole stack without changing it'],
  'cr': ['( -- )', 'starts a new line'], 'emit': ['( c -- )', 'prints one character by its number'],
  'space': ['( -- )', 'prints a space'], 'spaces': ['( n -- )', 'prints n spaces'], '."': ['( -- )', 'prints the text up to the next "'],
  '=': ['( a b -- flag )', 'true (-1) if equal'], '<>': ['( a b -- flag )', 'true if different'],
  '<': ['( a b -- flag )', 'true if a is less than b'], '>': ['( a b -- flag )', 'true if a is more than b'],
  '<=': ['( a b -- flag )', 'true if a is at most b'], '>=': ['( a b -- flag )', 'true if a is at least b'],
  '0=': ['( a -- flag )', 'true if a is 0'], '0<>': ['( a -- flag )', 'true if a is not 0'], '0<': ['( a -- flag )', 'true if a is below 0'], '0>': ['( a -- flag )', 'true if a is above 0'],
  'and': ['( a b -- a&b )', 'both (bit by bit)'], 'or': ['( a b -- a|b )', 'either (bit by bit)'], 'xor': ['( a b -- a^b )', 'one but not both'],
  'invert': ['( a -- ~a )', 'flips every bit: true <-> false'], 'true': ['( -- -1 )', 'Forth\'s yes'], 'false': ['( -- 0 )', 'Forth\'s no'],
  'if': ['( flag -- )', 'runs what follows only if the flag is true'], 'else': ['( -- )', 'otherwise, this part'], 'then': ['( -- )', 'the end of the if'],
  'do': ['( limit start -- )', 'counts from start up to limit-1'], '?do': ['( limit start -- )', 'like do, but skips the loop if there is nothing to count'], 'loop': ['( -- )', 'adds 1 to the count, and goes back to do'],
  '+loop': ['( n -- )', 'adds n to the count, and goes back to do'], 'i': ['( -- n )', 'the count of the loop you are in'],
  'j': ['( -- n )', 'the count of the loop outside this one'], 'leave': ['( -- )', 'jumps out of the loop'],
  'begin': ['( -- )', 'marks where to come back to'], 'until': ['( flag -- )', 'goes back to begin until the flag is true'],
  'while': ['( flag -- )', 'carries on while the flag is true, else jumps past repeat'], 'repeat': ['( -- )', 'goes back to begin'],
  'again': ['( -- )', 'goes back to begin, forever'], 'exit': ['( -- )', 'leaves this word now'], 'recurse': ['( -- )', 'runs this word again, inside itself'],
  ':': ['( -- )', 'starts a new word'], ';': ['( -- )', 'ends the new word'],
  'variable': ['( -- )', 'makes a named box for one number'], 'constant': ['( n -- )', 'gives a number a name'],
  'create': ['( -- )', 'names the next free memory'], ',': ['( n -- )', 'puts n into the next free cell of memory'],
  'allot': ['( n -- )', 'reserves n bytes of memory'], 'cells': ['( n -- bytes )', 'how many bytes n cells take'],
  'cell+': ['( addr -- addr+8 )', 'the address of the next cell'], 'here': ['( -- addr )', 'the next free address'],
  '@': ['( addr -- n )', 'fetches the number kept at an address'], '!': ['( n addr -- )', 'stores n at an address'],
  '+!': ['( n addr -- )', 'adds n to what is kept at an address'], '?': ['( addr -- )', 'prints what is kept at an address'],
  'random': ['( n -- r )', 'a random number from 0 to n-1'], 'words': ['( -- )', 'lists the words you made'],
  'note': ['( midi -- )', 'plays a note (60 is middle C) and moves on one step'], 'rest': ['( -- )', 'one step of silence'],
  'tone': ['( hz -- )', 'plays a frequency in hertz and moves on one step'], 'beat': ['( ms -- )', 'how long one step lasts, in milliseconds'],
  'kick': ['( -- )', 'a kick drum, one step'], 'snare': ['( -- )', 'a snare, one step'], 'hat': ['( -- )', 'a hi-hat, one step'],
  'bye': ['( -- )', 'stops the program'],
};

const COMPILE_ONLY = new Set(['if', 'else', 'then', 'do', '?do', 'loop', '+loop', 'i', 'j', 'leave', 'begin', 'until', 'while', 'repeat', 'again', 'exit', 'recurse', ';']);

/** splits source into words, each with its line and column; skips \ and ( ) comments; keeps ." text */
export function tokenize(src) {
  const toks = [];
  let i = 0, line = 1, col = 1;
  const n = src.length;
  const adv = () => { if (src[i] === '\n') { line++; col = 1; } else col++; i++; };
  while (i < n) {
    while (i < n && /\s/.test(src[i])) adv();
    if (i >= n) break;
    const l = line, c = col, start = i;
    while (i < n && !/\s/.test(src[i])) adv();
    const text = src.slice(start, i);
    const low = text.toLowerCase();
    if (low === '\\') { while (i < n && src[i] !== '\n') adv(); continue; }
    if (low === '(') {
      while (i < n && src[i] !== ')') adv();
      if (i >= n) toks.push({ text: '(', line: l, col: c, bad: 'this ( comment never closes: add a )' });
      else adv();
      continue;
    }
    if (low === '."' || low === '.(' ) {
      const end = low === '."' ? '"' : ')';
      if (i < n) adv();                      // the one space after ."
      const s0 = i;
      while (i < n && src[i] !== end) adv();
      const str = src.slice(s0, i);
      if (i >= n) toks.push({ text, line: l, col: c, bad: `this ${text} text never closes: add a ${end}` });
      else { adv(); toks.push({ text, line: l, col: c, str, len: i - start }); }
      continue;
    }
    toks.push({ text, line: l, col: c, len: text.length });
  }
  return toks;
}

const isNum = t => /^-?\d+$/.test(t);
const floorDiv = (a, b) => Math.floor(a / b);
const floorMod = (a, b) => a - b * Math.floor(a / b);
const flag = b => (b ? -1 : 0);

export function makeForth({ seed = 1 } = {}) {
  const dict = new Map();                    // name -> word
  const userWords = [];                      // names you defined, in order
  const mem = new Map();                     // address -> number
  let here = 1000;
  let stack = [], rstack = [], out = '', events = [], trace = [];
  let ids = 0, steps = 0, now = 0, stepLen = 0.25, rnd = seed, stopped = false;
  let curTok = null, frames = [];

  // ------------------------------------------------------------ the stack, cell by cell
  const cell = (v, label) => ({ v, id: ++ids, label });
  const push = (v, label) => { stack.push(cell(v, label)); };
  const need = (n, name) => {
    if (stack.length < n) {
      const has = stack.length;
      throw new ForthError(`${name} needs ${n} number${n > 1 ? 's' : ''} on the stack, but there ${has === 1 ? 'is' : 'are'} only ${has}.`, curTok);
    }
  };
  const pop = () => stack.pop().v;
  const popc = () => stack.pop();
  const peekc = (k = 0) => stack[stack.length - 1 - k];

  const fetch = a => {
    if (!mem.has(a)) { if (a < 1000 || a >= here) throw new ForthError(`${a} isn't an address I gave out (use a variable's name to get its address).`, curTok); return 0; }
    return mem.get(a);
  };
  const store = (a, v) => {
    if (a < 1000 || a >= here) throw new ForthError(`${a} isn't an address I gave out (use a variable's name to get its address).`, curTok);
    mem.set(a, v);
  };
  const print = s => { out += s; if (out.length > 20000) throw new ForthError('that printed an awful lot: is a loop going round forever?', curTok); };
  const event = e => { if (events.length < MAX_EVENTS) events.push(e); };

  // ------------------------------------------------------------ built-in words
  const prim = (name, n, fn) => dict.set(name, { kind: 'prim', name, n, fn });
  const bin = (name, f) => prim(name, 2, () => { const b = pop(), a = pop(); push(f(a, b)); });
  const un = (name, f) => prim(name, 1, () => push(f(pop())));
  bin('+', (a, b) => a + b); bin('-', (a, b) => a - b); bin('*', (a, b) => a * b);
  bin('/', (a, b) => { if (b === 0) throw new ForthError('dividing by 0: there is no answer to that.', curTok); return floorDiv(a, b); });
  bin('mod', (a, b) => { if (b === 0) throw new ForthError('mod 0: dividing by 0 has no answer.', curTok); return floorMod(a, b); });
  prim('/mod', 2, () => { const b = pop(), a = pop(); if (b === 0) throw new ForthError('dividing by 0: there is no answer to that.', curTok); push(floorMod(a, b)); push(floorDiv(a, b)); });
  un('negate', a => -a); un('abs', a => Math.abs(a)); bin('min', Math.min); bin('max', Math.max);
  un('1+', a => a + 1); un('1-', a => a - 1); un('2*', a => a * 2); un('2/', a => floorDiv(a, 2));
  bin('=', (a, b) => flag(a === b)); bin('<>', (a, b) => flag(a !== b)); bin('<', (a, b) => flag(a < b)); bin('>', (a, b) => flag(a > b));
  bin('<=', (a, b) => flag(a <= b)); bin('>=', (a, b) => flag(a >= b));
  un('0=', a => flag(a === 0)); un('0<>', a => flag(a !== 0)); un('0<', a => flag(a < 0)); un('0>', a => flag(a > 0));
  bin('and', (a, b) => a & b); bin('or', (a, b) => a | b); bin('xor', (a, b) => a ^ b); un('invert', a => ~a);
  prim('true', 0, () => push(-1)); prim('false', 0, () => push(0));
  // stack words keep the cells themselves (with their ids), so the bench can show them moving
  prim('dup', 1, () => { const a = peekc(); push(a.v, a.label); });
  prim('drop', 1, () => { popc(); });
  prim('swap', 2, () => { const b = popc(), a = popc(); stack.push(b, a); });
  prim('over', 2, () => { const a = peekc(1); push(a.v, a.label); });
  prim('rot', 3, () => { const c = popc(), b = popc(), a = popc(); stack.push(b, c, a); });
  prim('-rot', 3, () => { const c = popc(), b = popc(), a = popc(); stack.push(c, a, b); });
  prim('nip', 2, () => { const b = popc(); popc(); stack.push(b); });
  prim('tuck', 2, () => { const b = popc(), a = popc(); stack.push(cell(b.v, b.label), a, b); });
  prim('2dup', 2, () => { const a = peekc(1), b = peekc(); push(a.v, a.label); push(b.v, b.label); });
  prim('2drop', 2, () => { popc(); popc(); });
  prim('2swap', 4, () => { const d = popc(), c = popc(), b = popc(), a = popc(); stack.push(c, d, a, b); });
  prim('2over', 4, () => { const a = peekc(3), b = peekc(2); push(a.v, a.label); push(b.v, b.label); });
  prim('?dup', 1, () => { const a = peekc(); if (a.v !== 0) push(a.v, a.label); });
  prim('pick', 1, () => { const k = pop(); need(k + 1, 'pick'); const a = peekc(k); push(a.v, a.label); });
  prim('depth', 0, () => push(stack.length));
  prim('clearstack', 0, () => { stack = []; });
  // printing
  prim('.', 1, () => print(pop() + ' '));
  prim('.s', 0, () => print(`<${stack.length}> ` + stack.map(c => c.v + ' ').join('')));
  prim('cr', 0, () => print('\n')); prim('emit', 1, () => print(String.fromCharCode(pop())));
  prim('space', 0, () => print(' ')); prim('spaces', 1, () => print(' '.repeat(Math.max(0, Math.min(200, pop())))));
  // memory
  prim('@', 1, () => push(fetch(pop()))); prim('!', 2, () => { const a = pop(), v = pop(); store(a, v); });
  prim('+!', 2, () => { const a = pop(), v = pop(); store(a, fetch(a) + v); });
  prim('?', 1, () => print(fetch(pop()) + ' '));
  un('cells', a => a * CELL); un('cell+', a => a + CELL);
  prim('here', 0, () => push(here));
  prim(',', 1, () => { mem.set(here, pop()); here += CELL; });
  prim('allot', 1, () => { const k = pop(); for (let a = here; a < here + k; a += CELL) mem.set(a, 0); here += Math.max(0, k); });
  prim('random', 1, () => { const k = pop(); rnd = (rnd * 1103515245 + 12345) % 2147483648; push(k > 0 ? Math.floor(rnd / 2147483648 * k) : 0); });
  prim('words', 0, () => print(userWords.slice().reverse().join(' ') + ' '));
  prim('bye', 0, () => { stopped = true; });
  // sound: time moves on one step with every sound word
  const sound = e => { event(Object.assign({ at: +now.toFixed(4), dur: +(stepLen * 0.9).toFixed(4) }, e)); now += stepLen; };
  prim('note', 1, () => { const m = pop(); sound({ kind: 'note', midi: m, freq: 440 * Math.pow(2, (m - 69) / 12) }); });
  prim('tone', 1, () => { const f = pop(); sound({ kind: 'tone', freq: f, midi: 69 + 12 * Math.log2(Math.max(1, f) / 440) }); });
  prim('rest', 0, () => { now += stepLen; });
  prim('beat', 1, () => { const ms = pop(); if (ms < 20 || ms > 4000) throw new ForthError('beat wants milliseconds between 20 and 4000.', curTok); stepLen = ms / 1000; });
  for (const d of ['kick', 'snare', 'hat']) prim(d, 0, () => sound({ kind: d }));

  // ------------------------------------------------------------ running compiled words
  // A colon word is a list of ops: lit, word, str, jz (jump if zero), jmp, do, loop, +loop, i, j, leave, exit.
  function record(tok) {
    if (trace.length < MAX_TRACE) trace.push({
      word: tok.text, line: tok.line, col: tok.col, len: tok.len || tok.text.length,
      stack: stack.map(c => ({ v: c.v, id: c.id, label: c.label })), out: out.length, events: events.length,
      inside: frames.map(f => f.word.name),
    });
  }
  function tick() { if (++steps > MAX_STEPS) throw new ForthError('this ran for a very long time, so I stopped it: does a loop ever end?', curTok); }

  function execute(w, tok) {
    curTok = tok;
    if (w.kind === 'prim') { if (w.n) need(w.n, tok.text); w.fn(); record(tok); return; }
    if (w.kind === 'var' || w.kind === 'create') { push(w.addr, w.name); record(tok); return; }
    if (w.kind === 'const') { push(w.v); record(tok); return; }
    // a colon word: run its ops with a little frame stack (no JavaScript recursion, so deep loops are fine)
    record(tok);
    const base = frames.length;
    frames.push({ word: w, pc: 0, loops: [] });
    while (frames.length > base && !stopped) {
      const f = frames[frames.length - 1];
      if (f.pc >= f.word.code.length) { frames.pop(); continue; }
      const op = f.word.code[f.pc++];
      tick();
      curTok = op.tok;
      switch (op.op) {
        case 'lit': push(op.v); record(op.tok); break;
        case 'str': print(op.s); record(op.tok); break;
        case 'word': {
          const x = op.w;
          if (x.kind === 'colon') { if (frames.length > 400) throw new ForthError(`${x.name} calls itself too deeply: does it ever stop?`, op.tok); record(op.tok); frames.push({ word: x, pc: 0, loops: [] }); }
          else { if (x.kind === 'prim' && x.n) need(x.n, op.tok.text); if (x.kind === 'prim') x.fn(); else if (x.kind === 'const') push(x.v); else push(x.addr, x.name); record(op.tok); }
          break;
        }
        case 'jz': need(1, op.tok.text); { const v = pop(); record(op.tok); if (v === 0) f.pc = op.to; } break;
        case 'jmp': record(op.tok); f.pc = op.to; break;
        case 'do': case '?do': {
          need(2, op.tok.text); const start = pop(), limit = pop(); record(op.tok);
          if (op.op === '?do' && start === limit) { f.pc = op.end; break; }
          f.loops.push({ i: start, limit, end: op.end }); break;
        }
        case 'loop': case '+loop': {
          const L = f.loops[f.loops.length - 1];
          let inc = 1;
          if (op.op === '+loop') { need(1, '+loop'); inc = pop(); }
          const before = L.i - L.limit; L.i += inc; const after = L.i - L.limit;
          const done = op.op === 'loop' ? L.i >= L.limit : inc >= 0 ? (before < 0 && after >= 0) : (before >= 0 && after < 0);
          record(op.tok);
          if (done) f.loops.pop(); else f.pc = op.to;
          break;
        }
        case 'i': case 'j': {
          const L = f.loops[f.loops.length - (op.op === 'i' ? 1 : 2)];
          if (!L) throw new ForthError(`${op.op} only means something inside a do ... loop.`, op.tok);
          push(L.i); record(op.tok); break;
        }
        case 'leave': { const L = f.loops.pop(); record(op.tok); f.pc = L.end; break; }
        case 'exit': record(op.tok); frames.pop(); break;
        case 'self': record(op.tok); frames.push({ word: f.word, pc: 0, loops: [] }); break;
      }
    }
  }

  // ------------------------------------------------------------ compiling a definition
  function compile(name, nameTok, toks, k) {
    const w = { kind: 'colon', name, code: [], line: nameTok.line };
    const code = w.code, ctl = [];
    for (; k < toks.length; k++) {
      const t = toks[k], low = t.text.toLowerCase();
      if (t.bad) throw new ForthError(t.bad, t);
      if (low === ';') {
        if (ctl.length) { const o = ctl[ctl.length - 1]; throw new ForthError(`this ${o.kind} has no ${o.kind === 'if' || o.kind === 'else' ? 'then' : o.kind === 'do' ? 'loop' : 'until or repeat'} before the ;`, o.tok); }
        return [w, k];
      }
      if (low === ':') throw new ForthError(`a new : before the last word (${name}) was finished: is a ; missing?`, t);
      if (low === '."') { code.push({ op: 'str', s: t.str, tok: t }); continue; }
      if (low === '.(') continue;
      if (isNum(t.text)) { code.push({ op: 'lit', v: parseInt(t.text, 10), tok: t }); continue; }
      switch (low) {
        case 'if': ctl.push({ kind: 'if', at: code.length, tok: t }); code.push({ op: 'jz', to: -1, tok: t }); continue;
        case 'else': {
          const o = ctl.pop();
          if (!o || o.kind !== 'if') throw new ForthError('this else has no if before it.', t);
          code.push({ op: 'jmp', to: -1, tok: t });
          code[o.at].to = code.length;
          ctl.push({ kind: 'else', at: code.length - 1, tok: t });
          continue;
        }
        case 'then': {
          const o = ctl.pop();
          if (!o || (o.kind !== 'if' && o.kind !== 'else')) throw new ForthError('this then has no if before it.', t);
          code[o.at].to = code.length;
          continue;
        }
        case 'begin': ctl.push({ kind: 'begin', at: code.length, tok: t }); continue;
        case 'until': case 'again': {
          const o = ctl.pop();
          if (!o || o.kind !== 'begin') throw new ForthError(`this ${low} has no begin before it.`, t);
          code.push({ op: low === 'until' ? 'jz' : 'jmp', to: o.at, tok: t });
          continue;
        }
        case 'while': {
          const o = ctl[ctl.length - 1];
          if (!o || o.kind !== 'begin') throw new ForthError('this while has no begin before it.', t);
          o.whiles = (o.whiles || []).concat(code.length);
          code.push({ op: 'jz', to: -1, tok: t });
          continue;
        }
        case 'repeat': {
          const o = ctl.pop();
          if (!o || o.kind !== 'begin') throw new ForthError('this repeat has no begin before it.', t);
          code.push({ op: 'jmp', to: o.at, tok: t });
          for (const wi of o.whiles || []) code[wi].to = code.length;
          continue;
        }
        case 'do': case '?do': ctl.push({ kind: 'do', at: code.length, tok: t, leaves: [] }); code.push({ op: low, tok: t }); continue;
        case 'loop': case '+loop': {
          const o = ctl.pop();
          if (!o || o.kind !== 'do') throw new ForthError(`this ${low} has no do before it.`, t);
          code.push({ op: low, to: o.at + 1, tok: t });
          code[o.at].end = code.length;
          for (const li of o.leaves) code[li].end = code.length;
          continue;
        }
        case 'leave': {
          const o = [...ctl].reverse().find(c => c.kind === 'do');
          if (!o) throw new ForthError('leave only works inside do ... loop.', t);
          o.leaves.push(code.length); code.push({ op: 'leave', tok: t }); continue;
        }
        case 'i': case 'j': case 'exit': code.push({ op: low, tok: t }); continue;
        case 'recurse': code.push({ op: 'self', tok: t }); continue;
        case 'variable': case 'constant': case 'create':
          throw new ForthError(`make ${low}s outside a definition (before the :).`, t);
      }
      const x = dict.get(low);
      if (!x) {
        if (low === name) throw new ForthError(`${t.text} can't use itself by name while it's being made: write recurse instead.`, t);
        throw new ForthError(unknown(t.text), t);
      }
      code.push({ op: 'word', w: x, tok: t });
    }
    throw new ForthError(`the word ${name} never ends: add a ; at the end of it.`, nameTok);
  }

  function unknown(text) {
    if (/^-?\d+\.\d+$/.test(text)) return `${text}: this Forth only knows whole numbers (no decimal point).`;
    return `I don't know the word "${text}". Is it spelled right? A word has to be made (with : ${text} ... ;) before it's used.`;
  }

  // ------------------------------------------------------------ the outer interpreter
  function run(src, { fresh = false } = {}) {
    if (fresh) { stack = []; }
    out = ''; events = []; trace = []; steps = 0; now = 0; stopped = false; frames = []; rnd = seed;
    const toks = tokenize(src);
    let err = null;
    try {
      for (let k = 0; k < toks.length && !stopped; k++) {
        const t = toks[k], low = t.text.toLowerCase();
        curTok = t;
        if (t.bad) throw new ForthError(t.bad, t);
        if (low === '."' || low === '.(') { print(t.str); record(t); continue; }
        if (isNum(t.text)) { tick(); push(parseInt(t.text, 10)); record(t); continue; }
        if (low === ':') {
          const nt = toks[k + 1];
          if (!nt) throw new ForthError(': needs a name after it, like : square dup * ;', t);
          const name = nt.text.toLowerCase();
          if (isNum(name)) throw new ForthError(`a word can't be called ${nt.text}: that's a number.`, nt);
          const [w, end] = compile(name, nt, toks, k + 2);
          if (!dict.has(name) || dict.get(name).kind !== 'colon' || !userWords.includes(name)) userWords.push(name);
          w.src = toks.slice(k, end + 1).map(x => x.str !== undefined ? x.text + ' ' + x.str + '"' : x.text).join(' ');
          dict.set(name, w);
          k = end;
          record({ text: ';', line: toks[end].line, col: toks[end].col, len: 1 });
          continue;
        }
        if (low === 'variable' || low === 'constant' || low === 'create') {
          const nt = toks[k + 1];
          if (!nt) throw new ForthError(`${low} needs a name after it, like ${low} speed`, t);
          const name = nt.text.toLowerCase();
          if (low === 'variable') { dict.set(name, { kind: 'var', name, addr: here }); mem.set(here, 0); here += CELL; }
          else if (low === 'create') dict.set(name, { kind: 'create', name, addr: here });
          else { need(1, 'constant'); dict.set(name, { kind: 'const', name, v: pop() }); }
          if (!userWords.includes(name)) userWords.push(name);
          k++;
          record({ text: low + ' ' + nt.text, line: t.line, col: t.col, len: nt.col + nt.text.length - t.col });
          continue;
        }
        if (COMPILE_ONLY.has(low)) {
          throw new ForthError(low === ';' ? 'this ; has no : before it.' :
            `${low} only works inside a definition, between : and ;. That's how Forth is: put it in a word, like  : go ... ${low} ... ;  then run go.`, t);
        }
        const w = dict.get(low);
        if (!w) throw new ForthError(unknown(t.text), t);
        tick();
        execute(w, t);
      }
    } catch (e) {
      if (!(e instanceof ForthError)) throw e;
      err = e;
    }
    const r = {
      ok: !err, out, events, trace, stack: stack.map(c => c.v), cells: stack.map(c => ({ v: c.v, id: c.id, label: c.label })),
      words: userWords.slice(), steps,
      defs: Object.fromEntries(userWords.map(n => [n, describe(dict.get(n))])),
      length: +now.toFixed(4),
    };
    if (err) {
      r.error = err.message;
      if (err.tok) { r.line = err.tok.line; r.col = err.tok.col; r.word = err.tok.text; }
      if (trace.length < MAX_TRACE) trace.push({ word: err.tok ? err.tok.text : '', line: r.line, col: r.col, len: err.tok ? (err.tok.len || err.tok.text.length) : 0,
        stack: stack.map(c => ({ v: c.v, id: c.id, label: c.label })), out: out.length, events: events.length, inside: frames.map(f => f.word.name), error: err.message });
    }
    return r;
  }

  function describe(w) {
    if (!w) return null;
    if (w.kind === 'colon') return { kind: 'word', src: w.src || '' };
    if (w.kind === 'var') return { kind: 'variable', addr: w.addr, value: mem.get(w.addr) ?? 0 };
    if (w.kind === 'const') return { kind: 'constant', value: w.v };
    if (w.kind === 'create') return { kind: 'create', addr: w.addr };
    return { kind: w.kind };
  }

  /** runs more code on an empty stack and gives back what's left: for checks ("does 7 square leave 49?") */
  function tryCode(code) { const r = run(code, { fresh: true }); return r.ok ? r.stack : r.error; }

  return { run, try: tryCode, get dict() { return dict; }, get stack() { return stack.map(c => c.v); }, mem };
}

/** runs a whole program in a fresh Forth (what the bench and the tests use) */
export function runForth(src, opts) { const vm = makeForth(opts); const r = vm.run(src); r.vm = vm; return r; }

/** every built-in word's name (for the editor's colours) */
export const BUILTINS = Object.keys(DOCS);
