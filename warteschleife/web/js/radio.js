// The radio page: stations that go through the library, and one that is a neural network learning while it plays.
import * as T from './taste.js';
import { Net, Reader, Trainer, examples, choose } from './net.js';
import { NetView } from './netview.js';
import { S, ask, D, save, song, start, ahead, redraw, foot, playList, menu, go, hooks } from './app.js';
import { form } from './skies.js';
import { $, el, row, clear, toast, spaced, typewriter, motion } from './fx.js';

const heardOf = (id) => S.heard[id];
export const NAMES = [...T.STATIONS.slice(0, 8).map((s) => s.name), 'neural', ...T.STATIONS.slice(8).map((s) => s.name)];
const nameOf = (key) => { const i = key.indexOf(':'), k = key.slice(0, i), w = key.slice(i + 1); return { net: 'neural', taste: 'your taste', song: 'like ' + (S.byId.get(w)?.t || 'a song'), label: labelName(w) }[k] ?? w; };
const labelName = (l) => S.songs.find((s) => s.label && T.labelKey(s) === l)?.label || l;

// ---- stations
let pool = { key: '', list: [], at: 0 };
const poolOf = (key) => { if (pool.key !== key || pool.songs !== S.songs) pool = { key, songs: S.songs, list: T.tuned(key, S.songs, S.byId) }; return pool.list; };
export function tune(key) {
  if (key === 'net:') return neural();
  const list = poolOf(key); if (!list.length) return toast('nothing in the library for this station');
  const ids = T.onAir(list, S.taste, song() ? [song()] : [], 12).map((s) => s.id); if (!ids.length) return toast('nothing else in the library for this station');
  S.q = { src: ids, ids: [...ids], i: 0, name: nameOf(key) + ' radio', radio: key }; start(); if (S.page === 'radio') drawRadio(true);
}
// called when a song starts: a station never runs out
export function feedRadio() {
  const q = S.q; if (!q.radio) return;
  if (q.i > 60) { q.ids.splice(0, q.i - 40); q.i = 40; }
  if (q.radio === 'net:') { if (q.i + 1 >= q.ids.length) decide(); return; }
  if (q.ids.length - q.i < 6) q.ids.push(...T.onAir(poolOf(q.radio), S.taste, q.ids.map((i) => S.byId.get(i)).filter(Boolean), 8).map((s) => s.id));
}

