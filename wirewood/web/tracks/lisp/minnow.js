// lisp's pure core: "minnow", the little sound Lisp the lessons build, written out in full
// (the "kit"), plus the machinery that loads your code and tries it on examples. No page and
// no sound card here: node imports this file in tests/lisp.test.mjs.
//
// The kit, lesson by lesson:
//   tokenize(text), parse(tokens), read(text)        2  the reader: text -> nested arrays
//   STD, evaluate(x, env), runLisp(text, env)        3-4 numbers, words, lists; define, if, lambda
//   soundEnv()                                       4  words that build patches (sine -> ['sine', ...])
//   SR, constant(v), UGENS, build(tree), render(m)   5  every word is a little machine with tick()
//   CONTROLS                                         7  four knobs (0..1) that knob reads
//   compile(tree), OPS, run(program, state)          6  a flat list of operations, run on a stack
//   OPCODES, NAMES, f32(n), fromF32(bytes, at),      8  bytes for the device, and a machine that
//   assemble(program), vm(bytes, state)                 runs them
//   TOKES, shlispCode(word), shlispBytes(tree),      8  how Peter Blasser's Shlisp really does it
//   shlispSoups(trees)
//   C_VM                                             9  the same machine in C
//
// The machinery:
//   guard(code)              count every loop turn and function call, so nothing can run forever
//   load(code, kit, api)     run your code, give back what it defined
//   check(f, cases)          try it on examples
//   readAll(text)            the kit's own reader for whole Lisp programs (comments, line numbers)
//   evalProgram(text, env)   read + evaluate a whole program, with a step budget

export const SR = 48000;

// ------------------------------------------------------------------ lesson 2: the reader
export function tokenize(text) {
  const spaced = String(text).replaceAll('(', ' ( ').replaceAll(')', ' ) ');
  return spaced.split(/\s+/).filter(t => t !== '');
}

export function parse(tokens) {
  if (tokens.length === 0) throw new Error('there is nothing to read');
  const t = tokens.shift();
  if (t === '(') {
    const list = [];
    while (tokens[0] !== ')') {
      if (tokens.length === 0) throw new Error('a ( is never closed: a ) is missing');
      list.push(parse(tokens));
    }
    tokens.shift();                       // the )
    return list;
  }
  if (t === ')') throw new Error('a ) with no ( before it');
  const n = Number(t);
  return isNaN(n) ? t : n;
}

export const read = text => parse(tokenize(text));

/** lines without their ; comments (the puzzle's answer) */
export const stripComments = text => String(text).split('\n').map(line => line.split(';')[0]).join('\n');

/**
 * The kit's reader for whole programs: several expressions, ; comments, and it remembers
 * which line every list started on (errors say where). Gives back a list of expressions
 * with .lines (a WeakMap from each list to its line).
 */
export function readAll(text) {
  const toks = [];
  String(text).split('\n').forEach((line, i) => { for (const t of tokenize(line.split(';')[0])) toks.push({ t, line: i + 1 }); });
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
    const n = Number(tok.t);
    return isNaN(n) ? tok.t : n;
  }
  const out = [];
  while (k < toks.length) out.push(one());
  out.lines = lines;
  return out;
}
function at(e, line) { if (line && !e.yourLine) e.yourLine = line; return e; }

// ------------------------------------------------------------------ lessons 3 and 4: evaluating
const env0 = () => Object.create(null);
export const STD = Object.assign(env0(), {
  '+': (...xs) => xs.reduce((a, b) => a + b, 0),
  '-': (a, ...xs) => (xs.length ? xs.reduce((s, b) => s - b, a) : -a),
  '*': (...xs) => xs.reduce((a, b) => a * b, 1),
  '/': (a, ...xs) => xs.reduce((s, b) => s / b, a),
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '=': (a, b) => a === b,
  mod: (a, b) => a % b,
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
});

const budget = { n: 0, limit: 200000 };
const tooLong = () => new Error(`that took more than ${budget.limit} steps: does every word that calls itself eventually stop?`);

export function evaluate(x, env) {
  if (++budget.n > budget.limit) throw tooLong();
  if (typeof x === 'number') return x;
  if (typeof x === 'string') {
    if (!(x in env)) throw new Error(`nothing called "${x}" lives here`);
    return env[x];
  }
  if (!Array.isArray(x) || x.length === 0) throw new Error('an empty list ( ) has nothing to do');
  const [head, ...rest] = x;
  if (head === 'define') {
    if (typeof rest[0] !== 'string') throw new Error('define wants a name first, like (define x 5)');
    env[rest[0]] = evaluate(rest[1], env);
    return env[rest[0]];
  }
  if (head === 'if') return evaluate(rest[0], env) ? evaluate(rest[1], env) : rest.length > 2 ? evaluate(rest[2], env) : 0;
  if (head === 'lambda') {
    const [params, ...body] = rest;
    if (!Array.isArray(params)) throw new Error('lambda wants a list of names first, like (lambda (x) (* x x))');
    return (...args) => {
      const inner = Object.create(env);
      params.forEach((p, i) => { inner[p] = args[i]; });
      let v;
      for (const b of body) v = evaluate(b, inner);
      return v;
    };
  }
  const f = evaluate(head, env);
  if (typeof f !== 'function') throw new Error(`"${Array.isArray(head) ? 'that list' : head}" isn't a word that does something, so it can't start a list`);
  return f(...rest.map(a => evaluate(a, env)));
}

