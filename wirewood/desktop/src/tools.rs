// Running other programs (compilers, gforth, Ghostscript, uxn, LuaJIT...) and finding them on this computer.
// The same jobs as run() / which() in app/main.swift, for Windows and Linux (and macOS, for working on it).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const WINDOWS: bool = cfg!(target_os = "windows");
pub const MAC: bool = cfg!(target_os = "macos");

#[derive(Default)]
pub struct RunResult {
    pub status: i32,
    pub out: Vec<u8>,
    pub err: Vec<u8>,
    pub timed_out: bool,
}

/// A Command that never flashes a console window on Windows.
pub fn command(tool: &Path) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(tool);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    c
}

/// Extra places tools live that aren't always on PATH (Homebrew, LLVM, MSYS2...).
pub fn extra_path() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    if MAC {
        for d in ["/opt/homebrew/bin", "/opt/local/bin", "/usr/local/bin"] { v.push(d.into()); }
    } else if WINDOWS {
        for root in program_files() {
            v.push(root.join("LLVM").join("bin"));
            v.push(root.join("gforth"));
            v.push(root.join("Arduino CLI"));
            v.push(root.join("CMake").join("bin"));
            v.push(root.join("LuaJIT"));
            if let Ok(rd) = std::fs::read_dir(root.join("gs")) {      // Ghostscript: C:\Program Files\gs\gs10.04.0\bin
                let mut gs: Vec<PathBuf> = rd.flatten().map(|e| e.path().join("bin")).collect();
                gs.sort();
                v.extend(gs.into_iter().rev());
            }
        }
        for d in ["C:\\msys64\\ucrt64\\bin", "C:\\msys64\\mingw64\\bin", "C:\\msys64\\usr\\bin"] { v.push(d.into()); }
    } else {
        for d in ["/usr/local/bin", "/usr/bin", "/bin", "/snap/bin"] { v.push(d.into()); }
        if let Some(h) = dirs::home_dir() { v.push(h.join(".local/bin")); v.push(h.join("bin")); }
    }
    v
}

pub fn program_files() -> Vec<PathBuf> {
    ["ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "LOCALAPPDATA"].iter()
        .filter_map(|k| std::env::var_os(k)).map(PathBuf::from)
        .flat_map(|p| { let progs = p.join("Programs"); vec![p, progs] })
        .collect()
}

/// PATH as tools should see it: the user's PATH, then the extra places.
pub fn search_path() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    if MAC { let mut x = extra_path(); x.extend(v); v = x; } else { v.extend(extra_path()); }
    v
}

fn is_exe(p: &Path) -> bool {
    match std::fs::metadata(p) {
        Ok(m) if m.is_file() => {
            #[cfg(unix)]
            { use std::os::unix::fs::PermissionsExt; m.permissions().mode() & 0o111 != 0 }
            #[cfg(not(unix))]
            { true }
        }
        _ => false,
    }
}

/// The first of these program names found (on PATH or in the usual places), or an absolute path that exists.
pub fn which(names: &[&str]) -> Option<PathBuf> {
    let dirs = search_path();
    for n in names {
        let p = Path::new(n);
        if p.is_absolute() { if is_exe(p) { return Some(p.to_path_buf()); } continue; }
        for d in &dirs {
            let c = d.join(n);
            if is_exe(&c) { return Some(c); }
            if WINDOWS {
                for ext in ["exe", "cmd", "bat"] {
                    let c = d.join(format!("{n}.{ext}"));
                    if is_exe(&c) { return Some(c); }
                }
            }
        }
    }
    None
}

