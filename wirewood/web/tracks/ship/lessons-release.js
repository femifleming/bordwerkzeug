// Chapter 3: a release that opens on somebody else's computer. The machines are pretend (box.js, pipeline.js);
// the commands, their order and what goes wrong are the real ones.
import { call } from './run.js';

const failed = r => (r.ok ? null : 'It stopped: ' + (r.error || 'see the log'));
const ID = '"Developer ID Application: You (TEAM123456)"';
const SIGN = `codesign --force --options runtime --timestamp --sign ${ID} Glimmer.app`;
const NOTARY = `ditto -c -k --keepParent Glimmer.app Glimmer.zip
xcrun notarytool submit Glimmer.zip --keychain-profile notary --wait`;
const ENTS = '<plist><dict><key>com.apple.security.device.audio-input</key><true/></dict></plist>';

const INNO = `[Setup]
AppName=Glimmer
AppVersion=1.2.0
DefaultDirName={autopf}\\Glimmer
OutputBaseFilename=Glimmer-1.2.0-setup
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Files]
Source: "build\\Glimmer_artefacts\\Release\\VST3\\Glimmer.vst3\\*"; DestDir: "{commoncf64}\\VST3\\Glimmer.vst3"; Flags: recursesubdirs ignoreversion
Source: "build\\Glimmer_artefacts\\Release\\CLAP\\Glimmer.clap"; DestDir: "{commoncf64}\\CLAP"; Flags: ignoreversion
Source: "build\\Glimmer_artefacts\\Release\\Standalone\\Glimmer.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\\Glimmer"; Filename: "{app}\\Glimmer.exe"
`;
const DEB = `mkdir -p pkg/DEBIAN pkg/usr/bin pkg/usr/lib/vst3
cp build/Glimmer_artefacts/Release/Standalone/Glimmer pkg/usr/bin/glimmer
cp -R build/Glimmer_artefacts/Release/VST3/Glimmer.vst3 pkg/usr/lib/vst3/
echo "Package: glimmer" > pkg/DEBIAN/control
echo "Version: 1.2.0" >> pkg/DEBIAN/control
echo "Architecture: amd64" >> pkg/DEBIAN/control
echo "Maintainer: You <you@example.com>" >> pkg/DEBIAN/control
echo "Description: a quiet shimmer" >> pkg/DEBIAN/control
dpkg-deb --build --root-owner-group pkg glimmer.deb
`;
const PIPE = `name: release
on:
  push:
    branches: [main]
    tags: ['v*']
  pull_request:
permissions:
  contents: read
jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - { os: macos-14, zip: Glimmer-macOS.zip }
          - { os: windows-latest, zip: Glimmer-Windows.zip }
          - { os: ubuntu-22.04, zip: Glimmer-Linux.zip }
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
        with:
          submodules: recursive
      - run: cmake -B build -DCMAKE_BUILD_TYPE=Release
      - run: cmake --build build --config Release
      - run: ctest --test-dir build
      - run: 7z a dist/\${{ matrix.zip }} build
      - uses: actions/upload-artifact@v4
        with:
          name: \${{ matrix.zip }}
          path: dist
`;
const RELEASE = `  release:
    needs: build
    if: startsWith(github.ref, 'refs/tags/v')
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/download-artifact@v4
        with:
          path: dist
          merge-multiple: true
      - run: cd dist && sha256sum * > SHA256SUMS.txt
      - uses: softprops/action-gh-release@v2
        with:
          files: dist/*
`;
const pipe = { submodules: ['JUCE'], repo: 'you/glimmer', files: { 'CMakeLists.txt': '1', 'Source/Main.cpp': '1', LICENSE: '1' } };
const winner = r => r.friend && r.friend.verdict === 'opens';

