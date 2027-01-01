// Transitions between two songs. The curves and the timing are in mixcore.js; here they become sound.
//   deck.head > warte-deck (player, or decoded sound to the sample) > isolator > high-pass > low-pass > level > deck.tail
//                                                                                              \ sends > reverb, echo > master.bus
// During a transition both songs are played from decoded sound: a media element cannot start on a given sample, drops out when its speed
// changes, and does not say exactly where it is. Before and after, the element plays, and the place is found by comparing waveforms.
import { ctx, cur, other, decks, master, mixer, handOver, player, ramp, worklets, mediaUrl } from './sound.js';
import { D, S, ask, save } from './app.js';
import { KINDS, LANES, REST, RATE, beats, clamp, ends, enters, hz, lanes, locate, plan, points } from './mixcore.js';

export const DEF = { on: true, kind: 'smart', bars: 16, secs: 8, range: 6, pitch: true, phrase: 16, glide: 4, skip: true, albums: true, where: 'always', fams: [], stations: [], not: [], lowcut: 220, highcut: 2800, res: -3, decay: 5, damp: 0.35, div: 0.75, feed: 0.55, wet: 0.9, edits: {} };
/** always the same object: the page keeps it and writes into it while the engine reads */
export const set = () => { const m = (D().set.mix ||= {}); for (const k in DEF) if (!(k in m)) m[k] = structuredClone(DEF[k]); return m; };

// ---- the sound path; takes any context, so that tests can render it
const Q2 = -3.0103, Q4 = (r) => [Math.min(-3.0103, r), r];   // in dB, as the browser wants them for low- and high-pass; `r` is the bump at the edge of a sweep
const bq = (c, type, frequency, Q) => new BiquadFilterNode(c, { type, frequency, Q }), gn = (c, v) => new GainNode(c, { gain: v, channelCount: 2, channelCountMode: 'explicit' });
/** isolator, filters, level and sends of one deck. The bands are Linkwitz-Riley, 24 dB per octave: together they are the song again */
export function strip(c, f1 = 220, f2 = 2800, res = DEF.res) {
  const line = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n[n.length - 1]; }, i = gn(c, 1), top = gn(c, 1), s = { in: i, low: gn(c, 1), mid: gn(c, 1), high: gn(c, 1), vol: gn(c, 1), verb: gn(c, 0), echo: gn(c, 0), split: [] };
  const lp = (f) => { const b = bq(c, 'lowpass', f, Q2); return b; }, hp = (f) => bq(c, 'highpass', f, Q2), l = [lp(f1), lp(f1), bq(c, 'allpass', f2, Math.SQRT1_2)], h = [hp(f1), hp(f1)], m = [lp(f2), lp(f2)], t = [hp(f2), hp(f2)];
  line(i, ...l, s.low, top); line(i, ...h); line(h[1], ...m, s.mid, top); line(h[1], ...t, s.high, top); s.split = [[l[0], l[1], h[0], h[1]], [l[2], ...m, ...t]];
  s.hp = Q4(res).map((q) => bq(c, 'highpass', 5, q)); s.lp = Q4(res).map((q) => bq(c, 'lowpass', c.sampleRate / 2, q)); line(top, ...s.hp, ...s.lp, s.vol); s.lp[1].connect(s.verb); s.lp[1].connect(s.echo); s.out = s.vol;
  s.params = (lane) => (lane === 'hp' || lane === 'lp' ? s[lane].map((n) => n.frequency) : [s[lane].gain]); return s;
}
/** reverb and echo, shared by both decks. Needs mix-worklet.js in the context */
export function effects(c) {
  const verb = new AudioWorkletNode(c, 'warte-verb', { outputChannelCount: [2] }), cut = bq(c, 'highpass', 140, Q2), wet = gn(c, 1), out = gn(c, 1), echoIn = bq(c, 'highpass', 180, Q2), dl = c.createDelay(3), dr = c.createDelay(3), feed = gn(c, 0.55), tone = bq(c, 'lowpass', 5200, Q2), thin = bq(c, 'highpass', 160, Q2), merge = c.createChannelMerger(2), echoOut = gn(c, 0.8), one = new GainNode(c, { channelCount: 1, channelCountMode: 'explicit' });
  cut.connect(verb).connect(wet).connect(out); echoIn.connect(one).connect(dl).connect(dr).connect(feed).connect(tone).connect(thin).connect(dl); dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(echoOut).connect(out);
  return { verbIn: cut, echoIn, out, wet, hold: verb.parameters.get('hold'), set(o, beat) { verb.parameters.get('decay').value = o.decay; verb.parameters.get('damp').value = o.damp; feed.gain.value = Math.min(0.9, o.feed); echoOut.gain.value = o.wet; for (const d of [dl, dr]) d.delayTime.value = Math.min(2.9, beat * o.div); } };
}
const value = (lane, v) => (lane === 'hp' || lane === 'lp' ? Math.min(ctx.sampleRate / 2, hz(v)) : v);
/** writes the curves into the parameters: the transition stands at `from` at the time t and ends (1 - from) * dur later */
export function write(sa, sb, fx, L, p, t, from = 0, wet = 1) {
  const put = (params, f, lane) => { const c = points(f, p.dur, from); for (let i = 0; i < c.length; i++) c[i] = value(lane, c[i]); let still = true; for (const v of c) if (v !== c[0]) { still = false; break; } for (const q of params) still ? q.setValueAtTime(c[0], t) : q.setValueCurveAtTime(c, t, p.dur * (1 - from)); };
  for (const lane of LANES) { put(sa.params(lane), L.a[lane], lane); put(sb.params(lane), L.b[lane], lane); } put([fx.hold], L.g.hold); put([fx.wet.gain], (x) => wet * L.g.wet(x));
}

