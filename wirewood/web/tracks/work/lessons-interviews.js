// chapter 2: coding, system design and behavioural interviews.
import { S, code, q, lesson } from './lib.js';

const method = lesson('method', 'a method for the coding interview', 25, 'ask, example, plain answer, better answer, test', [
  { say: `<p>One method that holds up under nerves:</p><ol><li>say the problem back, and ask about empty input, size, duplicates</li>
    <li>work one small example by hand</li><li>say the plain solution and its cost</li><li>improve it if the size needs it</li>
    <li>write it, then walk your example through the code</li></ol>
    <p><b>Cost</b> is how the work grows with input size n. Comparing all pairs grows like n², one pass like n.</p>
    <p>Say what you are doing as you go. Silence hides good thinking. "I'm storing what I've seen so each lookup is one step"
    is enough.</p>` },
  q('The prompt is "find two numbers in a list that add to a target". What is the best first move?',
    ['ask what to return, whether there is always an answer, and how long the list gets', 'start typing the fastest solution you remember', 'think in silence until it is complete'], 0,
    'The answers change the code, and the interviewer hears how you think.', { 1: 'You may solve a different problem.', 2: 'They cannot give a hint to silence.' }),
  code(`<p>The pairs solution works and is slow. Keep a dictionary from each value to its place: for each new x, ask whether
    <code>target - x</code> has been seen.</p>`, 'Make <code>two_sum</code> one pass. It returns the two places, or <code>None</code>.',
    S`def two_sum(xs, target):
    ⟪seen = {}
    for i, x in enumerate(xs):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i¦for i in range(len(xs)):
        for j in range(i + 1, len(xs)):
            if xs[i] + xs[j] == target:
                return [i, j]⟫
    return None

big = list(range(100000))
print(two_sum([2, 7, 11], 9))
`, [['two_sum([2, 7, 11], 9)', [0, 1]], ['two_sum([3, 3], 6)', [0, 1], 'Look before you store.'], ['two_sum([1], 2)', null], ['two_sum(big, 199997)', [99998, 99999]]],
    { py: { seconds: 5 } }),
  code(`<p>A bug hunt, of the kind you find by walking an example through. This should say whether brackets are matched.</p>`,
    'Find the two cases it gets wrong and repair it.',
    S`def matched(text):
    want = {")": "(", "]": "["}
    stack = []
    for c in text:
        if c in "([":
            stack.append(c)
        elif c in want:
            if ⟪not stack or stack.pop() != want[c]¦stack and stack.pop() != want[c]⟫:
                return False
    return ⟪not stack¦True⟫

print(matched("([a])"), matched(")("), matched("(("))
`, [['matched("([a])")', true], ['matched(")(")', false, 'A closer with nothing open.'], ['matched("((")', false, 'What is left at the end?'], ['matched("(]")', false]]),
  q('You are stuck for two minutes. What helps?', ['say where you are stuck, try a smaller example, offer the slow version', 'apologise repeatedly', 'write code you don\'t believe to look busy'], 0,
    'A working slow answer with an honest note about its cost is a real result.', { 1: 'It spends time and tells them nothing.', 2: 'You will have to explain it.' }),
]);

