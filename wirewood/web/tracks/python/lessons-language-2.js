// python, chapter 1 (second half): text, lists and sharing, dictionaries and sets, comprehensions and generators.
import { P, ask, WITH } from './lib.js';

const text = {
  id: 'text', title: 'text', minutes: 22, bench: 'python',
  blurb: 'slices, f-strings, accents, and the bytes underneath',
  steps: [
    {
      say: `<p>A string is a row of characters, and square brackets take pieces out of it:</p>
        <pre>word = "harbour"
word[0]       # "h"      positions start at 0
word[-1]      # "r"      from the end
word[0:4]     # "harb"   from 0, stopping before 4
word[4:]      # "our"    from 4 to the end
word[:-1]     # "harbou" all but the last</pre>
        <p>That is a <b>slice</b>. The end isn't included, as with <code>range</code>. Slices never complain when they run past the end;
        a single position does.</p>`,
      task: 'Take the parts out of the file name: <code>date</code> is "2031-04-02", <code>kind</code> is "wav", and <code>place</code> is what stands between the date\'s underscore and the ending. The date is always 10 long and the ending always 4 (a dot and three letters).',
      code: P`
name = "2031-04-02_river_north.wav"

date = name
place = name
kind = name

print(date, place, kind)
`,
      ...ask([['date', '2031-04-02', 'The first ten characters.'], ['kind', 'wav', 'The last three characters.'], ['place', 'river_north', 'It starts after ten characters and an underscore, and stops four before the end.'],
        ['_with("place", name="2031-05-11_attic.wav")', 'attic', 'Count from the end, so a place of any length works.', 'place (for "2031-05-11_attic.wav")']], { setup: WITH }),
      hints: ['<code>name[:10]</code> is the date, <code>name[-3:]</code> the kind.', 'A slice can count from the start on one side and from the end on the other: <code>name[11:-4]</code>.'],
      solution: P`
name = "2031-04-02_river_north.wav"

date = name[:10]
place = name[11:-4]
kind = name[-3:]

print(date, place, kind)
`,
    },
    {
      say: `<p>An <b>f-string</b> has an <code>f</code> before the first quote, and puts values straight into the text. It is JavaScript's
        <code>\`\${name}\`</code>:</p>
        <pre>f"{name} lasts {seconds / 60} minutes"</pre>
        <p>After a colon you say how the value should look:</p>
        <table><tr><td><code>f"{3.14159:.2f}"</code></td><td><code>3.14</code></td><td>two decimals</td></tr>
        <tr><td><code>f"{7:02}"</code></td><td><code>07</code></td><td>at least 2 wide, filled with zeros</td></tr>
        <tr><td><code>f"{'rain':>8}"</code></td><td><code>&nbsp;&nbsp;&nbsp;&nbsp;rain</code></td><td>8 wide, pushed right (<code>&lt;</code> pushes left)</td></tr>
        <tr><td><code>f"{48000:,}"</code></td><td><code>48,000</code></td><td>commas between the thousands</td></tr></table>
        <p class="aside">Before Python 3.12, the quotes inside the curly brackets had to be a different kind from the ones outside. It is still a
        good habit.</p>`,
      task: 'Write <code>clock(seconds)</code>: 425 becomes "7:05", and 59 becomes "0:59".',
      code: P`
def clock(seconds):
    return f"{seconds}"

print(clock(425), clock(59), clock(3600))
`,
      ...ask([['clock(425)', '7:05', 'The seconds always take two places.'], ['clock(59)', '0:59'], ['clock(600)', '10:00'], ['clock(3600)', '60:00', 'Just minutes and seconds, no hours.']]),
      hints: ['Whole minutes are <code>seconds // 60</code>, the rest is <code>seconds % 60</code>.', 'The rest gets the format <code>:02</code>.'],
      solution: P`
def clock(seconds):
    return f"{seconds // 60}:{seconds % 60:02}"

print(clock(425), clock(59), clock(3600))
`,
    },
    {
      say: `<p>Text can do things to itself. A function that belongs to a value is called a <b>method</b>, and you call it with a dot:</p>
        <pre>"  Rain ".strip()              # "Rain"      spaces off both ends
"Rain".lower()                 # "rain"
"a b c".split(" ")             # ["a", "b", "c"]
"-".join(["a", "b", "c"])      # "a-b-c"
"rain".replace("r", "t")       # "tain"
"rain.wav".endswith(".wav")    # True</pre>
        <p>Text can never be changed once it exists; Python calls that <b>immutable</b>. So these methods don't alter the string: they hand you a new
        one. The program below throws all of them away.</p>`,
      task: 'Repair <code>slug</code>: "  Late Train 2 " should become "late-train-2".',
      code: P`
def slug(title):
    title.strip()
    title.lower()
    title.replace(" ", "-")
    return title

print("[" + slug("  Late Train 2 ") + "]")
`,
      ...ask([['slug("  Late Train 2 ")', 'late-train-2', 'Catch what each method gives back.'], ['slug("Rain")', 'rain'], ['slug("a b c")', 'a-b-c']]),
      hints: ['<code>title = title.strip()</code> moves the label to the new text.', 'They can also be chained: <code>title.strip().lower()</code> and so on.'],
      solution: P`
def slug(title):
    return title.strip().lower().replace(" ", "-")

print("[" + slug("  Late Train 2 ") + "]")
`,
    },
    {
      say: `<p>Characters are for people. A disk or a cable carries <b>bytes</b>, numbers from 0 to 255. An <b>encoding</b> is the agreement about
        which bytes stand for which character. Nearly everything today uses <b>UTF-8</b>: an unaccented letter takes one byte, <code>é</code> takes two, a
        Chinese character three, an emoji four.</p>
        <pre>len("café")                       # 4 characters
"café".encode("utf-8")            # b'caf\\xc3\\xa9'
len("café".encode("utf-8"))       # 5 bytes</pre>
        <p>The <code>b</code> in front marks bytes. <code>\\xc3</code> is one byte, written in base sixteen because it isn't a plain letter. The
        way back is <code>.decode("utf-8")</code>.</p>
        <p>An old sampler gives each name 8 bytes on its card, and doesn't care how many characters that is.</p>`,
      fig: { kind: 'cells', title: 'café, as bytes', cells: ['63', '61', '66', 'c3', 'a9'], marks: { 3: 'here', 4: 'here' }, frames: [{ cells: ['63', '61', '66', 'c3', 'a9'], marks: { 3: 'here', 4: 'here' }, say: 'c, a, f take one byte each; é takes two' }] },
      task: 'Write <code>fits(name, limit)</code>: True when the name takes at most <code>limit</code> bytes in UTF-8.',
      code: P`
def fits(name, limit):
    return len(name) <= limit

print(fits("raindrop", 8))
print(fits("cafébar!", 8))
`,
      ...ask([['fits("raindrop", 8)', true], ['fits("cafébar!", 8)', false, 'It has 8 characters, but one of them takes two bytes.'], ['fits("雨の音", 9)', true, 'Three bytes each.'], ['fits("雨の音", 8)', false], ['fits("", 0)', true]]),
      hints: ['Make the bytes first, then count them.', '<code>len(name.encode("utf-8"))</code>'],
      solution: P`
def fits(name, limit):
    return len(name.encode("utf-8")) <= limit

print(fits("raindrop", 8))
print(fits("cafébar!", 8))
`,
    },
    {
      say: `<p>A search that fails on a name you can see. There are two ways to store <code>é</code>: as one character, or as a plain <code>e</code>
        followed by a separate accent that is drawn on top. They look the same and compare as different. File names and copied text can come
        in either form.</p>
        <p><code>unicodedata.normalize("NFC", text)</code> brings both to the short form. (Unicode is the big list that gives every character a number. NFC is the
        name of its "composed" form; NFD is the taken-apart one.)</p>
        <p>To ignore capitals, use <code>.casefold()</code>. It is <code>lower()</code> made for comparing: it also knows that the German <code>ß</code>
        matches <code>ss</code>.</p>`,
      task: 'Write <code>same(a, b)</code> so that both forms and any capitals count as the same name.',
      code: P`
import unicodedata

def same(a, b):
    return a == b

short = "caf\u00e9"        # one character for é
apart = "cafe\u0301"       # e, then an accent
print(short, apart, len(short), len(apart))
print(same(short, apart))
`,
      ...ask([[P`same("caf\u00e9", "cafe\u0301")`, true, 'Normalise both sides before comparing.', 'same(short, apart)'], [P`same("CAF\u00c9", "cafe\u0301")`, true, 'Capitals shouldn\'t matter either.', 'same("CAFÉ", apart)'], ['same("straße", "STRASSE")', true, 'That one needs <code>casefold</code> instead of <code>lower</code>.'], [P`same("cafe", "caf\u00e9")`, false, 'With and without an accent are different names.', 'same("cafe", "café")']]),
      hints: ['Write a small helper that does both things to one text, and compare its two answers.', '<code>unicodedata.normalize("NFC", text).casefold()</code>'],
      solution: P`
import unicodedata

def plain(text):
    return unicodedata.normalize("NFC", text).casefold()

def same(a, b):
    return plain(a) == plain(b)

short = "caf\u00e9"        # one character for é
apart = "cafe\u0301"       # e, then an accent
print(short, apart, len(short), len(apart))
print(same(short, apart))
`,
    },
    {
      say: `<p>Not all bytes are text. A WAV file begins with a header, a row of numbers packed into bytes. One byte only reaches 255, so a sample rate of
        48000 needs more: a WAV header gives it four bytes, the smallest part first. That order is called <b>little-endian</b>.</p>
        <pre>int.from_bytes(b"\\x80\\xbb\\x00\\x00", "little")   # 48000</pre>
        <p>Bytes slice like text. In the usual kind of WAV file, the number of channels is in bytes 22 and 23, and the sample rate in bytes 24 up to and including
        27.</p>`,
      task: 'Read <code>channels</code> and <code>rate</code> out of the header.',
      code: P`
import struct
# a real header, made here so you needn't open a file
header = struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36,
    b"WAVE", b"fmt ", 16, 1, 2, 44100, 176400, 4, 16,
    b"data", 0)

print(header)
channels = header[22]
rate = header[24]
print(channels, "channels at", rate, "Hz")
`,
      ...ask([['channels', 2], ['rate', 44100, 'One position gives one byte. Take a slice of four, and read them together.']]),
      hints: ['A slice stops before its end, so bytes 24 to 27 are <code>header[24:28]</code>.', '<code>int.from_bytes(header[24:28], "little")</code>'],
      solution: P`
import struct
# a real header, made here so you needn't open a file
header = struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36,
    b"WAVE", b"fmt ", 16, 1, 2, 44100, 176400, 4, 16,
    b"data", 0)

print(header)
channels = int.from_bytes(header[22:24], "little")
rate = int.from_bytes(header[24:28], "little")
print(channels, "channels at", rate, "Hz")
`,
    },
  ],
  outro: 'Characters for people, bytes for machines, and an encoding in between.',
};