/// Runs a program with a time limit, collecting what it prints (capped). Never on the UI thread.
pub fn run(tool: &Path, args: &[String], cwd: Option<&Path>, stdin: Option<&[u8]>, seconds: f64, extra_env: &HashMap<String, String>) -> RunResult {
    let mut c = command(tool);
    c.args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(d) = cwd { c.current_dir(d); }
    let path = std::env::join_paths(search_path()).unwrap_or_default();
    c.env("PATH", path);
    for (k, v) in extra_env { c.env(k, v); }
    let mut r = RunResult { status: -1, ..Default::default() };
    let mut child = match c.spawn() {
        Ok(ch) => ch,
        Err(e) => { r.err = format!("could not start {}: {e}", tool.display()).into_bytes(); return r; }
    };
    let out = Arc::new(Mutex::new(Vec::new()));
    let err = Arc::new(Mutex::new(Vec::new()));
    let readers: Vec<_> = [(child.stdout.take().map(|s| Box::new(s) as Box<dyn Read + Send>), out.clone(), 32_000_000usize),
                           (child.stderr.take().map(|s| Box::new(s) as Box<dyn Read + Send>), err.clone(), 1_000_000usize)]
        .into_iter().map(|(pipe, buf, cap)| std::thread::spawn(move || {
            if let Some(mut p) = pipe {
                let mut tmp = [0u8; 16384];
                while let Ok(n) = p.read(&mut tmp) {
                    if n == 0 { break; }
                    let mut b = buf.lock().unwrap();
                    if b.len() < cap { b.extend_from_slice(&tmp[..n]); }
                }
            }
        })).collect();
    if let Some(mut si) = child.stdin.take() {
        if let Some(data) = stdin { let _ = si.write_all(data); }
    }
    let deadline = Instant::now() + Duration::from_secs_f64(seconds.max(0.1));
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break Some(s),
            Ok(None) => {
                if Instant::now() > deadline { let _ = child.kill(); r.timed_out = true; break child.wait().ok(); }
                std::thread::sleep(Duration::from_millis(5));
            }
            Err(_) => break None,
        }
    };
    for t in readers { let _ = t.join(); }
    r.status = status.and_then(|s| s.code()).unwrap_or(-1);
    r.out = std::mem::take(&mut *out.lock().unwrap());
    r.err = std::mem::take(&mut *err.lock().unwrap());
    r
}

pub fn run_simple(tool: &Path, args: &[&str], cwd: Option<&Path>, seconds: f64) -> RunResult {
    let a: Vec<String> = args.iter().map(|s| s.to_string()).collect();
    run(tool, &a, cwd, None, seconds, &HashMap::new())
}

/// Bytes as text, cut at `limit` with a note of how much more there was.
pub fn text(d: &[u8], limit: usize) -> String {
    let s = String::from_utf8_lossy(&d[..d.len().min(limit)]).into_owned();
    if d.len() > limit { format!("{s}\n… ({} more bytes)", d.len() - limit) } else { s }
}
pub fn t(d: &[u8]) -> String { text(d, 200_000) }

/// How to install a tool here, for the "isn't installed" messages.
pub fn install_hint(tool: &str) -> String {
    let (mac, win, linux) = match tool {
        "cc" => ("xcode-select --install", "install LLVM (winget install LLVM.LLVM) with the Visual Studio Build Tools, or MSYS2's gcc", "sudo apt install clang (or gcc)"),
        "gforth" => ("brew install gforth", "install Gforth for Windows from gforth.org (or MSYS2)", "sudo apt install gforth"),
        "gs" => ("brew install ghostscript", "install Ghostscript from ghostscript.com (gswin64c)", "sudo apt install ghostscript"),
        "uxn" => ("build uxn from git.sr.ht/~rabbits/uxn", "build uxn from git.sr.ht/~rabbits/uxn (MSYS2) and put uxnasm/uxncli on PATH", "build uxn from git.sr.ht/~rabbits/uxn and put uxnasm/uxncli on PATH"),
        "luajit" => ("brew install luajit", "install LuaJIT and put luajit.exe on PATH", "sudo apt install luajit libluajit-5.1-dev"),
        "avr" => ("brew install avr-gcc", "install the AVR toolchain (Microchip, or MSYS2 mingw-w64-ucrt-x86_64-avr-gcc) and put avr-gcc on PATH", "sudo apt install gcc-avr avr-libc binutils-avr"),
        "arm" => ("brew install --cask gcc-arm-embedded", "install the Arm GNU Toolchain (arm-none-eabi) from developer.arm.com", "sudo apt install gcc-arm-none-eabi"),
        "arduino" => ("it comes with the Arduino IDE", "install the Arduino IDE or arduino-cli (winget install ArduinoSA.CLI)", "install arduino-cli (arduino.github.io/arduino-cli) and put it on PATH"),
        "cmake" => ("brew install cmake ninja", "install CMake (winget install Kitware.CMake) and the Visual Studio Build Tools", "sudo apt install cmake ninja-build g++"),
        "python" => ("brew install python, or python.org", "winget install Python.Python.3.13, or python.org", "sudo apt install python3"),
        "go" => ("brew install go", "winget install GoLang.Go", "sudo apt install golang"),
        _ => ("", "", ""),
    };
    (if MAC { mac } else if WINDOWS { win } else { linux }).to_string()
}

