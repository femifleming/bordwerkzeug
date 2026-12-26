// python, chapter 3: decorators and context managers, concurrency, speed, and the capstone.
import { P, ask, asserts, passes, TRY } from './lib.js';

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

const wrappers = {
  id: 'wrappers', title: 'decorators and context managers', minutes: 28, bench: 'python',
  chapter: 'going deep', chapterNote: 'functions around functions, doing several things at once, speed, and a complete tool',
  blurb: 'what @ really does, and your own with',
  steps: [
    {
      say: `<p>A function made inside another function remembers the names around it, even after the outer one has returned. That is a <b>closure</b>:</p>
        <pre>def scaler(gain):
    def scale(x):
        return x * gain      # gain is remembered
    return scale

half = scaler(0.5)
half(8)                      # 4.0</pre>
        <p>If the inner function wants to give an outer name a new value, it has to say so with <code>nonlocal count</code>. Changing a list or a deque in place needs nothing.</p>
        <p>An echo starts with a <b>delay line</b>: put a sample in, and get out the one from <code>n</code> samples ago.</p>`,
      task: 'Write <code>delay(n)</code>. It returns a function that takes a sample and gives back the one it got <code>n</code> calls earlier, or 0 if there wasn\'t one yet. Two delay lines must not disturb each other.',
      code: P`
def delay(n):
    def step(x):
        return x
    return step

line = delay(2)
print([line(x) for x in [5, 6, 7, 8]])
`,
      ...ask([['_feed([(2, [5, 6, 7, 8])])', [[0, 0, 5, 6]], '', 'delay(2), fed with 5, 6, 7, 8'], ['_feed([(1, [1, 2, 3]), (3, [4, 5, 6, 7])])', [[0, 1, 2], [0, 0, 0, 4]], 'Make the memory inside <code>delay</code>, so each line has its own.', 'two delay lines'], ['_mixed()', [0, 0, 1, 2], '', 'two delay(1) lines, used in turns']],
        { setup: 'def _feed(jobs):\n    out = []\n    for n, xs in jobs:\n        d = delay(n)\n        out.append([d(x) for x in xs])\n    return out\ndef _mixed():\n    a, b = delay(1), delay(1)\n    return [a(1), b(2), a(3), b(4)]' }),
      hints: ['Keep the samples that are still inside in a list, which starts as <code>[0] * n</code>.', 'Each step: append the new one, and return <code>pop(0)</code>. (A <code>deque</code> with <code>popleft()</code> does that faster.)'],
      solution: P`
from collections import deque

def delay(n):
    inside = deque([0] * n)
    def step(x):
        inside.append(x)
        return inside.popleft()
    return step

line = delay(2)
print([line(x) for x in [5, 6, 7, 8]])
`,
    },
    {
      say: `<p>A <b>decorator</b> takes a function and returns another one to put in its place. The <code>@</code> is only a short way to write it:</p>
        <pre>@logged
def play(name): ...

# is the same as
def play(name): ...
play = logged(play)</pre>
        <p>The replacement usually does something extra and then calls the original. To fit around any function, it passes on whatever it gets: <code>*args, **kwargs</code>.</p>`,
      task: 'Finish <code>logged</code>: each call adds the function\'s name (<code>f.__name__</code>) to <code>calls</code>, then does what the function always did, arguments and answer included.',
      code: P`
calls = []

def logged(f):
    return f

@logged
def hz(note, a4=440):
    return a4 * 2 ** ((note - 69) / 12)

print(hz(69))
print(hz(57, a4=442))
print(calls)
`,
      ...ask([['calls', ['hz', 'hz'], 'The program calls hz twice.'], ['hz(69)', 440, 'The wrapper has to return what the function returned.'], ['hz(57, a4=442)', 221], ['_other()', [7, 'add'], '', 'another function, logged']], { setup: 'def _other():\n    @logged\n    def add(a, b=0): return a + b\n    calls.clear()\n    return [add(3, b=4), calls[-1]]' }),
      hints: ['Inside <code>logged</code>: <code>def wrapper(*args, **kwargs):</code>, and at the end <code>return wrapper</code> without brackets.', 'In the wrapper: append, then <code>return f(*args, **kwargs)</code>.'],
      solution: P`
calls = []

def logged(f):
    def wrapper(*args, **kwargs):
        calls.append(f.__name__)
        return f(*args, **kwargs)
    return wrapper

@logged
def hz(note, a4=440):
    return a4 * 2 ** ((note - 69) / 12)

print(hz(69))
print(hz(57, a4=442))
print(calls)
`,
    },
    {
      say: `<p>Two things go wrong in nearly everyone's first decorators, and both are in here. The answer gets lost. And the decorated function has forgotten who it is: its name is now <code>wrapper</code>, its docstring is gone, and <code>help</code> and tracebacks show the
        wrong thing.</p>
        <p><code>functools.wraps(f)</code>, placed on the wrapper, copies the name and the docstring over from <code>f</code>.</p>`,
      task: 'Repair both.',
      code: P`
import functools
import time

def timed(f):
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        f(*args, **kwargs)
        print(f"took {time.perf_counter() - start:.4f} s")
    return wrapper

@timed
def peak(levels):
    """the highest level"""
    return max(levels)

print(peak([-18, -6, -23]))
print(peak.__name__, "/", peak.__doc__)
`,
      ...ask([['peak([-18, -6, -23])', -6, 'Keep the answer while you look at the clock, and return it at the end.'], ['peak.__name__', 'peak', 'Put <code>@functools.wraps(f)</code> above the wrapper.'], ['peak.__doc__', 'the highest level']]),
      hints: ['<code>answer = f(*args, **kwargs)</code>, and later <code>return answer</code>.'],
      solution: P`
import functools
import time

def timed(f):
    @functools.wraps(f)
    def wrapper(*args, **kwargs):
        start = time.perf_counter()
        answer = f(*args, **kwargs)
        print(f"took {time.perf_counter() - start:.4f} s")
        return answer
    return wrapper

@timed
def peak(levels):
    """the highest level"""
    return max(levels)

print(peak([-18, -6, -23]))
print(peak.__name__, "/", peak.__doc__)
`,
    },
    {
      say: `<p><code>@retry(3)</code> has brackets, so it is called first, and what <i>that</i> returns is the decorator. So there are three layers: a function that takes the settings, returning a function that takes <code>f</code>, returning the wrapper.</p>
        <p>Trying again suits things that fail now and then, like a network. It suits nothing that fails for a reason: a wrong password stays wrong. So say which error you mean. (In real use you'd also wait a little longer before each new attempt.)</p>`,
      task: 'Write <code>retry(times, on)</code>: call the function at most <code>times</code> times, as long as it raises the error <code>on</code>. If the last attempt fails too, that error comes out. Other errors come out at once.',
      code: P`
import functools

def retry(times, on):
    def decorate(f):
        @functools.wraps(f)
        def wrapper(*args, **kwargs):
            return f(*args, **kwargs)
        return wrapper
    return decorate

tries = 0

@retry(3, on=OSError)
def fetch():
    global tries
    tries += 1
    if tries < 3:
        raise OSError("no answer")
    return "rain.wav"

print(fetch(), "after", tries, "tries")
`,
      ...ask([['_run(3, 2, OSError)', ['no error', 'ok', 3], '', 'retry(3) on a function that fails twice'], ['_run(3, 9, OSError)', ['OSError', 'no', 3], 'After the last attempt, let the error out.', 'retry(3) on a function that always fails'], ['_run(5, 0, OSError)', ['no error', 'ok', 1], 'It worked the first time, so once is enough.', 'retry(5) on a function that works'], ['_run(3, 9, KeyError)[2]', 1, 'That was a KeyError, not an OSError. Trying again is no help there.', 'attempts when the error is another one']],
        { setup: TRY + 'def _run(times, bad, kind):\n    n = [0]\n    @retry(times, on=OSError)\n    def f():\n        n[0] += 1\n        if n[0] <= bad: raise kind("no")\n        return "ok"\n    k, v = _try(f)\n    return [k, v.strip("\'"), n[0]]' }),
      hints: ['A loop over the attempts, with <code>try</code> / <code>except on:</code> inside it. A successful call returns straight out of the loop.', 'In the <code>except</code>: if this was the last attempt, a bare <code>raise</code> sends the same error on.'],
      solution: P`
import functools

def retry(times, on):
    def decorate(f):
        @functools.wraps(f)
        def wrapper(*args, **kwargs):
            for attempt in range(1, times + 1):
                try:
                    return f(*args, **kwargs)
                except on:
                    if attempt == times:
                        raise
        return wrapper
    return decorate

tries = 0

@retry(3, on=OSError)
def fetch():
    global tries
    tries += 1
    if tries < 3:
        raise OSError("no answer")
    return "rain.wav"

print(fetch(), "after", tries, "tries")
`,
    },
    {
      say: `<p><code>with</code> isn't only for files. Any object with the methods <code>__enter__</code> and <code>__exit__</code> works, and is called a <b>context manager</b>. The short way to make one is a generator:</p>
        <pre>from contextlib import contextmanager

@contextmanager
def something():
    prepare()
    yield              # here the with block runs
    clean_up()</pre>
        <p>If the block raises an error, it comes out at the <code>yield</code>. Without a <code>try</code>/<code>finally</code> around it, the last line is never reached. That is the bug below.</p>`,
      task: 'Repair <code>powered</code>, so the device is switched off even when the block fails, and the error still comes out.',
      code: P`
from contextlib import contextmanager
import device

@contextmanager
def powered():
    device.on()
    yield device
    device.off()

try:
    with powered() as d:
        d.play("rain")
        d.play("broken")
except OSError as e:
    print("stopped:", e)
print(device.log)
`,
      ...ask([['_run("broken")', ['OSError', ['on', 'broken?', 'off']], '', 'a block that fails'], ['_run("rain")', ['no error', ['on', 'rain', 'off']], '', 'a block that works']], { files: { 'device.py': DEVICE }, setup: TRY + 'def _run(n):\n    device.log.clear()\n    def go():\n        with powered() as d:\n            if n == "broken": device.log.append("broken?")\n            d.play(n)\n    return [_try(go)[0], list(device.log)]' }),
      hints: ['<code>try:</code> around the <code>yield</code>, and the switching off in <code>finally:</code>.'],
      solution: P`
from contextlib import contextmanager
import device

@contextmanager
def powered():
    device.on()
    try:
        yield device
    finally:
        device.off()

try:
    with powered() as d:
        d.play("rain")
        d.play("broken")
except OSError as e:
    print("stopped:", e)
print(device.log)
`,
    },
    {
      say: `<p>You'll meet a few ready-made decorators everywhere: <code>@property</code>, <code>@dataclass</code>, <code>@staticmethod</code> (a function in a class that needs no <code>self</code>), <code>@classmethod</code> (gets the class, often for a second way to make an object, like <code>datetime.fromisoformat</code>), and
        <code>@functools.lru_cache</code>, which remembers the answers: called again with the same arguments, the function isn't run.</p>`,
      quiz: { q: 'On which of these functions is <code>@lru_cache</code> a mistake?', options: ['<code>hz(note)</code>, which computes a frequency', '<code>load_gigs(path)</code>, which reads a file that changes during the day', '<code>window(n)</code>, which computes a tuple of <code>n</code> numbers, always the same for one <code>n</code>', '<code>slug(title)</code>, which cleans up a title'], answer: 1,
        why: 'The path stays the same, so you\'d keep getting this morning\'s gigs. A cache suits functions whose answer depends on nothing but their arguments.',
        wrong: { 0: 'The same note always has the same frequency. It may not gain you much, but it\'s correct.', 2: 'A good use: slow to compute, and always the same. A tuple can\'t be changed by a caller either. With a list, everyone would share the same one.', 3: 'The same title always gives the same answer.' } },
    },
  ],
  outro: 'A decorator is a function around a function, and with is a finally that you can\'t forget.',
};

