// Every request from the pages: name + arguments in, a JSON object out. The same requests, with the same
// answers, as api() in app/main.swift (the Mac app), done the Windows / Linux way.

use crate::tools::*;
use base64::Engine;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

// ------------------------------------------------------------------ places on disk

pub struct Places {
    pub support: PathBuf,    // progress
    pub documents: PathBuf,  // what you make
    pub web: PathBuf,        // the pages (and the examples the tools need)
    pub e2e: bool,
    pub test_run: bool,
}
pub static PLACES: OnceLock<Places> = OnceLock::new();
pub fn places() -> &'static Places { PLACES.get().expect("places") }

pub fn data_dirs() -> (PathBuf, PathBuf) {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    let support = dirs::data_dir().unwrap_or_else(|| home.join(".local/share")).join("Wirewood");
    let documents = dirs::document_dir().unwrap_or_else(|| home.clone()).join("Wirewood");
    (support, documents)
}

fn b64(d: &[u8]) -> String { base64::engine::general_purpose::STANDARD.encode(d) }
fn s<'a>(a: &'a Map<String, Value>, k: &str) -> Option<&'a str> { a.get(k).and_then(|v| v.as_str()) }
fn f(a: &Map<String, Value>, k: &str) -> Option<f64> { a.get(k).and_then(|v| v.as_f64()) }
fn yes(a: &Map<String, Value>, k: &str) -> bool { a.get(k).and_then(|v| v.as_bool()).unwrap_or(false) }
fn strs(a: &Map<String, Value>, k: &str) -> Vec<String> {
    a.get(k).and_then(|v| v.as_array()).map(|v| v.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
}
fn no_env() -> HashMap<String, String> { HashMap::new() }

static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
fn short_id() -> String {
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("{:08x}", ((t as u64) ^ (n.wrapping_mul(0x9E37_79B9_7F4A_7C15))) as u32)
}

pub fn temp_dir() -> PathBuf {
    let d = std::env::temp_dir().join(format!("wirewood-{}", short_id()));
    let _ = std::fs::create_dir_all(&d);
    d
}
struct Tmp(PathBuf);
impl Drop for Tmp { fn drop(&mut self) { let _ = std::fs::remove_dir_all(&self.0); } }

fn write(p: &Path, text: &str) { if let Some(d) = p.parent() { let _ = std::fs::create_dir_all(d); } let _ = std::fs::write(p, text); }
/// {files: {name: text}} into a folder (names stay inside it)
fn put_files(a: &Map<String, Value>, d: &Path) {
    if let Some(m) = a.get("files").and_then(|v| v.as_object()) {
        for (n, v) in m { if let (true, Some(body)) = (safe_rel(n), v.as_str()) { write(&d.join(n), body); } }
    }
}
fn safe_rel(n: &str) -> bool { !n.contains("..") && !Path::new(n).is_absolute() }
/// A compiler's messages as the pages read them: on Windows the temp folder is cut off the program's own files
/// (clang writes C:\...\main.c:4:16, and the pages look for main.c after a slash, a space or a line's start), and no \r.
fn compiler_text(dir: &Path, raw: String) -> String {
    if !WINDOWS { return raw; }
    let d = dir.to_string_lossy().into_owned();
    raw.replace(&format!("{d}\\"), "").replace(&format!("{}/", d.replace('\\', "/")), "").replace("\r\n", "\n")
}
fn exe_name(base: &str) -> String { if WINDOWS { format!("{base}.exe") } else { base.to_string() } }

// ------------------------------------------------------------------ the tools on this computer

pub struct Tools {
    pub cc: Option<PathBuf>, pub cxx: Option<PathBuf>, pub msvc_clang: bool,
    pub gforth: Option<PathBuf>, pub gs: Option<PathBuf>,
    pub uxnasm: Option<PathBuf>, pub uxncli: Option<PathBuf>, pub uxnemu: Option<PathBuf>,
    pub luajit: Option<PathBuf>, pub lua_include: Option<PathBuf>,
    pub avrgcc: Option<PathBuf>, pub armgcc: Option<PathBuf>, pub arduino: Option<PathBuf>,
    pub juce: Option<PathBuf>, pub cmake: Option<PathBuf>, pub ninja: Option<PathBuf>,
}
static TOOLS: OnceLock<Tools> = OnceLock::new();
pub fn tools() -> &'static Tools {
    TOOLS.get_or_init(|| {
        let home = dirs::home_dir().unwrap_or_default();
        let cc = if MAC { which(&["/usr/bin/clang", "clang"]) } else { which(&["clang", "gcc", "cc"]) };
        let cxx = if MAC { which(&["/usr/bin/clang++", "clang++"]) } else { which(&["clang++", "g++", "c++"]) };
        // clang on Windows (from LLVM) targets MSVC: no libm, programs end in .exe
        let msvc_clang = WINDOWS && cc.as_ref().map(|p| p.to_string_lossy().to_lowercase().contains("llvm")).unwrap_or(false);
        let lua_include = ["/opt/homebrew/include/luajit-2.1", "/usr/local/include/luajit-2.1", "/usr/include/luajit-2.1", "/opt/local/include/luajit-2.1"]
            .iter().map(PathBuf::from).chain(std::env::var_os("LUAJIT_INCLUDE").map(PathBuf::from))
            .find(|p| p.join("lua.h").exists());
        let mut arduino_paths: Vec<String> = vec!["arduino-cli".into()];
        if MAC { arduino_paths.push("/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli".into()); }
        if WINDOWS {
            for r in program_files() { arduino_paths.push(r.join("Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe").to_string_lossy().into_owned()); }
        }
        let ap: Vec<&str> = arduino_paths.iter().map(|s| s.as_str()).collect();
        let juce = std::env::var_os("JUCE_DIR").map(PathBuf::from).into_iter()
            .chain(["partials/JUCE", "JUCE", "faltung/JUCE"].iter().map(|d| home.join(d)))
            .find(|p| p.join("CMakeLists.txt").exists());
        Tools {
            cc, cxx, msvc_clang,
            gforth: which(&["gforth", "gforth-fast"]),
            gs: which(&["gs", "gswin64c", "gswin32c"]),
            uxnasm: which(&["uxnasm"]), uxncli: which(&["uxncli"]), uxnemu: which(&["uxnemu"]),
            luajit: which(&["luajit"]), lua_include,
            avrgcc: which(&["avr-gcc", "/opt/homebrew/opt/avr-gcc@9/bin/avr-gcc"]),
            armgcc: which(&["arm-none-eabi-gcc"]),
            arduino: which(&ap),
            juce, cmake: which(&["cmake"]), ninja: which(&["ninja"]),
        }
    })
}
/// a sibling tool: avr-gcc -> avr-size, next to it
fn sibling(p: &Path, from: &str, to: &str) -> PathBuf {
    let name = p.file_name().map(|n| n.to_string_lossy().replace(from, to)).unwrap_or_default();
    let c = p.with_file_name(&name);
    if c.exists() { c } else { which(&[&name.trim_end_matches(".exe").to_string()]).unwrap_or(c) }
}

