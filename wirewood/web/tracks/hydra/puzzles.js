// hydra: puzzles, the playground's starter and the in-app tests
import { fill } from '../../core/fill.js';
import { ran, same, pic, diff, want, at, lum, sketch } from './see.js';
import { OPEN, MIDDLE, END } from './lessons-stage.js';
const S = String.raw, base = { bench: 'hydra', lang: 'hydra' };
const BOARD = 'osc(8 * Math.PI, 0).thresh()\n  .diff(osc(8 * Math.PI, 0).thresh().rotate(Math.PI / 2))\n  .out()';

export const puzzles = [
  { id: 'hydra-board', title: 'a board for a game', ...base, target: BOARD,
    say: '<p>Hard stripes are half of a chessboard. Where two sets of stripes agree the field is black, and where they differ it is white.</p>',
    task: 'Turn the stripes into a board of light and dark fields.',
    ...fill('osc(8 * Math.PI, 0).thresh()⟪\n  .diff(osc(8 * Math.PI, 0).thresh().rotate(Math.PI / 2))\n  ¦⟫.out()'),
    check: same(BOARD, { tol: 0.04 }), hints: ['Which mixer shows how far two pictures are apart?', 'The second set of stripes is turned by a quarter.'] },
  { id: 'hydra-ring', title: 'a ring', ...base, target: 'shape(99, 0.7).sub(shape(99, 0.5)).out()',
    say: '<p>Hydra has no ring. It has discs.</p>',
    task: 'Make a ring from two discs, of radius 0.7 and 0.5.',
    ...fill('shape(99, 0.7)⟪.sub(shape(99, 0.5))¦⟫.out()'),
    check: same('shape(99, 0.7).sub(shape(99, 0.5)).out()', { tol: 0.02 }), hints: ['Take the small one away from the large one.', '<code>sub</code> or <code>diff</code>.'] },
  { id: 'hydra-loop', title: 'round in four seconds', ...base,
    say: '<p>You want to export a loop of exactly four seconds. The last picture has to run into the first without a jump.</p>',
    task: 'Let the colours turn round exactly once in four seconds, at an even speed.',
    ...fill('gradient().rotate(() => time⟪ * 2 * Math.PI / 4¦⟫).out()'),
    check: r => { const no = ran(r); if (no) return no; const a = pic(r, 0.5); return diff(a, pic(r, 2.5)) < 0.05 ? 'After two seconds it is already back at the start, or it doesn\'t turn.' : diff(a, pic(r, 4.5)) > 0.02 ? 'After four seconds the picture is not the same again.' : Math.abs(diff(a, pic(r, 1.5)) - diff(pic(r, 1.5), pic(r, 2.5))) > 0.03 ? 'It doesn\'t turn at an even speed.' : true; },
    hints: ['Once round is 2 * π.', 'After 4 seconds the angle must be 2 * π, so each second adds a quarter of that.'] },
  { id: 'hydra-comet', title: 'the comet that ate the sky', ...base,
    say: '<p>This comet should have a tail that fades. After a few seconds there is only a white band.</p>',
    task: 'Repair the tail: visible behind the head, and gone a second later.',
    ...fill(S`shape(99, 0.1)
  .scrollX(() => Math.sin(time * 2) * 0.35)
  .add(src(o0)⟪, 0.85¦⟫)
  .out()`),
    check: r => { const no = ran(r); if (no) return no; const head = want('shape(99, 0.1).scrollX(() => Math.sin(time * 2) * 0.35).out()', 7), p = pic(r, 7); let a = 0, b = 0; for (let i = 0; i < p.d.length; i += 4) { a += lum(p.d, i); b += lum(head.d, i); } return a / b > 4 ? `At second 7 there is ${(a / b).toFixed(0)} times as much light as the head alone gives.` : a / b < 1.2 ? 'The tail is gone altogether.' : true; },
    hints: ['add has a second number, and it is 1 when you leave it out.', 'Something under 0.95.'] },
  { id: 'hydra-knots', title: 'three knots', ...base,
    say: '<p>Somebody typed this in the dark. It should be red cells, bent by noise, behind a round window that keeps still.</p>',
    task: 'Find the mistakes.',
    code: S`voronoi(10, 0)
  .mult(shape(99, 0.7))
  .modulate(0.2, noise(3, 0))
  .color(255, 0, 0)`,
    solution: S`voronoi(10, 0)
  .modulate(noise(3, 0), 0.2)
  .mult(shape(99, 0.7))
  .color(1, 0, 0)
  .out()`,
    check: same('voronoi(10, 0).modulate(noise(3, 0), 0.2).mult(shape(99, 0.7)).color(1, 0, 0).out()', { tol: 0.012 }),
    hints: ['One is about the order of two things in brackets, one about the size of a number, one about the end.', 'When the window still wobbles: bend first, cut after.'] },
];

export const playground = {
  ...base, file: 'sketch.js', starter: OPEN + MIDDLE + END,
  about: `<p>Make sketches. The starter is the piece from the last lesson, in three parts.</p>
    <p>Sources: <code>osc noise voronoi shape gradient solid src(o1)</code>. A line <code>// at 8</code> starts the lines under it at second 8; in the real hydra it is only a comment, so there you run each part yourself with Alt and Enter.</p>
    <p>Pictures that flash more than three times in a second are held still.</p>`,
};

export const tests = [
  { name: 'hydra: a chain draws, and the last place link sees the address first', run: async () => {
    const p = pic({ code: 'gradient().scrollX(0.25).out()' }, 0.2);
    return Math.abs(at(p, 0.5, 0.5)[0] - 0.75) < 0.02 ? true : 'red in the middle is ' + at(p, 0.5, 0.5)[0];
  } },
  { name: 'hydra: a mistake names its line here too', run: async () => {   // the browser counts lines in its own way
    const s = sketch('osc(10)\n  .out()\nnoize(3).out()');
    return s.error && s.line === 3 && /noise/.test(s.error) ? true : `line ${s.line}: ${s.error}`;
  } },
];
