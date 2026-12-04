// er301: the code in the lessons (starters and solutions), kept apart so the lessons read easily.
const C = String.raw;

// ------------------------------------------------------------------ lesson 2: JavaScript, a frame at a time

export const JS_PASS = `// The ER-301 calls this 375 times a second, each time with 128 new samples.
// input and output are arrays of 128 numbers; p holds your faders' values.
const params = { gain: 0.5 };

function process(input, output, p) {
  for (let i = 0; i < 128; i++) {
    output[i] = input[i];
  }
}
`;
export const JS_GAIN = JS_PASS.replace('    output[i] = input[i];', '    output[i] = input[i] * p.gain;');

export const JS_LP = `// a one-pole low-pass: y moves a little of the way towards x, every sample
const params = { cutoff: 500 };

function process(input, output, p, state) {
  if (state.y === undefined) state.y = 0;       // the filter's memory lives in state, between calls
  const a = 1;                                   // work this out from p.cutoff (once a frame is enough)
  for (let i = 0; i < 128; i++) {
    state.y += a * (input[i] - state.y);
    output[i] = state.y;
  }
}
`;
export const JS_LP_DONE = JS_LP.replace('  const a = 1;                                   // work this out from p.cutoff (once a frame is enough)',
  '  const a = 1 - Math.exp(-2 * Math.PI * p.cutoff / 48000);');

export const JS_FORGET = `// this filter forgets: it starts again from silence at every frame
const params = { cutoff: 300 };

function process(input, output, p, state) {
  let y = 0;
  const a = 1 - Math.exp(-2 * Math.PI * p.cutoff / 48000);
  for (let i = 0; i < 128; i++) {
    y += a * (input[i] - y);
    output[i] = y;
  }
}
`;
export const JS_REMEMBER = `// the memory lives in state, so it carries on from one frame to the next
const params = { cutoff: 300 };

function process(input, output, p, state) {
  if (state.y === undefined) state.y = 0;
  const a = 1 - Math.exp(-2 * Math.PI * p.cutoff / 48000);
  for (let i = 0; i < 128; i++) {
    state.y += a * (input[i] - state.y);
    output[i] = state.y;
  }
}
`;

// ------------------------------------------------------------------ lesson 3: od::Object

export const OBJ_PASS = C`#include <od/objects/Object.h>
#include <od/config.h>

// An object: what the ER-301's audio thread runs. Ports have names, like HTML ids.
class Through : public od::Object
{
public:
  Through()
  {
    addInput(mIn);           // tell the firmware about each port
    addOutput(mOut);
  }
  virtual ~Through() {}

#ifndef SWIGLUA
  // called once a frame: read 128 samples, write 128 samples
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      out[i] = in[i];
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
#endif
};
`;

export const OBJ_GAIN = C`#include <od/objects/Object.h>
#include <od/config.h>

class Gain : public od::Object
{
public:
  Gain()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mGain);
  }
  virtual ~Gain() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float g = mGain.value();       // a parameter changes once a frame, so read it once
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      out[i] = in[i] * g;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mGain{"Gain", 0.5f};
#endif
};
`;
export const OBJ_GAIN_START = OBJ_GAIN.replace('    addParameter(mGain);\n', '').replace('    float g = mGain.value();       // a parameter changes once a frame, so read it once\n', '')
  .replace('      out[i] = in[i] * g;', '      out[i] = in[i];').replace('  od::Parameter mGain{"Gain", 0.5f};\n', '');

export const OBJ_SMOOTH = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

class Smooth : public od::Object
{
public:
  Smooth()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mCutoff);
  }
  virtual ~Smooth() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float a = 1.0f;                // from mCutoff.value(): 1 - expf(-2 pi cutoff / 48000)
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mY += a * (in[i] - mY);
      out[i] = mY;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mCutoff{"Cutoff", 500.0f};
#endif

private:
  float mY = 0.0f;                 // the memory: a member, so it lasts between frames
};
`;
export const OBJ_SMOOTH_DONE = OBJ_SMOOTH.replace('    float a = 1.0f;                // from mCutoff.value(): 1 - expf(-2 pi cutoff / 48000)',
  '    float a = 1.0f - expf(-6.2831853f * mCutoff.value() / globalConfig.sampleRate);');

// ------------------------------------------------------------------ lesson 4: the Lua unit

export const GAIN_H = C`#pragma once
#include <od/objects/Object.h>
#include <od/config.h>

