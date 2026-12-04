// umleitung on Windows — opening the app again while it runs brings its window back through JUCE's single-instance
// message (App::anotherInstanceStarted); there is no dock to click.
#include "../Reopen.h"

namespace um
{
void onAppReopen (std::function<void()>) {}
} // namespace um
