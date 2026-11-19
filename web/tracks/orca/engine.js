// The Orca engine: Hundred Rabbits' Orca, frame by frame, with no screen and no sound.
// A faithful port of Orca's core (orca.js, operator.js, library.js, transpose.js), checked against
// the Orca Seaflake desktop core in ~/orcastuffnew/orca-seaflake. Pure: node imports it for the tests.
//
//   const o = new Orca(24, 12, { seed: 1 })
//   o.load('D4.\n.:03C')       a grid as text (one line per row; spaces count as dots)
//   const ev = o.run()         one frame: every operator, top-left to bottom-right
//   ev.notes                   the notes `:` sent this frame { channel, octave, note, velocity, length, midi }
//   o.toString()               the grid now      o.f  the frame number
//   o.ports                    which cell is whose inlet, for drawing (index -> [type, name])
//
// What isn't here: Seaflake's extra operators (^ & ~ | ( ) + @ ! ? % $). `=` (OSC) and `;` (UDP)
// read their message like Orca does but only report it (ev.osc, ev.udp): nothing leaves the app.

export const KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'.split('');

/** a small seeded random number generator (mulberry32): the same seed, the same "random" grid */
export function makeRandom(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.state = () => a;
  f.setState = s => { a = s >>> 0; };
  return f;
}

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

// ------------------------------------------------------------------ notes: Orca's transpose table

const TRANSPOSE = {
  A: 'A0', a: 'a0', B: 'B0', C: 'C0', c: 'c0', D: 'D0', d: 'd0', E: 'E0', F: 'F0', f: 'f0', G: 'G0', g: 'g0',
  H: 'A0', h: 'a0', I: 'B0', J: 'C1', j: 'c1', K: 'D1', k: 'd1', L: 'E1', M: 'F1', m: 'f1', N: 'G1', n: 'g1',
  O: 'A1', o: 'a1', P: 'B1', Q: 'C2', q: 'c2', R: 'D2', r: 'd2', S: 'E2', T: 'F2', t: 'f2', U: 'G2', u: 'g2',
  V: 'A2', v: 'a2', W: 'B2', X: 'C3', x: 'c3', Y: 'D3', y: 'd3', Z: 'E3',
  e: 'F0', l: 'F1', s: 'F2', z: 'F3', b: 'C1', i: 'C1', p: 'C2', w: 'C3',
};
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ORCA_NOTES = ['C', 'c', 'D', 'd', 'E', 'F', 'f', 'G', 'g', 'A', 'a', 'B'];

/** Orca's note letter + octave -> MIDI note number (as Orca's midi.js does: octave 3 C is 60), or null */
export function transpose(n, o = 3) {
  const t = TRANSPOSE[n];
  if (!t) return null;
  const octave = clamp(parseInt(o) + parseInt(t.charAt(1)), 0, 8);
  const value = ORCA_NOTES.indexOf(t.charAt(0));
  return clamp(octave * 12 + value + 24, 0, 127);
}
/** 60 -> 'C4' */
export const noteName = m => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

// ------------------------------------------------------------------ the operator base (operator.js)

