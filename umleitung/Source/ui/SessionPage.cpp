#include "SessionPage.h"
#include "EqWidgets.h"

namespace um::ui
{
// =====================================================================================================================
//  inspector
// =====================================================================================================================
void Inspector::addLabel (const juce::String& text)
{
    auto l = std::make_unique<juce::Label> (juce::String(), text);
    l->setFont (mono (10.0f)); l->setColour (juce::Label::textColourId, col::dimInk); l->setMinimumHorizontalScale (1.0f);
    l->setJustificationType (juce::Justification::topLeft);
    const int lines = std::max (1, (int) std::ceil (text.length() * 6.4 / 280.0)) + text.retainCharacters ("\n").length();
    add (std::move (l), 14 * lines + 4);
}
void Inspector::addLink (const juce::String& text, std::function<void()> fn, bool lit)
{
    auto l = std::make_unique<TextLink> (text); l->asRow = true; l->onClick = std::move (fn); l->setLit (lit); add (std::move (l), 22);
}

void Inspector::show (juce::ValueTree b)
{
    rows.clear(); owned.clear(); meters = nullptr; recLink = nullptr; curve = nullptr; recInfo = nullptr;
    block = b;
    if (! b.isValid()) { contentHeight = 120; setSize (getWidth(), contentHeight); repaint(); return; }
    const auto t = typeFromId (b[ids::type]);
    const int id = b[ids::id];
    auto& eng = ctx.engine;
    auto db = [] (float v) { return dbText (v) + " db"; };
    addLabel (typeInfo (t).blurb);
    {
        auto bp = boundToggle (b, ids::bypass, isSource (t) ? "silent" : isSink (t) ? "off" : "bypass"); add (std::move (bp), 22);
    }
    switch (t)
    {
        case BlockType::App:
        {
            addLabel (juce::String (juce::CharPointer_UTF8 ("apps (the ones playing now are marked) — tick one or several; they are found again when they restart")));
            auto p = std::make_unique<AppPicker> (b, ids::bundles); auto* pp = p.get(); p->setSize (280, 40); p->reload(); const int h = p->getHeight(); add (std::move (p), h);
            addLink ("show background processes too", [this, pp, b] { pp->showAll = ! pp->showAll; pp->reload(); });
            if (! b.hasProperty (ids::dry)) b.setProperty (ids::dry, Model::sourceDry (b), nullptr);
            add (boundChoice (b, ids::dry, "dry sound", { "muted when routed to speakers", "always muted", "keeps playing (dry too)" }, { "auto", "mute", "play" }), 22);
            add (boundToggle (b, ids::mono, "mono"), 22);
            break;
        }
        case BlockType::System:
            addLabel (os::kCanExcludeApps ? "everything " + os::machine() + " plays, apart from the apps ticked here:" : "everything " + os::machine() + " plays (windows can't leave out other apps: only umleitung itself)");
            { auto p = std::make_unique<AppPicker> (b, ids::exclude); p->setSize (280, 40); p->reload(); const int h = p->getHeight(); add (std::move (p), std::min (260, h)); }
            if (! b.hasProperty (ids::dry)) b.setProperty (ids::dry, Model::sourceDry (b), nullptr);
            add (boundChoice (b, ids::dry, "dry sound", { "muted when routed to speakers", "always muted", "keeps playing (dry too)" }, { "auto", "mute", "play" }), 22);
            break;
        case BlockType::Input:
        {
            juce::StringArray names, uids; deviceLists (false, names, uids, false);
            names.insert (0, "choose a device"); uids.insert (0, "");
            add (boundChoice (b, ids::device, "device", names, uids), 22);
            add (boundSlider (b, ids::first, "first channel", { 0, 255, 1 }, 0, [] (float v) { return juce::String ((int) v + 1); }), 22);
            add (boundSlider (b, ids::count, "channels", { 1, 256, 1 }, 2, [] (float v) { return juce::String ((int) v); }), 22);
            break;
        }
        case BlockType::Tone:
            add (boundChoice (b, ids::shape, "signal", { "sine", "pink noise", "white noise", "sweep", "pulse" }, { "0", "1", "2", "3", "4" }), 22);
            add (boundSlider (b, ids::freq, "frequency", { 20, 20000, 0.0f, 0.3f }, 440, [] (float v) { return juce::String (v, 0) + " hz"; }), 22);
            add (boundSlider (b, ids::level, "level", { -60, 0, 0.1f }, -18, db), 22);
            add (boundSlider (b, ids::channels, "channels", { 1, 64, 1 }, 2, [] (float v) { return juce::String ((int) v); }), 22);
            break;
        case BlockType::File:
            addLink ("choose a file...  " + juce::File (b[ids::file].toString()).getFileName(), [this, b] () mutable
            {
                auto fc = std::make_shared<juce::FileChooser> ("a file to play", juce::File::getSpecialLocation (juce::File::userMusicDirectory), "*.wav;*.aif;*.aiff;*.flac;*.mp3;*.m4a;*.caf;*.ogg");
                fc->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this, b, fc] (const juce::FileChooser& c) mutable { if (c.getResult().existsAsFile()) { b.setProperty (ids::file, c.getResult().getFullPathName(), nullptr); b.setProperty (ids::name, c.getResult().getFileNameWithoutExtension(), nullptr); show (b); } });
            });
            add (boundToggle (b, ids::loop, "loop"), 22);
            add (boundSlider (b, ids::level, "level", { -60, 12, 0.1f }, 0, db), 22);
            break;
        case BlockType::Volume:
            add (boundSlider (b, ids::db, "level", { -60, 24, 0.1f }, 0, db), 22);
            add (boundSlider (b, ids::balance, "balance", { -1, 1, 0.01f }, 0, [] (float v) { return std::abs (v) < 0.005f ? juce::String ("centre") : (v < 0 ? "l " : "r ") + juce::String ((int) std::lround (std::abs (v) * 100)); }), 22);
            add (boundToggle (b, ids::mute, "mute"), 22);
            add (boundToggle (b, ids::invert, "polarity inverted"), 22);
            break;
        case BlockType::Eq:
        {
            add (boundChoice (b, "count", "bands", { "10 (octaves)", "31 (thirds of an octave)" }, { "10", "31" }), 22);
            auto fb = std::make_unique<FaderBank> (b); fb->range = 12.0f; add (std::move (fb), 200);
            add (boundSlider (b, ids::db, "preamp", { -24, 24, 0.01f }, 0, db), 22);
            addLink ("flat", [this, b] () mutable { b.setProperty (ids::bands, "0 0 0 0 0 0 0 0 0 0", nullptr); show (b); });
            break;
        }
        case BlockType::Peq:
        {
            auto ce = std::make_unique<CurveEditor> (b, eng); curve = ce.get(); add (std::move (ce), 200);
            add (boundSlider (b, ids::db, "output", { -24, 24, 0.1f }, 0, db), 22);
            addLink ("+ band", [this, b] () mutable { auto v = Model::peqBands (b); v.push_back (PeqBand()); b.setProperty (ids::bands, Model::peqText (v), nullptr); show (b); });
            addLabel ("exact values: the system eq page's parametric table, or right-click a point");
            add (boundToggle (b, ids::linear, "linear phase (a delay of about 0.7 s)"), 22);
            break;
        }
        case BlockType::Plugin:
        {
            juce::PopupMenu dummy;
            const auto name = b[ids::pluginName].toString();
            addLabel (name.isEmpty() ? "no plug-in chosen" : name);
            addLink ("choose a plug-in...", [this, b] () mutable
            {
                juce::PopupMenu m, byMaker; std::map<juce::String, juce::PopupMenu> makers;
                const auto types = ctx.plugins.known.getTypes();
                for (int i = 0; i < types.size(); ++i) makers[types[i].manufacturerName.isEmpty() ? juce::String ("other") : types[i].manufacturerName].addItem (i + 1, types[i].name + "  (" + types[i].pluginFormatName.toLowerCase() + (types[i].isInstrument ? ", instrument" : "") + ")");
                for (auto& [mk, sub] : makers) m.addSubMenu (mk, sub);
                if (types.isEmpty()) m.addItem (-1, "none found yet: scan on the plug-ins page", false);
                m.showMenuAsync (juce::PopupMenu::Options(), [this, b, types] (int r) mutable
                {
                    if (r <= 0 || r > types.size()) return;
                    const auto& d = types[r - 1];
                    b.setProperty (ids::state, "", nullptr); b.setProperty (ids::pluginName, d.name, nullptr); b.setProperty (ids::name, d.name.toLowerCase(), nullptr);
                    b.setProperty (ids::plugin, d.createXml()->toString (juce::XmlElement::TextFormat().singleLine()), nullptr);
                    show (b);
                });
            });
            addLink ("open its window", [this, id] { if (ctx.openPlugin) ctx.openPlugin (id); });
            if (auto* rt = eng.runtime (id)) if (rt->status.isNotEmpty()) addLabel (rt->status);
            break;
        }
        case BlockType::Matrix:
        {
            auto* rt = eng.runtime (id);
            const int ins = rt ? rt->inChannels : 2;
            add (boundSlider (b, ids::outs, "outputs", { 1, 256, 1 }, 2, [] (float v) { return juce::String ((int) v) + " ch"; }), 22);
            addLabel (juce::String (juce::CharPointer_UTF8 ("click: connect · again: off · drag up/down: level · right-click: inverted. ")) + juce::String (ins) + " in (what is wired in)");
            auto mg = std::make_unique<MatrixGrid> (b, ins); auto* mgp = mg.get();
            add (std::move (mg), juce::jlimit (60, 420, 26 + ins * 18));
            addLink ("straight", [mgp] { mgp->preset (0); }); addLink ("everything to every output (mixed)", [mgp] { mgp->preset (1); }); addLink ("left / right swapped", [mgp] { mgp->preset (2); }); addLink ("fold inputs onto the outputs", [mgp] { mgp->preset (3); });
            break;
        }
        case BlockType::Delay: add (boundSlider (b, ids::ms, "delay", { 0, 5000, 0.1f, 0.4f }, 0, [] (float v) { return juce::String (v, 1) + " ms"; }), 22); break;
        case BlockType::Leveler:
            add (boundSlider (b, ids::target, "target", { -36, -6, 0.5f }, -18, db), 22);
            add (boundSlider (b, ids::db, "at most", { 0, 30, 0.5f }, 12, db), 22);
            break;
        case BlockType::Gate:
            add (boundSlider (b, ids::threshold, "threshold", { -90, 0, 0.5f }, -50, db), 22);
            add (boundSlider (b, ids::release, "release", { 10, 2000, 1, 0.4f }, 150, [] (float v) { return juce::String ((int) v) + " ms"; }), 22);
            break;
        case BlockType::Limiter:
            add (boundSlider (b, ids::ceiling, "ceiling", { -24, 0, 0.1f }, -1, db), 22);
            add (boundSlider (b, ids::release, "release", { 5, 1000, 1, 0.4f }, 80, [] (float v) { return juce::String ((int) v) + " ms"; }), 22);
            break;
        case BlockType::Output:
        {
            juce::StringArray names, uids; deviceLists (true, names, uids, true);
            add (boundChoice (b, ids::device, "device", names, uids), 22);
            add (boundSlider (b, ids::first, "first channel", { 0, 255, 1 }, 0, [] (float v) { return juce::String ((int) v + 1); }), 22);
            add (boundSlider (b, ids::level, "level", { -60, 12, 0.1f }, 0, db), 22);
            add (boundToggle (b, ids::mute, "mute"), 22);
            addLabel ("a virtual device here sends the sound to other apps: they choose it as their microphone");
            break;
        }
        case BlockType::Recorder:
        {
            auto rl = std::make_unique<TextLink> ("record"); recLink = rl.get(); rl->asRow = true;
            recLink->onClick = [this, id] { if (ctx.engine.recording (id) || (bool) block[ids::armed]) ctx.engine.stopRecording (id); else ctx.engine.startRecording (id); };
            add (std::move (rl), 26);
            auto info = std::make_unique<juce::Label>(); recInfo = info.get(); info->setFont (mono (10.0f)); info->setColour (juce::Label::textColourId, col::ink); info->setJustificationType (juce::Justification::topLeft); add (std::move (info), 46);
            addLink ("folder: " + Engine::recordingFolder (b).getFullPathName().replace (juce::File::getSpecialLocation (juce::File::userHomeDirectory).getFullPathName(), "~"), [this, b] () mutable
            {
                auto fc = std::make_shared<juce::FileChooser> ("where recordings go", Engine::recordingFolder (b));
                fc->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectDirectories, [this, b, fc] (const juce::FileChooser& c) mutable { if (c.getResult().isDirectory()) { b.setProperty (ids::folder, c.getResult().getFullPathName(), nullptr); show (b); } });
            });
            addLink (os::showInFiles(), [b] { Engine::recordingFolder (b).createDirectory(); Engine::recordingFolder (b).revealToUser(); });
            {
                auto te = std::make_unique<juce::TextEditor>(); te->setText (b[ids::pattern].toString(), false); te->setFont (mono (11.0f));
                te->setIndents (6, 5);
                auto* tp = te.get(); te->onTextChange = [tp, b] () mutable { b.setProperty (ids::pattern, tp->getText(), nullptr); };
                addLabel ("file name: {session} {block} {date} {time} {n} {year} {month} {day}");
                add (std::move (te), 24);
            }
            add (boundChoice (b, ids::format, "format", { "wav", "aiff", "flac" }, { "wav", "aiff", "flac" }), 22);
            add (boundChoice (b, ids::bits, "bits", { "16", "24", "32 (float)" }, { "16", "24", "32" }), 22);
            add (boundSlider (b, ids::splitMin, "new file every", { 0, 240, 1 }, 0, [] (float v) { return v < 0.5f ? juce::String ("never") : juce::String ((int) v) + " min"; }), 22);
            add (boundSlider (b, ids::maxMin, "stop after", { 0, 600, 1 }, 0, [] (float v) { return v < 0.5f ? juce::String ("never") : juce::String ((int) v) + " min"; }), 22);
            add (boundToggle (b, ids::pauseSilence, "pause while it is silent"), 22);
            add (boundSlider (b, ids::silenceDb, "silence below", { -90, -20, 0.5f }, -60, db), 22);
            break;
        }
        case BlockType::Meter:
            addLink ("open it on the meters page", [this, id] { if (ctx.watch) ctx.watch (id); });
            break;
        default: break;
    }
    addLabel ("levels");
    auto mb = std::make_unique<MeterBridge> (); meters = mb.get(); meters->src = { &ctx.engine, id }; add (std::move (mb), 120);
    addLink ("look at it on the meters page", [this, id] { if (ctx.watch) ctx.watch (id); });
    contentHeight = 40; for (auto& r : rows) contentHeight += r.h + 4;
    setSize (getWidth(), contentHeight + 20);
    resized(); repaint();
}

