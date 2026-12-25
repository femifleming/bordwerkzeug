// paper, the second chapter (part one): PostScript as a whole language.
// Dictionaries and scope, curves and clipping, the matrix. Part two is lessons-deep2.js.
import { failed, drew, printed, lines, inked, solid, thickness, stackValues, sameList, polar, isColour } from './checks.js';
import { bezier } from './deep.js';

// ------------------------------------------------------------------ dictionaries and scope

const NAMES = `/names [(C) (C#) (D) (D#) (E) (F) (F#) (G) (G#) (A) (A#) (B)] def
/notes [60 62 63 67 70] def

`;

const PHRASE = `% a phrase as data: an array of dictionaries
/phrase [
  << /pitch 60  /when 0  /len 2 >>
  << /pitch 63  /when 2  /len 1 >>
  << /pitch 67  /when 3  /len 3 >>
  << /pitch 70  /when 6  /len 2 >>
] def

/cell 40 def   /low 55 def   /row 14 def

0.20 0.45 0.65 setrgbcolor
phrase {
  begin                      % this note's keys are words now
    % x:      when * cell + 40
    % y:      (pitch - low) * row + 60
    % width:  len * cell - 4
    % height: row - 2

  end
} forall
`;

const LEAK = `% two rows of boxes, each with a small marker above it. That was the idea.
/box {             % x y size --   a square centred on x y
  /s exch def  /y exch def  /x exch def
  x s 2 div sub  y s 2 div sub  s s rectfill
} def

/row {             % y --   five growing boxes across the page
  /y exch def
  1 1 5 {
    /x exch def
    x 65 mul  y         x 8 mul  box       % the box
    x 65 mul  y 40 add  4        box       % its marker
  } for
} def

100 row
250 row

(leaked: ) print  userdict /s known =      % did box leave its s lying around?
`;

const TEXTURE = `/boxes 0 def

% your wrapper goes here


/texture {         % a pattern of squares. Don't change this word.
  0 1 15 { /i exch def
    0 1 15 { /j exch def
      i j xor 3 mod 0 eq { i 25 mul  j 25 mul  23 23 rectfill } if
    } for
  } for
} def

0.20 0.45 0.65 setrgbcolor
texture
boxes =
`;
const TEXTURE_BOXES = (() => { let n = 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if ((i ^ j) % 3 === 0) n++; return n; })();

const WAVES_CODE = `% wave shapes: each takes a phase (0 to 1) and leaves a height (-1 to 1)
/waves <<
  /sine   { 360 mul sin }
  /saw    { 2 mul 1 sub }
  /square { 0.5 lt { 1 } { -1 } ifelse }
>> def

/plot {            % name y --   two cycles of that shape, centred on height y
  2 dict begin  /y0 exch def  /shape exch def
  newpath
  0 1 360 {
    /x exch def
    x 180 div dup floor sub              % the phase: 0 to 1, twice across the page
    waves shape get exec                 % fetch that shape's procedure, and run it
    35 mul y0 add                        % a height on the page
    x 20 add exch                        % x y
    x 0 eq { moveto } { lineto } ifelse
  } for
  stroke
  end
} def

/sine   340 plot
/saw    250 plot
/square 160 plot
`;

