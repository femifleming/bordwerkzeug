// Chapter 4: estimates, agreement between machines, seeing what happens, and the whole thing.
import { S, code, quiz, lesson } from '../api/lib.js';

const sizing = lesson('base-system', 'system design with numbers', 40, 'back of the envelope: load, storage, bandwidth, availability', [
  code(`<p>Design starts with rough numbers. A day has 86,400 seconds. Turn daily totals into <b>requests per second</b>,
    then allow for a busy hour with a peak factor.</p><p>All figures here are assumptions for practice.</p>`,
    '200,000 users each make 30 requests a day. Peak is 4 times the average. Write <code>load</code>, returning (average, peak) per second.',
    S`def load(users, per_day, peak=4):
    ⟪avg = users * per_day / 86_400
    return avg, avg * peak¦return users * per_day, 0⟫

print(load(200_000, 30))
`, [['load(200_000, 30)', [200000 * 30 / 86400, 200000 * 30 / 86400 * 4]], ['load(86_400, 1, 2)', [1, 2]]], ['Divide the daily total by 86,400.']),
  code(`<p>Storage: how much a day, times how long you keep it, times the copies. Bandwidth: bytes times eight gives
    bits.</p>`, '10,000 uploads a day of 5 MB, kept 365 days in 3 copies: terabytes? And the average upload rate in Mbit/s? (1 MB = 10⁶ bytes.)',
    S`def terabytes(per_day, mb, days, copies):
    ⟪return per_day * mb * days * copies / 1e6¦return per_day * mb / 1e6⟫

def mbit_per_s(per_day, mb):
    ⟪return per_day * mb * 8 / 86_400¦return per_day * mb / 86_400⟫

print(terabytes(10_000, 5, 365, 3), mbit_per_s(10_000, 5))
`, [['terabytes(10_000, 5, 365, 3)', 54.75], ['mbit_per_s(10_000, 5)', 400000 / 86400]], ['1 TB is a million MB.', 'MB a second times 8 is Mbit/s.']),
  code(`<p><b>Little’s law</b>: the number of things inside a system equals the arrival rate times the time each spends
    there. It tells you how many workers you need.</p>`, 'Jobs arrive at <code>rate</code> per second and take <code>seconds</code> each. How many workers, if each should be busy at most 70% of the time?',
    S`import math

def workers(rate, seconds, busy=0.7):
    ⟪return math.ceil(rate * seconds / busy)¦return math.ceil(rate / seconds)⟫

print(workers(20, 0.5))
`, [['workers(20, 0.5)', 15], ['workers(7, 1, 1.0)', 7], ['workers(1, 0.1)', 1]], ['In flight = rate × seconds. Then divide by 0.7.']),
  code(`<p><b>Availability</b> is the share of time something works. Parts that all must work multiply, so a chain is
    weaker than each link. Spare copies fail only if all fail, assuming they fail independently (often untrue).</p>`,
    'Write both.', S`def chain(parts):
    out = 1
    for a in parts:
        ⟪out *= a¦out = min(out, a)⟫
    return out

def copies(a, n):
    ⟪return 1 - (1 - a) ** n¦return a ** n⟫

print(chain([0.999] * 3), copies(0.99, 2))
`, [['chain([0.9, 0.9])', 0.81], ['copies(0.99, 2)', 0.9999]], ['The chance all copies are down is (1 − a) to the n.']),
  quiz('<p>Your estimate says 70 requests a second at peak, and one database.</p>', 'What should you build first?',
    ['Sharded database with a queue and three cache layers', 'One application server or two, one database with backups, and measurements', 'A cluster running consensus'], 1,
    'That load is small for one well indexed database. Each extra part is something to run and something that fails. Add them when numbers ask.',
    { 0: 'You would be maintaining parts that carry nothing.', 2: 'Nothing here needs it.' }),
], { chapter: 'big and far', chapterNote: 'design, agreement, watching, capstone' });

