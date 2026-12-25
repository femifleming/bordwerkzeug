// lab.h: the measuring bench for the craft lessons. Each lab::something<YourStruct>() runs your
// code the way a host would, measures what came out, prints it, and returns 0 for main.
// Nothing here is magic: a sine in, an RMS out, an FFT, a counter. Read any of it.
//
//   threads     realtime_check  race_check  fifo_check        (+ lab::atomic, a std::atomic the lab can watch)
//   smoothing   zipper  smoother  ramp  automation  smoother_bugs
//   filters     response  meter_check  modulation  denormals  any_rate  notch
//   aliasing    fold_check  aliasing  latency  limiter          (+ lab::Halfband, a ready half-band filter)
//   voices      voices  stealing  test_the_test
#pragma once

#include "report.h"
#include <atomic>
#include <thread>
#include <complex>
#include <algorithm>
#include <cstring>
#include <string>

#ifndef PI
#define PI 3.14159265358979f
#endif

namespace lab {

// ------------------------------------------------------------------ small tools

/* the same "random" numbers every run, so a measurement never changes by itself */
struct Rand {
    uint32_t s;
    explicit Rand(uint32_t seed = 1) : s(seed) {}
    float next() { s = s * 1664525u + 1013904223u; return (float) (s >> 8) / 8388608.0f - 1.0f; }      // -1 .. 1
};

inline float peak_of(const std::vector<float> &v, size_t from = 0, size_t to = (size_t) -1)
{
    float m = 0;
    for (size_t i = from; i < v.size() && i < to; i++) { float a = std::fabs(v[i]); if (!(a <= m)) m = a; }      // (a NaN ends up as the peak)
    return m;
}
inline float jump_of(const std::vector<float> &v, size_t from = 0, size_t to = (size_t) -1)
{
    float m = 0;
    for (size_t i = from + 1; i < v.size() && i < to; i++) m = std::max(m, std::fabs(v[i] - v[i - 1]));
    return m;
}
inline double rms_of(const std::vector<float> &v, size_t from, size_t to)
{
    double s = 0; to = std::min(to, v.size());
    for (size_t i = from; i < to; i++) s += (double) v[i] * v[i];
    return to > from ? std::sqrt(s / (to - from)) : 0;
}
inline bool all_finite(const std::vector<float> &v) { for (float x : v) if (!std::isfinite(x)) return false; return true; }
inline double biggest_difference(const std::vector<float> &a, const std::vector<float> &b)
{
    double m = 0;
    for (size_t i = 0; i < a.size() && i < b.size(); i++) { double d = std::fabs((double) a[i] - b[i]); if (!(d <= m)) m = d; }
    return a.size() == b.size() ? m : 1e9;
}
/* how strong one frequency is in a stretch of sound (1 for a sine of amplitude 1). The stretch is
   faded in and out first (a Hann window), so that a neighbouring note doesn't leak into the answer. */
inline double tone(const std::vector<float> &v, double hz, double sr, size_t from, size_t to)
{
    double re = 0, im = 0, sum = 0; to = std::min(to, v.size());
    if (to <= from + 1) return 0;
    for (size_t i = from; i < to; i++) {
        double win = 0.5 - 0.5 * std::cos(2 * 3.14159265358979 * (i - from) / (double) (to - from - 1));
        double w = 2 * 3.14159265358979 * hz * i / sr;
        re += win * v[i] * std::cos(w); im += win * v[i] * std::sin(w); sum += win;
    }
    return 2 * std::sqrt(re * re + im * im) / sum;
}
inline double key_hz(int key) { return 440.0 * std::pow(2.0, (key - 69) / 12.0); }

/* the fast Fourier transform: n must be a power of two */
inline void fft(std::vector<std::complex<double>> &a)
{
    const size_t n = a.size();
    for (size_t i = 1, j = 0; i < n; i++) {
        size_t bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) std::swap(a[i], a[j]);
    }
    for (size_t len = 2; len <= n; len <<= 1) {
        const double ang = -2 * 3.14159265358979 / (double) len;
        const std::complex<double> wl(std::cos(ang), std::sin(ang));
        for (size_t i = 0; i < n; i += len) {
            std::complex<double> w(1);
            for (size_t j = 0; j < len / 2; j++) {
                const std::complex<double> u = a[i + j], v = a[i + j + len / 2] * w;
                a[i + j] = u + v; a[i + j + len / 2] = u - v; w *= wl;
            }
        }
    }
}

/* the gain in dB of anything with tick(x), measured the exact way: hit it with one tiny click,
   record what rings out (its impulse response), and ask how much of each frequency is in that */
template <class F> std::vector<float> impulse_of(F &f, int n = 16384, float size = 1.0f)
{
    std::vector<float> h((size_t) n);
    for (int i = 0; i < n; i++) h[(size_t) i] = f.tick(i == 0 ? size : 0.0f) / size;
    return h;
}
inline double gain_db(const std::vector<float> &h, double hz, double sr)
{
    double re = 0, im = 0;
    for (size_t i = 0; i < h.size(); i++) { double w = 2 * 3.14159265358979 * hz * i / sr; re += h[i] * std::cos(w); im -= h[i] * std::sin(w); }
    return ww::to_db(std::sqrt(re * re + im * im));
}

// ------------------------------------------------------------------ threads: allocation on the audio thread

/* T: activate(double sr, uint32_t max_frames), process(const float *in, float *out, uint32_t n).
   The plug-in is an echo: out = in + half of what went in a quarter second ago. */
template <class T> int realtime_check()
{
    T t;
    const double sr = 48000; const uint32_t max_frames = 512;
    t.activate(sr, max_frames);
    const size_t total = 48000;
    std::vector<float> in(total), out(total, 0.0f);
    for (size_t i = 0; i < total; i++) { size_t k = i % 9000; in[i] = k < 1500 ? 0.6f * std::sin(2 * PI * 330.0f * k / 48000.0f) * (1 - k / 1500.0f) : 0; }
    const uint32_t sizes[6] = { 512, 64, 300, 512, 1, 257 };
    long blocks = 0;
    {
        ww::AudioThread audio;
        size_t pos = 0;
        for (int b = 0; pos < total; b++) {
            uint32_t n = (uint32_t) std::min<size_t>(sizes[b % 6], total - pos);
            t.process(in.data() + pos, out.data() + pos, n);
            pos += n; blocks++;
        }
    }
    double err = 0;
    for (size_t i = 0; i < total; i++) err = std::max(err, (double) std::fabs(out[i] - (in[i] + (i >= 12000 ? 0.5f * in[i - 12000] : 0.0f))));
    long n = ww::audio_allocs();
    std::printf("lab: %ld blocks of 1 to 512 frames on the audio thread\n", blocks);
    std::printf("lab: allocations made in there: %ld%s\n", n, n ? "  <- each one may wait on the memory allocator's lock" : "  (none: good)");
    std::printf("lab: the echo %s\n", err < 1e-5 ? "still sounds right" : "no longer sounds right: keep out = in + 0.5 x the sound from 12000 samples ago");
    ww::num("audio_allocs", (double) n); ww::num("sound_error", err); ww::num("blocks", (double) blocks);
    ww::wav(out);
    return 0;
}

