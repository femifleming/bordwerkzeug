// The horns chapter. Every number a check asks for comes out of horns.js, which tests/speakers-horns.test.mjs holds
// against the textbooks. Drawings and slider labs: horns-bench.js.
import { wants, near } from './calc.js';
import * as H from './horns.js';
import { C, RHO, drivers, derive, mag, add, mul, div } from './model.js';
import { profiles, places, folded, rear, flareLab, mouthLab, driveLab, rearLab } from './horns-bench.js';
const crane = derive(drivers.crane), rc = RHO * C, PI = Math.PI;
const both = (...checks) => r => { for (const c of checks) { const v = c(r); if (v !== true) return v; } return true; };
const plotted = r => r.plots.length ? true : 'The numbers are right. Now draw them with <code>plot( )</code>.';
const rad = area => x => Math.sqrt(area(x) / PI);
/** a complex result near enough to the right one */
const wantsZ = (...list) => r => {
  if (r.error) return 'It stopped: ' + r.error;
  for (const [k, want, what, pct, look] of list) {
    if (r.errors[k]) return `I tried <code>${what}</code> and it broke: ${r.errors[k]}`;
    const v = r.values[k], pair = z => `[${z.map(x => +x.toPrecision(3)).join(', ')}]`;
    if (!Array.isArray(v) || v.length !== 2 || !v.every(isFinite)) return `<code>${what}</code> should give a pair, [resistance, reactance]. It gives ${JSON.stringify(v) ?? 'nothing'}.`;
    if (Math.hypot(v[0] - want[0], v[1] - want[1]) > mag(want) * pct / 100 + 1e-9) return `<code>${what}</code> gives ${pair(v)}; it should be near ${pair(want)}. ${look}`;
  }
  return true;
};

