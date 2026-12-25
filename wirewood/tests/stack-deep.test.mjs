// node tests/stack-deep.test.mjs: the stack track's deep chapter (no DOM).
// The gforth part runs every lesson's solution through real gforth and its own check; it is
// skipped, with a note, when gforth isn't on this machine (CI has none).
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble, splitDeep, runDeep, MEM, PROBE, LEFT } from '../web/tracks/stack/deep.js';
import { peak, rms, freqOf, partial, harmonics, pitches } from '../web/tracks/stack/measure.js';
import { runCore, runStep, judgeCore, build, makeMachine, REFERENCE, PARTS } from '../web/tracks/stack/corevm.js';
import { deepLessons, deepPuzzles } from '../web/tracks/stack/lessons-deep.js';
import { MARK } from '../web/tracks/stack/gforth.js';

let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };
const ta = async (name, f) => { try { await f(); n++; } catch (e) { console.error('FAIL', name, '\n', e.message); process.exitCode = 1; } };
const here = dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------------ measuring sound
const SR = 22050;
const wave = (f, secs, fn) => Float32Array.from({ length: Math.round(SR * secs) }, (_, i) => fn((i * f / SR) % 1, i));

t('freqOf finds the pitch of a sine and of a saw', () => {
  const s = wave(440, 0.5, p => 0.8 * Math.sin(2 * Math.PI * p));
  assert.ok(Math.abs(freqOf(s, SR) - 440) < 0.2, 'sine: ' + freqOf(s, SR));
  const saw = wave(110, 0.5, p => 2 * p - 1);
  assert.ok(Math.abs(freqOf(saw, SR) - 110) < 0.5, 'saw: ' + freqOf(saw, SR));
  assert.strictEqual(freqOf(new Float32Array(1000), SR), 0);
});

t('peak, rms and partial', () => {
  const s = wave(441, 0.5, p => 0.5 * Math.sin(2 * Math.PI * p));
  assert.ok(Math.abs(peak(s) - 0.5) < 0.01);
  assert.ok(Math.abs(rms(s) - 0.5 / Math.SQRT2) < 0.01);
  assert.ok(Math.abs(partial(s, SR, 441) - 0.5) < 0.01);
  assert.ok(partial(s, SR, 882) < 0.01);
});

t('harmonics: a sine is clean, a saw is not', () => {
  const sine = wave(440, 0.5, p => Math.sin(2 * Math.PI * p));
  assert.ok(Math.max(...harmonics(sine, SR, 440)) < -50, 'sine ' + harmonics(sine, SR, 440));
  const saw = wave(440, 0.5, p => 2 * p - 1);
  const h = harmonics(saw, SR, 440);
  assert.ok(Math.abs(h[0] + 6) < 1.5, 'the 2nd harmonic of a saw is half the fundamental: ' + h[0]);
});

t('pitches hears a tune, window by window', () => {
  const notes = [57, 60, 64];
  const s = new Float32Array(SR * 0.75 | 0);
  let ph = 0;
  for (let i = 0; i < s.length; i++) { const m = notes[Math.floor(i / (SR * 0.25))] ?? 64; ph += 440 * 2 ** ((m - 69) / 12) / SR; s[i] = 0.5 * Math.sin(2 * Math.PI * ph); }
  const p = pitches(s, SR);
  for (const m of notes) assert.ok(p.filter(x => x === m).length >= 3, `note ${m} in ${p}`);
  assert.deepStrictEqual(pitches(new Float32Array(SR / 10), SR), [null, null]);
});

// ------------------------------------------------------------------ the gforth wrapper
t('assemble adds the stack readout, the memory dump and the probe after the program', () => {
  const src = assemble('1 2 +', { probe: '5 sq .', watch: 'tab 4' });
  const order = [src.indexOf('1 2 +'), src.indexOf(LEFT), src.indexOf(MEM), src.indexOf(PROBE), src.indexOf(MARK)];
  assert.deepStrictEqual(order, order.slice().sort((a, b) => a - b));
  assert.ok(order.every(x => x >= 0));
  assert.ok(src.startsWith('1 2 +\n'), 'the program keeps its line numbers');
  assert.ok(!assemble('1', { probe: 'x' }, { probe: false }).includes(PROBE));
  assert.match(assemble('1', { watch: { code: 'b 8', bytes: true } }), /c@/);
});