const dicts = {
  id: 'dicts', title: 'dictionaries and scope', minutes: 20, bench: 'page', lang: 'ps',
  chapter: 'the whole language', chapterNote: 'data, recursion, real panels and bytes: PostScript as a full programming language',
  blurb: 'arrays that run code, records, local variables, bind and load',
  steps: [
    {
      say: `<p>The first chapter drew. This one programs. By its end you'll have data structures, recursion,
        a panel you could send to a maker, and a MIDI file written byte by byte.</p>
        <p>Start with something you've used without looking closely: <code>[ ]</code>. The square brackets
        aren't punctuation. <code>[</code> is a word: it drops a <b>mark</b> on the stack. <code>]</code> is a
        word too: it gathers everything above the mark into an array. So anything can run in between:</p>
        <pre>[ 1 2 add 4 ]         % the array [3 4]</pre>
        <p><code>forall</code> runs a procedure once for every item, with the item on the stack, and
        <code>length</code> counts the items. Put those inside brackets and you have a way to make a
        new array out of an old one:</p>
        <pre>[ notes { 12 add } forall ]      % every note, an octave up</pre>`,
      task: `Leave a new array on the stack: every note of <code>notes</code>, a fifth higher (7 semitones up).`,
      code: `/notes [60 62 63 67 70] def\nnotes length =\n\n[ notes { } forall ]\n`,
      check: r => {
        if (failed(r)) return failed(r);
        const v = stackValues(r), t = v[v.length - 1];
        if (!Array.isArray(t)) return 'Leave the new array on the stack: it shows under the page.';
        if (sameList(t, [60, 62, 63, 67, 70])) return 'That is a copy: the procedure for forall is still empty. What should happen to each note?';
        return sameList(t, [67, 69, 70, 74, 77]) ? (v.length === 1 ? true : 'Right array. Leave only that on the stack.') : `Got [${t.join(' ')}]: it should be [67 69 70 74 77].`;
      },
      hints: ['Each note arrives on the stack inside the braces. <code>7 add</code> leaves the new one there.'],
      solution: `/notes [60 62 63 67 70] def\nnotes length =\n\n[ notes { 7 add } forall ]\n`,
    },
    {
      say: `<p><code>array index get</code> fetches one item (counting from 0), and
        <code>array index value put</code> changes one. An array can hold anything: numbers, names,
        procedures, other arrays, and <b>strings</b>.</p>
        <p>A string is an array too, of bytes: <code>(C#) length</code> is 2, and <code>(A) 0 get</code>
        is 65, the letter's code. <code>print</code> writes a string with no line end; <code>=</code>
        writes anything, then ends the line.</p>
        <p>MIDI note 60 is the C in octave 4. For any note: its name is <code>note 12 mod</code> places
        into the list of names, and its octave is <code>note 12 idiv 1 sub</code>.</p>`,
      task: `Print every note as a name and an octave, one a line: <code>C4</code>, <code>D4</code>, <code>D#4</code>, <code>G4</code>, <code>A#4</code>.`,
      code: NAMES + `notes { = } forall\n`,
      check: r => {
        if (failed(r)) return failed(r);
        const got = lines(r), want = ['C4', 'D4', 'D#4', 'G4', 'A#4'];
        if (sameList(got, want)) return true;
        if (sameList(got, ['60', '62', '63', '67', '70'])) return 'Those are the numbers. Use each one twice: once for the name (12 mod), once for the octave (12 idiv 1 sub).';
        return `It printed ${got.slice(0, 6).join(', ') || 'nothing'}. It should print ${want.join(', ')}.`;
      },
      hints: ['<code>dup</code> the note first: one copy for the name, one for the octave.', '<code>dup 12 mod names exch get print</code> writes the name. Then <code>12 idiv 1 sub =</code>.'],
      solution: NAMES + `notes {\n  dup 12 mod names exch get print\n  12 idiv 1 sub =\n} forall\n`,
    },
    {
      say: `<p>Something that bites everyone once. A number on the stack <i>is</i> the number: copy it and you
        have two. An array, a string or a dictionary on the stack is only a <b>pointer</b> to the real
        thing, which lives in memory. <code>dup</code> and <code>def</code> copy the pointer.</p>
        <pre>/a [1 2 3] def
/b a def           % b is a second name for the same array
b 0 99 put
a ==</pre>
        <p>(<code>==</code> prints a value the way you'd type it, brackets and all.)</p>`,
      quiz: { q: `What does <code>a ==</code> print?`, options: ['[99 2 3]', '[1 2 3]', 'an error: a was never changed'], answer: 0,
        why: 'Yes. There is one array with two names, and put changed it in place. For a real copy: <code>a dup length array copy</code> makes a fresh array of the same size and copies the items across.',
        wrong: { 1: 'That would be true if def copied the whole array. It copies the pointer: a and b are the same array.', 2: 'No error. But a did change: a and b point at the same array.' } },
    },
    {
      say: `<p>A <b>dictionary</b> pairs keys with values. Type one between <code>&lt;&lt;</code> and
        <code>&gt;&gt;</code>:</p>
        <pre>/n &lt;&lt; /pitch 60  /when 0  /len 2 &gt;&gt; def
n /pitch get =        % 60
n /len 4 put          % change a value
n /vel known =        % false: no such key</pre>
        <p>It's PostScript's record, its object, its struct. And there's a second way in:
        <code>begin</code> puts a dictionary on the <b>dictionary stack</b>, and until <code>end</code>
        its keys work as plain words. That's what score.ps did with <code>drawing begin</code>.</p>
        <p>An array of dictionaries is a table: a score, a parts list, a patch.</p>`,
      task: `Draw each note of the phrase as a rectangle: one <code>rectfill</code> line between <code>begin</code> and <code>end</code>, using the note's own <code>pitch</code>, <code>when</code> and <code>len</code>.`,
      code: PHRASE,
      check: r => {
        if (drew(r)) return drew(r);
        const want = [[78, 136], [138, 178], [218, 234], [318, 276]];
        const got = want.filter(([x, y]) => solid(r, x, y, 6)).length;
        if (!got) return 'Nothing where the notes should be. The first one runs from x 40 to 116, at y 130.';
        if (got < 4) return `${got} of the 4 notes are in place. Check the sums in the comments against yours.`;
        return inked(r, 138, 136) || inked(r, 218, 178) ? 'The notes are too long or too tall: width is len * cell - 4, height is row - 2.' : true;
      },
      hints: ['Four numbers, then rectfill: x, y, width, height.', '<code>when cell mul 40 add  pitch low sub row mul 60 add  len cell mul 4 sub  row 2 sub  rectfill</code>'],
      solution: PHRASE.replace('    % height: row - 2\n\n', '    % height: row - 2\n    when cell mul 40 add  pitch low sub row mul 60 add  len cell mul 4 sub  row 2 sub  rectfill\n'),
    },
    {
      say: `<p>Now the rule behind <code>def</code>: it writes into <b>whichever dictionary is on top of the
        dictionary stack</b>. Usually that's <code>userdict</code>, one shared drawer for the whole
        program. So every <code>/x exch def</code> in every word of yours is a global, and two words
        that both like the name <code>x</code> will overwrite each other.</p>
        <p>The cure is a fresh dictionary for each call:</p>
        <pre>/box {
  3 dict begin          % a new, empty dictionary on top: room for 3 names
  /s exch def  /y exch def  /x exch def
  ...
  end                   % and off again: the names go with it
} def</pre>
        <p>That is a <b>local variable</b> in PostScript. Forget the <code>end</code> and the
        dictionaries pile up until the interpreter gives up with <code>dictstackoverflow</code>.</p>`,
      task: `Bug hunt. Run it: the boxes climb and the markers are gone, because <code>box</code> tramples <code>row</code>'s x and y. Give <code>box</code> its own dictionary. The last line should then print <code>leaked: false</code>.`,
      code: LEAK,
      check: r => {
        if (drew(r)) return drew(r);
        const rows = [100, 250].every(y => [1, 2, 3, 4, 5].every(k => solid(r, 65 * k, y, 4)));
        const marks = [140, 290].every(y => [1, 2, 3, 4, 5].every(k => inked(r, 65 * k, y, 4, 0.5)));
        if (!rows) return 'The boxes should sit in two level rows, at y 100 and y 250. box is still changing the y that row counts on.';
        if (!marks) return 'The boxes are level, but each needs its marker 40 points above it.';
        if (inked(r, 65, 180, 8) || inked(r, 130, 180, 8)) return 'There are stray boxes between the rows.';
        return /leaked:\s*false/.test(printed(r)) ? true : 'The picture is right, but box still leaves an s in userdict. Wrap its body in 3 dict begin ... end (and keep the last line, which tests for it).';
      },
      hints: ['Only <code>box</code> needs changing.', 'First thing inside its braces: <code>3 dict begin</code>. Last thing: <code>end</code>.'],
      solution: LEAK.replace('  /s exch def  /y exch def  /x exch def\n  x s 2 div sub  y s 2 div sub  s s rectfill\n', '  3 dict begin\n  /s exch def  /y exch def  /x exch def\n  x s 2 div sub  y s 2 div sub  s s rectfill\n  end\n'),
    },
    {
      say: `<p>A word inside a procedure is looked up <b>when the procedure runs</b>, not when you write it.
        That's why you can define words in any order, and why redefining a word changes everything
        that uses it. Two tools work with that:</p>
        <ul><li><code>/name load</code> fetches what a name means <i>without running it</i>. So
        <code>/real-rectfill /rectfill load def</code> keeps the built-in under a second name.</li>
        <li><code>bind</code> (as in <code>{ ... } bind def</code>) goes through a procedure once and
        swaps every name that means a built-in operator for the operator itself. Faster, and later
        redefinitions can't touch it.</li></ul>
        <p>Together they give you <b>wrapping</b>: keep the real word, then define your own under its
        name that does something extra and calls the real one. This bench does it to you: before your
        program runs it saves the real <code>showpage</code> and puts its own in front, to learn
        whether you turned the page yourself.</p>`,
      task: `Count the squares without touching <code>texture</code>: wrap <code>rectfill</code> so every call also adds 1 to <code>boxes</code>. The last line prints the count.`,
      code: TEXTURE,
      check: r => {
        if (drew(r)) return drew(r);
        const n = +(lines(r).pop() || NaN);
        if (!solid(r, 11, 11, 6) || !solid(r, 86, 11, 6)) return 'The squares have to be drawn as before: your rectfill must still call the real one.';
        if (n === 0) return 'It counted 0: texture is still calling the real rectfill. Define your own /rectfill before texture runs.';
        return n === TEXTURE_BOXES ? true : `It counted ${isNaN(n) ? 'nothing' : n}. There are ${TEXTURE_BOXES} squares on the page.`;
      },
      hints: ['First keep the real one: <code>/real-rectfill /rectfill load def</code>', 'Then: <code>/rectfill { /boxes boxes 1 add def  real-rectfill } def</code>'],
      solution: TEXTURE.replace('% your wrapper goes here\n', '% your wrapper goes here\n/real-rectfill /rectfill load def\n/rectfill { /boxes boxes 1 add def  real-rectfill } def\n'),
    },
    {
      say: `<p>If <code>texture</code> had been written with <code>bind def</code> <i>above</i> your wrapper,
        the count would have stayed 0: its <code>rectfill</code> would already be the operator itself.
        Library code binds for exactly that reason.</p>
        <p>Last idea of the lesson, and the biggest: <b>a procedure is data</b>. <code>{ 2 mul }</code>
        is an array of two things that happens to be marked "runnable". You can put it in a
        dictionary, fetch it with <code>get</code>, and run it with <code>exec</code>. A dictionary
        of procedures is a menu the program chooses from at run time:</p>
        <pre>waves /saw get exec       % fetch the saw's procedure, then run it</pre>
        <p>Here every wave shape is one entry. <code>plot</code> doesn't know any of them: it just
        looks up the name it was given.</p>`,
      task: `Add a <code>/tri</code> shape to the dictionary: -1 at phase 0, up to 1 at phase 0.5, back to -1 at phase 1. Then plot it at height 70.`,
      code: WAVES_CODE,
      check: r => {
        if (drew(r)) return drew(r);
        if (!inked(r, 110, 340, 6) || !inked(r, 65, 375, 8)) return 'Keep the three waves that are already there.';
        const pts = [[20, 35], [65, 70], [110, 105], [155, 70], [200, 35], [245, 70], [290, 105], [335, 70]];
        const on = pts.filter(([x, y]) => inked(r, x, y, 6, 0.02)).length;
        if (on === 0) return 'No triangle yet at height 70: add /tri to waves, then /tri 70 plot.';
        if (inked(r, 110, 35, 6, 0.02) && !inked(r, 110, 105, 6, 0.02)) return 'That triangle is upside down: it should start at the bottom (-1) and peak half-way.';
        return on >= 7 ? true : 'Something is at height 70, but not this triangle: from -1 straight up to 1 at phase 0.5, straight back down.';
      },
      hints: ['Twice the phase minus 1 runs from -1 to 1. <code>abs</code> folds it into a V: 1, 0, 1.', '<code>/tri { 2 mul 1 sub abs 2 mul 1 sub neg }</code> inside the &lt;&lt; &gt;&gt;, then <code>/tri 70 plot</code>.'],
      solution: WAVES_CODE.replace('  /square { 0.5 lt { 1 } { -1 } ifelse }\n', '  /square { 0.5 lt { 1 } { -1 } ifelse }\n  /tri    { 2 mul 1 sub abs 2 mul 1 sub neg }\n') + `/tri     70 plot\n`,
    },
  ],
  outro: `Arrays, strings, dictionaries, local scope, procedures as data. Open score.ps again: <code>voices</code> is an array of colour and procedure pairs, and <code>drawing begin</code> is a dictionary choosing what <code>note</code> means. You could have written it.`,
};

