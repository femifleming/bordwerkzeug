# putz

A cleaner for the Mac, with a page that shows what starts with your mac and what came in through downloads.
macOS 12 or newer, Apple silicon and Intel. For Windows and Linux see [`cross/`](cross/README.md).

`brew install --cask femifleming/tap/putz`, or `putz-macOS.zip` from the [releases](https://github.com/femifleming/bordwerkzeug/releases).

Looking never removes anything. Each page first shows what it found, and putz asks before anything goes.

## Pages

| | page | what it does |
|---|---|---|
| hc0 | health | the disk, memory and what there is to do |
| cl1 | clean | caches, logs, browsers and developer files. **analyse** lists them, **clean** removes what you ticked |
| un2 | uninstall | an app together with what it left in your library |
| st3 | startup | what starts when you log in or boot |
| dk4 | disk | the largest folders and files, and the ones not opened for long |
| dp5 | duplicates | the same file more than once |
| or6 | leftovers | files of apps that are gone |
| mt7 | tune | maintenance jobs of macOS itself |
| dr8 | drives | clutter on external drives |
| bk9 | backups | old Time Machine backups, local snapshots, iPhone backups. The newest backup always stays |
| sc10 | security | below |
| se11 | settings | erase or move to the bin, folders never to touch, the look, short help |

Some folders are closed to every app until you allow them: *settings > open settings*, then switch on putz under Full Disk Access.

## Security

putz is not an antivirus. It doesn't know malware by sight and it doesn't block anything. macOS has its own protection for that
(Gatekeeper, XProtect); the page shows if the parts you can switch off are on.

- **startup**: every item that starts with your mac, who signed it, and what is odd about it.
- **downloads**: apps, installers and scripts in your downloads folder, where they came from and what Gatekeeper says of them.
- **watch**: off until you switch it on. While putz is open, macOS tells it when a file lands in downloads or in the folders things start from.
  If it is an app, an installer, a script or a startup item, you get a notice. The watch only reports, and it stops when you close putz.
- **put aside**: a startup item or a download moves into putz's own folder after you confirm, and putz writes down where it was. Nothing is
  deleted. **restore**, on the *put aside* tab, puts it back, and never over a file that is there now. The folder is
  `~/Library/Application Support/putz/quarantine`; a put-aside download has `.putaside` at the end of its name, so it doesn't open.
- **check a link**: paste a link and putz says what is odd in how it is written, for instance that the real site is not the one it seems to be.
  The link is read on your mac. It is never opened, looked up or sent. A link with nothing odd in it can still be a bad one.
  You can also open a list of bad sites you have (one per line, or a hosts file); then links and downloads from those sites are marked.
  putz has no list of its own and doesn't fetch one.

## Building and checking

`./build.sh` makes `build/putz.app` (Xcode command line tools).
`build/putz.app/Contents/MacOS/putz --guardtest` runs the safety checks, only on files it makes itself.