function Operator(orca, x, y, glyph = '.', passive = false) {
  this.name = 'unknown';
  this.x = x; this.y = y;
  this.passive = passive;
  this.draw = passive;
  this.glyph = passive ? glyph.toUpperCase() : glyph;
  this.info = '--';
  this.ports = {};

  this.listen = function (port, toValue = false) {
    if (!port) return toValue ? 0 : '.';
    const g = orca.glyphAt(this.x + port.x, this.y + port.y);
    const glyph = (g === '.' || g === '*') && port.default ? port.default : g;
    if (toValue) {
      const min = port.clamp && port.clamp.min ? port.clamp.min : 0;
      const max = port.clamp && port.clamp.max ? port.clamp.max : 36;
      return clamp(orca.valueOf(glyph), min, max);
    }
    return glyph;
  };
  this.output = function (g, port = this.ports.output) {
    if (!port) return;
    if (!g && g !== 0) return;
    if (g === 0) return;                       // Orca: `if (!g) return` (a 0 from H writes nothing)
    orca.write(this.x + port.x, this.y + port.y, this.shouldUpperCase() === true ? `${g}`.toUpperCase() : `${g}`);
  };
  this.bang = function (b) {
    if (!this.ports.output) return;
    orca.write(this.x + this.ports.output.x, this.y + this.ports.output.y, b ? '*' : '.');
    orca.lock(this.x + this.ports.output.x, this.y + this.ports.output.y);
  };
  this.run = function (force = false) {
    const payload = this.operation(force);
    for (const port of Object.values(this.ports)) {          // inlets (and plain outputs) are locked:
      if (port.bang) continue;                              // they won't run as operators this frame
      orca.lock(this.x + port.x, this.y + port.y);
    }
    if (this.ports.output) {
      if (this.ports.output.bang === true) this.bang(payload);
      else this.output(payload);
    }
  };
  this.operation = function () {};
  this.lock = function () { orca.lock(this.x, this.y); };
  this.replace = function (g) { orca.write(this.x, this.y, g); };
  this.erase = function () { this.replace('.'); };
  this.explode = function () { this.replace('*'); };
  this.move = function (x, y) {
    const to = { x: this.x + x, y: this.y + y };
    if (!orca.inBounds(to.x, to.y)) { this.explode(); return; }
    if (orca.glyphAt(to.x, to.y) !== '.') { this.explode(); return; }
    this.erase();
    this.x += x; this.y += y;
    this.replace(this.glyph);
    this.lock();
  };
  this.hasNeighbor = function (g) {
    return orca.glyphAt(this.x + 1, this.y) === g || orca.glyphAt(this.x - 1, this.y) === g ||
      orca.glyphAt(this.x, this.y + 1) === g || orca.glyphAt(this.x, this.y - 1) === g;
  };
  this.addPort = function (name, pos) { this.ports[name] = pos; };
  /** [x, y, type, name]: type 0 operator, 1 haste (left/above), 2 input (right/below), 3 output */
  this.getPorts = function () {
    const a = [];
    if (this.draw === true) a.push([this.x, this.y, 0, this.name]);
    if (!this.passive) return a;
    for (const id in this.ports) {
      const port = this.ports[id];
      const type = port.output ? 3 : port.x < 0 || port.y < 0 ? 1 : 2;
      a.push([this.x + port.x, this.y + port.y, type, `${this.glyph} ${id}`]);
    }
    return a;
  };
  this.shouldUpperCase = function () {
    if (!this.ports.output || !this.ports.output.sensitive) return false;
    const value = this.listen({ x: 1, y: 0 });
    if (value.toLowerCase() === value.toUpperCase()) return false;
    if (value.toUpperCase() !== value) return false;
    return true;
  };
}

// ------------------------------------------------------------------ the operators (library.js)

const L = {};
const def = (key, name, info, build) => {
  L[key] = function (orca, x, y, passive) {
    Operator.call(this, orca, x, y, key, passive);
    this.name = name; this.info = info;
    build.call(this, orca);
  };
  L[key].about = { name, info };
};

