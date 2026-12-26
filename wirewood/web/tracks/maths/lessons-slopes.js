// Chapter 2: slopes, slopes of many things at once, areas, and walking downhill.
import { S, ask, eq, near, RAISES } from './lib.js';
import { play } from './figs.js';
import { walk, range } from './math.js';

const slope = {
  id: 'slope', title: 'how steep, right here', minutes: 28, bench: 'python', lang: 'python',
  chapter: 'slopes', chapterNote: 'how things change, how changes pass through a chain, and how to use them to get better',
  blurb: 'limits, derivatives by nudging and by rule, the chain rule, and Newton’s method',
  steps: [
    {
      bench: 'play', fig: play('tangent'),
      say: `<p>Slope is rise over run. For a straight line that is one number. A hill is steep here and flat there, so ask a
        narrower question: how steep is it <i>at this spot</i>?</p>
        <p>Take a second point, h further on. The dashed line through both has a slope you can calculate. Now let h shrink.
        The line settles down, and what it settles to is the <b>derivative</b> of f at x:</p>
        ${eq('f′(x) = lim<sub>h→0</sub> (f(x + h) − f(x)) / h', '“f prime of x is the limit, as h goes to zero, of rise over run”. Also written df/dx')}
        <p>A <b>limit</b> is no more than that: the value something settles to, even if you can never put in the last step
        itself. (With h = 0 you'd have 0 / 0.)</p>`,
      task: 'Bring h down to 0.02 or less. Then find the top of the hill, right of the middle, where the slope is 0.',
      check: v => v.h > 0.021 ? 'h is still large, so this is the slope between two points far apart. Make it smaller first.' : Math.abs(v.slope) > 0.03 ? `The slope here is ${v.slope.toFixed(2)}. ${v.slope > 0 ? 'It is still going up: move x right.' : 'It is going down already: move x left.'}` : v.x < 0 ? 'Flat, yes, but this is the bottom of the valley. A slope of 0 says flat and no more. Try the other side.' : true,
      hints: ['The top is somewhere between x = 1.5 and x = 2.', 'x = 1.77'],
      solution: { x: 1.77, h: 0.01 },
    },
    {
      say: `<p>So a computer can find any slope by nudging. Better than one step ahead is one step to <b>both sides</b>, because
        the errors of the two sides largely cancel:</p>
        ${eq('f′(x) ≈ (f(x + h) − f(x − h)) / 2h', 'the central difference')}
        <p>How small should h be? Run it and look. From right to left the error first shrinks, as the maths promises. Then it
        grows again: f(x + h) and f(x − h) agree in nearly all their digits, and the subtraction leaves mostly rounding.
        Around 1e-5 is a good place for 64-bit numbers.</p>`,
      task: 'Write <code>slope(f, x, h)</code> as a central difference. (<code>lambda x: x * x</code> is a small function without a name.)',
      code: S`import math
import show

def slope(f, x, h=1e-5):
    return (f(x + h) - f(x)) / h        # one side only

sizes = [10 ** -k for k in range(1, 15)]
errors = [abs(slope(math.sin, 1, h) - math.cos(1))
          for h in sizes]
show.plot([math.log10(h) for h in sizes],
          [math.log10(e + 1e-16) for e in errors],
          title="the error of the slope, for each h",
          xlabel="log10 of h", ylabel="log10 of the error")
print(slope(lambda x: x * x, 3))
`,
      ...ask([['abs(slope(math.sin, 1, 1e-3) - math.cos(1)) < 1e-6', true, 'With h = 0.001 a central difference is off by about 1e-7, one side only by about 4e-4.'], ['slope(lambda x: x * x, 3)', 6, '', 1e-8], ['slope(math.exp, 0)', 1, '', 1e-8]]),
      hints: ['Rise: <code>f(x + h) - f(x - h)</code>.', 'Run: from x − h to x + h is <code>2 * h</code>.'],
      solution: S`import math
import show

def slope(f, x, h=1e-5):
    return (f(x + h) - f(x - h)) / (2 * h)

sizes = [10 ** -k for k in range(1, 15)]
errors = [abs(slope(math.sin, 1, h) - math.cos(1))
          for h in sizes]
show.plot([math.log10(h) for h in sizes],
          [math.log10(e + 1e-16) for e in errors],
          title="the error of the slope, for each h",
          xlabel="log10 of h", ylabel="log10 of the error")
print(slope(lambda x: x * x, 3))
`,
    },
    {
      say: `<p>Nudging is slow and slightly wrong. A few rules give the exact answer:</p>
        <ul><li>x<sup>n</sup> → n x<sup>n−1</sup> (so x² → 2x, and a constant → 0)</li>
        <li>sin x → cos x, cos x → −sin x</li>
        <li>e<sup>x</sup> → e<sup>x</sup>, its own slope: that is what makes e special</li>
        <li>e<sup>kx</sup> → k e<sup>kx</sup>, sin kx → k cos kx</li>
        <li>ln x → 1/x</li>
        <li>sums: term by term. Products: (f g)′ = f′ g + f g′, first one changes, then the other</li></ul>
        <p>Why the product rule has two terms: a rectangle f wide and g high. Make it a bit wider and a bit higher, and the area
        grows by a strip along each side.</p>
        <p>A struck bar sounds like e<sup>−3t</sup> · sin(20t): a decay times a swing.</p>`,
      task: 'Write the exact derivative <code>speed(t)</code> of <code>bar(t)</code>.',
      code: S`import math
import show

def bar(t):
    return math.exp(-3 * t) * math.sin(20 * t)

def speed(t):
    return -3 * math.exp(-3 * t)        # and the other part?

ts = [k / 200 for k in range(201)]
show.lines({"where it is": [bar(t) for t in ts],
            "speed / 20": [speed(t) / 20 for t in ts]}, x=ts)
`,
      ...ask([['speed(0)', 20, 'At t = 0 the sine is 0 and its slope is 20.'], ['max(abs(speed(t) - (bar(t + 1e-5) - bar(t - 1e-5)) / 2e-5) for t in ts) < 1e-4', true, 'Nudging bar gives other slopes. Is each of the two factors changed once, with the other left alone?']]),
      hints: ['f = e<sup>−3t</sup>, f′ = −3 e<sup>−3t</sup>. g = sin 20t, g′ = 20 cos 20t.', 'f′g + fg′: <code>-3 * exp(-3t) * sin(20t) + exp(-3t) * 20 * cos(20t)</code>, in Python’s spelling.'],
      solution: S`import math
import show

def bar(t):
    return math.exp(-3 * t) * math.sin(20 * t)

def speed(t):
    e = math.exp(-3 * t)
    return (-3 * e * math.sin(20 * t)
            + e * 20 * math.cos(20 * t))

ts = [k / 200 for k in range(201)]
show.lines({"where it is": [bar(t) for t in ts],
            "speed / 20": [speed(t) / 20 for t in ts]}, x=ts)
`,
    },
    {
      say: `<p>The most important rule has a lesson of its own coming, so meet it in the simple case. When one function sits
        <i>inside</i> another, the rates multiply:</p>
        ${eq('(f(g(x)))′ = f′(g(x)) · g′(x)', 'the <b>chain rule</b>: the outer slope at the inner value, times the inner slope')}
        <p>If g moves 3 times as fast as x and f moves 5 times as fast as g, then f moves 15 times as fast as x. Gears.</p>
        <p>You can hear it. The pitch of sin(φ(t)) is how fast its phase runs: φ′(t) / 2π, in hertz. Here the phase of a
        tone at 440 Hz gets a wobble:</p>
        ${eq('φ(t) = 2π · 440 t + 4 sin(2π · 6 t)', 'phase modulation, 6 wobbles a second')}`,
      task: 'Write <code>pitch(t)</code>, the frequency at time t in hertz, exactly.',
      code: S`import math
import show

def phase(t):
    return (2 * math.pi * 440 * t
            + 4 * math.sin(2 * math.pi * 6 * t))

def pitch(t):
    return 440 + 4 * math.cos(2 * math.pi * 6 * t)

ts = [k / 400 for k in range(201)]
show.plot(ts, [pitch(t) for t in ts], title="pitch in Hz")
print("highest:", max(pitch(t) for t in ts))
`,
      ...ask([['pitch(0)', 464, 'The slope of 4 sin(u) is 4 cos(u) times the slope of u, and u = 2π·6t has slope 2π·6. Then divide by 2π.'], ['pitch(1 / 12)', 416], ['pitch(1 / 24)', 440]]),
      hints: ['φ′(t) = 2π·440 + 4 cos(2π·6t) · 2π·6', 'Divide by 2π: 440 + 24 cos(2π·6t). So a faster wobble also goes wider.'],
      solution: S`import math
import show

def phase(t):
    return (2 * math.pi * 440 * t
            + 4 * math.sin(2 * math.pi * 6 * t))

def pitch(t):
    return 440 + 4 * 6 * math.cos(2 * math.pi * 6 * t)

ts = [k / 400 for k in range(201)]
show.plot(ts, [pitch(t) for t in ts], title="pitch in Hz")
print("highest:", max(pitch(t) for t in ts))
`,
    },
    {
      say: `<p>Anybody who derives slopes by hand gets one wrong sooner or later. The cure is cheap: compare with nudging. This is
        a <b>gradient check</b>, and it is run on every new piece of a neural network.</p>
        <p>Three functions, three derivatives somebody worked out. One is wrong.</p>`,
      task: 'Write <code>agrees(f, df, x)</code>: true when df(x) is within a relative 1e-6 of the central difference. Then repair the wrong derivative.',
      code: S`import math

def agrees(f, df, x):
    return True

def soft(x): return math.log(1 + math.exp(x))
def d_soft(x): return 1 / (1 + math.exp(-x))

def bump(x): return math.exp(-x * x)
def d_bump(x): return -2 * math.exp(-x * x)

def swish(x): return x / (1 + math.exp(-x))
def d_swish(x):
    s = 1 / (1 + math.exp(-x))
    return s + x * s * (1 - s)

for f, df in [(soft, d_soft), (bump, d_bump),
              (swish, d_swish)]:
    print(f.__name__, [agrees(f, df, x) for x in (-1, 0.5, 2)])
`,
      ...ask([['agrees(math.sin, math.cos, 0.7)', true], ['agrees(math.sin, lambda x: 1.001 * math.cos(x), 0.7)', false, 'One part in a thousand off is wrong, and should be caught.'], ['agrees(lambda x: 1e6 * x * x, lambda x: 2e6 * x, 3)', true, 'Divide the difference by the size of the numbers: the slope here is six million.'], ['d_bump(0.5)', -0.77880078, 'Which of the three disagrees with nudging? The inner function there is −x², with slope −2x.'], ['[agrees(f, d, x) for f, d in [(soft, d_soft), (bump, d_bump), (swish, d_swish)] for x in (-1, 0.5, 2)]', Array(9).fill(true)]]),
      hints: ['<code>n = (f(x + 1e-5) - f(x - 1e-5)) / 2e-5</code>', '<code>abs(n - df(x)) &lt;= 1e-6 * max(1, abs(n), abs(df(x)))</code>', 'It is <code>d_bump</code>: a factor x is missing.'],
      solution: S`import math

def agrees(f, df, x):
    n = (f(x + 1e-5) - f(x - 1e-5)) / 2e-5
    return abs(n - df(x)) <= 1e-6 * max(1, abs(n), abs(df(x)))

def soft(x): return math.log(1 + math.exp(x))
def d_soft(x): return 1 / (1 + math.exp(-x))

def bump(x): return math.exp(-x * x)
def d_bump(x): return -2 * x * math.exp(-x * x)

def swish(x): return x / (1 + math.exp(-x))
def d_swish(x):
    s = 1 / (1 + math.exp(-x))
    return s + x * s * (1 - s)

for f, df in [(soft, d_soft), (bump, d_bump),
              (swish, d_swish)]:
    print(f.__name__, [agrees(f, df, x) for x in (-1, 0.5, 2)])
`,
    },
    {
      say: `<p>Close up, every smooth curve is nearly a straight line: f(x + h) ≈ f(x) + h f′(x). Add half h² times the slope of
        the slope, f″, and it is nearer still. Such a build-up is a <b>Taylor series</b>.</p>
        <p>The straight line alone already solves equations. To find where f is 0: stand somewhere, slide down the tangent to
        where <i>it</i> is 0, and repeat.</p>
        ${eq('x ← x − f(x) / f′(x)', '<b>Newton’s method</b>. The arrow means: becomes')}
        <p>Near the answer, each round roughly doubles the number of right digits. Started in a bad spot it can jump away, or
        divide by a slope of 0.</p>`,
      task: 'Write <code>newton(f, df, x)</code>: stop when a step is smaller than 1e-12, and raise a <code>ValueError</code> if 50 rounds were not enough.',
      code: S`import math

def newton(f, df, x):
    return x

# where does cos x equal x?
print(newton(lambda x: math.cos(x) - x,
             lambda x: -math.sin(x) - 1, 1.0))
# the square root of 2, without math.sqrt
print(newton(lambda x: x * x - 2, lambda x: 2 * x, 1.0))
`,
      ...ask([['newton(lambda x: x * x - 2, lambda x: 2 * x, 1.0)', 1.41421356237, '', 1e-10], ['newton(lambda x: math.cos(x) - x, lambda x: -math.sin(x) - 1, 1.0)', 0.73908513321, '', 1e-10], ['raises(lambda: newton(lambda x: x * x + 1, lambda x: 2 * x, 0.7))', 'ValueError', 'x² + 1 is never 0: after 50 rounds give up and say so.']], { setup: RAISES }),
      hints: ['<code>for _ in range(50):</code> <code>step = f(x) / df(x)</code>, <code>x -= step</code>', 'Inside: <code>if abs(step) &lt; 1e-12: return x</code>. After the loop: <code>raise ValueError("did not settle")</code>.'],
      solution: S`import math

def newton(f, df, x):
    for _ in range(50):
        step = f(x) / df(x)
        x -= step
        if abs(step) < 1e-12:
            return x
    raise ValueError("did not settle")

# where does cos x equal x?
print(newton(lambda x: math.cos(x) - x,
             lambda x: -math.sin(x) - 1, 1.0))
# the square root of 2, without math.sqrt
print(newton(lambda x: x * x - 2, lambda x: 2 * x, 1.0))
`,
    },
    {
      fig: { kind: 'plot', title: 'relu(x) = max(0, x)', xr: [-3, 3], yr: [-0.5, 3], h: 220, series: [{ x: [-3, 0, 3], y: [0, 0, 3], name: 'relu' }] },
      say: `<p>Some functions have a corner. The workhorse of neural networks, <b>relu</b>, is 0 left of zero and x to the right.
        From the left its slope at 0 is 0, from the right it is 1. There is no single limit, so at that one point there is no
        derivative.</p>`,
      quiz: { q: 'Why does training with relu work all the same?', options: [
        'It doesn’t: that is why relu went out of use',
        'Any slope between 0 and 1 is acceptable at the corner; libraries pick one (usually 0), and landing exactly there is rare',
        'Because computers round 0 to a tiny number, so the corner is never reached',
        'Because the slopes of all the units add up to a smooth function'],
        answer: 1, why: 'A value between the left slope and the right one is called a subgradient. The real worry with relu is another one: a unit that sits left of zero for all data has slope 0 everywhere, gets no signal and never recovers. That is a dead unit.',
        wrong: { 0: 'relu is still widely used, and its smooth relatives (gelu, swish) are preferred in many language models for other reasons as well.', 2: 'Exact zeros do occur, for instance with inputs that are 0. They are simply handled.', 3: 'A sum of functions with corners still has corners.' } },
    },
  ],
  outro: 'Nudge to check, rules to calculate. Rates in a chain multiply, and that sentence is about to train a network.',
};

