// Chapters 1 and 2: the terminal, files, words and pipes.
import { t, q, ran, printed, gave } from './lib.js';

const REC = {
  '~/field/park/dawn.wav': 'RIFF park dawn\n', '~/field/park/rain.wav': 'RIFF park rain\n',
  '~/field/station/hum.wav': 'RIFF station hum\n', '~/field/station/trains.wav': 'RIFF station trains\n',
  '~/field/notes.txt': 'dawn chorus, mic low\nrain on the shelter\n',
};
const LOG = 'park,rain,30\nstation,hum,12\npark,birds,45\nyard,wind,5\nstation,trains,61\npark,rain,18\n';

const what = {
  id: 'what', title: 'what a terminal is', minutes: 8, bench: 'term', blurb: 'a prompt, a command, an answer',
  chapter: 'the terminal', chapterNote: 'look around, move, make, read',
  steps: [
    t(`<p>A <b>terminal</b> is a window where you ask the computer for things by typing. The text ending in <code>%</code>
      is the <b>prompt</b>: it says who you are, on which computer, in which folder, and that it is your turn.</p>
      <p>The one here is a pretend computer inside the lesson, so nothing can break. The same commands work in the
      Terminal app on your own Mac.</p>`, 'Click beside the prompt, type <code>whoami</code> and press Enter.',
      'whoami', r => printed(r, /^you$/m) ? true : 'Type whoami, all one word, then Enter.', ['The command is <code>whoami</code>.']),
    t(`<p>A line starts with the name of a program. Words after it, split by spaces, are its <b>arguments</b>: what you hand
      to it. <code>echo</code> prints its arguments back.</p>`, 'Make the computer print <code>testing one two</code>.',
      'echo testing one two', r => gave(r, 'testing one two') ? true : 'I am looking for a line that prints: testing one two',
      ['Put the words after <code>echo</code>.']),
    t(`<p>A <b>folder</b> (also called a directory) holds files and other folders. In the terminal you are always standing in
      one. <code>pwd</code> prints which, and <code>ls</code> lists what is in it.</p>`,
      'Ask where you are, then list what is there.', 'pwd\nls',
      r => !printed(r, /^\/Users\/you$/m) ? 'First ask where you are with pwd.' : printed(r, /field/) ? true : 'Now list the folder with ls.',
      ['Two commands: <code>pwd</code>, Enter, <code>ls</code>.'], { files: REC }),
    t(`<p>You rarely type a line twice. <b>↑</b> brings back earlier lines and <b>↓</b> goes forward again. If a command runs
      too long, or you have typed a mess, <b>ctrl-c</b> stops it and gives you a fresh prompt.</p>`,
      'Run <code>sleep 100</code> (it does nothing for 100 seconds), stop it with ctrl-c, then run <code>echo free</code>.',
      'sleep 100\n^C\necho free', r => ran(r, /^sleep/) && r.runs.some(x => /^sleep/.test(x.line) && x.code === 130) && printed(r, /^free$/m) ? true : 'Start the sleep, press ctrl and c while it waits, then echo free.',
      ['Hold the control key and press c.']),
  ],
};

