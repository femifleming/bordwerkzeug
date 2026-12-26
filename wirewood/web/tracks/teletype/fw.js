// fw.js: the reference pieces of a script-language firmware, for the deep chapter (lessons-deep.js).
// Pure, no DOM: node imports it (tests/teletype-deep.test.mjs). Each part follows the monome Teletype's
// source where it says so: validate() and process() after src/teletype.c, the delay slots after
// src/ops/delay.c and tele_tick, the pattern rules after src/ops/patterns.c, the event queue after
// libavr32/src/events.c, the II messages after src/ops/justfriends.c, er301.c, telex.c and disting.c.

// ------------------------------------------------------------------ 1. the parser

export const COMMAND_MAX_LENGTH = 16;
export const ERR = {
  OK: 'OK', PARSE: 'UNKNOWN WORD', LENGTH: 'COMMAND TOO LONG', NEED_PARAMS: 'NOT ENOUGH PARAMS', EXTRA_PARAMS: 'TOO MANY PARAMS',
  NO_MOD_HERE: 'MOD NOT ALLOWED HERE', MANY_PRE_SEP: 'EXTRA PRE SEPARATOR', NEED_PRE_SEP: 'NEED PRE SEPARATOR',
  PLACE_PRE_SEP: 'BAD PRE SEPARATOR', NO_SUB_SEP_IN_PRE: 'NO SUB SEP IN PRE', NOT_LEFT: 'MOVE LEFT',
};

