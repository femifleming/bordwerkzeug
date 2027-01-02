#include "Pages.h"
#include "../engine/Correction.h"

namespace um::ui
{
// =====================================================================================================================
//  the system eq
// =====================================================================================================================
const std::vector<std::pair<juce::String, std::array<float, 10>>>& EqPage::presets()
{
    static const std::vector<std::pair<juce::String, std::array<float, 10>>> p {
        { "flat",          { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 } },
        { "bass boost",    { 6, 5, 4, 2, 0, 0, 0, 0, 0, 0 } },
        { "bass cut",      { -6, -5, -3, -1, 0, 0, 0, 0, 0, 0 } },
        { "treble boost",  { 0, 0, 0, 0, 0, 0, 1.5f, 3, 4.5f, 5 } },
        { "treble cut",    { 0, 0, 0, 0, 0, 0, -1.5f, -3, -4.5f, -6 } },
        { "vocal",         { -3, -2, -1, 1, 3, 3.5f, 3, 1, 0, -1 } },
        { "loudness",      { 6, 4, 0, -1, -2, -1, 0, 2, 4, 5 } },
        { "podcast",       { -6, -3, 0, 1, 2, 3, 3, 2, 0, -2 } },
        { "acoustic",      { 3, 3, 2, 1, 1, 1, 2, 3, 2, 1 } },
        { "electronic",    { 4.5f, 4, 1, 0, -2, 1, 0.5f, 1, 4, 5 } },
        { "rock",          { 5, 4, 3, 1, -1, -1, 1, 2.5f, 3.5f, 4.5f } },
        { "classical",     { 4.5f, 3.5f, 3, 2.5f, -1.5f, -1.5f, 0, 2, 3, 3.5f } },
        { "late night (quiet bass)", { -8, -6, -3, -1, 0, 1, 1, 0, -1, -2 } },
        { "laptop speakers", { 0, 0, 2, 3, 1, 0, 0, 1, 2, 1 } },
    };
    return p;
}

EqPage::EqPage (Ctx& c) : PageBase (c, SystemEq), onLink ("off"), savePreset ("save as a preset..."), presetLink ("presets"), flat ("flat"),
    importLink ("import a filter file..."), pasteLink ("paste filters..."), clearLink ("clear"), levels ()
{
    for (auto* l : { &onLink, &savePreset, &presetLink, &flat, &importLink, &pasteLink, &clearLink }) addAndMakeVisible (l);
    addAndMakeVisible (levels); levels.compact = true; addChildComponent (tableView); tableView.setScrollBarsShown (true, false);
    onLink.onClick = [this] { session.setProperty (ids::on, ! (bool) session[ids::on], nullptr); };
    flat.onClick = [this] { applyPreset (presets()[0].second); };
    presetLink.onClick = [this]
    {
        juce::PopupMenu m; int k = 1;
        for (auto& [n, g] : presets()) m.addItem (k++, n);
        auto user = ctx.model.eqSettings().getChildWithName ("presets");
        if (user.isValid() && user.getNumChildren() > 0) { m.addSeparator(); for (int i = 0; i < user.getNumChildren(); ++i) m.addItem (100 + i, user.getChild (i)[ids::name].toString()); }
        m.showMenuAsync (juce::PopupMenu::Options().withTargetComponent (&presetLink), [this, user] (int r)
        {
            if (r >= 1 && r <= (int) presets().size()) applyPreset (presets()[(size_t) r - 1].second);
            else if (r >= 100 && user.isValid())
            {
                // a saved preset is every stage as it was
                auto p = user.getChild (r - 100);
                for (auto st : p) if (auto b = stage (st[ids::role].toString().toRawUTF8()); b.isValid()) for (int i = 0; i < st.getNumProperties(); ++i) { auto nm = st.getPropertyName (i); if (nm != ids::role) b.setProperty (nm, st[nm], nullptr); }
                if (! p.getNumChildren()) stage ("graphic").setProperty (ids::bands, p[ids::bands], nullptr);
                build();
            }
        });
    };
    savePreset.onClick = [this]
    {
        auto* w = new juce::AlertWindow ("save the eq as a preset", "every stage is kept: graphic, parametric, correction, speakers", juce::MessageBoxIconType::NoIcon);
        w->addTextEditor ("n", "my speakers"); w->addButton ("save", 1, juce::KeyPress (juce::KeyPress::returnKey)); w->addButton ("cancel", 0);
        w->enterModalState (true, juce::ModalCallbackFunction::create ([this, w] (int r)
        {
            if (r != 1) return;
            auto es = ctx.model.eqSettings(); auto user = es.getChildWithName ("presets"); if (! user.isValid()) { user = juce::ValueTree ("presets"); es.appendChild (user, nullptr); }
            juce::ValueTree p ("preset"); p.setProperty (ids::name, w->getTextEditorContents ("n"), nullptr);
            for (auto role : { "graphic", "tone", "correction", "speakers" }) { auto b = stage (role); juce::ValueTree st ("stage"); st.setProperty (ids::role, role, nullptr);
                for (auto id : { ids::bands, ids::db, ids::bypass, ids::align, juce::Identifier ("count") }) if (b.hasProperty (id)) st.setProperty (id, b[id], nullptr); p.appendChild (st, nullptr); }
            user.appendChild (p, nullptr); ctx.status ("preset saved");
        }), true);
    };
    importLink.onClick = [this]
    {
        auto fc = std::make_shared<juce::FileChooser> ("filters from room eq wizard, equalizer apo or autoeq", juce::File::getSpecialLocation (juce::File::userDocumentsDirectory), "*.txt;*.cfg;*.csv");
        fc->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this, fc] (const juce::FileChooser& c) { if (c.getResult().existsAsFile()) importCorrection (c.getResult().loadFileAsString(), c.getResult().getFileName()); });
    };
    pasteLink.onClick = [this]
    {
        auto* w = new juce::AlertWindow ("paste filters", "lines like: Filter 1: ON PK Fc 63.5 Hz Gain -4.3 dB Q 2.5  (room eq wizard, equalizer apo, autoeq)", juce::MessageBoxIconType::NoIcon);
        w->addTextEditor ("t", juce::SystemClipboard::getTextFromClipboard()); w->getTextEditor ("t")->setMultiLine (true); w->getTextEditor ("t")->setSize (520, 220);
        w->addButton ("import", 1); w->addButton ("cancel", 0);
        w->enterModalState (true, juce::ModalCallbackFunction::create ([this, w] (int r) { if (r == 1) importCorrection (w->getTextEditorContents ("t"), "pasted text"); }), true);
    };
    clearLink.onClick = [this] { stage ("correction").setProperty (ids::bands, "", nullptr); stage ("correction").setProperty (ids::db, 0.0f, nullptr); build(); };
    build();
}
juce::ValueTree EqPage::stage (const char* role) { for (auto b : session) if (b.hasType (ids::block) && b[ids::role].toString() == role) return b; return {}; }
void EqPage::importCorrection (const juce::String& text, const juce::String& from)
{
    const auto c = parseCorrection (text);
    if (c.read == 0) { ctx.status ("no filters found in " + from); return; }
    auto b = stage ("correction");
    b.setProperty (ids::bands, Model::peqText (c.bands), nullptr); b.setProperty (ids::db, c.preamp, nullptr); b.setProperty (ids::bypass, false, nullptr);
    ctx.status (juce::String (c.read) + " filters read from " + from + (c.preamp != 0 ? ", preamp " + juce::String (c.preamp, 2) + " db" : juce::String()) + (c.skipped > 0 ? " (" + juce::String (c.skipped) + " lines not understood)" : juce::String()));
    build();
}
void EqPage::applyPreset (const std::array<float, 10>& g)
{
    // a 10-band preset onto 10 or 31 bands (in between: along the log of the frequency)
    auto b = stage ("graphic"); auto gains = Model::graphicBands (b); const auto& f = dsp::graphicCentres ((int) gains.size()); const auto& f10 = dsp::graphicCentres (10);
    for (size_t i = 0; i < gains.size(); ++i)
    {
        const double lf = std::log2 (f[i]);
        size_t k = 0; while (k + 1 < 10 && std::log2 (f10[k + 1]) < lf) ++k;
        const double a = std::log2 (f10[k]), bb = std::log2 (f10[std::min<size_t> (k + 1, 9)]);
        const double t = bb > a ? juce::jlimit (0.0, 1.0, (lf - a) / (bb - a)) : 0.0;
        gains[i] = (float) (g[k] + t * (g[std::min<size_t> (k + 1, 9)] - g[k]));
    }
    b.setProperty (ids::bands, Model::graphicText (gains), nullptr); b.setProperty (ids::bypass, false, nullptr);
    build();
}
void EqPage::build()
{
    session = ctx.engine.systemEqSession();
    auto vol = stage ("volume"), graphic = stage ("graphic"), tone = stage ("tone"), corr = stage ("correction"), spk = stage ("speakers"), lim = stage ("limiter"), out = stage ("output");
    auto es = ctx.model.eqSettings();
    currentMode = juce::jlimit (0, NumModes - 1, (int) es.getProperty (ids::mode, 1));
    juce::StringArray names, uids; deviceLists (true, names, uids, true);
    device = boundChoice (out, ids::device, "output", names, uids); device->labelW = 70; addAndMakeVisible (*device);
    volume = std::make_unique<PreciseSlider> ("volume", -80.0, 12.0, 0.0, 2, "db"); volume->set ((float) vol[ids::db], false);
    volume->onChange = [vol] (double v) mutable { vol.setProperty (ids::db, v, nullptr); }; addAndMakeVisible (*volume);
    balance = std::make_unique<PreciseSlider> ("balance", -100.0, 100.0, 0.0, 1, "%"); balance->set ((float) vol[ids::balance] * 100.0, false);
    balance->onChange = [vol] (double v) mutable { vol.setProperty (ids::balance, v / 100.0, nullptr); }; addAndMakeVisible (*balance);
    preamp = std::make_unique<PreciseSlider> ("preamp", -30.0, 12.0, 0.0, 2, "db"); preamp->set ((float) tone[ids::db], false);
    preamp->onChange = [tone] (double v) mutable { tone.setProperty (ids::db, v, nullptr); }; addAndMakeVisible (*preamp);
    mode = std::make_unique<ValueChoice> ("mode", juce::StringArray { "basic", "10-band", "31-band", "parametric", "room correction", "speakers" }, currentMode); mode->asTabs = true; addAndMakeVisible (*mode);
    mode->onChange = [this] (int i)
    {
        ctx.model.eqSettings().setProperty (ids::mode, i, nullptr);
        auto gr = stage ("graphic");
        if (i == Ten && Model::graphicCount (gr) != 10) { gr.setProperty ("count", 10, nullptr); gr.setProperty (ids::bands, "0 0 0 0 0 0 0 0 0 0", nullptr); }
        if (i == ThirtyOne && Model::graphicCount (gr) != 31) { auto old = Model::graphicBands (gr); gr.setProperty ("count", 31, nullptr); std::array<float, 10> a {}; for (size_t k = 0; k < 10 && k < old.size(); ++k) a[k] = old[k]; applyPreset (a); }
        if (i == Basic && Model::graphicCount (gr) != 10) { gr.setProperty ("count", 10, nullptr); gr.setProperty (ids::bands, "0 0 0 0 0 0 0 0 0 0", nullptr); }
        juce::MessageManager::callAsync ([sp = juce::Component::SafePointer<EqPage> (this)] { if (sp) sp->build(); });
    };
    const int ph = (bool) graphic[ids::linear] ? 1 : (bool) graphic[ids::exact] ? 0 : 2;
    phase = std::make_unique<ValueChoice> ("filters", juce::StringArray { "exact, minimum phase", "exact, linear phase (0.7 s delay)", "light (matched iir)" }, ph); phase->labelW = 56; addAndMakeVisible (*phase);
    phase->setTooltip ("exact: a long filter made from the ideal curve, right to the hundredth of a db at every frequency (minimum phase: no delay; linear phase: no phase shift at all, but 0.7 s late). light: matched biquads, close to the ideal (within 0.4 db up to 10 khz), the least cpu");
    phase->onChange = [this] (int i) { for (auto r : { "graphic", "tone", "correction" }) { stage (r).setProperty (ids::linear, i == 1, nullptr); stage (r).setProperty (ids::exact, i == 0, nullptr); } };
    scale = std::make_unique<ValueChoice> ("scale", juce::StringArray { juce::String (juce::CharPointer_UTF8 ("\xc2\xb1" "3 db")), juce::String (juce::CharPointer_UTF8 ("\xc2\xb1" "6 db")), juce::String (juce::CharPointer_UTF8 ("\xc2\xb1" "12 db")), juce::String (juce::CharPointer_UTF8 ("\xc2\xb1" "24 db")) }, (int) es.getProperty ("scale", 2)); scale->labelW = 46; addAndMakeVisible (*scale);
    scale->onChange = [this] (int i) { ctx.model.eqSettings().setProperty ("scale", i, nullptr); const float r = i == 0 ? 3.0f : i == 1 ? 6.0f : i == 2 ? 12.0f : 24.0f; if (plot) { plot->range = r; plot->repaint(); } if (faders) { faders->range = std::max (6.0f, r); faders->repaint(); } };
    protect = std::make_unique<ValueToggle> ("clip protection", ! (bool) lim[ids::bypass]); protect->onChange = [lim] (bool v) mutable { lim.setProperty (ids::bypass, ! v, nullptr); }; addAndMakeVisible (*protect);
    perDevice = std::make_unique<ValueToggle> ("per output device", (bool) es[ids::perDevice]); perDevice->onChange = [this] (bool v) { ctx.model.eqSettings().setProperty (ids::perDevice, v, nullptr); }; addAndMakeVisible (*perDevice);
    // the stage this mode edits, and its on / off
    juce::ValueTree edited = currentMode == Parametric ? tone : currentMode == Correction ? corr : currentMode == Speakers ? spk : graphic;
    stageOn = std::make_unique<ValueToggle> (juce::String ("this stage on: ") + (currentMode == Parametric ? "parametric" : currentMode == Correction ? "room correction" : currentMode == Speakers ? "speakers" : "graphic"), ! (bool) edited[ids::bypass]);
    stageOn->onChange = [edited] (bool v) mutable { edited.setProperty (ids::bypass, ! v, nullptr); }; addAndMakeVisible (*stageOn);
    // the response of every stage, the spectrum of what comes out
    plot = std::make_unique<ResponsePlot> (ctx.engine); addAndMakeVisible (*plot);
    plot->stages = { graphic, tone, corr }; plot->watch (spk[ids::id]);
    const int sc = (int) es.getProperty ("scale", 2); plot->range = sc == 0 ? 3.0f : sc == 1 ? 6.0f : sc == 2 ? 12.0f : 24.0f;
    plot->editable = currentMode == Parametric ? tone : currentMode == Correction ? corr : juce::ValueTree();
    plot->own = currentMode == Speakers ? juce::ValueTree() : edited;   // drawn bold; the sum of every stage thin
    if (auto* rt = ctx.engine.runtime (spk[ids::id])) rt->analysed = true;
    // the editor of the mode
    bass.reset(); mid.reset(); treble.reset(); faders.reset(); table.reset(); speakers.reset(); corrGain.reset(); tableView.setViewedComponent (nullptr, false); tableView.setVisible (false);
    if (currentMode == Basic)
    {
        // bass, mid and treble over the ten bands: 32-125 hz, 500 hz-1 khz and 4-16 khz in full, the bands between (250 hz,
        // 2 khz) half of each neighbour, so the three add up instead of overwriting one another. Their values are kept
        // (eq settings "basic"); a graphic set elsewhere reads back from its bands.
        static const float w[3][10] = { { 1, 1, 1, 0.5f, 0, 0, 0, 0, 0, 0 }, { 0, 0, 0, 0.5f, 1, 1, 0.5f, 0, 0, 0 }, { 0, 0, 0, 0, 0, 0, 0.5f, 1, 1, 1 } };
        auto g = Model::graphicBands (graphic);
        auto kept = juce::StringArray::fromTokens (es.getProperty ("basic").toString(), " ", "");
        float now[3] = { g[1], 0.5f * (g[4] + g[5]), g[8] };
        if (kept.size() == 3)
        {
            float k[3] = { kept[0].getFloatValue(), kept[1].getFloatValue(), kept[2].getFloatValue() }; bool same = true;
            for (int i = 0; i < 10; ++i) same = same && std::abs (w[0][i] * k[0] + w[1][i] * k[1] + w[2][i] * k[2] - g[(size_t) i]) < 0.02f;
            if (same) for (int j = 0; j < 3; ++j) now[j] = k[j];
        }
        auto three = [this, graphic, es] (int which, const juce::String& label, float v) mutable
        {
            auto s = std::make_unique<PreciseSlider> (label, -12.0, 12.0, 0.0, 2, "db"); s->set (v, false);
            s->onChange = [this, graphic, es, which] (double) mutable
            {
                const float b3[3] = { bass ? (float) bass->get() : 0.0f, mid ? (float) mid->get() : 0.0f, treble ? (float) treble->get() : 0.0f };
                std::vector<float> gg (10, 0.0f); for (int i = 0; i < 10; ++i) gg[(size_t) i] = w[0][i] * b3[0] + w[1][i] * b3[1] + w[2][i] * b3[2];
                es.setProperty ("basic", juce::String (b3[0], 2) + " " + juce::String (b3[1], 2) + " " + juce::String (b3[2], 2), nullptr);
                graphic.setProperty (ids::bands, Model::graphicText (gg), nullptr); juce::ignoreUnused (which);
                if (plot) plot->repaint();
            };
            addAndMakeVisible (*s); return s;
        };
        bass = three (0, "bass", now[0]); mid = three (1, "mid", now[1]); treble = three (2, "treble", now[2]);
    }
    else if (currentMode == Ten || currentMode == ThirtyOne) { faders = std::make_unique<FaderBank> (graphic); faders->range = std::max (6.0f, plot->range); faders->onEdit = [this] { if (plot) plot->repaint(); }; addAndMakeVisible (*faders); }
    else if (currentMode == Parametric || currentMode == Correction)
    {
        auto b = currentMode == Parametric ? tone : corr;
        table = std::make_unique<BandTable> (b); table->onEdit = [this] { if (plot) plot->repaint(); };
        plot->onEdit = [this] { if (table) table->sync(); };
        plot->onSelect = [this] (int i) { if (table) { table->highlighted = i; table->repaint(); } };
        table->onSelect = [this] (int i) { if (plot) plot->setSelected (i); };
        tableView.setViewedComponent (table.get(), false); tableView.setVisible (true);
        if (currentMode == Correction) { corrGain = std::make_unique<PreciseSlider> ("correction gain", -30.0, 12.0, 0.0, 2, "db"); corrGain->set ((float) corr[ids::db], false); corrGain->onChange = [corr] (double v) mutable { corr.setProperty (ids::db, v, nullptr); }; addAndMakeVisible (*corrGain); }
    }
    else if (currentMode == Speakers) { speakers = std::make_unique<SpeakerTable> (spk, 2, ctx.engine.sampleRate() > 0 ? ctx.engine.sampleRate() : 48000.0); addAndMakeVisible (*speakers); }
    for (auto* l : { &importLink, &pasteLink, &clearLink }) l->setVisible (currentMode == Correction);
    levels.src = { &ctx.engine, (int) out[ids::id] };
    resized(); repaint();
}
void EqPage::tick()
{
    onLink.setText ((bool) session[ids::on] ? "on" : "off"); onLink.setLit ((bool) session[ids::on]);
    if (auto* rt = ctx.engine.runtime (stage ("speakers")[ids::id])) rt->analysed = isShowing();
    if (plot) plot->tick();
    levels.tick();
    // per output device: when the output changes, its eq comes back (every stage)
    auto es = ctx.model.eqSettings();
    const auto outUid = stage ("output")[ids::device].toString().isEmpty() ? CoreAudioHost::defaultOutputUid() : stage ("output")[ids::device].toString();
    if ((bool) es[ids::perDevice] && outUid.isNotEmpty())
    {
        auto store = es.getChildWithName ("devices"); if (! store.isValid()) { store = juce::ValueTree ("devices"); es.appendChild (store, nullptr); }
        auto entry = store.getChildWithProperty (ids::device, outUid);
        const juce::Identifier keep[] = { ids::bands, ids::db, ids::bypass, ids::align, juce::Identifier ("count") };
        if (outUid != lastOutput && lastOutput.isNotEmpty() && entry.isValid())
        {
            for (auto st : entry) if (auto b = stage (st[ids::role].toString().toRawUTF8()); b.isValid()) for (auto& k : keep) if (st.hasProperty (k)) b.setProperty (k, st[k], nullptr);
            ctx.status ("the eq for this output"); build();
        }
        if (! entry.isValid()) { entry = juce::ValueTree ("dev"); entry.setProperty (ids::device, outUid, nullptr); store.appendChild (entry, nullptr); }
        entry.removeAllChildren (nullptr);
        for (auto role : { "graphic", "tone", "correction", "speakers" }) { auto b = stage (role); juce::ValueTree st ("stage"); st.setProperty (ids::role, role, nullptr); for (auto& k : keep) if (b.hasProperty (k)) st.setProperty (k, b[k], nullptr); entry.appendChild (st, nullptr); }
    }
    lastOutput = outUid;
    repaint (0, 0, getWidth(), kTop);
}
void EqPage::paint (juce::Graphics& g)
{
    juce::String sub = "everything " + os::machine() + " plays: captured, " + juce::String (os::kCanMuteSources ? "the original muted" : "(windows plays the original too: set windows' output to a virtual cable or a device you don't listen to)") + ", through these stages in 64-bit (matched filters, exact to 20 khz), to the speakers";
    auto src = stage ("source");
    if ((bool) session[ids::on]) if (auto* rt = ctx.engine.runtime (src[ids::id])) if (rt->status.isNotEmpty()) sub = rt->status;
    if ((bool) stage ("graphic")[ids::exact] && ! (bool) stage ("graphic")[ids::linear]) sub = juce::String (juce::CharPointer_UTF8 ("exact eq (minimum phase): the ideal curve to a hundredth of a db at every frequency, no delay  ·  ")) + sub.upToFirstOccurrenceOf (":", false, false);
    if ((bool) stage ("graphic")[ids::linear]) { int lat = 0; for (auto r : { "graphic", "tone", "correction" }) if (auto* rt = ctx.engine.runtime (stage (r)[ids::id])) lat = std::max (lat, rt->linearLatency); sub = "linear phase: " + juce::String (lat / std::max (1.0, ctx.engine.sampleRate()) * 1000.0, 0) + juce::String (juce::CharPointer_UTF8 (" ms of delay (exact magnitude, no phase shift)  ·  ")) + sub.upToFirstOccurrenceOf (":", false, false); }
    if ((bool) session[ids::on] && CoreAudioHost::capturePermission() == CoreAudioHost::Permission::Denied) sub = "umleitung may not capture " + os::machines() + " sound yet: allow it in system settings > privacy & security > screen & system audio recording";
    paintHeader (g, "system eq", sub);
    hairlineH (g, 0.0f, (float) kTop + 102.0f, (float) getWidth());
}
void EqPage::resized()
{
    const int y = kTop, w = getWidth();
    // the switch and where it plays; the presets; the two safeguards
    int x = kPad - 9;
    onLink.setBounds (x, y, 44, 24); x += 52;
    const int words = presetLink.wordWidth() + flat.wordWidth() + savePreset.wordWidth() + 8;
    const int devW = juce::jlimit (220, 340, w - 2 * kPad - 43 - 12 - words - 16 - 190 - 8 - 170);
    if (device) device->setBounds (x, y, devW, 24);
    x += devW + 12;
    for (auto* l : { &presetLink, &flat, &savePreset }) { l->setBounds (x, y, l->wordWidth(), 24); x += l->wordWidth() + 4; }
    x += 12;
    if (perDevice) perDevice->setBounds (x, y, 190, 24);
    if (protect) protect->setBounds (x + 198, y, 170, 24);
    const int third = (w - 2 * kPad - 2 * 24) / 3;
    if (volume) volume->setBounds (kPad, y + 34, third, 26);
    if (balance) balance->setBounds (kPad + third + 24, y + 34, third, 26);
    if (preamp) preamp->setBounds (kPad + 2 * (third + 24), y + 34, third, 26);
    if (mode) mode->setBounds (kPad, y + 70, 566, 24);
    if (phase) phase->setBounds (kPad + 586, y + 70, 330, 24);
    if (scale) scale->setBounds (kPad + 936, y + 70, juce::jlimit (130, 200, w - 2 * kPad - 936), 24);
    auto area = juce::Rectangle<int> (kPad, y + 112, w - 2 * kPad - 96, getHeight() - (y + 112) - 16);
    levels.setBounds (w - kPad - 84, y + 112, 84, area.getHeight());
    if (stageOn) stageOn->setBounds (area.getX() - 6, area.getY(), 306, 24);
    x = area.getX() + 312;
    for (auto* l : { &importLink, &pasteLink, &clearLink }) { l->setBounds (x, area.getY(), l->wordWidth(), 24); x += l->wordWidth() + 4; }
    if (corrGain) corrGain->setBounds (x + 12, area.getY(), std::min (420, area.getRight() - x - 12), 24);
    area.removeFromTop (32);
    const bool tall = currentMode == Parametric || currentMode == Correction || currentMode == Speakers || currentMode == Basic;
    auto top = area.removeFromTop (tall ? area.getHeight() * 55 / 100 : area.getHeight() * 45 / 100);
    if (plot) plot->setBounds (top);
    area.removeFromTop (10);
    if (faders) faders->setBounds (area);
    if (bass) { const int bw = std::min (620, area.getWidth()); bass->setBounds (area.getX(), area.getY() + 10, bw, 26); mid->setBounds (area.getX(), area.getY() + 50, bw, 26); treble->setBounds (area.getX(), area.getY() + 90, bw, 26); }
    if (table) { tableView.setBounds (area); table->setSize (std::max (720, area.getWidth() - 12), table->getHeight()); }
    if (speakers) { speakers->setBounds (area.withHeight (std::min (area.getHeight(), speakers->heightNeeded() + 10))); }
}

