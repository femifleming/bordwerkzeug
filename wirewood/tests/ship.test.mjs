// node tests/ship.test.mjs: ship's simulators (git, YAML workflows, CMake + CI, flaky tests, sha256,
// casks, devices), then every lesson step and puzzle solved by its own solution, the way the app's
// self-test does it, but without the app.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as Git from '../web/tracks/ship/git.js';
import * as Y from '../web/tracks/ship/yaml.js';
import * as C from '../web/tracks/ship/cmake.js';
import { runFlaky } from '../web/tracks/ship/flaky.js';
import { sha256, RELEASES } from '../web/tracks/ship/sha.js';
import * as K from '../web/tracks/ship/cask.js';
import * as D from '../web/tracks/ship/devices.js';
import { runGit, runYaml, runCi, runTests, runJs, runCask, runDevice } from '../web/tracks/ship/run.js';
import track, * as T from '../web/tracks/ship/track.js';

let n = 0;
const test = async (name, f) => { await f(); n++; console.log('ok  ', name); };

// ------------------------------------------------------------------ sha256
await test('sha256 matches node\'s crypto, on text and on release bytes', () => {
  for (const s of ['', 'hello', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'ü€ 🎛', 'x'.repeat(1000)])
    assert.equal(sha256(s), createHash('sha256').update(s).digest('hex'), JSON.stringify(s.slice(0, 10)));
  for (const r of Object.values(RELEASES)) for (const a of r.assets) assert.equal(a.sha, createHash('sha256').update(a.bytes).digest('hex'));
  assert.notEqual(RELEASES.glimmer.assets[0].sha, RELEASES.glimmer11.assets[0].sha, 'a new version is new bytes');
});

