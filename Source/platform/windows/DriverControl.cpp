// umleitung on Windows — no virtual devices of its own: a virtual audio device on Windows is a kernel driver, and
// umleitung doesn't ship one. A third-party virtual cable (VB-CABLE, VoiceMeeter, Virtual Audio Cable) does the same
// job: it is an output and an input, and umleitung routes to and from it like any other device. The devices page says
// so and finds the cables that are there.
#include "../DriverControl.h"

namespace um
{
bool DriverControl::installed() { return false; }
juce::String DriverControl::installedVersion() { return {}; }
juce::String DriverControl::bundledVersion() { return {}; }
juce::File DriverControl::bundledDriver() { return {}; }
std::vector<VirtualDevice> DriverControl::devices() { return {}; }
bool DriverControl::setDevices (const std::vector<VirtualDevice>&, juce::String& error) { error = "windows: use a virtual cable (vb-cable ...) as the device"; return false; }
bool DriverControl::install (juce::String& error) { error = "windows: umleitung has no driver of its own; install a virtual cable (vb-cable ...)"; return false; }
bool DriverControl::uninstall (juce::String&) { return true; }
} // namespace um
