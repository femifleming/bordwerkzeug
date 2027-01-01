//! Tempo, first beat and key with rbxport's analysis; remembered until the file changes.
use crate::*;
use rbl_analysis::{analyse_with, AnalysisPreset};
use std::{collections::HashMap, process::Command, sync::{atomic::{AtomicU64, AtomicUsize, Ordering::*}, Mutex, MutexGuard}};

/// longer files are read up to here: tempo and key are settled long before
const MOST: f64 = 1800.0;
static KNOWN: Mutex<Option<HashMap<String, Value>>> = Mutex::new(None);
/// counts up with every start and stop; a job goes on while its number is the newest
static JOB: AtomicU64 = AtomicU64::new(0);

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name {
        "tempo.of" => { let p = sound(text(&a, "path"))?; heavy(move || { let (v, new) = of(&cx, &p)?; if new { keep(&cx)? } Ok(v) }).await }
        "tempo.known" => { let c = known(&cx); let c = c.as_ref().unwrap(); Ok(paths(&a).into_iter().filter_map(|p| { let v = c.get(&p)?; Some((p, slim(v))) }).collect::<serde_json::Map<_, _>>().into()) }
        "tempo.all" => all(cx, paths(&a)),
        "tempo.stop" => { JOB.fetch_add(1, SeqCst); Ok(json!(1)) }
        _ => bail!("unknown: {name}"),
    }
}
fn known(cx: &Cx) -> MutexGuard<'static, Option<HashMap<String, Value>>> {
    let mut k = KNOWN.lock().unwrap_or_else(|e| e.into_inner());
    if k.is_none() { *k = Some(cx.read("tempo").and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default()) }
    k
}
fn keep(cx: &Cx) -> Result<()> { let v = json!(known(cx).as_ref().unwrap()); cx.write("tempo", &v) }
fn slim(v: &Value) -> Value { let mut v = v.clone(); if let Some(o) = v.as_object_mut() { o.remove("at"); } v }

/// the answer, and whether it had to be worked out
pub fn of(cx: &Cx, p: &Path) -> Result<(Value, bool)> {
    let (k, at) = (p.to_string_lossy().to_string(), stamp(p));
    if let Some(v) = known(cx).as_ref().unwrap().get(&k).filter(|v| v["at"] == at.as_str()) { return Ok((slim(v), false)) }
    let s = decode(p, Some(MOST))?;
    let r = analyse_with(&s.samples, s.sample_rate, AnalysisPreset::Rekordbox.options());
    let mut v = json!({ "bpm": (r.tempo.bpm * 100.0).round() / 100.0, "first": (r.tempo.first_beat_secs * 1000.0).round() / 1000.0, "conf": (r.tempo.confidence * 100.0).round() / 100.0, "at": at });
    if let Some(m) = r.key { v["key"] = json!(m.name); v["camelot"] = json!(m.camelot()); }
    known(cx).as_mut().unwrap().insert(k, v.clone());
    Ok((slim(&v), true))
}

/// one channel of sound; what rbxport's reader cannot open goes through the system's converter, then ffmpeg
pub fn decode(p: &Path, most: Option<f64>) -> Result<rbl_audio::Audio> {
    if let Ok(a) = rbl_audio::decode_mono(p, most) { return Ok(a) }
    let dir = tempfile::tempdir()?; let out = dir.path().join("a.wav");
    let ran = |c: &mut Command| c.stdin(std::process::Stdio::null()).output().is_ok_and(|o| o.status.success());
    let ok = ran(Command::new("/usr/bin/afconvert").args(["-f", "WAVE", "-d", "LEI16@44100", "-c", "1"]).arg(p).arg(&out))
        || ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"].iter().any(|f| ran(Command::new(f).args(["-v", "error", "-y", "-i"]).arg(p).args(["-vn", "-ac", "1", "-ar", "44100"]).arg(&out)));
    if !ok { bail!("cannot read the sound of this file (protected, damaged, or it needs ffmpeg: brew install ffmpeg)") }
    Ok(rbl_audio::decode_mono(&out, most)?)
}

fn all(cx: Ctx, list: Vec<String>) -> Result<Value> {
    let (job, total) = (JOB.fetch_add(1, SeqCst) + 1, list.len());
    std::thread::spawn(move || {
        let (next, done, new) = (AtomicUsize::new(0), AtomicUsize::new(0), Mutex::new((serde_json::Map::new(), std::time::Instant::now(), std::time::Instant::now())));
        let on = || JOB.load(SeqCst) == job;
        // shortcut: three songs at a time (each uses several threads itself), more when people have more than ten cores to spare
        std::thread::scope(|s| for _ in 0..3 { s.spawn(|| while on() {
            let Some(p) = list.get(next.fetch_add(1, SeqCst)) else { break };
            let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| sound(p).and_then(|f| of(&cx, &f)))).unwrap_or_else(|_| Err(anyhow!("this file made the reader fail")));
            let n = done.fetch_add(1, SeqCst) + 1;
            let mut g = new.lock().unwrap();
            g.0.insert(p.clone(), r.map(|x| x.0).unwrap_or_else(|e| json!({ "error": e.to_string() })));
            if g.1.elapsed().as_millis() > 400 && n < total { let m = std::mem::take(&mut g.0); g.1 = std::time::Instant::now(); cx.tell(json!({ "ev": "tempo", "done": n, "total": total, "new": m })); }
            if g.2.elapsed().as_secs() > 20 { g.2 = std::time::Instant::now(); let _ = keep(&cx); }
        }); });
        let _ = keep(&cx);
        cx.tell(json!({ "ev": "tempo", "done": done.load(SeqCst), "total": total, "new": new.into_inner().unwrap().0, "end": true, "stopped": !on() }));
    });
    Ok(json!({ "total": total }))
}