/** read and evaluate a whole program; gives back the last value (and errors know their line) */
export function evalProgram(text, env = Object.create(STD), limit = 200000) {
  const forms = readAll(text);
  budget.n = 0; budget.limit = limit;
  let v;
  for (const form of forms) {
    try { v = evaluate(form, env); }
    catch (e) {
      const deep = /call stack|too much recursion/i.test(String(e && e.message));
      throw at(deep ? new Error('a word that keeps calling itself and never stops (it went thousands of calls deep): does every path reach an end?') : e,
        typeof form === 'object' ? forms.lines.get(form) : undefined);
    }
  }
  return { value: v, forms, env };
}
export const runLisp = (text, env) => evalProgram(text, env).value;

/** the words of a sound patch, as words that build the patch: (sine 220) -> ['sine', 220] */
export const SOUND_WORDS = ['sine', 'saw', 'square', 'tri', 'noise', 'lp', 'mul', 'add', 'knob', 'range'];
export function soundEnv() {
  const e = Object.create(STD);
  for (const w of SOUND_WORDS) e[w] = (...a) => [w, ...a];
  return e;
}
/** is this a sound patch (a list whose first word is a sound word)? */
export const isPatch = (x, words = SOUND_WORDS) => Array.isArray(x) && x.length > 0 && words.includes(x[0]);

// ------------------------------------------------------------------ lesson 5: little machines
export const CONTROLS = [0.5, 0.5, 0.5, 0.5];
export const constant = v => ({ tick: () => v });
const lcg = s => (Math.imul(s, 1664525) + 1013904223) >>> 0;     // the same arithmetic as the C version
const cutoffCoef = hz => 1 - Math.exp(-2 * Math.PI * hz / SR);

export function sine(freq) {
  let phase = 0;
  return { tick() { const out = Math.sin(2 * Math.PI * phase); phase = (phase + freq.tick() / SR) % 1; return out; } };
}
export function saw(freq) {
  let phase = 0;
  return { tick() { const out = phase * 2 - 1; phase = (phase + freq.tick() / SR) % 1; return out; } };
}
export function square(freq) {
  let phase = 0;
  return { tick() { const out = phase < 0.5 ? 1 : -1; phase = (phase + freq.tick() / SR) % 1; return out; } };
}
export function tri(freq) {
  let phase = 0;
  return { tick() { const out = 1 - 4 * Math.abs(phase - 0.5); phase = (phase + freq.tick() / SR) % 1; return out; } };
}
export function noise() {
  let seed = 0;
  return { tick() { seed = lcg(seed); return seed / 2147483648 - 1; } };
}
export function lp(input, cutoff) {
  let y = 0;
  return { tick() { const x = input.tick(); y += cutoffCoef(cutoff.tick()) * (x - y); return y; } };
}
export function mul(...xs) {
  return { tick() { let p = 1; for (const m of xs) p *= m.tick(); return p; } };
}
export function add(...xs) {
  return { tick() { let s = 0; for (const m of xs) s += m.tick(); return s; } };
}
export function knob(i) {
  return { tick() { return CONTROLS[Math.round(i.tick()) - 1] ?? 0; } };
}
export function range(lo, hi, x) {
  return { tick() { const a = lo.tick(), b = hi.tick(); return a + (b - a) * x.tick(); } };
}
export const UGENS = { sine, saw, square, tri, noise, lp, mul, add, knob, range };

export function build(x, words = UGENS) {
  if (typeof x === 'number') return constant(x);
  if (!Array.isArray(x) || x.length === 0) throw new Error(`I can't make a machine out of ${show(x)}`);
  const [word, ...args] = x;
  const make = words[word];
  if (typeof make !== 'function') throw new Error(`there's no machine called "${word}"`);
  return make(...args.map(a => build(a, words)));
}

/** tick a machine `seconds` long: a Float32Array (anything not a number becomes 0) */
export function render(machine, seconds = 1, onChunk = null) {
  const n = Math.max(0, Math.min(SR * 10, Math.round(SR * seconds)));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (onChunk && i % 4800 === 0) onChunk(i);
    const v = +machine.tick();
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
}
/** call fn(i) for every sample (fn gives back one sample) */
export function renderFn(fn, seconds = 1, onChunk = null) {
  return render({ tick: (() => { let i = 0; return () => { if (onChunk && i % 4800 === 0) onChunk(i); return fn(i++); }; })() }, seconds);
}

