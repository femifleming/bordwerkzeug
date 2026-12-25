// fork, going deep: a small Thumb toolkit with no DOM (node tests it).
//
//   assemble(source, base)       GNU-as style text -> bytes (the part of Thumb the made-up MOTH OS 2 is written in)
//   decode(h1, h2, addr)         one instruction -> what it is and how objdump would write it
//   disasm(bytes, base, addr, n) a listing, n instructions from addr
//   encBL / encBW / encB / decBL the branch encodings (the offset maths of lesson "hooks")
//   machine({ image, base })     an emulator: registers, flags, flash, RAM, pretend peripherals, and a HardFault
//                                that stacks the same 8-word frame a real Cortex-M does
//
// The encodings are ARM's own (ARMv7-M Architecture Reference Manual, the Thumb instruction set). tests/fork-deep.test.mjs
// assembles the same source with the real arm-none-eabi-as when it's installed and compares every byte.

export const regName = n => n === 13 ? 'sp' : n === 14 ? 'lr' : n === 15 ? 'pc' : 'r' + n;
const REG = { sp: 13, lr: 14, pc: 15, ip: 12 };
for (let i = 0; i < 16; i++) REG['r' + i] = i;
export const CONDS = ['eq', 'ne', 'cs', 'cc', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le'];
const COND_OF = { hs: 2, lo: 3 };
CONDS.forEach((c, i) => { COND_OF[c] = i; });
const DP = ['ands', 'eors', 'lsls', 'lsrs', 'asrs', 'adcs', 'sbcs', 'rors', 'tst', 'rsbs', 'cmp', 'cmn', 'orrs', 'muls', 'bics', 'mvns'];
const MEMR = ['str', 'strh', 'strb', 'ldrsb', 'ldr', 'ldrh', 'ldrb', 'ldrsh'];
export const hx = (n, w = 8) => (n >>> 0).toString(16).padStart(w, '0');
const x0 = n => '0x' + hx(n);

// ------------------------------------------------------------------ the long branches

/** BL (link = true) or B.W: four bytes, low byte of each half first. at and target are addresses. */
export function encBL(at, target, link = true) {
  const off = (target & ~1) - (at + 4);
  if (off < -(1 << 24) || off >= (1 << 24)) throw new Error(`a ${link ? 'bl' : 'b.w'} reaches 16 MB either way; ${x0(target)} is too far from ${x0(at)}`);
  const s = off < 0 ? 1 : 0, i1 = (off >> 23) & 1, i2 = (off >> 22) & 1;
  const j1 = (~(i1 ^ s)) & 1, j2 = (~(i2 ^ s)) & 1;
  const h1 = 0xF000 | (s << 10) | ((off >> 12) & 0x3FF);
  const h2 = (link ? 0xD000 : 0x9000) | (j1 << 13) | (j2 << 11) | ((off >> 1) & 0x7FF);
  return [h1 & 255, h1 >> 8, h2 & 255, h2 >> 8];
}
export const encBW = (at, target) => encBL(at, target, false);
/** where a BL or B.W at `at` goes */
export function decBL(at, h1, h2) {
  const s = (h1 >> 10) & 1, j1 = (h2 >> 13) & 1, j2 = (h2 >> 11) & 1;
  const i1 = (~(j1 ^ s)) & 1, i2 = (~(j2 ^ s)) & 1;
  let off = (s << 24) | (i1 << 23) | (i2 << 22) | ((h1 & 0x3FF) << 12) | ((h2 & 0x7FF) << 1);
  if (s) off -= 1 << 25;
  return (at + 4 + off) >>> 0;
}
/** the short branch B (11-bit offset, 2 KB either way): two bytes */
export function encB(at, target) {
  const off = target - (at + 4);
  if (off < -2048 || off > 2046 || off & 1) throw new Error(`a short b reaches 2 KB either way; ${x0(target)} is too far from ${x0(at)}`);
  const h = 0xE000 | ((off >> 1) & 0x7FF);
  return [h & 255, h >> 8];
}

// ------------------------------------------------------------------ decoding

const sx = (v, bits) => (v << (32 - bits)) >> (32 - bits);
const regList = (mask, extra) => { const out = []; for (let i = 0; i < 16; i++) if (mask & (1 << i)) out.push(regName(i)); if (extra) out.push(extra); return '{' + out.join(', ') + '}'; };
const is32 = h => (h >> 11) >= 0x1d;

/** one instruction. h is the first halfword, h2 the next one (used when the instruction is 32 bits long). */
export function decode(h, h2, addr) {
  const d = h & 7, m = (h >> 3) & 7, n6 = (h >> 6) & 7, top = h >> 11, r8 = (h >> 8) & 7, imm8 = h & 255;
  const I = (op, text, more) => Object.assign({ size: 2, op, text }, more);
  const pcl = ((addr + 4) & ~3) >>> 0;
  switch (top) {
    case 0: case 1: case 2: {
      const imm = (h >> 6) & 31;
      if (top === 0 && imm === 0) return I('movs_r', `movs ${regName(d)}, ${regName(m)}`, { rd: d, rm: m });
      return I('shift_i', `${['lsls', 'lsrs', 'asrs'][top]} ${regName(d)}, ${regName(m)}, #${imm || 32}`, { kind: top, rd: d, rm: m, imm: imm || 32 });
    }
    case 3: {
      const sub = (h >> 9) & 1, isImm = (h >> 10) & 1, name = sub ? 'subs' : 'adds';
      return I('addsub', `${name} ${regName(d)}, ${regName(m)}, ${isImm ? '#' + n6 : regName(n6)}`, { sub, isImm, rd: d, rn: m, v: n6 });
    }
    case 4: return I('movs_i', `movs ${regName(r8)}, #${imm8}`, { rd: r8, imm: imm8 });
    case 5: return I('cmp_i', `cmp ${regName(r8)}, #${imm8}`, { rn: r8, imm: imm8 });
    case 6: return I('adds_i', `adds ${regName(r8)}, #${imm8}`, { rd: r8, imm: imm8 });
    case 7: return I('subs_i', `subs ${regName(r8)}, #${imm8}`, { rd: r8, imm: imm8 });
    case 8: {
      if (!(h & 0x400)) { const k = (h >> 6) & 15; return I('dp', `${DP[k]} ${regName(d)}, ${regName(m)}${k === 9 ? ', #0' : ''}`, { k, rd: d, rm: m }); }
      const hop = (h >> 8) & 3, rm = (h >> 3) & 15, rd = ((h >> 4) & 8) | d;
      if (hop === 0) return I('add_hi', `add ${regName(rd)}, ${regName(rm)}`, { rd, rm });
      if (hop === 1) return I('cmp_hi', `cmp ${regName(rd)}, ${regName(rm)}`, { rn: rd, rm });
      if (hop === 2) return I('mov_hi', `mov ${regName(rd)}, ${regName(rm)}`, { rd, rm });
      return h & 0x80 ? I('blx_r', `blx ${regName(rm)}`, { rm }) : I('bx', `bx ${regName(rm)}`, { rm });
    }
    case 9: { const a = (pcl + imm8 * 4) >>> 0; return I('ldr_lit', `ldr ${regName(r8)}, [pc, #${imm8 * 4}]`, { rt: r8, lit: a }); }
    case 10: case 11: { const k = (h >> 9) & 7; return I('mem_r', `${MEMR[k]} ${regName(d)}, [${regName(m)}, ${regName(n6)}]`, { k, rt: d, rn: m, rm: n6 }); }
    case 12: case 13: case 14: case 15: case 16: case 17: {
      const imm5 = (h >> 6) & 31, load = top & 1, scale = top < 14 ? 4 : top < 16 ? 1 : 2, name = (load ? 'ldr' : 'str') + (scale === 1 ? 'b' : scale === 2 ? 'h' : '');
      return I('mem_i', `${name} ${regName(d)}, [${regName(m)}, #${imm5 * scale}]`, { load, bytes: scale, rt: d, rn: m, off: imm5 * scale });
    }
    case 18: case 19: return I('mem_i', `${top & 1 ? 'ldr' : 'str'} ${regName(r8)}, [sp, #${imm8 * 4}]`, { load: top & 1, bytes: 4, rt: r8, rn: 13, off: imm8 * 4 });
    case 20: return I('adr', `add ${regName(r8)}, pc, #${imm8 * 4}`, { rd: r8, v: (pcl + imm8 * 4) >>> 0 });
    case 21: return I('add_sp_r', `add ${regName(r8)}, sp, #${imm8 * 4}`, { rd: r8, imm: imm8 * 4 });
    case 22: case 23: {
      const k = (h >> 8) & 15;
      if (k === 0) return I('sp_adj', `${h & 0x80 ? 'sub' : 'add'} sp, #${(h & 127) * 4}`, { imm: (h & 0x80 ? -1 : 1) * (h & 127) * 4 });
      if (k === 2) { const e = (h >> 6) & 3; return I('extend', `${['sxth', 'sxtb', 'uxth', 'uxtb'][e]} ${regName(d)}, ${regName(m)}`, { e, rd: d, rm: m }); }
      if (k === 1 || k === 3 || k === 9 || k === 11) {
        const t = (addr + 4 + ((((h >> 9) & 1) << 6) | (((h >> 3) & 31) << 1))) >>> 0, nz = (h >> 11) & 1;
        return I('cbz', `${nz ? 'cbnz' : 'cbz'} ${regName(d)}, ${x0(t)}`, { nz, rn: d, target: t });
      }
      if (k === 4 || k === 5) return I('push', `push ${regList(imm8, k & 1 ? 'lr' : '')}`, { mask: imm8 | (k & 1 ? 1 << 14 : 0) });
      if (k === 12 || k === 13) return I('pop', `pop ${regList(imm8, k & 1 ? 'pc' : '')}`, { mask: imm8 | (k & 1 ? 1 << 15 : 0) });
      if (k === 14) return I('bkpt', `bkpt #${imm8}`, { imm: imm8 });
      if (k === 15) return h === 0xBF00 ? I('nop', 'nop') : I('it', `it (0x${hx(h, 4)})`);
      break;
    }
    case 26: case 27: {
      const c = (h >> 8) & 15;
      if (c === 15) return I('svc', `svc #${imm8}`, { imm: imm8 });
      if (c === 14) break;
      const t = (addr + 4 + sx(imm8, 8) * 2) >>> 0;
      return I('bcond', `b${CONDS[c]}.n ${x0(t)}`, { c, target: t });
    }
    case 28: { const t = (addr + 4 + sx(h & 0x7FF, 11) * 2) >>> 0; return I('b', `b.n ${x0(t)}`, { target: t }); }
    case 29: case 30: case 31: {
      const W = (op, text, more) => Object.assign({ size: 4, op, text }, more);
      if ((h & 0xF800) === 0xF000 && (h2 & 0xD000) === 0xD000) { const t = decBL(addr, h, h2); return W('bl', `bl ${x0(t)}`, { target: t }); }
      if ((h & 0xF800) === 0xF000 && (h2 & 0xD000) === 0x9000) { const t = decBL(addr, h, h2); return W('bw', `b.w ${x0(t)}`, { target: t }); }
      if (h === 0xE8BD) return W('pop', `pop ${regList(h2)}`, { mask: h2 });
      if (h === 0xE92D) return W('push', `push ${regList(h2)}`, { mask: h2 });
      if ((h & 0xFBF0) === 0xF240 && !(h2 & 0x8000)) {
        const imm = ((h & 15) << 12) | (((h >> 10) & 1) << 11) | (((h2 >> 12) & 7) << 8) | (h2 & 255), rd = (h2 >> 8) & 15;
        return W('movw', `movw ${regName(rd)}, #${imm}`, { rd, imm });
      }
      return { size: 4, op: 'unknown', text: `.word 0x${hx(h2, 4)}${hx(h, 4)}   (not an instruction this little disassembler knows)` };
    }
  }
  return { size: 2, op: 'unknown', text: `.short 0x${hx(h, 4)}   (not an instruction this little disassembler knows)` };
}

/** n instructions starting at address addr of an image that sits at `base` */
export function disasm(bytes, base, addr, n = 16) {
  const out = [];
  let a = (addr & ~1) >>> 0;
  const at = x => bytes[x - base] | (bytes[x - base + 1] << 8);
  for (let k = 0; k < n && a - base + 2 <= bytes.length && a >= base; k++) {
    const h = at(a), wide = is32(h) && a - base + 4 <= bytes.length, h2 = wide ? at(a + 2) : 0;
    const ins = decode(h, h2, a);
    if (ins.size === 4 && !wide) { ins.size = 2; ins.text = `.short 0x${hx(h, 4)}`; ins.op = 'unknown'; }
    let note = '';
    if (ins.op === 'ldr_lit' && ins.lit - base + 4 <= bytes.length && ins.lit >= base) { const o = ins.lit - base; note = `; ${x0(ins.lit)} holds ${x0(bytes[o] | bytes[o + 1] << 8 | bytes[o + 2] << 16 | bytes[o + 3] << 24)}`; }
    out.push({ addr: a, size: ins.size, hex: ins.size === 4 ? hx(h, 4) + ' ' + hx(h2, 4) : hx(h, 4), text: ins.text, note, op: ins.op, target: ins.target, lit: ins.lit });
    a += ins.size;
  }
  return out;
}
export const listing = rows => rows.map(r => `${hx(r.addr)}:  ${r.hex.padEnd(9)}  ${r.text}${r.note ? '   ' + r.note : ''}`).join('\n');

// ------------------------------------------------------------------ the assembler

function splitOps(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '[' || ch === '{') depth++;
    if (ch === ']' || ch === '}') depth--;
    if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function stripComment(l) {
  let q = false;
  for (let i = 0; i < l.length; i++) {
    if (l[i] === '"' && l[i - 1] !== '\\') q = !q;
    if (!q && (l[i] === '@' || (l[i] === '/' && l[i + 1] === '/'))) return l.slice(0, i);
  }
  return l;
}
const unquote = s => {
  const m = /^"(.*)"$/.exec(s.trim()); if (!m) throw new Error('a string in "quotes" goes here');
  return m[1].replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c === '0' ? '\0' : c === 't' ? '\t' : c);
};

