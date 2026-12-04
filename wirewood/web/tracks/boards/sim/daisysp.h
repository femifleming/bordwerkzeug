/* daisysp.h: a few of DaisySP's building blocks (Wirewood's boards module), with the same names and
 * the same way of working: Init(samplerate) once, set things, then Process() once per sample.
 * The real DaisySP has dozens more (reverbs, drums, physical models...): github.com/electro-smith/DaisySP */
#ifndef WW_DAISYSP_H
#define WW_DAISYSP_H
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstddef>

namespace daisysp {

#ifndef PI_F
#define PI_F 3.1415927410125732421875f
#define TWOPI_F (2.0f * PI_F)
#endif

inline float mtof(float m) { return powf(2.0f, (m - 69.0f) / 12.0f) * 440.0f; }
inline float fclamp(float x, float lo, float hi) { return x < lo ? lo : x > hi ? hi : x; }
inline void fonepole(float &out, float in, float coeff) { out += coeff * (in - out); }

class Oscillator {
  float sr_ = 48000, freq_ = 100, amp_ = 0.5f, phase_ = 0, pw_ = 0.5f; uint8_t wave_ = WAVE_SIN; bool eoc_ = false;
public:
  enum { WAVE_SIN, WAVE_TRI, WAVE_SAW, WAVE_RAMP, WAVE_SQUARE, WAVE_POLYBLEP_TRI, WAVE_POLYBLEP_SAW, WAVE_POLYBLEP_SQUARE, WAVE_LAST };
  void Init(float sr) { sr_ = sr; freq_ = 100; amp_ = 0.5f; phase_ = 0; wave_ = WAVE_SIN; }
  void SetFreq(float f) { freq_ = f; }
  void SetAmp(float a) { amp_ = a; }
  void SetWaveform(uint8_t w) { wave_ = w < WAVE_LAST ? w : WAVE_SIN; }
  void SetPw(float pw) { pw_ = fclamp(pw, 0, 1); }
  void Reset(float p = 0) { phase_ = p; }
  void PhaseAdd(float p) { phase_ += p; phase_ -= floorf(phase_); }
  bool IsEOC() { return eoc_; }
  float Process() {
    float p = phase_, out;
    switch (wave_) {
      case WAVE_TRI: case WAVE_POLYBLEP_TRI: out = p < 0.5f ? 4 * p - 1 : 3 - 4 * p; break;
      case WAVE_SAW: case WAVE_POLYBLEP_SAW: out = 1 - 2 * p; break;
      case WAVE_RAMP: out = 2 * p - 1; break;
      case WAVE_SQUARE: case WAVE_POLYBLEP_SQUARE: out = p < pw_ ? 1 : -1; break;
      default: out = sinf(p * TWOPI_F);
    }
    phase_ += freq_ / sr_;
    eoc_ = phase_ >= 1;
    phase_ -= floorf(phase_);
    return out * amp_;
  }
};

class Svf {            /* a state-variable filter: one input, five outputs at once */
  float sr_ = 48000, fc_ = 1000, res_ = 0, drive_ = 0, low_ = 0, band_ = 0, high_ = 0, notch_ = 0, ic1_ = 0, ic2_ = 0;
public:
  void Init(float sr) { sr_ = sr; low_ = band_ = high_ = notch_ = ic1_ = ic2_ = 0; }
  void SetFreq(float f) { fc_ = fclamp(f, 10, sr_ / 3); }
  void SetRes(float r) { res_ = fclamp(r, 0, 1); }
  void SetDrive(float d) { drive_ = d; }
  void Process(float in) {
    float g = tanf(PI_F * fc_ / sr_), k = 2.0f - 1.96f * res_;
    float a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    in = in * (1 + drive_);
    float v3 = in - ic2_, v1 = a1 * ic1_ + a2 * v3, v2 = ic2_ + a2 * ic1_ + a3 * v3;
    ic1_ = 2 * v1 - ic1_; ic2_ = 2 * v2 - ic2_;
    low_ = v2; band_ = v1; high_ = in - k * v1 - v2; notch_ = low_ + high_;
  }
  float Low() { return low_; }
  float High() { return high_; }
  float Band() { return band_; }
  float Notch() { return notch_; }
  float Peak() { return low_ - high_; }
};

enum { ADENV_SEG_IDLE, ADENV_SEG_ATTACK, ADENV_SEG_DECAY, ADENV_SEG_LAST };
class AdEnv {          /* attack then decay, started by Trigger() */
  float sr_ = 48000, att_ = 0.01f, dec_ = 0.5f, min_ = 0, max_ = 1, x_ = 0; uint8_t seg_ = ADENV_SEG_IDLE;
public:
  void Init(float sr) { sr_ = sr; seg_ = ADENV_SEG_IDLE; x_ = 0; }
  void SetTime(uint8_t seg, float t) { if (seg == ADENV_SEG_ATTACK) att_ = t; else if (seg == ADENV_SEG_DECAY) dec_ = t; }
  void SetCurve(float) {}
  void SetMin(float m) { min_ = m; }
  void SetMax(float m) { max_ = m; }
  void Trigger() { seg_ = ADENV_SEG_ATTACK; }
  uint8_t GetCurrentSegment() { return seg_; }
  bool IsRunning() const { return seg_ != ADENV_SEG_IDLE; }
  float GetValue() const { return min_ + x_ * (max_ - min_); }
  float Process() {
    if (seg_ == ADENV_SEG_ATTACK) { x_ += 1 / (att_ * sr_ + 1); if (x_ >= 1) { x_ = 1; seg_ = ADENV_SEG_DECAY; } }
    else if (seg_ == ADENV_SEG_DECAY) { x_ *= expf(-6.9f / (dec_ * sr_ + 1)); if (x_ < 0.001f) { x_ = 0; seg_ = ADENV_SEG_IDLE; } }
    return GetValue();
  }
};

class Adsr {           /* attack, decay, sustain while the gate is held, release */
  float sr_ = 48000, a_ = 0.01f, d_ = 0.1f, s_ = 0.7f, r_ = 0.3f, x_ = 0; int seg_ = 0; bool was_ = false;
public:
  void Init(float sr, int = 1) { sr_ = sr; x_ = 0; seg_ = 0; }
  void SetAttackTime(float t) { a_ = t; }
  void SetDecayTime(float t) { d_ = t; }
  void SetSustainLevel(float l) { s_ = fclamp(l, 0, 1); }
  void SetReleaseTime(float t) { r_ = t; }
  bool IsRunning() const { return x_ > 0.0001f || seg_; }
  float Process(bool gate) {
    if (gate && !was_) seg_ = 1;
    if (!gate) seg_ = 0;
    was_ = gate;
    if (seg_ == 1) { x_ += 1 / (a_ * sr_ + 1); if (x_ >= 1) { x_ = 1; seg_ = 2; } }
    else if (seg_ == 2) x_ = s_ + (x_ - s_) * expf(-6.9f / (d_ * sr_ + 1));
    else x_ *= expf(-6.9f / (r_ * sr_ + 1));
    return x_;
  }
};

class Metro {          /* a clock: Process() gives 1 on each tick, 0 otherwise */
  float freq_ = 1, sr_ = 48000, phase_ = 0;
public:
  void Init(float freq, float sr) { freq_ = freq; sr_ = sr; phase_ = 0; }
  void SetFreq(float f) { freq_ = f; }
  float GetFreq() { return freq_; }
  void Reset() { phase_ = 0; }
  uint8_t Process() { phase_ += freq_ / sr_; if (phase_ >= 1) { phase_ -= 1; return 1; } return 0; }
};

class WhiteNoise {
  float amp_ = 1; uint32_t seed_ = 1;
public:
  void Init() { amp_ = 1; seed_ = 1; }
  void SetAmp(float a) { amp_ = a; }
  void SetSeed(int32_t s) { seed_ = (uint32_t)s; }
  float Process() { seed_ = seed_ * 1664525u + 1013904223u; return ((int32_t)seed_ / 2147483648.0f) * amp_; }
};

template <typename T, size_t max_size>
class DelayLine {      /* remembers the last max_size samples */
  T line_[max_size]; size_t write_ = 0; float delay_ = 1;
public:
  void Init() { Reset(); }
  void Reset() { for (size_t i = 0; i < max_size; i++) line_[i] = T(0); write_ = 0; delay_ = 1; }
  void SetDelay(size_t d) { delay_ = (float)(d < max_size ? d : max_size - 1); }
  void SetDelay(float d) { delay_ = d < 1 ? 1 : d > max_size - 2 ? (float)(max_size - 2) : d; }
  void Write(const T x) { line_[write_] = x; write_ = (write_ - 1 + max_size) % max_size; }
  T Read() const { return Read(delay_); }
  T Read(float d) const {
    size_t i = (size_t)d; float f = d - (float)i;
    T a = line_[(write_ + i) % max_size], b = line_[(write_ + i + 1) % max_size];
    return a + (b - a) * f;
  }
};

} // namespace daisysp
#endif
