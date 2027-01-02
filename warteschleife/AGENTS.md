# AGENTS.md: how to change warteschleife with a small context

Read this file first. Then open only the files a recipe names. Do not read whole big files: use `grep -n` for the anchor, then read about 40 lines around it (`sed -n 'A,Bp' file`).
Line numbers below are near, not exact, because files change. The grep anchor is what counts.

## what the app is
A music player for macOS over the user's Music library. It sorts songs by bpm, genre, label and vibe, makes smart playlists, and sends playlists to Music (and to a rekordbox xml). It also has radio, shortwave, films, pictures (visuals) and a tag workshop.
Three parts:
- `app/Sources/*.swift`: the Mac shell. A window with a web view, and a bridge for what only the Mac can do (Music, the library, the window).
- `werk/`: a Rust helper. It serves `web/` on 127.0.0.1, and does files, tags, rekordbox, films, downloads, web look-ups. Same on every system.
- `web/`: the interface. Plain ES modules and css, no build step, no framework.

## rules: never break these
- Never change or delete the user's Music library. Songs are never removed. Only playlists inside the Music folder "warteschleife" and favourites are written, and only when the user does it. One exception, in `MusicApp.swift`: a send puts songs Music took in during that send, from albums of fewer than three, into "<playlist> (singles)"; their old album is logged in `compiled.tsv`. In a test (`testScript != nil` in Swift) nothing goes to Music.
- Never write the rekordbox database. `master.db` is read only from a copy in the app's data folder (`werk/stamm/src/dj.rs`, `open_at`). Keep it that way.
- Never overwrite the user's files. Music files change only in the tag workshop, through `werk/stamm/src/tags.rs`, which keeps the old values and writes a copy first. Do not add other writes to music files.
- Tests only on copies of the data: always pass `--data <a copy>`. The real data is `~/Library/Application Support/warteschleife`; never point a test at it.
- `web/fonts/words` holds fonts that may not be handed on. They must stay out of every public build and out of any repo push.
- The look is rectangular: nothing slanted, nothing rotated, no skew, no rounded shapes in the interface. Pictures inside a canvas may move freely.
- No em dashes in text the user sees. Words in the interface are short, plain and lower case. Errors say what happened and what to do.
- Colours only from css variables: `--a --b --c` (fields), `--fa --fb --fc` (see-through fields, use these on pages), `--ink --dimink --rule --orange --on-orange --head --head-ink`.
- Requests to outside sites never carry a name, path or file name. New sites must be added to `HOSTS` in `werk/grund/src/lib.rs`.
- Do not open `werk/vendor/` (about 100 000 lines of rekordbox code). Use it only through `werk/stamm/src/dj.rs`.
- Do not run `./build.sh install` and do not commit or push unless the user asks.

## read only this much
- Each recipe below lists its files. Open those, nothing else.
- For a big file (over 200 lines) grep the anchor and read 40 lines around it. Never read `app.js`, `visuals.js` or `main.swift` whole.
- If you need an API, the short list is in `docs/CONTRACT.md` under "Page modules" and "Helper" (45 lines). Its ownership table is old; ignore it.
- One change at a time. Check it (see "checks") before the next one.

## map: app/ (swift, the Mac shell)
| file | lines | what it does |
|---|---|---|
| `app/Sources/main.swift` | 286 | window, web view, starts `werk`, the bridge: `switch op` with `case "load"`, `"send"`, `"fav"`, `"theme"` and so on. Also the menu bar and `--test` mode |
| `app/Sources/MusicApp.swift` | 81 | talks to Music through osascript: favourites, and `send` puts a playlist in the folder "warteschleife" |
| `app/Sources/Library.swift` | 105 | reads the Music library (iTunesLibrary, read only), covers Music keeps, and `enum ID3` that reads a few mp3 tags |
| `app/Sources/Labels.swift` | 418 | looks up labels and genres at Bandcamp, MusicBrainz, Discogs; cache in `labels.json` |
| `app/Sources/Tempo.swift` | 152 | listens to a minute of a file: tempo, sureness, loudness, brightness |
| `app/Info.plist` | 21 | bundle version and permissions |

