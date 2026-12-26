// signal, chapter 2 "going deep", second half: the audio graph, the clock, the audio thread, the page and its faults, a piece.
import { equal, esc, isFn, lab, midi, near, pitched, say, take } from './checks.js';
import { bright, dB, freqIn, goertzel, lateness, mtof, peakIn, rmsIn } from './deep.js';
import { PretendParam } from './param.js';

const SR = 48000;
const ms = s => (s * 1000).toFixed(s < 0.01 ? 1 : 0) + ' ms';
const jumpOf = s => { let j = 0; for (let i = 1; i < s.length; i++) j = Math.max(j, Math.abs(s[i] - s[i - 1])); return j; };

// a voice the clock lesson uses again and again
const BLIP = `function blip(m, when) {
  let osc = ctx.createOscillator()
  let amp = ctx.createGain()
  osc.frequency.value = mtof(m)
  amp.gain.setValueAtTime(0.4, when)
  amp.gain.linearRampToValueAtTime(0, when + 0.06)
  osc.connect(amp).connect(ctx.destination)
  osc.start(when)
  osc.stop(when + 0.06)
}
`;

export const deep2 = [
  // ---------------------------------------------------------------- the graph
  {
    id: 'graph', title: 'wires and ramps', minutes: 28, bench: 'lab',
    blurb: 'oscillator, filter, gain: the browser\'s own modular, clicks and their cure, an envelope made of ramps',
    steps: [
      {
        say: `<p>The browser has a modular synth inside. You make <b>nodes</b> and plug them into each other, and they run on their own.</p>
          <pre>let osc = ctx.createOscillator()   // makes a wave\nlet amp = ctx.createGain()         // turns it up or down\nosc.connect(amp)\namp.connect(ctx.destination)       // the speakers</pre>
          <p><code>start(when)</code> and <code>stop(when)</code> take times on the clock of <code>ctx</code>, in seconds. A knob on a node is
          an <b>AudioParam</b>, and <code>knob.value = 0.2</code> sets it.</p>`,
        task: `This sawtooth goes to the speakers at full strength. Put a gain in between and set it to 0.2.`,
        code: `let osc = ctx.createOscillator()\nosc.type = 'sawtooth'\nosc.frequency.value = 110\n\nosc.connect(ctx.destination)\n\nosc.start(0)\nosc.stop(1)\n`,
        check: lab(r => {
          if (!r.starts.some(s => s.kind === 'osc') || !r.samples) return 'Nothing sounds: is there an unbroken path from osc to ctx.destination, and is osc started?';
          const p = peakIn(r.samples, 0.2, 0.8);
          if (p > 0.6) return `The peak is still ${p.toFixed(2)}. If the old wire from osc to ctx.destination is still there, the full signal goes past your gain.`;
          return p > 0.12 && p < 0.32 ? true : `The peak is ${p.toFixed(2)}; with a gain of 0.2 it should be about 0.2.`;
        }),
        hints: ['<code>amp.gain.value = 0.2</code>', 'Two wires: osc to amp, amp to ctx.destination. And take the old one out.'],
        solution: `let osc = ctx.createOscillator()\nosc.type = 'sawtooth'\nosc.frequency.value = 110\n\nlet amp = ctx.createGain()\namp.gain.value = 0.2\n\nosc.connect(amp)\namp.connect(ctx.destination)\n\nosc.start(0)\nosc.stop(1)\n`,
      },
      {
        say: `<p>You can write a knob's future down in advance. That is <b>automation</b>:</p>
          <pre>knob.setValueAtTime(200, 0)               // be 200 at 0 s\nknob.exponentialRampToValueAtTime(6000, 2) // reach 6000 at 2 s</pre>
          <p>There is a <code>linearRampToValueAtTime</code> too. A linear ramp adds the same amount each moment. An exponential one multiplies, so
          every octave takes the same time, and that is how ears hear a sweep. It can't go to 0, because no multiplying gets you there.</p>
          <p>A <code>BiquadFilter</code> of type <code>'lowpass'</code> lets through what is below its <code>frequency</code>.
          <code>connect</code> gives back the node you connected to, so wires can be written as one chain.</p>`,
        task: `Open the filter from 200 Hz at the start to 6000 Hz at 2 seconds.`,
        code: `let osc = ctx.createOscillator()\nlet low = ctx.createBiquadFilter()\nlet amp = ctx.createGain()\n\nosc.type = 'sawtooth'\nosc.frequency.value = 55\nlow.type = 'lowpass'\nlow.frequency.value = 200\namp.gain.value = 0.25\n\n// your turn: automate low.frequency\n\nosc.connect(low).connect(amp).connect(ctx.destination)\nosc.start(0)\nosc.stop(2.2)\n`,
        check: lab(r => {
          if (!r.samples) return 'Nothing sounds.';
          const b = [0.05, 0.6, 1.2, 1.8].map(t => bright(r.samples, t, t + 0.2));
          if (b[3] < b[0] * 1.8) return `The end is hardly brighter than the beginning (${b[0].toFixed(3)} and ${b[3].toFixed(3)} on my brightness meter). Did the ramp get a value and a time?`;
          if (b[0] > 0.06) return 'It is bright from the start: it should begin at 200 Hz.';
          return b[1] > b[0] && b[2] > b[1] && b[3] > b[2] ? true : 'It gets brighter in a jump, not in a glide: use one of the ramps.';
        }),
        hints: ['Two lines: a <code>setValueAtTime</code> for where it starts, then the ramp for where it goes.'],
        solution: `let osc = ctx.createOscillator()\nlet low = ctx.createBiquadFilter()\nlet amp = ctx.createGain()\n\nosc.type = 'sawtooth'\nosc.frequency.value = 55\nlow.type = 'lowpass'\nlow.frequency.value = 200\namp.gain.value = 0.25\n\nlow.frequency.setValueAtTime(200, 0)\nlow.frequency.exponentialRampToValueAtTime(6000, 2)\n\nosc.connect(low).connect(amp).connect(ctx.destination)\nosc.start(0)\nosc.stop(2.2)\n`,
      },
      {
        say: `<p>Run this and listen to the ends of the notes. They tick. The picture on the right shows why: the wave was somewhere high up, and one
          sample later it is nothing. A speaker can't do that quietly. A jump holds every frequency at once, and you hear it as a <b>click</b>.</p>
          <p>The cure is to let the level fall over a few milliseconds. 5 to 10 ms is too short to hear as a fade and long
          enough to take the click away.</p>`,
        task: `Give each note a ramp of about 10 ms at both ends. Keep the notes as loud as they are in between. The sharpest jump should come
          below 0.03.`,
        zoom: true,
        code: `function beep(freq, at, secs) {\n  let osc = ctx.createOscillator()\n  let amp = ctx.createGain()\n  osc.frequency.value = freq\n  amp.gain.value = 0.4\n  osc.connect(amp).connect(ctx.destination)\n  osc.start(at)\n  osc.stop(at + secs)\n}\n\nbeep(101, 0, 0.3)\nbeep(136, 0.4, 0.3)\nbeep(121, 0.8, 0.3)\nbeep(91, 1.2, 0.3)\n`,
        check: lab(r => {
          if (!r.samples || r.starts.length < 4) return 'Keep the four beeps.';
          const lv = [0, 0.4, 0.8, 1.2].map(t => peakIn(r.samples, t + 0.05, t + 0.24));
          if (lv.some(x => x < 0.3)) return `In the middle the notes should stay at 0.4; I measure ${lv.map(x => x.toFixed(2)).join(', ')}. Long fades take the body away: hold the level until just before the end.`;
          return r.jump.jump < 0.03 ? true : `The sharpest jump is ${r.jump.jump.toFixed(2)}, at ${(r.jump.at / SR).toFixed(3)} s. Is the gain really at 0 when that note starts, or when it stops?`;
        }),
        hints: ['Four instructions for <code>amp.gain</code>: 0 at <code>at</code>, ramp to 0.4 at <code>at + 0.01</code>, 0.4 at <code>at + secs - 0.01</code>, ramp to 0 at <code>at + secs</code>.',
          'The third one looks useless, but a ramp starts at the instruction before it. Without it the fall begins right after the attack.'],
        solution: `function beep(freq, at, secs) {\n  let osc = ctx.createOscillator()\n  let amp = ctx.createGain()\n  osc.frequency.value = freq\n  amp.gain.setValueAtTime(0, at)\n  amp.gain.linearRampToValueAtTime(0.4, at + 0.01)\n  amp.gain.setValueAtTime(0.4, at + secs - 0.01)\n  amp.gain.linearRampToValueAtTime(0, at + secs)\n  osc.connect(amp).connect(ctx.destination)\n  osc.start(at)\n  osc.stop(at + secs)\n}\n\nbeep(101, 0, 0.3)\nbeep(136, 0.4, 0.3)\nbeep(121, 0.8, 0.3)\nbeep(91, 1.2, 0.3)\n`,
      },
      {
        say: `<p>A fade that should start at 1.5 seconds. Run it: it starts at once.</p>
          <p>A ramp has an end but no beginning of its own. It starts from the instruction <b>before</b> it on that knob, wherever that is. Here that is the
          one at 0. This is the most common surprise in Web Audio.</p>`,
        task: `Let the tone stay at full level until 1.5 s and then fade to nothing at 2 s.`,
        code: `let osc = ctx.createOscillator()\nlet amp = ctx.createGain()\nosc.frequency.value = 220\nosc.connect(amp).connect(ctx.destination)\n\namp.gain.setValueAtTime(0.4, 0)\namp.gain.linearRampToValueAtTime(0, 2)\n\nosc.start(0)\nosc.stop(2)\n`,
        check: lab(r => {
          if (!r.samples) return 'Nothing sounds.';
          const p = t => peakIn(r.samples, t - 0.02, t + 0.02), a = p(0.1), b = p(1.42), c = p(1.75);
          if (a < 0.3) return 'The beginning should be at 0.4.';
          if (b < 0.37) return `Just before 1.5 s it has already fallen to ${b.toFixed(2)}. Put an instruction at 1.5 for the ramp to start from.`;
          if (c > 0.3) return `At 1.75 s it should be about half way down; it is ${c.toFixed(2)}.`;
          return p(1.975) < 0.08 && c > 0.08 ? true : 'It should be a fade from 1.5 to 2, not a jump.';
        }),
        hints: ['<code>amp.gain.setValueAtTime(0.4, 1.5)</code>, between the two lines that are there.'],
        solution: `let osc = ctx.createOscillator()\nlet amp = ctx.createGain()\nosc.frequency.value = 220\nosc.connect(amp).connect(ctx.destination)\n\namp.gain.setValueAtTime(0.4, 0)\namp.gain.setValueAtTime(0.4, 1.5)\namp.gain.linearRampToValueAtTime(0, 2)\n\nosc.start(0)\nosc.stop(2)\n`,
      },
      {
        say: `<p>Now the envelope every synth has, <b>ADSR</b>:</p>
          <ul><li><b>attack</b>: seconds to rise from 0 to the top</li><li><b>decay</b>: seconds to fall to the sustain level</li>
          <li><b>sustain</b>: a level, not a time; it stays there while the key is down</li><li><b>release</b>: seconds to fall to 0 after the key goes up</li></ul>
          <p>Because the function gets a knob, the same envelope can open a filter as well as a gain. For a rounder fall there is
          <code>knob.setTargetAtTime(goal, at, c)</code>: it glides towards the goal and after <code>c</code> seconds has done 63% of the way. It never
          quite arrives.</p>`,
        task: `Finish <code>adsr</code>. The top is 1. The key goes up at <code>at + hold</code>.`,
        code: `function adsr(knob, at, hold, a, d, s, r) {\n  knob.setValueAtTime(0, at)\n  knob.linearRampToValueAtTime(1, at + a)\n  // your turn: decay, sustain, release\n}\n\nfunction pad(m, at) {\n  let osc = ctx.createOscillator()\n  let amp = ctx.createGain()\n  let out = ctx.createGain()\n  osc.type = 'triangle'\n  osc.frequency.value = mtof(m)\n  out.gain.value = 0.25\n  osc.connect(amp).connect(out).connect(ctx.destination)\n  adsr(amp.gain, at, 0.8, 0.05, 0.2, 0.4, 0.5)\n  osc.start(at)\n  osc.stop(at + 1.3)\n}\n\npad(57, 0)\npad(64, 0.5)\npad(60, 1)\n`,
        wants: ['adsr'],
        check: lab(r => {
          const k = new PretendParam(0);
          r.got.adsr(k, 1, 1, 0.1, 0.2, 0.5, 0.4);
          const v = t => k.at(t), f = x => x.toFixed(2);
          if (!near(v(1.05), 0.5, 0.06) || v(1.1) < 0.95) return 'Keep the attack as it was: from 0 to 1 in a seconds.';
          if (v(1.29) > 0.62 || v(1.29) < 0.42) return `With a decay of 0.2 to a sustain of 0.5, just before 1.3 s it should be near 0.5; it is ${f(v(1.29))}.`;
          if (!near(v(1.2), 0.75, 0.16)) return `Half way through the decay it is ${f(v(1.2))}; I expected something around 0.75.`;
          if (!near(v(1.6), 0.5, 0.04) || !near(v(1.97), 0.5, 0.05)) return `While the key is down it should stay at 0.5. At 1.6 s it is ${f(v(1.6))}, at 1.97 s ${f(v(1.97))}. A ramp starts at the instruction before it: pin the level at <code>at + hold</code> first.`;
          if (v(2.2) > 0.42 || v(2.2) < 0.03) return `Half way through the release it is ${f(v(2.2))}; I expected something around 0.25.`;
          return v(2.41) < 0.03 ? true : `When the release is over it should be 0; it is ${f(v(2.41))}.`;
        }),
        hints: ['The decay is a ramp to <code>s</code>, arriving at <code>at + a + d</code>.', 'Then <code>setValueAtTime(s, at + hold)</code>, and a ramp to 0 at <code>at + hold + r</code>.'],
        solution: `function adsr(knob, at, hold, a, d, s, r) {\n  knob.setValueAtTime(0, at)\n  knob.linearRampToValueAtTime(1, at + a)\n  knob.linearRampToValueAtTime(s, at + a + d)\n  knob.setValueAtTime(s, at + hold)\n  knob.linearRampToValueAtTime(0, at + hold + r)\n}\n\nfunction pad(m, at) {\n  let osc = ctx.createOscillator()\n  let amp = ctx.createGain()\n  let out = ctx.createGain()\n  osc.type = 'triangle'\n  osc.frequency.value = mtof(m)\n  out.gain.value = 0.25\n  osc.connect(amp).connect(out).connect(ctx.destination)\n  adsr(amp.gain, at, 0.8, 0.05, 0.2, 0.4, 0.5)\n  osc.start(at)\n  osc.stop(at + 1.3)\n}\n\npad(57, 0)\npad(64, 0.5)\npad(60, 1)\n`,
      },
      {
        say: `<p>A wire can also go into a knob. Then the signal is added to the knob's value, all the time. A slow oscillator into a frequency is
          <b>vibrato</b>; a slow oscillator is called an LFO.</p>
          <p>An oscillator swings between −1 and 1. One hertz up and down is nothing, so a gain between them sets the depth: a gain of 8 makes it
          −8 to 8 hertz.</p>`,
        task: `Let the pitch swing 5 times per second, 8 Hz up and down around 440. The LFO itself shouldn't go to the speakers.`,
        code: `let osc = ctx.createOscillator()\nlet amp = ctx.createGain()\nosc.frequency.value = 440\namp.gain.value = 0.25\nosc.connect(amp).connect(ctx.destination)\nosc.start(0)\nosc.stop(2)\n\nlet lfo = ctx.createOscillator()\nlet depth = ctx.createGain()\n// your turn: set them, wire them, start the lfo\n`,
        check: lab(r => {
          const s = r.samples;
          if (!s || s.length < SR * 1.5) return 'The tone should last two seconds.';
          const f = []; for (let t = 0.1; t < 1.7; t += 0.02) f.push(freqIn(s, t, t + 0.04));
          const lo = Math.min(...f), hi = Math.max(...f), mid = (lo + hi) / 2;
          if (hi - lo < 2) return `The pitch stands still at ${mid.toFixed(0)} Hz. Is the lfo started, and is depth connected to <code>osc.frequency</code>?`;
          if (!near(mid, 440, 6)) return `It swings around ${mid.toFixed(0)} Hz instead of 440: leave the 440 in osc.frequency.value; the LFO is added to it.`;
          if (hi - lo < 9 || hi - lo > 22) return `The pitch moves between ${lo.toFixed(0)} and ${hi.toFixed(0)} Hz. For 8 up and 8 down, set the gain called depth to 8.`;
          let turns = 0; for (let i = 1; i < f.length; i++) if (f[i - 1] < mid && f[i] >= mid) turns++;
          if (turns < 6 || turns > 10) return `I count about ${(turns / 1.6).toFixed(1)} swings per second; I wanted 5.`;
          return peakIn(s, 0, 2) < 0.4 ? true : 'It got much louder: the LFO is probably connected to the speakers as well.';
        }),
        hints: ['<code>lfo.frequency.value = 5</code> and <code>depth.gain.value = 8</code>.', '<code>lfo.connect(depth).connect(osc.frequency)</code>, and don\'t forget <code>lfo.start(0)</code>.'],
        solution: `let osc = ctx.createOscillator()\nlet amp = ctx.createGain()\nosc.frequency.value = 440\namp.gain.value = 0.25\nosc.connect(amp).connect(ctx.destination)\nosc.start(0)\nosc.stop(2)\n\nlet lfo = ctx.createOscillator()\nlet depth = ctx.createGain()\nlfo.frequency.value = 5\ndepth.gain.value = 8\nlfo.connect(depth).connect(osc.frequency)\nlfo.start(0)\nlfo.stop(2)\n`,
      },
      {
        say: `<p>On a real keyboard you don't know <code>hold</code> beforehand. The key goes down and you schedule attack and decay. The key goes up when it
          goes up, perhaps in the middle of the attack, with the decay still written in the knob's future.</p>`,
        quiz: { q: 'The key goes up at <code>now</code>, half way through a slow attack. What do you tell the gain?',
          options: ['<code>linearRampToValueAtTime(0, now + r)</code>',
            '<code>setValueAtTime(0, now)</code>',
            '<code>cancelScheduledValues(now)</code>, then <code>setValueAtTime</code> with the level it has at <code>now</code>, then the ramp to 0',
            '<code>cancelScheduledValues(now)</code>, then the ramp to 0'], answer: 2,
          why: 'Yes. Clear the future, pin the level where it is, then fall from there. The level now is <code>knob.value</code>, or you work it out from the envelope.',
          wrong: { 0: 'The attack and the decay are still in the timeline, so the ramp starts from them, not from now.', 1: 'From half way up to 0 in one sample: that is the click from before.',
            3: 'Closer. But the ramp to the top was cancelled along with the rest, so the instruction before yours is the 0 at the start of the note, and the level jumps to a place on that new line.' } },
      },
    ],
    outro: `Nodes, wires, and a timeline for every knob. When a ramp does something odd, ask what the instruction before it is.`,
  },

  // ---------------------------------------------------------------- the clock
  {
    id: 'clock', title: 'keeping time', minutes: 26, bench: 'lab',
    blurb: 'why timers drift, a look-ahead scheduler, swing and tempo changes that hold',
    steps: [
      {
        say: `<p>Thirty-two notes, each 125 ms after the last. Run it and look at the bars at the bottom right: every bar is how late a note is.</p>
          <p>A timer fires "not before 125 ms". It is always a little late, and the next wait starts counting from there. The small delays add up:
          the beat <b>drifts</b>. <code>ctx.currentTime</code> doesn't. It counts the samples that go to the speakers.</p>
          <p class="aside">In the lab, time is pretend: timers are late the way a busy page's are, but by the same amounts every time you run.
          On your own pages the numbers will differ.</p>`,
        task: `Measure it. In the loop, work out how many seconds note <code>k</code> is behind <code>start + k * 0.125</code>, and keep the largest in
          <code>worst</code>.`,
        grid: 0.125,
        code: `const wait = ms => new Promise(ok => setTimeout(ok, ms))\n\nlet start = ctx.currentTime\nlet worst = 0\n\nfor (let k = 0; k < 32; k++) {\n  note(k % 4 === 0 ? 72 : 60, 0.05)\n  // your turn: how late is this one?\n\n  await wait(125)\n}\nprint('worst:', Math.round(worst * 1000), 'ms')\n`,
        wants: ['worst'],
        check: lab(r => {
          if (r.tones.length !== 32) return `${r.tones.length} notes; keep 32.`;
          const w = r.got.worst, real = Math.max(...lateness(r.tones, 0.125));
          if (typeof w !== 'number' || w !== w) return `worst is ${say(String(w))}; it should be a number of seconds.`;
          if (w === 0) return 'worst is still 0.';
          if (near(w, real * 1000, 2)) return 'You measured milliseconds; keep worst in seconds, the print line turns it into ms.';
          return near(w, real, 0.002) ? true : `You measured ${ms(w)}; I measured ${ms(real)}. Compare <code>ctx.currentTime</code> with <code>start + k * 0.125</code>, before the wait.`;
        }),
        hints: ['<code>let late = ctx.currentTime - (start + k * 0.125)</code>', '<code>if (late > worst) worst = late</code>, or <code>worst = Math.max(worst, late)</code>.'],
        solution: `const wait = ms => new Promise(ok => setTimeout(ok, ms))\n\nlet start = ctx.currentTime\nlet worst = 0\n\nfor (let k = 0; k < 32; k++) {\n  note(k % 4 === 0 ? 72 : 60, 0.05)\n  let late = ctx.currentTime - (start + k * 0.125)\n  worst = Math.max(worst, late)\n\n  await wait(125)\n}\nprint('worst:', Math.round(worst * 1000), 'ms')\n`,
      },
      {
        say: `<p>The timer is sloppy and awake. The audio clock is exact, but it can only do what you scheduled in advance. So let each do what it is good at. The
          timer wakes up often, about every 25 ms, and asks one question: <i>which notes are due within the next 0.1 seconds?</i> Those it hands to the audio
          clock, with their exact time.</p>
          <p>This is a <b>look-ahead scheduler</b>. Most sequencers on the web work like this. If the timer is 60 ms late, nobody hears it: the notes for
          that moment were already handed over.</p>
          <p><code>setInterval(f, 25)</code> calls f again and again until <code>clearInterval</code>. <code>while (…)</code> repeats as long as its question is
          true.</p>`,
        task: `Write the inside of <code>tick</code>: while <code>next</code> is less than <code>ahead</code> seconds away, blip and move
          <code>next</code> on by 0.125.`,
        grid: 0.125,
        code: BLIP + `\nlet next = 0.1      // when the next note sounds\nlet k = 0\nlet ahead = 0.1\n\nfunction tick() {\n  // your turn: while ( ... ) {\n  //   blip(k % 4 === 0 ? 72 : 60, next)\n  //   and move next and k on\n  // }\n  if (k >= 32) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
        check: lab(r => {
          const s = r.starts;
          if (!s.length) return 'Nothing has started yet.';
          if (s.length < 32) return `${s.length} notes; I expected at least 32. One per tick isn't always enough: that is why it is a <code>while</code>.`;
          const first = s.slice(0, 32), worst = Math.max(...lateness(first, 0.125)), late = first.filter(e => e.at - e.asked > 1e-4).length;
          if (late) return `${late} notes were asked for when their time had already passed. Compare next with <code>ctx.currentTime + ahead</code>.`;
          if (worst > 0.001 || !near(first[31].at - first[0].at, 31 * 0.125, 0.001)) return `The notes are off by up to ${ms(worst)}. Give blip the time <code>next</code>, and add exactly 0.125 to it each time.`;
          const early = Math.max(...first.map(e => e.at - e.called));
          return early < 0.3 ? true : `Perfect timing, but some notes were handed over ${early.toFixed(1)} s in advance. Then a tempo knob would only be heard after that. Stay within <code>ahead</code>.`;
        }),
        hints: ['<code>while (next &lt; ctx.currentTime + ahead) {</code>', 'Inside: the blip, <code>next = next + 0.125</code>, <code>k++</code>.'],
        solution: BLIP + `\nlet next = 0.1      // when the next note sounds\nlet k = 0\nlet ahead = 0.1\n\nfunction tick() {\n  while (next < ctx.currentTime + ahead) {\n    blip(k % 4 === 0 ? 72 : 60, next)\n    next = next + 0.125\n    k++\n  }\n  if (k >= 32) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
      },
      {
        say: `<p>A bug hunt. After sixteen notes the tempo goes up: the gap becomes 0.1 instead of 0.125. Run it and look at the notes around 2 seconds.</p>
          <p>This version works out each time from the beginning: <code>start + k * gap</code>. Change <code>gap</code>, and you change where all
          the <i>earlier</i> notes would have been as well. Note 16 is suddenly due at 1.7 s, and it is already 2.</p>`,
        task: `Repair the scheduler: sixteen notes 0.125 apart, then sixteen 0.1 apart, without a clump or a hole.`,
        code: BLIP + `\nlet start = 0.1\nlet gap = 0.125\nlet k = 0\n\nfunction tick() {\n  while (k < 32 && start + k * gap < ctx.currentTime + 0.1) {\n    blip(k % 4 === 0 ? 72 : 60, start + k * gap)\n    k++\n    if (k === 16) gap = 0.1\n  }\n  if (k === 32) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
        check: lab(r => {
          const t = r.starts.map(s => s.at);
          if (t.length !== 32) return `${t.length} notes; I expected 32.`;
          const g = t.slice(1).map((x, i) => x - t[i]);
          const clump = g.findIndex(x => x < 0.09);
          if (clump >= 0) return `Notes ${clump} and ${clump + 1} are ${ms(Math.max(0, g[clump]))} apart: a clump. Keep the time of the next note in a name of its own, and add one gap to it after each note.`;
          const a = g.slice(0, 15), b = g.slice(16);
          if (a.some(x => !near(x, 0.125, 1e-3))) return 'The first sixteen should stay 0.125 apart.';
          if (b.some(x => !near(x, 0.1, 1e-3))) return `After the change the gaps should be 0.1; I measure ${b.map(x => x.toFixed(3)).slice(0, 4).join(', ')}…`;
          return near(g[15], 0.125, 1e-3) || near(g[15], 0.1, 1e-3) ? true : `Between the two tempos there is a gap of ${ms(g[15])}.`;
        }),
        hints: ['Use the scheduler of the last step: <code>let next = 0.1</code>, and <code>next = next + gap</code> after each blip.'],
        solution: BLIP + `\nlet next = 0.1\nlet gap = 0.125\nlet k = 0\n\nfunction tick() {\n  while (k < 32 && next < ctx.currentTime + 0.1) {\n    blip(k % 4 === 0 ? 72 : 60, next)\n    next = next + gap\n    k++\n    if (k === 16) gap = 0.1\n  }\n  if (k === 32) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
      },
      {
        say: `<p><b>Swing</b> means that every second step comes late, on purpose. The pair together keeps its length; only the middle moves. With steps
          <code>gap</code> long, a swing of one third puts the second step at two thirds of the pair: the feel of triplets.</p>
          <p>One rule keeps you out of trouble: the grid stays straight, and the swing is added at the last moment, only to the time you hand to the
          audio clock.</p>`,
        task: `Write <code>swing(k, gap, amount)</code>: the extra seconds for step <code>k</code>. Even steps get 0, odd steps
          <code>amount</code> times <code>gap</code>. Then use it.`,
        code: BLIP + `\nfunction swing(k, gap, amount) {\n  return 0\n}\n\nlet next = 0.1\nlet gap = 0.15\nlet k = 0\n\nfunction tick() {\n  while (k < 24 && next < ctx.currentTime + 0.1) {\n    blip(k % 2 === 0 ? 72 : 65, next)\n    next = next + gap\n    k++\n  }\n  if (k === 24) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
        wants: ['swing'],
        check: lab(r => {
          const f = r.got.swing;
          if (f(2, 0.2, 0.5) !== 0) return `Step 2 is even, so swing(2, 0.2, 0.5) should be 0; it is ${say(f(2, 0.2, 0.5))}.`;
          if (!near(f(3, 0.2, 0.5), 0.1, 1e-9)) return `swing(3, 0.2, 0.5) should be half of 0.2, so 0.1; it is ${say(f(3, 0.2, 0.5))}.`;
          const t = r.starts.map(s => s.at);
          if (t.length !== 24) return `${t.length} notes; I expected 24.`;
          const even = t.filter((_, i) => i % 2 === 0), odd = t.filter((_, i) => i % 2);
          const push = odd.map((x, i) => x - even[i] - 0.15);
          if (Math.max(...lateness(even.map(at => ({ at })), 0.3)) > 0.001) return 'The even steps wander off the grid: don\'t add the swing to <code>next</code>, only to the time blip gets.';
          if (push.every(x => near(x, 0, 1e-4))) return 'The function is right. The notes still come straight: use it where blip gets its time.';
          return push.every(x => near(x, push[0], 1e-3) && x > 0.005 && x < 0.13) ? true : 'Each odd step should be late by the same amount, and by less than a whole step.';
        }),
        hints: ['<code>return k % 2 === 1 ? amount * gap : 0</code>', '<code>blip(…, next + swing(k, gap, 0.33))</code>'],
        solution: BLIP + `\nfunction swing(k, gap, amount) {\n  return k % 2 === 1 ? amount * gap : 0\n}\n\nlet next = 0.1\nlet gap = 0.15\nlet k = 0\n\nfunction tick() {\n  while (k < 24 && next < ctx.currentTime + 0.1) {\n    blip(k % 2 === 0 ? 72 : 65, next + swing(k, gap, 0.33))\n    next = next + gap\n    k++\n  }\n  if (k === 24) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
      },
      {
        say: `<p>How far ahead is far enough? Further than the longest time the page can be stuck. This page draws something heavy now and then: it is
          stuck for 180 ms at a time. The bars show how much too late a note was handed over.</p>
          <p>Looking further ahead costs something. What has been handed over is fixed, so a new tempo or a mute is only heard after that
          much time.</p>`,
        task: `Find a value for <code>ahead</code> with which no note is late, and which doesn't go over 0.35 seconds.`,
        grid: 'asked',
        code: BLIP + `\nlet ahead = 0.1\n\nlet next = 0.4\nlet k = 0\nfunction tick() {\n  while (k < 40 && next < ctx.currentTime + ahead) {\n    blip(k % 4 === 0 ? 72 : 60, next)\n    next = next + 0.1\n    k++\n  }\n  if (k === 40) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n\n// the page's other work\nfor (let i = 1; i < 9; i++) {\n  setTimeout(() => busy(180), i * 470)\n}\n`,
        wants: ['ahead'],
        check: lab(r => {
          if (r.starts.length !== 40) return `${r.starts.length} notes; keep all 40, and the busy page too.`;
          const l = lateness(r.starts, 'asked'), n = l.filter(x => x > 5e-4).length;
          if (n) return `${n} notes were late, the worst by ${ms(Math.max(...l))}.`;
          return r.got.ahead <= 0.35 ? true : `No note is late. But with ${r.got.ahead} s a mute button would feel broken. Less will do.`;
        }),
        hints: ['A stuck page lasts 180 ms. The timer wakes every 25 ms, and is itself late sometimes, by up to 65 ms. Add them up.'],
        solution: BLIP + `\nlet ahead = 0.3\n\nlet next = 0.4\nlet k = 0\nfunction tick() {\n  while (k < 40 && next < ctx.currentTime + ahead) {\n    blip(k % 4 === 0 ? 72 : 60, next)\n    next = next + 0.1\n    k++\n  }\n  if (k === 40) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n\n// the page's other work\nfor (let i = 1; i < 9; i++) {\n  setTimeout(() => busy(180), i * 470)\n}\n`,
      },
      {
        say: `<p>Your sequencer runs on a look-ahead of 0.3 seconds and never misses. Now you add a row of pads to play along by hand.</p>`,
        quiz: { q: 'Where do the notes from the pads go?',
          options: ['into the scheduler\'s queue, like all other notes', 'straight to the audio clock, at <code>ctx.currentTime</code>', 'into the queue, but with the look-ahead turned down to 0.01 for everything'], answer: 1,
          why: 'Yes. A hand is already late by the time you hear of it, so play at once. (Some delay stays: the browser keeps a small stock of sound ready. <code>ctx.baseLatency</code> tells you part of how much.)',
          wrong: { 0: 'Then the pad sounds up to 0.3 s after your finger. Above some 10 or 20 ms players begin to feel it.', 2: 'The pads would feel better, and the sequence would stumble each time the page is busy. They are different needs; give them different paths.' } },
      },
    ],
    outro: `A sloppy timer that looks ahead, an exact clock that plays. The same pattern drives sequencers in plug-ins and on microcontrollers.`,
  },

  // ---------------------------------------------------------------- the audio thread
  {
    id: 'block', title: 'the audio thread', minutes: 30, bench: 'lab',
    blurb: 'typed arrays, the inside of a wav file, your own processor, and why it must never be late',
    steps: [
      {
        say: `<p>A normal list can hold anything and grow. A <b>typed array</b> holds one kind of number and has a fixed length:</p>
          <pre>new Float32Array(128)   // 128 zeros, for samples\nnew Int16Array(128)     // whole numbers, -32768 to 32767</pre>
          <p>All its numbers lie next to each other in memory. That makes it quick, and it is what sound cards and files want.</p>
          <p>But an <code>Int16Array</code> keeps only 16 bits. A number that doesn't fit is not held at the edge: it <b>wraps around</b>, so a bit too loud becomes
          suddenly very negative. Run this and look at what a sine of 1.3 turns into.</p>`,
        task: `Repair <code>toInt16</code>: whatever is above 1 becomes 1, whatever is below −1 becomes −1, and only then × 32767.`,
        zoom: true,
        code: `function toInt16(samples) {\n  let out = new Int16Array(samples.length)\n  for (let i = 0; i < samples.length; i++) {\n    out[i] = samples[i] * 32767\n  }\n  return out\n}\n\nlet loud = new Float32Array(SR)\nfor (let i = 0; i < loud.length; i++) {\n  loud[i] = 1.3 * Math.sin(2 * Math.PI * 110 * i / SR)\n}\n\nlet file = toInt16(loud)\nprint(toInt16([0, 0.5, 1, 1.3, -1.3]))\n\nlet back = new Float32Array(file.length)\nfor (let i = 0; i < back.length; i++) back[i] = file[i] / 32768\nplay(back)\n`,
        wants: ['toInt16'],
        check: lab(r => {
          const f = r.got.toInt16, src = [0, 0.5, 1, -1, 1.5, -2, 1.01, -0.25], g = f(src);
          if (!(g instanceof Int16Array)) return 'toInt16 should give back an Int16Array.';
          const bad = src.findIndex((x, i) => !near(g[i], Math.max(-1, Math.min(1, x)) * 32767, 1.5));
          return bad < 0 ? true : `${src[bad]} became ${g[bad]}; I expected ${Math.round(Math.max(-1, Math.min(1, src[bad])) * 32767)}.`;
        }),
        hints: ['<code>Math.min(1, x)</code> is x, but never more than 1. <code>Math.max(-1, x)</code> is never less than −1. Nest them.'],
        solution: `function toInt16(samples) {\n  let out = new Int16Array(samples.length)\n  for (let i = 0; i < samples.length; i++) {\n    let x = Math.max(-1, Math.min(1, samples[i]))\n    out[i] = Math.round(x * 32767)\n  }\n  return out\n}\n\nlet loud = new Float32Array(SR)\nfor (let i = 0; i < loud.length; i++) {\n  loud[i] = 1.3 * Math.sin(2 * Math.PI * 110 * i / SR)\n}\n\nlet file = toInt16(loud)\nprint(toInt16([0, 0.5, 1, 1.3, -1.3]))\n\nlet back = new Float32Array(file.length)\nfor (let i = 0; i < back.length; i++) back[i] = file[i] / 32768\nplay(back)\n`,
      },
      {
        say: `<p>An <code>ArrayBuffer</code> is plain bytes. A <b>DataView</b> reads any kind of number from any place in them. A simple WAV file starts with 44 bytes
          of facts, and then the samples:</p>
          <pre>byte 22   Uint16   channels\nbyte 24   Uint32   samples per second\nbyte 34   Uint16   bits per sample\nbyte 40   Uint32   how many bytes of samples follow</pre>
          <p><code>view.getUint16(22, true)</code> reads 2 bytes, <code>getUint32</code> 4. The <code>true</code> means the smallest byte comes first, <b>little-endian</b>, as WAV
          files do. Leave it out and the bytes are read the other way round.</p>
          <p class="aside">Files from the wild may have more blocks between the facts and the samples; a real reader walks from block to block.</p>`,
        task: `Fill in <code>info</code>: channels, rate, bits, and the length in seconds.`,
        code: `let response = await fetch('snare.wav')\nlet bytes = await response.arrayBuffer()\nlet view = new DataView(bytes)\n\nlet info = {\n  channels: view.getUint16(22, true),\n  rate: 0,\n  bits: 0,\n  seconds: 0,\n}\nprint(bytes)\nprint(info)\n`,
        wants: ['info'],
        check: lab(r => {
          const i = r.got.info || {};
          if (i.channels !== 1) return `channels is ${say(i.channels)}; this file has 1. Leave that line as it was.`;
          if (i.rate === 2159738880) return 'The rate is 2159738880: that is what 48000 looks like with its bytes the wrong way round. Add <code>, true</code>.';
          if (i.rate !== 48000) return `rate is ${say(i.rate)}; it stands at byte 24 and takes 4 bytes.`;
          if (i.bits !== 16) return `bits is ${say(i.bits)}; it stands at byte 34 and takes 2 bytes.`;
          return near(i.seconds, 0.18, 0.0011) ? true : `seconds is ${say(i.seconds)}. ${near(i.seconds, 0.36, 0.01) ? 'Twice too long: a 16-bit sample takes 2 bytes.' : 'Bytes of samples, divided by the bytes per sample, divided by the samples per second.'}`;
        }),
        hints: ['<code>view.getUint32(24, true)</code> and <code>view.getUint16(34, true)</code>.', 'Seconds: <code>view.getUint32(40, true) / 2 / 48000</code>.'],
        solution: `let response = await fetch('snare.wav')\nlet bytes = await response.arrayBuffer()\nlet view = new DataView(bytes)\n\nlet channels = view.getUint16(22, true)\nlet rate = view.getUint32(24, true)\nlet bits = view.getUint16(34, true)\nlet size = view.getUint32(40, true)\n\nlet info = {\n  channels,\n  rate,\n  bits,\n  seconds: size / (channels * bits / 8) / rate,\n}\nprint(bytes)\nprint(info)\n`,
      },
      {
        say: `<p>When no ready-made node does what you want, write your own. It runs on a second <b>thread</b>, a separate worker that does nothing but sound,
          so a busy page can't hold it up. The browser calls your <code>process</code> for every 128 samples, 375 times a second at 48000. You fill
          <code>outputs[0][0]</code>: the first output, its first channel.</p>
          <p>On a page this class lives in its own file, say voice.js, and you load it with <code>await ctx.audioWorklet.addModule('voice.js')</code> and
          <code>new AudioWorkletNode(ctx, 'voice')</code>. Here <code>runProcessor(name, seconds)</code> plays the audio thread and calls <code>process</code> the same way.</p>
          <p>Run it: a sine that buzzes. Look at the zoom. Where does <code>phase</code>, the place in the wave from 0 to 1, begin in every block?</p>`,
        task: `Repair the voice so the wave goes on from one block to the next.`,
        zoom: true,
        code: `class Voice extends AudioWorkletProcessor {\n  constructor() {\n    super()\n  }\n  process(inputs, outputs) {\n    let out = outputs[0][0]\n    let phase = 0\n    for (let i = 0; i < out.length; i++) {\n      out[i] = 0.4 * Math.sin(2 * Math.PI * phase)\n      phase = (phase + 220 / sampleRate) % 1\n    }\n    return true          // keep me running\n  }\n}\nregisterProcessor('voice', Voice)\n\nrunProcessor('voice', 1)\n`,
        check: lab(r => {
          const w = r.worklets[r.worklets.length - 1];
          if (!w) return 'Keep the last two lines, so the processor runs.';
          if (w.blocks < w.asked) return `process ran ${w.blocks} time${w.blocks === 1 ? '' : 's'} and was not called again: it should <code>return true</code>.`;
          const f = freqIn(w.samples, 0.1, 0.9), j = jumpOf(w.samples);
          if (peakIn(w.samples, 0, 1) < 0.2) return 'It has gone quiet.';
          if (j > 0.05) return `There is still a jump of ${j.toFixed(2)} between two samples: 375 of those per second is the buzz. A name made with <code>let</code> inside process is new in each call; the object lives on.`;
          return near(f, 220, 1) ? true : `Smooth, but the pitch is ${f.toFixed(1)} Hz; it should be 220.`;
        }),
        hints: ['Give the object a <code>this.phase = 0</code> in the constructor, after <code>super()</code>.', 'Then use <code>this.phase</code> everywhere in process, and take the <code>let phase = 0</code> out.'],
        solution: `class Voice extends AudioWorkletProcessor {\n  constructor() {\n    super()\n    this.phase = 0\n  }\n  process(inputs, outputs) {\n    let out = outputs[0][0]\n    for (let i = 0; i < out.length; i++) {\n      out[i] = 0.4 * Math.sin(2 * Math.PI * this.phase)\n      this.phase = (this.phase + 220 / sampleRate) % 1\n    }\n    return true          // keep me running\n  }\n}\nregisterProcessor('voice', Voice)\n\nrunProcessor('voice', 1)\n`,
      },
      {
        say: `<p>An effect has an input: <code>inputs[0][0]</code>, 128 samples as well. The smallest useful one is a <b>one-pole lowpass</b>. It keeps one number,
          <code>y</code>, that chases the input:</p>
          <pre>y = y + k * (x - y)</pre>
          <p>With <code>k</code> at 1 it is at the input right away and nothing changes. With a small <code>k</code> it moves slowly, can't follow fast
          wiggles, and those are the high frequencies. Like the phase, <code>y</code> has to survive from block to block.</p>
          <p>If nothing is plugged in, <code>inputs[0][0]</code> is <code>undefined</code>. Hence the line that checks.</p>`,
        task: `Write the filter in <code>process</code>, with <code>k = 0.05</code>. First you hear the plain sawtooth, then yours.`,
        meters: [[0, 0.7], [0.8, 1.5]],
        code: `let saw = new Float32Array(SR * 0.7)\nfor (let i = 0; i < saw.length; i++) {\n  saw[i] = 0.5 * (2 * ((i * 110 / SR) % 1) - 1)\n}\n\nclass Dull extends AudioWorkletProcessor {\n  constructor() {\n    super()\n    this.y = 0\n  }\n  process(inputs, outputs) {\n    let input = inputs[0][0]\n    let out = outputs[0][0]\n    if (!input) return true\n    for (let i = 0; i < out.length; i++) {\n      out[i] = input[i]        // your turn\n    }\n    return true\n  }\n}\nregisterProcessor('dull', Dull)\n\nplay(saw)\nawait new Promise(ok => setTimeout(ok, 800))\nrunProcessor('dull', 0.7, { input: saw })\n`,
        wants: ['saw'],
        check: lab(r => {
          const w = r.worklets[0], x = r.got.saw;
          if (!w || !x) return 'Keep the sawtooth and the last line.';
          const ref = new Float32Array(w.samples.length); let y = 0;
          for (let i = 0; i < ref.length; i++) { y += 0.05 * ((x[i] || 0) - y); ref[i] = y; }
          const hi = s => goertzel(s, 4950, 0.1, 0.6), lo = s => goertzel(s, 110, 0.1, 0.6);
          if (lo(w.samples) < 0.05) return 'Nothing comes out: write the result into <code>out[i]</code>.';
          const drop = dB(hi(w.samples)) - dB(hi(x));
          if (drop > -6) return `At 4950 Hz your output is ${Math.abs(drop).toFixed(1)} dB ${drop > 0 ? 'above' : 'below'} the input. The filter should take off about 23.`;
          let off = 0; for (let i = 0; i < 30000; i++) off = Math.max(off, Math.abs(ref[i] - w.samples[i]));
          return off < 0.02 ? true : `It is duller, but up to ${off.toFixed(2)} away from the filter with k = 0.05. Does <code>this.y</code> go on from sample to sample, and through the end of a block?`;
        }),
        hints: ['<code>this.y = this.y + 0.05 * (input[i] - this.y)</code>, then that is the output.'],
        solution: `let saw = new Float32Array(SR * 0.7)\nfor (let i = 0; i < saw.length; i++) {\n  saw[i] = 0.5 * (2 * ((i * 110 / SR) % 1) - 1)\n}\n\nclass Dull extends AudioWorkletProcessor {\n  constructor() {\n    super()\n    this.y = 0\n  }\n  process(inputs, outputs) {\n    let input = inputs[0][0]\n    let out = outputs[0][0]\n    if (!input) return true\n    for (let i = 0; i < out.length; i++) {\n      this.y = this.y + 0.05 * (input[i] - this.y)\n      out[i] = this.y\n    }\n    return true\n  }\n}\nregisterProcessor('dull', Dull)\n\nplay(saw)\nawait new Promise(ok => setTimeout(ok, 800))\nrunProcessor('dull', 0.7, { input: saw })\n`,
      },
      {
        say: `<p>A processor can have knobs of its own. <code>static get parameterDescriptors()</code> lists them (<code>static</code>: it belongs to the class, not to
          one voice; <code>get</code>: it is read like a value, without brackets). Their values arrive as the third thing: <code>parameters.freq</code>.</p>
          <p>That is a list with a catch. While a knob moves, it holds 128 values, one per sample. While it stands still, the browser may send
          only <b>one</b>. Code that is tried with a moving knob only, breaks when the hand lets go. <code>undefined / 48000</code> is
          <code>NaN</code>, "not a number", and it spoils every number it touches.</p>`,
        task: `The glide works and the steady note is silent. Repair it for both.`,
        code: `class Voice extends AudioWorkletProcessor {\n  static get parameterDescriptors() {\n    return [{ name: 'freq', defaultValue: 220 }]\n  }\n  constructor() {\n    super()\n    this.phase = 0\n  }\n  process(inputs, outputs, parameters) {\n    let out = outputs[0][0]\n    let freq = parameters.freq\n    for (let i = 0; i < out.length; i++) {\n      out[i] = 0.4 * Math.sin(2 * Math.PI * this.phase)\n      this.phase = (this.phase + freq[i] / sampleRate) % 1\n    }\n    return true\n  }\n}\nregisterProcessor('voice', Voice)\n\n// a moving knob: from 200 Hz to 400 in one second\nrunProcessor('voice', 1, { params: { freq: t => 200 + 200 * t } })\nawait new Promise(ok => setTimeout(ok, 1100))\n// a knob that stands still\nrunProcessor('voice', 1, { params: { freq: 300 } })\n`,
        check: lab(r => {
          const [a, b] = r.worklets;
          if (!a || !b) return 'Keep both runs.';
          const f = freqIn(b.samples, 0.1, 0.9), g = [freqIn(a.samples, 0.05, 0.15), freqIn(a.samples, 0.85, 0.95)];
          if (Array.from(b.samples.subarray(0, 4800)).some(x => x !== x)) return 'The steady note is full of NaN: from the second sample on, <code>freq[i]</code> is undefined, because the list has one item.';
          if (!near(f, 300, 2)) return `The steady note has ${f ? f.toFixed(0) + ' Hz' : 'no pitch at all'}; it should be 300.`;
          if (!near(g[0], 220, 6) || !near(g[1], 380, 6)) return `The glide now goes from ${g[0].toFixed(0)} to ${g[1].toFixed(0)} Hz; around those two moments it should pass 220 and 380. Use every value when there are 128.`;
          return jumpOf(a.samples) < 0.05 ? true : 'The glide has jumps in it.';
        }),
        hints: ['Ask the list how long it is: <code>freq.length</code>.', '<code>let f = freq.length > 1 ? freq[i] : freq[0]</code>'],
        solution: `class Voice extends AudioWorkletProcessor {\n  static get parameterDescriptors() {\n    return [{ name: 'freq', defaultValue: 220 }]\n  }\n  constructor() {\n    super()\n    this.phase = 0\n  }\n  process(inputs, outputs, parameters) {\n    let out = outputs[0][0]\n    let freq = parameters.freq\n    for (let i = 0; i < out.length; i++) {\n      let f = freq.length > 1 ? freq[i] : freq[0]\n      out[i] = 0.4 * Math.sin(2 * Math.PI * this.phase)\n      this.phase = (this.phase + f / sampleRate) % 1\n    }\n    return true\n  }\n}\nregisterProcessor('voice', Voice)\n\n// a moving knob: from 200 Hz to 400 in one second\nrunProcessor('voice', 1, { params: { freq: t => 200 + 200 * t } })\nawait new Promise(ok => setTimeout(ok, 1100))\n// a knob that stands still\nrunProcessor('voice', 1, { params: { freq: 300 } })\n`,
      },
      {
        say: `<p>You never throw anything away in JavaScript. The <b>garbage collector</b> comes by when it likes and clears up what nobody points to any more. On a page
          you don't notice. On the audio thread your code waits while it works, and 128 samples last 128 / 48000 = 2.67 ms.</p>
          <p>So the rule: in <code>process</code>, make nothing new. No <code>new</code>, no <code>[ ]</code>, <code>{ }</code>, <code>map</code> or
          <code>slice</code>. Whatever you need, make it once in the constructor and use it again. The lab counts the typed arrays you make.</p>`,
        task: `This voice adds up three waves in a fresh buffer each time. Make it give the same sound without making a single array in <code>process</code>.`,
        code: `class Chord extends AudioWorkletProcessor {\n  constructor() {\n    super()\n    this.freqs = [220, 277, 330]\n    this.phases = [0, 0, 0]\n  }\n  process(inputs, outputs) {\n    let out = outputs[0][0]\n    let mix = new Float32Array(out.length)\n    for (let v = 0; v < 3; v++) {\n      let one = new Float32Array(out.length)\n      for (let i = 0; i < one.length; i++) {\n        one[i] = 0.2 * Math.sin(2 * Math.PI * this.phases[v])\n        this.phases[v] += this.freqs[v] / sampleRate\n      }\n      for (let i = 0; i < one.length; i++) mix[i] += one[i]\n    }\n    out.set(mix)\n    return true\n  }\n}\nregisterProcessor('chord', Chord)\nrunProcessor('chord', 1)\n`,
        check: lab(r => {
          const w = r.worklets[0];
          if (!w) return 'Keep the last two lines.';
          const s = w.samples, want = i => [220, 277, 330].reduce((a, f) => a + 0.2 * Math.sin(2 * Math.PI * f * i / SR), 0);
          let off = 0; for (let i = 0; i < 40000; i += 7) off = Math.max(off, Math.abs(s[i] - want(i)) || (s[i] !== s[i] ? 9 : 0));
          if (off > 0.01) return peakIn(s, 0.5, 1) > 1 ? 'It gets louder and louder: a buffer you use again still holds the last block. Clear it first, <code>mix.fill(0)</code>.' : 'The sound is no longer the same three waves. The simplest way: work out one sample of all three, and write it straight into out.';
          return w.made === 0 ? true : `The sound is right, and process made ${w.made} arrays in ${w.blocks} blocks, about ${Math.round(w.made * 375 / w.blocks)} per second.`;
        }),
        hints: ['Do you need buffers at all? Turn the loops round: for each sample, add up the three voices.', 'Or keep them: <code>this.mix = new Float32Array(128)</code> in the constructor, and <code>this.mix.fill(0)</code> at the start of process.'],
        solution: `class Chord extends AudioWorkletProcessor {\n  constructor() {\n    super()\n    this.freqs = [220, 277, 330]\n    this.phases = [0, 0, 0]\n  }\n  process(inputs, outputs) {\n    let out = outputs[0][0]\n    for (let i = 0; i < out.length; i++) {\n      let sum = 0\n      for (let v = 0; v < 3; v++) {\n        sum += 0.2 * Math.sin(2 * Math.PI * this.phases[v])\n        this.phases[v] += this.freqs[v] / sampleRate\n      }\n      out[i] = sum\n    }\n    return true\n  }\n}\nregisterProcessor('chord', Chord)\nrunProcessor('chord', 1)\n`,
      },
      {
        say: `<p>You have a processor of your own and you time it. A block has to be ready within 2.67 ms.</p>`,
        quiz: { q: 'On average a block takes 0.8 ms. Once every few seconds one takes 4 ms. What do you do?',
          options: ['nothing: at 30% load there is plenty of room', 'find out what happens in that one block, and spread it out or do it beforehand', 'make the average faster, 0.8 down to 0.4', 'move the sum to the page, which has more time'], answer: 1,
          why: 'Yes. The speakers need every block in time, so only the slowest one counts. Look for a table rebuilt at once, a message that is unpacked, an array that is made, a voice that starts up.',
          wrong: { 0: 'The average doesn\'t reach the speakers. A crackle every few seconds does.', 2: 'Then the slow block takes perhaps 3.6 ms, and it is still too late.', 3: 'The page gets stuck far longer than 4 ms, now and then. That is why this thread exists.' } },
      },
    ],
    outro: `State lives on <code>this</code>, nothing new is made in <code>process</code>, and the slowest block decides. The same three rules hold in C++.`,
  },

  // ---------------------------------------------------------------- the page and its faults
  {
    id: 'events', title: 'a page that answers', minutes: 30, bench: 'lab',
    blurb: 'events, one listener for many buttons, drawing from state, and finding faults like a grown-up',
    steps: [
      {
        say: `<p>In chapter 1 you gave a button an <code>onclick</code>. That holds one function; a second one pushes out the first.
          <code>addEventListener</code> adds as many as you like:</p>
          <pre>pad.addEventListener('click', e => { … })</pre>
          <p>Your function gets an <b>event</b>, usually called <code>e</code>: what happened, and how. <code>e.target</code> is the element,
          <code>e.shiftKey</code> is true when shift was held down, <code>e.key</code> is the key for a keyboard event.</p>
          <p>In this lab <code>page</code> is an empty element on the right. After running you can click in it, and what your listeners play or print happens
          for real.</p>`,
        task: `Let the pad play its note when it is clicked, and the note an octave higher when shift is held.`,
        code: `let pad = document.createElement('button')\npad.textContent = 'c'\npage.append(pad)\n\npad.addEventListener('click', e => {\n  print('clicked, shift:', e.shiftKey)\n  // your turn: note 60, or 72 with shift\n})\n`,
        check: lab(r => {
          const b = r.page.querySelector('button');
          if (!b) return 'There is no button on the page.';
          const a = pitched(r.fire(b, 'click')), c = pitched(r.fire(b, 'click', { shiftKey: true }));
          if (!a.length) return 'I clicked and heard nothing.';
          if (a.length > 1) return `One click played ${a.length} notes.`;
          if (midi(a[0]) !== 60) return `A plain click plays ${midi(a[0])}; I expected 60.`;
          return c.length === 1 && midi(c[0]) === 72 ? true : `With shift I heard ${c.length ? midi(c[0]) : 'nothing'}; I expected 72.`;
        }),
        hints: ['<code>note(e.shiftKey ? 72 : 60, 0.3)</code>'],
        solution: `let pad = document.createElement('button')\npad.textContent = 'c'\npage.append(pad)\n\npad.addEventListener('click', e => {\n  print('clicked, shift:', e.shiftKey)\n  note(e.shiftKey ? 72 : 60, 0.3)\n})\n`,
      },
      {
        say: `<p>A click on an element is also a click on everything around it. The event starts at the innermost element and rises through its parents: it
          <b>bubbles</b>. So one listener on the box can serve all the buttons in it, also buttons you add later.</p>
          <p>Two helpers. <code>button.dataset.m = 60</code> writes a note on the element itself (in HTML: <code>data-m="60"</code>). It comes back as text, so
          <code>Number(…)</code> it. And <code>e.target.closest('button')</code> walks outwards from what was hit to the nearest button. You need that
          because a click may land on something <i>inside</i> it. If there is no button, it gives <code>null</code>, nothing.</p>`,
        task: `Write the one listener on <code>page</code>. A click between the buttons should do nothing.`,
        code: `for (let m of [60, 63, 65, 67, 70]) {\n  let b = document.createElement('button')\n  b.dataset.m = m\n  let label = document.createElement('b')\n  label.textContent = m\n  b.append(label)\n  page.append(b)\n}\n\npage.addEventListener('click', e => {\n  // your turn: which button? if none, return\n})\n`,
        check: lab(r => {
          const bs = [...r.page.querySelectorAll('button')];
          if (bs.length < 5) return 'Keep the five buttons.';
          const on = pitched(r.fire(bs[1], 'click')), inner = r.fire(bs[2].firstChild, 'click'), gap = r.fire(r.page, 'click');
          if (!on.length) return on.error ? 'A click on a button stops with: ' + esc(on.error) : 'I clicked a button and heard nothing.';
          if (on.length > 1 || midi(on[0]) !== 63) return `The second button should play 63 once; I heard ${on.map(midi).join(' ')}.`;
          if (inner.error || !pitched(inner).length || midi(inner[0]) !== 65) return 'When the click lands on the label inside a button, it goes wrong. <code>e.target</code> is the label then; ask for the closest button.';
          if (gap.error || gap.length) return 'A click between the buttons ' + (gap.error ? 'gives an error' : 'plays something') + '. closest gives null there: return first.';
          const n = r.page.ownerDocument.createElement('button'); n.dataset.m = '48'; r.page.append(n);
          const late = pitched(r.fire(n, 'click')); n.remove();
          return late.length === 1 && midi(late[0]) === 48 ? true : 'I added a sixth button afterwards and it stays silent. One listener on <code>page</code> would have heard it.';
        }),
        hints: ['<code>let b = e.target.closest(\'button\')</code>, then <code>if (!b) return</code>.', '<code>note(Number(b.dataset.m), 0.3)</code>'],
        solution: `for (let m of [60, 63, 65, 67, 70]) {\n  let b = document.createElement('button')\n  b.dataset.m = m\n  let label = document.createElement('b')\n  label.textContent = m\n  b.append(label)\n  page.append(b)\n}\n\npage.addEventListener('click', e => {\n  let b = e.target.closest('button')\n  if (!b) return\n  note(Number(b.dataset.m), 0.3)\n})\n`,
      },
      {
        say: `<p>A step sequencer has to remember which steps are on. Where? You could read it back from the colours of the buttons, and people do. It ends badly: soon
          there are two truths.</p>
          <p>Better: keep the truth in one plain value, the <b>state</b>, and have one function, <code>draw</code>, that makes the page look like it. A click
          changes the state and calls draw. Never the page directly. Saving, loading and undo are then a matter of copying one value.</p>
          <p><code>page.replaceChildren(…)</code> throws out what was there and puts in what you give it.
          <code>b.className = 'step on'</code> gives an element two class names from the lab's own style.</p>`,
        task: `Write the listener: turn the clicked step round (<code>!x</code> is the opposite of x) and draw again.`,
        code: `let steps = [true, false, false, true, false, false, true, false]\n\nfunction draw() {\n  let grid = document.createElement('div')\n  grid.className = 'grid'\n  steps.forEach((on, i) => {\n    let b = document.createElement('button')\n    b.className = on ? 'step on' : 'step'\n    b.dataset.i = i\n    grid.append(b)\n  })\n  page.replaceChildren(grid)\n}\n\npage.addEventListener('click', e => {\n  let b = e.target.closest('.step')\n  if (!b) return\n  // your turn\n})\n\ndraw()\nsteps.forEach((on, i) => { if (on) drum('kick', i * 0.15) })\n`,
        wants: ['steps'],
        check: lab(r => {
          const s = r.got.steps, all = () => [...r.page.querySelectorAll('.step')], shown = () => all().map(b => b.classList.contains('on'));
          if (!Array.isArray(s) || all().length !== s.length) return 'Keep one button for each of the steps.';
          const was = [...s], e1 = r.fire(all()[1], 'click');
          if (e1.error) return 'The click stops with: ' + esc(e1.error);
          if (s[1] === was[1]) { const look = shown()[1] !== was[1]; if (look) r.fire(all()[1], 'click'); return look ? 'The button changed, and the list <code>steps</code> didn\'t. Change the list; draw does the rest.' : 'I clicked the second step and nothing happened in <code>steps</code>.'; }
          const drawn = equal(shown(), s), kept = s.every((x, i) => i === 1 || x === was[i]);
          r.fire(all()[1], 'click');
          if (!drawn) return 'The list changed, but the page doesn\'t show it: call draw().';
          if (!kept) return 'Other steps changed as well. <code>b.dataset.i</code> says which one was clicked.';
          return s[1] === was[1] ? true : 'A second click on the same step should turn it back.';
        }),
        hints: ['<code>let i = Number(b.dataset.i)</code>', '<code>steps[i] = !steps[i]</code>, then <code>draw()</code>.'],
        solution: `let steps = [true, false, false, true, false, false, true, false]\n\nfunction draw() {\n  let grid = document.createElement('div')\n  grid.className = 'grid'\n  steps.forEach((on, i) => {\n    let b = document.createElement('button')\n    b.className = on ? 'step on' : 'step'\n    b.dataset.i = i\n    grid.append(b)\n  })\n  page.replaceChildren(grid)\n}\n\npage.addEventListener('click', e => {\n  let b = e.target.closest('.step')\n  if (!b) return\n  let i = Number(b.dataset.i)\n  steps[i] = !steps[i]\n  draw()\n})\n\ndraw()\nsteps.forEach((on, i) => { if (on) drum('kick', i * 0.15) })\n`,
      },
      {
        say: `<p>A hunt. The program below has a button that adds one to a counter and plays a tick. Run it and click a few times: 1, 2, 4, 8… and it gets louder and
          louder.</p>
          <p><code>draw</code> empties the page and builds it again, so the old button is gone. What did it leave behind that is <i>not</i> thrown out by
          <code>replaceChildren</code>?</p>`,
        task: `Repair it: every click adds 1 and plays one tick, however often you click.`,
        code: `let count = 0\n\nfunction draw() {\n  let b = document.createElement('button')\n  b.textContent = 'clicked ' + count\n  page.replaceChildren(b)\n\n  page.addEventListener('click', e => {\n    if (!e.target.closest('button')) return\n    count = count + 1\n    drum('hat')\n    draw()\n  })\n}\n\ndraw()\n`,
        check: lab(r => {
          const b = () => r.page.querySelector('button');
          if (!b()) return 'The button is gone.';
          const read = () => Number((b().textContent.match(/\d+/) || [NaN])[0]), a = read();
          for (let k = 1; k <= 4; k++) {
            const t = r.fire(b(), 'click');
            if (t.error) return 'A click stops with: ' + esc(t.error);
            if (t.length !== 1 || read() !== a + k) return `At click ${k} I heard ${t.length} tick${t.length === 1 ? '' : 's'} and the button says ${read() - a} more than before. Each draw adds one more listener to <code>page</code>, and page stays.`;
          }
          return true;
        }),
        hints: ['Listen once: take the whole <code>page.addEventListener</code> out of <code>draw</code> and put it below.', 'Or listen on the new button <code>b</code> instead of page. It goes, and its listener with it.'],
        solution: `let count = 0\n\nfunction draw() {\n  let b = document.createElement('button')\n  b.textContent = 'clicked ' + count\n  page.replaceChildren(b)\n}\n\npage.addEventListener('click', e => {\n  if (!e.target.closest('button')) return\n  count = count + 1\n  drum('hat')\n  draw()\n})\n\ndraw()\n`,
      },
      {
        say: `<p>The worst faults make no noise. The tune below has four names in it and you hear three. No error. <code>h4</code> is not in the table (in German it would be), so
          the sum gives <code>NaN</code>, and <code>note(NaN)</code> is silence. The mistake was made in one place and shows up, or doesn't, in another.</p>
          <p>The habit that saves the most hours: <b>fail loudly, and early</b>. The function that first sees something impossible throws an error, and says what it
          got.</p>`,
        task: `Let <code>midiOf</code> throw an error that has the bad text in it. In the loop, catch it, print its message and go on with the next note.`,
        code: `const places = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }\n\n// 'c4' is 60\nfunction midiOf(text) {\n  let place = places[text[0]]\n  let octave = Number(text.slice(1))\n  return 12 * (octave + 1) + place\n}\n\nlet at = 0\nfor (let name of ['c4', 'e4', 'h4', 'c5']) {\n  note(midiOf(name), 0.2, at)\n  at = at + 0.25\n}\n`,
        wants: ['midiOf'],
        check: lab(r => {
          const f = r.got.midiOf;
          if (f('c4') !== 60 || f('a4') !== 69 || f('b2') !== 47) return `Good names should still work: c4 is 60 and a4 is 69; I got ${say(f('c4'))} and ${say(f('a4'))}.`;
          for (const bad of ['h4', 'cx', 'z']) {
            let e = null, v; try { v = f(bad); } catch (x) { e = x; }
            if (!e) return `midiOf('${bad}') gives back ${say(String(v))} without a word. ${bad === 'cx' ? 'Here the octave isn\'t a number: <code>Number.isNaN(octave)</code> asks that.' : 'Throw.'}`;
            if (!String(e.message || e).includes(bad)) return `midiOf('${bad}') throws "${esc(e.message || e)}". Put the text it got into the message, or you will be searching for it later.`;
          }
          if (pitched(r.tones).length !== 3) return `${pitched(r.tones).length} notes were played; the three good ones should be.`;
          return /h4/.test(r.output) ? true : 'The bad name is caught, and nobody hears about it: print the message.';
        }),
        hints: ['<code>if (place === undefined || Number.isNaN(octave)) throw new Error(…)</code>', '<code>try { note(…) } catch (e) { print(e.message) }</code> inside the loop.'],
        solution: `const places = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }\n\n// 'c4' is 60\nfunction midiOf(text) {\n  let place = places[text[0]]\n  let octave = Number(text.slice(1))\n  if (place === undefined || Number.isNaN(octave)) {\n    throw new Error('not a note name: ' + text)\n  }\n  return 12 * (octave + 1) + place\n}\n\nlet at = 0\nfor (let name of ['c4', 'e4', 'h4', 'c5']) {\n  try {\n    note(midiOf(name), 0.2, at)\n  } catch (e) {\n    print(e.message)\n  }\n  at = at + 0.25\n}\n`,
      },
      {
        say: `<p>Every browser has <b>developer tools</b>. The console shows errors with a <b>stack trace</b>, the calls that led there, the innermost at the top:</p>
          <pre>TypeError: undefined is not an object\n  gainOf   voice.js:12\n  play     voice.js:40\n  tick     seq.js:88</pre>
          <p>Line 12 is where it hurt. Whoever handed over the wrong thing is often further down the list. A <b>breakpoint</b>, set by clicking a line number,
          stops the program there and lets you look at every name. A <b>conditional</b> breakpoint stops only when something you type is true.</p>`,
        quiz: { q: 'That error comes once in some thousand notes. How do you catch the note that does it?',
          options: ['<code>if (!v) return 0</code> in gainOf, so it can\'t happen again', 'a breakpoint on line 12, and click "continue" until it\'s the one', 'a conditional breakpoint in <code>play</code> with <code>v === undefined</code>, then look one step down at what tick did', '<code>console.log(v)</code> in gainOf, and scroll'], answer: 2,
          why: 'Yes. The program stops on the one bad note, with everything still in place, and the caller is one click away.',
          wrong: { 0: 'Now it is silent, once in a thousand notes, and no error will ever tell you why.', 1: 'After forty clicks you will miss it.', 3: 'You will find an <code>undefined</code> among a thousand lines. It doesn\'t say who sent it.' } },
      },
      {
        say: `<p>The last habit: <b>bisect</b>. A chain of steps gives a wrong result. Don't read all of it. Look in the middle. If it is right there, the fault
          is behind; if it is wrong, in front. Each look halves what is left, so ten steps take about four looks.</p>
          <p>This tune should come out as <code>[48, 51, 55, 60, 60, 55, 51, 48]</code>: down an octave, only the notes of the chord, then there and back.
          It has eight notes, but not those.</p>`,
        task: `Print what the pipeline holds after two steps, decide which half is wrong, and repair the one step that is.`,
        code: `const chord = [0, 3, 7]\nconst lower = list => list.map(m => m - 12)\nconst unique = list => [...new Set(list)]\nconst inChord = list => list.filter(m => chord.includes(m % 12))\nconst upward = list => [...list].sort((a, b) => a - b)\nconst andBack = list => list.concat(list.reverse())\n\nlet found = [72, 60, 61, 63, 67, 65, 63]\n\nlet a = lower(found)\nlet b = unique(a)\nlet c = inChord(b)\nlet d = upward(c)\nlet tune = andBack(d)\n\nprint(tune)\ntune.forEach((m, i) => note(m, 0.18, i * 0.2))\n`,
        wants: ['tune', 'andBack', 'unique', 'upward'],
        check: lab(r => {
          const { tune, andBack } = r.got, l = [1, 2, 3], g = andBack(l);
          if (!Array.isArray(tune) || tune.join() !== '48,51,55,60,60,55,51,48') return `The tune is ${say(tune)}. Print a, b, c and d: up to where is it still right?`;
          if (g.join() !== '1,2,3,3,2,1') return `The tune is right now, but andBack([1, 2, 3]) gives ${say(g)}. Repair the step itself.`;
          return l.join() === '1,2,3' ? true : 'andBack still turns round the list it was handed. That is the same fault, waiting for the next one who uses it.';
        }),
        hints: ['<code>d</code> is right just before the last step if you print it there. Print it once more after the last line.', '<code>reverse()</code> works in place: by the time concat looks, both are the same turned-round list. Turn a copy.'],
        solution: `const chord = [0, 3, 7]\nconst lower = list => list.map(m => m - 12)\nconst unique = list => [...new Set(list)]\nconst inChord = list => list.filter(m => chord.includes(m % 12))\nconst upward = list => [...list].sort((a, b) => a - b)\nconst andBack = list => list.concat([...list].reverse())\n\nlet found = [72, 60, 61, 63, 67, 65, 63]\n\nlet a = lower(found)\nlet b = unique(a)\nprint('after two', b)\nlet c = inChord(b)\nlet d = upward(c)\nprint('after four', d)\nlet tune = andBack(d)\n\nprint(tune)\ntune.forEach((m, i) => note(m, 0.18, i * 0.2))\n`,
      },
    ],
    outro: `One truth, one draw, one listener. And when something is wrong: make it say so, then look in the middle.`,
  },

  // ---------------------------------------------------------------- the capstone
  {
    id: 'piece', title: 'a piece that writes itself', minutes: 40, bench: 'lab',
    blurb: 'the capstone: a seeded dice, a chain of notes, a voice from samples, a form, and your own piece',
    steps: [
      {
        say: `<p>Now everything together: a small generative piece in several files, that can be played again exactly.</p>
          <p>It starts with a <b>Markov chain</b>: for each note, a list of what may come next. From 57 you may go to 60, 64 or 57 again. A note that is in the list
          twice is chosen twice as often. That is all there is to it, and it already sounds as if it knows where it is going.</p>
          <pre>const paths = { 57: [60, 64, 57], 60: [62, 57], … }</pre>
          <p>The names in an object are text, but <code>paths[57]</code> finds <code>'57'</code> all the same.</p>`,
        task: `Write <code>chain</code> in markov.js: an endless generator that yields <code>start</code>, and then each time picks one of the notes in
          <code>paths[m]</code> with <code>roll()</code>, a number from 0 to 1.`,
        code: `// file: dice.js\nexport function dice(seed) {\n  return () => {\n    seed = (seed * 1664525 + 1013904223) % 4294967296\n    return seed / 4294967296\n  }\n}\n\n// file: markov.js\nexport function* chain(paths, start, roll) {\n  yield start\n  // your turn\n}\n\n// file: main.js\nimport { dice } from './dice.js'\nimport { chain } from './markov.js'\n\nconst paths = {\n  57: [60, 64, 57], 60: [62, 57, 64], 62: [60, 64],\n  64: [67, 62, 57], 67: [69, 64], 69: [67, 57],\n}\nlet at = 0\nfor (let m of chain(paths, 57, dice(7))) {\n  note(m, 0.18, at)\n  at = at + 0.2\n  if (at > 6) break\n}\n`,
        check: lab(r => {
          const f = r.files['markov.js'] && r.files['markov.js'].chain;
          if (!isFn(f)) return 'markov.js should export chain.';
          const paths = { 1: [2, 3], 2: [1, 3, 3], 3: [1, 2] };
          const rolls = [0, 0.99, 0.4, 0.6, 0.1, 0.7, 0.5, 0.99, 0.01]; let k = 0;
          const got = take(f(paths, 1, () => rolls[k++ % rolls.length]), 9);
          if (got.length < 9) return `It stops after ${got.length} note${got.length === 1 ? '' : 's'}: <code>while (true)</code>.`;
          for (let i = 1; i < got.length; i++) if (!(paths[got[i - 1]] || []).includes(got[i])) return `After ${got[i - 1]} it went to ${say(got[i])}, which is not in its list ${say(paths[got[i - 1]])}. ${got[i] === undefined ? 'Rounding down keeps you inside: Math.floor.' : 'Look up the list of the note you are on now.'}`;
          if (got.join() !== '1,2,3,1,3,1,3,2,3') return `It stays on the paths, but doesn't follow the dice evenly. With rolls 0, 0.99, 0.4… I expected 1 2 3 1 3, and got ${got.slice(0, 5).join(' ')}. Take item <code>Math.floor(roll() * list.length)</code>, one roll per note.`;
          return pitched(r.tones).length > 20 ? true : 'The chain is right. Let main.js play it for about six seconds.';
        }),
        hints: ['Keep the note you are on: <code>let m = start</code>. In the loop, <code>let next = paths[m]</code> is the list.', '<code>m = next[Math.floor(roll() * next.length)]</code>, then <code>yield m</code>.'],
        solution: `// file: dice.js\nexport function dice(seed) {\n  return () => {\n    seed = (seed * 1664525 + 1013904223) % 4294967296\n    return seed / 4294967296\n  }\n}\n\n// file: markov.js\nexport function* chain(paths, start, roll) {\n  let m = start\n  while (true) {\n    yield m\n    let next = paths[m]\n    m = next[Math.floor(roll() * next.length)]\n  }\n}\n\n// file: main.js\nimport { dice } from './dice.js'\nimport { chain } from './markov.js'\n\nconst paths = {\n  57: [60, 64, 57], 60: [62, 57, 64], 62: [60, 64],\n  64: [67, 62, 57], 67: [69, 64], 69: [67, 57],\n}\nlet at = 0\nfor (let m of chain(paths, 57, dice(7))) {\n  note(m, 0.18, at)\n  at = at + 0.2\n  if (at > 6) break\n}\n`,
      },
      {
        say: `<p>A voice of your own, computed into a typed array. Two sines: the note, and a quieter one three times as fast that dies away sooner. That gives a small struck
          sound.</p>
          <p><code>Math.exp(-t * 4)</code> falls from 1 towards 0 without ever getting there, so at the end of the array there is still something left: a click.
          And at the start it would jump too, if the wave didn't happen to begin at 0.</p>`,
        task: `Make <code>render(m, secs)</code> end at 0: over the last 10 ms, multiply by something that goes from 1 to 0. Keep the peak at 1 or less.`,
        zoom: true,
        code: `// file: voice.js\nexport function render(m, secs) {\n  let out = new Float32Array(Math.round(secs * SR))\n  let f = 2 * Math.PI * mtof(m) / SR\n  for (let i = 0; i < out.length; i++) {\n    let t = i / SR\n    let body = 0.6 * Math.sin(f * i) * Math.exp(-t * 4)\n    let ping = 0.3 * Math.sin(3 * f * i) * Math.exp(-t * 14)\n    let fade = 1               // your turn\n    out[i] = (body + ping) * fade\n  }\n  return out\n}\n\n// file: main.js\nimport { render } from './voice.js'\n\nlet notes = [57, 64, 60, 69]\nnotes.forEach((m, i) => play(render(m, 0.38), i * 0.4))\n`,
        check: lab(r => {
          const f = r.files['voice.js'] && r.files['voice.js'].render;
          if (!isFn(f)) return 'voice.js should export render.';
          for (const [m, secs] of [[57, 0.38], [62, 0.21], [45, 0.503]]) {
            const s = f(m, secs), n = Math.round(secs * SR);
            if (!s || Math.abs(s.length - n) > 1) return `render(${m}, ${secs}) should have ${n} samples; it has ${s && s.length}.`;
            if (s.some(x => x !== x)) return 'There is a NaN among the samples: a division by 0, or a name that is undefined?';
            const p = peakIn(s, 0, secs), last = Math.abs(s[s.length - 1]);
            if (p > 1) return `The peak is ${p.toFixed(2)}, over 1.`;
            if (p < 0.2) return `The peak is only ${p.toFixed(2)}: the fade takes too much.`;
            if (last > 0.004 || peakIn(s, secs - 0.0006, secs) > 0.05) return `render(${m}, ${secs}) still ends at ${last.toFixed(3)}. <code>(out.length - i) / 480</code> goes from 1 to 0 over the last 480 samples; before that it is bigger than 1, so hold it at 1.`;
            if (peakIn(s, secs * 0.4, secs * 0.6) < 0.05) return 'The middle has gone quiet: fade only at the end.';
          }
          return near(freqIn(f(69, 0.6), 0.2, 0.5), 440, 3) ? true : 'The pitch changed: note 69 should give 440 Hz.';
        }),
        hints: ['<code>Math.min(1, (out.length - i) / 480)</code>'],
        solution: `// file: voice.js\nexport function render(m, secs) {\n  let out = new Float32Array(Math.round(secs * SR))\n  let f = 2 * Math.PI * mtof(m) / SR\n  for (let i = 0; i < out.length; i++) {\n    let t = i / SR\n    let body = 0.6 * Math.sin(f * i) * Math.exp(-t * 4)\n    let ping = 0.3 * Math.sin(3 * f * i) * Math.exp(-t * 14)\n    let fade = Math.min(1, (out.length - i) / 480)\n    out[i] = (body + ping) * fade\n  }\n  return out\n}\n\n// file: main.js\nimport { render } from './voice.js'\n\nlet notes = [57, 64, 60, 69]\nnotes.forEach((m, i) => play(render(m, 0.38), i * 0.4))\n`,
      },
      {
        say: `<p>An endless chain is not a piece yet. A piece has a <b>form</b>: it opens, something changes, it ends. Written down as data, a form is a list you can
          read at a glance:</p>
          <pre>{ steps: 16, chance: 0.4, up: 0,  loud: 0.4 }\n{ steps: 32, chance: 0.9, up: 12, loud: 0.8 }</pre>
          <p>Each part has a number of steps, the chance that a step has a note, a transposition and a loudness. A function turns the form into a <b>score</b>:
          a plain list of events with a time. Nothing sounds yet, and that is the point. A list you can print, count and test.</p>`,
        task: `Write <code>score(form, notes, roll, gap)</code>. Go through all the steps of all the parts. If <code>roll() &lt; part.chance</code>, take the next note
          from <code>notes</code> (<code>notes.next().value</code>) and add <code>{ at, m, loud }</code>.`,
        code: `// file: form.js\nexport const form = [\n  { steps: 16, chance: 0.4, up: 0, loud: 0.4 },\n  { steps: 32, chance: 0.9, up: 12, loud: 0.8 },\n  { steps: 16, chance: 0.3, up: 0, loud: 0.3 },\n]\n\nexport function score(form, notes, roll, gap) {\n  let events = []\n  let at = 0\n  // your turn: a loop over the parts, one over the steps\n  return events\n}\n\n// file: main.js\nimport { form, score } from './form.js'\n\nfunction* up() {\n  while (true) yield* [57, 60, 64, 67]   // each of these in turn\n}\nlet events = score(form, up(), Math.random, 0.1)\nprint(events.length, 'events')\nfor (let e of events) note(e.m, 0.1, e.at, e.loud)\n`,
        check: lab(r => {
          const f = r.files['form.js'] && r.files['form.js'].score;
          if (!isFn(f)) return 'form.js should export score.';
          function* n() { for (let i = 50; ; i++) yield i; }
          const rolls = [0.1, 0.9, 0.2, 0.3, 0.95, 0.6]; let k = 0;
          const ev = f([{ steps: 4, chance: 0.5, up: 0, loud: 0.2 }, { steps: 2, chance: 0.7, up: 12, loud: 1 }], n(), () => rolls[k++], 0.5);
          if (!Array.isArray(ev) || !ev.length) return 'score gives back an empty list.';
          if (ev.length !== 4) return `With my small form and my dice there should be 4 events; there are ${ev.length}. One roll per step, and a note when it is <i>below</i> the chance.`;
          const at = ev.map(e => +(+e.at).toFixed(6)), m = ev.map(e => e.m), l = ev.map(e => e.loud);
          if (!equal(at, [0, 1, 1.5, 2.5])) return `Their times are ${at.join(', ')}; I expected 0, 1, 1.5, 2.5. The time moves on at every step, also at a silent one, and doesn't go back to 0 for a new part.`;
          if (!equal(m, [50, 51, 52, 65])) return `Their notes are ${m.join(', ')}; I expected 50, 51, 52, 65: the next note only when it is needed, plus <code>part.up</code>.`;
          return equal(l, [0.2, 0.2, 0.2, 1]) ? true : `Their loudness is ${l.join(', ')}; it should be the loud of their part: 0.2, 0.2, 0.2, 1.`;
        }),
        hints: ['<code>for (let part of form) { for (let i = 0; i &lt; part.steps; i++) { … at = at + gap } }</code>', '<code>events.push({ at, m: notes.next().value + part.up, loud: part.loud })</code>'],
        solution: `// file: form.js\nexport const form = [\n  { steps: 16, chance: 0.4, up: 0, loud: 0.4 },\n  { steps: 32, chance: 0.9, up: 12, loud: 0.8 },\n  { steps: 16, chance: 0.3, up: 0, loud: 0.3 },\n]\n\nexport function score(form, notes, roll, gap) {\n  let events = []\n  let at = 0\n  for (let part of form) {\n    for (let i = 0; i < part.steps; i++) {\n      if (roll() < part.chance) {\n        let m = notes.next().value + part.up\n        events.push({ at, m, loud: part.loud })\n      }\n      at = at + gap\n    }\n  }\n  return events\n}\n\n// file: main.js\nimport { form, score } from './form.js'\n\nfunction* up() {\n  while (true) yield* [57, 60, 64, 67]   // each of these in turn\n}\nlet events = score(form, up(), Math.random, 0.1)\nprint(events.length, 'events')\nfor (let e of events) note(e.m, 0.1, e.at, e.loud)\n`,
      },
      {
        say: `<p>All the parts in one place, and a scheduler that plays the score. It runs, but it isn't finished: one part only, a different piece every time, and far too
          short.</p>
          <p>The checker is easygoing. It wants: 10 seconds or more, 24 notes or more, the same piece twice in a row, no level over 1, a beginning, middle and
          end that aren't all alike, and silence at the end. How it sounds is yours. Change the paths, the voice, the gap, the form. Add drums. Try other seeds until one
          surprises you.</p>`,
        task: `Turn it into your piece.`,
        seconds: 30,
        code: `// file: tools.js\nexport function dice(seed) {\n  return () => {\n    seed = (seed * 1664525 + 1013904223) % 4294967296\n    return seed / 4294967296\n  }\n}\nexport function* chain(paths, start, roll) {\n  let m = start\n  while (true) {\n    yield m\n    m = paths[m][Math.floor(roll() * paths[m].length)]\n  }\n}\nexport function score(form, notes, roll, gap) {\n  let events = []\n  let at = 0\n  for (let part of form) {\n    for (let i = 0; i < part.steps; i++) {\n      if (roll() < part.chance) {\n        let m = notes.next().value + part.up\n        events.push({ at, m, loud: part.loud })\n      }\n      at = at + gap\n    }\n  }\n  return events\n}\n\n// file: voice.js\nexport function render(m, secs) {\n  let data = new Float32Array(Math.round(secs * SR))\n  let f = 2 * Math.PI * mtof(m) / SR\n  for (let i = 0; i < data.length; i++) {\n    let t = i / SR\n    let wave = 0.6 * Math.sin(f * i) * Math.exp(-t * 4)\n    data[i] = wave * Math.min(1, (data.length - i) / 480)\n  }\n  return data\n}\nexport function strike(m, loud, when) {\n  let data = render(m, 0.6)\n  let sound = ctx.createBuffer(1, data.length, SR)\n  sound.copyToChannel(data, 0)\n  let source = ctx.createBufferSource()\n  let amp = ctx.createGain()\n  source.buffer = sound\n  amp.gain.value = loud\n  source.connect(amp).connect(ctx.destination)\n  source.start(when)\n}\n\n// file: main.js\nimport { dice, chain, score } from './tools.js'\nimport { strike } from './voice.js'\n\nconst roll = Math.random\nconst gap = 0.2\nconst paths = {\n  57: [60, 64, 57], 60: [62, 57, 64], 62: [60, 64],\n  64: [67, 62, 57], 67: [69, 64], 69: [67, 57],\n}\nconst form = [\n  { steps: 16, chance: 0.8, up: 0, loud: 0.5 },\n]\n\nlet events = score(form, chain(paths, 57, roll), roll, gap)\nlet start = ctx.currentTime + 0.1\nlet k = 0\n\nfunction tick() {\n  let soon = ctx.currentTime + 0.1\n  while (k < events.length && start + events[k].at < soon) {\n    let e = events[k]\n    strike(e.m, e.loud, start + e.at)\n    k++\n  }\n  if (k === events.length) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
        check: lab(async r => {
          const s = r.samples;
          if (!s) return 'Nothing sounds yet.';
          const secs = s.length / SR, all = x => [...x.starts.map(e => e.at), ...x.tones.map(e => e.at), ...x.plays.map(e => e.at)].sort((a, b) => a - b);
          const n = all(r);
          if (secs < 10) return `It lasts ${secs.toFixed(1)} seconds; I want at least 10. More parts in the form, more steps, or a longer gap.`;
          if (r.world.cut || secs > 29) return 'It is still going when the lab closes at 30 seconds: give it an end.';
          if (n.length < 24) return `${n.length} notes; at least 24, please.`;
          if (r.info.peak > 1) return `It reaches ${r.info.peak.toFixed(2)}: over 1 it is cut off. Turn the loudest part down.`;
          const cut = [0, 1, 2].map(i => [i * secs / 3, (i + 1) * secs / 3]);
          const many = cut.map(([a, b]) => n.filter(t => t >= a && t < b).length), lv = cut.map(([a, b]) => dB(rmsIn(s, a, b))), br = cut.map(([a, b]) => bright(s, a, b));
          const differ = Math.max(...many) - Math.min(...many) >= 5 || Math.max(...lv) - Math.min(...lv) > 3 || Math.max(...br) / Math.max(1e-9, Math.min(...br)) > 1.3;
          if (!differ) return `Its beginning, middle and end are much alike: ${many.join(', ')} notes, at ${lv.map(x => x.toFixed(0)).join(', ')} dB. Let the form change something.`;
          const again = await r.rerun(), t = again.samples;
          if (!t) return 'The second time it stayed silent.';
          let off = Math.abs(t.length - s.length) > 2 ? 9 : 0;
          for (let i = 0; i < Math.min(s.length, t.length); i += 3) off = Math.max(off, Math.abs(s[i] - t[i]));
          if (off > 1e-3) return 'I ran it twice and got two different pieces. Is there a <code>Math.random</code> left? <code>dice(7)</code> gives you a roll that repeats.';
          return true;
        }),
        hints: ['<code>const roll = dice(7)</code> makes it repeatable.', 'With a gap of 0.2 you need more than 50 steps for 10 seconds. Give the form three parts with different chance, up and loud.', 'If it goes over 1: notes ring for 0.6 s, so three of them overlap. Keep loud under 0.6.'],
        solution: `// file: tools.js\nexport function dice(seed) {\n  return () => {\n    seed = (seed * 1664525 + 1013904223) % 4294967296\n    return seed / 4294967296\n  }\n}\nexport function* chain(paths, start, roll) {\n  let m = start\n  while (true) {\n    yield m\n    m = paths[m][Math.floor(roll() * paths[m].length)]\n  }\n}\nexport function score(form, notes, roll, gap) {\n  let events = []\n  let at = 0\n  for (let part of form) {\n    for (let i = 0; i < part.steps; i++) {\n      if (roll() < part.chance) {\n        let m = notes.next().value + part.up\n        events.push({ at, m, loud: part.loud })\n      }\n      at = at + gap\n    }\n  }\n  return events\n}\n\n// file: voice.js\nexport function render(m, secs) {\n  let data = new Float32Array(Math.round(secs * SR))\n  let f = 2 * Math.PI * mtof(m) / SR\n  for (let i = 0; i < data.length; i++) {\n    let t = i / SR\n    let wave = 0.6 * Math.sin(f * i) * Math.exp(-t * 4)\n    wave += 0.2 * Math.sin(3 * f * i) * Math.exp(-t * 14)\n    data[i] = wave * Math.min(1, (data.length - i) / 480)\n  }\n  return data\n}\nexport function strike(m, loud, when) {\n  let data = render(m, 0.6)\n  let sound = ctx.createBuffer(1, data.length, SR)\n  sound.copyToChannel(data, 0)\n  let source = ctx.createBufferSource()\n  let amp = ctx.createGain()\n  source.buffer = sound\n  amp.gain.value = loud\n  source.connect(amp).connect(ctx.destination)\n  source.start(when)\n}\n\n// file: main.js\nimport { dice, chain, score } from './tools.js'\nimport { strike } from './voice.js'\n\nconst roll = dice(7)\nconst gap = 0.18\nconst paths = {\n  57: [60, 64, 57], 60: [62, 57, 64], 62: [60, 64],\n  64: [67, 62, 57], 67: [69, 64], 69: [67, 57],\n}\nconst form = [\n  { steps: 20, chance: 0.4, up: 0, loud: 0.3 },\n  { steps: 32, chance: 0.9, up: 12, loud: 0.5 },\n  { steps: 16, chance: 0.4, up: -12, loud: 0.3 },\n]\n\nlet events = score(form, chain(paths, 57, roll), roll, gap)\nlet start = ctx.currentTime + 0.1\nlet k = 0\n\nfunction tick() {\n  let soon = ctx.currentTime + 0.1\n  while (k < events.length && start + events[k].at < soon) {\n    let e = events[k]\n    strike(e.m, e.loud, start + e.at)\n    k++\n  }\n  if (k === events.length) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
      },
      {
        say: `<p>To take it out of the lab, make a folder with your files and an index.html:</p>
          <pre>&lt;button id="go"&gt;play&lt;/button&gt;\n&lt;script type="module" src="main.js"&gt;&lt;/script&gt;</pre>
          <p>Four things differ from here:</p>
          <ul><li>You make the context yourself, <code>const ctx = new AudioContext()</code>, and hand it to the functions that need it. <code>SR</code> is then
          <code>ctx.sampleRate</code>; it can be 44100.</li>
          <li>A browser stays silent until someone has clicked. Start in the click: <code>await ctx.resume()</code>, then your first tick.</li>
          <li><code>note</code>, <code>drum</code>, <code>play</code> and <code>mtof</code> are the lab's own words. You have written everything they do.</li>
          <li>Modules need a server; opening the file with a double click won't do. In the folder, <code>python3 -m http.server</code> is one.</li></ul>`,
        quiz: { q: 'Your piece is on a page. In your own browser it plays at once; for a friend it is silent until they reload. Where do you look first?',
          options: ['the friend\'s sound card', 'whether <code>ctx.state</code> is <code>\'suspended\'</code> when you start: is the start inside a click?', 'the look-ahead: 0.1 s is too short for a slow computer', 'the server, it is probably sending the files too late'], answer: 1,
          why: 'Yes. A browser that knows you may let your page start by itself, and for a new visitor it won\'t. Always start in a click, and test in a private window.',
          wrong: { 0: 'Then other pages would be silent too.', 2: 'That would give a stumbling beat, not silence.', 3: 'Late files give an error or a late start. They don\'t need a reload.' } },
      },
    ],
    outro: `You can now read most JavaScript you will meet, and you know how sound works in it. The next piece doesn't need a lesson.`,
  },
];