/** a fresh machine: the op table, the mod table and the state they work on */
export function machine() {
  const vars = { X: 0, Y: 0, I: 0 };
  const outputs = { cv: [0, 0, 0, 0], pulses: [] };
  const variable = name => ({ name, params: 0, returns: true, get: s => s.push(vars[name]), set: s => { vars[name] = s.pop(); } });
  const two = (name, f) => ({ name, params: 2, returns: true, get: s => { const a = s.pop(), b = s.pop(); s.push(f(a, b)); } });
  const TABLE = [
    two('ADD', (a, b) => a + b), two('SUB', (a, b) => a - b), two('MUL', (a, b) => a * b), two('EQ', (a, b) => (a === b ? 1 : 0)),
    { name: 'N', params: 1, returns: true, get: s => s.push(Math.floor(s.pop() * 16384 / 120)) },
    variable('X'), variable('Y'), variable('I'),
    { name: 'CV', params: 1, returns: true, get: s => s.push(outputs.cv[s.pop() - 1]), set: s => { const ch = s.pop(); outputs.cv[ch - 1] = s.pop(); } },
    { name: 'TR.P', params: 1, returns: false, get: s => { outputs.pulses.push(s.pop()); } },
  ];
  const MODS = [
    { name: 'IF', params: 1, func: (s, post) => { if (s.pop() !== 0) process(post); } },
    { name: 'ELSE', params: 0 },
    { name: 'EVERY', params: 1 },
    { name: 'L', params: 2, func: (s, post) => { const a = s.pop(), b = s.pop(); for (let i = a; i <= b; i++) { vars.I = i; process(post); } } },
    { name: 'DEL', params: 1 },
  ];

  const words = line => String(line).toUpperCase().replace(/([:;])/g, ' $1 ').trim().split(/\s+/).filter(w => w !== '');

  /** text -> { error, length, separator, data: [{ tag, value }] }: done once, when enter is pressed */
  function compile(line) {
    const data = [];
    let separator = -1;
    for (const w of words(line)) {
      if (data.length === COMMAND_MAX_LENGTH) return { error: ERR.LENGTH };
      if (/^-?\d+$/.test(w)) data.push({ tag: 'NUMBER', value: Number(w) });
      else if (w === ':') { if (separator === -1) separator = data.length; data.push({ tag: 'PRE_SEP', value: 0 }); }
      else if (w === ';') data.push({ tag: 'SUB_SEP', value: 0 });
      else if (TABLE.findIndex(o => o.name === w) >= 0) data.push({ tag: 'OP', value: TABLE.findIndex(o => o.name === w) });
      else if (MODS.findIndex(m => m.name === w) >= 0) data.push({ tag: 'MOD', value: MODS.findIndex(m => m.name === w) });
      else return { error: ERR.PARSE + ': ' + w };
    }
    return { error: ERR.OK, length: data.length, separator, data };
  }

  /** the walk that counts the stack without doing any sums (validate() in src/teletype.c) */
  function validate(c) {
    let depth = 0, seps = 0;
    for (let idx = c.length - 1; idx >= 0; idx--) {
      const w = c.data[idx];
      const first = idx === 0 || c.data[idx - 1].tag === 'PRE_SEP' || c.data[idx - 1].tag === 'SUB_SEP';
      if (w.tag === 'NUMBER') depth++;
      else if (w.tag === 'OP') {
        const op = TABLE[w.value];
        if (!first && !op.returns) return ERR.NOT_LEFT + ': ' + op.name;
        depth -= op.params;
        if (depth < 0) return ERR.NEED_PARAMS + ': ' + op.name;
        if (op.returns) depth++;
        if (first && op.set) depth--;
      } else if (w.tag === 'MOD') {
        const mod = MODS[w.value];
        if (idx !== 0) return ERR.NO_MOD_HERE + ': ' + mod.name;
        if (c.separator === -1) return ERR.NEED_PRE_SEP + ': ' + mod.name;
        if (depth < mod.params) return ERR.NEED_PARAMS + ': ' + mod.name;
        if (depth > mod.params) return ERR.EXTRA_PARAMS + ': ' + mod.name;
        depth = 0;
      } else if (w.tag === 'PRE_SEP') {
        seps++;
        if (seps > 1) return ERR.MANY_PRE_SEP;
        if (idx === 0 || c.data[0].tag !== 'MOD') return ERR.PLACE_PRE_SEP;
        if (depth > 1) return ERR.EXTRA_PARAMS;
        depth = 0;
      } else if (w.tag === 'SUB_SEP') {
        if (seps > 0) return ERR.NO_SUB_SEP_IN_PRE;
        if (depth > 1) return ERR.EXTRA_PARAMS;
        depth = 0;
      }
    }
    return depth > 1 ? ERR.EXTRA_PARAMS : ERR.OK;
  }

  /** what the screen says about a line: OK, or why not */
  function check(line) { const c = compile(line); return c.error !== ERR.OK ? c.error : validate(c); }

  const postOf = c => ({ error: ERR.OK, length: c.length - c.separator - 1, separator: -1, data: c.data.slice(c.separator + 1) });

  /** run a compiled command: no text is read (process_command() in src/teletype.c) */
  function process(c) {
    const end = c.separator === -1 ? c.length : c.separator;
    let stack = [], start = 0;
    for (let k = 0; k <= end; k++) {
      if (k < end && c.data[k].tag !== 'SUB_SEP') continue;
      stack = [];
      for (let idx = k - 1; idx >= start; idx--) {
        const w = c.data[idx];
        if (w.tag === 'NUMBER') stack.push(w.value);
        else if (w.tag === 'OP') {
          const op = TABLE[w.value];
          if (idx === start && op.set && stack.length >= op.params + 1) op.set(stack);
          else op.get(stack);
        } else if (w.tag === 'MOD') MODS[w.value].func(stack, postOf(c));
      }
      start = k + 1;
    }
    return stack.length ? stack.pop() : undefined;
  }

  /** the most values the stack holds at any moment while a (valid) line runs */
  function maxDepth(line) {
    const c = compile(line);
    let depth = 0, most = 0;
    for (let idx = c.length - 1; idx >= 0; idx--) {
      const w = c.data[idx];
      if (w.tag === 'NUMBER') depth++;
      else if (w.tag === 'OP') { const op = TABLE[w.value]; depth = depth - op.params + (op.returns ? 1 : 0); }
      else depth = 0;
      if (depth > most) most = depth;
    }
    return most;
  }

  return { TABLE, MODS, vars, outputs, words, compile, validate, check, process, postOf, maxDepth };
}

