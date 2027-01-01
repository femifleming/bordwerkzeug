// The discover page: left what the library still holds, right what is outside it, in the middle the one that is open.
import * as T from './taste.js';
import { look, findKey } from './finds.js';
import { S, ask, D, save, Board, foot, playList, sendMany, sign, long, addPlaylist, redraw, menu } from './app.js';
import { $, el, row, clear, toast, spaced, typewriter, countTo, rise } from './fx.js';

const WEEK = 7 * 86400e3;
export function weekly() { // made on the first look in a new week, then left alone
  const d = D(), week = T.weekOf(), w = d.weekly;
  if (w?.week === week && w.ids.some((i) => S.byId.has(i))) return w;
  const ids = T.weekly(S.songs, S.taste, week, w?.old?.flat() || []); if (!ids.length) return w || { ids: [], week };
  d.weekly = { ...w, id: 'weekly', kind: 'fixed', name: 'discover weekly', week, ids, old: [ids, ...(w?.old || [])].slice(0, 6) }; save(); return d.weekly;
}
let seed = Date.now() | 0, open = 'weekly', V = null, busy = null, memo = {};
const F = () => (D().finds ||= { at: 0, items: [], gone: [], kept: [] });
const inside = () => [['weekly', 'discover weekly', '30 songs, new on mondays'], ['might', 'you might like', 'hardly played, close to your taste'], ['ago', 'been a while', 'loved once, not heard for months'], ...S.taste.top('a', 9, 3).slice(0, 5).map(([a]) => ['because:' + a, a, 'others who sound close'])];
const outside = () => { const n = (k) => F().items.filter((x) => !k || x.kind === k).length; return [['out:', 'everything', 'all that was found', n()], ['out:labels', 'labels you like', 'what else they put out', n('labels')], ['out:artists', 'artists you like', 'records you do not have', n('artists')], ['out:near', 'close to them', 'others that people hear beside them', n('near')], ['out:tags', 'niches', 'new and loved under your tags', n('tags')], ['out:kept', 'kept', 'to come back to', F().kept.length]]; };
const idsFor = (k) => (k === 'weekly' ? weekly().ids.filter((i) => S.byId.has(i)) : (memo[k] ??= k === 'might' ? T.mightLike(S.songs, S.taste, seed) : k === 'ago' ? T.longAgo(S.songs, S.taste, seed) : T.because(S.songs, k.slice(8), S.taste, seed)));
export const stale = () => { memo = {}; };

