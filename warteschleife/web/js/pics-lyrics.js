// What the lyric pictures share: the words of now, the faces, fitting. The pictures are in pics-sung.js. Nothing here keeps or logs words.
import { Visuals, VISUALS, GROUPS } from './visuals.js';
import { D, ask, song } from './app.js';
import { ear } from './sound.js';
import * as L from './lyrics.js';

const MONO = 'ui-monospace, Menlo, monospace';
// faces out of the owner's own font library (fonts/words, not free to hand on: a public build goes without them and uses the plain one)
const FACES = [], salt = Math.random() * 1e9; let asked = false;
const CURSIVE = new Set([1, 11, 12, 34, 37, 42, 44]);
export function face(key) {
  if (!asked) { asked = true; for (let i = 0; i < 64; i++) { const name = 'words' + i; new FontFace(name, `url(fonts/words/${String(i).padStart(2, '0')}.woff2)`, { weight: '100 900' }).load().then((f) => { document.fonts.add(f); FACES.push(name); }, () => {}); } }
  let h = salt | 0; for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; return FACES.length ? `${FACES[(h >>> 0) % FACES.length]}, ${MONO}` : MONO;
}
// written letters are not made for capitals
export const big = (text, f) => (CURSIVE.has(+f.match(/^words(\d+)/)?.[1]) ? text : text.toUpperCase());
/** `lead`: seconds a picture needs until its words can be read */
export function words(v, lead = 0.06) {
  const s = song(); if (s && L.now.id !== s.id) L.follow(s, ask);
  const m = s && L.now.id === s.id ? L.moment(L.now, ear() + lead, s.ms / 1000) : null;
  // in the intro and between lines there are no words: the line to come (or the last one) stands there unlit, so no picture goes black
  const gap = m && !m.words.length && (m.next || m.prev);
  if (gap) return { ...m, text: gap, words: gap.split(' ').filter(Boolean), shown: 0, key: 'gap' + m.i + gap, own: true, guess: !L.now.synced };
  if (m) return { ...m, key: m.i + m.text, own: true, guess: !L.now.synced };
  const text = s ? `${s.t} ${s.a || ''}`.trim() : 'nothing is playing', list = text.split(/\s+/), b = Math.floor((v.t * (v.beat || 120)) / 60);
  return { i: -1, text, words: list, shown: 1 + (b % list.length), prev: '', next: '', key: text, own: false, none: s && !L.now.loading };
}
export function quiet(v, ctx, w) { if (!w.none && !w.guess) return; ctx.fillStyle = v.col(0.9, 0.5); ctx.globalAlpha = 0.6; ctx.font = `${12 * v.d}px ${MONO}`; ctx.textAlign = 'center'; ctx.fillText(w.guess ? 'these words came without times, the place is a guess' : 'no lyrics for this song', v.w / 2, v.h - 18 * v.d); ctx.globalAlpha = 1; }
export const fit = (ctx, text, width, max, f) => { ctx.font = `700 100px ${f}`; const m = ctx.measureText(text), size = Math.min(max, (100 * width) / Math.max(1, m.width), (100 * max) / Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)); ctx.font = `700 ${size}px ${f}`; return size; };
export function start(ctx) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; }

// another picture to run beneath the words (the chosen one, never a lyric picture); words over in pics-sung.js bends it
export function beneath(v, s) {
  const chosen = D().set.lyrics?.under, name = VISUALS.includes(chosen) && GROUPS[chosen] !== 'lyrics' ? chosen : VISUALS.find((n) => GROUPS[n] !== 'lyrics');
  if (!s.under) { s.under = new Visuals(document.createElement('canvas')); s.under.ro.disconnect(); }
  const u = s.under;
  u.palette(D().set.palette || 'orange');
  if (u.el.width !== v.el.width || u.el.height !== v.el.height) { u.el.width = v.el.width; u.el.height = v.el.height; }
  if (u.name !== name) u.s = {};
  Object.assign(u, { name, w: v.w, h: v.h, d: v.d, b: v.b, wl: v.wl, wr: v.wr, l: v.l, r: v.r, pl: v.pl, pr: v.pr, beat: v.beat, t: v.t, rest: v.rest, isCalm: v.isCalm, live: v.live, table: v.table, low: v.low, mid: v.mid, high: v.high, level: v.level, hit: v.hit, four: v.four, kick: v.kick, walk: v.walk });
  u.paint(v.dt); return u.el;
}
