// Chapter 2, the judgement: claims, places, used gear, and the capstone.
import * as D from '../spectra/dsp.js';
import * as P from '../spectra/deep.js';
import { calc, lab, quiz, read, dB } from './kit.js';
import { shop, briefs, judge } from './judge.js';
const table = (title, columns, rows) => ({ kind: 'table', title, columns, rows });

export const claims = {
  id: 'claims', title: 'claims, sorted', minutes: 22, bench: 'calc', lang: 'js',
  blurb: 'what is measured, what could be, what nobody has shown, and how to find out politely',
  steps: [
    read(`<p>Hi-fi is full of statements, and many come from people who listen with care. A statement can be wrong while the listener is honest: what we hear is mixed with what we expect, in everybody.</p>
      <p>Sort a claim by two questions. Is there a way it could work, with a number? And did anyone hear it with the names hidden and the levels equal?</p>`,
    table('some claims, sorted', ['claim', 'where it stands'], [
      ['tube amplifiers sound different', 'measured: often a high output resistance bends the response,\nand there is more low-order distortion'], ['long thin speaker cable matters', 'measured: resistance'], ['cartridge loading matters', 'measured: you did it'],
      ['old capacitors spoil an amplifier', 'measured: they dry out'], ['high-rate files sound better', 'plausible through a different master or a filter;\nsmall at best in blind tests'], ['a mains filter helps', 'plausible where the mains is dirty and the supply poor;\nmeasure the noise'],
      ['cables have a direction for sound', 'not shown, and no way it could work with alternating current.\nA shield tied at one end is another matter'], ['a digital cable makes the bass warmer', 'not shown: the bits arrive or they don\'t']])),
    lab(`<p>The strongest test needs no ears. Record what box A does and what box B does, make them equally loud, and subtract one from the other. What's left is <i>all</i> the difference there is. This is a
      <b>null test</b>.</p>
      <p>The best gain for b is <code>sum(a·b) / sum(b·b)</code>. The two have to be lined up in time as well; here they are.</p>`,
    'Write <code>rest(a, b)</code>: the effective level of <code>a − gain·b</code>, in dB under a.',
    `
function rest(a, b) {
  let ab = 0, bb = 0, aa = 0, left = 0
  for (let n = 0; n < a.length; n++) {
    ab += a[n] * b[n]
    bb += b[n] * b[n]
    aa += a[n] * a[n]
  }
  let gain = ⟪ab / bb¦1  // your turn⟫
  for (let n = 0; n < a.length; n++) {
    left += ⟪(a[n] - gain * b[n]) ** 2¦0⟫
  }
  return 10 * Math.log10(left / aa + 1e-20)
}
let cable = tune.map(v =>
  v * 0.98 + (rand() - 0.5) * 1e-5)
let tube = tune.map(v => v + 0.05 * v * v)
print('another cable:', rest(tune, cable), 'dB')
print('a warm amp:   ', rest(tune, tube), 'dB')
`, r => {
      const a = D.sine(500, 9600, 0.5), h = D.sine(1500, 9600, 0.5);
      for (const [g, d] of [[0.7, 0.01], [1.3, 0.001]]) {
        const got = r.call('rest', a, a.map((v, n) => g * (v + d * h[n]))); if (got.error) return got.error;
        const want = 20 * Math.log10(d); if (!(Math.abs(got.value - want) < 0.5)) return `I made b ${g} times as loud and mixed in something at ${want.toFixed(0)} dB. It says ${typeof got.value === 'number' ? got.value.toFixed(1) : got.value}. ${got.value > want ? 'Is the loudness taken out first?' : 'Add up the squares of what is left.'}`;
      }
      return true;
    }, ['The gain formula is in the text: <code>ab / bb</code>.', '<code>left += (a[n] - gain * b[n]) ** 2</code>']),
    calc(`<p>"You can't hear 26 kHz, but you feel it." There's a real way for very high tones to reach you, and it isn't a good one. If a tweeter bends the wave a little, two tones make a new one at their
      difference. 24 and 26 kHz make 2 kHz.</p>
      <p>For a device that gives <code>x + k·x²</code> and two tones of size a and b, the difference tone has size <code>k · a · b</code>.</p>`,
    'Write <code>ghost(k, a, b)</code>: its level under the first tone, in dB.',
    `
function ghost(k, a, b) {
  const size = ⟪k * a * b¦1⟫
  return ⟪20 * Math.log10(size / a)¦0⟫
}
print('loud:  ', ghost(0.02, 0.5, 0.5), 'dB')
print('softer:', ghost(0.02, 0.05, 0.05), 'dB')
`, [['ghost(0.02, 0.5, 0.5)', -40, 'k times both sizes, then compare it with a.', 0.5], ['ghost(0.02, 0.05, 0.05)', -60, 'Ten times softer tones: the ghost is 20 dB further down.', 0.5]],
    ['The size is <code>k * a * b</code>.', 'So the ratio to a is <code>size / a</code>.']),
    quiz('<p>Someone plays you a cable in a show room. You hear a clear improvement, and so do four others. The presenter turned the volume knob off before the swap and up again after it.</p>', 'What is the most likely cause?', [
      'The cable, since five people agree', 'The level after the swap is a little different, and everyone knew when the new cable came', 'All five imagine things and hear badly'], 1,
    'A knob set by hand is easily half a dB off. Five people who know the same story aren\'t five separate tests.',
    { 0: 'They all heard the same level change and the same introduction.', 2: 'They may hear very well: the louder one really was different.' }),
    quiz('<p>A friend loves a 10 watt tube amplifier with an output resistance of 2 ohm. On paper it\'s worse in every row.</p>', 'What is a fair thing to say?', [
      'It measures worse, so the friend is fooled', 'With this speaker it changes the response by a dB or two, and that can be heard and liked. It isn\'t more faithful', 'Measurements can\'t catch what tubes do'], 1,
    'Faithful and pleasant are two questions. Here a measurement even explains the pleasure.',
    { 0: 'A dB or two over a whole octave is well within hearing. The friend may be hearing it correctly.', 2: 'Output resistance and distortion catch a great deal of it.' }),
  ],
  outro: 'Ask for the way it works and for the hidden test. And let people enjoy their amplifiers.',
};

