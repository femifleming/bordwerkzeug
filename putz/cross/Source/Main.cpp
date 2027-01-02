// putz for Windows and Linux — the window, in the look of Luftlinie like the mac putz (kit/LOOK.md): a header strip with
// the page tabs and the page counter, a side column of action rows, boards on the second field, a footer strip; flat
// fields, hairlines, Inter and IBM Plex Mono, one orange.
//   putz              the app
//   putz --scan       a dry run of every rule of this system, printed (nothing is removed)
//   putz --selftest   the safety checks in a sandbox (see Core.h); --report <file> also writes the output to a file;
//                     --with-trash also moves a sandbox folder to the recycle bin / trash (for CI machines)
//   putz --screenshots <dir>   a picture of every page, drawn without a window
#include "Core.h"
#include "Controls.h"
#include <juce_gui_extra/juce_gui_extra.h>
#include <set>
#if JUCE_WINDOWS
 #ifndef NOMINMAX
  #define NOMINMAX
 #endif
 #include <windows.h>
 #include <shellapi.h>
#endif

using namespace putz;
namespace col = putz::ui::col;
using juce::Colour;

// ---- pages -------------------------------------------------------------------------------------------------------
enum class Page { health, clean, large, system, security };
struct PageInfo { Page page; const char* code; const char* title; const char* subtitle; };
static const PageInfo kPages[] = {
    { Page::health, "hc0", "health", "how this computer is doing, and what there is to clean" },
    { Page::clean, "cl1", "clean", "temp files, caches, browsers, the bin - analyse first, then clean" },
    { Page::large, "dk4", "large and old", "the biggest files you have not opened in a long time" },
    { Page::system, "mt7", "system", "places that need the system's permission" },
    { Page::security, "sc10", "security", "not an antivirus: new programs, a watch, a link check" },
};
constexpr int kNumPages = 5, kHeaderH = 44, kFooterH = 24, kSideW = 260, kRowH = 28;

/** the system asks for less motion (Windows: "show animations in Windows" off): values change without flapping */
static bool systemWantsStillness()
{
   #if JUCE_WINDOWS && defined (SPI_GETCLIENTAREAANIMATION)
    BOOL animations = TRUE;
    if (SystemParametersInfoW (SPI_GETCLIENTAREAANIMATION, 0, &animations, 0)) return animations == FALSE;
   #endif
    return false;
}

// ---- the header strip: the name, the page tabs, the system, the state, the page counter ----------------------------
struct Header : juce::Component, private juce::Timer
{
    int current = 0; std::function<void (int)> onPage;
    Header() { setOpaque (true); }
    void setBusy (bool b)
    {
        if (busy == b) return;
        busy = b; step = 0;
        if (busy && ! ui::still()) startTimer (90); else stopTimer();
        repaint();
    }
    juce::Rectangle<int> tab (int i) const
    {
        const auto f = ui::mono (11.0f); int x = 88;
        for (int k = 0; k < kNumPages; ++k)
        {
            const int w = juce::roundToInt (ui::width (f, kPages[k].title)) + 20;
            if (k == i) return { x, 0, w, getHeight() };
            x += w + 2;
        }
        return {};
    }
    void paint (juce::Graphics& g) override
    {
        const int h = getHeight();
        g.fillAll (col::night);
        g.setColour (col::ink); g.setFont (ui::sans (19.0f, true).withExtraKerningFactor (-0.01f));
        g.drawText ("putz", 12, 0, 76, h, juce::Justification::centredLeft, false);
        for (int i = 0; i < kNumPages; ++i)
        {
            const auto t = tab (i); const auto block = t.withSizeKeepingCentre (t.getWidth(), 24);
            const bool on = i == current;
            if (on) { g.setColour (col::orange); g.fillRect (block); g.fillRect (t.withTop (h - 2)); }
            else if (i == hover) { g.setColour (col::headHover); g.fillRect (block); }
            g.setColour (on ? col::onOrange : col::ink); g.setFont (ui::mono (11.0f));
            g.drawText (kPages[i].title, block, juce::Justification::centred, false);
        }
        // from the right: the page counter (the one rounded thing), the state, the system
        const auto cf = ui::monoMed (10.5f);
        const int cw = juce::roundToInt (ui::width (cf, "0/0")) + 28;
        const juce::Rectangle<int> pill (getWidth() - 20 - cw, (h - 20) / 2, cw, 20);
        g.setColour (col::headHover); g.fillRoundedRectangle (pill.toFloat(), 10.0f);
        g.setColour (col::ink); g.setFont (cf);
        g.drawText (flaps.get ("page", juce::String (current + 1) + "/" + juce::String (kNumPages)), pill, juce::Justification::centred, false);
        const auto sf = ui::mono (10.5f);
        const juce::String state (busy ? "working" : "ready");
        const int sw = juce::roundToInt (ui::width (sf, state)) + 2;
        int x = pill.getX() - 14 - sw;
        g.setColour (busy ? col::orange : col::ink); g.setFont (sf);
        g.drawText (flaps.get ("state", state), x, 0, sw, h, juce::Justification::centredRight, false);
        const int left = tab (kNumPages - 1).getRight() + 14; x -= 14;
        if (x - left > 60) { g.setColour (col::dimInk); g.drawText ("a cleaner for " + systemName(), left, 0, x - left, h, juce::Justification::centredRight, true); }
        // while putz works, a short orange block steps along the bottom of the strip
        if (busy && ! ui::still()) { const int w = juce::jmax (1, getWidth() / 24); g.setColour (col::orange); g.fillRect ((step % 24) * w, h - 2, w, 2); }
    }
    int tabAt (juce::Point<int> p) const { for (int i = 0; i < kNumPages; ++i) if (tab (i).contains (p)) return i; return -1; }
    void mouseMove (const juce::MouseEvent& e) override { const int t = tabAt (e.getPosition()); if (t != hover) { hover = t; repaint(); } }
    void mouseExit (const juce::MouseEvent&) override { if (hover != -1) { hover = -1; repaint(); } }
    void mouseDown (const juce::MouseEvent& e) override
    {
        const int t = tabAt (e.getPosition());
        if (t >= 0) { if (onPage) onPage (t); return; }
        if (auto* w = getTopLevelComponent()) drag.startDraggingComponent (w, e.getEventRelativeTo (w));   // no title bar: the empty strip moves the window
    }
    void mouseDrag (const juce::MouseEvent& e) override
    {
        if (tabAt (e.getMouseDownPosition()) < 0) if (auto* w = getTopLevelComponent()) drag.dragComponent (w, e.getEventRelativeTo (w), nullptr);
    }
private:
    juce::ComponentDragger drag;
    void timerCallback() override { ++step; repaint (0, getHeight() - 2, getWidth(), 2); }
    bool busy = false; int step = 0, hover = -1; ui::Flaps flaps { *this };
};

