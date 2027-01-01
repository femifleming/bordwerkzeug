// The network of the neural radio, to play with: set its inputs by hand and see which songs it then picks, teach it,
// let it dream, take a lesson back. Every number drawn is the real network's.
import { S, playList } from './app.js';
import { el, clear, row, toast } from './fx.js';
import { style, Table } from './ui.js';
import { NetView } from './netview.js';
import { wakeNet, keepNet } from './radio.js';

let P = null, N = null, hand = { bpm: 120, loud: 0.5, year: 0.5, fam: '' }, undo = [], dream = 0, x = null;
/** the songs as a vector made by hand: only what the sliders say */
function vector() {
  const names = N.reader.names, v = [], put = (name, val) => { const i = names.indexOf(name); if (i >= 0 && val) v.push(i, val); };
  if (hand.fam) put(hand.fam, 1);
  const at = Math.log2(hand.bpm / 80) * 8; for (let i = 0; i < 8; i++) put('bpm ' + i, Math.max(0, 1 - Math.min(Math.abs(at - i), 8 - Math.abs(at - i))));
  put('loud', hand.loud); put('year', hand.year); return v;
}
function show() {
  const a = vector(), heard = (s) => S.heard[s.id];
  const all = S.songs.map((s) => { const b = N.reader.read(s, heard(s)); return { song: s, b, z: N.net.logit(a, b) }; }).sort((p, q) => q.z - p.z).slice(0, 60);
  for (const r of all) r.p = Math.round(100 / (1 + Math.exp(-r.z)));
  P.table.set(all); if (all[0]) see(all[0]);
}
function see(r) { x = { a: vector(), b: r.b, y: r.p / 100 }; P.view.show(N.net, N.reader, x); P.view.draw(); P.why.textContent = `${r.song.t}: ${r.p} % goes with these settings`; }
function teach(steps) {
  undo = [...undo, N.net.w.slice()].slice(-10); let left = steps;
  const go = () => { for (let i = 0; i < 10 && left > 0; i++, left--) P.view.note(N.tr.batch()); if (left > 0) return setTimeout(go, 16); keepNet(); show(); paint(); };
  go();
}
function paint() {
  clear(P.acts).append(row('play these', null, () => playList(P.table.rows.map((r) => r.song.id), 'neural playground')), row('teach 200 steps', null, () => teach(200)),
    ...(undo.length ? [row('undo lesson', null, () => { N.net.w.set(undo.pop()); keepNet(); show(); paint(); })] : []),
    row(dream ? 'wake up' : 'dream', null, () => { if (dream) { clearInterval(dream); dream = 0; } else dream = setInterval(wander, 700); paint(); }, { cls: dream ? 'on' : '' }));
  clear(P.right).append(el('div.cap', { text: 'how well' }), row('right on the exam', Math.round(N.tr.test() * 100) + ' %'), row('lessons undone by', String(undo.length)), row('stations', 'open', () => import('./app.js').then((A) => A.go('radio'))));
}
function wander() {
  const f = (v, d, lo, hi) => Math.max(lo, Math.min(hi, v + (Math.random() - 0.5) * d));
  hand.bpm = f(hand.bpm, 20, 80, 159); hand.loud = f(hand.loud, 0.3, 0, 1); hand.year = f(hand.year, 0.3, -1, 1); sides(); show();
}
function sides() {
  const slide = (name, key, min, max, step, say) => { const out = el('span', { text: say(hand[key]) }); return el('label.slide', {}, el('span', { text: name }), out, el('input', { type: 'range', min, max, step, value: hand[key], 'aria-label': name, oninput: (e) => { hand[key] = +e.target.value; out.textContent = say(hand[key]); show(); } })); };
  const fams = [...new Set(S.songs.map((s) => s.fam))].filter((f) => N.reader.names.includes(f)).sort();
  clear(P.left).append(el('div.cap', { text: 'inputs, by hand' }), slide('tempo', 'bpm', 80, 159, 1, (v) => Math.round(v) + ' bpm'), slide('loudness', 'loud', 0, 1, 0.05, (v) => Math.round(v * 100) + ' %'), slide('year', 'year', -1, 1, 0.05, (v) => String(Math.round(2005 + v * 15))),
    ...fams.map((f) => row(f, null, () => { hand.fam = hand.fam === f ? '' : f; sides(); show(); }, { cls: hand.fam === f ? 'on' : '' })));
}
export function leave() { clearInterval(dream); dream = 0; }
export function draw(node) {
  N = wakeNet();
  if (!N) { clear(node).append(el('div.empty', { text: 'the network has nothing to learn from yet' })); P = null; return; }
  if (!P) {
    style('radio'); clear(node);
    const canvas = el('canvas', { 'aria-label': 'the network' });
    const table = new Table([{ id: 'p', name: 'fits', w: '6ch', num: true, right: true, get: (r) => r.p, show: (r) => r.p + ' %' }, { id: 't', name: 'title', w: 'minmax(0,3fr)', get: (r) => r.song.t }, { id: 'a', name: 'artist', w: 'minmax(0,2fr)', get: (r) => r.song.a, dim: true }, { id: 'bpm', name: 'bpm', w: '6ch', num: true, right: true, get: (r) => Math.round(r.song.bpm) || '' }],
      { empty: 'no songs', pick: (sel) => sel[0] && see(sel[0]), open: (r, i, rows) => playList(rows.slice(i).map((y) => y.song.id), 'neural playground') });
    P = { table, why: el('div.sub'), acts: el('div.acts'), left: el('aside.side'), right: el('aside.side.flip'), view: new NetView(canvas) };
    node.append(P.left, el('div.mainfield', {}, canvas, P.why, P.acts, table.node), P.right);
  }
  sides(); paint(); requestAnimationFrame(show);
}