## map: werk/ (rust, the helper)
| file | lines | what it does |
|---|---|---|
| `werk/src/main.rs` | 155 | the server: `/op` (all asks), `/events` (news to the page), `/media`, `/art`, `/proxy`, `/hls`, `/record`; `async fn op` routes by the prefix before the dot |
| `werk/src/host.rs` | 75 | ops `data.read`, `data.write` (json files in the data folder), `rekordbox.xml`, `web.get` |
| `werk/src/hls.rs` | 108 | joins hls radio into one plain stream |
| `werk/grund/src/lib.rs` | 102 | shared by all: `Cx` (`cx.data`, `cx.test`, `cx.tell`, `cx.read`, `cx.write`, `cx.web`), `HOSTS`, `text(&a, "key")` |
| `werk/stamm/src/lib.rs` | 43 | routes `tempo.` `folders.` `dj.` `tags.`; `sound(path)` checks a path is a sound file |
| `werk/stamm/src/folders.rs` | 66 | music folders outside Music, and the rekordbox collection as a source |
| `werk/stamm/src/tags.rs` | 163 | reads and saves tags, with undo |
| `werk/stamm/src/tief.rs` | 53 | everything about one file, and a picture of the song |
| `werk/stamm/src/tempo.rs` | 71 | tempo, first beat and key (rbxport analysis) |
| `werk/stamm/src/web.rs` | 67 | MusicBrainz, Cover Art Archive, AcoustID for the tag workshop |
| `werk/stamm/src/dj.rs` | 217 | rekordbox: read from a copy, playlists, smart lists, export to a stick, players on the network |
| `werk/stamm/src/dj_off.rs` | 6 | what is answered when built without feature `dj` |
| `werk/stamm/tests/*.rs` | 83 | Rust tests on made files |
| `werk/lade/src/lib.rs` | 59 | routes `film.` `sub.` `disc.` `load.` |
| `werk/lade/src/film.rs` | 188 | films: what is in a file, sound in short pieces |
| `werk/lade/src/sub.rs` | 138 | subtitles |
| `werk/lade/src/disc.rs` | 298 | DVD and CD: read, rip, burn |
| `werk/lade/src/load.rs` | 292 | downloads: torrents, web addresses, yt-dlp; `films()` searches the Internet Archive, Wikimedia Commons and YouTube at once (`where: 'films'`) |
| `werk/lade/src/jobs.rs` | 38 | long jobs that can stop and start again |
| `werk/lade/src/clip.rs` | 54 | the music video of a song |
| `werk/Cargo.toml` | 28 | workspace: grund, stamm, lade; `vendor/` excluded |