// ---- the footer strip: the page and what it is for, what putz says, the version ------------------------------------
struct Footer : juce::Component
{
    int current = 0; juce::String status { "nothing is removed until you confirm it" };
    std::function<void (std::optional<bord::Theme>)> onTheme;
    std::unique_ptr<juce::FileChooser> chooser;
    Footer() { setOpaque (true); setMouseCursor (juce::MouseCursor::PointingHandCursor); setTitle ("colours"); }
    void mouseUp (const juce::MouseEvent& e) override { if (e.mouseWasClicked()) menu(); }
    void menu()
    {   // the colours of every bordwerkzeug app: putz's own, a bundled theme, or a file
        const auto now = col::shared ? juce::String (bord::themeName (*col::shared)) : juce::String();
        juce::PopupMenu m, all; int id = 10;
        m.addSectionHeader ("colours, all bordwerkzeug apps");
        m.addItem (1, "putz's own", true, ! col::shared);
        for (auto& b : bord::bundledThemes) all.addItem (id++, b.first, true, now == b.first);
        m.addSubMenu ("themes", all, true, nullptr, now.isNotEmpty());
        m.addItem (2, "open a theme file...");
        m.showMenuAsync (juce::PopupMenu::Options().withTargetComponent (this), [safe = juce::Component::SafePointer<Footer> (this)] (int r)
        {
            if (safe == nullptr || r == 0) return;
            if (r == 1) return safe->onTheme ({});
            if (r >= 10) return safe->onTheme (bord::bundledTheme (bord::bundledThemes[r - 10].first));
            safe->chooser = std::make_unique<juce::FileChooser> ("a theme file", juce::File(), "*.svg");
            safe->chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [safe] (const juce::FileChooser& c)
            { if (safe != nullptr && c.getResult() != juce::File()) safe->openFile (c.getResult()); });
        });
    }
    void openFile (const juce::File& f)
    {
        if (const auto t = bord::readTheme (f)) onTheme (t);
        else { status = "that is not a theme file"; repaint(); }
    }
    void paint (juce::Graphics& g) override
    {
        const int h = getHeight();
        g.fillAll (col::night);
        const auto f = ui::mono (9.5f); g.setFont (f); g.setColour (col::ink);
        const juce::String left = juce::String (kPages[current].code) + "  " + kPages[current].subtitle, right ("colours   putz " PUTZ_VERSION);
        const int lw = juce::roundToInt (ui::width (f, left)) + 2, rw = juce::roundToInt (ui::width (f, right)) + 2;
        g.drawText (left, 12, 0, lw, h, juce::Justification::centredLeft, false);
        g.drawText (right, getWidth() - 20 - rw, 0, rw, h, juce::Justification::centredRight, false);
        const int mx = 12 + lw + 16, mw = getWidth() - 20 - rw - 16 - mx;
        if (mw > 40) g.drawText (flaps.get ("status", status), mx, 0, mw, h, juce::Justification::centred, true);
    }
private:
    ui::Flaps flaps { *this };
};

// ---- a board: rows that scroll under small column heads -------------------------------------------------------------
struct Rows : juce::Component
{
    struct Row { juce::String left, sub, mid, right; bool toggle = false, on = false, dim = false, link = false; };
    /** rules: a tick, a name, its group, a size · items: small paths · files: a name over its folder · places: big board rows */
    enum class Style { rules, items, files, places };
    std::vector<Row> rows; Style style = Style::rules; bool ticks = false; const Colour* ground = &col::paper;   // (the field itself: a theme can change its colour)
    int selected = -1, rowH = kRowH; float leftW = 0.55f, midW = 0.27f;
    juce::String empty { "(nothing yet)" }; bool emptyBig = false;
    std::function<void (int)> onSelect, onToggle;

    void use (Style s, bool withTicks, const Colour& field = col::paper)
    {
        style = s; ticks = withTicks; ground = &field;
        rowH = s == Style::rules ? kRowH : s == Style::items ? 22 : s == Style::files ? 40 : 34;
    }
    int contentHeight() const { return juce::jmax (40, (int) rows.size() * rowH + 4); }
    struct Cols { int left, leftW, mid, midW, right, rightW; };
    Cols cols() const
    {
        const int x = ticks ? 42 : 14, inner = juce::jmax (60, getWidth() - 14 - x);
        const int m = x + juce::roundToInt ((float) inner * leftW), r = x + juce::roundToInt ((float) inner * (leftW + midW));
        return { x, m - x - 10, m, r - m - 10, r, getWidth() - 14 - r };
    }
    void paint (juce::Graphics& g) override
    {
        const auto clip = g.getClipBounds(); const auto c = cols();
        const bool big = style == Style::places, two = style == Style::files, tiny = style == Style::items;
        const auto leftF = style == Style::rules ? ui::sans (14.0f) : ui::mono (big ? 18.0f : two ? 14.0f : 11.0f);
        const auto subF = ui::mono (10.0f), midF = ui::mono (style == Style::rules ? 10.5f : 11.0f);
        const auto rightF = ui::mono (big ? 18.0f : two ? 14.0f : tiny ? 11.0f : 12.0f);
        for (int i = juce::jmax (0, clip.getY() / rowH); i < (int) rows.size() && i * rowH < clip.getBottom(); ++i)
        {
            const auto& r = rows[(size_t) i];
            const juce::Rectangle<int> b (0, i * rowH, getWidth(), rowH);
            if (i == selected)   // "this one": the other dark field and the orange bar
            {
                g.setColour (ground == &col::night ? col::paper : col::night); g.fillRect (b);
                g.setColour (col::orange); g.fillRect (b.withWidth (3));
            }
            const float a = r.dim ? 0.45f : 1.0f;
            if (r.toggle) ui::box (g, 18, b.getCentreY(), r.on, col::ink.withAlpha (a));
            g.setColour (col::ink.withAlpha (a)); g.setFont (leftF);
            if (two)
            {
                g.drawText (ui::middle (leftF, r.left, (float) c.leftW), c.left, b.getY() + 4, c.leftW, 18, juce::Justification::centredLeft, false);
                g.setColour (col::dimInk.withAlpha (a)); g.setFont (subF);
                g.drawText (ui::middle (subF, r.sub, (float) c.leftW), c.left, b.getY() + 22, c.leftW, 13, juce::Justification::centredLeft, false);
            }
            else if (tiny) g.drawText (ui::middle (leftF, r.left, (float) c.leftW), c.left, b.getY(), c.leftW, rowH, juce::Justification::centredLeft, false);
            else g.drawText (r.left, c.left, b.getY(), c.leftW, rowH, juce::Justification::centredLeft, true);
            g.setColour (col::dimInk.withAlpha (a)); g.setFont (midF);
            g.drawText (r.mid, c.mid, b.getY(), c.midW, rowH, juce::Justification::centredLeft, true);
            g.setColour ((tiny ? col::dimInk : col::ink).withAlpha (a)); g.setFont (rightF);
            g.drawText (r.right, c.right, b.getY(), c.rightW, rowH, juce::Justification::centredRight, false);
            if (big || two) { g.setColour (col::rule); g.fillRect (14, b.getBottom() - 1, getWidth() - 28, 1); }
        }
        if (! rows.empty()) return;
        g.setColour (col::dim);
        if (emptyBig) { g.setFont (ui::mono (18.0f)); g.drawFittedText (empty, getLocalBounds().withSizeKeepingCentre (juce::jmin (560, getWidth() - 60), getHeight() - 60), juce::Justification::centred, 4, 1.0f); }
        else { g.setFont (ui::mono (11.0f)); g.drawText (empty, 14, 0, getWidth() - 28, 22, juce::Justification::centredLeft, true); }
    }
    void mouseDown (const juce::MouseEvent& e) override
    {
        const int i = e.y / rowH;
        if (i < 0 || i >= (int) rows.size()) return;
        if (rows[(size_t) i].toggle && e.x < 38) { if (onToggle) onToggle (i); return; }
        selected = i; repaint();
        if (onSelect) onSelect (i);
    }
};

