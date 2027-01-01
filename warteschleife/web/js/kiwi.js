// The KiwiSDR protocol and the arithmetic of a receiver, after neurosonde's Kiwi.h: two websockets, one for sound, one
// for the waterfall. No page in here, so node can test it and talk to a real receiver.
export const LIST = 'https://rx.skywavelinux.com/kiwisdr_com.js';
const CALLSIGN = 'warteschleife';   // the generic client name; nothing about the listener is ever sent

// ---- IMA ADPCM, low nibble first ---------------------------------------------------------------------------------
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 338, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const JUMP = [-1, -1, -1, -1, 2, 4, 6, 8];
/** bytes to 16 bit samples; `st` {i, p} carries on from packet to packet */
export function adpcm(bytes, st = { i: 0, p: 0 }) {
  const out = new Int16Array(bytes.length * 2);
  for (let k = 0; k < out.length; k++) {
    const n = k & 1 ? bytes[k >> 1] >> 4 : bytes[k >> 1] & 15, step = STEPS[st.i];
    const d = (step >> 3) + (n & 1 ? step >> 2 : 0) + (n & 2 ? step >> 1 : 0) + (n & 4 ? step : 0);
    st.p = Math.max(-32768, Math.min(32767, st.p + (n & 8 ? -d : d))); st.i = Math.max(0, Math.min(88, st.i + JUMP[n & 7])); out[k] = st.p;
  }
  return out;
}

// ---- frames ------------------------------------------------------------------------------------------------------
const dec = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
export const parseMsg = (text) => Object.fromEntries(text.split(' ').filter(Boolean).map((w) => { const i = w.indexOf('='); return i < 0 ? [w, ''] : [w.slice(0, i), dec(w.slice(i + 1))]; }));

/** a sound frame: flags, S-meter in dBm, samples (interleaved when it is I/Q) */
export function parseSnd(u8, st) {
  if (u8.length < 10) return null;
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), flags = u8[3], stereo = !!(flags & 8), little = !!(flags & 128);
  const at = stereo ? 20 : 10, dbm = 0.1 * v.getUint16(8, false) - 127;
  let pcm;
  if (!stereo && flags & 16) pcm = Float32Array.from(adpcm(u8.subarray(at), st), (x) => x / 32768);
  else { pcm = new Float32Array(Math.max(0, (u8.length - at) >> 1)); for (let i = 0; i < pcm.length; i++) pcm[i] = v.getInt16(at + i * 2, little) / 32768; }
  return { flags, seq: v.getUint32(4, true), dbm, pcm, stereo };
}
/** a waterfall frame: 1024 levels, byte - 255 = dB */
export function parseWf(u8) {
  if (u8.length < 17) return null;
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), data = u8.subarray(16);
  const bins = data.length >= 1024 ? data.slice(0, 1024) : Uint8Array.from(adpcm(data), (x) => Math.max(0, Math.min(255, x))).slice(-1024);
  return { xBin: v.getUint32(4, true), zoom: v.getUint32(8, true) & 0xffff, bins };
}

