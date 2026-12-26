// er301, the deep chapter: NEON, keeping a unit alive, and the capstone. The code is written once per step, with
// fill(): ⟪the answer¦what stands there first⟫.
import { fill } from '../../core/fill.js';
import { near } from '../iron/clang.js';
import { object, heard, seg } from './object.js';
import { connects } from './sim.js';
import { softClipPluck, worstDifference } from './deep.js';

const S = String.raw;
const make = (...a) => { const { solution, code } = fill(object(...a)); return { solution, code }; };

// ------------------------------------------------------------------ 15: NEON
const NEON = '#include <arm_neon.h>\n';
const CLIP = make('Warm', 'a soft clip: 4x / (1 + |4x|), at half the level', { inc: NEON + '#include <math.h>\n' }, S`⟪    float32x4_t drive = vdupq_n_f32(4.0f), one = vdupq_n_f32(1.0f), half = vdupq_n_f32(0.5f);
    for (int i = 0; i < FRAMELENGTH; i += 4)
    {
      float32x4_t x = vmulq_f32(drive, vld1q_f32(in + i));
      float32x4_t d = vaddq_f32(one, vabsq_f32(x));    // what to divide by
      float32x4_t r = vrecpeq_f32(d);                  // 1 / d, roughly
      r = vmulq_f32(r, vrecpsq_f32(d, r));             // much better
      vst1q_f32(out + i, vmulq_f32(half, vmulq_f32(x, r)));
    }
¦    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float x = 4.0f * in[i];
      out[i] = 0.5f * x / (1.0f + fabsf(x));
    }
⟫`);
const PHASES = make('Saw', 'a sawtooth, four samples at a time', { ins: [], params: { Frequency: '220.0f' }, inc: NEON, keep: 'float mPhase = 0.0f;\n' }, S`    float step = mFrequency.value() * globalConfig.samplePeriod;
    float32x4_t one = vdupq_n_f32(1.0f), half = vdupq_n_f32(0.5f);
    float32x4_t four = vdupq_n_f32(4.0f * step);       // each lane moves on by four samples
    float first[4] = {mPhase, mPhase + step, mPhase + 2.0f * step, mPhase + 3.0f * step};
    float32x4_t phase = vld1q_f32(first);
    for (int i = 0; i < FRAMELENGTH; i += 4)
    {
⟪      uint32x4_t past = vcgeq_f32(phase, one);         // all ones in the lanes that reached 1
      uint32x4_t take = vandq_u32(past, vreinterpretq_u32_f32(one));
      phase = vsubq_f32(phase, vreinterpretq_f32_u32(take));
¦      // if (phase >= 1) phase -= 1: but there are four of them
⟫      vst1q_f32(out + i, vsubq_f32(phase, half));
      phase = vaddq_f32(phase, four);
    }
    vst1q_f32(first, phase);
    mPhase = first[0] >= 1.0f ? first[0] - 1.0f : first[0];
`);
const BANK = make('Bank', 'four one-pole low-passes on the same sound, added up', { inc: NEON, make: '    for (int k = 0; k < 4; k++) mY[k] = 0.0f;\n', keep: 'float mY[4];                              // each filter\'s memory\n' }, S`    static const float a[4] = {0.01f, 0.03f, 0.1f, 0.3f};   // how fast each one follows
⟪    float32x4_t amount = vld1q_f32(a), y = vld1q_f32(mY);
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float32x4_t x = vdupq_n_f32(in[i]);              // the same sample for all four
      y = vaddq_f32(y, vmulq_f32(amount, vsubq_f32(x, y)));
      float32x2_t two = vadd_f32(vget_low_f32(y), vget_high_f32(y));
      two = vmul_f32(vpadd_f32(two, two), vdup_n_f32(0.25f));
      vst1_lane_f32(out + i, two, 0);                  // straight from NEON to memory
    }
    vst1q_f32(mY, y);
¦    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float sum = 0.0f;
      for (int k = 0; k < 4; k++)
      {
        mY[k] += a[k] * (in[i] - mY[k]);
        sum += mY[k];
      }
      out[i] = 0.25f * sum;
    }
⟫`);
const LEVEL = make('Level', 'the loudest sample of each frame, for a meter or a limiter', { outs: ['Level'], inc: NEON }, S`⟪    float32x4_t most = vdupq_n_f32(0.0f);
¦    float peak = 0.0f;
⟫    for (int i = 0; i < FRAMELENGTH; i += 4)
    {
      float32x4_t x = vabsq_f32(vld1q_f32(in + i));
⟪      most = vmaxq_f32(most, x);
¦      float a = vgetq_lane_f32(x, 0), b = vgetq_lane_f32(x, 1);
      float c = vgetq_lane_f32(x, 2), d = vgetq_lane_f32(x, 3);
      if (a > peak) peak = a;
      if (b > peak) peak = b;
      if (c > peak) peak = c;
      if (d > peak) peak = d;
⟫    }
⟪    float32x2_t two = vpmax_f32(vget_low_f32(most), vget_high_f32(most));
    float peak = vget_lane_f32(vpmax_f32(two, two), 0);   // once a frame
¦⟫    for (int i = 0; i < FRAMELENGTH; i++) level[i] = peak;
`);
const four = r => (r.asmUnavailable || r.vectors ? null : 'The sound is right, but the loop still works one sample at a time: load four with vld1q_f32, store four with vst1q_f32, and step by 4.');
const pluckOf = n => { const o = new Float32Array(n); for (let t = 0; t < n; t++) o[t] = 0.5 * Math.exp(-(t % 24000) / 6000) * Math.sin(2 * Math.PI * 220 * t / 48000); return o; };