// ---- in the app
const sr = ctx.sampleRate, frame = (t = ctx.currentTime) => Math.round(t * sr), LONG = 1500;   // seconds; longer songs are not decoded
let fx = null, seen = new Map(), run = null, wants = 0; const strips = new Map();
export const now = () => run;
const node = (d) => strips.get(d.name);
/** the chain goes between head and tail while transitions are on; off means the plain wire */
function route(d) { const s = node(d); if (!s || s.on === set().on) return; s.on = set().on; d.head.disconnect(); s.vol.disconnect(d.tail); if (s.on) { d.head.connect(s.work); s.vol.connect(d.tail); } else { s.vol.connect(d.tail); d.head.connect(d.tail); } }
const rest = (s, t = ctx.currentTime, how = 0.004) => { for (const l of LANES) for (const p of s.params(l)) { p.cancelScheduledValues(t); if (l === 'hp' || l === 'lp') p.setValueAtTime(value(l, REST[l]), t); else p.setTargetAtTime(REST[l], t, how); } };
const say = (d, m, move) => node(d).work.port.postMessage(m, move || []);
/** asks the deck for the last second it played, and finds it in the song: {pos: place at frame f, score} */
const tap = (d, about, reach, off) => new Promise((ok) => { const s = node(d), id = Math.random(); s.wait = (m) => { if (m.tap !== id) return; s.wait = null; if (m.y.length < m.x.length) return ok(null); let e = 0; for (const v of m.x) e += v * v; if (e / m.x.length < 1e-7) return ok(null); const r = locate(m.x, m.y, sr); ok({ f: m.f, pos: m.y0 + r.at + m.x.length + off, score: r.score, base: m.base + off }); }; say(d, { tap: id, n: 48000, reach, about }); setTimeout(() => s.wait && ok(null), 3000); });

