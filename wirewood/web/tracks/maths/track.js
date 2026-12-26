// maths: arrows, slopes and chance, from school level to what a machine learning engineer has to know cold.
//   math.js   the maths behind the figures (no page: node tests it)      figs.js   the figures you drag
//   lib.js    what the checks share                                      lessons-*.js, puzzles.js
import { pythonBench } from '../../core/benches/python.js';
import { playBench } from './figs.js';
import * as M from './math.js';
import read from './lessons-read.js';
import arrows from './lessons-arrows.js';
import space from './lessons-space.js';
import slopes from './lessons-slopes.js';
import chance, { puzzles } from './lessons-chance.js';

export default {
  id: 'maths', name: 'maths', tagline: 'arrows, slopes and chance, by hand and then fast', glyph: 'Σ', color: '#d8c98f', ink: '#1a170d', order: 12, hp: 10,
  lang: 'python', css: 'tracks/maths/style.css',
  about: `<p>The maths that sound, statistics and machine learning keep using, from school level up. You drag an arrow or a slope until you see
    what it does, then write it yourself in a few lines of Python, and check it against the fast way.</p>
    <p>Four parts: reading the signs, arrows and the grids that move them, slopes, and chance. Everything later that says
    "gradient", "eigenvector" or "cross-entropy" leans on a lesson here.</p>`,
  benches: { python: pythonBench({ seconds: 15 }), play: playBench() },
  lessons: [...read, ...arrows, ...space, ...slopes, ...chance],
  puzzles,
  playground: { bench: 'python', lang: 'python', file: 'sketch.py', starter: 'import math, show\n\nxs = [k / 20 for k in range(-80, 81)]\nys = [math.sin(x) * math.exp(-x * x / 8) for x in xs]\nshow.plot(xs, ys, title="change me")\n', about: 'A sheet of squared paper that can calculate. <code>import show</code> draws.' },
  links: [['Python: the math module', 'https://docs.python.org/3/library/math.html'], ['Python: the statistics module', 'https://docs.python.org/3/library/statistics.html'], ['NumPy: linear algebra', 'https://numpy.org/doc/stable/reference/routines.linalg.html']],
  tests: [{ name: 'the pure maths agrees with itself', run: async () => Math.abs(M.below(1.96) - 0.975) < 1e-4 || 'the bell is off' }],
};