// ------------------------------------------------------------------ threads: a std::atomic the lab can watch

inline void (*&spy())() { static void (*f)() = nullptr; return f; }
inline long &stores() { static long n = 0; return n; }

/* std::atomic<T>, plus this: right after every store the lab may run the audio thread, which is
   exactly what an operating system is allowed to do to you */
template <class T> struct atomic {
    std::atomic<T> value;
    atomic() : value(T()) {}
    atomic(T v) : value(v) {}
    void store(T v) { value.store(v); stores()++; if (spy()) spy()(); }
    T load() const { return value.load(); }
    T operator=(T v) { store(v); return v; }
    operator T() const { return load(); }
};

struct RaceState { void *obj = nullptr; void (*run)(void *) = nullptr; int torn = 0, blocks = 0; float worst = 1; };
inline RaceState &race() { static RaceState r; return r; }

/* T: set_pan(float pan) [main-thread], process(const float *in, float *outL, float *outR, uint32_t n) [audio-thread] */
template <class T> int race_check()
{
    T t;
    RaceState &r = race();
    r.obj = &t;
    r.run = [](void *o) {
        float in[32], l[32], rr[32];
        for (int i = 0; i < 32; i++) in[i] = 1.0f;
        ((T *) o)->process(in, l, rr, 32);
        RaceState &s = race();
        s.blocks++;
        for (int i = 0; i < 32; i++) {
            float power = l[i] * l[i] + rr[i] * rr[i];
            if (std::fabs(power - 1.0f) > 0.02f) { s.torn++; if (std::fabs(power - 1.0f) > std::fabs(s.worst - 1.0f)) s.worst = power; break; }
        }
    };
    t.set_pan(0.5f);
    stores() = 0; r.torn = 0; r.blocks = 0; r.worst = 1;
    spy() = []() { race().run(race().obj); };                      // from now on: the audio thread cuts in after every store
    const float pans[8] = { 0.0f, 1.0f, 0.0f, 1.0f, 0.25f, 0.9f, 0.1f, 0.5f };
    bool pan_ok = true;
    for (float pan : pans) {
        t.set_pan(pan);
        float in[4] = { 1, 1, 1, 1 }, l[4], rr[4];
        void (*keep)() = spy(); spy() = nullptr;
        t.process(in, l, rr, 4);
        spy() = keep;
        if (std::fabs(l[3] - std::cos(pan * PI / 2)) > 1e-3f || std::fabs(rr[3] - std::sin(pan * PI / 2)) > 1e-3f) pan_ok = false;
    }
    spy() = nullptr;
    std::printf("lab: the knob moved 8 times. After each store the audio thread ran one block.\n");
    std::printf("lab: stores seen: %ld, audio blocks squeezed in between: %d\n", stores(), r.blocks);
    if (stores() == 0) std::printf("lab: nothing went through lab::atomic, so I could not watch: share the gains through one\n");
    else if (r.torn) std::printf("lab: blocks where left and right did not belong together: %d (worst: power %.2f instead of 1.00%s)\n", r.torn, r.worst,
        r.worst < 0.5f ? ", a dropout" : r.worst > 1.5f ? ", a +3 dB bump" : "");
    else std::printf("lab: every block saw a pair that belongs together: power 1.00 each time\n");
    if (!pan_ok) std::printf("lab: but the pan itself is off: left should be cos(pan x pi/2), right sin(pan x pi/2)\n");
    ww::num("torn", r.torn); ww::num("stores", (double) stores()); ww::num("pan_ok", pan_ok ? 1 : 0); ww::num("worst_power", r.worst);
    return 0;
}

// ------------------------------------------------------------------ threads: the queue between two threads

/* F: bool push(const int &), bool pop(int &). One thread pushes, one other thread pops. */
template <class F> int fifo_check()
{
    bool basic = true; std::string why;
    int capacity = 0;
    {
        F f; int v = -1;
        if (f.pop(v)) { basic = false; why = "pop on an empty queue should say false"; }
        while (capacity < 100000 && f.push(capacity)) capacity++;
        if (basic && (capacity < 2 || capacity >= 100000)) { basic = false; why = capacity < 2 ? "push never says true" : "push never says false: a full queue must refuse"; }
        for (int i = 0; basic && i < capacity; i++) if (!f.pop(v) || v != i) { basic = false; why = "what was pushed first must pop first"; }
        if (basic && f.pop(v)) { basic = false; why = "after popping everything, pop should say false"; }
        for (int round = 0; basic && round < 1000; round++) {          // round and round the ring
            for (int k = 0; k < 3; k++) if (!f.push(round * 3 + k)) { basic = false; why = "push refused though there was room (does the index wrap round?)"; }
            for (int k = 0; basic && k < 3; k++) if (!f.pop(v) || v != round * 3 + k) { basic = false; why = "the order broke after going round the ring"; }
        }
    }
    std::printf("lab: one thread: %s%s\n", basic ? "order kept, full and empty both noticed" : "not yet: ", basic ? "" : why.c_str());
    if (basic) std::printf("lab: it holds %d items\n", capacity);
    bool threads = false;
    if (basic) {
        static F shared;                                               // (static: big queues don't belong on the stack)
        const int total = 200000;
        std::atomic<bool> gave_up(false);
        long long sum = 0; bool order = true; int got = 0;
        std::thread producer([&] {
            for (int i = 0; i < total && !gave_up.load(); i++) {
                long spins = 0;
                while (!shared.push(i)) { if (++spins > 20000000) { gave_up.store(true); break; } std::this_thread::yield(); }
            }
        });
        long spins = 0; int v = 0;
        while (got < total && !gave_up.load()) {
            if (shared.pop(v)) { if (v != got) order = false; sum += v; got++; spins = 0; }
            else { if (++spins > 20000000) gave_up.store(true); std::this_thread::yield(); }
        }
        producer.join();
        threads = !gave_up.load() && order && got == total && sum == (long long) total * (total - 1) / 2;
        std::printf("lab: two threads, %d numbers through the queue: %s\n", total, threads ? "all arrived, in order" : gave_up.load() ? "it got stuck" : "some were lost or out of order");
    }
    ww::num("basic_ok", basic ? 1 : 0); ww::num("capacity", capacity); ww::num("threads_ok", threads ? 1 : 0);
    return 0;
}

