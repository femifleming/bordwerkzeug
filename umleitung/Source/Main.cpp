// umleitung — the app: the model (saved in ~/Library/Application Support/umleitung), the engine, the window, and the
// menu bar item (sessions on and off, the system eq and its presets).
//   umleitung --scan-plugin <format> <file> <out.xml>    (the plug-in scanner's child process)
//   umleitung --screenshots <dir> [--demo]              (a picture of every page, then quit)
#include "ui/MainView.h"
#include "platform/Reopen.h"
#include "platform/Platform.h"
#include "SelfTest.h"
#include <iostream>

namespace um
{
class MenuBarItem : public juce::SystemTrayIconComponent
{
public:
    MenuBarItem (Model& m, Engine& e, std::function<void()> showWindow) : model (m), engine (e), show (std::move (showWindow))
    {
        juce::Image img (juce::Image::ARGB, 44, 44, true);
        { juce::Graphics g (img); g.setColour (os::kMac ? juce::Colours::black : ui::col::orange); /* (the mac tints it; a tray shows it as it is: orange, on a dark or a light bar) */ g.fillRect (6, 10, 32, 24); }
        setIconImage (img, img);
        setIconTooltip ("umleitung");
    }
    void mouseDown (const juce::MouseEvent&) override
    {
        juce::PopupMenu m; int k = 1; std::vector<juce::ValueTree> ss;
        auto eqs = engine.systemEqSession();
        m.addItem (900, "system eq", true, (bool) eqs[ids::on]);
        juce::PopupMenu pre; int pk = 1000; for (auto& [n, g] : ui::EqPage::presets()) pre.addItem (pk++, n);
        m.addSubMenu ("eq preset", pre);
        m.addSeparator();
        for (auto s : model.root) if (s.hasType (ids::session) && s[ids::kind].toString() != "system eq") { ss.push_back (s); m.addItem (k++, s[ids::name].toString(), true, (bool) s[ids::on]); }
        m.addSeparator(); m.addItem (800, "open umleitung"); m.addItem (801, "quit");
        m.showMenuAsync (juce::PopupMenu::Options(), [this, ss, eqs] (int r) mutable
        {
            if (r >= 1 && r <= (int) ss.size()) ss[(size_t) r - 1].setProperty (ids::on, ! (bool) ss[(size_t) r - 1][ids::on], nullptr);
            else if (r == 900) eqs.setProperty (ids::on, ! (bool) eqs[ids::on], nullptr);
            else if (r >= 1000) { const auto& p = ui::EqPage::presets()[(size_t) (r - 1000)]; for (auto b : eqs) if (b.hasType (ids::block) && typeFromId (b[ids::type]) == BlockType::Eq) b.setProperty (ids::bands, Model::graphicText (p.second), nullptr); eqs.setProperty (ids::on, true, nullptr); }
            else if (r == 800) show();
            else if (r == 801) juce::JUCEApplication::getInstance()->systemRequestedQuit();
        });
    }
    Model& model; Engine& engine; std::function<void()> show;
};

class App : public juce::JUCEApplication, private juce::ValueTree::Listener, private juce::Timer
{
public:
    const juce::String getApplicationName() override { return "umleitung"; }
    const juce::String getApplicationVersion() override { return JUCE_APPLICATION_VERSION_STRING; }
    /** one window at a time, but the plug-in scanner (the app started again with --scan-plugin) and the screenshots
        always run: a second copy is otherwise handed to the first and quits, and every scan looked like a crash */
    bool moreThanOneInstanceAllowed() override
    {
        const auto cl = getCommandLineParameters();
        return cl.contains ("--scan-plugin") || cl.contains ("--screenshots") || cl.contains ("--scan-all") || cl.contains ("--self-test");
    }

    static juce::File dataDir()
    {
        // (UMLEITUNG_DATA: another folder, for tests that run the real app without touching the user's settings)
        return os::dataDir();
    }

