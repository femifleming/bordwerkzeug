#pragma once
// umleitung — a session: blocks on a canvas, wired together (drag from a block's output mark onto another block),
// the selected block's controls on the right, and the session's own switch, timer and templates on top.
#include "Widgets.h"
#include "engine/Presets.h"

namespace um::ui
{
/** the controls of one block */
class Inspector : public juce::Component, private juce::Timer
{
public:
    explicit Inspector (Ctx& c) : ctx (c) { startTimerHz (20); }
    void show (juce::ValueTree b);
    juce::ValueTree block;
    void paint (juce::Graphics& g) override;
    void resized() override;
    int contentHeight = 0;
private:
    void timerCallback() override;
    void add (std::unique_ptr<juce::Component> c, int h) { rows.push_back ({ c.get(), h }); addAndMakeVisible (*c); owned.push_back (std::move (c)); }
    void addLabel (const juce::String& text);
    void addLink (const juce::String& text, std::function<void()> fn, bool lit = false);
    Ctx& ctx;
    struct Row { juce::Component* c; int h; };
    std::vector<Row> rows; std::vector<std::unique_ptr<juce::Component>> owned;
    MeterBridge* meters = nullptr; TextLink* recLink = nullptr; CurveEditor* curve = nullptr; juce::Label* recInfo = nullptr;
};

/** the blocks to drag in (as in Audio Hijack's library): a filter, then every block type by group (sources,
    effects, outputs; a group's header folds it), each with its tile, name and what it does. Drag one onto the
    canvas (onto a wire: it goes into that wire), or double-click it. */
class BlockLibrary : public juce::Component
{
public:
    BlockLibrary();
    std::function<void (BlockType)> onAdd;   // double-click: into the session at a free place
    void paint (juce::Graphics&) override;
    void resized() override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent& e) override { const int h = rowAt (e.y); if (h != hot) { hot = h; repaint(); } }
    void mouseExit (const juce::MouseEvent&) override { hot = -1; repaint(); }
    int heightNeeded() const;
    static void paintTile (juce::Graphics&, juce::Rectangle<float>, BlockType);
    static constexpr const char* kDragPrefix = "umleitung-block:";
private:
    struct Row { bool header = false; juce::String group; BlockType type = BlockType::Volume; int y = 0, h = 0; };
    void layoutRows();
    int rowAt (int y) const;
    juce::TextEditor filter;
    std::vector<Row> rows; std::set<juce::String> folded;
    int hot = -1, pressed = -1; bool dragStarted = false;
};

/** ready-made sessions to look through: a filter, then the user's own and the factory's by group, each with its blocks
    drawn small. Double-click (or return, on the chosen one): into the session, under what is there. */
class PresetList : public juce::Component
{
public:
    explicit PresetList (Model& m);
    std::function<void (juce::ValueTree)> onLoad;
    std::function<void (juce::ValueTree)> onRemove;   // one of the user's own
    void paint (juce::Graphics&) override;
    void resized() override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent& e) override { const int h = rowAt (e.y); if (h != hot) { hot = h; repaint(); } }
    void mouseExit (const juce::MouseEvent&) override { hot = -1; repaint(); }
    bool keyPressed (const juce::KeyPress&) override;
    int heightNeeded() const;
    void layoutRows();
private:
    struct Row { juce::String header, name, blurb; juce::ValueTree tree; bool own = false; int y = 0, h = 0; };
    int rowAt (int y) const;
    void relayout();
    Model& model;
    std::vector<Row> all, rows;   // (the factory's are read once)
    juce::TextEditor filter; std::set<juce::String> folded;
    int hot = -1, chosen = -1;
};

/** the canvas */
class BlockCanvas : public juce::Component, public juce::DragAndDropTarget, private juce::Timer
{
public:
    explicit BlockCanvas (Ctx& c) : ctx (c) { setWantsKeyboardFocus (true); startTimerHz (30); }
    juce::ValueTree session;
    std::function<void (juce::ValueTree)> onSelect;
    int selected = 0; juce::Point<int> selectedWire { -1, -1 };
    static constexpr float kW = 176, kH = 78;

