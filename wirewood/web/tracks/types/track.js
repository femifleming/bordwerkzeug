import { typescriptBench } from '../../core/benches/typescript.js';
import language1 from './lessons-language-1.js';
import language2 from './lessons-language-2.js';
import work1 from './lessons-work-1.js';
import work2 from './lessons-work-2.js';
import work3 from './lessons-work-3.js';
import tests from './tests.js';

export default {
  id: 'types', name: 'typescript', tagline: 'JavaScript with a second pair of eyes', glyph: ':', color: '#7fb2e5', ink: '#0d0d0d', order: 6, hp: 10, lang: 'ts',
  benches: { ts: typescriptBench() },
  lessons: [...language1, ...language2, ...work1, ...work2, ...work3].map(l => ({ bench: 'ts', lang: 'ts', ...l })),
  tests,
};
