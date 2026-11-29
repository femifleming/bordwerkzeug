<p align="center"><img src="Resources/icon.png" width="96"></p>

# umleitung

**umleitung** routes, processes and records the Mac's sound. It captures any app, or the whole Mac, and runs it through effects and your
plug-ins to any output, to a virtual device other apps can use, or to a recorder. It does the jobs of Audio Hijack, Loopback and eqMac in
one app. macOS 14.2 or later, Apple silicon.

<p align="center"><img src="docs/img/umleitung-0-sessions.png" width="760"></p>

**Install:** `brew tap femifleming/tap && brew install --cask femifleming/tap/umleitung`, or download `umleitung-macOS.zip` from the
[releases](https://github.com/femifleming/umleitung/releases) and drag `umleitung.app` to Applications.

**Manual:** [umleitung Manual.pdf](docs/umleitung%20Manual.pdf) (also attached to every release).

Until 1.0.1 umleitung was part of the [faltung](https://github.com/femifleming/faltung) suite. Since **1.1** it has its own repository,
with its history, and the look of [Spreekbuis](https://github.com/femifleming/spreek): dark paper, rounded cards, orange for whatever is
on or selected.

## What it does

- **Sessions**: blocks wired on a canvas. Drag them in from the library on the right (drop an effect onto a wire to put it into that wire),
  or start from a template.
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
git clone --recursive https://github.com/femifleming/umleitung.git    # (or: git submodule update --init)
cd umleitung
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build --target umleitung
```

JUCE 9.0.5 is a submodule (`JUCE/`); `-DUMLEITUNG_JUCE=path` uses another copy.

## Checks

- `umleitung_engine_test`: the engine offline (routing, channels, the eqs and their accuracy, dynamics, loudness, recorder, plug-ins).
- `umleitung_live_check`: the engine on the Mac's real CoreAudio, through BlackHole (silent).
- `umleitung_host_check`: devices, aggregates, rates, taps (needs BlackHole).
- `driver/umleitung_driver_test`: the driver, loaded in-process with a fake host (nothing installed).
- `umleitung.app/Contents/MacOS/umleitung --screenshots <dir> [--demo | --demo-live]`: a picture of every page.

GitHub Actions builds and checks every push. A `v*` tag publishes a release with `umleitung-macOS.zip` and the manual. To make the manual
again, run `python3 docs/make_manual.py --shots`: it takes new pictures from the built app, then prints the PDF with Chrome.

## Source

- `Source/engine`: the model, dsp, engine and plug-in host.
- `Source/platform`: CoreAudio, and the driver's control.
- `Source/ui`: the pages.
- `driver/`: the AudioServerPlugIn.
- `third_party/faltung_ui`: umleitung's own copy of the controls, drawn in the Spreekbuis look (its `sb` palette).

## Licence

GNU Affero General Public License v3 (see [LICENSE](LICENSE)). JUCE under its own licence.
