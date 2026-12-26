// node tests/plug-deep.test.mjs [lesson id] : plug's second half, the CLAP plug-in in C.
// Every step through the real clang and the test host in web/tracks/plug/sim, as the app runs it: the solution passes
// its own check, the starting code doesn't and says why. Without clang (or its sanitizers) the steps are skipped.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDeep } from '../web/tracks/plug/deep.js';
import track from '../web/tracks/plug/track.js';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web'), only = process.argv[2], WIN = process.platform === 'win32';
const has = (cmd, ...a) => spawnSync(cmd, a, { timeout: 8000 }).status === 0;
const clang = has('clang', '--version');
const python = [process.env.WW_PYTHON, '/opt/homebrew/bin/python3', '/usr/local/bin/python3', ...(process.platform === 'darwin' ? [] : ['python3', 'python'])].filter(Boolean).find(p => has(p, '-c', 'import sys; sys.exit(sys.version_info < (3, 9))'));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ww-plug-')), gone = d => fs.rmSync(d, { recursive: true, force: true });

// what the app does for c.run and py.run
const ww = { async api(name, a) {
  const d = temp();
  try {
    if (name === 'py.run') {
      if (!python) return { ok: false, missing: ['python'] };
      for (const [n, t] of Object.entries(a.files)) fs.writeFileSync(path.join(d, n), t);
      return await new Promise(done => { const c = execFile(python, ['-B', a.main], { cwd: d, timeout: a.seconds * 1000, maxBuffer: 5e7 }, (e, stdout, stderr) => done({ ok: !e, stdout, stderr })); c.stdin.end(''); });
    }
    assert.equal(name, 'c.run');
    fs.writeFileSync(path.join(d, 'main.c'), a.code);
    const prog = path.join(d, WIN ? 'prog.exe' : 'prog');
    const args = [...(process.platform === 'linux' ? ['-D_DEFAULT_SOURCE'] : WIN ? ['-D_USE_MATH_DEFINES'] : []), '-O2', '-I', path.join(web, 'examples/c'), ...(a.includes || []).flatMap(i => ['-I', path.join(web, i)]), '-o', prog, 'main.c', '-std=c11', ...(WIN ? [] : ['-lm'])];
    const c = spawnSync('clang', args, { cwd: d, encoding: 'utf8' });
    if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
    const r = spawnSync(prog, [], { cwd: d, encoding: 'utf8', timeout: 10000, maxBuffer: 5e7 }), wav = path.join(d, 'out.wav');
    return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status, timedOut: !!r.error, ...(fs.existsSync(wav) ? { wav: fs.readFileSync(wav).toString('base64') } : {}) };
  } finally { gone(d); }
} };

// a computer without clang: the step says so and lets the learner go on
for (const errors of ['xcode-select: note: No developer tools were found', 'no C compiler on this computer', 'clang: error: unsupported option \'-fsanitize=thread\' for target \'x86_64-pc-windows-msvc\'']) {
  const r = await runDeep({ api: async () => ({ ok: false, stage: 'compile', errors }) }, 'int x;', { harness: 'int main(void) { return 0; }' });
  assert.deepEqual(r.missing, ['clang'], errors); assert.ok(r.output);
}

const wrong = [], skipped = new Map();
let ok = 0;
for (const l of track.lessons.filter(x => x.bench === 'deep' && (!only || x.id === only))) {
  if (l.steps.length < 4 || l.steps.length > 6 || l.steps.filter(s => s.quiz).length !== 1 || !l.outro) wrong.push(`${l.id}: 4 to 6 steps, one quiz and an outro`);
  for (const [i, s] of l.steps.entries()) {
    if (s.quiz) continue;
    const where = `${l.id} ${i + 1}`, wide = (s.code + '\n' + s.solution).split('\n').find(x => x.length > 62);
    if (wide) wrong.push(`${where}: code wider than 62: ${wide}`);
    if (!s.hints || !s.hints.length || !s.task) wrong.push(`${where}: no task or no hints`);
    if (!clang) { skipped.set('clang', (skipped.get('clang') || 0) + 1); continue; }
    const t0 = Date.now(), r = await runDeep(ww, s.solution, s);
    if (r.missing) { const m = [].concat(r.missing).join(', '); skipped.set(m, (skipped.get(m) || 0) + 1); continue; }
    const v = await s.check(r, { code: s.solution, lesson: l, track }), ms = Date.now() - t0;
    if (v !== true) { wrong.push(`${where}: ${v}\n    ${r.error || ''} ${(r.output || '').slice(0, 1500)} ${(r.errors || '').slice(0, 600)}`); continue; }
    if (ms > 8000) wrong.push(`${where} took ${ms} ms`);
    const r0 = await runDeep(ww, s.code, s), v0 = await s.check(r0, { code: s.code, lesson: l, track });
    if (v0 === true) wrong.push(`${where}: the starting code already passes`);
    else if (typeof v0 !== 'string' || !v0) wrong.push(`${where}: a failing check says nothing`);
    else if (r0.stage === 'compile') wrong.push(`${where}: the starting code doesn't compile: ${(r0.errors || '').slice(0, 400)}`);
    if (only) console.log(`${where}  ${ms} ms\n   at first: ${v0}\n   solved: ${r.tests.map(t => t.name).join('\n           ')}`);
    for (const other of s.also || []) { const v2 = await s.check(await runDeep(ww, other, s), { code: other }); if (v2 !== true) wrong.push(`${where}: another right answer is refused: ${v2}`); }
    for (const [bad, why] of s.never || []) { if (await s.check(await runDeep(ww, bad, s), { code: bad }) === true) wrong.push(`${where}: a wrong answer passes (${why})`); }
    ok++;
  }
}
for (const [what, k] of skipped) console.log(`${k} steps skipped: no ${what} here`);
if (wrong.length) { console.error(wrong.join('\n')); process.exitCode = 1; }
console.log(`plug, going deep: ${ok} steps passed their own checks${wrong.length ? `, ${wrong.length} FAILED` : ''}`);