const neon = {
  id: 'neon', title: 'NEON for real', minutes: 24, bench: 'cpu', lang: 'cpp',
  blurb: 'dividing without a divide, a branch without an if, loops turned on their side, and what to avoid',
  steps: [
    {
      say: `<p>In the speed lesson you multiplied four samples at once. Real loops have a division in them, or an <code>if</code>, or a
        memory of the sample before. This is how those go.</p>
        <p>First the division. This processor's NEON has none. It has a <b>guess</b>, <code>vrecpeq_f32(d)</code>, which gives
        1/d to about 8 bits, and a <b>correction</b>, <code>vrecpsq_f32(d, r)</code>. Multiply the guess by the correction
        and the number of right bits doubles:</p>
<pre>r = vrecpeq_f32(d);
r = vmulq_f32(r, vrecpsq_f32(d, r));</pre>
        <p>Once is enough for a sound effect. Twice gives you nearly all a float can hold. You'll also want
        <code>vabsq_f32</code> and <code>vaddq_f32</code>. Run the slow version first and note its cost.</p>`,
      task: `Do this soft clip four samples at a time.`,
      ...CLIP, rig: {},
      check: r => {
        if (heard(r)) return heard(r);
        const w = worstDifference(r.samples, softClipPluck(2));
        return w < 0.0005 ? four(r) || true : `It isn't the same sound any more: it's off by up to ${w.toFixed(4)}. ${w < 0.01 ? 'That\'s what the guess alone gives: correct it once.' : 'The original is 0.5 · x / (1 + |x|), with x four times the input.'}`;
      },
      hints: ['Load, multiply by vdupq_n_f32(4.0f), then d = vaddq_f32(one, vabsq_f32(x)).', 'x / d is vmulq_f32(x, r), with r the corrected 1 / d.', 'Before the loop: float32x4_t one = vdupq_n_f32(1.0f); and the same for 4.0f and 0.5f.'],
    },
    {
      say: `<p>An oscillator's phase looks like it needs the sample before. But the next four are known: phase, phase + step, + 2 steps,
        + 3 steps. Put those in the four <b>lanes</b> of one register and let every lane move on by <i>four</i> steps.</p>
        <p>Then the <code>if (phase >= 1) phase -= 1</code>. Four lanes can't take four different branches. So you compare
        without branching: <code>vcgeq_f32(a, b)</code> gives a <b>mask</b>, all bits 1 in lanes where a ≥ b and all 0 elsewhere. "And" the mask with
        the bits of 1.0, and you get 1.0 where it's needed and 0.0 where not. Subtract that everywhere.</p>
        <p><code>vandq_u32</code> works on whole numbers, so tell the compiler to look at the same bits another way:
        <code>vreinterpretq_u32_f32(x)</code>, and <code>vreinterpretq_f32_u32(m)</code> back. They cost nothing.</p>`,
      task: `Take 1 away in the lanes that have reached 1.`,
      ...PHASES, rig: {},
      check: r => {
        if (heard(r)) return heard(r);
        const s = seg(r, 0.5, 1.9);
        if (r.rig.peak > 0.6) return `It climbs to ${r.rig.peak.toFixed(1)}: the phase isn't brought back at 1.`;
        if (!near(s.hz, 220, 1)) return `It plays at ${s.hz.toFixed(1)} Hz and should be 220. Is 1 taken away only in lanes that reached it?`;
        return s.peak > 0.45 ? four(r) || true : `It peaks at ${s.peak.toFixed(2)}, and should reach 0.5.`;
      },
      hints: ['uint32x4_t past = vcgeq_f32(phase, one);', 'uint32x4_t take = vandq_u32(past, vreinterpretq_u32_f32(one));', 'phase = vsubq_f32(phase, vreinterpretq_f32_u32(take));'],
    },
    {
      say: `<p>A filter really does need the sample before: y now depends on y a moment ago, so you can't do four samples of one
        filter at once. Turn the loop on its side. Do one sample of <b>four filters</b> at once: four voices, four bands, two
        channels of two stages.</p>
        <p>Here four low-passes of different speeds hear the same input, and their sum goes out. Going from four
        lanes to one number is a sum within a register: <code>vadd_f32</code> of its two halves
        (<code>vget_low_f32</code>, <code>vget_high_f32</code>), then <code>vpadd_f32(two, two)</code>, which adds neighbours.
        Store it with <code>vst1_lane_f32(out + i, two, 0)</code>, straight from NEON to memory.</p>`,
      task: `Keep the four memories in one register, and do all four filters with one line.`,
      ...BANK, rig: {},
      check: r => {
        if (heard(r)) return heard(r);
        const x = pluckOf(r.samples.length), y = [0, 0, 0, 0], want = x.map(v => { let s = 0; [0.01, 0.03, 0.1, 0.3].forEach((a, k) => { y[k] += a * (v - y[k]); s += y[k]; }); return s / 4; });
        const w = worstDifference(r.samples, want);
        if (w > 0.0005) return `It isn't the same sound any more: off by up to ${w.toFixed(3)}. Are the four memories stored back in mY after the loop?`;
        return r.asmUnavailable || (r.cost.neon > 0 && r.cost.vfp + r.cost.slow + r.cost.xfer === 0) ? true : `The sound is right, but there's still ordinary float work in the loop (${r.cost.vfp + r.cost.slow} instructions, and ${r.cost.xfer} moves from NEON to the processor).`;
      },
      hints: ['Before the loop: float32x4_t amount = vld1q_f32(a), y = vld1q_f32(mY); after it: vst1q_f32(mY, y);', 'y = vaddq_f32(y, vmulq_f32(amount, vsubq_f32(vdupq_n_f32(in[i]), y)));', 'two = vadd_f32(vget_low_f32(y), vget_high_f32(y)); two = vpadd_f32(two, two); then times 0.25 with vmul_f32.'],
    },
    {
      say: `<p>The trap that eats all you gained. NEON sits at the far end of this processor. Sending a number to it is
        quick; getting one <i>back</i> makes everything wait, about 20 cycles each time. <code>vgetq_lane_f32</code> does that, and
        so does any <code>if</code> on a value NEON made.</p>
        <p>This meter loads four samples at a time, then carries every one back to compare it. Slower than having no NEON at all.
        <code>vmaxq_f32(a, b)</code> keeps the larger one in each lane. Stay in there for the whole frame, and come back once.</p>`,
      task: `Leave no <code>vgetq_lane</code> inside the first loop.`,
      ...LEVEL, rig: {},
      check: r => {
        if (heard(r)) return heard(r);
        const x = pluckOf(r.samples.length);
        for (let f = 0; f + 128 <= x.length; f += 128) {
          let m = 0;
          for (let i = 0; i < 128; i++) m = Math.max(m, Math.abs(x[f + i]));
          if (!near(r.samples[f + 5], m, 0.0005)) return `In frame ${f / 128 + 1} the loudest sample is ${m.toFixed(3)}, and the meter says ${r.samples[f + 5].toFixed(3)}. Do all four lanes count?`;
        }
        return r.asmUnavailable || r.cost.vfp + r.cost.slow + r.cost.xfer === 0 ? true : 'The meter is right, but the loop still brings numbers back from NEON for every four samples.';
      },
      hints: ['Before the loop: float32x4_t most = vdupq_n_f32(0.0f); inside: most = vmaxq_f32(most, x);', 'After it: float32x2_t two = vpmax_f32(vget_low_f32(most), vget_high_f32(most)); and once more vpmax_f32(two, two).', 'float peak = vget_lane_f32(two, 0); just once, after the loop.'],
    },
    {
      say: `<p>The numbers under the assembly are an estimate from counting instructions. They don't know about the cache, and they aren't
        your module. Use them to compare two versions of a loop, and the load shown on the module itself to
        decide whether you're done.</p>`,
      quiz: { q: 'Your granular unit takes 6% of the processor. You find: 4% reading grains from all over a long sample, 1% windows and mixing, 1% an LFO. You have one evening. What do you work on?',
        options: ['rewrite the LFO with NEON, because that\'s easy and becomes four times as fast', 'rewrite the windows and the mixing, because they\'re pure arithmetic', 'the reading: gather each grain\'s next stretch into a small block, so memory is read in runs', 'all of it a little'], answer: 2,
        why: 'Yes. Two thirds of the time is spent waiting for memory, and more arithmetic power doesn\'t shorten a wait. Sixteen grains reading 128 neighbours each is much kinder to the cache than 128 times sixteen places. And once the samples lie in a block, NEON can do the rest.',
        wrong: { 0: 'At best that saves three quarters of one percent. Work where the time goes.', 1: 'Good practice, and at best the 6% becomes a little over 5.', 3: 'Then nothing gets much better, and four loops have become harder to read.' } },
    },
  ],
  outro: `You can divide, branch and filter four at a time, and you know the one road to stay off. Write it plainly first, measure, then turn the loop that matters.`,
};