// ---- the network
let N = null, view = null, timer = 0, told = 0;
const list = () => [...S.lists, ...D().playlists.filter((p) => p.kind === 'fixed')];
export function wakeNet(fresh) {
  if (N && !fresh) { if (N.songs !== S.songs) N.tr.songs = (N.songs = S.songs).filter((s) => s.fam !== 'spoken'); return N; }
  const kept = !fresh && S.net?.w ? S.net : null, reader = new Reader(kept?.tags || Reader.tagsOf(S.songs)), net = new Net(reader.size, fresh ? Date.now() | 0 : 1);
  if (kept) { const w = new Float32Array(Uint8Array.from(atob(kept.w), (c) => c.charCodeAt(0)).buffer); if (w.length === net.w.length && w.every(Number.isFinite)) { net.w.set(w); net.total = kept.total; } }
  net.total ||= 0;
  N = { net, reader, songs: S.songs, goal: net.total ? 200 : 4000, tr: new Trainer(net, reader, S.songs, examples(S.songs, S.byId, list(), D().log), heardOf, Date.now() | 0) };
  N.tr.test(); if (kept?.loss) N.loss = kept.loss; return N;
}
// for the words page and the playground: one network, so what they teach it stays
export const keepNet = () => keep();
export function teach(before, s, y) { wakeNet(); const a = N.reader.context(before, heardOf), b = N.reader.read(s, heardOf(s.id)); for (let i = 0; i < 4; i++) { N.net.back(a, b, y ? 1 : 0, 1); N.net.step(1); } keep(); }
export function fitting(liked) { wakeNet(); const a = N.reader.context(liked, heardOf); return (s) => 1 / (1 + Math.exp(-N.net.logit(a, N.reader.read(s, heardOf(s.id))))); }
export const forgetSongs = () => { if (N) { N.reader.memo.clear(); } pool.key = ''; };
const keep = () => ask('saveNet', { net: { tags: N.reader.tags, total: N.net.total, loss: (view?.loss || []).slice(-600), w: btoa(Array.from(new Uint8Array(N.net.w.buffer.slice(0)), (b) => String.fromCharCode(b)).join('')) } }).catch((e) => toast('not saved: ' + e.message));
/** What was heard or skipped just now becomes something to learn from. */
export function lesson() { if (!N) return; N.tr.set(examples(S.songs, S.byId, list(), D().log)); if (S.q.radio === 'net:' || S.page === 'radio') { N.goal += 300; run(); } }
function run() {
  if (timer || !N) return;
  timer = setTimeout(() => { // a few milliseconds of learning at a time, the page stays quick
    timer = 0; if (!N.tr.yes.length) { N.goal = 0; return stats(); }
    const t = performance.now(), seen = S.page === 'radio' && !document.hidden;
    while (N.goal > 0 && performance.now() - t < (seen && motion() ? 3 : 8)) { N.tr.batch(); N.goal--; N.net.total++; if (N.net.total % 16 === 0) view?.note(N.tr.smooth); }
    if (seen && motion() && view) { view.show(N.net, N.reader, N.tr.last); view.draw(); }
    if (performance.now() - told > 400) { told = performance.now(); N.tr.test(); stats(); }
    if (N.goal > 0) run(); else { N.tr.test(); keep(); if (S.q.radio === 'net:') decide(true); else rest(); stats(); }
  }, 16);
}
const before = () => {
  const recent = D().log.filter((x) => x[2] > 0 && x[1] > Date.now() / 1000 - 10800).map((x) => x[0]), q = song() ? S.q.ids.slice(0, S.q.i + 1) : [];
  let ids = [...new Set([...recent, ...q].reverse())].reverse(); if (!ids.length) ids = S.songs.filter((s) => s.lp).sort((a, b) => a.lp - b.lp).slice(-5).map((s) => s.id);
  if (song()) ids = [...ids.filter((i) => i !== song().id), song().id];
  return ids.map((i) => S.byId.get(i)).filter(Boolean).slice(-5);
};
/** The network hears what has been playing, scores every song of the library, and draws from its twelve best. */
function decide(again) {
  wakeNet(); const line = before(), old = Date.now() / 1000 - 3 * 86400, avoid = new Set([...S.q.ids.slice(0, S.q.i + 1).slice(-80), ...line.map((s) => s.id), ...D().log.filter((x) => x[1] > old).map((x) => x[0])]);
  if (S.q.radio === 'net:' && S.q.ids.length > S.q.i + 1 && S.q.ids[S.q.i + 1] !== S.q.picked) return null;   // the listener queued something: that comes first
  const r = choose(N.net, N.reader, line, S.songs, { heardOf, avoid }); if (!r) return null;
  N.pick = { ...r, line, a: N.reader.context(line, heardOf) };
  if (S.q.radio === 'net:') { const id = r.list[r.pick].song.id; S.q.ids.splice(S.q.i + 1); S.q.ids.push(id); S.q.picked = id; if (again) ahead(); }
  picks(); rest(); return r;
}
export function neural() {
  wakeNet(); const s = song();
  if (s) { S.q = { src: [s.id], ids: [s.id], i: 0, name: 'neural radio', radio: 'net:' }; decide(true); if (!S.playing) start(S.t); }
  else { S.q = { src: [], ids: [], i: -1, name: 'neural radio', radio: 'net:' }; if (!decide()) return toast('the library is empty'); S.q.i = 0; start(); }
  run(); save(); redraw(true);
}
let turn = 0;
function rest() { // nothing to learn: run through the candidates, end on the one that was taken
  clearInterval(turn); if (!view || !N) return; if (!N.pick) { if (N.tr.last) { view.show(N.net, N.reader, N.tr.last); view.draw(); } return; }
  const p = N.pick, at = (i) => { view.show(N.net, N.reader, { a: p.a, b: N.reader.read(p.list[i].song, heardOf(p.list[i].song.id)) }); view.draw(); [...(R?.picks.children || [])].forEach((x, k) => x.classList.toggle('hot', k === i)); };
  let i = 0; if (!motion() || S.page !== 'radio') return at(p.pick);
  turn = setInterval(() => { if (S.page !== 'radio' || timer) return clearInterval(turn); if (i < p.list.length) at(i++); else { clearInterval(turn); at(p.pick); } }, 140);
}

