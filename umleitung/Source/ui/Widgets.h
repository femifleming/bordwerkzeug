#pragma once
// umleitung — editors used on several pages: the channel matrix (any input to any output), the app picker, and
// controls bound to the model.
#include "Look.h"
#include "Meters.h"
#include "../platform/Apps.h"

namespace um::ui
{
// ---- controls bound to a block's property ---------------------------------------------------------------------
inline std::unique_ptr<ValueSlider> boundSlider (juce::ValueTree b, const juce::Identifier& prop, const juce::String& label,
                                                 juce::NormalisableRange<float> range, float def, std::function<juce::String (float)> text)
{
    auto s = std::make_unique<ValueSlider> (label, range, (float) b.getProperty (prop, def), def);
    s->textFromValue = std::move (text);
    s->onChange = [b, prop] (float v) mutable { b.setProperty (prop, v, nullptr); };
    s->setLabelWidth (92);
    return s;
}
inline std::unique_ptr<ValueChoice> boundChoice (juce::ValueTree b, const juce::Identifier& prop, const juce::String& label, juce::StringArray items, juce::StringArray values, const juce::String& unset = {})
{
    int idx = values.indexOf (b.getProperty (prop, unset).toString()); if (idx < 0) idx = 0;
    auto c = std::make_unique<ValueChoice> (label, items, idx);
    c->labelW = 92;
    c->onChange = [b, prop, values] (int i) mutable { if (i >= 0 && i < values.size()) b.setProperty (prop, values[i], nullptr); };
    return c;
}
inline std::unique_ptr<ValueToggle> boundToggle (juce::ValueTree b, const juce::Identifier& prop, const juce::String& label)
{
    auto c = std::make_unique<ValueToggle> (label, (bool) b[prop]);
    c->onChange = [b, prop] (bool v) mutable { b.setProperty (prop, v, nullptr); };
    return c;
}

/** the devices to choose from (inputs or outputs), as menu items and their uids */
inline void deviceLists (bool outputs, juce::StringArray& names, juce::StringArray& uids, bool withSystemDefault)
{
    if (withSystemDefault) { names.add (os::machines() + " output (follows it)"); uids.add (""); }
    for (auto& d : CoreAudioHost::devices())
    {
        if (d.isHidden || d.isAggregate) continue;
        if (outputs ? d.outChannels == 0 : d.inChannels == 0) continue;
        names.add (d.name + "  (" + juce::String (outputs ? d.outChannels : d.inChannels) + " ch" + (d.isOurs ? ", virtual" : "") + ")");
        uids.add (d.uid);
    }
}

// ---- the parametric eq's curve: CurveEditor, in EqWidgets.h (the system eq's response plot, on one block) ---------
class CurveEditor;

// ---- the channel matrix: rows are inputs, columns outputs; click a cell to connect, drag up/down for its level ------
class MatrixGrid : public juce::Component
{
public:
    MatrixGrid (juce::ValueTree b, int ins) : block (b), inputs (std::max (1, ins)) {}
    int outputs() const { return juce::jlimit (1, 256, (int) block[ids::outs]); }
    juce::Rectangle<float> cell (int i, int o) const { const float s = cellSize(); return { 30.0f + o * s, 18.0f + i * s, s - 2.0f, s - 2.0f }; }
    float cellSize() const { return juce::jlimit (6.0f, 26.0f, std::min ((getWidth() - 34.0f) / (float) outputs(), (getHeight() - 22.0f) / (float) inputs)); }
    void paint (juce::Graphics& g) override
    {
        auto cells = Model::matrixCells (block); const bool empty = cells.empty();
        const int outs = outputs();
        g.setFont (mono (8.0f));
        for (int o = 0; o < outs; ++o) if (outs <= 32 || o % 4 == 0) { g.setColour (col::dimInk); auto c = cell (0, o); g.drawText (juce::String (o + 1), (int) c.getX(), 2, (int) c.getWidth(), 14, juce::Justification::centred); }
        for (int i = 0; i < inputs; ++i)
        {
            if (inputs <= 32 || i % 4 == 0) { g.setColour (col::dimInk); auto c = cell (i, 0); g.drawText ("in " + juce::String (i + 1), 0, (int) c.getY(), 28, (int) c.getHeight(), juce::Justification::centredRight); }
            for (int o = 0; o < outs; ++o)
            {
                auto c = cell (i, o);
                float gain = empty && o % inputs == i ? 1.0f : 0.0f;
                for (auto& x : cells) if (x.in == i && x.out == o) gain = x.gain;
                g.setColour (col::ink.withAlpha (0.08f)); g.fillRect (c);
                if (gain != 0.0f)
                {
                    // a flat square: ink (inverted: red), fainter for a lower level
                    g.setColour ((gain < 0 ? col::red : col::ink).withAlpha (juce::jlimit (0.25f, 1.0f, std::abs (gain))));
                    g.fillRect (c.reduced (1.0f));
                    if (c.getWidth() > 18) { g.setColour (gain < 0 ? col::ink : col::night); g.drawText (std::abs (gain - 1.0f) < 1.0e-3f ? juce::String() : juce::String (gain, 1), c.toNearestInt(), juce::Justification::centred); }
                }
            }
        }
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        downCell = at (e.getPosition()); if (downCell.x < 0) return;
        auto cells = materialise();
        auto it = std::find_if (cells.begin(), cells.end(), [&] (auto& c) { return c.in == downCell.x && c.out == downCell.y; });
        if (e.mods.isPopupMenu()) { if (it != cells.end()) it->gain = -it->gain; else cells.push_back ({ downCell.x, downCell.y, -1.0f }); }
        else if (it != cells.end()) { startGain = it->gain; toggledOff = true; }
        else { cells.push_back ({ downCell.x, downCell.y, 1.0f }); startGain = 1.0f; toggledOff = false; }
        store (cells);
    }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (downCell.x < 0 || std::abs (e.getDistanceFromDragStartY()) < 3) return;
        toggledOff = false;
        auto cells = materialise();
        for (auto& c : cells) if (c.in == downCell.x && c.out == downCell.y) c.gain = juce::jlimit (-2.0f, 2.0f, std::round ((startGain - e.getDistanceFromDragStartY() / 60.0f) * 20.0f) / 20.0f);
        store (cells);
    }
    void mouseUp (const juce::MouseEvent&) override
    {
        if (downCell.x >= 0 && toggledOff) { auto cells = materialise(); cells.erase (std::remove_if (cells.begin(), cells.end(), [&] (auto& c) { return c.in == downCell.x && c.out == downCell.y; }), cells.end()); store (cells.empty() ? std::vector<Model::Cell> { { 0, 0, 0.0f } } : cells); }
        downCell = { -1, -1 };
    }
    void preset (int which)
    {
        std::vector<Model::Cell> v; const int outs = outputs();
        if (which == 0) for (int o = 0; o < outs; ++o) v.push_back ({ o % inputs, o, 1.0f });                                  // straight (wrapping)
        else if (which == 1) for (int o = 0; o < outs; ++o) for (int i = 0; i < inputs; ++i) v.push_back ({ i, o, 1.0f / (float) inputs });   // everything to every output, summed
        else if (which == 2) for (int o = 0; o < outs; ++o) v.push_back ({ (o % 2 == 0 ? 1 : 0) % inputs, o, 1.0f });               // left and right swapped
        else if (which == 3) for (int i = 0; i < inputs; ++i) v.push_back ({ i, i % outs, 1.0f });                                  // fold: inputs wrap onto the outputs
        store (v);
    }
    std::function<void()> onEdit;
private:
    juce::Point<int> at (juce::Point<int> p) const { for (int i = 0; i < inputs; ++i) for (int o = 0; o < outputs(); ++o) if (cell (i, o).contains (p.toFloat())) return { i, o }; return { -1, -1 }; }
    std::vector<Model::Cell> materialise() { auto c = Model::matrixCells (block); if (c.empty()) for (int o = 0; o < outputs(); ++o) c.push_back ({ o % inputs, o, 1.0f }); c.erase (std::remove_if (c.begin(), c.end(), [] (auto& x) { return x.gain == 0.0f; }), c.end()); return c; }
    void store (const std::vector<Model::Cell>& v) { block.setProperty (ids::matrix, Model::matrixText (v), nullptr); repaint(); if (onEdit) onEdit(); }
    juce::ValueTree block; int inputs; juce::Point<int> downCell { -1, -1 }; float startGain = 1; bool toggledOff = false;
};

