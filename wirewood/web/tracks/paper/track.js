// paper: PostScript, a language that draws (and sings).
//
// PostScript is a stack language like Forth, made in 1984 to tell printers what to draw. Here
// Ghostscript runs it on your Mac and the bench shows the page. Then, because PostScript can write
// any bytes it likes, it writes a WAV file too: the guide's bytebeat.ps.
import { deepLessons1 } from './lessons-deep.js';
import { paperBench } from './bench.js';
import { bytebeat } from './ps.js';

// ------------------------------------------------------------------ helpers for checks
const failed = r => r.ok === false ? 'It stopped with an error: read the red line under the code, fix that first.' : null;
const drew = r => failed(r) || (r.png ? null : 'Nothing came back from Ghostscript: press run again?');
const has = (r, word) => new RegExp(`(^|[\\s{}\\[\\]])${word}(?=$|[\\s{}\\[\\]])`, 'm').test((r.code || '').replace(/%.*$/gm, ''));
const count = (r, word) => ((r.code || '').replace(/%.*$/gm, '').match(new RegExp(`(^|[\\s{}\\[\\]])${word}(?=$|[\\s{}\\[\\]])`, 'gm')) || []).length;
const inked = (r, x, y, s = 10, min = 0.04) => r.ink(x - s / 2, y - s / 2, s, s) > min;
const printed = r => String(r.printed || r.output || '');
const said = (r, n) => new RegExp(`(^|\\s)${n}(\\s|$)`).test(printed(r));

/** the page: an svg of its corners, for the first lesson */
const AXES = `<svg class="paper-axes" viewBox="-40 -14 300 270" width="260">
  <rect x="0" y="0" width="220" height="220" fill="#fff" stroke="#bfbfbf"/>
  <path d="M0 220 V20 M0 220 H200" stroke="#2a78c8" stroke-width="2" fill="none"/>
  <path d="M-5 26 L0 14 L5 26 M194 215 L206 220 L194 225" fill="#2a78c8"/>
  <circle cx="0" cy="220" r="5" fill="#c8402a"/>
  <text x="6" y="238" font-size="13" fill="#949494" font-family="monospace">0 0</text>
  <text x="180" y="-2" font-size="13" fill="#949494" font-family="monospace">400 400</text>
  <text x="-28" y="40" font-size="13" fill="#2a78c8" font-family="monospace">y↑</text>
  <text x="196" y="252" font-size="13" fill="#2a78c8" font-family="monospace">x→</text>
  <text x="70" y="115" font-size="12" fill="#949494" font-family="monospace">200 200</text><circle cx="110" cy="110" r="3" fill="#151515"/>
</svg>`;

const BYTEBEAT = `%!PS
% bytebeat.ps: a whole piece of music as one formula of t, as a WAV file.
% PostScript writes the bytes itself, header and all, to standard output.

/out (%stdout) (w) file def
/rate 8000 def  /seconds 8 def
/n rate seconds mul def

/byte { out exch 255 and write } def            % ( n -- ) low 8 bits
/le16 { dup byte -8 bitshift byte } def         % ( n -- ) little-endian
/le32 { dup le16 -16 bitshift le16 } def
/str  { out exch writestring } def              % ( string -- )

% ---- WAV header: 8-bit unsigned mono PCM
(RIFF) str  n 36 add le32  (WAVE) str
(fmt ) str  16 le32  1 le16  1 le16  rate le32  rate le32  1 le16  8 le16
(data) str  n le32

% ---- the music:  t * ((t >> 5) | (t >> 8))
/formula { t  t -5 bitshift  t -8 bitshift  or  mul } def

0 1 n 1 sub { /t exch def  formula byte } for
out flushfile
`;

const SCORE = `%!PS
% score.ps: the pebble song again, written in PostScript, drawn as a piano roll.

<< /PageSize [640 300] >> setpagedevice

% ------------------------------------------------------------ the language
/t 0 def                                        % the current tick
/at     { 1 index length mod get } def          % ( array i -- x ) wraps around
/random { rand exch mod } def                   % ( n -- 0..n-1 )
/every  { t exch mod 0 eq } def                 % ( n -- bool )
/e      { 1 index t mul exch mod gt } def       % ( k n -- bool ) Euclidean
42 srand

% ------------------------------------------------------------ the song
/scale [0 3 5 7 10] def
/deg { scale exch at } def

/bass    { 3 8 e        { 48 t 8 idiv deg add note } if } def
/melody  { 2 every      { 60 t 3 mul 5 mod deg add note } if } def
/sparkle { 7 random 0 eq { 72 5 random deg add note } if } def

% A voice is a colour and a procedure. Code is just data in an array.
/voices [
    [ [0.72 0.25 0.12] {bass}    ]
    [ [0.11 0.10 0.09] {melody}  ]
    [ [0.20 0.45 0.65] {sparkle} ]
] def

% ------------------------------------------------------------ what "note" means
% Two dictionaries give the same song two meanings. Whichever is on top
% of the dictionary stack when the song runs decides what "note" does.
/cell 9 def  /x0 40 def  /y0 40 def  /low 46 def  /h 5 def

/drawing <<
    /note { low sub h mul y0 add  t cell mul x0 add  exch
            cell 1 sub h 1 sub rectfill } bind
>> def

/printing <<
    /note { (tick ) print t =only (  note ) print = } bind
>> def

% ------------------------------------------------------------ the page
1 0.99 0.96 setrgbcolor  0 0 640 300 rectfill
0 1 64 {                                         % grid: beats and bars
    dup 16 mod 0 eq { 0.55 } { dup 4 mod 0 eq { 0.85 } { 0.94 } ifelse } ifelse
    setgray  cell mul x0 add dup y0 moveto y0 230 add lineto 0.5 setlinewidth stroke
} for
0.11 0.10 0.09 setrgbcolor
/Helvetica-Bold findfont 13 scalefont setfont  x0 278 moveto (pebble song, drawn by PostScript) show
/Helvetica findfont 8 scalefont setfont
x0 22 moveto (64 ticks: one column per 16th note, one row per semitone) show
480 22 moveto voices 0 get 0 get aload pop setrgbcolor (bass  ) show
voices 1 get 0 get aload pop setrgbcolor (melody  ) show
voices 2 get 0 get aload pop setrgbcolor (sparkle) show

drawing begin                                    % try: printing begin
0 1 63 {
    /t exch def
    voices { aload pop exch aload pop setrgbcolor exec } forall
} for
end

showpage
`;

