// python, chapter 1 (first half): values, decisions, loops, functions.
import { P, ask, lines, repr, esc, WITH } from './lib.js';

const values = {
  id: 'values', title: 'values and names', minutes: 16, bench: 'python',
  blurb: 'your first Python: numbers, text, and names for them',
  steps: [
    {
      say: `<p>Python is a language for getting things done: renaming a thousand recordings, reading a data file, running
        a server, training a model. A program is a text file ending in <code>.py</code>, and in the terminal you run it with
        <code>python3 hello.py</code>. Here the ▶ button does that, with the Python on this computer.</p>
        <pre>print("hello")</pre>
        <p>You've met <code>print</code> in JavaScript, and it works the same way. A line is one instruction, no semicolon.
        Quotes can be <code>"double"</code> or <code>'single'</code>, as long as both ends match. A line that starts with
        <code>#</code> is a comment: Python skips it.</p>`,
      task: 'Print a second line, with any words you like, and run it.',
      code: P`
# my first program
print("hello")
`,
      check: r => r.error ? 'Python stopped. The usual reason is a missing quote or bracket: the message under your code names the line.' : lines(r).length >= 2 ? true : `I count ${lines(r).length} line of output. Add another <code>print("...")</code> on a line of its own.`,
      hints: ['Copy the print line, paste it underneath, and change the words between the quotes.'],
      solution: P`
# my first program
print("hello")
print("this is python")
`,
    },
    {
      say: `<p>To name a value, write the name, one <code>=</code>, and the value. There is no <code>let</code>:</p>
        <pre>tempo = 120
half = tempo / 2      # 60.0</pre>
        <p>Arithmetic is <code>+ - * /</code>, with <code>**</code> for "to the power of". Names use small letters, with an
        underscore between words: <code>last_take</code>.</p>
        <p>At 96 beats a minute, one beat lasts 60 / 96 of a second.</p>`,
      task: 'Work out <code>beat</code> (how many seconds one beat lasts) and <code>bar</code> (four beats) from <code>tempo</code>. Use the names, so that a new tempo changes everything.',
      code: P`
tempo = 96
beat = 0
bar = 0
print("one beat:", beat)
print("one bar:", bar)
`,
      ...ask([['beat', 0.625, 'Sixty seconds, shared between the beats.'], ['bar', 2.5, 'Four beats.'],
        ['_with("bar", tempo=60)', 4, 'Use the names <code>tempo</code> and <code>beat</code> in the sums, not the numbers.', 'bar (when tempo is 60)']], { setup: WITH }),
      hints: ['<code>beat = 60 / tempo</code>', '<code>bar = beat * 4</code>'],
      solution: P`
tempo = 96
beat = 60 / tempo
bar = beat * 4
print("one beat:", beat)
print("one bar:", bar)
`,
    },
    {
      say: `<p>Every value has a <b>type</b>, the kind of thing it is:</p>
        <table><tr><th>type</th><th>example</th><th></th></tr>
        <tr><td><code>int</code></td><td><code>48000</code></td><td>a whole number, as large as you like</td></tr>
        <tr><td><code>float</code></td><td><code>0.5</code></td><td>a number with a decimal point</td></tr>
        <tr><td><code>str</code></td><td><code>"rain"</code></td><td>text (a <i>string</i> of characters)</td></tr>
        <tr><td><code>bool</code></td><td><code>True</code></td><td>yes or no: <code>True</code>, <code>False</code>, with capitals</td></tr></table>
        <p>JavaScript would glue <code>"3" + 1</code> into "31" and say nothing. Python stops, because it won't guess whether
        you meant text or a number. You decide: <code>int("3")</code> makes the number, <code>str(3)</code> makes the text,
        <code>float("0.5")</code> the decimal.</p>`,
      task: 'Run it and read the last line of the message. Then repair it, so <code>next_channel</code> is the number 4.',
      code: P`
channel = "3"        # typed in by someone, so it is text
next_channel = channel + 1
print(next_channel, type(next_channel))
`,
      ...ask([['next_channel', v => v === 4 ? true : v === '31' ? 'It is the text "31": two pieces of text glued together. It should be the number 4.' : `<code>next_channel</code> is <code>${esc(repr(v))}</code>, and it should be the number 4.`],
        ['_with("next_channel", channel="7")', 8, 'Turn <code>channel</code> into a number, and leave the first line alone.', 'next_channel (when channel is "7")']], { setup: WITH }),
      hints: ['The message says you can only join text to text. Make a number out of <code>channel</code> first.', '<code>int(channel) + 1</code>'],
      solution: P`
channel = "3"        # typed in by someone, so it is text
next_channel = int(channel) + 1
print(next_channel, type(next_channel))
`,
    },
    {
      say: `<p>Python has two ways to divide. <code>/</code> always gives a float, even <code>8 / 2</code> is <code>4.0</code>.
        <code>//</code> divides and drops what's left over: <code>437 // 60</code> is <code>7</code>. And <code>%</code>, which
        you know from sequencers, gives the leftover itself: <code>437 % 60</code> is <code>17</code>.</p>
        <p>Together they turn a pile of small things into big things and a remainder.</p>`,
      task: 'A recording lasts 7384 seconds. Work out <code>hours</code>, <code>minutes</code> and <code>seconds</code> the way a clock would show them.',
      code: P`
length = 7384
hours = length / 3600
minutes = 0
seconds = 0
print(hours, minutes, seconds)
`,
      ...ask([['[hours, minutes, seconds]', [2, 3, 4], 'Whole hours first, then the whole minutes in what is left, then the rest.'],
        ['[_with(n, length=59) for n in ("hours", "minutes", "seconds")]', [0, 0, 59], '', 'the same for a length of 59'],
        ['[_with(n, length=36000) for n in ("hours", "minutes", "seconds")]', [10, 0, 0], '', 'the same for a length of 36000']], { setup: WITH }),
      hints: ['Whole hours: <code>length // 3600</code>. What is left after them: <code>length % 3600</code>.', 'The minutes are in the leftover: <code>length % 3600 // 60</code>.'],
      solution: P`
length = 7384
hours = length // 3600
minutes = length % 3600 // 60
seconds = length % 60
print(hours, minutes, seconds)
`,
    },
    {
      say: `<p>Floats are stored in base two with a limited number of digits, the same as in JavaScript. One tenth has no exact
        form there, just as one third has none in decimals. So:</p>
        <pre>print(0.1 + 0.2)          # 0.30000000000000004
print(0.1 + 0.2 == 0.3)   # False</pre>
        <p>For sound that is fine: the error is far below anything you could hear. To compare two floats, ask whether they are
        <i>close</i>: <code>math.isclose(a, b)</code>, after <code>import math</code> on the first line.</p>`,
      quiz: { q: 'You write a small program that adds up concert fees, like 80.10 and 19.90, for a tax form. How do you keep the amounts?',
        options: ['as floats, and compare totals with <code>==</code>', 'as whole cents in an <code>int</code>: 8010 and 1990', 'as text, so no digits are lost', 'as floats, rounding only what is printed'], answer: 1,
        why: 'Whole cents add up exactly, and an int never loses a digit. (Python also has <code>decimal.Decimal</code>, exact decimal arithmetic, for when cents aren\'t fine enough.)',
        wrong: { 0: 'The sums drift by tiny amounts, so <code>==</code> says two equal totals differ.', 2: 'Nothing is lost, but <code>"80.10" + "19.90"</code> is "80.1019.90". You\'d have to convert before every sum.', 3: 'Tempting, and it often looks right. But the drift is still in the total, and one day it rounds to the wrong cent.' } },
    },
    {
      say: `<p>A name isn't a box with a value in it. It is a <b>label tied to a value</b>, and <code>=</code> ties it to another
        one. The right side is worked out first, then the label moves.</p>
        <p>This program should swap two microphones. Both end up the same. Follow the labels line by line and you'll see
        where one gets lost.</p>
        <p class="aside">There is also a value for "nothing here": <code>None</code>. JavaScript has <code>null</code> and
        <code>undefined</code> for that; Python has only the one.</p>`,
      task: 'Repair the swap.',
      code: P`
left = "mic A"
right = "mic B"

left = right
right = left

print("left:", left)
print("right:", right)
`,
      ...ask([['[left, right]', ['mic B', 'mic A'], 'After the first swapping line, which label still points at "mic A"?', 'left, right']]),
      hints: ['Keep the old value under a third name before you move <code>left</code>.', 'Python can move two labels at once: <code>left, right = right, left</code>. The right side is worked out before either moves.'],
      solution: P`
left = "mic A"
right = "mic B"

left, right = right, left

print("left:", left)
print("right:", right)
`,
    },
  ],
  outro: 'Values have types, names are labels, and Python would rather stop than guess.',
};

