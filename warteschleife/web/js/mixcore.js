// The arithmetic of the transitions, without any sound: where the beats are, when a transition starts, and the curves of every kind.
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
/** where a filter stands, 0..1, as a frequency; 0 and 1 let everything through */
export const hz = (x) => 5 * 4800 ** clamp(x);
export const RATE = 11025;   // of the mono copy the beats are read from

// ---- the curves. x runs 0..1 over the transition; up and down belong together: their powers add up to one
const up = (x, a = 0, b = 1) => Math.sin((Math.PI / 2) * clamp((x - a) / (b - a || 1e-9))), down = (x, a = 0, b = 1) => Math.cos((Math.PI / 2) * clamp((x - a) / (b - a || 1e-9)));
export const LANES = ['vol', 'low', 'mid', 'high', 'hp', 'lp', 'verb', 'echo'];
export const REST = { vol: 1, low: 1, mid: 1, high: 1, hp: 0, lp: 1, verb: 0, echo: 0 };
const flat = (x) => x + (0.9 * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);
export const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** kinds: {name, info, max: longest in bars, enter: where the new song begins, hand: where it becomes the current one, beat: needs matched tempo, pair: loudness stays, make(c) => {a, b, g, fx}}
 *  a, b: curves of the old and the new song; g: hold and wet of the reverb; fx: what the old song's tape does. c: {beat, bar (both as parts of x), dur, r (random), res, depth} */
