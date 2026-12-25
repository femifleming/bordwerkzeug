// Pure helpers for paper's second chapter (no DOM: node tests import this).
//
//   mm            millimetres to points, the way a panel drawing needs them
//   parsePs       reads what `==` printed ([1 2 (in)] and friends) back into JavaScript values
//   clearances    a design rule check for panel parts: which holes sit too close together?
//   parseSmf      reads a Standard MIDI File, byte by byte, and says exactly where it goes wrong
//   zx            the ZX Spectrum's random number formula, to compare a learner's generator with

export const MM = 72 / 25.4;                       // points in a millimetre: 2.8346...
export const mm = v => v * MM;

/** Eurorack, from Doepfer's A-100 mechanical notes: 3U panels are 128.5 mm tall, 1 HP is 5.08 mm (0.2 inch) */
export const EURO = { height: 128.5, hp: 5.08, holeFromEdge: 3, firstHoleX: 7.5, holeDia: 3.2 };
/** the centres of a panel's mounting holes, in mm: [x, y] pairs (two holes up to 10 HP, four from there on) */
export function mountingHoles(hp) {
  const xs = [EURO.firstHoleX];
  if (hp >= 10) xs.push(EURO.firstHoleX + (hp - 3) * EURO.hp);
  return xs.flatMap(x => [[x, EURO.holeFromEdge], [x, EURO.height - EURO.holeFromEdge]]);
}

// ------------------------------------------------------------------ reading `==` output

/**
 * Reads PostScript values as `==` and `pstack` print them: numbers, (strings), /names, words,
 * [arrays] and {procedures} (both become arrays), nested as deep as they go. Returns an array of the values found.
 */
export function parsePs(text) {
  const s = String(text || '');
  let i = 0;
  const list = close => {
    const out = [];
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === ']' || c === '}') { i++; if (c === close) return out; continue; }
      if (c === '[') { i++; out.push(list(']')); continue; }
      if (c === '{') { i++; out.push(list('}')); continue; }
      if (c === '(') {
        let depth = 1, t = ''; i++;
        while (i < s.length && depth) {
          const d = s[i++];
          if (d === '\\' && i < s.length) { t += s[i++]; continue; }
          if (d === '(') depth++;
          if (d === ')' && !--depth) break;
          t += d;
        }
        out.push(t); continue;
      }
      let j = i;
      while (j < s.length && !/[\s\[\]{}()]/.test(s[j])) j++;
      const w = s.slice(i, j); i = j;
      out.push(/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(w) ? Number(w) : w);
    }
    return out;
  };
  return list('');
}

/** the top of a result's stack (the bench gives it bottom first, as text) read as a value; undefined if empty */
export function top(stack) {
  if (!stack || !stack.length) return undefined;
  return parsePs(stack[stack.length - 1])[0];
}

// ------------------------------------------------------------------ panel design rules

/**
 * parts: [[x, y, diameter, label], ...] in mm. Returns the problems found, as text lines:
 *   two holes whose edges are closer than `gap`, and holes whose edge is closer than `edge` to the panel's side
 *   or inside the `rail` strips at the top and bottom (where the case's rails are).
 */
export function clearances(parts, { w = 50.5, h = EURO.height, gap = 3, edge = 1.5, rail = 10 } = {}) {
  const out = [];
  const ok = p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(v => typeof v === 'number' && isFinite(v));
  const ps = (parts || []).filter(ok);
  for (let a = 0; a < ps.length; a++) {
    const [x, y, d, name = 'part ' + a] = ps[a];
    if (x - d / 2 < edge || x + d / 2 > w - edge) out.push(`${name} is off the side`);
    if (y - d / 2 < rail || y + d / 2 > h - rail) out.push(`${name} is under a rail`);
    for (let b = a + 1; b < ps.length; b++) {
      const [x2, y2, d2, name2 = 'part ' + b] = ps[b];
      const free = Math.hypot(x2 - x, y2 - y) - (d + d2) / 2;
      if (free < gap - 1e-6) out.push(`${name} and ${name2} are ${Math.max(0, free).toFixed(1)} mm apart`);
    }
  }
  return out;
}

// ------------------------------------------------------------------ Standard MIDI Files

const tag = (b, at) => String.fromCharCode(b[at] || 0, b[at + 1] || 0, b[at + 2] || 0, b[at + 3] || 0);
const be = (b, at, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + (b[at + i] || 0); return v; };