    juce::Rectangle<float> boxOf (const juce::ValueTree& b) const { return { (float) b[ids::x] + origin.x, (float) b[ids::y] + origin.y, kW, kH }; }
    juce::Point<float> outPort (const juce::ValueTree& b) const { auto r = boxOf (b); return { r.getRight() - 4.0f, r.getCentreY() }; }
    juce::Point<float> inPort (const juce::ValueTree& b) const { auto r = boxOf (b); return { r.getX() + 8.0f, r.getCentreY() }; }
    void paint (juce::Graphics& g) override;
    void mouseDown (const juce::MouseEvent&) override;
    void mouseDrag (const juce::MouseEvent&) override;
    void mouseUp (const juce::MouseEvent&) override;
    void mouseDoubleClick (const juce::MouseEvent&) override;
    void mouseMove (const juce::MouseEvent& e) override { auto b = blockAt (e.position); hover = b.isValid() ? (int) b[ids::id] : 0; }
    void mouseExit (const juce::MouseEvent&) override { hover = 0; }
    bool keyPressed (const juce::KeyPress&) override;
    void addMenu (juce::Point<float> at);
    void blockMenu (juce::ValueTree b);
    void select (int id) { selected = id; selectedWire = { -1, -1 }; if (onSelect) onSelect (Model::blockById (session, id)); repaint(); }
    juce::ValueTree addBlockAt (BlockType t, juce::Point<float> at);
    void duplicate (int id);
    void reveal (int id);   // moves the view when the block is outside it
    /** a block from the library: where it was dropped (centred there), or a free place; into a wire when dropped on one */
    juce::ValueTree dropBlock (BlockType t, juce::Point<float> at, bool free = false);
    // the library's blocks, dragged in
    bool isInterestedInDragSource (const SourceDetails& d) override { return d.description.toString().startsWith (BlockLibrary::kDragPrefix); }
    void itemDragEnter (const SourceDetails& d) override { itemDragMove (d); }
    void itemDragMove (const SourceDetails& d) override;
    void itemDragExit (const SourceDetails&) override { dropAt = { -1, -1 }; dropWire = { -1, -1 }; repaint(); }
    void itemDropped (const SourceDetails& d) override;
private:
    juce::Point<float> dropAt { -1, -1 }; juce::Point<int> dropWire { -1, -1 }; BlockType dropType = BlockType::Volume;
    void timerCallback() override;
    juce::ValueTree blockAt (juce::Point<float> p) const;
    bool hitOut (const juce::ValueTree& b, juce::Point<float> p) const { return ! isSink (typeFromId (b[ids::type])) && outPort (b).getDistanceFrom (p) < 11.0f; }
    juce::Point<int> wireAt (juce::Point<float> p) const;
    juce::Path wirePath (juce::Point<float> a, juce::Point<float> b) const;
    Ctx& ctx;
    int hover = 0; RectGlide overlay;   // the measuring frame: on the block under the pointer, else on the selected one
    juce::Point<float> origin { 20, 20 };
    int dragBlock = 0, wireFrom = 0; juce::Point<float> dragOff, wireEnd; bool panning = false; juce::Point<float> panStart;
    std::map<int, std::vector<float>> levels;   // per block: smoothed peak per channel (for the tiles and the wires)
};

class SessionPage : public PageBase, public juce::DragAndDropContainer, private juce::ValueTree::Listener
{
public:
    explicit SessionPage (Ctx& c);
    ~SessionPage() override { ctx.model.root.removeListener (this); }
    void setSession (int id);
    int sessionId() const { return canvas.session.isValid() ? (int) canvas.session[ids::id] : 0; }
    void paint (juce::Graphics&) override;
    void resized() override;
    void tick() override;
    void refresh() override;
    /** a preset into this session (none open: a new one) */
    void loadPreset (const juce::ValueTree& preset);
    void savePreset();
    void timerDialog();
    BlockCanvas canvas;
    juce::Viewport inspectorView;
    Inspector inspector;
    juce::Viewport libraryView;
    BlockLibrary library;
    juce::Viewport presetView;
    PresetList presets;
    /** the right side: the library, the selected block's controls, or the presets */
    enum class Panel { blocks, inspector, presets };
    void showPanel (Panel p);
    static constexpr int kPanel = 340;   // the panel on the right: the blocks to drag in, or the selected block's controls
private:
    Panel panel = Panel::blocks;
    TextLink blocksTab, inspectorTab, presetsTab;
    void valueTreePropertyChanged (juce::ValueTree& t, const juce::Identifier& p) override { if (t == canvas.session && (p == ids::on || p == ids::name)) repaint(); }
    TextLink run, add, arrange, timer, rename, keep, remove;
};
} // namespace um::ui