struct Board : juce::Component
{
    Rows rows; juce::Viewport view; juce::StringArray heads;
    Board() { addAndMakeVisible (view); view.setViewedComponent (&rows, false); view.setScrollBarsShown (true, false); view.setScrollBarThickness (8); }
    void set (std::vector<Rows::Row> r) { rows.rows = std::move (r); fit(); rows.repaint(); }
    void fit()
    {
        const int h = juce::jmax (rows.contentHeight(), view.getMaximumVisibleHeight());
        rows.setSize (rows.getWidth(), h);                       // (the scroll bar comes or goes with the height …)
        rows.setSize (view.getMaximumVisibleWidth(), h);         // (… and takes its width from the rows)
        repaint();
    }
    void resized() override { view.setBounds (getLocalBounds().withTrimmedTop (heads.isEmpty() ? 0 : 20)); fit(); }
    void paint (juce::Graphics& g) override
    {
        if (heads.size() < 3) return;
        const auto c = rows.cols();
        g.setFont (ui::mono (10.0f).withExtraKerningFactor (0.02f)); g.setColour (col::dimInk);
        g.drawText (heads[0], c.left, 0, c.leftW, 16, juce::Justification::centredLeft, true);
        g.drawText (heads[1], c.mid, 0, c.midW, 16, juce::Justification::centredLeft, true);
        g.drawText (heads[2], c.right, 0, c.rightW, 16, juce::Justification::centredRight, false);
    }
};

// ---- pages -------------------------------------------------------------------------------------------------------------
/** a page: the side column (field A) with its action rows and figures, and the board (field B) beside it */
struct PageView : juce::Component
{
    std::function<void (bool)> onBusy; std::function<void (juce::String)> onStatus;
    PageView() { setOpaque (true); }
    virtual void shown() {}
    juce::Rectangle<int> side() const { return getLocalBounds().withWidth (kSideW); }
    juce::Rectangle<int> column() const { return side().reduced (12, 0); }
    juce::Rectangle<int> board() const { return getLocalBounds().withTrimmedLeft (kSideW); }
    void fields (juce::Graphics& g) { g.setColour (col::grey); g.fillRect (side()); g.setColour (col::paper); g.fillRect (board()); }
    /** the action rows, from the top of the side column down; returns the y under them */
    int stack (std::initializer_list<ui::Row*> actions, int y = 8)
    {
        for (auto* r : actions) if (r->isVisible()) { r->setBounds (0, y, kSideW, kRowH); y += kRowH; }
        return y;
    }
    ui::Flaps flaps { *this };
};

static Removal gRemoval = Removal::toTrash;
static juce::String binName() { return systemName() == "windows" ? "recycle bin" : "trash"; }

/** what a removal asks: exactly what goes, how, and where to */
static juce::String confirmText (const std::vector<Item>& items, bool forGood)
{
    std::uintmax_t bytes = 0; for (auto& i : items) bytes += i.bytes;
    juce::String msg;
    msg << (int) items.size() << " items, " << bytesText (bytes) << (forGood ? " - removed for good, not to the " + binName() : " - moved to the " + binName() + " (you can put them back)") << ":\n\n";
    for (int i = 0; i < juce::jmin (14, (int) items.size()); ++i) msg << juce::String (items[(size_t) i].path.wstring().c_str()) << (items[(size_t) i].link ? "  (a link: only the link goes)" : "") << "\n";
    if (items.size() > 14) msg << "... and " << (int) items.size() - 14 << " more (listed on the page)\n";
    return msg;
}

/** the box that asks before a removal */
static juce::MessageBoxOptions confirmOptions (juce::Component* parent, const juce::String& title, const std::vector<Item>& items, bool forGood)
{
    return juce::MessageBoxOptions().withIconType (juce::MessageBoxIconType::WarningIcon).withTitle (title).withMessage (confirmText (items, forGood))
               .withButton (forGood ? "remove for good" : "move to the " + binName(), 1).withButton ("cancel", 0).withAssociatedComponent (parent);
}

/** confirm a removal: exactly what goes, how, and where to */
static void confirm (juce::Component* parent, const juce::String& title, const std::vector<Item>& items, bool forGood, std::function<void()> go)
{
    juce::AlertWindow::showAsync (confirmOptions (parent, title, items, forGood), [go] (int r) { if (r == 1) go(); });
}

// ---- cl1 clean ---------------------------------------------------------------------------------------------------------
struct CleanPage : PageView, juce::Thread
{
    std::vector<Rule> rules; std::vector<Scan> scans; std::vector<bool> on;
    Board list, items; ui::Row analyse { "analyse" }, clean { "clean" }, how { "removing" };
    int sel = -1; std::atomic<bool> cancel { false }; juce::String totalText; bool looking = false;
    std::function<void (std::uintmax_t)> onTotal;

