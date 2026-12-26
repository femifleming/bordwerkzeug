import { ampBench, dialBench } from './bench.js';
import { one } from './lessons-1.js';
import { two } from './lessons-2.js';
import { three } from './lessons-3.js';
import { four, puzzles, playground, tests } from './lessons-4.js';

export default {
  id: 'amps', name: 'amps', tagline: 'amplifiers: transistors, tubes, every class', glyph: '|>', color: '#e0b070', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/amps/style.css',
  about: 'How amplifiers work, from volts and amps to a complete design: transistor output stages, tubes and their transformers, feedback, class D, noise, specifications and repair. Everything is simulated, checked against data sheets, and safe. Real tube and mains-powered amplifiers are not: they need someone experienced beside you.',
  links: [
    ['Elliott Sound Products: articles and projects', 'https://sound-au.com/'],
    ['Norman Koren: tube models', 'https://www.normankoren.com/Audio/Tubemodspice_article.html'],
    ['Texas Instruments: LM3886 data sheet', 'https://www.ti.com/product/LM3886'],
    ['Frank Philipse: tube data sheets', 'https://frank.pocnet.net/'],
  ],
  benches: { amp: ampBench, dial: dialBench },
  lessons: [...one, ...two, ...three, ...four],
  puzzles, playground, tests,
};
