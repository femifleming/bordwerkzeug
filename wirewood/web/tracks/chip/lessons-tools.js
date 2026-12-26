// chip, the deep chapter, part two: the learner builds an assembler and a virtual machine in JavaScript.
// The tools bench (deep-bench.js) runs their code beside the real wren and compares byte by byte.
import { COUNTDOWN, FORWARD, SUBS, WRAP, NESTED, DOUBLE } from './tools.js';

const J = String.raw;
export const ok = r => (r.error ? r.error : r.verdict);

export const TABLE = (extra = '') => J`const REG = { A: 0, B: 1, C: 2, D: 3 };
const PORT = { DAC: 0, LEDS: 1, PRINT: 2 };

// the first byte of each instruction we know
const OPS = {
  BRK: 0x00, LOAD: 0x01, ADD: 0x07, SUB: 0x09, CMP: 0x0b,
  INC: 0x13, DEC: 0x14, JMP: 0x17, JZ: 0x18, JNZ: 0x19,
  CALL: 0x1c, RET: 0x1d, OUT: 0x20,${extra}
};

// 'LOAD A, 5  ; five' -> ['LOAD', 'A', '5']
function words(line) {
  return line.split(';')[0].split(/[\s,]+/).filter(w => w);
}
`;
const VALUE1 = J`
// what an operand is worth: 'A' -> 0, 'PRINT' -> 2, '$10' -> 16
function value(w) {
  if (w in REG) return REG[w];
  if (w in PORT) return PORT[w];
  if (w[0] === '$') return parseInt(w.slice(1), 16);
  return Number(w);
}
`;
const ENC_START = TABLE() + VALUE1 + J`
// 'LOAD A, 5' -> [1, 0, 5]
function encode(line) {
  const [name, ...args] = words(line);
  return [];
}

print(encode('LOAD A, 5'));
`;
const ENC = J`
// 'LOAD A, 5' -> [1, 0, 5]
function encode(line) {
  const [name, ...args] = words(line);
  return [OPS[name], ...args.map(value)];
}
`;
const VALUE2 = J`
let labels = {};

// what an operand is worth; a label is worth its address
function value(w) {
  if (w in REG) return REG[w];
  if (w in PORT) return PORT[w];
  if (w in labels) return labels[w];
  if (w[0] === '$') return parseInt(w.slice(1), 16);
  return Number(w);
}
`;
const ASM_START = TABLE() + VALUE2 + ENC + J`
// a whole program -> its bytes
function assemble(text) {
  labels = {};
  const bytes = [];
  for (const line of text.split('\n')) {
    const w = words(line);
    if (!w.length) continue;
    if (w[0].endsWith(':')) labels[w[0].slice(0, -1)] = bytes.length;
    else bytes.push(...encode(line));
  }
  return bytes;
}
`;
export const ASM = J`
// a whole program -> its bytes, in two passes
function assemble(text) {
  labels = {};
  const lines = text.split('\n').map(words).filter(w => w.length);
  // pass 1: only addresses
  let at = 0;
  for (const w of lines) {
    if (w[0].endsWith(':')) labels[w[0].slice(0, -1)] = at;
    else at += w.length;
  }
  // pass 2: the bytes, now that every label is known
  const bytes = [];
  for (const w of lines) {
    if (!w[0].endsWith(':')) bytes.push(...encode(w.join(' ')));
  }
  return bytes;
}
`;
const RUN = J`
// a machine with these bytes at address 0, run until BRK
function run(bytes) {
  const m = { mem: new Uint8Array(256), r: [0, 0, 0, 0], pc: 0,
              sp: 0, z: 0, c: 0, prints: [], halted: false };
  m.mem.set(bytes);
  for (let n = 0; n < 100000 && !m.halted; n++) step(m);
  return m;
}
`;
const VM_START = J`// one turn: fetch an instruction, decode it, do it
function step(m) {
  const op = m.mem[m.pc];
  const x = m.mem[m.pc + 1], y = m.mem[m.pc + 2];
  switch (op) {
    case 0x00: m.halted = true; break;               // BRK
    case 0x01: m.r[x] = y; m.pc += 3; break;         // LOAD r, n
    case 0x20:                                       // OUT port, r
      if (x === 2) m.prints.push(m.r[y]);
      m.pc += 3; break;
    // DEC r is 0x14, 2 bytes. JNZ n is 0x19, 2 bytes.

    default: throw new Error('no instruction ' + hex(op));
  }
}
` + RUN;
const VM_DEC = VM_START.replace(`    // DEC r is 0x14, 2 bytes. JNZ n is 0x19, 2 bytes.

`, `    case 0x14:                                       // DEC r
      m.r[x] = (m.r[x] - 1) & 255;
      m.z = m.r[x] === 0 ? 1 : 0;
      m.pc += 2; break;
    case 0x19: m.pc = m.z ? m.pc + 2 : x; break;     // JNZ n
`);
const STEP = (rest, tail = '') => J`// a result goes back in a byte, and sets both flags
function flags(m, v) {
  m.z = (v & 255) === 0 ? 1 : 0;
  m.c = v < 0 || v > 255 ? 1 : 0;
  return v & 255;
}
function push(m, v) {
  m.sp = (m.sp - 1) & 255;
  m.mem[m.sp] = v;
}
function pop(m) {
  const v = m.mem[m.sp];
  m.sp = (m.sp + 1) & 255;
  return v;
}

function step(m) {
  const op = m.mem[m.pc], r = m.r;
  const x = m.mem[m.pc + 1], y = m.mem[m.pc + 2];
  switch (op) {
    case 0x00: m.halted = true; break;                    // BRK
    case 0x01: r[x] = y; m.pc += 3; break;                // LOAD
    case 0x07: r[x] = flags(m, r[x] + y); m.pc += 3; break; // ADD
    case 0x14: r[x] = flags(m, r[x] - 1); m.pc += 2; break; // DEC
    case 0x19: m.pc = m.z ? m.pc + 2 : x; break;          // JNZ
    case 0x20:                                            // OUT
      if (x === 2) m.prints.push(r[y]);
${tail}      m.pc += 3; break;
${rest}    default: throw new Error('no instruction ' + hex(op));
  }
}
`;
const REST = J`    case 0x09: r[x] = flags(m, r[x] - y); m.pc += 3; break; // SUB
    case 0x0b: flags(m, r[x] - y); m.pc += 3; break;      // CMP
    case 0x13: r[x] = flags(m, r[x] + 1); m.pc += 2; break; // INC
    case 0x17: m.pc = x; break;                           // JMP
    case 0x18: m.pc = m.z ? x : m.pc + 2; break;          // JZ
    case 0x1c: push(m, m.pc + 2); m.pc = x; break;        // CALL
    case 0x1d: m.pc = pop(m); break;                      // RET
`;
const TODO = J`    // still to do: SUB 0x09 and CMP 0x0b (3 bytes),
    // INC 0x13, JMP 0x17, JZ 0x18, CALL 0x1c (2 bytes), RET 0x1d (1)

`;
const TOOLS = (ops, rest) => TABLE(ops) + VALUE2 + ENC + ASM + '\n' + STEP(REST + rest) + RUN;
export const parts = { VALUE2, ENC, STEP, REST, RUN };

