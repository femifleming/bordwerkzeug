// stack: Forth, and pebble, a music language grown from it.
//
// Lessons 1-6 run on my own little Forth (forth.js), right in the app, with a big stack you can
// watch and step through. Lessons 7-9 move to the real thing: gforth on your Mac, with the esolang
// guide's pebble.fs, rendering WAV files you hear in the app. Lessons 10-15 are the deep chapter
// (lessons-deep.js): memory, defining words, the return stack, compiling words, fixed-point sound,
// and a Forth core the learner writes in JavaScript.
import { rx } from '../../core/rx.js';
import { forthBench, gforthBench } from './bench.js';
import { tokenize, BUILTINS } from './forth.js';
import { euclid, ticksOf } from './gforth.js';
import { deepBench, coreBench } from './bench-deep.js';
import { deepLessons, deepPuzzles } from './lessons-deep.js';
import { runStep } from './corevm.js';

// ------------------------------------------------------------------ little helpers for checks
const words = code => tokenize(code || '').map(t => t.text.toLowerCase());
const uses = (r, w) => words(r.code).includes(w);
const notes = r => (r.events || []).filter(e => e.kind === 'note').map(e => e.midi);
const drums = r => (r.events || []).filter(e => ['kick', 'snare', 'hat'].includes(e.kind));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const failed = r => r.ok === false ? 'It stopped with an error: read the red line, fix that first.' : null;
const gfFailed = r => r.ok === false ? (r.error ? 'gforth stopped: ' + r.error : 'gforth stopped with an error.') : null;

/** a little picture of stacks for the lesson text: pic([[3, 4], '3 4'], [[7], '+']) */
const pic = (...stacks) => `<div class="stack-pic">${stacks.map(([cells, label]) =>
  `<span><em>${label}</em>${cells.map(c => `<i>${c}</i>`).join('')}</span>`).join('')}</div>`;

const SONG = `require pebble.fs

110 bpm !   64 ticks !

list: scale  0 3 5 7 10 ;                 \\ minor pentatonic, as intervals
: deg ( n -- interval )  scale swap at ;  \\ pick a scale degree

: bass     3 8 e     if  48  t 8 /      deg +  note  then ;  \\ 3 hits in 8
: melody   2 every   if  60  t 3 * 5 mod deg +  note  then ;  \\ wanders by 3s
: sparkle  7 random 0= if  72  5 random   deg +  note  then ;  \\ 1-in-7 chance

' bass voice   ' melody voice   ' sparkle voice

play  s" out.wav" render
`;

const NIB = `\\ nib.fs reads two names from the command line: the program, and the WAV to write.
\\ Here there is no command line, so we make our own next-arg BEFORE nib.fs is loaded.
\\ nib.fs's words are compiled after ours, so they use ours. That's Forth.
variable #args
: next-arg ( -- addr u )
    1 #args +!  #args @ case
      1 of  s" arp.nib"  endof
      2 of  s" out.wav"  endof
      >r 0 0 r>
    endcase ;

require nib.fs
`;

// colours for the editor: Forth, with this track's sound words and pebble's words
const FORTH_WORDS = [...new Set([...BUILTINS, 'require', 'pebble.fs', 'list:', 'at', 'len', 'voice', 'every', 'e', 't', 'play', 'render', '.events',
  'bpm', 'ticks', 'random', 'note', 'rest', 'beat', 'tone', 'kick', 'snare', 'hat', 'parse-name', 'compare', 'execute', 'case', 'of', 'endof', 'endcase', 'r>', '>r',
  'r@', 'does>', 'immediate', 'postpone', 'literal', 'defer', 'is', '*/', '/mod', 'c@', 'c!', 'c,', 'erase', 'latest', 'see', 'unloop', 'lshift', 'rshift'])];
const W = list => rx(`(?<=\\s|^)(?:${list.map(w => w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|')})(?=\\s|$)`, 'i');
const forthRules = [
  [rx(String.raw`(?<=\s|^)\\(?=\s|$).*`), 'c'], [rx(String.raw`(?<=\s|^)\( [^)]*\)`), 'c'], [rx(String.raw`(?<=\s|^)(?:\.|s|\.\()" [^"]*"`, 'i'), 's'], [rx(String.raw`(?<=\s|^)\.\( [^)]*\)`), 's'],
  [rx(String.raw`(?<=\s|^): \S+`), 'f'], [rx(String.raw`(?<=\s|^);(?=\s|$)`), 'f'], [rx(String.raw`(?<=\s|^)'(?=\s)`), 'm'],
  [rx(String.raw`(?<=\s|^)-?\d+(?=\s|$)`), 'n'],
  [W(['if', 'else', 'then', 'do', '?do', 'loop', '+loop', 'begin', 'until', 'while', 'repeat', 'again', 'i', 'j', 'leave', 'exit', 'recurse', 'case', 'of', 'endof', 'endcase', 'does>', 'immediate', 'postpone', 'unloop']), 'k'],
  [W(['dup', 'drop', 'swap', 'over', 'rot', '-rot', 'nip', 'tuck', '2dup', '2drop', '2swap', '2over', '?dup', 'pick', 'depth', '>r', 'r>', 'r@']), 'v'],
  [W(['variable', 'constant', 'create', 'allot', ',', 'cells', 'cell+', 'here', '@', '!', '+!', 'require', 'list:', 'c@', 'c!', 'c,', 'erase', 'defer', 'is', 'literal', 'execute']), 'm'],
  [W(['note', 'rest', 'beat', 'tone', 'kick', 'snare', 'hat', 'every', 'e', 'voice', 'play', 'render', 't', 'at', 'len', 'bpm', 'ticks', '.events', 'random']), 'f'],
];

