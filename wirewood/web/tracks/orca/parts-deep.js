// The deep chapter's engine, piece by piece. Each step of a deep lesson has a KIT (the code that is loaded
// before the learner's: what earlier steps built) and a small piece in the editor. The pieces here are
// plain text; kit(...) joins them. Nothing in this file touches the page: node imports it for the tests.
//
// The engine is Orca-compatible: with every piece in, it gives the same grid as engine.js (the reference),
// frame for frame, for all 26 letters and * # : ; = (tests/orca-deep.test.mjs fuzzes one against the other).

const R = String.raw;

// ------------------------------------------------------------------ the grid

export const SIZE = R`const W = 16
const H = 8

function index(x, y) {
  return y * W + x
}

function inside(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H
}
`;

// storage: the only code that knows how the cells are kept
export const CELLS = R`let cells = []
for (let i = 0; i < W * H; i++) cells.push('.')
`;
// chapter one's get: off the grid it answers with a dot
export const GET_DOT = R`function get(x, y) {
  if (!inside(x, y)) return '.'
  return cells[index(x, y)]
}
`;
// Orca's: off the grid there is nothing at all
export const GET = R`// off the grid there is nothing: not a dot, an empty string (Orca's glyphAt does the same)
function get(x, y) {
  if (!inside(x, y)) return ''
  return cells[index(x, y)]
}
`;
export const SET = R`// one glyph exactly, or nothing happens (Orca's write has the same guard)
function set(x, y, g) {
  if (inside(x, y) && g.length === 1) cells[index(x, y)] = g
}
`;
// text in and out, through get and set only (so the storage can change underneath)
export const TEXT = R`function load(text) {
  const lines = text.split('\n')
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = (lines[y] || '')[x]
      set(x, y, g === undefined || g === ' ' ? '.' : g)
    }
  }
}

function toText() {
  const rows = []
  for (let y = 0; y < H; y++) {
    let row = ''
    for (let x = 0; x < W; x++) row += get(x, y)
    rows.push(row)
  }
  return rows.join('\n')
}
`;

export const GLYPHS = R`const KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'

function valueOf(g) {
  const v = KEYS.indexOf(g.toLowerCase())
  return v < 0 ? 0 : v
}

function keyOf(n) {
  return KEYS[n % 36]
}

function isUpper(g) {
  return g !== g.toLowerCase()
}

function sleeping(g) {
  return g >= 'a' && g <= 'z'
}
`;

// ------------------------------------------------------------------ locks and the frame loop

export const LOCKS = R`let locks = []

function lock(x, y) {
  if (inside(x, y)) locks[index(x, y)] = true
}

function isLocked(x, y) {
  return locks[index(x, y)] === true
}

function clearLocks() {
  locks = []
}
`;

export const FRAME = R`let vars = {}          // V's variables: they live for one frame
let udp = []           // what ; sent this frame
let osc = []           // what = sent this frame

function bangedNear(x, y) {
  return get(x - 1, y) === '*' || get(x + 1, y) === '*' || get(x, y - 1) === '*' || get(x, y + 1) === '*'
}

// one frame, as in chapter one: a list of what is there, visit it in order, skip the locked, wake the banged
function frame(f) {
  clearLocks()
  vars = {}
  udp = []
  osc = []
  const todo = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (get(x, y) !== '.') todo.push({ x, y, g: get(x, y) })
    }
  }
  for (const { x, y, g } of todo) {
    if (isLocked(x, y)) continue
    if (g === '*') {
      set(x, y, '.')
      continue
    }
    if (!OPS[g.toUpperCase()]) continue
    if (sleeping(g) && !bangedNear(x, y)) continue
    runOp(x, y, g, f)
  }
}
`;

// ------------------------------------------------------------------ reading an inlet, running a row

export const LISTEN = R`// an inlet is [dx, dy, options]. options.or: the glyph to use when the cell is empty (or a bang).
function glyphIn(x, y, port) {
  const g = get(x + port[0], y + port[1])
  const opt = port[2] || {}
  if ((g === '.' || g === '*') && opt.or) return opt.or
  return g
}

// its number: never below options.min (or 0), never above options.max (or 36)
function valueIn(x, y, port) {
  const opt = port[2] || {}
  const v = valueOf(glyphIn(x, y, port))
  return Math.min(opt.max === undefined ? 36 : opt.max, Math.max(opt.min || 0, v))
}
`;

export const RUNOP = R`// the one function that runs any row of the table
function runOp(x, y, g, f) {
  const row = OPS[g.toUpperCase()]
  if (row.run) {                       // a row whose ports move does its own reading and locking
    row.run(x, y, f, g)
    return
  }
  const v = {}, raw = {}
  for (const name in row.ins) {
    raw[name] = glyphIn(x, y, row.ins[name])
    v[name] = valueIn(x, y, row.ins[name])
  }
  const result = row.fn(v, f, raw)
  for (const name in row.ins) lock(x + row.ins[name][0], y + row.ins[name][1])
  if (!row.out) return
  const ox = x + row.out[0], oy = y + row.out[1]
  lock(ox, oy)
  if (row.bang) set(ox, oy, result ? '*' : '.')
  else if (result !== undefined) set(ox, oy, row.cased && isUpper(get(x + 1, y)) ? result.toUpperCase() : result)
}
`;

// ------------------------------------------------------------------ the rows

export const ROW = {
  A: R`  A: { name: 'add', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(v.a + v.b) },`,
  B: R`  B: { name: 'subtract', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(Math.abs(v.b - v.a)) },`,
  C: R`  C: { name: 'clock', ins: { rate: [-1, 0, { min: 1 }], mod: [1, 0, { or: '8' }] }, out: [0, 1], cased: true,
    fn: (v, f) => keyOf(Math.floor(f / v.rate) % v.mod) },`,
  D: R`  D: { name: 'delay', ins: { rate: [-1, 0, { min: 1 }], mod: [1, 0, { or: '8' }] }, out: [0, 1], bang: true,
    fn: (v, f) => f % (v.rate * v.mod) === 0 || v.mod === 1 },`,
  E: R`  E: { name: 'east', run: (x, y, f, g) => move(x, y, 1, 0, g) },`,
  F: R`  F: { name: 'if', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], bang: true, fn: (v, f, raw) => raw.a === raw.b },`,
  G: R`  G: { name: 'generator', run(x, y) {
    const len = valueIn(x, y, [-1, 0, { min: 1 }]), dx = valueIn(x, y, [-3, 0]), dy = valueIn(x, y, [-2, 0]) + 1
    lock(x - 3, y)
    lock(x - 2, y)
    lock(x - 1, y)
    for (let k = 0; k < len; k++) {
      const val = get(x + 1 + k, y)
      lock(x + 1 + k, y)
      lock(x + dx + k, y + dy)
      set(x + dx + k, y + dy, val)
    }
  } },`,
  H: R`  H: { name: 'halt', ins: {}, out: [0, 1], fn: () => undefined },`,
  I: R`  I: { name: 'increment', ins: { step: [-1, 0, { or: '1' }], mod: [1, 0], val: [0, 1] }, out: [0, 1], cased: true,
    fn: v => keyOf((v.val + v.step) % (v.mod > 0 ? v.mod : 36)) },`,
  J: R`  J: { name: 'jumper', run(x, y, f, g) {
    const val = get(x, y - 1)
    if (val === g) return                // the J above me carries the value: I am part of its wire
    let i = 1
    while (get(x, y + i) === g) i++      // skip the Js below me
    lock(x, y - 1)
    lock(x, y + i)
    set(x, y + i, val)
  } },`,
  K: R`  K: { name: 'konkat', run(x, y) {
    const len = valueIn(x, y, [-1, 0, { min: 1 }])
    lock(x - 1, y)
    for (let k = 1; k <= len; k++) {
      const key = get(x + k, y)
      lock(x + k, y)
      if (key === '.') continue
      lock(x + k, y + 1)
      set(x + k, y + 1, vars[key] || '.')
    }
  } },`,
  L: R`  L: { name: 'lesser', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true,
    fn: (v, f, raw) => raw.a !== '.' && raw.b !== '.' ? keyOf(Math.min(v.a, v.b)) : '.' },`,
  M: R`  M: { name: 'multiply', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(v.a * v.b) },`,
  N: R`  N: { name: 'north', run: (x, y, f, g) => move(x, y, 0, -1, g) },`,
  O: R`  O: { name: 'read', run(x, y) {
    const dx = valueIn(x, y, [-2, 0]), dy = valueIn(x, y, [-1, 0])
    lock(x - 2, y)
    lock(x - 1, y)
    lock(x + 1 + dx, y + dy)
    lock(x, y + 1)
    set(x, y + 1, get(x + 1 + dx, y + dy))
  } },`,
  P: R`  P: { name: 'push', run(x, y) {
    const len = valueIn(x, y, [-1, 0, { min: 1 }]), key = valueIn(x, y, [-2, 0])
    lock(x - 2, y)
    lock(x - 1, y)
    lock(x + 1, y)
    for (let k = 0; k < len; k++) lock(x + k, y + 1)
    set(x + key % len, y + 1, get(x + 1, y))
  } },`,
  Q: R`  Q: { name: 'query', run(x, y) {
    const len = valueIn(x, y, [-1, 0, { min: 1 }]), dx = valueIn(x, y, [-3, 0]), dy = valueIn(x, y, [-2, 0])
    lock(x - 3, y)
    lock(x - 2, y)
    lock(x - 1, y)
    for (let k = 0; k < len; k++) {
      const val = get(x + 1 + dx + k, y + dy)
      lock(x + 1 + dx + k, y + dy)
      lock(x + 1 - len + k, y + 1)
      set(x + 1 - len + k, y + 1, val)
    }
  } },`,
  R: R`  R: { name: 'random', ins: { min: [-1, 0], max: [1, 0] }, out: [0, 1], cased: true,
    fn: v => keyOf(Math.floor(rnd() * ((v.max > 0 ? v.max : 36) - v.min) + v.min)) },`,
  S: R`  S: { name: 'south', run: (x, y, f, g) => move(x, y, 0, 1, g) },`,
  T: R`  T: { name: 'track', run(x, y) {
    const len = valueIn(x, y, [-1, 0, { min: 1 }]), key = valueIn(x, y, [-2, 0])
    lock(x - 2, y)
    lock(x - 1, y)
    for (let k = 1; k <= len; k++) lock(x + k, y)
    lock(x, y + 1)
    set(x, y + 1, get(x + 1 + key % len, y))
  } },`,
  U: R`  U: { name: 'uclid', ins: { step: [-1, 0, { or: '1' }], max: [1, 0, { min: 1, or: '8' }] }, out: [0, 1], bang: true,
    fn: (v, f) => (v.step * (f + v.max - 1)) % v.max + v.step >= v.max },`,
  V: R`  V: { name: 'variable', run(x, y) {
    const write = get(x - 1, y), read = get(x + 1, y)
    lock(x - 1, y)
    lock(x + 1, y)
    if (write !== '.') {
      vars[write] = read
      return
    }
    if (read === '.') return
    lock(x, y + 1)
    set(x, y + 1, vars[read] || '.')
  } },`,
  W: R`  W: { name: 'west', run: (x, y, f, g) => move(x, y, -1, 0, g) },`,
  X: R`  X: { name: 'write', run(x, y) {
    const dx = valueIn(x, y, [-2, 0]), dy = valueIn(x, y, [-1, 0]) + 1
    lock(x - 2, y)
    lock(x - 1, y)
    lock(x + 1, y)
    lock(x + dx, y + dy)
    set(x + dx, y + dy, get(x + 1, y))
  } },`,
  Y: R`  Y: { name: 'jymper', run(x, y, f, g) {
    const val = get(x - 1, y)
    if (val === g) return
    let i = 1
    while (get(x + i, y) === g) i++
    lock(x - 1, y)
    lock(x + i, y)
    set(x + i, y, val)
  } },`,
  Z: R`  Z: { name: 'lerp', ins: { rate: [-1, 0, { or: '1' }], target: [1, 0], val: [0, 1] }, out: [0, 1], cased: true,
    fn: v => {
      const d = v.val <= v.target - v.rate ? v.rate : v.val >= v.target + v.rate ? -v.rate : v.target - v.val
      return keyOf(v.val + d)
    } },`,
  '#': R`  '#': { name: 'comment', run(x, y) {
    for (let i = x + 1; i <= W; i++) {
      lock(i, y)
      if (get(i, y) === '#') break
    }
    lock(x, y)
  } },`,
  // chapter one's : (it plays through play(); the bytes lesson replaces it)
  ':': R`  ':': { name: 'midi', run(x, y) {
    for (let i = 1; i <= 5; i++) lock(x + i, y)
    if (!bangedNear(x, y)) return
    const ch = get(x + 1, y), oct = get(x + 2, y), note = get(x + 3, y)
    if (ch === '.' || oct === '.' || NOTES[note] === undefined) return
    play(valueOf(ch), 12 * valueOf(oct) + NOTES[note] + 24, valueIn(x, y, [5, 0, { or: '1' }]))
  } },`,
  ';': R`  ';': { name: 'udp', run(x, y) {
    let msg = ''
    for (let i = 1; i <= 36; i++) {
      const g = get(x + i, y)
      lock(x + i, y)
      if (g === '.') break
      msg += g
    }
    if (bangedNear(x, y)) udp.push(msg)
  } },`,
  '=': R`  '=': { name: 'osc', run(x, y) {
    let msg = ''
    for (let i = 2; i <= 36; i++) {
      const g = get(x + i, y)
      lock(x + i, y)
      if (g === '.') break
      msg += g
    }
    lock(x + 1, y)
    const path = get(x + 1, y)
    if (bangedNear(x, y) && path !== '' && path !== '.') osc.push({ path: '/' + path, msg })
  } },`,
};