const tools = {
  id: 'tools', title: 'build the tools', minutes: 45, bench: 'tools', lang: 'js',
  blurb: 'your own assembler and your own machine, in JavaScript, checked against wren byte by byte',
  steps: [
    {
      say: `<p>An assembler turns text into bytes. A machine turns bytes into actions. You've used both all along; now you write
        them, in the JavaScript you know from the sound lessons.</p>
        <p>Start with one line. <code>LOAD A, 5</code> becomes three bytes: <code>01</code> for LOAD, <code>00</code> for
        register A, <code>05</code> for the number. In this small part of wren it's always like that: one byte for the
        instruction, then one for each <b>operand</b> (the things after the name).</p>
        <p>The table <code>OPS</code> and the helpers <code>words</code> and <code>value</code> are there.
        <code>const [name, ...args]</code> puts the first word in <code>name</code> and the others in a list
        <code>args</code>.</p>`,
      task: `Finish <code>encode</code>: give back the list of bytes for one line.`,
      code: ENC_START, show: 'encode',
      check: ok,
      hints: ['The first byte is <code>OPS[name]</code>.', '<code>args.map(value)</code> turns every operand into its number. Put the two together in one list with <code>...</code>',
        '<code>return [OPS[name], ...args.map(value)];</code>'],
      solution: TABLE() + VALUE1 + ENC + `\nprint(encode('LOAD A, 5'));\n`,
    },
    {
      say: `<p>Now a whole program, with labels. A <b>label</b> is a name for an address: how many bytes have come before it. This
        assembler reads the lines from top to bottom, and writes down each label when it meets it.</p>
        <p>That works for <code>JNZ again</code>, where <code>again:</code> is higher up. In <code>JZ done</code> the label is further down, so it isn't
        known yet, and out comes a hole.</p>`,
      task: `Make it work for all three programs: go through the lines <b>twice</b>. The first time only count bytes and write down
        labels. The second time make the bytes.`,
      code: ASM_START, show: 'asm', programs: [['countdown', COUNTDOWN], ['a jump forward', FORWARD], ['subroutines at the end', SUBS]],
      check: ok,
      hints: ['You can know the size of a line without knowing what a label is worth: in this part of wren it is the number of words.', 'Pass one: <code>let at = 0</code>, and for each line either <code>labels[name] = at</code> or <code>at += w.length</code>.',
        'Pass two is the loop you already have, without the line that sets the labels.'],
      solution: TABLE() + VALUE2 + ENC + ASM,
    },
    {
      say: `<p>That is a <b>two-pass assembler</b>, and most assemblers work this way. nib.fs in your guide has two passes as well.</p>
        <p>There's another way. Go through once, leave a hole for every unknown label, keep a list of the holes, and fill
        them in at the end. That is called <b>backpatching</b>.</p>`,
      quiz: {
        q: 'On some chips a jump to a near address is 2 bytes and a jump to a far one is 4. What does that do to your two passes?',
        options: ['nothing: the first pass still knows every size', 'the size of a jump now depends on a label, and the label depends on the sizes: the first pass may have to be repeated until nothing changes', 'two passes no longer work, and the assembler has to guess'], answer: 1,
        why: 'Yes. Assume every jump is short, work out the addresses, make the ones that don\'t reach long, and go again until nothing moves. It is called branch relaxation. Thumb has both sizes: that is what <code>.n</code> (narrow) and <code>.w</code> (wide) will mean in its listings.',
        wrong: { 0: 'How long is <code>JZ done</code>, if you don\'t know yet how far away <code>done</code> is?', 2: 'It needn\'t guess. It can start with an assumption, check it, and correct it.' },
      },
    },
    {
      say: `<p>Now the machine. Its state is a small object: <code>mem</code> (256 bytes), <code>r</code> (the registers),
        <code>pc</code>, <code>sp</code>, the flags <code>z</code> and <code>c</code>, and what it printed.</p>
        <p><code>step</code> does one instruction: <b>fetch</b> the byte at pc, <b>decode</b> it (that's the
        <code>switch</code>), <b>execute</b> it, and move pc on by the length of the instruction. A program that does what a chip does
        is a <b>virtual machine</b>, a VM.</p>
        <p>In JavaScript a number doesn't wrap at 256 by itself. <code>& 255</code> keeps the low eight bits, so
        <code>(0 - 1) & 255</code> is 255, as on the chip.</p>`,
      task: `Add DEC and JNZ, so the countdown runs. DEC sets <code>m.z</code>; JNZ goes to <code>x</code> unless z is 1.`,
      code: VM_START, show: 'vm', programs: [['countdown', COUNTDOWN]],
      check: ok,
      hints: ['DEC: work out the new value with <code>& 255</code>, set <code>m.z</code> to 1 if it is 0 and to 0 if not, and <code>m.pc += 2</code>.', 'JNZ changes pc itself: either <code>x</code>, or <code>m.pc + 2</code> to go on.'],
      solution: VM_DEC,
    },
    {
      say: `<p>Six more instructions and a return, and your machine runs real programs. <code>flags</code> now does the wrapping and both flags in one place:
        a mistake made once can be repaired once.</p>
        <p>CALL pushes the address to come back to. Which one? Not its own, or the machine would CALL again for ever: the one
        <b>after</b> it. RET pops it into pc.</p>`,
      task: `Add SUB, CMP, INC, JMP, JZ, CALL and RET. The bench runs three programs on your machine and on wren.`,
      code: STEP(TODO) + RUN, show: 'vm', programs: [['wrapping round', WRAP], ['two calls', SUBS], ['calls inside calls', NESTED]],
      check: ok,
      hints: ['CMP is SUB without keeping the answer: only <code>flags(m, r[x] - y)</code>.', 'CALL is two bytes long, so it pushes <code>m.pc + 2</code>. Then <code>m.pc = x</code>.', 'RET: <code>m.pc = pop(m)</code>. Don\'t add anything to it.'],
      solution: STEP(REST) + RUN,
    },
    {
      say: `<p>Here are both your tools in one file: text goes in on one side, actions come out on the other. So now you can do something you never could with a chip you
        bought: <b>invent an instruction</b>.</p>
        <p><code>DBL r</code> doubles a register. Give it the byte <code>0x30</code>, which wren doesn't use. The assembler has to know
        its name, and the machine has to know what it does. It should wrap and set the flags like ADD.</p>`,
      task: `Add DBL to both tools. The first test program prints 42, then 144 (200 doubled, wrapped).`,
      code: TOOLS('', ''), show: 'chain', programs: [['the new instruction', DOUBLE, [42, 144]], ['calls inside calls', NESTED]],
      check: ok,
      hints: ['One entry in <code>OPS</code>, and one <code>case</code> in <code>step</code>.', '<code>case 0x30: r[x] = flags(m, r[x] * 2); m.pc += 2; break;</code>'],
      solution: TOOLS(' DBL: 0x30,', '    case 0x30: r[x] = flags(m, r[x] * 2); m.pc += 2; break; // DBL\n'),
    },
  ],
  outro: 'An instruction set is an agreement between two programs, and you have just changed one. uxn, the Game Boy emulators and the JavaScript engine that ran your code all have this loop, or began with it.',
};

