// The Uxntal the deep chapter uses again and again: the rest of Varvara's device map, a few
// routines every program ends up carrying, and the small helpers its checks share. No DOM.
import { SYSTEM, CONSOLE, SCREEN, AUDIO, CONTROLLER, SETUP } from './programs.js';
export { SYSTEM, CONSOLE, SCREEN, AUDIO, CONTROLLER, SETUP };

export const MOUSE = '|90 @Mouse &vector $2 &x $2 &y $2 &state $1 &pad $3 &scrollx $2 &scrolly $2';
export const FILE = '|a0 @File &vector $2 &success $2 &stat $2 &delete $1 &append $1 &name $2 &length $2 &read $2 &write $2';
export const DATETIME = '|c0 @DateTime &year $2 &month $1 &day $1 &hour $1 &minute $1 &second $1 &dotw $1 &doty $2 &isdst $1';
/** all four voices: the same sixteen ports, sixteen apart */
export const AUDIO4 = [0, 1, 2, 3].map(i => `|${3 + i}0 @Audio${i} &vector $2 &position $2 &output $1 &pad $3 &adsr $2 &length $2 &addr $2 &volume $1 &pitch $1`).join('\n');

export const PRINT_STR = `@print-str ( str* -- )
\t&while
\t\tLDAk .Console/write DEO
\t\tINC2 LDAk ?&while
\tPOP2
\tJMP2r`;

export const PRINT_DIGIT = `@print-digit ( 0-f -- )
\tDUP #0a LTH ?{ #27 ADD }
\t#30 ADD .Console/write DEO
\tJMP2r`;

export const PRINT_BYTE = `@print-byte ( byte -- )
\tDUP #04 SFT print-digit
\t#0f AND !print-digit`;

/** the little library the include step keeps in its own file */
export const PRINT_TAL = `( print.tal: words for the console )

${PRINT_STR}

${PRINT_BYTE}

${PRINT_DIGIT}
`;

// ------------------------------------------------------------------ what the checks share

export const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
export const hx = (v, n = 2) => v.toString(16).padStart(n, '0');
export const showStack = s => s.length ? s.map(v => hx(v)).join(' ') : 'nothing';
export const hasStack = (want, why) => r => same(r.wst || [], want) ? true : `The stack holds ${showStack(r.wst || [])}; it should hold ${showStack(want)}.` + (why ? ' ' + why : '');
export const says = (want, why) => r => r.text === want ? true : r.text ? `It printed ${JSON.stringify(r.text)}; it should print ${JSON.stringify(want)}.` + (why ? ' ' + why : '') : 'Nothing was printed yet. ' + (why || '');
/** every pixel of two screens the same? (or the first place they differ, as text) */
export function sameScreen(a, b, box = null) {
  const [x0, y0, x1, y1] = box || [0, 0, Math.min(a.width, b.width), Math.min(a.height, b.height)];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (a.pixel(x, y) !== b.pixel(x, y)) return `at x ${hx(x, 4)}, y ${hx(y, 4)} there is colour ${a.pixel(x, y)} where ${b.pixel(x, y)} belongs`;
  return true;
}

// ------------------------------------------------------------------ pictures, written so you can see them

/** rows of '#' and anything else, 8 wide, as the 8 bytes of a 1bpp sprite */
export const sprite = rows => Array.from({ length: 8 }, (_, i) => { const r = rows[i] || ''; let b = 0; for (let c = 0; c < 8; c++) if (r[c] === '#') b |= 0x80 >> c; return b; });
/** bytes as Uxntal: four shorts a line */
export const talBytes = (bytes, per = 8) => { const out = []; for (let i = 0; i < bytes.length; i += per) { let l = ''; for (let k = i; k < Math.min(bytes.length, i + per); k++) l += hx(bytes[k]) + ((k - i) % 2 ? ' ' : ''); out.push('\t' + l.trim()); } return out.join('\n'); };

const DIGIT_ART = {
  0: [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '], 1: ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  2: [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'], 3: [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
  4: ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '], 5: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  6: [' ### ', '#    ', '#### ', '#   #', '#   #', '#   #', ' ### '], 7: ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '],
  8: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '], 9: [' ### ', '#   #', '#   #', ' ####', '    #', '    #', ' ### '],
};
/** the eight bytes of a digit's picture (5 by 7, a column free each side) */
export const digitGlyph = d => { const out = []; for (let r = 0; r < 8; r++) { const s = (DIGIT_ART[d][r] || '').padEnd(5); let b = 0; for (let c = 0; c < 5; c++) if (s[c] === '#') b |= 0x40 >> c; out.push(b); } return out; };
/** @digits: 0 to 9, eight bytes each */
export const DIGITS_TAL = '@digits ( 0 to 9: 8 bytes each )\n' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => talBytes(digitGlyph(d)) + ` ( ${d} )`).join('\n');

/** a ring, 24 by 24 pixels, cut into nine tiles: left to right, then top to bottom */
export const RING = (() => {
  const on = (x, y) => { const d = Math.hypot(x - 11.5, y - 11.5); return (d > 6.5 && d < 11) || d < 2.2; };
  const out = [];
  for (let t = 0; t < 9; t++) for (let v = 0; v < 8; v++) { let b = 0; for (let h = 0; h < 8; h++) if (on((t % 3) * 8 + h, Math.floor(t / 3) * 8 + v)) b |= 0x80 >> h; out.push(b); }
  return out;
})();
export const RING_TAL = '@ring ( nine tiles: a picture 24 pixels wide and 24 high )\n' + talBytes(RING);

export const QUARTER = sprite(['.....###', '...#####', '..######', '.#######', '.#######', '########', '########', '########']);
export const POINTER = sprite(['#.......', '##......', '###.....', '####....', '#####...', '###.....', '#.##....', '...#....']);
export const TILES = [
  sprite([]),
  sprite(['###.####', '###.####', '........', '######.#', '######.#', '........', '###.####', '###.####']),
  sprite(['........', '.##...##', '#..#.#..', '....#...', '........', '.##...##', '#..#.#..', '....#...']),
  sprite(['........', '.##.##..', '#######.', '#######.', '.#####..', '..###...', '...#....', '........']),
];
export const TILES_TAL = '@tiles ( 0 nothing, 1 wall, 2 water, 3 heart )\n' + TILES.map(t => talBytes(t)).join('\n');
