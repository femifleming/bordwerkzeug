// pixels, going deep. The checks measure frames, or ask the learner's own functions for values (probe, in deep.js).
import { count } from './pix.js';
import { fill } from '../../core/fill.js';
import { ran, need, near, n2, probe } from './deep.js';
import wireframes from './lessons-deep-space.js';
import dithering from './lessons-deep-grey.js';
import edges from './lessons-deep-edges.js';
import feedback from './lessons-deep-feedback.js';
import fast from './lessons-deep-fast.js';
import scene from './lessons-deep-scene.js';

const S = String.raw;

const particles = {
  id: 'particles', title: 'particles that keep time', minutes: 24, bench: 'oled',
  chapter: 'going deep', chapterNote: 'back to the small screen, with the methods larger graphics use',
  blurb: 'Speed, gravity and drag in seconds, and a pool of sparks that never grows.',
  steps: [
    {
      frames: 60,
      say: S`<p>The rain you made earlier fell a fixed number of pixels each frame. A spark needs a little more. It has a place (<code>x</code>, <code>y</code>) and a <b>velocity</b> (<code>vx</code>, <code>vy</code>): how many pixels it travels in a second, across and down.</p>
<p>A <b>force</b> such as gravity never touches the place. It changes the velocity, and the velocity changes the place.</p>
<p><code>dt</code> is the usual name for the slice of time since the last picture, in seconds. Speed times time is distance, so <code>vx * dt</code> is how far to go now.</p>`,
      task: 'Finish <code>move</code>: gravity adds <code>G * dt</code> to <code>vy</code>, then both velocities move the spark.',
      ...fill(S`
const G = 60          // pixels per second, gained each second
let s = { x: 10, y: 50, vx: 30, vy: -70 }

function move(p, dt) {
  ⟪p.vy = p.vy + G * dt
  p.x = p.x + p.vx * dt
  p.y = p.y + p.vy * dt¦p.x = p.x + 1⟫
}

function draw(screen, frame) {
  set(s.x, s.y, 15)          // no clear: the path stays
  move(s, 1 / 15)            // 15 frames a second
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const g = probe(r, '(() => { let p = { x: 0, y: 0, vx: 10, vy: -20 }; move(p, 0.1); return p })()');
        if (g.error) return g.error;
        const p = g.value;
        if (!near(p.vy, -14)) return `I moved a spark with vy = -20 for 0.1 s. Gravity should bring vy to -14, and it is ${n2(p.vy)}.`;
        if (!near(p.x, 1)) return `10 pixels a second for 0.1 s is 1 pixel across; yours went ${n2(p.x)}.`;
        return p.y <= -1.4 + 1e-6 && p.y >= -2 - 1e-6 ? true : `It should have risen between 1.4 and 2 pixels; y changed by ${n2(p.y)}.`;
      },
      hints: ['Three lines, and each of them ends in <code>* dt</code>.', '<code>p.vy = p.vy + G * dt</code> first. Then <code>x</code> uses <code>vx</code> and <code>y</code> uses <code>vy</code>.'],
    },
    {
      frames: 40,
      say: S`<p>Air slows things down. The usual first attempt is <code>vx = vx * 0.95</code> in every frame. It looks right on the machine where it was written. On a screen running twice as fast, it brakes twice as often.</p>
<p>So say what you mean in seconds: <code>KEEP</code> is the share of speed left after one second. For a slice of time, that share is <code>KEEP</code> to the power <code>dt</code>, written <code>Math.pow(KEEP, dt)</code>. Two half-second slices multiply back to exactly one second.</p>`,
      task: 'Repair <code>move</code>, so a second of flight gives the same speed at any frame rate. The two dots run at 15 and 60 frames a second: they should stay close together.',
      ...fill(S`
const KEEP = 0.2      // a fifth of the speed is left after 1 s
let slow = { x: 4, y: 24, vx: 120 }
let fast = { x: 4, y: 40, vx: 120 }

function move(p, dt) {
  p.vx = p.vx * ⟪Math.pow(KEEP, dt)¦0.95⟫
  p.x = p.x + p.vx * dt
}

function draw(screen, frame) {
  clear()
  move(slow, 1 / 15)
  for (let i = 0; i < 4; i++) {
    move(fast, 1 / 60)
  }
  disk(slow.x, slow.y, 3)
  disk(fast.x, fast.y, 3)
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const g = probe(r, '[10, 15, 60, 120].map(n => { let p = { x: 0, y: 0, vx: 60, vy: 0 }; for (let i = 0; i < n; i++) { move(p, 1 / n) } return p })');
        if (g.error) return g.error;
        const v = g.value.map(p => p.vx);
        if (Math.max(...v) - Math.min(...v) > 0.01) return `A spark starts at 60 pixels a second. One second later it does ${n2(v[1])} at 15 frames a second and ${n2(v[2])} at 60. Those should be equal.`;
        if (!near(v[0], 12, 0.01)) return `KEEP is 0.2, so 60 should fall to 12 in one second. Yours falls to ${n2(v[0])}.`;
        return g.value.every(p => p.x > 25 && p.x < 35) ? true : 'The speeds agree, but the distance is off: x still grows by vx * dt.';
      },
      hints: ['Replace the 0.95 with something that depends on <code>dt</code>.', '<code>Math.pow(KEEP, dt)</code>: with <code>dt = 1</code> it is KEEP itself.'],
    },
    {
      frames: 120,
      say: S`<p>Real frames don't arrive evenly. If <code>dt</code> is suddenly large, a fast ball can jump right through a floor. The usual cure is a <b>fixed time step</b>: the world always moves in slices of 1/60 s, and each frame plays as many slices as it owes.</p>
<p><code>while (…) { }</code> repeats for as long as its question is true. The time that is left over waits in <code>owed</code> for the next frame.</p>
<p>There is one trap. After a five-second hiccup you would owe 300 slices, which take time, so you owe more. People call it the <b>spiral of death</b>. A cap on the debt ends it: the world runs late instead of freezing.</p>`,
      task: 'Write <code>advance</code>: add <code>seconds</code> to <code>owed</code>, hold <code>owed</code> at 0.25 at most, and call <code>tick()</code> once for every <code>STEP</code> that is owed.',
      ...fill(S`
const STEP = 1 / 60
let owed = 0
let ticks = 0
let ball = { y: 8, vy: 0 }

function tick() {          // one slice of the world
  ticks = ticks + 1
  ball.vy = ball.vy + 90 * STEP
  ball.y = ball.y + ball.vy * STEP
  if (ball.y > 56) {
    ball.y = 56
    ball.vy = -ball.vy * 0.9
  }
}

function advance(seconds) {
  ⟪owed = Math.min(0.25, owed + seconds)
  while (owed >= STEP) {
    tick()
    owed = owed - STEP
  }¦tick()⟫
}

function draw(screen, frame) {
  clear()
  advance(frame % 3 === 0 ? 0.09 : 0.03)     // uneven frames
  line(0, 60, 127, 60, 5)
  disk(64, ball.y, 3)
}
`),
      check: r => {
        if (ran(r)) return ran(r);
        const a = probe(r, '(() => { ticks = 0; for (let i = 0; i < 20; i++) { advance(0.09); advance(0.01) } return ticks })()');
        if (a.error) return a.error;
        if (Math.abs(a.value - 120) > 2) return `I gave it 2 seconds in uneven pieces. That is 120 slices, and tick ran ${a.value} times.`;
        const b = probe(r, '(() => { let t = ticks; for (let i = 0; i < 100; i++) { advance(0.005) } return ticks - t })()');
        if (Math.abs(b.value - 30) > 1) return `Half a second in crumbs of 0.005 s is 30 slices; tick ran ${b.value} times. Keep the leftover in owed.`;
        const c = probe(r, '(() => { let t = ticks; advance(5); return ticks - t })()');
        if (c.value > 16) return `After a hiccup of 5 seconds it played ${c.value} slices at once. Hold owed at 0.25.`;
        return c.value >= 13 ? true : `After a long hiccup it should still play what 0.25 s owes, about 15 slices. It played ${c.value}.`;
      },
      hints: ['<code>owed = Math.min(0.25, owed + seconds)</code> adds and caps in one go.', 'Then <code>while (owed &gt;= STEP) { … }</code> with two lines inside: play a slice, pay for it.'],
    },
    {
      frames: 120,
      say: S`<p>This fountain makes two new objects a frame and never lets one go. The list grows, the loop gets longer, and now and then JavaScript stops your program to tidy its memory (that is <b>garbage collection</b>, and you see it as a stutter).</p>
<p>A <b>pool</b> makes all the sparks once, at the start. A new spark is an old one with new numbers written over it. <code>next</code> walks round the pool, so it always takes the oldest.</p>
<p>Two sparks a frame that live 40 frames: 80 is enough.</p>`,
      task: 'Rewrite <code>spawn</code>, so it fills in <code>pool[next]</code> and moves <code>next</code> on, back to 0 after the last. The pool may not grow, and no new objects.',
      ...fill(S`
const N = 80
let pool = []
for (let i = 0; i < N; i++) {
  pool.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0 })
}
let next = 0
let made = 0

function spawn() {
  let vx = rand(made, 1) * 40 - 20
  let vy = -50 - rand(made, 2) * 20
  made = made + 1
  ⟪let p = pool[next]
  p.x = 64
  p.y = 60
  p.vx = vx
  p.vy = vy
  p.life = 40
  next = (next + 1) % N¦pool.push({ x: 64, y: 60, vx: vx, vy: vy, life: 40 })⟫
}

function draw(screen, frame) {
  clear()
  spawn()
  spawn()
  for (let p of pool) {
    if (p.life > 0) {
      p.life = p.life - 1
      p.vy = p.vy + 60 / 30
      p.x = p.x + p.vx / 30
      p.y = p.y + p.vy / 30
      set(p.x, p.y, 3 + p.life * 12 / 40)
    }
  }
}
`),
      check: r => {
        if (need(r, 120)) return need(r, 120);
        const g = probe(r, '(() => { let a = pool.slice(); for (let i = 0; i < 200; i++) { draw(screen, i) } let live = 0; for (let p of pool) { if (p.life > 0) live++ } return { n: pool.length, was: a.length, same: a.every((p, i) => p === pool[i]), live } })()');
        if (g.error) return g.error;
        const v = g.value;
        if (v.n !== v.was) return `The pool started with ${v.was} sparks and holds ${v.n} after 200 frames.`;
        if (!v.same) return 'The size is right, but the sparks were swapped for new objects. Write into the one that is there: p.x = 64 and so on.';
        if (v.live < 70) return `Only ${v.live} sparks are alight after 200 frames; about 78 should be. Does next move on, and life go back to 40?`;
        return count(r.frames[119]) > 30 ? true : 'The fountain should still be visible: start each spark at x 64, y 60.';
      },
      hints: ['<code>let p = pool[next]</code> gives you the oldest spark. It is the same object, so changing <code>p.x</code> changes the pool.', 'Set all five: x, y, vx, vy, life.', '<code>next = (next + 1) % N</code> goes 78, 79, 0, 1 …'],
    },
    {
      say: S`<p>You have two ways to keep time now: a <b>variable step</b> (<code>dt</code> is whatever the last frame took) and a <b>fixed step</b> with a debt.</p>`,
      quiz: {
        q: 'You are writing a small pinball game with a replay: it stores only which button was pressed when, and plays the game again from that. Which do you take?',
        options: ['a variable step, because it is always up to date', 'a fixed step, with button presses stored by slice number', 'no step at all: move things per frame, as every machine draws 60'],
        answer: 1,
        why: 'With a fixed step the same presses give the same game, slice for slice. With a variable step the replay has other values of dt, rounding goes another way, and after a few bounces the ball is somewhere else. For snow or a fountain nobody replays, a variable step is simpler and fine.',
        wrong: { 0: 'Up to date, yes. But the replay\'s frames take other times than the first run\'s, and a bouncing ball turns the smallest difference into another game.', 2: 'Screens run at 50, 60, 120 or 144 frames a second, and slower when they are busy.' },
      },
    },
  ],
  outro: 'Rain, snow, dust and sparks are all this loop with other forces. In an instrument the same fixed slice has another name: the control rate.',
};

export default [particles, wireframes, dithering, edges, feedback, fast, scene];