/**
 * A two-pass assembler for the instructions decode() knows, in GNU as's unified syntax, so the same text goes through
 * the real arm-none-eabi-as. Gives { bytes, labels, rows: [{ addr, size, line }] }.
 */
export function assemble(source, base = 0) {
  const labels = {}, equ = {}, items = [];
  let pc = base >>> 0, lineNo = 0;
  const fail = (msg, ln) => { const e = new Error(`line ${ln}: ${msg}`); e.line = ln; throw e; };

  const value = (expr, ln) => {
    const toks = String(expr).replace(/\s+/g, '').match(/[+-]|0x[0-9a-fA-F]+|\d+|[A-Za-z_.$][\w.$]*/g);
    if (!toks) fail(`I can't read the number "${expr}"`, ln);
    let v = 0, sign = 1, want = true;
    for (const t of toks) {
      if (t === '+' || t === '-') { if (t === '-') sign = -sign; want = true; continue; }
      let x;
      if (/^(0x|\d)/.test(t)) x = Number(t);
      else if (t in equ) x = value(equ[t], ln);
      else if (t in labels) x = labels[t];
      else fail(`I don't know the name "${t}"`, ln);
      v += sign * x; sign = 1; want = false;
    }
    if (want) fail(`"${expr}" stops in the middle`, ln);
    return v;
  };
  const reg = (s, ln) => { const r = REG[String(s).trim().toLowerCase()]; if (r === undefined) fail(`"${s}" isn't a register`, ln); return r; };
  const lowReg = (s, ln) => { const r = reg(s, ln); if (r > 7) fail(`${s}: this instruction only takes r0 to r7`, ln); return r; };
  const imm = (s, ln, max, what = 'number') => {
    if (!/^#/.test(s)) fail(`a ${what} is written with a # in front: #${s}`, ln);
    const v = value(s.slice(1), ln);
    if (v < 0 || v > max) fail(`#${v} doesn't fit: this ${what} goes from 0 to ${max}`, ln);
    return v;
  };
  const isReg = s => String(s).trim().toLowerCase() in REG;
  const mask = (s, ln) => {
    const m = /^\{(.*)\}$/.exec(s.trim()); if (!m) fail('a register list goes in { }', ln);
    let out = 0;
    for (const part of m[1].split(',')) {
      const p = part.trim().split('-').map(x => reg(x, ln));
      for (let r = p[0]; r <= (p[1] ?? p[0]); r++) out |= 1 << r;
    }
    return out;
  };
  const mem = (s, ln) => {
    const m = /^\[(.*)\]$/.exec(s.trim()); if (!m) fail('a memory place goes in [ ]', ln);
    const p = splitOps(m[1]);
    return { rn: reg(p[0], ln), rm: p[1] && isReg(p[1]) ? reg(p[1], ln) : null, off: p[1] && !isReg(p[1]) ? p[1] : '#0' };
  };
  const h16 = v => [v & 255, (v >> 8) & 255];

  /** each instruction: [size, (addr, ln) => bytes] */
  function instruction(mn, ops, ln) {
    const two = f => [2, a => h16(f(a))];
    const wide = mn.endsWith('.w'), narrow = mn.endsWith('.n');
    const base0 = wide || narrow ? mn.slice(0, -2) : mn;

    if (base0 === 'nop') return two(() => 0xBF00);
    if (base0 === 'bkpt') return two(() => 0xBE00 | imm(ops[0] || '#0', ln, 255));
    if (base0 === 'svc') return two(() => 0xDF00 | imm(ops[0], ln, 255));
    if (base0 === 'bx') return two(() => 0x4700 | reg(ops[0], ln) << 3);
    if (base0 === 'blx') return two(() => 0x4780 | reg(ops[0], ln) << 3);
    if (base0 === 'bl') return [4, a => encBL(a, value(ops[0], ln), true)];
    if (base0 === 'b' && wide) return [4, a => encBL(a, value(ops[0], ln), false)];
    if (base0 === 'b') return [2, a => { try { return encB(a, value(ops[0], ln)); } catch (e) { fail(e.message, ln); } }];
    if (/^b(eq|ne|cs|hs|cc|lo|mi|pl|vs|vc|hi|ls|ge|lt|gt|le)$/.test(base0) && !wide) {
      return two(a => { const off = value(ops[0], ln) - (a + 4); if (off < -256 || off > 254 || off & 1) fail(`${mn} reaches 256 bytes either way; that label is ${off} away`, ln); return 0xD000 | COND_OF[base0.slice(1)] << 8 | ((off >> 1) & 255); });
    }
    if (base0 === 'cbz' || base0 === 'cbnz') {
      return two(a => { const off = value(ops[1], ln) - (a + 4); if (off < 0 || off > 126 || off & 1) fail(`${mn} only jumps forward, up to 126 bytes`, ln); return (base0 === 'cbnz' ? 0xB900 : 0xB100) | ((off >> 6) & 1) << 9 | ((off >> 1) & 31) << 3 | lowReg(ops[0], ln); });
    }
    if (base0 === 'push' || base0 === 'pop') {
      const m = mask(ops[0], ln), special = base0 === 'push' ? 1 << 14 : 1 << 15;
      if (!(m & ~(0xFF | special))) return two(() => (base0 === 'push' ? 0xB400 : 0xBC00) | (m & special ? 0x100 : 0) | (m & 255));
      if (m & (1 << 13) || (base0 === 'push' && m & (1 << 15))) fail('sp and (for push) pc can\'t be in this list', ln);
      return [4, () => [...h16(base0 === 'push' ? 0xE92D : 0xE8BD), ...h16(m)]];
    }
    if (base0 === 'movw') return [4, () => { const v = imm(ops[1], ln, 0xFFFF), rd = reg(ops[0], ln); return [...h16(0xF240 | ((v >> 11) & 1) << 10 | (v >> 12)), ...h16(((v >> 8) & 7) << 12 | rd << 8 | (v & 255))]; }];
    if (base0 === 'movs') return isReg(ops[1]) ? two(() => lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln)) : two(() => 0x2000 | lowReg(ops[0], ln) << 8 | imm(ops[1], ln, 255));
    if (base0 === 'mov') return two(() => { const rd = reg(ops[0], ln), rm = reg(ops[1], ln); return 0x4600 | (rd >> 3) << 7 | rm << 3 | (rd & 7); });
    if (base0 === 'cmp') {
      if (!isReg(ops[1])) return two(() => 0x2800 | lowReg(ops[0], ln) << 8 | imm(ops[1], ln, 255));
      return two(() => { const rn = reg(ops[0], ln), rm = reg(ops[1], ln); return rn < 8 && rm < 8 ? 0x4280 | rm << 3 | rn : 0x4500 | (rn >> 3) << 7 | rm << 3 | (rn & 7); });
    }
    if (base0 === 'adds' || base0 === 'subs') {
      const sub = base0 === 'subs' ? 1 : 0;
      if (ops.length === 2 && !isReg(ops[1])) return two(() => (sub ? 0x3800 : 0x3000) | lowReg(ops[0], ln) << 8 | imm(ops[1], ln, 255));
      if (ops.length === 2) return two(() => 0x1800 | sub << 9 | lowReg(ops[1], ln) << 6 | lowReg(ops[0], ln) << 3 | lowReg(ops[0], ln));
      if (isReg(ops[2])) return two(() => 0x1800 | sub << 9 | lowReg(ops[2], ln) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln));
      return two(() => 0x1C00 | sub << 9 | imm(ops[2], ln, 7) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln));
    }
    if (base0 === 'add' || base0 === 'sub') {
      const sub = base0 === 'sub';
      if (reg(ops[0], ln) === 13 && ops.length === 2 && !isReg(ops[1])) return two(() => { const v = imm(ops[1], ln, 508); if (v & 3) fail('sp moves in steps of 4', ln); return 0xB000 | (sub ? 0x80 : 0) | v >> 2; });
      if (!sub && ops.length === 3 && reg(ops[1], ln) === 13) return two(() => { const v = imm(ops[2], ln, 1020); if (v & 3) fail('steps of 4', ln); return 0xA800 | lowReg(ops[0], ln) << 8 | v >> 2; });
      if (!sub && ops.length === 2 && isReg(ops[1])) return two(() => { const rd = reg(ops[0], ln), rm = reg(ops[1], ln); return 0x4400 | (rd >> 3) << 7 | rm << 3 | (rd & 7); });
      fail(`this little assembler writes ${base0} with flags: ${base0}s`, ln);
    }
    if (base0 === 'lsls' || base0 === 'lsrs' || base0 === 'asrs') {
      const k = ['lsls', 'lsrs', 'asrs'].indexOf(base0);
      if (ops.length === 3) return two(() => { const v = imm(ops[2], ln, 32); if ((k === 0 && (v < 1 || v > 31)) || v < 1) fail('shift by 1 to 31', ln); return k << 11 | (v & 31) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln); });
      return two(() => 0x4000 | (k + 2) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln));
    }
    if (base0 === 'rsbs' || base0 === 'negs') return two(() => 0x4240 | lowReg(ops[1] ?? ops[0], ln) << 3 | lowReg(ops[0], ln));
    if (DP.includes(base0)) return two(() => 0x4000 | DP.indexOf(base0) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln));
    if (/^(sxth|sxtb|uxth|uxtb)$/.test(base0)) return two(() => 0xB200 | ['sxth', 'sxtb', 'uxth', 'uxtb'].indexOf(base0) << 6 | lowReg(ops[1], ln) << 3 | lowReg(ops[0], ln));
    if (base0 === 'adr') return two(a => { const off = value(ops[1], ln) - ((a + 4) & ~3); if (off < 0 || off > 1020 || off & 3) fail('adr reaches a label up to 1020 bytes ahead, on a multiple of 4', ln); return 0xA000 | lowReg(ops[0], ln) << 8 | off >> 2; });
    if (/^(ldr|str)(b|h|sb|sh)?$/.test(base0)) {
      const load = base0.startsWith('ldr'), kind = base0.slice(3);
      if (!/^\[/.test(ops[1] || '')) {
        if (base0 !== 'ldr') fail(`${mn} needs a [register] to read from`, ln);
        if (/^=/.test(ops[1] || '')) fail('this little assembler has no "=value": put a .word under a label after the function and write ldr r0, that_label', ln);
        return two(a => { const off = value(ops[1], ln) - ((a + 4) & ~3); if (off < 0 || off > 1020 || off & 3) fail(`ldr reaches a label up to 1020 bytes ahead, on a multiple of 4 (this one is ${off} away)`, ln); return 0x4800 | lowReg(ops[0], ln) << 8 | off >> 2; });
      }
      const p = mem(ops[1], ln);
      if (p.rm !== null) return two(() => 0x5000 | MEMR.indexOf(base0) << 9 | lowReg(regName(p.rm), ln) << 6 | lowReg(regName(p.rn), ln) << 3 | lowReg(ops[0], ln));
      if (kind === 'sb' || kind === 'sh') fail(`${mn} only comes as [rn, rm] here`, ln);
      const scale = kind === 'b' ? 1 : kind === 'h' ? 2 : 4;
      if (p.rn === 13) {
        if (scale !== 4) fail('only ldr and str reach through sp', ln);
        return two(() => { const v = imm(p.off, ln, 1020, 'offset'); if (v & 3) fail('steps of 4', ln); return (load ? 0x9800 : 0x9000) | lowReg(ops[0], ln) << 8 | v >> 2; });
      }
      const opc = scale === 4 ? (load ? 0x6800 : 0x6000) : scale === 1 ? (load ? 0x7800 : 0x7000) : (load ? 0x8800 : 0x8000);
      return two(() => { const v = imm(p.off, ln, 31 * scale, 'offset'); if (v % scale) fail(`steps of ${scale}`, ln); return opc | (v / scale) << 6 | lowReg(regName(p.rn), ln) << 3 | lowReg(ops[0], ln); });
    }
    fail(`I don't know the instruction "${mn}"`, ln);
  }

  for (const raw of String(source).split('\n')) {
    lineNo++;
    let s = stripComment(raw).trim();
    for (let m; (m = /^([A-Za-z_.$][\w.$]*):\s*/.exec(s));) { labels[m[1]] = pc; s = s.slice(m[0].length); }
    if (!s) continue;
    const cut = s.search(/\s/), mn = (cut < 0 ? s : s.slice(0, cut)).toLowerCase(), rest = cut < 0 ? '' : s.slice(cut).trim();
    const ln = lineNo;
    let size, emit;
    if (mn[0] === '.') {
      const ops = mn === '.asciz' || mn === '.ascii' ? [rest] : splitOps(rest);
      if (/^\.(syntax|cpu|thumb|text|global|globl|thumb_func|type|size|pool|section|arch|fpu)$/.test(mn)) continue;
      if (mn === '.equ' || mn === '.set') { equ[ops[0]] = ops[1]; continue; }
      if (mn === '.word' || mn === '.long' || mn === '.4byte') { size = 4 * ops.length; emit = () => ops.flatMap(o => { const v = value(o, ln) >>> 0; return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24]; }); }
      else if (mn === '.short' || mn === '.hword' || mn === '.2byte') { size = 2 * ops.length; emit = () => ops.flatMap(o => h16(value(o, ln) & 0xFFFF)); }
      else if (mn === '.byte') { size = ops.length; emit = () => ops.map(o => value(o, ln) & 255); }
      else if (mn === '.asciz' || mn === '.ascii') { const t = unquote(rest), z = mn === '.asciz' ? [0] : []; size = t.length + z.length; emit = () => [...[...t].map(c => c.charCodeAt(0) & 255), ...z]; }
      else if (mn === '.balign') {
        const to = Number(ops[0]), fill = ops[1] === undefined ? null : Number(ops[1]);
        size = (to - pc % to) % to;
        const n = size;
        // like gas in a code section: with no fill given, an odd byte is 0 and each pair is a nop
        emit = () => { if (fill !== null) return Array(n).fill(fill & 255); const out = []; if (n & 1) out.push(0); while (out.length < n) out.push(0x00, 0xBF); return out; };
      }
      else if (mn === '.space' || mn === '.skip') { size = value(ops[0], ln); const f = ops[1] === undefined ? 0 : Number(ops[1]); emit = () => Array(size).fill(f & 255); }
      else fail(`I don't know the directive "${mn}"`, ln);
    } else {
      [size, emit] = instruction(mn, splitOps(rest), ln);
    }
    items.push({ addr: pc, size, emit, line: ln });
    pc += size;
  }
  const bytes = new Uint8Array(pc - base), rows = [];
  for (const it of items) {
    const b = it.emit(it.addr, it.line);
    if (b.length !== it.size) fail(`(assembler) size changed between passes`, it.line);
    bytes.set(b, it.addr - base);
    rows.push({ addr: it.addr, size: it.size, line: it.line });
  }
  return { bytes, labels, rows, base };
}