// ------------------------------------------------------------------ lesson 6: compile once, run many
export function compile(tree) {
  const program = [];
  function emit(x) {
    if (typeof x === 'number') { program.push(['num', x]); return; }
    if (!Array.isArray(x) || x.length === 0) throw new Error(`I can't compile ${show(x)}`);
    const [word, ...args] = x;
    for (const a of args) emit(a);
    program.push([word, args.length]);
  }
  emit(tree);
  return program;
}

const step = (s, i, f) => (s[i] + f / SR) % 1;
export const OPS = {
  sine(args, state, i) { const out = Math.sin(2 * Math.PI * state[i]); state[i] = step(state, i, args[0]); return out; },
  saw(args, state, i) { const out = state[i] * 2 - 1; state[i] = step(state, i, args[0]); return out; },
  square(args, state, i) { const out = state[i] < 0.5 ? 1 : -1; state[i] = step(state, i, args[0]); return out; },
  tri(args, state, i) { const out = 1 - 4 * Math.abs(state[i] - 0.5); state[i] = step(state, i, args[0]); return out; },
  noise(args, state, i) { state[i] = lcg(state[i]); return state[i] / 2147483648 - 1; },
  lp(args, state, i) { state[i] += cutoffCoef(args[1]) * (args[0] - state[i]); return state[i]; },
  mul(args) { let p = 1; for (const a of args) p *= a; return p; },
  add(args) { let s = 0; for (const a of args) s += a; return s; },
  knob(args) { return CONTROLS[Math.round(args[0]) - 1] ?? 0; },
  range(args) { return args[0] + (args[1] - args[0]) * args[2]; },
};

export function run(program, state) {
  const stack = [];
  for (let i = 0; i < program.length; i++) {
    const [word, n] = program[i];
    if (word === 'num') { stack.push(n); continue; }
    const op = OPS[word];
    if (!op) throw new Error(`there's no op called "${word}"`);
    const args = stack.splice(stack.length - n, n);
    stack.push(op(args, state, i));
  }
  return stack.pop();
}
/** run(program, state) once per sample */
export function renderProgram(runFn, program, seconds = 1, onChunk = null) {
  const state = new Array(program.length).fill(0);
  return renderFn(() => runFn(program, state), seconds, onChunk);
}
/** the stack after every op, for one sample (for the picture) */
export function stackTrace(program, state = new Array(program.length).fill(0)) {
  const stack = [], out = [];
  for (let i = 0; i < program.length && i < 60; i++) {
    const [word, n] = program[i];
    if (word === 'num') stack.push(n);
    else stack.push(OPS[word] ? OPS[word](stack.splice(stack.length - n, n), state, i) : NaN);
    out.push({ op: program[i], stack: stack.slice() });
  }
  return out;
}

// ------------------------------------------------------------------ lesson 8: bytes
export const OPCODES = { end: 0x00, num: 0x01, sine: 0x10, saw: 0x11, square: 0x12, tri: 0x13, noise: 0x14, lp: 0x15,
  mul: 0x20, add: 0x21, knob: 0x30, range: 0x31 };
export const NAMES = Object.fromEntries(Object.entries(OPCODES).map(([k, v]) => [v, k]));

/** a number as the four bytes of a 32-bit float, little end first (how a Mac or a Cortex-M keeps it) */
export function f32(n) { return [...new Uint8Array(new Float32Array([n]).buffer)]; }
export function fromF32(bytes, at) { return new Float32Array(new Uint8Array([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]]).buffer)[0]; }

export function assemble(program) {
  const bytes = [];
  for (const [word, n] of program) {
    if (word === 'num') bytes.push(OPCODES.num, ...f32(n));
    else {
      if (OPCODES[word] === undefined) throw new Error(`"${word}" has no opcode`);
      bytes.push(OPCODES[word], n);
    }
  }
  bytes.push(OPCODES.end);
  return bytes;
}

export function vm(bytes, state) {
  const stack = [];
  let pc = 0;
  while (bytes[pc] !== OPCODES.end) {
    if (pc >= bytes.length) throw new Error('the bytes ran out before an end byte (0)');
    const op = bytes[pc];
    if (op === OPCODES.num) { stack.push(fromF32(bytes, pc + 1)); pc += 5; continue; }
    const fn = OPS[NAMES[op]];
    if (!fn) throw new Error(`byte ${op} at ${pc} isn't an opcode I know`);
    const n = bytes[pc + 1];
    stack.push(fn(stack.splice(stack.length - n, n), state, pc));
    pc += 2;
  }
  return stack.pop();
}
/** vm(bytes, state) once per sample */
export function renderBytes(vmFn, bytes, seconds = 1, onChunk = null) {
  const state = new Array(bytes.length).fill(0);
  return renderFn(() => vmFn(bytes, state), seconds, onChunk);
}
/** the whole road, with the kit: Lisp text -> bytes */
export const bytesOf = text => assemble(compile(read(text)));