// ---- tuning ------------------------------------------------------------------------------------------------------
export const PITCH = 500;   // the tone of a carrier in cw, Hz
export const MODES = { am: 9000, amn: 5000, sam: 9000, lsb: 2400, usb: 2400, cw: 500, nbfm: 12000, iq: 10000 };   // usual filter widths, Hz
export const STEP = { am: 5, amn: 5, sam: 5, lsb: 0.1, usb: 0.1, cw: 0.05, nbfm: 5, iq: 1 };   // fine step, kHz
/** the filter's edges in Hz around the carrier the server is tuned to */
export function passband(mode, width = MODES[mode]) {
  const w = Math.max(50, Math.min(mode === 'lsb' || mode === 'usb' ? 5700 : 19000, width));
  return mode === 'usb' ? [300, 300 + w] : mode === 'lsb' ? [-300 - w, -300] : mode === 'cw' ? [PITCH - w / 2, PITCH + w / 2] : [-w / 2, w / 2];
}
export function tuneCmd(mode, khz, width, offset = 0) {
  const [lo, hi] = passband(mode, width), f = Math.max(0, khz - offset - (mode === 'cw' ? PITCH / 1000 : 0));
  return `SET mod=${mode} low_cut=${Math.round(lo)} high_cut=${Math.round(hi)} freq=${f.toFixed(3)}`;
}
export const agcCmd = (agc, gain = 50) => `SET agc=${agc === 'manual' ? 0 : 1} hang=0 thresh=-100 slope=6 decay=${agc === 'fast' ? 200 : 1000} manGain=${Math.round(gain)}`;
export const span = (bw, zoom) => bw / 2 ** zoom;
export const wfStart = (xBin, bw, zoomMax, offset = 0) => xBin * bw / (1024 * 2 ** zoomMax) + offset;
/** the centre the server can really show: the window stays inside 0..bw */
export const centre = (khz, bw, zoom, offset = 0) => Math.max(span(bw, zoom) / 2, Math.min(bw - span(bw, zoom) / 2, khz - offset));
export const sUnits = (dbm) => { const s = 9 + (dbm + 73) / 6; return s <= 9 ? 'S' + Math.max(0, Math.floor(s + 1e-6)) : 'S9+' + Math.round((dbm + 73) / 10) * 10; };

// ---- noise: a small adaptive line enhancer. What it can foretell is voice and tone (noise reduction), what is left over
// is everything but steady whistles (auto notch).
export function lms(x, st, notch = false, L = 32, D = 24) {
  st.w ||= new Float32Array(L); st.h ||= new Float32Array(L + D); st.n ||= 0;
  const out = new Float32Array(x.length), H = st.h, M = H.length;
  for (let n = 0; n < x.length; n++) {
    H[st.n] = x[n]; let y = 0, e2 = 1e-6;
    for (let k = 0; k < L; k++) { const v = H[(st.n - D - k + 2 * M) % M]; y += st.w[k] * v; e2 += v * v; }
    const e = x[n] - y, mu = 0.02 / e2;
    for (let k = 0; k < L; k++) st.w[k] = st.w[k] * 0.9999 + mu * e * H[(st.n - D - k + 2 * M) % M];
    out[n] = notch ? e : y; st.n = (st.n + 1) % M;
  }
  return out;
}

/** noise blanker for clicks: what stands `50 - 48 * amount` times over the running level is cut out, with 8 samples either side.
 *  A jump that lasts is a signal, so after 64 samples it becomes the level */
export function blank(x, st, amount) {
  st.d ||= new Float32Array(8); st.n ||= 0; st.hold ||= 0; st.run ||= 0; const out = new Float32Array(x.length), over = 50 - 48 * amount;
  for (let i = 0; i < x.length; i++) {
    const m = Math.abs(x[i]); st.avg ||= m;
    if (st.avg && m > over * st.avg) { st.hold = 18; if (st.run > 64) { st.avg = m; st.hold = 0; } } else st.avg += 0.002 * (m - st.avg);
    const late = st.d[st.n]; st.d[st.n] = x[i]; st.n = (st.n + 1) % 8;
    if (st.hold) { st.hold--; st.run++; } else { st.run = 0; out[i] = late; }
  }
  return out;
}

/** hamqsl's report: [name, value] rows, the bands as 'day / night' */
export function parseSky(xml) {
  const one = (t) => (new RegExp(`<${t}>\\s*([^<]*?)\\s*</${t}>`).exec(xml) || [])[1] || '', bands = {};
  for (const [, band, time, how] of xml.matchAll(/<band name="([^"]+)" time="(day|night)">\s*([^<]*?)\s*</g)) (bands[band] ||= {})[time] = how.toLowerCase();
  const rows = [['solar flux', 'solarflux'], ['sunspots', 'sunspots'], ['a index', 'aindex'], ['k index', 'kindex'], ['x-ray', 'xray'], ['solar wind km/s', 'solarwind'], ['bz nT', 'magneticfield'], ['aurora', 'aurora'], ['geomagnetic', 'geomagfield'], ['noise', 'signalnoise']].map(([n, t]) => [n, one(t).toLowerCase()]).filter((r) => r[1]);
  return [...rows, ...Object.entries(bands).map(([b, v]) => [b, `${v.day || '-'} / ${v.night || '-'}`])];
}

