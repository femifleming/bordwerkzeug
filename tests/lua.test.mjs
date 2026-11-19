// node tests/lua.test.mjs : the lua module's pure helpers, and every Lua solution run by the real
// LuaJIT (what main.swift's lua.run does) and passed through its own check.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseOutput, parseLuaError, friendlyLua, runLua, evenly } from '../web/tracks/lua/proto.js';
import track from '../web/tracks/lua/track.js';

export const LUAJIT = ['/opt/homebrew/bin/luajit', '/usr/local/bin/luajit'].find(p => fs.existsSync(p));

/** lua.run, in node */
export async function api(name, a) {
  assert.equal(name, 'lua.run');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-lua-'));
  try {
    fs.writeFileSync(path.join(d, 'main.lua'), a.code);
    const r = spawnSync(LUAJIT, ['main.lua'], { cwd: d, input: a.stdin || '', encoding: 'utf8', timeout: (a.seconds || 5) * 1000 });
    const timedOut = r.error && r.error.code === 'ETIMEDOUT';
    return { ok: r.status === 0 && !timedOut, stdout: r.stdout || '', stderr: r.stderr || '', timedOut };
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
}

let n = 0;
const t = (name, f) => { f(); n++; };

t('protocol', () => {
  const p = parseOutput('note 60 0.5\nrest 0.25\nhit kick\nhit hat 0.125\nhz 440 0.5\nat 3\nnote 62\nnote C4 1\nhello');
  assert.deepEqual(p.notes, [60, 62]);
  assert.equal(p.events[2].at, 0.75); assert.equal(p.events[3].at, 0.75); assert.equal(p.events[4].at, 0.875);
  assert.equal(p.events[5].at, 3); assert.equal(p.end, 3.25);
  assert.deepEqual(p.text, ['note C4 1', 'hello']);
  assert.equal(parseOutput('note\t60\t0.5').notes[0], 60);
});
t('errors', () => {
  const e = parseLuaError("luajit: main.lua:4: attempt to call global 'pirnt' (a nil value)\nstack traceback:\n\t[C]: in ?");
  assert.equal(e.line, 4); assert.match(e.friendly, /pirnt/);
  assert.match(friendlyLua("unexpected symbol near '/'"), /--/);
  assert.match(friendlyLua("'then' expected near '!'"), /~=/);
  assert.equal(parseLuaError('script.lua:9: boom', 'script.lua').line, 9);
});
t('evenly', () => {
  assert.ok(evenly([1, 0, 0, 1, 0, 0, 1, 0].map(Boolean)));
  assert.ok(!evenly([1, 1, 1, 0, 0, 0, 0, 0].map(Boolean)));
});

if (!LUAJIT) { console.log('no luajit: skipped running solutions'); process.exit(0); }

// every step and puzzle with a solution passes its own check
const all = [...track.lessons.flatMap(l => (l.steps || []).map((s, i) => [l.id + ' step ' + (i + 1), s])), ...(track.puzzles || []).map(p => ['puzzle ' + p.id, p])];
let solved = 0;
for (const [name, s] of all) {
  if (s.solution === undefined || !s.check) continue;
  const r = await runLua(api, s.solution, { stdin: s.stdin });
  const v = await s.check(r, {});
  assert.equal(v, true, `${name}: ${v} | ${r.error || ''} | ${String(r.output).slice(0, 200)}`);
  // and the starter code does NOT pass already (so each step asks for something)
  if (s.code !== undefined && s.code !== s.solution && !s.quiz && !/^print\("hello/.test(s.code)) {
    const r0 = await runLua(api, s.code);
    assert.notEqual(await s.check(r0, {}), true, name + ': the starter already passes');
  }
  solved++;
}
// the playground starter runs
const pg = await runLua(api, track.playground.starter);
assert.ok(pg.ok && pg.sounding > 10, 'playground starter: ' + pg.error);
// the error path really comes from LuaJIT
const bad = await runLua(api, 'local x = 1\nfor i = 1, 3 do\n  print(i)\n');
assert.equal(bad.ok, false); assert.equal(bad.line, 4); assert.match(bad.error, /line 2/);
console.log(`lua: ${n} pure tests, ${solved} solutions pass their checks`);