const nodes5 = { kind: 'graph', title: 'five copies; n1 is leader and two links are cut', nodes: ['n1', 'n2', 'n3', 'n4', 'n5'], edges: [['n1', 'n2'], ['n3', 'n4'], ['n4', 'n5'], ['n3', 'n5']] };
const raft = lesson('base-raft', 'agreement: a small raft', 50, 'how several machines keep one history while some of them fail (a simulation)', [
  quiz(`<p>Copies of data on several machines must agree, though machines stop and networks split. <b>Raft</b> is a
    well known method. One <b>leader</b> takes writes, and a change counts once a <b>majority</b> has stored it.</p>`,
    'In the picture the network splits 2 and 3. Which side can accept writes?', ['The side of 2, it has the old leader', 'The side of 3', 'Both'], 1,
    'Three of five is a majority, so that side elects a new leader. The old one cannot commit anything. With no majority anywhere, the system stops rather than disagree.',
    { 0: 'Two of five is not a majority.', 2: 'Then the histories would differ.' }, { fig: nodes5 }),
  code(`<p>Time is split into numbered <b>terms</b>. A candidate asks for votes. A node gives at most one vote per term, and
    only to a candidate whose log is at least as up to date: compare the last entry’s term, then the log length.</p>`,
    'Write <code>vote</code>. A log is a list of terms, one per entry.',
    S`class Node:
    def __init__(self, log=()):
        self.term, self.voted, self.log = 0, None, list(log)

    def last(self):
        return (self.log[-1] if self.log else 0, len(self.log))

    def vote(self, term, cand, cand_last):
        if term < self.term:
            return False
        if term > self.term:
            self.term, self.voted = term, None
        ⟪if self.voted not in (None, cand) or cand_last < self.last():
            return False¦pass⟫
        self.voted = cand
        return True

n = Node([1, 1, 2])
print(n.vote(3, "n2", (2, 3)), n.vote(3, "n3", (2, 3)))
`, [['(lambda n: [n.vote(3,"a",(2,3)), n.vote(3,"b",(2,3)), n.vote(3,"a",(2,3)), n.vote(4,"b",(2,3))])(Node([1,1,2]))', [true, false, true, true]], ['[Node([1,1,2]).vote(3,"a",(1,9)), Node([1,1,2]).vote(3,"a",(2,2)), Node([1,1,2]).vote(3,"a",(3,1))]', [false, false, true], 'In order: older last term, shorter log, newer last term.']],
    ['Tuples compare the first item, then the second.']),
  code(`<p>An election: a node starts a new term, votes for itself, and asks the others it can reach. A majority of
    <b>all</b> nodes, not of the reachable ones, makes it leader.</p>`, 'Finish <code>elect</code>.',
    S`def elect(cand, terms, reach):
    """terms: node -> highest term it has seen (and voted in)
       reach: the nodes cand can talk to"""
    term = terms[cand] + 1
    terms[cand] = term
    votes = 1
    for n in reach:
        if terms[n] < term:
            terms[n] = term
            votes += 1
    return ⟪votes > len(terms) // 2¦votes > len(reach) // 2⟫

t = dict.fromkeys("abcde", 1)
print(elect("a", t, "b"), elect("c", t, "de"))
`, [['elect("a", dict.fromkeys("abcde", 1), "b")', false, 'Two of five.'], ['elect("c", dict.fromkeys("abcde", 1), "de")', true], ['elect("a", {"a":1,"b":9,"c":9}, "bc")', false, 'Nodes that have seen a later term refuse.']],
    ['How many nodes are there in all?']),
  code(`<p>The leader tracks how far each node’s log matches. An entry is committed when a majority holds it. Raft adds a
    subtle rule: the leader only counts this way for entries from its <b>own term</b>; earlier ones are committed along
    with them.</p>`, 'Return the highest index that may be committed. Indexes start at 1.',
    S`def commit_index(match, log, term, current=0):
    """match: how far each node (leader too) matches"""
    for i in range(len(log), current, -1):
        have = sum(m >= i for m in match)
        if have > len(match) // 2⟪ and log[i - 1] == term¦⟫:
            return i
    return current

print(commit_index([4, 4, 2, 2, 1], [1, 1, 2, 2], 2))
`, [['commit_index([4,4,4,2,1], [1,1,2,2], 2)', 4], ['commit_index([4,4,2,2,1], [1,1,2,2], 2)', 0, 'Index 2 is on a majority but is from an earlier term.'], ['commit_index([3,3,3], [1,1,1], 1, 1)', 3]],
    ['Also require the entry at <code>i</code> to be from <code>term</code>.']),
  quiz('<p>Raft needs a majority.</p>', 'How many machines may fail in a group of 4, and in a group of 5?',
    ['2 and 2', '1 and 2', '2 and 3'], 1, 'A majority of 4 is 3, of 5 is 3. The fourth machine adds cost and no extra tolerance, so groups are usually odd. Real systems add much more (timeouts, saving to disk, snapshots): use a tested library.',
    { 0: 'With 2 of 4 gone, 2 is not a majority.', 2: 'With 3 of 5 gone only 2 remain.' }),
]);

