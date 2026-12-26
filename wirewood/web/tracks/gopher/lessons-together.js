import { S, fill, ask } from './kit.js';

const goroutines = {
  id: 'goroutines', title: 'goroutines and channels', minutes: 22, chapter: 'at the same time', chapterNote: 'many things that wait, and how they talk',
  blurb: 'Start work beside your work, hand values over, and read a deadlock.',
  steps: [
    {
      say: S`<p>Four microphones, each needing a second to answer. Asked one after the other that takes four seconds. Put <code>go</code> before a call and it runs beside you, in a <b>goroutine</b>, while you carry on. They are light: a program may have many thousands.</p>
<p>But <code>main</code> does not wait for them. When it ends, everything ends. A <code>sync.WaitGroup</code> counts: <code>Add(1)</code> before you start one, <code>Done()</code> when it finishes, and <code>Wait()</code> until the count is 0.</p>
<p>(The small Go here has a clock of its own that skips the waiting. Sleeping a second costs you nothing.)</p>`,
      task: 'The program ends before any microphone has answered. Add the line that waits.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
	"time"
)

func main() {
	var wg sync.WaitGroup
	start := time.Now()
	for i := range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			time.Sleep(time.Second)
			fmt.Println("mic", i)
		}()
	}
	⟪wg.Wait()¦⟫
	fmt.Println("after", time.Since(start).Round(time.Second))
}`),
      ...ask({
        out(text) {
          const l = text.trim().split('\n'), mics = l.filter(x => /^mic \d$/.test(x));
          if (new Set(mics).size !== 4) return `I see ${mics.length} of the 4 microphones in the output. <code>main</code> has to wait for them.`;
          if (!/^after/.test(l[l.length - 1])) return 'The line with <code>after</code> should come last, when all have answered.';
          return l[l.length - 1] === 'after 1s' || `They took <code>${l[l.length - 1]}</code>. Started together, all four fit into one second.`;
        },
      }),
      hints: ['The counting is done already: <code>Add</code> and <code>Done</code> are there.', '<code>wg.Wait()</code>, after the loop and not inside it.'],
    },
    {
      say: S`<p>Run that again and the order may change. Goroutines run in whatever order the scheduler picks, so don't build on it.</p>
<p>To hand over a value, use a <b>channel</b>: <code>ch := make(chan int)</code>. <code>ch &lt;- 5</code> sends and <code>&lt;-ch</code> receives. A plain channel has no room inside. The sender waits until somebody takes the value, so the two of them meet.</p>`,
      task: 'Write <code>measure</code>: start a goroutine for each level that sends its double, and add up what arrives. Every value sent must be received.',
      ...fill(S`
package main

import "fmt"

func measure(levels []int) int {
	ch := make(chan int)
	for _, l := range levels {
		go func() { ch <- l * 2 }()
	}
	sum := 0
	⟪for range levels {
		sum += <-ch
	}¦sum += <-ch⟫
	return sum
}

func main() {
	fmt.Println(measure([]int{1, 2, 3}))
}`),
      ...ask({
        out: '12',
        tests: S`func TestMeasure(t *testing.T) {
	if got := measure([]int{10, 20, 30, 40}); got != 200 {
		t.Fatalf("For 10, 20, 30 and 40 the doubles add up to 200, and I got %d. How many values arrive, and how many do you take?", got)
	}
	if got := measure(nil); got != 0 {
		t.Fatalf("For no levels I got %d, and it should be 0.", got)
	}
}`,
      }),
      hints: ['There are as many values as levels, so receive that often.', '<code>for range levels { sum += &lt;-ch }</code>'],
    },
    {
      say: S`<p>Often the receiver can't know how many will come. Then the sender says when it is over, with <code>close(ch)</code>. On the other side <code>for v := range ch</code> takes values until the channel is closed and empty.</p>
<p>Only the sender closes, and only once: sending on a closed channel panics.</p>`,
      task: 'Write <code>steps</code>: a channel that delivers 1 to <code>n</code> and is then closed. The function must give the channel back at once, so the sending happens in a goroutine.',
      ...fill(S`
package main

import "fmt"

func steps(n int) <-chan int {
	ch := make(chan int)
	⟪go func() {
		defer close(ch)
		for i := 1; i <= n; i++ {
			ch <- i
		}
	}()¦⟫
	return ch
}