export const KINDS = {
  fade: { name: 'smooth fade', info: 'one goes, one comes, equal power', pair: 1, make: () => ({ a: { vol: down }, b: { vol: up } }) },
  long: { name: 'long blend', info: 'both stay together for most of the time', pair: 1, make: () => ({ a: { vol: (x) => down(flat(x)) }, b: { vol: (x) => up(flat(x)) } }) },
  bass: { name: 'bass swap', info: 'mids and highs blend, the basses change places on a beat in the middle', pair: 1, make: (c) => { const s = [0.5 - c.beat / 2, 0.5 + c.beat / 2]; return { a: { mid: down, high: down, low: (x) => down(x, ...s) }, b: { mid: up, high: up, low: (x) => up(x, ...s) } }; } },
  iso: { name: 'isolator', info: 'highs, mids, basses change hands one after the other, fully cut', pair: 1, make: (c) => trio((k) => { const at = [0.75, 0.5, 0.25][k]; return [at - Math.min(0.1, c.beat), at + Math.min(0.1, c.beat)]; }) },
  eq: { name: 'eq in three stages', info: 'the same, slow and overlapping', pair: 1, make: () => trio((k) => [[0.5, 1], [0.25, 0.75], [0, 0.5]][k]) },
  sweepup: { name: 'filter up', info: 'the old song thins out from below', make: () => ({ a: { hp: (x) => clamp(x * 1.05) ** 0.75, vol: (x) => down(x, 0.75, 1) }, b: { vol: (x) => up(x, 0, 0.7), low: (x) => up(x, 0.25, 0.6) } }) },
  sweepdown: { name: 'filter down', info: 'the old song sinks into its bass', make: () => ({ a: { lp: (x) => 1 - 0.72 * x ** 0.7, vol: (x) => down(x, 0.6, 1) }, b: { mid: (x) => up(x, 0, 0.6), high: (x) => up(x, 0, 0.5), low: (x) => up(x, 0.6, 0.95) } }) },
  cross: { name: 'filters crossed', info: 'the new song takes over from the bass upwards', pair: 1, make: () => ({ a: { hp: (x) => x }, b: { lp: (x) => x } }) },
  crossdown: { name: 'filters crossed, from the top', info: 'the new song takes over from the highs downwards', pair: 1, make: () => ({ a: { lp: (x) => 1 - x }, b: { hp: (x) => 1 - x } }) },
  bands: { name: 'band by band', info: 'an octave changes hands at every step', pair: 1, make: (c) => { const n = 11, s = (x) => { const y = x * n, k = Math.floor(y); return clamp((k + clamp((y - k) / Math.min(1, c.beat * n || 1))) / n); }; return { a: { hp: s }, b: { lp: s } }; } },
  under: { name: 'under water', info: 'the old song goes under, the new one comes up', make: () => ({ a: { lp: (x) => 1 - 0.55 * Math.sin((Math.PI / 2) * clamp(x / 0.5)), verb: (x) => 0.7 * up(x, 0.1, 0.5) * down(x, 0.6, 0.9), vol: (x) => down(x, 0.35, 0.85) }, b: { lp: (x) => 0.45 + 0.55 * clamp((x - 0.4) / 0.6), verb: (x) => 0.5 * down(x, 0.4, 0.95), vol: (x) => up(x, 0.3, 0.75) } }) },
  echo: { name: 'echo out', info: 'the old song leaves in its own echo', max: 8, enter: 0.5, hand: 0.55, make: (c) => ({ a: { echo: (x) => up(x, 0, 0.4) * (1 - clamp((x - 0.5) / 0.01)), vol: (x) => 1 - clamp((x - 0.5) / 0.01), hp: (x) => 0.45 * clamp(x / 0.5) }, b: { vol: (x) => up(x, 0.5, 0.5 + Math.min(0.3, c.beat)) } }) },
  swell: { name: 'reverb swell', info: 'the old song dissolves in a large space, the new one steps out of it', enter: 0.35, hand: 0.55, make: () => ({ a: { verb: (x) => up(x, 0, 0.5) * down(x, 0.6, 0.8), vol: (x) => down(x, 0.2, 0.65) }, b: { verb: (x) => 0.8 * down(x, 0.5, 1), vol: (x) => up(x, 0.4, 1) } }) },
  freeze: { name: 'reverb freeze', info: 'one moment of the old song stands still, the new one grows under it', enter: 0.4, make: () => ({ a: { verb: (x) => up(x, 0.05, 0.28) * down(x, 0.32, 0.36), vol: (x) => down(x, 0.28, 0.42) }, b: { vol: (x) => up(x, 0.4, 0.95) }, g: { hold: (x) => clamp((x - 0.3) / 0.03) * (1 - clamp((x - 0.93) / 0.05)), wet: (x) => down(x, 0.5, 0.95) } }) },
  wash: { name: 'wash', info: 'echo into reverb, thinner and thinner', enter: 0.3, hand: 0.6, make: () => ({ a: { echo: (x) => 0.8 * up(x, 0, 0.4) * down(x, 0.5, 0.7), verb: (x) => up(x, 0.1, 0.6) * down(x, 0.65, 0.85), hp: (x) => 0.55 * clamp(x / 0.7), vol: (x) => down(x, 0.25, 0.7) }, b: { vol: (x) => up(x, 0.35, 0.95), low: (x) => up(x, 0.45, 0.8) } }) },
  tape: { name: 'tape stop', info: 'the machine is switched off', max: 2, enter: 0.6, hand: 0.6, make: () => ({ a: { vol: (x) => down(x, 0.55, 0.75) }, b: { vol: (x) => up(x, 0.6, 0.64) }, fx: [{ x: 0, k: 'stop', len: 0.7, to: 0 }] }) },
  dive: { name: 'half speed', info: 'the old song falls an octave under the new one', make: () => ({ a: { vol: (x) => down(x, 0.4, 1), lp: (x) => 1 - 0.35 * clamp((x - 0.3) / 0.7) }, b: { vol: (x) => up(x, 0.25, 0.8), low: (x) => up(x, 0.5, 0.9) }, fx: [{ x: 0.1, k: 'stop', len: 0.6, to: 0.5 }] }) },
  spin: { name: 'backspin', info: 'the record is pulled back', max: 2, enter: 0.6, hand: 0.6, make: () => ({ a: { vol: (x) => down(x, 0.5, 0.7), verb: (x) => 0.4 * up(x, 0, 0.3) * down(x, 0.4, 0.6) }, b: { vol: (x) => up(x, 0.6, 0.64) }, fx: [{ x: 0, k: 'spin', len: 0.7 }] }) },
  gate: { name: 'stutter', info: 'chopped by the beat, finer and finer', max: 8, make: (c) => ({ a: { vol: (x) => down(x, 0.6, 1) * chop(x, c, 1), hp: (x) => 0.35 * x }, b: { vol: (x) => up(x, 0, 0.8) * chop(x, c, 0), low: (x) => up(x, 0.5, 0.6) } }) },
  roll: { name: 'loop roll', info: 'one beat, a half, a quarter, an eighth, then the new song', max: 4, enter: 0.94, hand: 0.94, make: (c) => ({ a: { hp: (x) => 0.55 * clamp(x / 0.94) ** 2, vol: (x) => 1 - clamp((x - 0.935) / 0.01) }, b: { vol: (x) => clamp((x - 0.94) / 0.005) }, fx: [1, 0.5, 0.25, 0.125].map((n, i) => ({ x: Math.round((i * 0.235) / c.beat) * c.beat, k: 'loop', beats: n })) }) },
  grains: { name: 'granular dissolve', info: 'the old song falls into grains and blows away', make: () => ({ a: { vol: (x) => down(x, 0.45, 1), verb: (x) => 0.35 * up(x, 0.3, 0.7) * down(x, 0.8, 1), hp: (x) => 0.3 * clamp((x - 0.4) / 0.6) }, b: { vol: (x) => up(x, 0.2, 0.85), low: (x) => up(x, 0.4, 0.7) }, fx: [{ x: 0.02, k: 'grain', len: 0.6 }] }) },
  trade: { name: 'trade bars', info: 'the songs answer each other bar by bar', beat: 1, max: 16, make: (c) => { const n = Math.max(2, Math.round(1 / c.bar)), who = (x) => { const k = Math.min(n - 1, Math.floor(x * n + 1e-6)); return k === 0 ? 0 : k === n - 1 ? 1 : k % 2; }, s = (x) => { const e = Math.min(0.02, c.beat / 8), k = Math.floor(x * n + 1e-6) / n, was = k > 0 ? who(k - 0.5 / n) : 0; return was + (who(x) - was) * clamp((x - k) / e); }; return { a: { vol: (x) => down(s(x)) }, b: { vol: (x) => up(s(x)) } }; } },
  cut: { name: 'cut on the one', info: 'no blend at all', max: 0.25, enter: 0, hand: 0, make: (c) => ({ a: { vol: (x) => 1 - clamp(x / Math.min(1, 0.006 / c.dur)) }, b: { vol: (x) => clamp(x / Math.min(1, 0.006 / c.dur)) } }) },
  mixed: { name: 'mixed', info: 'every band goes its own way, different each time', pair: 1, make: (c) => { const w = [0, 1, 2].map(() => { const a = c.r() * 0.6; return [a, clamp(a + 0.12 + c.r() * 0.5)]; }), t = trio((k) => w[k]); if (c.r() > 0.5) t.a.verb = (x) => 0.35 * up(x, 0.4, 0.8) * down(x, 0.85, 1); if (c.r() > 0.5) t.a.echo = (x) => 0.35 * up(x, 0.5, 0.8) * down(x, 0.9, 1); return t; } },
};
const BANDS3 = ['low', 'mid', 'high'], trio = (at) => ({ a: Object.fromEntries(BANDS3.map((b, k) => [b, (x) => down(x, ...at(k))])), b: Object.fromEntries(BANDS3.map((b, k) => [b, (x) => up(x, ...at(k))])) });
// a gate with edges of a sixth of its step; `side` 1 the old song, 0 the new one in the gaps
const chop = (x, c, side) => { const step = c.beat * (x < 0.5 ? 0.5 : 0.25), p = ((x / step) % 1 + 1) % 1, e = 0.16, open = p < 0.5 ? clamp(p / e) : 1 - clamp((p - 0.5) / e), d = clamp(x / 0.15) * clamp((1 - x) / 0.1); return 1 - d * (side ? 1 - open : open); };
export const DRAW = { beat: ['bass', 'eq', 'iso', 'long', 'cross', 'bands', 'sweepup', 'mixed', 'fade'], free: ['swell', 'echo', 'freeze', 'fade', 'wash', 'under', 'grains', 'sweepdown'] };

