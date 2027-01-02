#pragma once
// umleitung — the look (Bordwerkzeug's): three flat fields, ink and one orange; a grotesk (Inter) for names, headlines
// and sentences, a monospace (IBM Plex Mono) for every number, unit, label and status. No borders, no shadows, no
// rounded panels, nothing slanted: areas are told apart by their field colour and by hairlines.
// Motion: flap-scrambled values, typewriter headlines with a block cursor, measuring overlays (dotted orange frames
// with handles and tags) that glide to whatever is under the pointer.
#include <juce_gui_basics/juce_gui_basics.h>
#include "BinaryData.h"
#include "Themes.h"
#include <unordered_map>

namespace um::ui
{
namespace col
{
// dark (the default): three dark fields, light type on all of them, dark type only on the orange.
// light: the same three fields in paper tones, dark type. setDark() swaps them.
inline juce::Colour grey     { 0xff252321 };   // field A, the main one: side columns, panels
inline juce::Colour paper    { 0xff1a1917 };   // field B, the second: lists, boards
inline juce::Colour night    { 0xff0d0d0c };   // field C, the deepest: where the work happens
inline juce::Colour ink      { 0xffe9e5dc };   // type on every field
inline juce::Colour dim      { 0xff716c66 };   // secondary type
inline juce::Colour dimInk   { 0xff8e8982 };   // column heads and labels
inline juce::Colour line     { 0x21e9e5dc };   // the hairline: ink at 13 % (16 % in light)
inline juce::Colour orange   { 0xfff2a71d };   // the one accent: "this one"
inline juce::Colour onOrange { 0xff131311 };   // type on orange
inline juce::Colour red      { 0xffe5484d };   // a warning, where data needs it (clipping, recording)
inline juce::Colour strip    { 0xff0d0d0c };   // the header and footer strips: near-black in dark and in light
inline juce::Colour stripInk { 0xffe9e5dc };
inline juce::Colour stripDim { 0xff8e8982 };
inline juce::Colour stripFaint { 0xff716c66 };
inline juce::Colour stripField { 0xff2e2c29 };   // the page counter's
// the spectrogram: the deepest field for silence, up through the greys to ink; only the loudest turns orange
inline juce::Colour heat[] { juce::Colour (0xff0d0d0c), juce::Colour (0xff252321), juce::Colour (0xff716c66), juce::Colour (0xffb9b4ab), juce::Colour (0xffe9e5dc), juce::Colour (0xfff2a71d) };
inline bool dark = true;
inline juce::Colour on (juce::Colour bg) { return bg == orange ? onOrange : ink; }
}

/** the suite's shared theme (kit/themes/THEMES.md); none: the app's own look */
inline std::optional<bord::Theme> theme;
/** the palette: the shared theme's while there is one, otherwise dark (the default) or light */
inline void setDark (bool d)
{
    col::dark = d;
    col::grey   = juce::Colour (d ? 0xff252321 : 0xffb5aea9);
    col::paper  = juce::Colour (d ? 0xff1a1917 : 0xffd3cec6);
    col::night  = juce::Colour (d ? 0xff0d0d0c : 0xffedeae2);
    col::ink    = juce::Colour (d ? 0xffe9e5dc : 0xff131311);
    col::dim    = juce::Colour (d ? 0xff716c66 : 0xff7a746f);
    col::dimInk = juce::Colour (d ? 0xff8e8982 : 0xff5c5854);
    col::line   = col::ink.withAlpha (d ? 0.13f : 0.16f);
    static const std::vector<juce::Colour> own { col::orange, col::onOrange, col::red, col::strip, col::stripInk, col::stripDim, col::stripFaint, col::stripField };
    static const std::vector<juce::Colour> ownHeat (std::begin (col::heat), std::end (col::heat));
    auto fixed = own; auto heat = ownHeat;
    if (theme)
    {
        const auto r = bord::themeRoles (*theme);
        auto c = [] (bord::Rgb x) { return juce::Colour (0xff000000u | (juce::uint32) x); };
        col::grey = c (r.a); col::paper = c (r.b); col::night = c (r.c);
        col::ink = c (r.ink); col::dim = c (r.dim); col::dimInk = c (r.soft);
        col::line = col::ink.withAlpha (r.dark ? 0.13f : 0.16f);
        fixed = { c (r.accent), c (r.onAccent), c (r.bad), col::night, col::ink, col::dimInk, col::dimInk, col::grey };
        heat = { col::night, col::night.interpolatedWith (col::ink, 0.12f), col::dim, col::dimInk, col::ink, c (r.accent) };
    }
    int i = 0; for (auto* k : { &col::orange, &col::onOrange, &col::red, &col::strip, &col::stripInk, &col::stripDim, &col::stripFaint, &col::stripField }) *k = fixed[(size_t) i++];
    std::copy (heat.begin(), heat.end(), std::begin (col::heat));
}
inline bool isDark() { return col::dark; }

/** motion: off when the system asks for less of it (values and headlines then simply appear) */
inline bool motion = true;
/** a still frame (the screenshots): everything settled, the headline's cursor shown */
inline bool still = false;
/** the system's "reduce motion" setting (Motion.cpp) */
bool systemReducesMotion();

struct Fonts
{
    juce::Typeface::Ptr sans, sansMed, mono, monoLight, monoMed;
    Fonts()
    {
        sans = juce::Typeface::createSystemTypefaceFor (BinaryData::InterRegular_ttf, BinaryData::InterRegular_ttfSize);
        sansMed = juce::Typeface::createSystemTypefaceFor (BinaryData::InterMedium_ttf, BinaryData::InterMedium_ttfSize);
        mono = juce::Typeface::createSystemTypefaceFor (BinaryData::IBMPlexMonoRegular_ttf, BinaryData::IBMPlexMonoRegular_ttfSize);
        monoLight = juce::Typeface::createSystemTypefaceFor (BinaryData::IBMPlexMonoLight_ttf, BinaryData::IBMPlexMonoLight_ttfSize);
        monoMed = juce::Typeface::createSystemTypefaceFor (BinaryData::IBMPlexMonoMedium_ttf, BinaryData::IBMPlexMonoMedium_ttfSize);
    }
    static Fonts& get() { static Fonts f; return f; }
};
inline juce::Font sans (float h, bool med = false) { return juce::Font (juce::FontOptions (med ? Fonts::get().sansMed : Fonts::get().sans).withHeight (h)); }
inline juce::Font mono (float h, bool light = false) { return juce::Font (juce::FontOptions (light ? Fonts::get().monoLight : Fonts::get().mono).withHeight (h)); }
inline juce::Font monoMed (float h) { return juce::Font (juce::FontOptions (Fonts::get().monoMed).withHeight (h)); }
inline float width (const juce::Font& f, const juce::String& s) { return juce::GlyphArrangement::getStringWidth (f, s); }

inline double nowS() { return juce::Time::getMillisecondCounterHiRes() / 1000.0; }

// flap-board scramble: a changed value cycles through glyphs, settling left to right
class Scramble
{
public:
    juce::String get (const juce::String& key, const juce::String& target, double now)
    {
        if (! motion || still) return target;
        auto& e = m[key];
        if (e.target != target)
        {
            const bool live = now - e.changed < 0.8;   // changing all the time (a live read-out): no flap
            e.from = e.shown.isEmpty() ? juce::String() : e.shown;
            e.target = target; e.t0 = live ? now - 10 : now;
            e.changed = now;
            if (e.first) { e.first = false; e.t0 = now - 0.15; }
        }
        const double age = now - e.t0;
        if (age > 0.12 + 0.025 * target.length() + 0.1) { e.shown = target; return target; }
        static const char* pool = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+-/";
        juce::String out;
        const int len = std::max (target.length(), e.from.length());
        for (int i = 0; i < len; ++i)
        {
            const double settle = 0.12 + 0.025 * i;
            const juce::juce_wchar tc = i < target.length() ? target[i] : ' ';
            if (age >= settle || tc == ' ') out += tc;
            else
            {
                const int k = (int) (juce::Random::getSystemRandom().nextInt (43));
                out += (juce::juce_wchar) pool[k];
            }
        }
        e.shown = out.trimEnd();
        return out;
    }
    bool settled (const juce::String& key, double now) const
    {
        if (! motion || still) return true;
        auto it = m.find (key);
        return it == m.end() || now - it->second.t0 > 0.12 + 0.025 * it->second.target.length() + 0.1;
    }
    void prune (size_t max) { if (m.size() > max) m.clear(); }
private:
    struct E { juce::String target, from, shown; double t0 = 0, changed = -100; bool first = true; };
    std::unordered_map<juce::String, E> m;
};

// typewriter: reveals a headline at ~28 chars/s with a block cursor, which blinks for a while after
class Typewriter
{
public:
    void set (const juce::String& s, double now) { if (s != text) { text = s; t0 = now; } }
    juce::String shown (double now) const { return (! motion || still) ? text : text.substring (0, (int) std::min<double> (text.length(), (now - t0) * 28.0)); }
    bool cursor (double now) const
    {
        if (still) return true;
        if (! motion) return false;
        const double done = t0 + text.length() / 28.0;
        if (now < done) return true;
        return now - done < 1.6 && std::fmod (now - done, 0.5) < 0.25;
    }
    /** still typing or blinking: the headline wants repainting */
    bool busy (double now) const { return motion && ! still && now - (t0 + text.length() / 28.0) < 1.7; }
    juce::String text; double t0 = -100;
};

// a value that glides
struct Glide
{
    float v = 0; bool init = false;
    float to (float target, float k) { if (! init || ! motion || still) { v = target; init = true; } v += (target - v) * k; return v; }
};
struct RectGlide
{
    juce::Rectangle<float> r; bool init = false;
    juce::Rectangle<float> to (juce::Rectangle<float> t, float k)
    {
        if (! init || r.isEmpty() || ! motion || still) { r = t; init = true; return r; }
        r = { r.getX() + (t.getX() - r.getX()) * k, r.getY() + (t.getY() - r.getY()) * k,
              r.getWidth() + (t.getWidth() - r.getWidth()) * k, r.getHeight() + (t.getHeight() - r.getHeight()) * k };
        return r;
    }
};

inline void dottedRect (juce::Graphics& g, juce::Rectangle<float> r, juce::Colour c, float dash = 2.0f)
{
    g.setColour (c);
    const float d[] = { dash, dash };
    juce::Path p; p.addRectangle (r);
    juce::Path out;
    juce::PathStrokeType (1.0f).createDashedStroke (out, p, d, 2);
    g.fillPath (out);
}
inline void dashedLine (juce::Graphics& g, juce::Line<float> l, juce::Colour c, float on = 3, float off = 3, float w = 1)
{
    g.setColour (c);
    const float d[] = { on, off };
    g.drawDashedLine (l, d, 2, w);
}
inline void handle (juce::Graphics& g, float x, float y, juce::Colour c, float s = 5)
{
    g.setColour (col::paper); g.fillRect (x - s / 2, y - s / 2, s, s);
    g.setColour (c); g.drawRect (x - s / 2, y - s / 2, s, s, 1.0f);
}
// small filled tag with mono text ("2 ch", "peq"); anchor = left-middle
inline juce::Rectangle<float> tag (juce::Graphics& g, const juce::String& s, float x, float y, juce::Colour bg, juce::Colour fg, float h = 13)
{
    const auto f = monoMed (h * 0.72f);
    const float w = width (f, s) + h * 0.6f;
    juce::Rectangle<float> r (x, y - h / 2, w, h);
    g.setColour (bg); g.fillRect (r);
    g.setColour (fg); g.setFont (f);
    g.drawText (s, r, juce::Justification::centred, false);
    return r;
}

// the measuring overlay of the specimen reel: dotted frame, eight handles, a tag at the right
inline void measure (juce::Graphics& g, juce::Rectangle<float> r, const juce::String& label, juce::Colour c = col::orange)
{
    if (r.isEmpty()) return;
    dottedRect (g, r, c);
    for (float fx : { 0.0f, 0.5f, 1.0f })
        for (float fy : { 0.0f, 0.5f, 1.0f })
            if (! (juce::exactlyEqual (fx, 0.5f) && juce::exactlyEqual (fy, 0.5f)))
                handle (g, r.getX() + r.getWidth() * fx, r.getY() + r.getHeight() * fy, c, 4.5f);
    if (label.isNotEmpty()) tag (g, label, r.getRight() + 5, r.getCentreY(), c, col::on (c));
}

/** a hairline (1 px, ink at 13 %) */
inline void hairlineH (juce::Graphics& g, float x, float y, float w) { g.setColour (col::line); g.fillRect (x, y, w, 1.0f); }
inline void hairlineV (juce::Graphics& g, float x, float y, float h) { g.setColour (col::line); g.fillRect (x, y, 1.0f, h); }
/** a small lower-case label or column head (Plex Mono, dim ink, letter-spaced a little) */
inline juce::Font labelFont (float h = 10.0f) { return mono (h).withExtraKerningFactor (0.04f); }
inline void label (juce::Graphics& g, const juce::String& s, juce::Rectangle<int> r, juce::Justification j = juce::Justification::centredLeft)
{
    g.setColour (col::dimInk); g.setFont (labelFont()); g.drawText (s, r, j, true);
}
/** a toggle as a small square: filled when on, empty when off */
inline void square (juce::Graphics& g, float x, float y, float s, bool on, juce::Colour c)
{
    g.setColour (c);
    if (on) g.fillRect (x, y, s, s); else g.drawRect (x, y, s, s, 1.0f);
}
} // namespace um::ui
