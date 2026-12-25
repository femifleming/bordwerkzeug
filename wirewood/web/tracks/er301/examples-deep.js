// er301, the deep chapter: the code in lessons 10 to 15 (starters and solutions).
const C = String.raw;
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error('examples-deep: nothing to replace: ' + from.slice(0, 50)); return text.replace(from, to); };

// ------------------------------------------------------------------ lesson 10: oscillators

export const SAW = C`#include <od/objects/Object.h>
#include <od/config.h>

// a sawtooth from a phase accumulator: one number that climbs from 0 to 1, f times a second
class Saw : public od::Object
{
public:
  Saw()
  {
    addOutput(mOut);
    addParameter(mFreq);
  }
  virtual ~Saw() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *out = mOut.buffer();
    float step = mFreq.value() * globalConfig.samplePeriod;   // how far the phase moves in one sample
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      // move mPhase on by step; when it reaches 1, take 1 away
      out[i] = 0.5f * (2.0f * mPhase - 1.0f);                 // 0..1 becomes -0.5..0.5 (±5 V)
    }
  }

  od::Outlet mOut{"Out"};
  od::Parameter mFreq{"Frequency", 110.0f};
#endif

private:
  float mPhase = 0.0f;                                        // the accumulator: it lasts between frames
};
`;
export const SAW_DONE = swap(SAW, '      // move mPhase on by step; when it reaches 1, take 1 away\n',
  '      mPhase += step;\n      if (mPhase >= 1.0f) mPhase -= 1.0f;\n');

export const VOCT = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

// the same saw with a pitch input: V/Oct, where 1.0 is 10 volts, so an octave is 0.1
class Saw : public od::Object
{
public:
  Saw()
  {
    addInput(mVoct);
    addOutput(mOut);
    addParameter(mFreq);
  }
  virtual ~Saw() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *voct = mVoct.buffer();
    float *out = mOut.buffer();
    float v = voct[0];                       // pitch moves slowly: once a frame is enough here
    if (v > 1.0f) v = 1.0f;                  // the stock oscillators keep it inside ±10 V too
    if (v < -1.0f) v = -1.0f;
    float f = mFreq.value() * (1.0f + 10.0f * v);    // a straight line: wrong. It should double every 0.1
    float step = f * globalConfig.samplePeriod;
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mPhase += step;
      if (mPhase >= 1.0f) mPhase -= 1.0f;
      out[i] = 0.5f * (2.0f * mPhase - 1.0f);
    }
  }

  od::Inlet mVoct{"V/Oct"};
  od::Outlet mOut{"Out"};
  od::Parameter mFreq{"Frequency", 110.0f};
#endif

private:
  float mPhase = 0.0f;
};
`;
export const VOCT_DONE = swap(VOCT, '    float f = mFreq.value() * (1.0f + 10.0f * v);    // a straight line: wrong. It should double every 0.1',
  '    float f = mFreq.value() * expf(6.9314718f * v);  // 2 to the power 10 v (6.93 is 10 times ln 2)');

export const BLEP = C`#include <od/objects/Object.h>
#include <od/config.h>
#include <math.h>

// polyBLEP: the little curve that rounds off a jump. t is the phase (0..1), dt how far it moves a sample.
static inline float polyblep(float t, float dt)
{
  if (t < dt)                                // the sample just after the jump
  {
    t = t / dt;
    return t + t - t * t - 1.0f;
  }
  // the sample just before the jump (t > 1 - dt): t = (t - 1) / dt, then t*t + t + t + 1
  return 0.0f;
}

class Saw : public od::Object
{
public:
  Saw()
  {
    addInput(mVoct);
    addOutput(mOut);
    addParameter(mFreq);
  }
  virtual ~Saw() {}

#ifndef SWIGLUA
  virtual void process()
  {
    float *voct = mVoct.buffer();
    float *out = mOut.buffer();
    float v = voct[0];
    if (v > 1.0f) v = 1.0f;
    if (v < -1.0f) v = -1.0f;
    float step = mFreq.value() * expf(6.9314718f * v) * globalConfig.samplePeriod;
    if (step > 0.45f) step = 0.45f;          // never past half the sample rate
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      mPhase += step;
      if (mPhase >= 1.0f) mPhase -= 1.0f;
      float x = 2.0f * mPhase - 1.0f;        // the naive saw: a jump of 2 at every wrap
      // take the correction away: x -= polyblep(mPhase, step);
      out[i] = 0.5f * x;
    }
  }

  od::Inlet mVoct{"V/Oct"};
  od::Outlet mOut{"Out"};
  od::Parameter mFreq{"Frequency", 110.0f};
