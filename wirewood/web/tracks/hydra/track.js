// hydra: live-coded pictures, in the language of hydra.ojack.xyz, on an engine of our own.
//   glsl.js     a small part of GLSL, turned into JavaScript, so a picture can be worked out without a graphics card
//   fns.js      the functions a sketch may use, written from the documentation
//   engine.js   runs a sketch; measure.js and see.js look at its pictures; sound.js is a pretend microphone; bench.js the screen
import { hydraBench } from './bench.js';
import { HYDRA_LANG } from './see.js';
import FIRST from './lessons-first.js';

export default {
  id: 'hydra', name: 'hydra', tagline: 'live visuals from a chain of functions', glyph: '~~', color: '#9fd8c8', ink: '#14120e', order: 14, hp: 10,
  css: 'tracks/hydra/style.css',
  about: '',
  languages: { hydra: HYDRA_LANG }, benches: { hydra: hydraBench },
  lessons: [...FIRST],
  puzzles: [],
};
