// lisp: build a sound Lisp like Peter Blasser's Fish and Shlisp, from the ground up, in JavaScript
// first. Each lesson builds one piece of "minnow" (a small fish of a Lisp): a reader, an evaluator,
// machines that make sound, a compiler, bytes, a virtual machine (in JavaScript, then C), and a
// dialect of your own. The bench (bench.js) tries your pieces on example patches and shows what they
// made; the finished pieces live in minnow.js (the "kit"), which node tests.
//
// Everything said here about Fish and Shlisp comes from Blasser's own sources (MIT licence, (c) 2021
// peter blasser): ~/Documents/shbobo-main (sorce/shlisp, sorce/fish, sorce/shmat, examp, tutor) and the
// Fish manual.
import { rx } from '../../core/rx.js';
import * as K from './minnow.js';
import { lispBench, cBench } from './bench.js';
import { analyse } from '../signal/dsp.js';
import { deepBench } from './bench-deep.js';
import { DEEP_LESSONS, DEEP_PUZZLES } from './lessons-deep.js';

const R = String.raw;
const pass = r => r.verdict === true ? true : (r.verdict || r.error || 'Press run first.');
const eq = (label, run, want) => ({ label, run, want });
const err = (label, run, throws = true) => ({ label, run, throws });
const ok = (label, run, test) => ({ label, run, test });
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** run a whole little program with your evaluate, in a fresh room inside your env */
const runAll = (f, text) => { const env = Object.create(f.env); let v; for (const form of K.readAll(text)) v = f.evaluate(form, env); return v; };
/** your machine and the kit's, sample for sample */
const sounds = (label, mine, ref, seconds = 0.1, tol = 1e-6) => ({ label, run: f => K.sameSound(K.render(mine(f), seconds), K.render(ref(), seconds), tol), test: v => v });
const kitSound = text => () => K.build(K.read(text));
/** set the four knobs for a moment */
function withKnobs(values, fn) {
  const was = K.CONTROLS.slice();
  values.forEach((v, i) => { K.CONTROLS[i] = v; });
  try { return fn(); } finally { was.forEach((v, i) => { K.CONTROLS[i] = v; }); }
}
const heard = (tree, knobs = [0.5, 0.5, 0.5, 0.5], seconds = 0.5) => withKnobs(knobs, () => analyse(K.render(K.build(tree), seconds)));
/** how much the loudness moves: loudest window / quietest window */
function swell(s) {
  const w = 960, r = [];
  for (let i = 0; i + w <= s.length; i += w) r.push(Math.sqrt(s.subarray(i, i + w).reduce((a, x) => a + x * x, 0) / w));
  return Math.max(...r) / Math.max(1e-6, Math.min(...r));
}
const heads = t => K.lists(t).map(l => l[0]);
const patchOf = f => {
  const t = f.out && f.out.tree;
  if (!t) throw new Error('your program should end with a patch: a list whose first word is a sound word, like (sine 220)');
  return t;
};

// ------------------------------------------------------------------ the editor
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|class|this|break|continue|throw|typeof|await|async)\b/, 'k'],
  [/\b\d+(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const LISPJS = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'throw', 'new Error', 'typeof', 'true', 'false', 'undefined',
    'print', 'Math', 'Math.sin', 'Math.PI', 'Math.max', 'Math.random', 'Number', 'isNaN', 'length', 'push', 'pop', 'shift', 'splice', 'slice', 'map', 'filter',
    'every', 'replaceAll', 'split', 'join', 'Object.create', 'tokens', 'tokenize', 'parse', 'evaluate', 'env', 'build', 'UGENS', 'tick', 'phase', 'SR',
    'CONTROLS', 'compile', 'program', 'emit', 'OPS', 'run', 'state', 'stack', 'assemble', 'OPCODES', 'NAMES', 'f32', 'fromF32', 'vm', 'bytes',
    'DIALECT', 'words', 'card', 'patches', 'shlispCode', 'fishBytes'],
  snippets: { forof: 'for (let $ of ) {\n  \n}', for: 'for (let i = 0; i < $; i++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}',
    machine: 'return {\n  tick() {\n    $\n  }\n}', throw: "throw new Error('$')" },
  comment: '//', pairs: '()[]{}""\'\'``',
  // the core's bracket check only skips strings for 'js' and 'c', and a Lisp reader is full of '(' in quotes
  balance: false,
};
const LISP = {
  rules: [[/;.*/, 'c'], [/-?\d+(?:\.\d+)?(?=[\s()]|$)/, 'n'], [rx(String.raw`(?<=\()\s*(?:define|lambda|if)(?=[\s()])`), 'k'], [rx(String.raw`(?<=\()\s*[^\s();]+`), 'f'], [/[()]/, 'p']],
  words: [...K.SOUND_WORDS, 'define', 'lambda', 'if', 'mod', 'min', 'max'],
  snippets: { def: '(define $ )', fn: '(lambda ($) )', if: '(if $  )' },
  comment: ';', pairs: '()', word: /[^\s();]/,
};

// ------------------------------------------------------------------ code the lessons share
const TOKENIZE = R`function tokenize(text) {
  let spaced = text.replaceAll('(', ' ( ').replaceAll(')', ' ) ')
  return spaced.split(/\s+/).filter(t => t !== '')
}
`;
const PARSE = R`function parse(tokens) {
  if (tokens.length === 0) throw new Error('there is nothing to read')
  let t = tokens.shift()                 // take the first token off the front
  if (t === '(') {
    let list = []
    while (tokens[0] !== ')') {
      if (tokens.length === 0) throw new Error('a ( is never closed')
      list.push(parse(tokens))           // whatever comes next is a whole expression
    }
    tokens.shift()                       // throw away the )
    return list
  }
  if (t === ')') throw new Error('a ) with no ( before it')
  let n = Number(t)
  if (isNaN(n)) return t                 // not a number: a word
  return n
}
`;
const PARSE_SIMPLE = R`function parse(tokens) {
  let t = tokens.shift()                 // take the first token off the front
  if (t === '(') {
    let list = []
    while (tokens[0] !== ')') {
      list.push(parse(tokens))           // whatever comes next is a whole expression
    }
    tokens.shift()                       // throw away the )
    return list
  }
  let n = Number(t)
  if (isNaN(n)) return t                 // not a number: a word
  return n
}
`;
const EVAL_LIST = R`  // rule 3: a list calls its first word with the rest
  let f = evaluate(x[0], env)
  let args = x.slice(1).map(a => evaluate(a, env))
  return f(...args)
}
`;
const EVAL_TOP = R`function evaluate(x, env) {
  if (typeof x === 'number') return x            // rule 1: a number is itself
  if (typeof x === 'string') {                   // rule 2: a word means what env says
    if (!(x in env)) throw new Error('nothing called ' + x)
    return env[x]
  }
`;
const EVALUATE = EVAL_TOP + EVAL_LIST;
const ENV4 = R`let env = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '<': (a, b) => a < b,
  '=': (a, b) => a === b,
}
`;
const DEFINE = R`  if (x[0] === 'define') {                       // (define name value)
    env[x[1]] = evaluate(x[2], env)
    return env[x[1]]
  }
`;
const IF = R`  if (x[0] === 'if') {                           // (if test yes no)
    if (evaluate(x[1], env)) return evaluate(x[2], env)
    return evaluate(x[3], env)
  }
`;
const LAMBDA = R`  if (x[0] === 'lambda') {                       // (lambda (names) body)
    let names = x[1], body = x[2]
    return (...args) => {
      let inner = Object.create(env)             // a new room, inside this one
      for (let i = 0; i < names.length; i++) inner[names[i]] = args[i]
      return evaluate(body, inner)
    }
  }
`;
const SINE = R`function sine(freq) {
  let phase = 0                          // where we are in the wave: from 0 up to 1
  return {
    tick() {
      let out = Math.sin(2 * Math.PI * phase)
      phase = (phase + freq.tick() / SR) % 1
      return out
    }
  }
}
`;
const SAW = R`function saw(freq) {
  let phase = 0
  return {
    tick() {
      let out = phase * 2 - 1            // from -1 up to 1, then back
      phase = (phase + freq.tick() / SR) % 1
      return out
    }
  }
}
`;
const MUL = R`function mul(a, b) {
  return {
    tick() { return a.tick() * b.tick() }
  }
}
`;
const ADD = R`function add(...xs) {                  // any number of machines
  return {
    tick() {
      let sum = 0
      for (let x of xs) sum = sum + x.tick()
      return sum
    }
  }
}
`;
const BUILD = R`function build(x) {
  if (typeof x === 'number') return { tick: () => x }    // a number: a machine that always says x
  let make = UGENS[x[0]]
  if (!make) throw new Error('there is no machine called ' + x[0])
  let args = x.slice(1).map(build)       // build the inside first
  return make(...args)
}
`;
const KNOB = R`function knob(i) {
  return {
    tick() {
      let which = i.tick()               // 1, 2, 3 or 4
      return CONTROLS[which - 1]         // lists count from 0
    }
  }
}
`;
const RANGE = R`function range(lo, hi, x) {
  return {
    tick() {
      let a = lo.tick(), b = hi.tick()
      return a + (b - a) * x.tick()
    }
  }
}
`;
const COMPILE_TOP = R`function compile(tree) {
  let program = []
  function emit(x) {
    if (typeof x === 'number') {
      program.push(['num', x])
      return
    }
`;
const COMPILE_LIST = R`    let word = x[0], args = x.slice(1)
    for (let a of args) emit(a)          // the values first...
    program.push([word, args.length])    // ...then the op that uses them
`;
const COMPILE_END = R`  }
  emit(tree)
  return program
}
`;
const COMPILE = COMPILE_TOP + COMPILE_LIST + COMPILE_END;
const RUN_TOP = R`function run(program, state) {
  let stack = []
  for (let i = 0; i < program.length; i++) {
    let [word, n] = program[i]
    if (word === 'num') {
      stack.push(n)
    } else {
`;
const RUN_BODY = R`      let args = stack.splice(stack.length - n, n)   // take its n values off the top
      stack.push(OPS[word](args, state, i))
`;
const RUN_END = R`    }
  }
  return stack.pop()
}
`;
const ASM_TOP = R`function assemble(program) {
  let bytes = []
  for (let [word, n] of program) {
    if (word === 'num') {
      bytes.push(OPCODES.num, ...f32(n))   // the opcode, then the number's four bytes
    } else {
`;
const ASM_BODY = R`      bytes.push(OPCODES[word], n)         // the opcode, then how many values it takes
`;
const ASM_END = R`    }
  }
  bytes.push(OPCODES.end)
  return bytes
}
`;
const VM_TOP = R`function vm(bytes, state) {
  let stack = []
  let pc = 0                             // where we are in the bytes
  while (bytes[pc] !== OPCODES.end) {
    let op = bytes[pc]
    if (op === OPCODES.num) {
      stack.push(fromF32(bytes, pc + 1))
      pc = pc + 5
    } else {
`;
const VM_BODY = R`      let n = bytes[pc + 1]
      let args = stack.splice(stack.length - n, n)
      stack.push(OPS[NAMES[op]](args, state, pc))
      pc = pc + 2
`;
const VM_END = R`    }
  }
  return stack.pop()
}
`;

const C_SAW = '        case SAW:    out = (float)(*s * 2 - 1);      *s = fmod(*s + (double)a[0] / SR, 1.0); break;';
const C_MUL = '        case MUL:    out = 1; for (int i = 0; i < k; i++) out *= a[i]; break;';
const C_NOISE = '        case NOISE:  seed[pc] = seed[pc] * 1664525u + 1013904223u; out = seed[pc] / 2147483648.0f - 1; break;';
const C_STARTER1 = K.C_VM.replace(C_SAW, '        case SAW:    /* your turn: like SINE, but out is the phase * 2 - 1 */ break;')
  .replace(C_MUL, '        case MUL:    /* your turn: multiply all k values together (look at ADD) */ break;');
const C_STARTER2 = K.C_VM.replace(C_NOISE, '        case NOISE:  /* your turn: the next seed, then turn it into -1..1 */ break;');

const EXAMPLE_DIALECT = {
  name: 'tidepool',
  world: 'every word is something that lives at low tide',
  words: { kelp: 'sine', urchin: 'saw', grit: 'noise', tide: 'mul', pool: 'add', silt: 'lp', crab: 'knob', reach: 'range' },
  card: [['kelp', 'a sine, swaying'], ['urchin', 'a saw, spiky'], ['grit', 'noise: sand in the water'], ['tide', 'multiply: the water rising over things'],
    ['pool', 'mix everything in it'], ['silt', 'a filter: things settle'], ['crab', 'a knob, held in a claw'], ['reach', 'stretch 0..1 out to lo..hi']],
  patches: ['(tide (urchin 110) (kelp 0.5))', '(silt (grit) (reach 200 2000 (tide 0.5 (pool 1 (kelp 0.2)))))'],
};
const DIALECT_CODE = R`let DIALECT = {
  name: 'tidepool',
  world: 'every word is something that lives at low tide',
  words: {
    kelp: 'sine',          // my word: the kit's word
    urchin: 'saw',
    grit: 'noise',
    tide: 'mul',
    pool: 'add',
    silt: 'lp',
  },
  card: [
    ['kelp', 'a sine, swaying'],
    ['urchin', 'a saw, spiky'],
    ['grit', 'noise: sand in the water'],
    ['tide', 'multiply: the water rising over things'],
    ['pool', 'mix everything in it'],
    ['silt', 'a filter: things settle'],
  ],
  patches: [
    '(tide (urchin 110) (kelp 0.5))',
    '(silt (grit) (pool 300 (tide 250 (kelp 0.3))))',
  ],
}
`;