// ------------------------------------------------------------------ 2. time

/** libavr32's soft timers: one count-down per timer, moved by the 1 ms interrupt (process_timers) */
export function processTimers(timers, post) {
  for (const t of timers) {
    t.remain--;
    if (t.remain === 0) { t.remain = t.ticks; post(t.name); }
  }
}

export const DELAY_SIZE = 64;
/** Teletype's delay slots: time 0 means "empty" (delay_common_add and tele_tick) */
export function delays(size = DELAY_SIZE) {
  const d = { time: new Array(size).fill(0), cmd: new Array(size).fill(null), count: 0 };
  function add(ms, cmd) {
    let i = 0;
    while (i < size && d.time[i] !== 0) i++;
    if (i === size) return false;
    d.time[i] = ms < 1 ? 1 : ms; d.cmd[i] = cmd; d.count++;
    return true;
  }
  function tick(elapsed, run) {
    for (let i = 0; i < size; i++) {
      if (d.time[i] === 0) continue;
      d.time[i] -= elapsed;
      if (d.time[i] <= 0) {
        d.time[i] = 1;                  // the slot stays taken while its command runs (issue #80)
        run(d.cmd[i]);
        d.time[i] = 0; d.count--;
      }
    }
  }
  return { d, add, tick };
}

export const MAX_EVENTS = 40;
/** the main loop under load: interrupts post on time, the loop takes one event at a time and each costs ms */
export function underLoad(ms, timers, cost) {
  const queue = [], stats = { handled: 0, dropped: 0, worstLate: 0 };
  let busyUntil = 0;
  timers = timers.map(t => ({ ...t, remain: t.ticks }));
  for (let t = 1; t <= ms; t++) {
    processTimers(timers, name => { if (queue.length >= MAX_EVENTS - 1) stats.dropped++; else queue.push({ name, t }); });
    while (t >= busyUntil && queue.length > 0) {
      const e = queue.shift();
      if (t - e.t > stats.worstLate) stats.worstLate = t - e.t;
      stats.handled++;
      busyUntil = t + (cost[e.name] || 0);
    }
  }
  return stats;
}

// ------------------------------------------------------------------ 3. patterns

export const PATTERN_LENGTH = 64, PATTERN_COUNT = 4;
export const newPattern = (vals = []) => { const val = new Array(PATTERN_LENGTH).fill(0); vals.forEach((v, i) => { val[i] = v; }); return { idx: 0, len: vals.length, wrap: 1, start: 0, end: 63, val }; };
export const normPn = pn => (pn < 0 ? 0 : pn >= PATTERN_COUNT ? PATTERN_COUNT - 1 : pn);
/** negative indexes count from the end; too far either way is clamped (normalise_idx) */
export function normIdx(p, i) {
  if (i < 0) i = i < -p.len ? 0 : p.len + i;
  if (i >= PATTERN_LENGTH) i = PATTERN_LENGTH - 1;
  return i;
}
/** P.NEXT: move first (obeying len, start, end and wrap), then read (p_next_inc_i) */
export function pNext(p) {
  if (p.idx === p.len - 1 || p.idx === p.end) { if (p.wrap) p.idx = p.start; }
  else p.idx++;
  if (p.idx > p.len || p.idx < 0 || p.idx >= PATTERN_LENGTH) p.idx = 0;
  return p.val[p.idx];
}
// the same patterns as C lays them out: 16-bit words in a row
export const P_WORDS = 5 + PATTERN_LENGTH, FIELD = { IDX: 0, LEN: 1, WRAP: 2, START: 3, END: 4, VAL: 5 };
export const addr = (pn, field, i = 0) => pn * P_WORDS + field + i;

