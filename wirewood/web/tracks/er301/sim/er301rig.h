// The test rig for one ER-301 object on the Mac: it plays a test sound into the object's input,
// 128 samples (one frame) at a time, exactly as the ER-301's audio thread calls process(), and
// writes what comes out of its outlet to a WAV file for Wirewood to draw and play.
//
// Wirewood writes the parts that depend on your object before including this file:
//   RIG_CLASS                    your class
//   static RIG_CLASS *rig_new()  how to make one
//   static void rig_setup(RIG_CLASS *o)        parameters, options, a sample buffer...
//   static void rig_frame(RIG_CLASS *o, long t) changes on the way (t = the frame's first sample)
//   static float rig_in(int k, long t)          what goes into input k (0 = the sound)
//   static const char *rig_inputs[]             the inputs fed, by name (null-terminated)
//   static const char *rig_output               the outlet that is heard
//   static void rig_draw(RIG_CLASS *o, od::FrameBuffer &fb, long t)  (with RIG_DRAW) the display
#pragma once
#define USE_RENDER
#include "wirewood.h"
#include <math.h>
#include <new>

// RIG_DIRTY: every byte the object is given starts as 0x7f instead of zero, the way memory looks
// on a module that has been loading and removing units all evening (a float reads 3.4e38, an int
// two thousand million). Anything the constructor doesn't set shows at once.
#ifdef RIG_DIRTY
void *operator new(size_t n) { void *p = malloc(n ? n : 1); memset(p, 0x7f, n); return p; }
void *operator new[](size_t n) { void *p = malloc(n ? n : 1); memset(p, 0x7f, n); return p; }
void operator delete(void *p) noexcept { free(p); }
void operator delete[](void *p) noexcept { free(p); }
#endif

// ---- test sounds (all from integer arithmetic and a little sine table: the same every run)
static unsigned rig_seed = 22222;
static float rig_noise(void) { rig_seed = rig_seed * 1664525u + 1013904223u; return (float)((rig_seed >> 9) & 0xffff) / 32768.0f - 1.0f; }
static float rig_sine(float hz, long t) { return sinf(2 * 3.14159265f * hz * (float)t / 48000.0f); }
// a plucked note twice a second (220 Hz, falling away), at 0.5 = 5 V, like a real Eurorack level
static float rig_pluck(long t) { float env = expf(-(float)(t % 24000) / 6000.0f); return 0.5f * env * rig_sine(220, t); }
// one short blip at the start, then silence (echoes are easy to see)
static float rig_blip(long t) { return t < 2400 ? 0.5f * rig_sine(440, t) * (1 - t / 2400.0f) : 0; }
static float rig_saw(long t) { float p = (float)(t % 436) / 436.0f; return 0.5f * (2 * p - 1); }
static float rig_drums(long t)
{
  long beat = t % 12000, bar = (t / 12000) % 4;
  float kick = beat < 6000 ? expf(-beat / 900.0f) * sinf(2 * 3.14159265f * (55.0f + 90.0f * expf(-beat / 500.0f)) * beat / 48000.0f) : 0;
  float hat = (bar % 2 == 1 && beat < 3000) ? 0.3f * rig_noise() * expf(-beat / 400.0f) : 0;
  return 0.5f * (kick + hat);
}
// a gate: high (0.5) for `width` seconds every `every` seconds
static float rig_pulse(long t, float every, float width) { long p = (long)(every * 48000); return (t % p) < (long)(width * 48000) ? 0.5f : 0.0f; }
// one sample high (0.5) every `period` samples: what a Comparator in trigger mode hands an inlet
static float rig_tick(long t, long period, long offset) { return (t >= offset && (t - offset) % period == 0) ? 0.5f : 0.0f; }
// one of n values, each for an equal share of the run
static float rig_stairs(long t, const float *v, int n) { long k = t * n / (long)(WW_SECONDS * SR); return v[k < 0 ? 0 : (k >= n ? n - 1 : k)]; }

#include <od/graphics/FrameBuffer.h>
static od::FrameBuffer rig_fb;
static void rig_dump(int k)
{
  printf("FB %d\n", k);
  for (int y = 63; y >= 0; y--)
  {
    char row[257];
    for (int x = 0; x < 128; x++) row[x] = "0123456789abcdef"[rig_fb.px[y][x] & 15];
    row[128] = 0;
    printf("%s\n", row);
  }
}

