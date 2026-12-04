#pragma once
// umleitung — the controls, in Luftlinie's manner: rows, not buttons. A label on the left (Inter), the value on the
// right (Plex Mono), an orange fill under the pointer, ink while dragging; a changed value flaps into place. A value
// slider is a row with a thin flat bar under it (drag, wheel, double-click for the default); a choice is a row that
// opens its menu (or a line of words, the chosen one an orange block); a toggle is a row whose word changes (on / off);
// an action is a word or a row. And the look of what JUCE draws itself: menus, dialogs, text fields, scroll bars.
#include "Theme.h"
#include <functional>

namespace um::ui
{
namespace draw
{
enum class State { idle, hot, drag };
/** a row: fills itself when hot (orange) or dragged (ink), then the label and the value; returns the type's colour */
inline juce::Colour row (juce::Graphics& g, juce::Rectangle<float> r, const juce::String& label, const juce::String& value,
                         State st, float textH = 13.0f, bool valueDim = false, float pad = 6.0f)
{
    juce::Colour fg = col::ink;
    if (st == State::drag) { g.setColour (col::ink); g.fillRect (r); fg = col::night; }
    else if (st == State::hot) { g.setColour (col::orange); g.fillRect (r); fg = col::onOrange; }
    const auto in = r.reduced (pad, 0.0f);
    const auto lf = sans (textH);
    g.setColour (fg); g.setFont (lf);
    g.drawText (label, in, juce::Justification::centredLeft, true);
    if (value.isNotEmpty())
    {
        const float lw = std::min (in.getWidth() * 0.7f, width (lf, label) + 10.0f);
        g.setColour (st == State::idle ? (valueDim ? col::dim : col::ink.withAlpha (0.82f)) : fg);
        g.setFont (mono (textH - 1.0f));
        g.drawText (value, in.withTrimmedLeft (label.isEmpty() ? 0.0f : lw), juce::Justification::centredRight, true);
    }
    return fg;
}
/** a word (Plex Mono) in its box: an orange block when lit; under the pointer orange too (an action) or a faint field (a tab) */
inline void word (juce::Graphics& g, juce::Rectangle<float> r, const juce::String& text, bool lit, bool over, bool tab, float textH = 12.0f)
{
    juce::Colour fg = col::ink;
    if (lit || (over && ! tab)) { g.setColour (col::orange); g.fillRect (r); fg = col::onOrange; }
    else if (over) { g.setColour (col::ink.withAlpha (0.12f)); g.fillRect (r); }
    g.setColour (fg); g.setFont (mono (textH));
    g.drawText (text, r.reduced (3.0f, 0.0f), juce::Justification::centred, true);
}
}

/** a value that flaps into place when it changes (repaints its owner until it has settled) */
class Flap : private juce::Timer
{
public:
    explicit Flap (juce::Component& c) : owner (c) {}
    juce::String operator() (const juce::String& target)
    {
        const double now = nowS();
        auto s = scr.get ("v", target, now);
        if (! scr.settled ("v", now) && ! isTimerRunning()) startTimerHz (40);
        return s;
    }
private:
    void timerCallback() override { if (scr.settled ("v", nowS())) stopTimer(); owner.repaint(); }
    juce::Component& owner; Scramble scr;
};

// ---- a value slider: label · value, a thin flat bar under them ----------------------------------------------------
class ValueSlider : public juce::Component, public juce::SettableTooltipClient
{
public:
    ValueSlider (juce::String l, juce::NormalisableRange<float> r = { 0.0f, 1.0f }, float v = 0.0f, float def = 0.0f)
        : label (std::move (l)), range (r), value (r.snapToLegalValue (v)), defaultValue (def)
    {
        setTooltip (label + juce::String::fromUTF8 ("  (drag \xc2\xb7 shift = fine \xc2\xb7 double-click = default)"));
        setMouseCursor (juce::MouseCursor::LeftRightResizeCursor);
        setRepaintsOnMouseActivity (true);
    }
    float getValue() const { return value; }
    void setValue (float v, juce::NotificationType n = juce::sendNotificationSync)
    {
        v = range.snapToLegalValue (juce::jlimit (range.start, range.end, v));
        if (juce::exactlyEqual (v, value)) return;
        value = v;
        repaint();
        if (n != juce::dontSendNotification && onChange) onChange (value);
    }
    void setLabelWidth (int w) { labelW = w; repaint(); }
    std::function<void (float)> onChange;
    std::function<juce::String (float)> textFromValue;   // default: 2 decimals

