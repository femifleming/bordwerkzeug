// python, chapter 2 (first half): files, errors, modules, classes.
import { P, ask, WITH, TRY } from './lib.js';

const FILE = WITH + `
def _file(_name, _text, _want):
    open(_name, "w", encoding="utf-8").write(_text)
    return _with(_want)
`;
const quiet = 'You can look at the file in the tabs above the figure.';

const files = {
  id: 'files', title: 'files', minutes: 28, bench: 'python',
  chapter: 'programs', chapterNote: 'files, mistakes, modules, classes, tests: what turns a script into something you can rely on',
  blurb: 'reading, writing, folders, encodings, JSON and CSV',
  steps: [
    {
      say: `<p>A program starts being useful when it can read your files.</p>
        <pre>with open("set.txt", encoding="utf-8") as f:
    for line in f:
        print(line)</pre>
        <p><code>open</code> gives you the file, and <code>as f</code> names it. <code>with</code> closes it again when the block ends, also when something goes wrong halfway. Always say which
        encoding: without it Python asks the computer, and on Windows that has long been something other than UTF-8.</p>
        <p>Walking over a file gives its lines, and each line still has its line ending on it, written <code>"\\n"</code>. <code>line.split()</code> cuts at any white space, and drops that ending too.</p>`,
      task: `Each line of <code>set.txt</code> is a name and a number of seconds. Add up the seconds in <code>total</code>. ${quiet}`,
      code: P`
total = 0

with open("set.txt", encoding="utf-8") as f:
    for line in f:
        print(line)

print("total:", total)
`,
      ...ask([['total', 647, 'The second word of each line, as a number.'], ['_file("set.txt", "a 1\\nb 20\\n", "total")', 21, 'Add up what is in the file.', 'total (for a file with 1 and 20)']], { setup: FILE, files: { 'set.txt': 'rain 212\nattic 340\ntrain 95\n' } }),
      hints: ['<code>name, seconds = line.split()</code>', 'What you read from a file is text: <code>int(seconds)</code>.'],
      solution: P`
total = 0

with open("set.txt", encoding="utf-8") as f:
    for line in f:
        name, seconds = line.split()
        total += int(seconds)

print("total:", total)
`,
    },
    {
      say: `<p>For paths, use <code>pathlib</code>. A <code>Path</code> knows about folders and names, and <code>/</code> joins two parts, on every system:</p>
        <pre>from pathlib import Path
p = Path("takes") / "monday" / "rain.wav"
p.name        # "rain.wav"
p.stem        # "rain"
p.suffix      # ".wav"
p.parent      # takes/monday
p.exists()    # True or False</pre>
        <p><code>folder.glob("*.txt")</code> finds what matches inside one folder; <code>rglob("*")</code> goes into all the folders below as well. Both are lazy, and the order isn't promised, so sort.</p>
        <p>To write: <code>p.write_text("hello", encoding="utf-8")</code>. That replaces everything that was in the file, as does <code>open(p, "w")</code>. Mode <code>"a"</code> adds to the end.</p>`,
      task: 'Write <code>recordings(folder)</code>: the sorted stems of all wav files in the folder and everything below it. Some recorders write <code>.WAV</code> in capitals.',
      code: P`
from pathlib import Path

def recordings(folder):
    found = []
    for p in Path(folder).glob("*.wav"):
        found.append(p.name)
    return found

print(recordings("takes"))
`,
      ...ask([['recordings("takes")', ['attic', 'harbour', 'rain'], 'Three recordings: one in capitals, two in folders below.'], ['recordings("takes/monday")', ['rain']], ['recordings("empty")', []]],
        { files: { 'takes/monday/rain.wav': 'x', 'takes/monday/notes.txt': 'windy\n', 'takes/attic.WAV': 'x', 'takes/tuesday/harbour.wav': 'x', 'empty/readme.txt': 'nothing here\n' } }),
      hints: ['Walk over <code>rglob("*")</code> and check the suffix yourself.', '<code>p.suffix.lower() == ".wav"</code> doesn\'t mind capitals.'],
      solution: P`
from pathlib import Path

def recordings(folder):
    found = []
    for p in Path(folder).rglob("*"):
        if p.suffix.lower() == ".wav":
            found.append(p.stem)
    return sorted(found)

print(recordings("takes"))
`,
    },
    {
      say: `<p>A file doesn't say which encoding it is in. You have to know, or guess from the damage. Before UTF-8, much of Western Europe used <b>latin-1</b>, where every character is one byte and <code>é</code> is
        <code>e9</code>.</p>
        <p>Decoding never changes the bytes, only how they are read. So the damage has a pattern, and you can learn to recognise it.</p>`,
      quiz: { q: 'A poster file shows <code>cafÃ©</code> where <code>café</code> was meant. What happened?', options: ['UTF-8 bytes were read as if they were latin-1', 'latin-1 bytes were read as if they were UTF-8', 'The font has no é', 'The file lost a byte while it was copied'], answer: 0,
        why: 'In UTF-8 é is two bytes, c3 and a9. Read one at a time as latin-1 they are Ã and ©. One strange letter became two: that is the sign.',
        wrong: { 1: 'That goes the other way: a lone <code>e9</code> isn\'t valid UTF-8, so Python stops with a <code>UnicodeDecodeError</code> (and other programs show �).', 2: 'Then you\'d see an empty box or another font\'s é, not two other letters.', 3: 'There is a character too many here, not one too few.' } },
    },
    {
      say: `<p>Here is the other case. An old address list is in latin-1, and reading it as UTF-8 stops the program. Run it and look at the message: it names the byte, <code>0xe9</code>, and its position.</p>
        <p>Someone's quick fix is <code>errors="ignore"</code>. The message goes away, and so does every é, for good.</p>`,
      task: 'Write <code>convert(old, new)</code>: read the file <code>old</code> as latin-1, and write the same text to <code>new</code> as UTF-8.',
      code: P`
from pathlib import Path

Path("old.txt").write_bytes(b"caf\xe9 Zo\xeb\n")

def convert(old, new):
    text = Path(old).read_text(encoding="utf-8")
    Path(new).write_text(text, encoding="utf-8")

convert("old.txt", "new.txt")
print(Path("new.txt").read_text(encoding="utf-8"))
`,
      ...ask([['Path("new.txt").read_bytes().decode("utf-8").split()', ['café', 'Zoë'], 'The new file should be proper UTF-8, with both accents.', 'what is in new.txt'], ['_other()', 'Málaga', '', 'another file, converted'], ['Path("old.txt").read_bytes().hex()', '636166e9205a6feb0a', 'Leave the old file as it was.', 'the bytes of old.txt']],
        { setup: 'def _other():\n    Path("o2.txt").write_bytes("Málaga".encode("latin-1"))\n    convert("o2.txt", "n2.txt")\n    return Path("n2.txt").read_text(encoding="utf-8")' }),
      hints: ['Only the reading is wrong. Its encoding is called <code>"latin-1"</code>.'],
      solution: P`
from pathlib import Path

Path("old.txt").write_bytes(b"caf\xe9 Zo\xeb\n")

def convert(old, new):
    text = Path(old).read_text(encoding="latin-1")
    Path(new).write_text(text, encoding="utf-8")

convert("old.txt", "new.txt")
print(Path("new.txt").read_text(encoding="utf-8"))
`,
    },
    {
      say: `<p>To keep a dictionary or a list for next time, write it as <b>JSON</b>, the notation that came from JavaScript and that everything reads.</p>
        <pre>import json
text = json.dumps(data)      # s for string: data to text
data = json.loads(text)      # text to data</pre>
        <p><code>indent=2</code> spreads it over lines so that people can read it. <code>ensure_ascii=False</code> keeps é as é, where the default writes <code>\\u00e9</code>.</p>
        <p>JSON knows fewer types than Python. A tuple comes back as a list, and the keys of a dictionary always come back as <b>text</b>. That is what breaks this program.</p>`,
      task: 'The presets are stored under their numbers. Repair <code>load</code> so that what comes back equals what went in.',
      code: P`
import json
from pathlib import Path

def save(path, presets):
    text = json.dumps(presets, indent=2, ensure_ascii=False)
    Path(path).write_text(text, encoding="utf-8")

def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

presets = {1: "rain", 2: "café, late", 10: "tin roof"}
save("presets.json", presets)
again = load("presets.json")

print(Path("presets.json").read_text(encoding="utf-8"))
print("the same?", again == presets)
print(again.get(2))
`,
      ...ask([['again == presets', true, 'Look at the keys in the file.', 'again == presets'], ['_round({7: "x"}) == {7: "x"}', true, '', 'the same for other presets'], ['_round({}) == {}', true, '', 'the same for no presets']], { setup: 'def _round(d):\n    save("p2.json", d)\n    return load("p2.json")' }),
      hints: ['After loading, build a new dictionary with <code>int</code> keys.', '<code>{int(k): v for k, v in data.items()}</code>'],
      solution: P`
import json
from pathlib import Path

def save(path, presets):
    text = json.dumps(presets, indent=2, ensure_ascii=False)
    Path(path).write_text(text, encoding="utf-8")

def load(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    return {int(k): v for k, v in data.items()}

presets = {1: "rain", 2: "café, late", 10: "tin roof"}
save("presets.json", presets)
again = load("presets.json")

print(Path("presets.json").read_text(encoding="utf-8"))
print("the same?", again == presets)
print(again.get(2))
`,
    },
    {
      say: `<p>Spreadsheets hand you <b>CSV</b>, "comma-separated values". It looks as if <code>line.split(",")</code> would do. Then somebody types a comma in a cell, and the file puts quotes around it. The
        <code>csv</code> module knows those rules.</p>
        <pre>import csv
with open("gigs.csv", newline="", encoding="utf-8") as f:
    for row in csv.DictReader(f):
        print(row["city"])</pre>
        <p>The first line gives the keys, and each row becomes a dictionary. <code>newline=""</code> leaves the line endings to the csv module, which its manual asks for. Every value is text.</p>`,
      task: 'Repair <code>fees</code>: the sum of the <code>fee</code> column.',
      code: P`
def fees(path):
    total = 0
    with open(path, encoding="utf-8") as f:
        next(f)                    # skip the first line
        for line in f:
            city, venue, fee = line.split(",")
            total += int(fee)
    return total

print(fees("gigs.csv"))
`,
      ...ask([['fees("gigs.csv")', 650], ['fees("other.csv")', 30, 'In that file the columns are in another order. Ask for the column by its name.']],
        { files: { 'gigs.csv': 'city,venue,fee\nGhent,the boiler room,200\nPorto,"cinema two, upstairs",300\nBergen,a garden,150\n', 'other.csv': 'fee,city,venue\n10,Ghent,"a, b"\n20,Porto,c\n' } }),
      hints: ['Replace the splitting by <code>csv.DictReader(f)</code>. It reads the first line itself, so <code>next(f)</code> has to go.', '<code>int(row["fee"])</code>'],
      solution: P`
import csv

def fees(path):
    total = 0
    with open(path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            total += int(row["fee"])
    return total

print(fees("gigs.csv"))
`,
    },
    {
      say: `<p>One thing about saving. <code>write_text</code> first empties the file and then fills it. If the power goes, or the disk is full, or your program stops between those two moments, the old version is gone and the
        new one isn't there.</p>`,
      quiz: { q: 'A program saves a year of notes in one JSON file, every minute. What is the safest way to save?', options: ['Open the file with mode <code>"a"</code>, so nothing is ever erased', 'Write to a new file next to it, then <code>os.replace(new, old)</code>', 'Delete the old file first, so there is room on the disk', 'Read the file back after saving, and save again if it is wrong'], answer: 1,
        why: 'Until the new file is complete, the old one stays untouched. <code>os.replace</code> then swaps the name in one step: anyone who opens the file sees all of the old or all of the new.',
        wrong: { 0: 'Two JSON documents after each other in one file aren\'t valid JSON.', 2: 'Now there\'s a moment with no file at all, which is worse.', 3: 'If the program was stopped halfway, there is nobody left to read it back.' } },
    },
  ],
  outro: 'Say your encoding, use the module that knows the format, and never empty a file you can\'t replace.',
};