func main() {
	for s := range steps(4) {
		fmt.Println("step", s)
	}
}`),
      ...ask({
        out: 'step 1\nstep 2\nstep 3\nstep 4',
        tests: S`func TestSteps(t *testing.T) {
	sum := 0
	for s := range steps(10) {
		sum += s
	}
	if sum != 55 {
		t.Fatalf("The numbers 1 to 10 add up to 55, and yours to %d.", sum)
	}
	if _, ok := <-steps(0); ok {
		t.Fatal("steps(0) should deliver nothing and close.")
	}
}`,
      }),
      hints: ['Start a <code>go func() { … }()</code> before the <code>return</code>, with the loop inside.', 'Put <code>defer close(ch)</code> first in it, then <code>for i := 1; i &lt;= n; i++ { ch &lt;- i }</code>.'],
    },
    {
      say: S`<p>When everybody waits and nobody can go on, Go stops the program: <code>all goroutines are asleep - deadlock!</code> Below it stands each goroutine with what it waits for, <code>[chan send]</code> or <code>[chan receive]</code>, and the line. Read that part first.</p>
<p>It only notices when <b>all</b> of them are stuck. One forgotten goroutine in a running server waits silently and keeps its memory. That is called a leak.</p>`,
      task: 'Run it and read who waits. Then repair the program without changing what it prints, <code>hello</code>.',
      ...fill(S`
package main

import "fmt"

func main() {
	ch := make(chan string)
	⟪go func() { ch <- "hello" }()¦ch <- "hello"⟫
	fmt.Println(<-ch)
}`),
      ...ask({ out: 'hello' }),
      hints: ['<code>main</code> sends, and waits for a receiver. The only receiver is the next line of <code>main</code> itself.', 'Send from a goroutine: <code>go func() { ch &lt;- "hello" }()</code>. A channel with room for one, <code>make(chan string, 1)</code>, works too.'],
    },
    {
      say: S`<p>Two goroutines that touch one variable without agreeing on an order make a <b>data race</b>, if at least one of them writes. <code>n++</code> is a read and then a write, and another can slip in between, so counts get lost. The real tool finds these with <code>go run -race</code>. The small Go never loses a count, but it watches in the same way and reports the race.</p>
<p>A <code>sync.Mutex</code> lets one in at a time: <code>mu.Lock()</code>, touch it, <code>mu.Unlock()</code>.</p>`,
      task: 'The total is right and the race is still there. Protect <code>n</code> with a mutex.',
      ...fill(S`
package main

import (
	"fmt"
	"sync"
)

func main() {
	var wg sync.WaitGroup
	⟪var mu sync.Mutex¦⟫
	n := 0
	for range 50 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			⟪mu.Lock()
			n++
			mu.Unlock()¦n++⟫
		}()
	}
	wg.Wait()
	fmt.Println(n)
}`),
      ...ask({ out: '50' }),
      hints: ['Make one mutex beside <code>n</code>: <code>var mu sync.Mutex</code>.', '<code>mu.Lock()</code> before <code>n++</code> and <code>mu.Unlock()</code> after it.'],
    },
    {
      say: '<p>The last question is the one to ask before you type <code>go</code>.</p>',
      quiz: {
        q: 'A tool adds up a short slice of 100 numbers. Somebody suggests a goroutine for each number, to make it faster. What do you say?',
        options: ['Good idea, goroutines cost nothing', 'Better with a mutex around the sum', 'Leave the loop: starting and meeting costs far more than an addition', 'Only on a computer with 100 cores'],
        answer: 2, why: 'A goroutine is cheap beside a network call and expensive beside one addition. Use them when there is waiting to overlap, or pieces of work large enough to share, and measure before you believe it.',
        wrong: { 0: 'They cost little, and an addition costs almost nothing. A hundred times little is more.', 1: 'Then it would be correct, and slower still: they would stand in line for the sum.', 3: 'Even there, handing over each number takes longer than adding it.' },
      },
    },
  ],
  outro: '<p>You can start work, hand values over, end a stream and read a deadlock. The rule underneath: every goroutine you start needs a way to finish.</p>',
};

export default [goroutines];

export const puzzles = [
  {
    id: 'gopher-runs', title: 'long notes',
    say: '<p>A sequencer writes a held note as the same number many times. Pack that into pairs.</p>',
    task: 'Write <code>pack</code>: for each run of equal numbers, a <code>Run</code> with the note and how often it came. <code>60 60 60 64 60</code> becomes <code>{60 3} {64 1} {60 1}</code>.',
    ...fill(S`
package main

import "fmt"

type Run struct{ Note, Times int }

func pack(notes []int) []Run {
	var out []Run
	⟪for _, n := range notes {
		k := len(out) - 1
		if k >= 0 && out[k].Note == n {
			out[k].Times++
		} else {
			out = append(out, Run{n, 1})
		}
	}¦⟫
	return out
}

