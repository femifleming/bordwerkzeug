// fork, the second half: no source at all. Every image here is MOTH II, a made-up 2 KB firmware (deep.js) that
// runs in a small emulator. Checks call the functions the learner wrote with inputs of their own.
import { fill } from '../../core/fill.js';
import { S } from '../maths/lib.js';
import * as D from './deep.js';

const B = D.MOTH2.base, L = D.moth2Labels(), IMG = D.moth2Image();
const asmList = (a, n) => D.listing(D.disasm(IMG, B, a, n)).replace(/</g, '&lt;');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const arr = x => x && x.length !== undefined ? Array.from(x) : x;
const h = D.hx;

/** a check that runs f(fns) when the code ran; a throw from the learner's function becomes the message */
const chk = (names, f) => r => {
  if (!r.ok) return r.error || 'It did not run.';
  for (const n of names) if (r.fns[n] === undefined) return `Keep ${n}: I need it.`;
  try { return f(r.fns); } catch (e) { return 'When I tried it: ' + String(e.message || e).replace(/</g, '&lt;'); }
};
const q = (question, options, answer, why, wrong) => ({ quiz: { q: question, options, answer, why, wrong } });
const L2 = { bench: 'moth2', lang: 'js' };
const code = (say, task, names, src, check, hints) => ({ say, task, ...fill(src), check: chk(names, check), hints });

// ---------------------------------------------------------------- shared checks
const tempoCheck = f => {
  for (const x of [-5, 0, 29, 30, 31, 120, 300, 301, 4000]) {
    const want = Math.max(30, Math.min(300, x)), got = f.setTempo(x);
    if (got !== want) return `setTempo(${x}) gives ${got}; the machine code stores ${want}.`;
  }
  return true;
};
function sum4Check(f) {
  if (typeof f.src !== 'string') return 'Keep src as a string of assembly.';
  const a = D.assemble(f.src, B), img = new Uint8Array(a.bytes);
  for (const list of [[1, 2, 3], [10, 20, 30, 40, 50], [7]]) {
    const m = D.machine({ image: img, base: B, ramBase: D.MOTH2.ram, ramSize: D.MOTH2.ramSize });
    list.forEach((v, i) => m.write32(D.MOTH2.ram + 4 * i, v));
    m.R[13] = D.MOTH2.ram + D.MOTH2.ramSize; m.R[4] = 0x1234;
    const got = m.call(B, [D.MOTH2.ram, list.length], 2000), want = list.reduce((s, v) => s + v);
    if (got.status !== 'returned') return `The run ended as "${got.status}", not by returning. Is what you push the same as what you pop?`;
    if (got.r0 !== want) return `For ${list.join(', ')} it returns ${got.r0}, not ${want}.`;
    if (m.R[4] !== 0x1234) return `The sum is right, but r4 held 0x1234 before the call and 0x${h(m.R[4])} after. The caller was still using it.`;
    if (m.R[13] !== D.MOTH2.ram + D.MOTH2.ramSize) return 'The stack pointer did not come back to where it was.';
  }
  return true;
}
const hookCheck = (img, out, stock) => {
  for (const knob of [10, 120, 500]) {
    const a = D.runMoth2(stock, { knob }), b = D.runMoth2(out, { knob });
    if (!b.ok) return `With the knob at ${knob} your image does not boot: ${b.status}.`;
    if (b.screen !== a.screen || b.tempo !== a.tempo) return `With the knob at ${knob} stock shows tempo ${a.tempo}, yours ${b.tempo}. Something the old code needed got overwritten.`;
    if (!same(b.leds, [1])) return 'The LED never lit: the new code was not reached.';
  }
  return true;
};

