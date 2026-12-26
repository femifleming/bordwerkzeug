import { S, fill, ask } from './kit.js';

const first = {
  id: 'first', title: 'a first program', minutes: 14, chapter: 'the language', chapterNote: 'values, slices, maps and errors',
  blurb: 'A program, its values, and a compiler that reads everything before anything runs.',
  steps: [
    {
      say: S`<p>Go is a small language for programs that have to keep running: servers, command line tools, things that wait for many others at once. It was made at Google, where builds were slow and code was read by far more people than wrote it. So it compiles fast and has few ways to say one thing.</p>
<p>A program starts in <code>func main()</code> inside <code>package main</code>. <code>import "fmt"</code> brings in the package that prints.</p>
<p><b>This app runs a small Go of its own</b>, a part of the language and of its library, so you need nothing installed. The real one is a free download at go.dev/doc/install.</p>`,
      task: 'Print two lines: <code>tape 1</code> and then <code>ready</code>.',
      ...fill(S`
package main

import "fmt"

func main() {
	fmt.Println("tape", 1)
	⟪fmt.Println("ready")¦⟫
}`),
      ...ask({ out: 'tape 1\nready' }),
      hints: ['<code>fmt.Println</code> prints its values with a space between them, then ends the line.', 'Add <code>fmt.Println("ready")</code> under the first one. Text goes between double quotes.'],
    },
    {
      say: S`<p>A cassette of 90 minutes has two sides. <code>minutes := 90</code> makes a variable and gives it a type from the value: here <code>int</code>, a whole number. After that, <code>=</code> changes it, and the type stays.</p>
<p><code>var level float64</code> makes one without a value. In Go that is never garbage: it starts at the <b>zero value</b> of its type, which is <code>0</code> for numbers, <code>""</code> for text and <code>false</code> for a <code>bool</code>.</p>`,
      task: 'Make a variable <code>side</code> that holds half of <code>minutes</code>, so the program prints <code>90 45</code>.',
      ...fill(S`
package main

import "fmt"

func main() {
	minutes := 90
	⟪side := minutes / 2¦side := 0⟫
	fmt.Println(minutes, side)
}`),
      ...ask({ out: '90 45' }),
      hints: ['The slash divides: <code>minutes / 2</code>.', '<code>side := minutes / 2</code>'],
    },
    {
      say: S`<p>Dividing two whole numbers gives a whole number, and the rest is dropped: <code>7 / 2</code> is <code>3</code>. Go also refuses to mix types by itself. An <code>int</code> and a <code>float64</code> never meet until you convert one: <code>float64(n)</code>.</p>
<p>That looks fussy. It means that a lost fraction is always visible in the code.</p>`,
      task: 'This program should print the length of a sound in seconds, <code>1.5</code>. It prints <code>1</code>. Find the place where the half gets lost.',
      ...fill(S`
package main

import "fmt"

func seconds(samples, rate int) float64 {
	⟪return float64(samples) / float64(rate)¦return float64(samples / rate)⟫
}

func main() {
	fmt.Println(seconds(72000, 48000))
}`),
      ...ask({
        out: '1.5',
        tests: S`func TestSeconds(t *testing.T) {
	if got := seconds(12000, 48000); got != 0.25 {
		t.Errorf("seconds(12000, 48000) gives %v, and a quarter of a second is 0.25. When does the division happen, before or after the conversion?", got)
	}
}`,
      }),
      hints: ['By the time <code>float64( )</code> sees the number, it has been divided already.', 'Convert both numbers first, then divide: <code>float64(samples) / float64(rate)</code>.'],
    },
    {
      say: S`<p>The compiler reads the whole program before it runs a line. A wrong type is an error. So is a local variable that nobody uses, or an import that nobody needs: Go treats those as mistakes, because they so often are.</p>
<p>An error starts with the place: <code>./main.go:7:2</code> is line 7, column 2.</p>`,
      task: 'Run it, read the errors, and repair the program. It should print <code>gain 6</code>.',
      ...fill(S`
package main

import (
	"fmt"
⟪¦	"strings"
⟫)

func main() {
	var gain int = ⟪6¦"6"⟫
⟪¦	pan := 0
⟫	fmt.Println("gain", gain)
}`),
      ...ask({ out: 'gain 6' }),
      hints: ['There are three things to repair, and the compiler names each with its line.', 'Take out the unused import and the unused <code>pan</code>, and take the quotes off the 6.'],
    },
    {
      say: '<p>You know Python and TypeScript, so place Go beside them.</p>',
      quiz: {
        q: 'A colleague writes <code>total := 0</code> and later <code>total = "none"</code>. What happens?',
        options: ['The program runs, and <code>total</code> is now text', 'The program stops when it reaches that line', 'The program is never built, because the compiler rejects the line', 'It compiles with a warning'],
        answer: 2, why: 'The type of <code>total</code> was settled by the first value: <code>int</code>. The compiler checks every line, also the ones that would seldom run.',
        wrong: { 0: 'That is how Python works, where the value has the type. In Go the variable has it.', 1: 'There is no program yet that could reach it. The check comes before.', 3: 'The Go compiler has no warnings. Something is an error or it is fine.' },
      },
    },
  ],
  outro: '<p>You have a program, values with types, and a compiler that points at lines. Next: decisions and loops.</p>',
};

