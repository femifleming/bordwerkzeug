// fork, going deep: the pure logic behind the second chapter (no DOM, so node can test it).
//
//   moth2Source(v), moth2Image(v)   MOTH OS 2: a made-up 2 KB firmware for a made-up sampler with a Cortex-M chip,
//                                   written here in Thumb assembly and assembled by thumb.js. Nobody's real firmware.
//   runMoth2(img, opts)             power it on in the emulator: the screen, the LED, the DAC, or a HardFault
//   crc(bytes, params), CRC16       any CRC up to 32 bits, and the catalogue the "which CRC is it?" step tries
//   packUpdate, checkUpdate         the made-up MUPD update file and the bootloader that judges it
//   pickSlotRef, preflightRef       the dual-image boot choice and the before-you-flash checks
//   findSigRef, stringsRef, xrefsRef, funcStartRef, applyHunkRef   reference answers the checks compare with
import { assemble, machine, disasm, listing, encBL, encBW, encB, decBL, hx } from './thumb.js';
import { runJS } from './logic.js';

export const MOTH2 = {
  base: 0x08004000, size: 0x800, slot: 0xC000,           // the app slot: 48 KB after a 16 KB bootloader
  ram: 0x20000000, ramSize: 0x2000,                      // 8 KB of RAM: the stack starts at 0x20002000 and grows down
  LCD: 0x40000000, LED: 0x40000004, KNOB: 0x40000008, RATE: 0x4000000C, DAC: 0x40000010,
  names: ['FILTER', 'AMP', 'LFO', 'DELAY', 'REVERB', 'LOOPER'],
  versions: ['2.0', '2.1'],
};

const sine = () => Array.from({ length: 64 }, (_, i) => Math.round(32767 * Math.sin(2 * Math.PI * i / 64)));

