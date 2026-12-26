// The third chapter, "choreography": a path with an even speed, a fader score for eight speakers, data you can
// decode from the sound again, and a capstone that reports for three seats. Checks run the learner's functions.
import * as S from './spatial.js';
import { Hint, attempt, get, num, list, close, show, frames, power, f1, f2 } from './deep-help.js';

const check = f => r => attempt(r, () => f(r));
/** a starter made from the solution, so the two can't drift apart */
const cut = (src, from, to) => { if (!src.includes(from)) throw new Error('cut: ' + from); return src.replace(from, () => to); };
const TAU = 2 * Math.PI;
const point = (p, what) => { if (!p || ![p.x, p.y].every(Number.isFinite)) throw new Hint(`${what} should give back a point with x and y. It gave ${show(p)}.`); return { x: p.x, y: p.y, z: +p.z || 0 }; };
const pointsOf = (v, n) => { if (!Array.isArray(v) || v.length !== n) throw new Hint(`I want a list of ${n} points; I got ${Array.isArray(v) ? v.length : show(v)}.`); return v.map(p => point(p, 'The list')); };
const steps = ps => ps.slice(1).map((p, i) => S.dist(p, ps[i]));
const spreadOf = l => Math.max(...l) / Math.max(1e-9, Math.min(...l));

// ---------------------------------------------------------------- path

const PATH = `// x is ahead of you, y to your left, z up; u goes from 0 to 1
function path(u) {
  let a = 2 * Math.PI * u
  return {
    x: 2.4 * Math.cos(a),
    y: 0.6 * Math.sin(a),
    z: 1 + 0.5 * Math.sin(a),
  }
}
`;
const MOVE = `
animate((t, dt) => {
  let p = path(t / 8 % 1)             // round in 8 seconds
  scene.sources[0].x = scene.listener.x + p.x
  scene.sources[0].y = scene.listener.y + p.y
  scene.sources[0].z = p.z
})
`;
const SPEEDS = `function speeds(path, n) {
  let out = []
  for (let i = 0; i < n; i++) {
    let a = path(i / n), b = path((i + 1) / n)
    out.push(n * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
  }
  return out
}
`;
const SPEEDS_USE = `
let s = speeds(path, 100)
print('slowest', Math.min(...s), 'fastest', Math.max(...s))
print('at the far end', s[0], ' at your side', s[25])
` + MOVE;
const EVEN = `function even(path, n) {
  let far = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  let N = 2000, run = [0]            // metres walked so far
  for (let i = 1; i <= N; i++) {
    run.push(run[i - 1] + far(path((i - 1) / N), path(i / N)))
  }
  let out = [path(0)], i = 0
  for (let k = 1; k <= n; k++) {
    let want = run[N] * k / n
    while (i < N && run[i] < want) i++
    let back = (run[i] - want) / (run[i] - run[i - 1])
    out.push(path((i - back) / N))
  }
  return out
}
`;
const EVEN_USE = `
let points = even(path, 400)
animate((t, dt) => {
  let p = points[Math.floor(t / 8 % 1 * 400)]
  scene.sources[0].x = scene.listener.x + p.x
  scene.sources[0].y = scene.listener.y + p.y
  scene.sources[0].z = p.z
})
`;
const CLOCK = `let u = 0
animate((t, dt) => {
  u = (u + dt / 8) % 1               // once round in 8 seconds
  let a = 2 * Math.PI * u
  scene.sources[0].x = scene.listener.x + 2 * Math.cos(a)
  scene.sources[0].y = scene.listener.y + 2 * Math.sin(a)
})
`;

