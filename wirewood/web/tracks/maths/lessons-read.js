// Chapter 1, lesson 1: functions, powers, logs, sums and radians: reading the signs.
import { S, ask, eq, near } from './lib.js';
import { play } from './figs.js';

export default [{
  id: 'read', title: 'reading the signs', minutes: 22, bench: 'python', lang: 'python',
  chapter: 'arrows and grids', chapterNote: 'reading maths aloud, then vectors and matrices as things you can drag',
  blurb: 'functions, powers, logs, sums and radians: the marks on the page, said aloud',
  steps: [
    {
      bench: 'play', fig: play('line'),
      say: `<p>Maths on paper looks like a closed door. Most of it is shorthand for things you already do in code, so this
        first lesson is only about reading it aloud.</p>
        <p>A <b>function</b> is a box: a number goes in, a number comes out. You'd write
        <code>def f(x): return 2 * x</code>. Paper writes:</p>
        ${eq('f(x) = 2x', '“f of x is two x”. Two things written side by side are multiplied.')}
        <p>The most used function of all is the straight line:</p>
        ${eq('y = ax + b', '“y is a times x, plus b”')}
        <p><code>a</code> is the <b>slope</b>: how much y rises when x goes one to the right. <code>b</code> is the
        <b>offset</b>: where the line crosses x = 0. A gain knob and a DC offset, if you like.</p>`,
      task: 'Move the two sliders until your line lies on the dashed one.',
      check: v => near(v.a, -0.5, 0.06) && near(v.b, 2, 0.11) ? true : 'The dashed line falls as you go right, so its slope is below zero. It crosses the middle at 2.',
      hints: ['It crosses x = 0 at height 2: that is b.', 'From x = 0 to x = 4 it falls from 2 to 0: 2 down over 4 across.'],
      solution: { a: -0.5, b: 2 },
    },
    {
      say: `<p>A small raised number is a <b>power</b>: 2<sup>3</sup> is 2·2·2, said “two to the three”. The dot is
        “times”. In Python it is <code>2 ** 3</code>.</p>
        <p>A few rules are worth having in your fingers, and all of them follow from counting the twos:</p>
        <ul><li>2<sup>3</sup> · 2<sup>4</sup> = 2<sup>7</sup>: multiplying adds the powers</li>
        <li>2<sup>0</sup> = 1 and 2<sup>−1</sup> = 1/2: going down a power divides</li>
        <li>2<sup>1/2</sup> = √2: half a power, used twice, makes a whole one</li>
        <li>(2<sup>3</sup>)<sup>2</sup> = 2<sup>6</sup>: a power of a power multiplies</li></ul>
        <p>So there is nothing strange about 2<sup>7/12</sup>. An octave doubles the frequency; one semitone is a
        twelfth of an octave; seven of them multiply the frequency by 2<sup>7/12</sup>.</p>`,
      task: 'Write <code>freq(n)</code>: the frequency of the note <code>n</code> semitones above A at 440 Hz. Below A, n is negative.',
      code: S`import show

def freq(n):
    return 440 + n          # adds hertz: not what a semitone does

notes = list(range(-12, 13))
show.plot(notes, [freq(n) for n in notes],
          title="semitones from A, and their frequency")
print(freq(7))
`,
      ...ask([['freq(0)', 440], ['freq(12)', 880, 'Twelve semitones up must double it.'], ['freq(-12)', 220], ['freq(7)', 659.2551138, 'Multiply 440 by 2 to the power n/12.']]),
      hints: ['One semitone multiplies by 2 ** (1/12).', 'n of them: 440 * 2 ** (n / 12)'],
      solution: S`import show

def freq(n):
    return 440 * 2 ** (n / 12)

notes = list(range(-12, 13))
show.plot(notes, [freq(n) for n in notes],
          title="semitones from A, and their frequency")
print(freq(7))
`,
    },
    {
      say: `<p>A <b>logarithm</b> asks the question backwards. 2<sup>3</sup> = 8, so:</p>
        ${eq('log₂ 8 = 3', '“log base two of eight is three”: which power of 2 gives 8?')}
        <p>Because multiplying adds powers, a log turns multiplying into adding:
        <code>log(ab) = log a + log b</code>. That one line is why your ear has decibels and octaves, and why every
        language model adds up logs instead of multiplying chances.</p>
        <p>Three bases turn up. <b>log₂</b> counts doublings (octaves, bits). <b>log₁₀</b> counts zeros (decibels). And
        <b>ln</b>, the “natural” log, has the base e ≈ 2.718, a number that makes slopes come out clean, as you'll see in
        the second chapter. In Python: <code>math.log2</code>, <code>math.log10</code> and <code>math.log</code> (that
        last one is ln, and on paper in machine learning a plain “log” means ln too).</p>
        <p>The level of a sound with amplitude r, compared with amplitude 1, is 20·log₁₀ r decibels.</p>`,
      task: 'Write <code>octaves(a, b)</code>, how many octaves from a hertz up to b hertz, and <code>decibels(r)</code>.',
      code: S`import math

def octaves(a, b):
    ...

def decibels(r):
    ...

print("20 Hz to 20 kHz:", octaves(20, 20000), "octaves")
print("half the amplitude:", decibels(0.5), "dB")
`,
      ...ask([['octaves(110, 880)', 3, '880 is 8 times 110, and 8 is 2 to the 3.'], ['octaves(440, 220)', -1, 'Going down should be negative.'], ['octaves(20, 20000)', 9.96578428], ['decibels(1)', 0], ['decibels(0.5)', -6.02059991, 'It is 20 times the log base ten.'], ['decibels(10)', 20]]),
      hints: ['How many doublings is the ratio b / a?', '<code>return math.log2(b / a)</code>', '<code>return 20 * math.log10(r)</code>'],
      solution: S`import math

def octaves(a, b):
    return math.log2(b / a)

def decibels(r):
    return 20 * math.log10(r)

print("20 Hz to 20 kHz:", octaves(20, 20000), "octaves")
print("half the amplitude:", decibels(0.5), "dB")
`,
    },
    {
      say: `<p>The big Greek S is a <b>loop that adds</b>. It is called sigma, for sum.</p>
        ${eq('Σ<sub>i=1..N</sub> x<sub>i</sub>', '“the sum of x i, for i from one to N”')}
        <p><code>x<sub>i</sub></code> is just <code>x[i]</code>. Paper counts from 1 and Python from 0, which changes the
        labels and nothing else. In code it is <code>total = 0</code>, a loop, <code>total += x</code>; or shorter,
        <code>sum(x for x in xs)</code>.</p>
        <p>Here is a formula from every audio meter, the <b>root mean square</b>:</p>
        ${eq('rms = √( (1/N) Σ x<sub>i</sub>² )', '“the root of the mean of the squares”')}
        <p>Read it from the inside out: square each sample, add them up, divide by how many there are, take the
        root. The inside happens first, so the name is said backwards.</p>`,
      task: 'Write <code>rms(xs)</code> from the formula.',
      code: S`import math

def rms(xs):
    total = 0
    for x in xs:
        total += x              # what should be added up?
    return total

print(rms([3, 4]))
print(rms([1, -1, 1, -1]))      # a square wave
`,
      ...ask([['rms([1, -1, 1, -1])', 1, 'Without the squaring, plus and minus cancel.'], ['rms([3, 4])', 3.53553391, 'Squares: 9 and 16. Mean: 12.5. Then the root.'], ['rms([0.5] * 100)', 0.5]]),
      hints: ['Inside the loop: <code>total += x * x</code>', 'At the end: <code>math.sqrt(total / len(xs))</code>'],
      solution: S`import math

def rms(xs):
    total = 0
    for x in xs:
        total += x * x
    return math.sqrt(total / len(xs))

print(rms([3, 4]))
print(rms([1, -1, 1, -1]))      # a square wave
`,
    },
    {
      bench: 'play', fig: play('circle'),
      say: `<p>Degrees cut a circle into 360 because somebody liked the number. Maths measures an angle by <b>walking</b>:
        take a circle of radius 1, walk along its edge, and the distance walked is the angle. That is a
        <b>radian</b>.</p>
        <p>All the way round a circle of radius 1 is 2π ≈ 6.283, so a full turn is 2π radians, half a turn is π and a
        quarter is π/2.</p>
        <p>While you walk, two shadows move. Your height is the <b>sine</b> of the angle and your distance to the right is
        the <b>cosine</b>. A sine wave is somebody walking round a circle at a steady pace, seen from the side.</p>`,
      task: 'Drag the point round until the orange arc is exactly as long as the radius: one radian.',
      check: v => near(v.angle, 1, 0.03) ? true : 'The arc should measure 1. Watch the orange number.',
      hints: ['The number called <b>arc</b> should read 1.0, give or take 0.03.', 'It is a little under 60 degrees.'],
      solution: { angle: 1 },
    },
    {
      say: `<p>Now you can read the most useful formula in sound:</p>
        ${eq('x[n] = sin(2π f n / R)', '“sample n is the sine of two pi, f, n, over R”')}
        <p>n / R is the time in seconds (R samples a second). Times f: how many turns so far. Times 2π: the same in
        radians, which is what <code>math.sin</code> wants. The commonest slip with angles in code is feeding it degrees:
        nothing complains, and the answers are nonsense.</p>`,
      task: 'Write <code>wave(f, rate, n)</code>: a list of the first <code>n</code> samples of a sine at f hertz.',
      code: S`import math
import show

def wave(f, rate, n):
    out = []
    for i in range(n):
        out.append(0.0)         # the formula goes here
    return out

show.plot(wave(100, 8000, 160), title="100 Hz, 20 ms of it")
`,
      ...ask([['wave(1, 8, 9)', [0, 0.70710678, 1, 0.70710678, 0, -0.70710678, -1, -0.70710678, 0], 'At one hertz and eight samples a second, sample 2 is a quarter turn: 1.'], ['len(wave(100, 8000, 160))', 160], ['max(wave(100, 8000, 160))', 1]]),
      hints: ['<code>math.pi</code> is π.', '<code>math.sin(2 * math.pi * f * i / rate)</code>'],
      solution: S`import math
import show

def wave(f, rate, n):
    out = []
    for i in range(n):
        out.append(math.sin(2 * math.pi * f * i / rate))
    return out

show.plot(wave(100, 8000, 160), title="100 Hz, 20 ms of it")
`,
    },
    {
      say: `<p>One to read by yourself. Two new letters: <b>μ</b> (mu, “mew”) nearly always means an average, and
        <b>σ</b> (small sigma) how widely things are scattered.</p>
        ${eq('σ² = (1/N) Σ (x<sub>i</sub> − μ)²')}
        <p>You'll meet a few more, and they're only names: θ (theta) for an angle or the knobs of a model, λ (lambda) for a
        stretch, ε (epsilon) for something tiny. A hat, as in ŷ, means “our guess at”. |x| is the size of x with the
        sign thrown away. ≈ is “about”, ∈ is “is one of”.</p>`,
      quiz: { q: 'What does that formula do?', options: [
        'takes the average, then squares its distance from every x',
        'measures how far each x is from the average, squares those distances, and averages them',
        'adds all the x, takes away the average, and squares the result',
        'squares every x, averages them, and takes the average away'],
        answer: 1, why: 'Inside out: x minus the average, squared, summed, divided by N. It is the average squared distance from the average, called the variance.',
        wrong: { 0: 'Close, but this describes no summing: the Σ and the 1/N say that the squared distances are averaged.', 2: 'The square sits inside the sum, on each distance separately. If you added first, the distances above and below would cancel to exactly 0.', 3: 'The brackets matter: the average is taken away from each x before the squaring. (There is a true formula near this one, with μ² at the end. You will meet it, and see it fail, in the lesson on floats.)' } },
    },
  ],
  outro: 'You can read a page of maths aloud now. Whenever a formula scares you, start at its innermost bracket and say what it does to one number.',
}];
