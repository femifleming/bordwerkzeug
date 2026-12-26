// Chapter 2: answers that arrive in pieces, and knowing who is asking.
import { S, code, quiz, lesson, net } from './lib.js';

const sse = lesson('api-sse', 'server-sent events', 35, 'one long response that delivers news as it happens', [
  code(`<p>Sometimes the server has things to say over time: a level meter, the words of a model as it writes. With
    <b>server-sent events</b> (SSE) the response stays open and carries small text messages.</p>
    <p>A message is some <code>field: value</code> lines followed by one empty line. The fields used most are
    <code>event</code> (a name) and <code>data</code>. Text with several lines needs one <code>data:</code> line each.</p>`,
    'Write <code>event(data, name=None)</code>.',
    S`def event(data, name=None):
    out = ""
    ⟪if name:
        out += f"event: {name}\n"
    for line in data.split("\n"):
        out += f"data: {line}\n"
    return out + "\n"¦return "data: " + data⟫

print(repr(event("loud", "level")))
`, [['event("a")', 'data: a\n\n'], ['event("x\\ny", "level")', 'event: level\ndata: x\ndata: y\n\n']],
    ['Start with the event line, if there is a name.', 'The message ends with an empty line, so the last two characters are <code>\\n\\n</code>.']),
  code(`<p>The reading side collects lines until the empty one, then hands out the message. A line starting with
    <code>:</code> is a comment, often sent to keep the connection awake. One space after the colon is dropped.
    With no <code>event</code> line the name is <code>message</code>.</p>`,
    'Finish the parser. It returns a list of <code>(name, data)</code> pairs.',
    S`def parse(text):
    out, name, data = [], "message", []
    for line in text.split("\n"):
        if line == "":
            if data:
                out.append((name, "\n".join(data)))
            name, data = "message", []
        elif not line.startswith(":"):
            field, _, value = line.partition(":")
            value = value.removeprefix(" ")
            ⟪if field == "event":
                name = value
            elif field == "data":
                data.append(value)¦pass⟫
    return out

print(parse(": hi\ndata: 1\n\nevent: end\ndata:  2\n\n"))
`, [['parse(": hi\\ndata: 1\\n\\nevent: end\\ndata:  2\\n\\n")', [['message', '1'], ['end', ' 2']]], ['parse("data: a\\ndata: b\\n\\ndata: cut off")', [['message', 'a\nb']]]],
    ['Two fields matter: <code>event</code> sets the name, <code>data</code> appends.']),
  code(`<p>The network does not respect your messages. Bytes arrive in <b>chunks</b> cut anywhere, even inside a word.
    A reader that parses each chunk alone works on your desk and fails in the field.</p>
    <p>The cure: keep a buffer, and take out only what is complete.</p>`,
    'This <code>feed</code> loses messages that are split across chunks. Repair it.',
    S`class Reader:
    def __init__(self):
        self.buf = ""

    def feed(self, chunk):
        ⟪self.buf += chunk
        done = []
        while "\n\n" in self.buf:
            block, self.buf = self.buf.split("\n\n", 1)
            done.append(block.removeprefix("data: "))
        return done¦return [b.removeprefix("data: ")
                for b in chunk.split("\n\n") if b]⟫

r = Reader()
for c in ["data: he", "llo\n", "\ndata: you\n\nda"]:
    print(r.feed(c))
`, [['(lambda r: [r.feed("data: he"), r.feed("llo\\n"), r.feed("\\ndata: you\\n\\nda"), r.feed("ta: z\\n\\n")])(Reader())', [[], [], ['hello', 'you'], ['z']], 'Nothing may be handed out before its empty line has arrived.']],
    ['Append the chunk to <code>self.buf</code> first.', 'While the buffer holds <code>\\n\\n</code>, split once: the front is a message, the rest stays.']),
  code(`<p>Serving SSE is an ordinary response with the type <code>text/event-stream</code> and no length. Write each
    message, then <code>flush</code>, or it sits in a buffer on your side.</p>`,
    'Send one event for each level, then an event named <code>end</code> with data <code>bye</code>.',
    S`from http.server import BaseHTTPRequestHandler
from loop import serve, call

LEVELS = [3, 9, 4]

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        ⟪for v in LEVELS:
            self.wfile.write(f"data: {v}\n\n".encode())
            self.wfile.flush()
        self.wfile.write(b"event: end\ndata: bye\n\n")¦pass⟫

port = serve(Handler)
print(call(port, "GET", "/meter")[2].decode())
`, [['call(port, "GET", "/meter")[2]', v => String(v).replace(/\\n/g, '\n').includes('data: 3\n\ndata: 9\n\ndata: 4\n\nevent: end\ndata: bye\n\n') || 'The stream was ' + v]],
    ['<code>wfile.write</code> takes bytes.'], net),
  quiz('<p>A browser’s <code>EventSource</code> reconnects by itself. If your messages carried <code>id:</code> lines, it sends the last one back in <code>Last-Event-ID</code>.</p>',
    'What should a good server do with it?', ['Ignore it and start from now', 'Send what came after that id, as far back as it has kept', 'Send everything from the beginning'], 1,
    'The id lets the client resume with no gap. You must decide how much history to keep, and say so when a client asks for more than that.',
    { 0: 'Then every dropped connection leaves a silent hole.', 2: 'The client would get duplicates, and the history may be huge.' }),
], { chapter: 'streaming and trust', chapterNote: 'pieces and proof' });

