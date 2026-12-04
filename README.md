# Tongval

An app that teaches Dutch from zero to B1, speaks every word, sentence and conversation aloud with a
neural Dutch voice, and listens when you say it back. Made for macOS first; Windows and Linux builds run the same
course (see [Windows and Linux](#windows-and-linux)).

    ./build.sh        # macOS: builds and installs /Applications/Tongval.app (a running Tongval is quit and reopened)
    tests/run.sh      # the whole test suite, on a throw-away profile

Downloads: the **build** workflow on GitHub Actions makes a Mac app (zip), a Windows installer and a Linux AppImage
+ .deb on every push (open a run, scroll to Artifacts).

## What is in it

| Part | What it does |
|---|---|
| **Vandaag** (Today) | greeting, next lesson, cards due for review, week chart, word of the day, a new story when one unlocks |
| **Cursus** (Course) | Lesson 0 + 42 lessons in seven blocks (Klank A0 · Ritme A1 · Groove A1–A2 · Modulatie A2 · Feedback A2–B1 · Resonantie B1 · Live B1: Amsterdam after dark — the bar, the scene, your music, art and installations, technical talk, after the club). The map is a Mondrian painting: every finished lesson gets its colour. Lessons unlock one after another (or all at once in Settings). |
| **Lesson 0** | Sounds and spelling for absolute beginners: vowels, diphthongs, consonants + stress. Sound cards read slowly, a rule card, an ear test on minimal pairs, a few words to spell. |
| **A lesson** | A · Woorden: 14–18 new words (intro card, match the pairs, hear/read/type). B · Grammatica: explanation + a table whose Dutch cells speak when clicked. C · Zinnen: build each sentence on a step sequencer (the steps light up as it is read), dictation, listening, saying it aloud. D · Gesprek: listen to a two-voice conversation with the spoken word highlighted, then play speaker B yourself. |
| **Herhalen** (Review) | spaced repetition (SM-2-like: 1, 3, 8, 21, 57… days; a miss comes back tomorrow). Extra practice on the weakest cards when nothing is due. |
| **Klanklab** (Sound lab) | 17 sounds English speakers find hard: how to make it, words, minimal pairs, a 10-round ear test, repeat-after-me. |
| **Verhalen** (Stories) | 15 graded stories that unlock with the lessons. Tap a word for its translation, or have the story read aloud with karaoke highlighting. |
| **Woordenboek** | every word of the open lessons, searchable in Dutch or English, with memory strength and ♪ play counts |
| **Instellingen** | app language (automatic: English until block 1 is done, then Dutch · English · Nederlands), voice A / voice B, speed, daily goal, speaking exercises on/off + microphone test, auto-read, sound effects, theme, unlock all, export / import / erase progress |
| Header and footer strips | the pages, an oscilloscope that moves while the app speaks (orange) or listens (red), the daily goal as the line under the header; day streak, XP and today's XP in the footer |
| **Spreekbuis** link | words you played in your music with the Spreekbuis plug-in show a ♪ count and give listening XP (1 per 5 plays, at most 30 a day). Read at launch from `~/Library/Application Support/Spreekbuis/plays.json`. |

Speaking is always optional. Every speaking exercise has a way out: "skip speaking for an hour" in the sentence
rounds, "type this line instead" in the conversation, and a switch in Settings.

## Voice

The course is pre-rendered with **Voxtral TTS** (`nl_female`, and `nl_male` for speaker B) into
`~/Library/Application Support/Tongval/voice/<engine>-<voice>/<sha1>.m4a` with word timings beside each clip.
Playback order for a string: the chosen (or best) cached voice → any other cached voice (Piper `pim` / `nathalie`)
→ the best installed Apple Dutch voice. An Apple voice picked by name in Settings is used as picked. (Until app 1.1
the neural cache spoke the course whatever was picked. A profile from before that keeps what it was hearing: its
pickers are set back to automatic once, and Settings shows a note with a button to use the picked voices after all.)

    tools/render-voice.sh voxtral nl_female            # render what is missing (run after adding content)
    tools/render-voice.sh voxtral nl_male
    tools/render-voice.sh piper nl_NL-pim-medium       # Piper is also the length reference, render it first
    tools/render-voice.sh --verify voxtral nl_female   # re-measure existing clips, redo any that ramble or are cut short

Voxtral occasionally rambles on one-syllable input ("het" → ten seconds of invented speech). The renderer measures
every take against the Piper clip of the same string, retries, and when no take is acceptable leaves the string to
the next voice (listed in `_skipped.json` in the voice folder) instead of caching a bad clip. Details, the engine
comparison and install lines: [VOICES.md](VOICES.md).

## Microphone and speech recognition

Speaking exercises use Apple's Dutch recogniser (`SFSpeechRecognizer`, nl-NL; on this Mac it can also run on
device, which the app uses when there is no internet). macOS asks for **Microphone** and **Speech Recognition**
permission the first time; Instellingen → Spreekoefeningen → *test* is the quickest place to trigger and check it.
`build.sh` signs the app with the Apple Development identity in the keychain so the permission survives rebuilds.
When listening fails the app says why (permission refused, no microphone, recogniser unavailable) in the app's
language and offers typing or skipping.

## Where things live

    web/                 the course: index.html, style.css, app.js (engine + all views)
    web/data/            units_1–4.js (42 lessons), lesson0.js, sounds.js, stories.js — format in SCHEMA.md
    mac/main.swift       native shell: WKWebView, voice cache player, Apple voice fallback, recogniser, progress file
    tools/               render-voice.sh, render_cache.py, extract-strings.js (+ the engines' venvs, not in git)
    tests/               run.sh, data.test.js, lib.js, e2e-*.js, persist.check.js
    build.sh             build + sign + install

Progress: `~/Library/Application Support/Tongval/progress.json`, saved after every change and once more on quit,
with one backup per day in `backups/`. Export / import in Settings writes and reads the same JSON.

## Adding content

Follow `web/data/SCHEMA.md` (English notes inside grammar tables go in `{braces}`: shown, never spoken), then

    node tests/data.test.js                      # structure + what is missing from the voice cache
    tools/render-voice.sh piper nl_NL-pim-medium && tools/render-voice.sh voxtral nl_female && tools/render-voice.sh voxtral nl_male
    ./build.sh

New interface text goes through `L(nl, en)` in `app.js`.

## Tests

`tests/run.sh` builds the app and runs it invisibly and muted on a temporary profile (`TONGVAL_HOME`), driving
the real page through the same clicks and keys a learner uses. The microphone is scripted, so no permission
prompt appears. Screenshots and logs go to `tests/out/`.

| Run | Checks |
|---|---|
| `data` | data files against the schema; every speakable string is in the render list; every string has a clip + timings in every cached voice, none rambling or cut short |
| `course` | engine functions; empty-profile home; Lesson 0; locking; all 42 lessons × words / grammar / sentences / conversation, with right, wrong and keyboard answers; microphone errors and the typing fallback; review scheduling; sound lab; stories; dictionary; every setting; export / import / erase; which voice really played each string and for how long |
| `second` | relaunch: progress restored, daily backup, Spreekbuis ♪ counts and capped XP counted once, a change made just before quitting is saved |
| `voices` | fallback chain on real files: Voxtral → Piper → Apple; empty cache; an unreadable clip; a 1.0 profile with Apple voices picked |
| `scope` | oscilloscope and goal bar animate |
| `profile` | (manual) opens a copy of your real profile with the fresh build and reports what you would see; nothing is written back |
| `speech` | (manual) Apple's recogniser on the app's own clips, scored like a speaking exercise — needs the Speech Recognition permission |

## Windows and Linux

The course is the same web app (`web/`); on Windows and Linux it runs in a small Rust shell (`desktop/`, built with
[Tauri](https://tauri.app)) that uses the system's web view (WebView2 / WebKitGTK) and does what the Mac app's Swift
shell does, the way each system does it:

| | macOS (`mac/main.swift`) | Windows (`desktop/`) | Linux (`desktop/`) |
|---|---|---|---|
| neural voice cache | AVAudioEngine | decoded in Rust, played by the page | same |
| fallback voice | Apple voices (AVSpeechSynthesizer) | Windows voices (Windows.Media.SpeechSynthesis), with word highlights. Add a Dutch voice: Settings → Time & language → Speech → Add voices → Nederlands | espeak-ng (`sudo apt install espeak-ng`), no word highlights |
| listening | SFSpeechRecognizer nl-NL | Vosk, offline (libvosk ships with the app; the 39 MB Dutch model `vosk-model-small-nl-0.22` downloads on first use) | same as Windows |
| progress | `~/Library/Application Support/Tongval/` | `%APPDATA%\Tongval\` | `~/.local/share/Tongval/` |
| voice cache | `…/Tongval/voice/` | `%APPDATA%\Tongval\voice\` | `~/.local/share/Tongval/voice/` |

Progress files are the same format everywhere (Settings → Export / Import moves them between computers), with the
same daily backups. `TONGVAL_HOME`, `TONGVAL_VOICE` and `TONGVAL_PLAYS` work as on the Mac.

Differences: speaker B, when only one neural voice is rendered, is played a little higher *and* a little faster
(the Mac shifts the pitch only). The Mac's in-app test scenarios (`tests/run.sh course` etc.) drive the Mac app;
the Windows/Linux shell has smaller checks (`--tts`, `--decode`, `--recognize`, `TONGVAL_SMOKE=1`) that CI runs.

### Linux

Install the AppImage (`chmod +x Tongval_*.AppImage`, run it) or the .deb (`sudo apt install ./tongval_*.deb`, which
pulls in espeak-ng). For the fallback voice install `espeak-ng`; for the neural voices, render the cache with Piper (it runs on Linux;
set up `tools/venv` as in VOICES.md, and have ffmpeg) into the Linux folder:
`TONGVAL_VOICE=~/.local/share/Tongval/voice tools/render-voice.sh piper nl_NL-pim-medium`.
The microphone needs PulseAudio/PipeWire (ALSA default input).

### Windows

Run `Tongval_<version>_x64-setup.exe` (per-user install, no admin). Allow microphone access for desktop apps
(Settings → Privacy & security → Microphone) for the speaking exercises.

### Building the Windows / Linux app

Rust (stable) and Node, then:

    cd desktop
    # libvosk: unzip vosk-win64-0.3.45.zip / vosk-linux-x86_64-0.3.45.zip (github.com/alphacep/vosk-api releases)
    # into desktop/vosk/ (libvosk.dll + its MinGW DLLs, or libvosk.so); without it the app runs, minus listening
    npx @tauri-apps/cli@2 build      # installers in desktop/target/release/bundle/

Linux first needs `sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libasound2-dev`.

## Credits and licences

Tongval (code and course) is MIT licensed (`LICENSE`).

- Fonts: Inter by Rasmus Andersson and IBM Plex Mono by IBM, both SIL Open Font License 1.1
  (`web/fonts/Inter-OFL.txt`, `web/fonts/IBMPlexMono-OFL.txt`).
- App icon glyph: Septambres Neau by aliceffekt (Devine Lu Linvega), made with FontStruct, CC BY-SA 3.0
  (`web/fonts/septambres-LICENSE.txt`).
- Voices: no voice model and no rendered audio is included. `tools/` renders the cache on your computer with the
  engines described in `VOICES.md`; each keeps its own licence (some, like Voxtral, are non-commercial).
- Windows/Linux shell: Tauri (MIT/Apache-2.0), symphonia, cpal and the other crates in `desktop/Cargo.toml`;
  libvosk (Apache 2.0, Alpha Cephei) ships with the Windows/Linux builds; the Vosk Dutch model downloads on first use.

## Requests

The sentences this app was built from are in [REQUESTS.md](REQUESTS.md).
