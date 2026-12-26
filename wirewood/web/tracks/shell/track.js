// shell: the terminal, from the first prompt to a small tool of your own, on a pretend computer.
import { termBench, scriptBench } from './bench.js';
import { lessonsA } from './lessons-a.js';
import { lessonsB } from './lessons-b.js';
import { t, gave } from './lib.js';
import { Desk, runScript } from './desk.js';

const LOG = 'park,rain,30\nstation,hum,12\npark,birds,45\nyard,wind,5\n';
const puzzle = (id, title, step) => ({ id: 'shell-' + id, title, bench: 'term', ...step });

export default {
  id: 'shell', name: 'shell', tagline: 'run the computer by typing', glyph: '>_', color: '#8fbf7f', ink: '#0c0c0c', order: 1, hp: 8,
  css: 'tracks/shell/style.css',
  about: `<p>Most tools a programmer uses are driven from a terminal. Here you learn it from the first prompt to
    scripts that look after your files. Every lesson runs on a pretend computer inside the page: break what you like.</p>`,
  benches: { term: termBench, script: scriptBench },
  lessons: [...lessonsA, ...lessonsB],
  puzzles: [
    puzzle('loudest', 'the busiest place', t('<p>A log of takes: place, sound, seconds.</p>', 'Print the name of the place with the most lines, and nothing else.',
      `cut -d, -f1 log.csv | sort | uniq -c | sort -rn | head -n 1 | awk '{print $2}'`, r => gave(r, 'park') ? true : 'One word: the place that appears most.',
      ['Count with uniq -c, then keep one line and one column.'], { files: { '~/log.csv': LOG } })),
    puzzle('needle', 'one note in many files', t('<p>Somewhere under <code>notes</code> is the word <code>clipped</code>.</p>', 'Print the names of the files that contain it.',
      'grep -rl clipped notes', r => r.runs.some(x => x.out.trim() === 'notes/march/b.txt') ? true : 'Only the file name, and only that one.',
      ['grep can walk folders with -r and list names with -l.'], { files: { '~/notes/a.txt': 'fine\n', '~/notes/march/b.txt': 'take 3 clipped\n', '~/notes/march/c.txt': 'quiet\n' } })),
    puzzle('dash', 'a file called -n', t('<p>A file named <code>-n</code> has appeared.</p>', 'Remove it.', 'rm ./-n',
      r => r.m.has('~/-n') ? 'rm reads -n as a flag. Name the file another way.' : true, ['A path that does not start with a dash.'], { files: { '~/-n': 'x' } })),
  ],
  playground: { bench: 'term', about: '<p>A pretend computer with nothing to pass. <b>start over</b> gives you a new one.</p>' },
  links: [
    ['the bash manual', 'https://www.gnu.org/software/bash/manual/bash.html'],
    ['the zsh manual', 'https://zsh.sourceforge.io/Doc/'],
    ['the POSIX shell and utilities', 'https://pubs.opengroup.org/onlinepubs/9799919799/'],
    ['Homebrew', 'https://brew.sh/'],
    ['Terminal User Guide for Mac', 'https://support.apple.com/guide/terminal/welcome/mac'],
  ],
  tests: [
    { name: 'the pretend computer runs a pipe', run: () => new Desk().play('printf "b\\na\\n" | sort').runs[0].out === 'a\nb\n' },
    { name: 'the script runner reports exit codes', run: () => runScript('#!/bin/bash\nexit 3\n').runs[0].code === 3 },
  ],
};

