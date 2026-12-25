// wren.js: a tiny 8-bit teaching computer and its assembler. Pure JavaScript, no DOM (node tests it).
//
// wren is a cousin of nib (nib.fs, from the esolang guide): the same 256 bytes of memory and a
// program counter, but where nib keeps its numbers on a stack, wren keeps them in four registers.
//
//   registers  A B C D   one byte each
//   PC         the address of the next instruction        SP   the stack pointer (the stack grows down from ff)
//   flags      Z (the last result was zero)  C (carry: it went past 255, or below 0)
//   ports      DAC (0): a byte to the speaker, which takes 8000 a second
//              LEDS (1): eight lights, one per bit        PRINT (2): print the number
//   clock      1 MHz: each instruction costs a cycle per byte, plus one if it touches memory
//
// The deep chapter added (old programs run exactly as before):
//   ADC SBC    add and subtract with the carry, for numbers wider than a byte      ROL ROR   shift through the carry
//   ports      CHAR (3): print a letter       RAW (4): the speaker with no queue: the moment of the write is the sound
//              TIMER (5): interrupt every n cycles (0: off)       VEC (6): where the interrupt goes
//   EI DI      let interrupts in, keep them out      RETI  come back from one      WAIT  sleep until the next
//   An interrupt waits for the instruction in hand to end, pushes the flags and the way back, closes
//   the door (as DI does) and jumps to VEC. That costs 3 cycles. RETI undoes it.
//
//   assemble(text) -> { ok, bytes: Uint8Array(256), size, labels, listing, lineOf, error, line }
//   run(bytes, opts) -> { samples, prints, leds, ledLog, regs, flags, cycles, halted, error, ... }

export const PORTS = { DAC: 0, LEDS: 1, PRINT: 2, CHAR: 3, RAW: 4, TIMER: 5, VEC: 6 };
const PORT_NAMES = Object.keys(PORTS);
export const IRQ_COST = 3;
export const REGS = ['A', 'B', 'C', 'D'];
export const CLOCK = 1000000, RATE = 8000;

// [byte, name, operand kinds, what it does]. kinds: r register, n number, m [address], i [register], p port
export const OPS = [
  [0x00, 'BRK', '', 'stop'],
  [0x01, 'LOAD', 'r,n', 'r = n'], [0x02, 'LOAD', 'r,r', 'r = s'], [0x03, 'LOAD', 'r,m', 'r = memory[a]'], [0x04, 'LOAD', 'r,i', 'r = memory[s]'],
  [0x05, 'STORE', 'r,m', 'memory[a] = r'], [0x06, 'STORE', 'r,i', 'memory[s] = r'],
  [0x07, 'ADD', 'r,n', 'r = r + n'], [0x08, 'ADD', 'r,r', 'r = r + s'],
  [0x09, 'SUB', 'r,n', 'r = r - n'], [0x0a, 'SUB', 'r,r', 'r = r - s'],
  [0x0b, 'CMP', 'r,n', 'flags from r - n'], [0x0c, 'CMP', 'r,r', 'flags from r - s'],
  [0x0d, 'AND', 'r,n', 'r = r & n'], [0x0e, 'AND', 'r,r', 'r = r & s'],
  [0x0f, 'OR', 'r,n', 'r = r | n'], [0x10, 'OR', 'r,r', 'r = r | s'],
  [0x11, 'XOR', 'r,n', 'r = r ^ n'], [0x12, 'XOR', 'r,r', 'r = r ^ s'],
  [0x13, 'INC', 'r', 'r = r + 1'], [0x14, 'DEC', 'r', 'r = r - 1'], [0x15, 'SHL', 'r', 'r = r << 1'], [0x16, 'SHR', 'r', 'r = r >> 1'],
  [0x17, 'JMP', 'n', 'go to a'], [0x18, 'JZ', 'n', 'go to a if Z'], [0x19, 'JNZ', 'n', 'go to a unless Z'],
  [0x1a, 'JC', 'n', 'go to a if C'], [0x1b, 'JNC', 'n', 'go to a unless C'],
  [0x1c, 'CALL', 'n', 'push the way back, go to a'], [0x1d, 'RET', '', 'pop the way back, go there'],
  [0x1e, 'PUSH', 'r', 'push r'], [0x1f, 'POP', 'r', 'pop into r'],
  [0x20, 'OUT', 'p,r', 'send r to a port'], [0x21, 'OUT', 'p,n', 'send n to a port'],
  [0x22, 'NOP', '', 'do nothing for a cycle'],
  // the deep chapter
  [0x23, 'ADC', 'r,n', 'r = r + n + C'], [0x24, 'ADC', 'r,r', 'r = r + s + C'],
  [0x25, 'SBC', 'r,n', 'r = r - n - C'], [0x26, 'SBC', 'r,r', 'r = r - s - C'],
  [0x27, 'ROL', 'r', 'r = r << 1, C comes in at the bottom'], [0x28, 'ROR', 'r', 'r = r >> 1, C comes in at the top'],
  [0x29, 'EI', '', 'let interrupts in'], [0x2a, 'DI', '', 'keep interrupts out'],
  [0x2b, 'RETI', '', 'come back from an interrupt'], [0x2c, 'WAIT', '', 'sleep until the next interrupt'],
];
const FIRST = new Set(OPS.filter(o => o[0] <= 0x22).map(o => o[1]));   // the first chapter's names: the only ones a label may not use
const ALIAS = { JEQ: 'JZ', JNE: 'JNZ', JLT: 'JC', JGE: 'JNC', HALT: 'BRK', HLT: 'BRK', MOV: 'LOAD' };
const BYTE = new Map(OPS.map(o => [o[0], o]));
export const MNEMONICS = [...new Set(OPS.map(o => o[1]))];
const touchesMemory = b => b === 0x03 || b === 0x04 || b === 0x05 || b === 0x06 || b === 0x1c || b === 0x1d || b === 0x1e || b === 0x1f || b === 0x2b;
export const sizeOf = b => { const o = BYTE.get(b); if (!o) return 1; const k = o[2]; return !k ? 1 : (k === 'r' || k === 'n') ? 2 : (k === 'r,r' || k === 'r,i') ? 2 : 3; };
export const cyclesOf = b => sizeOf(b) + (touchesMemory(b) ? 1 : 0);

