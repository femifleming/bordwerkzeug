<p align="center"><img src="app/icon.png" width="128" alt=""></p>
<h1 align="center">warteschleife</h1>

A music player for macOS that sorts the songs of the Music app by bpm, genre, label and vibe, makes playlists from them, and sends the playlists back to Music, from where they sync to the iPhone.

- **library, favourites**: choose bpm, genre, vibe, label; keep the choice as a smart playlist. Right click a song to queue it, put it in a playlist, or correct its bpm and genre.
- **playlists**: smart ones follow their rules, fixed ones stay as they are. Send to Music puts them in a folder there named "warteschleife"; sending again fills the same playlist anew.
- **playing, visuals**: shuffle by artist or by tempo, repeat, queue, eight visualizers.
- **setup**: listen to the songs for bpm and vibe (on this computer), look up labels at Bandcamp, MusicBrainz and, with a token, Discogs.

The music files are never changed. Everything the app learns is in `~/Library/Application Support/warteschleife`.

Build with `./build.sh`, build and install with `./build.sh install`. Needs the Xcode command line tools, macOS 14 or later. Tests: `node --test tests/core.test.mjs`; `tests/*.swift` say at the top how to run them.