/** the curves of a plan, with what the listener has drawn over them: {a: {lane: f}, b, g, fx} */
export function lanes(p, edits = {}) {
  const k = KINDS[p.kind], m = k.make({ beat: p.beat / p.dur, bar: (4 * p.beat) / p.dur, dur: p.dur, r: rng(p.seed) }), out = { a: {}, b: {}, g: { hold: () => 0, wet: () => 1, ...m.g }, fx: m.fx || [] };
  for (const s of ['a', 'b']) for (const l of LANES) { const e = edits[p.kind]?.[s + l]; out[s][l] = e ? drawn(e) : m[s]?.[l] || (() => REST[l]); }
  return out;
}
const drawn = (e) => (x) => { const y = clamp(x) * (e.length - 1), i = Math.min(e.length - 2, y | 0); return e[i] + (e[i + 1] - e[i]) * (y - i); };
/** a curve as points, fine enough for its steepest edge */
export function points(f, dur, from = 0) { const n = Math.max(33, Math.min(16385, Math.ceil((dur * (1 - from)) / 0.003) + 1)), c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = f(from + ((1 - from) * i) / (n - 1)); return c; }

// ---- reading a song: silence at its ends, beats
/** x: mono at RATE. {start, end} in seconds */
export function ends(x, rate = RATE) {
  const h = Math.round(rate / 50), n = Math.floor(x.length / h), loud = (i) => { let s = 0; for (let k = i * h; k < (i + 1) * h; k++) s += x[k] * x[k]; return s / h > 1e-5; };   // -50 dB
  let a = 0, b = n - 1; while (a < n && !loud(a)) a++; while (b > a && !loud(b)) b--; return a >= n ? { start: 0, end: x.length / rate } : { start: Math.max(0, a - 1) / 50, end: Math.min(x.length / rate, (b + 2) / 50) };
}
/** beats near one end of a song. x mono at RATE, bpm roughly known, [t0, t1] seconds. {bpm, phase: seconds of one beat, conf 0..1} */
export function beats(x, bpm, t0, t1, rate = RATE) {
  const H = 32, a = Math.max(0, Math.floor(t0 * rate)), n = Math.floor((Math.min(x.length, t1 * rate) - a) / H) - 1; if (n < 1000 || !bpm) return null;
  const f = new Float32Array(n); let l1 = 0, l2 = 0, el = 0, eh = 0; const k = 1 - Math.exp((-2 * Math.PI * 140) / rate);
  for (let i = 0, p0 = 0, p1 = 0; i < n; i++) { el = eh = 0; for (let j = a + i * H; j < a + (i + 1) * H; j++) { l1 += k * (x[j] - l1); l2 += k * (l1 - l2); el += l2 * l2; eh += (x[j] - l1) ** 2; } el = p0 * 0.6 + 0.4 * Math.log(1e-4 + el / H); eh = p1 * 0.6 + 0.4 * Math.log(1e-4 + eh / H); f[i] = i ? Math.max(0, el - p0) + 0.25 * Math.max(0, eh - p1) : 0; p0 = el; p1 = eh; }
  // fold the onsets on a period: the right one piles them all up in one place
  const B = 96, bin = new Float32Array(B), fold = (b) => { bin.fill(0); const s = (H / rate) * (b / 60) * B; for (let i = 0; i < n; i++) if (f[i]) { const y = (i * s) % B, q = y | 0; bin[q] += f[i] * (1 - y + q); bin[(q + 1) % B] += f[i] * (y - q); } let m = 0, at = 0, sum = 0; for (let i = 0; i < B; i++) { const v = bin[i] + 0.5 * (bin[(i + 1) % B] + bin[(i + B - 1) % B]); sum += v; if (v > m) { m = v; at = i; } } return [m, at, sum / B]; };
  let best = [0], at = bpm; const span = Math.max(1e-4, 15 / (bpm * (t1 - t0)) / 4);
  for (let r = -0.015; r <= 0.015; r += span) { const v = fold(bpm * (1 + r)); if (v[0] > best[0]) { best = v; at = bpm * (1 + r); } }
  for (let c = at, r = -span; r <= span; r += span / 12) { const v = fold(c * (1 + r)); if (v[0] > best[0]) { best = v; at = c * (1 + r); } }
  if (!best[0]) return null; best = fold(at); const g = (i) => { i = (i + 2 * B) % B; return bin[i] + 0.5 * (bin[(i + 1) % B] + bin[(i + B - 1) % B]); }, y0 = g(best[1] - 1), y1 = g(best[1]), y2 = g(best[1] + 1), d = y0 - 2 * y1 + y2 ? (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2) : 0;
  return { bpm: at, phase: a / rate + ((best[1] + d) / B) * (60 / at), conf: clamp((best[0] / best[2] - 1.6) / 4) };
}
/** the bpm of `b` counted so that it is nearest to a's: half and double are the same dance */
export const folded = (a, b) => [b, 2 * b, b / 2].sort((x, y) => Math.abs(Math.log(a / x)) - Math.abs(Math.log(a / y)))[0];
const near = (g, t) => g.phase + Math.round((t - g.phase) / (60 / g.bpm)) * (60 / g.bpm);