const moving = {
  id: 'moving', title: 'moving about', minutes: 9, bench: 'term', blurb: 'cd, paths, ~ and .. and the tab key',
  steps: [
    t(`<p><code>cd</code> (change directory) walks into a folder. <code>cd ..</code> goes up one, to the folder that
      holds this one. <code>cd</code> alone takes you home.</p>`, 'Go into <code>field</code>, then into <code>park</code>, and list it.',
      'cd field\ncd park\nls', r => r.cwd !== '/Users/you/field/park' ? 'You are in ' + r.cwd + '. Walk into field, then park.' : printed(r, /dawn\.wav/) ? true : 'You are there: now ls.',
      ['<code>cd field</code> first.'], { files: REC }),
    t(`<p>A <b>path</b> names a place. One starting with <code>/</code> is <b>absolute</b>: it begins at the top of the
      disk and means the same from anywhere. Without the slash it is <b>relative</b>: it begins where you stand.
      <code>~</code> is short for your home folder, and <code>..</code> can sit inside a path. A single dot,
      <code>.</code>, means the folder you are in now.</p>`,
      'You start inside <code>park</code>. Go to <code>station</code> in one command.', 'cd ../station',
      r => r.cwd === '/Users/you/field/station' && r.runs.length === 1 ? true : 'One cd, from a fresh start (press "start over"). You are in ' + r.cwd + '.',
      ['Up one, then down into station: <code>../station</code>.'], { files: REC, cwd: '~/field/park' }),
    t(`<p>Press <b>tab</b> and the shell finishes a name for you. If several names fit, press tab twice to see them.
      Real users lean on it constantly: it is faster, and a completed name can't be misspelt.</p>`,
      'List the folder with the long name without typing all of it.', 'ls ~/field-recordings-unsorted',
      r => printed(r, /take-01/) ? true : 'ls that folder. Type ls field and press tab.', ['Type <code>ls fi</code>, then tab.'],
      { files: { '~/field-recordings-unsorted/take-01.wav': 'x' } }),
    t(`<p>Words starting with <code>-</code> are <b>flags</b>: switches that change what a program does.
      <code>ls -l</code> is the long list, with sizes and dates. <code>ls -a</code> also shows names starting with a dot,
      which are normally hidden. Flags combine: <code>ls -la</code>.</p>`,
      'There is a hidden file in <code>field</code>. Find its name.', 'ls -a field',
      r => printed(r, /\.gear/) ? true : 'A plain ls hides it. Which flag shows all?', ['<code>ls -a field</code>'],
      { files: { ...REC, '~/field/.gear': 'recorder, two mics\n' } }),
  ],
};

const making = {
  id: 'making', title: 'making and destroying', minutes: 10, bench: 'term', blurb: 'mkdir, cp, mv and rm, with care',
  steps: [
    t(`<p><code>mkdir</code> makes a folder. With <code>-p</code> it makes every folder on the way too.
      <code>touch</code> makes an empty file.</p>`, 'Make <code>gig/audio</code> with one mkdir, then an empty file <code>gig/setlist.txt</code>.',
      'mkdir -p gig/audio\ntouch gig/setlist.txt',
      r => !r.m.has('~/gig/audio') ? 'There is no gig/audio yet.' : r.m.has('~/gig/setlist.txt') ? true : 'Now touch the setlist.',
      ['<code>mkdir -p gig/audio</code>']),
    t(`<p><code>cp from to</code> copies and <code>mv from to</code> moves, which is also how you rename. For a folder,
      cp needs <code>-r</code>: recursive, meaning everything inside as well.</p>
      <p>Neither asks before writing over a file that is already there. <code>cp -i</code> and <code>mv -i</code> do ask.</p>`,
      'Back up the whole <code>field</code> folder as <code>backup</code>. Then rename <code>field/notes.txt</code> to <code>field/log.txt</code>.',
      'cp -r field backup\nmv field/notes.txt field/log.txt',
      r => !r.m.has('~/backup/park/rain.wav') ? 'backup should hold a copy of everything in field.' : r.m.has('~/field/log.txt') && !r.m.has('~/field/notes.txt') ? true : 'Now rename notes.txt to log.txt with mv.',
      ['<code>cp -r field backup</code>'], { files: REC }),
    t(`<p><code>rm</code> removes a file. There is no bin and no undo. <code>rm -r</code> removes a folder and all of it.
      A safe habit: run <code>ls</code> with the same words first, read the list, then press ↑ and change ls to rm.</p>`,
      'Remove the <code>scratch</code> folder and nothing else.', 'ls scratch\nrm -r scratch',
      r => !r.m.has('~/field/park/dawn.wav') ? 'A recording is gone. Start over.' : r.m.has('~/scratch') ? 'scratch is still there.' : true,
      ['<code>rm -r scratch</code>'], { files: { ...REC, '~/scratch/test1.wav': 'x', '~/scratch/test2.wav': 'x' } }),
    q(`<p>You meant to type <code>rm -r old takes</code> to delete a folder called "old takes".</p>`, 'What does that line try to remove?',
      ['one folder called "old takes"', 'two things: "old" and "takes"', 'nothing, it stops with a syntax error'], 1,
      'Spaces split arguments, so rm gets two names. If a folder called takes exists, it goes. Write rm -r "old takes".',
      { 0: 'The shell cuts the line at spaces before rm ever sees it.', 2: 'It is perfectly good grammar, which is the danger.' }),
  ],
};