const NET = `# stands in for a slow server: every answer takes a moment
import threading, time
now = peak = 0
_lock = threading.Lock()

def fetch(name):
    global now, peak
    with _lock:
        now += 1
        peak = max(peak, now)
    time.sleep(0.06)
    with _lock:
        now -= 1
    return name + ".wav"
`;
const ANET = `# stands in for a slow server: every answer takes a moment
import asyncio
now = peak = 0

async def fetch(name):
    global now, peak
    now += 1
    peak = max(peak, now)
    await asyncio.sleep(0.05)
    now -= 1
    return name + ".wav"
`;

const waiting = {
  id: 'waiting', title: 'several things at once', minutes: 34, bench: 'python',
  blurb: 'threads, processes, asyncio, and which one when',
  steps: [
    {
      say: `<p>There are two reasons a program is slow: it is <b>waiting</b> (for a server, a disk, another program) or it is <b>computing</b>. For each there's a different cure, so ask that first.</p>
        <p>For waiting, one cure is <b>threads</b>: several lines of work within one program. A pool of them does the bookkeeping:</p>
        <pre>from concurrent.futures import ThreadPoolExecutor

with ThreadPoolExecutor(max_workers=8) as pool:
    answers = list(pool.map(f, things))</pre>
        <p><code>pool.map</code> calls <code>f</code> on each thing, several at a time, and gives the answers in the order of the things. The <code>with</code> waits until all are done.</p>
        <p><code>net.py</code> stands in for a slow server, and counts how many requests were under way at the same time.</p>`,
      task: 'Fetch all the names with a pool, so that several are under way at once.',
      code: P`
import time
import net

names = ["rain", "attic", "harbour", "train",
         "cellar", "garden", "tin", "wind"]

start = time.perf_counter()
answers = [net.fetch(name) for name in names]

print(answers)
print(f"{time.perf_counter() - start:.2f} s,",
      net.peak, "at once")
`,
      ...ask([['answers', ['rain', 'attic', 'harbour', 'train', 'cellar', 'garden', 'tin', 'wind'].map(n => n + '.wav'), 'All eight, in the order of the names.'], ['net.peak', v => v >= 2 ? true : 'There was never more than one request under way. Is <code>net.fetch</code> called by the pool, or by you?']], { files: { 'net.py': NET } }),
      hints: ['Hand the function over without calling it: <code>pool.map(net.fetch, names)</code>.', 'Make a list of it inside the <code>with</code> block.'],
      solution: P`
import time
from concurrent.futures import ThreadPoolExecutor
import net

names = ["rain", "attic", "harbour", "train",
         "cellar", "garden", "tin", "wind"]

start = time.perf_counter()
with ThreadPoolExecutor(max_workers=8) as pool:
    answers = list(pool.map(net.fetch, names))

print(answers)
print(f"{time.perf_counter() - start:.2f} s,",
      net.peak, "at once")
`,
    },
    {
      say: `<p>Threads share all of the program's data, and Python may switch between them at almost any moment. Here eight threads each count five visitors, and the total should be 40.</p>
        <p>One thread reads 7. Before it writes 8, another has read 7 as well. Both write 8, and a visitor is gone. That is a <b>race condition</b>. In real programs it happens once in a thousand times, so you won't see it while testing. The short sleep here makes it happen
        every time.</p>
        <p>A <b>lock</b> lets one thread in at a time: <code>lock = threading.Lock()</code>, and then <code>with lock:</code> around everything from the reading up to and including the writing.</p>`,
      task: 'Repair <code>visit</code> with a lock. Leave the sleep: it stands for work that takes a moment.',
      code: P`
import threading
import time

count = 0

def visit():
    global count
    seen = count
    time.sleep(0.001)
    count = seen + 1

def door():
    for _ in range(5):
        visit()

doors = [threading.Thread(target=door) for _ in range(8)]
for d in doors:
    d.start()
for d in doors:
    d.join()          # wait until it is done
print("visitors:", count)
`,
      ...ask([['count', 40, 'Reading and writing must be inside the same <code>with lock:</code>. And there must be one lock for all, not a new one in each call.'], ['_again()', 24, '', 'three visits in each of eight other threads']], { setup: 'def _again():\n    global count\n    count = 0\n    def go():\n        for _ in range(3): visit()\n    ts = [threading.Thread(target=go) for _ in range(8)]\n    for t in ts: t.start()\n    for t in ts: t.join()\n    return count' }),
      hints: ['Make the lock once, next to <code>count = 0</code>.', 'The three lines after <code>global</code> all go inside <code>with lock:</code>.'],
      solution: P`
import threading
import time

count = 0
lock = threading.Lock()

def visit():
    global count
    with lock:
        seen = count
        time.sleep(0.001)
        count = seen + 1

def door():
    for _ in range(5):
        visit()

doors = [threading.Thread(target=door) for _ in range(8)]
for d in doors:
    d.start()
for d in doors:
    d.join()          # wait until it is done
print("visitors:", count)
`,
    },
    {
      say: `<p>Now computing. In ordinary Python, only one thread at a time runs Python code: whoever holds the <b>GIL</b>, the global interpreter lock. A thread that waits lets go of it, so threads help with waiting. Eight threads that compute take turns, and are no faster than one.</p>
        <p>The cure is <b>processes</b>: several Pythons, each with its own GIL and its own memory, spread over the cores of the computer. <code>ProcessPoolExecutor</code> works like the thread pool. The price: starting one takes time, and everything that goes in or out is copied across.</p>
        <p>Each new process may import your file again. So the part that starts them <b>must</b> be under <code>if __name__ == "__main__":</code>, or they'd go on starting each other.</p>
        <p class="aside">There is also a build of Python without the GIL, called free-threaded. It was an experiment in 3.13 and is officially supported since 3.14, but you have to choose it: the ordinary download still has the GIL (as of 2026).</p>`,
      task: 'Have the energies computed in other processes. <code>os.getpid()</code> is the number of the process that did the work: none of them should be the main one.',
      code: P`
import math
import os
from concurrent.futures import ProcessPoolExecutor

def energy(hz):
    """add up the squares of 20000 samples"""
    total = sum(math.sin(i * hz / 7000) ** 2
                for i in range(20000))
    return round(total), os.getpid()

if __name__ == "__main__":
    results = [energy(hz) for hz in (110, 220, 440)]
    main = os.getpid()
    for total, who in results:
        where = "here" if who == main else "elsewhere"
        print(total, "computed", where)
`,
      ...ask([['[r[0] for r in results]', v => Array.isArray(v) && v.length === 3 && v.every((x, i) => same3(x, i)) ? true : 'The three energies should stay what they were.', '', 'the energies'], ['main in [r[1] for r in results]', false, 'At least one was still computed by the main process.', 'is the main process among the workers']], { seconds: 20 }),
      hints: ['<code>with ProcessPoolExecutor(max_workers=2) as pool:</code>, then <code>pool.map</code> as with threads.', '<code>results = list(pool.map(energy, (110, 220, 440)))</code>'],
      solution: P`
import math
import os
from concurrent.futures import ProcessPoolExecutor

def energy(hz):
    """add up the squares of 20000 samples"""
    total = sum(math.sin(i * hz / 7000) ** 2
                for i in range(20000))
    return round(total), os.getpid()

if __name__ == "__main__":
    with ProcessPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(energy, (110, 220, 440)))
    main = os.getpid()
    for total, who in results:
        where = "here" if who == main else "elsewhere"
        print(total, "computed", where)
`,
    },
    {
      say: `<p>Back to waiting, with thousands of things at once. A thread for each gets heavy. <b>asyncio</b> uses a single thread, and functions that say themselves when they're waiting. It is JavaScript's <code>async</code> and <code>await</code>, with nearly the same words:</p>
        <pre>async def main():
    a = await fetch("rain")               # one, then
    b = await fetch("attic")              # the other
    both = await asyncio.gather(          # together
        fetch("rain"), fetch("attic"))

asyncio.run(main())</pre>
        <p>One difference: in JavaScript, calling an async function starts it. In Python it only makes a <b>coroutine</b>, a plan that does nothing until it is awaited or handed to <code>gather</code>. Forget the <code>await</code> and you get a warning, "was never awaited".</p>
        <p class="aside">From Python 3.11, <code>async with asyncio.TaskGroup() as tg:</code> does the same more strictly: when one task fails, the others are cancelled.</p>`,
      task: 'Write <code>fetch_all(names)</code> so that all the requests wait together. It returns the answers in the order of the names.',
      code: P`
import asyncio
import net

async def fetch_all(names):
    answers = []
    for name in names:
        answers.append(await net.fetch(name))
    return answers

names = ["rain", "attic", "harbour", "train"]
print(asyncio.run(fetch_all(names)))
print(net.peak, "at once")
`,
      ...ask([['asyncio.run(fetch_all(["b", "a", "c"]))', ['b.wav', 'a.wav', 'c.wav']], ['asyncio.run(fetch_all([]))', []], ['_peak()', 6, 'They still wait one after the other, or in part.', 'requests under way at once, for six names']], { files: { 'net.py': ANET }, setup: 'def _peak():\n    net.now = net.peak = 0\n    asyncio.run(fetch_all("abcdef"))\n    return net.peak' }),
      hints: ['<code>gather</code> takes separate arguments. A star spreads a list: <code>asyncio.gather(*things)</code>.', '<code>return list(await asyncio.gather(*[net.fetch(n) for n in names]))</code>'],
      solution: P`
import asyncio
import net

async def fetch_all(names):
    jobs = [net.fetch(name) for name in names]
    return list(await asyncio.gather(*jobs))

names = ["rain", "attic", "harbour", "train"]
print(asyncio.run(fetch_all(names)))
print(net.peak, "at once")
`,
    },
    {
      say: `<p>Asyncio has one thread, and only an <code>await</code> lets others have a turn. One ordinary function that takes long, and <b>everything</b> stands still: every connection, every timer. It's the most common asyncio mistake, and there is no error message.</p>
        <p>Here <code>convert</code> is such a function: it blocks while it works, and you can't change it. <code>await asyncio.to_thread(f, x)</code> runs <code>f(x)</code> in a thread, and lets the others go on meanwhile.</p>`,
      task: 'Repair <code>one</code>. All the jobs should have started before the first one ends.',
      code: P`
import asyncio
import time

log = []

def convert(name):          # someone else's code
    time.sleep(0.05)
    return name + ".flac"

async def one(name):
    log.append("start " + name)
    result = convert(name)
    log.append("end " + name)
    return result

async def main(names):
    jobs = [one(name) for name in names]
    return list(await asyncio.gather(*jobs))

print(asyncio.run(main(["rain", "attic", "wind"])))
print(log)
`,
      ...ask([['_run()', v => v[0].join() !== 'a.flac,b.flac,c.flac' ? 'The results should still be a.flac, b.flac and c.flac for a, b and c.' : v[1].slice(0, 3).every(x => x.startsWith('start')) ? true : `The log says: ${v[1].join(', ')}. The first job ends before the next one starts, so something still blocks.`]], { setup: 'def _run():\n    log.clear()\n    r = asyncio.run(main(["a", "b", "c"]))\n    return [r, list(log)]' }),
      hints: ['Only the line with <code>convert(name)</code> has to change.', '<code>await asyncio.to_thread(convert, name)</code>: the function and its argument, separately.'],
      solution: P`
import asyncio
import time

log = []

def convert(name):          # someone else's code
    time.sleep(0.05)
    return name + ".flac"

async def one(name):
    log.append("start " + name)
    result = await asyncio.to_thread(convert, name)
    log.append("end " + name)
    return result

async def main(names):
    jobs = [one(name) for name in names]
    return list(await asyncio.gather(*jobs))

print(asyncio.run(main(["rain", "attic", "wind"])))
print(log)
`,
    },
    {
      say: `<p>Everything at once isn't always polite. A server that gets a thousand requests from you in one second may shut you out. A <b>semaphore</b> is a lock with several places:</p>
        <pre>gate = asyncio.Semaphore(3)
async with gate:           # at most three in here
    ...</pre>
        <p>And never wait forever: <code>await asyncio.wait_for(job, timeout=10)</code> gives up after ten seconds, with a <code>TimeoutError</code> (in Python 3.9 and 3.10 it is <code>asyncio.TimeoutError</code>). If one failure shouldn't throw away the other answers, <code>gather(…, return_exceptions=True)</code> puts the errors among the
        results.</p>`,
      task: 'Write <code>fetch_all(names, most)</code>: all the answers in order, with never more than <code>most</code> requests under way.',
      code: P`
import asyncio
import net

async def fetch_all(names, most):
    jobs = [net.fetch(name) for name in names]
    return list(await asyncio.gather(*jobs))

print(asyncio.run(fetch_all("abcdefgh", 3)))
print(net.peak, "at once")
`,
      ...ask([['_run(3)', [[...'abcdefgh'].map(c => c + '.wav'), 3], 'It should use all three places, and no more.', 'the answers, and how many were under way, with most=3'], ['_run(1)[1]', 1, '', 'under way at once with most=1'], ['_run(5)[1]', 5, '', 'under way at once with most=5']], { files: { 'net.py': ANET }, setup: 'def _run(m):\n    net.now = net.peak = 0\n    r = asyncio.run(fetch_all("abcdefgh", m))\n    return [r, net.peak]' }),
      hints: ['You need a small async function around <code>net.fetch</code> that goes through the gate first.', 'Make one semaphore in <code>fetch_all</code>, and define <code>async def one(name):</code> below it. It remembers the gate, as closures do.'],
      solution: P`
import asyncio
import net

async def fetch_all(names, most):
    gate = asyncio.Semaphore(most)

    async def one(name):
        async with gate:
            return await net.fetch(name)

    return list(await asyncio.gather(*map(one, names)))

print(asyncio.run(fetch_all("abcdefgh", 3)))
print(net.peak, "at once")
`,
    },
    {
      say: `<table><tr><th>what takes the time</th><th>what helps</th></tr>
        <tr><td>waiting, for a handful of things, with ordinary libraries</td><td>threads</td></tr>
        <tr><td>waiting, for very many things, with async libraries</td><td>asyncio</td></tr>
        <tr><td>computing, in Python code</td><td>processes</td></tr>
        <tr><td>not enough to matter</td><td>nothing: one after the other is the easiest to get right</td></tr></table>`,
      quiz: { q: 'You have 400 recordings. For each, your own Python code computes a loudness curve, about 2 seconds of pure calculation. The computer has 8 cores. What do you use?', options: ['A pool of 400 threads', 'asyncio with <code>gather</code>', 'A process pool', 'asyncio, with <code>to_thread</code> around the calculation'], answer: 2,
        why: 'It is all computing, so every core needs a Python of its own. Passing in file names costs next to nothing, and 13 minutes become about 2.',
        wrong: { 0: 'They would take turns at the GIL. In total it takes just as long.', 1: 'Nothing in the calculation awaits, so the jobs simply run one after the other.', 3: 'Then the program stays responsive, but the threads still share one GIL.' } },
    },
  ],
  outro: 'Waiting or computing? Answer that, and the rest follows.',
};
function same3(x, i) { return x === [10010, 9997, 9999][i] || (Math.abs(x - 10000) < 60); }

