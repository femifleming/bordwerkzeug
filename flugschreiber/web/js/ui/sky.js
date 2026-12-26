// The planets in the planner: which of them run backwards, when they turn, and what of yours falls into it. The page
// has two drawings: a year of the zodiac, each planet a line that sinks where it runs backwards, and the loop the
// chosen one makes in the sky, a square a day. Everything is worked out in core/sky.js; planner.js asks for the parts.
import { S, set, on } from './state.js';
import { el, $, clear, svg, motion, countTo, rise } from './fx.js';
import { todayIso } from '../core/model.js';
import * as K from '../core/sky.js';

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FAST = ['mercury', 'venus', 'mars'];
const dayNo = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const isoOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
const plus = (iso, n) => isoOf(dayNo(iso) + n);
const dm = (iso) => `${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]}` + (iso.slice(0, 4) !== todayIso().slice(0, 4) ? ` ${iso.slice(0, 4)}` : '');
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const glyph = (p) => el('i.sk-g', { text: K.GLYPHS[p] + '\uFE0E', 'aria-hidden': 'true' });

export const skyOn = () => set().sky !== false;
export const planets = () => { const l = set().skyPlanets; return Array.isArray(l) ? K.PLANETS.filter((p) => l.includes(p)) : K.PLANETS; };
export const stations = (from, to) => (skyOn() ? K.stations(from, to, planets()) : []);
export const runs = (from, to) => (skyOn() ? K.retrogrades(from, to, planets()) : []);
export const say = (s) => `${s.planet} turns ${s.turns}`;
const chosen = () => (K.PLANETS.includes(S.ui.skyPlanet) ? S.ui.skyPlanet : null);

// what to look at when nobody has chosen: a quick planet that runs backwards now, else the next quick one to turn
function first() {
  const t = todayIso(), now = K.backwards(t, FAST)[0];
  if (now) return now.planet;
  const s = K.stations(t, plus(t, 800), FAST).find((x) => x.turns === 'retrograde');
  return s ? s.planet : 'mercury';
}
// the run a planet is in on a day, or its next one
const runAt = (p, iso) => K.retrogrades(iso, plus(iso, 900), [p])[0] || null;

// ---- in the timeline: a bar for every backward run, its marks moving backwards; a thin line for the shadow -----------
export function laneRows(from, to) {
  // the quick ones with their shadows on top, the slow ones packed below: their shadows last for months and say little
  const out = [], all = runs(from, to);
  let base = 0;
  for (const quick of [true, false]) {
    const ends = [];
    for (const r of all.filter((x) => FAST.includes(x.planet) === quick)) {
      const a = dayNo(quick ? r.shadowFrom : r.from), b = dayNo(quick ? r.shadowTo : r.to) + 2;
      let k = ends.findIndex((e) => e < a);
      if (k < 0) { k = ends.length; ends.push(0); }
      ends[k] = b;
      out.push([r, base + k]);
    }
    base += ends.length;
  }
  return { list: out, rows: base };
}
export function laneNode(r, X, top, open) {
  const t = todayIso(), a = X(dayNo(r.from)), b = X(dayNo(r.to) + 1), sa = X(dayNo(r.shadowFrom)), sb = X(dayNo(r.shadowTo) + 1);
  const on = r.from <= t && r.to >= t, w = Math.max(6, b - a), where = w > 235 ? ` ${K.inSign(r.fromLon)} to ${K.inSign(r.toLon)}` : '';
  const n = el('div.sk-run' + (on ? '.now' : '') + (r.to < t ? '.past' : ''), { tabindex: 0, role: 'button', data: { sky: r.id, planet: r.planet, fk: 'sky:' + r.id }, style: `left:${a}px;top:${top}px;width:${w}px`,
    title: `${r.planet} retrograde  ${dm(r.from)} to ${dm(r.to)}  ${K.inSign(r.fromLon)} to ${K.inSign(r.toLon)}`, 'aria-label': `${r.planet} retrograde, ${dm(r.from)} to ${dm(r.to)}` },
    el('i.sk-back'), w > 24 ? el('span.sk-lab', {}, glyph(r.planet), w > 84 ? el('b', { text: r.planet }) : null, where ? el('i', { text: where }) : null) : null);
  const go = (e) => { e.stopPropagation(); open(r); };
  n.addEventListener('click', go);
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
  return [!FAST.includes(r.planet) ? null : el('i.sk-shade', { style: `left:${sa}px;top:${top + 9}px;width:${Math.max(0, sb - sa)}px` }), n].filter(Boolean);
}