const reading = {
  id: 'reading', title: 'reading files and asking for help', minutes: 9, bench: 'term', blurb: 'cat, head, tail, wc and man',
  steps: [
    t(`<p><code>cat</code> prints a whole file. For long ones, <code>head -n 3</code> gives the first three lines and
      <code>tail -n 3</code> the last three. <code>less</code> pages through a file (press q to leave; here it prints it all).</p>`,
      'Print only the last two lines of <code>log.csv</code>.', 'tail -n 2 log.csv',
      r => gave(r, 'station,trains,61\npark,rain,18') ? true : 'Exactly the last two lines, please.', ['<code>tail -n 2</code>'], { files: { '~/log.csv': LOG } }),
    t(`<p><code>wc</code> counts. <code>wc -l</code> counts lines.</p>`, 'How many takes are in <code>log.csv</code>? Have the computer count them.',
      'wc -l log.csv', r => printed(r, /^\s*6 log\.csv/) || printed(r, /^\s*6\s*$/) ? true : 'Count the lines with wc.',
      ['<code>wc -l log.csv</code>'], { files: { '~/log.csv': LOG } }),
    t(`<p>Every ordinary program has a manual. <code>man ls</code> shows the page for ls. On a real Mac the page is long:
      scroll with the arrows, search with <code>/word</code>, leave with q. The pages here are short.</p>`,
      'Read the manual for <code>head</code>, then use what you learn to print the first line of <code>log.csv</code>.',
      'man head\nhead -n 1 log.csv', r => !ran(r, /^man head/) ? 'Start with man head.' : gave(r, 'park,rain,30') ? true : 'Now the first line only.',
      ['The flag is <code>-n</code> and a number.'], { files: { '~/log.csv': LOG } }),
    t(`<p><code>type name</code> tells you what a word really is: a program on disk, a word built into the shell, or a
      nickname someone set up.</p>`, 'Ask what <code>cd</code> is, and what <code>ls</code> is.', 'type cd\ntype ls',
      r => printed(r, /cd is a shell builtin/) && printed(r, /ls is \/bin\/ls/) ? true : 'Use type on both.', ['<code>type cd</code>']),
  ],
};

