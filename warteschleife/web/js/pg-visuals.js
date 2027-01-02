// The page with the pictures: which one is shown, in groups; favourites, changing by itself, two pictures as one, sound from outside.
import { VISUALS, PALETTES, GROUPS, WAYS, Visuals, canMix, everything } from './visuals.js';
import { loadPictures } from './pics.js';
await loadPictures();
import { ask, D, S, save, menu, foot, song, toggle } from './app.js';
import { $, el, clear, toast, motion } from './fx.js';
import { ordered, sortable, tabs, style } from './ui.js';
import { live, listen, ctx } from './sound.js';
import { nudge, offset } from './clip.js';
let vis = null, host = null, bar = null, since = Date.now(), seen = 0, hide = 0;
const FAV = 'favourites', ALL = 'all';
/** what this page remembers; the picture and the palette are in D().set.visual and .palette */
const START = { group: '', favs: [], tour: 'off', every: 45, morph: false, way: 'by itself', length: 20, partners: 'random', input: 1, res: 0 };
const my = () => { const m = D().set.visuals ||= {}; for (const k in START) m[k] ??= Array.isArray(START[k]) ? [] : START[k]; return m; };
const groups = () => [FAV, ...new Set(VISUALS.map((n) => GROUPS[n])), ALL];
const inside = (g) => g === ALL ? ordered('visuals-all', everything()) : g === FAV ? ordered('visuals-fav', my().favs.filter((n) => VISUALS.includes(n))) : ordered('visuals-' + g, VISUALS.filter((n) => GROUPS[n] === g));
const show = (n) => { if (!n) return; since = Date.now(); D().set.visual = n; save(); draw(); };
const RES = [[0, 'screen'], [1080, '1080p'], [1440, '1440p'], [2160, '4K']];
const put = (k, v) => { my()[k] = v; save(); draw(); };
/** the list that "by itself" and random partners choose from */
const pool = (w = my().tour) => { const l = inside(w === FAV ? FAV : w === ALL ? ALL : my().group); return l.length ? l : everything(); };
const other = (l) => { const k = l.filter((n) => n !== D().set.visual); return k[Math.random() * k.length | 0]; };

function make() {
  my().morph = false; // morph is asked for each time: a stray m left it on for good, and pictures changed without being asked
  style('visuals'); vis = new Visuals($('#canvas')); vis.res = my().res;  vis.resize(); const pg = $('#pg-visuals'); host = el('div', { id: 'vis-html' }); $('#canvas').after(host); vis.host = host; vis.song = song(); vis.onmorph = () => name(); bar = $('#vis-tabs');
  const only = () => { document.body.classList.toggle('full'); fit(); }; for (const n of [$('#canvas'), host]) n.ondblclick = only; make.only = only;
  // the controls go when the mouse rests, and the picture takes their place
  addEventListener('pointermove', wakeBar, { passive: true }); addEventListener('pointerdown', wakeBar, { passive: true }); new ResizeObserver(fit).observe(bar); new ResizeObserver(fit).observe(pg); setInterval(turn, 1000);
  addEventListener('keydown', (e) => {
    if (S.page !== 'visuals' || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('#menu.on')) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], leap = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { const l = pool('group'), i = l.indexOf(D().set.visual); show(l[(i + step + l.length) % l.length]); }
    else if (leap) { const g = ordered('visuals-groups', groups()).filter((x) => inside(x).length); my().group = g[(g.indexOf(my().group) + leap + g.length) % g.length]; show(inside(my().group)[0]); }
    else if (e.key === 'm') { put('morph', !my().morph); toast(my().morph ? 'morph on: two pictures as one (m turns it off)' : 'morph off'); } else if (e.key === 'f') only(); else if ((e.key === '.' || e.key === ',') && GROUPS[D().set.visual] === 'video') { nudge(e.key === '.' ? .25 : -.25); draw(); } else if (e.key === 'Escape') setTimeout(fit); else if (e.key === ' ' && bar.contains(document.activeElement)) toggle(); else return;
    e.preventDefault(); wakeBar();
  });
}
const quiet = () => document.body.classList.contains('full');
/** the picture shrinks a little to make room for the controls; its own size in pixels stays, so nothing starts again */
function fit() { const pg = $('#pg-visuals'), H = pg.clientHeight, k = !H || quiet() || pg.classList.contains('rest') ? 1 : Math.max(.5, (H - bar.offsetHeight) / H); pg.style.setProperty('--k', k); }
function wakeBar() { if (S.page !== 'visuals') return; const pg = $('#pg-visuals'); if (pg.classList.contains('rest')) { pg.classList.remove('rest'); fit(); } clearTimeout(hide); hide = setTimeout(rest, 3000); }
function rest() { if (S.page !== 'visuals') return; if (document.querySelector('#menu.on') || (!document.body.classList.contains('full') && (bar.matches(':hover') || bar.contains(document.activeElement))) || document.body.classList.contains('dragging')) return void (hide = setTimeout(rest, 1500)); $('#pg-visuals').classList.add('rest'); fit(); }
function turn() { const m = my(); if (m.tour === 'off' || m.morph || S.page !== 'visuals' || !(S.playing || live.on) || Date.now() - since < m.every * 1000) return; if (vis.hit > .5 || Date.now() - since > m.every * 1000 + 4000) show(other(pool())); }
function name() { const n = $('#vis-name'); if (!n) return; const p = my().morph && vis.pair; n.textContent = p ? `${p.a}  ×  ${p.b}, ${p.way}` : vis.info(D().set.visual); }

