// Internet radio from the open directory radio-browser.info. Streams come through the helper, which
// joins hls into one, and are decoded by stream.js so that the pictures hear them. What it cannot read is left to WebKit, past the pictures.
import { ask, D, S, save, menu, onAir } from './app.js';
import { cover, heardAs, links } from './onair.js';
import { el, clear, toast, row } from './fx.js';
import { style, Table } from './ui.js';
import { ctx, claim, attach } from './sound.js';
import { tune } from './stream.js';
import { tape, keep } from './pg-shortwave.js';

const API = 'https://all.api.radio-browser.info/json/';
const me = () => (D().set.world ||= { favs: [], view: { order: 'clickcount' } });
let P = null, audio = null, live = null, out = null, on = null, note = 'choose a station', title = '', taping = null, turn = 0;
export const meter = () => ({ station: on?.name, note, title, playing: note === 'playing', seconds: live?.seconds || 0, rate: live?.rate });   // for the app test

const get = async (path) => { const r = await ask('web.get', { url: API + path }); if (r.code !== 200 || !r.text) throw new Error('the radio directory did not answer (' + (r.code || 'no answer') + '). try again'); return JSON.parse(r.text); };
export const tidy = (s) => ({ id: s.stationuuid, name: String(s.name || '').trim() || 'unnamed', url: s.url_resolved || s.url, country: s.countrycode || '', tags: String(s.tags || '').split(',').slice(0, 5).join(', '), codec: String(s.codec || '').toLowerCase(), kbps: +s.bitrate || 0, clicks: +s.clickcount || 0, votes: +s.votes || 0, hls: !!+s.hls });
const proxy = (u) => '/proxy?url=' + encodeURIComponent(u);
const running = () => !!live || !!audio;
function stop(why = 'stopped') {
  turn++; if (taping) record(); if (live) { live.stop(); live.node._gain?.disconnect(); live = null; } if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; }
  out = null; note = why; title = ''; paint(); air();
}
export async function play(s) {
  stop('tuning …'); on = s; const mine = turn, say = (t) => { if (mine === turn) { note = t; paint(); } };
  claim('world', () => stop('another source took over'));
  ask('web.get', { url: API + 'url/' + encodeURIComponent(s.id) }).catch(() => {});   // the directory counts listens, so say one happened
  const it = await tune(ctx, s.hls ? '/hls?url=' + encodeURIComponent(s.url) : proxy(s.url), {
    play: () => say('playing'), wait: () => say('waiting for the stream …'), title: (t) => { if (mine === turn) { title = t; paint(); air(); } }, fail: () => { if (mine === turn) past(s); } });
  if (mine !== turn) return it.stop();
  live = it; out = attach(it.node); paint();
}
/** left to WebKit, which never calls a station again by itself: once it was heard, a drop or 15 s of silence does that here */
function past(s) {
  stop('tuning …'); const mine = turn, a = audio = new Audio(), say = (t) => { if (mine === turn) { note = t; paint(); } }; let heard = false, tries = 0, timer = 0;
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(() => { if (mine === turn) fn(); }, ms); };
  const again = () => {
    if (mine !== turn) return; if (!heard || tries >= 60) { clearTimeout(timer); stop(heard ? 'the station went away' : 'this station does not play. choose another'); return toast(note); }
    say('waiting for the stream …'); later(() => { tries++; dial(); }, Math.min(15000, 1000 * (tries + 1)));
  };
  const dial = () => { if (heard) later(again, 15000); a.src = s.hls ? s.url : proxy(s.url); a.play().catch((e) => { if (e.name !== 'AbortError') again(); }); };
  a.muted = !!window.WARTE_MUTE; a.volume = D().set.vol ** 2;
  a.onplaying = () => { clearTimeout(timer); heard = true; tries = 0; say('playing, but the pictures cannot hear this one'); };
  a.onwaiting = () => { say('waiting for the stream …'); if (heard) later(again, 15000); };
  a.onerror = a.onended = again; dial();
}

