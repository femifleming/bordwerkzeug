// Listening to your Dutch on Windows and Linux: the microphone (cpal) into Vosk, offline, with its small Dutch
// model (vosk-model-small-nl-0.22, Apache 2.0, downloaded once into the app's data folder on first use).
// libvosk (Apache 2.0) ships next to the app (resources/vosk) and is loaded when needed, so a build without it
// still runs and says what's missing. Same messages to the page as the Mac app's SFSpeechRecognizer:
// TVN.listening, TVN.heard(partial), TVN.heard(final), TVN.level, TVN.listenErr(code).

use std::ffi::{c_char, c_float, c_int, c_void, CStr, CString};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const MODEL: &str = "vosk-model-small-nl-0.22";
pub const MODEL_URL: &str = "https://alphacephei.com/vosk/models/vosk-model-small-nl-0.22.zip";

struct Vosk {
    _lib: libloading::Library,
    model_new: unsafe extern "C" fn(*const c_char) -> *mut c_void,
    rec_new: unsafe extern "C" fn(*mut c_void, c_float) -> *mut c_void,
    accept: unsafe extern "C" fn(*mut c_void, *const c_char, c_int) -> c_int,
    partial: unsafe extern "C" fn(*mut c_void) -> *const c_char,
    final_result: unsafe extern "C" fn(*mut c_void) -> *const c_char,
    rec_free: unsafe extern "C" fn(*mut c_void),
}
unsafe impl Send for Vosk {}
unsafe impl Sync for Vosk {}

struct Model(*mut c_void);
unsafe impl Send for Model {}
unsafe impl Sync for Model {}

static VOSK: OnceLock<Option<Vosk>> = OnceLock::new();
static MODEL_PTR: OnceLock<Mutex<Option<Model>>> = OnceLock::new();
static DOWNLOADING: AtomicBool = AtomicBool::new(false);
static SESSION: AtomicU64 = AtomicU64::new(0);
static STOP: OnceLock<Mutex<Option<mpsc::Sender<()>>>> = OnceLock::new();

pub struct Ctx { pub lib_dirs: Vec<PathBuf>, pub model_root: PathBuf }

fn lib_names() -> &'static [&'static str] {
    if cfg!(target_os = "windows") { &["libvosk.dll"] } else if cfg!(target_os = "macos") { &["libvosk.dylib"] } else { &["libvosk.so"] }
}

fn vosk(ctx: &Ctx) -> Option<&'static Vosk> {
    VOSK.get_or_init(|| {
        let mut cands: Vec<PathBuf> = std::env::var_os("TONGVAL_VOSK_LIB").map(PathBuf::from).into_iter().collect();
        for d in &ctx.lib_dirs { for n in lib_names() { cands.push(d.join(n)); } }
        for c in cands.into_iter().filter(|c| c.exists()) {
            unsafe {
                #[cfg(target_os = "windows")]
                {   // libvosk.dll needs its neighbours (libgcc, libstdc++, winpthread): look in its own folder
                    if let Ok(l) = libloading::os::windows::Library::load_with_flags(&c, 0x0000_1000 | 0x0000_0100) { // DEFAULT_DIRS | DLL_LOAD_DIR
                        if let Some(v) = bind(l.into()) { return Some(v); }
                    }
                }
                #[cfg(not(target_os = "windows"))]
                if let Ok(l) = libloading::Library::new(&c) { if let Some(v) = bind(l) { return Some(v); } }
            }
        }
        None
    }).as_ref()
}

unsafe fn bind(lib: libloading::Library) -> Option<Vosk> {
    let set_log: libloading::Symbol<unsafe extern "C" fn(c_int)> = lib.get(b"vosk_set_log_level\0").ok()?;
    set_log(-1);
    let model_new = *lib.get(b"vosk_model_new\0").ok()?;
    let rec_new = *lib.get(b"vosk_recognizer_new\0").ok()?;
    let accept = *lib.get(b"vosk_recognizer_accept_waveform\0").ok()?;
    let partial = *lib.get(b"vosk_recognizer_partial_result\0").ok()?;
    let final_result = *lib.get(b"vosk_recognizer_final_result\0").ok()?;
    let rec_free = *lib.get(b"vosk_recognizer_free\0").ok()?;
    Some(Vosk { _lib: lib, model_new, rec_new, accept, partial, final_result, rec_free })
}

fn model_dir(ctx: &Ctx) -> PathBuf { ctx.model_root.join(MODEL) }

/// The model, loaded once (about a second).
fn model(ctx: &Ctx, v: &Vosk) -> Option<*mut c_void> {
    let m = MODEL_PTR.get_or_init(|| Mutex::new(None));
    let mut g = m.lock().unwrap();
    if let Some(Model(p)) = g.as_ref() { return Some(*p); }
    let dir = model_dir(ctx);
    if !dir.join("conf").exists() && !dir.join("am").exists() { return None; }
    let c = CString::new(dir.to_string_lossy().as_bytes()).ok()?;
    let p = unsafe { (v.model_new)(c.as_ptr()) };
    if p.is_null() { return None; }
    *g = Some(Model(p));
    Some(p)
}