/** the whole OS, as GNU as would take it. 2.1 adds a start-up click (so everything after main moves) and a lower tempo floor. */
export function moth2Source(version = '2.0') {
  const v21 = version === '2.1', floor = v21 ? 20 : 30;
  const table = []; const s = sine();
  for (let i = 0; i < 64; i += 8) table.push('    .short ' + s.slice(i, i + 8).join(', '));
  return `    .syntax unified
    .cpu cortex-m3
    .thumb
    .equ LCD,  0x40000000       @ write a letter here and it shows on the screen
    .equ LED,  0x40000004
    .equ KNOB, 0x40000008       @ read: where the tempo knob is
    .equ RATE, 0x4000000C       @ write: the audio timer's rate
    .equ DAC,  0x40000010       @ write: one sample out
    .equ RAM,  0x20000000       @ +0 tempo, +4 phase, +8 milliseconds, +12 the names' CRC

vectors:
    .word 0x20002000            @ 00 where the stack starts: the top of RAM
    .word reset + 1             @ 04 Reset
    .word hang + 1              @ 08 NMI
    .word hardfault + 1         @ 0c HardFault
    .word hang + 1              @ 10 MemManage
    .word hang + 1              @ 14 BusFault
    .word hang + 1              @ 18 UsageFault
    .word 0, 0, 0, 0            @ 1c reserved
    .word hang + 1              @ 2c SVCall
    .word hang + 1              @ 30 DebugMon
    .word 0                     @ 34 reserved
    .word hang + 1              @ 38 PendSV
    .word systick + 1           @ 3c SysTick
    .word audio_irq + 1         @ 40 IRQ 0: the audio timer
    .word hang + 1              @ 44 IRQ 1

reset:
    bl   init_audio
    bl   selfcheck
    bl   main
hang:
    b    hang
hardfault:
    b    hardfault

systick:
    ldr  r3, lit_ram_s
    ldr  r2, [r3, #8]
    adds r2, #1
    str  r2, [r3, #8]
    bx   lr
    .balign 4
lit_ram_s:
    .word RAM

init_audio:
    ldr  r3, lit_rate_reg
    ldr  r2, lit_rate
    str  r2, [r3]
    bx   lr
    .balign 4
lit_rate_reg:
    .word RATE
lit_rate:
    .word 48000

selfcheck:
    push {r4, lr}
    ldr  r0, lit_names
    movs r1, #35
    bl   crc32
    ldr  r3, lit_ram_c
    str  r0, [r3, #12]
    pop  {r4, pc}
    .balign 4
lit_names:
    .word fx0
lit_ram_c:
    .word RAM

main:
    push {r4, r5, r6, lr}
${v21 ? '    bl   click\n' : ''}    ldr  r0, lit_banner
    bl   puts
    ldr  r3, lit_knob
    ldr  r0, [r3]
    bl   set_tempo
    ldr  r0, lit_str_tempo
    bl   puts
    ldr  r3, lit_ram_m
    ldr  r0, [r3]
    bl   print_num
    movs r0, #10
    bl   putc
    ldr  r4, lit_fx
    movs r5, #6
main_fx:
    ldr  r0, [r4]
    bl   puts
    movs r0, #32
    bl   putc
    adds r4, #4
    subs r5, #1
    bne  main_fx
    pop  {r4, r5, r6, pc}
    .balign 4
lit_banner:
    .word str_banner
lit_knob:
    .word KNOB
lit_str_tempo:
    .word str_tempo
lit_ram_m:
    .word RAM
lit_fx:
    .word fx_table
${v21 ? `
click:
    ldr  r3, lit_dac_c
    ldr  r2, lit_click
    str  r2, [r3]
    movs r2, #0
    str  r2, [r3]
    bx   lr
    .balign 4
lit_dac_c:
    .word DAC
lit_click:
    .word 0x7fff
` : ''}
putc:
    ldr  r3, lit_lcd
    str  r0, [r3]
    bx   lr
    .balign 4
lit_lcd:
    .word LCD

puts:
    push {r4, lr}
    mov  r4, r0
puts_next:
    ldrb r0, [r4]
    cmp  r0, #0
    beq  puts_done
    bl   putc
    adds r4, #1
    b    puts_next
puts_done:
    pop  {r4, pc}

set_tempo:
    ldr  r3, lit_max
    cmp  r0, r3
    ble  tempo_low
    mov  r0, r3
tempo_low:
    cmp  r0, #${floor}
    bge  tempo_store
    movs r0, #${floor}
tempo_store:
    ldr  r3, lit_ram_t
    str  r0, [r3]
    bx   lr
    .balign 4
lit_max:
    .word 300
lit_ram_t:
    .word RAM

print_num:
    push {r4, r5, r6, lr}
    mov  r4, r0
    movs r6, #0
    movs r5, #100
    bl   digit
    movs r5, #10
    bl   digit
    movs r0, #48
    adds r0, r0, r4
    bl   putc
    pop  {r4, r5, r6, pc}

digit:
    push {r7, lr}
    movs r7, #0
digit_more:
    cmp  r4, r5
    blt  digit_out
    subs r4, r4, r5
    adds r7, #1
    b    digit_more
digit_out:
    orrs r6, r7
    beq  digit_skip
    movs r0, #48
    adds r0, r0, r7
    bl   putc
digit_skip:
    pop  {r7, pc}

audio_irq:
    ldr  r3, lit_ram_a
    ldr  r2, [r3, #4]
    adds r2, #1
    movs r1, #63
    ands r2, r1
    str  r2, [r3, #4]
    ldr  r1, lit_sine
    lsls r2, r2, #1
    ldrsh r0, [r1, r2]
    ldr  r3, lit_dac
    str  r0, [r3]
    bx   lr
    .balign 4
lit_ram_a:
    .word RAM
lit_sine:
    .word sine_table
lit_dac:
    .word DAC

crc32:
    push {r4, r5, r6, lr}
    ldr  r5, lit_poly
    movs r2, #0
    mvns r2, r2
    b    crc_check
crc_byte:
    ldrb r3, [r0]
    adds r0, #1
    eors r2, r3
    movs r4, #8
crc_bit:
    lsrs r2, r2, #1
    bcc  crc_skip
    eors r2, r5
crc_skip:
    subs r4, #1
    bne  crc_bit
    subs r1, #1
crc_check:
    cmp  r1, #0
    bne  crc_byte
    mvns r0, r2
    pop  {r4, r5, r6, pc}
    .balign 4
lit_poly:
    .word 0xEDB88320

str_banner:
    .asciz "MOTH OS ${version}\\n"
str_tempo:
    .asciz "TEMPO "
${MOTH2.names.map((n, i) => `fx${i}:\n    .asciz "${n}"`).join('\n')}
    .balign 4, 0
fx_table:
    .word fx0, fx1, fx2, fx3, fx4, fx5
sine_table:
${table.join('\n')}
`;
}

