// node tests/norns-deep.test.mjs : the deep chapter's steps on the real LuaJIT harness:
// every solution passes its check and no starting code does.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Session, runScript } from '../web/tracks/norns/session.js';
import deep from '../web/tracks/norns/lessons-deep.js';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web');
const LUAJIT = ['/opt/homebrew/bin/luajit', '/usr/local/bin/luajit'].find(p => fs.existsSync(p));
if (!LUAJIT) { console.log('no luajit: skipped'); process.exit(0); }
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
  throw new Error('unexpected api ' + name);
}

let bad = 0, n = 0;
const s = new Session(api);
for (const l of deep) for (const [i, step] of l.steps.entries()) {
  if (!step.check) continue;
  for (const [what, code] of [['solution', step.solution], ['starter', step.code]]) {
    const good = step.check(await runScript(s, code, step));
    await s.stop(); n++;
    if (what === 'solution' ? good !== true : good === true) { bad++; console.log('FAIL', l.id, i + 1, what, good); }
  }
}
console.log(bad ? `${bad} of ${n} failed` : `all ${n} good`);
process.exit(bad ? 1 : 0);
