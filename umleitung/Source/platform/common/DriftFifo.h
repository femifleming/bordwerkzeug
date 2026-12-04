#pragma once
// umleitung — a fifo between two audio threads that run on different clocks (Windows: every WASAPI stream has its own
// thread and its own device clock; umleitung's engine runs on one of them). One thread pushes, one pulls; the puller
// reads through a windowed-sinc resampler whose ratio follows how full the fifo is, so a device that runs a little
// fast or slow neither runs dry nor overflows.
//
// Bit-transparent while the clocks agree: the ratio is exactly 1 while the fill stays near its target and the read
// position starts on a whole sample, where the sinc kernel is a unit impulse. A loopback that stops delivering (Windows
// sends nothing while nothing plays) reads as silence, and the fifo starts again when it comes back.
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>
#include <algorithm>

namespace um
{
class DriftFifo
{
public:
    static constexpr int kHalf = 16;              // kernel half width (32 taps)
    static constexpr int kPhases = 256;           // kernel table resolution (linearly interpolated between)

    /** channels, the most frames it holds, and the fill it aims for (frames; about two of the larger period) */
    void prepare (int numChannels, int capacityFrames, int targetFrames, double sampleRate)
    {
        channels = std::max (1, numChannels);
        int cap = 1024; while (cap < capacityFrames + 4 * kHalf) cap <<= 1;
        mask = cap - 1;
        data.assign ((size_t) channels, std::vector<float> ((size_t) cap, 0.0f));
        target = std::max (2 * kHalf, targetFrames);
        sr = sampleRate > 0 ? sampleRate : 48000.0;
        written.store (0); readFloor.store (0);
        readInt = 0; waitFrom = 0; frac = 0; ratio_ = 1; avgFill = target; primed = false;
        underruns.store (0); overruns.store (0); real.store (false);
        makeKernel();
    }
    int numChannels() const { return channels; }
    int capacity() const { return mask + 1; }
    int targetFill() const { return target; }

    // ---- the producer's thread ----
    /** n frames, src[ch] deinterleaved (srcChannels of them: a mono source goes to every channel, extra ones are left out) */
    void push (const float* const* src, int srcChannels, int n)
    {
        if (n <= 0) return;
        auto w = written.load (std::memory_order_relaxed);
        const auto room = (int64_t) capacity() - 2 * kHalf - (w - readFloor.load (std::memory_order_acquire));
        if (room < n) { overruns.fetch_add (1, std::memory_order_relaxed); n = (int) std::max<int64_t> (0, room); if (n == 0) return; }
        for (int c = 0; c < channels; ++c)
        {
            const float* s = srcChannels <= 0 || src == nullptr ? nullptr : src[srcChannels == 1 ? 0 : c];
            auto& d = data[(size_t) c];
            for (int i = 0; i < n; ++i) d[(size_t) ((w + i) & mask)] = (s != nullptr && (srcChannels == 1 || c < srcChannels)) ? s[i] : 0.0f;
        }
        written.store (w + n, std::memory_order_release);
    }
    /** n frames, interleaved with srcChannels per frame (null: silence) */
    void pushInterleaved (const float* src, int srcChannels, int n)
    {
        if (n <= 0) return;
        auto w = written.load (std::memory_order_relaxed);
        const auto room = (int64_t) capacity() - 2 * kHalf - (w - readFloor.load (std::memory_order_acquire));
        if (room < n) { overruns.fetch_add (1, std::memory_order_relaxed); n = (int) std::max<int64_t> (0, room); if (n == 0) return; }
        for (int c = 0; c < channels; ++c)
        {
            auto& d = data[(size_t) c];
            const int sc = srcChannels == 1 ? 0 : c;
            const bool have = src != nullptr && srcChannels > 0 && (srcChannels == 1 || c < srcChannels);
            for (int i = 0; i < n; ++i) d[(size_t) ((w + i) & mask)] = have ? src[(size_t) i * (size_t) srcChannels + (size_t) sc] : 0.0f;
        }
        written.store (w + n, std::memory_order_release);
    }