export const places = {
  id: 'places', title: 'rooms made for listening', minutes: 22, bench: 'calc', lang: 'js',
  blurb: 'the Japanese record café, the New York dance floor, and what each asked of its loudspeakers',
  steps: [
    read(`<p>From the late 1920s Japan had cafés where you came for the records. After the war the <i>jazu kissa</i>, the jazz café, had its best years, with some hundreds of them by the mid 1970s. Imported LPs were expensive, so
      people shared one good system, often in near silence. Small room, small amplifiers, big sensitive speakers.</p>
      <p>In New York the Paradise Garage (1977 to 1987) solved another problem: a large floor, all night, music for the body. Richard Long built its system, and the DJ Larry Levan kept changing it. It had bass horns
      with extra depth and tweeters hung above the dancers. Written accounts differ in the details.</p>
      <p>Listening bars today borrow from both, and often have to let people talk as well.</p>`,
    table('the room asks, the design answers', ['', 'record café', 'dance floor'], [['listeners', 'seated, a few metres away', 'moving, everywhere'], ['level', 'moderate, peaks clean', 'high, for hours'], ['bass', 'down to about 40 Hz', 'strong from 30 to 100 Hz'], ['treble', 'one good place', 'even from place to place, from above'], ['weak point', 'one loud table', 'ears of staff and guests']])),
    calc(`<p>With speakers at ear height the first row gets far more than the last. Hang them higher and the near seats move away from them, while the far seats hardly notice.</p>`,
    'Write <code>spread(up, near, far)</code>: how many dB louder it is at the near seat. The distances run along the floor, and the speaker hangs <code>up</code> metres above the ears.',
    `
function spread(up, near, far) {
  const a = ⟪Math.hypot(up, near)¦near⟫
  const b = ⟪Math.hypot(up, far)¦far⟫
  return 20 * Math.log10(b / a)
}
print('ear height:', spread(0, 1.5, 8), 'dB')
print('2 m higher:', spread(2, 1.5, 8), 'dB')
`, [['spread(2, 1.5, 8)', 10.37, 'The straight line to the speaker is the long side of a triangle.'], ['spread(0, 1.5, 8)', 14.54, 'At ear height nothing changes.']],
    ['<code>Math.hypot(a, b)</code> gives the long side.', '<code>Math.hypot(up, near)</code>, and the same for far.']),
    calc(`<p>Bass is moved air. A cone of area S that swings x each way pushes a volume <code>S · x</code>. On the floor of a big space the peak pressure at r metres is <code>ρ (2πf)² · S x / (2π r)</code>, with ρ the density of the
      air.</p>
      <p>Look at the square: an octave lower needs four times the air.</p>`,
    'Write <code>deep(n, f, r)</code> in dB for n cones of 0.085 m² (15 inch) that swing 6 mm each way. <code>RHO</code> is the density. The peak over √2 and over 20 µPa goes into the logarithm.',
    `
function deep(n, f, r) {
  const air = n * 0.085 * 0.006
  const w = 2 * Math.PI * f
  const peak = ⟪RHO * w * w * air / (2 * Math.PI * r)¦1⟫
  return 20 * Math.log10(peak / Math.SQRT2 / 20e-6)
}
print('one, 40 Hz, 1 m: ', deep(1, 40, 1), 'dB')
print('one, 20 Hz, 1 m: ', deep(1, 20, 1), 'dB')
print('four, 40 Hz, 5 m:', deep(4, 40, 5), 'dB')
`, [['deep(1, 40, 1)', 106.8, 'Put the formula in as it stands: density, w squared, air, over 2 pi r.', 0.3], ['deep(1, 40, 1) - deep(1, 20, 1)', 12.04, 'An octave lower should cost 12 dB.', 0.5], ['deep(4, 40, 5)', 104.8, 'Four cones give 12 dB, five metres take 14.', 0.3]],
    ['<code>RHO * w * w * air / (2 * Math.PI * r)</code>', 'A horn gets more out of the same cone. That\'s why dance floors loved them.']),
    calc(`<p>Guests stay an hour, the staff a whole night. The rule from the headphone lesson gives the level at which a shift is exactly one daily dose. 8 hours go with 85 dB(A), and every halving of the time adds 3 dB.</p>`,
    'Write <code>limit(hours)</code> in dB(A).',
    `
function limit(hours) {
  return ⟪85 + 3 * Math.log2(8 / hours)¦85  // your turn⟫
}
for (const hours of [1, 2, 6, 10]) {
  print(hours, 'hours:', limit(hours), 'dB(A)')
}
`, [['limit(6)', 86.245, 'How often does 6 halve out of 8? log2 counts halvings.', 0.1], ['limit(1)', 94, 'One hour is three halvings.', 0.1], ['limit(16)', 82, 'A longer shift has to be softer.', 0.1]],
    ['<code>Math.log2(8 / hours)</code> counts the halvings.', 'Aim lower than the limit: it leaves some risk, and laws in many countries start at 80.']),
    quiz('<p>A small bar with two long hard walls facing each other gets a fine vintage system. With twenty guests talking, nobody can follow the music or the person opposite.</p>', 'What do you change first?', [
      'Turn the music up over the voices', 'Put absorption on one of the walls and over the bar, and let the speakers cover only the listening corner', 'Buy a more accurate amplifier'], 1,
    'Voices and echoes fill the room, and everyone talks louder over them. Absorption lowers both. Then the music can be soft and clear.',
    { 0: 'The voices follow the music up, and the staff pays with their ears.', 2: 'The amplifier is the most faithful thing in that room already.' }),
  ],
  outro: 'A café shares one good chair, a dance floor has none. Ask who listens, where, and for how long, and the design starts by itself.',
};

