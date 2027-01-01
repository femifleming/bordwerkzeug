// Flugschreiber for Windows and Linux. The Mac app is app/Sources; this is the same web interface (web/) in the web view
// of the system: WebView2 on Windows, WebKitGTK on Linux. It builds on a Mac too, but only to be tested there.
//
//   flugschreiber                              the app
//   flugschreiber --data <folder>              another data folder (or FLUGSCHREIBER_DIR)
//   flugschreiber --web <folder>               another interface (or FLUGSCHREIBER_WEB)
//   flugschreiber --selftest <out> --phase n   the tests of web/js/test, then quit (tests/run.sh)
//   flugschreiber --import-folder <folder>     bring in documents and quit; also --import-notes <file>, --import-shows <address>
//   flugschreiber --scan <folder> <out.json>   only write down what bringing in would read
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assist;
mod backup;
mod bridge;
mod hidden;
mod importer;
mod linguist;
mod menu;
mod net;
mod pdf;
mod remind;
mod store;
mod wording;

use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::http::{Request, Response};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const PAPER: tauri::window::Color = tauri::window::Color(0x0d, 0x0d, 0x0c, 255);

#[derive(Default)]
pub struct Launch {
    pub selftest: Option<PathBuf>,
    pub phase: i64,
    pub import_folder: String,
    pub import_notes: String,
    pub import_shows: String,
    data: Option<PathBuf>,
    web: Option<PathBuf>,
    scan: Option<(PathBuf, PathBuf)>,
}
impl Launch {
    fn read(args: impl Iterator<Item = String>) -> Launch {
        let mut l = Launch { phase: 1, ..Default::default() };
        let mut a = args;
        while let Some(k) = a.next() {
            let mut v = || a.next().unwrap_or_default();
            match k.as_str() {
                "--selftest" => l.selftest = Some(whole(&v())),
                "--phase" => l.phase = v().parse().unwrap_or(1),
                "--import-folder" => l.import_folder = store::shown(&whole(&v())),
                "--import-notes" => l.import_notes = store::shown(&whole(&v())),
                "--import-shows" => l.import_shows = v(),
                "--data" => l.data = Some(whole(&v())),
                "--web" => l.web = Some(whole(&v())),
                "--scan" => l.scan = Some((whole(&v()), whole(&v()))),
                _ => {}
            }
        }
        let env = |k: &str| std::env::var(k).ok().filter(|s| !s.is_empty()).map(|s| whole(&s));
        l.data = l.data.or_else(|| env("FLUGSCHREIBER_DIR"));
        l.web = l.web.or_else(|| env("FLUGSCHREIBER_WEB"));
        l
    }
    pub fn importing(&self) -> bool { !(self.import_folder.is_empty() && self.import_notes.is_empty() && self.import_shows.is_empty()) }
}
fn whole(p: &str) -> PathBuf { std::path::absolute(p).unwrap_or_else(|_| p.into()) }

pub struct App {
    pub launch: Launch,
    pub store: Arc<store::Store>,
    pub ling: linguist::Linguist,
    pub assist: Arc<assist::Assist>,
    pub remind: remind::Remind,
    pub copying: Arc<Mutex<()>>,
    pub handle: AppHandle,
    web: PathBuf,
    token: String,
    writes: mpsc::Sender<Box<dyn FnOnce() + Send>>,
    waiting: Mutex<HashMap<String, mpsc::Receiver<Reply>>>,
}
type Reply = Result<Vec<u8>, String>;
static APP: OnceLock<Arc<App>> = OnceLock::new();