// ------------------------------------------------------------------ smoothing

/* a knob turned by hand: at 0 for 50 ms, up to 1 over the next 100 ms, at 1 for 50 ms */
inline float knob_at(double seconds) { return seconds < 0.05 ? 0.0f : seconds > 0.15 ? 1.0f : (float) ((seconds - 0.05) / 0.1); }

/* T: activate(float sr), set(float gain), process(const float *in, float *out, uint32_t n).
   The host only tells the plug-in the knob's position once per block. */
template <class T> std::vector<float> turn_knob(float sr, uint32_t block, float tone_hz, std::vector<float> *ends = nullptr)
{
    T t;
    t.activate(sr);
    t.set(0);
    const size_t total = (size_t) (sr * 0.2);
    std::vector<float> in(total), out(total, 0.0f);
    for (size_t i = 0; i < total; i++) in[i] = tone_hz > 0 ? std::sin(2 * PI * tone_hz * (float) i / sr) : 1.0f;
    for (size_t pos = 0; pos < total; pos += block) {
        uint32_t n = (uint32_t) std::min<size_t>(block, total - pos);
        float k = knob_at((double) pos / sr);
        t.set(k);
        t.process(in.data() + pos, out.data() + pos, n);
        if (ends) ends->push_back(std::fabs(out[pos + n - 1] - k));
    }
    return out;
}

/* the hiss a zipper adds: with a pure 1 kHz tone going in, everything above 4 kHz is the knob's fault */
inline double splatter_db(const std::vector<float> &v, double sr)
{
    const size_t n = 8192;
    if (v.size() < n) return 0;
    std::vector<std::complex<double>> a(n);
    const size_t from = (size_t) (sr * 0.05) - 600;
    for (size_t i = 0; i < n; i++) { double w = 0.5 - 0.5 * std::cos(2 * 3.14159265358979 * i / (n - 1)); a[i] = (from + i < v.size() ? v[from + i] : 0.0f) * w; }
    fft(a);
    double all = 0, high = 0;
    for (size_t k = 1; k < n / 2; k++) { double p = std::norm(a[k]); all += p; if (k * sr / n > 4000) high += p; }
    return 10 * std::log10((high + 1e-30) / (all + 1e-30));
}

inline void show_gain(const std::vector<float> &dc)
{
    std::vector<double> x, y;
    for (size_t i = 2380; i < 2380 + 420 && i < dc.size(); i++) { x.push_back((double) i); y.push_back(dc[i]); }
    ww::curve("the gain, sample by sample", "n", x, y);
}

template <class T> int zipper(float (*meter)(const float *, uint32_t) = nullptr)
{
    std::vector<float> dc = turn_knob<T>(48000, 64, 0), sine = turn_knob<T>(48000, 64, 1000);
    float jump = jump_of(dc);
    double hiss = splatter_db(sine, 48000);
    std::printf("lab: the knob goes from 0 to 1 in a tenth of a second; the plug-in hears about it once per block of 64\n");
    std::printf("lab: biggest jump of the gain between two samples: %.5f (%.1f dB)\n", jump, ww::to_db(jump));
    if (meter) {
        float mine = meter(dc.data(), (uint32_t) dc.size());
        std::printf("lab: your meter says:                               %.5f\n", mine);
        ww::num("meter", mine);
    }
    std::printf("lab: with a 1 kHz tone going through, how much of the output is above 4 kHz: %.1f dB\n", hiss);
    ww::num("jump", jump); ww::num("jump_db", ww::to_db(jump)); ww::num("splatter_db", hiss);
    show_gain(dc);
    ww::wav(sine);
    return 0;
}

/* how many milliseconds a gain takes to cover 63% of a jump from 0 to 1 */
template <class T> double tau_ms(float sr)
{
    T t;
    t.activate(sr);
    t.set(0);
    std::vector<float> in(256, 1.0f), out(256);
    for (int b = 0; b < (int) (sr * 0.2 / 256); b++) t.process(in.data(), out.data(), 256);
    t.set(1);
    for (long pos = 0; pos < (long) sr; pos += 256) {
        t.process(in.data(), out.data(), 256);
        for (int i = 0; i < 256; i++) if (out[i] >= 0.632f) return 1000.0 * (double) (pos + i) / sr;
    }
    return -1;
}

template <class T> int smoother()
{
    std::vector<float> dc = turn_knob<T>(48000, 64, 0), sine = turn_knob<T>(48000, 64, 1000);
    float jump = jump_of(dc);
    double hiss = splatter_db(sine, 48000), t48 = tau_ms<T>(48000), t96 = tau_ms<T>(96000);
    std::printf("lab: biggest jump of the gain between two samples: %.5f (%.1f dB)   (unsmoothed it was 0.01333, -37.5 dB)\n", jump, ww::to_db(jump));
    std::printf("lab: above 4 kHz around a 1 kHz tone: %.1f dB\n", hiss);
    std::printf("lab: a jump from 0 to 1 is 63%% done after %.1f ms at 48 kHz, %.1f ms at 96 kHz\n", t48, t96);
    std::printf("lab: where the gain ends up: %.3f (the knob stopped at 1)\n", dc.back());
    ww::num("jump", jump); ww::num("splatter_db", hiss); ww::num("tau_48", t48); ww::num("tau_96", t96); ww::num("final", dc.back());
    show_gain(dc);
    ww::wav(sine);
    return 0;
}

template <class T> int ramp()
{
    std::vector<float> ends;
    std::vector<float> dc = turn_knob<T>(48000, 64, 0, &ends), sine = turn_knob<T>(48000, 64, 1000);
    float jump = jump_of(dc), miss = 0;
    for (float e : ends) miss = std::max(miss, e);
    std::printf("lab: biggest jump of the gain between two samples: %.5f (%.1f dB)\n", jump, ww::to_db(jump));
    std::printf("lab: at the last sample of each block, the gain is off the knob's value by at most %.5f%s\n", miss, miss < 1e-4f ? " (it lands exactly)" : "");
    std::printf("lab: above 4 kHz around a 1 kHz tone: %.1f dB\n", splatter_db(sine, 48000));
    ww::num("jump", jump); ww::num("end_error", miss); ww::num("splatter_db", splatter_db(sine, 48000));
    show_gain(dc);
    ww::wav(sine);
    return 0;
}