const VALUE = (mul, add, tanh) => S`import math

class Value:
    """a number that remembers how it was made"""
    def __init__(self, data, parents=(), back=lambda: None):
        self.data, self.grad = data, 0.0
        self.parents, self.back = parents, back

    def __add__(self, other):
        out = Value(self.data + other.data, (self, other))
        def back():
${add}
        out.back = back
        return out

    def __mul__(self, other):
        out = Value(self.data * other.data, (self, other))
        def back():
${mul}
        out.back = back
        return out

    def tanh(self):
        out = Value(math.tanh(self.data), (self,))
        def back():
${tanh}
        out.back = back
        return out

    def backward(self):
        order, seen = [], set()
        def visit(v):
            if v not in seen:
                seen.add(v)
                for p in v.parents: visit(p)
                order.append(v)
        visit(self)
        self.grad = 1.0
        for v in reversed(order): v.back()
`;
const I = '            ';
const ADDOK = `${I}self.grad += out.grad\n${I}other.grad += out.grad`, MULOK = `${I}self.grad += other.data * out.grad\n${I}other.grad += self.data * out.grad`, TANHOK = `${I}self.grad += (1 - out.data ** 2) * out.grad`;

const chain = {
  id: 'chain', title: 'who is to blame', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'partial derivatives, gradients, backpropagation by hand and by machine, Jacobians',
  steps: [
    {
      bench: 'play', fig: play('bowl'),
      say: `<p>Now a function of two numbers: a landscape. The rings are lines of equal height, as on a map. Stand somewhere. How
        steep is it?</p>
        <p>That depends on which way you look. So ask twice: how steep if only x changes, and how steep if only y does? These
        are the <b>partial derivatives</b>, ∂f/∂x and ∂f/∂y (the curly d says “the others are held still”). Put them in a list
        and you have the <b>gradient</b>:</p>
        ${eq('∇f = [∂f/∂x, ∂f/∂y]', '“grad f”, or “nabla f”')}
        <p>As an arrow, the gradient points straight uphill, along the steepest way, at a right angle to the ring you stand
        on. It is as long as the slope is steep.</p>`,
      task: 'Drag yourself to the spot where the gradient vanishes.',
      check: v => Math.hypot(...v.slope) < 0.12 ? true : `The gradient is still [${v.slope.map(x => x.toFixed(1)).join(', ')}]. Go against the arrow.`,
      hints: ['Walk against the orange arrow, a bit at a time.', 'It is the bottom of the bowl, at [1.2, −0.8].'],
      solution: { p: [1.2, -0.8] },
    },
    {
      say: `<p>The nudging trick still works: nudge one input at a time. It costs two evaluations of f for <i>each</i> input, so for
        a model with a billion weights it is out of the question. As a check on a small case it is priceless.</p>`,
      task: 'Write <code>gradient(f, p)</code> for a function of a list of any length. Leave the caller’s list as it was.',
      code: S`def gradient(f, p, h=1e-5):
    g = []
    for i in range(len(p)):
        p[i] += h                   # changes the caller's list
        up = f(p)
        g.append((up - f(p)) / h)
    return g

def bowl(p):
    x, y = p
    return x * x + 3 * y * y + x * y

here = [1.0, 2.0]
print(gradient(bowl, here), here)
`,
      ...ask([['gradient(bowl, [1.0, 2.0])', [4, 13], 'By rule: ∂/∂x is 2x + y and ∂/∂y is 6y + x.', 1e-5], ['gradient(lambda p: p[0] * p[1] * p[2], [2.0, 3.0, 4.0])', [12, 8, 6], 'Nudge one, and put it back before the next.', 1e-5], ['(lambda q: (gradient(bowl, q), q)[1])([1.0, 2.0])', [1, 2], 'The caller’s list has changed. Work on copies.', 1e-12]]),
      hints: ['Two copies a round: <code>up = p[:]; up[i] += h</code> and <code>down = p[:]; down[i] -= h</code>.', '<code>(f(up) - f(down)) / (2 * h)</code>'],
      solution: S`def gradient(f, p, h=1e-5):
    g = []
    for i in range(len(p)):
        up, down = p[:], p[:]
        up[i] += h
        down[i] -= h
        g.append((f(up) - f(down)) / (2 * h))
    return g

def bowl(p):
    x, y = p
    return x * x + 3 * y * y + x * y

here = [1.0, 2.0]
print(gradient(bowl, here), here)
`,
    },
    {
      fig: { kind: 'graph', title: 'one neuron', directed: true, nodes: [{ id: 'x' }, { id: 'w' }, { id: 'b' }, { id: 'z' }, { id: 'a' }, { id: 'y' }, { id: 'L' }].map(n => n.id), edges: [['x', 'z'], ['w', 'z'], ['b', 'z'], ['z', 'a'], ['a', 'L'], ['y', 'L']] },
      say: `<p>Here is a neuron, one small step at a time. x goes in; w and b are its knobs; y is what we wanted.</p>
        ${eq('z = w x + b, a = tanh(z), L = (a − y)²', 'L is the <b>loss</b>: how wrong it was')}
        <p>How should w move to lower L? Go through the graph <b>backwards</b>, multiplying slopes on the way:</p>
        <ul><li>∂L/∂a = 2(a − y)</li><li>∂L/∂z = ∂L/∂a · (1 − a²), since tanh has the slope 1 − tanh²</li>
        <li>∂L/∂w = ∂L/∂z · x, since z changes x times as fast as w</li><li>∂L/∂b = ∂L/∂z · 1</li></ul>
        <p>Each line reuses the one above. This is <b>backpropagation</b>: the blame for the error handed back along the
        chain.</p>`,
      task: 'Write <code>grads(w, b, x, y)</code>, giving <code>L, dw, db</code>.',
      code: S`import math

def grads(w, b, x, y):
    # forward: work out z, a and L
    # backward: da, dz, dw, db
    return 0, 0, 0

w, b = 0.5, 0.0
for step in range(5):
    L, dw, db = grads(w, b, x=2.0, y=-0.5)
    print(f"loss {L:.4f}   w {w:.3f}   b {b:.3f}")
    w -= 0.2 * dw
    b -= 0.2 * db
`,
      ...ask([['grads(0.5, 0.0, 2.0, -0.5)[0]', 1.59161981, 'Forward first: z, then a = tanh(z), then L.'], ['grads(0.5, 0.0, 2.0, -0.5)', [1.59161981, 2.11934, 1.05967], 'Backward: da, then dz = da · (1 − a²), then dw = dz · x and db = dz.', 1e-4], ['grads(1.0, -1.0, 0.0, 0.0)', [0.58002566, 0, -0.63970001], 'With x = 0 the knob w has no say, so its slope is 0.', 1e-4]]),
      hints: ['<code>z = w * x + b; a = math.tanh(z); L = (a - y) ** 2</code>', '<code>da = 2 * (a - y); dz = da * (1 - a * a)</code>', '<code>return L, dz * x, dz</code>'],
      solution: S`import math

def grads(w, b, x, y):
    z = w * x + b
    a = math.tanh(z)
    L = (a - y) ** 2
    da = 2 * (a - y)
    dz = da * (1 - a * a)
    return L, dz * x, dz

w, b = 0.5, 0.0
for step in range(5):
    L, dw, db = grads(w, b, x=2.0, y=-0.5)
    print(f"loss {L:.4f}   w {w:.3f}   b {b:.3f}")
    w -= 0.2 * dw
    b -= 0.2 * db
`,
    },
    {
      say: `<p>Doing that by hand for each new formula would be a life sentence. But each small step needs to know only its own
        slopes. So let every number remember its parents and how to hand the blame back to them. That is
        <b>automatic differentiation</b>, the heart of PyTorch, and it fits on one page.</p>
        <p>Read <code>backward</code>: it lines the numbers up so that each comes after its parents, then goes through the line
        in reverse. <code>out.grad</code> is the slope of the final answer with respect to <code>out</code>. Each
        <code>back</code> passes it on, times the local slope. The one for adding is done.</p>`,
      task: 'Fill in <code>back</code> for multiplying and for tanh.',
      code: VALUE(`${I}pass        # a*b changes b times as fast as a`, ADDOK, `${I}pass        # the slope of tanh is 1 - tanh**2`) + S`
w, x, b = Value(0.5), Value(2.0), Value(0.1)
a = (w * x + b).tanh()
a.backward()
print("a", a.data, " dw", w.grad, " db", b.grad)
`,
      ...ask([['w.grad', 0.718403, 'For a·b the slope toward a is b, times <code>out.grad</code>.', 1e-4], ['b.grad', 0.359201, 'tanh: (1 − out.data²) · out.grad.', 1e-4], ['x.grad', 0.179601, '', 1e-4], ['(lambda a: ((a * a * a).backward(), a.grad)[1])(Value(2.0))', 12, 'The slope of a³ at 2 is 12. Add to grad with +=, since a number can be used more than once.']]),
      hints: ['Multiplying: <code>self.grad += other.data * out.grad</code>, and the same the other way round.', 'tanh: <code>self.grad += (1 - out.data ** 2) * out.grad</code>'],
      solution: VALUE(MULOK, ADDOK, TANHOK) + S`
w, x, b = Value(0.5), Value(2.0), Value(0.1)
a = (w * x + b).tanh()
a.backward()
print("a", a.data, " dw", w.grad, " db", b.grad)
`,
    },
    {
      say: `<p>The same class after somebody “tidied” it. Networks still train with it, only badly, and that is the worst kind of
        bug. The gradient check finds it at once: with a = 3, the slope of a·b + a should be b + 1 = 5, and it says
        something else.</p>
        <p>Think of a number that feeds two later steps. It is to blame along <b>both</b> roads, and blame from several roads
        adds up.</p>`,
      task: 'Find the fault. All slopes should come out right however often a number is used.',
      code: VALUE(MULOK, ADDOK.replace(/\+=/g, '='), TANHOK) + S`
a, b = Value(3.0), Value(4.0)
out = a * b + a
out.backward()
print("slope toward a:", a.grad, "(should be 5)")
`,
      ...ask([['a.grad', 5, 'Look at how each <code>back</code> stores its result.'], ['b.grad', 3], ['(lambda a: ((a + a).backward(), a.grad)[1])(Value(1.0))', 2, 'a + a has slope 2.'], ['(lambda a, b: ((a * b + a + b * a).backward(), a.grad)[1])(Value(3.0), Value(4.0))', 9], ['(lambda a: ((a.tanh() + a.tanh()).backward(), a.grad)[1])(Value(0.0))', 2]]),
      hints: ['Compare <code>back</code> in <code>__add__</code> with the one in <code>__mul__</code>.', '<code>=</code> forgets what came along another road. <code>+=</code> adds.', '(It is also why PyTorch asks you to set gradients to zero before each step: they pile up on purpose.)'],
      solution: VALUE(MULOK, ADDOK, TANHOK) + S`
a, b = Value(3.0), Value(4.0)
out = a * b + a
out.backward()
print("slope toward a:", a.grad, "(should be 5)")
`,
    },
    {
      say: `<p>If a function has several outputs too, each output has a gradient. Stack them as rows and you get the
        <b>Jacobian</b>:</p>
        ${eq('J<sub>ij</sub> = ∂f<sub>i</sub> / ∂x<sub>j</sub>', 'how much output i moves when input j moves')}
        <p>It is the matrix that does nearly the same as f close to this spot. The chain rule for whole layers is then just
        matrix multiplication: J of the outer times J of the inner.</p>
        <p>The most famous one belongs to <b>softmax</b>, which turns any scores into chances that add up to 1:
        p<sub>i</sub> = e<sup>x<sub>i</sub></sup> / Σ e<sup>x<sub>j</sub></sup>. Raise one score and its own chance goes up
        while all the others go down, so its Jacobian is full:</p>
        ${eq('J<sub>ij</sub> = p<sub>i</sub> (1 − p<sub>i</sub>) if i = j, else −p<sub>i</sub> p<sub>j</sub>')}`,
      task: 'Write <code>jacobian(f, x)</code> by nudging, and <code>d_softmax(x)</code> by the formula. They should agree.',
      code: S`import math
import show

def softmax(x):
    e = [math.exp(v) for v in x]
    return [v / sum(e) for v in e]

def jacobian(f, x, h=1e-5):
    ...

def d_softmax(x):
    ...

x = [2.0, 1.0, 0.0]
for name, J in (("nudged", jacobian(softmax, x)),
                ("formula", d_softmax(x))):
    if J: show.matrix(J, title=name)
`,
      ...ask([['jacobian(lambda x: [x[0] * x[1], x[0] + 3 * x[1], x[1] ** 2], [2.0, 5.0])', [[5, 2], [1, 3], [0, 10]], 'One row for each output, one column for each input.', 1e-5], ['d_softmax([0.0, 0.0])', [[0.25, -0.25], [-0.25, 0.25]]], ['max(abs(a - b) for r, s in zip(jacobian(softmax, x), d_softmax(x)) for a, b in zip(r, s)) < 1e-8', true, 'The two disagree.'], ['[sum(col) for col in zip(*d_softmax([2.0, 1.0, 0.0]))]', [0, 0, 0], 'The chances always add up to 1, so each column of changes adds up to 0.']]),
      hints: ['Nudge input j both ways: that gives one <b>column</b>, <code>[(u - d) / (2 * h) for u, d in zip(f(up), f(down))]</code>.', 'Collect the columns, then transpose: <code>[list(r) for r in zip(*cols)]</code>.', '<code>[[p[i] * ((i == j) - p[j]) for j in range(n)] for i in range(n)]</code>: True counts as 1.'],
      solution: S`import math
import show

def softmax(x):
    e = [math.exp(v) for v in x]
    return [v / sum(e) for v in e]

def jacobian(f, x, h=1e-5):
    cols = []
    for j in range(len(x)):
        up, down = x[:], x[:]
        up[j] += h
        down[j] -= h
        cols.append([(u - d) / (2 * h)
                     for u, d in zip(f(up), f(down))])
    return [list(row) for row in zip(*cols)]

def d_softmax(x):
    p = softmax(x)
    n = len(p)
    return [[p[i] * ((i == j) - p[j]) for j in range(n)]
            for i in range(n)]

x = [2.0, 1.0, 0.0]
for name, J in (("nudged", jacobian(softmax, x)),
                ("formula", d_softmax(x))):
    if J: show.matrix(J, title=name)
`,
    },
    {
      say: `<p>A chain of layers has the Jacobian J₃ J₂ J₁. The product is the same whichever end you begin at, but the work is
        not. <b>Forward mode</b> starts at the inputs and carries “what if this one input moved?” along: one trip for each
        input. <b>Reverse mode</b> starts at the output and carries the blame back: one trip for each output.</p>`,
      quiz: { q: 'A model has 100 million weights and one loss. And a small synth patch has 2 knobs, with 48,000 output samples whose slopes you want. Which mode for which?', options: [
        'Reverse for both, as PyTorch does by default',
        'Reverse for the model, forward for the patch',
        'Forward for the model, reverse for the patch',
        'Forward for both, because it needs no memory of the way there'],
        answer: 1, why: 'Count the trips. The model: 100 million forward or 1 backward. The patch: 2 forward or 48,000 backward. The price of reverse mode is memory: every value from the way there must be kept for the way back, which is why training takes far more memory than using a model.',
        wrong: { 0: 'For the patch that would be a trip back for each of the 48,000 samples, when two trips forward are enough.', 2: 'The other way round: that needs 100 million trips for the model.', 3: 'The memory is a true advantage of forward mode, but 100 million trips cost a good deal more than memory.' } },
    },
  ],
  outro: 'Slopes multiply along a road and add up where roads meet. Backpropagation is those two rules and a tidy order.',
};