const choices = {
  id: 'choices', title: 'decisions', minutes: 18, bench: 'python',
  blurb: 'if, elif, else, and what counts as true',
  steps: [
    {
      say: `<p>In JavaScript curly brackets hold the lines that belong to an <code>if</code>. In Python the <b>indentation</b>
        does: a colon, then lines moved four spaces to the right. When the lines move back, the block is over.</p>
        <pre>if level > 0:
    light = "red"
else:
    light = "green"</pre>
        <p>For more than two cases there is <code>elif</code>, short for "else if". Python tries them from the top and takes the
        first that is true.</p>
        <p>Levels in a digital recorder are counted down from 0, where it clips (distorts).</p>`,
      task: 'Make <code>light</code> "red" when the level is above 0, "orange" when it is above -10, and "green" otherwise.',
      code: P`
level = -4

if level > 0:
    light = "red"
else:
    light = "green"

print(level, light)
`,
      ...ask([['_with("light", level=3)', 'red', '', 'light (level 3)'], ['_with("light", level=-4)', 'orange', 'Add an <code>elif</code> between the two.', 'light (level -4)'],
        ['_with("light", level=0)', 'orange', 'Zero is not above 0, but it is above -10.', 'light (level 0)'], ['_with("light", level=-10)', 'green', '-10 is not above -10.', 'light (level -10)'], ['_with("light", level=-42)', 'green', '', 'light (level -42)']], { setup: WITH }),
      hints: ['The new branch starts at the same column as <code>if</code> and <code>else</code>, and ends with a colon.', '<code>elif level > -10:</code>'],
      solution: P`
level = -4

if level > 0:
    light = "red"
elif level > -10:
    light = "orange"
else:
    light = "green"

print(level, light)
`,
    },
    {
      say: `<p>The questions you can ask: <code>==</code> (the same), <code>!=</code> (different), <code>&lt; &lt;= &gt; &gt;=</code>. There is no
        <code>===</code>, because <code>==</code> never converts types here: <code>"3" == 3</code> is simply <code>False</code>.</p>
        <p>Combine them with words: <code>and</code>, <code>or</code>, <code>not</code>. A range can be written the way you'd write
        it on paper:</p>
        <pre>if 20 &lt;= hz &lt;= 20000:</pre>
        <p>The answer to a question is a value too, <code>True</code> or <code>False</code>, so you can name it.</p>`,
      task: 'Make <code>audible</code> True when <code>hz</code> is between 20 and 20000 (both included), <code>gain</code> is above 0, and <code>muted</code> is not True.',
      code: P`
hz = 440
gain = 0.5
muted = False

audible = hz > 20

print("can you hear it?", audible)
`,
      ...ask([['_with("audible", hz=440)', true, '', 'audible (440 Hz)'], ['_with("audible", hz=20)', true, 'Both ends count: <code>&lt;=</code>.', 'audible (20 Hz)'], ['_with("audible", hz=30000)', false, '', 'audible (30000 Hz)'],
        ['_with("audible", gain=0)', false, '', 'audible (gain 0)'], ['_with("audible", muted=True)', false, '', 'audible (muted)'], ['_with("audible", hz=5)', false, '', 'audible (5 Hz)']], { setup: WITH }),
      hints: ['Three questions joined by <code>and</code>.', '<code>not muted</code> is True when <code>muted</code> is False.'],
      solution: P`
hz = 440
gain = 0.5
muted = False

audible = 20 <= hz <= 20000 and gain > 0 and not muted

print("can you hear it?", audible)
`,
    },
    {
      say: `<p>An <code>if</code> accepts any value, not only True and False. Python then asks: is this value <b>empty</b>? These count as
        false:</p>
        <pre>False   None   0   0.0   ""   []</pre>
        <p>Everything else counts as true. That is called <b>truthiness</b>, and it lets you write <code>if songs:</code> for "if there
        are any songs".</p>
        <p class="aside">It differs from JavaScript in one place that bites: there an empty list counts as true. Here it
        counts as false.</p>`,
      quiz: { q: 'One of these prints nothing. Which?', options: ['<code>if "0": print("yes")</code>', '<code>if [0]: print("yes")</code>', '<code>if " ": print("yes")</code>', '<code>if 0.0: print("yes")</code>'], answer: 3,
        why: 'Zero is the empty number, as an int or as a float.',
        wrong: { 0: 'That is text with one character in it, so it isn\'t empty. Python doesn\'t look at what the text says.', 1: 'A list with one thing in it isn\'t empty, whatever the thing is.', 2: 'A space is a character. Only <code>""</code> is empty text.' } },
    },
    {
      say: `<p>Here is truthiness going wrong. A mixer remembers a volume, and uses 70 when nobody has set one yet.
        <code>volume or 70</code> gives back <code>volume</code> if it counts as true, and 70 if it doesn't.</p>
        <p>It worked for weeks. Then someone turned a channel all the way down, and it came out at 70.</p>
        <p>"Nothing was set" and "it was set to zero" are different facts. <code>None</code> says the first. The question for it is
        <code>is None</code>, or <code>is not None</code>.</p>`,
      task: 'Repair it: 0 must stay 0, and only <code>None</code> becomes 70.',
      code: P`
volume = 0

final = volume or 70

print("playing at", final)
`,
      ...ask([['_with("final", volume=0)', 0, 'Zero is a volume somebody chose.', 'final (volume 0)'], ['_with("final", volume=None)', 70, 'Nobody chose anything: use 70.', 'final (volume None)'], ['_with("final", volume=30)', 30, '', 'final (volume 30)']], { setup: WITH }),
      hints: ['Write it out as an <code>if</code> and an <code>else</code>, with the question <code>volume is None</code>.'],
      solution: P`
volume = 0

if volume is None:
    final = 70
else:
    final = volume

print("playing at", final)
`,
    },
    {
      say: `<p><code>in</code> asks whether something is part of something else:</p>
        <pre>"rain" in "rain on tin"      # True
key in ("q", "quit")         # True for either of the two</pre>
        <p>The program below should stop on <code>q</code> or <code>quit</code>. It stops on everything. It reads like English, and that is the
        trap: Python sees <code>(key == "q") or ("quit")</code>, and <code>"quit"</code> on its own is text that isn't
        empty.</p>`,
      task: 'Repair the question.',
      code: P`
key = "play"

if key == "q" or "quit":
    stop = True
else:
    stop = False

print("stopping?", stop)
`,
      ...ask([['_with("stop", key="play")', false, '', 'stop (key "play")'], ['_with("stop", key="q")', true, '', 'stop (key "q")'], ['_with("stop", key="quit")', true, '', 'stop (key "quit")'],
        ['_with("stop", key="u")', false, '<code>"u" in "quit"</code> is True, because u is a letter of it. Compare with a group of whole words: <code>("q", "quit")</code>.', 'stop (key "u")'], ['_with("stop", key="")', false, '', 'stop (key "")']], { setup: WITH }),
      hints: ['Either ask twice, <code>key == "q" or key == "quit"</code>, or use <code>in</code> with both words in round brackets.'],
      solution: P`
key = "play"

if key in ("q", "quit"):
    stop = True
else:
    stop = False

print("stopping?", stop)
`,
    },
    {
      say: `<p>JavaScript has <code>question ? a : b</code>. Python writes the same thing in the order you'd say it:</p>
        <pre>light = "red" if level > 0 else "green"</pre>
        <p>It is for choosing between two values on one line. If the line gets long, or there's a third case, a normal
        <code>if</code> is easier to read.</p>
        <p class="aside">From Python 3.10 there is also <code>match</code>, for taking apart a value with many possible shapes. You'll see it in
        other people's code. Everything here can be done with <code>if</code> and <code>elif</code>.</p>`,
      task: 'Make <code>label</code> say "1 track" for one, and "3 tracks" or "0 tracks" for any other count. <code>str(count)</code> turns the number into text.',
      code: P`
count = 1

label = str(count) + " tracks"

print(label)
`,
      ...ask([['_with("label", count=1)', '1 track', '', 'label (count 1)'], ['_with("label", count=3)', '3 tracks', '', 'label (count 3)'], ['_with("label", count=0)', '0 tracks', 'None at all is "0 tracks".', 'label (count 0)']], { setup: WITH }),
      hints: ['Choose the ending: <code>" track" if count == 1 else " tracks"</code>.', 'Put round brackets around the choice, so that the <code>+</code> joins its result.'],
      solution: P`
count = 1

label = str(count) + (" track" if count == 1 else " tracks")

print(label)
`,
    },
  ],
  outro: 'Indentation is the block, empty things count as false, and None means nobody said anything.',
};

