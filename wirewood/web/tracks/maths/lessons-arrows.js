// Chapter 1: arrows (vectors), moves of space (matrices), and undoing them (solving).
import { S, ask, eq, near, RAISES } from './lib.js';
import { play } from './figs.js';
import { range } from './math.js';

const crowd = d => { const x = range(-1, 1, 120), y = x.map(c => Math.pow(Math.max(0, 1 - c * c), (d - 3) / 2)), t = y.reduce((s, v) => s + v, 0) / 60; return { x, y: y.map(v => v / t) }; };
const crowds = { kind: 'plot', title: 'the cosine between two arrows picked at random', xr: [-1, 1], xlabel: 'cosine', h: 260, series: [[3, '3 numbers long'], [30, '30 numbers'], [300, '300 numbers']].map(([d, name]) => ({ name, ...crowd(d) })) };

const arrows = {
  id: 'arrows', title: 'arrows', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'vectors: adding, length, the dot product, angles, shadows and likeness',
  steps: [
    {
      bench: 'play', fig: play('sum'),
      say: `<p>A <b>vector</b> is an arrow: so far to the right, so far up. Written down it is only a list of numbers,
        <code>[2, 0.5]</code>. Two numbers make an arrow on paper, three an arrow in a room, and 512 an arrow in a space
        nobody can picture, which obeys the same rules.</p>
        <p>To <b>add</b> two arrows, walk the first, then the second from where you stand. In numbers: add them place by
        place. Mixing two tracks is exactly this, with one number a sample.</p>
        ${eq('a + b = [a₁ + b₁, a₂ + b₂]')}`,
      task: 'Drag a and b (both at least 1 long) so that the orange sum ends in the open square.',
      check: v => near(v.sum[0], 1, 0.16) && near(v.sum[1], 3, 0.06) ? (Math.hypot(...v.a) >= 0.99 && Math.hypot(...v.b) >= 0.99 ? true : 'The sum is in place, but one of the arrows is shorter than 1.') : 'The open square sits at [1, 3]. The two first numbers must add up to 1 and the two second numbers to 3.',
      hints: ['Put a somewhere, then ask what is still missing: b is that.', 'For example a = [2, 1] and b = [−1, 2].'],
      solution: { a: [2, 1], b: [-1, 2] },
    },
    {
      say: `<p>Two more operations and you have the whole kit. <b>Scaling</b> multiplies every number by the same k: a
        fader. <b>Length</b> is Pythagoras, in any number of places:</p>
        ${eq('‖a‖ = √(Σ a<sub>i</sub>²)', '“the length (or norm) of a”')}
        <p>Divide an arrow by its own length and it becomes exactly 1 long and keeps its direction: a
        <b>unit vector</b>. That is called <b>normalising</b>, and it is what you do whenever only the direction
        matters.</p>
        <p><code>zip(a, b)</code> walks along two lists together, handing you one pair at a time.</p>`,
      task: 'Finish the four functions. <code>unit</code> of an all-zero arrow has no direction: let it raise a <code>ValueError</code>.',
      code: S`import math

def add(a, b):
    return [x + y for x, y in zip(a, b)]

def scale(k, a):
    ...

def length(a):
    ...

def unit(a):
    ...

print(length([3, 4]), unit([3, 4]))
`,
      ...ask([['add([1, 2, 3], [4, 5, 6])', [5, 7, 9]], ['scale(-2, [1, 0.5])', [-2, -1]], ['length([3, 4])', 5], ['length([1] * 16)', 4, 'Sixteen ones: the root of 16.'], ['unit([3, 4])', [0.6, 0.8]], ['length(unit([5, -2, 0.3, 9]))', 1], ['raises(lambda: unit([0, 0]))', 'ValueError', 'Raise it yourself when the length is 0.']], { setup: RAISES }),
      hints: ['<code>scale</code>: <code>[k * x for x in a]</code>', '<code>length</code>: <code>math.sqrt(sum(x * x for x in a))</code>', '<code>unit</code>: <code>if n == 0: raise ValueError("no direction")</code>, then scale by 1 / n.'],
      solution: S`import math

def add(a, b):
    return [x + y for x, y in zip(a, b)]

def scale(k, a):
    return [k * x for x in a]

def length(a):
    return math.sqrt(sum(x * x for x in a))

def unit(a):
    n = length(a)
    if n == 0:
        raise ValueError("a zero arrow has no direction")
    return scale(1 / n, a)

print(length([3, 4]), unit([3, 4]))
`,
    },
    {
      bench: 'play', fig: play('shadow'),
      say: `<p>How much does one arrow go along with another? Let light fall straight onto the line of b, and look at the
        <b>shadow</b> of a (blue).</p>
        <p>The <b>dot product</b> multiplies the arrows place by place and adds up. It comes out as the length of the
        shadow times the length of b:</p>
        ${eq('a · b = Σ a<sub>i</sub> b<sub>i</sub> = ‖a‖ ‖b‖ cos θ', '“a dot b”; θ is the angle between them')}
        <p>Pointing the same way: large. Pointing against each other: negative. At a right angle: no shadow at all, and
        the dot is 0. That last case has its own word, <b>orthogonal</b>.</p>`,
      task: 'Make the dot product 0 with both arrows at least 1.5 long.',
      check: v => v.la < 1.49 || v.lb < 1.49 ? 'One of the arrows is shorter than 1.5. (A zero arrow has dot 0 with everything, which tells you little.)' : Math.abs(v.dot) < 0.05 ? true : `The dot is ${+v.dot.toFixed(2)}: the angle is ${v.angle < 90 ? 'still under' : 'over'} 90 degrees.`,
      hints: ['Turn a until its shadow shrinks to nothing.', 'Swap the two numbers of b and flip one sign: [3, 1] and [−1, 3].'],
      solution: { a: [-1, 3], b: [3, 1] },
    },
    {
      say: `<p>Turn the formula round and you can measure an angle between any two lists:</p>
        ${eq('cos θ = a · b / (‖a‖ ‖b‖)')}
        <p>This number on its own is the <b>cosine similarity</b>: 1 for the same direction, 0 for nothing in common, −1
        for opposite. It forgets the lengths. <code>math.acos</code> turns it back into an angle.</p>
        <p>This version works for months and then crashes on two arrows that are <i>the same</i>. Computers round: a
        cosine can come out as 1.0000000000000002, and no angle has that cosine.</p>`,
      task: 'Find out what happens with <code>angle([1, 1, 1], [1, 1, 1])</code> and repair <code>angle</code>.',
      code: S`import math

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def cosine(a, b):
    na = math.sqrt(dot(a, a))
    nb = math.sqrt(dot(b, b))
    return dot(a, b) / (na * nb)

def angle(a, b):
    return math.degrees(math.acos(cosine(a, b)))

print(angle([1, 0], [1, 1]))
print(cosine([1, 1, 1], [1, 1, 1]))
print(angle([1, 1, 1], [1, 1, 1]))
`,
      ...ask([['angle([1, 1, 1], [1, 1, 1])', 0, 'Hold the cosine between −1 and 1 before taking acos.', 1e-4], ['angle([1, 1, 1], [-1, -1, -1])', 180, 'The other end needs holding too.', 1e-4], ['angle([1, 0], [1, 1])', 45], ['angle([2, 0], [0, 5])', 90]]),
      hints: ['<code>min(1, c)</code> stops c from passing 1.', '<code>max(-1, min(1, c))</code> holds both ends.'],
      solution: S`import math

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def cosine(a, b):
    na = math.sqrt(dot(a, a))
    nb = math.sqrt(dot(b, b))
    return dot(a, b) / (na * nb)

def angle(a, b):
    c = max(-1.0, min(1.0, cosine(a, b)))
    return math.degrees(math.acos(c))

print(angle([1, 0], [1, 1]))
print(cosine([1, 1, 1], [1, 1, 1]))
print(angle([1, 1, 1], [1, 1, 1]))
`,
    },
    {
      say: `<p>The shadow is useful in itself. The part of a that lies along b is called the <b>projection</b>:</p>
        ${eq('p = (a · b / b · b) b', 'how many b’s fit along a, times b')}
        <p>What is left, a − p, is at a right angle to b. So any arrow splits into a part along b and a part that has
        nothing to do with b.</p>
        <p>That removes hum. Below, a recording is a faint tune plus mains hum at 50 Hz. Project the recording onto a pure
        50 Hz sine, take that part away, and the hum goes while the rest stays. (Here the hum is in step with our sine.
        In a real room you'd project onto a cosine as well.)</p>`,
      task: 'Write <code>project(a, b)</code> and <code>without(a, b)</code>, the part of a that isn’t along b.',
      code: S`import math
import show

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def project(a, b):
    return b                    # how many b's fit along a?

def without(a, b):
    return a

def sine(f, n=800, rate=8000):
    return [math.sin(2 * math.pi * f * i / rate)
            for i in range(n)]

hum = sine(50)
tune = [0.3 * x for x in sine(440)]
tape = [t + 0.8 * h for t, h in zip(tune, hum)]
clean = without(tape, hum)
show.lines({"tape": tape[:400], "clean": clean[:400]})
`,
      ...ask([['project([2, 2], [3, 0])', [2, 0], 'Divide a·b by b·b, then scale b.'], ['project([1, 2], [-4, 0])', [1, 0], 'The length of b, and which way it points, should not matter.'], ['without([2, 2], [3, 0])', [0, 2]], ['dot(without([1, 2, 3], [4, 5, 6]), [4, 5, 6])', 0], ['max(abs(c - t) for c, t in zip(without(tape, hum), tune))', v => v < 1e-6 || 'The cleaned tape still differs from the tune.']]),
      hints: ['<code>k = dot(a, b) / dot(b, b)</code> is one number.', '<code>project</code> gives <code>[k * y for y in b]</code>.', '<code>without</code>: subtract the projection place by place.'],
      solution: S`import math
import show

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def project(a, b):
    k = dot(a, b) / dot(b, b)
    return [k * y for y in b]

def without(a, b):
    return [x - p for x, p in zip(a, project(a, b))]

def sine(f, n=800, rate=8000):
    return [math.sin(2 * math.pi * f * i / rate)
            for i in range(n)]

hum = sine(50)
tune = [0.3 * x for x in sine(440)]
tape = [t + 0.8 * h for t, h in zip(tune, hum)]
clean = without(tape, hum)
show.lines({"tape": tape[:400], "clean": clean[:400]})
`,
    },
    {
      say: `<p>Four numbers can describe a timbre: how loud the first four partials are. The shelf below has three
        instruments (invented, but shaped like the real ones). Then comes a <b>quiet</b> clarinet, and the program must
        name it.</p>
        <p>It picks the nearest arrow by distance, ‖a − b‖, and says flute. Look at why: a quiet sound is a short arrow, and
        a short arrow is near anything that is not very long. The question here was about direction.</p>`,
      task: 'Make <code>closest</code> pick by likeness of direction, so that loudness no longer matters.',
      code: S`import math

SHELF = {
    "flute":    [1.0, 0.30, 0.10, 0.05],
    "clarinet": [1.0, 0.05, 0.70, 0.05],
    "violin":   [1.0, 0.80, 0.60, 0.50],
}

def distance(a, b):
    return math.sqrt(sum((x - y) ** 2
                         for x, y in zip(a, b)))

def closest(sound):
    return min(SHELF,
               key=lambda name: distance(sound, SHELF[name]))

print(closest([0.20, 0.01, 0.14, 0.01]))    # clarinet, quiet
`,
      ...ask([['closest([0.20, 0.01, 0.14, 0.01])', 'clarinet', 'Compare cosines, and take the largest one.'], ['closest([5, 1.6, 0.4, 0.2])', 'flute', 'A loud flute is still a flute.'], ['closest([0.1, 0.08, 0.06, 0.05])', 'violin'], ['closest([10, 0.5, 7, 0.5])', 'clarinet']]),
      hints: ['You need a <code>cosine(a, b)</code>: the dot over both lengths.', 'Large is alike now, so <code>min</code> becomes <code>max</code>.', '(Normalising both arrows first and keeping the distance works too.)'],
      solution: S`import math

SHELF = {
    "flute":    [1.0, 0.30, 0.10, 0.05],
    "clarinet": [1.0, 0.05, 0.70, 0.05],
    "violin":   [1.0, 0.80, 0.60, 0.50],
}

def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    return dot / (math.hypot(*a) * math.hypot(*b))

def closest(sound):
    return max(SHELF,
               key=lambda name: cosine(sound, SHELF[name]))

print(closest([0.20, 0.01, 0.14, 0.01]))    # clarinet, quiet
`,
    },
    {
      fig: crowds,
      say: `<p>Language models turn a word into an arrow of hundreds or thousands of numbers. Such a space behaves in a way
        paper never shows. Pick two arrows at random and measure their cosine: on paper anything can happen. With 300
        numbers it is nearly always close to 0. The typical size is about 1/√d, for d numbers.</p>
        <p>So in a large space there is room for a huge number of directions that hardly touch one another.</p>`,
      quiz: { q: 'You compare 768-number arrows of two field recordings and get a cosine of 0.25. What is a careful reading?', options: [
        'They are unlike: 0.25 is much nearer to 0 than to 1',
        'They are a quarter alike',
        'Far more than chance if arrows were spread evenly (about 0.04 is typical), but first check what unrelated recordings score in this very model',
        'They are nearly the same, because in 768 dimensions every cosine is close to 0'],
        answer: 2, why: '1/√768 is about 0.036, so 0.25 is some seven times the usual accident. But the arrows of a real model are seldom spread evenly: often even unrelated things share a direction. Only a baseline from the same model tells you what is high.',
        wrong: { 0: 'On paper, yes. In 768 dimensions random arrows sit within a few hundredths of 0, so 0.25 can mean a lot.', 1: 'A cosine is no percentage. It is a dot product of directions, and what counts as high depends on the space.', 3: 'It is random ones that are close to 0. This one is far from 0 for so many dimensions, yet that alone doesn’t make them the same.' } },
    },
  ],
  outro: 'Add, scale, dot. Projection, angle, likeness and hum removal all came out of those three, and so will nearly everything else in this module.',
};

