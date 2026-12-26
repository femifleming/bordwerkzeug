// node tests/infra.test.mjs: every Python step, and the steps whose editor is a file.
import assert from 'node:assert/strict';
import { checkPython, python, has } from './py.mjs';
const { default: track } = await import('../web/tracks/infra/track.js');
const { withFile } = await import('../web/tracks/infra/lib.js');

const r = await checkPython(track);
let files = 0; const bad = [], easy = [];
if (has()) for (const l of track.lessons) for (const [i, s] of l.steps.entries()) {
  if (s.bench !== 'file') continue;
  const at = async code => { const w = withFile(s, code), res = await python(null, w.py); return { v: s.check(res), res }; };
  const a = await at(s.solution); files++;
  if (a.v !== true) bad.push(`${l.id} step ${i + 1}: ${a.v} | ${a.res.error || ''}`);
  if ((await at(s.code)).v === true) easy.push(`${l.id} step ${i + 1}`);
}
if (easy.length) console.log('the starting code already passes in: ' + easy.join(', '));
assert.deepEqual([...bad, ...easy, ...r.easy], []);
console.log(`infra: ${track.lessons.length} lessons, ${r.ok} python steps and ${files} file steps pass`);