/* a parameter event, as process() meets it: which sample of this block, and the new value */
struct Point { uint32_t time; float value; };

/* T: activate(float sr), process(const float *in, float *out, uint32_t n, const Point *points, uint32_t count) */
template <class T> std::vector<float> automate(uint32_t block)
{
    T t;
    t.activate(48000);
    const size_t total = 9600;
    struct At { size_t at; float value; };
    std::vector<At> song;
    Rand r(7);
    for (size_t at = 37; at < total; at += 150 + (size_t) (100 * (r.next() + 1))) song.push_back({ at, 0.5f + 0.5f * r.next() });
    std::vector<float> in(total, 1.0f), out(total, 0.0f);
    std::vector<Point> pts;
    size_t next = 0;
    for (size_t pos = 0; pos < total; pos += block) {
        uint32_t n = (uint32_t) std::min<size_t>(block, total - pos);
        pts.clear();
        while (next < song.size() && song[next].at < pos + n) { pts.push_back({ (uint32_t) (song[next].at - pos), song[next].value }); next++; }
        t.process(in.data() + pos, out.data() + pos, n, pts.data(), (uint32_t) pts.size());
    }
    return out;
}

template <class T> int automation()
{
    std::vector<float> a = automate<T>(32), b = automate<T>(256), c = automate<T>(1000);
    double diff = std::max(biggest_difference(a, b), biggest_difference(a, c));
    float jump = jump_of(a);
    std::printf("lab: about forty parameter events, at odd places inside the blocks\n");
    std::printf("lab: the same automation in blocks of 32, 256 and 1000: biggest difference %.5f%s\n", diff, diff < 1e-5 ? " (the same sound: good)" : "  <- the sound depends on the block size");
    std::printf("lab: biggest jump of the gain between two samples: %.5f%s\n", jump, jump > 0.02f ? "  <- a click at every event" : "");
    ww::num("block_diff", diff); ww::num("jump", jump); ww::num("moved", peak_of(a) > 0.2f ? 1 : 0);
    std::vector<double> x, y;
    for (size_t i = 0; i < 1600 && i < a.size(); i += 2) { x.push_back((double) i); y.push_back(a[i]); }
    ww::curve("the gain, following the events", "n", x, y);
    return 0;
}

/* T: activate(float sr), reset(), set(float gain), process(in, out, n) */
template <class T> double tau_after_reset(float sr)
{
    T t;
    t.set(0);
    t.activate(sr);
    t.reset();
    std::vector<float> in(64, 1.0f), out(64);
    for (int b = 0; b < 64; b++) t.process(in.data(), out.data(), 64);
    t.set(1);
    for (long pos = 0; pos < (long) sr; pos += 64) {
        t.process(in.data(), out.data(), 64);
        for (int i = 0; i < 64; i++) if (out[i] >= 0.632f) return 1000.0 * (double) (pos + i) / sr;
    }
    return -1;
}

template <class T> int smoother_bugs()
{
    double t44 = tau_after_reset<T>(44100), t48 = tau_after_reset<T>(48000), t96 = tau_after_reset<T>(96000);
    std::printf("lab: a jump from 0 to 1 is 63%% done after %.2f ms at 44.1 kHz, %.2f ms at 48 kHz, %.2f ms at 96 kHz\n", t44, t48, t96);
    double lo = std::min(t44, std::min(t48, t96)), hi = std::max(t44, std::max(t48, t96));
    bool same = lo > 0 && hi / lo < 1.06;
    if (!same) std::printf("lab:   <- the same knob feels different in a 96 kHz session\n");
    T t;
    t.set(0.5f);                                   // the session was saved with the knob at 0.5
    t.activate(48000);
    t.reset();
    std::vector<float> in(64, 1.0f), out(64);
    t.process(in.data(), out.data(), 64);
    std::printf("lab: knob saved at 0.5; the first sample after activate and reset comes out at gain %.3f%s\n", out[0],
        std::fabs(out[0] - 0.5f) < 0.005f ? "" : "  <- every time you press play, it fades in from somewhere else");
    ww::num("tau_44", t44); ww::num("tau_48", t48); ww::num("tau_96", t96); ww::num("tau_same", same ? 1 : 0); ww::num("first", out[0]);
    return 0;
}

// ------------------------------------------------------------------ filters

/* the textbook low-pass biquad, for comparing with */
struct RefBiquad {
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, s1 = 0, s2 = 0;
    void lowpass(double hz, double q, double sr)
    {
        const double w = 2 * 3.14159265358979 * hz / sr, c = std::cos(w), alpha = std::sin(w) / (2 * q), a0 = 1 + alpha;
        b0 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; b2 = b0; a1 = -2 * c / a0; a2 = (1 - alpha) / a0;
    }
    float tick(float x) { double y = b0 * x + s1; s1 = b1 * x - a1 * y + s2; s2 = b2 * x - a2 * y; return (float) y; }
};

struct Shape { double dc, fc, f2, f4, f8; };

template <class F> Shape shape_of(F &f, double hz, double sr, bool draw)
{
    std::vector<float> h = impulse_of(f);
    Shape s = { gain_db(h, 20, sr), gain_db(h, hz, sr), gain_db(h, 2 * hz, sr), gain_db(h, 4 * hz, sr), gain_db(h, 8 * hz, sr) };
    if (draw) {
        std::vector<double> x, y;
        for (int i = 0; i <= 90; i++) { double fq = 20.0 * std::pow(1000.0, i / 90.0); if (fq > sr * 0.48) break; x.push_back(fq); y.push_back(std::max(-90.0, gain_db(h, fq, sr))); }
        ww::curve("gain in dB at each frequency", "hz", x, y);
    }
    return s;
}

/* T: lowpass(float hz, float q, float sr), tick(float x) */
template <class T> int response(float hz = 1000, float q = 0.7071f)
{
    T f;
    f.lowpass(hz, q, 48000);
    Shape s = shape_of(f, hz, 48000, true);
    std::printf("lab: a low-pass at %g Hz, Q %g, measured\n", hz, q);
    std::printf("lab:     20 Hz  %7.2f dB\n", s.dc);
    std::printf("lab:  %5.0f Hz  %7.2f dB   (the cutoff)\n", hz, s.fc);
    std::printf("lab:  %5.0f Hz  %7.2f dB\n", 2 * hz, s.f2);
    std::printf("lab:  %5.0f Hz  %7.2f dB\n", 4 * hz, s.f4);
    std::printf("lab:  %5.0f Hz  %7.2f dB   (%.1f dB below the octave before)\n", 8 * hz, s.f8, s.f4 - s.f8);
    ww::num("db_dc", s.dc); ww::num("db_fc", s.fc); ww::num("db_2fc", s.f2); ww::num("db_4fc", s.f4); ww::num("db_8fc", s.f8); ww::num("slope", s.f8 - s.f4);
    return 0;
}

