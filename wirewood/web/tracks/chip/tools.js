// tools.js: the "build the tools" lesson. The learner writes an assembler and a virtual machine in
// JavaScript; this file runs their code and holds it against the real wren (wren.js). No DOM: node tests it.
//
//   load(code)                 run the learner's JavaScript once -> { ok, fns, prints, error, line, output }
//   tryEncode(fns, lines)      their encode(line) against wren's assembler, line by line
//   tryAssemble(fns, programs) their assemble(text) against wren's, byte by byte
//   tryVM(fns, programs)       their run(bytes) against wren's machine: what it printed, the registers
//   tryChain(fns, programs)    their assembler feeding their machine
//   tryCalls(fns, name, tests) one function of theirs on a few inputs, against the answers: [[args, want, label], ...]
//   tryPlay(fns, name)         the program in their SONG, through their assembler and machine, against wren's sound
//   verdict(rows)              true, or the first thing that differs, said so it helps
import { guard } from '../signal/dsp.js';
import { assemble as wrenAssemble, run as wrenRun } from './wren.js';

export const NAMES = ['REG', 'PORT', 'OPS', 'words', 'value', 'encode', 'labels', 'assemble', 'step', 'run', 'SONG'];

const lineOf = e => {
  const l = e && e.line ? e.line - 3 : +((String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1]) - 3;
  return l > 0 ? l : undefined;
};

