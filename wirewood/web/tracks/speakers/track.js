import { basics } from './lessons-basics.js';
import { boxes } from './lessons-boxes.js';
import { deep } from './lessons-deep.js';
import { hornTypes } from './lessons-horntypes.js';
import { multiLessons } from './lessons-multi.js';
import { hornLessons, hornPuzzles } from './lessons-horns.js';
import { puzzles } from './puzzles.js';
import { runCalc } from './calc.js';
import { labState } from './labs.js';
import { js } from './kit.js';
import { calcBench, labBench } from './bench.js';

export default {
  id: 'speakers', name: 'speakers', tagline: 'drivers, boxes, crossovers, horns', glyph: '[o]', color: '#d99a84', ink: '#14120e', order: 14, hp: 10,
  lang: 'js', css: 'tracks/speakers/style.css',
  about: '<p>How a loudspeaker works, and how to design, build and measure one: the motor, the box, the crossover, the room it plays in.</p><p>You write small programs and move sliders over a model of a driver in its box. All drivers here are invented, with believable numbers, so nothing in these lessons is a data sheet to buy from. Come here after circuits and acoustics. Amplifiers and listening have modules of their own.</p>',
  benches: { calc: calcBench, lab: labBench },
  lessons: [...basics, ...boxes, ...deep, ...hornTypes, ...multiLessons, ...hornLessons],
  puzzles: [...puzzles, ...hornPuzzles],
  playground: { bench: 'calc', lang: 'js', file: 'box.js',
    about: `<p>A drawing board for speakers. <code>print</code> writes, <code>plot(title, fn, from, to)</code> draws a function of frequency; give it <code>{ name: fn }</code> for several lines.</p>
      <p>There are <code>C</code>, <code>RHO</code>, <code>drivers</code> (<code>wren</code>, <code>finch</code>, <code>crane</code>, <code>goose</code>), <code>freqs</code>, and <code>add</code>, <code>sub</code>, <code>mul</code>, <code>div</code>, <code>mag</code>, <code>arg</code>, <code>db</code> and <code>turn</code> for numbers with a phase.</p>
      <p>The starter puts one driver in three closed boxes. Change the driver, or the litres.</p>`,
    starter: js`
const d = drivers.wren
const qts = d.qes * d.qms / (d.qes + d.qms)

// a closed box: the spring gets stiffer, fs and Q rise
function level(litres) {
  const k = Math.sqrt(1 + d.vas * 1000 / litres)
  const fc = d.fs * k, q = qts * k
  print(litres, 'L: fc', fc, 'Hz, Qtc', q)
  return f => {
    const r = f / fc
    return db(mag(div([-r * r, 0], [1 - r * r, r / q])))
  }
}

plot('level, dB', {
  '6 litres': level(6),
  '12 litres': level(12),
  '30 litres': level(30),
}, 20, 500)
` },
  tests: [
    { name: 'the bench runs code and lends its words', run: async () => { const r = runCalc('print(mag([3, 4]), db(10))\nplot("x", f => f)'); return r.ok && r.output === '5 20' && r.plots.length === 1 ? true : r.error || r.output; } },
    { name: 'a closed wren box at Qtc 0.71 ends at 70 Hz', run: async () => { const s = labState({ model: 'sealed', at: { vb: 11.6, watts: 1 } }); return Math.abs(s.qtc - 0.707) < 0.01 && Math.abs(s.f3 - 70) < 1 ? true : `${s.qtc}, ${s.f3}`; } },
  ],
  links: [
    ['Cowan Audio: loudspeakers and rooms by William Cowan, with measurements', 'https://www.cowanaudio.com/'],
    ['Elliott Sound Products: articles by Rod Elliott on crossovers, boxes and safety', 'https://sound-au.com/'],
    ['Linkwitz Lab: Siegfried Linkwitz on crossovers and open baffles', 'https://www.linkwitzlab.com/'],
    ['Audio Engineering Society: the library with the papers of Thiele, Small and Keele', 'https://www.aes.org/e-lib/'],
    ['VituixCAD: free design program for Windows, by Kimmo Saunisto', 'https://kimmosaunisto.net/'],
    ['Room EQ Wizard: free measuring program', 'https://www.roomeqwizard.com/'],
    ['Exponential horn calculator, in the browser', 'https://www.cmuse.org/?p=71679'],
    ['Hornresp: free horn simulator for Windows, by David McBean', 'http://www.hornresp.net/'],
    ['Synergy Calc: a spreadsheet for flat-sided and multi-entry horns, by Bill Waslo', 'https://libinst.com/SynergyCalc/'],
    ['Ath: waveguides and round horns, by Marcel Batík', 'https://at-horns.eu/'],
    ['An introduction to horn theory, by Björn Kolbrek (PDF)', 'https://www.grc.com/acoustics/an-introduction-to-horn-theory.pdf'],
    ['Acoustilog: Alan Fierstein on rooms, clubs and noise', 'https://www.acoustilog.com/'],
    ['NIOSH: noise and hearing loss', 'https://www.cdc.gov/niosh/noise/'],
  ],
};
