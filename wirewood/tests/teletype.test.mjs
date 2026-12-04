// node tests/teletype.test.mjs: the little Teletype reads prefix commands, runs scripts on triggers
// and on the metronome, and drives its TR and CV outputs like the module.
import assert from 'node:assert/strict';
import { Teletype, simulate, parseScene, compileLine, N, V, VV, volts, TTError } from '../web/tracks/teletype/tt.js';
import * as P from '../web/tracks/teletype/parts.js';

let n = 0;
const test = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name); throw e; } };
const live = text => simulate(text, { ms: 0 }).prints.map(p => p.value);

test('prefix arithmetic, right to left', () => {
  assert.deepEqual(live('ADD 2 3'), [5]);
  assert.deepEqual(live('MUL ADD 1 2 4'), [12]);
  assert.deepEqual(live('SUB 10 MUL 2 3'), [4]);
  assert.deepEqual(live('+ 1 * 2 3'), [7]);
  assert.deepEqual(live('DIV 7 2\nMOD 7 3\nDIV 1 0'), [3, 1, 0]);
  assert.deepEqual(live('EQ 3 3\nLT 4 2\nGT 4 2'), [1, 0, 1]);
  assert.deepEqual(live('ADD 32767 1'), [-32768]);        // 16-bit, like the module
});

test('variables have Teletype defaults and are set when first in a command', () => {
  assert.deepEqual(live('A\nB\nX'), [1, 2, 0]);
  assert.deepEqual(live('X 5\nX ADD X 1\nX'), [6]);
  assert.deepEqual(live('lowercase works too: no'.length ? 'x 3\nx' : ''), [3]);
});

test('mistakes are caught before running, with the line', () => {
  const s = parseScene('#1\nTR.P 1\nCV 1\nADD 1\nFOO 2\nX 1 2\nIF: TR.P 1');
  assert.deepEqual(s.errors.map(e => e.line), [4, 5, 6, 7]);
  assert.match(s.errors[0].msg, /ADD needs 2 values/);
  assert.match(s.errors[1].msg, /FOO/);
  assert.throws(() => compileLine('TR.P'), TTError);
  const r = simulate('CV 1 N');
  assert.equal(r.ok, false); assert.equal(r.line, 1);
});

test('N, V and VV turn notes and volts into CV numbers', () => {
  assert.equal(N(12), 1638); assert.equal(N(7), 955); assert.equal(N(0), 0); assert.equal(N(-12), -1638);
  assert.equal(V(1), 1638); assert.equal(V(10), 16384); assert.equal(VV(250), 4096);
  assert.ok(Math.abs(volts(N(12)) - 1) < 0.001);
});

test('CV sets an output (clamped to 0..10 V) and reads back', () => {
  const r = simulate('CV 1 V 2\nCV 2 N 7\nCV 3 V 12\nCV 4 -5\nCV 2');
  assert.deepEqual(r.final.cv, [3276, 955, 16383, 0]);
  assert.deepEqual(r.prints.map(p => p.value), [955]);
});

test('triggers run scripts; TR.P pulses for TR.TIME', () => {
  const r = simulate('#1\nTR.P 1\n#2\nTR.TIME 2 50\nTR.P 2', { ms: 1000, triggers: [[0, 1], [300, 1], [500, 2]] });
  assert.deepEqual(r.tr.map(e => [e.t, e.ch, e.v]), [[0, 1, 1], [100, 1, 0], [300, 1, 1], [400, 1, 0], [500, 2, 1], [550, 2, 0]]);
  assert.deepEqual(r.runs.map(x => x.script), ['1', '1', '2']);
});

test('a rising TR plays the voice at its CV', () => {
  const r = simulate('#1\nCV 1 N 7\nTR.P 1', { ms: 500, triggers: [[0, 1]] });
  assert.equal(r.notes.length, 1); assert.equal(r.notes[0].semis, 7); assert.equal(r.notes[0].ch, 1);
});

test('the metronome runs M every M ms, M.ACT stops it', () => {
  const r = simulate('#I\nM 250\n#M\nTR.P 1', { ms: 1000 });
  assert.deepEqual(r.runs.filter(x => x.script === 'M').map(x => x.t), [250, 500, 750, 1000]);
  const r2 = simulate('#I\nM 250\nM.ACT 0\n#M\nTR.P 1', { ms: 1000 });
  assert.equal(r2.runs.filter(x => x.script === 'M').length, 0);
  const r3 = simulate('#M\nTR.P 1', { ms: 3000 });
  assert.equal(r3.runs.filter(x => x.script === 'M').length, 3);     // 1000 ms by default
});

test('RAND, RRAND, TOSS stay in range and are seeded', () => {
  const sc = '#I\nM 25\n#M\nX RAND 5\nY RRAND 3 6\nZ TOSS\nCV 1 X\nCV 2 Y\nCV 3 Z';
  const a = simulate(sc, { ms: 2000 }), b = simulate(sc, { ms: 2000 });
  assert.deepEqual(a.cv, b.cv);
  const vals = ch => a.cv.filter(e => e.ch === ch).map(e => e.value);
  assert.ok(vals(1).every(x => x >= 0 && x <= 5) && new Set(vals(1)).size === 6);
  assert.ok(vals(2).every(x => x >= 3 && x <= 6) && new Set(vals(2)).size === 4);
  assert.ok(new Set(vals(3)).size === 2);
});