// =====================================================================================================================
//  virtual devices
// =====================================================================================================================
namespace
{
// installing or removing the driver restarts coreaudiod; the HAL then sends its device notices to the main queue,
// so the job must not run on the message thread (it froze there: the main thread waited on the HAL, the HAL on it)
std::atomic<bool> driverBusy { false };
void driverJob (std::function<bool (juce::String&)> job, std::function<void (bool, juce::String)> done)
{
    if (driverBusy.exchange (true)) return;
    juce::Thread::launch ([job, done]
    {
        juce::String e; const bool ok = job (e);
        juce::MessageManager::callAsync ([done, ok, e] { driverBusy = false; done (ok, e); });
    });
}

// the board of devices: where its rows begin, how tall one is, how wide the board (the same for drawing and clicking)
constexpr int kDevTop = PageBase::kTop + 62, kDevRow = 34, kDevW = 500;
// the boards of recordings and plug-ins
constexpr int kRecTop = PageBase::kTop + 62, kRecRow = 32, kRecWave = 200;
constexpr int kPlugTop = PageBase::kTop + 62, kPlugRow = 28;
}
DevicesPage::DevicesPage (Ctx& c) : PageBase (c, Devices), install ("install the driver"), addDev ("+ device"), removeDev ("remove"), editRouting ("its routing..."), applyLink ("apply")
{
    for (auto* l : { &install, &addDev, &removeDev, &editRouting, &applyLink }) addAndMakeVisible (l);
    name = std::make_unique<juce::TextEditor>(); name->setFont (mono (14.0f)); name->setIndents (8, 6);
    addAndMakeVisible (*name);
    channels = std::make_unique<ValueSlider> ("channels", juce::NormalisableRange<float> (1, 256, 1), 2, 2); channels->textFromValue = [] (float v) { return juce::String ((int) v) + " in / out"; }; channels->setLabelWidth (80); addAndMakeVisible (*channels);
    hidden = std::make_unique<ValueToggle> ("hidden from other apps (only umleitung uses it)", false); addAndMakeVisible (*hidden);
    install.onClick = [this]
    {
        if (! os::kDriverNeedsInstall)
        {
            // windows: a third-party virtual cable is the virtual device (umleitung has no kernel driver of its own)
            if (os::kWindows) juce::URL ("https://vb-audio.com/Cable/").launchInDefaultBrowser();
            return;
        }
        juce::AlertWindow::showOkCancelBox (juce::MessageBoxIconType::QuestionIcon, installed ? "update the driver?" : "install the driver?",
            "umleitung's virtual devices need its audio driver in /library/audio/plug-ins/hal. the mac asks for an administrator password, and every app's sound stops for a moment while the audio system restarts.",
            installed ? "update" : "install", "not now", nullptr,
            juce::ModalCallbackFunction::create ([this] (int r)
            {
                if (r != 1) return;
                message = "installing: the password box, then the audio system restarts..."; repaint();
                driverJob ([] (juce::String& e) { return DriverControl::install (e); },
                           [sp = juce::Component::SafePointer<DevicesPage> (this)] (bool ok, juce::String e)
                           { if (sp) { sp->message = ok ? juce::String ("the driver is installed") : e; sp->reload(); } });
            }));
    };
    addDev.onClick = [this] { VirtualDevice d; d.name = "umleitung " + juce::String ((int) devs.size() + 1); d.channels = 2; devs.push_back (d); sel = (int) devs.size() - 1; apply(); };
    removeDev.onClick = [this] { if (sel >= 0 && sel < (int) devs.size()) { devs.erase (devs.begin() + sel); sel = -1; apply(); } };
    applyLink.onClick = [this]
    {
        if (sel < 0 || sel >= (int) devs.size()) return;
        devs[(size_t) sel].name = name->getText().trim().isEmpty() ? devs[(size_t) sel].name : name->getText().trim();
        devs[(size_t) sel].channels = (int) channels->getValue(); devs[(size_t) sel].hidden = hidden->isOn();
        apply();
    };
    editRouting.onClick = [this]
    {
        if (sel < 0 || sel >= (int) devs.size()) return;
        auto s = routingSession (devs[(size_t) sel], true);
        if (ctx.show) ctx.show (Sessions, s[ids::id]);
    };
    reload();
}
void DevicesPage::reload()
{
    installed = DriverControl::installed(); version = DriverControl::installedVersion();
    devs = installed ? DriverControl::devices() : std::vector<VirtualDevice>();
    if (sel >= (int) devs.size()) sel = (int) devs.size() - 1;
    if (sel >= 0) { name->setText (devs[(size_t) sel].name, false); channels->setValue ((float) devs[(size_t) sel].channels, juce::dontSendNotification); hidden->setOn (devs[(size_t) sel].hidden, juce::dontSendNotification); }
    install.setText (installed ? "update the driver" : "install the driver");
    if (! os::kDriverNeedsInstall) { install.setText ("get a virtual cable..."); install.setVisible (! os::kOwnVirtualDevices); }
    if (os::kWindows)
    {
        // the virtual cables windows has (they are ordinary devices to umleitung)
        juce::StringArray cables;
        for (auto& d : CoreAudioHost::devices()) if (d.transport == "virtual" && d.outChannels > 0) cables.add (d.name);
        message = cables.isEmpty() ? juce::String ("no virtual cable found") : "virtual cables: " + cables.joinIntoString (", ");
    }
    for (auto* c : std::initializer_list<juce::Component*> { &addDev, &removeDev, &editRouting, &applyLink, name.get(), channels.get(), hidden.get() }) c->setVisible (installed);
    for (auto* c : std::initializer_list<juce::Component*> { &removeDev, &editRouting, &applyLink, name.get(), channels.get(), hidden.get() }) c->setVisible (installed && sel >= 0);
    resized(); repaint();
}
void DevicesPage::apply()
{
    juce::String err;
    if (! DriverControl::setDevices (devs, err)) message = err; else message = "devices set";
    // the devices appear a moment later
    juce::Timer::callAfterDelay (600, [sp = juce::Component::SafePointer<DevicesPage> (this)] { if (sp) sp->reload(); });
}
juce::ValueTree DevicesPage::routingSession (const VirtualDevice& d, bool make)
{
    for (auto s : ctx.model.root) if (s.hasType (ids::session) && s[ids::kind].toString() == "device" && s[ids::device].toString() == d.uid) return s;
    if (! make) return {};
    auto s = ctx.model.addSession ("into " + d.name);
    s.setProperty (ids::kind, "device", nullptr); s.setProperty (ids::device, d.uid, nullptr);
    auto app = ctx.model.addBlock (s, BlockType::App, 20, 40);
    auto mx = ctx.model.addBlock (s, BlockType::Matrix, 240, 40); mx.setProperty (ids::outs, d.channels, nullptr);
    auto out = ctx.model.addBlock (s, BlockType::Output, 460, 40); out.setProperty (ids::device, d.uid, nullptr); out.setProperty (ids::name, d.name, nullptr);
    ctx.model.connect (s, app[ids::id], mx[ids::id]); ctx.model.connect (s, mx[ids::id], out[ids::id]);
    return s;
}
void DevicesPage::tick() { if (++tickCount % 60 == 0 && ! installed) reload(); }
void DevicesPage::mouseDown (const juce::MouseEvent& e)
{
    const int i = (e.y - kDevTop) / kDevRow;
    if (e.x < kPad + kDevW && e.y > kDevTop && i >= 0 && i < (int) devs.size()) { sel = i; reload(); }
}
void DevicesPage::paint (juce::Graphics& g)
{
    paintHeader (g, "virtual devices", installed ? "devices other apps can choose: what umleitung plays into one comes out of it as a microphone, and what an app plays into one, umleitung can take (" + juce::String (os::kMac ? "driver " : "") + version + ")"
                                     : os::kWindows ? "a virtual device on windows is a kernel driver, and umleitung has none: a virtual cable (vb-cable, voicemeeter) does the job, an output and an input it routes like any device"
                                     : os::kLinux ? "umleitung makes its virtual devices in pipewire, and pipewire isn't running (or can't be reached)"
                                                 : "umleitung's virtual devices need its driver (one install, with your password). everything else works without it");
    if (message.isNotEmpty()) { g.setColour (col::dimInk); g.setFont (mono (11.0f)); g.drawText (message, kPad, getHeight() - 26, getWidth() - 2 * kPad, 16, juce::Justification::centredLeft); }
    if (! installed) return;
    // the board: a row a device, big, in the monospace; the selected one on the deepest field with the orange bar
    label (g, "name", { kPad + 14, kDevTop - 20, 200, 14 }); label (g, "channels", { kPad + 300, kDevTop - 20, 80, 14 }); label (g, "routing", { kPad + 390, kDevTop - 20, 80, 14 });
    hairlineH (g, (float) kPad, (float) kDevTop - 2.0f, (float) kDevW);
    for (int i = 0; i < (int) devs.size(); ++i)
    {
        const auto r = juce::Rectangle<int> (kPad, kDevTop + i * kDevRow, kDevW, kDevRow - 1);
        if (i == sel) { g.setColour (col::night); g.fillRect (r); g.setColour (col::orange); g.fillRect (r.withWidth (3)); }
        g.setColour (col::ink); g.setFont (mono (17.0f));
        g.drawText (devs[(size_t) i].name, r.getX() + 14, r.getY(), 280, r.getHeight(), juce::Justification::centredLeft, true);
        g.drawText (juce::String (devs[(size_t) i].channels), r.getX() + 300, r.getY(), 80, r.getHeight(), juce::Justification::centredLeft);
        auto s = const_cast<DevicesPage*> (this)->routingSession (devs[(size_t) i], false);
        const bool running = s.isValid() && (bool) s[ids::on];
        g.setColour (running ? col::ink : col::dim);
        g.drawText (s.isValid() ? (running ? "running" : "off") : "-", r.getX() + 390, r.getY(), 100, r.getHeight(), juce::Justification::centredLeft);
        if (devs[(size_t) i].hidden) { g.setColour (col::dimInk); g.setFont (labelFont()); g.drawText ("hidden", r.getX() + 230, r.getY(), 60, r.getHeight(), juce::Justification::centredRight); }
        hairlineH (g, (float) r.getX(), (float) r.getBottom(), (float) r.getWidth());
    }
    if (devs.empty()) { g.setColour (col::dimInk); g.setFont (sans (13.0f)); g.drawText ("no virtual devices: + device", kPad + 14, kDevTop + 6, 400, 20, juce::Justification::centredLeft); }
    if (sel >= 0)
    {
        const int x = kPad + kDevW + 40;
        label (g, "the selected device", { x, kDevTop - 20, 300, 14 });
        hairlineH (g, (float) x, (float) kDevTop - 2.0f, (float) std::min (480, getWidth() - x - kPad));
    }
}
void DevicesPage::resized()
{
    install.setBounds (kPad - 9, kTop, install.wordWidth(), 24); addDev.setBounds (install.getRight() + 4, kTop, addDev.wordWidth(), 24);
    const int x = kPad + kDevW + 40, w = std::min (480, getWidth() - x - kPad);
    name->setBounds (x, kDevTop + 6, w, 28); channels->setBounds (x, kDevTop + 42, w, 26); hidden->setBounds (x, kDevTop + 72, w, 26);
    int lx = x - 9; for (auto* l : { &applyLink, &editRouting, &removeDev }) { l->setBounds (lx, kDevTop + 108, l->wordWidth(), 24); lx += l->wordWidth() + 4; }
}