const path = {
  id: 'path', title: 'a line drawn in the air', minutes: 28, bench: 'room',
  chapter: 'choreography', chapterNote: 'a path with a speed you chose, faders as a score, data you can hear back, and a plan for a real room',
  blurb: 'plan, section and speed: move a sound along a line you drew, as fast as you meant',
  steps: [
    {
      view: { sources: 1 },
      say: `<p>A drawing of a building has a <b>plan</b>, seen from above, and a <b>section</b>, cut from the side. A path for a sound needs both: the plan gives x and y, the section gives the height z.</p>
        <p>One number moves along the whole line: <code>u</code> runs from 0 at the start to 1 at the end.</p>`,
      task: 'Write <code>path(u)</code>. Plan: an ellipse that reaches 2.4 m ahead and 0.6 m to your left. Section: height 1 m plus 0.5 m times the same sine as y.',
      code: cut(PATH, `    x: 2.4 * Math.cos(a),
    y: 0.6 * Math.sin(a),
    z: 1 + 0.5 * Math.sin(a),`, `    x: 2.4 * Math.cos(a),
    y: 0,                  // your turn
    z: 1,                  // and the section`) + MOVE,
      check: check(r => {
        for (const u of [0, 0.125, 0.25, 0.6]) {
          const p = point(get(r, 'path', u), `path(${u})`), a = TAU * u, w = [2.4 * Math.cos(a), 0.6 * Math.sin(a), 1 + 0.5 * Math.sin(a)];
          if (!close([p.x, p.y, p.z], w, 1e-3)) return `path(${u}) gave ${show(p)}; I want x ${f2(w[0])}, y ${f2(w[1])}, z ${f2(w[2])}.`;
        }
        return true;
      }),
      hints: ['y is <code>0.6 * Math.sin(a)</code>.', 'z is <code>1 + 0.5 * Math.sin(a)</code>.'],
      solution: PATH + MOVE,
    },
    {
      view: { sources: 1 },
      say: `<p>Watch the dot. It hangs at the far ends and dashes past you, though u goes evenly. To see it in numbers, cut the line into n pieces and measure each: the
        straight distance from <code>path(i / n)</code> to <code>path((i + 1) / n)</code>, times n. That is the speed in metres per whole round.</p>`,
      task: 'Write <code>speeds(path, n)</code>, a list of n numbers. <code>Math.hypot(dx, dy, dz)</code> is the distance.',
      code: PATH + cut(SPEEDS, '    out.push(n * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))', '    out.push(1)      // your turn') + SPEEDS_USE,
      check: check(r => {
        const lines = [u => ({ x: 3 * u, y: 4 * u * u, z: 0 }), u => ({ x: Math.cos(TAU * u), y: Math.sin(TAU * u), z: 2 * u })];
        for (const [k, f] of lines.entries()) {
          const got = list(get(r, 'speeds', f, 8), 'speeds', 8), want = steps(Array.from({ length: 9 }, (_, i) => f(i / 8))).map(d => d * 8);
          if (!close(got, want, 1e-3)) return `For ${k ? 'a spiral that climbs' : 'a line that gets faster'} I want ${show(want)}; you gave ${show(got)}.`;
        }
        return true;
      }),
      hints: ['<code>b.x - a.x</code>, and the same for y and z.', '<code>n * Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)</code>'],
      solution: PATH + SPEEDS + SPEEDS_USE,
    },
    {
      say: `<p>Fast at your side, slow at the ends: more than three times as fast, and you never asked for it. Most drawing tools work this way too.</p>`,
      quiz: { q: 'Why does an ellipse do that and a circle not?', options: ['equal steps of the angle are equal steps along a circle, and unequal ones along anything stretched', 'the listener is in the middle', 'the ellipse is shorter', 'cosine is slower than sine'], answer: 0,
        why: 'Stretching a circle stretches its steps, most of all where the line runs along the stretch: at your side. The angle knows nothing about metres.',
        wrong: { 1: 'So it is in the circle.', 2: 'Length changes the average speed. This is about the differences.', 3: 'They are the same curve, a quarter turn apart.' } },
    },
    {
      view: { sources: 1 },
      say: `<p>So measure in metres. Walk the line in 2000 small pieces and write down how far you are after each: that is the list <code>run</code>. For the k-th of n points you want to be at
        <code>run[N] * k / n</code> metres. Look up which piece that is in, and go back the bit you went too far.</p>`,
      task: 'Finish <code>even(path, n)</code>: move <code>i</code> on until <code>run[i]</code> has reached <code>want</code>.',
      code: PATH + cut(EVEN, `    while (i < N && run[i] < want) i++`, '    i = Math.round(N * k / n)     // your turn: look it up in run') .replace('let back = (run[i] - want) / (run[i] - run[i - 1])', 'let back = 0                  // (run[i] - want) / (run[i] - run[i - 1])') + EVEN_USE,
      check: check(r => {
        const egg = u => ({ x: 4 * Math.cos(TAU * u), y: Math.sin(TAU * u), z: 0 });
        for (const f of [egg, u => ({ x: u * u * 5, y: 0, z: u })]) {
          const p = pointsOf(get(r, 'even', f, 400), 401), s = spreadOf(steps(p));
          if (S.dist(p[400], point(f(1), 'path')) > 0.02) return 'The last point should be the end of the line, path(1).';
          if (s > 1.01) return `The longest step is ${f2(s)} times the shortest. Under 1.01 is even: look up <code>want</code> in <code>run</code>, and use the line for <code>back</code>.`;
        }
        return true;
      }),
      hints: ['<code>while (i &lt; N &amp;&amp; run[i] &lt; want) i++</code>', 'Then <code>back</code> is the part of the last piece you went too far: <code>(run[i] - want) / (run[i] - run[i - 1])</code>'],
      solution: PATH + EVEN + EVEN_USE,
    },
    {
      view: { sources: 1 },
      say: `<p>This circle should take 8 seconds. On the screen it was made on, with 60 pictures a second, it does. On a screen with 120 it takes 4, and when the computer is busy it takes longer.</p>`,
      task: '<b>Bug hunt.</b> Your function gets <code>dt</code>, the seconds since the last picture. Repair it so that a round takes 8 seconds everywhere.',
      code: CLOCK.replace('u + dt / 8', 'u + 1 / 480'),
      check: check(r => {
        if (!r.animations.length) return 'Keep the animate( ) in.';
        for (const dts of [Array(60).fill(1 / 30), Array(240).fill(1 / 120), Array(50).fill(0.04)]) {
          const az = q => Math.atan2(q.sources[0].y - r.scene.listener.y, q.sources[0].x - r.scene.listener.x);
          const f = frames(r, dts), went = S.wrapPi(az(f[f.length - 1]) - az(f[0])) / (2 - dts[0]) * 2;
          if (Math.abs(went - Math.PI / 2) > 0.12) return `In 2 seconds at ${Math.round(1 / dts[0])} pictures a second it should go a quarter round, 90°. It goes ${f1(S.deg(went))}°.`;
        }
        return true;
      }),
      hints: ['In 8 seconds u goes from 0 to 1. How far does it go in dt seconds?', '<code>u = (u + dt / 8) % 1</code>'],
      solution: CLOCK,
    },
    {
      say: `<p>You have an even path now. Your first draft, the one that hung at the ends, sounded nice in one place: just before it turned.</p>`,
      quiz: { q: 'What do you do with that?', options: ['start even, then slow down where you decide to', 'go back to the angle: it was more alive', 'keep it even everywhere: that is correct', 'add random speed changes'], answer: 0,
        why: 'An even speed is a clean sheet. A slowing on it is a decision a listener can notice. With the angle, the shape of the line had chosen the speed for you.',
        wrong: { 1: 'Then you get the dash past your ear too, whether you want it or not.', 2: 'It is correct and can be dull. Speed is one of the things you compose with.', 3: 'Then nobody can tell the place you liked from the others.' } },
    },
  ],
  outro: 'A plan, a section and a speed. Next the sound leaves the headphones and goes to eight speakers.',
};