// the : of the bytes lesson: every inlet with its limits, and the note goes to push()
export const MIDI_ROW = R`  ':': { name: 'midi', run(x, y) {
    for (let i = 1; i <= 5; i++) lock(x + i, y)
    if (!bangedNear(x, y)) return
    const ch = get(x + 1, y), oct = get(x + 2, y), letter = get(x + 3, y)
    if (ch === '.' || oct === '.' || letter === '.' || letter === '') return
    if (valueOf(ch) > 15) return
    const note = noteOf(letter, valueIn(x, y, [2, 0, { max: 8 }]))
    if (note === null) return
    push({ ch: valueOf(ch), note, vel: valueIn(x, y, [4, 0, { or: 'f', max: 16 }]), len: valueIn(x, y, [5, 0, { or: '1', max: 32 }]) })
  } },`;

export const MOVE = R`// the four walkers share this: step into an empty cell, or burst into a bang
function move(x, y, dx, dy, g) {
  if (!inside(x + dx, y + dy) || get(x + dx, y + dy) !== '.') {
    set(x, y, '*')
    return
  }
  set(x, y, '.')
  set(x + dx, y + dy, g)
  lock(x + dx, y + dy)
}

const NOTES = { C: 0, c: 1, D: 2, d: 3, E: 4, F: 5, f: 6, G: 7, g: 8, A: 9, a: 10, B: 11 }
`;

/** the table, with the rows named (in the order given) */
export function table(keys, { midi = ROW[':'] } = {}) {
  return 'const OPS = {\n' + keys.map(k => (k === ':' ? midi : ROW[k])).join('\n') + '\n}\n';
}

export const ALL = [...'ABCDEFGHIJKLMNOPQSTUVWXYZ', '#', ':', ';', '='];          // everything but R
export const ALL_R = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#', ':', ';', '='];

export const RANDOM = R`let state = 1

function seed(n) {
  state = n >>> 0 || 1        // an unsigned 32-bit number, and never 0 (0 would stay 0 for ever)
}

// xorshift32: three shifts, three XORs
function rnd() {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  state >>>= 0                // back to an unsigned number
  return state / 4294967296   // 0 up to, not including, 1
}
`;

export const RECORD = R`// a golden record: the patch as loaded, then the grid after every frame
function record(patch, n) {
  const frames = []
  load(patch)
  seed(1)
  frames.push(toText())
  for (let f = 0; f < n; f++) {
    frame(f)
    frames.push(toText())
  }
  return frames
}
`;

export const FIRSTDIFF = R`// where two records part: the first frame, and in it the first cell (reading order), that differ
function firstDiff(mine, golden) {
  for (let k = 0; k < golden.length; k++) {
    if (mine[k] === golden[k]) continue
    const a = (mine[k] || '').split('\n'), b = golden[k].split('\n')
    for (let y = 0; y < b.length; y++) {
      for (let x = 0; x < b[y].length; x++) {
        const got = (a[y] || '')[x]
        if (got !== b[y][x]) return { frame: k, x, y, got, want: b[y][x] }
      }
    }
  }
  return null
}
`;

export const FUZZ = R`const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + 'abcdefghijklmnopqrstuvwxyz' + '0123456789' + '*#:;='

// patch number k: always the same patch for the same k
function randomPatch(k) {
  seed(k + 1)
  const rows = []
  for (let y = 0; y < H; y++) {
    let row = ''
    for (let x = 0; x < W; x++) {
      row += rnd() < 0.75 ? '.' : ALPHABET[Math.floor(rnd() * ALPHABET.length)]
    }
    rows.push(row)
  }
  return rows.join('\n')
}
`;

const join = (...parts) => parts.map(p => p.replace(/\n*$/, '\n')).join('\n');

/** the storage and grid kit: get answers '.' off the grid (chapter one) or '' (Orca) */
export const grid = (edge = true) => join(SIZE, CELLS, edge ? GET : GET_DOT, SET, TEXT, GLYPHS);
export const GRID_NO_GET = join(SIZE, CELLS, SET, TEXT, GLYPHS);
export const BASE = edge => join(grid(edge), LOCKS, FRAME, MOVE);

// ------------------------------------------------------------------ lesson 10: the alphabet from a table

const pick = (keys, opts) => table(keys, opts);

export const A1_KIT = join(grid(false), LOCKS, FRAME);
export const A1_START = R`// one row per operator: where it reads (ins), where it writes (out), what it works out (fn)
const OPS = {
  A: { name: 'add', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(v.a + v.b) },
  // B: subtract. The difference, never negative: Math.abs(v.b - v.a)
  // M: multiply
}

// the one function that runs any row
function runOp(x, y, g, f) {
  const row = OPS[g.toUpperCase()]
  const v = {}
  for (const name in row.ins) {
    const [dx, dy] = row.ins[name]
    // read this inlet's number into v[name], then lock its cell
  }
  const result = row.fn(v, f)
  const ox = x + row.out[0], oy = y + row.out[1]
  lock(ox, oy)
  if (result === undefined) return     // no number to write: Orca writes nothing
  set(ox, oy, row.cased && isUpper(get(x + 1, y)) ? result.toUpperCase() : result)
}

load('3A4.8B3.3M4')
frame(0)
print(toText())
`;
export const A1_SOLVE = A1_START
  .replace("  // B: subtract. The difference, never negative: Math.abs(v.b - v.a)\n  // M: multiply\n",
    "  B: { name: 'subtract', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(Math.abs(v.b - v.a)) },\n  M: { name: 'multiply', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(v.a * v.b) },\n")
  .replace("    // read this inlet's number into v[name], then lock its cell\n", "    v[name] = valueOf(get(x + dx, y + dy))\n    lock(x + dx, y + dy)\n");