// ---- in a month: a mark on the day a planet turns, and a line under the days a quick one runs backwards ---------------
export function month(from, to) {
  const turns = new Map(), under = new Map();
  for (const s of stations(from, to)) { if (!turns.has(s.date)) turns.set(s.date, []); turns.get(s.date).push(s); }
  for (const r of runs(from, to)) if (FAST.includes(r.planet)) for (let n = Math.max(dayNo(from), dayNo(r.from)); n <= Math.min(dayNo(to), dayNo(r.to)); n++) { const k = isoOf(n); if (!under.has(k)) under.set(k, []); under.get(k).push(r.planet); }
  return { mark(cell, iso, open) {
    const t = turns.get(iso), u = under.get(iso);
    if (t) cell.append(el('span.sk-turn', { title: t.map((s) => `${say(s)}, ${K.inSign(s.lon)}`).join('; '), 'aria-label': t.map(say).join(', '), onclick: (e) => { e.stopPropagation(); open(t[0].planet); } }, t.map((s) => el('span' + (s.turns === 'direct' ? '.fwd' : ''), { data: { station: s.planet, turns: s.turns } }, glyph(s.planet), s.turns === 'direct' ? 'D' : 'R'))));
    if (u) cell.append(el('span.sk-under', { 'aria-hidden': 'true' }, u.map((p) => el('i', { data: { planet: p }, title: p + ' retrograde' }))));
  } };
}

// ---- in the agenda: a quiet row between the dates ---------------------------------------------------------------------
export function agendaRow(s, day, left, open) {
  const n = el('div.pl-dep.sk-dep', { tabindex: 0, role: 'button', data: { station: s.planet, turns: s.turns, fk: 'skyag:' + s.planet + s.date }, onclick: () => open(s.planet) },
    el('span.d', { text: day }), el('span.h', {}, glyph(s.planet)), el('span.t', { text: say(s) }), el('span.p', { text: K.inSign(s.lon) }), el('span.k', { text: 'sky' }), el('span.c', { text: left }));
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); open(s.planet); } });
  return n;
}

// ---- on the left: what runs backwards now, and the next turn ----------------------------------------------------------
export function drawNow(open) {
  if (!skyOn()) return null;
  const t = todayIso(), now = runs(t, t), next = stations(plus(t, 1), plus(t, 400))[0];
  if (!now.length && !next) return null;
  const line = (p, text, d, title, id) => {
    const n = el('div.pl-row.sk-row', { tabindex: 0, role: 'button', title, data: { sky: id, planet: p, fk: 'skyrow:' + id }, onclick: () => open(p) }, glyph(p), el('span.t', {}, el('b', { text })), el('span.d', { text: d }));
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); open(p); } });
    return n;
  };
  const quick = now.filter((r) => FAST.includes(r.planet)), slow = now.filter((r) => !FAST.includes(r.planet));
  return el('section.pl-sec', { id: 'pl-sky' }, el('div.lbl', { text: now.length ? 'retrograde now' : 'the sky' }),
    quick.map((r) => line(r.planet, `${r.planet}, ${K.inSign(K.place(r.planet, K.noon(t)).lon)}`, `until ${dm(r.to)}`, `${r.planet} retrograde since ${dm(r.from)}`, r.id)),
    slow.length ? line(slow[0].planet, slow.map((r) => r.planet).join(', '), slow.length === 1 ? `until ${dm(slow[0].to)}` : `${slow.length} slow ones`, slow.map((r) => `${r.planet} until ${dm(r.to)}`).join('; '), 'slow') : null,
    next ? line(next.planet, say(next), dm(next.date), `${say(next)} in ${K.inSign(next.lon)}`, 'next') : null);
}

// ---- the page ----------------------------------------------------------------------------------------------------------
let shown = 0, stop = null;             // which year is on show; what ends the moving square
export const step = (by) => { shown = by === 0 ? 0 : shown + by; };
on('page', () => { if (stop) stop(); });

