// Wirewood for Windows and Linux (and macOS, though the Mac app is app/main.swift).
//
// The same lessons (web/) in the system's web view: WebView2 on Windows, WebKitGTK on Linux. The pages are
// served through the wirewood:// scheme, as on the Mac, and everything a page can't do itself goes to
// api.rs through POST /__api (the Mac app uses a WebKit message handler; ww.js picks whichever is there).
//
//   wirewood                     the app
//   wirewood --selftest [track]  run every track's checks, print them, quit (exit 1 if any fail)
//   wirewood --e2e [verify]      the end-to-end test (its own progress file)
// Environment: WIREWOOD_WEB=dir reads the pages from there; WIREWOOD_SELFTEST_OUT=file also writes the self-test there.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod api;
mod tools;

use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::http::{Request, Response};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

pub fn quit(code: i32) {
    api::stop_all_lua();
    match APP.get() {
        Some(a) => { let a = a.clone(); std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_millis(200)); a.exit(code); std::process::exit(code); }); }
        None => std::process::exit(code),
    }
}

fn origin() -> &'static str { if cfg!(target_os = "windows") { "http://wirewood.localhost" } else { "wirewood://localhost" } }

fn mime(ext: &str) -> &'static str {
    match ext {
        "html" => "text/html; charset=utf-8", "js" | "mjs" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8",
        "json" => "application/json", "ttf" => "font/ttf", "woff2" => "font/woff2", "woff" => "font/woff", "png" => "image/png", "svg" => "image/svg+xml", "wav" => "audio/wav",
        "txt" | "fs" | "ps" | "tal" | "nib" | "h" | "c" | "cpp" | "lua" | "md" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 3 <= b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) { out.push(v); i += 3; continue; }
        }
        out.push(b[i]); i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn respond(status: u16, ctype: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder().status(status).header("Content-Type", ctype).header("Cache-Control", "no-store")
        .header("Access-Control-Allow-Origin", "*").body(body).unwrap()
}

/// wirewood://localhost/<path>: a page from web/, or a request for api.rs (POST /__api {name, args}).
fn serve(req: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = req.uri().path().to_string();
    if path == "/__api" {
        let v: Value = serde_json::from_slice(req.body()).unwrap_or(Value::Null);
        let name = v.get("name").and_then(|x| x.as_str()).unwrap_or("");
        let args = v.get("args").and_then(|x| x.as_object()).cloned().unwrap_or_else(Map::new);
        // floating window: the page's top bar moves it (one press) or toggles full screen (double press)
        if name == "window.drag" || name == "window.zoom" {
            if let Some(w) = APP.get().and_then(|a| a.get_webview_window("main")) {
                let _ = if name == "window.drag" { w.start_dragging() } else { w.set_fullscreen(!w.is_fullscreen().unwrap_or(false)) };
            }
            return respond(200, "application/json", b"{\"ok\":true}".to_vec());
        }
        let out = if name.is_empty() { json!({"ok": false, "error": "bad request"}) } else { api::api(name, &args) };
        return respond(200, "application/json", serde_json::to_vec(&out).unwrap_or_default());
    }
    let rel = percent_decode(if path.is_empty() || path == "/" { "/index.html" } else { &path });
    let rel = rel.trim_start_matches('/');
    if rel.split('/').any(|c| c == ".." ) { return respond(404, "text/plain", b"not found".to_vec()); }
    let file = api::places().web.join(rel);
    match std::fs::read(&file) {
        Ok(d) => respond(200, mime(&file.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()), d),
        Err(_) => respond(404, "text/plain", b"not found".to_vec()),
    }
}

/// web/: $WIREWOOD_WEB, the bundle's resources, or (working on it) a web/ folder above the program
fn find_web(app: &tauri::AppHandle) -> PathBuf {
    if let Some(w) = std::env::var_os("WIREWOOD_WEB") { return PathBuf::from(w); }
    if let Ok(r) = app.path().resource_dir() {
        if r.join("web/index.html").exists() { return r.join("web"); }
    }
    let exe = std::env::current_exe().unwrap_or_default();
    let mut d: Option<&Path> = exe.parent();
    while let Some(x) = d {
        if x.join("web/index.html").exists() { return x.join("web"); }
        d = x.parent();
    }
    PathBuf::from("web")
}