def('a', 'add', 'outputs the sum of its inputs', function (orca) {
  this.ports.a = { x: -1, y: 0 }; this.ports.b = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => orca.keyOf(this.listen(this.ports.a, true) + this.listen(this.ports.b, true));
});
def('b', 'subtract', 'outputs the difference of its inputs', function (orca) {
  this.ports.a = { x: -1, y: 0 }; this.ports.b = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => orca.keyOf(Math.abs(this.listen(this.ports.b, true) - this.listen(this.ports.a, true)));
});
def('c', 'clock', 'counts the frames: (frame / rate) % mod', function (orca) {
  this.ports.rate = { x: -1, y: 0, clamp: { min: 1 } }; this.ports.mod = { x: 1, y: 0, default: '8' };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => orca.keyOf(Math.floor(orca.f / this.listen(this.ports.rate, true)) % this.listen(this.ports.mod, true));
});
def('d', 'delay', 'bangs when the frame divides by rate × mod', function (orca) {
  this.ports.rate = { x: -1, y: 0, clamp: { min: 1 } }; this.ports.mod = { x: 1, y: 0, default: '8' };
  this.ports.output = { x: 0, y: 1, bang: true, output: true };
  this.operation = () => {
    const rate = this.listen(this.ports.rate, true), mod = this.listen(this.ports.mod, true);
    return orca.f % (mod * rate) === 0 || mod === 1;
  };
});
def('e', 'east', 'moves east, or bangs when it hits something', function () {
  this.draw = false;
  this.operation = () => { this.move(1, 0); this.passive = false; };
});
def('f', 'if', 'bangs if its two inputs are equal', function () {
  this.ports.a = { x: -1, y: 0 }; this.ports.b = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, bang: true, output: true };
  this.operation = () => this.listen(this.ports.a) === this.listen(this.ports.b);
});
def('g', 'generator', 'writes its eastward cells somewhere else', function () {
  this.ports.x = { x: -3, y: 0 }; this.ports.y = { x: -2, y: 0 }; this.ports.len = { x: -1, y: 0, clamp: { min: 1 } };
  this.operation = () => {
    const len = this.listen(this.ports.len, true), x = this.listen(this.ports.x, true), y = this.listen(this.ports.y, true) + 1;
    for (let k = 0; k < len; k++) {
      const inPort = { x: k + 1, y: 0 }, outPort = { x: x + k, y, output: true };
      this.addPort(`in${k}`, inPort); this.addPort(`out${k}`, outPort);
      this.output(`${this.listen(inPort)}`, outPort);
    }
  };
});
def('h', 'halt', 'stops the operator below it', function (orca) {
  this.ports.output = { x: 0, y: 1, reader: true, output: true };
  this.operation = () => { orca.lock(this.x, this.y + 1); return this.listen(this.ports.output, true); };
});
def('i', 'increment', 'adds step to the cell below, wrapping at mod', function (orca) {
  this.ports.step = { x: -1, y: 0, default: '1' }; this.ports.mod = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, reader: true, output: true };
  this.operation = () => {
    const step = this.listen(this.ports.step, true), mod = this.listen(this.ports.mod, true), val = this.listen(this.ports.output, true);
    return orca.keyOf((val + step) % (mod > 0 ? mod : 36));
  };
});
def('j', 'jumper', 'copies the cell above to below', function (orca) {
  this.operation = () => {
    const val = this.listen({ x: 0, y: -1, output: true });
    if (val != this.glyph) {
      let i = 0;
      while (orca.inBounds(this.x, this.y + i)) { if (this.listen({ x: 0, y: ++i }) != this.glyph) break; }
      this.addPort('input', { x: 0, y: -1 }); this.addPort('output', { x: 0, y: i, output: true });
      return val;
    }
  };
});
def('k', 'konkat', 'reads several variables at once', function (orca) {
  this.ports.len = { x: -1, y: 0, clamp: { min: 1 } };
  this.operation = () => {
    const len = this.listen(this.ports.len, true);
    for (let k = 0; k < len; k++) {
      const key = orca.glyphAt(this.x + k + 1, this.y);
      orca.lock(this.x + k + 1, this.y);
      if (key === '.') continue;
      const inPort = { x: k + 1, y: 0 }, outPort = { x: k + 1, y: 1, output: true };
      this.addPort(`in${k}`, inPort); this.addPort(`out${k}`, outPort);
      this.output(`${orca.valueIn(key)}`, outPort);
    }
  };
});
def('l', 'lesser', 'outputs the smaller input', function (orca) {
  this.ports.a = { x: -1, y: 0 }; this.ports.b = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => {
    const a = this.listen(this.ports.a), b = this.listen(this.ports.b);
    return a !== '.' && b !== '.' ? orca.keyOf(Math.min(orca.valueOf(a), orca.valueOf(b))) : '.';
  };
});
def('m', 'multiply', 'outputs the product of its inputs', function (orca) {
  this.ports.a = { x: -1, y: 0 }; this.ports.b = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => orca.keyOf(this.listen(this.ports.a, true) * this.listen(this.ports.b, true));
});
def('n', 'north', 'moves north, or bangs when it hits something', function () {
  this.draw = false;
  this.operation = () => { this.move(0, -1); this.passive = false; };
});
def('o', 'read', 'reads a cell at an offset', function () {
  this.ports.x = { x: -2, y: 0 }; this.ports.y = { x: -1, y: 0 };
  this.ports.output = { x: 0, y: 1, output: true };
  this.operation = () => {
    const x = this.listen(this.ports.x, true), y = this.listen(this.ports.y, true);
    this.addPort('read', { x: x + 1, y });
    return this.listen(this.ports.read);
  };
});
def('p', 'push', 'writes its eastward cell into a row below', function (orca) {
  this.ports.key = { x: -2, y: 0 }; this.ports.len = { x: -1, y: 0, clamp: { min: 1 } }; this.ports.val = { x: 1, y: 0 };
  this.operation = () => {
    const len = this.listen(this.ports.len, true), key = this.listen(this.ports.key, true);
    for (let k = 0; k < len; k++) orca.lock(this.x + k, this.y + 1);
    this.ports.output = { x: key % len, y: 1, output: true };
    return this.listen(this.ports.val);
  };
});
def('q', 'query', 'reads several cells at an offset', function () {
  this.ports.x = { x: -3, y: 0 }; this.ports.y = { x: -2, y: 0 }; this.ports.len = { x: -1, y: 0, clamp: { min: 1 } };
  this.operation = () => {
    const len = this.listen(this.ports.len, true), x = this.listen(this.ports.x, true), y = this.listen(this.ports.y, true);
    for (let k = 0; k < len; k++) {
      const inPort = { x: x + k + 1, y }, outPort = { x: k - len + 1, y: 1, output: true };
      this.addPort(`in${k}`, inPort); this.addPort(`out${k}`, outPort);
      this.output(`${this.listen(inPort)}`, outPort);
    }
  };
});
def('r', 'random', 'outputs a random value from min up to (not including) max', function (orca) {
  this.ports.min = { x: -1, y: 0 }; this.ports.max = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, output: true };
  this.operation = () => {
    const min = this.listen(this.ports.min, true), max = this.listen(this.ports.max, true);
    return orca.keyOf(parseInt((orca.random() * ((max > 0 ? max : 36) - min)) + min));
  };
});
def('s', 'south', 'moves south, or bangs when it hits something', function () {
  this.draw = false;
  this.operation = () => { this.move(0, 1); this.passive = false; };
});
def('t', 'track', 'reads one of its eastward cells, chosen by key', function (orca) {
  this.ports.key = { x: -2, y: 0 }; this.ports.len = { x: -1, y: 0, clamp: { min: 1 } };
  this.ports.output = { x: 0, y: 1, output: true };
  this.operation = () => {
    const len = this.listen(this.ports.len, true), key = this.listen(this.ports.key, true);
    for (let k = 0; k < len; k++) orca.lock(this.x + k + 1, this.y);
    this.ports.val = { x: (key % len) + 1, y: 0 };
    return this.listen(this.ports.val);
  };
});
def('u', 'uclid', 'bangs a Euclidean rhythm: step hits spread over max', function (orca) {
  this.ports.step = { x: -1, y: 0, clamp: { min: 0 }, default: '1' }; this.ports.max = { x: 1, y: 0, clamp: { min: 1 }, default: '8' };
  this.ports.output = { x: 0, y: 1, bang: true, output: true };
  this.operation = () => {
    const step = this.listen(this.ports.step, true), max = this.listen(this.ports.max, true);
    return (step * (orca.f + max - 1)) % max + step >= max;
  };
});
def('v', 'variable', 'writes a variable (left set) or reads one (left empty)', function (orca) {
  this.ports.write = { x: -1, y: 0 }; this.ports.read = { x: 1, y: 0 };
  this.operation = () => {
    const write = this.listen(this.ports.write), read = this.listen(this.ports.read);
    if (write === '.' && read !== '.') this.addPort('output', { x: 0, y: 1, output: true });
    if (write !== '.') { orca.variables[write] = read; return; }
    return orca.valueIn(read);
  };
});
def('w', 'west', 'moves west, or bangs when it hits something', function () {
  this.draw = false;
  this.operation = () => { this.move(-1, 0); this.passive = false; };
});
def('x', 'write', 'writes its eastward cell at an offset', function () {
  this.ports.x = { x: -2, y: 0 }; this.ports.y = { x: -1, y: 0 }; this.ports.val = { x: 1, y: 0 };
  this.operation = () => {
    const x = this.listen(this.ports.x, true), y = this.listen(this.ports.y, true) + 1;
    this.addPort('output', { x, y, output: true });
    return this.listen(this.ports.val);
  };
});
def('y', 'jymper', 'copies the cell to its west to its east', function (orca) {
  this.operation = () => {
    const val = this.listen({ x: -1, y: 0, output: true });
    if (val != this.glyph) {
      let i = 0;
      while (orca.inBounds(this.x + i, this.y)) { if (this.listen({ x: ++i, y: 0 }) != this.glyph) break; }
      this.addPort('input', { x: -1, y: 0 }); this.addPort('output', { x: i, y: 0, output: true });
      return val;
    }
  };
});
def('z', 'lerp', 'moves the cell below one step towards target', function (orca) {
  this.ports.rate = { x: -1, y: 0, default: '1' }; this.ports.target = { x: 1, y: 0 };
  this.ports.output = { x: 0, y: 1, sensitive: true, reader: true, output: true };
  this.operation = () => {
    const rate = this.listen(this.ports.rate, true), target = this.listen(this.ports.target, true), val = this.listen(this.ports.output, true);
    const mod = val <= target - rate ? rate : val >= target + rate ? -rate : target - val;
    return orca.keyOf(val + mod);
  };
});

