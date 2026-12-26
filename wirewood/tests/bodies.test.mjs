// node tests/bodies.test.mjs : bodies' physics helpers, and every lesson and puzzle: each JavaScript
// solution run through runBody and its own check (and each starter must NOT pass yet), each C solution
// through the real clang, the Pluckbox recipe through plug's test rig. Never builds a plug-in.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBody, analyse, pitch, rmsAt, brightAt, goertzel, strongest, lowest, rng, describe } from '../web/tracks/bodies/phys.js';
import * as K from '../web/tracks/bodies/codes.js';
import { runC } from '../web/tracks/iron/cbench.js';
import { parseRecipe, rigSource } from '../web/tracks/plug/examples.js';
import track from '../web/tracks/bodies/track.js';
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };   // ms of work: the clock would also count waiting for the other tests

const here = path.dirname(fileURLToPath(import.meta.url));
const inc = path.join(here, '../web/examples/c');
/** what the app's c.run does, in node */
const ww = { async api(name, a) {
  assert.equal(name, 'c.run');
  const cpp = a.lang === 'cpp', audio = a.mode === 'audio', secs = Math.min(30, a.seconds || 2);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-bodies-'));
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
} };

let n = 0;
const t = async (name, f) => { const t0 = Date.now(); await f(); n++; if (process.env.VERBOSE) console.log('  ' + name, Date.now() - t0, 'ms'); };
const SR = 48000;
const sine = (f, s = 1, a = 0.5) => Float32Array.from({ length: Math.round(SR * s) }, (_, i) => a * Math.sin(2 * Math.PI * f * i / SR));

await t('repeatable randomness', () => {
  const a = rng(1), b = rng(1);
  for (let i = 0; i < 10; i++) assert.equal(a(), b());
  const x = runBody('print(Math.random())').output, y = runBody('print(Math.random())').output;
  assert.equal(x, y);
});
await t('listening: pitch, loudness, brightness, one frequency', () => {
  for (const f of [55, 110, 220, 440, 1100, 2000]) assert.ok(Math.abs(pitch(sine(f)) - f) < f * 0.003, 'pitch ' + f + ' -> ' + pitch(sine(f)));
  assert.ok(Math.abs(rmsAt(sine(100), SR) - 0.3536) < 0.001);
  assert.ok(brightAt(sine(2000)) > 4 * brightAt(sine(200)));
  assert.ok(goertzel(sine(500), SR, 500) > 0.45 && goertzel(sine(500), SR, 800) < 0.02);
  assert.equal(strongest(sine(321), SR, 200, 500, 0, 0.5, 4), 321);
  assert.equal(pitch(new Float32Array(48000)), 0);
});
await t('analyse sees blow-ups and silence', () => {
  assert.ok(analyse(Float32Array.of(0, 1, NaN)).blew);
  assert.ok(analyse(Float32Array.of(0, 1e6)).blew);
  assert.ok(analyse(new Float32Array(100)).silent);
  assert.match(describe(analyse(sine(220))), /220/);
});
await t('runBody: words, pictures, errors with lines', () => {
  const r = runBody('let a = [1, 2]\nshow(a)\nshow(0.5)\nshow(new Float32Array(9), 3)\nshow(a, "ring")\nsound(n => 0.1, 0.1)\nprint("x", a)');
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.shapes.map(s => s.kind), ['line', 'mass', 'grid', 'line']);
  assert.equal(r.shapes[2].w, 3); assert.equal(r.shapes[3].w, 'ring');
  assert.equal(r.samples.length, 4800); assert.equal(r.output, 'x [1, 2]');
  const e = runBody('let a = 1\n\nprint(nope)');
  assert.equal(e.ok, false); assert.equal(e.line, 3); assert.match(e.error, /nope/);
  const loop = runBody('while (true) {}', { limit: 1e5 });
  assert.match(loop.error, /round and round/);
  let many = 0; runBody('for (let i = 0; i < 4000; i++) show([i])').shapes.forEach(() => many++);
  assert.equal(many, 1500);
});
await t('the physics: Euler blows up, the mesh has its Courant limit, the jawari buzzes', () => {
  assert.ok(runBody(K.EULER).info.blew);
  assert.ok(!runBody(K.EULER_FIXED).info.blew);
  assert.ok(!runBody(K.DRUM_EDGE).info.blew);
  assert.ok(runBody(K.DRUM.replace('let c2 = 0.03 ', 'let c2 = 0.51 ')).info.blew);
  const low = lowest(runBody(K.DRUM).samples), slack = lowest(runBody(K.DRUM_LOW).samples), heavy = lowest(runBody(K.DRUM_SYAHI).samples);
  assert.ok(slack < 0.8 * low && heavy < 0.85 * low, [low, slack, heavy].join(' '));
  const plain = brightAt(runBody(K.JAWARI).samples, SR, 0.05, 0.8), buzz = brightAt(runBody(K.JAWARI_SOL).samples, SR, 0.05, 0.8);
  assert.ok(buzz > 1.3 * plain, [plain, buzz].join(' '));
});
await t('the playground plays and stays in bounds', () => {
  const r = runBody(K.PLAYGROUND);
  assert.ok(r.ok, r.error);
  assert.ok(!r.info.blew && r.info.rms > 0.01 && r.info.peak < 3, JSON.stringify(r.info));
});

