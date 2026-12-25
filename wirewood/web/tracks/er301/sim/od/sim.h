// Wirewood's stand-in for the ER-301 firmware's object model (od::), so an ER-301 object can be
// compiled and heard on the Mac. Same names and the same calls as the real headers in the
// firmware (od/objects/Object.h, Inlet.h, Outlet.h, Parameter.h, Option.h, config.h,
// od/graphics/Graphic.h, FrameBuffer.h, od/audio/Sample.h), but only the parts a unit uses.
// Code that compiles here compiles against the real firmware too.
#pragma once
#include <stdint.h>
#include <string.h>
#include <string>
#include <vector>

struct ConfigData { int frameLength; int sampleRate; int frameRate; float samplePeriod; };
static ConfigData globalConfig = {128, 48000, 375, 1.0f / 48000};   // outside od::, as in the firmware

namespace od
{

  // the frame pool: every outlet owns one frame of 128 floats
  static float sSilence[256];

  class ReferenceCounted
  {
  public:
    virtual ~ReferenceCounted() {}
    void attach() { mRefs++; }
    void release() { if (--mRefs <= 0 && mHeap) delete this; }
    int mRefs = 0;
    bool mHeap = false;
  };

  class Outlet;
  class Inlet
  {
  public:
    Inlet() {}
    Inlet(const std::string &name) : mName(name) {}
    float *buffer() { return mpSource ? mpSource : sSilence; }
    bool isConnected() { return mpSource != 0; }
    bool isConstant() { return false; }
    const std::string &name() { return mName; }
    std::string mName;
    float *mpSource = 0;
  };

  class Outlet
  {
  public:
    Outlet() {}
    Outlet(const std::string &name) : mName(name) {}
    float *__restrict__ buffer() { return mBuffer; }
    bool isConnected() { return mConnected; }
    const std::string &name() { return mName; }
    std::string mName;
    bool mConnected = true;
    float mBuffer[256];
  };

  class Parameter
  {
  public:
    Parameter(const std::string &name, float initialValue = 0.0f) : mName(name), mValue(initialValue), mTarget(initialValue) {}
    virtual ~Parameter() {}
    virtual float value() { return mValue; }
    virtual float target() { return mTarget; }
    virtual int roundValue() { return (int)(mValue + (mValue < 0 ? -0.5f : 0.5f)); }
    virtual int roundTarget() { return (int)(mTarget + (mTarget < 0 ? -0.5f : 0.5f)); }
    virtual void hardSet(float x) { mValue = mTarget = x; }
    virtual void softSet(float x) { mValue = mTarget = x; }
    const std::string &name() { return mName; }
    void enableSerialization() { mSerialize = true; }
    void disableSerialization() { mSerialize = false; }
    bool isSerializationNeeded() { return mSerialize; }
    bool mSerialize = false;
    void deserializeWithHardSet() {}
    void deserializeWithSoftSet() {}
    std::string mName;
    float mValue, mTarget;
  };

  class Option : public ReferenceCounted
  {
  public:
    Option(const std::string &name, int mode) : mName(name), mValue(mode) {}
    Option(const std::string &name) : mName(name), mValue(0) {}
    void set(int value) { mValue = value; }
    int value() { return mValue; }
    const std::string &name() { return mName; }
    void enableSerialization() {}
    std::string mName;
    int mValue;
  };

  class Object : public ReferenceCounted
  {
  public:
    Object() {}
    virtual ~Object() {}
    virtual void process() {}
    Inlet *getInput(const std::string &n) { for (Inlet *p : mInputs) if (p->mName == n) return p; return 0; }
    Outlet *getOutput(const std::string &n) { for (Outlet *p : mOutputs) if (p->mName == n) return p; return 0; }
    Parameter *getParameter(const std::string &n) { for (Parameter *p : mParameters) if (p->mName == n) return p; return 0; }
    Option *getOption(const std::string &n) { for (Option *p : mOptions) if (p->mName == n) return p; return 0; }
    int getInputCount() { return (int)mInputs.size(); }
    int getOutputCount() { return (int)mOutputs.size(); }
    int getParameterCount() { return (int)mParameters.size(); }
    int getOptionCount() { return (int)mOptions.size(); }
    bool hardSet(const std::string &n, float v) { Parameter *p = getParameter(n); if (p) p->hardSet(v); return p != 0; }
    const std::string &name() { return mName; }
    void setName(const std::string &n) { mName = n; }
    std::vector<Outlet *> mOutputs;
    std::vector<Inlet *> mInputs;
    std::vector<Parameter *> mParameters;
    std::vector<Option *> mOptions;
    std::string mName{"Object"};
  protected:
    void addOutput(Outlet &o) { mOutputs.push_back(&o); }
    void addInput(Inlet &i) { mInputs.push_back(&i); }
    void addParameter(Parameter &p) { mParameters.push_back(&p); }
    void addOption(Option &o) { mOptions.push_back(&o); }
  };

  // a sample buffer from the sample pool (interleaved: frame i, channel c at mpData[i * mChannelCount + c])
  class Sample : public ReferenceCounted
  {
  public:
    float *mpData = 0;
    uint32_t mChannelCount = 0;
    uint32_t mSampleCount = 0;
    float mSampleRate = 48000.0f;            // the rate it was recorded at: not always the engine's
    float mSamplePeriod = 1.0f / 48000.0f;
    float get(int i, int channel = 0) { return mpData[i * mChannelCount + channel]; }
    float getSafe(int i, int channel) { return (i >= 0 && i < (int)mSampleCount) ? mpData[i * mChannelCount + channel] : 0.0f; }
    void set(int i, int channel, float value) { mpData[i * mChannelCount + channel] = value; }
  };

