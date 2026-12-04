// plug: two lessons about a plug-in's window, after Neurosonde's (the user's own neural plug-in):
//   window   a window that never overlaps: carving rectangles like JUCE's resized(), the floating hud,
//            the map's bottom reserve (the 1.3 fix), a 16 x 16 grid of square cells, and an overlap sweep
//   status   a status you can trust: one calm word from counters, hysteresis, a hold time, and a
//            status text that fits beside the rec button
// The bench is 'window' (benches.js); the maths and the reference answers are in window.js.
import { call, isRect, show, designSize, SIZES, refLayout, brokenHud, brokenFooter, sweepAll, problemsOf, scenario, refRaw, refHealth, track, refCompact, measure } from './window.js';

const not = r => (r.error ? `It stopped${r.line ? ` at line ${r.line}` : ''}: ${r.error.split('\n')[0]}` : null);
function cases(r, name, list) {
  for (const [args, want] of list) {
    const got = call(r, name, ...args.map(a => (a && typeof a === 'object' && !Array.isArray(a) ? { ...a } : a)));
    if (got.error) return got.error;
    if (got.value !== want) return `${name}(${args.map(a => (typeof a === 'function' ? 'measure' : JSON.stringify(a))).join(', ')}) gave ${JSON.stringify(got.value)}; I wanted ${JSON.stringify(want)}.`;
  }
  return true;
}
const same = (a, b) => isRect(a) && ['x', 'y', 'w', 'h'].every(k => a[k] === b[k]);

/** compare the learner's layout( ) with the reference, for some keys, at every sweep size */
function matches(r, keys) {
  if (not(r)) return not(r);
  for (const [w, h] of SIZES) {
    const { vw, vh } = designSize(w, h);
    const got = call(r, 'layout', vw, vh);
    if (got.error) return got.error;
    if (!got.value || typeof got.value !== 'object') return 'layout( ) should give back an object of rectangles: { header: header, ... }.';
    const want = refLayout(vw, vh);
    for (const k of keys) {
      if (!isRect(got.value[k])) return `I can't find a rectangle called ${k} in what layout( ) gives back${k === 'hud' || k === 'map' ? '' : ' (at ' + vw + '×' + vh + ')'}.`;
      if (!same(got.value[k], want[k])) return `On a ${vw}×${vh} canvas, ${k} should be ${show(want[k])}; yours is ${show(got.value[k])}.`;
    }
  }
  return true;
}

// ------------------------------------------------------------------ the code the window lesson grows

const TOP_BOTTOM = `function removeFromTop(r, h) {
  let piece = { x: r.x, y: r.y, w: r.w, h: h }
  r.y += h
  r.h -= h
  return piece
}

function removeFromBottom(r, h) {
  let piece = { x: r.x, y: r.y + r.h - h, w: r.w, h: h }
  r.h -= h
  return piece
}`;
const LEFT_RIGHT = `function removeFromLeft(r, w) {
  let piece = { x: r.x, y: r.y, w: w, h: r.h }
  r.x += w          // the rest starts further right
  r.w -= w          // and is narrower
  return piece
}

function removeFromRight(r, w) {
  let piece = { x: r.x + r.w - w, y: r.y, w: w, h: r.h }
  r.w -= w
  return piece
}`;
const HELPERS = `// the four cutters (lesson step 2)
${LEFT_RIGHT}

${TOP_BOTTOM}
`;

const CUT_START = `// a rectangle is four numbers, like position: absolute with left, top, width and height:
//   { x: 0, y: 0, w: 1280, h: 800 }
// JUCE's Rectangle has removeFromLeft(w): it cuts a strip off the left, gives the strip back,
// and the rectangle itself shrinks to what's left. Two are written for you:

${LEFT_RIGHT}

function removeFromTop(r, h) {
  // your turn: like removeFromLeft, but with y and h
}

function removeFromBottom(r, h) {
  // your turn: like removeFromRight, but with y and h
}

// try them: the bench draws what layout( ) gives back
function layout(w, h) {
  let area = { x: 0, y: 0, w: w, h: h }
  let top = removeFromTop(area, 100)
  let bottom = removeFromBottom(area, 100)
  return { top: top, bottom: bottom, rest: area }
}
`;
const CUT_SOL = `${HELPERS}
function layout(w, h) {
  let area = { x: 0, y: 0, w: w, h: h }
  let top = removeFromTop(area, 100)
  let bottom = removeFromBottom(area, 100)
  return { top: top, bottom: bottom, rest: area }
}
`;