class AsmError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

/** split an operand list on commas that aren't inside quotes */
function splitArgs(s) {
  const out = []; let cur = '', q = false;
  for (const ch of s) { if (ch === "'" || ch === '"') q = !q; if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function assemble(text) {
  const lines = text.split('\n');
  const labels = new Map(Object.entries(PORTS));
  const items = [];                 // { line, label, op, args, addr, size }
  let line = 0;
  const fail = (msg, l = line) => { throw new AsmError(msg, l); };

  const num = (tok, pass2) => {
    tok = tok.trim();
    if (!tok) fail('A number is missing here.');
    if (tok[0] === '-' && !/[+-]/.test(tok.slice(1))) return -num(tok.slice(1), pass2);
    // a little arithmetic: label+1, table-2
    const parts = tok.match(/[+-]?[^+-]+/g);
    if (parts && parts.length > 1 && !/^'.*'$/.test(tok)) return parts.reduce((s, p) => s + (p[0] === '-' ? -num(p.slice(1), pass2) : num(p.replace(/^\+/, ''), pass2)), 0);
    let m;
    if ((m = tok.match(/^\$([0-9a-f]+)$/i)) || (m = tok.match(/^0x([0-9a-f]+)$/i))) return parseInt(m[1], 16);
    if ((m = tok.match(/^%([01]+)$/))) return parseInt(m[1], 2);
    if (/^\d+$/.test(tok)) return parseInt(tok, 10);
    if ((m = tok.match(/^'(.)'$/))) return m[1].charCodeAt(0);
    if (/^[A-Za-z_][\w.]*$/.test(tok)) {
      if (REGS.includes(tok.toUpperCase())) fail(`${tok} is a register, but a number or a label goes here.`);
      const key = [...labels.keys()].find(k => k === tok) ?? [...labels.keys()].find(k => k.toLowerCase() === tok.toLowerCase());
      if (key !== undefined) return labels.get(key);
      if (!pass2) return 0;
      fail(`I don't know "${tok}". Is there a line "${tok}:" somewhere (spelled the same)?`);
    }
    if (/^\$/.test(tok)) fail(`${tok}: after $ come hex digits, 0-9 and a-f.`);
    if (/^%/.test(tok)) fail(`${tok}: after % come binary digits, only 0 and 1.`);
    fail(`I can't read "${tok}" as a number. Decimal (42), hex ($2a) or binary (%101010).`);
  };
  const kindOf = a => {
    const u = a.toUpperCase();
    if (REGS.includes(u)) return 'r';
    const m = a.match(/^\[(.*)\]$/);
    if (m) return REGS.includes(m[1].trim().toUpperCase()) ? 'i' : 'm';
    return 'n';
  };

  try {
    // pass 1: what is on each line, how big it is, and where every label lands
    let addr = 0;
    for (line = 1; line <= lines.length; line++) {
      let src = lines[line - 1];
      for (let i = 0; i < src.length; i++) {                                 // a ; starts a comment, unless it's ';' or inside "..."
        if (src[i] === "'" && src[i + 2] === "'") { i += 2; continue; }
        if (src[i] === '"') { const e = src.indexOf('"', i + 1); if (e > 0) { i = e; continue; } }
        if (src[i] === ';') { src = src.slice(0, i); break; }
      }
      src = src.trim();
      if (!src) continue;
      let m;
      if ((m = src.match(/^([A-Za-z_][\w.]*)\s*=\s*(.+)$/))) {                 // speed = 20
        if (REGS.includes(m[1].toUpperCase())) fail(`${m[1]} is a register: to put a number in it, write LOAD ${m[1]}, ${m[2]}.`);
        labels.set(m[1], num(m[2], true)); continue;
      }
      while ((m = src.match(/^([A-Za-z_][\w.]*):\s*(.*)$/))) {                 // loop:
        const name = m[1];
        if (REGS.includes(name.toUpperCase()) || FIRST.has(name.toUpperCase())) fail(`"${name}" can't be a label: it's a ${REGS.includes(name.toUpperCase()) ? 'register' : 'instruction'} name.`);
        if (labels.has(name) && !(name in PORTS)) fail(`There are two labels called ${name}. Each name only once.`);
        labels.set(name, addr);
        items.push({ line, label: name, addr, size: 0 });
        src = m[2].trim();
      }
      if (!src) continue;
      const sp = src.search(/\s/);
      const word = (sp < 0 ? src : src.slice(0, sp)).toUpperCase().replace(/^\./, '');
      const rest = sp < 0 ? '' : src.slice(sp + 1).trim();
      const args = splitArgs(rest);
      if (word === 'ORG') { addr = num(rest, true); if (addr > 255) fail('ORG goes past the end of memory (255).'); continue; }
      if (word === 'DATA' || word === 'DB' || word === 'BYTE') {
        if (!args.length) fail('DATA needs some numbers after it: DATA 1, 2, 3.');
        let size = 0;
        for (const a of args) { const q = a.match(/^"(.*)"$/); size += q ? q[1].length : 1; }
        items.push({ line, op: 'DATA', args, addr, size });
        addr += size;
      } else {
        const name = ALIAS[word] || word;
        const forms = OPS.filter(o => o[1] === name);
        if (!forms.length) {
          const near = MNEMONICS.find(n => n.startsWith(name.slice(0, 2)));
          fail(`wren doesn't know "${word}".` + (near ? ` Did you mean ${near}?` : ' Look at the instruction table under the bench.'));
        }
        const want = args.map((a, i) => (forms[0][2].split(',')[i] === 'p' ? 'p' : kindOf(a))).join(',');
        let op = forms.find(o => o[2] === want) || forms.find(o => o[2].replace('p', 'r') === want.replace('p', 'r'));
        if (name === 'OUT' && args.length === 2) op = forms.find(o => o[2] === (kindOf(args[1]) === 'r' ? 'p,r' : 'p,n'));
        if (!op) {
          const shapes = forms.map(o => name + ' ' + o[2].split(',').filter(Boolean).map(k => ({ r: 'A', n: '5', m: '[label]', i: '[B]', p: 'DAC' })[k]).join(', ')).join('   or   ');
          fail(`${name} doesn't take that. It's written like: ${shapes}`);
        }
        const size = sizeOf(op[0]);
        items.push({ line, op: op[1], code: op[0], kinds: op[2], args, addr, size });
        addr += size;
      }
      if (addr > 256) fail(`The program doesn't fit: wren only has 256 bytes of memory.`);
    }
    // pass 2: the bytes
    const bytes = new Uint8Array(256), lineOf = new Int16Array(256).fill(0), used = new Uint8Array(256);
    const listing = [];
    for (const it of items) {
      line = it.line;
      if (!it.op) continue;
      const out = [];
      if (it.op === 'DATA') {
        for (const a of it.args) { const q = a.match(/^"(.*)"$/); if (q) for (const ch of q[1]) out.push(ch.charCodeAt(0)); else out.push(num(a, true)); }
      } else {
        out.push(it.code);
        const kinds = it.kinds ? it.kinds.split(',') : [];
        const reg = a => REGS.indexOf(a.replace(/[[\]]/g, '').trim().toUpperCase());
        if (kinds.length === 1) out.push(kinds[0] === 'r' ? reg(it.args[0]) : num(it.args[0], true));
        else if (kinds.length === 2) {
          const [k1, k2] = kinds;
          if (k1 === 'r' && (k2 === 'r' || k2 === 'i')) out.push((reg(it.args[0]) << 4) | reg(it.args[1]));
          else {
            out.push(k1 === 'p' ? num(it.args[0], true) : reg(it.args[0]));
            out.push(k2 === 'r' ? reg(it.args[1]) : num(k2 === 'm' ? it.args[1].slice(1, -1) : it.args[1], true));
          }
        }
      }
      for (const [k, b] of out.entries()) {
        if (b > 255 || b < -128) fail(`${b} doesn't fit in a byte: a byte holds 0 to 255.`);
        const at = it.addr + k;
        if (used[at]) fail(`Two things want address ${hex(at)}: an ORG put code on top of other code.`);
        used[at] = 1; bytes[at] = b & 0xff; lineOf[at] = it.line;
      }
      listing.push({ line: it.line, addr: it.addr, bytes: out.map(b => b & 0xff) });
    }
    const size = Math.max(0, ...items.map(i => i.addr + i.size));
    const named = new Map([...labels].filter(([k]) => !(k in PORTS)));
    return { ok: true, bytes, size, labels: named, listing, lineOf };
  } catch (e) {
    if (!(e instanceof AsmError)) throw e;
    return { ok: false, error: e.message, line: e.line };
  }
}

export const hex = (v, n = 2) => '$' + v.toString(16).padStart(n, '0');

/** the instruction at addr, as text */
export function disasm(mem, addr) {
  const b = mem[addr & 0xff], o = BYTE.get(b);
  if (!o) return { text: 'DATA ' + hex(b), size: 1 };
  const k = o[2] ? o[2].split(',') : [];
  const x = mem[(addr + 1) & 0xff], y = mem[(addr + 2) & 0xff];
  const R = i => REGS[i & 3] || '?';
  let args = [];
  if (k.length === 1) args = [k[0] === 'r' ? R(x) : hex(x)];
  else if (k.length === 2) {
    if (k[0] === 'r' && k[1] === 'r') args = [R(x >> 4), R(x & 15)];
    else if (k[0] === 'r' && k[1] === 'i') args = [R(x >> 4), '[' + R(x & 15) + ']'];
    else if (k[0] === 'p') args = [PORT_NAMES[x] || hex(x), k[1] === 'r' ? R(y) : String(y)];
    else args = [R(x), k[1] === 'm' ? '[' + hex(y) + ']' : String(y)];
  }
  return { text: o[1] + (args.length ? ' ' + args.join(', ') : ''), size: sizeOf(b) };
}

// ------------------------------------------------------------------ the machine

export class Wren {
  constructor(bytes) { this.reset(bytes); }
  reset(bytes = this.rom) {
    this.rom = bytes ? Uint8Array.from(bytes) : new Uint8Array(256);
    this.mem = Uint8Array.from(this.rom);
    this.r = [0, 0, 0, 0]; this.pc = 0; this.sp = 0; this.z = 0; this.c = 0;
    this.cycles = 0; this.steps = 0; this.halted = false; this.error = null;
    this.samples = []; this.prints = []; this.leds = 0; this.ledLog = [];
    this.lastWrite = -1; this.written = -1; this.sampleCycles = [];
    // the deep chapter: letters, the speaker with no queue, the timer and its interrupt
    this.text = ''; this.rawT = []; this.rawV = [];
    this.timer = 0; this.timerNext = 0; this.vec = 0; this.ie = 0; this.pending = 0; this.inIsr = 0;
    this.irqs = 0; this.missed = 0; this.isrStart = 0; this.isrCycles = []; this.latency = [];
  }
  get flagByte() { return this.c | (this.z << 1); }
  /** one instruction. false when it stopped (BRK or a mistake) */
  step() {
    if (this.halted) return false;
    if (this.timer) {
      // the timer ticks on its own; the interrupt has to wait for an instruction to end, and for EI
      while (this.cycles >= this.timerNext) { if (this.pending) this.missed++; this.pending = 1; this.timerNext += this.timer; }
      if (this.pending && this.ie) {
        const mm = this.mem;
        this.latency.push(this.cycles - (this.timerNext - this.timer));
        this.sp = (this.sp - 1) & 0xff; mm[this.sp] = this.flagByte;
        this.sp = (this.sp - 1) & 0xff; mm[this.sp] = this.pc; this.written = this.sp;
        this.pending = 0; this.ie = 0; this.inIsr++; this.irqs++;
        this.isrStart = this.cycles; this.cycles += IRQ_COST; this.pc = this.vec;
        return true;
      }
    }
    const m = this.mem, at = this.pc, b = m[at], o = BYTE.get(b);
    if (!o) { this.halted = true; this.error = `wren found ${hex(b)} at ${hex(at)}, which isn't an instruction. Did the program run into its DATA? (A BRK or a JMP before the data stops that.)`; return false; }
    const x = m[(at + 1) & 0xff], y = m[(at + 2) & 0xff];
    let next = (at + sizeOf(b)) & 0xff;
    this.cycles += cyclesOf(b); this.steps++;
    const r = this.r;
    const flags = (v, carry) => { this.z = (v & 0xff) === 0 ? 1 : 0; this.c = carry ? 1 : 0; return v & 0xff; };
    const push = v => { this.sp = (this.sp - 1) & 0xff; m[this.sp] = v & 0xff; this.written = this.sp; };
    const pop = () => { const v = m[this.sp]; this.sp = (this.sp + 1) & 0xff; return v; };
    const rs = () => [x >> 4 & 3, x & 3];
    this.written = -1;
    switch (b) {
      case 0x00: this.halted = true; this.pc = at; return false;
      case 0x01: r[x & 3] = y; break;
      case 0x02: { const [d, s] = rs(); r[d] = r[s]; break; }
      case 0x03: r[x & 3] = m[y]; break;
      case 0x04: { const [d, s] = rs(); r[d] = m[r[s]]; break; }
      case 0x05: m[y] = r[x & 3]; this.written = y; break;
      case 0x06: { const [d, s] = rs(); m[r[s]] = r[d]; this.written = r[s]; break; }
      case 0x07: r[x & 3] = flags(r[x & 3] + y, r[x & 3] + y > 255); break;
      case 0x08: { const [d, s] = rs(); r[d] = flags(r[d] + r[s], r[d] + r[s] > 255); break; }
      case 0x09: r[x & 3] = flags(r[x & 3] - y, r[x & 3] < y); break;
      case 0x0a: { const [d, s] = rs(); r[d] = flags(r[d] - r[s], r[d] < r[s]); break; }
      case 0x0b: flags(r[x & 3] - y, r[x & 3] < y); break;
      case 0x0c: { const [d, s] = rs(); flags(r[d] - r[s], r[d] < r[s]); break; }
      case 0x0d: r[x & 3] = flags(r[x & 3] & y, 0); break;
      case 0x0e: { const [d, s] = rs(); r[d] = flags(r[d] & r[s], 0); break; }
      case 0x0f: r[x & 3] = flags(r[x & 3] | y, 0); break;
      case 0x10: { const [d, s] = rs(); r[d] = flags(r[d] | r[s], 0); break; }
      case 0x11: r[x & 3] = flags(r[x & 3] ^ y, 0); break;
      case 0x12: { const [d, s] = rs(); r[d] = flags(r[d] ^ r[s], 0); break; }
      case 0x13: r[x & 3] = flags(r[x & 3] + 1, r[x & 3] === 255); break;
      case 0x14: r[x & 3] = flags(r[x & 3] - 1, r[x & 3] === 0); break;
      case 0x15: r[x & 3] = flags(r[x & 3] << 1, r[x & 3] & 0x80); break;
      case 0x16: r[x & 3] = flags(r[x & 3] >> 1, r[x & 3] & 1); break;
      case 0x17: next = x; break;
      case 0x18: if (this.z) next = x; break;
      case 0x19: if (!this.z) next = x; break;
      case 0x1a: if (this.c) next = x; break;
      case 0x1b: if (!this.c) next = x; break;
      case 0x1c: push(next); next = x; break;
      case 0x1d: next = pop(); break;
      case 0x1e: push(r[x & 3]); break;
      case 0x1f: r[x & 3] = pop(); break;
      case 0x20: case 0x21: this.out(x, b === 0x20 ? r[y & 3] : y); break;
      case 0x22: break;
      case 0x23: { const v = r[x & 3] + y + this.c; r[x & 3] = flags(v, v > 255); break; }
      case 0x24: { const [d, s] = rs(); const v = r[d] + r[s] + this.c; r[d] = flags(v, v > 255); break; }
      case 0x25: { const v = r[x & 3] - y - this.c; r[x & 3] = flags(v, v < 0); break; }
      case 0x26: { const [d, s] = rs(); const v = r[d] - r[s] - this.c; r[d] = flags(v, v < 0); break; }
      case 0x27: r[x & 3] = flags((r[x & 3] << 1) | this.c, r[x & 3] & 0x80); break;
      case 0x28: r[x & 3] = flags((r[x & 3] >> 1) | (this.c << 7), r[x & 3] & 1); break;
      case 0x29: this.ie = 1; break;
      case 0x2a: this.ie = 0; break;
      case 0x2b: {
        if (!this.inIsr) { this.halted = true; this.pc = at; this.error = 'RETI, but no interrupt was being handled. RET comes back from a CALL; RETI only from an interrupt.'; return false; }
        next = pop(); const f = pop(); this.c = f & 1; this.z = (f >> 1) & 1;
        this.ie = 1; this.inIsr--; this.isrCycles.push(this.cycles - this.isrStart);
        break;
      }
      case 0x2c:
        if (!this.timer || !this.ie) { this.halted = true; this.pc = at; this.error = 'WAIT with nothing to wake it: ' + (this.timer ? 'interrupts are closed (EI opens them).' : 'the timer is off (OUT TIMER, 125 starts it).') + ' wren would sleep for ever.'; return false; }
        if (!this.pending && this.cycles < this.timerNext) this.cycles = this.timerNext;
        break;
    }
    this.pc = next;
    return true;
  }
  out(port, v) {
    if (port === 0) {
      this.samples.push(v);
      if (this.lastWrite >= 0) this.sampleCycles.push(this.cycles - this.lastWrite);
      this.lastWrite = this.cycles;
    } else if (port === 1) { this.leds = v; this.ledLog.push(v); }
    else if (port === 2) this.prints.push(v);
    else if (port === 3) { if (this.text.length < 4000) this.text += String.fromCharCode(v); }
    else if (port === 4) { this.rawT.push(this.cycles); this.rawV.push(v); }
    else if (port === 5) { this.timer = v; this.timerNext = this.cycles + v; this.pending = 0; }
    else if (port === 6) this.vec = v;
  }
  get regs() { return { a: this.r[0], b: this.r[1], c: this.r[2], d: this.r[3] }; }
}

/** run a program fast: until BRK, a mistake, `seconds` of sound, or too many cycles */
export function run(bytes, { seconds = 3, maxCycles = 4e6 } = {}) {
  const w = new Wren(bytes);
  const maxSamples = Math.round(seconds * RATE);
  const rawEnd = seconds * CLOCK;
  while (w.step()) {
    if (w.samples.length >= maxSamples || w.cycles >= maxCycles) break;
    if ((w.timer || w.rawT.length) && w.cycles >= rawEnd) break;          // a program that keeps its own time: listen for `seconds` of its clock
  }
  const sc = w.sampleCycles, cps = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0;
  const stat = a => { let lo = Infinity, hi = 0, sum = 0; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; sum += v; } return a.length ? { n: a.length, min: lo, max: hi, mean: sum / a.length } : { n: 0, min: 0, max: 0, mean: 0 }; };
  // RAW has no queue: what the speaker does is the level at each moment. For the analysers, look at it 8000 times a second.
  let samples = Uint8Array.from(w.samples), raw = null;
  if (w.rawT.length) {
    const gaps = []; for (let i = 1; i < w.rawT.length; i++) gaps.push(w.rawT[i] - w.rawT[i - 1]);
    const g = stat(gaps);
    raw = { writes: w.rawT.length, gapMin: g.min, gapMax: g.max, gapMean: g.mean, jitter: g.max - g.min, t: w.rawT, v: w.rawV, cycles: w.cycles };
    if (!w.samples.length) {
      const per = CLOCK / RATE, n = Math.floor(w.cycles / per);
      samples = new Uint8Array(n);
      let k = 0, level = 128;
      for (let i = 0; i < n; i++) { const t = i * per + per - 1; while (k < w.rawT.length && w.rawT[k] <= t) level = w.rawV[k++]; samples[i] = level; }
    }
  }
  const isr = stat(w.isrCycles), lat = stat(w.latency);
  return {
    samples, prints: w.prints, leds: w.leds, ledLog: w.ledLog,
    regs: w.regs, flags: { z: w.z, c: w.c }, pc: w.pc, sp: w.sp, mem: w.mem, halted: w.halted, error: w.error,
    cycles: w.cycles, steps: w.steps, cps, maxGap: sc.length ? Math.max(...sc) : 0, machine: w,
    text: w.text, raw, irq: { count: w.irqs, missed: w.missed, timer: w.timer, isrMax: isr.max, isrMean: isr.mean, latMin: lat.min, latMax: lat.max },
  };
}

// ------------------------------------------------------------------ listening to the output (for the checks)

/** the repeating length of a stream of samples (in samples), or 0 if it doesn't repeat */
export function period(s, skip = 0) {
  const a = s.subarray ? s.subarray(skip) : s.slice(skip);
  const n = Math.min(a.length, 6000);
  for (let lag = 2; lag <= Math.min(2048, n / 2); lag++) {
    let diff = 0;
    for (let i = 0; i + lag < n; i++) { diff += Math.abs(a[i] - a[i + lag]); if (diff > n) break; }
    if (diff / (n - lag) < 0.5) return lag;
  }
  return 0;
}
/** the pitch in Hz, by counting upward crossings of the middle (for waves whose length isn't a whole number of samples) */
export function freq(s, rate = RATE) {
  let lo = 255, hi = 0;
  for (const v of s) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (hi - lo < 2) return 0;
  const mid = (lo + hi) / 2;
  let first = -1, last = -1, n = 0;
  for (let i = 1; i < s.length; i++) if (s[i - 1] < mid && s[i] >= mid) { if (first < 0) first = i; last = i; n++; }
  return n >= 3 ? (n - 1) * rate / (last - first) : 0;
}
/** how many different values appear */
export const distinct = s => new Set(s).size;
/** the shape of one period: 'square', 'saw' (rising), 'ramp' (falling), 'triangle' or 'other' */
export function shape(s) {
  const p = period(s);
  if (!p) return 'other';
  if (distinct(s.slice(0, p * 4)) === 2) return 'square';
  const one = Array.from(s.slice(0, p * 2));
  let ups = 0, downs = 0, flats = 0;
  for (let i = 1; i < one.length; i++) { const d = one[i] - one[i - 1]; if (d > 0) ups++; else if (d < 0) downs++; else flats++; }
  const per = x => x / 2;
  if (per(downs) <= 1 && per(ups) >= 2) return 'saw';
  if (per(ups) <= 1 && per(downs) >= 2) return 'ramp';
  // a triangle rises then falls: count direction changes in one period
  let turns = 0, dir = 0;
  for (let i = 1; i < one.length; i++) { const d = Math.sign(one[i] - one[i - 1]); if (d && dir && d !== dir) turns++; if (d) dir = d; }
  if (per(turns) <= 2 && per(ups) >= 2 && per(downs) >= 2) return 'triangle';
  return 'other';
}
/** a square-wave melody as [[period, how many waves], ...]: one entry per note */
export function notes(s) {
  const out = [];
  let i = 0;
  const n = s.length;
  const edges = [];
  for (i = 1; i < n; i++) if (s[i] > s[i - 1] && s[i] > 128 && s[i - 1] <= 128) edges.push(i);   // each rising edge starts a wave
  for (let k = 1; k < edges.length; k++) {
    const p = edges[k] - edges[k - 1];
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - p) <= 1) last[1]++; else out.push([p, 1]);
  }
  return out.filter(([, c]) => c >= 3);
}