// =====================================================================================================================
//  meters
// =====================================================================================================================
MetersPage::MetersPage (Ctx& c) : PageBase (c, Meters), choose ("look at..."), bridge (), vuL (0), vuR (1), loud (), spectrum (), gram (), gonio (), scope ()
{
    vuL.label = "left"; vuR.label = "right";
    for (auto* x : std::initializer_list<juce::Component*> { &choose, &bridge, &vuL, &vuR, &loud, &spectrum, &gram, &gonio, &scope }) addAndMakeVisible (x);
    spectrum.onFrame = [this] (const std::vector<float>& m) { gram.sampleRate = spectrum.sampleRate();
        const auto st = ctx.model.settings();
        gram.floorDb = juce::jlimit (-140.0f, -20.0f, (float) st.getProperty ("gramfloor", -100)); gram.linear = st["gramscale"].toString() == "linear"; gram.speed = juce::jlimit (1, 8, (int) st.getProperty ("gramspeed", 2));
        gram.push (m); };
    choose.onClick = [this]
    {
        juce::PopupMenu m; std::vector<int> idsList;
        for (auto s : ctx.model.root)
        {
            if (! s.hasType (ids::session)) continue;
            juce::PopupMenu sub;
            for (auto b : s) if (b.hasType (ids::block)) { idsList.push_back (b[ids::id]); sub.addItem ((int) idsList.size(), b[ids::name].toString() + "  (" + typeInfo (typeFromId (b[ids::type])).name + ")", true, (int) b[ids::id] == watched()); }
            m.addSubMenu (s[ids::name].toString() + ((bool) s[ids::on] ? "" : "  (off)"), sub);
        }
        m.showMenuAsync (juce::PopupMenu::Options().withTargetComponent (&choose), [this, idsList] (int r) { if (r > 0) watch (idsList[(size_t) r - 1]); });
    };
}
void MetersPage::watch (int id)
{
    if (auto* old = ctx.engine.runtime (watched())) if (old->type != BlockType::Meter) old->analysed = false;
    for (auto* w : { &bridge.src, &vuL.src, &vuR.src, &loud.src, &spectrum.src, &gonio.src, &scope.src }) *w = { &ctx.engine, id };
    if (auto* rt = ctx.engine.runtime (id)) { rt->analysed = true; rt->loudness.reset(); }
    repaint();
}
void MetersPage::visibilityChanged() { if (auto* rt = ctx.engine.runtime (watched())) rt->analysed = isVisible() || rt->type == BlockType::Meter; }
void MetersPage::tick()
{
    if (auto* rt = ctx.engine.runtime (watched())) rt->analysed = true;   // (a rebuilt plan makes a new runtime)
    bridge.tick(); vuL.tick(); vuR.tick(); loud.tick(); spectrum.tick(); gonio.tick(); scope.tick();
    repaint (0, 0, getWidth(), kTop);
}
void MetersPage::paint (juce::Graphics& g)
{
    juce::String what = "choose a block to look at (any block of a session that is running)";
    for (auto s : ctx.model.root) if (auto b = Model::blockById (s, watched()); b.isValid()) what = s[ids::name].toString() + "  >  " + b[ids::name].toString() + ((bool) s[ids::on] ? "" : "  (the session is off)");
    paintHeader (g, "meters", what, -1, what.contains ("  >  "));
    hairlineH (g, 0.0f, (float) kTop + 30.0f, (float) getWidth());
}
void MetersPage::resized()
{
    choose.setBounds (kPad - 9, kTop, choose.wordWidth(), 24);
    auto r = getLocalBounds().withTrimmedTop (kTop + 44).reduced (kPad, 0).withTrimmedBottom (16);
    auto left = r.removeFromLeft (std::max (260, r.getWidth() / 4)); r.removeFromLeft (16);
    bridge.setBounds (left.removeFromTop (left.getHeight() / 2)); left.removeFromTop (12);
    auto vus = left.removeFromTop (left.getHeight() / 2); vuL.setBounds (vus.removeFromLeft (vus.getWidth() / 2).reduced (2)); vuR.setBounds (vus.reduced (2));
    left.removeFromTop (8); loud.setBounds (left);
    auto top = r.removeFromTop (r.getHeight() * 55 / 100);
    spectrum.setBounds (top.removeFromTop (top.getHeight() * 58 / 100)); top.removeFromTop (6); gram.setBounds (top);
    r.removeFromTop (12);
    gonio.setBounds (r.removeFromLeft (r.getHeight() + 20)); r.removeFromLeft (16); scope.setBounds (r);
}