    // ---- the consumer's thread ----
    /** n frames into out[ch] (numOut of them; channels beyond the fifo's are left alone). False: silence (not primed, or ran dry) */
    bool pull (float* const* out, int numOut, int n)
    {
        const int64_t w = written.load (std::memory_order_acquire);
        auto silence = [&] { for (int c = 0; c < std::min (numOut, channels); ++c) if (out[c] != nullptr) std::memset (out[c], 0, sizeof (float) * (size_t) n); };
        if (! primed)
        {
            // wait for the target fill, then start on a whole sample (exact while the clocks agree)
            // (what came since it ran dry: never the old audio again)
            if (w - waitFrom < target + kHalf) { silence(); publishFloor (w - kHalf); return false; }
            readInt = w - target; frac = 0; ratio_ = 1; avgFill = target; primed = true;
        }
        // the fill (what is ahead of the read position), smoothed over about half a second
        const double fill = (double) (w - readInt) - frac;
        const double a = std::min (1.0, (double) n / (0.5 * sr));
        avgFill += a * (fill - avgFill);
        if (fill > (double) (capacity() - 4 * kHalf - n) || fill > 6.0 * target + 2 * n)
        {
            // far too much (the producer ran ahead, or the consumer stalled): back to the target
            overruns.fetch_add (1, std::memory_order_relaxed);
            readInt = w - target; frac = 0; avgFill = target; ratio_ = 1;
        }
        // within a quarter of the target either way: exactly 1 (bit for bit); beyond it, proportional (0.5 % at most)
        const double err = avgFill - target, dead = std::max (32.0, 0.25 * target);
        double r = 1.0;
        if (std::abs (err) > dead) r = 1.0 + std::clamp ((err - std::copysign (dead, err)) * (0.01 / (double) target), -0.005, 0.005);
        ratio_ = r;
        // enough ahead for n frames at this ratio and the kernel's right half?
        const double need = frac + (double) n * r + kHalf + 1;
        if ((double) (w - readInt) < need)
        {
            underruns.fetch_add (1, std::memory_order_relaxed);
            primed = false; waitFrom = w; silence(); publishFloor (w - kHalf); real.store (false, std::memory_order_relaxed);
            return false;
        }
        const bool exact = r == 1.0 && frac == 0.0;
        for (int c = 0; c < std::min (numOut, channels); ++c)
        {
            float* o = out[c]; if (o == nullptr) continue;
            const auto& d = data[(size_t) c];
            if (exact) { for (int i = 0; i < n; ++i) o[i] = d[(size_t) ((readInt + i) & mask)]; continue; }
            int64_t ip = readInt; double f = frac;
            for (int i = 0; i < n; ++i)
            {
                o[i] = interpolate (d, ip, f);
                f += r; const double whole = std::floor (f); ip += (int64_t) whole; f -= whole;
            }
        }
        // advance
        if (exact) readInt += n;
        else { double f = frac + (double) n * r; const double whole = std::floor (f); readInt += (int64_t) whole; frac = f - whole; }
        publishFloor (readInt - kHalf);
        real.store (true, std::memory_order_relaxed);
        return true;
    }
    /** start again (the consumer's thread, or while neither runs) */
    void resetConsumer() { primed = false; waitFrom = written.load(); }

    double ratio() const { return ratio_; }
    double fillLevel() const { return avgFill; }
    std::atomic<int> underruns { 0 }, overruns { 0 };
    std::atomic<bool> real { false };     // the last pull was real audio (not silence while waiting)

private:
    void publishFloor (int64_t f) { if (f > readFloor.load (std::memory_order_relaxed)) readFloor.store (f, std::memory_order_release); }
    void makeKernel()
    {
        kernel.assign ((size_t) (kPhases + 1) * (size_t) (2 * kHalf), 0.0f);
        auto bessel0 = [] (double x) { double s = 1, t = 1; for (int k = 1; k < 30; ++k) { t *= (x / (2 * k)) * (x / (2 * k)); s += t; } return s; };
        const double beta = 8.0, i0b = bessel0 (beta);
        for (int p = 0; p <= kPhases; ++p)
        {
            const double f = (double) p / kPhases;   // the fraction past the sample at tap index kHalf - 1
            for (int k = 0; k < 2 * kHalf; ++k)
            {
                // tap k reads x[ip + k - (kHalf - 1)]; its distance from the wanted position
                const double x = (double) (k - (kHalf - 1)) - f;
                double v;
                if (std::abs (x) < 1.0e-12) v = 1.0;
                else if (p == 0 || p == kPhases) v = 0.0;   // whole samples: exactly a unit impulse
                else
                {
                    const double s = std::sin (M_PI_ * x) / (M_PI_ * x);
                    const double u = x / (double) kHalf;
                    v = std::abs (u) >= 1.0 ? 0.0 : s * bessel0 (beta * std::sqrt (1.0 - u * u)) / i0b;
                }
                kernel[(size_t) p * (size_t) (2 * kHalf) + (size_t) k] = (float) v;
            }
        }
    }
    float interpolate (const std::vector<float>& d, int64_t ip, double f) const
    {
        const double pf = f * kPhases; const int p = std::min (kPhases - 1, (int) pf); const float t = (float) (pf - p);
        const float* k0 = kernel.data() + (size_t) p * (size_t) (2 * kHalf);
        const float* k1 = k0 + 2 * kHalf;
        float acc = 0;
        const int64_t base = ip - (kHalf - 1);
        for (int k = 0; k < 2 * kHalf; ++k)
        {
            const float h = k0[k] + t * (k1[k] - k0[k]);
            acc += h * d[(size_t) ((base + k) & mask)];
        }
        return acc;
    }
    static constexpr double M_PI_ = 3.14159265358979323846;

    int channels = 1, mask = 1023, target = 1024; double sr = 48000;
    std::vector<std::vector<float>> data;
    std::vector<float> kernel;
    std::atomic<int64_t> written { 0 }, readFloor { 0 };
    // the consumer's
    int64_t readInt = 0, waitFrom = 0; double frac = 0, ratio_ = 1, avgFill = 0; bool primed = false;
};
} // namespace um
