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

export default {
  id: 'maths', name: 'maths', tagline: 'arrows, slopes and chance, by hand and then fast', glyph: 'Σ', color: '#d8c98f', ink: '#1a170d', order: 12, hp: 10,
  lang: 'python', css: 'tracks/maths/style.css',
  about: `<p>x</p>`,
  benches: { python: pythonBench({ seconds: 15 }), play: playBench() },
  lessons: [...read, ...arrows, ...space, ...slopes],
  tests: [{ name: 'the pure maths agrees with itself', run: async () => Math.abs(M.below(1.96) - 0.975) < 1e-4 || 'the bell is off' }],
};