const BUILT = {};
function build(version) {
  if (!BUILT[version]) {
    const a = assemble(moth2Source(version), MOTH2.base);
    const img = new Uint8Array(MOTH2.size).fill(0xFF);        // erased flash reads ff
    img.set(a.bytes, 0);
    BUILT[version] = { img, labels: a.labels, used: a.bytes.length, rows: a.rows };
  }
  return BUILT[version];
}
/** a fresh copy of the image file (2 KB; the code and data, then ff to the end) */
export const moth2Image = (version = '2.0') => build(version).img.slice();
/** where everything is. A closed binary has no such list: lessons use it only to check answers and to make starters. */
export const moth2Labels = (version = '2.0') => build(version).labels;
export const moth2Used = (version = '2.0') => build(version).used;

export const u32le = (b, at) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
export const u32be = (b, at) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
export const u16be = (b, at) => (b[at] << 8) | b[at + 1];
export const le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24];
export const be32 = v => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

/**
 * Power the image on in the emulator. opts: { knob (what the tempo knob reads), poison (junk in RAM instead of zeros),
 * audio (how many times the audio timer fires after boot) }.
 * Gives { ok, status ('idle' | 'fault' | 'stuck'), screen, leds, rate, dac, tempo, fault, steps, trace }.
 */
export function runMoth2(img, { knob = 120, poison = false, audio = 64, max = 60000 } = {}) {
  let screen = '';
  const leds = [], dac = [];
  let rate = null;
  const io = {
    read: a => a === MOTH2.KNOB ? knob >>> 0 : a >= MOTH2.LCD && a <= MOTH2.DAC ? 0 : undefined,
    write: (a, v) => {
      if (a === MOTH2.LCD) { screen += String.fromCharCode(v & 255); return true; }
      if (a === MOTH2.LED) { leds.push(v >>> 0); return true; }
      if (a === MOTH2.RATE) { rate = v >>> 0; return true; }
      if (a === MOTH2.DAC) { dac.push(v | 0); return true; }
      if (a === MOTH2.KNOB) return true;
      return undefined;
    },
  };
  const out = { ok: false, status: 'fault', screen: '', leds, dac, rate: null, tempo: null, fault: null, steps: 0, trace: [] };
  if (!(img instanceof Uint8Array) || img.length < 8) return { ...out, status: 'empty', why: 'there is no image to run' };
  const m = machine({ image: img, base: MOTH2.base, ramBase: MOTH2.ram, ramSize: MOTH2.ramSize, poison, io });
  m.reset();
  const status = m.run(max);
  let irqs = 0;
  if (status === 'idle') for (; irqs < audio; irqs++) if (m.irq(16) !== 'ok') break;
  const ok = status === 'idle' && irqs === audio && !m.fault;
  return { ok, status: m.fault ? 'fault' : status === 'idle' && irqs < audio ? 'stuck' : status, screen, leds, dac, rate,
    tempo: m.read32(MOTH2.ram), crc: m.read32(MOTH2.ram + 12), fault: m.fault, steps: m.steps, trace: m.trace.slice(), read32: m.read32 };
}
/** the bench's two-line story of a run that went wrong */
export function describeRun(r) {
  if (r.ok) return r.screen;
  if (r.status === 'empty') return r.why;
  if (r.fault) {
    const f = r.fault;
    return `${r.screen}${r.screen && !r.screen.endsWith('\n') ? '\n' : ''}*** HARD FAULT ***\n` +
      (f.lockup ? 'and the HardFault handler could not run either: the chip is locked up\n' : `the chip stopped in its HardFault handler at 0x${hx(f.handler & ~1)}\n`) +
      `sp   0x${f.sp === null ? '????????' : hx(f.sp)}   (the 8-word frame starts here)\nCFSR 0x${hx(f.cfsr)}   HFSR 0x${hx(f.hfsr)}` + (f.bfar !== null ? `   BFAR 0x${hx(f.bfar)}` : '');
  }
  const seen = [...new Set(r.trace.slice(-24))].sort((a, b) => a - b);
  return `${r.screen}${r.screen && !r.screen.endsWith('\n') ? '\n' : ''}*** STUCK ***\n${r.steps} instructions and still going: it is going round between 0x${hx(seen[0])} and 0x${hx(seen[seen.length - 1])}`;
}