// ------------------------------------------------------------------ curves and clipping

const CABLE = `% two jacks and a patch cable
/jack { newpath 12 0 360 arc 0.2 setgray fill } def      % x y --
80 300 jack   320 300 jack

0.72 0.25 0.12 setrgbcolor
5 setlinewidth
1 setlinecap                 % round ends
newpath
80 300 moveto
80 300   320 300   320 300 curveto      % both control points on the jacks: a straight cable
stroke
`;

const RBOX = `/rbox {            % x y w h r --   the path of a rectangle with round corners
  5 dict begin
  /r exch def  /h exch def  /w exch def  /y exch def  /x exch def
  newpath
  x r add  y  moveto                                   % start on the bottom edge
  x w add  y         x w add  y h add   r arcto        % round the bottom-right corner
  x w add  y h add   x        y h add   r arcto        % top-right
  x        y h add   x        y         r arcto        % top-left
  x        y         x        y         r arcto        % bottom-left
  closepath
  end
} def

0.93 0.89 0.80 setrgbcolor
100 40 200 320 24 rbox fill
`;

const SCOPE = `% a round scope screen
0.08 0.10 0.09 setrgbcolor
newpath 200 200 150 0 360 arc fill

% the trace: too wide and too tall for the screen
0.4 1 0.6 setrgbcolor  3 setlinewidth
newpath 0 200 moveto
0 2 400 { dup 2.7 mul sin 190 mul 200 add lineto } for
stroke
`;