const moves = {
  id: 'moves', title: 'moves of space', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'matrices as something you do to a whole room at once; multiplying, shapes, broadcasting',
  steps: [
    {
      bench: 'play', fig: play('grid'),
      say: `<p>Take hold of the paper itself. The grid has two basic arrows: <b>i</b>, one step right, and <b>j</b>, one step
        up. Decide where those two should land, and every other point knows where to go: a point at [3, 2] is three i's
        and two j's, before and after.</p>
        <p>Write the landing places as two <b>columns</b> and you have a <b>matrix</b>:</p>
        ${eq('M = [[a, b], [c, d]]', 'i lands on [a, c], the first column; j lands on [b, d], the second')}
        <p>A matrix is a move of the whole space that keeps lines straight, spacing even, and the middle where it is. The L
        shape is a small room plan; watch it.</p>`,
      task: 'Turn the plan a quarter turn to the left (against the clock), without stretching it.',
      check: v => near(v.i[0], 0, 0.06) && near(v.i[1], 1, 0.06) && near(v.j[0], -1, 0.06) && near(v.j[1], 0, 0.06) ? true : v.det < 0 ? 'The room is mirrored now: a turn never does that. i goes up and j goes left.' : 'After a quarter turn to the left, what pointed right points up. And what pointed up?',
      hints: ['i should land on [0, 1].', 'j should land on [−1, 0].'],
      solution: { i: [0, 1], j: [-1, 0] },
    },
    {
      say: `<p>In code a matrix is a list of rows. To move a point, take x times the first column plus y times the second.
        Worked out per place, that is a dot product of each <b>row</b> with the point:</p>
        ${eq('(Mv)<sub>i</sub> = Σ<sub>j</sub> M<sub>ij</sub> v<sub>j</sub>', 'place i of the answer is row i dotted with v')}
        <p>Both pictures are true. Columns tell you what the move <i>does</i>; rows tell you how to <i>calculate</i>
        it.</p>
        <p>Turning by θ sends i to [cos θ, sin θ] and j to [−sin θ, cos θ]. You have seen both on the circle.</p>`,
      task: 'Write <code>apply(M, v)</code> for a matrix of any size, and <code>turn(t)</code>, the matrix that turns by t radians.',
      code: S`import math
import show

def apply(M, v):
    ...

def turn(t):
    return [[1, 0], [0, 1]]     # leaves everything in place

plan = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2], [0, 0]]
moved = [apply(turn(math.pi / 6), p) or p for p in plan]
show.lines({"plan": ([p[0] for p in plan], [p[1] for p in plan]),
            "turned": ([p[0] for p in moved],
                       [p[1] for p in moved])},
           xr=[-2, 4], yr=[-1, 4])
`,
      ...ask([['apply([[1, 2], [3, 4]], [1, 0])', [1, 3], 'The arrow i should land on the first column.'], ['apply([[1, 2], [3, 4]], [1, 1])', [3, 7]], ['apply([[1, 0, 2], [0, 1, 1]], [5, 6, 7])', [19, 13], 'Two rows of three: three numbers go in, two come out.'], ['apply(turn(math.pi / 2), [1, 0])', [0, 1]], ['apply(turn(math.pi / 2), [0, 1])', [-1, 0], 'Check the sign of the sine in the second column.']]),
      hints: ['One dot product a row: <code>[sum(m * x for m, x in zip(row, v)) for row in M]</code>', '<code>turn</code>: rows are <code>[cos, -sin]</code> and <code>[sin, cos]</code>.'],
      solution: S`import math
import show

def apply(M, v):
    return [sum(m * x for m, x in zip(row, v)) for row in M]

def turn(t):
    return [[math.cos(t), -math.sin(t)],
            [math.sin(t), math.cos(t)]]

plan = [[0, 0], [3, 0], [3, 1], [1, 1], [1, 2], [0, 2], [0, 0]]
moved = [apply(turn(math.pi / 6), p) or p for p in plan]
show.lines({"plan": ([p[0] for p in plan], [p[1] for p in plan]),
            "turned": ([p[0] for p in moved],
                       [p[1] for p in moved])},
           xr=[-2, 4], yr=[-1, 4])
`,
    },
    {
      say: `<p>Do one move, then another: the pair is again a single move, and so a single matrix. That is all matrix
        <b>multiplication</b> is.</p>
        ${eq('(AB)<sub>ij</sub> = Σ<sub>k</sub> A<sub>ik</sub> B<sub>kj</sub>', 'row i of A dotted with column j of B')}
        <p>AB means “first B, then A”, because in ABv the B stands next to v. And the order counts: stretch then turn is
        not turn then stretch.</p>
        <p>The <b>transpose</b> Mᵀ swaps rows and columns: mirror the table over its diagonal. <code>zip(*M)</code> does
        it, by handing you the columns one at a time.</p>`,
      task: 'Write <code>matmul(A, B)</code> for any sizes that fit, and <code>transpose(M)</code>. When the sizes don’t fit, raise a <code>ValueError</code>.',
      code: S`import show

def transpose(M):
    ...

def matmul(A, B):
    ...

wide = [[2, 0], [0, 1]]         # twice as wide
left = [[0, -1], [1, 0]]        # a quarter turn left
show.matrix(matmul(left, wide) or [[0]], title="widen, then turn")
show.matrix(matmul(wide, left) or [[0]], title="turn, then widen")
`,
      ...ask([['matmul([[0, -1], [1, 0]], [[2, 0], [0, 1]])', [[0, -1], [2, 0]], 'Row of the left one, column of the right one.'], ['matmul([[2, 0], [0, 1]], [[0, -1], [1, 0]])', [[0, -2], [1, 0]]], ['matmul([[1, 2, 3]], [[4], [5], [6]])', [[32]], 'One row times one column is a dot product.'], ['matmul([[1], [2]], [[3, 4, 5]])', [[3, 4, 5], [6, 8, 10]]], ['transpose([[1, 2, 3], [4, 5, 6]])', [[1, 4], [2, 5], [3, 6]]], ['raises(lambda: matmul([[1, 2]], [[1, 2]]))', 'ValueError', 'The width of A must equal the height of B. zip would cut the longer one off and say nothing.']], { setup: RAISES }),
      hints: ['<code>transpose</code>: <code>[list(col) for col in zip(*M)]</code>', 'Compare <code>len(A[0])</code> with <code>len(B)</code> first.', '<code>[[sum(a * b for a, b in zip(row, col)) for col in zip(*B)] for row in A]</code>'],
      solution: S`import show

def transpose(M):
    return [list(col) for col in zip(*M)]

def matmul(A, B):
    if len(A[0]) != len(B):
        raise ValueError(f"width {len(A[0])}, height {len(B)}")
    cols = transpose(B)
    return [[sum(a * b for a, b in zip(row, col))
             for col in cols] for row in A]

wide = [[2, 0], [0, 1]]         # twice as wide
left = [[0, -1], [1, 0]]        # a quarter turn left
show.matrix(matmul(left, wide) or [[0]], title="widen, then turn")
show.matrix(matmul(wide, left) or [[0]], title="turn, then widen")
`,
    },
    {
      say: `<p>Machine learning is mostly bookkeeping of <b>shapes</b>. A shape is (rows, columns). When two matrices meet, the
        inner numbers must agree and disappear:</p>
        ${eq('(m, <b>n</b>) @ (<b>n</b>, p) → (m, p)', '@ is Python’s sign for matrix multiplication')}
        <p>So 32 recordings of 128 numbers each are a (32, 128). A layer that turns 128 numbers into 10 is a (128, 10), and
        out comes (32, 10): ten answers a recording.</p>`,
      quiz: { q: 'X is (32, 128). You need the likeness (dot product) of every recording with every other one. Which one gives it?', options: [
        'X @ X, because both are X',
        'Xᵀ @ X, a (128, 128)',
        'X @ Xᵀ, a (32, 32)',
        'X * X, a (32, 128)'],
        answer: 2, why: '(32, 128) @ (128, 32) gives (32, 32): row i of X dotted with row j of X. This table, softened into weights, is the core of attention in a language model.',
        wrong: { 0: 'The inner numbers are 128 and 32: they don’t agree, so it can’t be done.', 1: 'It fits, and it means something else: how the 128 features go together, over all recordings. You’ll meet it as covariance.', 3: 'The star multiplies place by place. No recording meets another one.' } },
    },
    {
      say: `<p>Now the same thing fast. <b>numpy</b> keeps the numbers side by side in one block of memory, in
        <code>array</code>s, and does the loops in compiled code.</p>
        <p>One layer of a neural network is <code>X @ W + b</code>: turn the rows, then shift them. Look at the shapes:
        X @ W is (4, 2) and b is (2,). They don't match, yet it works. numpy lines shapes up <b>from the right</b>, and any
        side that is 1 or missing is repeated to fit. That is <b>broadcasting</b>: here b is added to each row.</p>`,
      task: 'Write <code>layer(X, W, b)</code>. Then <code>centred(X)</code>: X with the mean of each column taken away.',
      code: S`import time
import numpy as np

def layer(X, W, b):
    ...

def centred(X):
    return X - X.mean()         # one mean for everything

X = np.arange(12.0).reshape(4, 3)
W = np.array([[1.0, 0], [0, 1], [1, 1]])
b = np.array([10.0, 20])
print(X.shape, "@", W.shape, "+", b.shape)
print(layer(X, W, b))
print(centred(X))

A = np.random.default_rng(0).random((300, 300))
t = time.perf_counter(); A @ A
t = time.perf_counter() - t
print(f"27 million multiplications: {t:.4f} s")
`,
      ...ask([['layer(X, W, b)', [[12, 23], [18, 29], [24, 35], [30, 41]], 'Multiply first, then add b.'], ['list(layer(np.ones((5, 3)), W, b).shape)', [5, 2]], ['centred(X).mean(axis=0)', [0, 0, 0], 'One mean a column: <code>X.mean(axis=0)</code> squashes the rows away.'], ['centred(np.array([[1.0, 100], [3, 300]]))', [[-1, -100], [1, 100]]]], { need: ['numpy'] }),
      hints: ['<code>return X @ W + b</code>', '<code>axis=0</code> runs down the rows, and leaves one number a column.'],
      solution: S`import time
import numpy as np

def layer(X, W, b):
    return X @ W + b

def centred(X):
    return X - X.mean(axis=0)

X = np.arange(12.0).reshape(4, 3)
W = np.array([[1.0, 0], [0, 1], [1, 1]])
b = np.array([10.0, 20])
print(X.shape, "@", W.shape, "+", b.shape)
print(layer(X, W, b))
print(centred(X))

A = np.random.default_rng(0).random((300, 300))
t = time.perf_counter(); A @ A
t = time.perf_counter() - t
print(f"27 million multiplications: {t:.4f} s")
`,
    },
    {
      say: `<p>Broadcasting has a dark side: it makes some mistakes <i>work</i>. This is one of the most expensive bugs in
        machine learning, because nothing stops and nothing is printed.</p>
        <p>A model guesses the loudness of five recordings. The guesses are perfect, so the mean squared error should be 0.
        It says 4. The guesses came out of a layer, so they have the shape (5, 1); the measured values are a plain
        (5,).</p>`,
      task: 'Find out what shape <code>guess - truth</code> has, and make <code>mse</code> right for both kinds of guess.',
      code: S`import numpy as np

def mse(guess, truth):
    return ((guess - truth) ** 2).mean()

truth = np.array([1.0, 2, 3, 4, 5])
guess = truth.reshape(5, 1)         # what a layer gives back
print("error of a perfect guess:", mse(guess, truth))
`,
      ...ask([['mse(truth.reshape(5, 1), truth)', 0, 'A (5, 1) against a (5,) becomes a (5, 5): every guess against every truth.'], ['mse(truth, truth)', 0, 'The plain shape should keep working too.'], ['mse(np.array([[1.0], [2]]), np.array([2.0, 4]))', 2.5], ['mse(np.zeros(3), np.array([1.0, 2, 3]))', 14 / 3]], { need: ['numpy'] }),
      hints: ['Print <code>(guess - truth).shape</code>.', 'Flatten both: <code>guess.reshape(-1)</code> makes a plain row, whatever came in.', 'In your own projects, add <code>assert guess.shape == truth.shape</code> as well.'],
      solution: S`import numpy as np

def mse(guess, truth):
    guess, truth = guess.reshape(-1), truth.reshape(-1)
    assert guess.shape == truth.shape
    return ((guess - truth) ** 2).mean()

truth = np.array([1.0, 2, 3, 4, 5])
guess = truth.reshape(5, 1)         # what a layer gives back
print("error of a perfect guess:", mse(guess, truth))
`,
    },
  ],
  outro: 'Columns say where the arrows land, @ chains moves, and shapes catch half of your mistakes. The other half broadcast.',
};