export const A2_KIT = join(grid(false), LOCKS, FRAME, RUNOP);
export const A2_START = R`// an inlet is [dx, dy, options].
// options.or: the glyph to use when the cell is empty (or holds a bang)
function glyphIn(x, y, port) {
  const g = get(x + port[0], y + port[1])
  const opt = port[2] || {}
  // empty or a bang, and the port has a stand-in? answer with the stand-in
  return g
}

// options.min and options.max: the number never goes below min (0 if there is none)
// or above max (36 if there is none)
function valueIn(x, y, port) {
  const opt = port[2] || {}
  const v = valueOf(glyphIn(x, y, port))
  return v
}

const OPS = {
  A: { name: 'add', ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true, fn: v => keyOf(v.a + v.b) },
  C: { name: 'clock', ins: { rate: [-1, 0, { min: 1 }], mod: [1, 0, { or: '8' }] }, out: [0, 1], cased: true,
    fn: (v, f) => keyOf(Math.floor(f / v.rate) % v.mod) },
  // D: delay. C's two inlets; bang: true instead of cased; fn answers true on the frames that bang
}

load('.C...D')
frame(3)
print(toText())
`;
export const A2_SOLVE = A2_START
  .replace("  // empty or a bang, and the port has a stand-in? answer with the stand-in\n", "  if ((g === '.' || g === '*') && opt.or) return opt.or\n")
  .replace("  const v = valueOf(glyphIn(x, y, port))\n  return v\n", "  const v = valueOf(glyphIn(x, y, port))\n  return Math.min(opt.max === undefined ? 36 : opt.max, Math.max(opt.min || 0, v))\n")
  .replace("  // D: delay. C's two inlets; bang: true instead of cased; fn answers true on the frames that bang\n",
    "  D: { name: 'delay', ins: { rate: [-1, 0, { min: 1 }], mod: [1, 0, { or: '8' }] }, out: [0, 1], bang: true,\n    fn: (v, f) => f % (v.rate * v.mod) === 0 || v.mod === 1 },\n");

export const A3_KIT = join(grid(false), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick([...'ABCDEFLMNSUW', '#', ':']));
export const A3_START = R`// H: halt. No inlets and nothing to write: all it does is lock the cell below.
OPS.H = { name: 'halt', ins: {}, out: [0, 1], fn: () => undefined }

// I: increment. Its outlet is also an inlet: val reads the cell below, and the answer goes back there.
OPS.I = { name: 'increment', ins: { step: [-1, 0, { or: '1' }], mod: [1, 0], val: [0, 1] }, out: [0, 1], cased: true,
  fn: v => undefined      // val + step, wrapped at mod (a mod of 0 means 36)
}

// Z: lerp. Moves the cell below towards target: rate at a time, and never past it.
OPS.Z = { name: 'lerp', ins: { rate: [-1, 0, { or: '1' }], target: [1, 0], val: [0, 1] }, out: [0, 1], cased: true,
  fn: v => undefined
}

load('1I4.2Z9\n.0...0')
for (let f = 0; f < 3; f++) frame(f)
print(toText())
`;
export const A3_SOLVE = A3_START
  .replace("  fn: v => undefined      // val + step, wrapped at mod (a mod of 0 means 36)\n", "  fn: v => keyOf((v.val + v.step) % (v.mod > 0 ? v.mod : 36))\n")
  .replace("  fn: v => undefined\n}", "  fn: v => {\n    if (v.val <= v.target - v.rate) return keyOf(v.val + v.rate)      // far below: a whole step up\n    if (v.val >= v.target + v.rate) return keyOf(v.val - v.rate)      // far above: a whole step down\n    return keyOf(v.target)                                            // nearer than one step: land on it\n  }\n}");

export const A4_KIT = join(grid(false), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick([...'ABCDEFHILMNSUWZ', '#', ':']));
export const A4_START = R`// V: variable. A name on its left: store the glyph on its right under that name.
// Nothing on its left: read the name on its right, and write what is stored below.
OPS.V = { name: 'variable', run(x, y) {
  const write = get(x - 1, y), read = get(x + 1, y)
  lock(x - 1, y)
  lock(x + 1, y)
  // 1. a name on the left: vars[write] = read, and that is all
  // 2. nothing to read: that is all
  // 3. otherwise: lock the cell below and write vars[read] there (a dot if nothing is stored)
} }

// K: konkat. Reads len variables at once: the names are on its right, each value lands below its name.
OPS.K = { name: 'konkat', run(x, y) {
  const len = valueIn(x, y, [-1, 0, { min: 1 }])
  lock(x - 1, y)
  for (let k = 1; k <= len; k++) {
    const key = get(x + k, y)
    lock(x + k, y)
    if (key === '.') continue
    lock(x + k, y + 1)
    set(x + k, y + 1, vars[key] || '.')
  }
} }

load('aV5\n.Va')
frame(0)
print(toText())
`;
export const A4_SOLVE = A4_START.replace(
  "  // 1. a name on the left: vars[write] = read, and that is all\n  // 2. nothing to read: that is all\n  // 3. otherwise: lock the cell below and write vars[read] there (a dot if nothing is stored)\n",
  "  if (write !== '.') {\n    vars[write] = read\n    return\n  }\n  if (read === '.') return\n  lock(x, y + 1)\n  set(x, y + 1, vars[read] || '.')\n");

export const A5_KIT = join(grid(false), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick([...'ABCDEFHIKLMNSUVWZ', '#', ':']));
export const A5_START = R`// T: track (the model). key and len on its left; the len cells on its right are the track;
// the one at position key % len is copied below.
OPS.T = { name: 'track', run(x, y) {
  const len = valueIn(x, y, [-1, 0, { min: 1 }]), key = valueIn(x, y, [-2, 0])
  lock(x - 2, y)
  lock(x - 1, y)
  for (let k = 1; k <= len; k++) lock(x + k, y)
  lock(x, y + 1)
  set(x, y + 1, get(x + 1 + key % len, y))
} }

// O: read. Two inlets on its left say how far east (dx) and south (dy) to look,
// counted from the cell on its right. What is there is copied below.
OPS.O = { name: 'read', run(x, y) {
  const dx = valueIn(x, y, [-2, 0]), dy = valueIn(x, y, [-1, 0])
  lock(x - 2, y)
  lock(x - 1, y)
  // the cell at (x + 1 + dx, y + dy): lock it, lock the cell below O, copy it there
} }

// X: write. The same two inlets; the glyph on its right is written at (x + dx, y + 1 + dy).
OPS.X = { name: 'write', run(x, y) {

} }

load('.20O..7.....11X5')
frame(0)
print(toText())
`;
export const A5_SOLVE = A5_START
  .replace("  // the cell at (x + 1 + dx, y + dy): lock it, lock the cell below O, copy it there\n", "  lock(x + 1 + dx, y + dy)\n  lock(x, y + 1)\n  set(x, y + 1, get(x + 1 + dx, y + dy))\n")
  .replace("OPS.X = { name: 'write', run(x, y) {\n\n} }", "OPS.X = { name: 'write', run(x, y) {\n  const dx = valueIn(x, y, [-2, 0]), dy = valueIn(x, y, [-1, 0]) + 1\n  lock(x - 2, y)\n  lock(x - 1, y)\n  lock(x + 1, y)\n  lock(x + dx, y + dy)\n  set(x + dx, y + dy, get(x + 1, y))\n} }");

export const A6_KIT = join(grid(false), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick([...'ABCDEFGHIKLMNOPQSTUVWXZ', '#', ':', ';', '=']));
export const A6_START = R`// J: jumper. Copies the cell above to the cell below; a column of Js works as one long wire.
OPS.J = { name: 'jumper', run(x, y, f, g) {
  const val = get(x, y - 1)
  if (val === g) return                // the J above me carries the value: I am part of its wire
  let i = 1
  while (get(x, y + i) === g) i++      // skip the Js below me
  lock(x, y - 1)
  lock(x, y + i)
  set(x, y + i, val)
} }

// Y: jymper. The same, sideways: from the cell on its left to the first cell on its right that isn't a Y.
OPS.Y = { name: 'jymper', run(x, y, f, g) {

} }

load('5YYY.')
frame(0)
print(toText())
`;
export const A6_SOLVE = A6_START.replace("OPS.Y = { name: 'jymper', run(x, y, f, g) {\n\n} }",
  "OPS.Y = { name: 'jymper', run(x, y, f, g) {\n  const val = get(x - 1, y)\n  if (val === g) return\n  let i = 1\n  while (get(x + i, y) === g) i++\n  lock(x - 1, y)\n  lock(x + i, y)\n  set(x + i, y, val)\n} }");

export const A7_KIT = join(grid(false), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick([...'ABCDEFGHIJKLMNOPQSUVWXYZ', '#', ':', ';', '=']));
export const A7_START = R`// T: track. key and len on its left; the len cells on its right are the track;
// the one at position key % len is copied below.
OPS.T = { name: 'track', run(x, y) {
  const len = valueIn(x, y, [-1, 0, { min: 1 }]), key = valueIn(x, y, [-2, 0])
  const pick = x + 1 + key % len
  lock(x - 2, y)
  lock(x - 1, y)
  lock(pick, y)
  lock(x, y + 1)
  set(x, y + 1, get(pick, y))
} }
`;
export const A7_SOLVE = A7_START.replace("  lock(pick, y)\n", "  for (let k = 1; k <= len; k++) lock(x + k, y)\n");

/** the whole engine: off-grid dots (lesson 10 and the start of 11) or Orca's edge */
export const ENGINE = (edge = true, keys = ALL) => join(grid(edge), LOCKS, FRAME, MOVE, LISTEN, RUNOP, pick(keys));

// ------------------------------------------------------------------ lesson 11: golden frames

export const G1_KIT = ENGINE(false, ALL);
export const G1_START = R`let state = 1

function seed(n) {
  state = n >>> 0 || 1        // an unsigned 32-bit number, and never 0 (0 would stay 0 for ever)
}

// xorshift32: three shifts, three XORs
function rnd() {
  state ^= state << 13
  // then the same with >>> 17, then with << 5

  state >>>= 0                // back to an unsigned number
  return state / 4294967296   // 0 up to, not including, 1
}

// R: random. A number from min up to (not including) max; a max of 0 means 36
OPS.R = { name: 'random', ins: { min: [-1, 0], max: [1, 0] }, out: [0, 1], cased: true,
  fn: v => keyOf(0)
}

seed(1)
print(rnd() * 4294967296, rnd() * 4294967296, rnd() * 4294967296)
`;
export const G1_SOLVE = G1_START
  .replace("  // then the same with >>> 17, then with << 5\n\n", "  state ^= state >>> 17\n  state ^= state << 5\n")
  .replace("  fn: v => keyOf(0)\n", "  fn: v => keyOf(Math.floor(rnd() * ((v.max > 0 ? v.max : 36) - v.min) + v.min))\n");

