// umleitung — the drift fifo (Windows' streams on one clock), checked without devices: two clocks simulated in one
// thread. Same clock: the output is the input, bit for bit, a fixed delay later. Clocks apart by up to ±0.3 %: no
// dropouts once it has settled, the ratio finds the difference, and a sine comes through clean (no clicks, low error).
// A producer that stops (a loopback while nothing plays) gives silence, and it starts again when the sound comes back.
#include <juce_core/juce_core.h>
#include "platform/common/DriftFifo.h"
#include <iostream>
#include <cmath>

using namespace um;
static int failures = 0;
static void check (bool ok, const juce::String& what) { std::cout << (ok ? "  ok   " : "  FAIL ") << what << "\n"; if (! ok) ++failures; }

struct Sim
{
    // producer: packets of P frames at rate sr * (1 + ppm); consumer: blocks of B at sr. Returns the consumer's output (ch 0)
    static std::vector<float> run (DriftFifo& f, double seconds, int P, int B, double drift, std::function<float (int64_t)> signal,
                                   std::function<bool (double)> producing = nullptr)
    {
        const double sr = 48000;
        std::vector<float> out; out.reserve ((size_t) (seconds * sr) + 4096);
        double tProd = 0, tCons = 0; int64_t produced = 0;
        std::vector<float> pk ((size_t) P * 2), ob ((size_t) B * 2);
        const double pPeriod = P / (sr * (1.0 + drift)), cPeriod = B / sr;
        while (tCons < seconds)
        {
            if (tProd <= tCons)
            {
                const bool on = ! producing || producing (tProd);
                for (int i = 0; i < P; ++i) { const float v = signal (produced + i); pk[(size_t) i * 2] = v; pk[(size_t) i * 2 + 1] = -v; }
                if (on) f.pushInterleaved (pk.data(), 2, P);
                produced += P; tProd += pPeriod;
            }
            else
            {
                float* o[2] = { ob.data(), ob.data() + B };
                f.pull (o, 2, B);
                out.insert (out.end(), ob.begin(), ob.begin() + B);
                tCons += cPeriod;
            }
        }
        return out;
    }
};

int main()
{
    std::cout << "the drift fifo\n";
    const double sr = 48000;
    // ---- same clock: exact
    {
        DriftFifo f; f.prepare (2, 1 << 14, 2048, sr);
        auto noise = [] (int64_t i) { return (float) ((double) ((i * 2654435761ull) % 65536) / 32768.0 - 1.0); };
        auto out = Sim::run (f, 5.0, 480, 512, 0.0, noise);
        // find the delay (the first nonzero output), then compare
        size_t first = 0; while (first < out.size() && out[first] == 0.0f) ++first;
        int64_t start = -1; for (int64_t k = 0; k < 8192 && start < 0; ++k) if (noise (k) == out[first]) start = k;
        bool exact = start >= 0; int64_t bad = 0;
        for (size_t i = first; i < out.size() && exact; ++i) if (out[i] != noise (start + (int64_t) (i - first))) { exact = false; bad = (int64_t) i; }
        check (exact, "same clock: bit for bit (from frame " + juce::String ((juce::int64) first) + (exact ? juce::String() : ", differs at " + juce::String ((juce::int64) bad)) + ")");
        check (f.underruns.load() == 0 && f.overruns.load() == 0, "same clock: no dropouts (" + juce::String (f.underruns.load()) + " / " + juce::String (f.overruns.load()) + ")");
        check (f.ratio() == 1.0, "same clock: the ratio is exactly 1");
    }
    // ---- clocks apart: no dropouts once settled, a clean sine (the residual of a two-sample sine predictor), the
    //      ratio finds the difference (inside the dead band it stays exactly 1: the fill moves until it leaves it)
    for (double drift : { 1.0e-4, -2.5e-4, 3.0e-3, -3.0e-3 })
    {
        DriftFifo f; f.prepare (2, 1 << 14, 2048, sr);
        const double hz = 997, secs = std::abs (drift) < 1.0e-3 ? 240.0 : 40.0;
        auto sine = [&] (int64_t i) { return (float) (0.5 * std::sin (2 * juce::MathConstants<double>::pi * hz * (double) i / (sr * (1.0 + drift)))); };
        int underAtHalf = 0, overAtHalf = 0;
        auto out = Sim::run (f, secs, 441, 256, drift, sine);
        (void) underAtHalf; (void) overAtHalf;
        // the last 10 s: x[n+1] - 2 cos(w) x[n] + x[n-1] is ~0 for a pure sine (w: the consumer's 997 Hz)
        const double cw = 2 * std::cos (2 * juce::MathConstants<double>::pi * hz / sr);
        double e2 = 0, x2 = 0, maxStep = 0;
        for (size_t i = (size_t) ((secs - 10) * sr); i + 1 < out.size(); ++i)
        {
            const double e = out[i + 1] - cw * out[i] + out[i - 1];
            e2 += e * e; x2 += (double) out[i] * out[i];
            maxStep = std::max (maxStep, (double) std::abs (out[i] - out[i - 1]));
        }
        const double resid = 20 * std::log10 (std::sqrt (e2 / std::max (1.0e-30, x2)));
        const double maxNatural = 0.5 * 2 * juce::MathConstants<double>::pi * hz / sr;
        const auto name = "drift " + juce::String (drift * 1.0e6, 0) + " ppm: ";
        check (resid < -60.0, name + "a clean sine (residual " + juce::String (resid, 1) + " dB)");
        check (maxStep < maxNatural * 1.01, name + "no clicks");
        check (std::abs (f.ratio() - (1.0 + drift)) < std::abs (drift) * 0.3, name + "ratio " + juce::String (f.ratio(), 6));
        check (f.underruns.load() == 0 && f.overruns.load() == 0, name + "no dropouts (" + juce::String (f.underruns.load()) + " / " + juce::String (f.overruns.load()) + ")");
    }
    // ---- a producer that stops and starts again
    {
        DriftFifo f; f.prepare (2, 1 << 14, 2048, sr);
        auto out = Sim::run (f, 6.0, 480, 512, 0.0, [] (int64_t) { return 0.25f; }, [] (double t) { return t < 2.0 || t > 3.0; });
        auto at = [&] (double t) { return out[(size_t) (t * sr)]; };
        check (at (1.5) == 0.25f && at (2.6) == 0.0f && at (4.5) == 0.25f, "a loopback that stops: silence, then sound again (" + juce::String (at (1.5)) + " " + juce::String (at (2.6)) + " " + juce::String (at (4.5)) + ")");
    }
    std::cout << (failures == 0 ? "all ok\n" : juce::String (failures) + " failed\n");
    return failures == 0 ? 0 : 1;
}