test('DRUNK walks one step at a time within its limits', () => {
  const r = simulate('#I\nM 25\nDRUNK 5\nDRUNK.MAX 7\n#M\nCV 1 DRUNK', { ms: 3000 });
  const v = r.cv.map(e => e.value);
  assert.ok(v.every((x, i) => Math.abs(x - (i ? v[i - 1] : 5)) <= 1));
  assert.ok(v.every(x => x >= 0 && x <= 7));
});

test('IF / ELIF / ELSE', () => {
  assert.deepEqual(live('X 2\nIF EQ X 1: Y 10\nELIF EQ X 2: Y 20\nELSE: Y 30\nY'), [20]);
  assert.deepEqual(live('X 5\nIF EQ X 1: Y 10\nELSE: Y 30\nY'), [30]);
  assert.deepEqual(live('IF 1: Y 10\nELSE: Y 30\nY'), [10]);
});

test('EVERY runs on every nth time; PROB by chance', () => {
  const r = simulate('#I\nM 100\n#M\nTR.P 1\nEVERY 4: TR.P 2', { ms: 1600 });
  const p = ch => r.tr.filter(e => e.ch === ch && e.v === 1).length;
  assert.equal(p(1), 16); assert.equal(p(2), 4);
  const q = simulate('#I\nM 25\n#M\nPROB 50: TR.P 3', { ms: 5000 });
  const k = q.tr.filter(e => e.ch === 3 && e.v === 1).length;
  assert.ok(k > 40 && k < 120, String(k));
});

test('L loops with I; ; splits commands; SCRIPT calls another', () => {
  assert.deepEqual(live('X 0\nL 1 4: X ADD X I\nX'), [10]);
  assert.deepEqual(live('X 1; Y 2\nADD X Y'), [3]);
  const r = simulate('#1\nSCRIPT 2\n#2\nTR.P 4', { ms: 200, triggers: [[0, 1]] });
  assert.equal(r.tr[0].ch, 4);
  const rec = simulate('#1\nSCRIPT 1', { ms: 10, triggers: [[0, 1]] });
  assert.equal(rec.runtimeErrors.length, 1);
});

test('patterns: P, P.NEXT (moves, then reads), P.N, P.L', () => {
  assert.deepEqual(live('#P\n0 4 7\n\n#1\nTR.P 1').length, 0);
  const sc = 'X P.NEXT\nY P.NEXT\nZ P.NEXT\nT P.NEXT\nP 1\nP.L\n#P\n0 4 7';
  const r = simulate(sc);
  assert.deepEqual([r.final.vars.X, r.final.vars.Y, r.final.vars.Z, r.final.vars.T], [4, 7, 0, 4]);
  assert.deepEqual(r.prints.map(p => p.value), [4, 3]);
  assert.deepEqual(live('P.N 1\nP 0\n#P\n1 2\n9 8'), [9]);
  assert.deepEqual(live('P 0 5\nP 0'), [5]);
});

test('CV.SLEW glides', () => {
  const tt = new Teletype().load('#1\nCV.SLEW 1 1000\nCV 1 V 2');
  tt.boot(); tt.trigger(1);
  tt.advance(500); assert.equal(Math.round(tt.cvAt(0)), 1638);
  tt.advance(600); assert.equal(Math.round(tt.cvAt(0)), 3276);
});

test('DEL waits', () => {
  const r = simulate('#1\nTR.P 1\nDEL 250: TR.P 2', { ms: 1000, triggers: [[0, 1]] });
  assert.deepEqual(r.tr.filter(e => e.v).map(e => [e.t, e.ch]), [[0, 1], [250, 2]]);
});

test('PARAM reads the knob', () => {
  assert.deepEqual(simulate('PARAM', { param: 8192 }).prints.map(p => p.value), [8192]);
});

test('the finished learner interpreter (parts.js) matches the reference', () => {
  const code = P.CORE + '\n' + P.PRE + '\n' + P.HANDLE + '\n' + P.TICK + '\nreturn { loadScene, runScript, tick, queue, outputs, evaluate, tokenize }';
  const m = new Function('print', 'play', code)(() => {}, () => {});
  const sc = '#I\nM 100\n#M\nX ADD X 1\nTR.P 1\nEVERY 3: TR.P 2\nIF EQ MOD X 4 0: CV 1 N X; TR.P 3\n#1\nL 1 4: TR.P I\n#2\nM 250';
  const trig = [[150, 1], [420, 2]];
  m.loadScene(sc); m.runScript('I'); trig.forEach(([t, k]) => m.queue.push({ t, type: 'trigger', n: k }));
  for (let k = 0; k < 2000; k++) m.tick();
  const ref = simulate(sc, { ms: 2000, triggers: trig }).tr.filter(e => e.v).map(e => [e.t, e.ch]);
  assert.deepEqual(m.outputs.pulses.map(p => [p.t, p.ch]), ref);
  assert.equal(m.evaluate(m.tokenize('MUL ADD 1 2 4')), 12);
});

console.log(`teletype: ${n} tests passed`);
