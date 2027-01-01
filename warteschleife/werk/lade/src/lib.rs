//! What comes in and goes out: films, subtitles, discs, downloads.
use grund::*;
use std::{ffi::OsStr, path::{Path, PathBuf}, process::Stdio};
use tokio::process::Command;
mod clip;
mod disc;
mod film;
mod jobs;
mod load;
mod sub;

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name.split_once('.') {
        Some(("film", n)) => film::op(cx, n, a).await,
        Some(("sub", n)) => sub::op(cx, n, a).await,
        Some(("disc", n)) => disc::op(cx, n, a).await,
        Some(("load", "clip")) => clip::find(cx, a).await,
        Some(("load", n)) => load::op(cx, n, a).await,
        _ => bail!("unknown: {name}"),
    }
}

/// a program from PATH (or where installers put it), or a plain word on how to get it
pub(crate) fn tool(name: &str) -> Result<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let more = ["/opt/homebrew/bin", "/usr/local/bin", "/Library/Frameworks/Python.framework/Versions/Current/bin"].map(PathBuf::from);
    std::env::split_paths(&path).chain(more).map(|d| d.join(name)).find(|p| p.is_file())
        .ok_or_else(|| anyhow!("{name} is not installed. in Terminal: brew install {}", if name == "ffprobe" { "ffmpeg" } else { name }))
}
/// a program that is ready to run: arguments as a list, never a shell, ends with the request that asked for it
pub(crate) fn program<S: AsRef<OsStr>>(name: &str, args: impl IntoIterator<Item = S>) -> Result<Command> {
    let mut c = Command::new(tool(name)?); c.args(args).stdin(Stdio::null()).kill_on_drop(true); Ok(c)
}
/// runs it to the end; what it wrote, or the last thing it complained about
pub(crate) async fn run<S: AsRef<OsStr>>(name: &str, args: impl IntoIterator<Item = S>) -> Result<Vec<u8>> {
    let o = program(name, args)?.output().await?;
    if !o.status.success() { bail!("{name}: {}", tail(&String::from_utf8_lossy(&o.stderr))) }
    Ok(o.stdout)
}
pub(crate) fn tail(s: &str) -> String { s.trim().lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("it stopped without saying why").chars().take(200).collect() }
/// a path the page gave: absolute and there
pub(crate) fn there(a: &Value, k: &str) -> Result<PathBuf> {
    let p = PathBuf::from(text(a, k));
    if !p.is_absolute() || !p.exists() { bail!("not found: {}", p.file_name().and_then(|n| n.to_str()).unwrap_or("no file chosen")) }
    Ok(p)
}
pub(crate) fn url_part(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }
pub(crate) fn media_url(p: &Path) -> String { format!("/media?path={}", url_part(&p.to_string_lossy())) }
/// where finished things go: the folder the page chose, else Downloads/warteschleife (in tests: inside the data)
pub fn folder(cx: &Cx, a: &Value) -> Result<PathBuf> {
    let d = match text(a, "dir") { "" if cx.test => cx.data.join("downloads"), "" => PathBuf::from(std::env::var("HOME")?).join("Downloads/warteschleife"), d => PathBuf::from(d) };
    if !d.is_absolute() { bail!("choose a folder") }
    std::fs::create_dir_all(&d)?; Ok(d)
}
/// a file name from words that came from outside
pub fn clean(s: &str) -> String {
    let s: String = s.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).take(120).collect();
    let s = s.trim().trim_start_matches('.').to_string(); if s.is_empty() { "file".into() } else { s }
}
