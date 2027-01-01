// The look of Luftlinie (kit/LOOK.md), taken from Luftlinie's Source/ui/Theme.h: three flat dark fields, ink type and
// one orange; Inter for names and sentences, IBM Plex Mono for every number, label and status. Values that change
// flap through glyphs and settle left to right. Nothing slanted, nothing rounded but tags and the page counter.
// Sizes are type sizes in points (the numbers of LOOK.md and of the mac putz), not JUCE heights.
#pragma once
#include <juce_gui_basics/juce_gui_basics.h>
#include "BinaryData.h"
#include "Themes.h"
#include <unordered_map>

namespace putz::ui
{
namespace col
{
// dark: three dark fields, light type on all of them, dark type only on the orange
inline juce::Colour grey      { 0xff252321 };   // field A, the main field: side columns
inline juce::Colour paper     { 0xff1a1917 };   // field B, the second field: lists, boards
inline juce::Colour night     { 0xff0d0d0c };   // field C, the darkest: header, footer, where the work happens
inline juce::Colour ink       { 0xffe9e5dc };   // type on every field
inline juce::Colour orange    { 0xfff2a71d };
inline juce::Colour onOrange  { 0xff131311 };   // type on orange
inline juce::Colour dim       { 0xff716c66 };   // secondary type
inline juce::Colour dimInk    { 0xff8e8982 };   // column heads and labels
inline juce::Colour rule      { 0x21e9e5dc };   // hairline: ink at 13 %
inline juce::Colour headHover { 0xff2a2826 };   // a tab of the header strip under the pointer, the page counter
inline juce::Colour red       { 0xffe5484d };   // a warning, where data needs one
inline juce::Colour on (juce::Colour bg) { return bg == orange ? onOrange : ink; }

/// the theme all Bordwerkzeug apps share (kit/themes/THEMES.md); nothing: the colours above
inline std::optional<bord::Theme> shared;
inline void wear (const std::optional<bord::Theme>& t)
{
    static const std::array<juce::Colour, 11> own { grey, paper, night, ink, orange, onOrange, dim, dimInk, rule, headHover, red };
    shared = t;
    auto now = own;
    if (t)
    {
        const auto r = bord::themeRoles (*t);
        auto c = [] (bord::Rgb v) { return juce::Colour (0xff000000u | (juce::uint32) v); };
        now = { c (r.a), c (r.b), c (r.c), c (r.ink), c (r.accent), c (r.onAccent), c (r.soft), c (r.soft), c (r.ink).withAlpha (0.15f), c (r.a), c (r.bad) };
    }
    std::tie (grey, paper, night, ink, orange, onOrange, dim, dimInk, rule, headHover, red) = std::tuple_cat (now);
}
}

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
inline juce::Font sans (float pt, bool med = false) { return juce::Font (juce::FontOptions (med ? Fonts::get().sansMed : Fonts::get().sans).withPointHeight (pt)); }
inline juce::Font mono (float pt, bool light = false) { return juce::Font (juce::FontOptions (light ? Fonts::get().monoLight : Fonts::get().mono).withPointHeight (pt)); }
inline juce::Font monoMed (float pt) { return juce::Font (juce::FontOptions (Fonts::get().monoMed).withPointHeight (pt)); }
inline float width (const juce::Font& f, const juce::String& s) { return juce::GlyphArrangement::getStringWidth (f, s); }

inline double nowS() { return juce::Time::getMillisecondCounterHiRes() / 1000.0; }

// glyphs outside ASCII, spelled as bytes so that the source's encoding never matters
inline juce::String arrow()  { return juce::String::fromUTF8 ("\xe2\x86\x92"); }   // →
inline juce::String dots()   { return juce::String::fromUTF8 ("\xe2\x80\xa6"); }   // …
inline juce::String middot() { return juce::String::fromUTF8 ("\xc2\xb7"); }       // ·

// no motion: set for the offscreen pictures and when the system asks for reduced motion
inline bool& still() { static bool s = false; return s; }

// flap-board scramble: a changed value cycles through glyphs, settling left to right
class Scramble
{
public:
    juce::String get (const juce::String& key, const juce::String& target, double now)
    {
        auto& e = m[key];
        if (e.target != target)
        {
            const bool live = now - e.changed < 0.8;   // changing all the time (a live read-out): no flap
            e.from = e.shown.isEmpty() ? juce::String() : e.shown;
            e.target = target; e.t0 = live ? now - 10 : now;
            e.changed = now;
            if (e.first) { e.first = false; e.t0 = now - 10; }   // (what is there when a page opens does not flap)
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
        auto it = m.find (key);
        return it == m.end() || now - it->second.t0 > 0.12 + 0.025 * it->second.target.length() + 0.1;
    }
private:
    struct E { juce::String target, from, shown; double t0 = 0, changed = -100; bool first = true; };
    std::unordered_map<juce::String, E> m;
};

// the flap-board values of one component: it is repainted while one of them is still settling
class Flaps : private juce::Timer
{
public:
    explicit Flaps (juce::Component& c) : owner (c) {}
    juce::String get (const juce::String& key, const juce::String& text)
    {
        if (still() || text.length() > 40) return text;   // (a sentence does not flap)
        const double now = nowS();
        const auto s = scr.get (key, text, now);
        if (! scr.settled (key, now)) { moving = true; if (! isTimerRunning()) startTimerHz (30); }
        return s;
    }
private:
    void timerCallback() override
    {
        if (! moving) { stopTimer(); return; }
        moving = false; owner.repaint();
    }
    juce::Component& owner; Scramble scr; bool moving = false;
};

// ---- the small parts every page is made of ---------------------------------------------------------------------------
// a path or a name that does not fit keeps its two ends, more of the end (where paths differ)
inline juce::String middle (const juce::Font& f, const juce::String& s, float w)
{
    if (width (f, s) <= w) return s;
    int lo = 0, hi = s.length();
    auto cut = [&] (int n) { return s.substring (0, n / 3) + dots() + s.substring (s.length() - (n - n / 3)); };
    while (lo < hi)
    {
        const int n = (lo + hi + 1) / 2;
        if (width (f, cut (n)) <= w) lo = n; else hi = n - 1;
    }
    return cut (lo);
}

// a small lower-case label in dim ink, with an optional figure on the right and an optional hairline under it
inline void cap (juce::Graphics& g, juce::Rectangle<int> r, const juce::String& label, const juce::String& trailing = {}, bool ruled = false)
{
    const auto f = mono (10.0f).withExtraKerningFactor (0.02f);
    g.setFont (f); g.setColour (col::dimInk);
    const auto line = r.withHeight (14);
    const int tw = trailing.isEmpty() ? 0 : juce::roundToInt (width (f, trailing)) + 10;
    g.drawText (label, line.withTrimmedRight (tw), juce::Justification::centredLeft, true);
    if (tw > 0) g.drawText (trailing, line, juce::Justification::centredRight, false);
    if (ruled) { g.setColour (col::rule); g.fillRect (r.getX(), line.getBottom() + 5, r.getWidth(), 1); }
}

// a thin flat bar
inline void meter (juce::Graphics& g, juce::Rectangle<int> r, double value, juce::Colour fill = col::ink)
{
    const double v = juce::jlimit (0.0, 1.0, std::isfinite (value) ? value : 0.0);
    g.setColour (col::rule); g.fillRect (r);
    if (v > 0.002) { g.setColour (fill); g.fillRect (r.withWidth (juce::jmax (1, juce::roundToInt (r.getWidth() * v)))); }
}

// the tick: a small square, filled when on
inline void box (juce::Graphics& g, int x, int centreY, bool on, juce::Colour c = col::ink)
{
    const juce::Rectangle<int> r (x, centreY - 6, 12, 12);
    g.setColour (c);
    if (on) g.fillRect (r); else g.drawRect (r, 1);
}

// a figure: small label, big light number, an optional thin meter, a line of detail; returns the y under it
inline int stat (juce::Graphics& g, Flaps& flaps, juce::Rectangle<int> column, int y, const juce::String& label, const juce::String& value,
                 const juce::String& sub = {}, double meterValue = -1.0, float size = 24.0f)
{
    y += 14; cap (g, column.withY (y), label); y += 16;
    auto f = mono (size, true);
    while (size > 14.0f && width (f, value) > (float) column.getWidth()) { size -= 1.0f; f = mono (size, true); }
    const int h = juce::roundToInt (f.getHeight());
    g.setFont (f); g.setColour (col::ink);
    g.drawText (flaps.get (label, value), column.withY (y).withHeight (h), juce::Justification::centredLeft, false);
    y += h;
    if (meterValue >= 0.0) { y += 6; meter (g, column.withY (y).withHeight (3), meterValue); y += 3; }
    if (sub.isNotEmpty())
    {
        y += 6; g.setFont (mono (10.0f)); g.setColour (col::dimInk);
        g.drawText (sub, column.withY (y).withHeight (14), juce::Justification::centredLeft, true); y += 14;
    }
    return y;
}

// sentences, wrapped; returns the y under them
inline int sentences (juce::Graphics& g, juce::Rectangle<int> column, int y, const juce::String& text, const juce::Font& f, juce::Colour c, float leading = 0.0f)
{
    juce::AttributedString a; a.setJustification (juce::Justification::topLeft); a.setWordWrap (juce::AttributedString::byWord);
    a.setLineSpacing (leading); a.append (text, f, c);
    juce::TextLayout l; l.createLayout (a, (float) column.getWidth());
    l.draw (g, juce::Rectangle<float> ((float) column.getX(), (float) y, (float) column.getWidth(), l.getHeight() + 2.0f));
    return y + juce::roundToInt (std::ceil (l.getHeight()));
}
}