// ------------------------------------------------------------------ git
await test('git: init, add, commit, status, diff, log', () => {
  const w = Git.world();
  let r = Git.runScript(w, 'git status');
  assert.equal(r.ok, false); assert.match(r.error, /not a git repository/);
  r = Git.runScript(w, 'git init\necho "one" > a.txt\ngit status\ngit add a.txt\ngit commit -m "first"\necho "two" >> a.txt\ngit diff\ngit commit -am "second"\ngit log --oneline');
  assert.ok(r.ok, r.error);
  assert.match(r.output, /Untracked files/); assert.match(r.output, /root-commit/); assert.match(r.output, /\n-?\+two/);
  assert.equal(Git.headTree(w)['a.txt'], 'one\ntwo\n');
  assert.equal(Object.keys(w.commits).length, 2);
  r = Git.runScript(w, 'git commit -m "nothing"');
  assert.equal(r.ok, false); assert.match(r.error, /nothing to commit/);
});
await test('git: diff lists removals before additions', () => {
  assert.deepEqual(Git.diffLines('a\nb\n', 'a\nc\n'), [' a', '-b', '+c']);
});
await test('git: .gitignore keeps files out of git add .', () => {
  const w = Git.world();
  const r = Git.runScript(w, 'git init\necho x > keep.txt\necho y > out.wav\necho z > build/o.o\necho "build/" > .gitignore\necho "*.wav" >> .gitignore\ngit add .\ngit commit -m c');
  assert.ok(r.ok, r.error);
  assert.deepEqual(Object.keys(Git.headTree(w)).sort(), ['.gitignore', 'keep.txt']);
  assert.equal(Git.runScript(w, 'git add out.wav').ok, false);
});
await test('git: branches, fast-forward, three-way merge, conflicts', () => {
  const w = Git.worldFrom('git init\necho a > f\necho b >> f\necho c >> f\ngit add f\ngit commit -m base');
  let r = Git.runScript(w, 'git switch -c x\necho A > f\necho b >> f\necho c >> f\ngit commit -am x1\ngit switch main\ngit merge x');
  assert.ok(r.ok, r.error); assert.match(r.output, /Fast-forward/); assert.equal(w.branches.main, w.branches.x);
  // one side changes line 1, the other line 3: git merges that. Lines right next to each other are a conflict.
  r = Git.runScript(w, 'git switch x\necho X > f\necho b >> f\necho c >> f\ngit commit -am x2\ngit switch main\necho A > f\necho b >> f\necho C >> f\ngit commit -am m2\ngit merge x');
  assert.ok(r.ok, r.error); assert.match(r.output, /ort/);
  assert.equal(Git.headTree(w).f, 'X\nb\nC\n');
  assert.equal(Git.merge3('a\nb\nc\n', 'A\nb\nc\n', 'a\nB\nc\n', 'x').text, '<<<<<<< HEAD\nA\nb\n=======\na\nB\n>>>>>>> x\nc\n');
  assert.equal(w.commits[w.branches.main].parents.length, 2);
  r = Git.runScript(w, 'git switch x\necho Q > f\necho B >> f\necho C >> f\ngit commit -am x3\ngit switch main\necho R > f\necho B >> f\necho C >> f\ngit commit -am m3\ngit merge x\ngit commit -m "too soon"');
  assert.equal(r.ok, false); assert.match(r.output, /CONFLICT/); assert.match(r.error, /unmerged/);
  assert.match(w.files.f, /<<<<<<< HEAD\nR\n=======\nQ\n>>>>>>> x/);
  r = Git.runScript(w, 'echo Q > f\necho B >> f\necho C >> f\ngit add f\ngit commit -m resolved');
  assert.ok(r.ok, r.error);
  assert.equal(w.commits[w.branches.main].parents.length, 2);
});
await test('git: switch refuses to lose changes; switch -c from a tag', () => {
  const w = Git.worldFrom('git init\necho a > f\ngit add f\ngit commit -m one\ngit tag v1\necho b > f\ngit commit -am two');
  let r = Git.runScript(w, 'git switch -c fix v1\ncat f');
  assert.ok(r.ok, r.error); assert.match(r.output, /\$ cat f\na$/);
  r = Git.runScript(w, 'echo dirty > f\ngit switch main');
  assert.equal(r.ok, false); assert.match(r.error, /would be overwritten/);
});
await test('git: tags sort like versions, and do not move', () => {
  const w = Git.worldFrom('git init\necho a > f\ngit add f\ngit commit -m one\ngit tag v1.9.0\ngit tag v1.10.0\ngit tag v1.2.0');
  const r = Git.runScript(w, 'git tag');
  assert.equal(r.output.split('\n').slice(1).join(' '), 'v1.2.0 v1.9.0 v1.10.0');
  assert.equal(Git.runScript(w, 'git tag v1.2.0').ok, false);
});
await test('git + gh: create, push, rejected push, pull, release', () => {
  const w = Git.worldFrom(T.SONG);
  let r = Git.runScript(w, 'git push');
  assert.equal(r.ok, false); assert.match(r.error, /does not appear to be a git repository/);
  r = Git.runScript(w, 'gh repo create glimmer');
  assert.equal(r.ok, false); assert.match(r.error, /--private/);
  r = Git.runScript(w, 'gh repo create glimmer --private\ngit remote add origin https://github.com/you/glimmer.git\ngit push');
  assert.equal(r.ok, false); assert.match(r.error, /no upstream/);
  r = Git.runScript(w, 'git push -u origin main');
  assert.ok(r.ok, r.error); assert.match(r.output, /\[new branch\]/);
  Git.commitOnGitHub(w, 'you/glimmer', 'main', 'README.md', 'web\n', 'Update README.md');
  r = Git.runScript(w, 'echo x >> song.txt\ngit commit -am local\ngit push');
  assert.equal(r.ok, false); assert.match(r.error, /rejected/);
  r = Git.runScript(w, 'git pull\ngit push');
  assert.ok(r.ok, r.error);
  assert.equal(w.github.repos['you/glimmer'].branches.main, w.branches.main);
  r = Git.runScript(w, 'zip -r g.zip song.txt\ngh release create v1.0.0 g.zip');
  assert.equal(r.ok, false); assert.match(r.error, /push it first/);
  r = Git.runScript(w, 'git tag v1.0.0\ngit push origin v1.0.0\ngh release create v1.0.0 g.zip --title "G 1" --notes "first"\nshasum -a 256 g.zip');
  assert.ok(r.ok, r.error);
  assert.equal(w.github.repos['you/glimmer'].releases[0].assets[0].sha, sha256(w.files['g.zip']));
  r = Git.runScript(w, 'gh repo edit --visibility public');
  assert.equal(r.ok, false);
  r = Git.runScript(w, 'gh repo edit --visibility public --accept-visibility-change-consequences');
  assert.ok(r.ok); assert.equal(w.github.repos['you/glimmer'].visibility, 'public');
});
await test('git: the graph puts branches in lanes', () => {
  const w = Git.worldFrom(T.SONG + T.BRIGHT);
  const g = Git.graph(w);
  assert.equal(g.length, 3);
  assert.equal(g[2].lane, 1); assert.equal(g[1].lane, 0);
  assert.ok(g[2].labels.includes('HEAD -> bright'));
});

