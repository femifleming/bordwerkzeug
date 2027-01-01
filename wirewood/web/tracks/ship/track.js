// ship: getting your software out into the world. git from zero, GitHub, version numbers, CMake
// for three systems, GitHub Actions in YAML, reading a red CI log, flaky tests, signing, Homebrew
// casks, and shipping to odd places (a screen saver, a Kindle, an old Fire tablet).
//
// Everything is simulated in JavaScript (git.js, yaml.js, cmake.js, flaky.js, cask.js, devices.js):
// no real git, no network, no devices. The examples are the owner's own: Neurosonde's CI and its
// Windows stack crash, the one Homebrew tap, the UNIQLO screen saver and its Fire tablet kiosk,
// the Kindle Wake Clock.
import { rx } from '../../core/rx.js';
import { FURTHER_GIT } from './lessons-git.js';
import { RELEASING } from './lessons-release.js';
import { gitBench, yamlBench, ciBench, flakyBench, jsBench, caskBench, deviceBench, boxBench, innoBench, pipeBench } from './benches.js';
import { runGit, runYaml, runCi, runTests, runJs, runCask, runDevice, G, ran, call, RELEASES } from './run.js';
import { commitOnGitHub, treeOf, ancestors } from './git.js';
import { sha256 } from './sha.js';
import { bumpVersion, compareVersions } from './cask.js';

// ------------------------------------------------------------------ the editor's colours for this module's languages