// every step and puzzle
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, s.bench !== undefined ? s.bench : l.bench])),
  ...track.puzzles.map(p => [p.id, p, p.bench])];
const counts = { body: 0, c: 0, rig: 0, quiz: 0 };
await t('every JavaScript solution passes its check; no starter passes before you change it', async () => {
  for (const [where, s, bench] of all) {
    if (s.quiz) { counts.quiz++; assert.ok(s.quiz.answer < s.quiz.options.length, where); }
    if (!s.check || bench !== 'body') continue;
    assert.ok(s.solution !== undefined, where + ': no solution');
    const t0 = cpu();
    const r = runBody(s.solution);
    assert.equal(await s.check(r, {}), true, where + ': ' + (r.error || '') + ' ' + JSON.stringify(r.info));
    const ms = cpu() - t0;
    assert.ok(ms < 4000, where + ' is slow: ' + ms + ' ms');
    if (s.code !== undefined && s.code !== s.solution) {
      const v = await s.check(runBody(s.code), {});
      assert.notEqual(v, true, where + ': the starter already passes');
      assert.equal(typeof v, 'string', where);
    }
    counts.body++;
  }
  assert.ok(counts.body >= 25, 'only ' + counts.body);
});

const hasClang = (() => { try { execFileSync('clang', ['--version']); return true; } catch (e) { return false; } })();
if (hasClang) await t('every C solution compiles and passes (real clang); Pluckbox passes in the test rig', async () => {
  for (const [where, s, bench] of all) {
    if (!s.check || (bench !== 'c' && bench !== 'rig')) continue;
    const go = async src => {
      if (bench === 'c') return runC(ww, src, { lang: 'c', mode: s.mode, seconds: s.seconds || 2 });
      const recipe = parseRecipe(src);
      assert.equal(recipe.problems.length, 0, where + ': ' + JSON.stringify(recipe.problems));
      return { ...(await runC(ww, rigSource(recipe), { lang: 'cpp', mode: s.mode, seconds: s.seconds || 2 })), recipe };
    };
    const r = await go(s.solution);
    assert.equal(await s.check(r, {}), true, where + ': ' + (r.error || '') + ' ' + String(r.errors || r.output || '').slice(0, 400));
    if (s.code !== undefined && s.code !== s.solution) assert.notEqual(await s.check(await go(s.code), {}), true, where + ': the starter already passes');
    counts[bench]++;
  }
  assert.ok(counts.c >= 3 && counts.rig >= 1, JSON.stringify(counts));
});
await t('the build step never runs a check (no plug-in builds in the self-test)', () => {
  const build = track.lessons.find(l => l.id === 'real').steps.find(s => /build the real plug-in/.test(s.task || ''));
  assert.ok(build && !build.check && build.solution === undefined);
});
await t('the track is shaped right', () => {
  assert.equal(track.id, 'bodies');
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 6);
  for (const l of track.lessons) assert.ok(l.steps.length >= 3 && l.steps.length <= 7, l.id);
  assert.ok(new Set(track.puzzles.map(p => p.id)).size === track.puzzles.length && track.puzzles.every(p => p.id.startsWith('bodies-')));
  const words = JSON.stringify(track).toLowerCase();
  assert.ok(!/python/.test(words), 'no Python');
});
console.log(`bodies: ${n} tests passed (${counts.body} JS checks, ${counts.c} C, ${counts.rig} rig, ${counts.quiz} quizzes)${hasClang ? '' : ' (no clang: C not compiled)'}`);