const speed = {
  id: 'speed', title: 'speed', minutes: 28, bench: 'python',
  blurb: 'measure first, find the slow part, and know when to stop',
  steps: [
    {
      say: `<p>People guess badly at what is slow, so measure. <code>time.perf_counter()</code> is a precise clock: read it before and after.</p>
        <p>One measurement says little, because the computer is doing other things as well. Those can only make it slower. So run it several times and keep the <b>fastest</b>: that is closest to what your code itself needs.</p>
        <p>In the terminal there's a tool for tiny pieces of code: <code>python3 -m timeit "sum(range(1000))"</code>.</p>`,
      task: 'Write <code>fastest(f, times)</code>: call <code>f()</code> that many times and return the shortest duration in seconds.',
      code: P`
import time

def fastest(f, times):
    start = time.perf_counter()
    f()
    return time.perf_counter() - start

def work():
    return sorted(range(50000), key=lambda n: -n)

print(f"{fastest(work, 5) * 1000:.2f} ms")
`,
      ...ask([['_naps()', v => {
        // how long each call really took: a busy computer stretches a sleep
        const [got, calls, took] = v, [low, next] = [...took].sort((a, b) => a - b);
        if (calls !== 3) return `With <code>times=3</code>, <code>f</code> was called ${calls} times.`;
        return got > low - 0.005 && got < (low + next) / 2 ? true : `I gave it a function that took ${took.map(t => t.toFixed(3)).join(', then ')} seconds. Your answer was ${Number(got).toFixed(3)}, and the fastest was ${low.toFixed(3)}.`;
      }]], { setup: 'def _naps():\n    import time as _t\n    d = [0.12, 0.04, 0.09]\n    took = []\n    def f():\n        s = _t.perf_counter()\n        _t.sleep(d[len(took) % 3])\n        took.append(_t.perf_counter() - s)\n    return [fastest(f, 3), len(took), took]' }),
      hints: ['Do the two clock lines in a loop, and collect the durations in a list.', '<code>return min(durations)</code>'],
      solution: P`
import time

def fastest(f, times):
    durations = []
    for _ in range(times):
        start = time.perf_counter()
        f()
        durations.append(time.perf_counter() - start)
    return min(durations)

def work():
    return sorted(range(50000), key=lambda n: -n)

print(f"{fastest(work, 5) * 1000:.2f} ms")
`,
    },
    {
      say: `<p>For a whole program, a <b>profiler</b> notes how much time each function takes. Python has <code>cProfile</code>; in the terminal: <code>python3 -m cProfile -s cumtime program.py</code>. Here it is started from the program.</p>
        <p>Read two columns. <b>tottime</b> is the time spent in the function itself, <b>cumtime</b> includes everything it called. Start with the largest tottime.</p>
        <p>Somebody was sure that <code>clean</code> was the slow one, "because of all the text".</p>`,
      task: 'Run it, find the slow function, and make it fast. The result must stay the same, in the same order.',
      code: P`
import cProfile

def clean(names):
    return [n.strip().lower() for n in names]

def unique(names):
    found = []
    for n in names:
        if n not in found:
            found.append(n)
    return found

def report(names):
    return len(unique(clean(names)))

names = [f" Take {i % 3000} " for i in range(9000)]
cProfile.run("report(names)", sort="tottime")
`,
      ...ask([['unique(["b", "a", "b", "c", "a"])', ['b', 'a', 'c'], 'Each name once, in the order they were first seen.'], ['report(names)', 3000], ['_time()', v => v < 0.5 ? true : `Forty thousand different names take ${Number(v).toFixed(1)} seconds in <code>unique</code>. It still looks through all the names it found, for each new one.`]], { seconds: 25, setup: 'def _time():\n    import time\n    big = [str(i) for i in range(20000)] * 2\n    t = time.perf_counter(); unique(big)\n    return time.perf_counter() - t' }),
      hints: ['<code>in</code> on a list looks at everything. Which container answers that question at once?', 'Keep a set <code>seen</code> next to the list. Or: a dictionary keeps its order, so <code>list(dict.fromkeys(names))</code> does it in one line.'],
      solution: P`
import cProfile

def clean(names):
    return [n.strip().lower() for n in names]

def unique(names):
    return list(dict.fromkeys(names))

def report(names):
    return len(unique(clean(names)))

names = [f" Take {i % 3000} " for i in range(9000)]
cProfile.run("report(names)", sort="tottime")
`,
    },
    {
      say: `<p>What matters most is how the time <b>grows</b>. Double the input and look:</p>
        <table><tr><th>twice as much input</th><th>the time</th><th>for example</th></tr>
        <tr><td>stays the same</td><td></td><td>look up in a dictionary or set</td></tr>
        <tr><td>doubles</td><td>"linear"</td><td>one loop over everything</td></tr>
        <tr><td>four times</td><td>"quadratic"</td><td>a loop in a loop, or <code>in</code> on a list inside a loop</td></tr></table>
        <p>Later on the path a whole module is about this. The doubling test is enough to start with.</p>`,
      quiz: { q: 'Your program takes 0.1 s for 1,000 recordings, and 0.4 s for 2,000. Next week there will be 32,000. About how long will it take?', options: ['3 seconds', '13 seconds', '100 seconds', '6 seconds'], answer: 2,
        why: 'Twice the input is four times the time, and from 1,000 to 32,000 is five doublings: 0.1 × 4 × 4 × 4 × 4 × 4 is about 102 seconds.',
        wrong: { 0: 'That is 32 times 0.1, as if it grew in a straight line. The two measurements say otherwise.', 1: 'Count the doublings again: 2, 4, 8, 16, 32.', 3: 'From 2,000 on there are four doublings, and each one costs a factor of four.' } },
    },
    {
      say: `<p>A quadratic one that hides well. <code>pop(0)</code> takes the first thing out of a list, and all the others move up a place. It's a single short line, with a loop inside it that you don't see. <code>insert(0, x)</code> is the same. So is <code>text = text + piece</code> in a loop, which may copy all of the text each time
        (use <code>"".join(pieces)</code>).</p>
        <p>This queue plays events in order, and some of them add a new one at the end. With 200,000 events it crawls.</p>`,
      task: 'Make <code>play</code> fast, with the same result.',
      code: P`
def play(events):
    queue = list(events)
    done = 0
    while queue:
        event = queue.pop(0)
        done += 1
        if event == "echo":
            queue.append("tail")
    return done

print(play(["hit", "echo", "hit"]))
print(play(["echo"] * 5000))
`,
      ...ask([['play(["hit", "echo", "hit"])', 4], ['play([])', 0], ['_time()', v => v[0] !== 400000 ? `For 200,000 echoes the answer should be 400,000; it is ${v[0]}.` : v[1] < 2 ? true : `200,000 echoes take ${Number(v[1]).toFixed(1)} seconds. Everything in the queue still moves at every step.`]], { seconds: 60, setup: 'def _time():\n    import time\n    t = time.perf_counter(); n = play(["echo"] * 200000)\n    return [n, time.perf_counter() - t]' }),
      hints: ['Which container is quick at both ends?', '<code>deque(events)</code>, and <code>queue.popleft()</code>.'],
      solution: P`
from collections import deque

def play(events):
    queue = deque(events)
    done = 0
    while queue:
        event = queue.popleft()
        done += 1
        if event == "echo":
            queue.append("tail")
    return done

print(play(["hit", "echo", "hit"]))
print(play(["echo"] * 5000))
`,
    },
    {
      say: `<p>In how many ways can you fill a bar of <code>n</code> steps with notes of one step and of two steps? The first note is one step (and then <code>n - 1</code> are left) or two (<code>n - 2</code> are left):</p>
        <pre>ways(n) = ways(n - 1) + ways(n - 2)</pre>
        <p>The function may call itself; that is <b>recursion</b>. It needs a case where it stops: for 0 steps there is one way, and for 1 step too.</p>
        <p>For 24 it's fine. For 60 it wouldn't finish today, because the same small questions are asked again and again, billions of times. Here <code>@functools.lru_cache(maxsize=None)</code> is right: the answer depends only on <code>n</code>.</p>`,
      task: 'Make <code>ways(60)</code> possible, and print it. (A loop without recursion is just as good.)',
      code: P`
import functools

def ways(n):
    if n < 2:
        return 1
    return ways(n - 1) + ways(n - 2)

print(ways(4))
print(ways(24))
`,
      ...ask([['ways(4)', 5], ['ways(0)', 1], ['ways(60)', 2504730781961, 'Remember the answers that were worked out already.']], { seconds: 6 }, r => r.stdout.includes('2504730781961') ? true : 'It can do it now. Print <code>ways(60)</code> too.'),
      hints: ['One line above the <code>def</code>.'],
      solution: P`
import functools

@functools.lru_cache(maxsize=None)
def ways(n):
    if n < 2:
        return 1
    return ways(n - 1) + ways(n - 2)

print(ways(4))
print(ways(24))
print(ways(60))
`,
    },
    {
      say: `<p>Python itself is slow at tiny steps. For <code>a + b</code> it looks up both values, asks for their types, finds the right kind of addition and makes a new object. C does one addition. Often that is a factor of 10 to 100.</p>
        <p>The way around it: let one call do much of the work. <code>sum</code>, <code>sorted</code>, <code>"".join</code>, dictionaries and regular expressions are written in C, and loop inside. NumPy, the next stop but one, does this for whole arrays of numbers.</p>
        <p>Run this to see it on your own computer.</p>`,
      code: P`
import show
from timeit import timeit

numbers = list(range(100_000))

def by_hand():
    total = 0
    for n in numbers:
        total += n
    return total

a = timeit(by_hand, number=20) / 20 * 1000
b = timeit(lambda: sum(numbers), number=20) / 20 * 1000
print(f"by hand {a:.2f} ms, sum {b:.2f} ms")
show.bars([a, b], names=["by hand", "sum"],
          title="milliseconds")
`,
      quiz: { q: 'A script that you run once a month takes 40 seconds. By rewriting it in a cleverer way, it could take 4. What do you do?', options: ['Rewrite it: ten times faster is a lot', 'Leave it, unless the clever version is also simpler', 'Rewrite it in C', 'Put a cache on every function'], answer: 1,
        why: 'You\'d win seven minutes a year, and get something that is harder to read and has new bugs. Speed is worth work when somebody is waiting for it, or when the time grows with the input.',
        wrong: { 0: 'It is a lot of nothing. The hour of rewriting pays itself back after about eight years.', 2: 'Even faster, and even more work to keep going.', 3: 'You\'d be guessing where the time goes, and one of them reads a file that changes.' } },
    },
  ],
  outro: 'Measure, repair the one slow thing, measure again, stop.',
};