const ENGINE_R = edge => join(grid(edge), LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, pick(ALL_R));
export const G2_KIT = ENGINE_R(false);
export const G2_START = R`// a golden record: the patch as loaded, then the grid after every frame
function record(patch, n) {
  const frames = []
  // load the patch, start the random numbers at seed 1, keep toText()
  // then n times: run frame(f), keep toText()
  return frames
}

print(record('1R9\n....\n2C4', 3).join('\n\n'))
`;
export const G2_SOLVE = G2_START.replace("  // load the patch, start the random numbers at seed 1, keep toText()\n  // then n times: run frame(f), keep toText()\n",
  "  load(patch)\n  seed(1)\n  frames.push(toText())\n  for (let f = 0; f < n; f++) {\n    frame(f)\n    frames.push(toText())\n  }\n");

export const G3_KIT = join(ENGINE_R(false), RECORD);
export const G3_START = R`// where two records part: the first frame, and in it the first cell (reading order), that differ
function firstDiff(mine, golden) {
  for (let k = 0; k < golden.length; k++) {
    if (mine[k] === golden[k]) continue
    const a = (mine[k] || '').split('\n'), b = golden[k].split('\n')
    for (let y = 0; y < b.length; y++) {
      for (let x = 0; x < b[y].length; x++) {
        const got = (a[y] || '')[x]
        // the first cell where got is not b[y][x]: return { frame: k, x, y, got, want: b[y][x] }
      }
    }
  }
  return null
}

const golden = record('2C4', 4)
const mine = record('2C4', 4)
mine[3] = mine[3].replace('1', '7')
print(JSON.stringify(firstDiff(mine, golden)))
`;
export const G3_SOLVE = G3_START.replace("        // the first cell where got is not b[y][x]: return { frame: k, x, y, got, want: b[y][x] }\n",
  "        if (got !== b[y][x]) return { frame: k, x, y, got, want: b[y][x] }\n");

// the golden file of step 4: a patch and its record, made from the reference engine (the node test checks it still is)
export const GOLD_PATCH = '.3U8....2Z9.....\n........0.......\n.1I4....C4......\n.0..............\n.....2Z5........\n.....0..........';
export const GOLD_FRAMES = 7;
export const GOLD_RECORD = [
  '.3U8....2Z9.....\n........0.......\n.1I4....C4......\n.0..............\n.....2Z5........\n.....0..........\n................\n................',
  '.3U8....2Z9.....\n..*......2......\n.1I4....C4......\n.1......0.......\n.....2Z5........\n......2.........\n................\n................',
  '.3U8....2Z9.....\n.........4......\n.1I4....C4......\n.2......1.......\n.....2Z5........\n......4.........\n................\n................',
  '.3U8....2Z9.....\n.........6......\n.1I4....C4......\n.3......2.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n..*......8......\n.1I4....C4......\n.0......3.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n.........9......\n.1I4....C4......\n.1......0.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n.........9......\n.1I4....C4......\n.2......1.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n..*......9......\n.1I4....C4......\n.3......2.......\n.....2Z5........\n......5.........\n................\n................',
];
export const GOLD_KIT_TEXT = '// the golden file: this patch and its record, saved on a day the engine was known to be right\nconst PATCH = ' + JSON.stringify(GOLD_PATCH) + '\nconst GOLDEN = ' + JSON.stringify(GOLD_RECORD, null, 0).replace(/","/g, '",\n  "').replace('["', '[\n  "').replace('"]', '"\n]') + '\n';

export const G4_KIT = join(ENGINE_R(false), RECORD, FIRSTDIFF, GOLD_KIT_TEXT);
export const G4_START = R`// two rows somebody "tidied" last week
OPS.U = { name: 'uclid', ins: { step: [-1, 0, { or: '1' }], max: [1, 0, { min: 1, or: '8' }] }, out: [0, 1], bang: true,
  fn: (v, f) => (v.step * (f + v.max - 1)) % v.max + v.step >= v.max
}

OPS.Z = { name: 'lerp', ins: { rate: [-1, 0, { or: '1' }], target: [1, 0], val: [0, 1] }, out: [0, 1], cased: true,
  fn: v => keyOf(v.val < v.target ? v.val + v.rate : v.val - v.rate)
}

// PATCH and GOLDEN come from the golden file (it is in the kit)
const d = firstDiff(record(PATCH, GOLDEN.length - 1), GOLDEN)
print(d ? 'record ' + d.frame + ', cell (' + d.x + ',' + d.y + '): the engine made ' + d.got + ', the golden file says ' + d.want : 'all golden')
`;
export const G4_SOLVE = G4_START.replace("  fn: v => keyOf(v.val < v.target ? v.val + v.rate : v.val - v.rate)\n",
  "  fn: v => {\n    if (v.val <= v.target - v.rate) return keyOf(v.val + v.rate)\n    if (v.val >= v.target + v.rate) return keyOf(v.val - v.rate)\n    return keyOf(v.target)\n  }\n");

export const G5_KIT = join(ENGINE_R(false), RECORD, FIRSTDIFF);
export const G5_START = R`const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' + 'abcdefghijklmnopqrstuvwxyz' + '0123456789' + '*#:;='

// patch number k: always the same patch for the same k
function randomPatch(k) {
  seed(k + 1)
  const rows = []
  for (let y = 0; y < H; y++) {
    let row = ''
    for (let x = 0; x < W; x++) {
      // three cells in four stay empty ('.'); the fourth gets a glyph picked from ALPHABET with rnd()
      row += '.'
    }
    rows.push(row)
  }
  return rows.join('\n')
}

print(randomPatch(0))
`;
export const G5_SOLVE = G5_START.replace("      // three cells in four stay empty ('.'); the fourth gets a glyph picked from ALPHABET with rnd()\n      row += '.'\n",
  "      row += rnd() < 0.75 ? '.' : ALPHABET[Math.floor(rnd() * ALPHABET.length)]\n");

export const G6_KIT = join(GRID_NO_GET, LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, pick(ALL_R), RECORD, FIRSTDIFF, FUZZ);
export const G6_START = R`// chapter one's get: "outside the grid it answers with a dot, as if the grid went on for ever, empty"
function get(x, y) {
  if (!inside(x, y)) return '.'
  return cells[index(x, y)]
}
`;
export const G6_SOLVE = G6_START.replace("  if (!inside(x, y)) return '.'\n", "  if (!inside(x, y)) return ''      // off the grid there is nothing, not even a dot\n")
  .replace('// chapter one\'s get: "outside the grid it answers with a dot, as if the grid went on for ever, empty"\n', "// Orca's glyphAt: off the grid it answers with an empty string\n");

/** the finished engine of lessons 10 and 11 */
export const FULL = join(ENGINE_R(true), RECORD, FIRSTDIFF);

// ------------------------------------------------------------------ lesson 12: bytes

const ENGINE_MIDI = join(grid(true), LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, table(ALL_R, { midi: MIDI_ROW }));
export const HEX = R`// bytes as text, the way a MIDI monitor shows them: [144, 60, 119] -> '90 3c 77'
function hex(bytes) {
  return bytes.map(b => (b < 16 ? '0' : '') + b.toString(16)).join(' ')
}
`;

export const NOTEOF = R`const WHITE = [0, 2, 4, 5, 7, 9, 11]        // C D E F G A B, in semitones above C

function noteOf(letter, octave) {
  const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(letter.toUpperCase())
  if (n < 0) return null                              // not a letter: no note
  let semis = WHITE[(n + 5) % 7]                      // counted from C, A is white key number 5
  let oct = octave + (n < 2 ? 0 : Math.floor((n - 2) / 7))
  if (letter !== letter.toUpperCase()) semis = semis + 1
  if (semis === 12) {
    semis = 0
    oct = oct + 1
  }
  oct = Math.min(8, oct)
  return Math.min(127, 12 * oct + semis + 24)
}
`;
export const B1_KIT = join(ENGINE_MIDI, HEX);
export const B1_START = R`const WHITE = [0, 2, 4, 5, 7, 9, 11]        // C D E F G A B, in semitones above C

// Orca's note letters: A to G are the notes; H, I, J ... carry on up the white keys
// (H is A again, I is B, J is the next C, and so on to Z). A lowercase letter is one semitone above its capital.
function noteOf(letter, octave) {
  const n = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(letter.toUpperCase())
  if (n < 0) return null                              // not a letter: no note
  let semis = WHITE[(n + 5) % 7]                      // counted from C, A is white key number 5
  let oct = octave + (n < 2 ? 0 : Math.floor((n - 2) / 7))
  // a lowercase letter: one semitone up. If that makes 12, it is the C of the next octave
  // the octave stops at 8. The note number is 12 * oct + semis + 24, and never above 127
  return 0
}

print(noteOf('C', 3), noteOf('c', 3), noteOf('H', 3), noteOf('b', 3))
`;
export const B1_SOLVE = B1_START.replace("  // a lowercase letter: one semitone up. If that makes 12, it is the C of the next octave\n  // the octave stops at 8. The note number is 12 * oct + semis + 24, and never above 127\n  return 0\n",
  "  if (letter !== letter.toUpperCase()) semis = semis + 1\n  if (semis === 12) {\n    semis = 0\n    oct = oct + 1\n  }\n  oct = Math.min(8, oct)\n  return Math.min(127, 12 * oct + semis + 24)\n");