export const used = {
  id: 'used', title: 'tape, and buying used', minutes: 26, bench: 'calc', lang: 'js',
  blurb: 'cassettes in short, what ages in a box, and what to leave to a technician',
  steps: [
    calc(`<p>Tape has a curve of its own, like the record. For cassettes the treble corner of playback is 120 µs for ordinary tape and 70 µs for the chrome and metal kinds. A small switch chooses. Set wrong, it bends the treble.</p>
      <p>A corner of T microseconds turns the level down by <code>√(1 + (2π f T)²)</code>.</p>`,
    'Write <code>wrong(f)</code>: how many dB too loud a 120 µs tape plays with the switch at 70.',
    `
const term = (f, us) =>
  Math.hypot(1, 2e-6 * Math.PI * f * us)

function wrong(f) {
  return ⟪20 * Math.log10(term(f, 120) / term(f, 70))¦0⟫
}
print('at 1 kHz: ', wrong(1000), 'dB')
print('at 10 kHz:', wrong(10000), 'dB')
`, [['wrong(10000)', 4.539, 'It should have been turned down by the 120 term and was turned down by the 70 one.'], ['wrong(1000)', 1.192, 'Lower down the two curves lie closer.', 2]],
    ['The ratio of the two terms, in dB.', '<code>term(f, 120) / term(f, 70)</code>']),
    calc(`<p>A dull cassette deck often has a crooked head. The gap in the head should stand exactly across the tape. This is <b>azimuth</b>. At a small angle one edge of the track runs ahead of the other, and
      short waves cancel.</p>
      <p>The edges are <code>s = width · tan(angle)</code> apart, and a wave on the tape is <code>speed / f</code> long. With <code>x = π s / wave</code> the loss is <code>sin(x) / x</code>.</p>`,
    'Write <code>crooked(degrees, f)</code> in dB, for a 0.6 mm track at 47.6 mm a second.',
    `
function crooked(degrees, f) {
  const s = 0.6 * Math.tan(degrees * Math.PI / 180)
  const wave = 47.6 / f
  const x = Math.PI * s / wave
  return ⟪20 * Math.log10(Math.abs(Math.sin(x) / x))¦0⟫
}
print('0.1 degree, 10 kHz:', crooked(0.1, 10000), 'dB')
print('0.5 degree, 10 kHz:', crooked(0.5, 10000), 'dB')
`, [['crooked(0.1, 10000)', -0.703, 'sin(x) over x, then into dB.', 1.5], ['crooked(0.5, 10000)', -20.97, 'Half a degree nearly silences 10 kHz.', 1.5]],
    ['The ratio can be negative, so take <code>Math.abs</code> first.', '<code>20 * Math.log10(Math.abs(Math.sin(x) / x))</code>']),
    calc(`<p>A bug hunt in an old amplifier. After the transformer the mains is turned into bumps, and big capacitors hold the voltage up between them. The sag is the <b>ripple</b>, about <code>I / (bumps per second · C)</code>. With age a
      capacitor loses value, and the ripple turns into hum.</p>
      <p>The program predicts 2 V for a healthy amplifier in Europe. The meter shows 1. The rectifier uses both halves of every 50 Hz wave.</p>`,
    'Repair <code>ripple</code>, and see what an aged capacitor does.',
    `
// amps drawn, capacitor in microfarads, mains in Hz
function ripple(amps, uF, mains) {
  const bumps = ⟪2 * mains¦mains⟫
  return amps / (bumps * uF * 1e-6)
}
print('healthy, 10000 uF:', ripple(1, 10000, 50), 'V')
print('aged, 4000 uF:    ', ripple(1, 4000, 50), 'V')
`, [['ripple(1, 10000, 50)', 1, 'How many bumps are there in one full wave?'], ['ripple(1, 4000, 50)', 2.5, 'Less capacitor, more ripple.'], ['ripple(1, 10000, 60)', 0.8333, 'It should also work for 60 Hz.']],
    ['Both halves count: two bumps a wave.', '<code>2 * mains</code>']),
    calc(`<p>Now the serious part. A capacitor keeps its charge after the plug is out. In a tube amplifier that can be 450 volts, and it <b>can kill you</b>. So can the mains inside any box. This lesson doesn't make you a technician: leave
      open high-voltage gear to one.</p>
      <p>A resistor across the capacitor drains it. From V0 down to V takes <code>R · C · ln(V0 / V)</code> seconds.</p>`,
    'Write <code>drain(R, uF, from, to)</code> in seconds.',
    `
function drain(R, uF, from, to) {
  return ⟪R * uF * 1e-6 * Math.log(from / to)¦0⟫
}
print('220k:', drain(220e3, 100, 450, 50), 's to 50 V')
print('that resistor missing, only 10M of leakage:',
  drain(10e6, 100, 450, 50) / 60, 'minutes')
`, [['drain(220e3, 100, 450, 50)', 48.34, 'Math.log is the natural logarithm, the ln of the formula.'], ['drain(10e6, 100, 450, 50)', 2197, 'With almost nothing across it, it stays charged for more than half an hour.']],
    ['<code>R * uF * 1e-6 * Math.log(from / to)</code>', 'Nobody can see whether that resistor still works. That\'s why technicians always measure before they touch.']),
    read(`<p>Used gear is often the best buy there is, because good designs age slowly and only some parts wear. Bring a record you know, headphones and time. Listen for faults, and don't mind the varnish.</p>`,
    table('what to check, without opening anything', ['part', 'check', 'if it fails'], [['speaker, foam edge', 'look and touch gently', 'crumbled foam can be replaced, often for little'], ['speaker, each driver', 'play softly, ear close', 'a silent tweeter needs a spare that still exists'], ['volume knob', 'turn it: crackle, one side late', 'cleaning, sometimes a new part'], ['amplifier', 'hum with nothing playing, both channels', 'capacitors: a technician'],
      ['turntable bearing', 'spin by hand, no grinding', 'walk away'], ['speed', 'a 3150 Hz test tone and a phone', 'belt or adjustment'], ['needle', 'assume it is worn', 'count a new one in the price'], ['tape deck', 'does it wind, is the treble there', 'belts, rollers, azimuth']])),
    quiz('<p>Two used amplifiers cost the same. One was "fully upgraded" by its owner with parts of a fashionable brand. The other is original, hums a little, and comes with its service manual.</p>', 'Which do you take, if a technician is round the corner?', [
      'The upgraded one: better parts, better sound', 'The original. Its fault is a common one, and the manual says what it should measure', 'Neither: old amplifiers are unsafe'], 1,
    'A small hum usually means tired capacitors, a known job. In the other one nobody knows what was changed, or how well.',
    { 0: 'If the values are the same you will hardly measure a difference. A bad solder joint you will.', 2: 'Checked by a technician they can serve for decades.' }),
  ],
  outro: 'Buy sound mechanics and a good design, plan money for the parts that age, and never put your hands in high voltage.',
};

