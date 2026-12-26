// python, chapter 2 (second half): type hints, tests, the standard library.
import { P, ask, asserts, passes, TRY } from './lib.js';

const hints = {
  id: 'hints', title: 'type hints and dataclasses', minutes: 26, bench: 'python',
  blurb: 'saying what goes in and out, records, fixed choices, and protocols',
  steps: [
    {
      say: `<p>You can write down which types a function expects:</p>
        <pre>def clock(seconds: int) -&gt; str:
    return f"{seconds // 60}:{seconds % 60:02}"</pre>
        <p><code>seconds: int</code> says what goes in, <code>-&gt; str</code> what comes out. For containers: <code>list[int]</code>, <code>dict[str, float]</code>, <code>tuple[int, int]</code>. These are <b>type hints</b>.</p>
        <p>They are read by people, by your editor, and by checking programs such as <b>mypy</b> and <b>pyright</b>, which go through the code without running it. Both are installed separately.</p>`,
      quiz: { q: 'What happens when you run <code>def twice(x: int) -&gt; int: return x * 2</code> and then <code>print(twice("ha"))</code>?', options: ['Python stops with a TypeError', 'It prints <code>haha</code>', 'It prints a warning, and then <code>haha</code>', 'Python turns "ha" into a number first'], answer: 1,
        why: 'Python itself ignores the hints when a program runs. mypy would have pointed at the call beforehand. Hints help you before running, and guard nothing while it runs.',
        wrong: { 0: 'That is what most people expect. Nothing is checked at the call.', 2: 'Not even a warning.', 3: 'Python never converts by itself, hint or no hint.' } },
    },
    {
      say: `<p>Something that may be missing is <code>Optional[str]</code>: a <code>str</code> or <code>None</code>. (From Python 3.10 you can write <code>str | None</code>.) A checker then insists that you think about the None. For this program it would say, more or less:</p>
        <pre>error: Item "None" of "str | None" has no
attribute "upper"  [union-attr]</pre>
        <p>It found the crash without running anything. Run the program to see that it's right.</p>`,
      task: 'Repair <code>badge</code> so both the program and the checker are content. Without a nickname, use the name.',
      code: P`
from typing import Optional

nicknames = {"Alexandra": "alex"}

def nickname(name: str) -> Optional[str]:
    return nicknames.get(name)

def badge(name: str) -> str:
    return nickname(name).upper()

print(badge("Alexandra"))
print(badge("Kim"))
`,
      ...ask([['badge("Alexandra")', 'ALEX'], ['badge("Kim")', 'KIM', 'No nickname: use the name itself.'], ['nickname("Kim")', null, 'Leave <code>nickname</code> as it is: None is its honest answer.']]),
      hints: ['Give the answer of <code>nickname(name)</code> a name of its own, and ask <code>is None</code>.', 'After <code>if nick is None: return name.upper()</code>, a checker knows that <code>nick</code> is a <code>str</code> from there on.'],
      solution: P`
from typing import Optional

nicknames = {"Alexandra": "alex"}

def nickname(name: str) -> Optional[str]:
    return nicknames.get(name)

def badge(name: str) -> str:
    nick = nickname(name)
    if nick is None:
        return name.upper()
    return nick.upper()

print(badge("Alexandra"))
print(badge("Kim"))
`,
    },
    {
      say: `<p>With hints, Python can write a record class for you:</p>
        <pre>from dataclasses import dataclass, field

@dataclass
class Take:
    name: str
    seconds: int = 0</pre>
        <p>That gives you <code>__init__</code>, <code>__repr__</code> and <code>__eq__</code>, all the typing from the last lesson.</p>
        <p>A list as a default is refused with an error: Python knows that bug. Say how to make a fresh one: <code>tags: list[str] = field(default_factory=list)</code>. The factory is called for every new object.</p>`,
      task: 'Turn <code>Gig</code> into a dataclass with <code>city</code>, <code>venue</code>, <code>fee</code> (0 if not given) and <code>songs</code> (an empty list if not given).',
      code: P`
from dataclasses import dataclass, field

class Gig:
    def __init__(self, city, venue):
        self.city = city
        self.venue = venue

print(Gig("Ghent", "a garden"))
print(Gig("Ghent", "a garden") == Gig("Ghent", "a garden"))
`,
      ...ask([['repr(Gig("Ghent", "a garden"))', "Gig(city='Ghent', venue='a garden', fee=0, songs=[])", 'Four fields, in this order.'], ['Gig("a", "b") == Gig("a", "b")', true], ['Gig("a", "b", fee=20).fee', 20], ['_two()', [['x'], []], 'Every gig needs a list of its own.', 'the songs of two gigs, after adding one to the first']], { setup: 'def _two():\n    a, b = Gig("a", "b"), Gig("c", "d")\n    a.songs.append("x")\n    return [a.songs, b.songs]' }),
      hints: ['Put <code>@dataclass</code> above the class and replace <code>__init__</code> by four lines <code>name: type</code>.', '<code>songs: list[str] = field(default_factory=list)</code>'],
      solution: P`
from dataclasses import dataclass, field

@dataclass
class Gig:
    city: str
    venue: str
    fee: int = 0
    songs: list[str] = field(default_factory=list)

print(Gig("Ghent", "a garden"))
print(Gig("Ghent", "a garden") == Gig("Ghent", "a garden"))
`,
    },
    {
      say: `<p><code>@dataclass(frozen=True)</code> makes objects that can't be changed. They can be dictionary keys, and nobody can alter one behind your back. To "change" it you make a new one: <code>replace(gig, fee=300)</code>. For saving, <code>asdict(gig)</code> gives a plain
        dictionary. Both come from <code>dataclasses</code>.</p>
        <p>Here a function that should answer "what would it be with 10% more?" raises the real fees.</p>`,
      task: 'Make <code>Gig</code> frozen, and repair <code>raised</code> so it returns new gigs and leaves the old ones.',
      code: P`
from dataclasses import dataclass, replace

@dataclass
class Gig:
    city: str
    fee: int

def raised(gigs):
    for gig in gigs:
        gig.fee = gig.fee * 11 // 10
    return gigs

gigs = [Gig("Ghent", 200), Gig("Porto", 300)]
print("would be:", raised(gigs))
print("still is:", gigs)
`,
      ...ask([['[g.fee for g in raised([Gig("a", 200), Gig("b", 300)])]', [220, 330], '', 'the raised fees'], ['[g.fee for g in gigs]', [200, 300], 'The old gigs have changed.', 'the fees in gigs'], ['_frozen()', 'FrozenInstanceError', 'Make the class frozen.', 'what happens on gig.fee = 0']], { setup: 'def _frozen():\n    try: Gig("a", 1).fee = 0\n    except Exception as e: return type(e).__name__\n    return "it is allowed"' }),
      hints: ['<code>@dataclass(frozen=True)</code>', 'A comprehension with <code>replace(gig, fee=…)</code>.'],
      solution: P`
from dataclasses import dataclass, replace

@dataclass(frozen=True)
class Gig:
    city: str
    fee: int

def raised(gigs):
    return [replace(g, fee=g.fee * 11 // 10) for g in gigs]

gigs = [Gig("Ghent", 200), Gig("Porto", 300)]
print("would be:", raised(gigs))
print("still is:", gigs)
`,
    },
    {
      say: `<p>When a value can be one of a few words, a typing mistake in one of them goes unnoticed: <code>if state == "payed"</code> is just never true. An <b>enum</b> names the choices once:</p>
        <pre>from enum import Enum

class State(Enum):
    ASKED = "asked"
    BOOKED = "booked"</pre>
        <p><code>State.BOKED</code> now stops with an error. <code>State("booked")</code> turns text from a file into the choice, or raises a <code>ValueError</code>, and <code>State.BOOKED.value</code> gives the text back. Compare with <code>is</code> or <code>==</code>.</p>`,
      task: 'Add <code>PLAYED = "played"</code> and <code>PAID = "paid"</code>, and write <code>open_fees(gigs)</code>: the sum of the fees of gigs that were played and not yet paid. The state in each pair is text, as it comes from a file. An unknown word must raise an error.',
      code: P`
from enum import Enum

class State(Enum):
    ASKED = "asked"
    BOOKED = "booked"

def open_fees(gigs):
    total = 0
    for state, fee in gigs:
        if state == "payed":
            total += fee
    return total

print(open_fees([("played", 200), ("paid", 300)]))
`,
      ...ask([['open_fees([("played", 200), ("paid", 300), ("played", 5), ("asked", 9)])', 205], ['open_fees([])', 0], ['_try(open_fees, [("payed", 1)])[0]', 'ValueError', 'Turn each text into a <code>State</code>: <code>State(state)</code> refuses words it doesn\'t know.', 'open_fees with the word "payed"'], ['[s.value for s in State]', ['asked', 'booked', 'played', 'paid']]], { setup: TRY }),
      hints: ['<code>if State(state) is State.PLAYED:</code>'],
      solution: P`
from enum import Enum

class State(Enum):
    ASKED = "asked"
    BOOKED = "booked"
    PLAYED = "played"
    PAID = "paid"

def open_fees(gigs):
    total = 0
    for state, fee in gigs:
        if State(state) is State.PLAYED:
            total += fee
    return total

print(open_fees([("played", 200), ("paid", 300)]))
`,
    },
    {
      say: `<p>How do you write a hint for "anything with a method <code>at</code>"? With a <b>protocol</b>. It describes the duck:</p>
        <pre>class Source(Protocol):
    def at(self, t: float) -&gt; float: ...</pre>
        <p>The <code>...</code> is real Python: a body with nothing in it. A class fits the protocol when it has such a method. It doesn't have to inherit from it, or even know that it exists. So you can write code for things that other people haven't made yet.</p>`,
      task: 'Write <code>Click</code>, a source that is 1 when <code>t</code> is below 0.01 and 0 after that, and <code>mix(sources, t)</code>: the sum of all sources at time <code>t</code>.',
      code: P`
import math
from typing import Protocol

class Source(Protocol):
    def at(self, t: float) -> float: ...

class Tone:
    def __init__(self, hz: float):
        self.hz = hz

    def at(self, t: float) -> float:
        return math.sin(2 * math.pi * self.hz * t)

def mix(sources: list[Source], t: float) -> float:
    return 0.0

print(mix([Tone(1), Tone(1)], 0.25))
`,
      ...ask([['mix([Tone(1), Tone(1)], 0.25)', 2], ['mix([], 0.5)', 0], ['Click().at(0)', 1], ['Click().at(0.01)', 0, 'At exactly 0.01 it is over.'], ['mix([Tone(1), Click()], 0.25)', 1], ['mix([Click(), Click(), Click()], 0.001)', 3]]),
      hints: ['<code>Click</code> needs one method and no <code>__init__</code>.', '<code>return sum(s.at(t) for s in sources)</code>'],
      solution: P`
import math
from typing import Protocol

class Source(Protocol):
    def at(self, t: float) -> float: ...

class Tone:
    def __init__(self, hz: float):
        self.hz = hz

    def at(self, t: float) -> float:
        return math.sin(2 * math.pi * self.hz * t)

class Click:
    def at(self, t: float) -> float:
        return 1.0 if t < 0.01 else 0.0

def mix(sources: list[Source], t: float) -> float:
    return sum(s.at(t) for s in sources)

print(mix([Tone(1), Tone(1)], 0.25))
print(mix([Tone(1), Click()], 0.25))
`,
    },
    {
      say: `<p>Hints describe what you believe. Data from outside, a file or a form or a web address, doesn't know what you believe. Between the two there has to be a place that checks.</p>`,
      quiz: { q: '<code>json.loads</code> reads a gig from a file, and your functions are all hinted with <code>Gig</code>. Where do you check that <code>fee</code> really is a number?', options: ['In every function that uses <code>gig.fee</code>', 'Once, where the JSON is turned into a <code>Gig</code>', 'Nowhere: mypy has approved the program', 'In the function that prints the totals, since that\'s where it would crash'], answer: 1,
        why: 'Check at the edge, once, and stop there with a message that names the file. Everything inside can then trust its <code>Gig</code>.',
        wrong: { 0: 'It works, and it spreads the same question over the whole program. Somebody forgets one.', 2: 'mypy never saw the file. To it, <code>json.loads</code> gives <code>Any</code>, "could be anything", and it lets that through.', 3: 'By then nobody knows where the bad value came from.' } },
    },
  ],
  outro: 'Hints for the reader and the checker, a check at the edge for the data.',
};