const SIDES_START = `${HELPERS}
// Neurosonde's main page: a header strip, a footer strip, a column each side, the map in the middle
function layout(w, h) {
  let area = { x: 0, y: 0, w: w, h: h }
  let header = removeFromTop(area, 36)
  // your turn:
  //   a footer 28 tall off the bottom
  //   14 of margin off the left (throw it away), then a 262-wide column: left
  //   14 of margin off the right, then a 262-wide column: right
  // what's left is the middle
  return { header: header, middle: area }
}
`;
const SIDES_BODY = `  let area = { x: 0, y: 0, w: w, h: h }
  let header = removeFromTop(area, 36)
  let footer = removeFromBottom(area, 28)
  removeFromLeft(area, 14)
  let left = removeFromLeft(area, 262)
  removeFromRight(area, 14)
  let right = removeFromRight(area, 262)`;
const SIDES_SOL = `${HELPERS}
// Neurosonde's main page: a header strip, a footer strip, a column each side, the map in the middle
function layout(w, h) {
${SIDES_BODY}
  return { header: header, footer: footer, left: left, right: right, middle: area }
}
`;

const HUD_START = `${HELPERS}
function layout(w, h) {
${SIDES_BODY}

  // the hud floats: 660 wide, 182 tall, centred left to right, its bottom 30 above the window's bottom
  let hud = { x: 0, y: 0, w: 660, h: 182 }      // your turn: the right x and y

  // the map: before the fix, simply everything in the middle (so the hud sat on it)
  let map = area                                // your turn: stop 10 above the hud

  return { header: header, footer: footer, left: left, right: right, hud: hud, map: map }
}
`;
const HUD_BODY = `${SIDES_BODY}

  // the hud floats: 660 wide, 182 tall, centred left to right, its bottom 30 above the window's bottom
  let hud = { x: Math.round((w - 660) / 2), y: h - 30 - 182, w: 660, h: 182 }

  // the map stops above the hud: bottomReserve is measured up from the window's bottom
  let bottomReserve = h - hud.y + 10
  let map = { x: area.x, y: area.y, w: area.w, h: h - bottomReserve - area.y }`;
const HUD_SOL = `${HELPERS}
function layout(w, h) {
${HUD_BODY}

  return { header: header, footer: footer, left: left, right: right, hud: hud, map: map }
}
`;

const GRID_START = `${HELPERS}
function layout(w, h) {
${HUD_BODY}

  // the 16 × 16 grid: square cells, as big as fit in the map, the whole grid centred in it
  let cells = []
  // your turn: work out cell (one cell's side), then two loops push 256 rectangles into cells

  return { header: header, footer: footer, left: left, right: right, hud: hud, map: map, cells: cells }
}
`;
const GRID_BODY = `${HUD_BODY}

  // the 16 × 16 grid: square cells, as big as fit in the map, the whole grid centred in it
  let cell = Math.floor(Math.min(map.w, map.h) / 16)
  let side = cell * 16
  let gx = map.x + Math.floor((map.w - side) / 2)
  let gy = map.y + Math.floor((map.h - side) / 2)
  let cells = []
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 16; col++) {
      cells.push({ x: gx + col * cell, y: gy + row * cell, w: cell, h: cell })
    }
  }`;
const GRID_SOL = `${HELPERS}
function layout(w, h) {
${GRID_BODY}

  return { header: header, footer: footer, left: left, right: right, hud: hud, map: map, cells: cells }
}
`;
const LAYOUT_DONE = `function layout(w, h) {
${GRID_BODY}
  return { header: header, footer: footer, left: left, right: right, hud: hud, map: map, cells: cells }
}`;

const SWEEP_START = `${HELPERS}
// your layout from before (the bench still draws it)
${LAYOUT_DONE}

function overlaps(a, b) {
  // your turn: true when a and b share some area. Touching edges don't count.
  return false
}

function inside(r, w, h) {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h
}

// SIZES is the list of ten window sizes; designSize(w, h) gives the canvas Neurosonde lays out on
function sweep(layout) {
  let problems = []
  for (let size of SIZES) {
    let d = designSize(size[0], size[1])
    let rects = layout(d.vw, d.vh)
    let names = Object.keys(rects).filter(n => n !== 'cells')
    // your turn:
    //   every named rectangle inside the window (d.vw by d.vh): if not, problems.push(some text)
    //   no two named rectangles overlap (try each pair once)
  }
  return problems
}

print(sweep(layout).length + ' problems')
`;
const SWEEP_SOL = `${HELPERS}
// your layout from before (the bench still draws it)
${LAYOUT_DONE}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function inside(r, w, h) {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h
}

function sweep(layout) {
  let problems = []
  for (let size of SIZES) {
    let d = designSize(size[0], size[1])
    let rects = layout(d.vw, d.vh)
    let names = Object.keys(rects).filter(n => n !== 'cells')
    for (let n of names) {
      if (!inside(rects[n], d.vw, d.vh)) problems.push(size.join('x') + ': ' + n + ' is outside')
    }
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        if (overlaps(rects[names[i]], rects[names[j]])) problems.push(size.join('x') + ': ' + names[i] + ' / ' + names[j])
      }
    }
  }
  return problems
}

print(sweep(layout).length + ' problems')
`;

