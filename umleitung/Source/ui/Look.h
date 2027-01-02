#pragma once
// umleitung — what every page shares: the model, the engine, the plug-ins; the look (Bordwerkzeug's: three flat fields,
// hairlines, Inter and IBM Plex Mono, one orange; Theme.h and Controls.h) and small helpers.
#include "Controls.h"
#include "../engine/Engine.h"
#include "../engine/PluginHost.h"
#include "../platform/DriverControl.h"
#include "../platform/Platform.h"

namespace um::ui
{
struct Ctx
{
    Model& model; Engine& engine; PluginHost& plugins;
    std::function<void (int page, int sessionId)> show;      // go to a page (and a session)
    std::function<void (const juce::String&)> status;        // a line shown for a moment
    std::function<void (int blockId)> openPlugin;            // a plug-in's own window
    std::function<void (int blockId)> watch;                 // the meters page looks at this block
};

enum Page { Sessions = 0, SystemEq, Devices, Meters, Recordings, Plugins, Settings, NumPages };
inline const char* pageName (int p) { static const char* n[] = { "sessions", "system eq", "virtual devices", "meters", "recordings", "plug-ins", "settings" }; return n[juce::jlimit (0, NumPages - 1, p)]; }
inline const char* pageCode (int p) { static const char* n[] = { "se1", "eq2", "vd3", "mt4", "rc5", "pl6", "st7" }; return n[juce::jlimit (0, NumPages - 1, p)]; }
/** the field a page lies on: the deepest where the work happens (the canvas, the meters), the second for the boards
    (devices, recordings, plug-ins), the main one for the panels of controls (the system eq, settings) */
inline juce::Colour pageField (int p)
{
    switch (p)
    {
        case Sessions: case Meters: return col::night;
        case Devices: case Recordings: case Plugins: return col::paper;
        default: return col::grey;
    }
}

/** the kinds of blocks, as the legend draws them: a source is a filled square, an effect a half-filled one, an output
    an empty one */
enum class Kind { source, effect, output };
inline Kind kindOf (BlockType t) { return isSource (t) ? Kind::source : isSink (t) ? Kind::output : Kind::effect; }
inline void kindMark (juce::Graphics& g, juce::Rectangle<float> r, Kind k, juce::Colour c)
{
    g.setColour (c);
    if (k == Kind::source) g.fillRect (r);
    else { g.drawRect (r, 1.0f); if (k == Kind::effect) g.fillRect (r.withTrimmedLeft (r.getWidth() * 0.5f)); }
}

/** level (0..1 linear) to a meter's 0..1 (-60 … +6 db) */
inline float meterPos (float lin, float lo = -60.0f, float hi = 6.0f) { return juce::jlimit (0.0f, 1.0f, (dsp::gainToDb (lin) - lo) / (hi - lo)); }
/** a meter's colour: red at the top (clipping), full above -9 db, a little quieter below */
inline juce::Colour meterColour (float db, juce::Colour ok)
{
    if (db > -0.5f) return col::red;
    if (db > -9.0f) return ok;
    return ok.withMultipliedAlpha (0.72f);
}
inline juce::String dbText (float db) { return db <= -119.0f ? juce::String ("-inf") : (db > 0 ? "+" : "") + juce::String (db, 1); }
inline juce::String timeText (double secs) { const int s = (int) secs; return juce::String (s / 3600) + ":" + juce::String ((s / 60) % 60).paddedLeft ('0', 2) + ":" + juce::String (s % 60).paddedLeft ('0', 2); }

/** a page: one flat field, its headline (typed in) with a line under it */
class PageBase : public juce::Component
{
public:
    PageBase (Ctx& c, int pg) : ctx (c), page (pg) {}
    virtual void tick() {}                 // ~30 times a second while shown
    virtual void refresh() {}              // the model changed under it
    juce::Colour field() const { return pageField (page); }
    /** the page's field, its headline (Inter, typed in with a block cursor) and the line under it: a sentence in
        Inter, or a status (counts, states) in Plex Mono; right: how far the headline's column reaches (the sessions
        page keeps a panel beside it) */
    void paintHeader (juce::Graphics& g, const juce::String& title, const juce::String& sub, int right = -1, bool status = false)
    {
        g.fillAll (field());
        const int w = (right < 0 ? getWidth() : right) - 2 * kPad;
        const double now = nowS();
        head.set (title, now);
        const auto f = sans (26.0f);
        const auto shown = head.shown (now);
        g.setColour (col::ink); g.setFont (f);
        g.drawText (shown, kPad, 12, w, 32, juce::Justification::centredLeft, true);
        if (head.cursor (now))
        {
            const float x = (float) kPad + std::min ((float) w - 14.0f, width (f, shown)) + 3.0f;
            g.fillRect (x, 15.0f, 13.0f, 26.0f);
        }
        g.setColour (col::dimInk); g.setFont (status ? mono (11.0f) : sans (12.5f));
        g.drawText (sub, kPad, 46, w, 17, juce::Justification::centredLeft, true);
    }
    /** the headline is still being typed: the page wants repainting */
    void tickHeader() { if (head.busy (nowS())) repaint (0, 0, getWidth(), kTop); }
    Ctx& ctx; int page;
    Typewriter head;
    static constexpr int kTop = 72;    // where a page's own things begin, under its headline
    static constexpr int kPad = 20;    // the page's margin
};
} // namespace um::ui
