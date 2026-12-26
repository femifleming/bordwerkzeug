import { S, fill, ask, stumble } from './kit.js';
import { golang } from './bench.js';

const interfaces = {
  id: 'interfaces', title: 'interfaces', minutes: 24, chapter: 'larger programs', chapterNote: 'parts that fit together, and tests that say so',
  blurb: 'Ask for what a thing can do instead of what it is.',
  steps: [
    {
      say: S`<p>An <b>interface</b> is a list of methods. Any type that has those methods fits, and it doesn't have to say so anywhere:</p>
<pre>type Source interface {
	Next() float64
}</pre>
<p>A function that asks for a <code>Source</code> works with an oscillator, a file or a fake one in a test. It can only use what the interface lists.</p>`,
      task: 'Give <code>Ramp</code> the method that makes it a <code>Source</code>. Each call returns the current value and then adds <code>Step</code>. It has to remember, so think about the receiver.',
      ...fill(S`
package main

import "fmt"

type Source interface {
	Next() float64
}

type Ramp struct {
	Value, Step float64
}

⟪func (r *Ramp) Next() float64 {
	v := r.Value
	r.Value += r.Step
	return v
}¦func (r Ramp) next() float64 {
	return r.Value
}⟫

func take(s Source, n int) []float64 {
	var out []float64
	for range n {
		out = append(out, s.Next())
	}
	return out
}

func main() {
	fmt.Println(take(&Ramp{0, 0.25}, 4))
}`),
      ...ask({
        out: '[0 0.25 0.5 0.75]',
        tests: S`func TestRamp(t *testing.T) {
	r := &Ramp{2, 1}
	take(r, 3)
	if r.Value != 5 {
		t.Fatalf("After three calls from 2 in steps of 1 the ramp stands at %v, and it should stand at 5.", r.Value)
	}
}`,
      }),
      hints: ['The name counts, capital letter included: <code>Next</code>.', 'With <code>(r *Ramp)</code> the method changes the ramp itself. With <code>(r Ramp)</code> it changes a copy.', 'Keep the old value in a variable, add the step, return the variable.'],
    },
    {
      say: S`<p>You have been using interfaces all along. <code>error</code> is one: anything with <code>Error() string</code>. Another is <code>fmt.Stringer</code>: a type with <code>String() string</code> decides how it is printed.</p>`,
      task: 'Give <code>Note</code> a <code>String</code> method, so 60 prints as <code>C4</code> and 69 as <code>A4</code>. The octave is the number divided by 12, minus 1.',
      ...fill(S`
package main

import "fmt"

type Note int

var names = []string{"C", "C#", "D", "D#", "E", "F",
	"F#", "G", "G#", "A", "A#", "B"}

⟪func (n Note) String() string {
	return fmt.Sprintf("%s%d", names[n%12], n/12-1)
}¦⟫

func main() {
	fmt.Println(Note(60), Note(69), names[1])
	fmt.Println([]Note{36, 61})
}`),
      ...ask({
        out: 'C4 A4 C#\n[C2 C#4]',
        tests: S`func TestNote(t *testing.T) {
	if got := Note(127).String(); got != "G9" {
		t.Fatalf("Note 127 is G9, and yours says %s.", got)
	}
}`,
      }),
      hints: ['<code>func (n Note) String() string</code>', 'The name is <code>names[n%12]</code>. Put both together with <code>fmt.Sprintf("%s%d", …)</code>.'],
    },
    {
      say: S`<p>To find out what is inside an interface, ask. <code>v, ok := x.(Ramp)</code> tests for one type. A <b>type switch</b> tests for several:</p>
<pre>switch v := x.(type) {
case int:
	// here v is an int
case string:
	// here v is a string
}</pre>
<p><code>any</code> is the interface with no methods, so everything fits. It is what you get when data comes from outside.</p>`,
      task: 'Write <code>seconds</code>: an <code>int</code> is a number of milliseconds, a <code>float64</code> is seconds already, and anything else is an error.',
      ...fill(S`
package main

import "fmt"

func seconds(x any) (float64, error) {
	⟪switch v := x.(type) {
	case int:
		return float64(v) / 1000, nil
	case float64:
		return v, nil
	}
	return 0, fmt.Errorf("not a length: %v", x)¦return x.(float64), nil⟫
}

func main() {
	for _, x := range []any{1500, 0.25, "long"} {
		fmt.Println(seconds(x))
	}
}`),
      ...ask({
        out: t => { const l = t.trim().split('\n'); return (l[0] === '1.5 <nil>' && l[1] === '0.25 <nil>' && /^0 \S/.test(l[2]) && l[2] !== '0 <nil>') || 'Expected 1.5, then 0.25, and for the text a 0 with an error.'; },
        tests: S`func TestSeconds(t *testing.T) {
	if _, err := seconds(nil); err == nil {
		t.Fatal("seconds(nil) should give an error too.")
	}
}`,
      }),
      hints: ['<code>switch v := x.(type)</code>, with a case for <code>int</code> and one for <code>float64</code>.', 'An <code>int</code> divided by 1000 loses its fraction. Convert first: <code>float64(v) / 1000</code>.'],
    },
    {
      say: S`<p>Small interfaces can be put around each other. Below, <code>Gain</code> holds a <code>Source</code> and is a <code>Source</code> itself, so it can stand wherever the original stood. That is how effects chain, and how Go's own readers and writers do.</p>`,
      task: 'Write <code>Next</code> for <code>Gain</code>, and <code>Mix</code>, which adds up any number of sources.',
      ...fill(S`
package main

import "fmt"

type Source interface{ Next() float64 }

type Const float64

func (c Const) Next() float64 { return float64(c) }

type Gain struct {
	In  Source
	Amt float64
}

⟪func (g Gain) Next() float64 { return g.In.Next() * g.Amt }¦⟫

type Mix []Source

⟪func (m Mix) Next() float64 {
	sum := 0.0
	for _, s := range m {
		sum += s.Next()
	}
	return sum
}¦⟫

func main() {
	var s Source = Mix{Const(1), Gain{Const(4), 0.5}}
	fmt.Println(Gain{s, 2}.Next())
}`),
      ...ask({
        out: '6',
        tests: S`func TestMix(t *testing.T) {
	if got := (Mix{}).Next(); got != 0 {
		t.Fatalf("A mix of nothing is silence, 0, and yours gives %v.", got)
	}
	if got := (Mix{Mix{Const(1), Const(2)}, Const(3)}).Next(); got != 6 {
		t.Fatalf("A mix inside a mix, 1 and 2 with 3, should give 6. I got %v.", got)
	}
}`,
      }),
      hints: ['<code>g.In.Next()</code> asks the source inside for its next value.', '<code>Mix</code> is a slice, so <code>for _, s := range m</code> goes through it.'],
    },
    {
      say: '<p>One question about where interfaces belong.</p>',
      quiz: {
        q: 'You write a package that reads a MIDI port. Only one function in another package needs something that can send notes. Where does the interface go?',
        options: ['In the MIDI package, listing all its 14 methods', 'Beside the function that needs it, listing only what it uses', 'Nowhere: interfaces are for large teams', 'In a package of its own, called interfaces'],
        answer: 1, why: 'Types fit without saying so, which means the one who uses a thing can describe what it needs. With one method listed, a fake for a test takes a line or two.',
        wrong: { 0: 'Then every fake needs 14 methods, for a function that calls one of them.', 2: 'One person writing one test already gains from it.', 3: 'That separates the list from the only place that explains it.' },
      },
    },
  ],
  outro: '<p>You can describe what a function needs, fit types to it and look inside when you must. Keep interfaces small, and write them where they are used.</p>',
};

