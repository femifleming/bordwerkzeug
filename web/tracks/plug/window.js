// plug's window lessons, without drawing anything (so node can test it too): run the learner's
// JavaScript, then ask its layout( ) for rectangles at many window sizes, its health( ) what the footer
// would say over a made-up minute, or its fitText( ) which status fits beside the rec button.
// All of it after Neurosonde's own window (~/neural-instrument: Editor.cpp resized(), ui/MapView.h,
// ui/HealthView.h, tests/AcceptanceTest.cpp uiSweep).

/** the window sizes a sweep tries: small, laptop, big, wide and tall */
export const SIZES = [[800, 500], [1024, 640], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440], [2560, 1600], [1280, 1600], [2560, 800], [900, 1400]];

/** Neurosonde draws on a canvas at least 1280 x 800 and zooms it to fit the window (Editor::resized) */
export function designSize(w, h) {
  const scale = Math.max(0.25, Math.min(w / 1280, h / 800));
  return { vw: Math.max(1280, Math.round(w / scale)), vh: Math.max(800, Math.round(h / scale)), scale };
}

/** text width in the status font: monospace, 10 px, every character 6 px wide */
export const measure = s => String(s).length * 6;

// ------------------------------------------------------------------ running the learner's code

export async function runWindow(code, step = {}, print = null) {
  const prints = [];
  const say = (...a) => { const l = a.map(x => (typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x))).join(' '); prints.push(l); if (print) print(l); };
  const names = step.exports || [];
  const tail = `\n;return {${names.map(n => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ')}}`;
  let fns = {};
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const f = new AsyncFunction('print', 'designSize', 'SIZES', 'measure', '"use strict";\n' + code + tail);
    fns = (await f(say, designSize, SIZES.map(s => s.slice()), measure)) || {};
  } catch (e) {
    const line = (String(e && e.stack).match(/<anonymous>:(\d+)/) || [])[1];
    return { ok: false, error: String((e && e.message) || e), line: line ? line - 3 : undefined, prints, output: prints.join('\n'), code, fns: {} };
  }
  return { ok: true, prints, output: prints.join('\n'), code, fns };
}

/** call one of the learner's functions; an error comes back as a string */
export function call(r, name, ...args) {
  const f = r.fns && r.fns[name];
  if (typeof f !== 'function') return { error: `I can't find a function called ${name}: is it spelled the same?` };
  try { return { value: f(...args) }; } catch (e) { return { error: `${name}(…) broke: ${e.message}` }; }
}

// ------------------------------------------------------------------ rectangles

export const isRect = r => !!r && typeof r === 'object' && ['x', 'y', 'w', 'h'].every(k => typeof r[k] === 'number' && isFinite(r[k]));
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const within = (r, o) => r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h;
export const show = r => `{x ${r.x}, y ${r.y}, w ${r.w}, h ${r.h}}`;
const C = (x, y, w, h) => ({ x, y, w, h });

/** what's wrong with one layout's rectangles at one size (cells live inside the map; "rest"/"middle" hold others) */
export function problemsOf(rects, vw, vh) {
  const out = [], win = C(0, 0, vw, vh);
  const named = Object.entries(rects || {}).filter(([k, v]) => k !== 'cells' && isRect(v));
  for (const [k, v] of named) if (!within(v, win)) out.push(`${k} ${show(v)} sticks out of the ${vw}×${vh} window`);
  for (let i = 0; i < named.length; i++) for (let j = i + 1; j < named.length; j++)
    if (overlap(named[i][1], named[j][1])) out.push(`${named[i][0]} and ${named[j][0]} overlap`);
  const cells = Array.isArray(rects && rects.cells) ? rects.cells.filter(isRect) : [];
  if (cells.length) {
    const others = named.filter(([k]) => k !== 'map');
    for (const [k, v] of others) { const c = cells.find(c => overlap(c, v)); if (c) { out.push(`a cell of the grid is under the ${k}`); } }
    if (rects.map && cells.some(c => !within(c, rects.map))) out.push('a cell sticks out of the map');
    if (cells.some(c => c.w !== c.h)) out.push('the cells aren\'t square');
  }
  return out;
}

// the reference layout (what the lessons build): the checks compare against it
export function refLayout(w, h, { reserve = true, footerAt = null } = {}) {
  const area = C(0, 0, w, h);
  const header = C(0, 0, w, 36); area.y += 36; area.h -= 36;
  const footer = C(0, footerAt == null ? h - 28 : footerAt, w, 28); area.h -= 28;
  area.x += 14; area.w -= 14;
  const left = C(area.x, area.y, 262, area.h); area.x += 262; area.w -= 262;
  area.w -= 14;
  const right = C(area.x + area.w - 262, area.y, 262, area.h); area.w -= 262;
  const middle = C(area.x, area.y, area.w, area.h);
  const hud = C(Math.round((w - 660) / 2), h - 30 - 182, 660, 182);
  const bottomReserve = h - hud.y + 10;
  const map = reserve ? C(area.x, area.y, area.w, h - bottomReserve - area.y) : middle;
  const cell = Math.floor(Math.min(map.w, map.h) / 16), side = cell * 16;
  const gx = map.x + Math.floor((map.w - side) / 2), gy = map.y + Math.floor((map.h - side) / 2);
  const cells = [];
  for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) cells.push(C(gx + c * cell, gy + r * cell, cell, cell));
  return { header, footer, left, right, middle, hud, map, cells };
}
/** two broken layouts a good sweep must catch: the 1.3 hud over the map, and a footer off the bottom */
export const brokenHud = (w, h) => { const r = refLayout(w, h, { reserve: false }); delete r.middle; return r; };
export const brokenFooter = (w, h) => { const r = refLayout(w, h, { footerAt: h - 20 }); delete r.middle; return r; };