// ------------------------------------------------------------------ the SP-1, over USB serial

struct Serial { port: Box<dyn serialport::SerialPort>, buf: Vec<u8> }
impl Serial {
    fn open(path: &str) -> Option<Serial> {
        let port = serialport::new(path, 115_200).timeout(Duration::from_millis(10)).open().ok()?;
        Some(Serial { port, buf: Vec::new() })
    }
    fn write(&mut self, d: &[u8]) { for c in d.chunks(256) { let _ = self.port.write_all(c); } let _ = self.port.flush(); }
    /// The next line, or None when nothing came for `seconds`.
    fn line(&mut self, seconds: f64) -> Option<String> {
        let end = Instant::now() + Duration::from_secs_f64(seconds);
        loop {
            if let Some(i) = self.buf.iter().position(|&b| b == 10) {
                let l: Vec<u8> = self.buf.drain(..=i).collect();
                return Some(String::from_utf8_lossy(&l[..l.len() - 1]).trim_matches(|c: char| c.is_control()).to_string());
            }
            if Instant::now() > end { return None; }
            let mut tmp = [0u8; 4096];
            match self.port.read(&mut tmp) {
                Ok(n) if n > 0 => self.buf.extend_from_slice(&tmp[..n]),
                _ => std::thread::sleep(Duration::from_millis(10)),
            }
        }
    }
    /// Opening the port makes the SP-1 replay its stored log: wait it out.
    fn settle(&mut self) {
        let end = Instant::now() + Duration::from_secs(12);
        while Instant::now() < end {
            match self.line(1.5) { Some(l) => if l.contains("STORED LOG: end") { std::thread::sleep(Duration::from_millis(200)); break; }, None => break }
        }
        while self.line(0.05).is_some() {}
    }
}
fn sp1_ports() -> Vec<String> {
    if WINDOWS {
        let mut v: Vec<String> = serialport::available_ports().unwrap_or_default().into_iter()
            .filter(|p| matches!(p.port_type, serialport::SerialPortType::UsbPort(_))).map(|p| p.port_name).collect();
        v.sort(); v
    } else {
        let prefixes: &[&str] = if MAC { &["cu.usbmodem"] } else { &["ttyACM"] };
        let mut v: Vec<String> = std::fs::read_dir("/dev").map(|rd| rd.flatten().filter_map(|e| {
            let n = e.file_name().to_string_lossy().into_owned();
            if prefixes.iter().any(|p| n.starts_with(p)) { Some(format!("/dev/{n}")) } else { None }
        }).collect()).unwrap_or_default();
        v.sort(); v
    }
}

// ------------------------------------------------------------------ Lua sessions (the norns module) and plug-in builds

