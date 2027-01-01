// Everything that is heard goes through here: two decks for songs, one bus for radio, films and clips, the master with
// its limiter and volume, and the listener that feeds the meters and pictures.
//   deck: media element > trim > head .. tail (mix.js puts its isolators, filters and sends between them) > fader > bus
//   bus > (eq.js, between master.head and master.tail) > limiter > listener > volume > out
import { ask } from './app.js';
import { inMusic } from './core.js';
export const ctx = new AudioContext({ latencyHint: 'playback' });
const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const mute = new URLSearchParams(location.search).has('mute') || window.WARTE_MUTE;
export const mediaUrl = (path) => '/media?path=' + encodeURIComponent(path);
export const artUrl = (s) => '/art?id=' + s.id + '&path=' + encodeURIComponent(s.path);
/** a cover for what has none: a record in two colours that belong to the album's name, always the same ones */
export const noArt = (s) => {
  let h = 7; for (const c of (s?.al || s?.a || s?.t || '') + '') h = (h * 31 + c.codePointAt(0)) >>> 0;
  const a = h % 360, b = (a + 40 + (h >> 9) % 140) % 360, rings = Array.from({ length: 9 }, (_, i) => `<circle cx="256" cy="256" r="${212 - i * 17}" fill="none" stroke="hsl(${b} 45% 70%)" stroke-opacity="${(0.1 + ((h >> i) & 3) * 0.12).toFixed(2)}" stroke-width="${2 + ((h >> (i + 5)) & 3) * 2}"/>`).join('');
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><radialGradient id="g" cx=".32" cy=".26" r="1"><stop offset="0" stop-color="hsl(${b} 42% 48%)"/><stop offset="1" stop-color="hsl(${a} 38% 17%)"/></radialGradient></defs><rect width="512" height="512" fill="url(#g)"/><circle cx="256" cy="256" r="222" fill="hsl(${a} 30% 9%)" fill-opacity=".72"/>${rings}<circle cx="256" cy="256" r="58" fill="hsl(${b} 55% 58%)"/><circle cx="256" cy="256" r="9" fill="hsl(${a} 30% 9%)"/></svg>`);
};
/** the Music app keeps many covers outside the files. It is asked once for each; then /art has it too */
const owned = new Map();
export const musicArt = (s) => { if (!owned.has(s.id)) owned.set(s.id, inMusic(s.id) ? ask('artwork', { id: s.id }).then((r) => !!r.ok, () => false) : Promise.resolve(false)); return owned.get(s.id); };
/** an <img> with the cover of a song, or its stand-in; `none` is told when it came to that */
export const artImg = (s, none) => {
  const i = new Image(), bare = () => { i.onerror = null; i.src = noArt(s); none?.(i); }; i.alt = '';
  i.onerror = () => { i.onerror = bare; musicArt(s).then((ok) => (ok ? (i.src = artUrl(s) + '&music') : bare())); }; i.src = artUrl(s); return i;
};

export const master = { bus: gain(), head: gain(), tail: gain(), vol: gain(), out: gain(mute ? 0 : 1) };
/** what comes out of the limiter; the limiter itself is a worklet (mix-worklet.js), because the browser's own adds gain and pumps */
export const limiter = gain();
export const worklets = ctx.audioWorklet.addModule('/js/mix-worklet.js').then(() => { master.tail.connect(new AudioWorkletNode(ctx, 'warte-limit', { outputChannelCount: [2] })).connect(limiter); return true; })
  .catch((e) => { console.error(e); master.tail.connect(new DynamicsCompressorNode(ctx, { threshold: -1, knee: 0, ratio: 20, attack: 0.002, release: 0.12 })).connect(limiter); return false; });
master.bus.connect(master.head).connect(master.tail); limiter.connect(master.vol).connect(master.out).connect(ctx.destination);

// ---- decks
class Deck {
  constructor(name) {
    this.name = name; this.id = ''; this.song = null; this.el = new Audio(); this.el.preload = 'auto'; this.el.preservesPitch = true;
    this.trim = gain(); this.head = gain(); this.tail = gain(); this.fader = gain(0);
    ctx.createMediaElementSource(this.el).connect(this.trim).connect(this.head).connect(this.tail).connect(this.fader).connect(master.bus);
    this.el.addEventListener('ended', () => ended(this)); this.el.addEventListener('error', () => this.id && this.el.error && broken(this));
  }
  load(song) { if (this.id === song.id && !this.el.error) return; this.id = song.id; this.song = song; this.el.src = mediaUrl(song.path); this.el.playbackRate = tempo.v; }
  /** `now` is set while mix.js plays the song itself */
  get t() { return this.now ? this.now() : this.el.currentTime; }
  /** resolves when the place can be heard */
  async at(t) { const e = this.el; if (e.readyState < 1) await new Promise((ok, no) => { e.addEventListener('loadedmetadata', ok, { once: true }); e.addEventListener('error', no, { once: true }); }); if (Math.abs(e.currentTime - t) > 0.02) e.currentTime = t; }
  empty() { this.id = ''; this.song = null; this.el.pause(); this.el.removeAttribute('src'); this.el.load(); }
}
export const decks = [new Deck('a'), new Deck('b')];
let on = 0, nextSong = null, wants = false, turn = 0;
/** the deck that is heard, and the other one */
export const cur = () => decks[on], other = () => decks[1 - on];
const tell = (e) => window.warte?.(e);

/** how fast songs play, 0.5 to 1.5; `keep` holds the pitch, without it the pitch goes along as on a turntable. Always 1 when the app starts.
 *  shortcut: no transitions while it is not 1, until mix.js can lay beats over each other at another speed */
export const tempo = { v: 1, keep: true, set(v, keep = tempo.keep) {
  if (mixer.busy) player.seek({ t: place() }); tempo.v = Math.max(0.5, Math.min(1.5, +v || 1)); tempo.keep = keep;
  for (const d of decks) { d.el.preservesPitch = keep; d.el.defaultPlaybackRate = d.el.playbackRate = tempo.v; }
} };

/** mix.js sets these. `arm(cur, other)` is asked about 4 times a second while a next song is known; it starts a transition when it
 *  is time, calls `handOver()` at the moment the new song becomes the one that is shown, and returns true from then on until it is over.
 *  `reset(deck)` puts a deck's tone, tempo and sends back to neutral, and ends a running transition. `hold(true)` stops a running
 *  transition where it is, `hold(false)` goes on. */
export const mixer = { arm: null, reset: null, hold: null, busy: false };
export const ramp = (p, v, s = 0.02) => { const t = ctx.currentTime; p.cancelAndHoldAtTime ? p.cancelAndHoldAtTime(t) : p.cancelScheduledValues(t); p.setTargetAtTime(v, t, s / 3); };
/** calls f about every 125 ms, also when the window is covered: a page's own timers then run once a second, those of a worker do not */
const jobs = []; export const every = (f) => void jobs.push(f);
new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),125)']))).onmessage = () => jobs.forEach((f) => f());
export function handOver() { const was = cur(); on = 1 - on; const s = cur().song; nextSong = null; tell({ ev: 'song', id: s.id }); return was; }

function broken(d) { if (d === cur()) { wants = false; tell({ ev: 'fail', id: d.id }); } else nextSong = null; }
async function ended(d) {
  if (d !== cur() || mixer.busy) return; const n = nextSong;
  if (!n) { wants = false; return tell({ ev: 'end' }); }
  mixer.reset?.(other()); if (n.id === d.id) { nextSong = null; d.el.currentTime = 0; d.el.play(); return tell({ ev: 'again' }); }
  other().load(n); other().fader.gain.cancelScheduledValues(0); other().fader.gain.value = 1; handOver(); await cur().el.play().catch(() => broken(cur())); d.fader.gain.value = 0;
}

// ---- who may be heard: starting one source stops the one before
let owner = 'songs', stopOwner = () => {};
/** `claim('radio', () => stop it)` before anything but a song is played */
export function claim(name, stop) { if (owner !== name) { const f = stopOwner; owner = name; stopOwner = stop; f(); } else stopOwner = stop; ctx.resume(); }
export const heard = () => owner;
/** puts any <audio>, <video> or node on the bus; returns its gain */
export function attach(x) { const g = x._gain || gain(); if (!x._gain) { x._gain = g; (x instanceof AudioNode ? x : ctx.createMediaElementSource(x)).connect(g).connect(master.bus); } return g; }

// ---- what app.js asks for, by the names the bridge had
export const player = {
  async play({ song, t = 0, paused }) {
    const mine = ++turn; claim('songs', () => { if (wants) { wants = false; cur().el.pause(); tell({ ev: 'state', playing: false }); } });
    for (const x of decks) ramp(x.fader.gain, 0, 0.012); await new Promise((r) => setTimeout(r, wants ? 16 : 0));   // silent first, then everything back to neutral
    mixer.reset?.(decks[0]); mixer.reset?.(decks[1]); mixer.busy = false; const d = cur(); for (const x of decks) x.el.pause();
    try { d.load(song); await d.at(t); if (mine !== turn) return 1; ramp(d.fader.gain, 1, 0.01); wants = !paused; if (!paused) await d.el.play(); return 1; } catch (e) { return mine !== turn || e.name === 'AbortError' ? 1 : 0; }
  },
  next({ song }) { nextSong = song || null; if (song && !mixer.busy && song.id !== cur().id) { mixer.reset?.(other()); other().fader.gain.value = 0; other().load(song); other().at(0).catch(() => {}); } return 1; },
  pause() { wants = false; ramp(cur().fader.gain, 0, 0.03); if (mixer.busy) ramp(other().fader.gain, 0, 0.03); setTimeout(() => { if (wants) return; if (mixer.busy) mixer.hold?.(true); for (const d of decks) d.el.pause(); }, 40); return 1; },
  async resume() { claim('songs', () => player.pause()); wants = true; if (mixer.busy) { mixer.hold?.(false); ramp(other().fader.gain, 1, 0.03); } else await cur().el.play(); ramp(cur().fader.gain, 1, 0.03); return 1; },
  stop() { return player.pause(); },
  seek({ t }) { const d = cur(); if (mixer.busy) { ramp(other().fader.gain, 0, 0.01); mixer.reset?.(d); mixer.reset?.(other()); mixer.busy = false; other().el.pause(); ramp(d.fader.gain, 1, 0.02); } d.el.currentTime = t; if (wants) d.el.play().catch(() => {}); return 1; },
  volume({ v }) { ramp(master.vol.gain, v * v, 0.03); return 1; },
};
export const place = () => cur().t || 0;
/** what the ear hears now: headphones without a wire are up to a quarter of a second behind the player */
export const ear = () => Math.max(0, place() - (ctx.outputLatency || 0));
let beat = 0;
every(() => {
  const d = cur(), o = other(), n = nextSong; if (!wants) return; if (beat++ & 1) tell({ ev: 'time', t: d.t });
  if (mixer.busy || (n && mixer.arm && tempo.v === 1 && n.id !== d.id && o.id === n.id)) { mixer.busy = !!mixer.arm?.(d, o, n); if (mixer.busy) return; }
  else if (!n) mixer.arm?.(d, null);   // nothing comes next: a plan left from before is dropped
  if (nextSong && nextSong.id !== cur().id && other().id !== nextSong.id) player.next({ song: nextSong });   // it was chosen while the deck was still in use
});

// ---- the listener: levels, 96 bands from 30 Hz to 16 kHz, both waveforms
const N = 2048, an = (node) => { const a = new AnalyserNode(ctx, { fftSize: N, smoothingTimeConstant: 0, minDecibels: -100, maxDecibels: 0 }); node?.connect(a); return a; };
const split = ctx.createChannelSplitter(2), L = an(), R = an(), M = an(); let from = null;
split.connect(L, 0); split.connect(R, 1);
function hear(node) { if (from) { from.disconnect(split); from.disconnect(M); } from = node; node.connect(split); node.connect(M); }
const own = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' }); limiter.connect(own); hear(own);
const bl = new Float32Array(N), br = new Float32Array(N), bm = new Float32Array(N / 2), F = { l: -60, r: -60, pl: -60, pr: -60, bands: new Uint8Array(96), wl: new Int8Array(256), wr: new Int8Array(256) };
let at = -1;
/** what is heard now; one reading per moment, shared by meters, pictures and themes */
export function listen() {
  if (at === ctx.currentTime) return F; at = ctx.currentTime;
  L.getFloatTimeDomainData(bl); R.getFloatTimeDomainData(br); M.getFloatFrequencyData(bm);
  for (const [x, l, p, w] of [[bl, 'l', 'pl', F.wl], [br, 'r', 'pr', F.wr]]) {
    let s = 0, m = 0; for (let i = 0; i < N; i++) { const v = Math.abs(x[i]); s += v * v; if (v > m) m = v; }
    F[l] = Math.max(-60, 10 * Math.log10(s / N + 1e-12)); F[p] = Math.max(-60, 20 * Math.log10(m + 1e-9)); for (let i = 0; i < 256; i++) w[i] = Math.max(-127, Math.min(127, x[N - 1024 + i * 4] * 127));
  }
  const hz = ctx.sampleRate / N, oct = Math.log2(16000 / 30);
  for (let b = 0; b < 96; b++) {
    const lo = (30 * (16000 / 30) ** (b / 96)) / hz, hi = (30 * (16000 / 30) ** ((b + 1) / 96)) / hz; let v = -200;
    if (hi - lo < 1.5) { const c = Math.min(N / 2 - 2, (lo + hi) / 2), k = c | 0; v = bm[k] * (1 - c + k) + bm[k + 1] * (c - k); } else for (let k = lo | 0; k <= hi && k < N / 2; k++) if (bm[k] > v) v = bm[k];
    F.bands[b] = Math.max(0, Math.min(255, ((v + 11.8 + (3 * b * oct) / 96 + 66) / 60) * 255));   // 3 dB per octave upwards, 11.8 dB for the window
  }
  return F;
}
export const sounding = () => wants || owner !== 'songs' || live.on;

// ---- sound from outside (a mixer, an instrument) for the pictures; it is not played back
export const live = { on: false, name: '',
  async list() { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput'); },
  async open(id) {
    live.close(); const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 } });
    await ctx.resume(); live.stream = s; live.node = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit', gain: live.gain ?? 1 }); ctx.createMediaStreamSource(s).connect(live.node); live.name = s.getAudioTracks()[0]?.label || 'input'; hear(live.node); live.on = true;
  },
  close() { if (!live.on) return; live.stream.getTracks().forEach((t) => t.stop()); hear(own); live.on = false; live.name = ''; } };
