// Chapter 1: what travels over the wire, resources, and JSON you can trust.
import { S, code, quiz, lesson, net } from './lib.js';

const http = lesson('api-http', 'http by hand', 30, 'the text inside a request and a response, then a real server on your own machine', [
  code(`<p>When one program asks another for something over the web, it sends plain text. The one asking is the <b>client</b>,
    the one answering is the <b>server</b>. The rules for that text are called <b>HTTP</b>.</p>
    <p>The first line says what is wanted: a <b>method</b> (the verb), a <b>path</b> (the thing) and the version.
    Lines end with the two characters <code>\\r\\n</code>.</p>`,
    'Finish <code>request_line</code>: give back the three parts of the first line.',
    S`raw = ("GET /takes/7 HTTP/1.1\r\n"
       "Host: localhost:8000\r\n"
       "Accept: application/json\r\n"
       "\r\n")

def request_line(text):
    ⟪first = text.split("\r\n")[0]
    method, path, version = first.split(" ")
    return method, path, version¦pass⟫

print(request_line(raw))
`, [['request_line(raw)', ['GET', '/takes/7', 'HTTP/1.1']], ['request_line("PUT /a HTTP/1.1\\r\\n\\r\\n")', ['PUT', '/a', 'HTTP/1.1']]],
    ['Split the text at <code>"\\r\\n"</code> and keep piece 0.', 'Then split that line at the spaces.']),
  code(`<p>After the first line come <b>headers</b>, one <code>Name: value</code> pair a line: notes about the message.
    Then an empty line. Whatever follows it is the <b>body</b>, the cargo.</p>
    <p>Header names ignore capitals, so store them in lower case. A value may itself contain a colon, as in
    <code>localhost:8000</code>.</p>`,
    'Finish <code>parse</code>: return the headers as a dictionary and the body as a string.',
    S`def parse(text):
    head, body = text.split("\r\n\r\n", 1)
    headers = {}
    for line in head.split("\r\n")[1:]:
        ⟪name, value = line.split(":", 1)
        headers[name.lower()] = value.strip()¦pass⟫
    return headers, body

msg = ("POST /takes HTTP/1.1\r\nHost: localhost:8000\r\n"
       "Content-Type: text/plain\r\n\r\nrain on tin")
print(parse(msg))
`, [['parse(msg)[0]', v => v && v.host === 'localhost:8000' && v['content-type'] === 'text/plain' || 'Expected the keys host and content-type in lower case, and host to keep its :8000. You have ' + JSON.stringify(v)], ['parse(msg)[1]', 'rain on tin']],
    ['<code>line.split(":", 1)</code> splits at the first colon only.', 'Use <code>.strip()</code> to drop the space after the colon.']),
  code(`<p>A response looks the same, except that the first line carries a <b>status code</b>: 200 for fine, 404 for not
    found. <code>Content-Length</code> tells the client how many <b>bytes</b> of body to read.</p>
    <p>A character is not always one byte. <code>é</code> takes two in UTF-8, so counting characters cuts the end off.</p>`,
    'This builder has a bug that only shows with some text. Fix the length.',
    S`def response(status, reason, text):
    body = text.encode("utf-8")
    head = (f"HTTP/1.1 {status} {reason}\r\n"
            "Content-Type: text/plain; charset=utf-8\r\n"
            f"Content-Length: {⟪len(body)¦len(text)⟫}\r\n"
            "\r\n")
    return head.encode("ascii") + body

print(response(200, "OK", "café field"))
`, [['response(200, "OK", "café").split(b"\\r\\n\\r\\n")[0].split(b"Content-Length: ")[1]', v => String(v).includes("'5'") || 'For "café" the length header says ' + v + ', but the body is 5 bytes long.'], ['response(404, "Not Found", "no")[:22] == b"HTTP/1.1 404 Not Found"', true]],
    ['Which of the two variables holds bytes?']),
  code(`<p>Python can do the text handling for you. In <code>http.server</code> you write a class with one method per verb.
    <code>127.0.0.1</code> is <b>loopback</b>: your machine talking to itself. Port <code>0</code> means “any free port”.</p>
    <p>The file <code>loop.py</code> (see the tab) starts the server in the background and makes a request with
    <code>http.client</code>.</p>`,
    'Answer <code>/hello</code> with status 200 and the body <code>hi</code>. Anything else gets 404.',
    S`from http.server import BaseHTTPRequestHandler
from loop import serve, call

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        ⟪ok = self.path == "/hello"
        body = b"hi" if ok else b"not here"
        self.send_response(200 if ok else 404)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)¦self.send_response(500)
        self.end_headers()⟫

port = serve(Handler)
status, headers, body = call(port, "GET", "/hello")
print(status, body)
`, [['call(port, "GET", "/hello")[::2] == (200, b"hi")', true, 'Send 200, the headers, then write b"hi".'], ['call(port, "GET", "/nothing")[0]', 404], ['call(port, "GET", "/hello")[1].get("content-length")', '2', 'Send a Content-Length header.']],
    ['Order matters: <code>send_response</code>, <code>send_header</code>, <code>end_headers</code>, then <code>wfile.write</code>.', 'The path asked for is in <code>self.path</code>.'], net),
  quiz('<p>A server says <code>Content-Length: 100</code> and then sends 60 bytes and stops, keeping the connection open.</p>',
    'What does a careful client see?', ['It waits for the other 40 bytes until its timeout runs out', 'It accepts the 60 bytes as the whole answer', 'The server gets an error at once'], 0,
    'The header is a promise. The client keeps reading until it has 100 bytes, so a wrong length shows up as a hang or a cut-off error. This is why every client needs a timeout.',
    { 1: 'It was told to expect 100, and it believes that.', 2: 'Nothing checks the promise on the sending side.' }),
], { chapter: 'http by hand', chapterNote: 'what goes over the wire' });