// =====================================================================================================================
//  recordings
// =====================================================================================================================
RecordingsPage::RecordingsPage (Ctx& c) : PageBase (c, Recordings), reveal (os::showInFiles()), open ("open"), trash ("move to the bin"), rescan ("look again")
{
    formats.registerBasicFormats(); thumb.addChangeListener (this);
    for (auto* l : { &reveal, &open, &trash, &rescan }) addAndMakeVisible (l);
    rescan.onClick = [this] { scan(); };
    reveal.onClick = [this] { if (sel >= 0 && sel < (int) items.size()) items[(size_t) sel].file.revealToUser(); };
    open.onClick = [this] { if (sel >= 0 && sel < (int) items.size()) items[(size_t) sel].file.startAsProcess(); };
    trash.onClick = [this] { if (sel >= 0 && sel < (int) items.size()) { items[(size_t) sel].file.moveToTrash(); thumb.clear(); sel = -1; scan(); } };
}
void RecordingsPage::scan()
{
    std::set<juce::String> folders { juce::File::getSpecialLocation (juce::File::userMusicDirectory).getChildFile ("umleitung").getFullPathName() };
    std::function<void (const juce::ValueTree&)> walk = [&] (const juce::ValueTree& t) { if (t.hasType (ids::block) && typeFromId (t[ids::type]) == BlockType::Recorder) folders.insert (Engine::recordingFolder (t).getFullPathName()); for (auto c : t) walk (c); };
    walk (ctx.model.root);
    items.clear();
    for (auto& f : folders)
        for (auto& file : juce::File (f).findChildFiles (juce::File::findFiles, false, "*.wav;*.aiff;*.aif;*.flac"))
        {
            Item it; it.file = file; it.when = file.getLastModificationTime();
            if (std::unique_ptr<juce::AudioFormatReader> r { formats.createReaderFor (file) }) { it.rate = r->sampleRate; it.channels = (int) r->numChannels; it.bits = (int) r->bitsPerSample; it.seconds = r->sampleRate > 0 ? (double) r->lengthInSamples / r->sampleRate : 0; }
            items.push_back (it);
        }
    std::sort (items.begin(), items.end(), [] (auto& a, auto& b) { return a.when > b.when; });
    repaint();
}
void RecordingsPage::mouseDown (const juce::MouseEvent& e)
{
    const int i = (e.y - kRecTop + scroll) / kRecRow;
    if (e.y > kRecTop && e.y < getHeight() - kRecWave && i >= 0 && i < (int) items.size())
    {
        sel = i; thumb.setSource (new juce::FileInputSource (items[(size_t) i].file));
        if (e.getNumberOfClicks() > 1) items[(size_t) i].file.startAsProcess();
        repaint();
    }
}
void RecordingsPage::paint (juce::Graphics& g)
{
    paintHeader (g, "recordings", juce::String (items.size()) + juce::String (juce::CharPointer_UTF8 (" files in the recorders' folders  \xc2\xb7  double-click: open")));
    // the board: a row a file, big, in the monospace (the columns close up in a narrow window)
    const float f = juce::jlimit (0.7f, 1.0f, (float) (getWidth() - 2 * kPad) / 1180.0f);
    const auto cx = [f, this] (int x) { return kPad + (int) ((float) x * f); };
    const int cName = cx (14), cWhen = cx (470), cLen = cx (670), cFmt = cx (790), cSize = cx (1060), right = getWidth() - kPad;
    label (g, "name", { cName, kRecTop - 20, 200, 14 }); label (g, "when", { cWhen, kRecTop - 20, 160, 14 });
    label (g, "length", { cLen, kRecTop - 20, 80, 14 }); label (g, "format", { cFmt, kRecTop - 20, 200, 14 }); label (g, "size", { cSize, kRecTop - 20, 80, 14 });
    hairlineH (g, (float) kPad, (float) kRecTop - 2.0f, (float) (getWidth() - 2 * kPad));
    g.saveState(); g.reduceClipRegion (0, kRecTop, getWidth(), getHeight() - kRecWave - kRecTop);
    for (int i = 0; i < (int) items.size(); ++i)
    {
        const auto& it = items[(size_t) i];
        const auto r = juce::Rectangle<int> (kPad, kRecTop + i * kRecRow - scroll, getWidth() - 2 * kPad, kRecRow - 1);
        if (r.getBottom() < kRecTop || r.getY() > getHeight()) continue;
        if (i == sel) { g.setColour (col::night); g.fillRect (r); g.setColour (col::orange); g.fillRect (r.withWidth (3)); }
        g.setColour (col::ink); g.setFont (mono (16.0f * f));
        g.drawText (it.file.getFileName(), cName, r.getY(), cWhen - cName - 12, r.getHeight(), juce::Justification::centredLeft, true);
        g.drawText (timeText (it.seconds), cLen, r.getY(), cFmt - cLen - 8, r.getHeight(), juce::Justification::centredLeft);
        g.setColour (col::dimInk);
        g.drawText (it.when.formatted ("%Y-%m-%d %H:%M"), cWhen, r.getY(), cLen - cWhen - 8, r.getHeight(), juce::Justification::centredLeft);
        g.drawText (juce::String (it.channels) + " ch  " + juce::String (it.bits) + " bit  " + juce::String (it.rate / 1000.0, 1) + " khz", cFmt, r.getY(), cSize - cFmt - 8, r.getHeight(), juce::Justification::centredLeft);
        g.drawText (juce::File::descriptionOfSizeInBytes (it.file.getSize()).toLowerCase(), cSize, r.getY(), right - cSize, r.getHeight(), juce::Justification::centredLeft);
        hairlineH (g, (float) r.getX(), (float) r.getBottom(), (float) r.getWidth());
    }
    g.restoreState();
    // the selected recording, drawn: on the deepest field
    auto wave = juce::Rectangle<int> (kPad, getHeight() - kRecWave + 14, getWidth() - 2 * kPad, kRecWave - 30);
    g.setColour (col::night); g.fillRect (wave);
    if (sel >= 0 && thumb.getTotalLength() > 0)
    {
        const int n = std::max (1, thumb.getNumChannels()); const int h = wave.getHeight() / n;
        for (int c = 0; c < n; ++c) { g.setColour (col::ink.withAlpha (0.85f)); thumb.drawChannel (g, wave.withY (wave.getY() + c * h).withHeight (h), 0.0, thumb.getTotalLength(), c, 1.0f); }
        if (sel < (int) items.size()) tag (g, items[(size_t) sel].file.getFileName(), (float) wave.getX() + 6.0f, (float) wave.getY() + 13.0f, col::orange, col::onOrange, 14.0f);
    }
    else { g.setColour (col::dim); g.setFont (sans (13.0f)); g.drawText ("click a recording to see it", wave, juce::Justification::centred); }
}
void RecordingsPage::resized()
{
    int x = kPad - 9; for (auto* l : { &rescan, &reveal, &open, &trash }) { l->setBounds (x, kTop, l->wordWidth(), 24); x += l->wordWidth() + 4; }
}

