import { basics } from './lessons-basics.js';
import { boxes } from './lessons-boxes.js';
import { deep } from './lessons-deep.js';
import { hornLessons, hornPuzzles } from './lessons-horns.js';
import { calcBench, labBench } from './bench.js';

export default {
  id: 'speakers', name: 'speakers', tagline: 'drivers, boxes, crossovers, horns', glyph: '[o]', color: '#d99a84', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/speakers/style.css',
  about: '<p>How a loudspeaker works, and how to design, build and measure one: the motor, the box, the crossover, the room it plays in.</p>',
  benches: { calc: calcBench, lab: labBench },
  lessons: [...basics, ...boxes, ...deep, ...hornLessons],
  puzzles: [...hornPuzzles],
};
