// evals: trustworthy data, honest scores, and safety work done defensively. Every model here is pretend or a toy.
//   lessons-data.js, lessons-measure.js, lessons-safe.js   extras.js  puzzles, playground
import { pythonBench } from '../../core/benches/python.js';
import data from './lessons-data.js';
import measure from './lessons-measure.js';
import safe from './lessons-safe.js';
import { puzzles, playground } from './extras.js';

export default {
  id: 'evals', name: 'evals', tagline: 'is it good, is it safe, and how do you know', glyph: '±', color: '#d6c58a', ink: '#221d0a', order: 41, hp: 10,
  lang: 'python',
  about: `<p>Clean data, fair graders, intervals and tests that tell luck from change, then safeguards, abuse detection, a look inside
    networks and red teaming of your own system. It ends with an eval harness that writes a report.</p>`,
  benches: { python: pythonBench({ seconds: 15 }) },
  lessons: [...data, ...measure, ...safe],
  puzzles,
  playground,
  links: [
    ['Claude: define success and build evaluations', 'https://platform.claude.com/docs/en/test-and-evaluate/develop-tests'],
    ['NIST/SEMATECH e-handbook of statistical methods', 'https://www.itl.nist.gov/div898/handbook/'],
    ['SciPy: bootstrap', 'https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.bootstrap.html'],
    ['PyTorch tutorials', 'https://pytorch.org/tutorials/'],
    ['NIST AI Risk Management Framework', 'https://www.nist.gov/itl/ai-risk-management-framework'],
    ['OWASP: top ten for LLM applications', 'https://owasp.org/www-project-top-10-for-large-language-model-applications/'],
  ],
  tests: [{ name: 'eleven lessons, ids unique', run: async () => new Set([...data, ...measure, ...safe].map(l => l.id)).size === 11 || 'ids repeat or a lesson is missing' }],
};
