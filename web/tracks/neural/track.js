// neural: machine learning from one neuron to Neurosonde, in JavaScript (arrays and loops, no libraries)
// and then in C for the real-time part. The lab bench (lab.js) runs your JS with a small kit (nn.js):
// seeded random numbers, plots, sound in and out, and from lesson 3 on a dense layer you've seen built.
// The C bench is iron's: clang on the Mac, sound back as a WAV.
import { labBench } from './lab.js';
import { runLab, soundBook, layer, rng, recall as refRecall, kl as refKl, bmu as refBmu, umatrix as refU, hzToMel as refMel,
  melBands as refBands, softmax as refSoftmax } from './nn.js';
import { makeCBench } from '../iron/cbench.js';
import { numbers, goertzel, near } from '../iron/clang.js';
import { words, glossaryPanel } from './words.js';
import * as S from './code.js';

const C = String.raw;

// ---- little helpers the checks share
const ran = r => (r.ok === false ? (r.error || 'It stopped with a problem: the console says what.') : null);
const fnOf = (r, name) => (r.fns && typeof r.fns[name] === 'function' ? r.fns[name] : null);
const val = (r, name) => (r.fns ? r.fns[name] : undefined);
const last = c => c.values[c.values.length - 1];
const falls = c => c && c.values.length > 3 && Number.isFinite(last(c)) && last(c) < c.values[0];
const f3 = x => (Number.isFinite(x) ? (+x.toPrecision(3)).toString() : String(x));
/** a check that calls your functions: if one of them throws, say so kindly instead of breaking */
const safe = check => (r, ctx) => { try { return check(r, ctx); } catch (e) { return 'Your code stopped while I tried it: ' + (e && e.message || e); } };
const mseLine = (w, b) => S.DATA1.reduce((s, [x, y]) => s + (w * x + b - y) ** 2, 0) / S.DATA1.length;
const cRan = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.ok ? null : (r.error || 'It didn\'t run to the end.'));
const cSound = r => (r.samples ? null : (cRan(r) || 'No sound came back: is there a float sound(long n)?'));

