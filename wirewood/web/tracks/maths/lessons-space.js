// Chapter 1, second half: other axes, directions that hold still, and the best small copy of a matrix.
import { S, ask, eq, near, RAISES } from './lib.js';
import { play } from './figs.js';

/** a helper file beside the learner's program: the small matrix tools from the lessons before */
export const SMALL = S`"""small.py: the matrix tools you wrote in the lessons before"""
def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def transpose(M):
    return [list(col) for col in zip(*M)]

def matmul(A, B):
    return [[dot(row, col) for col in zip(*B)] for row in A]

def apply(M, v):
    return [dot(row, v) for row in M]

def solve(A, b):
    n = len(A)
    M = [list(map(float, r)) + [float(y)] for r, y in zip(A, b)]
    for k in range(n):
        best = max(range(k, n), key=lambda r: abs(M[r][k]))
        M[k], M[best] = M[best], M[k]
        for r in range(k + 1, n):
            m = M[r][k] / M[k][k]
            M[r] = [x - m * p for x, p in zip(M[r], M[k])]
    x = [0.0] * n
    for k in reversed(range(n)):
        x[k] = (M[k][n] - dot(M[k][k + 1:n], x[k + 1:])) / M[k][k]
    return x
`;

const basis = {
  id: 'basis', title: 'another point of view', minutes: 26, bench: 'python', lang: 'python',
  blurb: 'change of basis, orthonormal axes, Gram-Schmidt, and the best line through a cloud',
  steps: [
    {
      say: `<p>A stereo sound is an arrow in each moment: [left, right]. A mixing engineer describes the same arrow
        differently: [mid, side], how much the channels share and how much they differ.</p>
        ${eq('mid = (L + R)/√2, side = (L − R)/√2')}
        <p>Nothing about the sound changed; only the <b>axes</b> you measure along did. The new axes are the arrows
        [1, 1]/√2 and [1, −1]/√2, the old ones turned by 45 degrees (and one flipped). Picking other axes is a
        <b>change of basis</b>, and people do it for one reason: some job becomes trivial there. Widening a stereo image is
        hard to say in left and right. In mid and side it is one multiplication.</p>`,
      task: 'Write <code>widen(L, R, w)</code> for one sample: go to mid and side, multiply the side by w, and come back.',
      code: S`import math

r = 1 / math.sqrt(2)

def to_ms(L, R):
    return r * (L + R), r * (L - R)

def widen(L, R, w):
    return L * w, R             # louder on the left: not wider

print(widen(0.8, 0.2, 1))       # unchanged
print(widen(0.8, 0.2, 0))       # mono
print(widen(0.8, 0.2, 2))
`,
      ...ask([['widen(0.8, 0.2, 1)', [0.8, 0.2], 'With w = 1 you should get back what you put in.'], ['widen(0.8, 0.2, 0)', [0.5, 0.5], 'Without the side both channels are the same.'], ['widen(0.8, 0.2, 2)', [1.1, -0.1]], ['widen(0.3, 0.3, 9)', [0.3, 0.3], 'A sound in the middle has no side to widen.']]),
      hints: ['<code>m, s = to_ms(L, R)</code>, then <code>s = s * w</code>.', 'These axes are their own way back: L = r (m + s) and R = r (m − s).'],
      solution: S`import math

r = 1 / math.sqrt(2)

def to_ms(L, R):
    return r * (L + R), r * (L - R)

def widen(L, R, w):
    m, s = to_ms(L, R)
    s = s * w
    return r * (m + s), r * (m - s)

print(widen(0.8, 0.2, 1))       # unchanged
print(widen(0.8, 0.2, 0))       # mono
print(widen(0.8, 0.2, 2))
`,
    },
    {
      say: `<p>Mid and side were pleasant axes because each is 1 long and they stand at right angles. Such a set is called
        <b>orthonormal</b>, and with one the change of basis needs no equations at all: the coordinate along an axis is the
        dot with that axis.</p>
        ${eq('c<sub>k</sub> = v · q<sub>k</sub> and v = Σ c<sub>k</sub> q<sub>k</sub>', 'dot to take apart, add up to rebuild')}
        <p>As matrices: if the axes are the columns of Q, then Q<sup>T</sup>Q = I. The way back is just the transpose. Lengths
        and angles survive too, so the energy Σv² is the same in both descriptions. The Fourier transform in the next module
        is this, with sines for axes.</p>`,
      task: 'Write <code>coords(v, axes)</code> and <code>rebuild(c, axes)</code>. The axes come as a list of arrows.',
      code: S`import math
import show

def coords(v, axes):
    ...

def rebuild(c, axes):
    ...

# four axes that wave slower and faster (a tiny cosine set)
N = 4
axes = [[math.sqrt((1 if k == 0 else 2) / N)
         * math.cos(math.pi * k * (n + 0.5) / N)
         for n in range(N)] for k in range(N)]
v = [1.0, 2.0, 3.0, 5.0]
c = coords(v, axes)
print("coordinates:", c)
show.lines({f"axis {k}": a for k, a in enumerate(axes)})
`,
      ...ask([['coords([3, 4], [[1, 0], [0, 1]])', [3, 4]], ['coords([3, 4], [[0.6, 0.8], [-0.8, 0.6]])', [5, 0], 'One dot product an axis.'], ['rebuild([5, 0], [[0.6, 0.8], [-0.8, 0.6]])', [3, 4], 'Five times the first axis, plus zero times the second.'], ['rebuild(coords(v, axes), axes)', [1, 2, 3, 5]], ['sum(x * x for x in coords(v, axes))', 39, 'The energy should not change.']]),
      hints: ['<code>coords</code>: <code>[sum(x * q for x, q in zip(v, axis)) for axis in axes]</code>', '<code>rebuild</code>: place n of the answer is the sum over k of <code>c[k] * axes[k][n]</code>.'],
      solution: S`import math
import show

def coords(v, axes):
    return [sum(x * q for x, q in zip(v, axis))
            for axis in axes]

def rebuild(c, axes):
    return [sum(ck * axis[n] for ck, axis in zip(c, axes))
            for n in range(len(axes[0]))]

# four axes that wave slower and faster (a tiny cosine set)
N = 4
axes = [[math.sqrt((1 if k == 0 else 2) / N)
         * math.cos(math.pi * k * (n + 0.5) / N)
         for n in range(N)] for k in range(N)]
v = [1.0, 2.0, 3.0, 5.0]
c = coords(v, axes)
print("coordinates:", c)
show.lines({f"axis {k}": a for k, a in enumerate(axes)})
`,
    },
    {
      say: `<p>What if your arrows aren't at right angles? Make them so. Take the first and normalise it. From the second, take
        away its shadow on the first, and normalise what is left. From the third, take away its shadows on both. This is
        <b>Gram-Schmidt</b>, and it is the hum removal of two lessons ago, repeated.</p>
        <p>If nothing is left after taking the shadows away, the arrow was a mix of the earlier ones and gives no new
        direction. Leave it out.</p>`,
      task: 'Write <code>orthonormal(arrows)</code>. Treat a leftover shorter than 1e-9 as nothing.',
      code: S`import math

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def orthonormal(arrows):
    axes = []
    for a in arrows:
        left = [float(x) for x in a]
        # take away the shadow of "left" on every axis so far
        n = math.sqrt(dot(left, left))
        axes.append([x / n for x in left])
    return axes

for q in orthonormal([[1, 1, 0], [1, 0, 1], [0, 1, 1]]):
    print([round(x, 3) for x in q])
`,
      ...ask([['orthonormal([[3, 4], [1, 0]])', [[0.6, 0.8], [0.8, -0.6]], 'Subtract <code>dot(left, q)</code> times q, for each q in axes.'], ['[[dot(p, q) for p in orthonormal([[1,1,0],[1,0,1],[0,1,1]])] for q in orthonormal([[1,1,0],[1,0,1],[0,1,1]])]', [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 'All dots between different axes should be 0.'], ['len(orthonormal([[1, 2, 3], [2, 4, 6], [0, 0, 1]]))', 2, 'The second arrow is twice the first: leave it out.']]),
      hints: ['Inside: <code>for q in axes:</code> work out <code>k = dot(left, q)</code>, then <code>left = [x - k * y for x, y in zip(left, q)]</code>.', '<code>if n &lt; 1e-9: continue</code>, before dividing.'],
      solution: S`import math

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def orthonormal(arrows):
    axes = []
    for a in arrows:
        left = [float(x) for x in a]
        for q in axes:
            k = dot(left, q)
            left = [x - k * y for x, y in zip(left, q)]
        n = math.sqrt(dot(left, left))
        if n < 1e-9:
            continue
        axes.append([x / n for x in left])
    return axes

for q in orthonormal([[1, 1, 0], [1, 0, 1], [0, 1, 1]]):
    print([round(x, 3) for x in q])
`,
    },
    {
      say: `<p>Moves can be described in other axes too. “Stretch by 3 along the diagonal” is awkward to write as a matrix. In
        axes where the diagonal is the first one, it is just [[3, 0], [0, 1]]. So: turn the diagonal onto the first axis,
        do the easy move, turn back.</p>
        ${eq('M = Q D Q<sup>T</sup>', 'read from the right: into the new axes, the easy move, back again')}
        <p>Remember this shape. The next two lessons are about finding, for a given M, the axes that make it easy.</p>`,
      task: 'Write <code>stretch(t, k)</code>: the 2 by 2 matrix that stretches by k along the direction with angle t, and leaves the direction at right angles alone.',
      code: S`import math
from small import matmul, transpose, apply

def turn(t):
    return [[math.cos(t), -math.sin(t)],
            [math.sin(t), math.cos(t)]]

def stretch(t, k):
    return [[k, 0], [0, 1]]         # only right for t = 0

M = stretch(math.pi / 4, 3)
print(M)
print(apply(M, [1, 1]), apply(M, [1, -1]))
`,
      ...ask([['stretch(0, 3)', [[3, 0], [0, 1]]], ['stretch(math.pi / 2, 3)', [[1, 0], [0, 3]], 'Along the second axis, that is.'], ['stretch(math.pi / 4, 3)', [[2, 1], [1, 2]], 'Q is turn(t): its first column points along t.'], ['apply(stretch(0.7, 5), [math.cos(0.7), math.sin(0.7)])', [3.82421094, 3.22108844], 'An arrow along t should come out 5 times as long.']], { files: { 'small.py': SMALL } }),
      hints: ['Q = turn(t) carries the first axis to the direction t; its transpose takes it back.', '<code>matmul(matmul(Q, D), transpose(Q))</code>'],
      solution: S`import math
from small import matmul, transpose, apply

def turn(t):
    return [[math.cos(t), -math.sin(t)],
            [math.sin(t), math.cos(t)]]

def stretch(t, k):
    Q, D = turn(t), [[k, 0], [0, 1]]
    return matmul(matmul(Q, D), transpose(Q))

M = stretch(math.pi / 4, 3)
print(M)
print(apply(M, [1, 1]), apply(M, [1, -1]))
`,
    },
    {
      say: `<p>Now a problem with <b>no</b> solution, which is the usual kind. You measured how flat a string goes as the hall
        warms up, ten times. A line has two unknowns, and ten noisy points won't lie on one. Ax = b can't be met.</p>
        <p>So ask for the nearest thing that <i>can</i> be reached. The reachable answers form a flat sheet inside a space of
        ten numbers, and the nearest point on a sheet is straight below: the leftover b − Ax stands at a right angle to
        every column of A. Written out, that is</p>
        ${eq('A<sup>T</sup>(b − Ax) = 0, so A<sup>T</sup>A x = A<sup>T</sup>b', 'the <b>normal equations</b> of least squares')}
        <p>Two equations, two unknowns. It is also the x with the smallest sum of squared leftovers.</p>`,
      task: 'Write <code>fit(A, b)</code> with the tools from <code>small</code>. Each row of A is [1, temperature].',
      code: S`import show
from small import transpose, matmul, apply, solve

def fit(A, b):
    return [0, 0]

temp = [18, 19, 20, 21, 22, 23, 24, 25, 26, 27]
cents = [1.2, -0.7, -1.9, -4.6, -5.2, -8.1, -9.0, -11.3,
         -12.4, -15.0]
A = [[1, t] for t in temp]
offset, slope = fit(A, cents)
print(f"{slope:.2f} cents a degree")
line = [offset + slope * t for t in temp]
show.lines({"measured": cents, "fit": line}, x=temp,
           how={"measured": "dots", "fit": "line"})
`,
      ...ask([['fit([[1, 0], [1, 1], [1, 2]], [1, 3, 5])', [1, 2], 'These points do lie on a line: 1 + 2x.'], ['fit([[1, 0], [1, 1], [1, 2]], [0, 0, 3])', [-0.5, 1.5]], ['apply(transpose(A), [c - l for c, l in zip(cents, line)])', [0, 0], 'The leftover should be at a right angle to both columns.', 1e-5]], { files: { 'small.py': SMALL } }),
      hints: ['<code>At = transpose(A)</code>', '<code>solve(matmul(At, A), apply(At, b))</code>'],
      solution: S`import show
from small import transpose, matmul, apply, solve

def fit(A, b):
    At = transpose(A)
    return solve(matmul(At, A), apply(At, b))

temp = [18, 19, 20, 21, 22, 23, 24, 25, 26, 27]
cents = [1.2, -0.7, -1.9, -4.6, -5.2, -8.1, -9.0, -11.3,
         -12.4, -15.0]
A = [[1, t] for t in temp]
offset, slope = fit(A, cents)
print(f"{slope:.2f} cents a degree")
line = [offset + slope * t for t in temp]
show.lines({"measured": cents, "fit": line}, x=temp,
           how={"measured": "dots", "fit": "line"})
`,
    },
    {
      fig: { kind: 'table', title: 'ways to get x', columns: ['call', 'what it does', 'when'], rows: [['np.linalg.solve(A, b)', 'elimination with pivots', 'A is square, one answer'], ['np.linalg.lstsq(A, b)', 'nearest answer, through the SVD', 'more rows than unknowns, or nearly equal columns'], ['np.linalg.inv(A) @ b', 'the whole way back, then one point', 'almost never: more work, less exact'], ['solve(A.T @ A, A.T @ b)', 'normal equations', 'few, well separated columns']] },
      say: `<p>In numpy you'd pick from these. One more fact decides: forming AᵀA <b>squares the condition number</b>. If A was at
        40,000, AᵀA is at 1.6 billion, and in 64-bit numbers you have about 16 digits to spend.</p>`,
      quiz: { q: 'You fit a level from two features: length in metres and length in feet, each rounded. The two weights come out as +90,412 and −27,558, and change completely when you drop one recording. What is going on?', options: [
        'Too few recordings: with more of them the weights would settle, so gather more',
        'The two columns say nearly the same thing, so huge weights of opposite sign cancel. Drop one, or punish large weights a little (ridge)',
        'A bug in the solver: use the inverse to check',
        'The weights are right, and length matters enormously'],
        answer: 1, why: 'Along the direction “more metres, fewer feet” the predictions hardly change, so the data can’t choose, and rounding noise does. Ridge adds a small λ to the diagonal of AᵀA, which props up exactly those weak directions. The price is a little bias.',
        wrong: { 0: 'More of the same helps very slowly: every new recording has the same two nearly equal columns.', 2: 'The inverse suffers from the same near flatness, and a little more. The question itself is badly posed.', 3: 'Look at them together: one large plus and one large minus nearly cancel. Neither can be read on its own.' } },
    },
  ],
  outro: 'The best axes make the job trivial. With orthonormal ones, taking apart is a dot product and least squares is a shadow on a sheet.',
};

const eigen = {
  id: 'eigen', title: 'directions that hold still', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'eigenvectors, power iteration, how a string rings, and feedback that runs away',
  steps: [
    {
      bench: 'play', fig: play('hold'),
      say: `<p>Here is a fixed move A. You turn the arrow v (white) round the circle, and orange is where A sends it. Mostly A
        both stretches v and turns it.</p>
        <p>But some directions are only stretched. For those,</p>
        ${eq('A v = λ v', '“A v is lambda v”: the matrix does no more than a number would')}
        <p>Such a v is an <b>eigenvector</b> of A, and its stretch λ is the <b>eigenvalue</b>. (German <i>eigen</i>: its
        own.) They are the axes in which this move is easy.</p>`,
      task: 'Find a direction that A does not turn.',
      check: v => v.off < 1.6 ? true : `A still turns this one by ${v.off.toFixed(0)} degrees.`,
      hints: ['There are two such lines through the middle. Go round slowly and watch the orange number.', 'One is close to [0.89, 0.45], where the stretch is 2. The other is close to [0.71, −0.71], where it is 0.8.'],
      solution: { angle: 0.4636 },
    },
    {
      say: `<p>How do you find one without looking? Apply A again and again. Any starting arrow is a mix of the
        eigenvectors; after k rounds each part has grown by its own λ<sup>k</sup>, and the part with the largest λ drowns the
        rest. This is <b>power iteration</b>. Google's first ranking of web pages ran on it, on a matrix with a row
        for each page.</p>
        <p>Normalise in each round, or the numbers run off. Once v has settled, the eigenvalue is v · Av, because v is 1
        long.</p>`,
      task: 'Write <code>top(A)</code>: the largest eigenvalue and its unit eigenvector, after 100 rounds.',
      code: S`import math
from small import dot, apply

def unit(v):
    n = math.sqrt(dot(v, v))
    return [x / n for x in v]

def top(A, rounds=100):
    v = unit([1.0] + [0.3] * (len(A) - 1))
    # round after round: apply A, normalise
    value = 0
    return value, v

print(top([[1.6, 0.8], [0.4, 1.2]]))
`,
      ...ask([['top([[1.6, 0.8], [0.4, 1.2]])[0]', 2], ['[abs(x) for x in top([[1.6, 0.8], [0.4, 1.2]])[1]]', [0.89442719, 0.4472136], 'It should settle on the direction you found by hand.'], ['top([[5, 0], [0, 2]])[0]', 5], ['top([[2, -1, 0], [-1, 2, -1], [0, -1, 2]])[0]', 3.41421356], ['top([[-3, 0], [0, 1]])[0]', -3, 'The largest in size may be negative: use v · Av, not a length.']], { files: { 'small.py': SMALL } }),
      hints: ['<code>for _ in range(rounds): v = unit(apply(A, v))</code>', '<code>value = dot(v, apply(A, v))</code>'],
      solution: S`import math
from small import dot, apply

def unit(v):
    n = math.sqrt(dot(v, v))
    return [x / n for x in v]

def top(A, rounds=100):
    v = unit([1.0] + [0.3] * (len(A) - 1))
    for _ in range(rounds):
        v = unit(apply(A, v))
    return dot(v, apply(A, v)), v

print(top([[1.6, 0.8], [0.4, 1.2]]))
`,
    },
    {
      say: `<p>Now the reason instruments have pitch. Cut a string into n small weights joined by springs. Each weight is pulled
        back by twice its own displacement, minus those of its two neighbours. That is a matrix K: 2 on the diagonal, −1
        beside it, 0 elsewhere.</p>
        <p>A <b>mode</b> is a shape that keeps its shape while it swings. Newton says acceleration = −K x, and a shape that
        only grows and shrinks must satisfy K x = λ x. So modes are eigenvectors, and each swings at a frequency in
        proportion to √λ.</p>
        <p>K is <b>symmetric</b> (K = Kᵀ). Then all eigenvalues are ordinary numbers, and the eigenvectors stand at right
        angles. numpy has <code>eigh</code> for that case: values from small to large, eigenvectors in the
        <b>columns</b>.</p>`,
      task: 'Write <code>stiffness(n)</code> and <code>ratios(n)</code>: the first four mode frequencies divided by the lowest.',
      code: S`import numpy as np
import show

def stiffness(n):
    return np.eye(n)            # 2 on the diagonal, -1 beside it

def ratios(n):
    values, shapes = np.linalg.eigh(stiffness(n))
    return values[:4] / values[0]

values, shapes = np.linalg.eigh(stiffness(60))
show.lines({f"mode {k + 1}": shapes[:, k] for k in range(3)})
print(ratios(60))
print(ratios(6))
`,
      ...ask([['stiffness(3)', [[2, -1, 0], [-1, 2, -1], [0, -1, 2]]], ['ratios(200)', v => Array.isArray(v) && v.length === 4 && v.every((x, i) => near(x, i + 1, 0.005)) || 'With 200 weights the ratios should be close to 1, 2, 3, 4. Did you take the square root of the eigenvalues?'], ['float(ratios(6)[3])', 3.5135188, 'With only six weights the fourth mode is flat: that is right.', 1e-4]], { need: ['numpy'] }),
      hints: ['<code>np.eye(n, k=1)</code> has ones just above the diagonal, and <code>k=-1</code> just below.', '<code>2 * np.eye(n) - np.eye(n, k=1) - np.eye(n, k=-1)</code>', 'Frequencies: <code>np.sqrt(values)</code>.'],
      solution: S`import numpy as np
import show

def stiffness(n):
    return 2 * np.eye(n) - np.eye(n, k=1) - np.eye(n, k=-1)

def ratios(n):
    values, shapes = np.linalg.eigh(stiffness(n))
    f = np.sqrt(values)
    return f[:4] / f[0]

values, shapes = np.linalg.eigh(stiffness(60))
show.lines({f"mode {k + 1}": shapes[:, k] for k in range(3)})
print(ratios(60))
print(ratios(6))
`,
    },
    {
      bench: 'play', fig: play('pluck'),
      say: `<p>Nobody told the string to have a harmonic series: 1, 2, 3, 4 fell out of the matrix. A bar or a bell has another
        matrix and other ratios, which is why it sounds like a bar or a bell.</p>
        <p>Plucking gives the string a starting shape, a corner. That shape is a mix of the modes, and how much of each mode
        is in it is a dot product with that mode (another basis). A mode that stands still at the place where you pluck gets
        nothing.</p>
        <p>“Hear it” plays the modes at these levels, on 110 Hz.</p>`,
      task: 'Choose where to pluck so that mode 3 stays silent.',
      check: v => Math.abs(v.modes[2]) < 0.012 ? true : `Mode 3 is still at ${Math.abs(v.modes[2]).toFixed(2)}. Where along the string does mode 3 stand still?`,
      hints: ['Mode 3 is three bumps long: it stands still at 1/3 and at 2/3.', 'Set <b>at</b> to 0.33 or 0.67.'],
      solution: { at: 0.33 },
    },
    {
      say: `<p>Collect the eigenvectors in the columns of P and the eigenvalues on the diagonal of D, and you have the shape from
        the last lesson: A = P D P<sup>−1</sup>. Doing A a hundred times is then P D<sup>100</sup> P<sup>−1</sup>, and
        D<sup>100</sup> only raises single numbers to a power. This is <b>diagonalising</b>.</p>
        <p>It answers a question every patch with feedback asks. Two delay lines feed each other through a matrix. Each round
        multiplies by A. Does it die away or run off? The largest |λ| decides. It is called the <b>spectral radius</b>: under
        1 dies, over 1 grows.</p>
        <p>The test below looks at the knobs one by one. It is wrong in both directions.</p>`,
      task: 'Make <code>fate(A)</code> answer <code>"dies"</code>, <code>"grows"</code> or <code>"holds"</code> (within 1e-9 of 1) correctly.',
      code: S`import numpy as np
import show

def fate(A):
    A = np.array(A, dtype=float)
    return "dies" if np.abs(A).max() < 1 else "grows"

def level(A, rounds=30):
    v, out = np.array([1.0, 0.0]), []
    for _ in range(rounds):
        out.append(np.linalg.norm(v)); v = np.array(A) @ v
    return out

both = [[0.6, 0.6], [0.6, 0.6]]     # all knobs under 1
odd = [[0.5, 4], [0, 0.5]]          # one knob at 4
spin = [[0, -0.95], [0.95, 0]]
for A in (both, odd, spin):
    print(fate(A), A)
show.lines({"both": level(both, 12), "spin": level(spin, 12)})
`,
      ...ask([['fate([[0.6, 0.6], [0.6, 0.6]])', 'grows', 'Its largest eigenvalue is 1.2: the two lines help each other.'], ['fate([[0.5, 4], [0, 0.5]])', 'dies', 'It swells for a moment, and then both eigenvalues, 0.5, win.'], ['fate([[0, -0.95], [0.95, 0]])', 'dies', 'These eigenvalues are complex: take their size with <code>np.abs</code>.'], ['fate([[0, -1], [1, 0]])', 'holds'], ['fate([[-1.1, 0], [0, 0.2]])', 'grows', 'Ignore the sign: −1.1 grows too.']], { need: ['numpy'] }),
      hints: ['<code>np.linalg.eigvals(A)</code> gives the eigenvalues of any square matrix.', '<code>r = np.abs(np.linalg.eigvals(A)).max()</code>'],
      solution: S`import numpy as np
import show

def fate(A):
    A = np.array(A, dtype=float)
    r = np.abs(np.linalg.eigvals(A)).max()
    if abs(r - 1) < 1e-9:
        return "holds"
    return "dies" if r < 1 else "grows"

def level(A, rounds=30):
    v, out = np.array([1.0, 0.0]), []
    for _ in range(rounds):
        out.append(np.linalg.norm(v)); v = np.array(A) @ v
    return out

both = [[0.6, 0.6], [0.6, 0.6]]     # all knobs under 1
odd = [[0.5, 4], [0, 0.5]]          # one knob at 4
spin = [[0, -0.95], [0.95, 0]]
for A in (both, odd, spin):
    print(fate(A), A)
show.lines({"both": level(both, 12), "spin": level(spin, 12)})
`,
    },
    {
      say: `<p>Somebody else's power iteration, with two faults. Asked about [[2, 1], [1, 2]], whose largest eigenvalue is 3, it
        first says <code>nan</code>. Repair that, and it says 1.</p>
        <p><code>nan</code> is “not a number”: what you get from infinity divided by infinity. As for the 1: the starting
        arrow happens to stand at an exact right angle to the eigenvector we want, so it contains nothing of it to
        grow.</p>`,
      task: 'Repair <code>top</code> so that it finds 3, and also works on other small matrices.',
      code: S`from small import dot, apply

def top(A, rounds=2000):
    v = [1.0, -1.0] + [0.0] * (len(A) - 2)
    for _ in range(rounds):
        v = apply(A, v)
    return dot(v, apply(A, v)) / dot(v, v)

print(top([[2, 1], [1, 2]]))
print(top([[4, 1], [1, 3]]))
`,
      ...ask([['top([[4, 1], [1, 3]])', 4.61803399, 'The numbers overflow after some hundreds of rounds: normalise v in each round.'], ['top([[2, 1], [1, 2]])', 3, 'Start from an arrow that is at a right angle to nothing in particular: a random one, from a fixed seed.'], ['top([[2, -1], [-1, 2]])', 3, 'All ones would fail here for the same reason. Use a random start.'], ['top([[2, -1, 0], [-1, 2, -1], [0, -1, 2]])', 3.41421356]], { files: { 'small.py': SMALL } }),
      hints: ['After each apply, divide v by its length.', '<code>rng = random.Random(1)</code> and <code>[rng.gauss(0, 1) for _ in A]</code>'],
      solution: S`import math
import random
from small import dot, apply

def top(A, rounds=2000):
    rng = random.Random(1)
    v = [rng.gauss(0, 1) for _ in A]
    for _ in range(rounds):
        v = apply(A, v)
        n = math.sqrt(dot(v, v))
        v = [x / n for x in v]
    return dot(v, apply(A, v)) / dot(v, v)

print(top([[2, 1], [1, 2]]))
print(top([[4, 1], [1, 3]]))
`,
    },
    {
      say: `<p>Last, some judgement. Turning the plane by 30 degrees leaves <i>no</i> direction in place, so a turn has no real
        eigenvectors. Its eigenvalues are complex numbers, in pairs, and their angle is the turn. In a feedback patch that
        means the sound swings while it dies away.</p>
        <p>Symmetric matrices never do this. And some matrices, like [[1, 1], [0, 1]], have too few eigenvectors to make a
        basis at all: they can't be diagonalised.</p>`,
      quiz: { q: 'A covariance matrix goes into <code>np.linalg.eig</code>, and a few eigenvalues come back with tiny imaginary parts, in no special order. What do you do?', options: [
        'Take the real part and carry on',
        'Use <code>eigh</code>: a covariance is symmetric, so the values are real, come sorted, and the vectors are orthogonal',
        'Your covariance must be wrong, since its eigenvalues can’t be complex',
        'Add noise to the data until they go away'],
        answer: 1, why: '<code>eig</code> doesn’t know that the matrix is symmetric, and rounding lets it drift into complex numbers. <code>eigh</code> uses the symmetry: faster, real, orthogonal, sorted from small to large.',
        wrong: { 0: 'It often gives usable numbers, but the vectors may not be orthogonal, and you still have to sort. There is a function made for this case.', 2: 'In exact arithmetic they can’t be. In floats the matrix is only symmetric up to rounding, and <code>eig</code> makes no use of it.', 3: 'That hides a numerical matter by damaging the data.' } },
    },
  ],
  outro: 'An eigenvector is a direction the move leaves alone. In a string it is a mode, in a feedback patch it tells you whether to reach for the fader.',
};

const svd = {
  id: 'svd', title: 'stretch, turn, keep the best', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'the SVD, low rank copies, and principal components from scratch',
  steps: [
    {
      bench: 'play', fig: play('grid', { start: { i: [1.6, 0.4], j: [0.6, 1.4] } }),
      say: `<p>Eigenvectors are for square matrices, and not even for all of those. This next idea works for <b>every</b>
        matrix.</p>
        <p>Watch the grey shape. It was a circle of radius 1, and any matrix turns a circle into an <b>ellipse</b>. Its longest
        and shortest reach are the <b>singular values</b>, σ₁ and σ₂. So each move, however odd, is: turn, stretch along the
        axes, turn again (perhaps with a mirror).</p>
        ${eq('A = U Σ V<sup>T</sup>', 'the <b>singular value decomposition</b>, SVD. This Σ is a matrix with the σ on its diagonal, not a sum')}`,
      task: 'Get a circle back, so that the longest and the shortest reach are equal, with both numbers of i at least 0.5 away from 0.',
      check: v => Math.abs(v.i[0]) < 0.49 || Math.abs(v.i[1]) < 0.49 ? 'Take i further away from the axes: both its numbers 0.5 or more.' : v.s[0] - v.s[1] < 0.05 && v.s[1] > 0.1 ? true : `Longest ${v.s[0].toFixed(2)}, shortest ${v.s[1].toFixed(2)}. What do i and j look like when nothing is distorted?`,
      hints: ['When i and j have the same length and stand at a right angle, the move only turns and scales.', 'i on [1, 1], j on [−1, 1].'],
      solution: { i: [1, 1], j: [-1, 1] },
    },
    {
      say: `<p>To find σ₁, ask which unit arrow v gets longest. ‖Av‖² = v · (AᵀA v), and AᵀA is square and symmetric whatever the
        shape of A. So v is the top eigenvector of AᵀA, σ is the length of Av, and u is the direction of Av.</p>
        ${eq('A v = σ u', 'v goes in, u comes out, σ times as long')}
        <p>You have all the parts: power iteration, transpose, apply.</p>`,
      task: 'Write <code>top(A)</code>, giving <code>sigma, u, v</code> for a matrix of any shape.',
      code: S`import math
import random
from small import dot, apply, transpose

def unit(v):
    n = math.sqrt(dot(v, v))
    return [x / n for x in v]

def top(A, rounds=200):
    rng = random.Random(1)
    v = unit([rng.gauss(0, 1) for _ in A[0]])
    # power iteration on (A transposed) A, then sigma and u
    return 0, None, v

print(top([[3, 0], [4, 5]]))
`,
      ...ask([['top([[3, 0], [4, 5]])[0]', 6.70820393, 'v: apply A, then its transpose, normalise, repeat. σ is the length of Av.'], ['top([[0, 2, 0], [0, 0, 1]])[0]', 2, 'A may be wider than it is high.'], ['(lambda s, u, v: [abs(p - s * q) < 1e-6 for p, q in zip(apply([[1, 2], [3, 4], [5, 6]], v), u)])(*top([[1, 2], [3, 4], [5, 6]]))', [true, true, true], 'A v should equal σ times u.'], ['(lambda u: math.sqrt(dot(u, u)))(top([[1, 2], [3, 4], [5, 6]])[1])', 1, 'u should be 1 long.']], { files: { 'small.py': SMALL } }),
      hints: ['<code>At = transpose(A)</code>; in the loop <code>v = unit(apply(At, apply(A, v)))</code>', 'Then <code>Av = apply(A, v)</code>, <code>sigma = math.sqrt(dot(Av, Av))</code>, <code>u = unit(Av)</code>.'],
      solution: S`import math
import random
from small import dot, apply, transpose

def unit(v):
    n = math.sqrt(dot(v, v))
    return [x / n for x in v]

def top(A, rounds=200):
    rng = random.Random(1)
    v = unit([rng.gauss(0, 1) for _ in A[0]])
    At = transpose(A)
    for _ in range(rounds):
        v = unit(apply(At, apply(A, v)))
    Av = apply(A, v)
    return math.sqrt(dot(Av, Av)), unit(Av), v

print(top([[3, 0], [4, 5]]))
`,
    },
    {
      say: `<p>Written as a sum, the SVD says that every matrix is a stack of simple layers: one column shape times one row
        shape, σ₁ times the first, σ₂ times the second, and so on. Each layer has rank 1.</p>
        <p>Keep only the first r layers and you have the <b>best possible</b> copy of rank r, measured by squared error. That
        is the Eckart-Young theorem, and it is why low rank is everywhere.</p>
        <p>The picture is a made-up spectrogram: pitch upwards, time to the right. Three held tones, each with its own
        loudness over time, plus noise. Nearly all of it is three layers.</p>`,
      task: 'Write <code>copy(A, r)</code> from the first r layers, and <code>enough(A, share)</code>: the smallest r whose layers hold at least that share of the energy (the sum of the σ²).',
      code: S`import numpy as np
import show

rng = np.random.default_rng(3)
t = np.linspace(0, 1, 50)
A = 0.05 * rng.normal(size=(24, 50))
for row, loud in [(5, np.exp(-3 * t)), (11, t),
                  (18, np.sin(np.pi * t) ** 2)]:
    A[row] += 2 * loud
    A[row + 1] += loud

def copy(A, r):
    U, s, Vt = np.linalg.svd(A, full_matrices=False)
    return A

def enough(A, share):
    U, s, Vt = np.linalg.svd(A, full_matrices=False)
    return len(s)

show.matrix(A, title="the picture")
show.matrix(copy(A, 3), title="three layers of it")
print("layers for 95%:", enough(A, 0.95))
print("numbers:", A.size, "against", 3 * (24 + 50 + 1))
`,
      ...ask([['int(np.linalg.matrix_rank(copy(A, 2)))', 2, 'Use only the first r columns of U, the first r values, and the first r rows of Vt.'], ['copy(np.array([[3.0, 0], [0, 1]]), 1)', [[3, 0], [0, 0]]], ['float(np.abs(copy(A, 24) - A).max())', 0, 'With all the layers you should get A back.'], ['enough(np.diag([3.0, 1.0, 1.0]), 0.8)', 1, 'The energies are 9, 1 and 1: the first holds 82%.'], ['enough(np.diag([3.0, 1.0, 1.0]), 0.9)', 2], ['int(enough(A, 0.95))', 3]], { need: ['numpy'] }),
      hints: ['<code>U[:, :r] * s[:r] @ Vt[:r]</code>: the star scales each column of U (broadcasting).', '<code>held = np.cumsum(s ** 2) / np.sum(s ** 2)</code> is a rising list.', 'The first place where <code>held >= share</code>: <code>int(np.argmax(held >= share)) + 1</code>.'],
      solution: S`import numpy as np
import show

rng = np.random.default_rng(3)
t = np.linspace(0, 1, 50)
A = 0.05 * rng.normal(size=(24, 50))
for row, loud in [(5, np.exp(-3 * t)), (11, t),
                  (18, np.sin(np.pi * t) ** 2)]:
    A[row] += 2 * loud
    A[row + 1] += loud

def copy(A, r):
    U, s, Vt = np.linalg.svd(A, full_matrices=False)
    return (U[:, :r] * s[:r]) @ Vt[:r]

def enough(A, share):
    U, s, Vt = np.linalg.svd(A, full_matrices=False)
    held = np.cumsum(s ** 2) / np.sum(s ** 2)
    return int(np.argmax(held >= share)) + 1

show.matrix(A, title="the picture")
show.matrix(copy(A, 3), title="three layers of it")
print("layers for 95%:", enough(A, 0.95))
print("numbers:", A.size, "against", 3 * (24 + 50 + 1))
`,
    },
    {
      say: `<p>Hundreds of recordings, five measurements each. Which directions do they really spread along?
        <b>Principal component analysis</b> answers that, and you already own every part:</p>
        <ol><li>take the mean of each column away</li><li>the covariance: C = XᵀX / (n − 1)</li>
        <li>its eigenvectors, the one with the largest eigenvalue first</li>
        <li>dot each recording with the first few: its new, shorter description</li></ol>
        <p>The eigenvalue is the variance along that direction. (Or take the SVD of the centred X: V holds the same
        directions, and you never form XᵀX.)</p>`,
      task: 'Write <code>pca(X, k)</code>, giving three things: the directions as <b>rows</b> (k of them), the share of the variance each holds, and the new coordinates (n, k).',
      code: S`import numpy as np
import show

def pca(X, k):
    ...
    return dirs, shares, X @ dirs.T

# five measurements that secretly come from two causes
rng = np.random.default_rng(0)
causes = rng.normal(size=(200, 2)) * [3, 1]
mix = np.array([[1, 1, 0, 1, 0], [0, 1, 1, -1, 0.5]])
X = causes @ mix + 0.1 * rng.normal(size=(200, 5)) + 7

dirs, shares, Z = pca(X, 2)
print("shares:", shares)
show.dots(Z[:, 0], Z[:, 1], title="200 recordings, two numbers")
`,
      ...ask([['[len(dirs), len(dirs[0]), len(Z), len(Z[0])]', [2, 5, 200, 2]], ['float(shares[0])', v => v > 0.7 && v < 1 || 'The first share should be the largest: <code>eigh</code> sorts from small to large.'], ['float(sum(shares))', v => v > 0.99 && v <= 1.0000001 || 'Two causes, so two directions should hold nearly everything. A share is an eigenvalue divided by the sum of <b>all</b> eigenvalues.'], ['np.abs(Z.mean(axis=0)).max()', 0, 'Take the column means away before projecting.'], ['np.round(dirs @ dirs.T, 6)', [[1, 0], [0, 1]], 'The eigenvectors are in the columns of what <code>eigh</code> gives.'], ['float(np.var(Z[:, 0], ddof=1) / np.var(X, axis=0, ddof=1).sum() - shares[0])', 0, 'The spread along the first direction should be the first eigenvalue.']], { need: ['numpy'] }),
      hints: ['<code>X = X - X.mean(axis=0)</code>, <code>C = X.T @ X / (len(X) - 1)</code>', '<code>values, vectors = np.linalg.eigh(C)</code>, and turn both round: <code>values[::-1]</code>, <code>vectors[:, ::-1]</code>.', '<code>dirs = vectors[:, :k].T</code>, <code>shares = values[:k] / values.sum()</code>'],
      solution: S`import numpy as np
import show

def pca(X, k):
    X = X - X.mean(axis=0)
    C = X.T @ X / (len(X) - 1)
    values, vectors = np.linalg.eigh(C)
    values, vectors = values[::-1], vectors[:, ::-1]
    dirs = vectors[:, :k].T
    shares = values[:k] / values.sum()
    return dirs, shares, X @ dirs.T

# five measurements that secretly come from two causes
rng = np.random.default_rng(0)
causes = rng.normal(size=(200, 2)) * [3, 1]
mix = np.array([[1, 1, 0, 1, 0], [0, 1, 1, -1, 0.5]])
X = causes @ mix + 0.1 * rng.normal(size=(200, 5)) + 7

dirs, shares, Z = pca(X, 2)
print("shares:", shares)
show.dots(Z[:, 0], Z[:, 1], title="200 recordings, two numbers")
`,
    },
    {
      say: `<p>A report says: “the first component is brightness and holds 99.9% of everything.” The columns are brightness in
        hertz (thousands), loudness from 0 to 1, and roughness from 0 to 1.</p>
        <p>Two faults. The code doesn't centre, so its first direction points from zero to the middle of the cloud. And
        brightness wins only because it is written in small units: variance in hertz² is huge. Written in kilohertz, the
        “finding” would be gone.</p>`,
      task: 'Repair <code>first(X)</code> so that the answer doesn’t depend on the units or the offset of a column. Give its signs so that the largest entry is positive.',
      code: S`import numpy as np

rng = np.random.default_rng(1)
n = 300
energy = rng.normal(size=n)         # one cause behind two columns
loud = 0.5 + 0.1 * energy + 0.02 * rng.normal(size=n)
rough = 0.4 + 0.1 * energy + 0.02 * rng.normal(size=n)
bright = 3000 + 60 * rng.normal(size=n)
X = np.column_stack([bright, loud, rough])

def first(X):
    values, vectors = np.linalg.eigh(X.T @ X)
    v = vectors[:, -1]
    return v * np.sign(v[np.argmax(np.abs(v))])

print("brightness, loudness, roughness:", first(X).round(3))
`,
      ...ask([['first(X)', v => Array.isArray(v) && Math.abs(v[0]) < 0.3 && v[1] > 0.6 && v[2] > 0.6 || 'Loudness and roughness rise and fall together, so the first direction should lie along those two, about 0.7 each. Take the mean away and divide each column by its standard deviation.'], ['float(np.abs(first(X) - first(X * [0.001, 1, 100])).max())', 0, 'Other units give another answer still.', 1e-5], ['float(np.abs(first(X) - first(X + [5, 50, -3])).max())', 0, 'An offset changes the answer still: centre each column.', 1e-5]], { need: ['numpy'] }),
      hints: ['<code>Z = (X - X.mean(axis=0)) / X.std(axis=0)</code>', 'Then the same eigenvectors, of <code>Z.T @ Z</code>.'],
      solution: S`import numpy as np

rng = np.random.default_rng(1)
n = 300
energy = rng.normal(size=n)         # one cause behind two columns
loud = 0.5 + 0.1 * energy + 0.02 * rng.normal(size=n)
rough = 0.4 + 0.1 * energy + 0.02 * rng.normal(size=n)
bright = 3000 + 60 * rng.normal(size=n)
X = np.column_stack([bright, loud, rough])

def first(X):
    Z = (X - X.mean(axis=0)) / X.std(axis=0)
    values, vectors = np.linalg.eigh(Z.T @ Z)
    v = vectors[:, -1]
    return v * np.sign(v[np.argmax(np.abs(v))])

print("brightness, loudness, roughness:", first(X).round(3))
`,
    },
    {
      say: `<p>Dividing by the standard deviation is a choice, by the way. When all columns share a unit (the bins of a
        spectrogram), their sizes mean something and you'd leave them alone.</p>
        <p>Low rank is also how large language models are adapted cheaply. <b>LoRA</b> freezes a big weight matrix W and learns
        only a small addition, W + BA, where B is tall and thin and A is short and wide.</p>`,
      quiz: { q: 'W is 4096 by 4096. You add BA with rank 8. How many numbers do you train, and what is the catch?', options: [
        '65,536, 256 times fewer than W; the change you learn can only live in 8 directions',
        '32,768; no catch, since every matrix has a rank 8 form',
        '16,777,216: BA is as large as W',
        '65,536; the whole model W + BA now has rank 8'],
        answer: 0, why: 'B has 4096·8 numbers and A has 8·4096, together 65,536, while W has 16.8 million. The bet is that adapting needs few directions. When a task is far from what the model knows, that bet can lose, and you raise the rank or train more.',
        wrong: { 1: 'That counts only one of the two. And a random matrix has no good copy of rank 8: low rank is a property, not a law.', 2: 'The product is that large, but you store and train only the two thin ones.', 3: 'Only the <i>addition</i> has rank 8. W keeps all it had.' } },
    },
  ],
  outro: 'Any matrix is a stack of layers sorted by weight. Compression, PCA, stable least squares and LoRA all keep the heavy ones.',
};

export default [basis, eigen, svd];