// ---- folders ----
fn data_folder(l: &Launch) -> Result<PathBuf, String> {
    let env = |k: &str| std::env::var_os(k).map(PathBuf::from).filter(|p| p.is_absolute());
    if cfg!(target_os = "macos") {
        let p = l.data.clone().ok_or("on a Mac this build is only for tests: it needs --data <folder> or FLUGSCHREIBER_DIR. The Mac app is in app/")?;
        // the folder of the real app is out of bounds, also through links
        if let Some(home) = env("HOME") {
            let real = home.join("Library/Application Support/Flugschreiber");
            let (real, mut at) = (real.canonicalize().unwrap_or(real), p.as_path());
            let solid = loop { match at.canonicalize() { Ok(c) => break c.join(p.strip_prefix(at).unwrap_or(Path::new(""))), Err(_) => match at.parent() { Some(up) => at = up, None => break p.clone() } } };
            let low = |p: &Path| p.to_string_lossy().to_lowercase();
            if Path::new(&low(&solid)).starts_with(low(&real)) || Path::new(&low(&real)).starts_with(low(&solid)) { return Err("this is the folder of the real app; a test needs one of its own".into()); }
        }
        return Ok(p);
    }
    if let Some(p) = &l.data { return Ok(p.clone()); }
    if cfg!(windows) { return env("APPDATA").map(|p| p.join("Flugschreiber")).ok_or("APPDATA is not set".into()); }
    env("XDG_DATA_HOME").or_else(|| env("HOME").map(|h| h.join(".local/share"))).map(|p| p.join("flugschreiber")).ok_or("HOME is not set".into())
}
// resources lie beside the program, or in the folder of the source while it is being worked on
fn resource(app: &AppHandle, name: &str, source: &str) -> PathBuf {
    let packed = app.path().resource_dir().map(|d| d.join(name)).unwrap_or_default();
    if packed.is_dir() { return packed; }
    let exe = std::env::current_exe().unwrap_or_default();
    exe.ancestors().chain(std::env::current_dir().unwrap_or_default().ancestors()).map(|d| d.join(source)).find(|d| d.is_dir()).unwrap_or(packed)
}

// ---- one app per folder: two at once would write over each other ----
fn only_one(dir: &Path) -> Option<std::fs::File> {
    let f = std::fs::OpenOptions::new().create(true).truncate(false).write(true).open(dir.join(".lock"));
    let Ok(f) = f else { return None };
    match f.try_lock() {
        Err(std::fs::TryLockError::WouldBlock) => {
            // the one that runs comes forward instead
            let _ = std::fs::write(dir.join(".show"), "");
            eprintln!("Flugschreiber is already open on this folder");
            std::process::exit(3);
        }
        // some network folders cannot lock: then there is nothing to go by
        _ => Some(f),
    }
}

// ---- what the page gets ----
fn mime(ext: &str) -> &'static str {
    match ext {
        "html" => "text/html; charset=utf-8", "js" | "mjs" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8", "json" => "application/json",
        "ttf" => "font/ttf", "otf" => "font/otf", "png" => "image/png", "svg" => "image/svg+xml", "txt" => "text/plain; charset=utf-8", _ => "application/octet-stream",
    }
}
fn respond(status: u16, kind: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status).header("Content-Type", kind).header("Cache-Control", "no-store").header("X-Content-Type-Options", "nosniff").body(body).unwrap()
}
fn plain(status: u16, s: impl Into<String>) -> Response<Vec<u8>> { respond(status, "text/plain; charset=utf-8", s.into().into_bytes()) }
fn percent(s: &str) -> String {
    let (b, mut out, mut i) = (s.as_bytes(), vec![], 0);
    while i < b.len() {
        let v = (b[i] == b'%').then(|| b.get(i + 1..i + 3)).flatten().and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        if let Some(v) = v { out.push(v); i += 3 } else { out.push(b[i]); i += 1 }
    }
    String::from_utf8_lossy(&out).into_owned()
}
// a file of the interface; nothing outside its folder
fn page_file(web: &Path, path: &str) -> Option<(&'static str, Vec<u8>)> {
    let p = percent(path);
    let rel = if p.is_empty() || p == "/" { "index.html" } else { p.trim_start_matches('/') };
    if rel.split(['/', '\\']).any(|c| c == ".." || c.contains(':')) { return None; }
    let f = web.join(rel).canonicalize().ok().filter(|f| web.canonicalize().is_ok_and(|w| f.starts_with(w)))?;
    let d = std::fs::read(&f).ok()?;
    let d = if wording::applies(rel) { String::from_utf8(d).map(|s| wording::change(&s).into_bytes()).unwrap_or_else(|e| e.into_bytes()) } else { d };
    Some((mime(&f.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()), d))
}