const ROLL = `% my own sequence, drawn as a piano roll
/notes [60 62 63 67 70 67 63 62] def
/cell 40 def   /low 55 def   /h 14 def

% the grid: a line every step
0.85 setgray
0 1 8 { cell mul 40 add dup 40 moveto 360 lineto } for
stroke

% the notes
0.20 0.45 0.65 setrgbcolor
0 1 7 {
  /i exch def
  i cell mul 40 add                     % x: one column per step
  notes i get low sub h mul 60 add      % y: one row per semitone
  cell 4 sub h 2 sub rectfill
} for
`;

const PANEL = `% a Eurorack panel, life size: 128.5 mm tall is 364 points,
% and 1 HP (5.08 mm) is about 14.4 points, so 140 points is nearly 10 HP.
/knob { % x y --
  gsave translate newpath
  0 0 22 0 360 arc  0.15 setgray fill
  0 0 moveto 0 18 lineto  1 setgray 2 setlinewidth stroke
  grestore
} def

0.93 0.89 0.80 setrgbcolor  130 20 140 360 rectfill      % the panel
0 setgray 1 setlinewidth

/Helvetica-Bold findfont 18 scalefont setfont
150 350 moveto (paper) show

200 280 knob
`;

export default {
  id: 'paper', name: 'paper', tagline: 'PostScript: a language that draws (and sings)', glyph: '%', color: '#ececec', ink: '#151515', order: 8, hp: 8,
  lang: 'ps',
  css: 'tracks/paper/style.css',
  about: `<p>PostScript was made in 1984 to tell printers what to put on a page, and it's still
    inside every PDF. It's a real programming language, and a <b>stack language</b>, just like Forth:
    <code>3 4 add</code>, not 3 + 4. If you've done the stack module, you already half know it.</p>
    <p>Here Ghostscript runs your PostScript and the bench shows the page, with a grid of coordinates.
    You'll draw lines, shapes and waveforms, generative patterns, type, a piano roll of the pebble song
    (from your guide's score.ps), and then make PostScript <i>sing</i>: write a WAV file byte by byte.</p>`,
  benches: { page: paperBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'page', title: 'the page', minutes: 8, bench: 'page', lang: 'ps',
      blurb: 'points, the origin in the corner, and your first line',
      steps: [
        {
          say: `<p>A PostScript program is a list of words, read left to right, top to bottom. This one draws a line:</p>
            <pre>newpath\n50 50 moveto\n350 350 lineto\nstroke</pre>
            <ul><li><code>newpath</code>: start a new drawing (a <b>path</b>).</li>
            <li><code>50 50 moveto</code>: put the pen down at x 50, y 50.</li>
            <li><code>350 350 lineto</code>: plan a line to x 350, y 350.</li>
            <li><code>stroke</code>: now ink the path.</li></ul>
            <p><code>%</code> starts a comment, like <code>&lt;!-- --&gt;</code>.</p>`,
          task: `Press <i>▶ run</i>.`,
          code: `% my first line\nnewpath\n50 50 moveto\n350 350 lineto\nstroke\n`,
          check: r => drew(r) || (inked(r, 200, 200) ? true : 'There should be a line through the middle of the page.'),
          solution: `% my first line\nnewpath\n50 50 moveto\n350 350 lineto\nstroke\n`,
        },
        {
          say: `<p>Distances are in <b>points</b>: 72 points make an inch (about 2.5 cm), the way type sizes
            are measured. This bench's page is 400 by 400 points. A real letter sheet is 612 by 792.</p>
            ${AXES}
            <p>The big difference from CSS: <b>0 0 is the bottom-left corner</b>, and y goes <i>up</i>, like in
            maths class. (In CSS, <code>top: 0</code> is at the top and things go down.) Move your pointer over
            the page: the readout says where you are.</p>`,
          task: `Draw the other diagonal: from the top-left (50 350) to the bottom-right (350 50).`,
          code: `newpath\n50 50 moveto\n350 350 lineto\nstroke\n`,
          check: r => drew(r) || (inked(r, 100, 300) && inked(r, 300, 100) ? true : 'A line from near the top-left corner to near the bottom-right one.'),
          hints: ['Top-left has a small x and a big y.'],
          solution: `newpath\n50 350 moveto\n350 50 lineto\nstroke\n`,
        },
        {
          say: `<p>Make sure it sticks.</p>`,
          quiz: { q: `Where does <code>0 0 moveto</code> put the pen on a PostScript page?`, options: ['the bottom-left corner', 'the top-left corner', 'the middle'], answer: 0,
            why: 'Yes. x goes right and y goes up from the bottom-left corner.', wrong: { 1: 'That\'s CSS. PostScript counts y from the bottom.' } },
        },
        {
          say: `<p>One path can hold many lines: <code>moveto</code> again lifts the pen and puts it down
            somewhere new. One <code>stroke</code> at the end inks them all.</p>`,
          task: `Draw a horizon all the way across the middle (y 200, from x 0 to x 400), and a sun line straight up from it at x 300.`,
          code: `newpath\n0 200 moveto\n\nstroke\n`,
          check: r => drew(r) || (inked(r, 30, 200) && inked(r, 200, 200) && inked(r, 380, 200) ? (inked(r, 300, 300) ? true : 'Now the line going up from x 300.') : 'The horizon: a line at y 200 across the whole page.'),
          hints: ['<code>400 200 lineto</code> finishes the horizon.', 'Then <code>300 200 moveto 300 380 lineto</code>.'],
          solution: `newpath\n0 200 moveto\n400 200 lineto\n300 200 moveto\n300 380 lineto\nstroke\n`,
        },
      ],
      outro: `Points, an origin in the bottom-left corner, and paths you ink. Every PDF is made of this.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'operands', title: 'the operand stack', minutes: 10, bench: 'page', lang: 'ps',
      blurb: 'PostScript is Forth\'s cousin: 3 4 add',
      steps: [
        {
          say: `<p>Why <code>50 50 moveto</code> and not moveto(50, 50)? Because PostScript is a
            <b>stack language</b>. Numbers go on the <b>operand stack</b>, and words take them off.
            <code>moveto</code> takes two.</p>
            <p>The arithmetic words have names instead of symbols:</p>
            <table><tr><th>Forth</th><th>PostScript</th></tr>
            <tr><td><code>+ - *</code></td><td><code>add sub mul</code></td></tr>
            <tr><td><code>/</code> (whole numbers)</td><td><code>idiv</code> (and <code>div</code>, which keeps fractions)</td></tr>
            <tr><td><code>dup drop swap</code></td><td><code>dup pop exch</code></td></tr>
            <tr><td><code>.</code> and <code>.s</code></td><td><code>=</code> and <code>pstack</code></td></tr></table>
            <p>Whatever is left on the stack at the end shows under the page.</p>`,
          task: `Run it: <code>=</code> prints 7 in the console, and 5 6 are left on the stack.`,
          code: `3 4 add =\n5 6\n`,
          check: r => failed(r) || (said(r, 7) ? true : 'Keep 3 4 add = so it prints 7.'),
          solution: `3 4 add =\n5 6\n`,
        },
        {
          say: `<p>No brackets, ever: (2 + 3) × 4 is <code>2 3 add 4 mul</code>.</p>`,
          task: `Print (2 + 3) × 4.`,
          code: `% (2 + 3) * 4\n`,
          check: r => failed(r) || (said(r, 20) && has(r, 'mul') ? true : 'Gather 2 3, add, then 4, mul, then = to print.'),
          solution: `% (2 + 3) * 4\n2 3 add 4 mul =\n`,
        },
        {
          say: `<p><code>exch</code> swaps the top two, like Forth's <code>swap</code>.</p>`,
          task: `The numbers come as <code>3 10</code>. Print 10 minus 3 (7) without retyping them.`,
          code: `3 10\n`,
          check: r => failed(r) || (said(r, 7) && has(r, 'exch') && ((r.code || '').replace(/%.*$/gm, '').match(/-?\d+(\.\d+)?/g) || []).length === 2 ? true : 'Leave 3 10 as they are, then exch, sub, =.'),
          solution: `3 10\nexch sub =\n`,
        },
        {
          say: `<p>A difference from Forth: PostScript has fractions (<b>reals</b>).</p>`,
          quiz: { q: `What does <code>7 2 div =</code> print?`, options: ['3.5', '3', '1'], answer: 0,
            why: 'Yes. div keeps the fraction. 7 2 idiv would give 3, like Forth\'s /, and 7 2 mod gives 1.' },
        },
        {
          say: `<p>Since everything goes through the stack, you can compute a coordinate right where it's used:</p>
            <pre>newpath 0 0 moveto\n100 3 mul  50 4 mul  lineto\nstroke</pre>
            <p><code>100 3 mul</code> leaves 300, <code>50 4 mul</code> leaves 200; <code>lineto</code> takes both.</p>`,
          task: `Draw a line from 0 0 to a point you work out with <code>mul</code> or <code>add</code>, ending at x 300, y 200.`,
          code: `newpath 0 0 moveto\n\nstroke\n`,
          check: r => drew(r) || (inked(r, 297, 198, 8) && (has(r, 'mul') || has(r, 'add')) && !/(^|\s)300\s+200\s+lineto/.test(r.code) ? true : 'End the line at 300 200, but work the numbers out with mul or add.'),
          solution: `newpath 0 0 moveto\n100 3 mul  50 4 mul  lineto\nstroke\n`,
        },
      ],
      outro: `Same stack as Forth, different names. Everything you learned there works here.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'shapes', title: 'shapes and colour', minutes: 12, bench: 'page', lang: 'ps',
      blurb: 'closepath, fill, setgray, setrgbcolor, setlinewidth',
      steps: [
        {
          say: `<p><code>closepath</code> draws a line back to where the path started; <code>fill</code>
            paints the inside instead of the outline.</p>`,
          task: `Run this filled triangle, try <code>stroke</code> instead of <code>fill</code>, then put fill back.`,
          code: `newpath\n100 100 moveto\n300 100 lineto\n200 300 lineto\nclosepath\nfill\n`,
          check: r => drew(r) || (r.ink(185, 140, 30, 20) > 0.6 ? true : 'The triangle should be filled in (fill, not stroke).'),
          solution: `newpath\n100 100 moveto\n300 100 lineto\n200 300 lineto\nclosepath\nfill\n`,
        },
        {
          say: `<p>Colour comes before the drawing, like picking up a pen:</p>
            <ul><li><code>0.5 setgray</code>: 0 is black, 1 is white, anything between is grey.</li>
            <li><code>1 0 0 setrgbcolor</code>: red, green, blue, each from 0 to 1. CSS's
            <code>rgb(255, 128, 0)</code> is <code>1 0.5 0 setrgbcolor</code>.</li></ul>
            <p><code>x y w h rectfill</code> fills a rectangle in one go.</p>`,
          task: `Fill a red square from 100 100 to 300 300.`,
          code: `0.5 setgray\n0 0 400 60 rectfill\n\n`,
          check: r => {
            if (drew(r)) return drew(r);
            const [R, G, B] = r.pixel(200, 200);
            return R > 180 && G < 90 && B < 90 ? (r.ink(110, 110, 180, 180) > 0.9 ? true : 'Fill the whole square from 100 100 to 300 300.') : 'The middle of the page should be red: 1 0 0 setrgbcolor before you fill.';
          },
          hints: ['<code>100 100 200 200 rectfill</code>: x, y, width, height.'],
          solution: `0.5 setgray\n0 0 400 60 rectfill\n\n1 0 0 setrgbcolor\n100 100 200 200 rectfill\n`,
        },
        {
          say: `<p><code>setlinewidth</code> sets how thick <code>stroke</code> draws, in points. The line is
            centred on the path: a 20-point line reaches 10 points either side.</p>`,
          task: `Draw a frame: a square path from 30 30 to 370 370, stroked with a line 20 points wide. Keep the middle empty.`,
          code: `20 setlinewidth\nnewpath\n30 30 moveto\n\n`,
          check: r => {
            if (drew(r)) return drew(r);
            const sides = [[30, 200], [370, 200], [200, 30], [200, 370]].every(([x, y]) => r.ink(x - 4, y - 4, 8, 8) > 0.8);
            return sides ? (r.ink(60, 60, 280, 280) < 0.02 ? true : 'Stroke it: the middle should stay empty.') : 'Four thick sides, along x 30, x 370, y 30 and y 370.';
          },
          hints: ['Go round: <code>370 30 lineto 370 370 lineto 30 370 lineto closepath stroke</code>.'],
          solution: `20 setlinewidth\nnewpath\n30 30 moveto\n370 30 lineto\n370 370 lineto\n30 370 lineto\nclosepath\nstroke\n`,
        },
        {
          say: `<p><code>rlineto</code> and <code>rmoveto</code> are <b>relative</b>: "this far from where the pen is",
            instead of "to this spot". Very handy for shapes you'll want to draw in different places.</p>`,
          quiz: { q: `After <code>100 100 moveto 50 0 rlineto 0 30 rlineto</code>, where is the pen?`, options: ['150 130', '50 30', '150 100'], answer: 0,
            why: 'Yes: 50 to the right, then 30 up.' },
        },
      ],
      outro: `Paths, fills, colours and line widths: everything a page is made of.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'procs', title: 'words of your own', minutes: 12, bench: 'page', lang: 'ps',
      blurb: '/name { ... } def, translate, gsave and grestore',
      steps: [
        {
          say: `<p>A slash before a word means "the name itself, don't run it". <code>def</code> takes a name and
            a value and remembers them together:</p>
            <pre>/size 50 def        % size now means 50</pre>
            <p>Curly brackets hold code for later: a <b>procedure</b>. Give it a name and it's a new word, just
            like Forth's <code>: square ... ;</code></p>
            <pre>/square {     % x y -- : a filled square with its corner at x y
  moveto size 0 rlineto 0 size rlineto size neg 0 rlineto closepath fill
} def</pre>
            <p>(<code>neg</code> flips the sign: size neg is -50.)</p>`,
          task: `Draw three squares in a staircase: at 50 50, 150 150 and 250 250.`,
          code: `/size 50 def\n/square {     % x y --\n  moveto size 0 rlineto 0 size rlineto size neg 0 rlineto closepath fill\n} def\n\n50 50 square\n`,
          check: r => drew(r) || ([75, 175, 275].every(v => inked(r, v, v, 10, 0.9)) ? true : 'Three squares: 50 50 square, 150 150 square, 250 250 square.'),
          solution: `/size 50 def\n/square {     % x y --\n  moveto size 0 rlineto 0 size rlineto size neg 0 rlineto closepath fill\n} def\n\n50 50 square\n150 150 square\n250 250 square\n`,
        },
        {
          say: `<p><code>translate</code> moves the origin: after <code>100 300 translate</code>, the point
            0 0 is where 100 300 used to be. So a word can always draw "at 0 0", and you move the paper
            under it.</p>
            <p><code>gsave</code> saves the current state (origin, colour, line width) and
            <code>grestore</code> brings it back, like a bookmark.</p>
            <pre>gsave 100 300 translate dot grestore</pre>`,
          task: `Put dots at 100 300, 200 300 and 300 300, each with gsave, translate, dot, grestore.`,
          code: `/dot {        % draws a 20 x 20 square at 0 0\n  0 0 moveto 20 0 rlineto 0 20 rlineto -20 0 rlineto closepath fill\n} def\n\ngsave 100 300 translate dot grestore\n`,
          check: r => drew(r) || ([110, 210, 310].every(x => inked(r, x, 310, 8, 0.9)) && count(r, 'translate') >= 3 ? true : 'Three dots along y 300, at x 100, 200 and 300, each placed with translate.'),
          solution: `/dot {        % draws a 20 x 20 square at 0 0\n  0 0 moveto 20 0 rlineto 0 20 rlineto -20 0 rlineto closepath fill\n} def\n\ngsave 100 300 translate dot grestore\ngsave 200 300 translate dot grestore\ngsave 300 300 translate dot grestore\n`,
        },
        {
          say: `<p>Names are looked up when they're used.</p>`,
          quiz: { q: `What does <code>/x 5 def  x x mul =</code> print?`, options: ['25', '10', 'x x mul'], answer: 0,
            why: 'Yes: each x puts 5 on the stack, and mul multiplies them.' },
        },
        {
          say: `<p>Words can take numbers from the stack, too. This one draws a bar of any height, and uses
            <code>exch</code> to get the numbers in the order <code>rlineto</code> wants:</p>
            <pre>/bar {         % x height --\n  exch 0 moveto 0 exch rlineto stroke\n} def</pre>`,
          task: `Use <code>bar</code> to draw at least five bars of different heights, like a level meter.`,
          code: `8 setlinewidth\n/bar {         % x height --\n  exch 0 moveto 0 exch rlineto stroke\n} def\n\n60 100 bar\n`,
          check: r => {
            if (drew(r)) return drew(r);
            const n = count(r, 'bar');
            return n >= 5 ? true : 'Use bar five times (x then height): 60 100 bar  100 220 bar ...';
          },
          solution: `8 setlinewidth\n/bar {         % x height --\n  exch 0 moveto 0 exch rlineto stroke\n} def\n\n60 100 bar\n100 220 bar\n140 160 bar\n180 300 bar\n220 120 bar\n260 260 bar\n`,
        },
      ],
      outro: `def makes words, translate moves the paper. That's how a whole page layout is built.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'loops', title: 'patterns and waves', minutes: 15, bench: 'page', lang: 'ps',
      blurb: 'repeat and for: waveforms, grids, rotations',
      steps: [
        {
          say: `<p><code>n { ... } repeat</code> runs the procedure n times. With <code>rlineto</code>, that
            draws a waveform: here, 12 times "up a bit, down a bit" is a <b>triangle wave</b>, the same shape
            a triangle oscillator makes.</p>`,
          task: `Turn it into a <i>sawtooth</i>: a slow rise and a straight drop (that's <code>0 -100 rlineto</code>).`,
          code: `newpath 20 150 moveto\n12 { 15 100 rlineto 15 -100 rlineto } repeat\nstroke\n`,
          check: r => {
            if (drew(r)) return drew(r);
            for (let x = 20; x < 390; x++) if (r.ink(x, 168, 2.5, 4) > 0 && r.ink(x, 198, 2.5, 4) > 0 && r.ink(x, 228, 2.5, 4) > 0) return has(r, 'repeat') ? true : 'Use repeat.';
            return 'A sawtooth has straight vertical drops: rise with 30 100 rlineto, then drop with 0 -100 rlineto.';
          },
          solution: `newpath 20 150 moveto\n12 { 30 100 rlineto 0 -100 rlineto } repeat\nstroke\n`,
        },
        {
          say: `<p><code>start step end { ... } for</code> counts, and puts the count on the stack each time round
            for the procedure to use. This draws a sine wave: for each x, <code>sin</code> (which takes degrees)
            gives a y.</p>
            <pre>0 2 400 {             % x = 0, 2, 4 ... 400
  dup 3.6 mul sin       % x  sin(x * 3.6)
  100 mul 200 add       % x  y
  lineto
} for</pre>
            <p>3.6 degrees per point is 1440 degrees across the page: 4 cycles.</p>`,
          task: `Raise the pitch: make it 8 cycles across the page.`,
          code: `newpath 0 200 moveto\n0 2 400 {\n  dup 3.6 mul sin\n  100 mul 200 add\n  lineto\n} for\nstroke\n`,
          check: r => {
            if (drew(r)) return drew(r);
            let peaks = 0, on = false;
            for (let x = 0; x < 400; x++) { const k = r.ink(x, 297, 1, 4) > 0; if (k && !on) peaks++; on = k; }
            return peaks >= 7 && peaks <= 9 ? true : `I count ${peaks} peaks along the top. Twice the cycles means twice the degrees per point.`;
          },
          hints: ['3.6 × 2 = 7.2'],
          solution: `newpath 0 200 moveto\n0 2 400 {\n  dup 7.2 mul sin\n  100 mul 200 add\n  lineto\n} for\nstroke\n`,
        },
        {
          say: `<p>A <code>for</code> inside a <code>for</code> walks a grid. Each cell's grey comes from a little
            formula of its column and row, like a Mark Fell pattern: tiny rules, lots of texture.</p>
            <p><code>/x exch def</code> is the trick to name the count: the count is on the stack, the name goes
            on, <code>exch</code> puts them in def's order.</p>`,
          task: `Change the formula (the line before setgray) and make a pattern of your own.`,
          code: `0 1 9 { /x exch def\n  0 1 9 { /y exch def\n    x y mul 5 mod 4 div setgray       % the formula: try add, sub, other mods\n    x 40 mul  y 40 mul  38 38 rectfill\n  } for\n} for\n`,
          check: r => {
            if (drew(r)) return drew(r);
            const greys = new Set();
            for (let x = 0; x < 10; x++) for (let y = 0; y < 10; y++) greys.add(Math.round(r.pixel(x * 40 + 19, y * 40 + 19)[0] / 16));
            if (greys.size < 3) return 'Use at least three different shades.';
            return /x y mul 5 mod 4 div setgray/.test(r.code) ? 'Now change the formula and see what grows.' : true;
          },
          solution: `0 1 9 { /x exch def\n  0 1 9 { /y exch def\n    x x mul y add 7 mod 6 div setgray\n    x 40 mul  y 40 mul  38 38 rectfill\n  } for\n} for\n`,
        },
        {
          say: `<p><code>rotate</code> turns the paper (in degrees) around the origin. Move the origin to the
            middle, then draw and turn, draw and turn:</p>
            <pre>200 200 translate\n4 { 0 0 moveto 180 0 lineto 90 rotate } repeat\nstroke</pre>`,
          task: `Make it a star of 24 rays, evenly spaced all the way round.`,
          code: `200 200 translate\nnewpath\n4 { 0 0 moveto 180 0 lineto 90 rotate } repeat\nstroke\n`,
          check: r => {
            if (drew(r)) return drew(r);
            let n = 0;
            for (let a = 15; a < 360; a += 30) { const t = a * Math.PI / 180; if (inked(r, 200 + 120 * Math.cos(t), 200 + 120 * Math.sin(t), 6, 0.01)) n++; }
            return n >= 11 ? true : '24 rays means turning 360 / 24 degrees each time, 24 times.';
          },
          solution: `200 200 translate\nnewpath\n24 { 0 0 moveto 180 0 lineto 15 rotate } repeat\nstroke\n`,
        },
      ],
      outro: `Loops plus a little arithmetic: waveforms, textures, stars. Generative graphics is mostly this.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'type', title: 'letters on the page', minutes: 12, bench: 'page', lang: 'ps',
      blurb: 'findfont, scalefont, setfont, show, and a module panel',
      steps: [
        {
          say: `<p>Text in PostScript is three steps and a show:</p>
            <pre>/Helvetica findfont   % look the font up
