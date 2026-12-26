// Chapter 3: many callers, money, change over time, and a client of your own.
import { S, code, quiz, lesson, net } from './lib.js';

const burst = { kind: 'plot', title: 'retries after one outage: everyone at once, or spread out', series: [{ name: 'no jitter', type: 'bars', x: [0, 1, 2, 3, 4, 5, 6, 7], y: [0, 100, 100, 0, 100, 0, 0, 0] }, { name: 'jitter', type: 'line', x: [0, 1, 2, 3, 4, 5, 6, 7], y: [0, 60, 48, 40, 33, 27, 20, 14] }], xlabel: 'seconds (a sketch, not a measurement)' };

const limits = lesson('api-limits', 'rate limits and backoff', 40, 'keeping one caller from eating the service, and waiting politely when told to', [
  quiz(`<p>A <b>rate limit</b> caps how often one caller may ask. The simplest kind counts requests in each clock minute
    and resets at the next.</p>`, 'With a limit of 100 a minute counted that way, how many can one caller get through in two seconds?',
    ['100', '200', '2'], 1, '100 at 0:59 and 100 more at 1:00. The counter resets on the boundary, so the limit can be doubled there. The next two methods fix it.',
    { 0: 'That holds inside one window. Try the boundary between two.', 2: 'Nothing spreads the requests out.' }),
  code(`<p>A <b>token bucket</b> holds up to <code>size</code> tokens and refills at <code>rate</code> a second. Each request
    takes one; an empty bucket means no. Bursts are allowed up to the size, the long-run speed is the rate.</p>
    <p>No timer is needed: work out the refill when a request arrives. Passing the time in makes it testable.</p>`,
    'Write <code>take</code>.',
    S`class Bucket:
    def __init__(self, size, rate):
        self.size, self.rate = size, rate
        self.tokens, self.last = size, 0.0

    def take(self, now):
        ⟪gained = (now - self.last) * self.rate
        self.tokens = min(self.size, self.tokens + gained)
        self.last = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True¦return True⟫

b = Bucket(3, 1)
print([b.take(0) for _ in range(5)])
`, [['(lambda b: [b.take(0), b.take(0), b.take(0), b.take(0), b.take(0.5), b.take(1.0), b.take(1.0)])(Bucket(3, 1))', [true, true, true, false, false, true, false]], ['(lambda b: [b.take(100) for _ in range(4)])(Bucket(3, 1))', [true, true, true, false], 'A long quiet spell must not fill the bucket past its size.']],
    ['Add the refill, but never above <code>size</code>.']),
  code(`<p>A <b>sliding window</b> asks: how many requests in the last 60 seconds, counted back from now? Keep their times
    and throw away the old ones. It is exact, and costs memory for every request.</p>
    <p>A refused caller should hear how long to wait. HTTP has <b>429 Too Many Requests</b> and a
    <code>Retry-After</code> header with seconds.</p>`,
    'Return <code>(True, 0)</code>, or <code>(False, seconds)</code> until the oldest request leaves the window.',
    S`from collections import deque

class Window:
    def __init__(self, limit, span):
        self.limit, self.span = limit, span
        self.times = deque()

    def ask(self, now):
        while self.times and self.times[0] <= now - self.span:
            self.times.popleft()
        if len(self.times) < self.limit:
            self.times.append(now)
            return True, 0
        ⟪return False, self.times[0] + self.span - now¦return False, self.span⟫

w = Window(2, 60)
print([w.ask(t) for t in (0, 10, 20, 61)])
`, [['(lambda w: [w.ask(t) for t in (0, 10, 20, 59, 60, 61)])(Window(2, 60))', [[true, 0], [true, 0], [false, 40], [false, 1], [true, 0], [false, 9]]]],
    ['The oldest time is <code>self.times[0]</code>. When does it fall out?']),
  code(`<p>The caller’s side. After a failure, wait, and double the wait each time: <b>exponential backoff</b>. If a
    thousand clients failed together they also return together, so add <b>jitter</b>: pick a random wait between zero
    and the doubled value. A <code>Retry-After</code> from the server wins.</p>`,
    'Write <code>delay(attempt, retry_after)</code>. Attempt 0 is the first retry.',
    S`import random

BASE, CAP = 0.5, 30.0

def delay(attempt, retry_after=None):
    if retry_after is not None:
        return float(retry_after)
    ⟪return random.uniform(0, min(CAP, BASE * 2 ** attempt))¦return BASE * 2 ** attempt⟫

print([round(delay(a), 2) for a in range(8)])
`, [['(lambda xs: (min(xs) < 0.5, max(xs) <= 2.0, len(set(xs)) > 100))([delay(2) for _ in range(300)])', [true, true, true], 'At attempt 2 the waits should be spread between 0 and 2.'], ['max(delay(40) for _ in range(300)) <= 30', true, 'There should be a cap.'], ['delay(1, 7)', 7]],
    ['<code>random.uniform(0, top)</code> where top is the doubled base, capped.'], undefined, { fig: burst }),
  quiz('<p>Your service is overloaded. Every client retries three times, and calls pass through three layers that each retry.</p>',
    'How many attempts can one user action become at the bottom, at worst?', ['9', '12', '64', '3'], 2,
    'Each layer makes up to 4 attempts, and 4 × 4 × 4 is 64. Retry in one layer, and give up sooner when most calls are failing.',
    { 0: 'Layers multiply, and the first try counts too.', 1: 'They multiply rather than add.', 3: 'That is one layer.' }),
], { chapter: 'living with traffic', chapterNote: 'living with many callers' });

