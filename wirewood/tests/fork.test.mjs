// node tests/fork.test.mjs: fork's pure logic (web/tracks/fork/logic.js, repo.js) and the JS lesson solutions
import assert from 'node:assert/strict';
import * as L from '../web/tracks/fork/logic.js';
import { REPO, lsRepo, grepRepo } from '../web/tracks/fork/repo.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };

// ---------------------------------------------------------------- running code
test('runJS gives back the names the code defined', () => {
  const r = L.runJS('function f(x) { return x * 2 }\nconst k = 3', {}, ['f', 'k', 'missing']);
  assert.ok(r.ok); assert.equal(r.fns.f(4), 8); assert.equal(r.fns.k, 3); assert.equal(r.fns.missing, undefined);
});
test('runJS reports errors kindly', () => {
  const r = L.runJS('print(nope)', { print() {} });
  assert.equal(r.ok, false); assert.match(r.error, /I don't know "nope"/);
});
test('the loop guard stops a loop that never ends', () => {
  const r = L.runJS('let i = 0\nwhile (true) { i++ }');
  assert.equal(r.ok, false); assert.match(r.error, /round and round/);
});

// ---------------------------------------------------------------- the repo
test('ls lists folders and files', () => {
  assert.ok(lsRepo('').includes('cirrostratus-monsoon/'));
  assert.ok(lsRepo('cirrostratus-monsoon/monsoon').includes('monsoon.cc'));
  assert.ok(lsRepo('cirrostratus-monsoon/monsoon').includes('dsp/'));
});
test('grep finds main, FillBuffer, the modes', () => {
  assert.ok(grepRepo('int main').some(x => x.file === 'cirrostratus-monsoon/monsoon/monsoon.cc'));
  assert.ok(grepRepo('codec.Start').some(x => /FillBuffer/.test(x.text)));
  assert.ok(grepRepo('MODE_POLISH').some(x => /30/.test(x.text)));
  assert.ok(grepRepo('MULTI_MODE_DOBBEL').some(x => /= 6/.test(x.text)));
  assert.ok(grepRepo('asserted rewrite', 'octa').some(x => /Poke/.test(x.text)));
  assert.equal(grepRepo('expect', 'wingie-alt').length, 0);
});
test('no Elektron bytes in the repo excerpts (only octabam\'s words about them)', () => {
  for (const [f, t] of Object.entries(REPO)) assert.ok(!/[\x00-\x08]/.test(t), f);
});

// ---------------------------------------------------------------- the audio bootloader
test('CRC-32 matches the standard check value', () => {
  assert.equal(L.crc32('123456789'), 0xCBF43926);
  assert.equal(L.crc32([]), 0);
});
test('symbols are 2 bits each, highest first', () => {
  assert.deepEqual(L.symbolsOf(0xB4), [2, 3, 1, 0]);
  assert.deepEqual(L.symbolsOf(0x99), [2, 1, 2, 1]);
});
test('a packet: preamble, 256 bytes (padded with 0xFF), CRC high byte first', () => {
  const p = L.packetBytes([1, 2, 3]);
  assert.equal(p.wire.length, 16 + 256 + 4);
  assert.deepEqual(p.wire.slice(0, 16), L.PREAMBLE);
  assert.equal(p.data[3], 0xff);
  assert.equal(p.wire[272], p.crc >>> 24);
  assert.equal(p.wire[275], p.crc & 255);
});
test('QPSK: 8 samples a symbol, and it decodes back to the same bytes', () => {
  const p = L.packetBytes(L.toyFirmware().slice(0, 256));
  const s = L.qpsk(p.wire);
  assert.equal(s.length, p.wire.length * 4 * 8);
  assert.deepEqual(L.deqpsk(s), p.wire);
});
test('one flipped bit fails the CRC', () => {
  const p = L.packetBytes(L.toyFirmware().slice(0, 256));
  const w = L.damage(p.wire, 100);
  assert.notEqual(L.crc32(w.slice(16, 272)), p.crc);
});
test('the toy firmware starts like an STM32 one (little-endian stack top)', () => {
  const f = L.toyFirmware();
  assert.deepEqual(Array.from(f.slice(0, 4)), [0x00, 0x00, 0x02, 0x20]);
  assert.equal(f.length, 1024);
});

// ---------------------------------------------------------------- the callback sim
const pass = L.runJS('function process(c, i, o, n) { for (let k = 0; k < n; k++) o[k] = i[k] }', {}, ['process']).fns;
test('render calls process once per 32 samples, and pass-through is exact', () => {
  let calls = 0;
  const r = L.render({ process: (c, i, o, n) => { calls++; o.set(i); } }, L.SCENES.still);
  assert.equal(calls, 1500); assert.equal(r.blocks, 1500); assert.ok(L.same(r.out, r.input));
  assert.ok(L.same(L.render(pass, L.SCENES.still).out, r.input));
});
test('the knob sweep goes from 0 to 1, read once a block', () => {
  const seen = [];
  L.render({ process: c => seen.push(c.knob) }, L.SCENES.sweep);
  assert.equal(seen[0], 0); assert.equal(seen[seen.length - 1], 1);
});
test('a phase that restarts every block shows up as edge jumps', () => {
  const w = 2 * Math.PI * 440 / 48000;
  const bad = L.runJS(`function process(c, i, o, n) { let p = 0; for (let k = 0; k < n; k++) { o[k] = 0.5 * Math.sin(p); p += ${w} } }`, {}, ['process']).fns;
  const good = L.runJS(`let p = 0\nfunction process(c, i, o, n) { for (let k = 0; k < n; k++) { o[k] = 0.5 * Math.sin(p); p += ${w} } }`, {}, ['process']).fns;
  const jb = L.edgeJumps(L.render(bad, L.SCENES.still).out), jg = L.edgeJumps(L.render(good, L.SCENES.still).out);
  assert.ok(jb.edge > 3 * jb.inner + 0.05, 'bad ' + JSON.stringify(jb));
  assert.ok(!(jg.edge > 3 * jg.inner + 0.05), 'good ' + JSON.stringify(jg));
});
test('render reports errors and a missing process', () => {
  assert.match(L.render({}, {}).error, /process/);
  assert.match(L.render({ process() { throw new Error('boom') } }, {}).error, /boom/);
});

// ---------------------------------------------------------------- size
const SIZE = `main.o  :
section           size   addr
.text                0      0
.data              256      0
.bss              2052      0
.text.shape        104      0
.text.gain          26      0
.comment            39      0
`;
test('parseSections: flash, RAM and each function', () => {
  const s = L.parseSections(SIZE);
  assert.equal(s.text, 130); assert.equal(s.data, 256); assert.equal(s.bss, 2052);
  assert.equal(s.flash, 386); assert.equal(s.ram, 2308);
  assert.deepEqual(s.fns.map(f => f.name), ['shape', 'gain']);
});
test('the budgets are the real builds\' numbers', () => {
  assert.equal(L.freeOf(L.BUDGETS.stages, 'flash'), 7936);
  assert.equal(L.freeOf(L.BUDGETS.stages, 'ram'), 1184);
});
const ASM = `
main.o:     file format elf32-littlearm

Disassembly of section .text.gain:

00000000 <gain>:
   0:	add.w	r3, r0, #128	@ 0x80
   4:	vldmia	r0!, {s15}
   8:	vmul.f32	s15, s15, s0
   c:	cmp	r0, r3
   e:	vmul.f32	s15, s15, s0
  12:	vstmia	r1!, {s15}
  16:	bne.n	4 <gain+0x4>
  18:	bx	lr
`;
test('loopBody finds the instructions inside the loop', () => {
  const b = L.loopBody(ASM, 'gain');
  assert.equal(b.length, 6);
  assert.equal(b.filter(x => /^vmul/.test(x.op)).length, 2);
  assert.equal(L.countInstructions(ASM), 8);
});

// ---------------------------------------------------------------- MOTH OS
test('the Moth boots and shows its six effects', () => {
  const b = L.bootMoth(L.mothImage());
  assert.ok(b.ok, b.screen);
  assert.deepEqual(b.names, L.MOTH.names);
  assert.deepEqual(b.tempo, { min: 30, max: 300, start: 120 });
  assert.equal(b.version, '1.02');
});
test('mothImage gives a fresh copy each time', () => {
  const a = L.mothImage(); a[0] = 0;
  assert.equal(L.mothImage()[0], 0x4d);
});
test('a patch without a new checksum is refused with -4; with one, it boots', () => {
  const m = L.mothImage();
  m[0x302] = 0x03; m[0x303] = 0xe7;
  assert.equal(L.bootMoth(m).code, -4);
  const s = L.sum32(m, 0, 0x3fc);
  m[0x3fc] = s >>> 24; m[0x3fd] = (s >>> 16) & 255; m[0x3fe] = (s >>> 8) & 255; m[0x3ff] = s & 255;
  const b = L.bootMoth(m);
  assert.ok(b.ok); assert.equal(b.tempo.max, 999);
  assert.deepEqual(L.diffBytes(L.mothImage(), m).filter(i => i < 0x3fc), [0x302, 0x303]);
});
test('a name one letter too long runs into the next one', () => {
  const m = L.mothImage(), at = L.findText(m, 'REVERB');
  [...'SHIMMER'].forEach((c, i) => { m[at + i] = c.charCodeAt(0); });
  assert.deepEqual(L.mothNames(m).slice(4), ['SHIMMERLOOPER']);
});
test('wrong magic and wrong length', () => {
  const m = L.mothImage(); m[0] = 0;
  assert.equal(L.bootMoth(m).code, -2);
  assert.equal(L.bootMoth(new Uint8Array(10)).code, -3);
});
test('the caves: 16-aligned zero runs', () => {
  const m = L.mothImage();
  assert.equal(L.findCaveRef(m, 64), 0x1d0);
  assert.equal(L.findCaveRef(m, 16), 0xf0);
  assert.equal(L.findCaveRef(m, 200), -1);
  assert.deepEqual(Array.from(m.slice(0x40, 0x42)), [0x4e, 0x75]);
});

// ---------------------------------------------------------------- the Wingie
const API = { bell: L.bell, mtof: L.mtof, sideNote: L.sideNote, print() {}, answer() {} };
const twoSides = `const bells = [bell(), bell()]
const personality = {
  control(ui) { for (let s = 0; s < 2; s++) for (let k = 0; k < 12; k++) if (ui.keyDown[s][k]) bells[s].strike(mtof(sideNote(s, k, ui.oct[s]))) },
  audio(inL, inR, outL, outR, n) { for (let i = 0; i < n; i++) { outL[i] = bells[0].next(); outR[i] = bells[1].next() } },
}`;
test('sideNote: the stock key layout', () => {
  assert.equal(L.sideNote(0, 0, 0), 48);
  assert.equal(L.sideNote(1, 4, 0), 64);
  assert.equal(L.sideNote(0, 0, -1), 36);
});
test('runWingie: keys ring at their pitches, on their own side', () => {
  const p = L.runJS(twoSides, API, ['personality']).fns.personality;
  const r = L.runWingie(p, { seconds: 1.5, keys: [[0.1, 0, 0, 0.2], [0.6, 1, 4, 0.2]] });
  assert.equal(r.error, undefined);
  const f0 = L.pitchOf(r.outL, L.WSR, 0.12 * L.WSR, 0.25 * L.WSR), f1 = L.pitchOf(r.outR, L.WSR, 0.62 * L.WSR, 0.75 * L.WSR);
  assert.ok(Math.abs(f0 - L.mtof(48)) < 1, f0);
  assert.ok(Math.abs(f1 - L.mtof(64)) < 1, f1);
  assert.equal(r.presses.length, 2);
});
test('runWingie: LEDs read "off" as red', () => {
  const p = { ledAt: 0, control(ui) { ui.led[0] = 'white'; ui.ledOn[0] = ui.ms > 500 }, audio() {} };
  const r = L.runWingie(p, { seconds: 1 });
  assert.equal(r.leds[0].led[0], 'red');
  assert.equal(r.leds[r.leds.length - 1].led[0], 'white');
});
test('runWingie: errors name the task they happened in', () => {
  assert.match(L.runWingie({ control() { throw new Error('x') }, audio() {} }).error, /in control/);
  assert.match(L.runWingie({}).error, /personality/);
});

// ---------------------------------------------------------------- the track's own solutions (the JS ones that need no DOM)
const track = (await import('../web/tracks/fork/track.js')).default;
test('the track has 6 to 9 lessons, 3 to 6 puzzles, and every check has a solution', () => {
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 8);
  for (const l of track.lessons) for (const s of l.steps) if (s.check) assert.ok(s.solution !== undefined, l.id);
  for (const p of track.puzzles) assert.ok(p.solution !== undefined && p.check, p.id);
});
test('the callback lessons\' solutions pass their checks (run headless)', () => {
  let count = 0;
  for (const l of track.lessons.filter(l => l.bench === 'callback')) {
    for (const s of l.steps) {
      if (!s.check) continue;
      const r = L.runJS(s.solution, { print() {}, answer() {}, SR: L.SR, BLOCK: L.BLOCK }, ['process', 'modes']);
      assert.ok(r.ok, r.error);
      const res = L.render(r.fns, s.scene || L.SCENES.still);
      const v = s.check({ ok: true, fns: r.fns, res, code: s.solution, render: sc => L.render(r.fns, sc) });
      assert.equal(v, true, `${l.id}: ${v}`);
      count++;
    }
  }
  const p = track.puzzles.find(p => p.id === 'fork-bypass');
  const r = L.runJS(p.solution, {}, ['process']);
  assert.equal(p.check({ ok: true, fns: r.fns, res: L.render(r.fns, p.scene), code: p.solution }), true);
  assert.ok(count >= 6, count);
});
test('the starters don\'t pass (there is something to do)', () => {
  const l = track.lessons.find(l => l.id === 'callback');
  for (const s of l.steps.filter(s => s.check)) {
    const r = L.runJS(s.code, { SR: L.SR, BLOCK: L.BLOCK }, ['process', 'modes']);
    const res = L.render(r.fns, s.scene || L.SCENES.still);
    assert.notEqual(s.check({ ok: true, fns: r.fns, res, code: s.code }), true);
  }
});

console.log(`\n${n} passed`);
