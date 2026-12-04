#pragma once
// umleitung — the system eq's controls, made for precision: straight faders and rulers (nothing slanted), every
// value in a flat field you can click and type into, shift-drag for fine steps and cmd-drag for finer still, double-click
// to reset; a response plot with an exact scale and a readout under the mouse; a table of parametric bands with
// every number typed; a table of speakers.
#include "Widgets.h"

namespace um::ui
{
/** a number you can click and type: shows text, edits in place */
class ValueBox : public juce::Component
{
public:
    ValueBox() { addChildComponent (ed); ed.setFont (mono (11.0f)); ed.setJustification (juce::Justification::centredRight);
        ed.setColour (juce::TextEditor::outlineColourId, col::orange);
        ed.onReturnKey = [this] { commit(); }; ed.onFocusLost = [this] { commit(); }; ed.onEscapeKey = [this] { ed.setVisible (false); }; }
    void setText (const juce::String& t) { text = t; repaint(); }
    std::function<void (const juce::String&)> onTyped;
    bool centred = false;   // (under a fader: the number in the middle; in a row or a table: on the right)
    void paint (juce::Graphics& g) override
    {
        // a flat deep field with the number in it; orange under the pointer (click to type)
        const bool hot = isMouseOver();
        g.setColour (hot ? col::orange : col::night); g.fillRect (getLocalBounds());
        g.setColour (hot ? col::onOrange : col::ink); g.setFont (mono (getWidth() < 46 ? 9.0f : 11.0f)); g.drawText (text, getLocalBounds().reduced (getWidth() < 46 ? 1 : 5, 0), centred || getWidth() < 46 ? juce::Justification::centred : juce::Justification::centredRight, false);
    }
    void mouseEnter (const juce::MouseEvent&) override { repaint(); }
    void mouseExit (const juce::MouseEvent&) override { repaint(); }
    void resized() override { ed.setBounds (getLocalBounds()); }
    void mouseDown (const juce::MouseEvent&) override { ed.setText (text.upToFirstOccurrenceOf (" ", false, false), false); ed.setVisible (true); ed.grabKeyboardFocus(); ed.selectAll(); }
private:
    void commit() { if (! ed.isVisible()) return; ed.setVisible (false); if (onTyped) onTyped (ed.getText()); }
    juce::String text; juce::TextEditor ed;
};

/** a straight horizontal slider with a typed value: label · a ruler with its index · the value's field */
class PreciseSlider : public juce::Component
{
public:
    PreciseSlider (juce::String l, double lo, double hi, double def, int decimals, juce::String unit)
        : label (std::move (l)), min (lo), max (hi), defaultValue (def), places (decimals), units (std::move (unit))
    {
        addAndMakeVisible (box);
        box.onTyped = [this] (const juce::String& s) { if (s.trim().isNotEmpty()) set (s.getDoubleValue(), true); };
        value = def; box.setText (format());
    }
    double get() const { return value; }
    void set (double v, bool notify)
    {
        v = juce::jlimit (min, max, std::round (v * std::pow (10.0, places)) / std::pow (10.0, places));
        value = v; box.setText (format()); repaint();
        if (notify && onChange) onChange (v);
    }
    std::function<void (double)> onChange;
    int labelW = 92, boxW = 96;
    void resized() override { box.setBounds (getWidth() - boxW, 1, boxW, getHeight() - 2); }
    juce::Rectangle<float> track() const { return { (float) labelW, getHeight() * 0.5f - 2.0f, (float) (getWidth() - labelW - boxW - 12), 4.0f }; }
    float xOf (double v) const { auto t = track(); return t.getX() + t.getWidth() * (float) ((v - min) / (max - min)); }
    void paint (juce::Graphics& g) override
    {
        g.setColour (col::ink); g.setFont (sans (13.0f)); g.drawText (label, 0, 0, labelW - 6, getHeight(), juce::Justification::centredLeft, true);
        // a ruler: the base line, a tick every tenth (the origin's taller), a thin bar from the origin to the value,
        // and the index (orange while it is dragged)
        const auto t = track();
        const float base = std::floor (t.getCentreY() + 4.0f);
        g.setColour (col::ink.withAlpha (0.4f)); g.fillRect (t.getX(), base, t.getWidth(), 1.0f);
        for (int i = 0; i <= 10; ++i) g.fillRect (std::floor (t.getX() + (t.getWidth() - 1.0f) * (float) i / 10.0f), base - 3.0f, 1.0f, 3.0f);
        const double origin = (min < 0 && max > 0) ? 0.0 : min;
        const float x0 = xOf (origin), x1 = xOf (value);
        if (min < 0 && max > 0) g.fillRect (std::floor (x0), base - 7.0f, 1.0f, 7.0f);
        g.setColour (col::ink.withAlpha (0.75f)); g.fillRect (juce::Rectangle<float>::leftTopRightBottom (std::min (x0, x1), base - 2.0f, std::max (x0, x1), base));
        g.setColour (dragging ? col::orange : col::ink); g.fillRect (std::floor (x1) - 1.0f, base - 11.0f, 2.0f, 12.0f);
    }
    void mouseDown (const juce::MouseEvent& e) override { dragStart = value; lastX = e.position.x; dragging = true; repaint(); if (e.getNumberOfClicks() > 1) set (defaultValue, true); }
    void mouseUp (const juce::MouseEvent&) override { dragging = false; repaint(); }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        // a pixel is a step of the track; shift: a tenth of that; cmd: a hundredth
        const double per = (max - min) / std::max (40.0f, track().getWidth()) * (e.mods.isCommandDown() ? 0.01 : e.mods.isShiftDown() ? 0.1 : 1.0);
        set (value + (e.position.x - lastX) * per, true); lastX = e.position.x;
    }
    void mouseWheelMove (const juce::MouseEvent& e, const juce::MouseWheelDetails& w) override { const double step = std::pow (10.0, -places) * (e.mods.isShiftDown() ? 1.0 : 10.0); set (value + (w.deltaY > 0 ? step : -step), true); }
private:
    juce::String format() const { return juce::String (value, places) + (units.isNotEmpty() ? " " + units : juce::String()); }
    juce::String label; double min, max, defaultValue; int places; juce::String units; double value = 0, dragStart = 0; float lastX = 0; bool dragging = false;
    ValueBox box;
};