const TIMES = `def to_seconds(text):
    """'3:32' -> 212"""
    minutes, seconds = text.split(":")
    if int(seconds) >= 60:
        raise ValueError(f"seconds must be below 60: {text!r}")
    return int(minutes) * 60 + int(seconds)


def clock(seconds):
    """212 -> '3:32'"""
    return f"{seconds // 60}:{seconds % 60:02}"
`;
const LOG = `from pathlib import Path


def add(path, line):
    """put a line at the end of the file"""
    with open(path, "a", encoding="utf-8") as f:
        f.write(line + "\\n")


def lines(path):
    """all lines; none if there is no file yet"""
    if not Path(path).exists():
        return []
    return Path(path).read_text(encoding="utf-8").splitlines()
`;
const SOON = `from datetime import date


def today():
    return date.today()


def days_left(gig):
    """how many days until the gig; 0 when it is over"""
    return max(0, (gig - today()).days)
`;

const testing = {
  id: 'testing', title: 'tests with pytest', minutes: 30, bench: 'python',
  blurb: 'programs that check your programs',
  steps: [
    {
      say: `<p>So far these lessons tested your code. Now you write the tests. With <b>pytest</b>, the tool most Python projects use, a test is a function whose name starts with <code>test_</code>, in a file whose name does too:</p>
        <pre>def test_a_short_take():
    assert clock(65) == "1:05"</pre>
        <p><code>assert</code> means: this must be true, stop if it isn't. In a terminal you'd install pytest and type <code>pytest</code>. Here ▶ does it, with a small stand-in that knows the same basics.</p>
        <p>How do you know a test is any good? See it fail. When yours pass, I'll run them again on a few <b>broken</b> versions of <code>times.py</code>. A good set of tests notices each one.</p>`,
      task: 'Test <code>clock</code> from <code>times.py</code>. One test is there already; add the values where a careless version would slip.',
      code: P`
from times import clock

def test_a_minute():
    assert clock(60) == "1:00"
`,
      ...asserts({ files: { 'times.py': TIMES }, broken: [
        [{ 'times.py': TIMES.replace('{seconds % 60:02}', '{seconds % 60}') }, 'leaves out the zero in 7:05'],
        [{ 'times.py': TIMES.replace('return f"{seconds // 60}:{seconds % 60:02}"', 'return f"{seconds // 60 or 1}:{seconds % 60:02}"') }, 'says 1:30 for half a minute'],
        [{ 'times.py': TIMES.replace('return f"{seconds // 60}:{seconds % 60:02}"', 'return f"{seconds // 60}:00"') }, 'always says :00'],
      ] }),
      hints: ['Which numbers are special? Below ten seconds, below one minute, a whole minute, something ordinary.', '<code>clock(425)</code> is "7:05" and <code>clock(30)</code> is "0:30".'],
      solution: P`
from times import clock

def test_a_minute():
    assert clock(60) == "1:00"

def test_zero_in_front():
    assert clock(425) == "7:05"

def test_below_a_minute():
    assert clock(0) == "0:00"
    assert clock(59) == "0:59"
`,
    },
    {
      say: `<p>The other way round. Somebody reported a bug, and the first thing you do is write a test that shows it. Then you repair the code until it passes. The test stays, so the bug can't come back unseen.</p>
        <p>The tests are in <code>test_ramp.py</code>. Run them, and read which one fails and what it got. pytest shows the values on both sides of the <code>==</code>.</p>`,
      task: 'Repair <code>ramp</code> until all the tests pass.',
      code: P`
def ramp(start, end, n):
    """n values in equal steps from start to end"""
    step = (end - start) / (n - 1)
    return [start + step * i for i in range(n - 1)]
`,
      ...passes({ 'test_ramp.py': 'from ramp import ramp\n\ndef test_three_values():\n    assert ramp(0, 10, 3) == [0, 5, 10]\n\ndef test_going_down():\n    assert ramp(4, 0, 5) == [4, 3, 2, 1, 0]\n\ndef test_one_value_is_the_start():\n    assert ramp(3, 9, 1) == [3]\n\ndef test_none():\n    assert ramp(3, 9, 0) == []\n' }, { main: 'ramp.py' }),
      hints: ['The last value is missing: look at the <code>range</code>.', 'With one value there are no steps, and <code>n - 1</code> is 0. Deal with that case first.'],
      solution: P`
def ramp(start, end, n):
    """n values in equal steps from start to end"""
    if n < 2:
        return [start] * n
    step = (end - start) / (n - 1)
    return [start + step * i for i in range(n)]
`,
    },
    {
      say: `<p>Many cases, one test: <b>parametrize</b>. Each row becomes a test of its own, so you see exactly which case fails:</p>
        <pre>@pytest.mark.parametrize("seconds, text", [
    (60, "1:00"),
    (425, "7:05"),
])
def test_clock(seconds, text):
    assert clock(seconds) == text</pre>
        <p>To test that something is refused:</p>
        <pre>with pytest.raises(ValueError):
    to_seconds("3:75")</pre>
        <p>And floats are compared with <code>pytest.approx</code>: <code>assert 0.1 + 0.2 == pytest.approx(0.3)</code>.</p>`,
      task: 'Test <code>to_seconds</code>: at least three good cases with parametrize, and that seconds of 60 or more are refused.',
      code: P`
import pytest
from times import to_seconds

def test_one():
    assert to_seconds("3:32") == 212
`,
      ...asserts({ enough: 4, files: { 'times.py': TIMES }, broken: [
        [{ 'times.py': TIMES.replace('int(minutes) * 60 + int(seconds)', 'int(minutes) * 100 + int(seconds)') }, 'counts a hundred seconds in a minute'],
        [{ 'times.py': TIMES.replace('>= 60', '>= 600') }, 'accepts "3:75"'],
        [{ 'times.py': TIMES.replace('>= 60', '> 60') }, 'accepts "3:60"'],
        [{ 'times.py': TIMES.replace('>= 60', '>= 59') }, 'refuses "3:59"'],
      ] }),
      hints: ['The edge is where mistakes live: "3:59" is right, "3:60" isn\'t.', 'Parametrize works for the refused ones too: a list of bad texts, and <code>with pytest.raises(ValueError):</code> in the test.'],
      solution: P`
import pytest
from times import to_seconds

@pytest.mark.parametrize("text, seconds", [
    ("3:32", 212),
    ("0:00", 0),
    ("3:59", 239),
])
def test_good(text, seconds):
    assert to_seconds(text) == seconds

@pytest.mark.parametrize("text", ["3:60", "3:75"])
def test_refused(text):
    with pytest.raises(ValueError):
        to_seconds(text)
`,
    },
    {
      say: `<p>What several tests need goes in a <b>fixture</b>: a function marked with <code>@pytest.fixture</code>. A test gets it by having a parameter with the same name.</p>
        <pre>@pytest.fixture
def path(tmp_path):
    return tmp_path / "log.txt"

def test_empty(path):
    assert lines(path) == []</pre>
        <p><code>tmp_path</code> is a fixture that comes with pytest: a new, empty folder for each test. That way tests never touch your real files, and never find what another test left behind.</p>`,
      task: 'Test <code>add</code> and <code>lines</code> from <code>log.py</code>: that lines come back in the order they went in, that the second <code>add</code> keeps the first line, and accents too.',
      code: P`
import pytest
from log import add, lines

@pytest.fixture
def path(tmp_path):
    return tmp_path / "log.txt"

def test_empty(path):
    assert lines(path) == []
`,
      ...asserts({ enough: 2, files: { 'log.py': LOG }, broken: [
        [{ 'log.py': LOG.replace('"a", encoding', '"w", encoding') }, 'throws the old lines away at each <code>add</code>'],
        [{ 'log.py': LOG.replace('.splitlines()', '.splitlines()[::-1]') }, 'gives the newest line first'],
        [{ 'log.py': LOG.replace('f.write(line', 'f.write(line.encode("ascii", "ignore").decode()') }, 'loses the é in café'],
        [{ 'log.py': LOG.replace('return []', 'return None') }, 'gives None when there is no file'],
      ] }),
      hints: ['Add two lines, one of them with an accent, and compare the whole list.', 'Keep the test that is there: it guards the empty case.'],
      solution: P`
import pytest
from log import add, lines

@pytest.fixture
def path(tmp_path):
    return tmp_path / "log.txt"

def test_empty(path):
    assert lines(path) == []

def test_keeps_the_order(path):
    add(path, "rain")
    add(path, "café")
    assert lines(path) == ["rain", "café"]
`,
    },
    {
      say: `<p>A test that is right today and wrong tomorrow is worse than none. <code>days_left</code> depends on today's date. For the length of one test, you can put another function in its place, with the fixture <code>monkeypatch</code>:</p>
        <pre>def test_it(monkeypatch):
    monkeypatch.setattr(soon, "today", lambda: date(2031, 4, 1))</pre>
        <p>In the module <code>soon</code>, the name <code>today</code> now means this function. After the test, everything is put back.</p>
        <p>Replace the name <i>where it is looked up</i>: in <code>soon</code>, not where it came from. And use it sparingly. A function that takes the date as an argument needs no trick.</p>`,
      task: 'Pin the date, and test <code>days_left</code>: a gig that is coming, and one that has been.',
      code: P`
from datetime import date
import soon

def test_one():
    assert soon.days_left(date(1999, 1, 1)) == 0
`,
      ...asserts({ enough: 2, files: { 'soon.py': SOON }, broken: [
        [{ 'soon.py': SOON.replace('.days)', '.days + 1)') }, 'counts a day too many'],
        [{ 'soon.py': SOON.replace('max(0, (gig - today()).days)', '(gig - today()).days') }, 'gives negative numbers for gigs that are over'],
        [{ 'soon.py': SOON.replace('(gig - today()).days', 'gig.day - today().day') }, 'looks only at the day of the month, not at the month'],
      ] }),
      hints: ['With today as 1 April 2031, a gig on 4 April is 3 days away.', 'Take one in another month as well: from 1 April to 2 May is 31 days.'],
      solution: P`
from datetime import date
import pytest
import soon

@pytest.fixture
def april(monkeypatch):
    monkeypatch.setattr(soon, "today", lambda: date(2031, 4, 1))

def test_coming(april):
    assert soon.days_left(date(2031, 4, 4)) == 3
    assert soon.days_left(date(2031, 5, 2)) == 31

def test_over(april):
    assert soon.days_left(date(2031, 3, 20)) == 0
`,
    },
    {
      say: `<p>What's worth testing? The things that would hurt if they broke, and the edges: nothing, one, the last, too many, the wrong kind. Not Python itself, and not every small step inside a function. If you rewrite the inside and the result is the same, the tests should stay green.</p>`,
      quiz: { q: 'A function reads a folder of recordings, computes the loudness of each, sorts them and writes a report. It is hard to test. What helps most?', options: ['Use monkeypatch to replace every file operation', 'Split off the parts that only compute, and test those with plain values', 'Test only that it doesn\'t raise an error', 'Skip the tests: the report is easy to check by eye'], answer: 1,
        why: 'A function that takes values and returns values needs no folder and no tricks. What\'s left is a thin layer of reading and writing, which one or two tests with <code>tmp_path</code> can cover.',
        wrong: { 0: 'It can be done. The tests then know every detail of the inside, and break whenever you tidy up.', 2: 'An empty report raises no error either.', 3: 'By eye you check once. It has to be right after the next change as well.' } },
    },
  ],
  outro: 'Watch a test fail before you trust it, and aim for the edges.',
};