// ------------------------------------------------------------------ how Shlisp does it
// Shbobo's opcode table, from Peter Blasser's shbobo sorce/shlisp/tokes.c (MIT licence, (c) 2021 peter blasser):
// [word, its arguments, what it is, its opcode, how many of it a patch can use]. A word with 8 copies
// names them horn, hornb ... hornh: the opcode goes up by one for each (horn 0x10, hornb 0x11 ...).
export const TOKES = [
  ['wind', 'mul add', 'microphone', 0x01, 1], ['finger', 'mul add', 'top finger fretted', 0x01, 1],
  ['corp', 'mul add', 'antennae', 0x02, 2], ['plank', 'mul add', "all the frets' bits", 0x02, 2],
  ['bar', 'mul add', 'barflex', 0x04, 4], ['top', 'mul add', 'top knob', 0x04, 1], ['bot', 'mul add', 'bottom knob', 0x05, 1],
  ['heart', 'mul add', 'heart-shaped chambre', 0x06, 1], ['bridge', 'mul add', 'bridge of the strings', 0x07, 1],
  ['minor', 'mul add', 'lower buttons', 0x08, 4], ['brass', 'mul add', 'brass marked frets', 0x08, 4],
  ['major', 'mul add', 'upper buttons', 0x0C, 4], ['steel', 'mul add', 'steel marked frets', 0x0C, 4],
  ['horn', 'nume deno mul add', 'triangle waveform', 0x10, 8], ['saw', 'nume deno mul add', 'sawtooth waveform', 0x18, 8],
  ['toggle', 'trig mul add', 'trigger a flipflop', 0x28, 8], ['togo', 'uptrig dntrig liszt', 'sequencer', 0x20, 8],
  ['swoop', 'trig nume deno mul add', 'trigger a pyramid', 0x30, 8], ['mount', 'nume deno mul add', 'slow triangle waveform', 0x38, 8],
  ['smoke', 'mul add', 'random noise', 0x40, 8], ['dust', 'speed mul add', 'random pulses', 0x48, 8],
  ['fog', 'trig swnu swde honu hode mul add', 'trigger triangular grains', 0x50, 4],
  ['haze', 'trig swnu swde sanu sade mul add', 'trigger sawtooth grains', 0x58, 4],
  ['swamp', 'trig swnu swde honu hode mul add', 'trigger swooping grains', 0x54, 4],
  ['string', 'trig nume deno fb mul add', 'trigger a pluckd string', 0x60, 4], ['comb', 'inn nume deno fb mul add', 'input sound to the string', 0x64, 4],
  ['zither', 'trig deno mul add', 'trigger a bunch strings', 0x68, 4], ['wave', 'inn q rate mul add', 'low pass filter', 0x70, 8],
  ['water', 'trig q rate mul add', 'trigger a cluster of waves', 0x78, 4], ['salt', 'inn q rate mul add', 'hi pass filter', 0x7C, 4],
  ['horse', 'upnu dnnu upde dnde mul add', 'variable duty sawtri', 0x80, 4],
  ['slew', 'inn upp don mul add', 'filter a signal with different up and down rates', 0x90, 8],
  ['wheel', 'upp don mul add', 'input numbers to bring the value up or down', 0x98, 8],
  ['gear', 'trig deno mul add', 'count pulses by variable integer amount', 0xA0, 8],
  ['pulse', 'trig deno mul add', 'trigger a pulse and decay with variable height', 0xA8, 8],
  ['sauce', 'per inn mul add', 'slow down an input by a period', 0xB0, 8], ['salsa', 'trig inn mul add', 'selectively trigger an input', 0xB8, 8],
  ['melody', 'gate inn nume skip mul add', 'record and repeat melodies', 0xC0, 4],
  ['worm', 'inn mul add', 'rectify and hold an input, like an envelope generator', 0xC4, 4],
  ['scale', 'inn mul add', 'convert frets to exponential (musical) pitch', 0xC8, 4],
  ['ladder', 'inn liszt', 'traverse a list of 32 according to input', 0xCC, 4],
  ['press', 'inn att dec thresh mul add', 'compressor', 0xE0, 4], ['leak', 'inn nume mul add', 'leak DC from a sound', 0xE4, 4],
  ['reflect', 'inn oth mul add', 'waveshaper that reflects', 0xE8, 1], ['return', 'inn oth mul add', 'waveshaper that returns', 0xE9, 1],
  ['and', 'inn oth mul add', 'bitwise and of two signals', 0xEA, 1], ['xor', 'inn oth mul add', 'bitwise xor of two signals', 0xEB, 1],
  ['negwon', '', 'return negative one', 0xF2, 1], ['left', 'liszt', 'send sound out the left', 0xF0, 1],
  ['right', 'liszt', 'send sound out the right', 0xF1, 1],
  ['square', 'inn oth mul add', 'make an input into a square, compared against an optional other', 0xF2, 1],
  ['modo', 'inn mod mul add', 'multiply without scaling', 0xF3, 1], ['srate', 'inn', 'change the sample rate!', 0xF4, 1],
  ['mul', 'inn mul add', 'multiply scaling', 0xF5, 1], ['add', 'liszt', 'add a liszt', 0xF6, 1], ['tar', 'mul add', 'tarbutton', 0xF7, 1],
  ['bend', 'inn', 'bend through the fish soup', 0xF8, 1], ['jump', 'trig', 'trigger a jump to another soup', 0xF9, 1],
  ['pan', 'inn place', 'send sound out spatialized', 0xFA, 1], ['short', 'bigg smal', 'sixteen bit precision number', 0xFB, 1],
  ['dirac', 'liszt', 'default, execute using negative numbers', 0xFC, 1], ['arab', 'liszt', 'esoteric, execute using no negatives', 0xFD, 1],
  ['lights', 'inn', 'put an input to the LEDs', 0xFE, 1],
];
/** a Shlisp word's opcode, the way shlisp's define_grub names the copies: horn, hornb, hornc ... */
export function shlispCode(word) {
  for (const [name, , , code, count] of TOKES) {
    if (word === name) return code;
    for (let i = 1; i < count; i++) if (word === name + 'abcdefgh'[i]) return code + i;
  }
  return undefined;
}
/** a fish (a list) as the bytes Shlisp's print() writes: FF, the opcode, the arguments, 00 */
export function shlispBytes(x) {
  const out = [];
  (function put(x) {
    if (typeof x === 'number') {
      const v = Math.round(x);
      if (v === 0) out.push(0xFF, 0x00);                         // 0 means "end", so zero is written (): FF 00
      else if ((v & 0xFF) === 0xFF) out.push(0xFF, 0xF2, 0x00);  // FF means "an expression", so 255 (and -1) is written (negwon)
      else out.push(v & 0xFF);
      return;
    }
    if (typeof x === 'string') {
      const c = shlispCode(x);
      if (c === undefined) throw new Error(`Shlisp has no word "${x}"`);
      out.push(c);
      return;
    }
    out.push(0xFF);
    for (const y of x) put(y);
    out.push(0x00);
  })(x);
  return out;
}
/**
 * A whole upload: soups (presets, { } in Shlisp), as shlisp's situsb() sends them: a barcode byte (0),
 * how many soups less one, a 16-bit offset for each soup after the first, then every soup's
 * expressions followed by a 0, then sixteen 0s. `soups` is a list of soups, each a list of fish.
 */
