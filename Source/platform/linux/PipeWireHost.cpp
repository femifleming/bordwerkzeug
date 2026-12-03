// umleitung on Linux — CoreAudioHost's interface on PipeWire. The engine is one filter node in the PipeWire graph with
// an input port per channel of every tap and input device, and an output port per channel of every output device.
// umleitung links the ports itself:
//   input devices   their capture ports (a sink chosen as an input: its monitor) → the filter
//   output devices  the filter → their playback ports
//   taps            every app stream that matches (Stream/Output/Audio nodes, by pid or executable; "system": all but
//                   umleitung's and the ones left out) → the filter, followed as streams come and go
//   muted sources   the app's stream is moved (the "target.object" metadata, as pavucontrol does) to a silent sink of
//                   umleitung's own while it is captured, and back to the default when the engine stops
// PipeWire runs every node on one clock (its own resampling makes up for devices that differ), so the filter's one
// callback sees every channel, like the Mac's aggregate device.
#include "../CoreAudioHost.h"
#include "../Apps.h"
#include "PwGraph.h"
#include <pipewire/filter.h>
#include <spa/param/latency-utils.h>
#include <unistd.h>
#include <atomic>
#include <chrono>
#include <cstring>

namespace um
{
using pw::Graph;

namespace
{
/** UMLEITUNG_DEBUG=1: what the engine does, on stderr */
void trace (const juce::String& s) { static const bool on = getenv ("UMLEITUNG_DEBUG") != nullptr; if (on) fprintf (stderr, "[%u] pw: %s\n", juce::Time::getMillisecondCounter(), s.toRawUTF8()); }
juce::String str (const std::string& s) { return juce::String::fromUTF8 (s.c_str()); }
bool isOurs (const pw::Node& n) { return n.name.rfind ("umleitung_vd_", 0) == 0; }
bool isOwnPlumbing (const pw::Node& n) { return n.name.rfind ("umleitung-", 0) == 0; }   // the engine, the silent sink

juce::String transportOf (const pw::Node& n)
{
    if (isOurs (n) || n.isVirtual) return "virtual";
    const auto nm = str (n.name);
    if (nm.startsWith ("bluez")) return "bluetooth";
    if (nm.contains (".usb-") || n.bus == "usb") return "usb";
    if (nm.contains (".pci-") || n.bus == "pci") return "built-in";
    if (nm.startsWith ("alsa")) return "built-in";
    if (nm.contains ("hdmi")) return "hdmi";
    return n.deviceApi.empty() ? juce::String ("virtual") : str (n.deviceApi);
}

/** which tap channel a stream's channel goes to (stereo: left / right / both; mono: the one) */
std::vector<int> tapChannelsFor (const std::string& ch, int index, int numPorts, int tapChannels)
{
    if (tapChannels <= 1) return { 0 };
    if (numPorts == 1 || ch == "MONO" || ch == "FC" || ch == "LFE") return { 0, 1 };
    if (! ch.empty() && (ch.back() == 'L' || ch == "FLC" || ch == "SL" || ch == "RL")) return { 0 };
    if (! ch.empty() && (ch.back() == 'R' || ch == "FRC" || ch == "SR" || ch == "RR")) return { 1 };
    return { index % 2 };
}

/** does a stream belong to what a tap captures? */
bool streamMatches (const TapSpec& s, const pw::Node& n)
{
    if (! n.isStreamOut() || n.pid == getpid() || isOwnPlumbing (n) || isOurs (n)) return false;
    const auto id = pw::appIdFor (str (n.binary));
    bool listed = std::find (s.pids.begin(), s.pids.end(), (pid_t) n.pid) != s.pids.end();
    for (auto& b : s.bundleIds) listed = listed || (id.isNotEmpty() && b == id) || (n.appName.size() > 0 && b == pw::appIdFor (str (n.appName)));
    return s.kind == TapSpec::Kind::Processes ? listed : (s.kind == TapSpec::Kind::System ? true : ! listed);
}
} // namespace

struct CoreAudioHost::Impl
{
    explicit Impl (CoreAudioHost& o) : owner (o) {}
    CoreAudioHost& owner;
    IOConfig cfg; IOLayout layout;
    AudioCallback* callback = nullptr;
    bool isRunning = false;
    std::atomic<float> loadValue { 0 }; std::atomic<int> overloadCount { 0 };
    std::atomic<int> seenRate { 0 };
    int listenerId = 0, hookId = 0;