const bytes = async (song) => { const r = await fetch(mediaUrl(song.path)); if (!r.ok) throw new Error('the file could not be read'); return r.arrayBuffer(); };
/** what is known about a song's ends: silence, beats. Three songs are kept */
export async function look(song) {
  if (seen.has(song.id)) return seen.get(song.id); const p = (async () => {
    if (song.ms > LONG * 1000) return null; const raw = await bytes(song), told = ask('tempo.of', { path: song.path }).catch(() => null), b = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(raw), x = b.getChannelData(0).slice(); if (b.numberOfChannels > 1) { const r = b.getChannelData(1); for (let i = 0; i < x.length; i++) x[i] = 0.5 * (x[i] + r[i]); }
    const e = ends(x), v = await told, bpm = v?.bpm || song.bpm || 0, long = Math.max(60, Math.min(150, set().bars * 4 * 60 / (bpm || 120) + 30)); let a = e.end - long, h = e.start; if (a < 0) a = 0;
    return { id: song.id, dur: b.duration, ...e, bpm, first: v?.first, tail: beats(x, bpm, a, e.end), head: beats(x, bpm, h, Math.min(e.end, h + 60)) };
  })(); seen.set(song.id, p); while (seen.size > 3) seen.delete(seen.keys().next().value); p.catch(() => seen.delete(song.id)); return p;
}
/** a stretch of a song as sound, handed to its deck. Resolves to where it starts, in samples */
async function give(d, song, t0, t1) { const b = await ctx.decodeAudioData(await bytes(song)), o = Math.max(0, Math.floor(t0 * sr)), e = Math.min(b.length, Math.ceil(t1 * sr)), g = d.trim.gain.value, cut = (c) => { const x = b.getChannelData(Math.min(c, b.numberOfChannels - 1)).slice(o, e); if (g !== 1) for (let i = 0; i < x.length; i++) x[i] *= g; return x; }; const l = cut(0), r = cut(1); say(d, { pcm: { l, r } }, [l.buffer, r.buffer]); return o; }

const allowed = (a, b) => { const m = set(); if (!m.on) return false; if (m.where === 'genres') return [a, b].every((s) => m.fams.includes(s.fam)); if (m.where === 'stations') return !!S.q?.radio && (!m.stations.length || m.stations.includes(S.q.name)); return true; };
export const album = (a, b) => set().albums && !!a.al && a.al === b.al && a.aa === b.aa;
const mark = (a, b) => { const { edits, decay, damp, div, feed, wet, ...m } = set(); return a.id + b.id + JSON.stringify(m); };

/** works out the coming transition of two songs; `from`: not before this place */
export async function think(a, b, from = 0, seed = (Math.random() * 1e9) | 0) {
  const [x, y] = await Promise.all([look(a), look(b)]); if (!x || !y) return null; return { a: x, b: y, plan: plan(x, y, set(), { from, seed, album: album(a, b) }) };
}
async function prepare(d, o, from) {
  const key = mark(d.song, o.song), mine = (run = { key, state: 'thinking', da: d, db: o, a: d.song, b: o.song });
  try { const r = await think(d.song, o.song, from, mine.seed); if (run !== mine) return; if (!r || !r.plan) { mine.state = 'none'; mine.why = r ? 'too little of the song is left' : 'a song of more than 25 minutes: it simply follows'; return; } Object.assign(mine, { la: r.a, lb: r.b, plan: r.plan, state: 'known' }); }
  catch (e) { if (run === mine) { mine.state = 'none'; mine.why = 'one of the songs could not be decoded: ' + (e.message || 'unknown sound format'); } }
}
/** where the new song is, `s` seconds after it began to run: it keeps the old tempo until g, then takes its own within h seconds */
const travelled = (r, s) => { const { rate, g, h } = r; if (s <= g) return s * rate; const u = Math.min(s - g, h); return g * rate + u * rate + (h ? ((1 - rate) * u * u) / (2 * h) : 0) + Math.max(0, s - g - h); };
async function load(r) {
  r.state = 'loading'; const p = r.plan, beat = p.beat; r.rate = p.ratio; r.inAt = enters(p) * p.dur; r.h = p.matched && p.ratio !== 1 ? Math.max(1, set().glide * 4 * beat) : 0; r.g = p.dur - r.inAt;
  const len = p.gapless ? 20 : p.dur;
  try { r.offB = await give(r.db, r.b, p.into - 1, p.into + (len + r.h) * 1.1 + 45); if (run !== r) return; r.offA = await give(r.da, r.a, p.at - 32, p.at + p.dur + 4); if (run === r) r.state = 'loaded'; } catch (e) { if (run === r) { r.state = 'none'; r.why = 'one of the songs could not be decoded: ' + e.message; } }
}
/** finds where the old song really is */
async function find(r) { r.finding = true; const guess = r.da.el.currentTime * sr - r.offA, v = guess > 48000 && (await tap(r.da, guess, 21600, r.offA)); if (run !== r) return; r.finding = false; if (v && v.score > 0.6) { r.map = v; r.score = v.score; } else r.miss = (r.miss || 0) + 1; }