fn serve(app: &Arc<App>, req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = req.uri().path().to_string();
    if path != "/__api" { return page_file(&app.web, &path).map(|(k, d)| respond(200, k, d)).unwrap_or_else(|| plain(404, "not found")); }
    let head = |k: &str| req.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    if head("X-Token") != app.token { return plain(403, "no"); }
    let (cmd, wait) = (head("X-Cmd"), head("X-Wait"));
    let rx = if wait.is_empty() {
        let args: Map<String, Value> = match store::parse(req.body()) { Some(Value::Object(m)) => m, _ => return plain(500, "bad message") };
        let (tx, rx) = mpsc::channel::<Reply>();
        if cmd.starts_with("store.") {
            // one after the other, in the order they came
            let a = app.clone();
            let job = Box::new(move || { let _ = tx.send(a.store.run(&cmd, &args).map(|v| v.to_string().into_bytes()).ok_or(format!("unknown command {cmd}"))); });
            if app.writes.send(job).is_err() { return plain(500, "the store has stopped"); }
        } else {
            let a = app.clone();
            std::thread::spawn(move || { let _ = tx.send(a.run(&cmd, &args).map(|v| v.to_string().into_bytes())); });
        }
        rx
    } else {
        match app.waiting.lock().unwrap().remove(&wait) { Some(rx) => rx, None => return plain(500, "nothing is waiting") }
    };
    match rx.recv_timeout(Duration::from_secs(20)) {
        Ok(Ok(b)) => respond(200, "application/json", b),
        Ok(Err(e)) => plain(500, e),
        Err(mpsc::RecvTimeoutError::Disconnected) => plain(500, "the command failed"),
        Err(_) => {
            static N: AtomicU64 = AtomicU64::new(1);
            let id = N.fetch_add(1, Ordering::Relaxed).to_string();
            app.waiting.lock().unwrap().insert(id.clone(), rx);
            plain(202, id)
        }
    }
}

// ---- the end ----
pub fn exit_with(code: i32) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(200));
        if let Some(a) = APP.get() { a.handle.exit(code); std::thread::sleep(Duration::from_millis(1500)); }
        std::process::exit(code);
    });
}
// what is still in the page is written down first; a page that hangs gets a second and a half
pub fn quit_later(ms: u64) {
    static ON: AtomicBool = AtomicBool::new(false);
    if ON.swap(true, Ordering::SeqCst) { return; }
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(ms));
        let Some(app) = APP.get() else { std::process::exit(0) };
        if let Some(w) = app.handle.get_webview_window("main") {
            remember(app, &w);
            let _ = w.eval("(async () => { try { if (window.fsFlush) await window.fsFlush(); } catch (e) {} window.__flushed = true; })()");
            let until = Instant::now() + Duration::from_millis(1500);
            while Instant::now() < until {
                let (tx, rx) = mpsc::channel();
                if w.eval_with_callback("!!window.__flushed", move |s| { let _ = tx.send(s); }).is_err() { break; }
                if rx.recv_timeout(Duration::from_millis(400)).is_ok_and(|s| s == "true") { break; }
                std::thread::sleep(Duration::from_millis(30));
            }
        }
        // and what has reached the shell is finished
        let (tx, rx) = mpsc::channel();
        let _ = app.writes.send(Box::new(move || { let _ = tx.send(()); }));
        let _ = rx.recv_timeout(Duration::from_secs(5));
        exit_with(0);
    });
}

