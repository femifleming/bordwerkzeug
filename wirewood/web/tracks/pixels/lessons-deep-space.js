// pixels, going deep: wireframes
import { px, count, diff } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, need, near, n2, probe, turnY, project, CUBE, wireShare } from './deep.js';

const S = String.raw;
const F = (r, i) => (r.frames || [])[i];

const CUBE_JS = S`let corners = [
  [-12, -12, -12], [12, -12, -12],
  [12, 12, -12], [-12, 12, -12],
  [-12, -12, 12], [12, -12, 12],
  [12, 12, 12], [-12, 12, 12]]
let edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6],
  [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]
`;
const PROJECT_JS = S`
function project(p) {
  let z = p[2] + 48
  return [64 + p[0] * 64 / z, 32 - p[1] * 64 / z]
}
`;
const WIRE_JS = S`
function wire(points) {
  for (let e of edges) {
    let a = project(points[e[0]])
    let b = project(points[e[1]])
    line(a[0], a[1], b[0], b[1])
  }
}
`;

export default {
  id: 'wire', title: 'wireframes', minutes: 26, bench: 'oled',
  blurb: 'Points in space, turned with a sine and a cosine, and drawn as lines on flat glass.',
  steps: [
    {
      frames: 1,
      say: S`<p>A point in space has three numbers: <code>x</code> to the right, <code>y</code> up, <code>z</code> away from you. A cube is eight of them, plus a list of which corners are joined.</p>
<p>The glass has only two directions. Far things look smaller, and the rule behind that is a division: <b>perspective</b> is <code>x / z</code> and <code>y / z</code>. Twice as far is half the size.</p>
<p>Two numbers set the camera. The cube sits 48 in front of your eye, so <code>z = p[2] + 48</code>. The 64 is the <b>focal length</b>, the zoom. Screen rows count down while <code>y</code> counts up, hence the minus.</p>`,
      task: 'Make <code>project</code> divide: <code>64 + x * 64 / z</code> across and <code>32 - y * 64 / z</code> down. You should see a small square inside a larger one.',
      ...fill(CUBE_JS + S`
function project(p) {          // p is [x, y, z]
  let z = p[2] + 48
  return [⟪64 + p[0] * 64 / z, 32 - p[1] * 64 / z¦64 + p[0], 32 - p[1]⟫]
}
` + WIRE_JS + S`
function draw(screen, frame) {
  clear()
  wire(corners)
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        for (const p of [[12, 12, -12], [12, 12, 12], [-5, 8, 30]]) {
          const g = probe(r, `project(${JSON.stringify(p)})`), w = project(p);
          if (g.error) return g.error;
          if (!g.value || !near(g.value[0], w[0], 0.6) || !near(g.value[1], w[1], 0.6)) return `project([${p}]) gave ${JSON.stringify(g.value)}; I expected about [${w.map(n2)}]. z is ${p[2]} + 48 there.`;
        }
        return wireShare(F(r, 0), CUBE) > 0.95 ? true : 'project is right; keep drawing all twelve edges.';
      },
      hints: ['Multiply by 64 first, then divide by <code>z</code>, then add to or subtract from the middle of the screen.'],
    },
    {
      frames: 65,
      say: S`<p>Turning about the upright axis leaves <code>y</code> alone and mixes <code>x</code> with <code>z</code>. A cosine says how much of the old direction is left, a sine how much of the other comes in:</p>
<pre>new x = x * cos - z * sin
new z = x * sin + z * cos</pre>
<p><code>Math.sin</code> and <code>Math.cos</code> want the angle in <b>radians</b>, where a whole turn is 2 × π, about 6.28.</p>
<p>The classic slip is to write the new <code>x</code> into the point and then use it for <code>z</code>. Keep the old values until both are done.</p>`,
      task: 'Write <code>turn(p, a)</code>, which returns a new point <code>[x, y, z]</code>. One turn takes 64 frames.',
      ...fill(CUBE_JS + PROJECT_JS + WIRE_JS + S`
function turn(p, a) {
  let c = Math.cos(a)
  let s = Math.sin(a)
  return ⟪[p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c]¦p⟫
}

function draw(screen, frame) {
  clear()
  let points = []
  for (let p of corners) {
    points.push(turn(p, frame * 2 * Math.PI / 64))
  }
  wire(points)
}
`),
      check: r => {
        if (need(r, 65)) return need(r, 65);
        for (const a of [0.5, Math.PI / 2, 2]) {
          const g = probe(r, `turn([10, 7, 3], ${a})`);
          if (g.error) return g.error;
          const v = g.value || [], ok = [a, -a].some(k => turnY([10, 7, 3], k).every((w, i) => near(v[i], w, 0.01)));
          if (!ok) return `turn([10, 7, 3], ${n2(a)}) gave ${JSON.stringify(g.value)}; I expected [${turnY([10, 7, 3], a).map(n2)}].`;
        }
        return wireShare(F(r, 8), CUBE.map(p => turnY(p, Math.PI / 4))) > 0.95 ? true : 'turn is right, but the cube isn\'t turning in the picture.';
      },
      hints: ['Everything on the right uses the old <code>p</code>, so it is safe to build the list in one line.', 'The middle number is just <code>p[1]</code>.'],
    },
    {
      frames: 385,
      say: S`<p>Small devices work in whole numbers, so this cube rounds its corners. It also saves work by turning the corners a bit further each frame, from where they were. Let it run at 60 fps and watch the shape go wrong.</p>
<p>Every frame adds a rounding error to the corners themselves, and the next frame starts from that. The habit that prevents it: <b>keep the model, turn a copy</b>. The angle grows. The corners never change.</p>`,
      task: 'Repair <code>draw</code>: each frame, turn the original corners by the whole angle, <code>frame * STEP</code>. Rounding may stay.',
      ...fill(CUBE_JS + PROJECT_JS + WIRE_JS + S`
const STEP = 2 * Math.PI / 64

function turn(p, a) {
  let c = Math.cos(a)
  let s = Math.sin(a)
  return [Math.round(p[0] * c - p[2] * s), p[1],
    Math.round(p[0] * s + p[2] * c)]
}

function draw(screen, frame) {
  clear()
  ⟪let points = []
  for (let p of corners) {
    points.push(turn(p, frame * STEP))
  }
  wire(points)¦for (let i = 0; i < 8; i++) {
    corners[i] = turn(corners[i], STEP)
  }
  wire(corners)⟫
}
`),
      check: r => {
        if (need(r, 385)) return need(r, 385);
        const best = (pts, ...fr) => Math.max(...fr.map(i => wireShare(F(r, i), pts)));
        const a = best(CUBE, 383, 384), b = best(CUBE.map(p => turnY(p, Math.PI / 4)), 327, 328);
        if (a < 0.95) return `After six whole turns only ${Math.round(a * 100)}% of the cube is where it began. The errors still pile up in corners.`;
        return b > 0.9 && diff(F(r, 0), F(r, 8)) > 50 ? true : 'It no longer goes wrong, but it should keep turning: one STEP more each frame.';
      },
      hints: ['Make a new list <code>points</code> in every frame, as in the step before.', '<code>points.push(turn(p, frame * STEP))</code>, then <code>wire(points)</code>.'],
    },
    {
      frames: 1,
      say: S`<p>So far <code>line</code> has been a gift. Here is what is inside: <b>Bresenham's algorithm</b>, from the 1960s, made for a pen plotter. It uses only whole numbers, and no division.</p>
<p>It keeps one number, <code>err</code>: how far the pixels have strayed from the true line. <code>dx</code> is the distance across, <code>dy</code> the distance down made negative. Each step across adds <code>dy</code> to <code>err</code>, each step down adds <code>dx</code>. Comparing twice the error with both says whether to go across, down, or both.</p>
<p><code>sx</code> and <code>sy</code> are 1 or -1, the direction of travel. That is how one loop serves every slope.</p>`,
      task: 'The across half is there, so no ray can climb or fall. Add the other half: when <code>e2 &lt;= dx</code>, add <code>dx</code> to <code>err</code> and step <code>y0</code> by <code>sy</code>.',
      ...fill(S`
function ray(x0, y0, x1, y1, v) {
  let dx = Math.abs(x1 - x0)
  let dy = -Math.abs(y1 - y0)
  let sx = x0 < x1 ? 1 : -1
  let sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (let k = 0; k < 200; k++) {
    set(x0, y0, v)
    if (x0 === x1 && y0 === y1) return
    let e2 = 2 * err
    if (e2 >= dy) {
      err = err + dy
      x0 = x0 + sx
    }
⟪    if (e2 <= dx) {
      err = err + dx
      y0 = y0 + sy
    }
¦⟫  }
}

function draw(screen, frame) {
  clear()
  for (let x = 4; x < 128; x += 20) {
    ray(64, 32, x, 2, 15)
    ray(64, 32, x, 61, 7)
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        for (const [a, b, c, d] of [[10, 10, 50, 10], [10, 10, 40, 22], [40, 50, 10, 38], [60, 5, 52, 60], [20, 60, 33, 9], [9, 9, 30, 30], [90, 40, 90, 12]]) {
          const g = probe(r, `(() => { clear(); ray(${a}, ${b}, ${c}, ${d}, 15); return Array.from(screen.px) })()`);
          if (g.error) return g.error;
          const f = g.value, n = Math.max(Math.abs(c - a), Math.abs(d - b)), name = `ray(${a}, ${b}, ${c}, ${d})`;
          if (!px(f, c, d) || !px(f, a, b)) return `${name} doesn't reach both of its ends.`;
          if (count(f) !== n + 1) return `${name} should light ${n + 1} pixels, and it lit ${count(f)}.`;
          const wide = Math.abs(c - a) >= Math.abs(d - b);
          const off = count(f, (v, x, y) => v > 0 && Math.abs(wide ? y - (b + (x - a) * (d - b) / (c - a)) : x - (a + (y - b) * (c - a) / (d - b))) > 0.51);
          if (off) return `${name}: ${off} pixels lie more than half a pixel from the true line. Compare with e2, the error from before this step.`;
        }
        return true;
      },
      hints: ['It is the mirror of the <code>if</code> above it.', 'Two separate ifs, no <code>else</code>: a diagonal step does both.'],
    },
    {
      frames: 90,
      say: S`<p>Dividing by <code>z</code> has a dark side. A point <i>behind</i> your eye has a negative <code>z</code>, so it lands on the glass anyway, upside down and mirrored. At <code>z = 0</code> you divide by nothing. Run the code and watch the posts and rails of the fence as you pass them.</p>
<p>The cure is to <b>clip</b> each line at a plane just in front of the eye, here <code>NEAR = 1</code>, before dividing. The share of the way from <code>a</code> to <code>b</code> where the line meets the plane is <code>(NEAR - a.z) / (b.z - a.z)</code>, and <code>meet</code> works out the point there.</p>`,
      task: 'Finish <code>clip(a, b)</code>. Both ends nearer than <code>NEAR</code>: return <code>null</code>, "nothing". One end nearer: replace that end with <code>meet(a, b)</code>. Otherwise return both as they are.',
      ...fill(S`
const NEAR = 1

function meet(a, b) {          // where a to b crosses the plane
  let t = (NEAR - a[2]) / (b[2] - a[2])
  return [a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t, NEAR]
}

function clip(a, b) {
⟪  if (a[2] < NEAR && b[2] < NEAR) return null
  if (a[2] < NEAR) return [meet(a, b), b]
  if (b[2] < NEAR) return [a, meet(a, b)]
¦⟫  return [a, b]
}

function edge(a, b, v) {
  let ends = clip(a, b)
  if (ends === null) return
  let p = ends[0]
  let q = ends[1]
  line(64 + p[0] * 64 / p[2], 32 - p[1] * 64 / p[2],
    64 + q[0] * 64 / q[2], 32 - q[1] * 64 / q[2], v)
}

function draw(screen, frame) {
  clear()
  for (let i = 0; i < 8; i++) {
    let z = i * 12 - (frame % 30) * 0.4 - 6
    for (let x of [-14, 14]) {
      edge([x, -10, z], [x, 6, z], 15)         // a post
      edge([x, 0, z], [x, 0, z + 12], 7)       // a rail
    }
  }
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const same = (v, w) => Array.isArray(v) && v.length === 2 && v.flat().length === 6 && v.flat().every((n, i) => near(n, w.flat()[i], 1e-6));
        for (const [a, b, w, name] of [
          [[1, 2, 5], [3, 4, 9], [[1, 2, 5], [3, 4, 9]], 'both ends in front'],
          [[0, 0, -3], [8, 4, 5], [[4, 2, 1], [8, 4, 5]], 'the first end behind'],
          [[8, 4, 5], [0, 0, -3], [[8, 4, 5], [4, 2, 1]], 'the second end behind'],
          [[8, 4, 5], [0, 0, 0.5], [[8, 4, 5], [8 / 9, 4 / 9, 1]], 'an end between the eye and the plane'],
        ]) {
          const g = probe(r, `clip(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
          if (g.error) return g.error;
          if (!same(g.value, w)) return `With ${name}, clip([${a}], [${b}]) gave ${JSON.stringify(g.value)}. I expected ${JSON.stringify(w.map(p => p.map(n => +n.toFixed(2))))}.`;
        }
        const g = probe(r, 'clip([1, 1, -4], [2, 2, 0])');
        return g.error || (g.value === null ? true : 'With both ends behind the plane there is nothing to draw: return null.');
      },
      hints: ['Ask about both ends first, then about each one.', '<code>if (a[2] &lt; NEAR) return [meet(a, b), b]</code>, and the same for the other end.'],
    },
    {
      say: S`<p>Your fence is clipped in space, before the division. The built-in <code>set</code> also ignores pixels outside the glass. So there are two kinds of clipping.</p>`,
      quiz: {
        q: 'A friend drops the near plane: "I divide first, then only draw the part of each line that is on the screen. It is the same thing." When does it go wrong?',
        options: ['never, it is only slower', 'when a line has one end in front of the eye and one behind', 'when both ends are in front but far to the side'],
        answer: 1,
        why: 'The end behind the eye lands on the wrong side of the glass, mirrored. The line between the two landing points is then a wrong line, and trimming it to the screen leaves a neatly trimmed wrong line. Once you have divided, the picture no longer knows which points were behind you.',
        wrong: { 0: 'Slower would be forgivable. Think of where a point with z = -2 lands.', 2: 'That case is fine: both points land in the right place, off the glass, and trimming to the screen does its job. For very long lines you do want it, or the loop walks thousands of pixels nobody sees.' },
      },
    },
  ],
  outro: 'Points, a turn, a division, lines: early flight simulators and vector arcade games were built from this. Your cube still shows its back edges. Hiding them is the next problem, and the reason 3-D hardware keeps a depth for every pixel.',
};