export function shlispSoups(soups) {
  const text = [], starts = [];
  for (const soup of soups) {
    starts.push(text.length);
    for (const fish of soup) text.push(...shlispBytes(fish));
    text.push(0x00);
  }
  const head = [0x00, soups.length - 1];
  const extra = (soups.length - 1) * 2 + 2;
  for (let i = 1; i < soups.length; i++) { const v = starts[i] + extra; head.push(v & 0xFF, v >> 8); }
  return [...head, ...text, ...new Array(16).fill(0)];
}

// ------------------------------------------------------------------ lesson 9: the machine in C
/** the C virtual machine, finished (the lesson leaves pieces of it for you) */
export const C_VM = `#include "wirewood.h"
// The bench puts the patch above this line, as bytes:
//   static const unsigned char patch[PATCH_LEN] = { ... };

enum { END = 0x00, NUM = 0x01, SINE = 0x10, SAW = 0x11, SQUARE = 0x12, TRI = 0x13,
       NOISE = 0x14, LP = 0x15, MUL = 0x20, ADD = 0x21, KNOB = 0x30, RANGE = 0x31 };

double state[PATCH_LEN];         // each op's memory, in the drawer with its own address
uint32_t seed[PATCH_LEN];        // noise keeps a whole number instead
float knobs[4] = { 0.5f, 0.5f, 0.5f, 0.5f };

float sound(long n)
{
    float stack[64];
    int sp = 0;                  // how many values are on the stack
    int pc = 0;                  // where we are in the bytes
    while (patch[pc] != END) {
        int op = patch[pc];
        if (op == NUM) {
            float v;
            memcpy(&v, &patch[pc + 1], 4);     // four bytes back into a float
            stack[sp++] = v;
            pc += 5;
            continue;
        }
        int k = patch[pc + 1];                 // how many values this op takes
        sp -= k;
        float *a = &stack[sp];                 // its values: a[0], a[1] ...
        double *s = &state[pc];                // its own memory
        float out = 0;
        switch (op) {
        case SINE:   out = sinf(2 * PI * (float)*s);  *s = fmod(*s + (double)a[0] / SR, 1.0); break;
        case SAW:    out = (float)(*s * 2 - 1);      *s = fmod(*s + (double)a[0] / SR, 1.0); break;
        case SQUARE: out = *s < 0.5 ? 1 : -1;        *s = fmod(*s + (double)a[0] / SR, 1.0); break;
        case TRI:    out = (float)(1 - 4 * fabs(*s - 0.5)); *s = fmod(*s + (double)a[0] / SR, 1.0); break;
        case NOISE:  seed[pc] = seed[pc] * 1664525u + 1013904223u; out = seed[pc] / 2147483648.0f - 1; break;
        case LP:     *s += (1 - exp(-2 * PI * a[1] / SR)) * (a[0] - *s); out = (float)*s; break;
        case MUL:    out = 1; for (int i = 0; i < k; i++) out *= a[i]; break;
        case ADD:    out = 0; for (int i = 0; i < k; i++) out += a[i]; break;
        case KNOB:   { int i = (int)lroundf(a[0]) - 1; out = i >= 0 && i < 4 ? knobs[i] : 0; } break;
        case RANGE:  out = a[0] + (a[1] - a[0]) * a[2]; break;
        default:     return 0;                 // a byte we don't know: stop, quietly
        }
        stack[sp++] = out;
        pc += 2;
    }
    return sp > 0 ? stack[sp - 1] : 0;
}
`;
/** the line the bench puts above your C: the patch's bytes */
export const cPatchLine = bytes => `static const unsigned char patch[${bytes.length}] = { ${bytes.map(b => '0x' + b.toString(16).padStart(2, '0')).join(', ')} }; enum { PATCH_LEN = ${bytes.length} };`;

