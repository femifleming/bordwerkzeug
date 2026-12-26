// acoustics: sound in air and in rooms, from one push to the check of a listening room.
//   air.js the reference maths · run.js runs your JavaScript · bench.js + pics.js what you see · checks.js shared checks
//   lessons-air.js, lessons-rooms.js, lessons-deep.js, puzzles.js
import { airBench } from './bench.js';
import { airLessons } from './lessons-air.js';
import { roomLessons } from './lessons-rooms.js';
import { deepLessons } from './lessons-deep.js';

export default {
  id: 'acoustics', name: 'acoustics', tagline: 'waves, rooms, directivity, arrays', glyph: '))|', color: '#a9c3e6', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/acoustics/style.css',
  about: `<p>What sound does between a loudspeaker and an ear. You start with one push of air and end with a room full of people: is it loud enough at the back, can they follow the words, will the bass be there, and is it safe?</p>
    <p>You write short JavaScript that computes it, next to pictures that move. The machines themselves come right after, in <b>speakers</b>, and placing sounds around a listener is in <b>space</b>.</p>`,
  lessons: [...airLessons, ...roomLessons, ...deepLessons],
  benches: { air: airBench },
};