const observe = lesson('base-observe', 'logs, metrics and traces', 40, 'finding out what a running system is doing', [
  code(`<p>A <b>log</b> is a record of something that happened. Make it data, one JSON object a line, so a machine can
    search it. A <b>request id</b> on every line ties one request together. Never log keys or passwords.</p>`,
    'Write <code>log</code>: return one JSON line holding everything passed in, with secrets hidden.',
    S`import json

SECRET = {"password", "token", "key"}

def log(event, request_id, **fields):
    ⟪safe = {k: "***" if k in SECRET else v
            for k, v in fields.items()}
    return json.dumps({"event": event, "request_id": request_id, **safe})¦return f"{event} {fields}"⟫

print(log("login", "r1", user="ana", password="tern"))
`, [['json.loads(log("e", "r9", ms=4, token="abc"))', v => v && v.event === 'e' && v.request_id === 'r9' && v.ms === 4 && v.token === '***' || 'Got ' + JSON.stringify(v)]], ['Build a new dictionary, replacing the secret values.'], { setup: 'import json' }),
  code(`<p><b>Metrics</b> are numbers over time. For latency the average hides the pain. A <b>percentile</b> does not: p99 is
    the time that 99 requests in 100 beat or equal. The simple “nearest rank” method takes the value at position
    ⌈p/100 × n⌉ of the sorted list.</p>`, 'Write <code>percentile</code>.',
    S`import math, statistics
import show

def percentile(xs, p):
    ⟪return sorted(xs)[math.ceil(p * len(xs) / 100) - 1]¦return sum(xs) / len(xs)⟫

ms = [20] * 95 + [900] * 5
show.plot(sorted(ms), title="100 requests, in ms")
print(statistics.mean(ms), percentile(ms, 50), percentile(ms, 99))
`, [['[percentile([20]*95 + [900]*5, p) for p in (50, 95, 99)]', [20, 20, 900]], ['percentile([3, 1, 2], 100)', 3], ['percentile([3, 1, 2], 1)', 1]], ['Sort, work out the rank, subtract 1 for the position.']),
  code(`<p>A <b>trace</b> follows one request through its parts. Each <b>span</b> records when it ran and which span called it. The time a
    span spends itself, not in its children, shows where to look.</p>`, 'Return the name of the span with the most self time. Children here do not overlap.',
    S`spans = [("request", 0, 500, None),
         ("auth", 10, 30, "request"),
         ("report", 40, 480, "request"),
         ("query", 50, 120, "report"),
         ("render", 130, 470, "report")]

def slowest(spans):
    own = {n: e - s for n, s, e, _ in spans}
    ⟪for n, s, e, parent in spans:
        if parent:
            own[parent] -= e - s¦pass⟫
    return max(own, key=own.get)

print(slowest(spans))
`, [['slowest(spans)', 'render'], ['slowest([("a", 0, 100, None), ("b", 0, 30, "a")])', 'a']], ['Take each child’s duration off its parent.'], { files: {} }),
  quiz('<p>A service promises 99.9% of requests succeed over 30 days. It served 2,000,000.</p>', 'How many failures may there be before the promise is broken?',
    ['200', '2,000', '20,000'], 1, 'One tenth of a percent is 2,000. This is the <b>error budget</b>. Alert when it is being spent fast, on what users feel, and not on every busy processor.',
    { 0: 'That would be 99.99%.', 2: 'That would be 99%.' }),
]);

const SVC = S`import sqlite3, threading
lock = threading.Lock()
db = sqlite3.connect(":memory:", check_same_thread=False)
db.execute("""CREATE TABLE jobs(id INTEGER PRIMARY KEY,
  key TEXT UNIQUE, body TEXT, state TEXT DEFAULT 'queued',
  tries INTEGER DEFAULT 0, hidden_until REAL DEFAULT 0,
  result TEXT)""")
`;
const svcf = { files: { 'store.py': SVC } };