const flow = {
  id: 'flow', title: 'functions and one kind of loop', minutes: 16,
  blurb: 'if, switch, for in its three shapes, and functions that give back two things.',
  steps: [
    {
      say: S`<p>A function names its parameters and their types, then the type it gives back. <code>if</code> needs no round brackets, and always needs the curly ones.</p>
<pre>func louder(db int) int {
	return db + 6
}</pre>
<p>There is no shorthand like <code>a ? b : c</code>. Go people write the <code>if</code>, return early, and keep the normal case unindented.</p>`,
      task: 'Write <code>clip</code>: a level above 0 becomes 0, and every other level comes back as it was.',
      ...fill(S`
package main

import "fmt"

func clip(db int) int {
	⟪if db > 0 {
		return 0
	}
	return db¦return 0⟫
}

func main() {
	fmt.Println(clip(4), clip(-12))
}`),
      ...ask({
        tests: S`func TestClip(t *testing.T) {
	for _, c := range [][2]int{{4, 0}, {-12, -12}, {0, 0}, {1, 0}} {
		if got := clip(c[0]); got != c[1] {
			t.Fatalf("clip(%d) gives %d, and it should be %d.", c[0], got, c[1])
		}
	}
}`,
      }),
      hints: ['Ask about the special case first: <code>if db &gt; 0 { … }</code>.', 'Return 0 inside the <code>if</code>, and <code>return db</code> after it.'],
    },
    {
      say: S`<p>Go has one word for loops, <code>for</code>.</p>
<pre>for i := 0; i &lt; 3; i++ { }  // counting
for i := range 3 { }        // the same, shorter
for level &gt; 1 { }           // as long as it holds
for { }                     // until break</pre>
<p>Counting with <code>range 3</code> came with Go 1.22, so older code uses the first shape.</p>`,
      task: 'An echo loses half its level each time. Write <code>echoes</code>: how many times can you halve <code>level</code> while it is still 1 or more? <code>echoes(8)</code> is 4, for 8, 4, 2 and 1.',
      ...fill(S`
package main

import "fmt"

func echoes(level int) int {
	n := 0
	⟪for level >= 1 {
		n++
		level /= 2
	}¦⟫
	return n
}

func main() {
	fmt.Println(echoes(8))
}`),
      ...ask({
        tests: S`func TestEchoes(t *testing.T) {
	for _, c := range [][2]int{{8, 4}, {1, 1}, {0, 0}, {100, 7}} {
		if got := echoes(c[0]); got != c[1] {
			t.Fatalf("echoes(%d) gives %d, and it should be %d. Count on paper: which value is the last one you hear?", c[0], got, c[1])
		}
	}
}`,
      }),
      hints: ['You don\'t know the number of rounds beforehand, so use the shape with only a condition.', '<code>for level &gt;= 1 { … }</code> with <code>n++</code> and <code>level /= 2</code> inside.'],
    },
    {
      say: S`<p>A function can give back two values. Go uses this everywhere, mostly for a result and a note about how it went.</p>
<pre>func split(s int) (int, int) {
	return s / 60, s % 60
}
m, s := split(200)</pre>
<p>If you don't want one of them, catch it with <code>_</code>. That says to the reader that you left it out on purpose.</p>`,
      task: 'Write <code>span</code>, which gives back the smaller and then the larger of two numbers.',
      ...fill(S`
package main

import "fmt"

func span(a, b int) (int, int) {
	⟪if a > b {
		return b, a
	}
	return a, b¦return 0, 0⟫
}

func main() {
	low, high := span(880, 220)
	fmt.Println(low, high)
}`),
      ...ask({
        tests: S`func TestSpan(t *testing.T) {
	for _, c := range [][4]int{{880, 220, 220, 880}, {1, 2, 1, 2}, {5, 5, 5, 5}} {
		if a, b := span(c[0], c[1]); a != c[2] || b != c[3] {
			t.Fatalf("span(%d, %d) gives %d and %d, and it should be %d and %d.", c[0], c[1], a, b, c[2], c[3])
		}
	}
}`,
      }),
      hints: ['Return them in one line: <code>return a, b</code>.', 'If <code>a &gt; b</code>, return them the other way round.'],
    },
    {
      say: S`<p><code>switch</code> takes the first case that fits and then leaves. There is no <code>break</code> to forget, unlike JavaScript. Without a value after it, each case is a condition of its own, read from top to bottom.</p>`,
      task: 'The names come out wrong: 50 Hz is called <code>mid</code>. Below 200 should be <code>low</code>, below 2000 <code>mid</code>, and the rest <code>high</code>. Repair it.',
      ...fill(S`
package main

import "fmt"

func band(hz int) string {
	switch {
	⟪case hz < 200:
		return "low"
	case hz < 2000:
		return "mid"¦case hz < 2000:
		return "mid"
	case hz < 200:
		return "low"⟫
	}
	return "high"
}

func main() {
	fmt.Println(band(50), band(440), band(9000))
}`),
      ...ask({
        out: 'low mid high',
        tests: S`func TestBand(t *testing.T) {
	for hz, want := range map[int]string{199: "low", 200: "mid", 1999: "mid", 2000: "high"} {
		if got := band(hz); got != want {
			t.Fatalf("band(%d) gives %q, and it should be %q.", hz, got, want)
		}
	}
}`,
      }),
      hints: ['50 is below 200, and it is also below 2000. Which case is asked first?', 'Put the narrow case above the wide one.'],
    },
    {
      say: '<p>One more look at the loop, because this one hangs programs.</p>',
      quiz: {
        q: 'What does this do? <pre>n := 10\nfor n > 0 {\n\tif n == 5 {\n\t\tcontinue\n\t}\n\tn--\n}</pre>'.replace('n > 0', 'n &gt; 0'),
        options: ['It counts to 0 and skips 5', 'It never ends', 'It stops at 5', 'It does not compile'],
        answer: 1, why: '<code>continue</code> jumps to the next round, past <code>n--</code>. So n stays 5 for ever. In the counting shape, <code>n--</code> would stand in the head of the loop and still run.',
        wrong: { 0: 'That is what the writer wanted. Follow n through the round where it is 5.', 2: 'Stopping is <code>break</code>. <code>continue</code> goes round again.', 3: 'Every line is correct Go. The compiler does not look for loops that never end.' },
      },
    },
  ],
  outro: '<p>One loop, early returns, two values back. That covers most of the Go you will read. Next: many values in a row.</p>',
};