const STORE = `"""the gig list on disk"""
import json
import os


class GigError(Exception):
    """something the person can do something about"""


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return []
    except json.JSONDecodeError as e:
        raise GigError(f"{path} is damaged: {e}") from e


def save(path, gigs):
    new = str(path) + ".new"
    with open(new, "w", encoding="utf-8") as f:
        json.dump(gigs, f, indent=2, ensure_ascii=False)
    os.replace(new, path)
`;
const CLI = `"""which words the gigs command understands"""
import argparse


def build_parser():
    parser = argparse.ArgumentParser(
        prog="gigs", description="keep a list of gigs")
    parser.add_argument("--file", default="gigs.json",
                        help="where the list is kept")
    sub = parser.add_subparsers(dest="command", required=True)

    add = sub.add_parser("add", help="add a gig")
    add.add_argument("city")
    add.add_argument("venue")
    add.add_argument("--fee", type=int, default=0)

    show = sub.add_parser("list", help="show the gigs")
    show.add_argument("--city", help="only this city")
    return parser
`;
const MAIN = `"""gigs: a list of gigs, on the command line"""
import sys
from cli import build_parser
from store import GigError, load, save


def add(args):
    if args.fee < 0:
        raise GigError("a fee can't be below 0")
    gigs = load(args.file)
    gigs.append({"city": args.city, "venue": args.venue,
                 "fee": args.fee})
    save(args.file, gigs)
    print("added", args.city)


def show(args):
    for gig in load(args.file):
        if args.city in (None, gig["city"]):
            print(f"{gig['city']}, {gig['venue']}: {gig['fee']}")


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        {"add": add, "list": show}[args.command](args)
    except GigError as e:
        print("gigs:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
`;
const RUN = `def _run(*argv):
    import io, contextlib
    o, e = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(o), contextlib.redirect_stderr(e):
        try: code = main(list(argv))
        except SystemExit as x: code = ["exit", x.code]
    return [code, o.getvalue().split("\\n")[:-1], e.getvalue()]
def _fresh():
    import os
    if os.path.exists("t.json"): os.remove("t.json")
    a = _run("--file", "t.json", "add", "Ghent", "a garden", "--fee", "200")
    b = _run("--file", "t.json", "add", "Porto", "cinema")
    return [a, b, _run("--file", "t.json", "list"), _run("--file", "t.json", "list", "--city", "Porto")]
def _bad():
    open("bad.json", "w").write("[{")
    return _run("--file", "bad.json", "list") + [open("bad.json").read()]
`;

