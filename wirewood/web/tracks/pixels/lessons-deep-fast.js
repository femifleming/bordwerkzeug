// pixels, going deep: fast enough
import { H, W, px, centroid } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, near, n2, probe, checkDirty } from './deep.js';

const S = String.raw;

export default {
  id: 'fast', title: 'fast enough', minutes: 26, bench: 'oled',
  blurb: 'Measure, then find what really takes the time: memory, the wire, or the sums.',
  steps: [
    {
      say: S`<p>Before making anything faster, measure it. At 60 pictures a second, a frame has 1000 / 60, about <b>16.7 milliseconds</b> (ms). A frame that needs more comes late, and the eye sees a hitch.</p>
<p>The <b>mean</b>, all times added up and divided by how many there are, hides this. Fifty-nine frames of 5 ms and one of 80 have a mean of about 6, which sounds lovely. So report the worst frame as well, and how many came late.</p>`,
      task: 'Finish <code>report(times)</code>. It returns the <code>mean</code>, the <code>worst</code> time, and <code>late</code>: how many took longer than <code>BUDGET</code>.',
      ...fill(S`
const BUDGET = 1000 / 60

function report(times) {
  let sum = 0
  let worst = 0
  let late = 0
  for (let t of times) {
    sum = sum + t
⟪    if (t > worst) worst = t
    if (t > BUDGET) late = late + 1
¦⟫  }
  return { mean: sum / times.length, worst: worst, late: late }
}

let times = []
for (let i = 0; i < 60; i++) {
  times.push(i % 20 === 19 ? 40 : 5 + rand(i))
}
let r = report(times)
print('mean ' + r.mean.toFixed(1) + ' ms')
print('worst ' + r.worst.toFixed(1) + ' ms, late ' + r.late)
for (let i = 0; i < 60; i++) {
  rect(4 + i * 2, 60 - times[i], 1, times[i], 9)
}
rect(0, Math.round(60 - BUDGET), W, 1, 4)
`),
      check: r => {
        if (ran(r)) return ran(r);
        for (const [t, mean, worst, late] of [[[5, 5, 80, 6], 24, 80, 1], [[16, 17, 18, 3], 13.5, 18, 2], [[4, 3], 3.5, 4, 0]]) {
          const g = probe(r, `report([${t}])`), v = g.value || {};
          if (g.error) return g.error;
          if (!near(v.mean, mean, 0.01)) return `The mean of ${t.join(', ')} is ${mean}; yours is ${n2(v.mean)}.`;
          if (v.worst !== worst) return `The worst of ${t.join(', ')} is ${worst}; yours is ${n2(v.worst)}.`;
          if (v.late !== late) return `Of ${t.join(', ')} ms, ${late} ${late === 1 ? 'is' : 'are'} longer than 16.7; you count ${n2(v.late)}.`;
        }
        return true;
      },
      hints: ['Two <code>if</code>s inside the loop, one for each number.', '<code>if (t &gt; worst) worst = t</code>'],
    },
    {
      say: S`<p>A processor in a computer rarely fetches a single byte from memory. It fetches a <b>line</b>, often 64 neighbours at once, and keeps the latest ones close by in a <b>cache</b>. Asking for a neighbour next is nearly free.</p>
<p>The picture is stored row after row, at <code>y * W + x</code>. So one step across is the next byte, and one step down is 128 bytes on, in another line.</p>
<p>This program is a toy model of such a cache. It remembers only 16 lines, and counts how often it has to fetch one.</p>`,
      task: 'Every pixel is visited, and nearly every visit is a fetch. Change the order of the loops, so memory is read in the order in which it lies.',
      ...fill(S`
let cache = []
let fetches = 0
let visits = 0

function visit(x, y) {
  let where = Math.floor((y * W + x) / 64)   // which line
  if (!cache.includes(where)) {
    fetches = fetches + 1
    cache.push(where)
    if (cache.length > 16) cache.shift()   // forget the oldest
  }
  visits = visits + 1
  set(x, y, (x + y) % 16)
}

⟪for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    visit(x, y)
  }
}¦for (let x = 0; x < W; x++) {
  for (let y = 0; y < H; y++) {
    visit(x, y)
  }
}⟫
print(visits + ' visits, ' + fetches + ' fetches')
`),
      check: r => {
        if (ran(r)) return ran(r);
        const g = probe(r, '[visits, fetches]'), f = r.frames[0];
        if (g.error) return g.error;
        const [visits, fetches] = g.value;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px(f, x, y) !== (x + y) % 16) return `x ${x}, y ${y} was never visited.`;
        if (visits !== W * H) return `Visit each of the 8,192 pixels once; you made ${visits} visits.`;
        return fetches <= 160 ? true : `${fetches} fetches for 8,192 pixels. Whole rows, one after the other, need only 8,192 / 64 = 128.`;
      },
      hints: ['The inner loop runs fastest. Which of <code>x</code> and <code>y</code> steps to the next byte?', 'Swap the two <code>for</code> lines.'],
    },
    {
      frames: 60,
      say: S`<p>On a small device the slow part is often the wire to the display. So don't send what hasn't changed. Remember the <b>dirty rectangle</b>, the area that did change, and send only that.</p>
<p><code>picture</code> is what should be seen. <code>send(x0, y0, x1, y1)</code> puts one rectangle of it on the glass, corners included, and counts the pixels. Now everything is sent in every frame, for a block of 8 by 8.</p>
<p>Think of two places: where the block <i>is</i>, and where it <i>was</i>. Forget the second and it leaves a trail.</p>`,
      task: 'Send everything in frame 0 only. After that, send the block\'s old place and its new one.',
      ...fill(S`
let picture = new Uint8Array(W * H)
let sent = 0

function send(x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      set(x, y, picture[y * W + x])
      sent = sent + 1
    }
  }
}

function left(frame) { return 8 + frame }
function top(frame) {
  return 26 + Math.round(10 * Math.sin(frame / 5))
}

function paint(frame) {        // stars, and the block
  for (let i = 0; i < W * H; i++) {
    picture[i] = hash(i, 4, 0) % 53 === 0 ? 3 : 0
  }
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      picture[(top(frame) + y) * W + left(frame) + x] = 15
    }
  }
}

function sendBlock(frame) {
  let x = left(frame)
  let y = top(frame)
  send(x, y, x + 7, y + 7)
}

function draw(screen, frame) {
  paint(frame)
  ⟪if (frame === 0) {
    send(0, 0, W - 1, H - 1)
  } else {
    sendBlock(frame - 1)
    sendBlock(frame)
  }¦send(0, 0, W - 1, H - 1)⟫
  if (frame === 59) print('sent ' + sent)
}
`),
      check: r => checkDirty(r, 17000),
      hints: ['<code>sendBlock(frame - 1)</code> sends the old place, with the stars that are there now.', 'An <code>if (frame === 0) { … } else { … }</code>.'],
    },
    {
      bench: 'oledc', lang: 'c',
      say: S`<p>Many small processors have no hardware for fractions, and each sum with them takes long. So use whole numbers in a smaller unit, the way prices are kept in cents. In <b>16.16 fixed point</b> the unit is 1/65536: 1.0 is written as 65536, and 0.5 as 32768.</p>
<p>Adding just works. After multiplying, the unit counts twice, so divide by 65536 once, which is a shift: <code>&gt;&gt; 16</code>.</p>
<p>The ball should go round in 20 frames, turned a little further by a cosine and a sine each time. It doesn't, because 24.0 is 1,572,864 here, and times 62,328 that is far too large for 32 bits. The top is lost before the shift.</p>`,
      task: 'Repair <code>mul</code>: make one of the two an <code>int64_t</code> before multiplying, with <code>(int64_t)a * b</code>. Then shift, and return the result as <code>int32_t</code>.',
      ...fill(S`
#include <stdint.h>
#include "oled.h"

typedef int32_t fix;              /* 65536 means 1.0 */
#define ONE 65536

static uint8_t fb[H * W];

static fix mul(fix a, fix b)
{
    return ⟪(fix)(((int64_t)a * b) >> 16)¦(fix)((uint32_t)a * (uint32_t)b) >> 16⟫;
}

int main(void)
{
    fix x = 24 * ONE, y = 0;
    fix c = 62328, s = 20252;   /* cos, sin of 18 degrees */
    for (int f = 0; f < 20; f++) {
        for (int i = 0; i < H * W; i++) fb[i] = 0;
        int px = 64 + ((x + ONE / 2) >> 16);
        int py = 32 + ((y + ONE / 2) >> 16);
        for (int j = -2; j <= 2; j++)
            for (int i = -2; i <= 2; i++) {
                int u = px + i, v = py + j;
                if (u >= 0 && u < W && v >= 0 && v < H)
                    fb[v * W + u] = 15;
            }
        show(fb);
        fix nx = mul(x, c) - mul(y, s);
        y = mul(x, s) + mul(y, c);
        x = nx;
    }
    return 0;
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        if ((r.frames || []).length < 20) return r.error || `I got ${(r.frames || []).length} frames of the 20.`;
        for (let f = 0; f < 20; f++) {
          const c = centroid(r.frames[f]), x = 64 + 24 * Math.cos(f * Math.PI / 10), y = 32 + 24 * Math.sin(f * Math.PI / 10);
          if (!c.n || Math.hypot(c.x - x, c.y - y) > 1.6) return `In frame ${f} the ball should be near x ${Math.round(x)}, y ${Math.round(y)}` + (c.n ? `; it is at x ${Math.round(c.x)}, y ${Math.round(c.y)}.` : ', and it is off the screen.') + ' Is the product still 32 bits wide before the shift?';
        }
        return true;
      },
      hints: ['The cast has to come before the multiplication: <code>(int64_t)(a * b)</code> widens what is already lost.', '<code>return (fix)(((int64_t)a * b) &gt;&gt; 16);</code>'],
    },
    {
      say: S`<p>A measured case. A sixteen-grey display hangs on a two-wire bus (I²C) at 400,000 bits a second. One picture is 4,096 bytes, and each byte takes 9 bits on that bus. So: 4,096 × 9 / 400,000 is about 92 ms.</p>
<p>Per frame you measure 6 ms of drawing and 92 ms of sending.</p>`,
      quiz: {
        q: 'You want it smoother. What do you do first?',
        options: ['rewrite the drawing in fixed point', 'send only what changed, and look at a faster bus', 'buy a processor that is twice as fast'],
        answer: 1,
        why: 'Drawing is 6 of the 98 ms. Even if it took no time at all you would go from about 10 to 11 pictures a second. Sending a quarter of the screen takes 23 ms instead of 92, so that gives about 34. After that, measure again: something else may be the slow part.',
        wrong: { 0: 'At most you win 6 of the 98 ms.', 2: 'The bus runs at the same speed whatever the processor does, and drawing is only 6 ms.' },
      },
    },
  ],
  outro: 'The order to keep: measure, change the slowest thing, measure again. The small print: a Cortex-M4 microcontroller usually has no data cache, so loop order matters less there, and some have a unit for fractions, which makes fixed point unnecessary. The data sheet says which you have.',
};