const packages = {
  id: 'packages', title: 'packages and modules', minutes: 18,
  blurb: 'Split a program up, and decide what the outside may touch.',
  steps: [
    {
      say: S`<p>A folder of Go files is a <b>package</b>. All files in it see each other's names, with no import between them. Above, under <i>also here</i>, is a second file of this program: open it.</p>
<p>What another package may use is decided by the first letter. <code>Tempo</code> is <b>exported</b>, <code>tempo</code> is private to its package. This holds for functions, types, fields and methods.</p>`,
      task: 'The other file holds <code>Clock</code>, and it has a helper for the length of a beat. Use it to print how many milliseconds a beat lasts at 120.',
      ...fill(S`
package main

import "fmt"

func main() {
	c := Clock{Tempo: 120}
	fmt.Println(⟪c.beat()¦c.Tempo⟫)
}`),
      ...ask({ out: '500', go: { files: { 'clock.go': 'package main\n\n// Clock counts beats.\ntype Clock struct {\n\tTempo float64 // beats per minute\n}\n\n// beat gives the length of a beat in milliseconds.\nfunc (c Clock) beat() float64 {\n\treturn 60000 / c.Tempo\n}\n' } } }),
      hints: ['Open <code>clock.go</code> and look for the method.', 'Same package, so the small letter is no obstacle here: <code>c.beat()</code>.'],
    },
    {
      say: S`<p>Private fields let a type keep a promise. If nobody outside can write <code>level</code>, then only your methods can break the rule that it stays between 0 and 1. By custom a function <code>NewFader</code> makes one that is ready to use.</p>`,
      task: 'Write <code>NewFader</code> and <code>Set</code>, so a fader is never below 0 or above 1. The functions <code>min</code> and <code>max</code> are built in.',
      ...fill(S`
package main

import "fmt"

// Fader is a level between 0 and 1.
type Fader struct {
	level float64
}

// NewFader makes a fader at the given level.
func NewFader(level float64) *Fader {
	⟪f := &Fader{}
	f.Set(level)
	return f¦return &Fader{level}⟫
}

// Set moves the fader and keeps it in range.
func (f *Fader) Set(level float64) {
	⟪f.level = min(1, max(0, level))¦f.level = level⟫
}

// Level tells where the fader stands.
func (f *Fader) Level() float64 { return f.level }

func main() {
	f := NewFader(3)
	fmt.Println(f.Level())
	f.Set(-1)
	fmt.Println(f.Level())
}`),
      ...ask({
        out: '1\n0',
        tests: S`func TestFader(t *testing.T) {
	if got := NewFader(0.4).Level(); got != 0.4 {
		t.Fatalf("A fader made at 0.4 stands at %v.", got)
	}
}`,
      }),
      hints: ['Keep the rule in one place: <code>NewFader</code> can call <code>Set</code>.', '<code>f.level = min(1, max(0, level))</code>'],
    },
    {
      say: S`<p>Packages live in a <b>module</b>: a folder with a <code>go.mod</code> file. On your own computer:</p>
<pre>go mod init example.com/tapes
go get golang.org/x/text
go mod tidy</pre>
<p>The first line makes the module, the second adds somebody else's, the third puts the list in order. A package's import path is the module's name plus the folder: <code>example.com/tapes/wav</code>. The file <code>go.sum</code> holds a fingerprint of everything you depend on, so commit both files.</p>`,
      quiz: {
        q: 'Your module is example.com/tapes, and in the folder wav there is a file header.go that starts with package wav. How do you use its function Read from main.go?',
        options: ['import "header", then header.Read', 'import "./wav/header.go", then Read', 'import "example.com/tapes/wav", then wav.Read', 'Nothing to import, it is the same module'],
        answer: 2, why: 'You import a folder, by the module name and the path to it. In the code you then use the name of the package.',
        wrong: { 0: 'File names play no part. A package may be spread over many files.', 1: 'You never import a single file, and the path starts at the module name.', 3: 'Within one package that is true. Another folder is another package.' },
      },
    },
    {
      say: S`<p>Two rules about structure save trouble later. Packages may not import each other in a circle: the compiler refuses. And a folder named <code>internal</code> can only be imported from inside the module around it, which keeps a helper from becoming a promise to strangers.</p>`,
      quiz: {
        q: 'Package tape imports package report to print itself, and report imports tape to know the type. Go says: import cycle not allowed. What is the better repair?',
        options: ['Copy the type into both', 'Let report ask for a small interface, or plain values, and import only one way', 'Put everything into a package called util', 'Import it while the program runs'],
        answer: 1, why: 'A circle usually means that one side knows more than it needs. If report only needs a name and a length, it can say that, and it no longer has to know about tapes.',
        wrong: { 0: 'They would be two different types, and you would convert between them for ever.', 2: 'The circle is gone, and so is the structure. A name like util says nothing about what is inside.', 3: 'Go has no such import, on purpose.' },
      },
    },
  ],
  outro: '<p>A capital letter is a promise to others. Start with one package, and split when a part has a clear name of its own.</p>',
};

const DECK = 'package main\n\n// Clip keeps x between lo and hi.\nfunc Clip(x, lo, hi int) int {\n\tif x < lo {\n\t\treturn lo\n\t}\n\tif x > hi {\n\t\treturn hi\n\t}\n\treturn x\n}\n';
/** the learner writes the test: it must pass on the good code and fail on each broken version */
function catches(good, broken) {
  return r => {
    const s = stumble(r); if (s) return s;
    if (!r.tests.length) return 'I see no test yet. Its name has to begin with <code>Test</code>, and it takes <code>t *testing.T</code>.';
    const bad = r.tests.find(t => !t.ok);
    if (bad) return `The code is right, and <code>${bad.name}</code> says it is wrong. Check what you expect.`;
    for (const [file, why] of broken) {
      const b = golang(r.code, { main: 'clip_test.go', files: { 'clip.go': file }, seed: 1 });
      if (b.ok || b.tests.length && b.tests.every(t => t.ok)) return `I broke the function on purpose: ${why}. Your test still passes.`;
    }
    return true;
  };
}
const BROKEN = [
  [DECK.replace('return lo', 'return x'), 'values below <code>lo</code> are let through'],
  [DECK.replace('return hi', 'return x'), 'values above <code>hi</code> are let through'],
  [DECK.replace('\treturn x\n}', '\treturn lo\n}'), 'values in the middle come back as <code>lo</code>'],
];

