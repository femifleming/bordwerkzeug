# warteschleife 2.0: how the parts fit

Mac shell (Swift, `app/`) + helper (Rust, `werk/`, serves page and media on 127.0.0.1) + page (`web/`, plain ES modules, no build step, no framework). Read this page, then only the files you need.

## Rules
- Touch only files you own (list below). Need something elsewhere? Say so in your final report, do not edit it. Small bug in a shared file: report it with the exact line.
- Integrated, not apps within an app: use the shared player, tables, menus, colours. No feature twice.
- Look: lower-case words, `--mono`/sans fonts and colours only from CSS variables (`--a --b --c` fields and their see-through `--fa --fb --fc`, `--ink --dimink --rule --orange --on-orange`). Pages must let the moving ground through: use `--fa/--fb/--fc`, never solid. Everything mirror symmetrical about the middle. Rectangles only, nothing rotated or slanted in the interface (pictures inside canvases are free). Motion on entrances (fx.js) and hover. Every list sorts by every column; every row of tabs can be dragged.
- Words in the interface: short and plain. No hype, no em dashes. Errors say what happened and what to do.
- Privacy: requests to outside services never carry a name, address, project or file path. User agent is the generic one in `grund`. Never publish or log personal data.
- Tests only on copies, muted. Never write to Music, the installed rekordbox or rbxport libraries, or real music files: copy a file first. Never start a real burn. No commits or pushes.
- Code: compact, like the files around it; comments say why. Known limits: `shortcut: <limit>, <when to upgrade>`. Non-trivial logic gets one small test (`tests/<name>.test.mjs` or a Rust `#[test]`).
- Efficient: read excerpts, batch checks, look at few screenshots, no subagents.

## Page modules
`fx.js`: `$ el(tag.class, {text,onclick,...}, ...kids) row(name, value, onclick) clear scramble typewriter rise grow pop blockwipe countTo toast spaced motion()`.
`app.js`: `ask(op, {..})`, `S` (`S.songs`, `S.byId`, `S.playing`, `S.t`, `S.page`, `S.arg`), `D()` (saved state; your settings go in `D().set.<yourname>` , call `save()`), `song()` current one, `playList(ids, name)`, `enqueue`, `menu(event, [heading, [text, right, fn], ...])`, `songMenu(e, ids)`, `addPlaylist`, `go(page, fresh, arg)`, `prepare()` (after song data changed), `load()` (read the library again), `on(ev, f)` for helper events, `clock(s)`, `long(ms)`, `toggle`, `step`.
Song: `{id,t,a,al,aa,g,y,b,ms,ad,p(lays),lp,sk,path}` + prepared `label,fam(ily of genre),bpm,vibe,tags,fav`.
`sound.js`: `ctx`, `listen()` = `{l,r,pl,pr dB, bands[96] 0..255, wl[256], wr[256] ±127}`, `sounding()`, `claim(name, stopFn)` before playing anything that is not a song, `attach(mediaElementOrNode)` puts it on the master bus and returns its gain, `master.{bus,head,tail}`, `decks`, `cur()`, `other()`, deck `{trim,head,tail,fader,el,song}`, `mixer.{arm,reset,busy}`, `handOver()`, `live` (sound from outside), `artUrl(song)`, `mediaUrl(path)`.
`ui.js`: `Table(cols, opts)` (`.node`, `.set(rows)`), `tabs(host,key,items,on,pick)`, `sortable(key,host,done)`, `ordered(key,items)`, `style('name')` loads `css/name.css`.
`pages.js`: every page; yours is `web/js/pg-<id>.js` exporting `draw(node, fresh)`, optional `leave()`, `sound(f, t)` (each frame while something sounds), `onSong(song)`, `boot()` (at start; keep it instant, no network). `hooks.songMenu / song / setup / stations`: push functions from `boot()`.
Pictures: `visuals.js` has a registry; a picture is `(v, s, ctx) =>` draw one frame, `s` its own state, `v`: `b` 96 bands 0..1, `wl wr`, `l r pl pr`, `beat t dt w h d`, `col(f,e)`, `table`, `live`, `isCalm`.
Other sites' pictures or json from the page: `/proxy?url=` or `ask('web.get', {url})` → `{code,text}`; hosts must be on `HOSTS` in `werk/grund/src/lib.rs` (you may append hosts there, one line each).

## Helper
`POST /op {op, ...}`. `tags. folders. dj. tempo.` → `werk/stamm`; `film. sub. disc. load.` → `werk/lade`; `data.* web.*` → `werk/src/host.rs`. `pub async fn op(cx, name, a) -> Result<Value>`; `cx.data` folder, `cx.test`, `cx.tell(json)` sends an event `{ev:...}` to the page, `cx.web`, `cx.read/write`. Long jobs: return at once, report with events, can be stopped. Validate paths and arguments; run programs with an argument list, never a shell; find them with PATH and say plainly if one is missing (name the `brew install`).

## Test
`./check.sh` (syntax + unit tests). `cd werk && cargo test -p <crate>`. In the real app: `./build.sh dev` then `tests/app/run.sh <script.js> <data copy> <picture folder>`; `tests/app/head.js` gives `w(ms) go A ask S D $ $$ click(sel,text) pic(name) step(name, fn) out errs`. To keep builds of others from getting in your way build your own app: `OUT=<your scratch>/build ./build.sh dev`, and run with `APP=<your scratch>/build/warteschleife.app`. Data copy: `cp -R` of `DATA` given in your task into your own scratch folder. A test run may take one minute at most.

## Pictures from other files
`register(name, info, draw, group)` in `visuals.js`, called at the top level of a file listed in `web/js/pics.js`; `tones()` gives the palette's colours. Shaders: `gl.js` (owner: visuals) exports `shader(fragmentSource)` → `(v, s, ctx, uniforms) =>` that draws the shader over the whole picture, with these uniforms ready: `vec2 R` size, `float T` time, `float LOW MID HIGH LEVEL HIT` (0..1, HIT = onset, falls quickly), `sampler2D BANDS` (96x1), `WAVES` (256x2), `PAL` (256x1 palette), `BEFORE` (own last frame), `IMG` (cover of the song); entry point `vec4 pic(vec2 p, vec2 uv)`, p centred, y -1..1, uv 0..1. Budget: 8 ms a frame at 2480x1200 on an M2 Max, less if `v.isCalm`.

## Who owns what
| part | files |
|---|---|
| visuals | `visuals.js gl.js pics.js pg-visuals.js pics-deep.js pics-zoom.js` |
| pictures | `pics-covers.js pics-seen.js pics-dreams.js` |
| code | `dream.js pg-dream.js pg-hydra.js web/vendor/hydra/ input.js css/code.css` |
| sound | `mix.js eq.js pg-mix.js pg-eq.js css/sound.css` (may edit `sound.js`) |
| radio | `pg-world.js pg-shortwave.js kiwi.js skies.js pg-words.js words.js pg-neural.js css/radio.css` (may edit `radio.js net.js netview.js taste.js`) |
| workshop | `werk/stamm/ pg-files.js pg-tags.js pg-dj.js pg-song.js css/workshop.css` |
| films | `werk/lade/ pg-films.js pg-discs.js pg-downloads.js clip.js css/films.css web/vendor/jassub/` |
| web | `pg-map.js pg-covers.js pg-lyrics.js lyrics.js pics-lyrics.js pg-about.js css/web.css` |
| lead | everything else |