// ------------------------------------------------------------------ 16: alive
const GLIDE = make('Level', 'a volume that glides to its fader, so it never zips', { params: { Gain: '0.5f' }, keep: '⟪float mNow = 0.0f;                        // where the volume is now\n¦float mNow;                               // where the volume is now\n⟫' }, S`    float want = mGain.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mNow += 0.002f * (want - mNow);
      out[i] = in[i] * mNow;
    }
`);
const ENTER = make('Warm', 'a soft clip that joins in gently', { params: { Drive: '4.0f' }, inc: '#include <math.h>\n', keep: '⟪float mFade = 0.0f;                       // 0 when it is new, 1 when it has arrived\n¦⟫' }, S`    float drive = mDrive.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float x = drive * in[i];
      out[i] = x / (1.0f + fabsf(x));
⟪      mFade += 1.0f / 480.0f;                // ten milliseconds
      if (mFade > 1.0f) mFade = 1.0f;
      out[i] *= mFade;
¦⟫    }
`);
const luaTop = () => `local app = app
local lib = require "mine.libmine"
local Class = require "Base.Class"
local Unit = require "Unit"
local GainBias = require "Unit.ViewControl.GainBias"
local Encoder = require "Encoder"
`;
const TAPE_H = object('Tape', 'an echo; Age is chosen from the menu, so no fader looks after it', { params: { Time: '0.3f', Age: '0.0f' } }, '    for (int i = 0; i < FRAMELENGTH; i++) out[i] = in[i];\n');
const tape = (graph, version, load) => fill(`${luaTop()}${load ? 'local Serialization = require "Persist.Serialization"\n' : ''}local Task = require "Unit.MenuControl.Task"

local Tape = Class {}
Tape:include(Unit)

function Tape:init(args)
  args.title = "Tape"
  args.mnemonic = "Tp"
${version}  Unit.init(self, args)
end

function Tape:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Tape())
  connect(self, "In1", op, "In")
  connect(op, "Out", self, "Out1")
  if channelCount > 1 then connect(op, "Out", self, "Out2") end

  local time = self:addObject("time", app.ParameterAdapter())
  time:hardSet("Bias", ${load ? '300' : '0.3'})
  tie(op, "Time", time, "Out")
  self:addMonoBranch("time", time, "In", time, "Out")
${graph}end

${load}function Tape:setAge(x)
  self.objects.op:hardSet("Age", x)
end

function Tape:onShowMenu(objects, branches)
  local controls = {}
  controls.new = Task { description = "new tape", task = function() self:setAge(0) end }
  controls.old = Task { description = "old tape", task = function() self:setAge(1) end }
  return controls, { "new", "old" }
end

function Tape:onLoadViews(objects, branches)
  local controls = {}
  controls.time = GainBias {
    button = "time", description = "Time${load ? ' (milliseconds)' : ''}",
    branch = branches.time, gainbias = objects.time, range = objects.time,
    biasMap = app.LinearDialMap(0, ${load ? '1000' : '1'}), initialBias = ${load ? '300' : '0.3'}
  }
  return controls, { expanded = { "time" }, collapsed = {} }
end

return Tape
`);
const KEPT = tape('⟪  op:getParameter("Age"):enableSerialization()   -- the menu\'s choice belongs in the preset\n¦⟫', '', '');
const OLD = tape('  op:getParameter("Age"):enableSerialization()\n', '⟪  args.version = 2                         -- 2: Time in milliseconds (1: in seconds)\n¦⟫', `function Tape:deserialize(t)
  Unit.deserialize(self, t)
⟪  if self:getPresetVersion(t) < 2 then
    local seconds = Serialization.get("objects/time/params/Bias", t)
    if seconds then self.objects.time:hardSet("Bias", 1000 * seconds) end
  end
¦  -- a preset from version 1 has the time in seconds
⟫end

`);
const ranLua = r => (r.unavailable ? null : r.error ? r.error : !r.mono ? 'The unit didn\'t load.' : null);
const num = (r, k) => +((r.results || {})[k]);

