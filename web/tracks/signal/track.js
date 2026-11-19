// signal: JavaScript, starting from HTML, by making sound.
//
// This file is also the pattern every module follows:
//   benches   the devices a lesson shows on the right (here: one that runs your JS and shows the sound)
//   lessons   each a list of steps: say (what to know), task (what to do), code (where to start),
//             check (did it work? true, or a hint), hints, solution
//   playground, puzzles (today's patch), tests (the self-test)
import { signalBench } from './bench.js';

const has = (r, f) => (r.tones || []).some(f);

export default {
  id: 'signal', name: 'signal', tagline: 'JavaScript from your HTML, by making sound', glyph: '~', color: '#f2c46a', ink: '#1b1610', order: 1, hp: 10,
  lang: 'js',
  about: `<p>You already write HTML and CSS: you describe what a page <i>is</i>. JavaScript is how a page
    <i>does</i> things, and it's the gentlest first real programming language, because you can see
    and hear every line.</p><p>Here every program makes a sound. By the end you'll be computing sound
    one sample at a time, which is exactly what the SP-1, a Teletype or a VST does inside.</p>`,
  benches: { sound: signalBench },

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
          check: r => (r.tones || []).length ? true : 'Use tone( ) with a number of hertz and a number of seconds.',
          hints: ['Write <code>tone(220, 1)</code> on its own line and run it.'],
          solution: `tone(220, 1)\n`,
        },
        {
          say: `<p>Lines run one after the other, but sound takes time, so a third number says <b>when</b>
            to start, in seconds from now:</p><pre>tone(262, 0.4, 0)\ntone(330, 0.4, 0.5)\ntone(392, 0.4, 1)</pre>
            <p>That's C, E and G: a C major chord, played as an arpeggio.</p>`,
          task: `Play at least three notes one after another (each starting later than the last).`,
          code: `tone(262, 0.4, 0)\n`,
          check: r => {
            const at = (r.tones || []).map(t => t.at);
            return new Set(at).size >= 3 ? true : 'Three tones, each with a different start time (the third number).';
          },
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
            is the octave above, whatever <code>root</code> is.</p>`,
          task: `Run it, then change only the first line (try 165 or 330) and run again.`,
          code: `let root = 220\ntone(root, 0.5, 0)\ntone(root * 2, 0.5, 0.5)\n`,
          check: r => (r.tones || []).length >= 2 && r.tones[1].freq === r.tones[0].freq * 2 ? true : 'Keep the two tone lines; change only the number after let root =.',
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
            const f = (r.tones || []).map(t => t.freq).sort((a, b) => a - b);
            if (f.length < 3) return 'Three tones: root, root * 1.25 and root * 1.5.';
            const ok = f.some(x => Math.abs(x / f[0] - 1.25) < 0.01) && f.some(x => Math.abs(x / f[0] - 1.5) < 0.01);
            const together = (r.tones || []).every(t => t.at === 0);
            return ok && together ? true : !ok ? 'Use the ratios 1.25 and 1.5 on root.' : 'Start them all at 0 so they sound together.';
          },
          hints: ['<code>tone(root * 1.25, 1)</code> plays the third, starting now.'],
          solution: `let root = 220\ntone(root, 1)\ntone(root * 1.25, 1)\ntone(root * 1.5, 1)\n`,
        },
      ],
      outro: `Variables are how every synth keeps its settings: a knob is just a variable you can turn.`,
    },
  ],

  playground: { bench: 'sound', lang: 'js', file: 'sketch.js', about: '<p>Anything goes. <code>print</code>, <code>tone</code>, <code>note</code>, <code>drum</code>, <code>sound</code> are all here.</p>',
    starter: `// a little loop to start from\nfor (let i = 0; i < 8; i++) {\n  note(60 + [0, 3, 7, 10][i % 4] + (i > 3 ? 12 : 0), 0.2, i * 0.25)\n}\n` },

  puzzles: [
    { id: 'signal-octaves', title: 'three octaves', bench: 'sound', lang: 'js',
      say: '<p>Play the same note in three octaves, one after another, using one variable.</p>',
      task: 'Three tones; each twice the frequency of the one before.',
      code: `let f = 110\n`,
      check: r => { const t = (r.tones || []).slice().sort((a, b) => a.at - b.at); return t.length >= 3 && t[1].freq === t[0].freq * 2 && t[2].freq === t[1].freq * 2 ? true : 'Each tone twice the last: f, f * 2, f * 4.'; },
      solution: `let f = 110\ntone(f, 0.4, 0)\ntone(f * 2, 0.4, 0.5)\ntone(f * 4, 0.4, 1)\n` },
  ],

  tests: [
    { name: 'the bench runs code and records tones', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('let a = 2\ntone(220 * a, 0.1)\nprint("x", a)');
      return r.ok && r.tones[0].freq === 440 && r.output === 'x 2' ? true : JSON.stringify(r);
    } },
    { name: 'errors point at the line', run: async ww => {
      const el = document.createElement('div'); const b = signalBench(el, ww, {});
      const r = await b.run('print(1)\nprint(nope)');
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
  ],
};