// ------------------------------------------------------------------ CRCs

const reflect = (v, bits) => { let r = 0; for (let i = 0; i < bits; i++) if (v & (2 ** i)) r += 2 ** (bits - 1 - i); return r; };
/** any CRC from 8 to 32 bits wide, the catalogue way: { width, poly, init, refin, refout, xorout } */
export function crc(bytes, { width = 16, poly, init = 0, refin = false, refout = false, xorout = 0 }) {
  const mask = width === 32 ? 0xFFFFFFFF : 2 ** width - 1, top = 2 ** (width - 1);
  let c = init >>> 0;
  for (let b of bytes) {
    if (refin) b = reflect(b, 8);
    c = (c ^ ((b << (width - 8)) >>> 0)) >>> 0;
    for (let k = 0; k < 8; k++) c = (c >= top ? ((c * 2) & mask) ^ poly : (c * 2) & mask) >>> 0;
    c = (c & mask) >>> 0;
  }
  if (refout) c = reflect(c, width);
  return ((c ^ xorout) & mask) >>> 0;
}
/** CRC-16s that shift left (no reflecting), by their catalogue names (Greg Cook's "Catalogue of parametrised CRC algorithms") */
export const CRC16 = [
  { name: 'XMODEM', poly: 0x1021, init: 0x0000 },
  { name: 'CCITT-FALSE', poly: 0x1021, init: 0xFFFF },
  { name: 'BUYPASS', poly: 0x8005, init: 0x0000 },
  { name: 'CMS', poly: 0x8005, init: 0xFFFF },
];
export const crc16 = (bytes, poly = 0x1021, init = 0xFFFF) => crc(bytes, { width: 16, poly, init });
export const NINE = [...'123456789'].map(c => c.charCodeAt(0));

// ------------------------------------------------------------------ the update file (MUPD) and the bootloader

export const MUPD = { header: 0x18, magic: 'MUPD', size: 4, version: 6, load: 8, length: 0x0c, crc: 0x10, algo: 'CCITT-FALSE' };
/** wrap an image as the Moth II's update file: a big-endian header, then the image as it is */
export function packUpdate(img, { major = 2, minor = 0, load = MOTH2.base } = {}) {
  const f = new Uint8Array(MUPD.header + img.length);
  f.set([...MUPD.magic].map(c => c.charCodeAt(0)), 0);
  f.set([0, MUPD.header, major, minor], 4);
  f.set(be32(load), MUPD.load);
  f.set(be32(img.length), MUPD.length);
  const c = crc16(img);
  f.set([c >> 8, c & 255], MUPD.crc);
  f.set(img, MUPD.header);
  return f;
}
/** the bootloader's verdict on an update file (error numbers as on the first Moth: -2 not ours, -3 length, -4 checksum; -5 is new) */
export function checkUpdate(file) {
  const no = (code, screen) => ({ ok: false, code, screen });
  if (!(file instanceof Uint8Array) || file.length < MUPD.header || String.fromCharCode(...file.slice(0, 4)) !== MUPD.magic) return no(-2, 'ERROR -2: NOT AN UPDATE FILE');
  if (u16be(file, MUPD.size) !== MUPD.header) return no(-2, `ERROR -2: HEADER SIZE (says ${u16be(file, MUPD.size)}, this bootloader knows ${MUPD.header})`);
  const load = u32be(file, MUPD.load), len = u32be(file, MUPD.length);
  if (load !== MOTH2.base) return no(-5, `ERROR -5: ADDRESS (0x${hx(load)}: the bootloader only writes the app slot at 0x${hx(MOTH2.base)})`);
  if (len !== file.length - MUPD.header || len === 0 || len % 4 || len > MOTH2.slot) return no(-3, `ERROR -3: LENGTH (the header says ${len} bytes, the file holds ${file.length - MUPD.header})`);
  const payload = file.slice(MUPD.header), want = u16be(file, MUPD.crc), got = crc16(payload);
  if (want !== got) return { ...no(-4, `ERROR -4: CRC (stored ${hx(want, 4)}, the image gives ${hx(got, 4)})`), want, got };
  return { ok: true, code: 0, version: `${file[6]}.${file[7]}`, image: payload, screen: `UPDATE ${file[6]}.${file[7]} OK: ${len} bytes written at 0x${hx(load)}` };
}

