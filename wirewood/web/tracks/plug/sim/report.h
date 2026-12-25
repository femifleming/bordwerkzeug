// report.h: how the tiny host and the lab tell the bench what they measured.
//
// Lines that start with ~ are for the bench (it draws them and the lesson's check reads them);
// everything else you print lands in the console as usual.
//
//   ~num name value        one measured number
//   ~text name words       one measured piece of text
//   ~call name             the host called this function of yours (the bench draws the row of calls)
//   ~curve name unit x:y x:y ...   a curve to draw (unit: hz = frequency axis, n = sample numbers)
//
// It also counts memory allocations (operator new), so a test can say "you allocated on the audio thread".
#pragma once

#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>
#include <new>
#include <vector>

namespace ww {

inline void num(const char *name, double v) { std::printf("~num %s %.9g\n", name, v); }
inline void text(const char *name, const char *v) { std::printf("~text %s %s\n", name, v); }
inline void call(const char *name) { std::printf("~call %s\n", name); }
inline void curve(const char *name, const char *unit, const std::vector<double> &x, const std::vector<double> &y)
{
    std::printf("~curve %s %s", name, unit);
    for (size_t i = 0; i < x.size() && i < y.size(); i++) std::printf(" %.6g:%.5g", x[i], y[i]);
    std::printf("\n");
}

inline double to_db(double ratio) { return 20.0 * std::log10(ratio > 1e-12 ? ratio : 1e-12); }

/* a mono 16-bit WAV called out.wav, which the bench draws and plays */
inline void wav(const std::vector<float> &s, int sr = 48000)
{
    FILE *f = std::fopen("out.wav", "wb");
    if (!f) return;
    auto p16 = [f](unsigned v) { std::fputc(v & 255, f); std::fputc((v >> 8) & 255, f); };
    auto p32 = [&](unsigned long v) { p16((unsigned) (v & 65535)); p16((unsigned) (v >> 16)); };
    unsigned long bytes = (unsigned long) s.size() * 2;
    std::fwrite("RIFF", 1, 4, f); p32(36 + bytes); std::fwrite("WAVEfmt ", 1, 8, f);
    p32(16); p16(1); p16(1); p32((unsigned long) sr); p32((unsigned long) sr * 2); p16(2); p16(16);
    std::fwrite("data", 1, 4, f); p32(bytes);
    for (float x : s) {
        if (!(x == x)) x = 0;
        x = x > 1 ? 1 : (x < -1 ? -1 : x);
        p16((unsigned) (int16_t) (x * 32767));
    }
    std::fclose(f);
}

// ------------------------------------------------------------------ counting allocations

inline long &live_blocks() { static long n = 0; return n; }        // news that have not been deleted yet
inline long &audio_allocs() { static long n = 0; return n; }       // news that happened on the "audio thread"
inline bool &on_audio_thread() { static bool b = false; return b; }

/* while one of these is alive, the code is "on the audio thread": every allocation is counted against it */
struct AudioThread {
    bool was;
    AudioThread() : was(on_audio_thread()) { on_audio_thread() = true; }
    ~AudioThread() { on_audio_thread() = was; }
};

}  // namespace ww

// every `new` in the program comes through here (C++ lets a program replace these)
inline void *ww_alloc(std::size_t n)
{
    void *p = std::malloc(n ? n : 1);
    if (!p) throw std::bad_alloc();
    ww::live_blocks()++;
    if (ww::on_audio_thread()) ww::audio_allocs()++;
    return p;
}
void *operator new(std::size_t n) { return ww_alloc(n); }
void *operator new[](std::size_t n) { return ww_alloc(n); }
void operator delete(void *p) noexcept { if (p) { ww::live_blocks()--; std::free(p); } }
void operator delete[](void *p) noexcept { if (p) { ww::live_blocks()--; std::free(p); } }
void operator delete(void *p, std::size_t) noexcept { if (p) { ww::live_blocks()--; std::free(p); } }
void operator delete[](void *p, std::size_t) noexcept { if (p) { ww::live_blocks()--; std::free(p); } }