const SH = {
  rules: [[/#.*/, 'c'], [/"(?:\\.|[^"\\])*"|'[^']*'/, 's'], [rx(String.raw`(?<![\w.-])(?:git|gh|adb|echo|cat|ls|rm|mv|cp|zip|shasum|touch|mkdir|brew|codesign|xattr)(?=\s|$)`), 'k'],
    [/\b(?:init|status|add|commit|log|diff|show|branch|switch|checkout|merge|tag|remote|push|pull|fetch|restore|repo|release|create|edit|install|uninstall|shell|devices|settings|put|get|am|start|input|keyevent|getprop)\b/, 'f'],
    [rx(String.raw`(?<=\s)--?[\w-]+`), 'v'], [/>>?/, 'p'], [/\b\d+(?:\.\d+)*\b/, 'n']],
  words: ['git init', 'git status', 'git add', 'git commit -m', 'git commit -am', 'git log --oneline', 'git diff', 'git branch', 'git switch', 'git switch -c', 'git merge', 'git tag', 'git remote add origin', 'git push', 'git push -u origin main', 'git pull', 'gh repo create', 'gh release create', 'adb install -r', 'adb uninstall', 'adb push', 'adb shell'],
  comment: '#', pairs: '""\'\'', balance: false, word: /[\w.\-/]/,
};
const YAML = {
  rules: [[/#.*/, 'c'], [/\$\{\{[^}]*\}\}/, 'm'], [/"(?:\\.|[^"\\])*"|'[^']*'/, 's'], [rx(String.raw`(?<=^|\n)\s*(?:- )?[\w.-]+(?=:(?:\s|$))`), 'f'], [rx(String.raw`(?<=^|\n)\s*-(?=\s)`), 'p'],
    [/\b(?:true|false|null)\b/, 'k'], [/\b\d+(?:\.\d+)?\b/, 'n'], [/[|>]-?$/, 'p']],
  words: ['name:', 'on:', 'push:', 'pull_request:', 'workflow_dispatch:', 'branches:', 'tags:', 'jobs:', 'runs-on:', 'steps:', 'uses:', 'run:', 'with:', 'needs:', 'if:', 'strategy:', 'matrix:', 'include:', 'fail-fast:', 'ubuntu-latest', 'macos-latest', 'windows-latest', 'actions/checkout@v4', 'actions/upload-artifact@v4', 'actions/download-artifact@v4', 'softprops/action-gh-release@v2', 'startsWith(github.ref, \'refs/tags/v\')', 'matrix.os', 'runner.os'],
  comment: '#', pairs: '""\'\'[]{}', balance: false, word: /[\w.\-/@:]/,
};
const CMAKE = {
  rules: [[/#.*/, 'c'], [/"(?:\\.|[^"\\])*"/, 's'], [/\$\{\w+\}/, 'v'], [/\b[A-Za-z_]\w*(?=\s*\()/, 'f'], [/\b[A-Z][A-Z0-9_]{1,}\b/, 'k'], [/[()]/, 'p'], [/\b\d+(?:\.\d+)*\b/, 'n']],
  words: ['cmake_minimum_required', 'project', 'add_subdirectory', 'set', 'list(APPEND', 'if(APPLE)', 'if(WIN32)', 'if(UNIX AND NOT APPLE)', 'elseif', 'else()', 'endif()', 'message(STATUS', 'juce_add_plugin', 'target_sources', 'target_link_options', 'target_link_libraries', 'add_executable', 'add_test', 'enable_testing()', 'FORMATS', 'PRIVATE', 'CMAKE_SYSTEM_NAME'],
  comment: '#', pairs: '()""', word: /[\w${}]/,
};
const RUBY = {
  rules: [[/#(?!\{).*/, 'c'], [/"(?:\\.|[^"\\])*"|'[^']*'/, 's'], [/\b(?:cask|do|end)\b/, 'k'], [rx(String.raw`(?<=^|\n)\s*[a-z_0-9]+(?=\s)`), 'f'], [/:[a-z_]+/, 'v'], [/\b\d+(?:\.\d+)*\b/, 'n']],
  words: ['cask', 'version', 'sha256', 'url', 'name', 'desc', 'homepage', 'app', 'vst3_plugin', 'audio_unit_plugin', 'screen_saver', 'depends_on macos:', 'zap trash:', 'livecheck do', 'end', '#{version}'],
  comment: '#', pairs: '""', balance: false,
};
const JSON_L = {
  rules: [[/"(?:\\.|[^"\\])*"(?=\s*:)/, 'f'], [/"(?:\\.|[^"\\])*"/, 's'], [/\b(?:true|false|null)\b/, 'k'], [/-?\b\d+(?:\.\d+)?\b/, 'n'], [/[{}[\],:]/, 'p']],
  words: ['"items"', '"name"', '"priority"', '"action"', '"exitmenu"', '"params"', 'true', 'false'],
  comment: '//', pairs: '{}[]""',
};
const XML = {
  rules: [[/<!--[\s\S]*?-->/, 'c'], [/<\?[^>]*\?>|<![^>]*>/, 'm'], [/<\/?(?:key)>/, 'f'], [/<\/?[\w]+\s*\/?>|<[\w]+[^>]*>/, 'k']],
  words: ['<key>', '</key>', '<string>', '</string>', '<dict>', '</dict>', 'CFBundleExecutable', 'CFBundleIdentifier', 'CFBundleName', 'CFBundlePackageType', 'CFBundleShortVersionString', 'CFBundleVersion', 'NSPrincipalClass'],
  comment: ['<!--', '-->'], pairs: '""', balance: false,
};

// ------------------------------------------------------------------ shared starting points

const SONG = `git init
echo "a quiet loop at 92 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git add song.txt
git commit -m "first sketch"
echo "# glimmer" > README.md
git add README.md
git commit -m "a readme"
`;
const ONLINE = SONG + `gh repo create glimmer --private
git remote add origin https://github.com/you/glimmer.git
git push -u origin main
`;
const BRIGHT = `git switch -c bright
echo "a bright loop at 124 bpm" > song.txt
echo "kick on one, hat on the ands" >> song.txt
echo "end on a long chord" >> song.txt
git commit -am "brighter, faster"
`;

const PLUGIN = `cmake_minimum_required(VERSION 3.22)
project(Glimmer VERSION 1.0.0 LANGUAGES CXX)
add_subdirectory(JUCE)            # JUCE's own CMake: brings juce_add_plugin

set(FORMATS VST3 Standalone)      # the plug-in formats every system makes

juce_add_plugin(Glimmer
    PRODUCT_NAME "Glimmer"
    FORMATS \${FORMATS})
target_sources(Glimmer PRIVATE src/Glimmer.cpp src/Editor.cpp)
`;
const PLUGIN_AU = PLUGIN.replace('set(FORMATS VST3 Standalone)      # the plug-in formats every system makes\n',
  'set(FORMATS VST3 Standalone)      # the plug-in formats every system makes\nif(APPLE)\n    list(APPEND FORMATS AU)\nendif()\n');
const PLUGIN_LV2 = PLUGIN_AU.replace('if(APPLE)\n    list(APPEND FORMATS AU)\nendif()\n', 'if(APPLE)\n    list(APPEND FORMATS AU)\nendif()\nif(UNIX AND NOT APPLE)\n    list(APPEND FORMATS LV2)\nendif()\n');

const RADIO = `cmake_minimum_required(VERSION 3.22)
project(Glimmer VERSION 1.2.0 LANGUAGES CXX)
enable_testing()

# two test programs; ctest runs them on every machine
add_executable(CoreCheck tests/CoreCheck.cpp src/Core.cpp)
add_executable(RadioTest tests/RadioTest.cpp src/Radio.cpp)
add_test(NAME CoreCheck COMMAND CoreCheck)
add_test(NAME RadioTest COMMAND RadioTest)
`;
const RADIO_PLAIN = RADIO + `
target_link_options(RadioTest PRIVATE /STACK:16777216)
`;
const RADIO_FIX = RADIO + `
# Windows gives a program 1 MB of stack (macOS and Linux 8 MB);
# RadioTest keeps 1.5 MB of audio there, so on Windows it gets 16 MB
if(WIN32)
    target_link_options(RadioTest PRIVATE /STACK:16777216)
endif()
`;

const WF_HELLO = `name: build
on: push

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "hello from a runner"
`;
const WF_BUILD = `name: build
on: push

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Configure
        run: cmake -B build -DCMAKE_BUILD_TYPE=Release
      - name: Build
        run: cmake --build build --config Release
      - name: Test
        run: ctest --test-dir build -C Release --output-on-failure
`;
const WF_MATRIX = `name: build
on: push

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        os: [macos-latest, windows-latest, ubuntu-latest]
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - name: Configure
        run: cmake -B build -DCMAKE_BUILD_TYPE=Release
      - name: Build
        run: cmake --build build --config Release
      - name: Test
        run: ctest --test-dir build -C Release --output-on-failure
`;
const WF_ART = WF_MATRIX + `      - uses: actions/upload-artifact@v4
        with:
          name: glimmer-\${{ matrix.os }}
          path: build/Glimmer_artefacts
`;
const WF_RELEASE = `name: build
on:
  push:
    branches: [ main ]
    tags: [ 'v*' ]
  pull_request:

permissions:
  contents: write

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - name: macOS
            os: macos-latest
            package: Glimmer-macOS.zip
          - name: Windows
            os: windows-latest
            package: Glimmer-Windows.zip
          - name: Linux
            os: ubuntu-22.04
            package: Glimmer-Linux.tar.gz
    name: \${{ matrix.name }}
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - name: Linux dependencies
        if: runner.os == 'Linux'
        run: sudo apt-get install -y libasound2-dev libfreetype-dev ninja-build
      - name: Configure
        run: cmake -B build -DCMAKE_BUILD_TYPE=Release
      - name: Build
        run: cmake --build build --config Release
      - name: Test
        run: ctest --test-dir build -C Release --output-on-failure
      - name: Package
        shell: bash
        run: ci/package.sh "\${{ matrix.name }}" build
      - uses: actions/upload-artifact@v4
        with:
          name: \${{ matrix.package }}
          path: dist/\${{ matrix.package }}
`;
const WF_RELEASE_JOB = WF_RELEASE + `
  release:
    if: startsWith(github.ref, 'refs/tags/v')
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/download-artifact@v4
        with:
          path: packages
          merge-multiple: true
      - name: Checksums
        run: cd packages && sha256sum * > SHA256SUMS.txt
      - uses: softprops/action-gh-release@v2
        with:
          files: packages/*
          generate_release_notes: true
`;

const FLAKY = `test('the radio connects', async () => {
  radio.connect('kiwisdr.example')
  await sleep(100)                       // "surely 100 ms is enough"
  expect(radio.connected, 'connected after 100 ms')
})
`;
const FLAKY_FIX = `test('the radio connects', async () => {
  radio.connect('kiwisdr.example')
  await waitFor(() => radio.connected, 5000)
  expect(radio.connected, 'connected')
})
`;

const g = RELEASES.glimmer, g11 = RELEASES.glimmer11, drift = RELEASES.drift;
const CASK_START = `cask "glimmer" do
  version "1.0.0"
  sha256 ""

  url "https://github.com/you/glimmer/releases/download/v#{version}/Glimmer-macOS.zip"
  name ""
  desc ""
  homepage "https://github.com/you/glimmer"

  # your turn: what to install, from inside the zip
end
`;
const CASK = `cask "glimmer" do
  version "1.0.0"
  sha256 "${g.assets[0].sha}"

  url "https://github.com/you/glimmer/releases/download/v#{version}/Glimmer-macOS.zip"
  name "Glimmer"
  desc "Shimmering delay that smears notes into chords"
  homepage "https://github.com/you/glimmer"

  app "Glimmer-macOS/Glimmer.app"
  audio_unit_plugin "Glimmer-macOS/Glimmer.component"
  vst3_plugin "Glimmer-macOS/Glimmer.vst3"
end
`;
const CASK11 = CASK.replace('version "1.0.0"', 'version "1.1.0"').replace(g.assets[0].sha, g11.assets[0].sha);

const PLIST_START = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Drift</string>
  <key>CFBundleIdentifier</key>
  <string>com.you.drift</string>
  <key>CFBundleExecutable</key>
  <string>drift</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>2.0.1</string>
  <key>CFBundleVersion</key>
  <string>7</string>
</dict>
</plist>
`;
const PLIST = PLIST_START.replace('<string>drift</string>', '<string>Drift</string>').replace('<string>APPL</string>', '<string>BNDL</string>')
  .replace('  <key>CFBundleVersion</key>', '  <key>NSPrincipalClass</key>\n  <string>DriftView</string>\n  <key>CFBundleVersion</key>');

const KUAL_START = `{
  "items": [
    {
      "name": "Wake Clock",
      "priority": 0,
      "items": [
        { "name": "Install & start clock", "priority": 1, "action": "bin/install.sh", "exitmenu": true },
      ]
    }
  ]
}
`;
const KUAL = `{
  "items": [
    {
      "name": "Wake Clock",
      "priority": 0,
      "items": [
        { "name": "Install & start clock", "priority": 1, "action": "bin/install.sh", "exitmenu": true },
        { "name": "Back to clock", "priority": 2, "action": "bin/resume.sh", "exitmenu": true },
        { "name": "Turn clock off (back to normal Kindle)", "priority": 3, "action": "bin/uninstall.sh", "exitmenu": true }
      ]
    }
  ]
}
`;
const ADB = `adb devices
adb shell getprop ro.build.version.sdk
adb install -r UNIQLO-SCREENSAVER-android.apk
`;
const ADB_FIX = `adb devices
adb shell getprop ro.build.version.sdk
adb uninstall com.femi.uniqlo
adb install -r UNIQLO-SCREENSAVER-android.apk
`;
const KIOSK = ADB_FIX + `adb shell mkdir -p /sdcard/uqmedia
adb push media/ /sdcard/uqmedia/
adb shell settings put global stay_on_while_plugged_in 7
adb shell am start -n com.femi.uniqlo/.MainActivity
`;

// ------------------------------------------------------------------ check helpers

const not = r => r.error ? `It stopped at line ${r.line}: ${r.error.split('\n')[0]}` : null;
const lines = t => (t || '').split('\n').filter(Boolean);
const mainTree = r => G.treeOf(r.w, r.w.branches.main);
const remoteMain = (r, name = 'you/glimmer') => { const p = G.repo(r.w, name); return p && p.branches.main; };
function cases(r, name, list) {
  for (const [args, want] of list) {
    const got = call(r, name, ...args);
    if (got.error) return got.error;
    if (got.value !== want) return `${name}(${args.map(a => JSON.stringify(a)).join(', ')}) gave ${JSON.stringify(got.value)}; I wanted ${JSON.stringify(want)}.`;
  }
  return true;
}
const ciOk = r => (r.error ? `line ${r.line}: ${r.error.split('\n')[0]}` : null);
const outputs = (r, os) => (r.runs && r.runs[os] ? r.runs[os].outputs : []);

export default {
  id: 'ship', name: 'ship', tagline: 'git, GitHub, CI, releases, Homebrew, devices', glyph: '⇪', color: '#a8c4b8', ink: '#0f1714', order: 18, hp: 10,
  lang: 'ship-sh',
  css: 'tracks/ship/style.css',
  languages: { 'ship-sh': SH, 'ship-yaml': YAML, 'ship-cmake': CMAKE, 'ship-rb': RUBY, 'ship-json': JSON_L, 'ship-xml': XML },
  about: `<p>Making the thing is half of it. The other half is getting it to people: one folder on your
    Mac becomes a page on GitHub, a release with a download for macOS, Windows and Linux, a
    <code>brew install</code>, a screen saver in System Settings, a menu on a Kindle.</p>
    <p>Here you learn the whole road, with every tool simulated so nothing can break: <b>git</b> from the
    first commit to merges and tags, <b>GitHub</b> with remotes and releases, <b>version numbers</b>,
    <b>CMake</b> as one recipe for three systems, <b>GitHub Actions</b> in YAML with a build matrix,
    <b>reading a red CI log</b> (Neurosonde's real Windows crash), <b>flaky tests</b>, signing,
    <b>Homebrew casks</b> with real sha256s, and shipping to odd places: a <code>.saver</code>, a Kindle's
    KUAL menu, an old Fire tablet over adb.</p>`,
  benches: { git: gitBench, yaml: yamlBench, ci: ciBench, flaky: flakyBench, js: jsBench, cask: caskBench, device: deviceBench, box: boxBench, inno: innoBench, pipe: pipeBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'commits', title: 'a folder with a memory', minutes: 12, bench: 'git',
      blurb: 'git from zero: a repository, commits, status, diff, log, .gitignore',
      steps: [
        {
          say: `<p><b>git</b> is a program that remembers every version of a folder. You tell it "remember
            the folder as it is now, and here's a note about why", and it keeps that snapshot forever. Later you
            can see what changed, go back, or try two ideas side by side.</p>
            <p>The editor here is a pretend <b>Terminal</b>: one command a line, run top to bottom. Nothing touches
            your real files. Three commands to start:</p>
            <ul><li><code>git init</code> turns the folder into a <b>repository</b> ("repo"): a folder git
            watches. Its memory lives in a hidden folder called <code>.git</code>.</li>
            <li><code>echo "words" &gt; song.txt</code> writes the words into a file. <code>&gt;</code> pours
            whatever is on its left into the file on its right (and replaces what was there).</li>
            <li><code>git status</code> asks git what it sees.</li></ul>
            <p>Lines starting with <code>#</code> are comments, like <code>&lt;!-- --&gt;</code>.</p>`,
          task: `Run it, and read what <code>git status</code> says about <code>song.txt</code>.`,
          code: `git init\necho "a quiet loop at 92 bpm" > song.txt\ngit status\n`,
          check: r => not(r) || (r.w.repo && r.w.files['song.txt'] && G.said(r, 'Untracked') ? true : 'Keep the three lines: git init, the echo, git status.'),
          solution: `git init\necho "a quiet loop at 92 bpm" > song.txt\ngit status\n`,
        },
        {
          say: `<p>"Untracked" means git sees the file but isn't remembering it. Remembering takes two moves:</p>
            <ul><li><code>git add song.txt</code> puts the file into the <b>staging area</b>: the box of things
            that will go into the next snapshot.</li>
            <li><code>git commit -m "first sketch"</code> seals the box. A <b>commit</b> is one snapshot of every
            file git remembers, plus your message (<code>-m</code>), plus a pointer to the commit before it.</li></ul>
            <p>Each commit gets an <b>id</b> like <code>6005ac9</code>: a fingerprint of its contents (a
            <b>hash</b>, more on those in the Homebrew lesson). Watch the dot appear on the right.</p>`,
          task: `Add <code>song.txt</code> and commit it with a message, then <code>git status</code> again.`,
          code: `git init\necho "a quiet loop at 92 bpm" > song.txt\n# your turn: git add, then git commit -m "..."\ngit status\n`,
          check: r => {
            if (not(r)) return not(r);
            if (!G.commits(r.w).length) return 'No commit yet: git add song.txt, then git commit -m "first sketch".';
            if (!mainTree(r)['song.txt']) return 'The commit doesn\'t have song.txt in it: add it before you commit.';
            return G.said(r, 'working tree clean') ? true : 'Finish with git status: it should say the working tree is clean.';
          },
          hints: ['<code>git add song.txt</code> on one line, <code>git commit -m "first sketch"</code> on the next.'],
          solution: `git init\necho "a quiet loop at 92 bpm" > song.txt\ngit add song.txt\ngit commit -m "first sketch"\ngit status\n`,
        },
        {
          say: `<p>Now change the file. <code>&gt;&gt;</code> (two arrows) adds a line to the end instead of
            replacing the file. Then <code>git diff</code> shows what changed since the last snapshot: lines
            starting with <code>+</code> were added, <code>-</code> removed. It's how you read every change
            before you keep it.</p>
            <p>Then keep it: another <code>git add</code> and <code>git commit</code>. (A shortcut:
            <code>git commit -am "..."</code> adds every file git already knows and commits, in one go.)
            <code>git log --oneline</code> lists the commits, newest first.</p>`,
          task: `After the <code>git diff</code>, commit the change and end with <code>git log --oneline</code>.`,
          code: `git init\necho "a quiet loop at 92 bpm" > song.txt\ngit add song.txt\ngit commit -m "first sketch"\necho "kick on one, hat on the ands" >> song.txt\ngit diff\n# your turn\n`,
          check: r => {
            if (not(r)) return not(r);
            if (!G.said(r, '+kick on one')) return 'Keep the git diff line: it should show +kick on one.';
            if (G.commits(r.w).length < 2) return 'Commit the change: git commit -am "drums".';
            return G.said(r, '(HEAD -> main)') ? true : 'End with git log --oneline to see both commits.';
          },
          solution: `git init\necho "a quiet loop at 92 bpm" > song.txt\ngit add song.txt\ngit commit -m "first sketch"\necho "kick on one, hat on the ands" >> song.txt\ngit diff\ngit commit -am "drums"\ngit log --oneline\n`,
        },
        {
          say: `<p>In that log, <code>HEAD -&gt; main</code> means: you are on the <b>branch</b> called
            <code>main</code> (more on branches next lesson), and HEAD is "where you are now". Every new commit
            points back at the one before it, so the history is a chain you can walk back along.</p>`,
          quiz: { q: 'What does one commit hold?', options: ['only the lines you changed', 'a snapshot of every file git remembers, your message, and a link to the commit before', 'a copy of the whole computer'], answer: 1,
            why: 'Yes. git stores it cleverly (unchanged files are shared between snapshots), but each commit is the whole folder as it was.',
            wrong: { 0: 'That\'s what git diff shows you, but the commit itself is the whole snapshot: that\'s why you can go back to any one of them.' } },
        },
        {
          say: `<p>Some files should never go into git: build folders (they can be remade), renders, and big
            media. Your UNIQLO screen saver keeps its 750 MB of films <i>out</i> of git; they ride along on a
            GitHub release instead.</p>
            <p>A file called <code>.gitignore</code> lists them, one pattern a line: <code>build/</code> is a
            whole folder, <code>*.wav</code> is every file ending in .wav (<code>*</code> means "anything").
            Then <code>git add .</code> (dot = "everything here") skips them.</p>`,
          task: `Write a <code>.gitignore</code> with <code>build/</code> and <code>*.wav</code>, then <code>git add .</code> and commit. Only song.txt and .gitignore should be in the commit.`,
          code: `git init\necho "a quiet loop at 92 bpm" > song.txt\necho "RIFF....WAVE (12 MB of audio)" > render.wav\necho "compiled bits" > build/Glimmer.o\n# your turn: the .gitignore, git add ., git commit\ngit status\n`,
          check: r => {
            if (not(r)) return not(r);
            const t = mainTree(r);
            if (!t['song.txt']) return 'Commit song.txt (git add . then git commit -m "...").';
            if (t['render.wav'] || t['build/Glimmer.o']) return 'The render or the build folder got into the commit: put build/ and *.wav in .gitignore before git add.';
            return t['.gitignore'] ? true : 'Commit the .gitignore too: it\'s part of the project.';
          },
          hints: ['<code>echo "build/" &gt; .gitignore</code> then <code>echo "*.wav" &gt;&gt; .gitignore</code>.'],
          solution: `git init\necho "a quiet loop at 92 bpm" > song.txt\necho "RIFF....WAVE (12 MB of audio)" > render.wav\necho "compiled bits" > build/Glimmer.o\necho "build/" > .gitignore\necho "*.wav" >> .gitignore\ngit add .\ngit commit -m "first sketch, without the renders"\ngit status\n`,
        },
      ],
      outro: `A repository, commits, status, diff, log, .gitignore: that's most of the git you'll type every day.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'branches', title: 'branches and tags', minutes: 14, bench: 'git',
      blurb: 'try an idea on a branch, merge it back, fix a conflict, name a version',
      steps: [
        {
          say: `<p>A <b>branch</b> is just a name that points at a commit. <code>main</code> is the first one.
            When you commit, the branch you're on moves forward to the new commit.</p>
            <p><code>git switch -c bright</code> makes a new branch called <code>bright</code> right here and
            switches to it (<code>-c</code> for create). Now you can try a brighter version of the song without
            touching main. This lesson starts with two commits already made.</p>`,
          task: `Run it, and watch the new lane appear in the picture.`,
          pre: SONG,
          code: BRIGHT + `git log --oneline --all\n`,
          check: r => not(r) || (r.w.branches.bright && r.w.branches.bright !== r.w.branches.main ? true : 'Make the branch, change song.txt, commit on it.'),
          solution: BRIGHT + `git log --oneline --all\n`,
        },
        {
          say: `<p>Switch back with <code>git switch main</code> and git puts the folder back the way main has
            it: <code>song.txt</code> says 92 bpm again. The bright version isn't lost; it's on its branch.
            This is why people try risky things on a branch.</p>`,
          task: `Add <code>git switch main</code> and <code>cat song.txt</code> (<code>cat</code> prints a file).`,
          pre: SONG,
          code: BRIGHT + `# your turn\n`,
          check: r => not(r) || (r.w.head !== 'main' ? 'Switch back: git switch main.' : G.said(r, '$ cat song.txt\na quiet loop at 92 bpm') ? true : 'cat song.txt after switching: it should say 92 bpm again.'),
          solution: BRIGHT + `git switch main\ncat song.txt\n`,
        },
        {
          say: `<p>You like bright. <code>git merge bright</code>, while on main, brings bright's commits into main.
            Here main hasn't moved since bright split off, so git just slides main forward to bright's commit: a
            <b>fast-forward</b>. Nothing to combine.</p>`,
          task: `On main, merge bright.`,
          pre: SONG,
          code: BRIGHT + `git switch main\n# your turn\ngit log --oneline\n`,
          check: r => not(r) || (r.w.branches.main === r.w.branches.bright && G.said(r, 'Fast-forward') ? true : 'git merge bright, after git switch main.'),
          solution: BRIGHT + `git switch main\ngit merge bright\ngit log --oneline\n`,
        },
        {
          say: `<p>Usually both sides move: you change the ending on main while bright changes the tempo. Now a
            merge has real work: git compares both with the commit where they split, takes each side's changes,
            and makes a <b>merge commit</b> with two parents. Different lines changed? It combines them by itself.</p>`,
          task: `Merge bright into main. Then look at song.txt: both changes should be there.`,
          pre: SONG,
          code: BRIGHT + `git switch main\necho "a quiet loop at 92 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a field recording of rain" >> song.txt\ngit commit -am "rain at the end"\n# your turn\ncat song.txt\n`,
          check: r => {
            if (not(r)) return not(r);
            const s = mainTree(r)['song.txt'] || '';
            if (!G.merges(r.w).length) return 'No merge commit yet: git merge bright.';
            return s.includes('124 bpm') && s.includes('rain') ? true : 'song.txt on main should have both the 124 bpm and the rain.';
          },
          solution: BRIGHT + `git switch main\necho "a quiet loop at 92 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a field recording of rain" >> song.txt\ngit commit -am "rain at the end"\ngit merge bright\ncat song.txt\n`,
        },
        {
          say: `<p>When both sides change the <i>same</i> line, git can't guess: that's a <b>conflict</b>. It writes
            both versions into the file between markers and waits for you:</p>
            <pre>&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD\na slow loop at 70 bpm\n=======\na bright loop at 124 bpm\n&gt;&gt;&gt;&gt;&gt;&gt;&gt; bright</pre>
            <p>You write the file the way you want it (no markers), <code>git add</code> it to say "solved", and
            <code>git commit</code> to finish the merge. Conflicts aren't errors, just a question only you can answer.</p>`,
          task: `After the merge, write song.txt your way (all three lines), add it and commit.`,
          pre: SONG,
          code: BRIGHT + `git switch main\necho "a slow loop at 70 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a long chord" >> song.txt\ngit commit -am "slower"\ngit merge bright\ncat song.txt\n# your turn: echo the lines you want > song.txt, git add song.txt, git commit -m "..."\n`,
          check: r => {
            if (not(r)) return not(r);
            const tip = G.tip(r.w, 'main');
            if (!tip || tip.parents.length < 2) return r.w.merging ? 'The merge is waiting: write song.txt, git add song.txt, git commit -m "...".' : 'Merge bright, then finish it with a commit.';
            return /<<<<<<<|>>>>>>>/.test(mainTree(r)['song.txt']) ? 'The markers are still in song.txt.' : true;
          },
          hints: ['Three echo lines (the first with &gt;, the others with &gt;&gt;), then <code>git add song.txt</code> and <code>git commit -m "merge bright"</code>.'],
          solution: BRIGHT + `git switch main\necho "a slow loop at 70 bpm" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a long chord" >> song.txt\ngit commit -am "slower"\ngit merge bright\ncat song.txt\necho "a loop that starts at 70 bpm and speeds up to 124" > song.txt\necho "kick on one, hat on the ands" >> song.txt\necho "end on a long chord" >> song.txt\ngit add song.txt\ngit commit -m "merge bright: slow into fast"\n`,
        },
        {
          say: `<p>A <b>tag</b> is a name for one commit that never moves: a version. <code>git tag v1.0.0</code>
            names the commit you're on. Your projects tag every release (Neurosonde <code>v1.1.0</code>,
            Cirrostratus <code>stages-v1.3.1</code>), and GitHub builds the release from the tag.</p>`,
          task: `Tag this commit <code>v1.0.0</code>.`,
          pre: SONG,
          code: `git log --oneline\n# your turn\ngit tag\n`,
          check: r => not(r) || (r.w.tags['v1.0.0'] && r.w.tags['v1.0.0'] === r.w.branches.main ? true : 'git tag v1.0.0, on main.'),
          solution: `git log --oneline\ngit tag v1.0.0\ngit tag\n`,
        },
        {
          quiz: { q: 'You commit on main after tagging v1.0.0. What moves?', options: ['main moves to the new commit; v1.0.0 stays where it was', 'both move', 'v1.0.0 moves, main stays'], answer: 0,
            why: 'Right: a branch follows your work, a tag marks one moment forever. That\'s why a release is a tag.' },
        },
      ],
      outro: `Branches for trying, merges for keeping, tags for versions. You just drew a real commit graph.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'github', title: 'up to GitHub', minutes: 14, bench: 'git',
      blurb: 'remotes, push and pull, private or public, releases with downloads',
      steps: [
        {
          say: `<p><b>GitHub</b> is a website that keeps a copy of your repository, so it's backed up, shareable,
            and has a place for downloads. A <b>remote</b> is a name for another copy of the repo: by habit the
            GitHub one is called <code>origin</code>.</p>
            <ul><li><code>gh</code> is GitHub's own command-line tool. <code>gh repo create glimmer --private</code>
            makes an empty repo on GitHub. <b>Private</b>: only you can see it. <b>Public</b>: anyone can read
            it (Sondugrande and Tantri went public; Tongval and Oneirophone never leave this Mac).</li>
            <li><code>git remote add origin URL</code> tells your repo where that copy lives.</li>
            <li><code>git push -u origin main</code> sends main's commits up. <code>-u</code> remembers the
            pairing, so next time plain <code>git push</code> is enough.</li></ul>`,
          task: `Run it. GitHub's column fills in on the right.`,
          pre: SONG,
          code: `gh repo create glimmer --private\ngit remote add origin https://github.com/you/glimmer.git\ngit push -u origin main\ngit remote -v\n`,
          check: r => {
            if (not(r)) return not(r);
            const p = G.repo(r.w);
            return p && p.visibility === 'private' && p.branches.main === r.w.branches.main ? true : 'Create the repo (private), add the remote, push main.';
          },
          solution: `gh repo create glimmer --private\ngit remote add origin https://github.com/you/glimmer.git\ngit push -u origin main\ngit remote -v\n`,
        },
        {
          say: `<p>From now on it's a rhythm: change, commit, push. Your repos keep a <code>REQUESTS.md</code>:
            your own typed requests, a line added with each push, so the history of <i>why</i> lives next to the
            history of <i>what</i>.</p>`,
          task: `The repo is on GitHub now. Commit the request log and push it.`,
          pre: ONLINE,
          code: `echo "- 2026-11-29: make a plug-in called glimmer" > REQUESTS.md\ngit add REQUESTS.md\ngit commit -m "start the request log"\n# your turn\n`,
          check: r => {
            if (not(r)) return not(r);
            const m = remoteMain(r);
            return m === r.w.branches.main && treeOf(r.w, m)['REQUESTS.md'] ? true : 'GitHub doesn\'t have it yet: git push.';
          },
          solution: `echo "- 2026-11-29: make a plug-in called glimmer" > REQUESTS.md\ngit add REQUESTS.md\ngit commit -m "start the request log"\ngit push\n`,
        },
        {
          say: `<p>Meanwhile you fixed a typo in the README on github.com, in the browser: that's a commit on
            GitHub your Mac doesn't have (the hollow dot). Now your push is <b>rejected</b>: git won't let you
            throw that commit away.</p>
            <p>The fix is <code>git pull</code>: it fetches GitHub's commits and merges them into yours (a
            different file changed, so it merges by itself). Then push again.</p>`,
          task: `Run it and read the refusal. Then put <code>git pull</code> before the push.`,
          pre: ONLINE,
          setup: w => commitOnGitHub(w, 'you/glimmer', 'main', 'README.md', '# glimmer\nA shimmering delay.\n', 'Update README.md'),
          code: `echo "a shimmer on the long chord" >> song.txt\ngit commit -am "more shimmer"\ngit push\n`,
          check: r => {
            if (not(r)) return not(r);
            const m = remoteMain(r), web = Object.values(r.w.commits).find(c => c.author !== 'you');
            const has = ancestors(r.w, m);
            return has.has(web.id) && has.has(G.commits(r.w).find(c => c.msg === 'more shimmer').id) ? true : 'GitHub should end up with both commits: pull, then push.';
          },
          hints: ['<code>git pull</code> on the line before <code>git push</code>.'],
          solution: `echo "a shimmer on the long chord" >> song.txt\ngit commit -am "more shimmer"\ngit pull\ngit push\n`,
        },
        {
          say: `<p>A <b>release</b> is a page on GitHub for one tag, with files to download (its <b>assets</b>).
            It's what people install, and what Homebrew downloads. Neurosonde's v1.1.0 release has
            <code>Neurosonde-macOS.zip</code>, <code>Neurosonde-Windows.zip</code>, <code>Neurosonde-Linux.tar.gz</code>
            and <code>SHA256SUMS.txt</code>.</p>
            <p>The order: tag, push the tag (tags don't go up with a plain push), zip, then
            <code>gh release create TAG FILES --title "..." --notes "..."</code>.</p>`,
          task: `Make the v1.0.0 release with the zip as its asset.`,
          pre: ONLINE,
          code: `git tag v1.0.0\ngit push origin v1.0.0\nzip -r Glimmer-macOS.zip song.txt README.md\n# your turn: gh release create ...\ngh release list\n`,
          check: r => {
            if (not(r)) return not(r);
            const rel = (G.repo(r.w).releases || []).find(x => x.tag === 'v1.0.0');
            return rel && rel.assets.some(a => a.name.endsWith('.zip')) ? true : 'gh release create v1.0.0 Glimmer-macOS.zip --title "..." --notes "..."';
          },
          solution: `git tag v1.0.0\ngit push origin v1.0.0\nzip -r Glimmer-macOS.zip song.txt README.md\ngh release create v1.0.0 Glimmer-macOS.zip --title "Glimmer 1.0.0" --notes "The first release."\ngh release list\n`,
        },
        {
          say: `<p>One more gh command: <code>gh repo edit --visibility public</code> opens a private repo to
            everyone. gh makes you add <code>--accept-visibility-change-consequences</code>, on purpose.</p>`,
          quiz: { q: 'You make a private repo public. What can people see?', options: ['only the newest files', 'every commit ever made, with every file as it was', 'only the releases'], answer: 1,
            why: 'Yes: the whole history goes public. A password you committed once and deleted later is still in an old commit. Look before you flip it.' },
        },
      ],
      outro: `Remotes, push, pull, releases. Your folder now has a home on the internet, private until you say.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'versions', title: 'numbers that mean something', minutes: 14, bench: 'js', lang: 'js',
      blurb: 'semantic versions, comparing them properly, and a changelog from your commits',
      steps: [
        {
          say: `<p>Your versions look like <code>1.2.0</code>: three numbers, <b>MAJOR.MINOR.PATCH</b>. That's
            <b>semantic versioning</b> ("semver"): each number promises something.</p>
            <ul><li><b>patch</b> (1.2.0 → 1.2.1): fixes only. Nothing new, nothing breaks.</li>
            <li><b>minor</b> (1.1.0 → 1.2.0): new things, old things still work. Neurosonde 1.2 added words,
            scenes, radio and weather: minor.</li>
            <li><b>major</b> (1.x → 2.0.0): something breaks: old presets won't load, a parameter is gone.</li></ul>
            <p>When one number goes up, the ones to its right go back to 0.</p>`,
          quiz: { q: 'Neurosonde is at 1.2.0. You fix a crackle and nothing else. Next version?', options: ['1.2.1', '1.3.0', '2.0.0'], answer: 0,
            why: 'A fix only: the patch number. People can update without worrying.' },
        },
        {
          say: `<p>Let JavaScript do the counting. Two tools you haven't seen:</p>
            <ul><li><code>'1.2.3'.split('.')</code> cuts text at every dot: <code>['1', '2', '3']</code> (still text).</li>
            <li><code>.map(Number)</code> turns each piece into a number: <code>[1, 2, 3]</code>.</li></ul>
            <p>And back to text with a <b>template</b>: backticks, with <code>\${ }</code> holes for values:
            <code>\`\${major}.\${minor}.\${patch}\`</code>. (Like <code>var(--x)</code> in CSS: a hole a value fills.)</p>`,
          task: `Finish <code>bump</code> so all three prints are right.`,
          exports: ['bump'],
          code: `function bump(version, kind) {\n  let parts = version.split('.').map(Number)   // '1.2.3' -> [1, 2, 3]\n  let major = parts[0], minor = parts[1], patch = parts[2]\n  // your turn: for 'major', 'minor' and 'patch', give back the next version\n  return version\n}\n\nprint(bump('1.2.3', 'patch'))   // 1.2.4\nprint(bump('1.2.3', 'minor'))   // 1.3.0\nprint(bump('1.2.3', 'major'))   // 2.0.0\n`,
          check: r => not(r) || cases(r, 'bump', [[['1.2.3', 'patch'], '1.2.4'], [['1.2.3', 'minor'], '1.3.0'], [['1.2.3', 'major'], '2.0.0'], [['0.9.9', 'minor'], '0.10.0'], [['1.5.2', 'patch'], '1.5.3']]),
          hints: ['<code>if (kind === \'major\') return \`\${major + 1}.0.0\`</code>, and the same idea for the other two.'],
          solution: `function bump(version, kind) {\n  let parts = version.split('.').map(Number)\n  let major = parts[0], minor = parts[1], patch = parts[2]\n  if (kind === 'major') return \`\${major + 1}.0.0\`\n  if (kind === 'minor') return \`\${major}.\${minor + 1}.0\`\n  return \`\${major}.\${minor}.\${patch + 1}\`\n}\n\nprint(bump('1.2.3', 'patch'))\nprint(bump('1.2.3', 'minor'))\nprint(bump('1.2.3', 'major'))\n`,
        },
        {
          say: `<p>Run the first line: sorted as text, <code>'1.10.0'</code> comes before <code>'1.9.0'</code>,
            because the character <code>1</code> comes before <code>9</code>. Versions have to be compared
            number by number: major first; only if they're equal, minor; then patch.</p>
            <p>Tags also start with a <code>v</code>: <code>'v1.5.3'.replace('v', '')</code> drops it.</p>`,
          task: `Write <code>newer(a, b)</code>: <code>true</code> when version a is newer than b, else <code>false</code>.`,
          exports: ['newer'],
          code: `print(['1.9.0', '1.10.0'].sort())   // text order: wrong!\n\nfunction newer(a, b) {\n  let x = a.replace('v', '').split('.').map(Number)\n  let y = b.replace('v', '').split('.').map(Number)\n  // your turn: compare x[0] with y[0], then x[1] with y[1], then x[2] with y[2]\n}\n\nprint(newer('1.10.0', '1.9.0'))   // true\nprint(newer('v1.5.2', 'v1.5.3'))  // false\n`,
          check: r => not(r) || cases(r, 'newer', [[['1.10.0', '1.9.0'], true], [['1.9.0', '1.10.0'], false], [['2.0.0', '1.99.99'], true], [['1.2.3', '1.2.3'], false], [['v1.5.3', 'v1.5.2'], true], [['v1.5.2', 'v1.5.3'], false], [['1.2.0', '1.1.9'], true]]),
          hints: ['A loop: <code>for (let i = 0; i &lt; 3; i++) { if (x[i] &gt; y[i]) return true; if (x[i] &lt; y[i]) return false }</code>, then <code>return false</code> (they\'re equal).'],
          solution: `print(['1.9.0', '1.10.0'].sort())\n\nfunction newer(a, b) {\n  let x = a.replace('v', '').split('.').map(Number)\n  let y = b.replace('v', '').split('.').map(Number)\n  for (let i = 0; i < 3; i++) {\n    if (x[i] > y[i]) return true\n    if (x[i] < y[i]) return false\n  }\n  return false\n}\n\nprint(newer('1.10.0', '1.9.0'))\nprint(newer('v1.5.2', 'v1.5.3'))\n`,
        },
        {
          say: `<p>If every commit message starts with what kind of change it is (<code>add:</code>,
            <code>fix:</code>, <code>break:</code>), the next version number writes itself: any break means
            major, else any add means minor, else patch.</p>
            <p><code>list.some(m =&gt; m.startsWith('add:'))</code> asks "does any message start with add:?". <code>bump</code> is already there for you.</p>`,
          task: `Finish <code>nextVersion(last, commits)</code>.`,
          exports: ['nextVersion'],
          code: `function bump(v, kind) {\n  let [a, b, c] = v.split('.').map(Number)\n  return kind === 'major' ? \`\${a + 1}.0.0\` : kind === 'minor' ? \`\${a}.\${b + 1}.0\` : \`\${a}.\${b}.\${c + 1}\`\n}\n\nfunction nextVersion(last, commits) {\n  // your turn\n}\n\nlet commits = ['fix: no crackle in the synthesis', 'add: neural convolution', 'fix: radio sockets on Linux']\nprint(nextVersion('1.1.0', commits))   // 1.2.0\n`,
          check: r => not(r) || cases(r, 'nextVersion', [[['1.1.0', ['fix: a', 'add: b', 'fix: c']], '1.2.0'], [['1.2.0', ['fix: crackle']], '1.2.1'], [['1.2.1', ['add: x', 'break: presets from 1.x won\'t load']], '2.0.0'], [['0.4.2', ['fix: a', 'fix: b']], '0.4.3']]),
          hints: ['<code>if (commits.some(m =&gt; m.startsWith(\'break:\'))) return bump(last, \'major\')</code>, then the same for add: and minor, then patch.'],
          solution: `function bump(v, kind) {\n  let [a, b, c] = v.split('.').map(Number)\n  return kind === 'major' ? \`\${a + 1}.0.0\` : kind === 'minor' ? \`\${a}.\${b + 1}.0\` : \`\${a}.\${b}.\${c + 1}\`\n}\n\nfunction nextVersion(last, commits) {\n  if (commits.some(m => m.startsWith('break:'))) return bump(last, 'major')\n  if (commits.some(m => m.startsWith('add:'))) return bump(last, 'minor')\n  return bump(last, 'patch')\n}\n\nlet commits = ['fix: no crackle in the synthesis', 'add: neural convolution', 'fix: radio sockets on Linux']\nprint(nextVersion('1.1.0', commits))\n`,
        },
        {
          say: `<p>A <b>changelog</b> is the human side: for each version, what's new and what's fixed, newest at
            the top. It goes in <code>CHANGELOG.md</code> or the release notes. Markdown: <code>## </code> is a
            heading (like <code>&lt;h2&gt;</code>), <code>- </code> a list item (like <code>&lt;li&gt;</code>).</p>
            <p><code>.filter(m =&gt; m.startsWith('add:'))</code> keeps only the matching messages;
            <code>m.slice(5)</code> drops the first five characters (<code>add: </code>).</p>`,
          task: `Make <code>changelog(version, commits)</code> give back the text below the run line: a heading, then Added and Fixed lists.`,
          exports: ['changelog'],
          code: `function changelog(version, commits) {\n  let out = ['## ' + version]\n  let added = commits.filter(m => m.startsWith('add:')).map(m => '- ' + m.slice(5))\n  // your turn: an '### Added' line, then the added lines; the same for fix: under '### Fixed'\n  return out.join('\\n')\n}\n\nprint(changelog('1.2.0', ['fix: no crackle', 'add: neural convolution', 'add: radio']))\n// ## 1.2.0\n// ### Added\n// - neural convolution\n// - radio\n// ### Fixed\n// - no crackle\n`,
          check: r => {
            if (not(r)) return not(r);
            const got = call(r, 'changelog', '1.2.0', ['fix: no crackle', 'add: neural convolution', 'add: radio']);
            if (got.error) return got.error;
            const want = '## 1.2.0\n### Added\n- neural convolution\n- radio\n### Fixed\n- no crackle';
            return String(got.value).trim() === want ? true : `I got:\n${got.value}\n\nI wanted:\n${want}`;
          },
          hints: ['<code>out.push(\'### Added\', ...added)</code>: the three dots spread a list out into separate items.'],
          solution: `function changelog(version, commits) {\n  let out = ['## ' + version]\n  let added = commits.filter(m => m.startsWith('add:')).map(m => '- ' + m.slice(5))\n  let fixed = commits.filter(m => m.startsWith('fix:')).map(m => '- ' + m.slice(5))\n  out.push('### Added', ...added)\n  out.push('### Fixed', ...fixed)\n  return out.join('\\n')\n}\n\nprint(changelog('1.2.0', ['fix: no crackle', 'add: neural convolution', 'add: radio']))\n`,
        },
      ],
      outro: `Versions that promise something, sorted properly, and release notes that write themselves.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'cmake', title: 'one recipe, three systems', minutes: 14, bench: 'ci', lang: 'ship-cmake',
      blurb: 'CMake: describe a plug-in once, build it on macOS, Windows and Linux',
      steps: [
        {
          say: `<p>Your plug-ins are compiled separately on each system, and each wants different things: a Mac
            makes <code>.vst3</code>, <code>.component</code> (Audio Unit) and <code>.app</code>; Windows
            <code>.vst3</code> and <code>.exe</code>; Linux <code>.vst3</code>, <code>.lv2</code> and a plain program.</p>
            <p><b>CMake</b> lets you describe the build once, in <code>CMakeLists.txt</code>. Each system reads the
            same file and writes its own build instructions: one recipe, three kitchens. The language is
            all <code>command(words)</code>; <code>set(NAME a b)</code> makes a variable, <code>\${NAME}</code>
            reads it back (like <code>var(--x)</code>). <code>juce_add_plugin</code> is JUCE's command for a plug-in.</p>`,
          task: `Run it, and compare what each machine made.`,
          code: PLUGIN,
          check: r => ciOk(r) || (['macOS', 'Windows', 'Linux'].every(o => outputs(r, o).includes('Glimmer.vst3')) ? true : 'Every machine should make Glimmer.vst3.'),
          solution: PLUGIN,
        },
        {
          say: `<p>Audio Units only exist on a Mac. CMake knows where it is running: <code>APPLE</code> is true on a
            Mac, <code>WIN32</code> on Windows, <code>UNIX</code> on Mac and Linux. So:</p>
            <pre>if(APPLE)\n    list(APPEND FORMATS AU)\nendif()</pre>
            <p><code>list(APPEND FORMATS AU)</code> adds AU to the end of the FORMATS list. Every
            <code>if()</code> ends with <code>endif()</code>, like a closing tag.</p>`,
          task: `Add AU to FORMATS on the Mac only (after the <code>set</code> line).`,
          code: PLUGIN,
          check: r => {
            if (ciOk(r)) return ciOk(r);
            if (!outputs(r, 'macOS').includes('Glimmer.component')) return 'The Mac should now make Glimmer.component.';
            const fw = r.runs.Windows.config.targets.Glimmer.formats;
            return fw.includes('AU') ? 'Windows was asked for AU too: put the list(APPEND ...) inside if(APPLE) ... endif().' : true;
          },
          solution: PLUGIN_AU,
        },
        {
          say: `<p>LV2 is the Linux plug-in format. Careful: <code>UNIX</code> is true on a Mac too (macOS is a
            Unix), so "Linux" is <code>if(UNIX AND NOT APPLE)</code>. <code>AND</code>, <code>OR</code> and
            <code>NOT</code> combine tests.</p>`,
          task: `Add LV2 for Linux only.`,
          code: PLUGIN_AU,
          check: r => {
            if (ciOk(r)) return ciOk(r);
            if (!outputs(r, 'Linux').includes('Glimmer.lv2')) return 'Linux should make Glimmer.lv2.';
            return outputs(r, 'macOS').includes('Glimmer.lv2') || outputs(r, 'Windows').includes('Glimmer.lv2') ? 'Only Linux should get LV2: if(UNIX AND NOT APPLE).' : true;
          },
          solution: PLUGIN_LV2,
        },
        {
          say: `<p>Errors in CMake come with a line number. This one is a classic: the file uses
            <code>juce_add_plugin</code>, but nothing brought JUCE in, so CMake has never heard of the command.</p>`,
          task: `Run it, read the error, and fix it.`,
          code: PLUGIN_LV2.replace('add_subdirectory(JUCE)            # JUCE\'s own CMake: brings juce_add_plugin\n', ''),
          check: r => ciOk(r) || true,
          hints: ['<code>add_subdirectory(JUCE)</code> after the <code>project(...)</code> line.'],
          solution: PLUGIN_LV2,
        },
        {
          say: `<p>Neurosonde uses Apple's Accelerate library (fast FFTs) on the Mac and portable code elsewhere.
            That's a per-system <i>library</i>: <code>target_link_libraries(Glimmer PRIVATE "-framework Accelerate")</code>.
            <b>Linking</b> is the last step of a build, where your compiled code is joined with the libraries it uses.</p>`,
          task: `Link Accelerate on the Mac only (after <code>juce_add_plugin</code>: a target has to exist before you add to it).`,
          code: PLUGIN_LV2,
          check: r => {
            if (ciOk(r)) return ciOk(r);
            const lib = o => r.runs[o].config.targets.Glimmer.libs.join(' ');
            if (!/-framework Accelerate/.test(lib('macOS'))) return 'The Mac should link "-framework Accelerate".';
            return /Accelerate/.test(lib('Windows') + lib('Linux')) ? 'Windows and Linux have no Accelerate: inside if(APPLE).' : true;
          },
          solution: PLUGIN_LV2 + `if(APPLE)\n    target_link_libraries(Glimmer PRIVATE "-framework Accelerate")\nendif()\n`,
        },
        {
          quiz: { q: 'On a Mac, which of these is true?', options: ['APPLE only', 'APPLE and UNIX', 'UNIX only'], answer: 1,
            why: 'Both: macOS is a Unix. That\'s why "Linux only" is written UNIX AND NOT APPLE.' },
        },
      ],
      outro: `One CMakeLists.txt, three different builds. That's exactly how Neurosonde, faltung and the rest get made.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'actions', title: 'a robot that builds', minutes: 16, bench: 'yaml', lang: 'ship-yaml',
      blurb: 'GitHub Actions in YAML: jobs, steps, a matrix of three systems, artifacts, a release on tags',
      steps: [
        {
          say: `<p><b>CI</b> (continuous integration) means: every time you push, other computers build and test
            your code. On GitHub that's <b>GitHub Actions</b>, described in a <b>workflow</b> file in
            <code>.github/workflows/</code>.</p>
            <p>Workflows are written in <b>YAML</b>, a way of writing data with indentation, like nested lists in HTML:</p>
            <ul><li><code>key: value</code>, with a space after the colon;</li>
            <li>indenting (spaces, never tabs) puts things <i>inside</i> the line above;</li>
            <li><code>- </code> starts a list item, like <code>&lt;li&gt;</code>.</li></ul>
            <p><code>on:</code> says when it runs, <code>jobs:</code> what to do. A <b>job</b> runs on a
            <b>runner</b>: a fresh machine GitHub lends you (<code>runs-on: ubuntu-latest</code> is Linux). Its
            <b>steps</b> run in order: <code>uses:</code> borrows someone's ready-made step (an <b>action</b>;
            <code>actions/checkout@v4</code> downloads your repo), <code>run:</code> types a command.</p>`,
          task: `Run it. The bench shows what GitHub would do on a push.`,
          code: WF_HELLO,
          check: r => not(r) || (ran(r).length === 1 ? true : 'One job should run on a push.'),
          solution: WF_HELLO,
        },
        {
          say: `<p>YAML is fussy about little things, and GitHub refuses a workflow it can't read. This one has
            two mistakes: the bench marks the first; fix it and run again for the next.</p>`,
          task: `Fix both mistakes.`,
          code: WF_HELLO.replace('runs-on: ubuntu-latest', 'runs-on:ubuntu-latest').replace('    steps:', '    step:'),
          check: r => not(r) || true,
          hints: ['YAML needs a space after a colon.', 'A job\'s list of steps is called <code>steps</code>, with an s.'],
          solution: WF_HELLO,
        },
        {
          say: `<p>Now real work: configure, build and test, the way your workflows do. Give steps a
            <code>name:</code> so the log is readable. <code>ctest</code> is CMake's test runner: it runs every test
            program and says which failed.</p>
            <p>A step that is a map has its keys lined up under each other:</p>
            <pre>      - name: Build\n        run: cmake --build build</pre>`,
          task: `After the checkout, add three named steps: configure (<code>cmake -B build</code>), build (<code>cmake --build build</code>), test (<code>ctest --test-dir build</code>).`,
          code: WF_HELLO.replace('      - run: echo "hello from a runner"\n', '      # your turn\n'),
          check: r => {
            if (not(r)) return not(r);
            const runs = (ran(r)[0] || { steps: [] }).steps.map(s => s.run).join('\n');
            return /cmake -B/.test(runs) && /cmake --build/.test(runs) && /ctest/.test(runs) ? true : 'Three run: steps: cmake -B build, cmake --build build, ctest --test-dir build.';
          },
          solution: WF_BUILD,
        },
        {
          say: `<p>Now the same job on all three systems at once. A <b>matrix</b> is a list of values; GitHub runs
            the job once for each:</p>
            <pre>    strategy:\n      matrix:\n        os: [macos-latest, windows-latest, ubuntu-latest]\n    runs-on: \${{ matrix.os }}</pre>
            <p><code>\${{ }}</code> is an <b>expression</b>: GitHub fills it in for each run, here with the os.
            <code>fail-fast: false</code> lets the others finish when one fails (you want to see every red).</p>`,
          task: `Give the build job a matrix of the three systems.`,
          code: WF_BUILD,
          check: r => {
            if (not(r)) return not(r);
            const oses = new Set(ran(r).map(j => j.os));
            return oses.size === 3 ? true : `On a push, ${ran(r).length} job(s) run, on ${[...oses].join(', ') || 'nothing'}: it should be macOS, Windows and Linux.`;
          },
          solution: WF_MATRIX,
        },
        {
          say: `<p>A runner is wiped when its job ends. Anything you want to keep, upload as an <b>artifact</b>:
            files a job leaves behind, downloadable from the run's page (and by later jobs).</p>
            <pre>      - uses: actions/upload-artifact@v4\n        with:\n          name: glimmer-\${{ matrix.os }}\n          path: build/Glimmer_artefacts</pre>
            <p><code>with:</code> gives the action its settings. Each artifact needs its own name: that's why the os goes in it.</p>`,
          task: `Upload an artifact from each system.`,
          code: WF_MATRIX,
          check: r => {
            if (not(r)) return not(r);
            const names = new Set(r.runs.push.artifacts.map(a => a.name));
            return names.size >= 3 ? true : `${names.size} different artifact name(s): each system needs its own (put \${{ matrix.os }} in the name).`;
          },
          solution: WF_ART,
        },
        {
          say: `<p>This is Neurosonde's workflow, nearly line for line. It builds on pushes to main and on pull
            requests, and on a <b>tag</b> like <code>v1.2.0</code> it should also publish the release. Add the
            second job, <code>release</code>:</p>
            <ul><li><code>needs: build</code>: wait for all three builds;</li>
            <li><code>if: startsWith(github.ref, 'refs/tags/v')</code>: only for v tags (<code>github.ref</code> is
            what was pushed: <code>refs/heads/main</code> for a branch, <code>refs/tags/v1.2.0</code> for a tag);</li>
            <li>steps: download the artifacts, write <b>checksums</b> (<code>sha256sum * &gt; SHA256SUMS.txt</code>:
            a fingerprint of each file, so people can check their download), and
            <code>softprops/action-gh-release@v2</code> with <code>files: packages/*</code>.</li></ul>`,
          task: `Add the release job. Try the three tabs: it should run only for the tag.`,
          code: WF_RELEASE + `\n  # your turn: release:\n`,
          check: r => {
            if (not(r)) return not(r);
            const rel = j => j.id === 'release';
            if (!r.runs.tag.jobs.some(j => rel(j) && j.ran)) return 'On the tag, a job called release should run (needs: build, runs-on: ubuntu-latest).';
            if (r.runs.push.jobs.some(j => rel(j) && j.ran)) return 'The release job ran on a plain push to main too: add if: startsWith(github.ref, \'refs/tags/v\').';
            if (!r.runs.tag.release) return 'Nothing publishes the release yet: uses: softprops/action-gh-release@v2.';
            return r.runs.tag.checksums ? true : 'Add the checksums step: sha256sum * > SHA256SUMS.txt.';
          },
          hints: ['<code>release:</code> at the same indent as <code>build:</code> (two spaces), with <code>if:</code>, <code>needs:</code>, <code>runs-on:</code> and <code>steps:</code> under it.'],
          solution: WF_RELEASE_JOB,
        },
        {
          quiz: { q: 'In that workflow, what does <code>if: runner.os == \'Linux\'</code> on the "Linux dependencies" step do?', options: ['runs the whole job only on Linux', 'skips that one step on macOS and Windows', 'installs Linux'], answer: 1,
            why: 'Yes: an if: on a step skips just that step. Linux runners need ALSA and FreeType headers installed; the others already have what JUCE needs.' },
        },
      ],
      outro: `Push, and three machines build, test and package your plug-in. Tag, and they publish it.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'redlog', title: 'reading a red log', minutes: 16, bench: 'ci', lang: 'ship-cmake',
      blurb: 'a test that only crashes on Windows (a true story), and flaky tests that wait for conditions',
      steps: [
        {
          say: `<p>A true story from Neurosonde, 29 November 2026: everything green on the Mac, everything green on
            Linux, and on Windows <code>RadioTest</code> died instantly. This project is a small copy of it: two test
            programs, <code>add_test</code> to tell ctest about them.</p>
            <p>When CI goes red, open the red job, scroll to the first error, and read upwards.</p>`,
          task: `Run it, click the red Windows column, and find the failing test in the log.`,
          scenario: 'radio',
          code: RADIO,
          check: r => ciOk(r) || (!r.runs.Windows.green && r.runs.macOS.green ? true : 'Run it as it is: Windows should go red.'),
          solution: RADIO,
        },
        {
          say: `<p>Every program gets a <b>stack</b>: scratch space for the variables a function makes while it runs.
            How much is the system's choice: <b>macOS and Linux give 8 MB, Windows gives 1 MB</b>. RadioTest keeps a fake
            receiver and seconds of audio in variables inside <code>main</code>: about 1.5 MB. Fine on 8, a crash on 1.</p>
            <p>The crash code <code>0xc00000fd</code> is hexadecimal (base 16) for Windows' "stack overflow".</p>`,
          scenario: 'radio',
          quiz: { q: 'Why did only Windows fail?', options: ['Windows compilers are worse', 'the test needs about 1.5 MB of stack; Windows gives 1 MB, the others 8 MB', 'the radio doesn\'t work on Windows'], answer: 1,
            why: 'Exactly. Same code, different rules: that\'s why CI builds on all three.' },
        },
        {
          say: `<p>The fix: ask the linker for a bigger stack. On Windows (Microsoft's linker) that's the option
            <code>/STACK:16777216</code> (16 MB, in bytes): <code>target_link_options(RadioTest PRIVATE /STACK:16777216)</code>.</p>
            <p>Try the obvious version first: just add that line at the bottom, for everyone.</p>`,
          task: `Add the line without any <code>if</code>, run, and look at the Mac and Linux columns.`,
          scenario: 'radio',
          code: RADIO,
          check: r => ciOk(r) || (r.runs.Windows.green && !r.runs.macOS.green ? true : 'Add target_link_options(RadioTest PRIVATE /STACK:16777216) at the bottom, no if.'),
          solution: RADIO_PLAIN,
        },
        {
          say: `<p>Windows is green, and now the Mac and Linux fail to <b>link</b>: their linkers read
            <code>/STACK:16777216</code> as a file name (on Unix, a path starts with /) and can't find it. A Windows
            option belongs inside <code>if(WIN32)</code>. That's exactly the fix in Neurosonde's CMakeLists.txt, with
            a comment saying why.</p>`,
          task: `Put the option inside <code>if(WIN32)</code> … <code>endif()</code>. All three should go green.`,
          scenario: 'radio',
          code: RADIO_PLAIN,
          check: r => {
            if (ciOk(r)) return ciOk(r);
            if (!r.green) return ['macOS', 'Windows', 'Linux'].filter(o => !r.runs[o].green).join(' and ') + ' still red.';
            return r.runs.Windows.stacks.RadioTest >= 1.5 * 1048576 ? true : 'RadioTest needs more than 1 MB on Windows.';
          },
          solution: RADIO_FIX,
        },
        {
          bench: 'flaky', lang: 'js',
          say: `<p>The other kind of red: a <b>flaky</b> test passes, then fails, with nothing changed. Here's one,
            in JavaScript. <code>test(name, fn)</code> is a test; <code>async</code> and <code>await</code> let it
            wait. It connects the radio, waits 100 ms, and expects it to be connected.</p>
            <p>The bench runs it five times on each machine, with a pretend clock (instant, same every time). CI
            machines are slower than your Mac, and some days busier.</p>`,
          task: `Run it and look at the dots.`,
          code: FLAKY,
          check: r => not(r) || (r.flaky ? true : 'Run it as it is: some dots green, some red.'),
          solution: FLAKY,
        },
        {
          bench: 'flaky', lang: 'js',
          say: `<p>Waiting a fixed time is a guess: too short and it fails on a slow day, too long and every run
            is slow. Wait for the <b>condition</b> instead, with a generous limit:</p>
            <pre>await waitFor(() =&gt; radio.connected, 5000)</pre>
            <p><code>() =&gt; radio.connected</code> is a tiny function that answers the question; waitFor asks it
            again and again and moves on the moment it says true. Neurosonde's tests do the same ("ConvCheck waits
            for each new response", "slow-runner margins").</p>`,
          task: `Replace the <code>sleep</code> with a <code>waitFor</code>. All fifteen should go green, and quick.`,
          code: FLAKY,
          check: r => {
            if (not(r)) return not(r);
            if (!r.green) return `${r.passes} of ${r.runs} green.`;
            return r.ms < 2500 ? true : `All green, but it waits ${Math.round(r.ms)} ms in total: a long sleep passes, slowly. Wait for the condition instead.`;
          },
          hints: ['<code>await waitFor(() =&gt; radio.connected, 5000)</code> where the sleep was.'],
          solution: FLAKY_FIX,
        },
      ],
      outro: `Read from the first red line, know your platforms' defaults, and wait for conditions, not for time.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'brew', title: 'brew install yours', minutes: 16, bench: 'js', lang: 'js',
      blurb: 'signing and quarantine, checksums with sha256, and writing a Homebrew cask',
      steps: [
        {
          say: `<p>Before anyone installs it: macOS checks who made an app. Code is <b>signed</b>: sealed with a
            signature, so any change after signing is noticed. Your builds are <b>ad-hoc signed</b>:</p>
            <pre>codesign --force --deep -s - Glimmer.app</pre>
            <p><code>-s -</code> means "sign with no identity": sealed, but by nobody in particular. Apple's
            <b>notarisation</b> (a paid developer account) would vouch for it. Without it, a download gets a
            <b>quarantine</b> flag and macOS says it "can't be opened". Your casks clear that flag for you:
            <code>xattr -dr com.apple.quarantine</code> (remove the quarantine attribute).</p>`,
          quiz: { q: 'Someone downloads your ad-hoc signed app from the release page with a browser. What happens?', options: ['it opens normally', 'macOS warns it can\'t check the app, until the quarantine is cleared (or they allow it in System Settings)', 'it refuses forever'], answer: 1,
            why: 'Yes. Installed with your cask, the quarantine is cleared during install, so it just opens.' },
        },
        {
          say: `<p><b>Homebrew</b> installs software from the Terminal. A <b>formula</b> builds a command-line tool;
            a <b>cask</b> installs a ready-made Mac app or plug-in: a small Ruby file that says what to download and
            where each piece goes. A <b>tap</b> is a git repository of casks you add once:</p>
            <pre>brew tap femifleming/tap\nbrew install --cask femifleming/tap/neurosonde</pre>
            <p>Your one tap holds every cask: Neurosonde, faltung, Tantri, the UNIQLO screen saver…</p>`,
          quiz: { q: 'What is a tap?', options: ['a git repository full of casks', 'the zip on the release page', 'Homebrew\'s settings'], answer: 0,
            why: 'Right: ~/homebrew-tap, Casks/*.rb. Releasing a new version means updating one file there.' },
        },
        {
          say: `<p>A cask says exactly which file it expects, by its <b>sha256</b>: a <b>checksum</b>, a 64-digit
            fingerprint computed from every byte. Change one byte and the whole fingerprint changes. Homebrew
            computes it on every download and refuses a mismatch: a broken or swapped download can't sneak in.</p>
            <p><code>await sha256(text)</code> gives the fingerprint (it's <code>async</code>: <code>await</code> waits for
            the answer). The digits are <b>hexadecimal</b>: 0-9 then a-f, sixteen symbols.</p>`,
          task: `Print the sha256 of <code>'hello'</code> and of <code>'hello!'</code>, and compare.`,
          code: `print(await sha256('hello'))\n`,
          check: r => not(r) || (r.hashes.includes(sha256('hello')) && r.hashes.includes(sha256('hello!')) ? true : 'Print both: sha256(\'hello\') and sha256(\'hello!\').'),
          solution: `print(await sha256('hello'))\nprint(await sha256('hello!'))\n`,
        },
        {
          say: `<p>Now a real file. <code>asset(name)</code> gives you the bytes of a file on the release page
            (the card above). It's what you'd do in Terminal with <code>shasum -a 256 Glimmer-macOS.zip</code>.</p>`,
          task: `Print the sha256 of <code>Glimmer-macOS.zip</code>. You'll need it next.`,
          code: `let zip = asset('Glimmer-macOS.zip')\nprint(zip.length + ' bytes')\n// your turn\n`,
          check: r => not(r) || (r.hashes.includes(g.assets[0].sha) ? true : 'print(await sha256(zip))'),
          solution: `let zip = asset('Glimmer-macOS.zip')\nprint(zip.length + ' bytes')\nprint(await sha256(zip))\n`,
        },
        {
          bench: 'cask', lang: 'ship-rb',
          say: `<p>The cask. It's Ruby, but only this shape: <code>cask "name" do</code> … <code>end</code>, and
            one setting a line, a word and a value in quotes:</p>
            <ul><li><code>version</code> and <code>sha256</code>;</li>
            <li><code>url</code>, where <code>#{version}</code> is filled in with the version (so the next release only
            changes two lines);</li>
            <li><code>name</code>, <code>desc</code> (one line, no "A" or "The" at the start: Homebrew's own style
            check, <code>brew audit</code>, says so), <code>homepage</code>;</li>
            <li>what to install, from inside the zip: <code>app</code>, <code>audio_unit_plugin</code>,
            <code>vst3_plugin</code>. The card shows what's in the zip.</li></ul>`,
          task: `Fill in sha256, name, desc, and the three things to install. Run it to try <code>brew install</code>.`,
          code: CASK_START,
          check: r => (r.ok ? true : r.error ? r.error.split('\n')[0] : 'not yet'),
          hints: [`The sha256 from the last step: <code>${g.assets[0].sha}</code>`, '<code>app "Glimmer-macOS/Glimmer.app"</code>, and the same for Glimmer.component and Glimmer.vst3.'],
          solution: CASK,
        },
        {
          bench: 'cask', lang: 'ship-rb', release: 'glimmer11',
          say: `<p>You released 1.1.0 (the card shows it). Same file name, new bytes inside, so a new sha256.
            Change only the version to <code>"1.1.0"</code> first and run: Homebrew downloads the new zip, computes
            its fingerprint, and refuses it, because the cask still expects the old one. Then fix the sha256.
            (The house rule: update the tap's cask on every release.)</p>`,
          task: `Change the version, run, read the mismatch, then update the sha256.`,
          code: CASK,
          check: r => (r.ok ? true : r.error ? r.error.split('\n')[0] : 'not yet'),
          hints: ['version "1.1.0"', `sha256 "${g11.assets[0].sha}"`],
          solution: CASK11,
        },
      ],
      outro: `A sha256, a cask, a tap: now anyone can type one line and have your plug-in.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'odd', title: 'odd places', minutes: 16, bench: 'device',
      blurb: 'a screen saver bundle, a Kindle KUAL menu, an APK on an old Fire tablet',
      steps: [
        {
          lang: 'ship-xml', device: 'saver',
          say: `<p>On a Mac, <code>.app</code>, <code>.vst3</code>, <code>.component</code> and <code>.saver</code>
            are <b>bundles</b>: folders that Finder shows as one file (right-click, Show Package Contents). Inside,
            <code>Contents/MacOS/</code> holds the program and <code>Contents/Info.plist</code> is its label.</p>
            <p>A <b>plist</b> (property list) is XML: tags like HTML's, <code>&lt;key&gt;</code> then a value.
            For a screen saver, System Settings reads it to find the program and the class to create
            (<code>NSPrincipalClass</code>: the ScreenSaverView in your code). Your UNIQLO SCREENSAVER is one of these.</p>`,
          task: `This plist for Drift.saver has three mistakes. Fix them until System Settings lists it.`,
          code: PLIST_START,
          check: r => (r.ok ? true : r.error || 'not yet'),
          hints: ['The program in Contents/MacOS is called <code>Drift</code>, with a capital D.', 'A screen saver is a loadable bundle: <code>BNDL</code>.', 'Add <code>&lt;key&gt;NSPrincipalClass&lt;/key&gt;</code> and <code>&lt;string&gt;DriftView&lt;/string&gt;</code>.'],
          solution: PLIST,
        },
        {
          lang: 'ship-xml', device: 'saver',
          say: `<p>Windows screen savers are simpler and stranger: a <code>.scr</code> is an ordinary
            <code>.exe</code> with its name changed. Windows runs it with <code>/s</code> to show it,
            <code>/c</code> for its settings and <code>/p</code> for the little preview. Your Windows build ships
            <code>UniqloScreensaver.scr</code> plus a media folder.</p>`,
          quiz: { q: 'What is a Windows .scr?', options: ['a bundle folder like .saver', 'a program (.exe) renamed, that answers /s, /c and /p', 'a video file'], answer: 1,
            why: 'Yes. Same idea as the Mac, different shape: that\'s shipping to two systems.' },
        },
        {
          lang: 'ship-json', device: 'kual',
          say: `<p>A Kindle runs Linux underneath. A <b>jailbreak</b> (WinterBreak, on your KT2) lets it run your own
            code; <b>KUAL</b> (Kindle Unified Application Launcher) is a menu that lists extensions. Each extension
            is a folder in <code>extensions/</code> with a <code>menu.json</code> saying what to show and which
            script each entry runs. That's how Wake Clock installs itself.</p>
            <p>JSON is like YAML with brackets: <code>{ }</code> a map, <code>[ ]</code> a list, every key in
            "double quotes", commas <i>between</i> entries (never after the last one).</p>`,
          task: `Fix the JSON and give Wake Clock all three entries: install (bin/install.sh), back to clock (bin/resume.sh), turn off (bin/uninstall.sh).`,
          code: KUAL_START,
          check: r => (r.ok ? (r.kual.leaves >= 3 ? true : 'Three entries under Wake Clock.') : r.error || 'not yet'),
          hints: ['The comma after the last entry has to go (JSON doesn\'t allow a trailing comma).', 'Copy the entry line twice; change name, priority and action.'],
          solution: KUAL,
        },
        {
          lang: 'ship-sh', device: 'adb',
          say: `<p>Android apps ship as an <b>APK</b>: a signed zip. <b>adb</b> (Android Debug Bridge) talks to a
            tablet over USB once Developer Options → Enable ADB is on: <code>adb install</code>, <code>adb push</code>
            (copy files), <code>adb shell</code> (run a command on the tablet). Nothing here is flashed; everything can be undone.</p>
            <p>Your Kindle Fire HD 7 runs Android 4.4, <b>API 19</b>, and still has an old test build of the app,
            signed with a different key. Android only lets the <i>same</i> key update an app.</p>`,
          task: `Run it, read the Failure, and fix the script.`,
          code: ADB,
          check: r => (r.ok ? (r.tablet.packages['com.femi.uniqlo'].sig === 'your-key' ? true : 'Install the new APK.') : r.error.split('\n')[0]),
          hints: ['<code>adb uninstall com.femi.uniqlo</code> before the install.'],
          solution: ADB_FIX,
        },
        {
          lang: 'ship-sh', device: 'adb',
          say: `<p>Now the kiosk part of <code>kiosk-setup.sh</code>: copy the films onto the tablet, keep the screen on
            while it's plugged in, and start the app.</p>
            <ul><li><code>adb push media/ /sdcard/uqmedia/</code> copies a folder (without root, adb can write under /sdcard);</li>
            <li><code>adb shell settings put global stay_on_while_plugged_in 7</code> (7 = on any power: USB, charger, wireless);</li>
            <li><code>adb shell am start -n com.femi.uniqlo/.MainActivity</code> (<code>am</code>, the activity manager, starts a screen of an app).</li></ul>`,
          task: `Finish the kiosk: media, screen on, app started.`,
          code: ADB_FIX + `# your turn\n`,
          check: r => {
            if (!r.ok) return r.error.split('\n')[0];
            const t = r.tablet;
            if (!Object.keys(t.files).some(f => f.startsWith('/sdcard/uqmedia/'))) return 'Copy the media: adb push media/ /sdcard/uqmedia/';
            if (t.settings.global.stay_on_while_plugged_in !== '7') return 'Keep it awake: settings put global stay_on_while_plugged_in 7';
            return t.foreground === 'com.femi.uniqlo' ? true : 'Start it: adb shell am start -n com.femi.uniqlo/.MainActivity';
          },
          solution: KIOSK,
        },
        {
          lang: 'ship-sh', device: 'adb',
          say: `<p>Why does that APK target API 19 and get built with the old <code>dx</code> tool instead of Gradle?
            Because the tablet is from 2013. Try <code>adb install -r uniqlo-modern.apk</code> in your head:</p>`,
          quiz: { q: 'An APK built for API 24 (Android 7) meets the API 19 tablet. What does adb say?', options: ['Success', 'Failure [INSTALL_FAILED_OLDER_SDK]', 'it installs but crashes'], answer: 1,
            why: 'Yes: Android refuses before installing. Shipping to old hardware means building for it on purpose.' },
        },
      ],
      outro: `A bundle, a menu.json, an APK: shipping is meeting each place on its own terms.`,
    },
    ...FURTHER_GIT, ...RELEASING,
  ],

  playground: {
    bench: 'git', lang: 'ship-sh', file: 'session.sh',
    about: `<p>A pretend Terminal with git, gh and a GitHub of your own: try anything, nothing real is touched.
      Each run starts from an empty folder. Commands: <code>echo "x" &gt; file</code>, <code>&gt;&gt;</code>,
      <code>cat</code>, <code>ls</code>, <code>rm</code>, <code>zip</code>, <code>shasum -a 256</code>; git init, status,
      add, commit, log, diff, show, branch, switch, merge, tag, remote, push, pull, restore; gh repo create / edit / view,
      gh release create / list.</p>`,
    starter: `git init
echo "a quiet loop at 92 bpm" > song.txt
git add .
git commit -m "first sketch"

git switch -c idea
echo "a loud loop at 140 bpm" > song.txt
git commit -am "louder"
git switch main
git merge idea
git tag v0.1.0

gh repo create playground --private
git remote add origin https://github.com/you/playground.git
git push -u origin main --follow-tags
git log --oneline --all
`,
  },

  puzzles: [
    { id: 'ship-hotfix', title: 'a hotfix from a tag', bench: 'git', lang: 'ship-sh',
      pre: SONG + `git tag v1.2.0
echo "half a new idea, not ready" >> song.txt
git commit -am "wip: a new idea"
gh repo create glimmer --public
git remote add origin https://github.com/you/glimmer.git
git push -u origin main
git push origin v1.2.0
`,
      say: '<p>1.2.0 crackles. main already has a half-finished idea you must not ship. Branch from the tag (<code>git switch -c fix v1.2.0</code>), fix it there, release <b>v1.2.1</b>, then bring the fix into main too.</p>',
      task: 'v1.2.1 = v1.2.0 + the fix only, pushed with its tag; main gets the fix as well, pushed.',
      code: `# your turn\n`,
      check: r => {
        if (not(r)) return not(r);
        const w = r.w, t = w.tags['v1.2.1'];
        if (!t) return 'No v1.2.1 tag yet.';
        const has = ancestors(w, t), wip = G.commits(w).find(c => c.msg.startsWith('wip'));
        if (!has.has(w.tags['v1.2.0'])) return 'v1.2.1 should grow out of v1.2.0.';
        if (has.has(wip.id)) return 'v1.2.1 has the unfinished idea in it: branch from v1.2.0, not from main.';
        if (!ancestors(w, w.branches.main).has(t)) return 'main doesn\'t have the fix yet: switch to main and merge fix.';
        const p = G.repo(w);
        if (p.tags['v1.2.1'] !== t) return 'Push the tag: git push origin v1.2.1.';
        return p.branches.main === w.branches.main ? true : 'Push main too.';
      },
      solution: `git switch -c fix v1.2.0\necho "1.2.1: no crackle" >> README.md\ngit commit -am "fix: no crackle"\ngit tag v1.2.1\ngit push origin v1.2.1\ngit switch main\ngit merge fix\ngit push\n` },
    { id: 'ship-latest', title: 'the newest tag', bench: 'js', lang: 'js', exports: ['latest'],
      say: '<p>Write <code>latest(tags)</code>: the newest version in a list of tags. <code>v1.10.0</code> beats <code>v1.9.2</code>, and a pre-release like <code>v1.10.0-beta.1</code> comes <i>before</i> <code>v1.10.0</code>.</p>',
      task: 'latest([\'v1.9.2\', \'v1.10.0-beta.1\', \'v1.10.0\', \'v0.9.0\']) is \'v1.10.0\'.',
      code: `function latest(tags) {\n  // your turn\n}\n\nprint(latest(['v1.9.2', 'v1.10.0-beta.1', 'v1.10.0', 'v0.9.0']))\n`,
      check: r => not(r) || cases(r, 'latest', [[[['v1.9.2', 'v1.10.0-beta.1', 'v1.10.0', 'v0.9.0']], 'v1.10.0'], [[['v1.5.3', 'v1.5.2']], 'v1.5.3'], [[['v2.0.0-beta.1', 'v1.9.9']], 'v2.0.0-beta.1'], [[['v1.0.0-beta.2', 'v1.0.0-beta.1']], 'v1.0.0-beta.2'], [[['v3.0.0']], 'v3.0.0']]),
      hints: ['Split each tag into the numbers and the part after <code>-</code>. A tag with no <code>-</code> part beats the same numbers with one.'],
      solution: `function parse(t) {\n  let [nums, pre] = t.replace('v', '').split('-')\n  return { n: nums.split('.').map(Number), pre: pre || '' }\n}\nfunction newer(a, b) {\n  let x = parse(a), y = parse(b)\n  for (let i = 0; i < 3; i++) {\n    if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i]\n  }\n  if (x.pre === y.pre) return false\n  if (!x.pre) return true\n  if (!y.pre) return false\n  return x.pre > y.pre\n}\nfunction latest(tags) {\n  let best = tags[0]\n  for (let t of tags) if (newer(t, best)) best = t\n  return best\n}\n\nprint(latest(['v1.9.2', 'v1.10.0-beta.1', 'v1.10.0', 'v0.9.0']))\n` },
    { id: 'ship-drift', title: 'a screen saver cask', bench: 'cask', lang: 'ship-rb', release: 'drift',
      say: `<p>Drift 2.0.1 is out: a screen saver, in <code>Drift-mac.zip</code>. Write its cask from nothing. Screen savers install with <code>screen_saver</code>. The sha256: <code>${drift.assets[0].sha}</code>.</p>`,
      task: 'A cask that installs Drift.saver.',
      code: `cask "drift" do\n  # your turn\nend\n`,
      check: r => (r.ok ? (r.cask.artifacts.some(a => a.kind === 'screen_saver') ? true : 'Install it with screen_saver "...".') : r.error ? r.error.split('\n')[0] : 'not yet'),
      solution: `cask "drift" do\n  version "2.0.1"\n  sha256 "${drift.assets[0].sha}"\n\n  url "https://github.com/you/drift/releases/download/v#{version}/Drift-mac.zip"\n  name "Drift"\n  desc "Slow coloured fog for idle screens"\n  homepage "https://github.com/you/drift"\n\n  screen_saver "Drift/Drift.saver"\nend\n` },
    { id: 'ship-kindle', title: 'a job for the Kindle', bench: 'yaml', lang: 'ship-yaml', event: 'tag',
      say: '<p>Add a job <code>kindle</code> to this workflow: on Linux, only for v tags, after the builds, it zips the KUAL extension (<code>zip -r wakeclock-kual.zip extensions/wakeclock</code>) and uploads it as an artifact named <code>wakeclock-kual.zip</code>.</p>',
      task: 'The tag run has a kindle job with that artifact; a push to main doesn\'t run it.',
      code: WF_RELEASE,
      check: r => {
        if (not(r)) return not(r);
        const k = r.runs.tag.jobs.find(j => j.id === 'kindle');
        if (!k || !k.ran) return 'On the tag, a job called kindle should run.';
        if (!(r.doc.jobs.kindle.needs === 'build' || (Array.isArray(r.doc.jobs.kindle.needs) && r.doc.jobs.kindle.needs.includes('build')))) return 'It should wait for the builds: needs: build.';
        if (!r.runs.tag.artifacts.some(a => a.name === 'wakeclock-kual.zip')) return 'Upload an artifact named wakeclock-kual.zip.';
        return r.runs.push.jobs.some(j => j.id === 'kindle' && j.ran) ? 'It ran on a push to main too: only for v tags.' : true;
      },
      solution: WF_RELEASE + `
  kindle:
    if: startsWith(github.ref, 'refs/tags/v')
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: zip -r wakeclock-kual.zip extensions/wakeclock
      - uses: actions/upload-artifact@v4
        with:
          name: wakeclock-kual.zip
          path: wakeclock-kual.zip
` },
    { id: 'ship-brain', title: 'a patient test', bench: 'flaky', lang: 'js',
      say: '<p>This test checks the brain has trained 100 steps. It sleeps a fixed 100 ms, so it\'s flaky. Make it wait for the brain instead (<code>brain.steps</code> counts up), still quick.</p>',
      task: 'Fifteen green dots, and less than 3000 ms in total.',
      code: `test('the brain trains', async () => {\n  brain.start()\n  await sleep(100)\n  expect(brain.steps >= 100, 'at least 100 steps, got ' + brain.steps)\n})\n`,
      check: r => {
        if (not(r)) return not(r);
        if (!r.green) return `${r.passes} of ${r.runs} green.`;
        return r.ms < 3000 ? true : `Green, but ${Math.round(r.ms)} ms in total: wait for the condition, not a long time.`;
      },
      solution: `test('the brain trains', async () => {\n  brain.start()\n  await waitFor(() => brain.steps >= 100, 5000)\n  expect(brain.steps >= 100, 'at least 100 steps, got ' + brain.steps)\n})\n` },
  ],

  tests: [
    { name: 'the git bench commits, branches, merges and pushes', run: async ww => {
      const el = document.createElement('div'); const b = gitBench(el, ww, {});
      b.step({ pre: SONG });
      const r = await b.run(BRIGHT + 'git switch main\ngit merge bright\ngh repo create t --private\ngit remote add origin https://github.com/you/t.git\ngit push -u origin main', { pre: SONG });
      b.destroy();
      return r.ok && r.w.branches.main === r.w.branches.bright && r.w.github.repos['you/t'].branches.main === r.w.branches.main && el.querySelector('canvas') ? true : (r.error || 'no');
    } },
    { name: 'sha256 in JavaScript matches crypto.subtle (when the page has it) and the known answer', run: async () => {
      const known = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
      if (sha256('hello') !== known) return 'pure sha256 is wrong';
      const s = globalThis.crypto && globalThis.crypto.subtle;
      if (!s) return true;
      const d = [...new Uint8Array(await s.digest('SHA-256', g.assets[0].bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
      return d === g.assets[0].sha ? true : 'crypto.subtle disagrees';
    } },
    { name: 'the workflow checker reads a full release workflow and simulates three events', run: async () => {
      const r = runYaml(WF_RELEASE_JOB);
      return r.ok && ran(r, 'push').length === 3 && ran(r, 'tag').length === 4 && r.runs.tag.release && ran(r, 'pr').length === 3 ? true : JSON.stringify(r.errors || r.output);
    } },
    { name: 'CMake on three systems: the Windows stack story goes red, then green', run: async () => {
      const a = runCi(RADIO, { scenario: 'radio' }), b = runCi(RADIO_PLAIN, { scenario: 'radio' }), c = runCi(RADIO_FIX, { scenario: 'radio' });
      return !a.runs.Windows.green && a.runs.Linux.green && b.runs.Windows.green && !b.runs.macOS.green && c.green ? true : [a, b, c].map(x => x.output).join(' | ');
    } },
    { name: 'flaky tests are flaky, and waitFor fixes them', run: async () => {
      const a = await runTests(FLAKY), b = await runTests(FLAKY_FIX);
      return a.flaky && b.green ? true : a.output + ' | ' + b.output;
    } },
    { name: 'casks: a good one installs, a stale sha256 is caught', run: async () => {
      const a = runCask(CASK), b = runCask(CASK.replace('version "1.0.0"', 'version "1.1.0"'), { release: 'glimmer11' });
      return a.ok && /successfully installed/.test(a.output) && !b.ok && /SHA256 mismatch/.test(b.error) ? true : (a.error || b.error);
    } },
    { name: 'devices: KUAL menu, screen saver plist, adb kiosk', run: async () => {
      const k = runDevice(KUAL, { device: 'kual' }), s = runDevice(PLIST, { device: 'saver' }), a = runDevice(KIOSK, { device: 'adb' });
      const bad = runDevice(KUAL_START, { device: 'kual' });
      return k.ok && s.ok && a.ok && !bad.ok && bad.line === 7 ? true : JSON.stringify([k.error, s.error, a.error, bad.line, bad.error]);
    } },
    { name: 'every bench draws without errors', run: async ww => {
      const out = [];
      for (const [name, f, step, code] of [['yaml', yamlBench, {}, WF_ART], ['ci', ciBench, { scenario: 'radio' }, RADIO], ['flaky', flakyBench, {}, FLAKY], ['js', jsBench, {}, 'print(await sha256("x"))'], ['cask', caskBench, {}, CASK], ['device', deviceBench, { device: 'adb' }, KIOSK]]) {
        const el = document.createElement('div'); const b = f(el, ww, {});
        b.step(step); const r = await b.run(code, step); b.destroy();
        if (!el.textContent.length) out.push(name + ' drew nothing');
        if (r.ok === false && name !== 'ci') out.push(name + ': ' + r.error);
      }
      return out.length ? out.join('; ') : true;
    } },
  ],

  links: [
    ['Pro Git, the free book (chapters 1-3 are this module\'s git)', 'https://git-scm.com/book/en/v2'],
    ['GitHub Docs: workflow syntax for GitHub Actions', 'https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions'],
    ['Semantic Versioning 2.0.0', 'https://semver.org'],
    ['CMake tutorial', 'https://cmake.org/cmake/help/latest/guide/tutorial/index.html'],
    ['Homebrew: the Cask Cookbook', 'https://docs.brew.sh/Cask-Cookbook'],
    ['Android: adb', 'https://developer.android.com/tools/adb'],
    ['MobileRead: KUAL', 'https://www.mobileread.com/forums/showthread.php?t=203326'],
  ],
};

export { SONG, ONLINE, BRIGHT, PLUGIN, PLUGIN_AU, PLUGIN_LV2, RADIO, RADIO_PLAIN, RADIO_FIX, WF_HELLO, WF_BUILD, WF_MATRIX, WF_ART, WF_RELEASE, WF_RELEASE_JOB, FLAKY, FLAKY_FIX, CASK, CASK11, PLIST, KUAL, KUAL_START, KIOSK };
// bumpVersion and compareVersions are the module's own answers (used by the node tests)
export { bumpVersion, compareVersions, lines };