    void initialise (const juce::String& cl) override
    {
        const auto args = juce::StringArray::fromTokens (cl, true);
        if (args.size() >= 4 && args[0] == "--scan-plugin")
        {
            // the scanner: describe the file, then leave at once (some plug-ins crash in their own clean-up at exit:
            // that would show a crash report for something that went fine)
            // (with the message loop running: some plug-ins (Arturia's) only describe themselves once it is)
            juce::MessageManager::callAsync ([args] { std::_Exit (PluginHost::scanChild (args[1].unquoted(), args[2].unquoted(), juce::File (args[3].unquoted()))); });
            return;
        }
        if (args.contains ("--scan-all"))
        {
            // every plug-in, from the command line (each in its own child process, as the plug-ins page does)
            PluginHost ph (dataDir());
            int lastPct = -1;
            const int n = ph.scan ([&lastPct] (float p, const juce::String& f) { const int pc = juce::roundToInt (p * 100); if (pc != lastPct) { lastPct = pc; std::cout << pc << "% " << juce::File (f).getFileName() << std::endl; } });
            std::cout << "found " << ph.known.getNumTypes() << " (" << n << " new), left out " << ph.blacklisted().size() << (ph.scannerBroken ? ", the scanner couldn't run: " + ph.lastError : juce::String()) << std::endl;
            setApplicationReturnValue (ph.scannerBroken ? 1 : 0); quit(); return;
        }
        if (args.size() >= 3 && args[0] == "--self-test-tone")
        {
            // the self-test's tone app (an ordinary app playing a sine, for umleitung to capture)
            tone = std::make_unique<ToneChild> (args[1].getDoubleValue(), juce::File::getCurrentWorkingDirectory().getChildFile (args[2].unquoted()));
            startTimer (100); return;
        }
        if (args.contains ("--self-test"))
        {
            if (const int at = args.indexOf ("--log"); at >= 0 && at + 1 < args.size()) { selfTestLog() = juce::File::getCurrentWorkingDirectory().getChildFile (args[at + 1].unquoted()); selfTestLog().deleteFile(); }
            // headless: the engine on this computer's audio system, checked (exit code: the checks that failed)
            file = juce::File::createTempFile (".xml");
            plugins = std::make_unique<PluginHost> (juce::File::createTempFile ("").getSiblingFile ("umleitung-self-test-data"));
            engine = std::make_unique<Engine> (model, plugins.get());
            selfTest = std::make_unique<SelfTest> (model, *engine, args.contains ("--require-audio"), [this] (int failed) { setApplicationReturnValue (failed); juce::MessageManager::callAsync ([this] { quit(); }); });
            return;
        }
        const int shotsAt = args.indexOf ("--screenshots");
        const bool shots = shotsAt >= 0 && shotsAt + 1 < args.size();
        dataDir().createDirectory();
        file = shots ? juce::File::createTempFile (".xml") : dataDir().getChildFile ("umleitung.xml");
        if (auto x = juce::XmlDocument::parse (file)) { auto t = juce::ValueTree::fromXml (*x); if (t.hasType (ids::umleitung)) model.root = t; }
        for (auto s : model.root) if (s.hasType (ids::session) && (bool) s[ids::on] && s[ids::kind].toString() != "system eq") { model.runOnly (s); break; }   // (saved by a version that ran several)
        // (a test run keeps a theme of its own: in its data folder, or none)
        if (juce::SystemStats::getEnvironmentVariable ("UMLEITUNG_DATA", {}).isNotEmpty()) bord::themeTestDir = dataDir();
        else if (shots) bord::themeTestDir = file.getSiblingFile (file.getFileNameWithoutExtension());
        ui::theme = bord::readTheme (bord::sharedThemeFile());
        ui::setDark ((bool) model.settings().getProperty ("dark", true));   // dark unless set otherwise
        ui::motion = ! ui::systemReducesMotion();
        // a still, off-screen run for the pictures: nothing moves, no window is shown and no dock icon either
        // (--demo-live keeps its window: its analysers only run while they are showing)
        const bool live = args.contains ("--demo-live");
        ui::still = shots;
       #if JUCE_MAC
        if (shots && ! live) juce::Process::setDockIconVisible (false);
       #endif
        look = std::make_unique<ui::Look>();
        juce::LookAndFeel::setDefaultLookAndFeel (look.get());
        plugins = std::make_unique<PluginHost> (dataDir());
        engine = std::make_unique<Engine> (model, plugins.get());
        if (shots && (args.contains ("--demo") || live)) demo (live);
        window = std::make_unique<Window> (*this, ! shots || live);
        model.root.addListener (this);
        if (! shots && (bool) model.settings().getProperty ("menubar", true)) menuBar = std::make_unique<MenuBarItem> (model, *engine, [this] { showWindow(); });
        if (! shots) onAppReopen ([this] { showWindow(); });   // the dock icon, or opening the app again
        if (shots)
        {
            const auto dir = juce::File::getCurrentWorkingDirectory().getChildFile (args[shotsAt + 1].unquoted());
            window->view()->screenshots (dir, watchBlock);
            if (! live)
            {
                // what JUCE draws itself (dialogs, a menu), then a few pages in the other palette
                window->view()->extraShots (dir, ui::isDark() ? "dark" : "light", true);
                const bool was = ui::isDark();
                ui::setDark (! was); look->refresh(); window->rebuild();
                window->view()->extraShots (dir, ui::isDark() ? "dark" : "light", false);
                ui::setDark (was); look->refresh();
            }
            quit();
        }
    }
    void shutdown() override
    {
        selfTest.reset(); tone.reset();
        if (file != juce::File()) { if (engine) engine->keepPluginStates(); save(); }   // (plug-ins that are running: their state now)
        menuBar.reset(); window.reset();
        engine.reset(); plugins.reset();
        juce::LookAndFeel::setDefaultLookAndFeel (nullptr); look.reset();
    }
    void systemRequestedQuit() override { quit(); }
    void anotherInstanceStarted (const juce::String&) override { showWindow(); }
    /** the window back, in front, wherever it went (hidden by its close button, or minimised) */
    void showWindow()
    {
        if (! window) return;
        juce::Process::makeForegroundProcess();
        if (window->isMinimised()) window->setMinimised (false);
        window->setVisible (true); window->toFront (true);
    }