export const B2_KIT = join(ENGINE_MIDI, HEX, NOTEOF);
export const B2_START = R`// a MIDI message is three bytes: what it is and on which channel, which note, how hard.
// 0x90 is "note on" (0x means hexadecimal: 9 sixteens, 144); the channel, 0 to 15, is added to it.
// Orca's velocity runs from 0 to 16 (g); MIDI's from 0 to 127.
function noteOn(ch, note, vel) {
  return [0, 0, 0]
}

// 0x80 is "note off". Its third byte (how fast the key was let go) can be 0.
function noteOff(ch, note) {
  return [0, 0, 0]
}

print(hex(noteOn(0, 60, 15)), '/', hex(noteOff(0, 60)))
`;
export const BYTES = R`function noteOn(ch, note, vel) {
  return [0x90 + ch, note, Math.floor(vel / 16 * 127)]
}

function noteOff(ch, note) {
  return [0x80 + ch, note, 0]
}
`;
export const B2_SOLVE = B2_START.replace("function noteOn(ch, note, vel) {\n  return [0, 0, 0]\n}", "function noteOn(ch, note, vel) {\n  return [0x90 + ch, note, Math.floor(vel / 16 * 127)]\n}")
  .replace("function noteOff(ch, note) {\n  return [0, 0, 0]\n}", "function noteOff(ch, note) {\n  return [0x80 + ch, note, 0]\n}");

export const WIRE = R`let held = []       // the notes that are sounding, or about to
let wire = []       // every byte that has gone out, in order

function send(bytes) {
  for (const b of bytes) wire.push(b)
}
`;
const PUSH_PLAIN = R`// : calls this when it is banged
function push(n) {
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
`;
const TICK_START = R`// once a frame, after the grid has run
function tick() {
  const still = []
  for (const n of held) {
    // not on yet? send its note on, and remember that it is on
    // no frames left (len below 1)? send its note off, and don't keep it
    // otherwise: one frame fewer, and keep it (still.push(n))
  }
  held = still
}
`;
export const TICK = R`// once a frame, after the grid has run
function tick() {
  const still = []
  for (const n of held) {
    if (!n.on) {
      send(noteOn(n.ch, n.note, n.vel))
      n.on = true
    }
    if (n.len < 1) send(noteOff(n.ch, n.note))
    else {
      n.len = n.len - 1
      still.push(n)
    }
  }
  held = still
}
`;
export const B3_KIT = join(ENGINE_MIDI, HEX, NOTEOF, BYTES);
const B3_DEMO = R`
load('D4....\n.:03C1')
for (let f = 0; f < 6; f++) {
  const before = wire.length
  frame(f)
  tick()
  print('frame ' + f + ': ' + hex(wire.slice(before)))
}
`;
export const B3_START = WIRE + '\n' + PUSH_PLAIN + '\n' + TICK_START + B3_DEMO;
export const B3_SOLVE = WIRE + '\n' + PUSH_PLAIN + '\n' + TICK + B3_DEMO;

export const B4_KIT = join(ENGINE_MIDI, HEX, NOTEOF, BYTES, WIRE, TICK);
const B4_DEMO = R`
load('D2.....\n.:03C4.')
for (let f = 0; f < 8; f++) {
  const before = wire.length
  frame(f)
  tick()
  print('frame ' + f + ': ' + hex(wire.slice(before)))
}
`;
export const B4_START = R`// : calls this when it is banged
function push(n) {
  // the same note on the same channel is already held?
  //   if it is on, send its note off first; either way take it out of held
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
` + B4_DEMO;
export const PUSH_RETRIG = R`// : calls this when it is banged
function push(n) {
  const old = held.find(h => h.ch === n.ch && h.note === n.note)
  if (old) {
    if (old.on) send(noteOff(old.ch, old.note))
    held = held.filter(h => h !== old)
  }
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
`;
export const B4_SOLVE = PUSH_RETRIG + B4_DEMO;

export const B5_KIT = join(ENGINE_MIDI, HEX, NOTEOF, BYTES, WIRE, TICK, PUSH_RETRIG);
const B5_DEMO = R`
load('D8.....\n.:03Cg.')
for (let f = 0; f < 3; f++) {
  frame(f)
  tick()
}
silence()
print(hex(wire))
print(held.length + ' notes still held')
`;
export const B5_START = R`// stop was pressed (or a new patch was loaded): everything must go quiet
function silence() {
  held = []
}
` + B5_DEMO;
export const SILENCE = R`// stop was pressed (or a new patch was loaded): everything must go quiet
function silence() {
  for (const n of held) {
    if (n.on) send(noteOff(n.ch, n.note))
  }
  held = []
}
`;
export const B5_SOLVE = SILENCE + B5_DEMO;

export const B6_KIT = join(ENGINE_MIDI, HEX, NOTEOF, BYTES, WIRE, TICK, SILENCE);
const B6_DEMO = R`
for (const note of [60, 64, 67, 71, 74]) {
  push({ ch: 0, note, vel: 15, len: note === 64 ? 2 : 9 })
  tick()
}
print(hex(wire))
print(held.map(h => h.note).join(' ') + ' are held')
`;
export const B6_START = R`const VOICES = 4          // a small pool makes the stealing easy to see

function push(n) {
  const old = held.find(h => h.ch === n.ch && h.note === n.note)
  if (old) {
    if (old.on) send(noteOff(old.ch, old.note))
    held = held.filter(h => h !== old)
  }
  if (held.length >= VOICES) {
    // steal: find the held note with the fewest frames left (the first one, if several tie),
    // send its note off if it is on, and take it out of held
  }
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
` + B6_DEMO;
export const PUSH_VOICES = R`const VOICES = 4          // a small pool makes the stealing easy to see

function push(n) {
  const old = held.find(h => h.ch === n.ch && h.note === n.note)
  if (old) {
    if (old.on) send(noteOff(old.ch, old.note))
    held = held.filter(h => h !== old)
  }
  if (held.length >= VOICES) {
    let victim = held[0]
    for (const h of held) {
      if (h.len < victim.len) victim = h
    }
    if (victim.on) send(noteOff(victim.ch, victim.note))
    held = held.filter(h => h !== victim)
  }
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
`;
export const B6_SOLVE = PUSH_VOICES + B6_DEMO;

export const B7_KIT = join(ENGINE_MIDI, HEX, NOTEOF, BYTES, WIRE, TICK, SILENCE, PUSH_VOICES);
export const B7_START = R`// ; sends its text as it stands: one byte a glyph (its character code).
// A UDP packet knows its own length, so nothing marks the end.
function udpBytes(msg) {
  const bytes = []
  for (const g of msg) bytes.push(g.charCodeAt(0))
  return bytes
}

// OSC text: the characters, then a 0, then more 0s until the length divides by 4
function oscString(s) {
  const bytes = udpBytes(s)
  bytes.push(0)
  // more 0s, until bytes.length % 4 is 0
  return bytes
}

// a whole number in 4 bytes, the biggest first
function int32(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
}

// = sends an OSC message: the address, then the type list (a comma and one i for every number), then the numbers
function oscMessage(path, values) {
  let bytes = oscString(path)
  // add oscString(',' + an i for every value), then int32(v) for every value
  return bytes
}

print(hex(udpBytes('04C')))
print(hex(oscMessage('/a', [11, 1])))
`;
export const B7_SOLVE = B7_START.replace("  // more 0s, until bytes.length % 4 is 0\n", "  while (bytes.length % 4 !== 0) bytes.push(0)\n")
  .replace("  // add oscString(',' + an i for every value), then int32(v) for every value\n", "  bytes = bytes.concat(oscString(',' + 'i'.repeat(values.length)))\n  for (const v of values) bytes = bytes.concat(int32(v))\n");

// ------------------------------------------------------------------ lesson 13: editing

const EDIT_GRID = grid(true);
export const SEL = R`// the cursor: a corner (x, y) and a reach (w, h). 0 and 0 is one cell; the reach may be negative.
// ins: insert mode (a later step)
let sel = { x: 0, y: 0, w: 0, h: 0, ins: false }
`;
export const PUT_PLAIN = R`// every edit goes through put (for now it only writes; soon it will remember)
function put(x, y, g) {
  set(x, y, g)
}
`;
export const E1_KIT = join(EDIT_GRID, SEL);
export const E1_START = R`// the rectangle the cursor covers: its smallest and largest column and row
function bounds() {
  return { x0: sel.x, y0: sel.y, x1: sel.x, y1: sel.y }
}

// shift + an arrow: stretch the reach by (dw, dh), never past the edges of the grid
function reach(dw, dh) {
  sel.w = Math.max(-sel.x, Math.min(W - 1 - sel.x, sel.w + dw))
  // and sel.h, the same way
}

sel.x = 5; sel.y = 4; sel.w = -2; sel.h = 1
print(JSON.stringify(bounds()))
`;
export const BOUNDS = R`function bounds() {
  return {
    x0: Math.min(sel.x, sel.x + sel.w), y0: Math.min(sel.y, sel.y + sel.h),
    x1: Math.max(sel.x, sel.x + sel.w), y1: Math.max(sel.y, sel.y + sel.h),
  }
}

function reach(dw, dh) {
  sel.w = Math.max(-sel.x, Math.min(W - 1 - sel.x, sel.w + dw))
  sel.h = Math.max(-sel.y, Math.min(H - 1 - sel.y, sel.h + dh))
}
`;
export const E1_SOLVE = R`// the rectangle the cursor covers: its smallest and largest column and row
function bounds() {
  return {
    x0: Math.min(sel.x, sel.x + sel.w), y0: Math.min(sel.y, sel.y + sel.h),
    x1: Math.max(sel.x, sel.x + sel.w), y1: Math.max(sel.y, sel.y + sel.h),
  }
}

// shift + an arrow: stretch the reach by (dw, dh), never past the edges of the grid
function reach(dw, dh) {
  sel.w = Math.max(-sel.x, Math.min(W - 1 - sel.x, sel.w + dw))
  sel.h = Math.max(-sel.y, Math.min(H - 1 - sel.y, sel.h + dh))
}

sel.x = 5; sel.y = 4; sel.w = -2; sel.h = 1
print(JSON.stringify(bounds()))
`;

