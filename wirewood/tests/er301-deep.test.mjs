// node tests/er301-deep.test.mjs [lesson or puzzle id] : er301's second chapter.
// Every step and puzzle through the real tools, the way the benches call them: the solution passes its own check, the
// starting code doesn't. Steps whose tool isn't on this computer (clang, LuaJIT, the ARM compiler)
// are skipped, and it says so.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runObject, runUnits, checkSheet } from '../web/tracks/er301/benches.js';
import { functionsOf, loopOf, costOf, parseClasses } from '../web/tracks/er301/sim.js';
import { deepLessons, deepPuzzles } from '../web/tracks/er301/lessons-deep.js';
import track from '../web/tracks/er301/track.js';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web'), only = process.argv[2];
const has = t => { const r = spawnSync(t, [t === 'luajit' ? '-v' : '--version'], { stdio: 'ignore' }); return !r.error && r.status === 0; };
const clang = has('clang++'), lua = has('luajit'), arm = has('arm-none-eabi-g++');
globalThis.fetch = async p => ({ text: async () => fs.readFileSync(path.join(web, p), 'utf8') });
const inTemp = f => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-er301-')); try { return f(d); } finally { fs.rmSync(d, { recursive: true, force: true }); } };

let hostNeon = false;
const ww = { async api(name, a) {
  if (name === 'lua.run') return inTemp(d => {
    if (!lua) return { ok: false, errors: 'luajit isn\'t installed' };
    fs.writeFileSync(path.join(d, 'main.lua'), a.code);
    const r = spawnSync('luajit', ['main.lua'], { cwd: d, encoding: 'utf8', timeout: 10000 });
    return { ok: r.status === 0, stdout: r.stdout, stderr: r.stderr };
  });
  assert.equal(name, 'c.run');
  return inTemp(d => {
    const audio = a.mode === 'audio', prog = path.join(d, process.platform === 'win32' ? 'prog.exe' : 'prog');
    fs.writeFileSync(path.join(d, 'main.cpp'), a.code);
    const c = spawnSync('clang++', [...(audio ? [`-DWW_SECONDS=${a.seconds || 2}`, '-DWW_AUDIO=1'] : []), ...a.includes.flatMap(i => ['-I', path.join(web, i)]), ...(hostNeon ? ['-DWW_HOST_NEON'] : []), '-O2', '-I', path.join(web, 'examples/c'), '-o', prog, 'main.cpp', '-std=c++17'], { cwd: d, encoding: 'utf8' });
    if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
    const r = spawnSync(prog, audio ? ['out.wav'] : [], { cwd: d, encoding: 'utf8', timeout: 10000, maxBuffer: 5e7 });
    const wav = path.join(d, 'out.wav');
    return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status === null ? -1 : r.status, timedOut: !!r.error, ...(fs.existsSync(wav) ? { wav: fs.readFileSync(wav).toString('base64') } : {}) };
  });
} };

