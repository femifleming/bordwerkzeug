// node tests/orca.test.mjs: the Orca engine behaves like Hundred Rabbits' Orca.
import assert from 'node:assert/strict';
import { Orca, simulate, transpose, noteName, makeRandom, about } from '../web/tracks/orca/engine.js';
import * as P from '../web/tracks/orca/parts.js';

let n = 0;
const test = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name); throw e; } };
const at = (grid, x, y) => grid.split('\n')[y][x];

test('transpose: Orca note letters', () => {
  assert.equal(transpose('C', 3), 60);
  assert.equal(transpose('c', 3), 61);
  assert.equal(transpose('E', 3), 64);
  assert.equal(transpose('e', 3), 65);          // lowercase e is F: there's no E#
  assert.equal(transpose('H', 3), 69);          // past G the letters climb the white keys: H is A
  assert.equal(transpose('J', 3), 72);          // J is the next C
  assert.equal(transpose('5', 3), null);
  assert.equal(noteName(60), 'C4');
});

test('D bangs every mod frames, the bang lasts one frame', () => {
  const o = new Orca(4, 3).load('D4');
  const seen = [];
  for (let f = 0; f < 9; f++) { o.run(); seen.push(o.glyphAt(0, 1)); }
  assert.deepEqual(seen.join(''), '*...*...*');
});

test('2D4 bangs every 8 frames; D1 every frame', () => {
  const r = simulate('2D4', 17, { w: 4, h: 3 });
  const bangs = r.grids.slice(1).map((g, f) => at(g, 1, 1) === '*' ? f : -1).filter(f => f >= 0);
  assert.deepEqual(bangs, [0, 8, 16]);
  const r1 = simulate('D1', 4, { w: 3, h: 3 });
  assert.ok(r1.grids.slice(1).every(g => at(g, 0, 1) === '*'));
});

test(': plays when banged', () => {
  const r = simulate('D4...\n.:03C', 9, { w: 8, h: 3 });
  assert.deepEqual(r.notes.map(x => [x.frame, x.channel, x.midi, x.velocity, x.length]), [[0, 0, 60, 15, 1], [4, 0, 60, 15, 1], [8, 0, 60, 15, 1]]);
});

test(': needs a letter for its note, and velocity/length inlets', () => {
  assert.equal(simulate('D4...\n.:035', 5, { w: 6, h: 3 }).notes.length, 0);
  const r = simulate('D4.....\n.:13E84', 1, { w: 8, h: 3 });
  assert.deepEqual([r.notes[0].channel, r.notes[0].midi, r.notes[0].velocity, r.notes[0].length], [1, 64, 8, 4]);
});

test('C counts', () => {
  const o = new Orca(4, 3).load('C4');
  const seen = [];
  for (let f = 0; f < 6; f++) { o.run(); seen.push(o.glyphAt(0, 1)); }
  assert.equal(seen.join(''), '012301');
  const r = simulate('2C4', 8, { w: 4, h: 3 });
  assert.equal(r.grids.slice(1).map(g => at(g, 1, 1)).join(''), '00112233');
});

test('A M B do arithmetic in base 36, and the right inlet sets the case', () => {
  assert.equal(at(simulate('3A4', 1, { w: 4, h: 3 }).final, 1, 1), '7');
  assert.equal(at(simulate('8A5', 1, { w: 4, h: 3 }).final, 1, 1), 'd');
  assert.equal(at(simulate('1AB', 1, { w: 4, h: 3 }).final, 1, 1), 'C');
  assert.equal(at(simulate('3M4', 1, { w: 4, h: 3 }).final, 1, 1), 'c');
  assert.equal(at(simulate('3B8', 1, { w: 4, h: 3 }).final, 1, 1), '5');
  assert.equal(at(simulate('8B3', 1, { w: 4, h: 3 }).final, 1, 1), '5');
});

test('T reads its track and locks it (the E in it does not walk away)', () => {
  const grid = '.4C4.....\nD4.4TCEGa\n.:03.....';
  const r = simulate(grid, 16, { w: 10, h: 4 });
  assert.deepEqual(r.notes.map(x => noteName(x.midi)), ['C4', 'E4', 'G4', 'A#4']);
  assert.equal(r.final.split('\n')[1].slice(5, 9), 'CEGa');
});

test('E moves east and explodes at the wall; lowercase e waits for a bang', () => {
  const o = new Orca(3, 1).load('E..');
  o.run(); assert.equal(o.toString(), '.E.');
  o.run(); assert.equal(o.toString(), '..E');
  o.run(); assert.equal(o.toString(), '..*');
  o.run(); assert.equal(o.toString(), '...');
  const p = new Orca(3, 1).load('e..');
  p.run(); p.run(); assert.equal(p.toString(), 'e..');
  const q = new Orca(4, 2).load('D1..\n.e..');
  q.run(); assert.equal(q.toString(), 'D1..\n*.e.');
  const lone = new Orca(3, 1).load('*e.');               // a bang to the left has vanished before e looks
  lone.run(); assert.equal(lone.toString(), '.e.');
});

test('V writes then reads in the same frame; a read above the write gets nothing', () => {
  assert.equal(at(simulate('aV5\n.Va', 1, { w: 3, h: 3 }).final, 1, 2), '5');
  assert.equal(at(simulate('.Va\n...\naV5', 1, { w: 3, h: 3 }).final, 1, 1), '.');
  const k = simulate('aV5.bV7\n.....\n2Kab.', 1, { w: 7, h: 4 }).final;
  assert.equal(at(k, 2, 3) + at(k, 3, 3), '57');
});