const testing = {
  id: 'testing', title: 'tests', minutes: 20,
  blurb: 'Write down what your code promises, and let Go check it.',
  steps: [
    {
      say: S`<p>A test lives beside the code, in a file whose name ends in <code>_test.go</code>. It is a function <code>TestSomething(t *testing.T)</code>, and it complains with <code>t.Errorf</code>. On your computer <code>go test ./...</code> runs all of them.</p>
<p>Here you write the test. The function is in <code>clip.go</code> above. I will run your test on it, and then on versions that I broke on purpose.</p>`,
      task: 'The test checks a value below the range. Add checks for one above it and one inside it.',
      ...fill(S`
package main

import "testing"

func TestClip(t *testing.T) {
	if got := Clip(-5, 0, 10); got != 0 {
		t.Errorf("Clip(-5, 0, 10) = %d, want 0", got)
	}
	⟪if got := Clip(50, 0, 10); got != 10 {
		t.Errorf("Clip(50, 0, 10) = %d, want 10", got)
	}
	if got := Clip(7, 0, 10); got != 7 {
		t.Errorf("Clip(7, 0, 10) = %d, want 7", got)
	}¦⟫
}`),
      go: { main: 'clip_test.go', files: { 'clip.go': DECK } },
      check: catches(DECK, BROKEN),
      hints: ['Copy the block that is there and change the numbers.', 'Above: 50 should become 10. Inside: 7 should stay 7.'],
    },
    {
      say: S`<p>Repeating that block gets long. The Go habit is a <b>table</b>: a slice of cases and one loop. <code>t.Run</code> gives each case a name, so a failure tells you which one it was. <code>Errorf</code> carries on, <code>Fatalf</code> stops the test there.</p>`,
      task: 'Fill the table so all the broken versions are caught, and call <code>Clip</code> in the loop.',
      ...fill(S`
package main

import "testing"

func TestClip(t *testing.T) {
	cases := []struct {
		name      string
		x, lo, hi int
		want      int
	}{
		{"below", -5, 0, 10, 0},
		⟪{"above", 50, 0, 10, 10},
		{"inside", 7, 0, 10, 7},
		{"on the edge", 10, 0, 10, 10},¦⟫
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			⟪got := Clip(c.x, c.lo, c.hi)¦got := c.want⟫
			if got != c.want {
				t.Errorf("got %d, want %d", got, c.want)
			}
		})
	}
}`),
      go: { main: 'clip_test.go', files: { 'clip.go': DECK } },
      check: catches(DECK, BROKEN),
      hints: ['As it stands the test compares <code>want</code> with itself. It can never fail.', '<code>got := Clip(c.x, c.lo, c.hi)</code>', 'A row each for above and inside. The edges are worth one too.'],
    },
    {
      say: S`<p>Code is easy to test when it takes what it needs as an argument. A function that asks the clock itself gives another answer every time. Hand it the time, or a function that tells the time, and a test can decide what time it is.</p>`,
      task: 'Change <code>greeting</code> so it uses the clock it is given instead of the real one.',
      ...fill(S`
package main

import (
	"fmt"
	"time"
)

func greeting(
	now func() time.Time, start time.Time,
) string {
	d := ⟪now().Sub(start)¦time.Since(start)⟫
	if d < time.Minute {
		return "just started"
	}
	return fmt.Sprintf("running for %v", d)
}

func main() {
	start := time.Now()
	later := func() time.Time {
		return start.Add(5 * time.Minute)
	}
	fmt.Println(greeting(time.Now, start))
	fmt.Println(greeting(later, start))
}`),
      ...ask({ out: 'just started\nrunning for 5m0s' }),
      hints: ['<code>now</code> is a function: call it to get a time.', '<code>now().Sub(start)</code>'],
    },
    {
      say: S`<p>Useful on your own computer: <code>go test -run Clip</code> runs the tests whose name matches, <code>-cover</code> tells how much of the code they touch, <code>-race</code> looks for data races, and <code>go vet</code> finds slips the compiler allows.</p>`,
      quiz: {
        q: 'Coverage says 100%. What do you know?',
        options: ['The code is correct', 'Every line ran at least once during the tests', 'Every possible input was tried', 'The tests would notice any change'],
        answer: 1, why: 'A line that ran has not been judged. The test that compared want with itself could have covered everything. Low coverage shows you what was never tried, which is the useful half.',
        wrong: { 0: 'Lines can run and give a wrong answer that nobody compares.', 2: 'One input can be enough to touch every line.', 3: 'Only if they compare results, and compare the right ones.' },
      },
    },
  ],
  outro: '<p>A good test fails when the code is wrong, and that is worth trying out: break the code once and watch. Tables keep them short.</p>',
};