// ---------------------------------------------------------------- faders

const AT = `function at(cues, t) {
  if (t <= cues[0][0]) return cues[0][1]
  for (let i = 1; i < cues.length; i++) {
    let [t0, a] = cues[i - 1], [t1, b] = cues[i]
    if (t <= t1) return a + (b - a) * (t - t0) / (t1 - t0)
  }
  return cues[cues.length - 1][1]
}
`;
const AT_USE = `
// time in seconds, and where the fader is
let depth = [[0, 0], [4, 1], [6, 1], [10, 3]]
for (let t = 0; t <= 12; t += 2) print(t, 's:', at(depth, t))
`;
const GAINS = `function gains(depth, side) {
  let g = [0, 0, 0, 0, 0, 0, 0, 0]
  let p = Math.min(2, Math.floor(depth))      // from this pair
  let u = (depth - p) * Math.PI / 2           // to the next
  let a = (side + 1) * Math.PI / 4            // 0 is all left
  let near = Math.cos(u), far = Math.sin(u)
  g[2 * p] = near * Math.cos(a)
  g[2 * p + 1] = near * Math.sin(a)
  g[2 * p + 2] = far * Math.cos(a)
  g[2 * p + 3] = far * Math.sin(a)
  return g
}
`;
const GAINS_USE = `
for (let d of [0, 0.5, 1, 2.5, 3]) {
  let g = gains(d, 0)
  let power = g.reduce((sum, v) => sum + v * v, 0)
  print(d, g.map(v => v.toFixed(2)).join(' '), 'power', power)
}
`;
const BLOCK = `function block(x, from, to) {
  return x.map((v, n) => {
    let g = from + (to - from) * n / x.length
    return v * g
  })
}
`;
const BLOCK_USE = `
let out = [], last = 0
for (let k = 0; k < 8; k++) {
  let x = new Float32Array(1024)
  for (let n = 0; n < 1024; n++) {
    x[n] = Math.sin(2 * Math.PI * 110 * (k * 1024 + n) / SR)
  }
  let next = k % 2 ? 0.2 : 0.9
  out.push(...block(x, last, next))
  last = next
}
ir(out, 'one speaker, eight blocks')
`;
const SEAT = `function seat(y) {
  // speakers 3 m ahead, one 2 m to the left, one 2 m to the right
  let left = Math.hypot(3, 2 - y)
  let right = Math.hypot(3, 2 + y)
  return {
    ms: (right - left) / 343 * 1000,
    db: 20 * Math.log10(right / left),
  }
}
`;
const SEAT_USE = `
for (let y of [0, 0.25, 0.5, 1, 1.5]) {
  let s = seat(y)
  print(y, 'm left:', s.ms.toFixed(2), 'ms', s.db.toFixed(2), 'dB')
}
`;