/* your own meter against the exact answer, for the textbook low-pass at 1 kHz, Q 0.7071, 48 kHz */
inline int meter_check(float (*meter)(float hz))
{
    RefBiquad ref;
    ref.lowpass(1000, 0.7071, 48000);
    std::vector<float> h = impulse_of(ref);
    double worst = 0;
    std::printf("lab:    Hz     your meter    exact\n");
    for (double hz : { 250.0, 1000.0, 2000.0, 4000.0, 8000.0 }) {
        double mine = meter((float) hz), exact = gain_db(h, hz, 48000);
        std::printf("lab: %5.0f    %8.2f dB  %7.2f dB\n", hz, mine, exact);
        if (!(std::fabs(mine - exact) <= worst)) worst = std::fabs(mine - exact);
    }
    std::printf("lab: furthest off: %.2f dB\n", worst);
    ww::num("meter_error", worst);
    return 0;
}

template <class F> float wobble_peak(std::vector<float> *keep = nullptr)
{
    F f;
    float pk = 0;
    for (int n = 0; n < 96000; n++) {
        f.lowpass(((n / 64) & 1) ? 8000.0f : 100.0f, 0.7071f, 48000);           // the cutoff jumps every 64 samples
        float y = f.tick(0.5f * std::sin(2 * PI * 110.0f * n / 48000.0f));
        if (!(std::fabs(y) <= pk)) pk = std::fabs(y);
        if (keep && n < 48000) keep->push_back(y);
    }
    return pk;
}

/* S: your state-variable filter, B: your biquad. Both: lowpass(hz, q, sr), tick(x) */
template <class S, class B> int modulation()
{
    S s;
    s.lowpass(1000, 0.7071f, 48000);
    Shape sh = shape_of(s, 1000, 48000, true);
    std::printf("lab: standing still, your state-variable filter measures %.2f dB at 20 Hz, %.2f dB at the cutoff, %.2f dB two octaves up\n", sh.dc, sh.fc, sh.f4);
    std::vector<float> out;
    float bp = wobble_peak<B>(), sp = wobble_peak<S>(&out);
    std::printf("lab: now a 110 Hz sine of size 0.5 goes in, and the cutoff jumps between 100 Hz and 8 kHz every 64 samples\n");
    std::printf("lab:   the biquad's loudest output sample:        %8.3f%s\n", bp, bp > 2 ? "   <- it was never told to amplify" : "");
    std::printf("lab:   the state-variable filter's loudest:       %8.3f\n", sp);
    ww::num("svf_dc", sh.dc); ww::num("svf_fc", sh.fc); ww::num("svf_4fc", sh.f4); ww::num("biquad_peak", bp); ww::num("svf_peak", sp);
    for (float &x : out) x = std::max(-1.0f, std::min(1.0f, x));
    ww::wav(out);
    return 0;
}

/* T: lowpass, tick, and the two state variables called ic1 and ic2 */
template <class T> int denormals()
{
    T f;
    f.lowpass(100, 0.7071f, 48000);
    Rand r(3);
    long tiny = 0, first = -1;
    const long total = 48000 * 5;
    for (long n = 0; n < total; n++) {
        f.tick(n < 4800 ? 0.5f * r.next() : 0.0f);                                 // a tenth of a second of noise, then silence
        if (std::fpclassify(f.ic1) == FP_SUBNORMAL || std::fpclassify(f.ic2) == FP_SUBNORMAL) { tiny++; if (first < 0) first = n; }
    }
    T g;
    g.lowpass(1000, 0.7071f, 48000);
    Shape sh = shape_of(g, 1000, 48000, false);
    T q;
    q.lowpass(1000, 0.7071f, 48000);
    double in2 = 0, out2 = 0;
    for (int n = 0; n < 9600; n++) { float x = 1e-6f * std::sin(2 * PI * 200.0f * n / 48000.0f), y = q.tick(x); if (n >= 4800) { in2 += (double) x * x; out2 += (double) y * y; } }
    double quiet = ww::to_db(std::sqrt(out2 / in2));
    std::printf("lab: a tenth of a second of noise into a 100 Hz low-pass, then five seconds of silence\n");
    if (tiny) std::printf("lab: samples where the filter's memory held a denormal number: %ld of %ld, from %.2f s on, and it never got out again\n", tiny, total, first / 48000.0);
    else std::printf("lab: samples where the filter's memory held a denormal number: 0\n");
    std::printf("lab: its memory at the end: ic1 = %g, ic2 = %g\n", (double) f.ic1, (double) f.ic2);
    std::printf("lab: still a filter? %.2f dB at its cutoff; a very quiet tone (-120 dB) comes through at %.2f dB\n", sh.fc, quiet);
    ww::num("denormal_ticks", (double) tiny); ww::num("db_fc", sh.fc); ww::num("quiet_db", quiet);
    return 0;
}

/* T: activate(float sr), tick(float x, float cutoff_hz) */
template <class T> int any_rate()
{
    bool fine = true;
    for (float sr : { 96000.0f, 48000.0f, 44100.0f }) {
        T t;
        t.activate(sr);
        Rand r(5);
        float pk = 0; bool finite = true;
        for (long n = 0; n < (long) sr; n++) {
            float cutoff = 200.0f * std::pow(150.0f, (float) n / sr);                 // 200 Hz up to 30 kHz in one second
            float y = t.tick(0.25f * r.next(), cutoff);
            if (!std::isfinite(y)) finite = false; else pk = std::max(pk, std::fabs(y));
        }
        bool ok = finite && pk < 4;
        if (!ok) fine = false;
        std::printf("lab: at %g Hz, the cutoff swept from 200 Hz to 30 kHz: %s\n", sr, !finite ? "the output turned into NaN  <- the session is silent or screaming from here on" : pk >= 4 ? "it blew up" : "fine");
        char key[24]; std::snprintf(key, sizeof key, "ok_%d", (int) sr); ww::num(key, ok ? 1 : 0);
    }
    // at 96 kHz there is room for a 30 kHz cutoff: it must really open that far
    T t;
    t.activate(96000);
    double in2 = 0, out2 = 0;
    for (int n = 0; n < 19200; n++) { float x = 0.25f * std::sin(2 * PI * 20000.0f * n / 96000.0f), y = t.tick(x, 30000.0f); if (n >= 9600) { in2 += (double) x * x; out2 += (double) y * y; } }
    double open = ww::to_db(std::sqrt(out2 / in2));
    std::printf("lab: at 96 kHz with the cutoff at 30 kHz, a 20 kHz tone comes through at %.2f dB%s\n", open, open < -1.5 ? "  <- the filter no longer opens as far as the sample rate allows" : "");
    ww::num("rates_ok", fine ? 1 : 0); ww::num("open_db", open);
    return 0;
}