const LARDER = R`let DIALECT = {
  name: 'larder',
  world: 'a cold kitchen at night: every word is something on the shelves',
  words: {
    honey: 'sine',         // slow and round
    vinegar: 'saw',        // sharp
    flour: 'noise',        // fine dust
    jar: 'mul',            // keeps a sound inside another
    bowl: 'add',           // mix them
    sieve: 'lp',           // lets only the fine part through
  },
  card: [
    ['honey', 'a sine: slow and round'],
    ['vinegar', 'a saw: sharp'],
    ['flour', 'noise: fine dust in the air'],
    ['jar', 'multiply: one sound kept inside another'],
    ['bowl', 'mix everything in it'],
    ['sieve', 'a low-pass filter: only the fine part gets through'],
  ],
  patches: [
    '(jar (vinegar 110) (honey 0.5))',
    '(sieve (flour) (bowl 300 (jar 250 (honey 0.3))))',
  ],
}
`;

// a dialect's checks
function dialectWords(D) {
  if (!D || typeof D !== 'object') return 'make DIALECT an object: let DIALECT = { name, words, card, patches }';
  const words = D.words || {};
  const real = Object.entries(words).filter(([, v]) => typeof v === 'function' || K.SOUND_WORDS.includes(v));
  const wrong = Object.entries(words).find(([, v]) => typeof v !== 'function' && !K.SOUND_WORDS.includes(v));
  if (wrong) return `"${wrong[0]}" turns into "${wrong[1]}", which isn't a kit word (those are ${K.SOUND_WORDS.join(', ')})`;
  return real.length >= 4 ? true : `${real.length} words so far; give it at least four`;
}
function dialectPatches(D) {
  const ps = Array.isArray(D && D.patches) ? D.patches : [];
  if (ps.length < 2) return `${ps.length} patches; write at least two`;
  for (const [i, p] of ps.entries()) {
    let s;
    try { s = K.render(K.build(K.translate(K.read(K.stripComments(String(p))), D.words || {})), 0.5); }
    catch (e) { return `patch ${i + 1} didn't build: ${K.friendly(e)}`; }
    if (analyse(s).rms < 0.01) return `patch ${i + 1} is silent`;
  }
  return true;
}

// ------------------------------------------------------------------ the playground
const PLAY_STARTER = R`// minnow, my sound Lisp: a reader, the machines, and build. Grow it.
// The bench reads the patch at the bottom, draws it, and plays it (try ▶ live and the knobs).

function tokenize(text) {
  let kept = text.split('\n').map(line => line.split(';')[0]).join('\n')   // ; starts a comment
  let spaced = kept.replaceAll('(', ' ( ').replaceAll(')', ' ) ')
  return spaced.split(/\s+/).filter(t => t !== '')
}

` + PARSE + `
// ---- the machines: each gives back { tick() } and tick() gives the next sample
` + SINE + SAW + R`function square(freq) {
  let phase = 0
  return {
    tick() {
      let out = phase < 0.5 ? 1 : -1
      phase = (phase + freq.tick() / SR) % 1
      return out
    }
  }
}
function noise() {
  return { tick: () => Math.random() * 2 - 1 }
}
function lp(input, cutoff) {             // a gentle low-pass filter: it follows its input, slowly
  let y = 0
  return {
    tick() {
      let a = 1 - Math.exp(-2 * Math.PI * cutoff.tick() / SR)
      y = y + a * (input.tick() - y)
      return y
    }
  }
}
function mul(...xs) {
  return {
    tick() {
      let p = 1
      for (let x of xs) p = p * x.tick()
      return p
    }
  }
}
` + ADD + KNOB + RANGE + `
const UGENS = { sine, saw, square, noise, lp, mul, add, knob, range }

` + BUILD + `
let patch = ` + '`' + `
; a slow tide: two saws a little apart, through a filter that breathes.
; knob 1 opens the filter, knob 2 is the volume.
(mul (knob 2)
  (lp (add (saw 110) (saw 110.6) (mul 0.5 (square 55)))
      (range 150 3000 (knob 1))))
` + '`\n';

