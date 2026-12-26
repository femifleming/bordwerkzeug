// node tests/orca-deep.test.mjs: the expert chapter. Solutions pass, starting code does not,
// and the pieces together match the reference engine on random patches.
import assert from 'node:assert/strict';
import { simulate } from '../web/tracks/orca/engine.js';
import * as D from '../web/tracks/orca/parts-deep.js';
import { DEEP, DEEP_NAMES } from '../web/tracks/orca/lessons-deep.js';

const NAMES = ['W', 'H', 'cells', 'index', 'inside', 'get', 'set', 'load', 'toText', 'frame', 'ops', ...DEEP_NAMES];
function run(step, code) {
  const api = { print: () => {}, play: () => {}, ...step.api };
  try {
    const body = '"use strict";\n' + (step.kit || '') + '\n' + code + '\n;return {' + NAMES.map(n => `get ${n}() { return typeof ${n} === 'undefined' ? undefined : ${n} }`).join(',') + '}';
    const fns = new Function(...Object.keys(api), body)(...Object.values(api));
    const list = step.probe(fns, { quietly: f => f(), film: () => {} });
    return list.find(t => !t.ok) || null;
  } catch (e) { return { name: 'load', why: e.stack }; }
}

let n = 0;
for (const l of DEEP) for (const [i, s] of l.steps.entries()) {
  if (!s.code) continue;
  const bad = run(s, s.solution);
  assert.equal(bad, null, `${l.id} step ${i + 1}: ${bad && bad.name + ' ' + bad.why}`);
  assert.notEqual(run(s, s.code), null, `${l.id} step ${i + 1}: the starting code passes`);
  n++;
}

// the whole engine against the reference, with every glyph but R
const full = new Function(D.grid(true) + D.LOCKS + D.FRAME + D.MOVE + D.LISTEN + D.RUNOP + D.RANDOM + D.table(D.ALL_R) + D.RECORD + 'const play = () => {}; const push = () => {};' + D.NOTEOF.replace(/^const WHITE/, 'const WHITE') + D.FUZZ.replace('PQRSTU', 'PQSTU').replace('pqrstu', 'pqstu') + 'return { record, randomPatch }')();
for (let k = 0; k < 3000; k++) {
  const p = full.randomPatch(k);
  assert.deepEqual(full.record(p, 8), simulate(p, 8, { w: 16, h: 8 }).grids, 'patch ' + k + '\n' + p);
}
assert.deepEqual(simulate(D.GOLD_PATCH, D.GOLD_FRAMES, { w: 16, h: 8 }).grids, D.GOLD_RECORD);
console.log(`orca deep: ${n} coding steps, 3000 random patches agree`);