/** a variable-length quantity: 7 bits a byte, top bit set on every byte but the last. Returns [value, next position]. */
export function readVlq(b, at) {
  let v = 0;
  for (let k = 0; k < 4; k++) {
    if (at >= b.length) return [NaN, at];
    const c = b[at++];
    v = v * 128 + (c & 127);
    if (c < 128) return [v, at];
  }
  return [NaN, at];
}
/** the bytes of a variable-length quantity */
export function vlq(n) {
  const out = [n & 127];
  for (n = Math.floor(n / 128); n > 0; n = Math.floor(n / 128)) out.unshift((n & 127) | 128);
  return out;
}

/**
 * Reads a Standard MIDI File. Always returns what it could read:
 *   { ok, error, format, ntracks, division, tracks: [{ declared, events: [{ tick, status, a, b }], ended }],
 *     notes: [{ pitch, start, dur, vel, ch }], ticks }
 * `error` is a plain sentence about the first thing that's wrong.
 */
export function parseSmf(bytes) {
  const b = bytes || [], r = { ok: false, error: '', tracks: [], notes: [], ticks: 0 };
  const fail = why => { r.error = why; return r; };
  if (b.length < 4 || tag(b, 0) !== 'MThd') return fail('A MIDI file starts with the four letters MThd.');
  if (b.length < 14) return fail(`The header is 14 bytes: MThd, a length of 6, then three 2-byte numbers. Only ${b.length} bytes came out.`);
  if (be(b, 4, 4) !== 6) return fail(`After MThd comes the header's length as 4 bytes, big end first: 00 00 00 06. This file says ${[4, 5, 6, 7].map(i => b[i].toString(16).padStart(2, '0')).join(' ')}.`);
  r.format = be(b, 8, 2); r.ntracks = be(b, 10, 2); r.division = be(b, 12, 2);
  if (r.format > 2) return fail(`The format is 0, 1 or 2; this file says ${r.format}. Are the two bytes the right way round (big end first)?`);
  if (!r.division || r.division > 0x7fff) return fail(`Ticks per quarter note is ${r.division}: it should be something like 96 or 480. Are the bytes the right way round?`);
  let at = 14;
  while (at < b.length) {
    if (tag(b, at) !== 'MTrk') return fail(`At byte ${at} a track should start with MTrk, but the bytes there are ${[0, 1, 2, 3].map(i => (b[at + i] || 0).toString(16).padStart(2, '0')).join(' ')}.`);
    if (at + 8 > b.length) return fail('MTrk needs 4 more bytes after it: how long the track is.');
    const declared = be(b, at + 4, 4), start = at + 8, end = start + declared;
    const tr = { declared, events: [], ended: false };
    r.tracks.push(tr);
    if (end > b.length) return fail(`The track says it is ${declared} bytes long, but only ${b.length - start} bytes follow it.`);
    let p = start, tick = 0, running = 0;
    const on = new Map();
    while (p < end) {
      let d; [d, p] = readVlq(b, p);
      if (!(d >= 0)) return fail(`The time before the event at byte ${p} isn't a proper variable-length number.`);
      tick += d;
      let status = b[p];
      if (status < 128) { if (!running) return fail(`At byte ${p} a status byte (128 or more) should come after the time, but there is ${status}.`); status = running; } else p++;
      if (status === 255) {                                 // meta: type, length, data
        const type = b[p++]; let len; [len, p] = readVlq(b, p);
        tr.events.push({ tick, status, a: type, b: len });
        p += len || 0;
        if (type === 0x2f) { tr.ended = true; break; }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) { let len; [len, p] = readVlq(b, p); p += len || 0; continue; }
      running = status;
      const kind = status & 0xf0, ch = status & 15, two = kind !== 0xc0 && kind !== 0xd0;
      const a = b[p++], v = two ? b[p++] : 0;
      if (p > end) return fail('The last event runs past the end of the track: the length in the MTrk header is too small.');
      if (a > 127 || v > 127) return fail(`At tick ${tick} a data byte is over 127 (${a > 127 ? a : v}): pitches and velocities stop at 127. Is a time missing before the next event?`);
      tr.events.push({ tick, status, a, b: v });
      const key = ch * 128 + a;
      if (kind === 0x90 && v > 0) { if (!on.has(key)) on.set(key, { tick, vel: v }); }
      else if (kind === 0x80 || kind === 0x90) {
        const s = on.get(key);
        if (s) { r.notes.push({ pitch: a, start: s.tick, dur: tick - s.tick, vel: s.vel, ch }); on.delete(key); }
      }
    }
    r.ticks = Math.max(r.ticks, tick);
    if (!tr.ended) return fail('The track has to finish with the end-of-track event: FF 2F 00 (after a time, like every event).');
    if (p !== end) return fail(`The track's length says ${declared} bytes, but its events take ${p - start}. Count them again: that number is what a player trusts.`);
    if (on.size) return fail(`${on.size} note${on.size > 1 ? 's are' : ' is'} switched on and never off: every 144 (note on) needs a 128 (note off) for the same pitch.`);
    at = end;
  }
  if (!r.tracks.length) return fail('The header is right. Now the track: MTrk, its length, its events.');
  if (r.tracks.length !== r.ntracks) return fail(`The header promises ${r.ntracks} track${r.ntracks === 1 ? '' : 's'}, the file has ${r.tracks.length}.`);
  r.notes.sort((x, y) => x.start - y.start || x.pitch - y.pitch);
  r.ok = true;
  return r;
}

