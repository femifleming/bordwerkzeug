// The words of the playing song: the line being sung large in the middle, what came and what comes around it.
import { S, D, save, ask, song, menu, go } from './app.js';
import { hooks } from './pages.js';
import { el, clear, row, toast, motion } from './fx.js';
import { style } from './ui.js';
import { ear } from './sound.js';
import * as L from './lyrics.js';

let V = null, at = -2, tap = null;
const set = () => (D().set.lyrics ||= { under: 'flow' });
const wanted = () => S.page === 'lyrics' || (S.page === 'visuals' && PICTURES.includes(D().set.visual));
export function boot() {
  hooks.song.push((s) => { if (tap) stopTap(); if (wanted()) L.follow(s, ask); });
  L.changed(() => { if (V && S.page === 'lyrics') render(); });
}

function seek(i) {
  const t = L.now.lines[i]?.t; if (t === null || t === undefined) return;
  const to = Math.max(0, t + L.now.offset + 0.01); S.t = to; ask('seek', { t: to }); mark(true);
}
function mark(force) {
  if (!V || !L.now.synced || tap) return;
  const i = L.lineAt(L.now.lines, ear() - L.now.offset + 0.05); if (i === at && !force) return;
  at = i; [...V.lines.children].forEach((n, k) => { n.classList.toggle('on', k === i); n.classList.toggle('near', Math.abs(k - i) === 1); }); centre(Math.max(0, i));
}
function centre(i) { const n = V.lines.children[i]; if (n) V.view.scrollTo({ top: n.offsetTop - V.view.clientHeight / 2 + n.offsetHeight / 2, behavior: motion() ? 'smooth' : 'auto' }); }

// ---- tapping along: every tap gives the next line the time it is heard ---------------------------------------------------
function tapKey(e) { if ((e.key === ' ' || e.key === 'Enter') && S.page === 'lyrics') { e.preventDefault(); e.stopImmediatePropagation(); tapNext(); } else if (e.key === 'Escape') stopTap(); }
function startTap() {
  const lines = L.now.lines.map((l) => l.text).filter(Boolean); if (!lines.length) return toast('no words to tap along to');
  tap = { id: L.now.id, lines, times: [] }; addEventListener('keydown', tapKey, true); S.t = 0; ask('seek', { t: 0 }); if (!S.playing) ask('resume'); render();
}
function tapNext() {
  if (!tap) return; tap.times.push(ear());
  if (tap.times.length === tap.lines.length) { L.keep(tap.id, L.toLrc(tap.lines.map((text, i) => ({ t: tap.times[i], text }))), 'your taps', ask); stopTap(); return toast('times kept'); }
  paintTap();
}
function paintTap() { const i = tap.times.length; [...V.lines.children].forEach((n, k) => { n.classList.toggle('on', k === i); n.classList.toggle('near', k === i - 1); }); centre(i); }
function stopTap() { tap = null; removeEventListener('keydown', tapKey, true); if (V && S.page === 'lyrics') render(); }

async function take(file) {
  const s = song(); if (!s) return toast('play a song first'); if (!file) return;
  if (file.size > 200000) return toast('that file is too large for words');
  const text = await file.text(); if (!L.parseLrc(text).lines.length) return toast('no words in that file'); L.keep(s.id, text, 'your file', ask);
}
function paste() {
  const s = song(); if (!s) return toast('play a song first');
  const box = el('textarea.paste', { placeholder: 'paste .lrc or plain words here', 'aria-label': 'words', spellcheck: 'false' });
  clear(V.lines).append(box, el('div.acts', {}, row('keep', '', () => { if (!L.parseLrc(box.value).lines.length) return toast('nothing to keep'); L.keep(s.id, box.value, 'pasted', ask); }), row('back', '', () => render()))); V.view.scrollTop = 0; box.focus();
}
async function others(e) {
  const s = song(); if (!s) return; const where = { clientX: e.clientX, clientY: e.clientY };
  try {
    const list = await L.versions(s, ask); if (!list.length) return toast('lrclib.net has no other version');
    menu(where, ['versions', ...list.slice(0, 15).map((r) => [`${r.trackName} · ${r.albumName || r.artistName}`.toLowerCase().slice(0, 44), `${Math.floor(r.duration / 60)}:${String(Math.round(r.duration % 60)).padStart(2, '0')}${r.syncedLyrics ? ' timed' : ''}`, () => L.keep(s.id, L.rawVersion(r), 'lrclib.net', ask)])]);
  } catch (x) { toast(x.message); }
}