const sums = {
  id: 'sums', title: 'adding up slivers', minutes: 24, bench: 'python', lang: 'python',
  blurb: 'integrals as sums, running totals, phase, and areas that are chances',
  steps: [
    {
      bench: 'play', fig: play('bars'),
      say: `<p>What is the area under a curve? Fill it with bars and add them up. Thinner bars, better fit. The value the sum settles
        to is the <b>integral</b>:</p>
        ${eq('∫<sub>a</sub><sup>b</sup> f(x) dx', '“the integral from a to b of f of x, d x”')}
        <p>The sign ∫ is a stretched S, for sum. f(x) is the height of a bar and dx is its width. Whenever you see an integral,
        read “add up slivers”.</p>`,
      task: 'Use enough bars to come within 0.01 of the true area, 2.',
      check: v => v.off < 0.01 ? true : `Still ${v.off.toFixed(3)} off.`,
      hints: ['Double the bars and the error goes down by four.', '10 bars are enough.'],
      solution: { bars: 12 },
    },
    {
      say: `<p>In code: cut [a, b] into n pieces, take the height in the <b>middle</b> of each, multiply by the width, add up.</p>
        <p>An example to use it on: the energy of a sound is the integral of its square. And an integral over a wave that goes as
        much below zero as above it is 0, which is why nobody measures loudness without the square.</p>`,
      task: 'Write <code>area(f, a, b, n)</code>.',
      code: S`import math

def area(f, a, b, n=1000):
    return 0

def tone(t):
    return math.sin(2 * math.pi * 3 * t)

print("plain  :", area(tone, 0, 1))
print("squared:", area(lambda t: tone(t) ** 2, 0, 1))
`,
      ...ask([['area(math.sin, 0, math.pi)', 2, '', 1e-5], ['area(lambda x: x, 0, 4, 1)', 8, 'With a single bar, take the height in the middle: 2, times the width 4.'], ['area(lambda x: 1 / x, 1, math.e)', 1, 'Does it start at a?', 1e-5], ['area(lambda t: tone(t) ** 2, 0, 1)', 0.5, '', 1e-5], ['area(lambda x: x, 1, 0)', -0.5, 'From right to left the width is negative, and so is the area.']]),
      hints: ['<code>w = (b - a) / n</code>', 'The middle of piece k: <code>a + (k + 0.5) * w</code>', '<code>sum(f(a + (k + 0.5) * w) for k in range(n)) * w</code>'],
      solution: S`import math

def area(f, a, b, n=1000):
    w = (b - a) / n
    return sum(f(a + (k + 0.5) * w) for k in range(n)) * w

def tone(t):
    return math.sin(2 * math.pi * 3 * t)

print("plain  :", area(tone, 0, 1))
print("squared:", area(lambda t: tone(t) ** 2, 0, 1))
`,
    },
    {
      say: `<p>Slopes and areas undo each other. Drive with a known speed at each moment, add up speed × time, and you have the
        distance. Take the slope of the distance and you have the speed back.</p>
        ${eq('∫<sub>a</sub><sup>b</sup> F′(x) dx = F(b) − F(a)', 'all the small changes add up to the whole change')}
        <p>That is the <b>fundamental theorem of calculus</b>. In samples it is nearly trivial: a <b>running sum</b> and a
        <b>difference</b> cancel. It also lets you find areas by rule: which function has the slope sin x? −cos x does. So the
        area from 0 to π is −cos π + cos 0 = 2.</p>`,
      task: 'Write <code>running(xs, dt)</code> (each place holds the sum up to and including it, times dt) and <code>changes(ys, dt)</code>, which undoes it. Before the first sample everything was 0.',
      code: S`import show

def running(xs, dt):
    ...

def changes(ys, dt):
    ...

speed = [0, 1, 2, 3, 3, 3, 2, 1, 0, -1, -1]
where = running(speed, 0.5)
if where:
    show.lines({"speed": speed, "where": where})
    print(changes(where, 0.5))
`,
      ...ask([['running([1, 2, 3], 1)', [1, 3, 6]], ['running([1, 1, 1, 1], 0.25)', [0.25, 0.5, 0.75, 1]], ['changes([1, 3, 6], 1)', [1, 2, 3], 'The first one is measured from 0.'], ['changes(running([4, -2, 0.5], 0.1), 0.1)', [4, -2, 0.5]]]),
      hints: ['Keep a <code>total</code>; add <code>x * dt</code>; append it.', '<code>changes</code>: remember the previous value, starting with 0, and append <code>(y - before) / dt</code>.'],
      solution: S`import show

def running(xs, dt):
    total, out = 0, []
    for x in xs:
        total += x * dt
        out.append(total)
    return out

def changes(ys, dt):
    before, out = 0, []
    for y in ys:
        out.append((y - before) / dt)
        before = y
    return out

speed = [0, 1, 2, 3, 3, 3, 2, 1, 0, -1, -1]
where = running(speed, 0.5)
if where:
    show.lines({"speed": speed, "where": where})
    print(changes(where, 0.5))
`,
    },
    {
      say: `<p>A bug that every maker of synths writes once. A glide should go from 100 Hz to 200 Hz in one second and stay there. The
        code puts the moving frequency straight into the sine formula. It ends up at <b>300</b> Hz just before the second is
        over.</p>
        <p>You know enough to see why. The pitch is the slope of the phase, and the slope of f(t) · t is f(t) + f′(t) · t, by the
        product rule. The second term wasn't invited.</p>
        <p>Phase is the <b>integral</b> of frequency. So add it up sample by sample.</p>`,
      task: 'Repair <code>glide</code>: keep a running phase, in turns, and add f / RATE for each sample.',
      code: S`import math
import show

RATE = 4000

def freq(t):
    return 100 + 100 * min(t, 1)

def glide(n):
    out = []
    for i in range(n):
        t = i / RATE
        out.append(math.sin(2 * math.pi * freq(t) * t))
    return out

def heard(xs, a, b):
    """upward zero crossings a second, from a to b seconds"""
    part = xs[int(a * RATE):int(b * RATE)]
    ups = sum(p < 0 <= q for p, q in zip(part, part[1:]))
    return ups / (b - a)

sound = glide(6000)
print("just before 1 s:", heard(sound, 0.9, 1.0), "Hz")
print("after 1 s      :", heard(sound, 1.1, 1.4), "Hz")
`,
      ...ask([['heard(glide(6000), 0.9, 1.0)', v => v >= 180 && v <= 205 || `Just before 1 s I count ${v} waves a second, and it should be about 195.`], ['heard(glide(6000), 0.0, 0.2)', v => v >= 95 && v <= 121 || `At the start I count ${v} waves a second, and it should be about 110.`], ['heard(glide(6000), 1.1, 1.4)', v => v >= 193 && v <= 207 || `After the glide I count ${v}, and it should stay at 200.`], ['len(glide(100))', 100]]),
      hints: ['Before the loop: <code>phase = 0.0</code>', 'In the loop: <code>out.append(math.sin(2 * math.pi * phase))</code>, then <code>phase += freq(t) / RATE</code>.'],
      solution: S`import math
import show

RATE = 4000

def freq(t):
    return 100 + 100 * min(t, 1)

def glide(n):
    out, phase = [], 0.0
    for i in range(n):
        out.append(math.sin(2 * math.pi * phase))
        phase += freq(i / RATE) / RATE
    return out

def heard(xs, a, b):
    """upward zero crossings a second, from a to b seconds"""
    part = xs[int(a * RATE):int(b * RATE)]
    ups = sum(p < 0 <= q for p, q in zip(part, part[1:]))
    return ups / (b - a)

sound = glide(6000)
print("just before 1 s:", heard(sound, 0.9, 1.0), "Hz")
print("after 1 s      :", heard(sound, 1.1, 1.4), "Hz")
`,
    },
    {
      say: `<p>The next chapter needs one area above all: that under the <b>bell curve</b>.</p>
        ${eq('p(x) = 1/(σ√(2π)) · e<sup>−(x − μ)² / 2σ²</sup>', 'middle μ, spread σ. The factor in front makes the whole area 1')}
        <p>It is a <b>density</b>. The height at one point is no chance at all; a chance is an <i>area</i>, from here to there. (A
        narrow bell is higher than 1, and nothing is wrong with that.) No rule gives this area in ordinary functions, so
        everyone adds up slivers, or looks it up.</p>`,
      task: 'Write <code>bell(x, mu, sigma)</code>, then <code>within(k)</code>: the chance to land within k spreads of the middle.',
      code: S`import math

def area(f, a, b, n=2000):
    w = (b - a) / n
    return sum(f(a + (k + 0.5) * w) for k in range(n)) * w

def bell(x, mu=0, sigma=1):
    return math.exp(-(x - mu) ** 2)

def within(k):
    return 0

for k in (1, 2, 3):
    print(k, round(within(k), 4))
`,
      ...ask([['bell(0)', 0.39894228, 'Check the factor in front.'], ['bell(5, 3, 2)', 0.12098536, 'The square is divided by 2σ², and the factor has σ in it too.'], ['area(lambda x: bell(x, 10, 0.1), 9, 11)', 1, 'The whole area should be 1, whatever σ is.'], ['within(1)', 0.6826895, '', 1e-5], ['within(2)', 0.9544997, '', 1e-5], ['within(1.96)', 0.9500042, '', 1e-5]]),
      hints: ['<code>math.exp(-((x - mu) / sigma) ** 2 / 2) / (sigma * math.sqrt(2 * math.pi))</code>', '<code>area(bell, -k, k)</code>'],
      solution: S`import math

def area(f, a, b, n=2000):
    w = (b - a) / n
    return sum(f(a + (k + 0.5) * w) for k in range(n)) * w

def bell(x, mu=0, sigma=1):
    z = (x - mu) / sigma
    return math.exp(-z * z / 2) / (sigma * math.sqrt(2 * math.pi))

def within(k):
    return area(bell, -k, k)

for k in (1, 2, 3):
    print(k, round(within(k), 4))
`,
    },
    {
      fig: { kind: 'table', title: 'points for a grid with 10 in each direction', columns: ['dimensions', 'points'], rows: [[1, '10'], [2, '100'], [3, '1,000'], [6, '1,000,000'], [20, '100,000,000,000,000,000,000']] },
      say: `<p>Bars on a line become columns on a floor, then blocks in a room. Each dimension multiplies the number of slivers.
        That is the <b>curse of dimensionality</b>.</p>
        <p>The way out is chance. Throw N random points, average the height of f there, and multiply by the size of the region:
        <b>Monte Carlo</b>. Its error shrinks like 1/√N, in any number of dimensions.</p>`,
      quiz: { q: 'You need two integrals: a smooth function of one variable to eight digits, and an average over 20 uncertain inputs to about 1%. How?', options: [
        'Monte Carlo for both, since its error doesn’t depend on the dimension',
        'Bars for the first, Monte Carlo for the second',
        'Bars for both, with fewer per direction for the second',
        'Monte Carlo for the first, bars for the second'],
        answer: 1, why: 'In one dimension halving the width divides the error by four, and eight digits are cheap. Monte Carlo would need something like 10¹⁶ points for that. In 20 dimensions a grid is hopeless, while ten thousand random points give about 1%.',
        wrong: { 0: '1/√N is slow: every further digit costs a hundred times as many points. In one dimension bars are far better.', 2: 'Even 3 points in each of 20 directions make 3.5 billion.', 3: 'This picks the weak side of both.' } },
    },
  ],
  outro: 'An integral is a sum with thin slices. Frequency adds up to phase, speed to distance, and density to chance.',
};