const generics = {
  id: 'generics', title: 'generics', minutes: 18,
  blurb: 'One function for many types, still checked by the compiler.',
  steps: [
    {
      say: S`<p>Reversing a slice of numbers and reversing a slice of words is the same work. A <b>type parameter</b> in square brackets says it once:</p>
<pre>func First[T any](s []T) T {
	return s[0]
}</pre>
<p>When you call it, Go works out <code>T</code> from the argument. Unlike with <code>any</code> as the type of a value, you get the real type back and need no question about what is inside.</p>`,
      task: 'Write <code>Map</code>: a new slice with <code>f</code> applied to each element. The result may be of another type.',
      ...fill(S`
package main

import "fmt"

func Map[T, U any](in []T, f func(T) U) []U {
	out := make([]U, 0, len(in))
	⟪for _, x := range in {
		out = append(out, f(x))
	}¦⟫
	return out
}

func main() {
	hz := func(n int) string {
		return fmt.Sprintf("%d Hz", n*110)
	}
	fmt.Println(Map([]int{1, 2, 4}, hz))
}`),
      ...ask({
        out: '[110 Hz 220 Hz 440 Hz]',
        tests: S`func TestMap(t *testing.T) {
	got := Map([]string{"a", "bcd"}, func(s string) int { return len(s) })
	if len(got) != 2 || got[0] != 1 || got[1] != 3 {
		t.Fatalf("The lengths of a and bcd are [1 3], and I got %v.", got)
	}
}`,
      }),
      hints: ['An ordinary loop: the types take care of themselves.', '<code>out = append(out, f(x))</code>'],
    },
    {
      say: S`<p><code>any</code> allows every type, so you can hardly do anything with a <code>T</code>: not even <code>+</code> or <code>&lt;</code>. A <b>constraint</b> narrows it. <code>comparable</code> allows <code>==</code> and map keys, <code>cmp.Ordered</code> allows <code>&lt;</code>, and you can write your own. The <code>~</code> lets in types made from that one, such as <code>type Level float64</code>.</p>`,
      task: 'Write the constraint <code>Number</code>, for <code>int</code> and <code>float64</code> and types made from them, so that <code>Sum</code> compiles.',
      ...fill(S`
package main

import "fmt"

type Number interface {
	⟪~int | ~float64¦int⟫
}

func Sum[T Number](xs []T) T {
	var sum T
	for _, x := range xs {
		sum += x
	}
	return sum
}

type Level float64

func main() {
	fmt.Println(Sum([]int{1, 2, 3}))
	fmt.Println(Sum([]Level{0.5, 0.25}))
}`),
      ...ask({ out: '6\n0.75' }),
      hints: ['Several types are joined with <code>|</code>.', '<code>~int | ~float64</code>. Without the <code>~</code>, <code>Level</code> stays outside.'],
    },
    {
      say: S`<p>Types can have parameters too. This ring keeps the last few of anything: samples, log lines, notes. It is the same ring buffer as in a delay line.</p>`,
      task: 'Write <code>Push</code>. When the ring is full, the oldest value makes room.',
      ...fill(S`
package main

import "fmt"

type Ring[T any] struct {
	buf  []T
	next int
	full bool
}

func NewRing[T any](size int) *Ring[T] {
	return &Ring[T]{buf: make([]T, size)}
}

func (r *Ring[T]) Push(x T) {
	⟪r.buf[r.next] = x
	r.next++
	if r.next == len(r.buf) {
		r.next, r.full = 0, true
	}¦r.buf[0] = x⟫
}

// All gives the values, oldest first.
func (r *Ring[T]) All() []T {
	if !r.full {
		return r.buf[:r.next]
	}
	out := append([]T{}, r.buf[r.next:]...)
	return append(out, r.buf[:r.next]...)
}

func main() {
	r := NewRing[string](3)
	for _, s := range []string{"a", "b", "c", "d"} {
		r.Push(s)
	}
	fmt.Println(r.All())
}`),
      ...ask({
        out: '[b c d]',
        imports: ['fmt'],
        tests: S`func TestRing(t *testing.T) {
	r := NewRing[int](4)
	for i, want := range []string{"[0]", "[0 1]", "[0 1 2]", "[0 1 2 3]", "[1 2 3 4]", "[2 3 4 5]", "[3 4 5 6]", "[4 5 6 7]", "[5 6 7 8]"} {
		r.Push(i)
		if got := fmt.Sprint(r.All()); got != want {
			t.Fatalf("A ring of 4, after pushing 0 to %d: I got %s, and it should be %s.", i, got, want)
		}
	}
}`,
      }),
      hints: ['Write at position <code>next</code>, then move <code>next</code> on.', 'At the end of the buffer <code>next</code> goes back to 0, and from then on the ring is full.'],
    },
    {
      say: '<p>When to reach for them.</p>',
      quiz: {
        q: 'A function only calls s.Next() on its argument. Which signature is best?',
        options: ['func Play[T any](s T)', 'func Play[T Source](s T)', 'func Play(s Source)', 'func Play(s any)'],
        answer: 2, why: 'If all you need is a method, an ordinary interface says it with less. Type parameters earn their place when types have to agree with each other, as in a slice of T that returns a T.',
        wrong: { 0: 'With any there is no Next to call, so this does not compile.', 1: 'It works, and the type parameter does nothing for you.', 3: 'You would have to ask what is inside before every call, and find mistakes while the program runs.' },
      },
    },
  ],
  outro: '<p>Look in the <code>slices</code> and <code>maps</code> packages first: the function you want is often there. Write your own when you copy the same code for a second type.</p>',
};

const selecting = {
  id: 'select', title: 'select and timeouts', minutes: 20, chapter: 'many at once, for real', chapterNote: 'giving up in time, sharing safely, and a program that uses it all',
  blurb: 'Wait for whichever comes first, and stop waiting when it takes too long.',
  steps: [
    {
      say: S`<p><code>select</code> waits on several channels and takes the first that is ready. With <code>time.After</code>, a channel that delivers once after a while, it becomes a timeout:</p>
<pre>select {
case v := &lt;-ch:
	// an answer
case &lt;-time.After(time.Second):
	// too late
}</pre>`,
      task: 'Write <code>within</code>: the value from <code>ch</code> and <code>true</code>, or 0 and <code>false</code> when nothing came within <code>d</code>.',
      ...fill(S`
package main

import (
	"fmt"
	"time"
)

func after(d time.Duration, v int) <-chan int {
	ch := make(chan int, 1)
	go func() {
		time.Sleep(d)
		ch <- v
	}()
	return ch
}

func within(ch <-chan int, d time.Duration) (int, bool) {
	⟪select {
	case v := <-ch:
		return v, true
	case <-time.After(d):
		return 0, false
	}¦return <-ch, d > 0⟫
}

func main() {
	quick := after(time.Second, 7)
	fmt.Println(within(quick, 2*time.Second))
	slow := after(time.Minute, 8)
	fmt.Println(within(slow, 2*time.Second))
}`),
      ...ask({
        out: '7 true\n0 false', left: true,
        imports: ['time'],
        tests: S`func TestWithin(t *testing.T) {
	start := time.Now()
	within(make(chan int), 3*time.Second)
	if d := time.Since(start); d < 3*time.Second || d > 4*time.Second {
		t.Fatalf("With 3s to wait and no answer it came back after %v.", d)
	}
}`,
      }),
      hints: ['Two cases, and each returns.', '<code>case v := &lt;-ch:</code> and <code>case &lt;-time.After(d):</code>'],
    },
    {
      say: S`<p>Look at <code>after</code> above: its channel has room for one value, <code>make(chan int, 1)</code>. Without that, the late sender would wait for ever for a receiver who has left. A goroutine that can never end is a <b>leak</b>, and a server that leaks one per request falls over in a week.</p>`,
      task: 'Two mirrors are asked, and the first answer wins. The other goroutine is left standing. Repair <code>first</code> with one small change.',
      ...fill(S`
package main

import (
	"fmt"
	"time"
)

func ask(name string, d time.Duration) string {
	time.Sleep(d)
	return name
}

func first() string {
	ch := make(chan string⟪, 1¦⟫)
	go func() { ch <- ask("near", time.Second) }()
	go func() { ch <- ask("far", 3*time.Second) }()
	return <-ch
}

func main() {
	fmt.Println(first())
	time.Sleep(5 * time.Second)
}`),
      ...ask({ out: 'near' }),
      hints: ['Give the late one somewhere to put its answer.', '<code>make(chan string, 1)</code>'],
    },
    {
      say: S`<p>A <code>select</code> with <code>default</code> doesn't wait at all: if nothing is ready, it takes the default. That is how you send to somebody who may be too busy, and drop the value instead of standing still. A meter on a screen can miss a reading. An audio callback must never wait for the screen.</p>`,
      task: 'Write <code>offer</code>: try to send, and say whether it worked.',
      ...fill(S`
package main

import "fmt"

func offer(ch chan<- int, v int) bool {
	⟪select {
	case ch <- v:
		return true
	default:
		return false
	}¦ch <- v
	return true⟫
}

func main() {
	ch := make(chan int, 2)
	for i := range 4 {
		fmt.Println(i, offer(ch, i))
	}
}`),
      ...ask({ out: '0 true\n1 true\n2 false\n3 false' }),
      hints: ['A case may send as well as receive: <code>case ch &lt;- v:</code>', 'And <code>default:</code> for when there is no room.'],
    },
    {
      say: S`<p>In a loop, <code>select</code> becomes the heart of a program: one goroutine that owns the state, and everything else sends it messages. A <code>time.NewTicker</code> delivers again and again on its channel <code>C</code>, until you stop it.</p>`,
      task: 'Write the loop: print <code>tick</code> with the count on each tick, and return when <code>stop</code> is closed.',
      ...fill(S`
package main

import (
	"fmt"
	"time"
)

func metronome(every time.Duration, stop <-chan struct{}) {
	t := time.NewTicker(every)
	defer t.Stop()
	n := 0
	⟪for {
		select {
		case <-t.C:
			n++
			fmt.Println("tick", n)
		case <-stop:
			return
		}
	}¦<-t.C
	n++
	fmt.Println("tick", n)⟫
}

func main() {
	stop := make(chan struct{})
	go func() {
		time.Sleep(1750 * time.Millisecond)
		close(stop)
	}()
	metronome(500*time.Millisecond, stop)
	fmt.Println("end")
}`),
      ...ask({ out: 'tick 1\ntick 2\ntick 3\nend' }),
      hints: ['<code>for { select { … } }</code> with a case for each channel.', 'A closed channel can always be received from, so <code>case &lt;-stop: return</code> fires at once.', '<code>break</code> would only leave the select, so use <code>return</code>.'],
    },
  ],
  outro: '<p>Whoever starts a goroutine should know how it ends. A timeout, a bit of room in the channel or a closed <code>stop</code> are the usual answers.</p>',
};