  // one slice: a marked place in a sample (od/audio/Slice.h)
  class Slice
  {
  public:
    Slice() {}
    Slice(int start) : mStart(start) {}
    Slice(int start, int loopStart, int loopEnd) : mStart(start), mLoopStart(loopStart), mLoopEnd(loopEnd) {}
    int mStart = 0;
    int mLoopStart = 0;                      // 0: the start of the slice
    int mLoopEnd = 0;                        // 0: the end of the slice (the next slice's start)
    float mSpeed = 1.0f;
  };

  // a sample's slices, sorted by where they start (od/audio/Slices.h); the sample editor changes
  // them while the sound runs, so the firmware's heads lock() around reading them
  class Slices : public ReferenceCounted
  {
  public:
    int size() { return (int)mSorted.size(); }
    bool isIndexValid(int index) { return index >= 0 && index < (int)mSorted.size(); }
    Slice *get(int index) { return isIndexValid(index) ? &mSorted[index] : 0; }
    int getPosition(int index) { return isIndexValid(index) ? mSorted[index].mStart : 0; }
    void append(const Slice &slice) { mSorted.push_back(slice); }
    void clear() { mSorted.clear(); }
    void lock() { mLocks++; }
    void unlock() { mLocks--; }
    int mLocks = 0;
  private:
    std::vector<Slice> mSorted;
  };

  typedef int Color;

  // the screens: grey levels 0 (black) to 15 (white); (0, 0) is the bottom left corner
  class FrameBuffer
  {
  public:
    enum { W = 256, H = 64 };
    uint8_t px[H][W];
    FrameBuffer() { clear(); }
    void clear() { memset(px, 0, sizeof(px)); }
    void clear(int left, int bottom, int right, int top) { fill(0, left, bottom, right, top); }
    void pixel(Color c, int x, int y) { if (x >= 0 && x < W && y >= 0 && y < H) px[y][x] = (uint8_t)(c < 0 ? 0 : (c > 15 ? 15 : c)); }
    void blend(Color c, int x, int y) { if (x >= 0 && x < W && y >= 0 && y < H && c > px[y][x]) px[y][x] = (uint8_t)c; }
    void clear(int x, int y) { pixel(0, x, y); }
    Color readPixel(int x, int y) { return (x >= 0 && x < W && y >= 0 && y < H) ? px[y][x] : 0; }
    void line(Color c, int x0, int y0, int x1, int y1)
    {
      int dx = x1 > x0 ? x1 - x0 : x0 - x1, sx = x0 < x1 ? 1 : -1;
      int dy = y1 > y0 ? y0 - y1 : y1 - y0, sy = y0 < y1 ? 1 : -1, err = dx + dy;
      for (;;)
      {
        pixel(c, x0, y0);
        if (x0 == x1 && y0 == y1) break;
        int e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    void hline(Color c, int x, int x2, int y, int dotting = 0) { for (int i = x < x2 ? x : x2, k = 0; i <= (x < x2 ? x2 : x); i++, k++) if (!dotting || k % (dotting + 1) == 0) pixel(c, i, y); }
    void vline(Color c, int x, int y, int y2, int dotting = 0) { for (int j = y < y2 ? y : y2, k = 0; j <= (y < y2 ? y2 : y); j++, k++) if (!dotting || k % (dotting + 1) == 0) pixel(c, x, j); }
    void box(Color c, int l, int b, int r, int t) { hline(c, l, r, b); hline(c, l, r, t); vline(c, l, b, t); vline(c, r, b, t); }
    void fill(Color c, int l, int b, int r, int t) { for (int y = b; y <= t; y++) for (int x = l; x <= r; x++) pixel(c, x, y); }
    void invert(int l, int b, int r, int t) { for (int y = b; y <= t; y++) for (int x = l; x <= r; x++) pixel(15 - readPixel(x, y), x, y); }
    void circle(Color c, int x0, int y0, int r)
    {
      int x = r, y = 0, err = 1 - r;
      while (x >= y)
      {
        pixel(c, x0 + x, y0 + y); pixel(c, x0 + y, y0 + x); pixel(c, x0 - y, y0 + x); pixel(c, x0 - x, y0 + y);
        pixel(c, x0 - x, y0 - y); pixel(c, x0 - y, y0 - x); pixel(c, x0 + y, y0 - x); pixel(c, x0 + x, y0 - y);
        y++;
        if (err < 0) err += 2 * y + 1; else { x--; err += 2 * (y - x) + 1; }
      }
    }
    void fillCircle(Color c, int x0, int y0, int r) { for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) if (x * x + y * y <= r * r + r) pixel(c, x0 + x, y0 + y); }
    int text(Color c, int x, int y, const char *t, int size = 12, int alignment = 0) { int n = (int)strlen(t); fill(c, x, y, x + 5 * n - 2, y + 6); return 5 * n; }
  };

  class Graphic : public ReferenceCounted
  {
  public:
    Graphic(int left, int bottom, int width, int height)
        : mLeft(left), mBottom(bottom), mWidth(width), mHeight(height), mWorldLeft(left), mWorldBottom(bottom) {}
    virtual ~Graphic() {}
    virtual void draw(FrameBuffer &fb) {}
    int mLeft, mBottom, mWidth, mHeight;
    int mWorldLeft, mWorldBottom;
  };
}

#define GRAPHICS_REFRESH_PERIOD 0.033f
