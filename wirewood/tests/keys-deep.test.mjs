// keys, the second chapter: rhythm (steadiness, slow pairs), the shell's word cutting, and the lessons themselves.
// The texts that are whole programs are run through the real tools when those are on this machine.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { keyOf, score, toType } from '../web/tracks/keys/drill.js';
import { gaps, median, steadiness, pairsOf, learnPairs, slowest, averagePair, pairDrill, secondsAt, level } from '../web/tracks/keys/rhythm.js';
import { parseLine, parseScript, argvOf } from '../web/tracks/keys/shell.js';
import { neat } from '../web/tracks/keys/bench-deep.js';
import { deepLessons, deepPuzzles, demoKeys, TEXTS, C_HUNT_GOOD, C_HUNT_BAD, LUA_HUNT_GOOD, LUA_HUNT_BAD, TAL_HUNT_GOOD, TAL_HUNT_BAD } from '../web/tracks/keys/lessons-deep.js';
import track from '../web/tracks/keys/track.js';

let passed = 0, skipped = 0;
const ok = (v, msg) => { assert.ok(v, msg); passed++; };
const eq = (a, b, msg) => { assert.deepStrictEqual(a, b, msg); passed++; };

// ---------------------------------------------------------------- rhythm
const run = (text, ms) => { let t = 0; return [...text].map((c, i) => ({ ch: c, want: c, t: (t += typeof ms === 'function' ? ms(i, c) : ms) })); };
eq(median([5, 1, 3]), 3); eq(median([4, 1, 3, 2]), 2.5); eq(median([]), 0);
let ev = run('abcdefghij', 200);
eq(gaps(ev), Array(9).fill(200));
eq(steadiness(ev).steady, 100, 'a metronome is 100% steady');
eq(steadiness(ev).median, 200);
// one long stop in a hundred keys: the median stays, the average doesn't
ev = run('x'.repeat(100), i => i === 50 ? 6000 : 200);
eq(steadiness(ev).median, 200, 'a stop to think does not move the median');
eq(steadiness(ev).steady, 99, 'and costs one gap, not the run');
eq(steadiness(ev).late, 1);
const mean = gaps(ev).reduce((a, b) => a + b, 0) / gaps(ev).length;
ok(Math.abs(mean - 258.6) < 0.1, 'the average moves to about 259 ms: ' + mean);
// letters at 150 ms, every fourth key a 700 ms symbol: a quarter of the gaps are late
ev = run('abc(abc(abc(abc(abc(', (i, c) => c === '(' ? 700 : 150);
eq(steadiness(ev).steady, 74);
ok(steadiness(run('abc(abc(abc(abc(abc(', (i, c) => c === '(' ? 320 : 280)).steady === 100, 'slowing the letters to the pace of the brackets is steady');
// a wrong key in between makes the gap to the next right key longer; the wrong press itself is not a gap
ev = [{ ch: 'a', want: 'a', t: 0 }, { ch: 'x', want: 'b', t: 200 }, { ch: 'b', want: 'b', t: 900 }, { ch: 'c', want: 'c', t: 1100 }];
eq(gaps(ev), [900, 200]);
eq(pairsOf(ev), [['ab', 900], ['bc', 200]]);
eq(pairsOf(run('a\nb', 100)), [], 'pairs across a line end are left out');
// learning pairs: -> is slow, so it comes first
let st = {};
for (let k = 0; k < 3; k++) st = learnPairs(st, run('p->x', (i, c) => c === '>' ? 640 : 180));
eq(st['->'], [3, 1920]); eq(slowest(st, 2), [['->', 640, 3], ['>x', 180, 3]]);
eq(slowest(learnPairs({}, run('p->x', 100)), 5), [], 'a pair needs three goes before it is judged');
eq(slowest(learnPairs({}, run('p->x', 100)), 5, 1).length, 3);
eq(averagePair(st), Math.round((1920 + 540 + 540) / 9));
eq(learnPairs({}, run('ab', 9000)).ab, [1, 3000], 'a gap counts for 3 seconds at most');
ok(Object.keys(learnPairs(st, run('abcdefghijklmnopqrstuvwxyz', 100), 5)).length === 5, 'the table is capped');
ok('->' in learnPairs(st, run('abcdefghijklmnopqrstuvwxyz', 100), 5), 'and keeps the pairs typed most');
// the pair drill picks lines that hold the slow pair
const lines = ['let a = 1', 'voice->phase += voice->step;', 'p->x = 0;', 'tone(440, 1)'];
eq(pairDrill(st, lines, { count: 1 }), 'voice->phase += voice->step;', 'the line with the pair most often');
eq(pairDrill({}, lines), '', 'nothing to go on yet');
eq(secondsAt('abcde'.repeat(25), 25), 60); eq(secondsAt('a\n    b', 60), 1, 'leading spaces are not typed');
eq([level(10), level(15), level(25), level(40)], ['finding the keys', 'working pace', 'fluent', 'at speed']);