const SHOP = table('the shop: everything made up, prices in points', ['name', 'points', 'numbers'], [
  ...Object.entries(shop.speakers).map(([k, s]) => ['speaker ' + k, s.points, `${s.level} dB at 2.83 V, ${s.lowest} to ${s.highest} ohm, from ${s.from} Hz`]),
  ...Object.entries(shop.amps).map(([k, s]) => ['amp ' + k, s.points, `${s.watts} W in 8 ohm, ${s.amps} A, output ${s.out} ohm`]),
  ['sub mole', 400, 'from 25 Hz'], ...Object.entries(shop.tables).map(([k, s]) => ['table ' + k, s.points, `arm ${s.arm} g`]),
  ...Object.entries(shop.cartridges).map(([k, s]) => ['cartridge ' + k, s.points, `${s.mV} mV, ${s.grams} g, ${s.cu} cu`]), ...Object.entries(shop.stages).map(([k, s]) => ['stage ' + k, s.points, `${s.gain} dB`])]);
const pickStep = (say, task, brief, good, bad, hints) => {
  const src = n => `// names from the shop; sub may be 'none'\nconst pick = {\n${Object.entries(good).map(([k, v]) => `  ${k}: '${n ? v : bad[k]}',`).join('\n')}\n}\nprint(pick)`;
  return { bench: 'calc', lang: 'js', say, task, solution: src(1), code: src(0), probe: { pick: 'pick' }, check: r => r.error ? 'It stopped: ' + r.error : judge(r.values.pick, briefs[brief]), hints, fig: SHOP };
};