    CleanPage() : juce::Thread ("putz scan")
    {
        rules = rulesForThisSystem(); scans.resize (rules.size()); for (auto& r : rules) on.push_back (r.defaultOn && r.kind == Rule::Kind::contents);
        for (auto* c : std::initializer_list<juce::Component*> { &list, &items, &analyse, &clean, &how }) addAndMakeVisible (c);
        list.rows.use (Rows::Style::rules, true); list.rows.leftW = 0.50f; list.rows.midW = 0.30f;
        items.rows.use (Rows::Style::items, false, col::night); items.rows.leftW = 0.76f; items.rows.midW = 0.12f;
        list.rows.onToggle = [this] (int i) { if (i < (int) on.size() && rules[(size_t) i].kind != Rule::Kind::command) { on[(size_t) i] = ! on[(size_t) i]; refresh(); } };
        list.rows.onSelect = [this] (int i) { sel = i; showItems(); };
        analyse.valueText = [this] { return looking ? juce::String ("looking") : juce::String ((int) rules.size()) + (rules.size() == 1 ? " rule" : " rules"); };
        analyse.onClick = [this] { startAnalyse(); };
        clean.valueText = [] { return ui::dots(); };
        clean.onClick = [this] { askClean(); };
        how.valueText = [] { return gRemoval == Removal::toTrash ? "to the " + binName() : juce::String ("for good"); };
        how.onClick = [this] { gRemoval = gRemoval == Removal::toTrash ? Removal::permanently : Removal::toTrash; refresh(); };
        refresh();
    }
    ~CleanPage() override { cancel = true; stopThread (4000); }
    void startAnalyse() { if (! isThreadRunning()) { cancel = false; looking = true; if (onBusy) onBusy (true); startThread(); repaint(); } }
    void run() override
    {
        std::vector<Scan> out (rules.size());
        for (size_t i = 0; i < rules.size() && ! threadShouldExit() && ! cancel; ++i)
        {
            const auto name = rules[i].name;
            juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<CleanPage> (this), name] { if (sp && sp->onStatus) sp->onStatus ("looking at " + name + " ..."); });
            out[i] = scan (rules[i], &cancel);
        }
        juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<CleanPage> (this), out]
        {
            if (! sp) return;
            sp->looking = false;
            sp->scans = out; sp->refresh(); sp->showItems();
            if (sp->onBusy) sp->onBusy (false);
            if (sp->onStatus) sp->onStatus ("analysed: " + sp->totalText + " can go (nothing was removed)");
        });
    }
    std::uintmax_t chosenBytes() const
    {
        std::uintmax_t t = 0;
        for (size_t i = 0; i < rules.size(); ++i) if (on[i] && ! scans[i].readOnly && rules[i].kind != Rule::Kind::command) t += scans[i].bytes;
        return t;
    }
    void refresh()
    {
        std::vector<Rows::Row> r;
        for (size_t i = 0; i < rules.size(); ++i)
        {
            const auto& s = scans[i];
            Rows::Row row; row.toggle = rules[i].kind != Rule::Kind::command; row.on = on[i];
            row.left = rules[i].name; row.mid = groupName (rules[i].group) + (rules[i].admin ? (rules[i].kind == Rule::Kind::command ? " · system tool" : " · administrator") : "");
            row.right = s.items.empty() && s.bytes == 0 ? juce::String ("-") : bytesText (s.bytes);
            row.dim = s.readOnly || rules[i].kind == Rule::Kind::command;
            r.push_back (row);
        }
        list.set (r);
        totalText = bytesText (chosenBytes());
        how.marked = gRemoval == Removal::permanently;
        clean.label = "clean " + totalText;
        repaint();
    }
    void showItems()
    {
        std::vector<Rows::Row> r;
        if (sel >= 0 && sel < (int) rules.size())
            for (const auto& it : scans[(size_t) sel].items)
            {
                Rows::Row row; row.left = juce::String (it.path.wstring().c_str()); row.right = it.link ? juce::String ("link") : bytesText (it.bytes);
                row.mid = it.files > 0 ? juce::String ((juce::int64) it.files) + " files" : juce::String(); row.link = it.link;
                r.push_back (row);
                if (r.size() >= 400) { Rows::Row more; more.left = "... (" + juce::String ((int) scans[(size_t) sel].items.size() - 400) + " more)"; r.push_back (more); break; }
            }
        items.set (r); repaint();
    }
    void askClean()
    {
        std::vector<Item> all; std::vector<std::pair<size_t, std::vector<Item>>> per;
        for (size_t i = 0; i < rules.size(); ++i)
            if (on[i] && ! scans[i].readOnly && rules[i].kind != Rule::Kind::command && ! scans[i].items.empty())
            { per.push_back ({ i, scans[i].items }); all.insert (all.end(), scans[i].items.begin(), scans[i].items.end()); }
        if (all.empty()) { if (onStatus) onStatus ("nothing to clean: analyse first, and tick what should go"); return; }
        bool bin = false; for (auto& p : per) bin |= rules[p.first].kind == Rule::Kind::trash;
        confirm (this, "clean", all, gRemoval == Removal::permanently || bin, [this, per]
        {
            std::uintmax_t freed = 0; int failed = 0, refused = 0;
            for (auto& [i, its] : per) { auto res = remove (rules[i], its, gRemoval); freed += res.bytes; failed += res.failed.size(); refused += res.refused.size(); scans[i] = Scan(); }
            refresh(); showItems();
            if (onTotal) onTotal (freed);
            if (onStatus) onStatus ("cleaned " + bytesText (freed) + (failed > 0 ? ", " + juce::String (failed) + " in use or locked (left)" : juce::String())
                                    + (refused > 0 ? ", " + juce::String (refused) + " refused" : juce::String()));
        });
    }
    void paint (juce::Graphics& g) override
    {
        fields (g);
        int ticked = 0; for (size_t i = 0; i < on.size(); ++i) if (on[i]) ++ticked;
        ui::stat (g, flaps, column(), how.getBottom(), "can go", totalText, juce::String (ticked) + " of " + juce::String ((int) rules.size()) + " ticked", -1.0, 30.0f);
        const auto b = board();
        ui::cap (g, b.reduced (14, 0).withY (14), "what putz looks at (tick = clean it)", {}, true);
        const auto found = b.withTop (foundTop);   // what a line found lies on the darkest field, under the lines
        g.setColour (col::night); g.fillRect (found);
        g.setFont (ui::mono (10.0f).withExtraKerningFactor (0.02f)); g.setColour (col::dimInk);
        g.drawFittedText (sel >= 0 && sel < (int) rules.size() ? rules[(size_t) sel].what : juce::String ("click a line to see exactly what it found"),
                          found.getX() + 14, foundTop + 12, found.getWidth() - 28, 14, juce::Justification::centredLeft, 1, 1.0f);
    }
    void resized() override
    {
        stack ({ &analyse, &clean, &how });
        const auto b = board();
        // the lines above (as many as there are, up to half of the board), what the chosen one found below
        const int top = juce::jlimit (3 * kRowH, juce::jmax (3 * kRowH, (b.getHeight() - 40) / 2), list.rows.contentHeight());
        list.setBounds (b.getX(), 40, b.getWidth(), top);
        foundTop = list.getBottom() + 10;
        items.setBounds (b.getX(), foundTop + 36, b.getWidth(), juce::jmax (0, b.getBottom() - foundTop - 36));
    }
private:
    int foundTop = 0;
};

// ---- dk4 large and old ------------------------------------------------------------------------------------------------
struct LargePage : PageView, juce::Thread
{
    juce::File folder { juce::File::getSpecialLocation (juce::File::userHomeDirectory) };
    ui::Row choose { "choose a folder" }, size { "size" }, age { "age" }, find { "find" }, go;
    Board list; std::vector<Item> found; std::vector<bool> on; std::atomic<bool> cancel { false };
    int sizeStep = 2, ageStep = 2; std::unique_ptr<juce::FileChooser> chooser;
    bool looking = false; int ticked = 0; std::uintmax_t tickedBytes = 0; juce::StringArray folderLines;
    static constexpr int kMB[] = { 10, 50, 100, 500, 1000 }; static constexpr int kDays[] = { 0, 30, 90, 180, 365 };

