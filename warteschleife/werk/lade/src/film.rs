//! Films: what is in a file, and getting it into a shape the page can play. The page plays the picture muted and asks for
//! the sound in short pieces of plain samples, because WebKit does not let Web Audio listen into streamed video.
use crate::*;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::{process::Child, sync::Mutex};

static JOB: Mutex<Option<Child>> = Mutex::const_new(None);
static TURN: AtomicU64 = AtomicU64::new(0);

pub(crate) async fn probe(p: &Path) -> Result<Value> {
    let o = run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-show_chapters"].map(OsStr::new).into_iter().chain([p.as_os_str()])).await?;
    let v: Value = serde_json::from_slice(&o)?;
    if protected(&v) { bail!("this file is protected against copying. the app does not open protected films.") }
    Ok(v)
}
pub(crate) fn protected(v: &Value) -> bool { v["streams"].as_array().is_some_and(|s| s.iter().any(|s| matches!(text(s, "codec_tag_string"), "drms" | "drmi" | "encv" | "enca"))) }

/// the picture of the first video stream that is not a cover
fn picture(v: &Value) -> Option<&Value> { v["streams"].as_array()?.iter().find(|s| s["codec_type"] == "video" && s["disposition"]["attached_pic"] != 1) }

/// how to make the picture playable: None, it has to be encoded again; Some(codec), it can be copied
fn copy_as(v: &Value, change: bool) -> Option<&str> {
    let s = picture(v)?; let c = text(s, "codec_name");
    (!change && matches!(c, "h264" | "hevc") && (c == "hevc" || matches!(text(s, "pix_fmt"), "yuv420p" | "yuvj420p"))).then_some(c)
}

const FILMS: [&str; 18] = ["mkv", "mp4", "m4v", "mov", "webm", "avi", "wmv", "flv", "mpg", "mpeg", "ts", "m2ts", "mts", "vob", "ogv", "3gp", "divx", "ogm"];
fn ends(p: &Path, l: &[&str]) -> bool { p.extension().and_then(|e| e.to_str()).is_some_and(|e| l.contains(&e.to_lowercase().as_str())) }
/// every film under these folders, with the .nfo and the poster that lie beside it; folders that are away are named
fn scan(folders: &[PathBuf]) -> Value {
    let (mut films, mut away, mut open) = (vec![], vec![], vec![]);
    for f in folders { if f.is_dir() { open.push((f.clone(), 0)) } else { away.push(f.clone()) } }
    while let Some((d, deep)) = open.pop() {
        let Ok(l) = std::fs::read_dir(&d) else { away.push(d); continue };
        let l: Vec<PathBuf> = l.flatten().map(|e| e.path()).filter(|p| !p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.'))).collect();
        let here: Vec<&PathBuf> = l.iter().filter(|p| ends(p, &FILMS) && p.is_file()).collect();
        for p in &here {
            let stem = p.file_stem().unwrap_or_default().to_string_lossy().to_lowercase();
            // names that hold for the whole folder only count when the film is alone in it
            let beside = |kinds: &[&str], own: &[String], any: &[&str]| l.iter().find(|x| ends(x, kinds) && x.file_stem().is_some_and(|s| { let s = s.to_string_lossy().to_lowercase(); own.contains(&s) || here.len() == 1 && any.contains(&s.as_str()) }));
            let nfo = beside(&["nfo"], &[stem.clone()], &["movie"]).filter(|x| x.metadata().is_ok_and(|m| m.len() < 300_000)).and_then(|x| std::fs::read(x).ok()).map(|b| String::from_utf8_lossy(&b).into_owned());
            let poster = beside(&["jpg", "jpeg", "png"], &[format!("{stem}-poster")], &["poster", "folder", "cover", "movie"]);
            let m = p.metadata().ok(); let added = m.as_ref().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |t| t.as_secs());
            films.push(json!({ "path": p, "nfo": nfo, "poster": poster, "added": added, "size": m.map_or(0, |m| m.len()) }));
        }
        // links are not followed, so a folder cannot hold itself
        if deep < 8 { open.extend(l.into_iter().filter(|p| std::fs::symlink_metadata(p).is_ok_and(|m| m.is_dir())).map(|p| (p, deep + 1))) }
    }
    json!({ "films": films, "away": away })
}

async fn keyframe(p: &Path, t: f64) -> f64 {
    let at = format!("{t}%+#1");
    let args = ["-v", "error", "-select_streams", "v:0", "-read_intervals", &at, "-show_entries", "packet=pts_time", "-of", "csv=p=0"].map(OsStr::new);
    run("ffprobe", args.into_iter().chain([p.as_os_str()])).await.ok().and_then(|o| String::from_utf8_lossy(&o).trim().trim_end_matches(',').parse().ok()).unwrap_or(t)
}

