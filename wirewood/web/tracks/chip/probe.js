// probe.js: how the deep chapter's checks try a wren program on numbers the learner didn't type. No DOM.
//
//   poke(r, { x: 200, y: [44, 1] })   put other bytes at those labels, run again -> a run, or { lost: 'x' }
//   words(prints)                     pairs of printed bytes, high one first, as 16-bit numbers
//   steps16(r, 'phase', timer)        run with the timer shifted by 0..timer-1 cycles; every amount the 16-bit
//                                     number at `phase` moved by between two interrupts, with how often
import { run, Wren } from './wren.js';

export const pair = v => [v & 255, v >> 8];                       // low byte first, as wren's lessons keep it

export function poke(r, values, opts = {}) {
  const mem = Uint8Array.from(r.bytes);
  for (const [name, v] of Object.entries(values)) {
    const at = r.at(name);
    if (at === undefined) return { lost: name, prints: [], samples: [], text: '' };
    [].concat(v).forEach((b, i) => { mem[(at + i) & 255] = b & 255; });
  }
  return run(mem, Object.assign({ seconds: 3, maxCycles: 400000 }, opts));
}
export const lost = name => `I test your code by changing the number at <code>${name}:</code>, and that label is gone. Keep it in the program.`;

export const words = p => { const out = []; for (let i = 0; i + 1 < p.length; i += 2) out.push(p[i] * 256 + p[i + 1]); return out; };

/** the torn read, made visible: the same program with the interrupt landing on every possible cycle */
export function steps16(r, name, cycles = 30000) {
  const at = r.at(name);
  if (at === undefined) return null;
  const seen = new Map();
  for (let shift = 0; shift < 125; shift++) {
    const w = new Wren(r.bytes);
    let last = -1, shifted = false, before = 0;
    while (w.cycles < cycles) {
      const inside = w.inIsr;
      if (!w.step()) break;
      if (w.timer && !shifted) { shifted = true; w.timerNext += shift; }
      if (inside && !w.inIsr) {                                    // an interrupt has just finished
        const now = w.mem[at] + 256 * w.mem[(at + 1) & 255];
        if (last >= 0) { const d = (now - before) & 0xffff; seen.set(d, (seen.get(d) || 0) + 1); }
        before = now; last = 1;
      }
    }
  }
  return seen;
}