const DEVICE = `log = []

def on():
    log.append("on")

def off():
    log.append("off")

def play(name):
    if name == "broken":
        raise OSError("cannot read " + name)
    log.append(name)
`;

const errors = {
  id: 'errors', title: 'when things go wrong', minutes: 28, bench: 'python',
  blurb: 'reading a traceback, raising, and catching no more than you mean to',
  steps: [
    {
      say: `<p>When Python stops it prints a <b>traceback</b>: the trail of calls that led there. So far you've seen only the last line. Here is all of it. Run the program.</p>
        <p>Read it from the bottom. The last line says <i>what</i> went wrong: the kind of error, then a message. Above it is where that happened. Above that, who called that function, and so on up to your program's first
        call.</p>
        <p>The place where it stopped is often innocent. <code>to_seconds</code> did its job with what it was given. Walk up the trail and ask at each step: was this value all right already?</p>`,
      task: 'Find the cause and repair it there.',
      code: P`
def to_seconds(text):
    minutes, seconds = text.split(":")
    return int(minutes) * 60 + int(seconds)

def total(songs):
    return sum(to_seconds(length) for name, length in songs)

side_a = [("rain", "3:32"), ("attic", "5:4o")]
side_b = [("harbour", "6:41"), ("late train", "1:35")]

length = total(side_b) + total(side_a)
print("seconds:", length)
`,
      ...ask([['length', 1048, 'The message shows the piece of text that couldn\'t become a number. Look at it closely: is that a zero?']], { trace: true }),
      hints: ['The last line quotes <code>\'4o\'</code>. Where in the program is that written?', 'A letter o was typed instead of a zero.'],
      solution: P`
def to_seconds(text):
    minutes, seconds = text.split(":")
    return int(minutes) * 60 + int(seconds)

def total(songs):
    return sum(to_seconds(length) for name, length in songs)

side_a = [("rain", "3:32"), ("attic", "5:40")]
side_b = [("harbour", "6:41"), ("late train", "1:35")]

length = total(side_b) + total(side_a)
print("seconds:", length)
`,
    },
    {
      say: `<p>An error is not an accident to be ashamed of. It is how a function says "I can't do this". You can say it too:</p>
        <pre>raise ValueError(f"seconds must be below 60: {text!r}")</pre>
        <p><code>raise</code> stops the function at once, and everything that called it, until something catches it. <code>ValueError</code> means the type was right but the value makes no sense; <code>TypeError</code> means the
        wrong kind of thing. <code>!r</code> in an f-string shows a value the way you'd type it, with its quotes, so a stray space becomes visible.</p>
        <p>The alternative, returning -1 or "error", waits quietly until somebody adds it to a total.</p>`,
      task: '<code>to_seconds("3:75")</code> gives 255 now. Make it raise a <code>ValueError</code> when the seconds are 60 or more, with the bad text in the message.',
      code: P`
def to_seconds(text):
    minutes, seconds = text.split(":")
    return int(minutes) * 60 + int(seconds)

print(to_seconds("3:20"))
print(to_seconds("3:59"))
`,
      ...ask([['to_seconds("3:59")', 239], ['_try(to_seconds, "3:75")', v => v[0] === 'no error' ? `<code>to_seconds("3:75")</code> still gives ${v[1]}.` : v[0] !== 'ValueError' ? `<code>to_seconds("3:75")</code> raises a ${v[0]}; a ValueError was asked.` : v[1].includes('3:75') ? true : 'The error is there. Put the bad text in its message, so whoever reads it knows what to look for.'],
        ['_try(to_seconds, "0:60")[0]', 'ValueError', 'Exactly 60 is too many as well.', 'to_seconds("0:60")']], { setup: TRY }),
      hints: ['Put an <code>if</code> between the two lines.', 'If <code>int(seconds) >= 60</code>, raise. <code>text</code> is the thing to show.'],
      solution: P`
def to_seconds(text):
    minutes, seconds = text.split(":")
    if int(seconds) >= 60:
        raise ValueError(f"seconds must be below 60: {text!r}")
    return int(minutes) * 60 + int(seconds)

print(to_seconds("3:20"))
print(to_seconds("3:59"))
`,
    },
    {
      say: `<p>To catch an error, put the risky line in a <code>try</code>:</p>
        <pre>try:
    n = int(text)
except ValueError:
    n = 0</pre>
        <p>Two rules keep this honest. Name the error you expect, so that all others still get out. And put as little as possible under <code>try</code>, one line if you can, so you know what you're catching.</p>
        <p>Python people do this without hesitation: try it, and deal with it if it fails. Checking beforehand whether a text is a number is harder than letting <code>int</code> find out.</p>`,
      task: 'Write <code>to_int(text, fallback=None)</code>: the number, or the fallback when the text isn\'t one. Calling it with something that isn\'t text at all, like <code>None</code>, is a mistake in the program and must still raise its own <code>TypeError</code>.',
      code: P`
def to_int(text, fallback=None):
    return int(text)

print(to_int("42"))
`,
      ...ask([['to_int("42")', 42], ['to_int("forty")', null, 'Catch the ValueError and return the fallback.'], ['to_int("", 7)', 7], ['to_int(" 5 ")', 5], ['_try(to_int, None)[0]', 'TypeError', 'Catch only <code>ValueError</code>. The other error is telling you about a bug.', 'to_int(None)']], { setup: TRY }),
      hints: ['<code>try:</code>, <code>return int(text)</code>, <code>except ValueError:</code>, and return the fallback there.'],
      solution: P`
def to_int(text, fallback=None):
    try:
        return int(text)
    except ValueError:
        return fallback

print(to_int("42"))
print(to_int("forty", 0))
`,
    },
    {
      say: `<p>What happens when you don't follow those rules. This program was meant to skip lines it can't read. It skips all of them. An <code>except</code> without a name catches everything, also your own typing mistakes, and even
        ctrl-C.</p>`,
      task: 'Repair it. Only lines with a bad number may be skipped, and any other error must come out.',
      code: P`
def read_all(rows):
    lengths = []
    for row in rows:
        try:
            name, seconds = row.split(",")
            lengths.append(int(second))
        except:
            print("skipping", row)
    return lengths

print(read_all(["rain,212", "attic,?", "train,95"]))
`,
      ...ask([['read_all(["rain,212", "attic,?", "train,95"])', [212, 95], 'Catch only <code>ValueError</code>, run it, and read what comes out then.'], ['_try(read_all, [None])[0]', v => v === 'AttributeError' ? true : `<code>read_all([None])</code> gives ${v}. A row that isn\'t text is a bug, and it should come out as an AttributeError. Catch only ValueError.`]], { setup: TRY }),
      hints: ['Give the <code>except</code> a name, and the real mistake shows itself.', 'A <code>NameError</code>: the line above it says <code>seconds</code>.'],
      solution: P`
def read_all(rows):
    lengths = []
    for row in rows:
        try:
            name, seconds = row.split(",")
            lengths.append(int(seconds))
        except ValueError:
            print("skipping", row)
    return lengths

print(read_all(["rain,212", "attic,?", "train,95"]))
`,
    },
    {
      say: `<p>Some things have to happen whether it worked or not: close the file, switch the amplifier off. That goes under <code>finally</code>:</p>
        <pre>try:
    risky()
finally:
    clean_up()       # always, then the error travels on</pre>
        <p><code>finally</code> doesn't catch anything. It runs on the way out, whichever way that is. (A <code>with</code> block does the same for you; soon you'll build one.)</p>
        <p><code>device.py</code> plays a sound device that only keeps a list of what was done to it. One of the files is broken.</p>`,
      task: 'Repair <code>play_all</code> so the device is always switched off, once. The error itself should still reach the caller.',
      code: P`
import device

def play_all(names):
    device.on()
    for name in names:
        device.play(name)
    device.off()

try:
    play_all(["rain", "broken", "train"])
except OSError as e:
    print("stopped:", e)
print(device.log)
`,
      ...ask([['_run(["rain", "broken", "train"])', ['OSError', ['on', 'rain', 'off']], 'With a broken file it should be: on, rain, off, and the OSError comes out.', 'play_all with a broken file'], ['_run(["rain", "train"])', ['no error', ['on', 'rain', 'train', 'off']], '', 'play_all when all goes well']],
        { files: { 'device.py': DEVICE }, setup: TRY + 'def _run(n):\n    device.log.clear()\n    k = _try(play_all, n)[0]\n    return [k, list(device.log)]' }),
      hints: ['The loop goes under <code>try:</code>, and <code>device.off()</code> under <code>finally:</code>.', 'Switch it on before the <code>try</code>: if that fails, there is nothing to switch off.'],
      solution: P`
import device

def play_all(names):
    device.on()
    try:
        for name in names:
            device.play(name)
    finally:
        device.off()

try:
    play_all(["rain", "broken", "train"])
except OSError as e:
    print("stopped:", e)
print(device.log)
`,
    },
    {
      say: `<p>Errors form a family. <code>FileNotFoundError</code> is a kind of <code>OSError</code>, and nearly all are a kind of <code>Exception</code>. You can add your own, in one line:</p>
        <pre>class SettingsError(Exception):
    """the settings can't be used"""</pre>
        <p>Now a caller can catch <i>your</i> problem without knowing you use JSON inside. Say what caused it with <code>from</code>, and the traceback shows both:</p>
        <pre>except json.JSONDecodeError as e:
    raise SettingsError(f"{path}: {e}") from e</pre>`,
      task: 'Write <code>load(path)</code>. No file yet: return <code>{}</code>. A file with broken JSON: raise a <code>SettingsError</code> that has the path in its message, from the original error.',
      code: P`
import json

class SettingsError(Exception):
    """the settings can't be used"""

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

print(load("good.json"))
`,
      ...ask([['load("good.json")', { volume: 70 }], ['load("nowhere.json")', {}, 'A missing file is normal the first time.'], ['_cause("broken.json")', v => v[0] !== 'SettingsError' ? `<code>load("broken.json")</code> gives ${v[0]}; it should raise a SettingsError.` : !v[1].includes('broken.json') ? 'Put the path in the message of the SettingsError.' : v[2] !== 'JSONDecodeError' ? 'The SettingsError doesn\'t say what caused it: <code>raise … from e</code>.' : true]],
        { files: { 'good.json': '{ "volume": 70 }\n', 'broken.json': '{ "volume": 70,\n' }, setup: 'def _cause(p):\n    try: load(p)\n    except Exception as e: return [type(e).__name__, str(e), type(e.__cause__).__name__]\n    return ["no error", "", ""]' }),
      hints: ['One <code>try</code> can have two <code>except</code> parts: <code>FileNotFoundError</code> and <code>json.JSONDecodeError as e</code>.'],
      solution: P`
import json

class SettingsError(Exception):
    """the settings can't be used"""

def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}
    except json.JSONDecodeError as e:
        raise SettingsError(f"{path}: {e}") from e

print(load("good.json"))
print(load("nowhere.json"))
`,
    },
    {
      say: `<p>So which errors do you catch? The ones where you know something better to do. The others travel up, to a place that does know, or to the person at the screen.</p>`,
      quiz: { q: 'At startup, a colleague\'s program treats a broken settings file like a missing one: it goes on with the defaults. On quitting it saves the settings. What is the worst that can happen?', options: ['It starts a little slower', 'A single typo in the file, and all of the person\'s settings are overwritten with defaults', 'The program stops with a traceback at startup', 'Nothing: defaults are always safe'], answer: 1,
        why: 'The file was broken but nearly everything in it was still there to be saved. Missing means "nothing to lose". Broken means "stop, and tell the person".',
        wrong: { 0: 'You won\'t notice the time. Think about what is written when the program quits.', 2: 'That would have been better: it is unfriendly, and the file is still there.', 3: 'The defaults are harmless. Saving them over the file isn\'t.' } },
    },
  ],
  outro: 'Raise early, catch narrowly, and let what you didn\'t expect be seen.',
};