export async function goLook() {
  if (busy) { busy.stop = true; return; } const me = (busy = { stop: false, now: 'asking' }), f = F(), known = new Set([...f.items, ...f.kept].map(findKey).concat(f.gone)); let n = 0, slow = 0; redraw();
  try {
    const r = await look({ songs: S.songs, taste: S.taste, hosts: S.hosts || {}, token: D().set.token, web: (url, body) => ask('web', { url, body, token: D().set.token }), stopped: () => me.stop,
      say: (t) => { me.now = t; if (V) V.now.textContent = t; }, add: (x) => { const k = findKey(x); if (known.has(k)) return; known.add(k); f.items.unshift(x); n++; if (S.page === 'discover' && performance.now() - slow > 3000) { slow = performance.now(); draw(); } } });
    f.items.splice(240); if (n) f.at = Date.now(); save(); toast(n ? `${n} things to listen to${r.failed.length ? '; no answer from ' + r.failed.join(', ') : ''}` : r.failed.length ? 'no answer from ' + r.failed.join(', ') : 'nothing new found');
  } catch (e) { toast('looking: ' + e.message); } finally { busy = null; if (S.page === 'discover') draw(); }
}
const draw = () => drawDiscover();
export function drawDiscover(fresh) {
  if (!V) { V = { left: el('aside.side'), right: el('aside.side.flip'), name: el('div.name'), num: el('div.num'), sub: el('div.sub'), acts: el('div.acts'), finds: el('div.finds'), now: el('div.hint') }; V.board = new Board({ name: () => V.title }); $('#pg-discover').append(V.left, el('div.mainfield', {}, el('div.top', {}, V.num, V.name, V.sub), V.acts, V.board.node, V.finds), V.right); }
  // once it has been asked to look, it looks again by itself every week
  if (F().at && Date.now() - F().at > WEEK && !busy) goLook();
  const tile = ([k, n, what, c]) => { const r = row(n, c ?? '', () => { open = k; drawDiscover(true); }, { cls: open === k ? 'on' : '' }); r.append(el('div.what', { text: what })); r.classList.add('tall'); return r; };
  const L = inside(), O = outside(), why = (k) => S.taste.top(k, 5, 4).map((x) => x[0]).join(', ');
  clear(V.left).append(el('div.cap', { text: 'in your library' }), ...L.slice(0, 3).map(tile), el('div.cap', { text: 'because you like' }), ...L.slice(3).map(tile), el('div.cap', { text: 'it goes by' }), el('div.hint', { text: `favourites, plays, skips and what you play here.\nright now: ${why('t') || 'nothing yet'}` }));
  clear(V.right).append(el('div.cap', { text: 'outside of it' }), ...O.map(tile), el('div.cap', { text: 'look' }), row(busy ? 'stop looking' : 'look for more', '', goLook), (V.now.textContent = busy?.now || (F().at ? 'last looked ' + new Date(F().at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }).toLowerCase() + ', again every week' : 'asks bandcamp, listenbrainz, musicbrainz, and discogs if you gave a token. names of labels, artists and tags are sent, nothing else.'), V.now));
  const out = open.startsWith('out:'), at = (out ? O : L).find((x) => x[0] === open) || L[0]; V.title = out || at[0] !== open || ['weekly', 'might', 'ago'].includes(at[0]) ? at[1] : 'because of ' + at[1]; V.board.node.style.display = out ? 'none' : ''; V.finds.style.display = out ? '' : 'none';
  if (fresh) typewriter(V.name, V.title); else if (!V.name._tw) V.name.textContent = V.title;
  if (!out) {
    const ids = idsFor(at[0]).filter((i) => S.byId.has(i)), w = at[0] === 'weekly' && D().weekly; if (fresh) countTo(V.num, ids.length); else V.num.textContent = spaced(ids.length); V.sub.textContent = w ? 'week of ' + new Date(w.week + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }).toLowerCase() : long(ids);
    clear(V.acts).append(...[row('play', '', () => playList(ids, V.title)), row('keep as a playlist', '+', () => addPlaylist({ kind: 'fixed', name: w ? `weekly ${w.week}` : V.title, ids: [...ids] }, true)), w ? row('send to Music', w.sent ? (w.sentIds === sign(ids) ? 'up to date' : 'changed') : '>', () => sendMany([w])) : row('others', '', () => { seed = (Math.random() * 1e9) | 0; memo = {}; drawDiscover(true); })]);
    V.board.set(ids, fresh);
  } else drawFinds(at, fresh);
  foot();
}
function drawFinds([k], fresh) {
  const f = F(), kept = k === 'out:kept', list = kept ? f.kept : f.items.filter((x) => k === 'out:' || 'out:' + x.kind === k); V.num.textContent = spaced(list.length); V.sub.textContent = kept ? 'kept' : 'not in your library';
  const put = (x, from, to) => { const i = from.indexOf(x); if (i >= 0) from.splice(i, 1); if (to) to.unshift(to === f.gone ? findKey(x) : x); f.gone.splice(3000); save(); drawDiscover(); };
  clear(V.acts).append(row(busy ? 'stop looking' : 'look for more', busy ? '' : f.at ? '' : 'start', goLook), list.length ? row('copy as text', '', () => navigator.clipboard.writeText(list.map((x) => `${x.artist}${x.title ? ' - ' + x.title : ''}  ${x.link}`).join('\n')).then(() => toast('copied'), () => toast('could not copy'))) : null);
  const y = V.finds.scrollTop; clear(V.finds); if (!list.length) V.finds.append(el('div.empty', { text: kept ? 'nothing kept yet.' : busy ? 'looking. it asks slowly, so this takes about two minutes.' : 'nothing here yet.\npress look for more.' }));
  const find = (site, x) => ({ discogs: 'https://www.discogs.com/search/?q=', bandcamp: 'https://bandcamp.com/search?q=', youtube: 'https://www.youtube.com/results?search_query=' }[site] + encodeURIComponent(`${x.artist} ${x.title}`.trim()));
  for (const x of list) {
    const more = (e) => { e.preventDefault(); menu(e, [`${x.artist} ${x.title}`.toLowerCase().slice(0, 40), ...['discogs', 'bandcamp', 'youtube'].map((s) => ['look on ' + s, '', () => ask('open', { url: find(s, x) })]), kept ? ['take out', '', () => put(x, f.kept, null)] : ['not for me', '', () => put(x, f.items, f.gone)]]); };
    V.finds.append(el('div.find', { oncontextmenu: more }, el('button.no', { text: kept ? 'take out' : 'not for me', onclick: () => (kept ? put(x, f.kept, null) : put(x, f.items, f.gone)) }), el('button.who', { text: x.artist || '-', onclick: () => ask('open', { url: x.link }) }), el('button.why', { text: x.why, onclick: more }), el('button.what', { text: x.title || 'anything', onclick: () => ask('open', { url: x.link }) }), kept ? el('button.yes', { text: 'more', onclick: more }) : el('button.yes', { text: 'keep', onclick: () => put(x, f.items, f.kept) })));
  }
  V.finds.scrollTop = fresh ? 0 : y; if (fresh) rise(V.finds.children);
}