## map: web/ (the interface)
`web/index.html` (27) holds the frame: header tabs, `#main` with page sections, the deck, the footer.
Core and shared:
| file | lines | what it does |
|---|---|---|
| `web/js/app.js` | 586 | the interface: `ask`, state `S` and saved `D`, library board, playlists, deck, setup page, `go(page)`, events (`window.warte`, `on`) |
| `web/js/core.js` | 400 | pure logic, no DOM: genre families, tempo, vibes, smart playlist rules (`compile`, `match`, `select`, `facets`, `nameFor`), shuffle |
| `web/js/pages.js` | 19 | every page and tab (`TOP`), modules loaded at start (`BOOT`), `hooks` |
| `web/js/fx.js` | 131 | DOM helpers `$ el row clear toast` and all motion |
| `web/js/ui.js` | 65 | tabs that can be reordered, sortable tables, `style('name')` loads `css/name.css` |
| `web/js/sound.js` | 148 | all sound: decks, bus, master, `listen()` for meters and pictures, `claim` |
| `web/js/themes.js` | 53 | colour schemes `THEMES`, `wear`, the cover scheme, the live schemes |
| `web/js/bord-themes.js` | 172 | the themes shared by all Bordwerkzeug apps; a copy, do not edit here |
| `web/js/ambient.js` | 26 | the drifting ground behind pages, and the two sound schemes |
| `web/js/meters.js` | 18 | the two level meters |
| `web/js/taste.js` | 201 | what the listener likes; pure logic |
| `web/js/about.js` `lands.js` `lyrics.js` `onair.js` `crate.js` `films-lib.js` `films-subs.js` `kiwi.js` `map-layout.js` `words.js` `mixcore.js` `eqcore.js` | 20 to 204 each | logic without a page, tested by node |
Pages (each exports `draw(node, fresh)`):
| file | lines | page |
|---|---|---|
| `pg-covers.js` 142, `pg-vinyl.js` 115, `pg-files.js` 22 | | library: covers, vinyl (Discogs), sources |
| `pg-words.js` 38 | | playlists from words |
| `pg-map.js` 273 | | the map |
| `discover.js` 58, `finds.js` 57, `pg-downloads.js` 116 | | discover and downloads |
| `radio.js` 122, `pg-neural.js` 58, `pg-shortwave.js` 317, `pg-world.js` 108, `skies.js` 50, `net.js` 142, `netview.js` 47, `stream.js` 102, `waterfall.js` 35 | | radio pages and their parts |
| `pg-song.js` 55, `pg-lyrics.js` 96, `pg-about.js` 75 | | playing: deep, lyrics, about |
| `pg-visuals.js` 86, `pg-hydra.js` 211, `input.js` 99 | | visuals page and hydra |
| `pg-films.js` 352, `pg-filmlib.js` 82, `pg-discs.js` 73 | | films |
| `pg-tags.js` 94 | | workshop: tags |
| `pg-eq.js` 70, `eq.js` 38, `pg-mix.js` 48, `mix.js` 151, `mix-worklet.js` 100 | | setup: sound and transitions |
| `pg-help.js` 39 | | setup: help. Every page and key is explained there; change it when a control changes |
Pictures (visuals):
| file | lines | what it does |
|---|---|---|
| `visuals.js` | 571 | the picture registry (`VISUALS`, `register`, `GROUPS`, `PALETTES`), the first ten pictures, morphs between two |
| `gl.js` | 120 | `shader(source)`: WebGL2 pictures, `kit` helpers, `cover` |
| `pics.js` | 3 | the list of files with pictures, `FILES`; a new picture file goes here |
| `pics-ink.js` | 53 | `paint(name, info, group, glsl)`: the easy way to make a shader picture; `pulse` onsets |
| `pics-deep.js` 99, `pics-zoom.js` 53, `pics-covers.js` 133 (also `pour()` for drop pictures), `pics-seen.js` 77, `pics-bloom.js` 33, `pics-liquid.js` 124, `pics-sand.js` 89, `pics-lyrics.js` 39 (helpers), `pics-sung.js` 122 (the six lyric pictures), `clip.js` 63 | | picture groups, all listed in `pics.js` |
Other:
- `web/css/look.css` (82) the look; `app.css` (111) the player; page css loaded by `style()`: `code films radio sound vinyl visuals web workshop`.
- `web/css/vista.css` the windows vista / media player 11 skin: `look()` in app.js adds `body.vista` and loads it when `D.set.skin === 'vista'`; it overrides the colour variables with `!important`, and the deck keys carry `data-k` for it. The only place rounded shapes and gradients are allowed.
- `web/vendor/` hydra and jassub, not ours. `web/fonts/words/` private fonts (see rules). `web/js/earth.js` is data only (3 very long lines): never open it.

## map: tests and scripts
- `./build.sh` builds `build/warteschleife.app` (`./build.sh dev` is faster, this Mac only; `./build.sh install` replaces the installed app).
- `./check.sh` syntax of every web module, node unit tests, the labels test.
- `tests/*.test.mjs` node unit tests (one per logic module). `tests/labels.swift`, `tests/bench.swift` say at their top how to run.
- `tests/app/run.sh <script.js> <data copy> <pictures folder>` runs a script inside the real app, muted. `tests/app/head.js` is put in front of it.
- `HANDOFF.md` what is new and open. `REQUESTS.md` every request the user typed. `CONTRACT.md` data shapes of songs and rules.

