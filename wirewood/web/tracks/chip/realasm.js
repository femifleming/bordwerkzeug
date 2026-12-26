// realasm.js: reading what real compilers make. The Mac compiles the learner's C for an AVR (the ATmega328P
// of an Arduino Uno) or an ARM Cortex-M4F (the SP-1's chip) and sends back objdump's disassembly; this file
// cuts it into functions, tidies each line and says in plain words what each instruction does. No DOM.
//
//   program(code, target)        the C that is sent (an AVR needs a main; the learner writes only functions)
//   parseAsm(text, target, code) -> [{ name, lines: [{ addr, op, base, args, note, says }] }]
//   compile(api, code, targets)  -> { ok, error, line, targets: { avr: { fns }, m4: { fns } }, fn(), ops(), count() }
//   gloss(op, args, target)      one instruction in plain words

export const TARGETS = {
  avr: { chip: 'ATmega328P', where: 'an Arduino Uno', cpu: '8-bit AVR', cc: 'avr-gcc -Os' },
  m4: { chip: 'Cortex-M4F', where: 'the SP-1\'s nRF52840', cpu: '32-bit ARM, Thumb instructions', cc: 'arm-none-eabi-gcc -Os -mthumb' },
};

// The Mac shows an AVR program from main onwards. A main put in .lowtext sits in front of everything else,
// so the learner's functions (which never need a main of their own) all come after it.
const AVR_STUB = '__attribute__((section(".lowtext"))) int main(void) { return 0; }\n#line 1\n';
const hasMain = code => /\bmain\s*\(/.test(code);
export const program = (code, target) => (target === 'avr' && !hasMain(code) ? AVR_STUB + code : code);

// ------------------------------------------------------------------ plain words

const AVR = {
  ldi: 'put a number in a register', mov: 'copy a register', movw: 'copy a pair of registers (16 bits)',
  add: 'add', adc: 'add, plus the carry', adiw: 'add a number to a register pair',
  sub: 'subtract', sbc: 'subtract, and the borrow', subi: 'subtract a number',
  sbci: 'subtract a number, and the borrow', sbiw: 'subtract a number from a register pair',
  and: 'and: keep only the bits both have', andi: 'and with a number: keep only these bits', or: 'or', ori: 'or with a number',
  eor: 'exclusive or', com: 'flip every bit', neg: 'negate', inc: 'add one', dec: 'take one away', tst: 'set the flags from a register',
  lsl: 'shift left: double', lsr: 'shift right: halve', asr: 'shift right, keeping the sign', rol: 'shift left, the carry comes in at the bottom',
  ror: 'shift right, the carry comes in at the top', swap: 'swap the two halves of the byte',
  cp: 'compare: subtract, keep only the flags', cpc: 'compare the next byte up, with the borrow', cpi: 'compare with a number',
  cpse: 'compare, and skip the next instruction if equal',
  breq: 'branch if equal (Z set)', brne: 'branch if not equal', brcs: 'branch if the carry is set', brcc: 'branch if the carry is clear',
  brlo: 'branch if lower', brsh: 'branch if the same or higher', brge: 'branch if greater or equal (signed)', brlt: 'branch if less (signed)',
  brmi: 'branch if negative', brpl: 'branch if not negative',
  rjmp: 'jump', jmp: 'jump', rcall: 'call a subroutine: push the way back, go there', call: 'call a subroutine: push the way back, go there',
  ret: 'return: pop the way back', reti: 'return from an interrupt, and let interrupts in again',
  ld: 'load from memory through a pointer', ldd: 'load through a pointer plus an offset', lds: 'load from a fixed address in RAM',
  st: 'store to memory through a pointer', std: 'store through a pointer plus an offset', sts: 'store to a fixed address in RAM',
  lpm: 'load from program memory (flash)', push: 'push a register', pop: 'pop a register',
  in: 'read an I/O register', out: 'write an I/O register', cli: 'interrupts off', sei: 'interrupts on',
  mul: 'multiply: the 16-bit answer lands in r1:r0', nop: 'nothing', sbrc: 'skip the next instruction if a bit is 0', sbrs: 'skip the next instruction if a bit is 1',
  sbi: 'set one bit of an I/O register', cbi: 'clear one bit of an I/O register', sleep: 'sleep until an interrupt',
};
const COND = { eq: 'equal', ne: 'not equal', cs: 'the carry is set', hs: 'the same or higher', cc: 'the carry is clear', lo: 'lower', mi: 'negative', pl: 'not negative',
  hi: 'higher', ls: 'lower or the same', ge: 'greater or equal (signed)', lt: 'less (signed)', gt: 'greater (signed)', le: 'less or equal (signed)' };
const ARM = {
  mov: 'put a value in a register', mvn: 'put the flipped bits of a value in a register', add: 'add', adc: 'add, plus the carry', sub: 'subtract', sbc: 'subtract, and the borrow',
  rsb: 'subtract the other way round', neg: 'negate', mul: 'multiply', mla: 'multiply and add', mls: 'multiply and subtract', udiv: 'divide (unsigned): the chip has a divider', sdiv: 'divide (signed): the chip has a divider',
  and: 'and', orr: 'or', eor: 'exclusive or', bic: 'clear these bits', lsl: 'shift left', lsr: 'shift right', asr: 'shift right, keeping the sign', ror: 'rotate right',
  cmp: 'compare: subtract, keep only the flags', cmn: 'compare with the negative', tst: 'test bits: and, keep only the flags',
  b: 'jump', bl: 'call: the way back goes into lr (not onto the stack)', bx: 'jump to the address in a register', blx: 'call the address in a register',
  push: 'push registers', pop: 'pop registers', ldr: 'load a 32-bit word from memory', ldrb: 'load a byte from memory', ldrh: 'load 16 bits from memory',
  ldrsb: 'load a signed byte', ldrsh: 'load signed 16 bits', str: 'store a 32-bit word', strb: 'store a byte', strh: 'store 16 bits',
  uxtb: 'keep only the low 8 bits (the C type is a byte)', uxth: 'keep only the low 16 bits', sxtb: 'stretch a signed byte to 32 bits', sxth: 'stretch signed 16 bits to 32',
  ssat: 'saturate: hold a signed value inside so many bits', usat: 'saturate: hold a value between 0 and the top of so many bits',
  ubfx: 'pick out a run of bits', sbfx: 'pick out a run of bits, keeping the sign', uxtab: 'add the low 8 bits', uxtah: 'add the low 16 bits', sxtah: 'add signed 16 bits',
  smull: 'multiply, 64-bit answer in two registers', umull: 'multiply, 64-bit answer in two registers', smulbb: 'multiply two signed 16-bit halves',
  ldmia: 'load several registers', stmia: 'store several registers', stmdb: 'store several registers, stepping down: a push', ldrd: 'load two words', strd: 'store two words',
  cbz: 'branch if the register is zero', cbnz: 'branch if the register is not zero', nop: 'nothing', wfi: 'sleep until an interrupt',
  '.word': 'not an instruction: a number kept after the code',
};

/** the mnemonic without its decorations: bne.n -> bne, ldrb.w -> ldrb, adds -> add */
export function baseOp(op, target) {
  let b = String(op || '').toLowerCase();
  if (target === 'avr' || b[0] === '.') return b;
  b = b.replace(/\.[nw]$/, '');
  if (b.length > 1 && b[0] === 'b' && COND[b.slice(1)]) return b;                 // bne, beq...
  if (b[0] === 'i' && /^it[te]*$/.test(b)) return 'it';
  if (!ARM[b] && b.endsWith('s') && ARM[b.slice(0, -1)]) b = b.slice(0, -1);      // adds, lsls, movs: the s means "and set the flags"
  if (!ARM[b] && COND[b.slice(-2)]) {                                              // movcs, uxtbhi: after an it, only if
    const c = b.slice(0, -2);
    if (ARM[c]) b = c;
  }
  return b;
}
/** the condition an instruction after an `it` carries: movcs -> 'cs' */
const onlyIf = (op, b) => { const o = String(op).toLowerCase().replace(/\.[nw]$/, ''), c = o.slice(-2); return b !== 'b' && COND[c] && o === b + c ? c : ''; };

/** the I/O registers of the ATmega328P that the lessons touch (from avr-libc's iom328p.h) */
const IO = { '0x006f': 'TIMSK1', '0x0080': 'TCCR1A', '0x0081': 'TCCR1B', '0x0088': 'OCR1AL', '0x0089': 'OCR1AH', '0x00b0': 'TCCR2A', '0x00b1': 'TCCR2B', '0x00b3': 'OCR2A', '0x00b4': 'OCR2B' };

/** one instruction in plain words */
export function gloss(op, args = '', target = 'avr') {
  const b = baseOp(op, target), a = String(args);
  if (target === 'avr') {
    let s = AVR[b] || '';
    const two = a.split(',').map(x => x.trim());
    if (b === 'eor' && two.length === 2 && two[0] === two[1]) s = 'exclusive or with itself: the register becomes 0';
    if ((b === 'cp' || b === 'cpc' || b === 'cpse') && two[1] === 'r1') s = s.replace('compare', 'compare with r1, which always holds 0').replace('with r1, which always holds 0 the next byte up', 'the next byte up with r1 (always 0)');
    if (b === 'and' && two[0] === two[1]) s = 'and with itself: changes nothing, but sets the flags (is it 0?)';
    if (b === 'adc' && two[1] === 'r1') s = 'add only the carry (r1 always holds 0)';
    if (b === 'adc' && two.length === 2 && two[0] === two[1]) s = 'add a register to itself plus the carry: a shift left with the carry coming in';
    if ((b === 'in' || b === 'out') && /0x3f/i.test(a)) s += ': 0x3f is SREG, the flags';
    if ((b === 'in' || b === 'out') && /0x3[de]/i.test(a)) s += ': 0x3d and 0x3e are the stack pointer';
    if ((b === 'ld' || b === 'st') && /[XYZ]\+/.test(a)) s += ', then step the pointer on';
    if ((b === 'ld' || b === 'st') && /-[XYZ]/.test(a)) s = s.replace('through', 'through a stepped-back');
    if ((b === 'subi' || b === 'sbci') && parseInt(two[1], 16) >= 0x80) s += ': a negative one, so this adds (AVR has no "add a number")';
    if (b === 'rcall' && /^\.\+0/.test(a)) s = 'a call to the very next line: a cheap way to make 2 bytes of room on the stack';
    return s;
  }
  if (b.length > 1 && b[0] === 'b' && COND[b.slice(1)]) return 'branch if ' + COND[b.slice(1)];
  if (b === 'it') return 'if-then: the next instruction only happens if the condition holds';
  if (/^v[a-z]/.test(b)) return 'floating point (the F in Cortex-M4F)';
  let s = ARM[b] || '';
  if (b === 'bx' && /\blr\b/.test(a)) s = 'return: jump to the address in lr';
  if (b === 'pop' && /\bpc\b/.test(a)) s = 'pop registers; popping into pc is the return';
  if (b === 'push' && /\blr\b/.test(a)) s = 'push registers, and lr: this function calls another, which will overwrite lr';
  if (/^(add|sub|rsb|orr|and|eor)$/.test(b) && /\b(lsl|lsr|asr) #/.test(a)) s += ', after shifting the last register (a shift and an ' + (b === 'add' ? 'add' : b) + ' in one instruction)';
  if (/^(ldr|str)/.test(b) && /\], #/.test(a)) s += ', then step the pointer on';
  if (b === 'ldr' && /\[pc/.test(a)) s = 'load a number kept just after the code (an address, usually)';
  if (b === 'bl' && /linker/.test(a)) s = 'call: the way back goes into lr';
  const c = onlyIf(op, b);
  if (c && s) s += ', but only if ' + COND[c];
  return s;
}

// ------------------------------------------------------------------ objdump's text -> functions

const RUNTIME = /^(main|_exit|__stop_program|__vectors|__bad_interrupt|__ctors_(start|end)|__dtors_(start|end)|__init|__do_copy_data|__do_clear_bss|__do_global_[cd]tors|__trampolines_(start|end)|__tablejump2__)$/;
const INNER = name => /^\.|\^|^L\d|^\$/.test(name);

/** cut a disassembly into functions; `code` (the C) decides which are the learner's */
export function parseAsm(text, target = 'avr', code = '') {
  const all = [];
  let cur = null;
  for (const raw of String(text || '').split('\n')) {
    const l = raw.replace(/\s+$/, '');
    let m;
    if ((m = l.match(/^[0-9a-f]+ <([^>]+)>:$/))) {
      const name = m[1];
      if (cur && (INNER(name) || name.startsWith(cur.name + '_'))) continue;      // a label inside the function, not a new one
      cur = { name, lines: [], calls: [] };
      all.push(cur);
      continue;
    }
    if (!cur || !(m = l.match(/^\s*([0-9a-f]+):\s+(\S+)(?:\s+(.*))?$/))) continue;
    const addr = m[1], op = m[2];
    let args = (m[3] || '').trim(), note = '';
    const c = args.match(/\s*(?:;|@)\s*(.*)$/);
    if (c) { note = c[1].trim(); args = args.slice(0, c.index).trim(); }
    args = args.replace(/\t/g, ' ');
    const sym = (note.match(/<([^>]+)>/) || [])[1] || '';
    const b = baseOp(op, target);
    if (target === 'avr') {
      const to = note.match(/^0x([0-9a-f]+)/);
      if (b === 'rcall' && /^\.\+0$/.test(args)) note = '';
      else if (/^(br\w+|rjmp|rcall)$/.test(b) && /^\.[+-]/.test(args) && to) { args = to[1]; note = ''; }           // rjmp .-16 ; 0xea -> rjmp ea
      else if (/^(call|jmp)$/.test(b) && sym) { args = sym; note = ''; cur.calls.push(sym.replace(/\+.*/, '')); }
      else if (/^(lds|sts)$/.test(b)) { const io = IO[(args.match(/0x[0-9A-Fa-f]{4}/) || [''])[0].toLowerCase()]; note = io || (/^__DATA/.test(sym) ? '' : sym); }                                                   // the C name of the address
      else if (/^\d+$/.test(note)) note = /0x/i.test(args) ? '= ' + note : '';
      else if (sym) note = sym;
    } else {
      if (/^bl(x)?$/.test(b) && /^[0-9a-f]+ </.test(args)) { args = '(the linker fills in where)'; note = ''; }
      else if (/^(b|cb)/.test(b) && /^(?:\w+, )?[0-9a-f]+ </.test(args)) { args = args.replace(/\s*<[^>]+>/, ''); }
      else note = '';
    }
    cur.lines.push({ addr, op, base: b, args, note, says: gloss(op, args, target) });
  }
  // the learner's functions: named in their C, or an interrupt vector, or something those call
  const named = n => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\(').test(code);
  const keep = new Set();
  for (const f of all) {
    if (f.name === 'main') { if (hasMain(code)) keep.add('main'); continue; }
    if (!RUNTIME.test(f.name) && (named(f.name) || /^__vector_\d+$/.test(f.name))) keep.add(f.name);
  }
  for (let grew = true; grew;) { grew = false; for (const f of all) if (keep.has(f.name)) for (const c of f.calls) if (!keep.has(c) && !RUNTIME.test(c) && all.some(g => g.name === c)) { keep.add(c); grew = true; } }
  return all.filter(f => keep.has(f.name) && f.lines.length).map(f => ({ name: f.name, lines: f.lines, library: !named(f.name) && !/^__vector_/.test(f.name) && f.name !== 'main' }));
}

/** the first compiler error, with its line */
export function problem(errors) {
  const text = String(errors || '').replace(/\/[^\s:]*\/(main\.c(?:pp)?)/g, '$1');
  const m = text.match(/main\.c(?:pp)?:(\d+):(\d+): (?:fatal )?error: ([^\n]*)/);
  if (m) return { line: +m[1], message: m[3] };
  const u = text.match(/undefined reference to [`'"]?(\w+)/);
  if (u) return { message: `"${u[1]}" is used, but it is never written anywhere. On the AVR the whole program is linked, so every function that is called must be there.` };
  const any = text.match(/error: ([^\n]*)/);
  return { message: any ? any[1] : text.split('\n')[0] || 'the compiler said no' };
}

/** what the checks ask of a compiled result */
function wrap(out) {
  const first = t => out.targets[t] && out.targets[t].fns.find(f => !f.library);
  out.fn = (name, t = out.order[0]) => (out.targets[t] ? (name ? out.targets[t].fns.find(f => f.name === name) : first(t)) || null : null);
  out.ops = (name, t) => { const f = out.fn(name, t); return f ? f.lines.map(l => l.base) : []; };
  out.count = (name, op, t) => out.ops(name, t).filter(o => (op instanceof RegExp ? op.test(o) : o === op)).length;
  out.first = t => { const f = first(t || out.order[0]); return f ? f.name : ''; };
  return out;
}

/** compile C for each target through the Mac (api is ww.api, or a stand-in in the node tests) */
export async function compile(api, code, targets = ['avr']) {
  const out = { ok: true, order: targets, targets: {}, output: '' };
  const said = [];
  for (const t of targets) {
    const r = await api('mcu.size', { code: program(code, t), target: t, lang: 'c' });
    if (!r || !r.ok) {
      const p = problem(r && (r.errors || r.error));
      return wrap(Object.assign(out, { ok: false, error: `${TARGETS[t].chip}: ${p.message}`, line: p.line }));
    }
    const fns = parseAsm(r.asm, t, code);
    out.targets[t] = { fns, raw: r.asm };
    said.push(`${TARGETS[t].chip}: ` + (fns.filter(f => !f.library).map(f => `${f.name} is ${f.lines.length} instruction${f.lines.length === 1 ? '' : 's'}`).join(', ') || 'none of your functions came back (was it written with a name and ( )?)'));
  }
  out.output = said.join('\n');
  return wrap(out);
}

/** the same result from disassembly text already in hand (the node tests, and recorded listings) */
export function fromAsm(listings, code = '') {
  const out = { ok: true, order: Object.keys(listings), targets: {}, output: '' };
  for (const [t, text] of Object.entries(listings)) out.targets[t] = { fns: parseAsm(text, t, code), raw: text };
  return wrap(out);
}