const curves = (() => { const n = range(0, 60, 60), pick = (r, k = 1) => walk(r, 60, -4).map(x => Math.min(20, x * x * k)); return { kind: 'plot', title: 'four loss curves', xr: [0, 60], yr: [0, 20], h: 260, xlabel: 'step', series: [{ name: 'A', x: n, y: pick(0.004) }, { name: 'B', x: n, y: pick(0.05).map((v, i) => v + 0.4) }, { name: 'C', x: n, y: n.map(i => 3 + 1.8 * Math.abs(Math.sin(i * 1.7)) + 6 * Math.exp(-i / 6)) }, { name: 'D', x: n, y: n.map(i => Math.min(20, 2 * Math.exp(i / 14))) }] }; })();

const downhill = {
  id: 'downhill', title: 'walking downhill', minutes: 32, bench: 'python', lang: 'python',
  blurb: 'gradient descent, learning rates, long valleys, momentum, Adam and saddles',
  steps: [
    {
      bench: 'play', fig: play('walk'),
      say: `<p>The gradient points uphill. To get lower, step the other way:</p>
        ${eq('x ← x − r · f′(x)', '<b>gradient descent</b>; r is the <b>learning rate</b>')}
        <p>That is all of it. Nearly every model you've heard of was trained by this line, repeated millions of times, with
        refinements you'll write in this lesson.</p>
        <p>The rate is the delicate part. Try the whole range: very small, comfortable, 0.5, and past 1.</p>`,
      task: 'Find a rate that lands within 0.01 of the bottom after 20 steps.',
      check: v => Math.abs(v.end) < 0.01 ? true : v.rate < 0.5 ? 'Right direction, but it creeps. Take larger steps.' : 'It leaps over the bottom to the other side, each time nearly as far or farther. Take smaller steps.',
      hints: ['Anything from about 0.13 to 0.87 works.', 'At 0.5 it lands in one step, because this bowl is a perfect x². Real ones don’t oblige.'],
      solution: { rate: 0.3 },
    },
    {
      say: `<p>Now in any number of dimensions, on real work. A line should go through some points; its two knobs are offset and
        slope, and the loss is the mean squared error. You could solve this exactly (you did). Going downhill also works when
        no exact way exists.</p>
        <p>The gradient of the loss, by the chain rule, with e = offset + slope·x − y for each point:</p>
        ${eq('∂L/∂offset = 2 · mean(e), ∂L/∂slope = 2 · mean(e x)')}`,
      task: 'Write <code>descend(grad, p, rate, steps)</code> for any gradient, and finish <code>grad</code>.',
      code: S`import show

xs = [0, 1, 2, 3, 4]
ys = [1.1, 2.9, 5.2, 7.1, 8.8]

def grad(p):
    offset, slope = p
    e = [offset + slope * x - y for x, y in zip(xs, ys)]
    return [0, 0]

def descend(grad, p, rate, steps):
    return p

p = descend(grad, [0.0, 0.0], 0.05, 2000)
print(p)
show.lines({"points": ys, "line": [p[0] + p[1] * x for x in xs]},
           x=xs, how={"points": "dots", "line": "line"})
`,
      ...ask([['grad([0.0, 0.0])', [-10.04, -27.92], 'Twice the mean of e, and twice the mean of e·x.'], ['descend(lambda p: [2 * p[0]], [4.0], 0.25, 3)', [0.5], 'Three steps: 4, 2, 1, 0.5.'], ['descend(grad, [0.0, 0.0], 0.05, 2000)', [1.1, 1.96], 'It should end where least squares ends.', 1e-5], ['(lambda q: (descend(grad, q, 0.05, 5), q)[1])([0.0, 0.0])', [0, 0], 'Don’t change the list that was handed in.']]),
      hints: ['<code>n = len(xs)</code>, <code>2 * sum(e) / n</code>, <code>2 * sum(a * x for a, x in zip(e, xs)) / n</code>', 'In the loop: <code>g = grad(p)</code>, then <code>p = [x - rate * d for x, d in zip(p, g)]</code>, a new list.'],
      solution: S`import show

xs = [0, 1, 2, 3, 4]
ys = [1.1, 2.9, 5.2, 7.1, 8.8]

def grad(p):
    offset, slope = p
    e = [offset + slope * x - y for x, y in zip(xs, ys)]
    n = len(xs)
    return [2 * sum(e) / n,
            2 * sum(a * x for a, x in zip(e, xs)) / n]

def descend(grad, p, rate, steps):
    for _ in range(steps):
        g = grad(p)
        p = [x - rate * d for x, d in zip(p, g)]
    return p

p = descend(grad, [0.0, 0.0], 0.05, 2000)
print(p)
show.lines({"points": ys, "line": [p[0] + p[1] * x for x in xs]},
           x=xs, how={"points": "dots", "line": "line"})
`,
    },
    {
      say: `<p>Why did that need two thousand steps? Because the valley is long and narrow: steep across, nearly flat along. The steep
        direction limits the rate, and the flat one then creeps.</p>
        <p>The curvature is held in the <b>Hessian</b> H, the matrix of second derivatives. Along each of its eigenvectors the
        walk multiplies the distance by (1 − rate · λ) each step. So the walk stays stable only if</p>
        ${eq('rate &lt; 2 / λ<sub>max</sub>')}
        <p>and the number of steps grows with λ<sub>max</sub> / λ<sub>min</sub>, the condition number again. For a mean squared
        error, H = 2XᵀX / n. So you can change the valley by changing the data: centre and scale the columns.</p>`,
      task: 'Write <code>limit(X)</code>, the largest safe rate, and <code>tidy(X)</code>, which centres and scales every column except the first (all ones).',
      code: S`import numpy as np

def hessian(X):
    return 2 * X.T @ X / len(X)

def limit(X):
    return 1.0

def tidy(X):
    return X

def steps_needed(X, y):
    p, rate = np.zeros(X.shape[1]), 0.9 * limit(X)
    best = np.linalg.lstsq(X, y, rcond=None)[0]
    for k in range(1, 30001):
        p = p - rate * 2 * X.T @ (X @ p - y) / len(X)
        if not np.isfinite(p).all(): return "ran away"
        if np.abs(X @ (p - best)).max() < 0.01: return k
    return "over 30000"

temp = np.arange(18.0, 28.0)
X = np.column_stack([np.ones(10), temp])
y = 32 - 1.8 * (temp - 1)
print("as it is:", steps_needed(X, y))
print("tidied  :", steps_needed(tidy(X), y))
`,
      ...ask([['limit(np.array([[1.0, 0], [0, 2]]))', 0.5, 'H is [[1, 0], [0, 4]]: the largest eigenvalue is 4.'], ['limit(X)', v => near(v, 2 / 1035.05, 0.001) || `limit(X) gave ${v}, and it should be close to 0.00193.`], ['tidy(X).mean(axis=0)', [1, 0], 'Leave the column of ones alone and centre the other.'], ['tidy(X).std(axis=0)', [0, 1]], ['steps_needed(tidy(X), y)', v => typeof v === 'number' && v < 100 || `On the tidied data it took: ${v}. It should take well under a hundred steps.`]], { need: ['numpy'] }),
      hints: ['<code>2 / np.linalg.eigvalsh(hessian(X)).max()</code>', '<code>Z = X.copy()</code>, <code>rest = X[:, 1:]</code>, <code>Z[:, 1:] = (rest - rest.mean(axis=0)) / rest.std(axis=0)</code>'],
      solution: S`import numpy as np

def hessian(X):
    return 2 * X.T @ X / len(X)

def limit(X):
    return 2 / np.linalg.eigvalsh(hessian(X)).max()

def tidy(X):
    Z, rest = X.copy(), X[:, 1:]
    Z[:, 1:] = (rest - rest.mean(axis=0)) / rest.std(axis=0)
    return Z

def steps_needed(X, y):
    p, rate = np.zeros(X.shape[1]), 0.9 * limit(X)
    best = np.linalg.lstsq(X, y, rcond=None)[0]
    for k in range(1, 30001):
        p = p - rate * 2 * X.T @ (X @ p - y) / len(X)
        if not np.isfinite(p).all(): return "ran away"
        if np.abs(X @ (p - best)).max() < 0.01: return k
    return "over 30000"

temp = np.arange(18.0, 28.0)
X = np.column_stack([np.ones(10), temp])
y = 32 - 1.8 * (temp - 1)
print("as it is:", steps_needed(X, y))
print("tidied  :", steps_needed(tidy(X), y))
`,
    },
    {
      say: `<p>In a deep network you can't tidy every valley beforehand. A walker with weight copes better. Let a heavy ball roll:
        across the valley its pushes cancel, along the valley they add up. That is <b>momentum</b>.</p>
        ${eq('v ← βv + g, p ← p − r v', 'v is the speed that builds up; β ≈ 0.9 is how much of it survives a step')}
        <p>In a steady slope v grows to g / (1 − β), so with β = 0.9 the ball ends up ten times as fast as the plain walker.</p>`,
      task: 'Write the two lines of <code>momentum</code>, and compare the paths.',
      code: S`import show

def grad(p):                    # a valley: 1 along, 30 across
    return [p[0], 30 * p[1]]

def momentum(grad, p, rate, steps, beta=0.9):
    path, v = [p], [0.0] * len(p)
    for _ in range(steps):
        g = grad(p)
        # the speed, then the place
        path.append(p)
    return path

def plain(steps):
    return momentum(grad, [-4.0, 1.0], 0.03, steps, 0)
def heavy(steps): return momentum(grad, [-4.0, 1.0], 0.03, steps)

show.lines({n: ([q[0] for q in w], [q[1] for q in w])
            for n, w in (("plain", plain(60)),
                         ("heavy", heavy(60)))})
print("plain ends at", plain(150)[-1])
print("heavy ends at", heavy(150)[-1])
`,
      ...ask([['momentum(lambda p: [1.0], [0.0], 1.0, 3, 0.5)', [[0], [-1], [-2.5], [-4.25]], 'The speed goes 1, 1.5, 1.75 under a steady push of 1.'], ['plain(1)[-1]', [-3.88, 0.1]], ['max(abs(x) for x in heavy(150)[-1]) < 0.01', true, 'After 150 steps the heavy ball should be at the bottom.'], ['abs(plain(150)[-1][0]) > 0.03', true, 'With β = 0 this should be the plain walk.']]),
      hints: ['<code>v = [beta * s + d for s, d in zip(v, g)]</code>', '<code>p = [x - rate * s for x, s in zip(p, v)]</code>'],
      solution: S`import show

def grad(p):                    # a valley: 1 along, 30 across
    return [p[0], 30 * p[1]]

def momentum(grad, p, rate, steps, beta=0.9):
    path, v = [p], [0.0] * len(p)
    for _ in range(steps):
        g = grad(p)
        v = [beta * s + d for s, d in zip(v, g)]
        p = [x - rate * s for x, s in zip(p, v)]
        path.append(p)
    return path

def plain(steps):
    return momentum(grad, [-4.0, 1.0], 0.03, steps, 0)
def heavy(steps): return momentum(grad, [-4.0, 1.0], 0.03, steps)

show.lines({n: ([q[0] for q in w], [q[1] for q in w])
            for n, w in (("plain", plain(60)),
                         ("heavy", heavy(60)))})
print("plain ends at", plain(150)[-1])
print("heavy ends at", heavy(150)[-1])
`,
    },
    {
      say: `<p><b>Adam</b> adds one idea: a rate of its own for each knob. It keeps a running average of the slope, m, and one of
        the squared slope, s, and steps by m / √s. A knob with huge slopes and one with tiny slopes then move at about the same
        pace.</p>
        ${eq('m ← b₁m + (1 − b₁)g, s ← b₂s + (1 − b₂)g²', 'usually b₁ = 0.9 and b₂ = 0.999')}
        <p>Both averages start at 0, so at first they are far too small, and not equally so. The version below forgets this: its
        first step is about three times too long. The cure is to divide by how much of the average is filled so far, at step
        t = 1, 2, 3…:</p>
        ${eq('m̂ = m / (1 − b₁<sup>t</sup>), ŝ = s / (1 − b₂<sup>t</sup>), p ← p − r · m̂ / (√ŝ + ε)')}`,
      task: 'Put in the <b>bias correction</b>. The very first step should then be exactly as long as the rate, for every knob.',
      code: S`import math

def adam(grad, p, rate, steps, b1=0.9, b2=0.999, eps=1e-8):
    m, s = [0.0] * len(p), [0.0] * len(p)
    for t in range(1, steps + 1):
        g = grad(p)
        m = [b1 * a + (1 - b1) * d for a, d in zip(m, g)]
        s = [b2 * a + (1 - b2) * d * d for a, d in zip(s, g)]
        p = [x - rate * a / (math.sqrt(b) + eps)
             for x, a, b in zip(p, m, s)]
    return p

def grad(p):                    # slopes of very unlike size
    return [0.001 * p[0], 1000 * p[1]]

print("one step :", adam(grad, [1.0, 1.0], 0.1, 1))
print("500 steps:", adam(grad, [1.0, 1.0], 0.02, 500))
`,
      ...ask([['adam(grad, [1.0, 1.0], 0.1, 1)', [0.9, 0.9], 'At t = 1 the corrected m is g itself and the corrected √s is |g|.', 1e-4], ['adam(lambda p: [3.0], [0.0], 0.1, 10)', [-1], 'Under a steady slope each step should be as long as the rate.', 1e-5], ['adam(lambda p: [2 * p[0]], [1.0], 0.1, 2)', [0.80025], 'Is t the number of the step, starting at 1?', 1e-3]]),
      hints: ['<code>c1 = 1 - b1 ** t</code> and <code>c2 = 1 - b2 ** t</code>', 'Use <code>a / c1</code> and <code>math.sqrt(b / c2)</code> in the step, but keep m and s themselves uncorrected.'],
      solution: S`import math

def adam(grad, p, rate, steps, b1=0.9, b2=0.999, eps=1e-8):
    m, s = [0.0] * len(p), [0.0] * len(p)
    for t in range(1, steps + 1):
        g = grad(p)
        m = [b1 * a + (1 - b1) * d for a, d in zip(m, g)]
        s = [b2 * a + (1 - b2) * d * d for a, d in zip(s, g)]
        c1, c2 = 1 - b1 ** t, 1 - b2 ** t
        p = [x - rate * (a / c1) / (math.sqrt(b / c2) + eps)
             for x, a, b in zip(p, m, s)]
    return p

def grad(p):                    # slopes of very unlike size
    return [0.001 * p[0], 1000 * p[1]]

print("one step :", adam(grad, [1.0, 1.0], 0.1, 1))
print("500 steps:", adam(grad, [1.0, 1.0], 0.02, 500))
`,
    },
    {
      say: `<p>A gradient of zero means flat, not finished. The Hessian says which kind of flat. All eigenvalues positive: a valley, up
        in every direction. All negative: a peak. Some of each: a <b>saddle</b>, up one way and down another, like a mountain
        pass.</p>
        <p>If H is nowhere negative on the whole landscape, the landscape is <b>convex</b>: one bowl, and any bottom is
        <i>the</i> bottom. Least squares is convex. Neural networks are not, and in millions of dimensions most flat spots are
        saddles, since every single direction would have to bend upwards to make a valley.</p>`,
      task: 'Write <code>hessian(f, p)</code> by nudging and <code>kind(f, p)</code>: <code>"valley"</code>, <code>"peak"</code>, <code>"saddle"</code>, or <code>"unsure"</code> when an eigenvalue is within 1e-3 of 0.',
      code: S`import numpy as np

def hessian(f, p, h=1e-3):
    n, H = len(p), np.zeros((len(p), len(p)))
    p = np.array(p, dtype=float)
    for i in range(n):
        for j in range(n):
            a, b = np.zeros(n), np.zeros(n)
            a[i] = h
            b[j] = h
            # slope in direction j, of the slope in direction i
            H[i, j] = 0
    return H

def kind(f, p):
    return "valley"

print(kind(lambda p: p[0] ** 2 - p[1] ** 2, [0, 0]))
print(kind(lambda p: p[0] ** 2 + 3 * p[0] * p[1] + p[1] ** 2,
           [0, 0]))
`,
      ...ask([['hessian(lambda p: p[0] ** 2 * p[1], [1, 2])', [[4, 2], [2, 0]], 'Four corners: f(p+a+b) − f(p+a−b) − f(p−a+b) + f(p−a−b), over 4h².', 1e-5], ['kind(lambda p: p[0] ** 2 + p[1] ** 2, [0, 0])', 'valley'], ['kind(lambda p: -p[0] ** 2 - 2 * p[1] ** 2, [0, 0])', 'peak'], ['kind(lambda p: p[0] ** 2 + 3 * p[0] * p[1] + p[1] ** 2, [0, 0])', 'saddle', 'Both squares are positive, and yet along [1, −1] it goes down. Only the eigenvalues show it.'], ['kind(lambda p: p[0] ** 2 + p[1] ** 4, [0, 0])', 'unsure', 'Too flat for second derivatives to say.']], { need: ['numpy'] }),
      hints: ['<code>H[i, j] = (f(p+a+b) - f(p+a-b) - f(p-a+b) + f(p-a-b)) / (4 * h * h)</code>', '<code>v = np.linalg.eigvalsh(hessian(f, p))</code>', 'First <code>(np.abs(v) &lt; 1e-3).any()</code>, then <code>(v &gt; 0).all()</code> and <code>(v &lt; 0).all()</code>.'],
      solution: S`import numpy as np

def hessian(f, p, h=1e-3):
    n, H = len(p), np.zeros((len(p), len(p)))
    p = np.array(p, dtype=float)
    for i in range(n):
        for j in range(n):
            a, b = np.zeros(n), np.zeros(n)
            a[i] = h
            b[j] = h
            s = f(p + a + b) - f(p + a - b)
            s += f(p - a - b) - f(p - a + b)
            H[i, j] = s / (4 * h * h)
    return H

def kind(f, p):
    v = np.linalg.eigvalsh(hessian(f, p))
    if (np.abs(v) < 1e-3).any():
        return "unsure"
    if (v > 0).all():
        return "valley"
    return "peak" if (v < 0).all() else "saddle"

print(kind(lambda p: p[0] ** 2 - p[1] ** 2, [0, 0]))
print(kind(lambda p: p[0] ** 2 + 3 * p[0] * p[1] + p[1] ** 2,
           [0, 0]))
`,
    },
    {
      fig: curves,
      say: `<p>In practice each step uses a small random handful of the data, a <b>minibatch</b>, so the gradient is a noisy
        estimate: <b>stochastic</b> gradient descent. The first thing you look at in any training run is this picture.</p>`,
      quiz: { q: 'Curve C drops fast, then rattles about at a level that B gets well below. What would you try first?', options: [
        'Train ten times as long',
        'Lower the learning rate, or let it shrink as training goes on',
        'Raise the learning rate, since it seems stuck',
        'A larger model, since this one has reached its limit'],
        answer: 1, why: 'Quick progress and then restless hovering is what steps that are too long for the last part look like: they leap about over the bottom. Hence schedules, which start fast and end slow. A larger batch calms the noise as well.',
        wrong: { 0: 'At this rate it keeps leaping over the same bottom.', 2: 'That is for curve A, which creeps. With C it would rattle more, and end up like D, which runs away.', 3: 'B, the same task, gets lower. The limit here is the way of walking.' } },
    },
  ],
  outro: 'Creeping, rattling, running away: the learning rate has a sound of its own. Shape the valley first, then choose the walker.',
};

export default [slope, chain, sums, downhill];