// what the cpu bench adds: the loop, as the module's kind of processor would run it (with the stand-in headers here)
function onArm(code, r) {
  if (!arm) return { ...r, asmUnavailable: true };
  return inTemp(d => {
    fs.writeFileSync(path.join(d, 'unit.cpp'), code + '\n' + parseClasses(code).map((c, i) => `void *make${i}() { return new ${c.name}(); }`).join('\n'));
    const c = spawnSync('arm-none-eabi-g++', ['-c', '-std=gnu++11', '-Os', '-fno-tree-vectorize', '-mcpu=cortex-a8', '-mfpu=neon', '-mfloat-abi=hard', '-I', path.join(web, 'tracks/er301/sim'), '-o', 'unit.o', 'unit.cpp'], { cwd: d, encoding: 'utf8' });
    if (c.status !== 0) { console.log('  (the ARM compiler refused: ' + c.stderr.split('\n').find(l => /error/.test(l)) + ')'); return { ...r, asmUnavailable: true }; }
    const fns = functionsOf(spawnSync('arm-none-eabi-objdump', ['-d', '-C', 'unit.o'], { cwd: d, encoding: 'utf8', maxBuffer: 5e7 }).stdout);
    const loop = loopOf(fns[Object.keys(fns).find(n => /^(?!od::).*::process\(\)/.test(n))]);
    const vectors = loop.some(([op, x]) => /^vst1\.32/.test(op) && /\{d\d+-d\d+\}|\{q|\{d\d+, d\d+\}/.test(x)), cost = costOf(loop);
    return { ...r, asm: 'yes', loop, cost, vectors, perSample: cost.cycles / (vectors ? 4 : 1) };
  });
}

async function run(bench, s, code) {
  if (bench === 'unit') {
    const r = await runUnits(ww, { pkg: s.pkg || 'mine', files: { ...(s.files || {}), [s.file]: code }, header: s.header || '', only: [s.file.replace(/\.lua$/, '')], test: s.luaTest || null });
    if (!r.report) return { ok: false, error: r.error };
    const err = r.report.errors[0], mono = r.units.find(u => u.channels === 1);
    return { ok: !err && !!mono, error: err, mono, stereo: r.units.find(u => u.channels === 2), report: r.report, results: r.results || {} };
  }
  if (bench === 'pkg') { const check = await checkSheet(ww, code); return { ok: check.ok, check, error: check.error, unavailable: true }; }
  const r = await runObject(ww, code, s.rig || {}, s.seconds || 2);
  return bench === 'cpu' ? onArm(code, r) : r;
}

for (const l of deepLessons) assert.ok(track.lessons.includes(l), l.id + ' is not in the track');
assert.equal(new Set(track.lessons.map(l => l.id)).size, track.lessons.length, 'lesson ids are used once');
const items = [...deepLessons.flatMap(l => l.steps.map((s, i) => [l.id, `${l.id} step ${i + 1}`, s, s.bench === undefined ? l.bench : s.bench])), ...deepPuzzles.map(p => [p.id, p.id, p, p.bench])];
let n = 0, failed = 0;
const skipped = {};
for (const [id, name, s, bench] of items) {
  if (s.quiz) { assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why, name + ': the quiz has an answer'); }
  if (!s.check || (only && only !== id)) continue;
  assert.ok(s.solution, name + ' has no solution');
  const need = bench === 'unit' ? !lua && 'LuaJIT' : bench === 'pkg' ? !(lua && clang) && 'clang and LuaJIT' : !clang ? 'clang' : null;
  if (need) { skipped[need] = (skipped[need] || 0) + 1; continue; }
  const say = m => { failed++; console.error(`FAILED ${name}: ${m}`); };
  const good = await run(bench, s, s.solution), v = await s.check(good, {});
  if (v !== true) say('the solution: ' + v + (good.output ? '\n' + good.output : ''));
  if (/arm_neon/.test(s.solution) && process.arch === 'arm64') {      // and with the stand-in header, as on an Intel computer
    hostNeon = true;
    const h = await s.check(await run(bench, s, s.solution), {});
    hostNeon = false;
    if (h !== true) say('with the stand-in arm_neon.h: ' + h);
  }
  if (s.keep) { n++; continue; }
  const bad = await run(bench, s, s.code), w = await s.check(bad, {});
  if (w === true && !(bench === 'cpu' && bad.asmUnavailable)) say('the starting code already passes');
  if (only) console.log(name, '|', w, bench === 'cpu' && good.cost ? `${bad.perSample} => ${good.perSample} cycles a sample` : '');
  n++;
}
for (const [t, k] of Object.entries(skipped)) console.log(`skipped ${k}: needs ${t}`);
if (failed) { console.error(`er301-deep: ${failed} failed`); process.exit(1); }
console.log(`er301-deep: ${n} steps and puzzles, all good`);
