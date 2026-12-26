// node tests/uxn.test.mjs: the uxn assembler and VM, against the real uxnasm and uxncli when they're here,
// then every lesson solution through its own check (headless: the same runTal the bench uses).
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { assemble, opcode } from '../web/tracks/uxn/uxnasm.js';
import { Varvara, Uxn } from '../web/tracks/uxn/uxn.js';
import { runTal, replay } from '../web/tracks/uxn/bench.js';
import { BYTEBEAT } from '../web/tracks/uxn/programs.js';
import track from '../web/tracks/uxn/track.js';

const here = path.dirname(new URL(import.meta.url).pathname);
const examples = path.join(here, '../web/examples');
let passed = 0, skipped = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ------------------------------------------------------------------ the VM on its own
{
  const run = src => { const a = assemble(src); assert.ok(a.ok, a.error); const m = new Varvara(); m.boot(a.rom); return m; };
  ok(opcode('ADD2kr') === 0xf8 && opcode('LIT2r') === 0xe0 && opcode('BRK') === 0 && opcode('LIT') === 0x80, 'opcode bytes');
  let m = run('|0100 #02 #03 ADDk BRK');
  ok(m.u.wst.items().join() === '2,3,5', 'keep mode');
  m = run('|0100 #1234 #0001 ADD2 #05 STH BRK');
  ok(m.u.wst.items().join() === '18,53' && m.u.rst.items().join() === '5', 'shorts and STH');
  m = run('|0100 #f0 #04 SFT #01 #40 SFT #ff #01 ADD #10 #20 SUB BRK');
  ok(m.u.wst.items().join() === '15,16,0,240', 'SFT and wrapping');
  m = run('|0100 #05 #00 DIV #07 #02 DIV #03 #04 LTH #04 #03 GTH #04 #04 EQU #04 #05 NEQ BRK');
  ok(m.u.wst.items().join() === '0,3,1,1,1,1', 'DIV by zero and comparisons');
  m = run('|0100 #01 #02 #03 ROT OVR NIP SWP BRK');
  ok(m.u.wst.items().join() === '2,3,3', 'ROT OVR NIP SWP');
  m = run('|0100 ;x LDA2 #0001 ADD2 ;x STA2 ;x LDA2 BRK @x 1234');
  ok(m.u.wst.items().join() === '18,53', 'LDA2/STA2');
  m = run('|0000 @v $2 |0100 #abcd .v STZ2 .v LDZ2 ,r LDR BRK @r 77');
  ok(m.u.wst.items().join() === '171,205,119', 'zero page and relative loads');
  m = run('|0100 sub #0a #18 DEO BRK @sub LIT "k #18 DEO JMP2r');
  ok(m.text === 'k\n', 'JSI and JMP2r');
  m = run('|0100 #00 ?{ LIT "a #18 DEO } #01 ?{ LIT "b #18 DEO } { "xy 00 } STH2r LDA #18 DEO BRK');
  ok(m.text === 'ax', 'lambdas: ?{ skips when not zero; { } pushes its address');
  // screen
  m = run('|0100 #0001 #28 DEO2 #0002 #2a DEO2 #03 #2e DEO ;s #2c DEO2 #0010 #28 DEO2 #45 #2f DEO BRK @s ff00 0000 0000 0000');
  ok(m.screen.pixel(1, 2) === 3 && m.screen.pixel(0x10, 2) === 1 && m.screen.pixel(0x10, 3) === 0 && m.screen.sprites === 1, 'pixel and sprite');
  // audio
  m = run('|0100 #0124 #38 DEO2 #3c #3f DEO BRK');
  ok(m.notes.length === 1 && m.notes[0].pitch === 0x3c && m.notes[0].adsr === 0x0124, 'audio note');
  // controller
  const a = assemble('|0000 @n $1 |0100 ;on #80 DEO2 BRK @on #82 DEI #10 AND ?{ BRK } .n LDZ INC .n STZ BRK');
  m = replay(a.rom, ['up', 'up', 'down']);
  ok(m.ram[a.labels.get('n')] === 2, 'controller vector sees buttons');
}

