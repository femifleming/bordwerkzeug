// umleitung on Windows — apps as a person sees them: every process with a visible top-level window (the apps on the
// task bar), named by their executable's description. A helper process (Chrome's renderers and its audio service)
// runs the same executable as its app, so it is the same app.
#include "../Apps.h"
#include "WinUtil.h"
#include <windows.h>
#include <tlhelp32.h>
#include <map>
#include <set>

namespace um
{
namespace win
{
juce::String fromWide (const wchar_t* w) { return w != nullptr ? juce::String (juce::CharPointer_UTF16 ((const juce::CharPointer_UTF16::CharType*) w)) : juce::String(); }

void ensureCom (bool mta)
{
    thread_local bool done = false;
    if (done) return;
    done = true;
    CoInitializeEx (nullptr, mta ? COINIT_MULTITHREADED : COINIT_APARTMENTTHREADED);   // (S_FALSE / RPC_E_CHANGED_MODE: it already is)
}

std::vector<Proc> processSnapshot()
{
    std::vector<Proc> v;
    HANDLE snap = CreateToolhelp32Snapshot (TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) return v;
    PROCESSENTRY32W e {}; e.dwSize = sizeof (e);
    for (BOOL ok = Process32FirstW (snap, &e); ok; ok = Process32NextW (snap, &e))
        v.push_back ({ e.th32ProcessID, e.th32ParentProcessID, fromWide (e.szExeFile) });
    CloseHandle (snap);
    return v;
}

juce::String exePathOf (unsigned long pid)
{
    HANDLE h = OpenProcess (PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (h == nullptr) return {};
    wchar_t buf[MAX_PATH * 2] {}; DWORD n = (DWORD) (sizeof (buf) / sizeof (buf[0]));
    juce::String r;
    if (QueryFullProcessImageNameW (h, 0, buf, &n)) r = fromWide (buf);
    CloseHandle (h);
    return r;
}

juce::String appIdFor (const juce::String& p)
{
    return p.fromLastOccurrenceOf ("\\", false, false).fromLastOccurrenceOf ("/", false, false).trim().toLowerCase().replaceCharacters (" ,\t", "___");
}

juce::String appNameFor (const juce::String& exePath)
{
    static std::map<juce::String, juce::String> cache;
    if (auto it = cache.find (exePath); it != cache.end()) return it->second;
    juce::String name;
    const auto wide = exePath.toWideCharPointer();
    DWORD dummy = 0; const DWORD size = GetFileVersionInfoSizeW (wide, &dummy);
    if (size > 0)
    {
        std::vector<char> data (size);
        if (GetFileVersionInfoW (wide, 0, size, data.data()))
        {
            struct Lang { WORD lang, cp; }* langs = nullptr; UINT len = 0;
            if (VerQueryValueW (data.data(), L"\\VarFileInfo\\Translation", (void**) &langs, &len) && len >= sizeof (Lang))
            {
                wchar_t key[64]; swprintf (key, 64, L"\\StringFileInfo\\%04x%04x\\FileDescription", langs[0].lang, langs[0].cp);
                wchar_t* v = nullptr; UINT vl = 0;
                if (VerQueryValueW (data.data(), key, (void**) &v, &vl) && v != nullptr && vl > 1) name = fromWide (v).trim();
            }
        }
    }
    if (name.isEmpty()) name = juce::File (exePath).getFileNameWithoutExtension();
    cache[exePath] = name;
    return name;
}
} // namespace win

namespace
{
BOOL CALLBACK addWindow (HWND w, LPARAM lp)
{
    auto* pids = reinterpret_cast<std::set<DWORD>*> (lp);
    if (! IsWindowVisible (w) || GetWindow (w, GW_OWNER) != nullptr) return TRUE;
    if ((GetWindowLongW (w, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return TRUE;
    if (GetWindowTextLengthW (w) == 0) return TRUE;
    DWORD pid = 0; GetWindowThreadProcessId (w, &pid);
    if (pid != 0) pids->insert (pid);
    return TRUE;
}
} // namespace

std::vector<AppInfo> runningApps()
{
    std::set<DWORD> pids;
    EnumWindows (addWindow, reinterpret_cast<LPARAM> (&pids));
    std::map<juce::String, AppInfo> byId;
    const DWORD me = GetCurrentProcessId();
    for (auto pid : pids)
    {
        if (pid == me) continue;
        const auto path = win::exePathOf (pid);
        if (path.isEmpty()) continue;
        const auto id = win::appIdFor (path);
        if (id == "explorer.exe" || id == "applicationframehost.exe" || id == "textinputhost.exe" || id == "shellexperiencehost.exe" || byId.count (id)) continue;
        byId[id] = { id, win::appNameFor (path), path, (pid_t) pid };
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
    r.bundleId = win::appIdFor (path);
    r.name = path.containsChar ('\\') ? win::appNameFor (path) : juce::File (path).getFileNameWithoutExtension();
    r.path = path;
    return r;
}

juce::String appPath (const juce::String& bundleId)
{
    for (auto& p : win::processSnapshot())
        if (win::appIdFor (p.exeName) == bundleId)
            if (auto path = win::exePathOf (p.pid); path.isNotEmpty()) return path;
    return {};
}
} // namespace um
