// algo: algorithms, data structures, testing and debugging, in plain Python that you can watch working.
//
//   kit.js                 Python in template strings, and the checks (they ask the learner's program questions)
//   files.js               the Python files lent to steps: watch.py films a list, calls.py a recursion, ...
//   lessons-*.js           the lessons, by topic
import { pythonBench } from '../../core/benches/python.js';
import { containers } from './lessons-containers.js';
import { treesAndHeaps } from './lessons-trees.js';
import { searching } from './lessons-search.js';
import { maps } from './lessons-maps.js';

export default {
  id: 'algo', name: 'algorithms', tagline: 'methods you can watch, count and trust', glyph: '≤', color: '#e0b46c', ink: '#1a1206', order: 7, hp: 10,
  lang: 'python',
  about: '',
  benches: { python: pythonBench() },
  lessons: [...containers, ...treesAndHeaps, ...searching, ...maps],
  puzzles: [], links: [], tests: [],
};