namespace mine
{
  class Gain : public od::Object
  {
  public:
    Gain()
    {
      addInput(mIn);
      addInput(mMute);
      addOutput(mOut);
      addParameter(mGain);
      addOption(mCurve);
    }
    virtual ~Gain() {}

#ifndef SWIGLUA
    virtual void process()
    {
      float *in = mIn.buffer();
      float *mute = mMute.buffer();
      float *out = mOut.buffer();
      float g = mGain.value();
      if (mCurve.value() == 2)
        g = g * g;
      for (int i = 0; i < FRAMELENGTH; i++)
      {
        out[i] = mute[i] > 0.5f ? 0.0f : in[i] * g;
      }
    }

    od::Inlet mIn{"In"};
    od::Inlet mMute{"Mute"};
    od::Outlet mOut{"Out"};
    od::Parameter mGain{"Gain", 0.5f};
    od::Option mCurve{"Curve", 1};   // 1 linear, 2 squared
#endif
  };
}
`;

const LUA_HEAD = `local app = app
local lib = require "mine.libmine"
local Class = require "Base.Class"
local Unit = require "Unit"
local GainBias = require "Unit.ViewControl.GainBias"
`;
const LUA_INIT = `
local Gain = Class {}
Gain:include(Unit)

function Gain:init(args)
  args.title = "Gain"
  args.mnemonic = "Ga"
  Unit.init(self, args)
end
`;
export const LUA_WIRE = LUA_HEAD + LUA_INIT + `
function Gain:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Gain())
  -- connect the unit's input (In1) to op's "In", and op's "Out" to the unit's output (Out1)
end

function Gain:onLoadViews(objects, branches)
  return {}, { expanded = {}, collapsed = {} }
end

return Gain
`;
export const LUA_WIRED = LUA_WIRE.replace(`  -- connect the unit's input (In1) to op's "In", and op's "Out" to the unit's output (Out1)`,
  `  connect(self, "In1", op, "In")\n  connect(op, "Out", self, "Out1")`);

const FADER_GRAPH = `function Gain:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Gain())
  connect(self, "In1", op, "In")
  connect(op, "Out", self, "Out1")

  -- the fader: a ParameterAdapter adds the sub-chain's CV (times gain) to the fader (bias)
  local level = self:addObject("level", app.ParameterAdapter())
  level:hardSet("Bias", 0.5)
  tie(op, "Gain", level, "Out")
  self:addMonoBranch("level", level, "In", level, "Out")
end
`;
const FADER_VIEWS = `
function Gain:onLoadViews(objects, branches)
  local controls = {}
  controls.level = GainBias {
    button = "level",
    description = "Level",
    branch = branches.level,
    gainbias = objects.level,
    range = objects.level,
    biasMap = app.LinearDialMap(0, 1),
    initialBias = 0.5
  }
  return controls, { expanded = { "level" }, collapsed = {} }
end

return Gain
`;
export const LUA_FADER_START = LUA_HEAD + LUA_INIT + `
function Gain:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Gain())
  connect(self, "In1", op, "In")
  connect(op, "Out", self, "Out1")
  -- 1. an app.ParameterAdapter called "level", its Bias set to 0.5
  -- 2. tie op's "Gain" to the adapter's "Out"
  -- 3. a sub-chain: self:addMonoBranch("level", level, "In", level, "Out")
end

function Gain:onLoadViews(objects, branches)
  local controls = {}
  -- 4. controls.level = GainBias { button, description, branch, gainbias, range, biasMap, initialBias }
  return controls, { expanded = {}, collapsed = {} }
end

return Gain
`;
export const LUA_FADER = LUA_HEAD + LUA_INIT + '\n' + FADER_GRAPH + FADER_VIEWS;

const STEREO_GRAPH = `function Gain:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Gain())
  connect(self, "In1", op, "In")
  connect(op, "Out", self, "Out1")

  local level = self:addObject("level", app.ParameterAdapter())
  level:hardSet("Bias", 0.5)
  tie(op, "Gain", level, "Out")
  self:addMonoBranch("level", level, "In", level, "Out")

  if channelCount > 1 then
    local op2 = self:addObject("op2", lib.Gain())
    connect(self, "In2", op2, "In")
    connect(op2, "Out", self, "Out2")
    tie(op2, "Gain", level, "Out")      -- one fader drives both sides
  end