// help: { items(from, to) -> what is in the planner, open(item), redraw(), change(key, value) }
export function drawSky(host, help, flap) {
  if (stop) stop();
  const t = todayIso(), p = chosen() || first(), run = runAt(p, t);
  const box = clear(host);
  if (!skyOn()) {
    box.append(el('div.sk-off', {}, el('p', { text: 'The planets are switched off in the planner.' }), el('button.btn', { id: 'sk-on', text: 'show them', onclick: () => help.change('sky', true) })));
    return;
  }
  const page = el('div', { id: 'sk' });
  box.append(page);

  // the figure: days to the next turn of the chosen planet
  const back = run && run.from <= t, at = run && (back ? run.to : run.from), n = run ? dayNo(at) - dayNo(t) : null;
  const fig = el('b.sk-fig', { id: 'sk-days', text: n === null ? '?' : String(n) });
  const head = el('div.sk-head', {},
    el('div.sk-count.corner', {}, fig, el('div.lbl', { text: n === 0 ? 'it turns today' : n === 1 ? 'day' : 'days' })),
    el('div.sk-say', {}, el('div.sk-name', {}, glyph(p), el('b', { text: p })),
      el('p', { id: 'sk-line', text: !run ? 'does not turn in the next two years' : back ? `is retrograde until ${dm(run.to)}, when it turns direct in ${K.inSign(run.toLon)}` : `turns retrograde on ${dm(run.from)} in ${K.inSign(run.fromLon)}, and direct on ${dm(run.to)} in ${K.inSign(run.toLon)}` }),
      run ? el('p.sk-dim', { text: `shadow from ${dm(run.shadowFrom)} to ${dm(run.shadowTo)}` }) : null));
  const tiles = el('div.sk-tiles', { role: 'radiogroup', 'aria-label': 'planet' }), tile = {};
  for (const q of K.PLANETS) {
    const pos = el('span.p'), dir = el('span.r');
    const b = el('button.sk-tile' + (q === p ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(q === p), tabindex: q === p ? 0 : -1, data: { planet: q, fk: 'skytile:' + q }, onclick: () => { S.ui.skyPlanet = q; help.redraw(); } }, glyph(q), el('span.w', { text: q }), pos, dir);
    tile[q] = { b, pos, dir };
    tiles.append(b);
  }
  tiles.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault(); e.stopPropagation();
    S.ui.skyPlanet = K.PLANETS[(K.PLANETS.indexOf(p) + by + 8) % 8];
    help.redraw(); $(`.sk-tile[data-planet="${S.ui.skyPlanet}"]`)?.focus();
  });
  const when = el('div.lbl', { id: 'sk-when' });
  page.append(head, el('div.sk-bar', {}, when), tiles);
  const showDay = (iso) => {
    when.textContent = (iso === t ? 'today, ' : '') + dm(iso);
    for (const q of K.PLANETS) {
      const ms = K.noon(iso), r = K.speed(q, ms) < 0;
      tile[q].pos.textContent = K.inSign(K.place(q, ms).lon);
      tile[q].dir.textContent = r ? 'retrograde' : 'direct';
      tile[q].b.classList.toggle('back', r);
    }
  };
  showDay(t);

  page.append(year(p, t, showDay, help), loop(p, run, t, help));
  if (flap) { if (n !== null) countTo(fig, n); rise([...page.children], { by: 6 }); }
}

