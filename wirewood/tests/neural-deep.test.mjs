// node tests/neural-deep.test.mjs: every step of neural's deep chapter. Lab solutions pass their check and the
// starting code doesn't; the int8 step is compiled with cc when there is one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import deep, { hiddenSum } from '../web/tracks/neural/lessons-deep.js';
import { runLab } from '../web/tracks/neural/nn.js';

let bad = 0, n = 0;
const say = (ok, what) => { n++; if (!ok) { bad++; console.log('FAIL', what); } };
let cc = true;
try { execFileSync('cc', ['--version'], { stdio: 'ignore' }); } catch (e) { cc = false; }
const dir = mkdtempSync(join(tmpdir(), 'neural-deep-'));
const runC = code => {
  writeFileSync(join(dir, 'main.c'), code);
  try { execFileSync('cc', ['-std=c11', '-o', join(dir, 'a'), join(dir, 'main.c'), '-lm'], { stdio: 'pipe' }); }
  catch (e) { return { ok: false, stage: 'compile' }; }
  return { ok: true, stage: 'run', stdout: execFileSync(join(dir, 'a')).toString() };
};
assert.ok(hiddenSum() > 0);
for (const l of deep) for (const [i, s] of l.steps.entries()) {
  if (!s.check) continue;
  const c = (s.lang || l.lang) === 'c';
  if (c && !cc) continue;
  const run = code => (c ? runC(code) : runLab(code));
  const good = s.check(run(s.solution));
  say(good === true, `${l.id} step ${i + 1}: solution says ${good}`);
  say(s.check(run(s.code)) !== true, `${l.id} step ${i + 1}: the starting code passes`);
}
rmSync(dir, { recursive: true, force: true });
console.log(bad ? `${bad} of ${n} failed` : `all ${n} good`);
process.exit(bad ? 1 : 0);