// =====================================================================================================================
//  plug-ins
// =====================================================================================================================
PluginsPage::PluginsPage (Ctx& c) : PageBase (c, Plugins), juce::Thread ("plug-in scan"), scan ("scan for plug-ins"), forget ("forget the left-out list")
{
    addAndMakeVisible (scan); addAndMakeVisible (forget);
    scan.onClick = [this] { if (! isThreadRunning()) startThread(); };
    forget.onClick = [this] { ctx.plugins.blacklistFile.deleteFile(); ctx.status ("the plug-ins left out will be looked at again on the next scan"); repaint(); };
}
void PluginsPage::run()
{
    found = ctx.plugins.scan ([this] (float p, const juce::String& f) { progress = p; const juce::ScopedLock l (lock); current = f; }, [this] { return threadShouldExit(); });
    done = true;
    if (ctx.plugins.scannerBroken) juce::MessageManager::callAsync ([this, e = ctx.plugins.lastError] { ctx.status ("the scan stopped: " + e); });
    else juce::MessageManager::callAsync ([this, n = found] { ctx.status (juce::String (n) + " new plug-ins found"); });
}
void PluginsPage::paint (juce::Graphics& g)
{
    const auto types = ctx.plugins.known.getTypes();
    paintHeader (g, "plug-ins", juce::String (types.size()) + " effects and instruments (" + juce::String (UM_PLUGIN_FORMATS).toLowerCase().replace (" or ", ", ").replace ("audio unit", "audio units") + juce::String (juce::CharPointer_UTF8 (") to put in a session's path  \xc2\xb7  scans run in a separate process, so a plug-in that crashes is left out")));
    const int sx = forget.getRight() + 16;
    if (isThreadRunning())
    {
        // the scan's progress: a row of small squares, how far in the monospace, the file it is on
        const juce::ScopedLock l (lock);
        const int n = 20, lit = juce::jlimit (0, n, (int) std::floor (progress.load() * (float) n + 0.001f));
        for (int i = 0; i < n; ++i) { g.setColour (i < lit ? col::orange : col::ink.withAlpha (0.2f)); g.fillRect (sx + i * 9, kTop + 9, 6, 6); }
        g.setColour (col::ink); g.setFont (mono (11.0f));
        g.drawText (juce::String (juce::roundToInt (progress * 100)) + " %  " + juce::File (current).getFileName(), sx + n * 9 + 10, kTop + 3, getWidth() - sx - n * 9 - 30, 18, juce::Justification::centredLeft, true);
    }
    else if (const auto black = ctx.plugins.blacklisted(); ! black.isEmpty())
    { g.setColour (col::dimInk); g.setFont (mono (11.0f)); g.drawText ("left out (crashed or hung while scanned): " + juce::String (black.size()), sx, kTop + 3, 400, 18, juce::Justification::centredLeft); }
    // the board
    const float f = juce::jlimit (0.75f, 1.0f, (float) (getWidth() - 2 * kPad) / 1180.0f);
    const auto cx = [f, this] (int x) { return kPad + (int) ((float) x * f); };
    const int cName = cx (14), cMaker = cx (400), cKind = cx (700), cIo = cx (980), right = getWidth() - kPad;
    label (g, "name", { cName, kPlugTop - 20, 200, 14 }); label (g, "maker", { cMaker, kPlugTop - 20, 200, 14 }); label (g, "kind", { cKind, kPlugTop - 20, 200, 14 }); label (g, "channels", { cIo, kPlugTop - 20, 200, 14 });
    hairlineH (g, (float) kPad, (float) kPlugTop - 2.0f, (float) (getWidth() - 2 * kPad));
    juce::Graphics::ScopedSaveState ss (g); g.reduceClipRegion (0, kPlugTop, getWidth(), getHeight() - kPlugTop);
    for (int i = 0; i < types.size(); ++i)
    {
        const int y = kPlugTop + i * kPlugRow - scroll;
        if (y + kPlugRow < kPlugTop || y > getHeight()) continue;
        g.setFont (mono (15.0f * f));
        g.setColour (col::ink); g.drawText (types[i].name, cName, y, cMaker - cName - 12, kPlugRow - 1, juce::Justification::centredLeft, true);
        g.setColour (col::dimInk); g.drawText (types[i].manufacturerName, cMaker, y, cKind - cMaker - 12, kPlugRow - 1, juce::Justification::centredLeft, true);
        g.drawText (types[i].pluginFormatName.toLowerCase() + (types[i].isInstrument ? "  instrument" : "  effect"), cKind, y, cIo - cKind - 12, kPlugRow - 1, juce::Justification::centredLeft, true);
        g.drawText (juce::String (types[i].numInputChannels) + " in / " + juce::String (types[i].numOutputChannels) + " out", cIo, y, right - cIo, kPlugRow - 1, juce::Justification::centredLeft, true);
        hairlineH (g, (float) kPad, (float) (y + kPlugRow - 1), (float) (getWidth() - 2 * kPad));
    }
    if (types.isEmpty() && ! isThreadRunning()) { g.setColour (col::dimInk); g.setFont (sans (13.0f)); g.drawText ("no plug-ins yet: scan for plug-ins", cName, kPlugTop + 6, 400, 20, juce::Justification::centredLeft); }
}
void PluginsPage::resized() { scan.setBounds (kPad - 9, kTop, scan.wordWidth(), 24); forget.setBounds (scan.getRight() + 4, kTop, forget.wordWidth(), 24); }