    void save() { if (auto x = model.root.createXml()) x->writeTo (file); }
    /** sessions to look at in the screenshots */
    int watchBlock = 0;
    void demo (bool live)
    {
        auto s = model.addSession ("call to virtual device");
        auto app = model.addBlock (s, BlockType::App, 20, 40); app.setProperty (ids::name, "music", nullptr); app.setProperty (ids::bundles, "com.apple.Music", nullptr);
        auto mic = model.addBlock (s, BlockType::Tone, 20, 160); mic.setProperty (ids::name, "test tone", nullptr);
        auto pl = model.addBlock (s, BlockType::Peq, 250, 100);
        auto lev = model.addBlock (s, BlockType::Leveler, 480, 100);
        auto out = model.addBlock (s, BlockType::Output, 710, 40); out.setProperty (ids::name, "virtual device", nullptr);
        auto rec = model.addBlock (s, BlockType::Recorder, 710, 160);
        auto met = model.addBlock (s, BlockType::Meter, 710, 280);
        model.connect (s, app[ids::id], pl[ids::id]); model.connect (s, mic[ids::id], pl[ids::id]); model.connect (s, pl[ids::id], lev[ids::id]);
        for (auto b : { out, rec, met }) model.connect (s, lev[ids::id], b[ids::id]);
        model.addSession ("podcast");
        if (live)
        {
            // a sweep and a tone through the parametric eq, out through BlackHole 16ch (silent), metered
            model.settings().setProperty (ids::device, "BlackHole16ch_UID", nullptr);
            app.setProperty (ids::bypass, true, nullptr);
            mic.setProperty (ids::shape, 3, nullptr); mic.setProperty (ids::level, -14.0f, nullptr);
            auto t2 = model.addBlock (s, BlockType::Tone, 20, 280); t2.setProperty (ids::shape, 1, nullptr); t2.setProperty (ids::level, -30.0f, nullptr); t2.setProperty (ids::name, "pink noise", nullptr);
            model.connect (s, t2[ids::id], pl[ids::id]);
            pl.setProperty (ids::bands, Model::peqText ({ { 3, 60, 0, 0.7f, true }, { 0, 2500, 6, 1.5f, true }, { 2, 9000, -4, 0.7f, true } }), nullptr);
            out.setProperty (ids::device, "BlackHole16ch_UID", nullptr);
            rec.setProperty (ids::armed, false, nullptr);
            s.setProperty (ids::on, true, nullptr);
            engine->rebuild();
            juce::Thread::sleep (1500);
            watchBlock = met[ids::id];
        }
    }

private:
    class Window : public juce::DocumentWindow
    {
    public:
        Window (App& a, bool visible) : DocumentWindow ("umleitung", ui::col::night, 0), app (a)
        {
            // seamless: no title bar and no window buttons; the header moves it (double-click: full screen),
            // cmd W closes, cmd M minimises, ctrl cmd F full screen
            setUsingNativeTitleBar (false); setTitleBarHeight (0);
            auto* v = new ui::MainView (a.model, *a.engine, *a.plugins);
            v->onDark = [this] (bool d) { ui::setDark (d); if (app.look) app.look->refresh(); setBackgroundColour (ui::col::night); app.save(); juce::MessageManager::callAsync ([this] { rebuild(); }); };
            v->onTheme = [this] (std::optional<bord::Theme> t) { if (! bord::saveSharedTheme (t)) view()->ctx.status ("the theme could not be saved"); setTheme (t); };
            v->onMenuBar = [this] (bool on) { if (on && ! app.menuBar) app.menuBar = std::make_unique<MenuBarItem> (app.model, *app.engine, [this] { app.showWindow(); }); else if (! on) app.menuBar.reset(); };
            v->setSize (1440, 900);
            setContentOwned (v, true);
            setResizable (true, false); setResizeLimits (1100, 700, 4000, 3000);
            centreWithSize (getWidth(), getHeight());
            setVisible (visible);
        }
        ui::MainView* view() { return dynamic_cast<ui::MainView*> (getContentComponent()); }
        /** (later: the settings row that asked for it is made again) */
        void setTheme (std::optional<bord::Theme> t)
        {
            juce::MessageManager::callAsync ([w = juce::Component::SafePointer<Window> (this), t]
            {
                if (! w || t == ui::theme) return;
                ui::theme = t; ui::setDark (ui::isDark()); if (w->app.look) w->app.look->refresh();
                w->setBackgroundColour (ui::col::night); w->view()->recolour();
            });
        }
        /** back from another app: the theme may have been changed there */
        void activeWindowStatusChanged() override { DocumentWindow::activeWindowStatusChanged(); if (isActiveWindow() && view()) setTheme (bord::readTheme (bord::sharedThemeFile())); }
        void rebuild() { const auto b = getBounds(); auto* v = new ui::MainView (app.model, *app.engine, *app.plugins); v->onDark = view()->onDark; v->onTheme = view()->onTheme; v->onMenuBar = view()->onMenuBar; setContentOwned (v, false); setBounds (b); }
        void closeButtonPressed() override
        {
            // with the menu bar item, closing the window leaves umleitung running (the sessions go on); the menu bar
            // item's "open umleitung", the dock icon or opening the app again brings it back
            if (app.menuBar) setVisible (false); else juce::JUCEApplication::getInstance()->systemRequestedQuit();
        }
        App& app;
    };
    void valueTreePropertyChanged (juce::ValueTree&, const juce::Identifier&) override { startTimer (1500); }
    void valueTreeChildAdded (juce::ValueTree&, juce::ValueTree&) override { startTimer (1500); }
    void valueTreeChildRemoved (juce::ValueTree&, juce::ValueTree&, int) override { startTimer (1500); }
    void timerCallback() override
    {
        if (tone) { if (tone->finished()) { stopTimer(); quit(); } return; }
        stopTimer(); save();
    }

    Model model; juce::File file;
    std::unique_ptr<PluginHost> plugins;
    std::unique_ptr<Engine> engine;
    std::unique_ptr<ui::Look> look;
    std::unique_ptr<Window> window;
    std::unique_ptr<MenuBarItem> menuBar;
    std::unique_ptr<SelfTest> selfTest;
    std::unique_ptr<ToneChild> tone;
};
} // namespace um

START_JUCE_APPLICATION (um::App)
