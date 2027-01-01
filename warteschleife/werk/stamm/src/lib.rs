//! The library side: folders, tags, rekordbox and rbxport, tempo.
use grund::*;
use std::path::{Path, PathBuf};
#[cfg(feature = "dj")]
pub mod dj;
#[cfg(not(feature = "dj"))]
#[path = "dj_off.rs"]
pub mod dj;
pub mod folders;
pub mod tags;
pub mod tempo;
pub mod tief;
pub mod web;

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name.split('.').next().unwrap_or("") {
        "tempo" => tempo::op(cx, name, a).await,
        "folders" => folders::op(cx, name, a).await,
        "dj" => dj::op(cx, name, a).await,
        "tags" => tags::op(cx, name, a).await,
        _ => bail!("unknown: {name}"),
    }
}

pub const SOUNDS: &[&str] = &["mp3", "m4a", "aac", "flac", "wav", "aif", "aiff", "aifc", "ogg", "oga", "opus"];
pub fn is_sound(p: &Path) -> bool { p.extension().and_then(|e| e.to_str()).is_some_and(|e| SOUNDS.contains(&e.to_lowercase().as_str())) }
/// a sound file that is there, given by its whole path
pub fn sound(p: &str) -> Result<PathBuf> {
    let f = PathBuf::from(p);
    if !f.is_absolute() || !is_sound(&f) { bail!("not a sound file: {p}") }
    if !f.is_file() { bail!("file is missing: {p}") }
    Ok(f)
}
pub fn paths(a: &Value) -> Vec<String> { a["paths"].as_array().map(|v| v.iter().filter_map(|x| x.as_str().map(Into::into)).collect()).unwrap_or_default() }
/// changes when the file does
pub fn stamp(p: &Path) -> String {
    let m = std::fs::metadata(p).ok();
    let t = m.as_ref().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
    format!("{}-{t}", m.map_or(0, |m| m.len()))
}
pub async fn heavy<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> { tokio::task::spawn_blocking(f).await.map_err(|_| anyhow!("this file made the reader fail"))? }
/// the same file has the same name for ever
pub fn id(p: &str) -> String { format!("f{}", &blake3::hash(p.as_bytes()).to_hex()[..16]) }