    void paint (juce::Graphics& g) override
    {
        auto r = getLocalBounds().toFloat();
        const auto st = dragging ? draw::State::drag : isMouseOver() ? draw::State::hot : draw::State::idle;
        const auto fg = draw::row (g, r, label, flap (textFromValue ? textFromValue (value) : juce::String (value, 2)), st, textH);
        // the bar: where the value sits in its range (from zero when the range crosses it)
        const bool bipolar = range.start < 0.0f && range.end > 0.0f;
        const float zero = bipolar ? range.convertTo0to1 (0.0f) : 0.0f, v01 = range.convertTo0to1 (value);
        const auto bar = r.removeFromBottom (2.0f);
        g.setColour (st == draw::State::idle ? col::line : fg.withAlpha (0.25f)); g.fillRect (bar);
        const float a = bar.getX() + bar.getWidth() * std::min (zero, v01), e = bar.getX() + bar.getWidth() * std::max (zero, v01);
        g.setColour (st == draw::State::idle ? col::ink.withAlpha (0.6f) : fg);
        g.fillRect (juce::Rectangle<float>::leftTopRightBottom (a, bar.getY(), std::max (a + 1.0f, e), bar.getBottom()));
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        if (e.mods.isPopupMenu()) return;
        dragging = true; dragStart = range.convertTo0to1 (value);
        repaint();
    }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (! dragging) return;
        const float w = std::max (40.0f, track().getWidth());
        const float sens = e.mods.isShiftDown() ? 0.12f : 1.0f;
        const float d = ((float) e.getDistanceFromDragStartX() - (float) e.getDistanceFromDragStartY() * 0.6f) / w * sens;
        setFrom01 (dragStart + d);
    }
    void mouseUp (const juce::MouseEvent&) override { if (! dragging) return; dragging = false; repaint(); }
    void mouseDoubleClick (const juce::MouseEvent&) override { setValue (defaultValue); }
    void mouseWheelMove (const juce::MouseEvent& e, const juce::MouseWheelDetails& w) override
    {
        const float step = (e.mods.isShiftDown() ? 0.002f : 0.02f) * (w.deltaY + w.deltaX >= 0 ? 1.0f : -1.0f);
        setFrom01 (range.convertTo0to1 (value) + step);
    }
    float textH = 13.0f;

private:
    /** the length a drag across it covers the whole range (as it always was: the row less its label and value) */
    juce::Rectangle<float> track() const
    {
        auto b = getLocalBounds().toFloat();
        b.removeFromLeft ((float) labelW);
        b.removeFromRight (70.0f);
        return b.reduced (4.0f, 0.0f);
    }
    void setFrom01 (float v01) { setValue (range.convertFrom0to1 (juce::jlimit (0.0f, 1.0f, v01))); }
    juce::String label;
    juce::NormalisableRange<float> range;
    float value = 0, defaultValue = 0, dragStart = 0;
    int labelW = 64;
    bool dragging = false;
    Flap flap { *this };
};

// ---- a choice: "label  value" (click for a menu, drag to step), or every option as a line of words -----------------
class ValueChoice : public juce::Component, public juce::SettableTooltipClient
{
public:
    ValueChoice (juce::String l, juce::StringArray it, int i = 0)
        : label (std::move (l)), items (std::move (it)), index (juce::jlimit (0, std::max (0, items.size() - 1), i))
    {
        setMouseCursor (juce::MouseCursor::PointingHandCursor);
        setRepaintsOnMouseActivity (true);
    }
    int getIndex() const { return index; }
    void setIndex (int i, juce::NotificationType n = juce::sendNotificationSync)
    {
        i = juce::jlimit (0, std::max (0, items.size() - 1), i);
        if (i == index) return;
        index = i;
        repaint();
        if (n != juce::dontSendNotification && onChange) onChange (index);
    }
    bool asTabs = false;
    int labelW = 64;
    float textH = 13.0f;
    std::function<void (int)> onChange;

