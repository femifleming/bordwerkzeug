// node tests/chip.test.mjs: wren's assembler and machine, the sound analysers, nib.fs through gforth,
// and every lesson solution through its own check (headless: runWren is what the bench runs).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { assemble, run, Wren, disasm, period, shape, notes, OPS, sizeOf } from '../web/tracks/chip/wren.js';
import { runWren, nibDriver, parseNib } from '../web/tracks/chip/bench.js';
import track from '../web/tracks/chip/track.js';

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const bytes = src => { const a = assemble(src); assert.ok(a.ok, a.error + ' line ' + a.line); return Array.from(a.bytes.slice(0, a.size)); };

// ------------------------------------------------------------------ the assembler
ok(bytes('LOAD A, 5').join() === '1,0,5', 'LOAD r, n');
ok(bytes('LOAD B, A').join() === '2,16', 'LOAD r, s packs both registers in one byte');
ok(bytes('x: LOAD C, [x]').join() === '3,2,0', 'LOAD r, [label]');
ok(bytes('LOAD A, [D]\nSTORE B, [C]').join() === '4,3,6,18', 'indirect loads and stores');
ok(bytes('OUT DAC, A\nOUT LEDS, $ff\nOUT PRINT, %101').join() === '32,0,0,33,1,255,33,2,5', 'OUT with registers and numbers, hex and binary');
ok(bytes('loop: JMP loop\nJZ end\nend: BRK').join() === '23,0,24,4,0', 'labels before and after');
ok(bytes("speed = 20\nLOAD A, speed+1\nDATA 1, 'a', -1\nDATA \"hi\"").join() === '1,0,21,1,97,255,104,105', 'constants, sums, chars, negatives, strings');
ok(bytes('ORG $10\nDATA 7').length === 17, 'ORG');
ok(bytes('load a, 1 ; lower case is fine').join() === '1,0,1', 'case-insensitive mnemonics and registers');
for (const [src, line, re] of [['LOAD A, 1\nFLY A', 2, /doesn't know "FLY"/], ['JMP nowhere', 1, /don't know "nowhere"/], ['LOAD A, 300', 1, /doesn't fit in a byte/],
  ['ADD 5, A', 1, /doesn't take that/], ['a: BRK', 1, /register/], ['x: BRK\nx: BRK', 2, /two labels/], ['LOAD A, $zz', 1, /hex digits/], ['ORG 250\nDATA 1,2,3,4,5,6,7', 2, /doesn't fit/]]) {
  const r = assemble(src);
  ok(!r.ok && r.line === line && re.test(r.error), `error for ${JSON.stringify(src)}: ${r.error} (line ${r.line})`);
}
// every opcode has a disassembly that assembles back to itself
for (const [b, name, kinds] of OPS) {
  const mem = new Uint8Array(256); mem[0] = b; mem[1] = kinds === 'r,r' || kinds === 'r,i' ? 0x12 : kinds.startsWith('p') ? 1 : 2; mem[2] = kinds.endsWith('r') && kinds.startsWith('p') ? 3 : 9;
  const d = disasm(mem, 0);
  const back = assemble(d.text.replace(/\$(\w+)/g, '$$$1'));
  ok(back.ok && Array.from(back.bytes.slice(0, sizeOf(b))).join() === Array.from(mem.slice(0, sizeOf(b))).join(), `round trip ${name} ${kinds}: ${d.text} ${back.error || ''}`);
}

// ------------------------------------------------------------------ the machine
{
  let r = run(assemble('LOAD A, 250\nADD A, 10\nOUT PRINT, A\nBRK').bytes);
  ok(r.prints[0] === 4 && r.flags.c === 1 && r.flags.z === 0 && r.halted, 'carry');
  r = run(assemble('LOAD A, 5\nCMP A, 5\nBRK').bytes); ok(r.flags.z === 1 && r.flags.c === 0, 'CMP equal');
  r = run(assemble('LOAD A, 3\nCMP A, 7\nBRK').bytes); ok(r.flags.c === 1, 'CMP smaller borrows');
  r = run(assemble('LOAD A, 1\nLOAD B, 2\nPUSH A\nPUSH B\nPOP A\nPOP B\nBRK').bytes);
  ok(r.regs.a === 2 && r.regs.b === 1 && r.sp === 0 && r.mem[0xff] === 1 && r.mem[0xfe] === 2, 'stack grows down from ff');
  r = run(assemble('CALL f\nOUT PRINT, A\nBRK\nf: LOAD A, 9\nRET').bytes); ok(r.prints[0] === 9, 'CALL/RET');
  r = run(assemble('LOAD A, $80\nSHL A\nBRK').bytes); ok(r.regs.a === 0 && r.flags.c === 1 && r.flags.z === 1, 'SHL carries');
  r = run(assemble('JMP data\ndata: DATA 99').bytes); ok(r.halted && /isn't an instruction/.test(r.error), 'running into data is explained');
  r = run(assemble('loop: OUT DAC, A\nINC A\nJMP loop').bytes, { seconds: 1 });
  ok(r.samples.length === 8000 && r.cps === 7 && period(r.samples) === 256 && shape(r.samples) === 'saw', 'saw: 8000 samples, 7 cycles each, period 256');
  const w = new Wren(assemble('LOAD A, 1\nINC A\nBRK').bytes);
  ok(w.step() && w.r[0] === 1 && w.pc === 3 && w.step() && w.r[0] === 2 && !w.step() && w.halted, 'stepping');
}

// ------------------------------------------------------------------ the analysers
{
  const sq = Uint8Array.from({ length: 4000 }, (_, i) => (i % 40 < 20 ? 255 : 0));
  ok(period(sq) === 40 && shape(sq) === 'square', 'square');
  const tri = Uint8Array.from({ length: 4000 }, (_, i) => { const k = i % 64; return k < 32 ? k * 8 : (64 - k) * 8 - 1; });
  ok(shape(tri) === 'triangle', 'triangle');
  const ramp = Uint8Array.from({ length: 4000 }, (_, i) => 255 - (i % 32) * 8);
  ok(shape(ramp) === 'ramp', 'ramp');
  const mel = [];
  for (const [p, n] of [[60, 10], [48, 10]]) for (let k = 0; k < n; k++) for (let i = 0; i < p; i++) mel.push(i < p / 2 ? 200 : 56);
  ok(notes(Uint8Array.from(mel)).map(n => n[0]).join() === '60,48', 'notes');
}

// ------------------------------------------------------------------ nib.fs through gforth (when it's here)
{
  const gforth = ['/opt/homebrew/bin/gforth', '/usr/local/bin/gforth', '/opt/local/bin/gforth'].find(p => fs.existsSync(p));
  if (!gforth) console.log('(gforth not found: skipping nib.fs)');
  else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nib-test-'));
    const ex = new URL('../web/examples/', import.meta.url).pathname;
    for (const f of ['nib.fs', 'wav.fs', 'arp.nib']) fs.copyFileSync(ex + f, path.join(dir, f));
    const nibStep = track.lessons.find(l => l.id === 'nib').steps[2];
    for (const prog of [nibStep.code, nibStep.solution]) {
      fs.writeFileSync(path.join(dir, 'main.fs'), nibDriver(prog));
      const r = spawnSync(gforth, ['main.fs', '-e', 'bye'], { cwd: dir, encoding: 'utf8', timeout: 20000 });
      const p = parseNib(r.stdout);
      ok(r.status === 0 && p.events.length === 32 && p.bytes.length === 40 && fs.existsSync(path.join(dir, 'out.wav')), 'nib.fs runs through the driver: ' + r.stderr);
      const check = nibStep.check({ ok: true, events: p.events, bytes: p.bytes });
      ok(prog === nibStep.solution ? check === true : check !== true, 'the nib check tells the arp from a changed one');
    }
    ok(fs.readFileSync(ex + 'arp.nib', 'utf8') === track.lessons.find(l => l.id === 'nib').steps[1].code, 'the lesson\'s arp.nib is the guide\'s, word for word');
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ------------------------------------------------------------------ every solution passes its own check
{
  const steps = [];
  for (const l of track.lessons) for (const [i, s] of l.steps.entries()) if (s.check && s.solution !== undefined && (s.bench || l.bench) === 'wren') steps.push([`${l.id} step ${i + 1}`, s]);
  for (const p of track.puzzles) if (p.bench === 'wren') steps.push([p.id, p]);
  for (const [name, s] of steps) {
    const r = runWren(s.solution, s);
    const v = await s.check(r, {});
    ok(v === true, `${name}: the solution fails its check: ${v} | ${r.error || ''}`);
    if (s.code !== s.solution) {
      const r0 = runWren(s.code, s), v0 = await s.check(r0, {});
      ok(v0 !== true, `${name}: the starter already passes`);
    }
    ok(!r.cps || r.cps <= 125, `${name}: ${r.cps} cycles a sample is over budget`);
  }
  const pg = runWren(track.playground.starter);
  ok(pg.ok && pg.samples.length > 1000, 'the playground starter makes sound');
  for (const t of track.tests) { const v = await t.run(); ok(v === true, `in-app test "${t.name}": ${v}`); }
  ok(track.lessons.length >= 7 && track.lessons.length <= 20, 'seven to twenty lessons');
  ok(track.puzzles.length >= 4 && track.puzzles.length <= 8, 'four to eight puzzles');
}

console.log(`chip: ${passed} checks passed`);