/** a, b: {id, start, end, dur, tail: beats at its end, head: beats at its beginning, first}. set: the listener's settings. from: earliest place in a.
 *  {kind, matched, ratio (speed of the new song), at (place in a), into (place in b), dur, beat, bars, seed} or null when there is no room */
export function plan(a, b, set, { from = 0, seed = 1, album } = {}) {
  if (album) return { kind: 'cut', gapless: true, matched: false, ratio: 1, at: a.dur - 0.006, into: 0, dur: 0.006, beat: 0.5, bars: 0, seed };
  const ta = a.tail, tb = b.head, ea = set.skip ? a.end : a.dur, sb = set.skip ? b.start : 0, room = Math.min((b.dur - sb) * 0.45, 280);
  const bb = ta && tb ? folded(ta.bpm, tb.bpm) : 0, matched = !!bb && ta.conf >= 0.3 && tb.conf >= 0.3 && Math.abs(ta.bpm / bb - 1) <= set.range / 100 + 1e-9;
  let r = rng(seed), kind = set.kind; const pool = (list) => { const l = list.filter((k) => !set.not?.includes(k)); return l.length ? l : list; };
  if (kind === 'smart') { const l = pool(matched ? DRAW.beat : DRAW.free); kind = l[(r() * l.length) | 0]; } else if (kind === 'random') { const l = pool(Object.keys(KINDS).filter((k) => matched || !KINDS[k].beat)); kind = l[(r() * l.length) | 0]; }
  if (KINDS[kind].beat && !matched) kind = 'fade'; const K = KINDS[kind], beat = 60 / (ta?.conf >= 0.3 ? ta.bpm : 120);
  if (!matched) {
    let dur = Math.min(set.secs, room, ea - from, K.max ? K.max * 4 * beat : 1e9); if (ea - from < 1 && set.secs >= 1) return null; if (kind === 'cut') dur = 0.02; dur = Math.max(0.02, dur);
    return { kind, matched, ratio: 1, at: ea - dur, into: sb, dur, beat, bars: 0, seed };
  }
  let bars = Math.min(set.bars, K.max || 128); while (bars > 0.25 && bars * 4 * beat > Math.min(room, ea - from)) bars /= 2; if (ea - from < 2 * beat) return null;
  const dur = bars * 4 * beat, one = near(ta, a.first ?? a.start), P = set.phrase * beat; let at = one + Math.floor((ea - dur - one) / P + 1e-6) * P;
  if (at < from) at = one + Math.ceil((from - one) / (4 * beat) - 1e-6) * 4 * beat; if (at + dur > ea + 0.05) at = near(ta, ea - dur - beat / 2);
  let into = near(tb, Math.max(sb, b.first ?? sb)); const bt = 60 / tb.bpm; if (into < sb - 0.03) into += bt; if (into < 0) into += bt;
  return { kind, matched, ratio: ta.bpm / bb, at, into, dur, beat, bars, seed };
}
/** when the new song starts to run, as a part of the transition; on a beat when the tempo is matched */
export const enters = (p) => { const e = KINDS[p.kind].enter || 0; return p.matched ? (Math.round((e * p.dur) / p.beat) * p.beat) / p.dur : e; };

