// node tests/pixels.test.mjs : pixels' pure logic, every JavaScript solution through its check
// (and every starter must not pass already), every C solution through the real clang, and the
// JavaScript port of dream.c against dream.c itself.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash, smooth, rand, guard, runProgram, parseFrames, dreamFrame, runOledC, count, px, diff, W, H } from '../web/tracks/pixels/pix.js';
import track from '../web/tracks/pixels/track.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '../web');
const api = async (name, a) => {
  assert.equal(name, 'c.run');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-pix-'));
  try {
    fs.writeFileSync(path.join(d, 'main.c'), a.code);
    const inc = (a.includes || []).flatMap(i => ['-I', path.join(web, i)]);
    const c = spawnSync('clang', [...inc, '-O2', '-I', path.join(web, 'examples/c'), '-o', path.join(d, 'prog'), path.join(d, 'main.c'), '-std=c11', '-lm'], { encoding: 'utf8' });
    if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
    const r = spawnSync(path.join(d, 'prog'), [], { cwd: d, encoding: 'utf8', timeout: 10000, maxBuffer: 1 << 24 });
    return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status, timedOut: !!r.error };
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
};

let n = 0;
const t = async (name, f) => { await f(); n++; console.log('ok  ', name); };

await t('hash is steady, rand and smooth stay in 0..1', () => {
  assert.equal(hash(1, 2, 3), hash(1, 2, 3));
  assert.notEqual(hash(1, 2, 3), hash(1, 2, 4));
  for (let i = 0; i < 200; i++) { const r = rand(i, 3), s = smooth(i / 7.3, 2); assert.ok(r >= 0 && r < 1 && s >= 0 && s <= 1); }
  assert.ok(Math.abs(smooth(5, 1) - rand(5, 1)) < 1e-12);
});
await t('guard counts loops but leaves strings and comments alone', () => {
  const g = guard('// for (x) {\nlet s = "while (1) {"\nfor (let i = 0; i < 3; i++) {\n}');
  assert.equal((g.match(/__g\.n/g) || []).length, 1);
  const r = runProgram('function draw(screen, frame) {\n  for (;;) {\n  }\n}', { frames: 2 });
  assert.ok(!r.ok && /round and round/.test(r.error));
});
await t('errors come back with their line', () => {
  const r = runProgram('function draw(screen, frame) {\n  set(1, 1, nope)\n}', { frames: 1 });
  assert.ok(!r.ok && /nope/.test(r.error)); assert.equal(r.line, 2);
});
await t('frames parse: hex rows with a byte count, and P2', () => {
  const p = parseFrames('hello\nF 8192\n' + ('0'.repeat(127) + 'a\n').repeat(64) + 'F 4096\n' + 'f'.repeat(128).concat('\n').repeat(64));
  assert.equal(p.frames.length, 2); assert.equal(px(p.frames[0], 127, 5), 10); assert.equal(p.bytes, 4096);
});
await t('the reference dream looks like the dream', () => {
  const f = dreamFrame(70000);
  assert.ok(count(f, v => v === 11, 0, 29, W - 1, 30) > 10, 'lit windows');
  assert.equal(count(dreamFrame(0)), 0, 'fades in from black');
  assert.ok(count(dreamFrame(200000), v => v > 0, 0, 0, W - 1, 19) > 0, 'stars at night');
});

await t('the raindrop step passes when two of its drops land just off the glass', async () => {
  const s = track.lessons.find(l => l.id === 'weather').steps[0], random = Math.random, xs = [.999, .999, .5];
  try { Math.random = () => xs.shift() ?? .5; assert.equal(await s.check(runProgram(s.solution, { frames: s.frames })), true); }
  finally { Math.random = random; }
});
await t('every JavaScript solution passes its check, and no starter does', async () => {
  const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, s.bench !== undefined ? s.bench : l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
  let k = 0;
  for (const [where, s, bench] of all) {
    if (!s.check || s.solution === undefined || bench !== 'oled') continue;
    const r = runProgram(s.solution, { frames: s.frames || 60 });
    assert.equal(await s.check(r), true, where + ': ' + (r.error || ''));
    if (s.code !== undefined && s.code !== s.solution) {
      const q = runProgram(s.code, { frames: s.frames || 60 });
      assert.notEqual(await s.check(q), true, where + ': the starter already passes');
    }
    k++;
  }
  console.log('     ', k, 'JS steps');
  assert.ok(k >= 25);
});

const hasClang = (() => { try { execFileSync('clang', ['--version']); return true; } catch (e) { return false; } })();
if (hasClang) {
  await t('every C solution compiles and passes (real clang), no starter does', async () => {
    const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, s.bench !== undefined ? s.bench : l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
    let k = 0;
    for (const [where, s, bench] of all) {
      if (!s.check || s.solution === undefined || bench !== 'oledc') continue;
      const r = await runOledC(api, s.solution);
      assert.equal(await s.check(r), true, where + ': ' + (r.error || '') + ' ' + String(r.output).slice(0, 300));
      const q = await runOledC(api, s.code);
      assert.notEqual(await s.check(q), true, where + ': the starter already passes');
      k++;
    }
    console.log('     ', k, 'C steps');
  });
  await t('the JavaScript dream is dream.c, pixel for pixel', async () => {
    const src = fs.readFileSync(path.join(web, 'tracks/pixels/dreamc.js'), 'utf8').replace(/^[^`]*`/, '').replace(/`;\s*$/, '');
    const main = `\n#include "oled.h"\nint main(void){ static uint8_t band[1024]; static uint8_t fb[64][128];\n  for (uint32_t k = 0; k < 20; k++) { uint32_t ms = k * 12345 + (k > 10 ? 400000 : 0);\n    for (uint8_t i = 0; i < 8; i++) { dream_band(ms, i, band); memcpy(fb[i * 8], band, sizeof band); } show(fb); } return 0; }\n`;
    const r = await runOledC(api, src + main);
    assert.equal(r.frames.length, 20, r.error || r.output);
    for (let k = 0; k < 20; k++) assert.equal(diff(r.frames[k], dreamFrame(k * 12345 + (k > 10 ? 400000 : 0))), 0, 'frame ' + k);
  });
}
console.log(`pixels: ${n} tests passed${hasClang ? '' : ' (no clang: C not compiled)'}`);