t('splitDeep cuts the output apart', () => {
  const out = `hello\n7 \n${LEFT}\n<2> 5 9 \n${MEM}\n10 20 -3 \n\n${PROBE}\n25 36 \n\n${MARK}\ntick   0  note 60 \n`;
  const r = splitDeep(out);
  assert.strictEqual(r.text, 'hello\n7 ');
  assert.strictEqual(r.left, '5 9');
  assert.deepStrictEqual(r.mem, [10, 20, -3]);
  assert.strictEqual(r.probe, '25 36');
  assert.deepStrictEqual(r.events, [{ tick: 0, note: 60 }]);
  assert.strictEqual(splitDeep('plain\n').probe, null);
});

// ------------------------------------------------------------------ the Forth core
t('the reference core runs threads, colon words and jumps', () => {
  assert.strictEqual(runCore('', '7 dup * .').out, '49 ');
  assert.strictEqual(runCore('', ': sq dup * ; : quad sq sq ; 3 quad .').out, '81 ');
  assert.strictEqual(runCore('', ': cd begin dup . 1- dup 0= until drop ; 3 cd').out, '3 2 1 ');
  assert.strictEqual(runCore('', ': w 0 begin dup 3 < while dup . 1+ repeat drop ; w').out, '0 1 2 ');
  assert.strictEqual(runCore('', ': s 0= if 1 . else 2 . then 3 . ; 0 s 9 s').out, '1 3 2 3 ');
  const r = runCore('', ': sq dup * ; 3 sq .');
  assert.deepStrictEqual(r.rows.filter(x => x.label).map(x => x.label), ['run:', 'sq:', 'main:']);
  assert.deepStrictEqual(r.rows.slice(2, 6).map(x => x.text), ['docol', 'dup', '*', 'exit']);
  assert.ok(Math.max(...r.trace.map(x => x.r.length)) === 1, 'the return stack is one deep inside sq');
});

t('text mode goes through interpret, compiling and running', () => {
  const r = runCore(REFERENCE, ': sq dup * ; : ten 10 ; ten sq . : f 0= if 7 . then ; 0 f 1 f', 'text');
  assert.ok(r.ok, r.error); assert.strictEqual(r.out, '100 7 ');
  assert.deepStrictEqual(r.mine, PARTS);
  assert.match(runCore(REFERENCE, 'nope', 'text').error, /nope \?/);
  assert.match(runCore(REFERENCE, ': x 1', 'text').error, /; is missing/);
});

t('a wrong engine is caught, with a reason', () => {
  assert.match(runCore('function next() { }', '1 .').error, /without reaching the end/);
  assert.match(runCore('function next() { m.w = m.mem[m.ip]; m.ip++; m.w(); }', '1 .').error, /not a function/);
  assert.match(runCore('function next() { while (true) { } }', '1 .').error, /never ended/);
  assert.match(runCore('function next( {', '1 .').error, /could not read/);
  assert.match(runCore('function docol() { m.r.push(m.ip); m.ip = m.w; }', ': a 1 . ; a').error, /./);
  assert.match(runCore('', '+').error, /needs 2/);
  const noExit = runStep('function exit() { }', { src: ': sq dup * ; 3 sq .', need: [], tests: [[': sq dup * ; 3 sq .', '9']] });
  assert.ok(!noExit.passed);
  const wrongExit = runStep('function exit() { m.ip = m.r.pop() + 1; }', { src: ': sq dup * ; 3 sq sq .', tests: [[': sq dup * ; 3 sq sq .', '81']] });
  assert.ok(!wrongExit.passed && typeof judgeCore(wrongExit) === 'string');
});

t('a step that needs a part says so until the learner writes it', () => {
  const r = runStep('', { src: '7 dup * .', need: ['next'], tests: [['3 4 + .', '7']] });
  assert.match(judgeCore(r), /Write next\(\) yourself/);
  const m = makeMachine().m;
  assert.deepStrictEqual(build('function lit() {}', m).mine, ['lit']);
});

// ------------------------------------------------------------------ the lessons
const steps = [...deepLessons.flatMap(l => l.steps.map((s, i) => ({ s, l, name: `${l.id} step ${i + 1}` }))), ...deepPuzzles.map(p => ({ s: p, l: p, name: 'puzzle ' + p.id }))];

