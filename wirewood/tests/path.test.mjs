// The route (web/core/path.js): every chapter of every module is on it once, and nothing leans on something later.
import assert from 'node:assert';
globalThis.document ??= { createElement: () => ({ setAttribute() {}, append() {}, style: { setProperty() {} }, addEventListener() {}, classList: { add() {}, toggle() {} } }), querySelector: () => null, createTextNode: () => ({}), addEventListener() {} };
globalThis.window ??= globalThis; globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { TRACKS } = await import('../web/tracks/index.js'), { faults, route, stopsOf, chapters } = await import('../web/core/path.js');
const tracks = [], broken = [];
for (const id of TRACKS) { try { tracks.push((await import(`../web/tracks/${id}/track.js`)).default); } catch (e) { broken.push(`${id}: ${e.message}`); } }
assert.deepEqual(broken, [], 'every module loads'); 
assert.deepEqual(faults(tracks), [], 'the route has no faults');
const stops = stopsOf(route(tracks)), all = stops.flatMap(s => s.lessons.map(l => s.id + '/' + l.id));
assert.equal(new Set(all).size, all.length, 'no lesson is on the route twice');
assert.equal(all.length, tracks.reduce((n, t) => n + t.lessons.length, 0), 'every lesson is on the route');
for (const t of tracks) { assert.equal(new Set(t.lessons.map(l => l.id)).size, t.lessons.length, t.id + ': lesson ids are unique'); for (const c of chapters(t).slice(1)) assert(c.name && c.note, `${t.id}: chapter ${c.n} has a name and a note`); }
console.log(`the route: ${tracks.length} modules, ${stops.length} stops, ${all.length} lessons`);
