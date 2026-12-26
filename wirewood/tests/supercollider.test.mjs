// The small SuperCollider: language results and rendered sound. Expected language results are those of sclang.
import { run } from '../web/tracks/supercollider/sc/run.js';
import { rms, yin } from '../web/tracks/spectra/dsp.js';
const bad = [], want = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${n}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`); }, near = (n, a, b, t) => { if (!(Math.abs(a - b) <= t)) bad.push(`${n}: ${a}, not ${b}`); };
export const LANG = [ // [code, posted]
  ['5 + 2 * 2', '14'], ['7 / 2', '3.5'], ['7 div: 2', '3'], ['[1, 2, 3] * 2', '[ 2, 4, 6 ]'], ['[1, 2, 3] + [10, 20]', '[ 11, 22, 13 ]'], ['(1..5).select(_.odd)', '[ 1, 3, 5 ]'],
  ['f = { |a, b = 3| a * b }; f.(4)', '12'], ['60.midicps.round(0.01)', '261.63'], ['[0, 2, 4].collect { |x, i| x * i }', '[ 0, 2, 8 ]'], ['if (3 > 2) { "yes" } { "no" }', 'yes'],
  ['Pseq([1, 2, 3], 2).asStream.nextN(7)', '[ 1, 2, 3, 1, 2, 3, nil ]'], ['(Pseries(0, 2, 4) + 10).asStream.all', '[ 10, 12, 14, 16 ]'], ['r = Routine { 3.do { |i| i.yield } }; 4.collect { r.next }', '[ 0, 1, 2, nil ]'],
  ['var x = 3; x = x ** 2; x', '9.0'], ['~a = (1..4).rotate(1); ~a.reverse', '[ 3, 2, 1, 4 ]'], ['Scale.minor.degrees', '[ 0, 2, 3, 5, 7, 8, 10 ]'],
];
if (!process.argv.includes('--list')) {
  for (const [c, o] of LANG) { const r = run(c, { dur: 0.1 }); want(c, r.error || r.output, `-> ${o}`); }
  let r = run('{ SinOsc.ar(300, 0, 0.2) }.play', { dur: 1 }); want('sine runs', r.error, ''); near('sine pitch', yin(r.sound[0].subarray(9600, 19200), 48000).f0, 300, 1); near('sine level', rms(r.sound[0], 9600, 48000), 0.1414, 0.002); near('mono goes left only', rms(r.sound[1]), 0, 1e-9);
  r = run('SynthDef(\\b, { |out = 0, freq = 440, amp = 0.1| Out.ar(out, SinOsc.ar(freq, 0, amp) * EnvGen.kr(Env.perc(0.01, 0.2), doneAction: 2) ! 2) }).add;\nPbind(\\instrument, \\b, \\degree, Pseq([0, 2, 4]), \\dur, 0.5).play', { dur: 2 });
  want('pattern runs', r.error, ''); want('three notes', r.synths.length, 3); near('spacing', r.synths[1]?.start - r.synths[0]?.start, 0.5, 0.002); near('pitch of degree 2', r.synths[1]?.args.freq, 329.63, 0.01); want('doneAction frees them', r.synths.every(s => s.end), true);
  r = run('(\n~b = Bus.audio(s, 2);\n~g = Group.new;\n~h = Group.after(~g);\n)\n{ Out.ar(~b, SinOsc.ar(500, 0, 0.2 ! 2)); }.play(~g);\n{ In.ar(~b, 2) * 0.5 }.play(~h);', { dur: 1 }); want('busses run', r.error, ''); near('through a bus', rms(r.sound[0], 24000, 48000), 0.0707, 0.002);
  r = run('x = Synth(\\nothing)', { dur: 0.2 }); if (!/SynthDef nothing not found/.test(r.output)) bad.push('a missing SynthDef is not reported');
  r = run('1 +', { dur: 0.1 }); if (r.ok) bad.push('a broken line passes');
  r = run('fork { 4.do { |i| i.postln; 0.25.wait } }', { dur: 2 }); want('fork', r.output, '-> a Routine\n0\n1\n2\n3');
  for (const b of bad) console.error('✗ ' + b);
  console.log(`supercollider: ${LANG.length} expressions, 6 sounds and errors, ${bad.length} wrong`); process.exit(bad.length ? 1 : 0);
}
