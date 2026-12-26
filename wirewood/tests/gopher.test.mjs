// The Go module: the small Go against known output, every solution passes, no starting code does, prose is well formed.
globalThis.document ??= { createElement: () => ({ style: {}, setAttribute() {}, append() {}, classList: { add() {}, toggle() {} } }), querySelector: () => null, addEventListener() {} };
const track = (await import('../web/tracks/gopher/track.js')).default, { golang } = await import('../web/tracks/gopher/bench.js');
const bad = [];

// ---- the small Go: [name, imports, body, output, error (a regexp)]
const P = (imports, body) => `package main\n\nimport (${imports.split(' ').filter(Boolean).map(i => `"${i}"`).join('; ')})\n\n${/^func main/m.test(body) ? body : `func main() {\n${body}\n}`}\n`;
const RUNS = [
  ['numbers', 'fmt', 'fmt.Println(1000000.0, 123456789.0, 100000.0, 0.1+0.2, 7/2, -7/2, -7%3, 1e21, float32(0.1))', '1e+06 1.23456789e+08 100000 0.3 3 -3 -1 1e+21 0.1\n'],
  ['overflow', 'fmt', 'var a uint8 = 250; a += 10; var b int64 = 1 << 62; b *= 2; var c int32 = 1 << 30; c *= 4; fmt.Println(a, b, c)', '4 -9223372036854775808 0\n'],
  ['formats', 'fmt', 'fmt.Printf("%5.2f|%-4d|%04d|%q|%x|%v|%T|%d%%\\n", 3.14159, 7, 42, "a", 255, []string{"x"}, 1.5, 5)', ' 3.14|7   |0042|"a"|ff|[x]|float64|5%\n'],
  ['shared append', 'fmt', 'a := []int{1, 2, 3}; b := append(a[:1], 9); c := append(b, 1, 1, 1); c[0] = 5; fmt.Println(a, b, c, len(c))', '[1 9 3] [1 9] [5 9 1 1 1] 5\n'],
  ['array copies', 'fmt', 'a := [2][2]int{}; b := a; b[1][0] = 4; fmt.Println(a, b, a == b)', '[[0 0] [0 0]] [[0 0] [4 0]] false\n'],
  ['generics', 'fmt', 'type N interface{ ~int | ~float64 }\nfunc sum[T N](xs ...T) T { var s T; for _, x := range xs { s += x }; return s }\nfunc main() { fmt.Println(sum(1, 2), sum(0.5, 1)) }', '3 1.5\n'],
  ['interfaces', 'fmt', 'type S interface{ Area() int }\ntype B struct{ s int }\nfunc (b *B) Area() int { return b.s * b.s }\ntype W struct{ S; n string }\nfunc main() { var s S = W{&B{3}, "x"}; _, ok := s.(*B); fmt.Println(s.Area(), ok); switch v := s.(type) { case W: fmt.Println(v.n) } }', '9 false\nx\n'],
  ['defer and recover', 'fmt', 'func f() (err error) { defer func() { if r := recover(); r != nil { err = fmt.Errorf("got: %v", r) } }(); var m map[int]int; m[1]++; return nil }\nfunc main() { defer fmt.Println("last"); fmt.Println(f()) }', 'got: assignment to entry in nil map\nlast\n'],
  ['closures', '', 'var fs []func(); for i := 0; i < 3; i++ { fs = append(fs, func() { print(i) }) }; for _, f := range fs { f() }', '012'],
  ['labels', 'fmt', 'n := 0\nouter:\nfor i := range 5 { for j := range 5 { if j == 3 { continue outer }; if i == 3 { break outer }; n++ } }\nfmt.Println(n)', '9\n'],
  ['text', 'fmt strings', 'for i, r := range "né!" { fmt.Print(i, string(r), " ") }; fmt.Println(len("é"), strings.ToUpper("ab"), strings.Fields(" a  b "))', '0n 1é 3! 2 AB [a b]\n'],
  ['select', 'fmt time', 'c := make(chan int); go func() { time.Sleep(time.Second); c <- 1 }()\nfor { select { case v := <-c: fmt.Println(v); return; case <-time.After(300 * time.Millisecond): fmt.Println("wait") } }', 'wait\nwait\nwait\n1\n'],
  ['deadlock', '', 'c := make(chan int)\n<-c', '', /all goroutines are asleep - deadlock!\n\ngoroutine 1 \[chan receive\]:\n\tmain\.go:7/],
  ['range', 'fmt', 'a := []int{1}; i := 4; defer fmt.Println("bye"); fmt.Println(a[i])', 'bye\n', /panic: runtime error: index out of range \[4\] with length 1/],
  ['nil pointer', '', 'type T struct{ n int }\nfunc main() { var t *T; t.n++ }', '', /invalid memory address or nil pointer/],
  ['endless', '', 'for { }', '', /stopped: still running/],
  ['unused', 'fmt', 'x := 1', '', /"fmt" imported and not used[\s\S]*main\.go:6:1: declared and not used: x/],
  ['types', '', 'var s string = 5; _ = s', '', /cannot use 5 \(untyped int constant\) as string value in variable declaration/],
  ['not here', 'os', 'os.ReadFile("a")', '', /in real Go, but not in this small Go/],
];
for (const [name, imports, body, out, err] of RUNS) {
  const r = golang(P(imports, body), { seed: 1 });
  if (r.output !== out) bad.push(`small Go, ${name}: printed ${JSON.stringify(r.output)}${r.error ? ' and said ' + r.error : ''}`);
  if (err ? !err.test(r.error) : r.error) bad.push(`small Go, ${name}: said ${r.error || 'nothing'}`);
}
const race = golang(P('', 'n := 0; d := make(chan int); go func() { n++; d <- 1 }(); n++; <-d'));
if (!race.race || race.race.name !== 'n') bad.push('small Go: the race on n was not seen');
if (!golang(P('sync', 'n := 0; var wg sync.WaitGroup; for range 2 { wg.Go(func() { n++ }) }; wg.Wait()')).race) bad.push('small Go: the race in wg.Go was not seen');
if (golang(P('', 'n := 0; d := make(chan int); go func() { n++; d <- 1 }(); <-d; n++')).race) bad.push('small Go: a race where there is none');