export const E2_KIT = join(EDIT_GRID, SEL, BOUNDS, PUT_PLAIN);
const E2_DEMO = R`
load('.D4C4...\n..:.3C..')
sel.x = 1; sel.y = 0; sel.w = 4; sel.h = 1
const clip = copy()
erase()
sel.x = 8; sel.y = 3
paste(clip)
print(toText())
`;
export const E2_START = R`// the selection as text: one line a row
function copy() {
  const b = bounds()
  const rows = []
  for (let y = b.y0; y <= b.y1; y++) {
    let row = ''
    // add every glyph of this row of the selection
    rows.push(row)
  }
  return rows.join('\n')
}

// dots over the whole selection
function erase() {
  const b = bounds()

}

// write a block of text with its top-left corner on the selection's top-left corner
function paste(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      // put this glyph where it belongs (put ignores cells off the grid)
    }
  }
}
` + E2_DEMO;
export const COPY = R`function copy() {
  const b = bounds()
  const rows = []
  for (let y = b.y0; y <= b.y1; y++) {
    let row = ''
    for (let x = b.x0; x <= b.x1; x++) row += get(x, y)
    rows.push(row)
  }
  return rows.join('\n')
}
`;
const ERASE_BODY = R`function erase() {
  const b = bounds()
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) put(x, y, '.')
  }
}
`;
const PASTE_BODY = R`function paste(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      put(b.x0 + dx, b.y0 + dy, lines[dy][dx])
    }
  }
}
`;
export const E2_SOLVE = '// the selection as text: one line a row\n' + COPY + '\n// dots over the whole selection\n' + ERASE_BODY + '\n// write a block of text with its top-left corner on the selection\'s top-left corner\n' + PASTE_BODY + E2_DEMO;

export const E3_KIT = join(EDIT_GRID, SEL, BOUNDS, PUT_PLAIN, COPY, ERASE_BODY, PASTE_BODY);
const E3_DEMO = R`
load('.D4C4...\n..:.3C..')
sel.x = 1; sel.y = 0; sel.w = 4; sel.h = 1
drag(2, 3)
print(toText())
`;
export const E3_START = R`// alt + an arrow: carry the selected block (dx, dy) cells away.
// If any of it would leave the grid, nothing moves.
function drag(dx, dy) {
  const b = bounds()
  // 1. would it leave the grid? then return
  // 2. copy the block, erase it, move the cursor (sel.x, sel.y), paste the block
}
` + E3_DEMO;
const DRAG_BODY = R`function drag(dx, dy) {
  const b = bounds()
  if (!inside(b.x0 + dx, b.y0 + dy) || !inside(b.x1 + dx, b.y1 + dy)) return
  const block = copy()
  erase()
  sel.x = sel.x + dx
  sel.y = sel.y + dy
  paste(block)
}
`;
export const E3_SOLVE = '// alt + an arrow: carry the selected block (dx, dy) cells away.\n// If any of it would leave the grid, nothing moves.\n' + DRAG_BODY + E3_DEMO;

export const E4_KIT = join(EDIT_GRID, SEL, BOUNDS, COPY);
const E4_DEMO = R`
load('')
put(1, 0, 'D'); commit()
put(2, 0, '4'); commit()
undo()
print(toText().split('\n')[0], '   after one undo')
redo()
print(toText().split('\n')[0], '   after redo')
`;
const E4_HEAD = R`let pending = []        // the changes since the last commit: { i, was, now }
let done = []           // finished edits, oldest first: each one is a list of changes (a patch)
let undone = []         // edits that were undone, and can be redone

// every edit goes through put: it remembers what the cell was
function put(x, y, g) {
  if (!inside(x, y) || g.length !== 1 || get(x, y) === g) return
  pending.push({ i: index(x, y), was: get(x, y), now: g })
  set(x, y, g)
}

// an edit is finished: its changes become one patch
function commit() {
  if (pending.length === 0) return
  done.push(pending)
  pending = []
  undone = []           // a new edit forks history: what was undone is gone
}
`;
export const E4_START = E4_HEAD + R`
function undo() {
  const patch = done.pop()
  if (!patch) return
  // put every cell back to what it was (c.was), the LAST change first; then undone.push(patch)
  // (cells[c.i] is the cell: c.i is its slot)
}

function redo() {
  const patch = undone.pop()
  if (!patch) return
  // the mirror: every cell to c.now, the first change first; then done.push(patch)
}
` + E4_DEMO;
const UNDO_REDO = R`
function undo() {
  const patch = done.pop()
  if (!patch) return
  for (let k = patch.length - 1; k >= 0; k--) cells[patch[k].i] = patch[k].was
  undone.push(patch)
}

function redo() {
  const patch = undone.pop()
  if (!patch) return
  for (const c of patch) cells[c.i] = c.now
  done.push(patch)
}
`;
export const HISTORY = E4_HEAD + UNDO_REDO;
export const E4_SOLVE = HISTORY + E4_DEMO;

export const E5_KIT = join(EDIT_GRID, SEL, BOUNDS, COPY, HISTORY);
const E5_DEMO = R`
load('.D4C4...')
sel.x = 1; sel.y = 0; sel.w = 3; sel.h = 0
drag(0, 2)
undo()
print(toText())
`;
export const E5_START = R`function erase() {
  const b = bounds()
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) put(x, y, '.')
  }
  commit()
}

function paste(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      put(b.x0 + dx, b.y0 + dy, lines[dy][dx])
    }
  }
  commit()
}

function drag(dx, dy) {
  const b = bounds()
  if (!inside(b.x0 + dx, b.y0 + dy) || !inside(b.x1 + dx, b.y1 + dy)) return
  const block = copy()
  erase()
  sel.x = sel.x + dx
  sel.y = sel.y + dy
  paste(block)
}
` + E5_DEMO;
export const EDIT_OPS = R`// the cells only: no commit, so a bigger edit can use them as steps
function eraseCells() {
  const b = bounds()
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0; x <= b.x1; x++) put(x, y, '.')
  }
}

function pasteCells(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      put(b.x0 + dx, b.y0 + dy, lines[dy][dx])
    }
  }
}

function erase() {
  eraseCells()
  commit()
}
`;
const PASTE_COMMIT = R`
function paste(text) {
  pasteCells(text)
  commit()
}
`;
const DRAG_COMMIT = R`
function drag(dx, dy) {
  const b = bounds()
  if (!inside(b.x0 + dx, b.y0 + dy) || !inside(b.x1 + dx, b.y1 + dy)) return
  const block = copy()
  eraseCells()
  sel.x = sel.x + dx
  sel.y = sel.y + dy
  pasteCells(block)
  commit()                // one edit, one patch, one undo
}
`;
export const E5_SOLVE = EDIT_OPS + PASTE_COMMIT + DRAG_COMMIT + E5_DEMO;

export const E6_KIT = join(EDIT_GRID, SEL, BOUNDS, COPY, HISTORY, EDIT_OPS, DRAG_COMMIT);
const E6_DEMO = R`
load('')
sel.ins = true
for (const g of 'D4.C8') type(g)
print(toText().split('\n')[0], '   the cursor is at', sel.x)
`;
export const E6_START = R`// a key was typed. Always: write it at the cursor and commit.
// In insert mode (sel.ins) the cursor then steps one cell right, but never off the grid.
function type(g) {
  put(sel.x, sel.y, g)
  commit()
}

// backspace: erase the selection. In insert mode the cursor then steps one cell left.
function backspace() {
  erase()
}

// paste. In insert mode the block is laid OVER the grid: its dots leave what is underneath alone.
function paste(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      put(b.x0 + dx, b.y0 + dy, lines[dy][dx])
    }
  }
  commit()
}
` + E6_DEMO;
export const E6_SOLVE = R`// a key was typed. Always: write it at the cursor and commit.
// In insert mode (sel.ins) the cursor then steps one cell right, but never off the grid.
function type(g) {
  put(sel.x, sel.y, g)
  commit()
  if (sel.ins) sel.x = Math.min(W - 1, sel.x + 1)
}

// backspace: erase the selection. In insert mode the cursor then steps one cell left.
function backspace() {
  erase()
  if (sel.ins) sel.x = Math.max(0, sel.x - 1)
}

// paste. In insert mode the block is laid OVER the grid: its dots leave what is underneath alone.
function paste(text) {
  const b = bounds()
  const lines = text.split('\n')
  for (let dy = 0; dy < lines.length; dy++) {
    for (let dx = 0; dx < lines[dy].length; dx++) {
      if (sel.ins && lines[dy][dx] === '.') continue
      put(b.x0 + dx, b.y0 + dy, lines[dy][dx])
    }
  }
  commit()
}
` + E6_DEMO;

// ------------------------------------------------------------------ lesson 14: speed and memory

const ENGINE_FAST = join(grid(true), LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, pick(ALL_R));
export const PAINT = R`// the screen, kept as 128 spans: draw() only touches the cells dirty() lists
let spans = null
let painted = 0
let frames = 0

function draw(screen) {
  if (!spans || spans[0].parentNode !== screen.firstChild) {
    const pre = document.createElement('pre')
    pre.className = 'lab-grid'
    spans = []
    for (let i = 0; i < W * H; i++) {
      const s = document.createElement('span')
      spans.push(s)
      pre.append(s)
      if (i % W === W - 1) pre.append('\n')
    }
    const note = document.createElement('div')
    note.className = 'lab-f'
    screen.replaceChildren(pre, note)
    shown.length = 0
  }
  const list = dirty()
  for (const [i, g] of list) {
    spans[i].textContent = g
    spans[i].className = g === '*' ? 'b' : isUpper(g) || g === ':' ? 'o' : g === '.' ? 'e' : 'v'
  }
  painted += list.length
  frames += 1
  screen.lastChild.textContent = 'this frame: ' + list.length + ' cells repainted. So far ' + painted + ', where a full redraw would have made ' + frames * W * H
}
`;
export const S1_KIT = join(ENGINE_FAST, PAINT);
export const S1_START = R`let shown = []          // what the screen shows now, cell by cell (nothing yet)

// the cells whose glyph is not what the screen shows, as [slot, glyph] pairs.
// Afterwards shown is up to date, so asking again straight away gives an empty list.
function dirty() {
  const list = []
  for (let i = 0; i < W * H; i++) {
    // cells[i] is not shown[i]? add [i, cells[i]] to the list, and make shown[i] right
  }
  return list
}
`;
export const S1_SOLVE = S1_START.replace("    // cells[i] is not shown[i]? add [i, cells[i]] to the list, and make shown[i] right\n",
  "    if (cells[i] !== shown[i]) {\n      list.push([i, cells[i]])\n      shown[i] = cells[i]\n    }\n");