/** 16 bit wav from float pieces */
export function wav(pieces, rate, ch = 1) {
  const n = pieces.reduce((a, p) => a + p.length, 0), u8 = new Uint8Array(44 + n * 2), v = new DataView(u8.buffer);
  const tag = (at, s) => { for (let i = 0; i < 4; i++) u8[at + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, n * 2, true);
  let at = 44; for (const p of pieces) for (let i = 0; i < p.length; i++, at += 2) v.setInt16(at, Math.max(-1, Math.min(1, p[i])) * 32767, true);
  return u8;
}

// ---- the public list of receivers --------------------------------------------------------------------------------
export function parseList(text) {
  const a = text.indexOf('['), b = text.lastIndexOf(']'); if (a < 0 || b < a) return [];
  let raw; try { raw = JSON.parse(text.slice(a, b + 1).replace(/,\s*([\]}])/g, '$1')); } catch { return []; }
  return raw.flatMap((r) => {
    if (r.status !== 'active' || r.offline !== 'no' || !/^https?:\/\/[\w.-]+(:\d+)?\/?$/.test(r.url || '')) return [];
    // how many listeners the owner lets in through other programs than the receiver's own page; at 0 it is not for us
    const apps = r.ext_api === undefined ? +r.users_max || 0 : +r.ext_api || 0; if (!apps) return [];
    const gps = String(r.gps || '').match(/(-?[\d.]+)\s*,\s*(-?[\d.]+)/), top = +String(r.bands || '').split('-')[1] || 30e6;
    return [{ url: r.url, name: String(r.name || r.url).trim(), loc: String(r.loc || ''), antenna: String(r.antenna || ''), users: +r.users || 0, max: +r.users_max || 0,
      apps, free: Math.max(0, Math.min(apps, (+r.users_max || 0) - (+r.users || 0))), snr: +String(r.snr || '').split(',').pop() || 0, top: Math.round(top / 1000), lat: gps ? +gps[1] : null, lon: gps ? +gps[2] : null }];
  });
}
export function km(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(a)));
}

// ---- what is known to be where: [group, name, kHz, mode, band low, band high] ------------------------------------
const b = (name, lo, hi, f) => ['broadcast', name, f, 'am', lo, hi], h = (name, lo, hi, f, m) => ['amateur', name, f, m, lo, hi], one = (g, m) => (name, f, mode = m) => [g, name, f, mode];
const t = one('time signals', 'cw'), u = one('utility', 'usb'), x = one('numbers and oddities', 'usb');
export const KNOWN = [
  b('long wave', 148.5, 283.5, 198), b('medium wave', 526.5, 1606.5, 1008), b('120 m', 2300, 2495, 2400), b('90 m', 3200, 3400, 3300), b('75 m', 3900, 4000, 3950), b('60 m', 4750, 5060, 4900), b('49 m', 5900, 6200, 6070), b('41 m', 7200, 7450, 7300),
  b('31 m', 9400, 9900, 9650), b('25 m', 11600, 12100, 11800), b('22 m', 13570, 13870, 13700), b('19 m', 15100, 15800, 15400), b('16 m', 17480, 17900, 17700), b('15 m', 18900, 19020, 18950), b('13 m', 21450, 21850, 21600), b('11 m', 25670, 26100, 25800),
  h('160 m', 1810, 2000, 1840, 'lsb'), h('80 m', 3500, 3800, 3700, 'lsb'), h('60 m', 5351.5, 5366.5, 5357, 'usb'), h('40 m', 7000, 7200, 7100, 'lsb'), h('30 m', 10100, 10150, 10115, 'cw'), h('20 m', 14000, 14350, 14200, 'usb'), h('17 m', 18068, 18168, 18130, 'usb'), h('15 m', 21000, 21450, 21300, 'usb'), h('12 m', 24890, 24990, 24950, 'usb'), h('10 m', 28000, 29700, 28500, 'usb'),
  t('msf anthorn', 60), t('dcf77 mainflingen', 77.5), t('wwv 2.5', 2500, 'am'), t('chu 3.33', 3330, 'am'), t('rwm 4.996', 4996), t('wwv 5', 5000, 'am'), t('chu 7.85', 7850, 'am'), t('rwm 9.996', 9996), t('wwv 10', 10000, 'am'), t('chu 14.67', 14670, 'am'), t('rwm 14.996', 14996), t('wwv 15', 15000, 'am'), t('wwv 20', 20000, 'am'),
  u('shannon volmet', 5505), u('shanwick oceanic', 8879), u('dwd weather fax', 7878.1), u('navtex', 518), u('cb 19', 27185, 'am'),
  x('the buzzer uvb-76', 4625), x('the pip', 5448), x('the squeaky wheel', 5473), x('hfgcs 8.992', 8992), x('hfgcs 11.175', 11175), x('e11 oblique', 5737),
].map(([group, name, f, mode, lo, hi]) => ({ group, name, f, mode, lo, hi }));

