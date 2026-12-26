// Chapter 3: caches, queues, and many things happening at once.
import { S, code, quiz, lesson } from '../api/lib.js';

const cache = lesson('base-cache', 'caching', 40, 'keeping answers close: what to throw out, when to forget, and the stampede', [
  code(`<p>A <b>cache</b> keeps recent answers where they are cheap to get. It is small, so something must go. <b>LRU</b>
    drops the entry used longest ago. An <code>OrderedDict</code> remembers order.</p>`, 'Write <code>get</code> and <code>put</code>.',
    S`from collections import OrderedDict

class LRU:
    def __init__(self, size):
        self.size, self.d = size, OrderedDict()

    def get(self, k):
        if k not in self.d:
            return None
        ⟪self.d.move_to_end(k)¦pass⟫
        return self.d[k]

    def put(self, k, v):
        self.d[k] = v
        ⟪self.d.move_to_end(k)
        if len(self.d) > self.size:
            self.d.popitem(last=False)¦pass⟫

c = LRU(2); c.put("a", 1); c.put("b", 2)
c.get("a"); c.put("c", 3)
print(list(c.d))
`, [['(lambda c: [c.put("a",1), c.put("b",2), c.get("a"), c.put("c",3), c.get("b"), c.get("a"), c.get("c")][4:])(LRU(2))', [null, 1, 3]], ['(lambda c: [c.put("a",1), c.put("b",2), c.put("a",9), c.put("c",3), list(c.d)][-1])(LRU(2))', ['a', 'c'], 'Writing a key counts as using it.']],
    ['<code>move_to_end(k)</code> marks as newest; <code>popitem(last=False)</code> drops the oldest.']),
  code(`<p>Cached data goes stale. A <b>time to live</b> (TTL) sets how long an answer is believed. The usual pattern,
    <b>cache-aside</b>: look in the cache first, and on a miss load the value and keep it. After changing the source, delete the entry.</p>`,
    'Finish <code>get</code> and <code>update</code>. The clock is passed in.',
    S`source = {"title": "old"}
store = {}   # key -> (value, expires)

def get(k, now, ttl=60):
    hit = store.get(k)
    ⟪if hit and now < hit[1]:
        return hit[0]¦if hit:
        return hit[0]⟫
    value = source[k]
    store[k] = (value, now + ttl)
    return value

def update(k, value):
    source[k] = value
    ⟪store.pop(k, None)¦pass⟫

print(get("title", 0))
update("title", "new")
print(get("title", 1))
`, [['(source.__setitem__("x", 1), get("x", 0), source.__setitem__("x", 2), get("x", 59), get("x", 60))[1::2]', [1, 1]], ['get("x", 61)', 2, 'After the TTL the source must be asked again.'], ['(get("title", 100), update("title", "z"), get("title", 101))[2]', 'z', 'An update must not leave the old answer behind.']],
    ['Believe a hit only while <code>now</code> is before its expiry.']),
  code(`<p>A popular entry expires and fifty requests miss at once, all loading the same thing from the same poor database:
    a <b>cache stampede</b>. Let one load while the others wait, then look again.</p>`, 'Add the lock, and look in the cache again inside it.',
    S`import threading, time

store, loads = {}, []
lock = threading.Lock()

def load():
    loads.append(1)
    time.sleep(0.05)
    return "report"

def get():
    if "r" in store:
        return store["r"]
    ⟪with lock:
        if "r" not in store:
            store["r"] = load()¦store["r"] = load()⟫
    return store["r"]

ts = [threading.Thread(target=get) for _ in range(20)]
for t in ts: t.start()
for t in ts: t.join()
print("loads:", len(loads))
`, [['len(loads)', 1, 'Count how often the slow load ran.'], ['get()', 'report']], ['<code>with lock:</code> lets one thread in at a time.', 'The second look matters: the waiters arrive after the value is there.']),
  quiz('<p>You want to cache “may this user open this file?” for one hour.</p>', 'What is the sharpest risk?',
    ['It uses memory', 'Access removed a minute ago is still granted for the rest of the hour', 'Booleans cannot be cached'], 1,
    'Ask what a stale answer costs. For permissions, use a very short life or delete the entry on change. Do not cache what you cannot afford to have wrong.',
    { 0: 'A boolean is tiny.', 2: 'Anything can be.' }),
], { chapter: 'many hands', chapterNote: 'caches, queues, concurrency' });

