// node tests/iron-deep.test.mjs [lesson or puzzle id] : iron's second chapter.
// The lab's parsers and its small make on their own; then every step and puzzle of the lab bench through the real
// tools, exactly as the app runs them: the solution passes its own check, and the starting code doesn't.
// Steps whose tool isn't on this computer (clang, its sanitizers, arm-none-eabi-gcc, Python) are skipped, and it says so.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseProbes, parseSize, parseAsm, analyseFn, cyclesOf, make, parseMake, residualDb, runLab } from '../web/tracks/iron/lab.js';
import { splitFiles, parseSan, parseLink, parseHeaders, parseNm } from '../web/tracks/iron/real.js';
import track from '../web/tracks/iron/track.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

const inc = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web/examples/c');
const only = process.argv[2];
const find = t => { try { return execFileSync('which', [t], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; } };
// what the app's py.run does, for the lab's own driver: standard library only, any Python from 3.9 on. (Its own small
// copy, with a time limit on the search: an old Python that hangs at its start must not hang this test.)
const python = [process.env.WW_PYTHON, '/opt/homebrew/bin/python3', '/usr/local/bin/python3', ...(process.platform === 'darwin' ? [] : ['python3'])].filter(Boolean).find(p => {
  const r = spawnSync(p, ['-c', 'import sys;print(sys.version_info[1])'], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL' }); return r.status === 0 && +r.stdout >= 9; });
const pyRun = a => !python ? Promise.resolve({ ok: false, missing: ['python'] }) : new Promise(done => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-iron-'));
  for (const [n, t] of Object.entries(a.files)) fs.writeFileSync(path.join(d, n), t);
  const c = execFile(python, ['-B', a.main], { cwd: d, timeout: a.seconds * 1000, maxBuffer: 5e7 }, (e, stdout, stderr) => { fs.rmSync(d, { recursive: true, force: true }); done({ ok: !e, stdout, stderr }); });
  c.stdin.end('');
});
const clang = find('clang'), arm = find('arm-none-eabi-gcc');

// ------------------------------------------------------------------ what main.swift does for c.run, mcu.size and py.run
const inTemp = f => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-iron-')); try { return f(d); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
export const ww = { async api(name, a) {
  if (name === 'py.run') return pyRun(a);
  if (name === 'c.run') {
    if (!clang) return { ok: false, missing: ['clang'] };
    return inTemp(d => {
      const audio = a.mode === 'audio';
      fs.writeFileSync(path.join(d, 'main.c'), a.code);
      const c = spawnSync(clang, [...(audio ? [`-DWW_SECONDS=${a.seconds || 2}`, '-DWW_AUDIO=1'] : []), '-O2', '-I', inc, '-o', 'prog', 'main.c', '-std=c11', '-lm'], { cwd: d, encoding: 'utf8' });
      if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
      const r = spawnSync(path.join(d, 'prog'), audio ? ['out.wav'] : [], { cwd: d, encoding: 'utf8', timeout: 10000 });
      const wav = path.join(d, 'out.wav');
      return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status, timedOut: !!r.error, ...(fs.existsSync(wav) ? { wav: fs.readFileSync(wav).toString('base64') } : {}) };
    });
  }
  assert.equal(name, 'mcu.size');
  if (!arm) return { ok: false, errors: 'arm-none-eabi-gcc isn\'t installed (brew install --cask gcc-arm-embedded)' };
  return inTemp(d => {
    fs.writeFileSync(path.join(d, 'main.c'), a.code);
    const c = spawnSync(arm, ['-mcpu=cortex-m4', '-mfpu=fpv4-sp-d16', '-mthumb', '-mfloat-abi=hard', '-Os', '-ffunction-sections', '-c', '-o', 'main.o', 'main.c'], { cwd: d, encoding: 'utf8' });
    if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
    const tool = t => spawnSync(arm.replace('arm-none-eabi-gcc', 'arm-none-eabi-' + t[0]), t.slice(1), { cwd: d, encoding: 'utf8' }).stdout;
    return { ok: true, size: tool(['size', '-A', 'main.o']), asm: tool(['objdump', '-d', '--no-show-raw-insn', 'main.o']).split('\n').slice(0, 200).join('\n') };
  });
} };

let n = 0;
const t = async (name, f) => { if (only) return; try { await f(); n++; } catch (e) { console.error('FAILED: ' + name); throw e; } };

// ------------------------------------------------------------------ the pure parts
await t('probes', () => {
  const p = parseProbes('hello\n@test ok one\n@test FAIL two\n@val gain 0.5 of 1\n@reg R 0C 8\n@plot g/a 1 2 3\n@plot g/a 4\n@done\n');
  assert.deepEqual(p.tests, [{ ok: true, name: 'one' }, { ok: false, name: 'two' }]);
  assert.equal(p.vals.gain, 0.5); assert.equal(p.notes.gain.unit, 'of 1'); assert.deepEqual(p.regs.R, { value: 12, width: 8 });
  assert.deepEqual(p.plots['g/a'], [1, 2, 3, 4]); assert.ok(p.done); assert.equal(p.text, 'hello');
});
await t('sizes and assembly', () => {
  const s = parseSize('main.o  :\nsection size addr\n.text 0 0\n.data 4 0\n.bss 400 0\n.text.go 20 0\n.rodata.t 48 0\n');
  assert.deepEqual([s.text, s.data, s.bss, s.rodata, s.flash, s.ram, s.fns[0].name], [20, 4, 400, 48, 72, 404, 'go']);
  const asm = '\n00000000 <go>:\n   0:\tpush\t{r4, r5, lr}\n   2:\tsub\tsp, #20\n   4:\tldr\tr3, [r0, #0]\n   6:\tsubs\tr1, #1\n   8:\tbne.n\t4 <go+0x4>\n   a:\tadd\tsp, #20\n   c:\tpop\t{r4, r5, pc}\n';
  const fn = analyseFn(parseAsm(asm).go);
  assert.equal(fn.frame, 32); assert.equal(fn.loops.length, 1); assert.equal(fn.loops[0].loads, 1); assert.equal(fn.loops[0].cycles, 2 + 1 + 1 + 2);
  assert.equal(cyclesOf({ op: 'vdiv', args: '' }), 14);
});
await t('make', () => {
  const mk = 'CC = clang\nsynth: main.o voice.o\n\t$(CC) $^ -o $@\n%.o: %.c voice.h\n\t$(CC) -c $< -o $@\n.PHONY: clean\nclean:\n\trm -f *.o\n';
  assert.equal(parseMake(mk).rules.length, 3);
  const files = { 'main.c': 1, 'voice.c': 1, 'voice.h': 1, 'main.o': 2, 'voice.o': 2, synth: 3 };
  assert.deepEqual(make(mk, { files }).targets, []);
  assert.deepEqual(make(mk, { files: { ...files, 'voice.c': 9 } }).targets, ['voice.o', 'synth']);
  assert.deepEqual(make(mk, { files: { ...files, 'voice.h': 9 } }).targets, ['main.o', 'voice.o', 'synth']);
  assert.equal(make(mk, { files, goal: 'clean' }).log[0], 'rm -f *.o');
  assert.match(make('a: b\n', { files: {} }).error, /No rule to make target 'b', needed by 'a'/);
});
await t('many files in one editor', () => {
  const s = splitFiles('/* ==== file: a.h ==== */\nint x;\n\n/* ==== file: b.c ==== */\n#include "a.h"\n');
  assert.deepEqual(s.order, ['a.h', 'b.c']); assert.equal(s.at['b.c'], 5); assert.equal(s.files['a.h'], 'int x;\n');
  assert.equal(splitFiles('int main(void){}').order[0], 'main.c');
});
await t('what the sanitizers and linkers say', () => {
  const u = parseSan('main.c:7:12: runtime error: index 256 out of bounds for type \'float[256]\'\nmain.c:7:12: runtime error: index 256 out of bounds for type \'float[256]\'\n');
  assert.equal(u.length, 1); assert.equal(u[0].line, 7);
  const a = parseSan('==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x1 at pc 0x2\nREAD of size 4 at 0x1 thread T0\n    #0 0x100 in last main.c:12\n    #1 0x100 in main rig:9\nSUMMARY: x');
  assert.deepEqual([a[0].tool, a[0].line, a[0].fn], ['ASan', 12, 'last']); assert.match(a[0].msg, /read of 4 bytes/);
  const r = parseSan('WARNING: ThreadSanitizer: data race (pid=1)\n  Write of size 4 at 0x1 by thread T1:\n    #0 put main.c:9 (r+0x1)\n  Previous read of size 4 at 0x1 by main thread:\n    #0 get main.c:17 (r+0x2)\n  Location is global \'head\' at 0x1\nSUMMARY: x');
  assert.match(r[0].msg, /data race on head: put and get/);
  assert.deepEqual(parseLink('Undefined symbols for architecture arm64:\n  "_voice_next", referenced from:\n      _main in main.o\nld: symbol(s) not found').undefined, ['voice_next']);
  assert.deepEqual(parseLink('duplicate symbol \'_count\' in:\n a.o\n b.o').duplicate, ['count']);
  assert.deepEqual(parseLink('b.o:(.bss+0x0): multiple definition of `count\'; a.o: first\nmain.c: undefined reference to `go\''), { undefined: ['go'], duplicate: ['count'] });
  const h = parseHeaders('  1 .data         00000004  20000000  00020100  00010000  2**2\n                  CONTENTS, ALLOC, LOAD, DATA\n');
  assert.deepEqual(h[0], { name: '.data', size: 4, vma: 0x20000000, lma: 0x20100, load: true });
  assert.equal(parseNm('00020000 T vectors\n')[0].addr, 0x20000);
});
await t('how pure a sine is', () => {
  const sr = 48000, x = Float64Array.from({ length: 4800 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / sr));
  assert.ok(residualDb(x, sr, 440) < -200); assert.ok(residualDb(x.map(v => Math.round(v * 127) / 127), sr, 440) > -60);
});

// ------------------------------------------------------------------ every step, through the real tools
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s, s.bench !== undefined ? s.bench : l.bench, l])), ...track.puzzles.map(p => [p.id, p, p.bench, {}])]
  .filter(([w, s, b]) => b === 'lab' && s.check && s.solution !== undefined && (!only || w.split(' ')[0] === only));
