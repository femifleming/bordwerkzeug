// hydra, basics: the first chain, the sources, the coordinates, the colours
import { fill } from '../../core/fill.js';
import { ran, same, pic, rises, spread, diff, slid, chroma, mean, at, middle, reach, share, detail, bright, n2 } from './see.js';
const S = String.raw;

export default [
  {
    id: 'first', title: 'a first picture', minutes: 15, bench: 'hydra', lang: 'hydra',
    blurb: 'One line of code, and the screen moves. Stripes, their number, their direction and their colour.',
    steps: [
      {
        say: S`<p><b>Hydra</b> is a small language for live pictures, made by Olivia Jack. You type a line, run it, and the picture changes while people watch. It is JavaScript, so everything you know from the signal module still works.</p>
<p>Hydra borrows its idea from video synthesizers, where cables run from box to box. Here a dot is the cable. <code>osc(20)</code> makes a wave of light and dark, and <code>.out()</code> sends it to the screen. <code>osc</code> is short for oscillator: something that swings back and forth.</p>`,
        task: 'Type <code>osc(20).out()</code> and run it.',
        ...fill(S`⟪osc(20).out()¦// type your first line under this one
⟫`),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); return rises(p, { y: 0.5 }) >= 2 && rises(p, { x: 0.5 }) === 0 ? true : 'I see a picture, and I was hoping for upright stripes. Try exactly osc(20).out()'; },
        hints: ['Three parts: the source <code>osc(20)</code>, a dot, and <code>out()</code>.', 'Small letters, and both pairs of brackets.'],
      },
      {
        say: S`<p>The number in brackets is the <b>frequency</b>: how fast the wave swings on its way from left to right. More means more stripes. It does not count stripes, though. A whole swing takes 2 × π, about 6.28. So <code>osc(20)</code> shows 20 / 6.28 stripes, a little over three.</p>`,
        task: 'Make eight stripes.',
        ...fill('osc(⟪8 * 2 * Math.PI¦20⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const a = [1, 2.3, 3.1, 4.7].map(t => rises(pic(r, t, { w: 192, h: 12 }), { y: 0.5 })), k = Math.max(...a); return k === 8 && Math.min(...a) >= 7 ? true : `I count ${k} stripes.`; },
        hints: ['Eight swings of 6.28 each.', 'About 50. You can also let JavaScript work it out: <code>osc(8 * 2 * Math.PI)</code>.'],
      },
      {
        say: S`<p>The second number is called <b>sync</b>: how fast the stripes travel. Leave it out and hydra uses 0.1. Every number in hydra has such a <b>default</b>, a value that is used when you give none.</p>
<p>With 0.1 the stripes go left. With 0 they stand still.</p>`,
        task: 'Let the stripes travel to the right instead.',
        ...fill('osc(20, ⟪-0.1¦0.1⟫).out()'),
        check: r => {
          const no = ran(r); if (no) return no;
          const a = pic(r, 1), d = slid(a, pic(r, 1.3));
          return d > 0 ? true : diff(a, pic(r, 1.3)) < 0.002 ? 'They stand still now.' : 'They still go left. (Very fast stripes can also fool the eye, and me: keep the number small.)';
        },
        hints: ['What is the opposite of 0.1?', 'A minus sign turns the direction round.'],
      },
      {
        say: S`<p>A screen mixes every colour from red, green and blue light. The third number, <b>offset</b>, starts the green wave a bit later than the red one, and the blue one later still. Where the three don't agree, you see colour.</p>
<p>Point at the picture: the line under it shows red, green and blue at that place, from 0 (off) to 1 (full).</p>`,
        task: 'Give the stripes colour with a third number. Try a few between 0 and 2.',
        ...fill('osc(12, 0.1⟪, 1.2¦⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const c = chroma(pic(r)); return c > 0.12 ? true : `Still ${c < 0.01 ? 'grey' : 'almost grey'}: red, green and blue swing together.`; },
        hints: ['Put a comma after 0.1, then the new number.', '<code>osc(12, 0.1, 1.2).out()</code>'],
      },
      {
        say: S`<p>Between the source and <code>.out()</code> you can hang as many links as you like. Each takes the picture so far and passes on a new one. <code>kaleid(5)</code> is a kaleidoscope with five mirrors.</p>
<p>When a line has a mistake, hydra says so and the old picture keeps playing. That is worth a lot on a stage.</p>`,
        task: 'This line should show coloured stripes in a kaleidoscope of four. It has two mistakes. Run it, read the message, repair.',
        code: 'osc(12 0.1, 1).kaleid(4)', solution: 'osc(12, 0.1, 1).kaleid(4).out()',
        check: same('osc(12, 0.1, 1).kaleid(4).out()', { not: 'The numbers were meant to be 12, 0.1 and 1, and the kaleidoscope 4.' }),
        hints: ['Numbers in brackets are separated by commas. All of them.', 'And how does the picture reach the screen?'],
      },
      {
        say: '<p>One question before you play on.</p>',
        quiz: { q: 'You run <code>osc(10, 0.1).kaleid(3)</code>. No message appears, and the picture doesn\'t change either. Why?',
          options: ['kaleid needs a colour offset before it does anything', 'The chain is fine, and nothing sends it to the screen', 'The picture does change, only too slowly to see'], answer: 1,
          why: 'A chain is a plan for a picture. Only <code>.out()</code> puts it on the screen, so without it the old picture stays.',
          wrong: { 0: 'kaleid works on grey stripes too: try it with .out() at the end.', 2: 'Speed isn\'t the point: at any speed this chain never reaches the screen.' } },
      },
    ],
    outro: '<p>You have a source, a link and a screen. Next: the other sources.</p>',
  },
  {
    id: 'sources', title: 'where pictures begin', minutes: 17, bench: 'hydra', lang: 'hydra',
    blurb: 'A flat colour, a slope, a shape, hills and cells. Every chain starts with one of these.',
    steps: [
      {
        say: S`<p>Every chain starts with a <b>source</b>, a function that makes a picture out of nothing. The plainest is <code>solid(red, green, blue)</code>: one colour everywhere. Each number goes from 0 to 1, not to 255 as in CSS.</p>`,
        task: 'Fill the screen with orange: full red, about half green, no blue.',
        ...fill('solid(⟪1, 0.5, 0¦0, 0, 1⟫).out()'),
        check: r => { const no = ran(r, { flat: true }); if (no) return no; const [a, b, c] = mean(pic(r)); return a > 0.8 && b > 0.3 && b < 0.7 && c < 0.25 ? true : `That is red ${n2(a)}, green ${n2(b)}, blue ${n2(c)}.`; },
        hints: ['The order is red, green, blue.', '<code>solid(1, 0.5, 0)</code>'],
      },
      {
        say: S`<p><code>gradient()</code> gives every place its own colour. Red says how far right you are, from 0 to 1. Green says how far <b>down</b>. Blue stays 0.</p>
<p>So the colour is an address. Hydra counts from the top left corner, as a web page does. Point at a few places and read the numbers.</p>`,
        code: 'gradient().out()',
        quiz: { q: 'Which colour should the bottom right corner have?', options: ['Black: it is the end of both slopes', 'Yellow: red 1, green 1, blue 0', 'Blue: only blue is left there'], answer: 1,
          why: 'All the way right is red 1, all the way down is green 1. Red and green light together make yellow.',
          wrong: { 0: 'Both slopes go up towards that corner. Point at it.', 2: 'Blue is 0 everywhere, and red and green are at their highest here.' } },
      },
      {
        say: S`<p><code>shape(sides, radius, smoothing)</code> draws a white figure in the middle. Three sides make a triangle, 99 make something you can't tell from a circle. The radius is its size. The <b>smoothing</b> is the width of the soft edge: the default 0.01 is sharp.</p>`,
        task: 'Draw a hexagon (six sides) with radius 0.4 and a soft edge of 0.3.',
        ...fill('shape(⟪6, 0.4, 0.3¦3⟫).out()'), target: 'shape(6, 0.4, 0.3).out()',
        check: same('shape(6, 0.4, 0.3).out()', { tol: 0.012 }),
        hints: ['Three numbers, in the order sides, radius, smoothing.'],
      },
      {
        say: S`<p><code>noise(scale, speed)</code> makes soft hills that nobody can predict. The scale is how many hills fit: a small number shows few, large ones. The speed is how fast they change shape.</p>
<p>About half the screen is black. That is no fault. Noise swings between -1 and 1, and a screen can't show less than nothing. The next lessons use the hidden half.</p>`,
        task: 'The default scale is 10. Make the hills at least three times as large.',
        ...fill('noise(⟪3¦⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; return detail(pic(r)) < 0.055 ? true : 'The hills are still small. A smaller scale zooms in.'; },
        hints: ['10 divided by 3, or less.', '<code>noise(3).out()</code>'],
      },
      {
        say: S`<p><code>voronoi(scale, speed, blending)</code> makes cells, like cracked mud or a giraffe. Each cell belongs to one hidden point: every place on the screen joins the point nearest to it.</p>
<p>The line below has a mistake that everybody makes once.</p>`,
        task: 'Show only the cells, with a scale of 12. Read what hydra says first.',
        code: 'noise(3).voronoi(12).out()', solution: 'voronoi(12).out()',
        check: same('voronoi(12).out()', { tol: 0.03, not: 'I expected voronoi with a scale of 12 and nothing else.' }),
        hints: ['A source makes a picture out of nothing, so it has nothing to do with a picture in front of it.', 'Start the chain with voronoi.'],
      },
      {
        say: '<p>All of them are cheap to draw, so the choice is about the picture.</p>',
        quiz: { q: 'You want a background that keeps moving for ten minutes and never visibly repeats. Which source?', options: ['osc(5, 0.05), because it is slow', 'noise(2, 0.05), because its hills never come back in the same order', 'gradient(1), because its colour changes'], answer: 1,
          why: 'Noise wanders. An oscillator returns to the same picture after each swing, which is what you want when things should repeat.',
          wrong: { 0: 'Slow, yes, but it repeats exactly after every stripe that passes.', 2: 'gradient(1) swings its blue up and down in the same way every 6.28 seconds.' } },
      },
    ],
    outro: '<p>Six sources. In the next lesson you move them about.</p>',
  },
  {
    id: 'places', title: 'turn, zoom, repeat', minutes: 18, bench: 'hydra', lang: 'hydra',
    blurb: 'Links that move the picture without changing its colours, and why their order matters.',
    steps: [
      {
        say: S`<p><code>rotate(angle)</code> turns the picture about its middle. Hydra measures angles in <b>radians</b>, as JavaScript's <code>Math.sin</code> does: half a turn is π, about 3.14.</p>`,
        task: 'Turn the stripes so that they lie flat, exactly horizontal.',
        ...fill('osc(20)⟪.rotate(Math.PI / 2)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); const flat = Math.abs(bright(p, 0, 0, 0.1, 0.1) - bright(p, 0.9, 0, 1, 0.1)); return rises(p, { x: 0.5 }) >= 1 && rises(p, { y: 0.5 }) === 0 && flat < 0.06 ? true : rises(p, { y: 0.5 }) ? 'I still see stripes from left to right.' : `Nearly: left and right don't match yet.`; },
        hints: ['A quarter turn.', 'Half a turn is <code>Math.PI</code>, so a quarter is <code>Math.PI / 2</code>.'],
      },
      {
        say: S`<p><code>scale(amount)</code> zooms: 2 is twice as large, 0.5 half as large. Two more numbers scale the width and the height apart: <code>scale(amount, x, y)</code>.</p>
<p>You need them, because hydra counts 0 to 1 across <i>and</i> 0 to 1 down, on a screen that is wider than it is tall. So a round shape comes out as an egg. This screen is 16 wide for every 9 high.</p>`,
        task: 'Make the egg a circle: scale only its width.',
        ...fill('shape(99, 0.5)⟪.scale(1, 9 / 16)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const { x, y } = reach(pic(r, 1, { w: 128, h: 72 })); return y < 8 ? 'It has become too small to measure.' : Math.abs(x / y - 1) < 0.1 ? true : `It is ${n2(x / y)} times as wide as it is high.`; },
        hints: ['The width is 16/9 too much.', '<code>.scale(1, 9 / 16)</code>. In the real hydra, <code>height / width</code> works for any window.'],
      },
      {
        say: S`<p><code>repeat(x, y)</code> lays the picture out like tiles, and <code>pixelate(x, y)</code> cuts it into blocks, each block one colour. Both want a number across and a number down.</p>`,
        task: 'Make this picture: four triangles across, three down.',
        ...fill('shape(3, 0.5)⟪.repeat(4, 3)¦⟫.out()'), target: 'shape(3, 0.5).repeat(4, 3).out()',
        check: same('shape(3, 0.5).repeat(4, 3).out()', { tol: 0.03 }),
        hints: ['Across first, then down.'],
      },
      {
        say: S`<p>Order matters. Each link works on the picture as it is at that moment. Turn first and cut into blocks after, and the blocks stand upright. Cut first and turn after, and the blocks are turned as well.</p>`,
        task: 'Here the blocks are tilted along with the stripes. Make the same tilted stripes with upright blocks.',
        code: 'osc(20, 0).pixelate(16, 9).rotate(0.7).out()', solution: 'osc(20, 0).rotate(0.7).pixelate(16, 9).out()', target: 'osc(20, 0).rotate(0.7).pixelate(16, 9).out()',
        check: same('osc(20, 0).rotate(0.7).pixelate(16, 9).out()'),
        hints: ['Same links, another order.'],
      },
      {
        say: S`<p><code>scrollX(amount, speed)</code> slides the picture sideways, and what leaves on one side comes back on the other. The amount is in screens: 0.5 is half a screen. A positive amount slides to the left. <code>scrollY</code> does the same for up and down.</p>`,
        task: 'Put the square in the left half, a quarter of the way across.',
        ...fill('shape(4, 0.2).scrollX(⟪0.25¦0⟫).out()'),
        check: r => { const no = ran(r); if (no) return no; const m = middle(pic(r)); return Math.abs(m.x - 0.25) < 0.03 && Math.abs(m.y - 0.5) < 0.04 ? true : `Its middle is at x ${n2(m.x)}, y ${n2(m.y)}.`; },
        hints: ['It starts at 0.5 and has to get to 0.25.'],
      },
      {
        say: S`<p>Somebody wanted a square standing on its corner, an eighth of a turn, and wrote 45.</p>`,
        task: 'Find out why the square leans strangely, and repair it.',
        ...fill('shape(4, 0.4).rotate(⟪Math.PI / 4¦45⟫).out()'),
        check: same('shape(4, 0.4).rotate(Math.PI / 4).out()', { tol: 0.015 }),
        hints: ['Which unit is 45 in, and which one does hydra want?', 'A whole turn is <code>2 * Math.PI</code>. An eighth of that is <code>Math.PI / 4</code>.'],
      },
      {
        say: '<p>And one to think through without running it.</p>',
        quiz: { q: '<code>shape(4, 0.2).repeat(3, 3).scrollX(0.1)</code> or <code>shape(4, 0.2).scrollX(0.1).repeat(3, 3)</code>: is the picture the same?', options: ['Yes, both are nine squares moved by a tenth', 'No. The first slides the whole wall by a tenth of the screen, the second slides each square by a tenth of its tile', 'No. The second shows only three squares'], answer: 1,
          why: 'The link works on the picture so far. After repeat the picture is a wall of nine, before it a single square. So the first moves three times as far.',
          wrong: { 0: 'A tenth of the screen is three times a tenth of a tile.', 2: 'repeat(3, 3) gives nine in both.' } },
      },
    ],
    outro: '<p>Places are done. Now the colours.</p>',
  },
  {
    id: 'colours', title: 'colour as arithmetic', minutes: 17, bench: 'hydra', lang: 'hydra',
    blurb: 'Tint, brighten, invert, cut into steps. Each colour link is a small sum on three numbers.',
    steps: [
      {
        say: S`<p>Colour links leave every place where it is and calculate with its red, green and blue. <code>color(r, g, b)</code> <b>multiplies</b>: red times r, green times g, blue times b. With 1 a colour stays, with 0 it is gone.</p>`,
        task: 'Tint the grey stripes orange, so that no blue is left.',
        ...fill('osc(20)⟪.color(1, 0.5, 0)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const [a, b, c] = mean(pic(r)); return a > 0.3 && b > a * 0.25 && b < a * 0.8 && c < 0.05 ? true : `On average red ${n2(a)}, green ${n2(b)}, blue ${n2(c)}.`; },
        hints: ['The same three numbers as the orange of <code>solid</code>.'],
      },
      {
        say: S`<p><code>brightness(amount)</code> <b>adds</b> the amount to all three. Together, multiply and add can put any range where you want it.</p>
<p>Noise runs from -1 to 1, and its lower half is lost in black. Times 0.5 makes -0.5 to 0.5. Plus 0.5 makes 0 to 1.</p>`,
        task: 'Show all of the noise: black valleys, white tops, greys between.',
        ...fill('noise(4)⟪.color(0.5, 0.5, 0.5).brightness(0.5)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r), m = bright(p), k = share(p, 0, 0.01), w = share(p, 0.99, 1); return k > 0.12 ? `${Math.round(k * 100)}% of the screen is still black.` : w > 0.12 ? `${Math.round(w * 100)}% of the screen is pure white now: too bright.` : spread(p) < 0.08 ? 'It has almost no contrast left.' : Math.abs(m - 0.5) < 0.15 ? true : `The average is ${n2(m)}; I expected about 0.5.`; },
        hints: ['First <code>color</code> with three equal numbers, then <code>brightness</code>.', '<code>.color(0.5, 0.5, 0.5).brightness(0.5)</code>'],
      },
      {
        say: S`<p>Inside a chain the numbers may go below 0 and above 1. Only when <code>.out()</code> writes them to the screen are they cut off at 0 and 1.</p>`,
        quiz: { q: 'What does <code>solid(0.8, 0.8, 0.8).brightness(0.5).brightness(-0.5)</code> show?', options: ['Grey 0.5: it was cut off at 1 on the way', 'Grey 0.8: up and down by the same amount', 'White: 0.8 and 0.5 is more than 1'], answer: 1,
          why: '0.8 + 0.5 is 1.3, and 1.3 - 0.5 is 0.8 again. The chain keeps 1.3 as it is. Only the end cuts.',
          wrong: { 0: 'That would happen if every link cut off at 1. Only .out() does.', 2: 'In the middle it is more than 1, but the second brightness brings it back.' } },
      },
      {
        say: S`<p><code>thresh(limit, softness)</code> compares: brighter than the limit becomes white, the rest black. <code>posterize(steps)</code> does this with several steps, like a poster printed in a few inks.</p>`,
        task: 'Cut the noise into hard black and white, with black and white areas each at least a fifth of the screen.',
        ...fill('noise(4, 0.1)⟪.thresh(0.1)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r), g = share(p, 0.1, 0.9), b = share(p, 0, 0.1), w = share(p, 0.9, 1); return g > 0.2 ? `${Math.round(g * 100)}% of the screen is still grey.` : b < 0.2 ? 'There is hardly any black.' : w < 0.2 ? `Only ${Math.round(w * 100)}% is white. A lower limit lets more through.` : true; },
        hints: ['The default limit is 0.5, and noise is seldom that high.', 'Try 0.1 or even 0.'],
      },
      {
        say: S`<p>This was copied from a design where colours go up to 255. Everything that isn't black burns out to flat colour, with hard edges.</p>`,
        task: 'Give the stripes the same orange, soft again, in hydra\'s own numbers.',
        ...fill('osc(20, 0.1).color(⟪1, 120 / 255, 0¦255, 120, 0⟫).out()'),
        check: same('osc(20, 0.1).color(1, 0.4706, 0).out()', { not: 'The orange is 255, 120, 0 out of 255.' }),
        hints: ['Divide each by 255.', '120 / 255 is about 0.47. You may leave the division in the code.'],
      },
      {
        say: S`<p><code>invert()</code> turns every number v into 1 - v. <code>hue(amount)</code> turns the colours round the colour circle: 1 is once round. <code>saturate(amount)</code> makes colours stronger above 1, and 0 leaves grey.</p>`,
        task: 'Make this picture. It starts from the same stripes, uses two colour links, and one of them is <code>posterize(3, 1)</code>.',
        ...fill('osc(6, 0, 1)⟪.posterize(3, 1).invert()¦⟫.out()'), target: 'osc(6, 0, 1).posterize(3, 1).invert().out()',
        check: same('osc(6, 0, 1).posterize(3, 1).invert().out()', { tol: 0.03 }),
        hints: ['Without the second link, compare the left edge: where yours is bright, the wanted one is dark.', '<code>invert()</code>.'],
      },
      {
        say: '<p>Order again, now with colours.</p>',
        quiz: { q: 'A white screen: <code>solid(1, 1, 1).color(1, 0, 0).invert()</code>. What colour?', options: ['Red', 'Cyan: no red, full green and blue', 'Black'], answer: 1,
          why: 'After color it is 1, 0, 0. Inverted: 0, 1, 1, which is cyan. The other way round, invert first makes black, and black times anything stays black.',
          wrong: { 0: 'That is what comes in to invert. It doesn\'t come out like that.', 2: 'That is the other order: first invert, then color.' } },
      },
    ],
    outro: '<p>One picture at a time so far. Next you put two together.</p>',
  },
];