/** the graphic eq: a straight vertical fader per band, its value typed in the box under it */
class FaderBank : public juce::Component
{
public:
    explicit FaderBank (juce::ValueTree b) : block (b) { rebuild(); }
    void rebuild()
    {
        boxes.clear();
        const auto g = Model::graphicBands (block);
        for (size_t i = 0; i < g.size(); ++i)
        {
            auto bx = std::make_unique<ValueBox>(); bx->centred = true; bx->setText (juce::String (g[i], 2));
            bx->onTyped = [this, i] (const juce::String& s) { if (s.trim().isNotEmpty()) set ((int) i, (float) s.getDoubleValue()); };
            addAndMakeVisible (*bx); boxes.push_back (std::move (bx));
        }
        resized(); repaint();
    }
    float range = 12.0f;   // ± db shown
    void resized() override { const int n = (int) boxes.size(); if (n == 0) return; const float w = getWidth() / (float) n; for (int i = 0; i < n; ++i) boxes[(size_t) i]->setBounds ((int) (i * w) + 1, getHeight() - 22, (int) w - 2, 20); }
    float colW() const { return getWidth() / (float) std::max<size_t> (1, boxes.size()); }
    /** 31.5, 125, 1.25k, 10k, 20k */
    static juce::String freqLabel (float hz)
    {
        if (hz < 1000) return std::fmod (hz, 1.0f) != 0 ? juce::String (hz, 1) : juce::String ((int) hz);
        auto t = juce::String (hz / 1000.0f, 2);
        if (t.contains (".")) t = t.trimCharactersAtEnd ("0").trimCharactersAtEnd (".");
        return t + "k";
    }
    juce::Rectangle<float> lane() const { return { 0.0f, 16.0f, (float) getWidth(), (float) getHeight() - 16.0f - 40.0f }; }
    float yOf (float db) const { auto l = lane(); return l.getCentreY() - db / range * l.getHeight() * 0.5f; }
    void paint (juce::Graphics& g) override
    {
        const auto gains = Model::graphicBands (block); const auto& f = dsp::graphicCentres ((int) gains.size());
        auto l = lane();
        g.setFont (mono (9.0f));
        for (float d = -range; d <= range + 0.01f; d += range / 4.0f) { g.setColour (col::ink.withAlpha (d == 0 ? 0.45f : 0.12f)); g.fillRect (0.0f, std::floor (yOf (d)), (float) getWidth(), 1.0f); }
        for (size_t i = 0; i < gains.size(); ++i)
        {
            // a lane, a flat block from zero to the gain, a flat handle; the one being dragged is orange
            const bool active = held && (int) i == band;
            const float x = std::floor (colW() * (i + 0.5f)), y = yOf (juce::jlimit (-range, range, gains[i]));
            const float bw = std::max (2.0f, std::floor (colW() * 0.32f)), hw = std::max (4.0f, std::floor (colW() * 0.56f));
            hairlineV (g, x, l.getY(), l.getHeight());
            g.setColour (active ? col::orange : col::ink.withAlpha (0.32f)); g.fillRect (juce::Rectangle<float>::leftTopRightBottom (x - bw * 0.5f, std::min (y, yOf (0)), x + bw * 0.5f, std::max (y, yOf (0))));
            g.setColour (active ? col::orange : col::ink); g.fillRect (x - hw * 0.5f, std::floor (y) - 1.0f, hw, 3.0f);
            g.setColour (col::dimInk); g.drawText (freqLabel (f[i]), (int) (x - colW() * 0.5f), getHeight() - 38, (int) colW(), 14, juce::Justification::centred);
        }
        g.setColour (col::dimInk); g.drawText ("+" + juce::String ((int) range) + " db", 2, 0, 60, 14, juce::Justification::centredLeft);
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        band = juce::jlimit (0, (int) boxes.size() - 1, (int) (e.x / colW()));
        startDb = Model::graphicBands (block)[(size_t) band]; startY = e.position.y; held = true; repaint();
        if (e.getNumberOfClicks() > 1) set (band, 0.0f);
    }
    void mouseUp (const juce::MouseEvent&) override { held = false; repaint(); }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (band < 0) return;
        const float perPx = range * 2.0f / lane().getHeight() * (e.mods.isCommandDown() ? 0.01f : e.mods.isShiftDown() ? 0.1f : 1.0f);
        set (band, startDb - (e.position.y - startY) * perPx);
    }
    void mouseWheelMove (const juce::MouseEvent& e, const juce::MouseWheelDetails& w) override { const int i = juce::jlimit (0, (int) boxes.size() - 1, (int) (e.x / colW())); set (i, Model::graphicBands (block)[(size_t) i] + (w.deltaY > 0 ? 1 : -1) * (e.mods.isShiftDown() ? 0.01f : 0.1f)); }
    std::function<void()> onEdit;
private:
    void set (int i, float v)
    {
        auto g = Model::graphicBands (block); if (i < 0 || i >= (int) g.size()) return;
        g[(size_t) i] = juce::jlimit (-24.0f, 24.0f, std::round (v * 100.0f) / 100.0f);
        block.setProperty (ids::bands, Model::graphicText (g), nullptr);
        boxes[(size_t) i]->setText (juce::String (g[(size_t) i], 2)); repaint(); if (onEdit) onEdit();
    }
    juce::ValueTree block; std::vector<std::unique_ptr<ValueBox>> boxes; int band = -1; float startDb = 0, startY = 0; bool held = false;
};

