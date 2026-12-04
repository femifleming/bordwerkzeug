// radio: two lessons from what Neurosonde 1.3 learned about the network and about match mode
// (~/neural-instrument: Source/radio/WebSocket.h, Kiwi.h, Radio.h, SpectralTuner.h, Source/SysInfo.cpp, CHANGELOG 1.3).
// Everything runs against the pretend internet in net.js: no real network, and a pretend clock.
import * as net from './net.js';
import { friendly } from '../signal/bench.js';
import { numbers } from '../iron/clang.js';

const J = String.raw;
const nums = r => numbers((r.prints || []).join('\n'));
const stopped = r => (r.ok === false ? (r.error || 'It stopped with a problem: the console says why.') : null);
function call(r, name, ...args) {
  const bad = stopped(r);
  if (bad) return { why: bad };
  const f = r.fns && typeof r.fns[name] === 'function' ? r.fns[name] : null;
  if (!f) return { why: `I can't find a function called <code>${name}</code>: keep that name, at the left edge of a line.` };
  try { return { v: f(...args) }; } catch (e) { return { why: `your ${name}( ) broke: ` + friendly(e) }; }
}
const show = v => (typeof v === 'string' ? `'${v}'` : v && typeof v.length === 'number' ? `${v.length} bytes` : JSON.stringify(v));

// ------------------------------------------------------------------ code: a connection that fails well

const WRITE_START = J`// write every byte, or say (false) that the receiver has gone
function writeAll(sock, bytes) {
  // your turn: sock.setOption('NOSIGPIPE'), before the first write
  let sent = 0
  while (sent < bytes.length) {
    let w = sock.write(bytes, sent)   // how many went: 0 means busy, try again; -1 means it hung up
    // your turn: if w is below 0, give back false
    sent += w
  }
  return true
}

let fine = net.socket('fine')
print('fine:', writeAll(fine, new Uint8Array(5000)), fine.received, 'bytes arrived')

let rude = net.socket('hangup', 2500)            // hangs up after 2500 bytes
print('rude:', writeAll(rude, new Uint8Array(5000)), 'and the program is', rude.host)
`;
const WRITE_DONE = WRITE_START
  .replace("  // your turn: sock.setOption('NOSIGPIPE'), before the first write\n", "  sock.setOption('NOSIGPIPE')\n")
  .replace('    // your turn: if w is below 0, give back false\n', '    if (w < 0) return false\n');

const BACKOFF_START = J`function backoff(attempt) {
  // attempt 0, 1, 2, 3, 4...  ->  5, 10, 20, 40, 40... seconds
  return 5
}

for (let a = 0; a < 7; a++) print('try', a + 1, 'failed: wait', backoff(a), 's')
`;
const BACKOFF_FN = `function backoff(attempt) {\n  return Math.min(40, 5 * 2 ** attempt)\n}\n`;
const BACKOFF_DONE = BACKOFF_START.replace("  // attempt 0, 1, 2, 3, 4...  ->  5, 10, 20, 40, 40... seconds\n  return 5\n", '  // attempt 0, 1, 2, 3, 4...  ->  5, 10, 20, 40, 40... seconds\n  return Math.min(40, 5 * 2 ** attempt)\n');

const CONNECT_START = BACKOFF_FN + J`
function connect(w, name, tries) {
  for (let attempt = 0; attempt < tries; attempt++) {
    let r = w.connect(name, 4000)          // your turn: probe first; 'refused' is a failure at once
    if (r.ok) return r
    if (r.why === 'password') return r     // waiting won't make a password appear
    // your turn: wait backoff(attempt) seconds before the next try (w.wait takes milliseconds)
  }
  return { ok: false, why: 'gave up' }
}

let w = net.world({ dead: 'refused', shy: 'flaky:2' })
print('shy:', connect(w, 'shy', 4), 'at', w.now / 1000, 's')
let t = w.now
print('dead:', connect(w, 'dead', 3), 'took', (w.now - t) / 1000, 's')
`;
const CONNECT_DONE = CONNECT_START
  .replace("    let r = w.connect(name, 4000)          // your turn: probe first; 'refused' is a failure at once\n",
    "    let r = w.probe(name) === 'refused' ? { ok: false, why: 'refused' } : w.connect(name, 4000)\n")
  .replace('    // your turn: wait backoff(attempt) seconds before the next try (w.wait takes milliseconds)\n', '    w.wait(backoff(attempt) * 1000)\n');

const PICK_START = J`// each receiver: { url, name, km, users, max, lo, hi, online }   (lo..hi: the kHz it covers)
function pick(list, failed, kHz) {
  let best = null
  for (let s of list) {
    // your turn: skip this one (continue) if it failed already, is offline,
    //            is full (users >= max), or doesn't cover kHz
    if (best === null || s.km < best.km) best = s
  }
  return best === null ? null : best.url
}

let rx = net.receivers(1)
let w = net.world(rx.kinds)
let failed = new Set()                       // every receiver that failed this session
for (let n = 0; n < 8; n++) {
  let url = pick(rx.list, failed, 7110)
  if (url === null) {
    print('no receiver left to try')
    break
  }
  let r = net.connect(w, url, 2)
  print(url, r.ok ? 'playing' : r.why)
  if (r.ok) break
  failed.add(url)
}
`;
const PICK_DONE = PICK_START.replace(`    // your turn: skip this one (continue) if it failed already, is offline,
    //            is full (users >= max), or doesn't cover kHz
`, `    if (failed.has(s.url) || !s.online || s.users >= s.max) continue
    if (kHz < s.lo || kHz > s.hi) continue
`);