export default {
  id: 'neural', name: 'neural', tagline: 'machine learning: networks that listen and learn', glyph: '∿', color: '#e7a6c8', ink: '#1c1018', order: 12, hp: 10,
  lang: 'js',
  css: 'tracks/neural/style.css',
  about: `<p>A neural network is a function with thousands of little knobs, and a way to turn the knobs by itself until
    the function does what the examples say. That's all. Your plug-in <b>Neurosonde</b> is a few of these working
    together: a VAE that squeezes every 10 ms of sound into 16 numbers, a GRU that dreams the next 16, a
    self-organising map you see as the constellation, and a Hopfield memory that picks grains.</p>
    <p>Here you build every one of those from arrays and loops, in JavaScript (no libraries, nothing hidden), and watch
    them learn: a loss curve falling, points finding their places, a map folding itself over your sounds. At the end
    a network you trained runs in C, 48000 times a second, making sound. Machine learning has its own language, so
    every word gets a plain meaning the first time; they're all collected below.</p>`,
  panel: glossaryPanel,
  benches: { lab: labBench, c: makeCBench({ lang: 'c', color: '#e7a6c8' }) },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'line', title: 'a line that learns', minutes: 14, bench: 'lab',
      blurb: 'a model, a loss, and gradient descent: watch the loss fall',
      steps: [
        {
          say: `<p>Say you measured a filter: for ten positions of its cutoff knob (0 to 1) you wrote down the cutoff you
            heard, in kHz. Each measurement is a pair <code>[knob, kHz]</code>, and the ten pairs are a list of lists:
            your <b>data</b>.</p>
            <p>A <b>model</b> is a guess at the rule behind the data. The simplest is a straight line:
            <code>kHz = w * knob + b</code>. <code>w</code> (the <b>weight</b>) is how steep it is; <code>b</code> (the
            <b>bias</b>) is where it starts. Those two numbers are the model's <b>parameters</b>: its knobs.</p>
            <p>Two new drawing words: <code>dots(data)</code> puts the points on the plane on the right, and
            <code>line(predict)</code> draws a function across them.</p>`,
          task: `Run it, then change <code>w</code> and <code>b</code> until the line runs through the dots.`,
          code: S.L1_HAND,
          check: safe(r => {
            const w = +val(r, 'w'), b = +val(r, 'b');
            if (ran(r)) return ran(r);
            if (!Number.isFinite(w) || !Number.isFinite(b)) return 'Keep the lines let w = … and let b = … .';
            const l = mseLine(w, b);
            return l < 0.02 ? true : `Not through them yet (I measure the miss at ${f3(l)}). The dots rise by about 2.5 across the plane: try a bigger w.`;
          }),
          hints: ['At knob 0 the dots are near 0.6: that\'s b.', 'From knob 0 to knob 1 they climb about 2.8: that\'s w.'],
          solution: S.L1_HAND.replace('let w = 1', 'let w = 2.8').replace('let b = 0 ', 'let b = 0.6'),
        },
        {
          say: `<p>"Through the dots" by eye is fine for ten points. A computer needs a number that says <i>how wrong</i>:
            the <b>loss</b>. Take each point, ask the line for its <b>prediction</b>, subtract what really happened (the
            <b>error</b>), square it (so misses below count as much as misses above, and big misses count a lot), and
            average. That's the <b>mean squared error</b>, the most common loss there is. 0 means perfect.</p>
            <p><code>data[i][0]</code> is the knob of point <code>i</code>, <code>data[i][1]</code> its kHz: two square
            brackets because it's a list inside a list.</p>`,
          task: `Finish <code>loss(w, b)</code>: add up <code>error * error</code> for every point and divide by how many there are.`,
          code: S.L1_LOSS_START,
          check: safe(r => {
            const f = fnOf(r, 'loss');
            if (!f) return ran(r) || 'Keep the function called loss.';
            const a = f(3, 0.5), b = f(0, 0);
            if (!Number.isFinite(a)) return 'loss gives back ' + a + ': does it end with return total / data.length?';
            if (near(a, mseLine(3, 0.5), 1e-6) && near(b, mseLine(0, 0), 1e-6)) return true;
            if (near(b, mseLine(0, 0) * S.DATA1.length, 1e-6)) return 'Close: divide the total by data.length to make it a mean.';
            return `loss(0, 0) should be ${f3(mseLine(0, 0))}; yours says ${f3(b)}. Square the error, add it to total.`;
          }),
          hints: ['Inside the loop: <code>total = total + error * error</code>', 'After the loop: <code>return total / data.length</code>'],
          solution: S.L1_LOSS,
        },
        {
          say: `<p>Now the trick that all of machine learning stands on. Nudge <code>w</code> up by a hair
            (<code>h = 0.0001</code>) and see how much the loss changes: that's the <b>gradient</b> for <code>w</code>,
            the slope of the loss. If it's positive, the loss goes up when <code>w</code> does, so move <code>w</code>
            down; if negative, move it up. Always against the slope: <b>downhill</b>.</p>
            <pre>w = w - rate * gw</pre>
            <p><code>rate</code> is the <b>learning rate</b>: how big a step downhill. Do it for both knobs, again and again.
            One pass is an <b>epoch</b>; the whole thing is <b>gradient descent</b>, and the list of losses is the
            curve you'll see in Neurosonde's lab page. <code>losses.push(x)</code> adds x to the end of a list.</p>`,
          task: `Run it: with <code>rate = 0.01</code> it crawls. Find a rate that gets the loss under 0.005 in 200 epochs.`,
          code: S.L1_DESCENT(0.01),
          check: safe(r => {
            if (ran(r)) return ran(r);
            const c = r.curves[0];
            if (!c) return 'Keep curve(losses) at the end so the loss is drawn.';
            if (!Number.isFinite(last(c))) return 'The loss flew off to infinity: that rate is too big. Smaller.';
            if (!falls(c)) return 'The loss went up, not down: is it w - rate * gw (minus)?';
            return last(c) < 0.005 ? true : `It ends at ${f3(last(c))}: still walking. A bigger rate (0.1? 0.5?).`;
          }),
          hints: ['Try 0.1, then 0.5.'],
          solution: S.L1_DESCENT(0.5),
        },
        {
          quiz: { q: 'You set <code>rate = 5</code>. What does the loss curve do?',
            options: ['falls faster than ever', 'shoots up: every step jumps over the valley and lands higher on the other side', 'stays flat'], answer: 1,
            why: 'Yes. Too big a step overshoots, further each time, and the numbers explode (you\'ll see Infinity, then NaN: "not a number"). Neurosonde guards against this with <b>gradient clipping</b> and a NaN rollback.',
            wrong: { 0: 'Try it: put 5 in and run. Steps that big overshoot the bottom.', 2: 'It moves, a lot. Try it.' } },
        },
        {
          say: `<p>Nudging works, but every nudge costs a whole extra pass over the data. With a little algebra you can
            get the exact slope in one pass. For one point, the loss is <code>(w*x + b - y)²</code>. Its slope:</p>
            <ul><li>for <code>w</code>: <code>2 * error * x</code></li><li>for <code>b</code>: <code>2 * error</code></li></ul>
            <p>Averaged over the points, that's the gradient. (Lesson 4 shows where these come from; for now trust them.)
            A function can give back two numbers at once as a list: <code>return [gw, gb]</code>.</p>`,
          task: `Finish <code>grad(w, b)</code> and run: the loss should fall just like before.`,
          code: S.L1_GRAD_START,
          check: safe(r => {
            const g = fnOf(r, 'grad');
            if (!g) return ran(r) || 'Keep the function called grad.';
            const [gw, gb] = g(1, 0);
            const n = S.DATA1.length, rw = S.DATA1.reduce((s, [x, y]) => s + 2 * (x - y) * x, 0) / n, rb = S.DATA1.reduce((s, [x, y]) => s + 2 * (x - y), 0) / n;
            if (!near(gw, rw, 1e-6)) return `grad(1, 0) should start with ${f3(rw)}; yours gives ${f3(gw)}. gw adds 2 * error * x for each point, then divides by data.length.`;
            if (!near(gb, rb, 1e-6)) return `The w part is right. The b part should be ${f3(rb)}: 2 * error, averaged.`;
            return r.curves[0] && falls(r.curves[0]) ? true : 'grad is right: keep the training loop and curve(losses) under it.';
          }),
          solution: S.L1_GRAD,
        },
        {
          say: `<p>That's machine learning, all of it in miniature. Neurosonde's VAE does exactly this with nearly 80 000 knobs
            instead of 2, a loss with four parts instead of one, and a smarter way to step (Adam). New words:</p>${words('line')}`,
        },
      ],
      outro: `A model, a loss, a gradient, a learning rate: four words and you can read any training log.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'neuron', title: 'one neuron', minutes: 14, bench: 'lab',
      blurb: 'a weighted sum and a squash: activations, and a neuron that tells kicks from hats',
      steps: [
        {
          say: `<p>A <b>neuron</b> is the line from lesson 1 with more inputs and a bend at the end:</p>
            <pre>z = w1 * x1 + w2 * x2 + b      // weigh each input, add them up\nout = act(z)                     // then bend</pre>
            <p>The bend is the <b>activation</b>. Three you'll meet everywhere:</p>
            <ul><li><b>sigmoid</b>: squashes anything into 0..1, a soft yes/no</li>
            <li><b>tanh</b>: squashes into -1..1. You know this one: it's the soft clipper in a saturator,
            <code>tanhf</code> in C</li>
            <li><b>ReLU</b> ("rectified linear unit"): negative becomes 0, positive passes. A half-wave rectifier.
            Neurosonde uses a <i>leaky</i> ReLU that lets a trickle of the negative through</li></ul>`,
          task: `Write <code>relu(z)</code> and draw all three with <code>line( )</code>.`,
          code: S.L2_ACTS_START,
          check: safe(r => {
            const f = fnOf(r, 'relu');
            if (!f) return ran(r) || 'Keep the function called relu.';
            if (f(-2) !== 0 || f(3) !== 3 || f(0.5) !== 0.5) return `relu(-2) should be 0 and relu(3) should be 3; yours gives ${f(-2)} and ${f(3)}. Math.max(0, z) does it.`;
            return r.plane.lines.length >= 3 ? true : 'Draw all three: line(sigmoid), line(Math.tanh), line(relu).';
          }),
          hints: ['<code>return Math.max(0, z)</code>'],
          solution: S.L2_ACTS,
        },
        {
          say: `<p>An activation is a waveshaper, so hear one. A sine through <code>tanh</code>: turn the gain up and the
            curve's flat ends shave the peaks off, and the sine heads towards a square. That's distortion, and it's also
            what a neuron does to its sum.</p>
            <p><code>sound(fn, seconds)</code> works like signal's, at 16000 samples a second (<code>SR</code>).</p>`,
          task: `Play the sine through <code>Math.tanh</code> twice: once with gain 1, once with gain 8.`,
          code: S.L2_SHAPE_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            if (r.sounds.length < 2) return 'Two sounds: one with gain 1 and one with gain 8.';
            const rms = s => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
            const [a, b] = r.sounds.slice(-2).map(rms);
            return b > a * 1.25 ? true : 'The second should be fuller (squarer) than the first: give it the bigger gain.';
          }),
          solution: S.L2_SHAPE,
        },
        {
          say: `<p>Now a neuron with a job. Each dot is a drum hit, measured two ways: <b>brightness</b> (x) and
            <b>loudness</b> (y). Kicks (pink, <b>label</b> 0) are dark and loud; hats (teal, label 1) bright and
            quieter. Sorting things into kinds is <b>classification</b>.</p>
            <p>The neuron says "hat" when its output is over 0.5. <code>boundary(fn)</code> paints the plane by what
            <code>fn</code> says at every spot: the edge between the colours is the <b>decision boundary</b>, and for one
            neuron it's always a straight line.</p>
            <p><code>randn()</code> is a random number from a bell curve; it's seeded, so it's the same every run.</p>`,
          task: `Set <code>w1</code>, <code>w2</code> and <code>b</code> by hand so the boundary splits kicks from hats.`,
          code: S.L2_HAND_START,
          check: safe(r => {
            const f = fnOf(r, 'neuron'), data = val(r, 'data');
            if (!f || !Array.isArray(data)) return ran(r) || 'Keep data and the function neuron.';
            const right = data.filter(([x, y, l]) => (f(x, y) > 0.5) === (l === 1)).length / data.length;
            return right >= 0.95 ? true : `${Math.round(right * 100)}% sorted right. Hats are bright: a positive w1. Kicks are loud: a negative w2. Then shift with b.`;
          }),
          hints: ['Try <code>w1 = 10</code>, <code>w2 = -10</code>, and find b.', 'Halfway between the groups, 10 * 0.48 - 10 * 0.52 + b should be about 0.'],
          solution: S.L2_HAND,
        },
        {
          say: `<p>Let it find the knobs itself. For a yes/no neuron the right loss is <b>cross-entropy</b>:
            <code>-log(p)</code> when the answer is 1 (big when <code>p</code> was near 0), <code>-log(1 - p)</code> when
            it's 0. Its gradient is a little miracle of simplicity:</p>
            <pre>err = p - label        // how far off, -1..1\nw1 -= rate * err * x1\nw2 -= rate * err * x2\nb  -= rate * err</pre>
            <p>This exact line, <code>p - target</code>, is in Neurosonde: <code>drow[kFeat + i] = f.voiced * (p[i] -
            f.harm[i])</code> is how it learns the harmonic distribution.</p>
            <p><code>for (let [x1, x2, label] of data)</code> walks through the list and unpacks each point's three numbers into three names.</p>`,
          task: `Fill in the three update lines and train.`,
          code: S.L2_TRAIN_START,
          check: safe(r => {
            const f = fnOf(r, 'neuron'), data = val(r, 'data');
            if (!f || !Array.isArray(data)) return ran(r) || 'Keep data and the function neuron.';
            const c = r.curves[0];
            if (!c || !falls(c)) return 'The loss should fall: is it minus (w1 -= rate * err * x1)?';
            const right = data.filter(([x, y, l]) => (f(x, y) > 0.5) === (l === 1)).length / data.length;
            return right >= 0.97 ? true : `${Math.round(right * 100)}% right after training: all three updates, each with its own input?`;
          }),
          solution: S.L2_TRAIN,
        },
        {
          quiz: { q: 'Why bend at all? What if every neuron were just <code>w * x + b</code> (no activation)?',
            options: ['it would learn faster', 'stacking them would still only ever make one straight line: lines of lines are lines', 'nothing changes'], answer: 1,
            why: 'Right. A line fed into a line is another line, however many you stack. The bend is what lets layers build curves: the next lesson.' },
        },
        { say: `<p>New words:</p>${words('neuron')}` },
      ],
      outro: `A neuron weighs, sums and bends. Neurosonde's encoder has 192 of them in its first two layers alone.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'layers', title: 'layers are matrices', minutes: 14, bench: 'lab',
      blurb: 'many neurons side by side, the forward pass, XOR, and counting Neurosonde\'s knobs',
      steps: [
        {
          say: `<p>Put several neurons side by side, all reading the same inputs: a <b>layer</b>. Each neuron has its own
            row of weights, so the layer's weights are a grid of numbers, rows by columns: a <b>matrix</b>. A plain list
            of numbers (the input, the output) is a <b>vector</b>.</p>
            <pre>W = [[w00, w01],      // neuron 0's weights\n     [w10, w11],      // neuron 1's\n     [w20, w21]]      // neuron 2's: 3 out, 2 in</pre>
            <p>Output <code>o</code> is <code>act(b[o] + W[o][0] * x[0] + W[o][1] * x[1] + …)</code>. That's one loop over
            the outputs with a loop over the inputs inside: the whole of a dense layer.</p>`,
          task: `Finish the inner loop of <code>dense</code>: add <code>W[o][i] * x[i]</code> to <code>z</code>.`,
          code: S.L3_DENSE_START,
          check: safe(r => {
            const f = fnOf(r, 'dense');
            if (!f) return ran(r) || 'Keep the function dense.';
            const y = f([[1, 2], [-1, 0.5], [0, 3]], [0.5, 0, -1], [2, 4], z => z);
            const want = [10.5, 0, 11];
            return y && want.every((v, i) => near(y[i], v, 1e-9)) ? true : `dense gave [${(y || []).map(f3)}]; I want [${want}]. Each z starts at b[o] and adds W[o][i] * x[i] for every i.`;
          }),
          hints: ['<code>for (let i = 0; i &lt; x.length; i++) z += W[o][i] * x[i]</code>'],
          solution: S.L3_DENSE,
        },
        {
          say: `<p><b>XOR</b>, "one or the other but not both", is the famous problem one neuron can't do: the yes-corners
            (0,1) and (1,0) sit diagonally, and no single straight line separates them from (0,0) and (1,1).</p>
            <p>Two layers can. The <b>hidden layer</b> (hidden because you never see its output) has two neurons: one
            says "at least one" (OR), the other "not both" (NAND). The output neuron says "both of those" (AND). Data going
            through the layers in order is the <b>forward pass</b>.</p>`,
          task: `Write <code>forward(x1, x2)</code>: hidden = dense(W1, b1, [x1, x2], sigmoid), then the output layer on hidden.`,
          code: S.L3_XOR_START,
          check: safe(r => {
            const f = fnOf(r, 'forward');
            if (!f) return ran(r) || 'Keep the function forward.';
            const o = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => +f(a, b));
            const ok = o[0] < 0.1 && o[3] < 0.1 && o[1] > 0.9 && o[2] > 0.9;
            return ok ? true : `forward gives ${o.map(f3).join(', ')} for 00, 01, 10, 11; XOR wants low, high, high, low. Does it give back a number (out[0]), not a list?`;
          }),
          hints: ['<code>let hidden = dense(W1, b1, [x1, x2], sigmoid)</code>', '<code>return dense(W2, b2, hidden, sigmoid)[0]</code>'],
          solution: S.L3_XOR,
        },
        {
          say: `<p>A layer's <b>shape</b> is in × out. Its knob count is <code>in * out</code> weights plus <code>out</code>
            biases. Neurosonde's VAE is written as shapes:</p>
            <pre>84 → 128 → 64 → 32        the encoder (32 = 16 means + 16 spreads)\n16 → 128 → 128 → 164      the decoder</pre>
            <p>84 is what it hears every 10 ms: 64 mel bands, 12 chroma, 8 scalars (pitch, loudness, brightness…). 164 is
            what it says back: those 84, plus 48 harmonic levels and 32 noise bands.</p>`,
          task: `Write <code>count(sizes)</code> for a list of sizes, and print the encoder's and the decoder's counts.`,
          code: S.L3_COUNT_START,
          check: safe(r => {
            const f = fnOf(r, 'count');
            if (!f) return ran(r) || 'Keep the function count.';
            const ref = s => s.slice(1).reduce((t, o, k) => t + s[k] * o + o, 0);
            for (const s of [[2, 2, 1], [84, 128, 64, 32], [16, 128, 128, 164]]) if (f(s) !== ref(s)) return `count([${s}]) should be ${ref(s)}; yours says ${f(s)}. For each pair of neighbours: in * out + out.`;
            return true;
          }),
          hints: ['Loop k from 0 while k + 1 &lt; sizes.length: in is sizes[k], out is sizes[k + 1].'],
          solution: S.L3_COUNT,
        },
        {
          say: `<p>From here on the lab has your <code>dense</code> ready-made as <code>layer(in, out, act)</code>, with one
            thing added: a <code>backward</code> that works out the layer's gradients (the next lesson builds that by hand).
            <code>mlp([2, 4, 1], 'tanh', 'sigmoid')</code> stacks layers: 2 in, a hidden layer of 4 tanh neurons, 1 sigmoid
            out (MLP: "multi-layer perceptron", the oldest name for this). Weights start as small random numbers.</p>
            <p><code>heat(matrix)</code> draws a matrix as pixels, the way Neurosonde's lab draws <i>inside the network</i>:
            one column per row of W, bright for big.</p>`,
          task: `Run it: the net's first weights as a picture, and its (untrained) answers. Then make the hidden layer 8 wide.`,
          code: S.L3_KIT_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const net = val(r, 'net');
            if (!net || !net.layers) return 'Keep let net = mlp(...).';
            return net.layers[0].nOut === 8 ? true : `The hidden layer is ${net.layers[0].nOut} wide: change the 4 in mlp([2, 4, 1], ...) to 8.`;
          }),
          solution: S.L3_KIT_START.replace('mlp([2, 4, 1]', 'mlp([2, 8, 1]'),
        },
        { say: `<p>New words:</p>${words('layers')}` },
      ],
      outro: `Layers are matrices, the forward pass is loops inside loops. Everything else is getting the numbers right.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'backprop', title: 'backprop, by hand', minutes: 18, bench: 'lab',
      blurb: 'the chain rule, a tiny autograd you write, and XOR learned from nothing',
      steps: [
        {
          say: `<p>Lesson 1 gave you the gradient formulas. Where do they come from, for a network of thousands of knobs?</p>
            <p>A <b>derivative</b> says how much an output moves when one input moves a hair. Think gears: if turning
            <code>a</code> turns <code>b</code> 3 times as fast, and <code>b</code> turns <code>c</code> 2 times as fast, then
            <code>a</code> turns <code>c</code> 3 × 2 = 6 times as fast. Multiply along the chain: that's the
            <b>chain rule</b>.</p>
            <p>A network is a long chain of small steps (multiply, add, tanh). Each step knows its own little derivative.
            Start at the loss and walk backwards through the chain, multiplying: you get every knob's gradient in one
            pass. That walk is <b>backpropagation</b>.</p>`,
          quiz: { q: '<code>y = 3 * x</code> and <code>loss = y * y</code>. At x = 1 (so y = 3), how fast does the loss move with x? (the loss moves 2·y per y)',
            options: ['6', '18', '9'], answer: 1, why: 'Yes: 2·y = 6 per y, times 3 y per x: 18. Multiply along the chain.',
            wrong: { 0: 'That\'s per y. Each x moves y three times as much: multiply.', 2: 'That\'s the loss itself, not how fast it moves.' } },
        },
        {
          say: `<p>Checking first: the slope of any function, by nudging, from both sides (more accurate):</p>
            <pre>(f(x + h) - f(x - h)) / (2 * h)</pre>
            <p>A function can take another function as an input: <code>slope(f, x)</code> gets <code>f</code> and
            calls it. You'll use this to test the real gradients against.</p>`,
          task: `Write <code>slope(f, x)</code>. It should say about 6 for x·x at 3, and about 1 for Math.sin at 0.`,
          code: S.L4_SLOPE_START,
          check: safe(r => {
            const f = fnOf(r, 'slope');
            if (!f) return ran(r) || 'Keep the function slope.';
            const a = f(x => x * x, 3), b = f(Math.sin, 0), c = f(Math.exp, 1);
            return near(a, 6, 1e-3) && near(b, 1, 1e-3) && near(c, Math.E, 1e-3) ? true : `slope(x => x * x, 3) gave ${f3(a)}; I want 6. (f(x + h) - f(x - h)) / (2 * h).`;
          }),
          solution: S.L4_SLOPE,
        },
        {
          say: `<p>Now the real thing: a tiny <b>autograd</b> ("automatic gradients"), the heart of every ML system, in
            30 lines. Every number becomes a <b>value</b>: an object (curly brackets, like a CSS rule: named fields) holding
            its <code>data</code>, its <code>grad</code> (the loss's slope with respect to it), the values it was made from
            (<code>kids</code>), and a <code>back</code> function that passes its gradient on to them.</p>
            <p><code>add</code> passes its gradient straight through to both inputs (adding 1 to a moves the sum by 1).
            <code>backward(out)</code> puts the values in order and calls every <code>back</code> from the end: the walk.
            Together the values form a <b>computational graph</b>.</p>
            <p><code>mul</code>'s back is yours: if <code>out = a * b</code>, nudging <code>a</code> moves out by
            <code>b</code>, so <code>a.grad += b.data * out.grad</code>. And the same the other way round. It's
            <code>+=</code>, not <code>=</code>: a value used twice gets gradient from both uses.</p>`,
          task: `Fill in <code>mul</code>'s back. Run: d = a·b + c at a = 2, b = -3 should give a.grad = -3, b.grad = 2, c.grad = 1.`,
          code: S.L4_AG_START,
          check: safe(r => {
            const value = fnOf(r, 'value'), mul = fnOf(r, 'mul'), backward = fnOf(r, 'backward');
            if (!value || !mul || !backward) return ran(r) || 'Keep value, mul and backward.';
            const x = value(3), y = value(4), p = mul(x, y);
            backward(p);
            if (x.grad !== 4 || y.grad !== 3) return `For x·y at x = 3, y = 4 I want x.grad = 4 and y.grad = 3; yours gives ${x.grad} and ${y.grad}.`;
            const s = value(5), q = mul(s, s);
            backward(q);
            return s.grad === 10 ? true : `For s·s at s = 5, s.grad should be 10 (both uses add up); yours is ${s.grad}. Use += in back.`;
          }),
          hints: ['<code>a.grad += b.data * out.grad</code> and <code>b.grad += a.data * out.grad</code>'],
          solution: S.L4_AG,
        },
        {
          say: `<p>One more step type: tanh. Its derivative is beautiful: if <code>t = tanh(a)</code>, then the slope is
            <code>1 - t * t</code>. (Flat at the ends where it saturates, steepest in the middle: a saturated neuron barely
            learns, which is why Neurosonde's lab counts how many of its neurons sit below zero or flat.)</p>`,
          task: `Write <code>tanhOf</code>'s back. The program checks it against your slope( ) at three points.`,
          code: S.L4_TANH_START,
          check: safe(r => {
            const value = fnOf(r, 'value'), th = fnOf(r, 'tanhOf'), backward = fnOf(r, 'backward');
            if (!value || !th || !backward) return ran(r) || 'Keep value, tanhOf and backward.';
            for (const x0 of [-1.5, 0, 0.7]) {
              const a = value(x0), o = th(a);
              backward(o);
              const want = 1 - Math.tanh(x0) ** 2;
              if (!near(a.grad, want, 1e-6)) return `At ${x0} the gradient should be ${f3(want)}; yours is ${f3(a.grad)}. a.grad += (1 - t * t) * out.grad.`;
            }
            return true;
          }),
          solution: S.L4_TANH,
        },
        {
          say: `<p>Everything is here to learn XOR from nothing. The network below is made only of your values: 3 hidden
            tanh neurons, one tanh out (labels -1 and 1, tanh's range). Each epoch: forward all four corners, add up the
            squared errors into one loss value, <code>backward(loss)</code>, then step every parameter downhill and
            <b>zero its grad</b> (or it keeps adding up forever).</p>`,
          task: `Write the two lines in the last loop: move <code>q.data</code> downhill by <code>rate * q.grad</code>, then set <code>q.grad</code> back to 0.`,
          code: S.L4_XOR_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const c = r.curves[0];
            if (!c) return 'Keep curve(losses).';
            if (!falls(c)) return 'The loss doesn\'t fall: q.data -= rate * q.grad (minus), and q.grad = 0 after.';
            return last(c) < 0.05 ? true : `It ends at ${f3(last(c))}: did you zero the grads? Without that the steps keep growing.`;
          }),
          hints: ['<code>q.data -= rate * q.grad</code>', '<code>q.grad = 0</code>'],
          solution: S.L4_XOR,
        },
        { say: `<p>That's what PyTorch and every other ML library do inside, just with whole matrices at a time instead of single numbers. The lab's <code>layer</code> does the same for a matrix: its <code>backward(dy)</code> is the chain rule for <code>W x + b</code> and then the activation, written as loops (read it in <code>tracks/neural/nn.js</code>). New words:</p>${words('backprop')}` },
      ],
      outro: `You wrote an autograd. Every gradient in Neurosonde comes from the same walk backwards.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'ears', title: 'a network that listens', minutes: 20, bench: 'lab',
      blurb: 'mel frames from sound, standardising, a classifier, and the held-out set',
      steps: [
        {
          say: `<p>A network can't hear samples well: 48000 numbers a second that wiggle wildly. It hears <b>features</b>:
            a few numbers that describe a short slice. Neurosonde slices the sound into <b>frames</b> every 10 ms and
            measures 84 things in each.</p>
            <p>The lab has three helpers to start: <code>synth(kind, hz, seconds)</code> makes a test sound (sine, saw,
            square, noise, pluck, kick, hat, bell), <code>frames(s)</code> cuts it into frames of 512 samples, a new one
            every 256 (the <b>hop</b>), and <code>spectrum(frame)</code> says how strong each frequency is in a frame
            (a Hann <b>window</b> to soften the frame's edges, then a Fourier transform: 256 numbers, bin k is k · 31.25 Hz).</p>
            <p>A spectrum for every frame, side by side, is a <b>spectrogram</b>: time across, frequency up.</p>`,
          task: `Run it, then swap the pluck for a <code>'bell'</code> and compare the pictures.`,
          code: S.L5_SPEC('pluck'),
          check: safe(r => (ran(r) || (r.heats.length && r.sounds.length ? (/'bell'/.test(r.code) ? true : 'Now change pluck to bell, and run.') : 'Keep heat(pic) and play(s).'))),
          solution: S.L5_SPEC('bell'),
        },
        {
          say: `<p>The ear doesn't hear frequency evenly: 100 to 200 Hz is a big step (an octave), 5000 to 5100 Hz is
            nothing. The <b>mel</b> scale bends hertz into how far apart pitches <i>feel</i>:</p>
            <pre>mel = 2595 · log10(1 + hz / 700)</pre>
            <p><code>Math.log10</code> is JavaScript's log10. By design 1000 Hz comes out at 1000 mel.</p>`,
          task: `Write <code>hzToMel(hz)</code>.`,
          code: S.L5_MEL_START,
          check: safe(r => {
            const f = fnOf(r, 'hzToMel');
            if (!f) return ran(r) || 'Keep the function hzToMel.';
            return [0, 700, 1000, 8000].every(x => near(f(x), refMel(x), 0.01)) ? true : `hzToMel(1000) should be 1000; yours says ${f3(f(1000))}.`;
          }),
          solution: S.L5_MEL,
        },
        {
          say: `<p>Now squeeze the 256 bins into 16 <b>mel bands</b>, evenly spaced in mel (so narrow in the bass, wide in
            the treble, like the ear). For each bin: work out its frequency, its mel, which band that falls in, and add the
            bin's energy (magnitude squared) to that band. Then turn each band into decibels:
            <code>10 * Math.log10(energy + 1e-9)</code> (the tiny number keeps log10 away from 0).</p>
            <p>Neurosonde uses 64 bands with soft triangular edges; 16 hard-edged ones is the same idea.</p>`,
          task: `Finish the loop in <code>melBands</code>. The picture should turn into a 16-row mel spectrogram.`,
          code: S.L5_BANDS_START,
          check: safe(r => {
            const f = fnOf(r, 'melBands');
            if (!f) return ran(r) || 'Keep the function melBands.';
            const R = rng(5), mags = Array.from({ length: 256 }, () => R.random());
            const a = f(mags, 16), b = refBands(mags, 16);
            if (!a || a.length !== 16) return 'melBands should give back 16 numbers.';
            const bad = a.findIndex((v, i) => !near(v, b[i], 1e-6));
            return bad < 0 ? true : `Band ${bad} is ${f3(a[bad])}; I make it ${f3(b[bad])}. band = Math.min(n - 1, Math.floor(hzToMel(hz) / top * n)), and add mags[k] * mags[k].`;
          }),
          solution: S.L5_BANDS,
        },
        {
          say: `<p>Before a network sees features, they get <b>standardised</b>: each feature (each column) shifted so its
            average is 0 and scaled so its typical spread (the <b>standard deviation</b>) is 1. Otherwise a feature that
            happens to be in big numbers (decibels, -90 to 0) shouts over one in small numbers, and the learning rate fits
            none of them. Neurosonde keeps running averages and does this to every frame as it arrives.</p>
            <pre>mean = sum / count\nstd  = square root of (average of (x - mean)²)\nx'   = (x - mean) / std</pre>`,
          task: `Finish <code>standardise(rows)</code>: work out the std of each column, then make the new rows.`,
          code: S.L5_STD_START,
          check: safe(r => {
            const f = fnOf(r, 'standardise');
            if (!f) return ran(r) || 'Keep the function standardise.';
            const rows = [[1, 10, -5], [2, 30, -5.5], [3, 20, -4], [6, 40, -6]];
            const out = f(rows);
            if (!Array.isArray(out) || out.length !== 4) return 'standardise should give back a list of rows, as many as went in.';
            for (let j = 0; j < 3; j++) {
              const col = out.map(x => x[j]), m = col.reduce((a, b) => a + b, 0) / 4, s = Math.sqrt(col.reduce((a, b) => a + (b - m) ** 2, 0) / 4);
              if (!near(m, 0, 1e-6)) return `Column ${j} averages ${f3(m)} after; it should be 0. Subtract the mean.`;
              if (!near(s, 1, 1e-6)) return `Column ${j} spreads ${f3(s)} after; it should be 1. Divide by the std.`;
            }
            return true;
          }),
          solution: S.L5_STD,
        },
        {
          say: `<p>Time to train on sound. <code>soundBook()</code> gives your pieces, ready: four sounds (a low saw, a high
            square, noise, a pluck) cut into 120 frames, each 16 standardised mel bands (<code>book.x</code>), and which
            sound each came from (<code>book.labels</code>, 0 to 3). That's a <b>dataset</b>.</p>
            <p>Four kinds means four outputs, turned into four chances that add up to 1 by <b>softmax</b> (e to the power
            of each, divided by their sum). The loss is cross-entropy again; its gradient is <code>p - target</code> again.</p>
            <p>The important part: <b>hold some out</b>. Neurosonde never trains on every 10th frame; it keeps them to ask
            "does it work on sound it has never seen?" That's the <b>held-out</b> (or <b>validation</b>) set. A network that
            only does well on what it trained on has learned the examples by heart, not the idea.</p>`,
          task: `Write the split: frame <code>i</code> goes to <code>valid</code> when <code>i % 10 === 9</code>, else to <code>train</code>. Watch both curves.`,
          code: S.L5_CLASS_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const train = val(r, 'train'), valid = val(r, 'valid'), net = val(r, 'net'), sm = fnOf(r, 'softmax');
            if (!Array.isArray(train) || !Array.isArray(valid) || !net || !sm) return 'Keep train, valid, net and softmax.';
            if (valid.length !== 12 || train.length !== 108) return `valid has ${valid.length} frames and train ${train.length}; I want 12 and 108 (every 10th held out).`;
            if (train.some(i => valid.includes(i))) return 'A frame is in both lists: it\'s one or the other (else).';
            if (r.curves.length < 2) return 'Keep both curves: train and held out.';
            const b = soundBook();
            const right = valid.filter(i => { const p = sm(net.forward(b.x[i])); return p.indexOf(Math.max(...p)) === b.labels[i]; }).length;
            return right >= 11 ? true : `${right} of 12 held-out frames recognised: it should be nearly all.`;
          }),
          hints: ['<code>if (i % 10 === 9) valid.push(i)</code>', '<code>else train.push(i)</code>'],
          solution: S.L5_CLASS,
        },
        {
          say: `<p>Picture the two curves over a long training run on too little data: the train loss keeps falling towards
            0, while the held-out loss falls, levels out, then <i>rises</i>. From that point on the network is memorising
            its examples, quirks and all: <b>overfitting</b>. Doing well on new data is <b>generalisation</b>.</p>
            <p>Neurosonde's offline mode watches exactly this: it checks the held-out loss after every epoch, keeps the best
            epoch's weights, and stops when 5 epochs in a row haven't beaten it (<b>early stopping</b>, patience 5). It also
            splits by 2-second blocks, not single frames, because neighbouring frames are near twins: one in each set would
            be cheating.</p>`,
          quiz: { q: 'Train loss 0.01, held-out loss 0.9 and climbing. What\'s happening?',
            options: ['it\'s learning well', 'it\'s overfitting: memorising the training frames', 'the learning rate is too small'], answer: 1,
            why: 'Yes. The fixes: stop earlier (keep the best held-out epoch), more data, a smaller network, or noise in training (the VAE\'s sampling is a kind of that).' },
        },
        { say: `<p>New words:</p>${words('ears')}` },
      ],
      outro: `Frames, mel bands, standardising, a held-out set: the network now hears roughly what Neurosonde hears.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'latent', title: 'squeeze it: the latent space', minutes: 22, bench: 'lab',
      blurb: 'an autoencoder, a map of your sounds in 2-D, then the VAE: β, KL, and sampling z',
      steps: [
        {
          say: `<p>The classifier needed labels. An <b>autoencoder</b> needs none: it learns to give back its own input,
            through a narrow middle. The <b>encoder</b> squeezes 16 mel bands down to 2 numbers; the <b>decoder</b> has to
            rebuild all 16 from just those 2. The narrow part is the <b>bottleneck</b>, and the 2 numbers are the
            <b>latent</b> code (latent: hidden, underneath).</p>
            <p>To get 16 back from 2 the network has to find what really matters about the sound. Every frame becomes a
            point in a 2-D <b>latent space</b>, and similar sounds land near each other. This is the core of Neurosonde:
            84 features through a z of 16.</p>
            <p>The decoder's error flows back through the decoder (<code>dec.backward</code> gives back the gradient for
            <code>z</code>) and on into the encoder.</p>`,
          task: `Add the missing line: pass <code>dz</code> back into the encoder. Without it the encoder never learns.`,
          code: S.L6_AE_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const c = r.curves[0];
            if (!c) return 'Keep curve(losses).';
            return last(c) < 0.032 ? true : `The reconstruction loss ends at ${f3(last(c))}: the encoder isn't learning. enc.backward(dz).`;
          }),
          hints: ['<code>enc.backward(dz)</code>, right after <code>let dz = dec.backward(dy)</code>.'],
          solution: S.L6_AE,
        },
        {
          say: `<p>Now look at the latent space. Encode every frame and put the 2 numbers on the plane, coloured by which
            sound the frame came from: 0 low tone (pink), 1 high tone (teal), 2 noise (amber), 3 pluck (blue). Nobody told the
            autoencoder the labels: it found the kinds itself. A steady tone's 30 frames are all alike, so they land on one
            spot; the pluck changes as it dies away, so it draws a line.</p>
            <p><code>book.x.map(x => enc.forward(x))</code> makes a new list by calling the arrow function on each frame.
            <code>=&gt;</code> is a short way to write a function: input on the left, result on the right.</p>`,
          task: `Draw the points: <code>dots(points, book.labels)</code>.`,
          code: S.L6_AE + S.L6_PLOT_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const d = r.plane.dots[0];
            if (!d || d.points.length !== 120) return 'dots(points, book.labels): all 120 frames.';
            if (new Set(d.labels).size < 4) return 'Give dots the labels too, so each sound gets its colour.';
            return true;
          }),
          solution: S.L6_AE + S.L6_PLOT,
        },
        {
          say: `<p>The decoder works on any point, not just ones it has seen: that's how Neurosonde makes sound it never
            heard. <code>book.hear(frame)</code> turns 16 standardised mel bands back into sound (a few sines in each band,
            as loud as the band says: a rough version of Neurosonde's <i>phantom</i> engine).</p>`,
          task: `Walk across the latent space: decode at least four points along a line and play each.`,
          code: S.L6_AE + S.L6_WALK_START,
          check: safe(r => (ran(r) || (r.sounds.length >= 4 ? true : `${r.sounds.length} sounds; I want at least four steps of the walk.`))),
          solution: S.L6_AE + S.L6_WALK,
        },
        {
          say: `<p>A plain autoencoder's latent space has holes: places between the clusters where the decoder was never
            asked anything, and says nonsense. A <b>variational autoencoder</b> (VAE) fills them in. Its encoder doesn't
            give a point; it gives a small cloud: a centre <b>μ</b> ("mu") and a log-spread <b>log σ²</b> ("log
            variance") for each latent number. Then it picks a random point in the cloud:</p>
            <pre>z = μ + σ · ε        ε = randn(): a fresh random number each time</pre>
            <p>That's the <b>reparameterisation</b> trick: the randomness sits in ε, so gradients still flow through μ and σ.
            The decoder has to cope with any point in the cloud, so the space between gets filled.</p>
            <p>A second loss keeps the clouds near the middle and not too thin: the <b>KL divergence</b>, how far each
            cloud is from a plain bell curve (the <b>prior</b>, N(0, 1)):</p>
            <pre>KL = -½ Σ (1 + log σ² - μ² - σ²)</pre>
            <p>The total is <code>reconstruction + β · KL</code>. <b>β</b> ("beta") sets the balance: small β, sharp sound
            but a lumpy space; big β, a smooth space but blurry sound. This is word for word Neurosonde's
            <code>L.kl += -0.5 * (1 + lv[k] - mu[k] * mu[k] - sd * sd)</code>, with β warmed up from 0 over the first
            3000 steps.</p>`,
          quiz: { q: 'What does ε do in <code>z = μ + σ · ε</code>?',
            options: ['it\'s a learned weight', 'it\'s fresh randomness: each pass the decoder gets a different point from the cloud', 'it\'s the error'], answer: 1,
            why: 'Yes. Random every time, so the decoder learns the whole neighbourhood of μ, not just its centre.' },
        },
        {
          say: `<p>Your VAE: the encoder now gives 4 numbers (μ1, μ2, log σ²1, log σ²2). The gradients for μ and log σ²
            are written for you (the same two lines as in Neurosonde's <code>Models.h</code>). Two pieces are yours: the
            KL, and z.</p>`,
          task: `Write <code>kl(mu, lv)</code>, and make <code>z</code> from mu, lv and eps: <code>mu[j] + Math.exp(0.5 * lv[j]) * eps[j]</code>.`,
          code: S.L6_VAE_START,
          check: safe(r => {
            const k = fnOf(r, 'kl');
            if (!k) return ran(r) || 'Keep the function kl.';
            for (const [mu, lv] of [[[0, 0], [0, 0]], [[1, -1], [0.5, -2]], [[0.3, 2], [1, 0]]]) {
              if (!near(k(mu, lv), refKl(mu, lv), 1e-6)) return `kl([${mu}], [${lv}]) should be ${f3(refKl(mu, lv))}; yours says ${f3(k(mu, lv))}.`;
            }
            if (ran(r)) return ran(r);
            const rec = r.curves.find(c => /rec/.test(c.name));
            if (!rec || !falls(rec) || last(rec) > 0.25) return 'kl is right. The reconstruction curve should fall below 0.25: is z = mu + e^(lv/2) · eps?';
            return true;
          }),
          solution: S.L6_VAE,
        },
        {
          say: `<p>Now the reason for all of it: <b>sampling</b>. Because the KL pulled every cloud towards N(0, 1), any z
            drawn from a bell curve decodes to something plausible. No input needed: that's dreaming. Neurosonde's
            <i>temperature</i> scales how far from the middle the dreams wander.</p>`,
          task: `After training, draw at least four z from <code>randn() * temperature</code>, decode them, and play them.`,
          code: S.L6_VAE + S.L6_DREAM_START,
          check: safe(r => (ran(r) || (r.sounds.length >= 4 ? true : `${r.sounds.length} dreams; I want at least four.`))),
          solution: S.L6_VAE + S.L6_DREAM,
        },
        { say: `<p>New words:</p>${words('latent')}` },
      ],
      outro: `You built Neurosonde's core: frames in, a cloud in latent space, sound out, and dreams from nowhere.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'constellation', title: 'the constellation', minutes: 18, bench: 'lab',
      blurb: 'a self-organising map (Kohonen), the U-matrix, and walking the map',
      steps: [
        {
          say: `<p>Neurosonde's main page is a 16 × 16 grid of stars over the latent space. It's a <b>self-organising
            map</b> (SOM, Teuvo Kohonen, 1982): a sheet of nodes, each holding a vector the same size as the data (its
            <b>codebook</b> vector). It learns with no labels and no loss curve (<b>unsupervised</b>):</p>
            <ol><li>take a frame</li><li>find the node whose vector is closest: the <b>best matching unit</b> (BMU)</li>
            <li>pull the BMU towards the frame, and its grid neighbours too, less the further they are</li></ol>
            <p>Again and again, with the pull and the neighbourhood shrinking. The sheet folds itself over the data, and
            neighbours on the grid end up meaning similar sounds. Neurosonde's version: σ (the neighbourhood) =
            max(1, 4·e^(−t/40000)), η (the pull) = max(0.02, 0.2·e^(−t/40000)).</p>`,
          task: `Write <code>bmu(nodes, x)</code>: the index of the node with the smallest squared distance to x.`,
          code: S.L7_BMU_START,
          check: safe(r => {
            const f = fnOf(r, 'bmu');
            if (!f) return ran(r) || 'Keep the function bmu.';
            const R = rng(3), nodes = Array.from({ length: 30 }, () => [R.randn(), R.randn(), R.randn()]);
            for (let t = 0; t < 10; t++) { const x = [R.randn(), R.randn(), R.randn()]; if (f(nodes, x) !== refBmu(nodes, x)) return `For one test the nearest node is ${refBmu(nodes, x)}; yours picked ${f(nodes, x)}. Keep the smallest d, and its index.`; }
            return true;
          }),
          solution: S.L7_BMU,
        },
        {
          say: `<p>Now the pull. Node (r, c) on the grid is <code>d2 = (r - br)² + (c - bc)²</code> squares from the BMU
            at (br, bc). Its share of the pull is a bell curve over that distance:</p>
            <pre>h = eta * Math.exp(-d2 / (2 * sigma * sigma))\nw[j] += h * (x[j] - w[j])      // move a fraction h of the way to x</pre>
            <p>That's Neurosonde's <code>SOM::learn</code>, line for line.</p>`,
          task: `Write the two lines inside <code>learn</code>, and train the 8 × 8 map on your 120 frames.`,
          code: S.L7_LEARN_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const nodes = val(r, 'nodes');
            if (!Array.isArray(nodes) || nodes.length !== 64) return 'Keep the 64 nodes.';
            const dist = (a, b) => Math.sqrt(a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0));
            const nb = refU(nodes, 8, 8).flat().reduce((a, b) => a + b, 0) / 64;
            let far = 0;
            for (let i = 0; i < 64; i++) far += dist(nodes[i], nodes[(i * 37 + 11) % 64]) / 64;
            if (far < 0.5) return 'The nodes barely moved from where they started: w[j] += h * (x[j] - w[j]).';
            return nb < far * 0.5 ? true : 'Neighbours on the grid should end up close (it\'s a smooth sheet): is h using d2 and sigma?';
          }),
          hints: ['<code>let h = eta * Math.exp(-d2 / (2 * sigma * sigma))</code>', '<code>for (let j = 0; j &lt; w.length; j++) w[j] += h * (x[j] - w[j])</code>'],
          solution: S.L7_LEARN,
        },
        {
          say: `<p>How do you see a 16-dimensional sheet? The <b>U-matrix</b>: for each node, the average distance to its
            four grid neighbours (up, down, left, right; fewer at the edges). Small: a smooth valley of similar sounds.
            Big: a wall between kinds of sound. Neurosonde shades every star's cell by exactly this (light walls), and sizes
            the dot by how often sound lands there.</p>
            <p><code>constellation(u, hits)</code> draws it the same way.</p>`,
          task: `Write <code>umatrix(nodes, rows, cols)</code>.`,
          code: S.L7_LEARN + S.L7_U_START,
          check: safe(r => {
            const f = fnOf(r, 'umatrix');
            if (!f) return ran(r) || 'Keep the function umatrix.';
            const R = rng(4), nodes = Array.from({ length: 12 }, () => [R.randn(), R.randn()]);
            const a = f(nodes, 3, 4), b = refU(nodes, 3, 4);
            for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) if (!a[i] || !near(a[i][k], b[i][k], 1e-6)) return `Node (${i}, ${k}) should be ${f3(b[i][k])}; yours is ${f3(a[i] && a[i][k])}. Mean of the distances (square root of the summed squares) to the neighbours that exist.`;
            return r.cons ? true : 'umatrix is right: keep constellation(u, hits) so you can see it.';
          }),
          solution: S.L7_LEARN + S.L7_U,
        },
        {
          say: `<p>Every node's vector is a frame of mel bands, so every star can be heard. In Neurosonde dragging the
            probe across the constellation pulls the sound towards that star's latent (its <i>gravity</i>), and an autopilot
            route walks from star to star.</p>`,
          task: `Walk along a row of the map: play at least four nodes with <code>book.hear(nodes[r * cols + c])</code>.`,
          code: S.L7_LEARN + S.L7_U + S.L7_WALK_START,
          check: safe(r => (ran(r) || (r.sounds.length >= 4 ? true : `${r.sounds.length} stars heard; I want four or more.`))),
          solution: S.L7_LEARN + S.L7_U + S.L7_WALK,
        },
        {
          quiz: { q: 'Why does σ (the neighbourhood) start wide and shrink?',
            options: ['to save time', 'wide first lays the whole sheet out in the right order; narrow later lets each node settle on its own detail', 'it doesn\'t matter'], answer: 1,
            why: 'Yes: coarse to fine. Start narrow and the map knots itself, with neighbours that mean nothing alike.' },
        },
        { say: `<p>New words:</p>${words('constellation')}` },
      ],
      outro: `The constellation is a map that drew itself. Every light wall is a border your sound crosses.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'memory', title: 'memory and dreams', minutes: 22, bench: 'lab',
      blurb: 'online learning and replay, attention that picks grains, and dreaming forward',
      steps: [
        {
          say: `<p>Everything so far was <b>offline</b> (batch) learning: the whole dataset is there, you go over it in
            epochs. Neurosonde learns <b>online</b> too: from sound as it arrives, one frame after another, forever.</p>
            <p>Online has a trap: <b>catastrophic forgetting</b>. Train on an hour of piano and the network becomes a
            piano network; switch to drums and within minutes it's forgotten the piano, because every step only cares about
            now. The cure is <b>replay</b>: keep a memory of past frames and mix them into every step. Neurosonde's batch
            is 32 frames: 16 just heard, 16 replayed from a memory of 20 000. When it's quiet it keeps replaying:
            <b>sleep</b>, consolidation, like ours.</p>`,
          quiz: { q: 'Neurosonde has heard a million frames and keeps 20 000. Which should it keep?',
            options: ['the newest 20 000', 'a fair sample of all of them: old and new equally likely', 'the first 20 000'], answer: 1,
            why: 'Yes: newest-only forgets the past, first-only never learns the present. A fair sample of everything, kept up to date one frame at a time, is the next step.' },
        },
        {
          say: `<p><b>Reservoir sampling</b> keeps a fair sample of a stream without knowing how long it will be. Keep the
            first <code>size</code> items. After that, the n-th item gets in with chance size / n: pick a random slot
            <code>j</code> from 0 to n − 1, and if it's one of the kept slots, the new item replaces that one. That's all,
            and every item ever seen has the same chance of being in memory.</p>
            <p><code>random()</code> gives 0..1; <code>Math.floor(random() * seen)</code> a whole number from 0 to seen − 1.
            The bars count how many kept items came from each 500 of the stream: they should be roughly even.</p>`,
          task: `Write the part after <code>return</code>: pick <code>j</code>, and if <code>j &lt; size</code>, replace <code>kept[j]</code>.`,
          code: S.L8_RES_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const kept = val(r, 'kept');
            if (!Array.isArray(kept) || kept.length !== 50) return `kept should hold 50 items; it has ${kept ? kept.length : 'none'}.`;
            const m = kept.reduce((a, b) => a + b, 0) / 50;
            if (Math.max(...kept) < 4000) return 'Nothing recent got in: after the first 50, new items should sometimes replace old ones.';
            if (Math.min(...kept) > 1500) return 'Only recent items are kept: the chance should shrink as seen grows (j from 0 to seen - 1).';
            return near(m, 2500, 700) ? true : `The kept items average ${Math.round(m)}; a fair sample of 0..4999 averages about 2500.`;
          }),
          hints: ['<code>let j = Math.floor(random() * seen)</code>', '<code>if (j &lt; size) kept[j] = item</code>'],
          solution: S.L8_RES,
        },
        {
          say: `<p>Neurosonde's grains engine plays remembered moments, picked by how close their latent is to now. It uses
            <b>modern Hopfield</b> recall, which is the same thing as <b>attention</b> (the idea inside every
            transformer): score every memory against a <b>query</b>, turn the scores into weights with softmax, and let
            the weights choose.</p>
            <pre>score_i = -β/2 · |q - key_i|²       (closer: higher)\nweights  = softmax(scores)</pre>
            <p>β is the focus: big β, the nearest memory takes nearly everything; small β, they share. Subtract the biggest
            score before <code>Math.exp</code>: same answer, but no overflow when β is large (Neurosonde does this too).</p>`,
          task: `Write <code>recall(q, keys, beta)</code>: give back one weight per key, adding up to 1.`,
          code: S.L8_RECALL_START,
          check: safe(r => {
            const f = fnOf(r, 'recall');
            if (!f) return ran(r) || 'Keep the function recall.';
            const keys = [[0, 0], [1, 0], [0, 2], [-1, -1]];
            for (const [q, beta] of [[[0.2, 0.1], 1], [[0.9, 0.2], 5], [[0, 1.8], 1000]]) {
              const a = f(q, keys, beta), b = refRecall(q, keys, beta);
              if (!a || a.length !== 4 || a.some(v => !Number.isFinite(v))) return `recall([${q}], keys, ${beta}) gave [${(a || []).map(f3)}]: ${beta === 1000 ? 'with a big β, subtract the biggest score before Math.exp.' : 'one number per key.'}`;
              const bad = a.findIndex((v, i) => !near(v, b[i], 1e-6));
              if (bad >= 0) return `For q = [${q}], β = ${beta} I make it [${b.map(f3)}]; yours is [${a.map(f3)}].`;
            }
            return true;
          }),
          solution: S.L8_RECALL,
        },
        {
          say: `<p>Weights choose by chance: a memory with weight 0.6 should be picked 6 times in 10. Line the weights up
            end to end from 0 to 1, throw <code>random()</code> at the line, and see whose stretch it lands in (a roulette
            wheel). Neurosonde's <code>hopfieldRecall</code> does exactly this.</p>
            <p>Below, five remembered moments, each with a 2-D key. Move <code>q</code> and the grains change.</p>`,
          task: `Write <code>pick(weights)</code>, and listen to eight grains picked near <code>q</code>.`,
          code: S.L8_PICK_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const f = fnOf(r, 'pick');
            if (!f) return 'Keep the function pick.';
            let n1 = 0;
            for (let i = 0; i < 2000; i++) { const k = f([0.1, 0.9]); if (k === 1) n1++; else if (k !== 0) return `pick([0.1, 0.9]) gave ${k}: it should only give 0 or 1.`; }
            return near(n1 / 2000, 0.9, 0.04) && r.sounds.length >= 8 ? true : `With weights [0.1, 0.9], index 1 came up ${Math.round(n1 / 20)}% of the time; it should be about 90%.`;
          }),
          solution: S.L8_PICK,
        },
        {
          say: `<p>Last: dreaming forward. A <b>recurrent</b> network reads a sequence one step at a time and carries a
            <b>hidden state</b> h from step to step: its short memory. Neurosonde's dreamer is a <b>GRU</b> (gated
            recurrent unit): two little sigmoid gates decide how much of h to keep and how much to rewrite, which lets it
            remember over many steps. It's trained to predict the next latent z from the ones so far.</p>
            <p>To dream, feed its own guess back in as the next input, again and again. Each step it predicts a cloud
            (μ and σ, like the VAE) and samples from it; <b>temperature</b> scales the σ: at 0 the dream is the most likely
            path, higher it wanders. Then <code>z = λ·z_in + (1 − λ)·z_dream</code>: <i>lucidity</i> λ mixes the input
            with the dream.</p>
            <p>The lab version keeps the idea and drops the gates: a single layer learns z → next z on a path that circles
            slowly through latent space, then dreams the circle onward.</p>`,
          task: `Finish <code>dream</code>: each step, <code>z</code> becomes <code>model.forward(z)</code> plus <code>temperature * randn()</code> on each number.`,
          code: S.L8_DREAM_START,
          check: safe(r => {
            if (ran(r)) return ran(r);
            const f = fnOf(r, 'dream');
            if (!f) return 'Keep the function dream.';
            const calm = f(0, 30);
            if (!Array.isArray(calm) || calm.length < 30) return 'dream(temperature, steps) should give back the list of points.';
            const end = calm[calm.length - 1], rad = Math.hypot(end[0], end[1]);
            if (!near(rad, 1, 0.15)) return `At temperature 0 the dream should keep circling (radius 1); it ended at radius ${f3(rad)}. Feed model.forward(z) back in.`;
            const wild = f(0.3, 30), dev = wild.reduce((s, p, i) => s + Math.hypot(p[0] - calm[i][0], p[1] - calm[i][1]), 0) / 30;
            if (dev < 0.05) return 'At temperature 0.3 the dream should wander off the circle: add temperature * randn() to each number.';
            return r.plane.paths.length && r.sounds.length ? true : 'Keep path(walk) and the sound.';
          }),
          solution: S.L8_DREAM,
        },
        { say: `<p>New words:</p>${words('memory')}` },
      ],
      outro: `Replay to remember, attention to recall, a recurrent net to dream onward: Neurosonde's whole memory system.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'realtime', title: 'into C, in real time', minutes: 22, bench: 'c', lang: 'c',
      blurb: 'inference with no allocation: a network you trained, making sound in C',
      steps: [
        {
          say: `<p>Training can take its time. Playing can't: at 48 kHz the audio thread has to hand over 96 samples every 2
            milliseconds, every time, or you hear a click. Running a trained network forward (no learning) is
            <b>inference</b>, and real-time inference has rules:</p>
            <ul><li>no <code>malloc</code> or <code>new</code> (asking for memory can wait on a lock or the system)</li>
            <li>no locks, no files, no printing</li><li>the same, small, known amount of work every time</li></ul>
            <p>So everything lives in fixed arrays made beforehand or on the stack. This is Neurosonde's
            <code>VAE::encode</code>, what its audio side runs:</p>
            <pre>float h1[128], h2[64], hd[2 * kZ];\ne1.infer (x, h1); fe.infer (h1, c); e2.infer (h1, h2); eh.infer (h2, hd);</pre>
            <p>Four layers, three arrays on the stack, nothing to free. The trainer runs on another thread and hands over
            fresh weights ten times a second.</p>`,
          quiz: { q: 'Which of these may go inside a sound callback?',
            options: ['malloc a buffer for this block', 'printf the network\'s output', 'a loop over a static const float array'], answer: 2,
            why: 'Yes. Fixed arrays and loops: predictable and fast. Printing and malloc can stall for an unknown time.',
            wrong: { 0: 'malloc can take an unknown time (and fragment memory). Make the buffer once, beforehand.', 1: 'printf writes to a file underneath: it can block.' } },
        },
        {
          say: `<p>A layer in C. C has no lists of lists here: the matrix is one flat array, row after row (<b>row-major</b>),
            so <code>W[o][i]</code> becomes <code>W[o * nIn + i]</code>. That's how Neurosonde stores every layer.
            <code>const float *W</code> means "a pointer to floats I promise not to change": the array is passed, not
            copied.</p>
            <p>The weights are the XOR network from lesson 3.</p>`,
          task: `Finish the inner loop in <code>dense</code>. Run: 00 and 11 should print near 0, 01 and 10 near 1.`,
          code: S.L9_XOR_START, mode: 'main',
          check: r => {
            if (cRan(r)) return cRan(r);
            const n = numbers(r.stdout).filter(x => x > -0.5 && x < 1.5 && !Number.isInteger(x));
            if (n.length < 4) return 'It should print four results (one for each corner).';
            const o = n.slice(-4);
            return o[0] < 0.1 && o[3] < 0.1 && o[1] > 0.9 && o[2] > 0.9 ? true : `It printed ${o.map(f3).join(', ')}: z += W[o * nIn + i] * x[i].`;
          },
          hints: ['<code>for (int i = 0; i &lt; nIn; i++) z += W[o * nIn + i] * x[i];</code>'],
          solution: S.L9_XOR,
        },
        {
          say: `<p>Now a network worth hearing: a tiny <b>decoder</b>. One knob in (0 to 1), 6 tanh neurons, 4 numbers
            out, through softmax: how loud each of four harmonics is. A harmonic distribution, exactly what Neurosonde's
            decoder gives its harmonic engine (48 there, DDSP style). Three examples teach it: at 0 nearly a sine, at 0.5
            hollow (odd harmonics, a clarinet), at 1 bright (a saw's falling series). Between them it makes up its own
            timbres.</p>
            <p><code>toC(name, numbers)</code> prints numbers as a C array, ready to paste.</p>`,
          task: `Run it to train the decoder and print its weights as C.`,
          bench: 'lab', lang: 'js',
          code: S.L9_TRAIN,
          check: safe(r => {
            if (ran(r)) return ran(r);
            if (!/static const float W2\[24\]/.test(r.output)) return 'Keep the print(toC(...)) lines: the C arrays are what the next step needs.';
            const c = r.curves[0];
            return c && last(c) < 1.0 ? true : 'The loss should fall below 1.0.';
          }),
          solution: S.L9_TRAIN,
        },
        {
          say: `<p>Those weights are pasted in below (seeded randomness: your run printed the same numbers). Every 480 samples
            (10 ms, Neurosonde's hop) <code>decode</code> runs the network on a knob that sweeps slowly 0 → 1 → 0, and keeps
            the answer in <code>static float harm[4]</code>. In between, <code>sound</code> only adds up four sines.</p>
            <p>The softmax is yours, in C: find the biggest z, then <code>harm[k] = expf(z[k] - big)</code>, add them up,
            divide each by the sum. Until you do, all four harmonics are equal and nothing changes.</p>`,
          task: `Write the softmax in <code>decode</code> and listen to the timbre move: pure, hollow, bright, and back.`,
          code: S.L9_SYNTH_START, mode: 'audio', seconds: 4,
          check: r => {
            if (cSound(r)) return cSound(r);
            const s = r.samples, sr = r.sr;
            const ratio = (a, b) => goertzel(s, sr, 330, a * sr, b * sr) / (goertzel(s, sr, 110, a * sr, b * sr) || 1e-9);
            const start = ratio(0.0, 0.1), mid = ratio(0.47, 0.53);
            if (goertzel(s, sr, 110, 0, sr) < 0.05) return 'I can hardly hear the 110 Hz fundamental: keep the four sines in sound().';
            return start < 0.15 && mid > 0.5 ? true : `The third harmonic stays at ${f3(start)} × the first at the start and ${f3(mid)} × at the hollow point: it should start near 0.04 and reach about 0.8. Is the softmax dividing by the sum?`;
          },
          hints: ['<code>float big = z[0]; for (int k = 1; k &lt; 4; k++) if (z[k] &gt; big) big = z[k];</code>', 'then <code>harm[k] = expf(z[k] - big)</code>, add each to <code>sum</code>, and divide each by <code>sum</code>.'],
          solution: S.L9_SYNTH,
        },
        {
          say: `<p>That's the whole journey: a network you trained in the lab, its weights frozen into a C array, running
            in a sound function with no allocation. It's what happens inside Neurosonde a hundred times a second, and it would
            fit in Sleepcousonique as a place on the SP-1: 6 + 24 multiplies and four <code>tanhf</code> per 10 ms is
            nothing for a Cortex-M4F (try it with <code>render</code> and blocks of 96, from iron).</p>${words('realtime')}`,
        },
      ],
      outro: `Trained in JavaScript, played in C: a network of your own, making sound in real time.`,
    },
  ],

  playground: { bench: 'lab', lang: 'js', file: 'brain.js', starter: S.PLAY,
    about: `<p>A little Neurosonde in one page: an autoencoder learns your sounds, a constellation folds over its latent
      space, and a dream walks through it. Everything from the lessons is here: <code>synth</code>, <code>frames</code>,
      <code>spectrum</code>, <code>melFrames</code>, <code>soundBook</code>, <code>layer</code>, <code>mlp</code>,
      <code>random</code>, <code>randn</code>, <code>curve</code>, <code>dots</code>, <code>line</code>, <code>path</code>,
      <code>boundary</code>, <code>heat</code>, <code>bars</code>, <code>constellation</code>, <code>play</code>,
      <code>sound</code>, <code>fromMel</code>, <code>toC</code>. Change any number and run it again.</p>` },

  puzzles: [
    { id: 'neural-and', title: 'a neuron that says AND', bench: 'lab', lang: 'js',
      say: '<p>One neuron, two inputs that are 0 or 1. Set its knobs by hand so it says yes (over 0.9) only when both are 1.</p>',
      task: 'Choose <code>w1</code>, <code>w2</code> and <code>b</code>.',
      code: S.P_AND_START,
      check: safe(r => {
        const f = fnOf(r, 'neuron');
        if (!f) return ran(r) || 'Keep the function neuron.';
        const o = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => f(a, b));
        return o[3] > 0.9 && o.slice(0, 3).every(v => v < 0.1) ? true : `It says ${o.map(f3).join(', ')} for 00, 01, 10, 11. Both weights big, and a bias that only one input can't beat.`;
      }),
      hints: ['w1 = w2 = 10: then one input gives 10, two give 20. Where must b sit?'],
      solution: S.P_AND_START.replace('let w1 = 0, w2 = 0, b = 0', 'let w1 = 10, w2 = 10, b = -15') },
    { id: 'neural-rate', title: 'calm the learning', bench: 'lab', lang: 'js',
      say: '<p>This training run explodes. Change only the learning rate so the loss ends under 0.01 within its 60 epochs.</p>',
      task: 'Find a rate that is fast but doesn\'t overshoot.',
      code: S.P_RATE(2),
      check: safe(r => {
        if (ran(r)) return ran(r);
        const c = r.curves[0];
        if (!c) return 'Keep curve(losses).';
        if (!Number.isFinite(last(c)) || last(c) > c.values[0]) return 'Still exploding: smaller.';
        return last(c) < 0.01 ? true : `It ends at ${f3(last(c))}: a little bigger.`;
      }),
      solution: S.P_RATE(0.7) },
    { id: 'neural-softmax', title: 'softmax with a temperature', bench: 'lab', lang: 'js',
      say: '<p>Write <code>softmax(xs, temp)</code>: divide each number by temp, then e to the power of each, divided by their sum. It must not break on big numbers like [1000, 1001, 1002].</p>',
      task: 'Low temperature: the biggest takes almost all. High: nearly even.',
      code: S.P_SOFT_START,
      check: safe(r => {
        const f = fnOf(r, 'softmax');
        if (!f) return ran(r) || 'Keep the function softmax.';
        for (const [xs, t] of [[[1, 2, 3], 1], [[1000, 1001, 1002], 1], [[0.5, -1, 2], 0.05], [[0.5, -1, 2], 50]]) {
          const a = f(xs, t), b = refSoftmax(xs, t);
          if (!a || a.some(v => !Number.isFinite(v))) return `softmax([${xs}], ${t}) gave [${(a || []).map(f3)}]: subtract the biggest before Math.exp.`;
          if (a.some((v, i) => !near(v, b[i], 1e-6))) return `softmax([${xs}], ${t}) should be [${b.map(f3)}]; yours is [${a.map(f3)}].`;
        }
        return true;
      }),
      solution: S.P_SOFT },
    { id: 'neural-nearest', title: 'the nearest memory', bench: 'lab', lang: 'js',
      say: '<p>Embeddings are compared by direction, not length: <b>cosine similarity</b> is the dot product (multiply matching numbers, add up) divided by both lengths. 1 means the same direction.</p>',
      task: 'Write <code>nearest(q, keys)</code>: the index of the key with the highest cosine similarity to q.',
      code: S.P_COS_START,
      check: safe(r => {
        const f = fnOf(r, 'nearest');
        if (!f) return ran(r) || 'Keep the function nearest.';
        const keys = [[1, 0, 0], [0, 10, 0], [1, 1, 0], [0, 0, -1]];
        const tests = [[[5, 0.1, 0], 0], [[0.05, 0.4, 0], 1], [[2, 2.1, 0], 2], [[0, 0.1, -0.2], 3], [[0.3, 0.9, 0], 1]];
        for (const [q, want] of tests) if (f(q, keys) !== want) return `For q = [${q}] the nearest by direction is key ${want}; yours says ${f(q, keys)}. Divide by both lengths.`;
        return true;
      }),
      solution: S.P_COS },
    { id: 'neural-relu-c', title: 'a ReLU layer in C', bench: 'c', lang: 'c', mode: 'main',
      say: '<p>Three inputs, three ReLU neurons, weights in one flat row-major array. Print the three outputs.</p>',
      task: 'Finish <code>layer</code> so it prints <code>0.500 3.500 0.000</code>.',
      code: S.P_RELU_START,
      check: r => {
        if (cRan(r)) return cRan(r);
        const n = numbers(r.stdout).slice(-3);
        return n.length === 3 && near(n[0], 0.5, 1e-3) && near(n[1], 3.5, 1e-3) && near(n[2], 0, 1e-3) ? true : `It printed ${n.join(' ')}; I want 0.500 3.500 0.000. z starts at b[o], adds W[o * 3 + i] * x[i], and a negative z becomes 0.`;
      },
      solution: S.P_RELU },
  ],

  tests: [
    { name: 'the lab runs code, records plots and gives back your functions', run: async () => {
      const r = runLab('let w = 2\nfunction f(x) { return w * x }\ncurve([3, 2, 1])\ndots([[0, 1], [1, 2]], [0, 1])\nprint(f(4))');
      return r.ok && r.output === '8' && r.fns.f(5) === 10 && r.curves[0].values[2] === 1 && r.plane.dots[0].points.length === 2 ? true : JSON.stringify(r);
    } },
    { name: 'errors point at the line', run: async () => {
      const r = runLab('print(1)\nprint(nope)');
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'random numbers repeat run to run', run: async () => {
      const a = runLab('print(random(), randn())').output, b = runLab('print(random(), randn())').output;
      return a === b ? true : a + ' vs ' + b;
    } },
    { name: 'a layer\'s backward matches nudging', run: async () => {
      const L = layer(3, 2, 'tanh', rng(9)), x = [0.3, -0.7, 1.1], dy = [1, -0.5];
      L.forward(x); L.backward(dy);
      const lossAt = () => L.forward(x).reduce((s, v, i) => s + v * dy[i], 0);
      const h = 1e-5, w0 = L.W[1][2];
      L.W[1][2] = w0 + h; const up = lossAt(); L.W[1][2] = w0 - h; const dn = lossAt(); L.W[1][2] = w0;
      return near((up - dn) / (2 * h), L.gW[1][2], 1e-6) ? true : (up - dn) / (2 * h) + ' vs ' + L.gW[1][2];
    } },
    { name: 'the lab bench draws and the sound book is 120 frames of 16', run: async ww => {
      const el = document.createElement('div'); const b = labBench(el, ww, {});
      const r = await b.run('curve([1, 0.5])\nheat([[1, 2], [3, 4]])\nplay(synth("sine", 440, 0.1))');
      b.destroy();
      const book = soundBook();
      return r.ok && el.querySelectorAll('.nn-panel:not([style*="none"])').length === 3 && book.x.length === 120 && book.x[0].length === 16 ? true : 'panels ' + el.querySelectorAll('.nn-panel:not([style*="none"])').length;
    } },
  ],

  links: [['3Blue1Brown: neural networks', 'https://www.3blue1brown.com/topics/neural-networks'],
    ['Karpathy: micrograd (the autograd you wrote)', 'https://github.com/karpathy/micrograd'],
    ['Kingma & Welling: auto-encoding variational Bayes', 'https://arxiv.org/abs/1312.6114'],
    ['Engel et al.: DDSP', 'https://arxiv.org/abs/2001.04643'],
    ['Kohonen: self-organising maps', 'https://en.wikipedia.org/wiki/Self-organizing_map'],
    ['Ramsauer et al.: Hopfield networks is all you need', 'https://arxiv.org/abs/2008.02217']],
};