struct LuaSession { child: Child, stdin: Option<std::process::ChildStdin>, out: Arc<Mutex<Vec<u8>>>, err: Arc<Mutex<Vec<u8>>>, dir: PathBuf, last: Instant }
impl LuaSession {
    fn start(code: &str, harness: Option<&str>) -> Option<LuaSession> {
        let lj = tools().luajit.clone()?;
        let dir = temp_dir();
        write(&dir.join("script.lua"), code);
        let mut args = vec!["script.lua".to_string()];
        if let Some(h) = harness {
            if safe_rel(h) {
                if let Ok(t) = std::fs::read_to_string(places().web.join(h)) { write(&dir.join("harness.lua"), &t); args = vec!["harness.lua".into(), "script.lua".into()]; }
            }
        }
        let mut child = command(&lj).args(&args).current_dir(&dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().ok()?;
        let out = Arc::new(Mutex::new(Vec::new()));
        let err = Arc::new(Mutex::new(Vec::new()));
        for (pipe, buf, cap) in [(child.stdout.take().map(|p| Box::new(p) as Box<dyn Read + Send>), out.clone(), 8_000_000usize),
                                 (child.stderr.take().map(|p| Box::new(p) as Box<dyn Read + Send>), err.clone(), 200_000usize)] {
            std::thread::spawn(move || {
                if let Some(mut p) = pipe {
                    let mut tmp = [0u8; 8192];
                    while let Ok(n) = p.read(&mut tmp) { if n == 0 { break; } let mut b = buf.lock().unwrap(); if b.len() < cap { b.extend_from_slice(&tmp[..n]); } }
                }
            });
        }
        let stdin = child.stdin.take();
        Some(LuaSession { child, stdin, out, err, dir, last: Instant::now() })
    }
    fn alive(&mut self) -> bool { matches!(self.child.try_wait(), Ok(None)) }
    fn send(&mut self, lines: &[String]) {
        self.last = Instant::now();
        if !lines.is_empty() && self.alive() {
            if let Some(si) = self.stdin.as_mut() { let _ = si.write_all((lines.join("\n") + "\n").as_bytes()); let _ = si.flush(); }
        }
    }
    fn take(&self) -> (String, String) {
        let o = String::from_utf8_lossy(&std::mem::take(&mut *self.out.lock().unwrap())).into_owned();
        let e = String::from_utf8_lossy(&std::mem::take(&mut *self.err.lock().unwrap())).into_owned();
        (o, e)
    }
    fn stop(&mut self) { let _ = self.child.kill(); let _ = self.child.wait(); let _ = std::fs::remove_dir_all(&self.dir); }
}
static LUA: OnceLock<Mutex<HashMap<String, Arc<Mutex<LuaSession>>>>> = OnceLock::new();
fn lua() -> &'static Mutex<HashMap<String, Arc<Mutex<LuaSession>>>> { LUA.get_or_init(|| Mutex::new(HashMap::new())) }
pub fn stop_all_lua() { for (_, s) in lua().lock().unwrap().drain() { s.lock().unwrap().stop(); } }

#[derive(Default)]
struct Job { log: String, done: bool, ok: bool }
static JOBS: OnceLock<Mutex<HashMap<String, Arc<Mutex<Job>>>>> = OnceLock::new();
fn jobs() -> &'static Mutex<HashMap<String, Arc<Mutex<Job>>>> { JOBS.get_or_init(|| Mutex::new(HashMap::new())) }

/// A plug-in's four-letter code: "W" and three letters from a hash of the whole name (same as the Mac app).
fn plugin_code(name: &str) -> String {
    let mut h: u32 = 2166136261;
    for b in name.bytes() { h = (h ^ b as u32).wrapping_mul(16777619); }
    let abc: Vec<char> = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz".chars().collect();
    let mut out = String::from("W");
    for _ in 0..3 { out.push(abc[(h % abc.len() as u32) as usize]); h /= abc.len() as u32; }
    out
}

fn vst3_dir() -> PathBuf {
    if WINDOWS { dirs::data_local_dir().unwrap_or_default().join("Programs").join("Common").join("VST3") }
    else if MAC { dirs::home_dir().unwrap_or_default().join("Library/Audio/Plug-Ins/VST3") }
    else { dirs::home_dir().unwrap_or_default().join(".vst3") }
}

fn er301_unavailable() -> Value {
    json!({"ok": false, "unavailable": true,
           "error": format!("ER-301 packages are built by the Mac app (the firmware trees, the emulator and the module's compiler are set up for macOS); on {} the er-301 units module runs its simulator only", os_name())})
}

fn reveal(p: &Path) {
    let p = p.to_path_buf();
    std::thread::spawn(move || {
        let _ = if MAC { command(Path::new("/usr/bin/open")).arg("-R").arg(&p).spawn() }
        else if WINDOWS {
            if p.is_dir() { command(Path::new("explorer")).arg(&p).spawn() } else { command(Path::new("explorer")).arg(format!("/select,{}", p.display())).spawn() }
        } else {
            let d = if p.is_dir() { p.clone() } else { p.parent().map(|x| x.to_path_buf()).unwrap_or(p.clone()) };
            command(Path::new("xdg-open")).arg(d).spawn()
        };
    });
}
pub fn open_folder(p: &Path) {
    let p = p.to_path_buf();
    let _ = if MAC { command(Path::new("/usr/bin/open")).arg(&p).spawn() }
    else if WINDOWS { command(Path::new("explorer")).arg(&p).spawn() }
    else { command(Path::new("xdg-open")).arg(&p).spawn() };
}

fn list_files(root: &Path) -> Vec<String> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<String>) {
        if let Ok(rd) = std::fs::read_dir(dir) {
            for e in rd.flatten() {
                let p = e.path();
                let rel = p.strip_prefix(root).unwrap_or(&p).components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect::<Vec<_>>().join("/");
                out.push(rel);
                if p.is_dir() { walk(root, &p, out); }
            }
        }
    }
    let mut v = Vec::new();
    walk(root, root, &mut v);
    let pkg_dir = regex::Regex::new(r"^er301/[^/]+/").unwrap();
    let pkg = regex::Regex::new(r"^er301/[a-z][a-z0-9]*$").unwrap();
    let mut v: Vec<String> = v.into_iter().filter(|x| !x.starts_with("plugins/") && !x.ends_with(".DS_Store") && !x.ends_with("desktop.ini") && !pkg_dir.is_match(x) && !pkg.is_match(x)).collect();
    v.sort();
    v
}

fn proc_running(name: &str) -> (bool, String) {
    if WINDOWS {
        let r = run_simple(Path::new("tasklist"), &["/FI", &format!("IMAGENAME eq {name}.exe"), "/NH"], None, 5.0);
        let o = t(&r.out);
        (o.to_lowercase().contains(&format!("{name}.exe").to_lowercase()), o)
    } else {
        let r = run_simple(&which(&["pgrep"]).unwrap_or("/usr/bin/pgrep".into()), &["-x", name], None, 5.0);
        (r.status == 0, t(&r.out))
    }
}

/// the colour theme all Bordwerkzeug apps share (kit/themes/THEMES.md): the page reads it, this only carries the text.
/// A test run has none, unless it is given a folder of its own.
fn theme_file() -> Option<PathBuf> {
    if let Some(d) = std::env::var_os("BORDWERKZEUG_THEME_DIR").filter(|d| !d.is_empty()) { return Some(PathBuf::from(d).join("theme.svg")); }
    let p = places();
    if p.e2e || p.test_run { return None; }
    p.support.parent().map(|d| d.join("bordwerkzeug").join("theme.svg"))
}
/// as a JavaScript string
pub fn theme_text() -> String {
    let t = theme_file().filter(|f| std::fs::metadata(f).map(|m| m.len() <= 65536).unwrap_or(false)).and_then(|f| std::fs::read(f).ok());
    Value::String(t.map(|d| String::from_utf8_lossy(&d).into_owned()).unwrap_or_default()).to_string()
}
fn save_theme(text: &str) -> std::io::Result<()> {
    let Some(f) = theme_file() else { return Ok(()) };
    if text.is_empty() { return match std::fs::remove_file(&f) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e), _ => Ok(()) }; }
    if text.len() > 65536 { return Err(std::io::ErrorKind::InvalidInput.into()); }
    if let Some(d) = f.parent() { std::fs::create_dir_all(d)?; }
    let tmp = f.with_extension(format!("{}.tmp", std::process::id()));
    std::fs::write(&tmp, text).and_then(|_| std::fs::rename(&tmp, &f)).inspect_err(|_| { let _ = std::fs::remove_file(&tmp); })
}

// ------------------------------------------------------------------ the API

