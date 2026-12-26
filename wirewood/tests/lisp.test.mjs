// node tests/lisp.test.mjs: minnow, the sound Lisp (web/tracks/lisp/minnow.js), the machinery that loads
// your code and checks it, every lesson's solution against its own checks (and every starter failing
// them), and, when clang is on this Mac, the C virtual machine against the JavaScript one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../web/tracks/lisp/minnow.js';
import { analyse } from '../web/tracks/signal/dsp.js';
import track from '../web/tracks/lisp/track.js';

let n = 0;
const test = (name, f) => { f(); n++; console.log('ok  ', name); };
const api = () => ({ print() {}, Math, SR: K.SR, CONTROLS: K.CONTROLS, __ww: { n: 0, limit: 5e6 } });

// ---------------------------------------------------------------- the reader
test('tokenize and parse', () => {
  assert.deepEqual(K.tokenize('(mul (sine 3)(sine 440))'), ['(', 'mul', '(', 'sine', '3', ')', '(', 'sine', '440', ')', ')']);
  assert.deepEqual(K.tokenize('  \n'), []);
  assert.deepEqual(K.read('(left (horn 64 64 (bar)))'), ['left', ['horn', 64, 64, ['bar']]]);
  assert.equal(K.read('-2.5'), -2.5);
  assert.throws(() => K.read('(sine 220'), /never closed/);
  assert.throws(() => K.read(')'), /no \(/);
});
test('readAll: comments, several expressions, line numbers', () => {
  const forms = K.readAll(';beach\n(sine 220) ; hum\n\n(saw\n 110)');
  assert.deepEqual(forms.slice(), [['sine', 220], ['saw', 110]]);
  assert.equal(forms.lines.get(forms[1]), 4);
  try { K.readAll('(a)\n(b (c)'); assert.fail(); } catch (e) { assert.equal(e.yourLine, 2); }
  assert.equal(K.stripComments('a ; b\n;c\nd'), 'a \n\nd');
});

// ---------------------------------------------------------------- evaluating
test('evaluate: numbers, words, lists, define, if, lambda, closures', () => {
  assert.equal(K.runLisp('(+ 1 (* 2 3))'), 7);
  assert.equal(K.runLisp('(define sq (lambda (x) (* x x))) (sq 9)'), 81);
  assert.equal(K.runLisp('(if 0 1 2)'), 2);
  assert.equal(K.runLisp('(if 1 5 (nope))'), 5);
  assert.equal(K.runLisp('(define adder (lambda (a) (lambda (b) (+ a b)))) ((adder 2) 3)'), 5);
  assert.equal(K.runLisp('(define fact (lambda (n) (if (< n 2) 1 (* n (fact (- n 1)))))) (fact 10)'), 3628800);
  assert.throws(() => K.runLisp('(wobble 1)'), /wobble/);
});
test('a Lisp word that calls itself forever runs out of steps (with its line)', () => {
  try { K.evalProgram('(define f (lambda (n) (f n)))\n(f 1)'); assert.fail(); }
  catch (e) { assert.match(e.message, /steps|never stops/); assert.equal(e.yourLine, 2); }
});
test('a program can write a patch', () => {
  const t = K.evalProgram('(define p (lambda (n) (if (= n 0) 0 (add (sine (* 110 n)) (p (- n 1)))))) (p 3)', K.soundEnv()).value;
  assert.equal(K.lisp(t), '(add (sine 330) (add (sine 220) (add (sine 110) 0)))');
  assert.ok(K.isPatch(t));
});

// ---------------------------------------------------------------- machines, programs, bytes: one sound, four ways
const PATCHES = ['(sine 220)', '(mul (sine 3) (saw 440))', '(add (square 110) (tri 220) (mul 0.3 (noise)))', '(lp (saw 55) (range 200 2000 (add 0.5 (mul 0.5 (sine 1)))))',
  '(mul (knob 2) (sine (range 110 880 (knob 1))))'];
test('build, run and vm make the same sound', () => {
  for (const p of PATCHES) {
    const a = K.render(K.build(K.read(p)), 0.2);
    const b = K.renderProgram(K.run, K.compile(K.read(p)), 0.2);
    const c = K.renderBytes(K.vm, K.bytesOf(p), 0.2);
    assert.equal(K.sameSound(a, b), true, p);
    assert.ok(K.correlation(a, c) > 0.9999, p + ' (bytes)');
    assert.ok(analyse(a).rms > 0.01, p + ' makes sound');
  }
  assert.ok(Math.abs(analyse(K.render(K.build(K.read('(sine 220)')), 1)).freq - 220) < 2);
});
test('knobs', () => {
  const was = K.CONTROLS.slice();
  K.CONTROLS[0] = 0; K.CONTROLS[1] = 1;
  assert.ok(Math.abs(analyse(K.render(K.build(K.read('(mul (knob 2) (sine (range 110 880 (knob 1))))')), 0.5)).freq - 110) < 4);
  K.CONTROLS.splice(0, 4, ...was);
});
test('compile, assemble, describe', () => {
  assert.deepEqual(K.compile(K.read('(mul (sine 3) (sine 440))')), [['num', 3], ['sine', 1], ['num', 440], ['sine', 1], ['mul', 2]]);
  assert.deepEqual(K.f32(1), [0, 0, 128, 63]);
  assert.equal(K.fromF32(K.f32(0.1), 0), Math.fround(0.1));
  const b = K.bytesOf('(sine 220)');
  assert.deepEqual(b, [1, ...K.f32(220), 0x10, 1, 0]);
  assert.deepEqual(K.describeBytes(b).map(p => p.word), ['num', 'sine', 'end']);
  assert.throws(() => K.vm([0x10, 0], []), /bytes ran out|isn't an opcode|end/);
  assert.deepEqual(K.stackTrace(K.compile(K.read('(add 1 2)'))).map(c => c.stack), [[1], [1, 2], [3]]);
});

// ---------------------------------------------------------------- Shlisp, as Blasser's print() and situsb() write it
test('Shlisp opcodes, fish bytes and a whole upload', () => {
  assert.equal(K.shlispCode('horn'), 0x10);
  assert.equal(K.shlispCode('hornb'), 0x11);
  assert.equal(K.shlispCode('hornh'), 0x17);
  assert.equal(K.shlispCode('horni'), undefined);
  assert.equal(K.shlispCode('left'), 0xF0);
  assert.equal(K.shlispCode('jump'), 0xF9);
  assert.deepEqual(K.shlispBytes(K.read('(left (horn 64 64 (bar)))')), [0xFF, 0xF0, 0xFF, 0x10, 64, 64, 0xFF, 0x04, 0x00, 0x00, 0x00]);
  assert.deepEqual(K.shlispBytes(0), [0xFF, 0x00]);
  assert.deepEqual(K.shlispBytes(255), [0xFF, 0xF2, 0x00]);
  assert.deepEqual(K.shlispBytes(-1), [0xFF, 0xF2, 0x00]);
  assert.deepEqual(K.shlispBytes(-95), [0xA1]);
  const one = K.shlispSoups([[K.read('(left (horn 64 64 (bar)))')]]);
  assert.deepEqual(one.slice(0, 15), [0, 0, 0xFF, 0xF0, 0xFF, 0x10, 64, 64, 0xFF, 0x04, 0, 0, 0, 0, 0]);
  assert.equal(one.length, 2 + 12 + 16);
  // two soups: the second one's address points just past the first one's closing 0
  const two = K.shlispSoups([[K.read('(left (horn))')], [K.read('(right (saw))')]]);
  assert.deepEqual(two.slice(0, 4), [0, 1, 4 + 7, 0]);
  assert.deepEqual(two.slice(11, 19), [0xFF, 0xF1, 0xFF, 0x18, 0, 0, 0, 0]);
  assert.deepEqual(K.shlispRoles(K.read('(saw 0)')).map(r => r.role), ['open', 'word', 'open', 'close', 'close']);
});
test('a dialect translates, with macros', () => {
  const words = { hum: 'sine', both: 'mul', drone: f => ['add', ['saw', f], ['saw', ['mul', f, 1.01]]] };
  assert.deepEqual(K.translate(K.read('(both (hum 3) (drone 110))'), words), ['mul', ['sine', 3], ['add', ['saw', 110], ['saw', ['mul', 110, 1.01]]]]);
  assert.throws(() => K.translate(['x'], { x: () => ['x'] }), /forever/);
});

// ---------------------------------------------------------------- the machinery
test('the guard stops loops (with and without braces) and runaway calls', () => {
  for (const src of ['while (true) {}', 'let n = 0\nwhile (n >= 0) n++', 'for (let i = 0; i < 3; i--) {}', 'let y = 0\nfor (;;) y++', 'let a = 1\ndo { a++ } while (a > 0)']) {
    assert.throws(() => K.load(src, [], api()), /never ended/, src);
  }
  const f = K.load('function evaluate(x) { return evaluate(x) + 1 }', [], api());
  assert.throws(() => f.evaluate(1), /never ended|call stack|Maximum/);
  const g = K.load('let t = []\nfor (let i = 0; i < 3; i++) t.push(i)\nlet tree = t', [], api());
  assert.deepEqual(g.tree, [0, 1, 2]);
});
test('load: kit pieces, your own win, errors know their line', () => {
  const f = K.load('let tree = tokenize("(a)")', ['tokenize'], api());
  assert.deepEqual(f.tree, ['(', 'a', ')']);
  const g = K.load('function tokenize() { return 1 }', ['tokenize'], api());
  assert.equal(g.tokenize(), 1);
  try { K.load('let a = 1\nlet b = nope + 1', [], api()); assert.fail(); } catch (e) { assert.equal(K.lineOf(e), 2); }
});
test('check', () => {
  const r = K.check({ a: () => 2 }, [{ label: 'a', run: f => f.a(), want: 2 }, { label: 'b', run: f => f.a(), want: 3 }, { label: 'c', run: f => f.nope(), throws: true }]);
  assert.deepEqual(r.map(x => x.ok), [true, false, true]);
});

// ---------------------------------------------------------------- the lessons: solutions pass, starters don't
function lispOut(code, lab) {
  const value = K.evalProgram(code, K.soundEnv()).value;
  const tree = K.isPatch(value) ? value : undefined;
  const samples = tree ? K.render(K.build(tree), lab.seconds || 1) : null;
  return { value, tree, samples, info: samples ? analyse(samples) : null };
}
function verdict(code, lab) {
  if (lab.lisp) {
    const out = lispOut(code, lab);
    return K.check({ ...K.KIT, program: code, out }, lab.cases || [], code);
  }
  const counter = { n: 0, limit: 5e6 };
  const f = K.load(code, lab.kit || [], { ...api(), __ww: counter });
  for (const k of lab.need || []) if (f[k] === undefined) return [{ ok: false, label: 'need ' + k, why: 'missing' }];
  return K.check(f, lab.cases || [], code, () => { counter.n = 0; });
}
// the deep chapter has its own judge: tests/lisp-deep.test.mjs
const early = track.lessons.filter(l => l.bench !== 'deep');
const all = [...early.flatMap(l => l.steps.map((s, i) => [l.id + ' ' + (i + 1), s, l])), ...track.puzzles.filter(p => p.bench !== 'deep').map(p => [p.id, p, {}])];
for (const [name, s, l] of all) {
  if (!s.check || (s.bench || l.bench) === 'c') continue;
  test(`${name}: the solution passes, the starter doesn't`, () => {
    const r = verdict(s.solution, s.lab);
    const bad = r.filter(x => !x.ok);
    assert.equal(bad.length, 0, bad.map(x => x.label + ': ' + x.why).join('; '));
    assert.ok(r.length > 0, 'it has checks');
    let starterPasses = false;
    try { starterPasses = verdict(s.code, s.lab).every(x => x.ok); } catch (e) { /* a starter that doesn't run yet is fine */ }
    assert.ok(!starterPasses, 'the starter already passes: nothing to do');
  });
}
test('every step with a check has a solution, and reading steps show something', () => {
  for (const l of early) {
    assert.ok(l.steps.length >= 3 && l.steps.length <= 7, l.id + ' has 3-7 steps');
    for (const s of l.steps) {
      if (s.check) assert.ok(typeof s.solution === 'string', l.id);
      if (s.lab && s.lab.lisp && s.code === undefined) assert.ok(lispOut(s.lab.demo, s.lab).tree, l.id + ': the demo is a patch');
    }
  }
  assert.ok(track.lessons.length >= 8 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 4 && track.puzzles.length <= 6);
});
test('the playground starter reads, builds and sounds', () => {
  const f = K.load(track.playground.starter, [], api());
  const tree = f.parse(f.tokenize(f.patch));
  assert.equal(tree[0], 'mul');
  assert.ok(analyse(K.render(f.build(tree), 1)).rms > 0.01);
});

// ---------------------------------------------------------------- the C machine, with clang (when this Mac has it)
const here = dirname(fileURLToPath(import.meta.url));
let clang = null;
try { execFileSync('clang', ['--version'], { stdio: 'ignore' }); clang = 'clang'; } catch (e) { /* no clang */ }
function runC(code, bytes, seconds = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'lisp-c-'));
  writeFileSync(join(dir, 'main.c'), K.cPatchLine(bytes) + '\n' + code);
  execFileSync(clang, ['-O2', '-std=c11', '-DWW_AUDIO', `-DWW_SECONDS=${seconds}`, '-I', join(here, '../web/examples/c'), '-o', join(dir, 'vm'), join(dir, 'main.c'), '-lm'], { stdio: 'pipe' });
  execFileSync(join(dir, 'vm'), [join(dir, 'out.wav')], { stdio: 'pipe' });
  return K.parseWav(new Uint8Array(readFileSync(join(dir, 'out.wav')))).samples;
}
if (clang && existsSync(join(here, '../web/examples/c/wirewood.h'))) {
  test('the C machine sounds like the JavaScript one', () => {
    for (const p of [...PATCHES, '(mul (saw 110) (add 1 (sine 2)) 0.5)', '(lp (noise) 1200)']) {
      const bytes = K.bytesOf('(mul 0.4 ' + p + ')');           // quiet enough that the WAV never clips
      const c = runC(K.C_VM, bytes, 1), js = K.renderBytes(K.vm, bytes, 1);
      assert.ok(K.correlation(c, js, 24000) > 0.99, p + ': ' + K.correlation(c, js, 24000));
    }
  });
  test('the C lessons: solutions match, starters are silent', () => {
    for (const l of track.lessons.filter(x => x.bench === 'c')) for (const s of l.steps) {
      if (!s.check) continue;
      const bytes = K.bytesOf(s.lab.demo);
      const js = K.renderBytes(K.vm, bytes, 1);
      assert.ok(K.correlation(runC(s.solution, bytes), js, 24000) > 0.98, l.id);
      assert.ok(s.lab.test(s.solution) === true, 'the solution passes the step\'s own test');
      assert.ok(analyse(runC(s.code, bytes)).rms < 0.001, 'the starter is silent');
    }
  });
} else console.log('skip  the C machine (no clang here)');

console.log(`\nlisp: ${n} tests passed`);
