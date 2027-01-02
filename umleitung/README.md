<p align="center"><img src="Resources/icon.png" width="96"></p>

# umleitung

**umleitung** routes, processes and records your computer's sound. It captures any app, or the whole system, and runs it through effects
and your plug-ins to any output, to a virtual device other apps can use, or to a recorder. It does the jobs of Audio Hijack, Loopback and
eqMac in one app. **macOS** 11 or later, Apple silicon and Intel (capturing apps and the system needs 14.2), and since 1.2 **Windows** 10 2004 or later and **Linux** with PipeWire: the same
app, the same pages and the same engine; only the layer that talks to each system's audio is its own.

<p align="center"><img src="docs/img/umleitung-0-sessions.png" width="760"></p>

**Install** (everything is on the [releases](https://github.com/femifleming/bordwerkzeug/releases) page, under the releases named umleitung):

- **macOS:** `brew tap femifleming/tap && brew install --cask femifleming/tap/umleitung`, or download `umleitung-macOS.zip` and drag
  `umleitung.app` to Applications.
- **Windows** (10 version 2004 or later, 64-bit): `umleitung-Windows-setup.exe` (an installer), or `umleitung-Windows.zip` (unzip and
  run `umleitung.exe`). For virtual devices, install a virtual cable as well (see below).
- **Linux** (x86_64, PipeWire with WirePlumber: Ubuntu 22.04+ (on 22.04 switch to WirePlumber and pipewire-pulse first), Fedora 34+, Debian 12+, Arch …): `umleitung-x86_64.AppImage`
  (`chmod +x` it and run it), or `umleitung-Linux-x86_64.tar.gz` (run `umleitung/umleitung`, or `umleitung/install.sh` for a launcher
  entry). The tarball needs PipeWire's client library and the usual X11 / ALSA / FreeType libraries: on Ubuntu / Debian
  `sudo apt install libpipewire-0.3-0 libfreetype6 libfontconfig1 libx11-6 libxext6 libxrandr2 libxinerama1 libxcursor1 libxi6 libasound2t64`
  (`libasound2` before Ubuntu 24.04). The AppImage carries everything but PipeWire's client library, which has to be the system's.

**Manual:** [umleitung Manual.pdf](docs/umleitung%20Manual.pdf) (also attached to every release).

Until 1.0.1 umleitung was part of the [faltung](https://github.com/femifleming/faltung) suite. From **1.1** it had its own repository,
with its history. Since **1.3** it lives in the tool kit [bordwerkzeug](https://github.com/femifleming/bordwerkzeug) (history kept) and wears the Bordwerkzeug look: three flat fields and hairlines, Inter and IBM Plex Mono, a header strip
with the pages as tabs and a footer strip, rows instead of buttons, boards instead of tables, one orange for whatever is selected.

## What works where

The pages, the blocks, the effects, the eqs, the meters and the recorder are the same everywhere. What differs is what each system lets an
app do with its sound:

| | macOS | Windows | Linux (PipeWire) |
|---|---|---|---|
| capture an app (and its helper processes) | yes (process taps) | yes (process loopback of its process tree) | yes (its streams, linked in the PipeWire graph) |
| silence the app where it plays while it's captured | yes | **no**: Windows plays the original too (send the app to a virtual cable or a device you don't listen to: Settings > System > Sound > Volume mixer) | yes (its stream is moved to a silent sink while captured) |
| capture the whole system | yes | yes (everything but umleitung itself) | yes (every app stream but umleitung's) |
| ... apart from apps you leave out | yes | **no**: Windows can leave out one process tree, and that is umleitung's own | yes |
| input devices, any output device, many at once on one clock | yes (an aggregate device, drift compensation) | yes (the clock device's thread; the others through drift-compensating resamplers, bit for bit while the clocks agree) | yes (PipeWire runs them on one clock) |
| virtual devices | yes (umleitung's own driver) | **no** of its own (a virtual device is a kernel driver): use a virtual cable such as [VB-CABLE](https://vb-audio.com/Cable/), VoiceMeeter or Virtual Audio Cable; umleitung routes to and from it like any device | yes, without a driver: PipeWire nodes umleitung makes (kept in `~/.config/pipewire/pipewire.conf.d/umleitung-devices.conf`); they can't be hidden from other apps |
| system eq (everything through the hi-fi eq) | yes | yes, but Windows plays the original too: set Windows' output to a virtual cable or an unused device and choose your speakers as the eq's output | yes |
| plug-ins | VST3, Audio Units | VST3 | VST3, LV2 |
| recorder, meters, sessions on a timer | yes | yes | yes |
| sample rate / buffer | the clock device's, or chosen | the clock device's (each stream converted to it by Windows), or chosen | PipeWire's graph rate (a chosen rate is asked for; PipeWire decides) |
| menu bar / tray item | menu bar | notification area | system tray (where the desktop has one) |
| a device's own volume | yes | yes | left to the desktop's mixer |
| the default devices | follows them | follows them | follows them |

## What it does

- **Sessions**: blocks wired on a canvas. Drag them in from the library on the right (drop an effect onto a wire to put it into that wire),
  or start from one of the 59 presets (right side, **presets**: filter, double-click), and save your own.
  One session runs at a time: starting one stops the other. The system eq can run beside it.
  - **Sources:** an app (or several; background processes too), the whole system (apart from the apps you leave out), an input device (any
    channels), a test tone, a file.
  - **Effects:** volume, a 10- or 31-band graphic eq, a parametric eq, VST3 / Audio Unit plug-ins, a channel matrix, delay, leveler, gate,
    limiter, speaker alignment.
  - **Outputs:** any device or virtual device, a recorder (wav / aiff / flac, 16 / 24 / 32-bit float, any number of channels, name patterns,
    a new file every n minutes, a maximum length, pause while silent), meters.

  An app routed on to your speakers is muted where it normally plays, so you hear only the processed sound. Sessions can run on a timer.
  Every session runs on one clock: a private aggregate device of everything they use, with drift compensation.
- **System eq**: everything the Mac plays, through a hi-fi eq made for tuning speakers.
  - **Modes:** basic, 10-band, 31-band, parametric, room correction (imports from Room EQ Wizard, Equalizer APO and AutoEQ), and speakers
    (trim, delay to a fraction of a sample, polarity).
  - **Exact faders:** the overlapping bells are solved, so +6 on every fader is +6.00 dB, not +8.9.
  - **Exact filters:** minimum or linear phase, to a hundredth of a dB.
  - **The curve:** the stage you edit is drawn bold, with each band's shape filled in. A thin line shows everything you hear.
  - **Also:** presets, and an eq remembered per output device.
- **Virtual devices**: umleitung's own driver publishes devices with any name and 1–256 channels, each with its own routing session.
- **Meters**: a meter bridge, needle vu meters, loudness (EBU R128), spectrum, spectrogram, stereo field with correlation, and a scope,
  for any block.
- **Recordings**, **plug-ins** (scanned in a child process, so one that crashes doesn't stop the scan), **settings**, and a menu-bar item.

## Building

```
git clone --recursive https://github.com/femifleming/bordwerkzeug.git  # (or: git submodule update --init)
cd bordwerkzeug/umleitung
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release              # Windows: cmake -S . -B build -A x64
cmake --build build --target umleitung                                # Windows: add --config Release
```

JUCE 9.0.5 is a submodule (`JUCE/`); `-DUMLEITUNG_JUCE=path` uses another copy. Windows needs Visual Studio 2022 (MinGW isn't supported
by JUCE). Linux needs `libpipewire-0.3-dev` and JUCE's usual packages (`libasound2-dev libfreetype-dev libfontconfig1-dev libx11-dev
libxcomposite-dev libxcursor-dev libxext-dev libxinerama-dev libxrandr-dev libxrender-dev libxi-dev libglu1-mesa-dev`).

## Checks

- `umleitung_engine_test`: the engine offline (routing, channels, the eqs and their accuracy, dynamics, loudness, recorder, plug-ins).
- `umleitung_fifo_test`: the drift-compensating fifo Windows' streams meet through (bit for bit on one clock; clean at ±0.3 %).
- `umleitung --self-test [--require-audio] [--log file]`: the real app, headless, on the computer's real audio (Windows and Linux; what CI
  runs): a tone app it starts is captured by its process, the whole system, a virtual device (Linux), muting at the source (Linux), the
  recorder.
- `umleitung_live_check`: the engine on the Mac's real CoreAudio, through BlackHole (silent).
- `umleitung_host_check`: devices, aggregates, rates, taps (needs BlackHole).
- `driver/umleitung_driver_test`: the driver, loaded in-process with a fake host (nothing installed).
- `umleitung.app/Contents/MacOS/umleitung --screenshots <dir> [--demo | --demo-live]`: a picture of every page (drawn off screen: no
  window is shown, except with `--demo-live`).

GitHub Actions builds and checks every push on macOS, Windows and Linux. A `v*` tag publishes a release with `umleitung-macOS.zip`,
`umleitung-Windows-setup.exe`, `umleitung-Windows.zip`, `umleitung-x86_64.AppImage`, `umleitung-Linux-x86_64.tar.gz` and the manual. To make the manual
again, run `python3 docs/make_manual.py --shots`: it takes new pictures from the built app, then prints the PDF with Chrome.

## Source

- `Source/engine`: the model, dsp, engine and plug-in host.
- `Source/platform`: the macOS layer (CoreAudio, process taps, the aggregate engine, the driver's control); `Platform.h` says what each
  system can do.
- `Source/platform/windows`: WASAPI (endpoints, audio sessions, process loopback, one clock with drift-compensating fifos).
- `Source/platform/linux`: PipeWire (the graph mirrored, one filter node for the engine, links, null-sink virtual devices).
- `Source/platform/common`: the drift fifo.
- `packaging/`: the Windows installer (Inno Setup) and the Linux launcher entry.
- `Source/ui`: the pages.
- `driver/`: the AudioServerPlugIn.
- `Source/ui/Theme.h`, `Source/ui/Controls.h`: the look (Bordwerkzeug's): the palette, the two typefaces (`Resources/fonts`, both OFL),
  the motion, the controls, and what JUCE draws itself (menus, dialogs, text fields).

## Licence

GNU Affero General Public License v3 (see [LICENSE](LICENSE)). JUCE under its own licence.