// ---- the window ----
fn remember(app: &App, w: &tauri::WebviewWindow) {
    if app.launch.selftest.is_some() || w.is_minimized().unwrap_or(false) { return; }
    let file = app.store.dir.join(".window.json");
    let max = w.is_maximized().unwrap_or(false);
    let mut v = store::read_json(&file).unwrap_or(json!({}));
    if !v.is_object() { v = json!({}); }
    if let (false, Ok(p), Ok(s), Ok(f)) = (max, w.outer_position(), w.inner_size(), w.scale_factor()) {
        v = json!({ "x": p.x as f64 / f, "y": p.y as f64 / f, "w": s.width as f64 / f, "h": s.height as f64 / f });
    }
    v["max"] = json!(max);
    let _ = store::write_atomic(&file, &store::pretty(&v));
}
fn forward(w: &tauri::WebviewWindow) { let _ = w.unminimize(); let _ = w.show(); let _ = w.set_focus(); }
// a reminder was clicked
fn show_planner() {
    let Some(w) = APP.get().and_then(|a| a.handle.get_webview_window("main")) else { return };
    forward(&w);
    let _ = w.eval("(() => { let n = 0; const go = () => { if (window.fsCommand && document.querySelector('#tabs *') && document.querySelector('.page.on')) window.fsCommand('planner'); else if (n++ < 100) setTimeout(go, 100); }; go(); })()");
}

fn open_window(app: &AppHandle, a: &Arc<App>) -> tauri::Result<()> {
    let quiet = a.launch.selftest.is_some();
    let platform = if cfg!(windows) { "windows" } else { "linux" };
    let shim = include_str!("shim.js").replace("__TOKEN__", &a.token).replace("__PLATFORM__", platform).replace("__TEST__", if quiet { "true" } else { "false" }).replace("__KEYS__", &menu::for_page().to_string());
    let start = if cfg!(windows) { "http://flug.localhost/index.html" } else { "flug://localhost/index.html" };
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(start.parse().unwrap()))
        .title("Flugschreiber").decorations(false).inner_size(1280.0, 820.0).min_inner_size(860.0, 520.0).background_color(PAPER).initialization_script(shim)
        .zoom_hotkeys_enabled(false).disable_drag_drop_handler().focused(!a.launch.importing())
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .on_navigation(move |u| {
            if u.scheme() == "flug" || u.host_str() == Some("flug.localhost") || u.as_str() == "about:blank" { return true; }
            if !quiet { bridge::open_link(u.as_str()); }
            false
        })
        .on_new_window(move |u, _| { if !quiet { bridge::open_link(u.as_str()); } tauri::webview::NewWindowResponse::Deny });
    // on a Mac somebody is working beside the test: the window takes neither keyboard nor pointer, and leaves nothing in the Library
    if cfg!(target_os = "macos") { b = b.focusable(false).focused(false).incognito(true); }
    // the self-test looks at a narrow window as well
    if let (true, Some((x, y))) = (quiet, std::env::var("FLUG_TEST_SIZE").ok().and_then(|s| { let (x, y) = s.split_once('x')?; Some((x.parse::<f64>().ok()?, y.parse::<f64>().ok()?)) })) { b = b.inner_size(x, y); }
    let mut max = false;
    let old = if quiet { None } else { store::read_json(&a.store.dir.join(".window.json")) };
    let n = |k: &str| old.as_ref().and_then(|v| v[k].as_f64()).filter(|f| f.is_finite());
    if let (Some(x), Some(y), Some(w), Some(h)) = (n("x"), n("y"), n("w"), n("h")) {
        b = b.inner_size(w.clamp(860.0, 8000.0), h.clamp(520.0, 8000.0));
        // only where there is still a screen
        let there = app.available_monitors().unwrap_or_default().iter().any(|m| { let f = m.scale_factor(); let (p, s) = (m.position().to_logical::<f64>(f), m.size().to_logical::<f64>(f)); x + 200.0 > p.x && x + 100.0 < p.x + s.width && y + 10.0 > p.y && y + 60.0 < p.y + s.height });
        b = if there { b.position(x, y) } else { b.center() };
        max = old.as_ref().is_some_and(|v| v["max"] == true);
    } else { b = b.center(); }
    let w = b.build()?;
    #[cfg(target_os = "macos")]
    {
        w.set_ignore_cursor_events(true)?;
        // behind other windows WebKit slows a page down; the test has to go on there
        w.with_webview(|v| unsafe { let v = v.inner() as *mut objc2::runtime::AnyObject; let _: () = objc2::msg_send![v, _setWindowOcclusionDetectionEnabled: false]; })?;
        // out and in again, so that WebKit looks anew; the keyboard stays where it is
        let n = w.ns_window()? as *mut objc2::runtime::AnyObject;
        unsafe { let _: () = objc2::msg_send![n, orderOut: std::ptr::null_mut::<objc2::runtime::AnyObject>()]; let _: () = objc2::msg_send![n, orderFrontRegardless]; }
    }
    if max { let _ = w.maximize(); }
    Ok(())
}