    // ---- the filter (pw thread / rt thread)
    struct PortData { int flat = 0; bool input = true; };
    pw_filter* filter = nullptr; spa_hook filterHook {};
    std::vector<PortData*> inPorts, outPorts;   // by flat channel
    std::atomic<AudioCallback*> rtCallback { nullptr };
    std::vector<float> zeros, sink;
    std::vector<const float*> inPtrs; std::vector<float*> outPtrs;
    uint32_t filterNode = SPA_ID_INVALID;
    std::atomic<bool> filterError { false };

    // ---- links and moved streams (pw thread, under the lock)
    std::map<std::pair<uint32_t, uint32_t>, pw_proxy*> links;
    std::set<uint32_t> moved;
    pw_proxy* muteSink = nullptr; std::string muteSinkName;
    std::vector<std::string> wantDevices;   // the devices in use (gone: the engine stops)
    bool lostPending = false;

    static void onProcess (void* data, spa_io_position* pos) { static_cast<Impl*> (data)->process (pos); }
    static void onState (void* data, pw_filter_state, pw_filter_state state, const char*)
    {
        auto* self = static_cast<Impl*> (data);
        if (state == PW_FILTER_STATE_ERROR) self->filterError = true;
        if (self->filter != nullptr) self->filterNode = pw_filter_get_node_id (self->filter);
    }

    void process (spa_io_position* pos)
    {
        const auto t0 = std::chrono::steady_clock::now();
        const int n = pos != nullptr ? (int) pos->clock.duration : 0;
        const int rate = pos != nullptr && pos->clock.rate.denom > 0 ? (int) pos->clock.rate.denom : (int) layout.sampleRate;
        if (n <= 0) return;
        if (rate != (int) layout.sampleRate) seenRate.store (rate, std::memory_order_relaxed);
        auto* cb = rtCallback.load (std::memory_order_acquire);
        const int totalIn = layout.totalIn, totalOut = layout.totalOut;
        if ((int) zeros.size() < n) return;   // (bigger than any quantum PipeWire allows)
        for (int c = 0; c < totalIn; ++c)
        {
            auto* b = (const float*) pw_filter_get_dsp_buffer (inPorts[(size_t) c], (uint32_t) n);
            inPtrs[(size_t) c] = b != nullptr ? b : zeros.data();
        }
        for (int c = 0; c < totalOut; ++c)
        {
            auto* b = (float*) pw_filter_get_dsp_buffer (outPorts[(size_t) c], (uint32_t) n);
            outPtrs[(size_t) c] = b != nullptr ? b : sink.data() + (size_t) c * (size_t) zeros.size();
            std::memset (outPtrs[(size_t) c], 0, sizeof (float) * (size_t) n);
        }
        if (cb != nullptr)
        {
            // (in pieces of at most 4096 frames, the engine's largest block)
            std::vector<const float*>& ip = inPtrs; std::vector<float*>& op = outPtrs;
            for (int done = 0; done < n;)
            {
                const int m = std::min (4096, n - done);
                const float* const* inArr = ip.empty() ? nullptr : ip.data();
                float* const* outArr = op.empty() ? nullptr : op.data();
                cb->process (inArr, totalIn, outArr, totalOut, m);
                done += m;
                if (done < n) { for (auto& p : ip) p += m; for (auto& p : op) p += m; }
            }
        }
        const double used = std::chrono::duration<double> (std::chrono::steady_clock::now() - t0).count();
        const float l = (float) (used / ((double) n / std::max (1, rate)));
        const float old = loadValue.load (std::memory_order_relaxed);
        loadValue.store (l > old ? l : old + 0.05f * (l - old), std::memory_order_relaxed);
        if (l > 1.0f) overloadCount.fetch_add (1, std::memory_order_relaxed);
    }

