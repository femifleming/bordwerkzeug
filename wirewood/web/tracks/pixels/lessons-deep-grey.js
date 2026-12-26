// pixels, going deep: dithering, two ways
import { px, count } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, n2, checkDiffusion, checkGamma, checkStill, worstBlock, picture } from './deep.js';

const S = String.raw;
const F = (r, i) => (r.frames || [])[i];

const PICTURE_JS = S`function picture(x, y) {          // light, from 0 to 1
  let v = x / 127 * 0.8 + 0.1
  let dx = x - 88
  let dy = y - 30
  if (dx * dx + dy * dy < 400) v = 1 - v
  return v
}
`;
const MOON_JS = S`function picture(x, y, frame) {
  let v = 0.15 + y / 63 * 0.5
  let dx = x - (20 + frame * 2)
  let dy = y - 24
  if (dx * dx + dy * dy < 100) v = 0.9
  return v
}
`;

export default {
  id: 'dither', title: 'dithering, two ways', minutes: 26, bench: 'oled',
  blurb: 'Pass the error on, or ask a pattern. And how to see which one is wrong for the job.',
  steps: [
    {
      frames: 1, screen: 'oct',
      say: S`<p>You know one dither: compare each pixel with a Bayer pattern. Here is the other family.</p>
<p>Say a pixel wants 0.4 of full light, and the screen can only do 0 or 1. You draw 0, and you still <b>owe</b> 0.4. Give that debt to the next pixel. It wants 0.4 too, plus 0.4 owed, makes 0.8: draw 1. Now you have overpaid by 0.2, so the next one gets 0.2 less.</p>
<p>This is <b>error diffusion</b>. Nothing is lost, only moved along.</p>`,
      task: 'Along each row, carry the error: decide with <code>picture(x, y) + err</code>, then set <code>err</code> to what was wanted minus what was drawn (0 or 1).',
      ...fill(PICTURE_JS + S`
function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    let err = 0
    for (let x = 0; x < W; x++) {
      let want = picture(x, y)⟪ + err¦⟫
      let on = want >= 0.5 ? 1 : 0
⟪      err = want - on
¦⟫      set(x, y, on * 15)
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const f = F(r, 0);
        if (count(f, v => v !== 0 && v !== 15)) return 'Only 0 and 15 on this screen.';
        const w = worstBlock(f, picture);
        return w.err <= 0.06 ? true : `The square at x ${w.bx}, y ${w.by} should be ${Math.round(w.want * 100)}% lit, and ${Math.round(w.lit * 100)}% is.`;
      },
      hints: ['Two changes: <code>+ err</code> at the end of the <code>want</code> line, and a new line after <code>on</code>.', '<code>err = want - on</code>. It can be negative, and that is right.'],
    },
    {
      frames: 1, screen: 'oct',
      say: S`<p>The amounts are right, but you saw streaks: every row does nearly the same as the one above. So share the debt with the row below too. The best known recipe is from Robert Floyd and Louis Steinberg, 1976, in sixteenths:</p>
<pre>          here    7
    3      5      1</pre>
<p>7 to the right, then 3, 5 and 1 to the row below. Together 16, so still nothing is lost.</p>
<p>The picture is first copied into <code>light</code>, one number a pixel, and the debts are added there. <code>new Float64Array(n)</code> is a list of <code>n</code> numbers that may have fractions, all 0 to begin with.</p>`,
      task: 'Only the 7 is passed on. <code>give(x, y, amount)</code> adds to a pixel, if it is on the screen. Give the other three their share.',
      ...fill(PICTURE_JS + S`
let light = new Float64Array(W * H)

function give(x, y, amount) {
  if (x >= 0 && x < W && y < H) {
    light[y * W + x] = light[y * W + x] + amount
  }
}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      light[y * W + x] = picture(x, y)
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let on = light[y * W + x] >= 0.5 ? 1 : 0
      let err = light[y * W + x] - on
      set(x, y, on * 15)
      give(x + 1, y, err * 7 / 16)
⟪      give(x - 1, y + 1, err * 3 / 16)
      give(x, y + 1, err * 5 / 16)
      give(x + 1, y + 1, err * 1 / 16)
¦⟫    }
  }
}
`),
      check: checkDiffusion,
      hints: ['The row below is <code>y + 1</code>: left of you, under you, right of you.', '<code>give(x - 1, y + 1, err * 3 / 16)</code> is the first of the three.'],
    },
    {
      frames: 1, screen: 'oct',
      say: S`<p>One thing is still off: dithered photos look washed out. The numbers in a picture are not amounts of light. They are spaced for the eye, which is better at telling dark tones apart. Light is roughly the number (from 0 to 1) to the power 2.2, the <b>gamma</b>.</p>
<p>Half the pixels lit really is half the light. A middle grey of 0.5 only wants about a fifth, because 0.5 to the power 2.2 is 0.22. So turn the numbers into light first, and dither after that.</p>
<p>Here are 16 strips, grey 0 to 15.</p>`,
      task: 'Make <code>light</code> the real light of grey <code>v</code> (0 to 15), with <code>Math.pow</code>.',
      ...fill(S`
function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    let err = 0
    for (let x = 0; x < W; x++) {
      if (x % 8 === 0) {
        err = rand(y * 16 + x / 8) - 0.5   // rows differ
      }
      let v = Math.floor(x / 8)
      let light = ⟪Math.pow(v / 15, 2.2)¦v / 15⟫
      let want = light + err
      let on = want >= 0.5 ? 1 : 0
      err = want - on
      set(x, y, on * 15)
    }
  }
}
`),
      check: checkGamma,
      hints: ['First bring <code>v</code> to 0..1: <code>v / 15</code>.', '<code>Math.pow(base, power)</code>, and the power is 2.2.'],
    },
    {
      frames: 1,
      say: S`<p>A screen with sixteen greys needs dithering as well. A dark sky from 0 to 3 has only four greys to spend, and you see <b>bands</b> with hard edges between them.</p>