const WASHER = `% stripes behind, so a hole shows
0.8 setgray
0 12 400 { 0 exch 400 5 rectfill } for

% a washer: two circles in one path
0.25 setgray
newpath
200 200 120 0 360 arc
260 200 moveto               % lift the pen, or a line joins the two circles
200 200 60 0 360 arc
fill
`;

const DIAL = `% a dial's tick marks, made by one dashed arc
/r 100 def
/len 2 3.14159 mul r mul 270 mul 360 div def     % how long the arc is, in points
len =

12 setlinewidth              % very thick: every dash is a tick 12 points long
[2 30] 0 setdash             % 2 points of ink, 30 of gap
newpath 200 200 r 225 -45 arcn stroke
`;

/** how many separate ticks lie along the dial's arc, and whether the two ends carry one */
function dialTicks(r) {
  let n = 0, on = false, first = false, last = false;
  for (let a = 226; a >= -46; a -= 0.25) {
    const [x, y] = polar(200, 200, 100, a);
    const k = r.ink(x - 0.5, y - 0.5, 1, 1) > 0.3;
    if (k && !on) n++;
    on = k;
    if (k && a <= 225 && a > 223.6) first = true;
    if (k && a >= -45 && a < -43.6) last = true;
  }
  return { n, first, last };
}