async fn stop() { TURN.fetch_add(1, Ordering::SeqCst); if let Some(mut c) = JOB.lock().await.take() { let _ = c.kill().await; } }

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    let dir = cx.data.join("film-session");
    match name {
        "probe" => {
            let p = there(&a, "path")?;
            let mut v = probe(&p).await?;
            v["sidecars"] = json!(crate::sub::beside(&p));
            Ok(v)
        }
        "scan" => { let l: Vec<PathBuf> = a["folders"].as_array().into_iter().flatten().filter_map(|x| x.as_str().map(PathBuf::from)).filter(|p| p.is_absolute()).collect(); Ok(tokio::task::spawn_blocking(move || scan(&l)).await?) }
        "open" => open(&dir, &a).await,
        "stop" => { stop().await; let _ = std::fs::remove_dir_all(&dir); Ok(json!({ "ok": true })) }
        "sound" => sound(&dir, &a).await,
        "snapshot" => {
            use base64::Engine;
            let data = base64::engine::general_purpose::STANDARD.decode(text(&a, "data").rsplit(',').next().unwrap_or(""))?;
            if !data.starts_with(b"\x89PNG") { bail!("not a picture") }
            let to = if cx.test { cx.data.join("snapshots") } else { PathBuf::from(std::env::var("HOME")?).join("Pictures/warteschleife") };
            std::fs::create_dir_all(&to)?;
            let stem: String = text(&a, "name").chars().filter(|c| c.is_alphanumeric() || " -_".contains(*c)).take(60).collect();
            let file = (1..).map(|i| to.join(format!("{} {i}.png", stem.trim()))).find(|f| !f.exists()).unwrap();
            std::fs::write(&file, data)?;
            Ok(json!({ "path": file }))
        }
        "vlc" => {
            let p = there(&a, "path")?;
            if !cx.test { run("open", [OsStr::new("-a"), OsStr::new("VLC"), p.as_os_str()]).await.map_err(|_| anyhow!("VLC is not installed. in Terminal: brew install --cask vlc"))?; }
            Ok(json!({ "ok": true }))
        }
        _ => bail!("unknown: film.{name}"),
    }
}

/// {path, from, deinterlace, burn: stream index of a picture subtitle} -> {url, from, kind}. Seeking past what is made calls this again.
async fn open(dir: &Path, a: &Value) -> Result<Value> {
    let p = there(a, "path")?;
    let v = probe(&p).await?;
    picture(&v).ok_or_else(|| anyhow!("there is no picture in this file"))?;
    stop().await;
    let turn = TURN.load(Ordering::SeqCst);
    let _ = std::fs::remove_dir_all(dir); std::fs::create_dir_all(dir)?;
    let (deint, burn) = (a["deinterlace"].as_bool().unwrap_or(false), a["burn"].as_u64());
    let how = copy_as(&v, deint || burn.is_some());
    // an mp4 with the picture only: HEVC cannot go into the streamed kind that works here.
    // shortcut: waits for the whole copy (disk speed); stream it if very large HEVC films take too long.
    let whole = how == Some("hevc");
    let mut from = a["from"].as_f64().unwrap_or(0.0).max(0.0);
    if whole { from = 0.0 } else if how.is_some() && from > 0.0 { from = keyframe(&p, from).await }
    let mut args: Vec<std::ffi::OsString> = ["-v", "error", "-nostdin", "-y"].map(Into::into).to_vec();
    let mut add = |x: &[&str]| args.extend(x.iter().map(|s| s.into()));
    if from > 0.0 { add(&["-ss", &format!("{from:.3}")]) }
    add(&["-i", &p.to_string_lossy()]);
    let filter = |x: &str| if deint { format!("yadif,{x}") } else { x.to_string() };
    match (how, burn) {
        (_, Some(i)) => add(&["-filter_complex", &format!("[0:V:0][0:{i}]overlay,{}[v]", filter("format=yuv420p")), "-map", "[v]"]),
        (None, None) => add(&["-map", "0:V:0", "-vf", &filter("scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p")]),
        _ => add(&["-map", "0:V:0"]),
    }
    add(&["-an", "-sn", "-dn"]);
    match how {
        Some(c) => add(if c == "hevc" { &["-c:v", "copy", "-tag:v", "hvc1"] } else { &["-c:v", "copy"] }),
        None => add(&["-c:v", "h264_videotoolbox", "-b:v", "8M", "-profile:v", "high", "-allow_sw", "1", "-force_key_frames", "expr:gte(t,n_forced*2)"]),
    }
    let list = dir.join(if whole { "v.mp4" } else { "v.m3u8" });
    if !whole { add(&["-f", "hls", "-hls_time", "4", "-hls_playlist_type", "event", "-hls_base_url", &format!("{}%2F", media_url(dir)), "-hls_segment_filename", &dir.join("s%05d.ts").to_string_lossy()]) }
    add(&[&list.to_string_lossy()]);
    let log = dir.join("log.txt");
    let child = program("ffmpeg", &args)?.stderr(std::fs::File::create(&log)?).spawn()?;
    *JOB.lock().await = Some(child);
    loop {
        tokio::time::sleep(std::time::Duration::from_millis(60)).await;
        let mut job = JOB.lock().await;
        if TURN.load(Ordering::SeqCst) != turn { bail!("stopped") }
        let done = job.as_mut().and_then(|c| c.try_wait().ok().flatten());
        let ready = if whole { done.is_some_and(|d| d.success()) } else { std::fs::read_to_string(&list).is_ok_and(|s| s.contains("#EXTINF")) };
        if ready { break }
        if done.is_some() { bail!("could not prepare this film: {}", tail(&std::fs::read_to_string(&log).unwrap_or_default())) }
    }
    Ok(json!({ "url": media_url(&list), "from": from, "kind": if whole { "mp4" } else { "hls" }, "copied": how.is_some() }))
}