const FRAME_START = J`// 'wait': not all here yet    'too big': longer than limit    otherwise: the payload's bytes
function parseFrame(bytes, limit) {
  if (bytes.length < 2) return 'wait'
  let len = bytes[1], head = 2
  if (len === 127) return 'too big'          // an eight-byte length: more than we'd ever take
  if (len === 126) {
    if (bytes.length < 4) return 'wait'
    len = bytes[2] * 256 + bytes[3]          // two bytes, big-endian
    head = 4
  }
  // your turn: 'too big' if len is over limit (now, before waiting for all of it),
  //            then 'wait' if fewer than head + len bytes are here
  return bytes.slice(head, head + len)
}

let whole = net.frame(new Uint8Array(300))
print(parseFrame(whole, 8192).length)                            // 300
print(parseFrame(whole.slice(0, 100), 8192))                     // only part of it: wait
print(parseFrame(net.frame(new Uint8Array(20), 60000), 8192))    // says 60000 bytes: too big
`;
const FRAME_DONE = FRAME_START.replace(`  // your turn: 'too big' if len is over limit (now, before waiting for all of it),
  //            then 'wait' if fewer than head + len bytes are here
`, `  if (len > limit) return 'too big'
  if (bytes.length < head + len) return 'wait'
`);

const CLEAN_START = J`function clean(xs) {
  let out = new Float32Array(xs.length)
  for (let k = 0; k < xs.length; k++) {
    out[k] = xs[k]       // your turn: 0 if it isn't a finite number; and held inside -1..1
  }
  return out
}

let bytes = new Uint8Array([0, 0, 192, 127,   0, 0, 128, 127,   0, 0, 0, 63])
let xs = new Float32Array(bytes.buffer)     // the same 12 bytes read as three numbers
print(xs)
print(clean(xs))
`;
const CLEAN_DONE = CLEAN_START.replace('    out[k] = xs[k]       // your turn: 0 if it isn\'t a finite number; and held inside -1..1\n',
  '    out[k] = Number.isFinite(xs[k]) ? Math.max(-1, Math.min(1, xs[k])) : 0\n');

// ------------------------------------------------------------------ code: matching, honestly

const SCORE_START = J`// a and b: spectra in dB, one number per 25 Hz cell. Only the first "cells" of them count.
function score(a, b, cells) {
  let ma = 0, mb = 0
  for (let k = 0; k < cells; k++) {
    ma += a[k]
    mb += b[k]
  }
  ma /= cells                                // the averages
  mb /= cells
  let ab = 0, aa = 0, bb = 0
  for (let k = 0; k < cells; k++) {
    let x = a[k] - ma, y = b[k] - mb         // loudness taken out
    // your turn: add x * y to ab, x * x to aa, y * y to bb
  }
  if (aa === 0 || bb === 0) return 0         // a flat line has no shape to compare
  return ab / Math.sqrt(aa * bb)
}

let A = net.atlas(1)
print(score(A.target, A.places[A.from], 120).toFixed(3), 'where the input came from')
print(score(A.target, A.places[0], 120).toFixed(3), 'somewhere else')
`;
const SCORE_FN = J`function score(a, b, cells) {
  let ma = 0, mb = 0
  for (let k = 0; k < cells; k++) {
    ma += a[k]
    mb += b[k]
  }
  ma /= cells
  mb /= cells
  let ab = 0, aa = 0, bb = 0
  for (let k = 0; k < cells; k++) {
    let x = a[k] - ma, y = b[k] - mb
    ab += x * y
    aa += x * x
    bb += y * y
  }
  if (aa === 0 || bb === 0) return 0
  return ab / Math.sqrt(aa * bb)
}
`;
const SCORE_DONE = SCORE_START.replace('    // your turn: add x * y to ab, x * x to aa, y * y to bb\n', '    ab += x * y\n    aa += x * x\n    bb += y * y\n');

const REACH_START = SCORE_FN + J`
// how far the input reaches: one past the last cell within 30 dB of its loudest
function reach(db) {
  let top = -Infinity
  for (let v of db) top = Math.max(top, v)
  let edge = 0
  // your turn: walk down from the last cell (k = db.length - 1, k--); at the first one
  //            louder than top - 30: edge = k + 1, and break
  return Math.max(120, edge)                // never narrower than a sideband: 3 kHz, 120 cells
}

let A = net.atlas(1)
print('the input reaches', reach(A.target) * 25, 'Hz')
print('judged over all 4.5 kHz:', net.found(score, 180), 'of 16 bands found')
print('judged as far as it reaches:', net.found(score, t => reach(t)), 'of 16 bands found')
`;
const REACH_DONE = REACH_START.replace(`  // your turn: walk down from the last cell (k = db.length - 1, k--); at the first one
  //            louder than top - 30: edge = k + 1, and break
`, `  for (let k = db.length - 1; k >= 0; k--) {
    if (db[k] > top - 30) {
      edge = k + 1
      break
    }
  }
`);