    void paint (juce::Graphics& g) override
    {
        auto b = getLocalBounds().toFloat();
        if (! asTabs)
        {
            draw::row (g, b, label, flap (items[index]), moved ? draw::State::drag : isMouseOver() ? draw::State::hot : draw::State::idle, textH);
            return;
        }
        if (label.trim().isNotEmpty()) ui::label (g, label, b.removeFromLeft (kTabLabel).toNearestInt());
        for (int i = 0; i < items.size(); ++i)
            draw::word (g, tabRect (i), items[i], i == index, i == hoverTab, true);
    }
    void mouseMove (const juce::MouseEvent& e) override { if (asTabs) { const int h = tabAt (e.position.x); if (h != hoverTab) { hoverTab = h; repaint(); } } }
    void mouseExit (const juce::MouseEvent&) override { hoverTab = -1; repaint(); }
    void mouseDown (const juce::MouseEvent& e) override
    {
        moved = false; dragStartIndex = index;
        if (asTabs) { setIndex (tabAt (e.position.x)); moved = true; }
    }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (asTabs) return;
        const int d = -e.getDistanceFromDragStartY() / 12;
        if (d != 0) moved = true;
        if (moved) setIndex (dragStartIndex + d);
    }
    void mouseUp (const juce::MouseEvent&) override
    {
        const bool wasMoved = moved; moved = false; repaint();
        if (wasMoved || items.isEmpty()) return;
        juce::PopupMenu m;
        for (int i = 0; i < items.size(); ++i) m.addItem (i + 1, items[i], true, i == index);
        juce::Component::SafePointer<ValueChoice> safe (this);
        m.showMenuAsync (juce::PopupMenu::Options().withTargetComponent (this), [safe] (int r) { if (safe && r > 0) safe->setIndex (r - 1); });
    }

private:
    static constexpr float kTabLabel = 64.0f;
    /** the words side by side, each as wide as it needs (all the same width when they wouldn't fit) */
    juce::Rectangle<float> tabRect (int i) const
    {
        auto b = getLocalBounds().toFloat();
        if (label.trim().isNotEmpty()) b.removeFromLeft (kTabLabel);
        const auto f = mono (12.0f);
        float total = 0; for (auto& s : items) total += std::ceil (width (f, s)) + 18.0f;
        if (total > b.getWidth()) { const float w = b.getWidth() / (float) std::max (1, items.size()); return juce::Rectangle<float> (b.getX() + w * (float) i, b.getY(), w, b.getHeight()).reduced (1.0f, 0.0f); }
        float x = b.getX();
        for (int k = 0; k < i; ++k) x += std::ceil (width (f, items[k])) + 18.0f;
        return { x, b.getY(), std::ceil (width (f, items[i])) + 16.0f, b.getHeight() };
    }
    int tabAt (float x) const
    {
        for (int i = 0; i < items.size(); ++i) if (x >= tabRect (i).getX() - 1.0f && x < tabRect (i).getRight() + 1.0f) return i;
        return x < tabRect (0).getX() ? 0 : index;   // (beside the words: nothing changes)
    }
    juce::String label; juce::StringArray items;
    int index = 0, dragStartIndex = 0, hoverTab = -1; bool moved = false;
    Flap flap { *this };
};