## how a request flows
1. A page calls `ask('name', {...})` from `app.js` (grep `export const ask`). It returns a promise of the answer; `{error}` becomes a thrown Error.
2. `ask` picks the way by the name:
   - `play`, `seek`, `volume` and the other keys of `player` in `sound.js`: handled in the page, no bridge.
   - a name with a dot (`tags.save`, `film.scan`, `data.read`): `POST /op` to `werk`. `werk/src/main.rs` `async fn op` looks at the part before the dot: `tags folders dj tempo` go to `werk/stamm`, `film sub disc load` to `werk/lade`, the rest to `werk/src/host.rs`.
   - a name without a dot (`send`, `fav`, `load`, `theme`): to the Swift shell through `window.webkit.messageHandlers.warte`. `main.swift` `func userContentController` has `switch op { case "send": ... }`. Outside the Mac app the same name goes to werk as `host.<name>`.
3. The answer comes back as json. Swift replies with `reply(jsonString(x), nil)`; slow work runs in `later(queue) { ... }`, which turns a thrown error into `{error}`. Rust returns `Ok(json!(...))` or `bail!("what happened")`.
4. News without a question (progress, a song started): Swift calls `tell(["ev": "name", ...])`; Rust calls `cx.tell(json!({"ev": "name", ...}))`, which reaches the page over `/events`. Both end in `window.warte(e)` in `app.js`. A module listens with `on('name', (e) => ...)` from `app.js`.
5. Saved state: `D()` in modules (`D` inside `app.js`), saved with `save()` to `state.json` through `data.write`. Settings live in `D().set`.

## recipe: a new page
Files: `web/js/pages.js` (whole, 19 lines), a new `web/js/pg-<id>.js`, one small existing page as a model: `web/js/pg-files.js` (22 lines).
1. In `pages.js`, add `{ id: '<id>', name: '<tab text>', from: './pg-<id>.js' }` to the `subs` of the right top tab in `TOP`. The section `#pg-<id>` is made by `go()` by itself.
2. Write `pg-<id>.js`: a first comment line saying what the page is, then `export async function draw(node, fresh) { clear(node).append(el('div.mainfield', {}, ...)); }`. Import helpers from `./fx.js` and `./app.js` like `pg-files.js` does. Optional exports: `leave()` when the page closes, `boot()` at start.
3. If it needs `boot()` (events, hooks), add `'./pg-<id>.js'` to `BOOT` in `pages.js`. Keep `boot()` instant, no network.
4. Css: reuse a page css with `style('web')` or `style('radio')` from `ui.js`. New css goes in a new `web/css/<name>.css` loaded with `style('<name>')`. Colours only from the variables.
5. Check: `node --check web/js/pg-<id>.js`, `./check.sh`. In the app: an app test that does `await go('<id>'); await pic('<id>');` (see "recipe: a new test").

## recipe: a new setting
Files: the module that uses it, `web/js/app.js` only around `function drawSetup` (grep it, about 20 lines) if it belongs on the setup page.
1. Keep the value in `D().set.<name>`. Give the default where it is read: `const v = D().set.<name> ?? <default>`. (The defaults of the app itself are in `let D = {` near the top of `app.js`; only add there for app-wide settings.)
2. Show it on the setup page without touching `app.js`: in your module's `boot()`, `hooks.setup.push(() => [row('<label>', value, (e) => menu(e, ['<heading>', ['<choice>', '', () => { D().set.<name> = x; save(); }]]))])`. `row` is from `fx.js`; `menu`, `save`, `D`, `hooks` from `app.js`. The module must be in `BOOT` in `pages.js`.
3. After a change call `save()`. Redraw your own page if it shows it.
4. Check: `./check.sh`. In the app: an app test that sets it, goes to `setup`, and takes a `pic`.

