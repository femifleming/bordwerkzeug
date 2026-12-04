// er301: the pure parts (sim.js) and the lesson code that doesn't need the Mac (JavaScript frames).
import assert from 'node:assert';
import * as S from '../web/tracks/er301/sim.js';
import * as X from '../web/tracks/er301/examples.js';

// frames: the JavaScript lessons' solutions do what their checks want
{
  const g = S.compileFrameCode(X.JS_GAIN);
  const r = S.runFrames(g.process, { params: g.params });
  let peak = 0; for (const x of r.samples) peak = Math.max(peak, Math.abs(x));
  assert.ok(Math.abs(peak - 0.25) < 0.02, 'gain halves the pluck');
  assert.strictEqual(r.frames, 750);
  const a = S.runFrames(S.compileFrameCode(X.JS_FORGET).process, { input: 'saw', params: { cutoff: 300 } }).samples;
  const b = S.runFrames(S.compileFrameCode(X.JS_REMEMBER).process, { input: 'saw', params: { cutoff: 300 } }).samples;
  let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  assert.ok(d > 0.05, 'forgetting the memory every frame changes the sound');
}

// a sheet: files, paths, line numbers, the SWIG file made when missing
{
  const s = S.parseSheet(X.SHEET);
  assert.deepStrictEqual(s.problems, []);
  assert.strictEqual(s.name, 'mine'); assert.strictEqual(s.version, '0.0.1');
  assert.deepStrictEqual(s.files.map(f => f.path), ['assets/toc.lua', 'assets/Gain.lua', 'Gain.h', 'mine.cpp.swig']);
  const lines = X.SHEET.split('\n');
  const h = s.file('Gain.h');
  assert.strictEqual(lines[h.line - 1], h.text.split('\n')[0], 'a file\'s line is the sheet line of its first line');
  const f = S.packageFiles(S.parseSheet(X.SHEET_TOC));
  assert.ok(/%module mine_libmine/.test(f['mine.cpp.swig']) && /%include "Gain.h"/.test(f['mine.cpp.swig']));
  assert.ok(S.parseSheet('nope\n==> toc.lua\n').problems.length);
  assert.ok(S.parseSheet('-- package: x 1.0.0\n==> ../evil.lua\n').problems.length, 'no paths out of the package');
}

// classes and their ports, read from C++
{
  const [c] = S.parseClasses(X.GAIN_H);
  assert.strictEqual(c.name, 'Gain');
  assert.deepStrictEqual(c.inputs, ['In', 'Mute']);
  assert.deepStrictEqual(c.outputs, ['Out']);
  assert.deepStrictEqual(c.params, [['Gain', 0.5]]);
  assert.deepStrictEqual(c.options, [['Curve', 1]]);
  const g = S.parseClasses(X.METER_DONE).find(k => k.base === 'Graphic');
  assert.strictEqual(g.follows, 'Level');
  assert.ok(S.parseClasses(X.TAPE).find(k => k.name === 'Tape').hasSetSample);
  assert.ok(/class Echo/.test(X.ECHO) && S.parseClasses(X.ECHO)[0].params.length === 2);
}

// the rules
{
  const err = code => S.lintCpp(code).filter(l => l[2] === 'error').map(l => l[1]);
  assert.ok(err(X.TREM).some(m => /sinf/.test(m)), 'sinf is refused');
  assert.deepStrictEqual(err(X.TREM_DONE), []);
  assert.ok(err(X.STACK).some(m => /stack/.test(m)), '4 KB on the stack is refused');
  assert.deepStrictEqual(err(X.STACK_DONE), []);
  assert.ok(err('class A : public od::Object { };\nvoid A::process() { }').length, 'process() outside its class');
  assert.ok(err('#include <iostream>').length);
  assert.ok(err(X.OBJ_GAIN.replace('float g = mGain.value();', 'float *g = new float[4];')).some(m => /memory/.test(m)));
  for (const k of ['OBJ_GAIN', 'ECHO_DONE', 'FOLD_DONE', 'FOLLOW_DONE', 'SVF_DONE', 'NEON', 'TAIL_DONE', 'RING_DONE', 'METER_DONE', 'CELL_DONE', 'TAPE_DONE', 'CRUSH_DONE', 'SLEW_DONE', 'RINGMOD_DONE', 'COMBS_DONE'])
    assert.deepStrictEqual(err(X[k]), [], k + ' keeps the rules');
}

