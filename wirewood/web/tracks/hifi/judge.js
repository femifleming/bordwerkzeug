// The made-up shop of the capstone and its judge. Pure. Points are points, not money.
export const shop = {
  speakers: {
    lark: { points: 350, level: 84, lowest: 6, highest: 24, from: 60 }, plover: { points: 600, level: 88, lowest: 6.1, highest: 30, from: 38 },
    heron: { points: 900, level: 90, lowest: 3.2, highest: 20, from: 45 }, crane: { points: 1500, level: 97, lowest: 5.5, highest: 40, from: 50 },
  },
  amps: { ten: { points: 700, watts: 10, amps: 2.5, out: 2 }, forty: { points: 300, watts: 40, amps: 6, out: 0.1 }, hundred: { points: 650, watts: 100, amps: 14, out: 0.05 } },
  subs: { none: { points: 0, from: 999 }, mole: { points: 400, from: 25 } },
  tables: { light: { points: 450, arm: 7 }, middle: { points: 500, arm: 12 }, heavy: { points: 650, arm: 25 } },
  cartridges: { finch: { points: 150, mV: 5, grams: 6, cu: 15 }, wren: { points: 200, mV: 4, grams: 5, cu: 35 }, owl: { points: 400, mV: 0.3, grams: 8, cu: 10 } },
  stages: { plain: { points: 100, gain: 40 }, both: { points: 250, gain: 60 } },
};
export const briefs = { home: { budget: 2200, metres: 3, peak: 96, from: 40 }, bar: { budget: 3400, metres: 8, peak: 100, from: 40 } };
const log = Math.log10, KEYS = { speaker: 'speakers', amp: 'amps', sub: 'subs', table: 'tables', cartridge: 'cartridges', stage: 'stages' };
/** every number of a system; levels are at 2.83 V, watts into 8 ohm, a pair of speakers outdoors */
export function numbers(pick, b) {
  const p = Object.fromEntries(Object.entries(KEYS).map(([k, s]) => [k, shop[s][pick[k]]])), v = Math.sqrt(p.amp.watts * 8), part = z => z / (z + p.amp.out);
  return { points: Object.values(p).reduce((a, q) => a + q.points, 0), peak: p.speaker.level + 20 * log(v / Math.sqrt(8)) - 20 * log(b.metres) + 3, current: v * Math.SQRT2 / p.speaker.lowest, limit: p.amp.amps,
    wobble: 20 * log(part(p.speaker.highest) / part(p.speaker.lowest)), from: Math.min(p.speaker.from, p.sub.from), arm: 159.155 / Math.sqrt((p.table.arm + p.cartridge.grams) * p.cartridge.cu), volts: p.cartridge.mV / 1000 * 10 ** (p.stage.gain / 20) };
}
export function judge(pick, b) {
  if (!pick || typeof pick !== 'object') return '<code>pick</code> should be a list of names between { }.';
  for (const [k, s] of Object.entries(KEYS)) if (!Object.hasOwn(shop[s], pick[k])) return `The shop has no ${k} called "${String(pick[k]).replace(/</g, '&lt;')}". It has ${Object.keys(shop[s]).join(', ')}.`;
  const n = numbers(pick, b), one = x => x.toFixed(1);
  if (n.peak < b.peak) return `Peaks reach ${one(n.peak)} dB in the chair, the brief asks for ${b.peak}. More sensitivity or more watts.`;
  if (n.current > n.limit) return `At its lowest impedance the speaker pulls ${one(n.current)} A. This amplifier stops at ${n.limit}.`;
  if (n.wobble > 1) return `The output resistance of this amplifier bends the response of this speaker by ${one(n.wobble)} dB. The brief allows 1.`;
  if (n.from > b.from) return `The bass stops at ${n.from} Hz, the brief asks for ${b.from}. A sub, or another speaker.`;
  if (n.arm < 8 || n.arm > 12) return `Arm and cartridge swing at ${one(n.arm)} Hz. Stay between 8 and 12.`;
  if (n.volts < 0.2 || n.volts > 2) return `The phono stage gives ${n.volts.toFixed(2)} V. Aim for 0.2 to 2.`;
  if (n.points > b.budget) return `Everything fits, but it costs ${n.points} points. The budget is ${b.budget}.`;
  return true;
}