const modules = {
  id: 'modules', title: 'modules and packages', minutes: 24, bench: 'python',
  blurb: 'import, your own files, other people\'s code, and keeping it apart',
  steps: [
    {
      say: `<p>Every <code>.py</code> file is a <b>module</b> that others can use. <code>import notes</code> finds <code>notes.py</code>, runs it once from top to bottom, and gives you its names behind a dot:</p>
        <pre>import notes
notes.hz(69)

from notes import hz      # or just the one name
hz(69)

import notes as n         # or under another name</pre>
        <p>The first form shows the reader where <code>hz</code> comes from. Avoid <code>from notes import *</code>: it pours in all the names, and you no longer know whose is whose.</p>`,
      task: 'Use <code>notes.py</code> (see its tab) to make <code>chord</code>: the frequencies of midi notes 57, 60 and 64, rounded to whole numbers.',
      code: P`
import notes

chord = [57, 60, 64]

print(chord)
`,
      ...ask([['chord', [220, 262, 330], 'Use <code>notes.hz</code> on each, and <code>round</code>.']], { files: { 'notes.py': 'A4 = 440\n\ndef hz(note):\n    """the frequency of a midi note"""\n    return A4 * 2 ** ((note - 69) / 12)\n' } }),
      hints: ['A list comprehension: <code>[… for n in [57, 60, 64]]</code>.', '<code>round(notes.hz(n))</code>'],
      solution: P`
import notes

chord = [round(notes.hz(n)) for n in [57, 60, 64]]

print(chord)
`,
    },
    {
      say: `<p>Importing runs the file. So a file that prints things, or starts playing, also does so when somebody only wanted to borrow a function from it.</p>
        <p>Python gives each module a name in <code>__name__</code> (two underscores on both sides mark names with a special meaning to Python). If you import <code>clock.py</code>, it is <code>"clock"</code>. If you <i>run</i> it, it is <code>"__main__"</code>. Hence the line you'll
        find at the end of so many programs:</p>
        <pre>if __name__ == "__main__":
    main()</pre>`,
      task: 'You\'re editing <code>clock.py</code>. Change it so that running it still prints the time, and importing it prints nothing.',
      code: P`
def clock(seconds):
    return f"{seconds // 60}:{seconds % 60:02}"

print("425 seconds is", clock(425))
`,
      ...ask([['_import()', v => v[0].trim() ? `Importing <code>clock</code> still prints <code>${v[0].trim().slice(0, 60)}</code>.` : v[1] !== '7:05' ? 'After importing, <code>clock.clock(425)</code> should give "7:05". Leave the function outside the <code>if</code>.' : true]],
        { main: 'clock.py', setup: 'def _import():\n    import io, contextlib\n    g = {"__name__": "clock"}\n    o = io.StringIO()\n    with contextlib.redirect_stdout(o): exec(open("clock.py", encoding="utf-8").read(), g)\n    return [o.getvalue(), g["clock"](425) if "clock" in g else None]' }, r => /7:05/.test(r.stdout) ? true : 'Importing is quiet now. But running it should still print the 7:05.'),
      hints: ['Put the <code>print</code> under the <code>if</code> from the text, or in a function <code>main</code> that you call there.'],
      solution: P`
def clock(seconds):
    return f"{seconds // 60}:{seconds % 60:02}"

def main():
    print("425 seconds is", clock(425))

if __name__ == "__main__":
    main()
`,
    },
    {
      say: `<p>Where does Python look? In the folder of the program you run first, then in its own library, then among the packages you installed. The list is <code>sys.path</code>. The first match wins.</p>
        <p>Whatever it found is kept in <code>sys.modules</code>, so a second <code>import</code> of the same name costs nothing and runs nothing.</p>`,
      quiz: { q: 'You write a little test and save it as <code>random.py</code>. Next to it, a program that worked yesterday says <code>module \'random\' has no attribute \'randint\'</code>. Why?', options: ['Python\'s random module was damaged', '<code>import random</code> now finds your file, because the program\'s own folder comes first', '<code>randint</code> was removed in a newer Python', 'The module has to be installed with pip first'], answer: 1,
        why: 'Your file stands in front of the library\'s. Rename it. The same happens with <code>json.py</code>, <code>email.py</code>, <code>test.py</code> and friends.',
        wrong: { 0: 'It\'s untouched. Python never got as far as looking at it.', 2: 'It is still there. <code>print(random.__file__)</code> would have shown you which file you got.', 3: 'random comes with Python. And then the message would be <code>ModuleNotFoundError</code>.' } },
    },
    {
      say: `<p>When there are more files, put them in a folder: a <b>package</b>. The name goes through with dots:</p>
        <pre>tape/
    __init__.py       runs when the package is imported (often empty)
    times.py
    text.py</pre>
        <pre>from tape.times import clock</pre>
        <p>Inside the package, files can find each other with a leading dot, "from this same folder": <code>from .times import clock</code>. That only works when the file is loaded as part of the package. Running it directly gives
        <code>attempted relative import with no known parent package</code>; <code>python3 -m tape.times</code>, from the folder above, does it right (<code>-m</code> runs a module by its name).</p>`,
      task: 'Use the two functions from <code>tape</code> to write <code>label(title, seconds)</code>: <code>label("Late Train", 95)</code> gives "late-train 1:35".',
      code: P`
import tape

def label(title, seconds):
    return title

print(label("Late Train", 95))
`,
      ...ask([['label("Late Train", 95)', 'late-train 1:35', 'Import <code>slug</code> and <code>clock</code> from the files they are in.'], ['label("Rain", 600)', 'rain 10:00']],
        { files: { 'tape/__init__.py': '"""small helpers for tape labels"""\n', 'tape/times.py': 'def clock(seconds):\n    return f"{seconds // 60}:{seconds % 60:02}"\n', 'tape/text.py': 'def slug(title):\n    return title.strip().lower().replace(" ", "-")\n' } }),
      hints: ['<code>import tape</code> alone doesn\'t load the files inside it.', '<code>from tape.text import slug</code>, and the same for <code>clock</code> from <code>tape.times</code>.'],
      solution: P`
from tape.text import slug
from tape.times import clock

def label(title, seconds):
    return f"{slug(title)} {clock(seconds)}"

print(label("Late Train", 95))
`,
    },
    {
      say: `<p>Other people's packages come from <b>PyPI</b>, the Python Package Index, with <b>pip</b>. Two projects may need different versions of the same package, so each project gets its own set, in a <b>virtual environment</b>: a folder with its own
        Python and its own packages.</p>
        <pre>python3 -m venv .venv              make one, once
source .venv/bin/activate          use it in this terminal
python -m pip install soundfile    goes in there only
deactivate                         back to normal</pre>
        <p>On Windows the second line is <code>.venv\\Scripts\\activate</code>. Don't put <code>.venv</code> in git: it can be made again at any time. (<code>uv</code> is a newer tool that does all of this faster. The ideas are the same.)</p>`,
      quiz: { q: 'You ran <code>pip install soundfile</code>, and it said it worked. Your program still says <code>ModuleNotFoundError: No module named \'soundfile\'</code>. What is the most likely cause?', options: ['The package has a bug', '<code>pip</code> belongs to another Python than the one running your program', 'You have to restart the computer', 'The import has to come before the install'], answer: 1,
        why: 'A computer often has several Pythons, each with its own packages. <code>python -m pip install …</code> uses the pip of exactly that <code>python</code>, so the two can\'t drift apart.',
        wrong: { 0: 'Then you\'d get an error from inside the package. Python can\'t find it at all.', 2: 'An installed package is there at once.', 3: 'The order is right: first install it, then import it.' } },
    },
    {
      say: `<p>Versions look like decimals and aren't. After 3.9 comes 3.10. A version is a row of whole numbers, and Python compares tuples in just that way: the first numbers, and if they are equal the next.</p>
        <pre>(3, 9) &lt; (3, 10)      # True
"3.9" &lt; "3.10"        # False: as text, "9" comes after "1"</pre>
        <p>By habit the numbers mean: major.minor.patch. A new patch repairs, a new minor adds, a new major may break what you have.</p>`,
      task: 'Repair <code>newest(versions)</code>. It gets a list of texts and returns the newest one, as text.',
      code: P`
def newest(versions):
    return max(versions)

print(newest(["3.2", "3.10", "3.9"]))
`,
      ...ask([['newest(["3.2", "3.10", "3.9"])', '3.10'], ['newest(["1.0.9", "1.0.12", "1.0"])', '1.0.12'], ['newest(["9.9", "10.0"])', '10.0']]),
      hints: ['<code>max</code> takes a <code>key</code>, just as <code>sorted</code> does.', 'The key: split at the dots, make each piece an <code>int</code>, and put them in a tuple.'],
      solution: P`
def numbers(version):
    return tuple(int(part) for part in version.split("."))

def newest(versions):
    return max(versions, key=numbers)

print(newest(["3.2", "3.10", "3.9"]))
`,
    },
    {
      say: `<p>A project describes itself in <code>pyproject.toml</code>:</p>
        <pre>[project]
name = "gigs"
version = "0.1.0"
requires-python = ">=3.9"
dependencies = ["soundfile >= 0.12"]</pre>
        <p>Those are <b>wishes</b>: any soundfile from 0.12 on. A <b>lock file</b> records the <b>outcome</b>: the exact version of every package, also of the packages your packages need, with a hash (a fingerprint) of each file. Tools like uv and Poetry write their own; in 2025 a shared
        format was agreed, <code>pylock.toml</code>.</p>`,
      quiz: { q: 'You make two things: a small library that others install into their projects, and a program that runs on a computer in an exhibition for a year. Which gets exact, locked versions?', options: ['Both: exact is always safer', 'The program is installed from a lock file; the library only states ranges', 'The library, because strangers use it', 'Neither: the newest versions have the fewest bugs'], answer: 1,
        why: 'The exhibition must get the same thing on every install. A library shares a room with others: if it demands exactly 1.2.3 and its neighbour demands 1.2.4, they can\'t be installed together.',
        wrong: { 0: 'For a library, exact versions become a quarrel: two of them that pin different versions exclude each other.', 2: 'The other way round. The library has to get along with whatever else is there.', 3: 'Then the exhibition may break on the day some package brings out a new version.' } },
    },
  ],
  outro: 'One folder per project, one environment per project, and names that don\'t stand in Python\'s way.',
};