/** the response. Bold: the stage this mode edits (its bands' points sit on it; each parametric band's own shape filled
    lightly behind). Thin: everything you hear, every eq stage that is on plus the preamp, when it differs. Both as the
    filters really do it: the exact filters follow the ideal curve, the light ones the matched biquads. The spectrum of
    what comes out behind; the values under the mouse. The curves are worked out when something changes, not per frame. */
class ResponsePlot : public juce::Component
{
public:
    explicit ResponsePlot (Engine& e) : engine (e) { addAndMakeVisible (spectrum); spectrum.setInterceptsMouseClicks (false, false); spectrum.scale = false; spectrum.showPeaks = false; }
    std::vector<juce::ValueTree> stages;   // every eq stage in the chain (graphic, parametric, correction): their sum is what you hear
    juce::ValueTree own;                   // the stage this mode edits (drawn bold); none: only the sum
    juce::ValueTree editable;              // a parametric stage whose points can be dragged (own, in parametric / correction)
    float range = 12.0f;
    std::function<void()> onEdit;
    std::function<void (int)> onSelect;
    int selected = -1;
    void setSelected (int i) { selected = i; repaint(); }
    void resized() override { spectrum.setBounds (getLocalBounds()); cacheKey.clear(); }
    void tick() { spectrum.tick(); repaint(); }
    void watch (int blockId) { spectrum.src = { &engine, blockId }; }
    double fs() const { return engine.sampleRate() > 0 ? engine.sampleRate() : 48000.0; }
    float xOf (double hz) const { return (float) (std::log (hz / 10.0) / std::log (2400.0)) * (float) getWidth(); }   // 10 hz … 24 khz
    double hzAt (float x) const { return 10.0 * std::pow (2400.0, x / std::max (1, getWidth())); }
    float yOf (double db) const { return (float) getHeight() * (0.5f - (float) db / (range * 2.2f)); }
    double dbAt (float y) const { return (0.5 - y / std::max (1.0, (double) getHeight())) * range * 2.2; }
    /** the sum of every stage that is on (what you hear), at a frequency */
    double totalDb (double hz, int ch) const
    {
        double d = 0;
        for (auto& b : stages) if (b.isValid() && ! (bool) b[ids::bypass]) d += stageDb (Engine::bandsOf (b), hz, ch) + (double) b[ids::db];
        return d;
    }
    /** where a band's point sits: bells, shelves and the tilt at their gain; the others on the bold curve */
    juce::Point<float> pointOf (const PeqBand& b, int index)
    {
        refresh();
        const bool hasGain = b.shape <= 2 || b.shape == 8;
        double db = b.db;
        if (! hasGain) { const int i = juce::jlimit (0, std::max (0, (int) ownL.size() - 1), (int) std::lround (xOf (b.freq) / kStep)); db = ownL.empty() ? 0.0 : ownL[(size_t) i]; }
        juce::ignoreUnused (index);
        return { xOf (b.freq), yOf (juce::jlimit ((double) -range * 1.08, (double) range * 1.08, db)) };
    }
    void paintOverChildren (juce::Graphics& g) override
    {
        refresh();
        const float w = (float) getWidth(), h = (float) getHeight();
        g.setFont (mono (9.0f));
        for (double f : { 10.0, 20.0, 50.0, 100.0, 200.0, 500.0, 1000.0, 2000.0, 5000.0, 10000.0, 20000.0 })
        { const float x = std::floor (xOf (f)); hairlineV (g, x, 0.0f, h); g.setColour (col::dimInk); g.drawText (f >= 1000 ? juce::String ((int) (f / 1000)) + "k" : juce::String ((int) f), (int) x + 3, (int) h - 13, 40, 12, juce::Justification::centredLeft); }
        for (double d = -range; d <= range + 0.001; d += range / 4.0)
        { const float y = std::floor (yOf (d)); g.setColour (col::ink.withAlpha (std::abs (d) < 1.0e-9 ? 0.45f : 0.12f)); g.fillRect (0.0f, y, w, 1.0f); g.setColour (col::dimInk); g.drawText ((d > 0 ? "+" : "") + juce::String (d, range < 6 ? 2 : 1) + " db", 3, (int) y - 12, 70, 11, juce::Justification::centredLeft); }
        auto pathOf = [&] (const std::vector<double>& v)
        {
            juce::Path p;
            for (size_t i = 0; i < v.size(); ++i) { const float x = (float) i * kStep, y = yOf (juce::jlimit (-range * 1.5, range * 1.5, v[i])); if (i == 0) p.startNewSubPath (x, y); else p.lineTo (x, y); }
            return p;
        };
        // each parametric band's own shape, lightly; the selected one's in orange
        for (size_t k = 0; k < perBand.size(); ++k)
        {
            auto p = pathOf (perBand[k]); p.lineTo (w, yOf (0.0)); p.lineTo (0.0f, yOf (0.0)); p.closeSubPath();
            g.setColour ((int) k == selected ? col::orange.withAlpha (0.4f) : col::ink.withAlpha (0.1f)); g.fillPath (p);
        }
        // everything you hear, when it isn't the bold curve
        const bool hasOwn = own.isValid();
        if (! hasOwn || sumDiffers)
        {
            g.setColour (col::ink.withAlpha (hasOwn ? 0.5f : 1.0f)); g.strokePath (pathOf (allL), juce::PathStrokeType (hasOwn ? 1.3f : 2.0f));
            if (hasOwn) { g.setColour (col::dimInk); g.setFont (mono (9.5f)); g.drawText (juce::String (juce::CharPointer_UTF8 ("thin: all you hear \xe2\x80\x94 ")) + others, (int) w - 520, 4, 514, 12, juce::Justification::centredRight); }
        }
        if (hasOwn)
        {
            const bool off = (bool) own[ids::bypass];
            auto p = pathOf (ownL);
            if (off) { juce::Path d; const float dash[] = { 6.0f, 5.0f }; juce::PathStrokeType (2.0f).createDashedStroke (d, p, dash, 2); g.setColour (col::ink.withAlpha (0.45f)); g.fillPath (d); g.setColour (col::dimInk); g.setFont (mono (9.5f)); g.drawText ("this stage is off", 8, 4, 200, 12, juce::Justification::centredLeft); }
            else { g.setColour (col::ink); g.strokePath (p, juce::PathStrokeType (2.0f)); }
            if (ownDiffersLR)
            {
                juce::Path d; const float dash[] = { 5.0f, 4.0f }; juce::PathStrokeType (1.6f).createDashedStroke (d, pathOf (ownR), dash, 2);
                g.setColour (col::ink.withAlpha (0.8f)); g.fillPath (d); g.setColour (col::dimInk); g.setFont (mono (9.5f));
                g.drawText (juce::CharPointer_UTF8 ("left \xe2\x80\x94  right - -"), (int) w - 150, 18, 146, 12, juce::Justification::centredRight);
            }
        }
        // the points of the editable stage: flat squares with their number; the selected one orange, with its tag
        if (editable.isValid())
        {
            auto bands = Model::peqBands (editable);
            for (int i = 0; i < (int) bands.size(); ++i)
            {
                const auto& b = bands[(size_t) i]; const auto pt = pointOf (b, i); const float r = i == selected ? 8.0f : 7.0f;
                const auto box = juce::Rectangle<float> (std::floor (pt.x - r), std::floor (pt.y - r), r * 2, r * 2);
                g.setColour (i == selected ? col::orange : col::night); g.fillRect (box);
                if (i != selected) { g.setColour (b.on ? col::ink : col::dim); g.drawRect (box, 1.0f); }
                g.setColour (i == selected ? col::onOrange : b.on ? col::ink : col::dim); g.setFont (monoMed (9.0f)); g.drawText (juce::String (i + 1), box, juce::Justification::centred);
                if (i == selected)
                {
                    const juce::String t = juce::String (i + 1) + "  " + peqShapeName (b.shape) + "  " + juce::String (b.freq, b.freq < 100 ? 1 : 0) + " hz"
                                         + (b.shape <= 2 || b.shape == 8 ? "  " + juce::String (b.db >= 0 ? "+" : "") + juce::String (b.db, 2) + " db" : juce::String()) + "  q " + juce::String (b.q, 2);
                    const float tw = width (monoMed (10.0f), t) + 10.0f;
                    const float tx = juce::jlimit (0.0f, std::max (0.0f, w - tw), pt.x + 13.0f), ty = juce::jlimit (8.0f, h - 10.0f, pt.y - 18.0f);
                    tag (g, t, tx, ty, col::orange, col::onOrange, 14.0f);
                }
            }
            if (bands.empty()) { g.setColour (col::dimInk); g.setFont (mono (11.0f)); g.drawText ("double-click the curve to add a band", getLocalBounds().withTrimmedTop (getHeight() / 2 - 30).removeFromTop (20), juce::Justification::centred); }
        }
        // the readout under the mouse: a guide through the pointer, the values in a flat ink tag
        if (hover.x >= 0)
        {
            const double hz = hzAt ((float) hover.x);
            const size_t i = (size_t) juce::jlimit (0, std::max (0, (int) allL.size() - 1), (int) std::lround (hover.x / kStep));
            auto sdb = [] (double v) { return (v >= 0 ? "+" : "") + juce::String (v, 2) + " db"; };
            juce::String t = juce::String (hz, hz < 100 ? 2 : hz < 1000 ? 1 : 0) + " hz   ";
            if (hasOwn && i < ownL.size()) { t << "this stage " << sdb (ownL[i]); if (sumDiffers && i < allL.size()) t << "   all " << sdb (allL[i]); }
            else if (i < allL.size()) t << sdb (allL[i]);
            g.setColour (col::ink.withAlpha (0.3f)); g.fillRect ((float) hover.x, 0.0f, 1.0f, h);
            tag (g, t, 6.0f, h > 60 ? h - 26.0f : 12.0f, col::ink, col::night, 15.0f);
        }
    }
    /** the point nearest the mouse (within 12 px), the selected one first when they overlap */
    int hit (juce::Point<int> p)
    {
        if (! editable.isValid()) return -1;
        auto bands = Model::peqBands (editable);
        int best = -1; float bestD = 12.0f;
        for (int i = 0; i < (int) bands.size(); ++i)
        {
            const float d = pointOf (bands[(size_t) i], i).getDistanceFrom (p.toFloat()) - (i == selected ? 0.5f : 0.0f);
            if (d < bestD || (d <= bestD && i > best)) { best = i; bestD = d; }
        }
        return best;
    }
    void mouseMove (const juce::MouseEvent& e) override { hover = e.getPosition(); repaint(); }
    void mouseExit (const juce::MouseEvent&) override { hover = { -1, -1 }; repaint(); }
    void mouseDown (const juce::MouseEvent& e) override
    {
        selected = hit (e.getPosition());
        if (selected >= 0) { auto b = Model::peqBands (editable)[(size_t) selected]; startHz = b.freq; startDb = b.db; startPos = e.position; }
        else if (editable.isValid() && e.getNumberOfClicks() > 1)
        {
            // a bell where you clicked, at the gain where you clicked
            auto v = Model::peqBands (editable); PeqBand b; b.freq = std::round (hzAt (e.position.x)); b.db = juce::jlimit (-30.0, 30.0, std::round (dbAt (e.position.y) * 10.0) / 10.0); b.q = 1.0; v.push_back (b);
            selected = (int) v.size() - 1; startHz = b.freq; startDb = b.db; startPos = e.position; store (v);
        }
        if (onSelect) onSelect (selected);
        repaint();
    }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (selected < 0) return;
        auto v = Model::peqBands (editable); if (selected >= (int) v.size()) return;
        const double fine = e.mods.isCommandDown() ? 0.01 : e.mods.isShiftDown() ? 0.1 : 1.0;
        const auto d = (e.position - startPos) * (float) fine;
        auto& b = v[(size_t) selected];
        b.freq = std::round (juce::jlimit (1.0, fs() * 0.499, hzAt (xOf (startHz) + d.x)) * 100.0) / 100.0;
        if (b.shape <= 2 || b.shape == 8) b.db = juce::jlimit (-30.0, 30.0, std::round (dbAt (yOf (startDb) + d.y) * 100.0) / 100.0);
        store (v);
    }
    void mouseWheelMove (const juce::MouseEvent& e, const juce::MouseWheelDetails& w) override
    {
        int i = hit (e.getPosition()); if (i < 0) i = selected; if (i < 0) return;
        auto v = Model::peqBands (editable); if (i >= (int) v.size()) return;
        v[(size_t) i].q = juce::jlimit (0.05, 50.0, v[(size_t) i].q * std::pow (e.mods.isShiftDown() ? 1.02 : 1.15, w.deltaY > 0 ? 1.0 : -1.0)); store (v);
    }
