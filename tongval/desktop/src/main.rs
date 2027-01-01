// Tongval for Windows and Linux (it also runs on macOS, but the Mac app is mac/main.swift).
//
// The same course (web/) in the system's web view: WebView2 on Windows, WebKitGTK on Linux. The page talks to
// this shell exactly as it talks to the Mac app: messages {cmd: speak | stop | listen | stopListen | save | export
// | lang | voices | openVoices} go out (TV_POST, a POST to tongval://…/__tv), and TVN.* calls come back.
//   speaking   voice.rs: the pre-rendered neural voice cache, else the system's Dutch voice (WinRT / espeak-ng)
//   listening  listen.rs: Vosk, offline, with its small Dutch model (downloaded on first use)
//   progress   <data dir>/Tongval/progress.json + backups/progress-<day>.json (Windows: %APPDATA%\Tongval,
//              Linux: ~/.local/share/Tongval), handed to the page on every load
// Environment: TONGVAL_HOME, TONGVAL_VOICE, TONGVAL_PLAYS as in the Mac app.
// Checks (CI): tongval --recognize file.wav | --tts "tekst" out.wav | --decode clip.m4a out.wav; TONGVAL_SMOKE=1
// opens the app, waits for the course to load and quits; TONGVAL_CLI_OUT=file gets what these print.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod listen;
mod voice;

use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use tauri::http::{Request, Response};
use tauri::webview::PageLoadEvent;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::DialogExt;

const OS: &str = if cfg!(target_os = "windows") { "windows" } else if cfg!(target_os = "macos") { "mac" } else { "linux" };

struct Places { dir: PathBuf, store: PathBuf, theme: PathBuf, voice: PathBuf, plays: PathBuf, web: PathBuf, listen: Arc<listen::Ctx> }
static PLACES: OnceLock<Places> = OnceLock::new();
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
static QUEUE: OnceLock<Mutex<mpsc::Sender<Value>>> = OnceLock::new();
fn places() -> &'static Places { PLACES.get().expect("places") }

fn out(s: &str) {
    println!("{s}");
    if let Some(f) = std::env::var_os("TONGVAL_CLI_OUT") {
        use std::io::Write;
        if let Ok(mut h) = std::fs::OpenOptions::new().create(true).append(true).open(f) { let _ = writeln!(h, "{s}"); }
    }
}

fn js(code: String) {
    if let Some(w) = APP.get().and_then(|a| a.get_webview_window("main")) { let _ = w.eval(&code); }
}
fn jstr(s: &str) -> String { serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into()) }

fn data_root() -> PathBuf { dirs::data_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join(".local/share")) }

fn read_json(p: &Path) -> String {
    std::fs::read(p).ok().filter(|d| serde_json::from_slice::<Value>(d).is_ok())
        .map(|d| String::from_utf8_lossy(&d).into_owned()).unwrap_or_else(|| "null".into())
}

/// only ever write a real progress object (a broken page must not wipe the file), plus one backup per day
fn save(s: &str) {
    let Ok(o) = serde_json::from_str::<Value>(s) else { return };
    if o.get("cards").is_none() { return; }
    let p = places();
    let tmp = p.store.with_extension("json.tmp");
    if std::fs::write(&tmp, s).and_then(|_| std::fs::rename(&tmp, &p.store)).is_err() { eprintln!("Tongval: could not save progress"); return; }
    let b = p.dir.join("backups");
    let _ = std::fs::create_dir_all(&b);
    let _ = std::fs::write(b.join(format!("progress-{}.json", chrono::Local::now().format("%Y-%m-%d"))), s);
}

/// the suite's shared colour theme (kit/themes/THEMES.md): the page reads it, this only carries the text
fn theme() -> String {
    let f = &places().theme;
    if std::fs::metadata(f).map(|m| m.len() > 65536).unwrap_or(true) { return String::new(); }
    std::fs::read(f).map(|d| String::from_utf8_lossy(&d).into_owned()).unwrap_or_default()
}
fn save_theme(s: &str) {
    let f = &places().theme;
    if s.is_empty() { let _ = std::fs::remove_file(f); return; }
    if s.len() > 65536 { return; }
    if let Some(d) = f.parent() { let _ = std::fs::create_dir_all(d); }
    let tmp = f.with_extension(format!("{}.tmp", std::process::id()));
    if std::fs::write(&tmp, s).and_then(|_| std::fs::rename(&tmp, f)).is_err() { eprintln!("Tongval: could not save the theme"); let _ = std::fs::remove_file(&tmp); }
}