void Inspector::timerCallback()
{
    if (meters) meters->tick();
    if (curve) curve->tick();
    if (! block.isValid()) return;
    const int id = block[ids::id];
    if (recLink)
    {
        const bool rec = ctx.engine.recording (id);
        recLink->setText (rec ? "stop recording" : ((bool) block[ids::armed] ? "waiting (the session is off)" : "record")); recLink->setLit (rec);
        if (recInfo)
        {
            juce::String s;
            if (auto* rt = ctx.engine.runtime (id))
            {
                if (rec) s << rt->currentFile.getFileName() << "\n" << timeText ((double) rt->recorded.load() / std::max (1.0, ctx.engine.sampleRate())) << juce::String (juce::CharPointer_UTF8 ("  ·  ")) << juce::File::descriptionOfSizeInBytes (rt->currentFile.getSize()) << juce::String (juce::CharPointer_UTF8 ("  ·  ")) << rt->channels << " ch" << (rt->silent.load() ? juce::String (juce::CharPointer_UTF8 ("  ·  paused (silence)")) : "");
                else s << (rt->status.isNotEmpty() ? rt->status : juce::String ("not recording"));
            }
            else s << "the session is off: switch it on to record";
            recInfo->setText (s, juce::dontSendNotification);
        }
    }
}

void Inspector::paint (juce::Graphics& g)
{
    if (! block.isValid()) { g.setColour (col::dimInk); g.setFont (sans (12.5f)); g.drawFittedText ("click a block to see its controls.\ndrag from a block's mark on the right onto another block to wire them.", getLocalBounds().reduced (14), juce::Justification::topLeft, 4); return; }
    const auto t = typeFromId (block[ids::type]);
    kindMark (g, { 14.0f, 10.0f, 7.0f, 7.0f }, kindOf (t), col::dimInk);
    label (g, typeInfo (t).name, { 27, 7, getWidth() - 41, 13 });
    g.setColour (col::ink); g.setFont (sans (18.0f, true)); g.drawText (block[ids::name].toString(), 14, 20, getWidth() - 28, 24, juce::Justification::centredLeft, true);
}
void Inspector::resized()
{
    int y = 46;
    for (auto& r : rows) { r.c->setBounds (8, y, getWidth() - 16, r.h); y += r.h + 4; }   // (rows and labels keep 6 px of their own: the type starts at 14)
}