const alive = {
  id: 'alive', title: 'keeping a unit alive', minutes: 22, bench: 'obj', lang: 'cpp',
  blurb: 'clean starts, soft entrances, presets that remember, old presets that still sound right',
  steps: [
    {
      say: `<p>A unit has a life around its sound: it's put into a chain, saved, loaded next year, replaced by a new version. These
        steps are about the days it goes wrong.</p>
        <p>First day. A volume that glides to its fader. On your computer it always works. On the module it's silent most
        times, and now and then it screams for a second. The cause is one missing thing: <code>mNow</code> never gets a first
        value, so it starts with whatever the memory held before. On your computer that often happens to be 0.</p>
        <p>In this lesson the rig fills the memory with rubbish before it makes your object, so what may go wrong does.</p>`,
      task: `Give the member its first value.`,
      ...GLIDE, rig: { dirty: true },
      check: r => {
        if (heard(r)) return heard(r);
        if (r.rig.broken || r.rig.peak > 1) return `The loudest sample is ${r.rig.broken ? 'not even a number' : r.rig.peak.toExponential(0)}. mNow starts with rubbish, and gliding away from there takes a while.`;
        return near(seg(r, 0.5, 0.6).peak, 0.25, 0.02) ? true : `After half a second the volume should have arrived at one half; the peak is ${seg(r, 0.5, 0.6).peak.toFixed(3)} instead of 0.25.`;
      },
      hints: ['Where a member is declared, you can write its first value.', 'float mNow = 0.0f;'],
    },
    {
      say: `<p>Second day. People put units into a chain while it plays. The firmware swaps the chain between two frames, so nothing
        breaks, but the wave doesn't wait: one sample is the plain sound, the next is yours. A step like that is a click.</p>
        <p>You can't see what came before you. You can come in quietly: a <b>fade</b> from 0 to 1 over the first ten milliseconds of
        the object's life. The rig's input is already up at 0.4 when your object is made.</p>`,
      task: `Fade the output in over about 10 ms (480 samples).`,
      ...ENTER, rig: { input: 'const 0.4', dirty: true },
      check: r => {
        if (heard(r)) return heard(r);
        const end = 1.6 / 2.6, first = Math.abs(r.samples[0]), at = r.samples.findIndex(x => x > 0.95 * end) / 48, late = r.samples[24000];
        if (first > 0.05) return `The very first sample is already at ${first.toFixed(2)}: a step from nothing, which clicks.`;
        if (!near(late, end, 0.01)) return `After the fade it should be at ${end.toFixed(2)}, the same as without one. It's at ${late.toFixed(2)}.`;
        if (r.sound.jump > 0.05) return `There's a step of ${r.sound.jump.toFixed(2)} inside the fade.`;
        return at > 2 && at < 60 ? true : `The fade takes ${at.toFixed(1)} ms. Around 10 is good: shorter clicks, longer is heard as a late start.`;
      },
      hints: ['A member float mFade = 0.0f; that grows by 1.0f / 480.0f each sample, up to 1.', 'out[i] *= mFade;'],
    },
    {
      bench: 'unit', lang: 'lua', file: 'Tape.lua', header: TAPE_H,
      say: `<p>Third day: "I saved my patch and the tape was new again." A fader's value is saved for you, because its
        <code>GainBias</code> takes care of that. This unit also has <b>Age</b>, which is set from the menu. No control looks after
        it, so nobody saves it.</p>
        <p>A parameter goes into the preset once it has been told to: <code>object:getParameter("Name"):enableSerialization()</code>.
        <b>Serialization</b> is turning a live thing into a list of values that can be written to a file. Do it in
        <code>onLoadGraph</code>, right where the object is made.</p>
        <p>The test makes a unit, picks the old tape, saves it, and loads that into a new unit.</p>`,
      task: `Have Age saved with the preset.`,
      ...KEPT, luaTestTitle: 'save it, load it into another',
      luaTest: 'local a = make(1)\na:setAge(1)\na.objects.time:hardSet("Bias", 0.7)\nlocal b = make(1)\nb:deserialize(a:serialize())\nreport("age", b.objects.op:getParameter("Age"):value())\nreport("time", b.objects.time:getParameter("Bias"):value())',
      check: r => {
        if (ranLua(r)) return ranLua(r);
        if (r.unavailable) return true;
        if (!near(num(r, 'time'), 0.7, 0.001)) return 'The time no longer comes back from the preset. Is its GainBias still there?';
        return num(r, 'age') === 1 ? true : 'I chose the old tape (Age 1), saved, and loaded: Age came back as 0. It isn\'t in the preset.';
      },
      hints: ['It goes in onLoadGraph, after op is made.', 'op:getParameter("Age"):enableSerialization()'],
    },
    {
      bench: 'unit', lang: 'lua', file: 'Tape.lua', header: TAPE_H,
      say: `<p>Fourth day. In version 2 you changed the Time fader from seconds to milliseconds. Somebody opens last year's patch, and
        their echo of 0.35 seconds is now 0.35 milliseconds.</p>
        <p>Every preset carries the version of the unit that wrote it. You set yours with <code>args.version = 2</code> in
        <code>init</code> (it's 1 if you say nothing). When a preset is loaded, <code>deserialize(t)</code> gets it as a table, and
        <code>self:getPresetVersion(t)</code> tells you the version, or 0 if there's none.</p>
        <p>So: let <code>Unit.deserialize</code> do the normal work first. Then, if the preset is older than 2, take the old value out with
        <code>Serialization.get("objects/time/params/Bias", t)</code>, convert it and set it.</p>`,
      task: `Say this is version 2, and convert the time of older presets. New presets must stay as they are.`,
      ...OLD, luaTestTitle: 'last year\'s preset, and a new one',
      luaTest: 'local a = make(1)\na:deserialize({ unitVersion = 1, objects = { time = { params = { Bias = 0.35, Gain = 1 } } }, controls = {} })\nreport("old", a.objects.time:getParameter("Bias"):value())\nlocal b = make(1)\nb.objects.time:hardSet("Bias", 0.5)\nlocal c = make(1)\nc:deserialize(b:serialize())\nreport("new", c.objects.time:getParameter("Bias"):value())\nlocal d = make(1)\nd:deserialize({ unitVersion = 1, objects = {}, controls = {} })\nreport("none", d.objects.time:getParameter("Bias"):value())',
      check: r => {
        if (ranLua(r)) return ranLua(r);
        if (r.unavailable) return true;
        if (!near(num(r, 'old'), 350, 0.01)) return `Last year's preset had 0.35 seconds. It's now at ${num(r, 'old')} ms, and should be at 350.`;
        if (!near(num(r, 'new'), 0.5, 1e-6)) return `A preset saved today with 0.5 ms comes back as ${num(r, 'new')} ms. Either the unit doesn't say it's version 2, or you convert without looking at the version.`;
        return near(num(r, 'none'), 300, 0.01) ? true : 'An old preset without a time should leave the fader where it is.';
      },
      hints: ['In init, before Unit.init: args.version = 2', 'if self:getPresetVersion(t) < 2 then ... end', 'local seconds = Serialization.get("objects/time/params/Bias", t), and if there is one: self.objects.time:hardSet("Bias", 1000 * seconds)'],
    },
    {
      say: `<p>All four of these were found without a module: with rubbish in the memory, a test that saves and loads, and an old
        preset kept in a folder. That's what testing off the hardware is good at. It can't tell you everything.</p>`,
      quiz: { q: 'Version 2 passes every test on your computer and loads in the emulator. You have ten minutes with a module before you publish. What do you try?',
        options: ['play every fader once more and listen whether the sound is right', 'the whole patch you\'d really use: the load at full density, putting the unit in and taking it out while it plays, and saving, switching off, and loading', 'nothing: if it loads in the emulator, it works', 'only that the package installs'], answer: 1,
        why: 'Yes. The sound is the same arithmetic on both, so that\'s covered. Real load, real timing between the threads, the real card and a cold start are what only the module can show.',
        wrong: { 0: 'The sound is what your computer already tested best. Spend these minutes on what it can\'t test.', 2: 'The emulator has a far faster processor and other memory. It never runs out of time where the module does.', 3: 'That\'s the first minute. It would have found none of the four faults in this lesson.' } },
    },
  ],
  outro: `Set every member, come in quietly, save what you let people choose, and never reuse an old number with a new meaning.`,
};