const faders = {
  id: 'faders', title: 'eight speakers, two hands', minutes: 28, bench: 'ir',
  blurb: 'four pairs, a score for two faders, and what the seat at the side hears',
  steps: [
    {
      say: `<p>For decades people have played fixed music over many speakers by hand, at a mixing desk: a narrow pair, a wide one, a far one, a pair behind the audience. The faders are the
        instrument.</p>
        <p>Here two hands do it. The first is <b>depth</b>: 0 narrow, 1 wide, 2 far, 3 rear, and anything in between. Its score is a list of <b>cues</b>: at this time, be there.</p>`,
      task: 'Write the line that finds a value between two cues in <code>at(cues, t)</code>. Halfway in time is halfway in value.',
      code: cut(AT, 'if (t <= t1) return a + (b - a) * (t - t0) / (t1 - t0)', 'if (t <= t1) return a      // your turn') + AT_USE,
      check: check(r => {
        const c = [[1, 0], [3, 1], [4, 1], [8, 3]];
        for (const [t, w] of [[0, 0], [1, 0], [2, 0.5], [3.5, 1], [5, 1.5], [8, 3], [20, 3]]) {
          const v = num(get(r, 'at', c, t), 'at');
          if (!S.near(v, w, 1e-6)) return `With cues ${show(c)}, at ${t} s the fader should be at ${w}. Yours is at ${f2(v)}.`;
        }
        return true;
      }),
      hints: ['Which part of the way are you? <code>(t - t0) / (t1 - t0)</code>', '<code>a + (b - a) * (t - t0) / (t1 - t0)</code>'],
      solution: AT + AT_USE,
    },
    {
      say: `<p>Now from two hands to eight speakers: narrow left and right, wide left and right, far, rear. Between two pairs use the equal-power law that you know from panning: a cosine for the pair you leave, a sine for the
        one you go to. The second hand, <b>side</b>, does the same between left and right.</p>
        <p>The squares of all eight add up to 1, so the loudness stays put while the sound moves.</p>`,
      task: 'Fill in the four gains. Two are written with <code>near</code> and two with <code>far</code>.',
      code: cut(GAINS, `  g[2 * p] = near * Math.cos(a)
  g[2 * p + 1] = near * Math.sin(a)
  g[2 * p + 2] = far * Math.cos(a)
  g[2 * p + 3] = far * Math.sin(a)`, '  g[2 * p] = near       // your turn: this, and three more') + GAINS_USE,
      check: check(r => {
        for (const [d, s] of [[0, 0], [0.5, -1], [1.25, 0.3], [2, 1], [3, 0]]) {
          const g = list(get(r, 'gains', d, s), 'gains', 8), p = Math.min(2, Math.floor(d)), u = (d - p) * Math.PI / 2, [L, R] = S.panPower(s), w = Array(8).fill(0);
          w[2 * p] = Math.cos(u) * L; w[2 * p + 1] = Math.cos(u) * R; w[2 * p + 2] = Math.sin(u) * L; w[2 * p + 3] = Math.sin(u) * R;
          if (!close(g, w, 1e-4)) return `gains(${d}, ${s}) gave ${show(g)}, power ${f2(power(g))}. I want ${show(w)}.`;
        }
        return true;
      }),
      hints: ['Left is <code>Math.cos(a)</code>, right is <code>Math.sin(a)</code>.', 'The next pair is at places <code>2 * p + 2</code> and <code>2 * p + 3</code>.'],
      solution: GAINS + GAINS_USE,
    },
    {
      say: `<p>Sound is calculated in blocks, here of 1024 samples, and the hand moves between them. In this version the gain jumps at the start of each block, and each jump is a click.</p>`,
      task: '<b>Bug hunt.</b> <code>block</code> knows where the fader was and where it is going. Let the gain slide from one to the other within the block.',
      code: BLOCK.replace('from + (to - from) * n / x.length', 'to') + BLOCK_USE,
      check: check(r => {
        const ones = new Float32Array(1000).fill(1);
        for (const [a, b] of [[0, 1], [0.8, 0.3]]) {
          const v = list(get(r, 'block', ones, a, b), 'block', 1000);
          if (!S.near(v[0], a, 0.01)) return `From ${a} to ${b}: the block should begin at ${a}, where the last one ended. It begins at ${f2(v[0])}.`;
          if (!S.near(v[999], b, 0.01)) return `From ${a} to ${b}: the block should end at ${b}. It ends at ${f2(v[999])}.`;
          if (!S.near(v[500], (a + b) / 2, 0.02)) return `Halfway it should be at ${f2((a + b) / 2)}; it is at ${f2(v[500])}.`;
        }
        return true;
      }),
      hints: ['Sample n is n / x.length of the way.', '<code>let g = from + (to - from) * n / x.length</code>'],
      solution: BLOCK + BLOCK_USE,
    },
    {
      say: `<p>You mix in the middle seat. Others sit to the side. Take the wide pair: 3 m ahead, one 2 m to the left, the other 2 m to the right. Somebody sits y metres left of the middle.</p>`,
      task: 'Write <code>seat(y)</code>: how much later the right speaker arrives, in <code>ms</code>, and how much quieter it is, in <code>db</code> (20 × log10 of the ratio of the distances). Sound goes 343 m a second.',
      code: cut(SEAT, `    ms: (right - left) / 343 * 1000,
    db: 20 * Math.log10(right / left),`, `    ms: 0,                 // your turn
    db: 0,`) + SEAT_USE,
      check: check(r => {
        for (const y of [0, 1, -0.5, 1.5]) {
          const s = get(r, 'seat', y) || {}, L = Math.hypot(3, 2 - y), R = Math.hypot(3, 2 + y), ms = (R - L) / 0.343, db = 20 * Math.log10(R / L);
          if (!S.near(num(s.ms, 'ms'), ms, 0.02) || !S.near(num(s.db, 'db'), db, 0.02)) return `At ${y} m the right speaker is ${f2(ms)} ms later and ${f2(db)} dB quieter. You have ${f2(s.ms)} and ${f2(s.db)}.`;
        }
        return true;
      }),
      hints: ['Distance divided by speed is time in seconds; times 1000 is ms.', '<code>20 * Math.log10(right / left)</code>'],
      solution: SEAT + SEAT_USE,
    },
    {
      say: `<p>One metre to the left, the right speaker is 3.15 ms late and 2.6 dB quieter. A sound panned to the middle no longer comes from the middle there. What arrives first wins (the <b>precedence effect</b>), so
        it comes from the left speaker.</p>`,
      quiz: { q: 'Sixty people sit across the whole room. How do you make a movement that all of them can follow?', options: ['move from pair to pair and from speaker to speaker, and expect little of the images in between', 'turn everything up', 'delay the left speakers by 3 ms', 'pan more finely, in steps of 1°'], answer: 0,
        why: 'A sound that is in one speaker is there for everybody. An image between two speakers is a gift for the middle seats. The price is a coarser drawing: eight places in place of a line.',
        wrong: { 1: 'Louder, and just as far to the left.', 2: 'That repairs one seat and makes it worse on the other side.', 3: 'A fine drawing that only the middle can see.' } },
    },
  ],
  outro: 'A score for two hands, and a fair idea of who hears what. Next: let numbers from the world move it, honestly.',
};

// ---------------------------------------------------------------- honest

