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
import { choosing, trusting, puzzles } from './lessons-choices.js';

export default {
  id: 'algo', name: 'algorithms', tagline: 'methods you can watch, count and trust', glyph: '≤', color: '#e0b46c', ink: '#1a1206', order: 7, hp: 10,
  lang: 'python',
  about: `<p>How to solve a problem you haven't seen, know how much work your answer does, and trust it. You watch lists, trees and graphs being worked
    on, and write every method yourself.</p><p>Then the part most courses skip: tests that would notice a mistake, and a way of finding bugs that doesn't rely on luck.</p>`,
  benches: { python: pythonBench() },
  lessons: [...containers, ...treesAndHeaps, ...searching, ...maps, ...choosing, ...trusting],
  puzzles,
  playground: { bench: 'python', lang: 'python', file: 'try.py', starter: 'import show\n\nxs = [5, 2, 9, 1]\nwith show.film("sorting by hand") as f:\n    pass\nshow.bars(sorted(xs), title="in order")\n', about: 'Room to try a method. <code>import show</code> draws lists, trees and graphs.' },
  links: [['Python: heapq', 'https://docs.python.org/3/library/heapq.html'], ['Python: bisect', 'https://docs.python.org/3/library/bisect.html'], ['Python wiki: time complexity', 'https://wiki.python.org/moin/TimeComplexity'], ['pytest', 'https://docs.pytest.org/'], ['Hypothesis', 'https://hypothesis.readthedocs.io/']],
  tests: [],
};