// ---------------------------------------------------------------- the lessons
export default [
  { id: 'thumb', title: 'reading thumb', minutes: 18, chapter: 'no source', chapterNote: 'read, find, hook and ship a bare binary', ...L2, steps: [
    { say: `<p>So far you had source. Now you have only bytes. A <b>disassembler</b> turns them back into <b>Thumb</b>, the instruction
      set of the Cortex-M chips in most small instruments. The chip has 16 registers. <code>r0</code> to <code>r12</code> hold numbers,
      <code>sp</code> is the stack, <code>lr</code> is where to return, <code>pc</code> is here.</p>
      <p>This is a real listing of one function in MOTH II, a made-up sampler. <code>cmp</code> compares, <code>ble</code> and
      <code>bge</code> branch on "less or equal" and "greater or equal" as signed numbers. The argument arrives in <code>r0</code>.</p>
      <pre>${asmList(L.set_tempo, 10)}</pre>`,
      task: 'What does it do with the number it is given?',
      ...q('The function:', ['stores it, held between 30 and 300', 'stores it only when it is between 30 and 300', 'adds 30 and caps at 300'], 0,
        'Above 300 it is replaced by 300, below 30 by 30, and whatever is left is stored in RAM.', { 1: 'Every path reaches the str. Out-of-range values are replaced, not dropped.', 2: 'There is no add. The 30 is only compared with and moved.' }) },
    code(`<p>Proving you read it right means writing it again. Negative numbers count too: <code>ble</code> is the signed branch.</p>`,
      'Write setTempo(x) so it returns what the listing stores.', ['setTempo'],
      S`list(load(), 0x${h(L.set_tempo)}, 10)

function setTempo(x) {
  ⟪return x > 300 ? 300 : x < 30 ? 30 : x¦return x⟫
}
`, tempoCheck, ['Two limits. Check the top one, then the bottom one.']),
    { say: `<p>Functions must agree on who may wreck which register. On ARM the agreement is the <b>AAPCS</b>. Arguments go in
      <code>r0</code> to <code>r3</code>, the answer comes back in <code>r0</code>. A function may overwrite <code>r0-r3</code> and
      <code>r12</code> freely. It must give back <code>r4-r11</code> and <code>sp</code> as it found them.</p>
      <p>That is why a function starts with <code>push {r4, lr}</code> (the <b>prologue</b>) and ends with
      <code>pop {r4, pc}</code> (the <b>epilogue</b>). Popping the saved <code>lr</code> into <code>pc</code> is the return.</p>`,
      task: 'Read the prologue.',
      ...q('A function begins push {r4, r5, r6, lr}. What has it told you?', ['it takes four arguments', 'it uses r4 to r6 and calls something else or returns through the stack', 'it has four local variables in flash'], 1,
        'It saves what it must give back, and lr because a bl inside would overwrite it.', { 0: 'Arguments arrive in r0 to r3, and nothing about them shows in the push.', 2: 'Flash is not written by a push. The stack is in RAM.' }) },
    code(`<p>A bug hunt in assembly. <code>sum4</code> adds <code>r1</code> words starting at the address in <code>r0</code>. The sums
      come out right, and still the program that calls it breaks later. <code>adds</code> adds, <code>subs</code> subtracts and
      sets the flags, <code>bne</code> loops while the result is not zero.</p>`,
      'Repair sum4 so the caller gets its registers back.', ['src'],
      S`const src = [
  'sum4:',
  ⟪'  push {r4, lr}',¦⟫
  '  movs r4, #0',
  'again:',
  '  ldr  r2, [r0, #0]',
  '  adds r4, r4, r2',
  '  adds r0, #4',
  '  subs r1, #1',
  '  bne  again',
  '  mov  r0, r4',
  ⟪'  pop  {r4, pc}',¦'  bx   lr',⟫
].join('\n')

print(assemble(src, BASE).bytes.length, 'bytes')
`, sum4Check, ['r4 is one of the registers that must come back unchanged.', 'push {r4, lr} at the top, pop {r4, pc} instead of bx lr.']),
    code(`<p>A 16-bit instruction has no room for a 32-bit number, so the compiler parks the number after the function, in a
      <b>literal pool</b>, and loads it relative to <code>pc</code>. Reading code means finding these. The rule: take the
      instruction's address plus 4, clear the low two bits, then add the offset written in the instruction.</p>`,
      'Write litAddress(at, offset): where ldr rX, [pc, #offset] at address `at` reads from.', ['litAddress'],
      S`list(load(), 0x${h(L.set_tempo)}, 1)

function litAddress(at, offset) {
  ⟪return ((at + 4) & ~3) + offset¦return at + offset⟫
}
`, f => {
        for (const [a, o] of [[L.set_tempo, 16], [0x08004102, 8], [0x08004090, 0]]) {
          const want = ((a + 4) & ~3) + o, got = f.litAddress(a, o);
          if (got !== want) return `For 0x${h(a)} and ${o} you say 0x${h(got || 0)}; the chip reads 0x${h(want)}.`;
        }
        return true;
      }, ['& ~3 clears the low two bits.']),
  ] },

  { id: 'find', title: 'finding your way in a binary', minutes: 18, ...L2, steps: [
    code(`<p>A new image is a wall of numbers, so start with what a person wrote: the text. A <b>string</b> here is a run of
      printable bytes, 0x20 to 0x7e. Menu names and error messages tell you what the thing does.</p>`,
      'Write strings(img): a list of [offset, text] for every printable run of 4 or more.', ['strings'],
      S`function strings(img) {
  const out = []
  let start = -1
  for (let i = 0; i <= img.length; i++) {
    const b = img[i]   // undefined past the end
    const p = b >= 0x20 && b <= 0x7e
    ⟪if (p && start < 0) start = i
    if (!p && start >= 0) {
      if (i - start >= 4) {
        const run = img.slice(start, i)
        const t = String.fromCharCode(...run)
        out.push([start, t])
      }
      start = -1
    }¦// your turn: notice where a run starts and ends⟫
  }
  return out
}
for (const s of strings(load())) print(s)
`, f => {
        for (const img of [D.moth2Image(), Uint8Array.from([65, 66, 67, 0, 87, 88, 89, 90, 1, 81, 81, 81, 81])]) {
          const want = D.stringsRef(img), got = f.strings(img);
          if (!same(got, want)) return `I expected ${want.length} strings, the first ${JSON.stringify(want[0])}; you gave ${got.length}, the first ${JSON.stringify(got[0])}.`;
        }
        return true;
      }, ['The loop goes one past the end on purpose, so the last run closes.']),
    code(`<p>A string is useful when you know who uses it. Code cannot hold an address inside one instruction, so the address sits
      in a literal pool or a table as 4 bytes, low byte first. Searching for those bytes gives the <b>cross-references</b>.
      <code>u32(img, at)</code> reads them. The image starts at <code>BASE</code>.</p>`,
      'Write xrefs(img, address): every offset, in steps of 4, where that number is stored.', ['xrefs'],
      S`function xrefs(img, address) {
  const out = []
  for (let i = 0; i + 4 <= img.length; i += 4) {
    ⟪if (u32(img, i) === address) out.push(i)¦// your turn⟫
  }
  return out
}
// who points at the names? MOTH II's first name:
const img = load()
const name = 0x${h(L.fx0)}
print(xrefs(img, name))
`, f => {
        for (const v of [L.fx0, D.MOTH2.ram, 0xEDB88320, 0x12345678]) {
          const got = f.xrefs(D.moth2Image(), v), want = D.xrefsRef(IMG, v);
          if (!same(got, want)) return `xrefs of 0x${h(v)} should be [${want}], you gave [${got}].`;
        }
        return true;
      }, ['u32 already gives an unsigned number, so compare it directly.']),
    code(`<p>A Cortex-M image starts with the <b>vector table</b>: word 0 is where the stack begins, word 1 is the reset handler,
      then one handler per exception. SysTick, the millisecond timer, is entry 15. The first hardware interrupt is entry 16.
      Handler addresses have their lowest bit set to say "Thumb", so clear it to get the address of the code.</p>`,
      'Write vectors(img) returning { stack, reset, systick, irq0 } as addresses.', ['vectors'],
      S`function vectors(img) {
  const word = n => u32(img, 4 * n)
  const code = n => ⟪word(n) - 1¦word(n)⟫
  return {
    stack: ⟪word(0)¦0⟫,
    reset: code(⟪1¦0⟫),
    systick: code(⟪15¦0⟫),
    irq0: code(⟪16¦0⟫),
  }
}
print(vectors(load()))
`, f => {
        const want = { stack: 0x20002000, reset: L.reset, systick: L.systick, irq0: L.audio_irq }, got = f.vectors(D.moth2Image());
        for (const k in want) if (got[k] !== want[k]) return `${k} should be 0x${h(want[k])}, you gave ${got[k] === undefined ? 'nothing' : '0x' + h(got[k])}.`;
        return true;
      }, ['Entry n sits at byte 4 * n. Entry 0 is a plain number, the others are code.']),
    { say: `<p>Some numbers are <b>landmarks</b>. <code>48000</code> is near the audio setup. A table that rises and falls in a smooth
      curve is a sine. <code>0xEDB88320</code> is the bit-reversed polynomial of the common CRC-32, so whoever loads it is checking
      data. A <b>division helper</b> call (<code>__aeabi_uidiv</code>) appears on chips without a divide instruction, such as
      Cortex-M0.</p>`,
      task: 'Pick the best first move.',
      ...q('You want the code that checks update files. Where do you start?', ['read from the reset handler until you reach it', 'search for CRC constants and follow the cross-references', 'look for the longest function'], 1,
        'A constant leads straight to its one or two users.', { 0: 'It works eventually, through every start-up routine first.', 2: 'Length says little. A CRC loop is often short.' }) },
    code(`<p>A cross-reference lands you in a pool, after the code that uses it. Walk backwards to the nearest
      <code>push {..., lr}</code>. In bytes that is two bytes whose second is <code>0xb5</code>. It is a good guess and can be
      wrong: small functions often push nothing.</p>`,
      'Write funcStart(img, offset): the offset of the nearest push with lr, at or before offset.', ['funcStart'],
      S`function funcStart(img, offset) {
  for (let o = offset & ~1; o >= 0; o -= 2) {
    ⟪if (img[o + 1] === 0xb5) return o¦break⟫
  }
  return -1
}
const img = load()
const at = 0x${h(L.lit_poly - B, 3)}   // the CRC constant
list(img, BASE + funcStart(img, at), 8)
`, f => {
        for (const at of [L.lit_poly - B, L.crc_check - B, L.tempo_store - B, L.main_fx - B]) {
          const want = D.funcStartRef(IMG, at), got = f.funcStart(D.moth2Image(), at);
          if (got !== want) return `From offset 0x${h(at, 3)} I get 0x${h(want, 3)}, you get ${got}.`;
        }
        return true;
      }, ['The loop steps down by 2. Return o as soon as img[o + 1] is 0xb5.']),
  ] },

  { id: 'hook', title: 'hooks and trampolines', minutes: 22, ...L2, steps: [
    code(`<p>To add behaviour, redirect one call. <code>bl</code> calls a function and takes 4 bytes. Its offset is counted from the
      instruction's address plus 4, halved, and scattered over two 16-bit halves. For offset <code>off</code>:
      <code>s</code> is bit 24, <code>i1</code> bit 23, <code>i2</code> bit 22, then <code>j1 = not(i1 xor s)</code>,
      <code>j2</code> the same with i2. The halves are <code>F000 | s&lt;&lt;10 | bits 21..12</code> and
      <code>D000 | j1&lt;&lt;13 | j2&lt;&lt;11 | bits 11..1</code>.</p>`,
      'Finish bl(at, target): the four bytes, each half stored low byte first.', ['bl'],
      S`function bl(at, target) {
  const off = target - (at + 4)
  const bit = n => (off >> n) & 1
  const s = bit(24)
  const j1 = ⟪(bit(23) ^ s) ^ 1¦bit(23)⟫
  const j2 = ⟪(bit(22) ^ s) ^ 1¦bit(22)⟫
  const a = 0xF000 | (s << 10) | ((off >> 12) & 0x3ff)
  const b = 0xD000 | (j1 << 13) | (j2 << 11)
    | ((off >> 1) & 0x7ff)
  return ⟪[a & 255, a >> 8, b & 255, b >> 8]¦[a, b]⟫
}
print(bl(0x08004000, 0x08004100))
`, f => {
        for (const [a, t] of [[B, B + 0x100], [B + 0x200, B + 0x40], [B, B + 0x500000], [B + 8, B]]) {
          const want = D.encBL(a, t), got = arr(f.bl(a, t));
          if (!same(got, want)) return `bl(0x${h(a)}, 0x${h(t)}) should be [${want}], you gave [${got}].`;
        }
        return true;
      }, ['not of one bit is that bit xor 1.']),
    code(`<p>Where is the call? An address works for one version only. A <b>signature</b> is a short run of bytes around the place,
      with holes (<code>null</code>) for the ones that change when code moves. A good one matches exactly once.</p>`,
      'Write findSig(img, sig): every offset where all non-null bytes match.', ['findSig'],
      S`function findSig(img, sig) {
  const hits = []
  for (let i = 0; i + sig.length <= img.length; i++) {
    if (sig.every((b, k) => ⟪b === null || img[i + k] === b¦img[i + k] === b⟫))
      hits.push(i)
  }
  return hits
}
// ldr r0,[r3] / bl ? / ldr r0,[pc,?]
const sig = [0x18, 0x68, null, 0xf0, null, 0xf8, null, 0x48]
print(findSig(load('2.0'), sig), findSig(load('2.1'), sig))
`, f => {
        for (const v of D.MOTH2.versions) {
          const img = D.moth2Image(v), want = D.findSigRef(img, D.SITE_SIG), got = f.findSig(img, D.SITE_SIG);
          if (!same(got, want)) return `In ${v} the signature is at [${want}], you found [${got}].`;
        }
        return true;
      }, ['A null in the signature matches any byte.']),
    code(`<p>Now the <b>trampoline</b>: a few instructions in unused flash (a <b>code cave</b>) that call your code and then jump to
      the function <code>main</code> meant to call. <code>main</code> put an argument in <code>r0</code>, and your new code is free to
      overwrite <code>r0</code>. Run it as written and read the tempo.</p>`,
      'Keep the argument and the return address safe around the call to your code.', ['install'],
      S`function install(img) {
  const site = 0x${h(L.main - B + 12, 3)}      // main's bl set_tempo
  const real = 0x${h(L.set_tempo)}  // set_tempo
  const cave = findFree(img, 64)
  const C = BASE + cave
  const asm = [
    ⟪'push {r0, r1, r2, r3, r4, lr}',¦⟫
    'bl ' + (C + 16),
    ⟪'pop {r0, r1, r2, r3, r4, lr}',¦⟫
    'b.w ' + real,
  ].join('\n')
  img.set(assemble(asm, C).bytes, cave)
  img.set(blink(), cave + 16)
  img.set(encBL(BASE + site, C), site)
  return img
}
show(install(load()))
`, f => hookCheck(IMG, f.install(D.moth2Image()), IMG),
      ['bl to your code also overwrites lr, so set_tempo would return to the wrong place.', 'push {r0, r1, r2, r3, r4, lr} before, the same list popped after. Six registers keep sp on a multiple of 8.']),
    code(`<p>Version 2.1 arrives and everything has moved. A patch written with fixed addresses now lands in the middle of
      something. Find the site by its signature, read where the old <code>bl</code> went with <code>decBL</code>, and it carries over.</p>`,
      'Make install work on both versions, and throw unless the signature is found exactly once.', ['install'],
      S`const SIG = [0x18, 0x68, null, 0xf0, null, 0xf8, null, 0x48]

function install(img) {
  const hits = []
  for (let i = 0; i + 8 <= img.length; i++)
    if (SIG.every((b, k) => b === null || img[i + k] === b))
      hits.push(i)
  ⟪if (hits.length !== 1) throw new Error('site not found')
  const site = hits[0] + 2
  const half = o => img[o] | (img[o + 1] << 8)
  const h1 = half(site), h2 = half(site + 2)
  const real = decBL(BASE + site, h1, h2)¦const site = 0x${h(L.main - B + 12, 3)}
  const real = 0x${h(L.set_tempo)}⟫
  const cave = findFree(img, 64)
  const C = BASE + cave
  const asm = [
    'push {r0, r1, r2, r3, r4, lr}', 'bl ' + (C + 16),
    'pop {r0, r1, r2, r3, r4, lr}', 'b.w ' + real,
  ].join('\n')
  img.set(assemble(asm, C).bytes, cave)
  img.set(blink(), cave + 16)
  img.set(encBL(BASE + site, C), site)
  return img
}
show(install(load('2.1')))
`, f => {
        for (const v of D.MOTH2.versions) {
          const r = hookCheck(D.moth2Image(v), f.install(D.moth2Image(v)), D.moth2Image(v));
          if (r !== true) return `On ${v}: ${r}`;
        }
        try { f.install(new Uint8Array(D.MOTH2.size).fill(0xFF)); } catch (e) { return true; }
        return 'Given an image without the signature, it patched something anyway. It should throw.';
      }, ['hits[0] + 2 is the bl itself: the signature starts at the ldr before it.']),
    { say: `<p>A hook changes one call and leaves the rest of the maker's code alone. It also has limits you should know before you
      pick it.</p>`,
      task: 'Where does this technique fail you?',
      ...q('Which job is a poor fit for this hook?', ['lighting an LED when the tempo is set', 'slow new work inside the audio interrupt', 'logging which menu page opened'], 1,
        'The trampoline adds time where there is a hard deadline. It shows up as clicks, and only under load.', { 0: 'That is what you just did: rare, quick, no deadline.', 2: 'Menu changes are rare and nobody hears a few microseconds there.' }) },
  ] },

  { id: 'faults', title: 'faults and first flashes', minutes: 22, ...L2, steps: [
    code(`<p>When a Cortex-M does something impossible it takes a <b>HardFault</b>. On the way it pushes eight words on the stack,
      among them the <code>pc</code> of the instruction that failed. <code>CFSR</code> says what kind, and <code>BFAR</code>, when
      valid, says which address. Run this broken build, list the code at the reported <code>pc</code>, and follow the register
      back to its literal.</p>`,
      'Make `fixed` a copy of the bad image with the one wrong word put right.', ['fixed'],
      S`const fixed = load('bad')
const r = run(fixed)
print('pc', hx(r.fault.frame.pc), 'BFAR', hx(r.fault.bfar))
list(fixed, r.fault.frame.pc - 6, 5)

// RAM starts at 0x20000000. words are low byte first
⟪fixed.set([0, 0, 0, 0x20], 0x${h(L.lit_ram_t - B, 3)})¦// fixed.set([b0, b1, b2, b3], offset)⟫
show(fixed)
`, f => {
        const out = f.fixed, bad = D.brokenImage('bad'), at = L.lit_ram_t - B;
        if (!D.runMoth2(out).ok) return 'It still faults. The listing shows which literal the failing str takes its address from.';
        const d = Array.from(out).findIndex((b, i) => b !== bad[i] && (i < at || i >= at + 4));
        if (d >= 0) return `It boots, but you also changed offset 0x${h(d, 3)}. Change only the wrong word.`;
        return D.runMoth2(out).tempo === 120 ? true : 'It boots but the tempo is stored in the wrong place.';
      }, ['The ldr just above the str names the literal address. Subtract 0x08004000 for the offset.']),
    code(`<p>Some bugs hide in the emulator. Real RAM holds junk at power on, and a debugger session often leaves it tidy. Run
      each image twice, clean and with <code>{ poison: true }</code>. A difference means something is read before it is set.</p>
      <p>Put that with the cheap static checks. This is a <b>preflight</b>, run before any flash.</p>`,
      'Finish preflight(img): an empty list when fine, else the names of what is wrong.', ['preflight'],
      S`function preflight(img) {
  const n = img.length
  if (n % 4 || n > 0xC000) return ['length']
  const bad = []
  const sp = u32(img, 0), reset = u32(img, 4)
  // RAM is 0x20000000 to 0x20002000
  if (⟪sp <= 0x20000000 || sp > 0x20002000 || sp % 8¦false⟫)
    bad.push('stack')
  const end = BASE + img.length
  if (⟪reset % 2 === 0 || reset < BASE || reset >= end¦false⟫)
    bad.push('reset')
  if (bad.length) return bad
  const clean = run(img)
  if (!clean.ok) return ['boot']
  const dirty = run(img, { poison: true })
  ⟪const same = dirty.screen === clean.screen
  if (!dirty.ok || !same) return ['ram']¦// your turn: the dirty run⟫
  return []
}
for (const v of ['2.0', 'bad', 'dirty'])
  print(v, preflight(load(v)))
`, f => {
        const noSp = D.moth2Image(); noSp.set(D.le32(0x10000000), 0);
        const noReset = D.moth2Image(); noReset.set(D.le32(L.reset), 4);
        for (const [name, img] of [['stock 2.0', D.moth2Image()], ['a stack outside RAM', noSp], ['a reset vector without the Thumb bit', noReset],
          ['the bad build', D.brokenImage('bad')], ['the dirty build', D.brokenImage('dirty')], ['a 6-byte file', new Uint8Array(6)]]) {
          const want = D.preflightRef(img), got = f.preflight(img);
          if (!same(got, want)) return `For ${name} I expected [${want}], you gave [${got}].`;
        }
        return true;
      }, ['A reset address is odd (Thumb) and inside the image.']),
    code(`<p>A good bootloader keeps two copies, slot A and slot B. You flash the one not running. A new image is on trial until it
      reports that it started well (<b>confirmed</b>). After 3 failed tries the bootloader goes back to the other.</p>
      <p>A slot is <code>{ valid, version, confirmed, tries }</code>. It is usable when valid and either confirmed or tried fewer
      than 3 times. Take the usable one with the higher version, A on a tie.</p>`,
      "Write pickSlot(a, b): 'A', 'B', or 'recovery'.", ['pickSlot'],
      S`function pickSlot(a, b) {
  const ok = s => ⟪s.valid && (s.confirmed || s.tries < 3)¦s.valid⟫
  ⟪const newer = b.version > a.version ? 'B' : 'A'
  if (ok(a) && ok(b)) return newer
  if (ok(a)) return 'A'
  if (ok(b)) return 'B'
  return 'recovery'¦return b.version > a.version ? 'B' : 'A'⟫
}
`, f => {
        const s = (valid, version, confirmed, tries) => ({ valid, version, confirmed, tries });
        for (const a of [s(true, 1, true, 0), s(false, 3, true, 0), s(true, 3, false, 3)])
          for (const b of [s(true, 2, false, 0), s(true, 2, false, 3), s(true, 1, true, 0), s(false, 9, false, 0)]) {
            const want = D.pickSlotRef(a, b), got = f.pickSlot(a, b);
            if (got !== want) return `For A ${JSON.stringify(a)} and B ${JSON.stringify(b)} I expected ${want}, you gave ${got}.`;
          }
        return true;
      }, ['Decide what is usable first, then compare versions.']),
    { say: `<p>Before the first flash of anything, know your way back. <b>DFU</b> is a loader that accepts firmware over USB; many
      chips have one in ROM. <b>SWD</b> (or JTAG) is a debug probe on a few pins that can halt the chip and rewrite flash. Read
      protection can close that door, and on some chips lifting it erases everything.</p>`,
      task: 'Choose what protects you.',
      ...q('Your patch hangs right after boot, before USB starts. What still gets you back?', ['an update file sent through the running firmware', 'a ROM loader or a debug probe that does not depend on your code', 'turning it off and on again'], 1,
        'The way back must not run through the code that broke. Test it before you need it.', { 0: 'The running firmware is the thing that hangs.', 2: 'It boots into the same hang.' }) },
  ] },

  { id: 'alive', title: 'keeping a fork alive', minutes: 24, ...L2, steps: [
    code(`<p>An update file is the image plus a header, and the loader refuses it when the checksum is wrong. A CRC has a few
      settings: width, polynomial, starting value. When you don't know them, try the known ones against a file that was accepted.
      <code>CRC16</code> lists four with their names. <code>crc(bytes, c)</code> computes one.</p>`,
      'Write whichCrc(data, stored): the name of the one that gives the stored value.', ['whichCrc'],
      S`function whichCrc(data, stored) {
  ⟪const c = CRC16.find(c => crc(data, c) === stored)
  return c && c.name¦return CRC16[0].name⟫
}
`, f => {
        const data = Array.from(IMG.slice(0, 200));
        for (const c of D.CRC16) {
          const got = f.whichCrc(data, D.crc(data, c));
          if (got !== c.name) return `For a file checked with ${c.name} you answered ${got}.`;
        }
        return true;
      }, ['Each entry of CRC16 can be passed straight to crc.']),
    code(`<p>MOTH II's file, all numbers high byte first: <code>MUPD</code>, then at 4 the header size <code>0x0018</code>, at 6 the
      major and at 7 the minor version, at 8 the load address <code>0x08004000</code> (4 bytes), at 0x0c the image length
      (4 bytes), at 0x10 the CCITT-FALSE CRC of the image (2 bytes), and the image from 0x18.</p>`,
      'Write pack(img, major, minor) so the loader accepts it.', ['pack'],
      S`function pack(img, major, minor) {
  const f = new Uint8Array(0x18 + img.length)
  const be = (at, v, n) => {
    for (let i = 0; i < n; i++)
      f[at + i] = (v >>> (8 * (n - 1 - i))) & 255
  }
  f.set([0x4d, 0x55, 0x50, 0x44], 0)   // MUPD
  ⟪be(4, 0x18, 2)
  be(6, major, 1)
  be(7, minor, 1)
  be(8, BASE, 4)
  be(0x0c, img.length, 4)
  be(0x10, crc(img, CRC16[1]), 2)¦// header size, versions, address, length, CRC⟫
  f.set(img, 0x18)
  return f
}
`, f => {
        const v = D.checkUpdate(f.pack(D.moth2Image(), 2, 3));
        if (!v.ok) return 'The loader says ' + v.screen;
        return v.version === '2.3' ? true : `It is accepted as version ${v.version}, not 2.3.`;
      }, ['CRC16[1] is CCITT-FALSE.']),
    code(`<p>Against a source fork, your changes are <b>patches</b>. One <b>hunk</b> lists lines kept (space first), removed
      (<code>-</code>) and added (<code>+</code>), starting at a line number. When upstream has changed one of the lines the hunk
      expects, applying it must stop. That stop is a <b>conflict</b>, and you settle it by hand with <code>git rebase</code>.</p>`,
      "Write applyHunk(lines, { start, lines }) returning new lines, throwing when an old line doesn't match.", ['applyHunk'],
      S`function applyHunk(lines, hunk) {
  let at = hunk.start - 1
  const out = lines.slice(0, at)
  for (const l of hunk.lines) {
    const tag = l[0], text = l.slice(1)
    if (tag === '+') { out.push(text); continue }
    ⟪if (lines[at] !== text)
      throw new Error('conflict at line ' + (at + 1))¦// your turn: refuse a line that changed⟫
    if (tag === ' ') out.push(text)
    at++
  }
  return out.concat(lines.slice(at))
}
`, f => {
        const hunk = { start: 2, lines: [' b', '-c', '+C', '+C2', ' d'] }, old = ['a', 'b', 'c', 'd', 'e'];
        const got = f.applyHunk(old.slice(), hunk), want = D.applyHunkRef(old, hunk);
        if (!same(got, want)) return `Expected [${want}], got [${got}].`;
        try { f.applyHunk(['a', 'b', 'changed', 'd'], hunk); } catch (e) { return true; }
        return 'Upstream changed line 3 and your function patched it without a word.';
      }, ['Compare lines[at] with the text for both kept and removed lines.']),
    code(`<p>The <b>linker map</b> says where every piece landed, and it is how you learn what an upstream release costs you. Each
      entry is section, address, size in hex, object file. When the section name is long, the linker puts the rest on the next
      line. The excerpt below is made up in that shape.</p>`,
      'Write flashByFile(map): bytes of .text and .rodata per object file.', ['flashByFile'],
      S`const map = [
  ' .text.main     0x08004000      0x94 main.o',
  ' .text.process_granular_block',
  '                0x08004094     0x2b0 dsp.o',
  ' .rodata.sine   0x08004344      0x80 dsp.o',
  ' .bss.buffer    0x20000000    0x4000 dsp.o',
].join('\n')

function flashByFile(map) {
  const out = {}
  const re =
    ⟪/^ \.(?:text|rodata)\S*\s+0x\w+\s+0x(\w+)\s+(\S+)/gm¦/^ \.text\S* +0x\w+ +0x(\w+) +(\S+)/gm⟫
  for (const m of map.matchAll(re))
    out[m[2]] = (out[m[2]] || 0) + parseInt(m[1], 16)
  return out
}
print(flashByFile(map))
`, f => {
        const map = [' .text.a  0x08000000  0x10 a.o', ' .text.a_very_long_function_name', '                0x08000010  0x100 b.o',
          ' .rodata.t  0x08000110  0x8 a.o', ' .bss.x  0x20000000  0x999 a.o'].join('\n');
        const got = f.flashByFile(map);
        return got['a.o'] === 24 && got['b.o'] === 256 && Object.keys(got).length === 2 ? true
          : `For my map a.o is 24 bytes and b.o 256. You gave ${JSON.stringify(got)}. Watch the wrapped line, and .bss takes no flash.`;
      }, ['\\s also matches a line break, a plain space does not.', 'Include rodata: constants live in flash too.']),
    code(`<p>The whole job. A release takes a stock image of either version and gives back an update file with your hook in it.
      The stock bytes you were given stay untouched, so people can always go back. <code>hook(img)</code> is the installer you
      built, changing the image in place; it throws when it can't find its site. Run your <code>preflight</code> idea on the
      result.</p>
      <p>Publish the patch, never the maker's image. Name the upstream work and keep its licence. If you ship binaries built
      from GPL-3 code, offer the matching source. MIT asks you to keep the copyright and licence notice.</p>`,
      'Write release(stock, minor): a new update file, version 2.minor, after checking the patched image runs clean and dirty.', ['release'],
      S`function release(stock, minor) {
  const img = ⟪stock.slice()¦stock⟫
  hook(img)
  ⟪if (!run(img).ok || !run(img, { poison: true }).ok)
    throw new Error('preflight failed')¦// your turn: refuse an image that does not boot⟫
  const f = new Uint8Array(0x18 + img.length)
  const crcv = crc(img, CRC16[1])
  f.set([0x4d, 0x55, 0x50, 0x44, 0, 0x18, 2, minor], 0)
  const n = img.length
  f.set([8, 0, 0x40, 0, 0, 0, n >> 8, n & 255,
    crcv >> 8, crcv & 255], 8)
  f.set(img, 0x18)
  return f
}
`, f => {
        for (const v of D.MOTH2.versions) {
          const stock = D.moth2Image(v), file = f.release(stock, 7), u = D.checkUpdate(file);
          if (!same(arr(stock), arr(D.moth2Image(v)))) return 'You changed the stock image you were handed.';
          if (!u.ok) return 'The loader says ' + u.screen;
          if (u.version !== '2.7') return `Version ${u.version}, not 2.7.`;
          const r = hookCheck(stock, u.image, stock); if (r !== true) return r;
        }
        // an image that hooks cleanly but faults at boot must be refused
        try { f.release(D.brokenImage('bad'), 1); } catch (e) { return true; }
        return 'I gave it a build that hard faults, and it packed it anyway.';
      }, ['stock.slice() makes a copy.', 'run(img).ok, and again with { poison: true }.']),
  ] },
];