export const hornLessons = [
  {
    id: 'horns-why', title: 'why a horn is loud', blurb: 'a cone slips through the air; a horn gives it something to push', minutes: 25, bench: 'calc',
    chapter: 'the maths behind horns', chapterNote: 'only if you want it: you can build a horn without this chapter. Simulate the flare, the mouth and the driver yourself, and design a whole horn',
    steps: [
      {
        say: `<p>Wave your hand through the air: it's easy, and not much happens. Wave it under water: it's hard, and the water moves.
          You get power across only when the thing you push <b>pushes back</b>.</p>
          <p>A loudspeaker cone in the bass is a hand in air. The coil shoves, the air steps aside, and of 100 watts about one
          becomes sound. Cup your hands round your mouth and shout, and more of the same effort gets out. That's a horn:
          a pipe that starts narrow (the <b>throat</b>) and ends wide (the <b>mouth</b>).</p>
          <p>The orange line in the drawing is where the driver sits.</p>`,
        fig: profiles('a horn, cut open along the middle', [['a horn', rad(H.expo(0.01, 90)), 1.1]]),
        quiz: { q: 'A singer uses a megaphone with no battery in it. Where does the extra sound come from?',
          options: ['the walls vibrate along and add their own sound', 'the voice meets more resistance, so it hands over more power', 'the narrow end squeezes the sound, and squeezing makes energy', 'all of it is the same power, pointed one way'], answer: 1,
          why: 'Nothing in a horn makes energy. It changes how much of the effort turns into sound. It also points the sound, which adds level in front, but that is a second effect and the last lesson but one is about it.',
          wrong: { 0: 'Walls that vibrate take energy away and give some of it back late. Good horns have dead walls.', 2: 'Pressure does rise in the narrow end, but pressure is not energy: high pressure there goes with little movement.', 3: 'Pointing does help on axis, and it explains much of a megaphone at high frequencies. But the total goes up as well, all round, because the source is loaded better.' } },
        check: null,
      },
      {
        say: `<p>How badly does a bare cone grip the air? Compare it with the best case, a cone that fills a pipe. In a pipe
          the air can't step aside, and every bit of push goes into a wave.</p>
          <p>For a round cone in a wall, as long as it is small against the wavelength, the share of that grip is</p>
          <pre>(k r)² / 2      with k = 2 π f / C</pre><p><code>r</code> is the radius in metres, <code>C</code> the speed of sound (343, it's
          there already). <code>k</code> says how far a wave turns in a metre, so <code>k r</code> is the size of the cone measured in waves.
          Past <code>k r = √2</code> the formula would pass 1: hold it at 1.</p>`,
        task: `Write <code>grip(f, r)</code>: that share, never more than 1. Then look at a 30 cm woofer (radius 0.13) in the plot.`,
        code: `function grip(f, r) {\n  const k = 2 * Math.PI * f / C\n  return 1\n}\n\nprint('60 Hz:', grip(60, 0.13))\nplot('share of the grip', f => grip(f, 0.13), 20, 5000)\n`,
        solution: `function grip(f, r) {\n  const k = 2 * Math.PI * f / C\n  return Math.min(1, (k * r) ** 2 / 2)\n}\n\nprint('60 Hz:', grip(60, 0.13))\nplot('share of the grip', f => grip(f, 0.13), 20, 5000)\n`,
        probe: { a: 'grip(60, 0.13)', b: 'grip(120, 0.13)', c: 'grip(3000, 0.13)' },
        check: wants(['a', (2 * PI * 60 / C * 0.13) ** 2 / 2, 'grip(60, 0.13)', 2, 'Multiply k by r, square that, halve it.'], ['b', (2 * PI * 120 / C * 0.13) ** 2 / 2, 'grip(120, 0.13)'], ['c', 1, 'grip(3000, 0.13)', 1, 'The share can not pass 1: Math.min(1, ...).']),
        hints: ['<code>(k * r) ** 2 / 2</code> is the share while it is small.', 'Wrap it: <code>Math.min(1, ...)</code>.'],
      },
      {
        say: `<p>About one per cent at 60 Hz. Now put that cone at the end of a pipe. The air pushes back with a pressure of
          <code>RHO * C</code> (density times speed of sound, about 412) for each metre per second it moves.</p>
          <p>Make the pipe narrower than the cone and it gets better still. The cone has area <code>sd</code>, the throat
          <code>st</code>. All the air the cone moves must go through the throat, so there it runs <code>sd / st</code> times faster. The
          pressure rises by as much, and it works on the whole cone. The force for each metre per second of cone is</p>
          <pre>RHO * C * (sd / st) * sd</pre><p>That's a transformer, as in the circuit module: little force and much movement on one side,
          much force and little movement on the other.</p>`,
        task: `Write <code>load(sd, st)</code>, the resistance the cone feels. The crane driver's cone is 0.053 m². Print it for a throat as big as the cone, and for one of 0.02 m².`,
        code: `function load(sd, st) {\n  return RHO * C\n}\n\nprint(load(0.053, 0.053))\nprint(load(0.053, 0.02))\n`,
        solution: `function load(sd, st) {\n  return RHO * C * sd * sd / st\n}\n\nprint(load(0.053, 0.053))\nprint(load(0.053, 0.02))\n`,
        probe: { a: 'load(0.053, 0.053)', b: 'load(0.053, 0.02)', c: 'load(0.01, 0.002)' },
        check: wants(['a', rc * 0.053, 'load(0.053, 0.053)', 1, 'With no squeeze it is RHO * C times the area of the cone.'], ['b', rc * 0.053 ** 2 / 0.02, 'load(0.053, 0.02)', 1, 'The area of the cone counts twice: once for the speed in the throat, once for the force.'], ['c', rc * 0.05, 'load(0.01, 0.002)']),
        hints: ['The areas: <code>sd * sd / st</code>.'],
      },
      {
        say: `<p>More resistance, more power? Up to a point. The coil sees the cone's resistance turned round: a load <code>R</code>
          on the cone shows up at the terminals as <code>bl² / R</code> ohms, in series with the wire's own <code>re</code>. (<code>bl</code>
          is the strength of the motor. The crane has bl ${crane.bl.toFixed(2)} and re ${crane.re}.)</p>
          <p>The same current runs through both. What goes into <code>re</code> is heat, what goes into the other is sound. So the
          share that becomes sound is</p><pre>e / (e + re)      with e = bl² / R</pre>`,
        task: `Write <code>part(st)</code>: the share for the crane at throat area <code>st</code>. Then find the throat, in m², where it is exactly one half, and put it in <code>half</code>.`,
        code: `const sd = 0.053, bl = ${crane.bl.toFixed(2)}, re = ${crane.re}\nconst load = st => RHO * C * sd * sd / st\n\nfunction part(st) {\n  const e = 0\n  return e / (e + re)\n}\nconst half = 0.05\nprint(part(half))\n`,
        solution: `const sd = 0.053, bl = ${crane.bl.toFixed(2)}, re = ${crane.re}\nconst load = st => RHO * C * sd * sd / st\n\nfunction part(st) {\n  const e = bl * bl / load(st)\n  return e / (e + re)\n}\n// one half when e = re, so load = bl * bl / re\nconst half = RHO * C * sd * sd * re / (bl * bl)\nprint(half, part(half))\n`,
        probe: { a: 'part(0.02)', b: 'part(0.053)', h: 'part(half)' },
        check: r => { const e = st => { const x = crane.bl ** 2 * st / (rc * crane.sd ** 2); return x / (x + crane.re); };
          return wants(['a', e(0.02), 'part(0.02)', 2, 'e is bl * bl / load(st).'], ['b', e(0.053), 'part(0.053)'], ['h', 0.5, 'part(half)', 2, 'Solve e = re for st, or try values of half until part(half) is 0.5.'])(r); },
        hints: ['<code>const e = bl * bl / load(st)</code>', 'One half means <code>e = re</code>: <code>bl * bl / load = re</code>. Turn that round for <code>st</code>.'],
      },
      {
        say: `<p>Look at what you found. A <em>smaller</em> throat than <code>half</code> gives more resistance on the cone but a smaller share as
          sound; a bigger one gives a bigger share, yet the total power drawn from the amplifier falls. From an amplifier that
          holds its voltage, the most sound comes out at one half: the source and its load are matched.</p>
          <p>One half. The same driver in a box turns about ${(crane.eta * 100).toFixed(1)} per cent into sound. That factor of 25 or more is why cinemas with
          amplifiers of a few watts filled whole halls through horns in the 1920s and 30s.</p>`,
        quiz: { q: 'A friend wants a throat of a twentieth of the cone, "because more squeeze is more horn". What do you say?',
          options: ['Right: resistance on the cone is what we were after', 'The cone hardly moves then and little current becomes sound; the air in that throat also starts to distort', 'It makes no difference, the horn evens it out', 'It is fine as long as the mouth is a twentieth smaller too'], answer: 1,
          why: 'Past the match the coil sees too few ohms of "sound" next to its own resistance. The pressure in a tiny throat is so high that air stops being a straight spring, which you will calculate in lesson 3.',
          wrong: { 0: 'A wall is resistance too. Power needs force and movement together, so there is a best value in between.', 2: 'The horn passes on what the throat takes in. It can not repair a bad match at its start.', 3: 'The mouth has its own rule: it follows from the lowest frequency, not from the throat.' } },
        check: null,
      },
    ],
    outro: '<p>You can now say in one sentence what a horn is: a transformer for air. It works only if the pipe opens slowly enough. How slowly is next.</p>',
  },
  {
    id: 'horns-cutoff', title: 'the flare and its cutoff', blurb: 'one number decides how low a horn plays and how long it gets', minutes: 30, bench: 'calc',
    steps: [
      {
        say: `<p>A straight pipe loads the cone well at every frequency, but it ends in a hole as small as it began, and most of the
          wave bounces back there. A horn opens on the way. Open too fast and low notes don't notice the pipe at all.</p>
          <p>The classic answer is to grow by the same <em>share</em> every centimetre, like money at a fixed interest. That's an
          <b>exponential</b> horn:</p><pre>area(x) = st * e^(m x)</pre><p><code>x</code> is the distance from the throat in metres and <code>m</code> the <b>flare
          constant</b>, the interest per metre. In JavaScript e^y is <code>Math.exp(y)</code>, and its opposite, "which power of e gives this?",
          is <code>Math.log(y)</code>.</p>`,
        task: `Write <code>area(x)</code> for a throat of 0.02 m² and m = 2.2. Then write <code>far(s)</code>: how far from the throat the area is <code>s</code>.`,
        code: `const st = 0.02, m = 2.2\nconst area = x => st\nconst far = s => 0\n\nprint(area(0), area(0.5), area(1))\nprint(far(0.2))\n`,
        solution: `const st = 0.02, m = 2.2\nconst area = x => st * Math.exp(m * x)\nconst far = s => Math.log(s / st) / m\n\nprint(area(0), area(0.5), area(1))\nprint(far(0.2))\n`,
        probe: { a: 'area(0)', b: 'area(0.5)', c: 'area(1)', d: 'far(0.2)', e: 'far(0.02)' },
        check: wants(['a', 0.02, 'area(0)'], ['b', 0.02 * Math.exp(1.1), 'area(0.5)', 1, 'st times Math.exp(m * x).'], ['c', 0.02 * Math.exp(2.2), 'area(1)'], ['d', Math.log(10) / 2.2, 'far(0.2)', 1, 'Turn the formula round: s / st = e^(m x), so m x = Math.log(s / st).'], ['e', 0, 'far(0.02)']),
        hints: ['<code>st * Math.exp(m * x)</code>', '<code>Math.log(s / st) / m</code>'],
        fig: profiles('slow and fast interest: same throat, same mouth', [['m = 1.5', rad(x => 0.02 * Math.exp(1.5 * x)), Math.log(20) / 1.5], ['m = 3', rad(x => 0.02 * Math.exp(3 * x)), Math.log(20) / 3]]),
      },
      {
        say: `<p>Why does the interest matter? Below a certain frequency a wave is so long that, within one swing, the horn has opened
          up around it. The air just sloshes, as in the open. That frequency is the <b>cutoff</b>, <code>fc</code>:</p>
          <pre>fc = m C / (4 π)     so     m = 4 π fc / C</pre>
          <p>Now every horn follows from three choices: the cutoff, the throat, the mouth.</p>`,
        task: `Write <code>flare(fc)</code>, and <code>long(st, sm, fc)</code>, the length in metres from throat <code>st</code> to mouth <code>sm</code>. Print the length for 0.02 to 0.4 m² at 80, 60 and 40 Hz.`,
        code: `const flare = fc => 1\nconst long = (st, sm, fc) => 1\n\nfor (const fc of [80, 60, 40])\n  print(fc, 'Hz', long(0.02, 0.4, fc), 'm')\n`,
        solution: `const flare = fc => 4 * Math.PI * fc / C\nconst long = (st, sm, fc) => Math.log(sm / st) / flare(fc)\n\nfor (const fc of [80, 60, 40])\n  print(fc, 'Hz', long(0.02, 0.4, fc), 'm')\n`,
        probe: { m: 'flare(60)', a: 'long(0.02, 0.4, 60)', b: 'long(0.02, 0.4, 30)' },
        check: wants(['m', H.flare(60), 'flare(60)', 1, '4 * Math.PI * fc / C'], ['a', H.hornLength(0.02, 0.4, 60), 'long(0.02, 0.4, 60)', 1, 'The far( ) of the last step, with m = flare(fc).'], ['b', H.hornLength(0.02, 0.4, 30), 'long(0.02, 0.4, 30)']),
        hints: ['The second is <code>Math.log(sm / st) / flare(fc)</code>.'],
      },
      {
        say: `<p>Imagine the horn never ends. Then nothing comes back, and there's an exact answer for what the throat puts up, as a share of a
          plain pipe's. It has two parts, like the impedances you know: <b>resistance</b> (takes power) and
          <b>reactance</b> (only borrows it).</p>
          <pre>above fc:  resistance = √(1 - (fc/f)²)\n           reactance  = fc / f\nbelow fc:  resistance = 0\n           reactance  = fc/f - √((fc/f)² - 1)</pre>
          <p>Below the cutoff there's <em>no</em> resistance, so no power goes in. The reactance is positive: the air in the throat acts as a lump of mass
          the driver has to drag along.</p>`,
        task: `Write <code>throat(f, fc)</code>, giving <code>[resistance, reactance]</code>, and draw both for a 60 Hz horn. What is the resistance one octave above the cutoff?`,
        code: `function throat(f, fc) {\n  const q = fc / f\n  return [1, q]\n}\n\nprint(throat(120, 60))\nplot('share of a pipe', {\n  resistance: f => throat(f, 60)[0],\n  reactance: f => throat(f, 60)[1],\n}, 30, 1000)\n`,
        solution: `function throat(f, fc) {\n  const q = fc / f\n  if (q > 1) return [0, q - Math.sqrt(q * q - 1)]\n  return [Math.sqrt(1 - q * q), q]\n}\n\nprint(throat(120, 60))\nplot('share of a pipe', {\n  resistance: f => throat(f, 60)[0],\n  reactance: f => throat(f, 60)[1],\n}, 30, 1000)\n`,
        probe: { a: 'throat(120, 60)', b: 'throat(66, 60)', c: 'throat(40, 60)' },
        check: both(wantsZ(['a', H.expoZ(120, 60), 'throat(120, 60)', 1, 'Above the cutoff the resistance is √(1 - q²).'], ['b', H.expoZ(66, 60), 'throat(66, 60)', 1, ''], ['c', H.expoZ(40, 60), 'throat(40, 60)', 1, 'Below the cutoff the resistance is 0 and the reactance has its own formula.']), plotted),
        hints: ['Two cases: <code>if (q > 1) return [0, ...]</code>.', 'The first case: <code>q - Math.sqrt(q * q - 1)</code>. The second: <code>[Math.sqrt(1 - q * q), q]</code>.'],
      },
      {
        say: `<p>Somebody made a template for a round horn: 300 Hz cutoff, throat radius 12.5 mm, mouth radius 180 mm. They turned the horn from it, and
          it came out <em>half as long</em> as it should be. On the bench it does nothing below 600 Hz.</p>
          <p>The formula for the interest is right. Something else isn't.</p>`,
        task: `Find the mistake and repair <code>radius</code> and <code>length</code>.`,
        code: `const rt = 0.0125, rm = 0.18, fc = 300\nconst m = 4 * Math.PI * fc / C\n\nconst radius = x => rt * Math.exp(m * x)\nconst length = Math.log(rm / rt) / m\n\nprint('length', length)\nfor (let x = 0; x <= length; x += length / 5)\n  print(x, radius(x))\n`,
        solution: `const rt = 0.0125, rm = 0.18, fc = 300\nconst m = 4 * Math.PI * fc / C\n\n// m is for the area; the radius is its square root\nconst radius = x => rt * Math.exp(m * x / 2)\nconst length = 2 * Math.log(rm / rt) / m\n\nprint('length', length)\nfor (let x = 0; x <= length; x += length / 5)\n  print(x, radius(x))\n`,
        probe: { l: 'length', r: 'radius(0.1)', e: 'radius(length)' },
        check: wants(['l', 2 * Math.log(0.18 / 0.0125) / H.flare(300), 'length', 1, 'm is the interest on the area. How does the radius grow when the area grows by e?'], ['r', 0.0125 * Math.exp(H.flare(300) * 0.05), 'radius(0.1)', 1, 'Work out the area first, then the radius that belongs to it.'], ['e', 0.18, 'radius(length)', 1, 'At its full length the horn should have the radius of the mouth.']),
        hints: ['Area is π r². If the area grows 4 times, the radius grows 2 times: half as many "powers".', 'The radius grows with <code>m / 2</code>.'],
      },
      {
        say: `<p>What does an octave cost? The air inside an exponential horn has a tidy formula: <code>(sm - st) / m</code>, in cubic metres. For the
          mouth, take one wavelength round its rim and stand the horn in a corner, which lets you cut it to an eighth. (Both rules get
          their reasons in lesson 5.) That mouth is</p><pre>sm = (C / fc)² / (4 π) / 8</pre>`,
        task: `Write <code>litres(fc)</code>: the air in a corner horn with a 0.02 m² throat. Print it for 80 Hz and for 40 Hz.`,
        code: `const st = 0.02\nfunction litres(fc) {\n  const m = 4 * Math.PI * fc / C\n  return 0\n}\n\nprint(litres(80), litres(40))\n`,
        solution: `const st = 0.02\nfunction litres(fc) {\n  const m = 4 * Math.PI * fc / C\n  const sm = (C / fc) ** 2 / (4 * Math.PI) / 8\n  return (sm - st) / m * 1000\n}\n\nprint(litres(80), litres(40))\n`,
        probe: { a: 'litres(80)', b: 'litres(40)' },
        check: wants(...[80, 40].map((f, i) => ['ab'[i], (H.mouthArea(f, 8) - 0.02) / H.flare(f) * 1000, `litres(${f})`, 1, 'Mouth minus throat, divided by m, times 1000 for litres.'])),
        hints: ['First <code>sm</code>, then <code>(sm - st) / m * 1000</code>.'],
      },
      {
        say: `<p>Nearly nine times the air for one octave, with four times the mouth and more than twice the length. That's the sum behind nearly every argument about
          bass horns.</p>`,
        quiz: { q: 'You have a finished 60 Hz horn and want it to reach 45 Hz. What works?',
          options: ['a stronger driver in the same horn', 'saw off the throat end, so it starts wider', 'nothing on this horn: a lower cutoff is a slower flare, so a new and longer horn', 'line the inside with felt to slow the sound down'], answer: 2,
          why: 'The cutoff is in the shape of the walls. Everything else changes how evenly the horn plays above it.',
          wrong: { 0: 'It gets louder everywhere, and still the load is gone below 60 Hz.', 1: 'Every piece of an exponential horn has the same flare, so the cutoff stays 60 Hz. You only changed the throat.', 3: 'Stuffing slows sound a little in a closed box, and it eats the sound that has to pass through a horn.' } },
        check: null,
      },
    ],
    outro: '<p>Cutoff, throat and mouth, and the length follows. But exponential is one curve among several.</p>',
  },
  {
    id: 'horns-flares', title: 'other flares, and what each gives up', blurb: 'cone, hyperbolic, tractrix and newer curves, compared by what they cost', minutes: 30, bench: 'calc',
    steps: [
      {
        say: `<p>All four horns below have the same throat, and all but the straight one are made for 200 Hz.</p>
          <p><b>Conical</b>: straight walls. <b>Exponential</b>: you know it. <b>Hyperbolic</b> (short: hypex, worked out by Vincent Salmon in the 1940s): opens later, so it loads
          better low down. <b>Tractrix</b>: like the exponential at first, then it turns outwards until its lip stands square to the axis. Paul Voigt took it up in London
          in the 1920s, reasoning that the wavefront should be a piece of a ball with the same radius all the way.</p>`,
        fig: profiles('one throat, four flares', [['conical', rad(H.cone(0.002, 0.2347, 0.7)), 0.7], ['exponential', rad(H.expo(0.002, 200)), H.hornLength(0.002, 0.2347, 200)], ['hyperbolic', rad(H.hypex(0.002, 200, 0.6)), H.hornLength(0.002, 0.2347, 200, 0.6)], ['tractrix', H.tractrix(0.0252, C / (400 * PI)).radius, H.tractrix(0.0252, C / (400 * PI)).len]]),
        quiz: { q: 'From the shapes alone: which one keeps the pressure high over the longest stretch behind the throat?', options: ['conical', 'hyperbolic', 'tractrix', 'they all start with the same throat, so it is the same'], answer: 1,
          why: 'It stays narrow the longest. That is what loads the driver so well just above cutoff, and also what makes the air distort more. One property, two sides.',
          wrong: { 0: 'The cone opens fastest right at the throat: the pressure falls at once.', 2: 'The tractrix starts like the exponential and ends sooner.', 3: 'Same start, but the pressure falls as fast as the area grows.' } },
        check: null,
      },
      {
        say: `<p>A cone seems the simplest. In a cone the waves are pieces of a ball round the tip. Its endless version has this resistance, with <code>x0</code>
          the distance from the (missing) tip to the throat:</p>
          <pre>(k x0)² / (1 + (k x0)²)      k = 2 π f / C</pre>
          <p>There's no sharp cutoff, it only climbs slowly. For a throat of radius <code>rt</code> and walls leaning out by <code>deg</code> degrees from the axis,
          <code>x0 = rt / tan(deg)</code>. <code>Math.tan</code> wants radians: degrees times π / 180.</p>`,
        task: `Write <code>cone(f, rt, deg)</code>. Draw it for a 25 mm throat (radius 0.0125) at 20 degrees, next to the 300 Hz exponential that's given.`,
        code: `const expo = (f, fc) =>\n  f > fc ? Math.sqrt(1 - (fc / f) ** 2) : 0\n\nfunction cone(f, rt, deg) {\n  return 1\n}\n\nplot('resistance, share of a pipe', {\n  conical: f => cone(f, 0.0125, 20),\n  exponential: f => expo(f, 300),\n}, 100, 20000)\n`,
        solution: `const expo = (f, fc) =>\n  f > fc ? Math.sqrt(1 - (fc / f) ** 2) : 0\n\nfunction cone(f, rt, deg) {\n  const x0 = rt / Math.tan(deg * Math.PI / 180)\n  const q = (2 * Math.PI * f / C * x0) ** 2\n  return q / (1 + q)\n}\n\nplot('resistance, share of a pipe', {\n  conical: f => cone(f, 0.0125, 20),\n  exponential: f => expo(f, 300),\n}, 100, 20000)\n`,
        probe: { a: 'cone(1000, 0.0125, 20)', b: 'cone(500, 0.05, 10)' },
        check: both(wants(['a', H.coneZ(1000, 0.0125 / Math.tan(PI / 9))[0], 'cone(1000, 0.0125, 20)', 1, 'Is the angle in radians, and is k * x0 squared above and below the line?'], ['b', H.coneZ(500, 0.05 / Math.tan(PI / 18))[0], 'cone(500, 0.05, 10)', 1]), plotted),
        hints: ['<code>const x0 = rt / Math.tan(deg * Math.PI / 180)</code>', 'Put <code>(k * x0) ** 2</code> in a variable and use it twice.'],
      },
      {
        bench: 'lab',
        say: `<p>At 600 Hz the exponential gives 87 per cent and the cone about 13. For loading a driver low down, cones are poor. (They'll come back in the lesson on beams.)</p>
          <p>The hyperbolic family has one knob, <code>T</code>. At 1 it is the exponential. Below 1 it opens later: <code>area = st (cosh u + T sinh u)²</code>, with
          <code>u = 2 π fc x / C</code>. (cosh and sinh are half the sum and half the difference of e^u and e^-u.) Large T goes towards the cone.</p>
          <p>The last number says how much distortion the air makes on its way, compared with the exponential: it grows as long as the horn stays narrow.</p>`,
        task: `Find a T that reaches 90 per cent of its resistance within 1.2 times the cutoff, and never goes above 110 per cent.`,
        lab: { model: flareLab, at: { t: 2.5 }, knobs: ['t'] }, solution: { t: 0.6 },
        check: s => s.start > 1.2 ? `The resistance reaches 90 per cent only at ${s.start.toFixed(2)} times the cutoff. Which way makes the horn open later?` : s.peak > 1.1 ? `Low enough, but now there is a hump of ${Math.round(s.peak * 100)} per cent just above the cutoff: that would be a hump in the level. A little back.` : true,
        hints: ['Below 1 the horn opens later. Go down slowly.', 'Try values round 0.6.'],
      },
      {
        say: `<p>Now the tractrix. Think of a stubborn dog on a lead of length <code>a</code>. You walk along a straight line, it gets dragged behind: its path is a
          tractrix. Turn that path round your line and you have the horn. The lead is the radius of the mouth, and it follows from the cutoff:
          <code>a = C / (2 π fc)</code>.</p><p>The formula runs the other way from what you'd like. For a radius <code>r</code> it says how far you are <em>from the mouth</em>:</p>
          <pre>a ln((a + √(a² - r²)) / r) - √(a² - r²)</pre>`,
        task: `Write <code>back(r, a)</code> (ln is <code>Math.log</code>). Then print the <code>length</code> of a 300 Hz horn with a throat radius of 0.0125 m.`,
        code: `const a = C / (2 * Math.PI * 300)\nfunction back(r, a) {\n  return 0\n}\nconst length = 0\nprint('mouth radius', a, 'length', length)\n\n// the template: every 2 cm of radius\nfor (let r = 0.02; r < a; r += 0.02)\n  print('radius', r, 'at', length - back(r, a))\n`,
        solution: `const a = C / (2 * Math.PI * 300)\nfunction back(r, a) {\n  const s = Math.sqrt(a * a - r * r)\n  return a * Math.log((a + s) / r) - s\n}\nconst length = back(0.0125, a)\nprint('mouth radius', a, 'length', length)\n\n// the template: every 2 cm of radius\nfor (let r = 0.02; r < a; r += 0.02)\n  print('radius', r, 'at', length - back(r, a))\n`,
        probe: { a: 'back(0.05, 0.2)', b: 'back(0.2, 0.2)', l: 'length' },
        check: r => { const v = wants(['a', H.tractrixX(0.05, 0.2), 'back(0.05, 0.2)', 1, 'The logarithm is multiplied by a; the root is taken off afterwards.'])(r); if (v !== true) return v; if (!(Math.abs(r.values.b) < 1e-9)) return 'At the mouth itself (r = a) the distance should be 0.'; return wants(['l', H.tractrixX(0.0125, C / (600 * PI)), 'length', 1, 'The length is the distance from the throat radius to the mouth.'])(r); },
        hints: ['The root appears twice. Give it a name first.', 'The whole horn: <code>back(0.0125, a)</code>.'],
      },
      {
        say: `<p>43 centimetres, where the exponential with the same ends takes 49. Now the bill for a narrow throat. When air is squeezed hard it stops being a straight spring: loud peaks travel a
          touch faster than dips, and the wave leans over. The horn adds a second harmonic. In an exponential horn, simple theory gives about</p>
          <pre>0.012 * (f / fc) * √I   per cent</pre>
          <p><code>I</code> is the sound power through each square metre of throat. (Older books print 0.017. Measurements scatter around both, so treat it as a size, not a
          promise.)</p>`,
        task: `Write <code>second(watts, st, f, fc)</code>. Compare 5 acoustic watts at 5000 Hz through a 25 mm throat (0.00049 m²), with a 500 Hz flare and with a 1500 Hz flare.`,
        code: `function second(watts, st, f, fc) {\n  return 0.012 * watts\n}\n\nprint(second(5, 0.00049, 5000, 500), 'per cent')\nprint(second(5, 0.00049, 5000, 1500), 'per cent')\n`,
        solution: `function second(watts, st, f, fc) {\n  return 0.012 * f / fc * Math.sqrt(watts / st)\n}\n\nprint(second(5, 0.00049, 5000, 500), 'per cent')\nprint(second(5, 0.00049, 5000, 1500), 'per cent')\n`,
        probe: { a: 'second(5, 0.00049, 5000, 500)', b: 'second(1, 0.02, 200, 50)' },
        check: wants(['a', 0.12 * Math.sqrt(5 / 0.00049), 'second(5, 0.00049, 5000, 500)', 1, 'I is watts divided by st, and the root is only over I.'], ['b', 0.048 * Math.sqrt(50), 'second(1, 0.02, 200, 50)', 1]),
        hints: ['<code>Math.sqrt(watts / st)</code>'],
      },
      {
        say: `<p>12 per cent against 4. That's why one horn for the whole range is a bad idea: a low cutoff and high notes don't share a throat well. An old rule keeps a horn within
          three or four octaves of its cutoff.</p>
          <p>Two newer shapes. <b>Le Cléac'h</b>: Jean-Michel Le Cléac'h drew the horn step by step from wavefronts that stay the same distance apart, so the area of the <em>curved</em>
          front follows the law. The lip rolls back past 90 degrees and little is reflected. The <b>oblate spheroidal waveguide</b> (Earl Geddes): almost a cone, with a smooth start. It gives
          up low loading for a beam that keeps its angle.</p>`,
        quiz: { q: 'A round midrange horn is to work from 500 Hz up, as smooth as you can get it at home. Which plan is sensible?',
          options: ['hyperbolic T = 0.6 with a 500 Hz cutoff, since it loads down to the cutoff', 'tractrix or Le Cléac\'h with a cutoff round 300 Hz, used from 500 Hz', 'a cone, since it has no cutoff at all', 'exponential with a 60 Hz cutoff, to be safe'], answer: 1,
          why: 'Near the cutoff every real horn is uneven, so start using it well above. A curved-out lip sends little back. Many builders cross over at 1.5 times the cutoff or higher.',
          wrong: { 0: 'The endless horn does; a real one has a mouth that echoes, and the worst of it sits right above the cutoff.', 2: 'No cutoff, and little load either: at 500 Hz a small cone hardly holds the driver.', 3: 'It would be metres long, and at 5 kHz it would work 80 times above its cutoff: air distortion.' } },
        check: null,
      },
    ],
    outro: '<p>Every flare is a trade between load, distortion, length and beam. So far all these horns had no end. Real ones stop, and you need a simulation to see what that does.</p>',
  },
  {
    id: 'horns-matrix', title: 'simulate a horn yourself', blurb: 'cut it in slices, walk from the mouth to the throat', minutes: 35, bench: 'calc',
    steps: [
      {
        say: `<p>A real horn stops, and there is no tidy formula for most of them. So cut it into thin slices. Each slice is a short straight pipe, and for a straight pipe
          we do know what happens.</p>
          <p>Air has an impedance too: pressure divided by the flow of air. For a wave in a pipe of area <code>s</code> it is <code>z0 = RHO * C / s</code>. If the far end of a
          pipe of length <code>d</code> is loaded with <code>z</code>, the near end feels</p>
          <pre>z0 * (z + j z0 t) / (z0 + j z t)      t = tan(2 π f d / C)</pre>
          <p>The same formula is used for long cables. The <code>j</code> marks the borrowed part, the second of our pairs. <code>add</code>, <code>mul</code> and <code>div</code> work on pairs, and
          j times the number <code>a</code> is the pair <code>[0, a]</code>.</p>`,
        task: `Write <code>pipe(z, s, d, f)</code>. Check yourself with a pipe that is closed at the far end (z huge) and a quarter wave long: the near end should feel almost nothing.`,
        code: `function pipe(z, s, d, f) {\n  const z0 = RHO * C / s\n  const t = Math.tan(2 * Math.PI * f * d / C)\n  const over = z\n  const under = [z0, 0]\n  return mul([z0, 0], div(over, under))\n}\n\nconst quarter = C / 100 / 4\nprint(pipe([1e9, 0], 0.02, quarter, 100))\n`,
        solution: `function pipe(z, s, d, f) {\n  const z0 = RHO * C / s\n  const t = Math.tan(2 * Math.PI * f * d / C)\n  const over = add(z, [0, z0 * t])\n  const under = add([z0, 0], mul(z, [0, t]))\n  return mul([z0, 0], div(over, under))\n}\n\nconst quarter = C / 100 / 4\nprint(pipe([1e9, 0], 0.02, quarter, 100))\n`,
        probe: { a: 'pipe([RHO * C / 0.02, 0], 0.02, 0.3, 200)', b: 'pipe([5000, 2000], 0.02, 0.3, 200)', c: 'pipe([1e9, 0], 0.02, 0.1, 100)' },
        check: r => { const p = (z, s, d, f) => { const z0 = rc / s, t = Math.tan(2 * PI * f * d / C); return mul([z0, 0], div(add(z, [0, z0 * t]), add([z0, 0], mul(z, [0, t])))); };
          return wantsZ(['a', [rc / 0.02, 0], 'pipe([RHO * C / 0.02, 0], 0.02, 0.3, 200)', 1, 'A pipe loaded with its own z0 should feel like z0 all along.'], ['b', p([5000, 2000], 0.02, 0.3, 200), 'pipe([5000, 2000], 0.02, 0.3, 200)', 1, 'Above the line: z plus [0, z0 * t]. Below: z0 plus z times [0, t].'], ['c', p([1e9, 0], 0.02, 0.1, 100), 'pipe([1e9, 0], 0.02, 0.1, 100)', 1, ''])(r); },
        hints: ['<code>add(z, [0, z0 * t])</code> is the upper half.', '<code>add([z0, 0], mul(z, [0, t]))</code> is the lower half.'],
      },
      {
        say: `<p>Now the walk. Start outside: what the open air does to the mouth. That is a job for thick tables, so <code>mouthZ(f, sm, parts)</code> is given here.
          <code>parts</code> says into how much space the horn plays: 1 in the open, 2 on the floor, 4 with a wall, 8 in a corner.</p>
          <p>Then go through the slices <em>from the mouth back to the throat</em>, each time putting the last answer into <code>pipe</code>. What you hold at the end is what the driver feels.</p>`,
        task: `Finish <code>throat(f)</code>. Use for each slice the area at its middle.`,
        code: `const st = 0.02, sm = 0.33, fc = 60\nconst m = 4 * Math.PI * fc / C\nconst long = Math.log(sm / st) / m\nconst area = x => st * Math.exp(m * x)\n\nfunction pipe(z, s, d, f) {\n  const z0 = RHO * C / s, t = Math.tan(2 * Math.PI * f * d / C)\n  return mul([z0, 0], div(add(z, [0, z0 * t]),\n    add([z0, 0], mul(z, [0, t]))))\n}\n\nfunction throat(f) {\n  const n = 100, d = long / n\n  let z = mouthZ(f, sm, 8)\n  // from the last slice to the first\n\n  return z\n}\n\nplot('resistance, share of a pipe',\n  f => throat(f)[0] * st / (RHO * C), 30, 1000)\n`,
        solution: `const st = 0.02, sm = 0.33, fc = 60\nconst m = 4 * Math.PI * fc / C\nconst long = Math.log(sm / st) / m\nconst area = x => st * Math.exp(m * x)\n\nfunction pipe(z, s, d, f) {\n  const z0 = RHO * C / s, t = Math.tan(2 * Math.PI * f * d / C)\n  return mul([z0, 0], div(add(z, [0, z0 * t]),\n    add([z0, 0], mul(z, [0, t]))))\n}\n\nfunction throat(f) {\n  const n = 100, d = long / n\n  let z = mouthZ(f, sm, 8)\n  // from the last slice to the first\n  for (let i = n - 1; i >= 0; i--)\n    z = pipe(z, area((i + 0.5) * d), d, f)\n  return z\n}\n\nplot('resistance, share of a pipe',\n  f => throat(f)[0] * st / (RHO * C), 30, 1000)\n`,
        use: { mouthZ: H.mouthZ }, probe: { a: 'throat(80)', b: 'throat(150)', c: 'throat(400)' },
        check: both(wantsZ(...[80, 150, 400].map((f, i) => ['abc'[i], H.walk(H.expo(0.02, 60), H.hornLength(0.02, 0.33, 60), H.mouthZ(f, 0.33, 8), f, 400).z, `throat(${f})`, 2, 'Count i down from n - 1 to 0, and let z go into pipe and come out again.'])), plotted),
        hints: ['<code>for (let i = n - 1; i >= 0; i--)</code>', 'In the loop: <code>z = pipe(z, area((i + 0.5) * d), d, f)</code>'],
      },
      {
        say: `<p>That's a real horn on your screen: the climb at the cutoff, then waves that die out. The waves are echoes from the mouth.</p>
          <p>Never trust a simulator you haven't tested on something with a known answer. Here somebody ends the horn with what an <em>endless</em> horn would do there. Then the throat
          must give exactly the endless formula too: at 120 Hz a resistance of 0.866 and a reactance of 0.5. It doesn't.</p>`,
        task: `Find the mistake in this program.`,
        code: `const st = 0.02, fc = 60, long = 1.2, n = 200\nconst m = 4 * Math.PI * fc / C\nconst area = x => st * Math.exp(m * x)\nconst endless = (f, s) => {\n  const q = fc / f, z0 = RHO * C / s\n  return [z0 * Math.sqrt(1 - q * q), z0 * q]\n}\nfunction pipe(z, s, d, f) {\n  const z0 = RHO * C / s, t = Math.tan(2 * Math.PI * f * d / C)\n  return mul([z0, 0], div(add(z, [0, z0 * t]),\n    add([z0, 0], mul(z, [0, t]))))\n}\nfunction share(f) {\n  const d = long / n\n  let z = endless(f, area(long))\n  for (let i = 0; i < n; i++)\n    z = pipe(z, area((i + 0.5) * d), d, f)\n  return [z[0] * st / (RHO * C), z[1] * st / (RHO * C)]\n}\nprint(share(120))\n`,
        solution: `const st = 0.02, fc = 60, long = 1.2, n = 200\nconst m = 4 * Math.PI * fc / C\nconst area = x => st * Math.exp(m * x)\nconst endless = (f, s) => {\n  const q = fc / f, z0 = RHO * C / s\n  return [z0 * Math.sqrt(1 - q * q), z0 * q]\n}\nfunction pipe(z, s, d, f) {\n  const z0 = RHO * C / s, t = Math.tan(2 * Math.PI * f * d / C)\n  return mul([z0, 0], div(add(z, [0, z0 * t]),\n    add([z0, 0], mul(z, [0, t]))))\n}\nfunction share(f) {\n  const d = long / n\n  let z = endless(f, area(long))\n  for (let i = n - 1; i >= 0; i--)\n    z = pipe(z, area((i + 0.5) * d), d, f)\n  return [z[0] * st / (RHO * C), z[1] * st / (RHO * C)]\n}\nprint(share(120))\n`,
        probe: { a: 'share(120)', b: 'share(300)' },
        check: wantsZ(['a', H.expoZ(120, 60), 'share(120)', 1, 'The first slice you meet on this walk lies at the mouth. Which one does the loop take first?'], ['b', H.expoZ(300, 60), 'share(300)', 1, '']),
        hints: ['Print <code>i</code> and the area in the first round. Is that the area next to the mouth?', 'The loop runs from the throat, while z starts at the mouth.'],
      },
      {
        say: `<p>How many slices? Too few and the steps show, too many and you wait. Compare with a very fine run, say 2000 slices, and ask how far off you are.</p>
          <p>The program below has the horn and <code>throat(f, n)</code> with <code>n</code> slices, ready made.</p>`,
        task: `Write <code>off(n)</code>: the difference from 2000 slices at 1000 Hz in per cent, using <code>mag(sub(a, b)) / mag(b) * 100</code>. Then put in <code>enough</code> a number of slices that stays below 1 per cent, but no more than 100.`,
        code: `const off = n => 0\nconst enough = 5\n\nfor (const n of [5, 10, 20, 40, 80])\n  print(n, 'slices', off(n), 'per cent off')\n`,
        solution: `const best = throat(1000, 2000)\nconst off = n =>\n  mag(sub(throat(1000, n), best)) / mag(best) * 100\nconst enough = 60\n\nfor (const n of [5, 10, 20, 40, 80])\n  print(n, 'slices', off(n), 'per cent off')\n`,
        use: { throat: (f, n) => H.walk(H.expo(0.02, 60), H.hornLength(0.02, 0.33, 60), H.mouthZ(f, 0.33, 8), f, n).z }, probe: { a: 'off(20)', b: 'off(40)', e: 'enough' },
        check: r => { const t = n => H.walk(H.expo(0.02, 60), H.hornLength(0.02, 0.33, 60), H.mouthZ(1000, 0.33, 8), 1000, n).z, best = t(2000), off = n => Math.hypot(t(n)[0] - best[0], t(n)[1] - best[1]) / mag(best) * 100;
          const v = wants(['a', off(20), 'off(20)', 3, 'Compare throat(1000, 20) with throat(1000, 2000).'], ['b', off(40), 'off(40)', 3])(r); if (v !== true) return v;
          const e = r.values.e; return !(Number.isInteger(e) && e > 0 && e <= 100) ? '<code>enough</code> should be a whole number up to 100.' : off(e) < 1 ? true : `With ${e} slices you are still ${off(e).toFixed(1)} per cent off.`; },
        hints: ['Two calls of <code>throat</code>, one with 2000.', 'Look at the list: between 40 and 80 it falls below 1. Pick something there.'],
      },
      {
        say: `<p>Once there are enough of them, each doubling of the slices makes the error about four times smaller. A handy rule: a slice shorter than a twentieth of the shortest wave you care about.</p>
          <p>The method is called one-dimensional, because it knows only one thing about each place: its area. Free programs such as Hornresponse by David McBean work along these lines and
          include everything we'll add, and much more. Now you know what is inside.</p>`,
        quiz: { q: 'Which question can this simulation <em>not</em> answer?', options: ['Will a mouth of half the size give more ripple?', 'How long is the horn for a 50 Hz cutoff?', 'Does the horn sound duller 30 degrees to the side at 8 kHz?', 'What happens to the load if I make the throat smaller?'], answer: 2,
          why: 'It assumes that the wave fills every slice evenly and knows nothing about directions. When the horn is wider than about half a wave, sound can travel across as well as along, and the picture gets rough. For beams you need a measurement or a simulation in three dimensions.',
          wrong: { 0: 'It can: the echo of the mouth is just what the walk carries back.', 1: 'You didn\'t even need the simulation for that, only the logarithm.', 3: 'It can: the first slice is the throat.' } },
        check: null,
      },
    ],
    outro: '<p>You wrote a horn simulator in fifteen lines and tested it against an exact answer. In the next lesson you use it to settle the oldest question about horns: how big must the mouth be?</p>',
  },
  {
    id: 'horns-mouth', title: 'the mouth, and the walls next to it', blurb: 'why bass horns live in corners', minutes: 25, bench: 'calc',
    steps: [
      {
        say: `<p>At the mouth the horn hands the wave over to the room. If the mouth is small against the wave, the wave meets a sudden change, and part of it goes back in, like light on a window. The echo
          adds up at some frequencies and cancels at others: ripple.</p>
          <p>The old rule: the rim of a round mouth should be one wavelength long at the cutoff. The rim is <code>2 π r = C / fc</code>, so the area is</p>
          <pre>sm = (C / fc)² / (4 π)</pre>
          <p>On the floor, the floor acts as a mirror: the horn sees its own image and together they make a mouth twice as big. So you may build half. A wall as well: a quarter. A corner: an eighth. Those are the
          <code>parts</code> of the last lesson.</p>`,
        task: `Write <code>size(fc, parts)</code> in m². Then print the side in metres of a square 60 Hz mouth in the open and in a corner.`,
        code: `const size = (fc, parts) => 1\n\nprint('open', Math.sqrt(size(60, 1)))\nprint('corner', Math.sqrt(size(60, 8)))\n`,
        solution: `const size = (fc, parts) =>\n  (C / fc) ** 2 / (4 * Math.PI) / parts\n\nprint('open', Math.sqrt(size(60, 1)))\nprint('corner', Math.sqrt(size(60, 8)))\n`,
        probe: { a: 'size(60, 1)', b: 'size(60, 8)', c: 'size(100, 2)' },
        check: wants(['a', H.mouthArea(60, 1), 'size(60, 1)', 1, 'The wavelength C / fc squared, divided by 4 π.'], ['b', H.mouthArea(60, 8), 'size(60, 8)', 1, 'Divide by parts.'], ['c', H.mouthArea(100, 2), 'size(100, 2)', 1]),
        hints: ['<code>(C / fc) ** 2 / (4 * Math.PI) / parts</code>'],
      },
      {
        say: `<p>1.6 metres square in the open, 57 centimetres in a corner. The drawing shows the mirrors.</p>
          <p>In 1940 Paul Klipsch designed a bass horn that stands in the corner, and lets the sound out along the two walls. The room itself is the last piece of the horn. It's still being made.</p>`,
        fig: places,
        quiz: { q: 'A corner horn is carried to an open-air party and stands in the middle of a lawn. What happens?', options: ['nothing, the horn is the same', 'the bass gets weaker and rougher: three mirrors became one', 'it plays lower, since nothing blocks the waves', 'only the level drops, evenly'], answer: 1,
          why: 'On grass there is only the ground left. The mouth is now four times too small, so the lowest octave falls away and what remains is uneven. Sound systems solve it by stacking: several boxes side by side share one big mouth.',
          wrong: { 0: 'The wood is the same, but the last part of this horn was the room.', 2: 'The walls did not block anything. They kept the wave together.', 3: 'The level drops too, since the sound spreads into more space. But the echo at the mouth changes with frequency, so it can not be even.' } },
        check: null,
      },
      {
        bench: 'lab',
        say: `<p>Here is your simulation with sliders. The dashed line is the endless horn, the solid one the real thing.</p><p>The horn stands on the floor with a mouth that's far too small. The ripple is counted between
          1.3 and 6 times the cutoff.</p>`,
        task: `Get the ripple to 4 dB or less, with no more than 160 litres of air inside. The flare stays at 60 Hz.`,
        lab: { model: mouthLab, at: { fc: 60, sm: 0.3, place: 1 }, knobs: ['sm', 'place'] }, solution: { sm: 0.32, place: 3 },
        check: s => s.ripple > 4 ? `The ripple is ${s.ripple.toFixed(1)} dB. A bigger mouth helps, and so do more mirrors.` : s.litres > 160 ? `Smooth, but it has ${Math.round(s.litres)} litres of air inside. Can the room do some of that work?` : true,
        hints: ['Try the places first, with the mouth as it is.', 'In the corner, a mouth round 0.32 m² does both.'],
      },
      {
        say: `<p>Turn the formula round and you can read other people's horns. From the mouth and the place where it stands you get the lowest frequency that mouth supports.</p>
          <p>An advert: "folded horn, plays to 35 Hz". You measure a mouth of 60 by 40 cm. It's meant to stand on the floor, against a wall.</p>`,
        task: `Write <code>honest(sm, parts)</code>: the frequency for which this mouth is full size. Print it for the advert.`,
        code: `const honest = (sm, parts) => 35\n\nprint(honest(0.6 * 0.4, 4), 'Hz')\n`,
        solution: `const honest = (sm, parts) =>\n  C / Math.sqrt(4 * Math.PI * sm * parts)\n\nprint(honest(0.6 * 0.4, 4), 'Hz')\n`,
        probe: { a: 'honest(0.24, 4)', b: 'honest(0.33, 8)', c: 'honest(1, 1)' },
        check: wants(['a', C / Math.sqrt(4 * PI * 0.96), 'honest(0.24, 4)', 1, 'Solve sm = (C / fc)² / (4 π) / parts for fc.'], ['b', C / Math.sqrt(4 * PI * 2.64), 'honest(0.33, 8)', 1], ['c', C / Math.sqrt(4 * PI), 'honest(1, 1)', 1]),
        hints: ['First <code>(C / fc) ** 2 = sm * parts * 4 * Math.PI</code>.', 'Then the root: <code>C / Math.sqrt(...)</code>.'],
      },
      {
        say: `<p>Nearly 100 Hz. Below that the box may still make sound, because a driver on a pipe with an echo makes some peaks, but it no longer works as a horn there.</p>
          <p>Is every smaller mouth a mistake, then? No. A third or a half of the full mouth is common, and with luck the first echo lands where it helps. It's a trade: size against ripple. In a living room the
          bass bounces about so much that a few decibels hardly count.</p>`,
        quiz: { q: 'You have room for 170 litres. Two plans: a 60 Hz horn with a full corner mouth, or a 40 Hz horn cut off when the 170 litres are used up. Which is likely to sound better?',
          options: ['the 40 Hz one, because its cutoff is lower', 'they play the same, since the volume is the same', 'the 60 Hz one: smooth down to its cutoff', 'the 40 Hz one, if the driver is strong enough'], answer: 2,
          why: 'The cut-off horn has a slow flare but a mouth that is much too small for it, so it gives big peaks and holes instead of a deeper bass. Raising the cutoff beats cutting the mouth. Try both in the last step if you like.',
          wrong: { 0: 'The flare is lower, but the horn needs its mouth to make use of it.', 1: 'Same air, very different echo.', 3: 'The driver pushes just as hard into the holes. They come from the mouth.' } },
        check: null,
      },
    ],
    outro: '<p>The mouth belongs to the lowest frequency and to the place. Now the other end: the driver.</p>',
  },
  {
    id: 'horns-drive', title: 'the driver and its two chambers', blurb: 'throat size, the air behind the cone and the air in front of it', minutes: 30, bench: 'calc',
    steps: [
      {
        say: `<p>In the first lesson you found the throat that matches the coil. With the numbers from a data sheet there's a shorter way to it:</p>
          <pre>st = 2 π fs qes vas / C</pre>
          <p>And there's an upper end. The cone has mass, and above some frequency the mass eats the push before the air gets it. In a horn that starts at</p>
          <pre>2 fs / qes</pre>
          <p>Above that the level sinks by 6 dB an octave. Good horn drivers have a strong motor for their size, which means a low <code>qes</code>.</p>`,
        task: `Write <code>throat(d)</code> and <code>top(d)</code> for a driver <code>d</code> with <code>d.fs</code>, <code>d.qes</code>, <code>d.vas</code>. Print both for crane and goose, and compare the throat with the cone (<code>d.sd</code>).`,
        code: `const throat = d => d.sd\nconst top = d => 1000\n\nfor (const d of [drivers.crane, drivers.goose])\n  print(d.name, 'throat', throat(d),\n    'cone', d.sd, 'top', top(d))\n`,
        solution: `const throat = d =>\n  2 * Math.PI * d.fs * d.qes * d.vas / C\nconst top = d => 2 * d.fs / d.qes\n\nfor (const d of [drivers.crane, drivers.goose])\n  print(d.name, 'throat', throat(d),\n    'cone', d.sd, 'top', top(d))\n`,
        probe: { a: 'throat(drivers.crane)', b: 'top(drivers.crane)', c: 'throat(drivers.goose)', d: 'top(drivers.goose)' },
        check: wants(...['crane', 'goose'].flatMap((n, i) => [['ac'[i], H.bestThroat(derive(drivers[n])), `throat(drivers.${n})`, 2, 'Every value here is in metres, hertz and cubic metres, so nothing needs converting.'], ['bd'[i], H.massRolloff(derive(drivers[n])), `top(drivers.${n})`, 2]])),
        hints: ['<code>2 * Math.PI * d.fs * d.qes * d.vas / C</code>', '<code>2 * d.fs / d.qes</code>'],
      },
      {
        say: `<p>The crane wants a throat of 223 cm² behind a cone of 530. The goose wants one that is <em>bigger than its own cone</em>, and its top is at 75 Hz.</p>`,
        quiz: { q: 'What does that tell you about the goose?', options: ['it needs a bigger horn than usual', 'its motor is too weak for its size: leave it on an open baffle', 'it needs a smaller throat to compensate', 'it is broken'], answer: 1,
          why: 'A high qes means a weak motor for the cone. On an open baffle that helps, as you saw earlier. A horn wants the opposite: qes of 0.2 to 0.4 and a cone that is stiff enough for the pressure.',
          wrong: { 0: 'A horn turns the air into a good load. It can not add motor.', 2: 'Squeezing harder makes the mismatch worse: the coil already sees too little of the load.', 3: 'It is a fine driver, made for another job.' } },
        check: null,
      },
      {
        say: `<p>The air from the cone must squeeze into the throat: <code>sd / st</code> is the <b>compression ratio</b>. For the crane it is 2.4. Woofers live with 1.5 to 3; beyond that paper cones may crease. Compression drivers with
          a metal dome run at about 10.</p>
          <p>Between cone and throat there's always some air, the <b>front chamber</b>. It works as a spring: at high frequencies it's easier to squeeze that air than to push it through the throat. The corner is</p>
          <pre>f = C * st / (2 π v)</pre>
          <p>For high notes even the path across the cone matters: sound from the rim comes late and cancels the middle. A <b>phase plug</b> fills the chamber and leaves channels of equal length.</p>`,
        task: `Write <code>room(st, f)</code>: the largest front chamber, in litres, that still passes <code>f</code>. Print it for 0.0223 m² and 500 Hz.`,
        code: `const room = (st, f) => 1\n\nprint(room(0.0223, 500), 'litres')\n`,
        solution: `const room = (st, f) =>\n  C * st / (2 * Math.PI * f) * 1000\n\nprint(room(0.0223, 500), 'litres')\n`,
        probe: { a: 'room(0.0223, 500)', b: 'room(0.005, 200)' },
        check: wants(['a', C * 0.0223 / (1000 * PI) * 1000, 'room(0.0223, 500)', 1, 'Swap f and v in the formula, then times 1000 for litres.'], ['b', C * 0.005 / (400 * PI) * 1000, 'room(0.005, 200)', 1]),
        hints: ['<code>C * st / (2 * Math.PI * f)</code> is in cubic metres.'],
      },
      {
        say: `<p>Under 2.5 litres. The hollow of a big cone can fill half of that, so chambers fill up quicker than you'd think.</p>
          <p>Now the back. Just above cutoff the throat has a lot of reactance, which acts as mass. A closed box behind the cone is a spring. Mass and spring pull opposite ways, so with the right box they cancel. Horn people call it
          <b>reactance annulling</b>. For an exponential horn it even works at every frequency at once. The volume, with <code>vas</code> as the spring that the cone has already:</p>
          <pre>1 / vb = 2 π fc / (st C) - 1 / vas</pre>`,
        task: `Write <code>back(vas, st, fc)</code> in litres. Print it for the crane (vas 0.075) with a 0.0223 m² throat at 60 Hz, and at 40 Hz.`,
        code: `const back = (vas, st, fc) => 100\n\nprint(back(0.075, 0.0223, 60), 'litres')\nprint(back(0.075, 0.0223, 40), 'litres')\n`,
        solution: `const back = (vas, st, fc) => {\n  const one = 2 * Math.PI * fc / (st * C) - 1 / vas\n  return 1000 / one\n}\n\nprint(back(0.075, 0.0223, 60), 'litres')\nprint(back(0.075, 0.0223, 40), 'litres')\n`,
        probe: { a: 'back(0.075, 0.0223, 60)', b: 'back(0.075, 0.0223, 40)' },
        check: wants(...[60, 40].map((f, i) => ['ab'[i], H.backBox({ vas: 0.075 }, 0.0223, f) * 1000, `back(0.075, 0.0223, ${f})`, 1, 'Work out 1 / vb first, then turn it over, then litres.'])),
        hints: ['<code>const one = 2 * Math.PI * fc / (st * C) - 1 / vas</code>', 'Then <code>1000 / one</code>.'],
      },
      {
        bench: 'lab',
        say: `<p>All of it at once: your walk through the slices, with the crane's motor, mass and spring in front and the two chambers around it. The box behind and the chamber in front are both far too big, and the horn stands on the floor.</p>`,
        task: `Reach from 58 Hz or lower to 500 Hz or higher (6 dB down), with no more than 180 litres in all. Flare and throat stay as they are.`,
        lab: { model: driveLab, at: { fc: 60, st: 223, sm: 0.33, vb: 100, vc: 6, place: 1 }, knobs: ['vb', 'vc', 'sm', 'place'] }, solution: { vb: 28, vc: 0.5, sm: 0.33, place: 3 },
        check: s => s.lo > 58 ? `It starts at ${s.lo.toFixed(0)} Hz. Mouth and place decide that, and the back box helps.` : s.hi < 500 ? `The top ends at ${s.hi.toFixed(0)} Hz. Which chamber swallows high notes?` : s.litres > 180 ? `It plays as it should, but it takes ${Math.round(s.litres)} litres. The back box you worked out was smaller.` : true,
        hints: ['Corner first. Then the back box from the last step.', 'A front chamber of half a litre lets 500 Hz pass.'],
      },
      {
        say: `<p>112 dB for 2.83 volts, where the crane in a plain box gives about 95. With a hundred watts the cone travels 6 mm above the cutoff.</p>`,
        quiz: { q: 'Why does every bass horn on a stage get a steep high-pass filter just below its cutoff?', options: ['deep notes damage the wood', 'below the cutoff the air no longer holds the cone, so it flies too far while hardly making sound', 'the filter makes the horn louder', 'the amplifier can not make such low notes'], answer: 1,
          why: 'Above the cutoff the load keeps the travel small, which is a large part of why horns distort so little. Below it the resistance is gone, and only the springs hold the cone. A filter costs nothing you could have heard anyway.',
          wrong: { 0: 'Wood takes it. The surround and the coil do not.', 2: 'It adds nothing. It lets you turn up the rest safely.', 3: 'Most can, down to a few hertz. That is why the filter is needed.' } },
        check: null,
      },
    ],
    outro: '<p>Throat from the motor, back box from the cutoff, front chamber as small as it gets. On paper your horn is a trumpet 1.2 metres long. Next you make it fit in a box.</p>',
  },
  {
    id: 'horns-fold', title: 'folding it, and cutting the wood', blurb: 'bends that work, a cutting list without surprises, and paper horns', minutes: 35, bench: 'calc',
    steps: [
      {
        say: `<p>Long waves don't mind corners. To a 60 Hz wave of nearly six metres, a bend of 30 cm isn't there. So a bass horn can be folded like a letter. The orange boards in the drawing are <b>reflectors</b>: flat pieces across the
          corners that keep the area growing evenly through the bend.</p>
          <p>Cinemas started it. Some of the first horns for sound film were more than four metres long and had to fit behind a screen, so they were curled up like a snail.</p>
          <p>Trouble comes when the bend is as wide as half a wave. Then sound can also go <em>across</em> the channel, and the inner and outer way round differ enough to cancel. For a channel of height <code>h</code>:</p>
          <pre>limit = C / (2 h)</pre>`,
        fig: folded,
        task: `The horn: throat 0.0223 m², flare constant for 60 Hz, constant inside width 0.564 m. Write <code>height(x)</code> of the channel at <code>x</code> metres. Then <code>last(f)</code>: how far from the throat you may still bend if the horn has to play up to <code>f</code>.`,
        code: `const st = 0.0223, w = 0.564\nconst m = 4 * Math.PI * 60 / C\n\nconst height = x => 0.1\nconst last = f => 1\n\nfor (let x = 0; x <= 1.2; x += 0.2)\n  print(x, height(x))\nprint('300 Hz', last(300), ' 600 Hz', last(600))\n`,
        solution: `const st = 0.0223, w = 0.564\nconst m = 4 * Math.PI * 60 / C\n\nconst height = x => st * Math.exp(m * x) / w\n// height = C / (2 f), solved for x\nconst last = f => Math.log(C / (2 * f) * w / st) / m\n\nfor (let x = 0; x <= 1.2; x += 0.2)\n  print(x, height(x))\nprint('300 Hz', last(300), ' 600 Hz', last(600))\n`,
        probe: { a: 'height(0)', b: 'height(1)', c: 'last(300)', d: 'last(600)' },
        check: wants(['a', 0.0223 / 0.564, 'height(0)', 1, 'Area is width times height.'], ['b', 0.0223 * Math.exp(H.flare(60)) / 0.564, 'height(1)', 1], ...[300, 600].map((f, i) => ['cd'[i], Math.log(C / 2 / f * 0.564 / 0.0223) / H.flare(60), `last(${f})`, 1, 'Which height is allowed at this frequency, and at which x does the horn have it?'])),
        hints: ['<code>st * Math.exp(m * x) / w</code>', 'The allowed height is <code>C / (2 * f)</code>. Times w that is an area, and you know how to find x for an area.'],
      },
      {
        say: `<p>For 300 Hz you can bend anywhere up to the mouth. For 600 Hz the last bend must come within 90 cm. That's why folded horns are bass horns, and why the bends belong near the throat.</p>
          <p>A shape many builders know: a 40 Hz horn for two 10-inch drivers in a cube-like box. Boards lie at a slant inside, the channel gets wider as it zigzags down, and reflectors fill the corners near the mouth.</p>`,
        quiz: { q: 'A measured folded horn has a deep hole at 290 Hz. The channel at the last bend is 59 cm high. What is the best cure?', options: ['thicker plywood', 'an equaliser that lifts 290 Hz by 15 dB', 'cross over at 150 to 200 Hz, or put a flat reflector in the bend and measure again', 'more power'], answer: 2,
          why: '343 / (2 × 0.59) is 291 Hz: it is the bend. A flat board across the corner makes the inner and outer way more alike. Staying an octave below is the safer cure.',
          wrong: { 0: 'Thin boards ring, and that also shows, but not so exactly at C / (2 h).', 1: 'In a cancellation the extra power cancels as well. It heats the coil and the hole stays.', 3: 'Everything gets louder but the hole.' } },
        check: null,
      },
      {
        say: `<p>Now the wood. The box is 600 mm wide on the <em>outside</em>, made of 18 mm plywood. The horn boards sit between the two sides. Each stretch of the horn has one flat board and one that leans, because
          the channel grows from <code>h0</code> to <code>h1</code> along the stretch.</p>
          <p>This cutting list went to the wood shop. Back home the boards didn't go in, and the leaning ones were too short.</p>`,
        task: `Repair it: two mistakes. All sizes in millimetres, <code>[width, length]</code> for the leaning board of each stretch.`,
        code: `const outside = 600, board = 18\n// each stretch: length along the flat board, h0, h1\nconst parts = [\n  [400, 40, 96],\n  [400, 96, 231],\n  [420, 231, 580],\n]\n\nconst inside = outside\nconst cut = parts.map(([l, h0, h1]) => [inside, l])\n\nfor (const c of cut) print(c)\n`,
        solution: `const outside = 600, board = 18\n// each stretch: length along the flat board, h0, h1\nconst parts = [\n  [400, 40, 96],\n  [400, 96, 231],\n  [420, 231, 580],\n]\n\nconst inside = outside - 2 * board\nconst cut = parts.map(([l, h0, h1]) =>\n  [inside, Math.hypot(l, h1 - h0)])\n\nfor (const c of cut) print(c)\n`,
        probe: { w: 'inside', a: 'cut[0][1]', b: 'cut[2][1]', c: 'cut[1][0]' },
        check: wants(['w', 564, 'inside', 0.1, 'There is a side panel left and right, each with its own thickness.'], ['a', Math.hypot(400, 56), 'cut[0][1]', 0.2, 'A leaning board is the long side of a triangle: Math.hypot(along, up).'], ['b', Math.hypot(420, 349), 'cut[2][1]', 0.2, 'A leaning board is the long side of a triangle.'], ['c', 564, 'cut[1][0]', 0.1, 'Use the inside width for the boards.']),
        hints: ['Two sides of 18 mm: 600 minus 36.', '<code>Math.hypot(l, h1 - h0)</code>'],
      },
      {
        say: `<p>The last board was 126 mm short. Before you cut anything, draw the side view full size on a panel, with every board at its real thickness. Then the saw list is something you can measure.</p>
          <p>Small round horns can be made of paper: long strips and wood glue over a mould, three or four layers a day, about a dozen layers. To cover the mould neatly, cut the strips as <b>petals</b>: each follows the curve from throat to
          mouth and is as wide as its share of the way round.</p><p>The curve is longer than the horn. Add up small sloping steps, as with the board.</p>`,
        task: `For the 300 Hz horn of lesson 2 (<code>radius(x)</code> is given), write <code>petal(x, n)</code>, the width at <code>x</code> with <code>n</code> petals, and <code>slant</code>, the length along the curve in at least 100 steps.`,
        code: `const m = 4 * Math.PI * 300 / C, long = 0.4853\nconst radius = x => 0.0125 * Math.exp(m * x / 2)\n\nconst petal = (x, n) => 0.01\nlet slant = long\n\nprint('at the mouth', petal(long, 12))\nprint('along the curve', slant)\n`,
        solution: `const m = 4 * Math.PI * 300 / C, long = 0.4853\nconst radius = x => 0.0125 * Math.exp(m * x / 2)\n\nconst petal = (x, n) => 2 * Math.PI * radius(x) / n\nlet slant = 0\nconst d = long / 500\nfor (let i = 0; i < 500; i++)\n  slant += Math.hypot(d, radius((i + 1) * d) - radius(i * d))\n\nprint('at the mouth', petal(long, 12))\nprint('along the curve', slant)\n`,
        probe: { a: 'petal(0, 12)', b: 'petal(0.4, 16)', s: 'slant' },
        check: r => { const R = x => 0.0125 * Math.exp(H.flare(300) * x / 2); let s = 0; for (let i = 0; i < 2000; i++) s += Math.hypot(0.4853 / 2000, R((i + 1) * 0.4853 / 2000) - R(i * 0.4853 / 2000));
          return wants(['a', 2 * PI * 0.0125 / 12, 'petal(0, 12)', 1, 'The way round is 2 π radius; share it among n.'], ['b', 2 * PI * R(0.4) / 16, 'petal(0.4, 16)', 1], ['s', s, 'slant', 0.5, 'For each small step: Math.hypot(step, change of radius). Add them all.'])(r); },
        hints: ['<code>2 * Math.PI * radius(x) / n</code>', 'In a loop: <code>slant += Math.hypot(d, radius((i + 1) * d) - radius(i * d))</code>, starting from 0.'],
      },
      {
        say: `<p>Paper shrinks a little as it dries, so wrap the mould in cling film or wax it, and let every batch dry for a day. Stiffen the outside: thin walls ring. Knock on it; you want a thud.</p>
          <p>Glass fibre is stiffer and quicker, and nastier. Before any of it:</p>
          <p><b>polyester resin</b> gives off styrene: work outside or with real extraction, with nitrile gloves, goggles and a mask with an organic vapour filter (a paper mask stops no vapour). Mixed resin gets hot, so mix little and never leave a full pot.
          The peroxide hardener can blind: goggles, always.<br><b>sanding</b> glass, MDF or filler: a P2 or P3 dust mask, and vacuum instead of sweeping.<br><b>the saw</b>: guard on, push stick, no gloves near a turning blade, ear protection.<br>
          <b>first test</b>: horns are far louder than boxes. Start with the volume at zero and don't stand in front.</p>`,
        quiz: { q: 'It is winter, you want to make a 40 cm horn on the kitchen table, and there are other people at home. What do you choose?', options: ['polyester and glass, with the window open a crack', 'polyester, wearing a dust mask', 'paper strips and wood glue, in layers over a few days', 'spray foam, carved to the shape inside'], answer: 2,
          why: 'Water-based glue and paper need no fumes and no mask until you sand. A dozen layers are stiff enough for a midrange horn.',
          wrong: { 0: 'Styrene is heavy and stays in the house. A crack is not extraction.', 1: 'A dust mask does not stop vapour at all.', 3: 'Foam is soft and full of holes: it swallows sound. As a mould for something else it is useful.' } },
        check: null,
      },
    ],
    outro: '<p>Seal every joint: a leak at the throat costs more than a crooked reflector. For looking at real builds, with drawings and measurements, William Cowan\'s pages at https://www.cowanaudio.com/ are a good read.</p>',
  },
  {
    id: 'horns-rear', title: 'horns behind the cone, and tapped horns', blurb: 'using both sides of the driver, and what it really gives', minutes: 30, bench: 'calc',
    steps: [
      {
        say: `<p>A cone makes sound on both sides, and a closed box throws one of them away. Two designs keep it.</p>
          <p>A <b>back-loaded</b> horn (left) lets the front of the cone play into the room and gives the back a long folded horn for the bass. Lowther made them in England after the war, and Shigeo Nagaoka's <em>swans</em>, with a small driver in a narrow
          head on a neck, are still built at home in numbers. A <b>tapped</b> horn (right) has the driver inside: one side near the closed throat, the other near the mouth.</p>`,
        fig: rear,
        quiz: { q: 'A back-loaded horn for a 10 cm driver has a mouth of 30 by 30 cm and stands on the floor against the wall. An advert says "true horn bass to 40 Hz". Your formula says?',
          options: ['true, since the path is long enough', 'the mouth works as a horn from about 160 Hz; below that it is a pipe with an echo', 'true, but only at low volume', 'no bass at all below 160 Hz'], answer: 1,
          why: 'C / √(4 π × 0.09 × 4) is about 161 Hz. Below that the box still helps, as a quarter-wave pipe does: a few strong peaks from its length. It can sound very nice. It just isn\'t what the advert says, and that matters when you try to improve it.',
          wrong: { 0: 'The length sets where the pipe rings. The mouth decides whether the wave gets out smoothly.', 2: 'The volume changes nothing about the size of the waves.', 3: 'Pipes with small mouths do make bass, at the frequencies where they ring.' } },
        check: null,
      },
      {
        say: `<p>The two sides of the cone move against each other: when the front pushes, the back pulls. The back also comes <code>long</code> metres later. Where the delay is half a wave, the two meet in step. Where it is a whole wave, they cancel.</p>
          <p><code>turn(degrees)</code> gives a pair of size 1 with that phase. One metre of path at <code>f</code> is <code>-360 * f / C</code> degrees.</p>`,
        task: `Write <code>both(f, long)</code>, the size of front minus late back, each of size 1. Then <code>hole(long)</code>, the first frequency where they cancel. Draw it for 2.2 m.`,
        code: `const both = (f, long) => 1\nconst hole = long => 0\n\nprint('first hole', hole(2.2))\nplot('front and back together', f => both(f, 2.2), 20, 600)\n`,
        solution: `const both = (f, long) =>\n  mag(sub([1, 0], turn(-360 * f * long / C)))\nconst hole = long => C / long\n\nprint('first hole', hole(2.2))\nplot('front and back together', f => both(f, 2.2), 20, 600)\n`,
        probe: { a: 'both(40, 2.2)', b: 'both(78, 2.2)', c: 'both(120, 3)', h: 'hole(2.2)' },
        check: both(wants(...[[40, 2.2], [78, 2.2], [120, 3]].map(([f, l], i) => ['abc'[i], 2 * Math.abs(Math.sin(PI * f * l / C)), `both(${f}, ${l})`, 1, 'Front is [1, 0]. Take off a pair of size 1, turned back by 360 degrees for each wavelength of path.']), ['h', C / 2.2, 'hole(2.2)', 1, 'They cancel when the path is one whole wave.']), plotted),
        hints: ['<code>sub([1, 0], turn(-360 * f * long / C))</code>, and its size with <code>mag</code>.', 'One whole wave in <code>long</code> metres: <code>C / long</code>.'],
      },
      {
        bench: 'lab',
        say: `<p>In a back-loaded horn you want the back sound in the bass, and <em>not</em> in the voice, where it comes late and makes holes and peaks. That's what the chamber between cone and throat is for. It's the front chamber of the last lesson on the
          other side, and here a big one is good: it swallows the high notes.</p>
          <p>The robin is a small made-up full-range driver. The dashed lines show the cone and the mouth on their own.</p>`,
        task: `Get bass from 50 Hz or lower. Above 400 Hz the sum may rise no more than 4 dB over the cone, and no hole below 400 Hz may be deeper than 20 dB.`,
        lab: { model: rearLab, at: { vc: 1, len: 2.2, st: 50 }, knobs: ['vc', 'len', 'st'] }, solution: { vc: 10, len: 1.8, st: 90 },
        check: s => s.lo > 50 ? `The bass starts at ${s.lo.toFixed(0)} Hz.` : s.midUp > 4 ? `Above 400 Hz the mouth still adds up to ${s.midUp.toFixed(1)} dB. What keeps high notes out of the horn?` : s.gap < -20 ? `The voice is calmer, but now there is a hole of ${s.gap.toFixed(0)} dB lower down. A change of length moves it, a wider throat fills it.` : true,
        hints: ['First the chamber: 8 litres or more.', 'Then a wider throat, about 90 cm², and a shorter horn of 1.8 m.'],
      },
      {
        say: `<p>You can move the holes and you can make them shallower, but you never lose them. It's the nature of this design: there are always two sources with a path between them. Rooms and stuffing soften it. People who love these boxes love them for
          the ease of one small driver without a crossover.</p>
          <p>The tapped horn turns the same sum into a tool. It's used only where the two sides <em>help</em>: from the frequency where the pipe is a quarter wave long, up to where the sum falls back to 1, no more than one side alone. Tom Danley made the idea known in the 2000s; relatives of it
          are decades older.</p>`,
        task: `Write <code>low(long)</code>, the quarter-wave frequency, and <code>high(long)</code>, the highest frequency in the first hump where <code>both</code> is still 1. By formula or by searching. Print them for a path of 2.6 m.`,
        code: `const both = (f, long) =>\n  mag(sub([1, 0], turn(-360 * f * long / C)))\n\nconst low = long => 0\nconst high = long => C / long\n\nprint(low(2.6), 'to', high(2.6), 'Hz')\n`,
        solution: `const both = (f, long) =>\n  mag(sub([1, 0], turn(-360 * f * long / C)))\n\nconst low = long => C / (4 * long)\n// the sum is 1 when the path is 5/6 of a wave\nconst high = long => 5 * C / (6 * long)\n\nprint(low(2.6), 'to', high(2.6), 'Hz')\n`,
        probe: { a: 'low(2.6)', b: 'high(2.6)', c: 'high(4)' },
        check: wants(['a', C / 10.4, 'low(2.6)', 1.5, 'A quarter of the wavelength is the path: C / f / 4 = long.'], ['b', 5 * C / 15.6, 'high(2.6)', 1.5, 'Walk up from the top of the hump, where the path is half a wave, until both(f, 2.6) falls to 1.'], ['c', 5 * C / 24, 'high(4)', 1.5]),
        hints: ['At half a wave the sum is 2, at a whole wave 0. Somewhere in between it is 1.', 'Search: start at <code>f = C / (2 * long)</code> and add 0.1 while <code>both(f, long) > 1</code>. Or: it is at five sixths of a wave.'],
      },
      {
        say: `<p>33 to 110 Hz: less than two octaves. In real ones the taper shifts both ends, and the driver matters as much as the wood. Builders who measured several drivers in the same tapped horn got quite different curves. So simulate with your own driver
          first; Hornresponse has a mode for it.</p>`,
        quiz: { q: 'What is the honest price of a tapped horn, next to a front-loaded one of the same volume?', options: ['none, it gets the output for free', 'a narrow band with sharp peaks above it, so it needs a steep low-pass', 'it can only be used outdoors', 'it needs two drivers'], answer: 1,
          why: 'In its band one driver does the work of several. Above it, both sides take turns helping and cancelling. A steep crossover, sometimes some foam in the path, keeps that out of hearing. The driver also sits in the horn, so it needs a stiff cone, and it is harder to reach.',
          wrong: { 0: 'Both sides of the cone share one path. That is clever, and it works only while their timing fits.', 2: 'Indoors, in a corner, they do very well.', 3: 'One driver, used on both sides.' } },
        check: null,
      },
      {
        say: `<p>One more test of your nose. A shop sells four "horns".</p>`,
        quiz: { q: 'Which description is right?', options: ['"A Karlson coupler is an exponential horn cut open": a tapering slot, so it loads like one', '"The horn amplifies the sound without power": free watts', '"Below the cutoff of its mouth, this back-loaded box works as a resonating pipe": modest and true', '"Our 1.5 m folded horn is flat to 20 Hz thanks to its special wood"'], answer: 2,
          why: 'That seller knows the difference between a horn and a pipe, and you can check the claim with a tape measure.',
          wrong: { 0: 'Its tube with a tapering slot is something else: the sound leaks out along the slot. It rings less than a plain pipe, but it is no horn.', 1: 'It improves the match, so more of the amplifier\'s power becomes sound. It adds none.', 3: 'A quarter wave at 20 Hz is 4.3 metres. No wood changes the speed of sound in air.' } },
        check: null,
      },
    ],
    outro: '<p>Both designs live from the timing of two sounds. For drawings, photographs and measurements of real tapped horns, see William Cowan\'s experiments at https://www.cowanaudio.com/.</p>',
  },
  {
    id: 'horns-beam', title: 'where the sound goes', blurb: 'constant directivity, bi-radial horns, and several drivers in one horn', minutes: 30, bench: 'calc',
    steps: [
      {
        say: `<p>Until now only the loudness counted. At high frequencies a horn does something else as well: it aims. A megaphone wins most of its level there, by sending the sound where people are and not to the ceiling.</p>
          <p>The gain of a beam that is <code>h</code> degrees wide and <code>v</code> degrees high is called Q:</p>
          <pre>Q = 180 / asin(sin(h/2) * sin(v/2))</pre>
          <p>asin (the angle that belongs to a sine) must come out in degrees here. In decibels, <code>10 * log10(Q)</code>, it is called the <b>directivity index</b>.</p>`,
        task: `Write <code>index(h, v)</code> in dB. Print it for 90 by 40 degrees and for 60 by 60. <code>Math.sin</code> wants radians and <code>Math.asin</code> gives them.`,
        code: `const rad = deg => deg * Math.PI / 180\n\nfunction index(h, v) {\n  const q = 1\n  return 10 * Math.log10(q)\n}\n\nprint(index(90, 40), index(60, 60))\n`,
        solution: `const rad = deg => deg * Math.PI / 180\n\nfunction index(h, v) {\n  const s = Math.sin(rad(h / 2)) * Math.sin(rad(v / 2))\n  const a = Math.asin(s)\n  const q = 180 / (a * 180 / Math.PI)\n  return 10 * Math.log10(q)\n}\n\nprint(index(90, 40), index(60, 60))\n`,
        probe: { a: 'index(90, 40)', b: 'index(60, 60)', c: 'index(180, 180)' },
        check: wants(['a', H.di(H.qOf(90, 40)), 'index(90, 40)', 1, 'Halve the angles first, and turn the asin back into degrees.'], ['b', H.di(H.qOf(60, 60)), 'index(60, 60)', 1], ['c', H.di(2), 'index(180, 180)', 1, 'Half of all space is a Q of 2: 3 dB.']),
        hints: ['<code>Math.asin(Math.sin(rad(h / 2)) * Math.sin(rad(v / 2)))</code> is in radians.', 'π / a is the same as 180 / (a in degrees).'],
      },
      {
        say: `<p>About 11 dB in front, without a single extra watt. An exponential horn does this unevenly: its beam gets narrower as the notes get higher, so whoever sits to the side hears a dull sound.</p>
          <p>A horn with nearly straight walls holds its angle, a <b>constant directivity</b> horn. But only above a frequency that depends on the size of the mouth in that direction. A rule from D. B. Keele's measurements in the 1970s, for a size in metres:</p>
          <pre>f = 25000 / (size * degrees)</pre>`,
        task: `Write <code>size(f, deg)</code>: how big the mouth must be to hold <code>deg</code> from <code>f</code> up. Print the width and the height of a horn that holds 90 by 40 degrees from 500 Hz.`,
        code: `const size = (f, deg) => 1\n\nprint('wide', size(500, 90), 'high', size(500, 40))\n`,
        solution: `const size = (f, deg) => 25000 / (f * deg)\n\nprint('wide', size(500, 90), 'high', size(500, 40))\n`,
        probe: { a: 'size(500, 90)', b: 'size(500, 40)', c: 'size(1000, 60)' },
        check: wants(['a', 25000 / 45000, 'size(500, 90)', 1, 'Swap f and size in the rule.'], ['b', 1.25, 'size(500, 40)', 1], ['c', 25 / 60, 'size(1000, 60)', 1]),
        hints: ['<code>25000 / (f * deg)</code>'],
      },
      {
        say: `<p>Surprise: the narrow direction needs the <em>bigger</em> size. 1.25 metres high for 40 degrees. Look at the big horns in a cinema or stadium with this in mind.</p>`,
        quiz: { q: 'A shop sells a horn 28 cm wide and 12 cm high, "90 by 40 degrees from 1 kHz". What do you expect?', options: ['just that', 'the height holds 40 degrees only from about 5 kHz; lower down it sprays up and down', 'the width is the problem, the height is fine', 'the horn is quieter than others'], answer: 1,
          why: '25000 / (0.12 × 40) is 5200 Hz. The width holds 90 degrees from about 1000 Hz, so half of the advert is honest.',
          wrong: { 0: 'Put both sizes into the rule, one after the other.', 2: 'The other way round: 25000 / (0.28 × 90) is about 990 Hz.', 3: 'Perhaps, but the sizes say nothing about that.' } },
        check: null,
      },
      {
        say: `<p>Now a bill that surprises every first-time builder. A compression driver gives constant power up to its own mass corner, 3 to 4 kHz, and falls by 6 dB an octave above it. In an old horn you don't notice: the beam narrows and
          the level straight ahead stays up. A constant-directivity horn doesn't narrow, so now you hear the fall.</p>
          <p>The lift you need is <code>10 * log10(1 + (f / corner)²)</code> dB.</p>
          <p>This program is meant to correct a driver with a 3500 Hz corner. The highs have become much too weak instead.</p>`,
        task: `Repair <code>lift(f)</code>, and put in <code>power</code> how many times more power the driver gets at 14 kHz than at the bottom.`,
        code: `const corner = 3500\nconst fall = f => -10 * Math.log10(1 + (f / corner) ** 2)\nconst lift = f => fall(f)\nconst power = 1\n\nplot('driver plus lift, dB', {\n  driver: fall,\n  corrected: f => fall(f) + lift(f),\n}, 500, 20000)\nprint('at 14 kHz', lift(14000), 'dB,', power, 'times')\n`,
        solution: `const corner = 3500\nconst fall = f => -10 * Math.log10(1 + (f / corner) ** 2)\nconst lift = f => -fall(f)\nconst power = 10 ** (lift(14000) / 10)\n\nplot('driver plus lift, dB', {\n  driver: fall,\n  corrected: f => fall(f) + lift(f),\n}, 500, 20000)\nprint('at 14 kHz', lift(14000), 'dB,', power, 'times')\n`,
        probe: { a: 'lift(14000)', b: 'lift(500)', p: 'power' },
        check: wants(['a', 10 * Math.log10(17), 'lift(14000)', 1, 'The lift has to undo the fall. Look at the sign.'], ['b', 10 * Math.log10(1 + (500 / 3500) ** 2), 'lift(500)', 1], ['p', 17, 'power', 2, 'From decibels back to power: 10 to the power of dB / 10.']),
        hints: ['Two falls on top of each other. One of them must turn round.', '<code>10 ** (lift(14000) / 10)</code>'],
      },
      {
        say: `<p>17 times the power at 14 kHz. Music has little up there, or tweeters would burn.</p>
          <p>The last idea in this chapter: <b>several drivers in one horn</b>. A compression driver sits at the tip of a straight-walled horn. A little further on, four midrange drivers play through holes in the walls. Danley's Unity and Synergy horns work this way, and it all seems to come from one spot.</p>
          <p>The distance matters. A wave from the holes also runs back to the tip, bounces, and returns. If that way there and back is half a wave, it cancels what the holes send out. So the holes must sit closer than</p>
          <pre>C / (4 f)</pre><p>to the tip for every <code>f</code> up to the crossover.</p>`,
        task: `Write <code>holes(f, deg)</code> giving <code>[distance, width]</code> in metres: the farthest place for the holes with a crossover at <code>f</code>, and how wide the horn is there. The throat is 0.025 m wide, and <code>deg</code> is the whole angle between two straight walls.`,
        code: `const throat = 0.025\nfunction holes(f, deg) {\n  const far = 0.13\n  return [far, throat]\n}\n\nprint(holes(1200, 60))\n// somebody drilled at 13 cm. their hole in the sound:\nprint(C / (4 * 0.13), 'Hz')\n`,
        solution: `const throat = 0.025\nfunction holes(f, deg) {\n  const far = C / (4 * f)\n  const lean = Math.tan(deg / 2 * Math.PI / 180)\n  return [far, throat + 2 * far * lean]\n}\n\nprint(holes(1200, 60))\n// somebody drilled at 13 cm. their hole in the sound:\nprint(C / (4 * 0.13), 'Hz')\n`,
        probe: { a: 'holes(1200, 60)[0]', b: 'holes(1200, 60)[1]', c: 'holes(900, 90)[1]' },
        check: r => { const w = (f, d) => 0.025 + 2 * C / 4 / f * Math.tan(d / 2 * PI / 180); return wants(['a', C / 4800, 'holes(1200, 60)[0]', 1, 'A quarter of the wavelength at the crossover.'], ['b', w(1200, 60), 'holes(1200, 60)[1]', 1, 'Each wall leans out by half the angle, and there are two of them.'], ['c', w(900, 90), 'holes(900, 90)[1]', 1])(r); },
        hints: ['<code>C / (4 * f)</code>', 'One wall moves out by <code>far * Math.tan(half the angle)</code>, in radians.'],
      },
      {
        say: `<p>Seven centimetres from the tip, where the horn is just under 11 wide: tight, for four drivers. That's why the crossover in such horns lies near 1 kHz, and why the midranges speak through small holes with a chamber behind. That chamber with its hole is a low-pass too, and it
          takes away distortion from the midranges.</p>
          <p>Older ways to spread high notes: the <b>multicell</b>, a bunch of small horns side by side (1930s cinemas); the <b>diffraction slot</b>, a narrow slit that throws sound wide before the walls catch it; the <b>bi-radial</b>, whose walls curve along two
          arcs so that both angles stay even (JBL, about 1980).</p>`,
        quiz: { q: 'You want smooth sound for four people on a sofa, from 800 Hz up, at normal volume. Which one?', options: ['a multicell, since it covers the widest area', 'a diffraction slot horn, since stadiums use it', 'a round or bi-radial horn without a slot, with a rounded mouth and some equalising', 'any exponential horn, aimed at the middle of the sofa'], answer: 2,
          why: 'No sudden edge inside means few reflections. You pay with a lift in the highs, which costs little at home.',
          wrong: { 0: 'Its cells overlap in stripes at high frequencies, and between two stripes the sound dips.', 1: 'The slot is an edge, and part of the wave turns back there. In a stadium the even angle is worth it.', 3: 'The one in the middle is happy. At the ends the highs fade as the beam narrows.' } },
        check: null,
      },
    ],
    outro: '<p>To see a Unity horn from behind, with all its drivers, and built into a living-room wall, look at https://www.cowanaudio.com/. What\'s left is to put it all together.</p>',
  },
  {
    id: 'horns-capstone', title: 'design a whole horn', blurb: 'from the data sheet to a cutting list and a test plan', minutes: 45, bench: 'calc',
    steps: [
      {
        say: `<p>The job: a youth club with one free corner. They want a bass horn from 60 Hz to a crossover at 250 Hz, loud, made of plywood, that two people can carry. Three drivers are on offer.</p>
          <pre>       fs    qes    vas     cone\nA    42 Hz  0.33   80 L   520 cm²\nB    22 Hz  0.60  250 L   850 cm²\nC    90 Hz  0.20    9 L   220 cm²</pre>
          <p>Work out throat and top for each, on paper or in an earlier step.</p>`,
        quiz: { q: 'Which one, and why?', options: ['A: throat about 200 cm², ratio 2.6, top at 255 Hz', 'B: the biggest cone and the lowest fs, so the deepest bass', 'C: the strongest motor and the highest top', 'A or B, the horn evens them out'], answer: 0,
          why: 'A fits on every count. In a horn the cutoff decides how low it goes, not the fs of the driver.',
          wrong: { 1: 'B wants a throat of 600 cm² and falls off from 73 Hz. A weak motor.', 2: 'C wants a throat of 30 cm²: a ratio above 7, too much for a paper cone. It would suit a midrange horn.', 3: 'The horn can not change a qes of 0.6.' } },
        check: null,
      },
      {
        say: `<p>You take the crane, which is close to A. Now write the program that you'd really use: from a driver, a cutoff and a place to every size.</p>
          <p>Everything in metres, square metres and cubic metres:<br><code>st</code> the matched throat<br><code>sm</code> the full mouth for that place<br><code>long</code> the length<br><code>vb</code> the back box that cancels<br><code>vc</code> the largest front chamber that passes 500 Hz<br>
          <code>all</code> the air in the horn and both chambers</p>`,
        task: `Write <code>design(d, fc, parts)</code>, giving an object with those six. Try it with the crane at 60 Hz in a corner.`,
        code: `function design(d, fc, parts) {\n  const m = 4 * Math.PI * fc / C\n  const st = d.sd\n\n  return { st }\n}\n\nconst h = design(drivers.crane, 60, 8)\nfor (const k in h) print(k, h[k])\n`,
        solution: `function design(d, fc, parts) {\n  const m = 4 * Math.PI * fc / C\n  const st = 2 * Math.PI * d.fs * d.qes * d.vas / C\n  const sm = (C / fc) ** 2 / (4 * Math.PI) / parts\n  const long = Math.log(sm / st) / m\n  const vb = 1 / (2 * Math.PI * fc / (st * C) - 1 / d.vas)\n  const vc = C * st / (2 * Math.PI * 500)\n  const all = (sm - st) / m + vb + vc\n  return { st, sm, long, vb, vc, all }\n}\n\nconst h = design(drivers.crane, 60, 8)\nfor (const k in h) print(k, h[k])\n`,
        probe: { a: 'design(drivers.crane, 60, 8)', b: 'design(drivers.wren, 80, 4)' },
        check: r => { if (r.error) return 'It stopped: ' + r.error;
          for (const [k, name, fc, parts] of [['a', 'crane', 60, 8], ['b', 'wren', 80, 4]]) {
            const d = drivers[name], st = H.bestThroat(d), sm = H.mouthArea(fc, parts), vb = H.backBox(d, st, fc), vc = C * st / (1000 * PI), what = `design(drivers.${name}, ${fc}, ${parts})`, v = r.values[k];
            if (r.errors[k] || !v) return `I tried <code>${what}</code> and got ${r.errors[k] || 'nothing'}.`;
            const right = { st, sm, long: H.hornLength(st, sm, fc), vb, vc, all: H.volume(H.expo(st, fc), H.hornLength(st, sm, fc)) + vb + vc };
            for (const q in right) if (!near(v[q], right[q], 2)) return `<code>${what}</code>: <code>${q}</code> is ${typeof v[q] === 'number' ? +v[q].toPrecision(3) : 'missing'}, and I expect about ${+right[q].toPrecision(3)}. ${{ st: 'Lesson 6, first step.', sm: 'Lesson 5, first step.', long: 'Lesson 2: the logarithm of mouth over throat, divided by m.', vb: 'Lesson 6: the back box that cancels. In cubic metres here.', vc: 'Lesson 6: the front chamber for 500 Hz, in cubic metres.', all: '(sm - st) / m, plus both chambers.' }[q]}`;
          } return true; },
        hints: ['You have written every line of this before. Lesson 2 for the length and the air, lesson 5 for the mouth, lesson 6 for the rest.', 'The back box: <code>1 / (2 * Math.PI * fc / (st * C) - 1 / d.vas)</code>'],
      },
      {
        bench: 'lab',
        say: `<p>Formulas give the start, the simulation has the last word. All the sliders are yours now. Put your numbers in, then see what you can save.</p>`,
        task: `Meet the wishes: from 56 Hz or lower to 400 Hz or higher, at least 110 dB, no more than 170 litres of air, and at 100 watts the cone travels no more than 7 mm.`,
        lab: { model: driveLab, at: { fc: 80, st: 450, sm: 0.15, vb: 120, vc: 5, place: 2 }, knobs: ['fc', 'st', 'sm', 'vb', 'vc', 'place'] }, solution: { fc: 60, st: 223, sm: 0.32, vb: 28, vc: 0.5, place: 3 },
        check: s => s.lo > 56 ? `It starts at ${s.lo.toFixed(0)} Hz. That is up to the flare, the mouth and the corner.` : s.hi < 400 ? `The top ends at ${s.hi.toFixed(0)} Hz. Look at the front chamber and the throat.` : s.level < 110 ? `${s.level.toFixed(0)} dB. More mirrors, or a better matched throat.` : s.litres > 170 ? `${Math.round(s.litres)} litres. The back box and the mouth cost most.` : s.x > 7 ? `The cone travels ${s.x.toFixed(1)} mm. A stiffer (smaller) back box holds it.` : true,
        hints: ['Begin with the numbers your design( ) printed.', 'Flare 60, throat 223, mouth 0.32, back box 28, front chamber 0.5, corner.'],
      },
      {
        say: `<p>Now the saw. The horn is 0.564 m wide inside. Divide the length into <code>n</code> equal stretches. In each, one board lies flat and one leans, straight from the channel height at its start to the height at its end.</p>`,
        task: `Write <code>boards(n)</code>: a list with one <code>[h0, h1, leaning]</code> for each stretch, in whole millimetres (<code>Math.round</code>).`,
        code: `const st = 0.0223, long = 1.2, w = 0.564\nconst m = 4 * Math.PI * 60 / C\nconst height = x => st * Math.exp(m * x) / w\n\nfunction boards(n) {\n  const list = []\n\n  return list\n}\n\nfor (const b of boards(4)) print(b)\n`,
        solution: `const st = 0.0223, long = 1.2, w = 0.564\nconst m = 4 * Math.PI * 60 / C\nconst height = x => st * Math.exp(m * x) / w\n\nfunction boards(n) {\n  const list = [], d = long / n\n  for (let i = 0; i < n; i++) {\n    const h0 = height(i * d), h1 = height((i + 1) * d)\n    const lean = Math.hypot(d, h1 - h0)\n    list.push([h0, h1, lean].map(v => Math.round(v * 1000)))\n  }\n  return list\n}\n\nfor (const b of boards(4)) print(b)\n`,
        probe: { a: 'boards(4)', b: 'boards(3)' },
        check: r => { if (r.error) return 'It stopped: ' + r.error; const ht = x => 0.0223 * Math.exp(H.flare(60) * x) / 0.564 * 1000;
          for (const [k, n] of [['a', 4], ['b', 3]]) { const v = r.values[k], d = 1.2 / n; if (!Array.isArray(v) || v.length !== n) return `<code>boards(${n})</code> should give a list of ${n} stretches${Array.isArray(v) ? `, and has ${v.length}` : ''}.`;
            for (let i = 0; i < n; i++) { const a = ht(i * d), b = ht((i + 1) * d), want = [a, b, Math.hypot(d * 1000, b - a)]; for (let j = 0; j < 3; j++) if (!(Math.abs(v[i]?.[j] - want[j]) < 1.01)) return `<code>boards(${n})</code>, stretch ${i + 1}: ${['the height at its start', 'the height at its end', 'the leaning board'][j]} should be about ${Math.round(want[j])} mm, and it is ${v[i]?.[j] ?? 'missing'}.`; } }
          return true; },
        hints: ['Stretch <code>i</code> runs from <code>i * d</code> to <code>(i + 1) * d</code>, with <code>d = long / n</code>.', 'The leaning board: <code>Math.hypot(d, h1 - h0)</code>. Multiply by 1000 at the end.'],
      },
      {
        say: `<p>The horn is glued, screwed and sealed. The simulation assumed stiff walls, no leaks and perfect bends. Your box has its own opinion.</p>`,
        quiz: { q: 'In what order do you test it?', options: ['full power first, to break it in, then measure', 'impedance at low level, then a quiet sweep with the filter on, then louder', 'listen to a favourite record, and measure only if it sounds wrong', 'measure the level at 60 Hz, and if that fits the simulation, done'], answer: 1,
          why: 'The impedance curve costs a resistor and five minutes, and it shows leaks and a wrong chamber before anything can break: compare its humps with the curve in the lab. Then a quiet sweep, with the high-pass set, listening for rattles. Only then turn it up.',
          wrong: { 0: 'If a joint leaks or the filter is off, you find out by the smell of the coil.', 2: 'Ears forgive much and get used to the rest. Listen afterwards, with the measurement next to you.', 3: 'One frequency can fit by accident. A hole at 180 Hz would stay hidden.' } },
        check: null,
      },
    ],
    outro: '<p>You have designed a horn from a data sheet, checked it with a method you wrote yourself, and turned it into boards. To go on: Jack Dinsdale\'s articles "Horn loudspeaker design" (Wireless World, 1974), Harry Olson\'s "Acoustical Engineering", Bruce Edgar\'s articles in Speaker Builder, and Hornresponse by David McBean. Real builds, measured, are at https://www.cowanaudio.com/.</p>',
  },
];
export const hornPuzzles = [
  {
    id: 'horns-too-short', title: 'the horn that came out short', bench: 'calc',
    say: `<p>A friend's program for exponential horns always gives lengths that are too small. The formula in the comment is right.</p><p>For 0.01 to 0.3 m² at 100 Hz the horn must be 93 cm long.</p>`,
    task: `Repair <code>long(st, sm, fc)</code>.`,
    code: `// length = ln(sm / st) / m, with m = 4 π fc / C\nfunction long(st, sm, fc) {\n  const m = 4 * Math.PI * fc / C\n  return Math.log10(sm / st) / m\n}\nprint(long(0.01, 0.3, 100))\n`,
    solution: `// length = ln(sm / st) / m, with m = 4 π fc / C\nfunction long(st, sm, fc) {\n  const m = 4 * Math.PI * fc / C\n  return Math.log(sm / st) / m\n}\nprint(long(0.01, 0.3, 100))\n`,
    probe: { a: 'long(0.01, 0.3, 100)', b: 'long(0.02, 0.33, 60)' },
    check: wants(['a', H.hornLength(0.01, 0.3, 100), 'long(0.01, 0.3, 100)', 1, 'How many times too short is it? That number is the ln of something.'], ['b', H.hornLength(0.02, 0.33, 60), 'long(0.02, 0.33, 60)', 1]),
    hints: ['It is 2.303 times too short, and that is ln(10).', 'ln is <code>Math.log</code>.'],
  },
  {
    id: 'horns-reading-wood', title: 'read an old bass bin', bench: 'calc',
    say: `<p>In a cellar stands an old folded bass bin without a label. You measured the channel along its middle: the distance from the throat in metres, and the area in m². It is an exponential horn, more or less.</p>`,
    task: `Put in <code>cutoff</code> the frequency of its flare and in <code>mouth</code> the frequency its mouth supports on the floor of a hall (two parts). In <code>boxes</code>: how many of them must stand side by side before the shared mouth fits the cutoff? A few per cent of tolerance is fine.`,
    code: `const wood = [\n  [0, 0.050], [0.25, 0.081], [0.5, 0.127],\n  [0.75, 0.206], [1.05, 0.360],\n]\nconst cutoff = 0\nconst mouth = 0\nconst boxes = 1\nprint(cutoff, mouth, boxes)\n`,
    solution: `const wood = [\n  [0, 0.050], [0.25, 0.081], [0.5, 0.127],\n  [0.75, 0.206], [1.05, 0.360],\n]\nconst [x, sm] = wood[4], st = wood[0][1]\nconst m = Math.log(sm / st) / x\nconst cutoff = m * C / (4 * Math.PI)\nconst mouth = C / Math.sqrt(4 * Math.PI * sm * 2)\nconst boxes = Math.ceil((mouth / cutoff) ** 2)\nprint(cutoff, mouth, boxes)\n`,
    probe: { a: 'cutoff', b: 'mouth', n: 'boxes' },
    check: wants(['a', Math.log(7.2) / 1.05 * C / (4 * PI), 'cutoff', 4, 'From throat and mouth and the way between them you get m, and from m the cutoff.'], ['b', C / Math.sqrt(4 * PI * 0.72), 'mouth', 2, 'The honest frequency of a mouth, with parts = 2.'], ['n', 5, 'boxes', 0.1, 'Area goes with the square of the wavelength. How many times too small is the mouth?']),
    hints: ['<code>m = Math.log(sm / st) / length</code>, <code>cutoff = m * C / (4 * Math.PI)</code>.', 'The mouth has to grow by <code>(mouth / cutoff) ** 2</code>. Whole boxes only.'],
  },
];
