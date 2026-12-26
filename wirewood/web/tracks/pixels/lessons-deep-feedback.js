// pixels, going deep: pictures made from the picture before
import { W, H, px } from './pix.js';
import { fill } from '../../core/fill.js';
import { need, checkLife, checkWrap, checkRD } from './deep.js';

const S = String.raw;

const GRID_JS = S`const GW = 64          // the grid: 64 by 32 cells
const GH = 32          // each cell is 2 by 2 pixels
`;
const SHOW_JS = S`
function draw(screen, frame) {
  clear()
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      if (now[y * GW + x]) rect(x * 2, y * 2, 2, 2, 15)
    }
  }
  step()
}
`;
const life = (seed, u, v, write, swap) => GRID_JS + S`let now = new Uint8Array(GW * GH)
let next = new Uint8Array(GW * GH)
let seed = ${seed}
for (let c of seed) {
  now[c[1] * GW + c[0]] = 1
}

function neighbours(x, y) {
  let n = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      let u = ${u}
      let v = ${v}
      let self = dx === 0 && dy === 0
      if (!self && u >= 0 && u < GW && v >= 0 && v < GH) {
        n = n + now[v * GW + u]
      }
    }
  }
  return n
}

function step() {
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let i = y * GW + x
      let n = neighbours(x, y)
      let alive = n === 3 || (n === 2 && now[i] === 1)
      ${write}[i] = alive ? 1 : 0
    }
  }
${swap}}
` + SHOW_JS;
const SWAP = S`  let t = now
  now = next
  next = t
`;

/** what step 1 should show after `frames` pictures */
function ribbon(frames) {
  let p = new Float64Array(W * H);
  for (let f = 0; f < frames; f++) {
    const q = Float64Array.from(p);
    for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) q[y * W + x] = p[(y - 1) * W + x] * 0.95;
    q.fill(0, 0, W);
    const m = Math.round(64 + 40 * Math.sin(f / 6));
    for (let x = m - 4; x <= m + 4; x++) q[x] = 15;
    p = q;
  }
  return p;
}

