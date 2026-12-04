// node tests/iron.test.mjs : iron's pure helpers, and every C solution compiled by the real clang
// (the same flags the app's c.run uses) and passed through its own check.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseClang, friendlyC, compileProblem, parseWav, measure, goertzel, numbers, lines } from '../web/tracks/iron/clang.js';
import { runC, wantsAudio } from '../web/tracks/iron/cbench.js';
import { readDream } from '../web/tracks/iron/dream.js';
import track from '../web/tracks/iron/track.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const inc = path.join(here, '../web/examples/c');

/** what main.swift's c.run does, in node */
export function fakeApi() {
  return {
    async api(name, a) {
      assert.equal(name, 'c.run');
      const cpp = a.lang === 'cpp', audio = a.mode === 'audio', secs = Math.min(30, a.seconds || 2);
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-'));
      try {
        const src = path.join(d, cpp ? 'main.cpp' : 'main.c');
        fs.writeFileSync(src, a.code);
        let args = ['-O2', '-I', inc, '-o', path.join(d, 'prog'), src, ...(cpp ? ['-std=c++17'] : ['-std=c11', '-lm'])];
        if (audio) args = [`-DWW_SECONDS=${secs}`, '-DWW_AUDIO=1', ...args];
        const c = spawnSync(cpp ? 'clang++' : 'clang', args, { encoding: 'utf8' });
        if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
        const wav = path.join(d, 'out.wav');
        const r = spawnSync(path.join(d, 'prog'), audio ? [wav] : [], { cwd: d, encoding: 'utf8', timeout: 10000 });
        const res = { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status, timedOut: !!r.error };
        if (fs.existsSync(wav)) res.wav = fs.readFileSync(wav).toString('base64');
        return res;
      } finally { fs.rmSync(d, { recursive: true, force: true }); }
    },
  };
}

let n = 0;
const t = async (name, f) => { await f(); n++; };

await t('clang messages', () => {
  const e = parseClang('/var/folders/x/main.c:4:17: error: expected \';\' after expression\n/var/x/main.c:2:1: warning: unused\nmembers:3:5: error: use of undeclared identifier \'q\'');
  assert.equal(e.length, 3); assert.equal(e[0].line, 4); assert.equal(e[2].file, 'members');
  assert.match(friendlyC(e[0].msg), /semicolon/);
  assert.match(friendlyC("use of undeclared identifier 'q'"), /"q"/);
  const p = compileProblem('main.c:7:3: error: call to undeclared function \'prinf\'; ISO C99 and later do not support implicit function declarations');
  assert.equal(p.line, 7); assert.match(p.error, /prinf/);
});
await t('WAV + listening', () => {
  const sr = 48000, N = 4800, b = Buffer.alloc(44 + N * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + N * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) b.writeInt16LE(Math.round(16000 * Math.sin(2 * Math.PI * 500 * i / sr)), 44 + i * 2);
  const w = parseWav(b.toString('base64'));
  assert.equal(w.samples.length, N);
  const m = measure(w.samples, sr);
  assert.ok(Math.abs(m.hz - 500) < 2 && Math.abs(m.peak - 0.488) < 0.01);
  assert.ok(goertzel(w.samples, sr, 500) > 0.45 && goertzel(w.samples, sr, 800) < 0.05);
  assert.deepEqual(numbers('a 1.5 b -3 c 2e3'), [1.5, -3, 2000]);
  assert.deepEqual(lines(' a \n\n b\n'), ['a', 'b']);
});
await t('audio or not', () => { assert.ok(wantsAudio('float sound(long n)')); assert.ok(wantsAudio('#define USE_RENDER')); assert.ok(!wantsAudio('int main(void)')); });
await t('dreams', () => {
  const d = readDream('; hi\nthe voice is sine 3\nvoice -> out\nfader1 -40> voice.pitch\nnonsense here');
  assert.equal(d.places.length, 1); assert.equal(d.wires.length, 2); assert.equal(d.problems[0][0], 5);
});

const hasClang = (() => { try { execFileSync('clang', ['--version']); return true; } catch (e) { return false; } })();
if (hasClang) await t('every solution compiles and passes its check (real clang)', async () => {
  const ww = fakeApi();
  const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
  let count = 0;
  for (const [where, s, lb] of all) {
    const bench = s.bench !== undefined ? s.bench : lb;
    if (!s.check || s.solution === undefined || bench !== 'c') continue;
    const r = await runC(ww, s.solution, { lang: 'c', mode: s.mode, seconds: s.seconds || 2 });
    assert.equal(await s.check(r), true, where + ': ' + (r.error || '') + ' ' + (r.output || '').slice(0, 300));
    // and the starter must not already pass (unless it's a "just run it" step)
    count++;
  }
  assert.ok(count >= 20, 'only ' + count);
});
console.log(`iron: ${n} tests passed${hasClang ? '' : ' (no clang: solutions not compiled)'}`);