const rest = lesson('api-rest', 'resources and verbs', 30, 'REST: paths name things, methods say what to do, status codes say what happened', [
  quiz(`<p>Most web APIs follow a style called <b>REST</b>: a path names a thing (<code>/recordings/7</code>) and the method
    says what to do with it. <code>GET</code> reads, <code>POST</code> creates, <code>PUT</code> replaces,
    <code>PATCH</code> changes part, <code>DELETE</code> removes.</p>
    <p>A method is <b>idempotent</b> when doing it twice leaves things as doing it once would.</p>`,
    'A network drops and you cannot tell whether your request arrived. Which one is risky to send again blindly?',
    ['PUT /recordings/7', 'DELETE /recordings/7', 'POST /recordings', 'GET /recordings/7'], 2,
    'POST makes a new thing each time, so a repeat may leave two. The other three end in the same state however often they run.',
    { 0: 'Replacing 7 with the same content twice gives the same 7.', 1: 'The second delete may answer 404, but the state is the same: 7 is gone.', 3: 'Reading changes nothing.' }),
  code(`<p>A <b>router</b> turns method and path into an action. Keep it a plain function first: no network, easy to test.</p>
    <p>Status codes worth knowing: 200 fine, 201 created, 204 done with nothing to say, 404 no such thing,
    405 the thing exists but not that verb.</p>`,
    'Fill in the two missing branches: <code>POST /recordings</code> and <code>DELETE /recordings/id</code>.',
    S`db = {1: {"title": "gulls"}, 2: {"title": "lift shaft"}}

def route(method, path, data=None):
    parts = path.strip("/").split("/")
    if parts[0] != "recordings" or len(parts) > 2:
        return 404, None
    if len(parts) == 1:
        if method == "GET":
            return 200, list(db.values())
        ⟪if method == "POST":
            new = max(db, default=0) + 1
            db[new] = data
            return 201, {"id": new}¦# POST goes here⟫
        return 405, None
    key = int(parts[1])
    if key not in db:
        return 404, None
    if method == "GET":
        return 200, db[key]
    ⟪if method == "DELETE":
        del db[key]
        return 204, None¦# DELETE goes here⟫
    return 405, None

print(route("POST", "/recordings", {"title": "tram"}))
`, [['route("POST", "/recordings", {"title": "x"})[0]', 201], ['(lambda r: route("GET", "/recordings/%d" % r[1]["id"]))(route("POST", "/recordings", {"title": "y"}))[1]["title"]', 'y', 'The new id must lead to the data you posted.'], ['[route("DELETE", "/recordings/1")[0], route("DELETE", "/recordings/1")[0]]', [204, 404]], ['route("PUT", "/recordings")[0]', 405]],
    ['A new id is one more than the largest in <code>db</code>.', '<code>del db[key]</code> removes an entry.']),
  code(`<p><code>PUT</code> sends the whole new thing: fields you leave out are gone. <code>PATCH</code> sends only what
    changes.</p>`, 'Write both. Neither may change the dictionary it was given.',
    S`def put(old, new):
    ⟪return dict(new)¦return {**old, **new}⟫

def patch(old, changes):
    ⟪return {**old, **changes}¦old.update(changes)
    return old⟫

take = {"title": "rain", "seconds": 90}
print(put(take, {"title": "hail"}), patch(take, {"seconds": 5}))
`, [['put({"a": 1, "b": 2}, {"a": 9})', v => JSON.stringify(v) === '{"a":9}' || 'put kept a field the new version left out: ' + JSON.stringify(v)], ['(lambda o: (patch(o, {"a": 9})["a"], patch(o, {"a": 9})["b"], o["a"]))({"a": 1, "b": 2})', [9, 2, 1], 'The original must stay as it was.']],
    ['<code>{**old, **changes}</code> builds a new dictionary.']),
  code(`<p>Now put a router on the wire. A <code>POST</code> body arrives in <code>self.rfile</code>, and you must read
    exactly <code>Content-Length</code> bytes. A 201 answer should say where the new thing lives, in a
    <code>Location</code> header.</p>`,
    'Finish <code>do_POST</code>: store the text, answer 201 with <code>Location: /notes/&lt;id&gt;</code>.',
    S`from http.server import BaseHTTPRequestHandler
from loop import serve, call

notes = []

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        ⟪n = int(self.headers["Content-Length"])
        notes.append(self.rfile.read(n).decode())
        self.send_response(201)
        self.send_header("Location", f"/notes/{len(notes)}")
        self.send_header("Content-Length", "0")
        self.end_headers()¦self.send_response(501)
        self.end_headers()⟫

port = serve(Handler)
print(call(port, "POST", "/notes", "wind in wires")[:2])
`, [['call(port, "POST", "/notes", "a")[0]', 201], ['(call(port, "POST", "/notes", "kettle")[1].get("location"), notes[-1], len(notes))', v => Array.isArray(v) && v[0] === '/notes/' + v[2] && v[1] === 'kettle' || 'Got: ' + JSON.stringify(v)]],
    ['<code>self.rfile.read(n)</code> gives bytes: decode them.', 'Reading without a number waits for the connection to close.'], net),
  quiz('<p>A colleague ships <code>GET /recordings/delete?id=7</code>. It works in the browser.</p>', 'What is the real danger?',
    ['GET is slower than DELETE', 'Caches, link previews and crawlers may call GET on their own, because GET promises to change nothing', 'The id is too short'], 1,
    'Software all along the way treats GET as safe to repeat and to fetch early. A link checker could empty your archive.', { 0: 'Speed is about the same.', 2: 'Length is not the problem here.' }),
]);