// ------------------------------------------------------------------ the code the status lesson grows

const RAW_HEAD = `// what Neurosonde's counters say since the last look, a quarter second ago:
//   c.newRecoveries   parts that failed and were reset
//   c.newRejected     audio frames the trainer refused (not finite, far too loud)
//   c.age             seconds since the audio side last got new weights
`;
const RAW_START = `${RAW_HEAD}
function rawWord(c) {
  // your turn:
  //   'damaged'     when c.age is over 5, or more than 10 frames were rejected
  //   'recovering'  when anything was recovered or rejected
  //   'ok'          otherwise
  return 'ok'
}

print(rawWord({ newRecoveries: 0, newRejected: 0, age: 0.3 }))   // ok
print(rawWord({ newRecoveries: 1, newRejected: 0, age: 0.3 }))   // recovering
print(rawWord({ newRecoveries: 0, newRejected: 0, age: 6 }))     // damaged
`;
const RAW_FN = `function rawWord(c) {
  if (c.age > 5 || c.newRejected > 10) return 'damaged'
  if (c.newRecoveries > 0 || c.newRejected > 0) return 'recovering'
  return 'ok'
}`;
const RAW_SOL = `${RAW_HEAD}
${RAW_FN}

print(rawWord({ newRecoveries: 0, newRejected: 0, age: 0.3 }))
print(rawWord({ newRecoveries: 1, newRejected: 0, age: 0.3 }))
print(rawWord({ newRecoveries: 0, newRejected: 0, age: 6 }))
`;

const STALE_START = `// are the weights old? one line in the footer's tooltip says so.
// One threshold flickers when age hovers around it: look at the bench (27 to 35 seconds).
function stale(age, wasStale) {
  // your turn: two thresholds.
  //   not stale yet: it becomes stale when age goes over 3
  //   stale already: it stays stale until age is 1 or less
  return age > 3
}

print(stale(2, false), stale(2, true))   // false true
`;
const STALE_SOL = `// are the weights old? one line in the footer's tooltip says so.
function stale(age, wasStale) {
  if (wasStale) return age > 1
  return age > 3
}

print(stale(2, false), stale(2, true))
`;

const HEALTH_START = `${RAW_FN}

let rank = { ok: 0, recovering: 1, damaged: 2 }   // bigger is worse

// state remembers between readings; it starts as { shown: 'ok', calmSince: null }
// t is the time of this reading, in seconds
function health(state, c, t) {
  let now = rawWord(c)
  // your turn:
  //   now is worse than (or the same as) state.shown: show it at once, and set calmSince to null
  //   now is calmer: if calmSince is null, set it to t. Once t - calmSince is 2 or more,
  //     show now and set calmSince back to null
  state.shown = now
  return state.shown
}
`;
const HEALTH_SOL = `${RAW_FN}

let rank = { ok: 0, recovering: 1, damaged: 2 }   // bigger is worse

function health(state, c, t) {
  let now = rawWord(c)
  if (rank[now] >= rank[state.shown]) {
    state.shown = now
    state.calmSince = null
  } else {
    if (state.calmSince === null) state.calmSince = t
    if (t - state.calmSince >= 2) {
      state.shown = now
      state.calmSince = null
    }
  }
  return state.shown
}
`;

const FIT_START = `// measure(text) gives its width in the status font (10 px monospace: 6 px a character)
function fitText(candidates, width, measure) {
  // your turn: give back the longest candidate whose measure( ) is at most width,
  // or '' (nothing at all) if none of them fits
  return candidates[0]
}

let status = ['learning  /  19.1k steps  /  2.3M frames', 'learning  /  19.1k steps', 'learning']
print(fitText(status, 186, measure))   // learning  /  19.1k steps
`;
const FIT_SOL = `// measure(text) gives its width in the status font (10 px monospace: 6 px a character)
function fitText(candidates, width, measure) {
  let best = ''
  for (let c of candidates) {
    if (measure(c) <= width && measure(c) > measure(best)) best = c
  }
  return best
}

let status = ['learning  /  19.1k steps  /  2.3M frames', 'learning  /  19.1k steps', 'learning']
print(fitText(status, 186, measure))
`;

const COMPACT_START = `// Neurosonde 1.3's header counts: 950, 19.1k, 2.3M
function compact(v) {
  return String(v)
}

print(compact(950), compact(19123), compact(2345678))   // 950 19.1k 2.3M
`;
const COMPACT_SOL = `// Neurosonde 1.3's header counts: 950, 19.1k, 2.3M
function compact(v) {
  if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M'
  if (v >= 10000) return (v / 1000).toFixed(1) + 'k'
  return String(v)
}

print(compact(950), compact(19123), compact(2345678))
`;