export default {
  id: 'feedback', title: 'pictures that read themselves', minutes: 26, bench: 'oled',
  blurb: 'Trails, cells and spots: each picture is made from the one before, and that needs two buffers.',
  steps: [
    {
      frames: 60,
      say: S`<p>Point a camera at its own monitor and you get a tunnel. Each picture is made from the last one, shifted and a little darker. That is <b>feedback</b>, and it costs very little code.</p>
<p>Here a bright dash swings to and fro along row 0. In every frame, each row should take over the row above it at 0.95 of its light, so the dash trails a ribbon behind it. <code>screen.px</code> is the list of all 8,192 levels.</p>
<p>But you see bars down to the floor. Row 1 copies row 0, then row 2 copies the <i>new</i> row 1, and so on. One frame does the work of sixty.</p>`,
      task: 'The line <code>let old = screen.px</code> makes a second <i>name</i> for the same list. Make <code>old</code> a real copy, with <code>Float64Array.from(…)</code>.',
      ...fill(S`
function draw(screen, frame) {
  let old = ⟪Float64Array.from(screen.px)¦screen.px⟫
  for (let y = 1; y < H; y++) {
    for (let x = 0; x < W; x++) {
      screen.px[y * W + x] = old[(y - 1) * W + x] * 0.95
    }
  }
  let middle = Math.round(64 + 40 * Math.sin(frame / 6))
  rect(0, 0, W, 1, 0)
  rect(middle - 4, 0, 9, 1, 15)
}
`),
      check: r => {
        if (need(r, 60)) return need(r, 60);
        for (const n of [1, 5, 59]) {
          const want = ribbon(n + 1), f = r.frames[n];
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(px(f, x, y) - want[y * W + x]) > 1) {
            return px(f, x, y) > want[y * W + x] ? `In frame ${n} row ${y} is already lit at x ${x}. Light should fall one row a frame, so frame ${n} reaches row ${n}.`
              : `In frame ${n}, x ${x}, y ${y} should have level ${Math.round(want[y * W + x])}; it has ${px(f, x, y)}.`;
          }
        }
        return true;
      },
      hints: ['<code>Float64Array.from(screen.px)</code> makes a new list with the same numbers in it.', 'Going through the rows from the bottom up works as well here. Can you see why?'],
    },
    {
      frames: 60,
      say: S`<p>Conway's <b>Game of Life</b>, from 1970: a grid of cells, each alive or dead. A cell looks at its eight neighbours. With exactly 3 alive, it lives in the next picture. With 2 it stays as it is. Otherwise it is dead. All cells decide at the same moment.</p>
<p>That last sentence is the catch. This program writes each answer straight into <code>now</code>, so the next cell counts a neighbour that has already moved on.</p>
<p>The cure is <b>double buffering</b>: read from one list, write into the other, and swap them when the whole grid is done. Swapping two names copies nothing.</p>`,
      task: 'In <code>step</code>, write into <code>next</code>. After the loops, swap: keep <code>now</code> in <code>t</code>, let <code>now</code> be <code>next</code>, and let <code>next</code> be <code>t</code>.',
      ...fill(life('[[3, 2], [4, 3], [2, 4], [3, 4], [4, 4],\n  [41, 14], [42, 14], [40, 15], [41, 15], [41, 16]]', 'x + dx', 'y + dy', '⟪next¦now⟫', '⟪' + SWAP + '¦⟫')),
      check: checkLife,
      hints: ['Two places: <code>next[i] = …</code> inside the loops, and three lines after them.', '<code>let t = now</code>, <code>now = next</code>, <code>next = t</code>. They go before the last <code>}</code> of <code>step</code>.'],
    },
    {
      frames: 125,
      say: S`<p>Five cells in the right shape crawl along forever: a <b>glider</b>. Here it reaches the edge, finds no neighbours there, and curls up into a block.</p>
<p>Let the edges meet instead, so what leaves on the right comes in on the left. The remainder <code>%</code> does that: <code>64 % 64</code> is 0. For -1 there's a snag, as in JavaScript and C <code>-1 % 64</code> is -1. Add the width first, and it comes out as 63.</p>`,
      task: 'Wrap <code>u</code> and <code>v</code>: <code>(x + dx + GW) % GW</code>, and the same for <code>y</code> with <code>GH</code>.',
      ...fill(life('[[59, 26], [60, 27], [58, 28], [59, 28], [60, 28]]', '⟪(x + dx + GW) % GW¦x + dx⟫', '⟪(y + dy + GH) % GH¦y + dy⟫', 'next', SWAP)),
      check: checkWrap,
      hints: ['Both lines are in <code>neighbours</code>. The test below them can stay: it is now always true.'],
    },
    {
      frames: 90,
      say: S`<p>Now cells that hold an amount instead of yes or no. Two chemicals, <code>A</code> and <code>B</code>, spread over the grid. Where one A meets two B, the A turns into B. A little A is fed in all the time, and some B is taken away. This is the <b>Gray-Scott</b> model, and it can grow spots, stripes and coral.</p>
<p><code>lap(g, x, y)</code> is ready: the average of the neighbours minus the cell itself, so more flows in where there is less. (The name is short for Laplacian.) The reaction is <code>a * b * b</code>, one A times two B.</p>
<pre>new A = a + lap of A       - reaction + FEED * (1 - a)
new B = b + half lap of B  + reaction - (KILL + FEED) * b</pre>`,
      task: 'Write those two lines, for <code>A2[i]</code> and <code>B2[i]</code>. The two buffers and the swap are there already.',
      ...fill(GRID_JS + S`const FEED = 0.055
const KILL = 0.062
let A = new Float64Array(GW * GH).fill(1)
let B = new Float64Array(GW * GH)
let A2 = new Float64Array(GW * GH)
let B2 = new Float64Array(GW * GH)
for (let y = 13; y < 19; y++) {
  for (let x = 29; x < 35; x++) {
    B[y * GW + x] = 1          // one drop of B
  }
}

function lap(g, x, y) {
  let up = (y + GH - 1) % GH * GW
  let down = (y + 1) % GH * GW
  let row = y * GW
  let l = (x + GW - 1) % GW
  let r = (x + 1) % GW
  let near = g[up + x] + g[down + x] + g[row + l] + g[row + r]
  let far = g[up + l] + g[up + r] + g[down + l] + g[down + r]
  return near * 0.2 + far * 0.05 - g[row + x]
}

function step() {
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let i = y * GW + x
      let a = A[i]
      let b = B[i]
      let reaction = a * b * b
      A2[i] = ⟪a + lap(A, x, y) - reaction + FEED * (1 - a)¦a⟫
      B2[i] = ⟪b + lap(B, x, y) / 2 + reaction - (KILL + FEED) * b¦b⟫
    }
  }
  let t = A
  A = A2
  A2 = t
  t = B
  B = B2
  B2 = t
}

function draw(screen, frame) {
  for (let k = 0; k < 8; k++) {
    step()
  }
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      let level = Math.min(15, Math.floor(B[y * GW + x] * 40))
      rect(x * 2, y * 2, 2, 2, level)
    }
  }
}
`),
      check: checkRD,
      hints: ['What A loses in the reaction, B gains: minus in one line, plus in the other.', '<code>a + lap(A, x, y) - reaction + FEED * (1 - a)</code>', '<code>b + lap(B, x, y) / 2 + reaction - (KILL + FEED) * b</code>'],
    },
    {
      say: S`<p>Try <code>FEED = 0.037</code> and <code>KILL = 0.06</code> in the last step, when you like. Small changes in those two numbers give quite different growth.</p>`,
      quiz: {
        q: 'Someone tidies up the three swap lines of Life and leaves only <code>now = next</code>. The first generation is right, everything after it is wrong. Why?',
        options: ['The list next must be cleared before it is used again', 'Both names now mean one list, so the program reads what it is writing', 'Copying the whole list takes longer than a frame'],
        answer: 1,
        why: 'now = next copies no cells, it only points the name at the same list. From then on there is one buffer again, with all its trouble. The third name t is what keeps the old list alive for reuse. In C, with pointers, you get exactly the same bug.',
        wrong: { 0: 'Every cell of next gets a fresh value in each step, so nothing old survives in it.', 2: 'Nothing is copied at all, and that is the problem here.' },
      },
    },
  ],
  outro: 'The same rule holds inside the display. If the chip shows its memory while you are writing to it, you see half of the new picture and half of the old: tearing. A second buffer cures that too, if there is memory for one.',
};