const json = lesson('api-json', 'json and validation', 30, 'the common data format, its traps, and refusing bad input with a useful answer', [
  code(`<p><b>JSON</b> is the usual body of an API: objects, lists, strings, numbers, <code>true</code>,
    <code>false</code> and <code>null</code>. <code>json.dumps</code> writes it, <code>json.loads</code> reads it.</p>
    <p>A round trip is not always faithful. Keys become strings and tuples become lists.</p>`,
    'Write <code>load_levels</code>: the text maps channel numbers to levels. Give back a dictionary with <b>int</b> keys.',
    S`import json

sent = json.dumps({1: 0.5, 2: 0.8})
print(sent, json.loads(sent))

def load_levels(text):
    ⟪return {int(k): v for k, v in json.loads(text).items()}¦return json.loads(text)⟫
`, [['sorted(load_levels(sent)) == [1, 2]', true, 'The keys are still strings.'], ['load_levels(\'{"16": 1}\')[16]', 1]],
    ['Build a new dictionary and call <code>int</code> on each key.']),
  code(`<p>Input from outside is never to be trusted. First question: is it JSON at all, and is it an object? Python
    also accepts <code>NaN</code> and <code>Infinity</code>, which the JSON standard does not allow. The hook
    <code>parse_constant</code> lets you refuse them.</p>`,
    'Return <code>(data, None)</code> for a good object and <code>(None, "a reason")</code> otherwise. Never crash.',
    S`import json

def refuse(word):
    raise ValueError(word + " is not JSON")

def read_body(raw):
    ⟪try:
        data = json.loads(raw, parse_constant=refuse)
    except ValueError as e:
        return None, str(e)
    if not isinstance(data, dict):
        return None, "expected an object"
    return data, None¦return json.loads(raw), None⟫
`, [['read_body(b\'{"a": 1}\')', v => v && v[0] && v[0].a === 1 && v[1] === null || 'A good body gave ' + JSON.stringify(v)], ['[read_body(x)[0] is None and bool(read_body(x)[1]) for x in (b"{oops", b"[1]", b\'{"g": NaN}\', b"\\xff")]', [true, true, true, true], 'In order: broken text, a list, NaN, bytes that are not text.']],
    ['A decode error and a bad byte are both kinds of <code>ValueError</code>.']),
  code(`<p>Second question: does the object have the right fields? Collect <b>every</b> problem, so the caller can fix
    them in one go. A trap: in Python <code>True</code> counts as an <code>int</code>.</p>`,
    'Report a problem for a title that is missing, not a string or blank, and for seconds that is not a number above 0.',
    S`def problems(d):
    out = {}
    t = d.get("title")
    if ⟪not isinstance(t, str) or not t.strip()¦t is None⟫:
        out["title"] = "needs some text"
    s = d.get("seconds")
    if ⟪type(s) not in (int, float) or s <= 0¦not isinstance(s, (int, float))⟫:
        out["seconds"] = "needs a number above 0"
    return out

print(problems({"title": "", "seconds": True}))
`, [['problems({"title": "a", "seconds": 2.5})', v => v && Object.keys(v).length === 0 || 'A good object was refused: ' + JSON.stringify(v)], ['[sorted(problems(x)) for x in ({}, {"title": " ", "seconds": True}, {"title": 5, "seconds": -1})]', [['seconds', 'title'], ['seconds', 'title'], ['seconds', 'title']]]],
    ['<code>type(True)</code> is <code>bool</code>, which is not in <code>(int, float)</code>.']),
  code(`<p>A field the API does not know is often a typing mistake: <code>secnds</code>. Silently ignoring it hides the
    mistake from the sender.</p>`, 'Add an <code>"unknown field"</code> entry for every key that is not allowed.',
    S`ALLOWED = {"title", "seconds", "tags"}

def unknown(d):
    ⟪return {k: "unknown field" for k in d if k not in ALLOWED}¦return {}⟫

print(unknown({"title": "x", "secnds": 4}))
`, [['unknown({"title": 1, "secnds": 4, "x": 0})', v => v && Object.keys(v).sort().join() === 'secnds,x' || 'Got ' + JSON.stringify(v)], ['len(unknown({"tags": []}))', 0]],
    ['Loop over the keys of <code>d</code>.']),
  quiz('<p>400 says the request is broken. 415 says the body type is not supported. 422 says the text parsed fine but the content makes no sense.</p>',
    'The body is valid JSON with <code>"seconds": -4</code>. Which status fits best?', ['200 with an error inside', '422', '500', '404'], 1,
    '422 tells the caller the syntax is fine and the values are not. Many APIs use 400 here, which is also defensible; what matters is that you pick one and say which field.',
    { 0: 'A 200 tells every tool in the path that it worked.', 2: '5xx means the server is at fault, and clients will retry.', 3: 'Nothing is missing.' }),
]);

export default [http, rest, json];