// the rig: your code first (its own line numbers), the rig after
{
  const m = S.makeRig(X.OBJ_GAIN, { set: { Gain: 0.25 }, input: 'noise' });
  assert.ok(m.source.startsWith('#line 1 "main.cpp"\n#include <od/objects/Object.h>'));
  assert.ok(/hardSet\(0\.25f\)/.test(m.source) && /rig_noise/.test(m.source));
  assert.ok(S.makeRig('int x;').error);
  const d = S.makeRig(X.METER_DONE, { draw: [0.02, 0.45] });
  assert.ok(/g->follow\(o\)/.test(d.source) && /rig_dump\(1\)/.test(d.source));
  const ns = S.makeRig(X.GAIN_H, {});
  assert.ok(/using namespace mine;/.test(ns.source));
  const out = S.parseRigOutput('object: inputs [In] [Mute]; outputs [Out]; parameters [Gain=0.25]; options [Curve=1]\nrig: 750 frames, peak 0.125, subnormal samples 3, broken samples 0\n');
  assert.deepStrictEqual(out.inputs, ['In', 'Mute']); assert.strictEqual(out.params.Gain, 0.25); assert.strictEqual(out.options.Curve, 1);
  assert.strictEqual(out.frames, 750); assert.strictEqual(out.subnormal, 3);
  const fb = 'FB 0\n' + Array.from({ length: 64 }, (_, y) => (y === 63 ? 'f' : '0').padEnd(128, '0')).join('\n');
  const [f] = S.parseFrames(fb);
  assert.strictEqual(S.lit(f), 1); assert.strictEqual(S.topLit(f), 0);
}

// the Lua report
{
  const rep = S.parseUnitReport('TOCNAME\tmine\tMine\nTOC\tGain\tGain\tMine\nUNIT\tGain.lua\tGain\tGa\t1\nOBJECT\top\tGain\nCONNECT\tself\tIn1\top\tIn\nCONTROL\tlevel\tGainBias\t{"button":"level","biasMap":[0,1]}\nVIEW\texpanded\tlevel\nERROR\tGain.lua:3: oops');
  assert.strictEqual(rep.toc[0].moduleName, 'Gain');
  assert.ok(S.connects(rep.units[0], 'self', 'In1', 'op', 'In'));
  assert.deepStrictEqual(rep.units[0].controls.level.biasMap, [0, 1]);
  assert.deepStrictEqual(rep.units[0].views.expanded, ['level']);
  assert.strictEqual(rep.errors[0], 'Gain.lua:3: oops');
  assert.ok(S.luaString('a]]b').startsWith('[=['));
  assert.ok(/\["Gain"\] = \{ base = "Object", inputs = \{ "In", "Mute" \}/.test(S.luaClasses(S.parseClasses(X.GAIN_H))));
}

// the package checker, on made-up nm and objdump text
{
  const imp = S.checkImports('         U _ZN2od6Object8addInputERNS_5InletE\n         U expf\n         U sinf\n         U _Z9mysteryv\n');
  assert.deepStrictEqual(imp.refused, ['sinf']); assert.deepStrictEqual(imp.unknown, ['_Z9mysteryv']); assert.strictEqual(imp.ok.length, 2);
  const asm = `00000000 <mine::Gain::process()>:
   0:	e92d4070 	push	{r4, r5, r6, lr}
   4:	ed2d8b04 	vpush	{d8-d9}
   8:	e24dd010 	sub	sp, sp, #16
   c:	ebfffffe 	bl	0 <helper()>
  10:	f4600a8f 	vld1.32	{d16-d17}, [r0]
  14:	f3400df2 	vmul.f32	q8, q8, q9
  18:	f4410a8f 	vst1.32	{d16-d17}, [r1]
  1c:	ee677a27 	vmul.f32	s15, s14, s15
  20:	1afffffa 	bne	10 <mine::Gain::process()+0x10>
00000024 <helper()>:
  24:	e92d4010 	push	{r4, lr}
  28:	f4600aaf 	vld1.64	{d16-d17}, [r0 :128]
`;
  const st = S.stackOf(asm);
  assert.strictEqual(st[0].bytes, 16 + 16 + 16 + 8, 'pushes, vpush, sub sp, and the callee');
  assert.strictEqual(S.neonAlign(asm).length, 1);
  const fns = S.functionsOf(asm);
  const loop = S.loopOf(fns['mine::Gain::process()']);
  assert.strictEqual(loop.length, 5);
  const c = S.costOf(loop);
  assert.strictEqual(c.neon, 1); assert.strictEqual(c.vfp, 1); assert.strictEqual(c.load, 2);
  assert.ok(Math.abs(S.cpuPercent(20) - 0.096) < 1e-9);
}
console.log('er301: all good');
