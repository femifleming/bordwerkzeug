// node tests/stack.test.mjs: the stack track's little Forth (no DOM)
import assert from 'node:assert';
import { runForth, makeForth, tokenize } from '../web/tracks/stack/forth.js';
import { parseEvents, parseGforthError, euclid } from '../web/tracks/stack/gforth.js';

let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };
const S = code => runForth(code).stack;
const O = code => runForth(code).out;

t('numbers and arithmetic', () => {
  assert.deepStrictEqual(S('3 4 +'), [7]);
  assert.deepStrictEqual(S('2 3 + 4 *'), [20]);
  assert.deepStrictEqual(S('10 3 -'), [7]);
  assert.deepStrictEqual(S('7 2 /'), [3]);
  assert.deepStrictEqual(S('-7 2 /'), [-4]);           // floored, like gforth
  assert.deepStrictEqual(S('-7 2 mod'), [1]);
  assert.deepStrictEqual(S('17 5 /mod'), [2, 3]);
  assert.strictEqual(O('3 4 + .'), '7 ');
  assert.strictEqual(O('1 2 3 .s'), '<3> 1 2 3 ');
});

t('stack words', () => {
  assert.deepStrictEqual(S('1 2 swap'), [2, 1]);
  assert.deepStrictEqual(S('1 2 over'), [1, 2, 1]);
  assert.deepStrictEqual(S('1 2 3 rot'), [2, 3, 1]);
  assert.deepStrictEqual(S('1 2 3 -rot'), [3, 1, 2]);
  assert.deepStrictEqual(S('5 dup'), [5, 5]);
  assert.deepStrictEqual(S('5 6 drop'), [5]);
  assert.deepStrictEqual(S('3 4 over over'), [3, 4, 3, 4]);
  assert.deepStrictEqual(S('1 2 3 swap rot'), [3, 2, 1]);
  assert.deepStrictEqual(S('1 2 tuck'), [2, 1, 2]);
  assert.deepStrictEqual(S('1 2 nip'), [2]);
  assert.deepStrictEqual(S('0 ?dup 4 ?dup'), [0, 4, 4]);
});

t('cells keep their ids when they move', () => {
  const r = runForth('1 2 swap');
  const tr = r.trace;
  const before = tr[1].stack.map(c => c.id), after = tr[2].stack.map(c => c.id);
  assert.deepStrictEqual(after, [before[1], before[0]]);
  const d = runForth('5 dup').trace[1].stack;
  assert.notStrictEqual(d[0].id, d[1].id);
});

t('definitions', () => {
  const r = runForth(': square ( n -- n*n ) dup * ;\n7 square .');
  assert.strictEqual(r.out, '49 ');
  assert.deepStrictEqual(r.words, ['square']);
  assert.deepStrictEqual(r.vm.try('5 square'), [25]);
  assert.strictEqual(O(': hi ." hello there" cr ; hi hi'), 'hello there\nhello there\n');
  // like Forth, a word uses what its words meant when it was made
  assert.strictEqual(O(': a 1 ; : b a ; : a 2 ; b . a .'), '1 2 ');
});

t('if else then', () => {
  assert.deepStrictEqual(S('5 3 > 3 5 > 4 4 ='), [-1, 0, -1]);
  const r = runForth(': sign dup 0< if drop -1 else 0> if 1 else 0 then then ;');
  assert.deepStrictEqual(r.vm.try('-5 sign 0 sign 9 sign'), [-1, 0, 1]);
});

