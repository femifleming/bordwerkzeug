// radio's pretend internet, for the lessons "a connection that fails well" and "matching, honestly".
// No page and no real network: node tests it (tests/radio-net.test.mjs). Every clock here is pretend,
// so a 40-second backoff takes no time at all.
//
// What Neurosonde 1.3 learned (~/neural-instrument: Source/radio/WebSocket.h, Kiwi.h, Radio.h, SpectralTuner.h,
// Source/SysInfo.cpp tcpRefusedFast) is what the reference answers below do.
import { rng } from './rf.js';

// ------------------------------------------------------------------ a socket that can hang up mid-write

/** a socket to a receiver. kind 'fine' takes everything; 'hangup' closes after `after` bytes.
    write(bytes, from) writes some of bytes (from `from` on) and gives back how many (sometimes 0: busy, try again),
    or -1 once the other end has gone, but only if setOption('NOSIGPIPE') came first: without it, writing to a closed
    socket is SIGPIPE, and SIGPIPE ends the whole program (in a plug-in: the DAW). */
export function socket(kind = 'fine', after = 2500) {
  const s = {
    kind, received: 0, writes: 0, nosigpipe: false, optionLate: false, host: 'running', closed: false,
    setOption(name) {
      if (String(name).toUpperCase().replace(/[^A-Z]/g, '') !== 'NOSIGPIPE') throw new Error(`there's no socket option "${name}" here: try 'NOSIGPIPE'`);
      if (s.writes > 0) s.optionLate = true;
      s.nosigpipe = true;
    },
    write(bytes, from = 0) {
      if (s.host !== 'running') throw new Error('SIGPIPE: the program has already quit');
      if (!bytes || typeof bytes.length !== 'number') throw new Error('write( ) wants bytes (a Uint8Array) and where to start');
      from = Math.max(0, Math.floor(+from || 0));
      s.writes++;
      if (s.writes > 10000) throw new Error('10000 writes and still going: does the loop move on (sent += w)?');
      if (s.closed) {
        if (!s.nosigpipe) { s.host = 'killed by SIGPIPE'; throw new Error('SIGPIPE: the receiver hung up and the write killed the whole program (the DAW too). Set NOSIGPIPE before writing.'); }
        return -1;
      }
      if (s.writes % 3 === 2) return 0;                       // the line is busy: nothing went this time
      let n = Math.min(bytes.length - from, 1000);              // never more than 1000 bytes at once
      if (n <= 0) return 0;
      if (kind === 'hangup' && s.received + n >= after) { n = Math.max(0, after - s.received); s.closed = true; }
      s.received += n;
      return n;
    },
  };
  return s;
}
/** the reference */
export function writeAll(sock, bytes) {
  sock.setOption('NOSIGPIPE');
  let sent = 0;
  while (sent < bytes.length) {
    const w = sock.write(bytes, sent);
    if (w < 0) return false;
    sent += w;
  }
  return true;
}

// ------------------------------------------------------------------ servers that answer, or don't

/** the KiwiSDR reconnect wait: 5, 10, 20, 40, 40... seconds (Kiwi.h: min(60, 5 << min(attempt, 3))) */
export const backoff = attempt => Math.min(40, 5 * 2 ** attempt);

/** a little internet of named servers. kinds:
      'ok'          answers in 80 ms
      'refused'     nobody there: Windows only notices when the whole timeout has passed (probe( ) knows in 5 ms)
      'silent'      never answers: the timeout
      'full'        answers, then MSG too_busy: every channel in use
      'password'    answers, then badp=1: it needs a password (trying again won't help)
      'flaky:2'     times out twice, then answers
      'nowf'        answers and plays, but has no free waterfall slot
    world.connect(name, timeoutMs) -> { ok, why }   world.probe(name) -> 'refused' | 'maybe'   world.wait(ms)
    world.now is pretend milliseconds; world.log lists everything that happened. */
