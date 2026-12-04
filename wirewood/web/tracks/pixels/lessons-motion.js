// pixels, the motion chapter: how to design and move an interface like peregrinstudio's "Systems in Systemia"
// (Instagram), the look the user ported into Luftlinie. Three lessons and a puzzle, on the 'motion' bench.
//   look    a field, two typefaces, one orange: palette by contrast, a row grid, formula subscripts
//   flap    flap boards and typewriters: typed text, a blinking block cursor, scrambled values
//   glide   gliding: frame-rate-proof easing, the measuring overlay's handles, the page carousel
import { REF, cases, checkPalette, checkScramble, checkEase, checkHandles, call } from './motion.js';

const src = f => f.toString();
const EASE = `function ease(t) {\n  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2\n}\n`;

export const MOTION_LESSONS = [
  // ------------------------------------------------------------------ 9
  {
    id: 'look', title: 'the look: a field, two typefaces, one orange', minutes: 16, bench: 'motion', lang: 'js',
    blurb: 'designing like peregrinstudio: colour by contrast, a row grid, numbers that never jitter, subscripts',
    steps: [
      {
        say: `<p>This chapter is about a look you fell for: <b>peregrinstudio</b>'s post <i>Systems in Systemia® 2/3</i>
          on Instagram. Minerals in a table, chemical formulas with little lowered numbers, a dotted orange frame that
          glides from word to word, values that flap like a station board. You rebuilt it for
          <b>Luftlinie</b>, the flight-data instrument; now you learn to make it yourself. All credit for the
          design goes to peregrinstudio.</p>
          <p>Strip it down and it is three things, each one a rule you can write:</p>
          <ul><li><b>a system</b>: a few colours, two typefaces, a grid every row sits on;</li>
          <li><b>type that moves</b>: text is typed in, values flap when they change;</li>
          <li><b>things that glide</b>: frames and pages slide to where they're going, never jump.</li></ul>
          <p>The bench on the right plays each idea with <i>your</i> functions as soon as you write them
          (until then it plays mine, and says so underneath).</p>`,
        preview: 'palette',
      },
      {
        say: `<p>Start with colour, the way a designer would: not by taste alone but by <b>contrast</b>. Contrast is
          how much brighter one colour is than another, measured as a ratio from 1 : 1 (the same) to 21 : 1
          (black on white). Small type needs <b>7 : 1</b> to read easily; a coloured block that only has to stand
          out needs about <b>3 : 1</b>.</p>
          <p>A palette here is four colours: the <code>field</code> (the main background), <code>paper</code> (a
          second area, a step apart), <code>ink</code> (all the type) and one <code>accent</code>: the orange. One
          accent is the trick: it only ever means "this one, now".</p>
          <p><code>const palette = { ... }</code> is a JavaScript <b>object</b>: named values in braces, like a CSS
          rule's properties. The colours are written exactly as in CSS.</p>`,
        task: `The ink is too faint: the bench marks it in red. Change <code>ink</code> until every line reads (7 : 1
          for type, 3 : 1 for the accent). A warm off-white works.`,
        preview: 'palette',
        code: `const palette = {\n  field:  '#252321',   // the main background\n  paper:  '#1a1917',   // the second area\n  ink:    '#6b6660',   // all the type: too faint\n  accent: '#f2a71d',   // the one orange\n}\n`,
        check: checkPalette,
        hints: ['Try ink: \'#e9e5dc\' (a warm off-white).', 'Every hex colour is # and six digits, in quotes.'],
        solution: `const palette = {\n  field:  '#252321',\n  paper:  '#1a1917',\n  ink:    '#e9e5dc',\n  accent: '#f2a71d',\n}\n`,
      },
      {
        quiz: {
          q: `Values in the table change all the time (a speed 452, then 1,048, then 98). Why are they set in a
            <b>monospaced</b> font (every character the same width), right-aligned?`,
          options: ['It looks more technical', 'The digits stay in their columns, so the eye sees the number change, not the row wobble', 'Monospaced fonts are smaller'],
          answer: 1,
          why: 'In a proportional font a 1 is narrower than an 8, so 111 and 888 have different widths and the whole row jitters as values change. Monospaced (or "tabular") digits stay put. Headlines can be a grotesk (Inter, Helvetica); numbers are mono.',
        },
      },
      {
        say: `<p>Every row sits on a <b>grid</b>: one row height used everywhere, so things line up across the
          screen like lines in a notebook. Luftlinie's flight page works it out from the space it has:</p>
          <pre>row height = whole number of (height - 16) / rows, but never under 18 or over 30</pre>
          <p><code>Math.floor(x)</code> drops the fraction (whole pixels keep lines crisp). <code>Math.min(a, b)</code>
          is the smaller one, <code>Math.max(a, b)</code> the larger: <code>Math.max(18, Math.min(30, x))</code>
          holds x between 18 and 30, like CSS's <code>clamp(18px, x, 30px)</code>.</p>`,
        task: `Finish <code>grid(height, n)</code>: the row height for n rows, whole pixels, held between 18 and 30.`,
        preview: 'grid',
        code: `function grid(height, n) {\n  let h = (height - 16) / n\n  return h\n}\n`,
        check: r => cases(r, 'grid', [[[760, 27], 27], [[400, 8], 30], [[300, 40], 18], [[500, 20], 24]]),
        hints: ['return Math.max(18, Math.min(30, Math.floor((height - 16) / n)))'],
        solution: src(REF.grid).replace(/^\(height, n\) => /, 'function grid(height, n) {\n  return ') + '\n}\n',
      },
      {
        say: `<p>The formulas: <code>SiO₂</code>, <code>FL₃₇₀</code>. In the data they're written with an underscore
          before the small part, <code>SiO_2</code>, <code>FL_370</code>, and the drawing splits each one into
          <b>runs</b>: pieces drawn big or small. A run is a little list <code>[text, small]</code>; the whole thing
          is a list of runs:</p>
          <pre>runs('FL_370 T_187')  →  [['FL', false], ['370', true], [' T', false], ['187', true]]</pre>
          <p>Go through the letters one at a time (<code>for (const ch of s)</code>). An <code>_</code> starts a small
          run; the small run lasts while the letters are digits (<code>/[0-9]/.test(ch)</code> asks "is it a
          digit?"); anything else goes back to big. <code>push</code> adds to the end of a list.</p>`,
        task: `Finish <code>runs(s)</code> so the bench draws the formulas with lowered small numbers.`,
        preview: 'runs',
        code: `function runs(s) {\n  let out = []\n  let small = false\n  let run = ''\n  for (const ch of s) {\n    if (ch === '_') {\n      if (run) out.push([run, small])\n      run = ''\n      small = true\n      continue\n    }\n    // when a small run meets a letter that isn't a digit: finish it, go back to big\n\n    run += ch\n  }\n  if (run) out.push([run, small])\n  return out\n}\n`,
        check: r => cases(r, 'runs', [
          [['SiO_2'], [['SiO', false], ['2', true]]],
          [['FL_370 T_187'], [['FL', false], ['370', true], [' T', false], ['187', true]]],
          [['Pb_5(VO_4)_3Cl'], [['Pb', false], ['5', true], ['(VO', false], ['4', true], [')', false], ['3', true], ['Cl', false]]],
          [['Quartz'], [['Quartz', false]]]]),
        hints: ['In the gap: if (small && !/[0-9]/.test(ch)) { if (run) out.push([run, small]); run = \'\'; small = false }'],
        solution: `function runs(s) {\n  let out = []\n  let small = false\n  let run = ''\n  for (const ch of s) {\n    if (ch === '_') {\n      if (run) out.push([run, small])\n      run = ''\n      small = true\n      continue\n    }\n    if (small && !/[0-9]/.test(ch)) {\n      if (run) out.push([run, small])\n      run = ''\n      small = false\n    }\n    run += ch\n  }\n  if (run) out.push([run, small])\n  return out\n}\n`,
      },
    ],
    outro: 'A system is a few rules kept everywhere: four colours chosen by contrast, mono numbers, one row height, one accent that means "now".',
  },

  // ------------------------------------------------------------------ 10
  {
    id: 'flap', title: 'flap boards and typewriters', minutes: 16, bench: 'motion', lang: 'js',
    blurb: 'type that arrives letter by letter, a blinking block cursor, values that scramble then settle',
    steps: [
      {
        say: `<p>In this look, text never just appears. Headlines are <b>typed</b> in, with a solid block cursor that
          blinks a few times and goes away. Values <b>flap</b>: when one changes, its letters spin through random
          characters and settle one by one, left to right, like a station's departure board.</p>
          <p>Why bother? Motion is information. A value that flaps says "I just changed"; a headline being typed
          says "this is new". The eye goes exactly where it should.</p>
          <p>Every trick here is a function of <b>time</b>: give it the text and how long ago it started
          (<code>t</code>, in seconds) and it says what to show now. No memory, so it can be drawn at any moment:
          the same idea as dream.c's <code>dream_band(ms, ...)</code>.</p>`,
        preview: 'type',
      },
      {
        say: `<p>Typing at 28 letters a second: after <code>t</code> seconds, <code>Math.floor(t * 28)</code> letters
          are showing. <code>text.slice(0, n)</code> is the first n letters (slice past the end just gives the whole
          text, so you don't need to worry about running over).</p>`,
        task: `Finish <code>typed(text, t)</code>: the part of the text showing after t seconds.`,
        preview: 'type',
        code: `function typed(text, t) {\n  let n = 0      // how many letters by now?\n  return text.slice(0, n)\n}\n\nfunction cursorOn(text, t) {\n  return true\n}\n`,
        check: r => cases(r, 'typed', [[['JL 44', 0], ''], [['JL 44', 0.1], 'JL'], [['Japan Airlines', 0.25], 'Japan A'], [['JL 44', 9], 'JL 44']]),
        hints: ['let n = Math.floor(t * 28)'],
        solution: `function typed(text, t) {\n  let n = Math.floor(t * 28)\n  return text.slice(0, n)\n}\n\nfunction cursorOn(text, t) {\n  return true\n}\n`,
      },
      {
        say: `<p>Now the cursor. While typing it's always on. Typing is done at <code>text.length / 28</code>
          seconds; after that it blinks, on for a quarter second, off for a quarter, for 1.6 seconds, then it's
          gone for good.</p>
          <p><code>%</code> is the remainder: <code>(t - done) % 0.5</code> counts 0 to 0.5 over and over, so
          "<code>&lt; 0.25</code>" is true for the first half of each half-second. <code>&amp;&amp;</code> means "and".</p>`,
        task: `Finish <code>cursorOn(text, t)</code>: on while typing, then blinking for 1.6 s, then off.`,
        preview: 'type',
        code: `function typed(text, t) {\n  let n = Math.floor(t * 28)\n  return text.slice(0, n)\n}\n\nfunction cursorOn(text, t) {\n  let done = text.length / 28\n  if (t < done) return true\n  // after: blink for 1.6 seconds, then off\n  return false\n}\n`,
        check: r => cases(r, 'cursorOn', [[['JL 44', 0.1], true], [['JL 44', 0.2], true], [['JL 44', 0.3], true], [['JL 44', 0.45], false], [['JL 44', 0.7], true], [['JL 44', 1.2], true], [['JL 44', 2.0], false]]),
        hints: ['return t - done < 1.6 && (t - done) % 0.5 < 0.25'],
        solution: `function typed(text, t) {\n  let n = Math.floor(t * 28)\n  return text.slice(0, n)\n}\n\nfunction cursorOn(text, t) {\n  let done = text.length / 28\n  if (t < done) return true\n  return t - done < 1.6 && (t - done) % 0.5 < 0.25\n}\n`,
      },
      {
        say: `<p>The flap. <code>scramble(target, age)</code> builds the text letter by letter. Letter
          <code>i</code> settles at <code>0.12 + 0.025 * i</code> seconds: the first after 0.12 s, each next one a
          little later, so the settling runs left to right. Before its moment a letter is random:
          <code>pick()</code> gives one random character from the flap's set (<code>POOL</code>). Spaces stay
          spaces from the start: a blank flap has nothing on it to spin.</p>
          <p><code>target[i]</code> is the i-th letter; <code>||</code> means "or".</p>`,
        task: `Finish <code>scramble(target, age)</code>: settled letters are the target's, the rest are random.`,
        preview: 'flap',
        code: `function scramble(target, age) {\n  let out = ''\n  for (let i = 0; i < target.length; i++) {\n    let settle = 0.12 + 0.025 * i\n    out += target[i]          // always settled: no flap yet\n  }\n  return out\n}\n`,
        check: checkScramble,
        hints: ['out += (age >= settle || target[i] === \' \') ? target[i] : pick()'],
        solution: `function scramble(target, age) {\n  let out = ''\n  for (let i = 0; i < target.length; i++) {\n    let settle = 0.12 + 0.025 * i\n    out += (age >= settle || target[i] === ' ') ? target[i] : pick()\n  }\n  return out\n}\n`,
      },
      {
        quiz: {
          q: `A plane's ground speed updates five times a second: 452, 453, 451, … If every change flapped, what would
            you see, and what does Luftlinie do?`,
          options: ['A calm number; it flaps every change', 'A column that never stops spinning; a value that changed less than 0.8 s ago just updates, only a value that had been still flaps',
            'Nothing; numbers can\'t flap'],
          answer: 1,
          why: 'Motion has to mean something. If everything moves, nothing stands out. Luftlinie remembers when each value last changed: live read-outs update in place, and the flap is kept for news (a new aircraft picked, a new phase).',
        },
      },
    ],
    outro: 'Type that arrives, values that flap only when they are news: motion as a way of pointing.',
  },

  // ------------------------------------------------------------------ 11
  {
    id: 'glide', title: 'gliding: easing, overlays and the carousel', minutes: 18, bench: 'motion', lang: 'js',
    blurb: 'easing that ignores the frame rate, the measuring frame and its handles, pages that slide',
    steps: [
      {
        say: `<p>In the frames lesson the moon rose with <code>y = y + (target - y) * 0.08</code>: each frame it goes
          a fraction of the way that's left. That's a <b>glide</b>, and the measuring overlay in the post does
          exactly this: a dotted orange frame with eight little square <b>handles</b> that glides from word to word,
          with a tag saying how wide it is ("617 px").</p>`,
        task: `Write the glide as a function: <code>glide(v, target, k)</code> goes the fraction k of the way from v
          to target.`,
        preview: 'glide',
        code: `function glide(v, target, k) {\n  return target          // jumps straight there\n}\n`,
        check: r => cases(r, 'glide', [[[0, 100, 0.35], 35], [[35, 100, 0.35], 57.75], [[50, 50, 0.5], 50], [[100, 0, 0.25], 75]]),
        hints: ['return v + (target - v) * k'],
        solution: `function glide(v, target, k) {\n  return v + (target - v) * k\n}\n`,
      },
      {
        say: `<p>A catch: "a fraction <i>each frame</i>" means the speed depends on the frame rate. On a 120 Hz screen
          the frame glides twice as fast as on 60 Hz. The fix is to say how much is <i>left</i> after a frame: with
          <code>rate</code> per 60th of a second, after <code>dt</code> seconds the part left is
          <code>Math.pow(1 - rate, dt * 60)</code> (<code>Math.pow(a, b)</code> is a to the power b). So the part to
          go is one minus that:</p>
          <pre>k = 1 - Math.pow(1 - rate, dt * 60)</pre>
          <p>Two half-frames now land exactly where one whole frame does.</p>`,
        task: `Write <code>glideDt(v, target, rate, dt)</code>: a glide whose speed is the same at any frame rate.
          The bench now drives the overlay with it.`,
        preview: 'glide',
        code: `function glideDt(v, target, rate, dt) {\n  let k = rate          // only right at 60 frames a second\n  return v + (target - v) * k\n}\n\nfunction handles(r) {\n  return []\n}\n`,
        check: r => {
          const c = cases(r, 'glideDt', [[[0, 100, 0.35, 1 / 60], 35], [[0, 100, 0.35, 0], 0], [[0, 100, 0.2, 1 / 30], 36]], 1e-6);
          if (c !== true) return c;
          const half = call(r, 'glideDt', call(r, 'glideDt', 0, 100, 0.35, 1 / 120).value, 100, 0.35, 1 / 120).value;
          return Math.abs(half - 35) < 1e-6 ? true : `Two steps of 1/120 s should land where one step of 1/60 s does (35); they gave ${half}.`;
        },
        hints: ['let k = 1 - Math.pow(1 - rate, dt * 60)'],
        solution: `function glideDt(v, target, rate, dt) {\n  let k = 1 - Math.pow(1 - rate, dt * 60)\n  return v + (target - v) * k\n}\n\nfunction handles(r) {\n  return []\n}\n`,
      },
      {
        say: `<p>The handles: eight little squares, on the four corners and the middles of the four sides (not the
          centre). A rectangle is <code>{ x, y, w, h }</code>; its right edge is <code>r.x + r.w</code>, its middle
          across <code>r.x + r.w / 2</code>. A point is a list of two numbers, <code>[x, y]</code>.</p>`,
        task: `Finish <code>handles(r)</code>: give back the eight points.`,
        preview: 'glide',
        code: `function glideDt(v, target, rate, dt) {\n  let k = 1 - Math.pow(1 - rate, dt * 60)\n  return v + (target - v) * k\n}\n\nfunction handles(r) {\n  let left = r.x, mid = r.x + r.w / 2, right = r.x + r.w\n  let top = r.y\n  return [\n    [left, top], [mid, top], [right, top],\n  ]\n}\n`,
        check: checkHandles,
        hints: ['Add middle = r.y + r.h / 2 and bottom = r.y + r.h; then [left, middle], [right, middle], and the three along the bottom.'],
        solution: `function glideDt(v, target, rate, dt) {\n  let k = 1 - Math.pow(1 - rate, dt * 60)\n  return v + (target - v) * k\n}\n\nfunction handles(r) {\n  let left = r.x, mid = r.x + r.w / 2, right = r.x + r.w\n  let top = r.y, middle = r.y + r.h / 2, bottom = r.y + r.h\n  return [\n    [left, top], [mid, top], [right, top],\n    [left, middle], [right, middle],\n    [left, bottom], [mid, bottom], [right, bottom],\n  ]\n}\n`,
      },
      {
        say: `<p>Pages don't glide, they <b>slide</b>: they have a fixed time (0.28 s) and an <b>easing curve</b>, a
          function that turns "how far through the time" (0 to 1) into "how far through the move" (0 to 1). CSS has
          them: <code>ease-in-out</code> is one. Here's the cubic one, written out:</p>
          <pre>t &lt; 0.5 ?  4 t³  :  1 - (-2t + 2)³ / 2</pre>
          <p>Slow off the mark, quick in the middle, gentle landing. <code>a ? b : c</code> means "if a then b else c".</p>`,
        task: `Write <code>ease(t)</code>: 0 at 0, 1 at 1, a half at a half, slow at both ends.`,
        preview: 'slide',
        code: `function ease(t) {\n  return t            // a straight line: robotic\n}\n`,
        check: checkEase,
        hints: ['return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2'],
        solution: EASE,
      },
      {
        say: `<p>The carousel: the old page leaves to the left as the new one comes in from the right, both on the
          same curve. After <code>t</code> seconds, <code>k = ease(t / 0.28)</code> (held at 1 once the time is up:
          <code>Math.min(1, ...)</code>). The old page sits at <code>-width * k</code>, the new one at
          <code>width * (1 - k)</code>. Give both back as an object: <code>{ out: ..., in: ... }</code>.</p>`,
        task: `Finish <code>slide(t, width)</code>.`,
        preview: 'slide',
        code: EASE + `\nfunction slide(t, width) {\n  let k = 1\n  return { out: -width * k, in: width * (1 - k) }\n}\n`,
        check: r => {
          if (r.error) return r.error;
          for (const [t, w] of [[0, 800], [0.07, 800], [0.14, 1000], [0.21, 600], [0.5, 800]]) {
            const got = call(r, 'slide', t, w), want = REF.slide(t, w);
            if (got.error) return got.error;
            const v = got.value;
            if (!v || typeof v !== 'object' || Math.abs(v.out - want.out) > 1e-6 || Math.abs(v.in - want.in) > 1e-6)
              return `slide(${t}, ${w}) gave ${JSON.stringify(v)}; I wanted { out: ${+want.out.toFixed(2)}, in: ${+want.in.toFixed(2)} }.`;
          }
          return true;
        },
        hints: ['let k = ease(Math.min(1, t / 0.28))'],
        solution: EASE + `\nfunction slide(t, width) {\n  let k = ease(Math.min(1, t / 0.28))\n  return { out: -width * k, in: width * (1 - k) }\n}\n`,
      },
    ],
    outro: `That's the whole kit. In Luftlinie they live in <code>~/luftlinie/Source/ui/Theme.h</code> (Scramble,
      Typewriter, Glide, RectGlide, measure, crosshair) and the carousel in <code>Editor.cpp</code>: the same rules,
      in C++. Make a page of your own in the playground, or try the puzzle.`,
  },
];

export const MOTION_PUZZLES = [
  {
    id: 'pixels-xy', title: 'the crosshair read-out', bench: 'motion', lang: 'js', preview: 'readout',
    say: `<p>The crosshair that follows the pointer carries a little box: <code>X 0245  Y 0313</code>. Four digits
      each, zeros in front, two spaces between. <code>String(n).padStart(4, '0')</code> pads a number to four
      characters with zeros.</p>`,
    task: `Write <code>readout(x, y)</code>.`,
    code: `function readout(x, y) {\n  return 'X ' + x + ' Y ' + y\n}\n`,
    check: r => cases(r, 'readout', [[[245, 313], 'X 0245  Y 0313'], [[7, 0], 'X 0007  Y 0000'], [[1240, 800], 'X 1240  Y 0800']]),
    hints: ["return 'X ' + String(x).padStart(4, '0') + '  Y ' + String(y).padStart(4, '0')"],
    solution: `function readout(x, y) {\n  return 'X ' + String(x).padStart(4, '0') + '  Y ' + String(y).padStart(4, '0')\n}\n`,
  },
];