## recipe: a new picture (visual)
Files: `web/js/pics.js` (3 lines), `web/js/pics-ink.js` lines 38 to 53 (`paint`), one `paint(` call in `web/js/pics-seen.js` as a model (grep `paint('`, read about 15 lines). Do not open `visuals.js` unless you need its internals; `register` is near its end (grep `export function register`).
1. Pick a file: add to an existing `pics-*.js` of the same group, or make `web/js/pics-<name>.js` and add `'./pics-<name>.js'` to `FILES` in `pics.js`. A file not in `FILES` never loads.
2. A shader picture: `paint('<name>', '<one plain line about it>', '<group>', \`vec3 img(vec2 p, vec2 uv){ ... return c; }\`)`. Uniforms you can use: `LOW MID HIGH LEVEL HIT` (0..1), `T` time, `R` size, and from `paint`: `nHit nN nStep nRun nSoft`.
3. A canvas picture: `register('<name>', '<info>', (v, s, g) => { ... }, '<group>')` from `visuals.js`. `v.w v.h` size in pixels, `v.d` pixel ratio, `v.b` 96 bands 0..1, `v.dt` seconds since the last frame, `s` is this picture's own state object (put what you keep in it), `g` the 2d context. Colours from `tones()`.
4. Groups already used: `classic mirrors more covers liquid lyrics` and others; grep `const G =` in `pics-*.js`. The names in `MIRRORS` in `visuals.js` always go to the mirrors group.
5. Keep it fast (above 50 fps on the page). Nothing heavy every frame: make buffers once in `s`.
6. Check: `node --check` on the file, `./check.sh`. In the app: `tests/app/visuals.js` is a model; set `D.set.visual = '<name>'`, `go('visuals')`, `pic('<name>')`, and `errs` must be empty.

## recipe: a new theme
Files: `web/js/themes.js` lines 1 to 14 only.
1. Add a line to `THEMES`: `name: [[dark nine colours], [light nine colours]]`. The nine are, in order: field a, field b, field c, ink, faint ink, accent, ink on accent, header field, header ink. Copy `flight` and change it.
2. The setup page shows every entry of `THEMES` as a swatch by itself. Nothing else to add.
3. Contrast: ink and faint ink on fields a, b and c, header ink on header field, and ink on accent on the accent should be 4.5 or more. Check with node (prints the pairs that fall short, or `contrast ok`):
   `node --input-type=module -e "const {THEMES,B}=await import('./web/js/themes.js');const bad=[];for(const t of THEMES['<name>']){for(const g of [0,1,2])for(const i of [3,4])if(B.contrast(t[i],t[g])<4.5)bad.push(i+' on '+g);if(B.contrast(t[8],t[7])<4.5)bad.push('head');if(B.contrast(t[6],t[5])<4.5)bad.push('accent');}console.log(bad.join(', ')||'contrast ok')"`
   Every theme keeps faint ink on field a at 4.5 or more; `tests/themes.test.mjs` checks it.
   The `mono` theme is special: `wear()` also puts class `mono` on the body (covers and films go grey) and choosing it sets the picture palette to `mono`.
4. Do not edit `bord-themes.js`: the shared Bordwerkzeug themes come from the kit and are copied in. They go over the app's own schemes while one is chosen (`wear` in `themes.js`).
5. Check: `./check.sh`; in the app `tests/app/themes.js`.

## recipe: a new ask handler
Decide where it runs:
- Mac only (Music, the library, the window, the Finder): Swift, `app/Sources/main.swift`.
- Anything else (files, the web, tags, rekordbox, json): werk. Prefer this.
In werk, files: the module of the prefix (for example `werk/stamm/src/tags.rs`, its `pub async fn op`, about 15 lines at the top), or `werk/src/host.rs` (75 lines) for small things.
1. Add an arm: `"tags.<what>" => { let p = sound(text(&a, "path"))?; ...; Ok(json!({ ... })) }`. Check every argument (paths with `sound()`, names, numbers). Slow work goes in `heavy(move || ...)` (stamm) or `tokio::task::spawn_blocking`.
2. A new prefix: add it to the `match` in `werk/src/main.rs` `async fn op` (and to `stamm/src/lib.rs` or `lade/src/lib.rs` if it lives there).
3. Long work: answer at once, report with `cx.tell(json!({"ev": "<name>", "done": n, "total": m}))`, end with `"end": true`, and give a `<prefix>.stop`.
4. When `cx.test` is true, do not touch anything outside `cx.data` and do not write to outside services.
5. In the page: `const r = await ask('tags.<what>', { path })`. Catch errors with `.catch((e) => toast(e.message))`.
6. Check: `cd werk && cargo check` and, if you added a test, `cargo test -p stamm` (or `-p lade`).
In Swift, files: `app/Sources/main.swift`, grep `case "send":` and read 30 lines from `switch op`.
1. Add `case "<name>":` before `default:`. Read arguments from `a` (`a["ids"] as? [String] ?? []`). Quick work: `reply("1", nil)` or `reply(jsonString([...]), nil)`. Slow work: `later(work) { ...; return ["ok": true] }` (or `musicQueue` for Music).
2. In test mode (`testScript != nil`) answer without touching Music or the user's files, like `case "send":` does.
3. Music itself: add a `static func` in `MusicApp.swift` using `osa(...)` and `quote(...)`; check ids with `MusicApp.isID`.
4. Check: `swiftc -swift-version 5 -typecheck app/Sources/*.swift` (no build needed), then the user builds.

