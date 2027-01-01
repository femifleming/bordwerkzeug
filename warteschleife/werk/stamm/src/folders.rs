//! Music outside the Music library: the listener's own folders, and the collection of rekordbox (and rbxport).
use crate::*;
use std::sync::atomic::{AtomicBool, Ordering::*};
static SCAN: AtomicBool = AtomicBool::new(false);

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    let name = name.to_string();
    heavy(move || match name.as_str() {
        "folders.list" => {
            let (s, k) = (set(&cx), cx.read("folder-songs").unwrap_or(json!({}))); let k = k.as_object().unwrap();
            let l: Vec<_> = dirs(&s).iter().map(|d| json!({ "path": d, "songs": k.keys().filter(|p| Path::new(p).starts_with(d)).count(), "gone": !Path::new(d).is_dir() })).collect();
            Ok(json!({ "folders": l, "rekordbox": s["rekordbox"] == true, "scanning": SCAN.load(SeqCst) }))
        }
        "folders.add" => {
            let p = std::fs::canonicalize(text(&a, "path")).map_err(|_| anyhow!("this folder is not there"))?; if !p.is_dir() || p.components().count() < 3 { bail!("choose a folder with music in it") }
            let (mut s, p) = (set(&cx), p.to_string_lossy().to_string()); let mut d = dirs(&s); if !d.contains(&p) { d.push(p); } s["folders"] = json!(d); cx.write("folders", &s)?; scan(cx)
        }
        "folders.remove" => { let mut s = set(&cx); let mut d = dirs(&s); d.retain(|x| x != text(&a, "path")); s["folders"] = json!(d); cx.write("folders", &s)?; Ok(json!(1)) }
        "folders.rekordbox" => { let mut s = set(&cx); s["rekordbox"] = json!(a["on"] == true); if a["on"] == true { dj::open(&cx)?; } cx.write("folders", &s)?; Ok(json!(1)) }
        "folders.scan" => scan(cx),
        "folders.songs" => Ok(songs(&cx)),
        _ => bail!("unknown: {name}"),
    }).await
}
fn set(cx: &Cx) -> Value { cx.read("folders").filter(|v| v.is_object()).unwrap_or(json!({ "folders": [], "rekordbox": false })) }
fn dirs(s: &Value) -> Vec<String> { s["folders"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(Into::into)).collect() }

/// reads new and changed files, forgets the ones that went; events `folders`
fn scan(cx: Ctx) -> Result<Value> {
    if SCAN.swap(true, SeqCst) { return Ok(json!(0)) }
    std::thread::spawn(move || { let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| read(&cx))); SCAN.store(false, SeqCst);
        cx.tell(match r { Ok(Ok(n)) => json!({ "ev": "folders", "end": true, "total": n }), Ok(Err(e)) => json!({ "ev": "folders", "end": true, "error": e.to_string() }), _ => json!({ "ev": "folders", "end": true, "error": "reading the folders failed" }) }); });
    Ok(json!(1))
}
pub fn read(cx: &Cx) -> Result<usize> {
    let old = cx.read("folder-songs").unwrap_or(json!({})); let d = dirs(&set(cx)); let mut new = serde_json::Map::new();
    // a stick that is out keeps its songs
    for (p, v) in old.as_object().into_iter().flatten() { if d.iter().any(|d| Path::new(p).starts_with(d) && !Path::new(d).is_dir()) { new.insert(p.clone(), v.clone()); } }
    let all: Vec<PathBuf> = d.iter().flat_map(|d| walkdir::WalkDir::new(d).into_iter().filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.')).flatten()).filter(|e| e.file_type().is_file() && is_sound(e.path())).map(|e| e.into_path()).collect();
    let mut last = std::time::Instant::now();
    for (n, p) in all.iter().enumerate() {
        let (k, at) = (p.to_string_lossy().to_string(), stamp(p));
        let v = match old.get(&k) { Some(v) if v["at"] == at.as_str() => v.clone(), _ => { let mut s = std::panic::catch_unwind(|| tief::info(p)).ok().and_then(Result::ok).unwrap_or(json!({ "t": p.file_stem().map(|s| s.to_string_lossy().to_string()) }));
            s["ad"] = json!(at.rsplit('-').next().and_then(|x| x.parse::<u64>().ok())); json!({ "at": at, "s": s }) } };
        new.insert(k, v);
        if last.elapsed().as_millis() > 400 { last = std::time::Instant::now(); cx.tell(json!({ "ev": "folders", "done": n, "total": all.len() })); }
    }
    let n = new.len(); cx.write("folder-songs", &new.into())?; Ok(n)
}
fn song(p: &str, v: &Value, src: &str) -> Value {
    let g = |k: &str| text(v, k).to_string(); let n = |x: &Value| x.as_f64().unwrap_or(0.0);
        json!({ "id": id(p), "t": g("t"), "a": g("a"), "al": g("al"), "aa": g("aa"), "g": g("g"), "y": n(&v["y"]) as u64, "b": n(&v["b"]).round() as u64, "ms": n(&v["ms"]) as u64, "ad": n(&v["ad"]) as u64, "p": n(&v["p"]) as u64, "lp": 0, "sk": 0, "path": p, "src": src }) 
}
/// the same for a row of rekordbox's
pub fn from_dj(v: &Value) -> Value {
    let (mut v, p) = (v.clone(), text(v, "path").to_string());
    v["b"] = v["bpm"].clone(); v["ad"] = json!(stamp(Path::new(&p)).rsplit('-').next().and_then(|x| x.parse::<u64>().ok())); song(&p, &v, "rekordbox")
}
/// in the shape of the app's songs
pub fn songs(cx: &Cx) -> Value {
    let (s, k) = (set(cx), cx.read("folder-songs").unwrap_or(json!({}))); let d = dirs(&s);
    let mut out: Vec<Value> = k.as_object().into_iter().flatten().filter(|(p, _)| d.iter().any(|d| Path::new(p).starts_with(d))).map(|(p, v)| song(p, &v["s"], "folder")).collect();
    if s["rekordbox"] == true { if let Ok(l) = dj::open(cx) { let had: std::collections::HashSet<String> = out.iter().map(|s| text(s, "path").to_string()).collect();
        for v in dj::songs(&l).as_array().into_iter().flatten() { let p = text(v, "path"); if v["miss"] != true && is_sound(Path::new(p)) && !had.contains(p) { out.push(from_dj(v)); } } } }
    out.into()
}