// ------------------------------------------------------------------ the page

fn boot_script() -> String {
    let p = places();
    let home = p.dir.to_string_lossy().into_owned();
    format!("window.TV_NATIVE=true;window.TV_TEST=false;window.TV_CASE=\"\";window.TV_OS={};window.TV_HOME={};window.TV_STATE={};window.TV_PLAYS={};window.TV_THEME={};",
        jstr(OS), jstr(&(home + std::path::MAIN_SEPARATOR_STR)), read_json(&p.store), read_json(&p.plays), jstr(&theme())).replace("</", "<\\/")
}

/// TV_POST (what app.js calls instead of the Mac's message handler) and TVX, which plays what native code made
const PAGE_KIT: &str = r#"(function () {
  var want = 0, playing = 0, audio = null, url = null, timers = [];
  function send(m) { return fetch('/__tv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) }); }
  function clear() {
    timers.forEach(clearTimeout); timers = [];
    if (audio) { audio.onended = audio.onerror = audio.onplaying = null; try { audio.pause(); } catch (e) { } audio = null; }
    if (url) { URL.revokeObjectURL(url); url = null; }
  }
  window.TV_POST = function (m) {
    if (m.cmd === 'stop' || m.cmd === 'listen') TVX.stop();
    if (m.cmd === 'speak') { TVX.stop(); want = m.id; }
    send(m).catch(function () { });
  };
  window.TVX = {
    play: function (id, src, rate, shift, words) {
      if (id !== want) return;                       // a newer request came in meanwhile
      fetch(src).then(function (r) { return r.blob(); }).then(function (b) {
        if (id !== want) return;
        clear(); playing = id;
        url = URL.createObjectURL(b);
        var a = audio = new Audio(url);
        // rate without a pitch change; speaker B with only one rendered voice: a little higher (and faster)
        var pr = Math.min(2, Math.max(0.5, rate || 1)) * (shift ? 1.1892 : 1);
        a.preservesPitch = !shift; a.webkitPreservesPitch = !shift; a.mozPreservesPitch = !shift;
        a.defaultPlaybackRate = pr; a.playbackRate = pr;
        var end = function () { if (playing === id) { playing = 0; want = 0; clear(); TVN.end(id); } };
        a.onended = end; a.onerror = end;
        a.onplaying = function () {
          a.onplaying = null;
          (words || []).forEach(function (w) { timers.push(setTimeout(function () { if (playing === id) TVN.word(id, w[0], w[1]); }, Math.max(1, w[2] / pr * 1000))); });
        };
        var p = a.play(); if (p && p.catch) p.catch(end);
      }).catch(function () { if (id === want) { want = 0; TVN.end(id); } });
    },
    none: function (id) { if (id === want) { want = 0; TVN.end(id); } },
    stop: function () { var id = playing; playing = 0; want = 0; clear(); if (id) TVN.end(id); },
    quit: function () {
      var s = null; try { s = window.TVN && TVN.flush ? TVN.flush() : null; } catch (e) { }
      var q = function () { send({ cmd: 'quit' }); };
      if (typeof s === 'string') send({ cmd: 'save', data: s }).then(q, q); else q();
    }
  };
})();"#;

/// TONGVAL_SMOKE=1: the course loaded natively, the voices arrived, and one sentence is spoken to the end
const SMOKE: &str = r#"setTimeout(function () {
  var words = 0, t0 = Date.now();
  Promise.race([Speech.speak(window.TV_SMOKE_TEXT || 'Goedemorgen, hoe gaat het?', { onWord: function () { words++; } }), new Promise(function (r) { setTimeout(r, 15000); })]).then(function () {
    TV_POST({ cmd: 'smoke', native: NATIVE, lessons: COURSE.length, done: unitsDone(), voices: Speech.voices().length, os: OS, spokeMs: Date.now() - t0, words: words });
  });
}, 2500)"#;

fn origin() -> &'static str { if cfg!(target_os = "windows") { "http://tongval.localhost" } else { "tongval://localhost" } }

fn respond(status: u16, ctype: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status).header("Content-Type", ctype).header("Cache-Control", "no-store").body(body).unwrap()
}