// ------------------------------------------------------------------ the machinery

/**
 * Nothing you write may run forever (the app would freeze), so before your code runs, every
 * loop body and every function body gets a counter put just inside its first bracket, on the
 * same line (so error line numbers stay right). The counter lives in `name` ({ n, limit }),
 * which the bench resets before each try.
 */
export function guard(code, name = '__ww') {
  const msg = `'this went round and round and never ended (a loop that never stops, or a word that keeps calling itself): ' + ${name}.limit + ' steps'`;
  const stop = ` if (++${name}.n > ${name}.limit) throw new Error(${msg});`;
  const expr = `(++${name}.n > ${name}.limit ? (() => { throw new Error(${msg}); })() : true)`;
  let out = '', i = 0;
  const n = code.length;
  const insideBrace = j => {               // from j, skip spaces; if a { is there, put the counter in it
    let k = j;
    while (k < n && /\s/.test(code[k])) k++;
    if (code[k] === '{') { out += code.slice(i, k + 1) + stop; i = k + 1; return true; }
    return false;
  };
  const closeParen = j => {                  // just past the ) that closes this (, stepping over strings
    let depth = 1;
    while (j < n && depth) {
      const q = code[j];
      if (q === '"' || q === "'" || q === '`') { j++; while (j < n && code[j] !== q) { if (code[j] === '\\') j++; j++; } }
      else if (q === '(') depth++;
      else if (q === ')') depth--;
      j++;
    }
    return j;
  };
  while (i < n) {
    const c = code[i], d = code[i + 1];
    if (c === '/' && d === '/') { const j = code.indexOf('\n', i); const e = j < 0 ? n : j; out += code.slice(i, e); i = e; continue; }
    if (c === '/' && d === '*') { const j = code.indexOf('*/', i + 2); const e = j < 0 ? n : j + 2; out += code.slice(i, e); i = e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && code[j] !== c) { if (code[j] === '\\') j++; j++; }
      out += code.slice(i, j + 1); i = j + 1; continue;
    }
    const before = code[i - 1] || '';
    if (!/[\w$.]/.test(before)) {
      const loop = /^(for|while)\s*\(/.exec(code.slice(i, i + 16));
      if (loop) {
        const open = i + loop[0].length, j = closeParen(open);
        const head = code.slice(open, j - 1);
        if (loop[1] === 'while') {                         // the counter goes into the condition: works with or without { }
          out += code.slice(i, open) + `${expr} && (${head}))`; i = j; continue;
        }
        if (insideBrace(j)) continue;
        // for (a; b; c) without { }: the counter goes into b. (for (x of list) always ends.)
        let depth = 0, semi = -1;
        for (let k = 0; k < head.length; k++) { const ch = head[k]; if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === ';' && !depth) { semi = k; break; } }
        if (semi >= 0) {
          const rest = head.slice(semi + 1), semi2 = rest.indexOf(';');
          const cond = semi2 < 0 ? rest : rest.slice(0, semi2), after = semi2 < 0 ? '' : rest.slice(semi2);
          out += code.slice(i, open) + head.slice(0, semi + 1) + ` ${expr}` + (cond.trim() ? ` && (${cond})` : '') + after + ')'; i = j; continue;
        }
        out += code.slice(i, j); i = j; continue;
      }
      const fn = /^function\b[\s\w$]*\(/.exec(code.slice(i, i + 80));
      if (fn) {
        const j = closeParen(i + fn[0].length);
        if (insideBrace(j)) continue;
        out += code.slice(i, j); i = j; continue;
      }
    }
    if (c === '=' && d === '>') { out += '=>'; i += 2; if (insideBrace(i)) continue; continue; }
    out += c; i++;
  }
  return out;
}

