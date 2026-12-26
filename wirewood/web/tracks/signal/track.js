// signal: JavaScript, starting from HTML, by making sound.
//
// This file is also the pattern every module follows:
//   benches   the devices a lesson shows on the right (here: one that runs your JS and shows the sound)
//   lessons   each a list of steps: say (what to know), task (what to do), code (where to start),
//             check (did it work? true, or a hint), hints, solution
//   playground, puzzles (today's patch), tests (the self-test)
import { labBench } from './lab.js';
import { deepLessons, deepPuzzles } from './lessons-deep.js';
import { scoreLessons } from './lessons-scores.js';
import { signalBench } from './bench.js';
import { analyse, bytebeat, classic, inScale } from './dsp.js';

// ---- little helpers the checks share
const T = r => (r.tones || []).filter(t => t.freq > 0);
const notes = r => T(r).filter(t => !t.drum).sort((a, b) => a.at - b.at);
const drums = (r, k) => T(r).filter(t => t.drum && (!k || t.drum === k));
const midi = t => Math.round(69 + 12 * Math.log2(t.freq / 440));
const times = list => new Set(list.map(t => +t.at.toFixed(3))).size;
const code = r => r.code || '';
const near = (a, b, tol) => Math.abs(a - b) <= tol;
/** notes that start together, as lists of MIDI numbers (lowest first), in time order */
function groups(r) {
  const m = new Map();
  for (const t of notes(r)) { const k = t.at.toFixed(3); if (!m.has(k)) m.set(k, []); m.get(k).push(midi(t)); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g.sort((a, b) => a - b));
}
const shape = g => g.map(x => x - g[0]).join(',');
const silentNote = 'No sound came out: is there a sound( ... ) around your function?';
const CLASSIC = bytebeat(classic, 1);
function isBeat(r) {
  const i = r.info || {};
  if (!r.samples) return 'Use sound( ) or bytebeat( ) so there is something to hear.';
  if (i.rms < 0.05 || i.levels < 8) return 'It came out nearly silent or flat: try different numbers in the formula.';
  if (i.hold < 5) return 'Keep the bytebeat clock: t = Math.floor(n / 6), so each value lasts 6 samples.';
  return true;
}
const differs = r => { const s = r.samples; if (!s) return false; for (let i = 0; i < Math.min(s.length, CLASSIC.length); i++) if (Math.abs(s[i] - CLASSIC[i]) > 1e-6) return true; return false; };

// the editor: JavaScript's colours, plus this bench's words for Tab to complete
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|class|this|break|continue|await|async)\b/, 'k'],
  [/\b\d+(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const SIGNAL_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'true', 'false', 'null', 'undefined',
    'Math', 'Math.sin', 'Math.cos', 'Math.random', 'Math.floor', 'Math.round', 'Math.abs', 'Math.min', 'Math.max', 'Math.PI', 'Math.exp', 'Math.tanh',
    'length', 'push', 'forEach', 'print', 'tone', 'note', 'drum', 'sound', 'bytebeat', 'every', 'stop', 'page', 'onKey', 'mtof', 'SR',
    'document', 'document.createElement', 'createElement', 'textContent', 'className', 'classList', 'onclick', 'append', 'style', 'background'],
  snippets: { for: 'for (let i = 0; i < $; i++) {\n  \n}', forof: 'for (let $ of ) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}',
    ife: 'if ($) {\n  \n} else {\n  \n}', arrow: '($) => ', snd: 'sound(n => {\n  let t = n / SR\n  return $\n})', every: 'let loop = every(0.25, i => {\n  $\n})',
    btn: "let b = document.createElement('button')\nb.textContent = '$'\nb.onclick = () => note(60)\npage.append(b)" },
  comment: '//', pairs: '()[]{}""\'\'``',
};