#endif

private:
  float mPhase = 0.0f;
};
`;
export const BLEP_DONE = swap(swap(BLEP, '  // the sample just before the jump (t > 1 - dt): t = (t - 1) / dt, then t*t + t + t + 1\n',
  '  if (t > 1.0f - dt)                         // the sample just before the jump\n  {\n    t = (t - 1.0f) / dt;\n    return t * t + t + t + 1.0f;\n  }\n'),
'      // take the correction away: x -= polyblep(mPhase, step);\n', '      x -= polyblep(mPhase, step);\n');

export const SYNC = swap(swap(swap(swap(BLEP_DONE, '    addInput(mVoct);\n', '    addInput(mVoct);\n    addInput(mSync);\n'),
  '    float *out = mOut.buffer();\n    float v = voct[0];', '    float *sync = mSync.buffer();           // 0, with one sample above 0 whenever the other oscillator starts a cycle\n    float *out = mOut.buffer();\n    float v = voct[0];'),
'      mPhase += step;\n      if (mPhase >= 1.0f) mPhase -= 1.0f;\n      float x = 2.0f * mPhase - 1.0f;        // the naive saw: a jump of 2 at every wrap\n',
'      mPhase += step;\n      if (mPhase >= 1.0f) mPhase -= 1.0f;\n      // hard sync: when sync[i] is above 0, start the cycle again (phase 0)\n      float x = 2.0f * mPhase - 1.0f;\n'),
'  od::Inlet mVoct{"V/Oct"};\n', '  od::Inlet mVoct{"V/Oct"};\n  od::Inlet mSync{"Sync"};\n');
export const SYNC_DONE = swap(SYNC, '      // hard sync: when sync[i] is above 0, start the cycle again (phase 0)\n', '      if (sync[i] > 0.0f) mPhase = 0.0f;     // hard sync: the other oscillator says "start again"\n');

// the finished oscillator as a package header (for the Lua step)
export const SAW_H = '#pragma once\n' + swap(SYNC_DONE, 'static inline float polyblep', 'namespace mine\n{\nstatic inline float polyblep') + '}\n';

const SAW_LUA_HEAD = `local app = app
local lib = require "mine.libmine"
local Class = require "Base.Class"
local Unit = require "Unit"
local Pitch = require "Unit.ViewControl.Pitch"
local GainBias = require "Unit.ViewControl.GainBias"
local Gate = require "Unit.ViewControl.Gate"
local Encoder = require "Encoder"

local Saw = Class {}
Saw:include(Unit)

function Saw:init(args)
  args.title = "Clean Saw"
  args.mnemonic = "CS"
  Unit.init(self, args)
end

function Saw:onLoadGraph(channelCount)
  local osc = self:addObject("osc", lib.Saw())
  connect(osc, "Out", self, "Out1")
  if channelCount > 1 then
    connect(osc, "Out", self, "Out2")
  end

  -- f0: a fader in hertz with a sub-chain (a base frequency moves slowly: once a frame is fine)
  local f0 = self:addObject("f0", app.ParameterAdapter())
  f0:hardSet("Bias", 110)
  tie(osc, "Frequency", f0, "Out")
  self:addMonoBranch("f0", f0, "In", f0, "Out")
`;
const SAW_LUA_FREQ = `
function Saw:onLoadViews(objects, branches)
  local controls = {}
  controls.freq = GainBias {
    button = "f0",
    description = "Fundamental",
    branch = branches.f0,
    gainbias = objects.f0,
    range = objects.f0,
    biasMap = Encoder.getMap("oscFreq"),
    biasUnits = app.unitHertz,
    initialBias = 110,
    gainMap = Encoder.getMap("freqGain"),
    scaling = app.octaveScaling
  }
`;
export const SAW_LUA = SAW_LUA_HEAD + `
  -- 1. V/oct: tune = app.ConstantOffset() and tuneRange = app.MinMax();
  --    tune's "Out" goes to osc's "V/Oct" and to tuneRange's "In"; a sub-chain called "tune"
  -- 2. sync: an app.Comparator() in trigger mode, its "Out" into osc's "Sync"; a sub-chain called "sync"