// ---------------------------------------------------------------- the shell
const argv = l => parseLine(l).stages.map(s => s.argv);
eq(argv('git commit -m "fix: don\'t clip the output"'), [['git', 'commit', '-m', "fix: don't clip the output"]]);
eq(argv('git commit -m fix the bug'), [['git', 'commit', '-m', 'fix', 'the', 'bug']], 'without quotes the message is three items');
ok(!parseLine("git commit -m 'don't clip'").ok, "an apostrophe inside single quotes leaves a quote open");
ok(/quote>/.test(parseLine("git commit -m 'don't clip'").error));
eq(argv("git commit -m 'don'\\''t clip'"), [['git', 'commit', '-m', "don't clip"]], "the '\\'' idiom");
let p = parseLine('grep -rn "TODO: fix" src/ | wc -l');
eq(p.stages.map(s => s.argv), [['grep', '-rn', 'TODO: fix', 'src/'], ['wc', '-l']]); eq(p.joins, ['|']);
p = parseLine('make -j8 2>&1 | tee build.log');
eq(p.stages[0].argv, ['make', '-j8']); eq(p.stages[0].redirects, [{ fd: 2, op: '>&', target: '1' }]); eq(p.stages[1].argv, ['tee', 'build.log']);
p = parseLine('make clean && make -j8'); eq(p.joins, ['&&']); eq(p.stages.length, 2);
p = parseLine('./build/synth --seconds 2 > out.raw');
eq(p.stages[0].argv, ['./build/synth', '--seconds', '2'], 'a number with a space after it is an argument'); eq(p.stages[0].redirects, [{ fd: 1, op: '>', target: 'out.raw' }]);
eq(parseLine('make 2> err.log >> all.log < in.txt').stages[0].redirects, [{ fd: 2, op: '>', target: 'err.log' }, { fd: 1, op: '>>', target: 'all.log' }, { fd: 0, op: '<', target: 'in.txt' }]);
eq(parseLine('find . -name *.tal').stages[0].words[3], { text: '*.tal', expands: 'glob' });
eq(parseLine("find . -name '*.tal'").stages[0].words[3], { text: '*.tal', expands: null });
eq(parseLine('find . -name \\*.tal').stages[0].words[3], { text: '*.tal', expands: null });
eq(parseLine('find . -name "*.tal"').stages[0].words[3], { text: '*.tal', expands: null });
eq(parseLine('echo "$HOME" \'$HOME\' ~/x a~b $(date) x[1]').stages[0].words.map(w => w.expands), [null, 'var', null, 'home', null, 'cmd', 'glob']);
eq(argv('xxd -l 16 my\\ patch.rom'), [['xxd', '-l', '16', 'my patch.rom']]);
eq(argv('xxd -l 16 my patch.rom')[0].length, 5);
eq(argv('echo a#b #comment'), [['echo', 'a#b']]);
eq(argv('echo "a\\nb" "q\\"q" "c:\\\\x" \'a\\b\''), [['echo', 'a\\nb', 'q"q', 'c:\\x', 'a\\b']], 'what a backslash does depends on the quotes around it');
eq(argv("echo '' \"\""), [['echo', '', '']], 'an empty pair of quotes is still an argument');
ok(!parseLine('ls |').ok); ok(!parseLine('| wc').ok); ok(!parseLine('echo hi >').ok); ok(!parseLine('echo "hi').ok); ok(!parseLine('echo hi\\').ok);
eq(parseLine('make ; ls').joins, [';']); eq(parseLine('make &').joins, ['&']); eq(parseLine('').stages, []);
const sc = parseScript('# a note\n\ngit status\nmake -j8 | tee log\n');
eq(sc.map(c => c.line), [3, 4]); eq(argvOf(sc, 2, 1), ['tee', 'log']); eq(argvOf(sc, 3), null);