export default {
  id: 'signal', name: 'signal', tagline: 'JavaScript from your HTML, by making sound', glyph: '~', color: '#f2c46a', ink: '#0d0d0d', order: 1, hp: 10,
  lang: 'signal',
  languages: { signal: SIGNAL_LANG },
  css: 'tracks/signal/style.css',
  about: `<p>You already write HTML and CSS: you describe what a page <i>is</i>. JavaScript is how a page
    <i>does</i> things, and it's the gentlest first real programming language, because you can see
    and hear every line.</p><p>Here every program makes a sound. You'll go from one note to loops, lists,
    your own words, chance, then compute sound one sample at a time (exactly what the SP-1, a Teletype
    or a VST does inside), squeeze a whole song into one line of bytebeat, and finish where you started:
    a web page, but one that plays.</p>`,
  benches: { sound: signalBench, lab: labBench },

  lessons: [
    {
      id: 'hello', title: 'hello, sound', minutes: 8, bench: 'sound',
      blurb: 'your first lines of JavaScript, and your first note',
      steps: [
        {
          say: `<p>In HTML you write <code>&lt;h1&gt;hello&lt;/h1&gt;</code> and the page shows it. In
            JavaScript you write an <b>instruction</b>, and the computer does it. One instruction per line,
            top to bottom.</p><p>Here's one that prints a word in the console under the editor:</p>
            <pre>print('hello')</pre><p><code>print</code> is the instruction's name. The round brackets hold
            what you give it. The quotes say "this is text, not code".</p>`,
          task: `Press <b>▶ run</b> (or ⌘↩).`,
          code: `print('hello')\n`,
          check: r => r.prints && r.prints.length > 0 ? true : 'Press run: the console should say hello.',
          solution: `print('hello')\n`,
        },
        {
          say: `<p>Now make a sound. <code>tone</code> plays a note: give it a frequency in hertz
            (how many times a second the air shakes) and how many seconds to play.</p>
            <pre>tone(440, 1)</pre><p>440 Hz is the A that orchestras tune to. Commas separate the things you give
            an instruction: here two numbers. Numbers don't need quotes.</p>`,
          task: `Play a tone. Then try 220 (an octave lower) and 880 (an octave higher).`,
          code: `tone(440, 1)\n`,
          check: r => T(r).length ? true : 'Use tone( ) with a number of hertz and a number of seconds.',
          hints: ['Write <code>tone(220, 1)</code> on its own line and run it.'],
          solution: `tone(220, 1)\n`,
        },
        {
          say: `<p>Lines run one after the other, but sound takes time, so a third number says <b>when</b>
            to start, in seconds from now:</p><pre>tone(262, 0.4, 0)\ntone(330, 0.4, 0.5)\ntone(392, 0.4, 1)</pre>
            <p>That's C, E and G: a C major chord, played as an arpeggio (one note after another).</p>`,
          task: `Play at least three notes one after another (each starting later than the last).`,
          code: `tone(262, 0.4, 0)\n`,
          check: r => times(T(r)) >= 3 ? true : 'Three tones, each with a different start time (the third number).',
          hints: ['Copy the line twice and change the frequency and the start time on each copy.'],
          solution: `tone(262, 0.4, 0)\ntone(330, 0.4, 0.5)\ntone(392, 0.4, 1)\n`,
        },
        {
          say: `<p>Text after <code>//</code> is a <b>comment</b>: JavaScript skips it. It's like
            <code>&lt;!-- --&gt;</code> in HTML. Use it to leave yourself notes.</p>`,
          quiz: { q: `What does this line do? <code>// tone(440, 1)</code>`,
            options: ['plays 440 Hz for one second', 'nothing: it\'s a comment', 'prints "tone(440, 1)"'], answer: 1,
            why: 'Right: the // turns the whole line into a note to yourself. Handy for switching a line off without deleting it.' },
        },
      ],
      outro: `You wrote JavaScript: instructions with names, things in brackets, numbers and text.`,
    },
    {
      id: 'names', title: 'names for things', minutes: 10, bench: 'sound',
      blurb: 'variables: give a number a name and change it in one place',
      steps: [
        {
          say: `<p>A <b>variable</b> is a name for a value. Make one with <code>let</code>:</p>
            <pre>let root = 220\ntone(root, 0.5, 0)\ntone(root * 2, 0.5, 0.5)</pre>
            <p><code>*</code> multiplies. An octave up is always twice the frequency, so <code>root * 2</code>
            is the octave above, whatever <code>root</code> is.</p>
            <p class="aside">It's the same idea as a CSS custom property: <code>--accent: #f2c46a</code> once,
            <code>var(--accent)</code> everywhere.</p>`,
          task: `Run it, then change only the first line (try 165 or 330) and run again.`,
          code: `let root = 220\ntone(root, 0.5, 0)\ntone(root * 2, 0.5, 0.5)\n`,
          check: r => T(r).length >= 2 && r.tones[1].freq === r.tones[0].freq * 2 ? true : 'Keep the two tone lines; change only the number after let root =.',
          solution: `let root = 330\ntone(root, 0.5, 0)\ntone(root * 2, 0.5, 0.5)\n`,
        },
        {
          say: `<p>Musical intervals are ratios too. Times <code>1.5</code> is a fifth (C to G); times
            <code>1.25</code> is a major third (C to E). These "just" ratios are where scales came from,
            long before pianos.</p><p>You can also print a calculation to see it:</p>
            <pre>print(root * 1.5)</pre>`,
          task: `Make <code>root</code>, then play root, its major third and its fifth together (all starting at 0): a chord.`,
          code: `let root = 220\n`,
          check: r => {
            const f = T(r).map(t => t.freq).sort((a, b) => a - b);
            if (f.length < 3) return 'Three tones: root, root * 1.25 and root * 1.5.';
            const ok = f.some(x => Math.abs(x / f[0] - 1.25) < 0.01) && f.some(x => Math.abs(x / f[0] - 1.5) < 0.01);
            const together = T(r).every(t => t.at === 0);
            return ok && together ? true : !ok ? 'Use the ratios 1.25 and 1.5 on root.' : 'Start them all at 0 so they sound together.';
          },
          hints: ['<code>tone(root * 1.25, 1)</code> plays the third, starting now.'],
          solution: `let root = 220\ntone(root, 1)\ntone(root * 1.25, 1)\ntone(root * 1.5, 1)\n`,
        },
      ],
      outro: `Variables are how every synth keeps its settings: a knob is just a variable you can turn.`,
    },

    // ------------------------------------------------------------------ loops
    {
      id: 'loops', title: 'again and again', minutes: 12, bench: 'sound',
      blurb: 'for loops: rhythms and arpeggios without copying lines',
      steps: [
        {
          say: `<p>Sixteen hi-hats, a quarter of a second apart, would be sixteen lines. A <b>loop</b> says it once:</p>
            <pre>for (let i = 0; i &lt; 8; i++) {\n  drum('hat', i * 0.25)\n}</pre>
            <p>Read the first line as three small parts, split by <code>;</code>:</p>
            <ul><li><code>let i = 0</code>: start a counter called <code>i</code> at 0</li>
            <li><code>i &lt; 8</code>: keep going while <code>i</code> is less than 8</li>
            <li><code>i++</code>: after each time round, add one to <code>i</code></li></ul>
            <p>The curly brackets <code>{ }</code> hold what repeats, the way an opening and closing tag hold an
            element's content. Inside, <code>i * 0.25</code> turns the count into a time: 0, 0.25, 0.5, 0.75…</p>`,
          task: `Run it, then make it sixteen hats instead of eight.`,
          code: `for (let i = 0; i < 8; i++) {\n  drum('hat', i * 0.25)\n}\n`,
          check: r => {
            if (!/for\s*\(/.test(code(r))) return 'Keep the for loop: change one number in it.';
            return times(drums(r, 'hat')) >= 16 ? true : 'Sixteen hats, each at its own time. Which number says how many times round?';
          },
          hints: ['The 8 in <code>i &lt; 8</code> is how many times round.'],
          solution: `for (let i = 0; i < 16; i++) {\n  drum('hat', i * 0.25)\n}\n`,
        },
        {
          say: `<p>The counter can make pitch as well as time. <code>note</code> is like <code>tone</code>
            but takes a MIDI number: 60 is middle C, and each 1 is a semitone (one piano key).</p>
            <pre>note(60 + i, 0.2, i * 0.25)</pre><p>climbs one key at a time.</p>`,
          task: `Make each note two keys higher than the one before (a whole-tone scale, very Debussy): change <code>60 + i</code>.`,
          code: `for (let i = 0; i < 8; i++) {\n  note(60 + i, 0.2, i * 0.25)\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 8) return 'Keep eight notes.';
            return n.every((x, k) => k === 0 || x - n[k - 1] === 2) ? true : 'Each note should be 2 higher than the last: what can you multiply i by?';
          },
          hints: ['<code>i * 2</code> goes 0, 2, 4, 6…'],
          solution: `for (let i = 0; i < 8; i++) {\n  note(60 + i * 2, 0.2, i * 0.25)\n}\n`,
        },
        {
          say: `<p>Two loops, one after the other, play at the same time: each one schedules its notes
            from "now". That's a drum machine already:</p>
            <pre>for (let i = 0; i &lt; 4; i++) {\n  drum('kick', i * 0.5)\n}</pre>`,
          task: `Keep the kicks and add a second loop underneath: eight hats, every 0.25 seconds.`,
          code: `for (let i = 0; i < 4; i++) {\n  drum('kick', i * 0.5)\n}\n`,
          check: r => times(drums(r, 'kick')) >= 4 && times(drums(r, 'hat')) >= 8 ? true : 'Four kicks and eight hats: a second for loop for the hats.',
          solution: `for (let i = 0; i < 4; i++) {\n  drum('kick', i * 0.5)\n}\nfor (let i = 0; i < 8; i++) {\n  drum('hat', i * 0.25)\n}\n`,
        },
        {
          quiz: { q: `What does this print? <pre>for (let i = 0; i &lt; 3; i++) {\n  print(i)\n}</pre>`,
            options: ['1 2 3', '0 1 2', '0 1 2 3'], answer: 1,
            why: 'Yes: it starts at 0 and stops before 3. Counting from 0 is everywhere in code, so this will come back.',
            wrong: { 0: 'It starts where <code>let i = 0</code> says.', 2: 'When i becomes 3, <code>i &lt; 3</code> is false, so the loop stops before printing it.' } },
        },
        {
          say: `<p><code>note</code> and <code>tone</code> take a fourth number: how <b>loud</b>, from 0 (silent) to 1.
            The counter can drive that too. <code>1 - i / 12</code> starts at 1 and falls a little each time.</p>
            <pre>note(72 - i, 0.15, i * 0.12, 1 - i / 12)</pre>`,
          task: `Make the falling run fade out as it goes: give each note a loudness that drops with <code>i</code>.`,
          code: `for (let i = 0; i < 12; i++) {\n  note(72 - i, 0.15, i * 0.12)\n}\n`,
          check: r => {
            const n = notes(r);
            if (n.length < 12) return 'Keep twelve notes.';
            if (!n.every((t, k) => k === 0 || midi(t) < midi(n[k - 1]))) return 'Keep it falling: 72 - i.';
            return n[n.length - 1].loud < n[0].loud - 0.3 ? true : 'Add a fourth number that gets smaller as i grows, like 1 - i / 12.';
          },
          solution: `for (let i = 0; i < 12; i++) {\n  note(72 - i, 0.15, i * 0.12, 1 - i / 12)\n}\n`,
        },
      ],
      outro: `A loop and a counter: half of all music software is this, from step sequencers to Mark Fell patterns.`,
    },

    // ------------------------------------------------------------------ lists
    {
      id: 'lists', title: 'lists of notes', minutes: 12, bench: 'sound',
      blurb: 'arrays: scales and sequences, and % to go round and round',
      steps: [
        {
          say: `<p>A <b>list</b> (JavaScript says <i>array</i>) holds several values in square brackets:</p>
            <pre>let minor7 = [0, 3, 7, 10]</pre>
            <p>These are steps above a root note: a minor seventh chord. You get one out by its position, counted
            from 0 like the loop: <code>minor7[0]</code> is 0, <code>minor7[1]</code> is 3. And
            <code>minor7.length</code> is how many there are.</p>`,
          task: `Print <code>minor7[2]</code> and <code>minor7.length</code>.`,
          code: `let minor7 = [0, 3, 7, 10]\nprint(minor7[0])\n`,
          check: r => {
            const words = String(r.output || '').split(/\s+/);
            return words.includes('7') && words.includes('4') ? true : 'The console should show 7 (the third item) and 4 (how many).';
          },
          solution: `let minor7 = [0, 3, 7, 10]\nprint(minor7[2])\nprint(minor7.length)\n`,
        },
        {
          say: `<p>A loop and a list belong together: let <code>i</code> walk through the positions.</p>
            <pre>for (let i = 0; i &lt; scale.length; i++) {\n  note(60 + scale[i], 0.25, i * 0.25)\n}</pre>
            <p><code>scale.length</code> means the loop fits whatever list you give it.</p>`,
          task: `Fill in the major scale: <code>[0, 2, 4, 5, 7, 9, 11, 12]</code>, and hear it climb.`,
          code: `let scale = [0, 2, 4]\nfor (let i = 0; i < scale.length; i++) {\n  note(60 + scale[i], 0.25, i * 0.25)\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            return n.map(x => x - n[0]).join(',') === '0,2,4,5,7,9,11,12' ? true : 'The list should be 0, 2, 4, 5, 7, 9, 11, 12 (do re mi fa so la ti do).';
          },
          solution: `let scale = [0, 2, 4, 5, 7, 9, 11, 12]\nfor (let i = 0; i < scale.length; i++) {\n  note(60 + scale[i], 0.25, i * 0.25)\n}\n`,
        },
        {
          say: `<p>Run this one first: it asks for sixteen notes from a list of four. Only four sound, because
            <code>arp[4]</code> is past the end: there's nothing there (<code>undefined</code>).</p>
            <p>The fix is <code>%</code>, "the remainder after dividing". <code>i % 4</code> goes
            0 1 2 3 0 1 2 3 0…: it wraps round like a clock. That's how every step sequencer loops.</p>`,
          task: `Use <code>i % 4</code> (or <code>i % arp.length</code>) so all sixteen notes play, round and round.`,
          code: `let arp = [0, 3, 7, 10]\nfor (let i = 0; i < 16; i++) {\n  note(57 + arp[i], 0.15, i * 0.15)\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 16) return `Only ${n.length} notes sounded. Wrap the position with %.`;
            return n.every((x, k) => k < 4 || x === n[k - 4]) ? true : 'Each note should repeat four steps later.';
          },
          hints: ['<code>arp[i % 4]</code>'],
          solution: `let arp = [0, 3, 7, 10]\nfor (let i = 0; i < 16; i++) {\n  note(57 + arp[i % 4], 0.15, i * 0.15)\n}\n`,
        },
        {
          say: `<p><code>%</code> says where you are <i>inside</i> a round; <code>Math.floor(i / 4)</code> says
            <i>which</i> round you're in (0, 0, 0, 0, 1, 1, 1, 1, 2…). <code>Math.floor</code> rounds down.
            Add twelve per round and the arpeggio climbs an octave each time.</p>`,
          task: `Change <code>round * 0</code> so each round of four plays an octave (12) higher.`,
          code: `let arp = [0, 3, 7, 10]\nfor (let i = 0; i < 12; i++) {\n  let round = Math.floor(i / 4)\n  note(48 + arp[i % 4] + round * 0, 0.15, i * 0.15)\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 12) return 'Keep twelve notes.';
            return n.every((x, k) => k < 4 || x - n[k - 4] === 12) ? true : 'Each note should be 12 higher than the one four steps before.';
          },
          solution: `let arp = [0, 3, 7, 10]\nfor (let i = 0; i < 12; i++) {\n  let round = Math.floor(i / 4)\n  note(48 + arp[i % 4] + round * 12, 0.15, i * 0.15)\n}\n`,
        },
        {
          quiz: { q: `What is <code>[60, 64, 67][5 % 3]</code>?`, options: ['60', '64', '67', 'undefined'], answer: 2,
            why: '5 % 3 is 2 (5 is one 3 with 2 left over), and position 2 is the third item: 67.',
            wrong: { 3: 'The % keeps the position inside the list, so it can never fall off the end.' } },
        },
      ],
      outro: `Lists are how instruments remember: scales, patterns, wavetables, the 16 steps of a Teletype pattern.`,
    },

    // ------------------------------------------------------------------ functions
    {
      id: 'words', title: 'your own words', minutes: 14, bench: 'sound',
      blurb: 'functions: make up an instrument word and use it everywhere',
      steps: [
        {
          say: `<p><code>tone</code> and <code>note</code> are words someone made. You can make your own with
            <code>function</code>:</p>
            <pre>function chord(root, at) {\n  note(root, 0.9, at)\n  note(root + 4, 0.9, at)\n  note(root + 7, 0.9, at)\n}</pre>
            <p><code>root</code> and <code>at</code> are <b>parameters</b>: names for whatever you hand in when you use
            the word. <code>chord(60, 0)</code> runs those three lines with root 60 and at 0. It's like defining a CSS
            class once and putting it on many elements.</p>`,
          task: `Add three more chords: F (65) at 1, G (67) at 2, and C (60) again at 3.`,
          code: `function chord(root, at) {\n  note(root, 0.9, at)\n  note(root + 4, 0.9, at)\n  note(root + 7, 0.9, at)\n}\n\nchord(60, 0)\n`,
          check: r => groups(r).filter(g => g.length >= 3).length >= 4 ? true : 'Four chords, each at its own time: chord(65, 1) and so on.',
          solution: `function chord(root, at) {\n  note(root, 0.9, at)\n  note(root + 4, 0.9, at)\n  note(root + 7, 0.9, at)\n}\n\nchord(60, 0)\nchord(65, 1)\nchord(67, 2)\nchord(60, 3)\n`,
        },
        {
          say: `<p>Move the middle note down by one key (<code>+ 3</code> instead of <code>+ 4</code>) and the chord turns
            minor: same word shape, different mood. A new word for it keeps your song readable.</p>`,
          task: `Fill in <code>minor</code> so the progression below has both kinds of chord.`,
          code: `function chord(root, at) {\n  note(root, 0.9, at)\n  note(root + 4, 0.9, at)\n  note(root + 7, 0.9, at)\n}\n\nfunction minor(root, at) {\n  // your turn: like chord, but the middle note is root + 3\n}\n\nchord(60, 0)\nminor(57, 1)\nchord(65, 2)\nchord(67, 3)\n`,
          check: r => {
            const s = groups(r).map(shape);
            if (!s.includes('0,3,7')) return 'No minor chord yet: three notes, root, root + 3 and root + 7.';
            return s.includes('0,4,7') ? true : 'Keep the major chords too.';
          },
          solution: `function chord(root, at) {\n  note(root, 0.9, at)\n  note(root + 4, 0.9, at)\n  note(root + 7, 0.9, at)\n}\n\nfunction minor(root, at) {\n  note(root, 0.9, at)\n  note(root + 3, 0.9, at)\n  note(root + 7, 0.9, at)\n}\n\nchord(60, 0)\nminor(57, 1)\nchord(65, 2)\nchord(67, 3)\n`,
        },
        {
          say: `<p>A word can also <b>give back</b> a value with <code>return</code>, like <code>mtof</code> gives back hertz.
            Then you can use it anywhere a number goes, even inside itself:</p>
            <pre>function fifth(f) {\n  return f * 1.5\n}\ntone(fifth(220), 1)     // 330 Hz</pre>`,
          task: `Fix <code>octaveUp</code> so it gives back twice <code>f</code>. You should hear 110, 220 and 440.`,
          code: `function octaveUp(f) {\n  return f\n}\n\ntone(110, 0.4, 0)\ntone(octaveUp(110), 0.4, 0.5)\ntone(octaveUp(octaveUp(110)), 0.4, 1)\n`,
          check: r => {
            const f = T(r).map(t => Math.round(t.freq));
            return [110, 220, 440].every(x => f.includes(x)) ? true : 'You should get 110, 220 and 440: what does return give back?';
          },
          solution: `function octaveUp(f) {\n  return f * 2\n}\n\ntone(110, 0.4, 0)\ntone(octaveUp(110), 0.4, 0.5)\ntone(octaveUp(octaveUp(110)), 0.4, 1)\n`,
        },
        {
          say: `<p>Words can hold loops. Here <code>arp</code> should play the four notes of <code>shape</code> one after
            another, an eighth of a second apart, starting at <code>at</code>.</p>`,
          task: `Write the line inside the loop: play <code>root + shape[i]</code> at <code>at + i * 0.125</code>.`,
          code: `let shape = [0, 4, 7, 12]\n\nfunction arp(root, at) {\n  for (let i = 0; i < shape.length; i++) {\n    // your turn\n  }\n}\n\narp(60, 0)\narp(57, 0.5)\narp(65, 1)\narp(67, 1.5)\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 16) return `${n.length} notes so far; four arps of four should make 16.`;
            for (let k = 0; k + 3 < n.length; k += 4) if (shape(n.slice(k, k + 4)) !== '0,4,7,12') return 'Each arp should climb root, +4, +7, +12, one after another.';
            return true;
          },
          hints: ['<code>note(root + shape[i], 0.12, at + i * 0.125)</code>'],
          solution: `let shape = [0, 4, 7, 12]\n\nfunction arp(root, at) {\n  for (let i = 0; i < shape.length; i++) {\n    note(root + shape[i], 0.12, at + i * 0.125)\n  }\n}\n\narp(60, 0)\narp(57, 0.5)\narp(65, 1)\narp(67, 1.5)\n`,
        },
        {
          quiz: { q: `What does this print? <pre>function twice(x) {\n  return x * 2\n}\nprint(twice(twice(3)))</pre>`,
            options: ['6', '12', '9', 'twice(twice(3))'], answer: 1,
            why: 'The inner twice(3) gives 6, then twice(6) gives 12. Inside out, like nested HTML.' },
        },
      ],
      outro: `Making words is the heart of programming. In Forth it's all you do; the tongue module builds a whole language from it.`,
    },

    // ------------------------------------------------------------------ if / chance
    {
      id: 'chance', title: 'choices and chance', minutes: 14, bench: 'sound',
      blurb: 'if / else and Math.random: accents, probability, a melody that writes itself',
      steps: [
        {
          say: `<p><code>if</code> runs something only when a question is true:</p>
            <pre>if (i % 4 === 0) {\n  drum('kick', i * 0.25)\n} else {\n  drum('hat', i * 0.25)\n}</pre>
            <p><code>===</code> asks "is this the same as that?". (One <code>=</code> gives a name a value; three
            ask a question.) <code>else</code> is what happens when the answer is no.</p>`,
          task: `Add an <code>else</code> so every step that isn't a kick plays a hat.`,
          code: `for (let i = 0; i < 16; i++) {\n  if (i % 4 === 0) {\n    drum('kick', i * 0.25)\n  }\n}\n`,
          check: r => {
            const k = drums(r, 'kick').length, hh = drums(r, 'hat').length;
            return k >= 4 && hh === k * 3 ? true : `${k} kicks and ${hh} hats: there should be three hats for every kick.`;
          },
          solution: `for (let i = 0; i < 16; i++) {\n  if (i % 4 === 0) {\n    drum('kick', i * 0.25)\n  } else {\n    drum('hat', i * 0.25)\n  }\n}\n`,
        },
        {
          say: `<p>An <b>accent</b> is a louder hit. Start each step quiet, then let an <code>if</code> change its mind:</p>
            <pre>let loud = 0.3\nif (i % 4 === 0) {\n  loud = 1\n}</pre>
            <p>Notice <code>loud = 1</code> without <code>let</code>: the name already exists, you're just giving it a new value.</p>`,
          task: `Make every fourth hat loud (1), the rest quiet.`,
          code: `for (let i = 0; i < 16; i++) {\n  let loud = 0.3\n  // your turn: if i % 4 is 0, make loud 1\n  drum('hat', i * 0.25, loud)\n}\n`,
          check: r => {
            const hh = drums(r, 'hat');
            if (hh.length < 16) return 'Keep sixteen hats.';
            const acc = hh.filter(t => t.loud > 0.6);
            if (acc.length < 4) return 'No accents yet: inside the loop, an if that sets loud = 1.';
            return acc.every(t => Math.round(t.at / 0.25) % 4 === 0) ? true : 'The loud ones should land on steps 0, 4, 8 and 12.';
          },
          solution: `for (let i = 0; i < 16; i++) {\n  let loud = 0.3\n  if (i % 4 === 0) {\n    loud = 1\n  }\n  drum('hat', i * 0.25, loud)\n}\n`,
        },
        {
          say: `<p><code>Math.random()</code> gives a different number between 0 and 1 every time you ask. Run
            this and look at the console. Then use it as a dice: <code>Math.random() &lt; 0.5</code> is true half
            the time, <code>&lt; 0.2</code> one time in five.</p>`,
          task: `Replace the print with a kick that has a 50% chance on each step. Run it a few times: it changes.`,
          code: `for (let i = 0; i < 16; i++) {\n  drum('hat', i * 0.25, 0.4)\n  print(Math.random())\n}\n`,
          check: r => {
            if (drums(r, 'hat').length < 16) return 'Keep the sixteen hats.';
            return /if\s*\(\s*Math\.random\(\)/.test(code(r)) ? true : 'Use if (Math.random() < 0.5) { ... } around a kick.';
          },
          solution: `for (let i = 0; i < 16; i++) {\n  drum('hat', i * 0.25, 0.4)\n  if (Math.random() < 0.5) {\n    drum('kick', i * 0.25)\n  }\n}\n`,
        },
        {
          say: `<p>To pick something from a list by chance: multiply the random number by the list's length, round down,
            and use that as the position. It's worth a word of its own:</p>
            <pre>function pick(list) {\n  return list[Math.floor(Math.random() * list.length)]\n}</pre>
            <p>Pick from a pentatonic scale (the black keys' shape) and nothing can sound wrong: a melody that writes itself.</p>`,
          task: `Play sixteen notes, each <code>60 + pick(penta)</code>, one every 0.2 seconds.`,
          code: `let penta = [0, 2, 4, 7, 9]\n\nfunction pick(list) {\n  return list[Math.floor(Math.random() * list.length)]\n}\n\nfor (let i = 0; i < 16; i++) {\n  // your turn\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 16) return `${n.length} notes; the loop should play one each time round.`;
            if (!n.every(x => inScale(x, 60, [0, 2, 4, 7, 9]))) return 'Some notes are outside the scale: use 60 + pick(penta).';
            return new Set(n).size >= 3 ? true : 'They all came out the same: is pick(penta) inside the loop?';
          },
          hints: ['<code>note(60 + pick(penta), 0.2, i * 0.2)</code>'],
          solution: `let penta = [0, 2, 4, 7, 9]\n\nfunction pick(list) {\n  return list[Math.floor(Math.random() * list.length)]\n}\n\nfor (let i = 0; i < 16; i++) {\n  note(60 + pick(penta), 0.2, i * 0.2)\n}\n`,
        },
        {
          say: `<p>Pure chance jumps around. A <b>random walk</b> sounds more like a tune: from wherever you are, step one
            place up or down the scale. Keep <code>pos</code> inside the list with two more ifs (a "wall" at each end).</p>`,
          task: `Each time round, move <code>pos</code> up or down by one at random, and keep it between 0 and <code>steps.length - 1</code>.`,
          code: `let steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]   // two octaves of the pentatonic\nlet pos = 4\n\nfor (let i = 0; i < 16; i++) {\n  note(60 + steps[pos], 0.2, i * 0.2)\n  // your turn: move pos one place up or down, then keep it inside the list\n}\n`,
          check: r => {
            const n = notes(r).map(midi);
            if (n.length < 16) return 'Keep sixteen notes.';
            if (new Set(n).size < 2) return 'It never moves: change pos inside the loop.';
            return n.every((x, k) => k === 0 || Math.abs(x - n[k - 1]) <= 5) ? true : 'It jumps too far: move pos by only one place each time.';
          },
          hints: ['<code>if (Math.random() &lt; 0.5) pos = pos + 1</code> and on the next line <code>else pos = pos - 1</code>',
            'Walls: <code>if (pos &lt; 0) pos = 0</code>, and the same for the top end.'],
          solution: `let steps = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]   // two octaves of the pentatonic\nlet pos = 4\n\nfor (let i = 0; i < 16; i++) {\n  note(60 + steps[pos], 0.2, i * 0.2)\n  if (Math.random() < 0.5) pos = pos + 1\n  else pos = pos - 1\n  if (pos < 0) pos = 0\n  if (pos > steps.length - 1) pos = steps.length - 1\n}\n`,
        },
        {
          quiz: { q: `In a loop of 16 steps, about how many times is <code>Math.random() &lt; 0.25</code> true?`,
            options: ['never', 'about 4', 'exactly 4', 'all 16'], answer: 1,
            why: 'About a quarter: sometimes 2, sometimes 6. That wobble is what makes probability sequencers (and Orca\'s random operators) feel alive.',
            wrong: { 2: 'Chance doesn\'t promise exactly: run it twice and you\'ll get different counts.' } },
        },
      ],
      outro: `if, else and a dice: the whole of a Turing Machine or Marbles sequencer, really.`,
    },

    // ------------------------------------------------------------------ samples
    {
      id: 'samples', title: 'sound from numbers', minutes: 18, bench: 'sound',
      blurb: 'compute sound one sample at a time: sine, square, saw, noise, envelopes',
      steps: [
        {
          say: `<p>A speaker is a paper cone moving in and out. A sound file is just a list of where the cone should be,
            48000 times a second (that's <code>SR</code>, the sample rate), each a number from -1 (all the way in) to 1
            (all the way out). Each number is a <b>sample</b>.</p>
            <p><code>sound</code> asks you for those numbers. You hand it a tiny function:</p>
            <pre>sound(n => Math.sin(n * 0.05))</pre>
            <p><code>n => Math.sin(n * 0.05)</code> is a function without a name (an <i>arrow function</i>): "given
            <code>n</code>, give back <code>Math.sin(n * 0.05)</code>". <code>sound</code> calls it for n = 0, 1, 2…
            48000 times for one second. <code>Math.sin</code> swings smoothly between -1 and 1.</p>`,
          task: `Run it and look at the wave on the right. Then try 0.1 instead of 0.05.`,
          code: `sound(n => Math.sin(n * 0.05))\n`,
          check: r => r.samples && r.info.rms > 0.1 ? true : silentNote,
          solution: `sound(n => Math.sin(n * 0.1))\n`,
        },
        {
          say: `<p>To ask for a pitch in hertz, turn the sample number into seconds and go round the circle
            <code>freq</code> times a second. A full turn of <code>Math.sin</code> is <code>2 * Math.PI</code>:</p>
            <pre>sound(n => {\n  let t = n / SR\n  return Math.sin(2 * Math.PI * 440 * t) * 0.5\n})</pre>
            <p>With curly brackets the arrow function can have several lines; <code>return</code> says which number to give back.
            The <code>* 0.5</code> at the end is volume: half way.</p>`,
          task: `Make it 110 Hz (two octaves down).`,
          code: `sound(n => {\n  let t = n / SR\n  return Math.sin(2 * Math.PI * 440 * t) * 0.5\n})\n`,
          check: r => {
            if (!r.samples) return silentNote;
            return near(r.info.freq, 110, 4) ? true : `I hear about ${Math.round(r.info.freq)} Hz; I'm listening for 110.`;
          },
          solution: `sound(n => {\n  let t = n / SR\n  return Math.sin(2 * Math.PI * 110 * t) * 0.5\n})\n`,
        },
        {
          say: `<p>A <b>square</b> wave is a sine with the curves cut off: up or down, nothing between. That's a
            question: <code>a ? b : c</code> means "if a, then b, otherwise c" (a tiny if that gives back a value).</p>
            <pre>return Math.sin(2 * Math.PI * 110 * t) > 0 ? 0.3 : -0.3</pre>
            <p>Squares are loud for their size, so 0.3 is plenty. It's the sound of a Game Boy, or a Teletype trigger
            run fast enough to hear.</p>`,
          task: `Turn the sine into a 110 Hz square.`,
          code: `sound(n => {\n  let t = n / SR\n  return Math.sin(2 * Math.PI * 110 * t) * 0.5\n})\n`,
          check: r => {
            if (!r.samples) return silentNote;
            if (r.info.levels > 4) return 'A square only has two levels: use ? 0.3 : -0.3.';
            return near(r.info.freq, 110, 4) ? true : `It's a square, but at ${Math.round(r.info.freq)} Hz: keep 110.`;
          },
          solution: `sound(n => {\n  let t = n / SR\n  return Math.sin(2 * Math.PI * 110 * t) > 0 ? 0.3 : -0.3\n})\n`,
        },
        {
          say: `<p>A <b>saw</b> wave climbs, then drops. <code>(110 * t) % 1</code> counts up from 0 to 1, 110 times a
            second, and wraps back to 0 (remember <code>%</code>). Stretch it to -1..1 with <code>* 2 - 1</code>:</p>
            <pre>return ((110 * t) % 1 * 2 - 1) * 0.3</pre>
            <p>That bright buzz is the start of most synth sounds: subtractive synths filter it, Partials-style
            additive synths build it from sines.</p>`,
          task: `Make a 110 Hz saw.`,
          code: `sound(n => {\n  let t = n / SR\n  return 0\n})\n`,
          check: r => {
            if (!r.samples) return silentNote;
            if (r.info.rms < 0.05) return 'Silent so far: return the saw instead of 0.';
            if (!near(r.info.freq, 110, 4)) return `I hear about ${Math.round(r.info.freq)} Hz; I'm listening for 110.`;
            return near(r.info.jumps, 110, 15) ? true : 'That\'s 110 Hz but not a saw: it should climb, then drop once each cycle.';
          },
          solution: `sound(n => {\n  let t = n / SR\n  return ((110 * t) % 1 * 2 - 1) * 0.3\n})\n`,
        },
        {
          say: `<p><b>Noise</b> is a new random number every sample: <code>Math.random() * 2 - 1</code>. On its own it's
            a hiss. To make a hit, multiply it by a number that falls from 1 towards 0: an <b>envelope</b>.</p>
            <pre>Math.exp(-t * 10)</pre><p>starts at 1 and falls fast and smoothly (the bigger the 10, the shorter the hit).</p>`,
          task: `Make a noise hit that dies away: noise times a falling envelope.`,
          code: `sound(n => {\n  let t = n / SR\n  return (Math.random() * 2 - 1) * 0.5\n})\n`,
          check: r => {
            if (!r.samples) return silentNote;
            if (r.info.freq < 2000) return 'That doesn\'t sound like noise: Math.random() * 2 - 1.';
            return r.info.decay < 0.1 ? true : 'It doesn\'t die away yet: multiply by Math.exp(-t * 10).';
          },
          solution: `sound(n => {\n  let t = n / SR\n  return (Math.random() * 2 - 1) * 0.5 * Math.exp(-t * 10)\n})\n`,
        },
        {
          say: `<p>A falling pitch needs one more idea. If <code>freq</code> changes while it plays, <code>freq * t</code>
            jumps about. Instead keep a <b>phase</b>: how far round the circle you are, and add a little each sample.</p>
            <p>This is exactly how your own tinydream (Sleepcousonique's little sister) makes a sine:</p>
            <pre>n->state[0] += f / RATE;\nn->state[0] -= floorf(n->state[0]);\nn->out[0] = sinf(6.2831853f * n->state[0]);</pre>
            <p>Same three steps in JavaScript, with a pitch that falls from 350 Hz to 50 Hz: a kick drum, from scratch.
            <code>phase</code> lives outside the arrow so it remembers between samples.</p>`,
          task: `Run the kick. Then make it your own drum: change the 300, the 20 or the 6.`,
          code: `let phase = 0\nsound(n => {\n  let t = n / SR\n  let freq = 50 + 300 * Math.exp(-t * 20)\n  phase += freq / SR\n  return Math.sin(2 * Math.PI * phase) * Math.exp(-t * 6)\n})\n`,
          check: r => {
            if (!r.samples) return silentNote;
            const early = analyse(r.samples.subarray(0, 2400)).freq, late = analyse(r.samples.subarray(14400, 38400)).freq;
            if (r.info.decay > 0.2) return 'It should die away: keep an envelope like Math.exp(-t * 6).';
            return early > late * 1.3 ? true : 'The pitch should fall: freq starts high and drops towards 50.';
          },
          solution: `let phase = 0\nsound(n => {\n  let t = n / SR\n  let freq = 45 + 500 * Math.exp(-t * 30)\n  phase += freq / SR\n  return Math.sin(2 * Math.PI * phase) * Math.exp(-t * 8)\n})\n`,
        },
      ],
      outro: `You just did what every oscillator in every synth does, the SP-1's included: one number at a time, 48000 times a second.`,
    },

    // ------------------------------------------------------------------ bytebeat
    {
      id: 'bytebeat', title: 'a song in one line', minutes: 14, bench: 'sound',
      blurb: 'bytebeat: a whole piece from one formula of t (and the same thing in PostScript and Uxntal)',
      steps: [
        {
          say: `<p>In 2011 viznut found that a single line of arithmetic, run once per sample, can play a whole piece of
            music: melody, rhythm, and form. That's <b>bytebeat</b>. The old-school setting is 8000 samples a second;
            our 48000 is 6 times faster, so count <code>t</code> six times slower:</p>
            <pre>let t = Math.floor(n / 6)\nreturn ((t * (t >> 5 | t >> 8)) &amp; 255) / 128 - 1</pre>`,
          task: `Run it and listen for at least ten seconds' worth (it's 8 seconds; run it twice).`,
          code: `sound(n => {\n  let t = Math.floor(n / 6)\n  return ((t * (t >> 5 | t >> 8)) & 255) / 128 - 1\n}, 8)\n`,
          check: r => isBeat(r),
          solution: `sound(n => {\n  let t = Math.floor(n / 6)\n  return ((t * (t >> 5 | t >> 8)) & 255) / 128 - 1\n}, 8)\n`,
        },
        {
          say: `<p>Three new symbols. They work on the <b>bits</b> of a whole number (its 1s and 0s in binary):</p>
            <ul><li><code>t >> 5</code>: shift right by 5, which is dividing by 32 and rounding down. A clock running 32 times slower.</li>
            <li><code>a | b</code>: "or": a 1 wherever either has a 1. It folds two slow clocks into one jagged pattern.</li>
            <li><code>x &amp; 255</code>: "and" with 255 (eight 1s): keep only the lowest 8 bits, a number 0..255. Bigger numbers wrap
            round, like <code>% 256</code>. That wrapping is the wave.</li></ul>
            <p>Then <code>/ 128 - 1</code> turns 0..255 into -1..1. Multiply <code>t</code> by a slowly changing number and you get
            melodies that shift every few seconds.</p>`,
          task: `Change the 5 and the 8 (try 4 and 7, or 6 and 11) and listen to how the piece changes.`,
          code: `sound(n => {\n  let t = Math.floor(n / 6)\n  return ((t * (t >> 5 | t >> 8)) & 255) / 128 - 1\n}, 8)\n`,
          check: r => { const b = isBeat(r); return b !== true ? b : differs(r) ? true : 'It still sounds like the first one: change a number in the formula.'; },
          solution: `sound(n => {\n  let t = Math.floor(n / 6)\n  return ((t * (t >> 4 | t >> 7)) & 255) / 128 - 1\n}, 8)\n`,
        },
        {
          say: `<p>Because it's only arithmetic, bytebeat runs anywhere. Your esolang guide has it twice. In
            <b>PostScript</b> (<code>bytebeat.ps</code>), a printer language:</p>
            <pre>/formula { t  t -5 bitshift  t -8 bitshift  or  mul } def\n... formula byte          % byte keeps 255 and</pre>
            <p>And in <b>Uxntal</b> (<code>bytebeat.tal</code>), one byte per sample straight out of the console:</p>
            <pre>DUP2 #05 SFT2                 ( t  t>>5 )\nOVR2 #08 SFT2 ORA2            ( t  t>>5|t>>8 )\nMUL2 NIP                      ( low byte of the product )</pre>
            <p>Same formula, three languages. In Uxntal <code>NIP</code> drops the high byte, which is the <code>&amp; 255</code>.
            You'll run both for real in the paper and uxn modules.</p>`,
          quiz: { q: `Which part keeps the number between 0 and 255?`, options: ['<code>t >> 5</code>', '<code>| </code>', '<code>&amp; 255</code>', '<code>/ 128 - 1</code>'], answer: 2,
            why: 'Yes: & 255 keeps the lowest eight bits, so everything wraps round inside 0..255 (one byte, hence the name).',
            wrong: { 3: 'That part scales 0..255 down to -1..1, but it\'s & 255 that wraps the number into 0..255 first.' } },
        },
        {
          say: `<p>The bench has a shortcut that does the <code>n / 6</code>, the <code>&amp; 255</code> and the scaling for you:</p>
            <pre>bytebeat(t => t * (t >> 5 | t >> 8), 8)</pre>
            <p>Some famous ones to try (and mangle):</p>
            <pre>t * (t >> 11 &amp; t >> 8 &amp; 123 &amp; t >> 3)\n(t * 5 &amp; t >> 7) | (t * 3 &amp; t >> 10)\nt * ((t >> 12 | t >> 8) &amp; 63 &amp; t >> 4)\n(t >> 6 | t | t >> (t >> 16)) * 10 + ((t >> 11) &amp; 7)</pre>`,
          task: `Make a bytebeat of your own: anything but the classic. Keep changing numbers until it surprises you.`,
          code: `bytebeat(t => t * (t >> 5 | t >> 8), 8)\n`,
          check: r => { const b = isBeat(r); return b !== true ? b : differs(r) ? true : 'That\'s still the classic: change the formula.'; },
          solution: `bytebeat(t => t * (t >> 11 & t >> 8 & 123 & t >> 3), 8)\n`,
        },
      ],
      outro: `One line, a whole piece. Keep your favourite formula: it will come back in PostScript and Uxntal.`,
    },

    // ------------------------------------------------------------------ the page
    {
      id: 'page', title: 'keys you can press', minutes: 18, bench: 'sound',
      blurb: 'back to HTML: build buttons with JavaScript and make a playable keyboard',
      steps: [
        {
          say: `<p>Every tag you've written becomes an <b>element</b>, and JavaScript can make them too. This is
            <code>&lt;button&gt;C&lt;/button&gt;</code>, built by hand:</p>
            <pre>let b = document.createElement('button')\nb.textContent = 'C'\nb.onclick = () => note(60, 0.4)\npage.append(b)</pre>
            <ul><li><code>document.createElement('button')</code> makes the element (not on the page yet)</li>
            <li><code>.textContent</code> is what goes between the tags</li>
            <li><code>.onclick</code> is what to do when it's clicked: <code>() => note(60, 0.4)</code> is an arrow function
            with nothing handed in, saved for later</li>
            <li><code>page</code> is the cream panel on the right; <code>append</code> puts your button inside it</li></ul>`,
          task: `Run it and click your button.`,
          code: `let b = document.createElement('button')\nb.textContent = 'C'\nb.onclick = () => note(60, 0.4)\npage.append(b)\n`,
          check: r => !r.buttons ? 'No button on the page yet: did you page.append(b)?' : r.click(0).length ? true : 'The button is there but plays nothing: set b.onclick.',
          solution: `let b = document.createElement('button')\nb.textContent = 'C'\nb.onclick = () => note(60, 0.4)\npage.append(b)\n`,
        },
        {
          say: `<p>One button per note is a loop. <code>for (let m of scale)</code> is a friendlier loop: <code>m</code> takes
            each item of the list in turn, no counter needed.</p>
            <pre>for (let m of scale) {\n  let b = document.createElement('button')\n  ...\n}</pre>`,
          task: `Make eight buttons, one for each note in <code>scale</code>, each playing its own note.`,
          code: `let scale = [60, 62, 64, 65, 67, 69, 71, 72]\n\nfor (let m of scale) {\n  // your turn: make a button that plays m, and put it on the page\n}\n`,
          check: r => {
            if (r.buttons < 8) return `${r.buttons} buttons so far; I'm looking for eight.`;
            const f = new Set();
            for (let i = 0; i < r.buttons; i++) { const t = r.click(i)[0]; if (t) f.add(Math.round(t.freq)); }
            return f.size >= 8 ? true : 'Each button should play its own note: note(m, 0.4) inside the onclick.';
          },
          hints: ['Copy the four lines from the last step inside the loop, and change 60 to <code>m</code>.', '<code>b.textContent = m</code> labels each key with its number.'],
          solution: `let scale = [60, 62, 64, 65, 67, 69, 71, 72]\n\nfor (let m of scale) {\n  let b = document.createElement('button')\n  b.textContent = m\n  b.onclick = () => note(m, 0.4)\n  page.append(b)\n}\n`,
        },
        {
          say: `<p>Now your CSS comes back. Elements you make can have a class or a style, just like in HTML:</p>
            <pre>b.className = 'key'                        // class="key"\nb.style.background = 'hsl(200, 70%, 75%)'  // style="background: ..."</pre>
            <p>The page already has styles for <code>key</code> (a tall piano key), <code>key black</code> and <code>lit</code>.
            Or write your own: a different colour per key with <code>'hsl(' + i * 40 + ', 70%, 75%)'</code>
            (<code>+</code> glues text together).</p>`,
          task: `Give every key a class or a style so it looks like an instrument, not a form.`,
          code: `let scale = [60, 62, 64, 65, 67, 69, 71, 72]\n\nfor (let m of scale) {\n  let b = document.createElement('button')\n  b.textContent = m\n  b.onclick = () => note(m, 0.4)\n  page.append(b)\n}\n`,
          check: r => {
            const bs = [...r.page.querySelectorAll('button')];
            if (bs.length < 8) return 'Keep the eight buttons.';
            return bs.every(b => b.className || b.getAttribute('style')) ? true : 'Some keys have no class or style yet: b.className = \'key\' inside the loop.';
          },
          solution: `let scale = [60, 62, 64, 65, 67, 69, 71, 72]\n\nfor (let i = 0; i < scale.length; i++) {\n  let m = scale[i]\n  let b = document.createElement('button')\n  b.textContent = m\n  b.className = 'key'\n  b.style.background = 'hsl(' + i * 40 + ', 70%, 80%)'\n  b.onclick = () => note(m, 0.4)\n  page.append(b)\n}\n`,
        },
        {
          say: `<p>The computer keyboard can play too. <code>onKey</code> calls your function with the key's name each time one
            is pressed (when you're not typing in the editor: click the page first).</p>
            <p>To turn letters into notes, use an <b>object</b>: names and values in curly brackets, like CSS's
            <code>property: value</code> pairs.</p>
            <pre>let keymap = { a: 60, s: 62, d: 64 }\nkeymap['s']    // 62\nkeymap['q']    // undefined: not in there</pre>`,
          task: `Make <b>a s d f g h j k</b> play the scale.`,
          code: `let keymap = { a: 60, s: 62, d: 64 }\n\nonKey(k => {\n  print(k)\n  // your turn: if keymap has k, play keymap[k]\n})\n`,
          check: r => {
            const a = r.press('a'), s = r.press('s');
            if (!a.length) return 'Pressing a plays nothing yet: inside onKey, if (keymap[k]) note(keymap[k], 0.4).';
            return s.length && Math.round(s[0].freq) !== Math.round(a[0].freq) ? true : 'a and s should play different notes.';
          },
          hints: ['<code>if (keymap[k]) {</code> … <code>}</code> is true only for keys in the map.'],
          solution: `let keymap = { a: 60, s: 62, d: 64, f: 65, g: 67, h: 69, j: 71, k: 72 }\n\nonKey(k => {\n  if (keymap[k]) {\n    note(keymap[k], 0.4)\n  }\n})\n`,
        },
        {
          say: `<p>Last piece: <code>every(seconds, fn)</code> calls your function again and again, with a count
            <code>i</code>, until you stop it. Times inside are from that tick, so <code>note(m, 0.15)</code> plays
            right on the beat. Keep the loop in a name and a stop button can end it:</p>
            <pre>let loop = every(0.2, i => { ... })\nstop.onclick = () => loop.stop()</pre>
            <p><code>keys</code> here is a list of your buttons. <code>classList.add('lit')</code> lights one,
            <code>classList.remove('lit')</code> puts it out.</p>`,
          task: `Finish the step sequencer: each tick, light key <code>i % 8</code> and play its note. Press ■ stop (or your own button) to end it.`,
          code: `let scale = [60, 63, 65, 67, 70, 72, 75, 77]\nlet keys = []\n\nfor (let m of scale) {\n  let b = document.createElement('button')\n  b.className = 'key'\n  b.textContent = m\n  b.onclick = () => note(m, 0.3)\n  page.append(b)\n  keys.push(b)   // push: add to the end of a list\n}\n\nlet loop = every(0.2, i => {\n  let k = i % keys.length\n  keys.forEach(b => b.classList.remove('lit'))\n  // your turn: light keys[k] and play scale[k]\n})\n\nlet stop = document.createElement('button')\nstop.textContent = 'stop'\nstop.onclick = () => loop.stop()\npage.append(stop)\n`,
          check: r => {
            if (!r.loops) return 'Keep the every( ) loop.';
            const t = r.tick(8);
            if (t.error) return t.error;
            if (t.length < 8) return 'The loop should play a note every tick: note(scale[k], 0.15).';
            return new Set(t.map(x => Math.round(x.freq))).size >= 3 ? true : 'It plays the same note each time: use scale[k].';
          },
          solution: `let scale = [60, 63, 65, 67, 70, 72, 75, 77]\nlet keys = []\n\nfor (let m of scale) {\n  let b = document.createElement('button')\n  b.className = 'key'\n  b.textContent = m\n  b.onclick = () => note(m, 0.3)\n  page.append(b)\n  keys.push(b)   // push: add to the end of a list\n}\n\nlet loop = every(0.2, i => {\n  let k = i % keys.length\n  keys.forEach(b => b.classList.remove('lit'))\n  keys[k].classList.add('lit')\n  note(scale[k], 0.15)\n})\n\nlet stop = document.createElement('button')\nstop.textContent = 'stop'\nstop.onclick = () => loop.stop()\npage.append(stop)\n`,
        },
      ],
      outro: `HTML, CSS and JavaScript together: a page that is an instrument. Save it from the playground and it's yours.`,
    },
    ...deepLessons,
    ...scoreLessons,
  ],

  playground: { bench: 'sound', lang: 'signal', file: 'sketch.js',
    about: `<p>Anything goes. Everything from the lessons is here: <code>print</code>, <code>tone</code>, <code>note</code>,
      <code>drum</code>, <code>sound</code>, <code>bytebeat</code>, <code>every</code>, <code>page</code>, <code>onKey</code>,
      <code>mtof</code>, <code>SR</code>. The starter is a little band to pull apart: change any number and run it again.</p>`,
    starter: `// a little band: every 0.2 seconds, one step. Pull it apart.
let scale = [0, 3, 5, 7, 10]          // minor pentatonic, steps above the root
let root = 57                         // A

function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}

function pad(r) {                     // a soft chord
  note(r, 3, 0, 0.25)
  note(r + 7, 3, 0, 0.2)
  note(r + 10, 3, 0, 0.2)
}

let loop = every(0.2, i => {
  if (i % 4 === 0) drum('kick')
  if (i % 8 === 4) drum('snare', 0, 0.6)
  drum('hat', 0, i % 2 ? 0.2 : 0.45)
  if (Math.random() < 0.55) note(root + 12 + pick(scale), 0.15, 0, 0.6)
  if (i % 16 === 0) pad(root + pick([0, 3, 5, -2]))
})

// a page with a stop button and a kick you can play by hand
let stop = document.createElement('button')
stop.textContent = 'stop the band'
stop.onclick = () => loop.stop()
page.append(stop)

let hit = document.createElement('button')
hit.textContent = 'kick'
hit.onclick = () => drum('kick')
page.append(hit)

// other things to try (remove the // to switch one on):
// bytebeat(t => t * (t >> 5 | t >> 8), 8)
// sound(n => Math.sin(2 * Math.PI * 220 * n / SR) * Math.exp(-n / SR * 3) * 0.5, 2)
// onKey(k => note(48 + 'zxcvbnm'.indexOf(k) * 2, 0.3))
` },

  puzzles: [
    { id: 'signal-octaves', title: 'three octaves', bench: 'sound', lang: 'signal',
      say: '<p>Play the same note in three octaves, one after another, using one variable.</p>',
      task: 'Three tones; each twice the frequency of the one before.',
      code: `let f = 110\n`,
      check: r => { const t = T(r).slice().sort((a, b) => a.at - b.at); return t.length >= 3 && t[1].freq === t[0].freq * 2 && t[2].freq === t[1].freq * 2 ? true : 'Each tone twice the last: f, f * 2, f * 4.'; },
      solution: `let f = 110\ntone(f, 0.4, 0)\ntone(f * 2, 0.4, 0.5)\ntone(f * 4, 0.4, 1)\n` },
    { id: 'signal-backwards', title: 'play it backwards', bench: 'sound', lang: 'signal',
      say: '<p>Here is a tune as a list. Play it last note first, using a loop (no retyping the numbers).</p>',
      task: 'Play <code>tune</code> in reverse, one note every 0.25 seconds.',
      code: `let tune = [60, 62, 64, 67, 69, 72]\n`,
      check: r => {
        const n = notes(r).map(midi);
        if (!/for\s*\(/.test(code(r))) return 'Use a for loop.';
        return n.join(',') === '72,69,67,64,62,60' ? true : 'I heard ' + (n.join(' ') || 'nothing') + '; I want 72 69 67 64 62 60.';
      },
      hints: ['Count down: <code>for (let i = tune.length - 1; i >= 0; i--)</code>', 'Or count up and use <code>tune[tune.length - 1 - i]</code>.'],
      solution: `let tune = [60, 62, 64, 67, 69, 72]\nfor (let i = 0; i < tune.length; i++) {\n  note(tune[tune.length - 1 - i], 0.2, i * 0.25)\n}\n` },
    { id: 'signal-floor', title: 'four on the floor', bench: 'sound', lang: 'signal',
      say: '<p>One loop of 16 steps (0.25 s each), three drums, decided by <code>if</code>.</p>',
      task: 'Kick on steps 0, 4, 8, 12. Snare on 4 and 12 as well. A hat on every odd step (1, 3, 5…).',
      code: `for (let i = 0; i < 16; i++) {\n  \n}\n`,
      check: r => {
        const at = k => drums(r, k).map(t => Math.round(t.at / 0.25)).sort((a, b) => a - b).join(',');
        if (at('kick') !== '0,4,8,12') return 'Kicks: steps 0, 4, 8, 12 (i % 4 === 0).';
        if (at('snare') !== '4,12') return 'Snares: steps 4 and 12 only (i % 8 === 4).';
        return at('hat') === '1,3,5,7,9,11,13,15' ? true : 'Hats on the odd steps: i % 2 === 1.';
      },
      solution: `for (let i = 0; i < 16; i++) {\n  if (i % 4 === 0) drum('kick', i * 0.25)\n  if (i % 8 === 4) drum('snare', i * 0.25)\n  if (i % 2 === 1) drum('hat', i * 0.25)\n}\n` },
    { id: 'signal-pluck', title: 'a plucked saw', bench: 'sound', lang: 'signal',
      say: '<p>Compute it yourself, sample by sample: a saw wave at 110 Hz that dies away like a plucked string.</p>',
      task: 'One <code>sound( )</code>: a 110 Hz saw times a falling envelope.',
      code: `sound(n => {\n  let t = n / SR\n  return 0\n}, 2)\n`,
      check: r => {
        if (!r.samples) return silentNote;
        if (r.info.rms < 0.02) return 'Silent so far: return a saw instead of 0.';
        if (!near(r.info.freq, 110, 5)) return `I hear about ${Math.round(r.info.freq)} Hz; I want 110.`;
        if (!near(r.info.jumps, 110, 20)) return 'That\'s not a saw: (110 * t) % 1 * 2 - 1.';
        return r.info.decay < 0.2 ? true : 'It doesn\'t fade: multiply by Math.exp(-t * 3).';
      },
      solution: `sound(n => {\n  let t = n / SR\n  return ((110 * t) % 1 * 2 - 1) * 0.4 * Math.exp(-t * 3)\n}, 2)\n` },
    { id: 'signal-crunch', title: 'more crunch', bench: 'sound', lang: 'signal',
      say: '<p>Bytebeat\'s grit comes from its slow clock. Make the classic formula even crunchier: <code>t</code> should count 4000 times a second instead of 8000.</p>',
      task: 'Write it with <code>sound( )</code> by hand, with a slower <code>t</code>.',
      code: `sound(n => {\n  let t = Math.floor(n / 6)\n  return ((t * (t >> 5 | t >> 8)) & 255) / 128 - 1\n}, 8)\n`,
      check: r => {
        if (!r.samples) return silentNote;
        return r.info.hold >= 11 && r.info.levels > 8 ? true : 'Each value should last twice as long: 48000 / 4000 = ?';
      },
      solution: `sound(n => {\n  let t = Math.floor(n / 12)\n  return ((t * (t >> 5 | t >> 8)) & 255) / 128 - 1\n}, 8)\n` },
    { id: 'signal-chordkeys', title: 'a chord button', bench: 'sound', lang: 'signal',
      say: '<p>On the page: three buttons for C, E and G, and a fourth that plays all three at once.</p>',
      task: 'Four buttons; one of them plays a three-note chord.',
      code: `// page.append( ... )\n`,
      check: r => {
        if (r.buttons < 4) return `${r.buttons} buttons; I want four.`;
        let single = 0, chord = false;
        for (let i = 0; i < r.buttons; i++) { const t = r.click(i); if (t.length === 1) single++; if (t.length >= 3 && times(t) === 1) chord = true; }
        if (single < 3) return 'Three of the buttons should each play one note.';
        return chord ? true : 'One button should play three notes together (all at 0).';
      },
      solution: `for (let m of [60, 64, 67]) {\n  let b = document.createElement('button')\n  b.textContent = m\n  b.onclick = () => note(m, 0.5)\n  page.append(b)\n}\nlet all = document.createElement('button')\nall.textContent = 'chord'\nall.onclick = () => {\n  note(60, 0.8)\n  note(64, 0.8)\n  note(67, 0.8)\n}\npage.append(all)\n` },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'the bench runs code and records tones', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('let a = 2\ntone(220 * a, 0.1)\nprint("x", a)');
      b.destroy();
      return r.ok && r.tones[0].freq === 440 && r.output === 'x 2' ? true : JSON.stringify(r);
    } },
    { name: 'errors point at the line', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('print(1)\nprint(nope)');
      b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'every( ) loops replay silently for checks', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('let l = every(0.25, i => note(60 + i, 0.1))');
      const t = r.tick(3); b.stop(); b.destroy();
      return r.loops === 1 && t.length === 3 && t[2].at === 0.5 && t[2].freq > t[0].freq ? true : JSON.stringify(t);
    } },
    { name: 'page buttons and keys can be clicked by checks', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run("let x = document.createElement('button')\nx.onclick = () => note(69)\npage.append(x)\nonKey(k => { if (k === 'a') note(60) })");
      const c = r.click(0), p = r.press('a'), q = r.press('q'); b.destroy();
      return r.buttons === 1 && c.length === 1 && Math.round(c[0].freq) === 440 && p.length === 1 && !q.length ? true : JSON.stringify([c, p, q]);
    } },
    { name: 'computed sound is analysed', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('sound(n => Math.sin(2 * Math.PI * 440 * n / SR))');
      b.destroy();
      return near(r.info.freq, 440, 2) ? true : 'freq ' + r.info.freq;
    } },
  ],

  links: [['viznut on bytebeat', 'http://countercomplex.blogspot.com/2011/10/algorithmic-symphonies-from-one-line-of.html'],
    ['MDN: JavaScript first steps', 'https://developer.mozilla.org/en-US/docs/Learn/JavaScript/First_steps'],
    ['MDN: Web Audio', 'https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API']],
};