// ------------------------------------------------------------------ the assembler's mistakes are kind and point at a line
{
  const bad = [['|0100\n#1\n', 2, /two hex digits/], ['|0100\n\n#FF', 3, /lowercase/], ['|0100 foo', 1, /don't know the label "foo"/], ['|0100 add', 1, /CAPITALS/],
    ['|0100 ( oops', 1, /never closes/], ['|0100 @a BRK', 1, /hex number/], ['#01', 1, /zero page/], ['|0100 @x BRK @x', 1, /two labels/],
    ['|0100 { #01', 1, /never closes/], ['|0100 }', 1, /no \{/]];
  for (const [src, line, re] of bad) { const r = assemble(src); ok(!r.ok && r.line === line && re.test(r.error), `error for ${JSON.stringify(src)}: ${r.error} (line ${r.line})`); }
}

// ------------------------------------------------------------------ against the real uxnasm / uxncli
const UXNASM = ['/opt/local/bin/uxnasm', '/opt/homebrew/bin/uxnasm', '/usr/local/bin/uxnasm'].find(p => fs.existsSync(p));
const UXNCLI = ['/opt/local/bin/uxncli', '/opt/homebrew/bin/uxncli', '/usr/local/bin/uxncli'].find(p => fs.existsSync(p));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uxn-test-'));
function realRom(src) {
  fs.writeFileSync(path.join(tmp, 'a.tal'), src);
  try { fs.unlinkSync(path.join(tmp, 'a.rom')); } catch (e) {}
  const r = spawnSync(UXNASM, ['a.tal', 'a.rom'], { cwd: tmp, encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(path.join(tmp, 'a.rom'))) return { error: (r.stdout || '') + (r.stderr || '') };
  return { rom: fs.readFileSync(path.join(tmp, 'a.rom')) };
}
function realOut(limitBytes = 0) {
  for (const f of fs.readdirSync(tmp)) if (!/^a\.(rom|tal)/.test(f)) fs.rmSync(path.join(tmp, f), { recursive: true });   // no files left by the program before
  const r = spawnSync('/bin/sh', ['-c', `"${UXNCLI}" a.rom </dev/null` + (limitBytes ? ` | head -c ${limitBytes}` : '')], { cwd: tmp, timeout: 5000 });
  return r.stdout;
}
function sameBytes(name, src) {
  const mine = assemble(src), real = realRom(src);
  if (real.error && /Output empty/.test(real.error)) { ok(mine.ok && mine.rom.length === 0, `${name}: uxnasm made an empty ROM, I didn't`); return null; }
  if (real.error) { ok(!mine.ok, `${name}: uxnasm refused it (${real.error.trim()}) but I assembled it`); return null; }
  ok(mine.ok, `${name}: ${mine.error} (line ${mine.line})`);
  ok(Buffer.compare(Buffer.from(mine.rom), real.rom) === 0, `${name}: bytes differ from uxnasm\n mine ${Buffer.from(mine.rom).toString('hex')}\n real ${real.rom.toString('hex')}`);
  return mine;
}
const programs = [];
for (const f of fs.readdirSync(examples).filter(f => f.endsWith('.tal'))) programs.push(['examples/' + f, fs.readFileSync(path.join(examples, f), 'utf8')]);
for (const l of track.lessons) for (const [i, s] of l.steps.entries()) {
  if (s.code) programs.push([`${l.id} step ${i + 1} code`, s.code]);
  if (s.solution) programs.push([`${l.id} step ${i + 1} solution`, s.solution]);
}
for (const p of track.puzzles) { programs.push([p.id + ' code', p.code]); programs.push([p.id + ' solution', p.solution]); }
programs.push(['playground', track.playground.starter]);
programs.push(['runes', '|10 @Console &vector $2 &read $1 &pad $4 &type $1 &write $1\n|0000 @z $1\n%twice { DUP ADD }\n|0100 @a &b =a -z _a :a ,&b ?&b !/b .z ;a/b [ #03 twice ] { #01 } STH2r POP2 LIT2r 1234 ADD2kr "hi 0a BRK\n@tail cafe']);

ok(fs.readFileSync(path.join(examples, 'bytebeat.tal'), 'utf8') === BYTEBEAT, 'the lesson\'s bytebeat.tal is the guide\'s, word for word');

if (!UXNASM || !UXNCLI) { console.log('(uxnasm/uxncli not found: skipping the comparisons with the real tools)'); skipped += programs.length; }
else {
  for (const [name, src] of programs) {
    const mine = sameBytes(name, src);
    if (!mine) continue;
    // run both: console output should match (a bytebeat runs forever: compare its first bytes)
    const m = new Varvara(); const done = m.boot(mine.rom, 3e6);
    if (done) {
      if (m.peek2(0x20) || m.peek2(0x80)) continue;            // screen/controller programs: uxncli has no screen
      const out = realOut();
      ok(Buffer.compare(Buffer.from(m.out), out) === 0, `${name}: uxncli printed ${JSON.stringify(String(out))}, mine ${JSON.stringify(m.text)}`);
    } else {
      const n = Math.min(20000, m.out.length), out = realOut(n);
      ok(n > 1000 && Buffer.compare(Buffer.from(m.out.slice(0, n)), out) === 0, `${name}: the first ${n} stream bytes differ from uxncli`);
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });

// ------------------------------------------------------------------ every solution passes its own check (headless)
{
  const steps = [];
  for (const l of track.lessons) for (const [i, s] of l.steps.entries()) if (s.check && s.solution !== undefined) steps.push([`${l.id} step ${i + 1}`, s]);
  for (const p of track.puzzles) steps.push([p.id, p]);
  for (const [name, s] of steps) {
    const r = runTal(s.solution, s);
    if (s.real) r.real = null;                                 // the real uxncli only runs in the app
    const v = await s.check(r, {});
    ok(v === true, `${name}: the solution fails its check: ${v} | ${r.error || ''}`);
    // and the starting code shouldn't already pass (unless the step is "just run it")
    if (s.code && s.code !== s.solution) {
      const r0 = runTal(s.code, s), v0 = await s.check(r0, {});
      ok(v0 !== true, `${name}: the starter code already passes the check`);
    }
  }
  for (const t of track.tests) { const v = await t.run(); ok(v === true, `in-app test "${t.name}": ${v}`); }
  ok(track.lessons.length >= 7 && track.lessons.length <= 20, 'seven to twenty lessons');
  ok(track.puzzles.length >= 4 && track.puzzles.length <= 6, 'four to six puzzles');
}

console.log(`uxn: ${passed} checks passed` + (skipped ? `, ${skipped} skipped` : ''));