const FILM = P`
import show
levels = [-18, -6, -23, -9]

best = 0
with show.film("looking for the loudest") as f:
    for i, level in enumerate(levels):
        if level > best:
            best = level
        f.cells(levels, look=i, say="best so far: " + str(best))

print("the loudest is", best)
`;

const rounds = {
  id: 'rounds', title: 'loops', minutes: 20, bench: 'python',
  blurb: 'for, range, enumerate, zip, while, and two classic mistakes',
  steps: [
    {
      say: `<p>A list is written as in JavaScript: <code>[212, 340, 95]</code>. But a Python <code>for</code> has no counter in it. It walks
        over the things themselves:</p>
        <pre>for length in lengths:
    print(length)</pre>
        <p>Read it aloud: for each length in lengths. The name <code>length</code> is tied to the first one, the block runs, then to the
        second, and so on. (It is JavaScript's <code>for … of</code>.)</p>
        <p><code>total += 5</code> is short for <code>total = total + 5</code>.</p>`,
      task: 'Add up all the lengths in <code>total</code>.',
      code: P`
lengths = [212, 340, 95, 401]
total = 0

for length in lengths:
    print(length)

print("the whole set:", total, "seconds")
`,
      ...ask([['total', 1048, 'Add each length to <code>total</code> inside the loop.'], ['_with("total", lengths=[5, 6])', 11, 'Add up the list, whatever is in it.', 'total (for the list [5, 6])'], ['_with("total", lengths=[])', 0, '', 'total (for an empty list)']], { setup: WITH }),
      hints: ['One more line inside the loop, at the same indentation as <code>print(length)</code>.', '<code>total += length</code>'],
      solution: P`
lengths = [212, 340, 95, 401]
total = 0

for length in lengths:
    total += length

print("the whole set:", total, "seconds")
`,
    },
    {
      say: `<p>When you want numbers, <code>range</code> makes them. It starts at 0 and stops <b>before</b> the end:</p>
        <pre>range(4)          # 0 1 2 3
range(2, 6)       # 2 3 4 5
range(0, 16, 4)   # 0 4 8 12     (the third number is the step)
range(3, 0, -1)   # 3 2 1</pre>
        <p>An empty list is <code>[]</code>, and <code>things.append(x)</code> adds <code>x</code> at the end (JavaScript's
        <code>push</code>).</p>`,
      task: 'Fill <code>kicks</code> with every fourth step of 32, starting at 0. Fill <code>countdown</code> with 5, 4, 3, 2, 1.',
      code: P`
kicks = []
for step in range(8):
    kicks.append(step)

countdown = []

print(kicks)
print(countdown)
`,
      ...ask([['kicks', [0, 4, 8, 12, 16, 20, 24, 28], 'Up to 32, in steps of 4.'], ['countdown', [5, 4, 3, 2, 1], 'A step of -1 counts down, and the end isn\'t included.']]),
      hints: ['<code>range(0, 32, 4)</code>', 'To reach 1, stop at 0: <code>range(5, 0, -1)</code>.'],
      solution: P`
kicks = []
for step in range(0, 32, 4):
    kicks.append(step)

countdown = []
for n in range(5, 0, -1):
    countdown.append(n)

print(kicks)
print(countdown)
`,
    },
    {
      say: `<p>Sometimes you need the thing <i>and</i> its number. <code>enumerate</code> hands you both, as a pair, and you give both a
        name:</p>
        <pre>for i, song in enumerate(songs):
    print(i, song)</pre>
        <p>People count from one, so it takes a starting number: <code>enumerate(songs, start=1)</code>.</p>
        <p class="aside">Coming from JavaScript you might write <code>for i in range(len(songs))</code> and then
        <code>songs[i]</code>. It works (<code>len</code> is the length). Python people see it as a sign that
        <code>enumerate</code> was wanted.</p>`,
      task: 'Build <code>lines</code>: "1. rain", "2. attic", "3. late train".',
      code: P`
songs = ["rain", "attic", "late train"]
lines = []

for song in songs:
    lines.append(song)

print(lines)
`,
      ...ask([['lines', ['1. rain', '2. attic', '3. late train'], 'A number, a full stop, a space, the song.'], ['_with("lines", songs=["a", "a"])', ['1. a', '2. a'], 'Count the rounds, even when two songs share a name.', 'lines (for ["a", "a"])']], { setup: WITH }),
      hints: ['<code>for n, song in enumerate(songs, start=1):</code>', 'The number has to become text before you join it: <code>str(n) + ". " + song</code>.'],
      solution: P`
songs = ["rain", "attic", "late train"]
lines = []

for n, song in enumerate(songs, start=1):
    lines.append(str(n) + ". " + song)

print(lines)
`,
    },
    {
      say: `<p>Two lists that belong together, side by side, like a zip:</p>
        <pre>for name, length in zip(names, lengths):
    print(name, length)</pre>
        <p><code>zip</code> stops when the shorter list runs out, and it doesn't tell you. If a length is missing, the last name just
        disappears. (From Python 3.10, <code>zip(a, b, strict=True)</code> stops with an error instead. Use it when the lists must
        match.)</p>`,
      task: 'Put the names of the songs longer than 300 seconds into <code>long_ones</code>.',
      code: P`
names = ["rain", "attic", "late train", "harbour"]
lengths = [212, 340, 95, 401]
long_ones = []

for name in names:
    long_ones.append(name)

print(long_ones)
`,
      ...ask([['long_ones', ['attic', 'harbour'], 'Walk over both lists together, and append only when the length is above 300.'], ['_with("long_ones", names=["x", "y"], lengths=[300, 301])', ['y'], 'Exactly 300 is not longer than 300.', 'long_ones (for lengths 300 and 301)']], { setup: WITH }),
      hints: ['<code>for name, length in zip(names, lengths):</code> and an <code>if</code> inside it.', 'The <code>if</code> is one level in, and its block one more level: eight spaces.'],
      solution: P`
names = ["rain", "attic", "late train", "harbour"]
lengths = [212, 340, 95, 401]
long_ones = []

for name, length in zip(names, lengths):
    if length > 300:
        long_ones.append(name)

print(long_ones)
`,
    },
    {
      say: `<p><code>while</code> repeats as long as a question is true. Use it when you don't know beforehand how many rounds
        there will be:</p>
        <pre>while hz > 20:
    hz = hz / 2</pre>
        <p>Something inside must move towards the end, or it runs forever. (Here it is stopped after some seconds. In a terminal
        you press ctrl-C.) Two words work in every loop: <code>break</code> leaves it at once, <code>continue</code> skips to the
        next round.</p>`,
      task: 'How many times can you take a tone down an octave (divide by 2) before it is below 20 Hz? Count in <code>octaves</code>.',
      code: P`
hz = 440
octaves = 0

print("octaves:", octaves, "and it ends at", hz)
`,
      ...ask([['_with("octaves", hz=440)', 5, '440, 220, 110, 55, 27.5, 13.75: five steps.', 'octaves (from 440)'], ['_with("octaves", hz=48000)', 12, '', 'octaves (from 48000)'], ['_with("octaves", hz=15)', 0, 'It is below 20 already, so the loop should not run at all.', 'octaves (from 15)'], ['_with("octaves", hz=20)', 1, 'Exactly 20 isn\'t below 20 yet, so one more step is needed: <code>&gt;=</code>.', 'octaves (from 20)']], { setup: WITH }),
      hints: ['Keep going while <code>hz >= 20</code>.', 'Two lines in the block: halve <code>hz</code>, and add 1 to <code>octaves</code>.'],
      solution: P`
hz = 440
octaves = 0

while hz >= 20:
    hz = hz / 2
    octaves += 1

print("octaves:", octaves, "and it ends at", hz)
`,
    },
    {
      say: `<p>A bug hunt. This looks for the loudest level by keeping the best one so far. <code>import show</code> draws: it is a
        small helper that comes with these lessons, and the figure on the right shows one frame for each round.</p>
        <p>Run it. All the levels are below zero, and the answer is a level that isn't in the list.</p>`,
      task: 'Find out why, and repair it so that it works for any list of levels.',
      code: FILM,
      ...ask([['best', -6, 'Watch "best so far" in the film. Where does the 0 come from?'], ['_with("best", levels=[-60, -70])', -60, '', 'best (for [-60, -70])'], ['_with("best", levels=[3, 9, 1])', 9, '', 'best (for [3, 9, 1])'], ['_with("best", levels=[-500])', -500, 'A smaller made-up number only moves the bug. Start from something that is in the list.', 'best (for [-500])']], { setup: WITH }),
      hints: ['No level is above 0, so <code>best</code> never changes.', 'Start with the first level: <code>best = levels[0]</code>.'],
      solution: FILM.replace('best = 0', 'best = levels[0]'),
    },
    {
      say: `<p>One more classic, worth meeting before it meets you:</p>
        <pre>notes = [30, 35, 60, 38]
for n in notes:
    if n &lt; 40:
        notes.remove(n)
print(notes)</pre>
        <p><code>remove</code> takes the first matching thing out, and everything behind it moves up one place. The loop remembers only
        its position in the list.</p>`,
      quiz: { q: 'What does it print?', options: ['<code>[60]</code>', '<code>[35, 60]</code>', '<code>[30, 35, 60, 38]</code>', 'nothing: Python stops with an error'], answer: 1,
        why: 'After 30 goes, 35 slides into position 0, and the loop moves on to position 1. It never looks at 35. The cure: build a new list with the ones you keep, and leave the old one in peace while you walk over it.',
        wrong: { 0: 'That is what it was meant to do. Play it through: after 30 is removed, what sits at position 1?', 2: '<code>remove</code> really changes the list.', 3: 'It would be kinder if it did. A dictionary does stop you; a list lets it happen.' } },
    },
  ],
  outro: 'Walk over the things, not over their positions, and never pull a list apart while you are walking on it.',
};