private:
    static constexpr float kStep = 2.0f;   // a value every 2 px
    bool analog() const { for (auto& b : stages) if (b.isValid() && ((bool) b[ids::exact] || (bool) b[ids::linear])) return true; return false; }
    double stageDb (const std::vector<dsp::Band>& bands, double hz, int ch) const { return analog() ? dsp::analogDb (bands, hz, ch) : dsp::digitalDb (bands, fs(), hz, ch); }
    std::vector<double> curveOf (const std::vector<dsp::Band>& bands, int ch, bool useAnalog) const
    {
        const size_t n = (size_t) std::max (2, (int) (getWidth() / kStep) + 1);
        std::vector<double> v (n, 0.0);
        if (bands.empty()) return v;
        if (useAnalog) { for (size_t i = 0; i < n; ++i) v[i] = dsp::analogDb (bands, hzAt ((float) i * kStep), ch); return v; }
        const auto bank = dsp::designBank (bands, fs(), 2);
        const auto& ks = bank[(size_t) juce::jlimit (0, 1, ch)];
        for (size_t i = 0; i < n; ++i) { const double hz = hzAt ((float) i * kStep); double d = 0; for (auto& k : ks) d += dsp::magnitudeDb (k, fs(), hz); v[i] = d; }
        return v;
    }
    static juce::String roleName (const juce::ValueTree& b)
    {
        const auto r = b[ids::role].toString();
        return r == "graphic" ? juce::String (Model::graphicCount (b) >= 31 ? "graphic (31)" : "graphic (10)") : r == "tone" ? juce::String ("parametric") : r == "correction" ? juce::String ("room correction") : r;
    }
    /** work the curves out again when a stage, the size or the rate changed */
    void refresh()
    {
        juce::String key; key << getWidth() << "x" << getHeight() << "@" << fs() << "|" << (own.isValid() ? (int) own[ids::id] : -1);
        for (auto& b : stages) if (b.isValid()) key << "|" << b[ids::bands].toString() << "/" << (double) b[ids::db] << "/" << (int) (bool) b[ids::bypass] << (int) (bool) b[ids::exact] << (int) (bool) b[ids::linear] << "/" << Model::graphicCount (b);
        if (key == cacheKey) return;
        cacheKey = key;
        const bool an = analog();
        const size_t n = (size_t) std::max (2, (int) (getWidth() / kStep) + 1);
        allL.assign (n, 0.0); allR.assign (n, 0.0); ownL.assign (n, 0.0); ownR.assign (n, 0.0); perBand.clear();
        juce::StringArray also;
        for (auto& b : stages)
        {
            if (! b.isValid()) continue;
            const auto bands = Engine::bandsOf (b);
            const double gain = (double) b[ids::db];
            const bool on = ! (bool) b[ids::bypass];
            const bool isOwn = own.isValid() && b == own;
            if (on || isOwn)
            {
                const auto l = curveOf (bands, 0, an), r = curveOf (bands, 1, an);
                if (on) for (size_t i = 0; i < n; ++i) { allL[i] += l[i] + gain; allR[i] += r[i] + gain; }
                if (isOwn) { ownL = l; ownR = r; }
            }
            if (on && ! isOwn && ! bands.empty()) also.add (roleName (b));
            if (on && std::abs (gain) > 1.0e-9) also.add ((b[ids::role].toString() == "tone" ? juce::String ("preamp ") : roleName (b) + " gain ") + (gain > 0 ? "+" : "") + juce::String (gain, 2) + " db");
        }
        if (editable.isValid()) for (auto& p : Model::peqBands (editable))
        {
            dsp::Band x; x.shape = p.shape; x.freq = p.freq; x.db = p.db; x.q = p.q; x.on = p.on; x.slope = p.slope; x.kind = p.kind; x.ch = 0;
            perBand.push_back (x.on ? curveOf ({ x }, 0, an) : std::vector<double> (n, 0.0));
        }
        others = also.joinIntoString (", ");
        sumDiffers = false; ownDiffersLR = false;
        for (size_t i = 0; i < n; ++i) { if (std::abs (allL[i] - ownL[i]) > 0.01 || (bool) own[ids::bypass]) sumDiffers = true; if (std::abs (ownL[i] - ownR[i]) > 1.0e-6) ownDiffersLR = true; }
        if (! own.isValid()) sumDiffers = true;
    }
    void store (const std::vector<PeqBand>& v) { editable.setProperty (ids::bands, Model::peqText (v), nullptr); repaint(); if (onEdit) onEdit(); }
    Engine& engine; Spectrum spectrum; juce::Point<int> hover { -1, -1 };
    double startHz = 1000, startDb = 0; juce::Point<float> startPos;
    juce::String cacheKey, others; std::vector<double> allL, allR, ownL, ownR; std::vector<std::vector<double>> perBand; bool sumDiffers = false, ownDiffersLR = false;
};