    // ---- the links the configuration wants now (pw thread, under the lock)
    void relink (Graph& g)
    {
        if (filter == nullptr || filterNode == SPA_ID_INVALID) return;
        auto ourIn = g.portsOf (filterNode, false), ourOut = g.portsOf (filterNode, true);
        if ((int) ourIn.size() < layout.totalIn || (int) ourOut.size() < layout.totalOut) return;   // (not all there yet)
        std::set<std::pair<uint32_t, uint32_t>> want;
        std::set<uint32_t> toMove;
        for (auto& part : layout.inputs)
        {
            if (part.kind == IOLayout::Part::Kind::InputDevice)
            {
                const auto* dn = g.nodeByName (part.uid.toStdString());
                if (dn == nullptr) continue;
                auto src = g.portsOf (dn->id, true, false);
                if (src.empty()) src = g.portsOf (dn->id, true, true);   // a sink as an input: what it plays
                for (int k = 0; k < part.numChannels && k < (int) src.size(); ++k) want.insert ({ src[(size_t) k]->id, ourIn[(size_t) (part.firstChannel + k)]->id });
            }
            else if (part.kind == IOLayout::Part::Kind::Tap)
            {
                const auto& spec = cfg.taps[(size_t) part.index];
                for (auto& [id, n] : g.nodes)
                {
                    if (! streamMatches (spec, *n)) continue;
                    auto sp = g.portsOf (n->id, true, false);
                    for (int k = 0; k < (int) sp.size(); ++k)
                        for (int tc : tapChannelsFor (sp[(size_t) k]->channel, k, (int) sp.size(), part.numChannels))
                            want.insert ({ sp[(size_t) k]->id, ourIn[(size_t) (part.firstChannel + tc)]->id });
                    if (spec.muteSource) toMove.insert (n->id);
                }
            }
        }
        for (auto& part : layout.outputs)
        {
            const auto* dn = g.nodeByName (part.uid.toStdString());
            if (dn == nullptr) continue;
            auto dst = g.portsOf (dn->id, false);
            for (int k = 0; k < part.numChannels && k < (int) dst.size(); ++k) want.insert ({ ourOut[(size_t) (part.firstChannel + k)]->id, dst[(size_t) k]->id });
        }
        // links: make what's missing, drop what's no longer wanted (or was taken away: WirePlumber unlinks a stream it moves)
        for (auto it = links.begin(); it != links.end();)
        {
            const uint32_t bound = it->second != nullptr ? pw_proxy_get_bound_id (it->second) : SPA_ID_INVALID;
            const bool gone = it->second == nullptr || (bound != SPA_ID_INVALID && ! g.linkGlobals.count (bound));
            if (gone || ! want.count (it->first) || ! g.ports.count (it->first.first) || ! g.ports.count (it->first.second)) { if (it->second != nullptr) pw_proxy_destroy (it->second); it = links.erase (it); }
            else ++it;
        }
        for (auto& w : want) if (! links.count (w)) links[w] = g.link (w.first, w.second);
        // muted sources: into umleitung's silent sink while captured
        if (! toMove.empty() && muteSink == nullptr)
        {
            muteSinkName = "umleitung-muted-" + std::to_string (getpid());
            muteSink = g.makeNode ({ { "factory.name", "support.null-audio-sink" }, { "node.name", muteSinkName },
                                     { "node.description", "umleitung (captured apps, silent)" }, { "media.class", "Audio/Sink" },
                                     { "audio.position", "[ FL FR ]" }, { "node.virtual", "true" }, { "object.linger", "false" },
                                     { "monitor.channel-volumes", "false" },
                                     // (never the default output, never the graph's clock)
                                     { "priority.session", "0" }, { "priority.driver", "0" } });
        }
        if (muteSink != nullptr && g.nodeByName (muteSinkName) != nullptr)
            for (auto id : toMove) if (! moved.count (id)) { g.setTarget (id, muteSinkName); moved.insert (id); }
        for (auto it = moved.begin(); it != moved.end();)
        {
            if (! g.nodes.count (*it)) it = moved.erase (it);
            else if (! toMove.count (*it)) { g.setTarget (*it, {}); it = moved.erase (it); }
            else ++it;
        }
        // a device in use went away: the engine stops (on the message thread)
        for (auto& u : wantDevices)
            if (g.nodeByName (u) == nullptr && ! lostPending)
            {
                lostPending = true;
                juce::MessageManager::callAsync ([this, u, alive = alive] { if (alive->load()) lost ("device gone: " + str (u)); });
            }
    }

