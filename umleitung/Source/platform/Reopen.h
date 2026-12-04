#pragma once
// umleitung — the window comes back when the app is opened again: a click on its dock icon, or opening it from
// Finder / Spotlight / Launchpad while it is already running (closing the window only hides it while the menu bar
// item is on, and JUCE's app delegate does nothing on a reopen).
#include <functional>

namespace um
{
/** call once the app is running (the app delegate exists); the function runs on the message thread */
void onAppReopen (std::function<void()> showWindow);
} // namespace um
