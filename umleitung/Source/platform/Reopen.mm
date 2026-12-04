#include "Reopen.h"
#import <AppKit/AppKit.h>
#include <objc/runtime.h>

namespace um
{
namespace { std::function<void()>& reopenFn() { static std::function<void()> f; return f; } }

static BOOL umShouldHandleReopen (id, SEL, NSApplication*, BOOL)
{
    if (reopenFn()) reopenFn()();
    return NO;   // handled: AppKit has nothing else to do
}

void onAppReopen (std::function<void()> showWindow)
{
    reopenFn() = std::move (showWindow);
    id delegate = [NSApp delegate];
    if (delegate == nil) return;
    const SEL sel = @selector (applicationShouldHandleReopen:hasVisibleWindows:);
    // JUCE's delegate class is made at run time and has no such method; replace it if a later JUCE adds one
    class_replaceMethod ([delegate class], sel, (IMP) umShouldHandleReopen, "c@:@c");
}
} // namespace um