fn serve(req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = req.uri().path().to_string();
    if path == "/__tv" {
        if let Ok(v) = serde_json::from_slice::<Value>(req.body()) {
            if let Some(q) = QUEUE.get() { let _ = q.lock().unwrap().send(v); }
        }
        return respond(200, "application/json", b"{}".to_vec());
    }
    if let Some(n) = path.strip_prefix("/__audio/").and_then(|x| x.trim_end_matches(".wav").parse::<u64>().ok()) {
        return match voice::get_audio(n) { Some(w) => respond(200, "audio/wav", w), None => respond(404, "text/plain", vec![]) };
    }
    let rel = if path.is_empty() || path == "/" { "index.html".to_string() } else { path.trim_start_matches('/').to_string() };
    if rel.split('/').any(|c| c == "..") { return respond(404, "text/plain", vec![]); }
    let file = places().web.join(&rel);
    let Ok(mut data) = std::fs::read(&file) else { return respond(404, "text/plain", b"not found".to_vec()) };
    let ext = file.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if rel == "index.html" {
        // the saved progress goes in with every load: a reload must never roll it back
        let html = String::from_utf8_lossy(&data).replacen("<head>", &format!("<head><script>{}</script>", boot_script()), 1);
        data = html.into_bytes();
    }
    let ctype = match ext.as_str() {
        "html" => "text/html; charset=utf-8", "js" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8",
        "ttf" => "font/ttf", "png" => "image/png", "svg" => "image/svg+xml", "json" => "application/json", _ => "application/octet-stream",
    };
    respond(200, ctype, data)
}

// ------------------------------------------------------------------ messages from the page, one at a time

fn handle(m: Value) {
    let cmd = m.get("cmd").and_then(|x| x.as_str()).unwrap_or("");
    let id = m.get("id").and_then(|x| x.as_i64()).unwrap_or(0);
    let p = places();
    match cmd {
        // frameless window: the page's top bar moves it, a double click there toggles full screen
        "drag" => { if let Some(w) = APP.get().and_then(|a| a.get_webview_window("main")) { let _ = w.start_dragging(); } }
        "zoom" => { if let Some(w) = APP.get().and_then(|a| a.get_webview_window("main")) { let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false)); } }
        "theme" => { if let Some(d) = m.get("data").and_then(|x| x.as_str()) { save_theme(d); } }
        "speak" => {
            let text = m.get("text").and_then(|x| x.as_str()).unwrap_or("");
            let rate = m.get("rate").and_then(|x| x.as_f64()).unwrap_or(1.0);
            let alt = m.get("alt").and_then(|x| x.as_bool()).unwrap_or(false);
            let want = m.get("voice").and_then(|x| x.as_str()).unwrap_or("");
            match voice::choose(&p.voice, text, want, alt) {
                Ok(c) => {
                    if std::env::var_os("TONGVAL_DEBUG").is_some() { eprintln!("Tongval voice: {} for {text:?}", c.source); }
                    let n = voice::put_audio(c.wav);
                    js(format!("TVX.play({id}, '/__audio/{n}.wav', {rate}, {}, {})", c.shift, serde_json::to_string(&c.words).unwrap_or("[]".into())));
                }
                Err(e) => {
                    js(format!("TVX.none({id})"));
                    if e == "no-voice" || e == "no-espeak" { no_voice_notice(); } else { eprintln!("Tongval: speech: {e}"); }
                }
            }
        }
        "stop" => {}
        "listen" => {
            let ctx = p.listen.clone();
            if let Some(code) = listen::ready(&ctx, |ok| js(format!("toast(L({}, {}))",
                jstr(if ok { "Het Nederlandse spraakmodel staat klaar: spreken kan nu." } else { "Het spraakmodel kon niet worden gedownload." }),
                jstr(if ok { "The Dutch speech model is ready: you can speak now." } else { "The speech model could not be downloaded." })))) {
                js(format!("TVN.listenErr({id}, {})", jstr(code)));
                return;
            }
            listen::listen(ctx, move |ev| match ev {
                listen::Ev::Listening => js(format!("TVN.listening({id})")),
                listen::Ev::Heard(t, fin) => js(format!("TVN.heard({id}, {}, {fin})", jstr(&t))),
                listen::Ev::Level(v) => js(format!("TVN.level({v})")),
                listen::Ev::Err(c) => js(format!("TVN.listenErr({id}, {})", jstr(c))),
            });
        }
        "stopListen" => listen::stop(),
        "save" => if let Some(d) = m.get("data").and_then(|x| x.as_str()) { save(d) },
        "export" => {
            let data = m.get("data").and_then(|x| x.as_str()).unwrap_or("").to_string();
            let name = m.get("name").and_then(|x| x.as_str()).unwrap_or("tongval.json").to_string();
            if let Some(app) = APP.get() {
                app.dialog().file().set_file_name(&name).add_filter("JSON", &["json"]).save_file(move |f| {
                    let Some(f) = f.and_then(|f| f.into_path().ok()) else { return };
                    let ok = std::fs::write(&f, data.as_bytes()).is_ok();
                    js(format!("TVN.exported({ok}, {})", jstr(&f.to_string_lossy())));
                });
            }
        }
        "voices" => send_voices(),
        "openVoices" => open_url(match OS {
            "windows" => "ms-settings:speech",
            "mac" => "x-apple.systempreferences:com.apple.preference.universalaccess?SpokenContent",
            _ => "https://github.com/femifleming/tongval#linux",
        }),
        "quit" => { if let Some(a) = APP.get() { a.exit(0); } }
        "smoke" => {
            out(&format!("smoke: {}", m));
            if let Some(a) = APP.get() { a.exit(if m.get("lessons").and_then(|x| x.as_i64()).unwrap_or(0) > 0 { 0 } else { 1 }); }
        }
        _ => {}
    }
}

