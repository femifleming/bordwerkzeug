// From words: write a note, hear what fits it, and say which did; that teaches the words and the network.
import { S, D, save, song, playList } from './app.js';
import { el, clear, row, toast } from './fx.js';
import { style, Table } from './ui.js';
import * as W from './words.js';
import { teach, fitting } from './radio.js';

const me = () => (D().set.words ||= { learned: {}, notes: [] });
let P = null, found = [], note = '';
function play(text, from = 0) {
  note = text.trim(); if (!W.wordsOf(note).length) return toast('write a few words first');
  const liked = [...new Set(W.wordsOf(note).flatMap((w) => me().learned[w]?.yes || []))].map((i) => S.byId.get(i)).filter(Boolean);
  found = W.match(note, S.songs, liked.length ? fitting(liked) : null); me().notes = [note, ...me().notes.filter((n) => n !== note)].slice(0, 30); save();
  P.table.set(found); playList(found.slice(from).map((x) => x.song.id), '“' + note.slice(0, 40) + '”'); paint();
}
function judge(s, y) {
  if (!s || !note) return toast('write a note and play it first');
  const before = (me().learned[W.wordsOf(note)[0]]?.yes || found.slice(0, 5).map((x) => x.song.id)).map((i) => S.byId.get(i)).filter((x) => x && x !== s);
  W.learn(note, s, y); teach(before, s, y); save(); toast(y ? 'learned: this fits' : 'learned: this does not fit');
}
function paint() {
  clear(P.acts).append(row('play the note', null, () => play(P.text.value)), row('♥ fits', null, () => judge(song(), true)), row('✕ does not fit', null, () => { judge(song(), false); }));
  clear(P.left).append(el('div.cap', { text: 'your notes' }), ...me().notes.map((n) => row(n.slice(0, 30), null, () => { P.text.value = n; play(n); })));
  clear(P.right).append(el('div.cap', { text: 'words learned' }), ...Object.entries(me().learned).slice(-30).map(([w, k]) => row(w, String(k.yes.length), () => { P.text.value = w; play(w); })));
}
export function boot() { W.use(me().learned); }
export function draw(node) {
  if (!P) {
    style('radio'); W.use(me().learned);
    const text = el('textarea', { rows: 3, 'aria-label': 'your note', placeholder: 'write how it is: rain on the window, slow, thinking of the sea', onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); play(text.value); } } });
    const table = new Table([{ id: 't', name: 'title', w: 'minmax(0,3fr)', get: (x) => x.song.t }, { id: 'a', name: 'artist', w: 'minmax(0,2fr)', get: (x) => x.song.a, dim: true }, { id: 'why', name: 'why', w: 'minmax(0,3fr)', dim: true }],
      { empty: 'write a note and press return', open: (x) => play(note, found.indexOf(x)), on: (x) => x.song === song() });
    P = { text, table, acts: el('div.acts'), left: el('aside.side'), right: el('aside.side.flip') };
    node.append(P.left, el('div.mainfield', {}, el('div.name', { text: 'from words' }), el('div.say', {}, text), P.acts, table.node), P.right);
  }
  paint(); P.table.fresh();
}
export function onSong() { P?.table.fresh(); }