/** the turtle on the 4 x 64 pattern table: BUMP stops at the fence, WRAP comes round the other side */
export function turtleMove(t, dx, dy) {
  const f = t.fence, w = f.x2 - f.x1 + 1, h = f.y2 - f.y1 + 1;
  const mod = (a, n) => ((a % n) + n) % n;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  if (t.mode === 'WRAP') {
    t.x = w > 1 ? f.x1 + mod(t.x + dx - f.x1, w) : clamp(t.x + dx, f.x1, f.x2);
    t.y = h > 1 ? f.y1 + mod(t.y + dy - f.y1, h) : clamp(t.y + dy, f.y1, f.y2);
  } else {
    t.x = clamp(t.x + dx, f.x1, f.x2);
    t.y = clamp(t.y + dy, f.y1, f.y2);
  }
  return t;
}
export const newTurtle = () => ({ x: 0, y: 0, mode: 'BUMP', fence: { x1: 0, y1: 0, x2: 3, y2: 63 } });

// ------------------------------------------------------------------ 4. interrupts

/** a small seeded random, for interrupts that strike at the same moments every run */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** the ring buffer of events.c: put and get chase each other round a fixed array; one slot stays empty */
export function ring(size = MAX_EVENTS) {
  const buf = new Array(size).fill(null);
  let put = 0, get = 0;
  return {
    post(e) { let n = put + 1; if (n === size) n = 0; if (n === get) return false; put = n; buf[put] = e; return true; },
    next() { if (get === put) return null; get++; if (get === size) get = 0; return buf[get]; },
    get length() { return (put - get + size) % size; },
  };
}

/**
 * Drive a learner's queue on the pretend chip: `fire(k)` is their interrupt handler posting event k, `take()` their
 * main-loop read. Interrupts strike at irqPoint() by a seeded dice. Returns what was posted, what came out, and how
 * long interrupts were ever held off.
 */
export function raceRun(chip, fire, take, { triggers = 2000, seed = 7, chance = 0.35 } = {}) {
  const rand = rng(seed), posted = [], got = [];
  let k = 0, points = 0, held = 0, longest = 0, inside = 0, taking = false;
  chip.enabled = true;
  chip.strike = () => {
    points++; if (taking) inside++;
    if (!chip.enabled) { held++; if (held > longest) longest = held; return; }
    held = 0;
    if (k < triggers && rand() < chance) {
      chip.enabled = false;                       // a handler runs with interrupts off
      const id = k++;
      if (fire(id) !== false) posted.push(id);
      chip.enabled = true;
    }
  };
  let idle = 0;
  for (let guard = 0; guard < triggers * 60 && (k < triggers || idle < 3); guard++) {
    held = 0;
    taking = true; const e = take(); taking = false;
    if (e === null || e === undefined) { idle++; chip.strike(); } else { idle = 0; got.push(e); }
  }
  chip.strike = () => { inside++; };
  for (let e, n = 0; n < 100 && (e = take()) != null; n++) got.push(e);      // what came in at the very end
  chip.strike = null;
  return { posted, got, points, inside, longest };
}

// ------------------------------------------------------------------ 5. the II bus