// ---- one receiver, one listener ----------------------------------------------------------------------------------
/** `want` is read live: {mode, khz, width, agc, gain, zoom, speed, db}. `on`: status(text), ready(info), sound(frame, rate), wave(frame, start, span), labels(list), end(text, again) */
export function connect(url, want, on, Socket = globalThis.WebSocket) {
  const base = url.replace(/^http/, 'ws').replace(/\/+$/, '') + '/kiwi/' + Date.now() + '/', st = { i: 0, p: 0 };   // /kiwi/ is what the receiver's own page uses; newer firmware answers no other
  let snd, wf, rate = 0, info = { bw: 30000, zmax: 14, off: 0 }, got = Date.now(), over = false, begun = false, cf = 0, zoom = -1, speed = 0, calls = 0;
  const say = (w, t) => { if (w?.readyState === 1) w.send(t); };
  const end = (text, again = true) => { if (over) return; over = true; clearInterval(beat); clearInterval(watch); snd?.close(); wf?.close(); on.end?.(text, again); };
  const labels = () => { const s = span(info.bw, zoom), mid = cf + info.off; say(snd, `SET MARKER db=${want.db || 0} min=${Math.max(0, mid - s / 2).toFixed(3)} max=${(mid + s / 2).toFixed(3)} zoom=${zoom} width=1024 eibi_types_mask=0xffffffff filter_tod=1 anti_clutter=1`); };
  const view = () => {
    if (!wf || wf.readyState !== 1) return;
    const c = centre(want.khz, info.bw, want.zoom, info.off), s = span(info.bw, want.zoom);
    if (speed !== (want.speed || 4)) say(wf, 'SET wf_speed=' + (speed = want.speed || 4));
    if (zoom === want.zoom && Math.abs(c - cf) < s * 0.03) return;   // the picture follows the dial
    zoom = want.zoom; cf = c; say(wf, `SET zoom=${zoom} cf=${cf.toFixed(3)}`); labels();
  };
  const tune = () => { say(snd, tuneCmd(want.mode, want.khz, want.width, info.off)); say(snd, agcCmd(want.agc, want.gain)); view(); };
  const waterfall = () => {
    wf = new Socket(base + 'W/F'); wf.binaryType = 'arraybuffer';
    const ask = () => { zoom = -1; speed = 0; view(); for (const c of ['SET maxdb=0 mindb=-100', 'SET wf_comp=0', 'SET keepalive']) say(wf, c); };
    wf.onopen = () => { say(wf, 'SET auth t=kiwi p=#'); ask(); };
    // the picture's line drops on some receivers while the sound is still being set up: call again, a few times
    wf.onclose = () => { if (!over && calls++ < 6) setTimeout(() => { if (!over) waterfall(); }, rate ? 1500 : 4000); };
    wf.onmessage = (e) => {
      const u8 = new Uint8Array(e.data), kind = String.fromCharCode(u8[0], u8[1], u8[2]);
      if (kind === 'W/F') { const f = parseWf(u8); if (f) on.wave?.(f, wfStart(f.xBin, info.bw, info.zmax, info.off), span(info.bw, f.zoom)); return; }
      const m = parseMsg(new TextDecoder().decode(u8.subarray(4)));
      if ('wf_setup' in m) ask();
      if (+m.too_busy) on.status?.('no free waterfall here; the sound goes on');
    };
  };
  const message = (m) => {
    if ('too_busy' in m && +m.too_busy) return end(`the ${m.too_busy} places this receiver has for apps are taken`);
    if ('too_busy' in m) return end('this receiver only takes listeners on its own page', false);
    if ('badp' in m && +m.badp) return end(+m.badp === 1 ? 'this receiver asks for a password' : +m.badp === 5 ? 'this receiver allows one connection per address' : +m.badp === 3 ? 'this receiver does not accept connections from here' : 'this receiver is not ready', ![1, 3, 5].includes(+m.badp));
    if ('down' in m) return end('this receiver is down');
    if ('redirect' in m) return end('this receiver sends its listeners elsewhere: ' + m.redirect);
    if ('inactivity_timeout' in m) return end(`this receiver ended the session after ${m.inactivity_timeout} minutes without a touch`, false);
    if ('ip_limit' in m) return end(`the daily time limit of this receiver is used up (${String(m.ip_limit).split(',')[0]} minutes)`, false);
    if ('freq_offset' in m) info.off = +m.freq_offset || 0;
    if ('bandwidth' in m) info.bw = +m.bandwidth / 1000 || info.bw;
    if ('zoom_max' in m) info.zmax = +m.zoom_max || info.zmax;
    if ('load_cfg' in m) { try { const c = JSON.parse(m.load_cfg); if (+c.inactivity_timeout_mins) on.status?.(`this receiver stops after ${c.inactivity_timeout_mins} minutes without a touch`); } catch { /* not needed */ } }
    if ('sample_rate' in m && !begun) {
      begun = true; on.ready?.(info);
      for (const c of ['SET squelch=0 max=0', 'SET genattn=0', 'SET gen=0 mix=-1', `SET ident_user=${CALLSIGN}`, 'SET compression=1']) say(snd, c);
      // the settings that follow can take half a minute on a slow line and the receiver does not wait that long, so the answer goes out now
      rate = Math.round(+m.sample_rate / 250) * 250; got = Date.now() + 25000; say(snd, `SET AR OK in=${rate} out=48000`);
      tune(); say(snd, 'SET keepalive');
    }
    if ('audio_rate' in m && +m.audio_rate !== rate) { rate = +m.audio_rate; got = Date.now(); say(snd, `SET AR OK in=${rate} out=48000`); }
    if ('mkr' in m) { try { on.labels?.(JSON.parse(m.mkr).slice(1).filter((x) => +x.f && x.i).map((x) => ({ f: +x.f, name: dec(String(x.i)) }))); } catch { /* labels are a nicety */ } }
  };
  snd = new Socket(base + 'SND'); snd.binaryType = 'arraybuffer';
  waterfall();   // both at once, as the receiver's page does; opened later, some receivers hang up
  snd.onopen = () => say(snd, 'SET auth t=kiwi p=#');
  snd.onerror = () => end('could not reach this receiver');
  snd.onclose = () => end('the receiver closed the line');
  snd.onmessage = (e) => {
    const u8 = new Uint8Array(e.data), kind = String.fromCharCode(u8[0], u8[1], u8[2]);
    if (kind === 'MSG') return message(parseMsg(new TextDecoder().decode(u8.subarray(4))));
    if (kind !== 'SND' || !rate) return;
    const f = parseSnd(u8, st); if (!f) return; got = Date.now(); on.sound?.(f, rate);
  };
  const beat = setInterval(() => { say(snd, 'SET keepalive'); say(wf, 'SET keepalive'); }, 2000);
  const watch = setInterval(() => { if (Date.now() - got > (begun && rate ? 12000 : 40000)) end('no sound came from this receiver'); }, 1000);
  return { tune, labels, centre() { zoom = -1; view(); }, info: () => info, close() { over = true; clearInterval(beat); clearInterval(watch); snd.onclose = snd.onerror = null; snd.close(); wf?.close(); } };
}
