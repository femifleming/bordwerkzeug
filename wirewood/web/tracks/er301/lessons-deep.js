// er301, the deep chapter (lessons 10 to 15 and two puzzles): from "it makes a sound" to "I can write,
// speed up, debug and ship any unit I can think of". Every number said here is measured by a step.
import * as X from './examples.js';
import * as D from './examples-deep.js';
import { measure, goertzel, near } from '../iron/clang.js';
import { connects, neonAlign } from './sim.js';
import { tone, aliasDb, underDb, sinadDb, thdDb, peakHz, repeatError, steadiness, softClipPluck, worstDifference } from './deep.js';

const heard = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.error ? r.error : r.samples ? null : 'No sound came back.');
const lintErr = r => { const e = (r.lint || []).find(l => l[2] === 'error'); return e ? `line ${e[0]}: ${e[1]}` : null; };
const seg = (r, a, b) => measure(r.samples, r.sr, a * r.sr, b * r.sr);
const ranLua = r => (r.unavailable ? null : r.error ? r.error : !r.mono ? 'The unit didn\'t load.' : null);
const ctl = (u, type) => u && Object.entries(u.controls).find(([, c]) => c.type === type);
const objOf = (u, cls) => u && (Object.entries(u.objects).find(([, c]) => c === cls) || [])[0];
const shown = (u, id) => (u.views.expanded || []).includes(id);