pub fn api(name: &str, a: &Map<String, Value>) -> Value {
    let p = places();
    let tl = tools();
    match name {
        "progress.load" => {
            let file = p.support.join(if p.e2e { "progress-e2e.json" } else { "progress.json" });
            match std::fs::read(&file).ok().and_then(|d| serde_json::from_slice::<Value>(&d).ok()) {
                Some(o) => json!({"ok": true, "progress": o}),
                None => json!({"ok": true, "progress": null}),
            }
        }
        "progress.save" => {
            let file = p.support.join(if p.e2e { "progress-e2e.json" } else { "progress.json" });
            match a.get("progress").and_then(|v| serde_json::to_vec_pretty(v).ok()) {
                Some(d) => {
                    let tmp = file.with_extension("json.tmp");
                    let ok = std::fs::write(&tmp, &d).and_then(|_| std::fs::rename(&tmp, &file)).is_ok();
                    json!({"ok": ok})
                }
                None => json!({"ok": false}),
            }
        }
        "theme.save" => match save_theme(s(a, "text").unwrap_or("")) { Ok(_) => json!({"ok": true}), Err(e) => json!({"ok": false, "error": e.to_string()}) },
        "file.save" => {
            let (Some(n), Some(text)) = (s(a, "name"), s(a, "text")) else { return json!({"ok": false}) };
            if !safe_rel(n) { return json!({"ok": false}); }
            let file = p.documents.join(n);
            if let Some(d) = file.parent() { let _ = std::fs::create_dir_all(d); }
            match std::fs::write(&file, text) { Ok(_) => json!({"ok": true, "path": file.to_string_lossy()}), Err(e) => json!({"ok": false, "error": e.to_string()}) }
        }
        "file.load" => {
            let Some(n) = s(a, "name") else { return json!({"ok": false}) };
            if !safe_rel(n) { return json!({"ok": false}); }
            match std::fs::read_to_string(p.documents.join(n)) { Ok(t) => json!({"ok": true, "text": t}), Err(_) => json!({"ok": false}) }
        }
        "file.delete" => {
            let Some(n) = s(a, "name") else { return json!({"ok": false}) };
            if !safe_rel(n) || n.is_empty() { return json!({"ok": false}); }
            let file = p.documents.join(n);
            let r = if file.is_dir() { std::fs::remove_dir_all(&file) } else { std::fs::remove_file(&file) };
            match r { Ok(_) => json!({"ok": true}), Err(e) => json!({"ok": false, "error": e.to_string()}) }
        }
        "proc.running" => {
            let (running, pids) = proc_running(s(a, "name").unwrap_or("-"));
            json!({"ok": true, "running": running, "pids": pids})
        }
        "proc.stop" => {
            let n = s(a, "name").unwrap_or("-");
            if n != "uxnemu" { return json!({"ok": false}); }
            if WINDOWS { run_simple(Path::new("taskkill"), &["/IM", "uxnemu.exe", "/F"], None, 5.0); }
            else { run_simple(&which(&["pkill"]).unwrap_or("/usr/bin/pkill".into()), &["-x", n], None, 5.0); }
            json!({"ok": true})
        }
        "file.list" => json!({"ok": true, "files": list_files(&p.documents)}),
        "reveal" => {
            let path = s(a, "path").map(|x| {
                if let Some(rest) = x.strip_prefix("~/") { dirs::home_dir().unwrap_or_default().join(rest) } else { PathBuf::from(x) }
            }).unwrap_or(p.documents.clone());
            reveal(&path);
            json!({"ok": true})
        }
        "tools" => json!({
            "ok": true, "clang": tl.cc.is_some(), "gforth": tl.gforth.is_some(), "gs": tl.gs.is_some(),
            "uxn": tl.uxnasm.is_some() && tl.uxncli.is_some(), "uxnemu": tl.uxnemu.is_some(), "juce": tl.juce.is_some() && tl.cmake.is_some(),
            "documents": p.documents.to_string_lossy(), "avr": tl.avrgcc.is_some(), "arm": tl.armgcc.is_some(), "arduino": tl.arduino.is_some(),
            "lua": tl.luajit.is_some() && (tl.lua_include.is_some() || WINDOWS), "er301": false,
            "python": python(&p.support, &[]).map(|x| json!(x.version)).unwrap_or(json!(false)),
            "numpy": python(&p.support, &["numpy".to_string()]).map(|x| x.has.contains(&"numpy".to_string())).unwrap_or(false),
            "torch": python(&p.support, &["torch".to_string()]).map(|x| x.has.contains(&"torch".to_string())).unwrap_or(false),
            "go": which(&["go", "/usr/local/go/bin/go"]).is_some(),
            "os": if MAC { "mac" } else if WINDOWS { "windows" } else { "linux" },
            "compiler": tl.cc.as_ref().map(|c| c.to_string_lossy().into_owned()).unwrap_or_default()
        }),
        "c.run" => {
            let cpp = s(a, "lang") == Some("cpp");
            let Some(compiler) = (if cpp { tl.cxx.clone() } else { tl.cc.clone() }) else {
                return json!({"ok": false, "stage": "compile", "errors": format!("no C compiler on {} ({})", os_name(), install_hint("cc"))});
            };
            let code = s(a, "code").unwrap_or("");
            let audio = s(a, "mode") == Some("audio");
            let secs = f(a, "seconds").unwrap_or(2.0).min(30.0);
            let d = Tmp(temp_dir());
            let src = d.0.join(if cpp { "main.cpp" } else { "main.c" });
            write(&src, code);
            let inc = p.web.join("examples").join("c");
            let prog = d.0.join(exe_name("prog"));
            let mut args: Vec<String> = vec!["-O2".into(), "-I".into(), inc.to_string_lossy().into(), "-o".into(), prog.to_string_lossy().into(), src.to_string_lossy().into()];
            if yes(a, "lua") {
                if let Some(li) = &tl.lua_include {
                    args.extend(["-I".into(), li.to_string_lossy().into_owned()]);
                    if let Some(lib) = li.parent().and_then(|x| x.parent()).map(|x| x.join("lib")) { if lib.exists() { args.extend(["-L".into(), lib.to_string_lossy().into_owned()]); } }
                    args.push("-lluajit-5.1".into());
                }
            }
            for extra in strs(a, "includes") { if safe_rel(&extra) { args.insert(0, p.web.join(&extra).to_string_lossy().into()); args.insert(0, "-I".into()); } }
            if cpp { args.push("-std=c++17".into()); } else { args.push("-std=c11".into()); if !tl.msvc_clang { args.push("-lm".into()); } }
            if tl.msvc_clang { args.insert(0, "-D_CRT_SECURE_NO_WARNINGS".into()); }
            // M_PI and the POSIX calls the Mac's headers give without asking: glibc and Windows want a define first
            if WINDOWS { args.insert(0, "-D_USE_MATH_DEFINES".into()); } else if !MAC { args.insert(0, "-D_DEFAULT_SOURCE".into()); }
            if audio { args.insert(0, "-DWW_AUDIO=1".into()); args.insert(0, format!("-DWW_SECONDS={secs}")); }
            // the first build after Windows starts can take a long while (the compiler looks for Visual Studio, the virus scanner reads everything)
            let c = run(&compiler, &args, Some(&d.0), None, if WINDOWS { 120.0 } else { 30.0 }, &no_env());
            if c.timed_out { return json!({"ok": false, "stage": "compile", "errors": "the compiler took too long and was stopped (the first build after starting up can be slow: run it again)"}); }
            if c.status != 0 { return json!({"ok": false, "stage": "compile", "errors": compiler_text(&d.0, t(&c.err) + &t(&c.out))}); }
            let wav = d.0.join("out.wav");
            let run_args: Vec<String> = if audio { vec![wav.to_string_lossy().into()] } else { strs(a, "args") };
            let stdin = s(a, "stdin").map(|x| x.as_bytes().to_vec());
            let r = run(&prog, &run_args, Some(&d.0), stdin.as_deref(), 10.0, &no_env());
            let mut res = json!({"ok": r.status == 0 && !r.timed_out, "stage": "run", "stdout": t(&r.out), "stderr": t(&r.err),
                                 "status": r.status, "timedOut": r.timed_out, "warnings": compiler_text(&d.0, t(&c.err))});
            if let Ok(w) = std::fs::read(&wav) { res["wav"] = json!(b64(&w)); }
            res
        }
        "forth.run" => {
            let Some(g) = &tl.gforth else { return json!({"ok": false, "errors": format!("gforth isn't installed ({})", install_hint("gforth"))}) };
            let d = Tmp(temp_dir());
            for f in ["pebble.fs", "wav.fs", "midi.fs", "nib.fs", "arp.nib", "song.fs"] { let _ = std::fs::copy(p.web.join("examples").join(f), d.0.join(f)); }
            write(&d.0.join("main.fs"), s(a, "code").unwrap_or(""));
            let r = run(g, &["main.fs".into(), "-e".into(), "bye".into()], Some(&d.0), None, f(a, "seconds").unwrap_or(10.0), &no_env());
            let mut res = json!({"ok": r.status == 0 && !r.timed_out, "stdout": t(&r.out), "stderr": t(&r.err), "timedOut": r.timed_out});
            for (k, file) in [("wav", "out.wav"), ("midi", "out.mid")] { if let Ok(w) = std::fs::read(d.0.join(file)) { res[k] = json!(b64(&w)); } }
            res
        }
        "ps.run" => {
            let Some(gs) = &tl.gs else { return json!({"ok": false, "errors": format!("Ghostscript isn't installed ({})", install_hint("gs"))}) };
            let d = Tmp(temp_dir());
            let src = d.0.join("main.ps");
            write(&src, s(a, "code").unwrap_or(""));
            if s(a, "as") == Some("stdout") {
                let r = run(gs, &["-q", "-dNODISPLAY", "-dBATCH", "-dNOPAUSE", "-dNOSAFER"].iter().map(|x| x.to_string()).chain([src.to_string_lossy().into_owned()]).collect::<Vec<_>>(), Some(&d.0), None, 15.0, &no_env());
                return json!({"ok": r.status == 0, "stdout": b64(&r.out), "stderr": t(&r.err)});
            }
            let png = d.0.join("page.png");
            let dpi = a.get("dpi").and_then(|v| v.as_i64()).unwrap_or(72);
            let args: Vec<String> = ["-q", "-dBATCH", "-dNOPAUSE", "-dSAFER", "-sDEVICE=png16m", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4"].iter().map(|x| x.to_string())
                .chain([format!("-r{dpi}"), "-o".into(), png.to_string_lossy().into(), src.to_string_lossy().into()]).collect();
            let r = run(gs, &args, Some(&d.0), None, 15.0, &no_env());
            let mut res = json!({"ok": r.status == 0, "stdout": t(&r.out), "stderr": t(&r.err)});
            if let Ok(png) = std::fs::read(&png) { res["png"] = json!(b64(&png)); }
            res
        }
        "uxn.run" => {
            let (Some(asm), Some(cli)) = (&tl.uxnasm, &tl.uxncli) else { return json!({"ok": false, "errors": format!("uxn isn't installed (uxnasm / uxncli: {})", install_hint("uxn"))}) };
            let d = temp_dir();
            write(&d.join("main.tal"), s(a, "code").unwrap_or(""));
            let c = run(asm, &["main.tal".into(), "main.rom".into()], Some(&d), None, 10.0, &no_env());
            let asm_text = t(&c.out) + &t(&c.err);
            if c.status != 0 { let _ = std::fs::remove_dir_all(&d); return json!({"ok": false, "stage": "assemble", "errors": asm_text}); }
            if yes(a, "emu") {
                if let Some(emu) = &tl.uxnemu {
                    let _ = command(emu).arg(d.join("main.rom")).current_dir(&d).spawn();
                    return json!({"ok": true, "stage": "emu", "assembler": asm_text});
                }
            }
            let d = Tmp(d);
            let rom = std::fs::read(d.0.join("main.rom")).unwrap_or_default();
            let r = run(cli, &["main.rom".into()], Some(&d.0), None, f(a, "seconds").unwrap_or(5.0), &no_env());
            json!({"ok": !r.timed_out, "stage": "run", "stdout": b64(&r.out), "text": t(&r.out), "stderr": t(&r.err), "assembler": asm_text, "rom": b64(&rom), "timedOut": r.timed_out})
        }
        "mcu.size" => {
            let target = s(a, "target").unwrap_or("avr");
            let cpp = s(a, "lang") == Some("cpp");
            let d = Tmp(temp_dir());
            let src_name = if cpp { "main.cpp" } else { "main.c" };
            write(&d.0.join(src_name), s(a, "code").unwrap_or(""));
            let cxxflags: Vec<String> = if cpp { vec!["-x".into(), "c++".into(), "-fno-exceptions".into(), "-fno-rtti".into()] } else { vec![] };
            if target == "avr" {
                let Some(g) = &tl.avrgcc else { return json!({"ok": false, "errors": format!("avr-gcc isn't installed ({})", install_hint("avr"))}) };
                let mut args: Vec<String> = vec!["-mmcu=atmega328p".into(), "-Os".into(), "-DF_CPU=16000000UL".into()];
                args.extend(cxxflags); args.extend(["-o".into(), "main.elf".into(), src_name.into()]);
                let c = run(g, &args, Some(&d.0), None, 30.0, &no_env());
                if c.status != 0 { return json!({"ok": false, "stage": "compile", "errors": t(&c.err)}); }
                let sz = run_simple(&sibling(g, "avr-gcc", "avr-size"), &["-A", "main.elf"], Some(&d.0), 10.0);
                let dis = run_simple(&sibling(g, "avr-gcc", "avr-objdump"), &["-d", "--no-show-raw-insn", "main.elf"], Some(&d.0), 10.0);
                let x = text(&dis.out, 400_000);
                let asm = x.lines().skip_while(|l| !l.contains("<main>:")).take(160).collect::<Vec<_>>().join("\n");
                return json!({"ok": true, "size": t(&sz.out), "asm": asm, "warnings": t(&c.err)});
            }
            let Some(g) = &tl.armgcc else { return json!({"ok": false, "errors": format!("arm-none-eabi-gcc isn't installed ({})", install_hint("arm"))}) };
            let mut args: Vec<String> = if target == "m4" { vec!["-mcpu=cortex-m4".into(), "-mfpu=fpv4-sp-d16".into()] } else { vec!["-mcpu=cortex-m7".into(), "-mfpu=fpv5-d16".into()] };
            args.extend(["-mthumb", "-mfloat-abi=hard", "-Os", "-ffunction-sections"].iter().map(|x| x.to_string()));
            args.extend(cxxflags); args.extend(["-c".into(), "-o".into(), "main.o".into(), src_name.into()]);
            let c = run(g, &args, Some(&d.0), None, 30.0, &no_env());
            if c.status != 0 { return json!({"ok": false, "stage": "compile", "errors": t(&c.err)}); }
            let sz = run_simple(&sibling(g, "arm-none-eabi-gcc", "arm-none-eabi-size"), &["-A", "main.o"], Some(&d.0), 10.0);
            let dis = run_simple(&sibling(g, "arm-none-eabi-gcc", "arm-none-eabi-objdump"), &["-d", "--no-show-raw-insn", "main.o"], Some(&d.0), 10.0);
            let x = text(&dis.out, 200_000);
            json!({"ok": true, "size": t(&sz.out), "asm": x.lines().take(200).collect::<Vec<_>>().join("\n"), "warnings": t(&c.err)})
        }
        "arduino.boards" => {
            let Some(cli) = &tl.arduino else { return json!({"ok": false, "error": format!("arduino-cli wasn't found ({})", install_hint("arduino"))}) };
            let r = run_simple(cli, &["board", "list", "--format", "json"], None, 20.0);
            json!({"ok": r.status == 0, "json": t(&r.out), "error": t(&r.err)})
        }
        "arduino.cores" => {
            let Some(cli) = &tl.arduino else { return json!({"ok": false, "error": "arduino-cli wasn't found"}) };
            let r = run_simple(cli, &["core", "list"], None, 20.0);
            json!({"ok": r.status == 0, "text": t(&r.out)})
        }
        "arduino.build" => {
            let Some(cli) = &tl.arduino else { return json!({"ok": false, "error": format!("arduino-cli wasn't found ({})", install_hint("arduino"))}) };
            let d = Tmp(temp_dir());
            let sk = d.0.join("sketch");
            write(&sk.join("sketch.ino"), s(a, "code").unwrap_or(""));
            let mut args: Vec<String> = vec!["compile".into(), "--fqbn".into(), s(a, "fqbn").unwrap_or("arduino:avr:uno").into(), sk.to_string_lossy().into()];
            if yes(a, "upload") { if let Some(port) = s(a, "port") { args.extend(["--upload".into(), "--port".into(), port.into()]); } }
            let r = run(cli, &args, None, None, 300.0, &no_env());
            json!({"ok": r.status == 0, "output": t(&r.out), "errors": t(&r.err)})
        }
        "lua.run" => {
            let Some(lj) = &tl.luajit else { return json!({"ok": false, "errors": format!("LuaJIT isn't installed ({})", install_hint("luajit"))}) };
            let d = Tmp(temp_dir());
            write(&d.0.join("main.lua"), s(a, "code").unwrap_or(""));
            let stdin = s(a, "stdin").map(|x| x.as_bytes().to_vec());
            let r = run(lj, &["main.lua".into()], Some(&d.0), stdin.as_deref(), f(a, "seconds").unwrap_or(5.0), &no_env());
            json!({"ok": r.status == 0 && !r.timed_out, "stdout": t(&r.out), "stderr": t(&r.err), "timedOut": r.timed_out, "version": "LuaJIT 2.1 (Lua 5.1)"})
        }
        "py.run" => {
            let need = strs(a, "need");
            let Some(py) = python(&p.support, &need) else {
                return json!({"ok": false, "missing": ["python"], "errors": format!("Python 3 isn't installed ({})", install_hint("python"))});
            };
            let missing: Vec<String> = need.iter().filter(|n| !py.has.contains(n)).cloned().collect();
            if !missing.is_empty() {
                return json!({"ok": false, "missing": missing, "version": py.version, "errors": format!("this step needs {} for Python ({} -m pip install {})", missing.join(" and "), py.path.display(), missing.join(" "))});
            }
            let d = Tmp(temp_dir());
            put_files(a, &d.0);
            let main_file = s(a, "main").filter(|n| safe_rel(n)).unwrap_or("main.py");
            if let Some(code) = s(a, "code") { write(&d.0.join(main_file), code); }
            let mut args: Vec<String> = vec!["-B".into(), main_file.into()];
            args.extend(strs(a, "args"));
            let env: HashMap<String, String> = [("PYTHONHASHSEED", "0"), ("PYTHONIOENCODING", "utf-8"), ("PYTHONUTF8", "1"), ("PYTHON_COLORS", "0"), ("PYTHONPATH", "")]
                .iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            let r = run(&py.path, &args, Some(&d.0), Some(s(a, "stdin").unwrap_or("").as_bytes()), f(a, "seconds").unwrap_or(10.0).min(120.0), &env);
            let real = std::fs::canonicalize(&d.0).unwrap_or(d.0.clone());
            let clean = |x: String| {
                let mut x = x.replace("\r\n", "\n");
                for dir in [&real, &d.0] { let dir = dir.to_string_lossy(); x = x.replace(&format!("{}{}", dir.trim_start_matches("\\\\?\\"), std::path::MAIN_SEPARATOR), ""); }
                x
            };
            json!({"ok": r.status == 0 && !r.timed_out, "stdout": clean(text(&r.out, 2_000_000)), "stderr": clean(t(&r.err)), "status": r.status, "timedOut": r.timed_out, "version": py.version})
        }
        "go.run" => {
            let Some(go) = which(&["go", "/usr/local/go/bin/go"]) else {
                return json!({"ok": false, "missing": ["go"], "errors": format!("Go isn't installed ({})", install_hint("go"))});
            };
            let d = Tmp(temp_dir());
            put_files(a, &d.0);
            if !d.0.join("go.mod").exists() { write(&d.0.join("go.mod"), "module wirewood\n\ngo 1.21\n"); }
            let args: Vec<String> = if yes(a, "test") { vec!["test".into(), "./...".into()] } else { vec!["run".into(), ".".into()] };
            let env: HashMap<String, String> = [("GOFLAGS", "-mod=mod"), ("GOPROXY", "off"), ("GOTOOLCHAIN", "local"), ("GOTELEMETRY", "off")].iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            let r = run(&go, &args, Some(&d.0), Some(s(a, "stdin").unwrap_or("").as_bytes()), f(a, "seconds").unwrap_or(60.0).min(120.0), &env);
            json!({"ok": r.status == 0 && !r.timed_out, "stdout": t(&r.out), "stderr": t(&r.err), "timedOut": r.timed_out})
        }
        "lua.start" => {
            let Some(ses) = LuaSession::start(s(a, "code").unwrap_or(""), s(a, "harness")) else {
                return json!({"ok": false, "errors": format!("LuaJIT isn't installed ({})", install_hint("luajit"))});
            };
            let id = short_id();
            let ses = Arc::new(Mutex::new(ses));
            {
                let mut m = lua().lock().unwrap();
                let old: Vec<String> = m.iter().filter(|(_, v)| v.lock().unwrap().last.elapsed() > Duration::from_secs(120)).map(|(k, _)| k.clone()).collect();
                for k in old { if let Some(v) = m.remove(&k) { v.lock().unwrap().stop(); } }
                m.insert(id.clone(), ses.clone());
            }
            std::thread::sleep(Duration::from_millis(f(a, "wait").unwrap_or(60.0) as u64));
            let mut sl = ses.lock().unwrap();
            let (o, e) = sl.take();
            json!({"ok": true, "id": id, "out": o, "err": e, "alive": sl.alive()})
        }
        "lua.send" => {
            let ses = lua().lock().unwrap().get(s(a, "id").unwrap_or("")).cloned();
            let Some(ses) = ses else { return json!({"ok": false, "errors": "that Lua session has ended"}) };
            ses.lock().unwrap().send(&strs(a, "lines"));
            std::thread::sleep(Duration::from_millis(f(a, "wait").unwrap_or(15.0).min(500.0) as u64));
            let mut sl = ses.lock().unwrap();
            let (o, e) = sl.take();
            json!({"ok": true, "out": o, "err": e, "alive": sl.alive()})
        }
        "lua.stop" => {
            if let Some(ses) = lua().lock().unwrap().remove(s(a, "id").unwrap_or("")) { ses.lock().unwrap().stop(); }
            json!({"ok": true})
        }
        "sp1.ports" => json!({"ok": true, "ports": sp1_ports()}),
        "sp1.hello" => {
            let mut found = Vec::new();
            for port in sp1_ports() {
                let Some(mut sp) = Serial::open(&port) else { continue };
                sp.settle(); sp.write(b"SCQ HELLO\n");
                let mut who = String::new();
                let end = Instant::now() + Duration::from_secs(3);
                while Instant::now() < end { match sp.line(0.5) { Some(l) => if l.starts_with("SLEEPCOUSONIQUE") { who = l; break; }, None => break } }
                found.push(json!({"port": port, "answer": who}));
            }
            json!({"ok": true, "sp1": found})
        }
        "sp1.try" => {
            let ports = sp1_ports();
            let port = s(a, "port").map(String::from).or_else(|| ports.first().cloned());
            let Some(port) = port else { return json!({"ok": false, "error": "no SP-1 plugged in (and the Sleepcousonique editor closed: it holds the port)"}) };
            let Some(mut sp) = Serial::open(&port) else { return json!({"ok": false, "error": format!("couldn't open {port} (is the Sleepcousonique editor holding it?)")}) };
            let body = s(a, "text").unwrap_or("").as_bytes().to_vec();
            sp.settle();
            sp.write(format!("SCQ TRY {}\n", body.len()).as_bytes()); sp.write(&body);
            let end = Instant::now() + Duration::from_secs(6);
            let mut lines: Vec<String> = Vec::new();
            while Instant::now() < end {
                let Some(l) = sp.line(0.5) else { break };
                if l.contains("SCQ HANDS") { continue; }
                lines.push(l.clone());
                if l.starts_with("OK") || l.starts_with("ERR") {
                    let tail = lines[lines.len().saturating_sub(8)..].join("\n");
                    return json!({"ok": l.starts_with("OK"), "answer": l, "port": port, "log": tail});
                }
            }
            json!({"ok": false, "error": "the SP-1 didn't answer: is it on, and running Sleepcousonique 1.4 or later?", "log": lines[lines.len().saturating_sub(8)..].join("\n")})
        }
        "plugin.build" => plugin_build(a),
        "plugin.status" => {
            let j = jobs().lock().unwrap().get(s(a, "job").unwrap_or("")).cloned();
            let Some(j) = j else { return json!({"ok": false}) };
            let j = j.lock().unwrap();
            let chars: Vec<char> = j.log.chars().collect();
            let tail: String = chars[chars.len().saturating_sub(12000)..].iter().collect();
            json!({"ok": true, "done": j.done, "built": j.ok, "log": tail})
        }
        "er301.tools" => json!({"ok": true, "build": false, "emu": false, "hw": false, "asm": false,
            "why": format!("ER-301 packages are built by the Mac app; on {} this module runs its simulator", os_name()),
            "hwWhy": "the module's compiler and firmware trees are set up for macOS", "firmware": "", "gcc": "",
            "folder": p.documents.join("er301").to_string_lossy()}),
        "er301.build" | "er301.emu" | "er301.asm" => er301_unavailable(),
        "er301.card" => json!({"ok": true, "cards": []}),
        "selftest.done" => {
            let lines = strs(a, "lines");
            let failed = a.get("failed").and_then(|v| v.as_i64()).unwrap_or(0);
            let mut out = lines.join("\n");
            out.push_str(if failed == 0 { "\nselftest: all good\n" } else { "\n" });
            if failed != 0 { out.push_str(&format!("selftest: {failed} failed\n")); }
            print!("{out}");
            if let Some(f) = std::env::var_os("WIREWOOD_SELFTEST_OUT") { let _ = std::fs::write(f, &out); }
            crate::quit(if failed == 0 { 0 } else { 1 });
            json!({"ok": true})
        }
        "log" => { println!("page: {}", s(a, "text").unwrap_or("")); json!({"ok": true}) }
        _ => json!({"ok": false, "error": format!("no such request: {name}")}),
    }
}

fn plugin_build(a: &Map<String, Value>) -> Value {
    let tl = tools();
    let Some(juce) = tl.juce.clone() else { return json!({"ok": false, "error": "JUCE wasn't found (looked in ~/partials/JUCE, ~/JUCE, ~/faltung/JUCE and $JUCE_DIR)"}) };
    let Some(cmake) = tl.cmake.clone() else { return json!({"ok": false, "error": format!("CMake wasn't found ({})", install_hint("cmake"))}) };
    let raw: String = s(a, "name").unwrap_or("Mine").chars().filter(|c| c.is_alphanumeric()).collect();
    let name: String = if raw.is_empty() { "Mine".into() } else { raw.chars().take(24).collect() };
    let dir = places().documents.join("plugins").join(&name);
    let _ = std::fs::create_dir_all(&dir);
    let tmpl = places().web.join("examples").join("plugin");
    let mut params = String::new();
    if let Some(ps) = a.get("params").and_then(|v| v.as_array()) {
        for p in ps.iter().filter_map(|x| x.as_array()).filter(|x| x.len() >= 5) {
            let v = |i: usize| match &p[i] { Value::String(s) => s.clone(), other => other.to_string() };
            params += &format!("    add (\"{}\", \"{}\", {}, {}, {});\n", v(0), v(1), v(2), v(3), v(4));
        }
    }
    let juce_path = juce.to_string_lossy().replace('\\', "/");
    for file in ["CMakeLists.txt", "Plugin.cpp"] {
        let mut t = std::fs::read_to_string(tmpl.join(file)).unwrap_or_default();
        t = t.replace("@NAME@", &name).replace("@JUCE@", &juce_path)
            .replace("@SYNTH@", if s(a, "kind") == Some("synth") { "TRUE" } else { "FALSE" })
            .replace("@CODE4@", &plugin_code(&name)).replace("@PROCESS@", s(a, "process").unwrap_or(""))
            .replace("@MEMBERS@", s(a, "members").unwrap_or("")).replace("@PARAMS@", &params);
        if file == "CMakeLists.txt" && !MAC {
            // no Audio Units off the Mac; VST3s go where this user's DAW looks without admin rights
            t = t.replace("FORMATS AU VST3", "FORMATS VST3");
            t = t.replace("COPY_PLUGIN_AFTER_BUILD TRUE", &format!("COPY_PLUGIN_AFTER_BUILD TRUE\n    VST3_COPY_DIR \"{}\"", vst3_dir().to_string_lossy().replace('\\', "/")));
        }
        write(&dir.join(file), &t);
    }
    let id = short_id();
    let job = Arc::new(Mutex::new(Job::default()));
    jobs().lock().unwrap().insert(id.clone(), job.clone());
    let ninja = tl.ninja.is_some();
    let dir2 = dir.clone();
    std::thread::spawn(move || {
        let say = |x: &str| job.lock().unwrap().log.push_str(x);
        say(&format!("building {name} with JUCE (the first build takes a few minutes; later ones seconds)\n"));
        let mut cfg: Vec<String> = vec!["-B".into(), "build".into(), "-DCMAKE_BUILD_TYPE=Release".into()];
        if ninja && !WINDOWS { cfg.extend(["-G".into(), "Ninja".into()]); }
        let c1 = run(&cmake, &cfg, Some(&dir2), None, 600.0, &no_env());
        say(&(text(&c1.out, 4000) + &text(&c1.err, 8000)));
        let mut ok = c1.status == 0;
        if ok {
            let c2 = run(&cmake, &["--build".into(), "build".into(), "--config".into(), "Release".into()], Some(&dir2), None, 1800.0, &no_env());
            let o = text(&c2.out, 400_000);
            let chars: Vec<char> = o.chars().collect();
            say(&(chars[chars.len().saturating_sub(6000)..].iter().collect::<String>() + &text(&c2.err, 20000)));
            ok = c2.status == 0;
        }
        let where_ = if MAC { "~/Library/Audio/Plug-Ins".to_string() } else { vst3_dir().to_string_lossy().into_owned() };
        say(&if ok { format!("\nbuilt: {name}.vst3 is in {where_} (rescan in your DAW)\n") } else { "\nthe build stopped: the first error above is the one to fix\n".to_string() });
        let mut j = job.lock().unwrap(); j.ok = ok; j.done = true;
    });
    json!({"ok": true, "job": id, "folder": dir.to_string_lossy()})
}