/* T: notch(float hz, float q, float sr), tick(float x) */
template <class T> int notch()
{
    T f;
    f.notch(50, 10, 48000);
    std::vector<float> h = impulse_of(f, 65536);
    double d50 = gain_db(h, 50, 48000), d25 = gain_db(h, 25, 48000), d100 = gain_db(h, 100, 48000), d1k = gain_db(h, 1000, 48000);
    std::printf("lab: the hum at 50 Hz: %.1f dB\n", d50);
    std::printf("lab: 25 Hz %.2f dB, 100 Hz %.2f dB, 1 kHz %.2f dB (these should stay)\n", d25, d100, d1k);
    std::vector<double> x, y;
    for (int i = 0; i <= 120; i++) { double fq = 10.0 * std::pow(40.0, i / 120.0); x.push_back(fq); y.push_back(std::max(-90.0, gain_db(h, fq, 48000))); }
    ww::curve("gain in dB at each frequency", "hz", x, y);
    ww::num("db_50", d50); ww::num("db_25", d25); ww::num("db_100", d100); ww::num("db_1k", d1k);
    return 0;
}

// ------------------------------------------------------------------ aliasing

inline int fold_check(float (*alias_of)(float f, float sr))
{
    const float cases[8][3] = { { 15000, 48000, 15000 }, { 25000, 48000, 23000 }, { 35000, 48000, 13000 }, { 45000, 48000, 3000 },
                                { 55000, 48000, 7000 }, { 75000, 48000, 21000 }, { 30000, 44100, 14100 }, { 100000, 96000, 4000 } };
    int right = 0;
    std::printf("lab: where each frequency lands\n");
    for (auto &c : cases) {
        float got = alias_of(c[0], c[1]);
        bool ok = std::fabs(got - c[2]) < 0.5f;
        if (ok) right++;
        std::printf("lab:   %6.0f Hz at a sample rate of %5.0f: you say %6.0f%s\n", c[0], c[1], got, ok ? "" : "  <- no");
    }
    ww::num("fold_right", right); ww::num("fold_cases", 8);
    return 0;
}

inline double bessel0(double x)
{
    double sum = 1, term = 1;
    for (int k = 1; k < 30; k++) { term *= (x / 2 / k) * (x / 2 / k); sum += term; }
    return sum;
}

/* a half-band low-pass: it runs at the doubled rate and keeps the lower half of what fits there.
   31 taps (a windowed sinc, Kaiser window): flat to 15 kHz and -0.7 dB at 20 kHz when the doubled rate
   is 96 kHz. Every second tap is zero, which is why half-band filters are cheap: 17 multiplies here
   instead of 31. A signal comes out 15 samples (of the doubled rate) after it went in. */
struct Halfband {
    static const int N = 31;
    float h[N], z[N];
    int pos = 0;
    Halfband()
    {
        const int c = (N - 1) / 2;
        for (int i = 0; i < N; i++) {
            const int k = i - c;
            const double sinc = k == 0 ? 0.5 : (k % 2 == 0 ? 0.0 : std::sin(3.14159265358979 * k / 2) / (3.14159265358979 * k));
            const double r = (double) k / c;
            h[i] = (float) (sinc * bessel0(8.0 * std::sqrt(1 - r * r)) / bessel0(8.0));
            z[i] = 0;
        }
    }
    float process(float x)
    {
        z[pos] = x;
        float y = 0;
        int j = pos;
        for (int i = 0; i < N; i++) { if (h[i] != 0) y += h[i] * z[j]; j = j ? j - 1 : N - 1; }
        pos = pos + 1 == N ? 0 : pos + 1;
        return y;
    }
};

struct Spectrum { double fund_db, alias_db; std::vector<double> x, y; };

/* send a 5 kHz sine (5003.9 Hz: exactly 427 cycles in 4096 samples) through tick(), and sort what comes
   out: the fundamental, its true harmonics, and everything else, which is aliasing. Only aliases below
   20 kHz are counted: above that nobody hears them, and half-band filters are built to let that top
   sliver fold. */
template <class T> Spectrum spectrum_of(T &t)
{
    const int N = 4096, bin = 427;
    std::vector<std::complex<double>> a((size_t) N);
    for (int n = 0; n < 3 * N; n++) {
        float y = t.tick(0.8f * (float) std::sin(2 * 3.14159265358979 * bin * n / N));
        if (n >= 2 * N) a[(size_t) (n - 2 * N)] = y;
    }
    fft(a);
    const int limit = (int) (20000.0 * N / 48000.0);
    const double fund = std::norm(a[(size_t) bin]) + 1e-30;
    double alias = 0;
    for (int k = 1; k < N / 2; k++) if (k % bin != 0 && k < limit) alias += std::norm(a[(size_t) k]);
    Spectrum s;
    s.fund_db = 10 * std::log10(fund) - 20 * std::log10(N / 2.0);
    s.alias_db = 10 * std::log10(alias / fund + 1e-30);
    for (int k = 0; k < N / 2; k += 8) {
        double m = 0;
        for (int j = k; j < k + 8; j++) m = std::max(m, std::norm(a[(size_t) j]));
        s.x.push_back((k + 4) * 48000.0 / N); s.y.push_back(std::max(-130.0, 10 * std::log10(m / fund + 1e-30)));
    }
    return s;
}

/* the centre of a tiny click after it has been through tick(): how many samples late the output is */
template <class T> double delay_of(T &t)
{
    double sum = 0, weighted = 0;
    for (int n = 0; n < 400; n++) { double y = t.tick(n == 100 ? 1e-3f : 0.0f); sum += y * y; weighted += y * y * (n - 100); }
    return sum > 0 ? weighted / sum : -1;
}

struct Naive { float tick(float x) { return std::tanh(4 * x); } };
struct Twice {
    Halfband up, down;
    float tick(float x) { float a = std::tanh(4 * up.process(2 * x)), b = std::tanh(4 * up.process(0)); float y = down.process(a); down.process(b); return y; }
};