end
`;
export const LUA_STEREO = LUA_HEAD + LUA_INIT + '\n' + STEREO_GRAPH + FADER_VIEWS;

const OPT_HEAD = LUA_HEAD + `local OptionControl = require "Unit.ViewControl.OptionControl"
local Gate = require "Unit.ViewControl.Gate"
`;
export const LUA_OPTION_START = OPT_HEAD + LUA_INIT + '\n' + STEREO_GRAPH + `
function Gain:onLoadViews(objects, branches)
  local controls = {}
  controls.level = GainBias {
    button = "level",
    description = "Level",
    branch = branches.level,
    gainbias = objects.level,
    range = objects.level,
    biasMap = app.LinearDialMap(0, 1),
    initialBias = 0.5
  }
  -- controls.curve = OptionControl { ... }: the option "Curve" of objects.op, choices "lin" and "sq"
  return controls, { expanded = { "level" }, collapsed = {} }
end

return Gain
`;
export const LUA_OPTION = LUA_OPTION_START.replace(`  -- controls.curve = OptionControl { ... }: the option "Curve" of objects.op, choices "lin" and "sq"
  return controls, { expanded = { "level" }, collapsed = {} }`, `  controls.curve = OptionControl {
    button = "curve",
    description = "Fader Curve",
    option = objects.op:getOption("Curve"),
    choices = { "lin", "sq" }
  }
  return controls, { expanded = { "level", "curve" }, collapsed = {} }`);

export const LUA_GATE = LUA_OPTION.replace(`    tie(op2, "Gain", level, "Out")      -- one fader drives both sides
  end
end`, `    tie(op2, "Gain", level, "Out")      -- one fader drives both sides
  end

  -- a gate: a Comparator turns its sub-chain into 0 or 1; toggle mode flips on every rise
  local mute = self:addObject("mute", app.Comparator())
  mute:setToggleMode()
  connect(mute, "Out", op, "Mute")
  if channelCount > 1 then
    connect(mute, "Out", self.objects.op2, "Mute")
  end
  self:addMonoBranch("mute", mute, "In", mute, "Out")
end`).replace(`  return controls, { expanded = { "level", "curve" }, collapsed = {} }`, `  controls.mute = Gate {
    button = "mute",
    description = "Mute",
    branch = branches.mute,
    comparator = objects.mute
  }
  return controls, { expanded = { "level", "curve", "mute" }, collapsed = {} }`);

// ------------------------------------------------------------------ lesson 5: a package (a sheet)

const UNIT_LUA = LUA_FADER.replace('local Gain = Class {}', '-- the unit: one Gain object per channel, one fader with a sub-chain\nlocal Gain = Class {}');
export const SHEET_TOC_START = `-- package: mine 0.0.1
==> toc.lua
return {
  title = "Mine",
  author = "me",
  name = "mine",
  units = {
    -- { title = "...", moduleName = "...", category = "Mine", keywords = "..." }
  }
}

==> Gain.lua
${UNIT_LUA}
==> Gain.h
${GAIN_H}`;
export const SHEET_TOC = SHEET_TOC_START.replace(`    -- { title = "...", moduleName = "...", category = "Mine", keywords = "..." }`,
  `    { title = "Gain", moduleName = "Gain", category = "Mine", keywords = "gain, level, vca" }`);

export const SWIG_MINE = `%module mine_libmine
%include <od/glue/mod.cpp.swig>

%{
#undef SWIGLUA
#include "Gain.h"
#define SWIGLUA
%}

%include "Gain.h"
`;
export const SHEET_SWIG_START = SHEET_TOC + `
==> mine.cpp.swig
%module ...
`;
export const SHEET = SHEET_TOC + `
==> mine.cpp.swig
${SWIG_MINE}`;

// ------------------------------------------------------------------ lesson 6: effects

export const ECHO = C`#include <od/objects/Object.h>
#include <od/config.h>

// an echo: a ring buffer of 2 seconds, written round and round
class Echo : public od::Object
{
public:
  Echo()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mTime);
    addParameter(mFeedback);
    mSize = 2 * globalConfig.sampleRate;
    mBuffer = new float[mSize]();          // made once, here: never in process()
  }
  virtual ~Echo() { delete[] mBuffer; }

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    int delay = (int)(mTime.value() * globalConfig.sampleRate);
    if (delay < 1) delay = 1;
    if (delay > mSize - 1) delay = mSize - 1;
    float fb = mFeedback.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      int r = mPos - delay;
      if (r < 0) r += mSize;
      float echo = 0.0f;                   // read the past here: mBuffer[r]
      out[i] = in[i] + echo;
      mBuffer[mPos] = in[i];               // and feed some of the echo back in
      mPos++;
      if (mPos == mSize) mPos = 0;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mTime{"Time", 0.25f};
  od::Parameter mFeedback{"Feedback", 0.5f};