// =====================================================================================================================
//  settings
// =====================================================================================================================
SettingsPage::SettingsPage (Ctx& c) : PageBase (c, Settings) { build(); }
void SettingsPage::build()
{
    rows.clear(); owned.clear(); heads.clear();
    auto st = ctx.model.settings();
    // columns of rows, each under its heading; read down the first column, then the next: the order they always had
    int column = -1;
    auto head = [this, &column] (const juce::String& h) { heads.add (h); ++column; };
    auto addRow = [this, &column] (std::unique_ptr<juce::Component> c, int h)
    {
        if (auto* l = dynamic_cast<TextLink*> (c.get())) l->asRow = true;
        juce::ignoreUnused (h); addAndMakeVisible (*c); rows.push_back ({ c.get(), column }); owned.push_back (std::move (c));
    };
    head ("engine and look");
    juce::StringArray names { "automatic (the first output)" }, uids { "" };
    for (auto& d : CoreAudioHost::devices()) if (! d.isAggregate && ! d.isHidden) { names.add (d.name); uids.add (d.uid); }
    addRow (boundChoice (st, ids::device, "clock", names, uids), 24);
    addRow (boundChoice (st, "rate", "sample rate", { "the clock device's", "44.1 khz", "48 khz", "88.2 khz", "96 khz", "192 khz" }, { "0", "44100", "48000", "88200", "96000", "192000" }), 24);
    addRow (boundChoice (st, "buffer", "buffer", { "64", "128", "256", "512", "1024", "2048" }, { "64", "128", "256", "512", "1024", "2048" }, "512"), 24);
    { auto t = std::make_unique<ValueToggle> (os::trayName(), (bool) st.getProperty ("menubar", true)); t->onChange = [this, st] (bool v) mutable { st.setProperty ("menubar", v, nullptr); if (onMenuBar) onMenuBar (v); }; addRow (std::move (t), 24); }
    {
        // the colours every Bordwerkzeug app shares
        juce::StringArray looks { "umleitung's own" }; for (auto& [n, hex] : bord::bundledThemes) { juce::ignoreUnused (hex); looks.add (n); }
        const juce::String now = theme ? juce::String (bord::themeName (*theme)) : looks[0];
        looks.addIfNotAlreadyThere (now);   // ("your own")
        auto c = std::make_unique<ValueChoice> ("colours (all bordwerkzeug apps)", looks, looks.indexOf (now));
        c->onChange = [this, looks] (int i) { auto t = bord::bundledTheme (looks[i].toStdString()); if (onTheme && (t || i == 0)) onTheme (t); };
        addRow (std::move (c), 24);
        auto l = std::make_unique<TextLink> ("open a theme file...");
        l->onClick = [this]
        {
            auto fc = std::make_shared<juce::FileChooser> ("a theme (.svg)", juce::File::getSpecialLocation (juce::File::userDocumentsDirectory), "*.svg");
            fc->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this, fc] (const juce::FileChooser& r)
            {
                if (! r.getResult().existsAsFile()) return;
                if (auto t = bord::readTheme (r.getResult())) { if (onTheme) onTheme (t); } else ctx.status ("that is not a theme file");
            });
        };
        addRow (std::move (l), 24);
    }
    addRow (boundChoice (st, "cables", "cables", { "on the grid", "loose" }, { "grid", "loose" }), 24);
    for (auto& c : { std::tuple<const char*, const char*, juce::StringArray, juce::StringArray, const char*>
         { "gramfloor", "spectrogram: quietest", { "-60 db", "-80 db", "-100 db", "-120 db" }, { "-60", "-80", "-100", "-120" }, "-100" },
         { "gramscale", "spectrogram: pitch", { "by octaves", "linear" }, { "log", "linear" }, "log" },
         { "gramspeed", "spectrogram: speed", { "slow", "normal", "fast", "faster" }, { "1", "2", "4", "8" }, "2" } })
    { auto r = boundChoice (st, std::get<0> (c), std::get<1> (c), std::get<2> (c), std::get<3> (c), std::get<4> (c)); r->labelW = 150; addRow (std::move (r), 24); }
    head (os::kMac ? "permissions and the driver" : os::kWindows ? "permissions and devices" : "devices and files");
    if (os::kMac)
    {
        { auto l = std::make_unique<TextLink> ("allow capturing other apps' sound (system settings)..."); l->onClick = [] { juce::URL ("x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture").launchInDefaultBrowser(); }; addRow (std::move (l), 24); }
        { auto l = std::make_unique<TextLink> ("allow the microphone (system settings)..."); l->onClick = [] { juce::URL ("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone").launchInDefaultBrowser(); }; addRow (std::move (l), 24); }
        { auto l = std::make_unique<TextLink> ("remove the driver (virtual devices)..."); l->onClick = [this]
            {
                driverJob ([] (juce::String& e) { return DriverControl::uninstall (e); },
                           [sp = juce::Component::SafePointer<SettingsPage> (this)] (bool ok, juce::String e)
                           { if (sp) sp->ctx.status (ok ? juce::String ("the driver is removed") : e); });
            }; addRow (std::move (l), 24); }
    }
    if (os::kWindows)
    {
        { auto l = std::make_unique<TextLink> ("allow the microphone (windows settings)..."); l->onClick = [] { juce::URL ("ms-settings:privacy-microphone").launchInDefaultBrowser(); }; addRow (std::move (l), 24); }
        { auto l = std::make_unique<TextLink> ("each app's output device (windows settings)..."); l->onClick = [] { juce::URL ("ms-settings:apps-volume").launchInDefaultBrowser(); }; addRow (std::move (l), 24); }
    }
    if (os::kLinux)
    {
        { auto l = std::make_unique<TextLink> ("remove the virtual devices..."); l->onClick = [this] { juce::String e; if (DriverControl::uninstall (e)) ctx.status ("the virtual devices are removed"); else ctx.status (e); }; addRow (std::move (l), 24); }
    }
    { auto l = std::make_unique<TextLink> ("show umleitung's files"); l->onClick = [] { os::dataDir().revealToUser(); }; addRow (std::move (l), 24); }
    resized();
}
namespace { constexpr int kSetRow = 28, kSetGap = 44; }
int SettingsPage::columnWidth() const { return juce::jlimit (240, 400, (getWidth() - 2 * kPad - 2 * kSetGap) / 3); }
void SettingsPage::paint (juce::Graphics& g)
{
    paintHeader (g, "settings", "the clock and rate every session runs at, the look, permissions, the driver");
    const int cw = columnWidth();
    auto heading = [&] (int column, const juce::String& h)
    {
        const int x = kPad + column * (cw + kSetGap);
        g.setColour (col::ink); g.setFont (sans (20.0f)); g.drawText (h, x, kTop + 4, cw, 26, juce::Justification::centredLeft, true);
        hairlineH (g, (float) x, (float) kTop + 38.0f, (float) cw);
    };
    for (int i = 0; i < heads.size(); ++i) heading (i, heads[i]);
    // what this computer allows, the driver, the version: rows to read
    std::vector<std::pair<juce::String, juce::String>> info;
    if (os::kMac)
    {
        info.push_back ({ "taps (capturing apps)", CoreAudioHost::tapsSupported() ? "yes" : "this mac is too old (macos 14.2 is needed)" });
        info.push_back ({ "capture permission", CoreAudioHost::capturePermission() == CoreAudioHost::Permission::Granted ? "allowed" : CoreAudioHost::capturePermission() == CoreAudioHost::Permission::Denied ? "not allowed" : "not asked yet" });
        info.push_back ({ "driver", DriverControl::installed() ? DriverControl::installedVersion() : juce::String ("not installed") });
    }
    else if (os::kWindows)
    {
        info.push_back ({ "capturing apps (process loopback)", CoreAudioHost::tapsSupported() ? "yes" : "no (windows 10 2004 or later is needed)" });
        info.push_back ({ "virtual devices", "a virtual cable (vb-cable ...)" });
    }
    else info.push_back ({ "pipewire", DriverControl::installed() ? DriverControl::installedVersion() : juce::String ("not running") });
    info.push_back ({ "umleitung", JUCE_APPLICATION_VERSION_STRING });
    const int column = heads.size();
    heading (column, "this computer");
    int y = kTop + 48;
    for (auto& [k, v] : info)
    {
        draw::row (g, juce::Rectangle<float> ((float) (kPad + column * (cw + kSetGap)) - 6.0f, (float) y, (float) cw + 12.0f, (float) kSetRow - 2.0f), k, v, draw::State::idle, 13.0f, true);
        y += kSetRow;
    }
}
void SettingsPage::resized()
{
    const int cw = columnWidth();
    std::map<int, int> ys;
    for (auto& [c, column] : rows)
    {
        int& y = ys.try_emplace (column, kTop + 48).first->second;
        c->setBounds (kPad + column * (cw + kSetGap) - 6, y, cw + 12, kSetRow - 2); y += kSetRow;   // (a row keeps 6 px of its own: its type starts under the heading)
    }
}
} // namespace um::ui
