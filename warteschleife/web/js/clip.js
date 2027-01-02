// The music video of the song as a picture. No video for a song: the last normal picture plays instead.
// "video under" lays that normal picture over the video.
import { Visuals, register, tones, canMix, VISUALS } from './visuals.js';
import { tempo, ear } from './sound.js';
import { ask, D, S, song, save } from './app.js';
import { clipSpot } from './core.js';

const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
const found = new Map();   // song id -> the helper's answer
let id = null, clip = null, line = '', last = 'bars', under = null;
video.onerror = () => { if (!clip) return; found.delete(id); clip = null; line = 'the video stopped'; };
setInterval(() => { const n = D?.()?.set?.visual; if (canMix(n)) last = n; }, 500);

function look(s) {
  id = s.id; clip = null; video.removeAttribute('src'); video.load(); line = 'looking for the video';
  const got = found.get(s.id) || ask('load.clip', { artist: s.a || '', title: s.t || '', secs: (s.ms || 0) / 1000 });
  found.set(s.id, got);
  Promise.resolve(got).then((r) => {
    if (id !== s.id) return;
    if (r.none) { line = 'no music video for this song'; return; }
    clip = r; line = ''; video.src = r.url; video.loop = !r.same;
  }, (e) => { found.delete(s.id); if (id === s.id) line = /403|yt-dlp/.test(e.message) ? 'the video could not be fetched' : e.message; });
}
/** where in the video the song begins, set by hand for a video with an intro; kept per song */
export const offset = () => D().set.clipAt?.[song()?.id] || 0;
export function nudge(d) { const s = song(); if (!s) return; const all = D().set.clipAt ||= {}, v = d ? +(offset() + d).toFixed(2) : 0; if (v) all[s.id] = v; else delete all[s.id]; save(); }
/** the video runs beside the song, at what the ear hears now. A video with another cut in the middle can only be near */
function step() {
  if (!clip || video.readyState < 1) return;
  if (!S.playing) return video.paused || video.pause();
  if (video.seeking || !(video.duration > 0)) return;
  const to = clipSpot(ear(), offset(), video.duration, !clip.same);
  if (to === null) { if (!video.paused) video.pause(); if (ear() + offset() < 0 && video.currentTime > 0.1) video.currentTime = 0; return; }
  if (video.paused) video.play().catch(() => {});
  // a jump in a stream takes a moment to load, so a small difference is run in, not jumped over
  const d = to - video.currentTime; if (Math.abs(d) > 3) video.currentTime = to; video.playbackRate = tempo.v * (Math.abs(d) > 0.04 && Math.abs(d) <= 3 ? 1 + Math.max(-0.3, Math.min(0.3, d * 0.4)) : 1);
}
function normal(v) {
  if (!under) { under = new Visuals(document.createElement('canvas')); under.ro.disconnect(); }
  const u = under, name = canMix(last) ? last : VISUALS[0];
  u.palette(D().set.palette || 'orange');
  if (u.el.width !== v.el.width || u.el.height !== v.el.height) { u.el.width = v.el.width; u.el.height = v.el.height; }
  if (u.name !== name) u.s = {};
  for (const k of ['w', 'h', 'd', 'b', 'wl', 'wr', 'l', 'r', 'pl', 'pr', 'beat', 't', 'rest', 'isCalm', 'live', 'low', 'mid', 'high', 'level', 'hit', 'four', 'kick', 'walk']) u[k] = v[k];
  u.name = name; u.paint(v.dt); return u.el;
}
function paint(v, ctx, over) {
  const s = song();
  if (s && s.id !== id) look(s);
  step();
  const ready = clip && video.readyState >= 2 && video.videoWidth;
  v.clear();
  if (ready) {
    const k = Math.min(v.w / video.videoWidth, v.h / video.videoHeight), w = video.videoWidth * k, h = video.videoHeight * k;
    ctx.drawImage(video, (v.w - w) / 2, (v.h - h) / 2, w, h);
  }
  if (!ready || over) {
    const u = normal(v);
    ctx.save(); if (ready) { ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.7; }
    ctx.drawImage(u, 0, 0, u.width, u.height, 0, 0, v.w, v.h); ctx.restore();
  }
  if (!ready && line) v.text(line, v.w / 2, v.h - 14 * v.d, tones().DIM, 'center', 11);
}
for (const [name, info, over] of [['music video', 'the video of the song, or your last picture when there is none', false], ['video under', 'the music video with your last picture over it', true]]) {
  const draw = (v, s, ctx) => paint(v, ctx, over);
  draw.enter = () => {}; draw.leave = () => video.pause();
  register(name, info, draw, 'video');
}
export const state = () => ({ line, ready: video.readyState, t: video.currentTime, same: clip?.same, off: offset(), under: last });