/// {path, track, from, len, rate} -> {url} of that piece of one sound track as a wav
async fn sound(dir: &Path, a: &Value) -> Result<Value> {
    static N: AtomicU64 = AtomicU64::new(0);
    let p = there(a, "path")?;
    std::fs::create_dir_all(dir)?;
    let (from, len, rate, track) = (a["from"].as_f64().unwrap_or(0.0).max(0.0), a["len"].as_f64().unwrap_or(10.0).clamp(1.0, 30.0), a["rate"].as_f64().unwrap_or(1.0).clamp(0.25, 4.0), a["track"].as_u64().unwrap_or(0));
    // a ring of files: the page has read a piece long before its name comes round again
    let to = dir.join(format!("a{}.wav", N.fetch_add(1, Ordering::SeqCst) % 16));
    let mut tempo = vec![]; let mut r = rate;
    while r < 0.5 { tempo.push("atempo=0.5".to_string()); r /= 0.5 }
    while r > 2.0 { tempo.push("atempo=2.0".to_string()); r /= 2.0 }
    tempo.push(format!("atempo={r}"));
    let (from, len, map, tempo) = (format!("{from:.4}"), format!("{len:.4}"), format!("0:a:{track}"), tempo.join(","));
    let mut args: Vec<&OsStr> = ["-v", "error", "-nostdin", "-y", "-ss", &from, "-t", &len, "-i"].map(OsStr::new).to_vec();
    args.push(p.as_os_str());
    args.extend(["-map", &map, "-vn", "-sn", "-ac", "2", "-ar", "48000"].map(OsStr::new));
    if rate != 1.0 { args.extend(["-af", &tempo].map(OsStr::new)) }
    args.extend(["-c:a", "pcm_s16le"].map(OsStr::new)); args.push(to.as_os_str());
    run("ffmpeg", args).await?;
    Ok(json!({ "url": media_url(&to) }))
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_scan_finds_films_and_what_lies_beside_them() {
        let d = std::env::temp_dir().join(format!("warte-scan-{}", std::process::id()));
        for (f, s) in [("one/Film (1999).mkv", ""), ("one/movie.nfo", "<title>x</title>"), ("one/poster.jpg", ""), ("two/a.mp4", ""), ("two/b.MP4", ""), ("two/b-poster.png", ""), ("two/folder.jpg", ""), ("two/.c.mp4", ""), ("two/d.txt", "")] {
            let p = d.join(f); std::fs::create_dir_all(p.parent().unwrap()).unwrap(); std::fs::write(p, s).unwrap();
        }
        let v = super::scan(&[d.clone(), d.join("gone")]); std::fs::remove_dir_all(&d).unwrap();
        let end = |x: &serde_json::Value| x.as_str().unwrap_or("").rsplit('/').next().unwrap().to_string();
        let mut l: Vec<_> = v["films"].as_array().unwrap().iter().map(|f| (end(&f["path"]), f["nfo"].is_string(), end(&f["poster"]))).collect(); l.sort();
        assert_eq!(l, [("Film (1999).mkv".to_string(), true, "poster.jpg".to_string()), ("a.mp4".to_string(), false, String::new()), ("b.MP4".to_string(), false, "b-poster.png".to_string())]);
        assert_eq!(v["away"].as_array().unwrap().len(), 1);
    }

    use super::*;
    #[test]
    fn what_is_copied() {
        let v = |c: &str, f: &str| json!({ "streams": [{ "codec_type": "video", "codec_name": c, "pix_fmt": f }] });
        assert_eq!(copy_as(&v("h264", "yuv420p"), false), Some("h264"));
        assert_eq!(copy_as(&v("h264", "yuv420p10le"), false), None);
        assert_eq!(copy_as(&v("vp9", "yuv420p"), false), None);
        assert_eq!(copy_as(&v("hevc", "yuv420p10le"), true), None);
        assert!(protected(&json!({ "streams": [{ "codec_tag_string": "drms" }] })) && !protected(&v("h264", "")));
    }
}