fn on_menu(app: &AppHandle, id: &str) {
    let Some(w) = app.get_webview_window("main") else { return };
    let id = id.split(' ').next().unwrap_or("");
    match id.split_once(':') {
        Some(("app", "quit")) => quit_later(0),
        Some(("win", "min")) => { let _ = w.minimize(); }
        Some(("win", _)) => { let _ = if w.is_maximized().unwrap_or(false) { w.unmaximize() } else { w.maximize() }; }
        Some(("edit", what)) => { let _ = w.eval(format!("window.__flugEdit && window.__flugEdit({})", json!(what))); }
        _ => { let _ = w.eval(format!("window.__flug && window.__flug({}, 'menu')", json!(id))); }
    }
}

fn token() -> String {
    // the hasher of the standard library starts from random numbers of the system
    use std::hash::{BuildHasher, Hasher};
    (0..4).map(|_| format!("{:016x}", std::collections::hash_map::RandomState::new().build_hasher().finish())).collect()
}

fn setup(app: &AppHandle, launch: Launch, dir: PathBuf, locked: bool) -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory)?;
    let store = Arc::new(store::Store::new(&dir));
    if locked { store.sweep(); }
    let (writes, jobs) = mpsc::channel::<Box<dyn FnOnce() + Send>>();
    std::thread::spawn(move || for j in jobs { let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(j)); });
    // yesterday's state is copied before anything of today is written
    if launch.selftest.is_none() { let s = store.clone(); let _ = writes.send(Box::new(move || { s.daily_backup(); })); }
    let web = launch.web.clone().unwrap_or_else(|| resource(app, "web", "web"));
    if !web.join("index.html").is_file() { return Err(format!("the interface is not in {}", web.display()).into()); }
    let h = app.clone();
    let say: assist::Say = Arc::new(move |v| { if let Some(w) = h.get_webview_window("main") { let _ = w.eval(format!("window.fsAssist && window.fsAssist({v})")); } });
    let a = Arc::new(App {
        ling: linguist::Linguist::new(&resource(app, "dict", "desktop/dict")), assist: assist::Assist::new(say), remind: remind::Remind::new(Arc::new(show_planner)),
        copying: Arc::default(), handle: app.clone(), web, token: token(), writes, waiting: Mutex::default(), launch, store,
    });
    let _ = APP.set(a.clone());
    #[cfg(not(target_os = "macos"))]
    { app.set_menu(menu::build(app)?)?; app.on_menu_event(|app, ev| on_menu(app, ev.id().as_ref())); }
    if a.launch.selftest.is_some() {
        std::thread::spawn(|| { std::thread::sleep(Duration::from_secs(300)); eprintln!("SELFTEST timed out"); std::process::exit(2); });
    }
    open_window(app, &a)?;
    let show = a.store.dir.join(".show");
    let _ = std::fs::remove_file(&show);
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        if show.exists() && std::fs::remove_file(&show).is_ok() { if let Some(w) = a.handle.get_webview_window("main") { forward(&w); } }
    });
    Ok(())
}

