/* daisy_seed.h: a pretend Electro-Smith Daisy Seed (Wirewood's boards module), with libDaisy's names.
 *
 * On the real Seed, hw.StartAudio(AudioCallback) hands your function to the audio hardware: from
 * then on the codec asks for a block of samples every millisecond, forever, while main() carries on.
 * Here StartAudio calls your AudioCallback block after block for WW_SECONDS of sound, writes them
 * to out.wav (left and right) and ends the program, so the lines after StartAudio never run.
 *
 * Knobs on the ADC come in on stdin:  K0 0.5   or   K0 ramp 0 1   (turned over the run)
 *
 * With WW_DAISY_LOOP defined (the bench does it for steps that ask), StartAudio comes back, as on the
 * real board, and the audio runs whenever main waits: System::Delay(ms) plays that many milliseconds.
 * hw.dac writes are noted (a 12-bit number, 0..4095, is 0..3.3 V on the pin), and CpuLoadMeter times
 * the callback (on your Mac: the per cent is your Mac's, not a Seed's).
 */
#ifndef WW_DAISY_SEED_H
#define WW_DAISY_SEED_H
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <cmath>
#include <cstdarg>
#include <ctime>

/* big buffers go in the 64 MB SDRAM chip next to the processor: on the real board this puts them in the linker section .sdram_bss */
#ifdef __APPLE__
#define DSY_SDRAM_BSS __attribute__((section("__DATA,sdram_bss")))
#else
#define DSY_SDRAM_BSS
#endif
#define DSY_SDRAM_DATA

#ifndef WW_SECONDS
#define WW_SECONDS 2
#endif