// ---- a toggle: a row whose word changes (on / off) ---------------------------------------------------------------
class ValueToggle : public juce::Component, public juce::SettableTooltipClient
{
public:
    ValueToggle (juce::String l, bool o = false) : label (std::move (l)), on (o)
    {
        setMouseCursor (juce::MouseCursor::PointingHandCursor);
        setRepaintsOnMouseActivity (true);
    }
    void paint (juce::Graphics& g) override
    {
        draw::row (g, getLocalBounds().toFloat(), label, flap (on ? "on" : "off"), isMouseOver() ? draw::State::hot : draw::State::idle, textH, ! on);
    }
    void mouseDown (const juce::MouseEvent&) override { setOn (! on); }
    bool isOn() const { return on; }
    void setOn (bool o, juce::NotificationType n = juce::sendNotificationSync)
    {
        if (o == on) return;
        on = o;
        repaint();
        if (n != juce::dontSendNotification && onChange) onChange (on);
    }
    std::function<void (bool)> onChange;
    float textH = 13.0f;

private:
    juce::String label; bool on = false;
    Flap flap { *this };
};

// ---- an action: a word (in a line of them), a tab, or a row (name left, a hint right) -----------------------------
class TextLink : public juce::Component, public juce::SettableTooltipClient
{
public:
    explicit TextLink (juce::String t) : text (std::move (t))
    {
        setMouseCursor (juce::MouseCursor::PointingHandCursor);
        setRepaintsOnMouseActivity (true);
    }
    void paint (juce::Graphics& g) override
    {
        const auto b = getLocalBounds().toFloat();
        if (asRow) draw::row (g, b, text, hint, lit || isMouseOver() ? draw::State::hot : draw::State::idle, textH, true);
        else draw::word (g, b, text, lit, isMouseOver(), asTab);
    }
    void mouseDown (const juce::MouseEvent&) override { if (onClick) onClick(); }
    void setText (juce::String t) { if (t != text) { text = std::move (t); repaint(); } }
    void setLit (bool l) { if (l != lit) { lit = l; repaint(); } }
    /** how wide the word wants to be */
    int wordWidth() const { return (int) std::ceil (width (mono (12.0f), text)) + 18; }
    std::function<void()> onClick;
    juce::String text, hint;
    bool lit = false, asRow = false, asTab = false;
    float textH = 13.0f;
};

// ---- what JUCE draws itself: menus, dialogs, text fields, scroll bars ----------------------------------------------
class Look : public juce::LookAndFeel_V4
{
public:
    Look() { setDefaultSansSerifTypeface (Fonts::get().sans); refresh(); }
    /** the palette into JUCE's colour ids (again after setDark) */
    void refresh()
    {
        setColour (juce::ResizableWindow::backgroundColourId, col::night);
        setColour (juce::DocumentWindow::backgroundColourId, col::night);
        setColour (juce::PopupMenu::backgroundColourId, col::grey);
        setColour (juce::PopupMenu::textColourId, col::ink);
        setColour (juce::PopupMenu::headerTextColourId, col::dimInk);
        setColour (juce::PopupMenu::highlightedBackgroundColourId, col::orange);
        setColour (juce::PopupMenu::highlightedTextColourId, col::onOrange);
        setColour (juce::TextEditor::backgroundColourId, col::night);
        setColour (juce::TextEditor::textColourId, col::ink);
        setColour (juce::TextEditor::highlightColourId, col::orange.withAlpha (0.4f));
        setColour (juce::TextEditor::highlightedTextColourId, col::ink);
        setColour (juce::TextEditor::outlineColourId, juce::Colours::transparentBlack);
        setColour (juce::TextEditor::focusedOutlineColourId, col::orange);
        setColour (juce::TextEditor::shadowColourId, juce::Colours::transparentBlack);
        setColour (juce::CaretComponent::caretColourId, col::orange);
        setColour (juce::Label::textColourId, col::ink);
        setColour (juce::AlertWindow::backgroundColourId, col::grey);
        setColour (juce::AlertWindow::textColourId, col::ink);
        setColour (juce::AlertWindow::outlineColourId, col::line);
        setColour (juce::TextButton::buttonColourId, col::night);
        setColour (juce::TextButton::buttonOnColourId, col::orange);
        setColour (juce::TextButton::textColourOffId, col::ink);
        setColour (juce::TextButton::textColourOnId, col::onOrange);
        setColour (juce::ScrollBar::thumbColourId, col::ink.withAlpha (0.28f));
        setColour (juce::ScrollBar::trackColourId, juce::Colours::transparentBlack);
        setColour (juce::TooltipWindow::backgroundColourId, col::ink);
        setColour (juce::TooltipWindow::textColourId, col::night);
        setColour (juce::TooltipWindow::outlineColourId, juce::Colours::transparentBlack);
    }

