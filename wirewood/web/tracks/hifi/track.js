// hifi: the chain and the judgement. Drivers and boxes are taught in speakers, circuits in amps, rooms in acoustics.
//   kit.js            short ways to write steps
//   lessons-*.js      the lessons: chain and sources are chapter 1, the rest is going deep
// The benches are borrowed: calc and knobs from speakers, lab (sound) from spectra.
import { calcBench, labBench as knobsBench } from '../speakers/bench.js';
import { labBench } from '../spectra/bench.js';
import { fidelity, levels, gain, bridge, cables } from './lessons-chain.js';
import { records, digital } from './lessons-sources.js';
import { setup, phono, dacs } from './lessons-deep1.js';
import { headphones, match, room, listening } from './lessons-deep2.js';
import { claims, places, used, system } from './lessons-deep3.js';
import { puzzles, playground } from './puzzles.js';
import { judge, briefs } from './judge.js';
import { runCalc } from '../speakers/calc.js';

export default {
  id: 'hifi', name: 'hifi', tagline: 'the whole chain, from the source to your ears', glyph: '=o=', color: '#c9b8a0', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/hifi/style.css',
  about: `<p>A record, a file or a tape goes in at one end, and somewhere in a room a person listens. This module follows the signal through
    every box between them, in numbers you work out yourself.</p>
    <p>The first chapter builds the chain from nothing: levels, gain, cables, the groove, the bits. The second goes deep: setting up a
    turntable, designing a phono stage, jitter, headphones, power budgets, rooms and subwoofers, and how to listen so that you can
    trust what you hear. At the end you specify a whole system and defend it.</p>
    <p>Every product in it is made up, and prices are points. No brands are recommended.</p>`,
  benches: { calc: calcBench, knobs: knobsBench, lab: labBench },
  lessons: [fidelity, levels, gain, bridge, cables, records, digital, setup, phono, dacs,
    headphones, match, room, listening, claims, places, used, system],
  puzzles, playground,
  tests: [
    { name: 'the judge takes a system that fits and names what does not', run: async () => {
      const good = { speaker: 'plover', amp: 'forty', sub: 'none', table: 'middle', cartridge: 'finch', stage: 'plain' };
      return judge(good, briefs.home) === true && /3.2|A\./.test(judge({ ...good, speaker: 'heron' }, briefs.home)) || 'the judge is wrong';
    } },
    { name: 'the playground runs', run: async () => { const r = runCalc(playground.code); return r.ok && r.plots.length === 1 || r.error; } },
  ],
  links: [
    ['Rod Elliott: Elliott Sound Products, articles on audio electronics', 'https://sound-au.com/'],
    ['Lansing Heritage: old JBL and Altec catalogues and drawings', 'https://www.audioheritage.org/'],
    ['ITU-R BS.1116: listening tests for small impairments', 'https://www.itu.int/rec/R-REC-BS.1116/en'],
    ['NIOSH: noise and hearing loss', 'https://www.cdc.gov/niosh/noise/'],
    ['WHO: making listening safe', 'https://www.who.int/activities/making-listening-safe'],
    ['Floyd Toole: Sound Reproduction (book)', 'https://www.routledge.com/search?kw=toole+sound+reproduction'],
    ['Further reading: Douglas Self, Small Signal Audio Design (book)', 'https://www.routledge.com/search?kw=small+signal+audio+design'],
  ],
};