/** the names the bench looks for in your code */
export const COLLECT = ['tree', 'patch', 'program', 'tokenize', 'parse', 'read', 'stripComments', 'env', 'evaluate',
  'sine', 'saw', 'square', 'tri', 'noise', 'lp', 'mul', 'add', 'knob', 'range', 'UGENS', 'build', 'compile', 'OPS', 'run',
  'assemble', 'vm', 'fishBytes', 'DIALECT'];

export const KIT = { SR, tokenize, parse, read, stripComments, STD, env: STD, evaluate, soundEnv, constant, sine, saw, square, tri, noise, lp,
  mul, add, knob, range, UGENS, build, render, CONTROLS, compile, OPS, run, OPCODES, NAMES, f32, fromF32, assemble, vm,
  fishBytes: shlispBytes, shlispCode, TOKES };

/**
 * Runs your code once and gives back what it defined. kitNames: pieces from earlier lessons
 * handed to you (your own definition wins). api: names your code can use (print, CONTROLS...).
 * Throws on mistakes, with .yourLine when we can tell which line.
 */
export function load(code, kitNames = [], api = {}, more = null) {   // more: { collect, kit } (the deep chapter adds its own names and pieces)
  const counter = api.__ww || { n: 0, limit: 5e6 };
  const names = { ...api, __ww: counter };
  const from = more && more.kit ? { ...KIT, ...more.kit } : KIT;
  const kit = kitNames.map(n => from[n]);
  const ret = (more && more.collect ? [...COLLECT, ...more.collect] : COLLECT).map(n => `${JSON.stringify(n)}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ');
  const body = `"use strict"; return (function () {\n${guard(String(code))}\n;return { ${ret} };\n})()`;
  let f;
  try { f = new Function(...Object.keys(names), ...kitNames, body); }
  catch (e) { throw mark(e); }
  try { return f(...Object.values(names), ...kit); }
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
  const v = m.match(/Can't find variable: ([\w$]+)/)?.[1] || m.match(/([\w$]+) is not defined/)?.[1];
  if (v) return `I don't know "${v}". Is it spelled the same everywhere (capitals count)? Did you make it with let, const or function first?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { [ or " missing its partner?';
  if (/Unexpected token|Unexpected identifier|SyntaxError|Unexpected keyword/.test(m)) return 'Something is written in a way JavaScript can\'t read: ' + m;
  if (/is not a function/.test(m)) return m + ': check the spelling, and that you used ( ) only after a function\'s name';
  if (/undefined is not an object|null is not an object|Cannot read propert/.test(m)) return m + ': something here is empty (undefined). Past the end of a list? A name with no value yet?';
  if (/Maximum call stack|call stack size/.test(m)) return 'A function that calls itself forever (the call stack overflowed): does every path eventually stop calling itself?';
  return m;
}

/** a value written out the way you'd see it in Lisp (lists in brackets) or JavaScript */
export function show(v, depth = 0) {
  if (v === undefined) return 'nothing (undefined)';
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(4));
  if (typeof v === 'function') return 'a function';
  if (typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return depth > 4 ? '[…]' : '[' + v.map(x => show(x, depth + 1)).join(', ') + ']';
  if (typeof v === 'object') {
    if (typeof v.tick === 'function') return 'a machine';
    return depth > 3 ? '{…}' : '{ ' + Object.entries(v).map(([k, x]) => k + ': ' + show(x, depth + 1)).join(', ') + ' }';
  }
  return String(v);
}
/** a tree written back as Lisp text */
export function lisp(v) {
  if (Array.isArray(v)) return '(' + v.map(lisp).join(' ') + ')';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(4));
  if (typeof v === 'string') return v;
  if (typeof v === 'function') return '<a word>';
  return String(v);
}

/** the same value? (lists compared inside; numbers to 1e-9) */
export function same(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9 || (a !== a && b !== b);
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
    return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
  }
  return a === b;
}