#endif

private:
  float *mBuffer;
  int mSize;
  int mPos = 0;
};
`;
export const ECHO_DONE = ECHO.replace('      float echo = 0.0f;                   // read the past here: mBuffer[r]', '      float echo = mBuffer[r];')
  .replace('      mBuffer[mPos] = in[i];               // and feed some of the echo back in', '      mBuffer[mPos] = in[i] + echo * fb;');

export const FOLD = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

// a wavefolder: past the edge the wave folds back instead of clipping
class Fold : public od::Object
{
public:
  Fold()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mDrive);
  }
  virtual ~Fold() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float drive = mDrive.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float x = in[i] * drive;
      out[i] = 0.5f * x;                   // fold x here
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mDrive{"Drive", 6.0f};
#endif
};
`;
export const FOLD_DONE = FOLD.replace('      out[i] = 0.5f * x;                   // fold x here', `      // a triangle: x = 0 gives 0, and every 4 units of x it goes up, over and down again
      float t = 0.25f * x + 0.25f;
      t = t - (float)(int)t;
      if (t < 0.0f) t += 1.0f;
      out[i] = 0.5f * (1.0f - 4.0f * fabsf(t - 0.5f));`);

export const FOLLOW = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

// an envelope follower: how loud is it, as a signal you can put in a sub-chain
class Follow : public od::Object
{
public:
  Follow()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mAttack);
    addParameter(mRelease);
  }
  virtual ~Follow() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float up = 1.0f - expf(-1.0f / (mAttack.value() * globalConfig.sampleRate));
    float down = 1.0f - expf(-1.0f / (mRelease.value() * globalConfig.sampleRate));
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float x = fabsf(in[i]);
      // move mEnv towards x: by up when x is above it, by down when below
      out[i] = mEnv;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mAttack{"Attack", 0.002f};
  od::Parameter mRelease{"Release", 0.1f};
#endif

private:
  float mEnv = 0.0f;
};
`;
export const FOLLOW_DONE = FOLLOW.replace('      // move mEnv towards x: by up when x is above it, by down when below',
  '      mEnv += (x > mEnv ? up : down) * (x - mEnv);');

export const SVF = C`#include <od/objects/Object.h>
#include <od/config.h>

// a state-variable filter (Chamberlin): low-pass, band-pass and high-pass at once
class Svf : public od::Object
{
public:
  Svf()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mCutoff);
    addParameter(mResonance);
  }
  virtual ~Svf() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float fc = mCutoff.value();
    if (fc > 5000.0f) fc = 5000.0f;        // the simple tuning below is good up to about here
    float f = 6.2831853f * fc / globalConfig.sampleRate;   // instead of 2 sin(pi fc / sr): no sin
    float q = 1.0f;                        // damping: 2 is calm, near 0 it rings. From mResonance (0..1)
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float high = in[i] - mLow - q * mBand;
      mBand += f * high;
      mLow += f * mBand;
      out[i] = mLow;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mCutoff{"Cutoff", 1000.0f};
  od::Parameter mResonance{"Resonance", 0.9f};
#endif

