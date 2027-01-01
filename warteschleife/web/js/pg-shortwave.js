// Shortwave: public KiwiSDR receivers, one at a time. The receiver demodulates; here are the dial, the pictures, the
// squelch, the noise reduction, the bookmarks and the tape.
import * as K from './kiwi.js';
import { ask, D, save } from './app.js';
import { el, clear, toast, row } from './fx.js';
import { style, Table } from './ui.js';
import { ctx, claim, attach } from './sound.js';
import { fall as waterfall } from './waterfall.js';

// ---- the two small processors: a jitter buffer that plays, and a tape that copies what passes --------------------
const WORKLET = `
registerProcessor('sw-play', class extends AudioWorkletProcessor {
  constructor() { super(); this.q = []; this.n = 0; this.at = 0; this.on = false; this.step = 12000 / sampleRate;
    this.port.onmessage = ({ data }) => { if (data.clear) { this.q = []; this.n = this.at = 0; this.on = false; return; }
      this.step = data.rate / sampleRate; this.q.push(data); this.n += data.l.length; while (this.n > data.rate * 4 && this.q.length > 1) { this.n -= this.q.shift().l.length; this.at = 0; } }; }
  process(_, [[L, R]]) {
    if (!this.on && this.n * 1 > 6000) this.on = true;   // about half a second ahead: the line is not even
    for (let i = 0; this.on && i < L.length; i++) {
      let h = this.q[0]; while (h && this.at >= h.l.length) { this.at -= h.l.length; this.n -= h.l.length; this.q.shift(); h = this.q[0]; }
      if (!h) { this.on = false; break; }
      const k = this.at | 0, f = this.at - k, j = Math.min(k + 1, h.l.length - 1);
      L[i] = h.l[k] * (1 - f) + h.l[j] * f; if (R) R[i] = h.r ? h.r[k] * (1 - f) + h.r[j] * f : L[i]; this.at += this.step;
    }
    return true;
  }
});
registerProcessor('tape', class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) this.port.postMessage([input[0].slice(), (input[1] || input[0]).slice()]); return true; }
});`;
let loaded = null;
const worklet = () => (loaded ||= ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))));

