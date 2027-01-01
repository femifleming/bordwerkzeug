#include "MainView.h"

namespace um::ui
{
namespace
{
/** a plug-in's own window; its state goes back into the block when it closes */
class PluginWindow : public juce::DocumentWindow
{
public:
    PluginWindow (juce::AudioProcessorEditor* ed, const juce::String& title, std::function<void()> closed)
        : DocumentWindow (title, juce::Colours::black, DocumentWindow::closeButton), onClosed (std::move (closed))
    {
        setUsingNativeTitleBar (true); setContentOwned (ed, true); setResizable (ed->isResizable(), false);
        centreWithSize (getWidth(), getHeight()); setVisible (true);
    }
    void closeButtonPressed() override { if (onClosed) juce::MessageManager::callAsync (onClosed); }
    std::function<void()> onClosed;
};
}

MainView::MainView (Model& m, Engine& e, PluginHost& p)
    : ctx { m, e, p, {}, {}, {}, {} }
{
    ctx.show = [this] (int pg, int sid) { show (pg, sid); };
    ctx.status = [this] (const juce::String& s) { statusText = s; statusAt = juce::Time::getMillisecondCounter(); repaint (0, getHeight() - kFooter, getWidth(), kFooter); };
    ctx.openPlugin = [this] (int id) { openPlugin (id); };
    ctx.watch = [this] (int id) { show (Meters); meters->watch (id); };
    sessions = std::make_unique<SessionPage> (ctx); eq = std::make_unique<EqPage> (ctx); devices = std::make_unique<DevicesPage> (ctx);
    meters = std::make_unique<MetersPage> (ctx); recordings = std::make_unique<RecordingsPage> (ctx); plugins = std::make_unique<PluginsPage> (ctx); settings = std::make_unique<SettingsPage> (ctx);
    for (int i = 0; i < NumPages; ++i) addChildComponent (pageAt (i));
    settings->onDark = [this] (bool d) { if (onDark) onDark (d); };
    settings->onTheme = [this] (std::optional<bord::Theme> t) { if (onTheme) onTheme (t); };
    settings->onMenuBar = [this] (bool d) { if (onMenuBar) onMenuBar (d); };
    // a plug-in instance about to go (its session stopped, its block removed, the devices changed): its window first
    pluginGoingOwner = this;
    pluginGoing = [this] (juce::AudioProcessor* p)
    {
        if (! juce::MessageManager::existsAndIsCurrentThread()) return;
        for (auto it = pluginWindows.begin(); it != pluginWindows.end();)
        {
            auto* ed = dynamic_cast<juce::AudioProcessorEditor*> (it->second->getContentComponent());
            if (ed && ed->getAudioProcessor() == p) { if (auto* pw = dynamic_cast<PluginWindow*> (it->second.get())) pw->onClosed = nullptr; it = pluginWindows.erase (it); }
            else ++it;
        }
    };
    m.root.addListener (this);
    auto list = sessionList();
    show (Sessions, list.empty() ? 0 : (int) list.front()[ids::id]);
    setWantsKeyboardFocus (true);
    startTimerHz (30);
}
MainView::~MainView() { stopTimer(); if (pluginGoingOwner == this) { pluginGoing = nullptr; pluginGoingOwner = nullptr; } ctx.model.root.removeListener (this); for (auto& [id, w] : pluginWindows) if (auto* pw = dynamic_cast<PluginWindow*> (w.get())) pw->onClosed = nullptr; pluginWindows.clear(); }

PageBase* MainView::pageAt (int p)
{
    switch (p) { case Sessions: return sessions.get(); case SystemEq: return eq.get(); case Devices: return devices.get(); case Meters: return meters.get(); case Recordings: return recordings.get(); case Plugins: return plugins.get(); default: return settings.get(); }
}
std::vector<juce::ValueTree> MainView::sessionList() const
{
    std::vector<juce::ValueTree> v;
    for (auto s : ctx.model.root) if (s.hasType (ids::session) && s[ids::kind].toString() != "system eq") v.push_back (s);
    return v;
}
void MainView::show (int p, int sid)
{
    page = juce::jlimit (0, NumPages - 1, p);
    if (page == Sessions) { if (sid == 0) { auto l = sessionList(); if (! l.empty()) sid = l.front()[ids::id]; } sessionShown = sid; sessions->setSession (sid); }
    for (int i = 0; i < NumPages; ++i) pageAt (i)->setVisible (i == page);
    pageAt (page)->refresh();
    resized(); repaint();
}
void MainView::filesDropped (const juce::StringArray& f, int, int)
{
    if (auto t = bord::readTheme (juce::File (f[0]))) { if (onTheme) onTheme (t); }
    else ctx.status ("that is not a theme file");
}
void MainView::newSession()
{
    auto s = ctx.model.addSession ("session " + juce::String ((int) sessionList().size() + 1));
    show (Sessions, s[ids::id]);
}

void MainView::openPlugin (int id)
{
    if (auto it = pluginWindows.find (id); it != pluginWindows.end()) { it->second->toFront (true); return; }
    auto* rt = ctx.engine.runtime (id);
    if (! rt || ! rt->plugin) { ctx.status ("the plug-in isn't running: switch its session on (and choose a plug-in)"); return; }
    auto* ed = rt->plugin->createEditorIfNeeded();
    if (! ed) { ctx.status ("this plug-in has no window of its own"); return; }
    pluginWindows[id] = std::make_unique<PluginWindow> (ed, rt->plugin->getName(), [this, id]
    {
        // keep its state in the session, then close
        if (auto* r = ctx.engine.runtime (id)) if (r->plugin)
            for (auto s : ctx.model.root) if (auto b = Model::blockById (s, id); b.isValid()) { juce::MemoryBlock mb; r->plugin->getStateInformation (mb); b.setProperty (ids::state, mb.toBase64Encoding(), nullptr); }
        pluginWindows.erase (id);
    });
}

void MainView::timerCallback()
{
    // every gesture is an undo step of its own (a drag: one, until the button is up)
    if (! juce::Component::isMouseButtonDownAnywhere()) ctx.model.undo.beginNewTransaction();
    if (auto* p = pageAt (page)) { p->tick(); p->tickHeader(); }
    // a plug-in window whose instance went away (its session stopped) closes
    for (auto it = pluginWindows.begin(); it != pluginWindows.end();)
    {
        auto* rt = ctx.engine.runtime (it->first);
        auto* ed = dynamic_cast<juce::AudioProcessorEditor*> (it->second->getContentComponent());
        if (! rt || ! rt->plugin || (ed && ed->getAudioProcessor() != rt->plugin.get())) it = pluginWindows.erase (it); else ++it;
    }
    if (statusText.isNotEmpty() && juce::Time::getMillisecondCounter() - statusAt > 6000) { statusText.clear(); }
    repaint (0, 0, getWidth(), kHeader);
    repaint (0, kHeader, kSide, getHeight() - kHeader);
    repaint (kSide, getHeight() - kFooter, getWidth() - kSide, kFooter);
}

juce::Rectangle<int> MainView::tabRect (int p) const
{
    // the pages, side by side after the name; "system eq" leaves room for the mark that says it is on
    const auto f = mono (13.0f);
    int x = 172;
    for (int i = 0; i <= p; ++i)
    {
        const int w = (int) std::ceil (width (f, pageName (i))) + 20 + (i == SystemEq ? 12 : 0);
        if (i == p) return { x, 9, w, kHeader - 18 };
        x += w + 4;
    }
    return {};
}
int MainView::thingAt (juce::Point<int> p) const
{
    if (p.y < kHeader) { for (int i = 0; i < NumPages; ++i) if (tabRect (i).expanded (2, 9).contains (p)) return i; return -1; }
    if (p.x >= kSide) return -1;
    const int n = (int) sessionList().size();
    for (int i = 0; i < n; ++i) if (sessionRow (i).contains (p)) return 100 + i;
    if (sessionRow (n).translated (0, 6).contains (p)) return 99;
    return -1;
}

void MainView::paint (juce::Graphics& g)
{
    const int W = getWidth(), H = getHeight();
    // ---- the header strip: the name, the pages, the engine's state, the page counter
    g.setColour (col::strip); g.fillRect (0, 0, W, kHeader);
    g.setColour (col::stripInk); g.setFont (sans (22.0f, true)); g.drawText ("umleitung", 16, 0, 150, kHeader, juce::Justification::centredLeft);
    for (int p = 0; p < NumPages; ++p)
    {
        const auto r = tabRect (p);
        juce::Colour fg = col::stripInk;
        if (p == page) { g.setColour (col::orange); g.fillRect (r); fg = col::onOrange; }
        else if (p == hot) { g.setColour (col::stripInk.withAlpha (0.12f)); g.fillRect (r); }
        g.setColour (fg); g.setFont (mono (13.0f));
        g.drawText (pageName (p), r.getX() + 10, r.getY(), r.getWidth() - 20, r.getHeight(), juce::Justification::centredLeft, false);
        if (p == SystemEq) square (g, (float) r.getRight() - 15.0f, (float) r.getCentreY() - 3.0f, 6.0f, (bool) ctx.engine.systemEqSession()[ids::on], fg.withAlpha (p == page ? 1.0f : 0.8f));
    }
    auto& h = ctx.engine.host();
    {
        const auto pill = juce::Rectangle<float> ((float) W - 64.0f, 12.0f, 48.0f, (float) kHeader - 24.0f);
        g.setColour (col::stripField); g.fillRoundedRectangle (pill, 3.0f);
        g.setColour (col::stripInk); g.setFont (mono (12.0f)); g.drawText (juce::String (page + 1) + "/" + juce::String ((int) NumPages), pill, juce::Justification::centred, false);
        const juce::String st = ctx.engine.lastError().isNotEmpty() ? juce::String ("see the engine")
                              : h.running() ? juce::String (h.layout().sampleRate / 1000.0, 1) + " khz   load " + juce::String (juce::roundToInt (h.load() * 100)) + " %"
                                            : juce::String ("nothing running");
        const int left = tabRect (NumPages - 1).getRight() + 16;
        g.setColour (ctx.engine.lastError().isNotEmpty() ? col::red : col::stripDim); g.setFont (mono (12.0f));
        g.drawText (st, left, 0, W - 76 - left, kHeader, juce::Justification::centredRight, true);
    }
    // how far along the pages: a line under the strip
    g.setColour (col::orange); g.fillRect (0.0f, (float) kHeader - 2.0f, progress.to ((float) W * (float) (page + 1) / (float) NumPages, 0.25f), 2.0f);

    // ---- the footer strip: what just happened (or what umleitung is), the counts, the version
    g.setColour (col::strip); g.fillRect (0, H - kFooter, W, kFooter);
    const auto list = sessionList();
    int running = 0, recording = 0;
    std::vector<bool> recs;
    for (auto s : list)
    {
        if ((bool) s[ids::on]) ++running;
        bool rec = false; for (auto b : s) if (b.hasType (ids::block) && typeFromId (b[ids::type]) == BlockType::Recorder && ctx.engine.recording (b[ids::id])) rec = true;
        recs.push_back (rec); if (rec) ++recording;
    }
    g.setFont (mono (11.0f));
    g.setColour (statusText.isNotEmpty() ? col::stripInk : col::stripFaint);
    g.drawText (statusText.isNotEmpty() ? statusText : "route, process, record " + juce::String (um::os::kMac ? "the mac's" : "your") + " sound", 16, H - kFooter, W / 2 - 140, kFooter, juce::Justification::centredLeft, true);
    g.setColour (col::stripDim);
    g.drawText (juce::String ((int) list.size()) + " sessions   " + juce::String (running) + " running   " + juce::String (recording) + " recording", W / 2 - 160, H - kFooter, 320, kFooter, juce::Justification::centred, false);
    g.drawText ("umleitung " + juce::String (JUCE_APPLICATION_VERSION_STRING), W - 216, H - kFooter, 200, kFooter, juce::Justification::centredRight, false);

    // ---- the column of sessions (the main field, a hairline on its right)
    const int top = kHeader, bottom = H - kFooter;
    g.setColour (col::grey); g.fillRect (0, top, kSide, bottom - top);
    hairlineV (g, (float) kSide - 1.0f, (float) top, (float) (bottom - top));
    label (g, "sessions", { 16, top + 12, 120, 14 });
    for (int i = 0; i < (int) list.size(); ++i)
    {
        // a session: the square switches it (filled: on), its name, what it is doing; the one shown has the orange bar
        auto s = list[(size_t) i]; const auto r = sessionRow (i);
        const bool sel = page == Sessions && (int) s[ids::id] == sessionShown, on = s[ids::on];
        if (sel) { g.setColour (col::night); g.fillRect (r); g.setColour (col::orange); g.fillRect (r.withWidth (3)); }
        else if (hot == 100 + i) { g.setColour (col::ink.withAlpha (0.07f)); g.fillRect (r); }
        square (g, 16.0f, (float) r.getCentreY() - 4.0f, 8.0f, on, on ? col::ink : col::dim);
        g.setColour (col::ink); g.setFont (sans (13.5f)); g.drawText (s[ids::name].toString(), 34, r.getY(), kSide - 34 - 46, r.getHeight(), juce::Justification::centredLeft, true);
        g.setColour (recs[(size_t) i] ? col::red : on ? col::dimInk : col::dim); g.setFont (mono (11.0f));
        g.drawText (recs[(size_t) i] ? "rec" : on ? "on" : "off", kSide - 46, r.getY(), 34, r.getHeight(), juce::Justification::centredRight, false);
    }
    // an action: a row, its shortcut on the right; orange under the pointer
    draw::row (g, sessionRow ((int) list.size()).translated (0, 6).toFloat().withTrimmedLeft (8.0f).withTrimmedRight (8.0f), "new session", um::os::kMac ? "cmd N" : "ctrl N",
               hot == 99 ? draw::State::hot : draw::State::idle, 13.0f, true, 8.0f);
    // the engine
    {
        std::vector<std::pair<juce::String, juce::String>> rows;
        if (h.running())
        {
            rows.push_back ({ "rate", juce::String (h.layout().sampleRate / 1000.0, 1) + " khz" });
            rows.push_back ({ "buffer", juce::String (h.layout().bufferSize) + " samples" });
            rows.push_back ({ "in / out", juce::String (h.layout().totalIn) + " / " + juce::String (h.layout().totalOut) });
            rows.push_back ({ "load", juce::String (juce::roundToInt (h.load() * 100)) + " %" });
            rows.push_back ({ "dropouts", juce::String (h.overloads()) });
        }
        else rows.push_back ({ "nothing running", {} });
        const auto err = ctx.engine.lastError();
        const int errH = err.isEmpty() ? 0 : 56;
        int y = bottom - 10 - errH - (int) rows.size() * 20;
        hairlineH (g, 0.0f, (float) y - 28.0f, (float) kSide - 1.0f);
        label (g, "engine", { 16, y - 22, 120, 14 });
        for (auto& [k, v] : rows) { draw::row (g, juce::Rectangle<float> (8.0f, (float) y, (float) kSide - 17.0f, 20.0f), k, v, draw::State::idle, 12.0f, false, 8.0f); y += 20; }
        if (err.isNotEmpty()) { g.setColour (col::red); g.setFont (mono (10.0f)); g.drawFittedText (err, 16, y + 2, kSide - 30, errH - 4, juce::Justification::topLeft, 4); }
    }
}
void MainView::resized()
{
    for (int i = 0; i < NumPages; ++i) pageAt (i)->setBounds (kSide, kHeader, getWidth() - kSide, getHeight() - kHeader - kFooter);
}
void MainView::mouseMove (const juce::MouseEvent& e) { const int t = thingAt (e.getPosition()); if (t != hot) { hot = t; repaint(); } }
void MainView::mouseExit (const juce::MouseEvent&) { if (hot != -1) { hot = -1; repaint(); } }
void MainView::mouseDown (const juce::MouseEvent& e)
{
    const int t = thingAt (e.getPosition());
    if (t < 0 && e.y < kHeader) { if (auto* w = window(); w && ! w->isFullScreen()) dragger.startDraggingComponent (w, e.getEventRelativeTo (w)); return; }   // the header moves the window (it has no title bar)
    if (t >= 0 && t < NumPages) { show (t); return; }
    if (t == 99) { newSession(); return; }
    if (t >= 100)
    {
        auto list = sessionList();
        if (t - 100 >= (int) list.size()) return;
        auto s = list[(size_t) (t - 100)];
        if (e.mods.isPopupMenu() || e.x < 34) { s.setProperty (ids::on, ! (bool) s[ids::on], nullptr); return; }   // the square switches it
        show (Sessions, s[ids::id]);
    }
}
juce::DocumentWindow* MainView::window() { return dynamic_cast<juce::DocumentWindow*> (getTopLevelComponent()); }
void MainView::mouseDrag (const juce::MouseEvent& e) { if (auto* w = window(); w && e.mouseDownPosition.y < kHeader && thingAt (e.mouseDownPosition.toInt()) < 0 && ! w->isFullScreen()) dragger.dragComponent (w, e.getEventRelativeTo (w), nullptr); }
void MainView::mouseDoubleClick (const juce::MouseEvent& e) { if (auto* w = window(); w && e.y < kHeader && thingAt (e.getPosition()) < 0) w->setFullScreen (! w->isFullScreen()); }
bool MainView::keyPressed (const juce::KeyPress& k)
{
    // the window's own controls, as keys (there is no title bar): close, minimise, full screen
    if (auto* w = window())
    {
        if (k == juce::KeyPress ('w', juce::ModifierKeys::commandModifier, 0)) { w->closeButtonPressed(); return true; }
        if (k == juce::KeyPress ('m', juce::ModifierKeys::commandModifier, 0)) { w->setMinimised (true); return true; }
        if (k == juce::KeyPress ('f', juce::ModifierKeys::commandModifier | juce::ModifierKeys::ctrlModifier, 0)) { w->setFullScreen (! w->isFullScreen()); return true; }
    }
    if (k == juce::KeyPress ('z', juce::ModifierKeys::commandModifier, 0)) { ctx.model.undo.undo(); return true; }
    if (k == juce::KeyPress ('z', juce::ModifierKeys::commandModifier | juce::ModifierKeys::shiftModifier, 0)) { ctx.model.undo.redo(); return true; }
    if (k == juce::KeyPress ('n', juce::ModifierKeys::commandModifier, 0)) { newSession(); return true; }
    for (int p = 0; p < NumPages; ++p) if (k == juce::KeyPress ('1' + p, juce::ModifierKeys::commandModifier, 0)) { show (p); return true; }
    return false;
}

void MainView::snapshot (const juce::File& f)
{
    auto img = createComponentSnapshot (getLocalBounds(), true, 1.0f);
    f.deleteFile();
    juce::FileOutputStream os (f); juce::PNGImageFormat png; png.writeImageToStream (img, os);
}
void MainView::extraShots (const juce::File& dir, const juce::String& prefix, bool dialogs)
{
    dir.createDirectory();
    for (int p : { (int) Sessions, (int) SystemEq, (int) Devices, (int) Settings })
    {
        show (p, p == Sessions ? sessionShown : 0);
        for (int k = 0; k < 6; ++k) timerCallback();
        snapshot (dir.getChildFile ("umleitung-" + prefix + "-" + juce::String (pageName (p)).replace (" ", "-") + ".png"));
    }
    if (! dialogs) return;
    // what JUCE draws itself, off screen: two dialogs as the app makes them (they are never shown), and a menu's rows
    auto write = [&dir] (const juce::Image& img, const juce::String& name)
    {
        auto f = dir.getChildFile (name); f.deleteFile();
        juce::FileOutputStream os (f); juce::PNGImageFormat png; png.writeImageToStream (img, os);
    };
    {
        juce::AlertWindow w ("timer", "start the session every day at a time (hh:mm, empty: never), and stop it after so many minutes (0: never)", juce::MessageBoxIconType::NoIcon);
        w.addTextEditor ("at", "08:30", "start at"); w.addTextEditor ("for", "90", "stop after (minutes)");
        w.addButton ("ok", 1, juce::KeyPress (juce::KeyPress::returnKey)); w.addButton ("cancel", 0);
        write (w.createComponentSnapshot (w.getLocalBounds(), true, 1.0f), "umleitung-dialog-timer.png");
    }
    {
        juce::AlertWindow w ("remove \"podcast\"?", "its blocks and wires go too (recordings stay where they are).", juce::MessageBoxIconType::QuestionIcon);
        w.addButton ("remove", 1, juce::KeyPress (juce::KeyPress::returnKey)); w.addButton ("keep", 0, juce::KeyPress (juce::KeyPress::escapeKey));
        write (w.createComponentSnapshot (w.getLocalBounds(), true, 1.0f), "umleitung-dialog-remove.png");
    }
    {
        auto& lf = getLookAndFeel();
        const juce::PopupMenu::Options opts;
        juce::PopupMenu m; m.addSectionHeader ("eq preset"); int k = 1;
        for (auto& [n, gains] : EqPage::presets()) { juce::ignoreUnused (gains); m.addItem (k, n, true, k == 2); if (++k > 6) break; }
        m.addSeparator(); m.addItem (800, "open umleitung"); m.addItem (801, "quit");
        std::vector<juce::PopupMenu::Item> items; std::vector<int> hs; int w = 0, h = 2;
        for (juce::PopupMenu::MenuItemIterator it (m); it.next();)
        {
            auto& item = it.getItem(); int iw = 0, ih = 0;
            if (item.isSectionHeader) lf.getIdealPopupMenuSectionHeaderSizeWithOptions (item.text, 0, iw, ih, opts);
            else lf.getIdealPopupMenuItemSizeWithOptions (item.text, item.isSeparator, 0, iw, ih, opts);
            items.push_back (item); hs.push_back (ih); w = std::max (w, iw); h += ih;
        }
        juce::Image img (juce::Image::ARGB, w + 2, h, true);
        {
            juce::Graphics g (img);
            lf.drawPopupMenuBackgroundWithOptions (g, img.getWidth(), img.getHeight(), opts);
            int y = 1;
            for (size_t i = 0; i < items.size(); ++i)
            {
                const juce::Rectangle<int> area (1, y, w, hs[i]);
                if (items[i].isSectionHeader) lf.drawPopupMenuSectionHeaderWithOptions (g, area, items[i].text, opts);
                else lf.drawPopupMenuItemWithOptions (g, area, i == 3, items[i], opts);
                y += hs[i];
            }
        }
        write (img, "umleitung-menu.png");
    }
}

void MainView::screenshots (const juce::File& dir, int watchBlock)
{
    dir.createDirectory();
    if (watchBlock) meters->watch (watchBlock);
    for (int p = 0; p < NumPages; ++p)
    {
        show (p, p == Sessions ? sessionShown : 0);
        if (watchBlock && p == Meters) meters->watch (watchBlock);
        for (int k = 0; k < (watchBlock ? 40 : 6); ++k) { if (watchBlock) juce::Thread::sleep (40); timerCallback(); }
        snapshot (dir.getChildFile ("umleitung-" + juce::String (p) + "-" + juce::String (pageName (p)).replace (" ", "-") + ".png"));
    }
    // the presets, one of them loaded
    if (auto* sp = dynamic_cast<SessionPage*> (pageAt (Sessions)))
    {
        show (Sessions, sessionShown); sp->loadPreset (presetTree (factoryPresets()[3])); sp->showPanel (SessionPage::Panel::presets); timerCallback();
        snapshot (dir.getChildFile ("umleitung-presets.png"));
        ctx.model.undo.undo(); sp->showPanel (SessionPage::Panel::blocks);
    }
    // the cables hanging loose
    ctx.model.settings().setProperty ("cables", "loose", nullptr); show (Sessions, sessionShown); timerCallback();
    snapshot (dir.getChildFile ("umleitung-cables-loose.png")); ctx.model.settings().removeProperty ("cables", nullptr);
    // the system eq in each of its modes (with something set, to see it)
    {
        auto es = ctx.model.eqSettings();
        auto st = [&] (const char* r) { return eq->stage (r); };
        PeqBand a; a.shape = 3; a.freq = 22; a.slope = 24; PeqBand b2; b2.freq = 3150; b2.db = -2.5; b2.q = 2.2; PeqBand c2; c2.shape = 2; c2.freq = 9000; c2.db = 1.5; c2.q = 0.7;
        st ("tone").setProperty (ids::bands, Model::peqText ({ a, b2, c2 }), nullptr);
        st ("correction").setProperty (ids::bands, "0 42.5 -6.3 4.1 1 12 0 1|0 42.5 -4.8 3.6 1 12 0 2|0 118 -3.2 6 1 12 0 0|0 260 2.1 2 1 12 0 1", nullptr); st ("correction").setProperty (ids::bypass, false, nullptr);
        st ("speakers").setProperty (ids::align, "-0.35 0.271 0 0|0 0 0 0", nullptr);
        for (int m = 0; m < EqPage::NumModes; ++m)
        {
            es.setProperty (ids::mode, m, nullptr);
            if (m == EqPage::ThirtyOne) { st ("graphic").setProperty ("count", 31, nullptr); std::vector<float> g31 (31, 0.0f); g31[3] = 2.5f; g31[4] = 3; g31[5] = 2; g31[22] = -1.75f; g31[29] = 1.25f; st ("graphic").setProperty (ids::bands, Model::graphicText (g31), nullptr); }
            if (m == EqPage::Ten || m == EqPage::Basic) { st ("graphic").setProperty ("count", 10, nullptr); st ("graphic").setProperty (ids::bands, "3 2 1 0 -0.5 0 0 0.75 1.5 2", nullptr); }
            show (SystemEq); eq->refresh();
            for (int k = 0; k < 8; ++k) { if (watchBlock) juce::Thread::sleep (30); timerCallback(); }
            snapshot (dir.getChildFile ("umleitung-eq-" + juce::String (m) + ".png"));
        }
    }
    // every block type's controls, in a scratch session
    auto scratch = ctx.model.addSession ("every block");
    show (Sessions, scratch[ids::id]);
    for (int t = 0; t < (int) BlockType::Count; ++t)
    {
        auto b = sessions->canvas.addBlockAt ((BlockType) t, { 40.0f + 200.0f * (float) (t % 4), 40.0f + 100.0f * (float) (t / 4) });
        for (int k = 0; k < 4; ++k) timerCallback();
        sessions->resized();
        snapshot (dir.getChildFile ("umleitung-block-" + juce::String (typeInfo ((BlockType) t).id) + ".png"));
    }
    scratch.getParent().removeChild (scratch, nullptr);
}
} // namespace um::ui