const JOBS = S`import sqlite3
db = sqlite3.connect(":memory:")
db.execute("""CREATE TABLE q(id INTEGER PRIMARY KEY, body TEXT,
  hidden_until REAL DEFAULT 0, tries INTEGER DEFAULT 0,
  done INTEGER DEFAULT 0, dead INTEGER DEFAULT 0)""")
def send(body):
    return db.execute("INSERT INTO q(body) VALUES (?)",
                      (body,)).lastrowid
def ack(i):
    db.execute("UPDATE q SET done = 1 WHERE id = ?", (i,))
`;
const jobs = { files: { 'jobs.py': JOBS } };

const queue = lesson('base-queues', 'queues', 40, 'work that waits, workers that die, and messages that arrive twice', [
  code(`<p>A <b>queue</b> lets a request hand off slow work and return. A worker takes a message, does it, then
    <b>acknowledges</b> it. Until then the message is only hidden: if the worker dies, it reappears after a
    <b>visibility timeout</b>.</p>`, 'Write <code>receive</code>: the oldest visible, unfinished message, hidden for 30 seconds.',
    S`from jobs import db, send, ack

def receive(now):
    row = db.execute(
        "SELECT id, body FROM q WHERE done = 0 "
        ⟪"AND hidden_until <= ? ORDER BY id LIMIT 1", (now,)).fetchone()
    if row:
        db.execute("UPDATE q SET hidden_until = ?, tries = tries + 1 "
                   "WHERE id = ?", (now + 30, row[0]))¦"ORDER BY id LIMIT 1").fetchone()⟫
    return row

send("resize"); send("email")
print(receive(0), receive(1))
`, [['[receive(100), receive(101), receive(102)]', [[1, 'resize'], [2, 'email'], null]], ['receive(131)', [1, 'resize'], 'Unacknowledged work must come back after 30 seconds.'], ['(ack(1), receive(200))[1]', [2, 'email']]],
    ['Only rows with <code>hidden_until &lt;= now</code> are visible.'], jobs),
  quiz('<p>A worker sends an email, then crashes before acknowledging.</p>', 'What happens, and what is this promise called?',
    ['The email is sent again: at-least-once', 'The email is lost: at-most-once', 'Exactly one email: exactly-once'], 0,
    'The queue cannot know the work was done. Most queues promise at-least-once, so the <b>consumer</b> must cope with repeats.', { 1: 'The message is still there.', 2: 'No queue can promise that about an email it did not send.' }),
  code(`<p>An <b>idempotent consumer</b> records which messages it has applied, in the same transaction as the effect. A
    unique key makes the database refuse the second time.</p>`, 'Make <code>apply</code> safe to repeat.',
    S`import sqlite3

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE seen(msg INTEGER PRIMARY KEY)")
db.execute("CREATE TABLE plays(n INTEGER)")
db.execute("INSERT INTO plays VALUES (0)")

def apply(msg):
    ⟪try:
        with db:
            db.execute("INSERT INTO seen VALUES (?)", (msg,))
            db.execute("UPDATE plays SET n = n + 1")
        return True
    except sqlite3.IntegrityError:
        return False¦with db:
        db.execute("UPDATE plays SET n = n + 1")
    return True⟫

apply(7); apply(7)
print(db.execute("SELECT n FROM plays").fetchone())
`, [['[apply(8), apply(8)]', [true, false]], ['db.execute("SELECT n FROM plays").fetchone()[0]', 2]],
    ['Insert the id into <code>seen</code> first, inside <code>with db:</code>.'], {}),
  code(`<p>A message that always fails would come back forever and hog the workers: a <b>poison message</b>. After a few
    tries, move it aside to a <b>dead letter</b> queue for a person to look at.</p>`, 'Write <code>fail</code>: after 3 tries mark it dead, otherwise make it visible 10 seconds later.',
    S`from jobs import db, send

def fail(i, now):
    tries = db.execute("SELECT tries FROM q WHERE id = ?",
                       (i,)).fetchone()[0]
    ⟪if tries >= 3:
        db.execute("UPDATE q SET dead = 1 WHERE id = ?", (i,))
    else:
        db.execute("UPDATE q SET hidden_until = ? WHERE id = ?",
                   (now + 10, i))¦db.execute("UPDATE q SET hidden_until = 0 WHERE id = ?", (i,))⟫

i = send("broken file")
db.execute("UPDATE q SET tries = 3 WHERE id = ?", (i,))
fail(i, 0)
`, [['db.execute("SELECT dead FROM q WHERE id = 1").fetchone()[0]', 1], ['(lambda i: (db.execute("UPDATE q SET tries=1 WHERE id=?", (i,)), fail(i, 50), db.execute("SELECT dead, hidden_until FROM q WHERE id=?", (i,)).fetchone())[2])(send("x"))', [0, 60]]],
    ['Two cases, decided by <code>tries</code>.'], jobs),
]);

