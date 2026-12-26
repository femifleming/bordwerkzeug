# Wirewood

A workbench for learning to program, from nothing to expert, in one order that never uses what you haven't met. It
begins with your hands on the keyboard and a first line of JavaScript, and goes on to Python, TypeScript, Go and C, chips and
circuits, small languages, maths and sound, instruments and firmware of your own, training a language model, and the
services and agents around one.

46 modules, LESSONS lessons, each step checked as you go: you write or repair something, it runs, and the check looks at what
it did. If it's wrong it says what it saw. Every step has hints and a solution.

## The route

| stage | what's in it |
|---|---|
| first steps | keys, the terminal, a first language (JavaScript), git |
| the programmer | Python, TypeScript, the rest of JavaScript, git with others, algorithms with testing and debugging, Go |
| the machine | circuits, Lunetta CMOS, C and C++, assembly, Forth, microcontroller boards, the SP-1 |
| small languages | Lua, Forth inside out, Uxntal, PostScript, pixels, live-coded pictures (hydra), your own language, Lisp |
| maths and sound | linear algebra, calculus and chance, DSP, physical modelling, acoustics, loudspeakers and horns, amplifiers with tubes and transistors, hi-fi, spatial audio, radio |
| instruments | a grid engine, Teletype-style firmware, norns, plug-ins, the ER-301, forking firmware, releasing |
| learning machines | machine learning, networks for sound, a language model from counting to serving |
| services | web APIs and streaming, databases, infrastructure |
| AI systems | agents, serving models, evaluation and safety |
| the work | showing what you made, interviews |

Nothing is locked. The route is a suggestion that gives its reasons: each stop names what it leans on. It lives in
`web/core/path.js`, and `tests/path.test.mjs` checks that nothing asks for a later module and that no chapter is left out.