const HERTZ = `function hertz(v, range) {
  let u = (v - range.low) / (range.high - range.low)
  return 220 * Math.pow(4, u)           // two octaves
}
`;
const HERTZ_USE = `
let range = { low: -10, high: 30, unit: '°C', up: 'warmer' }
for (let v of [-10, 0, 10, 20, 30]) print(v, range.unit, hertz(v, range))
`;
const SORT = `function look(values, range) {
  let out = []
  let clean = values.map((v, i) => {
    if (v < range.low || v > range.high) out.push(i)
    return Math.min(range.high, Math.max(range.low, v))
  })
  return { clean, out }
}
`;
const SORT_USE = `
let range = { low: -10, high: 30, unit: '°C', up: 'warmer' }
let found = look([12, 14, 55, 13, -11], range)
print(found.clean)
print(found.out.length, 'values were outside the range, at', found.out)
`;
const SING = `function sing(values, range) {
  let N = 9600, phase = 0               // 0.2 s for each value
  let x = new Float32Array(values.length * N)
  for (let n = 0; n < x.length; n++) {
    let f = hertz(values[Math.floor(n / N)], range)
    phase += 2 * Math.PI * f / SR
    x[n] = 0.3 * Math.sin(phase)
  }
  return x
}
`;
const SING_USE = `
let range = { low: 0, high: 40, unit: '°C', up: 'warmer' }
let calm = [20.0, 20.1, 20.0, 19.9, 20.0, 20.1]
let wild = [5, 31, 12, 38, 2, 25]
print('calm:', calm.map(v => Math.round(hertz(v, range))))
print('wild:', wild.map(v => Math.round(hertz(v, range))))
ir(sing([...calm, ...wild], range), 'a calm week, a wild week')
`;
const DECODE = `function decode(x, count, range) {
  let N = 9600, out = []
  for (let k = 0; k < count; k++) {
    let first = 0, last = 0, ups = 0
    for (let n = k * N + 1; n < (k + 1) * N; n++) {
      if (x[n - 1] < 0 && x[n] >= 0) {
        last = n - x[n] / (x[n] - x[n - 1])   // the exact moment
        if (ups === 0) first = last
        ups++
      }
    }
    let f = (ups - 1) / (last - first) * SR
    let u = Math.log(f / 220) / Math.log(4)
    out.push(range.low + u * (range.high - range.low))
  }
  return out
}
`;
const DECODE_USE = `
let range = { low: 0, high: 40, unit: '°C', up: 'warmer' }
let data = [5, 31, 12.5, 38, 2, 25]
let x = sing(data, range)
print('went in: ', data)
print('came out:', decode(x, data.length, range))
ir(x, 'six values')
`;
const hertzRef = (v, g) => 220 * 4 ** ((v - g.low) / (g.high - g.low));
const checkHertz = r => {
  for (const [v, g] of [[-10, { low: -10, high: 30 }], [10, { low: -10, high: 30 }], [30, { low: -10, high: 30 }], [250, { low: 0, high: 1000 }]]) {
    const f = num(get(r, 'hertz', v, g), 'hertz');
    if (!S.near(f, hertzRef(v, g), 0.05)) return `${v} in a range of ${g.low} to ${g.high} should sound at ${f1(hertzRef(v, g))} Hz; yours is ${f1(f)}. Equal steps in the data are equal <b>ratios</b> in pitch.`;
  }
  return true;
};