/** records what comes out of `node`; returns stop() → {wav, seconds}. Shared with the world page */
export async function tape(node, minutes = 20) {
  await worklet();
  const t = new AudioWorkletNode(ctx, 'tape', { numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit' }), pieces = []; let n = 0;
  t.port.onmessage = ({ data: [l, r] }) => { if (n > ctx.sampleRate * 60 * minutes) return; const p = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { p[i * 2] = l[i]; p[i * 2 + 1] = r[i]; } pieces.push(p); n += l.length; };
  node.connect(t); t.connect(ctx.destination);   // it writes nothing to its output; the connection only keeps it running
  return () => { node.disconnect(t); t.disconnect(); t.port.onmessage = null; return { wav: K.wav(pieces, ctx.sampleRate, 2), seconds: n / ctx.sampleRate }; };
}
/** hands a recording to the helper, which writes it to Downloads/warteschleife */
export async function keep(name, wav) {
  try { const r = await (await fetch('/record?name=' + encodeURIComponent(name), { method: 'POST', body: wav })).json(); if (r.error) throw new Error(r.error); toast('saved ' + r.path); return r.path; }
  catch (e) { toast('the recording could not be saved: ' + e.message); }
}

// ---- state -------------------------------------------------------------------------------------------------------
const me = () => (D().set.shortwave ||= { khz: 10000, mode: 'am', width: 9000, agc: 'slow', gain: 50, zoom: 8, squelch: null, nr: false, notch: false, marks: [], favs: [], rx: null });
let P = null, list = [], line = null, rx = null, note = 'choose a receiver', player = null, out = null, info = null;
let dbm = -127, peak = -127, trace = null, labels = [], open = 0, nrState = {}, notchState = {}, nbState = {}, past = [], pastAt = 0, dial = 0, only = '', scanning = 0, taping = null, level = 0, frames = 0, waves = 0, heard = 0, lost = 0, seq = 0, showList = false, kp = null;
export const meter = () => ({ frames, waves, heard, lost, dbm, level, note, rx: rx?.url });   // for the app test

const am = (mode) => mode === 'am' || mode === 'amn' || mode === 'sam';
const stop = (why = 'stopped') => { clearTimeout(dial); dial = 0; line?.close(); line = null; player?.port.postMessage({ clear: true }); note = why; scanning = 0; paint(); };

let redials = 0, since = 0, last = 0, moved = '', movedAt = 0, byHand = false;
export const GIVEUP = 8000, STALL = 6000, NOPICTURE = 10000;
const direct = (r) => !/proxy/.test(r.url);   // half of the receivers sit behind one gateway that is often shut
const missed = new Set();
/** the nearest receiver likely to work: hears this frequency, has a place free, did not fail this time */
export const nearest = (all, from, khz, not) => all.filter((r) => direct(r) && r.free > 0 && !(r.top && r.top < khz) && !not.has(r.url)).map((r) => [from && from.lat != null && r.lat != null ? K.km(from.lat, from.lon, r.lat, r.lon) : 2e4 - r.snr, r]).sort((a, b) => a[0] - b[0])[0]?.[1];
const another = () => nearest(list, rx?.lat != null ? rx : D().set.place, me().khz, new Set([...missed, rx?.url]));
/** leaves a receiver that does not deliver and says so over the picture */
function onward(why) {
  if (rx) missed.add(rx.url); const next = another(), was = rx?.name?.split('|')[0].trim().slice(0, 40) || '';
  moved = `${was ? was + ': ' : ''}${why}${next ? ', trying ' + next.name.split('|')[0].trim().slice(0, 40) : ', no other receiver left to try'}`; movedAt = Date.now();
  if (next) listen(next, true); else { stop(moved); toast(moved); }
}
setInterval(() => {   // a line can be open and still bring nothing
  if (!line) return; const now = Date.now();
  if (!frames) { if (now - since > GIVEUP) onward('no sound in 8 s'); } else if (now - last > STALL) onward('the sound stopped'); else if (!waves && !byHand && now - since > NOPICTURE) onward('no waterfall'); link();
}, 250);
/** the box over the picture: what the line is doing, as long as it is not simply playing */
function link() {
  if (!P) return; const now = Date.now(), t = now - (frames ? last : since), news = now - movedAt < 10000 ? moved : '', busy = line && !frames, quiet = line && frames && t > 1500, blind = line && frames && !waves;
  const who = rx?.name?.split('|')[0].trim().slice(0, 40) || '', text = busy ? `${info ? who + ' answered, no sound yet' : 'connecting to ' + who}, ${Math.round(t / 1000)} s` : quiet ? `${who}: no sound for ${Math.round(t / 1000)} s` : dial ? note : blind ? 'the sound is here, no waterfall yet' : news && line ? 'connected to ' + who : news ? note : !line ? (rx ? 'not connected' : 'no receiver chosen') : '';
  P.link.hidden = !text; P.linkOld.textContent = news && news !== text ? news : ''; P.linkNow.textContent = text; P.linkBar.style.width = busy ? Math.min(100, t / GIVEUP * 100) + '%' : quiet ? Math.min(100, t / STALL * 100) + '%' : 0; P.linkOn.textContent = line || dial ? 'try another' : 'connect';
}
/** `auto`: not chosen by the listener but called again, or the next one tried */
export async function listen(next, auto) {
  if (!auto) { redials = 0; missed.clear(); moved = ''; } byHand = !auto;
  stop('calling ' + (next?.name || '') + ' …'); rx = next; if (!rx) return; since = last = Date.now(); info = null;
  me().rx = rx; save(); labels = []; trace = null; soft = null; P?.water?.clear(); frames = waves = heard = lost = 0; past = []; nrState = {}; notchState = {}; nbState = {}; if (!auto) showList = false;
  claim('shortwave', () => stop('another source took over'));
  await worklet();
  if (!player) { player = new AudioWorkletNode(ctx, 'sw-play', { numberOfInputs: 0, outputChannelCount: [2] }); out = attach(player); loud(); }
  if (rx !== next) return;
  line?.close(); const m = me();
  line = K.connect(rx.url, m, {
    status: (t) => { note = t; paint(); },
    ready: (i) => { info = i; note = 'listening'; paint(); },
    labels: (l) => { labels = l.sort((a, b) => a.f - b.f); },
    end: (why, again) => {
      line = null; player.port.postMessage({ clear: true }); if (heard > 60) redials = 0;
      // a line that carried sound and dropped is called once more before another receiver is tried
      if (frames && again && redials < 1) { redials++; note = `${why}, calling again`; dial = setTimeout(() => listen(next, true), 1500); paint(); return; }
      scanning = 0; onward(why); },
    sound: (f, rate) => {
      if (!frames++) { note = 'listening'; paint(); }
      last = Date.now(); heard += f.pcm.length / (f.stereo ? 2 : 1) / rate; if (frames > 1) lost += Math.max(0, f.seq - seq - 1); seq = f.seq;
      dbm = f.dbm; peak = Math.max(dbm, peak - 0.3);
      if (Date.now() - pastAt > 500) { pastAt = Date.now(); past.push(dbm); if (past.length > 360) past.shift(); }
      if (m.squelch !== null) { if (dbm > m.squelch) open = Date.now() + 300; else if (Date.now() > open && dbm < m.squelch - 3) f.pcm.fill(0); }
      let l = f.pcm, r = null;
      if (f.stereo) { l = new Float32Array(f.pcm.length / 2); r = new Float32Array(l.length); for (let i = 0; i < l.length; i++) { l[i] = f.pcm[i * 2]; r[i] = f.pcm[i * 2 + 1]; } }
      else { if (m.nb) l = K.blank(l, nbState, m.nb / 100); if (m.notch) l = K.lms(l, notchState, true); if (m.nr) l = K.lms(l, nrState); }
      let s = 0; for (const v of l) s += v * v; level = Math.sqrt(s / l.length || 0);
      player.port.postMessage({ l, r, rate }); meterPaint();
    },
    wave: (f, start, span) => { waves++; trace = { bins: f.bins, start, span }; levels(f.bins); P?.water?.row(f.bins, start, span); },
  });
  paint();
}

export function tune(khz, mode, width) {
  clearTimeout(resting); resting = 0;
  const m = me(); if (mode && mode !== m.mode) { m.mode = mode; m.width = K.MODES[mode]; nrState = {}; notchState = {}; }
  if (width) m.width = width;
  if (khz !== undefined) m.khz = Math.round(Math.max(0, Math.min(rx?.top || 30000, khz)) * 1000) / 1000;
  peak = -127; retune(); save(); paint();
}
/** moves the dial without a step; when the hand rests it settles on the nearest one */
let resting = 0;
function glide(khz) { const m = me(); scanning = 0; m.khz = Math.max(0, Math.min(rx?.top || 30000, khz)); peak = -127; retune(); if (P) P.name.textContent = named(m); clearTimeout(resting); resting = setTimeout(() => tune(snap(m.khz)), 260); }
/** the band's step, or a fine one when the view is narrower than a few steps */
const snap = (f) => { const s = K.STEP[me().mode] > wide() / 20 ? 0.01 : K.STEP[me().mode]; return +(Math.round(f / s) * s).toFixed(3); };
let pending = 0, sent = 0;
const retune = () => { if (pending) return; pending = setTimeout(() => { pending = 0; sent = Date.now(); line?.tune(); }, Math.max(0, 120 - (Date.now() - sent))); };   // at most eight orders a second

// walks a band (or the whole dial) until the meter stays over the threshold
function scan() {
  if (scanning) { scanning = 0; paint(); return; }
  if (!line) return toast('choose a receiver first');
  const m = me(), band = K.KNOWN.find((k) => k.lo && m.khz >= k.lo && m.khz <= k.hi), step = am(m.mode) ? 5 : m.mode === 'nbfm' ? 12.5 : 1;
  const id = scanning = Date.now(), go = () => {
    if (scanning !== id) return;
    let f = m.khz + step; if (band && f > band.hi) f = band.lo;
    tune(f); setTimeout(() => { if (scanning !== id) return; if (dbm > (m.squelch ?? -85)) { scanning = 0; note = 'the scan stopped on a signal'; paint(); } else go(); }, 1200);
  }; go();
}

async function fetchList(fresh) {
  const kept = await ask('data.read', { name: 'kiwi-list' }).catch(() => null);
  if (kept?.list?.length) { list = kept.list; fill(); if (!fresh && Date.now() - kept.at < 36e5) return; }
  note = 'asking for the list of receivers …'; paint();
  try {
    const r = await ask('web.get', { url: K.LIST }), got = K.parseList(r.text || '');
    if (!got.length) throw new Error('the list did not come (' + (r.code || 'no answer') + ')');
    list = got; await ask('data.write', { name: 'kiwi-list', value: { at: Date.now(), list } }); note = list.length + ' receivers';
  } catch (e) { note = list.length ? 'using the older list: ' + e.message : e.message + '. press reload to try again'; }
  fill(); paint();
}
const loud = () => { if (out) out.gain.value = me().mute ? 0 : (me().vol ?? 100) / 100; };
async function weather() {
  const m = me(); if (m.sky?.rows.length && Date.now() - m.sky.at < 36e5) { kp = m.sky.rows; return paint(); }   // it is worked out every three hours
  const said = await ask('web.get', { url: 'https://www.hamqsl.com/solarxml.php' }).catch(() => null), sky = K.parseSky(said?.text || '');
  if (sky.length) { m.sky = { at: Date.now(), rows: kp = sky }; save(); return paint(); }
  const get = async (p) => JSON.parse((await ask('web.get', { url: 'https://services.swpc.noaa.gov/products/' + p })).text);
  try {
    const [k, flux, wind, mag] = await Promise.all(['noaa-planetary-k-index.json', 'summary/10cm-flux.json', 'summary/solar-wind-speed.json', 'summary/solar-wind-mag-field.json'].map(get));
    kp = [['k index', k.at(-1).Kp], ['solar flux', flux[0].flux], ['solar wind km/s', wind[0].proton_speed], ['bz nT', mag[0].bz_gsm]];
  } catch { kp = [['space weather', 'no answer']]; }
  paint();
}

// ---- pictures ----------------------------------------------------------------------------------------------------
const colour = (v) => getComputedStyle(document.body).getPropertyValue(v).trim();
let inks = null, inksAt = 0, soft = null, over = -1;
const ink4 = () => (inks && Date.now() - inksAt < 500 ? inks : ((inksAt = Date.now()), (inks = { ink: colour('--ink'), dim: colour('--dimink'), hot: colour('--orange') })));
// ---- the eye: what part of the band is in sight. It glides to where it should be; the pictures are drawn from it on every frame
const eye = { mid: 0, z: -1 }; let z = null, zooming = 0, grabbed = false, before = 0;
const bw = () => info?.bw || 30000, wide = () => bw() / 2 ** eye.z, left = () => eye.mid - wide() / 2;
/** the quiet and the loud of this band, for both pictures; what the listener set comes first */
const auto = { lo: -110, hi: -60, n: 0 };
function levels(bins) { const s = Uint8Array.from(bins).sort(), a = s[s.length * 0.25 | 0] - 255 - 3, b = Math.max(a + 30, s[s.length * 0.995 | 0] - 255 + 6), k = auto.n++ < 5 ? 0.5 : 0.04; auto.lo += (a - auto.lo) * k; auto.hi += (b - auto.hi) * k; }
export const range = () => { const m = me(), lo = m.floor ?? Math.min(auto.lo, (m.ceil ?? 0) - 10); return [lo, Math.max(lo + 10, m.ceil ?? auto.hi)]; };
function frame(t) {
  requestAnimationFrame(frame); if (!P?.shown() || document.hidden) return; const m = me(), dt = Math.min(0.1, (t - before) / 1000); before = t;
  if (z === null) z = m.zoom; const go = 1 - Math.exp(-dt * 11), to = K.centre(m.khz, bw(), z, info?.off || 0) + (info?.off || 0);
  if (eye.z < 0 || Math.abs(eye.mid - to) > wide() * 6) { eye.z = z; eye.mid = to; }
  eye.z += (z - eye.z) * go; eye.mid += (to - eye.mid) * (grabbed ? 1 : go); P.water?.draw(left(), wide(), ...range(), dt); spectrum(dt);
}
const fit = (c) => { const w = c.clientWidth, h = c.clientHeight, k = devicePixelRatio || 1; if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = w * k; c.height = h * k; } const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); return [g, w, h]; };
const xOf = (khz, w) => (khz - left()) / wide() * w;
function spectrum(dt = 0) {
  if (!P?.shown() || eye.z < 0) return;
  const [g, w, h] = fit(P.spec), m = me(), { ink, dim, hot } = ink4(), a = left(), span = wide(); g.clearRect(0, 0, w, h); g.font = '10px Plex, monospace';
  const [low, high] = range(), lowest = low - 4, top = high + 8, y = (v) => h - 14 - Math.max(0, Math.min(1, (v - 255 - lowest) / (top - lowest))) * (h - 30), every = top - lowest > 60 ? 20 : 10, grid = []; for (let v = Math.ceil((lowest + 5) / every) * every; v < top; v += every) grid.push(v);
  const [lo, hi] = K.passband(m.mode, m.width), carrier = m.khz - (m.mode === 'cw' ? K.PITCH / 1000 : 0);
  g.fillStyle = hot; g.globalAlpha = 0.25; g.fillRect(xOf(carrier + lo / 1000, w), 0, Math.max(1, (hi - lo) / 1000 / span * w), h - 14); g.globalAlpha = 1;
  g.fillStyle = ink; g.globalAlpha = 0.07; for (const v of grid) g.fillRect(0, Math.round(y(v + 255)), w, 1);
  g.globalAlpha = 0.6; g.textAlign = 'left'; for (const v of grid) g.fillText(v, 4, y(v + 255) - 3); g.globalAlpha = 1;
  if (trace) {   // the line follows quickly upwards and falls slowly; under it the same shape, filled. A moved view keeps what is known
    if (!soft || soft.at !== trace.start || soft.span !== trace.span) { const o = soft, n = Float32Array.from(trace.bins); if (o) for (let i = 0; i < 1024; i++) { const j = Math.round((trace.start + i / 1024 * trace.span - o.at) / o.span * 1024); if (j >= 0 && j < 1024) n[i] = o[j]; } soft = Object.assign(n, { at: trace.start, span: trace.span }); }
    const up = 1 - Math.exp(-dt * 22), down = 1 - Math.exp(-dt * 5); for (let i = 0; i < 1024; i++) soft[i] += (trace.bins[i] - soft[i]) * (trace.bins[i] > soft[i] ? up : down);
    const x = (i) => (soft.at + (i + 0.5) / 1024 * soft.span - a) / span * w; g.beginPath(); for (let i = 0; i < 1024; i++) g[i ? 'lineTo' : 'moveTo'](x(i), y(soft[i])); g.strokeStyle = ink; g.lineWidth = 1; g.stroke();
    const under = g.createLinearGradient(0, 0, 0, h); under.addColorStop(0, hot); under.addColorStop(1, 'transparent'); g.lineTo(x(1023), h - 14); g.lineTo(x(0), h - 14); g.fillStyle = under; g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1;
  }
  g.fillStyle = hot; g.fillRect(xOf(m.khz, w) - 0.5, 0, 1, h - 14);
  const tick = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((t) => t > span / 8) || 5000;
  g.fillStyle = dim; g.textAlign = 'center'; for (let f = Math.ceil(a / tick) * tick; f < a + span; f += tick) { g.fillRect(xOf(f, w), h - 14, 1, 3); g.fillText(String(+f.toFixed(1)), xOf(f, w), h - 2); }
  if (over >= 0) { const t = (a + over / w * span).toFixed(1) + ' kHz'; g.fillStyle = ink; g.globalAlpha = 0.5; g.fillRect(over, 0, 1, h - 14); g.globalAlpha = 1; g.textAlign = over > w - 90 ? 'right' : 'left'; g.fillText(t, over + (over > w - 90 ? -5 : 5), 30); g.textAlign = 'center'; }
  let last = -100; g.fillStyle = ink; for (const l of labels) { const x = xOf(l.f, w); if (x < 0 || x > w || x - last < 70) continue; last = x; g.fillRect(x, 0, 1, 5); g.fillText(l.name.slice(0, 12), x, 14); }
}
// the picture is the dial: pulled or scrolled sideways it moves under the needle, a click goes to that place, the wheel zooms, the edges of the filter set its width
function zoomTo(v, rest = 260) {   // any zoom while the hand moves, then the nearest whole one: there the receiver sends one point for every point drawn
  const m = me(), max = info?.zmax || 14; z = Math.max(0, Math.min(max, v)); const n = Math.floor(z + 0.001); if (n !== m.zoom) { m.zoom = n; retune(); }
  clearTimeout(zooming); zooming = setTimeout(() => { z = m.zoom = Math.round(z); retune(); save(); }, rest);
}
const zoomBy = (d) => zoomTo(Math.round(z ?? me().zoom) + d, 0);
function drag(c) {
  c.tabIndex = 0; c.setAttribute('role', 'slider'); c.setAttribute('aria-label', 'tuning; arrow keys step, shift for larger steps');
  c.onpointerdown = (e) => {
    if (e.button || eye.z < 0) return; c.setPointerCapture(e.pointerId); c.focus();
    const r = c.getBoundingClientRect(), x0 = e.clientX - r.left, span = wide(), start = left(), m = me(), f0 = m.khz;
    const [lo, hi] = K.passband(m.mode, m.width), carrier = m.khz - (m.mode === 'cw' ? K.PITCH / 1000 : 0), at = (f) => (f - start) / span * r.width;
    const edge = (hi - lo) / 1000 / span * r.width > 30 && [lo, hi].some((o) => Math.abs(at(carrier + o / 1000) - x0) < 6 && !(m.mode === 'usb' && o === lo) && !(m.mode === 'lsb' && o === hi));
    let moved = false, was = [e.timeStamp, x0], speed = 0; c.onpointermove = (v) => {
      const x = v.clientX - r.left; if (Math.abs(x - x0) > 3) moved = true; if (!moved) return; scanning = 0;
      if (edge) { const hz = Math.abs(start + x / r.width * span - carrier) * 1000; m.width = Math.max(100, Math.min(m.mode === 'usb' || m.mode === 'lsb' ? 5000 : 16000, Math.round(m.mode === 'usb' || m.mode === 'lsb' ? hz - 300 : m.mode === 'cw' ? Math.abs(hz - K.PITCH) * 2 : hz * 2))); retune(); return; }
      grabbed = true; const dt = v.timeStamp - was[0]; if (dt > 0) speed = 0.7 * speed + 0.3 * (x - was[1]) / dt; was = [v.timeStamp, x]; glide(f0 - (x - x0) / r.width * span);
    };
    c.onpointerup = c.onpointercancel = (v) => {
      c.onpointermove = c.onpointerup = c.onpointercancel = null; grabbed = false; if (!moved) { scanning = 0; tune(snap(start + x0 / r.width * span)); return; }
      if (edge) return tune(undefined, undefined, m.width); if (v.timeStamp - was[0] < 60 && Math.abs(speed) > 0.3) glide(m.khz - speed * 180 / r.width * span);   // let go in motion, it runs on a little
    };
  };
  c.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); const s = K.STEP[me().mode]; tune((Math.round(me().khz / s) + d * (e.shiftKey ? 10 : 1)) * s); };
  let axis = 0, axisAt = 0; c.onwheel = (e) => {
    e.preventDefault(); if (e.timeStamp - axisAt > 180) axis = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) ? 1 : 2; axisAt = e.timeStamp;   // one push of the fingers stays one thing
    if (axis === 1) glide(me().khz + (e.deltaX || e.deltaY) / c.clientWidth * wide()); else zoomTo((z ?? me().zoom) - e.deltaY * (e.ctrlKey ? 0.02 : 0.006));
  };
}

