# Bordwerkzeug

The tool kit carried on board: the utilities, apart from the instruments. Every app here wears the look of
Luftlinie (three flat fields, ink type, one orange; Inter and IBM Plex Mono); the brief is in
[`kit/LOOK.md`](kit/LOOK.md).

| | what it is | made with |
|---|---|---|
| [`flugschreiber/`](flugschreiber) | notes, a planner, and everything for applying to residencies, grants and open calls (Mac; Windows and Linux in `flugschreiber/desktop`) | Swift + WKWebView; Rust / Tauri |
| [`umleitung/`](umleitung) | audio router: apps, devices and plug-ins wired together, virtual devices, system EQ | C++ / JUCE, CoreAudio driver |
| [`putz/`](putz) | a cleaner: caches, leftovers, duplicates, startup items (Mac; Windows and Linux in `putz/cross`) | Swift / SwiftUI; C++ / JUCE |
| [`tongval/`](tongval) | a Dutch course that speaks, A0 to B1 | Swift + WKWebView |
| [`wirewood/`](wirewood) | learning to code for sound, hardware and small languages (Mac; Windows and Linux in `wirewood/desktop`) | Swift + WKWebView; Rust / Tauri |
| [`warteschleife/`](warteschleife) | music player that sorts the Music library by bpm, genre, label and vibe, sends playlists back to it, and plays radio (Mac only) | Swift + WKWebView, Rust |
| [`kit/`](kit) | the look: brief, fonts, reference screenshots | |

Each app builds on its own from its folder (see its README): no shared build, no shared code beyond the fonts.

## Getting them

Each app has its own releases here, tagged `<app>-v<version>` (for example `tongval-v1.2.0`), built by its own
workflow in `.github/workflows`. On a Mac with Homebrew:

```
brew install --cask femifleming/tap/flugschreiber
brew install --cask femifleming/tap/umleitung
brew install --cask femifleming/tap/putz
brew install --cask femifleming/tap/tongval
brew install --cask femifleming/tap/wirewood
```

The apps are signed ad hoc, not notarised; the casks clear the download quarantine so they open.

## Licences

Per folder, where a `LICENSE` file says so: `tongval/` and `wirewood/` are MIT, `putz/` is AGPL-3.0 (as in the
faltung suite it came from). The fonts in `kit/fonts` are under the SIL Open Font License (texts next to them).