    LargePage() : juce::Thread ("putz large")
    {
        for (auto* c : std::initializer_list<juce::Component*> { &choose, &size, &age, &find, &go, &list }) addAndMakeVisible (c);
        list.rows.use (Rows::Style::files, true); list.rows.leftW = 0.62f; list.rows.midW = 0.22f;
        list.heads = { "file", "last changed", "size" };
        list.rows.empty = kPages[2].subtitle; list.rows.emptyBig = true;
        choose.valueText = [] { return ui::dots(); };
        choose.onClick = [this]
        {
            chooser = std::make_unique<juce::FileChooser> ("a folder to look in", folder);
            chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectDirectories,
                                  [this] (const juce::FileChooser& fc) { if (fc.getResult() != juce::File()) { folder = fc.getResult(); refresh(); } });
        };
        size.valueText = [this] { return "at least " + juce::String (kMB[sizeStep]) + " mb"; };
        size.onClick = [this] { sizeStep = (sizeStep + 1) % 5; refresh(); };
        age.valueText = [this] { return kDays[ageStep] == 0 ? juce::String ("any age") : "untouched " + juce::String (kDays[ageStep]) + " days"; };
        age.onClick = [this] { ageStep = (ageStep + 1) % 5; refresh(); };
        find.valueText = [this] { return looking ? juce::String ("looking") : juce::String(); };
        find.onClick = [this] { if (! isThreadRunning()) { cancel = false; looking = true; if (onBusy) onBusy (true); startThread(); repaint(); } };
        go.valueText = [this] { return ticked > 0 ? bytesText (tickedBytes) : juce::String(); };
        go.isEnabled = [this] { return ticked > 0; };
        go.onClick = [this] { askRemove(); };
        list.rows.onToggle = [this] (int i) { if (i < (int) on.size()) { on[(size_t) i] = ! on[(size_t) i]; refresh(); } };
        refresh();
    }
    ~LargePage() override { cancel = true; stopThread (4000); }
    void run() override
    {
        const fs::path root (folder.getFullPathName().toWideCharPointer());
        auto res = findLarge (root, (std::uintmax_t) kMB[sizeStep] * 1000 * 1000, kDays[ageStep], 500, &cancel);
        juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<LargePage> (this), res]
        {
            if (! sp) return;
            sp->looking = false;
            sp->found = res; sp->on.assign (res.size(), false); sp->refresh();
            if (sp->onBusy) sp->onBusy (false);
            if (sp->onStatus) sp->onStatus (juce::String ((int) res.size()) + " files found - tick the ones to move to the " + binName());
        });
    }
    void refresh()
    {
        std::vector<Rows::Row> r; std::uintmax_t chosen = 0; int n = 0;
        for (size_t i = 0; i < found.size(); ++i)
        {
            const juce::File file (juce::String (found[i].path.wstring().c_str()));
            Rows::Row row; row.toggle = true; row.on = on[i]; row.left = file.getFileName(); row.sub = file.getParentDirectory().getFullPathName();
            row.mid = file.getLastModificationTime().formatted ("%Y-%m-%d"); row.right = bytesText (found[i].bytes);
            r.push_back (row); if (on[i]) { chosen += found[i].bytes; ++n; }
        }
        list.set (r);
        ticked = n; tickedBytes = chosen;
        go.label = n > 0 ? "move " + juce::String (n) + " to the " + binName() : juce::String ("tick files to move them");
        resized(); repaint();
    }
    void askRemove()
    {
        std::vector<Item> chosen; for (size_t i = 0; i < found.size(); ++i) if (on[i]) chosen.push_back (found[i]);
        if (chosen.empty()) return;
        confirm (this, "large and old files", chosen, false, [this, chosen]
        {
            int moved = 0; juce::StringArray failed; std::uintmax_t bytes = 0;
            for (auto& it : chosen) { juce::String e; if (removeOne (it.path, Removal::toTrash, e)) { ++moved; bytes += it.bytes; } else failed.add (e); }
            std::vector<Item> keep; for (size_t i = 0; i < found.size(); ++i) if (! on[i]) keep.push_back (found[i]);
            found = keep; on.assign (found.size(), false); refresh();
            if (onStatus) onStatus (juce::String (moved) + " files (" + bytesText (bytes) + ") moved to the " + binName() + (failed.isEmpty() ? juce::String() : ", " + juce::String (failed.size()) + " could not be moved"));
        });
    }
    void paint (juce::Graphics& g) override
    {
        fields (g);
        ui::cap (g, column().withY (22), "folder");
        g.setFont (ui::mono (13.0f)); g.setColour (col::ink);
        for (int i = 0; i < folderLines.size(); ++i) g.drawText (folderLines[i], column().withY (40 + i * 18).withHeight (18), juce::Justification::centredLeft, false);
        if (! found.empty())
            ui::stat (g, flaps, column(), go.getBottom(), "found", juce::String ((int) found.size()) + (found.size() == 1 ? " file" : " files"),
                      ticked > 0 ? juce::String (ticked) + " ticked, " + bytesText (tickedBytes) : juce::String ("none ticked"), -1.0, 30.0f);
        ui::cap (g, board().reduced (14, 0).withY (14), "files only, largest first; links are never followed; nothing moves until you tick it and confirm", {}, true);
    }
    void resized() override
    {
        // the folder, on up to three lines, keeping both of its ends
        const auto f = ui::mono (13.0f); const float w = (float) column().getWidth();
        folderLines.clear(); juce::String line;
        for (auto ch : ui::middle (f, folder.getFullPathName(), w * 3.0f - 60.0f))
        {
            if (line.isNotEmpty() && ui::width (f, line + ch) > w) { folderLines.add (line); line.clear(); }
            line += ch;
        }
        if (line.isNotEmpty()) folderLines.add (line);
        stack ({ &choose, &size, &age, &find, &go }, 40 + folderLines.size() * 18 + 8);
        list.setBounds (board().withTrimmedTop (44));
    }
};

// ---- mt7 system --------------------------------------------------------------------------------------------------------
struct SystemPage : PageView, juce::Thread
{
    std::vector<Rule> rules; std::vector<Scan> scans; Board list; ui::Row refresh { "look again" }, act, elevate { "restart as administrator" };
    int sel = -1; bool looking = false, canAct = true; juce::String actValue;
    SystemPage() : juce::Thread ("putz system")
    {
        for (auto& r : rulesForThisSystem()) if (r.admin || r.kind == Rule::Kind::trash) rules.push_back (r);
        scans.resize (rules.size());
        for (auto* c : std::initializer_list<juce::Component*> { &list, &refresh, &act, &elevate }) addAndMakeVisible (c);
        list.rows.use (Rows::Style::places, false); list.heads = { "place", "kind", "size" };
        act.setVisible (false);
        elevate.setVisible (systemName() == "windows" && ! isElevated());
        refresh.valueText = [this] { return looking ? juce::String ("looking") : juce::String(); };
        refresh.onClick = [this] { shown(); };
        list.rows.onSelect = [this] (int i) { sel = i; update(); };
        act.valueText = [this] { return actValue; };
        act.isEnabled = [this] { return canAct; };
        act.onClick = [this] { doAction(); };
        elevate.onClick = []
        {
           #if JUCE_WINDOWS
            const auto exe = juce::File::getSpecialLocation (juce::File::currentExecutableFile).getFullPathName();
            if ((INT_PTR) ShellExecuteW (nullptr, L"runas", exe.toWideCharPointer(), nullptr, nullptr, SW_SHOWNORMAL) > 32)
                juce::JUCEApplication::getInstance()->systemRequestedQuit();
           #endif
        };
    }
    ~SystemPage() override { stopThread (4000); }
    void shown() override { if (! isThreadRunning()) { looking = true; if (onBusy) onBusy (true); startThread(); repaint(); } }
    void run() override
    {
        std::vector<Scan> out (rules.size());
        for (size_t i = 0; i < rules.size() && ! threadShouldExit(); ++i) out[i] = scan (rules[i]);
        juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<SystemPage> (this), out] { if (sp) sp->looked (out); });
    }
    /** what a look found (a dry run of these places) */
    void looked (const std::vector<Scan>& out) { scans = out; looking = false; update(); if (onBusy) onBusy (false); }
    void update()
    {
        std::vector<Rows::Row> r;
        for (size_t i = 0; i < rules.size(); ++i)
        {
            Rows::Row row; row.left = rules[i].name; row.right = bytesText (scans[i].bytes);
            row.mid = rules[i].kind == Rule::Kind::command ? "system tool" : rules[i].kind == Rule::Kind::trash ? binName() : (scans[i].readOnly ? "administrator: listed only" : "administrator");
            r.push_back (row);
        }
        list.rows.selected = sel; list.set (r);
        act.setVisible (sel >= 0);
        if (sel >= 0 && sel < (int) rules.size())
        {
            const auto& rule = rules[(size_t) sel];
            act.label = rule.kind == Rule::Kind::command ? "run it" : rule.kind == Rule::Kind::trash ? "empty the " + binName() : "clean";
            actValue = rule.kind == Rule::Kind::command ? juce::String ("asks for your password") : ui::dots();
            canAct = rule.kind != Rule::Kind::contents || ! scans[(size_t) sel].readOnly;
        }
        resized(); repaint();
    }
    void doAction()
    {
        if (sel < 0 || sel >= (int) rules.size()) return;
        const auto rule = rules[(size_t) sel];
        const auto s = scans[(size_t) sel];
        if (rule.kind == Rule::Kind::command)
        {
            juce::AlertWindow::showAsync (juce::MessageBoxOptions().withIconType (juce::MessageBoxIconType::QuestionIcon).withTitle (rule.name)
                                              .withMessage ("putz will run, as administrator (the system asks for your password):\n\n    " + rule.command + "\n\n" + rule.what)
                                              .withButton ("run it", 1).withButton ("cancel", 0).withAssociatedComponent (this),
                [this, rule] (int r)
                {
                    if (r != 1) return;
                    int code = -1; const auto out = runPrivileged (rule.command, code);
                    if (onStatus) onStatus (rule.command + (code == 0 ? ": done" : ": not run (exit " + juce::String (code) + ")") + (out.trim().isNotEmpty() ? " - " + out.trim().upToFirstOccurrenceOf ("\n", false, false) : juce::String()));
                    shown();
                });
            return;
        }
        if (s.items.empty()) { if (onStatus) onStatus ("nothing there"); return; }
        confirm (this, rule.name, s.items, true, [this, rule, s]
        {
            auto res = remove (rule, s.items, Removal::permanently);   // (system places and the bin: for good, as their own tools do)
            if (onStatus) onStatus (rule.name + ": " + bytesText (res.bytes) + " removed" + (res.failed.isEmpty() ? juce::String() : ", " + juce::String (res.failed.size()) + " in use"));
            shown();
        });
    }
    void paint (juce::Graphics& g) override
    {
        fields (g);
        const juce::String head = isElevated() ? "putz runs as administrator: these can be cleaned" : (systemName() == "windows" ? "putz runs as you: the windows places are listed only (restart as administrator to clean them)"
                                                                                                                               : "the system's own tools clean these, through pkexec: the system asks for your password");
        ui::cap (g, board().reduced (14, 0).withY (14), head, {}, true);
        if (sel >= 0 && sel < (int) rules.size())   // the chosen place: what it is, and what the look said
        {
            ui::cap (g, column().withY (below + 14), rules[(size_t) sel].name);
            ui::sentences (g, column(), below + 34, rules[(size_t) sel].what + (scans[(size_t) sel].note.isNotEmpty() ? "\n" + scans[(size_t) sel].note : juce::String()),
                           ui::mono (11.0f), col::dimInk, 3.0f);
        }
    }
    void resized() override
    {
        below = stack ({ &refresh, &act, &elevate });
        list.setBounds (board().withTrimmedTop (44));
    }