const contexts = {
  id: 'context', title: 'context: stop, all of you', minutes: 18,
  blurb: 'Cancel a whole tree of work with one call.',
  steps: [
    {
      say: S`<p>A program asks a server, which asks a database, which reads files. If you press cancel, all of it should stop. Go hands a <code>context.Context</code> down the chain, by custom as the first argument, called <code>ctx</code>.</p>
<p><code>ctx.Done()</code> is a channel that is closed when it is time to stop. <code>ctx.Err()</code> then says why.</p>`,
      task: 'Write <code>sleep</code>: it waits for <code>d</code> and returns nil, or returns <code>ctx.Err()</code> as soon as the context ends.',
      ...fill(S`
package main

import (
	"context"
	"fmt"
	"time"
)

func sleep(ctx context.Context, d time.Duration) error {
	⟪select {
	case <-time.After(d):
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}¦time.Sleep(d)
	return ctx.Err()⟫
}

func main() {
	ctx, cancel := context.WithTimeout(
		context.Background(), 2*time.Second)
	defer cancel()
	start := time.Now()
	fmt.Println(sleep(ctx, time.Second))
	fmt.Println(sleep(ctx, time.Hour))
	fmt.Println(time.Since(start).Round(time.Second))
}`),
      ...ask({ out: '<nil>\ncontext deadline exceeded\n2s' }),
      hints: ['It is the timeout from last time, with <code>ctx.Done()</code> as the second channel.', '<code>case &lt;-ctx.Done(): return ctx.Err()</code>'],
    },
    {
      say: S`<p><code>context.WithCancel(parent)</code> gives a new context and a function that ends it. Contexts form a tree: end one and all those made from it end too, while its parent goes on. Always call the cancel function, usually with <code>defer</code>, or the timer and the link to the parent stay behind.</p>`,
      task: 'Write <code>fastest</code>: ask all servers at once, return the first answer, and make the others stop straight away.',
      ...fill(S`
package main

import (
	"context"
	"fmt"
	"time"
)

func ask(ctx context.Context, sec int) (int, error) {
	select {
	case <-time.After(time.Duration(sec) * time.Second):
		return sec, nil
	case <-ctx.Done():
		fmt.Println("stopped", sec)
		return 0, ctx.Err()
	}
}

func fastest(ctx context.Context, servers []int) int {
	⟪ctx, cancel := context.WithCancel(ctx)
	defer cancel()¦⟫
	ch := make(chan int, len(servers))
	for _, s := range servers {
		go func() {
			if v, err := ask(ctx, s); err == nil {
				ch <- v
			}
		}()
	}
	return <-ch
}

func main() {
	got := fastest(context.Background(), []int{5, 1})
	fmt.Println("answer", got)
	time.Sleep(time.Second)
}`),
      ...ask({
        out(t) {
          const l = t.trim().split('\n');
          if (!l.includes('answer 1')) return 'The answer should come from the server that needs 1 second.';
          return l.includes('stopped 5') || 'The slow server was never told to stop.';
        },
      }),
      hints: ['Make a context of your own from the one you were given.', '<code>ctx, cancel := context.WithCancel(ctx)</code> and then <code>defer cancel()</code>. It runs when the function returns with the winner.'],
    },
    {
      say: S`<p>A long calculation has no channel to wait on. It has to look up now and then: <code>if ctx.Err() != nil</code>. Looking on every turn of a tight loop is wasteful, so look once per block.</p>`,
      task: 'Make <code>render</code> stop when the context ends. It returns how many blocks it finished, and the reason.',
      ...fill(S`
package main

import (
	"context"
	"fmt"
	"time"
)

func block() { time.Sleep(100 * time.Millisecond) }

func render(ctx context.Context, blocks int) (int, error) {
	for i := range blocks {
		⟪if err := ctx.Err(); err != nil {
			return i, err
		}¦_ = i⟫
		block()
	}
	return blocks, nil
}

func main() {
	ctx, cancel := context.WithTimeout(
		context.Background(), 950*time.Millisecond)
	defer cancel()
	fmt.Println(render(ctx, 5))
	fmt.Println(render(ctx, 500))
}`),
      ...ask({ out: '5 <nil>\n5 context deadline exceeded' }),
      hints: ['Ask before each block.', '<code>if err := ctx.Err(); err != nil { return i, err }</code>'],
    },
    {
      say: '<p>What a caller can count on.</p>',
      quiz: {
        q: 'You call cancel(). A goroutine that got the context is in the middle of a long loop and never looks at ctx. What happens to it?',
        options: ['Go stops it at the next line', 'It panics', 'Nothing: it runs to the end', 'It is paused until the program ends'],
        answer: 2, why: 'A context is a message, and somebody has to read it. Go has no way to stop a goroutine from outside, because it might be holding a lock or half way through a file.',
        wrong: { 0: 'No goroutine can be stopped from outside.', 1: 'Only code that runs in it can panic it.', 3: 'It keeps running, and keeps using the processor.' },
      },
    },
  ],
  outro: '<p>Pass <code>ctx</code> first, look at it wherever you wait, and always call <code>cancel</code>.</p>',
};