end
` + SAW_LUA_FREQ + `  -- 3. controls.tune = Pitch { button, description, branch, offset, range }
  -- 4. controls.sync = Gate { button, description, branch, comparator }
  return controls, { expanded = { "freq" }, collapsed = {} }
end

return Saw
`;
export const SAW_LUA_DONE = SAW_LUA_HEAD + `
  -- V/oct, the way the stock Sine Osc does it: an offset in the signal path, read every sample
  local tune = self:addObject("tune", app.ConstantOffset())
  local tuneRange = self:addObject("tuneRange", app.MinMax())
  connect(tune, "Out", osc, "V/Oct")
  connect(tune, "Out", tuneRange, "In")
  self:addMonoBranch("tune", tune, "In", tune, "Out")

  -- sync: a Comparator in trigger mode gives one sample above 0 at each rising edge
  local sync = self:addObject("sync", app.Comparator())
  sync:setTriggerMode()
  connect(sync, "Out", osc, "Sync")
  self:addMonoBranch("sync", sync, "In", sync, "Out")
end
` + SAW_LUA_FREQ + `  controls.tune = Pitch {
    button = "V/oct",
    description = "V/oct",
    branch = branches.tune,
    offset = objects.tune,
    range = objects.tuneRange
  }
  controls.sync = Gate {
    button = "sync",
    description = "Sync",
    branch = branches.sync,
    comparator = objects.sync
  }
  return controls, { expanded = { "tune", "freq", "sync" }, collapsed = {} }
end

return Saw
`;

// ------------------------------------------------------------------ lesson 11: samples

const PLAYER_TOP = C`#include <od/objects/Object.h>
#include <od/audio/Sample.h>
#include <od/config.h>

// a play head: reads a sample from the pool, at any speed, round and round
class Player : public od::Object
{
public:
  Player()
  {
    addOutput(mOut);
    addParameter(mSpeed);
  }
  virtual ~Player()
  {
    if (mpSample) mpSample->release();
  }

  // the Lua side hands the sample over: objects.head:setSample(sample.pSample)
  void setSample(od::Sample *s)
  {
    if (mpSample) mpSample->release();
    mpSample = s;
    if (mpSample) mpSample->attach();      // hold on to it for as long as it's played
    mIndex = 0;
    mFrac = 0.0f;
  }

#ifndef SWIGLUA
  virtual void process()
  {
    float *out = mOut.buffer();
    if (!mpSample || mpSample->mSampleCount < 4)
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = 0.0f;
      return;
    }
    float *data = mpSample->mpData;
    int count = (int)mpSample->mSampleCount;
    int channels = (int)mpSample->mChannelCount;
    // a sample recorded at 44.1 kHz has to move more slowly through a 48 kHz engine
    float speed = mSpeed.value() * mpSample->mSampleRate * globalConfig.samplePeriod;
    if (speed < 0.0f) speed = 0.0f;
    if (speed > 16.0f) speed = 16.0f;
    for (int i = 0; i < FRAMELENGTH; i++)
    {
`;
const PLAYER_BOTTOM = C`    }
  }

  od::Outlet mOut{"Out"};
  od::Parameter mSpeed{"Speed", 1.0f};
#endif

private:
  od::Sample *mpSample = 0;
  int mIndex = 0;                          // which sample: a whole number, exact however long the file
  float mFrac = 0.0f;                      // how far towards the next one: 0 up to (not including) 1
};
`;
const ADVANCE = C`      mFrac += speed;
      int whole = (int)mFrac;              // the whole steps taken
      mFrac -= (float)whole;
      mIndex += whole;
      while (mIndex >= count) mIndex -= count;
`;
export const PLAYER = PLAYER_TOP + C`      out[i] = data[mIndex * channels];
      // move on by speed: add it to mFrac, carry the whole part of mFrac over into mIndex,
      // and when mIndex reaches count take count away
` + PLAYER_BOTTOM;
export const PLAYER_DONE = PLAYER_TOP + C`      out[i] = data[mIndex * channels];
` + ADVANCE + PLAYER_BOTTOM;

export const LINEAR = PLAYER_TOP + C`      int next = mIndex + 1;
      if (next >= count) next = 0;         // the sample after the last one is the first: it's a loop
      float a = data[mIndex * channels];
      // b is the next sample; the output lies mFrac of the way from a to b
      out[i] = a;