    // ---- menus: a flat field, rows; the one under the pointer orange; a small square for what is ticked
    juce::Font getPopupMenuFont() override { return sans (13.5f); }
    int getMenuWindowFlags() override { return 0; }   // no shadow
    int getPopupMenuBorderSizeWithOptions (const juce::PopupMenu::Options&) override { return 1; }
    void drawPopupMenuBackgroundWithOptions (juce::Graphics& g, int w, int h, const juce::PopupMenu::Options&) override
    {
        g.fillAll (col::grey);
        g.setColour (col::line); g.drawRect (0, 0, w, h, 1);
    }
    void getIdealPopupMenuItemSizeWithOptions (const juce::String& text, bool isSeparator, int, int& idealWidth, int& idealHeight, const juce::PopupMenu::Options&) override
    {
        if (isSeparator) { idealWidth = 50; idealHeight = 9; return; }
        idealHeight = 26;
        idealWidth = (int) std::ceil (width (getPopupMenuFont(), text)) + 26 + 40;
    }
    void getIdealPopupMenuSectionHeaderSizeWithOptions (const juce::String& text, int, int& idealWidth, int& idealHeight, const juce::PopupMenu::Options&) override
    {
        idealHeight = 24;
        idealWidth = (int) std::ceil (width (labelFont(), text)) + 26 + 20;
    }
    void drawPopupMenuSectionHeaderWithOptions (juce::Graphics& g, const juce::Rectangle<int>& area, const juce::String& name, const juce::PopupMenu::Options&) override
    {
        label (g, name.toLowerCase(), area.withTrimmedLeft (26).withTrimmedTop (4));
    }
    void drawPopupMenuItemWithOptions (juce::Graphics& g, const juce::Rectangle<int>& area, bool isHighlighted, const juce::PopupMenu::Item& item, const juce::PopupMenu::Options&) override
    {
        if (item.isSeparator) { hairlineH (g, (float) area.getX(), (float) area.getCentreY(), (float) area.getWidth()); return; }
        const bool hot = isHighlighted && item.isEnabled;
        juce::Colour fg = item.colour != juce::Colour() ? item.colour : col::ink;
        if (hot) { g.setColour (col::orange); g.fillRect (area); fg = col::onOrange; }
        if (! item.isEnabled) fg = col::dim;
        if (item.isTicked) square (g, (float) area.getX() + 10.0f, (float) area.getCentreY() - 3.0f, 6.0f, true, hot ? fg : col::orange);
        g.setColour (fg); g.setFont (getPopupMenuFont());
        auto r = area.withTrimmedLeft (26).withTrimmedRight (10);
        if (item.subMenu != nullptr) { g.setFont (mono (12.0f)); g.drawText (">", r.removeFromRight (14), juce::Justification::centredRight, false); g.setFont (getPopupMenuFont()); }
        if (item.shortcutKeyDescription.isNotEmpty())
        {
            g.setColour (hot ? fg : col::dim); g.setFont (mono (11.5f));
            g.drawText (item.shortcutKeyDescription.toLowerCase(), r, juce::Justification::centredRight, false);
            g.setColour (fg); g.setFont (getPopupMenuFont());
        }
        g.drawText (item.text, r, juce::Justification::centredLeft, true);
    }
    void drawPopupMenuUpDownArrowWithOptions (juce::Graphics& g, int w, int h, bool up, const juce::PopupMenu::Options&) override
    {
        g.setColour (col::dimInk); g.setFont (mono (11.0f));
        g.drawText (up ? "less" : "more", 0, 0, w, h, juce::Justification::centred, false);
    }