const slices = {
  id: 'slices', title: 'slices', minutes: 18,
  blurb: 'Rows of values that grow, and the array they share underneath.',
  steps: [
    {
      say: S`<p>A set list is a row of values that may grow. In Go that is a <b>slice</b>: <code>[]string{"drone", "bells"}</code>. All its values have one type.</p>
<p><code>for i, v := range row</code> walks along it with the position and the value. Use <code>_</code> for the one you don't need.</p>`,
      task: 'Write <code>total</code>, the sum of all the minutes.',
      ...fill(S`
package main

import "fmt"

func total(minutes []int) int {
	sum := 0
	⟪for _, m := range minutes {
		sum += m
	}¦⟫
	return sum
}

func main() {
	fmt.Println(total([]int{12, 7, 21}))
}`),
      ...ask({
        tests: S`func TestTotal(t *testing.T) {
	if got := total([]int{12, 7, 21}); got != 40 {
		t.Fatalf("total of 12, 7 and 21 gives %d, and it should be 40. If it is 3, you are adding positions.", got)
	}
	if got := total(nil); got != 0 {
		t.Fatalf("total of an empty set gives %d, and it should be 0.", got)
	}
}`,
      }),
      hints: ['The value is the second thing <code>range</code> gives.', '<code>for _, m := range minutes { sum += m }</code>'],
    },
    {
      say: S`<p><code>append</code> puts values at the end and gives back a slice. You must keep what it gives: <code>row = append(row, 4)</code>. The old variable does not know about the new value.</p>
<p>An empty slice needs no preparation. <code>var out []int</code> is <code>nil</code>, has length 0, and can be appended to straight away.</p>`,
      task: 'Write <code>loud</code>: a new slice with only the levels above <code>-20</code>, in the same order.',
      ...fill(S`
package main

import "fmt"

func loud(levels []int) []int {
	var out []int
	⟪for _, db := range levels {
		if db > -20 {
			out = append(out, db)
		}
	}¦⟫
	return out
}

func main() {
	fmt.Println(loud([]int{-6, -48, -12, -20}))
}`),
      ...ask({
        imports: ['slices'],
        tests: S`func TestLoud(t *testing.T) {
	in := []int{-6, -48, -12, -20}
	if got := loud(in); !slices.Equal(got, []int{-6, -12}) {
		t.Fatalf("loud of %v gives %v, and it should be [-6 -12].", in, got)
	}
	if !slices.Equal(in, []int{-6, -48, -12, -20}) {
		t.Fatalf("The slice I gave you has changed to %v. Build a new one instead.", in)
	}
}`,
      }),
      hints: ['Walk through the levels, and ask about each: is it above -20?', '<code>out = append(out, db)</code> inside the <code>if</code>.'],
    },
    {
      say: S`<p><code>row[1:3]</code> is a piece of a slice: from position 1 up to, and without, position 3. It copies nothing. A slice is a small note that says where the values are, how many you see (<code>len</code>) and how much room there is behind them (<code>cap</code>).</p>
<p>So the piece and the whole look at <b>the same values</b>.</p>`,
      quiz: {
        q: 'What does this print? <pre>a := []int{1, 2, 3, 4}\nb := a[1:3]\nb[0] = 9\nfmt.Println(a, b)</pre>',
        options: ['<code>[1 2 3 4] [9 3]</code>', '<code>[9 2 3 4] [9 3]</code>', '<code>[1 9 3 4] [9 3]</code>', '<code>[1 9 3 4] [9 3 4]</code>'],
        answer: 2, why: 'Position 0 of <code>b</code> is position 1 of <code>a</code>, the same place in memory. Whoever writes there changes it for both.',
        wrong: { 0: 'That is Python, where a slice of a list is a copy. Here it is a view.', 1: '<code>b</code> starts at position 1 of <code>a</code>, so its first value is the second of <code>a</code>.', 3: 'The end is not included: positions 1 and 2, so two values.' },
      },
    },
    {
      say: S`<p>Sharing gets sharp together with <code>append</code>. If there is room behind the piece, <code>append</code> writes into it, over values that somebody else still sees. If there is no room, it copies everything to a larger place first. So the same line behaves in two ways, and the bug comes and goes.</p>
<p>When you want your own row, make one: <code>slices.Clone(row)</code> from the package <code>slices</code>.</p>`,
      task: '<code>withEncore</code> should give the first <code>n</code> pieces and then an encore, and leave the set list alone. It overwrites a piece of the set. Repair it.',
      ...fill(S`
package main

import (
	"fmt"
	⟪"slices"¦⟫
)

func withEncore(set []string, n int) []string {
	⟪short := slices.Clone(set[:n])¦short := set[:n]⟫
	return append(short, "encore")
}

func main() {
	set := []string{"drone", "bells", "rain"}
	fmt.Println(withEncore(set, 1))
	fmt.Println(set)
}`),
      ...ask({
        imports: ['strings'],
        tests: S`func TestEncore(t *testing.T) {
	set := []string{"a", "b", "c"}
	got := strings.Join(withEncore(set, 2), " ")
	if got != "a b encore" {
		t.Fatalf("The first 2 of a, b, c with an encore should be [a b encore], and I got [%s].", got)
	}
	if s := strings.Join(set, " "); s != "a b c" {
		t.Fatalf("The answer is right, but the set list became [%s] behind its owner's back. Whose room does append write into?", s)
	}
}`,
      }),
      hints: ['<code>set[:n]</code> has room behind it: the rest of the set.', 'Give <code>append</code> a row of your own: <code>slices.Clone(set[:n])</code>, and import <code>"slices"</code>.'],
    },
    {
      say: S`<p>A position that isn't there stops the program with a <b>panic</b>: <code>index out of range [3] with length 3</code>. There are no negative positions as in Python, so the last value is <code>row[len(row)-1]</code>, and an empty row has none.</p>
<p>When a value may be missing, Go functions give a second one that says so, usually called <code>ok</code>.</p>`,
      task: 'Write <code>last</code>: the last name and <code>true</code>, or an empty text and <code>false</code> for an empty row.',
      ...fill(S`
package main

import "fmt"

func last(names []string) (string, bool) {
	⟪if len(names) == 0 {
		return "", false
	}
	return names[len(names)-1], true¦return names[len(names)], true⟫
}

func main() {
	fmt.Println(last([]string{"tape", "loop"}))
}`),
      ...ask({
        tests: S`func TestLast(t *testing.T) {
	if s, ok := last(nil); s != "" || ok {
		t.Fatalf("An empty row should give an empty text and false, and I got %q and %v.", s, ok)
	}
	if s, ok := last([]string{"x", "y"}); s != "y" || !ok {
		t.Fatalf("The last of x and y should be \"y\" and true, and I got %q and %v.", s, ok)
	}
}`,
      }),
      hints: ['A row of 2 has positions 0 and 1.', 'First deal with <code>len(names) == 0</code>. Then the last position is <code>len(names)-1</code>.'],
    },
  ],
  outro: '<p>A slice is a view with room behind it. Remember who shares it, and clone when you want your own.</p>',
};