const honest = {
  id: 'honest', title: 'data you can hear back', minutes: 28, bench: 'ir',
  blurb: 'turn numbers into sound so that a listener could turn them back',
  steps: [
    {
      say: `<p>Data as sound is called <b>sonification</b>. The test for an honest one is simple: could somebody with only the sound and your legend get the numbers back?</p>
        <p>The legend says the range, the unit and which way is up. Then each value gets a pitch between 220 Hz and two octaves above. Because we hear pitch by ratio, equal steps in the data must be equal ratios.</p>`,
      task: 'Write <code>hertz(v, range)</code>: <code>range.low</code> gives 220, <code>range.high</code> gives 880, and the middle gives 440.',
      code: cut(HERTZ, 'return 220 * Math.pow(4, u)           // two octaves', 'return 220 + 660 * u      // your turn: the middle should be 440') + HERTZ_USE,
      check: check(checkHertz),
      hints: ['880 is 220 × 4. What must happen to the 4 when u is a half?', '<code>220 * Math.pow(4, u)</code>'],
      solution: HERTZ + HERTZ_USE,
    },
    {
      say: `<p>Then a value arrives that is outside the range. A sensor fell in the soup, or the world is hotter than you thought. If you quietly cut it off, the sound lies. If you let it through, it may be too
        high to hear. Cut it off and <b>say so</b>.</p>`,
      task: 'Write <code>look(values, range)</code>. It gives back <code>clean</code>, all values held inside the range, and <code>out</code>, the places (0, 1, 2…) of those that weren\'t.',
      code: cut(SORT, `    if (v < range.low || v > range.high) out.push(i)
    return Math.min(range.high, Math.max(range.low, v))`, '    return v      // your turn') + SORT_USE,
      check: check(r => {
        const v = [0, 5, 11, -3, 10], o = get(r, 'look', v.slice(), { low: 0, high: 10 }) || {};
        const c = list(o.clean, 'clean', 5), out = list(o.out, 'out');
        if (!close(c, [0, 5, 10, 0, 10], 1e-9)) return `In a range of 0 to 10, ${show(v)} should become [0,5,10,0,10]; you have ${show(c)}.`;
        return close(out, [2, 3], 0) ? true : `The places outside are 2 and 3 (0 and 10 themselves are allowed); you have ${show(out)}.`;
      }),
      hints: ['<code>Math.max(range.low, v)</code> holds it from below, <code>Math.min(range.high, …)</code> from above.', '<code>if (v &lt; range.low || v &gt; range.high) out.push(i)</code>'],
      solution: SORT + SORT_USE,
    },
    {
      say: `<p>A calm week and a wild week. The temperatures of the first differ by a fifth of a degree, those of the second by 36 degrees. Played one after the other, they sound just as dramatic. Look at the printed pitches.</p>`,
      task: '<b>Bug hunt.</b> Somebody made <code>hertz</code> stretch every series to its own smallest and largest value. Use the range from the legend, and nothing else.',
      code: `function hertz(v, range, all) {
  let low = Math.min(...all), high = Math.max(...all)
  let u = (v - low) / (high - low)
  return 220 * Math.pow(4, u)
}
function sing(values, range) {
  let N = 9600, phase = 0               // 0.2 s for each value
  let x = new Float32Array(values.length * N)
  for (let n = 0; n < x.length; n++) {
    let f = hertz(values[Math.floor(n / N)], range, values)
    phase += 2 * Math.PI * f / SR
    x[n] = 0.3 * Math.sin(phase)
  }
  return x
}

let range = { low: 0, high: 40, unit: '°C', up: 'warmer' }
let calm = [20.0, 20.1, 20.0, 19.9, 20.0, 20.1]
let wild = [5, 31, 12, 38, 2, 25]
print('calm:', calm.map(v => Math.round(hertz(v, range, calm))))
print('wild:', wild.map(v => Math.round(hertz(v, range, wild))))
ir(sing(calm, range), 'a calm week')
`,
      check: check(r => {
        const g = { low: 0, high: 40 };
        for (const all of [[20, 20.1], [2, 20, 38]]) {
          const f = num(get(r, 'hertz', 20, g, all), 'hertz');
          if (!S.near(f, 440, 0.5)) return `20 in a range of 0 to 40 is always the middle, 440 Hz, whatever else is in the series. With ${show(all)} yours is ${f1(f)}.`;
        }
        const x = list(get(r, 'sing', [20, 20], g), 'sing', 19200); let ups = 0;
        for (let n = 1; n < 19200; n++) if (x[n - 1] < 0 && x[n] >= 0) ups++;
        return S.near(ups / 0.4, 440, 6) ? true : `A series of only 20s should be a steady 440 Hz. I count ${f1(ups / 0.4)} waves a second.`;
      }),
      hints: ['<code>range.low</code> and <code>range.high</code> take the place of the two that are worked out.', 'You can drop <code>all</code> altogether.'],
      solution: HERTZ + SING + SING_USE,
    },
    {
      say: `<p>Now the test itself: get the numbers back. For each value there are 9600 samples. Count the moments the wave goes up through zero, and divide by the time between the first and the last. That is the frequency.</p>`,
      task: 'From the frequency <code>f</code>, work out <code>u</code>: the inverse of 220 × 4<sup>u</sup>. <code>Math.log</code> undoes the power.',
      code: HERTZ + SING + cut(DECODE, 'let u = Math.log(f / 220) / Math.log(4)', 'let u = 0      // your turn') + DECODE_USE,
      check: check(r => {
        const g = { low: -5, high: 15 }, d = [-5, 0, 3.3, 14, 15], N = 9600, x = new Float32Array(d.length * N); let ph = 0;
        for (let n = 0; n < x.length; n++) { ph += TAU * hertzRef(d[Math.floor(n / N)], g) / S.SR; x[n] = 0.3 * Math.sin(ph); }
        const got = list(get(r, 'decode', x, d.length, g), 'decode', d.length);
        return close(got, d, 0.05) ? true : `I sang ${show(d)} in a range of −5 to 15, and you heard ${show(got)}.`;
      }),
      hints: ['f / 220 = 4 to the power u.', '<code>Math.log(f / 220) / Math.log(4)</code>'],
      solution: HERTZ + SING + DECODE + DECODE_USE,
    },
    {
      say: `<p>The sensor was off for three hours in the middle of the night. You have values before and after.</p>`,
      quiz: { q: 'What do you play for those three hours?', options: ['silence or a sound of its own, and name it in the legend', 'a smooth line between the two', 'the last value, held', 'nothing special: close the gap and go on'], answer: 0,
        why: 'Not knowing is part of the data. A smooth line may sound better, and you can choose it for a piece. But then say so, because no ear can tell it from measured values.',
        wrong: { 1: 'It sounds like three hours of measuring that never took place.', 2: 'It claims that nothing changed.', 3: 'Then the clock lies: everything after it comes three hours early.' } },
    },
  ],
  outro: 'Range, unit, direction, and an alarm for what doesn\'t fit. Now all of it goes into one room.',
};

// ---------------------------------------------------------------- stage

