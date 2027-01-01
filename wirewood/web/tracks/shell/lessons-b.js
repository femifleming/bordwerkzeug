// Chapters 3 and 4: the machine, then scripts.
import { t, sc, q, ran, printed, gave } from './lib.js';

const S = String.raw;
const sh = s => s.replace(/@\{/g, '${');          // @{ in a script below stands for a dollar and a brace

const permissions = {
  id: 'permissions', title: 'permissions and sudo', minutes: 11, bench: 'term', blurb: 'who may read, write and run a file',
  chapter: 'the machine', chapterNote: 'permissions, processes, settings, other computers',
  steps: [
    t(`<p>Every file has an <b>owner</b>, usually the account that made it, and belongs to a <b>group</b> of accounts.
      <code>ls -l</code> shows both, and starts each line with something like <code>-rw-r--r--</code>.</p>
      <p>The first character is the kind of thing: <code>-</code> a file, <code>d</code> a folder. After it come three
      groups of three letters. The first group is what the owner may do, the second what members of the group may do,
      the third what every other account may do. <code>r</code> is read, <code>w</code> write, <code>x</code> execute
      (run it as a program), and <code>-</code> means not allowed. So <code>-rw-r--r--</code> is a file the owner may
      read and change, and everyone else may only read.</p>
      <p><code>chmod</code> (change mode) changes these. <code>chmod +x file</code> adds the x for all three.</p>
      <p>To run a program in the folder you are in, type <code>./name</code>: <code>.</code> is this folder. A bare name
      is only looked up in the system's program folders, so <code>hello.sh</code> alone would not be found.</p>`,
      'Try to run <code>./hello.sh</code>, see it refused, make it executable and run it.', './hello.sh\nchmod +x hello.sh\n./hello.sh',
      r => printed(r, /^sound check$/m) ? true : 'It needs the x before it will run.', ['<code>chmod +x hello.sh</code>'],
      { files: { '~/hello.sh': '#!/bin/sh\necho sound check\n' } }),
    t(`<p>The same nine letters can be written as three digits, one per group: owner, then group, then everyone else.
      Each digit is built by adding: read counts 4, write 2, execute 1, nothing 0. Read and write is 4 + 2 = 6,
      all three is 4 + 2 + 1 = 7, read only is 4.</p>
      <p>So <code>chmod 600 file</code> is 6 for the owner (read and write), 0 for the group, 0 for everyone else.
      <code>chmod 755</code> is the usual mode for a program: 7 for the owner, 5 (4 + 1, read and run) for the rest.</p>
      <p>These are <b>octal</b> numbers, which means base 8: each digit only goes from 0 to 7, because 7 is the most that
      4, 2 and 1 can add up to. Read 600 as three separate digits, not as six hundred.</p>`,
      'Make <code>fees.txt</code> readable and writable by you only, and check it with <code>ls -l</code>.', 'chmod 600 fees.txt\nls -l fees.txt',
      r => r.m.mode('~/fees.txt') !== '600' ? 'Its mode is ' + r.m.mode('~/fees.txt') + ' and should be 600.' : printed(r, /-rw-------/) ? true : 'Now look at it with ls -l.',
      ['6 is 4 + 2.'], { files: { '~/fees.txt': 'gallery fee 200\n' } }),
    t(`<p>Permissions are checked against the account that runs a command. As yourself you may change your own files, and
      only the owner can chmod a file. System files such as <code>/etc/hosts</code> are owned by <code>root</code>, the
      account that may do anything, whatever the permission letters say.</p>
      <p><code>sudo</code> (do as the superuser) runs one command as root. On a real computer it asks for your password,
      which stays invisible while you type. Read the command twice first.</p>
      <p><code>&gt;&gt;</code> is done by your shell, not by sudo, so <code>sudo echo x &gt;&gt; file</code> still fails on a
      root file. <code>tee</code> is a program that writes what comes in through the pipe into a file, and
      <code>-a</code> (append) makes it add to the end. sudo can run tee, so the writing is done as root.</p>`,
      'Add the line <code>192.168.1.30 pi</code> to <code>/etc/hosts</code>.', `echo "192.168.1.30 pi" | sudo tee -a /etc/hosts`,
      r => /^192\.168\.1\.30 pi$/m.test(r.m.text('/etc/hosts')) ? true : 'The line is not in /etc/hosts yet.',
      [`<code>echo "192.168.1.30 pi" | sudo tee -a /etc/hosts</code>`]),
    q(`<p>A forum post says: a script gives "permission denied", so run <code>sudo chmod -R 777 ~</code>.
      (<code>-R</code> is recursive: every file and folder inside as well.)</p>`, 'What is wrong with that?',
      ['nothing, it only affects your files', 'it lets every account on the machine change everything in your home folder', '777 removes permissions'], 1,
      'You needed one x on one file. -R with 777 opens everything to everyone, including keys that ssh then refuses to use.',
      { 0: 'They are your files, and now anyone may rewrite them.' }),
  ],
};

const HOG = { command: 'render --loop', pid: 2211, load: 98 };
const stubborn = { command: 'midi-bridge', pid: 2340, run: function* (p) { p.ignored.add('TERM'); for (;;) yield* p.sleep(60000); } };
const alive = (m, re) => m.ps({ all: true }).some(p => re.test(p.command) && !/^[XZ]/.test(p.state));

const processes = {
  id: 'processes', title: 'processes and signals', minutes: 11, bench: 'term', blurb: 'see what is running, pause it, stop it',
  steps: [
    t(`<p>A running program is a <b>process</b>, and each has a number, its PID. <code>ps aux</code> lists all of them with
      the share of processor each takes. <code>aux</code> is three old-style flags written without a dash:
      <code>a</code> and <code>x</code> together mean every process, <code>u</code> adds the owner and the %CPU column. <code>kill 123</code> asks process 123 to stop.</p>`,
      'The fans are loud. Find the process eating the processor and stop it.', 'ps aux | grep render\nkill 2211',
      r => alive(r.m, /render/) ? 'render is still running.' : alive(r.m, /coreaudiod/) ? true : 'You stopped something the Mac needs. Start over.',
      ['Look at the %CPU column of <code>ps aux</code>.', '<code>kill 2211</code>'], { processes: [HOG] }),
    t(`<p><code>kill</code> sends a <b>signal</b>, a short message to a process. The usual one, TERM, asks it to finish up,
      and a program may ignore it. <code>kill -9</code> (KILL) cannot be ignored, and gives the program no chance to save.
      Try TERM first. <code>pgrep -l name</code> finds processes by name and lists their numbers, <code>-l</code> adding
      the names.</p>`, 'Stop <code>midi-bridge</code>. Start politely.', 'pgrep -l midi\nkill 2340\nkill -9 2340',
      r => alive(r.m, /midi-bridge/) ? 'It is still there. It ignored the polite request.' : ran(r, /kill (-9 |-KILL )?2340|pkill/) && r.typed.findIndex(l => /kill/.test(l) && !/-9|-KILL/.test(l)) > -1 ? true : 'Gone, but try a plain kill first. Start over.',
      ['<code>pgrep -l midi</code> gives the number.', 'Then <code>kill -9 2340</code>.'], { processes: [stubborn] }),
    t(`<p><b>ctrl-z</b> pauses the program in front of you. <code>bg</code> lets it carry on in the background,
      <code>fg</code> brings it back, <code>jobs</code> lists them. A <code>&amp;</code> at the end of a line starts a program
      in the background straight away.</p>`, 'Run <code>sleep 300</code>, pause it, let it continue in the background, then list your jobs.',
      'sleep 300\n^Z\nbg\njobs', r => r.runs.some(x => /^jobs/.test(x.line) && /running\s+sleep 300/.test(x.out)) ? true : 'jobs should show sleep 300 as running.',
      ['sleep 300, ctrl-z, <code>bg</code>, <code>jobs</code>']),
    q(`<p>A recorder script is writing a long WAV file and you want it to end cleanly.</p>`, 'Which do you send?',
      ['kill -9, it always works', 'ctrl-z', 'ctrl-c or a plain kill'], 2,
      'INT and TERM let a program close its file and fix the header. KILL ends it mid-write. ctrl-z only pauses.',
      { 0: 'It works, and can leave a broken file.' }),
  ],
};

const env = {
  id: 'environment', title: 'PATH and dotfiles', minutes: 12, bench: 'term', blurb: 'variables programs inherit, and settings that stay',
  steps: [
    t(`<p><code>NAME=value</code> (no spaces) sets a variable in this shell only. <code>export NAME=value</code> also
      hands it to every program started from here. Those handed down are the <b>environment</b>.</p>
      <p><code>bash -c 'text'</code> starts a new shell that runs the text as a command. The single quotes stop your
      shell swapping <code>$PLACE</code> first, so the new shell has to find it.</p>`,
      'Set and export <code>PLACE</code> as <code>park</code>, then ask a new shell for it with <code>bash -c \'echo $PLACE\'</code>.',
      `export PLACE=park\nbash -c 'echo $PLACE'`, r => r.runs.some(x => /bash -c/.test(x.line) && x.out === 'park\n') ? true : 'The inner shell should print park.', ['Start with <code>export</code>.']),
    t(`<p>When you type a name, the shell searches the folders in <code>PATH</code>, left to right, separated by colons.
      A folder of your own on that list turns your scripts into commands.</p>
      <p><code>export PATH="$HOME/bin:$PATH"</code> builds the new value from your folder, a colon, then the old value, so
      nothing already on the list is lost.</p>`,
      'There is a script <code>~/bin/check</code>. Add <code>~/bin</code> to PATH and run it by name alone.',
      'export PATH="$HOME/bin:$PATH"\ncheck', r => r.runs.some(x => /^check$/.test(x.line) && /batteries charged/.test(x.out)) ? true : 'Typing just check should work.',
      [`<code>export PATH="$HOME/bin:$PATH"</code>`], { files: { '~/bin/check': { text: '#!/bin/sh\necho batteries charged\n', mode: 0o755 } } }),
    t(`<p>Those settings vanish when the window closes. On a Mac your shell, zsh, reads <code>~/.zshrc</code> each time it
      starts, so lasting settings go there. An <code>alias</code> is a short name for a longer command.
      <code>source file</code> runs a file's lines in the shell you are in, as if you had typed them.</p>
      <p>The line to append holds double quotes, so wrap it in single quotes for echo: the inner double quotes then go
      into the file as they are.</p>`,
      'Append <code>alias ll="ls -l"</code> to <code>~/.zshrc</code>, then read the file into this shell with <code>source</code> and try <code>ll</code>.',
      `echo 'alias ll="ls -l"' >> ~/.zshrc\nsource ~/.zshrc\nll`,
      r => { const s = r.m.session(); const a = s.run('alias').out; return !/^ll=/m.test(a) ? 'A new terminal would not know ll yet: is it in ~/.zshrc?' : /^# keep/m.test(r.m.text('~/.zshrc')) ? true : 'The old line is gone: append with two arrows.'; },
      [`<code>echo 'alias ll="ls -l"' &gt;&gt; ~/.zshrc</code>`], { files: { '~/.zshrc': '# keep\n' } }),
    q(`<p>After editing .zshrc you type <code>ls</code> and get "command not found".</p>`, 'The most likely cause?',
      ['ls was deleted', 'PATH was replaced instead of added to', 'you need sudo'], 1,
      'export PATH="$HOME/bin" throws the system folders away. Keep $PATH in the new value. /bin/ls still works while you repair it.',
      { 0: 'The program is still in /bin: the shell has stopped looking there.' }),
  ],
};

const beyond = {
  id: 'beyond', title: 'installing, and other computers', minutes: 10, bench: 'term', blurb: 'package managers, curl and ssh',
  steps: [
    t(`<p>A <b>package manager</b> fetches programs and keeps track of them. Debian and Raspberry Pi use
      <code>apt</code>. A Mac does not come with one; most people add Homebrew from brew.sh, whose command is
      <code>brew</code>. This pretend Mac has a small stand-in.</p>`, 'Install <code>tree</code> and use it on <code>field</code>.',
      'brew install tree\ntree field', r => printed(r, /── park/) ? true : 'Install it, then run tree field.', ['<code>brew install tree</code>'],
      { files: { '~/field/park/dawn.wav': 'x', '~/field/station/hum.wav': 'x' } }),
    t(`<p><code>curl url</code> fetches what is at a web address and prints it. <code>-o file</code> saves it, and
      <code>-f</code> makes a missing page count as a failure instead of saving the error page.</p>
      <p>The web here is pretend too.</p>`, 'Save <code>http://radio.example/tides.txt</code> as <code>tides.txt</code>.',
      'curl -f -o tides.txt http://radio.example/tides.txt', r => /high 06:12/.test(r.m.text('~/tides.txt') || '') ? true : 'tides.txt should hold the page.',
      ['<code>curl -f -o tides.txt …</code>'], { sites: { 'radio.example/tides.txt': 'high 06:12\nlow 12:30\n' } }),
    q(`<p><code>ssh pi@pi.local</code> opens a shell on another computer, here a Raspberry Pi on your network. What you
      type then runs there, until you type <code>exit</code>.</p>`, 'You run <code>ssh pi@pi.local</code> and then <code>rm -r takes</code>. Which takes go?',
      ['the ones on your laptop', 'the ones on the Pi', 'both'], 1, 'Read the prompt before you press Enter: it says which computer you are on.',
      { 0: 'After ssh, every command runs on the far machine.' }),
    q(`<p>Install pages often say <code>curl -fsSL https://… | sh</code>. (<code>-s</code> is silent, <code>-S</code> still
      shows errors, <code>-L</code> follows the page if it has moved.)</p>`, 'What does that line do?',
      ['downloads a script to read later', 'runs whatever the server sends, as you, at once', 'installs inside a safe box'], 1,
      'Download to a file, read it, then decide. Run it only if you trust where it came from.',
      { 0: 'There is no file: it goes straight into a shell.', 2: 'There is no box. It can do anything you can.' }),
  ],
};

const TAKES = { '~/takes/a.wav': 'RIFF a\n', '~/takes/b.wav': 'RIFF b\n', '~/takes/c d.wav': 'RIFF c\n', '~/takes/list.txt': 'x\n' };

const first = {
  id: 'first-script', title: 'your first script', minutes: 12, bench: 'script', lang: 'sh', blurb: 'a file of commands, with variables and arguments',
  chapter: 'scripts', chapterNote: 'from a list of commands to a tool',
  steps: [
    sc(`<p>A <b>script</b> is a text file of commands, run in order. The first line, <code>#!/bin/bash</code>, says which
      program reads it. bash is a shell much like zsh and is found on nearly every system.</p>
      <p>Press run: the editor is saved as <code>tool.sh</code> and typed as <code>./tool.sh</code>.</p>`,
      'Make the script create the folder <code>session/audio</code> and then print <code>ready</code>.',
      S`#!/bin/bash
⟪mkdir -p session/audio
echo ready¦# your commands go here⟫
`, r => !r.m.has('~/session/audio') ? 'No session/audio folder afterwards.' : gave(r, 'ready') ? true : 'It should print exactly ready.', ['mkdir with -p, then echo.']),
    sc(`<p><code>name=value</code> sets a variable, <code>$name</code> reads it. <code>$(command)</code> is replaced by
      what the command prints. <code>date +%F</code> prints today as year-month-day.</p>`,
      'Make a folder called <code>session-</code> followed by today\'s date.',
      S`#!/bin/bash
⟪today=$(date +%F)¦today=today⟫
mkdir "session-$today"
`, r => r.m.has('~/session-2026-03-14') ? true : 'This computer\'s date is 2026-03-14, so I want session-2026-03-14.', ['<code>today=$(…)</code> with date inside.']),
    sc(`<p><code>$1</code> is the first word typed after the script's name, <code>$2</code> the second, <code>$#</code> how
      many there are. Keep them in double quotes, so a name with spaces stays one word.</p>`,
      'The script is given a name. Make a folder of that name with <code>audio</code> inside it.',
      S`#!/bin/bash
mkdir -p ⟪"$1/audio"¦gig/audio⟫
`, r => r.m.has('~/night one/audio') ? (r.m.has('~/night') ? 'You made a folder called night as well: quote $1.' : true) : 'I ran ./tool.sh "night one" and expected the folder night one/audio.', ['Use <code>"$1/audio"</code>.'], {}, ['./tool.sh "night one"']),
    sc(`<p>Every command ends with an <b>exit code</b>: 0 for success, anything else for failure. <code>$?</code> holds the
      last one. A script can give its own with <code>exit 2</code>. Errors belong on the error stream:
      <code>echo "…" &gt;&amp;2</code>. A program has two output streams: 1 for normal output and 2 for errors, and
      <code>&gt;&amp;2</code> sends this echo to stream 2.</p><p><code>a || b</code> runs b only if a failed. <code>a &amp;&amp; b</code> only if it worked.</p>
      <p>The <code>if ... fi</code> block in the editor runs its lines only when the test holds. <code>[ $# -eq 0 ]</code>
      asks whether the number of arguments equals 0 (<code>-eq</code> compares numbers). The next lesson covers tests.</p>`,
      'With no argument, the script should complain on the error stream and exit with code 2.',
      S`#!/bin/bash
if [ $# -eq 0 ]; then
  ⟪echo "usage: tool.sh name" >&2
  exit 2¦echo "no name"⟫
fi
mkdir -p "$1"
`, r => r.runs[0].code !== 2 ? 'Without a name it ended with code ' + r.runs[0].code + '.' : !r.runs[0].err || r.runs[0].out ? 'The message should go to the error stream, with >&2.' : r.m.has('~/live') ? true : 'With a name it should still make the folder.',
      ['<code>&gt;&amp;2</code> after the echo, then <code>exit 2</code>.'], {}, ['./tool.sh', './tool.sh live']),
  ],
};

const loops = {
  id: 'loops', title: 'tests and loops', minutes: 13, bench: 'script', lang: 'sh', blurb: 'if, for and while read',
  steps: [
    sc(`<p><code>[ -f "$x" ]</code> asks whether x is a file, <code>[ -d "$x" ]</code> a folder. The spaces inside the
      brackets matter: <code>[</code> is itself a command. <code>if</code> runs its block when the command succeeds.</p>
      <p>The block starts after <code>then</code> and ends at <code>fi</code> (if backwards). Lines after
      <code>else</code> run when the test failed. The <code>;</code> ends a command, the same as a new line would, so
      <code>then</code> can sit on the same line.</p>`,
      'Print <code>found</code> if the argument is a file, <code>missing</code> if not.',
      S`#!/bin/bash
if ⟪[ -f "$1" ]¦true⟫; then
  echo found
else
  echo missing
fi
`, r => r.runs[0].out === 'found\n' && r.runs[1].out === 'missing\n' ? true : 'I ran it on a real file and on a name that is not there.', ['<code>[ -f "$1" ]</code>'],
      { files: TAKES }, ['./tool.sh "takes/c d.wav"', './tool.sh nothing.wav']),
    sc(sh(`<p><code>for f in takes/*.wav</code> runs the block between <code>do</code> and <code>done</code> once per matching
      file, with its name in <code>f</code>.</p>
      <p><code>@{f%.wav}</code> is f with <code>.wav</code> cut off the end. A dollar sign followed by braces is another
      meaning for braces: they wrap a variable's name, so the shell knows where the name ends, and room for an
      instruction after it. <code>%</code> cuts a pattern off the end of the value. This is not brace expansion, which
      needs a comma inside and no dollar sign.</p>`),
      'Copy every <code>x.wav</code> to <code>x.bak</code> in the same folder.',
      sh(S`#!/bin/bash
for f in takes/*.wav; do
  cp ⟪"$f" "@{f%.wav}.bak"¦$f takes/copy.bak⟫
done
`), r => ['a', 'b', 'c d'].every(n => r.m.has(`~/takes/${n}.bak`)) ? true : 'Each take needs its own .bak, "c d" included. Look at the quotes.',
      [sh('The new name is <code>"@{f%.wav}.bak"</code>.')], { files: TAKES }),
    sc(`<p><code>while IFS=, read -r place sound secs; do … done &lt; file</code> reads a file line by line, splitting each
      at commas into those variables. <code>IFS</code> is the list of characters the shell splits at, and
      <code>IFS=,</code> just before <code>read</code> sets it to a comma for that one command. <code>-r</code> keeps
      backslashes as they are. <code>&lt; file</code> at the end feeds the file into the loop as its input, the opposite
      way to <code>&gt;</code>.</p>
      <p><code>$(( ))</code> does whole-number sums. Inside it, names need no dollar sign.</p>`,
      'Print the total of the third column of <code>log.csv</code>.',
      S`#!/bin/bash
total=0
while IFS=, read -r place sound secs; do
  ⟪total=$((total + secs))¦total=$secs⟫
done < log.csv
echo "$total"
`, r => gave(r, '87') ? true : 'The three takes last 30, 12 and 45 seconds: 87 in all.', ['Add secs to what total already holds.'],
      { files: { '~/log.csv': 'park,rain,30\nstation,hum,12\npark,birds,45\n' } }),
    q(`<p>In zsh at the prompt, <code>x="a b"; printf '[%s]' $x</code> prints <code>[a b]</code>. In a bash script it prints
      <code>[a][b]</code>. (printf prints its pattern once per argument, with <code>%s</code> marking where the argument
      goes, and <code>;</code> separates two commands on one line.)</p>`, 'What should a script writer do?',
      ['write "$x" whenever a variable holds a name or text', 'avoid variables', 'rely on zsh behaviour'], 0,
      'bash splits an unquoted variable at spaces. Quoted, it behaves the same everywhere.', { 2: 'A script starting #!/bin/bash is read by bash.' }),
  ],
};

const safe = {
  id: 'safety', title: 'scripts that fail safely', minutes: 14, bench: 'script', lang: 'sh', blurb: 'functions, set -euo pipefail and traps',
  steps: [
    sc(`<p>A <b>function</b> names a block of commands. <code>stamp() { ... }</code> defines one called stamp: the
      <code>()</code> marks it as a function and stays empty, and the braces hold its commands. Here braces group
      commands, a third meaning, so they need a space after <code>{</code> and a new line or <code>;</code> before
      <code>}</code>. Afterwards <code>stamp rain</code> runs it like any command.</p>
      <p>Inside it, <code>$1</code> is the function's own argument, and <code>local</code> keeps a variable private to
      it.</p>`, 'Write <code>stamp</code> so it prints the date, a dash, then its argument.',
      S`#!/bin/bash
stamp() {
  ⟪local name=$1
  echo "$(date +%F)-$name"¦echo "$1"⟫
}
stamp rain
stamp "night trains"
`, r => gave(r, '2026-03-14-rain\n2026-03-14-night trains') ? true : 'Each line should look like 2026-03-14-rain.', ['<code>$(date +%F)</code> can sit inside double quotes.']),
    sc(`<p>Bug hunt. By default a script carries on after a failure. Here the folder name is wrong, <code>cd</code> fails,
      and <code>rm</code> runs wherever you happen to be.</p>
      <p><code>set -euo pipefail</code> at the top: <code>-e</code> stops at a failed command, <code>-u</code> at a
      variable never set, <code>-o pipefail</code> makes a pipe fail if any part of it did. The three are written
      together, with <code>pipefail</code> as the name that <code>-o</code> takes.</p>
      <p><code>rm -f</code> (force) does not complain when there is nothing to remove.</p>`,
      'Run it, look at what got removed, then add the line that makes it stop.',
      S`#!/bin/bash
⟪set -euo pipefail¦# one line is missing here⟫
cd "$1"
rm -f *.tmp
`, r => !r.m.has('~/keep.tmp') ? 'keep.tmp in your home folder was deleted: cd failed and the script carried on.' : !r.m.has('~/work/junk.tmp') ? true : 'When the folder exists it should still clean it.',
      ['The line begins with <code>set</code>.'], { files: { '~/keep.tmp': 'x', '~/work/junk.tmp': 'x' } }, ['./tool.sh wrok', './tool.sh work']),
    q(`<p><code>set -e</code> has gaps. It ignores a failure in an <code>if</code> condition and on the left of
      <code>||</code> or <code>&amp;&amp;</code>. And <code>((n++))</code>, which adds one to n, counts as a failure when n was 0.</p>`, 'So what is it?',
      ['a full guarantee', 'a net that catches many mistakes, not a replacement for checking', 'useless'], 1,
      'Keep it, and still test the things that matter. Count with n=$((n+1)).', { 0: 'The cases above slip past it or surprise you.' }),
    sc(`<p><code>trap 'command' EXIT</code> runs the command when the script ends, whether it succeeded or not. It is how
      you clean up. <code>mktemp</code> makes a fresh temporary file and prints its path.</p>`,
      'Make sure the temporary file is removed even though the script fails halfway.',
      S`#!/bin/bash
set -euo pipefail
tmp=$(mktemp)
echo "$tmp" > where.txt
⟪trap 'rm -f "$tmp"' EXIT¦# clean up, however this ends⟫
echo draft > "$tmp"
cp missing.wav "$tmp"
rm -f "$tmp"
`, r => { const p = (r.m.text('~/where.txt') || '').trim(); return p && !r.m.has(p) ? (r.runs[0].code ? true : 'The script should still report failure.') : 'The temporary file is still there: the last rm was never reached.'; },
      [`<code>trap 'rm -f "$tmp"' EXIT</code>`]),
  ],
};

export const CARD = {
  '~/card/2026-03-02_park_rain.wav': 'RIFF rain\n', '~/card/2026-03-02_park_birds.wav': 'RIFF birds\n',
  '~/card/2026-03-05_station_night trains.wav': 'RIFF trains\n', '~/card/settings.txt': 'gain 4\n',
};
const sorted = r => ['park/2026-03-02_park_rain', 'park/2026-03-02_park_birds', 'station/2026-03-05_station_night trains']
  .every(n => r.m.has(`~/library/${n}.wav`));
const kept = r => r.m.has('~/card/2026-03-02_park_rain.wav');
const GO = ['./tool.sh card library'];

const capstone = {
  id: 'field-tool', title: 'capstone: file the recordings', minutes: 20, bench: 'script', lang: 'sh', blurb: 'a tool that copies a recorder card into a sorted library',
  steps: [
    sc(sh(`<p>Your recorder names files <code>date_place_sound.wav</code>. You will build a tool:
      <code>tool.sh card library</code> copies each recording into <code>library/place/</code>. First, get the place out of
      a name, with the braces you met in the loops lesson. After the name, <code>#</code> cuts a pattern off the start
      and <code>%</code> off the end. Doubled, <code>##</code> and <code>%%</code> cut as much as the pattern can match,
      and single they cut as little. <code>*</code> means any characters, as in file names.</p>
      <p>So <code>@{f##*/}</code> drops everything up to the last slash (the folders), <code>@{name#*_}</code> drops up
      to the first underscore, and <code>@{rest%%_*}</code> drops from the first underscore on.</p>`), 'Make it print the place of each recording.',
      sh(S`#!/bin/bash
for f in "$1"/*.wav; do
  name=@{f##*/}
  rest=@{name#*_}
  place=⟪@{rest%%_*}¦$rest⟫
  echo "$place"
done
`), r => gave(r, 'park\npark\nstation') ? true : 'One place a line: park, park, station.', ['Cut everything from the underscore on.'], { files: CARD }, GO),
    sc(`<p>Now the copying. A backup tool <b>copies</b> and leaves the card alone: you erase a card only after checking.</p>`,
      'Copy each file into <code>"$2/$place"</code>, making the folder first.',
      sh(S`#!/bin/bash
set -euo pipefail
for f in "$1"/*.wav; do
  name=@{f##*/}
  rest=@{name#*_}
  place=@{rest%%_*}
  ⟪mkdir -p "$2/$place"
  cp "$f" "$2/$place/"¦# make the folder, copy the file⟫
done
`), r => !kept(r) ? 'The card lost a file: copy, never move.' : sorted(r) ? true : 'The library is not filled in by place.', ['mkdir -p, then cp, both with quotes.'], { files: CARD }, GO),
    sc(`<p>Run it twice and it should be harmless: never write over a file already in the library. Count what is new.</p>`,
      'Skip files that already exist (<code>[ -e path ]</code> asks whether something is there, <code>continue</code> jumps to the next file), count the copies, and print <code>copied N</code>.',
      sh(S`#!/bin/bash
set -euo pipefail
new=0
for f in "$1"/*.wav; do
  name=@{f##*/}
  rest=@{name#*_}
  dir="$2/@{rest%%_*}"
  mkdir -p "$dir"
  ⟪if [ -e "$dir/$name" ]; then continue; fi¦# skip it if it is already there⟫
  cp "$f" "$dir/"
  ⟪new=$((new + 1))¦# count it⟫
done
echo "copied $new"
`), r => r.runs[0].out !== 'copied 3\n' ? 'The first run should say copied 3.' : r.runs[2].out !== 'copied 0\n' ? 'The second run should say copied 0.' : /my note/.test(r.m.text('~/library/park/2026-03-02_park_rain.wav') || '') ? true : 'The second run wrote over a file that was already in the library.',
      ['<code>[ -e "$dir/$name" ]</code> asks whether it exists.'], { files: CARD },
      ['./tool.sh card library', 'echo my note >> library/park/2026-03-02_park_rain.wav', './tool.sh card library']),
    sc(sh(`<p>Last, refuse bad input before doing anything. <code>@{2:-}</code> means the second argument, or nothing if
      there is none, which keeps <code>-u</code> quiet. In a test, <code>-ne</code> is not equal and <code>!</code> turns
      the answer round, so <code>[ ! -d "$1" ]</code> asks whether $1 is not a folder.</p>
      <p><code>[ -e "$f" ] || continue</code> in the loop skips the pattern itself: when no .wav matches, the shell leaves
      <code>card/*.wav</code> as it is.</p><p>A real tool would also compare the copies (with
      <code>cmp</code>) before you wipe the card.</p>`), 'Stop with code 2 and a message on the error stream unless there are two arguments and the first is a folder.',
      sh(S`#!/bin/bash
set -euo pipefail
⟪if [ $# -ne 2 ] || [ ! -d "$1" ]; then
  echo "usage: tool.sh card library" >&2
  exit 2
fi¦# check the input here⟫
new=0
for f in "$1"/*.wav; do
  [ -e "$f" ] || continue
  name=@{f##*/}
  rest=@{name#*_}
  dir="$2/@{rest%%_*}"
  mkdir -p "$dir"
  if [ -e "$dir/$name" ]; then continue; fi
  cp "$f" "$dir/"
  new=$((new + 1))
done
echo "copied $new"
`), r => r.runs[0].code !== 2 || r.runs[1].code !== 2 ? 'With one argument, or a folder that is not there, it should exit with 2.' : !r.runs[0].err ? 'Say why, on the error stream.' : r.m.has('~/lib2') ? 'It made a library for a card that does not exist.' : sorted(r) && r.runs[2].out === 'copied 3\n' ? true : 'With good input it should still copy the three files.',
      ['<code>[ $# -ne 2 ] || [ ! -d "$1" ]</code>'], { files: CARD }, ['./tool.sh card', './tool.sh crad lib2', './tool.sh card library']),
  ],
};

export const lessonsB = [permissions, processes, env, beyond, first, loops, safe, capstone];