fn open_external(url: &str) {
    let u = url.to_string();
    let _ = if tools::MAC { tools::command(Path::new("/usr/bin/open")).arg(&u).spawn() }
    else if tools::WINDOWS { tools::command(Path::new("rundll32")).args(["url.dll,FileProtocolHandler", &u]).spawn() }
    else { tools::command(Path::new("xdg-open")).arg(&u).spawn() };
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let has = |f: &str| args.iter().any(|a| a == f);
    let after = |f: &str| args.iter().position(|a| a == f).and_then(|i| args.get(i + 1)).filter(|x| !x.starts_with('-')).cloned();
    let selftest = has("--selftest");
    let e2e = has("--e2e");
    let mut start = String::new();
    if e2e { start = "#/e2e".into(); if let Some(x) = after("--e2e") { start += &format!("?{x}"); } }
    if selftest { start = "#/selftest".into(); if let Some(t) = after("--selftest") { start += &format!("?track={t}"); } }
    if has("--shot") { eprintln!("--shot is a Mac app feature (it photographs the WKWebView)"); }

    let (support, documents) = api::data_dirs();
    for d in [&support, &documents, &documents.join("plugins")] { let _ = std::fs::create_dir_all(d); }

    // what every page gets before it runs: the way to the API, and the test flags
    let mut boot = String::from("window.WW_API = function (m) { return fetch('/__api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) }).then(function (r) { return r.json(); }); };\n");
    if e2e { boot += "window.WIREWOOD_E2E = true;\n"; }
    if selftest { boot += "window.WIREWOOD_TEST = true;\n"; }
    if e2e || selftest { boot += "window.alert = function () {}; window.confirm = function () { return true; };\n"; }

    let app = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("wirewood", |_ctx, req, responder| {
            std::thread::spawn(move || responder.respond(serve(req)));
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let _ = api::PLACES.set(api::Places { support: support.clone(), documents: documents.clone(), web: find_web(&handle), e2e, test_run: selftest || e2e });
            let _ = APP.set(handle.clone());
            std::thread::spawn(|| { api::tools(); });   // look for the tools while the window opens

            let view = Submenu::with_items(app, "View", true, &[
                &MenuItem::with_id(app, "rack", "The Rack", true, Some("CmdOrCtrl+1"))?,
                &MenuItem::with_id(app, "reload", "Reload", true, Some("CmdOrCtrl+R"))?,
                &MenuItem::with_id(app, "files", "Show My Files", true, None::<&str>)?,
            ])?;
            let menu = if tools::MAC {
                let m = Menu::default(&handle)?; m.append(&view)?; m
            } else {
                let file = Submenu::with_items(app, "File", true, &[&PredefinedMenuItem::quit(app, Some("Quit Wirewood"))?])?;
                let edit = Submenu::with_items(app, "Edit", true, &[
                    &PredefinedMenuItem::undo(app, None)?, &PredefinedMenuItem::redo(app, None)?, &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, None)?, &PredefinedMenuItem::copy(app, None)?, &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?])?;
                Menu::with_items(app, &[&file, &edit, &view])?
            };
            app.set_menu(menu)?;
            app.on_menu_event(|app, ev| {
                let Some(w) = app.get_webview_window("main") else { return };
                match ev.id().as_ref() {
                    "rack" => { let _ = w.eval("location.hash = '#/'"); }
                    "reload" => { let _ = w.eval("location.reload()"); }
                    "files" => api::open_folder(&api::places().documents),
                    _ => {}
                }
            });

            let url = format!("{}/index.html{}", origin(), start);
            let boot = format!("{boot}window.WIREWOOD_THEME = {};\n", api::theme_text());
            let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(url.parse().expect("url")))
                .title("Wirewood")
                .decorations(false)
                .inner_size(1440.0, 900.0)
                .min_inner_size(1000.0, 680.0)
                .background_color(tauri::window::Color(10, 10, 10, 255))
                .center()
                .disable_drag_drop_handler()   // the page takes a dropped theme file itself
                .initialization_script(&boot)
                .on_navigation(|u| {
                    let local = u.scheme() == "wirewood" || u.host_str() == Some("wirewood.localhost");
                    if !local && (u.scheme() == "http" || u.scheme() == "https") { open_external(u.as_str()); return false; }
                    true
                })
                .build()?;
            let page = win.clone();
            win.on_window_event(move |ev| if let tauri::WindowEvent::Focused(true) = ev {   // the shared theme may have been changed in another app
                let _ = page.eval(&format!("window.BordThemes && BordThemes.got && BordThemes.got({})", api::theme_text()));
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Wirewood could not start");
    app.run(|_app, ev| { if let RunEvent::Exit = ev { api::stop_all_lua(); } });
}