// ------------------------------------------------------------------ the track
const TRACK = {
  id: 'lisp', name: 'lisp', tagline: 'build a sound Lisp like Fish and Shlisp', glyph: '()', color: '#a3b86c', ink: '#151a0a', order: 9.5, hp: 8,
  lang: 'lispjs',
  languages: { lispjs: LISPJS, lisp: LISP },
  css: 'tracks/lisp/style.css',
  about: `<p>Peter Blasser's Shnth and Shtar are programmed in a little Lisp: you write a patch as brackets inside brackets,
    <code>(left (horn 64 64 (bar)))</code>, the computer turns it into bytes, and the bytes go down a USB cable into the
    instrument, which runs them over and over, once for every sample of sound. <b>Shlisp</b> is the text way to write
    them; <b>Fish</b> is the same patches drawn as fish inside fish that you drag around.</p>
    <p>Here you build one of those, from nothing, in JavaScript: <b>minnow</b>, a small fish of a Lisp. A reader that
    turns text into a tree, an evaluator, words of your own, machines that make sound, a compiler, an opcode table and
    the bytes, a virtual machine that runs them (in JavaScript, then in C, the way a chip would), and finally a dialect
    with your own words. All along you'll read Blasser's real code next to yours.</p>
    <p>It builds on <b>signal</b> (JavaScript) and <b>tongue</b> (tokenizers, interpreters, a stack machine): do the first
    few lessons of each first.</p>`,
  benches: { lab: lispBench, c: cBench, deep: deepBench },

  lessons: [
    // ---------------------------------------------------------------- 1
    {
      id: 'why', title: 'code that is lists', chapter: 'the language', chapterNote: 'reader, evaluator, sound', minutes: 12, bench: 'lab',
      blurb: 'why Lisp: the tiniest grammar, and real Shnth patches read aloud',
      steps: [
        {
          say: `<p>Most languages have a lot of grammar: <code>if (x) { … }</code>, <code>let</code>, semicolons. Lisp has
            almost none. Everything is a <b>list</b> in round brackets, and the first word of a list says what to do with the rest:</p>
            <pre>(+ 1 2)            ; add 1 and 2
(+ 1 (* 2 3))      ; add 1 and (2 times 3)</pre>
            <p>A list can hold lists. That's the whole grammar. Text after <code>;</code> is a comment, like
            <code>&lt;!-- --&gt;</code> in HTML.</p>
            <p>Here is a real patch for the Shnth, from Peter Blasser's own tutorial (<code>tutor/horn.txt</code> in his shbobo
            folder):</p>
            <pre>;HORN is a triangle wave
;NUME is its harmonic speed
;DENO is its loudness and profundity:
;its UNDERTONE
{(left
 (horn 64 64))}</pre>
            <p>Read it from the inside out: a <code>horn</code> (a triangle wave) with two numbers, sent out of the
            <code>left</code> speaker. The curly brackets <code>{ }</code> make it a <b>soup</b>: a preset. On the right, a
            patch drawn as bowls inside bowls, the way the Fish editor draws it, with a little picture of each bowl's sound.</p>`,
          lab: { lisp: true, demo: '; a sine at 220 Hz whose loudness swells 3 times a second\n(mul (sine 3) (sine 220))', seconds: 1 },
        },
        {
          say: `<p>A bigger one: the first preset of <code>examp/shnth/beachlanterns.txt</code>.</p>
            <pre>;beach
{(left (wave (smoke (mountb 12 12 ))-95 (mountc 11 -33 )))
(jump (tar 1 ))
(right (waveb (smokeb (mountd 13 12 ))-95 (mountf 14 -33 )))
}</pre>
            <p>Read it aloud, inside out. <code>(mountb 12 12)</code> is a slow triangle. <code>(smoke (mountb 12 12))</code>
            is noise, multiplied by that slow triangle (in Shlisp every word can take a <i>mul</i> and an <i>add</i> after its own
            arguments, and <code>smoke</code> has no arguments of its own, so the mountain is its mul). <code>wave</code> is a
            low-pass filter: its arguments are the sound in, a <i>q</i> of -95, and a cutoff that wanders with another slow
            triangle. All of that goes out of the left. The right is the same with other copies: <code>waveb</code>,
            <code>smokeb</code>, <code>mountd</code>. And <code>(jump (tar 1))</code>: pressing the Shnth's tar button jumps to
            the next soup, "lanterns", further down the file.</p>
            <p class="aside">The letters are copies. The Shnth has eight mountains: <code>mount</code>, <code>mountb</code> …
            <code>mounth</code>. Each copy is its own machine with its own memory.</p>`,
          quiz: { q: `In <code>(left (wave (smoke) 20 (corp)))</code>, which list is worked out first?`,
            options: ['<code>(left …)</code>, because it comes first', '<code>(smoke)</code>, the innermost', '<code>(corp)</code>, the last'], answer: 1,
            why: 'Yes: a list needs its values before it can do anything, so the innermost lists go first. Every sample, the noise is made, then filtered, then sent left.',
            wrong: { 0: '<code>left</code> can\'t send anything until it has a sound to send: what does it need first?', 2: '<code>(corp)</code> is one of wave\'s values, but so is <code>(smoke)</code>, and smoke is needed first (it\'s the sound going in).' } },
        },
        {
          say: `<p>You already know the thing a list becomes in JavaScript: an <b>array</b>, in square brackets, with commas.
            A word becomes a string in quotes; a number stays a number.</p>
            <pre>(sine 220)                ['sine', 220]
(mul (sine 3) (sine 220)) ['mul', ['sine', 3], ['sine', 220]]</pre>
            <p>That second shape, a list holding lists, is a <b>tree</b>: <code>mul</code> is the trunk, the two sines are
            branches. Every Lisp starts by turning text into a tree like this. Fish skips the text: you build the tree
            directly, by dropping fish inside fish.</p>`,
          task: `Write <code>(mul (sine 3) (sine 440))</code> as a JavaScript array called <code>tree</code>, then run it.`,
          code: `// (sine 220) would be ['sine', 220]\nlet tree = ['mul', ['sine', 3]]\n`,
          lab: { need: ['tree'], tree: f => f.tree, machine: (f, t) => K.build(t), scopes: true,
            cases: [eq('tree is (mul (sine 3) (sine 440))', f => f.tree, ['mul', ['sine', 3], ['sine', 440]])] },
          check: pass,
          hints: ['Two things inside mul: <code>[\'sine\', 3]</code> and <code>[\'sine\', 440]</code>, with a comma between.'],
          solution: `// (sine 220) would be ['sine', 220]\nlet tree = ['mul', ['sine', 3], ['sine', 440]]\n`,
        },
        {
          say: `<p><code>add</code> mixes: it adds up as many sounds as you give it. Three sines whose frequencies go
            4 : 5 : 6 make a major chord (220, 275, 330 Hz).</p>`,
          task: `Make <code>tree</code> an <code>add</code> of three sines: 220, 275 and 330.`,
          code: `let tree = ['add', ['sine', 220]]\n`,
          lab: { need: ['tree'], tree: f => f.tree, machine: (f, t) => K.build(t), scopes: true,
            cases: [ok('it starts with add', f => f.tree[0], v => v === 'add' || 'the first word should be \'add\''),
              ok('three sines inside', f => f.tree.slice(1).filter(x => Array.isArray(x) && x[0] === 'sine').length, v => v >= 3 || `I see ${v} sine${v === 1 ? '' : 's'}`),
              ok('220, 275 and 330', f => f.tree.slice(1).map(x => x[1]).sort((a, b) => a - b).join(' '), v => v === '220 275 330' || 'the three frequencies should be 220, 275 and 330')] },
          check: pass,
          solution: `let tree = ['add', ['sine', 220], ['sine', 275], ['sine', 330]]\n`,
        },
        {
          quiz: { q: `How many lists are in <code>(left (horn 64 64 (bar)))</code>?`, options: ['one', 'two', 'three'], answer: 2,
            why: 'Three: <code>(left …)</code>, <code>(horn …)</code> and <code>(bar)</code>. Count the opening brackets. <code>(bar)</code> is a list of one word: in Shlisp it reads the Shnth\'s first bar, and here it is horn\'s mul, so pressing the bar makes the horn sound.' },
        },
      ],
      outro: `Lists inside lists: the whole grammar. Next, the program that turns text into those lists.`,
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'reader', title: 'the reader', minutes: 16, bench: 'lab',
      blurb: 'tokens, then a tree: a parser that calls itself',
      steps: [
        {
          say: `<p>A Lisp's first piece is the <b>reader</b>: text in, tree out. It does two jobs:</p>
            <ol><li><b>tokenize</b>: cut the text into tokens, <code>( sine 220 )</code></li>
            <li><b>parse</b>: build the tree from the tokens, <code>['sine', 220]</code></li></ol>
            <p>In <b>tongue</b> you wrote a tokenizer that walks the text one character at a time
            (<a href="#/learn/tongue/tokens">cutting text into tokens</a>). Lisp's grammar is so small that there's a
            shortcut: put spaces around every bracket, then cut at the spaces.</p>
            <pre>'(sine 220)'  →  ' ( sine 220 ) '  →  ['(', 'sine', '220', ')']</pre>`,
          lab: { demo: '(left (horn 64 64 (bar)))', tokens: (f, d) => f.tokenize(d) },
        },
        {
          say: `<p>Three string tools do it:</p>
            <ul><li><code>text.replaceAll('(', ' ( ')</code> gives back the text with every <code>(</code> swapped for <code> ( </code></li>
            <li><code>.split(/\\s+/)</code> cuts it wherever there are spaces or new lines. <code>/\\s+/</code> is a
            <b>regular expression</b>, a pattern for text (a bit like a CSS selector, but for characters): <code>\\s</code> means
            "a space, tab or new line" and <code>+</code> "one or more of them"</li>
            <li><code>.filter(t =&gt; t !== '')</code> keeps only the tokens that aren't empty (cutting <code>' ( '</code> leaves
            empty bits at the ends)</li></ul>
            <p>You can chain them: each one gives back new text or a new list for the next to work on.</p>`,
          task: `Finish <code>tokenize</code>: do the same for <code>)</code>, and filter out the empty tokens.`,
          code: R`function tokenize(text) {
  let spaced = text.replaceAll('(', ' ( ')
  // your turn: the same for ')'
  return spaced.split(/\s+/)
}

print(tokenize('(sine 220)'))
`,
          lab: { need: ['tokenize'], demo: '(left (horn 64 64 (bar)))', tokens: (f, d) => f.tokenize(d),
            cases: [eq("tokenize('(sine 220)')", f => f.tokenize('(sine 220)'), ['(', 'sine', '220', ')']),
              eq('brackets touching brackets', f => f.tokenize('(mul (sine 3)(sine 440))'), ['(', 'mul', '(', 'sine', '3', ')', '(', 'sine', '440', ')', ')']),
              eq('new lines and spaces', f => f.tokenize('(add\n   1  2)'), ['(', 'add', '1', '2', ')']),
              eq('nothing at all', f => f.tokenize(''), [])] },
          check: pass,
          hints: ['<code>.replaceAll(\')\', \' ) \')</code> can go straight after the first one, on the same line.', 'Then <code>.filter(t =&gt; t !== \'\')</code> after the split.'],
          solution: TOKENIZE + `\nprint(tokenize('(sine 220)'))\n`,
        },
        {
          say: `<p>Now the tree. <code>parse</code> reads <b>one expression</b> from the front of the token list, and
            takes away the tokens it used:</p>
            <ul><li>a <code>(</code> starts a list: keep reading expressions into it until the <code>)</code></li>
            <li>anything else is an <b>atom</b>: a number if <code>Number(t)</code> works, otherwise a word</li></ul>
            <p>Here's the trick: what's inside a list is <i>expressions</i>, and parse is the thing that reads an expression.
            So inside the loop, parse calls <b>itself</b>. That's <b>recursion</b>: a function that uses itself on a smaller
            piece of the problem. A list inside a list inside a list just means parse inside parse inside parse, and each one
            returns when it meets its own <code>)</code>.</p>
            <p><code>tokens.shift()</code> takes the first token off the front of the list and gives it to you.
            <code>isNaN(n)</code> asks "is this Not a Number?".</p>`,
          task: `Inside the <code>while</code> loop, read the next expression (call <code>parse</code>) and push it onto <code>list</code>.`,
          code: R`function parse(tokens) {
  let t = tokens.shift()                 // take the first token off the front
  if (t === '(') {
    let list = []
    while (tokens[0] !== ')') {
      // your turn: the next thing is a whole expression. Read it, push it.
    }
    tokens.shift()                       // throw away the )
    return list
  }
  let n = Number(t)
  if (isNaN(n)) return t                 // not a number: a word
  return n
}

print(parse(tokenize('(mul (sine 3) (sine 440))')))
`,
          lab: { kit: ['tokenize'], need: ['parse'], demo: '(left (wave (smoke) 20 (mul (sine 3) 0.5)))', tokens: (f, d) => f.tokenize(d), tree: (f, d) => f.parse(f.tokenize(d)),
            cases: [eq('a number: 42', f => f.parse(['42']), 42), eq('a word: sine', f => f.parse(['sine']), 'sine'),
              eq('(sine 220)', f => f.parse(K.tokenize('(sine 220)')), ['sine', 220]),
              eq('(mul (sine 3) (sine 440))', f => f.parse(K.tokenize('(mul (sine 3) (sine 440))')), ['mul', ['sine', 3], ['sine', 440]]),
              eq('(left (horn 64 64 (bar)))', f => f.parse(K.tokenize('(left (horn 64 64 (bar)))')), ['left', ['horn', 64, 64, ['bar']]])] },
          check: pass,
          hints: ['One line: <code>list.push(parse(tokens))</code>. The same tokens list: each parse takes what it reads off the front.'],
          solution: PARSE_SIMPLE + `\nprint(parse(tokenize('(mul (sine 3) (sine 440))')))\n`,
        },
        {
          say: `<p>Try forgetting a bracket: <code>(sine 220</code>. The loop waits for a <code>)</code> that never comes:
            <code>tokens[0]</code> is <code>undefined</code> when the list is empty, which isn't <code>')'</code>, so it goes
            round forever. (Here the bench stops it after five million turns. On a computer without a guard, it just hangs.)</p>
            <p>A good reader complains kindly instead. <code>throw new Error('…')</code> stops everything and says why.</p>`,
          task: `Make parse throw an error saying <code>never closed</code> when the tokens run out inside a list, and one saying <code>no (</code> for a <code>)</code> with nothing to close.`,
          code: R`function parse(tokens) {
  let t = tokens.shift()
  if (t === '(') {
    let list = []
    while (tokens[0] !== ')') {
      // your turn: if there are no tokens left, throw new Error('a ( is never closed')
      list.push(parse(tokens))
    }
    tokens.shift()
    return list
  }
  // your turn: if t is ')', throw new Error('a ) with no ( before it')
  let n = Number(t)
  if (isNaN(n)) return t
  return n
}
`,
          lab: { kit: ['tokenize'], need: ['parse'], demo: '(add (sine 220) (sine 330)', tokens: (f, d) => f.tokenize(d), tree: (f, d) => f.parse(f.tokenize(d)),
            cases: [err("'(sine 220' is never closed", f => f.parse(K.tokenize('(sine 220')), 'never closed'),
              err("')' has no (", f => f.parse(K.tokenize(')')), 'no ('),
              err('a deep one: (mul (sine 3) (sine 4)', f => f.parse(K.tokenize('(mul (sine 3) (sine 4)')), 'never closed'),
              eq('good ones still read', f => f.parse(K.tokenize('(mul (sine 3) 2)')), ['mul', ['sine', 3], 2])] },
          check: pass,
          hints: ['<code>if (tokens.length === 0) throw new Error(\'a ( is never closed\')</code> as the first line inside the while loop.'],
          solution: PARSE.replace(/  if \(tokens\.length === 0\) throw new Error\('there is nothing to read'\)\n/, ''),
        },
        {
          say: `<p>Shlisp's reader, from <code>sorce/shlisp/minilisp.c</code> (Blasser built Shlisp on Rui Ueyama's
            <i>minilisp</i>). It doesn't tokenize first: it reads one character at a time with <code>getchar()</code>. Look
            at what each bracket starts:</p>
            <div class="lisp-side"><pre>if (c == '(')
    return readhui_list(TFISH);
if (c == '{')
    return readhui_list(TSOUP);
if (c == '[')
    return readhui_list(TTANK);
if (c == '&lt;')
    return readhui_list(TBOAT);
if (c == ')' || c == '}' || c == ']' || c == '&gt;')
    return Cparen;</pre><p class="lisp-src">minilisp.c, readhui(): four kinds of list</p></div>
            <p>Four kinds of list, each with a fishy name. A <b>fish</b> <code>( )</code> is a patch expression, sent to the
            instrument. A <b>soup</b> <code>{ }</code> is a preset (the Fish manual calls it a bowl of bouillabaisse; a file
            can hold up to 256). A <b>tank</b> <code>[ ]</code> is a plain list of data. A <b>boat</b> <code>&lt; &gt;</code>
            is worked out on your computer before anything is sent, like this from <code>examp/shlisp/horns.txt</code>:</p>
            <pre>(&lt;+ horn i&gt; &lt;+ 1 &lt;~ 20&gt;&gt; &lt;+ 1 &lt;~ 20&gt;&gt;)</pre>
            <p>Here <code>&lt;~ 20&gt;</code> is a random number below 20, so every upload sounds different. And
            <code>&lt;+ horn i&gt;</code> adds a number to the word <code>horn</code>: in Shlisp a word like <code>horn</code>
            simply <i>is</i> its opcode number, so adding <code>i</code> picks horn's i-th copy. Your reader handles one kind
            of bracket; a puzzle later teaches it comments.</p>`,
          quiz: { q: `In Shlisp, which brackets are worked out on your computer, before anything goes to the instrument?`,
            options: ['<code>( )</code> fish', '<code>{ }</code> soup', '<code>&lt; &gt;</code> boat'], answer: 2,
            why: 'Boats. In minilisp.c, eval() gives a fish or a soup back unchanged (they are data, to be printed as bytes), but a boat calls its first word right there on your Mac: Shlisp is a little scripting language for writing patches.' },
        },
      ],
      outro: `Text in, tree out. A parser that calls itself is the heart of every Lisp, and of most compilers.`,
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'eval', title: 'evaluating', minutes: 15, bench: 'lab',
      blurb: 'three rules: numbers, words, lists. An environment. (+ 1 (* 2 3))',
      steps: [
        {
          say: `<p>The tree <code>['+', 1, ['*', 2, 3]]</code> is just data until something works it out. That something
            is the <b>evaluator</b>, and it has only three rules:</p>
            <ol><li>a <b>number</b> is itself: <code>7</code> → 7</li>
            <li>a <b>word</b> means whatever the <b>environment</b> says it means: <code>+</code> → the adding function</li>
            <li>a <b>list</b> evaluates its first thing to get a function, evaluates the rest to get the values, and calls the
            function with them</li></ol>
            <p>The environment is an object, like the <code>NOTES</code> in tongue: names on the left, what they mean on the
            right. Here the meanings are functions:</p>
            <pre>let env = {
  '+': (a, b) =&gt; a + b,
  '*': (a, b) =&gt; a * b,
}</pre>
            <p><code>(a, b) =&gt; a + b</code> is a small function: it takes a and b and gives back a + b. On the right,
            the finished evaluator has written every list's value on its bowl.</p>`,
          lab: { demo: '(+ 1 (* 2 3))', tree: (f, d) => K.read(d), values: (f, x) => f.evaluate(x, K.STD) },
        },
        {
          say: `<p>Rules 1 and 2 first. <code>typeof x</code> tells you what kind of thing x is: <code>'number'</code>,
            <code>'string'</code>, <code>'object'</code> (arrays are objects)… <code>x in env</code> asks "is there a name x
            in env?", and <code>env[x]</code> gets its meaning.</p>`,
          task: `Give <code>evaluate</code> rule 2: a word (a string) means <code>env[x]</code>, and an unknown word throws an error.`,
          code: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
  pi: 3.14159,
}

function evaluate(x, env) {
  if (typeof x === 'number') return x            // rule 1: a number is itself
  // your turn, rule 2: a word means what env says (and if it isn't there, throw an error)
  throw new Error("I can't evaluate that yet")
}

print(evaluate('pi', env))
`,
          lab: { need: ['evaluate', 'env'], demo: 'pi', value: (f, d) => f.evaluate(d, f.env),
            cases: [eq('7 is 7', f => f.evaluate(7, f.env), 7), eq('pi is 3.14159', f => f.evaluate('pi', f.env), 3.14159),
              ok('+ is a function', f => typeof f.evaluate('+', f.env), v => v === 'function' || '+ should give back the adding function'),
              err('an unknown word stops with an error', f => f.evaluate('wobble', f.env))] },
          check: pass,
          hints: ['<code>if (typeof x === \'string\') {</code> … <code>}</code> with two lines inside: the error when <code>!(x in env)</code>, then <code>return env[x]</code>.'],
          solution: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
  pi: 3.14159,
}

function evaluate(x, env) {
  if (typeof x === 'number') return x            // rule 1: a number is itself
  if (typeof x === 'string') {                   // rule 2: a word means what env says
    if (!(x in env)) throw new Error('nothing called ' + x)
    return env[x]
  }
  throw new Error("I can't evaluate that yet")
}

print(evaluate('pi', env))
`,
        },
        {
          say: `<p>Rule 3, the list. Three new bits of JavaScript, each one line:</p>
            <ul><li><code>x.slice(1)</code>: the list without its first thing (from position 1 on)</li>
            <li><code>.map(a =&gt; evaluate(a, env))</code>: a new list with every item evaluated. <code>map</code> does the
            same thing to every item</li>
            <li><code>f(...args)</code>: call f with the items of args as its values. The three dots <b>spread</b> a list out:
            <code>f(...[1, 2])</code> is <code>f(1, 2)</code></li></ul>
            <p>And see: to evaluate the values, evaluate calls <b>itself</b>, the same way parse did. A list inside a list is
            evaluated inside an evaluation.</p>`,
          task: `Add rule 3 at the end of <code>evaluate</code>: get the function from <code>x[0]</code>, the values from the rest, and call it.`,
          code: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
}

` + EVAL_TOP + R`  // your turn, rule 3: a list calls its first word with the rest
  throw new Error("I can't evaluate lists yet")
}

print(evaluate(parse(tokenize('(+ 1 (* 2 3))')), env))
`,
          lab: { kit: ['tokenize', 'parse'], need: ['evaluate', 'env'], demo: '(+ 1 (* 2 3))', tree: (f, d) => f.parse(f.tokenize(d)), values: (f, x) => f.evaluate(x, f.env),
            cases: [eq('(+ 1 2) is 3', f => f.evaluate(K.read('(+ 1 2)'), f.env), 3), eq('(+ 1 (* 2 3)) is 7', f => f.evaluate(K.read('(+ 1 (* 2 3))'), f.env), 7),
              eq('(* (+ 1 1) (+ 2 3)) is 10', f => f.evaluate(K.read('(* (+ 1 1) (+ 2 3))'), f.env), 10), eq('numbers still work', f => f.evaluate(5, f.env), 5)] },
          check: pass,
          hints: ['<code>let f = evaluate(x[0], env)</code>, then <code>let args = x.slice(1).map(a =&gt; evaluate(a, env))</code>, then <code>return f(...args)</code>.'],
          solution: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
}

` + EVALUATE + R`
print(evaluate(parse(tokenize('(+ 1 (* 2 3))')), env))
`,
        },
        {
          say: `<p>Your Lisp now knows exactly the words in <code>env</code>. Teaching it a new one is one line. A function
            can take any number of values with three dots in front of its last name: <code>(...xs) =&gt; …</code> gives you
            all of them as a list called xs (the "rest" of them). <code>Math.max(...xs)</code> spreads them back out.</p>
            <p class="aside">Shlisp's <code>+</code> takes any number of values too: <code>prim_add</code> in minilisp.c walks the
            whole list, adding.</p>`,
          task: `Teach it <code>-</code>, <code>/</code> and <code>max</code> (max of any number of values).`,
          code: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
  // your turn: '-', '/' and max
}

` + EVALUATE,
          lab: { kit: ['tokenize', 'parse'], need: ['evaluate', 'env'], demo: '(max (- 10 3) (/ 12 4) 5)', tree: (f, d) => f.parse(f.tokenize(d)), values: (f, x) => f.evaluate(x, f.env),
            cases: [eq('(- 10 3) is 7', f => f.evaluate(K.read('(- 10 3)'), f.env), 7), eq('(/ 12 4) is 3', f => f.evaluate(K.read('(/ 12 4)'), f.env), 3),
              eq('(max 3 9 4) is 9', f => f.evaluate(K.read('(max 3 9 4)'), f.env), 9), eq('(max (- 10 3) (/ 12 4) 5) is 7', f => f.evaluate(K.read('(max (- 10 3) (/ 12 4) 5)'), f.env), 7)] },
          check: pass,
          hints: ['<code>\'-\': (a, b) =&gt; a - b,</code>', '<code>max: (...xs) =&gt; Math.max(...xs),</code>'],
          solution: R`let env = {
  '+': (a, b) => a + b,
  '*': (a, b) => a * b,
  '-': (a, b) => a - b,
  '/': (a, b) => a / b,
  max: (...xs) => Math.max(...xs),
}

` + EVALUATE,
        },
        {
          say: `<p>Here is Shlisp's evaluator, the heart of <code>eval()</code> in minilisp.c, next to your three rules:</p>
            <div class="lisp-side"><pre>switch (obj->type) {
case TINT: ...
case TFISH:
case TSOUP:
    return obj;               // a fish is itself!
case TSYMBOL: {
    Obj *bind = find(env, obj);
    if (!bind)
        error("Undefined symbol: %s", obj->name);
    return bind->cdr;
}
case TBOAT: {
    Obj *fn = eval(env, obj->car);
    Obj *args = obj->cdr;
    return apply(env, fn, args);
}</pre><p class="lisp-src">minilisp.c, eval() (shortened)</p></div>
            <p>Your rule 2 is <code>TSYMBOL</code>; your rule 3 is <code>TBOAT</code> (<code>car</code> is Lisp's old name
            for the first thing, <code>cdr</code> for the rest). And look at <code>TFISH</code>: a fish evaluates to
            <i>itself</i>. Shlisp never computes <code>(horn 64 64)</code> on your Mac. A fish is a description of sound, and
            only the instrument plays it.</p>`,
          quiz: { q: `What does <code>(* 2 (+ 3 4))</code> give back?`, options: ['10', '14', '24'], answer: 1,
            why: 'The inner list first: (+ 3 4) is 7, then (* 2 7) is 14.' },
        },
      ],
      outro: `Three rules and an object of meanings: that's an interpreter. Next: let the language grow its own words.`,
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'words', title: 'words of your own', minutes: 20, bench: 'lab',
      blurb: 'define, if, lambda; recursion; a program that writes a patch',
      steps: [
        {
          say: `<p>Some lists can't follow rule 3. <code>(define x 5)</code> mustn't look up <code>x</code> (it doesn't
            exist yet). <code>(if test yes no)</code> must only work out <i>one</i> of yes and no. So the evaluator checks
            the first word before anything else and treats these <b>special forms</b> differently.</p>
            <p>Shlisp has them too, with one-character names (from <code>define_primitives</code> in minilisp.c):
            <code>@</code> is define, <code>?</code> is if, <code>#</code> is a function (lambda), <code>$</code> prints a
            fish as bytes, <code>~</code> is a random number. Here's <code>examp/shlisp/horns.txt</code>, which writes thirteen
            soups of random horns:</p>
            <pre>&lt;@ horny ;define horny
 &lt;# [i] ;lambda params etc
 &lt;$ ;print
 (&lt;+ horn i&gt; &lt;+ 1 &lt;~ 20&gt;&gt;  &lt;+ 1 &lt;~ 20&gt;&gt;)&gt;
 &lt;? &lt;' i 0&gt; &lt;horny &lt;- i 1&gt;&gt;&gt; ;if i gt 0 then do horny
&gt;
&gt;</pre>
            <p><code>horny</code> prints one horn, then, if i is above 0 (<code>'</code> is "greater than"), calls itself
            with i − 1. A function that calls itself, writing a patch. By the end of this lesson your Lisp does that.</p>`,
          lab: { lisp: true, demo: '; a word that makes a chord of n sines\n(define stack (lambda (n)\n  (if (= n 0) 0\n    (add (mul 0.2 (sine (* 110 n))) (stack (- n 1))))))\n(stack 5)' },
        },
        {
          say: `<p><code>define</code> puts a name into the environment: <code>env[name] = value</code>. A program is now
            several expressions, one after another; the bench runs them in order, all in one environment.</p>
            <p>Put the special forms <b>before</b> rule 3, so they get the first look at the list. <code>x[1]</code> is the
            name (a string: don't evaluate it); <code>x[2]</code> is the value (do).</p>`,
          task: `Add <code>define</code> to evaluate.`,
          code: ENV4 + `\n` + EVAL_TOP + `  // your turn: (define name value)\n\n` + EVAL_LIST,
          lab: { kit: ['tokenize', 'parse'], need: ['evaluate', 'env'], demo: '(define x 5)', tree: (f, d) => f.parse(f.tokenize(d)),
            cases: [eq('(define x 5) then (* x x) is 25', f => runAll(f, '(define x 5) (* x x)'), 25),
              eq('define gives back the value', f => runAll(f, '(define y 7)'), 7),
              eq('names can use names', f => runAll(f, '(define a 2) (define b (* a 10)) (+ a b)'), 22)] },
          check: pass,
          hints: ['<code>if (x[0] === \'define\') {</code>, then <code>env[x[1]] = evaluate(x[2], env)</code> and <code>return env[x[1]]</code>.'],
          solution: ENV4 + `\n` + EVAL_TOP + DEFINE + `\n` + EVAL_LIST,
        },
        {
          say: `<p><code>(if test yes no)</code>: evaluate the test; if it's true, evaluate <i>only</i> yes, otherwise
            <i>only</i> no. In Shlisp's <code>prim_if</code>, 0 counts as false; JavaScript's <code>if</code> agrees (0,
            false and an empty string are all "falsy").</p>`,
          task: `Add <code>if</code>.`,
          code: ENV4 + `\n` + EVAL_TOP + DEFINE + `  // your turn: (if test yes no)\n\n` + EVAL_LIST,
          lab: { kit: ['tokenize', 'parse'], need: ['evaluate', 'env'], demo: '(if (< 1 2) 10 20)', tree: (f, d) => f.parse(f.tokenize(d)),
            cases: [eq('(if (< 1 2) 10 20) is 10', f => runAll(f, '(if (< 1 2) 10 20)'), 10), eq('(if 0 1 2) is 2', f => runAll(f, '(if 0 1 2)'), 2),
              eq('only one side runs', f => runAll(f, '(if 1 5 (nope))'), 5), eq('… either side', f => runAll(f, '(if (= 1 2) (nope) 6)'), 6)] },
          check: pass,
          hints: ['<code>if (evaluate(x[1], env)) return evaluate(x[2], env)</code>, then <code>return evaluate(x[3], env)</code>.'],
          solution: ENV4 + `\n` + EVAL_TOP + DEFINE + IF + `\n` + EVAL_LIST,
        },
        {
          say: `<p><code>(lambda (x) (* x x))</code> makes a function. Calling it later must evaluate the body with
            <code>x</code> meaning whatever was passed in. So the function needs its own little environment, a <b>room
            inside the room</b>, where x is set but everything outside is still visible.</p>
            <p><code>Object.create(env)</code> makes exactly that: a new, empty object that looks things up in env when it
            doesn't have them itself. Set the names in it, evaluate the body in it, done. Because it remembers the env it was
            made in, a function can carry values around with it (a <b>closure</b>).</p>
            <p>Your lambda gives back a real JavaScript function, so rule 3 can call it like <code>+</code>.</p>`,
          task: `Finish <code>lambda</code>: the function should make <code>inner</code>, set each name to its value, and evaluate the body in it.`,
          code: ENV4 + `\n` + EVAL_TOP + DEFINE + IF + R`  if (x[0] === 'lambda') {                       // (lambda (names) body)
    let names = x[1], body = x[2]
    return (...args) => {
      // your turn: a new room inside env, the names set to args, then evaluate body in it
    }
  }
` + `\n` + EVAL_LIST,
          lab: { kit: ['tokenize', 'parse'], need: ['evaluate', 'env'], demo: '((lambda (x) (* x x)) 7)', tree: (f, d) => f.parse(f.tokenize(d)),
            cases: [eq('((lambda (x) (* x x)) 7) is 49', f => runAll(f, '((lambda (x) (* x x)) 7)'), 49),
              eq('(define sq (lambda (x) (* x x))) (sq 9) is 81', f => runAll(f, '(define sq (lambda (x) (* x x))) (sq 9)'), 81),
              eq('two names', f => runAll(f, '(define both (lambda (a b) (* a b))) (both 3 5)'), 15),
              eq('a closure remembers', f => runAll(f, '(define adder (lambda (a) (lambda (b) (+ a b)))) ((adder 2) 3)'), 5),
              eq('recursion: factorial of 6 is 720', f => runAll(f, '(define fact (lambda (n) (if (< n 2) 1 (* n (fact (- n 1)))))) (fact 6)'), 720)] },
          check: pass,
          hints: ['<code>let inner = Object.create(env)</code>', '<code>for (let i = 0; i &lt; names.length; i++) inner[names[i]] = args[i]</code>', '<code>return evaluate(body, inner)</code>'],
          solution: ENV4 + `\n` + EVAL_TOP + DEFINE + IF + LAMBDA + `\n` + EVAL_LIST,
        },
        {
          say: `<p>Your evaluator works. Now <b>write Lisp</b> in it (the editor holds Lisp this time; the finished kit
            runs it). The sound words here don't make sound yet: <code>(sine 220)</code> just builds the list
            <code>['sine', 220]</code>, the way a Shlisp fish is only a description. So a Lisp program can <i>write a patch</i>,
            like horns.txt does.</p>
            <p>A sawtooth is a sum of sines: frequency f at loudness 1, 2f at ½, 3f at ⅓, and so on. A word that calls itself
            can stack them: the n-th partial, plus all the ones below it.</p>`,
          task: `Finish <code>partials</code> so <code>(partials 8)</code> writes a patch of eight sines: <code>(* 110 n)</code> Hz at loudness <code>(/ 1 n)</code>, added to <code>(partials (- n 1))</code>.`,
          lang: 'lisp',
          code: `; (partials n): the first n partials of a 110 Hz saw, added up\n(define partials (lambda (n)\n  (if (= n 0)\n    0\n    (sine (* 110 n)))))   ; your turn: loudness 1/n, and add the others\n\n(partials 8)\n`,
          lab: { lisp: true, seconds: 1,
            cases: [ok('eight sines in the patch', f => heads(patchOf(f)).filter(w => w === 'sine').length, v => v >= 8 || `I count ${v} sine${v === 1 ? '' : 's'}`),
              ok('quieter as they go up', f => K.lists(patchOf(f)).filter(l => l[0] === 'mul').length, v => v >= 7 || 'multiply each sine by (/ 1 n)'),
              ok('it sounds at 110 Hz', f => f.out.info && f.out.info.freq, v => Math.abs(v - 110) < 6 || `I hear about ${Math.round(v)} Hz`)] },
          check: pass,
          hints: ['The no-branch: <code>(add (mul (/ 1 n) (sine (* 110 n))) (partials (- n 1)))</code>'],
          solution: `; (partials n): the first n partials of a 110 Hz saw, added up\n(define partials (lambda (n)\n  (if (= n 0)\n    0\n    (add (mul (/ 1 n) (sine (* 110 n)))\n         (partials (- n 1))))))\n\n(partials 8)\n`,
        },
      ],
      outro: `define, if and lambda: with those three, a language can grow any word it needs. Yours just wrote a patch.`,
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'sound', title: 'expressions that sound', minutes: 22, bench: 'lab',
      blurb: 'every word a little machine with a tick(): build the tree into sound',
      steps: [
        {
          say: `<p>In a calculator Lisp, <code>(+ 1 2)</code> gives back a number once. In a sound Lisp a word gives back a
            <b>machine</b>: something you can ask, 48,000 times a second, "what's your next sample?".</p>
            <p>In JavaScript a machine is an object with one function inside, <code>tick</code>:</p>
            <pre>${esc(SINE)}</pre>
            <ul><li><code>phase</code> is the machine's own memory: where it is in the wave, from 0 to 1. It lives
            <i>outside</i> tick, so it's kept between ticks</li>
            <li><code>freq.tick()</code>: the frequency is a machine too (a number becomes a machine that always says that
            number), so a sine's pitch can be wobbled by another sine</li>
            <li><code>SR</code> is 48000. Each tick moves phase on by freq/48000; <code>% 1</code> wraps it back to 0 when it
            passes 1</li></ul>
            <p>This is exactly what a Shnth opcode is: <code>(horn 64 64)</code> names a machine with its own state (the horn's
            current height) that runs every sample.</p>`,
          lab: { lisp: true, demo: '(sine 220)', seconds: 1 },
        },
        {
          say: `<p>Your first machine. A <b>saw</b> climbs from -1 to 1 and then drops back: that's the phase (0 → 1) stretched
            to -1 → 1, so <code>phase * 2 - 1</code>.</p>
            <p><code>UGENS</code> (unit generators: the old synth word for these machines) at the bottom is the dictionary the
            bench builds from: <code>{ sine, saw }</code> is short for <code>{ sine: sine, saw: saw }</code>.</p>`,
          task: `Make <code>saw</code> give back <code>phase * 2 - 1</code>.`,
          code: SINE + `\n` + SAW.replace('let out = phase * 2 - 1            // from -1 up to 1, then back', 'let out = 0                        // your turn: from -1 up to 1, then back') + `\nconst UGENS = { sine, saw }\n`,
          lab: { need: ['UGENS'], demo: '(saw 220)', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, f.UGENS), scopes: true,
            cases: [ok('UGENS has saw', f => typeof f.UGENS.saw, v => v === 'function' || 'put saw in UGENS'),
              sounds('(saw 220) is a saw', f => K.build(K.read('(saw 220)'), f.UGENS), kitSound('(saw 220)')),
              sounds('(saw 55) too', f => K.build(K.read('(saw 55)'), f.UGENS), kitSound('(saw 55)'))] },
          check: pass,
          solution: SINE + `\n` + SAW + `\nconst UGENS = { sine, saw }\n`,
        },
        {
          say: `<p>Machines can hold machines. <code>mul</code> asks both of its machines for a sample and multiplies:
            that's a VCA (a volume control) or a ring modulator, depending on how fast the second one moves. <code>add</code>
            mixes any number of them.</p>
            <p>Every machine inside must be ticked <b>every sample</b>, even if its value isn't needed, or it would fall behind.</p>`,
          task: `Finish <code>add</code>: tick every machine in <code>xs</code> and give back the sum.`,
          code: MUL + `\nfunction add(...xs) {                  // any number of machines\n  return {\n    tick() {\n      let sum = 0\n      // your turn: add up every x.tick()\n      return sum\n    }\n  }\n}\n\nconst UGENS = { sine, saw, mul, add }\n`,
          lab: { kit: ['sine', 'saw'], need: ['UGENS'], demo: '(add (sine 220) (sine 275) (mul (sine 3) (sine 330)))', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, f.UGENS), scopes: true,
            cases: [sounds('(mul (sine 3) (sine 440))', f => K.build(K.read('(mul (sine 3) (sine 440))'), f.UGENS), kitSound('(mul (sine 3) (sine 440))')),
              sounds('(add (sine 220) (sine 330) (sine 440))', f => K.build(K.read('(add (sine 220) (sine 330) (sine 440))'), f.UGENS), kitSound('(add (sine 220) (sine 330) (sine 440))')),
              eq('(add) with nothing is 0', f => K.build(['add'], f.UGENS).tick(), 0)] },
          check: pass,
          hints: ['<code>for (let x of xs) sum = sum + x.tick()</code>'],
          solution: MUL + `\n` + ADD + `\nconst UGENS = { sine, saw, mul, add }\n`,
        },
        {
          say: `<p>Now the piece that joins the reader to the machines: <code>build</code> turns a tree into a machine.
            It's your evaluator again, with machines instead of numbers:</p>
            <ol><li>a number becomes a machine that always says that number</li>
            <li>a list: look up its first word in UGENS, <b>build</b> the rest (recursion again), and call the maker with them</li></ol>
            <p>Build runs once. After that only tick runs, 48,000 times a second. On the right, every bowl has a little
            scope of what that part of the patch sounds like on its own.</p>`,
          task: `Finish <code>build</code> for lists.`,
          code: R`function build(x) {
  if (typeof x === 'number') return { tick: () => x }    // a number: a machine that always says x
  // your turn: look up UGENS[x[0]] (throw an error if it isn't there),
  // build the rest of the list, and call the maker with them
}
`,
          lab: { kit: ['UGENS'], need: ['build'], demo: '(mul (add 1 (sine 2)) (saw 110) 0.5)', tree: (f, d) => K.read(d), machine: (f, t) => f.build(t), scopes: true,
            cases: [sounds('(sine 220)', f => f.build(K.read('(sine 220)')), kitSound('(sine 220)')),
              sounds('(mul (sine 3) (saw 440))', f => f.build(K.read('(mul (sine 3) (saw 440))')), kitSound('(mul (sine 3) (saw 440))')),
              sounds('(sine (add 220 (mul 30 (sine 5)))): vibrato', f => f.build(K.read('(sine (add 220 (mul 30 (sine 5))))')), kitSound('(sine (add 220 (mul 30 (sine 5))))')),
              err('(wobble 3) is an error', f => f.build(['wobble', 3]))] },
          check: pass,
          hints: ['<code>let make = UGENS[x[0]]</code>, then <code>if (!make) throw new Error(\'no machine called \' + x[0])</code>', '<code>let args = x.slice(1).map(build)</code> and <code>return make(...args)</code>'],
          solution: BUILD,
        },
        {
          quiz: { q: `In <code>(add (sine 220) (sine 220))</code>, what if both sines shared one <code>phase</code> variable instead of each having its own?`,
            options: ['nothing changes', 'it sounds an octave higher: each tick moves the phase on twice', 'it goes silent'], answer: 1,
            why: 'Right: each sine would push the shared phase forward, so it travels twice as fast: 440 Hz. That\'s why every machine keeps its own memory, and why the Shnth has separate copies, horn, hornb, hornc…, each with its own state.' },
        },
        {
          say: `<p>Back to Lisp. A tremolo: a 220 Hz saw whose loudness wobbles 3 times a second. (<code>(add 1 (sine 3))</code>
            swings between 0 and 2, so it never turns the sound upside down.)</p>`,
          task: `Write a patch: a 220 Hz saw, multiplied by something that wobbles 3 times a second.`,
          lang: 'lisp',
          code: `; a saw, breathing\n(saw 220)\n`,
          lab: { lisp: true, seconds: 1,
            cases: [ok('a saw and a sine in it', f => heads(patchOf(f)), v => (v.includes('saw') && v.includes('sine')) || 'use saw and sine'),
              ok('at 220 Hz', f => f.out.info.freq, v => Math.abs(v - 220) < 12 || `I hear about ${Math.round(v)} Hz`),
              ok('the loudness wobbles', f => swell(f.out.samples), v => v > 2 || 'multiply the saw by a slow sine, like (mul (saw 220) (add 1 (sine 3)))')] },
          check: pass,
          solution: `; a saw, breathing\n(mul (saw 220) (add 1 (sine 3)) 0.5)\n`,
        },
      ],
      outro: `Text → tree → machines → sound. That's a whole sound Lisp. The rest of the module is about getting it into an instrument.`,
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'compile', title: 'compile once, run many', chapter: 'the machine', chapterNote: 'compiler, bytes, c, dialect', minutes: 20, bench: 'lab',
      blurb: 'a flat list of operations and a stack: what a chip can run',
      steps: [
        {
          say: `<p>Look at what you built: the tree is walked <b>once</b> (by build), and after that only the little tick
            functions run. That's already a compiler, into closures. But a chip at the other end of a USB cable can't receive
            JavaScript functions. It needs something it can store and step through: a <b>flat list of operations</b>.</p>
            <p>Write the tree inside out, values before the operation that uses them:</p>
            <pre>(mul (sine 3) (sine 440))

num 3      push 3
sine 1     take 1 value, push a sine sample
num 440    push 440
sine 1     take 1 value, push a sine sample
mul 2      take 2 values, push their product</pre>
            <p>That's a <b>stack machine</b>, like the one you built in <a href="#/learn/tongue/stack">tongue</a> and like Forth:
            <code>3 sine 440 sine mul</code>. Each op takes its values off the top of the stack and puts its answer back.
            Every sample, the whole list runs once, and the one number left on the stack is the sample.</p>`,
          lab: { demo: '(mul (sine 3) (sine 440))', tree: (f, d) => K.read(d), program: (f, t) => K.compile(t), trace: true, sound: (f, made, s, c) => K.renderProgram(K.run, made.program, s, c) },
        },
        {
          say: `<p><code>compile</code> walks the tree once and writes the list. Each op is a little array: the word and how
            many values it takes, <code>['mul', 2]</code>; a number is <code>['num', 440]</code>.</p>
            <p>Inside compile sits a second function, <code>emit</code>, that does the walking: it can see
            <code>program</code> because it's written inside compile. For a list: emit every value first (recursion, once more),
            then push the op.</p>`,
          task: `Finish <code>emit</code> for lists: emit the values, then push <code>[word, how many values]</code>.`,
          code: COMPILE_TOP + `    // your turn: a list. The values first, then the op.\n` + COMPILE_END,
          lab: { need: ['compile'], demo: '(mul (sine 3) (add (sine 440) (sine 660)))', tree: (f, d) => K.read(d), program: (f, t) => f.compile(t), trace: true,
            cases: [eq('(sine 220)', f => f.compile(K.read('(sine 220)')), [['num', 220], ['sine', 1]]),
              eq('(mul (sine 3) (sine 440))', f => f.compile(K.read('(mul (sine 3) (sine 440))')), [['num', 3], ['sine', 1], ['num', 440], ['sine', 1], ['mul', 2]]),
              eq('(add 1 2 3) takes 3', f => f.compile(K.read('(add 1 2 3)')), [['num', 1], ['num', 2], ['num', 3], ['add', 3]]),
              eq('(noise) takes none', f => f.compile(['noise']), [['noise', 0]])] },
          check: pass,
          hints: ['<code>let word = x[0], args = x.slice(1)</code>', '<code>for (let a of args) emit(a)</code>, then <code>program.push([word, args.length])</code>'],
          solution: COMPILE,
        },
        {
          say: `<p>Now the machine that runs the list: <code>run(program, state)</code> gives back one sample.</p>
            <ul><li><code>let [word, n] = program[i]</code> unpacks the op's two parts into two names at once</li>
            <li><code>stack.splice(stack.length - n, n)</code> cuts the top n values off the stack and gives them to you as a list</li>
            <li><code>OPS</code> (from the kit) holds what each op does: <code>OPS.sine(args, state, i)</code></li></ul>
            <p>And memory? The phase can't live in a closure any more. It lives in <code>state</code>, a list with one drawer
            for every op: op number i keeps its phase in <code>state[i]</code>. The same list is handed to run every sample, so
            the drawers keep their contents. (On the Shnth the drawers are fixed: the eight horns' heights live in RAM, and
            <code>hornb</code> is drawer 1.)</p>`,
          task: `Finish <code>run</code>: for an op, take its n values off the stack, and push what <code>OPS[word]</code> gives back.`,
          code: RUN_TOP + `      // your turn: its n values off the top, then push OPS[word](args, state, i)\n` + RUN_END,
          lab: { kit: ['OPS', 'compile'], need: ['run'], demo: '(mul (add 1 (sine 2)) (saw 110) 0.4)', tree: (f, d) => K.read(d), program: (f, t) => f.compile(t), trace: true,
            sound: (f, made, s, c) => K.renderProgram(f.run, made.program, s, c),
            cases: [ok('(sine 220), sample for sample', f => K.sameSound(K.renderProgram(f.run, K.compile(K.read('(sine 220)')), 0.1), K.render(K.build(K.read('(sine 220)')), 0.1)), v => v),
              ok('(mul (add 1 (sine 2)) (saw 110) 0.4)', f => K.sameSound(K.renderProgram(f.run, K.compile(K.read('(mul (add 1 (sine 2)) (saw 110) 0.4)')), 0.1), K.render(K.build(K.read('(mul (add 1 (sine 2)) (saw 110) 0.4)')), 0.1)), v => v),
              eq('(add 1 2 3) is 6', f => f.run(K.compile(K.read('(add 1 2 3)')), [0, 0, 0, 0]), 6)] },
          check: pass,
          hints: ['<code>let args = stack.splice(stack.length - n, n)</code>', '<code>stack.push(OPS[word](args, state, i))</code>'],
          solution: RUN_TOP + RUN_BODY + RUN_END,
        },
        {
          say: `<p>Now you can count. A flat program runs every op once per sample, so its <b>cost</b> is its length.
            The bench shows it: <i>n ops every sample</i>.</p>
            <p>Your SP-1 runs a 64 MHz Cortex-M4F at 48,000 samples a second: 64,000,000 ÷ 48,000 ≈ <b>1333 cycles for every
            sample</b>, for everything. A multiply costs the chip about one cycle; a <code>sinf</code> many more. Fewer ops is
            how a patch fits.</p>
            <p>The Shnth does it another way. It doesn't flatten: it walks the patch's bytes, inside out, once every time its
            SysTick timer goes off (<code>sorce/shmat/vectorSystick.s</code> writes the last sample to the DACs, then includes
            <code>sexpress.s</code>, which walks the soup). And <code>srate</code> is wonderful: its input is written straight into
            that timer's reload register, so a patch decides how often it itself runs.</p>`,
          quiz: { q: `A patch has ops that cost about 50 cycles each. About how many fit in the SP-1's 1333 cycles a sample?`,
            options: ['about 2', 'about 26', 'about 1333'], answer: 1,
            why: '1333 ÷ 50 ≈ 26, minus whatever the rest of the firmware needs. That\'s the budget a patch language for small hardware lives inside.' },
        },
      ],
      outro: `Tree → flat program → a stack, one sample at a time. That list is nearly what goes down the cable.`,
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'hands', title: 'the instrument\'s hands', minutes: 16, bench: 'lab',
      blurb: 'knobs as words: controls in the language, and mapping ranges',
      steps: [
        {
          say: `<p>An instrument has hands on it. The Shnth has four bars that flex, two antennae, and eight buttons; the
            Shtar has frets and knobs; your SP-1 has four faders. In Shlisp each is just a word, and its value flows through the
            patch every sample, like any oscillator's. From tokes.c, Shlisp's opcode table:</p>
            <pre>MEXPTOKE("corp","mul add","antennae",0x02,2)
MEXPTOKE("bar","mul add","barflex",0x04,4)
MEXPTOKE("minor","mul add","lower buttons",0x08,4)
MEXPTOKE("major","mul add","upper buttons",0x0C,4)</pre>
            <p>So <code>(horn 64 64 (bar))</code> is a horn whose loudness is the first bar. Here, minnow gets
            <code>(knob 1)</code> to <code>(knob 4)</code>: four knobs on the bench, each from 0 to 1. Press <b>▶ live</b> and
            move them while it plays.</p>`,
          lab: { lisp: true, demo: '; knob 1: pitch, knob 2: loudness\n(mul (knob 2) (sine (range 110 880 (knob 1))))', controls: true, seconds: 1 },
        },
        {
          say: `<p>A knob is a machine like any other. The bench keeps the knobs in <code>CONTROLS</code>, a list of four
            numbers: knob 1 is <code>CONTROLS[0]</code> (lists count from 0, people count from 1).</p>`,
          task: `Finish <code>knob</code>: tick <code>i</code> to find out which knob, and give back its value from <code>CONTROLS</code>.`,
          code: R`function knob(i) {
  return {
    tick() {
      return 0                           // your turn: which knob is i? give back its value
    }
  }
}

const UGENS = { sine, saw, mul, add, knob }
`,
          lab: { kit: ['sine', 'saw', 'mul', 'add'], need: ['UGENS'], demo: '(mul (knob 2) (saw (add 100 (mul 400 (knob 1)))))', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, f.UGENS), controls: true,
            cases: [eq('knob 1 at 0.25', f => withKnobs([0.25, 0, 0, 0], () => K.build(['knob', 1], f.UGENS).tick()), 0.25),
              eq('knob 3 at 0.8', f => withKnobs([0, 0, 0.8, 0], () => K.build(['knob', 3], f.UGENS).tick()), 0.8),
              ok('it moves the sound', f => [0, 1].map(k => withKnobs([k, 1, 0, 0], () => analyse(K.render(K.build(K.read('(saw (add 100 (mul 400 (knob 1))))'), f.UGENS), 0.5)).freq)), v => v[1] > v[0] * 3 || 'knob 1 should change the pitch')] },
          check: pass,
          hints: ['<code>let which = i.tick()</code>, then <code>return CONTROLS[which - 1]</code>'],
          solution: KNOB + `\nconst UGENS = { sine, saw, mul, add, knob }\n`,
        },
        {
          say: `<p>A knob goes from 0 to 1, but a pitch wants 110 to 880 Hz and a filter 200 to 5000. <code>(range lo hi
            x)</code> stretches x from 0..1 out to lo..hi:</p>
            <pre>lo + (hi - lo) * x       x = 0 → lo,  x = 1 → hi,  x = 0.5 → halfway</pre>`,
          task: `Write <code>range</code>.`,
          code: R`function range(lo, hi, x) {
  return {
    tick() {
      return 0                           // your turn
    }
  }
}

const UGENS = { sine, saw, mul, add, knob, range }
`,
          lab: { kit: ['sine', 'saw', 'mul', 'add', 'knob'], need: ['UGENS'], demo: '(mul (knob 2) (sine (range 110 880 (knob 1))))', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, f.UGENS), controls: true,
            cases: [eq('(range 110 880 0) is 110', f => K.build(K.read('(range 110 880 0)'), f.UGENS).tick(), 110),
              eq('(range 110 880 1) is 880', f => K.build(K.read('(range 110 880 1)'), f.UGENS).tick(), 880),
              eq('(range 110 880 0.5) is 495', f => K.build(K.read('(range 110 880 0.5)'), f.UGENS).tick(), 495),
              eq('backwards works too: (range 1 0 0.25)', f => K.build(K.read('(range 1 0 0.25)'), f.UGENS).tick(), 0.75)] },
          check: pass,
          hints: ['<code>let a = lo.tick(), b = hi.tick()</code>, then <code>return a + (b - a) * x.tick()</code>'],
          solution: RANGE + `\nconst UGENS = { sine, saw, mul, add, knob, range }\n`,
        },
        {
          say: `<p>Shlisp does ranges without a range word: every opcode ends with an optional <code>mul</code> and
            <code>add</code>. The Fish manual walks through it with the antenna: give <code>corp</code> a mul of 40 and an add
            of 80, so the filter's cutoff only moves over a gentle stretch. Numbers in a Shnth patch are bytes, and
            <code>tutor/mul.txt</code> says: "MUL by 128 and you get full volume, 1 is very quiet, and 0 is silent."</p>`,
          quiz: { q: `The antenna swings from its most negative to its most positive. With <code>mul 40</code> and <code>add 80</code>, where does the value go?`,
            options: ['from 40 to 120', 'from 0 to 80', 'from -40 to 40'], answer: 0,
            why: 'The Fish manual: "the 80 add plus 40 when the corp is at its maximum positive value is 120; the 80 add plus -40 when the corp is at its maximum negative value is 40." mul then add is a range: (range 40 120 x) for an x from 0 to 1.' },
        },
        {
          say: `<p>Make something to play. Knob 1 for pitch, knob 2 for loudness (so knob 2 at 0 is silence), anything else
            you like: a filter on knob 3, a wobble on knob 4. Then press <b>▶ live</b> and play it.</p>`,
          task: `Write a patch where knob 1 changes the pitch and knob 2 the loudness.`,
          lang: 'lisp',
          code: `; my instrument\n(sine 220)\n`,
          lab: { lisp: true, controls: true, seconds: 0.5,
            cases: [ok('knob 1 moves the pitch', f => [0, 1].map(k => heard(patchOf(f), [k, 1, 0.5, 0.5]).freq), v => (v[1] > v[0] * 1.4 || v[0] > v[1] * 1.4) || `knob 1 at 0 and at 1 both sound about ${Math.round(v[0])} Hz`),
              ok('knob 2 at 0 is silent', f => heard(patchOf(f), [0.5, 0, 0.5, 0.5]).rms, v => v < 0.005 || 'with knob 2 at 0 I still hear it: multiply by (knob 2)'),
              ok('knob 2 at 1 is loud', f => heard(patchOf(f), [0.5, 1, 0.5, 0.5]).rms, v => v > 0.1 || 'with knob 2 at 1 it\'s very quiet')] },
          check: pass,
          solution: `; my instrument: a saw and a sine an octave down, through a filter on knob 3\n(mul (knob 2)\n  (lp (add (saw (range 80 640 (knob 1)))\n           (sine (range 40 320 (knob 1))))\n      (range 300 4000 (knob 3))))\n`,
        },
      ],
      outro: `Now the patch has hands. Next: turning it into bytes for a cable.`,
    },

    // ---------------------------------------------------------------- 8
    {
      id: 'bytes', title: 'bytes for the device', minutes: 24, bench: 'lab',
      blurb: 'an opcode table, an assembler, a virtual machine; how Shlisp really does it',
      steps: [
        {
          say: `<p>A USB cable carries <b>bytes</b>: whole numbers from 0 to 255. Words have to become numbers first, so a
            device language has an <b>opcode table</b>. Here is part of Shlisp's, <code>sorce/shlisp/tokes.c</code>:</p>
            <pre>MEXPTOKE("horn","nume deno mul add","triangle waveform",0x10,8)
MEXPTOKE("saw","nume deno mul add","sawtooth waveform",0x18,8)
MEXPTOKE("smoke","mul add","random noise",0x40,8)
MEXPTOKE("left","liszt","send sound out the left",0xF0,1)</pre>
            <p>Each line: the word, its arguments, what it is, its opcode, and how many copies there are. <code>0x10</code> is
            hexadecimal (counting in sixteens, like colours in CSS: <code>#10</code> is 16). horn has 8 copies:
            <code>horn</code> is 0x10, <code>hornb</code> 0x11, up to <code>hornh</code> 0x17. So the opcode says both <i>what</i>
            and <i>which drawer</i>. Run <code>shlisp -h</code> and it prints this table.</p>
            <p>minnow's table is on the right with your program's bytes: a <b>num</b> op is followed by four bytes (the number
            as a 32-bit float, the way C keeps one), every other op by one byte saying how many values it takes, and
            <code>00</code> ends the program.</p>`,
          lab: { demo: '(mul (sine 3) (saw 220))', tree: (f, d) => K.read(d), program: (f, t) => K.compile(t), bytes: (f, p) => K.assemble(p) },
        },
        {
          say: `<p>The <b>assembler</b> turns the flat program into bytes. The kit gives you:</p>
            <ul><li><code>OPCODES</code>: <code>{ end: 0x00, num: 0x01, sine: 0x10, saw: 0x11, square: 0x12, tri: 0x13, noise: 0x14,
            lp: 0x15, mul: 0x20, add: 0x21, knob: 0x30, range: 0x31 }</code></li>
            <li><code>f32(n)</code>: the four bytes of a number, like <code>f32(1)</code> → <code>[0, 0, 128, 63]</code>
            (how a 32-bit float spells 1.0, smallest byte first)</li></ul>
            <p><code>bytes.push(a, b)</code> pushes two at once, and <code>...f32(n)</code> spreads the four bytes in.</p>`,
          task: `Finish <code>assemble</code>: for an op that isn't num, push its opcode and then n.`,
          code: ASM_TOP + `      // your turn: the opcode, then how many values it takes\n` + ASM_END,
          lab: { kit: ['OPCODES', 'f32', 'compile'], need: ['assemble'], demo: '(mul (sine 3) (saw 220))', tree: (f, d) => K.read(d), program: (f, t) => K.compile(t), bytes: (f, p) => f.assemble(p),
            cases: [eq('(sine 1)', f => f.assemble([['num', 1], ['sine', 1]]), [1, 0, 0, 128, 63, 0x10, 1, 0]),
              eq('(add 1 2 3)', f => f.assemble(K.compile(K.read('(add 1 2 3)'))), K.bytesOf('(add 1 2 3)')),
              eq('(mul (sine 3) (saw 220))', f => f.assemble(K.compile(K.read('(mul (sine 3) (saw 220))'))), K.bytesOf('(mul (sine 3) (saw 220))')),
              eq('it always ends with 0', f => f.assemble([]), [0])] },
          check: pass,
          hints: ['<code>bytes.push(OPCODES[word], n)</code>'],
          solution: ASM_TOP + ASM_BODY + ASM_END,
        },
        {
          say: `<p>The other end of the cable: a <b>virtual machine</b> that runs the bytes. It's your <code>run</code> again,
            but it reads bytes instead of arrays, with a finger on where it is: <code>pc</code>, the <i>program counter</i>
            (every chip has one).</p>
            <ul><li>a num: read the four bytes after it back into a number (<code>fromF32(bytes, pc + 1)</code>) and move on 5</li>
            <li>any other op: the next byte is n; do the op; move on 2</li></ul>
            <p><code>NAMES</code> turns an opcode back into its word (<code>NAMES[0x10]</code> is <code>'sine'</code>). Each op's
            drawer in <code>state</code> is now at its own address, <code>pc</code>.</p>`,
          task: `Finish the <code>else</code>: read n, take n values off the stack, push the op's answer, and move <code>pc</code> on by 2.`,
          code: VM_TOP + `      // your turn (until pc moves on, this loop goes round forever: the bench will stop it)\n` + VM_END,
          lab: { kit: ['OPCODES', 'NAMES', 'OPS', 'fromF32', 'compile', 'assemble'], need: ['vm'], demo: '(mul (add 1 (sine 2)) (saw 110) 0.4)', tree: (f, d) => K.read(d),
            program: (f, t) => K.compile(t), bytes: (f, p) => K.assemble(p), sound: (f, made, s, c) => K.renderBytes(f.vm, made.bytes, s, c),
            cases: [eq('the bytes of (add 1 2 3) give 6', f => f.vm(K.bytesOf('(add 1 2 3)'), new Array(40).fill(0)), 6),
              ok('(sine 220), sample for sample', f => K.sameSound(K.renderBytes(f.vm, K.bytesOf('(sine 220)'), 0.1), K.renderBytes(K.vm, K.bytesOf('(sine 220)'), 0.1)), v => v),
              ok('(mul (add 1 (sine 2)) (saw 110) 0.4)', f => K.sameSound(K.renderBytes(f.vm, K.bytesOf('(mul (add 1 (sine 2)) (saw 110) 0.4)'), 0.1), K.renderBytes(K.vm, K.bytesOf('(mul (add 1 (sine 2)) (saw 110) 0.4)'), 0.1)), v => v)] },
          check: pass,
          hints: ['<code>let n = bytes[pc + 1]</code> and <code>let args = stack.splice(stack.length - n, n)</code>', '<code>stack.push(OPS[NAMES[op]](args, state, pc))</code>, then <code>pc = pc + 2</code>'],
          solution: VM_TOP + VM_BODY + VM_END,
        },
        {
          say: `<p>Now what Shlisp really sends. Its <code>print()</code> in minilisp.c turns a fish into bytes as it goes:</p>
            <div class="lisp-side"><pre>case TFISH:
 insituate(0xFF);              // a fish starts
 gutsprinter("(",")",env,obj); // its words and numbers
 insituate(0);                 // it ends</pre><p class="lisp-src">minilisp.c, print()</p></div>
            <p>A word is written as its opcode, a number as one byte. So <code>{(left (horn 64 64 (bar)))}</code> becomes the bytes
            on the right: <code>FF F0</code> (a fish: left), <code>FF 10 40 40</code> (a fish: horn, 64, 64),
            <code>FF 04 00</code> (the fish (bar)), then <code>00 00</code> to close horn and left, and one more <code>00</code>
            to end the soup. In front go a header byte and the number of soups less one (with an address for each extra soup),
            and behind, sixteen zeros.</p>
            <p>Two things differ from minnow. Shlisp keeps the tree's <b>prefix</b> order (the op first, its values after) and
            lets the device walk it, where you flattened it into postfix for a stack. And its numbers are single bytes:
            <code>tutor/short.txt</code> says "A regular number is an 8-bit byte. But short is a 16-bit short!". Two byte values
            are taken: <code>FF</code> means "a fish starts" and <code>00</code> means "it ends", so print() writes a zero as
            <code>FF 00</code> and 255 as <code>FF F2 00</code> (the word negwon).</p>`,
          lab: { demo: '{(left (horn 64 64 (bar)))}', shlisp: [[K.read('(left (horn 64 64 (bar)))')]] },
        },
        {
          say: `<p>And then the cable. shlisp's <code>write_bytez</code> (in <code>situations.h</code>) collects the bytes eight
            at a time and sends each eight as a USB HID <i>feature report</i> (on a Mac through <code>IOHIDDeviceSetReport</code>,
            in <code>chub_mac.h</code>). In the instrument, <code>usb_lisprog.s</code> writes what arrives into the chip's flash
            memory at address 0x10000, so the patch stays after you unplug it.</p>
            <p>Then, every time the SysTick timer fires, <code>sexpress.s</code> walks the current soup. Blasser's own words in
            the comments: "@ALL ASSEMBLY, NO RULES!". This is the inner loop:</p>
            <div class="lisp-side"><pre>overlord:
 ldrb lispMEX, [lispCOD], 1   @ read a byte, step on
 cmp lispMEX, 0
 beq sexend                   @ 0: this soup is done
 cmp lispMEX, 0xFF
 it eq
 bleq sexpression             @ FF: an expression
 ...
 b overlord</pre><p class="lisp-src">sorce/shmat/sexpress.s (shortened)</p></div>
            <p><code>sexpression</code> reads the opcode and jumps straight to that opcode's machine code, which sits at
            <code>0x20000 + (opcode &amp; 0xFC) × 512</code>: looking up a word on the Shnth is a little arithmetic and a jump.
            The opcode's code then reads its own arguments, calling sexpression again for each <code>FF</code>: recursion, in
            assembly. Blasser calls swapping that block of opcode code "changing cuisine".</p>
            <p class="aside">If a patch ever freezes a Shnth, the README's cure is "orange light mode": unplug, battery off, hold
            the orange button (on a Shtar the top fret) while plugging back in, and upload a safe patch.</p>`,
          quiz: { q: `Why can't Shlisp send the number 0 as a plain <code>00</code> byte?`,
            options: ['zero isn\'t a real number', '<code>00</code> already means "this expression ends"', 'USB can\'t carry zeros'], answer: 1,
            why: 'Yes: a byte can only mean one thing to the walker, and 00 is the end. So zero gets written as an empty expression, FF 00. Every byte format has to decide which values are marks and which are data.' },
        },
      ],
      outro: `Tree → program → bytes → a machine that runs them. That's the road from your editor into an instrument.`,
    },

    // ---------------------------------------------------------------- 9
    {
      id: 'c', title: 'the machine in C', minutes: 22, bench: 'c', lang: 'c',
      blurb: 'the same virtual machine in C, compiled by clang, the way firmware would run it',
      steps: [
        {
          say: `<p>An instrument's chip doesn't run JavaScript. Its firmware is C (or assembly, on the Shnth). So the last
            piece is your virtual machine again, in C: the same loop, the same opcode table, the same stack.</p>
            <p>New C, briefly (the <b>iron</b> module goes slowly through all of it):</p>
            <ul><li><code>enum { END = 0x00, NUM = 0x01, … }</code> gives names to numbers, like your OPCODES</li>
            <li><code>float stack[64]; int sp = 0;</code> a stack is just an array and a count (<code>sp</code>, the stack pointer)</li>
            <li><code>switch (op) { case SINE: … break; }</code> picks the case matching op: C's version of looking up OPS</li>
            <li><code>memcpy(&amp;v, &amp;patch[pc + 1], 4)</code> copies four bytes into a float: your fromF32</li>
            <li><code>float *a = &amp;stack[sp];</code> a <i>pointer</i> to where this op's values start, so <code>a[0]</code> is the first</li></ul>
            <p>The bench compiles the patch on the right with your own kit, puts its bytes above your C as
            <code>patch[]</code>, and clang builds and runs it on this Mac. <code>float sound(long n)</code> is called once for
            every sample; it's what a firmware's audio loop would call.</p>`,
          lab: { demo: '(mul (saw 110) (add 1 (sine 2)) 0.5)' },
        },
        {
          say: `<p>Two cases are missing. Look at their neighbours: <code>SINE</code> shows how an oscillator reads its
            frequency (<code>a[0]</code>) and moves its phase (<code>*s</code>, the drawer this op owns); <code>ADD</code>
            shows how to walk all k values. When it's right, your C's sound lies exactly on the JavaScript one.</p>`,
          task: `Write <code>case SAW</code> and <code>case MUL</code>.`,
          code: C_STARTER1,
          lab: { demo: '(mul (saw 110) (add 1 (sine 2)) 0.5)', seconds: 1, test: code => (/case\s+SAW\s*:[^;]*=/.test(code) && /case\s+MUL\s*:[^;]*=/.test(code)) || 'fill in both cases' },
          check: pass,
          hints: ['SAW: <code>out = (float)(*s * 2 - 1);</code> then move the phase on, exactly like SINE does.', 'MUL: <code>out = 1; for (int i = 0; i &lt; k; i++) out *= a[i];</code>'],
          solution: K.C_VM,
        },
        {
          say: `<p>Noise on a chip isn't magic: it's arithmetic. A <b>linear congruential generator</b> multiplies a whole
            number by a big constant and adds another; the number wraps around at 2³² (a <code>uint32_t</code> does that
            on its own) and comes out looking random:</p>
            <pre>seed = seed * 1664525 + 1013904223      // the next seed
out  = seed / 2147483648.0 - 1          // 0 .. 2³² → -1 .. 1</pre>
            <p>Because it's arithmetic, the C and the JavaScript machines make exactly the same "random" numbers, and the
            bench can check you sample for sample. (The <code>u</code> after a number in C means unsigned.)</p>`,
          task: `Write <code>case NOISE</code>, using <code>seed[pc]</code> (its own drawer for whole numbers).`,
          code: C_STARTER2,
          lab: { demo: '(lp (noise) 1200)', seconds: 1, test: code => /case\s+NOISE\s*:[^;]*seed/.test(code) || 'use seed[pc]' },
          check: pass,
          hints: ['<code>seed[pc] = seed[pc] * 1664525u + 1013904223u;</code>', '<code>out = seed[pc] / 2147483648.0f - 1;</code>'],
          solution: K.C_VM,
        },
        {
          say: `<p>From here to a real instrument is the same road Shlisp takes:</p>
            <ol><li>the computer reads, evaluates, compiles and assembles the patch (all yours now)</li>
            <li>the bytes go down a cable (Shlisp: 8-byte HID reports)</li>
            <li>the firmware keeps them, and its audio interrupt runs the VM once per sample (sexpress.s on the Shnth; your
            <code>sound()</code> here)</li></ol>
            <p>For your SP-1 that would mean putting this VM into the firmware's audio callback and adding a serial command
            that receives bytes, next to Sleepcousonique's <code>SCQ TRY</code> (which sends a dream as text). That's real
            firmware work, for the <b>boards</b> and <b>iron</b> modules; nothing here touches a device. Be careful there:
            the SP-1's bootloader owns flash below 0x20000.</p>`,
          quiz: { q: `In the C machine, why does an op's memory live in <code>state[pc]</code>?`,
            options: ['pc is a random number', 'every op sits at its own address in the bytes, so its address can be its drawer number', 'C needs it to be called pc'], answer: 1,
            why: 'Right: two sines in one patch sit at different addresses, so each gets its own drawer, with nothing to keep track of. The Shnth does the same with its opcodes: hornb is drawer 1 of the horns.' },
        },
      ],
      outro: `The same machine in three forms: closures, a JavaScript VM, a C VM. Firmware is the last one, running forever.`,
    },

    // ---------------------------------------------------------------- 10
    {
      id: 'dialect', title: 'your own dialect', minutes: 20, bench: 'lab',
      blurb: 'name your words, write the reference card, keep it in the playground',
      steps: [
        {
          say: `<p>Half the charm of Fish is its names. Opcodes called <code>horn</code>, <code>smoke</code>,
            <code>dust</code>, <code>fog</code>, <code>haze</code>, <code>swamp</code>, <code>salsa</code>, <code>sauce</code>,
            <code>togo</code>, <code>wheel</code>, <code>leak</code>. The editor window is called Julia (after Julia Child), the
            palette of fish is the <i>calanque</i>, a patch is a bowl of bouillabaisse, a fish's arguments are its
            <i>guts</i>, a comment is a <i>bubble</i>, and the opcode code inside the instrument is the <i>cuisine</i>. The
            names make a world, and the world tells you how to play.</p>
            <p>Your Sleepcousonique made a different world (dreams, places, cords) and chose a different syntax on purpose.
            A dialect is a map from <i>your</i> words to the kit's, a card, and some patches. On the right, one dialect, about
            a rock pool.</p>`,
          lab: { card: true, example: EXAMPLE_DIALECT },
        },
        {
          say: `<p><code>DIALECT</code> has four parts:</p>
            <ul><li><code>name</code> and <code>world</code>: what it's called and what its world is</li>
            <li><code>words</code>: your word on the left, a kit word on the right (sine, saw, square, tri, noise, lp, mul, add,
            knob, range)</li>
            <li><code>card</code>: the reference card, a row per word</li>
            <li><code>patches</code>: Lisp, in your words</li></ul>
            <p>The bench translates each patch into kit words, builds it, and plays it from the card.</p>`,
          task: `Make the dialect yours: a new name and world, at least four words of your own, the card to match, and two patches that make sound.`,
          code: `let DIALECT = {\n  name: '',\n  world: '',\n  words: {\n    hum: 'sine',        // my word: the kit's word\n  },\n  card: [\n    ['hum', 'a sine'],\n  ],\n  patches: [\n    '(hum 220)',\n  ],\n}\n`,
          lab: { need: ['DIALECT'], card: true,
            cases: [ok('it has a name', f => f.DIALECT.name, v => (typeof v === 'string' && v.trim() !== '') || 'give it a name'),
              ok('at least four words of your own', f => dialectWords(f.DIALECT), v => v),
              ok('a card row for each word', f => (f.DIALECT.card || []).length >= Object.keys(f.DIALECT.words || {}).length && (f.DIALECT.card || []).length >= 4, v => v || 'one row on the card for every word'),
              ok('two patches that sound', f => dialectPatches(f.DIALECT), v => v)] },
          check: pass,
          solution: LARDER,
        },
        {
          say: `<p>A word can also be a <b>function</b> that writes a little tree: a <i>macro</i>, a word made of other words.
            It gets the word's arguments, still as trees, and gives back a new tree for them:</p>
            <pre>drone: f =&gt; ['add', ['saw', f], ['saw', ['mul', f, 1.01]]]</pre>
            <p>Now <code>(drone 110)</code> is two saws a hair apart, beating slowly. Shlisp's boats do this: a Lisp program
            on your computer writing the patch.</p>`,
          task: `Give your dialect at least one macro word (a function), and use it in a patch.`,
          code: DIALECT_CODE,
          lab: { need: ['DIALECT'], card: true,
            cases: [ok('a word that is a function', f => Object.values(f.DIALECT.words || {}).filter(v => typeof v === 'function').length, v => v >= 1 || 'one of the words should be a function, like drone: f => [...]'),
              ok('a patch uses it', f => (f.DIALECT.patches || []).some(p => Object.entries(f.DIALECT.words).some(([k, v]) => typeof v === 'function' && K.lists(K.read(K.stripComments(String(p)))).some(l => l[0] === k))), v => v || 'use your macro word in one of the patches'),
              ok('the patches still sound', f => dialectPatches(f.DIALECT), v => v)] },
          check: pass,
          hints: ['Inside words: <code>drone: f =&gt; [\'add\', [\'saw\', f], [\'saw\', [\'mul\', f, 1.01]]],</code>', 'and a patch: <code>\'(tide (drone 110) 0.4)\'</code>'],
          solution: DIALECT_CODE.replace("    silt: 'lp',\n", "    silt: 'lp',\n    shoal: f => ['add', ['saw', f], ['saw', ['mul', f, 1.01]]],     // a macro: two saws, a hair apart\n")
            .replace("    ['silt', 'a filter: things settle'],\n", "    ['silt', 'a filter: things settle'],\n    ['shoal', 'two saws swimming together'],\n")
            .replace("    '(tide (urchin 110) (kelp 0.5))',\n", "    '(tide (urchin 110) (kelp 0.5))',\n    '(silt (tide (shoal 55) 0.5) 900)',\n"),
        },
        {
          bench: null,
          say: `<p>Where minnow can go next:</p>
            <ul><li><b>more machines</b>: a filter with resonance, an envelope, Blasser's <code>dust</code> (random pulses) or
            <code>togo</code> (a sequencer); each is a function with a tick, an op in OPS, and a case in C</li>
            <li><b>copies, Shnth style</b>: let <code>(sine)</code> with no arguments read the current value of a named machine,
            so two parts of a patch can share one LFO</li>
            <li><b>presets</b>: a list of patches and a <code>jump</code> word to move between them, like soups</li>
            <li><b>a Fish of your own</b>: you know HTML and CSS; the bench's bowls are just nested divs. Make them draggable
            and you have a visual editor</li>
            <li><b>the real thing</b>: open <code>~/Documents/shbobo-main/examp</code> and read patches; they'll make sense now</li></ul>
            <p>The <b>playground</b> keeps your whole Lisp in one file in your Documents: the reader, the machines, build, a
            patch with live knobs. Bring your <code>DIALECT</code> there too and it draws the card.</p>`,
        },
      ],
      outro: `A Lisp of your own, from text to bytes to C, with your own words for it. Keep it growing in the playground.`,
    },
    ...DEEP_LESSONS,
  ],

  playground: { bench: 'lab', lang: 'lispjs', file: 'minnow.js', starter: PLAY_STARTER,
    about: `<p>Your sound Lisp, all in one file: the reader, the machines, <code>build</code>, and a <code>patch</code> at the
      bottom that the bench draws and plays (press <b>▶ live</b> and turn the knobs). Add a machine, put it in
      <code>UGENS</code>, use it in the patch. Or define a <code>DIALECT</code> and it draws your card instead.
      Save it below and it's a file in your Documents.</p>` },

  puzzles: [
    { id: 'lisp-comments', title: 'comments', bench: 'lab', lang: 'lispjs',
      say: '<p>Shlisp patches are full of comments: <code>;beach</code>, <code>;define horny</code>. Teach your tokenizer that <code>;</code> starts a comment that runs to the end of the line.</p>',
      task: 'Make <code>tokenize</code> skip everything from a <code>;</code> to the end of its line.',
      code: TOKENIZE,
      lab: { need: ['tokenize'], demo: ';beach\n(left (horn 64 64)) ; a drone\n; the end', tokens: (f, d) => f.tokenize(d),
        cases: [eq('(sine 220) ; a hum', f => f.tokenize('(sine 220) ; a hum'), ['(', 'sine', '220', ')']),
          eq('a whole comment line', f => f.tokenize(';beach\n(saw 110)'), ['(', 'saw', '110', ')']),
          eq('two lines, two comments', f => f.tokenize('(add 1 ; one\n 2) ; two'), ['(', 'add', '1', '2', ')']),
          eq('no comment, no change', f => f.tokenize('(mul 2 3)'), ['(', 'mul', '2', '3', ')'])] },
      check: pass,
      hints: ['Cut the text into lines with <code>text.split(\'\\n\')</code>; of each line keep <code>line.split(\';\')[0]</code>; join them back with <code>.join(\'\\n\')</code>.'],
      solution: R`function tokenize(text) {
  let kept = text.split('\n').map(line => line.split(';')[0]).join('\n')
  let spaced = kept.replaceAll('(', ' ( ').replaceAll(')', ' ) ')
  return spaced.split(/\s+/).filter(t => t !== '')
}
` },
    { id: 'lisp-noise', title: 'smoke', bench: 'lab', lang: 'lispjs',
      say: '<p>Shlisp\'s <code>smoke</code> is "random noise". Add a <code>noise</code> machine to minnow: every tick, a random number from -1 to 1. (<code>Math.random()</code> gives 0 to 1.)</p>',
      task: 'Write <code>noise</code> and put it in UGENS.',
      code: `function noise() {\n  return {\n    tick() {\n      return 0     // your turn\n    }\n  }\n}\n\nconst UGENS = { sine, saw, mul, add, lp, noise }\n`,
      lab: { kit: ['sine', 'saw', 'mul', 'add', 'lp'], need: ['UGENS'], demo: '(mul (lp (noise) 800) (add 1 (sine 0.5)))', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, f.UGENS), scopes: true,
        cases: [ok('it stays between -1 and 1', f => { const s = K.render(K.build(['noise'], f.UGENS), 0.2); return Math.max(...s.map(Math.abs)); }, v => (v <= 1 && v > 0.5) || 'every sample should be from -1 to 1 (and not all tiny)'),
          ok('it is loud enough', f => analyse(K.render(K.build(['noise'], f.UGENS), 0.5)).rms, v => v > 0.4 || 'spread it over the whole -1 to 1: Math.random() * 2 - 1'),
          ok('it never repeats itself', f => { const s = K.render(K.build(['noise'], f.UGENS), 0.2); return new Set(s).size; }, v => v > 9000 || 'each sample should be a new random number'),
          ok('it sits around 0', f => analyse(K.render(K.build(['noise'], f.UGENS), 1)).mean, v => Math.abs(v) < 0.05 || 'it leans to one side: centre it on 0')] },
      check: pass,
      solution: `function noise() {\n  return {\n    tick() {\n      return Math.random() * 2 - 1\n    }\n  }\n}\n\nconst UGENS = { sine, saw, mul, add, lp, noise }\n` },
    { id: 'lisp-fold', title: 'fewer ops', bench: 'lab', lang: 'lispjs',
      say: '<p><code>(sine (mul 110 2))</code> multiplies 110 by 2 every single sample, though the answer is always 220. A compiler can work that out once: <b>constant folding</b>. Before emitting, fold every <code>mul</code> or <code>add</code> whose values are all numbers into one number.</p>',
      task: 'Make <code>(mul (sine (mul 110 2)) (add 0.25 0.25))</code> compile to 4 ops or fewer, sounding the same.',
      code: COMPILE,
      lab: { need: ['compile'], demo: '(mul (sine (mul 110 2)) (add 0.25 0.25))', tree: (f, d) => K.read(d), program: (f, t) => f.compile(t), sound: (f, made, s, c) => K.renderProgram(K.run, made.program, s, c),
        cases: [eq('(mul 2 3) is one op', f => f.compile(K.read('(mul 2 3)')), [['num', 6]]),
          eq('(sine (mul 110 2)) is two', f => f.compile(K.read('(sine (mul 110 2))')), [['num', 220], ['sine', 1]]),
          ok('the whole patch: 4 ops or fewer', f => f.compile(K.read('(mul (sine (mul 110 2)) (add 0.25 0.25))')).length, v => v <= 4 || `${v} ops`),
          ok('it sounds the same', f => K.sameSound(K.renderProgram(K.run, f.compile(K.read('(mul (sine (mul 110 2)) (add 0.25 0.25))')), 0.1), K.render(K.build(K.read('(mul (sine 220) 0.5)')), 0.1)), v => v),
          eq('sounds are never folded', f => f.compile(K.read('(mul (sine 3) 2)')).length, 4)] },
      check: pass,
      hints: ['Write a <code>fold(x)</code> that gives back a new tree: fold the values first (<code>x.slice(1).map(fold)</code>), and if the word is mul or add and every value is a number, give back the one number.', 'Then <code>emit(fold(tree))</code>.'],
      solution: R`function compile(tree) {
  let program = []
  function fold(x) {
    if (typeof x === 'number') return x
    let word = x[0], args = x.slice(1).map(fold)
    if ((word === 'mul' || word === 'add') && args.every(a => typeof a === 'number')) {
      if (word === 'mul') return args.reduce((p, a) => p * a, 1)
      return args.reduce((s, a) => s + a, 0)
    }
    return [word, ...args]
  }
  function emit(x) {
    if (typeof x === 'number') {
      program.push(['num', x])
      return
    }
` + COMPILE_LIST + R`  }
  emit(fold(tree))
  return program
}
` },
    { id: 'lisp-tail', title: 'mul add', bench: 'lab', lang: 'lispjs',
      say: '<p>In Shlisp almost every word ends with an optional <i>mul</i> and <i>add</i>: <code>(horn 64 64 (bar))</code> is a horn times the bar. Give minnow\'s <code>sine</code> the same tail: <code>(sine 220 0.5)</code> is half as loud, <code>(sine 3 100 300)</code> swings from 200 to 400.</p>',
      task: 'Give <code>sine</code> an optional mul and add, after its frequency.',
      code: SINE,
      lab: { need: ['sine'], demo: '(sine (sine 3 100 300) 0.5)', tree: (f, d) => K.read(d), machine: (f, t) => K.build(t, { ...K.UGENS, sine: f.sine }), scopes: true,
        cases: [sounds('(sine 220) is unchanged', f => K.build(K.read('(sine 220)'), { ...K.UGENS, sine: f.sine }), kitSound('(sine 220)')),
          sounds('(sine 220 0.5)', f => K.build(K.read('(sine 220 0.5)'), { ...K.UGENS, sine: f.sine }), kitSound('(mul (sine 220) 0.5)')),
          sounds('(sine 3 100 300)', f => K.build(K.read('(sine 3 100 300)'), { ...K.UGENS, sine: f.sine }), kitSound('(add (mul (sine 3) 100) 300)')),
          sounds('a moving mul: (sine 440 (sine 2))', f => K.build(K.read('(sine 440 (sine 2))'), { ...K.UGENS, sine: f.sine }), kitSound('(mul (sine 440) (sine 2))'))] },
      check: pass,
      hints: ['<code>function sine(freq, m, a)</code>: when there\'s no mul, m is undefined.', 'After working out out: <code>if (m) out = out * m.tick()</code> and <code>if (a) out = out + a.tick()</code>.'],
      solution: R`function sine(freq, m, a) {
  let phase = 0
  return {
    tick() {
      let out = Math.sin(2 * Math.PI * phase)
      phase = (phase + freq.tick() / SR) % 1
      if (m) out = out * m.tick()
      if (a) out = out + a.tick()
      return out
    }
  }
}
` },
    { id: 'lisp-shlisp', title: 'speak shlisp', bench: 'lab', lang: 'lispjs',
      say: '<p>Encode a fish the way Shlisp\'s print() does: <code>FF</code>, then every word as its opcode and every number as one byte, then <code>00</code>. A zero must be written <code>FF 00</code> (00 alone would end the fish). <code>shlispCode(word)</code> gives a word\'s opcode from tokes.c (<code>shlispCode(\'horn\')</code> is 0x10, <code>\'hornb\'</code> 0x11).</p>',
      task: 'Finish <code>fishBytes</code> for lists.',
      code: `function fishBytes(x) {\n  if (typeof x === 'number') {\n    if (x === 0) return [0xFF, 0x00]     // 0 means "the end", so zero is written ()\n    return [x & 0xFF]                     // -95 & 0xFF is 161: the same eight bits\n  }\n  if (typeof x === 'string') return [shlispCode(x)]\n  // your turn: a list. FF, the bytes of everything in it, then 00\n}\n`,
      lab: { kit: ['shlispCode'], need: ['fishBytes'], demo: '(left (horn 64 64 (bar)))', tree: (f, d) => K.read(d), value: (f, d) => f.fishBytes(K.read(d)).map(b => (b ?? 0).toString(16).toUpperCase().padStart(2, '0')).join(' '),
        cases: [eq('(left (horn 64 64 (bar)))', f => f.fishBytes(K.read('(left (horn 64 64 (bar)))')), [0xFF, 0xF0, 0xFF, 0x10, 64, 64, 0xFF, 0x04, 0x00, 0x00, 0x00]),
          eq('(saw 0 64)', f => f.fishBytes(K.read('(saw 0 64)')), [0xFF, 0x18, 0xFF, 0x00, 64, 0x00]),
          eq('(right (hornb -95 12))', f => f.fishBytes(K.read('(right (hornb -95 12))')), [0xFF, 0xF1, 0xFF, 0x11, 0xA1, 12, 0x00, 0x00]),
          eq('(smoke)', f => f.fishBytes(['smoke']), [0xFF, 0x40, 0x00])] },
      check: pass,
      hints: ['<code>let bytes = [0xFF]</code>, then <code>for (let y of x) bytes.push(...fishBytes(y))</code>, then push 0x00 and return bytes.'],
      solution: `function fishBytes(x) {\n  if (typeof x === 'number') {\n    if (x === 0) return [0xFF, 0x00]     // 0 means "the end", so zero is written ()\n    return [x & 0xFF]                     // -95 & 0xFF is 161: the same eight bits\n  }\n  if (typeof x === 'string') return [shlispCode(x)]\n  let bytes = [0xFF]\n  for (let y of x) bytes.push(...fishBytes(y))\n  bytes.push(0x00)\n  return bytes\n}\n` },
    ...DEEP_PUZZLES,
  ],

  tests: [
    { name: 'the workshop loads code and runs its checks', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const step = { code: '', lab: { need: ['tokenize'], cases: [eq('a', f => f.tokenize('(a)'), ['(', 'a', ')']), eq('b', f => f.tokenize('b'), ['c'])] } };
      const r = await b.run(TOKENIZE, step);
      b.destroy();
      return r.ok && r.passed === 1 && r.total === 2 && typeof r.verdict === 'string' ? true : JSON.stringify({ v: r.verdict, p: r.passed });
    } },
    { name: 'mistakes point at the line', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const r = await b.run('let a = 1\nlet b = nope + 1', { code: '', lab: { cases: [] } });
      b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'a loop that never ends is stopped, not frozen', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const r = await b.run('function parse(t) { let n = 0\n while (true) n++ }', { code: '', lab: { need: ['parse'], cases: [eq('x', f => f.parse([]), 1)] } });
      b.destroy();
      return r.cases[0] && !r.cases[0].ok && /never ended/.test(r.cases[0].why) ? true : JSON.stringify(r.cases);
    } },
    { name: 'a Lisp word that calls itself forever is stopped', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const r = await b.run('(define f (lambda (n) (f n)))\n(f 1)', { code: '', lab: { lisp: true, cases: [] } });
      b.destroy();
      return !r.ok && r.line === 2 ? true : JSON.stringify({ ok: r.ok, e: r.error, l: r.line });
    } },
    { name: 'Lisp in the editor becomes sound', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const r = await b.run('; a hum\n(sine 220)', { code: '', lab: { lisp: true, cases: [] } });
      b.destroy();
      return r.ok && r.info && Math.abs(r.info.freq - 220) < 5 ? true : JSON.stringify({ e: r.error, f: r.info && r.info.freq });
    } },
    { name: 'the playground draws and plays its patch', run: async ww => {
      const el = document.createElement('div'); const b = lispBench(el, ww, {});
      const r = await b.run(PLAY_STARTER, { code: '' });
      b.destroy();
      return r.ok && Array.isArray(r.tree) && r.tree[0] === 'mul' && r.info && r.info.rms > 0.01 ? true : JSON.stringify({ v: r.verdict, t: r.tree, out: r.output });
    } },
  ],

  links: [['Fish on the web (Ciat-Lonbarde)', 'https://ciat-lonbarde.net/shbobo/cgi-bin/fish.html'], ['minilisp (nogc), which Shlisp grew from', 'https://github.com/rui314/minilisp/tree/nogc'],
    ['Make a Lisp (mal), step by step, with a JavaScript version', 'https://github.com/kanaka/mal'], ['Crafting Interpreters: a virtual machine', 'https://craftinginterpreters.com/a-virtual-machine.html'],
    ['Structure and Interpretation of Computer Programs', 'https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/6515/sicp.zip/index.html']],
};
export default TRACK;
