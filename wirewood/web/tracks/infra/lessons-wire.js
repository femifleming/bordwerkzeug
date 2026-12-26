// Chapter 2: the wire between machines.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

const RAISE = 'def raises(f):\n    try: f()\n    except Exception as e: return type(e).__name__\n    return "nothing"';

export default [
  { id: 'addresses', title: 'IP, CIDR and DNS', minutes: 22, bench: 'python', lang: 'python',
    chapter: 'the wire', chapterNote: 'addresses, names, connections and the box in front',
    blurb: 'how a packet knows where to go, and how a name becomes a number',
    steps: [
      { say: `<p>Each machine on a network has an <b>IP address</b>. The old kind (IPv4) is 32 bits, written as four bytes:
          <code>192.168.1.20</code>. A <b>port</b> (0 to 65535) then picks the program on that machine.</p>`,
        task: 'Turn a dotted address into its single 32-bit number.',
        ...fill(S`
def to_int(ip):
    n = 0
    for part in ip.split("."):
        n = ⟪n * 256 + int(part)¦n + int(part)⟫
    return n

print(to_int("192.168.1.20"))
`), ...ask([['to_int("0.0.1.0")', 256], ['to_int("192.168.1.20")', 3232235796, 'Each byte is worth 256 times the one after it.'], ['to_int("255.255.255.255")', 4294967295]]) },
      { say: `<p><b>CIDR</b> notation names a block of addresses: <code>10.0.2.0/24</code> means the first 24 bits are fixed, so
          the other 8 are free: 256 addresses. A smaller number after the slash is a bigger block. Routers and firewalls ask one
          question all day: is this address inside that block?</p>`,
        task: 'Finish <code>contains</code>: keep only the top <code>bits</code> of both numbers and compare.',
        ...fill(S`
def to_int(ip):
    a, b, c, d = map(int, ip.split("."))
    return (a << 24) | (b << 16) | (c << 8) | d

def contains(block, ip):
    base, bits = block.split("/")
    shift = 32 - int(bits)
    ⟪return to_int(ip) >> shift == to_int(base) >> shift¦return ip.startswith(base[:4])⟫

def size(block):
    ⟪return 2 ** (32 - int(block.split("/")[1]))¦return 256⟫
`), ...ask([['contains("10.0.2.0/24", "10.0.2.77")', true], ['contains("10.0.2.0/24", "10.0.3.1")', false], ['contains("10.0.0.0/16", "10.0.3.1")', true], ['contains("0.0.0.0/0", "8.8.8.8")', true, '/0 means everything.'], ['size("10.0.0.0/22")', 1024]]) },
      { say: `<p><b>DNS</b> turns a name into an address. Your machine asks a resolver, which asks the servers responsible for
          the name. Each answer carries a <b>TTL</b>, the seconds it may be remembered. An <code>A</code> record gives an IPv4
          address, <code>AAAA</code> an IPv6 one, and <code>CNAME</code> says this name is another name.</p>`,
        task: 'Write a caching resolver: follow CNAMEs, and reuse an answer only while <code>now</code> is before it expires.',
        ...fill(S`
zone = {"www.gig.example": ("CNAME", "web.gig.example", 300),
        "web.gig.example": ("A", "203.0.113.7", 60)}
cache, asked = {}, []

def lookup(name, now):
    if ⟪name in cache and now < cache[name][1]¦name in cache⟫:
        return cache[name][0]
    asked.append(name)
    kind, value, ttl = zone[name]
    if kind == "CNAME":
        value = ⟪lookup(value, now)¦value⟫
    cache[name] = (value, now + ttl)
    return value

print(lookup("www.gig.example", 0))
`), ...ask([['lookup("www.gig.example", 10)', '203.0.113.7', 'A CNAME answer must be followed to an address.'], ['(zone.update({"web.gig.example": ("A", "203.0.113.9", 60)}), lookup("web.gig.example", 500))[1]', '203.0.113.9', 'Expired answers must be asked again.']]) },
      { say: `<p>DNS changes are not sent out to anyone. Old answers simply run out.</p>`,
        quiz: { q: 'You will move a site to a new address on Friday. Its TTL is 86400 s (a day). What do you do?', options: ['Days before, lower the TTL to about 60 s; keep the old server up while you switch', 'Change the record on Friday and switch the old server off', 'Raise the TTL so the new answer lasts'], answer: 0,
          why: 'Resolvers hold the old answer until its TTL ends, so shorten it first.', wrong: { 1: 'Some visitors will keep arriving at the dead address for a day.', 2: 'That makes mistakes last longer.' } } },
    ] },

  { id: 'connections', title: 'TCP, TLS and load balancers', minutes: 24, bench: 'python', lang: 'python',
    blurb: 'a stream of bytes, a way to trust it, and a way to share it out',
    steps: [
      { say: `<p><b>TCP</b> gives two programs a reliable, ordered stream of bytes: it starts with a three-step handshake and
          resends what gets lost. It knows nothing about messages. One <code>send</code> may arrive as three pieces, or two sends
          as one. <b>Bug hunt:</b> this reader works on your laptop and breaks on a real network.</p>`,
        task: 'Make <code>recv_exact</code> keep reading until it has all <code>n</code> bytes, and raise <code>ConnectionError</code> if the other side closes first.',
        ...fill(S`
class Slow:                      # a socket delivering in pieces
    def __init__(self, *pieces):
        self.pieces = list(pieces)
    def recv(self, n):
        if not self.pieces:
            return b""           # b"" means: closed
        p = self.pieces.pop(0)
        if len(p) > n:
            self.pieces.insert(0, p[n:])
        return p[:n]

def recv_exact(sock, n):
    ⟪data = b""
    while len(data) < n:
        piece = sock.recv(n - len(data))
        if not piece:
            raise ConnectionError("closed early")
        data += piece
    return data¦return sock.recv(n)⟫
`), ...ask([['recv_exact(Slow(b"set", b"list", b"XX"), 7).decode()', 'setlist', 'One recv gives one piece.'], ['raises(lambda: recv_exact(Slow(b"se"), 7))', 'ConnectionError', 'An empty answer means closed; do not loop on it.']], { setup: RAISE }) },
      { say: `<p><b>TLS</b> wraps that stream so nobody on the way can read or change it (HTTPS is HTTP over TLS). The server
          shows a <b>certificate</b>: its name and public key, signed by an authority your machine already trusts, often through
          a middle certificate. The client checks the name on it, that it is in date, that each signature leads to the next, and that the last one is trusted.</p>
          <p>Here signatures are only labels; real ones are public-key mathematics.</p>`,
        task: 'Write <code>problem(chain, name, today)</code>: return <code>"name"</code>, <code>"expired"</code>, <code>"untrusted"</code> or <code>None</code>.',
        ...fill(S`
trusted = {"Root CA"}

def problem(chain, name, today):
    """chain: certificates from the server's own upwards"""
    ⟪if chain[0]["subject"] != name:
        return "name"
    if any(c["expires"] < today for c in chain):
        return "expired"
    for lower, upper in zip(chain, chain[1:]):
        if lower["issuer"] != upper["subject"]:
            return "untrusted"
    if chain[-1]["issuer"] not in trusted:
        return "untrusted"¦⟫
    return None
`), ...ask([['problem(good, "gig.example", 100)', null], ['problem(good, "evil.example", 100)', 'name'], ['problem(good, "gig.example", 400)', 'expired'], ['problem(good[:1], "gig.example", 100)', 'untrusted', 'Without the middle certificate the chain does not reach a trusted name.']],
          { setup: 'good = [dict(subject="gig.example", issuer="Middle CA", expires=200), dict(subject="Middle CA", issuer="Root CA", expires=900)]' }) },
      { say: `<p>One machine is one failure away from nothing. A <b>load balancer</b> stands in front of several copies, sends each
          request to one, and runs <b>health checks</b> to skip broken ones. <i>Round robin</i> takes turns. <i>Least
          connections</i> picks the one with the fewest requests in progress, which is better when some requests are long.</p>`,
        task: 'Write <code>pick</code>: among healthy servers, choose the one with the fewest active requests. Return <code>None</code> if none is healthy.',
        ...fill(S`
def pick(servers):
    """servers: dicts with name, healthy, active"""
    ⟪live = [s for s in servers if s["healthy"]]
    if not live:
        return None
    return min(live, key=lambda s: s["active"])["name"]¦return servers[0]["name"]⟫
`), ...ask([['pick([dict(name="a",healthy=False,active=0), dict(name="b",healthy=True,active=5), dict(name="c",healthy=True,active=2)])', 'c'], ['pick([dict(name="a",healthy=False,active=0)])', null]]) },
      { say: `<p>A health check decides what counts as alive, so choose it with care.</p>`,
        quiz: { q: 'Each copy\'s health check queries the shared database. The database has a short hiccup. What happens?', options: ['Every copy is marked unhealthy at once and nothing is served, even pages that need no database', 'Only one copy is removed', 'The balancer repairs the database'], answer: 0,
          why: 'A shared dependency in a health check turns a small fault into a full outage.', wrong: { 1: 'They all ask the same database.', 2: 'It can only send traffic or not.' } } },
    ] },
];
