// keys: typing code faster and more accurately. Touch typing for the symbols code is made of,
// a keyboard that shows the next finger, and drills of real lines from the other modules.
import { rx } from '../../core/rx.js';
import { drillBench, textBench, keysPanel } from './bench.js';
import { weakest } from './drill.js';
import { proofBench, golfBench, argvBench } from './bench-deep.js';
import { deepLessons, deepPuzzles, deepTests } from './lessons-deep.js';

// a command line in an editor: flags, quotes, the marks that join programs
const SH = { rules: [[/#.*/, 'c'], [/'[^']*'|"(?:\\.|[^"\\])*"/, 's'], [rx(String.raw`(?<=\s)--?[\w-]+`), 'v'], [/\|\||&&|[|;&<>]+/, 'p'], [/^\s*[\w./~-]+/m, 'f'], [/\b\d+\b/, 'n']],
  words: ['git', 'status', 'commit', 'diff', 'switch', 'restore', 'make', 'grep', 'find', 'xargs', 'clang', 'uxnasm', 'uxncli', 'gforth', '--oneline', '--stat', '--staged'],
  comment: '#', pairs: '()[]{}""', word: /[^\s]/, balance: false };

const ok = (acc = 85) => r => !r.done ? 'Type it to the end (click the text first).'
  : r.accuracy >= acc ? true : `${r.accuracy}% right: press "start again" and go a little slower. Aim for ${acc}%.`;
const drill = (text, acc = 85, extra = {}) => Object.assign({ code: text, check: ok(acc), solution: text }, extra);

export default {
  id: 'keys', name: 'keys', tagline: 'type code faster and more accurately', glyph: 'Aa', color: '#c9a978', ink: '#0c0c0c', order: 0, hp: 8,
  css: 'tracks/keys/style.css',
  about: `<p>Code is full of keys you rarely press in an email: <code>( ) [ ] { } ; : # | &gt; =</code>. Typing them
    without looking frees your head for the idea, and makes fewer mistakes for the computer to complain about.</p>
    <p>Every drill shows the next key on a keyboard, lit in the colour of the finger that should press it. A wrong
    key doesn't move you on: you press the right one. That's how accuracy comes first and speed follows. The
    <b>warm-up</b> (on the rack) picks real lines from the other modules, leaning on the keys you miss most.</p>
    <p>And every editor in Wirewood helps: brackets and quotes close themselves, <kbd>tab</kbd> completes a word
    (or grows <code>for</code> into a whole loop), <kbd>⌘/</kbd> comments lines, <kbd>⌘D</kbd> duplicates,
    <kbd>⌥↑</kbd> <kbd>⌥↓</kbd> move lines, and the line under the editor warns about a bracket left open.</p>
    <p>The second part, <b>at speed</b>, is long lines of C, Lua, Forth, Uxntal, PostScript and the terminal; bug hunts where the
    real tools show which typos they catch and which they let through; and three measures besides speed: accuracy,
    steadiness, and your slowest pairs of keys.</p>`,
  languages: { 'keys-sh': SH },
  benches: { drill: drillBench, text: textBench, proof: proofBench, golf: golfBench, argv: argvBench },
  panel: ww => keysPanel(ww, weakest),

  lessons: [
    {
      id: 'home', title: 'home row', minutes: 6, bench: 'drill', blurb: 'where your fingers live: the bumps on F and J',
      steps: [
        { say: `<p>Feel the little bumps on <kbd>F</kbd> and <kbd>J</kbd>. Rest your left index finger on F and your right
            index on J; the other fingers fall on <kbd>A S D</kbd> and <kbd>K L ;</kbd>. That's the <b>home row</b>.
            Every reach starts here and comes back here, so your hands always know where they are.</p>
            <p>Thumbs on the space bar. Wrists floating, not resting. Look at the screen, not your hands: the keyboard
            on the right shows the next key in the colour of the finger that presses it.</p>`,
          task: 'Click the text on the right and type it. Go slowly: right first, fast later.',
          ...drill('fj fj jf jf ff jj fjf jfj') },
        { say: '<p>Now all eight. Say the letters in your head as you press them.</p>', task: 'Type the home row.', ...drill('asdf jkl; asdf jkl; fdsa ;lkj') },
        { say: '<p>Real words from code, made only of home-row keys (plus the space).</p>', task: 'Type them.', ...drill('add all fall dad lads glass skid flask') },
      ],
      outro: 'Your hands have a home now. Come back to it after every reach.',
    },
    {
      id: 'reach', title: 'reaching', minutes: 8, bench: 'drill', blurb: 'the rows above and below, and the words code uses most',
      steps: [
        { say: `<p>Each finger reaches straight up or down from its home key: the left index covers <kbd>R T F G V B</kbd>,
            the right index <kbd>Y U H J N M</kbd>. Reach, press, come home.</p>`, task: 'Type the top row reaches.', ...drill('fr fr ju ju de ki sw lo aq ;p') },
        { say: '<p>The bottom row is a curl downwards.</p>', task: 'Type the bottom row reaches.', ...drill('fv fv jm jm dc k, sx l. az ;/') },
        { say: '<p>Words you\'ll type a thousand times in the other modules.</p>', task: 'Type them.', ...drill('let note tone loop dup swap over float return print') },
      ],
    },
    {
      id: 'brackets', title: 'brackets', minutes: 8, bench: 'drill', blurb: '( ) [ ] { }: the keys every language is held together by',
      steps: [
        { say: `<p>On a Mac keyboard: <kbd>(</kbd> is <kbd>shift</kbd> + <kbd>9</kbd> and <kbd>)</kbd> is <kbd>shift</kbd> + <kbd>0</kbd>,
            your right ring and pinky reaching up. Hold shift with the <b>other</b> hand: here the left pinky.</p>
            <p>Square brackets <kbd>[ ]</kbd> sit right of <kbd>P</kbd> (right pinky); with shift they're curly <kbd>{ }</kbd>.</p>`,
          task: 'Type the brackets.', ...drill('() () [] [] {} {} (1) [2] {3}') },
        { say: '<p>Now in real code: a JavaScript call, a list, and a block.</p>', task: 'Type them.', ...drill('tone(440, 1)\nlet steps = [0, 3, 7, 10]\nif (on) { note(60) }') },
        { say: '<p>Uxntal and Forth use round brackets for comments; C and JavaScript put whole blocks in curly ones.</p>',
          task: 'Type it.', ...drill('( a comment in Uxntal )\n: square ( n -- n*n ) dup * ;\nfor (int i = 0; i < 4; i++) { x[i] = 0; }', 85) },
      ],
    },
    {
      id: 'punctuation', title: 'punctuation of code', minutes: 8, bench: 'drill', blurb: '; : , . = " \' and the arrows',
      steps: [
        { say: `<p><kbd>;</kbd> is home for your right pinky (shift makes <kbd>:</kbd>). <kbd>'</kbd> is one to its right (shift: <kbd>"</kbd>).
            <kbd>=</kbd> is up at the end of the number row, right pinky. <kbd>,</kbd> and <kbd>.</kbd> are the right middle and ring, curled down.</p>`,
          task: 'Type the punctuation.', ...drill('; ; : : , , . . = = \' \' " "') },
        { say: '<p>C ends every statement with a semicolon. <code>==</code> asks "equal?", <code>=</code> means "becomes".</p>',
          task: 'Type the lines.', ...drill('int x = 4;\nfloat y = x * 0.5f;\nif (x == 4) printf("yes\\n");', 88) },
        { say: '<p>Arrows: <code>-&gt;</code> is a Sleepcousonique cord, <code>=&gt;</code> a JavaScript arrow function.</p>',
          task: 'Type them.', ...drill('voice -> out\nfader1 -> voice.pitch\nsound(n => Math.sin(n * 0.05))', 88) },
      ],
    },
    {
      id: 'symbols', title: 'the number row', minutes: 9, bench: 'drill', blurb: '# $ % & * | ~ ` @ and the numbers themselves',
      steps: [
        { say: `<p>The number row is the longest reach. Left hand: <kbd>1 2 3 4 5</kbd> (shift: <kbd>! @ # $ %</kbd>); right hand:
            <kbd>6 7 8 9 0</kbd> (shift: <kbd>^ &amp; * ( )</kbd>). Reach from home and come back each time.</p>`,
          task: 'Type the numbers.', ...drill('1 2 3 4 5 6 7 8 9 0 10 48000 440 1333') },
        { say: '<p>Uxntal is made of these: <code>#</code> before a number, <code>|</code> to place code, <code>@</code> for a label.</p>',
          task: 'Type the Uxntal.', ...drill('|0100 @on-reset\n#18 DEO\n#2a #18 DEO BRK', 85) },
        { say: '<p>Bytebeat is all symbols: shifts <code>&gt;&gt;</code>, and <code>&amp;</code>, or <code>|</code>.</p>',
          task: 'Type the formula.', ...drill('t * (t >> 5 | t >> 8) & 255', 85) },
      ],
    },
    {
      id: 'esolang', title: 'esolang glyphs', minutes: 9, bench: 'drill', blurb: 'Orca, Teletype and Forth, the way they\'re written',
      steps: [
        { say: '<p>Orca is single letters and numbers on a grid; Teletype is words in prefix order; Forth is words and numbers with spaces.</p>',
          task: 'Type the Orca row.', ...drill('D4 .... *:03C. ..R8') },
        { say: '<p>Teletype: the command first, then what it acts on.</p>', task: 'Type the Teletype script.', ...drill('CV 1 N 7\nTR.P 1\nX ADD X 1\nEVERY 4: TR.P 2', 88) },
        { say: '<p>Forth and pebble, from your esolang guide.</p>', task: 'Type the pebble lines.', ...drill('require pebble.fs\nlist: bass 0 3 5 7 ;\n: kick 4 every if 36 note then ;', 85) },
      ],
    },
    {
      id: 'editor', title: 'let the editor type', minutes: 8, bench: 'text', blurb: 'completion, snippets, ⌘/ ⌘D ⌥↑↓: fewer keys for the same code',
      steps: [
        { say: `<p>The fastest key is the one you don't press. Every editor in Wirewood helps:</p><ul>
            <li>type <code>(</code> and the <code>)</code> appears; type the <code>)</code> anyway and it steps over it</li>
            <li><kbd>⌘D</kbd> duplicates the line you're on</li></ul>`,
          task: 'Put the cursor on the line, press <kbd>⌘D</kbd> three times, then change the start times to 0.25, 0.5 and 0.75.',
          code: 'tone(220, 0.2, 0)\n', lang: 'js',
          check: r => { const l = (r.code || '').split('\n').filter(x => /tone\(/.test(x)); return l.length >= 4 && new Set(l).size >= 4 ? true : 'Four tone lines, each with its own start time.'; },
          solution: 'tone(220, 0.2, 0)\ntone(220, 0.2, 0.25)\ntone(220, 0.2, 0.5)\ntone(220, 0.2, 0.75)\n' },
        { say: '<p><kbd>⌘/</kbd> turns the lines you\'re on into comments (or back): the quickest way to silence a line without losing it.</p>',
          task: 'Comment out the second line with <kbd>⌘/</kbd>.', code: 'tone(220, 0.2, 0)\ntone(330, 0.2, 0.25)\ntone(440, 0.2, 0.5)\n', lang: 'js',
          check: r => { const l = (r.code || '').split('\n'); return /^\s*\/\//.test(l[1] || '') && !/^\s*\/\//.test(l[0]) ? true : 'Only line 2 should start with //.'; },
          solution: 'tone(220, 0.2, 0)\n// tone(330, 0.2, 0.25)\ntone(440, 0.2, 0.5)\n' },
        { say: `<p>Start a word and a list pops up: <kbd>tab</kbd> takes the lit one, <kbd>↑</kbd> <kbd>↓</kbd> choose, <kbd>esc</kbd> closes it.
            Some words are <b>shapes</b> (↯): type <code>for</code>, press <kbd>tab</kbd>, and a whole loop appears with the cursor where the number goes.</p>`,
          task: 'On the empty line, type <code>for</code> + <kbd>tab</kbd>, type 4, then inside the loop type <code>Math.ra</code> + <kbd>tab</kbd> and finish <code>print(Math.random())</code>.',
          code: '\n', lang: 'js',
          check: r => /for\s*\(let i = 0; i < \d+; i\+\+\)/.test(r.code || '') && /Math\.random\(\)/.test(r.code || '') ? true : 'A for loop with Math.random() inside it.',
          solution: 'for (let i = 0; i < 4; i++) {\n  print(Math.random())\n}\n' },
        { say: '<p><kbd>⌥↑</kbd> and <kbd>⌥↓</kbd> move the line you\'re on (or all the selected lines) up and down.</p>',
          task: 'Put these in order (1, 2, 3) by moving lines, without retyping.', code: '// 2\n// 3\n// 1\n', lang: 'js',
          check: r => (r.code || '').trim() === '// 1\n// 2\n// 3' ? true : 'From top to bottom: // 1, // 2, // 3.',
          solution: '// 1\n// 2\n// 3\n' },
      ],
      outro: 'Shortcuts work in every editor in Wirewood, in every module.',
    },
    ...deepLessons,
  ],

  puzzles: [
    { id: 'keys-brackets', title: 'bracket sprint', bench: 'drill', say: '<p>Brackets inside brackets: keep count as you go.</p>', task: 'Type it with at least 90% right.',
      ...drill('sound(n => Math.sin(n * (440 / 48000) * 2 * Math.PI))', 90) },
    { id: 'keys-c', title: 'a C line', bench: 'drill', say: '<p>A line of the SP-1\'s kind of code.</p>', task: 'Type it with at least 90% right.',
      ...drill('for (int i = 0; i < 96; i++) out[i] = sinf(phase += step);', 90) },
    { id: 'keys-tal', title: 'Uxntal hello', bench: 'drill', say: '<p>A whole Uxntal program that prints one character.</p>', task: 'Type it with at least 90% right.',
      ...drill('|0100 #68 #18 DEO #0a #18 DEO BRK', 90) },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'a perfect run scores 100%', run: async ww => {
      const el = document.createElement('div'); const b = drillBench(el, ww, {});
      b.load('ab (c)'); const r = await b.run('ab (c)');
      return r.done && r.accuracy === 100 ? true : JSON.stringify(r);
    } },
    ...deepTests,
  ],
};