// a year from left to right, the zodiac from bottom to top
function year(p, t, showDay, help) {
  const from = `${+t.slice(0, 4) + shown}-${t.slice(5, 7)}-01`, d0 = dayNo(from), d1 = d0 + 365, W = 1000, H = 300;
  const x = (n) => ((n - d0) / (d1 - d0)) * W, y = (lon) => H - (lon / 360) * H;
  const wrap = el('div.sk-year', { id: 'sk-year', role: 'img', 'aria-label': 'a year of the planets in the zodiac; the days they run backwards are drawn thick' });
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  let grid = '';
  for (let k = 1; k < 12; k++) grid += `M0 ${(k * H) / 12}H${W}`;
  g.append(svg('path.sk-grid', { d: grid }));
  let months = '';
  const names = el('div.sk-months');
  for (let n = d0; n < d1; n++) { const iso = isoOf(n); if (iso.endsWith('-01')) { if (n > d0) months += `M${x(n)} 0V${H}`; names.append(el('span.lbl', { style: `left:${x(n) / 10}%`, text: MON[+iso.slice(5, 7) - 1] + (n === d0 || iso.slice(5, 7) === '01' ? ' ' + iso.slice(0, 4) : '') })); } }
  g.append(svg('path.sk-grid', { d: months }));
  const all = K.PLANETS.filter((q) => q !== p).concat(p);            // the chosen one is drawn last, on top
  for (const q of all) {
    let fwd = '', back = '', was = null;
    for (const s of K.path(q, isoOf(d0), isoOf(d1 + 3), FAST.includes(q) ? 1 : 3)) {
      const X = x(dayNo(s.iso)).toFixed(1), Y = y(s.lon).toFixed(1), jump = !was || Math.abs(was.lon - s.lon) > 180;
      const to = (jump ? 'M' : 'L') + X + ' ' + Y, start = was && !jump ? `M${was.X} ${was.Y}` : '';
      fwd += to;
      if (s.back) back += (was && was.back ? '' : start) + (was && !was.back && start ? 'L' + X + ' ' + Y : to);
      was = { lon: s.lon, back: s.back, X, Y };
    }
    g.append(svg('path.sk-fwd' + (q === p ? '.on' : ''), { d: fwd }), svg('path.sk-bk' + (q === p ? '.on' : ''), { d: back, 'data-planet': q }));
  }
  wrap.append(g, names, el('div.sk-signs', {}, K.SIGNS.map((s, k) => el('span', { style: `bottom:${(k / 12) * 100}%`, text: s }))));
  if (dayNo(t) >= d0 && dayNo(t) < d1) wrap.append(el('i.sk-today', { style: `left:${x(dayNo(t)) / 10}%` }));
  // your own dates stand on the upper edge
  for (const i of help.items(isoOf(d0), isoOf(d1 - 1)).filter((i) => i.kind !== 'step' && !i.repeat).slice(0, 80)) wrap.append(el('button.sk-own' + (i.kind === 'deadline' ? '.dl' : ''), { type: 'button', tabindex: -1, style: `left:${x(dayNo(i.date)) / 10}%`, title: `${i.title}, ${dm(i.date)}`, 'aria-label': i.title, onclick: () => help.open(i) }));
  const cur = el('i.sk-cur'), tag = el('b.tag.sk-tag');
  wrap.append(cur, tag);
  const move = (e) => {
    const r = wrap.getBoundingClientRect(), f = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width)), iso = isoOf(d0 + Math.floor(f * (d1 - d0)));
    const pc = `${(x(dayNo(iso)) / 10).toFixed(2)}%`;
    cur.style.left = pc; tag.style.left = pc; tag.textContent = dm(iso); tag.classList.toggle('flip', f > 0.88);
    wrap.classList.add('over'); showDay(iso);
  };
  wrap.addEventListener('pointermove', move);
  wrap.addEventListener('pointerleave', () => { wrap.classList.remove('over'); showDay(t); });
  return wrap;
}

