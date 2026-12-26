// hydra, going deep: time, sound, playing live, and a whole piece
import { fill } from '../../core/fill.js';
import { cues } from './engine.js';
import { ran, same, pic, want, diff, middle, bright, share, spread, chroma, sketch, still, flashes, film, calm, n2 } from './see.js';
const S = String.raw;

/** the size of the light, picture by picture, while a pretend sound plays */
const sizes = (r, sound, from = 1.2, to = 5) => film(r.code, to, { fps: 30, every: 1 / 30, sound }).filter(p => p.t >= from).map(p => middle(p).size);
const range = v => [Math.min(...v), Math.max(...v)];
const jump = v => Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])));

// ------------------------------------------------------------------ the piece
const OPEN = S`fade = () => Math.min(1, Math.max(0, (24 - time) / 4))

osc(6, 0.03, 0.8)
  .modulate(noise(2, 0.1), 0.3)
  .color(0.2, 0.3, 0.6)
  .out()
`;
const MIDDLE = S`
// at 8
osc(12, 0.05, 1.2)
  .modulate(noise(3, 0.2), 0.3)
  .mult(shape(5, 0.8, 0.3).rotate(() => time * 0.2))
  .out()
`;
const END = S`
// at 16
src(o0).scale(1.02)
  .blend(voronoi(6, 0.3).color(1, 0.5, 0.2), 0.08)
  .out(o0)
src(o0).color(fade, fade, fade).out(o1)
render(o1)
`;
/** one small picture a second */
function reel(code, to) {
  const s = sketch(code, { w: 48, h: 27 }), all = [];
  if (!s.ok) return { error: (s.line ? `Line ${s.line}: ` : '') + s.error };
  for (let t = 1; t <= to; t++) { while (s.clock < t - 1e-6) s.step(1 / 15); all.push({ w: 48, h: 27, d: s.pixels().slice(), t }); }
  return s.errors.length ? { error: (s.line ? `Line ${s.line}: ` : '') + s.error } : { all };
}
const PARTS = ['opening', 'middle', 'end'];
/** what a piece needs, up to its n-th part of eight seconds; null when all is well */
function piece(r, n) {
  if (!r.ok) return ran(r);
  const { all, error } = reel(r.code, n * 8 + (n === 3 ? 1 : 0)); if (error) return error;
  const last = n === 3 ? 20 : n * 8;
  for (const p of all) if (p.t <= last && bright(p) < 0.01) return `At second ${p.t} the screen is black.`;
  for (let k = 0; k < n; k++) {
    const a = all[k * 8 + 2], b = all[k * 8 + 6];
    if (diff(a, b) < 0.01) return `The ${PARTS[k]} hardly changes between second ${a.t} and ${b.t}.`;
    if (k) {                                                  // the same second, had the cues of this part never come
      const old = cues(r.code).filter(c => c.at < k * 8 - 2).map(c => `// at ${c.at}\n${c.code}`).join('\n');
      if (diff(all[k * 8 - 3], b) < 0.15 && diff(reel(old, b.t).all[b.t - 1], b) < 0.05) return `The ${PARTS[k]} looks almost the same as the part before it.`;
    }
  }
  if (bright(all[4]) > 0.45) return `The opening is bright (${n2(bright(all[4]))}). Leave room for later: under 0.45.`;
  if (n === 3 && bright(all[24]) > 0.02) return `At second 25 there is still light (${n2(bright(all[24]))}). Let it fade to black by second 24.`;
  const f = flashes(r.code, n * 8, { fps: 15 }); if (f > 3) return `The flash meter counts ${f} flashes in one second. Three is the limit.`;
  return null;
}