private:
  float mLow = 0.0f, mBand = 0.0f;
};
`;
export const SVF_DONE = SVF.replace('    float q = 1.0f;                        // damping: 2 is calm, near 0 it rings. From mResonance (0..1)',
  `    float res = mResonance.value();
    if (res < 0.0f) res = 0.0f;
    if (res > 0.98f) res = 0.98f;
    float q = 2.0f * (1.0f - res);`).replace('      out[i] = mLow;', '      out[i] = 0.5f * mBand;');

// ------------------------------------------------------------------ lesson 7: speed

export const NEON_START = OBJ_GAIN.replace('#include <od/config.h>\n', '#include <od/config.h>\n#include <arm_neon.h>\n');
export const NEON = NEON_START.replace(`    float g = mGain.value();       // a parameter changes once a frame, so read it once
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      out[i] = in[i] * g;
    }`, `    float32x4_t g = vdupq_n_f32(mGain.value());   // four copies of the gain
    for (int i = 0; i < FRAMELENGTH; i += 4)
    {
      float32x4_t x = vld1q_f32(in + i);           // four samples in
      vst1q_f32(out + i, vmulq_f32(x, g));         // four samples out
    }`);

export const TREM = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

// a tremolo: the volume wobbles, its own sine inside
class Trem : public od::Object
{
public:
  Trem()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mRate);
  }
  virtual ~Trem() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float step = mRate.value() / globalConfig.sampleRate;
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mPhase += step;
      if (mPhase >= 1.0f) mPhase -= 1.0f;
      float wobble = 0.5f + 0.5f * sinf(6.2831853f * mPhase);
      out[i] = in[i] * wobble;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mRate{"Rate", 6.0f};
#endif

private:
  float mPhase = 0.0f;
};
`;
const PSIN = C`// sin(2 pi p) from two parabolas (as Chloaelis does): no C library
static inline float psin(float p)
{
  p -= (float)(int)p;
  if (p < 0.0f) p += 1.0f;
  float x = p < 0.5f ? p : p - 1.0f;
  float ax = x < 0.0f ? -x : x;
  float y = 8.0f * x * (1.0f - 2.0f * ax);
  return y * (0.775f + 0.225f * (y < 0.0f ? -y : y));
}

`;
export const TREM_DONE = TREM.replace('// a tremolo: the volume wobbles, its own sine inside\n', PSIN + '// a tremolo: the volume wobbles, its own sine inside\n')
  .replace('      float wobble = 0.5f + 0.5f * sinf(6.2831853f * mPhase);', '      float wobble = 0.5f + 0.5f * psin(mPhase);');

export const TAIL = OBJ_SMOOTH_DONE.replace('class Smooth', '// a low-pass whose sound stops after 0.2 s: listen to what its memory does then\nclass Smooth');
export const TAIL_DONE = TAIL.replace('      mY += a * (in[i] - mY);', '      mY += a * (in[i] - mY);\n      if (fabsf(mY) < 1e-15f) mY = 0.0f;     // far below hearing: make it exactly zero');

export const STACK = C`#include <od/objects/Object.h>
#include <od/config.h>

// a smear: each output sample is the average of the last few, from a scratch copy
class Smear : public od::Object
{
public:
  Smear()
  {
    addInput(mIn);
    addOutput(mOut);
  }
  virtual ~Smear() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    float history[1024];                   // 4 KB on the stack: twice the whole audio task's
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      history[i] = in[i];
      float sum = 0.0f;
      for (int k = 0; k < 8; k++)
        sum += i - k >= 0 ? history[i - k] : 0.0f;
      out[i] = sum * 0.125f;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
#endif
};
`;
export const STACK_DONE = C`#include <od/objects/Object.h>
#include <od/config.h>

// a smear: each output sample is the average of the last eight (the memory is a member now)
class Smear : public od::Object
{
public:
  Smear()
  {
    addInput(mIn);
    addOutput(mOut);
  }
  virtual ~Smear() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mHistory[mPos] = in[i];
      mPos = (mPos + 1) & 7;
      float sum = 0.0f;
      for (int k = 0; k < 8; k++)
        sum += mHistory[k];
      out[i] = sum * 0.125f;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
#endif

private:
  float mHistory[8] = {0};
  int mPos = 0;
};
`;

// ------------------------------------------------------------------ lesson 8: screens

const LEVEL_OBJ = C`#include <od/objects/Object.h>
#include <od/graphics/Graphic.h>
#include <od/config.h>
#include <math.h>

// the object: passes the sound through and keeps a level the display can read
class Level : public od::Object
{
public:
  Level()
  {
    addInput(mIn);
    addOutput(mOut);
  }
  virtual ~Level() {}
  float level() { return mLevel; }

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      out[i] = in[i];
      mLevel += 0.002f * (fabsf(in[i]) - mLevel);
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
#endif

private:
  float mLevel = 0.0f;
};
`;
export const RING = LEVEL_OBJ + C`
// the display: a Graphic draws into the screen's frame buffer. (0, 0) is the bottom left.
class Ring : public od::Graphic
{
public:
  Ring(int left, int bottom, int width, int height) : od::Graphic(left, bottom, width, height) {}
  virtual ~Ring() {}

#ifndef SWIGLUA
  virtual void draw(od::FrameBuffer &fb)
  {
    int cx = mWorldLeft + mWidth / 2;
    int cy = mWorldBottom + mHeight / 2;
    // draw a circle here: fb.circle(colour, x, y, radius), colour from BLACK, GRAY1 .. GRAY14, WHITE
  }
#endif
};
`;
export const RING_DONE = RING.replace('    // draw a circle here: fb.circle(colour, x, y, radius), colour from BLACK, GRAY1 .. GRAY14, WHITE', '    fb.circle(WHITE, cx, cy, 24);\n    fb.circle(GRAY5, cx, cy, 20);');