/** every size, through designSize, into one layout function: a list of problems (empty: all good) */
export function sweepAll(layout, pick = null) {
  const out = [];
  for (const [w, h] of SIZES) {
    const { vw, vh } = designSize(w, h);
    let rects;
    try { rects = layout(vw, vh); } catch (e) { out.push(`${w}×${h}: layout broke: ${e.message}`); continue; }
    if (!rects || typeof rects !== 'object') { out.push(`${w}×${h}: layout gave back nothing`); continue; }
    const use = pick ? Object.fromEntries(Object.entries(rects).filter(([k]) => pick.includes(k))) : rects;
    for (const p of problemsOf(use, vw, vh)) out.push(`${w}×${h}: ${p}`);
  }
  return out;
}

// ------------------------------------------------------------------ health

export const RANK = { ok: 0, recovering: 1, damaged: 2 };

/** a made-up 40 seconds of Neurosonde's counters, one reading every quarter second */
export function scenario() {
  const out = [];
  for (let i = 0; i < 160; i++) {
    const t = i / 4;
    let age = 0.3, newRecoveries = 0, newRejected = 0;
    if (t >= 5 && t < 10 && i % 2 === 0) newRejected = 1;                 // a few frames rejected, on and off
    if (t >= 13 && t < 19) age = t - 13 + 0.25;                             // no new weights for six seconds
    if (t === 22) newRecoveries = 1;                                        // one recovery
    if (t >= 27 && t < 35) age = 2.4 + 1.2 * Math.sin((t - 27) * 3.1);     // updates arriving late, hovering near 3 s
    out.push({ t, newRecoveries, newRejected, age: Math.round(age * 100) / 100 });
  }
  return out;
}
export function refRaw(c) {
  if (c.age > 5 || c.newRejected > 10) return 'damaged';
  if (c.newRecoveries > 0 || c.newRejected > 0) return 'recovering';
  return 'ok';
}
export const refStale = (age, was) => (was ? age > 1 : age > 3);
export function refHealth(state, c, t, hold = 2) {
  const now = refRaw(c);
  if (RANK[now] >= RANK[state.shown]) { state.shown = now; state.calmSince = null; }
  else {
    if (state.calmSince === null) state.calmSince = t;
    if (t - state.calmSince >= hold) { state.shown = now; state.calmSince = null; }
  }
  return state.shown;
}
/** run a word-per-reading function over the scenario: the words, and how often they changed */
export function track(fn) {
  const words = [];
  for (const c of scenario()) words.push(fn(c));
  let changes = 0;
  for (let i = 1; i < words.length; i++) if (words[i] !== words[i - 1]) changes++;
  return { words, changes };
}
export function tracks(r) {
  const rows = [], sc = scenario();
  if (r.fns.rawWord) { try { rows.push({ name: 'rawWord', ...track(c => r.fns.rawWord({ ...c })) }); } catch (e) { rows.push({ name: 'rawWord', error: e.message }); } }
  if (r.fns.stale) { try { let was = false; rows.push({ name: 'stale', ...track(c => (was = !!r.fns.stale(c.age, was)) ? 'stale' : 'fresh') }); } catch (e) { rows.push({ name: 'stale', error: e.message }); } }
  if (r.fns.health) { try { const st = { shown: 'ok', calmSince: null }; rows.push({ name: 'health', ...track(c => r.fns.health(st, { ...c }, c.t)) }); } catch (e) { rows.push({ name: 'health', error: e.message }); } }
  return { rows, ages: sc.map(c => c.age), times: sc.map(c => c.t) };
}

// ------------------------------------------------------------------ fitting text

/** Neurosonde's header status (1.3): the frames dropped first, then the steps, so it never runs into rec */
export const STATUS = ['learning  /  19.1k steps  /  2.3M frames', 'learning  /  19.1k steps', 'learning'];
export const FIT_WIDTHS = [260, 186, 120, 40];
export function refFit(cands, width, m) {
  let best = '';
  for (const c of cands) if (m(c) <= width && m(c) > m(best)) best = c;
  return best;
}
export function refCompact(v) {
  return v >= 1000000 ? (v / 1e6).toFixed(1) + 'M' : v >= 10000 ? (v / 1e3).toFixed(1) + 'k' : String(v);
}

/** what the bench draws for a run: a layout at one size, the health rows, or the header at four widths */
export function viewOf(r, size = [1280, 800]) {
  if (!r || !r.ok) return null;
  if (typeof r.fns.layout === 'function') {
    const { vw, vh } = designSize(size[0], size[1]);
    try {
      const rects = r.fns.layout(vw, vh);
      return { kind: 'layout', size, vw, vh, rects: rects || {}, problems: problemsOf(rects, vw, vh) };
    } catch (e) { return { kind: 'layout', size, vw, vh, rects: {}, problems: [], error: e.message }; }
  }
  if (r.fns.rawWord || r.fns.stale || r.fns.health) return { kind: 'health', ...tracks(r) };
  if (typeof r.fns.fitText === 'function') {
    return { kind: 'fit', rows: FIT_WIDTHS.map(w => { const g = call(r, 'fitText', STATUS.slice(), w, measure); return { width: w, text: g.error ? '' : String(g.value == null ? '' : g.value), error: g.error }; }) };
  }
  return null;
}
