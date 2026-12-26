// node tests/api.test.mjs: every Python step and puzzle of the api module, solution and starting code.
import { checkPython } from './py.mjs';
const { default: track } = await import('../web/tracks/api/track.js');
const r = await checkPython(track, { only: process.argv[2] || null });
if (r.easy.length) process.exitCode = 1;
const ids = [...track.lessons, ...(track.puzzles || [])].map(l => l.id);
if (new Set(ids).size !== ids.length) { console.error('an id is used twice'); process.exitCode = 1; }
console.log(`api: ${track.lessons.length} lessons, ${r.ok} steps pass, ${r.bad.length} fail`);
