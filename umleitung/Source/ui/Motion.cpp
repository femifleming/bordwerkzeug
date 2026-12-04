// umleitung — the system's "reduce motion" setting (macOS: Accessibility > Display; Windows: Settings > Accessibility >
// Visual effects > Animation effects). With it on, values and headlines simply appear: no flaps, no typewriter, no glides.
#include <juce_core/juce_core.h>

#if JUCE_MAC
 #include <CoreFoundation/CoreFoundation.h>
#elif JUCE_WINDOWS
 #ifndef WIN32_LEAN_AND_MEAN
  #define WIN32_LEAN_AND_MEAN 1
 #endif
 #include <windows.h>
#endif

namespace um::ui
{
bool systemReducesMotion()
{
   #if JUCE_MAC
    Boolean valid = false;
    const Boolean on = CFPreferencesGetAppBooleanValue (CFSTR ("reduceMotion"), CFSTR ("com.apple.universalaccess"), &valid);
    return valid && on;
   #elif JUCE_WINDOWS
    BOOL animations = TRUE;
    if (! SystemParametersInfoW (SPI_GETCLIENTAREAANIMATION, 0, &animations, 0)) return false;
    return animations == FALSE;
   #else
    return false;
   #endif
}
} // namespace um::ui
