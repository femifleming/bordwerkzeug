// node tests/tongue.test.mjs: the little languages (web/tracks/tongue/lang.js), the machinery
// that loads your code and checks it, and every lesson's solution against its own checks.
import assert from 'node:assert/strict';
import * as L from '../web/tracks/tongue/lang.js';
import { guard } from '../web/tracks/signal/dsp.js';
import track from '../web/tracks/tongue/track.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };

// ---------------------------------------------------------------- the kit
test('meaning and notes', () => {
  assert.equal(L.meaning('g'), 67);
  assert.deepEqual(L.notes('c e g'), [60, 64, 67]);
});
test('tokenize: spaces, new lines, comments', () => {
  assert.deepEqual(L.tokenize('c   e\ng'), ['c', 'e', 'g']);
  assert.deepEqual(L.tokenize("c ; d e\nf'"), ['c', "f'"]);
  assert.deepEqual(L.tokenize('c;d'), ['c']);
  assert.deepEqual(L.tokenize(''), []);
});
test('kind', () => {
  assert.deepEqual(['.', 'c', "g''", 'a,', 'x3', 'q', 'cat'].map(L.kind), ['rest', 'note', 'note', 'note', 'repeat', 'unknown', 'unknown']);
  assert.deepEqual([':', '60', 'play', 'dup'].map(L.stackKind), ['mark', 'number', 'note', 'word']);
});
test('pitch and run', () => {
  assert.equal(L.pitch("c''"), 84);
  assert.equal(L.pitch('a,'), 57);
  assert.deepEqual(L.run(L.tokenize("c . e x3 g'")), [60, null, 64, 64, 64, 79]);
  assert.throws(() => L.run(['c', 'q']), /q/);
});
test('the stack machine', () => {
  assert.deepEqual(L.machine('2 3 + 4 *').stack, [20]);
  assert.deepEqual(L.machine('10 3 -').stack, [7]);
  assert.deepEqual(L.machine('1 2 swap dup').stack, [2, 1, 1]);
  assert.deepEqual(L.machine('1 2 over').stack, [1, 2, 1]);
  assert.deepEqual(L.machine('60 dup play 7 + play rest').notes, [60, 67, null]);
  assert.deepEqual(L.machine(': arp dup play 4 + dup play 3 + play ; 60 arp').notes, [60, 64, 67]);
  assert.deepEqual(L.machine(': a 1 ; : b a a + ; b').stack, [2]);
  assert.throws(() => L.machine(': forever forever ; forever'), /never ends/);
  assert.throws(() => L.machine('+'), /empty/);
  assert.throws(() => L.machine('zap'), /zap/);
});
test('the grid: move wraps, turn turns, step plays', () => {
  const g = ['abcd', 'efgh'];
  assert.deepEqual(L.move({ x: 3, y: 0, dx: 1, dy: 0 }, g), { x: 0, y: 0, dx: 1, dy: 0 });
  assert.deepEqual(L.move({ x: 0, y: 0, dx: 0, dy: -1 }, g), { x: 0, y: 1, dx: 0, dy: -1 });
  assert.deepEqual(L.turn({ x: 1, y: 1, dx: 1, dy: 0 }, '^'), { x: 1, y: 1, dx: 0, dy: -1 });
  assert.deepEqual(L.step({ x: 0, y: 0, dx: 1, dy: 0 }, ['c>']), { head: { x: 1, y: 0, dx: 1, dy: 0 }, note: 60 });
  const path = L.walk(L.step, L.GRID, 16);
  assert.equal(path.length, 16);
  assert.deepEqual(path.map(p => p.note).filter(x => x !== undefined), [60, 64, 67, 65, 69]);
  assert.deepEqual(path[0], { x: 0, y: 0, note: undefined });
  const p19 = L.walk(L.step, L.GRID, 19);
  assert.deepEqual([p19[18].x, p19[18].y], [0, 0]);                // the demo grid loops every 18 steps
});
test('dream and chain', () => {
  assert.deepEqual(L.dream("; hi\nthe moon is e'\nmoon . c"), [76, null, 60]);
  assert.throws(() => L.dream('hal'), /nothing called 'hal'/);
  assert.deepEqual(L.chain('voice -> fold -40> out'), [['voice', 'fold'], ['fold', 'out']]);
  assert.equal(L.count("c . e ; f g\nx2 a'"), 3);
});