const share = [
  { marks: { a: 'here', L: 'here' }, edges: { 'a>L': 'here' }, say: 'monday = ["rain", "attic"] makes one list, with one label' },
  { marks: { b: 'here', L: 'here' }, edges: { 'b>L': 'here' }, say: 'tuesday = monday ties a second label to the same list' },
  { marks: { L: 'bad' }, edges: { 'a>L': 'bad', 'b>L': 'bad' }, say: 'tuesday.append("train") changes the list, and both labels show it' },
];

const lists = {
  id: 'lists', title: 'lists, tuples and sharing', minutes: 24, bench: 'python',
  blurb: 'what a list can do, and why two names can change together',
  steps: [
    {
      say: `<p>What a list can do:</p>
        <table><tr><td><code>songs.append(x)</code></td><td>put <code>x</code> at the end</td></tr>
        <tr><td><code>songs.insert(0, x)</code></td><td>put it at a position</td></tr>
        <tr><td><code>songs.pop()</code></td><td>take the last one off, and give it to you (<code>pop(0)</code>: the first)</td></tr>
        <tr><td><code>songs.remove(x)</code></td><td>take out the first one equal to <code>x</code></td></tr>
        <tr><td><code>songs[1] = x</code></td><td>replace one</td></tr>
        <tr><td><code>songs + more</code></td><td>a new list, both joined</td></tr></table>
        <p>Slices work as on text. A list can be changed in place; Python calls that <b>mutable</b>.</p>`,
      task: 'Change the set in place: move the last song to the front, and replace "attic" with "cellar".',
      code: P`
gig = ["rain", "attic", "harbour", "late train"]

# your changes here

print(gig)
`,
      ...ask([['gig', ['late train', 'rain', 'cellar', 'harbour']]]),
      hints: ['<code>pop()</code> gives you the last one, <code>insert(0, …)</code> puts it in front.', 'After the move, "attic" sits at position 2. Or do the replacing first.'],
      solution: P`
gig = ["rain", "attic", "harbour", "late train"]

gig[1] = "cellar"
gig.insert(0, gig.pop())

print(gig)
`,
    },
    {
      say: `<p>A <b>tuple</b> is written with round brackets, and can't be changed after it is made. Use it for things that belong together and always have the
        same shape: a point, a song with its length.</p>
        <pre>song = ("rain", 212)
title, length = song            # unpacking: one name each
first, *rest = [5, 6, 7]        # 5, and [6, 7]</pre>
        <p>You've used them already: <code>enumerate</code> and <code>zip</code> hand out tuples. A function that returns two things with a comma between
        them is returning a tuple.</p>`,
      task: 'Write <code>span(levels)</code>: it returns the lowest and the highest level, as a tuple. <code>min</code> and <code>max</code> are built in.',
      code: P`
def span(levels):
    return max(levels)

low, high = span([-18, -6, -23, -9])
print("from", low, "to", high)
`,
      ...ask([['span([-18, -6, -23, -9])', [-23, -6], 'The lowest first.'], ['span([4])', [4, 4]], ['type(span([1, 2])).__name__', 'tuple', 'Return them with a comma between, no square brackets.', 'the type of the answer'], ['[low, high]', [-23, -6], '', 'low, high']]),
      hints: ['<code>return a, b</code> makes a tuple of two.'],
      solution: P`
def span(levels):
    return min(levels), max(levels)

low, high = span([-18, -6, -23, -9])
print("from", low, "to", high)
`,
    },
    {
      say: `<p>Back to labels. <code>tuesday = monday</code> does <b>not</b> copy a list. It ties a second label to the same one. Step through the figure, then run
        the program: Monday's set has grown too.</p>
        <p>Numbers and text have the same sharing, but nobody can change them in place, so nobody notices. JavaScript does the same with its lists and
        objects.</p>
        <p>To get a second list, ask for one: <code>monday.copy()</code>, or <code>list(monday)</code>, or <code>monday[:]</code>.</p>`,
      fig: { kind: 'graph', title: 'two labels, one list', directed: true, nodes: [{ id: 'a', label: 'monday', x: 0, y: 0 }, { id: 'b', label: 'tuesday', x: 0, y: 1 }, { id: 'L', label: 'the list', x: 1, y: 0.5 }], edges: [['a', 'L'], ['b', 'L']], frames: share },
      task: 'Repair it, so Monday keeps its two songs.',
      code: P`
monday = ["rain", "attic"]
tuesday = monday
tuesday.append("late train")

print("monday: ", monday)
print("tuesday:", tuesday)
print("the same list?", monday is tuesday)
`,
      ...ask([['monday', ['rain', 'attic'], 'It is still the same list as Tuesday\'s.'], ['tuesday', ['rain', 'attic', 'late train']]]),
      hints: ['Only the second line needs to change.'],
      solution: P`
monday = ["rain", "attic"]
tuesday = monday.copy()
tuesday.append("late train")

print("monday: ", monday)
print("tuesday:", tuesday)
print("the same list?", monday is tuesday)
`,
    },
    {
      say: `<p><code>[0] * 4</code> gives <code>[0, 0, 0, 0]</code>, handy for an empty row of steps. So <code>[[0] * 4] * 3</code> should give three rows. Run it,
        and look where the single 1 went.</p>
        <p>The <code>*</code> repeated the <b>label</b>, not the row: there is one row, seen three times.</p>`,
      task: 'Write <code>grid(rows, steps)</code> so that every row is a list of its own.',
      code: P`
import show

def grid(rows, steps):
    return [[0] * steps] * rows

pattern = grid(3, 4)
pattern[0][2] = 1
show.matrix(pattern, title="one step switched on?")
print(pattern)
`,
      ...ask([['pattern', [[0, 0, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 'Only one step should be on.'], ['grid(2, 3)', [[0, 0, 0], [0, 0, 0]]], ['grid(0, 5)', []]]),
      hints: ['Start with an empty list, and in a loop append a fresh <code>[0] * steps</code> each round.'],
      solution: P`
import show

def grid(rows, steps):
    pattern = []
    for _ in range(rows):
        pattern.append([0] * steps)
    return pattern

pattern = grid(3, 4)
pattern[0][2] = 1
show.matrix(pattern, title="one step switched on?")
print(pattern)
`,
    },
    {
      say: `<p>A function gets the label too, not a copy. If it changes the list, it changes <i>yours</i>. Here a function that only had to report the middle level
        has shuffled the recording.</p>
        <p>The <b>median</b> is the middle one after sorting. <code>levels.sort()</code> sorts in place. <code>sorted(levels)</code> leaves the list alone and gives you a new
        one.</p>
        <p class="aside">Two questions that differ: <code>a == b</code> asks whether they look the same, <code>a is b</code> whether they are one and the same thing.
        Use <code>is</code> for <code>None</code>, and <code>==</code> for nearly everything else.</p>`,
      task: 'Repair <code>median</code> so that the list you give it stays as it was.',
      code: P`
def median(levels):
    levels.sort()
    return levels[len(levels) // 2]

take = [5, 1, 9, 3, 7]
print("median:", median(take))
print("the take:", take)
`,
      ...ask([['median([5, 1, 9, 3, 7])', 5], ['median([2, 8, 4])', 4], ['take', [5, 1, 9, 3, 7], 'The recording has been put in another order.']]),
      hints: ['Give the sorted version a name of its own.'],
      solution: P`
def median(levels):
    in_order = sorted(levels)
    return in_order[len(in_order) // 2]

take = [5, 1, 9, 3, 7]
print("median:", median(take))
print("the take:", take)
`,
    },
    {
      say: `<p>Python has a rule of manners here. A method that changes a thing in place returns <code>None</code>, so you can't mistake it for one that made a new
        thing. <code>sort</code>, <code>append</code>, <code>reverse</code> and <code>remove</code> all do.</p>
        <p>And a copy is only one level deep. <code>rows.copy()</code> makes a new outer list whose rows are still shared.
        <code>copy.deepcopy(rows)</code> (after <code>import copy</code>) copies all the way down. Making a fresh grid is often clearer.</p>`,
      quiz: { q: 'What is in <code>notes</code> after <code>notes = [64, 60, 67].sort()</code>?', options: ['<code>[60, 64, 67]</code>', '<code>[64, 60, 67]</code>', '<code>None</code>', 'nothing: the line stops with an error'], answer: 2,
        why: 'The list was sorted, <code>sort</code> returned <code>None</code>, and <code>notes</code> was tied to that. The sorted list has no label left. Write <code>notes = sorted([64, 60, 67])</code>.',
        wrong: { 0: 'That is what <code>sorted([64, 60, 67])</code> would give.', 1: 'The list itself was put in order. But look at what the <code>=</code> receives.', 3: 'No error here, which is the trouble. It comes later, when something tries to use <code>notes</code>.' } },
    },
  ],
  outro: 'Names are labels. If you want two lists, ask for two.',
};

const dicts = {
  id: 'dicts', title: 'dictionaries and sets', minutes: 22, bench: 'python',
  blurb: 'looking things up by name, counting, grouping',
  steps: [
    {
      say: `<p>A list finds things by position. A <b>dictionary</b> finds them by a <b>key</b>, like a JavaScript object, except that the keys need quotes and can be numbers
        too:</p>
        <pre>drums = {"kick": 36, "snare": 38}
drums["snare"]            # 38
drums["hat"] = 42         # a new pair
"clap" in drums           # False
drums.get("clap")         # None
drums.get("clap", 0)      # 0, your own fallback</pre>
        <p><code>drums["clap"]</code> with square brackets stops with a <code>KeyError</code>. Use that when the key should be there, and <code>get</code> when it's fine if it isn't.</p>`,
      task: 'Turn the pattern into MIDI notes in <code>notes</code>. Names the dictionary doesn\'t know become 37.',
      code: P`
drums = {"kick": 36, "snare": 38, "hat": 42}
pattern = ["kick", "hat", "snare", "bongo", "hat"]
notes = []

for name in pattern:
    notes.append(name)

print(notes)
`,
      ...ask([['notes', [36, 42, 38, 37, 42], 'Look every name up in <code>drums</code>.'], ['list(drums)', ['kick', 'snare', 'hat'], 'Leave the dictionary as it was: no "bongo" in it.']]),
      hints: ['<code>drums.get(name, …)</code> with the fallback as the second argument.'],
      solution: P`
drums = {"kick": 36, "snare": 38, "hat": 42}
pattern = ["kick", "hat", "snare", "bongo", "hat"]
notes = []

for name in pattern:
    notes.append(drums.get(name, 37))

print(notes)
`,
    },
    {
      say: `<p>Counting is a dictionary's favourite job. For each thing: what was the count so far (0 if it's new), plus one.</p>
        <pre>counts[bird] = counts.get(bird, 0) + 1</pre>
        <p>Walking over a dictionary gives its keys. <code>counts.items()</code> gives pairs, key and value together. The pairs stay in the order they were first
        put in.</p>`,
      task: 'Write <code>tally(things)</code>: a dictionary with how often each thing occurs.',
      code: P`
import show

def tally(things):
    counts = {}
    return counts

heard = ["gull", "tern", "gull", "crow", "gull", "tern"]
counts = tally(heard)
for bird, n in counts.items():
    print(bird, n)
show.bars(list(counts.values()), names=list(counts))
`,
      ...ask([['tally(["gull", "tern", "gull", "crow", "gull", "tern"])', { gull: 3, tern: 2, crow: 1 }, '', 'tally(heard)'], ['tally([])', {}], ['tally("aab")', { a: 2, b: 1 }, 'Text can be walked over too, one character at a time.']]),
      hints: ['Loop over <code>things</code> before the return.', 'The line in the text is the whole block, with your own names.'],
      solution: P`
import show

def tally(things):
    counts = {}
    for thing in things:
        counts[thing] = counts.get(thing, 0) + 1
    return counts

heard = ["gull", "tern", "gull", "crow", "gull", "tern"]
counts = tally(heard)
for bird, n in counts.items():
    print(bird, n)
show.bars(list(counts.values()), names=list(counts))
`,
    },
    {
      say: `<p>Dictionaries with the same keys make good <b>records</b>, and a list of them is a small table. A frequent wish is to <b>group</b> them: every city with
        its gigs.</p>
        <p>For a city you haven't seen yet, there must be an empty list first. <code>groups.setdefault(city, [])</code> does both steps: it gives you the list that is there, or puts in the
        empty one and gives you that.</p>`,
      task: 'Write <code>by_city(gigs)</code>: a dictionary from each city to the list of its venues, in the order they come.',
      code: P`
import show

gigs = [
    {"city": "Ghent", "venue": "the boiler room"},
    {"city": "Porto", "venue": "cinema two"},
    {"city": "Ghent", "venue": "a garden"},
]

def by_city(gigs):
    groups = {}
    for gig in gigs:
        groups[gig["city"]] = [gig["venue"]]
    return groups

show.table(gigs)
print(by_city(gigs))
`,
      ...ask([['by_city(gigs)', { Ghent: ['the boiler room', 'a garden'], Porto: ['cinema two'] }, 'The second gig in a city replaces the first one: append instead.'], ['by_city([])', {}]]),
      hints: ['Get the list for this city, then append the venue to it.', '<code>groups.setdefault(gig["city"], []).append(gig["venue"])</code>'],
      solution: P`
import show

gigs = [
    {"city": "Ghent", "venue": "the boiler room"},
    {"city": "Porto", "venue": "cinema two"},
    {"city": "Ghent", "venue": "a garden"},
]

def by_city(gigs):
    groups = {}
    for gig in gigs:
        groups.setdefault(gig["city"], []).append(gig["venue"])
    return groups

show.table(gigs)
print(by_city(gigs))
`,
    },
    {
      say: `<p>A <b>set</b> is a dictionary with only keys: each thing is in it once, and it has no order you can rely on.</p>
        <pre>needed = {"cable", "mixer", "tape"}
packed = {"cable", "lamp"}
needed - packed      # needed, but not packed
needed &amp; packed      # in both
needed | packed      # in either</pre>
        <p><code>set(things)</code> makes one from a list. An empty set is <code>set()</code>, because <code>{}</code> was already the empty dictionary.</p>`,
      task: 'Write <code>missing(needed, packed)</code>. Both are lists, possibly with things in them twice. Return a <b>sorted list</b> of what still has to be packed.',
      code: P`
def missing(needed, packed):
    return needed

needed = ["mixer", "cable", "tape", "cable"]
packed = ["cable", "lamp"]
print(missing(needed, packed))
`,
      ...ask([['missing(["mixer", "cable", "tape", "cable"], ["cable", "lamp"])', ['mixer', 'tape'], '', 'missing(needed, packed)'], ['missing(["b", "a", "b"], [])', ['a', 'b'], 'Each thing once.'], ['missing(["a"], ["a"])', []], ['type(missing(["a"], [])).__name__', 'list', '', 'the type of the answer']]),
      hints: ['Make sets of both and subtract.', '<code>sorted</code> takes a set and gives a list.'],
      solution: P`
def missing(needed, packed):
    return sorted(set(needed) - set(packed))

needed = ["mixer", "cable", "tape", "cable"]
packed = ["cable", "lamp"]
print(missing(needed, packed))
`,
    },
    {
      say: `<p>How does a dictionary find a key so fast? It turns the key into a number, its <b>hash</b>, and the number says where to look. It doesn't walk through the others, so a
        million keys are about as quick as ten.</p>
        <p>That only works if a key never changes afterwards. So text, numbers and tuples can be keys. A list can't, and Python says <code>unhashable type: 'list'</code>.</p>`,
      task: 'The program remembers which chords have been played. Run it, read the message, and repair it so <code>count</code> is 2: two different chords.',
      code: P`
played = [[60, 64, 67], [57, 60, 64], [60, 64, 67]]

seen = set()
for chord in played:
    seen.add(chord)

count = len(seen)
print("different chords:", count)
`,
      ...ask([['count', 2], ['_with("count", played=[[1], [1], [2], [3]])', 3, '', 'count (for [[1], [1], [2], [3]])']], { setup: WITH }),
      hints: ['<code>tuple(chord)</code> makes an unchangeable copy.'],
      solution: P`
played = [[60, 64, 67], [57, 60, 64], [60, 64, 67]]

seen = set()
for chord in played:
    seen.add(tuple(chord))

count = len(seen)
print("different chords:", count)
`,
    },
    {
      say: `<p>Four containers, and most programs are a matter of picking the right one:</p>
        <table><tr><td>list</td><td>an order, and things may repeat</td></tr>
        <tr><td>tuple</td><td>a few things that belong together, never changed</td></tr>
        <tr><td>dict</td><td>find a value by its key</td></tr>
        <tr><td>set</td><td>is it in there? each thing once</td></tr></table>`,
      quiz: { q: 'A program checks 50,000 incoming file names against 200,000 names it has seen before. The names are in a list, and it uses <code>if name in seen:</code>. It takes minutes. What do you change?', options: ['Sort the list first, so <code>in</code> finds names sooner', 'Keep the seen names in a set', 'Keep them in a dictionary, with each name also as its value', 'Loop over the list yourself and <code>break</code> at the first match'], answer: 1,
        why: '<code>in</code> on a list looks at the names one by one, up to 200,000 for each question. A set goes to the right place at once. Nothing else in the program has to change.',
        wrong: { 0: '<code>in</code> doesn\'t know that the list is sorted: it still starts at the front.', 2: 'It would be as fast as a set. But the values say nothing, and the next reader will wonder what they are for.', 3: '<code>in</code> does exactly that already, and faster than a loop of your own.' } },
    },
  ],
  outro: 'Pick the container that answers your question in one step.',
};

const lazy = {
  id: 'lazy', title: 'comprehensions and generators', minutes: 24, bench: 'python',
  blurb: 'a loop in one line, and values made only when asked for',
  steps: [
    {
      say: `<p>"Make a new list out of an old one" comes up so often that it has its own form. This loop:</p>
        <pre>louder = []
for x in levels:
    if x > 0:
        louder.append(x * 2)</pre>
        <p>is the same as this <b>list comprehension</b>:</p>
        <pre>louder = [x * 2 for x in levels if x > 0]</pre>
        <p>Read it from the middle: <i>for</i> each x in levels, <i>if</i> x is above 0, put <code>x * 2</code> in the list. The <code>if</code> part can be left out. (In JavaScript it would be
        <code>filter</code> and <code>map</code>.)</p>`,
      task: 'Make <code>names</code>: the .wav files, without their last four characters.',
      code: P`
files = ["rain.wav", "notes.txt", "attic.wav", "cover.png"]

names = [f for f in files]

print(names)
`,
      ...ask([['names', ['rain', 'attic']], ['_with("names", files=["a.txt", "b.wav"])', ['b'], '', 'names (for ["a.txt", "b.wav"])']], { setup: WITH }),
      hints: ['The condition: <code>if f.endswith(".wav")</code>.', 'The first part is what goes in: <code>f[:-4]</code>.'],
      solution: P`
files = ["rain.wav", "notes.txt", "attic.wav", "cover.png"]

names = [f[:-4] for f in files if f.endswith(".wav")]

print(names)
`,
    },
    {
      say: `<p>With curly brackets and a colon you make a dictionary, without the colon a set:</p>
        <pre>{name: len(name) for name in names}
{name[0] for name in names}</pre>
        <p>One line is the limit of what reads well. With two loops and two conditions in it, write the loop out.</p>`,
      task: 'Write <code>flip(d)</code>: a new dictionary where the values have become the keys, and the keys the values.',
      code: P`
def flip(d):
    return d

drums = {"kick": 36, "snare": 38, "hat": 42}
print(flip(drums))
print("38 is the", flip(drums).get(38))
`,
      ...ask([['flip({"a": "x", "b": "y"})', { x: 'a', y: 'b' }], ['flip({})', {}], ['flip(drums).get(38)', 'snare'], ['list(drums)', ['kick', 'snare', 'hat'], 'Leave the old one as it was.']]),
      hints: ['Walk over <code>d.items()</code>, which gives pairs.', '<code>{value: key for key, value in d.items()}</code>'],
      solution: P`
def flip(d):
    return {value: key for key, value in d.items()}

drums = {"kick": 36, "snare": 38, "hat": 42}
print(flip(drums))
print("38 is the", flip(drums).get(38))
`,
    },
    {
      say: `<p>A function with <code>yield</code> in it is a <b>generator</b>. It hands out one value, and then <i>waits</i> at that line. When the next value is wanted, it goes on from there.</p>
        <pre>def countdown(n):
    while n > 0:
        yield n
        n -= 1

for x in countdown(3):
    print(x)          # 3, 2, 1</pre>
        <p>So a generator can be endless without trouble: it only works when asked. <code>next(g)</code> asks for one value by hand.</p>`,
      task: 'Write <code>beats(bpm)</code>: an endless generator with the time in seconds of every beat. At 120 it gives 0.0, 0.5, 1.0 and so on.',
      code: P`
def beats(bpm):
    yield 0.0

metronome = beats(120)
for _ in range(4):
    print(next(metronome, "it stopped"))
`,
      ...ask([['_first(beats(120), 5)', [0, 0.5, 1, 1.5, 2], '', 'the first 5 of beats(120)'], ['_first(beats(60), 3)', [0, 1, 2], '', 'the first 3 of beats(60)'], ['len(_first(beats(100), 1000))', 1000, 'It should never run out.', 'how many you get when asking for 1000']], { setup: 'import itertools\ndef _first(g, n): return list(itertools.islice(g, n))' }),
      hints: ['Put the <code>yield</code> in a <code>while True:</code> loop.', 'Count the beats: the time of beat <code>n</code> is <code>n * 60 / bpm</code>. (Adding 60 / bpm again and again would add up tiny errors as well.)'],
      solution: P`
def beats(bpm):
    n = 0
    while True:
        yield n * 60 / bpm
        n += 1

metronome = beats(120)
for _ in range(4):
    print(next(metronome, "it stopped"))
`,
    },
    {
      say: `<p>What does <code>for</code> really do? It calls <code>iter(things)</code> to get an <b>iterator</b>, something that knows where it is, and then <code>next(…)</code> until a
        <code>StopIteration</code> says it is done. A list makes a fresh iterator every time you loop. A generator <b>is</b> the iterator, so it can be walked over once. After that it is empty,
        without a word.</p>
        <p>That is the bug here. The peak is found, and then there is nothing left to average.</p>`,
      task: 'Repair <code>report</code> so it works for a generator as well as for a list.',
      code: P`
def readings():
    for level in [-18, -6, -24, -12]:
        yield level

def report(levels):
    peak = max(levels)
    total = 0
    count = 0
    for level in levels:
        total += level
        count += 1
    return peak, total / count

print(report(readings()))
`,
      ...ask([['report(readings())', [-6, -15]], ['report([-10, -20])', [-10, -15], 'It still has to work for a list.'], ['report(iter([4]))', [4, 4]]]),
      hints: ['Keep the values: as the first line, make a list of them.', '<code>levels = list(levels)</code>'],
      solution: P`
def readings():
    for level in [-18, -6, -24, -12]:
        yield level

def report(levels):
    levels = list(levels)
    return max(levels), sum(levels) / len(levels)

print(report(readings()))
`,
    },
    {
      say: `<p>Generators can be chained into a pipeline. Each stage asks the one before it for a value, only when it needs one. With round brackets, a comprehension becomes a generator:</p>
        <pre>numbers = (float(line) for line in lines)</pre>
        <p>Nothing has been converted yet at that point. The source below counts how often it was read. A sensor sends a line for each reading, and you want the first one above a limit. No need to
        read the rest.</p>`,
      task: 'Write <code>first_above(source, limit)</code>: the first reading above the limit as a float, or <code>None</code>. It shouldn\'t read any further than it has to, and empty lines should be skipped.',
      code: P`
asked = 0

def sensor():
    global asked
    for line in ["1.5", "", "2.5", "9.0", "3.0", "8.0"]:
        asked += 1
        yield line

def first_above(source, limit):
    numbers = [float(line) for line in source if line]
    for n in numbers:
        if n > limit:
            return n

print(first_above(sensor(), 5), "after", asked, "lines")
`,
      ...ask([['first_above(iter(["1", "", "7", "8"]), 5)', 7], ['first_above(iter(["1", ""]), 5)', null, 'Nothing is above 5, so the answer is None.'], ['_asked()', 4, 'The first high reading is on line 4. A list reads everything before it goes on.', 'how many lines were read']], { setup: 'def _asked():\n    n = []\n    def s():\n        for x in ["1.5", "", "2.5", "9.0", "3.0", "8.0"]:\n            n.append(x); yield x\n    first_above(s(), 5)\n    return len(n)' }),
      hints: ['Two characters are enough: which brackets make a list, and which a generator?'],
      solution: P`
asked = 0

def sensor():
    global asked
    for line in ["1.5", "", "2.5", "9.0", "3.0", "8.0"]:
        asked += 1
        yield line

def first_above(source, limit):
    numbers = (float(line) for line in source if line)
    for n in numbers:
        if n > limit:
            return n

print(first_above(sensor(), 5), "after", asked, "lines")
`,
    },
    {
      say: `<p>Python calls this <b>lazy</b>: work that isn't asked for isn't done, and the values are never all in memory together. <code>range</code>, <code>zip</code>, <code>enumerate</code> and an open file are lazy in the same way.</p>
        <pre>sum(x * x for x in range(10_000_000))</pre>
        <p>adds up ten million squares while holding one at a time. (The underscores in the number are only for your eyes.)</p>`,
      quiz: { q: 'In which case is a list the better choice?', options: ['Adding up the sizes of all files on a large disk', 'Finding the first line with "error" in a log of 40 GB', 'Measuring the average of a take, and then dividing every sample by it', 'Passing each reading of a sensor on to a file, for as long as it runs'], answer: 2,
        why: 'You need the values twice: once for the average and once for the dividing. A generator would be used up after the first round.',
        wrong: { 0: 'You use each size once and forget it. There\'s no need to hold them all.', 1: 'With a list you\'d read 40 GB into memory before looking at the first line.', 3: 'A list would never be finished, and it would grow until the memory was full.' } },
    },
  ],
  outro: 'A list is a shelf, a generator is a tap. That is the end of the language itself; next come programs.',
};

export default [text, lists, dicts, lazy];
