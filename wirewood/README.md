# Wirewood

A workbench for learning to write code for sound and hardware, from zero: JavaScript first, then Forth, PostScript,
Uxntal, C and C++, Lua, assembly; your own grid engine and Teletype-style firmware, synth voices, VST plug-ins,
microcontroller boards, Lunetta CMOS circuits, the SP-1, the ER-301, DSP, spatial audio, physical modelling and more.
26 modules ("tracks") of short lessons, each step checked as you go, on a board with one row per module.

Wirewood lives in `wirewood/` of [github.com/femifleming/bordwerkzeug](https://github.com/femifleming/bordwerkzeug),
the Bordwerkzeug tool kit, and wears that suite's Luftlinie look ([`../kit/LOOK.md`](../kit/LOOK.md)).

The lessons are plain web pages (`web/`). A small native shell shows them and runs the real tools a web page can't:
compilers, gforth, Ghostscript, uxn, LuaJIT, avr-gcc / arm-none-eabi-gcc, arduino-cli, the SP-1 over USB serial, and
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
  (`sudo apt install ./wirewood_*.deb`).

Your progress is saved in `progress.json` in the app's data folder (macOS `~/Library/Application Support/Wirewood`,
Windows `%APPDATA%\Wirewood`, Linux `~/.local/share/Wirewood`); what you make goes in `Documents/Wirewood`.

## The tools the lessons use

Nothing is bundled: Wirewood finds what is installed and says how to get what isn't. Many modules (keys, signal,
circuit, cmos, bodies, space, spectra, neural, radio, tongue, ship...) need nothing at all.

| module needs | macOS | Windows | Linux (Debian/Ubuntu) |
|---|---|---|---|
| C / C++ (iron, plug, pixels, lisp, orca, teletype...) | `xcode-select --install` | LLVM (`winget install LLVM.LLVM`) + Visual Studio Build Tools, or MSYS2 gcc | `sudo apt install clang` (or gcc) |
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
make test                 # the engines' checks, in node (any OS)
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

`docs/TRACKS.md` is the brief: who the learner is, the lesson format, the benches, and every `ww.api` request.

## Credits and licences

Wirewood is MIT licensed (`LICENSE` in this folder).

- Fonts: [Inter](https://rsms.me/inter/) and [IBM Plex Mono](https://github.com/IBM/plex), both SIL Open Font
  License 1.1 (`web/fonts/*-OFL.txt`).
- Short excerpts of other people's code are quoted in some lessons to read and learn from, each marked with where it
  comes from and its licence: Mutable Instruments / Émilie Gillet (MIT), Peter Blasser's shbobo (MIT), the Wingie2
  firmware by Meng Qi (GPLv3, a few lines of pin setup quoted from wingie-alt). They keep their own licences.
- The Tauri shell uses [Tauri](https://tauri.app) (MIT / Apache-2.0) and the crates listed in `desktop/Cargo.toml`.