export function world(kinds) {
  const tries = {};
  const w = {
    now: 0, log: [], kinds: { ...kinds },
    kindOf(name) { const k = w.kinds[name]; if (!k) throw new Error(`there's no server called "${name}"`); return k; },
    wait(ms) {
      ms = +ms;
      if (!(ms >= 0)) throw new Error('wait( ) wants milliseconds, a number 0 or more, not ' + ms);
      w.now += ms; w.log.push(['wait', ms]);
    },
    probe(name) {
      const k = w.kindOf(name);
      w.log.push(['probe', name]);
      if (k === 'refused') { w.now += 5; return 'refused'; }
      w.now += 20; return 'maybe';
    },
    connect(name, timeoutMs = 4000) {
      const k = w.kindOf(name);
      timeoutMs = Math.max(200, +timeoutMs || 0);
      tries[name] = (tries[name] || 0) + 1;
      if (w.log.filter(e => e[0] === 'connect').length > 200) throw new Error('200 connects: is the loop counting its tries?');
      const done = (ok, why, ms) => { w.now += ms; w.log.push(['connect', name, ok ? 'ok' : why, ms]); return ok ? { ok: true, why: '' } : { ok: false, why }; };
      const flaky = /^flaky:(\d+)$/.exec(k);
      if (k === 'ok' || k === 'nowf') return done(true, '', 80);
      if (flaky) return tries[name] > +flaky[1] ? done(true, '', 80) : done(false, 'timeout', timeoutMs);
      if (k === 'refused' || k === 'silent') return done(false, 'timeout', timeoutMs);
      if (k === 'full') return done(false, 'full', 120);
      if (k === 'password') return done(false, 'password', 120);
      throw new Error('unknown kind ' + k);
    },
    /** what one connect cost in pretend time, for each attempt at name */
    connects(name) { return w.log.filter(e => e[0] === 'connect' && (name === undefined || e[1] === name)); },
    waits() { return w.log.filter(e => e[0] === 'wait').map(e => e[1]); },
  };
  return w;
}
/** the reference: try name up to `tries` times, the refusal known at once, waiting longer each time */
export function connect(w, name, tries = 4) {
  let why = '';
  for (let attempt = 0; attempt < tries; attempt++) {
    const r = w.probe(name) === 'refused' ? { ok: false, why: 'refused' } : w.connect(name, 4000);
    if (r.ok) return r;
    if (r.why === 'password') return r;
    why = r.why;
    if (attempt < tries - 1) w.wait(backoff(attempt) * 1000);
  }
  return { ok: false, why: 'gave up (' + why + ')' };
}

// ------------------------------------------------------------------ the receiver list, and choosing the next one

const PLACES = ['Twente', 'Utrecht', 'Brussels', 'Kiel', 'Bergen', 'Lyon', 'Turin', 'Vienna', 'Oslo', 'Cork', 'Krakow', 'Faro', 'Reykjavik', 'Haifa'];
/** a dozen receivers (seeded): { url, name, km, users, max, lo, hi, online } (lo/hi: kHz it covers), and what each does */
export function receivers(seed = 1) {
  const r = rng(seed * 7919 + 3);
  const list = [], kinds = {};
  const behave = ['ok', 'refused', 'silent', 'full', 'flaky:9', 'password', 'ok', 'silent', 'ok', 'refused', 'ok', 'ok'];
  PLACES.slice(0, 12).forEach((name, k) => {
    const max = 4 + Math.floor(r() * 5);
    const url = `ws://${name.toLowerCase()}.kiwi:8073`;
    list.push({ url, name, km: Math.round(20 + k * 140 + r() * 120), users: Math.floor(r() * (max + 1)), max,
      lo: r() < 0.15 ? 10000 : 0, hi: 30000, online: r() > 0.12 });
    kinds[url] = behave[(k + seed) % behave.length];
  });
  // the nearest is always one that will fail, and something somewhere works
  kinds[list[0].url] = 'silent'; list[0].online = true; list[0].users = 0; list[0].lo = 0;
  const last = list[list.length - 1]; last.online = true; last.users = 0; last.lo = 0; kinds[last.url] = 'ok';
  return { list, kinds };
}
/** the reference: the nearest receiver covering kHz, online, with room, not one that failed */
export function pick(list, failed, kHz) {
  let best = null;
  for (const s of list) {
    if (failed.has(s.url) || !s.online || s.users >= s.max || kHz < s.lo || kHz > s.hi) continue;
    if (!best || s.km < best.km) best = s;
  }
  return best ? best.url : null;
}
/** run a session with a chooser: pick, connect (the reference connect), remember failures; gives back what happened */
export function session(pickFn, seed = 1, kHz = 7110) {
  const { list, kinds } = receivers(seed);
  const w = world(kinds), failed = new Set(), tried = [];
  for (let n = 0; n < 20; n++) {
    const url = pickFn(list.map(s => ({ ...s })), failed, kHz);
    if (url === null || url === undefined) return { ok: false, tried, failed, list, kinds, w };
    tried.push(url);
    if (!kinds[url]) return { ok: false, tried, failed, list, kinds, w, bad: `${url} isn't in the list` };
    const r = connect(w, url, 2);
    if (r.ok) return { ok: true, url, tried, failed, list, kinds, w };
    failed.add(url);
  }
  return { ok: false, tried, failed, list, kinds, w };
}

