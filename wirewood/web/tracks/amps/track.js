import { ampBench, dialBench } from './bench.js';
import { one } from './lessons-1.js';
import { two } from './lessons-2.js';

export default {
  id: 'amps', name: 'amps', tagline: 'amplifiers: transistors, tubes, every class', glyph: '|>', color: '#e0b070', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/amps/style.css',
  about: '',
  benches: { amp: ampBench, dial: dialBench },
  lessons: [...one, ...two],
  puzzles: [],
};
