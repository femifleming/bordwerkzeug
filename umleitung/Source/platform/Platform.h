#pragma once
// umleitung — what this operating system can do, and the words the pages use for it. The engine, the dsp and the
// pages are the same on every system; the platform layer (CoreAudioHost, Apps, DriverControl, Reopen) is one per
// system: Source/platform (macOS: CoreAudio, process taps, its own HAL driver), Source/platform/windows (WASAPI,
// process loopback), Source/platform/linux (PipeWire).
#include <juce_core/juce_core.h>

/** "the mac" / "the pc" / "the computer", as a string literal (for tables of const char*) */
#if JUCE_MAC
 #define UM_MACHINE "the mac"
#elif JUCE_WINDOWS
 #define UM_MACHINE "the pc"
#else
 #define UM_MACHINE "the computer"
#endif

/** the plug-in formats this system hosts */
#if JUCE_MAC
 #define UM_PLUGIN_FORMATS "VST3 or Audio Unit"
#elif JUCE_WINDOWS
 #define UM_PLUGIN_FORMATS "VST3"
#else
 #define UM_PLUGIN_FORMATS "VST3 or LV2"
#endif

namespace um::os
{
#if JUCE_MAC
constexpr bool kMac = true, kWindows = false, kLinux = false;
#elif JUCE_WINDOWS
constexpr bool kMac = false, kWindows = true, kLinux = false;
#else
constexpr bool kMac = false, kWindows = false, kLinux = true;
#endif

/** an app's original sound can be silenced while it is captured (macOS taps; PipeWire moves the app's stream).
    Windows can't: the original keeps playing where the app plays it */
constexpr bool kCanMuteSources = ! kWindows;
/** "everything apart from these apps": macOS and PipeWire leave out any number; Windows only umleitung itself */
constexpr bool kCanExcludeApps = ! kWindows;
/** umleitung makes virtual devices itself (macOS: its driver; Linux: PipeWire nodes). Windows needs a third-party
    virtual cable (VB-CABLE and the like): it shows up as an ordinary device */
constexpr bool kOwnVirtualDevices = ! kWindows;
/** the virtual devices need something installed first (macOS: the driver, with an administrator password) */
constexpr bool kDriverNeedsInstall = kMac;

/** "the mac" / "the pc" / "the computer" */
inline juce::String machine() { return kMac ? "the mac" : kWindows ? "the pc" : "the computer"; }
inline juce::String machines() { return kMac ? "the mac's" : kWindows ? "the pc's" : "the computer's"; }
/** the file browser */
inline juce::String showInFiles() { return kMac ? "show in finder" : kWindows ? "show in explorer" : "show in files"; }
/** where the menu bar item lives */
inline juce::String trayName() { return kMac ? "in the menu bar" : kWindows ? "in the notification area" : "in the system tray"; }
/** umleitung's own folder (settings, plug-in list) */
inline juce::File dataDir()
{
    const auto env = juce::SystemStats::getEnvironmentVariable ("UMLEITUNG_DATA", {});
    if (env.isNotEmpty()) return juce::File (env);
    const auto base = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory);
    return kMac ? base.getChildFile ("Application Support/umleitung") : base.getChildFile ("umleitung");
}
} // namespace um::os