/** bytes as a hex dump: 16 a row, with the letters they spell on the right */
export function hexdump(bytes, max = 160) {
  const rows = [];
  for (let i = 0; i < Math.min(bytes.length, max); i += 16) {
    const row = Array.from(bytes.slice(i, Math.min(i + 16, bytes.length, max)));
    rows.push(i.toString(16).padStart(4, '0') + '  ' + row.map(v => v.toString(16).padStart(2, '0')).join(' ').padEnd(48) + ' ' + row.map(v => v >= 32 && v < 127 ? String.fromCharCode(v) : '·').join(''));
  }
  if (bytes.length > max) rows.push(`… ${bytes.length - max} more`);
  return rows.join('\n');
}

// ------------------------------------------------------------------ small sums the checks compare against

/** the ZX Spectrum's RND: seed -> (seed + 1) * 75 mod 65537, minus 1 */
export const zx = seed => ((seed + 1) * 75) % 65537 - 1;

/** a point on a cubic Bezier curve at t (0..1), for one coordinate */
export const bezier = (p0, p1, p2, p3, t) => { const u = 1 - t; return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3; };

/** the corners of a Koch curve from (x0, y0), `len` long, `depth` rewrites deep: [[x, y], ...] */
export function koch(depth, x0, y0, len) {
  let s = 'F';
  for (let d = 0; d < depth; d++) s = s.replace(/F/g, 'F+F--F+F');
  const step = len / 3 ** depth, pts = [[x0, y0]];
  let a = 0, x = x0, y = y0;
  for (const c of s) {
    if (c === '+') a += 60; else if (c === '-') a -= 60;
    else { x += step * Math.cos(a * Math.PI / 180); y += step * Math.sin(a * Math.PI / 180); pts.push([x, y]); }
  }
  return pts;
}

// ------------------------------------------------------------------ L-systems, for checking a turtle's drawing

/** rewrites `axiom` `depth` times with `rules` ({ F: 'F+F--F+F' }) */
export function lsystem(axiom, rules, depth) {
  let s = axiom;
  for (let d = 0; d < depth; d++) s = Array.from(s, c => rules[c] !== undefined ? rules[c] : c).join('');
  return s;
}
/**
 * walks a turtle through a program: F forward (drawing), + left, - right, [ remember, ] go back.
 * Returns the lines drawn: [[x1, y1, x2, y2], ...]
 */
export function turtle(program, { angle = 90, step = 10, x = 0, y = 0, heading = 0 } = {}) {
  const segs = [], stack = [];
  for (const c of program) {
    if (c === 'F') {
      const nx = x + step * Math.cos(heading * Math.PI / 180), ny = y + step * Math.sin(heading * Math.PI / 180);
      segs.push([x, y, nx, ny]); x = nx; y = ny;
    } else if (c === '+') heading += angle;
    else if (c === '-') heading -= angle;
    else if (c === '[') stack.push([x, y, heading]);
    else if (c === ']' && stack.length) [x, y, heading] = stack.pop();
  }
  return segs;
}

/** the bytes of a one-track MIDI file playing `pitches` one after another, each `dur` ticks long */
export function smf(pitches, { dur = 96, vel = 100, division = 96 } = {}) {
  const trk = [];
  for (const p of pitches) trk.push(0, 0x90, p, vel, ...vlq(dur), 0x80, p, 0);
  trk.push(0, 0xff, 0x2f, 0);
  const n = trk.length;
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, division >> 8, division & 255,
    0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...trk]);
}