const words = {
  id: 'words', title: 'wildcards and quoting', minutes: 10, bench: 'term', blurb: 'what the shell does to your line before the program sees it',
  chapter: 'words and pipes', chapterNote: 'quoting, pipes, text tools, find',
  steps: [
    t(`<p>Before a program starts, the shell rewrites your line. <code>*</code> stands for any run of characters in a file
      name, <code>?</code> for exactly one. <code>ls *.wav</code> never shows ls the star: the shell swaps it for the
      matching names. These patterns are called <b>wildcards</b> or globs.</p>`,
      'Move every <code>.wav</code> file in <code>inbox</code> into <code>inbox/audio</code> with one mv.', 'mkdir inbox/audio\nmv inbox/*.wav inbox/audio',
      r => (r.m.ls('~/inbox/audio') || []).length !== 3 ? 'inbox/audio should end up with the three wav files.' : r.m.has('~/inbox/flyer.pdf') ? true : 'The flyer should have stayed put.',
      ['Make the folder first.', '<code>mv inbox/*.wav inbox/audio</code>'],
      { files: { '~/inbox/a.wav': 'x', '~/inbox/b.wav': 'x', '~/inbox/c.wav': 'x', '~/inbox/flyer.pdf': 'x' } }),
    t(`<p>Spaces split words, so a name with a space needs <b>quotes</b> or a backslash before the space. Single quotes
      keep everything exactly as typed. Double quotes keep spaces but still swap <code>$NAME</code> for its value.</p>`,
      'Rename <code>take one.wav</code> to <code>take-1.wav</code>.', 'mv "take one.wav" take-1.wav',
      r => r.m.has('~/take-1.wav') && !r.m.has('~/take one.wav') ? true : 'The old name has a space in it: quote it.',
      ['<code>mv "take one.wav" take-1.wav</code>'], { files: { '~/take one.wav': 'x' } }),
    t(`<p><code>$HOME</code> is a <b>variable</b>: a name standing for some text, here your home folder.</p>`,
      'Print the sentence <code>$HOME is /Users/you</code> with one echo, the first part literally and the second from the variable.',
      `echo '$HOME is' "$HOME"`, r => gave(r, '$HOME is /Users/you') && ran(r, /\$HOME.*\$HOME/) ? true : 'You need $HOME twice: once protected, once not.',
      ['Single quotes stop the swap.', `<code>echo '$HOME is' "$HOME"</code>`]),
    q(`<p>You want <code>find</code> to receive the pattern <code>*.wav</code> itself. (<code>find . -name</code> searches
      from <code>.</code>, the folder you are in, for names that match.)</p>`, 'How do you write it?',
      ['find . -name *.wav', 'find . -name "*.wav"', 'find . -name $*.wav'], 1,
      'Quoted, the star reaches find. Bare, the shell swaps it first for whatever matches in the current folder.',
      { 0: 'It may seem to work when nothing matches here, and then fail in another folder.' }),
  ],
};

const pipes = {
  id: 'pipes', title: 'pipes', minutes: 12, bench: 'term', blurb: 'join small programs: grep, sort, uniq, > and >>',
  steps: [
    t(`<p><code>grep word file</code> prints only the lines that contain the word.</p>`, 'Show the takes from the park.',
      'grep park log.csv', r => gave(r, 'park,rain,30\npark,birds,45\npark,rain,18') ? true : 'Only the lines with park.',
      ['<code>grep park log.csv</code>'], { files: { '~/log.csv': LOG } }),
    t(`<p>A <b>pipe</b> is the upright bar <code>|</code> (shift and backslash on most keyboards). It sits between two
      commands. What the left one prints does not go to the screen: it becomes the input of the right one.
      <code>grep rain log.csv | wc -l</code> finds the rain lines, and wc counts them. Only the last program in the line
      prints to the screen.</p>`, 'Count the takes from the station.', 'grep station log.csv | wc -l',
      r => r.runs.some(x => /\|/.test(x.line) && x.out.trim() === '2') ? true : 'Pipe grep into wc -l: the answer is one number.',
      ['grep first, then <code>| wc -l</code>'], { files: { '~/log.csv': LOG } }),
    t(`<p><code>&gt;</code> sends the output into a file instead of the screen, replacing what was there.
      <code>&gt;&gt;</code> adds to the end.</p>`, 'Put the park lines into <code>park.csv</code>, then add the yard line to the end of it.',
      'grep park log.csv > park.csv\ngrep yard log.csv >> park.csv',
      r => (r.m.text('~/park.csv') || '') === 'park,rain,30\npark,birds,45\npark,rain,18\nyard,wind,5\n' ? true : 'park.csv should hold three park lines and then the yard line.',
      ['The second command uses two arrows.'], { files: { '~/log.csv': LOG } }),
    t(`<p>This line has four programs joined by pipes, so read it left to right, one program at a time:</p>
      <pre>cut -d, -f1 log.csv | sort | uniq -c | sort -rn</pre>
      <p><code>cut</code> keeps part of each line. <code>-d</code> names the character to cut at, and the character comes
      straight after it: in <code>-d,</code> the comma is that character, not punctuation. <code>-f1</code> keeps field 1,
      the part before the first comma. So <code>park,rain,30</code> becomes <code>park</code>.</p>
      <p><code>sort</code> puts the lines in alphabetical order, so the same places end up next to each other.</p>
      <p><code>uniq</code> squashes a run of identical lines that sit next to each other into one. It only compares
      neighbours, which is why sort comes first. <code>-c</code> (count) writes how many there were in front of each:
      <code>3 park</code>.</p>
      <p><code>sort</code> once more, with two flags written together. <code>-n</code> sorts by number, so 10 comes after
      9 instead of after 1. <code>-r</code> reverses the order, biggest first. <code>-rn</code> is the same as
      <code>-r -n</code>.</p>
      <p>Build it up: run the first part alone, look at what it prints, then add the next <code>| ...</code> and run it
      again.</p>`, 'Print how many takes each place has, the busiest first.',
      'cut -d, -f1 log.csv | sort | uniq -c | sort -rn', r => gave(r, '3 park\n2 station\n1 yard') ? true : 'I want: 3 park, 2 station, 1 yard, one a line.',
      ['Start: <code>cut -d, -f1 log.csv | sort</code>', 'Then <code>| uniq -c | sort -rn</code>'], { files: { '~/log.csv': LOG } }),
    q(`<p>A tempting line: <code>sort log.csv &gt; log.csv</code></p>`, 'What is in log.csv afterwards?',
      ['the lines, sorted', 'nothing', 'the lines, unchanged'], 1,
      'The shell empties the target file before sort starts reading. Write to a new name, then mv it over.',
      { 0: 'sort never gets to see the lines.' }),
  ],
};

