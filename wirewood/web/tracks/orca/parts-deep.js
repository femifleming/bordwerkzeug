// The engine of the expert chapter (lessons-deep.js), piece by piece, as plain text. A step loads a kit
// (the pieces earlier steps built) under the learner's code. Nothing here touches the page.
// With every piece in, the engine matches engine.js frame for frame (tests/orca-deep.test.mjs fuzzes it).

const R = String.raw;

export const SIZE = R`const W = 16
const H = 8

function index(x, y) {
  return y * W + x
}

function inside(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H
}
`;


export const CELLS = R`let cells = []
for (let i = 0; i < W * H; i++) cells.push('.')
`;


export const GET_DOT = R`function get(x, y) {
  if (!inside(x, y)) return '.'
  return cells[index(x, y)]
}
`;


export const GET = R`// off the grid there is nothing: not a dot, an empty string (Orca's glyphAt does the same)
function get(x, y) {
  if (!inside(x, y)) return ''
  return cells[index(x, y)]
}
`;


export const SET = R`// one glyph exactly, or nothing happens (Orca's write has the same guard)
function set(x, y, g) {
  if (inside(x, y) && g && g.length === 1) cells[index(x, y)] = g
}
`;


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

// as Orca has it: empty and bang are 0, and a glyph that is no digit or letter (# : ; =) is -1
function valueOf(g) {
  if (g === '' || g === '.' || g === '*') return 0
  return KEYS.indexOf(g.toLowerCase())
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
    fn: (v, f, raw) => raw.a !== '.' && raw.b !== '.' ? keyOf(Math.min(valueOf(raw.a), valueOf(raw.b))) : '.' },`,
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


export const join = (...parts) => parts.map(p => p.replace(/\n*$/, '\n')).join('\n');

/** the storage and grid kit: get answers '.' off the grid (chapter one) or '' (Orca) */


export const grid = (edge = true) => join(SIZE, CELLS, edge ? GET : GET_DOT, SET, TEXT, GLYPHS);


export const GRID_NO_GET = join(SIZE, CELLS, SET, TEXT, GLYPHS);


export const pick = (keys, opts) => table(keys, opts);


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


export const GOLD_PATCH = '.3U8....2Z9.....\n.........0......\n.1I4....C4......\n..0.............\n.....2Z5........\n......0.........';
export const GOLD_FRAMES = 7;
// made with engine.js (the node test checks it still is)
export const GOLD_RECORD = [
  '.3U8....2Z9.....\n.........0......\n.1I4....C4......\n..0.............\n.....2Z5........\n......0.........\n................\n................',
  '.3U8....2Z9.....\n..*......2......\n.1I4....C4......\n..1.....0.......\n.....2Z5........\n......2.........\n................\n................',
  '.3U8....2Z9.....\n.........4......\n.1I4....C4......\n..2.....1.......\n.....2Z5........\n......4.........\n................\n................',
  '.3U8....2Z9.....\n.........6......\n.1I4....C4......\n..3.....2.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n..*......8......\n.1I4....C4......\n..0.....3.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n.........9......\n.1I4....C4......\n..1.....0.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n.........9......\n.1I4....C4......\n..2.....1.......\n.....2Z5........\n......5.........\n................\n................',
  '.3U8....2Z9.....\n..*......9......\n.1I4....C4......\n..3.....2.......\n.....2Z5........\n......5.........\n................\n................',
];


export const GOLD_KIT_TEXT = '// the golden file: this patch and its record, saved on a day the engine was known to be right\nconst PATCH = ' + JSON.stringify(GOLD_PATCH) + '\nconst GOLDEN = ' + JSON.stringify(GOLD_RECORD, null, 0).replace(/","/g, '",\n  "').replace('["', '[\n  "').replace('"]', '"\n]') + '\n';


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


export const G6_START = R`// chapter one's get: "outside the grid it answers with a dot, as if the grid went on for ever, empty"
function get(x, y) {
  if (!inside(x, y)) return '.'
  return cells[index(x, y)]
}
`;


export const G6_SOLVE = G6_START.replace("  if (!inside(x, y)) return '.'\n", "  if (!inside(x, y)) return ''      // off the grid there is nothing, not even a dot\n")
  .replace('// chapter one\'s get: "outside the grid it answers with a dot, as if the grid went on for ever, empty"\n', "// Orca's glyphAt: off the grid it answers with an empty string\n");

/** the finished engine of lessons 10 and 11 */


export const ENGINE_MIDI = join(grid(true), LOCKS, FRAME, MOVE, LISTEN, RUNOP, RANDOM, table(ALL_R, { midi: MIDI_ROW }));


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


export const PUSH_PLAIN = R`// : calls this when it is banged
function push(n) {
  held.push({ ch: n.ch, note: n.note, vel: n.vel, len: n.len, on: false })
}
`;


export const TICK_START = R`// once a frame, after the grid has run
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


export const B3_DEMO = R`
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


export const B4_DEMO = R`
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


export const B5_DEMO = R`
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


export const B6_DEMO = R`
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


export const EDIT_GRID = grid(true);


export const SEL = R`// the cursor: a corner (x, y) and a reach (w, h). 0 and 0 is one cell; the reach may be negative.
// ins: insert mode (a later step)
let sel = { x: 0, y: 0, w: 0, h: 0, ins: false }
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


export const E4_DEMO = R`
load('')
put(1, 0, 'D'); commit()
put(2, 0, '4'); commit()
undo()
print(toText().split('\n')[0], '   after one undo')
redo()
print(toText().split('\n')[0], '   after redo')
`;


export const E4_HEAD = R`let pending = []        // the changes since the last commit: { i, was, now }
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


export const UNDO_REDO = R`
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


export const E5_DEMO = R`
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


export const PASTE_COMMIT = R`
function paste(text) {
  pasteCells(text)
  commit()
}
`;


export const DRAG_COMMIT = R`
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