// ---- the lessons
for (const l of track.lessons) {
  if (!/^[a-z]+$/.test(l.id) || l.title !== l.title.toLowerCase()) bad.push(`${l.id}: id or title`);
  if (l.steps.length < 4 || l.steps.length > 7) bad.push(`${l.id}: ${l.steps.length} steps`);
  if (!l.outro || !l.blurb || !l.minutes) bad.push(`${l.id}: outro, blurb or minutes missing`);
}
const all = [...track.lessons.flatMap(l => l.steps.map((s, i) => [`${l.id} step ${i + 1}`, s])), ...track.puzzles.map(p => [`puzzle ${p.id}`, p])];
let passed = 0, slowest = 0;
for (const [name, s] of all) {
  if (s.quiz) { const q = s.quiz; if (!(q.answer in q.options) || !q.why) bad.push(`${name}: quiz`); q.options.forEach((_, i) => { if (i !== q.answer && !q.wrong?.[i]) bad.push(`${name}: nothing explains wrong option ${i + 1}`); }); if (q.answer in (q.wrong || {})) bad.push(`${name}: the right answer has a "wrong" text`); }
  for (const t of [s.say, s.task, s.quiz?.q, s.quiz?.why, ...(s.hints || []), s.code, s.solution, s.go?.tests]) if (/[–—]|\/Users\//.test(t || '')) bad.push(`${name}: a long dash or a path`);
  for (const t of [s.code, s.solution]) for (const l of (t || '').split('\n')) if (l.length > 60) bad.push(`${name}: ${l.length} characters: ${l}`);
  for (const t of [s.say, s.task, s.quiz?.q, ...(s.quiz?.options || []), ...(s.hints || [])]) { const m = /<(?!\/?(p|b|i|code|pre|ul|ol|li|table|tr|td|th|small|br|a|span|h3)\b)[^>]{0,20}/.exec(t || ''); if (m) bad.push(`${name}: raw < in the text: ${m[0]}`); }
  if (!s.check) continue;
  if (!s.task || !s.solution || !s.hints?.length) bad.push(`${name}: a task, a solution and hints go with a check`);
  for (let seed = 1; seed <= 5; seed++) {
    const t0 = Date.now(), go = { ...s.go, seed }, good = golang(s.solution, go), v = await s.check(good, {});
    slowest = Math.max(slowest, Date.now() - t0);
    if (v !== true) { bad.push(`${name}, seed ${seed}: the solution fails: ${v}`); break; }
    const w = await s.check(golang(s.code, go), {});
    if (w === true) { bad.push(`${name}, seed ${seed}: the starting code already passes`); break; }
    if (process.argv.includes('-v') && seed === 1) console.log(`${name}: ${w}`);
    if (seed === 5) passed++;
  }
}
for (const t of track.tests) { const v = await t.run(); if (v !== true) bad.push(`${t.name}: ${v}`); }
for (const b of bad) console.error('✗ ' + b);
console.log(`gopher: ${RUNS.length + 2} programs, ${track.lessons.length} lessons, ${all.length - track.puzzles.length} steps, ${track.puzzles.length} puzzles, ${passed} solutions pass, slowest ${slowest} ms`);
process.exit(bad.length ? 1 : 0);