export const S2_KIT = join(SIZE, TEXT, GLYPHS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, pick(ALL_R));
export const S2_START = R`// one byte a cell: the glyph's character code ('.' is 46, 'D' is 68)
const grid = new Uint8Array(W * H)
grid.fill(46)

// one BIT a cell: 8 cells share a byte
const lockBits = new Uint8Array(W * H / 8)

function get(x, y) {
  if (!inside(x, y)) return ''
  return String.fromCharCode(grid[index(x, y)])
}

function set(x, y, g) {
  if (inside(x, y) && g.length === 1) grid[index(x, y)] = g.charCodeAt(0)
}

function lock(x, y) {
  if (!inside(x, y)) return
  const i = index(x, y)
  // the byte is number i >> 3 (i divided by 8, fraction dropped); the bit in it is i & 7 (what is left over).
  // 1 << n is a 1 moved n places left; |= switches that bit on and leaves the others
}

function isLocked(x, y) {
  const i = index(x, y)
  return false
}

function clearLocks() {
  // all bits off
}

load('.2C4...')
lock(3, 1)
print('cell (3,1) is slot ' + index(3, 1) + ': byte ' + (index(3, 1) >> 3) + ', bit ' + (index(3, 1) & 7))
print('lockBits: ' + Array.from(lockBits).join(' '))
print(grid.length + lockBits.length + ' bytes for the whole grid and its locks')
`;
export const S2_SOLVE = S2_START
  .replace("  // the byte is number i >> 3 (i divided by 8, fraction dropped); the bit in it is i & 7 (what is left over).\n  // 1 << n is a 1 moved n places left; |= switches that bit on and leaves the others\n", "  lockBits[i >> 3] |= 1 << (i & 7)\n")
  .replace("  const i = index(x, y)\n  return false\n", "  const i = index(x, y)\n  return (lockBits[i >> 3] & (1 << (i & 7))) !== 0\n")
  .replace("  // all bits off\n", "  lockBits.fill(0)\n");

// ------------------------------------------------------------------ the C core (lessons 14 and the puzzles)

export const C_PATCH = ['.2C4...D2.......', '........e.......', '.1A2....3A4.E...', '................', '..D3.....C......', '..e........E....', '................', '.....E..........'];
const C_HEAD = R`#include <stdio.h>
#include <string.h>
#include <stdint.h>

#define W 16
#define H 8
#define CELLS (W * H)

// the whole engine in one block of memory, its size decided before the program runs: no malloc anywhere
typedef struct {
  char grid[CELLS];
  char snap[CELLS];              // the grid as it was when the frame began
  uint8_t lock[CELLS / 8];       // one bit a cell
  uint32_t f;                    // the frame number
} core_t;

static core_t o;

static const char *KEYS = "0123456789abcdefghijklmnopqrstuvwxyz";

static int inb(int x, int y) { return x >= 0 && x < W && y >= 0 && y < H; }
static char G(int x, int y) { return inb(x, y) ? o.grid[y * W + x] : 0; }       // off the grid: 0, nothing
static void S(int x, int y, char g) { if (inb(x, y)) o.grid[y * W + x] = g; }
static int V(char g) {
  if (g >= '0' && g <= '9') return g - '0';
  if (g >= 'a' && g <= 'z') return g - 'a' + 10;
  if (g >= 'A' && g <= 'Z') return g - 'A' + 10;
  return 0;
}
static int upper(char g) { return g >= 'A' && g <= 'Z'; }
`;
const C_LOCK_START = R`
// lock a cell: switch on bit (i & 7) of byte (i >> 3)
static void L(int x, int y) {
  if (!inb(x, y)) return;
  int i = y * W + x;
  // your turn
}

static int locked(int i) {
  return 0;     // your turn: is that bit on?
}
`;
const C_LOCK = R`
// lock a cell: switch on bit (i & 7) of byte (i >> 3)
static void L(int x, int y) {
  if (!inb(x, y)) return;
  int i = y * W + x;
  o.lock[i >> 3] |= 1 << (i & 7);
}

static int locked(int i) {
  return (o.lock[i >> 3] >> (i & 7)) & 1;
}
`;
const C_OPS = R`
static int banged(int x, int y) {
  return G(x - 1, y) == '*' || G(x + 1, y) == '*' || G(x, y - 1) == '*' || G(x, y + 1) == '*';
}

// write a number below, as a capital if the right inlet is one
static void out(int x, int y, int n) {
  char k = KEYS[n % 36];
  L(x, y + 1);
  S(x, y + 1, upper(G(x + 1, y)) && k >= 'a' ? k - 32 : k);
}

static void run_op(char g, int x, int y) {
  char l = G(x - 1, y), r = G(x + 1, y);
  int rate = V(l) < 1 ? 1 : V(l);
  int mod = (r == '.' || r == '*') ? 8 : V(r);
  switch (g >= 'a' ? g - 32 : g) {
    case 'A':
      L(x - 1, y); L(x + 1, y);
      out(x, y, V(l) + V(r));
      break;
    case 'C':
      L(x - 1, y); L(x + 1, y);
      if (mod > 0) out(x, y, (o.f / rate) % mod); else L(x, y + 1);
      break;
    case 'D':
      L(x - 1, y); L(x + 1, y); L(x, y + 1);
      S(x, y + 1, (mod > 0 && o.f % (rate * mod) == 0) || mod == 1 ? '*' : '.');
      break;
    case 'E':
      if (!inb(x + 1, y) || G(x + 1, y) != '.') { S(x, y, '*'); break; }
      S(x, y, '.'); S(x + 1, y, g); L(x + 1, y);
      break;
  }
}
`;
const C_FRAME = R`
void frame(void) {
  memset(o.lock, 0, sizeof o.lock);            // locks = []
  memcpy(o.snap, o.grid, CELLS);               // the list of what is there: a copy of the grid
  for (int i = 0; i < CELLS; i++) {
    char g = o.snap[i];
    int x = i % W, y = i / W;
    if (g == '.' || locked(i)) continue;
    if (g == '*') { S(x, y, '.'); continue; }
    if (g >= 'a' && g <= 'z' && !banged(x, y)) continue;
    run_op(g, x, y);
  }
  o.f++;
}
`;
const C_MAIN = (frames) => `
static const char *PATCH[H] = {
${C_PATCH.map(r => `  "${r}",`).join('\n')}
};

static void show(void) {
  for (int y = 0; y < H; y++) printf("%.16s\\n", o.grid + y * W);
  printf("\\n");
}

int main(void) {
  for (int y = 0; y < H; y++) memcpy(o.grid + y * W, PATCH[y], W);
  for (int k = 0; k < ${frames}; k++) {
    frame();
    show();
  }
  return 0;
}
`;
export const C_FRAMES = 6;
export const S4_START = C_HEAD + C_LOCK_START + C_OPS + C_FRAME + C_MAIN(C_FRAMES);
export const S4_SOLVE = C_HEAD + C_LOCK + C_OPS + C_FRAME + C_MAIN(C_FRAMES);

const C_FRAME_BUG = R`
static void clear(uint8_t *bits) {
  memset(bits, 0, sizeof(bits));
}

void frame(void) {
  clear(o.lock);                               // locks = []
  memcpy(o.snap, o.grid, CELLS);               // the list of what is there: a copy of the grid
  for (int i = 0; i < CELLS; i++) {
    char g = o.snap[i];
    int x = i % W, y = i / W;
    if (g == '.' || locked(i)) continue;
    if (g == '*') { S(x, y, '.'); continue; }
    if (g >= 'a' && g <= 'z' && !banged(x, y)) continue;
    run_op(g, x, y);
  }
  o.f++;
}
`;
export const S5_START = C_HEAD + C_LOCK + C_OPS + C_FRAME_BUG + C_MAIN(C_FRAMES);
export const S5_SOLVE = S5_START.replace("memset(bits, 0, sizeof(bits));", "memset(bits, 0, sizeof o.lock);      // the array's size, not the pointer's");

const C_STATS_HEAD = R`
#define F_CPU 60000000L          // the Teletype's chip: 60 million cycles a second
#define BPM 120

// how many bits of b are on. n & (n - 1) switches off the lowest bit that is on:
// count how many times that can be done before nothing is left (Kernighan's way)
static int popcount(uint8_t b) {
  int n = 0;
  // your turn
  return n;
}
`;
const C_STATS_MAIN_START = `
static const char *PATCH[H] = {
${C_PATCH.map(r => `  "${r}",`).join('\n')}
};

int main(void) {
  for (int y = 0; y < H; y++) memcpy(o.grid + y * W, PATCH[y], W);
  for (int k = 0; k < 4; k++) {
    int busy = 0, locks = 0;
    for (int i = 0; i < CELLS; i++) if (o.grid[i] != '.') busy++;
    frame();
    for (int i = 0; i < CELLS / 8; i++) locks += popcount(o.lock[i]);
    printf("frame %d: %d busy cells, %d locked\\n", k, busy, locks);
  }
  long ms = 0;              // your turn: milliseconds in one frame at BPM (four frames a beat)
  long cycles = 0;          // your turn: cycles the chip runs in that time (F_CPU is cycles a second)
  long big = 0;             // your turn: the bytes this core needs at 80 x 40: grid + snap + lock bits + 4 for f
  printf("core: %d bytes\\n", (int)sizeof o);
  printf("at 80 x 40: %ld bytes\\n", big);
  printf("a frame: %ld ms, %ld cycles\\n", ms, cycles);
  printf("a cell: %ld cycles here, %ld at 80 x 40\\n", cycles / CELLS, cycles / 3200);
  return 0;
}
`;
export const S6_START = C_HEAD + C_LOCK + C_OPS + C_FRAME + C_STATS_HEAD + C_STATS_MAIN_START;
export const S6_SOLVE = S6_START
  .replace("  int n = 0;\n  // your turn\n  return n;", "  int n = 0;\n  while (b) {\n    b &= b - 1;\n    n++;\n  }\n  return n;")
  .replace("long ms = 0;              // your turn: milliseconds in one frame at BPM (four frames a beat)", "long ms = 60000 / BPM / 4;")
  .replace("long cycles = 0;          // your turn: cycles the chip runs in that time (F_CPU is cycles a second)", "long cycles = F_CPU / 1000 * ms;")
  .replace("long big = 0;             // your turn: the bytes this core needs at 80 x 40: grid + snap + lock bits + 4 for f", "long big = 3200 + 3200 + 3200 / 8 + 4;");