export const toolsLessons = [tools];

/** a puzzle: the assembler backwards */
const UNDO_HEAD = String.raw`const REGS = ['A', 'B', 'C', 'D'];
const PORTS = ['DAC', 'LEDS', 'PRINT'];

// the first byte -> the name, and what each byte after it is:
// r a register, p a port, n a number
const BYTES = {
  0x00: ['BRK'], 0x01: ['LOAD', 'r', 'n'], 0x07: ['ADD', 'r', 'n'],
  0x09: ['SUB', 'r', 'n'], 0x0b: ['CMP', 'r', 'n'],
  0x13: ['INC', 'r'], 0x14: ['DEC', 'r'], 0x17: ['JMP', 'n'],
  0x18: ['JZ', 'n'], 0x19: ['JNZ', 'n'], 0x1c: ['CALL', 'n'],
  0x1d: ['RET'], 0x20: ['OUT', 'p', 'r'],
};

// [1, 0, 5, 0] -> ['LOAD A, 5', 'BRK']
function undo(bytes) {
  const lines = [];
`;
const UNDO_TAIL = `  return lines;
}

print(undo([1, 0, 5, 32, 2, 0, 0]));
`;
export const undoPuzzle = {
  id: 'chip-undo', title: 'the assembler backwards', bench: 'tools', lang: 'js', show: 'calls', call: 'undo',
  calls: [
    [[[1, 0, 5]], ['LOAD A, 5'], 'one LOAD'],
    [[[1, 0, 5, 32, 2, 0, 0]], ['LOAD A, 5', 'OUT PRINT, A', 'BRK'], 'three instructions'],
    [[[1, 1, 3, 20, 1, 25, 3, 0]], ['LOAD B, 3', 'DEC B', 'JNZ 3', 'BRK'], 'a loop'],
    [[[28, 3, 0, 19, 3, 29]], ['CALL 3', 'BRK', 'INC D', 'RET'], 'a subroutine'],
    [[[11, 2, 7, 153]], ['CMP C, 7', 'DATA 153'], 'a byte that is no instruction'],
  ],
  say: `<p>A <b>disassembler</b> reads bytes and writes assembly: it is what the debugger showed you. Write one for the small part of wren
    your own assembler knew.</p><p>Bytes that aren't an instruction come out as <code>DATA 153</code>. Between two operands there's a comma and a
    space.</p>`,
  task: 'Fill in <code>undo</code>: a list of bytes in, a list of lines out.',
  code: UNDO_HEAD + `  let at = 0;\n\n` + UNDO_TAIL,
  check: ok,
  hints: ['Walk with <code>while (at < bytes.length)</code>. Look up <code>BYTES[bytes[at]]</code>, and go on by as many bytes as that entry has words: name, operand, operand.',
    'Every operand goes through a small choice: <code>r</code> gives <code>REGS[b]</code>, <code>p</code> gives <code>PORTS[b]</code>, <code>n</code> gives the number.',
    'Put it together with <code>name + \' \' + parts.join(\', \')</code>, and only the name when there are no operands.'],
  solution: UNDO_HEAD + String.raw`  for (let at = 0; at < bytes.length;) {
    const entry = BYTES[bytes[at]];
    if (!entry) { lines.push('DATA ' + bytes[at]); at += 1; continue; }
    const [name, ...kinds] = entry;
    const parts = kinds.map((k, i) => {
      const b = bytes[at + 1 + i];
      return k === 'r' ? REGS[b] : k === 'p' ? PORTS[b] : b;
    });
    lines.push(parts.length ? name + ' ' + parts.join(', ') : name);
    at += entry.length;
  }
` + UNDO_TAIL,
};