export const RELEASING = [
  {
    id: 'signing', title: 'it opens on my computer', minutes: 24, bench: 'box', lang: 'ship-sh',
    chapter: 'releasing', chapterNote: 'signed, packed and built by a robot, so it opens on a computer you have never seen',
    blurb: 'signatures, notarising, stapling, and why a friend sees a warning when you do not',
    steps: [
      {
        say: `<p>You built Glimmer.app and it opens. You zip it, a friend downloads it, and their Mac says no. Your Mac never asked, because
          <b>you</b> made the file. A browser puts a label called <i>quarantine</i> on what it downloads, and then <b>Gatekeeper</b> wants
          to know who made it.</p>
          <p>The answer is a <b>signature</b>. <code>codesign</code> makes a list with a fingerprint of every file in the app and seals the list with
          your certificate from Apple, the <i>Developer ID</i>. Change one file afterwards and the seal is broken.</p>`,
        task: `Sign it with your Developer ID, the hardened runtime and a timestamp, then look at the signature with <code>codesign -dv</code>. The friend still won't be able to open it. Read why.`,
        box: { ship: 'Glimmer.zip' },
        code: `ls -R Glimmer.app
# sign here: codesign --options runtime --timestamp --sign ...

ditto -c -k --keepParent Glimmer.app Glimmer.zip
`,
        check: r => failed(r) || (winner(r) ? true : r.friend.standing === 'devid' || r.friend.verdict === 'unverified' && /codesign[^\n]*--options[= ]runtime/.test(r.code) && /--timestamp/.test(r.code) && /Developer ID/.test(r.code) ? true : 'The app in the zip has no Developer ID signature with the hardened runtime and a timestamp yet.'),
        hints: [`The name on the certificate goes in quotes: <code>--sign ${ID}</code>`],
        solution: `ls -R Glimmer.app\n${SIGN}\ncodesign -dv Glimmer.app\nditto -c -k --keepParent Glimmer.app Glimmer.zip\n`,
      },
      {
        say: `<p>A signature says who you are. Apple also wants to have seen the app: <b>notarising</b>. You upload a zip, a machine scans it for malware
          and checks the signature, and a few minutes later there is a <i>ticket</i> for exactly that signature.</p>
          <p>The friend's Mac can look the ticket up online. <b>Stapling</b> fastens it to the app itself, so it works without internet too. A zip has nowhere
          to keep a ticket, so you staple the app and then make the zip <b>again</b>. Forgetting that second zip is the classic mistake.</p>`,
        task: 'Sign, zip, submit, staple, and zip again. The friend should see it open, with the ticket stapled.',
        box: { ship: 'Glimmer.zip' },
        code: `${SIGN}\n${NOTARY}\n# staple it, and make the zip that really ships\n`,
        check: r => failed(r) || (!winner(r) ? 'The friend still gets: ' + r.friend.dialog : r.friend.stapled ? true : 'It opens while the friend is online. The app in the zip has no ticket stapled to it: staple the app, then make the zip again.'),
        hints: ['<code>xcrun stapler staple Glimmer.app</code>', 'After stapling, the same <code>ditto</code> line once more.'],
        solution: `${SIGN}\n${NOTARY}\nxcrun stapler staple Glimmer.app\nditto -c -k --keepParent Glimmer.app Glimmer.zip\n`,
      },
      {
        say: `<p>The <b>hardened runtime</b> you switched on takes rights away: no microphone, no loading of strangers' libraries. An app that needs one says so in
          an <b>entitlements</b> file, which is sealed into the signature. Without it the app opens fine and records silence, and no error message
          tells you why.</p>
          <p>The other thing this Mac has to know is the processor. <code>lipo -archs</code> lists what a program was built for. <code>arm64</code> alone runs on Apple silicon only.</p>`,
        task: 'Glimmer listens to the room. Sign it with <code>--entitlements mic.plist</code> so that the friend\'s microphone works.',
        box: { ship: 'Glimmer.zip', files: { 'mic.plist': ENTS } },
        code: `cat mic.plist\nlipo -archs Glimmer.app/Contents/MacOS/Glimmer\n${SIGN}\n${NOTARY}\nxcrun stapler staple Glimmer.app\nditto -c -k --keepParent Glimmer.app Glimmer.zip\n`,
        check: r => failed(r) || (!winner(r) ? 'The friend gets: ' + r.friend.dialog : /--entitlements/.test(r.code) && r.friend.mic !== false && !/silen/i.test(String(r.friend.mic)) ? true : 'It opens, but it hears nothing: the signature has no right to the microphone.'),
        hints: ['Put <code>--entitlements mic.plist</code> before <code>--sign</code>.'],
        solution: `cat mic.plist\nlipo -archs Glimmer.app/Contents/MacOS/Glimmer\n${SIGN.replace('--sign', '--entitlements mic.plist --sign')}\n${NOTARY}\nxcrun stapler staple Glimmer.app\nditto -c -k --keepParent Glimmer.app Glimmer.zip\n`,
      },
      {
        say: `<p>For Intel Macs as well you build a <b>universal</b> program: both kinds of code in one file. CMake takes a list. In CMake a list has
          a <code>;</code> between its parts, and in the shell a <code>;</code> ends the command. So the list goes in quotes.</p>`,
        task: 'Configure for <code>arm64</code> and <code>x86_64</code>, build, and let <code>lipo -archs</code> prove it on the Standalone program.',
        box: { kind: 'macbuild' },
        code: `cmake -B build\ncmake --build build\nlipo -archs build/Glimmer_artefacts/Release/Standalone/Glimmer.app/Contents/MacOS/Glimmer\n`,
        check: r => failed(r) || (/x86_64 arm64|arm64 x86_64/.test(r.output.split('\n').slice(-3).join(' ')) ? true : 'lipo should name two architectures at the end.'),
        hints: ['<code>-DCMAKE_OSX_ARCHITECTURES="arm64;x86_64"</code>'],
        solution: `cmake -B build -DCMAKE_OSX_ARCHITECTURES="arm64;x86_64"\ncmake --build build\nlipo -archs build/Glimmer_artefacts/Release/Standalone/Glimmer.app/Contents/MacOS/Glimmer\n`,
      },
    ],
  },
  {
    id: 'packages', title: 'an installer and a package', minutes: 20, bench: 'inno', lang: 'text',
    blurb: 'where Windows and Linux look for plug-ins, and how to put yours there',
    steps: [
      {
        say: `<p>Windows people expect a setup program. <b>Inno Setup</b> makes one from a text file: <code>[Setup]</code> says what it is,
          <code>[Files]</code> says what goes where, <code>[Icons]</code> makes the Start menu entry.</p>
          <p>The words in braces are folders that differ between computers. <code>{commoncf64}</code> is <code>C:\\Program Files\\Common Files</code>, and a host looks for VST3 plug-ins in
          <code>VST3</code> under it. A plug-in in the wrong folder is installed perfectly and found by nobody.</p>`,
        task: 'The CLAP is sent to the program\'s own folder, where no host looks. Send it to the <code>CLAP</code> folder under the common files.',
        code: INNO.replace('"{commoncf64}\\CLAP"', '"{app}"'),
        check: r => failed(r) || (!r.pc.found.VST3 ? 'The VST3 isn\'t found any more.' : !r.pc.found.CLAP ? 'The setup works, and hosts still can\'t find the CLAP.' : r.pc.found.app ? true : 'The Start menu entry is gone.'),
        hints: ['It looks like the VST3 line: <code>{commoncf64}\\CLAP</code>.'],
        solution: INNO,
      },
      {
        bench: 'box', lang: 'ship-sh', box: { kind: 'linux', ship: 'glimmer.deb' },
        say: `<p>A <code>.deb</code> for Debian and Ubuntu is a folder that looks like the computer it will land on, and a <code>DEBIAN/control</code> file with
          the name, version and so on. Whatever is in <code>pkg/usr/bin</code> arrives in <code>/usr/bin</code>.</p>
          <p><code>--root-owner-group</code> matters: without it the installed files belong to user number 1000 on your machine, who may be somebody else on theirs.</p>`,
        task: 'The plug-in is missing from the package. Hosts look in <code>/usr/lib/vst3</code>: copy <code>Glimmer.vst3</code> there, folder and all, before the package is built.',
        code: DEB.replace(/cp -R[^\n]*\n/, '# copy the VST3 here\n'),
        check: r => failed(r) || (r.friend.found && r.friend.found.VST3 ? true : 'It installs, but a host finds no VST3.'),
        hints: ['<code>cp -R build/Glimmer_artefacts/Release/VST3/Glimmer.vst3 pkg/usr/lib/vst3/</code>'],
        solution: DEB,
      },
    ],
  },
  {
    id: 'pipeline', title: 'the whole road, by robot', minutes: 26, bench: 'pipe', lang: 'ship-yaml',
    blurb: 'three systems, tests that count, a release from a tag, and secrets that stay secret',
    steps: [
      {
        say: `<p>Now put it together. One workflow, three machines, and nothing built by hand. A runner starts <b>empty</b>, every time: no code, no
          submodules, no build folder. What works on your computer because of something you did in March fails here, which is the point.</p>`,
        task: 'The build stops while configuring, on all three systems. Read the log and repair the first step.',
        pipe,
        code: PIPE.replace('        with:\n          submodules: recursive\n', ''),
        check: r => failed(r) || (r.runs.push.green && r.runs.push.jobs.length === 3 ? true : 'The push to main should be green on three systems.'),
        hints: ['JUCE is a submodule: a repository inside this one. The checkout has to fetch it too.', '<code>with:</code> and under it <code>submodules: recursive</code>.'],
        solution: PIPE,
      },
      {
        say: `<p>A release job waits for the builds with <code>needs</code>, and only runs for a tag with <code>if</code>. It collects what the others made, writes a
          list of <b>checksums</b>, so anyone can see that a download arrived whole, and publishes.</p>
          <p>Look at <code>permissions</code>. The workflow as a whole may only read. The one job that publishes may write. If a step is ever taken over by somebody
          else's bad update, this limits what it can do.</p>`,
        task: 'Finish the release job: only for tags, after the builds, with the right to write. A tag should give three zips and SHA256SUMS.txt, a push nothing.',
        pipe,
        code: PIPE + RELEASE.replace("    needs: build\n    if: startsWith(github.ref, 'refs/tags/v')\n", '').replace('    permissions:\n      contents: write\n', ''),
        check: r => {
          if (failed(r)) return failed(r);
          const t = r.runs.tag, p = r.runs.push;
          if (p.release) return 'A push to main made a release too. Give the job an if:.';
          if (!t.release) return 'The tag made no release: see which job is red, or skipped.';
          if (t.release.assets.length < 4 || !t.release.assets.includes('SHA256SUMS.txt')) return `The release has ${t.release.assets.join(', ')}. It should be three zips and the checksums.`;
          return p.green && r.runs.pr.green ? true : 'The push and the pull request should stay green.';
        },
        hints: ['<code>needs: build</code>', "<code>if: startsWith(github.ref, 'refs/tags/v')</code>", '<code>permissions:</code> with <code>contents: write</code> under it, inside the job.'],
        solution: PIPE + RELEASE,
      },
      {
        bench: 'js', lang: 'js',
        say: `<p>Last look before the world does. A built program can carry things you never meant to publish: the path of your home folder with your name in it, a
          password from a config file, an internal address. They are there as plain text between the machine code. The <code>strings</code> command prints them, and
          so can six lines of JavaScript.</p>`,
        task: 'Finish <code>leaks(text)</code>: a list of every home folder path (<code>/Users/name</code> or <code>/home/name</code>) and every key that starts with <code>sk-</code>, each once, in the order found.',
        code: `function leaks(text) {
  const found = text.match(/\\/Users\\/\\w+/g) || [];
  return found;
}
console.log(leaks('..\\0/Users/ada/glimmer/Main.cpp\\0sk-test-12ab\\0'));
`,
        exports: ['leaks'],
        check: r => {
          if (failed(r)) return failed(r);
          for (const [text, want] of [['a/Users/ada/x /home/bo/y', ['/Users/ada', '/home/bo']], ['sk-live-9 then /Users/ada/a and /Users/ada/b', ['sk-live-9', '/Users/ada']], ['nothing', []]]) {
            const c = call(r, 'leaks', text); if (c.error) return c.error;
            if (JSON.stringify(c.value) !== JSON.stringify(want)) return `leaks('${text}') gave ${JSON.stringify(c.value)}, and it should be ${JSON.stringify(want)}.`;
          }
          return true;
        },
        solution: `function leaks(text) {
  const found = text.match(/\\/(?:Users|home)\\/\\w+|sk-[\\w-]+/g) || [];
  return [...new Set(found)];
}
console.log(leaks('..\\0/Users/ada/glimmer/Main.cpp\\0sk-test-12ab\\0'));
`,
        hints: ['<code>|</code> means or in a pattern, and <code>(?:Users|home)</code> takes either.', '<code>[...new Set(list)]</code> keeps one of each.'],
      },
    ],
  },
];