export const METER = LEVEL_OBJ + C`
// a level meter that follows the object
class Meter : public od::Graphic
{
public:
  Meter(int left, int bottom, int width, int height) : od::Graphic(left, bottom, width, height) {}
  virtual ~Meter()
  {
    if (mpLevel) mpLevel->release();
  }

  // the Lua side calls this once: hold on to the object (attach), let go when done (release)
  void follow(Level *p)
  {
    if (mpLevel) mpLevel->release();
    mpLevel = p;
    if (mpLevel) mpLevel->attach();
  }

#ifndef SWIGLUA
  virtual void draw(od::FrameBuffer &fb)
  {
    if (!mpLevel) return;
    float v = mpLevel->level() * 4.0f;     // 0.25 (2.5 V) fills it
    if (v > 1.0f) v = 1.0f;
    int x = mWorldLeft + mWidth / 2;
    fb.box(GRAY5, x - 8, mWorldBottom + 2, x + 8, mWorldBottom + mHeight - 3);
    // fill the bar from the bottom, (int)(v * 56) pixels tall: fb.fill(colour, left, bottom, right, top)
  }
#endif

private:
  Level *mpLevel = 0;
};
`;
export const METER_DONE = METER.replace('    // fill the bar from the bottom, (int)(v * 56) pixels tall: fb.fill(colour, left, bottom, right, top)',
  '    int top = mWorldBottom + 3 + (int)(v * 56.0f);\n    fb.fill(WHITE, x - 6, mWorldBottom + 3, x + 6, top);');

export const CELL = METER_DONE.replace('// a level meter that follows the object', '// a cell, in the Chloaelis way: a membrane, and a nucleus that glows with the sound')
  .replace(/class Meter[\s\S]*$/, C`class Cell : public od::Graphic
{
public:
  Cell(int left, int bottom, int width, int height) : od::Graphic(left, bottom, width, height) {}
  virtual ~Cell()
  {
    if (mpLevel) mpLevel->release();
  }
  void follow(Level *p)
  {
    if (mpLevel) mpLevel->release();
    mpLevel = p;
    if (mpLevel) mpLevel->attach();
  }

#ifndef SWIGLUA
  virtual void draw(od::FrameBuffer &fb)
  {
    if (!mpLevel) return;
    float glow = mpLevel->level() * 4.0f;
    if (glow > 1.0f) glow = 1.0f;
    int cx = mWorldLeft + mWidth / 2, cy = mWorldBottom + mHeight / 2;
    fb.circle(GRAY9, cx, cy, 26);          // the membrane
    fb.circle(GRAY3, cx, cy, 23);          // a faint inner wall
    // the nucleus: fb.fillCircle(colour, cx, cy, radius), brighter and bigger with glow
    fb.pixel(WHITE, cx - 13, cy + 13);     // a glint on the glass
  }
#endif

private:
  Level *mpLevel = 0;
};
`);
export const CELL_DONE = CELL.replace('    // the nucleus: fb.fillCircle(colour, cx, cy, radius), brighter and bigger with glow',
  '    int grey = 3 + (int)(glow * 12.0f);\n    fb.fillCircle(grey, cx, cy, 6 + (int)(glow * 8.0f));');

// ------------------------------------------------------------------ lesson 9: your own