fn main() {
    let launch = Launch::read(std::env::args().skip(1));
    if let Some((from, to)) = &launch.scan {
        std::process::exit(if store::write_atomic(to, &store::pretty(&importer::scan(from))).is_ok() { 0 } else { 1 });
    }
    let dir = data_folder(&launch).unwrap_or_else(|e| { eprintln!("{e}"); std::process::exit(2) });
    if let Err(e) = std::fs::create_dir_all(&dir) { eprintln!("cannot use {}: {e}", dir.display()); std::process::exit(2); }
    if let Some(out) = &launch.selftest { let _ = std::fs::create_dir_all(out); }
    let lock = only_one(&dir);
    let locked = lock.is_some();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("flug", |ctx, req, responder| {
            // only the window of the app is answered, never the hidden one with a page of the web in it
            let own = ctx.webview_label() == "main";
            std::thread::spawn(move || responder.respond(match APP.get() { Some(a) if own => serve(a, req), _ => plain(404, "not found") }));
        })
        .on_window_event(|w, ev| if let (true, WindowEvent::CloseRequested { api, .. }) = (w.label() == "main", ev) { api.prevent_close(); quit_later(0); })
        .setup(move |app| setup(app.handle(), launch, dir, locked))
        .build(tauri::generate_context!())
        .unwrap_or_else(|e| { eprintln!("Flugschreiber cannot start: {e}"); std::process::exit(2) });
    app.run(move |_, ev| { let _hold = &lock; if let RunEvent::ExitRequested { code: None, api, .. } = ev { api.prevent_exit(); quit_later(0); } });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_files_of_the_interface() {
        let t = store::tests::Folder::new();
        let web = t.0.join("web");
        std::fs::create_dir_all(web.join("js/ui")).unwrap();
        std::fs::write(web.join("index.html"), "hi").unwrap();
        std::fs::write(web.join("js/ui/a b.js"), "toast('cmd-S')").unwrap();
        std::fs::write(t.0.join("secret.txt"), "no").unwrap();
        assert_eq!(page_file(&web, "/").unwrap(), ("text/html; charset=utf-8", b"hi".to_vec()));
        assert_eq!(page_file(&web, "/js/ui/a%20b.js").unwrap().1, b"toast('ctrl-S')");
        for p in ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5Csecret.txt", "/js", "/nothing.js"] { assert!(page_file(&web, p).is_none(), "{p}"); }
    }
    #[test]
    fn launch_arguments() {
        let l = Launch::read(["--selftest", "/tmp/out", "--phase", "3", "--import-shows", "https://example.org", "--data", "/tmp/data"].map(String::from).into_iter());
        assert_eq!((l.phase, l.selftest.is_some(), l.importing(), l.import_shows.as_str()), (3, true, true, "https://example.org"));
        assert!(l.data.unwrap().ends_with("data"));
    }
    #[cfg(target_os = "macos")]
    #[test]
    fn never_the_real_folder_on_a_mac() {
        let of = |p: Option<PathBuf>| data_folder(&Launch { data: p, ..Default::default() });
        let real = PathBuf::from(std::env::var("HOME").unwrap()).join("Library/Application Support");
        assert!(of(None).is_err() && of(Some(real.join("Flugschreiber"))).is_err() && of(Some(real.join("flugschreiber/notes"))).is_err() && of(Some(real)).is_err());
        assert!(of(Some(std::env::temp_dir().join("flug-x"))).is_ok());
    }
}