/* T: tick(float x), a waveshaper (tanh(4x)) with or without oversampling */
template <class T> int aliasing()
{
    Naive n1; Twice n2; T mine, again;
    Spectrum s1 = spectrum_of(n1), s2 = spectrum_of(n2), sm = spectrum_of(mine);
    double late = delay_of(again);
    std::printf("lab: a 5 kHz sine of size 0.8 into tanh(4x). Aliases below 20 kHz, against the fundamental:\n");
    std::printf("lab:   straight (1x):            %7.1f dB\n", s1.alias_db);
    std::printf("lab:   the lab's 2x oversampler: %7.1f dB\n", s2.alias_db);
    std::printf("lab:   yours:                    %7.1f dB\n", sm.alias_db);
    std::printf("lab: your fundamental comes out at %.2f dB (straight: %.2f dB): the level should not change\n", sm.fund_db, s1.fund_db);
    std::printf("lab: your output is %.1f samples late\n", late);
    ww::num("alias_1x", s1.alias_db); ww::num("alias_2x", s2.alias_db); ww::num("alias_db", sm.alias_db);
    ww::num("fund_db", sm.fund_db); ww::num("fund_1x", s1.fund_db); ww::num("late", late);
    ww::curve("straight", "hz", s1.x, s1.y);
    ww::curve("yours", "hz", sm.x, sm.y);
    return 0;
}

/* T: tick(float x), a member `mix` (0 = dry, 1 = wet), and latency() */
template <class T> int latency()
{
    T wet;
    wet.mix = 1;
    double measured = delay_of(wet);
    T half;
    half.mix = 0.5f;
    std::vector<float> h = impulse_of(half, 4096, 1e-3f);
    double lo = 1e9, hi = -1e9;
    std::vector<double> x, y;
    for (int i = 0; i <= 100; i++) {
        double fq = 100.0 * std::pow(100.0, i / 100.0), d = std::max(-80.0, gain_db(h, fq, 48000));
        lo = std::min(lo, d); hi = std::max(hi, d); x.push_back(fq); y.push_back(d);
    }
    T told;
    uint32_t reported = told.latency();
    std::printf("lab: all wet, a click comes out %.1f samples late; latency() says %u\n", measured, reported);
    std::printf("lab: at mix 50%%, a quiet signal between 100 Hz and 10 kHz comes out between %.1f dB and %.1f dB%s\n", lo, hi,
        hi - lo > 3 ? "  <- a comb: dry and wet arrive at different times and cancel" : " (flat: good)");
    ww::num("latency_measured", measured); ww::num("latency_reported", reported); ww::num("ripple_db", hi - lo);
    ww::curve("gain in dB at mix 50%", "hz", x, y);
    return 0;
}

/* T: tick(float x), latency(), and a member `threshold` */
template <class T> int limiter()
{
    T t;
    const float th = t.threshold;
    const uint32_t late = t.latency();
    const size_t total = 48000;
    std::vector<float> in(total), out(total);
    for (size_t i = 0; i < total; i++) {
        float amp = i < 12000 ? 0.2f : i < 24000 ? 1.0f : i < 36000 ? 0.2f : 0.0f;
        in[i] = amp * std::sin(2 * PI * 330.0f * (float) i / 48000.0f);
        if (i == 27000 || i == 30000 || i == 30001 || i == 33000) in[i] = 0.95f;       // stray single-sample spikes
    }
    for (size_t i = 0; i < total; i++) out[i] = t.tick(in[i]);
    float pk = peak_of(out);
    double quiet = 0;
    for (size_t i = 2000; i < 10000 && i + late < total; i++) quiet = std::max(quiet, (double) std::fabs(out[i + late] - in[i]));
    double gjump = 0, last = -1;
    for (size_t i = 0; i + late < total; i++) {
        if (std::fabs(in[i]) > 0.05f) { double g = out[i + late] / in[i]; if (last >= 0) gjump = std::max(gjump, std::fabs(g - last)); last = g; }
        else last = -1;
    }
    std::printf("lab: quiet sine (0.2), loud sine (1.0), quiet sine with four stray spikes of 0.95. Threshold %.2f\n", th);
    std::printf("lab: loudest sample out: %.4f%s\n", pk, pk <= th * 1.0005f ? " (nothing over the threshold)" : "  <- over the threshold");
    std::printf("lab: latency() says %u. Shifted by that, the quiet part differs from the input by at most %.5f%s\n", late, quiet,
        quiet < 1e-4 ? " (untouched)" : "  <- either the latency is wrong or the quiet part was changed");
    std::printf("lab: biggest jump of the gain between two samples: %.4f\n", gjump);
    ww::num("peak_out", pk); ww::num("threshold", th); ww::num("quiet_error", quiet); ww::num("gain_jump", gjump); ww::num("latency_reported", late);
    ww::wav(out);
    return 0;
}

// ------------------------------------------------------------------ voices

/* T: activate(float sr), note_on(int key, float velocity), note_off(int key), tick(), sounding() */
template <class T> int voices()
{
    T t;
    t.activate(48000);
    const size_t total = 28800;
    std::vector<float> out(total);
    int during = 0;
    for (size_t n = 0; n < total; n++) {
        if (n == 0) { t.note_on(60, 0.8f); t.note_on(64, 0.8f); t.note_on(67, 0.8f); }
        if (n == 7200) t.note_off(64);
        if (n == 14400) { t.note_off(60); t.note_off(67); }
        if (n == 4800) during = t.sounding();
        out[n] = t.tick();
    }
    int chord = 0;
    for (int key : { 60, 64, 67 }) if (tone(out, key_hz(key), 48000, 1200, 6000) > 0.05) chord++;
    double e_before = tone(out, key_hz(64), 48000, 4800, 7200), e_tail = tone(out, key_hz(64), 48000, 8400, 10800), e_gone = tone(out, key_hz(64), 48000, 12400, 14400);
    double c_held = tone(out, key_hz(60), 48000, 12400, 14400), c_before = tone(out, key_hz(60), 48000, 4800, 7200);
    double end = rms_of(out, 21600, total);
    bool tail = e_tail > 0.15 * e_before && e_tail < 0.85 * e_before, gone = e_gone < 0.02 * e_before, only = c_held > 0.9 * c_before;
    int after = t.sounding();
    std::printf("lab: C, E and G together: I hear %d of the 3 notes; sounding() says %d\n", chord, during);
    std::printf("lab: E let go at 0.15 s: %s; C and G %s\n",
        gone && tail ? "it fades over a tenth of a second, then it is gone" : !tail && e_tail <= 0.15 * e_before ? "it stops dead (no release tail)" : "it never goes away",
        only ? "carry on untouched" : "were disturbed");
    std::printf("lab: all keys up at 0.3 s. At the end: %s, sounding() says %d\n", end < 1e-5 ? "silence" : "still sound", after);
    ww::num("chord", chord); ww::num("during", during); ww::num("tail", tail && gone ? 1 : 0); ww::num("only_that_key", only ? 1 : 0);
    ww::num("silent_end", end < 1e-5 ? 1 : 0); ww::num("after", after); ww::num("finite", all_finite(out) ? 1 : 0);
    ww::wav(out);
    return 0;
}

