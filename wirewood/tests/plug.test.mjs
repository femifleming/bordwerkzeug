// node tests/plug.test.mjs : recipes, the test rig, and every C++ solution through the real clang++
// (same flags as the app's c.run) and its own check. Never builds a plug-in.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FUZZBOX, GLOWBOX, GLOWBOX2, parseRecipe, paramLines, rigSource, rigLine, fillPlugin } from '../web/tracks/plug/examples.js';
import { runC } from '../web/tracks/iron/cbench.js';
import track from '../web/tracks/plug/track.js';
import { runWindow, viewOf, designSize, refLayout, brokenHud, brokenFooter, sweepAll, refRaw, refHealth, refStale, refFit, refCompact, track as track_, STATUS, measure } from '../web/tracks/plug/window.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const inc = path.join(here, '../web/examples/c');
const ww = { async api(name, a) {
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
} };

let n = 0;
const t = async (name, f) => { await f(); n++; };

await t('recipes', () => {
  const f = parseRecipe(FUZZBOX);
  assert.equal(f.name, 'Fuzzbox'); assert.equal(f.kind, 'effect'); assert.equal(f.params.length, 3);
  assert.match(f.members, /^float lpL/); assert.match(f.process, /^const float drive/);
  const g = parseRecipe(GLOWBOX2);
  assert.equal(g.kind, 'synth'); assert.equal(g.params.length, 5); assert.match(g.process, /phase2/);
  assert.equal(parseRecipe('// param: x X 1 0 2\n// ---- process\n').problems.length, 1);
  assert.equal(parseRecipe('no sections').problems.length, 1);
  assert.equal(parseRecipe('// name: My Fuzz!\n// ---- process\n').name, 'MyFuzz');
  assert.equal(paramLines(f.params).split('\n')[0], '    add ("drive", "Drive", 1, 20, 4);');
});
await t('the generated Plugin.cpp has no holes left', () => {
  const tmpl = fs.readFileSync(path.join(here, '../web/examples/plugin/Plugin.cpp'), 'utf8');
  const out = fillPlugin(tmpl, FUZZBOX);
  assert.ok(!/@(PROCESS|MEMBERS|PARAMS)@/.test(out)); assert.ok(out.includes('add ("tone", "Tone", 200, 12000, 3000);'));
});
await t('rig errors map back to recipe lines', () => {
  const lines = FUZZBOX.split('\n');
  const procAt = lines.findIndex(l => /----\s*process/.test(l));
  assert.equal(rigLine(FUZZBOX, 'process', 1), procAt + 2);          // first code line after the header
  assert.equal(rigLine(FUZZBOX, 'members', 1), lines.findIndex(l => l.startsWith('float lpL')) + 1);
});