const library = {
  id: 'library', title: 'the standard library', minutes: 30, bench: 'python',
  blurb: 'what comes with Python: counting, dates, patterns, other programs, logs',
  steps: [
    {
      say: `<p>Much of what you'd write is already there. The <code>collections</code> module has better versions of things you built yourself:</p>
        <table><tr><td><code>Counter(things)</code></td><td>your <code>tally</code>, with <code>.most_common(3)</code></td></tr>
        <tr><td><code>defaultdict(list)</code></td><td>a dictionary that puts in an empty list when a key is new</td></tr>
        <tr><td><code>deque(maxlen=4)</code></td><td>a row that is quick at both ends; with <code>maxlen</code>, the oldest drops out when a new one comes in</td></tr></table>
        <p>(Say "deck".) A <b>moving average</b> is what makes a level meter calm: each time, the average of the last few readings.</p>`,
      task: 'Write the generator <code>smooth(levels, n)</code>: for each reading, the average of the last <code>n</code> readings, or of as many as there are so far.',
      code: P`
import show
from collections import deque

def smooth(levels, n):
    for level in levels:
        yield level

raw = [0, 8, 1, 9, 2, 8, 0, 9, 1, 8]
calm = list(smooth(raw, 4))
print(calm)
show.lines({"raw": raw, "calm": calm})
`,
      ...ask([['list(smooth([4, 8, 6, 2], 2))', [4, 6, 7, 4]], ['list(smooth([3, 9], 5))', [3, 6], 'At the start there are fewer than n readings: divide by how many there are.'], ['list(smooth([5, 1, 7], 1))', [5, 1, 7]], ['next(iter(smooth(iter([2, 4]), 2)))', 2]]),
      hints: ['Make <code>last = deque(maxlen=n)</code> before the loop, and append each level to it.', '<code>yield sum(last) / len(last)</code>'],
      solution: P`
import show
from collections import deque

def smooth(levels, n):
    last = deque(maxlen=n)
    for level in levels:
        last.append(level)
        yield sum(last) / len(last)

raw = [0, 8, 1, 9, 2, 8, 0, 9, 1, 8]
calm = list(smooth(raw, 4))
print(calm)
show.lines({"raw": raw, "calm": calm})
`,
    },
    {
      say: `<p><code>itertools</code> has the lazy tools: <code>islice(g, 5)</code> (the first five), <code>chain(a, b)</code> (one after the other), <code>product(a, b)</code> (every combination), <code>groupby</code> (runs of things that belong together).</p>
        <p><code>groupby</code> has a trap. It starts a new group each time the key <b>changes</b>. It doesn't gather. Run this and look at Ghent.</p>`,
      task: 'Repair <code>per_city</code> so that every city has all of its gigs. The venues stay in the order they came.',
      code: P`
from itertools import groupby

gigs = [("Ghent", "boiler room"), ("Porto", "cinema"),
        ("Ghent", "garden")]

def city(gig):
    return gig[0]

def per_city(gigs):
    groups = {}
    for name, some in groupby(gigs, key=city):
        groups[name] = [venue for _, venue in some]
    return groups

print(per_city(gigs))
`,
      ...ask([['per_city([("Ghent", "boiler room"), ("Porto", "cinema"), ("Ghent", "garden")])', { Ghent: ['boiler room', 'garden'], Porto: ['cinema'] }, 'Things with the same key have to stand next to each other first.', 'per_city(gigs)'], ['per_city([("b", 2), ("a", 9), ("b", 1)])', { a: [9], b: [2, 1] }, 'Sort by city only. <code>sorted</code> with a key keeps equal ones in their old order.']]),
      hints: ['Sort by the same key that you group by.', '<code>groupby(sorted(gigs, key=city), key=city)</code>. (Or use a <code>defaultdict(list)</code>, which doesn\'t need sorting.)'],
      solution: P`
from itertools import groupby

gigs = [("Ghent", "boiler room"), ("Porto", "cinema"),
        ("Ghent", "garden")]

def city(gig):
    return gig[0]

def per_city(gigs):
    groups = {}
    in_order = sorted(gigs, key=city)
    for name, some in groupby(in_order, key=city):
        groups[name] = [venue for _, venue in some]
    return groups

print(per_city(gigs))
`,
    },
    {
      say: `<p>Dates and times are in <code>datetime</code>. Subtract two and you get a <code>timedelta</code>, a length of time:</p>
        <pre>from datetime import datetime
start = datetime.fromisoformat("2031-04-02T20:30:00+02:00")
(end - start).total_seconds()</pre>
        <p>The <code>+02:00</code> is the distance from <b>UTC</b>, the world's common clock. A datetime that has it is called <b>aware</b>, one without it <b>naive</b>. Naive ones can't tell you which moment they mean, and mixing the two in a subtraction is an error.</p>
        <p>A good habit: store moments in UTC, and turn them into local time when you show them. For "the time in Lisbon", with its summer time, there's <code>zoneinfo.ZoneInfo("Europe/Lisbon")</code>.</p>`,
      task: 'Repair <code>minutes_between</code>. It ignores the offsets: a train leaves at 20:30 (+02:00) and arrives at 21:00 (+01:00), and the trip takes 90 minutes.',
      code: P`
from datetime import datetime

def minutes_between(a, b):
    start = datetime.fromisoformat(a[:19])
    end = datetime.fromisoformat(b[:19])
    return (end - start).seconds // 60

print(minutes_between("2031-04-02T20:30:00+02:00",
                      "2031-04-02T21:00:00+01:00"))
`,
      ...ask([['minutes_between("2031-04-02T20:30:00+02:00", "2031-04-02T21:00:00+01:00")', 90, 'Leave the offset on the text: <code>fromisoformat</code> reads it.', 'the train'], ['minutes_between("2031-04-02T23:00:00+00:00", "2031-04-04T00:00:00+00:00")', 1500, '<code>.seconds</code> is only the part that is left after whole days. <code>.total_seconds()</code> is all of it.', 'a trip of 25 hours'], ['minutes_between("2031-04-02T10:00:00+00:00", "2031-04-02T09:00:00+00:00")', -60, '', 'an hour back']]),
      hints: ['Remove both <code>[:19]</code>.', '<code>(end - start).total_seconds() / 60</code>'],
      solution: P`
from datetime import datetime

def minutes_between(a, b):
    start = datetime.fromisoformat(a)
    end = datetime.fromisoformat(b)
    return (end - start).total_seconds() / 60

print(minutes_between("2031-04-02T20:30:00+02:00",
                      "2031-04-02T21:00:00+01:00"))
`,
    },
    {
      say: `<p>A <b>regular expression</b> describes the shape of a text. The module is <code>re</code>, and it's best written in an <code>r"…"</code> string, where a backslash is just a backslash.</p>
        <table><tr><td><code>\\d</code></td><td>a digit</td></tr><tr><td><code>\\w</code></td><td>a letter, digit or underscore</td></tr>
        <tr><td><code>x+</code> <code>x*</code> <code>x?</code></td><td>one or more, any number, one or none</td></tr>
        <tr><td><code>x{4}</code></td><td>exactly four</td></tr><tr><td><code>[a-z-]</code></td><td>one of these characters</td></tr>
        <tr><td><code>\\.</code></td><td>a real dot (a bare <code>.</code> is any character)</td></tr>
        <tr><td><code>(?P&lt;year&gt;\\d{4})</code></td><td>remember this part, under the name year</td></tr></table>
        <p><code>re.fullmatch(shape, text)</code> gives a match if <b>all</b> of the text fits, and otherwise <code>None</code>. <code>m["year"]</code> is a remembered part. <code>re.search</code> looks for the shape anywhere in the text.</p>`,
      task: 'Write <code>parse(name)</code>: "2031-04-02_river-north_03.wav" gives a dictionary with <code>date</code> "2031-04-02", <code>place</code> "river-north" and <code>take</code>, the number 3. A name of another shape gives <code>None</code>.',
      code: P`
import re

SHAPE = r"(?P<date>\d{4})_(?P<place>.+)"

def parse(name):
    m = re.search(SHAPE, name)
    return m

print(parse("2031-04-02_river-north_03.wav"))
print(parse("notes.txt"))
`,
      ...ask([['parse("2031-04-02_river-north_03.wav")', { date: '2031-04-02', place: 'river-north', take: 3 }], ['parse("2031-11-30_attic_12.wav")', { date: '2031-11-30', place: 'attic', take: 12 }], ['parse("notes.txt")', null], ['parse("2031-04-02_attic_12.wav.bak")', null, 'Nothing may come after .wav: use <code>fullmatch</code>.'], ['parse("2031-04-02_attic_12xwav")', null, 'A bare dot fits any character. Write <code>\\.</code>.']]),
      hints: ['The date: <code>\\d{4}-\\d\\d-\\d\\d</code>. The end: <code>_(?P&lt;take&gt;\\d+)\\.wav</code>.', 'Return <code>None</code> if there is no match. <code>m.groupdict()</code> gives all named parts as text, so only <code>take</code> still has to become an int.'],
      solution: P`
import re

SHAPE = (r"(?P<date>\d{4}-\d\d-\d\d)_"
         r"(?P<place>.+)_(?P<take>\d+)\.wav")

def parse(name):
    m = re.fullmatch(SHAPE, name)
    if m is None:
        return None
    return {**m.groupdict(), "take": int(m["take"])}

print(parse("2031-04-02_river-north_03.wav"))
print(parse("notes.txt"))
`,
    },
    {
      say: `<p>Python is good glue: it can run any program you'd run in the terminal, and read what it says.</p>
        <pre>r = subprocess.run(["ls", "-l", folder],
                   capture_output=True, text=True, check=True)
r.stdout</pre>
        <p>Give the command as a <b>list</b>: the program, then each argument. <code>check=True</code> raises an error when the program reports failure. With <code>shell=True</code> and one long text, a file called <code>my takes; rm -rf x</code> would be read as two
        commands. With a list it's just an odd name.</p>
        <p>To stay on this computer's own tools, the program here is Python itself (<code>sys.executable</code>), running <code>loud.py</code>.</p>`,
      task: 'Repair <code>loud(text)</code>: it breaks as soon as there is a space or a quote in the text. Return what the program printed, without the line ending.',
      code: P`
import subprocess
import sys

def loud(text):
    command = f'"{sys.executable}" loud.py {text}'
    r = subprocess.run(command, shell=True,
                       capture_output=True, text=True)
    return r.stdout

print(loud("rain"))
print(loud("rain on tin"))
`,
      ...ask([['loud("rain")', 'RAIN!', 'Use <code>.strip()</code> to take the line ending off.'], ['loud("rain on tin")', 'RAIN ON TIN!', 'Each thing in the list is one argument, spaces and all.'], ['loud("it\'s; echo hi")', "IT'S; ECHO HI!", 'No shell, no surprises: pass a list and leave out <code>shell=True</code>.']], { files: { 'loud.py': 'import sys\nif len(sys.argv) != 2:\n    sys.exit("loud.py wants exactly one argument")\nprint(sys.argv[1].upper() + "!")\n' } }),
      hints: ['<code>[sys.executable, "loud.py", text]</code>', 'Add <code>check=True</code>, so that a failure isn\'t silent.'],
      solution: P`
import subprocess
import sys

def loud(text):
    r = subprocess.run([sys.executable, "loud.py", text],
                       capture_output=True, text=True, check=True)
    return r.stdout.strip()

print(loud("rain"))
print(loud("rain on tin"))
`,
    },
    {
      say: `<p>For a program that runs on its own, <code>print</code> isn't enough: you want the time, how serious it is, and a way to turn the chatter off. That is <code>logging</code>:</p>
        <pre>import logging
log = logging.getLogger("recorder")
log.debug("…")   log.info("…")   log.warning("…")   log.error("…")</pre>
        <p>They run from chatty to serious. The <i>program</i> decides once what is shown: <code>logging.basicConfig(level=logging.INFO)</code>. A module only makes a logger and uses it. Without any setup, only warnings and worse appear. They go to <b>stderr</b>, the second output channel
        every program has, so they don't mix with the results.</p>
        <p>Inside an <code>except</code>, <code>log.exception("…")</code> adds the traceback.</p>`,
      task: 'In <code>check(levels)</code>, log a <b>warning</b> for each level above 0, with the level in its message, and an <b>info</b> with the number of levels at the end. It should no longer print.',
      code: P`
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("meter")

def check(levels):
    for level in levels:
        if level > 0:
            print("clipped at", level)
    print("done")

check([-12, 3, -4, 1])
`,
      ...ask([['_logs([-12, 3, -4, 1])', v => {
        const w = v[0].filter(x => x[0] === 'WARNING'), i = v[0].filter(x => x[0] === 'INFO');
        if (v[1].trim()) return `<code>check</code> still prints: use the logger.`;
        if (w.length !== 2) return `Two of the four levels are above 0, and I count ${w.length} warnings.`;
        if (!/\b3\b/.test(w[0][1]) || !/\b1\b/.test(w[1][1])) return 'Put the level in the message of the warning.';
        if (i.length !== 1) return `There should be one info message at the end; I count ${i.length}.`;
        return /\b4\b/.test(i[0][1]) ? true : 'Put the number of levels (4) in the info message.';
      }]], { setup: 'def _logs(levels):\n    import io, contextlib\n    got = []\n    class H(logging.Handler):\n        def emit(self, r): got.append([r.levelname, r.getMessage()])\n    h = H(); root = logging.getLogger(); root.addHandler(h)\n    o = io.StringIO()\n    with contextlib.redirect_stdout(o): check(levels)\n    root.removeHandler(h)\n    return [got, o.getvalue()]' }),
      hints: ['<code>log.warning(f"clipped at {level}")</code>. You\'ll often see <code>log.warning("clipped at %s", level)</code>, which only builds the text if it is shown.', 'After the loop: <code>log.info(…)</code> with <code>len(levels)</code>.'],
      solution: P`
import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("meter")

def check(levels):
    for level in levels:
        if level > 0:
            log.warning("clipped at %s", level)
    log.info("%s levels checked", len(levels))

check([-12, 3, -4, 1])
`,
    },
    {
      say: `<p>There is a whole database in Python too: <code>sqlite3</code>. It keeps tables in a single file, answers questions about them in a language called SQL, and never leaves the file half written. Later on the path there's a module about databases.</p>
        <p>And there's <code>pickle</code>, which stores nearly any Python object. Never open a pickle from somebody else: loading one can run any code its maker put in.</p>`,
      quiz: { q: 'You have 300,000 field recordings with a place, date and tags. A program must find "rain, in April" quickly, and add new ones every day. How do you store the list?', options: ['One JSON file', 'A CSV file', 'A pickle of a list of dictionaries', 'A SQLite file'], answer: 3,
        why: 'It finds rows without reading all of them, and adds one without rewriting the rest. JSON stays the better choice for settings and small lists, where you want to look inside with an editor.',
        wrong: { 0: 'It works for a few hundred. Here every new recording means writing all 300,000 again.', 1: 'Adding a line is easy. Finding means reading everything, and changing one row means a new file.', 2: 'You have to load all of it before you can ask anything. And nothing but Python can read it.' } },
    },
  ],
  outro: 'Before writing something general, look whether it comes with Python. Then programs can go deeper.',
};

export default [hints, testing, library];
