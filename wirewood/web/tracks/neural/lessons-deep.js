// neural, the deep chapter: training that behaves, a model that survives another room, networks that run
// over time, and a network small enough for a chip. The starting code is in code-deep.js; deep.js adds
// drumBook, sweepBook, rhythmBook, conv1d and gruNet to the lab's kit.
import './deep.js';
import { numbers } from '../iron/clang.js';
import * as S from './code-deep.js';

const near = (a, b, t = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= t;
const nearAll = (a, b, t) => !!a && a.length === b.length && b.every((v, i) => near(a[i], v, t));
const f3 = x => (Number.isFinite(x) ? String(+x.toPrecision(3)) : String(x));
/** a check that calls your functions: a throw becomes a sentence */
const chk = check => (r, ctx) => {
  if (r.ok === false) return r.error || 'It stopped with a problem: the console says what.';
  try { return check(r, ctx); } catch (e) { return 'Your code stopped while I tried it: ' + (e && e.message || e); }
};
const cOk = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.ok ? null : (r.error || 'It didn\'t run to the end.'));
const lab = (say, task, code, solution, check, hints) => ({ say, task, code, solution, check: chk(check), hints });

/** three Adam steps with your function, against the same three done here */
function adamRuns(adam) {
  const s = { rate: 0.1, b1: 0.9, b2: 0.999, eps: 1e-8, t: 0, m: [0, 0], v: [0, 0] };
  const p = [1, -1], q = [1, -1], m = [0, 0], v = [0, 0];
  [[2, -50], [-1, -40], [0.5, -45]].forEach((g, k) => {
    adam(p, g.slice(), s);
    for (let i = 0; i < 2; i++) {
      m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
      q[i] -= 0.1 * (m[i] / (1 - 0.9 ** (k + 1))) / (Math.sqrt(v[i] / (1 - 0.999 ** (k + 1))) + 1e-8);
    }
  });
  return nearAll(p, q, 1e-9) ? null : `after three steps p is [${p.map(f3)}]; Adam as written gives [${q.map(f3)}]`;
}

const rmsDb = s => 10 * Math.log10(s.reduce((a, v) => a + v * v, 0) / s.length);