/** a parametric eq block's curve (the session's inspector): the response plot on that one block, as the filters
    really do it at the engine's rate; drag a point, wheel for q, double-click for a new band, right-click a point for its
    shape, on / off, remove */
class CurveEditor : public ResponsePlot
{
public:
    CurveEditor (juce::ValueTree b, Engine& e) : ResponsePlot (e), block (b)
    {
        stages = { b }; own = b; editable = b; watch ((int) b[ids::id]); range = 24.0f;
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        const int i = hit (e.getPosition());
        if (e.mods.isPopupMenu() && i >= 0)
        {
            setSelected (i);
            auto v = Model::peqBands (block);
            juce::PopupMenu m; for (int s = 0; s < kPeqShapes; ++s) m.addItem (s + 1, peqShapeName (s), true, v[(size_t) i].shape == s);
            m.addSeparator(); m.addItem (100, v[(size_t) i].on ? "switch off" : "switch on"); m.addItem (101, "remove");
            m.showMenuAsync (juce::PopupMenu::Options(), [this, i] (int r)
            {
                auto w = Model::peqBands (block); if (i >= (int) w.size()) return;
                if (r >= 1 && r <= kPeqShapes) w[(size_t) i].shape = r - 1; else if (r == 100) w[(size_t) i].on = ! w[(size_t) i].on; else if (r == 101) { w.erase (w.begin() + i); selected = -1; } else return;
                block.setProperty (ids::bands, Model::peqText (w), nullptr); repaint(); if (onEdit) onEdit();
            });
            return;
        }
        ResponsePlot::mouseDown (e);
    }
    void paintOverChildren (juce::Graphics& g) override
    {
        ResponsePlot::paintOverChildren (g);
        g.setColour (col::dimInk); g.setFont (mono (9.0f));
        g.drawText (juce::String (juce::CharPointer_UTF8 ("drag a point \xc2\xb7 wheel: q \xc2\xb7 double-click: a new band \xc2\xb7 right-click a point: shape, off, remove")), 70, 4, getWidth() - 76, 12, juce::Justification::centredRight, true);
    }
private:
    juce::ValueTree block;
};

