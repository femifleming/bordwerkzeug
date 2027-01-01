#pragma once
// umleitung — seeing the sound: a meter bridge (any number of channels, peak + rms + hold + clip), vu meters (a ruler
// and its index, with a needle's ballistics),
// loudness (momentary, short-term, integrated against a target), a spectrum (fft, log frequency, peak hold), a
// spectrogram, a stereo field (goniometer + correlation) and a scope. They all read a block's running state
// (BlockRt: its LevelTap, ScopeFifo, Loudness) and repaint from the page's tick.
#include "Look.h"
#include <juce_dsp/juce_dsp.h>

namespace um::ui
{
/** looks at one block (it may come and go as the plan is rebuilt) */
struct Watched
{
    Engine* engine = nullptr; int blockId = 0;
    std::shared_ptr<BlockRt> rt() const { return engine && blockId ? engine->runtimeShared (blockId) : nullptr; }
};

// ---- the meter bridge -------------------------------------------------------------------------------------------
class MeterBridge : public juce::Component
{
public:
    MeterBridge() = default;
    Watched src; bool vertical = true, labels = true, compact = false;
    void tick()
    {
        auto rt = src.rt();
        const int n = rt ? std::min (rt->levels.channels.load(), dsp::LevelTap::kMax) : 0;
        if ((int) pk.size() != n) { pk.assign ((size_t) n, 0.0f); rm.assign ((size_t) n, 0.0f); hold.assign ((size_t) n, 0.0f); holdAge.assign ((size_t) n, 0); clip.assign ((size_t) n, false); }
        for (int c = 0; c < n; ++c)
        {
            const float p = rt->levels.takePeak (c), r = rt->levels.rms[(size_t) c].load();
            pk[(size_t) c] = std::max (p, pk[(size_t) c] * 0.86f);          // ~ 20 db/s fall at 30 hz
            rm[(size_t) c] = r > rm[(size_t) c] ? r : rm[(size_t) c] * 0.9f + r * 0.1f;
            if (p >= hold[(size_t) c]) { hold[(size_t) c] = p; holdAge[(size_t) c] = 0; } else if (++holdAge[(size_t) c] > 45) hold[(size_t) c] *= 0.95f;
            if (p >= 1.0f) clip[(size_t) c] = true;
        }
        repaint();
    }
    void mouseDown (const juce::MouseEvent&) override { std::fill (clip.begin(), clip.end(), false); std::fill (hold.begin(), hold.end(), 0.0f); }
    void paint (juce::Graphics& g) override
    {
        const int n = (int) pk.size();
        auto r = getLocalBounds().toFloat();
        if (n == 0) { g.setColour (col::dim); g.setFont (mono (10.0f)); g.drawFittedText ("no signal here (the session is off)", getLocalBounds().reduced (2, 0), juce::Justification::centred, 4, 1.0f); return; }
        const float scaleW = labels && ! compact ? 26.0f : 0.0f;
        auto area = r.withTrimmedLeft (scaleW).withTrimmedBottom (labels ? 14.0f : 0.0f);
        // thin bars: as wide as the room allows, never wider than 14 (a few channels stand at the left, by the scale)
        const float gap = n > 32 ? 1.0f : 2.0f, w = std::min (compact ? 12.0f : 14.0f, (area.getWidth() - gap * (n - 1)) / (float) n);
        // the scale
        if (scaleW > 0)
        {
            g.setFont (mono (9.0f));
            for (float d : { 6.0f, 0.0f, -6.0f, -12.0f, -18.0f, -24.0f, -36.0f, -48.0f, -60.0f })
            { const float y = area.getBottom() - area.getHeight() * meterPos (dsp::dbToGain (d)); g.setColour (col::dimInk); g.drawText (juce::String ((int) d), 0, (int) y - 6, (int) scaleW - 4, 12, juce::Justification::centredRight); hairlineH (g, area.getX(), y, area.getWidth()); }
        }
        for (int c = 0; c < n; ++c)
        {
            // flat bars: the peak faint, the rms full, a line where the peak was held, red at the top once it clipped
            auto bar = juce::Rectangle<float> (area.getX() + c * (w + gap), area.getY(), std::max (1.0f, w), area.getHeight());
            g.setColour (col::ink.withAlpha (0.08f)); g.fillRect (bar);
            const float hp = meterPos (pk[(size_t) c]), hr = meterPos (rm[(size_t) c]);
            g.setColour (meterColour (dsp::gainToDb (pk[(size_t) c]), col::ink).withMultipliedAlpha (0.45f)); g.fillRect (bar.withTop (bar.getBottom() - bar.getHeight() * hp));
            g.setColour (meterColour (dsp::gainToDb (rm[(size_t) c]), col::ink)); g.fillRect (bar.withTop (bar.getBottom() - bar.getHeight() * hr));
            const float hy = bar.getBottom() - bar.getHeight() * meterPos (hold[(size_t) c]);
            g.setColour (col::ink); g.fillRect (bar.getX(), hy, bar.getWidth(), 1.0f);
            if (clip[(size_t) c]) { g.setColour (col::red); g.fillRect (bar.withHeight (4.0f)); }
            if (labels && (n <= 32 || c % 4 == 0)) { g.setColour (col::dimInk); g.setFont (mono (9.0f)); g.drawText (juce::String (c + 1), (int) bar.getX() - 6, (int) area.getBottom() + 1, (int) bar.getWidth() + 12, 12, juce::Justification::centred); }
        }
    }
private:
    std::vector<float> pk, rm, hold; std::vector<int> holdAge; std::vector<bool> clip;
};

// ---- a vu (300 ms, -20 … +3 vu, 0 vu = -18 dbfs): the vu scale as a ruler, the needle its index ------------------
class VuMeter : public juce::Component
{
public:
    explicit VuMeter (int ch) : channel (ch) {}
    Watched src;
    void tick()
    {
        auto rt = src.rt();
        const float r = rt && channel < rt->levels.channels.load() ? rt->levels.rms[(size_t) channel].load() : 0.0f;
        // vu ballistics: a second-order response reaching 99 % in 300 ms (approximated at 30 frames a second)
        const float target = dsp::gainToDb (r * 1.41421356f) + 18.0f;   // sine rms → peak, then 0 vu = -18 dbfs
        vel += (target - pos) * 0.35f; vel *= 0.45f; pos += vel;
        pos = juce::jlimit (-25.0f, 6.0f, pos);
        repaint();
    }
    void paint (juce::Graphics& g) override
    {
        auto r = getLocalBounds().toFloat().reduced (6.0f, 4.0f);
        // the vu scale's own spacing (linear in voltage: wide at the top, crowded at the bottom), laid out flat
        auto at = [] (float vu) { return juce::jlimit (0.0f, 1.0f, (std::pow (10.0f, vu / 20.0f) - 0.1f) / (std::pow (10.0f, 0.15f) - 0.1f)); };
        // the name and the reading
        label_ (g, r.removeFromTop (14.0f));
        const bool over = pos > 0.0f;
        g.setColour (over ? col::red : col::ink); g.setFont (mono (std::min (30.0f, r.getHeight() * 0.42f), true));
        g.drawText (pos <= -24.5f ? juce::String ("--") : (pos > 0 ? "+" : "") + juce::String (pos, 1), r.removeFromTop (r.getHeight() * 0.5f), juce::Justification::centredLeft, false);
        // the ruler: a base line, a tick for every mark of a vu meter (red from 0 up), the index above it
        const float base = r.getBottom() - 14.0f, x0 = r.getX(), w = r.getWidth() - 1.0f;
        g.setColour (col::ink.withAlpha (0.55f)); g.fillRect (x0, base, w * at (0.0f), 1.0f);
        g.setColour (col::red); g.fillRect (x0 + w * at (0.0f), base, w - w * at (0.0f) + 1.0f, 1.0f);
        g.setFont (mono (9.0f));
        for (float vu : { -20.0f, -10.0f, -7.0f, -5.0f, -3.0f, -2.0f, -1.0f, 0.0f, 1.0f, 2.0f, 3.0f })
        {
            const float x = std::floor (x0 + w * at (vu));
            g.setColour (vu >= 0 ? col::red : col::ink.withAlpha (0.55f)); g.fillRect (x, base - 6.0f, 1.0f, 6.0f);
            g.setColour (vu >= 0 ? col::red : col::dimInk);
            g.drawText (juce::String ((int) std::abs (vu)), (int) x - 10, (int) base + 2, 20, 12, juce::Justification::centred);
        }
        const float ix = std::floor (x0 + w * at (pos));
        g.setColour (over ? col::red : col::ink); g.fillRect (ix, base - std::min (22.0f, r.getHeight() - 16.0f), 2.0f, std::min (22.0f, r.getHeight() - 16.0f) + 1.0f);
    }
    juce::String label;
private:
    void label_ (juce::Graphics& g, juce::Rectangle<float> r) const
    {
        ui::label (g, label, r.toNearestInt());
        ui::label (g, "vu", r.toNearestInt(), juce::Justification::centredRight);
    }
    int channel; float pos = -25.0f, vel = 0;
};

// ---- loudness -------------------------------------------------------------------------------------------------------
class LoudnessView : public juce::Component
{
public:
    LoudnessView() = default;
    Watched src; float target = -16.0f;   // podcasts / streaming
    void tick() { repaint(); }
    void mouseDown (const juce::MouseEvent&) override { if (auto rt = src.rt()) rt->loudness.reset(); }
    void paint (juce::Graphics& g) override
    {
        auto rt = src.rt();
        const float m = rt ? rt->loudness.momentary.load() : -120, s = rt ? rt->loudness.shortTerm.load() : -120, i = rt ? rt->loudness.integrated.load() : -120;
        auto r = getLocalBounds().toFloat();
        ui::label (g, juce::String (juce::CharPointer_UTF8 ("loudness (lufs) \xc2\xb7 target ")) + juce::String (target, 0) + juce::String (juce::CharPointer_UTF8 (" \xc2\xb7 click: reset")), r.removeFromTop (16.0f).toNearestInt());
        auto row = [&] (const juce::String& name, float v, juce::Rectangle<float> rr)
        {
            ui::label (g, name, rr.removeFromLeft (90.0f).toNearestInt());
            auto val = rr.removeFromRight (70.0f);
            g.setColour (col::ink); g.setFont (mono (std::min (18.0f, rr.getHeight() * 0.7f), true)); g.drawText (v <= -119 ? juce::String ("--") : juce::String (v, 1), val, juce::Justification::centredRight);
            // a thin flat bar; orange when it sits on the target (within 1 lu), fainter below it
            rr = rr.withSizeKeepingCentre (rr.getWidth() - 12.0f, std::min (6.0f, rr.getHeight() - 4.0f));
            g.setColour (col::ink.withAlpha (0.1f)); g.fillRect (rr);
            const float t = juce::jlimit (0.0f, 1.0f, (v + 50.0f) / 50.0f);
            g.setColour (std::abs (v - target) < 1.0f ? col::orange : v > target ? col::ink : col::ink.withAlpha (0.55f));
            g.fillRect (rr.withWidth (rr.getWidth() * t));
            const float tx = rr.getX() + rr.getWidth() * (target + 50.0f) / 50.0f; g.setColour (col::ink); g.fillRect (tx, rr.getY() - 4.0f, 1.0f, rr.getHeight() + 8.0f);
        };
        const float h = r.getHeight() / 3.0f;
        row ("momentary", m, r.removeFromTop (h)); row ("short-term", s, r.removeFromTop (h)); row ("integrated", i, r);
    }
};

// ---- the spectrum (and the spectrogram below it shares its fft) ------------------------------------------------------
class Spectrum : public juce::Component
{
public:
    Spectrum() : fft (kOrder), window ((size_t) kN, juce::dsp::WindowingFunction<float>::blackmanHarris) { mag.assign (kN / 2, -120.0f); peak.assign (kN / 2, -120.0f); }
    Watched src; bool showPeaks = true;
    std::vector<std::pair<float, float>> overlay;   // a curve (hz, db) drawn over it: the eq's
    static constexpr int kOrder = 13, kN = 1 << kOrder;
    double sampleRate() const { return src.engine ? std::max (8000.0, src.engine->sampleRate()) : 48000.0; }
    void tick()
    {
        auto rt = src.rt();
        if (rt)
        {
            std::vector<float> L ((size_t) kN), R ((size_t) kN); rt->scope.latest (L.data(), R.data(), kN);
            std::vector<float> buf ((size_t) kN * 2, 0.0f);
            for (int i = 0; i < kN; ++i) buf[(size_t) i] = 0.5f * (L[(size_t) i] + R[(size_t) i]);
            window.multiplyWithWindowingTable (buf.data(), (size_t) kN);
            fft.performFrequencyOnlyForwardTransform (buf.data(), true);
            for (int k = 0; k < kN / 2; ++k)
            {
                const float d = dsp::gainToDb (buf[(size_t) k] * 2.0f / (kN * 0.42f));
                mag[(size_t) k] = d > mag[(size_t) k] ? d : mag[(size_t) k] * 0.7f + d * 0.3f;
                peak[(size_t) k] = std::max (d, peak[(size_t) k] - 0.4f);
            }
            if (onFrame) onFrame (mag);
        }
        repaint();
    }
    std::function<void (const std::vector<float>&)> onFrame;
    float xOf (double hz) const { return (float) (std::log (hz / 20.0) / std::log (1000.0)) * (float) getWidth(); }
    double hzAt (float x) const { return 20.0 * std::pow (1000.0, x / std::max (1, getWidth())); }
    float yOf (float db) const { return (float) getHeight() * (1.0f - juce::jlimit (0.0f, 1.0f, (db - lo) / (hi - lo))); }
    float lo = -96.0f, hi = 6.0f; bool scale = true;
    void paint (juce::Graphics& g) override
    {
        auto r = getLocalBounds().toFloat();
        g.setColour (col::night); g.fillRect (r);
        g.setFont (mono (9.0f));
        if (scale)
        for (double f : { 20.0, 50.0, 100.0, 200.0, 500.0, 1000.0, 2000.0, 5000.0, 10000.0, 20000.0 })
        { const float x = xOf (f); hairlineV (g, x, 0.0f, r.getHeight()); g.setColour (col::dimInk); g.drawText (f >= 1000 ? juce::String (f / 1000, 0) + "k" : juce::String ((int) f), (int) x + 2, (int) r.getHeight() - 12, 30, 12, juce::Justification::centredLeft); }
        if (scale) for (float d = hi - 6.0f; d > lo; d -= 12.0f) { const float y = yOf (d); g.setColour (col::ink.withAlpha (0.08f)); g.fillRect (0.0f, y, r.getWidth(), 1.0f); g.setColour (col::dimInk); g.drawText (juce::String ((int) d), 2, (int) y, 30, 11, juce::Justification::centredLeft); }
        const double sr = sampleRate();
        auto path = [&] (const std::vector<float>& v)
        {
            juce::Path p; bool started = false;
            for (int x = 0; x < getWidth(); x += 2)
            {
                const double f0 = hzAt ((float) x), f1 = hzAt ((float) x + 2.0f);
                const int k0 = juce::jlimit (1, kN / 2 - 1, (int) (f0 / sr * kN)), k1 = juce::jlimit (k0, kN / 2 - 1, (int) (f1 / sr * kN));
                float m = -200; for (int k = k0; k <= k1; ++k) m = std::max (m, v[(size_t) k]);
                const float y = yOf (m);
                if (! started) { p.startNewSubPath ((float) x, y); started = true; } else p.lineTo ((float) x, y);
            }
            return p;
        };
        auto pm = path (mag);
        juce::Path fill = pm; fill.lineTo (r.getRight(), r.getBottom()); fill.lineTo (0.0f, r.getBottom()); fill.closeSubPath();
        g.setColour (col::ink.withAlpha (0.14f)); g.fillPath (fill);
        g.setColour (col::ink.withAlpha (0.85f)); g.strokePath (pm, juce::PathStrokeType (1.2f));
        if (showPeaks) { g.setColour (col::dim); g.strokePath (path (peak), juce::PathStrokeType (0.8f)); }
        if (! overlay.empty())
        {
            juce::Path c; bool st = false;
            for (auto& [hz, db] : overlay) { const float x = xOf (hz), y = (float) getHeight() * (0.5f - db / 48.0f); if (! st) { c.startNewSubPath (x, y); st = true; } else c.lineTo (x, y); }
            g.setColour (col::ink); g.strokePath (c, juce::PathStrokeType (2.0f));
        }
    }
private:
    juce::dsp::FFT fft; juce::dsp::WindowingFunction<float> window; std::vector<float> mag, peak;
};

class Spectrogram : public juce::Component
{
public:
    Spectrogram() = default;
    double sampleRate = 48000;
    float floorDb = -100.0f; bool linear = false; int speed = 2;   // the settings page's: speed in half pixels a frame
    void push (const std::vector<float>& mag)
    {
        if (speed == 1 && (skip = ! skip)) return;
        const int step = std::max (1, speed / 2);
        if (getWidth() <= 0 || getHeight() <= 0) return;
        if (img.getWidth() != getWidth() || img.getHeight() != getHeight()) { img = juce::Image (juce::Image::RGB, getWidth(), getHeight(), true); juce::Graphics (img).fillAll (heat (0.0f)); }
        if (img.getWidth() <= step) return;
        img.moveImageSection (0, 0, step, 0, img.getWidth() - step, img.getHeight());
        const int n = (int) mag.size();
        for (int y = 0; y < img.getHeight(); ++y)
        {
            const double up = 1.0 - (double) y / img.getHeight(), hz = linear ? 20.0 + 19980.0 * up : 20.0 * std::pow (1000.0, up);
            const int k = juce::jlimit (0, n - 1, (int) (hz / sampleRate * n * 2));
            const float t = juce::jlimit (0.0f, 1.0f, (mag[(size_t) k] - floorDb) / -floorDb);
            for (int x = img.getWidth() - step; x < img.getWidth(); ++x) img.setPixelAt (x, y, heat (t));
        }
        repaint();
    }
    static juce::Colour heat (float t)
    {
        const float p = t * 5.0f; const int i = juce::jlimit (0, 4, (int) p);
        return col::heat[i].interpolatedWith (col::heat[i + 1], p - (float) i);
    }
    void paint (juce::Graphics& g) override { g.drawImageAt (img, 0, 0); g.setColour (col::stripInk.withAlpha (0.55f)); g.setFont (labelFont (9.0f)); g.drawText ("spectrogram", 4, 2, 120, 12, juce::Justification::centredLeft); }
private:
    juce::Image img; bool skip = false;
};

// ---- stereo field: goniometer (mid up, side across) and correlation --------------------------------------------------
class Goniometer : public juce::Component
{
public:
    Goniometer() = default;
    Watched src;
    void tick()
    {
        auto rt = src.rt();
        pts.clear();
        if (rt)
        {
            constexpr int n = 2048; std::vector<float> L (n), R (n); rt->scope.latest (L.data(), R.data(), n);
            double lr = 0, ll = 0, rr = 0;
            for (int i = 0; i < n; ++i) { pts.push_back ({ (R[(size_t) i] - L[(size_t) i]) * 0.7071f, (L[(size_t) i] + R[(size_t) i]) * 0.7071f }); lr += L[(size_t) i] * R[(size_t) i]; ll += L[(size_t) i] * L[(size_t) i]; rr += R[(size_t) i] * R[(size_t) i]; }
            const float c = (ll > 1.0e-9 && rr > 1.0e-9) ? (float) (lr / std::sqrt (ll * rr)) : 0.0f;
            corr = corr * 0.8f + c * 0.2f;
        }
        repaint();
    }
    void paint (juce::Graphics& g) override
    {
        auto r = getLocalBounds().toFloat();
        auto bar = r.removeFromBottom (18.0f);
        const float s = std::min (r.getWidth(), r.getHeight()) * 0.5f - 4.0f; const auto c = r.getCentre();
        g.setColour (col::line); g.drawLine (c.x - s, c.y, c.x + s, c.y); g.drawLine (c.x, c.y - s, c.x, c.y + s);
        g.drawLine (c.x - s * 0.7071f, c.y - s * 0.7071f, c.x + s * 0.7071f, c.y + s * 0.7071f); g.drawLine (c.x + s * 0.7071f, c.y - s * 0.7071f, c.x - s * 0.7071f, c.y + s * 0.7071f);
        g.setFont (mono (9.0f)); g.setColour (col::dimInk); g.drawText ("l", (int) (c.x - s * 0.72f) - 10, (int) (c.y - s * 0.72f) - 12, 10, 10, juce::Justification::centred); g.drawText ("r", (int) (c.x + s * 0.72f), (int) (c.y - s * 0.72f) - 12, 10, 10, juce::Justification::centred);
        g.setColour (col::ink.withAlpha (0.6f));
        for (auto& p : pts) { const float x = c.x + juce::jlimit (-1.0f, 1.0f, p.x) * s, y = c.y - juce::jlimit (-1.0f, 1.0f, p.y) * s; g.fillRect (x, y, 1.5f, 1.5f); }
        // correlation: -1 (out of phase, red) … +1 (mono): its name and number, then a thin bar from the middle
        ui::label (g, "correlation " + juce::String (corr, 2), bar.removeFromLeft (118.0f).toNearestInt());
        bar = bar.withSizeKeepingCentre (bar.getWidth() - 8.0f, 4.0f);
        g.setColour (col::ink.withAlpha (0.1f)); g.fillRect (bar);
        const float cx = bar.getCentreX(), x = cx + bar.getWidth() * 0.5f * corr;
        g.setColour (corr < 0 ? col::red : col::ink); g.fillRect (juce::Rectangle<float>::leftTopRightBottom (std::min (cx, x), bar.getY(), std::max (cx, x), bar.getBottom()));
        g.setColour (col::ink); g.fillRect (cx, bar.getY() - 3.0f, 1.0f, bar.getHeight() + 6.0f);
    }
    float corr = 0;
private:
    std::vector<juce::Point<float>> pts;
};

// ---- scope: the waveform, triggered on a rising zero crossing ------------------------------------------------------
class Scope : public juce::Component
{
public:
    Scope() = default;
    Watched src; int span = 1024;
    void tick()
    {
        auto rt = src.rt(); L.assign ((size_t) span, 0.0f); R.assign ((size_t) span, 0.0f);
        if (rt)
        {
            const int n = span * 3; std::vector<float> a ((size_t) n), b ((size_t) n); rt->scope.latest (a.data(), b.data(), n);
            int start = n - span; for (int i = n - span - 1; i > span; --i) if (a[(size_t) i - 1] < 0 && a[(size_t) i] >= 0) { start = i - span / 2; break; }
            start = juce::jlimit (0, n - span, start);
            for (int i = 0; i < span; ++i) { L[(size_t) i] = a[(size_t) (start + i)]; R[(size_t) i] = b[(size_t) (start + i)]; }
        }
        repaint();
    }
    void paint (juce::Graphics& g) override
    {
        auto r = getLocalBounds().toFloat();
        hairlineH (g, r.getX(), r.getCentreY(), r.getWidth());
        auto draw = [&] (const std::vector<float>& v, juce::Colour c)
        {
            juce::Path p; for (int i = 0; i < (int) v.size(); ++i) { const float x = r.getX() + r.getWidth() * i / (float) std::max (1, (int) v.size() - 1), y = r.getCentreY() - juce::jlimit (-1.0f, 1.0f, v[(size_t) i]) * r.getHeight() * 0.45f; if (i == 0) p.startNewSubPath (x, y); else p.lineTo (x, y); }
            g.setColour (c); g.strokePath (p, juce::PathStrokeType (1.2f));
        };
        draw (R, col::dim); draw (L, col::ink);
        ui::label (g, juce::String (juce::CharPointer_UTF8 ("scope \xc2\xb7 l (bright) r (dim)")), { 4, 2, 200, 12 });
    }
private:
    std::vector<float> L, R;
};
} // namespace um::ui