private:
    int below = 0;
};

// ---- sc10 security -----------------------------------------------------------------------------------------------------
struct SecurityPage : PageView, juce::Thread
{
    ui::Row again { "look again" }, watch { "watch while putz is open" }, act;
    juce::TextEditor link; Board list; std::vector<Arrival> found; std::vector<Aside> held; std::set<juce::String> fresh;
    fs::path downloads, shelf; std::atomic<bool> cancel { false }, watching { false }, want { false }; bool looking = false, once = false; int sel = -1;

    SecurityPage() : juce::Thread ("putz security"), downloads (folderOf (downloadsFolder())), shelf (shelfFolder())
    {
        for (auto* c : std::initializer_list<juce::Component*> { &again, &watch, &act, &link, &list }) addAndMakeVisible (c);
        list.rows.use (Rows::Style::files, false); list.rows.leftW = 0.56f; list.rows.midW = 0.26f; list.heads = { "file", "came from", "changed" };
        list.rows.empty = "no programs, installers or scripts in downloads"; list.rows.emptyBig = true;
        again.valueText = [this] { return looking ? juce::String ("looking") : juce::String(); };
        again.onClick = [this] { look(); };
        watch.valueText = [this] { return watching ? "on" : "off"; };
        watch.onClick = [this] { watching = ! watching; watch.marked = watching; if (watching) look(); repaint(); };
        act.onClick = [this] { doAction(); }; act.valueText = [] { return ui::dots(); };
        act.setVisible (false);
        list.rows.onSelect = [this] (int i) { sel = i; update(); };
        link.setFont (ui::mono (13.0f)); link.setTitle ("a link to check");
        link.onTextChange = [this] { resized(); repaint(); };
        colours();
    }
    ~SecurityPage() override { cancel = true; stopThread (4000); }
    static juce::File downloadsFolder()
    {
       #if JUCE_LINUX
        const auto named = runQuiet ("xdg-user-dir DOWNLOAD").trim();   // (its name is translated on many systems)
        if (named.startsWithChar ('/') && named != juce::File::getSpecialLocation (juce::File::userHomeDirectory).getFullPathName()) return juce::File (named);
       #endif
        return juce::File::getSpecialLocation (juce::File::userHomeDirectory).getChildFile ("Downloads");
    }
    static fs::path folderOf (const juce::File& f)
    {
       #if JUCE_WINDOWS
        return fs::path (f.getFullPathName().toWideCharPointer());
       #else
        return fs::path (f.getFullPathName().toStdString());
       #endif
    }
    static juce::String text (const fs::path& p) { return juce::String (p.wstring().c_str()); }
    void colours()
    {
        link.setColour (juce::TextEditor::backgroundColourId, col::night); link.setColour (juce::TextEditor::outlineColourId, col::rule);
        link.setColour (juce::TextEditor::focusedOutlineColourId, col::orange); link.setColour (juce::CaretComponent::caretColourId, col::orange);
        link.setColour (juce::TextEditor::highlightColourId, col::orange); link.setColour (juce::TextEditor::highlightedTextColourId, col::onOrange);
        link.applyColourToAllText (col::ink); link.setTextToShowWhenEmpty ("paste a link", col::dim);
    }
    void lookAndFeelChanged() override { colours(); }
    void shown() override { if (! once) look(); }
    void look() { want = true; if (isThreadRunning()) { notify(); return; } cancel = false; once = looking = true; if (onBusy) onBusy (true); startThread(); repaint(); }
    void run() override
    {
        // shortcut: the watch looks every 4 seconds (cheap for a downloads folder); the system's own file events if that is ever too slow
        do
        {
            want = false;
            auto out = findArrivals (downloads, startFolders(), &cancel);
            if (threadShouldExit() || cancel) return;
            juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<SecurityPage> (this), out] { if (sp) sp->looked (out); });
            if (watching && ! want) wait (4000);
        } while ((want || watching) && ! threadShouldExit());
    }
    void looked (const std::vector<Arrival>& out)
    {
        const bool first = looking; looking = false;
        auto key = [] (const Arrival& a) { return text (a.path) + juce::String (a.changed.toMilliseconds()); };
        std::set<juce::String> known; for (auto& a : found) known.insert (key (a));
        const auto chosen = sel >= 0 && sel < (int) found.size() ? found[(size_t) sel].path : fs::path();
        bool same = ! first && out.size() == found.size();
        if (! first) for (auto& a : out) if (known.count (key (a)) == 0)
        {
            same = false; fresh.insert (key (a));
            if (onStatus) onStatus ("new: " + text (a.path.filename()) + (a.starts ? ", it starts with the system" : ", in downloads"));
        }
        if (first && onBusy) onBusy (false);
        if (same) return;
        found = out; sel = -1;
        for (size_t i = 0; i < found.size(); ++i) if (! chosen.empty() && found[i].path == chosen) sel = (int) i;
        update();
    }
    void update()
    {
        const bool readable = readAside (shelf, held);
        std::vector<Rows::Row> r;
        for (auto& a : found)
        {
            Rows::Row row; row.left = text (a.path.filename()); row.sub = text (a.path.parent_path());
            juce::StringArray m; if (fresh.count (text (a.path) + juce::String (a.changed.toMilliseconds()))) m.add ("new");
            if (a.starts) m.add ("starts with the system"); if (a.sign.isNotEmpty()) m.add (a.sign);
            m.add (a.from.isEmpty() ? juce::String ("unknown") : a.from.startsWith ("http") ? checkLink (a.from).host : a.from);
            row.mid = m.joinIntoString (", "); row.right = a.changed.formatted ("%Y-%m-%d"); r.push_back (row);
        }
        for (auto& h : held)
        {
            Rows::Row row; row.left = text (h.original.filename()); row.sub = text (h.original.parent_path());
            row.mid = "put aside"; row.right = h.date.formatted ("%Y-%m-%d"); row.dim = true; r.push_back (row);
        }
        if (sel >= (int) r.size()) sel = -1;
        list.rows.selected = sel; list.set (r);
        act.setVisible (sel >= 0); act.label = sel < (int) found.size() ? "put aside" : "restore";
        if (! readable && onStatus) onStatus ("the record of what was put aside can't be read: " + text (shelf));
        resized(); repaint();
    }
    void doAction()
    {
        if (sel < 0) return;
        if (sel >= (int) found.size())
        {
            const size_t i = (size_t) sel - found.size(); if (i >= held.size()) return;
            const auto h = held[i]; juce::String e; const bool ok = restoreAside (h, shelf, e);
            if (onStatus) onStatus (ok ? "restored " + text (h.original) : "not restored: " + e);
            sel = -1; update(); look(); return;
        }
        const auto a = found[(size_t) sel];
        juce::AlertWindow::showAsync (juce::MessageBoxOptions().withIconType (juce::MessageBoxIconType::QuestionIcon).withTitle ("put " + text (a.path.filename()) + " aside?")
                                          .withMessage (text (a.path) + "\n\nit is moved into putz's own folder, under a name that doesn't open. nothing is deleted; restore brings it back.")
                                          .withButton ("put aside", 1).withButton ("cancel", 0).withAssociatedComponent (this),
            [safe = juce::Component::SafePointer<SecurityPage> (this), a] (int r)
            {
                if (r != 1 || safe == nullptr) return;
                juce::String e; const bool ok = putAside (a.path, a.root, safe->shelf, e);
                if (ok) { auto& f = safe->found; f.erase (std::remove_if (f.begin(), f.end(), [&] (const Arrival& x) { return x.path == a.path; }), f.end()); }
                if (safe->onStatus) safe->onStatus (ok ? "put aside " + text (a.path.filename()) : "not put aside: " + e);
                safe->sel = -1; safe->update();
            });
    }
    juce::StringArray notes() const
    {
        if (link.getText().trim().isEmpty()) return { "putz reads how the link is written, on this computer: it doesn't open it, look it up or send it anywhere" };
        const auto c = checkLink (link.getText());
        if (! c.valid) return { "that isn't a link to a site" };
        auto n = c.notes; if (n.isEmpty()) n.add ("nothing odd in how it is written. that doesn't prove the site is safe");
        if (c.host.isNotEmpty()) n.insert (0, c.host);
        return n;
    }
    void paint (juce::Graphics& g) override
    {
        fields (g);
        ui::sentences (g, column(), below + 14, "putz is not an antivirus. it shows which programs and scripts arrived and where they came from. it doesn't know malware by sight and it doesn't block anything."
                                                "\nthe watch looks at downloads and at the folder things start from. it only reports, here, while putz is open.", ui::mono (11.0f), col::dimInk, 3.0f);
        ui::cap (g, board().reduced (14, 0).withY (14), "check a link", {}, true);
        int y = link.getBottom() + 8; const auto n = notes(); const bool some = checkLink (link.getText()).valid;
        for (int i = 0; i < n.size(); ++i, y += 18)
        {
            g.setColour (some && i == 0 ? col::ink : col::dimInk); g.setFont (ui::mono (11.0f));
            g.drawText (n[i], board().getX() + 14, y, board().getWidth() - 28, 18, juce::Justification::centredLeft, true);
        }
    }
    void resized() override
    {
        below = stack ({ &again, &watch, &act });
        link.setBounds (board().reduced (14, 0).withY (40).withHeight (28));
        list.setBounds (board().withTrimmedTop (40 + 28 + 8 + notes().size() * 18 + 14));
    }