    std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>> (true);

    void lost (const juce::String& why)
    {
        trace ("lost: " + why);
        if (! isRunning) return;
        stopEngine (true);
        if (owner.onStoppedUnexpectedly) owner.onStoppedUnexpectedly (why);
    }

    bool startEngine (const IOConfig& c, AudioCallback* cb, juce::String& error);
    void stopEngine (bool notify);
    void teardown (Graph& g);
};

void CoreAudioHost::Impl::teardown (Graph& g)
{
    // (under the lock)
    if (hookId != 0) { g.removeGraphHook (hookId); hookId = 0; }
    rtCallback.store (nullptr);
    for (auto& [k, p] : links) if (p != nullptr) pw_proxy_destroy (p);
    links.clear();
    for (auto id : moved) if (g.nodes.count (id)) g.setTarget (id, {});
    moved.clear();
    if (filter != nullptr) { spa_hook_remove (&filterHook); pw_filter_destroy (filter); filter = nullptr; }
    filterNode = SPA_ID_INVALID;
    if (muteSink != nullptr) { pw_proxy_destroy (muteSink); muteSink = nullptr; }
    for (auto* p : inPorts) (void) p;
    inPorts.clear(); outPorts.clear();
    wantDevices.clear(); lostPending = false;
}

void CoreAudioHost::Impl::stopEngine (bool notify)
{
    trace ("stop (running " + juce::String ((int) isRunning) + ")");
    const bool was = isRunning;
    isRunning = false;
    if (auto* g = Graph::get()) { Graph::Lock l (*g); teardown (*g); }
    auto* cb = callback; callback = nullptr;
    if (was && notify && cb != nullptr) cb->stopped();
}

bool CoreAudioHost::Impl::startEngine (const IOConfig& c, AudioCallback* cb, juce::String& error)
{
    auto* g = Graph::get();
    if (g == nullptr || ! g->connected()) { error = "pipewire isn't running"; return false; }
    trace ("start: " + juce::String ((int) c.taps.size()) + " taps, " + juce::String ((int) c.inputDevices.size()) + " inputs, " + juce::String ((int) c.outputDevices.size()) + " outputs");
    cfg = c; layout = {}; loadValue = 0; seenRate = 0; filterError = false;
    if (c.inputDevices.empty() && c.outputDevices.empty() && c.taps.empty()) { error = "nothing to run"; return false; }
    {
        Graph::Lock l (*g);
        // ---- the layout: taps first, then input devices; output devices
        layout.sampleRate = g->forceRate > 0 ? g->forceRate : g->clockRate;
        if (c.sampleRate > 0) layout.sampleRate = c.sampleRate;
        layout.bufferSize = juce::jlimit (32, 4096, c.bufferSize);
        int flat = 0;
        for (size_t t = 0; t < c.taps.size(); ++t)
        {
            IOLayout::Part p; p.kind = IOLayout::Part::Kind::Tap; p.index = (int) t;
            p.uid = "tap" + juce::String ((int) t); p.name = c.taps[t].name.isNotEmpty() ? c.taps[t].name : "tap " + juce::String ((int) t + 1);
            p.firstChannel = flat; p.numChannels = c.taps[t].mono ? 1 : 2; flat += p.numChannels;
            layout.inputs.push_back (p);
        }
        std::map<juce::String, int> inAt, outAt;
        for (size_t i = 0; i < c.inputDevices.size(); ++i)
        {
            const auto* n = g->nodeByName (c.inputDevices[i].toStdString());
            if (n == nullptr) { error = "device not found: " + c.inputDevices[i]; return false; }
            auto src = g->portsOf (n->id, true, false); if (src.empty()) src = g->portsOf (n->id, true, true);
            IOLayout::Part p; p.kind = IOLayout::Part::Kind::InputDevice; p.index = (int) i; p.uid = c.inputDevices[i]; p.name = n->label();
            p.numChannels = (int) src.size();
            if (auto it = inAt.find (p.uid); it != inAt.end()) p.firstChannel = it->second;
            else { p.firstChannel = flat; inAt[p.uid] = flat; flat += p.numChannels; }
            layout.inputs.push_back (p);
            wantDevices.push_back (n->name);
        }
        layout.totalIn = flat; flat = 0;
        for (size_t i = 0; i < c.outputDevices.size(); ++i)
        {
            const auto* n = g->nodeByName (c.outputDevices[i].toStdString());
            if (n == nullptr) { error = "device not found: " + c.outputDevices[i]; wantDevices.clear(); return false; }
            IOLayout::Part p; p.kind = IOLayout::Part::Kind::OutputDevice; p.index = (int) i; p.uid = c.outputDevices[i]; p.name = n->label();
            p.numChannels = (int) g->portsOf (n->id, false).size();
            if (auto it = outAt.find (p.uid); it != outAt.end()) p.firstChannel = it->second;
            else { p.firstChannel = flat; outAt[p.uid] = flat; flat += p.numChannels; }
            layout.outputs.push_back (p);
            wantDevices.push_back (n->name);
        }
        layout.totalOut = flat;
    }
    const int maxQuantum = 16384;
    zeros.assign ((size_t) maxQuantum, 0.0f);
    sink.assign ((size_t) maxQuantum * (size_t) std::max (1, layout.totalOut), 0.0f);
    inPtrs.assign ((size_t) layout.totalIn, nullptr); outPtrs.assign ((size_t) layout.totalOut, nullptr);

    callback = cb;
    if (callback != nullptr) callback->prepare (layout);

    {
        Graph::Lock l (*g);
        static const pw_filter_events events = [] { pw_filter_events e {}; e.version = PW_VERSION_FILTER_EVENTS; e.process = onProcess; e.state_changed = onState; return e; }();
        const auto latency = juce::String (layout.bufferSize) + "/" + juce::String ((int) layout.sampleRate);
        auto* props = pw_properties_new (PW_KEY_MEDIA_TYPE, "Audio", PW_KEY_MEDIA_CATEGORY, "Duplex", PW_KEY_MEDIA_ROLE, "DSP",
                                         PW_KEY_NODE_NAME, ("umleitung-engine-" + std::to_string (getpid())).c_str(),
                                         PW_KEY_NODE_DESCRIPTION, "umleitung", PW_KEY_NODE_LATENCY, latency.toRawUTF8(),
                                         PW_KEY_NODE_ALWAYS_PROCESS, "true", "node.want-driver", "true",
                                         PW_KEY_NODE_AUTOCONNECT, "false", nullptr);
        if (c.sampleRate > 0) pw_properties_setf (props, PW_KEY_NODE_RATE, "1/%d", (int) c.sampleRate);
        filter = pw_filter_new (g->coreHandle(), "umleitung engine", props);
        if (filter == nullptr) { error = "could not make the engine's node"; callback = nullptr; return false; }
        pw_filter_add_listener (filter, &filterHook, &events, this);
        auto addPort = [&] (bool input, int flatCh, const juce::String& name)
        {
            auto* pp = pw_properties_new (PW_KEY_FORMAT_DSP, "32 bit float mono audio", PW_KEY_PORT_NAME, name.toRawUTF8(), nullptr);
            auto* d = (PortData*) pw_filter_add_port (filter, input ? PW_DIRECTION_INPUT : PW_DIRECTION_OUTPUT, PW_FILTER_PORT_FLAG_MAP_BUFFERS,
                                                      sizeof (PortData), pp, nullptr, 0);
            if (d != nullptr) { d->flat = flatCh; d->input = input; }
            return d;
        };
        for (auto& p : layout.inputs)
        {
            if (p.kind == IOLayout::Part::Kind::InputDevice && p.firstChannel < (int) inPorts.size()) continue;   // (the same device twice)
            for (int k = 0; k < p.numChannels; ++k)
                inPorts.push_back (addPort (true, p.firstChannel + k, (p.kind == IOLayout::Part::Kind::Tap ? "tap" + juce::String (p.index) : "in" + juce::String (p.index)) + "_" + juce::String (k + 1)));
        }
        for (auto& p : layout.outputs)
        {
            if (p.firstChannel < (int) outPorts.size()) continue;
            for (int k = 0; k < p.numChannels; ++k) outPorts.push_back (addPort (false, p.firstChannel + k, "out" + juce::String (p.index) + "_" + juce::String (k + 1)));
        }
        rtCallback.store (callback, std::memory_order_release);
        if (pw_filter_connect (filter, PW_FILTER_FLAG_RT_PROCESS, nullptr, 0) < 0) { error = "could not start the engine's node"; teardown (*g); callback = nullptr; return false; }
        hookId = g->addGraphHook ([this, g] { relink (*g); });
    }
    // wait for the node and its ports to be in the graph, then link
    for (int tries = 0; tries < 300; ++tries)
    {
        {
            Graph::Lock l (*g);
            if (filterError) break;
            if (filterNode != SPA_ID_INVALID && (int) g->portsOf (filterNode, false).size() >= layout.totalIn && (int) g->portsOf (filterNode, true).size() >= layout.totalOut)
            { relink (*g); break; }
        }
        juce::Thread::sleep (10);
    }
    bool ok;
    { Graph::Lock l (*g); ok = filterNode != SPA_ID_INVALID && ! filterError; }
    if (! ok) { error = "the engine's node didn't start"; trace (error); Graph::Lock l (*g); teardown (*g); callback = nullptr; return false; }
    trace ("started: node " + juce::String ((int) filterNode) + ", " + juce::String (layout.totalIn) + " in, " + juce::String (layout.totalOut) + " out");
    isRunning = true;
    return true;
}

// =====================================================================================================================
CoreAudioHost::CoreAudioHost() : impl (std::make_unique<Impl> (*this))
{
    if (auto* g = Graph::get())
    {
        Graph::Lock l (*g);
        auto alive = impl->alive;
        impl->listenerId = g->addListener ([this, alive] (bool devices, bool streams)
        {
            if (! alive->load()) return;
            if (devices && onDevicesChanged) onDevicesChanged();
            if (streams && onProcessesChanged) onProcessesChanged();
            // the graph's rate changed under the running engine: start again at the new one
            if (impl->isRunning && impl->seenRate.load() != 0 && impl->seenRate.load() != (int) impl->layout.sampleRate)
            {
                auto c = impl->cfg; auto* cb = impl->callback; impl->stopEngine (false);
                juce::String e; if (! impl->startEngine (c, cb, e) && onStoppedUnexpectedly) onStoppedUnexpectedly (e);
            }
        });
    }
}
CoreAudioHost::~CoreAudioHost()
{
    impl->alive->store (false);
    impl->stopEngine (false);
    if (auto* g = Graph::get()) { Graph::Lock l (*g); g->removeListener (impl->listenerId); }
}

std::vector<DeviceInfo> CoreAudioHost::devices()
{
    std::vector<DeviceInfo> v;
    auto* g = Graph::get();
    if (g == nullptr) return v;
    Graph::Lock l (*g);
    for (auto& [id, n] : g->nodes)
    {
        if (! n->isDevice() || isOwnPlumbing (*n)) continue;
        DeviceInfo d;
        d.uid = str (n->name); d.name = n->label(); d.id = n->id;
        d.manufacturer = isOurs (*n) ? "umleitung" : str (n->deviceApi);
        d.outChannels = n->isSink() ? (int) g->portsOf (n->id, false).size() : 0;
        d.inChannels = n->isSource() ? (int) g->portsOf (n->id, true, false).size() : 0;
        d.sampleRate = g->forceRate > 0 ? g->forceRate : g->clockRate;
        for (int r : g->allowedRates) d.sampleRates.push_back (r);
        d.transport = transportOf (*n);
        d.isDefaultOutput = d.isDefaultSystemOutput = n->isSink() && n->name == g->defaultSink;
        d.isDefaultInput = n->isSource() && n->name == g->defaultSource;
        d.isOurs = isOurs (*n);
        d.isHidden = n->hidden && ! d.isOurs;
        if (d.inChannels == 0 && d.outChannels == 0) continue;   // (its ports aren't there yet)
        v.push_back (d);
    }
    std::sort (v.begin(), v.end(), [] (const DeviceInfo& a, const DeviceInfo& b) { return a.name.compareIgnoreCase (b.name) < 0; });
    return v;
}

std::vector<ProcessInfo> CoreAudioHost::audioProcesses()
{
    std::vector<ProcessInfo> v;
    auto* g = Graph::get();
    if (g == nullptr) return v;
    Graph::Lock l (*g);
    std::map<int, size_t> byPid;
    for (auto& [id, n] : g->nodes)
    {
        if (! (n->isStreamOut() || n->isStreamIn()) || n->pid == getpid() || isOwnPlumbing (*n) || n->pid <= 0) continue;
        const bool running = n->state == PW_NODE_STATE_RUNNING;
        if (auto it = byPid.find (n->pid); it != byPid.end())
        {
            auto& p = v[it->second];
            if (n->isStreamOut()) p.playing = p.playing || running; else p.recording = p.recording || running;
            continue;
        }
        ProcessInfo p;
        p.pid = (pid_t) n->pid; p.objectId = n->id;
        const auto exe = juce::File ("/proc/" + juce::String (n->pid) + "/exe").getLinkedTarget().getFullPathName();
        p.path = exe.isNotEmpty() && ! exe.startsWith ("/proc/") ? exe : str (n->binary);
        p.bundleId = pw::appIdFor (n->binary.empty() ? p.path : str (n->binary));
        p.name = n->appName.empty() ? p.bundleId : str (n->appName);
        if (n->isStreamOut()) p.playing = running; else p.recording = running;
        byPid[n->pid] = v.size(); v.push_back (p);
    }
    return v;
}

juce::String CoreAudioHost::defaultOutputUid()       { auto* g = Graph::get(); if (! g) return {}; Graph::Lock l (*g); return str (g->defaultSink); }
juce::String CoreAudioHost::defaultInputUid()        { auto* g = Graph::get(); if (! g) return {}; Graph::Lock l (*g); return str (g->defaultSource); }
juce::String CoreAudioHost::defaultSystemOutputUid() { return defaultOutputUid(); }
bool CoreAudioHost::setDefaultOutput (const juce::String& uid)       { auto* g = Graph::get(); if (! g) return false; Graph::Lock l (*g); g->setDefault (true, uid.toStdString()); return true; }
bool CoreAudioHost::setDefaultInput (const juce::String& uid)        { auto* g = Graph::get(); if (! g) return false; Graph::Lock l (*g); g->setDefault (false, uid.toStdString()); return true; }
bool CoreAudioHost::setDefaultSystemOutput (const juce::String& uid) { return setDefaultOutput (uid); }
// (a device's own volume: PipeWire keeps it in the device's route; umleitung leaves it to the desktop's mixer)
float CoreAudioHost::deviceVolume (const juce::String&) { return 1.0f; }
bool CoreAudioHost::setDeviceVolume (const juce::String&, float) { return false; }
bool CoreAudioHost::deviceMuted (const juce::String&) { return false; }
bool CoreAudioHost::setDeviceMuted (const juce::String&, bool) { return false; }

bool CoreAudioHost::tapsSupported() { auto* g = Graph::get(); return g != nullptr && g->connected(); }
CoreAudioHost::Permission CoreAudioHost::capturePermission() { return tapsSupported() ? Permission::Granted : Permission::Unknown; }

bool CoreAudioHost::start (const IOConfig& c, AudioCallback* cb, juce::String& error)
{
    impl->stopEngine (false);
    if (! impl->startEngine (c, cb, error)) { impl->callback = nullptr; return false; }
    return true;
}
void CoreAudioHost::stop()                       { impl->stopEngine (true); }
bool CoreAudioHost::running() const              { return impl->isRunning; }
const IOLayout& CoreAudioHost::layout() const    { return impl->layout; }
const IOConfig& CoreAudioHost::config() const    { return impl->cfg; }
float CoreAudioHost::load() const                { return impl->loadValue.load(); }
int CoreAudioHost::overloads() const             { return impl->overloadCount.load(); }
} // namespace um