/** JavaScript's error messages, said more kindly */
export function friendly(e) {
  const m = String(e && e.message || e);
  let v;
  if ((v = m.match(/Can't find variable: (\w+)/) || m.match(/(\w+) is not defined/))) return `I don't know "${v[1]}". Is it spelled the same everywhere (capitals count)?`;
  if (/Unexpected end of script|Unexpected end of input/.test(m)) return 'The code stops in the middle: is a ( { or [ missing its partner?';
  if (/undefined is not an object|Cannot read propert/.test(m)) return m + ': something here is empty (undefined). A word that isn\'t in the table, or an index past the end?';
  if (/is not a function/.test(m)) return m + ': check the spelling.';
  return m;
}

const show = x => (typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x));

/** run the code once; give back the functions and tables it made */
export function load(code, more = []) {
  const prints = [];
  const print = (...a) => { if (prints.length < 80) prints.push(a.map(show).join(' ')); };
  const hex = b => (typeof b === 'number' && b === b ? b.toString(16).padStart(2, '0') : String(b));
  const ret = [...new Set([...NAMES, ...more])].map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  let make;
  try { make = new Function('print', 'hex', '"use strict"; let __ww = 0; {\n' + guard(String(code || ''), '__ww', 2e7) + `\n;return { ${ret} } }`); }
  catch (e) { return { ok: false, fns: {}, prints, error: friendly(e), line: lineOf(e), output: '' }; }
  let fns;
  try { fns = make(print, hex); }
  catch (e) { return { ok: false, fns: {}, prints, error: friendly(e), line: lineOf(e), output: prints.join('\n') }; }
  return { ok: true, fns, prints, output: prints.join('\n') };
}

const call = (fns, name, ...args) => {
  const f = fns && fns[name];
  if (typeof f !== 'function') return { error: `I can't find a function called ${name}. Is it spelled the same?` };
  try { return { value: f(...args) }; } catch (e) { return { error: `${name}( ) stopped: ${friendly(e)}` }; }
};
const isByte = b => Number.isInteger(b) && b >= 0 && b <= 255;
const list = v => (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v) : null);
const firstDiff = (a, b) => { const n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i; return -1; };

/** wren's own bytes for a program */
export function realBytes(text) {
  const a = wrenAssemble(text);
  if (!a.ok) throw new Error('the test program does not assemble: ' + a.error);
  return Array.from(a.bytes.slice(0, a.size));
}
/** wren's own run of some bytes: what a virtual machine has to match */
export function realRun(bytes) {
  const mem = new Uint8Array(256); mem.set(bytes.slice(0, 256));
  const r = wrenRun(mem, { seconds: 1, maxCycles: 400000 });
  return { prints: r.prints.slice(), r: [r.regs.a, r.regs.b, r.regs.c, r.regs.d], halted: r.halted, sp: r.sp };
}

function compareBytes(got, real) {
  if (got.error) return { ok: false, error: got.error, real };
  const mine = list(got.value);
  if (!mine) return { ok: false, real, error: `it gave back ${show(got.value)}: I wanted a list of bytes, like [1, 0, 5].` };
  const at = firstDiff(mine, real);
  return { ok: at < 0, mine, real, at };
}

export function tryEncode(fns, lines) {
  return lines.map(line => Object.assign({ name: line.trim(), text: line }, compareBytes(call(fns, 'encode', line), realBytes(line))));
}
export function tryAssemble(fns, programs) {
  return programs.map(([name, text]) => Object.assign({ name, text }, compareBytes(call(fns, 'assemble', text), realBytes(text))));
}

function compareRun(got, real, bytes) {
  if (got.error) return { ok: false, error: got.error, real, bytes };
  const m = got.value;
  if (!m || typeof m !== 'object') return { ok: false, real, bytes, error: `run( ) gave back ${show(m)}: it should give back the machine (return m).` };
  const prints = list(m.prints), r = list(m.r);
  if (!prints || !r) return { ok: false, real, bytes, error: 'the machine that comes back needs m.prints (a list) and m.r (the four registers).' };
  const ok = firstDiff(prints, real.prints) < 0 && firstDiff(r.slice(0, 4), real.r) < 0 && !!m.halted === real.halted;
  return { ok, mine: { prints, r: r.slice(0, 4), halted: !!m.halted }, real, bytes };
}
/** their run(bytes), given bytes from wren's own assembler (so only the machine is on trial) */
export function tryVM(fns, programs) {
  return programs.map(([name, text]) => { const bytes = realBytes(text); return Object.assign({ name, text }, compareRun(call(fns, 'run', bytes.slice()), realRun(bytes), bytes)); });
}
/** their assembler feeding their machine; `want` is what should be printed (for instructions wren doesn't have) */
export function tryChain(fns, programs) {
  return programs.map(([name, text, want]) => {
    const a = call(fns, 'assemble', text);
    if (a.error) return { name, text, ok: false, error: a.error };
    const bytes = list(a.value);
    if (!bytes || !bytes.every(isByte)) return { name, text, ok: false, error: `assemble( ) gave ${show(a.value)}: every entry must be a byte (0 to 255).` };
    const real = want ? { prints: want, r: null, halted: true } : realRun(realBytes(text));
    const got = call(fns, 'run', bytes.slice());
    if (got.error) return { name, text, ok: false, error: got.error, real, bytes };
    const m = got.value, prints = m && list(m.prints);
    if (!prints) return { name, text, ok: false, real, bytes, error: 'run( ) should give back the machine, with m.prints.' };
    return { name, text, bytes, real, mine: { prints, r: list(m.r) || [], halted: !!m.halted }, ok: firstDiff(prints, real.prints) < 0 && !!m.halted };
  });
}

/** one function of theirs, called with each list of arguments */
export function tryCalls(fns, name, tests) {
  return tests.map(([args, want, label]) => {
    const got = call(fns, name, ...JSON.parse(JSON.stringify(args)));
    const row = { name: label || `${name}(${args.map(show).join(', ')})`, answer: true, real: want };
    if (got.error) return Object.assign(row, { ok: false, error: got.error });
    return Object.assign(row, { mine: got.value, ok: JSON.stringify(got.value) === JSON.stringify(want) });
  });
}

/** their own program, on their own tools: every sample has to be the one wren sends */
export function tryPlay(fns) {
  const text = fns && fns.SONG, name = 'your song';
  if (typeof text !== 'string') return [{ name, ok: false, error: 'I can\'t find SONG. It should be the text of a wren program, between ` and `.' }];
  const a = wrenAssemble(text);
  if (!a.ok) return [{ name, text, ok: false, error: `wren itself can't assemble the song. Line ${a.line}: ${a.error}` }];
  const w = wrenRun(a.bytes, { seconds: 4, maxCycles: 4e6 });
  if (w.error) return [{ name, text, ok: false, error: 'wren stopped in the middle of the song: ' + w.error }];
  const bytes = call(fns, 'assemble', text);
  if (bytes.error) return [{ name, text, ok: false, error: bytes.error }];
  const cmp = compareBytes(bytes, Array.from(a.bytes.slice(0, a.size)));
  if (!cmp.ok) return [Object.assign({ name, text }, cmp)];
  const got = call(fns, 'run', cmp.mine.slice());
  if (got.error) return [{ name, text, ok: false, error: got.error }];
  const m = got.value, s = m && list(m.samples);
  if (!s) return [{ name, text, ok: false, error: 'the machine that comes back needs m.samples: the list of every byte sent to the DAC.' }];
  const at = firstDiff(s, w.samples);
  const row = { name, text, samples: s, wren: w.samples, halted: w.halted, ok: at < 0 && s.length > 0 };
  if (!w.halted) return [Object.assign(row, { ok: false, error: 'the song never reaches a BRK. Let it end within four seconds, so that both machines can finish it.' })];
  if (!s.length) row.error = 'no samples: does OUT to port 0 (DAC) put the byte into m.samples?';
  else if (at >= 0) row.error = at >= s.length ? `your machine stopped after ${s.length} samples, wren sends ${w.samples.length}. Is there a limit on the number of turns?` : `sample ${at + 1} is ${show(s[at])} on your machine and ${w.samples[at]} on wren. Which instruction does the song use that you haven't built?`;
  return [row];
}

const hx = b => (isByte(b) ? b.toString(16).padStart(2, '0') : String(b));
/** true, or what to tell the learner about the first row that isn't right */
export function verdict(rows) {
  for (const row of rows) {
    if (row.ok) continue;
    const what = row.name.includes('\n') ? 'the test program' : `"${row.name}"`;
    if (row.error) return `${what}: ${row.error}`;
    if (row.answer) return `${what} should give ${show(row.real)}, and yours gives ${show(row.mine)}.`;
    if (row.mine && Array.isArray(row.mine)) {
      const i = row.at, mine = row.mine, real = row.real;
      if (i >= mine.length) return `${what}: your bytes stop after ${mine.length}, wren's go on (${real.length} in all). The next one should be ${hx(real[i])}.`;
      if (i >= real.length) return `${what}: you made ${mine.length} bytes, wren makes ${real.length}. Is a label or a comment turning into bytes?`;
      if (!isByte(mine[i])) return `${what}: byte ${i} came out as ${show(mine[i])}, not a number from 0 to 255. wren has ${hx(real[i])} there. A name that wasn't known yet?`;
      return `${what}: byte ${i} is ${hx(mine[i])}, wren's is ${hx(real[i])}. Yours: ${mine.map(hx).join(' ')}`;
    }
    if (row.mine) {
      const { prints, r, halted } = row.mine, real = row.real;
      if (firstDiff(prints, real.prints) >= 0) return `${what}: your machine printed ${prints.join(' ') || 'nothing'}; wren prints ${real.prints.join(' ')}.`;
      if (!halted) return `${what}: your machine never reached BRK (it ran out of turns). Does every instruction move the pc on?`;
      if (real.r) return `${what}: it printed the right things, but the registers ended as ${r.join(' ')} and wren's as ${real.r.join(' ')}.`;
    }
    return `${what}: not the same as wren yet.`;
  }
  return true;
}

// ------------------------------------------------------------------ what the lesson tests with

export const LINES = ['LOAD A, 5', 'ADD B, $10', 'OUT PRINT, A', 'DEC D', 'BRK'];
export const COUNTDOWN = `  LOAD B, 5
again:
  OUT PRINT, B
  DEC B
  JNZ again
  BRK
`;
export const FORWARD = `  LOAD A, 3
loop:
  OUT PRINT, A
  DEC A
  JZ done          ; done is further down: not known yet
  JMP loop
done:
  BRK
`;
export const SUBS = `  LOAD A, 7
  CALL show        ; show is at the very end
  ADD A, 250       ; goes past 255: wraps
  CALL show
  BRK

show:
  OUT PRINT, A     ; print A
  RET
`;
export const WRAP = `  LOAD A, 250
  ADD A, 10
  OUT PRINT, A
  LOAD C, 3
tri:
  ADD D, 5
  DEC C
  JNZ tri
  OUT PRINT, D
  BRK
`;
export const NESTED = `  LOAD A, 1
  CALL twice
  CALL twice
  OUT PRINT, A
  LOAD B, 9
  SUB B, 4
  CMP B, 5
  JZ same
  OUT PRINT, B
same:
  INC B
  OUT PRINT, B
  BRK

twice:
  CALL once
  CALL once
  RET
once:
  ADD A, 10
  OUT PRINT, A
  RET
`;
export const DOUBLE = `  LOAD A, 21
  DBL A
  OUT PRINT, A
  LOAD B, 200
  DBL B
  OUT PRINT, B
  BRK
`;