// ---------------------------------------------------------------- the machinery
test('load gives back what the code defined, and kit pieces it may use', () => {
  const f = L.load('function run(t) { return tokenize(t).length }\nlet program = "c e"', ['tokenize']);
  assert.equal(f.run('a b c'), 3);
  assert.equal(f.program, 'c e');
  assert.equal(f.machine, undefined);
  const g = L.load('function tokenize(t) { return ["mine"] }', ['tokenize']);  // yours wins over the kit
  assert.deepEqual(g.tokenize('x'), ['mine']);
});
test('load reports the line of a mistake', () => {
  try { L.load('let a = 1\nlet b = nope'); assert.fail('should throw'); }
  catch (e) { assert.equal(L.lineOf(e), 2); assert.match(L.friendly(e), /nope/); }
});
test('print and other api words reach the code', () => {
  const out = [];
  L.load('print("hi", 2)', [], { print: (...a) => out.push(a.join(' ')) });
  assert.deepEqual(out, ['hi 2']);
});
test('guard stops loops that never end, keeping lines', () => {
  const code = 'let i = 0\nwhile (true) { i++ }\n// for (;;) { } in a comment\nlet s = "for (x) {"';
  const g = guard(code, '__ww', 1000);
  assert.equal(g.split('\n').length, code.split('\n').length);
  assert.ok(g.includes('// for (;;) { } in a comment'));
  assert.ok(g.includes('"for (x) {"'));
  const f = L.load('function run() { let n = 0; for (let i = 0; i < 10; i--) { n++ } return n }');
  assert.throws(() => f.run(), /never ended/);
  assert.equal(L.load('function run() { let n = 0; for (let i = 0; i < 10; i++) { n++ } return n }').run(), 10);
});
test('check: want, throws and test cases, kindly', () => {
  const f = { a: () => [1, null], b: () => { throw new Error('nothing called x'); }, c: () => 4 };
  const r = L.check(f, [
    { label: 'a', run: f => f.a(), want: [1, null] },
    { label: 'a wrong', run: f => f.a(), want: [1, 2] },
    { label: 'b throws', run: f => f.b(), throws: 'x' },
    { label: 'b names y', run: f => f.b(), throws: 'y' },
    { label: 'c big', run: f => f.c(), test: v => v > 3 || 'too small' },
    { label: 'c huge', run: f => f.c(), test: v => v > 9 || 'too small' },
    { label: 'oops', run: f => f.nope() },
  ]);
  assert.deepEqual(r.map(x => x.ok), [true, false, true, false, true, false, false]);
  assert.match(r[1].why, /got \[1, null\], wanted \[1, 2\]/);
  assert.equal(r[5].why, 'too small');
  assert.match(r[6].why, /stopped/);
});
test('same and show', () => {
  assert.ok(L.same({ x: 1, note: undefined }, { x: 1 }));
  assert.ok(!L.same([null], [undefined]));
  assert.ok(L.same(0.1 + 0.2, 0.3));
  assert.equal(L.show([60, null, 'c']), '[60, null, "c"]');
  assert.equal(L.show({ x: 1 }), '{ x: 1 }');
});
test('trace shows the stack after each word', () => {
  const t = L.trace(L.machine, '2 3 + dup');
  assert.deepEqual(t.map(c => c.stack), [[2], [2, 3], [5], [5, 5]]);
  assert.match(L.trace(L.machine, '+')[0].error, /empty/);
});

// ---------------------------------------------------------------- the lessons: solutions pass, starters don't
// deep steps (lab.deep) have their own judge: tests/tongue-deep.test.mjs
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s])), ...track.puzzles.map(p => [p.id, p])];
for (const [name, s] of all) {
  if (!s.lab || !s.check || s.lab.deep) continue;
  test(`${name}: the solution passes, the starter doesn't`, () => {
    const f = L.load(s.solution, s.lab.kit || [], { print() {}, mtof: x => x, Math });
    for (const k of s.lab.need || []) assert.notEqual(f[k], undefined, 'solution defines ' + k);
    const r = L.check(f, s.lab.cases || [], s.solution);
    const bad = r.filter(x => !x.ok);
    assert.equal(bad.length, 0, bad.map(x => x.label + ': ' + x.why).join('; '));
    if (s.lab.play) assert.ok(Array.isArray(s.lab.play(f, typeof s.lab.demo === 'function' ? s.lab.demo(f) : s.lab.demo)));
    let starterPasses = false;
    try {
      const g = L.load(s.code, s.lab.kit || [], { print() {}, mtof: x => x, Math });
      starterPasses = (s.lab.need || []).every(k => g[k] !== undefined) && L.check(g, s.lab.cases || [], s.code).every(x => x.ok);
    } catch (e) { /* a starter that doesn't run yet is fine */ }
    assert.ok(!starterPasses, 'the starter already passes: nothing to do');
  });
}
test('reading steps show the kit working', () => {
  for (const l of track.lessons) for (const s of l.steps) {
    if (!s.lab || s.code !== undefined || !s.lab.play) continue;
    const notes = s.lab.play(L.KIT, s.lab.demo);
    assert.ok(Array.isArray(notes) && notes.length > 0, l.id);
  }
});
test('the playground starter is a working language', () => {
  const f = L.load(track.playground.starter, [], { print() {}, mtof: x => x, Math });
  const notes = f.run(f.tokenize(f.program));
  assert.ok(notes.length > 12 && notes.includes(null) && notes.includes(72));
});

console.log(`\ntongue: ${n} tests passed`);