// ------------------------------------------------------------------ lesson 15: onto hardware

export const H1_START = R`const GRID_W = 80, GRID_H = 40      // the whole grid
const VIEW_W = 21, VIEW_H = 7       // what fits on the screen

let view = { x: 0, y: 0 }           // the grid cell shown in the screen's top-left corner

// move the view as little as possible, so that the cursor is on the screen
function follow(cur) {
  if (cur.x < view.x) view.x = cur.x
  if (cur.x > view.x + VIEW_W - 1) view.x = cur.x - (VIEW_W - 1)
  // and the same for the rows
}

follow({ x: 30, y: 12 })
print('the view starts at', view.x, view.y)
`;
export const H1_SOLVE = H1_START.replace("  // and the same for the rows\n", "  if (cur.y < view.y) view.y = cur.y\n  if (cur.y > view.y + VIEW_H - 1) view.y = cur.y - (VIEW_H - 1)\n");

export const H2_START = R`// one row of pixels, each a grey level 0 (off) to 15 (full), becomes half as many bytes:
// of each pair, the LEFT pixel goes in the low 4 bits and the RIGHT pixel in the high 4 bits
function pack(px) {
  const bytes = []
  for (let i = 0; i < px.length; i += 2) {
    // (px[i] & 15) keeps 4 bits; << 4 moves a value 4 bits up; | joins the two halves
    bytes.push(0)
  }
  return bytes
}

print(pack([15, 0, 3, 10]).map(b => b.toString(16)).join(' '))
print('a full screen: ' + pack(new Array(128 * 64).fill(0)).length + ' bytes')
`;
export const H2_SOLVE = H2_START.replace("    bytes.push(0)\n", "    bytes.push((px[i] & 15) | ((px[i + 1] & 15) << 4))\n");

export const H3_START = R`// a USB keyboard report is 8 bytes: [modifiers, 0, key, key, key, key, key, key]
// modifiers: one bit a key. Left shift is bit 1 (0x02), right shift bit 5 (0x20)
// key codes (a US keyboard): a to z are 0x04 to 0x1d, 1 to 9 are 0x1e to 0x26, 0 is 0x27
function glyphOf(mod, code) {
  const shift = (mod & 0x22) !== 0
  if (code >= 0x04 && code <= 0x1d) {
    // the letter: 'abcdefghijklmnopqrstuvwxyz'[code - 0x04], a capital with shift
  }
  if (code >= 0x1e && code <= 0x27) return (shift ? '!@#$%^&*()' : '1234567890')[code - 0x1e]
  if (code === 0x33) return shift ? ':' : ';'
  if (code === 0x2e) return shift ? '+' : '='
  if (code === 0x37) return shift ? '>' : '.'
  return null
}

// the key codes that are in this report and were not in the one before: the keys that just went down
function pressed(before, now) {
  const list = []
  for (let k = 2; k < 8; k++) {
    // now[k] is a key (not 0) and before does not hold it (in places 2 to 7)? add it
  }
  return list
}

print(glyphOf(0x02, 0x07), glyphOf(0, 0x21), glyphOf(0x02, 0x25))
print(pressed([0, 0, 4, 0, 0, 0, 0, 0], [0, 0, 4, 7, 0, 0, 0, 0]))
`;
export const H3_SOLVE = H3_START
  .replace("    // the letter: 'abcdefghijklmnopqrstuvwxyz'[code - 0x04], a capital with shift\n", "    const letter = 'abcdefghijklmnopqrstuvwxyz'[code - 0x04]\n    return shift ? letter.toUpperCase() : letter\n")
  .replace("    // now[k] is a key (not 0) and before does not hold it (in places 2 to 7)? add it\n", "    if (now[k] !== 0 && !before.slice(2).includes(now[k])) list.push(now[k])\n");

export const H4_START = R`const ER301 = 0x31            // I2C addresses: every device on the bus has one
const DISTING_EX = 0x41

// a trigger pulse on an ER-301 port (Teletype's SC.TR.PULSE): command 0x05, then the port, counted from 0
function erPulse(port) {
  return { to: ER301, bytes: [0x05, port] }
}

// a pitch as Teletype counts volts: 16384 is 10 V, one volt an octave, so 120 semitones make 16384
function pitchValue(semitones) {
  return Math.round(semitones * 16384 / 120)
}

// a CV on an ER-301 port (SC.CV): command 0x10, the port, then the value in two bytes, the big one first
function erCV(port, value) {
  return { to: ER301, bytes: [0x10, port] }
}

// a MIDI message through the Disting EX: command 0x4F, then the MIDI bytes
function exMidi(midi) {
  return { to: DISTING_EX, bytes: [] }
}

// how long a message holds the bus, in milliseconds. On the wire: a start bit, the address byte,
// the message's bytes, a stop bit; every byte is 8 bits and 1 more for the answer "got it".
// The Teletype's bus runs at 100,000 bits a second
function wireMs(msg) {
  return 0
}

const note = erCV(0, pitchValue(12))
print(note.bytes.map(b => b.toString(16)).join(' '), ' takes', wireMs(note), 'ms')
`;
export const H4_SOLVE = H4_START
  .replace("  return { to: ER301, bytes: [0x10, port] }\n", "  return { to: ER301, bytes: [0x10, port, (value >> 8) & 255, value & 255] }\n")
  .replace("  return { to: DISTING_EX, bytes: [] }\n", "  return { to: DISTING_EX, bytes: [0x4f, ...midi] }\n")
  .replace("function wireMs(msg) {\n  return 0\n}", "function wireMs(msg) {\n  const bits = 1 + (1 + msg.bytes.length) * 9 + 1\n  return bits / 100000 * 1000\n}");

export const H6_KIT = FULL;
export const H6_START = R`// 1. the spec: what your manual will say. One glyph that Orca doesn't use.
const SPEC = {
  glyph: '%',
  name: 'remainder',
  does: 'writes below what is left when the left inlet is divided by the right one; writes nothing when the right one is 0',

  // 2. the tests, written BEFORE the row: [patch, frames to run, x, y, the glyph that must be there]
  tests: [
    ['7%3', 1, 1, 1, '1'],
    ['z%a', 1, 1, 1, '5'],
    ['z%C', 1, 1, 1, 'B'],            // a capital on the right: a capital below
    ['7%0\n.q', 1, 1, 1, 'q'],        // nothing to divide by: the cell below keeps what it had
    ['A%2', 2, 0, 1, '.'],            // its inlets are locked: the A on the left never runs
  ],
}

// 3. the row
OPS[SPEC.glyph] = { name: SPEC.name, ins: { a: [-1, 0], b: [1, 0] }, out: [0, 1], cased: true,
  fn: v => undefined
}

for (const [patch, n, x, y, want] of SPEC.tests) {
  const got = record(patch, n)[n].split('\n')[y][x]
  print((got === want ? 'ok    ' : 'FAIL  ') + patch.replace('\n', ' / ') + '  ->  ' + got + (got === want ? '' : ', wanted ' + want))
}
`;
export const H6_SOLVE = H6_START.replace("  fn: v => undefined\n", "  fn: v => keyOf(v.a % v.b)\n");

// ------------------------------------------------------------------ the puzzles

export const PZ_PUSH_KIT = join(grid(true), LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, pick(ALL_R.filter(k => k !== 'P')));
export const PZ_PUSH_START = R`// P: push. key and len on its left (like T), a glyph on its right.
// The len cells below it, starting right under it, are its row: the glyph is written into slot key % len.
OPS.P = { name: 'push', run(x, y) {

} }

load('.4C4....\n...4PE..')
for (let f = 0; f < 3; f++) frame(f)
print(toText())
`;
export const PZ_PUSH_SOLVE = PZ_PUSH_START.replace("OPS.P = { name: 'push', run(x, y) {\n\n} }",
  "OPS.P = { name: 'push', run(x, y) {\n  const len = valueIn(x, y, [-1, 0, { min: 1 }]), key = valueIn(x, y, [-2, 0])\n  lock(x - 2, y)\n  lock(x - 1, y)\n  lock(x + 1, y)\n  for (let k = 0; k < len; k++) lock(x + k, y + 1)\n  set(x + key % len, y + 1, get(x + 1, y))\n} }");

export const PZ_BUG_KIT = join(grid(true), LOCKS, FRAME, MOVE, LISTEN, RANDOM, pick(ALL_R));
export const PZ_BUG_START = R`// the one function that runs any row of the table
function runOp(x, y, g, f) {
  const row = OPS[g.toUpperCase()]
  if (row.run) {
    row.run(x, y, f, g)
    return
  }
  const v = {}, raw = {}
  for (const name in row.ins) {
    raw[name] = glyphIn(x, y, row.ins[name])
    v[name] = valueIn(x, y, row.ins[name])
  }
  const result = row.fn(v, f, raw)
  for (const name in row.ins) lock(x + row.ins[name][0], y + row.ins[name][1])
  if (!row.out) return
  const ox = x + row.out[0], oy = y + row.out[1]
  if (row.bang) {
    set(ox, oy, result ? '*' : '.')
    return
  }
  lock(ox, oy)
  if (result !== undefined) set(ox, oy, row.cased && isUpper(get(x + 1, y)) ? result.toUpperCase() : result)
}
`;
export const PZ_BUG_SOLVE = PZ_BUG_START.replace("  if (row.bang) {\n    set(ox, oy, result ? '*' : '.')\n    return\n  }\n  lock(ox, oy)\n", "  lock(ox, oy)\n  if (row.bang) {\n    set(ox, oy, result ? '*' : '.')\n    return\n  }\n");