// ------------------------------------------------------------------ 17: the capstone, a package called eddy
const eddy = (params, loop, mix) => object('Eddy', 'an echo that gets darker each time round', {
  params, inc: '#include <od/extras/BigHeap.h>\n#include <hal/ops.h>\n#include <math.h>\n',
  above: S`// tan(x) without the C library, for x from 0 to about 1.5
static inline float tanish(float x)
{
  float x2 = x * x;
  return x * (15.0f - x2) / (15.0f - 6.0f * x2);
}
`,
  make: S`    mSize = 2 * globalConfig.sampleRate;
    mpLine = (float *)od::BigHeap::allocateZeroed(mSize * sizeof(float));
`, gone: '    if (mpLine) od::BigHeap::free((char *)mpLine);\n',
  keep: S`float *mpLine = 0;
int mSize = 0, mWrite = 0;
float mDelay = 0.0f;                       // how far back we read now, in samples
float mS1 = 0.0f, mS2 = 0.0f;              // the filter's memory
`,
}, S`    if (!mpLine)                              // no memory: let the sound through
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = in[i];
      return;
    }
    float want = CLAMP(1.0f, (float)(mSize - 2), mTime.value() * globalConfig.sampleRate);
    if (mDelay == 0.0f) mDelay = want;
    float fb = CLAMP(0.0f, 1.2f, mFeedback.value());
    float fc = CLAMP(20.0f, 0.45f * globalConfig.sampleRate, mTone.value());
    float g = tanish(3.1415927f * fc * globalConfig.samplePeriod), k = 1.4142f;
    float a1 = 1.0f / (1.0f + g * (g + k)), a2 = g * a1, a3 = g * a2;
${mix ? '    float mix = CLAMP(0.0f, 1.0f, mMix.value());\n' : ''}    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mDelay += 0.0002f * (want - mDelay);
      int whole = (int)mDelay;
      float frac = mDelay - (float)whole;
      int r = mWrite - whole;
      if (r < 0) r += mSize;
      int older = r - 1;
      if (older < 0) older += mSize;
      float echo = mpLine[r] + frac * (mpLine[older] - mpLine[r]);
${loop}      out[i] = ${mix ? 'in[i] + mix * (echo - in[i])' : 'in[i] + echo'};
      if (++mWrite >= mSize) mWrite = 0;
    }
`);
const EDDY_PARAMS = { Time: '0.3f', Feedback: '0.5f', Tone: '3000.0f' }, MIXED = { ...EDDY_PARAMS, Mix: '0.5f' };
const INSIDE = S`      // the low-pass, on the sound that goes round
      float v3 = echo - mS2;
      float band = a1 * mS1 + a2 * v3;
      float low = mS2 + a2 * mS1 + a3 * v3;
      mS1 = 2.0f * band - mS1;
      mS2 = 2.0f * low - mS2;
      float x = in[i] + fb * low;
      mpLine[mWrite] = x / (1.0f + 0.25f * fabsf(x));   // the soft limit
`;
const LOOPED = fill(eddy(EDDY_PARAMS, `⟪${INSIDE}¦      mpLine[mWrite] = in[i] + fb * echo;    // no filter, no limit yet\n⟫`));
/** the class as a package's header: in the package's own namespace */
const headerOf = code => '#pragma once\n' + code.replace('// tan(x)', 'namespace eddy\n{\n// tan(x)') + '}\n';
const PLAIN_H = headerOf(eddy(EDDY_PARAMS, INSIDE)), MIXED_H = headerOf(eddy(MIXED, INSIDE, true));