const maps = {
  id: 'maps', title: 'maps', minutes: 15,
  blurb: 'Looking things up by name, and what you get when the name is not there.',
  steps: [
    {
      say: S`<p>To count how often each bird turns up in a field recording, you need a number for each name. That is a <b>map</b>: <code>map[string]int</code>, from text to whole numbers. In Python you would use a dict.</p>
<p>Asking for a name that isn't there gives the zero value, here <code>0</code>. So counting needs no first time: <code>n[name]++</code> just works.</p>`,
      task: 'Write <code>count</code>: how often each name occurs.',
      ...fill(S`
package main

import "fmt"

func count(names []string) map[string]int {
	n := map[string]int{}
	⟪for _, name := range names {
		n[name]++
	}¦⟫
	return n
}

func main() {
	heard := []string{"wren", "crow", "wren"}
	fmt.Println(count(heard))
}`),
      ...ask({
        tests: S`func TestCount(t *testing.T) {
	n := count([]string{"wren", "crow", "wren"})
	if n["wren"] != 2 || n["crow"] != 1 || len(n) != 2 {
		t.Fatalf("For wren, crow, wren I got %v, and it should be map[crow:1 wren:2].", n)
	}
}`,
      }),
      hints: ['One loop over the names. What happens for each name?', '<code>for _, name := range names { n[name]++ }</code>'],
    },
    {
      say: S`<p>The zero value has a price: <code>0</code> can mean "a gain of 0" or "no such channel". Ask for the second value to tell them apart.</p>
<pre>db, ok := gains["voice"]</pre>
<p><code>ok</code> is <code>true</code> when the name is there.</p>`,
      task: 'Write <code>gain</code>: the stored gain when the channel is in the map, also when it is 0. Otherwise <code>-60</code>.',
      ...fill(S`
package main

import "fmt"

func gain(gains map[string]int, name string) int {
	⟪if db, ok := gains[name]; ok {
		return db
	}
	return -60¦return gains[name]⟫
}

func main() {
	gains := map[string]int{"voice": 0, "tape": -6}
	fmt.Println(gain(gains, "voice"), gain(gains, "bell"))
}`),
      ...ask({
        tests: S`func TestGain(t *testing.T) {
	m := map[string]int{"voice": 0, "tape": -6}
	for name, want := range map[string]int{"voice": 0, "tape": -6, "bell": -60} {
		if got := gain(m, name); got != want {
			t.Fatalf("With %v, gain of %q is %d, and it should be %d.", m, name, got, want)
		}
	}
}`,
      }),
      hints: ['Comparing with 0 can\'t work: voice is really at 0.', '<code>if db, ok := gains[name]; ok { return db }</code>'],
    },
    {
      say: S`<p>Walk over a map with <code>range</code> and the order is different from run to run. Go mixes it on purpose, so that nobody builds on it. When order matters, collect the keys in a slice and sort that.</p>
<p>The package <code>slices</code> has <code>slices.Sort(row)</code>, which sorts a row in place. (<code>fmt.Println</code> shows a map sorted by key, which hides the mixing.)</p>`,
      task: 'Write <code>names</code>: all keys of the map, in alphabetical order. Run it a few times.',
      ...fill(S`
package main

import (
	"fmt"
	⟪"slices"¦⟫
)

func names(gains map[string]int) []string {
	var out []string
	for name := range gains {
		out = append(out, name)
	}
	⟪slices.Sort(out)¦⟫
	return out
}

func main() {
	fmt.Println(names(map[string]int{
		"voice": 0, "tape": -6, "bell": -9, "organ": -3,
	}))
}`),
      ...ask({
        imports: ['strings', 'fmt'],
        tests: S`func TestNames(t *testing.T) {
	m := map[string]int{}
	want := []string{}
	for i := range 12 {
		k := fmt.Sprintf("k%02d", i)
		m[k] = i
		want = append(want, k)
	}
	if got := strings.Join(names(m), " "); got != strings.Join(want, " ") {
		t.Fatalf("With twelve names I got them in this order: %s. They should be sorted.", got)
	}
}`,
      }),
      hints: ['The keys are all there. They need sorting between the loop and the <code>return</code>.', 'Import <code>"slices"</code>, and write <code>slices.Sort(out)</code> after the loop.'],
    },
    {
      say: S`<p>A map that was only declared, <code>var tags map[string]string</code>, is <code>nil</code>. Reading from it gives zero values. <b>Writing to it panics</b>, because there is nothing to write into. Slices are kinder here, and that is why this one surprises people.</p>
<p><code>make(map[string]string)</code> or <code>map[string]string{}</code> builds a real one.</p>`,
      task: 'Run it, read the panic, and repair <code>index</code>. It should give each word its position.',
      ...fill(S`
package main

import "fmt"

func index(words []string) map[string]int {
	⟪at := make(map[string]int)¦var at map[string]int⟫
	for i, w := range words {
		at[w] = i
	}
	return at
}

func main() {
	fmt.Println(index([]string{"rain", "tram"}))
}`),
      ...ask({
        tests: S`func TestIndex(t *testing.T) {
	if m := index([]string{"a", "b", "c"}); m["c"] != 2 || len(m) != 3 {
		t.Fatalf("For a, b, c I got %v, and it should be map[a:0 b:1 c:2].", m)
	}
}`,
      }),
      hints: ['The panic says <code>assignment to entry in nil map</code>. Where is the map made?', '<code>at := make(map[string]int)</code>'],
    },
    {
      say: '<p>Slices and maps both hold many things. Which one, when?</p>',
      quiz: {
        q: 'You keep the 16 steps of a sequencer and play them in order, over and over. What holds them best?',
        options: ['A map from step number to note, because looking up is fast', 'A slice with the note at each position', 'A map, with the keys sorted before every round', 'Two slices, one with numbers and one with notes'],
        answer: 1, why: 'The key is already 0 to 15 without gaps, and order is the point. A slice gives both for free, and it lies in one piece of memory.',
        wrong: { 0: 'Fast enough, but a slice position is faster, and a map walks its keys in a mixed order.', 2: 'It works, and does a sort each round to win back what a slice never loses.', 3: 'The numbers would only repeat the positions, and the two rows could drift apart.' },
      },
    },
  ],
  outro: '<p>Maps answer by name, zero for a stranger, in no order. Next: a type of your own.</p>',
};