const races = {
  id: 'races', title: 'races and locks', minutes: 20,
  blurb: 'Two goroutines, one variable: see the damage, and put it in order.',
  steps: [
    {
      say: S`<p><code>n++</code> is three things: read, add, write. If two goroutines read the same old value, one of the additions is lost. That is a <b>data race</b>: two touch the same variable at once, and at least one writes. The result can be anything, and it often looks right on your own computer.</p>
<p>A <code>sync.Mutex</code> lets one goroutine through at a time. The bench reports races, as <code>go test -race</code> does.</p>`,
      task: 'Protect the counter with the mutex.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
)

func main() {
	var wg sync.WaitGroup
	var mu sync.Mutex
	n := 0
	for range 50 {
		wg.Go(func() {
			⟪mu.Lock()
			n++
			mu.Unlock()¦n++⟫
		})
	}
	wg.Wait()
	mu.Lock()
	fmt.Println(n)
	mu.Unlock()
}`),
      ...ask({ out: '50' }),
      hints: ['<code>mu.Lock()</code> before, <code>mu.Unlock()</code> after.', '<code>wg.Go</code> is Add, go and Done in one. It has been in Go since 1.25.'],
    },
    {
      say: S`<p>Better to put the lock beside what it guards, private, and let only the methods touch both. <code>defer mu.Unlock()</code> releases it on every way out. Never copy a struct with a mutex in it, so use a pointer receiver.</p>`,
      task: 'Make <code>Tally</code> safe to use from many goroutines. Reading needs the lock as well.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
)

type Tally struct {
	mu sync.Mutex
	m  map[string]int
}

func (t *Tally) Add(key string) {
	⟪t.mu.Lock()
	defer t.mu.Unlock()¦⟫
	if t.m == nil {
		t.m = map[string]int{}
	}
	t.m[key]++
}

func (t *Tally) Count(key string) int {
	⟪t.mu.Lock()
	defer t.mu.Unlock()¦⟫
	return t.m[key]
}

func main() {
	var t Tally
	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			t.Add([]string{"kick", "hat"}[i%2])
			t.Count("kick")
		})
	}
	wg.Wait()
	fmt.Println(t.Count("kick"), t.Count("hat"))
}`),
      ...ask({ out: '10 10' }),
      hints: ['The same two lines at the top of both methods.', '<code>t.mu.Lock()</code> and <code>defer t.mu.Unlock()</code>'],
    },
    {
      say: S`<p>Locks bring a fault of their own. If one goroutine holds A and wants B while another holds B and wants A, both wait for ever. The cure is an agreed order: everybody locks in the same one.</p>`,
      task: 'These two transfers can lock each other out. Take the locks in the order of <code>id</code>, whichever way the money goes.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
	"time"
)

type Account struct {
	id  int
	mu  sync.Mutex
	sum int
}

func move(from, to *Account, amount int) {
	a, b := from, to
	⟪if a.id > b.id {
		a, b = b, a
	}¦⟫
	a.mu.Lock()
	defer a.mu.Unlock()
	time.Sleep(time.Millisecond)
	b.mu.Lock()
	defer b.mu.Unlock()
	from.sum -= amount
	to.sum += amount
}

func main() {
	x := &Account{id: 1, sum: 100}
	y := &Account{id: 2, sum: 100}
	var wg sync.WaitGroup
	wg.Go(func() { move(x, y, 30) })
	wg.Go(func() { move(y, x, 10) })
	wg.Wait()
	fmt.Println(x.sum, y.sum)
}`),
      ...ask({ out: '80 120' }),
      hints: ['<code>a</code> should be the one with the smaller <code>id</code>.', '<code>if a.id &gt; b.id { a, b = b, a }</code>'],
    },
    {
      say: S`<p>For a single number there is something lighter: <code>sync/atomic</code>. An <code>atomic.Int64</code> has <code>Add</code>, <code>Load</code> and <code>Store</code> that can't be interrupted half way. It guards one value only. Two atomics that belong together can still be seen out of step.</p>`,
      task: 'Count the bytes with an atomic instead of a plain number.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
	⟪"sync/atomic"¦⟫
)

func main() {
	⟪var total atomic.Int64¦total := 0⟫
	var wg sync.WaitGroup
	for i := range 10 {
		wg.Go(func() {
			⟪total.Add(int64(i * 100))¦total += i * 100⟫
		})
	}
	wg.Wait()
	fmt.Println(⟪total.Load()¦total⟫)
}`),
      ...ask({ out: '4500' }),
      hints: ['<code>var total atomic.Int64</code>, and the import <code>sync/atomic</code>.', '<code>total.Add(int64(i * 100))</code>, and <code>total.Load()</code> to print it.'],
    },
    {
      say: '<p>Channel or lock?</p>',
      quiz: {
        q: 'Many goroutines need to look up and add entries in one cache. What fits best?',
        options: ['A map, since maps are safe for reading and writing at once', 'A struct with a map and a mutex', 'A goroutine and two channels per entry', 'An atomic for each entry'],
        answer: 1, why: 'Locks suit shared state that is touched for a moment. Channels suit handing something over: work, results, a signal to stop.',
        wrong: { 0: 'Writing to a map from two goroutines stops the program with a fatal error, if you are lucky.', 2: 'It can be made to work, with far more to get wrong.', 3: 'The entries would be safe, and the map around them would not.' },
      },
    },
  ],
  outro: '<p>Run your tests with <code>-race</code>, always. A race that has not shown itself is still there.</p>',
};

const pools = {
  id: 'pools', title: 'worker pools', minutes: 20,
  blurb: 'Do a thousand things with a handful of workers, and lose no errors.',
  steps: [
    {
      say: S`<p>One goroutine for each of ten thousand files opens ten thousand files at once, and the system refuses. A <b>pool</b> has a fixed number of workers that take jobs from one channel. When the jobs channel is closed, their loops end.</p>`,
      task: 'Write the worker: take jobs until there are none left, and send each result.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
	"time"
)

func work(n int) int {
	time.Sleep(time.Second)
	return n * n
}

func pool(workers int, in []int) int {
	jobs, results := make(chan int), make(chan int)
	var wg sync.WaitGroup
	for range workers {
		wg.Go(func() {
			⟪for n := range jobs {
				results <- work(n)
			}¦results <- work(<-jobs)⟫
		})
	}
	go func() {
		for _, n := range in {
			jobs <- n
		}
		close(jobs)
		wg.Wait()
		close(results)
	}()
	sum := 0
	for r := range results {
		sum += r
	}
	return sum
}

func main() {
	start := time.Now()
	fmt.Println(pool(3, []int{1, 2, 3, 4, 5, 6}))
	fmt.Println(time.Since(start).Round(time.Second))
}`),
      ...ask({ out: '91\n2s' }),
      hints: ['<code>for n := range jobs</code> takes jobs until the channel is closed.', 'Send each result inside the loop.'],
    },
    {
      say: S`<p>Look at the order of closing in that program. The sender closes <code>jobs</code>. Then somebody waits for all workers, and only then closes <code>results</code>. If a worker closed <code>results</code>, the next one to send would panic.</p>`,
      quiz: {
        q: 'What happens if the goroutine that fills jobs also waits and closes, but you move the loop over results below it without the go?',
        options: ['It gets faster', 'Deadlock: the workers wait to send results that nobody receives yet', 'The results come in order', 'Nothing changes'],
        answer: 1, why: 'Without go, main itself fills the jobs. The workers finish their first ones and stand at results, main stands at jobs, and nobody receives.',
        wrong: { 0: 'It never ends at all.', 2: 'Nothing about the order changes. A pool never promises one.', 3: 'The go is what lets the two sides run beside each other.' },
      },
    },
    {
      say: S`<p>A lighter way to limit is a channel with room for as many as may run at once. Put something in before you start and take it out after. When it is full, the next one waits.</p>`,
      task: 'Let no more than <code>limit</code> run at the same time. The results keep the order of the names.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
	"time"
)