private:
    int below = 0;
};

// ---- hc0 health -------------------------------------------------------------------------------------------------------
struct HealthPage : PageView
{
    std::uintmax_t freed = 0; ui::Row go { "analyse on the clean page" }; std::function<void()> onGo;
    HealthPage()
    {
        addAndMakeVisible (go);
        go.valueText = [] { return ui::arrow() + " cl1"; };
        go.onClick = [this] { if (onGo) onGo(); };
    }
    /** the figures of this page (read, never changed): the disk, the recycle bin / trash */
    void look() { disk = homeDisk(); bin = trashSize (binItems); elevated = isElevated(); repaint(); }
    void shown() override { look(); }
    void paint (juce::Graphics& g) override
    {
        fields (g);
        const double used = disk.total > 0 ? (double) (disk.total - disk.free) / (double) disk.total : 0.0;
        int y = go.getBottom();
        y = ui::stat (g, flaps, column(), y, "disk " + disk.name, bytesText (disk.free) + " free", "of " + bytesText (disk.total), used);
        y = ui::stat (g, flaps, column(), y, binName(), bytesText (bin), juce::String ((juce::int64) binItems) + " items");
        ui::stat (g, flaps, column(), y, "freed this time", bytesText (freed), elevated ? "running as administrator" : "running as you");

        // the disk as a board: what is used, what is free
        const auto b = board().reduced (14, 0);
        y = 14;
        ui::cap (g, b.withY (y), "disk " + disk.name, juce::String (juce::roundToInt (used * 100.0)) + "% used", true); y += 26;
        auto line = [&] (const juce::String& name, std::uintmax_t bytes)
        {
            g.setFont (ui::mono (20.0f)); g.setColour (col::ink);
            g.drawText (name, b.getX(), y, 150, 32, juce::Justification::centredLeft, false);
            ui::meter (g, { b.getX() + 168, y + 15, juce::jmax (10, b.getWidth() - 168 - 138), 3 }, disk.total > 0 ? (double) bytes / (double) disk.total : 0.0);
            g.setFont (ui::mono (20.0f)); g.setColour (col::ink);
            g.drawText (flaps.get (name, bytesText (bytes)), b.getRight() - 130, y, 130, 32, juce::Justification::centredRight, false);
            y += 32;
        };
        line ("used", disk.total - disk.free); line ("free", disk.free);
        y += 22; ui::cap (g, b.withY (y), "putz for " + systemName(), {}, true); y += 30;
        ui::sentences (g, b.withWidth (juce::jmin (b.getWidth(), 620)), y,
                       "putz for " + systemName() + " looks at temp files, browser and app caches, the " + binName() + " and the places that need the system's permission. "
                       "nothing is removed by looking: every page shows exactly what it found first, removing asks again, "
                       "and things go to the " + binName() + " unless you choose otherwise. links are never followed.",
                       ui::sans (14.0f), col::ink, 5.0f);
    }
    void resized() override { stack ({ &go }); }
private:
    Disk disk; std::uintmax_t bin = 0, binItems = 0; bool elevated = false;
};