// =====================================================================================================================
//  canvas
// =====================================================================================================================
juce::ValueTree BlockCanvas::blockAt (juce::Point<float> p) const
{
    for (int i = session.getNumChildren(); --i >= 0;) { auto b = session.getChild (i); if (b.hasType (ids::block) && boxOf (b).expanded (6.0f, 0.0f).contains (p)) return b; }
    return {};
}
juce::Path BlockCanvas::wirePath (juce::Point<float> a, juce::Point<float> b) const
{
    if (ctx.model.settings()["cables"].toString() == "loose")
    {
        // a cable that hangs: leaves and arrives level, and sags more the longer it is
        const float d = a.getDistanceFrom (b), out = std::max (24.0f, d * 0.35f), sag = std::min (70.0f, d * 0.18f);
        juce::Path c; c.startNewSubPath (a); c.cubicTo (a.x + out, a.y + sag, b.x - out, b.y + sag, b.x, b.y);
        return c;
    }
    // straight runs and right angles: out, across (half way), in; a wire that goes back runs round under its blocks
    a = { std::floor (a.x) + 0.5f, std::floor (a.y) + 0.5f }; b = { std::floor (b.x) + 0.5f, std::floor (b.y) + 0.5f };
    juce::Path p; p.startNewSubPath (a);
    if (b.x >= a.x + 24.0f)
    {
        const float mx = std::floor ((a.x + b.x) * 0.5f) + 0.5f;
        p.lineTo (mx, a.y); p.lineTo (mx, b.y);
    }
    else
    {
        const float my = std::abs (b.y - a.y) > kH + 20.0f ? std::floor ((a.y + b.y) * 0.5f) + 0.5f : std::max (a.y, b.y) + kH * 0.5f + 12.0f;
        p.lineTo (a.x + 16.0f, a.y); p.lineTo (a.x + 16.0f, my); p.lineTo (b.x - 16.0f, my); p.lineTo (b.x - 16.0f, b.y);
    }
    p.lineTo (b);
    return p;
}
juce::Point<int> BlockCanvas::wireAt (juce::Point<float> p) const
{
    for (auto w : session)
    {
        if (! w.hasType (ids::wire)) continue;
        auto a = Model::blockById (session, w[ids::from]), b = Model::blockById (session, w[ids::to]);
        if (! a.isValid() || ! b.isValid()) continue;
        auto path = wirePath (outPort (a), inPort (b));
        juce::Point<float> np; path.getNearestPoint (p, np);
        if (np.getDistanceFrom (p) < 6.0f) return { (int) w[ids::from], (int) w[ids::to] };
    }
    return { -1, -1 };
}

void BlockCanvas::timerCallback()
{
    if (! isShowing()) return;
    for (auto b : session)
    {
        if (! b.hasType (ids::block)) continue;
        const int id = b[ids::id];
        auto& v = levels[id];
        if (auto* rt = ctx.engine.runtime (id))
        {
            const int n = std::min (rt->levels.channels.load(), 16); v.resize ((size_t) n, 0.0f);
            for (int c = 0; c < n; ++c) { const float p = rt->levels.takePeak (c); v[(size_t) c] = std::max (p, v[(size_t) c] * 0.85f); }
        }
        else v.clear();
    }
    repaint();
}

void BlockCanvas::paint (juce::Graphics& g)
{
    // the grid: a point every 40
    g.setColour (col::ink.withAlpha (0.14f));
    for (float x = std::fmod (origin.x, 40.0f); x < getWidth(); x += 40.0f) for (float y = std::fmod (origin.y, 40.0f); y < getHeight(); y += 40.0f) g.fillRect (std::floor (x), std::floor (y), 1.0f, 1.0f);
    if (! session.isValid()) return;
    const bool on = (bool) session[ids::on];
    const auto stroke = [] (float w) { return juce::PathStrokeType (w, juce::PathStrokeType::mitered, juce::PathStrokeType::butt); };
    // wires (brighter and thicker when sound goes through them; the selected one orange)
    for (auto w : session)
    {
        if (! w.hasType (ids::wire)) continue;
        auto a = Model::blockById (session, w[ids::from]), b = Model::blockById (session, w[ids::to]);
        if (! a.isValid() || ! b.isValid()) continue;
        float lv = 0; for (float x : levels[(int) w[ids::from]]) lv = std::max (lv, x);
        const bool sel = selectedWire == juce::Point<int> ((int) w[ids::from], (int) w[ids::to]);
        g.setColour (sel ? col::orange : col::ink.withAlpha (on ? 0.35f + 0.6f * meterPos (lv) : 0.3f));
        g.strokePath (wirePath (outPort (a), inPort (b)), stroke (sel ? 2.0f : 1.0f + 2.0f * meterPos (lv)));
    }
    if (wireFrom) { auto a = Model::blockById (session, wireFrom); if (a.isValid()) { g.setColour (col::orange); g.strokePath (wirePath (outPort (a), wireEnd), stroke (1.0f)); } }
    // blocks: a flat field on the deep canvas; the mark of its kind, its type, its name, what it is doing, its levels
    juce::Rectangle<float> frame; juce::String frameTag;
    for (auto b : session)
    {
        if (! b.hasType (ids::block)) continue;
        const auto t = typeFromId (b[ids::type]); const int id = b[ids::id];
        auto r = boxOf (b);
        const bool bypassed = (bool) b[ids::bypass];
        auto* rt = ctx.engine.runtime (id);
        const auto ink = col::ink.withAlpha (bypassed ? 0.45f : 1.0f);
        g.setColour (col::grey); g.fillRect (r);
        if (id == selected) { g.setColour (col::orange); g.fillRect (r.withWidth (3.0f)); }
        kindMark (g, { r.getX() + 14.0f, r.getY() + 9.0f, 7.0f, 7.0f }, kindOf (t), ink.withMultipliedAlpha (0.8f));
        g.setColour (col::dimInk); g.setFont (labelFont (9.5f)); g.drawText (juce::String (typeInfo (t).id) + (bypassed ? juce::String ("  bypassed") : juce::String()), (int) r.getX() + 27, (int) r.getY() + 6, (int) r.getWidth() - 50, 13, juce::Justification::centredLeft);
        g.setColour (ink); g.setFont (sans (14.0f, true)); g.drawText (b[ids::name].toString(), (int) r.getX() + 14, (int) r.getY() + 20, (int) r.getWidth() - 24, 20, juce::Justification::centredLeft, true);
        juce::String sub;
        if (rt && rt->status.isNotEmpty()) sub = rt->status;
        else if (rt) sub = juce::String (rt->channels) + " ch";
        else sub = on ? "" : "off";
        const bool recording = t == BlockType::Recorder && rt && rt->writer.load();
        if (recording) { sub = "rec " + timeText ((double) rt->recorded.load() / std::max (1.0, ctx.engine.sampleRate())); g.setColour (col::red); g.fillRect (r.getRight() - 22.0f, r.getY() + 9.0f, 8.0f, 8.0f); }
        g.setColour (recording ? col::red : col::dim.withMultipliedAlpha (bypassed ? 0.6f : 1.0f)); g.setFont (mono (10.0f)); g.drawText (sub, (int) r.getX() + 14, (int) r.getY() + 41, (int) r.getWidth() - 24, 13, juce::Justification::centredLeft, true);
        // the levels: one or two channels as thin bars that grow to the right; more of them as a row of small columns
        const auto& lv = levels[id];
        if (! lv.empty() && lv.size() <= 2)
        {
            for (size_t c = 0; c < lv.size(); ++c)
            {
                auto bar = juce::Rectangle<float> (r.getX() + 14.0f, r.getBottom() - (lv.size() == 1 ? 13.0f : 16.0f) + (float) c * 5.0f, r.getWidth() - 28.0f, 3.0f);
                g.setColour (col::ink.withAlpha (0.12f)); g.fillRect (bar);
                g.setColour (meterColour (dsp::gainToDb (lv[c]), col::ink)); g.fillRect (bar.withWidth (bar.getWidth() * meterPos (lv[c])));
            }
        }
        else if (! lv.empty())
        {
            const float w = (r.getWidth() - 28.0f) / (float) lv.size();
            for (size_t c = 0; c < lv.size(); ++c)
            {
                auto bar = juce::Rectangle<float> (r.getX() + 14.0f + c * w, r.getBottom() - 16.0f, std::max (1.0f, w - 1.0f), 8.0f);
                g.setColour (col::ink.withAlpha (0.12f)); g.fillRect (bar);
                g.setColour (meterColour (dsp::gainToDb (lv[c]), col::ink)); g.fillRect (bar.withTop (bar.getBottom() - bar.getHeight() * meterPos (lv[c])));
            }
        }
        // the marks: in (left, empty), out (right, filled)
        if (! isSource (t)) { const auto m = juce::Rectangle<float> (7, 7).withCentre (inPort (b)).translated (-4.0f, 0.0f); g.setColour (col::night); g.fillRect (m); g.setColour (ink); g.drawRect (m, 1.0f); }
        if (! isSink (t)) { g.setColour (ink); g.fillRect (juce::Rectangle<float> (8, 8).withCentre (outPort (b))); }
        if (id == (hover ? hover : selected)) { frame = r.expanded (5.0f); frameTag = juce::String (typeInfo (t).id) + (rt ? "  " + juce::String (rt->channels) + " ch" : juce::String()); }
    }
    // the measuring frame glides to the block under the pointer; with no pointer it sits on the selected one
    if (! frame.isEmpty())
    {
        const auto r = overlay.to (frame, 0.35f);
        measure (g, r, {});
        tag (g, frameTag, r.getX(), r.getY() - 9.0f, col::orange, col::onOrange);
    }
    else overlay.init = false;
    // a block being dragged in from the library: where it lands, and the wire it would go into
    if (dropAt.x >= 0)
    {
        if (dropWire.x >= 0)
            if (auto a = Model::blockById (session, dropWire.x), b = Model::blockById (session, dropWire.y); a.isValid() && b.isValid())
            { g.setColour (col::orange); g.strokePath (wirePath (outPort (a), inPort (b)), stroke (2.0f)); }
        auto r = juce::Rectangle<float> (kW, kH).withCentre (dropAt);
        g.setColour (col::ink.withAlpha (0.08f)); g.fillRect (r);
        measure (g, r, typeInfo (dropType).name);
    }
    if (session.getNumChildren() == 0 && dropAt.x < 0)
    {
        g.setColour (col::dim); g.setFont (sans (14.0f));
        g.drawFittedText ("an empty session.\ndrag blocks in from the right, double-click here, or start from a template (above).", getLocalBounds().reduced (40), juce::Justification::centred, 3);
    }
}