t('six lessons, shaped as the guide asks', () => {
  assert.strictEqual(deepLessons.length, 6);
  assert.ok(deepLessons[0].chapter && deepLessons[0].chapterNote);
  assert.strictEqual(new Set(deepLessons.map(l => l.id)).size, 6);
  for (const l of deepLessons) {
    assert.ok(l.steps.length >= 4 && l.steps.length <= 7, `${l.id} has ${l.steps.length} steps`);
    assert.ok(l.title && l.blurb && l.outro && l.minutes);
  }
  for (const { s, name } of steps) {
    if (s.check) assert.ok(s.solution !== undefined, name + ' has a check but no solution');
    if (s.quiz) assert.ok(s.quiz.options[s.quiz.answer] && s.quiz.why, name + ' quiz');
    for (const k of ['say', 'task', 'code', 'solution', 'probe']) if (typeof s[k] === 'string') assert.ok(!/\/Users\//.test(s[k]), name + ' holds a path');
  }
  assert.strictEqual(deepPuzzles.length, 2);
  assert.ok(deepLessons.filter(l => l.steps.some(s => s.quiz)).length >= 5, 'quizzes');
});

t('every engine step: the solution passes, the starter does not', () => {
  const core = steps.filter(x => x.s.core);
  assert.ok(core.length >= 4);
  for (const { s, name } of core) {
    assert.strictEqual(judgeCore(runStep(s.solution, s.core)), true, name);
    assert.notStrictEqual(judgeCore(runStep(s.code, s.core)), true, name + ': the starter already passes');
  }
});

// ------------------------------------------------------------------ real gforth, when it is here
const gforth = ['/opt/homebrew/bin/gforth', '/usr/local/bin/gforth', '/usr/bin/gforth', '/opt/local/bin/gforth'].find(p => existsSync(p));
const examples = join(here, '..', 'web', 'examples');
const api = async (name, { code, seconds = 10 }) => {
  const d = mkdtempSync(join(tmpdir(), 'ww-stack-'));
  try {
    for (const f of ['pebble.fs', 'wav.fs', 'midi.fs', 'nib.fs', 'arp.nib', 'song.fs']) copyFileSync(join(examples, f), join(d, f));
    writeFileSync(join(d, 'main.fs'), code);
    const r = spawnSync(gforth, ['main.fs', '-e', 'bye'], { cwd: d, timeout: seconds * 1000, encoding: 'utf8', maxBuffer: 1 << 26 });
    const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT') || r.signal === 'SIGTERM';
    const res = { ok: r.status === 0 && !timedOut, stdout: r.stdout || '', stderr: r.stderr || '', timedOut };
    if (existsSync(join(d, 'out.wav'))) res.wav = readFileSync(join(d, 'out.wav')).toString('base64');
    return res;
  } finally { rmSync(d, { recursive: true, force: true }); }
};

if (!gforth) console.log('stack-deep: gforth not found, skipping the lessons that run it');
else {
  await ta('runDeep: probe, memory, what is left, and a probe that fails alone', async () => {
    let r = await runDeep(api, 'create t 3 , 4 ,\n: sq dup * ;\n1 2 .( hi)', { probe: '5 sq .', watch: 't 2' });
    assert.ok(r.ok, r.error); assert.strictEqual(r.text, 'hi'); assert.strictEqual(r.left, '1 2');
    assert.deepStrictEqual(r.mem.values, [3, 4]); assert.deepStrictEqual(r.probe.words, ['25']);
    r = await runDeep(api, '3 4 + .', { probe: 'nosuchword', watch: 'here 1' });
    assert.ok(r.ok); assert.strictEqual(r.text, '7'); assert.strictEqual(r.probe.ok, false); assert.ok(r.mem.values);
    r = await runDeep(api, '1 2\nnosuchword', { probe: '1 .' });
    assert.ok(!r.ok); assert.strictEqual(r.line, 2);
    r = await runDeep(api, ': f >r ; 5 f', {});
    assert.match(r.raw, /Invalid memory address/);
  });
  for (const { s, name } of steps.filter(x => x.s.check && !x.s.core)) {
    await ta(name + ': the solution passes', async () => {
      const v = await s.check(await runDeep(api, s.solution, s), {});
      assert.strictEqual(v, true, String(v));
    });
    if (s.code !== s.solution) await ta(name + ': the starter does not', async () => {
      const v = await s.check(await runDeep(api, s.code, s), {});
      assert.notStrictEqual(v, true);
      assert.ok(typeof v === 'string' && v.length > 10, 'and says why: ' + v);
    });
  }
}

console.log(process.exitCode ? 'stack-deep: some tests failed' : `stack-deep: ${n} tests passed`);
