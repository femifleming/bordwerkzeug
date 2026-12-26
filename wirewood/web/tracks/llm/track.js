// llm: language models from counting letters to a transformer you trained.
import { pythonBench } from '../../core/benches/python.js';
import count from './lessons-count.js';
import attn from './lessons-attn.js';
import grow from './lessons-grow.js';
import use from './lessons-use.js';
import { TORCH } from './kit.js';
import { puzzles, playground, links, tests } from './extras.js';

export default {
  id: 'llm', name: 'language models', tagline: 'from counting letters to a transformer you trained', glyph: '¶', color: '#c9a7d8', ink: '#1a0f20', order: 33, hp: 12,
  lang: 'python',
  about: `<p>A language model guesses what comes next. You build one by counting, then give it tokens and attention, train a
    tiny GPT on a page of text, teach it something new with LoRA, and measure whether that worked. Everything runs on your own processor.</p>`,
  benches: { python: pythonBench({ seconds: 15 }), gpt: pythonBench(TORCH) },
  lessons: [...count, ...attn, ...grow, ...use],
  puzzles, playground, links, tests,
};
