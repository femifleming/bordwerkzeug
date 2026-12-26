// hydra: live-coded pictures, in the language of hydra.ojack.xyz, on an engine of our own.
//   glsl.js     a small part of GLSL, turned into JavaScript, so a picture can be worked out without a graphics card
//   fns.js      the functions a sketch may use, written from the documentation
//   engine.js   runs a sketch; measure.js and see.js look at its pictures; sound.js is a pretend microphone; bench.js the screen
import { hydraBench } from './bench.js';
import { HYDRA_LANG } from './see.js';
import FIRST from './lessons-first.js';
import MIX from './lessons-mix.js';
import DEEP from './lessons-deep.js';
import STAGE from './lessons-stage.js';
import { puzzles, playground, tests } from './puzzles.js';

export default {
  id: 'hydra', name: 'hydra', tagline: 'live visuals from a chain of functions', glyph: '~~', color: '#9fd8c8', ink: '#14120e', order: 14, hp: 10,
  css: 'tracks/hydra/style.css',
  about: `<p>Pictures made live, in the language of Hydra by Olivia Jack. The screen here runs on a small engine of our own. What you write also works in the real one, with a few differences:</p>
    <p>noise and voronoi have other hills and cells. The microphone is a pretend one, and a camera shows a test card. The bench holds a picture still when it flashes more than three times in a second; the real hydra doesn't.</p>`,
  languages: { hydra: HYDRA_LANG }, benches: { hydra: hydraBench },
  lessons: [...FIRST, ...MIX, ...DEEP, ...STAGE],
  puzzles, playground, tests,
  links: [['hydra, the real one', 'https://hydra.ojack.xyz/'], ['hydra documentation', 'https://hydra.ojack.xyz/docs/'],
    ['three flashes or below (WCAG)', 'https://www.w3.org/WAI/WCAG21/Understanding/three-flashes-or-below-threshold.html']],
};