/* the eight keys the stealing tests hold: minor thirds apart, so each can be told from its neighbours */
inline int held_key(int i) { return 60 + 3 * i; }

template <class T> int stealing()
{
    // A: eight held keys, then a ninth
    std::vector<float> a(24000);
    {
        T t;
        t.activate(48000);
        for (size_t n = 0; n < a.size(); n++) {
            if (n < 8000 && n % 1000 == 0) t.note_on(held_key((int) (n / 1000)), 0.5f);
            if (n == 10000) t.note_on(84, 0.5f);
            a[n] = t.tick();
        }
    }
    double before = tone(a, key_hz(60), 48000, 8000, 10000), after = tone(a, key_hz(60), 48000, 12000, 24000), fresh = tone(a, key_hz(84), 48000, 12000, 24000);
    int kept = 0;
    for (int i = 1; i < 8; i++) if (tone(a, key_hz(held_key(i)), 48000, 12000, 24000) > 0.05) kept++;
    bool oldest = after < 0.02 && fresh > 0.05 && kept == 7 && before > 0.05;
    std::printf("lab: A. eight keys held (60 first, 81 last), then key 84: %s\n",
        fresh <= 0.05 ? "84 never sounded: when no voice is free, one has to be taken" : oldest ? "84 took the voice of key 60, the oldest. The other seven play on." :
        after >= 0.02 ? "84 sounds, but key 60 (the oldest) is still there: a newer note was cut instead" : "84 sounds, but more than one note went missing");
    // B: two of the eight are already fading out
    std::vector<float> b(24000);
    {
        T t;
        t.activate(48000);
        for (size_t n = 0; n < b.size(); n++) {
            if (n < 8000 && n % 1000 == 0) t.note_on(held_key((int) (n / 1000)), 0.5f);
            if (n == 9000) t.note_off(75);
            if (n == 11000) t.note_off(69);
            if (n == 12000) t.note_on(84, 0.5f);
            b[n] = t.tick();
        }
    }
    double tail69 = tone(b, key_hz(69), 48000, 12000, 13500), tail75 = tone(b, key_hz(75), 48000, 12000, 13500), b84 = tone(b, key_hz(84), 48000, 13000, 24000);
    int held = 0;
    for (int key : { 60, 63, 66, 72, 78, 81 }) if (tone(b, key_hz(key), 48000, 14000, 24000) > 0.05) held++;
    bool quietest = b84 > 0.05 && held == 6 && tail69 > 3 * tail75 && tail69 > 0.02;
    std::printf("lab: B. the same eight; 75 let go first, then 69; then key 84 while both still fade: %s\n",
        b84 <= 0.05 ? "84 never sounded" : quietest ? "84 took the voice of 75, the quietest fading one. Nobody held was cut." :
        held < 6 ? "84 cut a key that was still held down, though two voices were only fading out" : "84 took a fading voice, but not the quietest one (75 was further gone than 69)");
    float jump = std::max(jump_of(a), jump_of(b));
    std::printf("lab: biggest jump between two samples in all of that: %.4f\n", jump);
    ww::num("stole_oldest", oldest ? 1 : 0); ww::num("stole_quietest", quietest ? 1 : 0); ww::num("steal_jump", jump);
    ww::num("tail69", tail69); ww::num("tail75", tail75);
    ww::num("finite", all_finite(a) && all_finite(b) ? 1 : 0);
    ww::wav(b);
    return 0;
}

// ------------------------------------------------------------------ testing a test

/* a render: "play the same little song through a fresh plug-in, in blocks of this size" */
typedef std::vector<float> (*Render)(uint32_t block);

inline std::vector<float> render_song(uint32_t block, int flaw)
{
    const size_t total = 12000;
    std::vector<float> out(total, 0.0f);
    if (flaw == 3) return out;                                              // the silent plug-in
    const size_t on = 1234, off = 7777;                                    // note on, note off
    float phase = 0, env = 0; bool gate = false;
    for (size_t pos = 0; pos < total; pos += block) {
        size_t n = std::min<size_t>(block, total - pos);
        if (flaw == 1) {                                                    // flaw 1: events only at the start of their block
            if (on >= pos && on < pos + n) gate = true;
            if (off >= pos && off < pos + n) gate = false;
        }
        for (size_t i = 0; i < n; i++) {
            if (flaw != 1) { if (pos + i == on) gate = true; if (pos + i == off) gate = false; }
            env = gate ? std::min(1.0f, env + 1 / 240.0f) : std::max(0.0f, env - 1 / 2400.0f);
            phase += 440.0f / 48000.0f; phase -= std::floor(phase);
            out[pos + i] = 0.4f * env * std::sin(2 * PI * phase);
            if (flaw == 2) out[pos + i] += 2e-7f * (float) ((pos / block) & 1);      // "flaw" 2 is no flaw: rounding noise far below hearing
        }
    }
    return out;
}

inline int test_the_test(bool (*test)(Render))
{
    bool good = test([](uint32_t b) { return render_song(b, 0); });
    bool late = test([](uint32_t b) { return render_song(b, 1); });
    bool noise = test([](uint32_t b) { return render_song(b, 2); });
    bool silent = test([](uint32_t b) { return render_song(b, 3); });
    std::printf("lab: your test, tried on four plug-ins\n");
    std::printf("lab:   a correct one:                               %s\n", good ? "passes (right)" : "FAILS  <- your test is too strict, or broken");
    std::printf("lab:   one that handles events at the block start:  %s\n", late ? "passes  <- your test missed a real bug" : "fails (right: caught)");
    std::printf("lab:   a correct one with rounding noise of 2e-7:   %s\n", noise ? "passes (right)" : "FAILS  <- compare with a small tolerance, not ==");
    std::printf("lab:   one that is always silent:                   %s\n", silent ? "passes  <- silence equals silence: check there is sound at all" : "fails (right: caught)");
    ww::num("passes_good", good ? 1 : 0); ww::num("catches_late", late ? 0 : 1); ww::num("allows_noise", noise ? 1 : 0); ww::num("catches_silent", silent ? 0 : 1);
    return 0;
}

}  // namespace lab