const R = (x, y, w, h) => ({ x, y, w, h });

export const WINDOW_LESSONS = [
  // ------------------------------------------------------------------ 9
  {
    id: 'window', title: 'a window that never overlaps', minutes: 20, bench: 'window', lang: 'js',
    blurb: 'resized( ) by hand: carving rectangles, a floating hud, a grid that makes room, and a sweep that proves it',
    steps: [
      {
        say: `<p>In CSS you describe a page and the browser lays it out: <code>display: flex</code>, <code>grid-template-columns</code>,
          <code>margin: auto</code>. A JUCE plug-in window has no layout engine. Every time the window changes size, JUCE calls your
          editor's <code>resized()</code>, and you work out every rectangle yourself, in numbers: <code>x, y, width, height</code>.
          It's <code>position: absolute</code> for everything, recalculated on every resize.</p>
          <p>That sounds like more work, and it is a little. But it's very plain: no cascade, no surprises, and a test can check every
          number. Neurosonde's main page is laid out this way: a header and footer, a column of panels on each side, the
          16 × 16 map in the middle, and a floating <b>hud</b> (three by four sliders) near the bottom.</p>
          <p>The idea JUCE gives you is <b>carving</b>: start with the whole window and cut strips off its edges.
          <code>area.removeFromTop (36)</code> cuts a 36-high strip off the top, hands it back (the header), and leaves
          <code>area</code> smaller. Cut the footer off the bottom, the columns off the sides; whatever is left is the middle.
          Like flexbox's fixed-size items and one <code>flex: 1</code> item that takes the rest.</p>
          <p>This lesson is in JavaScript (the maths is the same in C++, and you can see it drawn at once).</p>`,
        quiz: { q: 'The window gets 200 pixels taller. What happens to the rectangles?',
          options: ['resized( ) runs again and works them all out from the new size', 'JUCE stretches the old ones by itself', 'nothing until the plug-in is reopened'], answer: 0,
          why: 'Yes. resized( ) is the whole layout: it runs on every change of size, so every number comes from the size it\'s given.',
          wrong: { 1: 'JUCE doesn\'t know how you want things to grow: that\'s what resized( ) says.', 2: 'resized( ) runs straight away, while the window is being dragged.' } },
      },
      {
        say: `<p>A rectangle in JavaScript is an <b>object</b>: names and values in braces, like a CSS rule:
          <code>{ x: 0, y: 0, w: 1280, h: 800 }</code>. <code>r.x</code> reads one value; <code>r.y += 36</code> adds 36 to it.</p>
          <p>When you pass an object to a function, the function gets <i>the same</i> object, not a copy. So a cutter can change
          <code>r</code> (make it smaller) and hand back the strip it cut, which is exactly what JUCE's <code>removeFromTop</code> does.
          <code>removeFromLeft</code> and <code>removeFromRight</code> are written; read them first.</p>`,
        task: `Write <code>removeFromTop</code> and <code>removeFromBottom</code>. The bench draws a 100-high strip at the top and bottom when they work.`,
        exports: ['removeFromTop', 'removeFromBottom', 'removeFromLeft', 'removeFromRight', 'layout'],
        code: CUT_START,
        check: r => {
          if (not(r)) return not(r);
          const tries = [['removeFromTop', R(10, 20, 100, 50), 15, R(10, 20, 100, 15), R(10, 35, 100, 35)],
            ['removeFromBottom', R(10, 20, 100, 50), 15, R(10, 55, 100, 15), R(10, 20, 100, 35)],
            ['removeFromTop', R(0, 0, 1280, 800), 36, R(0, 0, 1280, 36), R(0, 36, 1280, 764)],
            ['removeFromBottom', R(0, 36, 1280, 764), 28, R(0, 772, 1280, 28), R(0, 36, 1280, 736)]];
          for (const [name, start, n, piece, rest] of tries) {
            const a = { ...start }, got = call(r, name, a, n);
            if (got.error) return got.error;
            if (!same(got.value, piece)) return `${name}(${show(start)}, ${n}) should give back ${show(piece)}; it gave ${isRect(got.value) ? show(got.value) : JSON.stringify(got.value)}.`;
            if (!same(a, rest)) return `After ${name}(…, ${n}) the rectangle itself should be ${show(rest)} (what's left); it's ${show(a)}.`;
          }
          return true;
        },
        hints: ['removeFromTop: the strip is <code>{ x: r.x, y: r.y, w: r.w, h: h }</code>; then the rest starts lower (<code>r.y += h</code>) and is shorter (<code>r.h -= h</code>).',
          'removeFromBottom: the strip starts at <code>r.y + r.h - h</code>; the rest only gets shorter.'],
        solution: CUT_SOL,
      },
      {
        say: `<p>Now Neurosonde's frame, carved in order: a 36-high header, a 28-high footer, then on each side 14 of margin and a
          262-wide column of panels. Whatever is left in <code>area</code> is the middle.</p>
          <p>A cut you don't keep is just thrown away: <code>removeFromLeft(area, 14)</code> on its own line is a margin.
          The order matters, like the order of children in a flex row: the header goes first, so the columns start under it.</p>
          <p>The checks try ten window sizes. Neurosonde lays out on a canvas at least 1280 × 800 and zooms it to fit
          the window (<code>designSize</code>, already here), so <code>w</code> and <code>h</code> are never smaller than that.
          Click the sizes over the bench to see yours.</p>`,
        task: `Finish <code>layout</code>: give back <code>header</code>, <code>footer</code>, <code>left</code>, <code>right</code> and <code>middle</code>.`,
        exports: ['layout'],
        code: SIDES_START,
        check: r => matches(r, ['header', 'footer', 'left', 'right', 'middle']),
        hints: ['<code>let footer = removeFromBottom(area, 28)</code>, then <code>removeFromLeft(area, 14)</code> and <code>let left = removeFromLeft(area, 262)</code>.',
          'Give them all back: <code>return { header: header, footer: footer, left: left, right: right, middle: area }</code>.'],
        solution: SIDES_SOL,
      },
      {
        say: `<p>The hud doesn't belong to any strip: it <b>floats</b> over the map, like <code>position: absolute; bottom: 30px;
          left: 50%; transform: translateX(-50%)</code>. In Neurosonde it's one line:</p>
          <pre>auto hud = Rectangle&lt;int&gt; (0, 0, 660, 182)
  .withCentre ({ vWidth() / 2,
                 vHeight() - 30 - 91 });</pre>
          <p>In 1.3 the hud grew to three by four sliders, and it covered the bottom rows of the 16 × 16 map: a floating
          thing knows nothing about what's under it. The fix was to make the map <i>reserve</i> room for the hud:</p>
          <pre>// the map stops above the hud
space-&gt;bottomReserve =
    vHeight() - hud.getY() + 10;</pre>
          <p>The reserve is measured up from the window's bottom: everything from the hud's top down, plus a 10 gap. Because
          it's computed from the hud, it's right at every size, even if the hud moves again.
          <code>Math.round</code> rounds to a whole pixel.</p>`,
        task: `Put the hud in place, and make the map end 10 above the hud's top (the bench shows red where they overlap now).`,
        exports: ['layout'],
        code: HUD_START,
        check: r => {
          const m = matches(r, ['header', 'footer', 'left', 'right', 'hud', 'map']);
          if (m !== true) return m;
          const p = sweepAll(r.fns.layout);
          return p.length ? p[0] : true;
        },
        hints: ['The hud: <code>x: Math.round((w - 660) / 2)</code>, <code>y: h - 30 - 182</code>.',
          '<code>let bottomReserve = h - hud.y + 10</code>, then the map is <code>{ x: area.x, y: area.y, w: area.w, h: h - bottomReserve - area.y }</code>.'],
        solution: HUD_SOL,
      },
      {
        say: `<p>Now the grid itself: 16 × 16 cells that must stay <b>square</b> whatever shape the map is (CSS would say
          <code>aspect-ratio: 1</code>). Take the map's shorter side, divide by 16 and round down: that's one cell.
          The whole grid is <code>cell * 16</code> across, and it sits in the middle of the map: half the spare room on each side.</p>
          <p>To make 256 rectangles, put one loop inside another: for each row, for each column. <code>cells.push(…)</code> adds one
          to the end of the list. <code>Math.floor</code> rounds down; <code>Math.min(a, b)</code> is the smaller.</p>`,
        task: `Fill <code>cells</code> with 256 square cells, as big as fit, centred in the map.`,
        exports: ['layout'],
        code: GRID_START,
        check: r => {
          if (not(r)) return not(r);
          for (const [w, h] of SIZES) {
            const { vw, vh } = designSize(w, h);
            const got = call(r, 'layout', vw, vh);
            if (got.error) return got.error;
            const o = got.value || {}, cells = Array.isArray(o.cells) ? o.cells : [];
            if (!isRect(o.map)) return 'layout( ) should still give back the map.';
            if (cells.length !== 256) return `At ${w}×${h} there are ${cells.length} cells; the grid has 16 × 16 = 256.`;
            if (!cells.every(isRect)) return 'Every cell should be a rectangle: { x: …, y: …, w: cell, h: cell }.';
            const want = Math.floor(Math.min(o.map.w, o.map.h) / 16);
            if (cells.some(c => c.w !== c.h)) return `At ${w}×${h} some cells aren't square.`;
            if (cells[0].w !== want) return `At ${w}×${h} a cell is ${cells[0].w}; the biggest that fits is ${want}.`;
            if (new Set(cells.map(c => c.x + ',' + c.y)).size !== 256) return `At ${w}×${h} some cells sit on top of each other: each row and column needs its own place.`;
            const p = problemsOf(o, vw, vh);
            if (p.length) return `At ${w}×${h}: ${p[0]}.`;
            const gx = Math.min(...cells.map(c => c.x)), gr = Math.max(...cells.map(c => c.x + c.w));
            if (Math.abs((gx - o.map.x) - (o.map.x + o.map.w - gr)) > 1) return `At ${w}×${h} the grid isn't centred left to right in the map.`;
          }
          return true;
        },
        hints: ['<code>let cell = Math.floor(Math.min(map.w, map.h) / 16)</code>, and <code>let gx = map.x + Math.floor((map.w - cell * 16) / 2)</code> (gy the same with y and h).',
          '<code>for (let row = 0; row &lt; 16; row++) { for (let col = 0; col &lt; 16; col++) { cells.push({ x: gx + col * cell, y: gy + row * cell, w: cell, h: cell }) } }</code>'],
        solution: GRID_SOL,
      },
      {
        say: `<p>How do you <i>know</i> it never overlaps? Neurosonde's acceptance test doesn't trust one screenshot: it opens the
          editor at ten window sizes (800 × 500 up to 3840 × 2160, wide ones and tall ones) and asserts, for every size, that
          the grid doesn't intersect the hud, every control is inside the window, and no two controls overlap. The user asked
          for exactly that: "make sure the hud doesn't overlap the 16x16 grid ever". A sweep turns <i>ever</i> into a test.</p>
          <p>Two rectangles overlap when each one starts before the other one ends, across <i>and</i> down:</p>
          <pre>a.x &lt; b.x + b.w   and   b.x &lt; a.x + a.w   (across)
a.y &lt; b.y + b.h   and   b.y &lt; a.y + a.h   (down)</pre>
          <p>In JavaScript, "and" is <code>&amp;&amp;</code> and "not" is <code>!</code>. <code>Object.keys(rects)</code> lists the
          names in an object; <code>for (let n of names)</code> goes through a list. To try each pair once, the inner loop starts
          one after the outer: <code>for (let j = i + 1; …)</code>.</p>`,
        task: `Write <code>overlaps</code> and finish <code>sweep</code>. The check also hands your sweep two broken layouts (the 1.3 hud, a footer off the bottom): it must catch both.`,
        exports: ['overlaps', 'sweep', 'layout'],
        code: SWEEP_START,
        check: r => {
          if (not(r)) return not(r);
          const c = cases(r, 'overlaps', [[[R(0, 0, 10, 10), R(5, 5, 10, 10)], true], [[R(0, 0, 10, 10), R(10, 0, 10, 10)], false], [[R(0, 0, 10, 10), R(0, 10, 10, 10)], false],
            [[R(0, 0, 100, 100), R(10, 10, 5, 5)], true], [[R(10, 10, 5, 5), R(0, 0, 100, 100)], true], [[R(0, 0, 10, 10), R(20, 0, 5, 50)], false], [[R(0, 0, 50, 10), R(20, -5, 5, 30)], true]]);
          if (c !== true) return c;
          const good = (w, h) => { const o = refLayout(w, h); delete o.middle; return o; };
          const g = call(r, 'sweep', good);
          if (g.error) return g.error;
          if (!Array.isArray(g.value)) return 'sweep( ) should give back the list of problems.';
          if (g.value.length) return `A good layout got ${g.value.length} problems, the first: ${g.value[0]}`;
          const b1 = call(r, 'sweep', brokenHud), b2 = call(r, 'sweep', brokenFooter);
          if (b1.error || b2.error) return b1.error || b2.error;
          if (!b1.value.length) return 'The 1.3 layout (the hud over the map) got through your sweep with no problems: check every pair with overlaps( ).';
          if (!b2.value.length) return 'A footer hanging 8 below the window got through: check that every rectangle is inside( ).';
          const own = sweepAll(r.fns.layout);
          return own.length ? 'Your sweep is right, but your layout has a problem: ' + own[0] : true;
        },
        hints: ['<code>return a.x &lt; b.x + b.w &amp;&amp; b.x &lt; a.x + a.w &amp;&amp; a.y &lt; b.y + b.h &amp;&amp; b.y &lt; a.y + a.h</code>',
          'Inside: <code>for (let n of names) { if (!inside(rects[n], d.vw, d.vh)) problems.push(n + \' is outside\') }</code>. Pairs: <code>for (let i = 0; i &lt; names.length; i++) { for (let j = i + 1; j &lt; names.length; j++) { … } }</code>.'],
        solution: SWEEP_SOL,
      },
    ],
    outro: `Carve, float, reserve, sweep. Neurosonde's resized( ) is these four ideas, a few hundred lines long, and its test sweeps every page at every size.`,
  },

  // ------------------------------------------------------------------ 10
  {
    id: 'status', title: 'a status you can trust', minutes: 16, bench: 'window', lang: 'js',
    blurb: 'one calm word from counters: thresholds, hysteresis, a hold time, and text that fits',
    steps: [
      {
        say: `<p>Neurosonde learns while it plays, and things go wrong: a frame of audio full of <code>NaN</code>, a part of the network
          that has to be reset, weights that stop arriving. Its 1.3 health readout is one word in the middle of the footer, with
          a small square: <b>filled</b> when it's working, <b>hollow</b> when it recovered from something or needs a look,
          <b>crossed</b> when it isn't working. Click it and a panel explains, with measured numbers.</p>
          <p>A status is only useful if you can <i>trust</i> it: it says the truth, it doesn't flicker, it doesn't shout, and it
          fits where it's drawn. This lesson builds one: <b>ok</b>, <b>recovering</b>, <b>damaged</b>, from three counters.</p>`,
        quiz: { q: 'A footer word changes four times a second between ok and recovering. What does the person playing learn?',
          options: ['that something is wrong, but not what, and to stop looking at it', 'exactly how the network is doing', 'nothing: nobody sees the footer'], answer: 0,
          why: 'Yes. A flickering status gets ignored, and then it\'s ignored on the day it matters. Steady is the point.' },
      },
      {
        say: `<p>First the honest, raw answer from one reading. The counters are what changed since the last look, a quarter
          second ago. <code>||</code> means "or": <code>a || b</code> is true when either is. A <code>return</code> stops the
          function, so the first rule that matches wins: put the worst first.</p>`,
        task: `Write <code>rawWord(c)</code> with the three rules in the comment.`,
        exports: ['rawWord'],
        code: RAW_START,
        check: r => not(r) || cases(r, 'rawWord', [[[{ newRecoveries: 0, newRejected: 0, age: 0.3 }], 'ok'], [[{ newRecoveries: 1, newRejected: 0, age: 0.3 }], 'recovering'],
          [[{ newRecoveries: 0, newRejected: 3, age: 0.3 }], 'recovering'], [[{ newRecoveries: 0, newRejected: 0, age: 6 }], 'damaged'],
          [[{ newRecoveries: 0, newRejected: 11, age: 0.3 }], 'damaged'], [[{ newRecoveries: 2, newRejected: 0, age: 5.5 }], 'damaged'], [[{ newRecoveries: 0, newRejected: 0, age: 5 }], 'ok']]),
        hints: ['<code>if (c.age &gt; 5 || c.newRejected &gt; 10) return \'damaged\'</code>, then the same shape for recovering.'],
        solution: RAW_SOL,
      },
      {
        say: `<p>Run it and look at the bench: 40 made-up seconds of counters, one band per reading. Between 5 and 10 seconds a
          few frames are rejected every other reading, so the raw word flickers. That's the truth, but it's not a status.</p>
          <p>One cure is <b>hysteresis</b>: two thresholds instead of one, like a thermostat that turns on at 18° and off at 21°.
          Take "are the weights old?": with one line at 3 seconds, an age hovering around 3 flips the answer every reading
          (27 to 35 s on the bench). With two, it becomes stale above 3 and only stops being stale at 1 or less. In between,
          it keeps whatever it was: that's why the function is told <code>wasStale</code>.</p>`,
        task: `Give <code>stale</code> two thresholds.`,
        exports: ['stale'],
        code: STALE_START,
        check: r => {
          const c = not(r) || cases(r, 'stale', [[[0.5, false], false], [[3.5, false], true], [[2, false], false], [[2, true], true], [[0.8, true], false], [[1.5, true], true], [[3.2, true], true]]);
          if (c !== true) return c;
          let was = false; const t = track(x => (was = !!r.fns.stale(x.age, was)) ? 'stale' : 'fresh');
          return t.changes <= 4 ? true : `It still changes ${t.changes} times over the 40 seconds.`;
        },
        hints: ['<code>if (wasStale) return age &gt; 1</code>, then <code>return age &gt; 3</code>.'],
        solution: STALE_SOL,
      },
      {
        say: `<p>The other cure is a <b>hold time</b>, and it's not symmetrical: bad news shows <i>at once</i> (you want to know),
          good news has to <i>last</i> before it's believed. Neurosonde's word goes to "recovered" the moment something is reset,
          and back to plain ok only after things have been calm.</p>
          <p>So <code>health</code> needs a memory between readings: a <code>state</code> object it's handed every time.
          <code>state.calmSince</code> is when the raw word first got calmer than what's shown, or <code>null</code>
          (JavaScript's "nothing yet"). <code>rank[now]</code> looks a word up in the <code>rank</code> object, so words can be
          compared as numbers. <code>===</code> asks "exactly equal?".</p>`,
        task: `Write <code>health</code>: worse shows at once; calmer only after 2 seconds of calm. The bench draws rawWord and health one above the other.`,
        exports: ['rawWord', 'health'],
        code: HEALTH_START,
        check: r => {
          if (not(r)) return not(r);
          if (typeof r.fns.health !== 'function') return 'I can\'t find a function called health.';
          const mine = { shown: 'ok', calmSince: null }, ref = { shown: 'ok', calmSince: null };
          try {
            for (const c of scenario()) {
              const raw = refRaw(c), want = refHealth(ref, c, c.t), got = r.fns.health(mine, { ...c }, c.t);
              if (got !== want) return `At ${c.t} s the raw word is ${raw}; health showed ${JSON.stringify(got)}, and should show ${want}${want !== raw ? ' (calm hasn\'t lasted 2 seconds yet)' : ''}.`;
            }
          } catch (e) { return 'health( ) broke: ' + e.message; }
          return true;
        },
        hints: ['<code>if (rank[now] &gt;= rank[state.shown]) { state.shown = now; state.calmSince = null }</code>',
          'Else: <code>if (state.calmSince === null) state.calmSince = t</code>, then <code>if (t - state.calmSince &gt;= 2) { state.shown = now; state.calmSince = null }</code>.'],
        solution: HEALTH_SOL,
      },
      {
        say: `<p>Last, where it's drawn. Neurosonde's header says what the network is doing, right-aligned, beside the rec button:
          <code>learning / 19.1k steps / 2.3M frames</code>. In 1.3 that line ran into rec on narrow windows. The fix measures
          the text first, and drops the least important part when it's too wide:</p>
          <pre>if (textWidth (mono (10), status) &gt; 186)
    status = why1 + "  /  "
           + compact (steps) + " steps";</pre>
          <p>Make it general: hand over several wordings and the room there is, get back the longest that fits. Fitting
          <i>nothing</i> is allowed: an empty status is better than one drawn over a button. <code>measure</code> is handed in,
          so the same function works for any font (in JUCE it would be <code>textWidth</code>).</p>`,
        task: `Write <code>fitText(candidates, width, measure)</code>. Don't assume the candidates are in order.`,
        exports: ['fitText'],
        code: FIT_START,
        check: r => {
          if (not(r)) return not(r);
          const S = ['learning  /  19.1k steps  /  2.3M frames', 'learning  /  19.1k steps', 'learning'];
          return cases(r, 'fitText', [[[S, 300, measure], S[0]], [[S, 186, measure], S[1]], [[S, 60, measure], S[2]], [[S, 40, measure], ''],
            [[['ok', 'network ok', 'the network is ok'], 70, measure], 'network ok'], [[['ok', 'network ok', 'the network is ok'], 70, s => s.length * 10], 'ok']]);
        },
        hints: ['Keep a <code>best = \'\'</code>; for each candidate, if it fits and is wider than best, it becomes best.',
          '<code>for (let c of candidates) { if (measure(c) &lt;= width &amp;&amp; measure(c) &gt; measure(best)) best = c }</code>'],
        solution: FIT_SOL,
      },
      {
        quiz: { q: 'The trainer rejected three frames and reset one layer. Which footer text is the calm, true one?',
          options: ['ERROR: NaN IN DECODER!!', 'recovering', 'warning (code 0x3f)'], answer: 1,
          why: 'Yes: lowercase, one word, what is happening rather than what broke. The panel behind the word has the numbers for whoever wants them.',
          wrong: { 0: 'True, but shouting: and the network already fixed it.', 2: 'Calm, but it says nothing a person can use.' } },
      },
    ],
    outro: `A word you can believe: worst rule first, two thresholds, bad news at once and good news when it lasts, and never wider than its room.`,
  },
];

export const WINDOW_PUZZLES = [
  { id: 'plug-compact', title: 'counts that fit', bench: 'window', lang: 'js', exports: ['compact'],
    say: '<p>Neurosonde 1.3 shortened its header counts so they fit: under 10 000 as they are, then thousands with one decimal and a <code>k</code>, then millions with an <code>M</code>. <code>n.toFixed(1)</code> writes a number with one decimal.</p>',
    task: 'Make compact(950) give 950, compact(19123) give 19.1k, and compact(2345678) give 2.3M.',
    code: COMPACT_START,
    check: r => not(r) || cases(r, 'compact', [950, 9999, 10000, 19123, 999949, 1000000, 2345678].map(v => [[v], refCompact(v)])),
    hints: ['<code>if (v &gt;= 1000000) return (v / 1000000).toFixed(1) + \'M\'</code>, then the same for 10000 and k.'],
    solution: COMPACT_SOL,
  },
];