const functions = {
  id: 'functions', title: 'functions', minutes: 24, bench: 'python',
  blurb: 'def, defaults, names inside and outside, and a famous bug',
  steps: [
    {
      say: `<p>JavaScript's <code>function</code> is <code>def</code> here ("define"), with a colon and an indented block:</p>
        <pre>def octave_up(hz):
    """twice the frequency"""
    return hz * 2</pre>
        <p>The text in triple quotes is a <b>docstring</b>: a sentence about what the function does. <code>help(octave_up)</code> prints it, and
        editors show it when you point at the name.</p>
        <p>MIDI numbers the keys of a piano. 69 is the A of 440 Hz, and each key up multiplies the frequency by the twelfth root
        of two: <code>440 * 2 ** ((note - 69) / 12)</code>.</p>`,
      task: 'Write <code>hz(note)</code>.',
      code: P`
def hz(note):
    """the frequency of a midi note"""
    return 440

print(hz(69), hz(57), hz(60))
`,
      ...ask([['hz(69)', 440], ['hz(57)', 220, 'Twelve keys lower is half the frequency.'], ['round(hz(60), 3)', 261.626], ['hz(81)', 880]]),
      hints: ['The formula is in the text: put it after <code>return</code>.', 'Mind the brackets: first <code>note - 69</code>, then divided by 12, then as the power.'],
      solution: P`
def hz(note):
    """the frequency of a midi note"""
    return 440 * 2 ** ((note - 69) / 12)

print(hz(69), hz(57), hz(60))
`,
    },
    {
      say: `<p>A function without a <code>return</code> still gives something back: <code>None</code>. That is behind a very common beginner's
        message, <code>unsupported operand type(s) for +: 'NoneType' and 'NoneType'</code>.</p>
        <p><code>print</code> shows a value to a person. <code>return</code> hands it to the program. This function does the first, and the
        last lines need the second.</p>`,
      task: 'Run it, read the message, then repair the function.',
      code: P`
def seconds(minutes, rest):
    print(minutes * 60 + rest)

side_a = seconds(3, 20) + seconds(4, 10)
print("side a:", side_a)
`,
      ...ask([['side_a', 450], ['seconds(1, 5)', 65], ['seconds(0, 0)', 0]]),
      hints: ['Which word hands a value back?'],
      solution: P`
def seconds(minutes, rest):
    return minutes * 60 + rest

side_a = seconds(3, 20) + seconds(4, 10)
print("side a:", side_a)
`,
    },
    {
      say: `<p>A parameter can have a <b>default</b>, used when the caller leaves it out. And the caller can name an argument, so nobody
        has to remember the order:</p>
        <pre>def tone(hz, length=1.0, gain=0.5):
    ...

tone(440)
tone(440, gain=0.2)       # the length stays 1.0</pre>
        <p>Named arguments (Python says <b>keyword arguments</b>) are why Python calls often read like sentences.</p>`,
      task: 'Write <code>fade(n, start=1.0, end=0.0)</code>: a list of <code>n</code> levels, evenly spread, the first exactly <code>start</code> and the last exactly <code>end</code>. <code>n</code> is always 2 or more.',
      code: P`
def fade(n):
    levels = []
    for i in range(n):
        levels.append(1 - i / n)
    return levels

print(fade(5))
`,
      ...ask([['fade(5)', [1, 0.75, 0.5, 0.25, 0], 'Five levels have four gaps between them.'], ['fade(3, end=0.5)', [1, 0.75, 0.5]], ['fade(3, start=0, end=1)', [0, 0.5, 1]], ['fade(2)', [1, 0]]]),
      hints: ['How far along you are, from 0 to 1, is <code>i / (n - 1)</code>.', 'A level is <code>start + (end - start) * i / (n - 1)</code>.'],
      solution: P`
def fade(n, start=1.0, end=0.0):
    levels = []
    for i in range(n):
        along = i / (n - 1)
        levels.append(start + (end - start) * along)
    return levels

print(fade(5))
print(fade(3, end=0.5))
`,
    },
    {
      say: `<p>A star in front of a parameter collects as many arguments as the caller gives:</p>
        <pre>def mix(*levels):
    ...                    # levels holds them all
mix(0.1, 0.2, 0.4)</pre>
        <p>It works the other way too: <code>mix(*[0.1, 0.2])</code> hands the things in a list over one by one. Two stars do the same with
        named arguments, and you'll meet them as <code>*args, **kwargs</code>, "whatever you were given".</p>
        <p>Anything written after the star can only be given by name. That is a kindness to the reader: <code>gain=2</code> says what the 2
        is.</p>`,
      task: 'Write <code>mix(*levels, gain=1)</code>: the sum of all the levels, times the gain.',
      code: P`
def mix(a, b):
    return a + b

print(mix(0.1, 0.2))
`,
      ...ask([['mix(0.1, 0.2, 0.4)', 0.7], ['mix(0.25, 0.25, gain=2)', 1], ['mix(3)', 3], ['mix(*[1, 2, 3, 4], gain=0.5)', 5], ['mix()', 0, 'No levels at all is silence: 0.']]),
      hints: ['Start a total at 0 and walk over <code>levels</code>. (Or use <code>sum(levels)</code>, which is built in.)'],
      solution: P`
def mix(*levels, gain=1):
    return sum(levels) * gain

print(mix(0.1, 0.2, 0.4))
print(mix(0.25, 0.25, gain=2))
`,
    },
    {
      say: `<p>Names made inside a function live only there, and vanish when it returns. That is called <b>scope</b>. A function can
        <i>read</i> names from outside. But as soon as it assigns to a name anywhere in its block, Python treats that name as its own,
        from the first line on. Here it then reads a <code>plays</code> that has no value yet.</p>
        <p>The word <code>global</code> would force it. Better is a function that takes what it needs and returns what it made: you can read it,
        test it, and use it twice.</p>`,
      task: 'Run it, read the message, and repair it so that <code>plays</code> ends at 3.',
      code: P`
plays = 0

def play(song):
    print("playing", song)
    plays = plays + 1

play("rain")
play("attic")
play("rain")
print("plays:", plays)
`,
      ...ask([['plays', 3, 'Give the count to the function, return the new one, and catch it: <code>plays = play("rain", plays)</code>.']], {}, r => lines(r).filter(l => l.startsWith('playing')).length === 3 ? true : 'Keep playing the three songs: the output should say "playing" three times.'),
      hints: ['Add a second parameter, and <code>return</code> it plus one.', 'The caller keeps the answer: <code>plays = play("rain", plays)</code>.'],
      solution: P`
plays = 0

def play(song, count):
    print("playing", song)
    return count + 1

plays = play("rain", plays)
plays = play("attic", plays)
plays = play("rain", plays)
print("plays:", plays)
`,
    },
    {
      say: `<p>The most famous bug in Python. <code>add</code> should start a new list when it isn't given one. Run it: the second melody
        begins with the first one's note.</p>
        <p>A default is worked out <b>once</b>, when Python reads the <code>def</code> line. It isn't made again for each call. With a number
        you'd never notice. With a list, every call shares the same one.</p>
        <p>The habit that avoids it: use <code>None</code> as the default, and make the list inside.</p>`,
      task: 'Repair <code>add</code>.',
      code: P`
def add(note, melody=[]):
    melody.append(note)
    return melody

first = add(60)
second = add(64)
print("first: ", first)
print("second:", second)
`,
      ...ask([['[first, second]', [[60], [64]], 'Each call without a melody should start with an empty one.', 'first, second'], ['add(1)', [1]], ['add(2, [1])', [1, 2], 'A melody that is given should still be used.'],
        ['_same()', true, 'When the caller hands over a list, add to that very list, even when it is empty. Ask <code>is None</code>, not whether it is empty.', 'an empty list you hand over is the one that grows']], { setup: 'def _same():\n    mine = []\n    add(5, mine)\n    return mine == [5]' }),
      hints: ['<code>def add(note, melody=None):</code>', 'Then, as the first lines of the block: if <code>melody is None</code>, make it <code>[]</code>.'],
      solution: P`
def add(note, melody=None):
    if melody is None:
        melody = []
    melody.append(note)
    return melody

first = add(60)
second = add(64)
print("first: ", first)
print("second:", second)
`,
    },
    {
      say: `<p>A function is a value like any other. You can hand it to another function, without brackets, because you aren't calling it
        yet. <code>sorted</code> uses that: its <code>key</code> is a function that says what to sort by.</p>
        <pre>sorted(["attic", "rain"], key=len)      # by length
sorted(songs, key=lambda s: s[1])      # by the second thing in each</pre>
        <p><code>lambda s: s[1]</code> is a function without a name, JavaScript's <code>s =&gt; s[1]</code>. It can hold a single expression and nothing
        more. <code>reverse=True</code> turns the order round.</p>`,
      task: 'Make <code>longest_first</code>: the songs sorted by their length in seconds, longest first.',
      code: P`
songs = [["rain", 212], ["attic", 340], ["late train", 95]]

longest_first = sorted(songs)

print(longest_first)
`,
      ...ask([['longest_first', [['attic', 340], ['rain', 212], ['late train', 95]], 'Sort by position 1 of each song, and turn it round.'], ['songs', [['rain', 212], ['attic', 340], ['late train', 95]], 'Leave <code>songs</code> itself as it was: <code>sorted</code> gives a new list.'],
        ['_with("longest_first", songs=[["b", 1], ["a", 9], ["c", 5]])', [['a', 9], ['c', 5], ['b', 1]], '', 'longest_first (for lengths 1, 9 and 5)']], { setup: WITH }),
      hints: ['<code>key=lambda song: song[1]</code>', 'Add <code>reverse=True</code> as another named argument.'],
      solution: P`
songs = [["rain", 212], ["attic", 340], ["late train", 95]]

longest_first = sorted(songs, key=lambda s: s[1], reverse=True)

print(longest_first)
`,
    },
  ],
  outro: 'Take what you need, return what you made, and never put a list in a default.',
};

export default [values, choices, rounds, functions];