const tool = {
  id: 'tool', title: 'a tool of your own', minutes: 45, bench: 'python',
  blurb: 'the capstone: a command line program with storage, good errors and tests',
  steps: [
    {
      say: `<p>Everything comes together now: <code>gigs</code>, a small program for the terminal that keeps a list of concerts.</p>
        <pre>gigs add Ghent "a garden" --fee 200
gigs list --city Ghent</pre>
        <p>It gets three files, each with one job. <code>cli.py</code> understands the words, <code>store.py</code> reads and writes the list, and <code>gigs.py</code> connects the two.</p>
        <p>For the words there is <code>argparse</code>:</p>
        <pre>parser.add_argument("city")             # must be given
parser.add_argument("--fee", type=int, default=0)
args = parser.parse_args()              # args.city, args.fee</pre>
        <p>It writes the <code>--help</code> page itself, and refuses nonsense with a clear message. Commands such as <code>add</code> are <b>subparsers</b>, small parsers of their own; <code>add</code> is there as an example.</p>`,
      task: 'Finish <code>build_parser</code>: <code>add</code> needs a <code>venue</code> after the city and an optional <code>--fee</code>, a whole number, 0 if not given. The command <code>list</code> gets an optional <code>--city</code>.',
      code: P`
"""which words the gigs command understands"""
import argparse

def build_parser():
    parser = argparse.ArgumentParser(
        prog="gigs", description="keep a list of gigs")
    parser.add_argument("--file", default="gigs.json",
                        help="where the list is kept")
    sub = parser.add_subparsers(dest="command", required=True)

    add = sub.add_parser("add", help="add a gig")
    add.add_argument("city")
    return parser

if __name__ == "__main__":
    build_parser().print_help()
`,
      ...ask([['_p("add", "Ghent", "a garden", "--fee", "200")', { command: 'add', file: 'gigs.json', city: 'Ghent', venue: 'a garden', fee: 200 }, '', 'gigs add Ghent "a garden" --fee 200'], ['_p("add", "Ghent", "a garden")', { command: 'add', file: 'gigs.json', city: 'Ghent', venue: 'a garden', fee: 0 }, '', 'gigs add Ghent "a garden"'],
        ['_p("list")', { command: 'list', file: 'gigs.json', city: null }, '', 'gigs list'], ['_p("--file", "x.json", "list", "--city", "Porto")', { command: 'list', file: 'x.json', city: 'Porto' }, '', 'gigs --file x.json list --city Porto'], ['_p("add", "Ghent", "a garden", "--fee", "lots")', 'refused', 'With <code>type=int</code>, argparse refuses it by itself.', 'gigs add … --fee lots']],
        { main: 'cli.py', setup: 'def _p(*a):\n    import io, contextlib\n    try:\n        with contextlib.redirect_stderr(io.StringIO()) as e: return vars(build_parser().parse_args(list(a)))\n    except SystemExit: return "refused" if "invalid int" in e.getvalue() or "invalid choice" not in e.getvalue() and "--fee" in a and "lots" in a and "unrecognized" not in e.getvalue() else "refused: " + e.getvalue().strip().split("\\n")[-1]' }),
      hints: ['After the line for the city: one more for the venue, and one for <code>--fee</code>.', 'A second subparser: <code>show = sub.add_parser("list", help="show the gigs")</code>, and give it <code>--city</code>.'],
      solution: CLI.replace(/\n\n\n/g, '\n\n') + P`

if __name__ == "__main__":
    build_parser().print_help()
`,
    },
    {
      say: `<p>Next, <code>store.py</code>. You know the parts: JSON, a missing file, a damaged file, and saving without ever leaving half a file behind.</p>
        <p><code>GigError</code> is for problems the person at the keyboard can do something about. They get one clear line. Everything else is a bug in the program, and may show its traceback.</p>`,
      task: '<code>load(path)</code>: the list of gigs, <code>[]</code> if there is no file, a <code>GigError</code> with the path in it if the file is damaged. <code>save(path, gigs)</code>: write a new file next to it, then <code>os.replace</code>.',
      code: P`
"""the gig list on disk"""
import json
import os

class GigError(Exception):
    """something the person can do something about"""

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def save(path, gigs):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(gigs, f, indent=2, ensure_ascii=False)
`,
      ...ask([['load("none.json")', [], 'No list yet is an empty list.'], ['_round()', [{ city: 'Málaga', fee: 5 }], '', 'a list, saved and loaded'], ['_damaged()', v => v[0] !== 'GigError' ? `A damaged file gives ${v[0]}; it should be a GigError.` : v[1].includes('bad.json') ? true : 'Name the file in the message of the GigError.'],
        ['_replaced()', [true, ['s.json']], 'The first says whether a new file took the place of the old one; then what is left in the folder. Nothing else may stay behind.', 'saving over an old list'], ['_half()', [1], 'Saving failed halfway, on something JSON can\'t write, and the old list was lost.', 'the old list, after a save that fails']],
        { main: 'store.py', setup: TRY + 'def _round():\n    save("a.json", [{"city": "Málaga", "fee": 5}])\n    return load("a.json")\ndef _damaged():\n    open("bad.json", "w").write("[{")\n    return _try(load, "bad.json")\ndef _replaced():\n    import shutil\n    shutil.rmtree("box", True); os.mkdir("box")\n    save("box/s.json", [1]); a = os.stat("box/s.json").st_ino\n    save("box/s.json", [2]); b = os.stat("box/s.json").st_ino\n    return [a != b and load("box/s.json") == [2], os.listdir("box")]\ndef _half():\n    save("h.json", [1]); _try(save, "h.json", [1, object()])\n    return load("h.json")' }),
      hints: ['<code>load</code> is almost the one from the lesson about errors.', '<code>new = str(path) + ".new"</code>, write to that, and after the <code>with</code> block <code>os.replace(new, path)</code>.'],
      solution: STORE.replace(/\n\n\n/g, '\n\n'),
    },
    {
      say: `<p>Now <code>gigs.py</code>. <code>main(argv=None)</code> takes the words as a list, so that tests can call it; with <code>None</code>, argparse reads the real command line.</p>
        <p>What it returns is the <b>exit code</b>, with which programs tell each other how it went: 0 is good, anything else isn't. You met it in the terminal as <code>$?</code>. argparse uses 2 for a command it doesn't understand. Results go to stdout, complaints to stderr, so that
        <code>gigs list &gt; list.txt</code> doesn't put an error message in the file.</p>
        <p>The other two files are in the tabs. ▶ runs <code>gigs add Ghent "a garden" --fee 200</code>.</p>`,
      task: 'Finish it. <code>add</code> appends a gig, saves, and prints "added Ghent". <code>list</code> prints a line like "Ghent, a garden: 200" for each gig, or only for <code>--city</code>. A negative fee is a <code>GigError</code>. For any <code>GigError</code>, print <code>gigs: </code> and the message to stderr, and return 1.',
      code: P`
"""gigs: a list of gigs, on the command line"""
import sys
from cli import build_parser
from store import GigError, load, save

def add(args):
    gigs = load(args.file)
    print("added", args.city)

def show(args):
    print("nothing yet")

def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.command == "add":
        add(args)
    else:
        show(args)
    return 0

if __name__ == "__main__":
    sys.exit(main())
`,
      ...ask([['_fresh()', v => {
        const [a, b, l, c] = v, t = x => x.join(' / ') || 'nothing';
        if (!same(a, 'added Ghent') || !same(b, 'added Porto')) return `<code>gigs add Ghent …</code> should print "added Ghent" and return 0. It printed: ${t(a[1])}, and returned ${a[0]}.`;
        if (l[1].join('|') !== 'Ghent, a garden: 200|Porto, cinema: 0') return `After adding two gigs, <code>gigs list</code> prints: ${t(l[1])}. It should print "Ghent, a garden: 200" and "Porto, cinema: 0".`;
        return c[1].join('|') === 'Porto, cinema: 0' ? true : `<code>gigs list --city Porto</code> prints: ${t(c[1])}.`;
        function same(x, s) { return x[0] === 0 && x[1].join() === s; }
      }], ['_run("--file", "n.json", "add", "Ghent", "x", "--fee", "-5")', v => v[0] !== 1 ? `A negative fee should return 1; it gives ${v[0]}.` : !v[2].startsWith('gigs: ') ? 'The message about the fee should go to stderr and start with "gigs: ".' : v[1].length ? 'The complaint belongs on stderr, not among the results.' : true],
      ['_bad()', v => v[0] !== 1 || !v[2].includes('bad.json') ? 'With a damaged file, <code>gigs list</code> should return 1 and say so on stderr, with the name of the file.' : v[3] === '[{' ? true : 'The damaged file was overwritten. Leave it for the person to repair.']],
        { main: 'gigs.py', files: { 'cli.py': CLI, 'store.py': STORE }, args: ['add', 'Ghent', 'a garden', '--fee', '200'], setup: RUN }),
      hints: ['Start with <code>add</code>: a dictionary with city, venue and fee, appended to the list, then <code>save(args.file, gigs)</code>.', 'In <code>main</code>, put both calls under one <code>try</code>, and after <code>except GigError as e:</code> do <code>print("gigs:", e, file=sys.stderr)</code>.', 'For the filter: skip a gig when <code>args.city</code> is given and differs from its city.'],
      solution: MAIN.replace(/\n\n\n/g, '\n\n'),
    },
    {
      say: `<p>Tests, so you dare to change it later. They call <code>main</code> as a person would, with a file in <code>tmp_path</code>. The fixture <code>capsys</code> catches what is printed:</p>
        <pre>said = capsys.readouterr()
said.out      # stdout
said.err      # stderr</pre>
        <p>When yours pass, I run them on six broken versions of <code>gigs.py</code>.</p>`,
      task: 'Write tests for: add and then list, <code>--city</code>, a fee that is refused, and a damaged file.',
      code: P`
import pytest
from gigs import main

@pytest.fixture
def run(tmp_path, capsys):
    def go(*words):
        path = str(tmp_path / "g.json")
        code = main(["--file", path, *words])
        said = capsys.readouterr()
        return code, said.out, said.err
    return go

def test_an_empty_list(run):
    assert run("list") == (0, "", "")
`,
      ...asserts({ enough: 3, files: { 'gigs.py': MAIN, 'cli.py': CLI, 'store.py': STORE }, broken: [
        [{ 'gigs.py': MAIN.replace('    save(args.file, gigs)\n', '') }, 'forgets to save'],
        [{ 'gigs.py': MAIN.replace('gigs.append({', 'gigs = [{').replace('"fee": args.fee})', '"fee": args.fee}]') }, 'keeps only the last gig'],
        [{ 'gigs.py': MAIN.replace('if args.city in (None, gig["city"]):', 'if True:') }, 'ignores <code>--city</code>'],
        [{ 'gigs.py': MAIN.replace('args.fee < 0', 'False') }, 'accepts a negative fee'],
        [{ 'gigs.py': MAIN.replace('return 1', 'return 0') }, 'returns 0 when something went wrong'],
        [{ 'store.py': STORE.replace('raise GigError(f"{path} is damaged: {e}") from e', 'return []') }, 'treats a damaged list as an empty one'],
      ] }, { main: 'test_gigs.py' }),
      hints: ['The fixture <code>run</code> does the typing: <code>run("add", "Ghent", "a garden")</code>.', 'For the damaged file you also need <code>tmp_path</code> as a parameter: <code>(tmp_path / "g.json").write_text("[{")</code>. It is the same folder that <code>run</code> uses.', 'Add two gigs in two cities, and compare all of the output.'],
      solution: P`
import pytest
from gigs import main

@pytest.fixture
def run(tmp_path, capsys):
    def go(*words):
        path = str(tmp_path / "g.json")
        code = main(["--file", path, *words])
        said = capsys.readouterr()
        return code, said.out, said.err
    return go

def test_an_empty_list(run):
    assert run("list") == (0, "", "")

def test_add_and_list(run):
    run("add", "Ghent", "a garden", "--fee", "200")
    run("add", "Porto", "cinema")
    code, out, err = run("list")
    assert out == "Ghent, a garden: 200\nPorto, cinema: 0\n"

def test_one_city(run):
    run("add", "Ghent", "a garden")
    run("add", "Porto", "cinema")
    assert run("list", "--city", "Porto")[1] == "Porto, cinema: 0\n"

def test_a_fee_below_zero(run):
    code, out, err = run("add", "Ghent", "x", "--fee", "-1")
    assert code == 1
    assert "fee" in err
    assert run("list")[1] == ""

def test_a_damaged_file(run, tmp_path):
    (tmp_path / "g.json").write_text("[{")
    code, out, err = run("list")
    assert code == 1
    assert "g.json" in err
`,
    },
    {
      say: `<p>And now a change, which is what programs spend their lives on. The tests for a new command, <code>total</code>, are written already, in <code>test_total.py</code>. Look at them first: they say exactly what is wanted. The old behaviour is tested there too.</p>
        <p>This time you may touch everything, so <code>cli.py</code> and <code>gigs.py</code> are in one file.</p>`,
      task: 'Add <code>gigs total</code>, with an optional <code>--city</code>, until all the tests pass. After that, add anything you\'d use yourself.',
      code: ONE(),
      ...passes({ 'store.py': STORE, 'test_total.py': `import pytest
from gigs import main


@pytest.fixture
def run(tmp_path, capsys):
    def go(*words):
        path = str(tmp_path / "g.json")
        code = main(["--file", path, *words])
        return code, capsys.readouterr().out
    return go


@pytest.fixture
def three(run):
    run("add", "Ghent", "a garden", "--fee", "200")
    run("add", "Porto", "cinema", "--fee", "300")
    run("add", "Ghent", "boiler room", "--fee", "50")


def test_all(run, three):
    assert run("total") == (0, "550\\n")


def test_one_city(run, three):
    assert run("total", "--city", "Ghent") == (0, "250\\n")


def test_nothing_yet(run):
    assert run("total") == (0, "0\\n")


def test_list_still_works(run, three):
    assert run("list", "--city", "Porto") == (0, "Porto, cinema: 300\\n")
` }, { main: 'gigs.py' }),
      hints: ['Three places: a subparser with <code>--city</code>, a function <code>total(args)</code>, and an entry in <code>COMMANDS</code>.', 'Both <code>list</code> and <code>total</code> pick gigs by city. That could be one small function.'],
      solution: ONE(true),
    },
    {
      say: `<p>So that you can type <code>gigs</code> anywhere, make it a package:</p>
        <pre>gigs/
    pyproject.toml
    src/gigs/__init__.py  __main__.py  cli.py  store.py
    tests/test_gigs.py</pre>
        <pre>[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "gigs"
version = "0.1.0"
requires-python = ">=3.9"

[project.scripts]
gigs = "gigs.__main__:main"</pre>
        <p>Inside the package the imports become <code>from .cli import build_parser</code>. <code>python -m pip install -e .</code> in a virtual environment installs it so that your edits count at once (<code>-e</code>, editable), and makes a command <code>gigs</code> that calls <code>main</code>. To install a finished tool for daily use, <code>pipx install .</code> gives it an
        environment of its own.</p>`,
      quiz: { q: 'A script runs <code>gigs add Ghent "a garden" &amp;&amp; echo saved</code>. The list is damaged, <code>gigs</code> prints a clear message, and still "saved" appears. What is wrong?', options: ['The message went to stderr, and the script only reads stdout', '<code>main</code> returned 1, but nobody passed it to <code>sys.exit</code>', '<code>&amp;&amp;</code> always goes on', 'The JSON file is locked'], answer: 1,
        why: 'A Python program that reaches its end leaves with 0, whatever its functions returned. <code>sys.exit(main())</code> passes the code on. The command made by <code>[project.scripts]</code> does that for you.',
        wrong: { 0: 'The shell looks at neither of them. It only looks at the exit code.', 2: 'It goes on only after a 0. Somebody told it 0.', 3: 'Nothing was locked. The program knew it had failed, and didn\'t say so in the way that programs understand.' } },
    },
  ],
  outro: 'A real tool: it understands its words, keeps its data safe, fails clearly, and has tests. That is Python as people use it every day.',
};