// ------------------------------------------------------------------ frames: never let bad bytes in

/** a frame the way a WebSocket server sends one: 0x82 (a whole binary message), the length, the bytes.
    Length under 126: one byte. Up to 65535: 126, then two bytes (big-endian). Beyond: 127 and eight bytes. */
export function frame(payload, claim = null) {
  const n = claim === null ? payload.length : claim;
  const head = n < 126 ? [0x82, n] : n < 65536 ? [0x82, 126, n >> 8, n & 255] : [0x82, 127, 0, 0, 0, 0, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  const out = new Uint8Array(head.length + payload.length);
  out.set(head, 0); out.set(payload, head.length);
  return out;
}
/** the reference: 'wait' (not all here yet), 'too big' (over limit: as soon as the length says so), or the payload */
export function parseFrame(bytes, limit = 8192) {
  if (bytes.length < 2) return 'wait';
  let len = bytes[1] & 127, head = 2;
  if (len === 127) return 'too big';
  if (len === 126) {
    if (bytes.length < 4) return 'wait';
    len = bytes[2] * 256 + bytes[3]; head = 4;
  }
  if (len > limit) return 'too big';
  if (bytes.length < head + len) return 'wait';
  return bytes.slice(head, head + len);
}
/** the reference: anything not a finite number becomes 0, and nothing past ±1 */
export function clean(xs) {
  const out = new Float32Array(xs.length);
  for (let k = 0; k < xs.length; k++) out[k] = Number.isFinite(xs[k]) ? Math.max(-1, Math.min(1, xs[k])) : 0;
  return out;
}

// ------------------------------------------------------------------ matching: an atlas of places and an input

export const CELLS = 180;          // 25 Hz cells: 0..4.5 kHz, the width AM and "both" are matched over
export const SIDEBAND = 120;       // 3 kHz: the narrowest Neurosonde ever judges

/** the Pearson score Neurosonde's match mode is built on: subtract each one's average (loudness doesn't decide),
    then the cosine of the angle between them. 1 = the same shape, 0 = nothing alike. */
export function score(a, b, cells) {
  let ma = 0, mb = 0;
  for (let k = 0; k < cells; k++) { ma += a[k]; mb += b[k]; }
  ma /= cells; mb /= cells;
  let ab = 0, aa = 0, bb = 0;
  for (let k = 0; k < cells; k++) { const x = a[k] - ma, y = b[k] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}
/** where the input's content ends: one past the last cell within 30 dB of its loudest, never under 3 kHz */
export function reach(db, floor = SIDEBAND) {
  let top = -Infinity;
  for (const v of db) top = Math.max(top, v);
  let edge = 0;
  for (let k = db.length - 1; k >= 0; k--) if (db[k] > top - 30) { edge = k + 1; break; }
  return Math.max(floor, Math.min(db.length, edge));
}
/** the best-scoring place */
export function best(target, places, cells, sc = score) {
  let at = -1, s = -Infinity;
  places.forEach((p, k) => { const v = sc(target, p, cells); if (v > s) { s = v; at = k; } });
  return { place: at, score: s };
}

/** a band of 40 places (seeded), each a dB spectrum over 180 cells. The input is place `from` heard through a
    3 kHz filter: everything above cell 120 is gone. Some places are quiet up there anyway. */
export function atlas(seed = 1) {
  const r = rng(seed * 104729 + 11);
  const gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += r(); return (s - 3) * 1.4; };
  const places = [];
  for (let p = 0; p < 40; p++) {
    const quietTop = p % 3 === 0;
    const db = new Float32Array(CELLS);
    for (let k = 0; k < CELLS; k++) db[k] = -100 + 2 * gauss();
    const n = 3 + Math.floor(r() * 4);
    for (let s = 0; s < n; s++) {
      const at = Math.floor(r() * (quietTop ? SIDEBAND - 6 : CELLS)), wide = 2 + r() * 8, lv = 25 + r() * 35;
      for (let k = 0; k < CELLS; k++) { if (quietTop && k >= SIDEBAND) continue; const d = (k - at) / wide; db[k] = Math.max(db[k], -100 + lv * Math.exp(-d * d)); }
    }
    if (!quietTop) { const at = SIDEBAND + 8 + Math.floor(r() * 50); for (let k = 0; k < CELLS; k++) { const d = (k - at) / 5; db[k] = Math.max(db[k], -100 + (35 + r() * 5) * Math.exp(-d * d)); } }
    places.push(db);
  }
  let from = 1 + 3 * Math.floor(r() * 13);            // a place with stations above 3 kHz (never a quiet-top one)
  if (from % 3 === 0) from++;
  const target = new Float32Array(CELLS);
  for (let k = 0; k < CELLS; k++) target[k] = k < SIDEBAND ? places[from][k] + gauss() * 0.8 : -105 + 2 * gauss();
  return { places, target, from };
}
/** how often score( ) over `cells` (a number, or a function of the target) finds where the input came from, over 16 bands */
export function found(sc = score, cells = CELLS) {
  let n = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const a = atlas(seed), K = typeof cells === 'function' ? cells(a.target) : cells;
    if (best(a.target, a.places, K, sc).place === a.from) n++;
  }
  return n;
}