const skipped = new Map(), wrong = [];
let ok = 0;
for (const [where, s, , lesson] of all) {
  const wide = [...new Set((s.code + '\n' + s.solution).split('\n').filter(l => l.length > 62))];
  if (wide.length) wrong.push(`${where}: code wider than 62: ${wide[0]}`);
  if (!clang && !s.make) { skipped.set('clang', (skipped.get('clang') || 0) + 1); continue; }
  const t0 = cpu();
  const r = await runLab(ww, s.solution, s);
  if (r.missing) { const m = [].concat(r.missing).join(', '); skipped.set(m, (skipped.get(m) || 0) + 1); continue; }
  const v = await s.check(r, { code: s.solution, lesson, track });
  const ms = cpu() - t0;
  if (v !== true) { wrong.push(`${where}: ${v}\n    ${(r.error || '') + ' ' + (r.output || '').slice(0, 900)} ${(r.stderr || '').slice(0, 300)}`); continue; }
  if (ms > 8000) wrong.push(`${where} took ${ms} ms`);
  const r0 = await runLab(ww, s.code, s);
  const v0 = await s.check(r0, { code: s.code, lesson, track });
  if (v0 === true) wrong.push(`${where}: the starting code already passes`);
  else if (typeof v0 !== 'string' || !v0) wrong.push(`${where}: a failing check says nothing`);
  if (only) console.log(`${where}  ${ms} ms\n   at first: ${v0}`);
  // answers that are right in another way must pass too
  for (const other of s.also || []) { const v2 = await s.check(await runLab(ww, other, s), { code: other, lesson, track }); if (v2 !== true) wrong.push(`${where}: another right answer is refused: ${v2}`); }
  for (const [bad, why] of s.never || []) { const v3 = await s.check(await runLab(ww, bad, s), { code: bad, lesson, track }); if (v3 === true) wrong.push(`${where}: a wrong answer passes (${why})`); else if (only) console.log(`   ${why}: ${v3}`); }
  ok++;
}
for (const [what, k] of skipped) console.log(`${k} steps skipped: no ${what} here`);
if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1; }
console.log(`iron, going deep: ${n} tests of the lab itself passed, ${ok} steps and puzzles passed their own checks${wrong.length ? `, ${wrong.length} FAILED` : ''}`);
