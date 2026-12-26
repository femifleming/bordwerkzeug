// node tests/serve.test.mjs: every Python step's answer passes and its starting code does not.
import assert from 'node:assert/strict';
import { checkPython } from './py.mjs';
const { default: track } = await import('../web/tracks/serve/track.js');

const r = await checkPython(track);
assert.deepEqual([...r.bad, ...r.easy], []);
console.log(`serve: ${track.lessons.length} lessons, ${r.ok} python steps pass, ${r.skipped} skipped`);