// specials
L['*'] = function (orca, x, y) {
  Operator.call(this, orca, x, y, '*', true);
  this.name = 'bang'; this.info = 'bangs its neighbours, then vanishes'; this.draw = false;
  this.run = function () { this.draw = false; this.erase(); };
};
L['*'].about = { name: 'bang', info: 'bangs its neighbours, then vanishes' };
L['#'] = function (orca, x, y) {
  Operator.call(this, orca, x, y, '#', true);
  this.name = 'comment'; this.info = 'halts the rest of the line (until the next #)'; this.draw = false;
  this.operation = function () {
    for (let x = this.x + 1; x <= orca.w; x++) { orca.lock(x, this.y); if (orca.glyphAt(x, this.y) === this.glyph) break; }
    orca.lock(this.x, this.y);
  };
};
L['#'].about = { name: 'comment', info: 'halts the rest of the line (until the next #)' };
L[':'] = function (orca, x, y) {
  Operator.call(this, orca, x, y, ':', true);
  this.name = 'midi'; this.info = 'plays a note when banged: channel, octave, note, velocity, length';
  this.ports.channel = { x: 1, y: 0 };
  this.ports.octave = { x: 2, y: 0, clamp: { min: 0, max: 8 } };
  this.ports.note = { x: 3, y: 0 };
  this.ports.velocity = { x: 4, y: 0, default: 'f', clamp: { min: 0, max: 16 } };
  this.ports.length = { x: 5, y: 0, default: '1', clamp: { min: 0, max: 32 } };
  this.operation = function (force = false) {
    if (!this.hasNeighbor('*') && force === false) return;
    if (this.listen(this.ports.channel) === '.') return;
    if (this.listen(this.ports.octave) === '.') return;
    if (this.listen(this.ports.note) === '.') return;
    if (!isNaN(this.listen(this.ports.note))) return;
    const channel = this.listen(this.ports.channel, true);
    if (channel > 15) return;
    const octave = this.listen(this.ports.octave, true), note = this.listen(this.ports.note);
    const midi = transpose(note, octave);
    if (midi === null) return;
    orca.sendNote({ channel, octave, note, velocity: this.listen(this.ports.velocity, true), length: this.listen(this.ports.length, true), midi, x: this.x, y: this.y });
    this.draw = false;
  };
};
L[':'].about = { name: 'midi', info: 'plays a note when banged: channel, octave, note, velocity, length' };
L['='] = function (orca, x, y) {
  Operator.call(this, orca, x, y, '=', true);
  this.name = 'osc'; this.info = 'sends an OSC message when banged (not out of Wirewood)';
  this.ports.path = { x: 1, y: 0 };
  this.operation = function (force = false) {
    let msg = '';
    for (let x = 2; x <= 36; x++) { const g = orca.glyphAt(this.x + x, this.y); orca.lock(this.x + x, this.y); if (g === '.') break; msg += g; }
    if (!this.hasNeighbor('*') && force === false) return;
    const path = this.listen(this.ports.path);
    if (!path || path === '.') return;
    this.draw = false;
    orca.events.osc.push({ path: '/' + path, msg, x: this.x, y: this.y });
  };
};
L['='].about = { name: 'osc', info: 'sends an OSC message when banged (not out of Wirewood)' };
L[';'] = function (orca, x, y) {
  Operator.call(this, orca, x, y, ';', true);
  this.name = 'udp'; this.info = 'sends a UDP message when banged (Pilot listens to these)';
  this.operation = function (force = false) {
    let msg = '';
    for (let x = 1; x <= 36; x++) { const g = orca.glyphAt(this.x + x, this.y); orca.lock(this.x + x, this.y); if (g === '.') break; msg += g; }
    if (!this.hasNeighbor('*') && force === false) return;
    this.draw = false;
    orca.events.udp.push({ msg, x: this.x, y: this.y });
  };
};
L[';'].about = { name: 'udp', info: 'sends a UDP message when banged (Pilot listens to these)' };
for (let i = 0; i <= 9; i++) {
  L[`${i}`] = function (orca, x, y) {
    Operator.call(this, orca, x, y, '.', false);
    this.name = 'null'; this.info = 'a number';
    this.run = function () {};
  };
}