export function draw() {
  ask('awake', { on: true }).catch(() => {}); // no screensaver or display sleep while the pictures play
  if (!vis) make(); const set = D().set, m = my(); if (!VISUALS.includes(set.visual)) set.visual = 'alchemy'; const now = set.visual; if (!groups().includes(m.group)) m.group = GROUPS[now];
  vis.song = song(); vis.palette(set.palette); vis.calm(!motion()); vis.start(); vis.set(now); const pick = m.partners === 'random' ? pool('group') : m.partners === ALL ? everything() : m.partners === FAV ? pool(FAV) : m.partners;
  const same = vis.morph.on === m.morph && vis.morph.way === m.way && String(vis.morph.pool) === String(pick); Object.assign(vis.morph, { on: m.morph, way: m.way, length: m.length, pool: pick }); if (!same) { vis.M = null; vis.wake(); }
  const tab = (t, fn, on, title = '') => el('button.tab' + (on ? '.on' : ''), { text: t, title, onclick: fn }), choose = (head, items, on, fn) => (e) => menu(e, [head, ...items.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return [String(t), v === on ? '•' : '', () => fn(v)]; })]);
  const G = el('div.vg'), P = el('div.vp'), heart = (n) => { m.favs = m.favs.includes(n) ? m.favs.filter((x) => x !== n) : [...m.favs, n]; save(); draw(); };
  tabs(G, 'visuals-groups', groups().map((id) => ({ id })), m.group, (g) => put('group', g));
  const list = inside(m.group), key = m.group === ALL ? 'visuals-all' : m.group === FAV ? 'visuals-fav' : 'visuals-' + m.group;
  P.append(...list.map((n) => { const b = tab(n, () => show(n), n === now, vis.info(n)); b.dataset.id = n; if (m.favs.includes(n)) b.classList.add('fav'); b.oncontextmenu = (e) => { e.preventDefault(); menu(e, [n, [m.favs.includes(n) ? 'no longer a favourite' : 'favourite', '♥', () => heart(n)], canMix(n) && n !== now ? ['morph with this one', '', () => { m.partners = [now, n]; put('morph', true); }] : null].filter(Boolean)); }; return b; })); if (!list.length) P.append(el('span.hint', { text: 'no favourites yet: right click a picture, or the heart below' })); sortable(key, P);
  const every = (s) => s < 60 ? s + ' s' : s / 60 + ' min', on = (e, head, items) => menu(e, [head, ...items]);
  const L = el('div.vl', {}, el('div', {},
    tab('size: ' + (m.res ? RES.find((r) => r[0] === m.res)[1] : 'screen'), choose('how many pixels', RES, m.res, (r) => { vis.res = r; put('res', r); vis.resize(); })),
    tab('colours: ' + set.palette, choose('colours', PALETTES, set.palette, (p) => { set.palette = p; save(); draw(); })),
    tab(m.tour === 'off' ? 'change by itself' : `${m.tour}, ${every(m.every)}`, (e) => on(e, 'change by itself', [...['off', 'group', FAV, ALL].map((x) => [x === 'group' ? 'within the group' : x, x === m.tour ? '•' : '', () => put('tour', x)]), ...[15, 30, 45, 90, 180, 300].map((s) => ['every ' + every(s), s === m.every ? '•' : '', () => put('every', s)])]), m.tour !== 'off'),
    tab('♥', () => heart(now), m.favs.includes(now), 'favourite')),
  el('span.hint', { id: 'vis-name' }), el('div', {}, tab('morph', () => put('morph', !m.morph), m.morph, 'two pictures as one: key m'), tab(live.on ? 'outside: on' : 'sound from outside', inputs, live.on), tab('only the picture', () => { make.only(); toast('esc brings everything back'); }, false, 'key f, or a double click')));
  const more = el('div.vm'); if (m.morph) more.append(
    tab('way: ' + m.way, choose('how they come together', ['by itself', ...WAYS], m.way, (w) => put('way', w))), tab('length: ' + every(m.length), choose('how long', [6, 10, 20, 40, 60, 120].map((s) => [s, every(s)]), m.length, (s) => put('length', s))),
    tab('with: ' + (Array.isArray(m.partners) ? m.partners.join(' and ') : m.partners === 'random' ? 'this group' : m.partners), (e) => on(e, 'partners', [...[['random', 'any of this group'], [FAV, 'any favourite'], [ALL, 'any picture']].map(([v, t]) => [t, v === m.partners ? '•' : '', () => put('partners', v)]), ...list.filter((n) => n !== now && canMix(n)).map((n) => ['always ' + n, m.partners.includes?.(n) && Array.isArray(m.partners) ? '•' : '', () => put('partners', [now, n])])])));
  if (m.morph && !canMix(now)) more.append(el('span.hint', { text: 'this picture cannot be mixed; it stays as it is' }));
  const out = el('div.vm'); if (GROUPS[now] === 'video') { const at = offset(), move = (d) => () => { nudge(d); draw(); }; out.append(tab('video is late', move(.25), false, 'the video jumps a quarter of a second ahead: key .'), tab(`video ${at > 0 ? '+' : ''}${at} s`, (e) => on(e, 'for a video with an intro; kept for this song', [...[30, 10, 5, 1, -1, -5, -10, -30].map((d) => [`${d > 0 ? 'ahead' : 'back'} ${Math.abs(d)} s`, '', move(d)]), ['as it came', at ? '' : '•', move(0)]]), !!at), tab('video is early', move(-.25), false, 'the video goes a quarter of a second back: key ,')); } if (live.on) out.append(tab('quieter', () => gain(-3)), el('span.hint.on', { text: `the pictures listen to ${live.name}, ${(20 * Math.log10(m.input)).toFixed(0)} dB` }), tab('louder', () => gain(3)), tab('stop', () => { live.close(); draw(); }));
  clear(bar).append(G, P, L, ...[more, out].filter((x) => x.children.length)); name(); foot(); wakeBar(); if (live.on) hear();
}
const gain = (db) => { const m = my(); m.input = Math.max(.1, Math.min(16, m.input * 10 ** (db / 20))); live.gain = m.input; if (live.node) live.node.gain.value = m.input; save(); draw(); };
/** the app sends frames only while a song sounds; an input has to be heard without one */
function hear() { cancelAnimationFrame(seen); seen = requestAnimationFrame(function f() { if (!live.on || S.page !== 'visuals') return; if (performance.now() - fed > 100) feed(listen(), ctx.currentTime); seen = requestAnimationFrame(f); }); }
async function inputs(e) {
  const at = { clientX: e.clientX, clientY: e.clientY, currentTarget: e.currentTarget, target: e.target, preventDefault() {}, stopPropagation() {} };
  const open = async (id) => { try { live.gain = my().input; await live.open(id); toast('the pictures listen to ' + live.name + '. it is not played.'); } catch (x) { toast(x.name === 'NotAllowedError' ? 'no permission: system settings, privacy, microphone, then switch on warteschleife' : 'this input does not open: ' + x.message); } draw(); };
  let l = []; try { l = await live.list(); } catch {}
  // before the first permission macOS gives no names
  menu(at, ['pictures listen to', ...(l.some((d) => d.label) ? l.map((d) => [d.label || 'input', live.on && live.name === d.label ? '•' : '', () => open(d.deviceId)]) : [['the input chosen in system settings', '', () => open('')]]), live.on ? ['the music again', '', () => { live.close(); draw(); }] : ['the music', '•', () => {}]]);
}
let fed = -1e9;
function feed(f, t) { fed = performance.now(); vis?.feed({ ...f, bands: Uint8Array.from(f.bands), wl: Int8Array.from(f.wl), wr: Int8Array.from(f.wr), beat: live.on ? 0 : song()?.bpm || 0, t }); }
export const leave = () => { ask('awake', { on: false }).catch(() => {}); vis?.stop(); clearTimeout(hide); $('#pg-visuals').classList.remove('rest'); };
export const onSong = (s) => { if (vis) vis.song = s || song(); if (vis && S.page === 'visuals' && GROUPS[D().set.visual] === 'video') draw(); };
export const sound = feed;
/** for tests */
export const engine = () => vis;