export const TAPE = C`#include <od/objects/Object.h>
#include <od/audio/Sample.h>
#include <od/config.h>

// a tape echo that records into a buffer from the sample pool, the way rainlap does:
// the Lua side hands it a sample (Create New / Attach Existing), it keeps it while it uses it
class Tape : public od::Object
{
public:
  Tape()
  {
    addInput(mIn);
    addOutput(mOut);
    addParameter(mFeedback);
  }
  virtual ~Tape()
  {
    if (mpSample) mpSample->release();
  }

  void setSample(od::Sample *s)
  {
    if (mpSample) mpSample->release();
    mpSample = s;
    if (mpSample) mpSample->attach();
    mPos = 0;
  }

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    if (!mpSample || mpSample->mSampleCount == 0)
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = in[i];   // no tape: pass it through
      return;
    }
    float *tape = mpSample->mpData;
    int length = (int)mpSample->mSampleCount;
    int channels = (int)mpSample->mChannelCount;
    float fb = mFeedback.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float old = 0.0f;                    // what the tape holds here: tape[mPos * channels]
      out[i] = in[i] + old;
      // write the new sound (and some of the old) back onto the tape
      mPos++;
      if (mPos >= length) mPos = 0;        // a loop: the tape's end joins its start
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
  od::Parameter mFeedback{"Feedback", 0.5f};
#endif

private:
  od::Sample *mpSample = 0;
  int mPos = 0;
};
`;
export const TAPE_DONE = TAPE.replace('      float old = 0.0f;                    // what the tape holds here: tape[mPos * channels]', '      float old = tape[mPos * channels];')
  .replace('      // write the new sound (and some of the old) back onto the tape', '      tape[mPos * channels] = in[i] + old * fb;');

// the final project: a package of your own (the solution is one possibility: a fuzz)
export const FINAL_START = `-- package: myfx 0.1.0
==> toc.lua
return {
  title = "My FX",
  author = "me",
  name = "myfx",
  units = {
    { title = "Fuzz", moduleName = "Fuzz", category = "My FX", keywords = "fuzz, drive, effect" }
  }
}

==> Fuzz.lua
local app = app
local lib = require "myfx.libmyfx"
local Class = require "Base.Class"
local Unit = require "Unit"
local GainBias = require "Unit.ViewControl.GainBias"

local Fuzz = Class {}
Fuzz:include(Unit)

function Fuzz:init(args)
  args.title = "Fuzz"
  args.mnemonic = "Fz"
  Unit.init(self, args)
end

-- a fader with a sub-chain, driving parameter param of the object op
local function fader(unit, name, op, param, default)
  local adapter = unit:addObject(name, app.ParameterAdapter())
  adapter:hardSet("Bias", default)
  tie(op, param, adapter, "Out")
  unit:addMonoBranch(name, adapter, "In", adapter, "Out")
end

function Fuzz:onLoadGraph(channelCount)
  local op = self:addObject("op", lib.Fuzz())
  connect(self, "In1", op, "In")
  connect(op, "Out", self, "Out1")
  fader(self, "drive", op, "Drive", 4)
  -- your second fader here
end

function Fuzz:onLoadViews(objects, branches)
  local controls = {}
  controls.drive = GainBias {
    button = "drive", description = "Drive",
    branch = branches.drive, gainbias = objects.drive, range = objects.drive,
    biasMap = app.LinearDialMap(1, 20), initialBias = 4
  }
  return controls, { expanded = { "drive" }, collapsed = {} }
end

return Fuzz

==> Fuzz.h
#pragma once
#include <od/objects/Object.h>
#include <od/config.h>

namespace myfx
{
  class Fuzz : public od::Object
  {
  public:
    Fuzz()
    {
      addInput(mIn);
      addOutput(mOut);
      addParameter(mDrive);
    }
    virtual ~Fuzz() {}

#ifndef SWIGLUA
    virtual void process()
    {
      float *in = mIn.buffer();
      float *out = mOut.buffer();
      float drive = mDrive.value();
      for (int i = 0; i < FRAMELENGTH; i++)
      {
        float x = in[i] * drive;
        float ax = x < 0.0f ? -x : x;
        out[i] = 0.5f * x / (1.0f + ax);   // a soft clip without tanh
      }
    }

    od::Inlet mIn{"In"};
    od::Outlet mOut{"Out"};
    od::Parameter mDrive{"Drive", 4.0f};
#endif
  };
}
`;
export const FINAL = FINAL_START
  .replace('  fader(self, "drive", op, "Drive", 4)\n  -- your second fader here', '  fader(self, "drive", op, "Drive", 4)\n  fader(self, "tone", op, "Tone", 0.5)\n  if channelCount > 1 then\n    connect(op, "Out", self, "Out2")\n  end')
  .replace('  return controls, { expanded = { "drive" }, collapsed = {} }', `  controls.tone = GainBias {
    button = "tone", description = "Tone (dark .. bright)",
    branch = branches.tone, gainbias = objects.tone, range = objects.tone,
    biasMap = app.LinearDialMap(0, 1), initialBias = 0.5
  }
  return controls, { expanded = { "drive", "tone" }, collapsed = {} }`)
  .replace('      addParameter(mDrive);\n    }', '      addParameter(mDrive);\n      addParameter(mTone);\n    }')
  .replace('      float drive = mDrive.value();\n', '      float drive = mDrive.value();\n      float a = 0.02f + 0.9f * mTone.value() * mTone.value();   // the tone: a one-pole low-pass\n')
  .replace('        out[i] = 0.5f * x / (1.0f + ax);   // a soft clip without tanh', '        mY += a * (x / (1.0f + ax) - mY);   // a soft clip without tanh, then the tone\n        out[i] = 0.5f * mY;')
  .replace('    od::Parameter mDrive{"Drive", 4.0f};\n#endif\n  };', '    od::Parameter mDrive{"Drive", 4.0f};\n    od::Parameter mTone{"Tone", 0.5f};\n#endif\n\n  private:\n    float mY = 0.0f;\n  };');