const structs = {
  id: 'structs', title: 'structs and methods', minutes: 18,
  blurb: 'Things with fields, functions that belong to them, and who gets a copy.',
  steps: [
    {
      say: S`<p>A recording has a place and a length. A <b>struct</b> keeps them together under one name.</p>
<pre>type Take struct {
	Place   string
	Seconds int
}
t := Take{Place: "harbour", Seconds: 90}</pre>
<p>You reach a field with a dot: <code>t.Place</code>. A name with a capital can be used by other packages, and one without stays inside its own. That is all there is to public and private.</p>`,
      task: 'Write <code>longest</code>: the take with the most seconds. For no takes, give an empty <code>Take{}</code>.',
      ...fill(S`
package main

import "fmt"

type Take struct {
	Place   string
	Seconds int
}

func longest(takes []Take) Take {
	var best Take
	⟪for _, t := range takes {
		if t.Seconds > best.Seconds {
			best = t
		}
	}¦⟫
	return best
}

func main() {
	fmt.Println(longest([]Take{
		{"harbour", 90}, {"stairs", 240}, {"field", 30},
	}))
}`),
      ...ask({
        tests: S`func TestLongest(t *testing.T) {
	got := longest([]Take{{"a", 5}, {"b", 50}, {"c", 20}})
	if got != (Take{"b", 50}) {
		t.Fatalf("Of a with 5, b with 50 and c with 20 seconds I got %+v.", got)
	}
	if got := longest(nil); got != (Take{}) {
		t.Fatalf("No takes should give an empty Take, and I got %+v.", got)
	}
}`,
      }),
      hints: ['Keep the best one so far, and compare each take with it.', '<code>if t.Seconds &gt; best.Seconds { best = t }</code>'],
    },
    {
      say: S`<p>A <b>method</b> is a function that belongs to a type. The part before the name, the receiver, says to which one:</p>
<pre>func (t Take) Minutes() float64 { … }</pre>
<p>Inside, <code>t</code> is the value it was called on. There is no <code>this</code> and there are no classes: data in the struct, methods beside it.</p>
<p>A method called <code>String() string</code> is special to <code>fmt</code>, which uses it to print the value.</p>`,
      task: 'Give <code>Take</code> a <code>String</code> method, so that it prints like <code>harbour 1:05</code>. <code>fmt.Sprintf</code> builds text, and <code>%02d</code> is a number with at least two digits.',
      ...fill(S`
package main

import "fmt"

type Take struct {
	Place   string
	Seconds int
}

⟪func (t Take) String() string {
	m, s := t.Seconds/60, t.Seconds%60
	return fmt.Sprintf("%s %d:%02d", t.Place, m, s)
}¦// the method goes here⟫

func main() {
	fmt.Println(Take{"harbour", 65})
}`),
      ...ask({
        out: 'harbour 1:05',
        imports: ['fmt'],
        tests: S`func TestString(t *testing.T) {
	if got := fmt.Sprint(Take{"x", 600}); got != "x 10:00" {
		t.Fatalf("Ten minutes at x prints as %q, and it should be \"x 10:00\".", got)
	}
}`,
      }),
      hints: ['The head is <code>func (t Take) String() string</code>.', 'Minutes are <code>t.Seconds/60</code> and the rest is <code>t.Seconds%60</code>. Then <code>fmt.Sprintf("%s %d:%02d", …)</code>.'],
    },
    {
      say: S`<p>Go hands over <b>copies</b>. A function that gets a struct gets its own, and the same goes for a receiver. To change the original you need its address, a <b>pointer</b>: <code>*Deck</code> is the type "address of a Deck", and <code>&amp;d</code> takes one.</p>
<p>For methods, write <code>func (d *Deck) …</code>. You still call <code>d.Play()</code>, and Go takes the address for you.</p>`,
      task: 'The deck counts its plays, but the count stays 0. Repair the method.',
      ...fill(S`
package main

import "fmt"

type Deck struct {
	Plays int
}

func (d ⟪*Deck¦Deck⟫) Play() {
	d.Plays++
}

func main() {
	d := Deck{}
	d.Play()
	d.Play()
	fmt.Println(d.Plays)
}`),
      ...ask({
        out: '2',
        tests: S`func TestPlay(t *testing.T) {
	d := Deck{Plays: 5}
	d.Play()
	if d.Plays != 6 {
		t.Fatalf("A deck with 5 plays has %d after one more. Which deck does the method change?", d.Plays)
	}
}`,
      }),
      hints: ['<code>Play</code> adds one to its own copy, and the copy is thrown away.', 'Make the receiver a pointer: <code>func (d *Deck) Play()</code>.'],
    },
    {
      say: S`<p>The same copy hides in a loop. In <code>for _, c := range channels</code>, <code>c</code> is a copy of each value, so writing to it changes nothing that lasts. Write through the position instead.</p>`,
      task: '<code>mute</code> should set every gain in the slice to 0. Nothing happens. Repair it.',
      ...fill(S`
package main

import "fmt"

type Channel struct {
	Name string
	Gain int
}

func mute(channels []Channel) {
	⟪for i := range channels {
		channels[i].Gain = 0
	}¦for _, c := range channels {
		c.Gain = 0
	}⟫
}

func main() {
	desk := []Channel{{"voice", 4}, {"tape", 7}}
	mute(desk)
	fmt.Println(desk)
}`),
      ...ask({
        out: '[{voice 0} {tape 0}]',
        tests: S`func TestMute(t *testing.T) {
	desk := []Channel{{"a", 1}, {"b", 2}, {"c", 3}}
	mute(desk)
	for _, c := range desk {
		if c.Gain != 0 {
			t.Fatalf("After mute, channel %s still has gain %d.", c.Name, c.Gain)
		}
	}
}`,
      }),
      hints: ['The slice itself is shared, so <code>channels[i]</code> is the real one.', '<code>for i := range channels { channels[i].Gain = 0 }</code>'],
    },
    {
      say: '<p>So when do you use a pointer?</p>',
      quiz: {
        q: 'A type <code>Point</code> holds two numbers. Its methods only read them. Which receiver would you choose?',
        options: ['<code>(p *Point)</code>, because pointers are always faster', '<code>(p Point)</code>, because a small value that nobody changes is easiest to reason about', '<code>(p *Point)</code>, because a copy might lose the numbers', 'It makes no difference that anyone could notice'],
        answer: 1, why: 'Two numbers copy about as fast as an address, and a value can never be <code>nil</code> or change under your hands. Choose a pointer when a method changes the value, when it is large, or when the other methods of the type need one.',
        wrong: { 0: 'Not for small things: a pointer has to be followed, and the value may have to live where the garbage collector looks after it.', 2: 'A copy is complete. What gets lost are changes you make to it.', 3: 'A pointer can be nil, and then reading a field panics. That is quite noticeable.' },
      },
    },
  ],
  outro: '<p>Structs hold, methods act, and Go copies unless you hand over an address.</p>',
};