namespace daisy {

struct Pin { int port, pin; };
namespace seed {
constexpr Pin D0{0, 0}, D1{0, 1}, D2{0, 2}, D3{0, 3}, D4{0, 4}, D5{0, 5}, D6{0, 6}, D7{0, 7}, D8{0, 8}, D9{0, 9},
  D10{0, 10}, D11{0, 11}, D12{0, 12}, D13{0, 13}, D14{0, 14}, D15{0, 15}, D16{0, 16}, D17{0, 17}, D18{0, 18},
  D19{0, 19}, D20{0, 20}, D21{0, 21}, D22{0, 22}, D23{0, 23}, D24{0, 24}, D25{0, 25}, D26{0, 26}, D27{0, 27},
  D28{0, 28}, D29{0, 29}, D30{0, 30};
constexpr Pin A0 = D15, A1 = D16, A2 = D17, A3 = D18, A4 = D19, A5 = D20, A6 = D21, A7 = D22, A8 = D23, A9 = D24, A10 = D25, A11 = D28;
}

struct AudioHandle {
  typedef const float *const *InputBuffer;
  typedef float **OutputBuffer;
  typedef void (*AudioCallback)(InputBuffer in, OutputBuffer out, size_t size);
};

struct SaiHandle { struct Config { enum class SampleRate { SAI_8KHZ, SAI_16KHZ, SAI_32KHZ, SAI_48KHZ, SAI_96KHZ }; }; };

static double ww_now_s = 0;                         /* the pretend clock, in seconds */
struct WwKnob { float value = 0, a = 0, b = 0; bool ramp = false; };
static WwKnob ww_knob[12];

struct AdcChannelConfig { Pin pin{0, 0}; void InitSingle(Pin p) { pin = p; } };

class AdcHandle {
  size_t n = 0;
public:
  void Init(AdcChannelConfig *, size_t count) { n = count; }
  void Start() {}
  void Stop() {}
  float GetFloat(uint8_t ch) const {
    if (ch >= 12) return 0;
    const WwKnob &k = ww_knob[ch];
    float v = k.ramp ? k.a + (k.b - k.a) * (float)(ww_now_s / WW_SECONDS) : k.value;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  uint16_t Get(uint8_t ch) const { return (uint16_t)(GetFloat(ch) * 65535); }
};

static void ww_daisy_play(double seconds);          /* loop mode: let the audio run for a while */
static long ww_calls_mtof = 0;                      /* how often the costly maths ran (the bench shows it) */

class System {
public:
  static void Delay(uint32_t ms) { ww_daisy_play(ms / 1000.0); }
  static uint32_t GetNow() { return (uint32_t)(ww_now_s * 1000); }
  static uint32_t GetUs() { return (uint32_t)(ww_now_s * 1e6); }
};

/* the two 12-bit DAC pins (D23 and D22 on the Seed): 0..4095 comes out as 0..3.3 V */
class DacHandle {
public:
  enum class Result { OK, ERR };
  enum class Channel { ONE, TWO, BOTH };
  enum class Mode { POLLING, DMA };
  enum class BitDepth { BITS_8, BITS_12 };
  enum class BufferState { ENABLED, DISABLED };
  struct Config { uint32_t target_samplerate = 48000; Channel chn = Channel::BOTH; Mode mode = Mode::POLLING; BitDepth bitdepth = BitDepth::BITS_12; BufferState buff_state = BufferState::ENABLED; };
  Result Init(const Config &c) { cfg = c; ready = true; return Result::OK; }
  Result WriteValue(Channel chn, uint16_t val) {
    if (!ready) { if (!warned) { warned = true; fprintf(stderr, "note: hw.dac.WriteValue before hw.dac.Init(config): the DAC pins stay at 0 V\n"); } return Result::ERR; }
    uint16_t top = cfg.bitdepth == BitDepth::BITS_12 ? 4095 : 255;
    if (val > top) val = top;
    for (int c = 0; c < 2; c++) if (chn == Channel::BOTH || (int)chn == c) {
      if (writes++ < 2000) fprintf(stderr, "@@ dac %.3f %d %u %.4f\n", ww_now_s * 1000, c + 1, val, val * 3.3 / top);
    }
    return Result::OK;
  }
private:
  Config cfg; bool ready = false, warned = false; long writes = 0;
};

/* how much of each block's time the callback uses: OnBlockStart() first thing in the callback, OnBlockEnd() last */
class CpuLoadMeter {
  double period = 0.001, avg = 0, mn = 1e9, mx = 0, began = 0; long starts = 0, ends = 0;
  static double now() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec * 1e-9; }
public:
  void Init(float sampleRateInHz, int blockSizeInSamples, float smoothingFilterCutoffHz = 1.0f) { (void)smoothingFilterCutoffHz; period = blockSizeInSamples / (double)sampleRateInHz; Reset(); }
  void Reset() { avg = 0; mn = 1e9; mx = 0; starts = ends = 0; }
  void OnBlockStart() { began = now(); starts++; }
  void OnBlockEnd() {
    double load = (now() - began) / period;
    ends++;
    avg += (load - avg) / (ends < 200 ? ends : 200);
    if (load < mn) mn = load;
    if (load > mx) mx = load;
    if (ends == starts) fprintf(stderr, "%s", "");
  }
  float GetAvgCpuLoad() const { return (float)avg; }
  float GetMinCpuLoad() const { return (float)(mn > 1e8 ? 0 : mn); }
  float GetMaxCpuLoad() const { return (float)mx; }
  long ww_starts() const { return starts; }
  long ww_ends() const { return ends; }
  ~CpuLoadMeter() {}
};
static long ww_meter_starts = 0, ww_meter_ends = 0;

static void ww_dput16(FILE *f, unsigned v) { fputc(v & 255, f); fputc((v >> 8) & 255, f); }
static void ww_dput32(FILE *f, unsigned long v) { ww_dput16(f, (unsigned)(v & 65535)); ww_dput16(f, (unsigned)(v >> 16)); }

class DaisySeed {
  size_t block = 48;
  float rate = 48000;
  bool boosted = false;
  bool logging = false;
public:
  AdcHandle adc;
  DacHandle dac;                 /* the two 12-bit DAC pins */
  void Init(bool boost = false) {
    boosted = boost;
    char line[256];
    while (fgets(line, sizeof line, stdin)) {
      int ch; float a, b; char w[16];
      if (sscanf(line, "K%d %15s", &ch, w) == 2 && ch >= 0 && ch < 12) {
        if (!strcmp(w, "ramp") && sscanf(line, "K%*d %*s %f %f", &a, &b) == 2) { ww_knob[ch].ramp = true; ww_knob[ch].a = a; ww_knob[ch].b = b; }
        else ww_knob[ch].value = (float)atof(w);
      }
    }
    fprintf(stderr, "@@ daisy init %d\n", boost ? 480 : 400);
  }
  void Configure() {}
  void SetAudioBlockSize(size_t n) { block = n < 1 ? 1 : n > 256 ? 256 : n; }
  size_t AudioBlockSize() { return block; }
  void SetAudioSampleRate(SaiHandle::Config::SampleRate r) {
    switch (r) {
      case SaiHandle::Config::SampleRate::SAI_8KHZ: rate = 8000; break;
      case SaiHandle::Config::SampleRate::SAI_16KHZ: rate = 16000; break;
      case SaiHandle::Config::SampleRate::SAI_32KHZ: rate = 32000; break;
      case SaiHandle::Config::SampleRate::SAI_96KHZ: rate = 96000; break;
      default: rate = 48000;
    }
  }
  float AudioSampleRate() { return rate; }
  float AudioCallbackRate() { return rate / block; }
  void SetLed(bool on) { fprintf(stderr, "@@ led %.3f %d\n", ww_now_s * 1000, on ? 1 : 0); }
  void StartLog(bool wait = false) { (void)wait; logging = true; }
  static void PrintLine(const char *f, ...) { va_list a; va_start(a, f); vprintf(f, a); va_end(a); printf("\n"); }
  static void Print(const char *f, ...) { va_list a; va_start(a, f); vprintf(f, a); va_end(a); }
  void StopAudio() {}
  void StartAudio(AudioHandle::AudioCallback cb) {
    long frames = (long)(WW_SECONDS * rate);
    float *inL = (float *)calloc(block, sizeof(float)), *inR = (float *)calloc(block, sizeof(float));
    float *outL = (float *)calloc(block, sizeof(float)), *outR = (float *)calloc(block, sizeof(float));
    const float *ins[2] = {inL, inR};
    float *outs[2] = {outL, outR};
    int16_t *pcm = (int16_t *)malloc((size_t)frames * 4 + 4);
    size_t npcm = 0;
    long blocks = 0, clipped = 0, bad = 0;
    for (long at = 0; at + (long)block <= frames; at += (long)block) {
      memset(outL, 0, block * sizeof(float)); memset(outR, 0, block * sizeof(float));
      cb(ins, outs, block);
      blocks++;
      for (size_t i = 0; i < block; i++) for (int c = 0; c < 2; c++) {
        float x = outs[c][i];
        if (x != x) { x = 0; bad++; }
        if (x > 1 || x < -1) { clipped++; x = x > 1 ? 1 : -1; }
        pcm[npcm++] = (int16_t)(x * 32767);
      }
      ww_now_s += block / rate;
    }
    FILE *f = fopen("out.wav", "wb");
    if (f) {
      long n = (long)npcm / 2; unsigned r = (unsigned)rate;
      fwrite("RIFF", 1, 4, f); ww_dput32(f, 36 + (unsigned long)n * 4); fwrite("WAVEfmt ", 1, 8, f);
      ww_dput32(f, 16); ww_dput16(f, 1); ww_dput16(f, 2); ww_dput32(f, r); ww_dput32(f, r * 4); ww_dput16(f, 4); ww_dput16(f, 16);
      fwrite("data", 1, 4, f); ww_dput32(f, (unsigned long)n * 4); fwrite(pcm, 2, npcm, f);
      fclose(f);
    }
    fflush(stdout);
    fprintf(stderr, "@@ daisy audio %d %ld %d %ld %ld\n", (int)block, blocks, (int)rate, clipped, bad);
    if (clipped) fprintf(stderr, "%ld samples were louder than 1 and got clipped\n", clipped);
    exit(0);
  }
};

} // namespace daisy
#endif