const DECIDE_START = SCORE_FN + J`
// where should a voice sitting at place "here" be now? give back a place number
function decide(target, places, here, cells) {
  let minScore = 0.35, margin = 0.085        // "lowest score to move", and how much better is better
  let best = 0, bestScore = -Infinity
  for (let p = 0; p < places.length; p++) {
    let s = score(target, places[p], cells)
    if (s > bestScore) {
      bestScore = s
      best = p
    }
  }
  let stay = -1        // your turn: measure it: the score of places[here]
  // your turn: give back best only if best isn't here, bestScore >= minScore,
  //            and bestScore > stay + margin; otherwise give back here
  return best
}

let run = net.shimmer(decide)
print('moved', run.moves, 'times in 60 updates; it ended at place', run.here)
`;
const DECIDE_DONE = DECIDE_START
  .replace('  let stay = -1        // your turn: measure it: the score of places[here]\n', '  let stay = score(target, places[here], cells)\n')
  .replace(`  // your turn: give back best only if best isn't here, bestScore >= minScore,
  //            and bestScore > stay + margin; otherwise give back here
  return best
`, `  if (best !== here && bestScore >= minScore && bestScore > stay + margin) return best
  return here
`);

// ------------------------------------------------------------------ the checks' helpers

function whySkip(s, failed, kHz) {
  if (failed.has(s.url)) return 'it failed already this session';
  if (!s.online) return 'it is offline';
  if (s.users >= s.max) return `it is full (${s.users} of ${s.max} in use)`;
  if (kHz < s.lo || kHz > s.hi) return `it doesn't cover ${kHz} kHz (only ${s.lo}..${s.hi})`;
  return null;
}
const sameBytes = (a, b) => a && b && typeof a !== 'string' && a.length === b.length && Array.from(a).every((v, k) => v === b[k]);

// ------------------------------------------------------------------ the lessons