const errors = {
  id: 'errors', title: 'errors are values', minutes: 17,
  blurb: 'Failure as an ordinary second result: made, checked, wrapped and recognised.',
  steps: [
    {
      say: S`<p>A file can be missing. A level can be nonsense. Python would raise an exception and jump away. In Go a function that can fail <b>gives back an error</b> as its last value, and <code>nil</code> means that all went well.</p>
<pre>func open(name string) (Tape, error)</pre>
<p>The reader sees in the first line that it can fail, and the caller has to decide what to do. <code>errors.New("…")</code> makes a simple one.</p>`,
      task: 'Write <code>setTempo</code>: for 20 to 300, give the tempo and <code>nil</code>. Otherwise 0 and an error.',
      ...fill(S`
package main

import (
	"errors"
	"fmt"
)

var errTempo = errors.New("tempo out of range")

func setTempo(bpm int) (int, error) {
	⟪if bpm < 20 || bpm > 300 {
		return 0, errTempo
	}
	return bpm, nil¦return bpm, nil⟫
}

func main() {
	fmt.Println(setTempo(120))
	fmt.Println(setTempo(9000))
}`),
      ...ask({
        tests: S`func TestTempo(t *testing.T) {
	for _, bpm := range []int{20, 120, 300} {
		if got, err := setTempo(bpm); got != bpm || err != nil {
			t.Fatalf("setTempo(%d) gives %d and the error %v, and %d is a fine tempo.", bpm, got, err, bpm)
		}
	}
	for _, bpm := range []int{19, 301, -5} {
		if got, err := setTempo(bpm); got != 0 || err == nil {
			t.Fatalf("setTempo(%d) gives %d and the error %v. It should be 0 with an error.", bpm, got, err)
		}
	}
}`,
      }),
      hints: ['Check the bad case first and return early.', '<code>if bpm &lt; 20 || bpm &gt; 300 { return 0, errTempo }</code>'],
    },
    {
      say: S`<p>You will write this shape more than any other in Go:</p>
<pre>n, err := strconv.Atoi(text)
if err != nil {
	return 0, err
}</pre>
<p><code>strconv.Atoi</code> turns text into a whole number, or fails. Handle the error first, and the normal path runs down the left edge of the page.</p>`,
      task: '<code>sum</code> adds numbers that arrive as text. It drops the error with <code>_</code>, so <code>"x"</code> counts as 0. Make it stop at the first bad text and give 0 and the error.',
      ...fill(S`
package main

import (
	"fmt"
	"strconv"
)

func sum(texts []string) (int, error) {
	total := 0
	for _, s := range texts {
		⟪n, err := strconv.Atoi(s)
		if err != nil {
			return 0, err
		}¦n, _ := strconv.Atoi(s)⟫
		total += n
	}
	return total, nil
}

func main() {
	fmt.Println(sum([]string{"4", "8"}))
	fmt.Println(sum([]string{"4", "x"}))
}`),
      ...ask({
        tests: S`func TestSum(t *testing.T) {
	if n, err := sum([]string{"4", "8"}); n != 12 || err != nil {
		t.Fatalf("The sum of 4 and 8 gives %d and the error %v.", n, err)
	}
	if n, err := sum([]string{"4", "x", "8"}); n != 0 || err == nil {
		t.Fatalf("With an x in the row I got %d and the error %v. It should be 0 and an error: a wrong total that looks right is the worst outcome.", n, err)
	}
}`,
      }),
      hints: ['Catch the error under a name instead of <code>_</code>.', 'After the call: <code>if err != nil { return 0, err }</code>.'],
    },
    {
      say: S`<p><code>invalid syntax</code> alone helps nobody at two in the morning. Say what you were doing and keep the cause inside: that is <b>wrapping</b>.</p>
<pre>return fmt.Errorf("load %s: %w", name, err)</pre>
<p><code>%w</code> puts the old error into the new one. Later, <code>errors.Is(err, errMissing)</code> looks through all the layers. With <code>%v</code> only the text survives.</p>`,
      task: 'Wrap the error in <code>load</code>, so that the message is <code>load rain: no such tape</code> and <code>errors.Is</code> still finds the cause.',
      ...fill(S`
package main

import (
	"errors"
	"fmt"
)

var errMissing = errors.New("no such tape")

func find(name string) error {
	if name != "tram" {
		return errMissing
	}
	return nil
}

func load(name string) error {
	if err := find(name); err != nil {
		⟪return fmt.Errorf("load %s: %w", name, err)¦return err⟫
	}
	return nil
}

func main() {
	err := load("rain")
	fmt.Println(err)
	fmt.Println(errors.Is(err, errMissing))
}`),
      ...ask({
        imports: ['errors'],
        tests: S`func TestLoad(t *testing.T) {
	err := load("fog")
	if err == nil || err.Error() != "load fog: no such tape" {
		t.Fatalf("The message for fog is \"%v\", and it should be \"load fog: no such tape\".", err)
	}
	if !errors.Is(err, errMissing) {
		t.Fatalf("The message is right, but errors.Is no longer finds errMissing inside. Which letter after the %% keeps the cause?")
	}
	if err := load("tram"); err != nil {
		t.Fatalf("The tape tram exists, and load gives the error %v.", err)
	}
}`,
      }),
      hints: ['<code>fmt.Errorf</code> works like <code>Sprintf</code> and gives an error.', '<code>fmt.Errorf("load %s: %w", name, err)</code>'],
    },
    {
      say: S`<p><code>defer</code> books a call for the moment the function ends, whichever way it ends. You write the closing right beside the opening, and no early <code>return</code> can skip it. Deferred calls run last one first.</p>`,
      task: 'When the take is empty, <code>record</code> returns early and the deck stays open. Use <code>defer</code> so that it is always closed.',
      ...fill(S`
package main

import (
	"errors"
	"fmt"
)

type Deck struct{ Open bool }

func (d *Deck) Close() { d.Open = false }

func record(d *Deck, take string) error {
	d.Open = true
	⟪defer d.Close()¦⟫
	if take == "" {
		return errors.New("empty take")
	}
	fmt.Println("recording", take)
	⟪¦d.Close()⟫
	return nil
}

func main() {
	d := &Deck{}
	fmt.Println(record(d, ""), d.Open)
}`),
      ...ask({
        tests: S`func TestRecord(t *testing.T) {
	for _, take := range []string{"rain", ""} {
		d := &Deck{}
		err := record(d, take)
		if d.Open {
			t.Fatalf("After record with the take %q, the deck is still open.", take)
		}
		if (err != nil) != (take == "") {
			t.Fatalf("record with the take %q gives the error %v.", take, err)
		}
	}
}`,
      }),
      hints: ['Book the closing right after the opening.', 'Put <code>defer d.Close()</code> under <code>d.Open = true</code>, and take out the other call.'],
    },
    {
      say: S`<p>Go also has <code>panic</code>, which unwinds the program, and <code>recover</code>, which catches it in a deferred function. An index out of range panics by itself.</p>`,
      quiz: {
        q: 'You write a package that reads presets. A user\'s file is damaged. What should your function do?',
        options: ['Panic, since it cannot go on', 'Print a message and give back an empty preset', 'Give back an error that says which file and what was wrong', 'Try again until it works'],
        answer: 2, why: 'A damaged file is a normal thing to happen, and only the caller knows whether to ask the user, use another preset or stop. Panic is for bugs: states that the program itself should never have reached.',
        wrong: { 0: 'That would end somebody else\'s whole program, perhaps in the middle of a concert, over one file.', 1: 'The caller can\'t tell an empty preset from a failure, and the message may go where nobody looks.', 3: 'The file will be as damaged the second time.' },
      },
    },
  ],
  outro: '<p>Errors are checked where they happen, wrapped on the way up, and recognised with <code>errors.Is</code>.</p>',
};

export default [first, flow, slices, maps, structs, errors];
