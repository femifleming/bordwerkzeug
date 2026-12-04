// The learner's Orca, piece by piece: each lesson's finished code. A lesson's starter is the pieces
// before it plus the new piece with a gap to fill; its solution is the same with the gap filled.

export const GRID_SIZE = `const W = 16
const H = 8
`;

export const INDEX = `// which slot in the list holds column x, row y
function index(x, y) {
  return y * W + x
}
`;

export const CELLS = `let cells = []
for (let i = 0; i < W * H; i++) cells.push('.')

function inside(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H
}

function get(x, y) {
  if (!inside(x, y)) return '.'
  return cells[index(x, y)]
}

function set(x, y, g) {
  if (inside(x, y)) cells[index(x, y)] = g
}
`;

export const TEXT = `// text -> grid: one line per row, missing cells are dots
function load(text) {
  const lines = text.split('\\n')
  cells = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = (lines[y] || '')[x]
      cells.push(g === undefined || g === ' ' ? '.' : g)
    }
  }
}

// grid -> text
function toText() {
  const rows = []
  for (let y = 0; y < H; y++) {
    rows.push(cells.slice(index(0, y), index(0, y) + W).join(''))
  }
  return rows.join('\\n')
}
`;

export const GRID = GRID_SIZE + '\n' + INDEX + '\n' + CELLS + '\n' + TEXT;

export const GLYPHS = `const KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'

// a glyph's number: 0-9, then a is 10 ... z is 35 (capitals count the same)
function valueOf(g) {
  const v = KEYS.indexOf(g.toLowerCase())
  return v < 0 ? 0 : v
}

// a number's glyph, wrapping past 35
function keyOf(n) {
  return KEYS[n % 36]
}

function isUpper(g) {
  return g !== g.toLowerCase()
}

// lowercase letters sleep until a bang touches them
function sleeping(g) {
  return g >= 'a' && g <= 'z'
}
`;

// the operators, first without locks (lesson 3), then with them (lesson 4 on)
const OPS_BODY = (lk) => `// an output is lowercase, unless the cell to the operator's right is a capital
function output(x, y, g, right) {${lk ? '\n  lock(x, y)' : ''}
  if (g === undefined) return     // a mod of 0 makes no number: Orca writes nothing
  set(x, y, isUpper(right) ? g.toUpperCase() : g)
}

// A: add the left and right inlets, write the sum below
function add(x, y) {
  const a = valueOf(get(x - 1, y))
  const b = valueOf(get(x + 1, y))${lk ? '\n  lock(x - 1, y)\n  lock(x + 1, y)' : ''}
  output(x, y + 1, keyOf(a + b), get(x + 1, y))
}

// C: count the frames: (frame / rate) % mod
function clock(x, y, f) {
  const rate = Math.max(1, valueOf(get(x - 1, y)))
  const right = get(x + 1, y)
  const mod = right === '.' ? 8 : valueOf(right)${lk ? '\n  lock(x - 1, y)\n  lock(x + 1, y)' : ''}
  output(x, y + 1, keyOf(Math.floor(f / rate) % mod), right)
}

// D: a bang below when the frame divides by rate × mod
function delay(x, y, f) {
  const rate = Math.max(1, valueOf(get(x - 1, y)))
  const right = get(x + 1, y)
  const mod = right === '.' ? 8 : valueOf(right)${lk ? '\n  lock(x - 1, y)\n  lock(x + 1, y)' : ''}
  set(x, y + 1, f % (rate * mod) === 0 || mod === 1 ? '*' : '.')${lk ? '\n  lock(x, y + 1)' : ''}
}
`;
export const OPS = OPS_BODY(false);
export const OPS_LOCKED = OPS_BODY(true);

export const LOOP_PLAIN = `const ops = { A: add, C: clock, D: delay }

// one frame: visit every cell, top-left to bottom-right, and run the operators
function frame(f) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const op = ops[get(x, y)]
      if (op) op(x, y, f)
    }
  }
}
`;