async function show(view) {
  me().view = view; save(); if (!P) return;
  if (view.favs) { P.table.set(me().favs); note = on ? note : 'your favourites'; return paint(); }
  P.table.set([]); P.table.o.empty = 'asking the directory …'; P.table.fresh();
  const q = new URLSearchParams({ limit: 300, hidebroken: true, order: view.order || 'clickcount', reverse: true });
  for (const k of ['name', 'tag', 'countrycode']) if (view[k]) q.set(k, view[k]);
  try { P.table.o.empty = 'no station matches'; P.table.set((await get('stations/search?' + q)).map(tidy).filter((s) => /^https?:\/\//.test(s.url))); }
  catch (e) { P.table.o.empty = e.message; P.table.set([]); toast(e.message); }
  paint();
}
const fav = (s) => me().favs.some((f) => f.id === s.id);
function heart(s) { const f = me().favs, i = f.findIndex((x) => x.id === s.id); i < 0 ? f.push({ ...s }) : f.splice(i, 1); save(); if (me().view.favs) P.table.set(f); else P.table.fresh(); paint(); }
async function record() {
  if (taping) { const { wav, seconds } = taping(); taping = null; paint(); if (seconds > 0.5) keep(`world-${on?.name}-${new Date().toISOString().slice(0, 19)}.wav`, wav); return; }
  if (!out) return toast(running() ? 'this station cannot be recorded' : 'nothing to record: choose a station first');
  taping = await tape(out); paint();
}

let tags = null, countries = null;
/** tells the rest of the app what is on, then looks for its cover */
async function air() {
  if (!on || !out && !audio) { if (S.air) { S.air = null; onAir(); } return; }
  const my = (S.air = { station: on.name, tags: on.tags, country: on.country, title, ...heardAs(title, on.name) }); onAir(); paint();
  const c = await cover(ask, my.a, my.t, D().set.token).catch(() => null); if (S.air === my && c) { Object.assign(my, c); onAir(); paint(); }
}
/** where the song can be found, as rows */
export const seek = (x) => (x?.t ? [...links(x.a, x.t), ...(x.url ? [['apple music', x.url]] : [])].map(([n, url]) => row(n, 'look', () => ask('open', { url }).catch(() => {}))) : []);
function paint() {
  if (!P) return; const v = me().view, act = (t, fn, is) => row(t, null, fn, { cls: is ? 'on' : '' });
  P.name.textContent = on?.name || 'world radio'; P.sub.textContent = [title, note].filter(Boolean).join(' · ');
  clear(P.acts).append(act(running() ? 'stop' : 'play', () => (running() ? stop() : on && play(on))),
    act('most heard', () => show({ order: 'clickcount' }), v.order === 'clickcount' && !v.tag && !v.countrycode && !v.name && !v.favs), act('most voted', () => show({ order: 'votes' }), v.order === 'votes'),
    act('favourites', () => show({ favs: true }), v.favs), ...(on ? [act(fav(on) ? '♥' : '♡', () => heart(on))] : []), act(taping ? 'stop tape' : 'record', record, !!taping));
  clear(P.left).append(el('div.cap', { text: 'tags' }), ...(tags || []).map((t) => row(t.name, String(t.stationcount), () => show({ order: 'clickcount', tag: t.name }), { cls: v.tag === t.name ? 'on' : '' })));
  clear(P.right).append(...(S.air?.title ? [el('div.cap', { text: 'find this song' }), ...(S.air.art ? [el('img', { src: S.air.art, alt: 'cover', style: 'width:100%;display:block' })] : []), ...seek(S.air)] : []), el('div.cap', { text: 'countries' }), ...(countries || []).map((c) => row(c.name, String(c.stationcount), () => show({ order: 'clickcount', countrycode: c.iso_3166_1 }), { cls: v.countrycode === c.iso_3166_1 ? 'on' : '' })));
}
async function sides() {
  try {
    tags ||= await get('tags?order=stationcount&reverse=true&limit=60&hidebroken=true');
    countries ||= (await get('countries?order=stationcount&reverse=true&limit=80&hidebroken=true'));
    paint();
  } catch (e) { toast(e.message); }
}
function build(node) {
  style('radio');
  let wait = 0;
  const find = el('input.search', { placeholder: 'search stations by name', 'aria-label': 'search stations', oninput: () => { clearTimeout(wait); wait = setTimeout(() => show(find.value.trim() ? { order: 'clickcount', name: find.value.trim() } : { order: 'clickcount' }), 450); } });
  const table = new Table([
    { id: 'fav', name: '♥', w: '3ch', get: (s) => (fav(s) ? '♥' : '') }, { id: 'name', name: 'station', w: 'minmax(0,3fr)' }, { id: 'country', name: 'land', w: '5ch', dim: true }, { id: 'tags', name: 'tags', w: 'minmax(0,3fr)', dim: true },
    { id: 'codec', name: 'codec', w: '6ch', get: (s) => (s.hls ? 'hls' : s.codec), dim: true }, { id: 'kbps', name: 'kbps', w: '6ch', num: true, right: true, show: (s) => s.kbps || '' }, { id: 'clicks', name: 'heard', w: '7ch', num: true, right: true },
  ], { key: 'world', open: (s) => play(s), on: (s) => s.id === on?.id, menu: (e, sel) => menu(e, [sel[0].name.slice(0, 30), ['play', '', () => play(sel[0])], [fav(sel[0]) ? 'no longer a favourite' : 'favourite', '', () => heart(sel[0])]]) });
  P = { table, name: el('div.name'), sub: el('div.sub'), acts: el('div.acts'), left: el('aside.side'), right: el('aside.side.flip') };
  node.append(P.left, el('div.mainfield', {}, P.name, P.sub, P.acts, find, table.node), P.right);
}

export function boot() {}
export function draw(node) {
  if (!P) { build(node); show(me().view); sides(); }
  paint(); P.table.fresh();
}
export function sound() { if (audio && on?.hls) audio.volume = D().set.vol ** 2; }