export const puzzles = [
  { id: 'fork-where', title: 'where does it call?', bench: 'moth2', lang: 'js',
    ...code('<p>Four bytes of a <code>bl</code> and the address they sit at. Which address do they call? Decode them yourself.</p>',
      'Write target(at, bytes).', ['target'],
      S`function target(at, b) {
  const x = b[0] | (b[1] << 8), y = b[2] | (b[3] << 8)
  ⟪const s = (x >> 10) & 1
  const i1 = ((y >> 13) ^ s ^ 1) & 1
  const i2 = ((y >> 11) ^ s ^ 1) & 1
  let off = (i1 << 23) | (i2 << 22)
    | ((x & 0x3ff) << 12) | ((y & 0x7ff) << 1)
  if (s) off -= 1 << 24
  return at + 4 + off¦return at⟫
}
`, f => {
        for (const [a, t] of [[B, B + 0x200], [B + 0x300, B + 0x20], [B, B + 0x700000], [B + 0x800000, B]]) {
          const got = f.target(a, D.encBL(a, t));
          if (got !== t) return `A call from 0x${h(a)} to 0x${h(t)}: you say ${got}.`;
        }
        return true;
      }, ['It is bl backwards. When s is 1 the offset is negative.']) },
  { id: 'fork-crc16', title: 'the checksum by hand', bench: 'moth2', lang: 'js',
    ...code('<p>Write CCITT-FALSE without the helper: 16 bits, polynomial 0x1021, start 0xFFFF, high bit first, nothing flipped at the end. The text 123456789 gives 0x29B1.</p>',
      'Write crc16(bytes).', ['crc16'],
      S`function crc16(bytes) {
  let c = 0xffff
  for (const b of bytes) {
    ⟪c ^= b << 8
    for (let i = 0; i < 8; i++)
      c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff¦// your turn⟫
  }
  return c
}
print(hx(crc16([49, 50, 51, 52, 53, 54, 55, 56, 57]), 4))
`, f => {
        for (const d of [D.NINE, [], Array.from(IMG.slice(0, 99))]) if (f.crc16(d) !== D.crc16(d)) return `For ${d.length} bytes it should give ${h(D.crc16(d), 4)}.`;
        return true;
      }, ['Put the byte into the top half, then 8 shifts, xor with the polynomial when a 1 falls out.']) },
];