// ---- the window ----------------------------------------------------------------------------------------------------------
class MainView : public juce::Component, public juce::FileDragAndDropTarget
{
public:
    MainView()
    {
        setOpaque (true);
        pages[0] = &health; pages[1] = &clean; pages[2] = &large; pages[3] = &system; pages[4] = &security;
        for (auto* p : pages)
        {
            p->onBusy = [this] (bool b) { working = juce::jmax (0, working + (b ? 1 : -1)); header.setBusy (working > 0); };
            p->onStatus = [this] (juce::String s) { footer.status = std::move (s); footer.repaint(); };
            addChildComponent (p);
        }
        clean.onTotal = [this] (std::uintmax_t b) { health.freed += b; };
        health.onGo = [this] { show (1); clean.startAnalyse(); };
        header.onPage = [this] (int i) { show (i); };
        addAndMakeVisible (header); addAndMakeVisible (footer);
        show (0);
        setSize (1100, 720);
    }
    Footer& foot() { return footer; }
    bool isInterestedInFileDrag (const juce::StringArray& f) override { return f.size() == 1 && f[0].endsWithIgnoreCase (".svg"); }
    void filesDropped (const juce::StringArray& f, int, int) override { footer.openFile (juce::File (f[0])); }
    void show (int i)
    {
        current = i; header.current = i; footer.current = i;
        for (int k = 0; k < kNumPages; ++k) pages[k]->setVisible (k == i);
        pages[i]->shown();
        if (i == 1) clean.refresh();
        resized(); repaint();
    }
    void paint (juce::Graphics& g) override { g.fillAll (col::paper); }
    void resized() override
    {
        auto b = getLocalBounds();
        header.setBounds (b.removeFromTop (kHeaderH)); footer.setBounds (b.removeFromBottom (kFooterH));
        for (auto* p : pages) p->setBounds (b);
    }
    HealthPage health; CleanPage clean; LargePage large; SystemPage system; SecurityPage security;
private:
    PageView* pages[kNumPages] {}; int current = 0, working = 0; Header header; Footer footer;
};

class PutzApp : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override { return "putz"; }
    const juce::String getApplicationVersion() override { return PUTZ_VERSION; }
    bool moreThanOneInstanceAllowed() override { return false; }
    void initialise (const juce::String& cmd) override
    {
        const auto args = juce::StringArray::fromTokens (cmd, true);
        const int ri = args.indexOf ("--report");
        const juce::File report = ri >= 0 && ri + 1 < args.size() ? juce::File::getCurrentWorkingDirectory().getChildFile (args[ri + 1].unquoted()) : juce::File();
        auto emit = [&] (const juce::String& text)
        {
            std::fputs (text.toRawUTF8(), stdout); std::fflush (stdout);
            if (report != juce::File()) report.replaceWithText (text);
        };
        if (args.contains ("--selftest"))
        {
            juce::String rep; const int f = selftest (rep, args.contains ("--with-trash"));
            emit (rep); setApplicationReturnValue (f == 0 ? 0 : 1); quit(); return;
        }
        if (args.contains ("--scan")) { emit (scanReport()); setApplicationReturnValue (0); quit(); return; }
        if (args.contains ("--screenshots")) bord::themeTestDir = juce::File::getSpecialLocation (juce::File::tempDirectory).getChildFile ("putz-no-theme");
        col::wear (bord::readTheme (bord::sharedThemeFile()));
        look = std::make_unique<ui::Look>();
        juce::LookAndFeel::setDefaultLookAndFeel (look.get());
        if (const int si = args.indexOf ("--screenshots"); si >= 0 && si + 1 < args.size())
        {   // a picture of every page (for the docs), drawn without a window: the clean page after a dry run of this system's rules
            const auto dir = juce::File::getCurrentWorkingDirectory().getChildFile (args[si + 1].unquoted()); dir.createDirectory();
            ui::still() = true;
            auto save = [&dir] (juce::Component& c, const juce::String& name)
            {
                const auto img = c.createComponentSnapshot (c.getLocalBounds(), true, 1.0f);
                juce::FileOutputStream os (dir.getChildFile ("putz-" + name + ".png")); os.setPosition (0); os.truncate();
                juce::PNGImageFormat().writeImageToStream (img, os);
            };
            {
                MainView v;
                for (size_t i = 0; i < v.clean.rules.size(); ++i) v.clean.scans[i] = scan (v.clean.rules[i]);
                v.clean.sel = 0; v.clean.list.rows.selected = 0; v.clean.refresh(); v.clean.showItems();
                for (int i = 0; i < kNumPages; ++i)
                {
                    v.show (i);
                    if (i == 3)
                    {
                        std::vector<Scan> out (v.system.rules.size());
                        for (size_t k = 0; k < v.system.rules.size(); ++k) out[k] = scan (v.system.rules[k]);
                        v.system.stopThread (4000);
                        v.system.looked (out);
                    }
                    if (i == 4)
                    {   // made-up files: the pictures are for the docs
                        v.security.cancel = true; v.security.stopThread (4000); v.security.cancel = false;
                        Arrival a; a.path = fs::path ("downloads") / "setup.exe"; a.from = "https://files.example/setup.exe"; a.changed = juce::Time (2026, 11, 30, 12, 0);
                        v.security.shelf = fs::path (dir.getFullPathName().toStdString()) / "no-shelf";
                        v.security.looked ({ a });
                        v.security.link.setText ("https://paypal.com.login.example.ru/x", false); v.security.resized();
                    }
                    save (v, kPages[i].code);
                }
            }
            {   // the box that asks before anything goes, with a made-up list
                std::vector<Item> items (3);
                items[0].path = fs::path ("cache") / "thumbnails" / "large"; items[0].bytes = 48200000;
                items[1].path = fs::path ("cache") / "shaders"; items[1].bytes = 9100000;
                items[2].path = fs::path ("cache") / "old-link"; items[2].link = true;
                const auto box = look->createAlertWindowForOptions (confirmOptions (nullptr, "clean", items, false));
                save (*box, "confirm");
            }
            emit ("pictures in " + dir.getFullPathName() + "\n"); setApplicationReturnValue (0); quit(); return;
        }
        ui::still() = systemWantsStillness();
        window = std::make_unique<Window>();
    }
    void shutdown() override { window.reset(); juce::LookAndFeel::setDefaultLookAndFeel (nullptr); look.reset(); }
    void systemRequestedQuit() override { quit(); }
private:
    struct Window : juce::DocumentWindow
    {
        Window() : juce::DocumentWindow ("putz", col::night, juce::DocumentWindow::allButtons)
        {
            setUsingNativeTitleBar (false); setTitleBarHeight (0);   // floating, no title bar
            auto* v = new MainView();
            v->foot().onTheme = [this, v] (std::optional<bord::Theme> t) { if (! bord::saveSharedTheme (t)) v->foot().status = "the theme could not be saved"; wear (t); };
            setContentOwned (v, true);
            setResizable (true, true); setResizeLimits (900, 620, 2400, 1600);
            centreWithSize (getWidth(), getHeight());
            setVisible (true);
        }
        void wear (const std::optional<bord::Theme>& t)
        {
            col::wear (t); setBackgroundColour (col::night);
            auto& app = *static_cast<PutzApp*> (juce::JUCEApplication::getInstance());
            auto next = std::make_unique<ui::Look>(); juce::LookAndFeel::setDefaultLookAndFeel (next.get()); app.look = std::move (next);
            sendLookAndFeelChange(); repaint();
        }
        /// back from another app: the shared theme may have been changed there
        void activeWindowStatusChanged() override
        {
            juce::DocumentWindow::activeWindowStatusChanged();
            if (isActiveWindow()) if (const auto t = bord::readTheme (bord::sharedThemeFile()); t != col::shared) wear (t);
        }
        void closeButtonPressed() override { juce::JUCEApplication::getInstance()->systemRequestedQuit(); }
        bool keyPressed (const juce::KeyPress& k) override
        {
            if (k == juce::KeyPress ('w', juce::ModifierKeys::commandModifier, 0)) { closeButtonPressed(); return true; }
            if (k == juce::KeyPress (juce::KeyPress::F11Key)) { setFullScreen (! isFullScreen()); return true; }
            return juce::DocumentWindow::keyPressed (k);
        }
    };
    std::unique_ptr<ui::Look> look; std::unique_ptr<Window> window;
};

START_JUCE_APPLICATION (PutzApp)