func each(in []int, limit int, f func(int) int) []int {
	out := make([]int, len(in))
	sem := make(chan struct{}, limit)
	var wg sync.WaitGroup
	for i, x := range in {
		⟪sem <- struct{}{}¦_ = sem⟫
		wg.Go(func() {
			⟪defer func() { <-sem }()¦⟫
			out[i] = f(x)
		})
	}
	wg.Wait()
	return out
}

func main() {
	start := time.Now()
	slow := func(x int) int {
		time.Sleep(time.Second)
		return x * 10
	}
	fmt.Println(each([]int{1, 2, 3, 4}, 2, slow))
	fmt.Println(time.Since(start).Round(time.Second))
}`),
      ...ask({
        out: '[10 20 30 40]\n2s',
        imports: ['sync', 'time'],
        tests: S`func TestEach(t *testing.T) {
	var mu sync.Mutex
	now, most := 0, 0
	each(make([]int, 12), 3, func(int) int {
		mu.Lock()
		now++
		most = max(most, now)
		mu.Unlock()
		time.Sleep(time.Second)
		mu.Lock()
		now--
		mu.Unlock()
		return 0
	})
	if most != 3 {
		t.Fatalf("With a limit of 3, I saw %d running at once.", most)
	}
}`,
      }),
      hints: ['Before the start: <code>sem &lt;- struct{}{}</code>', 'At the end of each: <code>&lt;-sem</code>, in a <code>defer</code> so it also happens after a panic.'],
    },
    {
      say: S`<p>Jobs fail. A result then has to carry its error, and somebody has to decide: carry on, or stop everything at the first. To stop, cancel a context that the workers look at. <code>errors.Join</code> packs several errors into one.</p>`,
      task: 'Write <code>checkAll</code>: run all of them, and return every error, joined in the order of the names. With no errors it returns nil.',
      ...fill(S`
package main

import (
	"errors"
	"fmt"
	"sync"
)

func check(name string) error {
	if len(name) > 5 {
		return fmt.Errorf("%s: name too long", name)
	}
	return nil
}

func checkAll(names []string) error {
	⟪errs := make([]error, len(names))
	var wg sync.WaitGroup
	for i, n := range names {
		wg.Go(func() { errs[i] = check(n) })
	}
	wg.Wait()
	return errors.Join(errs...)¦var wg sync.WaitGroup
	var err error
	for _, n := range names {
		wg.Go(func() { err = check(n) })
	}
	wg.Wait()
	return errors.Join(err)⟫
}

func main() {
	names := []string{"harbour", "rain", "station"}
	fmt.Println(checkAll(names))
	fmt.Println(checkAll([]string{"rain"}))
}`),
      ...ask({ out: 'harbour: name too long\nstation: name too long\n<nil>' }),
      hints: ['A slice of errors with a place for each name needs no lock.', '<code>errors.Join</code> skips the nil ones, and gives nil when all are.'],
    },
  ],
  outro: '<p>Limit how many run, close from the sending side, and give every error a place to go. The package <code>golang.org/x/sync/errgroup</code> does most of this for you, and now you know what is inside.</p>',
};

const pipeline = {
  id: 'pipeline', title: 'project: a recordings checker', minutes: 35,
  blurb: 'A folder of recordings, measured side by side, with a report at the end.',
  steps: [
    {
      say: S`<p>A program that goes through your field recordings and tells you which are too loud, too quiet or broken. You build it in four parts, and each stays testable on its own.</p>
<p>First the measuring. Samples run from -1 to 1. The <b>peak</b> is the largest distance from 0, and in decibels it is <code>20 * math.Log10(peak)</code>. Silence would give minus infinity, so it gets a floor of -120.</p>`,
      task: 'Write <code>peakDB</code>.',
      ...fill(S`
package main

import (
	"fmt"
	"math"
)

func peakDB(samples []float64) float64 {
	⟪peak := 0.0
	for _, s := range samples {
		peak = max(peak, math.Abs(s))
	}
	return max(-120, 20*math.Log10(peak))¦return math.Log10(samples[0])⟫
}

func main() {
	fmt.Printf("%.1f\n", peakDB([]float64{0.1, -0.5, 0.2}))
	fmt.Printf("%.1f\n", peakDB(nil))
}`),
      ...ask({
        out: '-6.0\n-120.0',
        tests: S`func TestPeak(t *testing.T) {
	if got := peakDB([]float64{0, -1}); got != 0 {
		t.Fatalf("A peak of -1 is full scale, 0 dB, and I got %v.", got)
	}
}`,
      }),
      hints: ['<code>math.Abs</code> takes the sign away.', 'The logarithm of 0 is minus infinity, and <code>max(-120, …)</code> catches it.'],
    },
    {
      say: S`<p>Reading files goes behind an interface, so the rest never knows whether they come from a disk or from a test. On your computer a second type would open real files.</p>`,
      task: 'Write <code>measure</code>: load, then return a <code>Result</code>. When loading fails, wrap the error with the name in front, as in <code>rain: disk error</code>, using <code>%w</code>.',
      ...fill(S`
package main

import (
	"errors"
	"fmt"
	"math"
)

type Loader interface {
	Load(name string) ([]float64, error)
}

type Result struct {
	Name string
	DB   float64
	Err  error
}

func peakDB(samples []float64) float64 {
	peak := 0.0
	for _, s := range samples {
		peak = max(peak, math.Abs(s))
	}
	return max(-120, 20*math.Log10(peak))
}

func measure(l Loader, name string) Result {
	⟪s, err := l.Load(name)
	if err != nil {
		err = fmt.Errorf("%s: %w", name, err)
		return Result{Name: name, Err: err}
	}
	return Result{Name: name, DB: peakDB(s)}¦s, _ := l.Load(name)
	return Result{Name: name, DB: peakDB(s)}⟫
}