const RING8 = `// eight speakers in a circle of 3 m, the first straight ahead,
// the next to the left
let speakers = []
for (let k = 0; k < 8; k++) {
  let a = k * Math.PI / 4
  speakers.push({ x: 3 * Math.cos(a), y: 3 * Math.sin(a) })
}
`;
const RINGG = `function ringGains(p) {
  let turn = Math.atan2(p.y, p.x) / (Math.PI / 4)
  if (turn < 0) turn += 8
  let k = Math.floor(turn), u = (turn - k) * Math.PI / 2
  let g = [0, 0, 0, 0, 0, 0, 0, 0]
  g[k % 8] = Math.cos(u)
  g[(k + 1) % 8] = Math.sin(u)
  return g
}
`;
const HEAR = `function hear(seat, gains) {
  let ms = []
  gains.forEach((g, k) => {
    let far = Math.hypot(speakers[k].x - seat.x, speakers[k].y - seat.y)
    if (g > 0.1) ms.push({ k, t: far / 343 * 1000 })
  })
  ms.sort((a, b) => a.t - b.t)
  return { first: ms[0].k, late: ms[ms.length - 1].t - ms[0].t }
}
`;
const HEAR_USE = `
let g = ringGains({ x: 1, y: 0.4 })          // between 0 and 1
print(g.map(v => v.toFixed(2)))
print('middle: ', hear({ x: 0, y: 0 }, g))
print('right:  ', hear({ x: 0, y: -2 }, g))
print('back:   ', hear({ x: -2, y: 1 }, g))
`;
const PIECE = `let seconds = 24
let range = { low: 0, high: 40, unit: '°C', up: 'warmer' }
let data = [12, 14, 19, 26, 31, 29, 22, 15]

function path(u) {
  let a = 2 * Math.PI * u
  return { x: 2.4 * Math.cos(a), y: 1.2 * Math.sin(a), z: 1 }
}
let points = even(path, 400)

function piece(t) {
  let u = Math.min(0.9999, t / seconds)
  let i = Math.floor(u * 400), f = u * 400 - i
  let a = points[i], b = points[i + 1]
  let p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: 1 }
  let v = data[Math.floor(u * data.length)]
  return { ...p, hz: hertz(v, range), gains: ringGains(p) }
}
`;
const REPORT = `
let seats = [{ x: 0, y: 0 }, { x: 0, y: -2 }, { x: -2, y: 1 }]
let report = seats.map(s => hear(s, piece(seconds / 2.2).gains))
print('range', range.low, 'to', range.high, range.unit)
report.forEach((h, i) => {
  print('seat', i, 'hears speaker', h.first, 'first,')
  print('   and the last one', h.late.toFixed(1), 'ms later')
})
let x = new Float32Array(8 * 4800), phase = 0  // 0.1 s for each value
for (let n = 0; n < x.length; n++) {
  phase += 2 * Math.PI * piece((n / x.length) * seconds).hz / SR
  x[n] = 0.3 * Math.sin(phase)
}
ir(x, 'the data, thirty times as fast')
`;
const RIG = RING8 + RINGG + HEAR + HERTZ + EVEN + '\n';
const SPK = Array.from({ length: 8 }, (_, k) => ({ x: 3 * Math.cos(k * Math.PI / 4), y: 3 * Math.sin(k * Math.PI / 4) }));
const hearRef = (seat, g) => { const l = g.map((v, k) => [k, S.dist(SPK[k], seat) / 0.343, v]).filter(e => e[2] > 0.1).sort((a, b) => a[1] - b[1]); return { first: l[0][0], late: l[l.length - 1][1] - l[0][1], tie: l.length > 1 && l[1][1] - l[0][1] < 0.01 }; };

