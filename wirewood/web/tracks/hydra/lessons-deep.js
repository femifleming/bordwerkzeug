// hydra, going deep: coordinates, fields, feedback, the shader behind a chain
import { fill } from '../../core/fill.js';
import { ran, same, pic, want, diff, middle, share, bright, at, lum, slid, spread, n2 } from './see.js';
const S = String.raw;
const grey = (p, x, y) => lum(at(p, x, y), 0);

export default [
  {
    id: 'coords', title: 'every place asks a question', minutes: 20, bench: 'hydra', lang: 'hydra',
    chapter: 'going deep', chapterNote: 'What happens inside a chain, and how to play a whole set with it.',
    blurb: 'A place link moves no picture. It changes the question that each pixel asks.',
    steps: [
      {
        say: S`<p>Nothing really slides or turns in hydra. For every pixel the chain starts with an address: x from 0 at the left to 1 at the right, y from 0 at the top to 1 at the bottom. The source answers one question: <i>which colour belongs to this address?</i></p>
<p>A place link changes the address before the source sees it. <code>scrollX(0.25)</code> adds 0.25 to x. The pixel at the left edge then asks for 0.25, and gets what used to be a quarter of the way in. So the picture seems to move left.</p>
<p><code>gradient()</code> is the best tool to see this, because its red <i>is</i> x and its green <i>is</i> y.</p>`,
        code: 'gradient().scrollX(0.25).out()',
        quiz: { q: 'How much red does the pixel in the very middle of the screen show now?', options: ['0.25', '0.5', '0.75'], answer: 2,
          why: 'Its own x is 0.5. The link adds 0.25, so it asks gradient for x = 0.75, and red is x.',
          wrong: { 0: 'That is the pixel at the left edge: 0 + 0.25.', 1: 'That was true without the link.' } },
      },
      {
        say: S`<p><code>scale(2)</code> measures how far the address is from the middle and <b>divides</b> that by 2. Every pixel asks for something nearer to the middle, so the picture looks twice as large.</p>
<p>What if the distance is divided by -1? Remember that <code>scale(amount, x, y)</code> has a number for the width alone.</p>`,
        task: 'Mirror the picture: red full at the left and gone at the right. Green stays as it is.',
        ...fill('gradient()⟪.scale(1, -1, 1)¦⟫.out()'),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r), a = at(p, 0, 0), b = at(p, 0.99, 0.99); return a[0] > 0.9 && b[0] < 0.1 ? (a[1] < 0.1 && b[1] > 0.9 ? true : 'Red is mirrored, but green has turned over as well.') : `Red is ${n2(a[0])} at the left and ${n2(b[0])} at the right.`; },
        hints: ['Scale the width by a negative number.', '<code>.scale(1, -1, 1)</code>'],
      },
      {
        say: S`<p>Now <code>modulate</code> is no mystery. It adds a <b>colour</b> to the address: red times the amount to x, green times the amount to y. Blue does nothing.</p>
<p>A flat colour moves every address equally, so it slides the picture. Colours may be negative inside a chain.</p>`,
        task: 'Use modulate with <code>solid</code> to bring the square to x = 0.75, three quarters of the way across.',
        ...fill('shape(4, 0.2).modulate(solid(⟪-0.25¦0⟫, 0), 1).out()'),
        check: r => { const no = ran(r); if (no) return no; const m = middle(pic(r)); return Math.abs(m.x - 0.75) < 0.03 && Math.abs(m.y - 0.5) < 0.04 ? true : `Its middle is at x ${n2(m.x)}, y ${n2(m.y)}.`; },
        hints: ['Adding to the address moves the picture the other way.', 'The pixel at 0.75 has to ask for 0.5. What must be added?'],
      },
      {
        say: S`<p>This explains a nuisance. An <code>osc</code> lies between 0 and 1, so on average it adds half its amount to every address. Things bend, and the whole picture also creeps up and to the left. Noise lies around 0 and has no such drift.</p>`,
        task: 'Keep the waves, and bring the square back to the middle: let the hidden osc swing around 0.',
        ...fill(S`shape(4, 0.4)
  .modulate(osc(30, 0).rotate(Math.PI / 2)⟪.brightness(-0.5)¦⟫, 0.3)
  .out()`),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r), m = middle(p); return Math.abs(m.x - 0.5) > 0.04 || Math.abs(m.y - 0.5) > 0.05 ? `The middle of the light is at x ${n2(m.x)}, y ${n2(m.y)}.` : diff(p, want('shape(4, 0.4).out()')) < 0.03 ? 'It is in the middle, but the waves are gone.' : true; },
        hints: ['0 to 1 has to become -0.5 to 0.5.', 'Subtract a half with <code>.brightness(-0.5)</code>, inside the brackets.'],
      },
      {
        say: S`<p>Put both together and you can build <code>scale</code> yourself. Zooming in by 2 means: ask for a place half as far from the middle. In other words, take the distance to the middle and add it times -0.5.</p>
<p>The gradient gives the address. The line below measures from the top left corner, so it zooms into that corner.</p>`,
        task: 'Make it zoom into the middle, exactly like <code>voronoi(8, 0).scale(2)</code>, still with modulate.',
        ...fill(S`voronoi(8, 0)
  .modulate(gradient()⟪.brightness(-0.5)¦⟫, -0.5)
  .out()`), target: 'voronoi(8, 0).scale(2).out()',
        check: same('voronoi(8, 0).scale(2).out()', { tol: 0.03 }),
        hints: ['Where must the gradient be 0, so that nothing moves there?', 'The same trick as in the last step.'],
      },
      {
        say: '<p>And a trap that costs people an evening.</p>',
        quiz: { q: '<code>osc(40).modulate(noise(3), 0.2)</code> bends both ways. You draw the noise into o1 and use <code>modulate(src(o1), 0.2)</code>. Now it bends one way only. Why?', options: ['src turns a picture into grey', 'o1 stores 0 to 1, so the negative half of the noise is lost', 'o1 is one picture late'], answer: 1,
          why: 'An output keeps colours from 0 to 1 in 256 steps. Store the noise as noise * 0.5 + 0.5 and take 0.5 off again after src(o1).',
          wrong: { 0: 'src gives the colours exactly as stored.', 2: 'True, it is one picture late, but that is a 60th of a second.' } },
      },
    ],
    outro: '<p>A chain is a question that travels to the source, and a colour that travels back.</p>',
  },
  {
    id: 'fields', title: 'hills and cells', minutes: 18, bench: 'hydra', lang: 'hydra',
    blurb: 'Build rough ground from smooth noise, fold it, drift it, and see what a voronoi cell measures.',
    steps: [
      {
        say: S`<p>One noise looks like a duvet. Real clouds and mountains have large shapes with smaller ones on them, and smaller ones on those. So add noises: each one twice as fine and half as strong. Such a layer is called an <b>octave</b>, as in music, because its frequency doubles.</p>`,
        task: 'Add two octaves: <code>noise(6, 0)</code> with amount 0.5 and <code>noise(12, 0)</code> with amount 0.25.',
        ...fill(S`noise(3, 0)
⟪  .add(noise(6, 0), 0.5)
  .add(noise(12, 0), 0.25)
¦⟫  .out()`), target: 'noise(3, 0).add(noise(6, 0), 0.5).add(noise(12, 0), 0.25).out()',
        check: same('noise(3, 0).add(noise(6, 0), 0.5).add(noise(12, 0), 0.25).out()', { tol: 0.015 }),
        hints: ['<code>add</code> takes a picture and then an amount.'],
      },
      {
        say: S`<p>Read noise as height and you can draw a map. Each band of height gets one grey, as an atlas does with greens and browns. First lift the noise from -1..1 to 0..1, then cut it into levels.</p>`,
        task: 'Cut the hills into six levels with <code>posterize(6, 1)</code>, without losing the valleys.',
        ...fill(S`noise(3, 0)
  .color(0.5, 0.5, 0.5)
  .brightness(0.5)
⟪  .posterize(6, 1)
¦⟫  .out()`), target: 'noise(3, 0).color(0.5, 0.5, 0.5).brightness(0.5).posterize(6, 1).out()',
        check: same('noise(3, 0).color(0.5, 0.5, 0.5).brightness(0.5).posterize(6, 1).out()', { tol: 0.012 }),
        hints: ['It has to come after brightness, when there is nothing negative left.'],
      },
      {
        say: S`<p>Let noise bend noise and the hills fold into something like marble or smoke. People call this <b>domain warping</b>: the domain is the set of addresses, and you warp it before you ask.</p>`,
        task: 'Fold <code>noise(3, 0)</code> with <code>noise(2, 0)</code>, amount 0.4.',
        ...fill('noise(3, 0)⟪.modulate(noise(2, 0), 0.4)¦⟫.out()'), target: 'noise(3, 0).modulate(noise(2, 0), 0.4).out()',
        check: same('noise(3, 0).modulate(noise(2, 0), 0.4).out()', { tol: 0.02 }),
        hints: ['Noise is already centred on 0, so nothing else is needed.'],
      },
      {
        say: S`<p>In a voronoi, each pixel finds its nearest hidden point. Two numbers come out: <i>which</i> point it is, and <i>how far</i> away. The first gives each cell its own grey. The second makes it darker towards the edge, and <code>blending</code>, the third number, says how much of that you see.</p>`,
        task: 'Make flat cells, like stained glass: every cell one even grey.',
        ...fill('voronoi(8, 0⟪, 0¦⟫).out()'), target: 'voronoi(8, 0, 0).out()',
        check: same('voronoi(8, 0, 0).out()', { tol: 0.008 }),
        hints: ['The default blending is 0.3. You want none.'],
      },
      {
        say: S`<p>The second number of noise doesn't slide the hills. Noise has a hidden third direction, and time walks along it, so the hills boil on the spot. Clouds should drift.</p>
<p>You could use <code>scrollX(0, 0.06)</code>. It wraps round at the edge, though, and noise doesn't fit its own other side: you would see a seam pass by. Adding to the address with <code>modulate</code> never wraps.</p>`,
        task: 'Let the hills drift sideways without boiling: about a sixteenth of a screen a second.',
        ...fill(S`noise(4, ⟪0¦0.5⟫)
⟪  .modulate(solid(() => time * 0.06, 0), 1)
¦⟫  .out()`),
        check: r => {
          const no = ran(r); if (no) return no;
          const a = pic(r, 1), b = pic(r, 2), k = Math.round(slid(a, b) * a.w);
          if (diff(a, b) < 0.004) return 'Now everything stands still.';
          let s = 0, n = 0; for (let y = 0; y < a.h; y++) for (let x = 8; x < a.w - 8; x++) { s += Math.abs(grey(a, (x + 0.5) / a.w, (y + 0.5) / a.h) - grey(b, (x + k + 0.5) / a.w, (y + 0.5) / a.h)); n++; }
          return s / n > 0.035 ? 'The hills still change their shape.' : k === 0 ? 'They don\'t change shape, and I see no drift to the side.' : true;
        },
        hints: ['First stop the boiling: speed 0.', 'Then <code>.modulate(solid(() =&gt; time * 0.06, 0), 1)</code>.'],
      },
      {
        say: '<p>All this is calculated for every pixel, sixty times a second.</p>',
        quiz: { q: 'Your sketch has six octaves of noise and stutters on an old laptop. What do you give up first?', options: ['The first octave, because it covers the whole screen', 'The last octaves: they cost as much as the first and add the least', 'The colours at the end of the chain'], answer: 1,
          why: 'Every octave costs the same, whatever its amount. The sixth has a strength of 1/32, which hardly anyone sees.',
          wrong: { 0: 'It is the one you see best. Its size on the screen doesn\'t change its cost.', 2: 'A colour link is a few sums. One noise is a hundred or so.' } },
      },
    ],
    outro: '<p>Until now each picture forgot the last one. That is about to change.</p>',
  },
  {
    id: 'feedback', title: 'a picture that remembers', minutes: 24, bench: 'hydra', lang: 'hydra',
    blurb: 'Feed the last picture into the next. Trails, tunnels, and why some of them run away.',
    steps: [
      {
        say: S`<p>Point a camera at its own screen and you get a tunnel. Hydra can do that inside: <code>src(o0)</code> in a chain that ends in <code>o0</code> gives you <b>the picture before this one</b>.</p>
<p>Add a slightly weaker copy of the last picture to the new one, and a moving thing leaves a trail. The amount, 0.9 say, is called the <b>gain</b>.</p>`,
        task: 'Give the dot a trail: add <code>src(o0)</code> with a gain of 0.9.',
        ...fill(S`shape(99, 0.1)
  .scrollX(() => Math.sin(time * 2) * 0.3)
⟪  .add(src(o0), 0.9)
¦⟫  .out()`),
        check: r => { const no = ran(r); if (no) return no; const t = [2.4, 3.1], a = t.map(k => middle(pic(r, k)).size), b = t.map(k => middle(want('shape(99, 0.1).scrollX(() => Math.sin(time * 2) * 0.3).out()', k)).size), q = Math.max(...a.map((v, i) => v / b[i])); return pic(r, 2.4) && middle(pic(r, 6)).size > 0.5 ? 'The trail never fades, and fills the screen.' : q > 1.3 ? true : 'I see the dot, and no trail behind it.'; },
        hints: ['<code>.add(src(o0), 0.9)</code>, after the scroll, or the old picture is scrolled as well.'],
      },
      {
        say: S`<p>With gain 0.9 a spot has 0.9 of its light after one picture, 0.81 after two, 0.9 ** n after n. This is the same sum as an echo that dies away. Here a disc lights up for a moment and then fades.</p>`,
        task: 'Choose the gain so that half the light is left after 30 pictures. (Half a second on most screens.)',
        ...fill(S`let on = () => time < 0.2 ? 1 : 0
shape(99, 0.6).color(on, on, on)
  .add(src(o0), ⟪0.5 ** (1 / 30)¦0.9⟫)
  .out()`),
        check: r => { if (ran(r, { flat: true, t: 0.1 })) return ran(r, { flat: true, t: 0.1 }); const v = grey(pic(r, 1.17), 0.5, 0.5); return v > 0.43 && v < 0.57 ? true : `After 30 pictures ${Math.round(v * 100)}% is left.`; },
        hints: ['You want gain ** 30 to be 0.5.', 'So the gain is <code>0.5 ** (1 / 30)</code>, about 0.977.'],
      },
      {
        say: S`<p>Take a slow fade of 0.99, wait, and a ghost stays on the screen for ever. The output stores each colour in 256 steps. At step 40, times 0.99 is 39.6, which is rounded to 40 again. The fade is stuck.</p>
<p>The cure: also take away a small fixed amount each time, a bit more than one step (1/255 is 0.004).</p>`,
        task: 'Make the ghost go away completely, and keep the fade slow.',
        ...fill(S`let on = () => time < 0.2 ? 1 : 0
shape(99, 0.6).color(on, on, on)
  .add(src(o0), 0.99)
⟪  .brightness(-0.005)
¦⟫  .out()`),
        check: r => { if (ran(r, { flat: true, t: 0.1 })) return ran(r, { flat: true, t: 0.1 }); const a = grey(pic(r, 1), 0.5, 0.5), b = grey(pic(r, 12), 0.5, 0.5); return a < 0.3 ? 'It fades too fast now: after a second hardly anything is left.' : b > 0.01 ? `After 12 seconds a ghost of ${n2(b)} is still there.` : true; },
        hints: ['Which colour link adds a fixed amount, also a negative one?', '<code>.brightness(-0.005)</code> as the last link before out.'],
      },
      {
        say: S`<p>When something is added on every picture, light piles up. With input <i>in</i> and gain <i>g</i> it settles where what comes in equals what is lost: at in / (1 - g). With 0.2 and 0.9 that is 2, far past white. At gain 1 there is no such place at all, and it runs away.</p>`,
        task: 'Keep the gain of 0.9, and choose the input so that the screen settles at half grey, 0.5.',
        ...fill(S`let k = ⟪0.05¦0.2⟫
solid(k, k, k).add(src(o0), 0.9).out()`),
        check: r => { const no = ran(r, { flat: true }); if (no) return no; const v = bright(pic(r, 5)); return Math.abs(v - 0.5) < 0.05 ? true : `It settles at ${n2(v)}.`; },
        hints: ['in / (1 - 0.9) = 0.5', 'So the input is 0.5 times 0.1.'],
      },
      {
        say: S`<p><code>blend</code> can't run away. <code>src(o0).blend(b, 0.1)</code> keeps nine tenths of the old and takes one tenth of the new, so the result always lies between the two.</p>
<p>Now move the old picture a little each time. A zoom of 1.04 looks like nothing once, and like a tunnel sixty times a second.</p>`,
        task: 'Let the old picture grow by 1.04 on each round, so that the square streams outwards.',
        ...fill(S`src(o0)⟪.scale(1.04)¦⟫
  .blend(shape(4, 0.3).rotate(() => time), 0.1)
  .out()`),
        check: r => { const no = ran(r, { t: 2 }); if (no) return no; const p = pic(r, 3), v = bright(p, 0.05, 0.3, 0.2, 0.7), c = grey(p, 0.5, 0.5); return c > 0.98 && v > 0.9 ? 'Everything is white: it ran away.' : v > 0.02 ? true : 'Nothing gets further out than the square itself.'; },
        hints: ['The link belongs to the old picture: directly after <code>src(o0)</code>.'],
      },
      {
        say: '<p>Feedback counts pictures, not seconds.</p>',
        quiz: { q: 'At home your screen shows 60 pictures a second, the projector at the venue 120. What happens to a trail with gain 0.95?', options: ['Nothing, hydra works with time', 'It fades twice as fast', 'It fades half as fast'], answer: 1,
          why: 'Each picture takes 5% away, and there are twice as many. The square root of the gain, about 0.975, gives the old trail back. Try your feedback on the real machine before the doors open.',
          wrong: { 0: 'time does run in seconds, but src(o0) steps once per picture.', 2: 'More pictures a second means more fading a second.' } },
      },
    ],
    outro: '<p>Gain under 1, a small loss, and a slight move: most feedback pictures are made of these.</p>',
  },
  {
    id: 'shader', title: 'the shader behind the chain', minutes: 24, bench: 'hydra', lang: 'hydra',
    blurb: 'Hydra writes a program for the graphics card. Read it, then add functions of your own to the language.',
    steps: [
      {
        say: S`<p>Your chain is never carried out link by link. When you call <code>.out()</code>, hydra writes one program in <b>GLSL</b>, the language of graphics cards, and the card runs it for all pixels at the same time. Such a program is a <b>fragment shader</b>.</p>
<p>You can read it: <code>.glsl()</code> gives a list with the text as its first item.</p>`,
        task: 'Print the shader of this chain with <code>console.log</code>, and look for the line that starts with <code>gl_FragColor</code>.',
        ...fill(S`let chain = osc(10, 0).rotate(1).invert()
chain.out()
⟪console.log(chain.glsl()[0])¦⟫`),
        check: r => { if (!r.ok) return ran(r); return /gl_FragColor/.test(r.output) ? true : 'Nothing that looks like a shader was printed.'; },
        hints: ['<code>chain.glsl()</code> is a list, <code>[0]</code> is its first item.', '<code>console.log(chain.glsl()[0])</code>'],
      },
      {
        say: S`<p>That line reads from the inside out, something like <code>invert(osc(rotate(st, ...), ...), ...)</code>. The address <code>st</code> goes in, rotate changes it, osc makes a colour from it, invert changes the colour.</p>`,
        quiz: { q: 'What does <code>osc(10).rotate(1).kaleid(4)</code> look like inside?', options: ['osc(rotate(kaleid(st)))', 'kaleid(rotate(osc(st)))', 'osc(kaleid(rotate(st)))'], answer: 0,
          why: 'Place links wrap round the address, the last one innermost. So the last place link sees the address first. That is why links seem to work "on the picture so far".',
          wrong: { 1: 'kaleid works on an address, and osc gives back a colour. The other way round it fits.', 2: 'Then rotate would be the last link in the chain.' } },
      },
      {
        say: S`<p>With <code>setFunction</code> you teach hydra a new word. You give a name, a type, the inputs, and the body in GLSL. For type <code>'src'</code> the body gets the address <code>_st</code> and returns a colour.</p>
<p>GLSL in a minute: <code>float</code> is a number, <code>vec2</code> two of them, <code>vec4</code> four (red, green, blue, opacity). <code>length(v)</code> is how long a step is. Every line ends in <code>;</code> and whole numbers need a point: <code>1.0</code>.</p>`,
        task: 'Finish <code>rings</code>: <code>v</code> should be a wave over the distance: <code>sin(d * n) * 0.5 + 0.5</code>.',
        ...fill(S`setFunction({
  name: 'rings', type: 'src',
  inputs: [{ name: 'n', type: 'float', default: 40 }],
  glsl: ${'`'}
    float d = length(_st - 0.5);
    float v = ⟪sin(d * n) * 0.5 + 0.5¦0.0⟫;
    return vec4(v, v, v, 1.0);
  ${'`'}
})
rings(60).out()`),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); let e = 0; for (const [x, y] of [[0.3, 0.5], [0.5, 0.2], [0.8, 0.7], [0.62, 0.41]]) { const i = [(Math.floor(x * p.w) + 0.5) / p.w - 0.5, (Math.floor(y * p.h) + 0.5) / p.h - 0.5]; e = Math.max(e, Math.abs(at(p, x, y)[0] - (Math.sin(Math.hypot(...i) * 60) / 2 + 0.5))); } return e < 0.03 ? true : 'There is a picture, and the wave isn\'t the one asked for yet.'; },
        hints: ['<code>d</code> and <code>n</code> are both floats, and 0.5 already has its point.', 'Keep the <code>;</code> at the end.'],
      },
      {
        say: S`<p>Type <code>'color'</code> makes a colour link. Its body gets the colour so far as <code>_c0</code>. <code>_c0.r</code> is its red, <code>_c0.rgb</code> are the three together.</p>
<p><code>mix(a, b, t)</code> goes from a (t = 0) to b (t = 1). With two colours for a and b, a grey picture becomes a <b>duotone</b>, like an old two-ink print.</p>`,
        task: 'Let <code>duo</code> go from <code>dark</code> to <code>light</code> along the red of the picture.',
        ...fill(S`setFunction({
  name: 'duo', type: 'color', inputs: [],
  glsl: ${'`'}
    vec3 dark = vec3(0.1, 0.0, 0.3);
    vec3 light = vec3(1.0, 0.8, 0.4);
    return vec4(⟪mix(dark, light, _c0.r)¦_c0.rgb⟫, 1.0);
  ${'`'}
})
osc(12, 0).duo().out()`),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r), g = want('osc(12, 0).out()'); let e = 0; for (const x of [0.05, 0.3, 0.5, 0.7, 0.9]) { const t = at(g, x, 0.5)[0]; at(p, x, 0.5).forEach((v, i) => { const [d, l] = [[0.1, 1], [0, 0.8], [0.3, 0.4]][i]; e = Math.max(e, Math.abs(v - (d + (l - d) * t))); }); } return e < 0.03 ? true : 'The darkest places should be violet (0.1, 0, 0.3) and the lightest a warm yellow (1, 0.8, 0.4).'; },
        hints: ['<code>mix(dark, light, ...)</code>, and the third is <code>_c0.r</code>.'],
      },
      {
        say: S`<p>Type <code>'coord'</code> gets <code>_st</code> and returns a new address. This one folds the screen in the middle like a sheet of paper. The card refuses it: GLSL never turns a whole number into a float by itself.</p>`,
        task: 'Read the message and repair the body.',
        ...fill(S`setFunction({
  name: 'fold', type: 'coord', inputs: [],
  glsl: ${'`'}
    _st.x = abs(_st.x - 0.5) * ⟪2.0¦2⟫;
    return _st;
  ${'`'}
})
osc(20, 0, 1).fold().out()`),
        check: r => { const no = ran(r); if (no) return no; const p = pic(r); let e = 0; for (const x of [0.02, 0.13, 0.27, 0.41]) e = Math.max(e, Math.abs(at(p, x, 0.5)[0] - at(p, 0.9999 - x, 0.5)[0])); return e > 0.03 ? 'Left and right are not mirror images yet.' : spread(p) < 0.05 ? 'The stripes are gone.' : true; },
        hints: ['Which number has no point?', '<code>2.0</code>'],
      },
      {
        say: '<p>Knowing that a chain is one program helps to keep it fast.</p>',
        quiz: { q: 'You use the same heavy cloud (five noises) in three places of a chain. What makes it cheaper?', options: ['Store the chain in a JavaScript variable and use that three times', 'Draw the cloud once with .out(o1), and use src(o1) three times', 'Nothing: the card notices that they are the same'], answer: 1,
          why: 'src(o1) only looks a colour up. The price: o1 is one picture late, holds 0 to 1 only, and the cloud has the same address everywhere before you bend it.',
          wrong: { 0: 'The variable saves typing. The cloud is still written into the shader three times.', 2: 'Don\'t count on it: with three different bends they are three different sums.' } },
      },
    ],
    outro: '<p>What you teach hydra with setFunction also works on hydra.ojack.xyz: run that part first, then the chain.</p>',
  },
];