// ---------------------------------------------------------------- the lessons
eq(track.lessons.slice(0, 7).map(l => l.id), ['home', 'reach', 'brackets', 'punctuation', 'symbols', 'esolang', 'editor'], 'the first chapter is where it was');
eq(track.lessons.slice(7).map(l => l.id), ['c-hands', 'lua-hands', 'stack-hands', 'terminal', 'flow']);
eq(track.puzzles.map(p => p.id), ['keys-brackets', 'keys-c', 'keys-tal', 'keys-polyglot', 'keys-relay']);
ok(deepLessons[0].chapter && deepLessons[0].chapterNote, 'the first new lesson opens the chapter');
eq(new Set(track.lessons.map(l => l.id)).size, track.lessons.length);
const perfect = (text, ms = 300) => { const ev = run(toType(text).join(''), ms); return Object.assign(score(ev, text), { steady: steadiness(ev).steady }); };
let quizzes = 0, hunts = 0;
for (const l of [...deepLessons, ...deepPuzzles.map(p => ({ id: p.id, bench: p.bench, steps: [p], puzzle: true }))]) {
  if (!l.puzzle) ok(l.steps.length >= 4 && l.steps.length <= 7, `${l.id} has ${l.steps.length} steps`);
  for (const [i, s] of l.steps.entries()) {
    const where = `${l.id} step ${i + 1}`, bench = s.bench !== undefined ? s.bench : l.bench;
    if (s.quiz) { quizzes++; ok(s.quiz.options[s.quiz.answer] && s.quiz.why && bench === null, where + ': a quiz with an answer, a why and no bench'); continue; }
    ok(s.check && s.solution !== undefined && track.benches[bench], where + ': a check, a solution, a bench');
    if (bench === 'drill') {
      for (const ch of s.code) ok(ch === '\n' || keyOf(ch), `${where}: ${JSON.stringify(ch)} is on the keyboard`);
      ok(s.code.split('\n').every(line => line.length <= 90 && !/\s$/.test(line)), where + ': no line too long, none ending in a space');
      const r = perfect(s.code);                               // the self-test's run: every key right, 300 ms apart
      eq(s.check(r), true, where + ': a perfect run at 40 words a minute passes');
      ok(typeof s.check(Object.assign({}, r, { done: false })) === 'string', where + ': an unfinished run does not');
      ok(typeof s.check(Object.assign({}, r, { accuracy: 70 })) === 'string', where + ': a careless one does not');
      if (s.drill.clock) { ok(s.drill.clock > r.seconds, where + ': the clock can be met'); ok(typeof s.check(Object.assign({}, r, { seconds: s.drill.clock + 1 })) === 'string', where + ': and can be missed'); }
    }
    if (bench === 'golf') {
      eq(demoKeys(s.golf.demo), s.golf.par, where + ': the par is the demo\'s key count');
      ok(s.golf.par <= s.golf.budget && s.golf.budget < neat(s.golf.target).length / 2, where + ': the budget is far under retyping');
      eq(s.check({ code: s.solution, keys: s.golf.par }), true, where);
      ok(typeof s.check({ code: s.code, keys: 0 }) === 'string', where + ': the start is not the answer');
      ok(/keys/.test(s.check({ code: s.solution, keys: s.golf.budget + 1 })), where + ': too many keys is said');
    }
    if (bench === 'argv') {
      eq(s.check({ cmds: parseScript(s.solution) }), true, where);
      ok(typeof s.check({ cmds: parseScript(s.code) }) === 'string', where + ': the start is not the answer');
    }
    if (bench === 'proof' || (bench === 'argv' && /bug hunt/i.test(s.say))) hunts++;
  }
}
ok(quizzes >= 3 && hunts >= 3, `quizzes ${quizzes}, bug hunts ${hunts}`);
// a slow run misses a speed bar, an uneven one a steadiness bar
const last = deepLessons[4].steps[6];
const paced = deepLessons[0].steps[6];
ok(/words a minute/.test(paced.check(Object.assign(perfect(paced.code), { wpm: 12 }))));
ok(/clock/.test(last.check(Object.assign(perfect(last.code), { seconds: 400 }))));
ok(/Steadiness/.test(last.check(Object.assign(perfect(last.code), { steady: 40 }))));
// the bug hunts differ from their answers by exactly the slips the lesson names
const diff = (a, b) => a.split('\n').map((l, i) => [i + 1, l, b.split('\n')[i]]).filter(x => x[1] !== x[2]).map(x => x[0]);
eq(diff(C_HUNT_BAD, C_HUNT_GOOD), [8]); eq(diff(LUA_HUNT_BAD, LUA_HUNT_GOOD), [6, 7, 8]); eq(diff(TAL_HUNT_BAD, TAL_HUNT_GOOD), [3, 4]);
// the JavaScript program makes sound: a wave between -0.3 and 0.3 that changes pitch every 6000 samples
{
  let fn = null; const mtof = n => 440 * 2 ** ((n - 69) / 12);
  new Function('sound', 'mtof', TEXTS.JS_PROGRAM)(f => { fn = f; }, mtof);
  const out = Array.from({ length: 12000 }, (_, n) => fn(n));
  const crossings = a => a.filter((x, i) => i && a[i - 1] < 0 && x >= 0).length;
  ok(Math.max(...out) > 0.29 && Math.max(...out) <= 0.3 && Math.min(...out) < -0.29, 'JS_PROGRAM is a sine at 0.3');
  ok(Math.abs(crossings(out.slice(0, 6000)) - 220 / 8) <= 1 && Math.abs(crossings(out.slice(6000)) - mtof(60) / 8) <= 1, 'A3 then C4, an eighth of a second each');
}

