import { checkPython } from './py.mjs';
import track from '../web/tracks/agents/track.js';
const base = {};
const r = await checkPython(track, { base });
if (r.easy.length) process.exitCode = 1;
for (const t of track.tests) if (await t.run() !== true) { console.error('failed: ' + t.name); process.exitCode = 1; }
console.log(`agents: ${track.lessons.length} lessons, ${r.ok} python steps pass, ${r.bad.length} fail, ${r.skipped} skipped`);
