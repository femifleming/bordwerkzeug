// work: the last stop. Showing what you can do, interviews, and applying.
//   lib.js  the step helpers      lessons-show.js, lessons-interviews.js, lessons-apply.js (and the puzzles)
import { pythonBench } from '../../core/benches/python.js';
import show from './lessons-show.js';
import interviews from './lessons-interviews.js';
import apply, { puzzles } from './lessons-apply.js';

export default {
  id: 'work', name: 'work', tagline: 'show it, talk it through, apply', glyph: '→', color: '#c9d3a0', ink: '#1b1f10', order: 40, hp: 10,
  lang: 'python',
  about: `<p>Getting the job, after learning the craft: a portfolio with evidence, a resume, coding and design and behavioural
    interviews, and a way to keep track of applications. You practise by writing small programs, several of which check your own text.</p>
    <p>Nothing here promises that anyone will hire you. Company facts carry a date; check the source.</p>`,
  benches: { python: pythonBench({ seconds: 10 }) },
  lessons: [...show, ...interviews, ...apply],
  puzzles,
  playground: { bench: 'python', lang: 'python', file: 'sketch.py', starter: 'story = """\nWrite a story here, then count it.\n"""\nprint(len(story.split()), "words")\n' },
  links: [['Anthropic: careers', 'https://www.anthropic.com/careers'], ['Anthropic: candidate AI guidance', 'https://www.anthropic.com/candidate-ai-guidance'], ['Anthropic: research', 'https://www.anthropic.com/research'], ['Python: sqlite3', 'https://docs.python.org/3/library/sqlite3.html'], ['Python: collections', 'https://docs.python.org/3/library/collections.html']],
  tests: [{ name: 'every lesson id is used once', run: async () => new Set([...show, ...interviews, ...apply].map(l => l.id)).size === show.length + interviews.length + apply.length || 'two lessons share an id' }],
};
