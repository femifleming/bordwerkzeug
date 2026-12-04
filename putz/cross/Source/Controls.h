// Rows, not buttons, from Luftlinie's Source/ui/Controls.h: an action is a row with its name on the left and a value
// on the right, orange under the pointer, ink while pressed. And the look of what JUCE draws itself (the box that asks
// before anything is removed, scroll bars): flat, rectangular, in the same fields.
#pragma once
#include "Theme.h"
#include <functional>

namespace putz::ui
{
class Row : public juce::Component
{
public:
    juce::String label;
    juce::Colour bg = col::grey;
    float textPt = 14.0f;
    bool marked = false;             // "this one": the darkest field and a 3 px orange bar on the left
    std::function<juce::String()> valueText;
    std::function<void()> onClick;
    std::function<bool()> isEnabled;

    Row() = default;
    explicit Row (juce::String l) : label (std::move (l)) {}

    void paint (juce::Graphics& g) override
    {
        const auto r = getLocalBounds().toFloat();
        const bool can = enabled();
        const bool hot = can && isMouseOverOrDragging();
        juce::Colour fill = marked ? col::night : bg, fg = col::ink;
        if (can && pressed) { fill = col::ink; fg = col::night; }
        else if (hot) { fill = col::orange; fg = col::onOrange; }
        if (fill != bg) { g.setColour (fill); g.fillRect (r); }
        if (marked && ! hot) { g.setColour (col::orange); g.fillRect (r.withWidth (3.0f)); }
        g.setColour (fg.withAlpha (can ? 1.0f : 0.45f));
        const auto v = flaps.get ("v", valueText ? valueText() : juce::String());
        const auto vf = mono (textPt - 2.0f);
        const float vw = v.isEmpty() ? 0.0f : width (vf, v) + 10.0f;
        g.setFont (sans (textPt));
        g.drawText (label, r.reduced (12.0f, 0.0f).withTrimmedRight (vw), juce::Justification::centredLeft, true);
        g.setFont (vf);
        g.drawText (v, r.reduced (12.0f, 0.0f), juce::Justification::centredRight, false);
    }
    void mouseEnter (const juce::MouseEvent&) override { repaint(); }
    void mouseExit (const juce::MouseEvent&) override { repaint(); }
    void mouseDown (const juce::MouseEvent&) override { pressed = true; repaint(); }
    void mouseUp (const juce::MouseEvent& e) override
    {
        pressed = false; repaint();
        if (onClick && getLocalBounds().contains (e.getPosition()) && enabled()) onClick();
    }
    bool enabled() const { return isEnabled ? isEnabled() : true; }

private:
    bool pressed = false;
    Flaps flaps { *this };
};

// what JUCE draws itself
struct Look : juce::LookAndFeel_V4
{
    Look() : juce::LookAndFeel_V4 (ColourScheme (col::grey, col::night, col::night, col::rule, col::ink, col::orange, col::onOrange, col::orange, col::ink))
    {
        setDefaultSansSerifTypeface (Fonts::get().sans);
        setColour (juce::AlertWindow::backgroundColourId, col::grey);
        setColour (juce::AlertWindow::textColourId, col::ink);
        setColour (juce::AlertWindow::outlineColourId, col::rule);
        setColour (juce::ScrollBar::thumbColourId, col::dim);
        setColour (juce::TextButton::buttonColourId, col::night);
        setColour (juce::TextButton::textColourOffId, col::ink);
        setColour (juce::TextButton::textColourOnId, col::onOrange);
    }
    // the box that asks: field A, a hairline round it, no shadow, a big light mark where JUCE draws its icon
    int getAlertBoxWindowFlags() override { return juce::ComponentPeer::windowAppearsOnTaskbar; }
    juce::Font getAlertWindowTitleFont() override { return sans (17.0f, true); }
    juce::Font getAlertWindowMessageFont() override { return mono (11.0f); }
    juce::Font getAlertWindowFont() override { return mono (11.0f); }
    int getAlertWindowButtonHeight() override { return 28; }
    void drawAlertBox (juce::Graphics& g, juce::AlertWindow& alert, const juce::Rectangle<int>&, juce::TextLayout& text) override
    {
        const auto b = alert.getLocalBounds();
        g.fillAll (col::grey);
        g.setColour (col::rule); g.drawRect (b, 1);
        int textX = 20;
        if (alert.getAlertType() != juce::MessageBoxIconType::NoIcon)
        {
            g.setColour (alert.getAlertType() == juce::MessageBoxIconType::WarningIcon ? col::orange : col::dimInk);
            g.setFont (mono (44.0f, true));
            g.drawText (alert.getAlertType() == juce::MessageBoxIconType::WarningIcon ? "!" : alert.getAlertType() == juce::MessageBoxIconType::InfoIcon ? "i" : "?",
                        juce::Rectangle<int> (0, 22, 80, 56), juce::Justification::centred, false);
            textX = 80;
        }
        g.setColour (col::ink);
        text.draw (g, juce::Rectangle<int> (textX, 30, b.getWidth(), b.getHeight() - getAlertWindowButtonHeight() - 20).toFloat());
    }
    // its answers: words on the darkest field, orange under the pointer
    juce::Font getTextButtonFont (juce::TextButton&, int) override { return mono (12.0f); }
    void drawButtonBackground (juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) override
    {
        g.setColour (down ? col::ink : over ? col::orange : col::night);
        g.fillRect (b.getLocalBounds());
    }
    void drawButtonText (juce::Graphics& g, juce::TextButton& b, bool over, bool down) override
    {
        g.setFont (getTextButtonFont (b, b.getHeight()));
        g.setColour (down ? col::night : over ? col::onOrange : col::ink);
        g.drawText (b.getButtonText(), b.getLocalBounds().reduced (8, 0), juce::Justification::centred, true);
    }
    // scroll bars: a thin flat thumb, nothing round
    void drawScrollbar (juce::Graphics& g, juce::ScrollBar&, int x, int y, int w, int h, bool vertical, int thumbStart, int thumbSize, bool over, bool down) override
    {
        if (thumbSize <= 0) return;
        g.setColour (over || down ? col::dimInk : col::dim);
        if (vertical) g.fillRect (x + w - 3, thumbStart, 3, thumbSize); else g.fillRect (thumbStart, y + h - 3, thumbSize, 3);
    }
};
}
