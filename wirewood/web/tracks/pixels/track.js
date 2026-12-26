// pixels: screensavers for tiny screens. The screen is a list of numbers; everything else (motion,
// mountains, water, weather, fades) is arithmetic on that list. The arc is the user's own Teletype
// dream (module/dream.c, the train of 2024-10-08), rebuilt piece by piece, then taken down to C,
// then a dream of their own.
//   bench.js   the OLED benches (JavaScript, and C through clang)
//   pix.js     everything pure: running the code, the reference dream, what the checks read
import { oledBench, oledCBench, dreamPanel } from './bench.js';
import { W, H, px, count, diff, centroid, greys, mean, tops, bestShift, runProgram, parseFrames, dreamFrame, runOledC, SINE64, WORDS } from './pix.js';
import DREAM_C from './dreamc.js';
import { motionBench } from './motionbench.js';
import DEEP from './lessons-deep.js';
import { MOTION_LESSONS, MOTION_PUZZLES } from './lessons-motion.js';

const C = String.raw;
const F = (r, i) => (r.frames || [])[i];
const ran = r => (r.ok === false && !(r.frames || []).length ? (r.error || 'It didn\'t run yet.') : null);
const need = (r, n) => ran(r) || ((r.frames || []).length < n ? (r.error || `I only got ${(r.frames || []).length} frames.`) : null);
const noComments = s => String(s || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// ------------------------------------------------------------------ the editor
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|break|continue)\b/, 'k'],
  [/\b(?:W|H|screen|BAYER)\b/, 'v'], [/\b\d+(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const PIX_LANG = {
  rules: JS_RULES,
  words: ['function', 'return', 'let', 'const', 'for', 'if', 'else', 'Math.floor', 'Math.sin', 'Math.cos', 'Math.min', 'Math.max', 'Math.abs', 'Math.random', 'Math.PI',
    'draw', 'frame', 'screen.px', 'length', 'push', ...WORDS],
  snippets: { draw: 'function draw(screen, frame) {\n  $\n}', for: 'for (let i = 0; i < $; i++) {\n  \n}', fory: 'for (let y = 0; y < H; y++) {\n  for (let x = 0; x < W; x++) {\n    $\n  }\n}', if: 'if ($) {\n  \n}' },
  comment: '//', pairs: '()[]{}""\'\'``',
};

// ------------------------------------------------------------------ the train dream, in the learner's JavaScript
const STARS_TODO = `  // stars, once it is dark enough: your turn (dream.c: dusk < 9, y < 20, a hash % 157)\n`;
const STARS = `  if (dusk < 9 && y < 20 && hash(7, x + Math.floor(f / 8), y) % 157 === 0) v = 2 + hash(8, x, y) % 3   // stars, once it is dark enough\n`;
const dreamJS = stars => `// The train dream of 2024-10-08, after module/dream.c (your Teletype's screensaver).
//   The above-ground train flies over crystal clear waters in a valley
//   between dark umber mountains and low fog, as the sky dims.
const T = 400          // frames in one pass (on the Teletype: 4 minutes)
const SHORE = 40       // the waterline: the row where the mirror is
let far = [], near = [], dusk = 16, fade = 16, trainX = -999, f = 0

function prepare(frame) {                                   // this frame: ridges, dimness, the train
  f = frame % T
  dusk = 16 - Math.floor(f * 13 / T)                        // 16 at dusk, down to 3 at night
  fade = Math.min(16, Math.floor(f * 16 / 20), Math.floor((T - f) * 16 / 20))
  for (let x = 0; x < W; x++) {
    let fx = (x + f / 6) / 22, nx = (x + f / 2.5) / 15      // the far range drifts slowly, the near one faster
    far[x] = 14 + Math.floor(smooth(fx, 1) * 14 + smooth(fx * 3, 8) * 4)
    near[x] = 24 + Math.floor(smooth(nx, 2) * 12 + smooth(nx * 4, 9) * 3)
  }
  let tt = (f + 60) % 150                                   // a train every 150 frames
  trainX = tt < 80 ? Math.floor(tt * 194 / 80) - 10 : -999
}

function train(x, y) {                                      // -1 where it isn't, else its brightness
  let back = trainX - 46
  if (x < back || x > trainX || y > 33 || y < 27) return -1
  if (y === 33 && (x - back) % 15 < 2) return -1            // the gaps between the cars
  let k = (x - back) % 15
  if (y >= 29 && y <= 30 && k >= 3 && k <= 12 && k % 3 !== 0) return 11   // the lit windows
  if (x === trainX && y === 31) return 15                   // the headlight
  return 1                                                  // the dark body
}

function above(x, y) {                                      // the scene above the waterline
  x = clamp(x, 0, W - 1)
  let v = Math.floor(y * y * 9 * dusk / (SHORE * SHORE * 16))   // the sky, lightest at the horizon
${stars}  if (y >= far[x]) v = Math.floor(5 * dusk / 16) + 1        // the far range, pale in the haze
  if (y >= near[x]) v = 1                                   // the near range, dark umber
  if (y >= 27) {                                            // low fog along the valley floor, drifting
    let d = smooth((x + f * 0.6) / 18, 3) * 6 + smooth((x + f) / 7, 4) * 3
    let fog = Math.floor((d - 2 - (SHORE - y) / 2) * dusk / 16)
    if (fog > v) v = fog
  }
  let t = train(x, y)
  if (t >= 0) v = t
  return clamp(v, 0, 15)
}

function draw(screen, frame) {
  prepare(frame)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v
      if (y <= SHORE) v = above(x, y)
      else {                                                // the water: the scene mirrored, darker, rippled
        let ripple = hash(1, y, Math.floor(f / 4)) % 3 - 1
        v = Math.floor(above(x + ripple * (Math.floor((y - SHORE) / 5) + 1), 2 * SHORE - y) * 2 / 3)
        if (hash(2, x * 64 + y, Math.floor(f / 5)) % 900 === 0) v = Math.min(15, v + 4)   // a glint
      }
      set(x, y, v * fade >> 4)                              // the fade in and out of each pass
    }
  }
}
`;
const DREAM_JS = dreamJS(STARS);

const MY_DREAM = `// my dream, (the date): write it here in a sentence or two, as dream.c does at its top.
//   (An example, so you can see the shape: a paper boat drifts down a dark canal
//    while snow falls and the windows along the bank light up.)
const SHORE = 44
let flakes = []
for (let i = 0; i < 50; i++) {
  flakes.push({ x: Math.random() * W, y: Math.random() * SHORE, v: 0.2 + Math.random() * 0.4 })
}

function scene(x, y, frame) {
  let v = Math.floor(y / 11)                                // a dim sky, lighter low down
  let s = x + Math.floor(frame * 0.3)                       // the bank drifts past
  let roof = 30 + Math.floor(smooth(s / 9, 5) * 7)          // houses along the canal
  if (y >= roof) v = 1
  if (y === roof + 3 && s % 7 === 2 && hash(Math.floor(s / 7), 1, 0) % 3 === 0) v = 8   // a lit window
  return v
}

function draw(screen, frame) {
  clear()
  for (let y = 0; y <= SHORE; y++) {
    for (let x = 0; x < W; x++) {
      set(x, y, scene(x, y, frame))
    }
  }
  let bx = Math.floor(frame * 0.4) % 170 - 20               // the boat
  for (let i = 0; i < 9; i++) {
    set(bx + i, SHORE - 1, 12)
  }
  for (let i = 2; i < 7; i++) {
    set(bx + i, SHORE - 2, 12)
  }
  set(bx + 4, SHORE - 3, 12)
  for (let f of flakes) {                                   // the snow
    f.y += f.v
    f.x += Math.sin(frame * 0.05 + f.v * 20) * 0.3
    if (f.y > SHORE) { f.y = 0; f.x = Math.random() * W }
    set(f.x, f.y, 10)
  }
  for (let y = SHORE + 1; y < H; y++) {                     // the canal mirrors it, darker, rippled
    let r = hash(3, y, Math.floor(frame / 5)) % 3 - 1
    for (let x = 0; x < W; x++) {
      set(x, y, Math.floor(get(clamp(x + r, 0, W - 1), 2 * SHORE - y) / 2))
    }
  }
  let fade = Math.min(16, frame)                            // fade in
  for (let i = 0; i < W * H; i++) {
    screen.px[i] = screen.px[i] * fade >> 4
  }
}
`;

// ------------------------------------------------------------------ shared scenes
const MIRROR_SCENE = `const SHORE = 40

function above(x, y) {                     // the picture above the water: a level for any x and y
  x = clamp(x, 0, W - 1)
  let v = Math.floor(y * y * 9 / (SHORE * SHORE))           // the sky, lightest at the horizon
  if ((x - 96) ** 2 + (y - 12) ** 2 <= 36) v = 13            // the moon
  if (y >= 16 + smooth(x / 22, 1) * 16) v = 5               // the far range
  if (y >= 27 + smooth(x / 15, 2) * 11) v = 1               // the near range
  return v
}
`;
const MIRROR_TOP = `  for (let y = 0; y <= SHORE; y++) {
    for (let x = 0; x < W; x++) {
      set(x, y, above(x, y))
    }
  }
`;
/** water rows: how well does each match the mirrored (and darkened) sky, at its best sideways shift? */
function waterRows(f, shore, darken, y1 = H - 1, range = 6) {
  const out = [];
  for (let y = shore + 1; y <= y1; y++) {
    const my = 2 * shore - y;
    let best = 0, bs = 0;
    for (let s = -range; s <= range; s++) {
      let ok = 0;
      for (let x = 0; x < W; x++) { const sx = Math.max(0, Math.min(W - 1, x + s)); if (px(f, x, y) === darken(px(f, sx, my))) ok++; }
      if (ok > best) { best = ok; bs = s; }
    }
    out.push({ y, shift: bs, match: best / W });
  }
  return out;
}

// ------------------------------------------------------------------ the parallax scene
const PARALLAX = (farSpeed, nearSpeed) => `function sky(y) {
  return 2 + 2 * Math.floor(y / 10)          // four bands: 2, 4, 6, 8 (lesson 7 makes them smooth)
}

function draw(screen, frame) {
  for (let x = 0; x < W; x++) {
    let farTop = 14 + Math.floor(smooth((x + frame / ${farSpeed}) / 22, 1) * 16)
    let nearTop = 26 + Math.floor(smooth((x + frame / ${nearSpeed}) / 15, 2) * 12)
    for (let y = 0; y < 40; y++) {
      let v = sky(y)
      if (y >= farTop) v = 5                 // the far range, pale in the haze
      if (y >= nearTop) v = 1                // the near range, dark umber
      set(x, y, v)
    }
  }
`;
const TRAIN_START = `  train(frame)
}

function train(frame) {
  let front = (frame * 2) % 200 - 10         // its nose: it crosses left to right
  let back = front - 46
  box(back, 27, 47, 7, 1)                    // the dark body: 47 wide, 7 tall, its bottom on row 33
`;

// ------------------------------------------------------------------ C
const SINE_C = `static const int8_t sine[64] = {      /* AERIA's table (cloudfin/parts/head.c): a turn in 64 steps */
    0, 12, 25, 37, 49, 60, 71, 81, 90, 98, 106, 112, 117, 122, 125, 126,
    127, 126, 125, 122, 117, 112, 106, 98, 90, 81, 71, 60, 49, 37, 25, 12,
    0, -12, -25, -37, -49, -60, -71, -81, -90, -98, -106, -112, -117, -122, -125, -126,
    -127, -126, -125, -122, -117, -112, -106, -98, -90, -81, -71, -60, -49, -37, -25, -12};`;
const DREAM_MAIN = C`
/* ---- Wirewood: what the Teletype's main.c does at every screen refresh ---- */
#include "oled.h"

int main(void)
{
    static uint8_t band[128 * 8];          /* one band of 8 rows: 1,024 bytes */
    static uint8_t fb[H][W];               /* (only here on the Mac, to print whole frames) */
    for (uint32_t ms = 64000; ms < 72000; ms += 500) {     /* 16 frames, half a second apart */
        for (uint8_t i = 0; i < 8; i++) {
            dream_band(ms, i, band);
            memcpy(fb[i * 8], band, sizeof band);
        }
        show(fb);
    }
    return 0;
}
`;
const IDLE = body => C`#include <stdio.h>
#include <string.h>

/* main.c's clock: one tick every 10 ms (RATE_CLOCK), so 100 ticks a second */
#define SS_TIMEOUT (10 /* minutes */ * 60 * 100)
#define SS_DARK (SS_TIMEOUT + 50 /* minutes */ * 60 * 100)

static unsigned long ss_counter = 0, now = 0;
static const char *showing = "";

static void screen(const char *what)          /* say when the screen changes */
{
    if (strcmp(what, showing)) { printf("%5.1f min: %s\n", now / 6000.0, what); showing = what; }
}

static void exit_screensaver(void)
{
    ss_counter = 0;
    printf("%5.1f min: woke up\n", now / 6000.0);
}

static void process_keypress(char key)
{
${body}}

int main(void)
{
    for (now = 0; now < 100 * 6000UL; now++) {
        if (now == 3 * 6000UL) process_keypress('a');      /* you type at 3 minutes */
        if (now == 30 * 6000UL) process_keypress('b');     /* and at 30, while it dreams */
        if (ss_counter < SS_DARK) ss_counter++;             /* handler_EventTimer */
        if (ss_counter >= SS_DARK) screen("dark");
        else if (ss_counter >= SS_TIMEOUT) screen("the dream");
        else screen("orca grid");
    }
    return 0;
}
`;

export default {
  id: 'pixels', name: 'pixels', tagline: 'screensavers for tiny screens', glyph: '▦', color: '#9fd3e6', ink: '#0b1b22', order: 5.5, hp: 8,
  lang: 'pixels',
  languages: { pixels: PIX_LANG },
  css: 'tracks/pixels/style.css',
  about: `<p>The screensavers you made for your Teletype and your Octatrack are small miracles of
    arithmetic: a screen of 128 × 64 pixels is just a list of 8,192 numbers, and a dream is a rule
    for filling it again, a little differently, fifteen times a second.</p>
    <p>Here you learn that craft from the ground up, in JavaScript first: pixels by hand, frames and
    motion, noise for mountains, parallax, a water mirror, rain and fog, sixteen greys (or two, on the
    Octatrack). Piece by piece you rebuild the train dream from <code>module/dream.c</code>, then go
    down to C with integers only, a 4 KB budget and the real <code>dream.c</code>, and end with a
    dream of your own. The last chapter leaves the tiny screen for colour: designing and moving an
    interface like peregrinstudio's <i>Systems in Systemia</i> (the look of your Luftlinie): palettes by
    contrast, flap boards, typewriters, gliding frames and sliding pages. The C is the same as in <a href="#/track/iron">iron</a>; the Teletype itself is in
    <a href="#/track/teletype">teletype</a>.</p>`,
  panel: ww => dreamPanel(ww),
  benches: { oled: oledBench, oledc: oledCBench, motion: motionBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'numbers', title: 'a screen is a list of numbers', minutes: 14, bench: 'oled',
      blurb: 'the framebuffer: one number per pixel, 0 dark to 15 bright; lines and circles by hand',
      steps: [
        {
          demo: 'dream',
          say: `<p>On the right is your Teletype's screensaver: the dream of 2024-10-08, from
            <code>module/dream.c</code> in Orca Seaflake for Teletype, running here (sped up).</p>
            <p class="aside">The above-ground train flies over crystal clear waters in a valley between
            dark umber mountains and low fog, as the sky dims.</p>
            <p>The Teletype's OLED is 128 pixels across and 64 down, and each pixel has a brightness from
            0 (off) to 15 (full): sixteen greys. <code>dream.h</code> says it plainly: the dream draws
            into "128 x 8 pixels, one byte each, brightness 0-15".</p>
            <p>So every frame is just 8,192 numbers. <b>Hover the screen</b>: the inspector under it tells
            you each pixel's place and its number.</p>`,
        },
        {
          say: `<p>Your program gets the screen as <code>screen.px</code>: a <b>list</b> (an array) of
            those 8,192 numbers, in reading order. Row 0 left to right, then row 1, and so on, like the
            words on a page. So the pixel at column <code>x</code>, row <code>y</code> lives at</p>
            <pre>index = y * 128 + x</pre>
            <p>Here's a whole program:</p>
            <pre>function draw(screen, frame) {\n  screen.px[32 * 128 + 64] = 15\n}</pre>
            <p><code>function draw(screen, frame) { }</code> is a named recipe: the bench calls it for every
            frame, handing it the screen and the frame's number. <code>[ ]</code> picks one item of a list
            by its index; <code>=</code> puts a number there.</p>`,
          task: `Run it: one pixel lights in the middle. Then light the pixel at x 10, y 5 too.`,
          code: `function draw(screen, frame) {\n  screen.px[32 * 128 + 64] = 15\n}\n`,
          check: r => ran(r) || (px(F(r, 0), 64, 32) && px(F(r, 0), 10, 5) ? true : 'Keep the middle pixel and add one at x 10, y 5: index 5 * 128 + 10.'),
          hints: ['A second line inside the { }: <code>screen.px[5 * 128 + 10] = 15</code>'],
          solution: `function draw(screen, frame) {\n  screen.px[32 * 128 + 64] = 15\n  screen.px[5 * 128 + 10] = 15\n}\n`,
        },
        {
          quiz: { q: 'On a 128-wide screen, which index is the pixel at x = 3, y = 2?',
            options: ['5', '259', '131'], answer: 1,
            why: 'Two whole rows of 128 (256) come before it, then 3 more: 259.',
            wrong: { 0: 'That adds x and y: but each row is 128 long.', 2: 'That\'s one row (y = 1). Two rows is 256.' } },
        },
        {
          say: `<p>A <b>loop</b> does a line in one go:</p>
            <pre>for (let x = 0; x &lt; 128; x++) {\n  screen.px[20 * 128 + x] = 15\n}</pre>
            <p>Start <code>x</code> at 0; keep going while it's under 128; add one each time round
            (<code>x++</code>). The <code>{ }</code> hold what repeats, the way tags hold content.</p>`,
          task: `Run it, then add a second, dimmer line (level 4) across row 44.`,
          code: `function draw(screen, frame) {\n  for (let x = 0; x < 128; x++) {\n    screen.px[20 * 128 + x] = 15\n  }\n}\n`,
          check: r => ran(r) || (count(F(r, 0), v => v === 15, 0, 20, 127, 20) === 128 && count(F(r, 0), v => v === 4, 0, 44, 127, 44) === 128 ? true : 'Two full rows: row 20 at 15, and row 44 at 4.'),
          hints: ['Copy the loop and change 20 to 44 and 15 to 4. Or put both lines in the same loop.'],
          solution: `function draw(screen, frame) {\n  for (let x = 0; x < 128; x++) {\n    screen.px[20 * 128 + x] = 15\n    screen.px[44 * 128 + x] = 4\n  }\n}\n`,
        },
        {
          say: `<p>A loop inside a loop visits every pixel: for each row <code>y</code>, every column
            <code>x</code>. Then the number can come from a <b>rule</b>. <code>Math.floor(x / 8)</code> is
            x divided by 8, rounded down: 0 for the first 8 columns, then 1, up to 15. A gradient.</p>`,
          task: `Turn the gradient on its side: dark at the top, bright at the bottom (<code>Math.floor(y / 4)</code>).`,
          code: `function draw(screen, frame) {\n  for (let y = 0; y < 64; y++) {\n    for (let x = 0; x < 128; x++) {\n      screen.px[y * 128 + x] = Math.floor(x / 8)\n    }\n  }\n}\n`,
          check: r => ran(r) || (count(F(r, 0), (v, x, y) => v === Math.floor(y / 4)) === W * H ? true : 'Every pixel should be Math.floor(y / 4): row 0 at 0, row 63 at 15.'),
          solution: `function draw(screen, frame) {\n  for (let y = 0; y < 64; y++) {\n    for (let x = 0; x < 128; x++) {\n      screen.px[y * 128 + x] = Math.floor(y / 4)\n    }\n  }\n}\n`,
        },
        {
          say: `<p>Writing <code>y * 128 + x</code> every time is tiring, so make your own word for it:
            a function <code>set(x, y, v)</code>.</p><p>But there's a trap. The list doesn't know about rows,
            so x = 130 on row 10 lands on <b>row 11</b>, at x 2. Run the code and look at the left edge.
            AERIA's <code>px()</code> in <code>head.c</code> guards against it:</p>
            <pre>if ((unsigned)x &lt; W &amp;&amp; (unsigned)y &lt; H) ...</pre>
            <p>In JavaScript: <code>if (x &lt; 0 || x &gt;= 128 || y &lt; 0 || y &gt;= 64) return</code>.
            <code>||</code> means "or"; <code>return</code> leaves the function at once.</p>`,
          task: `Add that guard to <code>set</code>, so pixels off the screen are simply not drawn.`,
          code: `function set(x, y, v) {\n  screen.px[y * 128 + x] = v\n}\n\nfunction draw(screen, frame) {\n  for (let x = 100; x < 140; x++) {\n    set(x, 10, 15)                     // runs off the right edge...\n  }\n  set(-3, 30, 15)                      // ...and this one off the left\n}\n`,
          check: r => {
            const f = F(r, 0); if (ran(r)) return ran(r);
            if (count(f, v => v > 0, 100, 10, 127, 10) !== 28) return 'Keep the line on row 10 from x 100 to the edge.';
            return count(f, v => v > 0, 0, 11, 20, 11) === 0 && px(f, 125, 29) === 0 ? true : 'Pixels still wrap onto the next (or last) row: add the if ... return to set.';
          },
          hints: ['The first line of set: <code>if (x &lt; 0 || x &gt;= 128 || y &lt; 0 || y &gt;= 64) return</code>'],
          solution: `function set(x, y, v) {\n  if (x < 0 || x >= 128 || y < 0 || y >= 64) return\n  screen.px[y * 128 + x] = v\n}\n\nfunction draw(screen, frame) {\n  for (let x = 100; x < 140; x++) {\n    set(x, 10, 15)\n  }\n  set(-3, 30, 15)\n}\n`,
        },
        {
          say: `<p>From here on a few words are <b>built in</b>, written like yours: <code>set(x, y, v)</code>,
            <code>get(x, y)</code>, <code>clear()</code>, <code>line(x0, y0, x1, y1, v)</code> (the
            stepping line AERIA's <code>line()</code> uses), <code>rect</code> and <code>box(x, y, w, h, v)</code>,
            <code>circle</code> and <code>disk(cx, cy, r, v)</code>, and <code>W</code> = 128, <code>H</code> = 64.</p>
            <p>A list can hold lists: <code>peaks[1]</code> is <code>[20, 22]</code>, and <code>peaks[1][0]</code> is 20.</p>`,
          task: `Join all the peaks with lines, using a loop (the first slope is done).`,
          code: `let peaks = [[0, 40], [20, 22], [38, 34], [60, 14], [84, 30], [104, 20], [127, 36]]\n\nfunction draw(screen, frame) {\n  line(peaks[0][0], peaks[0][1], peaks[1][0], peaks[1][1], 15)   // the first slope\n  // your turn: every peak to the next, in a loop\n}\n`,
          check: r => {
            const f = F(r, 0); if (ran(r)) return ran(r);
            const P = [[0, 40], [20, 22], [38, 34], [60, 14], [84, 30], [104, 20], [127, 36]];
            for (let i = 0; i < P.length - 1; i++) {
              const [a, b] = [P[i], P[i + 1]], mx = Math.round((a[0] + b[0]) / 2), my = Math.round((a[1] + b[1]) / 2);
              if (!count(f, v => v > 0, mx - 1, my - 1, mx + 1, my + 1)) return `The slope from (${a}) to (${b}) is missing.`;
            }
            return true;
          },
          hints: ['<code>for (let i = 0; i &lt; peaks.length - 1; i++) { line(peaks[i][0], peaks[i][1], peaks[i + 1][0], peaks[i + 1][1], 15) }</code>'],
          solution: `let peaks = [[0, 40], [20, 22], [38, 34], [60, 14], [84, 30], [104, 20], [127, 36]]\n\nfunction draw(screen, frame) {\n  for (let i = 0; i < peaks.length - 1; i++) {\n    line(peaks[i][0], peaks[i][1], peaks[i + 1][0], peaks[i + 1][1], 15)\n  }\n}\n`,
        },
        {
          say: `<p>A filled circle is every pixel whose distance from the middle is at most the radius.
            Pythagoras: <code>dx * dx + dy * dy &lt;= r * r</code>. No square roots needed (small chips
            like that).</p>`,
          task: `Make the full moon a crescent: draw a dark disk (level 0) of radius 8 at (104, 12) over it.`,
          code: `function draw(screen, frame) {\n  for (let y = 0; y < 64; y++) {\n    for (let x = 0; x < 128; x++) {\n      let dx = x - 100, dy = y - 14\n      if (dx * dx + dy * dy <= 9 * 9) set(x, y, 12)      // inside the moon\n    }\n  }\n}\n`,
          check: r => {
            const f = F(r, 0); if (ran(r)) return ran(r);
            if (!px(f, 93, 14)) return 'Keep the moon: its left edge (x 93) should still be lit.';
            return px(f, 104, 12) === 0 && px(f, 100, 14) === 0 && count(f) > 12 ? true : 'Cut the moon with a dark disk at (104, 12): <code>disk(104, 12, 8, 0)</code> after the loops.';
          },
          solution: `function draw(screen, frame) {\n  for (let y = 0; y < 64; y++) {\n    for (let x = 0; x < 128; x++) {\n      let dx = x - 100, dy = y - 14\n      if (dx * dx + dy * dy <= 9 * 9) set(x, y, 12)\n    }\n  }\n  disk(104, 12, 8, 0)\n}\n`,
        },
      ],
      outro: 'A screen is numbers in a row, and every shape is a rule for which numbers to change.',
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'frames', title: 'frames: making it move', minutes: 14, bench: 'oled',
      blurb: 'the frame counter, clearing, wrapping, sine waves and easing',
      steps: [
        {
          say: `<p><code>draw</code> is called again and again, and <code>frame</code> counts 0, 1, 2, …
            Set a pixel at <code>x = frame</code> and it walks right.</p>
            <p>But the screen <b>keeps</b> what you drew (a real framebuffer does too, until you change it),
            so you get a trail. AERIA's <code>ss_draw()</code> starts every frame by clearing:
            <code>for (int i = 0; i &lt; W * 2; i++) F[i] = 0;</code></p>`,
          task: `Add <code>clear()</code> as the first line of draw, so only one dot shows.`,
          code: `function draw(screen, frame) {\n  set(frame, 32, 15)\n}\n`, frames: 40,
          check: r => need(r, 40) || (count(F(r, 30)) === 1 && px(F(r, 30), 30, 32) ? true : 'In frame 30 there should be one lit pixel, at x 30.'),
          solution: `function draw(screen, frame) {\n  clear()\n  set(frame, 32, 15)\n}\n`,
        },
        {
          say: `<p>At frame 128 the dot leaves the screen for good. <code>%</code> is the remainder after
            dividing: <code>130 % 128</code> is 2. So <code>frame % 128</code> counts 0 to 127, then
            starts again: the dot wraps round. dream.c does this with whole passes: <code>tms = ms % T</code>.</p>`,
          task: `Make the dot come back on the left: x = <code>frame % 128</code>.`,
          code: `function draw(screen, frame) {\n  clear()\n  set(frame, 32, 15)\n}\n`, frames: 140,
          check: r => need(r, 140) || (px(F(r, 130), 2, 32) && count(F(r, 130)) === 1 ? true : 'At frame 130 the dot should be back at x 2.'),
          solution: `function draw(screen, frame) {\n  clear()\n  set(frame % 128, 32, 15)\n}\n`,
        },
        {
          quiz: { q: `Your Teletype firmware's <code>main.c</code> asks for a screen refresh every 63 ms
              (<code>timer_add(&amp;refreshTimer, 63, ...)</code>). About how many frames a second is that?`,
            options: ['63', 'about 16', '1000'], answer: 1,
            why: '1000 ms / 63 ms ≈ 16 frames a second. (AERIA ticks its screensavers 60 times a second; the bench lets you pick.)' },
        },
        {
          say: `<p><code>Math.sin</code> swings smoothly between -1 and 1 as its number grows. So</p>
            <pre>let y = 32 + Math.sin(frame * 0.1) * 20</pre>
            <p>bobs between 12 and 52. <code>0.1</code> sets the speed; <code>20</code> how far it swings.
            Pixels must land on whole numbers, but <code>set</code> and <code>disk</code> round down for you.</p>`,
          task: `Make the ball bob up and down between about 12 and 52 as it drifts right.`,
          code: `function draw(screen, frame) {\n  clear()\n  let x = 10 + frame * 0.5\n  let y = 32\n  disk(x, y, 3, 15)\n}\n`, frames: 120,
          check: r => {
            if (need(r, 120)) return need(r, 120);
            const ys = r.frames.map(f => centroid(f).y);
            if (Math.min(...ys) > 16 || Math.max(...ys) < 48) return 'It should swing from near 12 up top to near 52: y = 32 + Math.sin(frame * 0.1) * 20.';
            return centroid(F(r, 100)).x > centroid(F(r, 0)).x + 20 ? true : 'Keep it drifting right.';
          },
          solution: `function draw(screen, frame) {\n  clear()\n  let x = 10 + frame * 0.5\n  let y = 32 + Math.sin(frame * 0.1) * 20\n  disk(x, y, 3, 15)\n}\n`,
        },
        {
          say: `<p><b>Easing</b>: instead of jumping, go a fraction of the remaining way each frame.</p>
            <pre>y = y + (target - y) * 0.08</pre>
            <p>Far away it moves fast; close by, slowly: CSS's <code>ease-out</code>, by hand. The
            <code>y</code> is made with <code>let</code> <b>outside</b> draw, so it keeps its value from one
            frame to the next.</p>`,
          task: `Make the moon rise smoothly from 60 to 14 instead of jumping there.`,
          code: `let y = 60                   // made outside draw: it keeps its value between frames\n\nfunction draw(screen, frame) {\n  clear()\n  y = 14                       // jumps straight there\n  disk(100, y, 6, 12)\n}\n`, frames: 90,
          check: r => {
            if (need(r, 90)) return need(r, 90);
            const y = i => centroid(F(r, i)).y;
            if (y(0) < 48) return 'It should start low (near 60) and rise: y = y + (14 - y) * 0.08.';
            if (Math.abs(y(89) - 14) > 2) return 'By frame 90 it should have arrived near 14.';
            return y(0) - y(5) > y(40) - y(45) ? true : 'It should slow down as it arrives.';
          },
          solution: `let y = 60\n\nfunction draw(screen, frame) {\n  clear()\n  y = y + (14 - y) * 0.08\n  disk(100, y, 6, 12)\n}\n`,
        },
        {
          quiz: { q: `dream.c keeps no picture from frame to frame: <code>dream_band(ms, line, buf)</code>
              works everything out from <code>ms</code>, the time since the dream began. What does that make easy?`,
            options: ['Using less electricity', 'Jumping to any moment: the picture at 3 minutes in, without drawing the first 3 minutes', 'Drawing in colour'], answer: 1,
            why: 'Exactly: the emulator\'s <code>--shot</code> mode has a <code>dream:&lt;ms&gt;</code> view that does just that. Easing with a remembered y can\'t jump; a rule of time can.' },
        },
      ],
      outro: 'Motion is a picture that depends on a number that keeps growing.',
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'noise', title: 'noise: hills that never repeat', minutes: 14, bench: 'oled',
      blurb: 'a hash for steady randomness, smooth value noise, stars',
      steps: [
        {
          say: `<p><code>Math.random()</code> gives a new number every time, so a ridge made from it
            shivers each frame. dream.c uses a <b>hash</b> instead: a mixer that turns the same inputs into
            the same "random" number, every time.</p>
            <pre>static uint32_t hash(uint32_t a, uint32_t b, uint32_t c) {\n    uint32_t h = a * 0x9E3779B1u ^ (b + 0x7F4A7C15u) * 0x85EBCA77u ^ ...</pre>
            <p>It's built in as <code>hash(a, b, c)</code>, and <code>rand(i, seed)</code> gives it back as 0 to 1.</p>`,
          task: `Replace <code>Math.random()</code> with <code>rand(x, 1)</code> so the ridge holds still.`,
          code: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 30 + Math.floor(Math.random() * 10)\n    line(x, top, x, 63, 3)\n  }\n}\n`, frames: 6,
          check: r => need(r, 6) || (diff(F(r, 0), F(r, 5)) !== 0 ? 'It still shivers: frame 5 differs from frame 0.' : new Set(tops(F(r, 0), v => v > 0)).size >= 5 ? true : 'Keep a bumpy ridge: rand(x, 1) for each x.'),
          solution: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 30 + Math.floor(rand(x, 1) * 10)\n    line(x, top, x, 63, 3)\n  }\n}\n`,
        },
        {
          say: `<p>Still too spiky for mountains. <b>Value noise</b>: random heights only at whole numbers,
            and a smooth ease between them. Built in as <code>smooth(x, seed)</code>; here it is:</p>
            <pre>function smooth(x, seed) {\n  let i = Math.floor(x), f = x - i\n  let a = rand(i, seed), b = rand(i + 1, seed)\n  return a + (b - a) * f * f * (3 - 2 * f)\n}</pre>
            <p><code>f * f * (3 - 2 * f)</code> is smoothstep. dream.c has the same in integers:
            <code>f * f * (768 - 2 * f) / 65536</code>, with x in 256ths. Dividing x by 16 spreads the bumps 16 pixels apart.
            dream.c adds a second, quicker noise on top for crags: <code>noise(seed, fx, 14) + noise(seed + 7, fx * 3, 4)</code>.</p>`,
          task: `Make the ridge smooth: <code>20 + Math.floor(smooth(x / 16, 1) * 20)</code>.`,
          code: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(rand(x, 1) * 20)\n    line(x, top, x, 63, 3)\n  }\n}\n`, frames: 2,
          check: r => {
            if (need(r, 1)) return need(r, 1);
            const t = tops(F(r, 0), v => v > 0);
            for (let x = 1; x < W; x++) if (Math.abs(t[x] - t[x - 1]) > 2) return `Between x ${x - 1} and ${x} it jumps ${Math.abs(t[x] - t[x - 1])} rows: use smooth(x / 16, 1).`;
            return Math.max(...t) - Math.min(...t) >= 6 ? true : 'Keep some hills: times 20.';
          },
          solution: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(smooth(x / 16, 1) * 20)\n    line(x, top, x, 63, 3)\n  }\n}\n`,
        },
        {
          say: `<p>Stars, as dream.c makes them: a hash of the pixel's place, and only where it comes out
            a multiple of 157 (<code>if (h % 157 == 0)</code>), so about one pixel in 157. Because it's a hash,
            the same stars come back every frame.</p>`,
          task: `Above the ridge, light a star (level 4) wherever <code>hash(x, y, 7) % 100 === 0</code>.`,
          code: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(smooth(x / 16, 1) * 20)\n    for (let y = 0; y < top; y++) {\n      // a star here? your turn\n    }\n    line(x, top, x, 63, 3)\n  }\n}\n`, frames: 4,
          check: r => {
            if (need(r, 4)) return need(r, 4);
            const n = count(F(r, 0), v => v > 0, 0, 0, 127, 15);
            if (n < 5 || n > 80) return `I count ${n} stars up top: use hash(x, y, 7) % 100 === 0.`;
            return diff(F(r, 0), F(r, 3)) === 0 ? true : 'The stars should stay put (a hash, not Math.random).';
          },
          solution: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(smooth(x / 16, 1) * 20)\n    for (let y = 0; y < top; y++) {\n      if (hash(x, y, 7) % 100 === 0) set(x, y, 4)\n    }\n    line(x, top, x, 63, 3)\n  }\n}\n`,
        },
        {
          say: `<p>Now travel: add the frame to x before asking the noise, and the land slides by, and
            never repeats. dream.c: <code>(x + far_shift) * 256 / 22</code>.</p>`,
          task: `Slide the ridge left by one pixel every two frames: <code>smooth((x + Math.floor(frame / 2)) / 16, 1)</code>.`,
          code: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(smooth(x / 16, 1) * 20)\n    line(x, top, x, 63, 3)\n  }\n}\n`, frames: 8,
          check: r => {
            if (need(r, 8)) return need(r, 8);
            const a = tops(F(r, 0), v => v > 0), b = tops(F(r, 2), v => v > 0);
            let ok = 0; for (let x = 0; x < W - 1; x++) if (a[x + 1] === b[x]) ok++;
            return ok >= 120 ? true : 'Frame 2 should be frame 0 moved one pixel left.';
          },
          solution: `function draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    let top = 20 + Math.floor(smooth((x + Math.floor(frame / 2)) / 16, 1) * 20)\n    line(x, top, x, 63, 3)\n  }\n}\n`,
        },
      ],
      outro: 'A hash is randomness you can come back to: the same valley, every time you pass.',
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'parallax', title: 'parallax: the valley and the train', minutes: 14, bench: 'oled',
      blurb: 'layers at different speeds, and the train with its lit windows',
      steps: [
        {
          say: `<p>From a train window, far mountains crawl and near ones rush by. That's <b>parallax</b>,
            and dream.c does it in one line:</p>
            <pre>const int32_t far_shift = (int32_t)(tms / 160), near_shift = (int32_t)(tms / 70);</pre>
            <p>"the far range drifts slowly, the near one faster (we are moving)". Draw the far range first,
            the near one over it.</p>`,
          task: `Both ranges move at <code>frame / 4</code>. Make the far one slower (<code>frame / 8</code>) and the near one faster (<code>frame / 3</code>).`,
          code: PARALLAX(4, 4) + '}\n', frames: 25,
          check: r => {
            if (need(r, 25)) return need(r, 25);
            const lay = v => [tops(F(r, 0), x => x === v, 0, 39), tops(F(r, 24), x => x === v, 0, 39)];
            const [f0, f1] = lay(5), [n0, n1] = lay(1);
            const sf = bestShift(f0, f1), sn = bestShift(n0, n1);
            if (sf < 1) return 'The far range (level 5) should still move, slowly.';
            return sn >= 2 * sf ? true : `In 24 frames the far range moved ${sf} pixels and the near one ${sn}: the near one should move at least twice as far.`;
          },
          solution: PARALLAX(8, 3) + '}\n',
        },
        {
          say: `<p>The train, from dream.c's <code>train_at</code>: a dark body, gaps between cars, a row of lit windows:</p>
            <pre>if (y >= TRAIN_Y - 4 &amp;&amp; y &lt;= TRAIN_Y - 3) {\n    const int32_t k = (x - back) % 15;\n    if (k >= 3 &amp;&amp; k &lt;= 12 &amp;&amp; (k % 3) != 0) return 11;   // the lit windows\n}</pre>
            <p>Every 15 pixels a car; within it, <code>k</code> counts 0 to 14. Windows where k is 3 to 12 but
            not a multiple of 3: pairs of lit pixels with dark frames between.</p>`,
          task: `Give the train its windows: level 11 on rows 29 and 30, using <code>k = i % 15</code> along its length.`,
          code: PARALLAX(8, 3) + TRAIN_START + `  // the windows: your turn (i from 0 to 46 along the train)\n}\n`, frames: 41,
          check: r => {
            if (need(r, 41)) return need(r, 41);
            const n = count(F(r, 30), v => v === 11, 0, 29, 127, 30);
            if (n < 20) return 'In frame 30 I see ' + n + ' window pixels (level 11) on rows 29 and 30.';
            const dx = centroid(F(r, 40), 11).x - centroid(F(r, 30), 11).x;
            return dx > 12 && dx < 28 ? true : 'The windows should travel with the train.';
          },
          hints: ['<code>for (let i = 0; i &lt; 47; i++) { let k = i % 15; if (k &gt;= 3 &amp;&amp; k &lt;= 12 &amp;&amp; k % 3 !== 0) { set(back + i, 29, 11); set(back + i, 30, 11) } }</code>'],
          solution: PARALLAX(8, 3) + TRAIN_START + `  for (let i = 0; i < 47; i++) {\n    let k = i % 15\n    if (k >= 3 && k <= 12 && k % 3 !== 0) {\n      set(back + i, 29, 11)\n      set(back + i, 30, 11)\n    }\n  }\n  set(front, 31, 15)                         // the headlight\n}\n`,
        },
        {
          quiz: { q: 'With <code>far_shift = tms / 160</code> and <code>near_shift = tms / 70</code>, how far has each range moved after 7 seconds (7000 ms)?',
            options: ['far 160, near 70', 'far 43, near 100', 'far 100, near 43'], answer: 1,
            why: '7000 / 160 = 43 (whole numbers only), 7000 / 70 = 100. The near range moves more than twice as far.' },
        },
      ],
      outro: 'Depth on a flat screen is only speed: whatever moves faster looks nearer.',
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'mirror', title: 'the water mirror', minutes: 12, bench: 'oled',
      blurb: 'reflect the scene into the water, darken it, ripple it',
      steps: [
        {
          say: `<p>Here the picture is a <b>function</b>: <code>above(x, y)</code> gives the level of any
            point above the water. dream.c is built that way, which makes reflections easy: the water at row
            <code>y</code> is the scene at row</p>
            <pre>const int16_t my = (int16_t)(2 * SHORE - y);</pre>
            <p>With the shore at 40: row 41 shows row 39, row 42 shows row 38, and so on, upside down.</p>`,
          task: `Draw the water, rows 41 to 63: <code>set(x, y, above(x, 2 * SHORE - y))</code>.`,
          code: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  // the water, rows 41 to 63: your turn\n}\n`, frames: 2,
          check: r => {
            if (need(r, 1)) return need(r, 1);
            const f = F(r, 0);
            const ok = count(f, (v, x, y) => v === px(f, x, 80 - y), 0, 41, 127, 63);
            return ok > 0.98 * W * 23 && count(f, v => v > 0, 0, 41, 127, 63) > 500 ? true : 'Each water row y should copy row 80 - y.';
          },
          solution: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  for (let y = SHORE + 1; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      set(x, y, above(x, 2 * SHORE - y))\n    }\n  }\n}\n`,
        },
        {
          say: `<p>Water gives back less light. dream.c: <code>v = v * 2 / 3;</code> In C, dividing whole
            numbers drops the fraction; in JavaScript say so with <code>Math.floor</code>.</p>`,
          task: `Make the reflection two-thirds as bright: <code>Math.floor(above(...) * 2 / 3)</code>.`,
          code: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  for (let y = SHORE + 1; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      set(x, y, above(x, 2 * SHORE - y))\n    }\n  }\n}\n`, frames: 2, keep: false,
          check: r => {
            if (need(r, 1)) return need(r, 1);
            const f = F(r, 0);
            const ok = count(f, (v, x, y) => v === Math.floor(px(f, x, 80 - y) * 2 / 3), 0, 41, 127, 63);
            return ok > 0.98 * W * 23 ? true : 'Each water pixel should be Math.floor(two thirds) of the one it mirrors.';
          },
          solution: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  for (let y = SHORE + 1; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      set(x, y, Math.floor(above(x, 2 * SHORE - y) * 2 / 3))\n    }\n  }\n}\n`,
        },
        {
          say: `<p>Ripples: each water row slides sideways by -1, 0 or 1, chosen by a hash of the row and the
            time, and deeper rows slide further:</p>
            <pre>const int32_t ripple = (int32_t)(hash(seed, (uint32_t)y, tms / 240) % 3) - 1;\n... above(x + ripple * ((y - SHORE) / 5 + 1), my);</pre>
            <p><code>above</code> keeps x on the screen (<code>clamp</code>), as dream.c does.</p>`,
          task: `Ripple the water: <code>let r = hash(1, y, Math.floor(frame / 4)) % 3 - 1</code>, then read <code>above(x + r * (Math.floor((y - SHORE) / 5) + 1), ...)</code>.`,
          code: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  for (let y = SHORE + 1; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      set(x, y, Math.floor(above(x, 2 * SHORE - y) * 2 / 3))\n    }\n  }\n}\n`, frames: 12,
          check: r => {
            if (need(r, 12)) return need(r, 12);
            if (diff(F(r, 0), F(r, 8), 0, 40) !== 0) return 'Keep the sky still: only the water should move.';
            if (diff(F(r, 0), F(r, 8), 41, 63) < 20) return 'The water should change over time: Math.floor(frame / 4) in the hash.';
            const rows = [...waterRows(F(r, 0), 40, v => Math.floor(v * 2 / 3)), ...waterRows(F(r, 8), 40, v => Math.floor(v * 2 / 3))];
            if (rows.some(w => w.match < 0.85)) return 'Each water row should still be the darker mirror, just slid sideways.';
            return rows.filter(w => w.shift).length >= 4 ? true : 'Most rows aren\'t sliding: multiply the ripple by (Math.floor((y - SHORE) / 5) + 1).';
          },
          solution: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n${MIRROR_TOP}  for (let y = SHORE + 1; y < H; y++) {\n    let r = hash(1, y, Math.floor(frame / 4)) % 3 - 1\n    for (let x = 0; x < W; x++) {\n      set(x, y, Math.floor(above(x + r * (Math.floor((y - SHORE) / 5) + 1), 2 * SHORE - y) * 2 / 3))\n    }\n  }\n}\n`,
        },
      ],
      outro: 'A reflection is the same picture read upside down; a ripple is reading it a little to the side.',
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'weather', title: 'weather: rain and fog', minutes: 14, bench: 'oled',
      blurb: 'particles that fall and come back, and fog that drifts',
      steps: [
        {
          say: `<p>A raindrop is a <b>particle</b>: a few numbers that change every frame. JavaScript
            keeps them together in an <b>object</b>, <code>{ x: 64, y: 0, speed: 1.5 }</code>, and
            <code>drop.y</code> reads one. AERIA's sky (<code>cloudfin/parts/sky.c</code>) has the same, in C:</p>
            <pre>typedef struct { int16_t x, y; int8_t v, phase; } Drop;</pre>
            <p>and when a drop passes the water it goes back to the top:
            <code>if ((d->y >> 4) > WATER_Y) { d->y = ...; d->x = ...; }</code></p>`,
          task: `When the drop passes the water (y over 44), put it back at the top (y = 0) at a new x.`,
          code: `let drop = { x: 64, y: 0, speed: 1.5 }\n\nfunction draw(screen, frame) {\n  clear()\n  line(0, 44, 127, 44, 3)                       // the water's surface\n  drop.y = drop.y + drop.speed\n  line(drop.x, drop.y, drop.x, drop.y + 3, 12)  // a raindrop is a short line\n  // when it passes the water, back to the top: your turn\n}\n`, frames: 120,
          check: r => {
            if (need(r, 120)) return need(r, 120);
            const seen = r.frames.filter(f => count(f, v => v >= 12, 0, 0, 127, 43) > 0).length;
            // one fall is seen for 29 frames, and a new x can land just off the glass (127.5 rounds to 128), even twice
            return seen > 45 ? true : 'The drop falls once and is gone: if (drop.y > 44) { drop.y = 0; drop.x = Math.random() * W }';
          },
          solution: `let drop = { x: 64, y: 0, speed: 1.5 }\n\nfunction draw(screen, frame) {\n  clear()\n  line(0, 44, 127, 44, 3)\n  drop.y = drop.y + drop.speed\n  if (drop.y > 44) {\n    drop.y = 0\n    drop.x = Math.random() * W\n  }\n  line(drop.x, drop.y, drop.x, drop.y + 3, 12)\n}\n`,
        },
        {
          say: `<p>Rain is many drops: a list of objects, made once, moved in a loop every frame.
            <code>for (let d of drops)</code> visits each one. sky.c keeps 72 (<code>#define MAX_DROPS 72</code>).</p>`,
          task: `Make it pour: 40 drops instead of 3.`,
          code: `let drops = []\nfor (let i = 0; i < 3; i++) {\n  drops.push({ x: Math.random() * W, y: Math.random() * 44, speed: 1 + Math.random() })\n}\n\nfunction draw(screen, frame) {\n  clear()\n  line(0, 44, 127, 44, 3)\n  for (let d of drops) {\n    d.y = d.y + d.speed\n    if (d.y > 44) {\n      d.y = 0\n      d.x = Math.random() * W\n    }\n    line(d.x, d.y, d.x - 1, d.y + 3, 12)\n  }\n}\n`, frames: 61,
          check: r => need(r, 61) || (count(F(r, 60), v => v >= 12) >= 60 ? true : 'I see too few drops: change the 3 in the first loop.'),
          solution: `let drops = []\nfor (let i = 0; i < 40; i++) {\n  drops.push({ x: Math.random() * W, y: Math.random() * 44, speed: 1 + Math.random() })\n}\n\nfunction draw(screen, frame) {\n  clear()\n  line(0, 44, 127, 44, 3)\n  for (let d of drops) {\n    d.y = d.y + d.speed\n    if (d.y > 44) {\n      d.y = 0\n      d.x = Math.random() * W\n    }\n    line(d.x, d.y, d.x - 1, d.y + 3, 12)\n  }\n}\n`,
        },
        {
          say: `<p>Fog is noise that drifts, thickest at the water and thinning as it rises. dream.c:</p>
            <pre>const int32_t fog = (d - 2 - (SHORE - y) / 2) * dusk / 16;\nif (fog > v) v = fog;</pre>
            <p><code>d</code> is how thick the fog is at this x (noise moving with time); every two rows up
            takes one level away.</p>`,
          task: `Set <code>fog</code> to <code>Math.floor(d - (SHORE - y) / 2)</code>.`,
          code: `const SHORE = 44\n\nfunction draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    for (let y = 28; y < SHORE; y++) {\n      let d = smooth((x + frame * 0.6) / 18, 3) * 8      // how thick the fog is here, 0..8\n      let fog = 0                                        // your turn\n      set(x, y, fog)\n    }\n  }\n  line(0, SHORE, 127, SHORE, 3)\n}\n`, frames: 12,
          check: r => {
            if (need(r, 12)) return need(r, 12);
            const f = F(r, 0);
            if (count(f, v => v > 0, 0, 28, 127, 43) < 100) return 'No fog yet: fog = Math.floor(d - (SHORE - y) / 2).';
            if (mean(f, 43, 43) <= mean(f, 31, 31)) return 'It should be thickest near the water (row 43) and thin out going up.';
            return diff(F(r, 0), F(r, 10), 28, 43) > 20 ? true : 'Keep it drifting: frame in the noise.';
          },
          solution: `const SHORE = 44\n\nfunction draw(screen, frame) {\n  clear()\n  for (let x = 0; x < W; x++) {\n    for (let y = 28; y < SHORE; y++) {\n      let d = smooth((x + frame * 0.6) / 18, 3) * 8\n      let fog = Math.floor(d - (SHORE - y) / 2)\n      set(x, y, fog)\n    }\n  }\n  line(0, SHORE, 127, SHORE, 3)\n}\n`,
        },
        {
          quiz: { q: `sky.c keeps each drop's position in sixteenths of a pixel and draws it at <code>d->x >> 4</code> (that's ÷ 16). Why?`,
            options: ['To make the drops smaller', 'So a slow drop can move less than a pixel a frame using whole numbers only', 'Because the screen has 16 greys'], answer: 1,
            why: 'Yes: that\'s <b>fixed point</b>, fractions without floats. Snow moves at a quarter of the speed (<code>d->v / 4</code>) and still glides. More of it in C, lesson 8.' },
        },
      ],
      outro: 'Weather is a list of tiny things, each with a few numbers, all moved by one loop.',
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'greys', title: 'sixteen greys, or two', minutes: 16, bench: 'oled',
      blurb: 'fades, Bayer dithering for the Octatrack, and the whole train dream',
      steps: [
        {
          say: `<p>A fade is a multiplication. dream.c: <code>row[x] = (uint8_t)(above(x, y) * fade >> 4);</code>
            with <code>fade</code> from 0 to 16. <code>>> 4</code> shifts the bits four places right: a
            quick way to divide by 16 and drop the fraction.</p>`,
          task: `Fade the picture in over the first 32 frames: <code>let fade = Math.min(16, Math.floor(frame / 2))</code>, and set <code>v * fade >> 4</code>.`,
          code: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n  for (let y = 0; y <= SHORE; y++) {\n    for (let x = 0; x < W; x++) {\n      let v = above(x, y)\n      set(x, y, v)\n    }\n  }\n}\n`, frames: 41,
          check: r => {
            if (need(r, 41)) return need(r, 41);
            if (count(F(r, 0)) !== 0) return 'Frame 0 should be dark.';
            const k = mean(F(r, 16)) / (mean(F(r, 40)) || 1);
            return mean(F(r, 40)) > 1 && k > 0.3 && k < 0.7 ? true : 'Halfway (frame 16) it should be about half as bright as at frame 40.';
          },
          solution: MIRROR_SCENE + `\nfunction draw(screen, frame) {\n  let fade = Math.min(16, Math.floor(frame / 2))\n  for (let y = 0; y <= SHORE; y++) {\n    for (let x = 0; x < W; x++) {\n      let v = above(x, y)\n      set(x, y, v * fade >> 4)\n    }\n  }\n}\n`,
        },
        {
          screen: 'oct',
          say: `<p>The Octatrack's screen has no greys. AERIA's <code>HARDWARE.md</code>: "The LCD: 128 × 64,
            1 bit per pixel … Stock gets grey by dithering only; the display is effectively monochrome."
            (The bench is in Octatrack mode now: anything 8 or more shows as on.)</p>
            <p><b>Ordered dithering</b> fakes grey with a pattern. AERIA's 4 × 4 Bayer matrix:</p>
            <pre>static const uint8_t bayer[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};\nstatic int dither_on(int x, int y, int level) { return bayer[(y &amp; 3) * 4 + (x &amp; 3)] &lt; level; }</pre>
            <p>A pixel is on when the matrix number at its spot is less than the level: level 4 lights 4 of
            every 16, evenly spread. It's built in as <code>BAYER</code>.</p>`,
          task: `Dither the gradient: on (15) where <code>BAYER[(y % 4) * 4 + (x % 4)] &lt; lv</code>, else off.`,
          code: `function draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      let lv = Math.floor(x / 8)          // 0..15 across: the grey we want\n      set(x, y, lv >= 8 ? 15 : 0)         // on or off, nothing between\n    }\n  }\n}\n`, frames: 1,
          check: r => {
            if (need(r, 1)) return need(r, 1);
            const f = F(r, 0);
            if (count(f, v => v !== 0 && v !== 15)) return 'Only 0 and 15: the Octatrack has nothing between.';
            const d = []; for (let s = 0; s < 16; s++) d.push(count(f, v => v > 0, s * 8, 0, s * 8 + 7, 63));
            for (let s = 1; s < 16; s++) if (d[s] < d[s - 1]) return 'Each strip of 8 columns should be at least as lit as the one to its left.';
            return new Set(d).size >= 12 ? true : 'I see only ' + new Set(d).size + ' different densities: use the BAYER matrix.';
          },
          solution: `function draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      let lv = Math.floor(x / 8)\n      set(x, y, BAYER[(y % 4) * 4 + (x % 4)] < lv ? 15 : 0)\n    }\n  }\n}\n`,
        },
        {
          frames: 300,
          say: `<p>Everything together: the train dream, in your JavaScript. <code>prepare</code> works out
            the frame (dusk, fade, the ridges at two speeds, where the train is), <code>above</code> is the
            scene, <code>draw</code> mirrors it into the water. Read it top to bottom: you've written every
            kind of line in it.</p>
            <p>One piece is missing. In dream.c, once the sky is dark enough:</p>
            <pre>if (dusk &lt; 9 &amp;&amp; y &lt; 20) {\n    const uint32_t h = hash(seed, (uint32_t)(x + (int32_t)(tms / 160)), (uint32_t)y);\n    if (h % 157 == 0) v = (h >> 12) % 3 + 2 + ...;\n}</pre>`,
          task: `Add the stars where the comment says: when <code>dusk &lt; 9</code> and <code>y &lt; 20</code>, a star (level 2 to 4) where <code>hash(7, x + Math.floor(f / 8), y) % 157 === 0</code>. Run it and wait for night.`,
          code: dreamJS(STARS_TODO),
          check: r => {
            if (need(r, 300)) return need(r, 300);
            if (count(F(r, 299), v => v > 0, 0, 0, 127, 12) < 4) return 'At frame 299 (night) I see no stars in the top rows.';
            return count(F(r, 60), v => v > 0, 0, 0, 127, 12) === 0 ? true : 'Stars should only come out once dusk is under 9, not at frame 60.';
          },
          hints: [`<code>${STARS.trim().replace(/</g, '&lt;')}</code>`],
          solution: DREAM_JS,
        },
      ],
      outro: 'You rebuilt the dream: noise, layers, a mirror, fog, a fade and the night. Now take it to the metal.',
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'metal', title: 'down to the metal, and a dream of your own', minutes: 25, bench: 'oledc', lang: 'c',
      blurb: 'C with whole numbers: 4 KB framebuffers, fixed point, the real dream.c, the idle timer',
      steps: [
        {
          say: `<p>Now in C, as on the Teletype. A framebuffer is an array of bytes: <code>uint8_t</code>
            is a whole number from 0 to 255 in one byte. The program prints each pixel as one hex digit
            (<code>%x</code>: 0-9 then a-f for 10-15), 64 lines of 128; the bench reads them back and plays them.</p>`,
          task: `Draw the gradient from lesson 1 instead of the line: every pixel <code>y / 4</code> (C drops the fraction by itself).`,
          code: C`#include <stdio.h>
#include <stdint.h>

#define W 128
#define H 64
uint8_t fb[H * W];          /* 8192 numbers, 0..15: one byte each */

int main(void)
{
    for (int x = 0; x < W; x++) fb[20 * W + x] = 15;    /* a line across row 20 */

    /* print the frame: 64 lines of 128 hex digits */
    for (int y = 0; y < H; y++) {
        for (int x = 0; x < W; x++) printf("%x", fb[y * W + x]);
        printf("\n");
    }
    return 0;
}
`,
          check: r => ran(r) || (!(r.frames || []).length ? 'No frame came back: print 64 lines of 128 hex digits.' : count(F(r, 0), (v, x, y) => v === Math.floor(y / 4)) === W * H ? true : 'Every pixel should be y / 4: two loops, y outside, x inside.'),
          solution: C`#include <stdio.h>
#include <stdint.h>

#define W 128
#define H 64
uint8_t fb[H * W];

int main(void)
{
    for (int y = 0; y < H; y++)
        for (int x = 0; x < W; x++) fb[y * W + x] = y / 4;

    for (int y = 0; y < H; y++) {
        for (int x = 0; x < W; x++) printf("%x", fb[y * W + x]);
        printf("\n");
    }
    return 0;
}
`,
        },
        {
          say: `<p>A pixel only needs 4 bits (0-15), so a byte can hold two: 128 × 64 × 4 bits = <b>4,096
            bytes</b>, half the size. The Teletype's own screen driver (<code>libavr32/src/screen.c</code>) keeps
            <code>screenBuf[GRAM_BYTES]</code> with <code>GRAM_BYTES 4096 // 2 pixels per byte</code>, and packs them so:</p>
            <pre>*pScr = ((*data) &amp; 0xf);           // the left pixel: the low four bits\ndata++;\n*pScr |= (0xf0 &amp; ((*data) &lt;&lt; 4));   // the right pixel: the high four bits</pre>
            <p><code>&amp;</code> keeps only some bits (<code>0xf0</code> = the high four), <code>|</code> adds bits,
            <code>&lt;&lt; 4</code> moves bits four places up. <code>oled.h</code> gives you <code>show(fb)</code>, which prints any of these shapes.</p>`,
          task: `Fix <code>set</code> for the packed buffer: even x into the low four bits, odd x into the high four, keeping the other pixel.`,
          code: C`#include <stdint.h>
#include "oled.h"

uint8_t fb[W * H / 2];        /* 4096 bytes: two pixels in every byte */

void set(int x, int y, int v)
{
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    int i = (y * W + x) / 2;  /* the byte that holds this pixel */
    fb[i] = v;                /* wrong: this wipes the other pixel in the byte */
}

int main(void)
{
    for (int x = 0; x < W; x++) set(x, 20, 15);        /* a bright line */
    for (int y = 0; y < H; y++) set(y * 2 + 1, y, 9);  /* a dim diagonal, on odd columns */
    show(fb);
    return 0;
}
`,
          check: r => {
            if (ran(r)) return ran(r);
            const f = F(r, 0); if (!f) return 'No frame: keep show(fb).';
            if (r.bytes !== 4096) return 'Keep the framebuffer at 4096 bytes (W * H / 2).';
            if (count(f, v => v === 15, 0, 20, 127, 20) < 127) return 'Row 20 should be bright all the way across: both pixels of each byte.';
            for (let y = 0; y < H; y++) if (y !== 20 && px(f, y * 2 + 1, y) !== 9) return `The diagonal pixel at x ${y * 2 + 1}, y ${y} should be 9: odd x goes in the high four bits (v << 4).`;
            return true;
          },
          hints: ['<code>if (x % 2 == 0) fb[i] = (fb[i] &amp; 0xf0) | v; else fb[i] = (fb[i] &amp; 0x0f) | (v &lt;&lt; 4);</code>'],
          solution: C`#include <stdint.h>
#include "oled.h"

uint8_t fb[W * H / 2];

void set(int x, int y, int v)
{
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    int i = (y * W + x) / 2;
    if (x % 2 == 0) fb[i] = (fb[i] & 0xf0) | v;          /* left pixel: low four bits */
    else            fb[i] = (fb[i] & 0x0f) | (v << 4);   /* right pixel: high four bits */
}

int main(void)
{
    for (int x = 0; x < W; x++) set(x, 20, 15);
    for (int y = 0; y < H; y++) set(y * 2 + 1, y, 9);
    show(fb);
    return 0;
}
`,
        },
        {
          bench: null,
          quiz: { q: `The Teletype has 96 KB of RAM, and most of it is spoken for (the Orca Seaflake README: "57 KB of static data and bss of the 96 KB; the rest is heap and the 8 KB stack. That is why there is only one screensaver."). dream.c draws one band at a time into <code>static u8 band[128 * 8]</code>. How big is that band, and what would a whole frame at one byte a pixel cost?`,
            options: ['128 bytes; 1 KB', '1,024 bytes; 8,192 bytes', '4,096 bytes; 4,096 bytes'], answer: 1,
            why: 'One byte a pixel, 128 × 8 = 1,024. A whole frame would be 8,192 bytes, on top of the driver\'s own packed 4,096. Drawing in bands of 8 rows keeps the dream to a kilobyte, plus its two ridge arrays (2 × 128 int16 = 512 bytes).' },
        },
        {
          say: `<p>Small chips often have no floating-point hardware, so firmware does fractions with
            whole numbers. Two tricks, both from your Octatrack code:</p>
            <ul><li><b>A sine table</b>: AERIA's <code>sine[64]</code> holds one turn in 64 steps, -127 to 127. <code>sine[t &amp; 63]</code> wraps round (<code>&amp; 63</code> is <code>% 64</code> for whole numbers).</li>
            <li><b>Fixed point</b>: keep x in sixteenths, move by 12 a frame (0.75 of a pixel), draw at <code>x16 >> 4</code>, as sky.c draws drops at <code>d->x >> 4</code>.</li></ul>`,
          task: `Rewrite the bouncing dot with no <code>float</code> and no <code>sinf</code>: <code>sine[(t * 4) &amp; 63] * 20 / 127</code> for y, and x in sixteenths.`,
          code: C`#include <stdint.h>
#include <math.h>
#include "oled.h"

` + SINE_C + C`
uint8_t fb[H][W];

int main(void)
{
    float x = 4;                                  /* floats: fine on a Mac, slow or missing on small chips */
    for (int t = 0; t < 16; t++) {
        memset(fb, 0, sizeof fb);
        int y = 32 + (int)(sinf(t * 0.4f) * 20);
        fb[y][(int)x] = 15;
        x += 0.75f;
        show(fb);
    }
    return 0;
}
`,
          check: r => {
            const src = noComments(r.code);
            if (/\b(float|double)\b|\bsinf?\s*\(/.test(src)) return 'No float, double, sin or sinf: use the table and sixteenths.';
            if (ran(r)) return ran(r);
            if ((r.frames || []).length < 16) return 'Show 16 frames.';
            const ys = r.frames.map(f => centroid(f).y), dx = centroid(F(r, 15)).x - centroid(F(r, 0)).x;
            if (Math.max(...ys) - Math.min(...ys) < 30) return 'It should still swing about 20 rows up and down.';
            return dx >= 9 && dx <= 13 ? true : `It moved ${dx} pixels in 15 frames; at 12/16 a frame it should be about 11.`;
          },
          solution: C`#include <stdint.h>
#include "oled.h"

` + SINE_C + C`
uint8_t fb[H][W];

int main(void)
{
    int x16 = 4 * 16;                                  /* x in sixteenths of a pixel */
    for (int t = 0; t < 16; t++) {
        memset(fb, 0, sizeof fb);
        int y = 32 + sine[(t * 4) & 63] * 20 / 127;    /* the table */
        fb[y][x16 >> 4] = 15;                          /* >> 4: whole pixels */
        x16 += 12;                                     /* 12/16 = 0.75 of a pixel a frame */
        show(fb);
    }
    return 0;
}
`,
        },
        {
          say: `<p>And now the real thing: this is <code>module/dream.c</code> from your Teletype firmware,
            exactly as it is, with a little <code>main</code> at the bottom that does what the Teletype's
            <code>handler_ScreenRefresh</code> does: <code>dream_band(ms, i, band)</code> for the 8 bands, then
            draws each. Integers only, about 1.5 KB of RAM. Run it: these are 8 seconds of the first train.</p>`,
          task: `Find the lit windows in <code>train_at</code> and make them burn at full brightness (15).`,
          code: DREAM_C + DREAM_MAIN,
          check: r => {
            if (ran(r)) return ran(r);
            if ((r.frames || []).length < 8) return 'Keep the main at the bottom: it prints the frames.';
            return r.frames.some(f => count(f, v => v === 15, 0, 29, 127, 30) >= 10) ? true : 'The windows (rows 29 and 30) are still 11: look for "return 11;" in train_at.';
          },
          solution: DREAM_C.replace('return 11;', 'return 15;') + DREAM_MAIN,
        },
        {
          say: `<p>How a screensaver plugs into firmware. In your Teletype's <code>main.c</code>:</p>
            <pre>#define SS_TIMEOUT (10 /* minutes */ * 60 * 100)\n#define SS_DARK (SS_TIMEOUT + 50 /* minutes */ * 60 * 100)</pre>
            <p>A timer event every 10 ms adds one to <code>ss_counter</code>; the screen refresh draws the dream
            once it passes <code>SS_TIMEOUT</code>; at <code>SS_DARK</code> the screen goes black ("an OLED left lit
            for hours burns in"). And every key starts with:</p>
            <pre>if (ss_counter >= SS_TIMEOUT) {\n    exit_screensaver();\n    return;\n}\nss_counter = 0;</pre>
            <p>AERIA does the same with its WAIT setting (1 to 60 minutes; the manual: "The key or knob that wakes
            the unit does only that"). A Mac screensaver like your UNIQLO rebuild is the same deal at a bigger
            scale: macOS calls <code>startAnimation</code>, <code>animateOneFrame</code>, <code>stopAnimation</code>.</p>`,
          task: `In <code>process_keypress</code>, make a key that arrives during the dream only wake it (call <code>exit_screensaver()</code> and return), like main.c.`,
          code: IDLE(`    /* your turn: if the dream is on, a key only wakes it */\n    ss_counter = 0;\n    printf("%5.1f min: key %c typed\\n", now / 6000.0, key);\n`),
          check: r => {
            if (ran(r)) return ran(r);
            const o = r.stdout || '';
            if (/key b typed/.test(o)) return 'The key at 30 minutes was typed into the grid: while dreaming, a key should only wake it.';
            if (!/key a typed/.test(o)) return 'The key at 3 minutes (the dream is off) should still be typed.';
            if (!/30\.0 min: woke up/.test(o)) return 'At 30 minutes it should say "woke up".';
            return /13\.0 min: the dream/.test(o) && /40\.0 min: the dream/.test(o) && /90\.0 min: dark/.test(o) ? true : 'The dream should start 10 minutes after each key (13 and 40) and go dark 50 minutes later (90).';
          },
          solution: IDLE(`    if (ss_counter >= SS_TIMEOUT) {\n        exit_screensaver();\n        return;\n    }\n    ss_counter = 0;\n    printf("%5.1f min: key %c typed\\n", now / 6000.0, key);\n`),
        },
        {
          bench: 'oled', lang: 'pixels', frames: 220,
          say: `<p>Your turn to dream. dream.c's dream came from your dream journal; pick another one and
            write it at the top, in a sentence, as dream.c does. Then build it from what you know: a scene
            function, layers at different speeds, a mirror, particles, noise, a fade.</p>
            <p>Make it kind to an OLED, as dream.c is: "each pass is a different valley, so nothing stays lit in
            one place (OLEDs burn in)". The starter is an example dream so you can see the shape: replace it with yours.</p>`,
          task: `Make your dream: it moves, uses at least 5 greys, stays dim (average brightness at most 6), and nothing stays bright in one place.`,
          code: MY_DREAM,
          check: r => {
            if (need(r, 220)) return need(r, 220);
            const f = F(r, 120);
            if (diff(F(r, 20), f) < 50) return 'It should move: frame 120 looks like frame 20.';
            if (greys(f) < 5) return `I see ${greys(f)} greys in frame 120: use at least 5.`;
            if (mean(f) > 6) return `It's bright (average ${mean(f).toFixed(1)}): keep it at 6 or less, an OLED lasts longer dim.`;
            const stuck = count(F(r, 40), (v, x, y) => v >= 12 && [100, 160, 219].every(k => px(F(r, k), x, y) >= 12));
            return stuck > 20 ? `${stuck} pixels stay bright in the same place all along: let them drift.` : count(f) < 300 ? 'Almost nothing is lit: draw your scene.' : true;
          },
          solution: MY_DREAM,
        },
      ],
      outro: `From a list of numbers to a dream in firmware. Keep going in the playground; when one is ready, port it to C with
        <code>dream.c</code> as your template (a <code>dream_band(ms, line, buf)</code>, integers only) and try it in the emulator's
        <code>--shot</code> mode before it ever goes near the module.`,
    },
    // ------------------------------------------------------------------ 9, 10, 11: motion graphics (lessons-motion.js)
    ...MOTION_LESSONS,
    ...DEEP,
  ],

  playground: {
    bench: 'oled', lang: 'pixels', file: 'dream.js', starter: DREAM_JS,
    about: `<p>Make screensavers. Your program needs a <code>function draw(screen, frame)</code>; the screen
      is <code>screen.px</code>, 8,192 numbers from 0 to 15 (index <code>y * 128 + x</code>).</p>
      <p>Built in: <code>set get clear line rect box circle disk</code>, <code>hash rand smooth</code>,
      <code>BAYER dither clamp print</code>, <code>W H</code>. The Octatrack button shows how it looks in 1 bit.</p>
      <p>The starter is the train dream. Save your own dreams below.</p>`,
  },

  puzzles: [
    { id: 'pixels-snow', title: 'snow that never piles up', bench: 'oled', lang: 'pixels', frames: 300,
      say: '<p>Snow falls on the ground (rows 57 to 63, level 3)… and through it, and then it\'s gone for good.</p>',
      task: 'Keep the snow falling forever, and never draw a flake on the ground: a flake that reaches it starts again at the top.',
      code: `const GROUND = 56\nlet flakes = []\nfor (let i = 0; i < 60; i++) {\n  flakes.push({ x: Math.random() * W, y: Math.random() * GROUND, v: 0.3 + Math.random() * 0.5 })\n}\n\nfunction draw(screen, frame) {\n  clear()\n  box(0, GROUND + 1, W, H - GROUND - 1, 3)        // the ground: rows 57 to 63\n  for (let f of flakes) {\n    f.y = f.y + f.v\n    set(f.x, f.y, 12)\n  }\n}\n`,
      check: r => {
        if (need(r, 300)) return need(r, 300);
        for (let i = 0; i < 300; i += 7) if (count(r.frames[i], v => v !== 3, 0, 57, 127, 63)) return `In frame ${i} a flake is on the ground.`;
        return count(F(r, 299), v => v >= 12, 0, 0, 127, 56) >= 30 ? true : 'By frame 299 the sky has run out of snow.';
      },
      hints: ['Before set: <code>if (f.y > GROUND) { f.y = 0; f.x = Math.random() * W }</code>'],
      solution: `const GROUND = 56\nlet flakes = []\nfor (let i = 0; i < 60; i++) {\n  flakes.push({ x: Math.random() * W, y: Math.random() * GROUND, v: 0.3 + Math.random() * 0.5 })\n}\n\nfunction draw(screen, frame) {\n  clear()\n  box(0, GROUND + 1, W, H - GROUND - 1, 3)\n  for (let f of flakes) {\n    f.y = f.y + f.v\n    if (f.y >= GROUND + 1) {\n      f.y = 0\n      f.x = Math.random() * W\n    }\n    set(f.x, f.y, 12)\n  }\n}\n` },
    { id: 'pixels-dither4', title: 'a gradient in four greys', bench: 'oled', lang: 'pixels', frames: 1,
      say: '<p>A screen with only four greys: 0, 5, 10 and 15. Make a smooth gradient from black (left) to full (right) anyway.</p>',
      task: 'Use only 0, 5, 10 and 15; dither between neighbouring steps with BAYER so the strips brighten smoothly.',
      code: `function draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      let lv = x * 15 / 127                     // the grey we want, 0..15\n      set(x, y, Math.round(lv))\n    }\n  }\n}\n`,
      check: r => {
        if (need(r, 1)) return need(r, 1);
        const f = F(r, 0);
        if (count(f, v => v % 5 !== 0)) return 'Only 0, 5, 10 and 15 are allowed.';
        const m = []; for (let s = 0; s < 16; s++) { let t = 0; for (let y = 0; y < H; y++) for (let x = s * 8; x < s * 8 + 8; x++) t += px(f, x, y); m.push(t / 512); }
        for (let s = 1; s < 16; s++) if (m[s] < m[s - 1] - 0.3) return 'It should get brighter from left to right.';
        if (m[0] > 2 || m[15] < 13) return 'Start near black and end near full.';
        return new Set(m.map(v => v.toFixed(1))).size >= 10 ? true : 'Only a few steps show: dither between them with BAYER.';
      },
      hints: ['<code>let base = Math.floor(lv / 5)</code>, <code>let part = (lv / 5 - base) * 16</code>: go up a step where <code>BAYER[(y % 4) * 4 + (x % 4)] &lt; part</code>.'],
      solution: `function draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      let lv = x * 15 / 127\n      let base = Math.floor(lv / 5)\n      let part = (lv / 5 - base) * 16\n      let up = BAYER[(y % 4) * 4 + (x % 4)] < part\n      set(x, y, Math.min(15, (base + (up ? 1 : 0)) * 5))\n    }\n  }\n}\n` },
    { id: 'pixels-ripple', title: 'a reflection that ripples', bench: 'oled', lang: 'pixels', frames: 12,
      say: '<p>A lake with its shore at row 32. The water copies the sky like glass; make it water.</p>',
      task: 'Each water row: the mirror, two-thirds as bright (Math.floor), slid sideways by a ripple that changes over time. The sky stays still.',
      code: `function above(x, y) {\n  x = clamp(x, 0, W - 1)\n  let v = Math.floor(y / 4)\n  if ((x - 30) ** 2 + (y - 10) ** 2 <= 25) v = 14              // the moon\n  if (y >= 18 + smooth(x / 14, 4) * 12) v = 2                 // the hills\n  return v\n}\n\nfunction draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      set(x, y, y <= 32 ? above(x, y) : above(x, 64 - y))\n    }\n  }\n}\n`,
      check: r => {
        if (need(r, 12)) return need(r, 12);
        if (diff(F(r, 0), F(r, 10), 0, 32) !== 0) return 'The sky (rows 0 to 32) should stay still.';
        if (diff(F(r, 0), F(r, 10), 33, 63) < 10) return 'The water should change over time.';
        const rows = [...waterRows(F(r, 0), 32, v => Math.floor(v * 2 / 3), 63, 4), ...waterRows(F(r, 10), 32, v => Math.floor(v * 2 / 3), 63, 4)];
        if (rows.some(w => w.match < 0.85)) return 'Each water row should be the mirror at two-thirds brightness, slid by a few pixels at most.';
        return rows.filter(w => w.shift).length >= 4 ? true : 'It doesn\'t ripple yet: slide the rows sideways.';
      },
      solution: `function above(x, y) {\n  x = clamp(x, 0, W - 1)\n  let v = Math.floor(y / 4)\n  if ((x - 30) ** 2 + (y - 10) ** 2 <= 25) v = 14\n  if (y >= 18 + smooth(x / 14, 4) * 12) v = 2\n  return v\n}\n\nfunction draw(screen, frame) {\n  for (let y = 0; y < H; y++) {\n    let r = hash(5, y, Math.floor(frame / 3)) % 3 - 1\n    for (let x = 0; x < W; x++) {\n      set(x, y, y <= 32 ? above(x, y) : Math.floor(above(x + r * 2, 64 - y) * 2 / 3))\n    }\n  }\n}\n` },
    { id: 'pixels-table', title: 'make the sine table', bench: 'oledc', lang: 'c',
      say: '<p>AERIA\'s <code>sine[64]</code> was worked out once, on a computer, and typed in as whole numbers. Make it yourself: the program runs on the Mac, so floats are fine here.</p>',
      task: 'Print the 64 numbers: for i from 0 to 63, 127 × sin(i × 2π / 64), rounded to the nearest whole number.',
      code: C`#include <stdio.h>
#include <math.h>

int main(void)
{
    for (int i = 0; i < 64; i++) {
        printf("%d, ", 0);
    }
    printf("\n");
    return 0;
}
`,
      check: r => {
        if (ran(r)) return ran(r);
        const n = (String(r.stdout || '').match(/-?\d+/g) || []).map(Number);
        if (n.length < 64) return 'Print 64 numbers.';
        for (let i = 0; i < 64; i++) if (Math.abs(n[i] - SINE64[i]) > 1) return `Number ${i} is ${n[i]}; AERIA's table has ${SINE64[i]}.`;
        return true;
      },
      hints: ['<code>(int)lroundf(127 * sinf(i * 2 * 3.14159265f / 64))</code>'],
      solution: C`#include <stdio.h>
#include <math.h>

int main(void)
{
    for (int i = 0; i < 64; i++) {
        printf("%d, ", (int)lround(127 * sin(i * 2 * M_PI / 64)));
    }
    printf("\n");
    return 0;
}
` },
    ...MOTION_PUZZLES,
  ],

  tests: [
    { name: 'the JS bench draws frames the checks can read', run: async () => {
      const r = runProgram('function draw(screen, frame) { clear(); set(frame, 3, 15) }', { frames: 5 });
      return r.ok && px(r.frames[4], 4, 3) === 15 && count(r.frames[4]) === 1 ? true : JSON.stringify(r.output);
    } },
    { name: 'a loop that never ends is stopped, with the line', run: async () => {
      const r = runProgram('function draw(screen, frame) {\n  while (true) {\n  }\n}', { frames: 2 });
      return !r.ok && /round and round/.test(r.error) ? true : String(r.error);
    } },
    { name: 'hex rows and PGM both parse', run: async () => {
      const row = 'f'.repeat(128) + '\n', a = parseFrames('F 4096\n' + row.repeat(64));
      const b = parseFrames('P2\n128 64\n255\n' + '255 '.repeat(128 * 64));
      return a.frames.length === 1 && a.bytes === 4096 && b.frames.length === 1 && b.frames[0][100] === 15 ? true : 'parse failed';
    } },
    { name: 'the JavaScript dream matches the real dream.c, pixel for pixel (clang)', run: async ww => {
      const r = await runOledC(ww.api, DREAM_C + DREAM_MAIN);
      if (!r.frames.length) return r.error || r.output;
      for (let k = 0; k < r.frames.length; k++) { const d = diff(r.frames[k], dreamFrame(64000 + k * 500)); if (d) return `frame ${k}: ${d} pixels differ`; }
      return true;
    } },
  ],

  links: [['peregrinstudio on Instagram (the look of the motion chapter)', 'https://www.instagram.com/peregrinstudio/'],
    ['WCAG contrast ratio', 'https://www.w3.org/TR/WCAG21/#contrast-enhanced'], ['easing functions (easings.net)', 'https://easings.net/'],
    ['Bayer dithering (Wikipedia)', 'https://en.wikipedia.org/wiki/Ordered_dithering'],
    ['Lode\'s value noise and more', 'https://lodev.org/cgtutor/randomnoise.html'],
    ['monome Teletype', 'https://monome.org/docs/teletype/']],
};
