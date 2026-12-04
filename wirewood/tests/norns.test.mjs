// node tests/norns.test.mjs : the OLED interpreter, the harness (run by the real LuaJIT through a
// fake lua.start / lua.send / lua.stop), and every norns solution passed through its own check,
// including the C matron steps (clang + LuaJIT's library, like c.run with lua: true).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Oled, stats, rowLit, glyph } from '../web/tracks/norns/oled.js';
import { Session, runScript, runMatron } from '../web/tracks/norns/session.js';
import track from '../web/tracks/norns/track.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '../web');
const LUAJIT = ['/opt/homebrew/bin/luajit', '/usr/local/bin/luajit'].find(p => fs.existsSync(p));
const LUAINC = ['/opt/homebrew/include/luajit-2.1', '/usr/local/include/luajit-2.1'].find(p => fs.existsSync(p + '/lua.h'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** what main.swift does for lua.start / lua.send / lua.stop and c.run (lua: true), in node */
const sessions = new Map();
let nextId = 1;
async function api(name, a) {
  if (name === 'lua.start') {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-norns-'));
    fs.writeFileSync(path.join(d, 'script.lua'), a.code);
    fs.copyFileSync(path.join(web, a.harness), path.join(d, 'harness.lua'));
    const p = spawn(LUAJIT, ['harness.lua', 'script.lua'], { cwd: d });
    const s = { p, d, out: '', err: '', alive: true };
    p.stdout.on('data', b => { s.out += b; }); p.stderr.on('data', b => { s.err += b; });
    p.on('exit', () => { s.alive = false; });
    const id = String(nextId++); sessions.set(id, s);
    await sleep(a.wait || 60);
    const r = { ok: true, id, out: s.out, err: s.err, alive: s.alive }; s.out = ''; s.err = '';
    return r;
  }
  if (name === 'lua.send') {
    const s = sessions.get(a.id);
    if (!s) return { ok: false, errors: 'that Lua session has ended' };
    if (a.lines.length && s.alive) s.p.stdin.write(a.lines.join('\n') + '\n');
    await sleep(Math.min(500, a.wait || 15));
    const r = { ok: true, out: s.out, err: s.err, alive: s.alive }; s.out = ''; s.err = '';
    return r;
  }
  if (name === 'lua.stop') {
    const s = sessions.get(a.id); sessions.delete(a.id);
    if (s) { s.p.kill(); fs.rmSync(s.d, { recursive: true, force: true }); }
    return { ok: true };
  }
  if (name === 'c.run') {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-matron-'));
    try {
      fs.writeFileSync(path.join(d, 'main.c'), a.code);
      const c = spawnSync('clang', ['-O2', '-o', path.join(d, 'prog'), path.join(d, 'main.c'), '-I', LUAINC, '-L', path.join(LUAINC, '../../lib'), '-lluajit-5.1', '-std=c11', '-lm'], { encoding: 'utf8' });
      if (c.status !== 0) return { ok: false, stage: 'compile', errors: c.stderr };
      const r = spawnSync(path.join(d, 'prog'), [], { cwd: d, encoding: 'utf8', timeout: 10000 });
      return { ok: r.status === 0, stage: 'run', stdout: r.stdout, stderr: r.stderr, status: r.status };
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  }
  throw new Error('unexpected api ' + name);
}

// ---- the OLED, without Lua
{
  const o = new Oled();
  for (const l of ['clear', 'level 15', 'rect 0 0 128 64', 'stroke', 'level 4', 'rect 10 10 5 5', 'fill', 'move 20 40', 'text HI', 'update']) o.cmd(l);
  assert.equal(rowLit(o.front, 0), 128);
  assert.equal(o.front[12 * 128 + 12], 4);
  assert.deepEqual(o.shown.texts.map(t => t.s), ['HI']);
  assert.ok(stats(o.front).levels === 2);
  assert.equal(glyph('a').length, 5);
  const p = new Oled(); ['level 9', 'move 0 0', 'line 10 0', 'line 10 10', 'line 0 10', 'fill', 'update'].forEach(l => p.cmd(l));
  assert.ok(stats(p.front).lit >= 90, 'polygon fill');
}

if (!LUAJIT) { console.log('no luajit: skipped'); process.exit(0); }

// ---- the harness, through a session
{
  const s = new Session(api);
  const r = await runScript(s, "engine.name = 'PolyPerc'\nlocal n = 0\nfunction init() params:add_number('n', 'n', 0, 9, 3) clock.run(function() while true do clock.sleep(0.5) engine.hz(100) end end) end\nfunction enc(i, d) params:delta('n', d) redraw() end\nfunction redraw() screen.clear() screen.move(0, 8) screen.text(params:get('n')) screen.update() end\n", { events: [['enc 1 4'], ['tick 2000'], ['enc 1 9']] });
  await s.stop();
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.snaps.map(x => x.texts[0]), ['3', '7', '7', '9']);
  assert.equal(r.snaps[2].sounds.length, 4);
  assert.equal(r.engine, 'PolyPerc');
}

// ---- every solution passes its check; starters don't
const all = [...track.lessons.flatMap(l => (l.steps || []).map((s, i) => [l, l.id + ' step ' + (i + 1), s])), ...(track.puzzles || []).map(p => [p, 'puzzle ' + p.id, p])];
let solved = 0;
async function attempt(bench, src, s) {
  if (bench === 'matron') return runMatron(api, src);
  const ses = new Session(api);
  try { return await runScript(ses, src, s); } finally { await ses.stop(); }
}
for (const [l, name, s] of all) {
  if (s.solution === undefined || !s.check) continue;
  const bench = s.bench !== undefined ? s.bench : l.bench;
  const r = await attempt(bench, s.solution, s);
  const v = await s.check(r, {});
  assert.equal(v, true, `${name}: ${v} | ${r.error || ''} | ${String(r.output || r.errors || '').slice(0, 300)}`);
  if (s.code) { const r0 = await attempt(bench, s.code, s); assert.notEqual(await s.check(r0, {}), true, name + ': the starter already passes'); }
  solved++;
}
// the playground and the lesson-1 demo run without errors
for (const [what, src] of [['playground', track.playground.starter], ['demo', track.lessons[0].steps[0].demo]]) {
  const ses = new Session(api);
  const r = await runScript(ses, src, { events: [['tick 1000', 'enc 2 1', 'key 3 1', 'key 3 0', 'enc 1 3', 'tick 500']] });
  await ses.stop();
  assert.equal(r.ok, true, what + ': ' + r.error);
  assert.ok(stats(r.screen).lit > 20, what + ' draws');
}
console.log(`norns: oled + harness ok, ${solved} solutions pass their checks`);
