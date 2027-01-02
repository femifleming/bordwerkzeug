// Films. The picture plays muted in a <video>; its sound comes from the helper in short wav pieces that are laid end to
// end on the app's own bus, so the eq, the meters and the pictures hear it and the sound can be shifted against the picture.
// Stream addresses are the exception: they keep their own sound.
import { el, clear, toast, row } from './fx.js';
import { ask, D, S, save, menu, clock, go, on } from './app.js';
import { ctx, claim, attach, mediaUrl } from './sound.js';
import { style } from './ui.js';
import * as sub from './films-subs.js';

export const VIDEO = /\.(mkv|mp4|m4v|mov|webm|avi|wmv|flv|mpg|mpeg|ts|m2ts|mts|vob|ogv|3gp|divx)$/i, SUBS = /\.(srt|vtt|sub|ass|ssa)$/i;
const set = () => (D().set.films ||= { recent: [], vol: 1, lang: 'en', key: '', look: { font: 'var(--sans)', size: 1, colour: '#ffffff', edge: 'outline', back: 'none', pos: 6, own: false } });
const name = (p) => decodeURIComponent(p.split(/[?#]/)[0].split('/').filter(Boolean).pop() || p);
const fresh = () => ({ rate: 1, delay: 0, subDelay: 0, aspect: null, crop: null, zoom: 1, eq: { brightness: 1, contrast: 1, saturation: 1, hue: 0 }, deint: false, burn: null });

/** what is open: {path, url, info, from, kind: 'direct'|'hls'|'mp4'|'stream', track, subs, sub, ab, dur, ...the settings} */
export let film = null;
export let video = null;
let page, stage, box, lines, bar, panelL, panelR, gain, list = [], opening = 0, jass = null, cues = [], shown = '';

export const T = () => (film ? (video.currentTime || 0) + film.from : 0);
const dur = () => film?.dur || (Number.isFinite(video?.duration) ? video.duration + film.from : 0);

// ---- sound: pieces of 8 seconds, scheduled a few seconds ahead
const nodes = new Set(); let next = null, due = 0, fetching = 0, turn = 0;
function hush() { turn++; fetching = 0; next = null; for (const n of nodes) try { n.stop(); } catch {} nodes.clear(); }
async function pump() {
  if (!film || film.kind === 'stream' || film.track < 0 || video.paused || video.seeking || video.readyState < 3) return;
  const r = film.rate, t = T() - film.delay;
  if (next !== null && !fetching && Math.abs(ctx.currentTime + (next - t) / r - due) > 0.15) hush();   // the picture and the sound have come apart
  if (fetching) return;
  if (next === null) { next = Math.max(0, t); due = ctx.currentTime + (next - t) / r; }
  if (due - ctx.currentTime > 4 || (film.dur && next >= film.dur - 0.05)) return;
  const mine = turn, from = next; fetching = 1;
  try {
    const { url } = await ask('film.sound', { path: film.path, track: film.track, from, len: 8, rate: r });
    const data = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    if (mine !== turn) return;
    let when = ctx.currentTime + (from - (T() - film.delay)) / r;
    if (Math.abs(when - due) < 0.05) when = due;   // end to end, unless the clocks disagree
    const n = ctx.createBufferSource(); n.buffer = data; n.connect(gain);
    const late = Math.max(0, ctx.currentTime - when); if (late < data.duration) n.start(when + late, late);
    nodes.add(n); n.onended = () => nodes.delete(n);
    due = when + data.duration; next = from + (data.duration || 8) * r; if (data.duration * r < 7.5) next = film.dur || 1e9;
  } catch (e) { if (mine === turn) { toast('no sound: ' + e.message); film.track = -1; } } finally { if (mine === turn) fetching = 0; }
}
export const volume = (v) => { set().vol = Math.max(0, Math.min(2, v)); gain.gain.value = set().mute ? 0 : set().vol; save(); toast('film volume ' + Math.round(set().vol * 100) + ' %'); };

// ---- opening
const codecs = { h264: 'video/mp4; codecs="avc1.640028"', hevc: 'video/mp4; codecs="hvc1.1.6.L93.B0"', vp9: 'video/webm; codecs="vp9"', vp8: 'video/webm; codecs="vp8"' };
/** can the file itself be given to the page? */
function direct(path, v) {
  const s = v.streams.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic); if (!s) return false;
  const mp4 = /\.(mp4|m4v|mov)$/i.test(path) && (s.codec_name === 'h264' || (s.codec_name === 'hevc' && s.codec_tag_string === 'hvc1'));
  return (mp4 || (/\.webm$/i.test(path) && /^vp[89]$/.test(s.codec_name))) && !!video.canPlayType(codecs[s.codec_name]);
}
const once = (e, ev) => new Promise((ok, no) => { const a = () => { e.removeEventListener('error', b); ok(); }, b = () => { e.removeEventListener(ev, a); no(new Error('the picture cannot be played')); }; e.addEventListener(ev, a, { once: true }); e.addEventListener('error', b, { once: true }); });
function newVideo() {
  const v = el('video', { playsinline: '' });
  v.addEventListener('playing', () => { claimFilm(); }); for (const e of ['pause', 'waiting', 'seeking', 'ratechange']) v.addEventListener(e, hush);
  v.addEventListener('ended', () => { if (film?.kind !== 'hls' || T() >= dur() - 1.5) { keep(true); step(1); } });
  v.addEventListener('play', icons); v.addEventListener('pause', () => { icons(); keep(); }); v.addEventListener('loadedmetadata', layout); v.addEventListener('resize', layout);
  return v;
}
const claimFilm = () => claim('film', () => { video?.pause(); hush(); });
/** puts the picture at film time t: the source (again), then the place in it */
async function load(t, playing) {
  stage?.querySelector('.fl-ask')?.remove();
  const mine = ++opening, f = film; hush(); video.pause();
  let url, from = 0, kind = 'direct';
  if (direct(f.path, f.info) && !f.deint && f.burn === null) url = mediaUrl(f.path);
  else { stage.classList.add('busy'); try { ({ url, from, kind } = await ask('film.open', { path: f.path, from: t, deinterlace: f.deint, burn: f.burn })); } catch (e) { if (mine !== opening || e.message === 'stopped') return; throw e; } finally { if (mine === opening) stage.classList.remove('busy'); } }
  if (mine !== opening || f !== film) return;
  f.from = from; f.kind = kind; video.muted = true; video.src = url; video.preservesPitch = true;
  await once(video, 'loadedmetadata'); if (mine !== opening) return;
  video.currentTime = Math.max(0, t - from); video.playbackRate = f.rate; layout(); if (jass) jass.timeOffset = f.from - f.subDelay;
  if (playing) await video.play().catch((e) => { if (e.name !== 'AbortError') throw e; });
}
/** remembers where this film was left */
function keep(done) {
  if (!film || film.kind === 'stream' || !film.ready) return;
  const r = set().recent = set().recent.filter((x) => x.path !== film.path), t = done || T() > dur() - 20 ? 0 : T();
  r.unshift({ path: film.path, t: Math.round(t), d: Math.round(dur()) }); r.length = Math.min(r.length, 30); if (!t && T() > dur() - 20 && dur()) (set().seen ||= {})[film.path] = 1; save();
}
function shut() { keep(); hush(); unsub(); opening++; if (film && film.kind !== 'direct' && film.kind !== 'stream') ask('film.stop').catch(() => {}); if (video) { video.pause(); video.removeAttribute('src'); video.load(); } film = null; }
export async function open(path, { at, playing = true } = {}) {
  shut(); claimFilm();
  if (!list.includes(path)) list.push(path);
  const info = await ask('film.probe', { path });
  video.replaceWith((video = newVideo()));
  const v = info.streams, audio = v.filter((s) => s.codec_type === 'audio'), lang = set().lang.split(',')[0];
  film = { ...fresh(), path, info, from: 0, kind: 'direct', dur: parseFloat(info.format.duration) || 0, audio, track: audio.length ? Math.max(0, audio.findIndex((s) => s.disposition?.default)) : -1, subs: [], sub: -1, ab: [] };
  // subtitle tracks: inside the film, then beside it
  for (const s of v.filter((x) => x.codec_type === 'subtitle')) film.subs.push({ name: [s.tags?.language, s.tags?.title, s.codec_name].filter(Boolean).join(' '), lang: s.tags?.language, index: s.index, codec: s.codec_name, picture: /pgs|dvd_sub|dvb_sub|xsub/.test(s.codec_name), def: s.disposition?.default });
  for (const p of info.sidecars) film.subs.push({ name: name(p), path: p });
  const was = set().recent.find((x) => x.path === path), t = at ?? (was?.t > 10 ? was.t : 0);
  side(); await load(t, playing); if (film?.path !== path) return;
  film.ready = true; keep(); title(); side();
  if (t > 10 && at === undefined) toast(`from ${clock(t)}. home starts over`);
  // which subtitles to show: a file beside the film, else the film's own in your language, else its default
  const i = [film.subs.findIndex((s) => s.path), film.subs.findIndex((s) => !s.picture && s.lang?.startsWith(lang)), film.subs.findIndex((s) => !s.picture && s.def)].find((x) => x >= 0);
  if (i !== undefined) await chooseSub(i).catch((e) => toast(e.message));
  else if (!film.subs.length && set().key) find(true);
}
/** a stream address: it keeps its own sound, which goes over the bus where WebKit allows it */
export async function openUrl(u) {
  if (!/^https?:\/\//i.test(u)) return toast('an address starting with http or https');
  shut(); claimFilm(); video.replaceWith((video = newVideo()));
  const hls = /\.m3u8($|\?)/i.test(u);
  film = { ...fresh(), path: u, info: { streams: [], format: {}, chapters: [] }, from: 0, kind: 'stream', dur: 0, audio: [], track: -1, subs: [], sub: -1, ab: [], ready: true };
  if (!hls) attach(video).gain.value = set().vol; else video.volume = Math.min(1, set().vol * (D().set.vol ?? 1) ** 2);
  video.src = hls ? u : '/proxy?url=' + encodeURIComponent(u); title(); side();
  await video.play().catch(() => toast('this address does not play here. vlc may open it.'));
}
export async function step(d) { const i = list.indexOf(film?.path) + d; if (i >= 0 && i < list.length) await open(list[i]).catch((e) => toast(e.message)); }

// ---- moving about
export function toggle() { if (!film) return choose(); claimFilm(); video.paused ? video.play() : video.pause(); }
export async function seek(t) {
  if (!film) return; t = Math.max(0, Math.min(dur() ? dur() - 0.2 : 1e9, t)); hush();
  const end = video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
  if (film.kind !== 'hls' || (t >= film.from && t < film.from + end - 0.5)) video.currentTime = t - film.from;
  else await load(t, !video.paused).catch((e) => toast(e.message));
  clearTimeout(seek.k); seek.k = setTimeout(keep, 800);
}
const jump = (d) => { seek(T() + d); toast(clock(Math.max(0, T() + d))); };
export function frame() { video.pause(); const s = film.info.streams.find((x) => x.codec_type === 'video'), [a, b] = (s?.avg_frame_rate || '25/1').split('/'); video.currentTime += b / a || 0.04; }
export const speed = (r) => { if (!film) return; film.rate = Math.max(0.25, Math.min(4, Math.round(r * 100) / 100)); video.playbackRate = film.rate; hush(); toast('speed ' + film.rate + ' ×'); side(); };
export function loop() {
  if (!film) return; const t = T(), ab = film.ab;
  if (ab.length === 0) { ab.push(t); toast('loop from ' + clock(t)); } else if (ab.length === 1 && t > ab[0] + 0.3) { ab.push(t); toast('loop to ' + clock(t)); seek(ab[0]); } else { film.ab = []; toast('loop off'); }
  side();
}
export function track(i) { film.track = i; hush(); side(); }
export const delay = (d) => { film.delay = Math.round((film.delay + d) * 1000) / 1000; hush(); toast(`sound ${Math.round(film.delay * 1000)} ms`); side(); };
export const subDelay = (d) => { film.subDelay = Math.round((film.subDelay + d) * 1000) / 1000; if (jass) jass.timeOffset = film.from - film.subDelay; shown = null; toast(`subtitles ${Math.round(film.subDelay * 1000)} ms`); side(); };

// ---- subtitles
function unsub() { jass?.destroy(); jass = null; cues = []; shown = ''; if (lines) clear(lines); }
let jassScript = null;
const script = () => (jassScript ||= new Promise((ok, no) => document.head.append(el('script', { src: '/vendor/jassub/jassub.umd.js', onload: ok, onerror: no }))));
async function styled(text) {
  await script();
  const fonts = (await ask('sub.fonts', { path: film.path }).catch(() => [])).map((b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
  const dir = '/vendor/jassub/';
  jass = new window.JASSUB({ video, subContent: text, workerUrl: dir + 'jassub-worker.js', wasmUrl: dir + 'jassub-worker.wasm', modernWasmUrl: dir + 'jassub-worker-modern.wasm', fallbackFont: 'liberation sans', availableFonts: { 'liberation sans': dir + 'default.woff2' }, fonts, timeOffset: film.from - film.subDelay });
  jass.addEventListener?.('error', (e) => toast('styled subtitles: ' + (e.message || e.error)));
}
async function setText(text, kind) {
  unsub(); const f = film;
  if (/^(ass|ssa)$/.test(kind) && !set().look.own) { await styled(text); if (f !== film) unsub(); }
  else { const v = film.info.streams.find((x) => x.codec_type === 'video'), [a, b] = (v?.avg_frame_rate || '25/1').split('/'); cues = sub.parse(text, a / b || 25); if (!cues.length) throw new Error('no lines found in these subtitles'); }
}
/** shows track i of film.subs; -1 is none */
export async function chooseSub(i) {
  const s = film.subs[i], burnt = film.burn;
  film.sub = s ? i : -1; unsub(); film.burn = s?.picture ? s.index : null;
  if (burnt !== film.burn) await load(T(), !video.paused);   // picture subtitles are drawn into the picture by the helper
  if (s && !s.picture) {
    const got = s.text ? s : s.path ? await ask('sub.read', { path: s.path }) : await ask('sub.extract', { path: film.path, index: s.index, codec: s.codec });
    if (film.subs[film.sub] === s) await setText(got.text, got.kind);
  }
  side();
}
export async function addSub(x) { if (!film) return toast('open a film first'); film.subs.push(x); await chooseSub(film.subs.length - 1).catch((e) => toast(e.message)); }
async function find(quiet, query) {
  if (!film || film.kind === 'stream') return toast('open a film file first');
  if (!set().key) return toast('for look-up enter your own free key: subtitles, look-up key. or get files at opensubtitles.com');
  const path = film.path;
  try {
    const r = await ask('sub.search', { path, lang: set().lang, key: set().key, query });
    if (film?.path !== path) return;
    if (!r.found.length) return toast(`nothing found for "${r.query}"`);
    const b = panelR.getBoundingClientRect();
    menu({ clientX: b.left - 380, clientY: b.top + 40 }, [`for "${r.query}"`, ...r.found.slice(0, 25).map((x) => [x.name.slice(0, 48), `${x.lang}${x.exact ? ' exact' : ''} ${x.downloads}`, async () => {
      try { const got = await ask('sub.get', { id: x.id, key: set().key }); await addSub({ name: x.lang + ' ' + x.name.slice(0, 30), text: got.text, kind: got.kind }); } catch (e) { toast(e.message); }
    }])]);
  } catch (e) { if (!quiet) toast(e.message); else toast('subtitle look-up: ' + e.message); }
}
function draw_lines() {
  if (!cues.length) return;
  const now = sub.at(cues, T() - film.subDelay).map((c) => c.t), k = now.join('\n\n');
  if (k === shown) return; shown = k;
  clear(lines).append(...now.map((t) => { const s = el('span'); sub.words(s, t); return el('div', {}, s); }));
}
const EDGES = { outline: '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 3px #000', shadow: '2px 2px 2px #000', none: 'none' };
const OWN = "'wsub-own', serif";
let own = null; // the listener's own font file, loaded once
function dress() {
  const l = set().look;
  if (l.file && !own) own = fetch(mediaUrl(l.file)).then((r) => r.arrayBuffer()).then((b) => new FontFace('wsub-own', b).load()).then((f) => { for (const x of [...document.fonts]) if (x.family.replace(/['"]/g, '') === 'wsub-own') document.fonts.delete(x); document.fonts.add(f); }).catch(() => toast('the font file could not be read'));
  lines.style.cssText = `--sf:${l.font};--sz:${l.size};--sc:${l.colour};--se:${EDGES[l.edge]};--sb:${l.back};bottom:${l.pos}%`;
}
const look = (k, v) => { set().look[k] = v; save(); dress(); shown = null; if (k === 'own' && film?.sub >= 0) chooseSub(film.sub); side(); };

// ---- the picture: shape, cut, zoom, colours
function layout() {
  if (!film || !video.videoWidth) return;
  const W = stage.clientWidth, H = stage.clientHeight, vr = film.aspect || video.videoWidth / video.videoHeight, cr = film.crop || vr;
  const bw = Math.min(W, H * cr), bh = bw / cr, vw = cr > vr ? bw : bh * vr, vh = cr > vr ? bw / vr : bh;
  box.style.cssText = `width:${bw}px;height:${bh}px;transform:scale(${film.zoom})`;
  video.style.cssText = `width:${vw}px;height:${vh}px;left:${(bw - vw) / 2}px;top:${(bh - vh) / 2}px`;
  const e = film.eq; box.style.filter = `brightness(${e.brightness}) contrast(${e.contrast}) saturate(${e.saturation}) hue-rotate(${e.hue}deg)`;
  jass?.resize();
}
export const shape = (k, v) => { film[k] = v; layout(); side(); };
export async function deinterlace() { if (!film || film.kind === 'stream') return; film.deint = !film.deint; toast('deinterlace ' + (film.deint ? 'on' : 'off')); await load(T(), !video.paused).catch((e) => toast(e.message)); side(); }
export async function snapshot() {
  if (!film || !video.videoWidth) return;
  const c = el('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; const g = c.getContext('2d');
  g.filter = box.style.filter; g.drawImage(video, 0, 0);
  try { const r = await ask('film.snapshot', { data: c.toDataURL('image/png'), name: name(film.path).replace(/\.\w+$/, '') + ' ' + clock(T()).replace(/:/g, '-') }); toast('saved in Pictures, warteschleife'); return r.path; } catch (e) { toast(e.message); }
}
export function full(yes = !document.body.classList.contains('full')) { document.body.classList.toggle('full', yes); ask('full', { on: yes }).catch(() => {}); }
export function info() {
  if (!film) return; const old = stage.querySelector('.fl-info'); if (old) return old.remove();
  const f = film.info.format, mb = (b) => (b ? (b / 1048576).toFixed(1) + ' MB' : '-'), kb = (b) => (b ? Math.round(b / 1000) + ' kbit/s' : '');
  const rows = [['name', name(film.path)], ['container', f.format_long_name || film.kind], ['length', clock(dur())], ['size', mb(+f.size)], ['bit rate', kb(+f.bit_rate)], ...Object.entries(f.tags || {}).slice(0, 6),
    ...film.info.streams.map((s) => [s.codec_type, [s.codec_name, s.profile, s.width && s.width + '×' + s.height, s.avg_frame_rate !== '0/0' && Math.round(eval_(s.avg_frame_rate) * 100) / 100 + ' fps', s.pix_fmt, s.sample_rate && s.sample_rate + ' Hz', s.channel_layout, s.tags?.language, kb(+s.bit_rate)].filter(Boolean).join(', ')]),
    ['playing as', { direct: 'the file itself', hls: 'prepared while playing', mp4: 'copied into mp4', stream: 'stream' }[film.kind]]];
  stage.append(el('div.fl-info', { onclick: (e) => e.currentTarget.remove() }, ...rows.map(([a, b]) => row(a, String(b)))));
}
const eval_ = (s) => { const [a, b] = String(s || '0/1').split('/'); return a / (b || 1); };

// ---- asking for a few words
function ask1(label, value, done) {
  stage?.querySelector('.fl-ask')?.remove();
  const i = el('input', { value, 'aria-label': label, spellcheck: 'false' }), x = el('button.fl-x', { text: '×', title: 'close', 'aria-label': 'close', onclick: () => b.remove() }), top = el('div.cap', { text: label, title: 'drag to move' }, x), b = el('div.fl-ask', {}, top, i);
  i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { b.remove(); done(i.value.trim()); } if (e.key === 'Escape') b.remove(); };
  // it goes away when the listener clicks elsewhere, and its caption moves it
  i.onblur = () => setTimeout(() => { if (!b.contains(document.activeElement) && !b.dragging) b.remove(); }, 200);
  top.onpointerdown = (e) => { if (e.target === x) return; e.preventDefault(); const r = b.getBoundingClientRect(), p = stage.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; b.dragging = true; top.setPointerCapture(e.pointerId);
    top.onpointermove = (m) => Object.assign(b.style, { left: Math.max(0, Math.min(p.width - r.width, m.clientX - p.left - dx)) + 'px', top: Math.max(0, Math.min(p.height - r.height, m.clientY - p.top - dy)) + 'px', right: 'auto', width: r.width + 'px' });
    top.onpointerup = () => { top.onpointermove = null; b.dragging = false; i.focus(); }; };
  stage.append(b); i.focus(); i.select();
}
async function choose(subtitles) {
  const got = await ask('choose', { kind: 'file', many: !subtitles, text: subtitles ? 'subtitles: srt, vtt, sub, ass' : 'films' });
  if (!got?.length) return;
  if (subtitles) return addSub({ name: name(got[0]), path: got[0] });
  take(got);
}
export function take(paths) {
  const films = paths.filter((p) => !SUBS.test(p)); list.push(...films.filter((p) => !list.includes(p)));
  if (films.length) open(films[0]).catch((e) => toast(e.message));
  for (const p of paths.filter((p) => SUBS.test(p))) addSub({ name: name(p), path: p });
}
async function drop(e) {
  e.preventDefault(); for (const f of e.dataTransfer.files) {
    if (SUBS.test(f.name)) await addSub({ name: f.name, text: sub.decode(new Uint8Array(await f.arrayBuffer())), kind: f.name.split('.').pop().toLowerCase() });
    else if (VIDEO.test(f.name)) toast('a dropped film cannot be read from here: use "open films"');   // the page is not told where a dropped file lives
  }
}

// ---- the sides
const ms = (s) => Math.round(s * 1000) + ' ms';
const pick = (e, head, values, now, fn) => menu(e, [head, ...values.map(([label, v]) => [label, v === now ? '●' : '', () => fn(v)])]);
const RATIOS = [['as it is', null], ['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1], ['16:10', 1.6], ['2.21:1', 2.21], ['2.35:1', 2.35], ['2.39:1', 2.39], ['5:4', 1.25]];
const rname = (r) => RATIOS.find((x) => x[1] === r)?.[0] || 'as it is';
function side() {
  if (!panelL) return; const s = set(), f = film, cap = (t) => el('div.cap', { text: t });
  clear(panelL).append(cap('open'), row('open films', 'o', () => choose()), row('open a stream', '⌘N', () => ask1('stream address', '', (u) => u && openUrl(u))),
    cap('list'), ...list.map((p) => row(name(p), '', () => open(p).catch((e) => toast(e.message)), { cls: p === f?.path ? 'on' : '', oncontext: (e) => menu(e, [['take out of the list', '', () => { list = list.filter((x) => x !== p); side(); }]]) })),
    cap('recent'), ...s.recent.slice(0, 12).map((x) => row(name(x.path), x.t ? clock(x.t) : '', () => open(x.path).catch((e) => toast(e.message)))),
    s.recent.length ? row('forget recent', '', () => { s.recent = []; save(); side(); }) : '');
  const L = s.look, l = (label, key, values) => row(label, values.find((x) => x[1] === L[key])?.[0] || '', (e) => pick(e, label, values, L[key], (v) => look(key, v)));
  clear(panelR).append(cap('sound'),
    row('track', f?.track >= 0 ? f.audio[f.track].tags?.language || String(f.track + 1) : 'none', (e) => f && pick(e, 'sound track', [...f.audio.map((a, i) => [[a.tags?.language, a.tags?.title, a.codec_name, a.channel_layout].filter(Boolean).join(' '), i]), ['none', -1]], f.track, track)),
    row('delay', ms(f?.delay || 0), (e) => f && menu(e, ['sound later or earlier', ['50 ms later', 'k', () => delay(0.05)], ['50 ms earlier', 'j', () => delay(-0.05)], ['none', '', () => delay(-f.delay)]])),
    row('volume', Math.round(s.vol * 100) + ' %', (e) => pick(e, 'film volume', [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => [v * 100 + ' %', v]), s.vol, (v) => { volume(v); side(); })),
    cap('subtitles'),
    row('track', f?.sub >= 0 ? f.subs[f.sub].name : 'off', (e) => f && pick(e, 'subtitles', [['off', -1], ...f.subs.map((x, i) => [x.name.slice(0, 40), i])], f.sub, (i) => chooseSub(i).catch((x) => toast(x.message)))),
    row('delay', ms(f?.subDelay || 0), (e) => f && menu(e, ['subtitles later or earlier', ['50 ms later', 'h', () => subDelay(0.05)], ['50 ms earlier', 'g', () => subDelay(-0.05)], ['none', '', () => subDelay(-f.subDelay)]])),
    row('add a file', '', () => f ? choose(true) : toast('open a film first')), row('find', s.lang, () => ask1('look up subtitles: title (empty: from the file)', '', (q) => find(false, q))),
    row('languages', s.lang, () => ask1('languages, like en,de,nl', s.lang, (v) => { s.lang = v.toLowerCase().replace(/[^a-z,-]/g, '') || 'en'; save(); side(); })),
    row('look-up key', s.key ? 'set' : 'none', () => ask1('your own OpenSubtitles api key', s.key, (v) => { s.key = v; save(); side(); })),
    row('get a key', 'site', () => ask('open', { url: 'https://www.opensubtitles.com/en/consumers' }).catch(() => {})),
    l('font', 'font', [['sans', 'var(--sans)'], ['mono', 'var(--mono)'], ['serif', 'Georgia, serif'], ['times', '"Times New Roman", Times, serif'], ['rounded', 'ui-rounded, sans-serif'], ...(L.file ? [[L.file.split('/').pop().replace(/\.\w+$/, '').toLowerCase(), OWN]] : [])]),
    row('font file', L.file ? 'chosen' : 'none', async () => { const p = (await ask('choose', { kind: 'file', text: 'a font for the subtitles: ttf, otf, woff' }))?.[0]; if (!p) return; if (!/\.(ttf|otf|woff2?)$/i.test(p)) return toast('not a font file'); L.file = p; own = null; look('font', OWN); }),
    l('size', 'size', [['small', 0.75], ['normal', 1], ['large', 1.35], ['huge', 1.8]]),
    l('colour', 'colour', [['white', '#ffffff'], ['yellow', '#ffe93b'], ['orange', '#ffa31a'], ['green', '#6dff7a'], ['blue', '#7fd0ff']]),
    l('edge', 'edge', [['outline', 'outline'], ['shadow', 'shadow'], ['none', 'none']]),
    l('behind', 'back', [['nothing', 'none'], ['shaded', 'rgba(0,0,0,0.55)'], ['black', '#000000']]),
    l('height', 'pos', [['bottom', 6], ['higher', 16], ['middle', 45], ['top', 86]]),
    l('ass styles', 'own', [['as made', false], ['your own', true]]),
    cap('picture'),
    row('aspect', rname(f?.aspect ?? null), (e) => f && pick(e, 'aspect', RATIOS, f.aspect, (v) => shape('aspect', v))),
    row('crop', rname(f?.crop ?? null), (e) => f && pick(e, 'crop', RATIOS, f.crop, (v) => shape('crop', v))),
    row('zoom', (f?.zoom || 1) + ' ×', (e) => f && pick(e, 'zoom', [1, 1.25, 1.5, 2, 3].map((v) => [v + ' ×', v]), f.zoom, (v) => shape('zoom', v))),
    ...['brightness', 'contrast', 'saturation', 'hue'].map((k) => el('label.fl-slide', {}, el('span', { text: k }), el('input', { type: 'range', min: k === 'hue' ? -180 : 0, max: k === 'hue' ? 180 : 2, step: k === 'hue' ? 1 : 0.05, value: f?.eq[k] ?? (k === 'hue' ? 0 : 1), oninput: (e) => { if (film) { film.eq[k] = +e.target.value; layout(); } } }))),
    row('deinterlace', f?.deint ? 'on' : 'off', deinterlace), row('snapshot', '⇧S', snapshot),
    cap('playing'),
    row('speed', (f?.rate || 1) + ' ×', (e) => f && pick(e, 'speed', [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((v) => [v + ' ×', v]), f.rate, speed)),
    row('chapters', String(f?.info.chapters.length || 0), (e) => f?.info.chapters.length && menu(e, ['chapters', ...f.info.chapters.map((c, i) => [c.tags?.title || 'chapter ' + (i + 1), clock(+c.start_time), () => seek(+c.start_time)])])),
    row('loop a to b', f?.ab.length === 2 ? 'on' : f?.ab.length ? 'a set' : 'off', loop), row('information', 'i', info),
    row('open in vlc', '', () => f && f.kind !== 'stream' ? ask('film.vlc', { path: f.path }).then(() => video.pause(), (e) => toast(e.message)) : toast('open a film file first')));
}

// ---- the middle
let tEl, dEl, fill, marks, keys;
function title() { bar?.querySelector('.fl-name') && (bar.querySelector('.fl-name').textContent = film ? name(film.path) : ''); }
function icons() { if (keys) keys.play.textContent = video.paused ? 'play' : 'pause'; stage?.classList.toggle('playing', !video.paused); }
function build(node) {
  style('films');
  video = newVideo(); box = el('div.fl-box', {}, video); lines = el('div.fl-lines'); gain = ctx.createGain(); attach(gain).gain.value = 1; gain.gain.value = set().mute ? 0 : set().vol;
  stage = el('div.fl-stage', { onclick: (e) => { if (e.target === video || e.target === stage) film && toggle(); }, ondblclick: (e) => { if (e.target === video || e.target === stage) full(); } }, box, lines,
    el('div.fl-empty', { text: 'open a film, or drop subtitles on one that is open' }), el('div.fl-busy', { text: 'preparing' }));
  const seekbar = el('div.fl-seek', { role: 'slider', 'aria-label': 'place in the film', tabindex: '0' }, (fill = el('i')), (marks = el('div')));
  const at = (e) => { const r = seekbar.getBoundingClientRect(); seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur()); };
  seekbar.addEventListener('pointerdown', (e) => { if (!film) return; at(e); const up = (u) => { at(u); removeEventListener('pointerup', up); }; addEventListener('pointerup', up); });
  const b = (text, fn) => el('button', { text, onclick: fn });
  keys = { play: b('play', toggle) };
  bar = el('div.fl-bar', {}, el('div.fl-name'), el('div.fl-time', {}, (tEl = el('span')), seekbar, (dEl = el('span'))),
    el('div.fl-keys', {}, b('previous', () => step(-1)), b('− 10 s', () => jump(-10)), b('frame', () => film && frame()), keys.play, b('full picture', () => full()), b('+ 10 s', () => jump(10)), b('next', () => step(1))));
  panelL = el('div.side'); panelR = el('div.side.flip');
  page = node; node.append(panelL, el('div.fl-mid', {}, stage, bar), panelR);
  node.addEventListener('dragover', (e) => e.preventDefault()); node.addEventListener('drop', drop);
  new ResizeObserver(layout).observe(stage); dress();
  let saved = 0, moved;
  node.addEventListener('pointermove', () => { node.classList.add('moving'); clearTimeout(moved); moved = setTimeout(() => node.classList.remove('moving'), 1800); });
  setInterval(() => {
    stage.classList.toggle('none', !film); if (!film) return;
    pump(); draw_lines();
    if (film.ab.length === 2 && T() >= film.ab[1]) seek(film.ab[0]);
    if (S.page !== 'films') return;
    const t = T(), d = dur(); tEl.textContent = clock(t); dEl.textContent = d ? clock(d) : 'live'; fill.style.width = d ? Math.min(100, (t / d) * 100) + '%' : '0';
    const want = film.info.chapters.map((c) => +c.start_time / d).join(); if (marks.dataset.k !== want) { marks.dataset.k = want; clear(marks).append(...film.info.chapters.map((c) => el('b', { style: `left:${(+c.start_time / d) * 100}%` }))); }
    if (!video.paused && Date.now() - saved > 10000) { saved = Date.now(); keep(); }
  }, 60);
}
const cycle = (a, now) => a[(a.indexOf(now) + 1) % a.length];
addEventListener('keydown', (e) => {
  if (S.page !== 'films' || !stage || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const k = e.key, l = k.toLowerCase();
  if ((e.metaKey && l === 'n') || (!e.metaKey && l === 'o')) { e.preventDefault(); return l === 'n' ? ask1('stream address', '', (u) => u && openUrl(u)) : choose(); }
  if (e.metaKey && k !== 'ArrowUp' && k !== 'ArrowDown') return;
  if (!film) return;
  const far = e.ctrlKey ? 60 : e.shiftKey ? 3 : 10;
  const act = {
    ' ': toggle, ArrowLeft: () => jump(-far), ArrowRight: () => jump(far), ArrowUp: () => volume(set().vol + 0.05), ArrowDown: () => volume(set().vol - 0.05), Home: () => seek(0),
    e: frame, '[': () => speed(film.rate - 0.1), ']': () => speed(film.rate + 0.1), '=': () => speed(1), f: () => full(), m: () => { set().mute = !set().mute; gain.gain.value = set().mute ? 0 : set().vol; if (film.kind === 'stream') video.muted = set().mute; save(); toast(set().mute ? 'muted' : 'sound on'); },
    n: () => step(1), p: () => step(-1), s: () => (e.shiftKey ? snapshot() : (video.pause(), seek(0))), l: loop, i: info, d: deinterlace,
    a: () => shape('aspect', cycle(RATIOS.map((x) => x[1]), film.aspect)), c: () => shape('crop', cycle(RATIOS.map((x) => x[1]), film.crop)), z: () => shape('zoom', cycle([1, 1.25, 1.5, 2], film.zoom)),
    b: () => film.audio.length && track((film.track + 1) % film.audio.length), v: () => chooseSub(film.sub + 1 >= film.subs.length ? -1 : film.sub + 1).catch((x) => toast(x.message)),
    j: () => delay(-0.05), k: () => delay(0.05), g: () => subDelay(-0.05), h: () => subDelay(0.05),
  }[k.length === 1 ? l : k];
  if (act) { e.preventDefault(); act(); }
});
on('cmd', (e) => { if (S.page === 'films' && e.name === 'full') full(document.body.classList.contains('full')); });

export function draw(node) {
  if (page !== node) build(node);
  side(); icons(); layout();
  if (S.arg?.open) { const p = [S.arg.open].flat(); S.arg = null; take(p); }
}
export const leave = () => { video?.pause(); hush(); keep(); };
export const boot = () => {};