juce::ValueTree BlockCanvas::addBlockAt (BlockType t, juce::Point<float> at)
{
    auto b = ctx.model.addBlock (session, t, std::round ((at.x - origin.x) / 10.0f) * 10.0f, std::round ((at.y - origin.y) / 10.0f) * 10.0f);
    // wire it after the block that is selected, when that makes sense
    auto from = Model::blockById (session, selected);
    if (from.isValid() && ! isSink (typeFromId (from[ids::type])) && ! isSource (t)) ctx.model.connect (session, selected, b[ids::id]);
    select (b[ids::id]);
    return b;
}
void BlockCanvas::duplicate (int id)
{
    auto b = Model::blockById (session, id); if (! b.isValid()) return;
    auto c = b.createCopy(); c.setProperty (ids::id, ctx.model.nextId(), nullptr);
    // under it, at the first free place
    auto taken = [&] (float y) { for (auto o : session) if (o.hasType (ids::block) && std::abs ((float) o[ids::x] - (float) b[ids::x]) < kW && std::abs ((float) o[ids::y] - y) < kH) return true; return false; };
    float y = (float) b[ids::y] + 110.0f; while (taken (y)) y += 110.0f;
    c.setProperty (ids::y, y, nullptr);
    session.appendChild (c, &ctx.model.undo); select (c[ids::id]);
}
void BlockCanvas::reveal (int id)
{
    auto b = Model::blockById (session, id); if (! b.isValid()) return;
    if (! getLocalBounds().toFloat().reduced (10.0f).contains (boxOf (b))) origin = { 20.0f - (float) b[ids::x] + 20.0f, 20.0f - (float) b[ids::y] + 20.0f };
    repaint();
}
juce::ValueTree BlockCanvas::dropBlock (BlockType t, juce::Point<float> at, bool free)
{
    if (! session.isValid()) return {};
    if (free)
    {
        // the first free place, left to right, top to bottom, on the 10-point grid
        auto clear = [this] (juce::Point<float> p) { const auto r = juce::Rectangle<float> (p.x - 10.0f, p.y - 10.0f, kW + 20.0f, kH + 20.0f); for (auto b : session) if (b.hasType (ids::block) && boxOf (b).intersects (r)) return false; return true; };
        at = { origin.x + 20.0f, origin.y + 20.0f };
        for (float y = 20.0f; y < 2000.0f; y += 110.0f)
        {
            bool found = false;
            for (float x = 20.0f; x + kW < std::max (400.0f, (float) getWidth() - 20.0f); x += 210.0f) if (clear ({ origin.x + x, origin.y + y })) { at = { origin.x + x, origin.y + y }; found = true; break; }
            if (found) break;
        }
    }
    else at -= juce::Point<float> (kW * 0.5f, kH * 0.5f);
    const auto wire = free ? juce::Point<int> (-1, -1) : wireAt (at + juce::Point<float> (kW * 0.5f, kH * 0.5f));
    const int keepSel = selected; selected = 0;   // (dropped blocks are wired by where they land, not after the selection)
    auto b = ctx.model.addBlock (session, t, std::round ((at.x - origin.x) / 10.0f) * 10.0f, std::round ((at.y - origin.y) / 10.0f) * 10.0f);
    if (wire.x >= 0 && ! isSource (t) && ! isSink (t))
    {
        // onto a wire: the block goes into it
        for (int i = session.getNumChildren(); --i >= 0;) { auto w = session.getChild (i); if (w.hasType (ids::wire) && (int) w[ids::from] == wire.x && (int) w[ids::to] == wire.y) session.removeChild (i, &ctx.model.undo); }
        ctx.model.connect (session, wire.x, b[ids::id]); ctx.model.connect (session, b[ids::id], wire.y);
    }
    else if (wire.x >= 0 && isSink (t)) ctx.model.connect (session, wire.x, b[ids::id]);   // an output on a wire: listens to it
    juce::ignoreUnused (keepSel);
    select (b[ids::id]);
    return b;
}
void BlockCanvas::itemDragMove (const SourceDetails& d)
{
    dropType = typeFromId (d.description.toString().fromFirstOccurrenceOf (BlockLibrary::kDragPrefix, false, false));
    dropAt = d.localPosition.toFloat();
    dropWire = isSource (dropType) ? juce::Point<int> (-1, -1) : wireAt (dropAt);
    repaint();
}
void BlockCanvas::itemDropped (const SourceDetails& d)
{
    const auto t = typeFromId (d.description.toString().fromFirstOccurrenceOf (BlockLibrary::kDragPrefix, false, false));
    dropAt = { -1, -1 }; dropWire = { -1, -1 };
    dropBlock (t, d.localPosition.toFloat());
    grabKeyboardFocus();
}
void BlockCanvas::addMenu (juce::Point<float> at)
{
    juce::PopupMenu m; std::map<juce::String, juce::PopupMenu> groups;
    for (int i = 0; i < (int) BlockType::Count; ++i) groups[typeInfo ((BlockType) i).group].addItem (i + 1, typeInfo ((BlockType) i).name);
    m.addSectionHeader ("add a block");
    for (auto g : { "sources", "effects", "outputs" }) m.addSubMenu (g, groups[g]);
    m.showMenuAsync (juce::PopupMenu::Options(), [this, at] (int r) { if (r > 0) addBlockAt ((BlockType) (r - 1), at); });
}
void BlockCanvas::blockMenu (juce::ValueTree b)
{
    const int id = b[ids::id]; const auto t = typeFromId (b[ids::type]);
    juce::PopupMenu m;
    m.addItem (1, "rename..."); m.addItem (2, (bool) b[ids::bypass] ? "un-bypass" : "bypass"); m.addItem (3, "duplicate");
    if (t == BlockType::Plugin) m.addItem (5, "open the plug-in's window");
    m.addItem (6, "look at it on the meters page");
    m.addSeparator(); m.addItem (4, "remove");
    m.showMenuAsync (juce::PopupMenu::Options(), [this, b, id, t] (int r) mutable
    {
        if (r == 1)
        {
            auto* w = new juce::AlertWindow ("rename", {}, juce::MessageBoxIconType::NoIcon);
            w->addTextEditor ("n", b[ids::name].toString()); w->addButton ("ok", 1, juce::KeyPress (juce::KeyPress::returnKey)); w->addButton ("cancel", 0);
            w->enterModalState (true, juce::ModalCallbackFunction::create ([w, b] (int res) mutable { if (res == 1 && w->getTextEditorContents ("n").trim().isNotEmpty()) b.setProperty (ids::name, w->getTextEditorContents ("n").trim(), nullptr); }), true);
        }
        else if (r == 2) b.setProperty (ids::bypass, ! (bool) b[ids::bypass], nullptr);
        else if (r == 3) duplicate (id);
        else if (r == 4) { ctx.model.removeBlock (session, id); selected = 0; if (onSelect) onSelect ({}); }
        else if (r == 5 && ctx.openPlugin) ctx.openPlugin (id);
        else if (r == 6 && ctx.watch) ctx.watch (id);
        repaint();
        (void) t;
    });
}