const curves = {
  id: 'curves', title: 'curves and clipping', minutes: 22, bench: 'page', lang: 'ps',
  blurb: 'arc, curveto, arcto, clip, the two fill rules, dashes and line ends',
  steps: [
    {
      say: `<p>You've used <code>arc</code> for whole circles. Here is all of it:</p>
        <pre>x y radius angle1 angle2 arc</pre>
        <p>Angles are in degrees. 0 is 3 o'clock, and they grow <b>counter-clockwise</b>, because y
        goes up: 90 is 12 o'clock, 180 is 9 o'clock, 270 is 6 o'clock. <code>arc</code> sweeps
        counter-clockwise from angle1 to angle2. Its twin <code>arcn</code> sweeps clockwise.</p>
        <p>One trap: if the path already has a current point, <code>arc</code> first draws a straight
        line from there to where the arc starts. <code>newpath</code> before it, and no line.</p>`,
      task: `A knob's scale: an arc of radius 90 round 200 200 that goes from 7:30 (225°) over the top to 4:30 (-45°), leaving the bottom open.`,
      code: `6 setlinewidth\nnewpath\n200 200 90 0 180 arc\nstroke\n`,
      check: r => {
        if (drew(r)) return drew(r);
        const on = [225, 180, 135, 90, 45, 0, -45].filter(a => inked(r, ...polar(200, 200, 90, a), 6)).length;
        const gap = [270, 250, 290].filter(a => inked(r, ...polar(200, 200, 90, a), 6)).length;
        if (on < 7) return gap ? 'The arc is in the wrong part of the circle: the open part should be at the bottom.' : 'The arc should reach all the way from 225° over the top to -45°.';
        return gap ? 'The bottom should stay open: nothing between -45° and 225° on the low side.' : true;
      },
      hints: ['Counter-clockwise from -45 to 225 goes over the top: <code>200 200 90 -45 225 arc</code>.', 'Or clockwise from 225 to -45: <code>200 200 90 225 -45 arcn</code>.'],
      solution: `6 setlinewidth\nnewpath\n200 200 90 -45 225 arc\nstroke\n`,
    },
    {
      say: `<p>Every smooth curve in a font, a logo or a PDF is this one word:</p>
        <pre>x1 y1  x2 y2  x3 y3 curveto</pre>
        <p>A <b>Bézier curve</b> from the current point to x3 y3. The two points in between are
        <b>control points</b>: the curve leaves the start heading for the first one and arrives coming
        from the second, but it doesn't pass through them. They are the handles you drag in a drawing
        program, and the same curve as SVG's <code>C</code> and CSS's <code>cubic-bezier()</code>.</p>
        <p>One number worth knowing: half-way along, the curve is at</p>
        <pre>1/8 start + 3/8 control1 + 3/8 control2 + 1/8 end</pre>`,
      task: `Let the cable hang: put each control point straight below its jack, low enough that the middle of the cable sits at y 120.`,
      code: CABLE,
      check: r => {
        if (drew(r)) return drew(r);
        const red = (x, y) => { const p = r.pixel(x, y); return p[0] > 140 && p[1] < 120 && p[2] < 100; };
        if (red(200, 300)) return 'The cable is still straight. Move the y of both control points down.';
        let low = 0;
        for (let y = 20; y < 290; y++) if (red(200, y)) { low = y; break; }
        if (!low) return 'No cable in the middle of the page. Both control points keep their jack\'s x: 80 and 320.';
        if (Math.abs(low + 2.5 - 120) > 4) return `The middle of the cable hangs at about y ${Math.round(low + 2.5)}. Use the half-way sum: 1/8 of 300, 3/8 of each control point's y, 1/8 of 300 should make 120.`;
        const x = bezier(80, 80, 320, 320, 0.25), y = bezier(300, 60, 60, 300, 0.25);
        return red(Math.round(x), Math.round(y)) ? true : 'The middle is right, but the cable isn\'t even: keep the control points straight below the jacks, at x 80 and x 320.';
      },
      hints: ['75 + 3/8 c + 3/8 c = 120 gives the control points\' y.', 'y 60 for both: <code>80 60  320 60  320 300 curveto</code>.'],
      solution: CABLE.replace('80 300   320 300   320 300 curveto      % both control points on the jacks: a straight cable', '80 60   320 60   320 300 curveto        % both control points far below: the cable hangs'),
    },
    {
      say: `<p>Round corners are <code>arcto</code>:</p>
        <pre>x1 y1  x2 y2  r arcto</pre>
        <p>Read it as: "I'm heading for the corner x1 y1 and will leave it towards x2 y2: round that
        corner with radius r". It draws the straight part up to the bend, then the bend.</p>
        <p>It is an old word with a famous quirk: it leaves <b>four numbers</b> on the stack (where the
        bend starts and ends), which you almost never want. The habit is
        <code>4 { pop } repeat</code> after each one. And if the two points are the same there is no
        direction to leave in, and no sum that works.</p>`,
      task: `Bug hunt: this rounded panel has two bugs. Run it and read the error, then look at what is left on the stack. Fix both: a panel with four round corners and an empty stack.`,
      code: RBOX,
      check: r => {
        if (r.ok === false && r.errorName === 'undefinedresult') return 'That error is the last arcto: its two points are the same spot, so there is no direction to leave the corner in. Where should the path head after the bottom-left corner?';
        if (drew(r)) return drew(r);
        if (![[200, 44], [200, 356], [104, 200], [296, 200], [200, 200]].every(([x, y]) => solid(r, x, y, 4))) return 'The panel should fill the box from 100 40 to 300 360.';
        const square = [[102, 42], [298, 42], [102, 358], [298, 358]].filter(([x, y]) => inked(r, x, y, 3, 0.3)).length;
        if (square) return `${square} of the corners ${square > 1 ? 'are' : 'is'} still square.`;
        return r.stack.length ? `The picture is right, but ${r.stack.length} numbers are left on the stack: each arcto leaves 4. Pop them.` : true;
      },
      hints: ['After the bottom-left corner the path heads right, along the bottom edge: towards <code>x w add  y</code>.', 'Put <code>4 { pop } repeat</code> after every arcto.'],
      solution: RBOX.replace('  x w add  y         x w add  y h add   r arcto        % round the bottom-right corner', '  x w add  y         x w add  y h add   r arcto  4 { pop } repeat')
        .replace('  x w add  y h add   x        y h add   r arcto        % top-right', '  x w add  y h add   x        y h add   r arcto  4 { pop } repeat')
        .replace('  x        y h add   x        y         r arcto        % top-left', '  x        y h add   x        y         r arcto  4 { pop } repeat')
        .replace('  x        y         x        y         r arcto        % bottom-left', '  x        y         x w add  y         r arcto  4 { pop } repeat'),
    },
    {
      say: `<p><code>clip</code> turns the current path into a <b>stencil</b>: from then on, ink only lands
        inside it. CSS has <code>overflow: hidden</code> and <code>clip-path</code>; this is where they
        come from. Two rules everyone who uses it learns:</p>
        <ul><li>There is no "unclip". Wrap the clipped part in <code>gsave</code> ... <code>grestore</code>:
        the stencil is part of the saved state.</li>
        <li><code>clip</code> doesn't use the path up, the way <code>fill</code> and <code>stroke</code>
        do. Say <code>newpath</code> straight after it, or the stencil's outline becomes the start of
        your next shape.</li></ul>
        <p>And a new shortcut: <code>x y w h rectstroke</code> is <code>rectfill</code>'s outline twin.</p>`,
      task: `Keep the trace on the screen: make the screen's circle the clip path while the trace is drawn. Then, after <code>grestore</code>, stroke a frame round the page (<code>10 10 380 380 rectstroke</code>) to prove the stencil is gone.`,
      code: SCOPE,
      check: r => {
        if (drew(r)) return drew(r);
        const green = (x, y) => { const p = r.pixel(x, y); return p[1] > 180 && p[0] < 190 && p[2] < 220 && p[1] - p[0] > 50; };
        if (!green(200, 200)) return 'The trace should still cross the middle of the screen.';
        const out = [[30, 387], [370, 13], [100, 387], [300, 13]].filter(([x, y]) => inked(r, x, y, 8, 0.02)).length;
        if (out) return 'The trace still pokes out past the screen. Order: gsave, the circle, clip, newpath, the trace, grestore.';
        const frame = [[200, 10], [200, 390], [10, 200], [390, 200]].filter(([x, y]) => inked(r, x, y, 4, 0.1)).length;
        return frame === 4 ? true : 'Now the frame round the page, after grestore. If it only shows inside the circle, the clip is still on.';
      },
      hints: ['<code>gsave  newpath 200 200 150 0 360 arc clip  newpath</code> before the trace.', 'After the trace\'s stroke: <code>grestore</code>, then a colour, then <code>10 10 380 380 rectstroke</code>.'],
      solution: `% a round scope screen\n0.08 0.10 0.09 setrgbcolor\nnewpath 200 200 150 0 360 arc fill\n\ngsave\nnewpath 200 200 150 0 360 arc clip\nnewpath\n0.4 1 0.6 setrgbcolor  3 setlinewidth\nnewpath 0 200 moveto\n0 2 400 { dup 2.7 mul sin 190 mul 200 add lineto } for\nstroke\ngrestore\n\n0.5 setgray 2 setlinewidth\n10 10 380 380 rectstroke\n`,
    },
    {
      say: `<p>What counts as "inside" when a path has a shape within a shape? PostScript has two answers.</p>
        <ul><li><code>fill</code> and <code>clip</code> use the <b>non-zero winding</b> rule: walk out from
        a point and count path edges crossing left-to-right as +1 and right-to-left as -1. If the total
        isn't 0, you're inside. Two circles drawn the same way round: the middle scores 2. Inside.</li>
        <li><code>eofill</code> and <code>eoclip</code> use the <b>even-odd</b> rule: count the edges
        you cross. Odd is inside, even is outside. The middle crosses two edges. A hole.</li></ul>
        <p>So there are two ways to make a hole: use the even-odd words, or draw the inner shape the
        <i>other way round</i> (<code>arcn</code>) so its crossings cancel.</p>`,
      task: `Make the washer a washer: the stripes should show through the hole in the middle.`,
      code: WASHER,
      check: r => {
        if (drew(r)) return drew(r);
        const ring = [0, 90, 180, 270].every(a => r.pixel(...polar(200, 200, 90, a))[0] < 110);
        if (!ring) return 'Keep the dark ring between radius 60 and 120.';
        const hole = r.pixel(200, 200), stripe = r.pixel(200, 194);
        if (hole[0] < 110) return 'The middle is still filled. Both circles go the same way round, so fill counts the middle as inside twice over.';
        return hole[0] > 240 && isColour(stripe, [204, 204, 204], 30) ? true : 'The hole should show the paper and its stripes, not a new colour painted on top.';
      },
      hints: ['One word: <code>eofill</code> instead of <code>fill</code>.', 'Or keep fill and draw the inner circle backwards: <code>200 200 60 360 0 arcn</code>.'],
      solution: WASHER.replace('\nfill\n', '\neofill\n'),
    },
    {
      say: `<p>The same question, on a shape that crosses itself. Draw a five-pointed star in one go,
        the way you would with a pen: five straight lines, each crossing two others. The path winds
        twice round the little pentagon in the middle.</p>`,
      quiz: { q: `You paint that star once with <code>fill</code> and once with <code>eofill</code>. What happens to the pentagon in the middle?`,
        options: ['fill paints it; eofill leaves it empty', 'both paint it', 'fill leaves it empty; eofill paints it'], answer: 0,
        why: 'Yes. The path goes round the middle twice in the same direction: winding number 2, which is not zero, so fill paints it. Two crossings is even, so eofill leaves a hole. The points of the star are 1 under both rules.',
        wrong: { 1: 'eofill counts crossings: two edges lie between the middle and the outside, and even means outside.', 2: 'The other way round: non-zero winding (fill) is the generous rule.' } },
    },
    {
      say: `<p>The last three settings of a line:</p>
        <ul><li><code>[on off] offset setdash</code>: dashes, measured along the path in points.
        <code>[] 0 setdash</code> is a solid line again.</li>
        <li><code>setlinecap</code>: how a line ends. 0 stops dead at the point (butt), 1 is round, 2
        sticks out square by half the line's width.</li>
        <li><code>setlinejoin</code>: how corners meet. 0 is a sharp point (miter), 1 round, 2 cut off
        (bevel). A miter on a very sharp corner would be a long spike, so past the
        <code>setmiterlimit</code> (10 to begin with, which is corners sharper than about 11°) it's cut
        off anyway.</li></ul>
        <p>A trick from panel drawings: a dial's ticks are one very thick, very dashed arc. An arc of
        radius r over 270° is 2 &times; &pi; &times; r &times; 270 / 360 points long; the dash pattern
        has to divide that up.</p>`,
      task: `Make it exactly 11 ticks, the first starting where the arc starts and the last ending where it ends. If one pattern (ink plus gap) is p long, then 10 p + 2 has to equal <code>len</code>.`,
      code: DIAL,
      check: r => {
        if (drew(r)) return drew(r);
        const d = dialTicks(r);
        if (d.n !== 11) return `I count ${d.n} ticks along the arc; it should be 11.`;
        return d.first && d.last ? true : 'Eleven ticks, but they should reach both ends of the arc: the first tick at 225°, the last finishing at -45°.';
      },
      hints: ['p = (len - 2) / 10, and the gap is p - 2.', '<code>[2  len 2 sub 10 div 2 sub] 0 setdash</code>: the brackets run code, remember.'],
      solution: DIAL.replace('[2 30] 0 setdash             % 2 points of ink, 30 of gap', '[2  len 2 sub 10 div 2 sub] 0 setdash     % 11 dashes fit exactly'),
    },
  ],
  outro: `Arcs, Béziers, round corners, stencils, both fill rules, dashes. With cap 2 instead of 0 those ticks would each be 12 points longer: half a line width at both ends. Small settings, big differences on a real panel.`,
};