// ---------------------------------------------------------------- the real tools (skipped where they are not installed)
const find = (...ps) => ps.find(f => fs.existsSync(f));
const CLANG = find('/usr/bin/clang'), LUAJIT = find('/opt/homebrew/bin/luajit', '/usr/local/bin/luajit', '/opt/local/bin/luajit');
const UXNASM = find('/opt/local/bin/uxnasm', '/opt/homebrew/bin/uxnasm', '/usr/local/bin/uxnasm'), UXNCLI = find('/opt/local/bin/uxncli', '/opt/homebrew/bin/uxncli', '/usr/local/bin/uxncli');
const GFORTH = find('/opt/homebrew/bin/gforth', '/usr/local/bin/gforth', '/opt/local/bin/gforth'), GS = find('/opt/local/bin/gs', '/opt/homebrew/bin/gs', '/usr/local/bin/gs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-keys-'));
const sh = (cmd, args, input) => spawnSync(cmd, args, { cwd: tmp, encoding: 'utf8', input: input || '', timeout: 20000 });
const here = path.dirname(new URL(import.meta.url).pathname);
const skip = (what, n) => { console.log(`(${what} not found: skipped ${n} checks)`); skipped += n; };

if (!CLANG || sh(CLANG, ['--version']).status !== 0) skip('clang', 9); else {
  const cc = (code, extra = []) => { fs.writeFileSync(path.join(tmp, 'main.c'), code); const c = sh(CLANG, ['-O2', '-std=c11', '-I', path.join(here, '../web/examples/c'), ...extra, '-o', 'prog', 'main.c', '-lm']); return c.status !== 0 ? { err: c.stderr } : { out: sh(path.join(tmp, 'prog'), []).stdout, warn: c.stderr }; };
  eq(cc(C_HUNT_GOOD).out, '1\n', 'the C bug hunt, fixed, prints 1');
  let r = cc(C_HUNT_BAD);
  ok(/main\.c:8:\d+: error: .*did you mean to use '->'/.test(r.err) && /invalid suffix 'O' on integer constant/.test(r.err), 'clang names both loud slips on line 8');
  eq(cc(C_HUNT_BAD.replace('m.status & 0xFO', 'm->status & 0xF0')).out, '2\n', 'the quiet slip compiles and counts 2');
  ok(/expected ';' after expression/.test(cc(C_HUNT_GOOD.replace('n++;', 'n++')).err), 'the quiz: a missing ; stops clang');
  r = cc('int main(void) { int vel = 3; if (vel = 0) return 1; return 0; }');
  ok(r.out === '' && /using the result of an assignment as a condition/.test(r.warn), 'the quiz: if (vel = 0) builds, with a warning');
  eq(cc(TEXTS.C_SHAPES).out, 'hello\n', 'the shapes program prints hello');
  ok(!cc(TEXTS.C_PROGRAM, ['-DWW_AUDIO=1']).err, 'the whole C program builds as a Wirewood sound');
  // the loose lines are real C once the names they use exist
  const world = `#include <stdint.h>\n#include <math.h>\n#include "wirewood.h"\ntypedef struct node { float **out; float phase, step; struct node *next; } node;
    typedef struct { volatile uint32_t DIRSET, OUTSET, IN; } port; static port p0; \n#define NRF_P0 (&p0)\nstatic uint8_t DDRB, PORTB; enum { DDB5 = 5, PORTB5 = 5 };\n`;
  ok(!cc(world + `#define BLOCK 96\n${TEXTS.C_FIRMWARE.replace('if (((NRF_P0', 'int pressed = 0; void f(void) { NRF_P0->DIRSET = 1; if (((NRF_P0').replace('pressed = 1;', 'pressed = 1; }').replace(/^NRF_P0->(DIR|OUT)SET.*$/gm, '')}
    void g(node *n, node *voice, node *p, int *dst, int *src, float **in, int i, int x0) { int x = 0; int *pp = &x; ${TEXTS.C_POINTERS.replace(/\*p = 0;\np = &x;/, '*pp = 0; pp = &x;')} }
    void h(float *out, float *buf, uint8_t data, uint8_t hi, uint8_t lo, float x) { float sum = 0; int on = 0; ${TEXTS.C_BLOCKS.split('\n').filter(l => l[0] !== '#').join('\n')} ${TEXTS.C_HEX} ${TEXTS.STEADY_TEXT.replace('gain', '0.5f').replace('phase', 'x').replace('phase += step', 'x += 0.1f')} (void)s; (void)word; (void)on; (void)sum; }
    int main(void) { return 0; }`).err, 'the C drill lines compile');
  ok(!cc(world + `void f(float *out, float *buf) { ${TEXTS.POLYGLOT.split('\n')[0]} } int main(void) { return 0; }`).err, 'the puzzle\'s C line compiles');
}
if (!LUAJIT) skip('luajit', 6); else {
  const lua = code => { fs.writeFileSync(path.join(tmp, 'main.lua'), code); return sh(LUAJIT, ['main.lua']); };
  eq(lua(LUA_HUNT_GOOD).stdout, '60 62 67 \n');
  ok(/main\.lua:8: unexpected symbol near '}'/.test(lua(LUA_HUNT_BAD).stderr), 'Lua stops at the } first');
  ok(/main\.lua:7: attempt to perform arithmetic/.test(lua(LUA_HUNT_BAD.replace('\n  }\n', '\n  end\n')).stderr), 'then at the +');
  eq(lua(LUA_HUNT_GOOD.replace('~= skip', '~= skp')).stdout, '60 62 64 67 \n', 'the misspelt name runs and skips nothing');
  ok(lua(TEXTS.LUA_MARKS).stdout.startsWith('pad 48: 261.6'), 'the first Lua drill runs: the root moved up to middle C');
  eq(lua(TEXTS.LUA_TABLES).stdout.trim().split('\n').pop(), '60\t5', 'the table drill runs: note 60, five steps');
}
if (!UXNASM || !UXNCLI) skip('uxnasm/uxncli', 11); else {
  const tal = code => { fs.rmSync(path.join(tmp, 'a.rom'), { force: true }); fs.writeFileSync(path.join(tmp, 'a.tal'), code); const a = sh(UXNASM, ['a.tal', 'a.rom']); return a.status !== 0 || !fs.existsSync(path.join(tmp, 'a.rom')) ? { err: a.stdout + a.stderr } : { out: sh('/bin/sh', ['-c', `"${UXNCLI}" a.rom </dev/null`]).stdout, rom: [...fs.readFileSync(path.join(tmp, 'a.rom'))].map(b => b.toString(16).padStart(2, '0')).join(' ') }; };
  eq(tal(TAL_HUNT_GOOD).out, 'hi\n');
  ok(/Hexadecimal invalid: #0A.*a\.tal:4/.test(tal(TAL_HUNT_BAD).err), 'uxnasm stops at the capital hex');
  ok(/Label unknown: DE0/.test(tal(TAL_HUNT_BAD.replace('#0A', '#0a')).err), 'then at DE0');
  eq(tal(TAL_HUNT_GOOD.replace('#69 #18', '#69 18')).out, 'h\n', 'the missing # assembles and loses the i');
  ok(/Label unknown: 0x0a/.test(tal('|0100 0x0a #18 DEO BRK').err), 'the quiz: 0x is not Uxntal');
  eq(tal(TEXTS.TAL_RUNES).out, '*****\n', 'the runes drill prints five stars');
  eq(tal(TEXTS.TAL_HELLO).out, 'hello uxn\n', 'the hello drill prints hello uxn');
  const hex = TEXTS.HEX_RUNS.split('\n');
  eq(tal('|0100 #6818 DEO BRK').rom + ' 00', hex[2], 'the raw bytes in the hex drill are that program (uxnasm leaves the last 00 off the file: empty memory is zeros)');
  eq(tal('|0100 ' + hex[2]).out, 'h', 'and typed as raw bytes they run');
  eq(tal('|0100 ' + hex[3]).out, 'hi\n', 'the last hex line prints hi');
  eq(tal(TEXTS.POLYGLOT.split('\n')[3]).out, 'h\n', 'the puzzle\'s Uxntal line runs');
}
eq(Buffer.from(TEXTS.HEX_RUNS.split('\n')[0].split(' ').map(b => parseInt(b, 16))).toString(), 'hello uxn\n', 'the first hex line is that text');
if (!GFORTH) skip('gforth', 2); else {
  fs.writeFileSync(path.join(tmp, 'main.fs'), TEXTS.FORTH_DEFS + '\nstep step 2 beat? . cr\n');
  eq(sh(GFORTH, ['main.fs', '-e', 'bye']).stdout, '27 \n-1 \n', 'the Forth drill runs: 3 cubed, and phase 2 is on a beat of 2');
  fs.writeFileSync(path.join(tmp, 'bad.fs'), ': sq ( n -- n*n ) dup *;\n');
  ok(/Undefined word/.test(sh(GFORTH, ['bad.fs', '-e', 'bye']).stderr), 'a ; without its space is an undefined word');
}
if (!GS) skip('gs', 2); else {
  fs.writeFileSync(path.join(tmp, 'main.ps'), TEXTS.PS_LINES + '\n7 sq =\n');
  const r = sh(GS, ['-q', '-dNODISPLAY', '-dBATCH', '-dNOPAUSE', 'main.ps']);
  eq([r.status, r.stdout.trim()], [0, '49'], 'the PostScript drill runs, and sq squares');
  fs.writeFileSync(path.join(tmp, 'p2.ps'), TEXTS.RELAY.split('\n')[1] + '\n72 72 box\n');
  eq(sh(GS, ['-q', '-dNODISPLAY', '-dBATCH', '-dNOPAUSE', 'p2.ps']).status, 0, 'the puzzle\'s PostScript line runs');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`keys-deep: ${passed} checks passed` + (skipped > 0 ? `, ${skipped} skipped` : ''));