const undo = {
  id: 'undo', title: 'undoing a move', minutes: 28, bench: 'python', lang: 'python',
  blurb: 'determinant, inverse, solving equations, rank, and matrices that are nearly flat',
  steps: [
    {
      bench: 'play', fig: play('grid'),
      say: `<p>Every move changes areas by one fixed factor. The orange square starts with area 1; after the move its area is
        the <b>determinant</b>.</p>
        ${eq('det [[a, b], [c, d]] = ad − bc')}
        <p>A determinant of 3 makes every shape three times as large. A negative one means the paper was turned over, like a
        mirror. And 0 means the whole plane was squashed flat onto a line: two different points now lie on the same spot,
        and no move can pull them apart again.</p>`,
      task: 'Squash the plane flat: determinant 0, with both arrows still longer than 0.5.',
      check: v => Math.hypot(...v.i) < 0.5 || Math.hypot(...v.j) < 0.5 ? 'One arrow has nearly vanished. Keep both longer than 0.5.' : Math.abs(v.det) < 0.02 ? true : `The determinant is ${+v.det.toFixed(2)}. When does the orange square have no area?`,
      hints: ['When i and j lie on one line, the square is flat.', 'For example i on [2, 1] and j on [−2, −1].'],
      solution: { i: [2, 1], j: [-2, -1] },
    },
    {
      say: `<p>The move that takes everything back is the <b>inverse</b>, M<sup>−1</sup>. Do both and nothing happened: you get
        the <b>identity</b> I, the matrix with ones on the diagonal.</p>
        ${eq('M<sup>−1</sup> = 1/(ad − bc) · [[d, −b], [−c, a]]', 'only for 2 by 2: swap a and d, flip the signs of b and c, divide by the determinant')}
        <p>You can see in the formula why a flat move has no way back: it would divide by zero.</p>`,
      task: 'Write <code>inverse2(M)</code>. When there is no inverse, raise a <code>ValueError</code>.',
      code: S`def matmul(A, B):
    return [[sum(a * b for a, b in zip(row, col))
             for col in zip(*B)] for row in A]

def inverse2(M):
    (a, b), (c, d) = M
    return M

M = [[2, 1], [1, 1]]
print(matmul(M, inverse2(M)))       # should be the identity
`,
      ...ask([['inverse2([[2, 1], [1, 1]])', [[1, -1], [-1, 2]]], ['matmul([[4, 7], [2, 6]], inverse2([[4, 7], [2, 6]]))', [[1, 0], [0, 1]], 'Did you divide by the determinant?'], ['inverse2([[0, 1], [1, 0]])', [[0, 1], [1, 0]], 'A mirror is its own way back.'], ['raises(lambda: inverse2([[1, 2], [2, 4]]))', 'ValueError', 'The second column is twice the first: that is flat.']], { setup: RAISES }),
      hints: ['<code>det = a * d - b * c</code>, and raise when it is 0.', '<code>[[d / det, -b / det], [-c / det, a / det]]</code>'],
      solution: S`def matmul(A, B):
    return [[sum(a * b for a, b in zip(row, col))
             for col in zip(*B)] for row in A]

def inverse2(M):
    (a, b), (c, d) = M
    det = a * d - b * c
    if det == 0:
        raise ValueError("this move is flat: no way back")
    return [[d / det, -b / det], [-c / det, a / det]]

M = [[2, 1], [1, 1]]
print(matmul(M, inverse2(M)))       # should be the identity
`,
    },
    {
      say: `<p>Mostly you don't want the way back for every point. You want one: which x lands on b?</p>
        ${eq('A x = b', 'a <b>linear system</b>: several equations, several unknowns')}
        <p>Say three microphones each pick up a known mix of three instruments, and you want the level of each instrument. A
        very old method is still the one computers use: <b>elimination</b>. Take a multiple of one row away from the rows below, so that the first
        unknown disappears from them; then the second. In the end the last row has one unknown left, and you walk back
        up.</p>
        <p>Run it and step through the film. The last column is b.</p>`,
      task: 'The way down is done. Write the way back up in <code>solve</code>.',
      code: S`import show

def solve(A, b):
    n = len(A)
    M = [list(map(float, row)) + [float(y)]
         for row, y in zip(A, b)]           # b as extra column
    with show.film("elimination") as f:
        f.matrix([r[:] for r in M], say="the start")
        for k in range(n):
            for r in range(k + 1, n):
                m = M[r][k] / M[k][k]
                M[r] = [x - m * p for x, p in zip(M[r], M[k])]
            f.matrix([r[:] for r in M], say=f"cleared {k}")
    x = [0.0] * n
    for k in reversed(range(n)):
        # row k says: M[k][k]*x[k] + (the later x) = M[k][n]
        ...
    return x

print(solve([[2, 1, 1], [4, 3, 3], [2, 3, 5]], [7, 19, 23]))
`,
      ...ask([['solve([[2, 1, 1], [4, 3, 3], [2, 3, 5]], [7, 19, 23])', [1, 2, 3], 'Start at the last row and use the x you already have.'], ['solve([[2, 0], [0, 4]], [6, 2])', [3, 0.5]], ['solve([[1, 2], [3, 4]], [5, 11])', [1, 2]]]),
      hints: ['What the later x already account for: <code>sum(M[k][j] * x[j] for j in range(k + 1, n))</code>', '<code>x[k] = (M[k][n] - that) / M[k][k]</code>'],
      solution: S`import show

def solve(A, b):
    n = len(A)
    M = [list(map(float, row)) + [float(y)]
         for row, y in zip(A, b)]           # b as extra column
    with show.film("elimination") as f:
        f.matrix([r[:] for r in M], say="the start")
        for k in range(n):
            for r in range(k + 1, n):
                m = M[r][k] / M[k][k]
                M[r] = [x - m * p for x, p in zip(M[r], M[k])]
            f.matrix([r[:] for r in M], say=f"cleared {k}")
    x = [0.0] * n
    for k in reversed(range(n)):
        later = sum(M[k][j] * x[j] for j in range(k + 1, n))
        x[k] = (M[k][n] - later) / M[k][k]
    return x

print(solve([[2, 1, 1], [4, 3, 3], [2, 3, 5]], [7, 19, 23]))
`,
    },
    {
      say: `<p>Two systems that are easy for a person. This solver crashes on the first and gives a <b>wrong answer without a
        word</b> on the second, where the true answer is very nearly [1, 1].</p>
        <p>The number it divides by, <code>M[k][k]</code>, is called the <b>pivot</b>. A pivot of 0 can't work. A tiny one is
        worse: the multiple m becomes enormous, and next to it the real numbers of the other row are rounded away.</p>
        <p>The order of equations means nothing, so you may swap rows whenever you like.</p>`,
      task: 'Before clearing column k, swap in the row (from k down) with the largest number in that column, ignoring signs.',
      code: S`def solve(A, b):
    n = len(A)
    M = [list(map(float, row)) + [float(y)]
         for row, y in zip(A, b)]
    for k in range(n):
        for r in range(k + 1, n):
            m = M[r][k] / M[k][k]
            M[r] = [x - m * p for x, p in zip(M[r], M[k])]
    x = [0.0] * n
    for k in reversed(range(n)):
        later = sum(M[k][j] * x[j] for j in range(k + 1, n))
        x[k] = (M[k][n] - later) / M[k][k]
    return x

print(solve([[1e-20, 1], [1, 1]], [1, 2]))
print(solve([[0, 1], [1, 0]], [5, 6]))
`,
      ...ask([['solve([[0, 1], [1, 0]], [5, 6])', [6, 5], 'The first pivot is 0: swap the rows.'], ['solve([[1e-20, 1], [1, 1]], [1, 2])', [1, 1], 'Not only zero is a bad pivot: take the largest.'], ['solve([[1, 2, 3], [2, 4, 1], [-9, 1, 1]], [14, 13, -4])', [1, 2, 3], 'Ignore the signs when you look for the largest, and look only at rows k and below.'], ['solve([[2, 1], [1, 3]], [4, 7])', [1, 2]]]),
      hints: ['<code>best = max(range(k, n), key=lambda r: abs(M[r][k]))</code>', '<code>M[k], M[best] = M[best], M[k]</code>, as the first thing in the loop over k.'],
      solution: S`def solve(A, b):
    n = len(A)
    M = [list(map(float, row)) + [float(y)]
         for row, y in zip(A, b)]
    for k in range(n):
        best = max(range(k, n), key=lambda r: abs(M[r][k]))
        M[k], M[best] = M[best], M[k]
        for r in range(k + 1, n):
            m = M[r][k] / M[k][k]
            M[r] = [x - m * p for x, p in zip(M[r], M[k])]
    x = [0.0] * n
    for k in reversed(range(n)):
        later = sum(M[k][j] * x[j] for j in range(k + 1, n))
        x[k] = (M[k][n] - later) / M[k][k]
    return x

print(solve([[1e-20, 1], [1, 1]], [1, 2]))
print(solve([[0, 1], [1, 0]], [5, 6]))
`,
    },
    {
      say: `<p>How many truly different directions are left after a move? That number is the <b>rank</b>. A 3 by 3 of rank 3 fills
        the room, rank 2 flattens everything onto a sheet, rank 1 onto a line.</p>
        <p>Elimination counts it for you: each column that finds a usable pivot adds one. A column without one is a mix of
        the earlier columns and brings nothing new: it is <b>linearly dependent</b>.</p>
        <p>With rounding, “zero” needs a tolerance. 0.1 + 0.2 − 0.3 is not 0 in a computer, and a rank that counts such dust
        is wrong.</p>`,
      task: 'Finish <code>rank(M)</code>. Rows and columns needn’t be equally many.',
      code: S`def rank(M, tiny=1e-9):
    M = [list(map(float, row)) for row in M]
    found = 0                           # pivots so far
    for c in range(len(M[0])):
        if found == len(M):
            break
        best = max(range(found, len(M)),
                   key=lambda r: abs(M[r][c]))
        # 1. no usable pivot in this column: go to the next one
        # 2. swap the best row up to place "found"
        # 3. clear the column below it
        # 4. count it
    return found

print(rank([[1, 2, 3], [4, 5, 6], [7, 8, 9]]))
`,
      ...ask([['rank([[1, 0], [0, 1]])', 2], ['rank([[1, 2, 3], [4, 5, 6], [7, 8, 9]])', 2, 'The middle row is the average of the other two.'], ['rank([[1, 2, 3], [2, 4, 6]])', 1], ['rank([[0, 0, 1], [0, 0, 2], [0, 3, 0]])', 2, 'The first column has no pivot: skip it, and stay on the same row.'], ['rank([[0.1, 0.3], [0.2, 0.6], [0.3, 0.9]])', 1, 'Compare with <code>tiny</code>, not with 0.'], ['rank([[0, 0], [0, 0]])', 0]]),
      hints: ['<code>if abs(M[best][c]) &lt; tiny: continue</code>', 'Swap rows <code>found</code> and <code>best</code>, then clear the rows after <code>found</code> as before.', 'Last line of the loop: <code>found += 1</code>'],
      solution: S`def rank(M, tiny=1e-9):
    M = [list(map(float, row)) for row in M]
    found = 0                           # pivots so far
    for c in range(len(M[0])):
        if found == len(M):
            break
        best = max(range(found, len(M)),
                   key=lambda r: abs(M[r][c]))
        if abs(M[best][c]) < tiny:
            continue
        M[found], M[best] = M[best], M[found]
        for r in range(found + 1, len(M)):
            m = M[r][c] / M[found][c]
            M[r] = [x - m * p for x, p in zip(M[r], M[found])]
        found += 1
    return found

print(rank([[1, 2, 3], [4, 5, 6], [7, 8, 9]]))
`,
    },
    {
      fig: { kind: 'table', title: 'two matrices', columns: ['matrix', 'determinant', 'longest reach', 'shortest reach', 'long / short'], rows: [['0.01 · I, size 10 by 10', '1e-20', 0.01, 0.01, 1], ['[[1, 1], [1, 1.0001]]', '1e-4', 2.00005, 0.00005, 40002]] },
      say: `<p>Real matrices are seldom exactly flat. They are <i>nearly</i> flat, and that is a matter of degree. Look at how
        far the move stretches its most stretched direction and its least stretched one, and divide. That is the
        <b>condition number</b>.</p>
        <p>With a condition number of 40,000, a small error in b can come out up to 40,000 times as large, relatively, in
        x. Roughly: every factor of ten costs you a digit.</p>`,
      quiz: { q: 'A colleague tests <code>if abs(det(A)) &lt; 1e-8: “can’t be solved”</code>. What do you say?', options: [
        'Good, but the limit should be smaller, 1e-12 say',
        'The determinant depends on units and size: 0.01·I has a determinant of 1e-20 and is as easy as can be. Look at the condition number',
        'Good: a small determinant means nearly flat',
        'Better compute the inverse and see whether it raises an error'],
        answer: 1, why: 'Measure in millimetres in place of metres and the determinant changes by powers of a thousand while the problem stays the same. The condition number compares the matrix with itself, so units drop out.',
        wrong: { 0: 'No limit works, because the determinant scales with units and size. The first matrix in the table fails any sensible limit and is perfectly easy.', 2: 'It means small areas. 0.01·I shrinks everything evenly, and dividing by 0.01 undoes it without loss.', 3: 'Rounding usually hides the zero, so a flat matrix gets a huge, meaningless inverse and no error at all.' } },
    },
  ],
  outro: 'To undo a move, eliminate with the largest pivot. If the answers jump about, ask for the condition number before blaming the data.',
};

export default [arrows, moves, undo];