const text = {
  id: 'columns', title: 'cut, sed and awk', minutes: 11, bench: 'term', blurb: 'work on columns and rewrite lines',
  steps: [
    t(`<p>The file has three columns: place, sound, seconds. <code>sort -t, -k3 -n</code> sorts by the third one as a number.
      <code>-t,</code> says the fields are split at commas (the comma after <code>-t</code> is the character, as with
      cut's <code>-d,</code>). <code>-k3</code> says to sort by field 3, the key. <code>-n</code> compares numbers.</p>`, 'Print the longest take only.', 'sort -t, -k3 -n log.csv | tail -n 1',
      r => gave(r, 'station,trains,61') ? true : 'One line: the take with the most seconds.', ['Sort, then take the tail.'], { files: { '~/log.csv': LOG } }),
    t(`<p><code>sed 's/old/new/' file</code> prints the file with the first <i>old</i> on each line replaced. The
      <code>s</code> stands for substitute, and the slashes separate what to find from what to put in. Add
      <code>g</code> (global) after the last slash to replace every one on the line. The single quotes keep the shell from
      touching any of it. The file itself is not changed.</p>`,
      'Print the log with <code>park</code> renamed to <code>marsh</code>, saved as <code>new.csv</code>.', `sed 's/park/marsh/' log.csv > new.csv`,
      r => (r.m.text('~/new.csv') || '') === LOG.replace(/park/g, 'marsh') && r.m.text('~/log.csv') === LOG ? true : 'new.csv needs marsh where log.csv says park, and log.csv stays as it was.',
      [`<code>sed 's/park/marsh/' log.csv &gt; new.csv</code>`], { files: { '~/log.csv': LOG } }),
    t(`<p><code>awk</code> is a tiny language for columns. It runs your rule on every line, with <code>$1</code>,
      <code>$2</code> for the fields. <code>-F,</code> splits at commas (again the comma is the character to split at).</p>
      <p><code>awk -F, '$3 &gt; 20 {print $2}'</code> means: where the third field is over 20, print the second.
      A rule is a test followed by an action in braces <code>{ }</code>. Here the braces belong to awk and simply hold
      what to do.</p>
      <p>The single quotes matter. They hand the whole rule to awk untouched, so <code>$3</code> is awk's field and not a
      shell variable, and <code>&gt;</code> means "greater than" and not "write to a file". Without quotes the shell would
      also treat braces its own way: <code>echo take{1,2}</code> becomes <code>echo take1 take2</code>, which is called
      brace expansion.</p>`,
      'Print the sounds (second field) of takes longer than 40 seconds.', `awk -F, '$3 > 40 {print $2}' log.csv`,
      r => gave(r, 'birds\ntrains') ? true : 'Expected birds and trains, nothing else.', ['Change the number in the example.'], { files: { '~/log.csv': LOG } }),
    t(`<p>awk can keep a total in a variable of its own. A rule with no test runs on every line, and
      <code>total += $3</code> means add field 3 to what total holds. An <code>END</code> rule runs once, after the last
      line.</p>`,
      'Add up all the seconds in the log and print the total.', `awk -F, '{total += $3} END {print total}' log.csv`,
      r => gave(r, '171') ? true : 'One number: all the third fields added.', [`<code>'{total += $3} END {print total}'</code>`], { files: { '~/log.csv': LOG } }),
  ],
};