const capstone = lesson('base-capstone', 'capstone: a job service', 60, 'submit, claim, retry, run with several workers, and report', [
  code(`<p>You will build a service that accepts slow work, such as making previews of recordings. Submitting must be safe
    to retry: the client sends a key, and the same key gives the same job.</p>`, 'Write <code>submit</code>, returning the job id.',
    S`from store import db, lock

def submit(key, body):
    with lock:
        ⟪db.execute("INSERT OR IGNORE INTO jobs(key, body) "
                   "VALUES (?, ?)", (key, body))
        return db.execute("SELECT id FROM jobs WHERE key = ?",
                          (key,)).fetchone()[0]¦return db.execute("INSERT INTO jobs(body) VALUES (?)",
                          (body,)).lastrowid⟫

print(submit("k1", "preview 4"), submit("k1", "preview 4"))
`, [['(submit("a", "x") == submit("a", "x"), submit("b", "x") != submit("a", "x"))', [true, true]]], ['The <code>key</code> column is unique: <code>INSERT OR IGNORE</code>, then select.'], svcf),
  code(`<p>Claiming must give a job to one worker only, with a lease that runs out if the worker dies. Finding and marking
    happen under one lock. (In PostgreSQL: <code>SELECT ... FOR UPDATE SKIP LOCKED</code>.)</p>`, 'Write <code>claim</code>.',
    S`from store import db, lock

for i in range(3):
    db.execute("INSERT INTO jobs(body) VALUES (?)", (f"job {i}",))

def claim(now, lease=30):
    with lock:
        row = db.execute(
            "SELECT id, body FROM jobs WHERE state = 'queued' "
            ⟪"OR (state = 'running' AND hidden_until <= ?) "¦⟫
            "ORDER BY id LIMIT 1"⟪, (now,)¦⟫).fetchone()
        if row:
            db.execute(
                "UPDATE jobs SET state = 'running', "
                "tries = tries + 1, hidden_until = ? WHERE id = ?",
                (now + lease, row[0]))
        return row
`, [['[claim(0), claim(1), claim(2), claim(3)]', [[1, 'job 0'], [2, 'job 1'], [3, 'job 2'], null]], ['claim(31)', [1, 'job 0'], 'A lease that ran out must be claimable again.']],
    ['A second kind of claimable job: running, but its lease has passed.'], svcf),
  code(`<p>Now the workers. Each claims, works, and records the result. A job that raises goes back to <code>queued</code>,
    or to <code>dead</code> after three tries.</p>`, 'Fill in the success and failure branches.',
    S`import threading
from store import db, lock

def claim():
    with lock:
        row = db.execute("SELECT id, body, tries FROM jobs WHERE "
                         "state='queued' ORDER BY id").fetchone()
        if row:
            db.execute("UPDATE jobs SET state='running', "
                       "tries=tries+1 WHERE id=?", (row[0],))
        return row

def mark(i, state, result=None):
    with lock:
        db.execute("UPDATE jobs SET state=?, result=? WHERE id=?",
                   (state, result, i))

def worker(handle):
    while (job := claim()):
        i, body, tries = job
        try:
            result = handle(body)
            ⟪mark(i, "done", result)¦pass⟫
        except Exception:
            ⟪mark(i, "dead" if tries + 1 >= 3 else "queued")¦pass⟫

def shout(body):
    if body == "bad":
        raise ValueError(body)
    return body.upper()

for b in ["rain", "bad", "tram", "surf"]:
    db.execute("INSERT INTO jobs(body) VALUES (?)", (b,))
ts = [threading.Thread(target=worker, args=(shout,))
      for _ in range(3)]
for t in ts: t.start()
for t in ts: t.join()
print(db.execute("SELECT body, state, tries FROM jobs").fetchall())
`, [['db.execute("SELECT state, result FROM jobs ORDER BY id").fetchall()', [['done', 'RAIN'], ['dead', null], ['done', 'TRAM'], ['done', 'SURF']]], ['db.execute("SELECT tries FROM jobs WHERE body = \'bad\'").fetchone()[0]', 3]],
    ['<code>tries</code> was read before this attempt, so add 1.'], svcf),
  code(`<p>Last, a status report a person can act on: counts by state, how long the oldest waiting job has waited, and the
    p95 of finished durations. A growing oldest age says workers are falling behind.</p>`, 'Write <code>stats</code>.',
    S`import math

jobs = [{"state": "done", "created": 0, "seconds": s}
        for s in range(1, 41)]
jobs += [{"state": "queued", "created": 50},
         {"state": "queued", "created": 80},
         {"state": "dead", "created": 10}]

def stats(jobs, now):
    counts = {}
    for j in jobs:
        ⟪counts[j["state"]] = counts.get(j["state"], 0) + 1¦pass⟫
    waiting = [now - j["created"] for j in jobs
               if j["state"] == "queued"]
    took = sorted(j["seconds"] for j in jobs if j["state"] == "done")
    p95 = ⟪took[math.ceil(95 * len(took) / 100) - 1]¦0⟫ if took else None
    return counts, ⟪max(waiting, default=0)¦0⟫, p95

print(stats(jobs, 100))
`, [['stats(jobs, 100)', v => v && v[0].done === 40 && v[0].queued === 2 && v[0].dead === 1 && v[1] === 50 && v[2] === 38 || 'Expected 40 done, 2 queued, 1 dead, oldest 50 and p95 38. Got ' + JSON.stringify(v)], ['stats([], 5)', v => JSON.stringify(v) === '[{},0,null]' || 'With no jobs it gave ' + JSON.stringify(v)]],
    ['The oldest wait is the largest of the waits.']),
  quiz('<p>A worker is slow, not dead. Its lease runs out, another claims the job, and then the first one finishes too.</p>', 'What protects you?',
    ['A longer lease is enough', 'Each claim gets a number, a result is accepted only with the latest one, and the work itself is safe to repeat', 'The lock in Python'], 1,
    'This is a <b>fencing token</b>. A longer lease only makes it rarer and slows recovery. A lock inside one process knows nothing about another machine.',
    { 0: 'Any lease can be outlived.', 2: 'It does not reach across processes, and both finished at different times anyway.' }),
]);

export default [sizing, raft, observe, capstone];