// ------------------------------------------------------------------ the emulator

export const EXC_RETURN = 0xFFFFFFF9;       // "go back to thread mode, on the main stack": what lr holds inside a handler
const CALL_RETURN = 0xFFFFFF00;             // call(): a pretend return address the machine recognises
/** the fault status bits (ARMv7-M: CFSR at 0xE000ED28, HFSR at 0xE000ED2C, BFAR at 0xE000ED38) */
export const CFSR = { IBUSERR: 1 << 8, PRECISERR: 1 << 9, BFARVALID: 1 << 15, UNDEFINSTR: 1 << 16, INVSTATE: 1 << 17, INVPC: 1 << 18 };
export const HFSR_FORCED = 1 << 30;
export const SCB = { CFSR: 0xE000ED28, HFSR: 0xE000ED2C, BFAR: 0xE000ED38 };

/**
 * A Cortex-M in small. opts: { image (Uint8Array), base, ramBase, ramSize, poison (fill RAM with 0xA5 instead of 0),
 *   io: { read(addr) -> number | undefined, write(addr, value) -> true | undefined } }
 */
export function machine(opts) {
  const { image, base, ramBase = 0x20000000, ramSize = 0x2000, poison = false, io = {} } = opts;
  const ram = new Uint8Array(ramSize).fill(poison ? 0xA5 : 0);
  const R = new Uint32Array(16);
  const m = { R, ram, n: 0, z: 0, c: 0, v: 0, thumb: 1, steps: 0, fault: null, status: 'ready', trace: [], cfsr: 0, hfsr: 0, bfar: 0 };
  class Bus extends Error { constructor(addr, write) { super('bus'); this.addr = addr >>> 0; this.write = write; } }

  function read8(a) {
    a >>>= 0;
    if (a >= base && a < base + image.length) return image[a - base];
    if (a >= ramBase && a < ramBase + ramSize) return ram[a - ramBase];
    throw new Bus(a, false);
  }
  function read(a, bytes) {
    a >>>= 0;
    if (a >= 0x40000000 && a < 0x60000000 && io.read) { const v = io.read(a & ~3); if (v !== undefined) return (v >>> ((a & 3) * 8)) & (bytes === 4 ? 0xFFFFFFFF : bytes === 2 ? 0xFFFF : 0xFF); throw new Bus(a, false); }
    if (a >= 0xE000ED00 && a < 0xE000EE00) { const v = a === SCB.CFSR ? m.cfsr : a === SCB.HFSR ? m.hfsr : a === SCB.BFAR ? m.bfar : 0; return v >>> 0; }
    let v = 0;
    for (let k = bytes - 1; k >= 0; k--) v = (v << 8) | read8(a + k);
    return v >>> 0;
  }
  function write(a, v, bytes) {
    a >>>= 0;
    if (a >= 0x40000000 && a < 0x60000000 && io.write) { if (io.write(a, v >>> 0) !== undefined) return; throw new Bus(a, true); }
    if (a >= ramBase && a + bytes <= ramBase + ramSize) { for (let k = 0; k < bytes; k++) ram[a - ramBase + k] = (v >>> (8 * k)) & 255; return; }
    throw new Bus(a, true);       // flash can't be written by a plain store, and nothing else is there
  }
  m.read32 = a => read(a, 4); m.read8 = a => read(a, 1); m.write32 = (a, v) => write(a, v, 4);

  const setNZ = v => { m.n = v >>> 31; m.z = (v >>> 0) === 0 ? 1 : 0; };
  function addc(a, b, cin) {
    a >>>= 0; b >>>= 0;
    const wide = a + b + cin, r = wide >>> 0;
    m.c = wide > 0xFFFFFFFF ? 1 : 0;
    m.v = ((~(a ^ b) & (a ^ r)) >>> 31) & 1;
    setNZ(r);
    return r;
  }
  const cond = c => {
    switch (c) {
      case 0: return m.z; case 1: return !m.z; case 2: return m.c; case 3: return !m.c; case 4: return m.n; case 5: return !m.n;
      case 6: return m.v; case 7: return !m.v; case 8: return m.c && !m.z; case 9: return !m.c || m.z;
      case 10: return m.n === m.v; case 11: return m.n !== m.v; case 12: return !m.z && m.n === m.v; default: return m.z || m.n !== m.v;
    }
  };
  const xpsr = () => ((m.n << 31) | (m.z << 30) | (m.c << 29) | (m.v << 28) | (m.thumb << 24)) >>> 0;

  /** exception entry: the chip pushes r0-r3, r12, lr, the return address and xPSR, then runs the handler */
  function stack(ret) {
    let sp = R[13] >>> 0, pad = 0;
    if (sp & 4) { sp -= 4; pad = 1 << 9; }          // CCR.STKALIGN: the frame always sits on a multiple of 8
    sp = (sp - 32) >>> 0;
    const frame = [R[0], R[1], R[2], R[3], R[12], R[14], ret >>> 0, (xpsr() | pad) >>> 0];
    frame.forEach((w, i) => write(sp + 4 * i, w, 4));
    R[13] = sp; R[14] = EXC_RETURN;
    return sp;
  }
  function unstack() {
    const sp = R[13] >>> 0, f = [0, 1, 2, 3, 4, 5, 6, 7].map(i => read(sp + 4 * i, 4));
    R[0] = f[0]; R[1] = f[1]; R[2] = f[2]; R[3] = f[3]; R[12] = f[4]; R[14] = f[5];
    m.n = f[7] >>> 31; m.z = (f[7] >>> 30) & 1; m.c = (f[7] >>> 29) & 1; m.v = (f[7] >>> 28) & 1; m.thumb = (f[7] >>> 24) & 1;
    R[13] = (sp + 32 + (f[7] & (1 << 9) ? 4 : 0)) >>> 0;
    R[15] = f[6] & ~1;
  }
  const NAMES = { [CFSR.INVSTATE]: 'INVSTATE', [CFSR.UNDEFINSTR]: 'UNDEFINSTR', [CFSR.IBUSERR]: 'IBUSERR', [CFSR.PRECISERR]: 'PRECISERR' };
  function hardFault(bit, ret, bfar) {
    const before = Array.from(R);
    m.cfsr = (m.cfsr | bit | (bfar !== undefined ? CFSR.BFARVALID : 0)) >>> 0; m.hfsr = HFSR_FORCED; if (bfar !== undefined) m.bfar = bfar >>> 0;
    let sp = null, lockup = false;
    try { sp = stack(ret); } catch (e) { lockup = true; }
    let vec = 0; try { vec = read(base + 12, 4); } catch (e) { lockup = true; }
    if (!(vec & 1) || (vec & ~1) < base || (vec & ~1) >= base + image.length) lockup = true;
    m.fault = { kind: NAMES[bit], cfsr: m.cfsr, hfsr: m.hfsr >>> 0, bfar: bfar !== undefined ? bfar >>> 0 : null, sp, pc: ret >>> 0, lockup,
      frame: sp === null ? null : { r0: before[0], r1: before[1], r2: before[2], r3: before[3], r12: before[12], lr: before[14], pc: ret >>> 0, xpsr: read(sp + 28, 4) },
      regs: before, handler: vec >>> 0 };
    m.thumb = 1; R[15] = vec & ~1;
    m.status = 'fault';
  }
  function branch(addr, interwork) {
    addr >>>= 0;
    if (interwork && addr >= 0xFFFFFFF0) { unstack(); m.returned = true; return; }
    if (interwork && (addr & ~1) >>> 0 === CALL_RETURN) { m.status = 'returned'; return; }
    if (interwork) m.thumb = addr & 1;
    R[15] = addr & ~1;
  }

  function exec(ins, addr) {
    const pcv = (addr + 4) >>> 0;                   // what an instruction sees when it reads pc
    const g = r => r === 15 ? pcv : R[r];
    let next = (addr + ins.size) >>> 0;
    switch (ins.op) {
      case 'movs_r': R[ins.rd] = R[ins.rm]; setNZ(R[ins.rd]); break;
      case 'shift_i': case 'shift_r': {
        const v = R[ins.rm] >>> 0, s = ins.imm, k = ins.kind;
        let r = v;
        if (s > 0) {
          if (k === 0) { m.c = s <= 32 ? (v >>> (32 - s)) & 1 : 0; r = s < 32 ? v << s : 0; }
          else if (k === 1) { m.c = s <= 32 ? (v >>> (s - 1)) & 1 : 0; r = s < 32 ? v >>> s : 0; }
          else { const t = Math.min(s, 32); m.c = t === 32 ? v >>> 31 : (v >>> (t - 1)) & 1; r = t === 32 ? (v >> 31) : (v >> t); }
        }
        R[ins.rd] = r; setNZ(R[ins.rd]); break;
      }
      case 'addsub': { const b = ins.isImm ? ins.v : R[ins.v]; R[ins.rd] = ins.sub ? addc(R[ins.rn], ~b, 1) : addc(R[ins.rn], b, 0); break; }
      case 'movs_i': R[ins.rd] = ins.imm; setNZ(ins.imm); break;
      case 'cmp_i': addc(R[ins.rn], ~ins.imm, 1); break;
      case 'adds_i': R[ins.rd] = addc(R[ins.rd], ins.imm, 0); break;
      case 'subs_i': R[ins.rd] = addc(R[ins.rd], ~ins.imm, 1); break;
      case 'dp': {
        const a = R[ins.rd] >>> 0, b = R[ins.rm] >>> 0;
        switch (ins.k) {
          case 0: R[ins.rd] = a & b; setNZ(R[ins.rd]); break;
          case 1: R[ins.rd] = a ^ b; setNZ(R[ins.rd]); break;
          case 2: case 3: case 4: exec({ op: 'shift_r', kind: ins.k - 2, rd: ins.rd, rm: ins.rd, imm: b & 255, size: 2 }, addr); break;
          case 5: R[ins.rd] = addc(a, b, m.c); break;
          case 6: R[ins.rd] = addc(a, ~b, m.c); break;
          case 7: { const s = b & 31; if (b & 255) { const r = s ? ((a >>> s) | (a << (32 - s))) >>> 0 : a; m.c = r >>> 31; R[ins.rd] = r; } setNZ(R[ins.rd]); break; }
          case 8: setNZ(a & b); break;
          case 9: R[ins.rd] = addc(~b, 0, 1); break;
          case 10: addc(a, ~b, 1); break;
          case 11: addc(a, b, 0); break;
          case 12: R[ins.rd] = a | b; setNZ(R[ins.rd]); break;
          case 13: R[ins.rd] = Math.imul(a, b); setNZ(R[ins.rd]); break;
          case 14: R[ins.rd] = a & ~b; setNZ(R[ins.rd]); break;
          case 15: R[ins.rd] = ~b; setNZ(R[ins.rd]); break;
        }
        break;
      }
      case 'add_hi': { const r = (g(ins.rd) + g(ins.rm)) >>> 0; if (ins.rd === 15) { branch(r, false); return; } R[ins.rd] = r; break; }
      case 'cmp_hi': addc(g(ins.rn), ~g(ins.rm), 1); break;
      case 'mov_hi': if (ins.rd === 15) { branch(g(ins.rm), false); return; } R[ins.rd] = g(ins.rm); break;
      case 'bx': branch(g(ins.rm), true); return;
      case 'blx_r': { const t = g(ins.rm); R[14] = (next | 1) >>> 0; branch(t, true); return; }
      case 'ldr_lit': R[ins.rt] = read(ins.lit, 4); break;
      case 'mem_r': {
        const a = (R[ins.rn] + R[ins.rm]) >>> 0;
        switch (ins.k) {
          case 0: write(a, R[ins.rt], 4); break; case 1: write(a, R[ins.rt], 2); break; case 2: write(a, R[ins.rt], 1); break;
          case 3: R[ins.rt] = sx(read(a, 1), 8); break; case 4: R[ins.rt] = read(a, 4); break; case 5: R[ins.rt] = read(a, 2); break;
          case 6: R[ins.rt] = read(a, 1); break; case 7: R[ins.rt] = sx(read(a, 2), 16); break;
        }
        break;
      }
      case 'mem_i': { const a = (R[ins.rn] + ins.off) >>> 0; if (ins.load) R[ins.rt] = read(a, ins.bytes); else write(a, R[ins.rt], ins.bytes); break; }
      case 'adr': R[ins.rd] = ins.v; break;
      case 'add_sp_r': R[ins.rd] = (R[13] + ins.imm) >>> 0; break;
      case 'sp_adj': R[13] = (R[13] + ins.imm) >>> 0; break;
      case 'extend': { const v = R[ins.rm]; R[ins.rd] = ins.e === 0 ? sx(v & 0xFFFF, 16) : ins.e === 1 ? sx(v & 255, 8) : ins.e === 2 ? v & 0xFFFF : v & 255; break; }
      case 'cbz': if ((R[ins.rn] === 0) !== !!ins.nz) next = ins.target; break;
      case 'push': {
        let count = 0; for (let i = 0; i < 16; i++) if (ins.mask & (1 << i)) count++;
        let a = (R[13] - 4 * count) >>> 0; const sp = a;
        for (let i = 0; i < 16; i++) if (ins.mask & (1 << i)) { write(a, R[i], 4); a += 4; }
        R[13] = sp; break;
      }
      case 'pop': {
        let a = R[13] >>> 0, toPc = null;
        for (let i = 0; i < 16; i++) if (ins.mask & (1 << i)) { const v = read(a, 4); a += 4; if (i === 15) toPc = v; else R[i] = v; }
        R[13] = a;
        if (toPc !== null) { branch(toPc, true); return; }
        break;
      }
      case 'nop': break;
      case 'bcond': if (cond(ins.c)) next = ins.target; break;
      case 'b': case 'bw': next = ins.target; break;
      case 'bl': R[14] = (next | 1) >>> 0; next = ins.target; break;
      case 'movw': R[ins.rd] = ins.imm; break;
      default: { const e = new Error('undef'); e.undef = true; throw e; }
    }
    R[15] = next;
  }

  /** one instruction; false when the machine has stopped */
  function step() {
    const addr = R[15] >>> 0;
    if (!m.thumb) { hardFault(CFSR.INVSTATE, addr); return false; }
    let h, h2 = 0;
    try { h = read(addr, 2); if (is32(h)) h2 = read(addr + 2, 2); }
    catch (e) { hardFault(CFSR.IBUSERR, addr); return false; }
    const ins = decode(h, h2, addr);
    m.steps++;
    if (m.trace.length >= 64) m.trace.shift();
    m.trace.push(addr);
    if ((ins.op === 'b' || ins.op === 'bw') && ins.target === addr) { m.status = 'idle'; return false; }
    if (ins.op === 'bkpt') { m.status = 'bkpt'; return false; }
    try { exec(ins, addr); }
    catch (e) {
      if (e instanceof Bus) { hardFault(CFSR.PRECISERR, addr, e.addr); return false; }
      if (e.undef) { hardFault(CFSR.UNDEFINSTR, addr); return false; }
      throw e;
    }
    return m.status !== 'returned';
  }
  function run(max = 50000) {
    m.status = 'running';
    for (let k = 0; k < max; k++) if (!step()) return m.status;
    m.status = 'stuck';
    return m.status;
  }
  /** power on: sp and pc come from the first two words of the image (the vector table) */
  m.reset = () => {
    R.fill(0); m.fault = null; m.cfsr = 0; m.hfsr = 0; m.steps = 0; m.trace = [];
    const sp = read(base, 4), entry = read(base + 4, 4);
    R[13] = sp; R[14] = 0xFFFFFFFF; m.thumb = entry & 1; R[15] = entry & ~1; m.n = m.z = m.c = m.v = 0;
    m.status = 'ready';
    return m;
  };
  m.run = run; m.step = step;
  /** call a function the AAPCS way: arguments in r0-r3, the result comes back in r0 */
  m.call = (addr, args = [], max = 50000) => {
    args.forEach((a, i) => { R[i] = a >>> 0; });
    R[14] = (CALL_RETURN | 1) >>> 0; m.thumb = 1; R[15] = addr & ~1;
    const st = run(max);
    return { status: st, r0: R[0] >>> 0 };
  };
  /** an interrupt: stack the frame, run the handler from the vector table, come back */
  m.irq = (vector, max = 5000) => {
    const ret = R[15] >>> 0, entry = read(base + 4 * vector, 4);
    stack(ret); m.thumb = entry & 1; R[15] = entry & ~1; m.returned = false; m.status = 'running';
    for (let k = 0; k < max; k++) { if (!step()) return m.status; if (m.returned) { m.status = 'ready'; return 'ok'; } }
    m.status = 'stuck'; return 'stuck';
  };
  return m;
}