const classes = {
  id: 'classes', title: 'classes', minutes: 28, bench: 'python',
  blurb: 'your own kinds of things, and how to make them behave',
  steps: [
    {
      say: `<p>A <b>class</b> is a new type, made by you: data, and the functions that belong to it.</p>
        <pre>class Take:
    def __init__(self, name, seconds):
        self.name = name
        self.seconds = seconds

    def clock(self):
        return f"{self.seconds // 60}:{self.seconds % 60:02}"

rain = Take("rain", 212)     # an object of the class
rain.clock()                 # "3:32"</pre>
        <p>Calling the class makes a new <b>object</b> and runs <code>__init__</code> on it. <code>self</code> is that object: Python passes it in as the first argument, and you store things on it. When you write <code>rain.clock()</code>, <code>self</code> is <code>rain</code>. (JavaScript's
        <code>this</code>, but written out.)</p>`,
      task: 'Add a method <code>trim(seconds)</code>, which takes that many seconds off the take. It never goes below 0.',
      code: P`
class Take:
    def __init__(self, name, seconds):
        self.name = name
        self.seconds = seconds

    def clock(self):
        return f"{self.seconds // 60}:{self.seconds % 60:02}"

rain = Take("rain", 212)
print(rain.name, rain.clock())
`,
      ...ask([['_trim(212, 12)', 200, '', 'a take of 212 seconds, after trim(12)'], ['_trim(5, 10)', 0, 'It shouldn\'t become negative.', 'a take of 5 seconds, after trim(10)'], ['_trim(5, 5)', 0, '', 'a take of 5 seconds, after trim(5)']], { setup: 'def _trim(a, b):\n    t = Take("x", a)\n    t.trim(b)\n    return t.seconds' }),
      hints: ['The first parameter is <code>self</code>: <code>def trim(self, seconds):</code>.', '<code>self.seconds = max(0, self.seconds - seconds)</code>. The two are different: one belongs to the object, the other is what was passed in.'],
      solution: P`
class Take:
    def __init__(self, name, seconds):
        self.name = name
        self.seconds = seconds

    def clock(self):
        return f"{self.seconds // 60}:{self.seconds % 60:02}"

    def trim(self, seconds):
        self.seconds = max(0, self.seconds - seconds)

rain = Take("rain", 212)
rain.trim(12)
print(rain.name, rain.clock())
`,
    },
    {
      say: `<p>Print an object of your own and you get something like <code>&lt;__main__.Take object at 0x104…&gt;</code>. And two takes with the same contents aren't equal, because Python only asks whether they are the same object. You teach it better with methods that have names it looks for:</p>
        <table><tr><td><code>__repr__(self)</code></td><td>the text that stands for the object, ideally what you'd type to make it</td></tr>
        <tr><td><code>__eq__(self, other)</code></td><td>what <code>==</code> should answer</td></tr></table>
        <p>They are called <b>dunder methods</b>, for "double underscore". You don't call them; <code>print</code> and <code>==</code> do.</p>
        <p>If <code>other</code> isn't a <code>Take</code> at all, return the special value <code>NotImplemented</code>: "not my business". Python then settles on False. <code>isinstance(other, Take)</code> asks for the type.</p>`,
      task: 'Give <code>Take</code> both. The repr of this take should read <code>Take(\'rain\', 212)</code>.',
      code: P`
class Take:
    def __init__(self, name, seconds):
        self.name = name
        self.seconds = seconds

print(Take("rain", 212))
print(Take("rain", 212) == Take("rain", 212))
`,
      ...ask([['repr(Take("rain", 212))', "Take('rain', 212)", 'The quotes around the name come from <code>!r</code>.'], ['Take("a", 1) == Take("a", 1)', true], ['Take("a", 1) == Take("a", 2)', false], ['Take("a", 1) == Take("b", 1)', false], ['Take("a", 1) == "a"', false, 'Comparing with something else should simply be False.']]),
      hints: ['<code>return f"Take({self.name!r}, {self.seconds!r})"</code>', 'In <code>__eq__</code>: first the isinstance question, then compare name and seconds. Two tuples make it short.'],
      solution: P`
class Take:
    def __init__(self, name, seconds):
        self.name = name
        self.seconds = seconds

    def __repr__(self):
        return f"Take({self.name!r}, {self.seconds!r})"

    def __eq__(self, other):
        if not isinstance(other, Take):
            return NotImplemented
        return (self.name, self.seconds) == (other.name, other.seconds)

print(Take("rain", 212))
print(Take("rain", 212) == Take("rain", 212))
`,
    },
    {
      say: `<p>You know this bug by another name. Two sets, and each song ends up in both.</p>
        <p>A name in the class body, outside any method, belongs to the <b>class</b>, and all objects look at that same one. For a fixed value, such as a sample rate, that is fine. For a list it means sharing.</p>`,
      task: 'Repair it, so each set has its own songs.',
      code: P`
class Setlist:
    songs = []

    def add(self, song):
        self.songs.append(song)

friday = Setlist()
saturday = Setlist()
friday.add("rain")
saturday.add("attic")

print("friday:  ", friday.songs)
print("saturday:", saturday.songs)
`,
      ...ask([['[friday.songs, saturday.songs]', [['rain'], ['attic']], 'Make the list when the object is made.', 'friday.songs, saturday.songs'], ['Setlist().songs', [], 'A new set starts empty.']]),
      hints: ['An <code>__init__(self)</code> with <code>self.songs = []</code> in it.'],
      solution: P`
class Setlist:
    def __init__(self):
        self.songs = []

    def add(self, song):
        self.songs.append(song)

friday = Setlist()
saturday = Setlist()
friday.add("rain")
saturday.add("attic")

print("friday:  ", friday.songs)
print("saturday:", saturday.songs)
`,
    },
    {
      say: `<p>More dunder methods, and your object works with the rest of the language:</p>
        <table><tr><td><code>__len__(self)</code></td><td><code>len(gig)</code>, and also <code>if gig:</code>, because length 0 counts as empty</td></tr>
        <tr><td><code>__getitem__(self, i)</code></td><td><code>gig[0]</code></td></tr>
        <tr><td><code>__iter__(self)</code></td><td><code>for song in gig</code></td></tr>
        <tr><td><code>__contains__(self, x)</code></td><td><code>x in gig</code> (without it, Python walks over the object to find out)</td></tr></table>
        <p>This is why <code>len</code>, <code>sorted</code> and <code>zip</code> work on so many things: they ask for behaviour, not for a type. It is called <b>duck typing</b>: if it walks like a duck, that's enough.</p>`,
      task: 'Make <code>len(gig)</code>, <code>gig[0]</code> and <code>for song in gig</code> work.',
      code: P`
class Setlist:
    def __init__(self, *songs):
        self.songs = list(songs)

gig = Setlist("rain", "attic", "harbour")
print(len(gig.songs), "songs, starting with", gig.songs[0])
`,
      ...ask([['len(gig)', 3], ['gig[0]', 'rain'], ['gig[-1]', 'harbour'], ['[s for s in gig]', ['rain', 'attic', 'harbour']], ['"attic" in gig', true], ['bool(Setlist())', false, 'With a <code>__len__</code>, an empty set counts as false by itself.']]),
      hints: ['Each one passes the question on to <code>self.songs</code>.', '<code>__iter__</code> has to return an iterator: <code>return iter(self.songs)</code>.'],
      solution: P`
class Setlist:
    def __init__(self, *songs):
        self.songs = list(songs)

    def __len__(self):
        return len(self.songs)

    def __getitem__(self, i):
        return self.songs[i]

    def __iter__(self):
        return iter(self.songs)

gig = Setlist("rain", "attic", "harbour")
print(len(gig), "songs, starting with", gig[0])
for song in gig:
    print("-", song)
`,
    },
    {
      say: `<p>Python has no locked doors. A name with one underscore in front, <code>self._level</code>, says "this is mine, please don't touch", and people keep to it.</p>
        <p>So you don't write <code>get_level()</code> and <code>set_level()</code> just in case. Start with a plain attribute. If it later needs a rule, make it a <b>property</b>, and the code that uses it doesn't change:</p>
        <pre>@property
def level(self):              # reading: fader.level
    return self._level

@level.setter
def level(self, value):       # writing: fader.level = 0.5
    self._level = value</pre>
        <p>The lines with <code>@</code> are decorators. You'll take them apart later; for now they mark the function below them.</p>`,
      task: 'A level must be between 0 and 1. Make <code>fader.level = 7</code> raise a <code>ValueError</code>, and <code>Fader(7)</code> too.',
      code: P`
class Fader:
    def __init__(self, level=0.5):
        self.level = level

fader = Fader()
fader.level = 0.8
print(fader.level)
`,
      ...ask([['_set(0.8)', ['no error', 0.8], '', 'fader.level = 0.8'], ['_set(0)', ['no error', 0], '0 is allowed.', 'fader.level = 0'], ['_set(1)', ['no error', 1], '1 is allowed.', 'fader.level = 1'], ['_set(7)[0]', 'ValueError', '', 'fader.level = 7'], ['_set(-0.1)[0]', 'ValueError', '', 'fader.level = -0.1'], ['_try(Fader, 7)[0]', 'ValueError', 'In <code>__init__</code>, assign to <code>self.level</code>, not to <code>self._level</code>: then it passes the same rule.', 'Fader(7)'], ['_after()', 0.5, 'After a refused value, the old one should still be there.', 'the level after a refused 7']],
        { setup: TRY + 'def _set(v):\n    f = Fader()\n    def go():\n        f.level = v\n        return f.level\n    return _try(go)\ndef _after():\n    f = Fader()\n    try: f.level = 7\n    except ValueError: pass\n    return f.level' }),
      hints: ['Copy both functions from the text into the class. <code>__init__</code> can stay as it is.', 'In the setter: <code>if not 0 <= value <= 1:</code> raise, before storing.'],
      solution: P`
class Fader:
    def __init__(self, level=0.5):
        self.level = level

    @property
    def level(self):
        return self._level

    @level.setter
    def level(self, value):
        if not 0 <= value <= 1:
            raise ValueError(f"level must be 0 to 1: {value!r}")
        self._level = value

fader = Fader()
fader.level = 0.8
print(fader.level)
`,
    },
    {
      say: `<p>A class can build on another: <code>class Square(Wave):</code>. A <code>Square</code> <b>is a</b> <code>Wave</code>. It has all the methods of <code>Wave</code>, and can replace some of them. That is <b>inheritance</b>.</p>
        <p>Here <code>Wave</code> knows how to draw a number of samples, and asks <code>self.at(phase)</code> for each. <code>phase</code> runs from 0 to 1 over one cycle. The subclass only has to say what shape it has.</p>
        <p>If a subclass needs an <code>__init__</code> of its own, it calls the old one first: <code>super().__init__(…)</code>.</p>`,
      task: 'Write <code>Square</code> (1 in the first half of the cycle, -1 in the second) and <code>Saw</code> (a straight line, starting at -1 and rising towards 1).',
      code: P`
import math
import show

class Wave:
    def __init__(self, gain=1):
        self.gain = gain

    def at(self, phase):
        return math.sin(2 * math.pi * phase)

    def cycle(self, n):
        return [self.gain * self.at(i / n) for i in range(n)]

class Square(Wave):
    pass

class Saw(Wave):
    pass

show.lines({"sine": Wave().cycle(64),
            "square": Square(0.8).cycle(64),
            "saw": Saw(0.6).cycle(64)})
`,
      ...ask([['Square().cycle(4)', [1, 1, -1, -1], 'Phase 0.5 belongs to the second half.'], ['Saw().cycle(4)', [-1, -0.5, 0, 0.5]], ['Square(0.5).cycle(2)', [0.5, -0.5], 'The gain is done in <code>cycle</code>. Only replace <code>at</code>.'], ['isinstance(Saw(), Wave)', true], ['round(Wave().at(0.25), 6)', 1, 'Leave the sine alone.']]),
      hints: ['In both classes, replace <code>pass</code> by a method <code>at(self, phase)</code>.', 'Square: <code>1 if phase &lt; 0.5 else -1</code>. Saw: <code>2 * phase - 1</code>.'],
      solution: P`
import math
import show

class Wave:
    def __init__(self, gain=1):
        self.gain = gain

    def at(self, phase):
        return math.sin(2 * math.pi * phase)

    def cycle(self, n):
        return [self.gain * self.at(i / n) for i in range(n)]

class Square(Wave):
    def at(self, phase):
        return 1 if phase < 0.5 else -1

class Saw(Wave):
    def at(self, phase):
        return 2 * phase - 1

show.lines({"sine": Wave().cycle(64),
            "square": Square(0.8).cycle(64),
            "saw": Saw(0.6).cycle(64)})
`,
    },
    {
      say: `<p>Inheritance ties two classes together closely: everything the parent can do, the child can do, wanted or not. The other way to build on something is <b>composition</b>: have one inside you, as <code>Setlist</code> has a list in <code>self.songs</code>.</p>
        <p>And often you need no class at all. A function and a dictionary go a long way. A class earns its place when there's data that several functions keep having to pass around.</p>`,
      quiz: { q: 'You want a playlist that never holds the same song twice. Someone writes <code>class Playlist(list):</code> and replaces <code>append</code> with one that checks first. What is the trouble?', options: ['You can\'t inherit from a built-in type', '<code>insert</code>, <code>extend</code>, <code>+=</code> and <code>p[0] = song</code> still let doubles in', 'It is slower than a normal list', 'None: this is what inheritance is for'], answer: 1,
        why: 'A list has many ways in, and the child got them all. A <code>Playlist</code> with a list inside has only the methods you gave it, so there is one door to guard.',
        wrong: { 0: 'You can. That is what makes it tempting.', 2: 'A little, maybe. But a slow playlist that works would do.', 3: 'Ask whether a playlist <i>is a</i> list: may everything that can be done to a list be done to it?' } },
    },
  ],
  outro: 'Start without a class, then one with plain attributes, and prefer having a thing over being one.',
};

export default [files, errors, modules, classes];