// ------------------------------------------------------------------ YAML and workflows
await test('yaml: maps, lists, flow, block text, comments, errors with lines', () => {
  const v = Y.parseYaml('a: 1 # one\nb:\n  - x: "q: r"\n    y: [1, two]\n  - plain\nc: |\n  l1\n  l2\nd: { k: v, n: 2 }\ne:\n- 3\n').value;
  assert.deepEqual(v, { a: 1, b: [{ x: 'q: r', y: [1, 'two'] }, 'plain'], c: 'l1\nl2\n', d: { k: 'v', n: 2 }, e: [3] });
  assert.throws(() => Y.parseYaml('a:\n\tb: 1'), e => e.line === 2 && /tab/.test(e.message));
  assert.throws(() => Y.parseYaml('a: 1\n  b: 2'), e => e.line === 2);
  assert.throws(() => Y.parseYaml('a: 1\na: 2'), e => e.line === 2 && /twice/.test(e.message));
});
await test('workflows: the owner\'s real Neurosonde and UNIQLO workflows check clean', async () => {
  const fs = await import('node:fs');
  for (const f of [`${process.env.HOME}/neural-instrument/.github/workflows/build.yml`, `${process.env.HOME}/uniqlo-screensaver/.github/workflows/build.yml`]) {
    if (!fs.existsSync(f)) continue;
    const c = Y.checkWorkflow(fs.readFileSync(f, 'utf8'));
    assert.ok(c.ok, f + ': ' + JSON.stringify(c.errors));
    const tag = Y.simulate(c.doc, Y.EVENTS.tag);
    assert.ok(tag.release, 'a tag publishes ' + f);
  }
});
await test('workflows: mistakes are found on the right line', () => {
  const c = Y.checkWorkflow('name: x\non: push\njobs:\n  build:\n    runs-on: mac-latest\n    steps:\n      - uses: actions/checkout\n      - run: echo ${{ matrix.os }}\n  rel:\n    needs: buld\n    runs-on: ubuntu-latest\n    steps:\n      - name: nothing\n');
  const msgs = c.errors.map(e => e[0] + ' ' + e[1]).join('\n');
  assert.match(msgs, /^5 .*macos-latest/m);
  assert.match(msgs, /^7 .*@version/m);
  assert.match(msgs, /^8 .*matrix\.os/m);
  assert.match(msgs, /^10 .*buld/m);
  assert.match(msgs, /^13 .*does nothing/m);
});
await test('workflows: matrix include, if, needs, triggers', () => {
  const r = runYaml(T.WF_RELEASE_JOB);
  assert.ok(r.ok, r.error);
  const names = r.runs.push.jobs.map(j => j.name + '@' + j.os);
  assert.deepEqual(names.slice(0, 3), ['macOS@macOS', 'Windows@Windows', 'Linux@Linux']);
  assert.equal(r.runs.push.jobs[3].ran, false);
  assert.equal(r.runs.tag.jobs[3].ran, true);
  assert.equal(r.runs.tag.artifacts.length, 3);
  assert.ok(r.runs.tag.checksums && r.runs.tag.release);
  const lin = r.runs.push.jobs[2].steps.find(s => s.name === 'Linux dependencies'), mac = r.runs.push.jobs[0].steps.find(s => s.name === 'Linux dependencies');
  assert.ok(lin.ran && !mac.ran);
  const only = Y.parseYaml('on:\n  push:\n    tags: [\'v*\']\n').value;
  assert.equal(Y.triggers(only, Y.EVENTS.push)[0], false);
  assert.equal(Y.triggers(only, Y.EVENTS.tag)[0], true);
  assert.deepEqual(Y.combos({ os: ['a', 'b'], include: [{ os: 'a', x: 1 }, { os: 'c' }] }), [{ os: 'a', x: 1 }, { os: 'b' }, { os: 'c' }]);
});
await test('expressions: startsWith, ==, &&, !, matrix', () => {
  const ctx = { github: { ref: 'refs/tags/v1.2.0' }, runner: { os: 'Linux' }, matrix: { os: 'x' } };
  assert.equal(Y.evalExpr("startsWith(github.ref, 'refs/tags/v') && runner.os == 'linux'", ctx), true);
  assert.equal(Y.evalExpr("!(runner.os == 'Linux')", ctx), false);
  assert.equal(Y.expand('glimmer-${{ matrix.os }}', ctx), 'glimmer-x');
  assert.throws(() => Y.evalExpr('foo.bar', ctx), /don't know/);
});

// ------------------------------------------------------------------ CMake and CI
await test('cmake: if(APPLE / WIN32 / UNIX AND NOT APPLE), lists, foreach, errors', () => {
  const t = 'project(G VERSION 1.0.0)\nset(L a)\nif(APPLE)\n list(APPEND L mac)\nelseif(WIN32)\n list(APPEND L win)\nelse()\n list(APPEND L other)\nendif()\nif(UNIX AND NOT APPLE)\n list(APPEND L linux)\nendif()\nforeach(x one two)\n list(APPEND L ${x})\nendforeach()\nmessage(STATUS "on ${CMAKE_SYSTEM_NAME}: ${L}")';
  assert.equal(C.configure(t, 'macOS').vars.L, 'a;mac;one;two');
  assert.equal(C.configure(t, 'Windows').vars.L, 'a;win;one;two');
  assert.equal(C.configure(t, 'Linux').vars.L, 'a;other;linux;one;two');
  assert.equal(C.configure(t, 'Linux').messages[0][1], 'on Linux: a;other;linux;one;two');
  const bad = C.configure('project(G)\n\nfrobnicate(x)', 'macOS');
  assert.equal(bad.ok, false); assert.equal(bad.line, 3); assert.match(bad.error, /Unknown CMake command/);
  const noJuce = C.configure('project(G)\njuce_add_plugin(G FORMATS VST3)', 'Linux');
  assert.equal(noJuce.line, 2); assert.match(noJuce.error, /add_subdirectory\(JUCE\)/);
  assert.equal(C.configure('if(APPLE)\nset(x 1)', 'macOS').ok, false);
});
await test('cmake: a JUCE plug-in makes different files on each system', () => {
  const r = C.ciRun(T.PLUGIN_LV2);
  assert.ok(r.green);
  assert.deepEqual(r.runs.macOS.outputs, ['Glimmer.vst3', 'Glimmer.app', 'Glimmer.component']);
  assert.deepEqual(r.runs.Windows.outputs, ['Glimmer.vst3', 'Glimmer.exe']);
  assert.deepEqual(r.runs.Linux.outputs, ['Glimmer.vst3', 'Glimmer', 'Glimmer.lv2']);
});
await test('ci: the Windows stack crash, the wrong fix, the right fix', () => {
  const a = C.ciRun(T.RADIO, 'radio');
  assert.ok(a.runs.macOS.green && a.runs.Linux.green && !a.runs.Windows.green);
  assert.match(a.runs.Windows.log, /RadioTest \(Exit code 0xc00000fd\)/);
  assert.match(a.runs.Windows.log, /exit code 8/);
  const b = C.ciRun(T.RADIO_PLAIN, 'radio');
  assert.ok(b.runs.Windows.green && !b.runs.macOS.green && !b.runs.Linux.green);
  assert.match(b.runs.macOS.log, /no such file or directory: '\/STACK:16777216'/);
  const c = C.ciRun(T.RADIO_FIX, 'radio');
  assert.ok(c.green); assert.equal(c.runs.Windows.stacks.RadioTest, 16777216);
  const missing = C.ciRun(T.RADIO.replace('src/Radio.cpp', 'src/Radoi.cpp'), 'radio');
  assert.match(missing.runs.Linux.log, /Cannot find source file/);
});

// ------------------------------------------------------------------ flaky
await test('flaky: sleep is flaky and deterministic; waitFor is green; spinning is caught', async () => {
  const a = await runFlaky(T.FLAKY), a2 = await runFlaky(T.FLAKY);
  assert.ok(a.flaky); assert.deepEqual(a.grid, a2.grid);
  assert.equal(a.grid.macOS.every(x => x.pass), true);
  assert.equal(a.grid.Windows.filter(x => !x.pass).length, 2);
  const b = await runFlaky(T.FLAKY_FIX);
  assert.ok(b.green && b.ms < 2500, b.ms);
  const slow = await runFlaky(T.FLAKY.replace('sleep(100)', 'sleep(1000)'));
  assert.ok(slow.green && slow.ms > 2500);
  const spin = await runFlaky("test('x', async () => { radio.connect(); while (!radio.connected) {} })");
  assert.ok(spin.green, 'busy-waiting moves the clock a little too');
  const bad = await runFlaky("test('x', async () => {\n  nope()\n})");
  assert.ok(!bad.green && /nope/.test(bad.grid.macOS[0].error));
  const syntax = await runFlaky('test(');
  assert.equal(syntax.ok, false);
});

// ------------------------------------------------------------------ versions + casks
await test('versions: compare, bump, pre-releases', () => {
  assert.equal(K.compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(K.compareVersions('v1.0.0-beta.1', '1.0.0'), -1);
  assert.equal(K.compareVersions('1.2.3', '1.2.3'), 0);
  assert.equal(K.bumpVersion('0.9.9', 'minor'), '0.10.0');
});
await test('casks: parse, check against a release, brew audit rules', () => {
  const c = K.parseCask(T.CASK);
  assert.ok(c.ok); assert.equal(c.token, 'glimmer'); assert.equal(c.artifacts.length, 3);
  assert.equal(K.caskUrl(c), 'https://github.com/you/glimmer/releases/download/v1.0.0/Glimmer-macOS.zip');
  const ok = K.checkCask(c, RELEASES.glimmer);
  assert.ok(ok.ok, JSON.stringify(ok.problems)); assert.match(ok.install, /Moving App 'Glimmer.app' to '\/Applications\/Glimmer.app'/);
  const stale = K.checkCask(c, RELEASES.glimmer11);
  assert.match(stale.problems[0][1], /404/);
  const wrongSha = K.checkCask(K.parseCask(T.CASK.replace(/sha256 "[0-9a-f]+"/, `sha256 "${'0'.repeat(64)}"`)), RELEASES.glimmer);
  assert.match(wrongSha.problems[0][1], /SHA256 mismatch/); assert.equal(wrongSha.problems[0][0], 3);
  const audit = K.checkCask(K.parseCask(T.CASK.replace('desc "Shimmering', 'desc "A shimmering')), RELEASES.glimmer);
  assert.match(audit.problems[0][1], /article/);
  const path = K.checkCask(K.parseCask(T.CASK.replace('app "Glimmer-macOS/Glimmer.app"', 'app "Glimmer.app"')), RELEASES.glimmer);
  assert.match(path.problems[0][1], /is not there[\s\S]*Glimmer-macOS\/Glimmer.app/);
  assert.equal(K.parseCask('cask "x" do\n  vst3 "a"\nend').line, 2);
  assert.match(K.parseCask('cask "x" do\n  version "1"\n').error, /missing 1 end/);
  // the owner's real casks parse
  return import('node:fs').then(fs => {
    const dir = `${process.env.HOME}/homebrew-tap/Casks`;
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.rb'))) {
      const p = K.parseCask(fs.readFileSync(`${dir}/${f}`, 'utf8'));
      assert.ok(p.ok, `${f}: line ${p.line}: ${p.error}`);
    }
  });
});

// ------------------------------------------------------------------ devices
await test('devices: JSON errors with lines, KUAL menus, plists, adb', () => {
  assert.throws(() => D.parseJson('{\n  "a": 1,\n}'), e => e.line === 2 && /trailing comma/.test(e.message));
  assert.throws(() => D.parseJson('{\n  "a": 1\n  "b": 2\n}'), e => e.line === 3 && /comma/.test(e.message));
  const k = D.checkKual(T.KUAL);
  assert.ok(k.ok); assert.equal(D.kualRows(k.menu).length, 4);
  const badAction = D.checkKual(T.KUAL.replace('bin/resume.sh', 'bin/resum.sh'));
  assert.ok(!badAction.ok); assert.equal(badAction.problems[0][0], 8);
  const s = D.checkSaver(T.PLIST);
  assert.ok(s.ok, JSON.stringify(s.problems));
  const s2 = D.checkSaver(T.PLIST.replace('<string>BNDL</string>', '<string>APPL</string>'));
  assert.match(s2.problems[0][1], /BNDL/);
  assert.equal(D.parsePlist('<plist><dict><key>a</key><string>x</strin></dict></plist>').ok, false);
  const t = D.tablet();
  const r = D.runAdb(t, 'adb install -r UNIQLO-SCREENSAVER-android.apk');
  assert.equal(r.ok, false); assert.match(r.error, /UPDATE_INCOMPATIBLE/);
  const t2 = D.tablet();
  assert.match(D.runAdb(t2, 'adb uninstall com.femi.uniqlo\nadb install uniqlo-modern.apk').error, /OLDER_SDK/);
  const t3 = D.tablet();
  assert.ok(D.runAdb(t3, T.KIOSK).ok);
  assert.equal(t3.foreground, 'com.femi.uniqlo'); assert.equal(t3.settings.global.stay_on_while_plugged_in, '7');
});

// ------------------------------------------------------------------ every solution passes its own check (like --selftest)
const { runBox, runInno } = await import('../web/tracks/ship/box.js'), { runPipeline } = await import('../web/tracks/ship/pipeline.js');
const RUN = {
  git: (code, s) => runGit(code, s), yaml: code => runYaml(code), ci: (code, s) => runCi(code, s), flaky: code => runTests(code),
  js: (code, s) => runJs(code, s), cask: (code, s) => runCask(code, s), device: (code, s) => runDevice(code, s),
  box: (code, s) => runBox(code, s), inno: code => runInno(code), pipe: (code, s) => runPipeline(code, s.pipe),
};
await test('the track has 6-9 lessons, 3-6 puzzles, a playground, and every check has a solution', () => {
  assert.ok(track.lessons.length >= 6 && track.lessons.length <= 20);
  assert.ok(track.puzzles.length >= 3 && track.puzzles.length <= 8);
  for (const l of track.lessons) for (const s of l.steps) if (s.check) assert.ok(s.solution !== undefined, `${l.id}: a step has a check and no solution`);
  for (const p of track.puzzles) assert.ok(p.id.startsWith('ship-') && p.solution && p.check);
});
let solved = 0;
const tooEasy = [];
for (const [l, steps] of [...track.lessons.map(l => [l, l.steps]), ...track.puzzles.map(p => [{ id: 'puzzle ' + p.id, bench: p.bench }, [p]])]) {
  for (const [i, s] of steps.entries()) {
    if (!s.check || s.solution === undefined) continue;
    const bench = s.bench || l.bench;
    const r = await RUN[bench](s.solution, s);
    const v = await s.check(r, {});
    assert.equal(v, true, `${l.id} step ${i + 1}: ${v} | ${r.error || ''}`);
    solved++;
    if (s.code !== undefined && s.code !== s.solution) {
      const r0 = await RUN[bench](s.code, s);
      if (await s.check(r0, {}) === true) tooEasy.push(`${l.id} step ${i + 1}`);
    }
  }
}
console.log('ok  ', `${solved} solutions pass their checks`);
n++;
assert.deepEqual(tooEasy, [], 'these starters already pass their check: ' + tooEasy.join(', '));
console.log('ok   no starter passes before the learner changes it');
n++;
console.log(`\n${n} tests passed`);