const money = lesson('api-money', 'metering and billing', 35, 'counting use, charging once, and never losing a cent', [
  code(`<p>Binary floating point cannot hold 0.1 exactly, so sums of prices drift. Keep money as whole numbers of the
    smallest unit: cents. <b>Python’s</b> integers never overflow.</p>`, 'Make <code>total</code> exact. Prices arrive as strings like <code>"0.10"</code>, with two decimals.',
    S`from decimal import Decimal

def cents(price):
    ⟪return int(Decimal(price) * 100)¦return float(price) * 100⟫

def total(prices):
    return sum(cents(p) for p in prices)

print(0.1 + 0.2, total(["0.10", "0.20", "0.29"]))
`, [['total(["0.10"] * 3 + ["0.29"])', 59, 'Turn the string into cents without going through a float.', 0], ['(cents("0.29"), type(cents("0.29")).__name__)', [29, 'int']]],
    ['<code>Decimal("0.29") * 100</code> is exactly 29.']),
  code(`<p>Usage billing (like paying for model tokens) multiplies tiny unit prices by large counts. Add up the <b>units</b>
    first and round once at the end. Rounding each call loses or invents money.</p>`,
    'The price is in cents per million units. Return whole cents for all calls together, halves rounded up.',
    S`def bill(calls, per_million):
    ⟪units = sum(calls)
    return (units * per_million + 500_000) // 1_000_000¦return sum(round(c * per_million / 1e6) for c in calls)⟫

calls = [400] * 10000
print(bill(calls, 300), "cents")
`, [['bill([400] * 10000, 300)', 1200, 'Ten thousand small calls came out wrong.'], ['[bill([500000], 1), bill([499999], 1), bill([], 300)]', [1, 0, 0]]],
    ['<code>(a * b + 500_000) // 1_000_000</code> rounds half up using integers only.']),
  code(`<p>Usage reports are sent with retries, so the same report can arrive twice. Give each event an id and count each
    id once. An operation that is safe to repeat like this is made <b>idempotent</b>.</p>`,
    'Add an event’s units only the first time its id is seen. Return whether it was new.',
    S`seen, used = set(), {}

def record(event_id, account, units):
    ⟪if event_id in seen:
        return False
    seen.add(event_id)¦pass⟫
    used[account] = used.get(account, 0) + units
    return True

print(record("e1", "ana", 5), record("e1", "ana", 5), used)
`, [['(record("z1", "bo", 5), record("z1", "bo", 5), record("z2", "bo", 2), used["bo"])', [true, false, true, 7]]],
    ['Look in <code>seen</code> before adding.']),
  code(`<p>For requests that charge money, the client sends an <b>Idempotency-Key</b> header: one fresh value per intended
    charge, the same on each retry. The server saves the answer and replays it. The same key with a different amount is a
    mistake: refuse with 422.</p>`, 'Write <code>charge</code>.',
    S`done, ledger = {}, []

def charge(key, account, amount):
    ⟪if key in done:
        request, answer = done[key]
        if request != (account, amount):
            return 422, None
        return answer¦pass⟫
    ledger.append((account, amount))
    answer = (201, len(ledger))
    ⟪done[key] = ((account, amount), answer)¦pass⟫
    return answer

print(charge("k1", "ana", 500), charge("k1", "ana", 500), ledger)
`, [['(charge("a", "x", 5), charge("a", "x", 5), len([1 for e in ledger if e == ("x", 5)]))', v => JSON.stringify(v[0]) === JSON.stringify(v[1]) && v[2] === 1 || 'Two calls with one key gave ' + JSON.stringify(v[0]) + ' and ' + JSON.stringify(v[1]) + ', and ' + v[2] + ' charges.'], ['(charge("b", "y", 5), charge("b", "y", 900)[0])[1]', 422]],
    ['Save both what was asked and what you answered.']),
  quiz('<p>A server takes the money first and saves the idempotency key after. It crashes in between.</p>', 'What happens on the retry?',
    ['Nothing, the key protects it', 'The person is charged again', 'The retry gets a 404'], 1,
    'The charge and the record of it must be saved together, in one database transaction. With an outside payment service, pass your key on to them as well.',
    { 0: 'The key was never saved.', 2: 'The retry looks like a brand new request.' }),
]);

