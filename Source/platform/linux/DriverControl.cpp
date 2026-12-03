// umleitung on Linux — virtual devices without a driver: each one is a PipeWire null sink of the "Audio/Duplex" class
// (what an app plays into its playback ports comes out of its capture ports: a loopback, like the Mac driver's). They
// are made at once in the running PipeWire (lingering: they stay when umleitung quits), and written to
// ~/.config/pipewire/pipewire.conf.d/umleitung-devices.conf so PipeWire makes them again at every start.
// Nothing to install: PipeWire itself is the "driver".
#include "../DriverControl.h"
#include "PwGraph.h"

namespace um
{
namespace
{
constexpr const char* kPrefix = "umleitung_vd_";
juce::File confFile() { return juce::File::getSpecialLocation (juce::File::userHomeDirectory).getChildFile (".config/pipewire/pipewire.conf.d/umleitung-devices.conf"); }

juce::String positions (int ch)
{
    if (ch == 1) return "[ MONO ]";
    if (ch == 2) return "[ FL FR ]";
    juce::StringArray a; for (int i = 0; i < ch; ++i) a.add ("AUX" + juce::String (i));
    return "[ " + a.joinIntoString (" ") + " ]";
}
std::map<std::string, std::string> propsFor (const VirtualDevice& d)
{
    return { { "factory.name", "support.null-audio-sink" }, { "node.name", d.uid.toStdString() }, { "node.description", d.name.toStdString() },
             { "media.class", "Audio/Duplex" }, { "audio.channels", std::to_string (d.channels) }, { "audio.position", positions (d.channels).toStdString() },
             { "object.linger", "true" }, { "node.virtual", "true" }, { "monitor.channel-volumes", "true" },
             { "umleitung.hidden", d.hidden ? "true" : "false" }, { "device.description", d.name.toStdString() } };
}
juce::String quoted (const juce::String& s) { return "\"" + s.replace ("\\", "\\\\").replace ("\"", "\\\"") + "\""; }

void writeConf (const std::vector<VirtualDevice>& list)
{
    if (list.empty()) { confFile().deleteFile(); return; }
    juce::String s = "# umleitung's virtual devices (written by umleitung; it rewrites this file when you change them)\ncontext.objects = [\n";
    for (auto& d : list)
    {
        s << "    { factory = adapter\n      args = {\n";
        for (auto& [k, v] : propsFor (d)) if (k != "object.linger") s << "        " << k << " = " << (k == "audio.position" ? juce::String (v) : quoted (juce::String (v))) << "\n";
        s << "      }\n    }\n";
    }
    s << "]\n";
    confFile().getParentDirectory().createDirectory();
    confFile().replaceWithText (s);
}
} // namespace

bool DriverControl::installed() { auto* g = pw::Graph::get(); return g != nullptr && g->connected(); }
juce::String DriverControl::installedVersion() { auto* g = pw::Graph::get(); return g != nullptr && g->connected() ? "pipewire " + g->serverVersion() : juce::String(); }
juce::String DriverControl::bundledVersion() { return installedVersion(); }
juce::File DriverControl::bundledDriver() { return {}; }
bool DriverControl::install (juce::String& error) { if (installed()) return true; error = "pipewire isn't running"; return false; }

std::vector<VirtualDevice> DriverControl::devices()
{
    std::vector<VirtualDevice> v;
    auto* g = pw::Graph::get();
    if (g == nullptr) return v;
    pw::Graph::Lock l (*g);
    for (auto& [id, n] : g->nodes)
    {
        if (n->name.rfind (kPrefix, 0) != 0) continue;
        VirtualDevice d;
        d.uid = juce::String::fromUTF8 (n->name.c_str());
        d.name = n->label();
        d.channels = std::max (1, n->channels > 0 ? n->channels : (int) g->portsOf (n->id, false).size());
        d.hidden = n->hidden;
        v.push_back (d);
    }
    std::sort (v.begin(), v.end(), [] (const VirtualDevice& a, const VirtualDevice& b) { return a.uid < b.uid; });
    return v;
}

bool DriverControl::setDevices (const std::vector<VirtualDevice>& wanted, juce::String& error)
{
    auto* g = pw::Graph::get();
    if (g == nullptr || ! g->connected()) { error = "pipewire isn't running"; return false; }
    std::vector<VirtualDevice> list;
    for (auto d : wanted)
    {
        if (d.uid.isEmpty() || ! d.uid.startsWith (kPrefix)) d.uid = kPrefix + juce::String::toHexString (juce::Random::getSystemRandom().nextInt64()).substring (0, 10);
        d.channels = juce::jlimit (1, 256, d.channels);
        list.push_back (d);
    }
    const auto have = devices();
    {
        pw::Graph::Lock l (*g);
        // gone or changed: removed; new or changed: made
        for (auto& h : have)
        {
            auto it = std::find_if (list.begin(), list.end(), [&] (const VirtualDevice& w) { return w.uid == h.uid; });
            if (it == list.end() || ! (*it == h))
                if (auto* n = g->nodeByName (h.uid.toStdString())) g->destroyGlobal (n->id);
        }
        for (auto& w : list)
        {
            auto it = std::find_if (have.begin(), have.end(), [&] (const VirtualDevice& h) { return h.uid == w.uid; });
            if (it != have.end() && *it == w) continue;
            if (auto* p = g->makeNode (propsFor (w))) pw_proxy_destroy (p);   // (lingering: the node stays without its proxy)
        }
    }
    g->sync();
    writeConf (list);
    return true;
}

bool DriverControl::uninstall (juce::String& error)
{
    if (! setDevices ({}, error)) return false;
    confFile().deleteFile();
    return true;
}
} // namespace um
