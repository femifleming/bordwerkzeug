// About the artist, the label, the album: a few pieces of other people's words, with where they come from.
import { S, D, save, ask, song, go, songMenu, playList, long } from './app.js';
import { hooks } from './pages.js';
import { el, clear, row, motion, rise } from './fx.js';
import { style, tabs } from './ui.js';
import { kept, mix } from './about.js';

let V = null, subject = null, kind = 'artist', result = null, shown = [], store = null, run = 0;
export function boot() { hooks.songMenu.push((list) => (list.length === 1 ? [['about the artist', '', () => go('about', true, list[0].id)]] : [])); }

const web = (url, token) => ask('web.get', { url, token });
const nameOf = (s) => ({ artist: s?.a, label: s?.label, album: s?.al })[kind] || '';
const theirs = () => S.songs.filter((s) => (kind === 'artist' ? s.a === subject.a : kind === 'label' ? s.label === subject.label : s.al === subject.al && (s.aa || s.a) === (subject.aa || subject.a)));
const open = (url) => ask('open', { url }).catch(() => {});

async function look(again) {
  const me = ++run, name = nameOf(subject); result = null; shown = []; render();
  if (!name) return;
  store ||= (await ask('data.read', { name: 'about' }).catch(() => null)) || {};
  const mine = theirs();
  const paint = (r, done) => { if (me !== run) return; result = r; if (done || shown.length < 3) shown = mix(r.pieces); V.busy.textContent = done ? '' : 'still looking.'; render(); };
  V.busy.textContent = 'looking.';
  try {
    const r = await kept(store, web, { kind, name, artist: kind === 'album' ? subject.aa || subject.a : '', track: subject.t, hints: [...new Set(mine.flatMap((s) => [s.al, s.t, kind === 'label' ? s.a : '']).filter(Boolean))].slice(0, 30), token: D().set.token || '', onUpdate: (x) => paint(x, false) }, (v) => ask('data.write', { name: 'about', value: v }).catch(() => {}), again);
    paint(r, true);
  } catch { if (me === run) V.busy.textContent = 'that did not work. press look again.'; }
}

function another() {
  if (!result?.pieces.length) return;
  shown = mix(result.pieces, 3, shown); render(); V.text.scrollTop = 0;
}

// reddit turns this kind of request away, so its silence is not worth a line
const said = () => (result?.failed || []).filter((s) => s !== 'reddit.com');

function render() {
  const name = subject ? nameOf(subject) : '';
  V.kind.textContent = kind; V.name.textContent = name || (subject ? `this song has no ${kind}` : 'nothing chosen'); V.count.textContent = result?.pieces.length ? `${result.pieces.length} pieces` : '';
  tabs(V.tabs, 'about-kind', ['artist', 'label', 'album'].map((id) => ({ id, name: id })), kind, (id) => { kind = id; save(); look(); });
  clear(V.text);
  if (!subject) V.text.append(el('div.empty', { text: 'play a song, or choose "about the artist" in a song menu.' }));
  else if (result && !result.pieces.length && !V.busy.textContent) V.text.append(el('div.empty', { text: said().length ? `no text came back. no answer from ${said().join(', ')}.\npress look again.` : `nothing written about this ${kind} was found.` }));
  else V.text.append(...shown.map((p) => el('article.piece', {}, el('p', { text: p.text }), el('button.src', { text: p.source + ' ↗', title: p.url, onclick: () => open(p.url) }))));
  clear(V.left).append(el('div.cap', { text: 'facts' }),
    ...(result?.facts || []).map(([k, v]) => el('div.fact', {}, el('span.k', { text: k }), el('span.v', { text: v }))),
    ...(result?.links.length ? [el('div.cap', { text: 'read on' }), ...result.links.map(([n, u]) => row(n, '↗', () => open(u)))] : []),
    ...(said().length ? [el('div.hint', { text: 'no answer from ' + said().join(', ') + '.' })] : []));
  const pic = result?.image;
  const albums = new Map(); if (subject && name) for (const s of theirs()) { const k = s.al || 'no album'; if (!albums.has(k)) albums.set(k, []); albums.get(k).push(s); }
  const list = [...albums].sort((a, b) => (b[1][0].y || 0) - (a[1][0].y || 0) || a[0].localeCompare(b[0]));
  clear(V.right).append(
    ...(pic ? [el('img.about-pic', { src: '/proxy?url=' + encodeURIComponent(pic.src), alt: name, onerror: (e) => e.target.remove() }), el('button.src', { text: pic.from + ' ↗', onclick: () => open(pic.url) })] : []),
    el('div.cap', { text: 'in your library' }),
    ...list.slice(0, 120).map(([al, songs]) => { const ids = songs.map((s) => s.id), r = row(al, songs[0].y || '', () => playList(ids, al), { title: `play ${al}, ${long(ids)}` }); r.oncontextmenu = (e) => { e.preventDefault(); songMenu(e, ids, { rows: ids, name: () => al }); }; return r; }));
}

function pick(id) {
  const next = S.byId?.get?.(id) || S.songs.find((s) => s.id === id) || song() || null;
  if (next?.id === subject?.id && result) return false;
  subject = next; return true;
}
export function draw(node, fresh) {
  style('web');
  if (!V) {
    V = { left: el('aside.side'), right: el('aside.side.flip'), kind: el('div.num'), name: el('div.name'), count: el('div.sub'), tabs: el('nav.chips'), text: el('div.reading'), busy: el('div.hint') };
    node.append(V.left, el('div.mainfield', {}, el('div.top', {}, V.kind, V.name, V.count), el('div.wallbar', {}, V.tabs), V.busy, V.text,
      el('div.acts', {}, row('something else', '', another), row('look again', '', () => look(true)), row('playing song', '', () => { subject = song() || subject; look(); }))), V.right);
  }
  const id = S.arg; S.arg = undefined;
  if (!S.songs.length) return;
  if (pick(id ?? subject?.id ?? song()?.id)) look(); else render();
  if (fresh && motion()) rise([...V.text.children], { step: 60 });
}
export const onSong = () => { if (!subject && song()) { subject = song(); look(); } };