// ------------------------------------------------------------------ reference answers

/** every offset where the bytes match; null in the signature matches anything */
export function findSigRef(img, sig) {
  const out = [];
  outer: for (let i = 0; i + sig.length <= img.length; i++) {
    for (let k = 0; k < sig.length; k++) if (sig[k] !== null && sig[k] !== undefined && img[i + k] !== sig[k]) continue outer;
    out.push(i);
  }
  return out;
}
/** runs of at least `min` printable bytes (0x20 to 0x7e): [[offset, text], ...] */
export function stringsRef(img, min = 4) {
  const out = []; let start = -1;
  for (let i = 0; i <= img.length; i++) {
    const p = i < img.length && img[i] >= 0x20 && img[i] <= 0x7e;
    if (p && start < 0) start = i;
    if (!p && start >= 0) { if (i - start >= min) out.push([start, String.fromCharCode(...img.slice(start, i))]); start = -1; }
  }
  return out;
}
/** every offset (a multiple of 4) where the four bytes, low byte first, are this number */
export function xrefsRef(img, value) {
  const out = [];
  for (let i = 0; i + 4 <= img.length; i += 4) if (u32le(img, i) === (value >>> 0)) out.push(i);
  return out;
}
/** walk back from an offset to the nearest push {..., lr} (second byte 0xb5) */
export function funcStartRef(img, off) {
  for (let o = off & ~1; o >= 0; o -= 2) if (img[o + 1] === 0xB5) return o;
  return -1;
}
/** the first run of at least `size` ff bytes that starts on a multiple of 4 */
export function findFreeRef(img, size) {
  for (let s = 0; s + size <= img.length; s += 4) {
    let ok = true;
    for (let k = 0; k < size; k++) if (img[s + k] !== 0xFF) { ok = false; break; }
    if (ok) return s;
  }
  return -1;
}

/** which image the bootloader starts. A slot: { valid, version, confirmed, tries }. Gives 'A', 'B' or 'recovery'. */
export function pickSlotRef(a, b) {
  const ok = s => !!s && !!s.valid && (!!s.confirmed || s.tries < 3);
  const c = [['A', a], ['B', b]].filter(([, s]) => ok(s));
  if (!c.length) return 'recovery';
  return c.length === 2 && c[1][1].version > c[0][1].version ? 'B' : c[0][0];
}

/** the checks before a first flash: [] when all is well, else the names of what is wrong */
export function preflightRef(img) {
  const bad = [];
  if (!(img instanceof Uint8Array) || img.length < 8 || img.length % 4 !== 0 || img.length > MOTH2.slot) return ['length'];
  const sp = u32le(img, 0), reset = u32le(img, 4);
  if (sp <= MOTH2.ram || sp > MOTH2.ram + MOTH2.ramSize || sp % 8 !== 0) bad.push('stack');
  if (reset % 2 === 0 || reset < MOTH2.base || reset >= MOTH2.base + img.length) bad.push('reset');
  if (bad.length) return bad;
  const clean = runMoth2(img);
  if (!clean.ok) return ['boot'];
  const dirty = runMoth2(img, { poison: true });
  if (!dirty.ok || dirty.screen !== clean.screen) return ['ram'];
  return bad;
}

/** one hunk of a unified diff: { start (1-based line in the old file), lines: [' same', '-gone', '+new'] } */
export function applyHunkRef(lines, hunk) {
  let at = hunk.start - 1;
  const out = lines.slice(0, at);
  for (const l of hunk.lines) {
    const tag = l[0], text = l.slice(1);
    if (tag === '+') { out.push(text); continue; }
    if (lines[at] !== text) throw new Error(`the patch does not apply: line ${at + 1} is "${lines[at]}", the patch expects "${text}"`);
    if (tag === ' ') out.push(text);
    at++;
  }
  return out.concat(lines.slice(at));
}

// ------------------------------------------------------------------ the hook the lessons build (reference)

