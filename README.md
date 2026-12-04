# Bordwerkzeug

The tool kit carried on board: the utilities, apart from the instruments. Every app here wears the look of
[Luftlinie](https://github.com/femifleming/luftlinie) (three flat fields, ink type, one orange; Inter and IBM Plex
Mono); the brief is in [`kit/LOOK.md`](kit/LOOK.md).

| | what it is | made with |
|---|---|---|
| [`flugschreiber/`](flugschreiber) | notes, and everything for applying to residencies, grants and open calls | Swift + WKWebView |
| [`umleitung/`](umleitung) | audio router: apps, devices and plug-ins wired together, virtual devices, system EQ | C++ / JUCE, CoreAudio driver |
| [`putz/`](putz) | a cleaner for the Mac: caches, leftovers, duplicates, startup items | Swift / SwiftUI |
| [`tongval/`](tongval) | a Dutch course that speaks, A0 to B1 | Swift + WKWebView |
| [`wirewood/`](wirewood) | learning to code for sound, hardware and small languages | Swift + WKWebView |
| [`kit/`](kit) | the look: brief, fonts, reference screenshots | |

Each app builds on its own from its folder (see its README): no shared build, no shared code beyond the fonts.