export const failWell = {
  id: 'failwell', title: 'a connection that fails well', minutes: 22, bench: 'radio',
  blurb: 'SIGPIPE, refused connections, timeouts and backoff, choosing the next receiver, never trusting a length',
  steps: [
    {
      say: `<p>The Kiwi in the last lesson always answered. Real ones are volunteers' boxes on home internet, on the other side
        of the world, with four to eight seats each. Neurosonde 1.3's changelog is mostly about what happens when they don't
        behave:</p>
        <ul><li><b>it hangs up while you're writing.</b> On a Mac (and Linux), writing to a closed connection sends your program
        a <b>signal</b> called <code>SIGPIPE</code>: the system tapping it on the shoulder. Unless told otherwise, a program that
        gets SIGPIPE quits on the spot. In a plug-in, "the program" is the DAW, with your unsaved session. 1.2 believed JUCE's
        socket guarded against it; it didn't, and the CI's RadioTest died of it. 1.3 sets <code>SO_NOSIGPIPE</code> on the socket
        (Linux: <code>MSG_NOSIGNAL</code> on each send), and the write simply says "failed".</li>
        <li><b>nobody's home</b> (refused). On Windows, the timed connect only noticed when the whole timeout had passed: the CI
        took 22.9 seconds to get past two dead receivers instead of under 14. 1.3 asks first (<code>tcpRefusedFast</code>) and
        knows at once.</li>
        <li><b>it never answers</b> (a timeout), <b>it's full</b> (<code>MSG too_busy</code>), <b>it wants a password</b>
        (<code>badp=1</code>), <b>it plays but has no waterfall slot</b>.</li>
        <li>and once connected: <b>bytes you can't trust</b>.</li></ul>
        <p>The answer to each is small: wait longer every time, remember who failed, try the next likely one, and check every
        length and every number before it gets in. This lesson's internet is pretend (<code>net</code>, with a pretend clock), so a
        40-second wait takes no time.</p>`,
      quiz: { q: 'On a Mac, a receiver hangs up while Neurosonde 1.2 is writing to it, and the socket has no <code>SO_NOSIGPIPE</code>. What happens?',
        options: ['the write fails, and the radio tries again in 5 seconds', 'SIGPIPE: the whole DAW quits', 'the bytes wait until the receiver is back'], answer: 1,
        why: 'Yes. SIGPIPE\'s default is "end the program", and the program is the host. With the option set, the same moment is just a failed write.',
        wrong: { 0: 'That\'s what happens with the option set: the whole point of the 1.3 fix.', 2: 'Nothing waits: the other end has closed, so there\'s nowhere for them to go.' } },
    },
    {
      say: `<p>Writing to a socket is not one step. The system takes what it has room for and says how many bytes went: maybe all,
        maybe 1000, maybe 0 ("busy, try again"). So you write in a loop until everything's gone. That's Neurosonde's
        <code>writeAll</code>.</p>
        <p><code>net.socket('fine')</code> is a pretend socket that takes everything (a thousand bytes at a time);
        <code>net.socket('hangup', 2500)</code> hangs up after 2500. <code>sock.write(bytes, from)</code> writes some of
        <code>bytes</code>, starting at <code>from</code>, and gives back how many went, or <b>−1</b> when the other end has gone. But it
        can only say −1 if you set <code>NOSIGPIPE</code> first; without it, it's SIGPIPE and the program is over.</p>
        <p><code>while (test) { ... }</code> runs its block again and again as long as the test holds. <code>new Uint8Array(5000)</code>
        is 5000 bytes, all 0.</p>`,
      task: `Run it once and watch the rude receiver kill the program. Then set the option before the first write, and give back <code>false</code> when <code>w</code> is below 0.`,
      code: WRITE_START,
      check: r => {
        const bad = stopped(r); if (bad) return bad;
        const f = net.socket('fine');
        const a = call(r, 'writeAll', f, new Uint8Array(7000));
        if (a.why) return a.why;
        if (f.received !== 7000) return `Only ${f.received} of 7000 bytes arrived: keep writing until sent reaches bytes.length.`;
        if (a.v !== true) return 'When every byte went, give back true.';
        if (!f.nosigpipe || f.optionLate) return 'Set <code>sock.setOption(\'NOSIGPIPE\')</code> before the first write, not after.';
        const h = net.socket('hangup', 3000);
        const b = call(r, 'writeAll', h, new Uint8Array(7000));
        if (b.why) return h.host !== 'running' ? 'The hang-up still killed the program: set NOSIGPIPE first.' : b.why;
        return b.v === false ? true : 'When the receiver hangs up (w is −1), give back false so the radio knows to reconnect.';
      },
      hints: ["<code>sock.setOption('NOSIGPIPE')</code> as the first line inside writeAll", '<code>if (w &lt; 0) return false</code> just before <code>sent += w</code>'],
      solution: WRITE_DONE,
    },
    {
      say: `<p>When a connection fails, try again, but not at once. A receiver that's rebooting needs a minute; one that's full
        frees a seat when someone leaves; and a hundred clients retrying every second would knock it over. So the wait grows
        with each failure: <b>exponential backoff</b>, with a <b>cap</b> so it never grows silly. Kiwi.h waits 5, 10, 20, 40,
        then 40, 40... seconds.</p>
        <p><code>2 ** n</code> is 2 to the power n (2 · 2 · ... n times; <code>2 ** 0</code> is 1). <code>Math.min(a, b)</code> is the smaller
        of the two: that's the cap.</p>`,
      task: `Make <code>backoff(attempt)</code> give 5, 10, 20, 40 and then 40 for ever.`,
      code: BACKOFF_START,
      check: r => {
        for (let k = 0; k < 10; k++) {
          const a = call(r, 'backoff', k);
          if (a.why) return a.why;
          if (a.v !== net.backoff(k)) return `backoff(${k}) should be ${net.backoff(k)} seconds; yours gave ${a.v}.` + (k >= 4 ? ' (That\'s past the cap: hold it at 40.)' : '');
        }
        return true;
      },
      hints: ['<code>5 * 2 ** attempt</code> doubles each time', '<code>return Math.min(40, 5 * 2 ** attempt)</code>'],
      solution: BACKOFF_DONE,
    },
    {
      say: `<p>Now the loop that connects. <code>net.world({ name: kind })</code> makes a little internet of servers that behave
        badly in named ways: <code>'refused'</code>, <code>'silent'</code> (never answers), <code>'full'</code>, <code>'password'</code>,
        <code>'flaky:2'</code> (times out twice, then answers), <code>'ok'</code>. On it:</p>
        <ul><li><code>w.connect(name, 4000)</code> tries for up to 4000 ms and gives back <code>{ ok, why }</code>. A refused server
        takes the whole 4 seconds, as it did on Windows.</li>
        <li><code>w.probe(name)</code> asks quickly, the way <code>tcpRefusedFast</code> does: <code>'refused'</code> in 5 ms, or
        <code>'maybe'</code>.</li>
        <li><code>w.wait(ms)</code> waits; <code>w.now</code> is the pretend clock in ms.</li></ul>
        <p>Some failures are worth waiting for (timeouts, full), one isn't: a password won't appear by itself. New:
        <code>a ? b : c</code> means "if a then b, otherwise c".</p>`,
      task: `Probe before connecting (a refusal is a failure at once), and wait <code>backoff(attempt)</code> seconds after each failed try.`,
      code: CONNECT_START,
      check: r => {
        const w1 = net.world({ shy: 'flaky:2' });
        const a = call(r, 'connect', w1, 'shy', 4);
        if (a.why) return a.why;
        if (!a.v || !a.v.ok) return `The shy server answers on the third try; yours gave back ${JSON.stringify(a.v)}.`;
        const waits = w1.waits();
        if (waits[0] !== 5000 || waits[1] !== 10000) return `After the first failure wait 5 s (5000 ms), after the second 10 s; yours waited ${waits.length ? waits.join(', ') + ' ms' : 'not at all'}.`;
        const w2 = net.world({ dead: 'refused' });
        const b = call(r, 'connect', w2, 'dead', 3);
        if (b.why) return b.why;
        if (b.v && b.v.ok) return 'A refused server can\'t be connected.';
        if (w2.connects().some(e => e[3] >= 4000)) return 'Each try at the refused server waited out the whole 4-second timeout: ask <code>w.probe(name)</code> first.';
        if (w2.log.filter(e => e[0] === 'probe').length !== 3) return 'Try a refused server as many times as you were asked (it may come back), probing each time.';
        const w3 = net.world({ locked: 'password' });
        const c = call(r, 'connect', w3, 'locked', 4);
        if (c.why) return c.why;
        if (w3.connects().length !== 1 || !c.v || c.v.why !== 'password') return 'A receiver that wants a password: try once, and give back its answer (why: \'password\').';
        return true;
      },
      hints: ["<code>let r = w.probe(name) === 'refused' ? { ok: false, why: 'refused' } : w.connect(name, 4000)</code>", '<code>w.wait(backoff(attempt) * 1000)</code> at the end of the loop'],
      solution: CONNECT_DONE,
    },
    {
      say: `<p>Retrying the same receiver is right for a while; then it's time to move on. Neurosonde keeps every receiver that failed
        this session with its reason (it shows them, too), and picks <i>"the next receiver likely to work: the nearest covering the
        frequency, with room, online, not failed"</i> (that's a comment in Radio.h).</p>
        <p><code>net.receivers(1)</code> gives a list of a dozen receivers and how each behaves. A <b>Set</b> is a list where each
        thing is in at most once: <code>failed.add(url)</code> puts one in, <code>failed.has(url)</code> asks. <code>continue</code>
        skips the rest of this round of the loop and goes on with the next. <code>||</code> means or, <code>!</code> means not.</p>`,
      task: `Finish <code>pick</code>: skip receivers that failed, are offline, are full, or don't cover the frequency.`,
      code: PICK_START,
      check: r => {
        for (const seed of [1, 2, 3, 5]) {
          let why = null;
          const mine = net.session((list, failed, kHz) => {
            const a = call(r, 'pick', list, failed, kHz);
            if (a.why) { why = a.why; return null; }
            return a.v;
          }, seed);
          if (why) return why;
          const ref = net.session(net.pick, seed);
          for (let k = 0; k < ref.tried.length; k++) {
            if (mine.tried[k] === ref.tried[k]) continue;
            const s = ref.list.find(x => x.url === mine.tried[k]);
            const failedThen = new Set(ref.tried.slice(0, k));
            const skip = s ? whySkip(s, failedThen, 7110) : null;
            if (mine.tried[k] === undefined) return `After ${k} tries yours gave up, but ${ref.tried[k]} was still worth trying.`;
            return `Try ${k + 1}: yours picked ${mine.tried[k]}` + (skip ? `, but ${skip}.` : `; ${ref.tried[k]} is nearer and fits.`);
          }
          if (!mine.ok) return 'Yours never reached a working receiver.';
        }
        const all = net.receivers(4).list.map(s => ({ ...s, online: false }));
        const z = call(r, 'pick', all, new Set(), 7110);
        if (z.why) return z.why;
        return z.v === null ? true : 'When nothing is left to try, give back null.';
      },
      hints: ['<code>if (failed.has(s.url) || !s.online || s.users &gt;= s.max) continue</code>', '<code>if (kHz &lt; s.lo || kHz &gt; s.hi) continue</code>'],
      solution: PICK_DONE,
    },
    {
      say: `<p>Connected. Now the bytes. A WebSocket message comes in a <b>frame</b>: a byte that says what it is (<code>0x82</code>:
        a whole binary message), then the length, then that many bytes. Short lengths fit in byte 1; 126 there means "the length
        is in the next two bytes"; 127 means "the next eight".</p>
        <p>Two things go wrong. Bytes arrive in pieces, so a frame can be half here: then you <b>wait</b> for more. And the length is
        just a number the other end wrote: broken or hostile, it can say 60000 or four billion. Believe it and you wait for ever, or
        try to keep gigabytes. Neurosonde says <i>"frame too large"</i> and closes the moment the length is over its limit, before
        waiting for the rest.</p>
        <p><code>net.frame(bytes)</code> makes a frame; <code>net.frame(bytes, 60000)</code> one that lies about its length.
        <code>bytes.slice(a, b)</code> cuts out bytes a up to (not including) b.</p>`,
      task: `Finish <code>parseFrame</code>: <code>'too big'</code> when the length is over the limit, then <code>'wait'</code> when the frame isn't all here.`,
      code: FRAME_START,
      check: r => {
        const p300 = Uint8Array.from({ length: 300 }, (_, k) => k & 255), p9 = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        const cases = [
          [net.frame(p300), 8192, 'a whole 300-byte frame'], [net.frame(p300).slice(0, 100), 8192, 'the first 100 bytes of a 300-byte frame'],
          [net.frame(p9), 8192, 'a 9-byte frame'], [net.frame(p9).slice(0, 5), 8192, 'half of a 9-byte frame'],
          [net.frame(new Uint8Array(20), 60000), 8192, 'a frame that says 60000 bytes (with 20 here)'],
          [net.frame(new Uint8Array(0), 60000).slice(0, 4), 8192, 'just the head of a frame that says 60000'],
          [net.frame(new Uint8Array(0), 100000).slice(0, 10), 8192, 'a frame with an eight-byte length'],
          [net.frame(p300), 300, 'a 300-byte frame with a limit of exactly 300'], [net.frame(p300), 299, 'a 300-byte frame with a limit of 299'],
          [Uint8Array.from([0x82, 126, 1]), 8192, 'three bytes of a frame with a two-byte length'],
        ];
        for (const [bytes, limit, what] of cases) {
          const a = call(r, 'parseFrame', bytes.slice(), limit);
          if (a.why) return a.why;
          const want = net.parseFrame(bytes, limit);
          const ok = typeof want === 'string' ? a.v === want : sameBytes(a.v, want);
          if (!ok) return `For ${what} I expected ${show(want)}; yours gave ${show(a.v)}.` + (want === 'too big' && a.v === 'wait' ? ' Check the limit first: never wait for a frame you won\'t take.' : '');
        }
        return true;
      },
      hints: ["<code>if (len &gt; limit) return 'too big'</code>", "<code>if (bytes.length &lt; head + len) return 'wait'</code>"],
      solution: FRAME_DONE,
    },
    {
      say: `<p>A frame of the right length can still carry numbers that aren't numbers. Read the wrong bytes as a float and you get
        <code>NaN</code> ("not a number") or <code>Infinity</code>. One NaN in a filter stays there for good (anything plus NaN is NaN):
        that's the biggest fix in Neurosonde 1.3, a NaN in the network's learning that stayed in its dreamer for good and left it
        silent. Since then, nothing that isn't finite is ever passed on or saved.</p>
        <p><code>new Float32Array(bytes.buffer)</code> reads the same bytes as numbers (four bytes each). <code>Number.isFinite(x)</code>
        is true only for an ordinary number.</p>`,
      task: `Finish <code>clean(xs)</code>: 0 for anything that isn't finite, and everything else held inside −1..1.`,
      code: CLEAN_START,
      check: r => {
        const xs = Float32Array.from([NaN, Infinity, -Infinity, 0.5, 3, -2, -0.25, 0]);
        const a = call(r, 'clean', xs);
        if (a.why) return a.why;
        const want = net.clean(xs);
        if (!a.v || a.v.length !== want.length) return 'Give back a list as long as the one you got.';
        for (let k = 0; k < want.length; k++) if (a.v[k] !== want[k] && !(Math.abs(a.v[k] - want[k]) < 1e-6)) return `${xs[k]} should come out as ${want[k]}; yours gave ${a.v[k]}.`;
        return true;
      },
      hints: ['<code>Number.isFinite(xs[k]) ? ... : 0</code>', '<code>Math.max(-1, Math.min(1, xs[k]))</code> holds it inside −1..1'],
      solution: CLEAN_DONE,
    },
  ],
  outro: `Write it all or say it failed; wait longer each time; remember who failed and try the next likely one; check every length and every number. That's the networking half of Neurosonde 1.3, and none of it is radio: it's any program that talks to strangers.`,
};