export const system = {
  id: 'system', title: 'capstone: a whole system', minutes: 40, bench: 'calc', lang: 'js',
  blurb: 'a room, a budget, a shop: choose every box, defend it with numbers, and test what arrives',
  steps: [
    read(`<p>Someone asks you for a system. The brief:</p><ul><li>a room of 60 m³, the chair at 3 m, records as the source</li><li>peaks of 96 dB in the chair, clean</li><li>bass from 40 Hz</li>
      <li>the amplifier may bend the response by 1 dB at most</li><li>arm resonance between 8 and 12 Hz</li><li>0.2 to 2 volts from the phono stage</li><li>2200 points for everything</li></ul>
      <p>96 dB is for short peaks. The average will be near 78, safe for a long evening. Read the shop. First you build two tools, then you choose.</p>`, SHOP),
    calc(`<p>The first tool: how loud do the peaks get? Speakers are listed at 2.83 V. The amplifier's volts are <code>√(watts · 8)</code>. Compare the two in dB, take off the distance, add 3 for the pair.</p>`,
    'Write <code>peak(level, watts, metres)</code>.',
    `
function peak(level, watts, metres) {
  const volts = Math.sqrt(watts * 8)
  return level + ⟪20 * Math.log10(volts / 2.83)
    - 20 * Math.log10(metres) + 3¦0⟫
}
for (const [name, level] of [['lark', 84], ['plover', 88],
  ['heron', 90], ['crane', 97]]) {
  print(name, peak(level, 10, 3), peak(level, 40, 3),
    peak(level, 100, 3))
}
`, [['peak(88, 40, 3)', 97.48, 'Volts against 2.83 in dB, minus the distance, plus 3.', 0.2], ['peak(97, 100, 8)', 101.94, 'It should work at 8 m too.', 0.2]],
    ['Voltage and distance both take 20 log.']),
    calc(`<p>The second tool: does the amplifier have the current? The peak voltage meets the lowest impedance.</p>`,
    'Write <code>enough(watts, amps, lowest)</code>: true if the amplifier can give the current.',
    `
function enough(watts, amps, lowest) {
  const volts = Math.sqrt(2 * watts * 8)  // the peak
  return ⟪volts / lowest <= amps¦true⟫
}
print('forty on heron:  ', enough(40, 6, 3.2))
print('forty on plover: ', enough(40, 6, 6.1))
print('hundred on heron:', enough(100, 14, 3.2))
`, [['enough(40, 6, 3.2)', false, 'The heron dips to 3.2 ohm. How many amps is that?'], ['enough(40, 6, 6.1)', true, 'The plover asks for about 4 A.'], ['enough(100, 14, 3.2)', true, 'Here 12.5 A are needed and 14 are there.']],
    ['Current is volts over ohm.', '<code>volts / lowest <= amps</code>']),
    pickStep('<p>Now choose. More than one system fits. Your own two tools and the formulas for the arm and the phono gain tell you which. When the judge objects, it names a number: find out where it comes from before you change anything.</p>',
      'Fill in <code>pick</code> so that it meets the whole brief.', 'home', { speaker: 'plover', amp: 'forty', sub: 'none', table: 'middle', cartridge: 'finch', stage: 'plain' }, { speaker: 'lark', amp: 'forty', sub: 'none', table: 'heavy', cartridge: 'wren', stage: 'both' },
      ['Start with speaker and amplifier: 96 dB at 3 m.', 'The plover with forty watts reaches it and goes down to 38 Hz.', 'For the arm: 159 / √((arm + cartridge) · cu).']),
    pickStep('<p>A second customer has a listening bar. The last seat is 8 m away, peaks should reach 100 dB there, bass again from 40 Hz. The budget is 3400 points, the other rules stay.</p>',
      'Choose for the bar.', 'bar', { speaker: 'crane', amp: 'hundred', sub: 'mole', table: 'middle', cartridge: 'finch', stage: 'plain' }, { speaker: 'heron', amp: 'hundred', sub: 'none', table: 'middle', cartridge: 'finch', stage: 'plain' },
      ['8 metres take 18 dB. Which speaker can make up for that?', 'The crane needs help below 50 Hz.']),
    lab(`<p>The boxes arrive. Before you trust one, test it. You can send any sound through <code>box</code>, a function that takes a list and gives a list, and look at what comes back.</p>
      <p>Four things can be true: it does nothing, it's only louder or softer, it's <i>coloured</i> (some frequencies more than others), or it's <i>clipped</i> (it makes harmonics that weren't there).</p>`,
    'Write <code>verdict(box)</code>. Return <code>\'same\'</code>, <code>\'louder\'</code>, <code>\'coloured\'</code> or <code>\'clipped\'</code>. Differences under 0.1 dB don\'t count. Use a test tone up to 0.5.',
    `
let sine = f => new Float64Array(9600).map((_, n) =>
  0.5 * Math.sin(2 * Math.PI * f * n / SR))
let gain = (box, f) =>
  20 * Math.log10(strength(box(sine(f)), f)
    / strength(sine(f), f))

function verdict(box) {
  let out = box(sine(1000))
  ⟪let third = strength(out, 3000) / strength(out, 1000)
  if (third > 0.001) return 'clipped'
  let g = [50, 100, 300, 1000, 3000, 10000]
    .map(f => gain(box, f))
  let bend = Math.max(...g) - Math.min(...g)
  if (bend > 0.1) return 'coloured'
  if (Math.abs(g[3]) > 0.1) return 'louder'¦// your turn⟫
  return 'same'
}
print(verdict(x => x.map(v => v * 1.05)))
let clip = v => Math.max(-0.4, Math.min(0.4, v))
print(verdict(x => x.map(clip)))
`, r => {
      const eq = (f, g) => x => { const q = P.peaking(f, 0.7, g); return P.filter(q.b, q.a, x); };
      for (const [name, box, want] of [['a wire', x => x.slice(), 'same'], ['0.4 dB of gain', x => x.map(v => v * 1.047), 'louder'], ['a bass hill of 3 dB at 80 Hz', eq(80, 3), 'coloured'], ['a treble dip of 2 dB', eq(8000, -2), 'coloured'], ['a box that clips at 0.45', x => x.map(v => Math.max(-0.45, Math.min(0.45, v))), 'clipped'], ['half the size', x => x.map(v => v / 2), 'louder']]) {
        const g = r.call('verdict', box); if (g.error) return g.error;
        if (g.value !== want) return `I gave it ${name}. It says "${String(g.value).replace(/</g, '&lt;')}", and it should be "${want}".`;
      }
      return true;
    }, ['Clipping puts something at 3000 Hz when 1000 goes in.', 'Then compare <code>gain(box, f)</code> at several frequencies, from 50 to 10 000.', 'If all are equal and not zero, it\'s only the level.']),
    quiz('<p>Everything passes. The customer says: "My brother-in-law has an amplifier for 2000 points. Wouldn\'t that have been better?"</p>', 'What is your best answer?', [
      '"No, all amplifiers are the same."', '"Yours gives 97 dB where you asked for 96, has current to spare and bends the response by a tenth of a dB. If you want more, the speakers or the room will give you more. We can also compare both blind."', '"Yes, but it wasn\'t in the budget."'], 1,
    'Numbers for this room, the next real step, and an open door to a fair test. That\'s the judgement this module was for.',
    { 0: 'You\'ve met several that differ: in current, in output resistance, in clipping.', 2: 'Better at what? None of the points in the brief would improve in a way you could name.' }),
  ],
  outro: 'You can follow a signal from the groove to the chair, put a number on every box, and test what you hear. Now go and listen to a record, at a sensible level.',
};