export const II = { JF: 0x70, ER301: 0x31, EX: 0x41, TXO: 0x60 };
export const JF_TR = 1, JF_NOTE = 9, TO_TR_PULSE = 0x05, TO_CV = 0x10, EX_PARAM = 0x46;
export const addrByte = (addr, read = false) => ((addr << 1) | (read ? 1 : 0)) & 0xff;
export const be16 = v => [(v >> 8) & 0xff, v & 0xff];
export const s16 = (hi, lo) => { const v = (hi << 8) | lo; return v > 32767 ? v - 65536 : v; };
export const jfNote = (pitch, vel) => ({ addr: II.JF, data: [JF_NOTE, ...be16(pitch), ...be16(vel)] });
export const jfTr = (ch, state) => ({ addr: II.JF, data: [JF_TR, ch & 0xff, state & 0xff] });
/** SC.CV and SC.TR.P: outputs 1-100 are the first ER-301, 101-200 the second, 201-300 the third (ERSend) */
function er(cmd, output, value) {
  output -= 1;
  if (output < 0 || output > 299) return null;
  const data = [cmd, output % 100];
  if (value !== undefined) data.push(...be16(value));
  return { addr: II.ER301 + Math.floor(output / 100), data };
}
export const scCv = (output, value) => er(TO_CV, output, value);
export const scTrPulse = output => er(TO_TR_PULSE, output);
export const exParam = (param, value) => ({ addr: II.EX, data: [EX_PARAM, param & 0xff, ...be16(value)] });
/** a frame back into the line that made it */
export function decode(f) {
  const d = f.data;
  if (f.addr === II.JF && d[0] === JF_NOTE) return `JF.NOTE ${s16(d[1], d[2])} ${s16(d[3], d[4])}`;
  if (f.addr === II.JF && d[0] === JF_TR) return `JF.TR ${d[1]} ${d[2]}`;
  if (f.addr >= 0x31 && f.addr <= 0x33) {
    const output = (f.addr - 0x31) * 100 + d[1] + 1;
    if (d[0] === TO_CV) return `SC.CV ${output} ${s16(d[2], d[3])}`;
    if (d[0] === TO_TR_PULSE) return `SC.TR.P ${output}`;
  }
  if (f.addr === II.EX && d[0] === EX_PARAM) return `EX.P ${d[1]} ${s16(d[2], d[3])}`;
  return '?';
}
/** milliseconds on the wire at 100 kHz: start, then 9 clock beats per byte (8 bits and the ACK), then stop */
export const wireMs = frames => frames.reduce((bits, f) => bits + 1 + (1 + f.data.length) * 9 + 1, 0) / 100;
/** raw wire bytes (address byte first) -> the line */
export const sniff = bytes => (bytes[0] & 1 ? 'READ' : decode({ addr: bytes[0] >> 1, data: bytes.slice(1) }));

// ------------------------------------------------------------------ 6. scenes in flash, keys and the screen

export function fletcher16(bytes) {
  let a = 0, b = 0;
  for (const x of bytes) { a = (a + x) % 255; b = (b + a) % 255; }
  return (b << 8) | a;
}
export const MAGIC = [0x54, 0x54], VERSION = 2;
/** the body: the script's lines as text, then one pattern (len, wrap, start, end, then len values) */
export function body(scene, version = VERSION) {
  const out = [];
  out.push(scene.lines.length);
  for (const l of scene.lines) { out.push(l.length); for (const ch of l) out.push(ch.charCodeAt(0)); }
  const p = scene.pattern;
  out.push(p.len, p.wrap, p.start);
  if (version >= 2) out.push(p.end);
  for (let i = 0; i < p.len; i++) out.push(...be16(p.val[i]));
  return out;
}
export function pack(scene, version = VERSION) {
  const b = body(scene, version);
  const img = [...MAGIC, version, ...be16(b.length), ...b];
  return [...img, ...be16(fletcher16(img))];
}
export function checkImage(img) {
  if (img.length < 7 || img[0] !== MAGIC[0] || img[1] !== MAGIC[1]) return 'NOT A SCENE';
  if (img[2] > VERSION) return 'NEWER FORMAT';
  const len = (img[3] << 8) | img[4];
  if (5 + len + 2 > img.length) return 'CUT SHORT';
  const sum = (img[5 + len] << 8) | img[5 + len + 1];
  if (fletcher16(img.slice(0, 5 + len)) !== sum) return 'DAMAGED';
  return 'OK';
}
export function unpack(img) {
  const status = checkImage(img);
  if (status !== 'OK') return { status };
  const version = img[2];
  let at = 5;
  const take = () => img[at++];
  const lines = [];
  for (let n = take(); n > 0; n--) { let s = ''; for (let k = take(); k > 0; k--) s += String.fromCharCode(take()); lines.push(s); }
  const p = newPattern();
  p.len = take(); p.wrap = take(); p.start = take();
  p.end = version >= 2 ? take() : 63;
  for (let i = 0; i < p.len; i++) { const hi = take(), lo = take(); p.val[i] = s16(hi, lo); }
  return { status, scene: { lines, pattern: p } };
}

