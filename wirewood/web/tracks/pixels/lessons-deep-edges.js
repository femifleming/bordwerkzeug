// pixels, going deep: smooth edges from distances
import { W, H, px } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, near, n2, probe, sdCircle, sdBox, checkAA, checkRings } from './deep.js';

const S = String.raw;

const CIRCLE_JS = S`function circleAt(x, y, cx, cy, radius) {
  return Math.hypot(x - cx, y - cy) - radius
}
`;
const COVER_JS = S`
function cover(d) {              // 1 inside, 0 outside
  return clamp(0.5 - d, 0, 1)
}
`;

export default {
  id: 'edges', title: 'smooth edges', minutes: 27, bench: 'oled',
  blurb: 'Ask every pixel how far it is from the shape. Smooth edges, cut-outs and melting follow from the answer.',
  steps: [
    {
      frames: 1,
      say: S`<p>Until now you drew a shape by visiting its pixels. Turn it round: visit every pixel and ask <b>how far am I from the edge?</b> Inside, the answer is negative. On the edge it is 0. Outside it grows.</p>
<p>A function that answers this is a <b>signed distance field</b>, often written SDF. For a circle, take the distance to its middle and subtract the radius. <code>Math.hypot(a, b)</code> gives the distance for a step of <code>a</code> across and <code>b</code> down.</p>`,
      task: 'Write <code>circleAt</code>. The rings show your field: a change of grey every 4 pixels.',
      ...fill(S`
function circleAt(x, y, cx, cy, radius) {
  return ⟪Math.hypot(x - cx, y - cy) - radius¦0⟫
}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let d = circleAt(x, y, 50, 32, 12)
      let v = Math.floor(d / 4) % 2 === 0 ? 5 : 1
      set(x, y, d < 0 ? 15 : v)
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        for (const a of [[50, 32, 50, 32, 12], [62, 32, 50, 32, 12], [53, 36, 50, 32, 2], [10, 5, 30, 20, 7]]) {
          const g = probe(r, `circleAt(${a})`), w = sdCircle(...a);
          if (g.error) return g.error;
          if (!near(g.value, w, 0.01)) return `circleAt(${a.join(', ')}) gave ${n2(g.value)}; I expected ${n2(w)}. ${w < 0 ? 'Inside it is negative.' : w === 0 ? 'That point is right on the edge.' : ''}`;
        }
        return true;
      },
      hints: ['<code>Math.hypot(x - cx, y - cy)</code> is the distance to the middle.', 'Minus the radius, and the middle itself gives <code>-radius</code>.'],
    },
    {
      frames: 41,
      say: S`<p>This moon creeps a tenth of a pixel each frame. You see it stand still, then jerk, with a jagged edge. A pixel is a little square, and the moon's edge runs through some of them. Those should be partly lit.</p>
<p>The share of the square that the shape covers is its <b>coverage</b>, and drawing that share is <b>antialiasing</b>. The distance gives a good estimate. Edge through the pixel's middle (<code>d = 0</code>): half covered. Half a pixel further in: all of it. Half a pixel out: none. So <code>0.5 - d</code>, held between 0 and 1.</p>`,
      task: 'Write <code>cover(d)</code>. <code>clamp(value, low, high)</code> does the holding.',
      ...fill(CIRCLE_JS + S`
function cover(d) {
  return ⟪clamp(0.5 - d, 0, 1)¦d < 0 ? 1 : 0⟫
}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let d = circleAt(x, y, 40 + frame * 0.1, 32, 12)
      set(x, y, 15 * cover(d))
    }
  }
}
`),
      check: checkAA,
      hints: ['At <code>d = 0</code> the answer is 0.5, at <code>-0.5</code> it is 1, at <code>0.5</code> it is 0.', '<code>clamp(0.5 - d, 0, 1)</code>'],
    },
    {
      frames: 1,
      say: S`<p>A box. By symmetry one corner is enough: <code>Math.abs</code> folds the other three onto it. Then <code>dx</code> says how far you are beyond the box's side, and <code>dy</code> how far beyond its top or bottom.</p>
<p>Inside, both are negative, and the nearest side is the larger of the two. Outside there are three cases. Beside the box only <code>dx</code> counts, above it only <code>dy</code>, and off the corner it is the slanted distance to the corner. Hold both at 0 or more, and one line covers them all: <code>Math.hypot(Math.max(dx, 0), Math.max(dy, 0))</code>.</p>`,
      task: 'This box answers <code>Math.max(dx, dy)</code> everywhere. That is right inside and wrong off the corners, where the rings stay square. Give the outside its own answer.',
      ...fill(S`
function boxAt(x, y, cx, cy, halfW, halfH) {
  let dx = Math.abs(x - cx) - halfW
  let dy = Math.abs(y - cy) - halfH
⟪  if (dx > 0 || dy > 0) {
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
  }
¦⟫  return Math.max(dx, dy)
}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let d = boxAt(x, y, 64, 32, 20, 8)
      let v = Math.floor(d / 4) % 2 === 0 ? 5 : 1
      set(x, y, d < 0 ? 15 : v)
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        for (const [x, y, where] of [[64, 32, 'in the middle'], [80, 32, 'inside, near the side'], [90, 32, 'beside it'], [60, 10, 'above it'], [88, 43, 'off a corner'], [38, 12, 'off another corner']]) {
          const g = probe(r, `boxAt(${x}, ${y}, 64, 32, 20, 8)`), w = sdBox(x, y, 64, 32, 20, 8);
          if (g.error) return g.error;
          if (!near(g.value, w, 0.01)) return `At x ${x}, y ${y}, ${where}, the distance is ${n2(w)} and yours says ${n2(g.value)}.`;
        }
        return true;
      },
      hints: ['You are outside when <code>dx &gt; 0</code> or <code>dy &gt; 0</code>. "Or" is written <code>||</code>.', 'Return the <code>Math.hypot(…)</code> line from the text in that case.'],
    },
    {
      frames: 1,
      say: S`<p>Now shapes combine with the smallest tools there are. Say <code>a</code> and <code>b</code> are two distances at this pixel. <code>Math.min(a, b)</code> is negative where <i>either</i> shape is. <code>Math.max(a, b)</code> is negative only where <i>both</i> are. And <code>-b</code> swaps inside and outside: everything except <code>b</code>.</p>
<p>A lamp is a circle with a box under it. A crescent moon is a circle, and <i>not</i> a second circle.</p>`,
      task: 'Write <code>crescent(x, y)</code>: circle <code>a</code> without circle <code>b</code>.',
      ...fill(CIRCLE_JS + COVER_JS + S`
function crescent(x, y) {
  let a = circleAt(x, y, 64, 32, 20)
  let b = circleAt(x, y, 73, 27, 17)
  return ⟪Math.max(a, -b)¦Math.min(a, b)⟫
}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      set(x, y, 15 * cover(crescent(x, y)))
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const f = r.frames[0];
        let wrong = 0, bite = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const b = sdCircle(x, y, 73, 27, 17), d = Math.max(sdCircle(x, y, 64, 32, 20), -b);
          if (Math.abs(d) < 0.6) continue;
          if ((px(f, x, y) > 7) !== (d < 0)) { wrong++; if (b < 0) bite++; }
        }
        if (!wrong) return true;
        return bite ? `The bite should be dark, and ${bite} pixels of circle b are lit. "Not b" is -b.` : `${wrong} pixels are wrong: lit where a is, except where b is.`;
      },
      hints: ['"a and not b": which of <code>min</code> and <code>max</code> means "both"?', '<code>Math.max(a, -b)</code>'],
    },
    {
      frames: 50,
      say: S`<p>Two drops of water don't just overlap, they reach for each other. That is a <b>smooth minimum</b>: like <code>Math.min</code>, but a little lower where the two distances are nearly equal. Lower means nearer, so a neck grows there.</p>
<p><code>k</code> is how far the drops feel each other, in pixels. First <code>h</code>, a number that is 1 when <code>a</code> and <code>b</code> are equal and 0 once they are <code>k</code> apart. Then dip by <code>h * h * k / 4</code>.</p>`,
      task: 'Write <code>melt(a, b, k)</code>: <code>h</code> is <code>Math.max(k - Math.abs(a - b), 0) / k</code>, and the answer is the ordinary minimum minus the dip.',
      ...fill(CIRCLE_JS + COVER_JS + S`
function melt(a, b, k) {
⟪  let h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k / 4
¦  return Math.min(a, b)
⟫}

function draw(screen, frame) {
  let gap = 20 + 10 * Math.sin(frame / 8)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let a = circleAt(x, y, 64 - gap, 32, 13)
      let b = circleAt(x, y, 64 + gap, 32, 13)
      set(x, y, 15 * cover(melt(a, b, 12)))
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const g = probe(r, '[melt(2, 2, 8), melt(1, 20, 8), melt(20, 1, 8), melt(3, 5, 8), melt(5, 3, 8), melt(-3, -3, 4)]');
        if (g.error) return g.error;
        const [eq, far, raf, a, b, neg] = g.value;
        if (!near(far, 1, 0.01) || !near(raf, 1, 0.01)) return `melt(1, 20, 8) should be plain 1, as the two are more than 8 apart. Yours is ${n2(far)}.`;
        if (!near(eq, 0, 0.7)) return `melt(2, 2, 8) should dip to about 0 (that is 2 - 8 / 4). Yours is ${n2(eq)}.`;
        if (!near(a, b, 0.01)) return `melt(3, 5, 8) and melt(5, 3, 8) should be the same; I got ${n2(a)} and ${n2(b)}.`;
        if (!(a < 2.7 && a > 1)) return `melt(3, 5, 8) should be a little under 3, about 1.9. Yours is ${n2(a)}.`;
        return near(neg, -4, 0.4) ? true : `Inside both shapes it should dip as well: melt(-3, -3, 4) is about -4, yours is ${n2(neg)}.`;
      },
      hints: ['Two lines: <code>let h = …</code> and <code>return Math.min(a, b) - …</code>'],
    },
    {
      frames: 1,
      say: S`<p>Any distance becomes an outline: <code>Math.abs(d) - 1.5</code> is negative within 1.5 pixels of the edge, on both sides. So both rings here ought to be 3 pixels wide.</p>
<p>They aren't. Somebody saved a square root in <code>circleAt</code>. The edge is still in the right place, because the answer is 0 there and has the right sign. But it is no longer a <i>distance</i>. Outlines, coverage and melting all count on pixels.</p>`,
      task: 'Find the slip in <code>circleAt</code> and repair it, so both rings are equally thick.',
      ...fill(S`
function circleAt(x, y, cx, cy, radius) {
  let dx = x - cx
  let dy = y - cy
⟪  return Math.hypot(dx, dy) - radius
¦  return (dx * dx + dy * dy - radius * radius) / 12
⟫}

function draw(screen, frame) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let small = Math.abs(circleAt(x, y, 24, 32, 6)) - 1.5
      let large = Math.abs(circleAt(x, y, 88, 32, 24)) - 1.5
      set(x, y, Math.min(small, large) < 0 ? 15 : 0)
    }
  }
}
`),
      check: checkRings,
      hints: ['The point (112, 32) is on the edge of the large circle. One pixel further out the answer should be 1. What does this function say?'],
    },
    {
      say: S`<p>One more trade-off. Two shapes share an edge exactly, a wall and a door cut to fit. You draw both white with coverage, one after the other, each mixed over what is there.</p>`,
      quiz: {
        q: 'A faint dark line shows where they meet. Why, and what fixes it?',
        options: ['The distances are inaccurate: use more decimals', 'Two halves drawn one after the other cover three quarters: let the door reach a pixel under the wall', 'Antialiasing cannot do straight edges: switch it off there'],
        answer: 1,
        why: 'On the seam each shape covers half the pixel. The first makes it half white. The second mixes in half of what is left: 0.5 + 0.5 × 0.5 = 0.75. Coverage says how much of a pixel is covered and forgets which part. If the shapes overlap a little, one of them covers each seam pixel fully. Beware of Math.min here: on a shared edge both distances are 0, so the smaller is 0 too, and the seam is only half white. The fault is called conflation, and some PDF viewers show it as hairlines between shapes.',
        wrong: { 0: 'The distances are exact here, and the line would still be there.', 2: 'You would lose the line and get stairs along every slanted edge.' },
      },
    },
  ],
  outro: 'Distance fields also carry the lettering in many games: one small picture of distances stays sharp at many sizes. On a device without a fast square root you would compute them once and keep them in a table.',
};
