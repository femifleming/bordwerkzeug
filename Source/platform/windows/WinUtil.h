#pragma once
// umleitung on Windows — processes and their apps: a process's executable, its app id (umleitung's "bundle id" on
// Windows: the executable's file name, lower case, no spaces: "chrome.exe"), the app's name (the executable's file
// description: "Google Chrome"), and a snapshot of every process with its parent (Chrome's helpers are its children,
// and process loopback captures a whole process tree).
#include <juce_core/juce_core.h>
#include <vector>

namespace um::win
{
struct Proc { unsigned long pid = 0, parent = 0; juce::String exeName; };
std::vector<Proc> processSnapshot();
juce::String exePathOf (unsigned long pid);
juce::String appIdFor (const juce::String& exePathOrName);
juce::String appNameFor (const juce::String& exePath);
/** COM on this thread (apartment threaded on the message thread, multithreaded elsewhere), once */
void ensureCom (bool mta = false);
juce::String fromWide (const wchar_t*);
} // namespace um::win