void BlockCanvas::mouseDown (const juce::MouseEvent& e)
{
    grabKeyboardFocus();
    const auto p = e.position;
    auto b = blockAt (p);
    if (b.isValid())
    {
        if (e.mods.isPopupMenu()) { select (b[ids::id]); blockMenu (b); return; }
        if (hitOut (b, p)) { wireFrom = b[ids::id]; wireEnd = p; return; }
        dragBlock = b[ids::id]; dragOff = p - boxOf (b).getPosition();
        if ((int) b[ids::id] != selected) select (b[ids::id]);
        return;
    }
    const auto w = wireAt (p);
    if (w.x >= 0) { selectedWire = w; selected = 0; if (onSelect) onSelect ({}); repaint(); return; }
    if (e.mods.isPopupMenu()) { addMenu (p); return; }
    selected = 0; selectedWire = { -1, -1 }; if (onSelect) onSelect ({});
    panning = true; panStart = origin;
    repaint();
}
void BlockCanvas::mouseDrag (const juce::MouseEvent& e)
{
    if (wireFrom) { wireEnd = e.position; repaint(); return; }
    if (panning) { origin = panStart + e.getOffsetFromDragStart().toFloat(); repaint(); return; }
    if (dragBlock)
    {
        auto b = Model::blockById (session, dragBlock); if (! b.isValid()) return;
        const auto at = e.position - dragOff - origin;
        b.setProperty (ids::x, std::round (at.x / 10.0f) * 10.0f, &ctx.model.undo); b.setProperty (ids::y, std::round (at.y / 10.0f) * 10.0f, &ctx.model.undo);
        repaint();
    }
}
void BlockCanvas::mouseUp (const juce::MouseEvent& e)
{
    if (wireFrom)
    {
        auto to = blockAt (e.position);
        if (to.isValid() && ! isSource (typeFromId (to[ids::type])) && (int) to[ids::id] != wireFrom)
        {
            if (Model::wouldLoop (session, wireFrom, to[ids::id])) ctx.status ("that would make a loop: the sound would go round for ever");
            else ctx.model.connect (session, wireFrom, to[ids::id]);
        }
        wireFrom = 0;
    }
    dragBlock = 0; panning = false; repaint();
}
void BlockCanvas::mouseDoubleClick (const juce::MouseEvent& e)
{
    auto b = blockAt (e.position);
    if (! b.isValid()) { addMenu (e.position); return; }
    if (typeFromId (b[ids::type]) == BlockType::Plugin && ctx.openPlugin) ctx.openPlugin (b[ids::id]);
    if (typeFromId (b[ids::type]) == BlockType::Meter && ctx.watch) ctx.watch (b[ids::id]);
}
bool BlockCanvas::keyPressed (const juce::KeyPress& k)
{
    if (k.getKeyCode() == juce::KeyPress::deleteKey || k.getKeyCode() == juce::KeyPress::backspaceKey)
    {
        if (selected) { ctx.model.removeBlock (session, selected); selected = 0; if (onSelect) onSelect ({}); }
        else if (selectedWire.x >= 0)
            for (int i = session.getNumChildren(); --i >= 0;) { auto w = session.getChild (i); if (w.hasType (ids::wire) && (int) w[ids::from] == selectedWire.x && (int) w[ids::to] == selectedWire.y) session.removeChild (i, &ctx.model.undo); }
        selectedWire = { -1, -1 }; repaint(); return true;
    }
    if (k == juce::KeyPress ('d', juce::ModifierKeys::commandModifier, 0)) { if (selected) duplicate (selected); return true; }
    if (selected && ! k.getModifiers().isAnyModifierKeyDown())
    {
        const int c = k.getKeyCode(), dx = c == juce::KeyPress::leftKey ? -10 : c == juce::KeyPress::rightKey ? 10 : 0, dy = c == juce::KeyPress::upKey ? -10 : c == juce::KeyPress::downKey ? 10 : 0;
        if (dx || dy) { auto b = Model::blockById (session, selected); b.setProperty (ids::x, (float) b[ids::x] + (float) dx, &ctx.model.undo); b.setProperty (ids::y, (float) b[ids::y] + (float) dy, &ctx.model.undo); repaint(); return true; }
    }
    if (k == juce::KeyPress ('z', juce::ModifierKeys::commandModifier, 0)) { ctx.model.undo.undo(); return true; }
    if (k == juce::KeyPress ('z', juce::ModifierKeys::commandModifier | juce::ModifierKeys::shiftModifier, 0)) { ctx.model.undo.redo(); return true; }
    return false;
}