// ------------------------------------------------------------------ the window lessons (JavaScript, no clang)
await t('window maths: designSize, the reference layout sweeps clean, the broken ones don\'t', () => {
  assert.deepEqual(designSize(1280, 800), { vw: 1280, vh: 800, scale: 1 });
  assert.equal(designSize(800, 500).vw, 1280);
  assert.ok(designSize(900, 1400).vh > 1900);
  const good = (w, h) => { const o = refLayout(w, h); delete o.middle; return o; };
  assert.deepEqual(sweepAll(good), []);
  assert.ok(sweepAll(brokenHud).some(p => /hud/.test(p)));
  assert.ok(sweepAll(brokenFooter).some(p => /footer/.test(p)));
  const L = refLayout(1280, 800);
  assert.deepEqual(L.hud, { x: 310, y: 588, w: 660, h: 182 });
  assert.equal(L.map.y + L.map.h, L.hud.y - 10);                     // Neurosonde: bottomReserve = vh - hud.y + 10
  assert.equal(L.cells.length, 256);
});
await t('health: the held word changes far less than the raw one; hysteresis stops the flicker', () => {
  const raw = track_(refRaw), st = { shown: 'ok', calmSince: null }, held = track_(c => refHealth(st, c, c.t));
  assert.ok(raw.changes > 15 && held.changes <= 8, `${raw.changes} ${held.changes}`);
  let was = false; const one = track_(c => (c.age > 3 ? 's' : 'f')), two = track_(c => ((was = refStale(c.age, was)) ? 's' : 'f'));
  assert.ok(one.changes > 6 && two.changes <= 4, `${one.changes} ${two.changes}`);
  assert.equal(refFit(STATUS, 186, measure), STATUS[1]);
  assert.equal(refCompact(19123), '19.1k');
});
await t('window lessons: every solution passes its check, starters don\'t, and the bench has something to draw', async () => {
  const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
  let count = 0;
  for (const [where, s, lb] of all) {
    const bench = s.bench !== undefined ? s.bench : lb;
    if (bench !== 'window' || !s.check) continue;
    assert.ok(s.solution !== undefined, where + ': no solution');
    const r = await runWindow(s.solution, s);
    assert.equal(await s.check(r), true, where + ': ' + (r.error || '') + ' ' + r.output);
    if (s.code !== undefined) assert.notEqual(await s.check(await runWindow(s.code, s)), true, where + ': the starter already passes');
    if (!/compact/.test(where) && !where.startsWith('plug-')) assert.ok(viewOf(r), where + ': nothing to draw');
    count++;
  }
  assert.equal(count, 10);
  const bad = await runWindow('let a = 1\nlet b = 2\nnope()\n', {});
  assert.equal(bad.ok, false); assert.equal(bad.line, 3);
});

const hasClang = (() => { try { execFileSync('clang++', ['--version']); return true; } catch (e) { return false; } })();
if (hasClang) {
  await t('the rig compiles both plug-ins, and a typo is found on its own line', async () => {
    for (const rec of [FUZZBOX, GLOWBOX, GLOWBOX2]) {
      const r = await runC(ww, rigSource(rec), { lang: 'cpp' });
      assert.ok(r.samples && r.sound.rms > 0.02 && r.sound.peak <= 1, parseRecipe(rec).name + ' ' + r.error + ' ' + r.output);
    }
    const bad = FUZZBOX.replace('lpL += a *', 'lpL += aa *');
    const r = await runC(ww, rigSource(bad), { lang: 'cpp', map: (f, l) => rigLine(bad, f, l) });
    assert.equal(r.line, bad.split('\n').findIndex(l => l.includes('aa *')) + 1);
  });
  await t('every solution passes its check, and starters (mostly) don\'t', async () => {
    const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, l.bench])), ...track.puzzles.map(p => [p.id, p, p.bench])];
    let count = 0;
    for (const [where, s, lb] of all) {
      const bench = s.bench !== undefined ? s.bench : lb;
      if (!s.check || s.solution === undefined || bench === 'window' || bench === 'deep') continue;   // (window steps: tested above, without clang; deep: plug-deep.test.mjs)
      const go = async code => {
        if (bench === 'rig') { const rec = parseRecipe(code); const r = await runC(ww, rigSource(rec), { lang: 'cpp', map: (f, l) => rigLine(code, f, l) }); return { ...r, recipe: rec }; }
        return runC(ww, code, { lang: 'cpp', mode: s.mode, seconds: s.seconds || 2 });
      };
      const r = await go(s.solution);
      assert.equal(await s.check(r), true, where + ': ' + (r.error || '') + ' ' + JSON.stringify(r.sound || '') + (r.output || '').slice(0, 300));
      if (s.code !== undefined && s.code !== s.solution) assert.notEqual(await s.check(await go(s.code)), true, where + ': the starter already passes');
      count++;
    }
    assert.ok(count >= 15, 'only ' + count);
  });
}
console.log(`plug: ${n} tests passed${hasClang ? '' : ' (no clang++: nothing compiled)'}`);