const eddyLua = (stereo, tone, mix) => `${luaTop().replace('mine.libmine', 'eddy.libeddy')}
local Eddy = Class {}
Eddy:include(Unit)

function Eddy:init(args)
  args.title = "Eddy"
  args.mnemonic = "Ed"
  Unit.init(self, args)
end

function Eddy:onLoadGraph(channelCount)
  local left = self:addObject("left", lib.Eddy())
  connect(self, "In1", left, "In")
  connect(left, "Out", self, "Out1")
${stereo}
  -- a fader with a sub-chain that turns the same parameter on both sides
  local function fader(name, param, default)
    local a = self:addObject(name, app.ParameterAdapter())
    a:hardSet("Bias", default)
    tie(left, param, a, "Out")
    if right then tie(right, param, a, "Out") end
    self:addMonoBranch(name, a, "In", a, "Out")
  end
  fader("time", "Time", 0.3)
  fader("feedback", "Feedback", 0.5)
${tone[0]}${mix ? '  fader("mix", "Mix", 0.5)\n' : ''}end

function Eddy:onLoadViews(objects, branches)
  local controls = {}
  controls.time = GainBias {
    button = "time", description = "Time",
    branch = branches.time, gainbias = objects.time, range = objects.time,
    biasMap = app.LinearDialMap(0, 1.9), biasUnits = app.unitSecs, initialBias = 0.3
  }
  controls.feedback = GainBias {
    button = "fdbk", description = "Feedback",
    branch = branches.feedback, gainbias = objects.feedback, range = objects.feedback,
    biasMap = app.LinearDialMap(0, 1.2), initialBias = 0.5
  }
${tone[1]}${mix ? `  controls.mix = GainBias {
    button = "mix", description = "Mix (dry .. echo)",
    branch = branches.mix, gainbias = objects.mix, range = objects.mix,
    biasMap = Encoder.getMap("[0,1]"), initialBias = 0.5
  }