    // ---- dialogs: a flat field with a hairline round it, the question's mark in big light type; no shadow
    int getAlertBoxWindowFlags() override { return juce::ComponentPeer::windowAppearsOnTaskbar; }
    int getAlertWindowButtonHeight() override { return 30; }
    juce::Font getAlertWindowTitleFont() override { return sans (20.0f, true); }
    juce::Font getAlertWindowMessageFont() override { return sans (13.5f); }
    juce::Font getAlertWindowFont() override { return sans (13.0f); }
    void drawAlertBox (juce::Graphics& g, juce::AlertWindow& alert, const juce::Rectangle<int>& textArea, juce::TextLayout& textLayout) override
    {
        g.fillAll (col::grey);
        g.setColour (col::line); g.drawRect (alert.getLocalBounds(), 1);
        int iconSpace = 0;
        if (alert.getAlertType() != juce::MessageBoxIconType::NoIcon)
        {
            // (the window leaves 80 px for an icon: the mark, in Plex Mono Light)
            iconSpace = 80;
            const auto t = alert.getAlertType();
            g.setColour (col::dim); g.setFont (mono (54.0f, true));
            g.drawText (t == juce::MessageBoxIconType::WarningIcon ? "!" : t == juce::MessageBoxIconType::InfoIcon ? "i" : "?", 14, 10, 60, 64, juce::Justification::centred, false);
        }
        g.setColour (alert.findColour (juce::AlertWindow::textColourId));
        textLayout.draw (g, juce::Rectangle<int> (textArea.getX() + iconSpace, textArea.getY(), textArea.getWidth() - iconSpace, textArea.getHeight()).toFloat());
    }
    // ---- buttons (the dialogs'): words; the one return presses is an orange block, as is the one under the pointer
    static bool isPrimary (juce::Button& b) { return b.isRegisteredForShortcut (juce::KeyPress (juce::KeyPress::returnKey)); }
    juce::Font getTextButtonFont (juce::TextButton&, int) override { return mono (12.0f); }
    void drawButtonBackground (juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) override
    {
        g.setColour (down ? col::ink : (over || isPrimary (b)) ? col::orange : col::night);
        g.fillRect (b.getLocalBounds());
    }
    void drawButtonText (juce::Graphics& g, juce::TextButton& b, bool over, bool down) override
    {
        g.setColour (down ? col::night : (over || isPrimary (b)) ? col::onOrange : col::ink);
        g.setFont (mono (12.0f));
        g.drawText (b.getButtonText(), b.getLocalBounds().reduced (4, 0), juce::Justification::centred, true);
    }

    // ---- text fields: a flat deep field; an orange hairline while typing
    void fillTextEditorBackground (juce::Graphics& g, int w, int h, juce::TextEditor& ed) override
    {
        g.setColour (ed.findColour (juce::TextEditor::backgroundColourId)); g.fillRect (0, 0, w, h);
    }
    void drawTextEditorOutline (juce::Graphics& g, int w, int h, juce::TextEditor& ed) override
    {
        if (ed.hasKeyboardFocus (true) && ! ed.isReadOnly()) { g.setColour (ed.findColour (juce::TextEditor::focusedOutlineColourId)); g.drawRect (0, 0, w, h, 1); }
    }

    // ---- scroll bars: a thin flat thumb, nothing else
    bool areScrollbarButtonsVisible() override { return false; }
    int getDefaultScrollbarWidth() override { return 8; }
    void drawScrollbar (juce::Graphics& g, juce::ScrollBar& bar, int x, int y, int w, int h, bool vertical, int thumbStart, int thumbSize, bool over, bool down) override
    {
        if (thumbSize <= 0) return;
        g.setColour (bar.findColour (juce::ScrollBar::thumbColourId).withMultipliedAlpha (over || down ? 1.6f : 1.0f));
        if (vertical) g.fillRect (x + w - 4, thumbStart, 3, thumbSize); else g.fillRect (thumbStart, y + h - 4, thumbSize, 3);
    }

    // ---- tips: a flat ink tag
    void drawTooltip (juce::Graphics& g, const juce::String& text, int w, int h) override
    {
        g.fillAll (col::ink);
        g.setColour (col::night); g.setFont (mono (11.0f));
        g.drawFittedText (text, 6, 2, w - 12, h - 4, juce::Justification::centredLeft, 4);
    }
};
} // namespace um::ui