/// The Pythons on this computer, and which of the packages the lessons use each one has (looked up by name, not imported).
pub struct Python { pub path: PathBuf, pub version: String, pub has: Vec<String> }
pub fn pythons(support: &Path) -> &'static Vec<Python> {
    static P: std::sync::OnceLock<Vec<Python>> = std::sync::OnceLock::new();
    P.get_or_init(|| {
        let mut c: Vec<PathBuf> = vec![support.join(if WINDOWS { "venv\\Scripts\\python.exe" } else { "venv/bin/python3" })];
        for d in search_path() {
            // two that only pretend: Windows' Store shortcut (opens a shop) and macOS' stub (asks to install Apple's tools)
            if d.to_string_lossy().contains("WindowsApps") || (MAC && d == Path::new("/usr/bin")) { continue; }
            for n in if WINDOWS { ["python.exe", "python3.exe"] } else { ["python3", "python"] } { c.push(d.join(n)); }
        }
        if WINDOWS { for root in program_files() {
            if let Ok(rd) = std::fs::read_dir(root.join("Python")) { for e in rd.flatten() { c.push(e.path().join("python.exe")); } }
            if let Ok(rd) = std::fs::read_dir(&root) { for e in rd.flatten() { if e.file_name().to_string_lossy().starts_with("Python3") { c.push(e.path().join("python.exe")); } } }
        } }
        let probe = "import sys,importlib.util as u;print('%d.%d.%d'%sys.version_info[:3],*[m for m in ('numpy','torch','pandas','sklearn','matplotlib') if u.find_spec(m)])";
        let mut seen = std::collections::HashSet::new();
        let mut out = Vec::new();
        for p in c {
            if !is_exe(&p) { continue; }
            let real = std::fs::canonicalize(&p).unwrap_or(p.clone());
            if !p.starts_with(support) && !seen.insert(real) { continue; }
            let r = run_simple(&p, &["-B", "-c", probe], None, 20.0);
            let s = t(&r.out);
            let w: Vec<String> = s.split_whitespace().map(String::from).collect();
            let v: Vec<u32> = w.first().map(|v| v.split('.').filter_map(|x| x.parse().ok()).collect()).unwrap_or_default();
            if r.status == 0 && v.len() == 3 && v[0] == 3 && v[1] >= 9 { out.push(Python { path: p, version: w[0].clone(), has: w[1..].to_vec() }); }
        }
        out
    })
}
/// The first Python with everything asked for, or else the one with the most of it.
pub fn python(support: &Path, need: &[String]) -> Option<&'static Python> {
    let all = pythons(support);
    let score = |p: &Python| need.iter().filter(|n| p.has.contains(n)).count();
    all.iter().find(|p| score(p) == need.len()).or_else(|| all.iter().max_by_key(|p| score(p)))
}

pub fn os_name() -> &'static str { if MAC { "this Mac" } else if WINDOWS { "this PC" } else { "this computer" } }