// ---- choose apps: the running apps that use audio (playing ones marked), ticked into the block -------------------------
class AppPicker : public juce::Component
{
public:
    AppPicker (juce::ValueTree b, const juce::Identifier& p) : block (b), prop (p) { reload(); }
    void reload()
    {
        rows.clear();
        std::map<juce::String, size_t> at;   // key → row
        auto addRow = [&] (const juce::String& key, const juce::String& name, bool playing)
        {
            if (auto it = at.find (key); it != at.end()) { rows[it->second].playing = rows[it->second].playing || playing; return; }
            at[key] = rows.size(); rows.push_back ({ key, name, playing });
        };
        // every running app, whether it has played anything yet or not
        for (auto& a : runningApps()) addRow (a.bundleId, a.name, false);
        // what is using audio: a helper process counts as the app it lives in (Google Chrome Helper is Google Chrome)
        for (auto& pr : CoreAudioHost::audioProcesses())
        {
            const auto owner = owningApp (pr.path);
            if (owner.bundleId.isNotEmpty()) { addRow (owner.bundleId, owner.name, pr.playing); continue; }
            if (! pr.playing && ! showAll) continue;   // the system's own helpers, unless they are playing
            addRow (pr.bundleId.isNotEmpty() ? pr.bundleId : "pid:" + juce::String (pr.pid), pr.name.isNotEmpty() ? pr.name : pr.bundleId, pr.playing);
        }
        // apps chosen before that aren't running now stay on the list
        for (auto& k : juce::StringArray::fromTokens (block[keys()].toString(), " ", "")) if (k.isNotEmpty() && ! at.count (k) && ! k.startsWith ("pid:")) addRow (k, k + " (not running)", false);
        std::sort (rows.begin(), rows.end(), [] (auto& a, auto& b) { return a.playing != b.playing ? a.playing : a.name.compareIgnoreCase (b.name) < 0; });
        setSize (getWidth(), std::max (40, (int) rows.size() * 20 + 4));
        repaint();
    }
    void paint (juce::Graphics& g) override
    {
        const auto chosen = juce::StringArray::fromTokens (block[keys()].toString(), " ", "");
        for (int i = 0; i < (int) rows.size(); ++i)
        {
            // a row: the square (filled: chosen), the app's name, and "playing" when it is
            auto r = juce::Rectangle<float> (0.0f, i * 20.0f + 2.0f, (float) getWidth(), 18.0f);
            const bool on = chosen.contains (rows[(size_t) i].key);
            square (g, r.getX() + 3.0f, r.getCentreY() - 4.0f, 8.0f, on, on ? col::ink : col::dimInk);
            g.setColour (on ? col::ink : col::ink.withAlpha (0.82f)); g.setFont (sans (12.5f));
            g.drawText (rows[(size_t) i].name.toLowerCase(), r.withTrimmedLeft (18.0f).withTrimmedRight (rows[(size_t) i].playing ? 52.0f : 0.0f).toNearestInt(), juce::Justification::centredLeft, true);
            if (rows[(size_t) i].playing) { g.setColour (col::dimInk); g.setFont (mono (10.0f)); g.drawText ("playing", r.toNearestInt(), juce::Justification::centredRight, false); }
        }
        if (rows.empty()) { g.setColour (col::dimInk); g.setFont (mono (11.0f)); g.drawText ("no app is using audio right now", getLocalBounds(), juce::Justification::centred); }
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        const int i = e.y / 20; if (i < 0 || i >= (int) rows.size()) return;
        auto chosen = juce::StringArray::fromTokens (block[keys()].toString(), " ", ""); chosen.removeEmptyStrings();
        if (chosen.contains (rows[(size_t) i].key)) chosen.removeString (rows[(size_t) i].key); else chosen.add (rows[(size_t) i].key);
        // apps by bundle id (every process of the app, also later ones); apps without one by their pid
        juce::StringArray bundles, pids;
        for (auto& k : chosen) { if (k.startsWith ("pid:")) pids.add (k.fromFirstOccurrenceOf ("pid:", false, false)); else bundles.add (k); }
        block.setProperty (keys(), chosen.joinIntoString (" "), nullptr);
        if (prop == ids::bundles) { block.setProperty (ids::pids, pids.joinIntoString (" "), nullptr); block.setProperty (ids::bundles, bundles.joinIntoString (" "), nullptr); }
        else block.setProperty (prop, bundles.joinIntoString (" "), nullptr);
        if (prop == ids::bundles && bundles.size() + pids.size() == 1) block.setProperty (ids::name, rows[(size_t) i].name.toLowerCase(), nullptr);
        repaint();
    }
private:
    juce::Identifier keys() const { return prop == ids::bundles ? juce::Identifier ("chosen") : prop; }
public:
    bool showAll = false;
private:
    struct Row { juce::String key, name; bool playing = false; };
    juce::ValueTree block; juce::Identifier prop; std::vector<Row> rows;
};
} // namespace um::ui