export default {
  id: 'stack', name: 'stack', tagline: 'Forth, and pebble: a music language', glyph: '[ ]', color: '#8fc7a0', ink: '#0f1f14', order: 3, hp: 8,
  lang: 'forth',
  css: 'tracks/stack/style.css',
  about: `<p>Forth is a language with almost no grammar. You write <b>words</b> separated by spaces.
    A number goes on top of a pile called <b>the stack</b>; every other word takes things off the
    pile, does something, and puts results back. That's all of it.</p>
    <p>Because there's so little to it, you can grow your own language out of Forth just by adding
    words. That's what <b>pebble</b> is, from your esolang guide: a music language that is nothing but
    Forth words. We start with a little Forth in the app (you can watch the stack move, word by word,
    and it makes sound), then move to the real gforth on your Mac, render WAV files with pebble, and
    finally open pebble.fs and add words of your own.</p>`,
  languages: { forth: { rules: forthRules, words: FORTH_WORDS, comment: '\\', pairs: '()', word: /[^\s]/, balance: false,
    snippets: { def: ': $ ( -- )\n  ;', loop: '$ 0 do\n  i \nloop', ifelse: 'if\n  $\nelse\n  \nthen', voice: ': $  4 every if 48 note then ;', peb: 'require pebble.fs\n120 bpm !  16 ticks !\n$\nplay  s" out.wav" render' } } },
  benches: { forth: forthBench, gforth: gforthBench, deep: deepBench, core: coreBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'pile', title: 'a pile of numbers', minutes: 10, bench: 'forth', lang: 'forth',
      blurb: 'the stack, and words that add things up',
      steps: [
        {
          say: `<p>Forth was made around 1970 by Chuck Moore to steer radio telescopes, and it still lives
            inside tiny chips today. A Forth program is just <b>words separated by spaces</b>.</p>
            <p>When Forth reads a number, it puts it on top of <b>the stack</b>: a pile, like a stack of
            plates. The last thing you put on is the first thing you can take off.</p>
            ${pic([[3], '3'], [[3, 4], '3 4'])}
            <p>On the right is the stack. Each number becomes a cell that drops in.</p>`,
          task: `Press <i>▶ run</i> (or ⌘↩) and watch 3, then 4, land on the stack.`,
          code: `3 4\n`,
          check: r => failed(r) || ((r.stack || []).length >= 2 ? true : 'Put two numbers on the stack: 3 4'),
          solution: `3 4\n`,
        },
        {
          say: `<p>Now a word that isn't a number. <code>+</code> takes the top two numbers off the stack,
            adds them, and puts the answer back:</p>
            ${pic([[3, 4], '3 4'], [[7], '+'])}
            <p><code>.</code> (a full stop, said "dot") takes the top number off and <b>prints</b> it.</p>
            <pre>3 4 + .</pre>`,
          task: `Add 3 and 4 and print the answer.`,
          code: `3 4\n`,
          check: r => failed(r) || (/(^|\s)7(\s|$)/.test(r.out) ? true : 'Add + and then . after the 3 4, so the 7 gets printed.'),
          hints: ['Write it all on one line: <code>3 4 + .</code>'],
          solution: `3 4 + .\n`,
        },
        {
          say: `<p>Notice the <code>+</code> comes <i>after</i> the numbers. That's called <b>postfix</b>:
            first you gather what you need, then you say what to do with it. It means Forth never needs
            brackets. Where school maths writes (2 + 3) × 4, Forth writes:</p>
            <pre>2 3 + 4 *</pre>
            <p>Read it as: 2, 3, add them (5), 4, multiply (20). <code>*</code> multiplies,
            <code>-</code> subtracts, <code>/</code> divides (whole numbers only: <code>7 2 /</code> is 3).</p>`,
          task: `Work out (2 + 3) × 4 and print it.`,
          code: `\\ (2 + 3) * 4\n`,
          check: r => failed(r) || (/(^|\s)20(\s|$)/.test(r.out) && uses(r, '*') ? true : 'Gather 2 and 3, add, then 4, multiply, then print with .'),
          hints: ['A <code>\\</code> with a space after it starts a comment: Forth ignores the rest of the line, like <code>&lt;!-- --&gt;</code>.', '<code>2 3 + 4 * .</code>'],
          solution: `\\ (2 + 3) * 4\n2 3 + 4 * .\n`,
        },
        {
          say: `<p>Order matters for <code>-</code> and <code>/</code>: they work on the number <i>under</i>
            the top, by the top one.</p>`,
          quiz: { q: `What does <code>10 2 - .</code> print?`, options: ['8', '-8', '12'], answer: 0,
            why: 'Yes: 10 goes on, 2 goes on top, and - does "the one underneath minus the top": 10 - 2.',
            wrong: { 1: 'That would be 2 - 10. Forth reads them in the order you wrote them: 10 then 2.', 2: '- subtracts.' } },
        },
        {
          say: `<p><code>.s</code> ("dot-s") shows the whole stack without taking anything off. The
            <code>&lt;3&gt;</code> at the front says how many things are on it.</p>
            <p>Under the stack there are buttons: <b>step ▶</b> runs one word at a time, so you can see
            exactly what each word does. The highlighted word is the one that just ran, and under it
            is what it does to the stack, written the Forth way: <code>( before -- after )</code>.</p>`,
          task: `Run this, then press <i>⏮</i> and walk through it with <i>step ▶</i>.`,
          code: `1 2 3 .s cr\n+ .s cr\n+ .s\n`,
          check: r => failed(r) || (/<3> 1 2 3/.test(r.out) && /<1> 6/.test(r.out) ? true : 'Keep the three .s words so you can see the stack shrink: <3>, then <2>, then <1>.'),
          solution: `1 2 3 .s cr\n+ .s cr\n+ .s\n`,
        },
        {
          say: `<p>What if a word wants more than the stack has? Forth stops and says so: a
            <b>stack underflow</b>. It's the most common Forth mistake, and the bench tells you which
            word and which line.</p>`,
          task: `Break it on purpose: run <code>5 +</code> and read what it says.`,
          code: `5 +\n`,
          check: r => r.ok === false && /needs 2/.test(r.error || '') ? true : 'Make + run with only one number on the stack.',
          solution: `5 +\n`,
        },
      ],
      outro: `Numbers go on the stack; words take them off and put results back. That's all of Forth's grammar.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'juggle', title: 'juggling', minutes: 12, bench: 'forth', lang: 'forth',
      blurb: 'dup, drop, swap, over, rot: words that only move the stack',
      steps: [
        {
          say: `<p>Some words don't calculate anything: they just rearrange the stack. The first is
            <code>dup</code> (duplicate): it copies the top.</p>
            ${pic([[9], '9'], [[9, 9], 'dup'], [[81], '*'])}
            <p>So <code>dup *</code> multiplies a number by itself: it squares it.</p>`,
          task: `Square 9 with <code>dup</code> and print it.`,
          code: `9\n`,
          check: r => failed(r) || (/(^|\s)81(\s|$)/.test(r.out) && uses(r, 'dup') ? true : 'Use dup to copy the 9, then * and .'),
          solution: `9 dup * .\n`,
        },
        {
          say: `<p><code>swap</code> swaps the top two. <code>drop</code> throws the top one away.</p>
            ${pic([[2, 10], '2 10'], [[10, 2], 'swap'], [[8], '-'])}
            <p>Handy when the numbers arrive in the wrong order for <code>-</code> or <code>/</code>.</p>`,
          task: `The numbers come as <code>2 10</code>. Without retyping them, print 10 minus 2 (8).`,
          code: `2 10\n`,
          check: r => failed(r) || (/(^|\s)8(\s|$)/.test(r.out) && uses(r, 'swap') && words(r.code).filter(w => /^-?\d+$/.test(w)).length === 2 ? true : 'Leave 2 10 as it is (no new numbers), then swap, subtract and print.'),
          hints: ['<code>2 10 swap - .</code>'],
          solution: `2 10\nswap - .\n`,
        },
        {
          say: `<p>Two more:</p>
            <ul><li><code>over</code> <code>( a b -- a b a )</code> copies the second one up to the top.</li>
            <li><code>rot</code> <code>( a b c -- b c a )</code> pulls the third one up, so the three rotate.</li></ul>
            ${pic([[1, 2, 3], '1 2 3'], [[2, 3, 1], 'rot'])}
            <p>Watch the cells: with <code>rot</code> nothing new is made, the same three cells move.</p>`,
          task: `Starting from <code>1 2 3</code>, leave <code>2 3 1</code> on the stack using one word.`,
          code: `1 2 3\n`,
          check: r => failed(r) || (same(r.stack, [2, 3, 1]) ? true : 'The stack should end as 2 3 1 (the bench shows it at the bottom of the console).'),
          solution: `1 2 3\nrot\n`,
        },
        {
          say: `<p>Picture it before you run it: that's the knack of Forth.</p>`,
          quiz: { q: `After <code>4 5 over</code>, what's on the stack (bottom to top)?`, options: ['4 5 4', '4 5 5', '5 4 5'], answer: 0,
            why: 'Yes: over copies the second item (4) to the top.', wrong: { 1: 'That would be dup.', 2: 'That would be tuck ( a b -- b a b ).' } },
        },
        {
          say: `<p>You can chain these. Each word only sees the top of the stack, so think one word at a
            time, and use <b>step ▶</b> when you get lost.</p>`,
          task: `From <code>7 8 9</code>, leave just <code>7 9</code>, using only stack words (no new numbers).`,
          code: `7 8 9\n`,
          check: r => failed(r) || (same(r.stack, [7, 9]) ? (words(r.code).filter(w => /^-?\d+$/.test(w)).length === 3 ? true : 'No new numbers: only stack words after 7 8 9.') : 'End with 7 9 on the stack. What has to happen to the 8?'),
          hints: ['Get the 8 to the top first.', '<code>swap drop</code>'],
          solution: `7 8 9\nswap drop\n`,
        },
      ],
      outro: `dup, drop, swap, over, rot: five words, and you can put anything anywhere. Forth programmers call this stack juggling.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'noise', title: 'making noise', minutes: 10, bench: 'forth', lang: 'forth',
      blurb: 'note, rest, beat and drums: words that play',
      steps: [
        {
          say: `<p>This Forth has a few words of mine for sound. <code>note ( midi -- )</code> takes a
            <b>MIDI note number</b> off the stack and plays it. 60 is middle C; each number up is one
            semitone (one piano key, black or white); 12 up is an octave.</p>
            <pre>60 note 64 note 67 note</pre>
            <p>Every sound word moves time on by one <b>step</b> (a quarter of a second, to start).</p>`,
          task: `Run it. Then change the numbers and make a little tune.`,
          code: `60 note 64 note 67 note 72 note\n`,
          check: r => failed(r) || (notes(r).length >= 1 ? true : 'Put a number on the stack, then note.'),
          solution: `60 note 64 note 67 note 72 note\n`,
        },
        {
          say: `<p><code>rest</code> is a step of silence. <code>beat ( ms -- )</code> sets how long a step
            lasts, in milliseconds: <code>150 beat</code> is quick, <code>400 beat</code> is slow.</p>
            <pre>180 beat\n60 note 62 note 63 note rest\n67 note rest 63 note 62 note</pre>`,
          task: `Make a melody of at least five notes, with at least one rest in it.`,
          code: `180 beat\n`,
          check: r => failed(r) || (notes(r).length >= 5 && uses(r, 'rest') ? true : 'At least five notes, and a rest somewhere.'),
          solution: `180 beat\n60 note 62 note 63 note rest\n67 note rest 63 note 62 note\n`,
        },
        {
          say: `<p>Notes are numbers, so the stack words work on them. Keep a copy with <code>dup</code>, and
            do sums on the copy:</p>
            <pre>60 dup note 7 + note</pre>
            <p>plays 60, then 67: a fifth above. The 60 was played, but its copy stayed for the <code>+</code>.</p>`,
          task: `Play 60, then the octave above it, by doing a sum on a copy (dup and +).`,
          code: `60\n`,
          check: r => failed(r) || (notes(r).includes(60) && notes(r).includes(72) && uses(r, 'dup') && uses(r, '+') ? true : 'Play 60, then 60 + 12, using dup to keep a copy and + to add.'),
          hints: ['An octave is 12 semitones.', '<code>60 dup note 12 + note</code>'],
          solution: `60 dup note 12 + note\n`,
        },
        {
          say: `<p>And drums: <code>kick</code>, <code>snare</code>, <code>hat</code>. Each takes a step too.</p>
            <pre>150 beat\nkick hat snare hat</pre>`,
          task: `Play a beat of at least 8 drum hits, with kicks and snares in it.`,
          code: `150 beat\nkick hat snare hat\n`,
          check: r => failed(r) || (drums(r).length >= 8 && drums(r).some(d => d.kind === 'kick') && drums(r).some(d => d.kind === 'snare') ? true : 'At least 8 drum words, including kick and snare.'),
          solution: `150 beat\nkick hat snare hat\nkick kick snare hat\n`,
        },
        {
          say: `<p>Remember: <code>note</code> always plays whatever is on <i>top</i>.</p>`,
          quiz: { q: `<code>62 dup 5 + note note</code> plays which notes, in order?`, options: ['67, then 62', '62, then 67', '62, then 62'], answer: 0,
            why: 'Yes: after dup and 5 +, the stack is 62 67. The first note takes the top (67), the second takes the 62 under it.' },
        },
      ],
      outro: `Numbers in, sound out. The stack is now a musical instrument: dup is "again", + is "transpose".`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'words', title: 'your own words', minutes: 12, bench: 'forth', lang: 'forth',
      blurb: ': name ... ; adds a word to the dictionary',
      steps: [
        {
          say: `<p>Here is the heart of Forth. A colon makes a new word:</p>
            <pre>: square ( n -- n*n )  dup * ;</pre>
            <p><code>:</code> starts it, <code>square</code> is its name, then the words it does, and
            <code>;</code> ends it. The <code>( n -- n*n )</code> is a comment saying what it does to the
            stack (Forth skips anything in round brackets). It's like writing a CSS class once and using
            it everywhere.</p>
            <p>Forth keeps all its words in a <b>dictionary</b>. Yours go in next to <code>dup</code> and
            <code>+</code>, as equals. "your words" on the right lists them.</p>`,
          task: `Define <code>square</code>, then use it: <code>7 square .</code>`,
          code: `: square ( n -- n*n )  dup * ;\n`,
          check: r => failed(r) || (r.try && same(r.try('5 square'), [25]) ? (/(^|\s)49(\s|$)/.test(r.out) ? true : 'Now use it: 7 square .') : 'Keep the line that defines square: : square dup * ;'),
          solution: `: square ( n -- n*n )  dup * ;\n7 square .\n`,
        },
        {
          say: `<p>Words can play music. A major chord is a root, the note 4 above it and the note 7 above:</p>
            <pre>: major ( root -- )  dup note  dup 4 + note  7 + note ;\n60 major 65 major 67 major 60 major</pre>
            <p>A minor chord is the same, with 3 instead of 4.</p>`,
          task: `Add a word <code>minor</code> that plays root, root + 3, root + 7, and use it.`,
          code: `200 beat\n: major ( root -- )  dup note  dup 4 + note  7 + note ;\n60 major 65 major 67 major 60 major\n`,
          check: r => {
            if (failed(r)) return failed(r);
            if (!(r.words || []).includes('minor')) return 'Make a word called minor with : minor ... ;';
            const m = r.again('60 minor').events.map(e => Math.round(e.midi));
            return same(m, [60, 63, 67]) ? true : `60 minor played ${m.join(' ') || 'nothing'}; it should play 60 63 67.`;
          },
          hints: ['Copy the major line and change the name and the 4.'],
          solution: `200 beat\n: major ( root -- )  dup note  dup 4 + note  7 + note ;\n: minor ( root -- )  dup note  dup 3 + note  7 + note ;\n57 minor 65 major 60 major 64 minor\n`,
        },
        {
          say: `<p>Words can use your other words. Build small, then bigger:</p>
            <pre>: verse   57 minor 65 major ;\n: chorus  60 major 67 major ;\n: song    verse verse chorus ;\nsong</pre>
            <p>This is how all Forth programs are made: a pile of small words, each a line long, until the
            last word is the whole program.</p>`,
          task: `Make a word built from at least one of your other words, and run it.`,
          code: `200 beat\n: major ( root -- )  dup note  dup 4 + note  7 + note ;\n: minor ( root -- )  dup note  dup 3 + note  7 + note ;\n`,
          check: r => {
            if (failed(r)) return failed(r);
            const mine = r.words || [];
            const built = mine.some(n => r.defs[n] && r.defs[n].kind === 'word' && words(r.defs[n].src).slice(2).some(w => w !== n && mine.includes(w)));
            return built && notes(r).length >= 6 ? true : built ? 'Now run it, so it plays.' : 'Make a new word whose insides use major or minor (or another word of yours).';
          },
          solution: `200 beat\n: major ( root -- )  dup note  dup 4 + note  7 + note ;\n: minor ( root -- )  dup note  dup 3 + note  7 + note ;\n: verse   57 minor 65 major ;\n: chorus  60 major 67 major ;\n: song    verse verse chorus ;\nsong\n`,
        },
        {
          say: `<p>The stack comment is a promise about what a word takes and leaves.</p>`,
          quiz: { q: `Which stack comment fits <code>: double 2 * ;</code>?`, options: ['( n -- n*2 )', '( -- n*2 )', '( n 2 -- n )'], answer: 0,
            why: 'Yes: it takes one number and leaves one, twice as big. The 2 is inside the word, so you don\'t give it.' },
        },
      ],
      outro: `You can add words to the language. Everything after this, pebble included, is that one idea.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'decide', title: 'yes and no', minutes: 10, bench: 'forth', lang: 'forth',
      blurb: 'comparisons, true and false, if else then',
      steps: [
        {
          say: `<p><code>&gt;</code> <code>&lt;</code> and <code>=</code> compare the top two numbers and
            leave a <b>flag</b>: <code>-1</code> for true, <code>0</code> for false. (-1 is a number with
            every bit switched on, which is why Forth chose it.)</p>
            <pre>5 3 &gt; .    \\ prints -1: yes, 5 is more than 3\n5 5 = .    \\ -1\n2 9 &gt; .    \\ 0</pre>
            <p><code>0=</code> asks "is it zero?".</p>`,
          task: `Ask Forth whether 7 is more than 10, and print the answer.`,
          code: `\\ is 7 more than 10?\n`,
          check: r => failed(r) || (uses(r, '>') && /(^|\s)0(\s|$)/.test(r.out) ? true : 'Put 7 and 10 on the stack, then > and .'),
          solution: `\\ is 7 more than 10?\n7 10 > .\n`,
        },
        {
          say: `<p><code>if</code> takes a flag. If it's true, the words after it run; if not, Forth skips
            to <code>else</code> (when there is one). <code>then</code> marks the end, where both roads
            meet again. (Forth's <code>then</code> means "and then carry on".)</p>
            <pre>: high? ( n -- )  64 &gt; if ." high " else ." low " then ;</pre>
            <p><code>." text"</code> prints text (the space after <code>."</code> is needed).</p>
            <p>One Forth rule: <code>if</code>, loops and the like only work <b>inside a word</b>.</p>`,
          task: `Run it as it is, then check 50 as well (it should say low).`,
          code: `: high? ( n -- )  64 > if ." high " else ." low " then ;\n70 high?\n`,
          check: r => failed(r) || (/high/.test(r.out) && /low/.test(r.out) ? true : 'Add 50 high? so you see both answers.'),
          solution: `: high? ( n -- )  64 > if ." high " else ." low " then ;\n70 high?\n50 high?\n`,
        },
        {
          say: `<p>Decisions make music less predictable. This word plays a note only if it's even, and
            rests otherwise:</p>
            <pre>: even ( n -- )  dup 2 mod 0= if note else drop rest then ;</pre>
            <p><code>mod</code> gives the remainder of a division (<code>7 2 mod</code> is 1). Look at
            <code>drop</code> in the else part: the note is still on the stack there, and nothing will use
            it, so we throw it away. Keep the stack tidy in every branch.</p>`,
          task: `Write <code>maybe ( n -- )</code>: it plays the note if it's above 60, otherwise it plays a kick instead.`,
          code: `: even ( n -- )  dup 2 mod 0= if note else drop rest then ;\n60 even 61 even 62 even\n\n: maybe ( n -- )\n  ;\n`,
          check: r => {
            if (failed(r)) return failed(r);
            if (!(r.words || []).includes('maybe')) return 'Keep the word maybe.';
            const x = r.again('72 maybe 50 maybe');
            if (!x.ok) return '72 maybe 50 maybe stopped: ' + x.error;
            const k = x.events.map(e => e.kind === 'note' ? Math.round(e.midi) : e.kind).join(' ');
            if (k !== '72 kick') return `72 maybe 50 maybe played: ${k || 'nothing'}. It should play note 72, then a kick.`;
            return x.stack.length ? 'It works, but leaves something on the stack: drop the number in the else part.' : true;
          },
          hints: ['Start like even: <code>dup 60 &gt; if</code> ...', 'In the else part, drop the number, then kick.'],
          solution: `: even ( n -- )  dup 2 mod 0= if note else drop rest then ;\n60 even 61 even 62 even\n\n: maybe ( n -- )\n  dup 60 > if note else drop kick then ;\n72 maybe 50 maybe 67 maybe\n`,
        },
        {
          say: `<p>The words read oddly at first, and then they don't.</p>`,
          quiz: { q: `In <code>flag if A else B then C</code>, when the flag is false, what runs?`, options: ['B, then C', 'A, then C', 'only B'], answer: 0,
            why: 'Yes: false skips to else, runs B, and after then both roads carry on with C.' },
        },
      ],
      outro: `Flags and if: now your words can choose. Rhythm generators are mostly this.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'loops', title: 'again and again', minutes: 14, bench: 'forth', lang: 'forth',
      blurb: 'do loop, begin until, variables, and a list in memory',
      steps: [
        {
          say: `<p><code>do ... loop</code> repeats. It takes two numbers: where to stop, then where to start.
            Inside, <code>i</code> is the count.</p>
            <pre>: count  5 0 do  i .  loop ;\ncount     \\ prints 0 1 2 3 4</pre>
            <p>It stops <i>before</i> the limit: 5 0 counts 0 to 4. (Like most of programming, it starts at 0.)</p>`,
          task: `Change <code>count</code> so it prints 1 to 8.`,
          code: `: count  5 0 do  i .  loop ;\ncount\n`,
          check: r => failed(r) || (r.out.trim() === '1 2 3 4 5 6 7 8' ? true : 'It should print exactly 1 2 3 4 5 6 7 8. Which two numbers before do say where it stops and starts?'),
          hints: ['Start at 1, and stop before 9.'],
          solution: `: count  9 1 do  i .  loop ;\ncount\n`,
        },
        {
          say: `<p>Use <code>i</code> to make notes. Here the count climbs two semitones at a time:</p>
            <pre>: run  8 0 do  60 i 2 * + note  loop ;</pre>
            <p>Step through it: watch <code>i</code> appear on the stack each time round.</p>`,
          task: `Make a loop that plays a rising run of at least 8 notes.`,
          code: `150 beat\n: run  8 0 do  60 i 2 * + note  loop ;\n`,
          check: r => {
            if (failed(r)) return failed(r);
            const n = notes(r);
            return n.length >= 8 && n.every((x, k) => !k || x > n[k - 1]) && uses(r, 'do') ? true : n.length < 8 ? 'Run the word (write run on its own line), so 8 notes play.' : 'Each note should be higher than the one before.';
          },
          solution: `150 beat\n: run  8 0 do  60 i 2 * + note  loop ;\nrun\n`,
        },
        {
          say: `<p>A drum machine is a loop with decisions. Sixteen steps; on every fourth one, a kick:</p>
            <pre>: bar  16 0 do\n    i 4 mod 0= if kick else hat then\n  loop ;</pre>
            <p><code>i 4 mod 0=</code> is true when the count divides by 4: steps 0, 4, 8, 12. Four on
            the floor.</p>`,
          task: `Make <code>bar</code> play 16 steps: a kick every 4, a snare on steps 4 and 12, hats on the rest.`,
          code: `120 beat\n: bar  16 0 do\n    i 4 mod 0= if kick else hat then\n  loop ;\nbar\n`,
          check: r => {
            if (failed(r)) return failed(r);
            const d = drums(r).slice(0, 16).map(e => e.kind);
            if (d.length < 16) return 'Play 16 steps (run bar).';
            const k = d.map((x, i) => [x, i]);
            const ok = k.every(([x, i]) => i === 4 || i === 12 ? x === 'snare' : i % 4 === 0 ? x === 'kick' : x === 'hat');
            return ok ? true : `Your 16 steps: ${d.map(x => x[0]).join('')}. Wanted: kh hh s hhh kh hh s hhh (k on 0 and 8, s on 4 and 12, h the rest).`;
          },
          hints: ['Check for 4 and 12 first: <code>i 4 = i 12 = or if snare else ...</code>', 'The else part can hold the whole kick/hat if: ifs can sit inside ifs.'],
          solution: `120 beat\n: bar  16 0 do\n    i 4 = i 12 = or if snare else\n    i 4 mod 0= if kick else hat then then\n  loop ;\nbar\n`,
        },
        {
          say: `<p><code>begin ... until</code> repeats until a flag is true. It's for "keep going until
            something happens", when you don't know the count:</p>
            <pre>: fall ( n -- )  begin dup note 3 - dup 48 &lt; until drop ;</pre>
            <p>Each time round, <code>until</code> takes a flag: false goes back to <code>begin</code>,
            true carries on.</p>`,
          task: `Run <code>84 fall</code>, then step through and watch the number shrink.`,
          code: `150 beat\n: fall ( n -- )  begin dup note 3 - dup 48 < until drop ;\n84 fall\n`,
          check: r => failed(r) || (notes(r).length >= 3 && uses(r, 'until') ? true : 'Keep the begin ... until, and run it with a number above 48.'),
          solution: `150 beat\n: fall ( n -- )  begin dup note 3 - dup 48 < until drop ;\n84 fall\n`,
        },
        {
          say: `<p>Sometimes a number should live somewhere other than the stack. A <b>variable</b> is a
            named box:</p>
            <pre>variable root\n60 root !        \\ ! ("store") puts 60 in the box\nroot @ note      \\ @ ("fetch") gets it back out\n2 root +!        \\ +! adds 2 to what's in the box</pre>
            <p><code>root</code> on its own pushes the box's <b>address</b> (where it lives in memory);
            <code>@</code> and <code>!</code> use that address. The bench labels address cells for you.</p>`,
          task: `Write a word <code>climb</code> that plays <code>root</code> and then raises it by 2. Run it four times.`,
          code: `variable root\n60 root !\n\n: climb ( -- )\n  ;\n`,
          check: r => {
            if (failed(r)) return failed(r);
            const n = notes(r);
            return n.length >= 4 && n.every((x, k) => !k || x > n[k - 1]) && uses(r, 'root') && uses(r, '@') ? true : 'climb should play root @ note, then add 2 to root; run climb four times.';
          },
          hints: ['<code>: climb  root @ note  2 root +! ;</code>'],
          solution: `variable root\n60 root !\n\n: climb ( -- )\n  root @ note  2 root +! ;\nclimb climb climb climb\n`,
        },
        {
          say: `<p>Last one: a list of numbers in memory. <code>create</code> names the next free memory,
            and <code>,</code> (comma) puts a number there and moves on:</p>
            <pre>create scale  0 , 3 , 5 , 7 , 10 ,\n: deg ( i -- n )  cells scale + @ ;</pre>
            <p>Each number takes one <b>cell</b> (8 bytes), so item <code>i</code> lives at
            <code>scale + i cells</code>. <code>2 deg</code> fetches the third number, 5. Remember this: pebble's
            <code>list:</code> is exactly this, made tidy.</p>`,
          task: `Make your own list of at least 5 numbers, and a loop that plays through it.`,
          code: `create scale  0 , 3 , 5 , 7 , 10 ,\n: deg ( i -- n )  cells scale + @ ;\n: tune  5 0 do  60 i deg + note  loop ;\ntune\n`,
          check: r => failed(r) || (uses(r, 'create') && notes(r).length >= 5 ? true : 'Keep create and a loop that plays the list.'),
          solution: `create mine  0 , 2 , 7 , 12 , 7 , 3 ,\n: deg ( i -- n )  cells mine + @ ;\n: tune  6 0 do  57 i deg + note  loop ;\ntune\n`,
        },
      ],
      outro: `Loops, choices, boxes and lists: that's a whole programming language. Next, the real one.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'gforth', title: 'the real thing', minutes: 10, bench: 'gforth', lang: 'forth',
      blurb: 'gforth on your Mac, and the first of pebble',
      steps: [
        {
          say: `<p>Everything so far ran on a small Forth I wrote for this app. Now meet
            <b>gforth</b>, GNU's Forth, installed on your Mac. The same words work; there's just no
            animated stack (use <code>.s</code> when you want to look).</p>
            <p>The bench now sends your code to gforth and shows what it printed.</p>`,
          task: `Run it in real Forth.`,
          code: `3 4 + . cr\n: square ( n -- n*n )  dup * ;\n7 square . cr\n1 2 3 .s cr\n`,
          check: r => gfFailed(r) || (/(^|\s)7(\s|$)/.test(r.text) && /49/.test(r.text) ? true : 'Keep the lines that print 7 and 49.'),
          solution: `3 4 + . cr\n: square ( n -- n*n )  dup * ;\n7 square . cr\n1 2 3 .s cr\n`,
        },
        {
          say: `<p>But <code>note</code> was mine. Plain gforth has never heard of it. Your esolang guide's
            <b>pebble.fs</b> adds music words to gforth, and one line loads it:</p>
            <pre>require pebble.fs</pre>
            <p>(<code>require</code> reads another file of Forth, once, like a <code>&lt;link&gt;</code> to a stylesheet.)</p>`,
          task: `Run this as it is and read gforth's complaint. Then put <code>require pebble.fs</code> on the first line and run again.`,
          code: `60 note\n`,
          check: r => gfFailed(r) || ((r.events || []).length >= 1 ? true : 'Load pebble first, then 60 note.'),
          solution: `require pebble.fs\n60 note\n`,
        },
        {
          say: `<p>pebble has proper lists. Instead of <code>create</code> and commas:</p>
            <pre>list: scale  0 3 5 7 10 ;\nscale 2 at .     \\ 5</pre>
            <p><code>at ( list i -- x )</code> fetches item <code>i</code>, and it <b>wraps around</b>:
            <code>scale 7 at</code> is item 2 again, because 7 mod 5 is 2. Wrapping is very handy in
            music: a pattern that's shorter than the song just repeats.</p>`,
          task: `Make a list of your own and print its first two items.`,
          code: `require pebble.fs\n\nlist: scale  0 3 5 7 10 ;\nscale 2 at . cr\n`,
          check: r => {
            if (gfFailed(r)) return gfFailed(r);
            const lists = (r.code.match(/list:\s+(\S+)/g) || []).length;
            const printed = (r.text.match(/-?\d+/g) || []).length;
            return lists >= 1 && printed >= 2 ? true : lists ? 'Print two items (two . words).' : 'Make a list with list: name ... ;';
          },
          solution: `require pebble.fs\n\nlist: riff  48 51 55 58 60 ;\nriff 0 at . riff 1 at . cr\n`,
        },
        {
          say: `<p>Wrapping, once more.</p>`,
          quiz: { q: `<code>list: l 10 20 30 ;</code> then <code>l 4 at .</code> prints?`, options: ['20', '30', 'an error'], answer: 0,
            why: 'Yes: 4 mod 3 is 1, and item 1 (counting from 0) is 20.' },
        },
      ],
      outro: `Real Forth, a real file of words, loaded by one line. Now let's make it play.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'pebble', title: 'pebble: voices and time', minutes: 15, bench: 'gforth', lang: 'forth',
      blurb: 'ticks, voices, every, Euclidean rhythms, and a WAV',
      steps: [
        {
          say: `<p>pebble has a clock. Time is counted in <b>ticks</b> (16th notes), and <code>t</code>
            is the tick we're on. A <b>voice</b> is a word that runs on every tick and decides whether to
            play. <code>every ( n -- flag )</code> is true every n ticks:</p>
            <pre>: pulse  4 every if 48 note then ;</pre>
            <p>Then <code>' pulse voice</code> hands the word to the clock. The <code>'</code> (tick) means
            "the word pulse itself, don't run it now", like passing a function's name without calling it.</p>
            <p><code>play</code> runs the clock, and <code>s" out.wav" render</code> writes a WAV
            with a plucked-string sound (<code>s"</code> makes a piece of text). The app plays it.</p>`,
          task: `Run it and listen; the dots on the right are pebble's events.`,
          code: `require pebble.fs\n120 bpm !   16 ticks !\n\n: pulse  4 every if 48 note then ;\n' pulse voice\n\nplay  s" out.wav" render\n`,
          check: r => gfFailed(r) || (same(ticksOf(r.events, 48).slice(0, 4), [0, 4, 8, 12]) && r.wav ? true : 'Keep the pulse voice and the last line, so out.wav gets written.'),
          solution: `require pebble.fs\n120 bpm !   16 ticks !\n\n: pulse  4 every if 48 note then ;\n' pulse voice\n\nplay  s" out.wav" render\n`,
        },
        {
          say: `<p><code>e ( k n -- flag )</code> is a <b>Euclidean rhythm</b>: k hits spread as evenly as
            they can be over n steps. <code>3 8 e</code> is the tresillo, the heartbeat of so much dance
            music; <code>5 8 e</code>, <code>7 16 e</code>... try them.</p>
            <pre>: hits  3 8 e if 60 note then ;\n' hits voice</pre>
            <p>Voices play together: add as many as you like (up to 8).</p>`,
          task: `Add a second voice using <code>3 8 e</code> on note 60.`,
          code: `require pebble.fs\n120 bpm !   16 ticks !\n\n: pulse  4 every if 48 note then ;\n' pulse voice\n\nplay  s" out.wav" render\n`,
          check: r => {
            if (gfFailed(r)) return gfFailed(r);
            if (!r.wav) return 'Keep the last line so out.wav is written.';
            if (!ticksOf(r.events, 48).length) return 'Keep the pulse voice too.';
            return same(ticksOf(r.events, 60), euclid(3, 8, Math.max(16, ...r.events.map(e => e.tick + 1)))) ? true : 'Note 60 should play on the 3-in-8 ticks: 0 3 6 8 11 14. Did you add  \' hits voice ?';
          },
          solution: `require pebble.fs\n120 bpm !   16 ticks !\n\n: pulse  4 every if 48 note then ;\n: hits   3 8 e  if 60 note then ;\n' pulse voice   ' hits voice\n\nplay  s" out.wav" render\n`,
        },
        {
          say: `<p>A melody from a list: use the tick to pick an item. As <code>t</code> counts up,
            <code>t 2 /</code> counts up half as fast, and <code>at</code> wraps it round the list:</p>
            <pre>list: scale  0 3 5 7 10 ;\n: tune  2 every if  72 scale t 2 / at +  note then ;</pre>`,
          task: `Add a melody voice that plays at least 4 different notes from a list.`,
          code: `require pebble.fs\n120 bpm !   32 ticks !\n\n: pulse  4 every if 48 note then ;\n: hits   3 8 e  if 60 note then ;\n' pulse voice   ' hits voice\n\nplay  s" out.wav" render\n`,
          check: r => {
            if (gfFailed(r)) return gfFailed(r);
            const p = new Set(r.events.map(e => e.note).filter(n => n !== 48 && n !== 60));
            return p.size >= 4 && r.wav && /list:/.test(r.code) ? true : 'Make a list, a voice that picks from it with at, and add it with \' name voice (before play).';
          },
          solution: `require pebble.fs\n120 bpm !   32 ticks !\n\nlist: scale  0 3 5 7 10 ;\n: pulse  4 every if 48 note then ;\n: hits   3 8 e  if 60 note then ;\n: tune   2 every if  72 scale t 2 / at +  note then ;\n' pulse voice   ' hits voice   ' tune voice\n\nplay  s" out.wav" render\n`,
        },
        {
          say: `<p>Here is the song from your guide (song.fs), set to write out.wav. Three voices: a
            Euclidean bass, a melody that wanders by 3s through the scale, and a sparkle with a
            1-in-7 chance on each tick (<code>random</code>).</p>`,
          task: `Run it, then make it yours: change the scale, the tempo, or a voice, and run it again.`,
          code: SONG,
          check: r => gfFailed(r) || ((r.events || []).length >= 20 && r.wav ? (r.code.trim() !== SONG.trim() ? true : 'Lovely. Now change something (the scale? 140 bpm?) and run it again.') : 'Keep play and render at the end.'),
          solution: SONG.replace('0 3 5 7 10', '0 2 4 7 9').replace('110 bpm', '128 bpm'),
        },
      ],
      outro: `A music language, made of nothing but Forth words. Next: open it up.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'inside', title: 'inside pebble.fs', minutes: 15, bench: 'gforth', lang: 'forth',
      blurb: '"there is no parser, we only add words": add your own to pebble',
      steps: [
        {
          file: 'pebble.fs',
          say: `<p>On the right is pebble.fs, the whole language. Its second line says it all:</p>
            <pre>\\ There is no parser here. Forth already has one; we only add words.</pre>
            <p>Most languages need a <b>parser</b>: a program that reads your text and works out its
            grammar. Forth's grammar is "words separated by spaces", and gforth already reads that. So
            a language in Forth is just a pile of new words. Look at <code>every</code>:</p>
            <pre>: every ( n -- flag )  t swap mod 0= ;</pre>
            <p>That's exactly the kind of word you wrote in lesson 5: the tick, mod n, is it zero?
            And <code>e</code>, the Euclidean rhythm, is one more line: <code>over t * swap mod &gt;</code>,
            "is (t × k) mod n less than k?".</p>`,
        },
        {
          file: 'pebble.fs',
          say: `<p>The cleverest word is <code>list:</code>. It reads the words after it <i>itself</i>,
            one at a time with <code>parse-name</code>, until it meets a <code>;</code>:</p>
            <pre>: list: ( "name" "n n n ;" -- )
    create here 0 ,
    begin  parse-name  2dup s" ;" compare  while
        s>number? 0= abort" list: expected a number"  d>s ,  1 over +!
    repeat 2drop drop ;</pre>
            <p><code>create</code> and <code>,</code> are what you used in lesson 6. The first cell holds
            the count, and <code>1 over +!</code> adds one to it for every number. That's it: a new
            piece of syntax, in five lines.</p>
            <p><code>voice</code> puts a word's address in a table; <code>play</code> loops over the ticks
            and runs every word in the table. A sequencer, in eight lines.</p>`,
        },
        {
          file: 'pebble.fs',
          say: `<p>Your turn to grow pebble. A drum pattern as a list of 1s and 0s is nice to read. We need
            one word: "is the pattern on at this tick?"</p>
            <pre>: pattern ( list -- flag )  t at 0&lt;&gt; ;</pre>
            <p><code>0&lt;&gt;</code> means "not zero". It works because <code>at</code> wraps: a
            16-step pattern repeats however long the song is.</p>`,
          task: `Add the word <code>pattern</code>, and use it in a voice with a rhythm list of your own.`,
          code: `require pebble.fs\n120 bpm !   32 ticks !\n\n\\ your new pebble word goes here\n\nlist: groove  1 0 0 1  0 0 1 0  1 0 1 0  0 1 0 0 ;\n\n\\ : drums  groove pattern if 36 note then ;\n\\ ' drums voice\n\nplay  s" out.wav" render\n`,
          check: r => {
            if (gfFailed(r)) return gfFailed(r);
            if (!/:\s+pattern\s/i.test(r.code)) return 'Define it: : pattern ( list -- flag ) t at 0<> ;';
            return (r.events || []).length >= 3 && r.wav ? true : 'Now use it in a voice (take the \\ off the two lines) and run.';
          },
          solution: `require pebble.fs\n120 bpm !   32 ticks !\n\n: pattern ( list -- flag )  t at 0<> ;\n\nlist: groove  1 0 0 1  0 0 1 0  1 0 1 0  0 1 0 0 ;\n\n: drums  groove pattern if 36 note then ;\n' drums voice\n\nplay  s" out.wav" render\n`,
        },
        {
          file: 'pebble.fs',
          say: `<p>One more word, invented by you. Some ideas:</p>
            <ul><li><code>: chance ( n -- flag )  random 0= ;</code> (true 1 time in n)</li>
            <li><code>: octave ( pitch -- pitch )  12 + ;</code></li>
            <li><code>: off ( n -- flag )  every 0= ;</code> (the ticks every doesn't hit)</li>
            <li><code>: bar ( -- n )  t 16 / ;</code> (which bar we're in, for changing chords)</li></ul>`,
          task: `Define a new word of your own, and use it in a voice that plays.`,
          code: `require pebble.fs\n120 bpm !   32 ticks !\n\n\\ a new word\n\n\\ a voice that uses it\n\nplay  s" out.wav" render\n`,
          check: r => {
            if (gfFailed(r)) return gfFailed(r);
            const defs = [...r.code.matchAll(/(?:^|\s):\s+(\S+)/g)].map(m => m[1].toLowerCase());
            const voiced = [...r.code.matchAll(/'\s+(\S+)\s+voice/g)].map(m => m[1].toLowerCase());
            if (defs.length < 2) return 'Make two words: your new pebble word, and a voice that uses it.';
            const helper = defs.filter(d => !voiced.includes(d));
            const used = helper.some(hw => voiced.some(v => new RegExp(`:\\s+${v.replace(/[^\w]/g, '\\$&')}\\s[^;]*\\s${hw.replace(/[^\w]/g, '\\$&')}(\\s|;)`, 'i').test(r.code)));
            if (!used) return 'Use your new word inside the voice, and add the voice with \' name voice.';
            return (r.events || []).length >= 1 && r.wav ? true : 'It ran, but nothing played: does the voice ever say note?';
          },
          solution: `require pebble.fs\n120 bpm !   32 ticks !\n\n\\ a new word\n: chance ( n -- flag )  random 0= ;\n\n\\ a voice that uses it\n: drops  3 chance if  72 5 random 2 * +  note then ;\n' drops voice\n\nplay  s" out.wav" render\n`,
        },
        {
          file: 'nib.fs',
          say: `<p>A teaser to finish. Your guide has <b>nib.fs</b>: a whole imaginary 8-bit computer
            (memory, a stack, 16 instructions) and an assembler for it, written in Forth. On the right.
            <code>arp.nib</code> is a program for that computer that plays an arpeggio.</p>
            <p>nib.fs normally reads file names from the command line with <code>next-arg</code>. We have
            no command line here, so the code on the left defines its own <code>next-arg</code> first.
            Because Forth looks words up when it compiles them, nib.fs picks up ours. (gforth will say
            "redefined next-arg": it's noticed.)</p>
            <p>The chip and uxn modules build machines like this one from the other side.</p>`,
          task: `Run the nib computer: it assembles arp.nib, runs it, and renders what it played.`,
          code: NIB,
          check: r => gfFailed(r) || (/assembled/.test(r.stdout) && (r.events || []).length >= 8 ? true : 'Keep the next-arg word and require nib.fs.'),
          solution: NIB,
        },
      ],
      outro: `You grew a language. pebble is yours now: every word you add is part of it.`,
    },

    // ------------------------------------------------------------------ 10-15: the deep chapter
    ...deepLessons,
  ],

  playground: { bench: 'forth', lang: 'forth', file: 'sketch.fs',
    about: `<p>Free play in the app's own Forth. Sound words: <code>note</code> <code>rest</code> <code>tone</code> <code>beat</code> <code>kick</code> <code>snare</code> <code>hat</code> <code>random</code>. Step through anything with <b>step ▶</b>.</p>`,
    starter: `\\ a little generative bassline\n140 beat\ncreate steps  0 , 0 , 12 , 0 , 7 , 0 , 10 , 3 ,\n: deg ( i -- n )  8 mod cells steps + @ ;\n\n: line  16 0 do\n    i 3 * 8 mod 3 < if  45 i deg + note  else  hat  then\n  loop ;\nline line\n` },

  puzzles: [
    { id: 'stack-twins', title: 'twins', bench: 'forth', lang: 'forth',
      say: `<p>A stack-juggling classic.</p>${pic([[3, 4], 'start'], [[3, 4, 3, 4], 'goal'])}`,
      task: `Starting from <code>3 4</code>, leave <code>3 4 3 4</code> using only <code>dup</code>, <code>over</code> and <code>swap</code>.`,
      code: `3 4\n`,
      check: r => {
        if (failed(r)) return failed(r);
        const w = words(r.code);
        if (w[0] !== '3' || w[1] !== '4' || w.slice(2).some(x => !['dup', 'over', 'swap'].includes(x))) return 'After 3 4, only dup, over and swap.';
        return same(r.stack, [3, 4, 3, 4]) ? true : `You have ${r.stack.join(' ')}. Step through and think one word at a time.`;
      },
      hints: ['over copies the 3 to the top. What does a second over copy?'],
      solution: `3 4\nover over\n` },
    { id: 'stack-reverse', title: 'backwards', bench: 'forth', lang: 'forth',
      say: `<p>Turn three numbers round.</p>${pic([[1, 2, 3], 'start'], [[3, 2, 1], 'goal'])}`,
      task: `From <code>1 2 3</code>, leave <code>3 2 1</code>, using only stack words (no new numbers).`,
      code: `1 2 3\n`,
      check: r => {
        if (failed(r)) return failed(r);
        if (words(r.code).filter(w => /^-?\d+$/.test(w)).length !== 3) return 'No new numbers: only stack words after 1 2 3.';
        return same(r.stack, [3, 2, 1]) ? true : `You have ${r.stack.join(' ')}.`;
      },
      hints: ['Two words will do it. One of them is rot.'],
      solution: `1 2 3\nswap rot\n` },
    { id: 'stack-pythagoras', title: 'sum of squares', bench: 'forth', lang: 'forth',
      say: `<p>Write a word <code>sumsq ( a b -- a*a+b*b )</code>. <code>3 4 sumsq</code> should leave 25.</p>`,
      task: `Define <code>sumsq</code>.`,
      code: `: sumsq ( a b -- a*a+b*b )\n  ;\n3 4 sumsq .\n`,
      check: r => {
        if (failed(r)) return failed(r);
        if (!r.try) return 'Run it.';
        const a = r.try('3 4 sumsq'), b = r.try('1 2 sumsq'), c = r.try('5 0 sumsq');
        return same(a, [25]) && same(b, [5]) && same(c, [25]) ? true : `3 4 sumsq left ${a}, 1 2 sumsq left ${b}: wanted 25 and 5.`;
      },
      hints: ['Square the top one first: <code>dup *</code>. Then get the other one to the top.'],
      solution: `: sumsq ( a b -- a*a+b*b )\n  dup * swap dup * + ;\n3 4 sumsq .\n` },
    { id: 'stack-tresillo', title: 'tresillo by hand', bench: 'forth', lang: 'forth',
      say: `<p>pebble's <code>e</code> says: hit when <code>(t × k) mod n</code> is less than <code>k</code>. Build it yourself in a loop.</p>`,
      task: `Play 16 steps: a <code>kick</code> on the 3-in-8 steps (0 3 6 8 11 14), a <code>hat</code> on all the others.`,
      code: `130 beat\n: tresillo  16 0 do\n\n  loop ;\ntresillo\n`,
      check: r => {
        if (failed(r)) return failed(r);
        const d = drums(r).map(e => e.kind);
        if (d.length < 16) return 'Play 16 drum steps.';
        const want = euclid(3, 8, 16);
        const got = d.slice(0, 16).map((k, i) => [k, i]).filter(([k]) => k === 'kick').map(([, i]) => i);
        return same(got, want) && d.slice(0, 16).every(k => k === 'kick' || k === 'hat') ? true : `Kicks on ${got.join(' ')}; wanted ${want.join(' ')}.`;
      },
      hints: ['<code>i 3 * 8 mod 3 &lt;</code> is the flag.'],
      solution: `130 beat\n: tresillo  16 0 do\n    i 3 * 8 mod 3 < if kick else hat then\n  loop ;\ntresillo\n` },
    { id: 'stack-five', title: 'five in sixteen', bench: 'gforth', lang: 'forth',
      say: `<p>In real pebble: a Euclidean voice with 5 hits in 16 ticks, on note 36, rendered to out.wav.</p>`,
      task: `Write the voice, add it, play and render.`,
      code: `require pebble.fs\n120 bpm !   16 ticks !\n\n\nplay  s" out.wav" render\n`,
      check: r => gfFailed(r) || (same(ticksOf(r.events, 36), euclid(5, 16, 16)) && r.wav ? true : `Note 36 should land on ${euclid(5, 16, 16).join(' ')}.`),
      hints: ['<code>: five  5 16 e if 36 note then ;</code> then <code>\' five voice</code>'],
      solution: `require pebble.fs\n120 bpm !   16 ticks !\n\n: five  5 16 e if 36 note then ;\n' five voice\n\nplay  s" out.wav" render\n` },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'the Forth bench runs words and keeps the stack', run: async ww => {
      const el = document.createElement('div'); const b = forthBench(el, ww, {});
      const r = await b.run(': sq dup * ;\n3 4 + sq . 60 note');
      b.destroy();
      return r.ok && r.out === '49 ' && r.events.length === 1 ? true : JSON.stringify({ out: r.out, error: r.error });
    } },
    { name: 'errors point at the line', run: async ww => {
      const el = document.createElement('div'); const b = forthBench(el, ww, {});
      const r = await b.run('1 2\nnope');
      b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line;
    } },
    { name: 'gforth runs, with pebble', run: async ww => {
      const el = document.createElement('div'); const b = gforthBench(el, ww, {});
      const r = await b.run('require pebble.fs\n4 ticks !\n: v 2 every if 60 note then ;\n\' v voice play\n3 4 + .');
      b.destroy();
      return r.ok && /7/.test(r.text) && r.events.length === 2 ? true : JSON.stringify({ error: r.error, text: r.text, ev: r.events });
    } },
    { name: 'the deep bench probes a word and reads memory', run: async ww => {
      const el = document.createElement('div'); const b = deepBench(el, ww, {});
      const r = await b.run('create t 3 , 4 ,\n: sq dup * ;\n1 2', { probe: '5 sq .', watch: 't 2' });
      b.destroy();
      return r.ok && r.probe.ok && r.probe.words.join() === '25' && r.mem.values.join() === '3,4' && r.left === '1 2' ? true : JSON.stringify({ error: r.error, probe: r.probe, mem: r.mem, left: r.left });
    } },
    { name: 'the deep bench keeps the program when only the probe fails', run: async ww => {
      const el = document.createElement('div'); const b = deepBench(el, ww, {});
      const r = await b.run('3 4 + .', { probe: 'nosuchword' });
      b.destroy();
      return r.ok && /7/.test(r.text) && r.probe.ok === false ? true : JSON.stringify({ error: r.error, text: r.text, probe: r.probe });
    } },
    { name: 'the core bench runs a thread and a colon word', run: async ww => {
      const el = document.createElement('div'); const b = coreBench(el, ww, {});
      const r = await b.run('', { core: { mode: 'thread', src: ': sq dup * ; 3 sq sq .', tests: [['2 3 + .', '5']] } });
      b.destroy();
      const bad = runStep('function exit() { }', { src: ': sq dup * ; 3 sq .', tests: [[': sq dup * ; 3 sq .', '9']] });
      return r.ok && r.out === '81 ' && r.tests[0].ok && !bad.passed ? true : JSON.stringify({ out: r.out, error: r.error, bad: bad.passed });
    } },
  ],

  links: [
    ['Starting Forth (Leo Brodie)', 'https://www.forth.com/starting-forth/'],
    ['gforth manual', 'https://gforth.org/manual/'],
    ['Forth on xxiivv', 'https://wiki.xxiivv.com/site/forth.html'],
    ['Euclidean rhythms (Toussaint)', 'https://cgm.cs.mcgill.ca/~godfried/publications/banff.pdf'],
    ['Thinking Forth (Leo Brodie)', 'https://thinking-forth.sourceforge.net/'],
    ['Moving Forth: how the engine is built (Brad Rodriguez)', 'https://www.bradrodriguez.com/papers/moving1.htm'],
    ['jonesforth: a whole Forth, explained line by line', 'https://github.com/nornagon/jonesforth'],
  ],
};