// =====================================================================================================================
//  the page
// =====================================================================================================================
SessionPage::SessionPage (Ctx& c) : PageBase (c, Sessions), canvas (c), inspector (c), library (),
    presets (c.model),
    blocksTab ("blocks"), inspectorTab ("selected block"), presetsTab ("presets"),
    run ("run"), add ("+ block"), arrange ("arrange"), timer ("timer"), rename ("rename"), keep ("save as a preset"), remove ("remove session")
{
    addAndMakeVisible (canvas);
    inspectorView.setViewedComponent (&inspector, false); inspectorView.setScrollBarsShown (true, false); addChildComponent (inspectorView);
    libraryView.setViewedComponent (&library, false); libraryView.setScrollBarsShown (true, false); addAndMakeVisible (libraryView);
    presetView.setViewedComponent (&presets, false); presetView.setScrollBarsShown (true, false); addChildComponent (presetView);
    presets.onLoad = [this] (juce::ValueTree t) { loadPreset (t); };
    presets.onRemove = [this] (juce::ValueTree t) { ctx.model.undo.beginNewTransaction(); ctx.model.presets().removeChild (t, &ctx.model.undo); presets.layoutRows(); resized(); presets.repaint(); if (ctx.status) ctx.status ("preset removed (cmd Z brings it back)"); };
    library.onAdd = [this] (BlockType t) { canvas.dropBlock (t, {}, true); };
    for (auto* l : { &blocksTab, &inspectorTab, &presetsTab }) { l->asTab = true; addAndMakeVisible (l); }
    blocksTab.onClick = [this] { showPanel (Panel::blocks); };
    inspectorTab.onClick = [this] { if (canvas.selected) showPanel (Panel::inspector); else ctx.status ("select a block on the canvas to see its controls"); };
    for (auto* l : { &run, &add, &arrange, &timer, &rename, &keep, &remove }) addAndMakeVisible (l);
    run.onClick = [this] { if (canvas.session.isValid()) canvas.session.setProperty (ids::on, ! (bool) canvas.session[ids::on], nullptr); };
    run.setTooltip ("run the session: its sources are captured, its effects and outputs play, its recorders record");
    add.onClick = [this] { canvas.addMenu ({ 60.0f + (float) canvas.getWidth() * 0.3f, 60.0f }); };
    presetsTab.onClick = [this] { showPanel (Panel::presets); };
    arrange.onClick = [this] { if (canvas.session.isValid()) { ctx.model.undo.beginNewTransaction(); Model::arrange (canvas.session, &ctx.model.undo); canvas.repaint(); } };
    arrange.setTooltip ("the blocks in columns, along the wires");
    keep.onClick = [this] { savePreset(); };
    timer.onClick = [this] { timerDialog(); };
    rename.onClick = [this]
    {
        auto s = canvas.session; if (! s.isValid()) return;
        auto* w = new juce::AlertWindow ("rename the session", {}, juce::MessageBoxIconType::NoIcon);
        w->addTextEditor ("n", s[ids::name].toString()); w->addButton ("ok", 1, juce::KeyPress (juce::KeyPress::returnKey)); w->addButton ("cancel", 0);
        w->enterModalState (true, juce::ModalCallbackFunction::create ([w, s] (int r) mutable { if (r == 1 && w->getTextEditorContents ("n").trim().isNotEmpty()) s.setProperty (ids::name, w->getTextEditorContents ("n").trim(), nullptr); }), true);
    };
    remove.onClick = [this]
    {
        auto s = canvas.session; if (! s.isValid()) return;
        juce::AlertWindow::showOkCancelBox (juce::MessageBoxIconType::QuestionIcon, "remove \"" + s[ids::name].toString() + "\"?", "its blocks and wires go too (recordings stay where they are).", "remove", "keep", nullptr,
            juce::ModalCallbackFunction::create ([this, s] (int r) { if (r == 1) { s.getParent().removeChild (s, &ctx.model.undo); if (ctx.show) ctx.show (Sessions, 0); } }));
    };
    canvas.onSelect = [this] (juce::ValueTree b) { inspector.setSize (inspectorView.getWidth() - 10, 200); inspector.show (b); if (b.isValid()) showPanel (Panel::inspector); else if (panel == Panel::inspector) showPanel (Panel::blocks); };
    inspectorView.setScrollBarThickness (8); libraryView.setScrollBarThickness (8); presetView.setScrollBarThickness (8);
    showPanel (Panel::blocks);
    ctx.model.root.addListener (this);
}
void SessionPage::setSession (int id)
{
    canvas.session = Model::sessionById (ctx.model.root, id);
    canvas.selected = 0; canvas.selectedWire = { -1, -1 };
    inspector.show ({});
    repaint(); canvas.repaint();
}
void SessionPage::refresh() { if (canvas.session.isValid() && ! canvas.session.getParent().isValid()) setSession (0); repaint(); }
void SessionPage::tick() { run.setLit ((bool) canvas.session[ids::on]); run.setText ((bool) canvas.session[ids::on] ? "running" : "run"); if (run.getWidth() != run.wordWidth()) resized(); }
void SessionPage::paint (juce::Graphics& g)
{
    auto s = canvas.session;
    juce::String sub;
    const juce::String gap ("   ");
    if (s.isValid())
    {
        int nb = 0; for (auto c : s) if (c.hasType (ids::block)) ++nb;
        sub << nb << " blocks" << gap << ((bool) s[ids::on] ? "running" : "off");
        if ((bool) s[ids::on] && ctx.engine.running()) sub << gap << juce::String (ctx.engine.sampleRate() / 1000.0, 1) << " khz" << gap << "load " << juce::String (juce::roundToInt (ctx.engine.host().load() * 100)) << " %";
        if (s[ids::startAt].toString().isNotEmpty()) sub << gap << "starts at " << s[ids::startAt].toString();
        if ((double) s.getProperty (ids::stopAfter, 0.0) > 0) sub << gap << "stops after " << (int) (double) s[ids::stopAfter] << " min";
        if (ctx.engine.lastError().isNotEmpty() && (bool) s[ids::on]) sub << gap << ctx.engine.lastError();
    }
    // the canvas on the deepest field with the session's headline over it; beside it the panel (blocks, or the selected
    // block's controls) on the main field; hairlines between
    const int px = getWidth() - kPanel;
    paintHeader (g, s.isValid() ? s[ids::name].toString() : "sessions", s.isValid() ? sub : "make a session in the column on the left (new session)", px, s.isValid());
    hairlineH (g, 0.0f, (float) canvas.getY() - 1.0f, (float) px);
    g.setColour (col::grey); g.fillRect (px, 0, kPanel, getHeight());
    hairlineV (g, (float) px, 0.0f, (float) getHeight());
    hairlineH (g, (float) px, 47.0f, (float) kPanel);
}
void SessionPage::showPanel (Panel p)
{
    panel = p;
    libraryView.setVisible (p == Panel::blocks); inspectorView.setVisible (p == Panel::inspector); presetView.setVisible (p == Panel::presets);
    blocksTab.setLit (p == Panel::blocks); inspectorTab.setLit (p == Panel::inspector); presetsTab.setLit (p == Panel::presets);
    if (p == Panel::presets) presets.layoutRows();
    resized();
}
void SessionPage::resized()
{
    // the session's actions: a line of words under its headline
    int x = kPad - 9; for (auto* l : { &run, &add, &arrange, &timer, &rename, &keep }) { const int w = l->wordWidth(); l->setBounds (x, kTop, w, 24); x += w + 4; }
    const int px = getWidth() - kPanel, top = kTop + 32;
    remove.setBounds (px - kPad + 9 - remove.wordWidth(), kTop, remove.wordWidth(), 24);
    canvas.setBounds (0, top, px, getHeight() - top);
    blocksTab.setBounds (px + 12, 12, blocksTab.wordWidth(), 24); inspectorTab.setBounds (blocksTab.getRight() + 4, 12, inspectorTab.wordWidth(), 24); presetsTab.setBounds (inspectorTab.getRight() + 4, 12, presetsTab.wordWidth(), 24);
    const auto inner = juce::Rectangle<int> (px + 1, 48, kPanel - 1, getHeight() - 48);
    libraryView.setBounds (inner); inspectorView.setBounds (inner); presetView.setBounds (inner);
    presets.setSize (inner.getWidth() - 10, std::max (presets.heightNeeded(), inner.getHeight()));
    library.setSize (inner.getWidth() - 10, std::max (library.heightNeeded(), inner.getHeight()));
    inspector.setSize (inner.getWidth() - 10, std::max (inspector.contentHeight + 20, inner.getHeight()));
    inspector.resized();
}
void SessionPage::timerDialog()
{
    auto s = canvas.session; if (! s.isValid()) return;
    auto* w = new juce::AlertWindow ("timer", "start the session every day at a time (hh:mm, empty: never), and stop it after so many minutes (0: never)", juce::MessageBoxIconType::NoIcon);
    w->addTextEditor ("at", s[ids::startAt].toString(), "start at");
    w->addTextEditor ("for", juce::String ((int) (double) s.getProperty (ids::stopAfter, 0.0)), "stop after (minutes)");
    w->addButton ("ok", 1, juce::KeyPress (juce::KeyPress::returnKey)); w->addButton ("cancel", 0);
    w->enterModalState (true, juce::ModalCallbackFunction::create ([w, s] (int r) mutable
    {
        if (r != 1) return;
        auto at = w->getTextEditorContents ("at").trim();
        if (at.isNotEmpty()) { auto p = juce::StringArray::fromTokens (at, ":", ""); at = p.size() == 2 ? juce::String (juce::jlimit (0, 23, p[0].getIntValue())).paddedLeft ('0', 2) + ":" + juce::String (juce::jlimit (0, 59, p[1].getIntValue())).paddedLeft ('0', 2) : juce::String(); }
        s.setProperty (ids::startAt, at, nullptr);
        s.setProperty (ids::stopAfter, std::max (0, w->getTextEditorContents ("for").getIntValue()), nullptr);
    }), true);
}
void SessionPage::loadPreset (const juce::ValueTree& preset)
{
    auto& mdl = ctx.model;
    mdl.undo.beginNewTransaction();
    auto s = canvas.session;
    if (! s.isValid()) { s = mdl.addSession (preset[ids::name].toString()); if (ctx.show) ctx.show (Sessions, s[ids::id]); }
    auto p = preset.createCopy(); bool missing = false;
    juce::String virt; for (auto& d : CoreAudioHost::devices()) if (d.isOurs) { virt = d.uid; break; }
    for (auto b : p)
    {
        if (b[ids::device] == "@mic") b.setProperty (ids::device, CoreAudioHost::defaultInputUid(), nullptr);
        else if (b[ids::device] == "@virtual")
        {
            // without the virtual device: bypassed (silent), or it would play on the speakers, microphone and all
            b.setProperty (ids::device, virt, nullptr);
            if (virt.isEmpty()) { b.setProperty (ids::bypass, true, nullptr); missing = true; }
        }
    }
    const auto added = mdl.addFrom (s, p);
    if (! added.empty()) canvas.reveal (added.front());
    if (ctx.status) ctx.status (missing ? "no virtual device yet: make one on its page, choose it in the output and un-bypass it" : "added: " + preset[ids::name].toString() + " (cmd Z takes it back)");
    canvas.repaint();
}
void SessionPage::savePreset()
{
    auto s = canvas.session; if (! s.isValid()) return;
    auto* w = new juce::AlertWindow ("save the session as a preset", "its blocks, wires and settings, the plug-ins' too. a name you used before is replaced.", juce::MessageBoxIconType::NoIcon);
    w->addTextEditor ("n", s[ids::name].toString()); w->addButton ("save", 1, juce::KeyPress (juce::KeyPress::returnKey)); w->addButton ("cancel", 0, juce::KeyPress (juce::KeyPress::escapeKey));
    w->enterModalState (true, juce::ModalCallbackFunction::create ([this, w, s] (int r) mutable
    {
        const auto name = w->getTextEditorContents ("n").trim(); if (r != 1 || name.isEmpty()) return;
        ctx.engine.keepPluginStates();   // (plug-ins that are running: as they sound now)
        ctx.model.undo.beginNewTransaction();
        ctx.model.keepPreset (s, name);
        presets.layoutRows(); showPanel (Panel::presets);
        if (ctx.status) ctx.status ("preset saved: " + name);
    }), true);
}
// =====================================================================================================================
//  the block library
// =====================================================================================================================
namespace
{
const char* kGroups[] = { "sources", "effects", "outputs" };
constexpr int kFilterH = 30, kHeaderH = 30, kRowH = 58;   // (a row's height is also where a block is picked up: unchanged)
bool matches (BlockType t, const juce::String& f)
{
    if (f.isEmpty()) return true;
    const auto& i = typeInfo (t);
    for (auto w : juce::StringArray::fromTokens (f.toLowerCase(), " ", ""))
        if (! juce::String (i.name).containsIgnoreCase (w) && ! juce::String (i.blurb).containsIgnoreCase (w) && ! juce::String (i.id).containsIgnoreCase (w) && ! juce::String (i.group).containsIgnoreCase (w)) return false;
    return true;
}
}
BlockLibrary::BlockLibrary()
{
    filter.setTextToShowWhenEmpty ("filter", col::dim);
    filter.setFont (mono (13.0f));
    filter.setIndents (10, 7);
    filter.onTextChange = [this] { layoutRows(); if (auto* p = getParentComponent()) if (auto* sp = p->getParentComponent()) sp->resized(); repaint(); };
    filter.onEscapeKey = [this] { filter.clear(); filter.onTextChange(); };
    addAndMakeVisible (filter);
    layoutRows();
}
void BlockLibrary::layoutRows()
{
    rows.clear();
    int y = kFilterH + 16;
    const auto f = filter.getText().trim();
    for (auto* grp : kGroups)
    {
        std::vector<BlockType> ts;
        for (int i = 0; i < (int) BlockType::Count; ++i) { const auto t = (BlockType) i; if (juce::String (typeInfo (t).group) == grp && matches (t, f)) ts.push_back (t); }
        if (ts.empty()) continue;
        Row h; h.header = true; h.group = grp; h.y = y; h.h = kHeaderH; rows.push_back (h); y += kHeaderH;
        if (folded.count (grp) && f.isEmpty()) continue;
        for (auto t : ts) { Row r; r.group = grp; r.type = t; r.y = y; r.h = kRowH; rows.push_back (r); y += kRowH; }
    }
}
int BlockLibrary::heightNeeded() const { return rows.empty() ? kFilterH + 60 : rows.back().y + rows.back().h + 12; }
int BlockLibrary::rowAt (int y) const { for (int i = 0; i < (int) rows.size(); ++i) if (y >= rows[(size_t) i].y && y < rows[(size_t) i].y + rows[(size_t) i].h) return i; return -1; }
void BlockLibrary::resized() { filter.setBounds (12, 8, getWidth() - 16, kFilterH); }
void BlockLibrary::paintTile (juce::Graphics& g, juce::Rectangle<float> r, BlockType t)
{
    // a flat square with the block's code: a source filled with ink, an effect on the deepest field, an output empty
    // (a hairline round it): the same three kinds as the marks on the canvas
    const auto k = kindOf (t);
    if (k == Kind::source) { g.setColour (col::ink); g.fillRect (r); }
    else if (k == Kind::effect) { g.setColour (col::night); g.fillRect (r); }
    else { g.setColour (col::ink.withAlpha (0.55f)); g.drawRect (r, 1.0f); }
    juce::String code (typeInfo (t).id);
    if (code.length() > 4) code = code.substring (0, 3);
    g.setColour (k == Kind::source ? col::night : col::ink); g.setFont (monoMed (r.getHeight() * 0.3f));
    g.drawText (code.toUpperCase(), r, juce::Justification::centred, false);
}
void BlockLibrary::paint (juce::Graphics& g)
{
    for (int i = 0; i < (int) rows.size(); ++i)
    {
        const auto& r = rows[(size_t) i];
        if (r.header)
        {
            // a group: its name as a small label, a hairline over it, and whether it is folded (+ opens it)
            const bool fold = folded.count (r.group) && filter.getText().trim().isEmpty();
            if (i > 0) hairlineH (g, 0.0f, (float) r.y, (float) getWidth());
            label (g, r.group, { 14, r.y + 4, getWidth() - 60, r.h - 4 });
            g.setColour (i == hot ? col::ink : col::dimInk); g.setFont (mono (12.0f)); g.drawText (fold ? "+" : "-", getWidth() - 40, r.y + 4, 28, r.h - 4, juce::Justification::centredRight);
            continue;
        }
        if (i == hot || i == pressed) { g.setColour (col::ink.withAlpha (i == pressed ? 0.14f : 0.07f)); g.fillRect (0, r.y, getWidth(), r.h); }
        paintTile (g, juce::Rectangle<float> (14.0f, (float) r.y + 8.0f, 42.0f, 42.0f), r.type);
        const auto& info = typeInfo (r.type);
        g.setColour (col::ink); g.setFont (sans (14.0f, true)); g.drawText (info.name, 68, r.y + 7, getWidth() - 76, 18, juce::Justification::centredLeft, true);
        g.setColour (col::dimInk); g.setFont (sans (11.5f));
        g.drawFittedText (info.blurb, 68, r.y + 25, getWidth() - 76, 28, juce::Justification::topLeft, 2, 0.9f);
    }
    if (rows.empty()) { g.setColour (col::dimInk); g.setFont (sans (13.0f)); g.drawText ("no block matches \"" + filter.getText().trim() + "\"", 14, kFilterH + 20, getWidth() - 24, 20, juce::Justification::centredLeft); }
}
void BlockLibrary::mouseDown (const juce::MouseEvent& e)
{
    pressed = rowAt (e.y); dragStarted = false;
    if (pressed >= 0 && rows[(size_t) pressed].header)
    {
        const auto g = rows[(size_t) pressed].group;
        if (folded.count (g)) folded.erase (g); else folded.insert (g);
        pressed = -1; layoutRows();
        if (auto* p = getParentComponent()) if (auto* sp = p->getParentComponent()) sp->resized();
    }
    repaint();
}
void BlockLibrary::mouseDrag (const juce::MouseEvent& e)
{
    if (pressed < 0 || dragStarted || e.getDistanceFromDragStart() < 4) return;
    if (auto* dc = juce::DragAndDropContainer::findParentDragContainerFor (this))
    {
        dragStarted = true;
        const auto t = rows[(size_t) pressed].type;
        juce::Image img (juce::Image::ARGB, 176, 78, true);
        { juce::Graphics g (img); g.setColour (col::grey.withAlpha (0.92f)); g.fillRect (0, 0, 176, 78);
          kindMark (g, { 14.0f, 9.0f, 7.0f, 7.0f }, kindOf (t), col::ink.withAlpha (0.8f));
          g.setColour (col::dimInk); g.setFont (labelFont (9.5f)); g.drawText (typeInfo (t).id, 27, 6, 120, 13, juce::Justification::centredLeft);
          g.setColour (col::ink); g.setFont (sans (14.0f, true)); g.drawText (typeInfo (t).name, 14, 20, 150, 20, juce::Justification::centredLeft); }
        dc->startDragging (juce::String (kDragPrefix) + typeInfo (t).id, this, juce::ScaledImage (img), true, nullptr, &e.source);
    }
}
void BlockLibrary::mouseDoubleClick (const juce::MouseEvent& e)
{
    const int i = rowAt (e.y);
    if (i >= 0 && ! rows[(size_t) i].header && onAdd) onAdd (rows[(size_t) i].type);
}

