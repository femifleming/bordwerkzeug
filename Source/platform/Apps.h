#pragma once
// umleitung — apps as a person sees them: every running app (not only the ones that have opened audio yet), and the
// app a process belongs to (Chrome, Safari, Electron apps … play through helper processes inside their own bundle:
// "Google Chrome Helper" is Google Chrome).
#include <juce_core/juce_core.h>
#if defined (_MSC_VER)
 #ifndef UM_PID_T_DEFINED
  #define UM_PID_T_DEFINED
  typedef int pid_t;   // (MSVC has no pid_t: Windows' process ids)
 #endif
#else
 #include <sys/types.h>
#endif
#include <vector>

namespace um
{
struct AppInfo { juce::String bundleId, name, path; pid_t pid = 0; };

/** the running apps with a window or a dock icon (and menu-bar apps), by name */
std::vector<AppInfo> runningApps();
/** the outermost .app a file lives in (empty when it isn't inside one) */
AppInfo owningApp (const juce::String& path);
/** where an app is installed (empty if unknown) */
juce::String appPath (const juce::String& bundleId);
} // namespace um