const frames = lesson('api-frames', 'websockets and binary frames', 40, 'two-way connections, their frames, and the compact numbers behind gRPC', [
  code(`<p>SSE goes one way. A <b>WebSocket</b> goes both ways. It begins as an HTTP request asking to
    <b>upgrade</b>, with a random <code>Sec-WebSocket-Key</code>. The server proves it understood: it glues a fixed
    string to the key, hashes with SHA-1 and writes the result in base64.</p>
    <p><b>Base64</b> writes any bytes using 64 safe characters. The fixed string and the example below come from the
    standard, RFC 6455.</p>`,
    'Compute <code>Sec-WebSocket-Accept</code>.',
    S`import base64, hashlib

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

def accept(key):
    ⟪digest = hashlib.sha1((key + GUID).encode()).digest()
    return base64.b64encode(digest).decode()¦return key⟫

print(accept("dGhlIHNhbXBsZSBub25jZQ=="))
`, [['accept("dGhlIHNhbXBsZSBub25jZQ==")', 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=']],
    ['<code>hashlib.sha1(bytes).digest()</code> gives 20 bytes.', 'Then <code>base64.b64encode</code>.']),
  code(`<p>After the upgrade, data travels in <b>frames</b>. For a whole text message the first byte is
    <code>0x81</code>. The second holds the length if it is below 126. Otherwise it says <code>126</code> and two
    bytes follow with the length, or <code>127</code> and eight. Big end first.</p>`,
    'Write <code>frame(text)</code> as a server sends it.',
    S`def frame(text):
    data = text.encode()
    n = len(data)
    if n < 126:
        head = bytes([0x81, n])
    ⟪elif n < 65536:
        head = bytes([0x81, 126]) + n.to_bytes(2, "big")
    else:
        head = bytes([0x81, 127]) + n.to_bytes(8, "big")¦else:
        head = bytes([0x81, n % 256])⟫
    return head + data

print(frame("hi").hex(" "))
`, [['frame("hi").hex()', '81026869'], ['frame("a" * 300)[:4].hex()', '817e012c'], ['(frame("a" * 70000)[:10].hex(), len(frame("a" * 70000)))', ['817f0000000000011170', 70010]]],
    ['<code>n.to_bytes(2, "big")</code> writes a number in two bytes.']),
  code(`<p>Frames from a client are <b>masked</b>: four key bytes, then each byte of the data XORed with the key, round
    and round. XOR with the same value twice gives the original back.</p>`,
    'Unmask a short client frame.',
    S`def read_short(f):
    n = f[1] & 0x7f
    key, data = f[2:6], f[6:6 + n]
    ⟪return bytes(b ^ key[i % 4]
                 for i, b in enumerate(data)).decode()¦return data.decode("latin-1")⟫

got = bytes.fromhex("818537fa213d7f9f4d5158")
print(read_short(got))
`, [['read_short(got)', 'Hello'], ['read_short(bytes([0x81, 0x82, 1, 2, 3, 4, ord("o") ^ 1, ord("k") ^ 2]))', 'ok']],
    ['<code>key[i % 4]</code> cycles through the four key bytes.']),
  code(`<p><b>gRPC</b> is another way to build APIs: you declare functions and message types in a file, and code for both
    sides is generated. It runs over HTTP/2 and usually packs messages as <b>Protocol Buffers</b>, bytes instead of
    text.</p>
    <p>Its whole numbers are <b>varints</b>: seven bits a byte, lowest first, and the top bit says “more follows”.</p>`,
    'Write the encoder for numbers from 0 upward.',
    S`def varint(n):
    out = bytearray()
    ⟪while n > 127:
        out.append((n & 0x7f) | 0x80)
        n >>= 7
    out.append(n)¦out.append(n & 0xff)⟫
    return bytes(out)

print(varint(150).hex(" "))
`, [['varint(150).hex()', '9601'], ['[varint(1).hex(), varint(127).hex(), varint(128).hex(), varint(300).hex()]', ['01', '7f', '8001', 'ac02']], ['varint(0).hex()', '00']],
    ['While more than seven bits are left: emit the low seven with the top bit set, then shift right by 7.']),
  code(`<p>A field on the wire is a <b>tag</b>, then the value. The tag is the field number shifted left by 3, plus the
    wire type: 0 for a varint, 2 for “a length, then that many bytes”. Field names are never sent.</p>`,
    'Encode an int field and a string field.',
    S`def varint(n):
    out = bytearray()
    while n > 127:
        out.append((n & 0x7f) | 0x80)
        n >>= 7
    return bytes(out + bytes([n]))

def int_field(num, value):
    ⟪return varint(num << 3 | 0) + varint(value)¦return varint(value)⟫

def str_field(num, text):
    data = text.encode()
    ⟪return varint(num << 3 | 2) + varint(len(data)) + data¦return data⟫

print((int_field(1, 150) + str_field(2, "testing")).hex(" "))
`, [['int_field(1, 150).hex()', '089601'], ['str_field(2, "testing").hex()', '120774657374696e67'], ['int_field(16, 1).hex()', '800101', 'The tag is a varint too.']],
    ['Tag first: <code>num << 3 | wire_type</code>.']),
  quiz('<p>A phone app shows the progress of a long export. Only the server has news.</p>', 'What is the simplest fit?',
    ['A WebSocket', 'Server-sent events', 'The app asking every 50 milliseconds'], 1,
    'One-way news over plain HTTP, with reconnection built into browsers. Choose a WebSocket when both sides talk often, and gRPC mostly between your own services, since browsers cannot speak it directly without a proxy.',
    { 0: 'It works, but you would own reconnecting and keep-alive for a channel you only use one way.', 2: 'Almost every request would bring nothing new.' }),
]);

const keys = lesson('api-keys', 'keys and signatures', 35, 'knowing who is calling, without keeping secrets you do not need', [
  code(`<p>An <b>API key</b> is a long random string that says which account is calling. Make it with
    <code>secrets</code>, never with <code>random</code>, which can be predicted.</p>
    <p>A <b>hash</b> such as SHA-256 turns any input into a fixed fingerprint that cannot be run backwards. Store the
    fingerprint only. If the table leaks, the keys do not.</p>`,
    'Write <code>new_key</code> and <code>who</code>.',
    S`import hashlib, secrets

table = {}   # hash of key -> account

def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()

def new_key(account):
    ⟪key = "ww_" + secrets.token_urlsafe(32)
    table[digest(key)] = account
    return key¦key = "ww_1"
    table[key] = account
    return key⟫

def who(key):
    ⟪return table.get(digest(key))¦return table.get(key)⟫

k = new_key("ana")
print(k[:7], who(k))
`, [['who(new_key("bo"))', 'bo'], ['who("ww_guess")', null], ['(lambda a, b: a != b and len(a) > 30)(new_key("c"), new_key("c"))', true, 'Every key must be new and long.'], ['(lambda k: k in str(table))(new_key("d"))', false, 'The key itself is sitting in the table.']],
    ['<code>secrets.token_urlsafe(32)</code> gives a fresh random string.']),
  code(`<p>Passwords are different: people choose short ones, so an attacker can guess millions. Use a deliberately
    <b>slow</b> hash with a random <b>salt</b> for each user, so equal passwords do not look equal. Python has
    <code>pbkdf2_hmac</code>; argon2 and scrypt are good choices where available.</p>`,
    'Write <code>store</code> and <code>check</code> with 600,000 rounds.',
    S`import hashlib, hmac, os

def slow(pw, salt):
    return hashlib.pbkdf2_hmac("sha256", pw.encode(),
                               salt, 600_000)

def store(pw):
    ⟪salt = os.urandom(16)
    return salt, slow(pw, salt)¦return b"", hashlib.sha256(pw.encode()).digest()⟫

def check(pw, record):
    salt, want = record
    ⟪return hmac.compare_digest(slow(pw, salt), want)¦return slow(pw, salt) == want⟫

print(check("tern", store("tern")))
`, [['(check("tern", store("tern")), check("turn", store("tern")))', [true, false]], ['store("a") != store("a")', true, 'Two users with one password got the same record: where is the salt?'], ['len(store("a")[0]) >= 16', true]],
    ['<code>os.urandom(16)</code> is a fine salt.', '<code>hmac.compare_digest</code> takes the same time wherever the first difference is.']),
  code(`<p>A <b>webhook</b> is a service calling <i>your</i> server to report something. How do you know it is them? Both
    sides share a secret, and the sender attaches an <b>HMAC</b>: a hash that can only be made with that secret.</p>
    <p>Sign the time together with the body, and refuse old messages, or a captured one can be replayed.</p>`,
    'Finish <code>verify</code>: right signature, and no older than 300 seconds.',
    S`import hashlib, hmac

SECRET = b"shared-secret"

def sign(t, body):
    msg = str(t).encode() + b"." + body
    return hmac.new(SECRET, msg, hashlib.sha256).hexdigest()

def verify(t, body, sig, now):
    ⟪if abs(now - t) > 300:
        return False
    return hmac.compare_digest(sign(t, body), sig)¦return sig != ""⟫

s = sign(1000, b'{"paid":true}')
print(verify(1000, b'{"paid":true}', s, 1010))
`, [['verify(1000, b"x", sign(1000, b"x"), 1010)', true], ['[verify(1000, b"y", sign(1000, b"x"), 1010), verify(1000, b"x", sign(1000, b"x"), 2000), verify(1005, b"x", sign(1000, b"x"), 1010)]', [false, false, false], 'In order: changed body, stale message, changed time.']],
    ['Check the age first, then compare <code>sign(t, body)</code> with <code>sig</code>.']),
  quiz('<p>A handler parses the webhook JSON, writes it out again with <code>json.dumps</code>, and verifies the signature of that.</p>',
    'Signatures sometimes fail for honest messages. Why?', ['HMAC is random', 'Writing the JSON again may change spacing or key order, and the signature covers the exact bytes', 'SHA-256 is too short for JSON'], 1,
    'Verify the raw bytes exactly as they arrived, and only then parse them.', { 0: 'The same secret and bytes always give the same HMAC.', 2: 'A hash takes input of any length.' }),
]);

const tokens = lesson('api-tokens', 'jwt and oauth', 40, 'signed tokens, the classic mistakes, and letting an app act for someone', [
  code(`<p>A <b>JSON Web Token</b> (JWT) is three base64 pieces joined by dots: a header naming the algorithm, a
    payload of claims (who, until when) and a signature over the first two. It uses the URL-safe alphabet with the
    <code>=</code> padding removed.</p>`,
    'Write <code>make</code> for the HS256 algorithm (HMAC with SHA-256).',
    S`import base64, hashlib, hmac, json

def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

def make(claims, secret):
    head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    body = b64(json.dumps(claims).encode())
    ⟪mac = hmac.new(secret, f"{head}.{body}".encode(),
                   hashlib.sha256).digest()
    return f"{head}.{body}.{b64(mac)}"¦return f"{head}.{body}."⟫

print(make({"sub": "ana", "exp": 2000}, b"k" * 32))
`, [['(lambda p: (len(p), p[2] == b64(hmac.new(b"s", (p[0] + "." + p[1]).encode(), hashlib.sha256).digest())))(make({"a": 1}, b"s").split("."))', [3, true], 'The third piece is the HMAC of “head.body”, in the same base64.']],
    ['Sign the text <code>head + "." + body</code>.']),
  code(`<p>Reading a token is where services get broken into. The header is written by whoever sent the token. Libraries
    once believed <code>"alg": "none"</code> and accepted tokens with no signature at all.</p>
    <p>So: <b>you</b> decide the algorithm, check the signature before believing anything, then check the expiry.</p>`,
    'Return the claims of a good token and <code>None</code> for every other.',
    S`import base64, hashlib, hmac, json

def b64(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()

def unb64(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

def make(claims, secret, alg="HS256"):
    h = b64(json.dumps({"alg": alg}).encode())
    p = b64(json.dumps(claims).encode())
    mac = hmac.new(secret, f"{h}.{p}".encode(),
                   hashlib.sha256).digest()
    return f"{h}.{p}." + (b64(mac) if alg == "HS256" else "")

def read(token, secret, now):
    try:
        h, p, sig = token.split(".")
        ⟪good = hmac.new(secret, f"{h}.{p}".encode(),
                        hashlib.sha256).digest()
        if json.loads(unb64(h))["alg"] != "HS256":
            return None
        if not hmac.compare_digest(b64(good), sig):
            return None
        claims = json.loads(unb64(p))
        return claims if claims["exp"] > now else None¦return json.loads(unb64(p))⟫
    except (ValueError, KeyError, TypeError):
        return None

t = make({"sub": "ana", "exp": 2000}, b"s")
print(read(t, b"s", 1000))
`, [['read(make({"sub": "a", "exp": 9}, b"s"), b"s", 5)', v => v && v.sub === 'a' || 'A good token was refused.'], ['[read(make({"exp": 9}, b"s", "none"), b"s", 5), read(make({"exp": 9}, b"x"), b"s", 5), read(make({"exp": 9}, b"s"), b"s", 10), read("junk", b"s", 5)]', [null, null, null, null], 'In order: alg none, wrong secret, expired, not a token.']],
    ['Compute the expected signature from <code>h.p</code> and compare before decoding the payload.', 'Refuse when <code>exp</code> is not later than <code>now</code>.']),
  quiz('<p>Someone puts the user’s home address into a signed JWT.</p>', 'What is wrong with that?',
    ['Nothing: it is signed', 'Anyone holding the token can read it, since signing does not hide anything', 'JWT cannot hold strings'], 1,
    'Base64 is an alphabet, not a lock. A second catch: a signed token stays valid until it expires even after you ban the user, unless you keep a block list. Keep lifetimes short.',
    { 0: 'A signature stops changes, not reading.', 2: 'Claims are ordinary JSON.' }),
  code(`<p><b>OAuth</b> lets an app act for a person without seeing their password. The app sends them to the service,
    they approve, the service sends back a one-time <b>code</b>, and the app swaps it for a token.</p>
    <p><b>PKCE</b> stops a stolen code being used: the app first sends a hash of a secret it made up, and at the swap
    shows the secret itself.</p>`,
    'Write the service’s <code>exchange</code>. A code works once, and only with the matching verifier.',
    S`import base64, hashlib, secrets

def challenge(verifier):
    d = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(d).rstrip(b"=").decode()

pending = {}   # code -> (user, challenge)

def approve(user, chal):
    code = secrets.token_urlsafe(16)
    pending[code] = (user, chal)
    return code

def exchange(code, verifier):
    ⟪user, chal = pending.pop(code, (None, None))
    if user is None or challenge(verifier) != chal:
        return None
    return "token-for-" + user¦return "token-for-" + pending[code][0]⟫

v = secrets.token_urlsafe(32)
c = approve("ana", challenge(v))
print(exchange(c, v))
`, [['(lambda c: (exchange(c, "v1"), exchange(c, "v1")))(approve("bo", challenge("v1")))', ['token-for-bo', null], 'The second use of one code must give None.'], ['exchange(approve("bo", challenge("v1")), "stolen")', null], ['exchange("nope", "v1")', null]],
    ['<code>pending.pop(code, default)</code> reads and removes in one go.']),
  quiz('<p>The app also sends a random <code>state</code> value when it redirects, and checks that the same value comes back.</p>', 'What does that prevent?',
    ['Slow logins', 'Someone else’s authorisation response being slipped into this person’s session', 'The token expiring'], 1,
    'Without it an attacker can make your browser finish <i>their</i> login, so your uploads land in their account. This is cross-site request forgery.', { 0: 'It adds one string.', 2: 'Expiry is set by the service.' }),
]);

export default [sse, frames, keys, tokens];