export const deepPuzzles = [
  {
    id: 'signal-nth', title: 'one in n', bench: 'lab',
    say: `<p>A clock divider passes on one pulse in every n. Written as a function that makes functions: <code>every(3, f)</code> gives back a function. Call that
      one as often as you like; it calls <code>f</code> the 1st, 4th, 7th… time, with whatever it was given.</p>`,
    task: 'Write <code>every(n, f)</code>. Two dividers mustn\'t disturb each other.',
    code: `function every(n, f) {\n  return f\n}\n\nlet kick = every(4, at => drum('kick', at))\nlet clap = every(3, at => drum('snare', at))\nfor (let i = 0; i < 24; i++) {\n  drum('hat', i * 0.12, 0.3)\n  kick(i * 0.12)\n  clap(i * 0.12)\n}\n`,
    wants: ['every'],
    check: lab(r => {
      const a = [], b = [], f = r.got.every(3, x => a.push(x)), g = r.got.every(2, x => b.push(x));
      if (!isFn(f)) return 'every should give back a function.';
      for (let i = 1; i <= 8; i++) { f(i); if (i > 2) g(i * 10); }
      if (a.length === 8) return 'Every pulse comes through.';
      if (a.join() !== '1,4,7') return `every(3, f), called with 1 to 8, let through ${say(a)}; I expected 1, 4, 7.`;
      return b.join() === '30,50,70' ? true : `A second divider, by 2, called with 30 to 80, let through ${say(b)}; I expected 30, 50, 70. Does each have its own count?`;
    }),
    hints: ['A <code>let count = 0</code> inside every, but outside the function it gives back.', '<code>if (count % n === 0) f(x)</code>, then count up, whether it passed or not.'],
    solution: `function every(n, f) {\n  let count = 0\n  return (...given) => {\n    if (count % n === 0) f(...given)\n    count++\n  }\n}\n\nlet kick = every(4, at => drum('kick', at))\nlet clap = every(3, at => drum('snare', at))\nfor (let i = 0; i < 24; i++) {\n  drum('hat', i * 0.12, 0.3)\n  kick(i * 0.12)\n  clap(i * 0.12)\n}\n`,
  },
  {
    id: 'signal-lookahead', title: 'the roll that falls behind', bench: 'lab', grid: 'asked',
    say: `<p>This scheduler has worked for months. Then someone played a fast roll, a note every 15 ms, and it fell apart: the bars show notes asked for after their
      time.</p>`,
    task: 'One word is wrong. Every note on time, 100 of them, 15 ms apart.',
    code: BLIP + `\nlet next = 0.2\nlet k = 0\n\nfunction tick() {\n  if (k < 100 && next < ctx.currentTime + 0.1) {\n    blip(60 + k % 12, next)\n    next = next + 0.015\n    k++\n  }\n  if (k === 100) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
    check: lab(r => {
      const s = r.starts;
      if (s.length !== 100) return `${s.length} notes; I expected 100.`;
      const late = lateness(s, 'asked').filter(x => x > 5e-4).length;
      if (late) return `${late} of the 100 were handed over too late. The timer wakes every 25 ms or so. How many notes fit in that, and how many does it hand over each time?`;
      return Math.max(...lateness(s, 0.015)) < 1e-3 && near(s[99].at - s[0].at, 99 * 0.015, 1e-3) ? true : 'On time, but no longer 15 ms apart.';
    }),
    hints: ['<code>if</code> looks once per tick. What looks again, until there is nothing left to do?'],
    solution: BLIP + `\nlet next = 0.2\nlet k = 0\n\nfunction tick() {\n  while (k < 100 && next < ctx.currentTime + 0.1) {\n    blip(60 + k % 12, next)\n    next = next + 0.015\n    k++\n  }\n  if (k === 100) clearInterval(timer)\n}\nlet timer = setInterval(tick, 25)\n`,
  },
  {
    id: 'signal-delay', title: 'an echo in a ring', bench: 'lab',
    say: `<p>A delay with feedback keeps the last <code>gap</code> samples it put out in a typed array that is used round and round: a <b>ring buffer</b>. For each sample: read what
      was written there one round ago, add the input, write the result back in the same place, a bit softer next time round.</p>
      <pre>out = in + feedback * (out, gap samples ago)</pre>`,
    task: `Write <code>echo(samples, gap, feedback)</code>. It gives back a new array of the same length. Make at most two arrays, however long the sound is.`,
    code: `function echo(samples, gap, feedback) {\n  let out = new Float32Array(samples.length)\n  let ring = new Float32Array(gap)\n  for (let i = 0; i < samples.length; i++) {\n    out[i] = samples[i]\n  }\n  return out\n}\n\nlet dry = new Float32Array(SR * 2)\nfor (let i = 0; i < 4000; i++) {\n  dry[i] = 0.6 * Math.sin(i * 0.09) * (1 - i / 4000)\n}\nplay(echo(dry, 14400, 0.6))\n`,
    wants: ['echo'],
    check: lab(r => {
      const x = new Float32Array(40); x[0] = 1; x[3] = -0.5;
      const want = (gap, fb) => { const y = new Float32Array(40); for (let i = 0; i < 40; i++) y[i] = x[i] + (i >= gap ? fb * y[i - gap] : 0); return y; };
      for (const [gap, fb] of [[10, 0.5], [7, 0.8], [1, 0.25]]) {
        const g = r.got.echo(x, gap, fb), w = want(gap, fb);
        if (!g || g.length !== 40) return `echo gave back ${g && g.length} samples for 40.`;
        const i = w.findIndex((v, k) => !(Math.abs(v - g[k]) < 1e-5));
        if (i >= 0) return `With a click at 0, gap ${gap} and feedback ${fb}, sample ${i} should be ${+w[i].toFixed(4)}; it is ${say(+(+g[i]).toFixed(4))}.${i === 2 * gap ? ' The first echo is right, the echo of the echo is missing: write the <i>output</i> into the ring, not the input.' : ''}`;
      }
      return x[0] === 1 && x[10] === 0 ? true : 'It changed the sound it was handed.';
    }),
    hints: ['The place in the ring is <code>i % gap</code>.', '<code>let y = samples[i] + feedback * ring[i % gap]</code>, then y goes to <code>out[i]</code> and into the ring.'],
    solution: `function echo(samples, gap, feedback) {\n  let out = new Float32Array(samples.length)\n  let ring = new Float32Array(gap)\n  for (let i = 0; i < samples.length; i++) {\n    let place = i % gap\n    let y = samples[i] + feedback * ring[place]\n    ring[place] = y\n    out[i] = y\n  }\n  return out\n}\n\nlet dry = new Float32Array(SR * 2)\nfor (let i = 0; i < 4000; i++) {\n  dry[i] = 0.6 * Math.sin(i * 0.09) * (1 - i / 4000)\n}\nplay(echo(dry, 14400, 0.6))\n`,
  },
];