const design = lesson('api-design', 'designing for change', 35, 'changing an api without breaking the people who use it', [
  code(`<p>A list may hold a million rows, so it is served in <b>pages</b>. “Skip 40, take 20” (an offset) breaks while the
    list changes. A <b>cursor</b> says “continue after this item”, and stays right.</p>`,
    'Return up to <code>n</code> items with an id above <code>after</code>, and the next cursor, or <code>None</code> at the end.',
    S`items = [{"id": i} for i in range(1, 8)]

def page(items, after=0, n=3):
    rest = sorted((x for x in items
                   ⟪if x["id"] > after¦⟫), key=lambda x: x["id"])
    out = rest[:n]
    more = len(rest) > n
    return out, ⟪out[-1]["id"] if more else None¦None⟫

first, cur = page(items)
print(first, cur)
`, [['(lambda r: ([x["id"] for x in r[0]], r[1]))(page(items))', [[1, 2, 3], 3]], ['(lambda r: ([x["id"] for x in r[0]], r[1]))(page([x for x in items if x["id"] != 2], 3))', [[4, 5, 6], 6], 'Deleting an early item must not shift the next page.'], ['page(items, 6)[1]', null], ['page(items, 4)[1]', null, 'A page that exactly empties the list has no next cursor.']],
    ['Filter before sorting and slicing.', 'There is more only if <code>rest</code> is longer than <code>n</code>.']),
  quiz('<p>Page 1 showed items 1 to 20 using offsets. Before page 2 is fetched, item 3 is deleted.</p>', 'What does “skip 20, take 20” miss?',
    ['Item 21', 'Item 40', 'Nothing'], 0, 'Everything moved up one place, so item 21 now sits in position 20 and is skipped. An insert would show an item twice instead.',
    { 1: 'Page 3 might reach it.', 2: 'Count the positions again after the delete.' }),
  code(`<p>An error should tell a program what happened and tell a person what to do. A standard shape, <b>problem
    details</b> (RFC 9457), has <code>type</code>, <code>title</code>, <code>status</code> and <code>detail</code>. Never
    put stack traces or database messages in it.</p>`,
    'Build the problem. For status 500 and above the detail must be the fixed text <code>"internal error"</code>.',
    S`def problem(status, title, detail):
    ⟪if status >= 500:
        detail = "internal error"¦pass⟫
    return {
        "type": "about:blank", "title": title,
        "status": status, "detail": detail,
    }

print(problem(500, "Server error", "no column 'pw_hash'"))
`, [['problem(500, "x", "secret table")["detail"]', 'internal error'], ['problem(404, "Not Found", "no recording 9")["detail"]', 'no recording 9']],
    ['Replace the detail before building the dictionary.']),
  quiz('<p>You may change an API that strangers already depend on.</p>', 'Which change is likely to break them?',
    ['Adding an optional request field', 'Adding a field to the response', 'Renaming <code>seconds</code> to <code>duration</code>', 'Adding a new endpoint'], 2,
    'Removing or renaming breaks. Adding is safe when clients ignore what they do not know. For breaking changes, serve a new version (such as <code>/v2</code>) beside the old one, and announce an end date.',
    { 0: 'Old requests stay valid.', 1: 'Safe for clients written to ignore extra fields.', 3: 'Nobody calls it yet.' }),
  code(`<p>The reader’s half of that bargain: take what you need and ignore the rest.</p>`,
    'This client crashes as soon as the server adds a field, or sends an old answer without <code>tags</code>. Fix it.',
    S`from dataclasses import dataclass, field

@dataclass
class Take:
    id: int
    title: str
    tags: list = field(default_factory=list)

def from_json(d):
    ⟪return Take(d["id"], d["title"], d.get("tags", []))¦return Take(**d)⟫

print(from_json({"id": 1, "title": "surf", "new": True}))
`, [['from_json({"id": 1, "title": "a", "colour": "red"}).title', 'a'], ['from_json({"id": 2, "title": "b"}).tags', []]],
    ['Name the fields you want one by one.']),
]);

