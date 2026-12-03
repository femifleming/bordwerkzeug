// umleitung on Linux — apps as a person sees them: the processes that have a desktop entry (the apps in the launcher),
// and every program that has talked to PipeWire (it may play later), by executable. A helper process with the same
// executable as its app (Chrome's, Firefox's) counts as that app.
#include "../Apps.h"
#include "PwGraph.h"
#include <unistd.h>
#include <sys/stat.h>
#include <map>

namespace um
{
namespace
{
struct DesktopApp { juce::String name, exec; };

/** the launcher's apps: executable name → its name (from the .desktop files) */
const std::map<juce::String, juce::String>& desktopApps()
{
    static std::map<juce::String, juce::String> apps;
    static juce::uint32 when = 0;
    if (when != 0 && juce::Time::getMillisecondCounter() - when < 30000) return apps;
    when = juce::Time::getMillisecondCounter();
    apps.clear();
    juce::StringArray dirs { "/usr/share/applications", "/usr/local/share/applications", "/var/lib/flatpak/exports/share/applications",
                             "/var/lib/snapd/desktop/applications" };
    dirs.add (juce::File::getSpecialLocation (juce::File::userHomeDirectory).getChildFile (".local/share/applications").getFullPathName());
    for (auto& d : dirs)
        for (auto& f : juce::File (d).findChildFiles (juce::File::findFiles, false, "*.desktop"))
        {
            juce::String name, exec; bool hidden = false, inEntry = false;
            for (auto& line : juce::StringArray::fromLines (f.loadFileAsString()))
            {
                if (line.startsWith ("[")) { inEntry = line.trim() == "[Desktop Entry]"; continue; }
                if (! inEntry) continue;
                if (line.startsWith ("Name=") && name.isEmpty()) name = line.fromFirstOccurrenceOf ("=", false, false).trim();
                else if (line.startsWith ("Exec=") && exec.isEmpty()) exec = line.fromFirstOccurrenceOf ("=", false, false).trim();
                else if (line.startsWith ("NoDisplay=true") || line.startsWith ("Hidden=true")) hidden = true;
            }
            if (hidden || exec.isEmpty() || name.isEmpty()) continue;
            // the program itself (env VAR=x prog, flatpak run …: the last word that isn't an option / variable)
            auto words = juce::StringArray::fromTokens (exec, " ", "\"'");
            juce::String prog;
            for (auto& w : words) { if (w == "env" || w.containsChar ('=') || w.startsWith ("-") || w.startsWith ("%")) continue; prog = w.unquoted(); break; }
            if (prog.isEmpty() || prog == "flatpak" || prog == "snap") continue;
            const auto id = pw::appIdFor (prog);
            if (! apps.count (id)) apps[id] = name;
        }
    return apps;
}

juce::String exeOf (int pid) { const auto t = juce::File ("/proc/" + juce::String (pid) + "/exe").getLinkedTarget().getFullPathName(); return t.startsWith ("/proc/") ? juce::String() : t; }
} // namespace

std::vector<AppInfo> runningApps()
{
    std::map<juce::String, AppInfo> byId;
    const auto& launcher = desktopApps();
    const int me = getpid(); const auto uid = getuid();
    // the user's processes that are launcher apps
    for (auto& d : juce::File ("/proc").findChildFiles (juce::File::findDirectories, false))
    {
        const int pid = d.getFileName().getIntValue();
        if (pid <= 0 || pid == me) continue;
        struct stat st {}; if (stat (d.getFullPathName().toRawUTF8(), &st) != 0 || st.st_uid != uid) continue;
        const auto exe = exeOf (pid); if (exe.isEmpty()) continue;
        const auto id = pw::appIdFor (exe);
        auto it = launcher.find (id);
        if (it == launcher.end() || byId.count (id)) continue;
        byId[id] = { id, it->second, exe, (pid_t) pid };
    }
    // programs connected to PipeWire (not PipeWire's own)
    if (auto* g = pw::Graph::get())
    {
        pw::Graph::Lock l (*g);
        for (auto& [cid, c] : g->clients)
        {
            if (c->pid <= 0 || c->pid == me || c->binary.empty()) continue;
            const auto bin = juce::String::fromUTF8 (c->binary.c_str());
            if (bin.startsWith ("pipewire") || bin == "wireplumber" || bin.startsWith ("pw-") || bin == "pactl" || bin == "pw-cli") continue;
            const auto id = pw::appIdFor (bin);
            if (byId.count (id)) continue;
            auto it = launcher.find (id);
            byId[id] = { id, it != launcher.end() ? it->second : juce::String::fromUTF8 ((c->appName.empty() ? c->binary : c->appName).c_str()), exeOf (c->pid), (pid_t) c->pid };
        }
    }
    std::vector<AppInfo> v;
    for (auto& [id, a] : byId) v.push_back (a);
    std::sort (v.begin(), v.end(), [] (const AppInfo& x, const AppInfo& y) { return x.name.compareIgnoreCase (y.name) < 0; });
    return v;
}

AppInfo owningApp (const juce::String& path)
{
    AppInfo r;
    if (path.isEmpty()) return r;
    r.bundleId = pw::appIdFor (path);
    const auto& launcher = desktopApps();
    auto it = launcher.find (r.bundleId);
    r.name = it != launcher.end() ? it->second : r.bundleId;
    r.path = path;
    return r;
}

juce::String appPath (const juce::String& bundleId)
{
    for (auto& a : runningApps()) if (a.bundleId == bundleId) return a.path;
    return {};
}
} // namespace um