const conc = lesson('base-concurrency', 'threads, asyncio and races', 45, 'doing several things at once without them spoiling each other', [
  code(`<p><b>Threads</b> run parts of one program seemingly at once, sharing its memory. <code>x = x + 1</code> is read,
    add, write. If another thread gets in between, an update is lost: a <b>race</b>. The <code>sleep</code> here stands for
    bad luck, so it happens every time.</p>`, 'Protect the three steps with the lock.',
    S`import threading, time

count, lock = 0, threading.Lock()

def work():
    global count
    for _ in range(20):
        ⟪with lock:
            seen = count
            time.sleep(0.0001)
            count = seen + 1¦seen = count
        time.sleep(0.0001)
        count = seen + 1⟫

ts = [threading.Thread(target=work) for _ in range(8)]
for t in ts: t.start()
for t in ts: t.join()
print(count, "of 160")
`, [['count', 160]], ['<code>with lock:</code> around read and write together.']),
  code(`<p>Two locks bring a new danger: one thread holds A and wants B, another holds B and wants A. Deadlock. The cure
    is a rule: everyone takes locks in the same order.</p>`, 'Order the two locks by account name.',
    S`import threading, time

locks = {"ana": threading.Lock(), "bo": threading.Lock()}
stuck = []

def transfer(a, b):
    ⟪first, second = sorted([a, b])¦first, second = a, b⟫
    with locks[first]:
        time.sleep(0.05)
        if not locks[second].acquire(timeout=0.3):
            stuck.append((a, b))
            return
        locks[second].release()

ts = [threading.Thread(target=transfer, args=p)
      for p in (("ana", "bo"), ("bo", "ana"))]
for t in ts: t.start()
for t in ts: t.join()
print("stuck:", stuck)
`, [['len(stuck)', 0, 'A thread gave up waiting: that is a deadlock caught by the timeout.']], ['<code>sorted([a, b])</code> gives the same order for both calls.']),
  code(`<p><code>asyncio</code> is another way: one thread that switches only where you write <code>await</code>. It suits
    thousands of things that mostly wait. <code>gather</code> runs several together.</p>`, 'Fetch all five at once, not one after another.',
    S`import asyncio, time

async def fetch(i):
    await asyncio.sleep(0.1)   # stands for a slow call
    return i * i

async def main():
    ⟪return await asyncio.gather(*(fetch(i) for i in range(5)))¦return [await fetch(i) for i in range(5)]⟫

def timed():
    t = time.perf_counter()
    r = asyncio.run(main())
    return r, time.perf_counter() - t

print(timed())
`, [['timed()', v => v && String(v[0]) === '0,1,4,9,16' && v[1] < 0.35 || 'The results should be the squares, in well under 0.5 s. Got ' + JSON.stringify(v)]], ['<code>asyncio.gather(*list_of_calls)</code>']),
  code(`<p>The catch: a normal blocking call such as <code>time.sleep</code> stops the only thread, and every task waits.
    Use the async version, or push the blocking work to a thread with <code>asyncio.to_thread</code>.</p>`, 'This program does its waiting one at a time. Fix it without changing <code>old_library</code>.',
    S`import asyncio, time

def old_library(i):
    time.sleep(0.15)
    return i

async def job(i):
    ⟪return await asyncio.to_thread(old_library, i)¦return old_library(i)⟫

async def main():
    return await asyncio.gather(*(job(i) for i in range(4)))

def timed():
    t = time.perf_counter()
    r = asyncio.run(main())
    return r, time.perf_counter() - t

print(timed())
`, [['timed()', v => v && String(v[0]) === '0,1,2,3' && v[1] < 0.45 || 'Four waits of 0.15 s should overlap. Got ' + JSON.stringify(v)]], ['<code>await asyncio.to_thread(function, argument)</code>']),
  quiz('<p>Pure Python number crunching, in the standard CPython build with its global interpreter lock, on an 8 core machine.</p>', 'What speeds it up?',
    ['8 threads', '8 processes', 'asyncio'], 1,
    'The lock lets one thread run Python code at a time, so threads help with waiting, not computing. Processes each have their own. Newer free-threaded builds change this, so check which you have.',
    { 0: 'They take turns.', 2: 'It is a single thread.' }),
]);

export default [cache, queue, conc];