` : ''}  return controls, { expanded = { "time", "feedback"${tone[2]}${mix ? ', "mix"' : ''} }, collapsed = {} }
end

return Eddy
`;
const RIGHT = `  local right = nil                        -- only in a stereo chain
  if channelCount > 1 then
    right = self:addObject("right", lib.Eddy())
    connect(self, "In2", right, "In")
    connect(right, "Out", self, "Out2")
  end
`;
const TONE = ['  fader("tone", "Tone", 3000)\n', `  controls.tone = GainBias {
    button = "tone", description = "Tone",
    branch = branches.tone, gainbias = objects.tone, range = objects.tone,
    biasMap = Encoder.getMap("filterFreq"), biasUnits = app.unitHertz, initialBias = 3000
  }
`, ', "tone"'];
const HALF = fill(eddyLua(`⟪${RIGHT}¦  local right = nil                        -- only in a stereo chain
  if channelCount > 1 then
    connect(left, "Out", self, "Out2")     -- the right input isn't heard at all
  end
⟫`, [`⟪${TONE[0]}¦⟫`, `⟪${TONE[1]}¦⟫`, `⟪${TONE[2]}¦⟫`]));
const sheet = (toc, lua, h) => `-- package: eddy 1.0.0
==> toc.lua
return {
  title = "Eddy",
  author = "me",
  name = "eddy",
  units = {
${toc}  }
}

==> Eddy.lua
${lua}
==> Eddy.h
${h}`;
const PACK = { code: sheet('', eddyLua(RIGHT, TONE), PLAIN_H), solution: sheet('    { title = "Eddy", moduleName = "Eddy", category = "Delays", keywords = "echo, delay, dark" }\n', eddyLua(RIGHT, TONE, true), MIXED_H) };
const isFader = c => c.type === 'GainBias' && /^branch:/.test(c.branch || '');