/** the parametric bands as a table: every number typed */
class BandTable : public juce::Component
{
public:
    explicit BandTable (juce::ValueTree b) : block (b) { rebuild(); }
    std::function<void()> onEdit;
    std::function<void (int)> onSelect;    // a row was clicked or a band added: select it on the curve too
    int highlighted = -1;
    /** the values again after the curve moved a band: the rows rebuilt only when their number changed */
    void sync()
    {
        const auto v = Model::peqBands (block);
        if ((int) v.size() != rowsN) { rebuild(); return; }
        for (int i = 0; i < (int) v.size() && (size_t) (i * 3 + 2) < cells.size(); ++i) { cells[(size_t) i * 3]->setText (juce::String (v[(size_t) i].freq, 2)); cells[(size_t) i * 3 + 1]->setText (juce::String (v[(size_t) i].db, 2)); cells[(size_t) i * 3 + 2]->setText (juce::String (v[(size_t) i].q, 3)); }
        repaint();
    }
    /** where a new band goes: the middle (in octaves) of the widest gap between the bands there are, 20 hz … 20 khz */
    static double freeFrequency (const std::vector<PeqBand>& v)
    {
        std::vector<double> o { std::log2 (20.0), std::log2 (20000.0) };
        for (auto& b : v) o.push_back (std::log2 (juce::jlimit (20.0, 20000.0, b.freq)));
        std::sort (o.begin(), o.end());
        double best = 0, at = std::log2 (1000.0);
        for (size_t i = 1; i < o.size(); ++i) if (o[i] - o[i - 1] > best) { best = o[i] - o[i - 1]; at = 0.5 * (o[i] + o[i - 1]); }
        const double f = std::pow (2.0, at);
        return f < 100 ? std::round (f) : f < 1000 ? std::round (f / 5.0) * 5.0 : std::round (f / 50.0) * 50.0;
    }
    void rebuild()
    {
        cells.clear(); rowsN = 0;
        auto bands = Model::peqBands (block);
        for (int i = 0; i < (int) bands.size(); ++i)
        {
            const auto& b = bands[(size_t) i];
            auto num = [&] (double v, int places, std::function<void (PeqBand&, double)> fn)
            {
                auto bx = std::make_unique<ValueBox>(); bx->setText (juce::String (v, places));
                bx->onTyped = [this, i, fn] (const juce::String& s) { if (s.trim().isEmpty()) return; auto v2 = Model::peqBands (block); if (i < (int) v2.size()) { fn (v2[(size_t) i], s.getDoubleValue()); store (v2); } };
                addAndMakeVisible (*bx); cells.push_back (std::move (bx));
            };
            num (b.freq, 2, [] (PeqBand& x, double v) { x.freq = juce::jlimit (1.0, 96000.0, v); });
            num (b.db, 2, [] (PeqBand& x, double v) { x.db = juce::jlimit (-40.0, 40.0, v); });
            num (b.q, 3, [] (PeqBand& x, double v) { x.q = juce::jlimit (0.025, 100.0, v); });
            ++rowsN;
        }
        setSize (getWidth(), 24 + rowsN * 24 + 28);
        resized(); repaint();
    }
    static constexpr int cOn = 8, cShape = 34, cFreq = 150, cGain = 250, cQ = 340, cSlope = 430, cCh = 560, cDel = 640;
    void resized() override
    {
        for (int i = 0; i < rowsN; ++i)
        {
            const int y = 24 + i * 24;
            if ((size_t) (i * 3 + 2) < cells.size()) { cells[(size_t) i * 3]->setBounds (cFreq, y + 1, 92, 21); cells[(size_t) i * 3 + 1]->setBounds (cGain, y + 1, 82, 21); cells[(size_t) i * 3 + 2]->setBounds (cQ, y + 1, 82, 21); }
        }
    }
    juce::Rectangle<int> addRow (int bands) const { return { cOn, 24 + bands * 24 + 2, 78, 22 }; }
    void paint (juce::Graphics& g) override
    {
        auto bands = Model::peqBands (block);
        label (g, "on", { cOn, 4, 30, 14 }); label (g, "type", { cShape, 4, 100, 14 });
        label (g, "frequency (hz)", { cFreq, 4, 100, 14 }); label (g, "gain (db)", { cGain, 4, 90, 14 });
        label (g, "q", { cQ, 4, 90, 14 }); label (g, "slope", { cSlope, 4, 120, 14 }); label (g, "channel", { cCh, 4, 80, 14 });
        for (int i = 0; i < (int) bands.size(); ++i)
        {
            const auto& b = bands[(size_t) i]; const int y = 24 + i * 24;
            // the selected row: a deeper field and the orange bar on its left
            if (i == highlighted) { g.setColour (col::ink.withAlpha (0.07f)); g.fillRect (0, y, getWidth(), 23); g.setColour (col::orange); g.fillRect (0, y, 3, 23); }
            square (g, (float) cOn + 5.0f, (float) y + 7.0f, 9.0f, b.on, b.on ? col::ink : col::dimInk);
            g.setColour (b.on ? col::ink : col::dim); g.setFont (mono (11.5f)); g.drawText (juce::String (i + 1) + "  " + peqShapeName (b.shape), cShape, y, 110, 23, juce::Justification::centredLeft);
            const bool cut = b.shape == 3 || b.shape == 4;
            g.setColour (cut ? col::ink : col::dim); g.drawText (cut ? juce::String (b.slope) + " db/oct " + (b.kind == 1 ? "lr" : "bw") : juce::String ("-"), cSlope, y, 120, 23, juce::Justification::centredLeft);
            g.setColour (col::ink); g.drawText (b.ch == 0 ? "both" : b.ch == 1 ? "left" : b.ch == 2 ? "right" : "ch " + juce::String (b.ch), cCh, y, 80, 23, juce::Justification::centredLeft);
            const bool hotDel = hot.y == i && hot.x >= cDel && hot.x < cDel + 60;
            if (hotDel) { g.setColour (col::orange); g.fillRect (cDel - 4, y + 1, 62, 21); }
            g.setColour (hotDel ? col::onOrange : col::dim); g.drawText ("remove", cDel, y, 60, 23, juce::Justification::centredLeft);
        }
        draw::word (g, addRow ((int) bands.size()).toFloat(), "+ band", false, hot.y == (int) bands.size() && hot.x < cOn + 80, false);
        if (bands.empty()) { g.setColour (col::dimInk); g.setFont (mono (11.0f)); g.drawText ("no bands: + band, or double-click the curve", 100, 28, 400, 18, juce::Justification::centredLeft); }
    }
    void mouseMove (const juce::MouseEvent& e) override { const juce::Point<int> h (e.x, e.y < 24 ? -1 : (e.y - 24) / 24); if (h.y != hot.y || (h.x >= cDel) != (hot.x >= cDel) || (h.x < cOn + 80) != (hot.x < cOn + 80)) repaint(); hot = h; }
    void mouseExit (const juce::MouseEvent&) override { hot = { -1, -1 }; repaint(); }
    void mouseDown (const juce::MouseEvent& e) override
    {
        auto v = Model::peqBands (block);
        const int i = (e.y - 24) / 24;
        if (e.y >= 24 + (int) v.size() * 24 && e.y < 24 + (int) v.size() * 24 + 26 && e.x < cOn + 80)
        {
            // a new bell in the widest empty stretch, selected (on the curve too) so it can be dragged or typed at once
            PeqBand b; b.freq = freeFrequency (v); b.q = 1.0; v.push_back (b);
            highlighted = (int) v.size() - 1; store (v); rebuild();
            if (onSelect) onSelect (highlighted);
            return;
        }
        if (i < 0 || i >= (int) v.size()) return;
        if (highlighted != i) { highlighted = i; repaint(); if (onSelect) onSelect (i); }
        auto& b = v[(size_t) i];
        if (e.x < cShape) { b.on = ! b.on; store (v); return; }
        if (e.x < cFreq) { juce::PopupMenu m; for (int s = 0; s < kPeqShapes; ++s) m.addItem (s + 1, peqShapeName (s), true, b.shape == s);
            m.showMenuAsync (juce::PopupMenu::Options(), [this, i] (int r) { auto v2 = Model::peqBands (block); if (r > 0 && i < (int) v2.size()) { v2[(size_t) i].shape = r - 1; store (v2); } }); return; }
        if (e.x >= cSlope && e.x < cCh && (b.shape == 3 || b.shape == 4))
        {
            juce::PopupMenu m; int k = 1;
            for (int sl : { 6, 12, 18, 24, 30, 36, 42, 48 }) m.addItem (k++, juce::String (sl) + " db/oct butterworth", true, b.slope == sl && b.kind == 0);
            m.addSeparator(); for (int sl : { 12, 24, 48 }) m.addItem (100 + sl, juce::String (sl) + " db/oct linkwitz-riley", true, b.slope == sl && b.kind == 1);
            m.showMenuAsync (juce::PopupMenu::Options(), [this, i] (int r) { auto v2 = Model::peqBands (block); if (r <= 0 || i >= (int) v2.size()) return; if (r >= 100) { v2[(size_t) i].slope = r - 100; v2[(size_t) i].kind = 1; } else { v2[(size_t) i].slope = 6 * r; v2[(size_t) i].kind = 0; } store (v2); });
            return;
        }
        if (e.x >= cCh && e.x < cDel) { b.ch = (b.ch + 1) % 3; store (v); return; }
        if (e.x >= cDel && e.x < cDel + 60) { v.erase (v.begin() + i); store (v); rebuild(); return; }
    }
private:
    void store (const std::vector<PeqBand>& v) { block.setProperty (ids::bands, Model::peqText (v), nullptr); for (int i = 0; i < (int) v.size() && (size_t) (i * 3 + 2) < cells.size(); ++i) { cells[(size_t) i * 3]->setText (juce::String (v[(size_t) i].freq, 2)); cells[(size_t) i * 3 + 1]->setText (juce::String (v[(size_t) i].db, 2)); cells[(size_t) i * 3 + 2]->setText (juce::String (v[(size_t) i].q, 3)); } repaint(); if (onEdit) onEdit(); }
    juce::ValueTree block; std::vector<std::unique_ptr<ValueBox>> cells; int rowsN = 0; juce::Point<int> hot { -1, -1 };
};

