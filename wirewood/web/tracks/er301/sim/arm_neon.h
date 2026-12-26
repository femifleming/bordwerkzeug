// arm_neon.h for the rig. On an ARM computer this is the compiler's own header. On an Intel or AMD computer it stands in
// for it: the same names and the same arithmetic, in plain C++, so the NEON lessons run there too.
// shortcut: only the float functions the lessons need and their neighbours; add a line when a lesson wants another.
#pragma once
#if (defined(__ARM_NEON) || defined(__ARM_NEON__)) && !defined(WW_HOST_NEON)
#include_next <arm_neon.h>
#else
#include <cmath>
#include <cstdint>
#include <cstring>
typedef float float32_t;
typedef float float32x4_t __attribute__((vector_size(16)));
typedef float float32x2_t __attribute__((vector_size(8)));
typedef uint32_t uint32x4_t __attribute__((vector_size(16)));
#define WW_N static inline
WW_N float32x4_t vld1q_f32(const float *p) { float32x4_t v; std::memcpy(&v, p, 16); return v; }
WW_N float32x2_t vld1_f32(const float *p) { float32x2_t v; std::memcpy(&v, p, 8); return v; }
WW_N void vst1q_f32(float *p, float32x4_t v) { std::memcpy(p, &v, 16); }
WW_N void vst1_f32(float *p, float32x2_t v) { std::memcpy(p, &v, 8); }
WW_N float32x4_t vdupq_n_f32(float x) { return float32x4_t{x, x, x, x}; }
WW_N float32x2_t vdup_n_f32(float x) { return float32x2_t{x, x}; }
WW_N uint32x4_t vdupq_n_u32(uint32_t x) { return uint32x4_t{x, x, x, x}; }
#define vgetq_lane_f32(v, k) ((v)[k])
#define vget_lane_f32(v, k) ((v)[k])
#define vst1_lane_f32(p, v, k) ((void)(*(p) = (v)[k]))
#define vst1q_lane_f32(p, v, k) ((void)(*(p) = (v)[k]))
WW_N float32x2_t vget_low_f32(float32x4_t v) { return float32x2_t{v[0], v[1]}; }
WW_N float32x2_t vget_high_f32(float32x4_t v) { return float32x2_t{v[2], v[3]}; }
WW_N float32x4_t vcombine_f32(float32x2_t a, float32x2_t b) { return float32x4_t{a[0], a[1], b[0], b[1]}; }
WW_N float32x4_t vaddq_f32(float32x4_t a, float32x4_t b) { return a + b; }
WW_N float32x4_t vsubq_f32(float32x4_t a, float32x4_t b) { return a - b; }
WW_N float32x4_t vmulq_f32(float32x4_t a, float32x4_t b) { return a * b; }
WW_N float32x4_t vmulq_n_f32(float32x4_t a, float b) { return a * vdupq_n_f32(b); }
WW_N float32x4_t vmlaq_f32(float32x4_t a, float32x4_t b, float32x4_t c) { return a + b * c; }
WW_N float32x4_t vmlsq_f32(float32x4_t a, float32x4_t b, float32x4_t c) { return a - b * c; }
WW_N float32x4_t vnegq_f32(float32x4_t a) { return -a; }
WW_N float32x2_t vadd_f32(float32x2_t a, float32x2_t b) { return a + b; }
WW_N float32x2_t vsub_f32(float32x2_t a, float32x2_t b) { return a - b; }
WW_N float32x2_t vmul_f32(float32x2_t a, float32x2_t b) { return a * b; }
WW_N float32x2_t vpadd_f32(float32x2_t a, float32x2_t b) { return float32x2_t{a[0] + a[1], b[0] + b[1]}; }
WW_N float ww_max(float a, float b) { return a != a || b != b ? NAN : a > b ? a : b; }
WW_N float ww_min(float a, float b) { return a != a || b != b ? NAN : a < b ? a : b; }
WW_N float32x2_t vpmax_f32(float32x2_t a, float32x2_t b) { return float32x2_t{ww_max(a[0], a[1]), ww_max(b[0], b[1])}; }
WW_N float32x2_t vpmin_f32(float32x2_t a, float32x2_t b) { return float32x2_t{ww_min(a[0], a[1]), ww_min(b[0], b[1])}; }
WW_N float32x2_t vmax_f32(float32x2_t a, float32x2_t b) { return float32x2_t{ww_max(a[0], b[0]), ww_max(a[1], b[1])}; }
WW_N float32x4_t vmaxq_f32(float32x4_t a, float32x4_t b) { for (int k = 0; k < 4; k++) a[k] = ww_max(a[k], b[k]); return a; }
WW_N float32x4_t vminq_f32(float32x4_t a, float32x4_t b) { for (int k = 0; k < 4; k++) a[k] = ww_min(a[k], b[k]); return a; }
WW_N float32x4_t vabsq_f32(float32x4_t a) { for (int k = 0; k < 4; k++) a[k] = std::fabs(a[k]); return a; }
WW_N uint32x4_t vcgeq_f32(float32x4_t a, float32x4_t b) { return (uint32x4_t)(a >= b); }
WW_N uint32x4_t vcgtq_f32(float32x4_t a, float32x4_t b) { return (uint32x4_t)(a > b); }
WW_N uint32x4_t vcleq_f32(float32x4_t a, float32x4_t b) { return (uint32x4_t)(a <= b); }
WW_N uint32x4_t vcltq_f32(float32x4_t a, float32x4_t b) { return (uint32x4_t)(a < b); }
WW_N uint32x4_t vandq_u32(uint32x4_t a, uint32x4_t b) { return a & b; }
WW_N uint32x4_t vorrq_u32(uint32x4_t a, uint32x4_t b) { return a | b; }
WW_N float32x4_t vreinterpretq_f32_u32(uint32x4_t a) { return (float32x4_t)a; }
WW_N uint32x4_t vreinterpretq_u32_f32(float32x4_t a) { return (uint32x4_t)a; }
WW_N float32x4_t vbslq_f32(uint32x4_t m, float32x4_t a, float32x4_t b) { return (float32x4_t)((m & (uint32x4_t)a) | (~m & (uint32x4_t)b)); }
// the processor's rough guess at 1 / x: right to about 8 bits, as ARM's manual defines it
WW_N float ww_recpe(float x) {
  if (x != x) return NAN;
  if (x == 0) return std::copysign(INFINITY, x);
  if (std::isinf(x)) return std::copysign(0.0f, x);
  int e;
  int q = (int)(std::frexp(std::fabs(x), &e) * 512);
  int s = (int)(256 * 512 / (q + 0.5) + 0.5);
  return std::copysign((float)std::ldexp(s / 256.0, -e), x);
}
WW_N float32x4_t vrecpeq_f32(float32x4_t a) { for (int k = 0; k < 4; k++) a[k] = ww_recpe(a[k]); return a; }
WW_N float32x4_t vrecpsq_f32(float32x4_t a, float32x4_t b) { for (int k = 0; k < 4; k++) a[k] = std::fma(-a[k], b[k], 2.0f); return a; }
#undef WW_N
#endif