// ------------------------------------------------------------------ the matrix

const SHEAR = `0.20 0.45 0.65 setrgbcolor
100 100 translate
[1 0 0 1 0 0] concat          % a matrix that changes nothing
0 0 100 200 rectfill
`;

const ELLIPSE = `% an ellipse: a circle, drawn while the paper is stretched
4 setlinewidth
200 200 translate
2 1 scale
newpath 0 0 80 0 360 arc
stroke
`;

const KALEIDO = `% one motif, drawn in the slice of the page between 0 and 30 degrees
/motif {
  0.20 0.45 0.65 setrgbcolor
  newpath 60 8 moveto 170 20 lineto 150 70 lineto closepath fill
  0.72 0.25 0.12 setrgbcolor
  newpath 95 30 moveto 120 34 lineto 104 52 lineto closepath fill
  0.11 setgray 2 setlinewidth
  newpath 20 3 moveto 80 40 lineto stroke
} def

/slice {           % the motif, cut off at the slice's edges
  gsave
  newpath 0 0 moveto 0 0 190 0 30 arc closepath clip
  newpath motif
  grestore
} def

200 200 translate
slice
`;

const FLOOR = `% a floor running away to the horizon
/hy 250 def                  % how high the horizon is
0.5 setlinewidth
newpath
-400 100 800 { 0 moveto 200 hy lineto } for      % lines that all meet at one point
0 hy moveto 400 hy lineto                         % the horizon
stroke

% the lines across: the one at distance z sits at height   hy - 200 / z

`;