## recipe: a new smart-playlist rule
Files: `web/js/core.js` `function compile` (grep it, about 25 lines) and `export function nameFor` (about 20 lines); `web/js/app.js` around `const flip = (l, k)` (about 10 lines) for the switch in the library; `tests/goto.test.mjs` (8 lines) as the model test. `CONTRACT.md` lists the rule keys.
1. In `compile`, add the test: a list key with `list('<key>', set => s => set.has(s.<field>))`, a switch with `if (rule.<key>) tests.<key> = s => ...`. A song's fields are in `CONTRACT.md` (`prepare` adds `fam tags bpm label vibe fav hay land`).
2. In `nameFor`, add the words for it to `parts`, lower case.
3. If the library should count it like genres and vibes, it needs `facets` too (grep `export function facets`); most rules do not.
4. In `app.js`, add the control next to the others: `right.append(flip('<text>', '<key>'))` for an on/off rule.
5. Smart playlists keep the rule object as it is, so nothing else has to change for saving or sending.
6. Test: a new `tests/<key>.test.mjs` like `goto.test.mjs`: make three songs, `C.select(all, { <key>: ... })`, assert the ids, assert `C.nameFor(...)`.
7. Check: `node --test tests/<key>.test.mjs`, then `./check.sh`.

## recipe: a new test
- Logic without a page: `tests/<name>.test.mjs`, `import test from 'node:test'; import assert from 'node:assert/strict';`, import the module from `../web/js/<file>.js`. Only modules without DOM can be tested this way (those whose first comment says "no page in here", and `core.js`, `taste.js`).
- Rust: a `#[test]` next to the code, or a file in `werk/stamm/tests/` like `workshop.rs`, on files made in a `tempfile::tempdir()`, with `Cx::new(dir, true)`.
- Inside the app: `tests/app/<name>.js`. It can use `w(ms) go ask S D A snd $ $$ click(sel, text) pic(name) step(name, async () => ...) out errs` from `head.js`. Put results in `out` by returning them from a `step`. `tests/app/themes.js` (5 lines) is a short model.
  Run it, only when the user says the build is free: `./build.sh dev`, then `cp -R ~/Library/Application\ Support/warteschleife <scratch>/data` and `tests/app/run.sh tests/app/<name>.js <scratch>/data <scratch>/pics`. Never pass the real data folder. Delete the pictures and the copy when done.

## checks: what passed looks like
| command | passed when |
|---|---|
| `node --check web/js/<file>.js` | no output |
| `./check.sh` | prints `syntax ok`, `ℹ pass N` and `ℹ fail 0`, then `labels ok`; exit code 0 |
| `node --test tests/<name>.test.mjs` | last lines say `ℹ fail 0` |
| `cd werk && cargo check` | ends with `Finished` and no `error` |
| `cd werk && cargo test -p stamm` | `test result: ok` for every file (the workshop tests need ffmpeg) |
| `swiftc -swift-version 5 -typecheck app/Sources/*.swift` | no output |
| `tests/app/run.sh ...` | prints json; `errs` is `[]` and `out` has what you expected. "the build is older than the source" means build first |
Note: `fast enough on 20 000 songs` in `tests/core.test.mjs` measures time and can fail while the Mac is busy (a build running). Run it again alone before you look for a cause.

## when stuck
- Grep for a word of the interface text (`grep -rn "never played" web/js`) to find where something is drawn.
- Grep for the op name in quotes (`grep -rn "'tags.save'\|\"tags.save\"" web app werk/src werk/stamm werk/lade`) to see both ends of an ask.
- If a change needs a file the user said is being edited, stop and say which line you would change.