function start(r) {
  const p = r.plan, o = set(), sa = node(r.da), sb = node(r.db), F = r.map.f + Math.round(p.at * sr - r.map.pos); r.F = F; r.t0 = F / sr; r.over = r.t0 + p.dur; r.hand = r.t0 + (KINDS[p.kind].hand ?? 0.5) * p.dur; r.lanes = lanes(p, o.edits); r.shift = 0;
  const F0 = Math.max(frame() + 4800, F - sr); for (const s of [sa, sb]) rest(s); fx.set(o, p.beat); ramp(fx.out.gain, 1, 0.005);
  say(r.da, { play: { pos: r.map.pos + (F0 - r.map.f) - r.offA, f: F0 }, fx: r.lanes.fx.map((e) => ({ f: F + Math.round(e.x * p.dur * sr), k: e.k, to: e.to, len: Math.round(e.beats ? e.beats * p.beat * sr : Math.min(e.len * p.dur, e.k === 'grain' ? 99 : 6) * sr) })) });
  const B0 = F + Math.round(r.inAt * sr); r.tb = B0 / sr; say(r.db, { play: { pos: p.into * sr - r.offB, f: B0, rate: p.ratio, keep: o.pitch && p.ratio !== 1, now: 1 }, ...(r.h ? { glide: { at: F + Math.round(p.dur * sr), len: Math.round(r.h * sr) } } : {}) });
  write(sa, sb, fx, r.lanes, p, r.t0, 0, o.wet); sb.vol.gain.cancelScheduledValues(0); sb.vol.gain.setValueAtTime(0, ctx.currentTime); const c = points(r.lanes.b.vol, p.dur); sb.vol.gain.setValueCurveAtTime(c, r.t0, p.dur); ramp(r.db.fader.gain, 1, 0.003);
  r.da.now = () => (r.map.pos + (time(r) - r.map.f / sr) * sr) / sr; r.db.now = () => p.into + travelled(r, Math.max(0, time(r) - r.tb)); r.state = 'running';
}
/** the transition's own clock: it stands still during a pause */
const time = (r) => (r.held ?? ctx.currentTime) - r.shift;
export const progress = () => (run?.state === 'running' || run?.state === 'after' ? clamp((time(run) - run.t0) / run.plan.dur) : 0);