export default [
  {
    id: 'clock', title: 'beats, envelopes, flashes', minutes: 22, bench: 'hydra', lang: 'hydra',
    blurb: 'Set the tempo, shape each beat, measure what is safe, and smooth out a nervous hand.',
    steps: [
      {
        say: S`<p>Lists move on once per beat, and <code>bpm</code> says how many beats fit in a minute. Hydra starts at 30, so 2 seconds each. You set it like any variable, on a line of its own.</p>`,
        task: 'Let the figure change once a second.',
        ...fill('⟪bpm = 60\n¦⟫shape([3, 4, 5, 6], 0.4).out()'),
        check: r => { const no = ran(r); if (no) return no; const p = [0.2, 0.8, 1.2, 1.8, 2.2].map(t => pic(r, t)); return diff(p[0], p[1]) > 0.002 || diff(p[2], p[3]) > 0.002 ? 'It changes within one second.' : diff(p[1], p[2]) < 0.002 || diff(p[3], p[4]) < 0.002 ? 'After a second it is still the same figure.' : true; },
        hints: ['60 beats in 60 seconds.', '<code>bpm = 60</code> above the chain. Or <code>.fast(2)</code> behind the list.'],
      },
      {
        say: S`<p>Two lists of different lengths drift through each other: <code>shape([3, 4, 5]).rotate([0, 0.2, 0.4, 0.6])</code>. Musicians know this from rhythms of three against four.</p>`,
        quiz: { q: 'After how many beats does that pair start again from the beginning?', options: ['4', '7', '12'], answer: 2,
          why: 'It has to be a multiple of 3 and of 4, and 12 is the first one. A list of 5 and one of 7 give 35: a lot of change for twelve numbers.',
          wrong: { 0: 'After 4 beats the angles start again, but the figure is at its second.', 1: 'Lengths don\'t add up. After 7 beats neither list is at its start.' } },
      },
      {
        say: S`<p>This square should visit four places. It stands still: <code>scrollX(1)</code> is a whole screen, and brings it back where it was. <code>.fit(low, high)</code> squeezes a list into a range and keeps the proportions.</p>`,
        task: 'Fit the list between -0.3 and 0.3.',
        ...fill('bpm = 60\nshape(4, 0.2).scrollX([0, 1, 2, 3]⟪.fit(-0.3, 0.3)¦⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const x = [0.5, 1.5, 2.5, 3.5].map(t => middle(pic(r, t)).x), k = new Set(x.map(v => Math.round(v * 20))).size; return k < 4 ? `I find it in ${k} place${k > 1 ? 's' : ''}.` : Math.abs(Math.max(...x) - 0.8) < 0.03 && Math.abs(Math.min(...x) - 0.2) < 0.03 ? true : `It goes from x ${n2(Math.min(...x))} to ${n2(Math.max(...x))}; I expected 0.2 to 0.8.`; },
        hints: ['Behind the closing square bracket, like <code>.smooth()</code>.'],
      },
      {
        say: S`<p>In a synth, an <b>envelope</b> gives each note its shape: a hard start that dies away. You can write one. <code>time * bpm / 60</code> counts beats, <code>% 1</code> keeps only the part after the point, so it climbs from 0 to 1 within each beat. One minus that falls from 1 to 0.</p>`,
        task: 'Make <code>hit</code> jump to 1 on each beat and fall to 0 until the next.',
        ...fill(S`bpm = 60
let hit = () => ⟪1 - time * bpm / 60 % 1¦0⟫
shape(6, 0.25).scale(() => 1 + hit()).out()`),
        check: r => { const no = ran(r); if (no) return no; const z = [1.1, 1.5, 1.9, 2.1, 2.5, 2.9].map(t => middle(pic(r, t)).size); return z[0] > z[1] * 1.15 && z[1] > z[2] * 1.15 && z[3] > z[4] * 1.15 && z[4] > z[5] * 1.15 ? true : jump(z) < 0.002 ? 'The size never changes.' : z[0] < z[2] ? 'It grows during the beat. Turn it round.' : 'It doesn\'t fall evenly from beat to beat.'; },
        hints: ['<code>%</code> gives the rest: 2.7 % 1 is 0.7.', '<code>1 - time * bpm / 60 % 1</code>'],
      },
      {
        say: S`<p>Now the safety rule with numbers. A <b>flash</b> is light going up and down again by a tenth of full brightness or more. It counts when it covers a good part of the view, about a quarter. Three a second is the limit, and strong red is worse.</p>
<p>This sketch is 2 flashes a second. That is allowed, and still unpleasant in a dark room for a whole song. You can show the same beat with no flash at all.</p>`,
        task: 'Keep the beat visible and bring the flash count to 0: move or resize something small on a ground that stays calm.',
        ...fill(S`bpm = 120
let hit = () => 1 - time * bpm / 60 % 1
⟪solid(0.1, 0.1, 0.3)
  .add(shape(4, 0.2).scale(() => 1 + hit() * 0.6))
  .out()¦solid(hit, hit, hit).out()⟫`),
        check: r => { const no = ran(r, { flat: true }); if (no) return no; const f = flashes(r.code, 5); return f > 0 ? `The meter still counts ${f} flash${f > 1 ? 'es' : ''} in a second.` : diff(pic(r, 2.05), pic(r, 2.45)) < 0.003 ? 'No flashes, but no beat either.' : true; },
        hints: ['A dark <code>solid</code> as the ground, and a small <code>shape</code> added to it.', 'Give the hit to its scale: <code>.scale(() =&gt; 1 + hit() * 0.6)</code>.'],
      },
      {
        say: S`<p>Hydra calls a function named <code>update</code> before each picture, if you make one. There you can keep a number of your own. The square follows the pointer, and copies every twitch of the hand.</p>
<p>Instead of jumping to the goal, go a part of the way each time: <code>x = x + (goal - x) * 0.1</code>. Far away it is quick, close by it is gentle.</p>`,
        task: 'Let the square glide after the pointer.',
        ...fill(S`let x = 0.5
update = () => {
  let goal = mouse.x / width
  x = ⟪x + (goal - x) * 0.1¦goal⟫
}
shape(4, 0.2).scrollX(() => 0.5 - x).out()`),
        check: r => {
          const no = ran(r, { t: 0.1, flat: true }); if (no) return no;
          const s = sketch(r.code, { mouse: { x: 0, y: 0 } }); s.scope.mouse.x = 0.3 * s.scope.width; still(s, 2);
          s.scope.mouse.x = 0.7 * s.scope.width; const a = middle(still(s, 2.15)).x, b = middle(still(s, 5)).x;
          return Math.abs(b - 0.7) > 0.05 ? `The pointer is at 0.7, and after three seconds the square is at ${n2(b)}.` : a > 0.65 ? 'It is there at once. It should need a moment.' : a < 0.31 ? 'It hardly sets off.' : true;
        },
        hints: ['Start from the old x and add a tenth of what is missing.', '<code>x + (goal - x) * 0.1</code>'],
      },
    ],
    outro: '<p>Time from a clock is steady. Time from a drummer is next.</p>',
  },
  {
    id: 'sound', title: 'pictures that listen', minutes: 20, bench: 'hydra', lang: 'hydra',
    blurb: 'The microphone as a set of numbers, and how to keep it from making a mess.',
    steps: [
      {
        sound: 'beat',
        say: S`<p>Hydra listens to the microphone and splits the sound into bands, from low to high. <code>a.fft[0]</code> is the lowest, where a kick drum lives. <code>a.fft[3]</code> is the highest. FFT is the name of the sum that does the splitting.</p>
<p>In this bench the microphone is a pretend one: a kick, a hi-hat and a bass, without any sound. The bars show the four bands. The numbers are about 0 in silence and can go above 1.</p>`,
        task: 'Let the circle jump with the kick. The line is nearly right, but it listens only once.',
        ...fill('shape(99, 0.2).scale(⟪() => 1 + a.fft[0]¦1 + a.fft[0]⟫).out()'),
        check: r => { const no = ran(r, { o: { sound: 'beat' } }); if (no) return no; const [lo, hi] = range(sizes(r, 'beat')); return hi > lo * 1.4 ? true : 'The circle doesn\'t move with the sound.'; },
        hints: ['What made <code>time</code> move in an earlier lesson?', '<code>() =&gt; 1 + a.fft[0]</code>'],
      },
      {
        sound: 'beat',
        say: S`<p><code>a.setBins(6)</code> splits the sound into six bands instead of four. More bands tell instruments apart better, and each holds less.</p>`,
        quiz: { q: 'A hi-hat ticks above a deep bass. With four bands, which number follows only the hi-hat?', options: ['a.fft[4]', 'a.fft[3]', 'a.fft[0]'], answer: 1,
          why: 'Lists count from 0, so the highest of four bands is number 3.',
          wrong: { 0: 'There is no number 4: the four are 0, 1, 2 and 3.', 2: 'That is the lowest band, with the bass and the kick.' } },
      },
      {
        sound: 'beat',
        say: S`<p>Raw sound is nervous. <code>a.setSmooth(amount)</code> mixes each new value with the one before: 0 takes everything new, 0.9 keeps nine tenths of the old. It is the trail of the feedback lesson, for a number.</p>`,
        task: 'Calm the circle down with a smoothing of 0.9. It should still swell with the kick.',
        ...fill('⟪a.setSmooth(0.9)\n¦⟫shape(99, 0.3).scale(() => 1 + a.fft[0]).out()'),
        check: r => { const no = ran(r, { o: { sound: 'beat' } }); if (no) return no; const v = sizes(r, 'beat'), raw = sizes({ code: 'shape(99, 0.3).scale(() => 1 + a.fft[0]).out()' }, 'beat'), [lo, hi] = range(v); return jump(v) > jump(raw) * 0.4 ? 'It still jumps nearly as hard as before.' : hi < lo * 1.04 ? 'Now it doesn\'t react at all.' : true; },
        hints: ['<code>a.setSmooth(0.9)</code> on its own line above the chain.'],
      },
      {
        sound: 'drone',
        say: S`<p>Every room hums: fans, amplifiers, talk. Two settings deal with that. <code>a.setCutoff(c)</code> is taken off first, so everything quieter than c becomes 0. Then it is divided by <code>a.setScale(s)</code>. The defaults are 2 and 10.</p>
<p>The pretend microphone hears a steady hum now, and the circle swells without any music. Use the menu under the picture to switch between hum and beat.</p>`,
        task: 'Set the cutoff so that the hum does nothing, while the beat still moves the circle.',
        ...fill('⟪a.setCutoff(16)\n¦⟫shape(99, 0.2).scale(() => 1 + a.fft[0]).out()'),
        check: r => { const no = ran(r, { o: { sound: 'drone' } }); if (no) return no; const still0 = middle(want('shape(99, 0.2).out()')).size, d = range(sizes(r, 'drone')), b = range(sizes(r, 'beat')); return d[1] > still0 * 1.05 ? 'The hum still makes the circle larger.' : b[1] < b[0] * 1.15 ? 'The hum is gone, and so is the beat: the cutoff is too high.' : true; },
        hints: ['Go up from 2 in steps, and try both sounds.', 'Look for a number between the hum and the kick, somewhere above 15.'],
      },
      {
        sound: 'beat',
        say: S`<p>Hydra also guesses beats. When the total loudness <code>a.vol</code> passes <code>a.beat.threshold</code>, it calls your function <code>a.onBeat</code>. The default threshold is 40, and this drummer never gets much above 25. So nothing happens.</p>`,
        task: 'Set the threshold so that the square turns one step on every kick.',
        ...fill(S`let steps = 0
a.beat.threshold = ⟪12¦40⟫
a.onBeat = () => { steps = steps + 1 }
shape(4, 0.4).rotate(() => steps * 0.2).out()`),
        check: r => { const no = ran(r, { o: { sound: 'beat' } }); if (no) return no; const f = film(r.code, 6, { fps: 30, every: 1 / 30, sound: 'beat' }); let k = 0; for (let i = 1; i < f.length; i++) if (diff(f[i], f[i - 1]) > 0.002) k++; return k >= 8 && k <= 13 ? true : k ? `I count ${k} steps in 6 seconds, and the kick plays about 10 times.` : 'The square never turns.'; },
        hints: ['Lower than the kick, higher than the hi-hat.', 'Try 12.'],
      },
      {
        say: '<p>Last, a choice that matters for the people in front of the screen.</p>',
        quiz: { q: 'A drum and bass track, 174 beats a minute, with a snare roll. What do you connect to <code>a.fft</code>?', options: ['The brightness of the whole picture', 'invert(), so that it switches on each hit', 'The amount of a modulate, with some smoothing'], answer: 2,
          why: 'The picture bends with the music, and the amount of light stays about the same. A roll through brightness or invert is a strobe that you no longer control.',
          wrong: { 0: 'A snare roll can hit ten times a second or more, and then the whole room flickers.', 1: 'That is the strongest flash there is, black to white and back.' } },
      },
    ],
    outro: '<p>In the real hydra, allow the microphone once and write <code>a.show()</code> to see the bars.</p>',
  },
  {
    id: 'live', title: 'on stage', minutes: 20, bench: 'hydra', lang: 'hydra',
    blurb: 'Change a running picture, survive a typing mistake, prepare out of sight, and come back from a white screen.',
    steps: [
      {
        say: S`<p>Live coders show their screen. The audience sees the code while it changes the picture: one of the ideas of TOPLAP, a group that formed in Hamburg in 2004. In hydra you run the block of lines around the cursor with Alt and Enter, and the rest stays as it was.</p>
<p>A lesson can't press your keys, so this bench has <b>cues</b>: the lines after <code>// at 4</code> run at second 4. The real hydra sees an ordinary comment there.</p>`,
        task: 'Let the stripes play for 4 seconds, and then replace them with <code>voronoi(8, 0.3)</code>.',
        ...fill('osc(10, 0.1).out()\n⟪\n// at 4\nvoronoi(8, 0.3).out()¦⟫'),
        check: same('osc(10, 0.1).out()\n// at 4\nvoronoi(8, 0.3).out()', { at: [3, 6], tol: 0.03 }),
        hints: ['A comment line with the cue, and under it a complete chain with its own <code>.out()</code>.'],
      },
      {
        say: S`<p>At second 4 this performer makes a typing mistake. Watch: the message comes, and the old picture plays on. Nobody in the room has to notice.</p>`,
        task: 'Let it run past second 4, read the message under the picture, and repair the cue.',
        code: 'osc(10, 0.1).out()\n\n// at 4\nvornoi(8, 0.3).color(1, 0.5 0).out()', solution: 'osc(10, 0.1).out()\n\n// at 4\nvoronoi(8, 0.3).color(1, 0.5, 0).out()',
        check: same('osc(10, 0.1).out()\n// at 4\nvoronoi(8, 0.3).color(1, 0.5, 0).out()', { at: [3, 6], tol: 0.03, not: 'The cells should be orange: 1, 0.5, 0.' }),
        hints: ['There are two mistakes. Hydra names one at a time.', 'Look at the name of the source, and count the commas in color.'],
      },
      {
        say: S`<p>A hard cut is fine. A slow change is often better, and needs both pictures at once. Prepare them out of sight in <code>o1</code> and <code>o2</code>, and let <code>o0</code> only mix.</p>
<p>The mix is a number that goes from 0 to 1. <code>(time - 4) / 4</code> starts at second 4 and is 1 at second 8. Hold it between 0 and 1 with <code>Math.min</code> and <code>Math.max</code>.</p>`,
        task: 'Fade from the stripes to the cells between second 4 and second 8.',
        ...fill(S`osc(10, 0).out(o1)
voronoi(8, 0).out(o2)

let mix = () => ⟪Math.max(0, Math.min(1, (time - 4) / 4))¦0⟫
src(o1).blend(src(o2), mix).out(o0)`),
        check: same('osc(10, 0).blend(voronoi(8, 0), () => Math.max(0, Math.min(1, (time - 4) / 4))).out()', { at: [2, 6, 10], tol: 0.02 }),
        hints: ['First the sum <code>(time - 4) / 4</code>, then put the two limits round it.', '<code>Math.max(0, Math.min(1, ...))</code>'],
      },
      {
        say: S`<p>Feedback with a gain of 1: within a second everything is white. It happens to everybody. The way back is short. A new chain into the same output replaces the old one completely, and <code>hush()</code> empties all four outputs.</p>`,
        task: 'Save the evening: write what runs at second 4, so that there is a picture with light and dark again.',
        ...fill(S`osc(10, 0.1).add(src(o0), 1).out()

// at 4
⟪hush()
osc(10, 0.1).out()¦⟫`),
        check: r => { if (!r.ok) return ran(r); const a = pic(r, 3), b = pic(r, 7); return bright(a) < 0.95 ? 'Leave the accident at the start as it is: that is what you have to recover from.' : b.s && b.s.error ? `At the cue: ${b.s.error}` : bright(b) > 0.95 ? 'At second 7 the screen is still white.' : spread(b) < 0.03 ? 'At second 7 the screen is one flat colour.' : true; },
        hints: ['Any chain without <code>src(o0)</code> will do.', '<code>osc(10, 0.1).out()</code>'],
      },
      {
        say: S`<p>Some players start from an empty editor. Others bring everything and only change numbers. Most are somewhere between.</p>`,
        quiz: { q: 'You have ten minutes with a band you\'ve never played with. What serves you best?', options: ['An empty editor, because only that is honest', 'Three or four tested sketches, short enough to change while you play', 'A finished film, started with one key'], answer: 1,
          why: 'Tested beginnings keep you safe, and short ones leave room to answer the band. From scratch is a fine choice too, once ten minutes of typing no longer scare you.',
          wrong: { 0: 'It is one way to play and not a rule. With an unknown band you would be typing while they wait for you.', 2: 'Safe, and it can\'t react to anything the band does.' } },
      },
      {
        say: S`<p>Before the doors open: try the projector and its speed, the size of the letters from the back row (Ctrl, Shift and H hide the code), the microphone level, and your brightest moment. Tell the venue if there is any flashing at all, so that they can put up a notice.</p>`,
        quiz: { q: 'In the middle of the set a block gives an error. What do you do first?', options: ['Reload the page', 'Look calmly for the mistake: the last good picture is still playing', 'hush(), and start again'], answer: 1,
          why: 'The error stopped the new block and nothing else. You have time.',
          wrong: { 0: 'That throws away a picture that works, and leaves you with an empty screen.', 2: 'hush() makes the screen black. Keep it for when the picture itself is wrong.' } },
      },
    ],
    outro: '<p>You can change, prepare, fade and recover. That is enough for a piece.</p>',
  },
  {
    id: 'piece', title: 'a piece of 24 seconds', minutes: 35, bench: 'hydra', lang: 'hydra',
    blurb: 'An opening, a middle and an end, each with its own material, and a last picture that goes dark.',
    steps: [
      {
        say: S`<p>Any chain can run for an hour. A <b>piece</b> goes somewhere. You will make one of 24 seconds in parts of eight: an opening, a middle, an end. Small enough to finish today, and the plan is the same for twenty minutes.</p>`,
        quiz: { q: 'Your strongest idea is a bright, dense, fast picture. Where does it go?', options: ['At the start, to impress people at once', 'After something darker and slower', 'Everywhere, with other colours each time'], answer: 1,
          why: 'Bright only looks bright after dark. Eyes get used to a level within seconds, so contrast between parts does more than any single picture.',
          wrong: { 0: 'You can start loud, and then the rest of the piece has to stand next to it.', 2: 'Then it is one part of 24 seconds.' } },
      },
      {
        say: S`<p>Begin with the opening, seconds 0 to 8. Keep it rather dark, and let it move slowly. The line with <code>fade</code> is for the end: it is 1 until second 20 and then goes down to 0 at second 24. It has no <code>let</code> on purpose: a name made with <code>let</code> is only known in the block that ran, and the later parts need this one too.</p>`,
        task: 'Make an opening with some movement: average brightness under 0.45, and never black.',
        code: S`fade = () => Math.min(1, Math.max(0, (24 - time) / 4))

osc(6, 0).brightness(0.3).out()
`, solution: OPEN,
        check: r => piece(r, 1) || true,
        hints: ['<code>.color(0.2, 0.3, 0.6)</code> makes anything darker and bluer.', 'Movement: a speed other than 0 in the source, or noise that bends it.'],
      },
      {
        keep: true, code: OPEN,
        say: S`<p>Now the middle, from second 8 to 16. It should be clearly other than the opening: another source, a figure, another colour or density. Let one thing return, such as a tint or a direction, and the two will belong together.</p>`,
        task: 'Add a cue at second 8 with new material that keeps moving.',
        solution: OPEN + MIDDLE,
        check: r => piece(r, 2) || true,
        hints: ['A line <code>// at 8</code>, and a whole chain under it.', 'Take your opening, double its frequency and cut it with a turning shape.'],
      },
      {
        keep: true, code: OPEN + MIDDLE,
        say: S`<p>The end, from second 16. Let the light go out slowly instead of cutting off. <code>.color(fade, fade, fade)</code> as the last link multiplies everything with your fade.</p>
<p>If you use feedback here, fade a copy: draw the feedback in <code>o0</code>, send <code>src(o0).color(fade, fade, fade)</code> to <code>o1</code>, and show that with <code>render(o1)</code>. Otherwise the fade goes round in the loop too.</p>`,
        task: 'Add a cue at second 16 with a third kind of picture, that is black at second 24.',
        solution: OPEN + MIDDLE + END,
        check: r => piece(r, 3) || true,
        hints: ['Without feedback it is one chain that ends in <code>.color(fade, fade, fade).out()</code>.', 'A part that hardly changes needs a higher speed or a rotate with time.'],
      },
      {
        keep: true, code: S`${OPEN + MIDDLE}
// at 16
voronoi(6, 0.3).color(1, 1, 1).color(fade, fade, fade).out()
`,
        say: S`<p>Play it from start to end twice without touching anything. Watch the joins at 8 and 16. Then change what bothers you, one thing at a time.</p>
<p>One demand is left. At present a part may be grey.</p>`,
        task: 'Finish the piece: colour in all three parts, and everything from before still holds.',
        solution: OPEN + MIDDLE + END,
        check: r => { const no = piece(r, 3); if (no) return no; const { all } = reel(r.code, 20); for (let k = 0; k < 3; k++) if (chroma(all[[4, 12, 18][k]]) < 0.02) return `The ${PARTS[k]} is grey.`; return true; },
        hints: ['Grey sources get colour from <code>.color(r, g, b)</code>, or from the third number of osc.'],
      },
    ],
    outro: '<p>A piece with a beginning and an end. Save it in the playground, paste it into hydra.ojack.xyz and play its parts by hand with Alt and Enter. Then invite somebody to watch.</p>',
  },
];
export { OPEN, MIDDLE, END };