// ------------------------------------------------------------------ the playground and puzzles

export const PLAY = FINAL;

export const CRUSH = OBJ_PASS.replace(/Through/g, 'Crush').replace('// An object: what the ER-301\'s audio thread runs. Ports have names, like HTML ids.\n', '// a bit crusher: round every sample to steps of 1/8\n');
export const CRUSH_DONE = CRUSH.replace('      out[i] = in[i];', '      float x = in[i] * 8.0f;\n      int k = (int)(x < 0.0f ? x - 0.5f : x + 0.5f);\n      out[i] = (float)k / 8.0f;');
export const SLEW = OBJ_PASS.replace(/Through/g, 'Slew').replace('// An object: what the ER-301\'s audio thread runs. Ports have names, like HTML ids.\n', '// a slew limiter: the output may move at most 0.002 a sample (the idea behind slowdive)\n')
  .replace('  od::Outlet mOut{"Out"};\n#endif\n};', '  od::Outlet mOut{"Out"};\n#endif\n\nprivate:\n  float mY = 0.0f;\n};');
export const SLEW_DONE = SLEW.replace('      out[i] = in[i];', '      float d = in[i] - mY;\n      if (d > 0.002f) d = 0.002f;\n      if (d < -0.002f) d = -0.002f;\n      mY += d;\n      out[i] = mY;');
export const RINGMOD = TREM_DONE.replace(/Trem/g, 'Ring').replace('// a tremolo: the volume wobbles, its own sine inside', '// a ring modulator: multiply by a 300 Hz sine (made by psin)')
  .replace('od::Parameter mRate{"Rate", 6.0f}', 'od::Parameter mRate{"Rate", 300.0f}').replace('      float wobble = 0.5f + 0.5f * psin(mPhase);\n      out[i] = in[i] * wobble;', '      out[i] = in[i];');
export const RINGMOD_DONE = RINGMOD.replace('      out[i] = in[i];\n    }\n  }', '      out[i] = in[i] * psin(mPhase);\n    }\n  }');
export const COMBS = C`#include <od/objects/Object.h>
#include <od/config.h>

// a small reverb: four feedback combs side by side (Schroeder's idea), lengths that share no rhythm
class Combs : public od::Object
{
public:
  Combs()
  {
    addInput(mIn);
    addOutput(mOut);
    for (int k = 0; k < 4; k++) mLine[k] = new float[kLen[k]]();
  }
  virtual ~Combs() { for (int k = 0; k < 4; k++) delete[] mLine[k]; }

#ifndef SWIGLUA
  virtual void process()
  {
    float *in = mIn.buffer();
    float *out = mOut.buffer();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      float sum = 0.0f;
      // for each comb k: read y = mLine[k][mPos[k]], write in[i] + 0.84f * y there,
      // move mPos[k] on (back to 0 at kLen[k]), and add y to sum
      out[i] = in[i] + 0.25f * sum;
    }
  }

  od::Inlet mIn{"In"};
  od::Outlet mOut{"Out"};
#endif

private:
  const int kLen[4] = {1557, 1617, 1491, 1422};
  float *mLine[4];
  int mPos[4] = {0, 0, 0, 0};
};
`;
export const COMBS_DONE = COMBS.replace(`      // for each comb k: read y = mLine[k][mPos[k]], write in[i] + 0.84f * y there,
      // move mPos[k] on (back to 0 at kLen[k]), and add y to sum`, `      for (int k = 0; k < 4; k++)
      {
        float y = mLine[k][mPos[k]];
        mLine[k][mPos[k]] = in[i] + 0.84f * y;
        if (++mPos[k] == kLen[k]) mPos[k] = 0;
        sum += y;
      }`);