t('loops', () => {
  assert.strictEqual(O(': count 5 0 do i . loop ; count'), '0 1 2 3 4 ');
  assert.strictEqual(O(': evens 10 0 do i . 2 +loop ; evens'), '0 2 4 6 8 ');
  assert.strictEqual(O(': down 0 3 do i . -1 +loop ; down'), '3 2 1 0 ');
  assert.strictEqual(O(': grid 2 0 do 3 0 do j i + . loop loop ; grid'), '0 1 2 1 2 3 ');
  assert.strictEqual(O(': cd 3 begin dup . 1- dup 0= until drop ; cd'), '3 2 1 ');
  assert.strictEqual(O(': w 0 begin dup 3 < while dup . 1+ repeat drop ; w'), '0 1 2 ');
  assert.strictEqual(O(': none 0 0 ?do i . loop ." done" ; none'), 'done');
  assert.strictEqual(O(': lv 10 0 do i dup . 3 = if leave then loop ; lv'), '0 1 2 3 ');
  assert.strictEqual(O(': fact dup 1 > if dup 1- recurse * then ; 5 fact .'), '120 ');
});

t('variables, constants, memory', () => {
  assert.strictEqual(O('variable x  5 x !  x @ .  3 x +!  x ?'), '5 8 ');
  assert.strictEqual(O('60 constant c  c 12 + .'), '72 ');
  assert.strictEqual(O('create scale 0 , 3 , 5 , 7 ,  scale 2 cells + @ .'), '5 ');
  const r = runForth('variable root 60 root !');
  assert.strictEqual(r.defs.root.value, 60);
});

t('sound words make events in time', () => {
  const r = runForth('60 note 62 note rest 64 note');
  assert.deepStrictEqual(r.events.map(e => e.midi), [60, 62, 64]);
  assert.deepStrictEqual(r.events.map(e => e.at), [0, 0.25, 0.75]);
  const d = runForth('100 beat kick hat snare');
  assert.deepStrictEqual(d.events.map(e => e.kind), ['kick', 'hat', 'snare']);
  assert.strictEqual(d.events[2].at, 0.2);
});

t('friendly errors with lines', () => {
  let r = runForth('1 2 +\n+');
  assert.ok(!r.ok); assert.strictEqual(r.line, 2); assert.match(r.error, /needs 2 numbers/);
  r = runForth('3 4\nfoo');
  assert.strictEqual(r.line, 2); assert.match(r.error, /don't know the word "foo"/);
  r = runForth('5 0 do i . loop');
  assert.match(r.error, /inside a definition/);
  r = runForth(': x 1 if 2 ;');
  assert.match(r.error, /if has no then/);
  r = runForth(': x 1 2');
  assert.match(r.error, /never ends/);
  r = runForth(': forever begin 1 drop again ; forever');
  assert.match(r.error, /very long time/);
  r = runForth('1 0 /');
  assert.match(r.error, /dividing by 0/);
  r = runForth('( never closed');
  assert.match(r.error, /never closes/);
});

t('tokenizer keeps positions and skips comments', () => {
  const k = tokenize('1 2 \\ a comment\n( note ) dup ." hi there" .');
  assert.deepStrictEqual(k.map(x => x.text), ['1', '2', 'dup', '."', '.']);
  assert.strictEqual(k[2].line, 2);
  assert.strictEqual(k[3].str, 'hi there');
});

t('words are case-insensitive, vm keeps its dictionary', () => {
  const vm = makeForth();
  vm.run(': Double 2 * ;');
  assert.deepStrictEqual(vm.try('4 DOUBLE'), [8]);
});

t('gforth helpers', () => {
  assert.deepStrictEqual(parseEvents('hi\ntick   0  note 60 \ntick  12  note 48 \n'), [{ tick: 0, note: 60 }, { tick: 12, note: 48 }]);
  const e = parseGforthError('in file included from *OS command line*:-1\nmain.fs:3: Undefined word\n    >>>  <<<\nBacktrace:\n$7 throw', 'a\nb\nfooo bar\n');
  assert.strictEqual(e.line, 3); assert.match(e.error, /doesn't know/);
  assert.deepStrictEqual(euclid(3, 8, 16), [0, 3, 6, 8, 11, 14]);
});

console.log(process.exitCode ? 'stack: some tests failed' : `stack: ${n} tests passed`);