export const honest = {
  id: 'honest', title: 'matching, honestly', minutes: 18, bench: 'radio',
  blurb: 'match mode: a fair score over the band the input really has, and moving a voice only when it is clearly better',
  steps: [
    {
      say: `<p>Neurosonde's <b>match mode</b> uses the radio as an instrument: it listens to what you play, compares its spectrum with
        what the band sounds like at every place on the dial, and moves its voices (up to four receivers) to where the band sounds most
        like you.</p>
        <p>Both spectra are lists of dB, one number per 25 Hz <b>cell</b> (120 cells is 3 kHz). The score is the one SpectralTuner.h is
        built on: subtract each list's average (so loudness doesn't decide, only shape), then</p>
        <pre>score = Σ x·y / √(Σ x² · Σ y²)</pre>
        <p>Σ means "add up over every cell". It's the cosine of the angle between the two lists: 1 when they have the same shape,
        0 when they have nothing to do with each other. <code>a += b</code> is short for <code>a = a + b</code>; <code>/=</code> likewise.</p>
        <p><code>net.atlas(1)</code> gives a band of 40 places, an input (<code>target</code>) and where it really came from
        (<code>from</code>).</p>`,
      task: `Finish <code>score</code>: add up x·y, x² and y².`,
      code: SCORE_START,
      check: r => {
        const A = net.atlas(2);
        const flat = new Float32Array(180).fill(-90);
        const cases = [[A.target, A.places[A.from], 120], [A.target, A.places[5], 120], [A.target, A.places[7], 180], [A.places[3], A.places[4], 60], [A.target, flat, 120]];
        for (const [a, b, cells] of cases) {
          const g = call(r, 'score', a, b, cells);
          if (g.why) return g.why;
          const want = net.score(a, b, cells);
          if (!(Math.abs(g.v - want) < 1e-4)) return `I expected ${want.toFixed(4)} over ${cells} cells; yours gave ${g.v}.` + (b === flat ? ' (A flat line: aa or bb is 0.)' : '');
        }
        return true;
      },
      hints: ['<code>ab += x * y</code>, and the same for <code>aa</code> and <code>bb</code>'],
      solution: SCORE_DONE,
    },
    {
      say: `<p>Here's the match-mode bug 1.3 fixed. For AM and "both sidebands", places are judged over 4.5 kHz, so that an input with
        something up there can find it. But most inputs stop at about 3 kHz. Judge them over 4.5 kHz anyway and the top 1.5 kHz of
        the input is silence, so every place is also judged on <i>being silent up there</i>. The place the input came from (with
        stations above 3 kHz) loses to places that just happen to be quiet there.</p>
        <p>The fix: judge only as wide as the input reaches. The edge is the last cell within 30 dB of the input's loudest, never
        narrower than a sideband's 3 kHz. Neurosonde's test of 16 random bands found where the input came from 5 times before, and
        16 times after. Yours will too.</p>
        <p><code>k--</code> counts down by one; <code>break</code> leaves the loop. <code>t =&gt; reach(t)</code> is a small function:
        give <code>net.found</code> a target and it asks yours how wide to judge.</p>`,
      task: `Finish <code>reach(db)</code>, then run it and compare the two counts.`,
      code: REACH_START,
      check: r => {
        const lift = (n, edge) => Float32Array.from({ length: n }, (_, k) => (k < edge ? -60 - (k % 9) : -110));
        const cases = [lift(180, 150), lift(180, 60), new Float32Array(180).fill(-80), lift(180, 179), net.atlas(4).target];
        for (const db of cases) {
          const a = call(r, 'reach', db);
          if (a.why) return a.why;
          const want = net.reach(db);
          if (a.v !== want) return `For an input with content up to cell ${want === 120 ? 'below 120' : want} I expected ${want}; yours gave ${a.v}.`;
        }
        const sc = r.fns && typeof r.fns.score === 'function' ? r.fns.score : net.score;
        let n;
        try { n = net.found(sc, t => r.fns.reach(t)); } catch (e) { return 'It broke while judging the bands: ' + friendly(e); }
        if (n !== 16) return `Judged as far as it reaches, ${n} of 16 were found: I expected all 16.`;
        return nums(r).includes(16) ? true : 'Print the two counts.';
      },
      hints: ['<code>for (let k = db.length - 1; k &gt;= 0; k--) {\n    if (db[k] &gt; top - 30) {\n      edge = k + 1\n      break\n    }\n  }</code>'],
      solution: REACH_DONE,
    },
    {
      say: `<p>Now a voice that's playing. Every update (a few times a second) match mode finds the best place again, and the band
        shimmers: two good places trade first and second by a hair. A voice that chases every hair hops back and forth and you hear
        it as stutter. So the rule has <b>hysteresis</b> (a little stickiness, like a thermostat):</p>
        <ul><li>move only if the best place scores at least <b>lowest score to move</b> (0.35: 1.3 renamed it to say what it is)</li>
        <li>and it beats the score of <b>staying</b> by a <b>margin</b> (0.085 at the middle follow speed).</li></ul>
        <p>1.2's bug: it looked the score of staying up among the six best places only. When the voice's place wasn't among them,
        staying counted as −1, anything over 0.35 beat it, and voices left places they had just chosen. 1.3 measures staying where
        the voice is, every time.</p>
        <p><code>&amp;&amp;</code> means and; <code>!==</code> means "is not". <code>net.shimmer(decide)</code> runs your rule for 60
        updates over a band where the input's place has a near-twin.</p>`,
      task: `Measure <code>stay</code>, and move only when all three things hold. Then see how often it moves.`,
      code: DECIDE_START,
      check: r => {
        for (const seed of [1, 2, 5]) {
          const A = net.atlas(seed);
          for (const here of [0, A.from, 7, 39]) for (const cells of [120, 180]) {
            const a = call(r, 'decide', A.target, A.places, here, cells);
            if (a.why) return a.why;
            const want = net.decide(A.target, A.places, here, cells);
            if (a.v !== want) {
              const st = net.score(A.target, A.places[here], cells), b = net.best(A.target, A.places, cells);
              return `A voice at place ${here} (staying scores ${st.toFixed(3)}; the best is place ${b.place} at ${b.score.toFixed(3)}) should ${want === here ? 'hold' : 'move to ' + want}; yours gave ${a.v}.`;
            }
          }
        }
        const low = call(r, 'decide', net.hiss(3), [net.hiss(5), net.hiss(6), net.hiss(7)], 0, 120);
        if (low.why) return low.why;
        if (low.v !== 0) return 'When even the best place scores under 0.35, hold.';
        let run;
        try { run = net.shimmer(r.fns.decide); } catch (e) { return 'It broke in the shimmering band: ' + friendly(e); }
        if (run.bad) return run.bad;
        return run.moves <= 2 ? true : `It moved ${run.moves} times in 60 updates: that's the stutter. Measure stay where the voice is.`;
      },
      hints: ['<code>let stay = score(target, places[here], cells)</code>', '<code>if (best !== here &amp;&amp; bestScore &gt;= minScore &amp;&amp; bestScore &gt; stay + margin) return best\n  return here</code>'],
      solution: DECIDE_DONE,
    },
    {
      say: `<p>Two honest habits, both about measuring what's really there: judge only the part of the spectrum the input actually
        has, and know what staying is worth before you leave. Neurosonde's match view now shows both: how wide it's judging,
        and for each voice why it holds ("not clearly better than staying", "below the lowest score to move") or moves.</p>`,
      quiz: { q: 'In 1.2, a voice\'s place wasn\'t among the six best, so staying counted as −1. With a lowest score to move of 0.35 and a margin of 0.085, what could make it leave?',
        options: ['nothing: −1 + 0.085 can\'t be beaten', 'any place scoring 0.35 or more', 'only a place 0.085 better than where it really was'], answer: 1,
        why: 'Right: −1 + 0.085 is easy to beat, so the minimum was the only rule left. Measuring staying gives the margin its meaning back.',
        wrong: { 0: 'To leave, the best only has to beat stay + margin, and −0.915 is beaten by almost anything.', 2: 'That\'s 1.3, where staying is measured. With staying at −1 it never compared with the real place.' } },
    },
  ],
  outro: `A fair score over the band the input really has, and a voice that only moves when the move is clearly worth it: match mode, made honest. 5 of 16 became 16 of 16.`,
};