export const LIBRARY = L;
/** what an operator is called and does, for the help line: about('D') -> { name: 'delay', info } */
export function about(g) { const k = `${g}`.toLowerCase(); return L[k] && L[k].about ? L[k].about : null; }

// ------------------------------------------------------------------ the grid (orca.js)

export class Orca {
  constructor(w = 24, h = 12, { seed = 1 } = {}) {
    this.keys = KEYS;
    this.w = w; this.h = h; this.f = 0;
    this.s = '.'.repeat(w * h);
    this.locks = [];
    this.runtime = [];
    this.variables = {};
    this.ports = new Map();
    this.events = { notes: [], udp: [], osc: [] };
    this.seed = seed;
    this.random = makeRandom(seed);
  }

  /** a grid from text; keeps the size unless the text is bigger */
  load(text, { w, h, f = 0 } = {}) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    this.w = Math.max(w || this.w, ...lines.map(l => l.length), 1);
    this.h = Math.max(h || this.h, lines.length, 1);
    let s = '';
    for (let y = 0; y < this.h; y++) {
      const line = lines[y] || '';
      for (let x = 0; x < this.w; x++) { const g = line[x] === undefined || line[x] === ' ' ? '.' : line[x]; s += this.isAllowed(g) ? g : '.'; }
    }
    this.s = s; this.f = f;
    this.locks = []; this.runtime = []; this.variables = {};
    this.random = makeRandom(this.seed);
    return this;
  }
  reset() { this.f = 0; this.random = makeRandom(this.seed); }

  /** one frame */
  run() {
    this.events = { notes: [], udp: [], osc: [] };
    this.runtime = this.parse();
    this.operate(this.runtime);
    this.ports = this.portMap();
    this.f += 1;
    return this.events;
  }

  parse() {
    const a = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const g = this.glyphAt(x, y);
      if (g === '.' || !this.isAllowed(g)) continue;
      a.push(new L[g.toLowerCase()](this, x, y, g === g.toUpperCase()));
    }
    return a;
  }
  operate(operators) {
    this.release();
    for (const op of operators) {
      if (this.lockAt(op.x, op.y)) continue;
      if (op.passive || op.hasNeighbor('*')) op.run();
    }
  }
  sendNote(n) {
    // like Orca's midi stack: the same note on the same channel twice in a frame plays once
    if (this.events.notes.some(o => o.channel === n.channel && o.midi === n.midi)) return;
    n.frame = this.f;
    this.events.notes.push(n);
  }
  portMap() {
    const m = new Map();
    for (const op of this.runtime) {
      if (this.lockAt(op.x, op.y)) continue;          // a locked operator is someone's value: draw it as that
      for (const [x, y, type, name] of op.getPorts()) {
      if (!this.inBounds(x, y)) continue;
      const i = this.indexAt(x, y);
      if (type === 0 || !m.has(i)) m.set(i, [type, name]);
      }
    }
    return m;
  }

  write(x, y, g) {
    if (!g || g.length !== 1 || !this.inBounds(x, y) || this.glyphAt(x, y) === g) return false;
    const i = this.indexAt(x, y);
    this.s = this.s.substr(0, i) + (this.isAllowed(g) ? g : '.') + this.s.substr(i + 1);
    return true;
  }
  writeBlock(x, y, block) {
    block.replace(/\r/g, '').split('\n').forEach((line, dy) => [...line].forEach((g, dx) => this.write(x + dx, y + dy, g === ' ' ? '.' : g)));
  }

  release() { this.locks = new Array(this.w * this.h); this.variables = {}; }
  lock(x, y) { if (this.inBounds(x, y)) this.locks[this.indexAt(x, y)] = true; }
  lockAt(x, y) { return this.locks[this.indexAt(x, y)] === true; }

  inBounds(x, y) { return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < this.w && y >= 0 && y < this.h; }
  isAllowed(g) { return g === '.' || !!L[`${g}`.toLowerCase()]; }
  keyOf(val, uc = false) { return uc ? this.keys[val % 36].toUpperCase() : this.keys[val % 36]; }
  valueOf(g) { return !g || g === '.' || g === '*' ? 0 : this.keys.indexOf(`${g}`.toLowerCase()); }
  indexAt(x, y) { return this.inBounds(x, y) ? x + this.w * y : -1; }
  glyphAt(x, y) { return this.s.charAt(this.indexAt(x, y)); }
  valueAt(x, y) { return this.valueOf(this.glyphAt(x, y)); }
  valueIn(key) { return this.variables[key] || '.'; }

  rows() { const a = []; for (let y = 0; y < this.h; y++) a.push(this.s.substr(y * this.w, this.w)); return a; }
  toString() { return this.rows().join('\n'); }

  /** a copy (same grid, frame and random state), for looking ahead without changing this one */
  clone() {
    const o = new Orca(this.w, this.h, { seed: this.seed });
    o.s = this.s; o.f = this.f; o.random.setState(this.random.state());
    return o;
  }
}

/** run a grid for some frames: what the checks look at */
export function simulate(text, frames = 64, { w, h, seed = 1 } = {}) {
  const o = new Orca(w || 1, h || 1, { seed }).load(text, { w, h });
  const notes = [], udp = [], osc = [], grids = [o.toString()];
  for (let i = 0; i < frames; i++) {
    const ev = o.run();
    notes.push(...ev.notes); udp.push(...ev.udp.map(u => ({ ...u, frame: o.f - 1 }))); osc.push(...ev.osc);
    grids.push(o.toString());
  }
  return { frames, notes, udp, osc, grids, final: o.toString(), w: o.w, h: o.h };
}
