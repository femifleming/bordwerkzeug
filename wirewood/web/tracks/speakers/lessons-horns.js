// The horns chapter. Every number a check asks for comes out of horns.js, which tests/speakers-horns.test.mjs holds
// against the textbooks. Drawings and slider labs: horns-bench.js.
import { wants, near } from './calc.js';
import * as H from './horns.js';
import { C, RHO, drivers, derive, mag, freqs } from './model.js';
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
    chapter: 'horns', chapterNote: 'the flare, the mouth, the driver behind it: simulate a horn yourself, fold it, and design a whole one',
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
];
export const hornPuzzles = [];