const FLAKY = S`from http.server import BaseHTTPRequestHandler
from loop import serve

plan = []     # statuses to give, then 200
seen = []     # (method, path, idempotency key)

class Flaky(BaseHTTPRequestHandler):
    def do_GET(self):
        seen.append((self.command, self.path,
                     self.headers.get("Idempotency-Key")))
        n = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(n)
        status = plan.pop(0) if plan else 200
        self.send_response(status)
        if status == 429:
            self.send_header("Retry-After", "7")
        self.end_headers()
        self.wfile.write(b'{"ok": true}')
    do_POST = do_GET

port = serve(Flaky)
`;
const flaky = { files: { ...net.files, 'flaky.py': FLAKY } };

const sdk = lesson('api-sdk', 'a small client library', 45, 'an SDK that times out, retries with care and walks pages', [
  code(`<p>An <b>SDK</b> is the library that makes your API pleasant to call. Its first jobs: set a <b>timeout</b> on
    everything, turn bad statuses into an exception carrying the status, and decode JSON.</p>
    <p><code>flaky.py</code> is a practice server whose answers you can order in advance.</p>`,
    'Write <code>request</code>: return the decoded body, or raise <code>APIError</code> for 400 and above.',
    S`import http.client, json
from flaky import port, plan, seen

class APIError(Exception):
    def __init__(self, status, headers=None):
        super().__init__(f"HTTP {status}")
        self.status, self.headers = status, headers or {}

def request(method, path, timeout=2):
    c = http.client.HTTPConnection("127.0.0.1", port,
                                   timeout=timeout)
    c.request(method, path)
    r = c.getresponse()
    data = r.read()
    c.close()
    ⟪if r.status >= 400:
        raise APIError(r.status, dict(r.getheaders()))
    return json.loads(data)¦return data⟫

print(request("GET", "/a"))
`, [['request("GET", "/a")', v => v && v.ok === true || 'Expected the decoded dictionary, got ' + JSON.stringify(v)], ['(plan.append(404), attempt())[1]', 404, 'A 404 must raise APIError with that status.']],
    ['Check <code>r.status</code> before decoding.'], { ...flaky, setup: 'def attempt():\n    try:\n        request("GET", "/x")\n    except APIError as e:\n        return e.status\n    return "no error"' }),
  code(`<p>Retry only what may succeed next time: 429 and 500, 502, 503, 504, and failed connections. A 400 will be just
    as wrong on the fifth try. Stop after a few attempts.</p>
    <p><code>sleep</code> is passed in, so tests need not wait.</p>`,
    'Wrap <code>call_once</code> with retries. Use the server’s <code>Retry-After</code> when there is one.',
    S`import time, random

class APIError(Exception):
    def __init__(self, status, retry_after=None):
        self.status, self.retry_after = status, retry_after

RETRY = {429, 500, 502, 503, 504}

def with_retries(call_once, tries=4, sleep=time.sleep):
    for attempt in range(tries):
        try:
            return call_once()
        except (APIError, ConnectionError, TimeoutError) as e:
            status = getattr(e, "status", None)
            ⟪if status is not None and status not in RETRY:
                raise
            if attempt == tries - 1:
                raise
            wait = getattr(e, "retry_after", None)
            if wait is None:
                wait = random.uniform(0, 0.5 * 2 ** attempt)
            sleep(wait)¦sleep(0)⟫
`, [['run([503, 429])', ['ok', 3, 7], 'Two failures, then success: expected the result, 3 calls, and a 7 second wait for the 429.'], ['run([400])', [400, 1, 0], 'A 400 must not be retried.'], ['run([500] * 9)', [500, 4, 0], 'Give up after four tries and let the error through.']],
    ['Re-raise with a bare <code>raise</code>.', 'On the last attempt there is nothing to wait for: raise.'],
    { setup: 'def run(codes):\n    n, waits = [0], []\n    def one():\n        n[0] += 1\n        if codes:\n            c = codes.pop(0)\n            raise APIError(c, 7 if c == 429 else None)\n        return "ok"\n    try:\n        r = with_retries(one, sleep=waits.append)\n    except APIError as e:\n        r = e.status\n    return [r, n[0], 7 if 7 in waits else 0]' }),
  code(`<p>A retried <code>POST</code> needs an idempotency key: made <b>once</b> per call of your method, sent unchanged on
    every attempt.</p>`, 'Put the key in the right place.',
    S`import uuid

def create(send, payload, tries=3):
    ⟪key = str(uuid.uuid4())¦pass⟫
    for attempt in range(tries):
        ⟪headers = {"Idempotency-Key": key}¦key = str(uuid.uuid4())
        headers = {"Idempotency-Key": key}⟫
        try:
            return send(payload, headers)
        except TimeoutError:
            if attempt == tries - 1:
                raise
`, [['keys_of(2)', [3, 1], 'Three attempts should carry one and the same key.'], ['keys_of(0) != keys_of(0) or first() != first()', true, 'Two separate calls need two different keys.']],
    ['Make the key above the loop.'],
    { setup: 'def keys_of(fails):\n    got = []\n    def send(p, h):\n        got.append(h["Idempotency-Key"])\n        if len(got) <= fails:\n            raise TimeoutError\n    create(send, {})\n    return [len(got), len(set(got))]\ndef first():\n    got = []\n    create(lambda p, h: got.append(h["Idempotency-Key"]), {})\n    return got[0]' }),
  code(`<p>Paging is busywork, so an SDK hides it. A <b>generator</b> (a function with <code>yield</code>) hands out items
    one at a time and fetches the next page only when needed.</p>`, 'Write <code>every</code>.',
    S`def every(fetch):
    """fetch(cursor) -> (items, next_cursor or None)"""
    ⟪cursor = None
    while True:
        items, cursor = fetch(cursor)
        yield from items
        if cursor is None:
            return¦items, cursor = fetch(None)
    yield from items⟫

pages = {None: ([1, 2], "b"), "b": ([3], None)}
print(list(every(pages.get)))
`, [['list(every(pages.get))', [1, 2, 3]], ['(lambda asked: (next(every(lambda c: (asked.append(c), pages[c])[1])), len(asked))[1])([])', 1, 'Taking one item should fetch one page only.']],
    ['Loop: fetch, <code>yield from</code> the items, stop when the cursor is <code>None</code>.']),
  quiz('<p>A <code>POST</code> times out. No response arrived.</p>', 'What does the client know about the server?',
    ['The request failed', 'Nothing: it may have done the work, partly or fully, or never heard of it', 'The server is down'], 1,
    'A timeout is an unknown outcome. That is why retries of writes need idempotency keys.', { 0: 'The answer may be lost on the way back.', 2: 'It may only be slow.' }),
]);

