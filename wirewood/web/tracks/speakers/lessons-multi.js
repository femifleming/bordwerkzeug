// Multi-entry horns: one straight horn shared by all its drivers. Labs and drawings: multi.js. Tests: tests/speakers-multi.test.mjs.
import { js, tries, quiz } from './kit.js';
import { lobeLab, entryLab, tapLab, joinLab, planLab, multi, mouths } from './multi.js';
const out = (name, url) => `<a href="${url}">${name}</a>`;

export const multiLessons = [
  {
    id: 'multi-why', title: 'why share one horn', blurb: 'two horns side by side argue about every seat; one horn for all of them has nothing to argue about', minutes: 18, bench: 'calc',
    chapter: 'multi-entry horns', chapterNote: 'tweeter, midranges and woofers in one horn: where the holes go, how big they are, and in which order to build. One-line sums and sliders.',
    steps: [
      { bench: 'lab',
        say: `<p>A big speaker often has a horn for the high notes above a horn for the middle ones. Round the crossover they play the same note together.</p>
          <p>Straight in front, both are equally far from you. Sit higher or lower and one is further away, so its wave arrives late. Late by half a wave means that one pushes while the other pulls.</p>
          <p>Here the crossover is at 1200 Hz, where a wave is 28.6 cm long. The two horns are 30 cm apart, middle to middle.</p>`,
        task: 'Move your seat up until the note at the crossover nearly disappears: a dip of 20 dB or more.',
        lab: { model: lobeLab, at: { apart: 30, deg: 0 }, knobs: ['deg'] }, solution: { deg: 30 },
        check: s => s.dip >= 20 || `The deepest dip is ${s.dip.toFixed(1)} dB. One wave has to come about 14 cm late.`,
        hints: ['Watch the number for how much later one arrives. Half of 28.6 cm is 14.3 cm.', 'Try an angle near 30 degrees.'] },
      { bench: 'lab',
        say: `<p>The people in that seat hear a hole in the voice, and the people below them don't. The floor and ceiling get the uneven sound too, and send it back into the room.</p>
          <p>There is one cure that works in all seats: bring the two sources closer together.</p>`,
        task: 'You sit 20 degrees above the axis. Bring the two together until the dip is less than half a decibel.',
        lab: { model: lobeLab, at: { apart: 30, deg: 20 }, knobs: ['apart'] }, solution: { apart: 6 },
        check: s => s.dip < 0.5 || `Still a dip of ${s.dip.toFixed(1)} dB. Closer.`,
        hints: ['A quarter of the wave is about 7 cm.', 'Try 6 cm.'] },
      { ...quiz('Why not leave the horns 30 cm apart and delay one of them electronically?',
          ['The delay repairs one direction and moves the hole to another', 'The path difference changes with the angle, and a delay is the same in all directions. Only sources that are close together agree everywhere.'],
          ['A delay changes the tone of the driver', 'A pure delay leaves the tone alone. The trouble is that it can fit one angle only.'],
          ['The delay would have to be longer than a processor can make', 'It is less than a millisecond, which any speaker processor can do.'],
          ['Nothing is wrong with that, it works in all seats', 'Try it in your head: at 20 degrees up one is late, at 20 degrees down the other one is. No single delay suits both.']),
        say: `<p>So the rule is: closer than about a <b>quarter of a wave</b> at the crossover. At 1200 Hz that's 7 cm. Two horns with their own mouths don't fit in 7 cm, because one mouth is already wider than that.</p>
          <p>Unless they use the <i>same</i> horn.</p>`, fig: mouths, check: null },
      { bench: 'lab',
        say: `<p>Which horn can be shared? One with straight walls, a cone.</p>
          <p>Near its point, a cone opens very fast for its size: go from 2 cm to 4 cm and the area is four times as big. Far from the point, two more centimetres hardly matter. So the same cone is a quick flare for the drivers at the point and a slow flare for the drivers further out.</p>
          <p>High notes are happy with a quick flare. Low notes need a slow one, or the air slips away and there is nothing to push against. The slider moves your driver along the cone.</p>`,
        task: 'Midranges have to work from 300 Hz. Find the place where the air gives half its grip at 300 Hz or lower, but stay within 22 cm of the point.',
        lab: { model: entryLab, at: { at: 5 }, knobs: ['at'] }, solution: { at: 20 },
        check: s => s.half > 300 ? `Here the grip starts at ${Math.round(s.half)} Hz. Further out.` : s.at <= 22 || 'That would work, but it is further out than needed. The midranges have to stay near the tweeter.',
        hints: ['Going twice as far from the point halves the frequency.', 'Try 20 cm.'] },
      { say: `<p>The slider followed a simple rule. Half the grip comes at the distance where a wave, divided by 2π (about 6.28), fits between you and the point.</p>
          <p>Sound travels 34300 cm in a second, so a wave is <code>34300 / hz</code> cm long.</p>`,
        task: 'Write <code>spot(hz)</code>: how many centimetres from the point a driver finds half its grip at that note.',
        code: js`
function spot(hz) {
  return 0
}

print('from 300 Hz:', spot(300), 'cm')
print('from 100 Hz:', spot(100), 'cm')
`,
        solution: js`
function spot(hz) {
  return 34300 / hz / 6.28
}

print('from 300 Hz:', spot(300), 'cm')
print('from 100 Hz:', spot(100), 'cm')
`,
        ...tries(['spot(300)', 18.2, 'The wave is 114 cm long; divide that by 6.28.'], ['spot(100)', 54.6]),
        hints: ['First the wave: <code>34300 / hz</code>. Then divide.', '<code>34300 / hz / 6.28</code>'] },
      { ...quiz('A tweeter, some midranges and some woofers share one straight horn. In which order do they sit, going from the point to the mouth?',
          ['Tweeter at the point, then the midranges, then the woofers', 'Each one sits where the flare suits its notes. The high notes also need the smallest hole to start from, and that is the point.'],
          ['Woofers at the point, because they push hardest', 'Near the point the cone opens so fast that a low note finds nothing to push against. The opening there is also far too small for a big cone.'],
          ['All at the same distance, so that they arrive together', 'Then the flare suits only one of them. Arriving together is solved in another way, in the last lesson of this chapter.'],
          ['The order makes no difference, a horn is a horn', 'It would make no difference to a straight pipe. In a cone each place has its own flare.']),
        say: `<p>Here it is cut open. The tweeter is a <b>compression driver</b> on the narrow end. The other drivers sit on the outside of the walls and play through small holes. They all come out of <b>one mouth</b>.</p>
          <p>That is a <b>multiple-entry horn</b>. People also say Unity horn or Synergy horn, after the names Tom Danley used.</p>`, fig: multi, check: null },
    ],
    outro: '<p>One mouth means one source, and the tone stays nearly the same wherever you sit. What makes or breaks it is a few small holes. Those are next.</p>',
  },
  {
    id: 'multi-holes', title: 'where the holes go', blurb: 'an echo from the tip, a quarter of a wave, and a pocket of air that works as a filter', minutes: 22, bench: 'calc',
    steps: [
      { fig: multi,
        say: `<p>A midrange plays through its hole into the horn. Part of that wave goes towards the mouth. The rest goes the wrong way, to the tip, where it meets the tweeter and turns round.</p>
          <p>If that echo comes back half a wave late, it cancels the sound at the hole. There and back is twice the distance, so in a plain pipe it happens when the tip is a <b>quarter of a wave</b> away.</p>
          <p>The rule builders use: keep the holes within a quarter wave of the tip, at the note where the midranges hand over to the tweeter.</p>`,
        task: 'Write <code>quarter(hz)</code> in centimetres. A wave is <code>34300 / hz</code>.',
        code: js`
function quarter(hz) {
  return 34300 / hz
}

print('hand over at 1000 Hz:', quarter(1000), 'cm')
print('hand over at 1200 Hz:', quarter(1200), 'cm')
print('hand over at 300 Hz:', quarter(300), 'cm')
`,
        solution: js`
function quarter(hz) {
  return 34300 / hz / 4
}

print('hand over at 1000 Hz:', quarter(1000), 'cm')
print('hand over at 1200 Hz:', quarter(1200), 'cm')
print('hand over at 300 Hz:', quarter(300), 'cm')
`,
        ...tries(['quarter(1000)', 8.575, 'A whole wave at 1000 Hz is 34.3 cm.'], ['quarter(300)', 28.58]),
        hints: ['It gives the whole wave now.', '<code>34300 / hz / 4</code>', 'The last number, about 29 cm, is where the holes of the woofers go.'] },
      { bench: 'lab',
        say: `<p>Now hear it from the horn: four small midranges on a horn of 90 by 60 degrees, with a one-inch tweeter at the tip. The holes are 16 cm from the throat. See the dip: it sits right at the crossover of 1000 Hz.</p>
          <p>Closer to the tip the dip moves up, out of the way. Too close doesn't work either, because the midranges are 10 cm wide and have to fit round the tweeter.</p>`,
        task: 'Put the dip at 1500 Hz or higher, and stay at least 6 cm from the throat.',
        lab: { model: tapLab, at: { at: 16, hole: 20, cc: 60 }, knobs: ['at'] }, solution: { at: 8.5 },
        check: s => s.dip < 1500 ? `The dip is at ${Math.round(s.dip)} Hz. Closer to the tip.` : s.at >= 6 || 'The dip is high enough, but the midranges no longer fit there.',
        hints: ['Go down slowly from 16 cm.', 'Try the quarter wave you just worked out: 8.5 cm.'] },
      { say: `<p>At 8.5 cm the dip is near 1600 Hz, not at 1000. The quarter rule is for a plain pipe. In a cone the tip is so narrow that its echo behaves differently, and the dip comes later.</p>
          <p>So the rule leaves you some room, and that is useful: the midranges have to stay clean for a while above the crossover, until the filter has turned them down.</p>
          <p>There is a second distance. The holes of the midranges should also be close to <i>each other</i>, again within a quarter wave, or they start to argue like the two horns in the last lesson. In a horn of 60 degrees the top wall and the bottom wall are 1.15 times as far apart as you are from the point.</p>`,
        task: 'Write <code>spread(hz, cm)</code>: the distance between the top and bottom holes, divided by a quarter wave. Under 1 is good. <code>cm</code> is the distance from the point.',
        code: js`
function spread(hz, cm) {
  const apart = 1.15 * cm
  const quarter = 34300 / hz / 4
  return 1
}

print('7 cm, 1000 Hz:', spread(1000, 7))
print('10 cm, 1000 Hz:', spread(1000, 10))
print('10 cm, 800 Hz:', spread(800, 10))
`,
        solution: js`
function spread(hz, cm) {
  const apart = 1.15 * cm
  const quarter = 34300 / hz / 4
  return apart / quarter
}

print('7 cm, 1000 Hz:', spread(1000, 7))
print('10 cm, 1000 Hz:', spread(1000, 10))
print('10 cm, 800 Hz:', spread(800, 10))
`,
        ...tries(['spread(1000, 7)', 0.939, 'Both distances are there already; divide them.'], ['spread(500, 12)', 0.805]),
        hints: ['<code>apart / quarter</code>', 'If it comes out above 1, move the holes in or lower the crossover. Many builders put them towards the corners of the horn, where they disturb the tweeter less.'] },
      { say: `<p>How big is a hole? Much smaller than the cone behind it. The cone pushes a lot of air through a little opening, so the air is squeezed and moves faster.</p>
          <p>The <b>squeeze</b> is the area of the cone divided by the area of its holes. Up to about 10 to 1 is a sensible limit for a paper cone. Above that the air in the holes gets fast enough to hiss at high level, and the cone feels a heavy load.</p>`,
        task: 'Write <code>squeeze(cone, holes, mm)</code>. The cone is in cm², <code>holes</code> is how many it has, <code>mm</code> is the width of each. A round hole has the area π × radius².',
        code: js`
function squeeze(cone, holes, mm) {
  const radius = mm / 20      // half the width, in cm
  const one = Math.PI * radius * radius
  return 1
}

// a small midrange, 55 square centimetres of cone
print('two holes of 12 mm:', squeeze(55, 2, 12))
print('two holes of 20 mm:', squeeze(55, 2, 20))
`,
        solution: js`
function squeeze(cone, holes, mm) {
  const radius = mm / 20      // half the width, in cm
  const one = Math.PI * radius * radius
  return cone / (holes * one)
}

// a small midrange, 55 square centimetres of cone
print('two holes of 12 mm:', squeeze(55, 2, 12))
print('two holes of 20 mm:', squeeze(55, 2, 20))
`,
        ...tries(['squeeze(55, 2, 20)', 8.754, 'Two holes of 20 mm are 6.3 cm² together.'], ['squeeze(55, 2, 12)', 24.32]),
        hints: ['All the holes together: <code>holes * one</code>.', '<code>cone / (holes * one)</code>'] },
      { bench: 'lab',
        say: `<p>Between the cone and the wall is a pocket of air, and the hole is its way out. You know this pair: air is a spring, and the plug of air in a hole is a weight. Together they let low notes through and stop high ones.</p>
          <p>That's a filter that costs nothing. Better still, it sits <i>after</i> the driver, so it also stops the high-pitched dirt that the cone itself adds. A filter in the wires can't do that.</p>
          <p>A bigger pocket or a smaller hole makes it stop earlier. You want it to stop a little above the crossover, not below.</p>`,
        task: 'Crossover at 1000 Hz. Let the midranges reach 1400 Hz or more, with a squeeze of 10 to 1 at most and holes no wider than 22 mm. Wider holes would spoil the wall for the tweeter.',
        lab: { model: tapLab, at: { at: 7, hole: 12, cc: 200 }, knobs: ['hole', 'cc'] }, solution: { hole: 20, cc: 60 },
        check: s => s.hole > 22 ? 'Those holes are wider than 22 mm. Make the pocket of air smaller instead.' : s.ratio > 10 ? `The squeeze is ${s.ratio.toFixed(1)} to 1. Wider holes.` : s.top >= 1400 || `The midranges stop at ${Math.round(s.top)} Hz. Less air in front of the cone.`,
        hints: ['Holes of 19 mm or more bring the squeeze under 10.', 'Then bring the air down to about 60 cm³. Builders do it with a filler plate or a shaped plug in front of the cone.'] },
      { ...quiz('The board is 18 mm thick. You drill the holes straight through and the midranges stop too early. What do you try first?',
          ['Open the holes out like a small funnel on one side, or thin the board there', 'The plug of air gets shorter, so it weighs less, and the filter moves up. The rounder edge also lets fast air pass more quietly.'],
          ['Put a longer tube in the hole', 'A longer tube holds more air. That is more weight, so the filter would stop even earlier.'],
          ['Put more air in front of the cone', 'More air is a softer spring, and the filter moves down again.'],
          ['Use a stronger amplifier', 'Everything gets louder, and the midranges still stop at the same note.']),
        say: `<p>A hole through thick board is a short tube, and the air in all of it has to be moved. This matters more than it seems: the depth of the hole counts as much as its width.</p>
          <p>Danley's advice is to avoid long straight holes. Taper them, and round the edges.</p>`, check: null },
    ],
    outro: '<p>So you have a distance from the tip, a size, and a pocket of air. What is left: get them to arrive together, choose the mouth, and build it in an order that shows you what each part does.</p>',
  },
  {
    id: 'multi-build', title: 'joining, sizing and building one', blurb: 'the tweeter waits behind the midranges, the mouth decides how low it aims, and you measure before you drill again', minutes: 26, bench: 'calc',
    steps: [
      { fig: multi,
        say: `<p>The tweeter sits at the tip, behind the holes. Its sound has further to go, so it arrives late. With a processor you let the midranges wait.</p>
          <p>Sound does 34.3 cm in a millisecond.</p>`,
        task: 'Write <code>wait(cm)</code>: how many milliseconds the midranges wait when the tweeter is that far behind them.',
        code: js`
function wait(cm) {
  return 0
}

print('8 cm:', wait(8), 'ms')
print('17 cm:', wait(17), 'ms')
`,
        solution: js`
function wait(cm) {
  return cm / 34.3
}

print('8 cm:', wait(8), 'ms')
print('17 cm:', wait(17), 'ms')
`,
        ...tries(['wait(8)', 0.2332, 'It is less than a quarter of a millisecond.'], ['wait(17)', 0.4956]),
        hints: ['<code>cm / 34.3</code>'] },
      { bench: 'lab',
        say: `<p>Here are both together, crossed at 1000 Hz with steep filters. The tweeter is 8 cm behind the holes.</p><p>Try the swapped wires as well, so you know what that mistake looks like.</p>`,
        task: 'Make the join flat: a dip of less than half a decibel.',
        lab: { model: joinLab, at: { back: 8, wait: 0, flip: 0 }, knobs: ['wait', 'flip'] }, solution: { wait: 0.23, flip: 0 },
        check: s => s.dip < 0.5 || `A dip of ${s.dip.toFixed(1)} dB. ${s.flip ? 'Put the wires back to normal.' : 'You just worked out how long 8 cm takes.'}`,
        hints: ['Wires normal, and the delay from the last step.', 'Try 0.23 ms.'] },
      { ...quiz('With coils and capacitors there is no delay. Yet good multi-entry horns are made that way. How can the distance help?',
          ['Simple filters leave the tweeter a quarter of a wave ahead, and the distance puts it a quarter of a wave back', 'A first-order filter pair is 90 degrees apart at the crossover, with the tweeter in front. Holes a quarter wave from the tip cancel exactly that.'],
          ['Distance makes the tweeter softer, so no filter is needed', 'A few centimetres inside a horn cost hardly any level, and a tweeter without a filter breaks.'],
          ['The ear cannot hear anything that happens within a horn', 'You have just seen dips of several decibels. Those are easy to hear.'],
          ['Coils delay the woofers by whole milliseconds', 'A small filter coil shifts the wave a little, by a part of one wave at the crossover. At 1000 Hz a whole wave is one millisecond.']),
        say: `<p>The same quarter wave turns up again. It kept the echo away, and now it helps with timing. In practice the pocket of air shifts the wave as well, so you still measure and adjust the parts.</p>`, check: null },
      { say: `<p>Now the mouth. A horn holds its angle only while its mouth is big compared with the wave. Below that the sound spreads out in all directions.</p>
          <p>Don Keele's rule, for centimetres: <code>hz × cm × degrees = 2500000</code>. You met it with the straight horns before. Height and width each have their own sum.</p>`,
        task: 'Write <code>mouth(hz, degrees)</code>: how many centimetres of mouth you need to hold that angle down to that note.',
        code: js`
function mouth(hz, degrees) {
  return 0
}

print('90 degrees from 300 Hz:', mouth(300, 90), 'cm')
print('60 degrees from 300 Hz:', mouth(300, 60), 'cm')
print('60 degrees from 800 Hz:', mouth(800, 60), 'cm')
`,
        solution: js`
function mouth(hz, degrees) {
  return 2500000 / (hz * degrees)
}

print('90 degrees from 300 Hz:', mouth(300, 90), 'cm')
print('60 degrees from 300 Hz:', mouth(300, 60), 'cm')
print('60 degrees from 800 Hz:', mouth(800, 60), 'cm')
`,
        ...tries(['mouth(300, 90)', 92.6, 'Divide 2500000 by both numbers.'], ['mouth(800, 60)', 52.1]),
        hints: ['<code>2500000 / (hz * degrees)</code>', 'The narrow angle needs the <i>bigger</i> mouth, and it gets the smaller one. That is why nearly all of these horns lose their height pattern first.'] },
      { bench: 'lab',
        say: `<p>All at once. This is the same horn of 90 by 60 degrees, and now you also choose how deep it is.</p>
          <p>Just above the note where the pattern lets go, a straight horn first gets a bit <i>narrower</i> than its walls. That is called waistbanding. The cure is a short second flare round the mouth that opens wider. The lab leaves it out.</p>`,
        task: 'Hold the 60 degrees from 800 Hz or lower. Keep the dip at 1500 Hz or higher, let the midranges reach 1400 Hz, and stay at 10 to 1 or under.',
        lab: { model: planLab, at: { at: 12, hole: 16, cc: 150, depth: 25 }, knobs: ['depth', 'at', 'hole', 'cc'] }, solution: { depth: 46, at: 7, hole: 20, cc: 60 },
        check: s => s.holdsH > 800 ? `The 60 degrees hold from ${Math.round(s.holdsH)} Hz. A deeper horn has a bigger mouth.` : s.dip < 1500 ? `The dip is at ${Math.round(s.dip)} Hz. Holes closer to the throat.` : s.ratio > 10 ? 'The squeeze is above 10 to 1. Wider holes.' : s.top >= 1400 || `The midranges stop at ${Math.round(s.top)} Hz. Less air in front of the cones.`,
        hints: ['One thing at a time: first the depth, about 46 cm.', 'Then the holes at 7 cm, 20 mm wide, and 60 cm³ of air.'] },
      { ...quiz('Bill Waslo built one of 90 by 60 degrees with four 6-inch woofers in the same horn. The horn stops helping below about 380 Hz. What happens to the notes under that?',
          ['The woofers simply play through their holes, helped by the box behind them', 'Below the horn\'s range the horn is just an odd front to a normal speaker. Its ported box reaches 40 to 50 Hz, and Waslo found it best with a sub from 80 Hz.'],
          ['They are lost, a horn passes nothing below its limit', 'A horn stops <i>helping</i> there. The air still moves in and out of the mouth.'],
          ['They come out of the tweeter', 'The filter keeps them away from it, and the tweeter would not survive them.'],
          ['They are louder, because the horn no longer holds them back', 'The other way round: without the horn\'s help the same watts give less level, so you turn the higher notes down to match.']),
        say: `<p>Woofers join by the same rules, one size up. If they hand over to the midranges at 300 Hz, a quarter wave is about 29 cm, so that is how far their holes may be from the tip.</p>
          <p>For a living room you can also leave them out: one tweeter and even one midrange on a horn, with an ordinary woofer box below.</p>`, check: null },
      { ...quiz('The wooden horn is glued, and you have all the drivers. What do you do first?',
          ['Mount only the tweeter and measure the horn before any holes are drilled', 'Then you know what the bare horn does. After each step you can see what the new holes changed, and a mistake has one possible cause.'],
          ['Mount all drivers and tune the filters until it sounds right', 'If there is a dip, it could come from the horn, a hole, a pocket or a filter. You would have nothing to compare with.'],
          ['Start with the woofers, they are the loudest', 'Their holes are the biggest and the furthest out, so they can be done last. The tweeter needs the walls to be right.'],
          ['Drill all holes as large as possible, so that nothing is squeezed', 'You can widen a hole and never make it smaller. Big holes also roughen the tweeter\'s top end.']),
        say: `<p>An order that works: the bare horn, then the midranges with small holes that you widen while measuring, and the woofers after that. Filters come at the very end. Expect more than one attempt, and use thin board for a first try.</p>
          <p>You don't have to do the sums by hand. ${out('Synergy Calc', 'https://libinst.com/SynergyCalc/')} by Bill Waslo is a spreadsheet that gives the sizes of the boards to cut, and its guide goes through a whole design. It opens in Excel or Gnumeric. ${out('Hornresp', 'http://www.hornresp.net/')} by David McBean simulates horns on Windows, multiple-entry ones included. Waslo's own ${out('building pages', 'https://www.libinst.com/SynergyDIY/')} show what it looks like in wood.</p>`, check: null },
      { ...quiz('Your horn turned out well and friends want to buy a pair. What is the sensible next step?',
          ['Find out which patents and names are still protected where you want to sell, and ask somebody qualified', 'Patents run out, later ones may exist, and a brand name can stay protected much longer. This lesson can\'t settle that for you.'],
          ['Nothing, everything that is on the internet may be sold', 'A plan being public says nothing about who may earn money with it.'],
          ['Call it a Synergy horn, so that people know what it is', 'That is another maker\'s name for their product. "Multiple-entry horn" describes yours without borrowing it.'],
          ['Change one hole, then it is a new invention', 'What a patent covers is written in its claims, and a small change often stays inside them.']),
        say: `<p>Where it comes from: Renkus-Heinz applied for ${out('a patent', 'https://patents.google.com/patent/US5526456A/en')} on several drivers in one horn in 1993. Tom Danley worked the idea out with the holes placed by the quarter wave, first under the name Unity (${out('the patent', 'https://patents.google.com/patent/US6411718B1/en')}) and then as Synergy horns at ${out('Danley Sound Labs', 'https://www.danleysoundlabs.com/')}.</p>
          <p>Google Patents lists Danley's Unity patent as expired. That's a note on a website and not legal advice. Waslo's guide, from 2014, says not to sell Unity or Synergy builds without permission.</p>`, check: null },
    ],
    outro: '<p>You can now read the plans of a multi-entry horn and say why each hole is where it is. If you build one, start with a small horn for a tweeter and one midrange.</p>',
  },
];