/** two sounds the same, sample for sample? gives back true or where they part */
export function sameSound(a, b, tol = 1e-6) {
  if (!a || !b) return 'there was no sound to compare';
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (!(Math.abs(a[i] - b[i]) <= tol)) return `they part at sample ${i}: yours is ${show(a[i])}, it should be ${show(b[i])}`;
  return true;
}

/** how alike two sounds are, -1..1 (1: the same shape) */
export function correlation(a, b, n = Math.min(a.length, b.length)) {
  let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; }
  const ma = sa / n, mb = sb / n;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : (saa === sbb ? 1 : 0);
}

/**
 * Tries your functions on examples. A case is
 *   { label, run: (f, code) => value, want }        the value should be `want`
 *   { label, run, throws: true | 'words' }           it should stop with an error (whose message includes 'words')
 *   { label, run, test: value => true | 'why not' }  anything else
 * `before()` is called before each case (the bench resets the step counter there).
 */
export function check(f, cases = [], code = '', before = () => {}) {
  return cases.map(c => {
    const r = { label: c.label, want: c.want, ok: false };
    try {
      before();
      r.got = c.run(f, code);
      if (c.throws) r.why = 'it should have stopped with an error, but it gave back ' + show(r.got);
      else if (c.test) { const v = c.test(r.got, f); r.ok = v === true; if (!r.ok) r.why = typeof v === 'string' ? v : 'not quite'; }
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

/** a 16-bit PCM WAV (base64 or bytes) -> { sampleRate, samples } (the first channel) */
export function parseWav(data) {
  let bytes = data;
  if (typeof data === 'string') {
    const bin = typeof atob === 'function' ? atob(data) : Buffer.from(data, 'base64').toString('binary');
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  if (!bytes || bytes.length < 44) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12, rate = 48000, channels = 1, bits = 16;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]), size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') { channels = dv.getUint16(p + 10, true); rate = dv.getUint32(p + 12, true); bits = dv.getUint16(p + 22, true); }
    if (id === 'data') {
      if (bits !== 16) return null;
      const frames = Math.floor(Math.min(size, bytes.length - p - 8) / (2 * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) samples[i] = dv.getInt16(p + 8 + i * 2 * channels, true) / 32768;
      return { sampleRate: rate, samples };
    }
    p += 8 + size + (size & 1);
  }
  return null;
}

/**
 * Your own dialect: rename the words of a tree. `words` maps your word to a kit word
 * ('drone': 'saw') or to a function that gives back a new tree (a macro).
 */
export function translate(x, words = {}, depth = 0) {
  if (depth > 40) throw new Error('a word that turns into itself forever');
  if (typeof x === 'string') return typeof words[x] === 'string' ? words[x] : x;
  if (!Array.isArray(x) || x.length === 0) return x;
  const [head, ...args] = x;
  const w = typeof head === 'string' && Object.prototype.hasOwnProperty.call(words, head) ? words[head] : undefined;
  if (typeof w === 'function') return translate(w(...args), words, depth + 1);
  return [typeof w === 'string' ? w : translate(head, words, depth + 1), ...args.map(a => translate(a, words, depth + 1))];
}

/** what each byte of a minnow program is: [{ at, len, word, n, value }] (stops at a byte it doesn't know) */
export function describeBytes(bytes) {
  const out = [];
  let pc = 0;
  while (pc < bytes.length && out.length < 400) {
    const op = bytes[pc], word = NAMES[op];
    if (word === undefined) { out.push({ at: pc, len: 1, word: '?' }); pc++; continue; }
    if (word === 'end') { out.push({ at: pc, len: 1, word }); pc++; continue; }
    if (word === 'num') { out.push({ at: pc, len: 5, word, value: fromF32(bytes, pc + 1) }); pc += 5; continue; }
    out.push({ at: pc, len: 2, word, n: bytes[pc + 1] }); pc += 2;
  }
  return out;
}

/** what each byte Shlisp sends for a fish is: [{ b, role: 'open'|'close'|'word'|'num', text }] */
export function shlispRoles(x) {
  const out = [];
  (function put(x) {
    if (typeof x === 'number') {
      const bytes = shlispBytes(x);
      if (bytes.length === 1) out.push({ b: bytes[0], role: 'num', text: String(x) });
      else bytes.forEach((b, i) => out.push({ b, role: i === 0 ? 'open' : i === bytes.length - 1 ? 'close' : 'word', text: i === 1 && b === 0xF2 ? 'negwon' : String(x) }));
      return;
    }
    if (typeof x === 'string') { out.push({ b: shlispCode(x), role: 'word', text: x }); return; }
    out.push({ b: 0xFF, role: 'open', text: '(' });
    for (const y of x) put(y);
    out.push({ b: 0x00, role: 'close', text: ')' });
  })(x);
  return out;
}

/** walk a tree: every list in it, outermost first */
export function lists(x, out = []) {
  if (Array.isArray(x)) { out.push(x); for (const y of x) lists(y, out); }
  return out;
}
