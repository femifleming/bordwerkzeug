// boards, chapter 2: every answer passes and no starting code does, on the pretend boards and the real compilers.
//   node tests/boards-deep.test.mjs
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../web/tracks/boards/runtime.js';
import { runSim, realSize } from '../web/tracks/boards/benches.js';
import { DEEP, DEEP_PUZZLES } from '../web/tracks/boards/lessons-deep.js';

const SIM = join(dirname(fileURLToPath(import.meta.url)), '../web/tracks/boards/sim');
const find = list => list.find(t => { try { execFileSync(t, ['--version'], { stdio: 'pipe' }); return true; } catch (e) { return false; } });
const clang = find(['clang++']);
const avr = find(['avr-gcc', '/opt/homebrew/bin/avr-gcc', '/opt/homebrew/opt/avr-gcc@9/bin/avr-gcc', '/usr/local/bin/avr-gcc']);
if (!clang) { console.log('skipped: no clang++'); process.exit(0); }

const inTmp = f => { const d = mkdtempSync(join(tmpdir(), 'ww-deep-')); try { return f(d); } finally { rmSync(d, { recursive: true, force: true }); } };
let stdin = '';
const ww = { api: async (name, a) => inTmp(d => {
  if (name === 'c.run') {
    writeFileSync(join(d, 'main.cpp'), a.code);
    const c = spawnSync(clang, ['-std=c++17', '-O1', '-I', SIM, '-o', join(d, 'p'), join(d, 'main.cpp')], { encoding: 'utf8' });
    if (c.status) return { ok: false, stage: 'compile', errors: c.stderr };
    const r = spawnSync(join(d, 'p'), { cwd: d, input: a.stdin, encoding: 'utf8', timeout: 20000, maxBuffer: 1 << 26 });
    return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, wav: existsSync(join(d, 'out.wav')) ? readFileSync(join(d, 'out.wav')).toString('base64') : null };
  }
  writeFileSync(join(d, 'main.c'), a.code);
  const c = spawnSync(avr, ['-mmcu=atmega328p', '-Os', '-DF_CPU=16000000UL', '-o', 'main.elf', 'main.c'], { cwd: d, encoding: 'utf8' });
  if (c.status) return { ok: false, errors: c.stderr };
  const tool = n => spawnSync(avr.replace(/gcc$/, n).replace(/avr-gcc@9/, 'avr-binutils'), n === 'size' ? ['-A', 'main.elf'] : ['-d', '--no-show-raw-insn', 'main.elf'], { cwd: d, encoding: 'utf8' }).stdout;
  return { ok: true, size: tool('size'), asm: tool('objdump') };
}) };

async function runStep(lesson, s, code) {
  const bench = s.bench || lesson.bench;
  if (bench === 'chip') return Object.assign(await realSize(ww, code, s.target || 'avr'), { code });
  let src, input;
  if (bench === 'daisy') { src = `#define WW_SECONDS ${s.seconds || 2}\n#line 1\n` + code; input = 'K0 0.5\nK1 0.5\n'; }
  else {
    src = R.simProgram(code, { seconds: s.seconds || (bench === 'uno' ? 3 : 1.5) });
    input = bench === 'uno' ? R.inputsText(Object.assign({ A0: 512, A1: 256, A2: 768 }, s.inputs)) : R.inputsText({}, s.requests || ['/']);
    input += (s.world || []).join('\n');
  }
  const r = await runSim(ww, src, { stdin: input });
  r.code = code;
  if (bench === 'daisy' && r.stage === 'run') r.daisy = r.trace.daisy;
  return r;
}

let bad = 0, n = 0;
const steps = [...DEEP.flatMap(l => l.steps.map((s, i) => [l, s, `${l.id} ${i + 1}`])), ...DEEP_PUZZLES.map(p => [p, p, p.id])];
for (const [l, s, name] of steps) {
  if (s.quiz) { if (!(s.quiz.options[s.quiz.answer] && s.quiz.why)) { bad++; console.log('FAIL quiz', name); } continue; }
  if (!s.check) continue;
  if ((s.bench || l.bench) === 'chip' && !avr) { console.log('skip', name, '(no avr-gcc)'); continue; }
  n++;
  const good = s.check(await runStep(l, s, s.solution));
  if (good !== true) { bad++; console.log('FAIL', name, good); }
  if (s.code !== s.solution) { const start = s.check(await runStep(l, s, s.code)); if (start === true) { bad++; console.log('FAIL', name, 'the starting code passes'); } }
  else { bad++; console.log('FAIL', name, 'nothing to write'); }
}
console.log(`${n} code steps run, ${bad ? bad + ' failed' : 'all good'}`);
process.exitCode = bad ? 1 : 0;