export const deepLessons = [
  // ------------------------------------------------------------------ 10
  {
    id: 'osc', title: 'oscillators done right', minutes: 22, bench: 'obj', lang: 'cpp',
    chapter: 'going deep', chapterNote: 'the real techniques, measured: by the end you can write, speed up, debug and ship any unit',
    blurb: 'a phase accumulator, V/oct, aliasing and polyBLEP, hard sync, a Pitch control',
    steps: [
      {
        say: `<p>The first chapter's units all changed a sound that came in. Now one that <b>makes</b> sound: an oscillator.
          Every digital oscillator is built on one number, the <b>phase</b>: where in its cycle the wave is, from 0 (the start)
          to 1 (the end). Each sample the phase moves on by <code>frequency / sampleRate</code>, and at 1 it wraps to 0.
          That's a <b>phase accumulator</b>. The wave's shape is whatever you draw from the phase: the phase itself, stretched
          to -1..1, is a sawtooth.</p>
          <p>Two habits. Keep the phase in <b>0..1</b>, not in radians: the wrap is one subtraction, no π anywhere. And wrap
          with <code>if (mPhase &gt;= 1.0f) mPhase -= 1.0f;</code>, not by setting it to 0: the little bit past 1 is where the
          next cycle really began, and throwing it away makes the pitch slightly flat.</p>
          <p><code>globalConfig.samplePeriod</code> is 1 / sample rate, so the firmware's oscillators multiply instead of divide.</p>`,
        task: `Make the phase move. The rig sets Frequency to 220.`,
        code: D.SAW, rig: { set: { Frequency: 220 } },
        check: r => heard(r) || (near(seg(r, 0.1, 1.9).hz, 220, 0.5) && near(r.sound.peak, 0.5, 0.02) ? true : `I measure ${seg(r, 0.1, 1.9).hz.toFixed(1)} Hz: it should be 220, at ±0.5 (5 V).`),
        hints: ['mPhase += step;', 'if (mPhase >= 1.0f) mPhase -= 1.0f;'],
        solution: D.SAW_DONE,
      },
      {
        say: `<p>Pitch. On the ER-301 a signal of <b>1.0 is 10 volts</b>, so one volt, one octave, is <b>0.1</b>.
          A pitch input doubles the frequency for every 0.1: <code>f = f0 · 2<sup>10·v</sup></code>. In C that's
          <code>expf(v * 6.9314718f)</code>, because 2<sup>x</sup> = e<sup>x·ln 2</sup> and 10 · ln 2 = 6.93…
          (<code>expf</code> is one of the few maths calls the firmware gives packages). The stock Sine Osc does exactly
          this, four samples at a time, and first keeps <code>v</code> inside ±1 (±10 V).</p>
          <p>The name matters too: the stock oscillators call the inlet <code>"V/Oct"</code>, and it's an <b>inlet</b>,
          not a parameter, because the sub-chain behind it is a signal. Here it's read once a frame, which is fine for
          melodies; lesson 13 makes it cheap enough to read every sample.</p>
          <p>The rig holds V/Oct at 0, then 0.1, then 0.2 (0, 1 and 2 volts). With the fader at 110 Hz that should be
          110, 220 and 440 Hz. This one draws a straight line instead.</p>`,
        task: `Make the frequency double every 0.1: <code>mFreq.value() * expf(6.9314718f * v)</code>.`,
        code: D.VOCT, rig: { in: 'V/Oct', input: 'stairs 0 0.1 0.2' },
        check: r => {
          if (heard(r)) return heard(r);
          const got = [seg(r, 0.05, 0.6).hz, seg(r, 0.72, 1.28).hz, seg(r, 1.4, 1.95).hz];
          return near(got[0], 110, 1) && near(got[1], 220, 1) && near(got[2], 440, 2) ? true : `At 0, 1 and 2 volts I measure ${got.map(x => x.toFixed(0)).join(', ')} Hz: it should be 110, 220, 440.`;
        },
        hints: ['float f = mFreq.value() * expf(6.9314718f * v);'],
        solution: D.VOCT_DONE,
      },
      {
        say: `<p>Now the problem every digital oscillator has. A sawtooth holds every harmonic: f, 2f, 3f … for ever.
          But at 48 kHz nothing above 24 kHz can exist. A harmonic that would be higher doesn't vanish: it
          <b>folds back</b> and lands somewhere it doesn't belong. That's <b>aliasing</b>. Play this saw at 2093 Hz
          (a high C) and its 23rd harmonic, 48 139 Hz, comes out at <b>139 Hz</b>: a low growl under a high note,
          and it slides the wrong way when you bend the pitch. (The ER-301's own saw is honestly named: <i>Aliasing Saw</i>.)</p>
          <p>The cure professionals use is <b>polyBLEP</b> (polynomial band-limited step). The trouble is the jump at the wrap:
          an instant drop of 2. So in the one sample before the jump and the one after, subtract a small curve that rounds
          the corner: two samples touched per cycle, two multiplies each. <code>t</code> is the phase, <code>dt</code> the step.</p>
          <p>Run it first as it is and look at the spectrum: the ticks along the bottom are where harmonics belong; every peak
          between them is an alias. The console says how loud the mess under the note is.</p>`,
        task: `Finish <code>polyblep</code> (the sample <b>before</b> the jump) and subtract it from the saw.`,
        code: D.BLEP, rig: { in: 'V/Oct', input: 'const 0', set: { Frequency: 2093 } }, spectrum: { f0: 2093, at: 0.5 },
        check: r => {
          if (heard(r)) return heard(r);
          const under = underDb(r.samples, r.sr, 2093, 0.5 * r.sr), a1 = tone(r.samples, r.sr, 2093, 0.5 * r.sr, 0.5 * r.sr + 32768);
          r.output = (r.output || '') + `\nunder the note (30 Hz to 1779 Hz, where a clean saw has nothing): ${under.toFixed(0)} dB below the note itself`;
          if (!near(a1, 0.316, 0.03)) return `The note itself changed (its fundamental is ${a1.toFixed(3)}, a saw's is 0.318): subtract only polyblep(mPhase, step).`;
          return under < -50 ? true : `Under the note there's still ${under.toFixed(0)} dB of things that aren't the note (a clean saw: below -50). Both branches of polyblep, then x -= polyblep(mPhase, step);`;
        },
        hints: ['if (t > 1.0f - dt) { t = (t - 1.0f) / dt; return t * t + t + t + 1.0f; }', 'x -= polyblep(mPhase, step);'],
        solution: D.BLEP_DONE,
      },
      {
        say: `<p>You just measured it: under a 2093 Hz note the plain saw leaves aliases only about 24 dB below the note,
          plainly audible. With polyBLEP they're under -50 dB. It doesn't remove <i>all</i> aliasing (the harmonics that fold
          to just below 24 kHz are still there, where they bother nobody); it removes the part that lands low, which is the part you hear.</p>`,
        quiz: { q: 'A plain saw at 2093 Hz, at 48 kHz. Its 12th harmonic would be 25 116 Hz. Where does it come out?',
          options: ['nowhere: the ER-301 filters it away', 'at 22 884 Hz: as far below 24 000 as it was above (48 000 − 25 116)', 'at 25 116 Hz, just quieter'], answer: 1,
          why: 'Yes: a frequency f above half the sample rate comes out at sample rate − f. So the 12th lands at 22 884 Hz (harmless) and the 23rd, 48 139 Hz, at 139 Hz (ugly).',
          wrong: { 0: 'Nothing filters it: inside process() the samples are already made. It folds.', 2: '25 116 Hz can\'t exist at 48 kHz: the highest is 24 000.' } },
      },
      {
        say: `<p><b>Hard sync</b>: a second oscillator (the master) forces this one to start its cycle again every time the
          master starts its own. The pitch you hear becomes the master's; this oscillator's frequency only changes the
          <i>colour</i>. Sweep it and you get that tearing sync sound.</p>
          <p>The ER-301 way, from the stock Sine Osc: the unit puts an <code>app.Comparator()</code> in <b>trigger mode</b> in
          front of a <code>"Sync"</code> inlet. The comparator turns whatever is in the sync sub-chain into zeros with one
          single sample above 0 at each rising edge. So the object's whole job is: <i>if sync[i] is above 0, phase = 0</i>.</p>
          <p>The rig sends a trigger every 218 samples (220.2 Hz) while your saw runs at 500 Hz. Synced, the output must repeat
          exactly every 218 samples.</p>`,
        task: `Reset the phase when <code>sync[i] &gt; 0</code>.`,
        code: D.SYNC, rig: { in: 'V/Oct', input: 'const 0', gates: { Sync: 'tick 218' }, set: { Frequency: 500 } },
        check: r => {
          if (heard(r)) return heard(r);
          const e = repeatError(r.samples, 218, 0.1 * r.sr, 1.9 * r.sr);
          return e < 0.02 && r.sound.peak > 0.3 ? true : `The wave doesn't repeat every 218 samples yet (it differs by ${e.toFixed(2)} from one master cycle to the next): if (sync[i] > 0.0f) mPhase = 0.0f;`;
        },
        hints: ['if (sync[i] > 0.0f) mPhase = 0.0f;'],
        solution: D.SYNC_DONE,
      },
      {
        bench: 'unit', lang: 'lua',
        say: `<p>The Lua half of an oscillator has one control you haven't met: <b>Pitch</b>
          (<code>Unit.ViewControl.Pitch</code>). Its fader reads in <b>cents</b> (1200 to the octave, ±3600), the firmware
          turns cents into the 0.1-an-octave signal for you, and its sub-chain is where a V/oct CV goes.</p>
          <p>It wraps an <code>app.ConstantOffset()</code>: an object that adds the fader's value to its sub-chain's signal,
          sample by sample. That goes into your <code>"V/Oct"</code> inlet with <code>connect</code> (not <code>tie</code>:
          this is a signal). The <code>app.MinMax()</code> beside it only measures the signal so the fader can draw its
          moving range. This is the stock Sine Osc's graph, line for line.</p>
          <p>And sync is a <b>Gate</b> control on a Comparator, as in lesson 4, but in <b>trigger</b> mode.</p>`,
        task: `Add the V/oct control and the sync gate (the four numbered comments), and put both in the expanded view.`,
        code: D.SAW_LUA, file: 'Saw.lua', header: D.SAW_H,
        check: r => {
          if (ranLua(r)) return ranLua(r);
          if (r.unavailable) return true;
          const u = r.mono, tune = objOf(u, 'ConstantOffset'), cmp = objOf(u, 'Comparator');
          if (!tune) return 'local tune = self:addObject("tune", app.ConstantOffset())';
          if (!connects(u, tune, 'Out', 'osc', 'V/Oct')) return `connect(${tune}, "Out", osc, "V/Oct"): the pitch is a signal, so it's connected, not tied.`;
          if (!u.branches[tune]) return `The CV needs a way in: self:addMonoBranch("${tune}", ${tune}, "In", ${tune}, "Out")`;
          const p = ctl(u, 'Pitch');
          if (!p) return 'controls.tune = Pitch { button = "V/oct", description = "V/oct", branch = branches.tune, offset = objects.tune, range = objects.tuneRange }';
          if (!cmp) return 'local sync = self:addObject("sync", app.Comparator())';
          if (u.modes[cmp] !== 'trigger') return `${cmp}:setTriggerMode(): one sample per rising edge, which is what the Sync inlet expects.`;
          if (!connects(u, cmp, 'Out', 'osc', 'Sync')) return `connect(${cmp}, "Out", osc, "Sync")`;
          const g = ctl(u, 'Gate');
          if (!g || !u.branches[cmp]) return 'A sub-chain for sync (addMonoBranch) and controls.sync = Gate { button = "sync", description = "Sync", branch = branches.sync, comparator = objects.sync }';
          return shown(u, p[0]) && shown(u, g[0]) ? true : `List "${p[0]}" and "${g[0]}" in the expanded view.`;
        },
        hints: ['local tune = self:addObject("tune", app.ConstantOffset())  and  local tuneRange = self:addObject("tuneRange", app.MinMax())', 'connect(tune, "Out", osc, "V/Oct")  connect(tune, "Out", tuneRange, "In")  self:addMonoBranch("tune", tune, "In", tune, "Out")', 'local sync = self:addObject("sync", app.Comparator())  sync:setTriggerMode()  connect(sync, "Out", osc, "Sync")  self:addMonoBranch("sync", sync, "In", sync, "Out")'],
        solution: D.SAW_LUA_DONE,
      },
    ],
    outro: `A phase, a pitch law, a band-limited edge, a sync inlet, a Pitch control: that's a real VCO. Chloaelis' Cell Filter and Scale String take V/oct the same way.`,
  },
];

export const deepPuzzles = [];
