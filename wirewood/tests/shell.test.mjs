// The shell module: every step solved through the engine, starters that must not pass, and the engine itself.
import { Desk, runScript, makeMachine } from '../web/tracks/shell/desk.js';
import { lessonsA } from '../web/tracks/shell/lessons-a.js';
import { lessonsB } from '../web/tracks/shell/lessons-b.js';

let bad = 0, steps = 0, lines = 0;
const fail = m => { bad++; console.log('FAIL ' + m); };
// track.js pulls in the page's benches; they have no side effects on import
const track = (await import('../web/tracks/shell/track.js')).default;

const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} ${i + 1}`, s.bench || l.bench, s])),
  ...track.puzzles.map(p => [p.id, p.bench, p])];
if (track.lessons.length !== lessonsA.length + lessonsB.length) fail('lesson count');
for (const [name, bench, s] of all) {
  if (s.solution === undefined) { if (!s.quiz || s.quiz.options[s.quiz.answer] === undefined) fail(name + ' has nothing to do'); continue; }
  steps++;
  const solve = bench === 'script' ? runScript(s.solution, s) : new Desk(s.box).play(s.solution).state();
  const v = s.check(solve);
  if (v !== true) fail(`${name}: ${v}\n${solve.runs.map(r => r.all).join('').slice(0, 300)}`);
  const start = bench === 'script' ? runScript(s.code, s) : new Desk(s.box).state();
  if (s.check(start) === true) fail(name + ': the starting state already passes');
}
for (const t of track.tests) if (t.run() !== true) fail(t.name);

// the engine: [command line, expected output | exit code]
const files = { '~/a.txt': 'pear\napple\npear\n', '~/d/x y.wav': 'x\n', '~/d/z.wav': 'zz\n' };
for (const [line, want] of [
  ['pwd', '/Users/you\n'], ['cd d && pwd', '/Users/you/d\n'], ['ls d', 'x y.wav  z.wav\n'], ['echo a  b', 'a b\n'],
  [`echo '$HOME'`, '$HOME\n'], ['echo "$HOME"', '/Users/you\n'], ['echo d/*.wav', 'd/x y.wav d/z.wav\n'], ['echo "d/*"', 'd/*\n'],
  ['ls *.nope', 1], ['cat a.txt | wc -l', /3/], ['sort a.txt | uniq -c | sort -rn', /2 pear/], ['grep -c pear a.txt', '2\n'],
  ['grep none a.txt', 1], ['head -n 1 a.txt', 'pear\n'], ['tail -n 1 a.txt', 'pear\n'], ['sed s/pear/fig/ a.txt', 'fig\napple\nfig\n'],
  [`awk '/app/{print NR}' a.txt`, '2\n'], ['echo a,b,c | cut -d, -f2', 'b\n'], ['echo abc | tr a-z A-Z', 'ABC\n'],
  ['echo hi > n; echo ho >> n; cat n', 'hi\nho\n'], ['cat nope', 1], ['nosuch', 127], ['false; echo $?', '1\n'],
  ['false && echo no || echo yes', 'yes\n'], ['echo $((7 * 6))', '42\n'], ['x=$(echo q); echo "$x$x"', 'qq\n'],
  ['for i in 1 2; do echo $i; done', '1\n2\n'], ['find d -name "z*"', 'd/z.wav\n'], ['find d -type f -print0 | xargs -0 cat', 'x\nzz\n'],
  ['chmod 600 a.txt; ls -l a.txt', /^-rw-------/], ['sh -c "exit 4"', 4], ['export V=1; bash -c \'echo $V\'', '1\n'],
  ['W=1; bash -c \'echo [$W]\'', '[]\n'], ['mkdir -p p/q && ls p', 'q\n'], ['cp d p', 1], ['rm d', 1], ['rm -r d; ls d', 1],
  ['basename /a/b.wav .wav', 'b\n'], ['which ls', '/bin/ls\n'], ['type cd', /builtin/], ['echo one | tee t; cat t', 'one\none\n'],
  ['date +%F', '2026-03-14\n'], ['seq 3 | paste -sd+ -', '1+2+3\n'], ['printf "%s-" a b', 'a-b-'], ['[ -d d ] && echo dir', 'dir\n'],
  ['brew install tree && tree d', /2 files/], ['brew install nothing', 1],
]) {
  lines++;
  const r = makeMachine({ files }).run(line);
  const ok = typeof want === 'number' ? r.code === want : want instanceof RegExp ? want.test(r.out) : r.out === want;
  if (!ok) fail(`${line} -> [${r.code}] ${JSON.stringify(r.all)}`);
}
const pi = makeMachine({ os: 'linux' });
lines += 3;
if (pi.run('apt install tree').code !== 100) fail('apt without sudo');
if (pi.run('sudo apt install tree').code !== 0) fail('apt with sudo');
if (pi.run('cat /etc/shadow').code !== 1) fail('shadow is private');

console.log(`shell: ${steps} steps solved, ${lines} engine lines, ${bad} failures`);
process.exit(bad ? 1 : 0);
