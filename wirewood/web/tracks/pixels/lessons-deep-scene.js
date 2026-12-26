// pixels, going deep: the capstone, one small scene from the parts of this chapter
import { W, H, px, diff, count, runProgram } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, need, near, n2, probe, checkBudget } from './deep.js';

const S = String.raw;

const SKY_JS = S`let back = new Uint8Array(W * H)     // sky and moon

function light(x, y) {               // wanted, 0 to 15
  let sky = y / 63 * 3
  let d = Math.hypot(x - 104, y - 15) - 9
  let c = clamp(0.5 - d, 0, 1)
  return sky + (12 - sky) * c
}

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    let b = BAYER[(y % 4) * 4 + (x % 4)]
    back[y * W + x] = Math.floor(light(x, y) + (b + 0.5) / 16)
  }
}
`;
const CUBE_JS = S`
let corners = []
for (let i = 0; i < 8; i++) {
  corners.push([i & 1 ? 12 : -12, i & 2 ? 12 : -12,
    i & 4 ? 12 : -12])
}
let edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3],
  [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]

function turn(p, a) {                // about the upright axis
  let c = Math.cos(a)
  let s = Math.sin(a)
  return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c]
}

function tip(p, a) {                 // forward and back
  let c = Math.cos(a)
  let s = Math.sin(a)
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]
}
`;
const CORNER_JS = S`
function corner(p, a, cx, cy) {      // where it lands
  let q = tip(turn(p, a), a * 0.6)
  let z = q[2] + 64
  return [cx + q[0] * 64 / z, cy - q[1] * 64 / z]
}
`;
const EMBERS_JS = S`
const POOL = 24
const STEP = 1 / 60
let embers = []
let oldest = 0
let born = 0

function emit(x, y) {
  born = born + 1
  let e = { x: x, y: y, vx: rand(born) * 40 - 20, vy: -10 }
  ⟪if (embers.length < POOL) {
    embers.push(e)
  } else {
    embers[oldest] = e
    oldest = (oldest + 1) % POOL
  }¦embers.push(e)⟫
}

function moveEmbers() {
  for (let e of embers) {
    e.vy = e.vy + 30 * STEP
    e.x = e.x + e.vx * STEP
    e.y = e.y + e.vy * STEP
  }
}
`;
const done = src => fill(src).solution;
const EMBERS = '\n' + done(EMBERS_JS);
const GLASS_JS = S`
let writes = 0
function put(x, y, v) {          // the only way to the glass
  set(x, y, v)
  writes = writes + 1
}
`;
const RESTORE_JS = S`
let touched = []

function plot(x, y, v) {             // draw over the sky
  x = Math.round(x)
  y = Math.round(y)
  if (x < 0 || x >= W || y < 0 || y >= H) return
  put(x, y, v)
⟪  touched.push([x, y])
¦⟫}

function skyBack(frame) {
⟪  if (frame > 0) {
    for (let t of touched) {
      put(t[0], t[1], back[t[1] * W + t[0]])
    }
    touched = []
    return
  }
¦⟫  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      put(x, y, back[y * W + x])
    }
  }
}
`;
const STROKE_JS = S`
function stroke(a, b, v) {           // a line, through plot
  let dx = b[0] - a[0]
  let dy = b[1] - a[1]
  let n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), 1))
  for (let i = 0; i <= n; i++) {
    plot(a[0] + dx * i / n, a[1] + dy * i / n, v)
  }
}
`;
const PLACE_JS = S`
function place(frame) {              // the middle of the cube
  ⟪return [64 + 44 * Math.sin(frame / 25),
    34 + 12 * Math.sin(frame / 17)]¦return [44, 34]⟫
}
`;
const DRAW_JS = S`
function draw(screen, frame) {
  let [cx, cy] = place(frame)
  skyBack(frame)
  let p = corners.map(c => corner(c, frame / 20, cx, cy))
  for (let e of edges) {
    stroke(p[e[0]], p[e[1]], 15)
  }
  if (frame % 3 === 0) emit(cx, cy)
  for (let i = 0; i < 4; i++) {
    moveEmbers()                     // 4 steps: 1/15 second
  }
  for (let e of embers) {
    plot(e.x, e.y, 9)
  }
  if (frame === 59) print('writes ' + writes)
}
`;
const STILL = '\n' + fill(PLACE_JS).code;
const scene = (restore, place) => SKY_JS + CUBE_JS + CORNER_JS + EMBERS + GLASS_JS + restore + STROKE_JS + place + DRAW_JS;
const RESTORE = '\n' + done(RESTORE_JS);