Wirewood lives in `wirewood/` of [github.com/femifleming/bordwerkzeug](https://github.com/femifleming/bordwerkzeug),
the Bordwerkzeug tool kit, and wears that suite's Luftlinie look ([`../kit/LOOK.md`](../kit/LOOK.md)). Under *colours* you
choose one of the colour sets it shares with Flugschreiber, dark, light or following the system.

The lessons are plain web pages (`web/`). A small native shell shows them and runs the real tools a web page can't:
compilers, Python, gforth, Ghostscript, uxn, LuaJIT, avr-gcc / arm-none-eabi-gcc, arduino-cli, the SP-1 over USB serial, and
JUCE plug-in builds.

| | shell | web view |
|---|---|---|
| macOS | `app/main.swift` (Swift, Cocoa) | WKWebView |
| Windows | `desktop/` (Rust, [Tauri](https://tauri.app)) | WebView2 |
| Linux | `desktop/` (Rust, Tauri) | WebKitGTK |

Both shells answer the same requests from the pages (`ww.api(name, args)` in `web/core/ww.js`): the Mac app through a
WebKit message handler, the Tauri app through `POST /__api` on its own `wirewood://` scheme.

## Install

Downloads for all three systems are on the suite's
[releases](https://github.com/femifleming/bordwerkzeug/releases), tagged `wirewood-v<version>`.

- **macOS**: `brew install --cask femifleming/tap/wirewood`, or `Wirewood-macOS.zip`: unzip and move `Wirewood.app`
  to Applications. It isn't notarised: the first time, right-click it and choose Open (or
  `xattr -dr com.apple.quarantine /Applications/Wirewood.app`; the cask does this for you).
- **Windows 10/11**: run `Wirewood_<version>_x64-setup.exe` (installs for your user, no admin rights). WebView2 is
  part of Windows; the installer fetches it on the rare system without it.
- **Linux** (x86_64): the `.AppImage` (`chmod +x Wirewood_*.AppImage` and run it) or the `.deb`
  (`sudo apt install ./Wirewood_*.deb`).

Your progress is saved in `progress.json` in the app's data folder (macOS `~/Library/Application Support/Wirewood`,
Windows `%APPDATA%\Wirewood`, Linux `~/.local/share/Wirewood`); what you make goes in `Documents/Wirewood`.

## The tools the lessons use

Nothing is bundled: Wirewood finds what is installed and says how to get what isn't. Many modules (keys, shell, signal,
types, gopher, circuit, cmos, bodies, hydra, acoustics, speakers, amps, hifi, space, spectra, neural, radio, tongue, ship...) need nothing at all: the terminal in
`shell` is a pretend computer, TypeScript's own compiler comes along, and Go runs in a small interpreter made for these lessons.

| module needs | macOS | Windows | Linux (Debian/Ubuntu) |
|---|---|---|---|
| C / C++ (iron, plug, pixels, lisp, orca, teletype...) | `xcode-select --install` | LLVM (`winget install LLVM.LLVM`) + Visual Studio Build Tools, or MSYS2 gcc | `sudo apt install clang` (or gcc) |
| Python 3 (python, algo, api, base, infra, agents, evals...) | `brew install python` | `winget install Python.Python.3.13` | part of the system |
| numpy, for maths; PyTorch too for learn and llm | `python3 -m pip install numpy torch` (in a virtual environment if pip asks) | same, with `py -m pip` | same |
| Forth (stack, chip) | `brew install gforth` | Gforth for Windows (gforth.org) | `sudo apt install gforth` |
| PostScript (paper) | `brew install ghostscript` | Ghostscript (`gswin64c`) | `sudo apt install ghostscript` |
| Lua (lua, norns) | `brew install luajit` | LuaJIT on PATH | `sudo apt install luajit libluajit-5.1-dev` |
| uxn | build uxnasm/uxncli/uxnemu from git.sr.ht/~rabbits/uxn | same (MSYS2) | same |
| boards / fork (sizes) | `brew install avr-gcc`, `brew install --cask gcc-arm-embedded` | Arm GNU Toolchain, AVR toolchain | `sudo apt install gcc-avr avr-libc gcc-arm-none-eabi` |
| real Arduino builds | Arduino IDE or arduino-cli | Arduino IDE or `winget install ArduinoSA.CLI` | arduino-cli on PATH |
| plug-ins (plug) | JUCE in `~/JUCE` (or `$JUCE_DIR`), CMake + Ninja | JUCE, CMake, VS Build Tools | JUCE, `sudo apt install cmake ninja-build g++` + JUCE's Linux deps |
| SP-1 (iron) | USB (`/dev/cu.usbmodem*`) | USB (COM port) | USB (`/dev/ttyACM*`; be in the `dialout` group) |

Plug-ins land where DAWs look without admin rights: macOS `~/Library/Audio/Plug-Ins`, Windows
`%LOCALAPPDATA%\Programs\Common\VST3`, Linux `~/.vst3` (VST3 only off the Mac).

The **er-301 units** module builds and emulates real ER-301 packages only in the Mac app (it uses the firmware trees,
the emulator and the module's own GCC set up on macOS); on Windows and Linux its lessons run in the simulator.
`--shot` (a screenshot of a page) is Mac-only too.

## Build

Everything here is run from `wirewood/`; the suite's workflow `.github/workflows/wirewood.yml` does the same on
every push and publishes the releases.

```sh
make test                 # the engines, the route, and the Python lessons, in node
```

**macOS app** (Xcode command-line tools):

```sh
make                      # build/Wirewood.app
make install              # copy it to /Applications
make selftest             # every lesson solved by its own solution, checked
make dev                  # the app reading web/ from this folder (edit a page, cmd-R)
```

**Windows / Linux app** (and macOS, for working on it): Rust (stable) and Node, then in `desktop/`:

```sh
npx @tauri-apps/cli@2 build        # installers in desktop/target/release/bundle/
cargo run --release -- --selftest stack   # the self-test, one module
```

Linux needs the WebKitGTK development packages first:
`sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf`.

The Tauri app takes the same flags as the Mac app: `--selftest [module]`, `--e2e [verify]`
(`WIREWOOD_SELFTEST_OUT=file` also writes the self-test to a file; `WIREWOOD_WEB=dir` serves the pages from there).

## Writing a module

`docs/TRACKS.md` is the brief: who the learner is, the lesson format, chapters, the benches, how a Python
step is checked and drawn, and every `ww.api` request.

## Credits and licences

Wirewood is MIT licensed (`LICENSE` in this folder).

- Fonts: [Inter](https://rsms.me/inter/) and [IBM Plex Mono](https://github.com/IBM/plex), both SIL Open Font
  License 1.1 (`web/fonts/*-OFL.txt`).
- The `types` module runs the [TypeScript](https://www.typescriptlang.org) compiler by Microsoft, Apache License 2.0
  (`web/vendor/typescript`, with its licence and notices).
- The deeper `plug` lessons compile against a small subset of the [CLAP](https://github.com/free-audio/clap) headers by
  Alexandre Bique, MIT (`web/tracks/plug/sim/clap/clap.h`, with its notice).
- The `hydra` module speaks the language of [Hydra](https://hydra.ojack.xyz) by Olivia Jack and contributors on a small engine
  written for these lessons; none of Hydra's own code (AGPL-3.0) is in it.
- Short excerpts of other people's code are quoted in some lessons to read and learn from, each marked with where it
  comes from and its licence: Mutable Instruments / Émilie Gillet (MIT), Peter Blasser's shbobo (MIT), the Wingie2
  firmware by Meng Qi (GPLv3, a few lines of pin setup quoted from wingie-alt). They keep their own licences.
- The Tauri shell uses [Tauri](https://tauri.app) (MIT / Apache-2.0) and the crates listed in `desktop/Cargo.toml`.
