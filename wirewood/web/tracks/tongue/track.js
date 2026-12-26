// tongue: invent your own esolang. Each lesson builds a tiny language in JavaScript, one piece
// at a time; the bench (bench.js) tries your pieces on example programs, draws what they make
// and plays it. The finished pieces live in lang.js (the "kit"), which node tests.
import { tongueBench } from './bench.js';
import { GRID, walk } from './lang.js';
import { DEEP_LESSONS, DEEP_PUZZLES } from './lessons-deep.js';

const R = String.raw;
const pass = r => r.verdict === true ? true : (r.verdict || r.error || 'Press run first.');
const eq = (label, run, want) => ({ label, run, want });
const err = (label, run, throws = true) => ({ label, run, throws });
const ok = (label, run, test) => ({ label, run, test });
const heard = (f, grid, n = 32) => walk(f.step, grid, n).map(p => p.note).filter(n => typeof n === 'number');

// the editor: JavaScript's colours, plus the words these lessons use
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|class|this|break|continue|throw|await|async)\b/, 'k'],
  [/\b\d+(?:\.\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const TONGUE_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'continue', 'throw', 'new Error', 'true', 'false', 'null', 'undefined',
    'print', 'mtof', 'Number', 'length', 'push', 'pop', 'shift', 'unshift', 'split', 'slice', 'trim', 'includes', 'filter', 'endsWith',
    'NOTES', 'meaning', 'notes', 'tokenize', 'kind', 'pitch', 'run', 'WORDS', 'machine', 'stack', 'song', 'program',
    'GRID', 'move', 'turn', 'step', 'head', 'glyph', 'dream', 'LANG', 'count', 'chain'],
  snippets: { forof: 'for (let $ of ) {\n  \n}', for: 'for (let i = 0; i < $; i++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}',
    ife: 'if ($) {\n  \n} else {\n  \n}', while: 'while ($) {\n  \n}', throw: "throw new Error('$')", word: "'$': (stack, notes) => ," },
  comment: '//', pairs: '()[]{}""\'\'``',
};

// ------------------------------------------------------------------ code the lessons share
const TOKENIZE = R`function tokenize(text) {
  let tokens = []
  let word = ''
  let comment = false
  for (let ch of text) {
    if (ch === '\n') comment = false
    if (ch === ';') comment = true
    if (comment || ch === ' ' || ch === '\n') {
      if (word !== '') tokens.push(word)
      word = ''
    } else {
      word = word + ch
    }
  }
  if (word !== '') tokens.push(word)
  return tokens
}
`;
const PITCH = R`function pitch(token) {
  let p = NOTES[token[0]]
  for (let ch of token.slice(1)) {
    if (ch === "'") p = p + 12
    if (ch === ',') p = p - 12
  }
  return p
}
`;
const NOTES_LINE = `let NOTES = { c: 60, d: 62, e: 64, f: 65, g: 67, a: 69, b: 71 }\n`;

const MACHINE_TOP = R`let WORDS = {
  '+': (stack, notes) => stack.push(stack.pop() + stack.pop()),
`;
const MORE_WORDS = R`  '-': (stack, notes) => {
    let b = stack.pop()
    let a = stack.pop()
    stack.push(a - b)
  },
  '*': (stack, notes) => stack.push(stack.pop() * stack.pop()),
`;
const STACK_WORDS = R`  dup: (stack, notes) => {
    let a = stack.pop()
    stack.push(a, a)
  },
  swap: (stack, notes) => {
    let b = stack.pop()
    let a = stack.pop()
    stack.push(b, a)
  },
  drop: (stack, notes) => stack.pop(),
`;
const PLAY_WORDS = R`  play: (stack, notes) => notes.push(stack.pop()),
  rest: (stack, notes) => notes.push(null),
`;
const FOR_MACHINE = R`
function machine(text) {
  let stack = []
  let notes = []
  for (let t of text.trim().split(/\s+/)) {
    if (WORDS[t]) {
      WORDS[t](stack, notes)
    } else {
      stack.push(Number(t))
    }
  }
  return { stack, notes }
}
`;
const QUEUE_MACHINE = R`
function machine(text) {
  let stack = []
  let notes = []
  let tokens = text.trim().split(/\s+/)
  while (tokens.length > 0) {
    let t = tokens.shift()
    if (WORDS[t]) {
      WORDS[t](stack, notes)
    } else {
      stack.push(Number(t))
    }
  }
  return { stack, notes }
}
`;
const DEFS_MACHINE = R`
function machine(text) {
  let stack = []
  let notes = []
  let defs = {}
  let tokens = text.trim().split(/\s+/)
  while (tokens.length > 0) {
    let t = tokens.shift()
    if (t === ':') {
      let name = tokens.shift()
      let body = []
      while (tokens.length > 0 && tokens[0] !== ';') body.push(tokens.shift())
      tokens.shift()
      defs[name] = body
    } else if (defs[t]) {
      tokens.unshift(...defs[t])
    } else if (WORDS[t]) {
      WORDS[t](stack, notes)
    } else {
      stack.push(Number(t))
    }
  }
  return { stack, notes }
}
`;
const ALL_WORDS = MACHINE_TOP + MORE_WORDS + STACK_WORDS + PLAY_WORDS + '}\n';

const MOVE = R`function move(head, grid) {
  let w = grid[0].length
  let h = grid.length
  return {
    x: (head.x + head.dx + w) % w,
    y: (head.y + head.dy + h) % h,
    dx: head.dx,
    dy: head.dy,
  }
}
`;
const TURN = R`function turn(head, glyph) {
  if (glyph === '>') return { x: head.x, y: head.y, dx: 1, dy: 0 }
  if (glyph === '<') return { x: head.x, y: head.y, dx: -1, dy: 0 }
  if (glyph === '^') return { x: head.x, y: head.y, dx: 0, dy: -1 }
  if (glyph === 'v') return { x: head.x, y: head.y, dx: 0, dy: 1 }
  return head
}
`;
const STEP = R`function step(head, grid) {
  let glyph = grid[head.y][head.x]
  let note = NOTES[glyph]
  head = turn(head, glyph)
  head = move(head, grid)
  return { head, note }
}
`;
const H = (x, y, dx = 1, dy = 0) => ({ x, y, dx, dy });
const G3 = ['abcd', 'efgh', 'ijkl'];

const DREAM_DEMO = `; a dream, 19 november
the moon is e'
the tide is c
the gull is g'
tide . tide moon . gull moon tide`;