export const LOOP_LOCKS = `let locks = []

function lock(x, y) {
  if (inside(x, y)) locks[index(x, y)] = true
}

const ops = { A: add, C: clock, D: delay }

function frame(f) {
  locks = []
  // first a list of what's on the grid: anything written during the frame waits for the next one
  const todo = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (get(x, y) !== '.') todo.push({ x, y, g: get(x, y) })
    }
  }
  for (const { x, y, g } of todo) {
    if (locks[index(x, y)]) continue
    const op = ops[g]
    if (op) op(x, y, f)
  }
}
`;

export const LOOP = `let locks = []

function lock(x, y) {
  if (inside(x, y)) locks[index(x, y)] = true
}

function bangedNear(x, y) {
  return get(x - 1, y) === '*' || get(x + 1, y) === '*' || get(x, y - 1) === '*' || get(x, y + 1) === '*'
}

const ops = { A: add, C: clock, D: delay }

function frame(f) {
  locks = []
  // first a list of what's on the grid: anything written during the frame waits for the next one
  const todo = []
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (get(x, y) !== '.') todo.push({ x, y, g: get(x, y) })
    }
  }
  for (const { x, y, g } of todo) {
    if (locks[index(x, y)]) continue
    if (g === '*') {               // a bang lasts one frame
      set(x, y, '.')
      continue
    }
    const op = ops[g.toUpperCase()]
    if (!op) continue
    if (sleeping(g) && !bangedNear(x, y)) continue
    op(x, y, f)
  }
}
`;

export const ENGINE = GRID + '\n' + GLYPHS + '\n' + OPS_LOCKED + '\n' + LOOP;

export const DRAW = `function draw(screen) {
  let html = ''
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = get(x, y)
      let cls = 'cell'
      if (isUpper(g)) cls += ' op'
      if (g === '*') cls += ' bang'
      html += \`<span class="\${cls}">\${g}</span>\`
    }
    html += '<br>'
  }
  screen.innerHTML = html
}
`;

export const STYLE = `style(\`
  .cell { display: inline-block; width: 1.3em; text-align: center; color: #4a4a4a; }
  .op { background: #72dec2; color: black; }
  .bang { background: white; color: black; }
\`)
`;

export const KEYPART = `let cur = { x: 0, y: 0 }

function key(e) {
  if (e.key === 'ArrowLeft') cur.x = Math.max(0, cur.x - 1)
  else if (e.key === 'ArrowRight') cur.x = Math.min(W - 1, cur.x + 1)
  else if (e.key === 'ArrowUp') cur.y = Math.max(0, cur.y - 1)
  else if (e.key === 'ArrowDown') cur.y = Math.min(H - 1, cur.y + 1)
  else if (e.key === 'Backspace') set(cur.x, cur.y, '.')
  else if (e.key.length === 1) set(cur.x, cur.y, e.key)
}
`;

export const DRAW_CUR = `function draw(screen) {
  let html = ''
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const g = get(x, y)
      let cls = 'cell'
      if (isUpper(g)) cls += ' op'
      if (g === '*') cls += ' bang'
      if (x === cur.x && y === cur.y) cls += ' cur'
      html += \`<span class="\${cls}">\${g}</span>\`
    }
    html += '<br>'
  }
  screen.innerHTML = html
}
`;

export const STYLE_CUR = `style(\`
  .cell { display: inline-block; width: 1.3em; text-align: center; color: #4a4a4a; }
  .op { background: #72dec2; color: black; }
  .bang { background: white; color: black; }
  .cur { outline: 2px solid #ffb545; }
\`)
`;

export const NOTE = `const NOTES = { C: 0, c: 1, D: 2, d: 3, E: 4, F: 5, f: 6, G: 7, g: 8, A: 9, a: 10, B: 11 }

// Orca's octave 3 C is middle C, MIDI note 60
function noteNumber(letter, octave) {
  return 12 * octave + NOTES[letter] + 24
}
`;