/** the element takes over again from the decoded sound, once it stands on the same sample */
async function join(r) {
  const d = r.db, my = {}; r.join = my; const bad = () => run !== r || r.join !== my || r.held !== undefined, wait = (n) => new Promise((ok) => setTimeout(ok, n)); let v = null;
  // a seek takes its own time (0.35 s in some mp3s), so the lead is learned from where the player really was after the last one
  let lead = 0.1; const aim = () => { d.el.currentTime = d.now() + lead; }; aim(); await d.el.play().catch(() => {});
  for (let i = 0; i < 8 && !bad(); i++) {
    await wait(1600); if (bad()) return; v = await tap(d, undefined, 40000, r.offB); if (bad()) return; r.joins = i + 1; if (!v || v.score < 0.5) { v = null; aim(); continue; }
    const ahead = v.pos - v.base; r.off = ahead; (r.offs ||= []).push(Math.round(ahead)); if (Math.abs(ahead) < 720 || i === 7) break; lead = clamp(lead - ahead / sr, -1, 2); aim();
  }
  if (bad()) return; const s = node(d); s.joined = () => { s.joined = null; if (run === r) { d.now = null; run = null; } }; const near = v ? v.pos - v.base : 0; say(d, { near: Math.abs(near) < 720 ? near : 0 }); r.state = 'joining';   // farther apart than 15 ms: one short crossfade, catching up would take minutes
}
const settle = (d) => { d.now = null; const s = node(d); if (!s) return; rest(s); s.joined = null; say(d, { live: 1 }); };

/** asked eight times a second while a next song waits, and until the transition is over */
function arm(d, o) {
  if (!fx) return false;
  if (run?.state === 'running' || run?.state === 'after' || run?.state === 'joining') {
    const r = run, t = time(r); if (r.held !== undefined) return true; if (!r.handed && t >= r.hand) { r.handed = true; handOver(); }
    if (r.state === 'running' && t > r.over + 0.05) { r.state = 'after'; ramp(r.da.fader.gain, 0, 0.01); r.da.el.pause(); r.da.now = null; const s = node(r.da); say(r.da, { live: 1 }); rest(s, ctx.currentTime + 0.05); }
    if (r.state === 'after' && !r.join && t > r.over + r.h + 0.4) join(r); return true;
  }
  if (!o || !o.song || !allowed(d.song, o.song)) { run = null; return false; }
  const t = d.t; if (!run || run.key !== mark(d.song, o.song) || run.a !== d.song) { prepare(d, o, 0); return false; } const r = run; if (!r.plan || r.state === 'none') return false; const left = r.plan.at - t;
  if (left < 2 && !(r.map && r.state === 'loaded')) { if (!r.moved || t > r.moved) { r.moved = t + 4; const p = plan(r.la, r.lb, set(), { from: t + 5, seed: r.plan.seed, album: r.plan.gapless }); if (!p || p.at < t + 3) { r.state = 'none'; r.why = 'too late for a transition'; } else { r.plan = p; if (r.state !== 'loading') r.state = 'known'; r.map = null; } } return false; }
  if (r.state === 'known' && left < 28) load(r); if (r.state === 'loaded' && left < 7 && !r.map && !r.finding && d.el.currentTime > 1.5) find(r);
  if (r.state === 'loaded' && r.map) { const ahead = (r.map.f + r.plan.at * sr - r.map.pos) / sr - ctx.currentTime; if (ahead < 0.4) { r.map = null; r.plan = { ...r.plan, at: t - 1 }; return false; } if (ahead < 3) { start(r); return true; } } return false;
}
/** the listener went to another place in the old song: what was measured no longer holds */
for (const d of decks) d.el.addEventListener('seeking', () => { if (run?.da === d && (run.state === 'loaded' || run.state === 'none' || run.state === 'known')) { run.map = null; if (run.la) { const p = plan(run.la, run.lb, set(), { from: d.el.currentTime + 6, seed: run.plan?.seed ?? 1, album: run.plan?.gapless }); if (p) { const same = run.plan && p.at === run.plan.at && run.state === 'loaded'; run.plan = p; if (!same) run.state = 'known'; } } } });
for (const d of decks) d.el.addEventListener('pause', () => { if (run?.da === d && run.state === 'loaded') run.map = null; });