export const reassemble = {
  id: 'radio-frames', title: 'pieces into frames', bench: 'radio', lang: 'radio',
  say: '<p>The network hands you bytes in pieces of any size: one piece can hold three frames, or a third of one. Your <code>parseFrame</code> from "a connection that fails well" reads one frame from the front of some bytes.</p>',
  task: 'Write <code>frames(pieces, limit)</code>: every payload, in order. If a frame is too big, stop there and give back what you have.',
  code: `function frames(pieces, limit) {\n  \n}\n\nlet a = net.frame(Uint8Array.from([1, 2, 3])), b = net.frame(new Uint8Array(200))\nlet both = new Uint8Array(a.length + b.length)\nboth.set(a)\nboth.set(b, a.length)\nprint(frames([both.slice(0, 2), both.slice(2, 90), both.slice(90)], 8192).map(p => p.length))\n`,
  check: r => {
    const P = [Uint8Array.from([1, 2, 3]), new Uint8Array(200).fill(7), Uint8Array.from({ length: 600 }, (_, k) => k & 255), new Uint8Array(0), Uint8Array.from([9])];
    const all = [], cat = xs => { const n = xs.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let at = 0; for (const x of xs) { o.set(x, at); at += x.length; } return o; };
    for (const p of P) all.push(net.frame(p));
    const stream = cat(all);
    const cuts = [[1, 2, 50, 51, 400, 805], [3, 900], [stream.length]];
    for (const c of cuts) {
      const pieces = []; let at = 0;
      for (const e of [...c, stream.length]) { if (e > at) pieces.push(stream.slice(at, e)); at = Math.max(at, e); }
      const a = call(r, 'frames', pieces, 8192);
      if (a.why) return a.why;
      if (!Array.isArray(a.v) || a.v.length !== P.length) return `Cut at ${c.join(', ')} I expected ${P.length} payloads; yours gave ${Array.isArray(a.v) ? a.v.length : show(a.v)}.`;
      for (let k = 0; k < P.length; k++) if (!sameBytes(a.v[k], P[k])) return `Payload ${k + 1} should be ${P[k].length} bytes; yours is ${show(a.v[k])}.`;
    }
    const liar = cat([net.frame(Uint8Array.from([4, 5])), net.frame(new Uint8Array(10), 50000), net.frame(Uint8Array.from([6]))]);
    const b = call(r, 'frames', [liar], 8192);
    if (b.why) return b.why;
    return Array.isArray(b.v) && b.v.length === 1 && sameBytes(b.v[0], [4, 5]) ? true : 'After a frame that\'s too big, stop: give back only the payloads before it.';
  },
  hints: ['Keep a buffer: join each new piece onto what\'s left over, then read frames off its front while they\'re whole.', 'A frame\'s total size is its head (2 or 4 bytes) plus its length: cut that much off the front with <code>slice</code>.'],
  solution: `function parseFrame(bytes, limit) {\n  if (bytes.length < 2) return 'wait'\n  let len = bytes[1], head = 2\n  if (len === 127) return 'too big'\n  if (len === 126) {\n    if (bytes.length < 4) return 'wait'\n    len = bytes[2] * 256 + bytes[3]\n    head = 4\n  }\n  if (len > limit) return 'too big'\n  if (bytes.length < head + len) return 'wait'\n  return { payload: bytes.slice(head, head + len), used: head + len }\n}\n\nfunction frames(pieces, limit) {\n  let out = []\n  let buf = new Uint8Array(0)\n  for (let piece of pieces) {\n    let joined = new Uint8Array(buf.length + piece.length)\n    joined.set(buf)\n    joined.set(piece, buf.length)\n    buf = joined\n    while (true) {\n      let f = parseFrame(buf, limit)\n      if (f === 'too big') return out\n      if (f === 'wait') break\n      out.push(f.payload)\n      buf = buf.slice(f.used)\n    }\n  }\n  return out\n}\n\nlet a = net.frame(Uint8Array.from([1, 2, 3])), b = net.frame(new Uint8Array(200))\nlet both = new Uint8Array(a.length + b.length)\nboth.set(a)\nboth.set(b, a.length)\nprint(frames([both.slice(0, 2), both.slice(2, 90), both.slice(90)], 8192).map(p => p.length))\n`,
};

/** in-app checks */
export const netTests = [
  { name: 'the pretend internet: every reference answer passes its own simulator', run: async () => {
    const w = net.world({ shy: 'flaky:2', dead: 'refused' });
    const a = net.connect(w, 'shy', 4), b = net.connect(w, 'dead', 3);
    const s = net.session(net.pick, 1);
    const f = net.found(net.score, t => net.reach(t)), wide = net.found(net.score, 180);
    return a.ok && !b.ok && s.ok && f === 16 && wide === 5 && net.shimmer(net.decide).moves <= 2 ? true : JSON.stringify([a, b, s.ok, f, wide]);
  } },
];