/// Download and unpack the model in the background; `done(ok)` afterwards.
pub fn download_model(root: PathBuf, done: impl FnOnce(bool) + Send + 'static) {
    if DOWNLOADING.swap(true, Ordering::SeqCst) { return; }
    std::thread::spawn(move || {
        let ok = (|| -> Result<(), String> {
            std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
            let resp = ureq::get(MODEL_URL).timeout(Duration::from_secs(600)).call().map_err(|e| e.to_string())?;
            let mut data = Vec::new();
            std::io::Read::read_to_end(&mut resp.into_reader(), &mut data).map_err(|e| e.to_string())?;
            let mut z = zip::ZipArchive::new(std::io::Cursor::new(data)).map_err(|e| e.to_string())?;
            let tmp = root.join(".unpacking");
            let _ = std::fs::remove_dir_all(&tmp);
            z.extract(&tmp).map_err(|e| e.to_string())?;
            let _ = std::fs::remove_dir_all(root.join(MODEL));
            std::fs::rename(tmp.join(MODEL), root.join(MODEL)).map_err(|e| e.to_string())?;
            let _ = std::fs::remove_dir_all(&tmp);
            Ok(())
        })();
        DOWNLOADING.store(false, Ordering::SeqCst);
        if let Err(e) = &ok { eprintln!("Tongval: speech model download failed: {e}"); }
        done(ok.is_ok());
    });
}

fn text_of(json: *const c_char, key: &str) -> String {
    if json.is_null() { return String::new(); }
    let s = unsafe { CStr::from_ptr(json) }.to_string_lossy().into_owned();
    serde_json::from_str::<serde_json::Value>(&s).ok().and_then(|v| v.get(key).and_then(|x| x.as_str()).map(String::from)).unwrap_or_default()
}

