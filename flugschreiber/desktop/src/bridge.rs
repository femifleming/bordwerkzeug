// Everything the page asks of the shell, by the names the Mac app uses (app/Sources/main.swift).
use crate::{assist, hidden, importer, menu, net, remind, store, App};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex};
use std::time::Duration;
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

type Args = Map<String, Value>;
fn text(a: &Args, k: &str) -> String { a.get(k).and_then(Value::as_str).unwrap_or("").to_string() }

// a name a person gave, made into one that any disk takes
pub fn file_name(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_control() || "/:\\".contains(c) || (cfg!(windows) && "*?\"<>|".contains(c)) { '-' } else { c }).collect();
    let s: String = s.trim_matches([' ', '.']).chars().take(120).collect();
    let s = s.trim_end_matches([' ', '.']);
    if s.is_empty() { "Flugschreiber".into() } else if store::reserved(s) { format!("-{s}") } else { s.into() }
}

// a disk that has gone away may never answer; the page gets one in any case
fn within(seconds: u64, late: Value, work: impl FnOnce() -> Value + Send + 'static) -> Value {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || { let _ = tx.send(work()); });
    rx.recv_timeout(Duration::from_secs(seconds)).unwrap_or(late)
}

static MEMORY: Mutex<String> = Mutex::new(String::new());
static BOARD: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);
fn copy(t: &str) -> bool {
    // on a Mac this shell only runs as a test, and the clipboard there belongs to the person
    if cfg!(target_os = "macos") { *MEMORY.lock().unwrap() = t.into(); return true; }
    // on Linux what was copied is only there as long as somebody holds it
    let mut b = BOARD.lock().unwrap();
    if b.is_none() { *b = arboard::Clipboard::new().ok(); }
    b.as_mut().is_some_and(|b| if t.is_empty() { b.clear().is_ok() } else { b.set_text(t).is_ok() })
}
fn clipboard() -> String {
    if cfg!(target_os = "macos") { return MEMORY.lock().unwrap().clone(); }
    let mut b = BOARD.lock().unwrap();
    if b.is_none() { *b = arboard::Clipboard::new().ok(); }
    b.as_mut().and_then(|b| b.get_text().ok()).unwrap_or_default().replace("\r\n", "\n")
}

fn start(program: &str, args: &[&std::ffi::OsStr]) -> bool {
    let mut c = std::process::Command::new(program);
    c.args(args);
    // what the AppImage sets for itself must not reach other programs
    for k in ["LD_LIBRARY_PATH", "LD_PRELOAD", "GTK_PATH", "GTK_DATA_PREFIX", "GTK_EXE_PREFIX", "GTK_IM_MODULE_FILE", "GDK_PIXBUF_MODULE_FILE", "GDK_BACKEND", "GIO_EXTRA_MODULES", "GSETTINGS_SCHEMA_DIR", "PYTHONHOME", "PERLLIB", "QT_PLUGIN_PATH"] { if std::env::var_os("APPIMAGE").is_some() { c.env_remove(k); } }
    match c.spawn() { Ok(mut p) => { std::thread::spawn(move || { let _ = p.wait(); }); true } Err(_) => false }
}
pub fn open_link(url: &str) -> bool {
    let Ok(u) = url::Url::parse(url.trim()) else { return false };
    if !["http", "https", "mailto"].contains(&u.scheme()) { return false; }
    let s = std::ffi::OsStr::new(u.as_str());
    if cfg!(windows) { start("rundll32", &["url.dll,FileProtocolHandler".as_ref(), s]) } else if cfg!(target_os = "macos") { false } else { start("xdg-open", &[s]) }
}
fn reveal(p: &Path) -> bool {
    if cfg!(target_os = "macos") { return false; }
    if cfg!(windows) {
        let p = PathBuf::from(p.to_string_lossy().replace('/', "\\"));
        return if p.is_dir() { start("explorer", &[p.as_os_str()]) } else { let mut a = std::ffi::OsString::from("/select,"); a.push(&p); start("explorer", &[&a]) };
    }
    start("xdg-open", &[if p.is_dir() { p } else { p.parent().unwrap_or(p) }.as_os_str()])
}