function ONE(done) {
  const cli = CLI.replace(/^""".*\n/, '').replace(/\n\n\n/g, '\n\n').replace('import argparse\n', '');
  const rest = MAIN.replace(/\n\n\n/g, '\n\n').replace('import sys\nfrom cli import build_parser\n', 'import argparse\nimport sys\n')
    .replace('\ndef add(args)', cli + '\ndef add(args)').replace('{"add": add, "list": show}[args.command](args)', 'COMMANDS[args.command](args)')
    .replace('def main(', 'COMMANDS = {"add": add, "list": show}\n\ndef main(');
  if (!done) return rest;
  return rest.replace('    return parser\n', `
    total = sub.add_parser("total", help="add up the fees")
    total.add_argument("--city", help="only this city")
    return parser
`).replace(`    for gig in load(args.file):
        if args.city in (None, gig["city"]):
            print(f"{gig['city']}, {gig['venue']}: {gig['fee']}")
`, `    for gig in chosen(args):
        print(f"{gig['city']}, {gig['venue']}: {gig['fee']}")

def total(args):
    print(sum(gig["fee"] for gig in chosen(args)))
`).replace('def show(args)', `def chosen(args):
    return [g for g in load(args.file)
            if args.city in (None, g["city"])]

def show(args)`).replace('"list": show}', '"list": show,\n            "total": total}');
}

export default [wrappers, waiting, speed, tool];