pub enum Ev { Listening, Heard(String, bool), Level(f32), Err(&'static str) }

/// Is recognition possible here, and what's missing: None = ready; Some(code) otherwise (may start the download).
pub fn ready(ctx: &Ctx, on_download: impl FnOnce(bool) + Send + 'static) -> Option<&'static str> {
    let Some(v) = vosk(ctx) else { return Some("no-engine") };
    if model(ctx, v).is_some() { return None; }
    download_model(ctx.model_root.clone(), on_download);
    Some("model-download")
}

pub fn stop() {
    if let Some(s) = STOP.get_or_init(|| Mutex::new(None)).lock().unwrap().take() { let _ = s.send(()); }
}
pub fn cancel() { SESSION.fetch_add(1, Ordering::SeqCst); stop(); }

/// Recognise from the microphone until a final result, a pause, 12 s, or stop(). Events go to `ev`.
pub fn listen(ctx: Arc<Ctx>, ev: impl Fn(Ev) + Send + 'static) {
    cancel();
    let me = SESSION.load(Ordering::SeqCst);
    let (stop_tx, stop_rx) = mpsc::channel::<()>();
    *STOP.get_or_init(|| Mutex::new(None)).lock().unwrap() = Some(stop_tx);
    std::thread::spawn(move || {
        let live = || SESSION.load(Ordering::SeqCst) == me;
        let Some(v) = vosk(&ctx) else { ev(Ev::Err("no-engine")); return };
        let Some(m) = model(&ctx, v) else { ev(Ev::Err("model-download")); return };
        use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
        let host = cpal::default_host();
        let Some(dev) = host.default_input_device() else { ev(Ev::Err("no-mic")); return };
        let Ok(cfg) = dev.default_input_config() else { ev(Ev::Err("no-mic")); return };
        let rate = cfg.sample_rate().0 as f32;
        let chans = cfg.channels() as usize;
        let (tx, rx) = mpsc::channel::<Vec<f32>>();
        let err_fn = |e| eprintln!("Tongval: microphone: {e}");
        let sc: cpal::StreamConfig = cfg.clone().into();
        let mono = move |d: Vec<f32>| -> Vec<f32> { d.chunks(chans).map(|c| c.iter().sum::<f32>() / chans as f32).collect() };
        let stream = match cfg.sample_format() {
            cpal::SampleFormat::F32 => { let tx = tx.clone(); dev.build_input_stream(&sc, move |d: &[f32], _: &_| { let _ = tx.send(mono(d.to_vec())); }, err_fn, None) }
            cpal::SampleFormat::I16 => { let tx = tx.clone(); dev.build_input_stream(&sc, move |d: &[i16], _: &_| { let _ = tx.send(mono(d.iter().map(|x| *x as f32 / 32768.0).collect())); }, err_fn, None) }
            cpal::SampleFormat::U16 => { let tx = tx.clone(); dev.build_input_stream(&sc, move |d: &[u16], _: &_| { let _ = tx.send(mono(d.iter().map(|x| (*x as f32 - 32768.0) / 32768.0).collect())); }, err_fn, None) }
            _ => { ev(Ev::Err("mic-start")); return }
        };
        let Ok(stream) = stream else { ev(Ev::Err("mic-start")); return };
        if stream.play().is_err() { ev(Ev::Err("mic-start")); return; }
        let rec = unsafe { (v.rec_new)(m, 16000.0) };
        if rec.is_null() { ev(Ev::Err("unavailable")); return; }
        ev(Ev::Listening);
        let start = Instant::now();
        let mut silence_at = start + Duration::from_secs(6);
        let mut last = String::new();
        let mut last_level = Instant::now() - Duration::from_secs(1);
        let mut pos = 0.0f32;            // resampling position (input samples)
        let step = rate / 16000.0;
        let mut carry: Vec<f32> = Vec::new();
        let mut fin: Option<String> = None;
        loop {
            if !live() { break; }
            if stop_rx.try_recv().is_ok() || Instant::now() > silence_at || start.elapsed() > Duration::from_secs(12) { break; }
            let Ok(block) = rx.recv_timeout(Duration::from_millis(50)) else { continue };
            if last_level.elapsed() > Duration::from_millis(30) {
                let rms = (block.iter().map(|x| x * x).sum::<f32>() / block.len().max(1) as f32).sqrt();
                ev(Ev::Level(rms)); last_level = Instant::now();
            }
            carry.extend_from_slice(&block);
            let mut out: Vec<i16> = Vec::new();
            while (pos as usize) + 1 < carry.len() {
                let i = pos as usize; let f = pos - i as f32;
                let s = carry[i] * (1.0 - f) + carry[i + 1] * f;
                out.push((s.clamp(-1.0, 1.0) * 32767.0) as i16);
                pos += step;
            }
            let used = pos as usize; carry.drain(..used.min(carry.len())); pos -= used as f32;
            let bytes: Vec<u8> = out.iter().flat_map(|s| s.to_le_bytes()).collect();
            let done = unsafe { (v.accept)(rec, bytes.as_ptr() as *const c_char, bytes.len() as c_int) };
            if done == 1 {
                let t = text_of(unsafe { (v.final_result)(rec) }, "text");
                if !t.trim().is_empty() { fin = Some(t); break; }
            } else {
                let p = text_of(unsafe { (v.partial)(rec) }, "partial");
                if p != last && !p.trim().is_empty() { last = p.clone(); ev(Ev::Heard(p, false)); silence_at = Instant::now() + Duration::from_millis(1300); }
            }
        }
        drop(stream);
        let text = fin.unwrap_or_else(|| { let t = text_of(unsafe { (v.final_result)(rec) }, "text"); if t.trim().is_empty() { last.clone() } else { t } });
        unsafe { (v.rec_free)(rec) };
        ev(Ev::Level(0.0));
        if live() { ev(Ev::Heard(text, true)); }
    });
}

/// For CI and checking a setup: recognise a 16-bit mono WAV file. `tongval --recognize file.wav`
pub fn recognize_file(ctx: &Ctx, wav: &Path) -> Result<String, String> {
    let v = vosk(ctx).ok_or("libvosk not found")?;
    if model(ctx, v).is_none() {
        let (tx, rx) = mpsc::channel();
        download_model(ctx.model_root.clone(), move |ok| { let _ = tx.send(ok); });
        if !rx.recv().unwrap_or(false) { return Err("model download failed".into()); }
    }
    let m = model(ctx, v).ok_or("model didn't load")?;
    let d = std::fs::read(wav).map_err(|e| e.to_string())?;
    // find fmt + data
    let (mut rate, mut chans, mut data) = (16000u32, 1u16, &d[..0]);
    let mut i = 12;
    while i + 8 <= d.len() {
        let n = u32::from_le_bytes([d[i + 4], d[i + 5], d[i + 6], d[i + 7]]) as usize;
        if &d[i..i + 4] == b"fmt " { chans = u16::from_le_bytes([d[i + 10], d[i + 11]]); rate = u32::from_le_bytes([d[i + 12], d[i + 13], d[i + 14], d[i + 15]]); }
        if &d[i..i + 4] == b"data" { data = &d[i + 8..(i + 8 + n).min(d.len())]; break; }
        i += 8 + n + (n & 1);
    }
    let mono: Vec<i16> = data.chunks(2 * chans as usize).map(|c| i16::from_le_bytes([c[0], c[1]])).collect();
    let rec = unsafe { (v.rec_new)(m, rate as f32) };
    let bytes: Vec<u8> = mono.iter().flat_map(|s| s.to_le_bytes()).collect();
    let mut parts: Vec<String> = Vec::new();
    for c in bytes.chunks(8000) {
        if unsafe { (v.accept)(rec, c.as_ptr() as *const c_char, c.len() as c_int) } == 1 {
            parts.push(text_of(unsafe { (v.final_result)(rec) }, "text"));
        }
    }
    parts.push(text_of(unsafe { (v.final_result)(rec) }, "text"));
    unsafe { (v.rec_free)(rec) };
    Ok(parts.into_iter().filter(|p| !p.trim().is_empty()).collect::<Vec<_>>().join(" "))
}