const BASE_APP = S`import json

KEYS = {"k-ana": "ana", "k-bo": "bo"}
takes = []      # {"id", "owner", "title"}
replies = {}    # (owner, idempotency key) -> answer
spent = {}      # owner -> requests used
LIMIT = 20
`;

const capstone = lesson('api-capstone', 'capstone: a recordings api', 60, 'the whole module in one service, then on the wire', [
  code(`<p>You will build a small API for field recordings. Every handler gets the parts of a request and returns
    <code>(status, data)</code>. First the gatekeeper: who is this, and have they asked too often?</p>`,
    'Return <code>(owner, None)</code>, or <code>(None, status)</code>: 401 for a missing or unknown key, 429 once an owner has used <code>LIMIT</code> requests.',
    BASE_APP + S`
def gate(headers):
    ⟪auth = headers.get("Authorization", "")
    owner = KEYS.get(auth.removeprefix("Bearer "))
    if not auth.startswith("Bearer ") or owner is None:
        return None, 401
    if spent.get(owner, 0) >= LIMIT:
        return None, 429
    spent[owner] = spent.get(owner, 0) + 1
    return owner, None¦return "ana", None⟫
`, [['gate({"Authorization": "Bearer k-bo"})', ['bo', null]], ['[gate({})[1], gate({"Authorization": "Bearer no"})[1], gate({"Authorization": "k-bo"})[1]]', [401, 401, 401]], ['[gate({"Authorization": "Bearer k-ana"})[1] for _ in range(21)][-2:]', [null, 429]]],
    ['The header reads <code>Bearer k-ana</code>.', 'Count after deciding to allow.']),
  code(`<p>Now create. Refuse a bad body with 422. A repeat with the same <code>Idempotency-Key</code> from the same owner
    gets the saved answer and makes nothing new.</p>`, 'Write <code>create</code>.',
    BASE_APP + S`
def create(owner, headers, raw):
    key = (owner, headers.get("Idempotency-Key"))
    ⟪if key[1] and key in replies:
        return replies[key]¦pass⟫
    try:
        title = json.loads(raw)["title"].strip()
    except (ValueError, KeyError, TypeError, AttributeError):
        title = ""
    if not title:
        return 422, {"detail": "title is required"}
    ⟪take = {"id": len(takes) + 1, "owner": owner,
            "title": title}
    takes.append(take)
    answer = 201, take
    if key[1]:
        replies[key] = answer
    return answer¦return 201, {}⟫
`, [['(lambda a, b: (a[0], a == b, len(takes)))(create("ana", {"Idempotency-Key": "1"}, \'{"title": "dusk"}\'), create("ana", {"Idempotency-Key": "1"}, \'{"title": "dusk"}\'))', [201, true, 1]], ['(create("bo", {"Idempotency-Key": "1"}, \'{"title": "dawn"}\')[1]["owner"], len(takes))', ['bo', 2], 'Keys belong to their owner.'], ['[create("ana", {}, x)[0] for x in ("{", "[]", \'{"title": " "}\', \'{"title": 4}\')]', [422, 422, 422, 422]]],
    ['A take is <code>{"id", "owner", "title"}</code>.', 'Save the answer only when there is a key.']),
  code(`<p>Listing: an owner sees only their own takes, in pages, with a cursor. Forgetting that filter is one of the most
    common serious API holes.</p>`, 'Write <code>listing</code>.',
    BASE_APP + S`
for i, o in enumerate(["ana", "bo", "ana", "ana", "bo"], 1):
    takes.append({"id": i, "owner": o, "title": f"t{i}"})

def listing(owner, after=0, n=2):
    ⟪mine = [t for t in takes
            if t["owner"] == owner and t["id"] > after]
    out = mine[:n]
    nxt = out[-1]["id"] if len(mine) > n else None
    return 200, {"items": out, "next": nxt}¦return 200, {"items": takes[:n], "next": None}⟫
`, [['(lambda d: ([t["id"] for t in d["items"]], d["next"]))(listing("ana")[1])', [[1, 3], 3]], ['(lambda d: ([t["id"] for t in d["items"]], d["next"]))(listing("ana", 3)[1])', [[4], null]], ['[t["id"] for t in listing("bo")[1]["items"]]', [2, 5], 'bo must see only bo’s takes.']],
    ['Filter by owner and cursor together.']),
  code(`<p>Put it on the wire. <code>app.py</code> holds the finished <code>gate</code>, <code>create</code> and
    <code>listing</code>. One handler method can serve both verbs.</p>`,
    'Write <code>handle</code>: gate first, then route <code>POST /takes</code> and <code>GET /takes?after=N</code>, else 404. Send JSON.',
    S`import json
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit, parse_qs
from loop import serve, call
from app import gate, create, listing

class Handler(BaseHTTPRequestHandler):
    def handle_api(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n)
        url = urlsplit(self.path)
        owner, status = gate(self.headers)
        ⟪if status:
            data = {"detail": "refused"}
        elif url.path != "/takes":
            status, data = 404, {"detail": "no such path"}
        elif self.command == "POST":
            status, data = create(owner, self.headers, raw)
        else:
            q = parse_qs(url.query)
            after = int(q.get("after", ["0"])[0])
            status, data = listing(owner, after)¦status, data = 200, {}⟫
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = handle_api

port = serve(Handler)
auth = {"Authorization": "Bearer k-ana"}
for t in ("rain", "bell", "foghorn"):
    call(port, "POST", "/takes", json.dumps({"title": t}), auth)
print(call(port, "GET", "/takes", headers=auth)[2].decode())
`, [['call(port, "GET", "/takes")[0]', 401], ['call(port, "GET", "/nope", headers=auth)[0]', 404], ['(lambda d: ([t["title"] for t in d["items"]]))(json.loads(call(port, "GET", "/takes?after=2", headers=auth)[2]))', ['foghorn']], ['call(port, "POST", "/takes", "{}", auth)[0]', 422]],
    ['Check <code>status</code> from the gate before anything else.', '<code>parse_qs</code> gives lists: take item 0.'],
    { files: { ...net.files, 'app.py': BASE_APP.replace('LIMIT = 20', 'LIMIT = 100') + S`
def gate(headers):
    auth = headers.get("Authorization", "")
    owner = KEYS.get(auth.removeprefix("Bearer "))
    if not auth.startswith("Bearer ") or owner is None:
        return None, 401
    if spent.get(owner, 0) >= LIMIT:
        return None, 429
    spent[owner] = spent.get(owner, 0) + 1
    return owner, None

def create(owner, headers, raw):
    try:
        title = json.loads(raw)["title"].strip()
    except (ValueError, KeyError, TypeError, AttributeError):
        return 422, {"detail": "title is required"}
    takes.append({"id": len(takes) + 1, "owner": owner,
                  "title": title})
    return 201, takes[-1]

def listing(owner, after=0, n=2):
    mine = [t for t in takes
            if t["owner"] == owner and t["id"] > after]
    nxt = mine[n - 1]["id"] if len(mine) > n else None
    return 200, {"items": mine[:n], "next": nxt}
` } }),
  quiz('<p>Your service keeps all of its state in Python dictionaries. You start a second copy to share the load.</p>',
    'What goes wrong?', ['Nothing', 'Each copy has its own memory, so limits double, retries may create twice and lists differ', 'Python refuses to start'], 1,
    'State that must be shared belongs in a database or a shared store. The next module is about exactly that.', { 0: 'The two processes share nothing.', 2: 'It starts happily.' }),
]);

export default [limits, money, design, sdk, capstone];