/** the reference: hold or move a voice. here = where it is; stay = its score there, measured now.
    Move only to a better place that scores at least minScore and beats staying by margin. */
export function decide(target, places, here, cells, minScore = 0.35, margin = 0.085, sc = score) {
  const b = best(target, places, cells, sc);
  const stay = sc(target, places[here], cells);
  if (b.place !== here && b.score >= minScore && b.score > stay + margin) return b.place;
  return here;
}
/** a voice over 60 updates while the band shimmers: how many times it moved, and where it ended */
export function shimmer(decideFn, seed = 3) {
  const a = atlas(seed), r = rng(seed * 31 + 7);
  // a twin of the input's place, nearly as good: the scores of the two trade places as the band shimmers
  const twin = a.places[a.from].map((v, k) => v + (k % 7 === 0 ? 1.5 : 0));
  const places = a.places.map(p => p.slice()); places.push(twin);
  let here = 0, moves = 0;
  for (let t = 0; t < 60; t++) {
    const now = places.map(p => p.map(v => v + (r() - 0.5) * 3));
    const to = decideFn(a.target, now, here, SIDEBAND);
    if (typeof to !== 'number' || !(to >= 0 && to < now.length)) return { bad: `decide gave back ${JSON.stringify(to)}: a place number 0..${now.length - 1}` };
    if (to !== here) { moves++; here = to; }
  }
  return { moves, here, from: a.from, twin: places.length - 1 };
}

/** a place with nothing in it but hiss (seeded): nothing scores well against it */
export function hiss(seed = 1) {
  const r = rng(seed * 6007 + 5);
  return Float32Array.from({ length: CELLS }, () => -100 + 6 * r());
}