// ---- the page
let R = null;
function build() {
  R = { left: el('aside.side'), right: el('aside.side.flip'), strip: el('div.strip'), name: el('div.name'), sub: el('div.sub'), canvas: el('canvas', { id: 'net', role: 'img', 'aria-label': 'the neural network' }), stats: el('div.stats'), picks: el('div.picks'), acts: el('div.acts') };
  for (let k = 0; k < 3; k++) NAMES.forEach((n, i) => R.strip.append(el('button.stop', { text: n, tabindex: k === 1 ? '0' : '-1', onclick: () => tune(n === 'neural' ? 'net:' : 'station:' + n), data: { i } })));
  $('#pg-radio').append(R.left, el('div.mainfield', {}, el('div.dial', {}, R.strip, el('i.needle')), el('div.mid', {}, R.name, R.sub), R.acts, R.canvas, R.stats, R.picks), R.right);
  view = new NetView(R.canvas); new ResizeObserver(slide).observe(R.strip.parentNode); const n = wakeNet(); view.loss = n.loss || []; if (n.goal) run();
}
const tuned = () => { const k = S.q.radio; return !k ? '' : k === 'net:' ? 'neural' : k.startsWith('station:') ? k.slice(8) : ''; };
function slide() { const i = Math.max(0, NAMES.indexOf(tuned() || 'neural')) + NAMES.length, b = R.strip.children[i]; if (b) R.strip.style.transform = `translateX(${R.strip.parentNode.clientWidth / 2 - b.offsetLeft - b.offsetWidth / 2}px)`; }
export function drawRadio(fresh) {
  if (!R) build(); view.colours();
  const key = S.q.radio, on = tuned(), tile = (s) => { const n = (T.count[s.id] ??= poolCount(s)); const r = row(s.name, spaced(n), () => tune('station:' + s.id), { cls: on === s.name ? 'on' : '' }); r.append(el('div.what', { text: s.text })); r.classList.add('tall'); return r; };
  clear(R.left).append(el('div.cap', { text: 'stations' }), ...T.STATIONS.slice(0, 8).map(tile)); clear(R.right).append(el('div.cap', { text: 'stations' }), ...T.STATIONS.slice(8).map(tile));
  const say = (l, k) => row(l, '', () => tune(k)), s = song();
  R.left.append(el('div.cap', { text: 'by artist' }), ...S.taste.top('a', 6, 4).map(([a]) => say(a, 'artist:' + a))); R.right.append(el('div.cap', { text: 'by label' }), ...S.taste.top('l', 6, 8).map(([l]) => say(labelName(l), 'label:' + l)));
  const mine = hooks.stations.flatMap((f) => f() || []).map((x) => { const r = row(x.name, '', () => playList(x.ids(), x.name)); r.append(el('div.what', { text: x.info })); r.classList.add('tall'); return r; }), place = form();
  R.left.firstChild.after(...[place, ...mine].filter(Boolean));
  const title = key ? (on || S.q.name) : 'radio', st = T.STATIONS.find((x) => x.name === on);
  if (fresh) typewriter(R.name, title); else if (!R.name._tw) R.name.textContent = title;
  R.sub.textContent = !key ? 'choose a station, or let the network choose' : key === 'net:' ? 'listens to what has been playing, scores the whole library, plays its choice' : st ? st.text : 'goes on for as long as you listen';
  clear(R.acts).append(...[s && row('like this song', '', () => tune('song:' + s.id)), row('your taste', '', () => tune('taste:')), row('neural radio', key === 'net:' ? 'on' : 'start', neural, { cls: key === 'net:' ? 'on' : '' }), row('play with it', '', () => go('neural')), row('teach it more', '2 000 steps', () => { N.goal += 2000; run(); }), row('from nothing', 'forget', (e) => menu(e, ['forget all it has learned?', ['yes, begin again', '', () => { wakeNet(true); view.loss = []; view.draw(); run(); }], ['no', '', () => {}]]))].filter(Boolean));
  for (const b of R.strip.children) b.classList.toggle('on', b.textContent === (on || (key ? '' : '-'))); slide(); stats(); picks(); if (!timer) rest(); foot();
}
const poolCount = (s) => S.songs.reduce((n, x) => n + (T.fit(s, x) > 0.4 ? 1 : 0), 0);
function stats() {
  if (!R || S.page !== 'radio' || !N) return; const t = N.tr, cell = (l, v) => el('div', {}, el('b', { text: v }), l);
  clear(R.stats).append(cell('pairs of songs from your listening', spaced(t.yes.length)), cell('weights', spaced(N.net.w.length)), el('div.big', { title: 'asked about pairs it was never taught: which of two songs really came next? a coin gets 50 %' }, el('b', { text: t.right === null ? '-' : Math.round(t.right * 100) + ' %' }), 'right on pairs it has never seen'), cell(N.goal > 0 ? 'steps, learning' : 'steps, done for now', spaced(N.net.total)), cell('pairs kept apart to test it', spaced(t.exam.length)));
}
function picks() {
  if (!R || S.page !== 'radio') return; const p = N?.pick; clear(R.picks); if (!p) return;
  const top = p.list[0].p; p.list.forEach((x, i) => R.picks.append(el('div.pick' + (i === p.pick ? '.on' : ''), { ondblclick: () => playList([x.song.id], 'neural radio') }, el('span', { text: x.song.a || '-' }), el('span.bar', {}, el('i', { style: `width:${(x.p / top) * 100}%` }), el('b', { text: Math.round(x.p * 100) + ' %' })), el('span', { text: x.song.t }))));
}
