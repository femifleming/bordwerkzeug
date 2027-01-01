#pragma once
// umleitung — the window: the header strip (the name, the pages as tabs, the engine's state and the page counter), the
// column of sessions on the left, the page it shows, and the footer strip (what just happened, counts, the version).
#include "SessionPage.h"
#include "Pages.h"

namespace um::ui
{
class MainView : public juce::Component, public juce::FileDragAndDropTarget, private juce::Timer, private juce::ValueTree::Listener
{
public:
    MainView (Model&, Engine&, PluginHost&);
    ~MainView() override;
    void paint (juce::Graphics&) override;
    void resized() override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent&) override;
    void mouseExit (const juce::MouseEvent&) override;
    bool keyPressed (const juce::KeyPress&) override;
    void show (int page, int sessionId = 0);
    int currentPage() const { return page; }
    void openPlugin (int blockId);
    void newSession();
    std::function<void (bool)> onDark, onMenuBar;
    std::function<void (std::optional<bord::Theme>)> onTheme;
    /** the colours changed: what keeps its own (the inspector's labels) is made again */
    void recolour() { show (page, sessionShown); sendLookAndFeelChange(); }
    /** a theme dropped on the window */
    bool isInterestedInFileDrag (const juce::StringArray& f) override { return f.size() == 1 && f[0].endsWithIgnoreCase (".svg"); }
    void filesDropped (const juce::StringArray&, int, int) override;
    /** a picture of every page (tests, the manual) */
    void screenshots (const juce::File& dir, int watchBlock = 0);
    /** a few pages again, as they are now (the light palette's pictures), and what JUCE draws itself: dialogs, a menu */
    void extraShots (const juce::File& dir, const juce::String& prefix, bool dialogs);
    Ctx ctx;
    std::unique_ptr<SessionPage> sessions;
    std::unique_ptr<EqPage> eq;
    std::unique_ptr<DevicesPage> devices;
    std::unique_ptr<MetersPage> meters;
    std::unique_ptr<RecordingsPage> recordings;
    std::unique_ptr<PluginsPage> plugins;
    std::unique_ptr<SettingsPage> settings;
private:
    void timerCallback() override;
    void valueTreeChildAdded (juce::ValueTree&, juce::ValueTree&) override { repaint (0, 0, kSide, getHeight()); }
    void valueTreeChildRemoved (juce::ValueTree&, juce::ValueTree&, int) override { repaint (0, 0, kSide, getHeight()); }
    void valueTreePropertyChanged (juce::ValueTree&, const juce::Identifier&) override { repaint (0, 0, kSide, getHeight()); }
    PageBase* pageAt (int p);
    std::vector<juce::ValueTree> sessionList() const;
    // where things are (the same for drawing and for clicking)
    juce::Rectangle<int> tabRect (int p) const;
    juce::Rectangle<int> sessionRow (int i) const { return { 0, kHeader + 34 + i * kRow, kSide - 1, kRow }; }
    /** what the pointer is on: a tab (0..), a session's row (100..), "new session" (99), or nothing (-1) */
    int thingAt (juce::Point<int> p) const;
    juce::DocumentWindow* window();
    juce::ComponentDragger dragger;
    void snapshot (const juce::File& f);
    int page = Sessions, sessionShown = 0, hot = -1;
    juce::String statusText; juce::uint32 statusAt = 0;
    Glide progress;
    std::map<int, std::unique_ptr<juce::DocumentWindow>> pluginWindows;
    static constexpr int kSide = 220, kHeader = 44, kFooter = 24, kRow = 28;
};
} // namespace um::ui