test('R is seeded: the same seed gives the same grid, values stay in range', () => {
  const a = simulate('D1....\n.R4...', 50, { w: 6, h: 3, seed: 7 }), b = simulate('D1....\n.R4...', 50, { w: 6, h: 3, seed: 7 });
  assert.deepEqual(a.grids, b.grids);
  const vals = simulate('1R4', 60, { w: 4, h: 3 }).grids.slice(1).map(g => at(g, 1, 1));
  assert.ok(vals.every(v => '123'.includes(v)), vals.join(''));
  assert.ok(new Set(vals).size === 3);
  const r = makeRandom(3); assert.ok(r() >= 0 && r() < 1);
});

test('U spreads hits evenly', () => {
  const r = simulate('3U8', 8, { w: 4, h: 3 });
  const hits = r.grids.slice(1).map(g => at(g, 1, 1) === '*' ? 'x' : '.').join('');
  assert.equal(hits.split('x').length - 1, 3);
});

test('# halts the rest of the line', () => {
  const r = simulate('#D4...\n......', 4, { w: 6, h: 2 });
  assert.ok(r.grids.every(g => !g.includes('*')));
  const r2 = simulate('#.#D4\n.....', 1, { w: 5, h: 2 });
  assert.equal(at(r2.final, 3, 1), '*');
});

test('O reads at an offset, G writes, X writes one cell', () => {
  assert.equal(at(simulate('20O..7', 1, { w: 6, h: 2 }).final, 2, 1), '7');
  const g = simulate('113G123', 1, { w: 8, h: 4 }).final;
  assert.equal(g.split('\n')[2].slice(4, 7), '123');
  assert.equal(at(simulate('11X5', 1, { w: 5, h: 4 }).final, 3, 2), '5');
});

test('I increments the cell below, F compares, L picks the lesser, Z glides', () => {
  const o = new Orca(4, 2).load('1I4\n.0');
  const seen = []; for (let i = 0; i < 5; i++) { o.run(); seen.push(o.glyphAt(1, 1)); }
  assert.equal(seen.join(''), '12301');
  assert.equal(at(simulate('3F3', 1, { w: 3, h: 2 }).final, 1, 1), '*');
  assert.equal(at(simulate('3F4', 1, { w: 3, h: 2 }).final, 1, 1), '.');
  assert.equal(at(simulate('7L4', 1, { w: 3, h: 2 }).final, 1, 1), '4');
  const z = new Orca(3, 2).load('1Z5\n.0'); z.run(); z.run(); assert.equal(z.glyphAt(1, 1), '2');
});

test('J and Y carry values; H halts; P pushes', () => {
  assert.equal(at(simulate('5\nJ\n.', 1, { w: 1, h: 3 }).final, 0, 2), '5');
  assert.equal(at(simulate('5Y.', 1, { w: 3, h: 1 }).final, 2, 0), '5');
  const h = new Orca(2, 2).load('H.\nE.'); h.run(); assert.equal(h.toString(), 'H.\nE.');
  const p = simulate('14P7\n....', 1, { w: 4, h: 2 }).final;
  assert.equal(at(p, 3, 1), '7');
});

test('a lone bang vanishes after one frame, and bangs only its neighbours', () => {
  const r = simulate('*....\n.....\n..:03C', 2, { w: 6, h: 3 });
  assert.equal(r.notes.length, 0);
  assert.equal(r.final.split('\n')[0], '......');
});

test('; and = report their messages (Pilot speaks the ; ones)', () => {
  const r = simulate('D4....\n.;04C.', 5, { w: 6, h: 2 });
  assert.deepEqual(r.udp.map(u => [u.frame, u.msg]), [[0, '04C'], [4, '04C']]);
  const o = simulate('D4....\n.=ab1.', 1, { w: 6, h: 2 });
  assert.deepEqual(o.osc.map(u => [u.path, u.msg]), [['/a', 'b1']]);
});

test('two rhythms meet at the least common multiple', () => {
  const r = simulate('D3....D4....\n.:03C..:13E.', 25, { w: 12, h: 2 });
  const a = r.notes.filter(x => x.channel === 0).map(x => x.frame), b = r.notes.filter(x => x.channel === 1).map(x => x.frame);
  assert.deepEqual(a.filter(f => b.includes(f)), [0, 12, 24]);
});

test('ports: who reads which cell (the inlet names)', () => {
  const o = new Orca(8, 3).load('.D4\n..:03C');
  o.run();
  assert.deepEqual(o.ports.get(o.indexAt(2, 0)), [2, 'D mod']);
  assert.deepEqual(o.ports.get(o.indexAt(1, 1)), [3, 'D output']);
  assert.deepEqual(o.ports.get(o.indexAt(4, 1)), [2, ': octave']);
  assert.equal(about('t').name, 'track');
});

test('clone looks ahead without changing the original', () => {
  const o = new Orca(4, 3).load('C4'); o.run();
  const c = o.clone(); c.run(); c.run();
  assert.equal(o.f, 1); assert.equal(c.f, 3);
});

test('the finished learner engine (parts.js) matches the reference, frame by frame', () => {
  const played = [];
  const code = P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI + '\nreturn { load, frame, toText }';
  const m = new Function('play', code)((c, n, l) => played.push([c, n, l]));
  const patch = '.4C4....D3......\n.D4.....*.......\n..:03C..2C8.....\n........C4......\n.1A2.....1A3....\n.3a4..Dd.......\n..d2...........';
  const ref = simulate(patch, 24, { w: 16, h: 8 });
  m.load(patch);
  for (let f = 0; f < 24; f++) { m.frame(f); assert.equal(m.toText(), ref.grids[f + 1], 'frame ' + f); }
  assert.deepEqual(played.map(p => p[1]), ref.notes.map(x => x.midi));
});

console.log(`orca: ${n} tests passed`);