fn saved(ok: bool, path: &Path, cancelled: bool, error: &str) -> Value { json!({ "ok": ok, "path": if ok { store::shown(path) } else { String::new() }, "cancelled": cancelled, "error": error }) }

impl App {
    fn dialog(&self) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
        let mut d = self.handle.dialog().file();
        if let Some(w) = self.handle.get_webview_window("main") { d = d.set_parent(&w); }
        if let Ok(p) = self.handle.path().document_dir() { d = d.set_directory(p); }
        d
    }
    fn pick_folder(&self, title: &str) -> Option<PathBuf> { self.dialog().set_title(title).blocking_pick_folder().and_then(|p| p.into_path().ok()) }

    // where a file goes: in a test a folder of the test, otherwise where the person says
    fn save_file(&self, name: &str, bytes: &[u8]) -> Value {
        let to = match &self.launch.selftest {
            Some(out) => { let d = out.join("exports"); let _ = std::fs::create_dir_all(&d); d.join(name) }
            None => match self.dialog().set_file_name(name).set_can_create_directories(true).blocking_save_file().and_then(|p| p.into_path().ok()) { Some(p) => p, None => return saved(false, Path::new(""), true, "") },
        };
        match store::write_atomic(&to, bytes) { Ok(()) => saved(true, &to, false, ""), Err(e) => saved(false, &to, false, &e.to_string()) }
    }

    pub fn run(&self, cmd: &str, a: &Args) -> Result<Value, String> {
        let t = |k: &str| text(a, k);
        let l = &self.launch;
        let test = l.selftest.as_deref();
        let no = |e: &str| json!({ "error": e });
        Ok(match cmd {
            "sys.info" => json!({
                "version": env!("CARGO_PKG_VERSION"), "selftest": test.is_some(), "phase": l.phase, "dataDir": store::shown(&self.store.dir), "backups": self.store.backup_names().len(),
                "languages": self.ling.languages(), "apple": "not a Mac", "testEndpoint": std::env::var("FLUG_TEST_ENDPOINT").unwrap_or_default(), "keys": false,
                "importFolder": l.import_folder, "importNotes": l.import_notes, "importShows": l.import_shows,
            }),

            // ---- bringing in ----
            "import.pick" => json!(if test.is_some() { String::new() } else { self.pick_folder("A folder of documents").map(|p| store::shown(&p)).unwrap_or_default() }),
            "import.scan" => importer::scan(Path::new(&t("path"))),
            "import.appleNotes" => {
                let f = t("file");
                if f.is_empty() { no("the Notes app is only on a Mac") } else { store::read_json(Path::new(&f)).filter(Value::is_object).unwrap_or_else(|| no(&format!("cannot read {f}"))) }
            }

            // ---- the app itself ----
            "app.quit" => { crate::quit_later(0); json!(true) }
            "sys.quit" => { let yes = l.importing() || test.is_some(); if yes { crate::quit_later(300); } json!(yes) }
            "sys.key" | "sys.mouse" | "sys.press" => json!(false),
            "sys.menuKeys" => menu::keys(),
            "sys.menuCommands" => menu::commands(),
            "sys.log" => { println!("[page] {}", t("msg")); json!(true) }
            // no picture of the window here; the tests go on without
            "sys.snapshot" => json!(false),
            "sys.testDone" => {
                let n = |k: &str| a.get(k).and_then(Value::as_i64).unwrap_or(-1);
                if let Some(out) = test { let _ = std::fs::write(out.join(format!("phase{}.log", l.phase)), t("log")); }
                println!("SELFTEST phase {}: {} passed, {} failed", l.phase, n("passed"), n("failed"));
                crate::exit_with(if n("failed") == 0 { 0 } else { 1 });
                json!(true)
            }

            // ---- the web, near and far ----
            "net.read" => { let h = self.handle.clone(); net::read(&t("url"), Box::new(move |u| hidden::look(&h, u))) }
            "assist.models" => assist::models(&t("endpoint")),
            "assist.chat" => { self.assist.chat(a); json!(true) }
            "assist.cancel" => { self.assist.cancel(&t("id")); json!(true) }

            // ---- copies ----
            "backup.now" => {
                let (s, gate) = (self.store.clone(), self.copying.clone());
                within(300, json!({ "ok": false, "path": "", "name": "", "error": "the copy is taking too long" }), move || { let _one = gate.lock(); s.backup_now() })
            }
            "backup.list" => self.store.backup_list(),
            "backup.read" => { let (s, n) = (self.store.clone(), t("name")); within(60, json!({ "ok": false, "library": null, "notes": [], "error": "the backup is taking too long to read" }), move || s.backup_read(&n)) }
            "backup.mirror" => { let (s, d) = (self.store.clone(), t("dir")); within(120, json!({ "ok": false, "path": "", "error": "the folder does not answer" }), move || s.backup_mirror(&d)) }
            "backup.save" => match a.get("archive").filter(|v| v.is_object()) {
                Some(v) => self.save_file(&(file_name(&t("name")) + ".flugschreiber.json"), &store::pretty(v)),
                None => saved(false, Path::new(""), false, "there is nothing to save"),
            },
            "backup.open" => {
                let bad = |cancelled: bool, e: &str| json!({ "ok": false, "archive": null, "path": "", "cancelled": cancelled, "error": e });
                let p = if test.is_some() { Some(PathBuf::from(t("path"))).filter(|p| !p.as_os_str().is_empty()) } else { self.dialog().add_filter("Flugschreiber", &["json"]).blocking_pick_file().and_then(|p| p.into_path().ok()) };
                let Some(p) = p else { return Ok(bad(true, "")) };
                let (cannot, not) = (bad(false, "the file cannot be read"), bad(false, "this is not a Flugschreiber file"));
                within(60, bad(false, "the file is taking too long to read"), move || {
                    if p.metadata().map_or(true, |m| m.len() >= 500_000_000) { return cannot; }
                    let Ok(b) = std::fs::read(&p) else { return cannot };
                    match store::parse(&b).filter(Value::is_object) { Some(v) => json!({ "ok": true, "archive": v, "path": store::shown(&p), "cancelled": false, "error": "" }), None => not }
                })
            }
            "sys.pickFolder" => {
                let p = if test.is_some() { let d = self.store.dir.join("picked"); let _ = std::fs::create_dir_all(&d); Some(d) } else { self.pick_folder("A folder for copies") };
                json!({ "path": p.map(|p| store::shown(&p)).unwrap_or_default() })
            }
            "sys.saveText" => self.save_file(&file_name(&t("name")), t("text").as_bytes()),
            "sys.export" => {
                let name = file_name(&t("name"));
                match test {
                    Some(out) => { let p = out.join(format!("export-{name}")); json!(if store::write_atomic(&p, t("text").as_bytes()).is_ok() { store::shown(&p) } else { String::new() }) }
                    None => self.save_file(&name, t("text").as_bytes())["path"].clone(),
                }
            }
            "sys.exportAll" => {
                let to = match test { Some(out) => Some(out.join("export-all")), None => self.pick_folder("Where the export goes").map(|p| p.join("Flugschreiber export")) };
                let Some(to) = to else { return Ok(json!(0)) };
                let mut n = 0;
                for f in a.get("files").and_then(Value::as_array).into_iter().flatten() {
                    let p = f["path"].as_str().unwrap_or("").split('/').filter(|s| !s.is_empty()).map(|s| if s == ".." { "-".into() } else { file_name(s) }).fold(to.clone(), |p, s| p.join(s));
                    if p == to { continue; }
                    if let Some(d) = p.parent() { let _ = std::fs::create_dir_all(d); }
                    if store::write_atomic(&p, f["text"].as_str().unwrap_or("").as_bytes()).is_ok() { n += 1; }
                }
                if n > 0 && test.is_none() { reveal(&to); }
                json!(n)
            }

            // ---- small things ----
            // no title bar: the page's header moves the window and two clicks there make it full screen
            "sys.drag" => { if test.is_none() { if let Some(w) = self.handle.get_webview_window("main") { let _ = w.start_dragging(); } } json!(true) }
            "sys.fullscreen" => { if test.is_none() { if let Some(w) = self.handle.get_webview_window("main") { let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false)); } } json!(true) }
            "sys.theme" => {
                let f = theme_file(l, &self.store.dir);
                json!(if std::fs::metadata(&f).is_ok_and(|m| m.len() <= 65536) { std::fs::read_to_string(&f).unwrap_or_default() } else { String::new() })
            }
            "sys.themeSave" => {
                let (f, s) = (theme_file(l, &self.store.dir), t("text"));
                json!(if s.is_empty() { std::fs::remove_file(&f).is_ok() } else {
                    let new = f.with_extension("new");
                    s.len() <= 65536 && f.parent().is_some_and(|d| std::fs::create_dir_all(d).is_ok()) && std::fs::write(&new, s).is_ok() && std::fs::rename(&new, &f).is_ok()
                })
            }
            "sys.copy" => json!(copy(&t("text"))),
            "sys.clipboard" => json!(clipboard()),
            "sys.open" => json!(test.is_some() || open_link(&t("url"))),
            "sys.reveal" => {
                let p = if t("path").is_empty() { self.store.dir.clone() } else { PathBuf::from(t("path")) };
                if test.is_none() && p.exists() { reveal(&p); }
                json!(p.exists())
            }

            // ---- reminders; the calendar of the system is only on a Mac ----
            "remind.set" => {
                let items = a.get("items").cloned().unwrap_or(json!([]));
                match test {
                    Some(out) => { let c = remind::clean(&items, chrono::Utc::now().timestamp_millis()); let _ = std::fs::write(out.join("reminders.json"), store::pretty(&remind::listed(&c))); remind::answer(c.len()) }
                    None => self.remind.set(&items),
                }
            }
            "remind.state" => json!({ "permission": "granted" }),
            "cal.state" | "cal.ask" => json!({ "permission": "unavailable" }),
            "cal.settings" => json!({ "ok": false }),
            "cal.test" => Value::Null,
            "cal.list" | "cal.events" | "cal.find" | "cal.save" | "cal.remove" | "cal.restore" => json!({ "ok": false, "code": "permission", "error": "the calendars of the system can only be read on a Mac", "calendars": [], "events": [], "items": [] }),

            // ---- language ----
            "ling.check" => self.ling.check(&t("text"), &t("language")),
            "ling.pos" => self.ling.kinds(&t("text")),
            "ling.neighbors" => json!(self.ling.neighbors(&t("word"), &t("language"))),
            "ling.complete" => json!(self.ling.complete(&t("prefix"))),
            // nothing here finds names; the page then leans on its own rules
            "ling.names" => a.get("texts").and_then(Value::as_array).into_iter().flatten().map(|_| json!([])).collect(),

            _ => return Err(format!("unknown command {cmd}")),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_for_files() {
        assert_eq!(file_name(" a/b:c\\d. "), "a-b-c-d");
        assert_eq!(file_name("../.."), "-");
        assert_eq!(file_name(" . "), "Flugschreiber");
        assert_eq!(file_name(&"x".repeat(300)).len(), 120);
    }
}

/// the suite's shared colour theme (kit/themes/THEMES.md); another data folder keeps its own, so a test never sees the real one
fn theme_file(l: &crate::Launch, data: &Path) -> PathBuf {
    let env = |k: &str| std::env::var_os(k).map(PathBuf::from).filter(|p| p.is_absolute());
    if let Some(d) = env("BORDWERKZEUG_THEME_DIR") { return d.join("theme.svg"); }
    if l.data.is_some() { return data.join("theme.svg"); }
    let base = if cfg!(windows) { env("APPDATA") } else { env("XDG_DATA_HOME").or_else(|| env("HOME").map(|h| h.join(".local/share"))) };
    base.map_or_else(|| data.join("theme.svg"), |b| b.join("bordwerkzeug/theme.svg"))
}