` + ADVANCE + PLAYER_BOTTOM;
export const LINEAR_DONE = swap(LINEAR, '      // b is the next sample; the output lies mFrac of the way from a to b\n      out[i] = a;\n',
  '      float b = data[next * channels];\n      out[i] = a + mFrac * (b - a);        // linear interpolation\n');

export const SEAM = PLAYER_TOP + C`      float a = data[mIndex * channels];
      float b = data[(mIndex + 1) * channels];
      out[i] = a + mFrac * (b - a);
` + ADVANCE + PLAYER_BOTTOM;
export const SEAM_DONE = swap(SEAM, '      float a = data[mIndex * channels];\n      float b = data[(mIndex + 1) * channels];\n',
  '      int next = mIndex + 1;\n      if (next >= count) next = 0;         // the last sample\'s neighbour is the first one, not whatever lies after the buffer\n      float a = data[mIndex * channels];\n      float b = data[next * channels];\n');

export const CUBIC = PLAYER_TOP + C`      // four neighbours: one behind, the one we're at, and two ahead (all kept inside the loop)
      int im1 = mIndex - 1, i1 = mIndex + 1, i2 = mIndex + 2;
      if (im1 < 0) im1 += count;
      if (i1 >= count) i1 -= count;
      if (i2 >= count) i2 -= count;
      float ym1 = data[im1 * channels], y0 = data[mIndex * channels], y1 = data[i1 * channels], y2 = data[i2 * channels];
      // the cubic through them (a Hermite spline): out = ((c3 * x + c2) * x + c1) * x + c0, x = mFrac
      float c0 = y0;
      float c1 = 0.0f;                     // the slope at y0: half of (y1 - ym1)
      float c2 = ym1 - 2.5f * y0 + 2.0f * y1 - 0.5f * y2;
      float c3 = 0.5f * (y2 - ym1) + 1.5f * (y0 - y1);
      out[i] = y0 + mFrac * (y1 - y0);     // still linear: use the cubic instead
` + ADVANCE + PLAYER_BOTTOM;
export const CUBIC_DONE = swap(swap(CUBIC, '      float c1 = 0.0f;                     // the slope at y0: half of (y1 - ym1)', '      float c1 = 0.5f * (y1 - ym1);        // the slope at y0'),
  '      out[i] = y0 + mFrac * (y1 - y0);     // still linear: use the cubic instead', '      out[i] = ((c3 * mFrac + c2) * mFrac + c1) * mFrac + c0;');

export const SLICER = C`#include <od/objects/Object.h>
#include <od/audio/Sample.h>
#include <od/audio/Slices.h>
#include <od/config.h>

// plays one slice of a sample, round and round; a trigger starts the slice the fader points at
class Slicer : public od::Object
{
public:
  Slicer()
  {
    addInput(mTrigger);
    addOutput(mOut);
    addParameter(mSlice);
  }
  virtual ~Slicer()
  {
    if (mpSample) mpSample->release();
    if (mpSlices) mpSlices->release();
  }

  // Lua: objects.head:setSample(sample.pSample, sample.slices.pSlices), as the stock Raw Player does
  void setSample(od::Sample *s, od::Slices *slices)
  {
    if (mpSample) mpSample->release();
    if (mpSlices) mpSlices->release();
    mpSample = s;
    mpSlices = slices;
    if (mpSample) mpSample->attach();
    if (mpSlices) mpSlices->attach();
    mIndex = 0;
    mStart = 0;
    mEnd = mpSample ? (int)mpSample->mSampleCount : 0;
  }

#ifndef SWIGLUA
  virtual void process()
  {
    float *trig = mTrigger.buffer();
    float *out = mOut.buffer();
    if (!mpSample || mpSample->mSampleCount < 4)
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = 0.0f;
      return;
    }
    float *data = mpSample->mpData;
    int count = (int)mpSample->mSampleCount;
    int channels = (int)mpSample->mChannelCount;
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      bool high = trig[i] > 0.0f;
      if (high && !mWasHigh && mpSlices)   // a rising edge (mWasHigh remembers the frame before, too)
      {
        int k = mSlice.roundValue();       // which slice the fader asks for
        // if slice k exists: mStart = where it starts, mEnd = where slice k + 1 starts
        // (or count, if k is the last one), and jump there: mIndex = mStart
      }
      mWasHigh = high;
      out[i] = data[mIndex * channels];
      mIndex++;
      if (mIndex >= mEnd) mIndex = mStart; // the end of the slice: back to its start
    }
  }

  od::Inlet mTrigger{"Trigger"};
  od::Outlet mOut{"Out"};
  od::Parameter mSlice{"Slice", 0.0f};