const DEEP = {
  '~/field/park/dawn.wav': 'RIFF dawn\n', '~/field/park/old/test.tmp': 'x\n', '~/field/station/hum.wav': 'RIFF hum\n',
  '~/field/station/hum.tmp': 'x\n', '~/field/station/late night.wav': 'RIFF night\n', '~/field/notes.txt': 'n\n',
};

const finding = {
  id: 'finding', title: 'find and xargs', minutes: 10, bench: 'term', blurb: 'search a whole tree and act on what you find',
  steps: [
    t(`<p><code>find folder</code> walks through everything under a folder. Tests narrow it down:
      <code>-name '*.wav'</code>, <code>-type f</code> (files) or <code>-type d</code> (folders).</p>`,
      'List every <code>.wav</code> anywhere under <code>field</code>.', `find field -name '*.wav'`,
      r => r.runs.some(x => x.out.trim().split('\n').sort().join() === 'field/park/dawn.wav,field/station/hum.wav,field/station/late night.wav') ? true : 'All three wav paths, and only those.',
      [`<code>find field -name '*.wav'</code>`], { files: DEEP }),
    t(`<p><code>-delete</code> removes what matched. Run the same find without it first and read the list.</p>`,
      'Delete every <code>.tmp</code> file under <code>field</code>.', `find field -name '*.tmp'\nfind field -name '*.tmp' -delete`,
      r => r.m.has('~/field/station/hum.tmp') || r.m.has('~/field/park/old/test.tmp') ? 'There are still .tmp files.' : r.m.has('~/field/station/hum.wav') && r.m.has('~/field/notes.txt') ? true : 'Something else is gone too. Start over.',
      [`Add <code>-delete</code> at the very end.`], { files: DEEP }),
    t(`<p><code>xargs</code> reads what comes in through the pipe and adds it as arguments to another command:
      <code>... | xargs wc -l</code> runs <code>wc -l</code> with every name on the end. File names with spaces would be
      cut apart, so pair <code>find -print0</code> with <code>xargs -0</code>: names are then separated by an invisible
      zero character instead of a new line.</p>`,
      'Use find and xargs to count the lines of every <code>.wav</code> with <code>wc -l</code>.', `find field -name '*.wav' -print0 | xargs -0 wc -l`,
      r => r.runs.some(x => /xargs/.test(x.line) && !x.err && /late night\.wav/.test(x.out) && /3 total/.test(x.out)) ? true : 'wc should list all three, the spaced name included, with no complaint.',
      [`<code>find … -print0 | xargs -0 wc -l</code>`], { files: DEEP }),
    q(`<p>Someone writes <code>find . -name '*.tmp' | xargs rm</code> and one file is called <code>mix notes.tmp</code>.</p>`,
      'What happens to it?', ['it is removed normally', 'rm is asked for "./mix" and "notes.tmp" instead', 'xargs skips names with spaces'], 1,
      'xargs splits at spaces unless told otherwise. In a bad case one of the halves is a real file.',
      { 0: 'xargs has no way to know the space was part of a name.' }),
  ],
};

export const lessonsA = [what, moving, making, reading, words, pipes, text, finding];