// the loop: a square for every day, larger where the planet runs backwards, and one that travels the path
function loop(p, run, t, help) {
  const sec = el('div.sk-low');
  if (!run) return sec;
  const pts = K.path(p, plus(run.shadowFrom, -6), plus(run.shadowTo, 6)), base = pts[0].lon;
  let last = 0;
  for (const s of pts) { let u = s.lon - base; while (u - last > 180) u -= 360; while (u - last < -180) u += 360; s.u = u; last = u; }
  const us = pts.map((s) => s.u), ls = pts.map((s) => s.lat), u0 = Math.min(...us), u1 = Math.max(...us), l0 = Math.min(...ls), l1 = Math.max(...ls);
  const W = 600, H = 210, m = 22, X = (u) => m + ((u - u0) / (u1 - u0)) * (W - 2 * m), Y = (l) => H - m - ((l - l0) / Math.max(0.01, l1 - l0)) * (H - 2 * m);
  const tall = ((H - 2 * m) / Math.max(0.01, l1 - l0)) / ((W - 2 * m) / (u1 - u0));
  const box = el('div.sk-loop', { id: 'sk-loop', data: { planet: p } });
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `the path of ${p} in the sky from ${dm(run.shadowFrom)} to ${dm(run.shadowTo)}` });
  g.append(svg('path.sk-line', { d: pts.map((s, i) => `${i ? 'L' : 'M'}${X(s.u).toFixed(1)} ${Y(s.lat).toFixed(1)}`).join('') }));
  const every = Math.max(1, Math.round(pts.length / 130));
  pts.forEach((s, i) => { if (i % every) return; const k = s.back ? 5 : 2; g.append(svg('rect' + (s.back ? '.b' : '.f'), { x: (X(s.u) - k / 2).toFixed(1), y: (Y(s.lat) - k / 2).toFixed(1), width: k, height: k })); });
  const mark = (iso, text, up) => {
    const s = pts.find((q) => q.iso === iso);
    if (!s) return;
    const x = X(s.u), right = x > W - 130;
    g.append(svg('path.sk-lead', { d: `M${x.toFixed(1)} ${Y(s.lat).toFixed(1)}V${up ? 12 : H - 8}` }));
    const l = svg('text', { x: right ? x - 5 : x + 5, y: up ? 17 : H - 9, 'text-anchor': right ? 'end' : 'start' }); l.textContent = text; g.append(l);
  };
  mark(run.from, `retrograde ${dm(run.from)}`, true);
  mark(run.to, `direct ${dm(run.to)}`, false);
  const here = svg('rect.sk-here', { width: 11, height: 11 }), day = el('b.tag', { id: 'sk-loopday' });
  const put = (i) => { const s = pts[Math.max(0, Math.min(pts.length - 1, i))]; here.setAttribute('x', (X(s.u) - 5.5).toFixed(1)); here.setAttribute('y', (Y(s.lat) - 5.5).toFixed(1)); day.textContent = dm(s.iso) + (s.back ? '  retrograde' : ''); day.classList.toggle('hot', s.back); };
  g.append(here);
  const now = pts.findIndex((s) => s.iso === t);
  put(now >= 0 ? now : pts.findIndex((s) => s.iso === run.from));
  box.append(el('div.sk-cap', {}, el('span.lbl', { text: 'its loop in the sky' }), day), g, el('div.hint', { text: `one square a day, forward to the right${tall > 1.5 ? `, height drawn ${Math.round(tall)} times larger` : ''}` }));
  if (motion()) {
    // two weeks a second; it waits a moment on the days it turns
    let id = 0, t0 = 0, held = 0, at = 0;
    const tick = (ms) => {
      if (!box.isConnected || S.ui.page !== 'planner') { stop = null; return; }
      id = requestAnimationFrame(tick);
      if (document.hidden || !document.hasFocus()) { t0 = ms; return; }
      const dt = Math.min(100, ms - (t0 || ms)); t0 = ms;
      if (held > 0) { held -= dt; return; }
      const was = Math.floor(at);
      at += (dt / 1000) * Math.max(14, pts.length / 14);
      if (at >= pts.length) { at = 0; held = 700; }
      const i = Math.floor(at);
      if (i !== was) { put(i); if (pts[i].iso === run.from || pts[i].iso === run.to || (was < i && pts.slice(was + 1, i).some((s) => s.iso === run.from || s.iso === run.to))) held = 900; }
    };
    id = requestAnimationFrame(tick);
    stop = () => { cancelAnimationFrame(id); stop = null; };
  }
  // what of yours falls into it
  const list = help.items(run.from, run.to).filter((i) => !i.done && i.date >= (run.from > t ? run.from : t) && i.date <= run.to);
  const mine = el('div.sk-mine', { id: 'sk-mine' }, el('div.lbl', { text: `yours while ${p} is retrograde` }));
  if (!list.length) mine.append(el('div.hint', { text: `nothing between ${dm(run.from > t ? run.from : t)} and ${dm(run.to)}` }));
  for (const i of list.slice(0, 8)) mine.append(el('button.sk-it', { type: 'button', data: { fk: 'skymine:' + i.key }, onclick: () => help.open(i) }, el('b', { text: i.title }), el('span', { text: dm(i.date) })));
  if (list.length > 8) mine.append(el('div.hint', { text: `and ${list.length - 8} more` }));
  mine.append(el('div.hint.sk-len', { text: `${days(dayNo(run.to) - dayNo(run.from))} long, ${Math.abs(Math.round(((run.fromLon - run.toLon + 540) % 360) - 180))}° back` }));
  sec.append(box, mine);
  return sec;
}