function hold(on) {
  const r = run; if (!r || !['running', 'after', 'joining'].includes(r.state)) return; const f = Math.ceil((frame() + 256) / 128) * 128, all = [node(r.da), node(r.db)];
  if (on) { if (r.held !== undefined) return; r.held = f / sr; for (const s of all) for (const l of LANES) for (const p of s.params(l)) p.cancelAndHoldAtTime(r.held); for (const p of [fx.hold, fx.wet.gain]) p.cancelAndHoldAtTime(r.held); for (const d of [r.da, r.db]) say(d, { hold: f }); r.join = null; if (r.state === 'joining') r.state = 'after'; return; }
  if (r.held === undefined) return; const x = (r.held - r.shift - r.t0) / r.plan.dur; for (const d of [r.da, r.db]) say(d, { go: f }); r.shift += f / sr - r.held; r.held = undefined;
  const t = f / sr; for (const s of all) for (const l of LANES) for (const p of s.params(l)) p.cancelScheduledValues(t - 1); for (const p of [fx.hold, fx.wet.gain]) p.cancelScheduledValues(t - 1);
  if (x < 0) { node(r.db).vol.gain.setValueAtTime(0, ctx.currentTime); write(...all, fx, r.lanes, r.plan, t - x * r.plan.dur, 0, set().wet); } else if (x < 1) write(...all, fx, r.lanes, r.plan, t, x, set().wet); else rest(all[1]);
}
/** from the page: goes to shortly before the transition of the song that plays */
export async function tryNow() {
  if (!run?.plan) return 'there is no next song yet, or both are still being read'; if (mixer.busy) return 'one is running already'; const r = run, p = plan(r.la, r.lb, set(), { from: 0, seed: (Math.random() * 1e9) | 0, album: r.plan.gapless }); if (!p) return 'this song is too short'; r.plan = p; r.map = null; r.state = 'known'; await load(r);
  if (run !== r || r.state !== 'loaded') return r.why || 'the songs changed'; player.seek({ t: Math.max(0, p.at - 8) }); return '';
}
/** another draw for "random", "mixed" and "smart" */
export const again = () => { if (run?.la && !mixer.busy) { run.plan = plan(run.la, run.lb, set(), { from: cur().t + 6, seed: (Math.random() * 1e9) | 0, album: album(run.a, run.b) }) || run.plan; run.state = 'known'; run.map = null; } };
export const changed = () => { save(); if (!mixer.busy) { for (const d of decks) route(d); } if (run && !mixer.busy) { const s = node(decks[0]); if (s && s.cuts !== edge()) cuts(); } };
const edge = () => [set().lowcut, set().highcut, set().res].join('/');
const cuts = () => { for (const s of strips.values()) { s.cuts = edge(); for (const l of [s.hp, s.lp]) l.forEach((n, i) => ramp(n.Q, Q4(set().res)[i], 0.05)); s.split.forEach((l, i) => l.forEach((n) => ramp(n.frequency, i ? set().highcut : set().lowcut, 0.05))); } };

export async function boot() {
  if (!(await worklets)) return;   // without the worklets songs simply follow each other
  const o = set(); fx = effects(ctx); fx.out.connect(master.bus);
  for (const d of decks) { const s = strip(ctx, o.lowcut, o.highcut, o.res); s.cuts = edge(); s.work = new AudioWorkletNode(ctx, 'warte-deck', { outputChannelCount: [2] }); s.work.port.onmessage = (e) => { if (e.data.joined) s.joined?.(); else s.wait?.(e.data); }; s.work.connect(s.in); s.verb.connect(fx.verbIn); s.echo.connect(fx.echoIn); s.vol.connect(d.tail); strips.set(d.name, s); route(d); }
  mixer.arm = arm; mixer.hold = hold; mixer.reset = (d) => { route(d); if (run && (run.da === d || run.db === d) && ['running', 'after', 'joining'].includes(run.state)) { const r = run; run = null; ramp(fx.out.gain, 0, 0.02); for (const p of [fx.hold, fx.wet.gain]) p.cancelScheduledValues(0); fx.hold.value = 0; fx.wet.gain.value = set().wet; settle(r.da); settle(r.db); } else if (run?.da === d || !run) settle(d); };
}