export const MIDI = `// : plays a note when banged: channel, octave, note, (velocity), length
function midi(x, y) {
  for (let i = 1; i <= 5; i++) lock(x + i, y)
  if (!bangedNear(x, y)) return
  const channel = get(x + 1, y), octave = get(x + 2, y), note = get(x + 3, y)
  if (channel === '.' || octave === '.' || !(note in NOTES)) return
  const length = get(x + 5, y) === '.' ? 1 : valueOf(get(x + 5, y))
  play(valueOf(channel), noteNumber(note, valueOf(octave)), length)
}
ops[':'] = midi
`;

export const TIME = `function msPerFrame(bpm) {
  return 60000 / bpm / 4
}

let f = 0
let timer = null

function start(bpm) {
  stop()
  timer = setInterval(() => {
    frame(f)
    f = f + 1
    draw(screen)
  }, msPerFrame(bpm))
}

function stop() {
  clearInterval(timer)
}
`;

export const SAVE = `function savePatch(name) {
  return save(name, toText())
}
`;

export const APP = ENGINE + '\n' + NOTE + '\n' + MIDI + '\n' + KEYPART + '\n' + DRAW_CUR + '\n' + STYLE_CUR + '\n' + TIME + '\n' + SAVE;

// the C lessons
export const C_PRINT_START = `#include <stdio.h>

#define W 8
#define H 3

// a fixed block of memory: H rows of W characters (+1 for the 0 that ends each string)
char grid[H][W + 1] = {
  "D4......",
  ".:03C...",
  "........",
};

int main(void) {
  // print each row on its own line
  return 0;
}
`;
export const C_PRINT = C_PRINT_START.replace('  // print each row on its own line\n', '  for (int y = 0; y < H; y++) {\n    printf("%s\\n", grid[y]);\n  }\n');

export const C_CLOCK_START = `#include <stdio.h>
#include <string.h>

#define W 8
#define H 3

char grid[H][W + 1] = {
  "2C4..C..",
  "........",
  "........",
};

static const char *KEYS = "0123456789abcdefghijklmnopqrstuvwxyz";

char get(int x, int y) {
  if (x < 0 || x >= W || y < 0 || y >= H) return '.';
  return grid[y][x];
}

void set(int x, int y, char g) {
  if (x >= 0 && x < W && y >= 0 && y < H) grid[y][x] = g;
}

int value_of(char g) {
  if (g >= '0' && g <= '9') return g - '0';
  if (g >= 'a' && g <= 'z') return g - 'a' + 10;
  if (g >= 'A' && g <= 'Z') return g - 'A' + 10;
  return 0;
}

char key_of(int n) {
  return KEYS[n % 36];
}

// C: count the frames, (f / rate) % mod, written below
void clock_op(int x, int y, int f) {
  // your turn: rate (at least 1) from the left, mod from the right (8 if it's a dot)
}

int main(void) {
  for (int f = 0; f < 4; f++) {
    for (int y = 0; y < H; y++) {
      for (int x = 0; x < W; x++) {
        if (get(x, y) == 'C') clock_op(x, y, f);
      }
    }
    for (int y = 0; y < H; y++) printf("%s\\n", grid[y]);
    printf("\\n");
  }
  return 0;
}
`;
export const C_CLOCK = C_CLOCK_START.replace('  // your turn: rate (at least 1) from the left, mod from the right (8 if it\'s a dot)\n',
  `  int rate = value_of(get(x - 1, y));
  if (rate < 1) rate = 1;
  char right = get(x + 1, y);
  int mod = right == '.' ? 8 : value_of(right);
  set(x, y + 1, key_of((f / rate) % mod));
`);

const C_ADD_BASE = C_CLOCK_START.replace('"2C4..C..",', '"3A4.8A5.",')
  .replace(/\/\/ C: count[\s\S]*?\n}\n/, '// A: add the left and right inlets, write the sum below\nvoid add_op(int x, int y) {\n  // your turn\n}\n')
  .replace('f < 4', 'f < 1')
  .replace("if (get(x, y) == 'C') clock_op(x, y, f);", "if (get(x, y) == 'A') add_op(x, y);");
export const C_ADD_START = C_ADD_BASE;
export const C_ADD = C_ADD_BASE.replace('  // your turn\n', '  set(x, y + 1, key_of(value_of(get(x - 1, y)) + value_of(get(x + 1, y))));\n');