const whole = {
  id: 'whole', title: 'capstone: one complete unit', minutes: 40, bench: 'obj', lang: 'cpp',
  blurb: 'an echo that darkens as it repeats: the object, its Lua half, the package, the module',
  steps: [
    {
      say: `<p>You'll build one unit from end to end. <b>Eddy</b> is an echo whose repeats get darker each time round, and whose feedback
        goes past 1 without harm.</p>
        <p>The C++ half first. The line, the gliding time and the reading between samples are there, and so are the filter's
        numbers <code>a1</code>, <code>a2</code> and <code>a3</code>. What goes round is still raw: no filter, no limit. You've written both.
        Put the low-pass on the echo <i>inside the loop</i>, so each repeat is filtered once more than the one before, and
        the soft limit where the line is written.</p>
        <p>The rig sends one click, listens to three repeats, then shortens the time, pushes the feedback to 1.2 and keeps listening. The memory is full
        of rubbish at the start.</p>`,
      task: `Filter the echo that is fed back, and limit what is written.`,
      ...LOOPED, rig: { input: 'tick 480000', dirty: true, at: [[1.3, 'Feedback', 1.2], [1.3, 'Time', 0.05]] }, seconds: 8,
      check: r => {
        if (heard(r)) return heard(r);
        if (r.rig.broken || r.rig.peak > 5) return 'Once the feedback is at 1.2 it grows without end. Limit what goes into the line: x / (1 + 0.25 · |x|).';
        const rep = [1, 2, 3].map(k => { let sum = 0, peak = 0; for (let i = 14400 * k - 200; i < 14400 * k + 2400; i++) { sum += r.samples[i]; peak = Math.max(peak, Math.abs(r.samples[i])); } return { sum, peak }; });
        r.output = (r.output || '') + '\nthe repeats peak at ' + rep.map(x => x.peak.toFixed(3)).join(', ');
        if (rep[0].peak < 0.3) return `The first repeat should be the click itself, nearly as loud as it went in (0.5). It peaks at ${rep[0].peak.toFixed(2)}.`;
        const kept = [rep[1].sum / rep[0].sum, rep[2].sum / rep[1].sum];
        if (rep[1].peak > 0.4 * rep[0].peak) return 'The repeats get quieter but not darker: a click stays as sharp as it was. Feed back low, the filtered echo.';
        if (!kept.every(x => near(x, 0.5, 0.06))) return `The lows should come back at half their level each round (Feedback is 0.5), and they come back at ${kept.map(x => x.toFixed(2)).join(' and ')}.`;
        return seg(r, 7, 7.9).rms > 0.02 ? true : 'At a feedback of 1.2 it should swell and hold. It dies out.';
      },
      hints: ['The five filter lines from the first step of "filters done right", with echo in place of in[i].', 'float x = in[i] + fb * low;', 'mpLine[mWrite] = x / (1.0f + 0.25f * fabsf(x));'],
    },
    {
      bench: 'unit', lang: 'lua', pkg: 'eddy', file: 'Eddy.lua', header: PLAIN_H,
      say: `<p>Now the Lua half. Two things are missing. In a stereo chain the right input isn't heard: this unit needs a <b>second object</b>,
        because each side has its own line and its own filter. The small <code>fader</code> function already ties each
        fader to <code>right</code> too, if there is one.</p>
        <p>And Tone has no fader. A cutoff reads best on the firmware's own map for filters,
        <code>Encoder.getMap("filterFreq")</code>, in hertz.</p>`,
      task: `Give the right channel its own <code>lib.Eddy()</code>, and add a Tone fader with a sub-chain.`,
      ...HALF,
      check: r => {
        if (ranLua(r)) return ranLua(r);
        if (r.unavailable) return true;
        const s = r.stereo;
        if (!s) return 'The stereo unit didn\'t load.';
        const into = c => (s.connections.find(x => x[0] === 'self' && x[1] === c) || [])[2], one = into('In1'), two = into('In2');
        if (!two) return 'In a stereo chain, In2 goes nowhere. It needs an object of its own.';
        if (one === two) return 'Both inputs go into the same object, and an inlet takes one signal. Add a second object for the right side.';
        if (!connects(s, two, 'Out', 'self', 'Out2')) return `The right object hears In2, but Out2 doesn't come from it: connect(${two}, "Out", self, "Out2")`;
        const faders = Object.entries(r.mono.controls).filter(([, c]) => isFader(c));
        if (faders.length < 3) return `I see ${faders.length} faders with a sub-chain; with Tone there should be 3: fader("tone", "Tone", 3000) in the graph, controls.tone in the views.`;
        const hidden = faders.find(([id]) => !(r.mono.views.expanded || []).includes(id));
        return hidden ? `List "${hidden[0]}" in the expanded view.` : true;
      },
      hints: ['right = self:addObject("right", lib.Eddy()), then connect it between In2 and Out2.', 'fader("tone", "Tone", 3000)', 'controls.tone looks like controls.feedback, with branches.tone, objects.tone and biasMap = Encoder.getMap("filterFreq").'],
    },
    {
      bench: 'pkg', lang: 'sheet', real: 'emu',
      say: `<p>Both halves on one sheet, with the third file a package needs: <code>toc.lua</code>, its table of contents. Its list of units
        is still empty, so nobody would find Eddy. An entry looks like this:</p>
<pre>{ title = "Eddy", moduleName = "Eddy",
  category = "Delays", keywords = "echo" }</pre>
        <p>And it needs a fourth fader. The echo is simply added to the dry sound, and in a send you want only the echo. A new control
        passes through every layer: a parameter in <code>Eddy.h</code> (declared, added in the constructor, used in the loop),
        a fader in the graph, a control in the views.</p>`,
      task: `List the unit in <code>toc.lua</code>, and add a <b>Mix</b> fader: 0 is dry, 1 is only echo.`,
      ...PACK,
      check: r => {
        const c = r.check, off = r.unavailable && c && c.ok;
        if (r.error && !off) return r.error;
        const units = (c.units || []).filter(u => u.channels === 1), u = units.find(x => Object.values(x.controls).filter(isFader).length >= 4);
        if (!u) return `The unit has ${Math.max(0, ...units.map(x => Object.values(x.controls).filter(isFader).length))} faders with sub-chains; with Mix there should be 4.`;
        const eddy = (c.classes || []).find(x => x.base === 'Object' && x.params && Object.keys(x.params).length >= 4);
        if (!eddy) return 'There are four faders, but the C++ object still has three parameters. Declare mMix, and addParameter(mMix) in the constructor.';
        return off || (r.emu && r.emu.ok) ? true : 'It didn\'t load in the emulator.';
      },
      hints: ['The toc entry goes between units = { and }.', 'In Eddy.h: od::Parameter mMix{"Mix", 0.5f}; and addParameter(mMix); and out[i] = in[i] + mix * (echo - in[i]);', 'In Eddy.lua: fader("mix", "Mix", 0.5), controls.mix with Encoder.getMap("[0,1]"), and "mix" in the expanded list.'],
    },
    {
      bench: 'pkg', lang: 'sheet', keep: true, real: 'hw',
      say: `<p>The same sheet, built for the module's processor. The checker then reads the finished package and looks for what the
        firmware can't give it, such as a stray <code>sinf</code>.</p>`,
      task: `Press <b>run</b> to build it for the module.`,
      check: r => (r.unavailable ? true : r.error ? r.error : r.checks && r.checks.ok ? true : 'The checker found something: see the red lines.'),
      solution: PACK.solution,
    },
    {
      say: `<p>It's built. Before other people use it, one decision is hard to take back: what's saved in their patches. The names
        of your objects and parameters are the names in the preset.</p>`,
      quiz: { q: 'A month later you want Tone to go from dark to bright as 0 to 1 instead of in hertz, and people already have patches with Eddy in them. How do you do it?',
        options: ['change the fader and mention it in the notes', 'publish it as a second package and stop with the first', 'make it version 2, and turn the saved hertz of older presets into the new scale when they load', 'rename the object "tone" to "tone2", so that the old value is simply ignored'], answer: 2,
        why: 'Yes. The old patches keep their sound, the new fader is as you want it, and it\'s six lines of Lua. Keep one old preset in your tests, so it stays true.',
        wrong: { 0: 'Then an old patch loads 3000 into a fader that ends at 1, and every echo is wide open.', 1: 'Everybody\'s old patches then depend on something you\'ve stopped looking after.', 3: 'Nothing breaks, but every old patch loses its tone setting without a word.' } },
    },
  ],
  outro: `A line that may be refused, a filter that can't blow up, both channels, four faders with sub-chains, and a package with your name on it. The next one is yours to think up.`,
};

export const lifeLessons = [neon, alive, whole];