fn send_voices() {
    let list = voice::rescan(&places().voice);
    js(format!("TVN.voices({list})"));
}

static NOTICE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
fn no_voice_notice() {
    if NOTICE.swap(true, std::sync::atomic::Ordering::SeqCst) { return; }
    let (nl, en) = match OS {
        "windows" => ("Geen Nederlandse stem gevonden. Voeg er een toe: Instellingen → Tijd en taal → Spraak → Stemmen toevoegen → Nederlands.",
                      "No Dutch voice found. Add one: Settings → Time & language → Speech → Add voices → Dutch."),
        _ => ("Geen Nederlandse stem gevonden. Installeer espeak-ng (sudo apt install espeak-ng) of render de neurale stemmen (zie de README).",
              "No Dutch voice found. Install espeak-ng (sudo apt install espeak-ng) or render the neural voices (see the README)."),
    };
    js(format!("toast(L({}, {}))", jstr(nl), jstr(en)));
}

fn open_url(u: &str) {
    let u = u.to_string();
    let _ = if cfg!(target_os = "macos") { std::process::Command::new("/usr/bin/open").arg(&u).spawn() }
    else if cfg!(target_os = "windows") { std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &u]).spawn() }
    else { std::process::Command::new("xdg-open").arg(&u).spawn() };
}

fn find_web(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(r) = app.path().resource_dir() { if r.join("web/index.html").exists() { return r.join("web"); } }
    let exe = std::env::current_exe().unwrap_or_default();
    let mut d = exe.parent();
    while let Some(x) = d { if x.join("web/index.html").exists() { return x.join("web"); } d = x.parent(); }
    PathBuf::from("web")
}
fn vosk_dirs(app: Option<&tauri::AppHandle>) -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Some(r) = app.and_then(|a| a.path().resource_dir().ok()) { v.push(r.join("vosk")); v.push(r); }
    if let Some(e) = std::env::current_exe().ok().and_then(|e| e.parent().map(|p| p.to_path_buf())) {
        v.push(e.join("vosk")); v.push(e.clone());
        let mut d = Some(e.as_path());
        while let Some(x) = d { v.push(x.join("vosk")); d = x.parent(); }   // working on it: desktop/vosk
    }
    v
}

// ------------------------------------------------------------------ checks without a window (CI)

