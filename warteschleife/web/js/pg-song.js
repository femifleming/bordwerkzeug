// One song, all of it: what its tags say, how it is stored, how it sounds as a picture, where it sits among the others.
import { S, D, ask, go, song, clock, playList, songMenu, foot } from './app.js';
import { $, el, clear, toast, motion, row, scramble, rise, spaced } from './fx.js';
import { style } from './ui.js';
import { artImg } from './sound.js';
import { hooks } from './pages.js';
import { links, similar } from './onair.js';
let at = null, run = 0;
export function boot() { hooks.songMenu.push((l) => (l.length === 1 ? [['go deep', '', () => go('song', true, l[0].id)]] : [])); }
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const day = (s) => (s ? new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toLowerCase() : null);
/** the wave opens from the middle to both sides; under it the spectrum, low sounds at the bottom */
function paint(c, p, my) {
  const g = c.getContext('2d'), w = bytes(p.wave), s = bytes(p.spec), css = getComputedStyle(document.body), ink = css.getPropertyValue('--ink').trim(), hot = css.getPropertyValue('--orange').trim();
  c.width = p.wide; c.height = 600; g.setTransform(1, 0, 0, 2, 0, 0); g.imageSmoothingQuality = 'high'; const pic = document.createElement('canvas'); pic.width = p.across; pic.height = p.bands; const q = pic.getContext('2d'); q.fillStyle = ink;
  for (let x = 0; x < p.across; x++) for (let b = 0; b < p.bands; b++) { q.globalAlpha = (s[x * p.bands + b] / 255) ** 1.8 * .85; q.fillRect(x, p.bands - 1 - b, 1, 1); }
  const t0 = performance.now(), one = () => {
    if (my !== run) return; const k = motion() ? Math.min(1, (performance.now() - t0) / 900) : 1, e = 1 - (1 - k) ** 3, half = p.wide / 2 * e, a = Math.floor(p.wide / 2 - half), z = Math.ceil(p.wide / 2 + half); g.clearRect(0, 0, c.width, 300);
    for (let x = a; x < z; x++) { const h = [0, 1, 2].map((b) => w[x * 3 + b] / 255 * 70 * e); g.fillStyle = ink; g.globalAlpha = .35; g.fillRect(x, 75 - h[0], 1, h[0] * 2); g.globalAlpha = .8; g.fillRect(x, 75 - h[1] * .7, 1, h[1] * 1.4); g.globalAlpha = 1; g.fillStyle = hot; g.fillRect(x, 75 - h[2] * .4, 1, h[2] * .8); }
    g.globalAlpha = 1; if (z > a) g.drawImage(pic, a / p.wide * p.across, 0, (z - a) / p.wide * p.across, p.bands, a, 160, z - a, 140); if (k < 1) requestAnimationFrame(one);
  }; one();
}
/** the line where the song is now, through the wave and the spectrum; a click on them goes there */
function follow(box, s, my) {
  const line = box.lastChild, long = s.ms / 1000, mine = () => song()?.id === s.id;
  box.onclick = (e) => { if (!mine()) return playList([s.id], s.t); const b = box.getBoundingClientRect(); S.t = Math.max(0, Math.min(long - 1, (e.clientX - b.left) / b.width * long)); ask('seek', { t: S.t }); };
  const step = () => { if (my !== run || !box.isConnected) return; const k = long ? Math.min(1, S.t / long) : 0; line.hidden = !mine(); if (!line.hidden) { box.style.setProperty('--at', k); line.firstChild.textContent = clock(S.t); } requestAnimationFrame(step); }; step();
}
const near = (s) => { const l = S.songs.filter((x) => x.id !== s.id), d = (x) => Math.abs((x.bpm || 0) - s.bpm); return { tempo: s.bpm ? [...l].filter((x) => x.bpm).sort((a, b) => d(a) - d(b)).slice(0, 5) : [], genre: s.g ? l.filter((x) => x.g === s.g).sort((a, b) => d(a) - d(b)).slice(0, 5) : [] }; };
export function onSong() { if (S.page === 'song' && !S.arg) draw($('#pg-song'), true); }
export function leave() { run++; at = null; }
export async function draw(node, fresh) {
  style('workshop'); const s = S.byId.get(S.arg) || song(); if (!s) return void clear(node).append(el('div.empty', { text: 'play a song, or right click one and choose go deep' }));
  if (at === s.id && !fresh) return; at = s.id; const my = ++run;
  const title = el('h1.title', { text: s.t }), left = el('div'), right = el('div'), raw = el('div.raw'), pic = el('canvas', { height: 300, role: 'img', 'aria-label': 'the whole song as a wave and a spectrum' }), cap = el('div.by', { text: 'listening to the whole song' }), art = artImg(s), where = el('div.where', {}, pic, el('i', {}, el('b')));
  const alike = el('div', {}, el('div.head', { text: 'similar artists' })); similar(ask, s.a || '').then((l) => { if (my === run) alike.append(...(l.length ? l.map((a) => { const own = S.songs.find((x) => x.a?.toLowerCase() === a.toLowerCase()); return row(a, own ? 'yours' : 'bandcamp', () => (own ? go('song', true, own.id) : ask('open', { url: links(a, '')[0][1] }))); }) : [row('none known', '')])); }, () => my === run && alike.append(row('no answer', '')));
  const lists = S.lists.filter((l) => l.ids.includes(s.id)).map((l) => l.name), n = near(s);
  left.append(...[['album', s.al], ['album artist', s.aa], ['genre', s.g], ['year', s.y], ['label', s.label], ['tempo', s.bpm], ['vibe', s.vibe]].filter((x) => x[1]).map((x) => row(x[0], String(x[1]))));
  right.append(...[['length', clock(s.ms / 1000)], ['plays', s.p], ['skips', s.sk], ['last played', day(s.lp)], ['added', day(s.ad)], ['playlists', lists.join(', ')]].filter((x) => x[1]).map((x) => row(x[0], String(x[1]))));
  const next = (name, l) => el('div', {}, el('div.head', { text: name }), ...l.map((x) => row(x.t, `${x.a}${x.bpm ? ' ' + x.bpm : ''}`, () => go('song', true, x.id), { oncontext: (e) => songMenu(e, [x.id]) })));
  clear(node).append(el('div.stage', {}, title, el('div.by', { text: s.a }), where, cap, el('div.acts', {}, el('button.tab', { text: 'play', onclick: () => playList([s.id], s.t) }), s.path ? el('button.tab', { text: 'edit tags', onclick: () => go('tags', true, [s.path]) }) : null),
    el('div.wings', {}, left, el('div', {}, art), right), el('div.wings', {}, next('same tempo', n.tempo), alike, next('same genre', n.genre)), raw)); foot();
  follow(where, s, my);
  if (fresh) { scramble(title, s.t, { force: true }); rise([...left.children]); rise([...right.children]); }
  if (!s.path) { cap.textContent = 'this song has no file on this computer'; return; }
  try {
    const d = await ask('tags.deep', { path: s.path }); if (my !== run) return;
    const more = [['kind', d.kind], ['bit rate', d.kbps ? d.kbps + ' kbps' : ''], ['sample rate', d.rate ? spaced(d.rate) + ' hz' : ''], ['bits', d.bits], ['channels', d.ch], ['size', (d.size / 1e6).toFixed(1) + ' mb'], ['changed', day(d.at)], ['tags', d.tagged.join(', ')], ['covers', d.covers.map((c) => `${c.w || '?'}×${c.h || '?'}`).join(', ')]].filter((x) => x[1]).map((x) => row(x[0], String(x[1]))); right.append(...more);
    raw.append(...d.raw.flatMap((r) => [el('span', { text: r[0], title: r[2] }), el('span', { text: r[1] })]), el('span', { text: 'file' }), el('span', { text: s.path })); if (fresh) rise(more);
  } catch (e) { raw.append(el('span', { text: 'tags' }), el('span', { text: e.message })); }
  try {
    const [p, t] = await Promise.all([ask('tags.picture', { path: s.path }), ask('tempo.of', { path: s.path }).catch(() => null)]); if (my !== run) return;
    cap.textContent = [t?.bpm && `${t.bpm.toFixed(1)} bpm found`, t?.key && `key ${t.key}`, `peak ${p.peak} db`, `average ${p.rms} db`].filter(Boolean).join('   '); paint(pic, p, my);
  } catch (e) { if (my === run) cap.textContent = e.message; }
}
