// The equaliser of the master: turns the settings into sound between master.head and master.tail. Two places take turns: a change is
// built in the free one and faded over, so nothing clicks. The sums are in eqcore.js.
import { ctx, master } from './sound.js';
import { D, save, on } from './app.js';
import { FLAT, chain, impulse, levels, matched, sections } from './eqcore.js';

export const eq = () => { const s = (D().set.eq ||= { on: true, now: FLAT(), profiles: [], profile: '', outs: {}, scale: 12, mode: 'basic' }); s.now ||= FLAT(); return s; };
const sr = ctx.sampleRate, FADE = 0.04; let slot = null, timer = 0, last = 0, bypass = false;
export const info = { peak: 0, loud: 0, pre: 0 };
const plain = (e) => { const s = e.speakers; return [0, 1].every((c) => { const x = chain(e, c); return !x.bands.length && !x.gain; }) && (!s.on || s.ch.every((c) => !c.trim && !c.delay && !c.invert && !c.mute)); };

/** builds the nodes of a setting in any context: {in, out}. quick: a shorter response while something is dragged */
export function make(c, e, { quick, pre = 0 } = {}) {
  const i = new GainNode(c, { channelCount: 2, channelCountMode: 'explicit' }), o = c.createGain(), rate = c.sampleRate; if (plain(e)) { i.connect(o); o.gain.value = 10 ** (pre / 20); return { in: i, out: o }; }
  const s = e.speakers, extra = [0, 1].map((k) => (s.on ? { gain: s.ch[k].trim, delay: (s.ch[k].delay * rate) / 1000, invert: s.ch[k].invert, mute: s.ch[k].mute } : {})), lag = extra.some((x) => x.delay % 1) ? 64 : 0, light = e.phase === 'light', n = light ? 16384 : quick ? 32768 : 65536;
  const buf = c.createBuffer(2, n >> 1, rate), cs = [0, 1].map((k) => { const x = chain(e, k); x.gain += pre; buf.copyToChannel(impulse(x, rate, { n, linear: e.phase === 'linear', extra: extra[k], lag, light }), k); return x; }), conv = new ConvolverNode(c, { disableNormalization: true, buffer: buf });
  if (light) { const a = c.createChannelSplitter(2), b = c.createChannelMerger(2); i.connect(a); cs.forEach((x, k) => { let at = a, first = true; for (const z of x.bands) for (const y of sections(z)) { const [b0, b1, b2, a1, a2] = matched(y, z.freq, rate), f = c.createIIRFilter([b0, b1, b2], [1, a1, a2]); first ? a.connect(f, k) : at.connect(f); at = f; first = false; } first ? a.connect(b, k, k) : at.connect(b, 0, k); }); b.connect(conv); } else i.connect(conv);
  conv.connect(o); return { in: i, out: o };
}
function build(quick) {
  timer = 0; last = performance.now(); const s = eq(), e = s.now, L = levels(e); info.peak = L.peak; info.pre = e.auto ? -Math.max(0, L.peak) : 0; info.loud = L.loud + info.pre; const off = !s.on || bypass;
  // compare: the untouched song at the loudness that the equaliser gives it, so the ear judges the tone and not the level
  const n = make(ctx, off ? FLAT() : e, { quick, pre: off ? (bypass && s.on ? Math.max(-24, Math.min(12, info.loud)) : 0) : info.pre }), t = ctx.currentTime + 0.01, was = slot, g = n.out.gain, v = g.value; g.value = 0; g.setValueAtTime(0, t); g.linearRampToValueAtTime(v, t + FADE); master.head.connect(n.in); n.out.connect(master.tail); slot = { ...n, v };
  if (was) { const p = was.out.gain; p.cancelScheduledValues(0); p.setValueAtTime(was.v, t); p.linearRampToValueAtTime(0, t + FADE); setTimeout(() => { master.head.disconnect(was.in); was.out.disconnect(); }, 400); } else master.head.disconnect(master.tail);
}
/** after a setting has changed; drag: more changes will come at once */
export function apply(drag) { clearTimeout(timer); timer = setTimeout(() => { build(drag); if (drag) timer = setTimeout(build, 300); }, Math.max(0, (drag ? 110 : 60) - (performance.now() - last))); save(); }
export const compare = (v) => { if (v !== undefined && v !== bypass) { bypass = v; build(); } return bypass; };
const copy = (x) => JSON.parse(JSON.stringify(x));
export const profiles = {
  now: () => eq().profiles.find((p) => p.id === eq().profile), changed() { const p = this.now(); return !!p && JSON.stringify(p.eq) !== JSON.stringify(eq().now); },
  add(name) { const s = eq(), p = { id: 'e' + Date.now().toString(36) + s.profiles.length, name, eq: copy(s.now) }; s.profiles.push(p); s.profile = p.id; save(); return p; },
  write() { const p = this.now(); if (p) { p.eq = copy(eq().now); save(); } }, use(id) { const s = eq(), p = s.profiles.find((x) => x.id === id); if (!p) return; s.profile = id; s.now = { ...FLAT(), ...copy(p.eq) }; if (s.out) s.outs[s.out] = id; apply(); },
  drop(id) { const s = eq(); s.profiles = s.profiles.filter((p) => p.id !== id); if (s.profile === id) s.profile = ''; for (const k in s.outs) if (s.outs[k] === id) delete s.outs[k]; save(); },
};
/** another output: its own profile comes back. The page is not told by the browser; the shell can send {ev: 'output', name} */
export function output(name) { const s = eq(); s.out = name; if (s.outs[name] && s.outs[name] !== s.profile) profiles.use(s.outs[name]); else save(); }
export function boot() { build(); on?.('output', (e) => output(e.name)); }