export const PAGE = 512;
/** NOR flash: erased bytes are 0xFF, programming can only clear bits, erasing is a whole page at a time */
export function flash(pages = 8) {
  const mem = new Uint8Array(pages * PAGE).fill(0xff), erases = new Array(pages).fill(0);
  let programs = 0;
  return {
    mem, erases,
    get programs() { return programs; },
    read: p => Array.from(mem.subarray(p * PAGE, (p + 1) * PAGE)),
    erasePage(p) { mem.fill(0xff, p * PAGE, (p + 1) * PAGE); erases[p]++; },
    program(p, bytes) { programs++; for (let i = 0; i < bytes.length && i < PAGE; i++) mem[p * PAGE + i] &= bytes[i]; },
  };
}
/** write a page for the least wear: nothing if it's already there, no erase if only 1s become 0s */
export function writePage(fl, p, bytes) {
  const old = fl.read(p);
  const want = old.map((b, i) => (i < bytes.length ? bytes[i] : b));
  if (want.every((b, i) => b === old[i])) return 'same';
  if (want.every((b, i) => (old[i] & b) === b)) { fl.program(p, want); return 'programmed'; }
  fl.erasePage(p); fl.program(p, want);
  return 'erased';
}

/** a USB HID key code (and the modifier byte) -> the character Teletype types (hid_to_ascii in libavr32/src/kbd.c) */
export const HID_SHIFT = 0x22, HID_ENTER = 0x28, HID_BACKSPACE = 0x2a, HID_SPACE = 0x2c;
export function hidToChar(code, mod = 0) {
  if (code >= 0x04 && code <= 0x1d) return String.fromCharCode(code + 0x3d);            // a..z -> 'A'..'Z'
  if (code >= 0x1e && code <= 0x27) {
    if (mod & HID_SHIFT) return '!@#$%^&*()'[code - 0x1e];
    return code === 0x27 ? '0' : String.fromCharCode(code + 0x13);                         // 1..9, then 0
  }
  if (code === HID_SPACE) return ' ';
  if (code === 0x2d) return mod & HID_SHIFT ? '_' : '-';
  if (code === 0x33) return mod & HID_SHIFT ? ':' : ';';
  if (code === 0x37) return mod & HID_SHIFT ? '>' : '.';
  return '';
}
/** the keys that went down in this 8-byte report: those in bytes 2..7 that weren't in the report before */
export const newKeys = (report, old) => report.slice(2, 8).filter(c => c !== 0 && !old.slice(2, 8).includes(c));
/** type a string as HID reports: each key down, then all keys up */
export function typeReports(text) {
  const out = [];
  for (const ch of text) {
    let code = 0, mod = 0;
    if (ch >= 'A' && ch <= 'Z') code = ch.charCodeAt(0) - 0x3d;
    else if (ch >= '1' && ch <= '9') code = ch.charCodeAt(0) - 0x13;
    else if (ch === '0') code = 0x27;
    else if (ch === ' ') code = HID_SPACE;
    else if (ch === '-') code = 0x2d;
    else if (ch === '.') code = 0x37;
    else if (ch === ';') code = 0x33;
    else if (ch === ':') { code = 0x33; mod = 0x02; }
    else if (ch === '\n') code = HID_ENTER;
    else if (ch === '\b') code = HID_BACKSPACE;
    out.push([mod, 0, code, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]);
  }
  return out;
}