fn cli(args: &[String]) -> Option<i32> {
    let model_root = data_root().join("Tongval").join("speech");
    let arg = |i: usize| args.get(i).cloned().unwrap_or_default();
    match args.get(1).map(|s| s.as_str()) {
        Some("--recognize") => {
            let ctx = listen::Ctx { lib_dirs: vosk_dirs(None), model_root };
            match listen::recognize_file(&ctx, Path::new(&arg(2))) { Ok(t) => { out(&format!("heard: {t}")); Some(0) } Err(e) => { out(&format!("error: {e}")); Some(1) } }
        }
        Some("--tts") => {
            let sys = voice::scan_sys();
            let Some(v) = sys.first() else { out("error: no system voice"); return Some(1) };
            match voice::system_tts(&arg(2), v) {
                Ok((wav, words)) => { let _ = std::fs::write(arg(3), &wav); out(&format!("voice: {} ({}), {} bytes, {} word timings", v.name, v.lang, wav.len(), words.len())); Some(0) }
                Err(e) => { out(&format!("error: {e}")); Some(1) }
            }
        }
        Some("--decode") => match voice::decode_to_wav(Path::new(&arg(2))) {
            Ok(w) => { let _ = std::fs::write(arg(3), &w); out(&format!("decoded: {} bytes", w.len())); Some(0) }
            Err(e) => { out(&format!("error: {e}")); Some(1) }
        },
        Some("--cache-key") => { out(&voice::cache_key(&arg(2))); Some(0) }
        _ => None,
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(code) = cli(&args) { std::process::exit(code); }

    let env = |k: &str| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    let support = data_root().join("Tongval");
    let dir = env("TONGVAL_HOME").unwrap_or_else(|| support.clone());
    let _ = std::fs::create_dir_all(&dir);
    let voice_dir = env("TONGVAL_VOICE").unwrap_or_else(|| support.join("voice"));
    let plays = env("TONGVAL_PLAYS").unwrap_or_else(|| data_root().join("Spreekbuis").join("plays.json"));
    // a test profile (TONGVAL_HOME) keeps its own theme, so a test neither sees nor changes the real one
    let theme_file = env("BORDWERKZEUG_THEME_DIR").or_else(|| env("TONGVAL_HOME")).unwrap_or_else(|| data_root().join("bordwerkzeug")).join("theme.svg");
    let smoke = std::env::var_os("TONGVAL_SMOKE").is_some();

    let (tx, rx) = mpsc::channel::<Value>();
    let _ = QUEUE.set(Mutex::new(tx));
    std::thread::spawn(move || { for m in rx { handle(m); } });

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("tongval", |_ctx, req, responder| {
            std::thread::spawn(move || responder.respond(serve(req)));
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let _ = APP.set(handle.clone());
            let ctx = Arc::new(listen::Ctx { lib_dirs: vosk_dirs(Some(&handle)), model_root: support.join("speech") });
            let _ = PLACES.set(Places { store: dir.join("progress.json"), dir: dir.clone(), theme: theme_file.clone(), voice: voice_dir.clone(), plays: plays.clone(), web: find_web(&handle), listen: ctx });
            std::thread::spawn(|| { voice::rescan(&places().voice); });

            let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(format!("{}/index.html", origin()).parse().expect("url")))
                .title("Tongval")
                .decorations(false)
                .inner_size(1200.0, 820.0)
                .min_inner_size(820.0, 600.0)
                .center()
                .disable_drag_drop_handler()   // the page takes a dropped theme file itself
                .initialization_script(PAGE_KIT)
                .on_navigation(|u| {
                    let local = u.scheme() == "tongval" || u.host_str() == Some("tongval.localhost") || u.scheme() == "blob";
                    if !local && (u.scheme() == "http" || u.scheme() == "https") { open_url(u.as_str()); return false; }
                    true
                });
            if smoke {
                b = b.on_page_load(|w, p| {
                    if p.event() == PageLoadEvent::Finished {
                        let text = std::env::var("TONGVAL_SMOKE").ok().filter(|t| t.len() > 1).unwrap_or_default();   // TONGVAL_SMOKE="tekst": speak that
                        let _ = w.eval(format!("window.TV_SMOKE_TEXT = {};", jstr(&text)) + SMOKE);
                    }
                });
            }
            let w = b.build()?;
            w.on_window_event(|e| match e {
                // progress is saved a moment after each change; on close, take the page's state once more
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    js("TVX.quit()".into());
                    if let Some(a) = APP.get() { let a = a.clone(); std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(1500)); a.exit(0); }); }
                }
                // a voice may just have been installed in Settings
                WindowEvent::Focused(true) => { std::thread::spawn(|| { send_voices(); js(format!("window.BordThemes && BordThemes.got({})", jstr(&theme()))); }); }
                _ => {}
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Tongval could not start");
    app.run(|_, ev| { if let tauri::RunEvent::Exit = ev { listen::cancel(); } });
}