const TRACK = {
  id: 'tongue', name: 'tongue', tagline: 'invent your own esolang', glyph: 'λ', color: '#d68fc0', ink: '#2a0f22', order: 9, hp: 8,
  lang: 'tongue',
  languages: { tongue: TONGUE_LANG },
  css: 'tracks/tongue/style.css',
  about: `<p>Orca, Uxntal, Forth, Teletype, Befunge, Fish: every one of them is a small program that reads text and
    does what it says. That program is called an <b>interpreter</b>, and it isn't magic. Here you build several, each
    about thirty lines of JavaScript: a note language with rests and octave marks, a stack language that grows new words
    like Forth, a playhead walking a grid like Orca, and finally one of your own design, with its own reference card.</p>
    <p>Your own Sleepcousonique is the case study: a dream journal that became a patch language. It helps to have done
    the first few <b>signal</b> lessons (variables, loops, lists, functions) first.</p>`,
  benches: { lab: tongueBench },

  lessons: [
    // ---------------------------------------------------------------- 1
    {
      id: 'meaning', title: 'text into meaning', chapter: 'first languages', chapterNote: 'from words to an interpreter', minutes: 12, bench: 'lab',
      blurb: 'what a language is, and a first one in five lines',
      steps: [
        {
          say: `<p>A language is three things:</p>
            <ol><li><b>marks</b>: what you type</li><li><b>rules</b>: what the marks mean</li>
            <li><b>a machine</b>: a program that reads the marks and does what they mean</li></ol>
            <pre>the voice is sine 3      ; Sleepcousonique\n.D4C                     ; Orca\nCV 1 N 60                 ; Teletype\n60 dup 7 + play           ; a stack language (you'll build it)</pre>
            <p>Behind each line is a machine somebody wrote. You're going to write those machines. The one on the right reads
            note names and plays them: press <b>▶ hear it</b>.</p>`,
          lab: { demo: 'c e g e c', play: (f, d) => f.notes(d) },
        },
        {
          say: `<p>The first rule of any language: a word means something. JavaScript has a thing made for that, an
            <b>object</b>: names on the left, what they mean on the right, in curly brackets. It reads like CSS:</p>
            <pre>let NOTES = { c: 60, d: 62, e: 64 }\nNOTES['e']     // 64\nNOTES['q']     // undefined: not in there</pre>
            <p>The numbers are MIDI notes: 60 is middle C, each 1 is one piano key.</p>`,
          task: `Finish <code>NOTES</code> with <code>f: 65, g: 67, a: 69, b: 71</code>, then run.`,
          code: `// a word on the left, what it means on the right\nlet NOTES = { c: 60, d: 62, e: 64 }\n\nfunction meaning(word) {\n  return NOTES[word]\n}\n\nprint(meaning('e'))\n`,
          lab: { need: ['meaning'], demo: 'c d e f g a b', play: (f, d) => d.split(' ').map(f.meaning),
            cases: [eq("meaning('c') is 60", f => f.meaning('c'), 60), eq("meaning('e') is 64", f => f.meaning('e'), 64),
              eq("meaning('g') is 67", f => f.meaning('g'), 67), eq("meaning('b') is 71", f => f.meaning('b'), 71)] },
          check: pass,
          solution: `// a word on the left, what it means on the right\nlet NOTES = { c: 60, d: 62, e: 64, f: 65, g: 67, a: 69, b: 71 }\n\nfunction meaning(word) {\n  return NOTES[word]\n}\n\nprint(meaning('e'))\n`,
        },
        {
          say: `<p>A program is many words. <code>'c e g'.split(' ')</code> cuts text at every space and gives a list:
            <code>['c', 'e', 'g']</code>. Walk that list, look each word up, and collect the answers.</p>
            <p><code>NOTES</code> and <code>meaning</code> from the last step are already here for you.</p>`,
          task: `Inside the loop, <code>push</code> the meaning of each word onto <code>out</code>.`,
          code: `function notes(text) {\n  let out = []\n  for (let word of text.split(' ')) {\n    // your turn\n  }\n  return out\n}\n\nprint(notes('c e g'))\n`,
          lab: { kit: ['NOTES', 'meaning'], need: ['notes'], demo: 'e d c d e e e', play: (f, d) => f.notes(d),
            cases: [eq("notes('c e g')", f => f.notes('c e g'), [60, 64, 67]), eq("notes('g')", f => f.notes('g'), [67]),
              eq("notes('a b c')", f => f.notes('a b c'), [69, 71, 60])] },
          check: pass,
          hints: ['<code>out.push(meaning(word))</code>'],
          solution: `function notes(text) {\n  let out = []\n  for (let word of text.split(' ')) {\n    out.push(meaning(word))\n  }\n  return out\n}\n\nprint(notes('c e g'))\n`,
        },
        {
          quiz: { q: `What does <code>notes('c  e')</code> give (with <b>two</b> spaces)?`,
            options: ['<code>[60, 64]</code>', '<code>[60, undefined, 64]</code>', 'an error'], answer: 1,
            why: 'Between the two spaces sits an empty word, <code>\'\'</code>, and <code>NOTES[\'\']</code> is undefined. Real languages fix this with a <b>tokenizer</b>: next lesson.' },
        },
        {
          say: `<p>Your first language feature: silence. Let a full stop mean a <b>rest</b>. In JavaScript "nothing here, on
            purpose" is <code>null</code>. Add one line to <code>meaning</code>, before the lookup:</p>
            <pre>if (word === '.') return null</pre>
            <p><code>===</code> asks "is it the same as?". A <code>return</code> leaves the function straight away.</p>`,
          task: `Teach <code>meaning</code> that <code>.</code> is a rest.`,
          code: NOTES_LINE + `\nfunction meaning(word) {\n  return NOTES[word]\n}\n\nfunction notes(text) {\n  let out = []\n  for (let word of text.split(' ')) {\n    out.push(meaning(word))\n  }\n  return out\n}\n`,
          lab: { need: ['meaning', 'notes'], demo: 'c e g . g e c .', play: (f, d) => f.notes(d),
            cases: [eq("notes('c . g')", f => f.notes('c . g'), [60, null, 67]), eq("notes('. .')", f => f.notes('. .'), [null, null]),
              eq('notes still work', f => f.notes('e d c'), [64, 62, 60])] },
          check: pass,
          solution: NOTES_LINE + `\nfunction meaning(word) {\n  if (word === '.') return null\n  return NOTES[word]\n}\n\nfunction notes(text) {\n  let out = []\n  for (let word of text.split(' ')) {\n    out.push(meaning(word))\n  }\n  return out\n}\n`,
        },
      ],
      outro: `Marks, rules, a machine: you made all three. Everything after this is the same idea, growing.`,
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'tokens', title: 'cutting text into tokens', minutes: 15, bench: 'lab',
      blurb: 'a tokenizer, one character at a time, with comments and token kinds',
      steps: [
        {
          say: `<p>Before a machine can understand a program it cuts the text into <b>tokens</b>: the smallest pieces that mean
            something. Spaces and comments vanish; <code>c'</code> stays one token. The cutter is the <b>tokenizer</b>.</p>
            <p>Sleepcousonique's tokenizer has to notice that <code>-40&gt;</code> is one token (a cord at 40%) while
            <code>-40</code> alone is a number. Your guide says it best:</p>
            <div class="aside">Look ahead, decide, and consume. Nearly every tokenizer is a loop of "what does this character start?"</div>
            <p>On the right, the finished tokenizer on a small program. Each token is underlined by its kind.</p>`,
          lab: { demo: "c e  g\n. c' g x2  ; a comment", tokens: (f, d) => f.tokenize(d) },
        },
        {
          say: `<p><code>for (let ch of text)</code> walks a string one character at a time. Keep the word you're building
            in <code>word</code>; when a space (or a new line, <code>'\\n'</code>) arrives, the word is finished.</p>
            <p><code>||</code> means "or". <code>!==</code> means "is not the same as".</p>`,
          task: `Fill in the space branch: if <code>word</code> isn't empty, push it onto <code>tokens</code>; then empty <code>word</code>.`,
          code: R`function tokenize(text) {
  let tokens = []
  let word = ''
  for (let ch of text) {
    if (ch === ' ' || ch === '\n') {
      // your turn: a space ends a word
    } else {
      word = word + ch
    }
  }
  if (word !== '') tokens.push(word)     // the last word has no space after it
  return tokens
}

print(tokenize('c e g'))
`,
          lab: { need: ['tokenize'], demo: "c e   g\nc' g,", tokens: (f, d) => f.tokenize(d),
            cases: [eq("tokenize('c e g')", f => f.tokenize('c e g'), ['c', 'e', 'g']), eq('three spaces in a row', f => f.tokenize('c   e'), ['c', 'e']),
              eq('a new line', f => f.tokenize('c\ne'), ['c', 'e']), eq('nothing at all', f => f.tokenize(''), []),
              eq('octave marks stay with their note', f => f.tokenize("c' g,"), ["c'", 'g,'])] },
          check: pass,
          hints: ['<code>if (word !== \'\') tokens.push(word)</code> then <code>word = \'\'</code>'],
          solution: R`function tokenize(text) {
  let tokens = []
  let word = ''
  for (let ch of text) {
    if (ch === ' ' || ch === '\n') {
      if (word !== '') tokens.push(word)
      word = ''
    } else {
      word = word + ch
    }
  }
  if (word !== '') tokens.push(word)     // the last word has no space after it
  return tokens
}

print(tokenize('c e g'))
`,
        },
        {
          say: `<p>Comments, Sleepcousonique style: from <code>;</code> to the end of the line, the machine doesn't listen.
            A <b>flag</b> remembers whether we're inside one: a variable that's <code>true</code> or <code>false</code>.</p>
            <ul><li>a <code>;</code> turns it on</li><li>a new line turns it off</li>
            <li>while it's on, every character counts as a space</li></ul>`,
          task: `Add the comment flag so <code>; anything</code> disappears.`,
          code: R`function tokenize(text) {
  let tokens = []
  let word = ''
  let comment = false
  for (let ch of text) {
    // your turn: switch comment on at ';' and off at '\n'
    if (ch === ' ' || ch === '\n') {
      if (word !== '') tokens.push(word)
      word = ''
    } else {
      word = word + ch
    }
  }
  if (word !== '') tokens.push(word)
  return tokens
}
`,
          lab: { need: ['tokenize'], demo: "; my first song\nc e g  ; up\ng e c  ; and down", tokens: (f, d) => f.tokenize(d),
            cases: [eq("tokenize('c ; d e')", f => f.tokenize('c ; d e'), ['c']), eq('the comment ends at the line', f => f.tokenize('c ; hi\ne'), ['c', 'e']),
              eq('a line that is only a comment', f => f.tokenize('; only a note'), []), eq('a ; right after a word', f => f.tokenize('c;d'), ['c']),
              eq('plain notes still work', f => f.tokenize('c e g'), ['c', 'e', 'g'])] },
          check: pass,
          hints: ['Two lines at the top of the loop: <code>if (ch === \'\\n\') comment = false</code> and <code>if (ch === \';\') comment = true</code>.',
            'Then make the space branch fire for comments too: <code>if (comment || ch === \' \' || ch === \'\\n\')</code>.'],
          solution: TOKENIZE,
        },
        {
          say: `<p>Tokens come in <b>kinds</b>. The machine needs to know a note from a rest from a repeat (<code>x3</code>
            will mean "three times"). A small function decides:</p>
            <ul><li><code>token[0]</code> is the first character</li>
            <li><code>'abcdefg'.includes(token[0])</code> asks "is it one of these?"</li></ul>
            <p>Your <code>tokenize</code> is ready to use here, and the strip on the right colours each token with
            <i>your</i> <code>kind</code>.</p>`,
          task: `Finish <code>kind</code>: <code>x</code> followed by a number is <code>'repeat'</code>; a letter a to g is <code>'note'</code>.`,
          code: `function kind(token) {\n  if (token === '.') return 'rest'\n  // your turn\n  return 'unknown'\n}\n`,
          lab: { kit: ['tokenize'], need: ['kind'], demo: "c e g . x2 c' q", tokens: (f, d) => f.tokenize(d),
            cases: [eq("kind('.')", f => f.kind('.'), 'rest'), eq("kind('c')", f => f.kind('c'), 'note'), eq("kind(\"g'\")", f => f.kind("g'"), 'note'),
              eq("kind('x3')", f => f.kind('x3'), 'repeat'), eq("kind('q')", f => f.kind('q'), 'unknown')] },
          check: pass,
          solution: `function kind(token) {\n  if (token === '.') return 'rest'\n  if (token[0] === 'x') return 'repeat'\n  if ('abcdefg'.includes(token[0])) return 'note'\n  return 'unknown'\n}\n`,
        },
        {
          quiz: { q: `How many tokens does your tokenizer find in this?<pre>c e ; g a\nb</pre>`, options: ['2', '3', '5'], answer: 1,
            why: '<code>c</code>, <code>e</code>, and <code>b</code> on the next line: the comment swallowed <code>g a</code>.' },
        },
      ],
      outro: `A tokenizer: the first stage of every compiler, from uxnasm to clang.`,
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'interpreter', title: 'an interpreter', minutes: 16, bench: 'lab',
      blurb: 'tokens become notes: rests, octave marks, repeats, and kind error messages',
      steps: [
        {
          say: `<p>The <b>interpreter</b> walks the tokens and does what each kind says. Ours gives back a list of notes,
            <code>null</code> for a rest:</p>
            <pre>c   e   g   .     c'  g   x2</pre>
            <pre>60  64  67  null  72  67  67</pre>
            <p>Four rules: a letter is a note, <code>'</code> is an octave up, <code>,</code> an octave down,
            <code>x2</code> plays the last thing again until there are two. That's a language.</p>`,
          lab: { demo: "c e g . c' . g x2 e, .", tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)) },
        },
        {
          say: `<p>Start with notes and rests. <code>NOTES</code> and your <code>tokenize</code> are here already.</p>`,
          task: `Fill in both branches: a rest pushes <code>null</code>; a note pushes <code>NOTES[t]</code>.`,
          code: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      // a rest\n    } else {\n      // a note\n    }\n  }\n  return out\n}\n`,
          lab: { kit: ['NOTES', 'tokenize'], need: ['run'], demo: 'e d c d e e e . d d d . e g g .', tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)),
            cases: [eq("run(['c', 'e', 'g'])", f => f.run(['c', 'e', 'g']), [60, 64, 67]), eq("run(['c', '.', 'g'])", f => f.run(['c', '.', 'g']), [60, null, 67]),
              eq('a whole tune', f => f.run(f.tokenize('e d c d e e e')), [64, 62, 60, 62, 64, 64, 64])] },
          check: pass,
          solution: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else {\n      out.push(NOTES[t])\n    }\n  }\n  return out\n}\n`,
        },
        {
          say: `<p>Octave marks. <code>pitch</code> looks up the first character, then walks the rest:
            <code>token.slice(1)</code> is everything after the first character. Each <code>'</code> adds 12 (an octave),
            each <code>,</code> takes 12 away.</p>`,
          task: `Finish <code>pitch</code>, then make <code>run</code> use <code>pitch(t)</code> instead of <code>NOTES[t]</code>.`,
          code: `function pitch(token) {\n  let p = NOTES[token[0]]\n  for (let ch of token.slice(1)) {\n    // your turn\n  }\n  return p\n}\n\nfunction run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else {\n      out.push(NOTES[t])\n    }\n  }\n  return out\n}\n`,
          lab: { kit: ['NOTES', 'tokenize'], need: ['pitch', 'run'], demo: "c g c' g' c'' . c, g, c", tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)),
            cases: [eq("pitch('c')", f => f.pitch('c'), 60), eq("pitch(\"c'\")", f => f.pitch("c'"), 72), eq("pitch(\"g''\")", f => f.pitch("g''"), 91),
              eq("pitch('a,')", f => f.pitch('a,'), 57), eq("run uses pitch: run(['c', \"c'\"])", f => f.run(['c', "c'"]), [60, 72])] },
          check: pass,
          hints: ["<code>if (ch === \"'\") p = p + 12</code>, and the same for <code>','</code> going down."],
          solution: PITCH + `\nfunction run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else {\n      out.push(pitch(t))\n    }\n  }\n  return out\n}\n`,
        },
        {
          say: `<p>Repeats: <code>x3</code> means "the last thing, three times in all". Three new pieces:</p>
            <ul><li><code>Number(t.slice(1))</code>: the text after the x, as a number</li>
            <li><code>out[out.length - 1]</code>: the last thing in the list so far</li>
            <li>a counting loop pushes it <code>times - 1</code> more times (it's already there once)</li></ul>`,
          task: `Fill in the repeat branch.`,
          code: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else if (t[0] === 'x') {\n      let times = Number(t.slice(1))\n      let last = out[out.length - 1]\n      // your turn\n    } else {\n      out.push(pitch(t))\n    }\n  }\n  return out\n}\n`,
          lab: { kit: ['NOTES', 'tokenize', 'pitch'], need: ['run'], demo: 'c x2 e x2 g x4 . x2 g x2 e x2 c x4', tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)),
            cases: [eq("run(['c', 'x3'])", f => f.run(['c', 'x3']), [60, 60, 60]), eq("run(['c', 'e', 'x2', 'g'])", f => f.run(['c', 'e', 'x2', 'g']), [60, 64, 64, 67]),
              eq('rests repeat too', f => f.run(['.', 'x2']), [null, null]), eq('x1 changes nothing', f => f.run(['d', 'x1']), [62])] },
          check: pass,
          hints: ['<code>for (let k = 1; k &lt; times; k++) out.push(last)</code>'],
          solution: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else if (t[0] === 'x') {\n      let times = Number(t.slice(1))\n      let last = out[out.length - 1]\n      for (let k = 1; k < times; k++) out.push(last)\n    } else {\n      out.push(pitch(t))\n    }\n  }\n  return out\n}\n`,
        },
        {
          say: `<p>What should <code>q</code> do? Right now it quietly becomes <code>undefined</code>, which is the worst answer.
            A good language stops and says what's wrong, in its own voice. Your guide:</p>
            <div class="aside">Sleepcousonique says <i>"nothing called 'hal' lives here"</i>, <i>"the house is full"</i> when memory
            runs out… Writing good error messages is half the work of a friendly language.</div>
            <p><code>throw new Error('message')</code> stops everything and shows the message.</p>`,
          task: `When a token isn't a note letter, <code>throw</code> an error that names the token.`,
          code: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else if (t[0] === 'x') {\n      let times = Number(t.slice(1))\n      let last = out[out.length - 1]\n      for (let k = 1; k < times; k++) out.push(last)\n    } else {\n      // your turn: is NOTES[t[0]] undefined? then throw\n      out.push(pitch(t))\n    }\n  }\n  return out\n}\n\nprint(run(tokenize('c e q')))\n`,
          lab: { kit: ['NOTES', 'tokenize', 'pitch'], need: ['run'], demo: 'c e g . c x2', tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)),
            cases: [err("run(['c', 'q']) stops and names the q", f => f.run(['c', 'q']), 'q'), err('so does a word like zap', f => f.run(['zap']), 'zap'),
              eq('good programs still play', f => f.run(['c', '.', "g'"]), [60, null, 79])] },
          check: pass,
          hints: ["<code>if (NOTES[t[0]] === undefined) throw new Error(\"I don't know '\" + t + \"'\")</code>"],
          solution: `function run(tokens) {\n  let out = []\n  for (let t of tokens) {\n    if (t === '.') {\n      out.push(null)\n    } else if (t[0] === 'x') {\n      let times = Number(t.slice(1))\n      let last = out[out.length - 1]\n      for (let k = 1; k < times; k++) out.push(last)\n    } else {\n      if (NOTES[t[0]] === undefined) throw new Error("I don't know '" + t + "', is it a note from a to g?")\n      out.push(pitch(t))\n    }\n  }\n  return out\n}\n`,
        },
        {
          quiz: { q: `In your language, where does the meaning of <code>c'</code> (an octave up) actually live?`,
            options: ['in the text you typed', 'in the tokenizer', 'in the interpreter (pitch)'], answer: 2,
            why: 'The text is just marks, and the tokenizer only cuts. Meaning lives in the machine that runs it: change pitch and every program means something new.' },
        },
      ],
      outro: `Tokenizer, interpreter, error messages: the whole pipeline. Orca and Teletype are this, with more rules.`,
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'stack', title: 'a stack machine', chapter: 'your own shape', chapterNote: 'stacks, words, grids, design', minutes: 18, bench: 'lab',
      blurb: 'numbers on a stack, words that take them off: Forth in 30 lines',
      steps: [
        {
          say: `<p>Forth, PostScript and Uxntal share one idea: the <b>stack</b>, a pile of numbers like a pile of plates.
            A number goes on top. A word takes numbers off the top, works, and puts the answer back.</p>
            <pre>2 3 + 4 *</pre>
            <p>2 on, 3 on; <code>+</code> takes 3 and 2 off and puts 5 on; 4 on; <code>*</code> makes 20. No brackets, no
            "order of operations": just left to right. The word comes <i>after</i> its numbers.</p>
            <p>On the right, the stack after every word. Your <code>nib.fs</code> (the 8-bit VM in the esolang guide) is this
            idea in Forth.</p>`,
          lab: { demo: '2 3 + 4 *', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true },
        },
        {
          say: `<p>The machine: cut the text into words, and for each one, if it's in <code>WORDS</code> run it, otherwise it's a
            number, so push it.</p>
            <ul><li><code>stack.push(x)</code> puts x on top (the end of the list); <code>stack.pop()</code> takes the top off and gives it back</li>
            <li><code>text.trim().split(/\\s+/)</code>: trim the ends, cut at any run of spaces or new lines (<code>/\\s+/</code> is a pattern meaning just that)</li>
            <li><code>WORDS</code> holds little functions: each gets the stack (and a notes list, for later)</li>
            <li><code>Number('60')</code> turns the text 60 into the number 60</li></ul>`,
          task: `In the <code>else</code>, push <code>Number(t)</code> onto the stack.`,
          code: MACHINE_TOP + '}\n' + R`
function machine(text) {
  let stack = []
  let notes = []
  for (let t of text.trim().split(/\s+/)) {
    if (WORDS[t]) {
      WORDS[t](stack, notes)
    } else {
      // your turn: t is a number written as text
    }
  }
  return { stack, notes }
}

print(machine('2 3 +'))
`,
          lab: { need: ['machine'], demo: '1 2 3 + +', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true,
            cases: [eq("machine('2 3').stack", f => f.machine('2 3').stack, [2, 3]), eq("machine('2 3 +').stack", f => f.machine('2 3 +').stack, [5]),
              eq("machine('1 2 3 + +').stack", f => f.machine('1 2 3 + +').stack, [6])] },
          check: pass,
          solution: MACHINE_TOP + '}\n' + FOR_MACHINE + `\nprint(machine('2 3 +'))\n`,
        },
        {
          say: `<p>Subtraction has an order: <code>10 3 -</code> should be 7. The top of the stack is the 3 (it came last), so
            pop it first, as <code>b</code>, then pop <code>a</code>, then push <code>a - b</code>:</p>
            <pre>'-': (stack, notes) => {\n  let b = stack.pop()\n  let a = stack.pop()\n  stack.push(a - b)\n},</pre>`,
          task: `Add <code>-</code> and <code>*</code> to <code>WORDS</code>.`,
          code: MACHINE_TOP + '  // your turn\n}\n' + FOR_MACHINE,
          lab: { need: ['machine'], demo: '2 3 4 * +', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true,
            cases: [eq("'10 3 -' leaves 7", f => f.machine('10 3 -').stack, [7]), eq("'4 5 *' leaves 20", f => f.machine('4 5 *').stack, [20]),
              eq("'2 3 4 * +' leaves 14", f => f.machine('2 3 4 * +').stack, [14]), eq("'1 2 - 3 *' leaves -3", f => f.machine('1 2 - 3 *').stack, [-3])] },
          check: pass,
          solution: MACHINE_TOP + MORE_WORDS + '}\n' + FOR_MACHINE,
        },
        {
          say: `<p>Forth's famous stack words just move plates around:</p>
            <table><tr><td><code>dup</code></td><td>copy the top: <code>5</code> → <code>5 5</code></td></tr>
            <tr><td><code>swap</code></td><td>swap the top two: <code>1 2</code> → <code>2 1</code></td></tr>
            <tr><td><code>drop</code></td><td>throw the top away: <code>1 2</code> → <code>1</code></td></tr></table>
            <p><code>stack.push(a, a)</code> pushes two things at once.</p>`,
          task: `Add <code>dup</code>, <code>swap</code> and <code>drop</code>.`,
          code: MACHINE_TOP + MORE_WORDS + '  // your turn\n}\n' + FOR_MACHINE,
          lab: { need: ['machine'], demo: '3 dup * 1 swap - dup drop', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true,
            cases: [eq("'5 dup' leaves 5 5", f => f.machine('5 dup').stack, [5, 5]), eq("'1 2 swap' leaves 2 1", f => f.machine('1 2 swap').stack, [2, 1]),
              eq("'1 2 drop' leaves 1", f => f.machine('1 2 drop').stack, [1]), eq("'3 dup *' squares: 9", f => f.machine('3 dup *').stack, [9])] },
          check: pass,
          solution: MACHINE_TOP + MORE_WORDS + STACK_WORDS + '}\n' + FOR_MACHINE,
        },
        {
          say: `<p>Now make it sing. <code>play</code> takes the top number off the stack and puts it on the <code>notes</code>
            list (a MIDI note). <code>rest</code> puts <code>null</code> there. Then arithmetic becomes harmony:</p>
            <pre>60 dup play 4 + dup play 3 + play</pre><p>plays 60, 64, 67: a chord built from intervals.</p>`,
          task: `Add <code>play</code> and <code>rest</code>.`,
          code: MACHINE_TOP + MORE_WORDS + STACK_WORDS + '  // your turn\n}\n' + FOR_MACHINE,
          lab: { need: ['machine'], demo: '60 dup play 4 + dup play 3 + dup play 5 + play rest 72 dup play 5 - dup play 4 - play', kinds: 'stack',
            tokens: (f, d) => d.split(' '), stack: true, play: (f, d) => f.machine(d).notes,
            cases: [eq("'60 play 64 play'", f => f.machine('60 play 64 play').notes, [60, 64]), eq("'60 dup play 7 + play'", f => f.machine('60 dup play 7 + play').notes, [60, 67]),
              eq('rest is a gap', f => f.machine('60 play rest 67 play').notes, [60, null, 67]), eq('play takes the note off the stack', f => f.machine('60 play').stack, [])] },
          check: pass,
          solution: ALL_WORDS + FOR_MACHINE,
        },
        {
          quiz: { q: `What is on the stack after <code>1 2 swap dup</code>?`, options: ['<code>1 2 2</code>', '<code>2 1 1</code>', '<code>2 1 2</code>'], answer: 1,
            why: 'swap makes 2 1, then dup copies the top (1): 2 1 1.' },
        },
      ],
      outro: `A stack machine in thirty lines. It's how the Uxn computer, PostScript printers and every Forth work inside.`,
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'words', title: 'new words', minutes: 18, bench: 'lab',
      blurb: 'definitions with : name ... ; so your language can grow',
      steps: [
        {
          say: `<p>Forth's best trick: you can teach it new words, in Forth.</p>
            <pre>: square  dup * ;\n3 square        ( leaves 9 )</pre>
            <p><code>:</code> starts a definition, the next token is its name, everything up to <code>;</code> is what it means.
            Your <code>pebble.fs</code> is built entirely this way:</p>
            <pre>: every ( n -- flag )  t swap mod 0= ;    \\ true every n ticks</pre>
            <p>A language that lets you add words grows with you: you stop writing in it and start writing <i>your own</i>
            language on top. On the right: two words, <code>twice</code> and <code>arp</code>, then a tune made from them.</p>`,
          lab: { demo: ': twice dup + ; : arp dup play 4 + dup play 3 + play ; 60 arp 3 twice 59 + arp', kinds: 'stack', tokens: (f, d) => d.split(' '),
            stack: true, play: (f, d) => f.machine(d).notes },
        },
        {
          say: `<p>To run a word's body, the machine needs to slip its tokens in at the front of the queue. A
            <code>for</code> loop can't do that, so switch to a <b>queue</b>:</p>
            <ul><li><code>while (tokens.length > 0)</code>: keep going while there are tokens left</li>
            <li><code>tokens.shift()</code>: take the first token off the front and give it back</li></ul>`,
          task: `Rewrite <code>machine</code> with a <code>while</code> loop and <code>tokens.shift()</code>.`,
          code: ALL_WORDS + FOR_MACHINE,
          lab: { need: ['machine'], demo: '60 dup play 7 + play', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true, play: (f, d) => f.machine(d).notes,
            cases: [ok('it takes tokens off the front with shift( )', (f, code) => /\.shift\(\)/.test(code) && /while\s*\(/.test(code), v => v || 'Use while (tokens.length > 0) and let t = tokens.shift().'),
              eq("'2 3 +' still leaves 5", f => f.machine('2 3 +').stack, [5]), eq('and it still plays', f => f.machine('60 play 64 play').notes, [60, 64])] },
          check: pass,
          hints: ['<code>let tokens = text.trim().split(/\\s+/)</code> before the loop, then <code>let t = tokens.shift()</code> as the first line inside.'],
          solution: ALL_WORDS + QUEUE_MACHINE,
        },
        {
          say: `<p>Definitions. Keep a <code>defs</code> object: word name → list of tokens. Three branches:</p>
            <ul><li><code>t === ':'</code>: take the name, then take tokens into <code>body</code> until <code>;</code>, drop the
            <code>;</code>, save <code>defs[name] = body</code></li>
            <li><code>defs[t]</code> exists: put its body back at the front with <code>tokens.unshift(...defs[t])</code>
            (the <code>...</code> spreads the list out into separate tokens)</li>
            <li>otherwise, what the machine did before</li></ul>`,
          task: `Fill in the <code>:</code> branch.`,
          code: ALL_WORDS + R`
function machine(text) {
  let stack = []
  let notes = []
  let defs = {}
  let tokens = text.trim().split(/\s+/)
  while (tokens.length > 0) {
    let t = tokens.shift()
    if (t === ':') {
      // your turn: the name, then the body up to ';'
    } else if (defs[t]) {
      tokens.unshift(...defs[t])
    } else if (WORDS[t]) {
      WORDS[t](stack, notes)
    } else {
      stack.push(Number(t))
    }
  }
  return { stack, notes }
}
`,
          lab: { need: ['machine'], demo: ': arp dup play 4 + dup play 3 + play ; 60 arp 65 arp 67 arp', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true,
            play: (f, d) => f.machine(d).notes,
            cases: [eq("': twice dup + ; 3 twice' leaves 6", f => f.machine(': twice dup + ; 3 twice').stack, [6]),
              eq("': up 12 + ; 48 up up' leaves 72", f => f.machine(': up 12 + ; 48 up up').stack, [72]),
              eq('an arp word plays chords', f => f.machine(': arp dup play 4 + dup play 3 + play ; 60 arp 65 arp').notes, [60, 64, 67, 65, 69, 72]),
              eq('words can use words', f => f.machine(': a 1 ; : b a a + ; b').stack, [2])] },
          check: pass,
          hints: ['<code>let name = tokens.shift()</code> and <code>let body = []</code>',
            "<code>while (tokens.length > 0 &amp;&amp; tokens[0] !== ';') body.push(tokens.shift())</code>, then one more <code>tokens.shift()</code> for the <code>;</code>, then <code>defs[name] = body</code>"],
          solution: ALL_WORDS + DEFS_MACHINE,
        },
        {
          say: `<p>Now try <code>: forever forever ;</code> then <code>forever</code>. The word puts itself back in the queue,
            forever. (Wirewood would stop it after a while, but a language should know better.) Give the machine a
            <b>budget</b>: a number of steps it may take, counted down each time round.</p>
            <pre>let budget = 10000\n...\nbudget = budget - 1\nif (budget &lt; 0) throw new Error('this program never ends')</pre>`,
          task: `Add a budget to the <code>while</code> loop, with that exact message.`,
          code: ALL_WORDS + DEFS_MACHINE,
          lab: { need: ['machine'], demo: ': forever forever ; forever',
            cases: [err('the forever word stops with "this program never ends"', f => f.machine(': forever forever ; forever'), 'never ends'),
              eq('normal programs still run', f => f.machine(': up 12 + ; 48 up').stack, [60])] },
          check: pass,
          solution: ALL_WORDS + DEFS_MACHINE.replace("  let tokens = text.trim().split(/\\s+/)\n", "  let tokens = text.trim().split(/\\s+/)\n  let budget = 10000\n")
            .replace("    let t = tokens.shift()\n", "    budget = budget - 1\n    if (budget < 0) throw new Error('this program never ends')\n    let t = tokens.shift()\n"),
        },
        {
          say: `<p>Your machine is finished; here it is ready to use. Write a piece <i>in</i> it. Make words for your
            phrases (an arpeggio, a fall, a pattern) and then the song is just their names. Strings in single quotes can't
            cross lines, so glue lines together with <code>+</code>.</p>`,
          task: `Write <code>song</code>: at least eight notes, and at least one word of your own.`,
          code: `let song = ': arp dup play 4 + dup play 3 + play ;\\n' +\n  '60 arp'\n`,
          lab: { kit: ['machine'], need: ['song'], demo: f => f.song, kinds: 'stack', tokens: (f, d) => String(d).trim().split(/\s+/), stack: true,
            play: (f, d) => f.machine(d).notes,
            cases: [ok('it plays at least 8 notes', f => f.machine(f.song).notes.length, n => n >= 8 || `it plays ${n}`),
              ok('it defines at least one word', f => f.song.includes(':'), v => v || 'add a : name ... ; definition')] },
          check: pass,
          solution: `let song = ': arp dup play 4 + dup play 3 + play ;\\n' +\n  ': fall dup play 2 - dup play 1 - play ;\\n' +\n  '60 arp rest 67 fall 57 arp rest 64 fall'\n`,
        },
        {
          quiz: { q: `After running <code>: up 12 + ;</code>, what's in <code>defs</code>?`,
            options: ["<code>{ up: ['12', '+'] }</code>", '<code>{ up: 12 }</code>', 'nothing until you use <code>up</code>'], answer: 0,
            why: 'The definition saves the tokens themselves, not a result. They only run when <code>up</code> is used, each time fresh.' },
        },
      ],
      outro: `Your language can now grow its own vocabulary. That's the whole philosophy of Forth (and of pebble.fs).`,
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'grid', title: 'a language on a grid', minutes: 18, bench: 'lab',
      blurb: 'a playhead walking a 2-D program, Befunge and Orca style',
      steps: [
        {
          say: `<p>Programs don't have to be lines. In <b>Befunge</b> (Chris Pressey, 1993) a program is a grid, and the
            machine's playhead walks across it; arrows <code>&gt; &lt; ^ v</code> turn it. <b>Orca</b> (Hundred Rabbits, 2018)
            fills the grid with letters that are little machines, and your Orca Seaflake runs one on the Teletype.</p>
            <p>Ours: the playhead starts top left, moving right. Each step it reads the glyph under it: a note letter plays,
            an arrow turns, <code>.</code> does nothing. Then it moves one cell. Off one edge, it comes back on the other.</p>
            <p>Press <b>▶ hear it</b> and watch it go round.</p>`,
          lab: { grid: true },
        },
        {
          say: `<p>The playhead is an object: where it is (<code>x</code>, <code>y</code>) and which way it's going
            (<code>dx</code>, <code>dy</code>: 1 is right or down, -1 left or up, 0 not that way).</p>
            <p>Moving adds the direction. To wrap at the edges use <code>%</code>: <code>(x + dx + w) % w</code>. The extra
            <code>+ w</code> makes -1 come out as <code>w - 1</code> (the far edge) instead of -1.</p>`,
          task: `Make <code>move</code> wrap around the edges.`,
          code: `function move(head, grid) {\n  let w = grid[0].length     // how wide\n  let h = grid.length        // how tall\n  return {\n    x: head.x + head.dx,\n    y: head.y + head.dy,\n    dx: head.dx,\n    dy: head.dy,\n  }\n}\n`,
          lab: { need: ['move'],
            cases: [eq('one step right', f => f.move(H(0, 0), G3), H(1, 0)), eq('off the right edge, back on the left', f => f.move(H(3, 0), G3), H(0, 0)),
              eq('off the left edge', f => f.move(H(0, 1, -1, 0), G3), H(3, 1, -1, 0)), eq('off the bottom', f => f.move(H(2, 2, 0, 1), G3), H(2, 0, 0, 1)),
              eq('off the top', f => f.move(H(1, 0, 0, -1), G3), H(1, 2, 0, -1))] },
          check: pass,
          solution: MOVE,
        },
        {
          say: `<p>Turning gives back a playhead in the same place, going a new way. Anything that isn't an arrow leaves it as it was.</p>`,
          task: `Add <code>&lt;</code> (left), <code>^</code> (up: <code>dy: -1</code>) and <code>v</code> (down).`,
          code: `function turn(head, glyph) {\n  if (glyph === '>') return { x: head.x, y: head.y, dx: 1, dy: 0 }\n  // your turn\n  return head\n}\n`,
          lab: { need: ['turn'],
            cases: [eq("'<' goes left", f => f.turn(H(2, 1), '<'), H(2, 1, -1, 0)), eq("'^' goes up", f => f.turn(H(2, 1), '^'), H(2, 1, 0, -1)),
              eq("'v' goes down", f => f.turn(H(2, 1), 'v'), H(2, 1, 0, 1)), eq("'.' changes nothing", f => f.turn(H(2, 1, 0, 1), '.'), H(2, 1, 0, 1)),
              eq("'c' changes nothing", f => f.turn(H(0, 0, -1, 0), 'c'), H(0, 0, -1, 0))] },
          check: pass,
          solution: TURN,
        },
        {
          say: `<p>One step of the machine: read the glyph (<code>grid[head.y][head.x]</code>: the row, then the character in it),
            look it up in <code>NOTES</code> (it's <code>undefined</code> for anything that isn't a note), turn, move. Give back both
            the new playhead and the note.</p><p>Your <code>move</code> and <code>turn</code> are here, and the grid on the right
            runs on <i>your</i> step.</p>`,
          task: `Finish <code>step</code>: turn the head by the glyph, then move it.`,
          code: `function step(head, grid) {\n  let glyph = grid[head.y][head.x]\n  let note = NOTES[glyph]\n  // your turn\n  return { head, note }\n}\n`,
          lab: { kit: ['NOTES', 'move', 'turn'], need: ['step'], grid: true,
            cases: [eq('a note plays and the head moves on', f => f.step(H(0, 0), ['c>.', '...']), { head: H(1, 0), note: 60 }),
              eq('an arrow turns, then moves', f => f.step(H(1, 0), ['.v', '.e']), { head: H(1, 1, 0, 1), note: undefined }),
              eq('the demo grid plays c e g f a', f => heard(f, GRID, 16), [60, 64, 67, 65, 69])] },
          check: pass,
          hints: ['<code>head = turn(head, glyph)</code>, then <code>head = move(head, grid)</code>.'],
          solution: STEP,
        },
        {
          say: `<p>Now draw. Each row is a string; every row must be the same width. Glyphs: <code>a</code> to <code>g</code>
            play, <code>&gt; &lt; ^ v</code> turn, anything else is quiet. Paths that cross make patterns that shift;
            a loop that's 7 steps long against a 4-step one is pure Mark Fell.</p>`,
          task: `Draw your own <code>GRID</code>: at least six notes (three different) in its first 32 steps.`,
          code: `let GRID = [\n  '>c.e.g.v',\n  '........',\n  '^.a.f..<',\n]\n`,
          lab: { kit: ['NOTES', 'move', 'turn', 'step'], need: ['GRID'], grid: true,
            cases: [ok('every row is the same width', f => f.GRID.every(r => r.length === f.GRID[0].length), v => v || 'pad the short rows with dots'),
              ok('at least six notes in 32 steps', f => heard(f, f.GRID).length, n => n >= 6 || `${n} so far`),
              ok('at least three different notes', f => new Set(heard(f, f.GRID)).size, n => n >= 3 || `${n} different so far`),
              ok("it's your own (not the demo)", f => f.GRID.join() !== GRID.join(), v => v || 'change the grid: move an arrow, add notes')] },
          check: pass,
          solution: `let GRID = [\n  '>c.e.g.v',\n  '.......d',\n  '^a.f.b.<',\n]\n`,
        },
        {
          quiz: { q: `The playhead is on the right edge, moving right. Where is it after the next step?`,
            options: ['it stops', 'on the left edge of the same row', 'on the next row down'], answer: 1,
            why: 'The % in move wraps it round, like Orca and Befunge: the grid is really a torus (a doughnut).' },
        },
      ],
      outro: `A 2-D language: Befunge's playhead, Orca's spirit. Add more glyphs and it becomes yours.`,
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'design', title: 'a language of your own', minutes: 22, bench: 'lab',
      blurb: 'the Sleepcousonique case study, then design and name your own, with a reference card',
      steps: [
        {
          say: `<p>You've designed a language before: <b>Sleepcousonique</b>. Its dreams read like journal entries:</p>
            <pre>the voice is sine 3\nthe slow is sine 0.005\nslow -40> voice.pitch\nvoice -> fold -> lowpass -> out</pre>
            <p>From your guide, the most transferable lesson in it:</p>
            <div class="aside">The language wasn't designed by choosing brackets. It started from two worlds you already had:
            the dream journal and Peter Blasser's Nabra… A language feels like something when its rules come from somewhere.
            Fish feels like Shbobo because Blasser designed both. Orca feels like a grid of little machines because it is one.
            Pick a world first, and let the grammar fall out of it.</div>
            <table><tr><th>from</th><th>became</th></tr>
            <tr><td>Nabra's fixed modules</td><td>a place has one number, its nature, and no knobs</td></tr>
            <tr><td>Nabra's cords with parts</td><td>four kinds of arrow: wire, resistor, capacitor, diode</td></tr>
            <tr><td>journal entries</td><td>a patch is dated entries, scenes</td></tr>
            <tr><td>Serge</td><td>cords into one inlet add up</td></tr></table>
            <p>And one test for every rule: <i>could someone write this from memory at 3am?</i></p>`,
          lab: { demo: '; tinydream: a folded fountain that breathes\nthe voice is sine 3\nthe slow is sine 0.005\nthe breath is sine 0.02\nslow -40> voice.pitch\nbreath -> fold.amount\nvoice -> fold -> lowpass -> out' },
        },
        {
          quiz: { q: `Where did Sleepcousonique's grammar come from?`,
            options: ['choosing brackets and keywords first', 'a world: the dream journal and the Nabra', 'copying Python'], answer: 1,
            why: 'World first, then rules. The journal gave the shape of a file, the Nabra gave the rules about cords and knobs.' },
        },
        {
          say: `<p>tinydream, the 260-line C version, reads a dream one line at a time. The first word decides what kind of line it is:</p>
            <pre>/* the NAME is PLACE [NATURE] */\nif (!strcmp(tok[0], "the")) {\n    ...\n    make_node(p, tok[1], ...);\n    return;\n}\n/* a -> b -> c.port */</pre>
            <p>Let's build a dream-shaped note language the same way. Lines starting <code>the</code> give a name to a note;
            other lines play names (or plain notes). <code>NOTES</code> and <code>pitch</code> are here.</p>
            <ul><li><code>.filter(w => w !== '')</code> keeps only the non-empty words (no more double-space trouble)</li>
            <li><code>continue</code> skips straight to the next line</li></ul>`,
          task: `Fill in the two gaps: the naming line, and an error in the voice of your world that names the unknown word.`,
          code: R`function dream(text) {
  let names = {}
  let out = []
  for (let line of text.split('\n')) {
    line = line.split(';')[0]                        // forget the comment
    let words = line.split(' ').filter(w => w !== '')
    if (words.length === 0) continue                 // an empty line
    if (words[0] === 'the') {
      // your turn: "the moon is e'" means names['moon'] = pitch("e'")
      continue
    }
    for (let w of words) {
      if (names[w] !== undefined) out.push(names[w])
      else if (w === '.') out.push(null)
      else if (NOTES[w[0]] !== undefined) out.push(pitch(w))
      else throw new Error('?')                      // your turn: say which word, kindly
    }
  }
  return out
}
`,
          lab: { kit: ['NOTES', 'pitch'], need: ['dream'], demo: DREAM_DEMO, play: (f, d) => f.dream(d),
            cases: [eq('the moon is e\', then moon moon', f => f.dream("the moon is e'\nmoon moon"), [76, 76]),
              eq('two names', f => f.dream("the low is c,\nthe high is c'\nlow high low"), [48, 72, 48]),
              eq('plain notes still play', f => f.dream('c e g'), [60, 64, 67]),
              eq('comments are forgotten', f => f.dream('; just a note to myself\nc'), [60]),
              err('an unknown name stops, and says which', f => f.dream('moon'), 'moon')] },
          check: pass,
          hints: ['<code>names[words[1]] = pitch(words[3])</code>: the name is the second word, the note the fourth.',
            "<code>throw new Error(\"nothing called '\" + w + \"' lives here\")</code>"],
          solution: R`function dream(text) {
  let names = {}
  let out = []
  for (let line of text.split('\n')) {
    line = line.split(';')[0]                        // forget the comment
    let words = line.split(' ').filter(w => w !== '')
    if (words.length === 0) continue                 // an empty line
    if (words[0] === 'the') {
      names[words[1]] = pitch(words[3])
      continue
    }
    for (let w of words) {
      if (names[w] !== undefined) out.push(names[w])
      else if (w === '.') out.push(null)
      else if (NOTES[w[0]] !== undefined) out.push(pitch(w))
      else throw new Error("nothing called '" + w + "' lives here")
    }
  }
  return out
}
`,
        },
        {
          say: `<p>Your turn to invent. Here is a whole language in one object, <code>LANG</code>: a name, the world it comes
            from, a reference card (mark → meaning), an example program, and <code>run</code>, its machine. (A function
            written inside an object like <code>run(text) { }</code> is called a method.)</p>
            <p>It's a weather forecast. Make it yours: pick a world you love (a pond, a train timetable, a recipe, a
            Buchla patch, a dream), let the marks come from it, and give it error messages in its own voice.</p>`,
          task: `Rename it and redesign it: a card of at least three marks, and an example that plays at least six steps.`,
          code: R`let LANG = {
  name: 'weather',
  world: 'a forecast read out loud: the sky decides the tune',
  card: [
    ['sun', 'a high c'],
    ['cloud', 'an e'],
    ['rain', 'a rest'],
    ['storm', 'three low gs'],
  ],
  example: 'sun cloud rain sun storm cloud',
  run(text) {
    let out = []
    for (let w of text.split(' ')) {
      if (w === 'sun') out.push(72)
      else if (w === 'cloud') out.push(64)
      else if (w === 'rain') out.push(null)
      else if (w === 'storm') out.push(43, 43, 43)
      else throw new Error('the sky has never heard of ' + w)
    }
    return out
  },
}
`,
          lab: { need: ['LANG'], card: true, play: f => f.LANG.run(f.LANG.example),
            cases: [ok('it has a name of its own', f => f.LANG.name, n => (typeof n === 'string' && n.trim() !== '' && n !== 'weather') || 'give it a new name'),
              ok('the card has at least three marks', f => f.LANG.card.length, n => n >= 3 || `${n} so far`),
              ok('the example plays at least six steps', f => f.LANG.run(f.LANG.example).length, n => n >= 6 || `${n} so far`),
              ok('every step is a note number or null', f => f.LANG.run(f.LANG.example), v => v.every(x => x === null || (typeof x === 'number' && isFinite(x))) || 'run should give back numbers (and null for rests)')] },
          check: pass,
          solution: R`let LANG = {
  name: 'rock pool',
  world: 'low tide: every creature in the pool is a sound',
  card: [
    ['crab', 'two low notes, sideways'],
    ['star', 'a high g'],
    ['~', 'a wave: a rest'],
    ['shell', 'the last sound again, an echo'],
  ],
  example: 'crab ~ star shell ~ crab star',
  run(text) {
    let out = []
    for (let w of text.split(' ')) {
      if (w === 'crab') out.push(48, 50)
      else if (w === 'star') out.push(79)
      else if (w === '~') out.push(null)
      else if (w === 'shell') out.push(out[out.length - 1])
      else throw new Error('nothing like ' + w + ' lives in this pool')
    }
    return out
  },
}
`,
        },
        {
          bench: null,
          say: `<p>Where your language can go next, using what you built:</p>
            <ul><li><b>tokens</b>: give it a proper tokenizer, with comments in its own style</li>
            <li><b>words</b>: let it define new words, like <code>:</code> … <code>;</code></li>
            <li><b>space</b>: put it on a grid with a playhead, or several playheads</li>
            <li><b>time</b>: let marks mean "slower", "twice as fast", "chance"</li>
            <li><b>elsewhere</b>: write its machine again in Forth (stack), C (iron) or Uxntal (uxn); or send it to the SP-1, the way
            Sleepcousonique does</li></ul>
            <p>The playground keeps a language you can grow, and saves it to a file in your Documents. Bring your
            <code>LANG</code> there and the card comes with it.</p>`,
        },
      ],
      outro: `You designed a language. Name it in the playground, save it, and keep it growing.`,
    },
    ...DEEP_LESSONS,
  ],

  playground: { bench: 'lab', lang: 'tongue', file: 'mylang.js',
    about: `<p>Your language, kept growing. The bench looks at what you defined: <code>program</code> with <code>tokenize</code>
      and <code>run</code> (as below), or a <code>machine</code> and <code>program</code> (a stack language), or <code>GRID</code> and
      <code>step</code>, or a whole <code>LANG</code> (it draws the card). Save it below and it's a file in your Documents.</p>`,
    starter: `// my language: notes a to g, ' and , for octaves, . rests, x2 repeats, ; comments.
// Grow it: add a mark, a word, a rule. Change the program at the bottom and run.

${NOTES_LINE}
${TOKENIZE}
${PITCH}
function run(tokens) {
  let out = []
  for (let t of tokens) {
    if (t === '.') out.push(null)
    else if (t[0] === 'x') {
      let times = Number(t.slice(1))
      let last = out[out.length - 1]
      for (let k = 1; k < times; k++) out.push(last)
    }
    else if (NOTES[t[0]] !== undefined) out.push(pitch(t))
    else throw new Error("I don't know '" + t + "'")
  }
  return out
}

let program = '; a little tune\\n' +
  "c e g c' . g e c\\n" +
  'c x2 . e x2 . g x4 .'
` },

  puzzles: [
    { id: 'tongue-count', title: 'how many notes?', bench: 'lab', lang: 'tongue',
      say: '<p>Write <code>count(text)</code>: how many notes a program in the note language plays. Rests, repeats and comments don\'t count. <code>tokenize</code> and <code>kind</code> are here.</p>',
      task: 'Count the tokens whose kind is <code>\'note\'</code>.',
      code: `function count(text) {\n  let n = 0\n  // your turn\n  return n\n}\n`,
      lab: { kit: ['tokenize', 'kind'], need: ['count'], demo: "c e . g ; and a comment a b", tokens: (f, d) => f.tokenize(d),
        cases: [eq("count('c e . g')", f => f.count('c e . g'), 3), eq("count('c ; d e')", f => f.count('c ; d e'), 1), eq("count('')", f => f.count(''), 0),
          eq("count(\"a . . b' x2\")", f => f.count("a . . b' x2"), 2)] },
      check: pass,
      solution: `function count(text) {\n  let n = 0\n  for (let t of tokenize(text)) {\n    if (kind(t) === 'note') n = n + 1\n  }\n  return n\n}\n` },
    { id: 'tongue-over', title: 'over', bench: 'lab', lang: 'tongue',
      say: '<p>Forth\'s <code>over</code> copies the second plate to the top: <code>1 2</code> becomes <code>1 2 1</code>. Add it to the stack machine.</p>',
      task: 'Add <code>over</code> to <code>WORDS</code>.',
      code: ALL_WORDS.replace('}\n', '  // over: a b -- a b a\n}\n') + FOR_MACHINE,
      lab: { need: ['machine'], demo: '60 67 over play play play', kinds: 'stack', tokens: (f, d) => d.split(' '), stack: true, play: (f, d) => f.machine(d).notes,
        cases: [eq("'1 2 over' leaves 1 2 1", f => f.machine('1 2 over').stack, [1, 2, 1]), eq('it plays 60 67 60', f => f.machine('60 67 over play play play').notes, [60, 67, 60])] },
      check: pass,
      solution: ALL_WORDS.replace('}\n', '  over: (stack, notes) => {\n    let b = stack.pop()\n    let a = stack.pop()\n    stack.push(a, b, a)\n  },\n}\n') + FOR_MACHINE },
    { id: 'tongue-transpose', title: 'transpose', bench: 'lab', lang: 'tongue',
      say: '<p>Add a mark to the note language: <code>+5</code> moves every note after it up 5 keys, <code>-3</code> down 3. They add up: <code>+2 +2</code> is 4 up. <code>NOTES</code>, <code>pitch</code> and <code>tokenize</code> are here.</p>',
      task: 'Write <code>run(tokens)</code> with notes, rests and the new shift marks. (<code>Number(\'+5\')</code> is 5.)',
      code: `function run(tokens) {\n  let out = []\n  let shift = 0\n  for (let t of tokens) {\n    if (t === '.') out.push(null)\n    else out.push(pitch(t))\n  }\n  return out\n}\n`,
      lab: { kit: ['NOTES', 'pitch', 'tokenize'], need: ['run'], demo: 'c e g +5 c e g +2 c e g -7 c', tokens: (f, d) => f.tokenize(d), play: (f, d) => f.run(f.tokenize(d)),
        cases: [eq("run(['c', '+5', 'c', 'e'])", f => f.run(['c', '+5', 'c', 'e']), [60, 65, 69]), eq("run(['+12', 'c', '-12', 'c'])", f => f.run(['+12', 'c', '-12', 'c']), [72, 60]),
          eq('shifts add up', f => f.run(['+2', '+2', 'c']), [64]), eq('rests are still rests', f => f.run(['+3', 'c', '.']), [63, null])] },
      check: pass,
      solution: `function run(tokens) {\n  let out = []\n  let shift = 0\n  for (let t of tokens) {\n    if (t === '.') out.push(null)\n    else if (t[0] === '+' || t[0] === '-') shift = shift + Number(t)\n    else out.push(pitch(t) + shift)\n  }\n  return out\n}\n` },
    { id: 'tongue-bounce', title: 'bounce', bench: 'lab', lang: 'tongue',
      say: '<p>Give the grid language a new glyph: <code>#</code> is a wall that sends the playhead back the way it came (both directions flip: <code>-head.dx</code>).</p>',
      task: 'Teach <code>turn</code> about <code>#</code>. The grid below should then ping-pong.',
      code: `let GRID = ['>c.e.g.#']\n\n${MOVE}\n${TURN}\n${STEP}`,
      lab: { kit: ['NOTES'], need: ['turn', 'step'], grid: true,
        cases: [eq("'#' sends a right-mover left", f => f.turn(H(4, 0), '#'), H(4, 0, -1, 0)), eq("'#' sends a down-mover up", f => f.turn(H(0, 2, 0, 1), '#'), H(0, 2, 0, -1)),
          eq('arrows still work', f => f.turn(H(1, 1), 'v'), H(1, 1, 0, 1)), eq('a little ping-pong', f => heard(f, ['>c.e#'], 10), [60, 64, 64, 60, 60])] },
      check: pass,
      solution: `let GRID = ['>c.e.g.#']\n\n${MOVE}\n${TURN.replace("  return head\n", "  if (glyph === '#') return { x: head.x, y: head.y, dx: -head.dx, dy: -head.dy }\n  return head\n")}\n${STEP}` },
    { id: 'tongue-chain', title: 'cords', bench: 'lab', lang: 'tongue',
      say: '<p>In Sleepcousonique, <code>voice -> fold -> out</code> makes two cords: voice into fold, fold into out. An arrow can carry an amount, like <code>-40&gt;</code>. Write the part that finds the cords.</p>',
      task: 'Give back a list of <code>[from, to]</code> pairs, one for each arrow.',
      code: `// every word before an arrow feeds the word after it\nfunction chain(line) {\n  let t = line.split(' ').filter(w => w !== '')\n  let pairs = []\n  // your turn: an arrow starts with - and ends with >\n  return pairs\n}\n\nprint(chain('voice -> fold -> out'))\n`,
      lab: { need: ['chain'], demo: 'voice -> fold -> lowpass -> out',
        cases: [eq("chain('voice -> out')", f => f.chain('voice -> out'), [['voice', 'out']]),
          eq('a chain of three', f => f.chain('voice -> fold -> out'), [['voice', 'fold'], ['fold', 'out']]),
          eq('an arrow with an amount', f => f.chain('slow -40> voice.pitch'), [['slow', 'voice.pitch']]), eq('no arrows, no cords', f => f.chain('voice'), [])] },
      check: pass,
      hints: ['Arrows sit at positions 1, 3, 5…: <code>for (let i = 1; i + 1 &lt; t.length; i = i + 2)</code>', "<code>t[i][0] === '-' &amp;&amp; t[i].endsWith('>')</code>"],
      solution: `// every word before an arrow feeds the word after it\nfunction chain(line) {\n  let t = line.split(' ').filter(w => w !== '')\n  let pairs = []\n  for (let i = 1; i + 1 < t.length; i = i + 2) {\n    if (t[i][0] === '-' && t[i].endsWith('>')) pairs.push([t[i - 1], t[i + 1]])\n  }\n  return pairs\n}\n\nprint(chain('voice -> fold -> out'))\n` },
    ...DEEP_PUZZLES,
  ],

  tests: [
    { name: 'the workshop loads code and runs its checks', run: async ww => {
      const el = document.createElement('div'); const b = tongueBench(el, ww, {});
      const step = { code: '', lab: { need: ['meaning'], cases: [eq('c', f => f.meaning('c'), 60), eq('d', f => f.meaning('d'), 62)] } };
      const r = await b.run("let NOTES = { c: 60, d: 61 }\nfunction meaning(w) { return NOTES[w] }", step);
      b.destroy();
      return r.ok && r.passed === 1 && r.total === 2 && typeof r.verdict === 'string' ? true : JSON.stringify({ v: r.verdict, p: r.passed });
    } },
    { name: 'mistakes point at the line', run: async ww => {
      const el = document.createElement('div'); const b = tongueBench(el, ww, {});
      const r = await b.run('let a = 1\nlet b = nope + 1', { code: '', lab: { cases: [] } });
      b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'a loop that never ends is stopped, not frozen', run: async ww => {
      const el = document.createElement('div'); const b = tongueBench(el, ww, {});
      const r = await b.run('function run(t) { let n = 0\n while (true) { n++ } }', { code: '', lab: { need: ['run'], cases: [eq('x', f => f.run([]), 1)] } });
      b.destroy();
      return r.cases[0] && !r.cases[0].ok && /never ended/.test(r.cases[0].why) ? true : JSON.stringify(r.cases);
    } },
    { name: 'the playground works out what to show', run: async ww => {
      const el = document.createElement('div'); const b = tongueBench(el, ww, {});
      const r = await b.run(tongueTrack().playground.starter, { code: '' });
      b.destroy();
      return r.ok && Array.isArray(r.notes) && r.notes.length > 8 && r.tokens.length > 8 ? true : JSON.stringify(r.notes);
    } },
  ],

  links: [['Befunge (esolangs wiki)', 'https://esolangs.org/wiki/Befunge'], ['Orca', 'https://100r.co/site/orca.html'],
    ['Starting FORTH', 'https://www.forth.com/starting-forth/'], ['Crafting Interpreters', 'https://craftinginterpreters.com/'],
    ['esolangs.org', 'https://esolangs.org/']],
};
export default TRACK;

function tongueTrack() { return TRACK; }