#endif

private:
  od::Sample *mpSample = 0;
  od::Slices *mpSlices = 0;
  int mIndex = 0, mStart = 0, mEnd = 0;
  bool mWasHigh = false;
};
`;
export const SLICER_DONE = swap(SLICER, `        // if slice k exists: mStart = where it starts, mEnd = where slice k + 1 starts
        // (or count, if k is the last one), and jump there: mIndex = mStart
`, `        if (mpSlices->isIndexValid(k))
        {
          mStart = mpSlices->getPosition(k);
          mEnd = mpSlices->isIndexValid(k + 1) ? mpSlices->getPosition(k + 1) : count;
          if (mEnd > count) mEnd = count;  // slices are the user's: never trust them past the buffer
          if (mStart >= mEnd) mStart = 0;
          mIndex = mStart;
        }
`);

export const GRAINS = C`#include <od/objects/Object.h>
#include <od/audio/Sample.h>
#include <od/config.h>
#include <math.h>

// a granular reader: two overlapping grains, each a short stretch of the sample played at its
// real speed, while the place they start from (the scan) creeps along at its own Rate
class Grains : public od::Object
{
public:
  Grains()
  {
    addOutput(mOut);
    addParameter(mRate);
    addParameter(mSize);
  }
  virtual ~Grains()
  {
    if (mpSample) mpSample->release();
  }

  void setSample(od::Sample *s)
  {
    if (mpSample) mpSample->release();
    mpSample = s;
    if (mpSample) mpSample->attach();
    mScan = 0.0f;
    mAge[0] = 0;
    mAge[1] = -1;                          // the second grain waits for its turn
  }

#ifndef SWIGLUA
  virtual void process()
  {
    float *out = mOut.buffer();
    if (!mpSample || mpSample->mSampleCount < 4)
    {
      for (int i = 0; i < FRAMELENGTH; i++) out[i] = 0.0f;
      return;
    }
    float *data = mpSample->mpData;
    int count = (int)mpSample->mSampleCount;
    int channels = (int)mpSample->mChannelCount;
    int size = (int)(mSize.value() * globalConfig.sampleRate) & ~1;   // a grain's length, an even number of samples
    if (size < 64) size = 64;
    if (size > count) size = count & ~1;
    float rate = mRate.value();
    for (int i = 0; i < FRAMELENGTH; i++)
    {
      if (mAge[1] < 0 && mAge[0] == size / 2) mAge[1] = 0;            // grain 2 starts half a grain after grain 1
      float sum = 0.0f;
      for (int g = 0; g < 2; g++)
      {
        if (mAge[g] < 0) continue;
        if (mAge[g] == 0) mFrom[g] = (int)mScan;                      // a new grain starts where the scan is now
        float p = (float)mAge[g] / (float)size;                       // 0..1 through the grain
        float window = 1.0f;               // a triangle: 0 at both ends, 1 in the middle: 1 - |2p - 1|
        int at = mFrom[g] + mAge[g];
        while (at >= count) at -= count;
        sum += window * data[at * channels];
        mAge[g]++;
        if (mAge[g] >= size) mAge[g] = 0;
      }
      out[i] = sum;
      mScan += rate;                       // the scan: 1 is the sample's own speed, 0.5 half as fast, 0 frozen
      if (mScan >= (float)count) mScan -= (float)count;
    }
  }

  od::Outlet mOut{"Out"};
  od::Parameter mRate{"Rate", 0.5f};
  od::Parameter mSize{"Size", 0.1f};
#endif

private:
  od::Sample *mpSample = 0;
  float mScan = 0.0f;
  int mAge[2] = {0, -1};
  int mFrom[2] = {0, 0};
};
`;
export const GRAINS_DONE = swap(GRAINS, '        float window = 1.0f;               // a triangle: 0 at both ends, 1 in the middle: 1 - |2p - 1|',
  '        float window = 1.0f - fabsf(2.0f * p - 1.0f);                 // a triangle: two of them, half a grain apart, always add up to 1');