export default [
  // ------------------------------------------------------------------ 1
  {
    id: 'downhill', title: 'better ways downhill', minutes: 24, bench: 'lab',
    chapter: 'training for real', chapterNote: 'optimisers, rooms, time and small chips',
    blurb: 'momentum, Adam written by hand, a warm-up, a cosine and clipping',
    steps: [
      lab(`<p>Plain gradient descent has one rate for every knob. Here the loss is a <b>ravine</b>: gentle along one
        direction, a hundred times steeper along the other. A rate small enough for the steep wall crawls along the
        floor.</p><p><b>Momentum</b> gives the point some weight. It keeps a velocity: most of the old one plus the new
        gradient. Pushes that agree add up, and pushes that alternate cancel.</p>`,
      'Write the two lines of <code>momentum</code>, run, and compare the two paths.',
      S.L12_MOM_START, S.L12_MOM, r => {
        const f = r.fns.momentum;
        const s = { rate: 0.1, mu: 0.5, m: [0, 0] }, p = [1, 1];
        for (let k = 0; k < 3; k++) f(p, [1, 2], s);
        return nearAll(p, [0.575, 0.15]) || `three steps from [1, 1] with gradient [1, 2] (rate 0.1, mu 0.5) should end at [0.575, 0.15]; yours ends at [${p.map(f3)}].`;
      }, ['<code>s.m[i] = s.mu * s.m[i] + g[i]</code>', '<code>p[i] -= s.rate * s.m[i]</code>']),
      lab(`<p><b>RMSProp</b> (written for you) divides each knob's step by the typical size of its own recent gradients,
        so steep and gentle directions move at a similar pace. <b>Adam</b> does that and keeps momentum too. Both
        running averages start at zero, so the early ones are too small; dividing by <code>1 - b^t</code> corrects
        it. This is the optimiser Neurosonde trains with.</p>`,
      'Write the five lines of <code>adam</code> and watch the four rules race.',
      S.L12_ADAM_START, S.L12_ADAM, r => adamRuns(r.fns.adam) || true,
      ['The comments are the code: five lines, one each.', '<code>s.m[i] = s.b1 * s.m[i] + (1 - s.b1) * g[i]</code>']),
      lab(`<p>Optimiser bugs are nasty because the loss often still falls, only worse. The defence is a tiny case you
        can work out by hand: on the very first step, correct Adam moves every knob by almost exactly the rate, whatever
        the size of its gradient. Print the first points and see whether that holds.</p>`,
      'Two lines of this Adam are wrong. Find and fix them.',
      S.L12_BUG_START, S.L12_BUG, r => adamRuns(r.fns.adam) || true,
      ['What should <code>s.v</code> average: the gradient, or its square?', 'When does <code>s.t</code> have to be counted: before or after it is used?']),
      lab(`<p>The rate doesn't have to stay put. A <b>warm-up</b> climbs from almost nothing, while Adam's averages are
        still made of very few gradients. A <b>cosine schedule</b> then lowers it smoothly to zero, so the last steps
        settle. Many networks are trained with this shape.</p>`,
      'Write <code>rateAt</code> and compare the two loss curves.',
      S.L12_SCHED_START, S.L12_SCHED, r => {
        const f = r.fns.rateAt;
        for (const [t, want] of [[0, 0.1], [3, 0.4], [4, 0.4], [12, 0.2], [20, 0]]) {
          const got = f(t, 0.4, 4, 20);
          if (!near(got, want, 1e-9)) return `rateAt(${t}, 0.4, 4, 20) should be ${want}; yours gives ${f3(got)}.`;
        }
        return true;
      }, ['<code>if (t &lt; warm) return peak * (t + 1) / warm</code>']),
      lab(`<p>One odd example can give a huge gradient and throw the weights far from anywhere useful.
        <b>Gradient clipping</b> limits the length of the whole gradient and keeps its direction. Watch how often it
        acts: if it clips at every step it has become a second, hidden learning rate, and the real fault is elsewhere
        (a rate too high, inputs not standardised).</p>`,
      'Finish <code>clip(g, max)</code>.',
      S.L12_CLIP_START, S.L12_CLIP, r => {
        const a = [3, 4], b = [0.3, -0.4], c = [-6, 8];
        r.fns.clip(a, 1); r.fns.clip(b, 1); r.fns.clip(c, 5);
        if (!nearAll(a, [0.6, 0.8])) return `clip([3, 4], 1) should leave [0.6, 0.8]; yours leaves [${a.map(f3)}].`;
        if (!nearAll(b, [0.3, -0.4])) return 'A gradient already shorter than max must stay as it is.';
        return nearAll(c, [-3, 4]) || `clip([-6, 8], 5) should leave [-3, 4]; yours leaves [${c.map(f3)}]. Clipping each number by itself would turn the direction.`;
      }, ['<code>g[i] *= max / norm</code>, only when <code>norm &gt; max</code>']),
    ],
    outro: 'Momentum, Adam, warm-up, cosine, clipping: the lines of a real training script, and you have written them.',
  },

  // ------------------------------------------------------------------ 2
  {
    id: 'rooms', title: 'trained in one room', minutes: 22, bench: 'lab',
    blurb: 'a drum classifier meets a quiet room, and a validation score that lies',
    steps: [
      lab(`<p>The kit now has <code>drumBook()</code>: synthetic kicks, toms, snares and hats, each as sound
        (<code>.s</code>) and as 16 mel bands (<code>.x</code>). It also holds the test takes "heard from across the
        room". Before asking how a model copes, measure what changed.</p><p><b>RMS</b> is the root of the mean of the
        squares, and <code>20 * Math.log10</code> of it is the level in decibels.</p>`,
      'Write <code>rmsDb</code>. How far apart are the two rooms?',
      S.ROOM_LEVEL_START, S.ROOM_LEVEL, r => {
        const s = [0.5, -0.5, 0.5, -0.5], t = [0.1, 0.3, -0.2];
        const a = r.fns.rmsDb(s), b = r.fns.rmsDb(t);
        return (near(a, rmsDb(s), 1e-6) && near(b, rmsDb(t), 1e-6)) || `a square wave at 0.5 is ${f3(rmsDb(s))} dB; yours says ${f3(a)}.`;
      }, ['Add up <code>v * v</code>, divide by <code>s.length</code>, then <code>Math.sqrt</code>.']),
      lab(`<p>About 20 dB apart, plus more hiss. A network that only ever saw close takes has learned that level is part
        of what a kick is. <b>Augmentation</b> makes new versions of each training take that change what should not
        matter. The label stays; the model learns to ignore the difference.</p>`,
      'Fill in <code>augment</code>: a random gain and a little noise. Compare both rooms.',
      S.L13_AUG_START, S.L13_AUG, r => {
        const { narrow, wide, book, accuracy } = r.fns;
        const a = accuracy(narrow, book.far), b = accuracy(wide, book.far);
        return b >= a + 0.15 || `across the room: ${f3(a)} without augmentation, ${f3(b)} with it. The gain should reach down to about -26 dB, different for every copy.`;
      }, ['<code>Math.pow(10, -26 * random() / 20)</code> and <code>0.008 * random()</code>']),
      { quiz: { q: 'Which augmentation would hurt a kick / tom / snare / hat classifier?',
        options: ['a random gain', 'a pitch shift of up to an octave either way', 'a few milliseconds of silence in front'], answer: 1,
        why: 'Yes. Pitch is much of what separates a kick from a low tom: an octave of shift makes examples whose label is wrong. An augmentation must leave the answer unchanged.',
        wrong: { 0: 'A louder or quieter kick is still a kick.', 2: 'A hit that starts a little late is the same drum, and the detector that cuts takes is never exact.' } } },
      lab(`<p>This script augments first and splits afterwards. Its validation score looks superb and the test set
        disagrees. A copy of a held-out take is sitting in the training set, so validation is asking questions the
        model has seen. This is <b>leakage</b>, and audio invites it: copies, slices of one file, takes from one
        session.</p>`,
      'Repair <code>split</code> so that no hit has versions on both sides. Keep about a quarter for validation.',
      S.ROOM_SPLIT_START, S.ROOM_SPLIT, r => {
        const list = [];
        for (let id = 0; id < 32; id++) for (let c = 0; c < 3; c++) list.push({ id, label: id % 4 });
        const { train, valid } = r.fns.split(list);
        if (train.length + valid.length !== list.length) return 'Every take should land in exactly one of the two lists.';
        const tr = new Set(train.map(t => t.id)), va = new Set(valid.map(t => t.id));
        if ([...va].some(id => tr.has(id))) return 'Some hit still has one version in train and another in validation. Decide by t.id.';
        if (valid.length < 12 || valid.length > 40) return `Validation holds ${valid.length} of 96: aim for about a quarter.`;
        if (new Set(valid.map(t => t.label)).size < 4) return 'Validation is missing whole drums. Ids run kick, tom, snare, hat, so hold out rounds of four: Math.floor(t.id / 4).';
        return true;
      }, ['Loop over <code>takes</code> and decide by <code>t.id</code>, never by the position in the list.', '<code>Math.floor(t.id / 4) % 4 === 3</code>']),
      { quiz: { q: 'You could instead scale every take to the same RMS level before the model sees it. When is that the wrong choice?',
        options: ['when loudness is part of the answer, like telling a ghost note from an accent', 'whenever the model is small', 'when the recordings come from different rooms'], answer: 0,
        why: 'Yes. Normalising throws level away for good, which is right only if level never carries meaning. It also turns silence into loud hiss, so it needs a floor.',
        wrong: { 1: 'Removing something irrelevant helps a small model most.', 2: 'Different rooms are a reason to normalise. It does not remove their noise or reverb.' } } },
    ],
    outro: 'Measure the gap, augment what must not matter, split by the source.',
  },

  // ------------------------------------------------------------------ 3
  {
    id: 'hearing', title: 'small windows on sound', minutes: 26, bench: 'lab',
    blurb: 'a convolution that hears a chirp wherever it is, then runs block by block',
    steps: [
      lab(`<p>A dense layer has its own weight for every frame, so a sound that arrives later is new to it. A
        <b>convolution</b> slides one short list of weights, the <b>kernel</b>, along time. You may have met it on
        pictures or in a filter; a network learns the numbers.</p>`,
      'Write the inner loop, then look at what the two kernels do to a loudness curve.',
      S.L14_CONV_START, S.L14_CONV, r => {
        const y = r.fns.conv([1, 2, 4, 8], [-1, 1]);
        return nearAll(y, [1, 2, 4]) || `conv([1, 2, 4, 8], [-1, 1]) should be [1, 2, 4]; yours is [${Array.from(y).map(f3)}].`;
      }, ['<code>sum += k[j] * x[t + j]</code>']),
      lab(`<p>How much sound can one output number depend on? That is its <b>receptive field</b>. Stacking layers widens
        it, and <b>max-pooling</b> (keep the biggest of every few frames) widens it faster. If the event you want is
        longer than the field, no amount of training will let one output see it whole.</p>`,
      'Write <code>maxPool</code> and <code>field</code>, and read off the milliseconds.',
      S.L14_POOL_START, S.L14_POOL, r => {
        const p = r.fns.maxPool([[1, 0], [0, 3], [2, 1], [5, 0], [1, 1], [0, 0]], 3);
        if (JSON.stringify(p) !== '[[2,3],[5,1]]') return `maxPool in threes should give [[2, 3], [5, 1]]; yours gives ${JSON.stringify(p)}.`;
        const a = r.fns.field([[3, 1], [2, 2], [3, 1]]), b = r.fns.field([[5, 2], [3, 1]]);
        return (a === 8 && b === 9) || `field([[3,1],[2,2],[3,1]]) is 8 and field([[5,2],[3,1]]) is 9; yours: ${a} and ${b}.`;
      }, ['<code>r += (K - 1) * jump</code> and then <code>jump *= stride</code>']),
      lab(`<p><code>sweepBook()</code> gives clips with one chirp each, rising or falling. Both nets train only on chirps
        near the start. The convolutional one ends by asking each kernel "did you fire anywhere?": the biggest value
        over time. The dense one has about nine times the weights.</p>`,
      'Write <code>poolMax</code>\'s loop, then compare the two on late chirps.',
      S.L14_NET_START, S.L14_NET, r => {
        const p = r.fns.poolMax([[1, -5], [4, -2], [3, -9]]);
        if (!nearAll(p.best, [4, -2]) || !nearAll(p.where, [1, 1])) return `for frames [1,-5], [4,-2], [3,-9] the best are [4, -2] at frames [1, 1]; yours: [${p.best}] at [${p.where}].`;
        return r.fns.score(r.fns.guess, r.fns.book.late) > 0.85 || 'poolMax is right: keep the training loop as it was.';
      }, ['<code>for (let t = 1; t &lt; y.length; t++) if (y[t][c] &gt; y[b][c]) b = t</code>']),
      lab(`<p>In a plug-in the sound arrives in blocks. A <b>causal</b> convolution looks only backwards, so it can run
        live, but its first outputs in each block need the last samples of the block before. This version forgets them
        and puts zeros there: a click or a smear at every block edge.</p>`,
      'Make <code>process</code> remember in <code>history</code>. Block by block must equal the whole clip.',
      S.STREAM_START, S.STREAM_OK, r => {
        const { process, reset, whole } = r.fns;
        const x = Array.from({ length: 60 }, (_, i) => Math.cos(i * 0.7) + (i % 11) / 11), want = whole(x);
        for (const size of [16, 7, 3, 1]) {
          reset();
          const got = [];
          for (let at = 0; at < x.length; at += size) got.push(...process(x.slice(at, at + size)));
          if (!nearAll(got, want, 1e-9)) return `with blocks of ${size} it differs from the whole clip. ${size < 6 ? 'A block can be shorter than the history: keep the end of history plus block, not of the block alone.' : 'Start from history, and save the last K - 1 samples before returning.'}`;
        }
        return true;
      }, ['<code>let buf = history.concat(block)</code>', 'Before returning: <code>history = buf.slice(buf.length - (K - 1))</code>']),
      { quiz: { q: 'A kernel centred on the current frame (three back, three ahead) scores better than a causal one in training. What does it cost live?',
        options: ['nothing, the weights are the same size', 'latency: each answer has to wait for three later frames', 'it cannot be run in blocks'], answer: 1,
        why: 'Yes. Looking ahead means waiting. Offline it is free; live you pay in delay, and the plug-in has to report it to the host.',
        wrong: { 0: 'The size is the same, but the future has not arrived yet.', 2: 'It can, once the output is delayed by the lookahead.' } } },
    ],
    outro: 'One kernel reused along time, a known field, and state carried between blocks.',
  },

  // ------------------------------------------------------------------ 4
  {
    id: 'timekeeper', title: 'a network that keeps time', minutes: 22, bench: 'lab',
    blurb: 'a GRU learns a drum loop, then has to play it from its own guesses',
    steps: [
      lab(`<p>A convolution forgets whatever leaves its window. A <b>recurrent</b> cell carries a memory from step to
        step. In a <b>GRU</b> two gates, numbers from 0 to 1, decide how much of the old memory to keep and how much of
        it to consult. This is the cell that dreams in Neurosonde, shrunk to one number.</p>`,
      'Write the two gates and the new idea. See what the update bias does to the memory\'s reach.',
      S.L15_GRU_START, S.L15_GRU, r => {
        const P = { wz: 0.5, uz: -0.3, bz: 0.2, wr: 0.7, ur: 0.4, br: -0.1, wn: 1.1, un: 0.9, bn: 0.1, bhn: -0.2 };
        const sg = z => 1 / (1 + Math.exp(-z)), h = 0.3, x = -0.6;
        const z = sg(P.wz * x + P.uz * h + P.bz), rr = sg(P.wr * x + P.ur * h + P.br);
        const want = (1 - z) * Math.tanh(P.wn * x + P.bn + rr * (P.un * h + P.bhn)) + z * h;
        const got = r.fns.gruStep(h, x, P);
        return near(got, want, 1e-9) || `for one test cell the next memory is ${f3(want)}; yours is ${f3(got)}.`;
      }, ['<code>z = sigmoid(P.wz * x + P.uz * h + P.bz)</code>', '<code>n = Math.tanh(P.wn * x + P.bn + r * (P.un * h + P.bhn))</code>']),
      lab(`<p>The task: hear one step of a drum loop, predict the next. The loop repeats every 16 steps and some steps
        look alike, so the current frame alone can't say what follows. Giving the net the true frame at every step is
        called <b>teacher forcing</b>.</p>`,
      'Make <code>inputs</code> and <code>targets</code>: the same frames, one step apart, four bars long.',
      S.L15_TRAIN_START, S.L15_TRAIN, r => {
        const { inputs, targets, frames } = r.fns;
        if (!inputs.length || inputs.length !== targets.length) return 'inputs and targets need the same number of steps.';
        if (!nearAll(inputs[1], frames[1]) || !nearAll(targets[0], frames[1])) return 'The target for each step is the frame that comes next: targets[t] is frames[t + 1].';
        return r.fns.losses.at(-1) < 0.1 || 'The GRU has not learned the loop yet: use the first four bars (63 pairs).';
      }, ['<code>frames.slice(0, 63)</code> and <code>frames.slice(1, 64)</code>']),
      lab(`<p>Now <b>dreaming</b>: after one true bar, take the net's own guess as its next input. Each small error
        becomes part of what it hears. The starting code still feeds it the real loop, so its score flatters it.</p>`,
      'Feed the dream its own guess, and compare the first bar with the fourth.',
      S.L15_DREAM_START, S.L15_DREAM, r => {
        const { dream, frames } = r.fns;
        let calls = [];
        dream({ start() {}, next(x) { calls.push(x); return [calls.length, 0, 0, 0, 0, 0, 0, 0]; } }, 4);
        const tail = calls.slice(16);
        if (tail.length !== 4) return `after the 16 warm-up frames, dream(net, 4) should call net.next four times; it called it ${tail.length} times.`;
        return tail.every((x, i) => x[0] === 16 + i) || 'After the warm-up, each input should be the guess from the step before, not frames[t].';
      }, ['<code>guess = net.next(guess)</code>']),
      { quiz: { q: 'The next-step error with teacher forcing is tiny, but the dream falls apart after a bar. What is the fair thing to report?',
        options: ['the next-step error, since that is what it was trained on', 'how the free-running output holds up over the length you will use it', 'the training loss at the last epoch'], answer: 1,
        why: 'Yes. A model used on its own output has to be judged that way. Training on some of its own guesses, or on longer unrolls, can help; measure it.',
        wrong: { 0: 'It hides the failure you just heard.', 2: 'It is the same number, and on training data.' } } },
    ],
    outro: 'Carry state, predict one step, and judge a generator by what it does alone.',
  },

  // ------------------------------------------------------------------ 5
  {
    id: 'pocket', title: 'ship it small', minutes: 30, bench: 'lab',
    blurb: 'int8 weights, integer arithmetic in C, a time budget, and a drum net with a label on the box',
    steps: [
      lab(`<p>A trained weight is a float, four bytes. <b>Quantising</b> stores it as a whole number from -128 to 127 (an
        <b>int8</b>, one byte) plus one shared <b>scale</b>, and a <b>zero point</b> saying which level means 0. Values
        outside the range stick at the ends.</p>`,
      'Write <code>quantise</code> and <code>dequantise</code>.',
      S.L17_QUANT_START, S.L17_QUANT, r => {
        const { quantise: q, dequantise: d } = r.fns;
        if (q(1, 0.5, 3) !== 5 || d(5, 0.5, 3) !== 1) return `with scale 0.5 and zero 3, 1 is level 5 and level 5 is 1; yours: ${q(1, 0.5, 3)} and ${d(5, 0.5, 3)}.`;
        return (q(1000, 0.5, 0) === 127 && q(-1000, 0.5, 0) === -128) || 'Keep levels inside -128 to 127.';
      }, ['<code>Math.round(x / scale) + zero</code>. The clamp to int8 is already there.']),
      lab(`<p>How few bits can a weight have before the model notices? Nobody can tell you for your model: you measure.
        The accuracy is often flat for a while and then falls off.</p>`,
      'Write the rounding in <code>roundTo</code> and read the bars from 8 bits down to 2.',
      S.L17_BITS_START, S.L17_BITS, r => {
        const y = r.fns.roundTo([0.7, -0.33, 0.1, 0], 4);
        return nearAll(y, [0.7, -0.3, 0.1, 0]) || `at 4 bits the biggest weight 0.7 sets a step of 0.1: [0.7, -0.33, 0.1, 0] becomes [0.7, -0.3, 0.1, 0]; yours: [${Array.from(y).map(f3)}].`;
      }, ['<code>values.map(v =&gt; Math.round(v / scale) * scale)</code>']),
      { say: `<p>Small chips can go further and do the whole pass in integers. Products of int8s add up in a 32-bit
          total. Then the total is rescaled to the next layer's levels by a whole-number multiply and a shift, which
          stands in for a fraction like 0.00738.</p>`,
        task: 'Write the accumulate loop and the rescale. The int8 answers should match the float network on almost every take.',
        bench: 'c', lang: 'c', mode: 'main', code: S.L17_FIXED_START, solution: S.L17_FIXED,
        check: r => {
          if (cOk(r)) return cOk(r);
          const agree = /agree (\d+) of 12/.exec(r.stdout), sum = /hidden sum (-?\d+)/.exec(r.stdout);
          if (!agree || !sum) return 'Keep the two printf lines at the end of main.';
          const want = hiddenSum();
          if (+sum[1] !== want) return `The hidden levels add up to ${sum[1]}; the exact integer pass gives ${want}. Check the loop over 16 inputs and the rounding shift.`;
          return +agree[1] >= 11 || `It agrees on ${agree[1]} of 12: check layer 1.`;
        },
        hints: ['<code>acc += W1[o * 16 + i] * x[i];</code>', 'The rescale line is written out in the comment.'] },
      lab(`<p>Will it run in time? Count <b>multiply-adds</b>, one per weight used, and turn them into milliseconds with a
        guess at cycles each. The 10 here is a cautious assumption for plain C with float weights on a Cortex-M4F, not a
        measurement. An estimate tells you what is hopeless; only timing on the chip tells you what fits.</p>`,
      'Write <code>macs</code> and <code>millis</code> and compare three networks with a 10 ms hop.',
      S.L17_BUDGET_START, S.L17_BUDGET, r => {
        const a = r.fns.macs([4, 3, 2]), t = r.fns.millis([100, 100], 10, 100);
        if (a !== 18) return `[4, 3, 2] has 4*3 + 3*2 = 18 multiply-adds; yours says ${a}.`;
        return near(t, 1) || `10000 multiply-adds at 10 cycles on 100 MHz take 1 ms; yours says ${f3(t)}.`;
      }, ['A MHz is a thousand cycles each millisecond.']),
      lab(`<p>The capstone: a drum net you would hand to someone. The script trains on augmented takes, rounds the
        weights to int8, measures, and prints a <b>model card</b>: what the model is for, what it learned from and where
        it fails. Every number on the card comes from the code, measured on the rounded weights.</p>`,
      'Write <code>augment</code> and fill in the card. Reach 0.75 or better across the room.',
      S.SHIP_START, S.SHIP_OK, r => {
        const { card, close, far, recalls, book, net, data } = r.fns;
        if (!(far >= 0.75)) return `Across the room it scores ${f3(far)}. Make augment change level widely (down to about -26 dB) and add a little noise.`;
        if (!(close >= 0.7)) return `Close takes fell to ${f3(close)}: the augmentation is too rough.`;
        if (!near(card.close, close, 0.005) || !near(card.far, far, 0.005)) return 'card.close and card.far should be the measured numbers: use the variables close and far.';
        const worst = book.names[recalls.indexOf(Math.min(...recalls))];
        if (card.worst !== worst) return `card.worst should name the drum with the lowest recall in this run (${worst}).`;
        const bytes = net.layers.reduce((n, L) => n + L.W.length * L.W[0].length, 0);
        if (card.bytes !== bytes) return `card.bytes: one byte for each weight. ${net.layers.map(L => L.W.length + ' x ' + L.W[0].length).join(' and ')}.`;
        return (String(card.data).length > 20 && String(card.fails).length > 20) || 'Say in a sentence each what it learned from, and where it fails.';
      }, ['<code>s.map(v =&gt; gain * v + hiss * randn())</code>', '<code>book.names[recalls.indexOf(Math.min(...recalls))]</code>']),
    ],
    outro: 'Trained, tested in another room, shrunk, timed and labelled. That is a model someone else can use.',
  },
];

/** every hidden level of the twelve takes added up, by the same integer rule the C uses */
export function hiddenSum() {
  let sum = 0;
  for (const x of S.Q.xs) for (let o = 0; o < 12; o++) {
    let acc = S.Q.b1[o];
    for (let i = 0; i < 16; i++) acc += S.Q.W1[o * 16 + i] * x[i];
    sum += Math.max(0, Math.min(127, Math.floor((acc * S.Q.m1 + 16384) / 32768)));
  }
  return sum;
}