func main() {
	fmt.Println(pack([]int{60, 60, 60, 64, 60}))
}`),
    ...ask({
      imports: ['fmt'],
      tests: S`func TestPack(t *testing.T) {
	for _, c := range []struct{ in []int; want string }{
		{[]int{60, 60, 60, 64, 60}, "[{60 3} {64 1} {60 1}]"},
		{[]int{7}, "[{7 1}]"},
		{nil, "[]"},
		{[]int{0, 0}, "[{0 2}]"},
	} {
		if got := fmt.Sprint(pack(c.in)); got != c.want {
			t.Fatalf("pack of %v gives %s, and it should be %s.", c.in, got, c.want)
		}
	}
}`,
    }),
    hints: ['Look at the last run you made: is it the same note?', 'If so, <code>out[len(out)-1].Times++</code>. Otherwise append <code>Run{n, 1}</code>. Mind the empty start.'],
  },
  {
    id: 'gopher-tags', title: 'who shares a tag',
    say: '<p>Each recording has tags. Turn the list around: for each tag, the recordings that have it.</p>',
    task: 'Write <code>byTag</code>. The names under a tag are in alphabetical order.',
    ...fill(S`
package main

import (
	"fmt"
	⟪"slices"¦⟫
)

func byTag(tags map[string][]string) map[string][]string {
	out := map[string][]string{}
	⟪for name, list := range tags {
		for _, tag := range list {
			out[tag] = append(out[tag], name)
		}
	}
	for _, names := range out {
		slices.Sort(names)
	}¦⟫
	return out
}

func main() {
	fmt.Println(byTag(map[string][]string{
		"harbour": {"water", "metal"},
		"canal":   {"water"},
	}))
}`),
    ...ask({
      imports: ['fmt'],
      tests: S`func TestByTag(t *testing.T) {
	in := map[string][]string{"d": {"x"}, "a": {"x", "y"}, "c": {"x"}, "b": {"x"}, "e": {}}
	if got := fmt.Sprint(byTag(in)); got != "map[x:[a b c d] y:[a]]" {
		t.Fatalf("For %v I got %s, and it should be map[x:[a b c d] y:[a]].", in, got)
	}
}`,
    }),
    hints: ['Two loops, one inside the other: recordings, then their tags.', 'Appending to a tag that isn\'t there yet works, because a missing slice is nil. Sort each list at the end with <code>slices.Sort</code>, since maps have no order.'],
  },
  {
    id: 'gopher-ask', title: 'answers in the right order',
    say: '<p>Several machines are asked at once and answer whenever they like. The list of answers must still match the list of questions.</p>',
    task: 'Write <code>askAll</code>: call <code>ask</code> for every name, all at the same time, and give the answers in the order of the names.',
    ...fill(S`
package main

import (
	"fmt"
	"sync"
	"time"
)

func askAll(names []string, ask func(string) int) []int {
	out := make([]int, len(names))
	⟪var wg sync.WaitGroup
	for i, name := range names {
		wg.Add(1)
		go func() {
			defer wg.Done()
			out[i] = ask(name)
		}()
	}
	wg.Wait()¦var _ sync.WaitGroup
	for i, name := range names {
		out[i] = ask(name)
	}⟫
	return out
}

func main() {
	slow := func(s string) int {
		time.Sleep(time.Second)
		return len(s)
	}
	fmt.Println(askAll([]string{"a", "bbb", "cc"}, slow))
}`),
    ...ask({
      out: '[1 3 2]',
      imports: ['fmt', 'time'],
      tests: S`func TestAskAll(t *testing.T) {
	names := []string{"dddd", "a", "ccc", "bb"}
	start := time.Now()
	got := askAll(names, func(s string) int {
		time.Sleep(time.Duration(len(s)) * time.Second)
		return len(s)
	})
	if fmt.Sprint(got) != "[4 1 3 2]" {
		t.Fatalf("The answers came back as %v, and they should be [4 1 3 2], in the order of the questions.", got)
	}
	if d := time.Since(start); d > 5*time.Second {
		t.Fatalf("The order is right, but it took %v. The slowest machine needs 4s, and the others can answer meanwhile.", d)
	}
}`,
    }),
    hints: ['Each goroutine can write to its own position of <code>out</code>. Different positions are different variables, so there is no race.', 'A <code>WaitGroup</code>, and in each goroutine <code>out[i] = ask(name)</code>. Wait before the return.'],
  },
].map(p => ({ bench: 'go', lang: 'go', ...p }));
