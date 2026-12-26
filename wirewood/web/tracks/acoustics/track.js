// acoustics: sound in air and in rooms, from one push to the check of a listening room.
//   air.js the reference maths · run.js runs your JavaScript · bench.js + pics.js what you see · checks.js shared checks
//   lessons-air.js, lessons-rooms.js, lessons-deep.js, lessons-check.js, puzzles.js
import { airBench } from './bench.js';
import { airLessons } from './lessons-air.js';
import { roomLessons } from './lessons-rooms.js';
import { deepLessons } from './lessons-deep.js';
import { checkLessons } from './lessons-check.js';
import { puzzles } from './puzzles.js';
import { runAir } from './run.js';
import * as A from './air.js';

export default {
  id: 'acoustics', name: 'acoustics', tagline: 'waves, rooms, directivity, arrays', glyph: '))|', color: '#a9c3e6', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/acoustics/style.css',
  about: `<p>What sound does between a loudspeaker and an ear. You start with one push of air and end with a room full of people: is it loud enough at the back, can they follow the words, will the bass be there, and is it safe?</p>
    <p>You write short JavaScript that computes it, next to pictures that move. The machines themselves come right after, in <b>speakers</b>, and placing sounds around a listener is in <b>space</b>.</p>`,
  lessons: [...airLessons, ...roomLessons, ...deepLessons, ...checkLessons],
  puzzles,
  benches: { air: airBench },
  playground: { bench: 'air', lang: 'js', file: 'air.js',
    about: `<p>Your own sound lab. Print with <code>print</code>. Draw with <code>chart(title, x, y)</code>, <code>plot(x, y, name)</code>, <code>bars(names, values, title)</code>, <code>polar(degrees, dB, name)</code>, <code>map(rows, title)</code> and <code>show(p, W)</code>, one frame of a film for each call.</p>
      <p><code>measure(x)</code> sends a list through the hidden hall at <code>SR</code> samples per second. <code>fft</code>, <code>ifft</code> and <code>J1</code> are there too.</p>
      <p>The starter is a ripple tank with a wall that has two doors. Move them, close one, or change the note.</p>`,
    starter: `// a ripple tank: a wall with two doors
let W = 100, H = 60, wallAt = 40
let doors = [[18, 23], [37, 42]]      // from row, to row
let turn = 0.09                       // waves per step

let open = (x, y) => x >= 0 && y >= 0 && x < W && y < H &&
  (x != wallAt || doors.some(d => y >= d[0] && y < d[1]))
let p = Array(W * H).fill(0), old = p.slice()
for (let n = 0; n < 260; n++) {
  let q = Array(W * H).fill(0)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!open(x, y)) continue
      let i = y * W + x, now = p[i], sum = 0
      sum += open(x - 1, y) ? p[i - 1] : now
      sum += open(x + 1, y) ? p[i + 1] : now
      sum += open(x, y - 1) ? p[i - W] : now
      sum += open(x, y + 1) ? p[i + W] : now
      q[i] = 2 * now - old[i] + 0.45 * (sum - 4 * now)
    }
  q[30 * W + 10] = Math.sin(2 * Math.PI * turn * n)
  old = p
  p = q
  if (n % 4 == 0) show(p, W)
}
` },
  tests: [
    { name: 'the bench runs code and lends its words', run: async () => {
      const r = runAir('function twice(v) { return 2 * v }\nprint(twice(4), measure([1, 0, 0]).length > 100)');
      return r.ok && r.output.trim() === '8 true' && r.call('twice', 3).value === 6 ? true : JSON.stringify([r.output, r.error]);
    } },
    { name: 'the T20 lesson reads its own one second hall', run: async () => {
      const s = checkLessons.find(l => l.id === 'sweep').steps[4], T = parseFloat((runAir(s.solution).output || '').split('=')[1]);
      return Math.abs(T - 1) < 0.1 ? true : `it reads ${T} s`;
    } },
    { name: 'the sweep finds the echoes of the hidden hall', run: async () => {
      const r = runAir(checkLessons.find(l => l.id === 'sweep').steps[1].solution), h = r.ok ? r.vars.h : [];
      const near = (i, v) => Math.abs(h[i] / h[80] - v) < 0.15; return near(128, 0.6) && near(176, -0.4) ? true : r.error || `${h[80]}, ${h[128]}, ${h[176]}`;
    } },
    { name: 'a cone, a row and a cardioid pair behave', run: async () =>
      Math.abs(A.piston(2.215, 90) - 0.5) < 1e-3 && Math.abs(A.rowGain(1000, 0.1, A.steer(8, 0.1, 30), 30) - 1) < 1e-9 && A.gradient(60, 1, 1 / A.C, 180) < 1e-9 },
  ],
  links: [
    ['Dan Russell: acoustics and vibration, animated (Penn State)', 'https://www.acs.psu.edu/drussell/demos.html'],
    ['amroc: a room mode calculator you can click through', 'https://amcoustics.com/tools/amroc'],
    ['Paul Falstad: ripple tank', 'https://www.falstad.com/ripple/'],
    ['Eberhard Sengpiel: calculators for sound', 'https://sengpielaudio.com/Calculations03.htm'],
    ['Earl Geddes: papers on directivity and small rooms', 'http://www.gedlee.com/Papers/papers.aspx'],
    ['Cowan Audio: a listening room worked through, dipoles, panels', 'https://www.cowanaudio.com/'],
    ['rstaudio: home-made active bass absorbers and diffusers', 'https://www.rstaudio.de/en/'],
    ['Acoustilog: Alan Fierstein on rooms, clubs and noise', 'https://www.acoustilog.com/'],
    ['NIOSH: noise and hearing loss', 'https://www.cdc.gov/niosh/noise/'],
    ['WHO: making listening safe', 'https://www.who.int/activities/making-listening-safe'],
    ['R. Murray Schafer: A Sound Education, 100 exercises in listening', 'https://monoskop.org/R._Murray_Schafer'],
  ],
};