const timed = lesson('timed', 'three problems against the clock', 45, 'set 15 minutes for each and talk aloud', [
  { say: `<p>Set a timer for 15 minutes a problem and speak as if someone were listening. Record yourself once and play it back:
    the long silences are what to practise. Anthropic's careers page says technical interviews use live coding, and that you may
    look things up. Check the page, it may have changed. Its candidate guidance says no AI help in live interviews unless they
    say otherwise.</p>` },
  code(`<p><b>Problem 1.</b> Given intervals <code>[start, end]</code> in any order, merge those that overlap or touch.</p>`, 'Write <code>merge</code>.',
    S`def merge(spans):
    out = []
    ⟪for a, b in sorted(spans):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])¦⟫
    return out

print(merge([[5, 7], [1, 3], [2, 4]]))
`, [['merge([[5, 7], [1, 3], [2, 4]])', [[1, 4], [5, 7]]], ['merge([[1, 9], [2, 3]])', [[1, 9]], 'One inside another.'], ['merge([[1, 2], [2, 3]])', [[1, 3]]], ['merge([])', []]]),
  code(`<p><b>Problem 2.</b> A grid of strings, <code>#</code> is a wall. Return the fewest steps from the top left to the bottom
    right, moving up, down, left or right, or -1. <b>Breadth-first search</b> visits places in order of distance, with a queue.</p>`, 'Write <code>steps</code>.',
    S`from collections import deque

def steps(grid):
    h, w = len(grid), len(grid[0])
    todo, seen = deque([(0, 0, 0)]), {(0, 0)}
    ⟪while todo:
        r, c, d = todo.popleft()
        if (r, c) == (h - 1, w - 1):
            return d
        for y, x in ((r+1, c), (r-1, c),
                     (r, c+1), (r, c-1)):
            if (0 <= y < h and 0 <= x < w
                    and grid[y][x] != "#"
                    and (y, x) not in seen):
                seen.add((y, x))
                todo.append((y, x, d + 1))¦⟫
    return -1

print(steps(["..#", ".#.", "..."]))
`, [['steps(["..#", ".#.", "..."])', 4], ['steps([".#", "#."])', -1], ['steps(["."])', 0], ['steps(["." * 200] * 200)', 398, 'Mark a place as seen when you add it.']], { py: { seconds: 5 } }),
  code(`<p><b>Problem 3.</b> Return the k most common words, commonest first, ties in alphabetical order.</p>`, 'Write <code>top</code>.',
    S`from collections import Counter

def top(words, k):
    n = Counter(words)
    return ⟪sorted(n, key=lambda w: (-n[w], w))[:k]¦[]⟫

print(top("b a c a b a".split(), 2))
`, [['top("b a c a b a".split(), 2)', ['a', 'b']], ['top("z y x".split(), 2)', ['x', 'y']], ['top([], 3)', []]]),
  q('Your solution to problem 3 sorts all n different words. The interviewer asks about millions of words and k = 10. A fair answer?',
    ['keep a heap of the best 10, about n log k instead of n log n, and say when the simple sort is still fine', 'sorting is always too slow', 'there is nothing to say'], 0,
    '<code>heapq.nsmallest</code> does this. Naming the trade-off matters more than the trick.', { 1: 'It depends on n and on how often it runs.', 2: 'This is where they see judgement.' }),
]);

const numbers = lesson('numbers', 'system design: rough numbers', 20, 'estimate load and storage before drawing boxes', [
  { say: `<p>A system design interview gives a vague request, such as "a service that stores short voice notes". Start by asking
    who uses it and what must not fail. Then estimate, with round numbers and stated guesses. A day has 86 400 seconds, near 100 000.</p>` },
  code('<p>One million people send 5 notes a day. The busiest moment is taken as 3 times the average.</p>', 'Return average and peak requests a second.',
    S`def load(users, per_day, peak=3):
    average = ⟪users * per_day / 86400¦0⟫
    return average, average * peak

print(load(1_000_000, 5))
`, [['round(load(1_000_000, 5)[0])', 58], ['round(load(1_000_000, 5)[1])', 174]]),
  code('<p>A bug hunt: this storage estimate is off. Notes are kept for a year, in 3 copies, 200 KB each. Answer in terabytes (10¹² bytes).</p>', 'Repair <code>terabytes</code>.',
    S`def terabytes(notes_a_day, kb, copies=3, days=365):
    total = notes_a_day * kb * ⟪1000¦1⟫ * copies * days
    return total / 1e12

print(terabytes(5_000_000, 200))
`, [['terabytes(5_000_000, 200)', 1095, 'kb is in thousands of bytes.']]),
  q('Your estimate says 174 requests a second at peak. What does that suggest?', ['a few ordinary servers can do it, so spend the design effort on storage and failure', 'you need hundreds of machines', 'the number is useless because it is rough'], 0,
    'An estimate is there to decide what matters. Say your assumptions so they can be corrected.', { 1: 'One modern server handles many such small requests.', 2: 'Within a factor of a few is enough to choose.' }),
]);