async function pictures(name) {
  const set_ = D().set; set_.visual = name; save(); go('visuals');
}
async function chooseUnder(e) {
  const where = { clientX: e.clientX, clientY: e.clientY }, { VISUALS, GROUPS } = await import('./visuals.js'), { loadPictures } = await import('./pics.js'); await loadPictures();
  menu(where, ['under the words', ...VISUALS.filter((v) => GROUPS[v] !== 'lyrics').map((v) => [v, v === set().under ? '■' : '', () => { set().under = v; save(); render(); }])]);
}
export const PICTURES = ['lyric words', 'word tunnel', 'word kaleidoscope', 'letter particles', 'words over', 'one word', 'three lines', 'word wall', 'word wave', 'word rings', 'departure board', 'credits', 'word sand'];

function render() {
  const s = song(), n = L.now; at = -2;
  V.title.textContent = s ? s.t : 'nothing playing'; V.who.textContent = s ? s.a || '-' : ''; V.from.textContent = n.from ? 'from ' + n.from : '';
  clear(V.left).append(el('div.cap', { text: 'timing' }),
    row('words sooner', '0.5 s', () => L.shift(-0.5, ask)), row('words later', '0.5 s', () => L.shift(0.5, ask)), row('offset', (n.offset > 0 ? '+' : '') + n.offset + ' s', () => L.shift(0, ask)),
    tap ? row('stop tapping', 'esc', stopTap, { cls: 'on' }) : row('tap along', '', startTap),
    ...(tap ? [row('tap', 'space', tapNext)] : []),
    el('div.cap', { text: 'other words' }), row('another version', '>', others), row('look again', '', () => L.follow(s, ask, true)),
    row('paste words', '', paste), el('div.hint', { text: 'or drop a .lrc file on the words.' }));
  clear(V.right).append(el('div.cap', { text: 'as pictures' }), ...PICTURES.map((p) => row(p, '', () => pictures(p))), row('under the words', set().under, chooseUnder));
  clear(V.lines);
  if (!n.lines.length) V.lines.append(el('div.empty', { text: !s ? 'play a song and its words appear here.' : n.loading ? 'looking for the words.' : n.error ? n.error + '\npress look again.' : 'no words found for this song.\npaste them, or drop a .lrc file here.' }));
  else V.lines.append(...(tap ? tap.lines.map((text) => el('div.line', { text })) : n.lines.map((l, i) => el(n.synced ? 'button.line' : 'div.line.plain', { text: l.text || (n.synced ? '·' : ' '), onclick: n.synced ? () => seek(i) : null, title: n.synced ? 'click: play from here. right click: this line is sung now' : '', oncontextmenu: n.synced ? (e) => { e.preventDefault(); L.shift(ear() - l.t - n.offset, ask); toast('the words now follow this line'); } : null }))));
  V.view.classList.toggle('plain', !n.synced && !tap); V.view.scrollTop = 0; if (tap) paintTap(); else mark(true);
}
export function draw(node, fresh) {
  style('web');
  if (!V) {
    V = { left: el('aside.side'), right: el('aside.side.flip'), title: el('div.name'), who: el('div.num'), from: el('div.sub'), lines: el('div.lines'), file: el('input.sr', { type: 'file', accept: '.lrc,.txt', 'aria-label': 'open a lrc file', onchange: (e) => { take(e.target.files[0]); e.target.value = ''; } }) };
    V.view = el('div.words', { ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); } }, V.lines);
    node.append(V.left, el('div.mainfield', {}, el('div.top', {}, V.who, V.title, V.from), V.view, V.file), V.right);
  }
  render(); L.follow(song(), ask);
  if (fresh && motion()) V.view.animate([{ opacity: 0, transform: 'translateY(20px)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'ease-out' });
}
export const sound = () => mark();
export const onSong = (s) => { L.follow(s, ask); render(); };
export const leave = () => { if (tap) stopTap(); };