const wanted = (x, y) => { const sky = y / 63 * 3, c = Math.max(0, Math.min(1, 0.5 - (Math.hypot(x - 104, y - 15) - 9))); return sky + (12 - sky) * c; };
const turnTip = (p, a) => {
  const c = Math.cos(a), s = Math.sin(a), t = a * 0.6, x = p[0] * c - p[2] * s, z0 = p[0] * s + p[2] * c;
  const y = p[1] * Math.cos(t) - z0 * Math.sin(t), z = p[1] * Math.sin(t) + z0 * Math.cos(t) + 64;
  return [50 + x * 64 / z, 30 - y * 64 / z];
};
let full = null;       // the scene with the whole sky redrawn every frame: what the faster one must look like

export default {
  id: 'scene', title: 'a night with a cube in it', minutes: 34, bench: 'oled',
  blurb: 'Dithered sky, smooth moon, wireframe, embers: one scene, on a budget, with checks on its pixels.',
  steps: [
    {
      frames: 1,
      say: S`<p>The last lesson of this chapter builds one scene from its parts. Every step keeps what the one before it made.</p>
<p>First the part that never moves: a sky that grows lighter towards the ground, and a moon. They are worked out once, before <code>draw</code>, into a list called <code>back</code>. <code>light(x, y)</code> is the level a pixel wants, with a fraction.</p>`,
      task: 'Two repairs. In <code>light</code>, let <code>c</code> be the moon\'s coverage, <code>clamp(0.5 - d, 0, 1)</code>. In the loop, replace the rounding with an ordered dither, so the bands go.',
      ...fill(SKY_JS.replace('let c = clamp(0.5 - d, 0, 1)', 'let c = ⟪clamp(0.5 - d, 0, 1)¦d < 0 ? 1 : 0⟫')
        .replace('Math.floor(light(x, y) + (b + 0.5) / 16)', '⟪Math.floor(light(x, y) + (b + 0.5) / 16)¦Math.round(light(x, y))⟫') + S`
function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      set(x, y, back[y * W + x])
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const f = r.frames[0];
        for (let y = 0; y < 64; y += 4) {
          let got = 0, want = 0;
          for (let j = y; j < y + 4; j++) for (let x = 0; x < 64; x++) { got += px(f, x, j); want += wanted(x, j); }
          if (Math.abs(got - want) / 256 > 0.12) return `Rows ${y} to ${y + 3} of the sky want a level of ${n2(want / 256)} on average; I see ${n2(got / 256)}. Rounding makes bands: add (b + 0.5) / 16 and drop the fraction.`;
        }
        const off = count(f, (v, x, y) => Math.abs(v - wanted(x, y)) > 1.01, 90, 0, 120, 30);
        return off ? `${off} pixels around the moon are more than a level off. Those on its edge should be partly lit.` : true;
      },
      hints: ['<code>Math.floor(light(x, y) + (b + 0.5) / 16)</code>', '<code>b</code> is there already, waiting to be used.'],
    },
    {
      frames: 90,
      say: S`<p>Now the cube, tumbling. <code>turn</code> spins it about the upright axis. <code>tip</code> is the same sum with <code>y</code> and <code>z</code> instead of <code>x</code> and <code>z</code>, so it leans forward and back.</p>
<p>The corners in the list never change. For each frame, <code>corner</code> takes one of them through turn, tip and perspective, and gives its place on the glass, with the cube's middle at <code>cx</code>, <code>cy</code>.</p>`,
      task: 'Finish <code>corner</code>: turn <code>p</code> by <code>a</code>, tip the result by <code>a * 0.6</code>, add 64 to its <code>z</code>, then divide with a focal length of 64.',
      ...fill(SKY_JS + CUBE_JS + S`
function corner(p, a, cx, cy) {      // where it lands
⟪  let q = tip(turn(p, a), a * 0.6)
  let z = q[2] + 64
  return [cx + q[0] * 64 / z, cy - q[1] * 64 / z]
¦  return [cx + p[0], cy - p[1]]
⟫}

function draw(screen, frame) {
  for (let i = 0; i < W * H; i++) {
    screen.px[i] = back[i]
  }
  let p = corners.map(c => corner(c, frame / 20, 44, 34))
  for (let e of edges) {
    let a = p[e[0]]
    let b = p[e[1]]
    line(a[0], a[1], b[0], b[1])
  }
}
`),
      check: r => {
        if (need(r, 90)) return need(r, 90);
        for (const [p, a] of [[[12, 12, 12], 0], [[12, -12, 12], 0.8], [[-12, 12, -12], 2]]) {
          const g = probe(r, `corner([${p}], ${a}, 50, 30)`), w = turnTip(p, a), v = g.value || [];
          if (g.error) return g.error;
          if (!near(v[0], w[0], 0.05) || !near(v[1], w[1], 0.05)) return `corner([${p}], ${a}, 50, 30) gave [${[v[0], v[1]].map(n2)}]; I expected [${w.map(n2)}].` + (a ? ' Turn first, then tip.' : ' Nothing is turned at 0, so look at the perspective.');
        }
        return diff(r.frames[0], r.frames[30]) > 50 ? true : 'corner is right, but the picture stands still.';
      },
      hints: ['<code>let q = tip(turn(p, a), a * 0.6)</code>', 'Then <code>z = q[2] + 64</code>, and <code>cx + q[0] * 64 / z</code>. Up is minus.'],
    },
    {
      frames: 160,
      say: S`<p>Embers fall from the cube. <code>emit</code> makes one, and <code>moveEmbers</code> moves them all by a fixed step of 1/60 second. A picture lasts 1/15 second, so <code>draw</code> takes four steps.</p>
<p>Now the list grows for ever. On a computer you'd notice after an hour. On a small device the memory is full by lunch.</p>`,
      task: 'Repair <code>emit</code>: at most <code>POOL</code> embers. When the pool is full, the new one takes the place of the oldest. <code>oldest</code> is there to remember whose turn it is.',
      ...fill(SKY_JS + CUBE_JS + CORNER_JS + EMBERS_JS + S`
function draw(screen, frame) {
  for (let i = 0; i < W * H; i++) {
    screen.px[i] = back[i]
  }
  let p = corners.map(c => corner(c, frame / 20, 44, 34))
  for (let e of edges) {
    let a = p[e[0]]
    let b = p[e[1]]
    line(a[0], a[1], b[0], b[1])
  }
  if (frame % 3 === 0) emit(44, 34)
  for (let i = 0; i < 4; i++) {
    moveEmbers()                     // 4 steps: 1/15 second
  }
  for (let e of embers) {
    set(e.x, e.y, 9)
  }
}
`),
      check: r => {
        if (need(r, 160)) return need(r, 160);
        for (const n of [10, 24, 25, 100]) {
          const g = probe(r, `(() => { for (let i = 0; i < ${n}; i++) emit(i, 5); return embers.map(e => e.x) })()`);
          if (g.error) return g.error;
          const v = g.value, want = Math.min(n, 24);
          if (v.length !== want) return `After ${n} calls of emit there are ${v.length} embers; I expected ${want}.`;
          const gone = Array.from({ length: want }, (_, i) => n - want + i).filter(x => !v.includes(x));
          if (gone.length) return `After ${n} embers the newest 24 should be left, but number ${gone[0] + 1} is missing. Is it really the oldest that gives way?`;
        }
        return true;
      },
      hints: ['While there is room (<code>embers.length &lt; POOL</code>), <code>push</code>. Otherwise write to <code>embers[oldest]</code>.', '<code>oldest = (oldest + 1) % POOL</code> moves on, and starts again at 0 after the last.'],
    },
    {
      frames: 60,
      say: S`<p>Now the cost. All drawing goes through <code>put</code>, which counts. The sky is 8,192 writes in every frame, to put back a few hundred pixels.</p>
<p>A dirty rectangle around the cube and all the embers would be large and mostly sky. With a scattered picture it is better to keep a list of the very pixels you <b>touched</b>. Next frame, take each of them from <code>back</code>, and you have a clean sky again.</p>`,
      task: 'Let <code>plot</code> remember each place in <code>touched</code>. In <code>skyBack</code>, put back only those when <code>frame &gt; 0</code>, then empty the list. The pictures must stay exactly the same.',
      ...fill(scene(RESTORE_JS, STILL)),
      check: r => {
        if (need(r, 60)) return need(r, 60);
        full = full || runProgram(fill(scene(RESTORE_JS, STILL)).code, { frames: 60 }).frames;
        for (let i = 0; i < 60; i++) {
          const d = diff(r.frames[i], full[i]);
          if (d) return `Frame ${i} differs from the full redraw in ${d} pixels. ${i ? 'Is every plotted place remembered, and put back before the new drawing?' : 'The first frame still needs the whole sky.'}`;
        }
        const m = (r.prints || []).map(l => String(l).match(/writes (\d+)/)).filter(Boolean).pop();
        if (!m) return 'Keep the print line: it says how many writes it took.';
        const each = Math.round((+m[1] - W * H) / 59);
        return each <= 1000 ? true : `${each.toLocaleString('en')} writes a frame, after the first. It can be done in well under 1,000. Is the touched list emptied each time?`;
      },
      hints: ['In <code>plot</code>, after the <code>put</code>: <code>touched.push([x, y])</code>.', 'For each <code>t</code> of <code>touched</code>: <code>put(t[0], t[1], back[t[1] * W + t[0]])</code>. Then <code>touched = []</code> and <code>return</code>, before the big loops.'],
    },
    {
      frames: 160,
      say: S`<p>One thing left, and it is about the glass. An OLED pixel wears out as it shines. If the bright cube always sits in the same spot, that spot will be dimmer in a year: <b>burn-in</b>.</p>
<p>From here the scene is yours. Move the cube, change the sky, the embers, the speed. The check only measures the pixels: 160 frames, at least 4 greys, at most 1,024 pixels changing in a frame, always something moving, and motion in at least half of the screen's 32 squares of 16 by 16.</p>`,
      task: 'Make <code>place(frame)</code> wander, for example with a slow sine for each direction. Then change whatever you like, inside the budget.',
      ...fill(scene(RESTORE, PLACE_JS)),
      check: checkBudget,
      hints: ['<code>64 + 44 * Math.sin(frame / 25)</code> swings between 20 and 108.', 'Give the height another speed, such as <code>frame / 17</code>, so the path doesn\'t repeat soon.'],
    },
    {
      say: S`<p>You have been on the other side of such checks for a whole chapter. Here is one to judge. Your scene has a test that compares frame 40 with a stored picture, pixel for pixel. You replace <code>Math.sin</code> with a table, for speed. The test fails: 40 pixels differ, each by one level.</p>`,
      quiz: {
        q: 'What do you do?',
        options: ['Put Math.sin back: a failing test means the change is wrong', 'Look at where the 40 pixels are. If they are only edges, store the new picture and note why', 'Delete the test: pictures can\'t be tested'],
        answer: 1,
        why: 'An exact comparison tells you that something changed, never whether it is worse. That is for you to see. One level along moving edges is what a coarser sine does. The same 40 pixels in a clump in the sky would be a bug. For things that must always hold, such as the budget or the pool size, write a check that measures just that: it survives honest changes.',
        wrong: { 0: 'The change did what you meant it to. The test only noticed a difference.', 2: 'Then the next change that really breaks the picture goes unnoticed.' },
      },
    },
  ],
  outro: 'Sky, moon, cube, embers, and under 1,000 writes a frame. The parts carry over to C and a real display: keep the background in flash, the touched list in a fixed array, and measure again there.',
};
