// hydra, basics: two pictures at once, pictures that bend pictures, and movement
import { fill } from '../../core/fill.js';
import { ran, same, pic, spread, diff, chroma, middle, share, bright, at, lum, sketch, still, calm, n2 } from './see.js';
const S = String.raw;

/** the size of a white figure at several moments */
const sizes = (r, times) => times.map(t => middle(pic(r, t)).size);

export default [
  {
    id: 'mixing', title: 'two pictures at once', minutes: 18, bench: 'hydra', lang: 'hydra',
    blurb: 'Add, multiply, blend, cut out. And four hidden screens to prepare things on.',
    steps: [
      {
        say: S`<p>A chain can take a second chain as a number takes another number. <code>a.mult(b)</code> multiplies the two pictures, place by place. White is 1, so it lets the other picture through. Black is 0 and hides it.</p>
<p>The second chain goes inside the brackets, without <code>.out()</code>.</p>`,
        task: 'Multiply the upright stripes with the same stripes turned a quarter, so that a grid of soft dots is left.',
        ...fill('osc(40, 0)⟪.mult(osc(40, 0).rotate(Math.PI / 2))¦⟫.out()'), target: 'osc(40, 0).mult(osc(40, 0).rotate(Math.PI / 2)).out()',
        check: same('osc(40, 0).mult(osc(40, 0).rotate(Math.PI / 2)).out()', { tol: 0.03 }),
        hints: ['Turned stripes: <code>osc(40, 0).rotate(Math.PI / 2)</code>. Put that inside <code>.mult( )</code>.', 'Count the closing brackets at the end: one for rotate, one for mult.'],
      },
      {
        say: S`<p>So a shape works as a stencil: multiply anything by a white shape and only the part inside is left.</p>`,
        task: 'Show voronoi cells inside a round window, and black around it.',
        ...fill('voronoi(12)⟪.mult(shape(99, 0.6))¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); const c = Math.max(...[[0, 0], [0.99, 0], [0, 0.99], [0.99, 0.99]].map(q => lum(at(p, ...q), 0))); return c > 0.02 ? 'I still see something in the corners.' : middle(p).size < 0.02 ? 'The window is very small.' : share(p, 0.1, 0.9) > 0.05 ? true : 'I see a window, but no cells in it.'; },
        hints: ['<code>.mult(shape(99, 0.6))</code>'],
      },
      {
        say: S`<p>The other mixers: <code>add(b, amount)</code> adds light, <code>sub(b, amount)</code> takes it away, <code>diff(b)</code> shows how far two pictures are apart, and <code>blend(b, amount)</code> goes from the first picture (0) to the second (1), with 0.5 halfway.</p>`,
        quiz: { q: 'You mix two bright pictures and don\'t want the result to burn out to white. Which one keeps the brightness in between?', options: ['add(b, 1)', 'blend(b, 0.5)', 'add(b, 1).brightness(1)'], answer: 1,
          why: 'blend takes half of each, so the result lies between the two. add piles up: 0.8 + 0.8 is 1.6, and the screen stops at 1. That can be just the glow you want.',
          wrong: { 0: '0.8 and 0.8 make 1.6, which is cut to white.', 2: 'brightness(1) adds even more.' } },
      },
      {
        say: S`<p><code>layer(b)</code> puts b on top, like a sheet of glass. Where b is transparent you see the picture below. A shape is not transparent by itself: its black is black paint. <code>luma()</code> makes the dark parts of a picture transparent.</p>`,
        task: 'Lay the white square over the coloured stripes, and get rid of its black surroundings.',
        ...fill('osc(10, 0, 1).layer(shape(4, 0.4)⟪.luma()¦⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); return chroma(p) < 0.1 ? 'The stripes are hidden: the black around the square is still there.' : lum(at(p, 0.5, 0.5), 0) < 0.9 ? 'Now I miss the white square in the middle.' : true; },
        hints: ['It is the shape that needs transparency, so the link belongs inside the brackets.', '<code>shape(4, 0.4).luma()</code>'],
      },
      {
        say: S`<p>This was meant to be a square window that stands still, with tilted stripes in it. But the square tilts too.</p>`,
        task: 'Tilt only the stripes.',
        code: 'shape(4, 0.6).mult(osc(40, 0)).rotate(0.7).out()', solution: 'shape(4, 0.6).mult(osc(40, 0).rotate(0.7)).out()',
        check: same('shape(4, 0.6).mult(osc(40, 0).rotate(0.7)).out()', { tol: 0.015 }),
        hints: ['rotate stands after both are mixed, so it turns both.', 'Move it inside the brackets of mult, onto the osc.'],
      },
      {
        say: S`<p>Hydra has four <b>outputs</b>, <code>o0</code> to <code>o3</code>. They are pictures in memory. <code>.out()</code> means <code>.out(o0)</code>, the one you see. <code>.out(o1)</code> draws where nobody looks, and <code>src(o1)</code> starts a new chain from that picture. <code>src</code> is short for source.</p>
<p><code>render()</code> shows all four at once, <code>render(o1)</code> only that one, <code>render(o0)</code> brings you back.</p>`,
        task: 'The noise is drawn in <code>o1</code>. Show it on the screen in blue: multiply it with <code>.color(0, 0.4, 1)</code>.',
        ...fill('noise(5).out(o1)\n⟪src(o1).color(0, 0.4, 1).out()¦⟫'),
        check: same('noise(5).color(0, 0.4, 1).out()', { tol: 0.03, not: 'It should be noise from o1, tinted 0, 0.4, 1.' }),
        hints: ['A new chain that starts with <code>src(o1)</code>.', '<code>src(o1).color(0, 0.4, 1).out()</code>'],
      },
    ],
    outro: '<p>Mixing touches colours. The next lesson lets one picture push the other about, and that is where hydra gets its look.</p>',
  },
  {
    id: 'bending', title: 'a picture bends a picture', minutes: 16, bench: 'hydra', lang: 'hydra',
    blurb: 'Modulate: the brightness of one picture moves the places of another.',
    steps: [
      {
        say: S`<p>Look at a tiled floor through moving water. The tiles stay the same, and you see each one a little beside its place. <code>modulate</code> does that. In <code>a.modulate(b, amount)</code> you see a, and b is the water: you never see b itself, only what it does.</p>
<p>The amount is how far things may shift, in screens. The default is 0.1.</p>`,
        task: 'Bend the straight stripes with <code>noise(3)</code>.',
        ...fill('osc(40, 0)⟪.modulate(noise(3), 0.1)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); let d = 0; for (let x = 0; x < 1; x += 0.02) d += Math.abs(lum(at(p, x, 0.1), 0) - lum(at(p, x, 0.9), 0)) / 50; return d > 0.08 ? true : 'The stripes are still straight from top to bottom.'; },
        hints: ['<code>.modulate(noise(3), 0.1)</code>'],
      },
      {
        say: S`<p>Any source can be the water. A regular one gives regular waves: stripes that lie flat push each row of the picture sideways by another amount.</p>`,
        task: 'Make these waves. The hidden picture is <code>osc(20, 0)</code>, turned a quarter, and the amount is 0.1.',
        ...fill('osc(40, 0)⟪.modulate(osc(20, 0).rotate(Math.PI / 2), 0.1)¦⟫.out()'), target: 'osc(40, 0).modulate(osc(20, 0).rotate(Math.PI / 2), 0.1).out()',
        check: same('osc(40, 0).modulate(osc(20, 0).rotate(Math.PI / 2), 0.1).out()', { tol: 0.03, not: 'Check that the turning happens to the hidden stripes only.' }),
        hints: ['First the bent picture, then <code>.modulate(</code>, then the hidden picture with its own rotate, a comma, the amount.'],
      },
      {
        say: S`<p>Order in the brackets: first the picture, then the amount.</p>`,
        task: 'Read the message and repair the line. The amount should be 0.2.',
        code: 'voronoi(8, 0).modulate(0.2, noise(4, 0)).out()', solution: 'voronoi(8, 0).modulate(noise(4, 0), 0.2).out()',
        check: same('voronoi(8, 0).modulate(noise(4, 0), 0.2).out()', { tol: 0.03 }),
        hints: ['Swap the two.'],
      },
      {
        say: S`<p>Most place links have a sister that takes a picture instead of a fixed number. <code>modulateScale</code> zooms each place by another amount, <code>modulateRotate</code> turns each place, <code>modulatePixelate</code> makes blocks of different sizes.</p>`,
        task: 'Let the noise turn the stripes: use <code>modulateRotate</code> with <code>noise(2, 0)</code> and an amount of 1.',
        ...fill('osc(40, 0)⟪.modulateRotate(noise(2, 0), 1)¦⟫.out()'), target: 'osc(40, 0).modulateRotate(noise(2, 0), 1).out()',
        check: same('osc(40, 0).modulateRotate(noise(2, 0), 1).out()', { tol: 0.03 }),
        hints: ['It is written exactly like modulate.'],
      },
      {
        say: '<p>How much is enough?</p>',
        quiz: { q: 'You have stripes that you like, and <code>.modulate(noise(3), 0.8)</code> turns them into rubble. You want them alive and still recognisable. What do you turn first?', options: ['The amount, down to about 0.1', 'The scale of the noise, up to 30', 'The frequency of the stripes'], answer: 0,
          why: '0.8 throws a place almost a screen away. A tenth keeps neighbours near each other, so the eye still finds the stripes. A finer noise would tear neighbours apart even more.',
          wrong: { 1: 'Finer noise sends close neighbours in different directions: more rubble.', 2: 'Different stripes, the same rubble.' } },
      },
      {
        say: S`<p>Free step. Combine what you know: a source you like, another picture that bends it, and some colour.</p>`,
        task: 'Make a picture of your own that is coloured, bent and moving. I only look for those: no straight upright lines, no grey, no standstill.',
        ...fill('⟪voronoi(6, 0.3).modulate(noise(2, 0.1), 0.2).color(1, 0.6, 0.2)¦osc(20, 0)⟫.out()'),
        check: r => {
          const no = ran(r); if (no) return no;
          const a = pic(r, 1), b = pic(r, 2.5); let d = 0; for (let x = 0; x < 1; x += 0.02) d += Math.abs(lum(at(a, x, 0.1), 0) - lum(at(a, x, 0.9), 0)) / 50;
          return chroma(a) < 0.04 ? 'It is still grey.' : diff(a, b) < 0.004 ? 'It stands still.' : d < 0.02 ? 'Every row looks the same: nothing bends yet.' : calm(r.code, 4) || true;
        },
        hints: ['Grey pictures get colour from <code>.color(r, g, b)</code>.', 'The speeds are the second number of osc, noise and voronoi.'],
      },
    ],
    outro: '<p>Movement came for free from the sources. Now you make your own.</p>',
  },
  {
    id: 'moving', title: 'numbers that move', minutes: 20, bench: 'hydra', lang: 'hydra',
    blurb: 'Functions of time, lists that take turns, the mouse, and the one safety rule. Then a small sketch of your own.',
    steps: [
      {
        say: S`<p>Hydra knows a variable <code>time</code>: the seconds since you started. This line should turn the square slowly. It doesn't. JavaScript calculated <code>time * 0.5</code> once, when the line ran, and handed over the answer: one number.</p>
<p>Hand over a <b>function</b> instead, and hydra calls it for every new picture. An arrow function is enough: <code>() =&gt; time * 0.5</code>. This works in every place where hydra expects a number.</p>`,
        task: 'Make the square turn.',
        ...fill('shape(4, 0.4).rotate(⟪() => time * 0.5¦time * 0.5⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const q = [1, 1.4, 1.9].map(t => pic(r, t)); return diff(q[0], q[1]) < 0.004 || diff(q[1], q[2]) < 0.004 ? 'It stands still.' : true; },
        hints: ['Put <code>() =&gt;</code> in front of the sum.'],
      },
      {
        say: S`<p><code>Math.sin(time)</code> swings between -1 and 1 and needs 6.28 seconds for a round. Multiply it to swing less far, add to move its middle: <code>1 + Math.sin(time) * 0.3</code> runs from 0.7 to 1.3.</p>`,
        task: 'Let the circle breathe: its scale swings between 0.7 and 1.3.',
        ...fill('shape(99, 0.4).scale(⟪() => 1 + Math.sin(time) * 0.3¦1⟫).out()'),
        check: r => {
          const no = ran(r); if (no) return no;
          const z = sizes(r, [0.5, 1.5, 2.5, 3.5, 4.7, 5.5, 6.2]), hi = Math.max(...z), lo = Math.min(...z), k = Math.sqrt(hi / lo);
          return k < 1.1 ? 'The circle keeps its size.' : k < 1.6 || k > 2.2 ? `The largest is ${n2(k)} times as wide as the smallest; from 0.7 to 1.3 it would be about ${n2(1.3 / 0.7)}.` : true;
        },
        hints: ['A function again: <code>() =&gt; ...</code>', 'The sum is in the text above, ready to use.'],
      },
      {
        say: S`<p>A list in place of a number takes turns: <code>shape([3, 4, 5])</code> shows a triangle, a square, a pentagon and starts again. It moves on once per <b>beat</b>, and hydra starts at 30 beats a minute: one every two seconds. <code>.fast(2)</code> behind the list doubles that.</p>
<p><code>.smooth()</code> behind the list glides from value to value instead of jumping.</p>`,
        task: 'The square jumps between left and right. Make it glide.',
        ...fill('shape(4, 0.2).scrollX([-0.25, 0.25]⟪.smooth()¦⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const x = [0.5, 1, 1.5, 2.5, 3, 3.5].map(t => middle(pic(r, t)).x); const steps = new Set(x.map(v => Math.round(v * 20))).size; return Math.max(...x) - Math.min(...x) < 0.2 ? 'It hardly moves now.' : steps < 3 ? 'It still jumps: I only find it in two places.' : true; },
        hints: ['Directly behind the closing square bracket.'],
      },
      {
        say: S`<p>One rule before you go faster. Large areas that flash between light and dark can give some people a seizure, also people who never had one. The usual limit is <b>no more than three flashes in any one second</b>. Fewer is kinder.</p>
<p>This bench counts, and holds the picture still when you go over. The real hydra doesn't.</p>`,
        quiz: { q: 'You want something sharp on every hit of fast music, 8 a second. What is safe?', options: ['The whole screen white on every hit, but very short', 'A small shape that turns by a step on every hit, on a calm background', 'White and black in turns, with .smooth()'], answer: 1,
          why: 'Changing the form or the place of something small is clear to see and hardly changes the light of the screen. Shorter flashes are still flashes, and smooth at that speed is a flicker as well.',
          wrong: { 0: 'Eight flashes a second is far over the limit. Short ones count too.', 2: 'Going softly up and down eight times a second is still flicker.' } },
      },
      {
        say: S`<p><code>mouse.x</code> and <code>mouse.y</code> say where the pointer is, in pixels. Divide by <code>width</code> or <code>height</code> and you get 0 to 1, a size that fits hydra.</p>`,
        task: 'Let the pointer choose the number of blocks across: from 1 at the left to about 40 at the right. Move over the picture to try it.',
        ...fill('gradient().pixelate(⟪() => 1 + mouse.x / width * 39¦20⟫, 10).out()'),
        check: r => {
          const no = ran(r); if (no) return no;
          const blocks = m => { const s = sketch(r.code, { w: 200, h: 4, mouse: { x: 0, y: 0 } }); if (!s.ok) return -1; s.scope.mouse.x = m * s.scope.width; const p = still(s, 0.5); const seen = new Set(); for (let x = 0; x < 200; x++) seen.add(Math.round(p.d[(200 + x) * 4] * 255)); return seen.size; };
          const a = blocks(0.02), b = blocks(0.5), c = blocks(0.98);
          return a === c && b === c ? 'The blocks don\'t follow the pointer.' : a <= 5 && c > 30 && c < 50 && b > 12 && b < 30 ? true : `Pointer left: ${a} blocks. Middle: ${b}. Right: ${c}.`;
        },
        hints: ['<code>mouse.x / width</code> goes from 0 to 1. Times 39 and plus 1 gives 1 to 40.', 'It has to be a function, or it is looked up only once.'],
      },
      {
        say: S`<p>Your first sketch. Performers often work from a short list of demands, because an empty editor is hard. Here is one: two sources, colour, something that moves by a function or a list of yours, and nothing that flashes.</p>
<p>Start small, run after every link, and keep what you like.</p>`,
        task: 'Make a sketch that has texture and colour, and that keeps changing for at least ten seconds.',
        ...fill(S`⟪osc(8, 0.05, 1)
  .modulate(noise(2, 0.1), 0.3)
  .mult(shape(5, 0.7, 0.3).rotate(() => time * 0.2))
  .out()¦osc(8, 0, 0)
  .out()⟫`),
        check: r => {
          const no = ran(r); if (no) return no;
          const q = [1, 4, 7, 10].map(t => pic(r, t));
          if (q.some(p => spread(p) < 0.03)) return 'At some moment the screen is almost flat.';
          if (q.some(p => chroma(p) < 0.05)) return 'I miss colour.';
          for (let i = 1; i < 4; i++) if (diff(q[i - 1], q[i]) < 0.02) return `Between second ${i * 3 - 2} and ${i * 3 + 1} almost nothing changes.`;
          const p = q[0]; let d = 0; for (let x = 0; x < 1; x += 0.02) d += Math.abs(lum(at(p, x, 0.1), 0) - lum(at(p, x, 0.5), 0)) / 50;
          return d < 0.03 ? 'So far it is one plain set of stripes. Mix or bend in a second source.' : calm(r.code, 10) || true;
        },
        hints: ['Bend: <code>.modulate(noise(2, 0.1), 0.3)</code>. Mix: <code>.mult( )</code>, <code>.add( )</code>, <code>.diff( )</code>.', 'Move: <code>.rotate(() =&gt; time * 0.2)</code>.'],
      },
    ],
    outro: '<p>That is a real sketch. Copy it to hydra.ojack.xyz and it runs there too. The second chapter asks what is really going on, and ends with a whole piece.</p>',
  },
];