// =====================================================================================================================
//  the presets
// =====================================================================================================================
PresetList::PresetList (Model& m) : model (m)
{
    setWantsKeyboardFocus (true);
    filter.setTextToShowWhenEmpty ("filter", col::dim); filter.setFont (mono (13.0f)); filter.setIndents (10, 7);
    filter.onTextChange = [this] { relayout(); };
    filter.onEscapeKey = [this] { filter.clear(); relayout(); };
    filter.onReturnKey = [this] { for (auto& r : rows) if (r.header.isEmpty()) { if (onLoad) onLoad (r.tree); break; } };
    addAndMakeVisible (filter);
    for (auto& p : factoryPresets()) { Row r; r.header = p.group; r.name = p.name; r.blurb = p.blurb; r.tree = presetTree (p); all.push_back (r); }
    layoutRows();
}
void PresetList::relayout() { layoutRows(); if (auto* vp = findParentComponentOfClass<juce::Viewport>()) if (auto* p = vp->getParentComponent()) p->resized(); repaint(); }
void PresetList::layoutRows()
{
    rows.clear(); chosen = hot = -1;
    const auto words = juce::StringArray::fromTokens (filter.getText().trim().toLowerCase(), " ", "");
    std::vector<Row> list;
    for (auto t : model.presets())
    {
        juce::StringArray bs; for (auto b : t) if (b.hasType (ids::block)) bs.add (b[ids::name].toString());
        Row r; r.header = "your own"; r.name = t[ids::name].toString(); r.blurb = bs.joinIntoString (", "); r.tree = t; r.own = true; list.push_back (r);
    }
    list.insert (list.end(), all.begin(), all.end());
    int y = kFilterH + 16; juce::String group;
    for (auto r : list)
    {
        const auto text = r.header + " " + r.name + " " + r.blurb; bool fits = true;
        for (auto& w : words) if (! text.containsIgnoreCase (w)) fits = false;
        if (! fits) continue;
        if (r.header != group) { group = r.header; Row h; h.header = group; h.y = y; h.h = kHeaderH; rows.push_back (h); y += kHeaderH; }
        if (folded.count (group) && words.isEmpty()) continue;
        r.header.clear(); r.y = y; r.h = 74; rows.push_back (r); y += r.h;
    }
}
int PresetList::heightNeeded() const { return rows.empty() ? kFilterH + 60 : rows.back().y + rows.back().h + 12; }
int PresetList::rowAt (int y) const { for (int i = 0; i < (int) rows.size(); ++i) if (y >= rows[(size_t) i].y && y < rows[(size_t) i].y + rows[(size_t) i].h) return i; return -1; }
void PresetList::resized() { filter.setBounds (12, 8, getWidth() - 16, kFilterH); }
void PresetList::paint (juce::Graphics& g)
{
    for (int i = 0; i < (int) rows.size(); ++i)
    {
        const auto& r = rows[(size_t) i];
        if (r.header.isNotEmpty())
        {
            if (i > 0) hairlineH (g, 0.0f, (float) r.y, (float) getWidth());
            label (g, r.header, { 14, r.y + 4, getWidth() - 60, r.h - 4 });
            g.setColour (i == hot ? col::ink : col::dimInk); g.setFont (mono (12.0f)); g.drawText (folded.count (r.header) && filter.isEmpty() ? "+" : "-", getWidth() - 40, r.y + 4, 28, r.h - 4, juce::Justification::centredRight);
            continue;
        }
        if (i == hot || i == chosen) { g.setColour (col::ink.withAlpha (i == chosen ? 0.14f : 0.07f)); g.fillRect (0, r.y, getWidth(), r.h); }
        // the session, small: its blocks by kind and its wires
        float x0 = 1.0e9f, y0 = 1.0e9f, x1 = -1.0e9f, y1 = -1.0e9f;
        for (auto b : r.tree) if (b.hasType (ids::block)) { x0 = std::min (x0, (float) b[ids::x]); y0 = std::min (y0, (float) b[ids::y]); x1 = std::max (x1, (float) b[ids::x] + BlockCanvas::kW); y1 = std::max (y1, (float) b[ids::y] + BlockCanvas::kH); }
        const juce::Rectangle<float> box (14.0f, (float) r.y + 12.0f, 92.0f, (float) r.h - 24.0f);
        const float k = std::min ({ box.getWidth() / std::max (1.0f, x1 - x0), box.getHeight() / std::max (1.0f, y1 - y0), 0.16f });
        const float oy = box.getY() + (box.getHeight() - (y1 - y0) * k) * 0.5f;
        auto rect = [&] (const juce::ValueTree& b) { return juce::Rectangle<float> (box.getX() + ((float) b[ids::x] - x0) * k, oy + ((float) b[ids::y] - y0) * k, std::max (3.0f, BlockCanvas::kW * k), std::max (3.0f, BlockCanvas::kH * k)); };
        g.setColour (col::ink.withAlpha (0.45f));
        for (auto w : r.tree) if (w.hasType (ids::wire))
        {
            auto a = Model::blockById (r.tree, w[ids::from]), b = Model::blockById (r.tree, w[ids::to]); if (! a.isValid() || ! b.isValid()) continue;
            const auto f = rect (a), t = rect (b); const float mx = (f.getRight() + t.getX()) * 0.5f;
            juce::Path p; p.startNewSubPath (f.getRight(), f.getCentreY()); p.lineTo (mx, f.getCentreY()); p.lineTo (mx, t.getCentreY()); p.lineTo (t.getX(), t.getCentreY());
            g.strokePath (p, juce::PathStrokeType (1.0f));
        }
        for (auto b : r.tree) if (b.hasType (ids::block))
        {
            const auto q = rect (b); const auto kind = kindOf (typeFromId (b[ids::type]));
            g.setColour (kind == Kind::source ? col::ink : col::night); g.fillRect (q);
            g.setColour (col::ink.withAlpha (0.7f)); g.drawRect (q, 1.0f);
        }
        const int tx = 120, tw = getWidth() - tx - 10;
        g.setColour (col::ink); g.setFont (sans (14.0f, true)); g.drawText (r.name, tx, r.y + 9, tw, 18, juce::Justification::centredLeft, true);
        g.setColour (col::dimInk); g.setFont (sans (11.5f)); g.drawFittedText (r.blurb, tx, r.y + 28, tw, 36, juce::Justification::topLeft, 2, 0.9f);
    }
    if (rows.empty()) { g.setColour (col::dimInk); g.setFont (sans (13.0f)); g.drawText ("no preset matches \"" + filter.getText().trim() + "\"", 14, kFilterH + 20, getWidth() - 24, 20, juce::Justification::centredLeft); }
}
void PresetList::mouseDown (const juce::MouseEvent& e)
{
    grabKeyboardFocus();
    const int i = rowAt (e.y);
    if (i >= 0 && rows[(size_t) i].header.isNotEmpty()) { const auto h = rows[(size_t) i].header; if (folded.count (h)) folded.erase (h); else folded.insert (h); relayout(); return; }
    chosen = i; repaint();
    if (i >= 0 && e.mods.isPopupMenu())
    {
        const auto r = rows[(size_t) i];
        juce::PopupMenu m; m.addItem (1, "add to the session"); if (r.own) m.addItem (2, "remove this preset");
        m.showMenuAsync (juce::PopupMenu::Options(), [this, r] (int k) { if (k == 1 && onLoad) onLoad (r.tree); if (k == 2 && onRemove) onRemove (r.tree); });
    }
}
void PresetList::mouseDoubleClick (const juce::MouseEvent& e) { const int i = rowAt (e.y); if (i >= 0 && rows[(size_t) i].header.isEmpty() && ! e.mods.isPopupMenu() && onLoad) onLoad (rows[(size_t) i].tree); }
bool PresetList::keyPressed (const juce::KeyPress& k)
{
    const int d = k.getKeyCode() == juce::KeyPress::downKey ? 1 : k.getKeyCode() == juce::KeyPress::upKey ? -1 : 0;
    if (d)
    {
        int i = chosen + d; while (i >= 0 && i < (int) rows.size() && rows[(size_t) i].header.isNotEmpty()) i += d;
        if (i >= 0 && i < (int) rows.size()) { chosen = i; if (auto* vp = findParentComponentOfClass<juce::Viewport>()) { const auto& r = rows[(size_t) i]; if (r.y < vp->getViewPositionY()) vp->setViewPosition (0, r.y); else if (r.y + r.h > vp->getViewPositionY() + vp->getHeight()) vp->setViewPosition (0, r.y + r.h - vp->getHeight()); } repaint(); }
        return true;
    }
    if (k == juce::KeyPress::returnKey && chosen >= 0) { if (onLoad) onLoad (rows[(size_t) chosen].tree); return true; }
    return false;
}

} // namespace um::ui