/** the new code a hook calls: light the LED. As a compiler would write it, it uses r0 and r3 freely (the AAPCS lets it). */
export const BLINK_SRC = `blink:
    ldr  r3, lit_led
    movs r0, #1
    str  r0, [r3]
    bx   lr
    .balign 4
lit_led:
    .word 0x40000004
`;
export const blinkBytes = () => Array.from(assemble(BLINK_SRC, 0).bytes);   // position-independent: the ldr is pc-relative

export const PUSH_R0_R4_LR = [0x1f, 0xb5];                 // push {r0, r1, r2, r3, r4, lr}
export const POP_R0_R4_LR = [0xbd, 0xe8, 0x1f, 0x40];      // pop  {r0, r1, r2, r3, r4, lr}   (the 32-bit pop: e8bd 401f)

/** where main calls set_tempo: ldr r0, [r3] / bl ... / ldr r0, [pc, ...]; the bytes that move between builds are wild */
export const SITE_SIG = [0x18, 0x68, null, 0xf0, null, 0xf8, null, 0x48];

/**
 * The call-site hook, written so it carries from one version to the next: find the call by its signature, read where
 * the stock bl goes, put the new code and a trampoline in free flash, and point the call at the trampoline.
 */
export function installHookRef(img) {
  const hits = findSigRef(img, SITE_SIG);
  if (hits.length !== 1) throw new Error(`the signature should be found once; it was found ${hits.length} times`);
  const site = hits[0] + 2, A = o => MOTH2.base + o;
  const stock = decBL(A(site), img[site] | img[site + 1] << 8, img[site + 2] | img[site + 3] << 8);
  const cave = findFreeRef(img, 64), code = cave + 16;
  const tramp = [...PUSH_R0_R4_LR, ...encBL(A(cave + 2), A(code)), ...POP_R0_R4_LR, ...encBW(A(cave + 10), stock)];
  img.set(tramp, cave);
  img.set(blinkBytes(), code);
  img.set(encBL(A(site), A(cave)), site);
  return { site, cave, code, stock };
}

export { assemble, machine, disasm, listing, encBL, encBW, encB, decBL, hx };

// ------------------------------------------------------------------ running the learner's code (the moth2 bench)

/** two broken builds of 2.0 for the fault lesson: a bad address in a literal pool, and RAM used before it is set */
export function brokenImage(kind) {
  if (kind === 'bad') {
    const img = moth2Image();
    img.set(le32(MOTH2.ram + MOTH2.ramSize), moth2Labels().lit_ram_t - MOTH2.base);
    return img;
  }
  const count = ['ldr r3, lit_ram_m', 'ldr r0, [r3, #16]', 'adds r0, #1', 'str r0, [r3, #16]', 'adds r0, #47', 'bl putc'];
  const a = assemble(moth2Source().replace('main:\n    push {r4, r5, r6, lr}\n', m => m + count.map(l => '    ' + l + '\n').join('')), MOTH2.base);
  const img = new Uint8Array(MOTH2.size).fill(0xFF);
  img.set(a.bytes, 0);
  return img;
}

/** the names a lesson may define; checks call them with inputs of their own */
export const NAMES = ['src', 'setTempo', 'litAddress', 'strings', 'xrefs', 'vectors', 'funcStart', 'bl', 'findSig', 'install',
  'fixed', 'preflight', 'pickSlot', 'whichCrc', 'pack', 'applyHunk', 'flashByFile', 'release', 'target', 'crc16', 'changed'];

export function runDeep(code) {
  const out = [], print = (...a) => { if (out.length < 200) out.push(a.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')); };
  const api = {
    print, hx, u32: u32le, u32be, assemble, encBL, encBW, decBL, crc, CRC16, BASE: MOTH2.base,
    load: (v = '2.0') => v === 'bad' || v === 'dirty' ? brokenImage(v) : moth2Image(v),
    list: (img, addr, n = 12) => print(listing(disasm(img, MOTH2.base, addr, n))),
    run: (img, opts) => runMoth2(img, opts),
    show: img => print(describeRun(runMoth2(img))),
    findFree: findFreeRef, blink: blinkBytes, hook: installHookRef,
  };
  const r = runJS(code, api, NAMES);
  return { ok: r.ok, error: r.error, line: r.line, output: out.join('\n'), fns: r.fns };
}