// ---- the page ----------------------------------------------------------------------------------------------------
const named = (m) => m.khz.toFixed(am(m.mode) ? 1 : 3) + ' kHz';
function meterPaint() {
  if (!P?.shown()) return; const k = (v) => Math.max(0, Math.min(1, (v + 121) / 100)) * 100 + '%';
  P.fill.style.width = k(dbm); P.hold.style.left = k(peak); P.read.textContent = `${K.sUnits(dbm)} · ${Math.round(dbm)} dBm`;
  const [g, w, h] = fit(P.past); g.clearRect(0, 0, w, h); g.fillStyle = ink4().hot; past.forEach((v, i) => { const y = Math.max(1, Math.min(1, (v + 121) / 100) * h); g.fillRect(w - (past.length - i) * w / 360, h - y, Math.max(1, w / 360), y); });
}
const act = (text, fn, on) => row(text, null, fn, { cls: on ? 'on' : '' });
function paint() {
  if (!P) return; const m = me();
  P.name.textContent = named(m);
  P.sub.textContent = [rx ? `${rx.name.slice(0, 60)}${rx.loc ? ' · ' + rx.loc : ''}` : '', note].filter(Boolean).join(' · ');
  P.views.hidden = showList; P.table.node.hidden = !showList; P.find.hidden = !showList;
  clear(P.acts).append(act(line || dial ? 'stop' : 'listen', () => (line || dial ? stop() : rx || m.rx || another() ? listen(rx || m.rx || another()) : ((showList = true), paint()))),
    act(showList ? 'back to the dial' : 'receivers', () => { showList = !showList; if (showList) fill(); paint(); }),
    act('−', () => tune(m.khz - K.STEP[m.mode])), act('+', () => tune(m.khz + K.STEP[m.mode])),
    act('closer', () => zoomBy(1)), act('wider', () => zoomBy(-1)), act('other tuning', () => { const o = m.other || { khz: m.khz, mode: m.mode, width: m.width }; m.other = { khz: m.khz, mode: m.mode, width: m.width }; tune(o.khz, o.mode, o.width); }),
    act(scanning ? 'stop scan' : 'scan', () => { scan(); paint(); }),
    act('mark', () => { m.marks.push({ f: m.khz, mode: m.mode, name: labels.find((l) => Math.abs(l.f - m.khz) < 1)?.name || m.khz + ' kHz ' + m.mode }); save(); paint(); }),
    act('log', () => { (m.log ||= []).unshift({ at: new Date().toISOString().slice(0, 16) + 'Z', f: m.khz, mode: m.mode, dbm: Math.round(dbm), rx: rx?.name || '' }); m.log.splice(500); save(); paint(); }),
    act(taping ? 'stop tape' : 'record', record, !!taping),
    ...(showList ? [...['free', 'favourites'].map((x) => act(x, () => { only = only === x ? '' : x; fill(); paint(); }, only === x)), act('reload list', () => fetchList(true)), act('more on websdr.org', () => ask('open', { url: 'https://www.websdr.org/' }).catch(() => {}))] : []));
  clear(P.left).append(el('div.cap', { text: 'on the air' }));
  if (m.marks.length) P.left.append(el('div.cap', { text: 'your marks' }), ...m.marks.map((k, i) => row(k.name, String(k.f), () => tune(k.f, k.mode), { oncontext: () => { m.marks.splice(i, 1); save(); paint(); }, title: 'right click removes it' })));
  if (m.log?.length) P.left.append(el('div.cap', { text: 'logbook' }), ...m.log.slice(0, 30).map((k, i) => row(`${k.at.slice(5, 16).replace('T', ' ')} ${k.mode}`, String(k.f), () => tune(k.f, k.mode), { oncontext: () => { m.log.splice(i, 1); save(); paint(); }, title: k.rx + ', right click removes it' })),
    row('copy as csv', m.log.length, () => navigator.clipboard.writeText(['utc,khz,mode,dbm,receiver', ...m.log.map((k) => [k.at, k.f, k.mode, k.dbm, `"${k.rx.replace(/"/g, '""')}"`].join(','))].join('\n')).then(() => toast('copied'), () => toast('could not copy'))));
  let group = ''; for (const k of K.KNOWN) {
    if (k.group !== group) { group = k.group; const g = group; P.left.append(row(g, open2.has(g) ? '−' : '+', () => { open2.has(g) ? open2.delete(g) : open2.add(g); paint(); }, { cls: 'fold' })); }
    if (open2.has(group)) P.left.append(row(k.name, String(k.f), () => tune(k.f, k.mode), { cls: Math.abs(k.f - m.khz) < 0.01 ? 'on' : '' }));
  }
  const pick = (title, items, on, fn) => [el('div.cap', { text: title }), el('div.picks3', {}, ...items.map((x) => el('button.tab' + (on(x) ? '.on' : ''), { text: String(x), onclick: () => fn(x) })))];
  const slide = (name, min, max, step, value, show, fn, done) => { const out = el('span', { text: show(value) }), i = el('input', { type: 'range', min, max, step, value, 'aria-label': name, oninput: (e) => { fn(+e.target.value); out.textContent = show(+e.target.value); save(); }, onchange: () => done?.() }); return el('label.slide', {}, el('span', { text: name }), out, i); };
  clear(P.right).append(...pick('mode', Object.keys(K.MODES), (x) => x === m.mode, (x) => tune(m.khz, x)),
    slide('filter', 100, m.mode === 'usb' || m.mode === 'lsb' ? 5000 : 16000, 100, m.width, (v) => (v / 1000).toFixed(1) + ' kHz', (v) => { m.width = v; retune(); }),
    el('div.picks3', {}, ...[['narrower', () => m.width * 0.8], ['broader', () => m.width * 1.25], ['usual', () => K.MODES[m.mode]]].map(([t, f]) => el('button.tab', { text: t, onclick: () => { tune(undefined, undefined, Math.round(Math.max(100, Math.min(m.mode === 'usb' || m.mode === 'lsb' ? 5000 : 16000, f())))); } }))),
    slide('volume', 0, 100, 1, m.vol ?? 100, (v) => v + ' %', (v) => { m.vol = v; loud(); }), el('div.picks3', {}, el('button.tab' + (m.mute ? '.on' : ''), { text: 'mute', onclick: () => { m.mute = !m.mute; loud(); save(); paint(); } })),
    ...pick('gain control', ['slow', 'fast', 'manual'], (x) => x === m.agc, (x) => { m.agc = x; retune(); save(); paint(); }),
    ...(m.agc === 'manual' ? [slide('gain', 0, 120, 1, m.gain, (v) => v + ' dB', (v) => { m.gain = v; retune(); })] : []),
    slide('squelch', -128, -40, 1, m.squelch ?? -128, (v) => (v <= -128 ? 'off' : v + ' dBm'), (v) => { m.squelch = v <= -128 ? null : v; }),
    ...pick('noise', ['reduction', 'auto notch'], (x) => (x === 'reduction' ? m.nr : m.notch), (x) => { if (x === 'reduction') m.nr = !m.nr; else m.notch = !m.notch; save(); paint(); }),
    slide('click blanker', 0, 100, 1, m.nb || 0, (v) => (v ? v + ' %' : 'off'), (v) => { m.nb = v; }),
    ...pick('labels', ['receiver', 'eibi', 'community'], (x) => x === ['receiver', 'eibi', 'community'][m.db || 0], (x) => { m.db = ['receiver', 'eibi', 'community'].indexOf(x); labels = []; line?.labels(); save(); paint(); }),
    el('div.cap', { text: 'picture' }), ...['floor', 'ceil'].map((k, i) => slide(i ? 'ceiling' : 'floor', -160, 0, 1, Math.round(range()[i]), (v) => v + ' dB', (v) => {   // the two never cross: one pushes the other
      const r = range().map(Math.round); m.floor ??= r[0]; m.ceil ??= r[1]; m[k] = v; if (i) m.floor = Math.min(m.floor, v - 10); else m.ceil = Math.max(m.ceil, v + 10); }, paint)),
    el('div.picks3', {}, el('button.tab' + (m.floor == null && m.ceil == null ? '.on' : ''), { text: 'by itself', onclick: () => { m.floor = m.ceil = null; save(); paint(); } })),
    ...pick('speed', [1, 2, 3, 4], (x) => x === (m.speed || 4), (x) => { m.speed = x; retune(); save(); paint(); }),
    el('div.cap', { text: 'sky' }), ...(kp || [['space weather', 'ask']]).map(([a, b]) => row(a, String(b), weather)));
  meterPaint();
}
const open2 = new Set(['broadcast']);
async function record() {
  if (taping) { const { wav, seconds } = taping(); taping = null; paint(); if (seconds > 0.5) keep(`shortwave-${me().khz}kHz-${new Date().toISOString().slice(0, 19)}.wav`, wav); return; }
  if (!line) return toast('nothing to record: choose a receiver first');
  taping = await tape(player);   // before the volume, so a muted receiver can be recorded
  paint();
}
function fill() {
  if (!P) return; const f = P.find.value.toLowerCase(), here = D().set.place;
  P.table.set(list.filter((r) => direct(r) && (only !== 'free' || r.free > 0) && (only !== 'favourites' || me().favs.includes(r.url))).filter((r) => !f || (r.name + ' ' + r.loc + ' ' + r.antenna).toLowerCase().includes(f)).map((r) => ((r.far = here && r.lat !== null ? K.km(here.lat, here.lon, r.lat, r.lon) : 0), r)));
}
function build(node) {
  style('radio');
  const find = el('input.search', { placeholder: 'search receivers by name, place or antenna', 'aria-label': 'search receivers', oninput: () => fill() });
  const fav = (r) => me().favs.includes(r.url);
  const table = new Table([
    { id: 'fav', name: '♥', w: '3ch', get: (r) => (fav(r) ? '♥' : '') }, { id: 'name', name: 'receiver', w: 'minmax(0,3fr)' }, { id: 'loc', name: 'place', w: 'minmax(0,2fr)', dim: true },
    { id: 'free', name: 'free', w: '6ch', num: true, right: true, get: (r) => r.free, show: (r) => r.free + '/' + r.max }, { id: 'snr', name: 'snr', w: '5ch', num: true, right: true }, { id: 'far', name: 'km', w: '7ch', num: true, right: true, show: (r) => r.far || '' },
  ], { key: 'kiwi', by: ['snr', -1], empty: 'no receivers. press reload list', open: (r) => listen(r), menu: (e, sel) => { const r = sel[0]; import('./app.js').then((A) => A.menu(e, [r.name.slice(0, 30), ['listen', '', () => listen(r)], [fav(r) ? 'no longer a favourite' : 'favourite', '', () => { const f = me().favs, i = f.indexOf(r.url); i < 0 ? f.push(r.url) : f.splice(i, 1); save(); table.fresh(); }]])); }, on: (r) => r.url === rx?.url });
  P = { find, table, name: el('div.name'), sub: el('div.sub'), acts: el('div.acts'), left: el('aside.side'), right: el('aside.side.flip'), fill: el('i'), hold: el('b'), read: el('span'), past: el('canvas.past'),
    spec: el('canvas.spec'), fall: el('canvas.fall'), link: el('div.link'), linkOld: el('div.old'), linkNow: el('div'), linkBar: el('i'), linkOn: el('button.tab', { onclick: () => (line || dial ? (clearTimeout(dial), (dial = 0), onward('you moved on')) : listen(rx || me().rx || another())) }), shown: () => node.classList.contains('on') && !showList };
  for (const c of [P.spec, P.fall]) { c.addEventListener('pointermove', (e) => { over = e.offsetX; }); c.addEventListener('pointerleave', () => { over = -1; }); }
  drag(P.spec); drag(P.fall);
  P.link.append(P.linkOld, P.linkNow, P.linkOn, P.linkBar); P.water = waterfall(P.fall); P.views = el('div.views', {}, P.spec, el('div.fallbox', {}, P.fall, P.link)); requestAnimationFrame(frame);
  node.append(P.left, el('div.mainfield', {}, P.name, P.sub, el('div.smeter', {}, el('div.bar', {}, P.fill, P.hold), el('div.marks', {}, ...['1', '3', '5', '7', '9', '+20', '+40'].map((t, i) => el('span', { text: t, style: `left:${[0, 12, 24, 36, 48, 68, 88][i]}%` }))), P.read, P.past), P.acts, P.views, P.find, P.table.node), P.right);
}

export function boot() {}
export function draw(node, fresh) {
  if (!P) { build(node); rx = me().rx; fetchList(); }
  if (fresh && !kp) weather();
  if (!line && !rx) showList = true;
  paint(); fill(); link();
}