const walk = lesson('walk', 'system design: a scored walk-through', 30, 'say the trade-offs, then mark your own answer', [
  { say: `<p>A shape for 40 minutes: requirements and numbers, then the data and the API, then the boxes, then what breaks. Every
    choice buys one thing and costs another. A <b>cache</b> makes reads quick and can show old data. A <b>queue</b> survives bursts
    and makes the result arrive later. More <b>copies</b> survive failures and must be kept in step.</p>` },
  q('Turning speech to text takes 20 s. The app should answer a new note at once. What fits?', ['save the note, put a job on a queue, show the text when a worker finishes', 'keep the request open until the text is ready', 'cache the text before it exists'], 0,
    'The cost: the text is late, and you must handle a job that fails or runs twice.', { 1: 'Phones drop long requests, and servers fill up with waiting.', 2: 'There is nothing to cache yet.' }),
  code(`<p>A job may run twice after a crash. Work that is safe to repeat is <b>idempotent</b>.</p>`, 'Make <code>charge</code> count each job id once.',
    S`done = set()
minutes_used = {}

def charge(job, user, minutes):
    ⟪if job in done:
        return
    done.add(job)¦⟫
    minutes_used[user] = minutes_used.get(user, 0) + minutes

charge("j1", "ann", 4)
charge("j1", "ann", 4)
charge("j2", "ann", 1)
print(minutes_used)
`, [['minutes_used["ann"]', 5, 'Remember which jobs you have handled.']]),
  code(`<p>Now mark an answer. These weights are this course's own rubric, not any company's. Fill <code>covered</code> with what you
    actually said when you practised the voice-note design aloud.</p>`, 'Write <code>score</code>: add the weights of the covered points, counting each once.',
    S`RUBRIC = {"requirements": 2, "numbers": 2, "data": 1,
          "api": 1, "boxes": 1, "failure": 2,
          "trade-offs": 2, "monitoring": 1}

def score(covered):
    return ⟪sum(RUBRIC.get(p, 0) for p in set(covered))¦0⟫

def left(covered):
    return sorted(set(RUBRIC) - set(covered))

covered = ["boxes", "numbers"]
print(score(covered), "of", sum(RUBRIC.values()))
print("not said:", left(covered))
`, [['score(["boxes", "numbers"])', 3], ['score(["failure", "failure", "jokes"])', 2], ['score(list(RUBRIC))', 12]]),
  q('The interviewer says "what if that database dies?" Your best reply?', ['say what users see, what data could be lost, and what you would add, with its cost', 'say it will not die', 'start the design again'], 0,
    'It is an invitation to show the trade-off, not an attack.', { 1: 'Every part fails eventually.', 2: 'Change the part in question.' }),
]);

const stories = lesson('stories', 'stories for the behavioural interview', 30, 'situation, task, action, result, on your own words', [
  { say: `<p>"Tell me about a time when…" asks for one real event. <b>STAR</b> gives it a shape: the <b>situation</b>, your
    <b>task</b>, the <b>action</b> you took, and the <b>result</b>, with what you learned. The action is the longest part and says
    "I". Two minutes aloud is plenty. Work from school, volunteering or home counts.</p>` },
  code('<p>A checker for the parts. A story is a dictionary with one text per part. A part with fewer than 5 words is not yet told.</p>', 'Return the parts still to write, in STAR order.',
    S`PARTS = ["situation", "task", "action", "result"]

def thin(story):
    return ⟪[p for p in PARTS
            if len(story.get(p, "").split()) < 5]¦[]⟫

draft = {"situation": "Our demo broke a day before",
         "task": "fix it"}
print(thin(draft))
`, [['thin(draft)', ['task', 'action', 'result']], ['thin({p: "one two three four five" for p in PARTS})', []]]),
  code(`<p>A bug hunt. This should say whether the action is mostly about you: more "I" than "we". It counts letters inside words,
    so "pair" and "answer" count too.</p>`, 'Count whole words.',
    S`def mine(action):
    words = ⟪action.lower().replace(",", " ").split()¦action.lower()⟫
    return words.count("i") > words.count("we")

print(mine("We met, I read the logs, I fixed it"))
`, [['mine("We met, I read the logs, I fixed it")', true], ['mine("We planned and we built it")', false], ['mine("We will find it, we said, in time")', false]]),
  code(`<p>Now your own. Replace the four texts with a true story and read what the checker says. It stays in this program on this
    computer and nothing is sent anywhere. The check below only tests the function.</p>`, 'Write <code>notes</code>: the advice for one story.',
    S`PARTS = ["situation", "task", "action", "result"]
story = {
    "situation": "",
    "task": "",
    "action": "",
    "result": "",
}

def notes(s):
    out = [p + " is missing" for p in PARTS if not s.get(p)]
    ⟪total = sum(len(s.get(p, "").split()) for p in PARTS)
    act = len(s.get("action", "").split())
    if total and act * 3 < total:
        out.append("action is short")¦⟫
    return out

print(notes(story))
`, [['notes({"situation": "a b c d e f", "task": "a b c", "action": "I did", "result": "ok"})', ['action is short']],
      ['notes({"situation": "a", "task": "b", "action": "c d e", "result": "f"})', []], ['len(notes({}))', 4]], {}),
  q('The question is about a failure. Which story serves you?', ['a real mistake of yours, what you did about it, and what you changed since', '"I work too hard"', 'a failure that was entirely someone else\'s'], 0,
    'They are asking how you behave when you are wrong.', { 1: 'It dodges the question, and it shows.', 2: 'It says nothing about you.' }),
]);

export default [{ ...method, chapter: 'interviews', chapterNote: 'code, design and your own stories, practised aloud' }, timed, numbers, walk, stories];