const stage = {
  id: 'stage', title: 'capstone: a piece for a room', minutes: 40, bench: 'ir',
  blurb: 'a path, eight speakers and a week of data, with a report for three seats',
  steps: [
    {
      say: `<p>The plan: eight speakers in a circle of 3 m, number 0 straight ahead and then on to the left. People sit inside it. You will send a sound along a path, let data choose its pitch, and say
        beforehand what three seats will hear.</p>
        <p><code>ringGains(p)</code> is written: it gives point p to the two speakers next to it, with equal power.</p>`,
      task: 'Finish <code>hear(seat, gains)</code>. For every speaker with a gain over 0.1, note its number <code>k</code> and its time <code>t</code>: distance / 343 × 1000 ms. The rest of the function finds which is first and how much later the last one is.',
      code: RING8 + RINGG + cut(HEAR, '    if (g > 0.1) ms.push({ k, t: far / 343 * 1000 })', '    ms.push({ k, t: 0 })      // your turn') + HEAR_USE,
      check: check(r => {
        for (const [seat, g] of [[{ x: 0, y: -2 }, [0.9, 0.4, 0, 0, 0, 0, 0, 0]], [{ x: -2, y: 1 }, [0, 0, 0.6, 0.8, 0, 0, 0.05, 0]], [{ x: 1, y: 1 }, [0, 0, 0, 0, 0.7, 0.7, 0, 0]]]) {
          const h = get(r, 'hear', seat, g) || {}, w = hearRef(seat, g);
          if (h.first !== w.first || !S.near(num(h.late, 'late'), w.late, 0.02)) return `At ${show(seat)} with gains ${show(g)} speaker ${w.first} comes first and the last is ${f2(w.late)} ms later. You have ${show(h)}. Only speakers over 0.1 count.`;
        }
        return true;
      }),
      hints: ['Put the gain test in front: <code>if (g &gt; 0.1)</code>', '<code>ms.push({ k, t: far / 343 * 1000 })</code>'],
      solution: RING8 + RINGG + HEAR + HEAR_USE,
    },
    {
      say: `<p>The seat 2 m to the right hears a sound between speakers 0 and 1. The two arrive more than 2 ms apart, so for that seat it comes from speaker 0. In the middle it comes from in between.</p>`,
      quiz: { q: 'You can\'t give all seats the same piece. What goes in the programme or on the wall?', options: ['that every seat hears its own version, and that people may walk about or change places', 'nothing: they won\'t notice', 'the best seat, marked with a cross', 'an apology for the speakers'], answer: 0,
        why: 'You have the numbers that show it is so, so you can build on it. A slow path rewards walking. If there is one right seat, that is a piece for one person, which is also a choice.',
        wrong: { 1: 'Two friends who compare notes will.', 2: 'Fair, for one listener at a time.', 3: 'The speakers do what they should. It is the distances.' } },
    },
    {
      say: `<p>Now the piece. Everything you need from this chapter is at the top. I look at <code>seconds</code>, <code>range</code>, <code>data</code>, <code>report</code>, and
        <code>piece(t)</code>, which gives back <code>{ x, y, z, hz, gains }</code> for each moment.</p>
        <ul><li>12 to 60 seconds, 8 values or more, all inside the range, and the range has a unit</li>
        <li>an even speed along the path, to within 5 %, and inside the circle of speakers</li>
        <li>the pitch is that of the value whose turn it is, by <code>hertz(v, range)</code>, each for the same time</li>
        <li>eight gains with a power of 1 that never jump</li><li>a report from <code>hear</code> for three different seats</li></ul>`,
      task: 'This draft goes round by angle, plays the wrong pitch and uses one speaker. Make it yours: your path, your data.',
      code: RIG + `let seconds = 24
let range = { low: 0, high: 40, unit: '°C', up: 'warmer' }
let data = [12, 14, 19, 26, 31, 29, 22, 15]

function path(u) {
  let a = 2 * Math.PI * u
  return { x: 2.4 * Math.cos(a), y: 1.2 * Math.sin(a), z: 1 }
}

function piece(t) {
  let p = path(t / seconds)                    // your turn: even( )
  let hz = 220                                 // which value now?
  return { ...p, hz, gains: [1, 0, 0, 0, 0, 0, 0, 0] }
}
` + REPORT,
      check: check(r => {
        const { seconds, range, data, report, seats } = r.fns;
        if (!(seconds >= 12 && seconds <= 60)) return `<code>seconds</code> is ${show(seconds)}; I asked for 12 to 60.`;
        if (!range || !(range.high > range.low) || !range.unit) return '<code>range</code> needs low, high and a unit.';
        const d = list(data, 'data');
        if (d.length < 8) return `There are ${d.length} values; at least 8, please.`;
        const wrong = d.find(v => v < range.low || v > range.high);
        if (wrong !== undefined) return `${wrong} is outside your own range of ${range.low} to ${range.high}. Widen the range or check the value.`;
        const at = t => { const o = get(r, 'piece', t); return { ...point(o, `piece(${f1(t)})`), hz: num(o.hz, 'hz'), gains: list(o.gains, 'gains', 8) }; };
        const ps = Array.from({ length: 101 }, (_, i) => at(seconds * 0.999 * i / 100)), way = steps(ps);
        if (Math.min(...way) < 1e-4) return 'Somewhere the sound stands still. It should move all the time.';
        if (spreadOf(way) > 1.05) return `The fastest part of the path is ${f2(spreadOf(way))} times as fast as the slowest. Take points from <code>even(path, 400)</code>.`;
        const off = ps.find(p => Math.hypot(p.x, p.y) > 3);
        if (off) return `At x ${f1(off.x)}, y ${f1(off.y)} the sound is outside the speakers.`;
        for (let k = 0; k < d.length; k++) {
          const t = seconds * (k + 0.5) / d.length, f = at(t).hz, w = hertzRef(d[k], range);
          if (Math.abs(1200 * Math.log2(f / w)) > 5) return `At ${f1(t)} s it is the turn of value ${k}, ${d[k]}: ${f1(w)} Hz. You play ${f1(f)}.`;
        }
        for (let i = 0; i <= 200; i++) {
          const t = seconds * 0.99 * i / 200, a = at(t).gains, b = at(t + 0.005).gains;
          if (!S.near(power(a), 1, 0.01)) return `At ${f1(t)} s the power of the eight gains is ${f2(power(a))}; it should stay at 1.`;
          if (a.some((v, k) => Math.abs(v - b[k]) > 0.1)) return `A gain jumps at ${f1(t)} s.`;
        }
        if (new Set(ps.map(p => p.gains.indexOf(Math.max(...p.gains)))).size < 3) return 'The sound hardly leaves its speaker. Do the gains follow the path? <code>ringGains(p)</code>.';
        if (!Array.isArray(seats) || new Set(seats.map(s => s.x + ' ' + s.y)).size < 3 || !Array.isArray(report) || report.length !== seats.length) return 'I want a list <code>seats</code> with three different places, and a <code>report</code> with one line for each.';
        const fits = ps.map((_, i) => at(seconds * i / 400 * 4 * 0.999).gains);
        const good = [...fits, at(seconds / 2.2).gains].some(g => report.every((h, i) => { const w = hearRef(seats[i], g); return h && S.near(h.late, w.late, 0.4) && (w.tie || h.first === w.first); }));
        return good ? true : 'The report doesn\'t fit any moment of your piece. Make it with <code>hear(seat, piece(t).gains)</code>, the same t for all seats.';
      }),
      hints: ['<code>let points = even(path, 400)</code> once, outside of piece. Inside, <code>u = t / seconds</code> tells you which point.', 'Points 0 to 400 are 400 steps. Go between two neighbours, or the movement is a row of tiny hops.', 'The value whose turn it is: <code>data[Math.floor(u * data.length)]</code>. Hold u just under 1.', '<code>gains: ringGains(p)</code>'],
      solution: RIG + PIECE + REPORT,
    },
    {
      say: `<p>Before you take it into a real room: walk the seats with a tape measure, put the real distances in <code>speakers</code>, and run the report again. Then play one speaker at a time, quietly, and check that
        number 3 is where you think it is.</p>`,
      quiz: { q: 'In the room, the sound goes round the wrong way. What is the most likely cause?', options: ['two cables are swapped, or the numbers run to the right in the room and to the left in your code', 'the speed of sound is different there', 'the data is upside down', 'the path is too fast'], answer: 0,
        why: 'Nearly always numbering. One noise burst for each speaker in turn finds it within a minute, before the audience does.',
        wrong: { 1: 'A few degrees change it by about one percent.', 2: 'That would turn the pitch round. It has no say in the path.', 3: 'Fast is still the right way round.' } },
    },
  ],
  outro: 'A plan, a score, data with a legend and a report. That is a piece you can send to somebody with a room.',
};

export const stageLessons = [path, faders, honest, stage];