36 scalefont          % make it 36 points tall
setfont               % use it
50 300 moveto
(hello, paper) show</pre>
            <p>Text goes in round brackets: they're PostScript's quotes. <code>show</code> paints it at the
            pen, and leaves the pen at the end of the text.</p>`,
          task: `Write something of your own.`,
          code: `/Helvetica findfont 36 scalefont setfont\n50 300 moveto\n(hello, paper) show\n`,
          check: r => drew(r) || (has(r, 'show') && r.ink(0, 0, 400, 400) > 0.002 && !/\(hello, paper\)/.test(r.code) ? true : 'Change the words in the brackets.'),
          solution: `/Helvetica findfont 36 scalefont setfont\n50 300 moveto\n(small languages) show\n`,
        },
        {
          say: `<p>Fonts Ghostscript always has: <code>/Helvetica</code>, <code>/Helvetica-Bold</code>,
            <code>/Times-Roman</code>, <code>/Times-Italic</code>, <code>/Courier</code>.</p>`,
          task: `Make a label with two lines in two different fonts.`,
          code: `/Helvetica-Bold findfont 30 scalefont setfont\n50 300 moveto (wirewood) show\n\n`,
          check: r => {
            if (drew(r)) return drew(r);
            const fonts = new Set(((r.code || '').match(/\/[\w-]+(?=\s+findfont)/g) || []));
            return fonts.size >= 2 && count(r, 'show') >= 2 ? true : 'Two shows, after two different findfonts.';
          },
          solution: `/Helvetica-Bold findfont 30 scalefont setfont\n50 300 moveto (wirewood) show\n\n/Times-Italic findfont 18 scalefont setfont\n50 270 moveto (a toy you go back to) show\n`,
        },
        {
          say: `<p><code>show</code> wants a string, not a number. <code>cvs</code> ("convert to string") makes one:</p>
            <pre>42 3 string cvs show     % 3 string is a blank string with room for 3 characters</pre>
            <p>With <code>for</code>, that numbers the steps of a sequencer.</p>`,
          task: `Number the steps 1 to 8 across the page, 45 points apart.`,
          code: `/Courier findfont 24 scalefont setfont\n1 1 8 {\n  /n exch def\n  n 45 mul 180 moveto\n\n} for\n`,
          check: r => {
            if (drew(r)) return drew(r);
            let cols = 0;
            for (let k = 1; k <= 8; k++) if (r.ink(k * 45 - 2, 175, 20, 30) > 0.01) cols++;
            return cols >= 8 && has(r, 'cvs') ? true : 'Show n as text at each step: n 3 string cvs show.';
          },
          solution: `/Courier findfont 24 scalefont setfont\n1 1 8 {\n  /n exch def\n  n 45 mul 180 moveto\n  n 3 string cvs show\n} for\n`,
        },
        {
          say: `<p>Put it together: a Eurorack panel. <code>x y r 0 360 arc</code> adds a circle to the path.
            The <code>knob</code> word draws one, with a pointer.</p>`,
          task: `Finish the panel: at least three knobs, and a label under each knob.`,
          code: PANEL,
          check: r => {
            if (drew(r)) return drew(r);
            const knobs = count(r, 'knob');
            return knobs >= 3 && count(r, 'show') >= 4 ? true : knobs < 3 ? 'At least three knobs (x y knob).' : 'Label each knob: moveto, then (name) show.';
          },
          solution: PANEL + `200 190 knob\n200 100 knob\n\n/Helvetica findfont 9 scalefont setfont\n185 245 moveto (pitch) show\n187 155 moveto (fold) show\n188 65 moveto (decay) show\n`,
        },
      ],
      outro: `Shapes, type, and words of your own: you can lay out a whole panel in code.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'score', title: 'a score on paper', minutes: 15, bench: 'page', lang: 'ps',
      blurb: 'score.ps from your guide: the pebble song as a piano roll',
      steps: [
        {
          say: `<p>This is <b>score.ps</b> from your esolang guide: the pebble song from the stack module,
            rewritten in PostScript and drawn as a piano roll. One column per tick, one row per semitone,
            three colours for three voices.</p>
            <p>It's longer than anything so far, but you know every word in it now. It sets its own page size
            (640 by 300) with <code>setpagedevice</code>.</p>`,
          task: `Run it.`,
          code: SCORE,
          check: r => drew(r) || (r.ink(40, 40, 580, 230) > 0.01 ? true : 'Run score.ps as it is.'),
          solution: SCORE,
        },
        {
          say: `<p>Look at the "language" part at the top. Here's pebble's Forth next to it:</p>
            <pre>: every ( n -- flag )  t swap mod 0= ;     \\ Forth (pebble.fs)
/every  { t exch mod 0 eq } def            % PostScript (score.ps)</pre>
            <p>Same idea, word for word: <code>swap</code> is <code>exch</code>, <code>0=</code> is <code>0 eq</code>.
            And a voice is the same: a procedure that runs every tick and decides whether to play.</p>`,
          quiz: { q: `In score.ps, <code>/bass { 3 8 e { ... } if } def</code>. What does <code>3 8 e</code> leave for <code>if</code>?`,
            options: ['true or false: is this tick one of the 3-in-8 hits?', 'the number 3', 'a note to play'], answer: 0,
            why: 'Yes. Like pebble: e leaves a flag, and if runs the procedure only when it\'s true.' },
        },
        {
          say: `<p>The cleverest part is at the bottom. <code>note</code> isn't defined once: there are two
            <b>dictionaries</b>, <code>drawing</code> and <code>printing</code>, each with its own
            <code>note</code>. <code>drawing begin</code> puts one on top of the dictionary stack, so that's
            the <code>note</code> the song uses. Same song, two meanings.</p>`,
          task: `Find <code>drawing begin</code> near the end and change it to <code>printing begin</code>.`,
          code: SCORE,
          check: r => failed(r) || (/tick\s+\d+\s+note\s+\d+/.test(printed(r)) ? true : 'Swap drawing begin for printing begin: then note prints instead of drawing.'),
          solution: SCORE.replace('drawing begin                                    % try: printing begin', 'printing begin'),
        },
        {
          say: `<p>Now a roll of your own, from scratch. An <b>array</b> is a list in square brackets, and
            <code>array i get</code> fetches item i (from 0). Each note becomes a rectangle: x from the step,
            y from the pitch.</p>`,
          task: `Put your own 8 notes in <code>/notes</code> (between 55 and 75) and draw them.`,
          code: ROLL,
          check: r => {
            if (drew(r)) return drew(r);
            let cols = 0;
            for (let k = 0; k < 8; k++) if (r.ink(k * 40 + 44, 41, 30, 318, 0) > 0.003) cols++;
            const arr = ((r.code || '').match(/\/notes\s*\[([^\]]*)\]/) || [])[1];
            if (!arr) return 'Keep a /notes [ ... ] def line.';
            if (arr.trim() === '60 62 63 67 70 67 63 62') return 'Put your own notes in the brackets.';
            return cols >= 8 ? true : 'Eight notes, each drawn in its column.';
          },
          solution: ROLL.replace('[60 62 63 67 70 67 63 62]', '[57 60 64 67 69 67 64 72]'),
        },
      ],
      outro: `One song, two languages, two meanings for one word. That's the guide's whole argument, on a page.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'sing', title: 'paper that sings', minutes: 12, bench: 'page', lang: 'ps',
      blurb: 'bytebeat.ps: PostScript writes a WAV file, byte by byte',
      steps: [
        {
          say: `<p>A WAV file is just bytes: a short <b>header</b> ("RIFF ... WAVE", then how fast and how many
            bits), then the sound itself, one number per sample. Here each sample is one byte, 0 to 255, and
            128 is silence.</p>
            <p>PostScript can open <code>(%stdout)</code> (standard output: whatever a program prints) and
            <code>write</code> any byte to it. So it can write a WAV. When your program writes to %stdout, the
            bench plays what comes out.</p>
            <p>This is <b>bytebeat.ps</b> from your guide: 8000 samples a second, each one computed by a
            formula of <code>t</code>, the sample number.</p>`,
          task: `Run it and listen.`,
          code: BYTEBEAT,
          check: r => failed(r) || (r.wav ? true : 'Run it as it is: it should write a WAV.'),
          solution: BYTEBEAT,
        },
        {
          say: `<p>The music is one line:</p>
            <pre>/formula { t  t -5 bitshift  t -8 bitshift  or  mul } def</pre>
            <p>In C or JavaScript that's <code>t * ((t &gt;&gt; 5) | (t &gt;&gt; 8))</code>.
            <code>-5 bitshift</code> shifts the bits 5 places right, which divides by 32 (2 × 2 × 2 × 2 × 2) and throws
            away the remainder. <code>or</code> merges the bits of two numbers. Then <code>byte</code> keeps only the
            lowest 8 bits (<code>255 and</code>), so the numbers wrap round and round: that wrapping is the sound.</p>`,
          quiz: { q: `What is <code>256 -5 bitshift</code>?`, options: ['8', '251', '8192'], answer: 0,
            why: 'Yes: 256 / 32 = 8. A positive shift (5 bitshift) would multiply instead.' },
        },
        {
          say: `<p>Bytebeat is a game of trying formulas. Some to start from:</p>
            <ul><li><code>t t -4 bitshift and</code> (t &amp; t&gt;&gt;4)</li>
            <li><code>t 3 mul t -10 bitshift and</code></li>
            <li><code>t t -7 bitshift t -11 bitshift or mul</code></li>
            <li><code>t -6 bitshift t mul t -9 bitshift and</code></li></ul>`,
          task: `Change the formula and listen to what you made.`,
          code: BYTEBEAT,
          check: r => {
            if (failed(r)) return failed(r);
            if (!r.wav) return 'It should still write a WAV: change only the formula line.';
            const b = r.wav.bytes, s = r.wav.dataStart;
            let diff = 0;
            for (let t = 0; t < 4000 && s + t < b.length; t++) if (b[s + t] !== bytebeat(t)) diff++;
            return diff > 100 ? true : 'That still sounds like the original formula: change the line that starts /formula.';
          },
          solution: BYTEBEAT.replace('/formula { t  t -5 bitshift  t -8 bitshift  or  mul } def', '/formula { t 3 mul  t -10 bitshift  and } def'),
        },
        {
          say: `<p>Look at the header line again: <code>n 36 add le32</code>. The file has to say how long it is
            before the sound starts, so the program works out <code>n</code> (rate × seconds) first.</p>`,
          quiz: { q: `Why does <code>byte</code> do <code>255 and</code> before writing?`, options: ['a byte can only hold 0 to 255, so it keeps the lowest 8 bits', 'to make it louder', 'to turn the number into text'], answer: 0,
            why: 'Yes. The formula makes big numbers; and-ing with 255 keeps just one byte\'s worth, which is where the wrap-around sound comes from.' },
        },
      ],
      outro: `A printer language, writing sound. Small languages go further than they look.`,
    },
    ...deepLessons1,
  ],

  playground: { bench: 'page', lang: 'ps', file: 'sketch.ps',
    about: `<p>Free drawing on a 400 × 400 point page. Write to <code>(%stdout)</code> and the bench plays the WAV instead (start from bytebeat.ps).</p>`,
    starter: `% moiré: two fans of lines, slightly apart\n0.3 setlinewidth\n/fan { % x y --\n  gsave translate\n  0 3 180 { 0 0 moveto  dup cos 400 mul exch sin 400 mul lineto } for\n  stroke grestore\n} def\n200 40 fan\n208 40 fan\n` },

  puzzles: [
    { id: 'paper-x', title: 'X marks the page', bench: 'page', lang: 'ps',
      say: '<p>Draw a big X: two lines, each from one corner of the page to the opposite corner.</p>',
      task: 'Corner to corner, both ways, in one path.',
      code: `newpath\n\nstroke\n`,
      check: r => drew(r) || ([[30, 30], [370, 370], [30, 370], [370, 30], [200, 200]].every(([x, y]) => inked(r, x, y, 8, 0.02)) ? true : 'Both diagonals, all the way from corner to corner.'),
      hints: ['<code>0 0 moveto 400 400 lineto</code>, then the other one.'],
      solution: `newpath\n0 0 moveto 400 400 lineto\n0 400 moveto 400 0 lineto\nstroke\n` },
    { id: 'paper-shades', title: 'eight greys', bench: 'page', lang: 'ps',
      say: '<p>Eight boxes side by side across the middle of the page, each 50 points wide, from y 150 to y 250: black on the left, getting lighter, white-ish on the right.</p>',
      task: 'Use a for loop, and a grey worked out from the count.',
      code: `0 1 7 {\n  /i exch def\n\n} for\n`,
      check: r => {
        if (drew(r)) return drew(r);
        const g = [0, 1, 2, 3, 4, 5, 6, 7].map(i => r.pixel(i * 50 + 25, 200)[0]);
        const up = g.every((v, i) => !i || v > g[i - 1]);
        return up && g[0] < 40 && has(r, 'for') ? true : `Greys left to right: ${g.join(' ')}. Each should be lighter than the last, starting black.`;
      },
      hints: ['<code>i 8 div setgray</code>', '<code>i 50 mul 150 50 100 rectfill</code>'],
      solution: `0 1 7 {\n  /i exch def\n  i 8 div setgray\n  i 50 mul 150 50 100 rectfill\n} for\n` },
    { id: 'paper-target', title: 'rings', bench: 'page', lang: 'ps',
      say: '<p>Five circles round the middle of the page (200 200), with radii 30, 60, 90, 120 and 150. <code>x y r 0 360 arc</code> draws one.</p>',
      task: 'Use a loop: the radius can be the for count.',
      code: `newpath\n\nstroke\n`,
      check: r => drew(r) || ([30, 60, 90, 120, 150].every(rad => inked(r, 200 + rad, 200, 4, 0.05) && inked(r, 200, 200 - rad, 4, 0.05)) && (has(r, 'for') || has(r, 'repeat')) ? true : 'Five rings at radius 30, 60, 90, 120 and 150, made in a loop.'),
      hints: ['Each circle needs its own start: <code>dup 200 add 200 moveto</code> before the arc avoids lines joining them.', '<code>30 30 150 { /rad exch def  200 rad add 200 moveto  200 200 rad 0 360 arc } for</code>'],
      solution: `newpath\n30 30 150 {\n  /rad exch def\n  200 rad add 200 moveto\n  200 200 rad 0 360 arc\n} for\nstroke\n` },
    { id: 'paper-octave', title: 'an octave down', bench: 'page', lang: 'ps',
      say: '<p>Take bytebeat.ps and play the same tune an octave lower: every sample should be what the original made at <i>half</i> the time (t divided by 2, whole numbers).</p>',
      task: 'Change only the formula line.',
      code: BYTEBEAT,
      check: r => {
        if (failed(r)) return failed(r);
        if (!r.wav) return 'It should still write a WAV.';
        const b = r.wav.bytes, s = r.wav.dataStart;
        for (let t = 0; t < 4000; t++) if (b[s + t] !== bytebeat(t >> 1)) return `Sample ${t} is ${b[s + t]}, but the original at t = ${t >> 1} gives ${bytebeat(t >> 1)}.`;
        return true;
      },
      hints: ['Work out <code>t 2 idiv</code> once, then use it everywhere t was: <code>/u t 2 idiv def</code>.'],
      solution: BYTEBEAT.replace('/formula { t  t -5 bitshift  t -8 bitshift  or  mul } def', '/formula { /u t 2 idiv def  u  u -5 bitshift  u -8 bitshift  or  mul } def') },
  ],

  tests: [
    { name: 'Ghostscript draws a page and reports the stack', run: async ww => {
      const el = document.createElement('div'); document.body.append(el); el.className = 'offscreen';
      const b = paperBench(el, ww, {});
      const r = await b.run('3 4 add =\nnewpath 0 0 moveto 400 400 lineto stroke\n5 6');
      b.destroy(); el.remove();
      return r.ok && /7/.test(r.output) && r.stack.join(' ') === '5 6' && r.ink(195, 195, 10, 10) > 0 && r.ink(300, 50, 10, 10) === 0 ? true : JSON.stringify({ ok: r.ok, out: r.output, st: r.stack, e: r.error });
    } },
    { name: 'errors name the word and the line', run: async ww => {
      const el = document.createElement('div'); const b = paperBench(el, ww, {});
      const r = await b.run('newpath\n10 10 moveto\n1 add add\n');
      b.destroy();
      return !r.ok && r.line === 3 && /add/.test(r.error) ? true : JSON.stringify({ line: r.line, e: r.error });
    } },
    { name: 'stdout programs become WAVs', run: async ww => {
      const el = document.createElement('div'); const b = paperBench(el, ww, {});
      const r = await b.run(BYTEBEAT.replace('/seconds 8 def', '/seconds 1 def'));
      b.destroy();
      return r.ok && r.wav && r.wav.frames === 8000 && r.wav.bytes[r.wav.dataStart + 300] === bytebeat(300) ? true : JSON.stringify({ ok: r.ok, e: r.error, f: r.wav && r.wav.frames });
    } },
  ],

  links: [
    ['PostScript Language Tutorial and Cookbook (the blue book)', 'https://www-cdf.fnal.gov/offline/PostScript/BLUEBOOK.PDF'],
    ['PostScript Language Reference (the red book)', 'https://www.adobe.com/jp/print/postscript/pdfs/PLRM.pdf'],
    ['bytebeat (viznut, 2011)', 'http://countercomplex.blogspot.com/2011/10/algorithmic-symphonies-from-one-line-of.html'],
    ['Thinking in PostScript', 'https://www.rightbrain.com/pages/books.html'],
  ],
};
