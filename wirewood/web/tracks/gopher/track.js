import { goBench, golang } from './bench.js';
import language from './lessons-language.js';
import together, { puzzles } from './lessons-together.js';
import bigger from './lessons-bigger.js';

export default {
  id: 'gopher', name: 'go', tagline: 'plain programs that wait for many things at once', glyph: '«', color: '#7fd0c4', ink: '#0b1614', order: 8, hp: 10, lang: 'go',
  about: `<p>Go is a small, plain language for tools and servers: a compiler that catches slips, errors you can see, and goroutines, which let one program wait for many things at once.</p>
    <p>The lessons run in a small Go made for this app. It knows a part of the language and of the standard library, and says so when it meets something it lacks. For your own programs, install the real one from go.dev/doc/install, put your code in <code>main.go</code> and type <code>go run main.go</code>.</p>`,
  benches: { go: goBench() },
  lessons: [...language, ...together, ...bigger].map(l => ({ bench: 'go', lang: 'go', ...l })),
  puzzles,
  playground: { bench: 'go', lang: 'go', file: 'try.go', starter: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tch := make(chan string)\n\tgo func() {\n\t\tdefer close(ch)\n\t\tfor _, s := range []string{"tick", "tock"} {\n\t\t\tch <- s\n\t\t}\n\t}()\n\tfor s := range ch {\n\t\tfmt.Println(s)\n\t}\n}\n', about: 'Room to try things in the small Go. It runs one file, with no network and no files on disk.' },
  links: [['Install Go', 'https://go.dev/doc/install'], ['A Tour of Go', 'https://go.dev/tour/'], ['Effective Go', 'https://go.dev/doc/effective_go'], ['The standard library', 'https://pkg.go.dev/std'], ['The language specification', 'https://go.dev/ref/spec']],
  tests: [
    { name: 'the small Go runs goroutines', run: () => { const r = golang('package main\n\nimport "fmt"\n\nfunc main() {\n\tch := make(chan int)\n\tgo func() { ch <- 42 }()\n\tfmt.Println(<-ch)\n}\n'); return r.output === '42\n' || r.error || r.output; } },
    { name: 'the small Go reports a deadlock', run: () => { const r = golang('package main\n\nfunc main() {\n\tch := make(chan int)\n\tch <- 1\n}\n'); return (/deadlock/.test(r.error) && r.line === 5) || r.error || 'no deadlock seen'; } },
  ],
};
