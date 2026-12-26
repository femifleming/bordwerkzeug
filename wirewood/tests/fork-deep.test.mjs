// node tests/fork-deep.test.mjs: MOTH II against the real assembler, and every deep step: solution passes, starter doesn't
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as D from '../web/tracks/fork/deep.js';
import lessons, { puzzles } from '../web/tracks/fork/lessons-deep.js';

let bad = 0, n = 0;
for (const v of D.MOTH2.versions) assert.ok(D.runMoth2(D.moth2Image(v)).ok, v);
try {
  const d = mkdtempSync(tmpdir() + '/moth-'), tool = x => 'arm-none-eabi-' + x;
  for (const v of D.MOTH2.versions) {
    writeFileSync(d + '/a.s', D.moth2Source(v));
    execFileSync(tool('as'), ['-mcpu=cortex-m3', '-o', d + '/a.o', d + '/a.s']);
    execFileSync(tool('ld'), ['-Ttext=0x08004000', '-e', '0x08004000', '-o', d + '/a.elf', d + '/a.o']);
    execFileSync(tool('objcopy'), ['-O', 'binary', d + '/a.elf', d + '/a.bin']);
    const real = readFileSync(d + '/a.bin');
    assert.deepEqual(Array.from(D.moth2Image(v).slice(0, real.length)), Array.from(real), v + ' differs from GNU as');
  }
  console.log('ok   assembler matches arm-none-eabi-as');
} catch (e) { if (e.code !== 'ENOENT') throw e; console.log('skip no arm-none-eabi-as'); }

for (const s of [...lessons.flatMap(l => l.steps), ...puzzles]) {
  if (!s.check) continue;
  n++;
  const ok = s.check(D.runDeep(s.solution)), stub = s.check(D.runDeep(s.code));
  if (ok !== true) { bad++; console.log('FAIL solution:', s.task, '->', ok); }
  if (stub === true) { bad++; console.log('FAIL starter passes:', s.task); }
}
console.log(bad ? `${bad} failures` : `ok   ${n} code steps: solutions pass, starters don't`);
process.exit(bad ? 1 : 0);
