<p align="center"><img src="app/icon.png" width="128" alt=""></p>
<h1 align="center">warteschleife</h1>

A music player for macOS that sorts the songs of the Music app by bpm, genre, label and vibe, makes playlists from them, and sends the playlists back to Music, from where they sync to the iPhone.

- **library, favourites**: choose bpm, genre, vibe, label; keep the choice as a smart playlist. Right click a song to queue it, put it in a playlist, or correct its bpm and genre.
- **playlists**: smart ones follow their rules, fixed ones stay as they are. Send to Music puts them in a folder there named "warteschleife"; rekordbox gets an xml file to import.
- **radio**: stations of the world with the song on air and its cover, shortwave, recording.
- **playing, visuals**: crossfader with tempo and key, equaliser, lyrics, a vinyl page, a map that follows the song, visualizers and screensaver.
- **setup**: listen to the songs for bpm and vibe (on this computer), look up labels at Bandcamp, MusicBrainz and, with a token, Discogs. Colour themes are shared with the other bordwerkzeug apps. **help** there explains every page and the keys.

The music files are never changed, except by the tags page when you press save. Everything the app learns is in `~/Library/Application Support/warteschleife`.

Build with `./build.sh`, build and install with `./build.sh install`. Needs the Xcode command line tools, Rust with both Mac targets (`rustup target add aarch64-apple-darwin x86_64-apple-darwin`) and macOS 14 or later. Tests: `./check.sh`; `tests/*.swift` say at the top how to run them.

Licence: GPL-3.0-or-later. Inside are [hydra](https://hydra.ojack.xyz) (AGPL-3.0), [jassub](web/vendor/jassub/LICENSE) (MIT) and [rbxport](werk/vendor/rbx/LICENSING.md) (GPL-2.0-or-later); the fonts carry their own licences in `web/fonts`.
