#pragma once
// umleitung — what every page shares: the model, the engine, the plug-ins; the look (Spreekbuis's: dark paper,
// rounded cards, orange for what is on, a navy header card; see third_party/faltung_ui's sb palette) and small helpers.
#include <faltung_ui/faltung_ui.h>
#include "../engine/Engine.h"
#include "../engine/PluginHost.h"
#include "../platform/DriverControl.h"
#include "../platform/Platform.h"

namespace um::ui
{
using namespace fal::ui;
namespace pal = fal::ui::palette;

struct Ctx
{
    Model& model; Engine& engine; PluginHost& plugins;
    std::function<void (int page, int sessionId)> show;      // go to a page (and a session)
    std::function<void (const juce::String&)> status;        // the line at the bottom
    std::function<void (int blockId)> openPlugin;            // a plug-in's own window
    std::function<void (int blockId)> watch;                 // the meters page looks at this block
};

enum Page { Sessions = 0, SystemEq, Devices, Meters, Recordings, Plugins, Settings, NumPages };
inline const char* pageName (int p) { static const char* n[] = { "sessions", "system eq", "virtual devices", "meters", "recordings", "plug-ins", "settings" }; return n[juce::jlimit (0, NumPages - 1, p)]; }
inline const char* pageCode (int p) { static const char* n[] = { "se1", "eq2", "vd3", "mt4", "rc5", "pl6", "st7" }; return n[juce::jlimit (0, NumPages - 1, p)]; }
inline const pal::Field& pageField (int p)
{
    switch (p)
    {
        case Sessions: return pal::fields::sky;      case SystemEq: return pal::fields::sage;     case Devices: return pal::fields::apricot;
        case Meters: return pal::fields::night;      case Recordings: return pal::fields::paperWarm; case Plugins: return pal::fields::periwinkle;
        default: return pal::fields::mist;
    }
}
inline Theme pageTheme (int p) { return themeOf (pageField (p)); }

/** the colour a block's group wears on the canvas (Spreekbuis's: blue sources, orange effects, yellow plug-ins,
    green outputs) */
inline juce::Colour groupColour (BlockType t)
{
    if (isSource (t)) return sb::blue;
    if (isSink (t)) return sb::ok;
    if (t == BlockType::Plugin) return sb::yellow;
    return sb::orange;
}
/** a card: the panel colour, a soft border, rounded */
inline void card (juce::Graphics& g, juce::Rectangle<float> r, juce::Colour fillC = sb::card, juce::Colour edgeC = sb::soft, float radius = 8.0f)
{
    g.setColour (fillC); g.fillRoundedRectangle (r, radius);
    g.setColour (edgeC); g.drawRoundedRectangle (r.reduced (0.75f), radius, 1.5f);
}

/** level (0..1 linear) to a meter's 0..1 (-60 … +6 db) */
inline float meterPos (float lin, float lo = -60.0f, float hi = 6.0f) { return juce::jlimit (0.0f, 1.0f, (dsp::gainToDb (lin) - lo) / (hi - lo)); }
inline juce::Colour meterColour (float db, juce::Colour ok)
{
    if (db > -0.5f) return juce::Colour (0xffee5a3e);
    if (db > -9.0f) return juce::Colour (0xffe3bf5f);
    return ok;
}
inline juce::String dbText (float db) { return db <= -119.0f ? juce::String ("-inf") : (db > 0 ? "+" : "") + juce::String (db, 1); }
inline juce::String timeText (double secs) { const int s = (int) secs; return juce::String (s / 3600) + ":" + juce::String ((s / 60) % 60).paddedLeft ('0', 2) + ":" + juce::String (s % 60).paddedLeft ('0', 2); }

/** a rounded box, outline or fill (once the faltung parallelogram) */
inline void skewBox (juce::Graphics& g, juce::Rectangle<float> r, juce::Colour c, bool fill, float skew = 0.35f, float stroke = 1.0f)
{
    auto p = skewRect (r, skew);
    g.setColour (c);
    if (fill) g.fillPath (p); else g.strokePath (p, juce::PathStrokeType (stroke));
}

/** a page: one colour field, a title with its code */
class PageBase : public juce::Component
{
public:
    PageBase (Ctx& c, int pg) : ctx (c), page (pg), theme (pageTheme (pg)) {}
    virtual void tick() {}                 // ~30 times a second while shown
    virtual void refresh() {}              // the model changed under it
    /** the page's header: a navy card (Spreekbuis's top card) with a small uppercase caption, the title and a line */
    void paintHeader (juce::Graphics& g, const juce::String& title, const juce::String& sub)
    {
        g.fillAll (theme.ground);
        auto r = juce::Rectangle<float> (16.0f, 10.0f, (float) getWidth() - 32.0f, 80.0f);
        g.setColour (theme.navy); g.fillRoundedRectangle (r, 8.0f);
        g.setColour (sb::ink.withAlpha (0.7f)); g.setFont (mono (10.5f)); g.drawText (juce::String (pageName (page)).toUpperCase(), 32, 18, 400, 14, juce::Justification::centredLeft);
        g.setColour (sb::ink); g.setFont (sans (26.0f, true)); g.drawText (title, 32, 32, getWidth() - 64, 32, juce::Justification::centredLeft, true);
        g.setColour (sb::ink.withAlpha (0.72f)); g.setFont (sans (13.0f)); g.drawText (sub, 32, 64, getWidth() - 64, 18, juce::Justification::centredLeft, true);
    }
    Ctx& ctx; int page; Theme theme;
    static constexpr int kTop = 100;
};
} // namespace um::ui