/** the 12 places one spot in a kaleidoscope slice shows up: 6 turns, each also mirrored */
const images = (rad, a) => [0, 1, 2, 3, 4, 5].flatMap(k => [polar(200, 200, rad, a + 60 * k), polar(200, 200, rad, -a + 60 * k)]);

const matrix = {
  id: 'matrix', title: 'the matrix', minutes: 22, bench: 'page', lang: 'ps',
  blurb: 'translate, rotate and scale are one thing: six numbers',
  steps: [
    {
      say: `<p><code>translate</code>, <code>rotate</code> and <code>scale</code> never move a shape. They change
        the <b>coordinate system</b> that every later number is measured in, and each one works inside
        the ones before it. So their order matters.</p>
        <p>This was meant to be a diamond in the middle of the page. But the paper is turned first, and
        then <code>200 200 translate</code> walks 200 along the <i>turned</i> x axis and 200 along the
        turned y axis: up the left edge of the page.</p>`,
      task: `Put the diamond in the middle: its points at the left, right, top and bottom of 200 200.`,
      code: `0.20 0.45 0.65 setrgbcolor\n45 rotate\n200 200 translate\n-60 -60 120 120 rectfill\n`,
      check: r => {
        if (drew(r)) return drew(r);
        if (!solid(r, 200, 200, 8)) return 'Nothing in the middle of the page yet. Which should come first: going to the middle, or turning?';
        const tips = [[200, 276], [276, 200], [200, 124], [124, 200]].every(([x, y]) => solid(r, x, y, 4));
        return tips && !inked(r, 255, 255, 4) ? true : 'It is in the middle, but it should be a diamond: the square turned 45 degrees.';
      },
      hints: ['Read the program from the bottom up to see what happens to the shape: it is turned, then carried to 200 200.', 'Swap the two lines: <code>200 200 translate</code>, then <code>45 rotate</code>.'],
      solution: `0.20 0.45 0.65 setrgbcolor\n200 200 translate\n45 rotate\n-60 -60 120 120 rectfill\n`,
    },
    {
      say: `<p>All three words are the same thing underneath: a <b>matrix</b> of six numbers,
        <code>[a b c d tx ty]</code>, that turns your x y into the page's:</p>
        <pre>page x = a * x + c * y + tx
page y = b * x + d * y + ty</pre>
        <table><tr><th>word</th><th>its matrix</th></tr>
        <tr><td><code>tx ty translate</code></td><td><code>[1 0 0 1 tx ty]</code></td></tr>
        <tr><td><code>sx sy scale</code></td><td><code>[sx 0 0 sy 0 0]</code></td></tr>
        <tr><td><code>t rotate</code></td><td><code>[cos(t) sin(t) -sin(t) cos(t) 0 0]</code></td></tr></table>
        <p><code>concat</code> takes a matrix and multiplies it into the current one (the <b>CTM</b>,
        current transformation matrix). CSS has the very same six numbers, in the same order:
        <code>transform: matrix(a, b, c, d, tx, ty)</code>.</p>
        <p>The slot the three words never use together is <b>c</b>: "add some of y to x". That's a
        lean, a shear. There is no word for it; you write the matrix.</p>`,
      task: `Make the rectangle lean: its top edge should end up 100 points to the right of its bottom edge. The rectangle is 200 tall: what must c be?`,
      code: SHEAR,
      check: r => {
        if (drew(r)) return drew(r);
        if (solid(r, 110, 290, 4)) return 'It still stands straight. Change the third number of the matrix: page x = x + c * y.';
        const ok = solid(r, 250, 294, 4) && solid(r, 150, 106, 4) && solid(r, 200, 200, 4) && !inked(r, 190, 294, 4) && !inked(r, 310, 294, 4) && !inked(r, 210, 106, 4);
        return ok ? true : 'The bottom edge should stay from x 100 to 200, and the top edge should run from x 200 to 300.';
      },
      hints: ['At the top, y is 200, and the shift is c * 200.', '<code>[1 0 0.5 1 0 0] concat</code>'],
      solution: SHEAR.replace('[1 0 0 1 0 0] concat          % a matrix that changes nothing', '[1 0 0.5 1 0 0] concat        % x gets half of y added: a lean'),
    },
    {
      say: `<p>Read a matrix by asking where the two axes go. The first pair, <code>a b</code>, is where
        "one step along x" lands. The second pair, <code>c d</code>, is where "one step along y" lands.</p>
        <p>(sin 90° is 1 and cos 90° is 0.)</p>`,
      quiz: { q: `Which matrix does the same as <code>90 rotate</code>: a quarter turn counter-clockwise?`,
        options: ['[0 1 -1 0 0 0]', '[0 -1 1 0 0 0]', '[-1 0 0 -1 0 0]'], answer: 0,
        why: 'Yes. A step along x now goes straight up (0 1), and a step along y goes left (-1 0).',
        wrong: { 1: 'That sends x downwards (0 -1): a quarter turn clockwise, -90 rotate.', 2: 'That flips both axes: a half turn, 180 rotate.' } },
    },
    {
      say: `<p>The matrix stretches <i>everything</i>, the pen included. After <code>2 1 scale</code> a
        4-point line is 8 wide where it runs up and down, and 4 where it runs across.</p>
        <p>The way out comes from when each thing is measured. Points go into the path already
        converted to page positions, at the moment you add them. The line's width is converted at
        the moment of <code>stroke</code>. So: build the path while stretched, put the old matrix
        back, then stroke.</p>
        <p><code>gsave</code> and <code>grestore</code> can't do that: the path is part of what they
        save, so <code>grestore</code> would throw your ellipse away. Save only the matrix:</p>
        <pre>/m matrix currentmatrix def      % a copy of the CTM
...
m setmatrix                      % put it back; the path stays</pre>
        <p>(There's a third, heavier kind of saving: <code>save</code> and <code>restore</code> wind back
        the whole memory, definitions included. Printer drivers wrap each page in them.)</p>`,
      task: `Bug hunt: the ellipse's line is fat at the sides and thin on top. Make it an even 4 points all the way round.`,
      code: ELLIPSE,
      check: r => {
        if (drew(r)) return drew(r);
        if (!inked(r, 360, 200, 6) || !inked(r, 200, 280, 6) || inked(r, 280, 200, 6)) return 'It should still be an ellipse round 200 200: 160 to each side, 80 up and down.';
        const side = thickness(r, 360, 200, 'x'), topT = thickness(r, 200, 280, 'y');
        if (side > 5.5) return `The line is ${side.toFixed(1)} points thick at the sides and ${topT.toFixed(1)} on top. Put the matrix back before stroke, not after.`;
        return side > 3 && topT > 3 && topT < 5.5 ? true : `The line should be 4 thick everywhere; I measure ${side.toFixed(1)} at the side and ${topT.toFixed(1)} on top.`;
      },
      hints: ['Before the translate: <code>/m matrix currentmatrix def</code>.', 'Between the arc and the stroke: <code>m setmatrix</code>.'],
      solution: `% an ellipse: a circle, drawn while the paper is stretched\n4 setlinewidth\n/m matrix currentmatrix def\n200 200 translate\n2 1 scale\nnewpath 0 0 80 0 360 arc\nm setmatrix\nstroke\n`,
    },
    {
      say: `<p>A negative scale is a <b>mirror</b>: <code>1 -1 scale</code> flips everything top to bottom
        across the x axis.</p>
        <p>That's a kaleidoscope: one thin slice of picture, seen in mirrors. For six-fold symmetry the
        slice is 30° wide. Draw it, draw its mirror image, turn 60°, and do that six times.</p>
        <p><code>slice</code> here draws the motif and clips it to its 30°, so nothing spills into the
        neighbours.</p>`,
      task: `Fill the circle: six turns of 60°, and in each turn the slice twice, once as it is and once mirrored (inside its own <code>gsave</code> ... <code>grestore</code>). Then change the motif if you like.`,
      code: KALEIDO,
      check: r => {
        if (drew(r)) return drew(r);
        let inkedSpots = 0, empty = 0, broken = 0, half = 0;
        for (let rad = 30; rad <= 180; rad += 15) for (let a = 4; a <= 26; a += 5.5) {
          const on = images(rad, a).map(([x, y]) => r.ink(x - 2, y - 2, 4, 4) > 0.5 ? 1 : 0);
          const n = on.reduce((s, v) => s + v, 0);
          if (n === 12) inkedSpots++; else if (n === 0) empty++; else { broken++; if (on.filter((v, i) => v && i % 2 === 0).length === 6 && n === 6) half++; }
        }
        if (inkedSpots < 3 && broken < 3) return 'Draw something in the slice: the motif should put ink between 0 and 30 degrees.';
        if (broken > 6) return half >= broken - 3 ? 'Six turns are there. Now the mirror image in each: gsave 1 -1 scale slice grestore.' : 'Every spot in the slice should appear 12 times: 6 turns of 60 degrees, each with its mirror image.';
        return inkedSpots >= 3 && empty >= 3 ? true : 'Leave some paper showing, too.';
      },
      hints: ['<code>6 { ... 60 rotate } repeat</code> round the lot.', '<code>6 { slice  gsave 1 -1 scale slice grestore  60 rotate } repeat</code>'],
      solution: KALEIDO.replace('200 200 translate\nslice\n', '200 200 translate\n6 {\n  slice\n  gsave 1 -1 scale slice grestore\n  60 rotate\n} repeat\n'),
    },
    {
      say: `<p>Six numbers can slide, turn, stretch, mirror and lean. One thing they can't do is
        <b>perspective</b>. Under any such matrix, lines that were parallel stay parallel (the word for
        this family is <i>affine</i>). In perspective, parallel lines meet at a vanishing point, and
        that takes a division by distance, which the matrix has no slot for.</p>
        <p>So a floor running to the horizon is worked out, not transformed. The lines running away
        from you all aim at one point. The lines across get closer together with distance: a line at
        distance z sits <code>200 / z</code> below the horizon. Twice as far, half as far below.</p>`,
      task: `Add the 12 lines across, for z = 1 to 12, each from x 0 to x 400.`,
      code: FLOOR,
      check: r => {
        if (drew(r)) return drew(r);
        const at = z => 250 - 200 / z;
        const on = [1, 2, 3, 4, 5].filter(z => inked(r, 208, at(z), 3, 0.05)).length;
        if (!on) return 'No lines across yet. For z = 2 the line is at y 150: from 0 150 to 400 150.';
        if (inked(r, 208, 100, 4, 0.05) || inked(r, 208, 30, 4, 0.05) || inked(r, 208, 166, 4, 0.05)) return 'The lines should bunch up towards the horizon: at 50, 150, 183, 200, 210 ... Evenly spaced lines make a flat grid, not a floor.';
        if (on < 5) return `${on} of the first 5 lines are in the right place. The height is hy - 200 / z.`;
        return inked(r, 60, 150, 3, 0.05) && inked(r, 345, 150, 3, 0.05) ? true : 'Each line should cross the whole page, from x 0 to x 400.';
      },
      hints: ['A for loop from 1 to 12; inside, <code>200 exch div hy exch sub</code> turns z into the height.', '<code>newpath 1 1 12 { 200 exch div hy exch sub  dup 0 exch moveto  400 exch lineto } for stroke</code>'],
      solution: FLOOR + `newpath\n1 1 12 {\n  200 exch div hy exch sub         % the height for this z\n  dup 0 exch moveto  400 exch lineto\n} for\nstroke\n`,
    },
  ],
  outro: `One matrix, six numbers, and you know which jobs it can't do. When a PDF, an SVG or a CSS transform looks wrong, it is nearly always the order: read it from the bottom up.`,
};

export const deepLessons1 = [dicts, curves, matrix];