<p>The trick is the same with smaller steps. <code>want</code> is a level with a fraction, say 1.3. Draw 1 on most pixels and 2 on three in ten. The Bayer pattern decides which: turned into a number between 0 and 1, it is added before the fraction is dropped.</p>`,
      task: 'Replace the rounding with <code>Math.floor(want + (b + 0.5) / 16)</code>, where <code>b</code> is the Bayer number at <code>(y % 4) * 4 + (x % 4)</code>.',
      ...fill(S`
function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let want = x / 127 * 3
⟪      let b = BAYER[(y % 4) * 4 + (x % 4)]
      set(x, y, Math.floor(want + (b + 0.5) / 16))
¦      set(x, y, Math.round(want))
⟫    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const f = F(r, 0);
        for (let b = 0; b < 16; b++) {
          let s = 0, w = 0;
          for (let y = 0; y < 64; y++) for (let x = b * 8; x < b * 8 + 8; x++) { s += px(f, x, y); w += x / 127 * 3; }
          if (Math.abs(s - w) / 512 > 0.08) return `Columns ${b * 8} to ${b * 8 + 7} want a level of ${n2(w / 512)} on average and get ${n2(s / 512)}.`;
        }
        const far = count(f, (v, x) => Math.abs(v - x / 127 * 3) > 1.01);
        return far ? `${far} pixels are more than one level from what they want: only the two nearest greys should be mixed.` : true;
      },
      hints: ['<code>let b = BAYER[(y % 4) * 4 + (x % 4)]</code> is a number from 0 to 15.', '<code>(b + 0.5) / 16</code> lies between 0 and 1. Add it to <code>want</code>, then <code>Math.floor</code>.'],
    },
    {
      frames: 40, screen: 'oct',
      say: S`<p>Play this one: a moon crosses a still sky, drawn with Floyd-Steinberg. Look at the sky beside the moon and below it. It crawls.</p>
<p>Every pixel there depends on all the debts before it. When the moon moves two pixels, the debts arrive differently, and the pattern reshuffles. On a still picture you'd never know.</p>`,
      task: 'Rewrite <code>draw</code> so a pixel depends only on its own place and its own light: lit where the Bayer number is less than <code>picture(x, y, frame) * 16</code>.',
      ...fill(MOON_JS + S`
function draw(screen, frame) {
⟪  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let b = BAYER[(y % 4) * 4 + (x % 4)]
      set(x, y, b < picture(x, y, frame) * 16 ? 15 : 0)
    }
  }
¦  let below = new Float64Array(W + 2)
  for (let y = 0; y < H; y++) {
    let row = below              // debts for this row
    below = new Float64Array(W + 2)
    for (let x = 0; x < W; x++) {
      let want = picture(x, y, frame) + row[x + 1]
      let on = want >= 0.5 ? 1 : 0
      let err = want - on
      set(x, y, on * 15)
      row[x + 2] = row[x + 2] + err * 7 / 16
      below[x] = below[x] + err * 3 / 16
      below[x + 1] = below[x + 1] + err * 5 / 16
      below[x + 2] = below[x + 2] + err * 1 / 16
    }
  }
⟫}
`),
      check: checkStill,
      hints: ['No <code>err</code>, no <code>row</code>, no <code>below</code>: two loops and one comparison.', '<code>set(x, y, b &lt; picture(x, y, frame) * 16 ? 15 : 0)</code>'],
    },
    {
      say: S`<p>Two families, two kinds of ugliness. Diffusion makes wormy, wandering dots, and crawls when anything moves. Ordered dithering shows its little grid, and fine detail can clash with that grid.</p>`,
      quiz: {
        q: 'An exhibition label: an e-ink screen, black and white only, showing one photograph a day. The controller has time to spare. Which dither?',
        options: ['ordered (Bayer): it is steady', 'error diffusion, on light values', 'none: e-ink is sharp enough to do without'],
        answer: 1,
        why: 'One still picture: nothing can crawl, there is time, and diffusion keeps fine detail and shows no grid. For a level meter or a slow fade on the same panel you would choose ordered: there steadiness counts, and only the changed part has to be sent.',
        wrong: { 0: 'Steadiness pays off when the picture moves. A photograph in Bayer shows a weave over every face.', 2: 'Without a dither every grey turns black or white: a silhouette.' },
      },
    },
  ],
  outro: 'Audio people know this trick: when a recording goes from 24 bits to 16, a little noise is added first, so quiet tails fade out instead of turning into steps. Same word, dither, and the same reason.',
};