var errDisk = errors.New("disk error")

type Fake map[string][]float64

func (f Fake) Load(name string) ([]float64, error) {
	if s, ok := f[name]; ok {
		return s, nil
	}
	return nil, errDisk
}

func main() {
	f := Fake{"bell": {1, 0.5}}
	fmt.Println(measure(f, "bell"))
	fmt.Println(measure(f, "rain").Err)
}`),
      ...ask({
        out: '{bell 0 <nil>}\nrain: disk error',
        imports: ['errors'],
        tests: S`func TestMeasure(t *testing.T) {
	r := measure(Fake{}, "x")
	if !errors.Is(r.Err, errDisk) {
		t.Fatal("errors.Is no longer finds the first error inside yours. Wrap it with %w.")
	}
	if r.Name != "x" {
		t.Fatal("A result with an error should still carry its name.")
	}
}`,
      }),
      hints: ['Look at the error before you use the samples.', '<code>fmt.Errorf("%s: %w", name, err)</code>'],
    },
    {
      say: S`<p>Now side by side. A few workers, results in the order of the names, and a context so that a long run can be stopped. When it is stopped, the names that never had their turn get <code>ctx.Err()</code> as their error.</p>`,
      task: 'Write <code>measureAll</code> with at most <code>limit</code> at once. Measuring one takes a second here.',
      ...fill(S`
package main

import (
	"context"
	"fmt"
	"sync"
	"time"
)

type Result struct {
	Name string
	Err  error
}

func measure(name string) Result {
	time.Sleep(time.Second)
	return Result{Name: name}
}

func measureAll(ctx context.Context, names []string,
	limit int) []Result {
	out := make([]Result, len(names))
	⟪sem := make(chan struct{}, limit)
	var wg sync.WaitGroup
	for i, n := range names {
		sem <- struct{}{}
		if err := ctx.Err(); err != nil {
			out[i] = Result{n, err}
			<-sem
			continue
		}
		wg.Go(func() {
			defer func() { <-sem }()
			out[i] = measure(n)
		})
	}
	wg.Wait()¦var _ sync.WaitGroup
	for i, n := range names {
		out[i] = measure(n)
	}⟫
	return out
}

func main() {
	ctx, cancel := context.WithTimeout(
		context.Background(), 1500*time.Millisecond)
	defer cancel()
	names := []string{"a", "b", "c", "d", "e", "f"}
	for _, r := range measureAll(ctx, names, 2) {
		fmt.Println(r.Name, r.Err)
	}
}`),
      ...ask({
        out: 'a <nil>\nb <nil>\nc <nil>\nd <nil>\ne context deadline exceeded\nf context deadline exceeded',
        imports: ['context', 'time'],
        tests: S`func TestMeasureAll(t *testing.T) {
	start := time.Now()
	got := measureAll(context.Background(), []string{"a", "b", "c", "d", "e", "f"}, 3)
	if d := time.Since(start); d != 2*time.Second {
		t.Fatalf("Six recordings, three at once, should take 2s. Yours took %v.", d)
	}
	if got[5].Name != "f" || got[5].Err != nil {
		t.Fatalf("The last result should be f without an error, and it is %v.", got[5])
	}
}`,
      }),
      hints: ['Start from <code>each</code> in the lesson on pools.', 'Take a place in <code>sem</code> first, and only then look at <code>ctx.Err()</code>: time passed while you waited for the place.', 'If the context has ended, write the result with its error, give the place back and <code>continue</code>.'],
    },
    {
      say: S`<p>Last, the report: the loudest first, broken ones at the end, and a verdict for each. <code>slices.SortStableFunc</code> takes a function that returns a negative number when <code>a</code> comes first, and <code>cmp.Compare</code> gives you one.</p>`,
      task: 'Write <code>verdict</code> (above -1 dB is <code>too loud</code>, below -40 is <code>too quiet</code>, else <code>fine</code>, and <code>broken</code> with an error) and the sorting.',
      ...fill(S`
package main

import (
	⟪"cmp"¦⟫
	"errors"
	"fmt"
	⟪"slices"¦⟫
)

type Result struct {
	Name string
	DB   float64
	Err  error
}

func (r Result) verdict() string {
	⟪switch {
	case r.Err != nil:
		return "broken"
	case r.DB > -1:
		return "too loud"
	case r.DB < -40:
		return "too quiet"
	}¦⟫
	return "fine"
}

func sorted(rs []Result) []Result {
	⟪out := slices.Clone(rs)
	slices.SortStableFunc(out, func(a, b Result) int {
		if (a.Err != nil) != (b.Err != nil) {
			if a.Err != nil {
				return 1
			}
			return -1
		}
		return cmp.Compare(b.DB, a.DB)
	})
	return out¦return rs⟫
}

func main() {
	rs := []Result{
		{"harbour", -12, nil},
		{"rain", 0, errors.New("disk error")},
		{"crickets", -52, nil},
		{"bell", -0.2, nil},
	}
	for _, r := range sorted(rs) {
		fmt.Printf("%-9s %s\n", r.Name, r.verdict())
	}
}`),
      ...ask({
        out: 'bell      too loud\nharbour   fine\ncrickets  too quiet\nrain      broken',
        tests: S`func TestSorted(t *testing.T) {
	in := []Result{{"a", -9, nil}, {"b", -3, nil}}
	sorted(in)
	if in[0].Name != "a" {
		t.Fatal("The order is right, but you changed the caller's slice. Sort a clone.")
	}
}`,
      }),
      hints: ['In <code>verdict</code> look at the error first: a broken one has a DB of 0.', '<code>slices.Clone</code>, then sort the clone.', 'For the loudest first, swap the two: <code>cmp.Compare(b.DB, a.DB)</code>. Before that, handle the case where only one of the two has an error.'],
    },
    {
      say: S`<p>To make it real: install Go, put the parts into one folder, and write a <code>Disk</code> type whose <code>Load</code> opens the file with <code>os.ReadFile</code> and reads the WAV header, as you did in the lessons on bytes. Then <code>go build</code> gives one file you can copy to another computer.</p>`,
      quiz: {
        q: 'You want the same program for a Raspberry Pi, from your Mac. What does it take?',
        options: ['Install Go on the Pi and copy the source', 'A Docker container', 'GOOS=linux GOARCH=arm64 go build', 'It cannot be done from a Mac'],
        answer: 2, why: 'The Go compiler builds for other systems out of the box, as long as the program uses no C. That is a large part of why so many small tools are written in it.',
        wrong: { 0: 'That works, and is more trouble than you need.', 1: 'A container helps with other things. The build needs none.', 3: 'Two settings in front of the command are enough.' },
      },
    },
  ],
  outro: '<p>Interfaces at the edges, plain functions in the middle, a limit on how much runs at once, and errors that say which file. Most Go tools you will read are built this way.</p>',
};

export default [interfaces, packages, testing, generics, selecting, contexts, races, pools, pipeline];