/** where x (one second of what came out) lies in y (a longer stretch of the same song), in samples: {at, score}. The loudness
 *  outline finds the places, the waveform itself decides between them and gives the sample */
export function locate(x, y, rate = 48000) {
  const h = Math.round(rate / 1000), env = (s) => { const n = Math.floor(s.length / h), e = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let k = i * h; k < i * h + h; k++) v += s[k] * s[k]; e[i] = Math.log(1e-6 + v / h); } for (let i = n - 1; i > 0; i--) e[i] -= e[i - 1]; e[0] = 0; return e; };
  const ex = env(x), ey = env(y), c = []; for (let l = 0; l + ex.length <= ey.length; l++) { let s = 0; for (let i = 0; i < ex.length; i++) s += ex[i] * ey[l + i]; c.push([s, l]); }
  c.sort((p, q) => q[0] - p[0]); const tops = []; for (const v of c) { if (tops.length > 11) break; if (tops.every((t) => Math.abs(t - v[1]) > 6)) tops.push(v[1]); }
  const corr = (at, step) => { let s = 0, a = 1e-12, b = 1e-12; for (let i = 0; i < x.length; i += step) { const u = x[i], v = y[at + i] || 0; s += u * v; a += u * u; b += v * v; } return s / Math.sqrt(a * b); };
  let best = { at: 0, score: -1 }; const seek = (mid, reach, by, step) => { for (let d = -reach; d <= reach; d += by) { const s = corr(mid + d, step); if (s > best.score) best = { at: mid + d, score: s }; } };
  for (const t of tops) seek(t * h, 4 * h, 6, 7); seek(best.at, 8, 1, 1); return best;
}