/** speakers: per channel trim, delay (ms, samples, distance), polarity, mute */
class SpeakerTable : public juce::Component
{
public:
    SpeakerTable (juce::ValueTree b, int channels, double rate) : block (b), sr (rate)
    {
        auto v = Model::speakers (b); v.resize ((size_t) std::max (2, channels));
        for (int c = 0; c < (int) v.size(); ++c)
        {
            auto trim = std::make_unique<PreciseSlider> (c == 0 ? "left" : c == 1 ? "right" : "ch " + juce::String (c + 1), -24.0, 12.0, 0.0, 2, "db");
            trim->set (v[(size_t) c].db, false); trim->onChange = [this, c] (double x) { auto w = all(); w[(size_t) c].db = x; store (w); };
            auto delay = std::make_unique<PreciseSlider> ("delay", 0.0, 50.0, 0.0, 3, "ms");
            delay->set (v[(size_t) c].ms, false); delay->onChange = [this, c] (double x) { auto w = all(); w[(size_t) c].ms = x; store (w); };
            addAndMakeVisible (*trim); addAndMakeVisible (*delay);
            trims.push_back (std::move (trim)); delays.push_back (std::move (delay));
        }
        n = (int) v.size();
        store (v, false);
    }
    void resized() override { for (int c = 0; c < n; ++c) { trims[(size_t) c]->setBounds (0, 24 + c * 60, getWidth() / 2 - 10, 24); delays[(size_t) c]->setBounds (getWidth() / 2 + 10, 24 + c * 60, getWidth() / 2 - 10, 24); } }
    void paint (juce::Graphics& g) override
    {
        auto v = all();
        label (g, "level trim", { 0, 2, 200, 14 }); label (g, "delay (to a fraction of a sample)", { getWidth() / 2 + 10, 2, 300, 14 });
        for (int c = 0; c < n; ++c)
        {
            const int y = 24 + c * 60 + 28;
            g.setFont (sans (12.5f));
            square (g, 0.0f, (float) y + 5.0f, 10.0f, v[(size_t) c].invert, col::ink);
            g.setColour (col::ink); g.drawText ("polarity inverted", 18, y, 160, 20, juce::Justification::centredLeft);
            square (g, 190.0f, (float) y + 5.0f, 10.0f, v[(size_t) c].mute, col::ink);
            g.drawText ("mute", 208, y, 60, 20, juce::Justification::centredLeft);
            const double ms = v[(size_t) c].ms;
            g.setColour (col::dimInk); g.setFont (mono (10.0f));
            g.drawText (juce::String (ms * 0.001 * sr, 2) + " samples at " + juce::String (sr / 1000.0, 1) + " khz  =  " + juce::String (ms * 34.3, 1) + " cm of air", getWidth() / 2 + 10, y, getWidth() / 2 - 10, 20, juce::Justification::centredLeft);
        }
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        for (int c = 0; c < n; ++c)
        {
            const int y = 24 + c * 60 + 28;
            if (e.y >= y && e.y < y + 20) { auto v = all(); if (e.x < 180) v[(size_t) c].invert = ! v[(size_t) c].invert; else if (e.x < 280) v[(size_t) c].mute = ! v[(size_t) c].mute; store (v); }
        }
    }
    int heightNeeded() const { return 24 + n * 60; }
private:
    std::vector<Model::Speaker> all() const { auto v = Model::speakers (block); v.resize ((size_t) n); return v; }
    void store (std::vector<Model::Speaker> v, bool notify = true) { v.resize ((size_t) std::max (n, 2)); block.setProperty (ids::align, Model::speakersText (v), nullptr); repaint(); (void) notify; }
    juce::ValueTree block; double sr; int n = 2;
    std::vector<std::unique_ptr<PreciseSlider>> trims, delays;
};
} // namespace um::ui
