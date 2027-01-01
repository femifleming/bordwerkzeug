//! Discs: what is on a DVD or audio CD, taking it off, and burning. Nothing here decrypts anything.
use crate::{jobs::{self, Progress}, *};
use std::{io::Read, sync::Arc};
use tokio::{io::{AsyncBufReadExt, BufReader}, sync::Semaphore};

const LOCKED: &str = "this disc is copy protected (css). the app contains no decryption.";
/// one rip or burn at a time
static ONE: Semaphore = Semaphore::const_new(1);

/// a VOB that is scrambled says so in the header of its packets
fn scrambled(mut r: impl Read) -> bool {
    let mut b = [0u8; 2048];
    for _ in 0..4000 {
        if r.read_exact(&mut b).is_err() { break }
        if b[..4] != [0, 0, 1, 0xba] { continue }
        let at = 14 + (b[13] & 7) as usize;
        if b[at..at + 3] == [0, 0, 1] && (b[at + 3] == 0xbd || b[at + 3] & 0xf0 == 0xe0) && b[at + 6] & 0x30 != 0 { return true }
    }
    false
}
/// the title sets of a VIDEO_TS folder: VTS_nn_1.VOB, VTS_nn_2.VOB, ...
fn sets(dir: &Path) -> Vec<(u64, Vec<PathBuf>)> {
    let mut all = std::collections::BTreeMap::<u64, Vec<PathBuf>>::new();
    for p in std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()) {
        let n = p.file_name().unwrap_or_default().to_string_lossy().to_uppercase();
        let part: Vec<&str> = n.strip_suffix(".VOB").and_then(|n| n.strip_prefix("VTS_")).map(|n| n.split('_').collect()).unwrap_or_default();
        if let [t, k] = part[..] { if k != "0" { if let Ok(t) = t.parse() { all.entry(t).or_default().push(p) } } }
    }
    all.into_iter().map(|(t, mut v)| { v.sort(); (t, v) }).collect()
}
fn concat(files: &[PathBuf]) -> String { format!("concat:{}", files.iter().map(|p| p.to_string_lossy()).collect::<Vec<_>>().join("|")) }
fn s(p: &Path) -> String { p.to_string_lossy().into_owned() }

/// a folder or image -> the VIDEO_TS folder, mounting an image first
async fn video_ts(p: &Path) -> Result<PathBuf> {
    let mut at = p.to_path_buf();
    if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("iso")) {
        let o = run("hdiutil", ["attach", "-readonly", "-nobrowse", "-noautoopen", &s(p)]).await?;
        at = String::from_utf8_lossy(&o).lines().filter_map(|l| l.split('\t').next_back()).find(|m| m.trim().starts_with("/Volumes/")).map(|m| PathBuf::from(m.trim())).ok_or_else(|| anyhow!("the image could not be mounted"))?;
    }
    if at.file_name().is_some_and(|n| n.eq_ignore_ascii_case("video_ts")) { return Ok(at) }
    ["VIDEO_TS", "video_ts"].iter().map(|n| at.join(n)).find(|d| d.is_dir()).ok_or_else(|| anyhow!("no VIDEO_TS folder here: this is not a video dvd"))
}

// shortcut: titles are the title sets read with ffmpeg (no chapter marks); parse the IFO files if chapters are wanted
async fn open(a: &Value) -> Result<Value> {
    let dir = video_ts(&there(a, "path")?).await?;
    let all = sets(&dir);
    if all.is_empty() { bail!("no titles found here") }
    if all.iter().any(|(_, f)| f.first().and_then(|f| std::fs::File::open(f).ok()).is_some_and(scrambled)) { bail!(LOCKED) }
    let mut titles = vec![];
    for (n, files) in &all {
        let o = run("ffprobe", ["-v", "error", "-analyzeduration", "100M", "-probesize", "100M", "-print_format", "json", "-show_streams", "-show_format", &concat(files)]).await?;
        let j: Value = serde_json::from_slice(&o)?;
        let kind = |k: &str| j["streams"].as_array().into_iter().flatten().filter(|x| x["codec_type"] == k).map(|x| [&x["codec_name"], &x["channel_layout"]].iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(" ")).collect::<Vec<_>>();
        titles.push(json!({ "n": n, "seconds": j["format"]["duration"].as_str().and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0).round(), "audio": kind("audio"), "subs": kind("subtitle") }));
    }
    Ok(json!({ "dir": dir, "titles": titles }))
}

/// ffmpeg settings of a preset, and the container it needs
fn preset(name: &str) -> Result<(&'static [&'static str], &'static str)> {
    Ok(match name {
        "copy" => (&["-c", "copy"], "mkv"),
        "h264" => (&["-c:v", "h264_videotoolbox", "-b:v", "5M", "-vf", "yadif", "-c:a", "aac", "-b:a", "192k", "-c:s", "copy"], "mkv"),
        "h265" => (&["-c:v", "hevc_videotoolbox", "-b:v", "3M", "-tag:v", "hvc1", "-vf", "yadif", "-c:a", "aac", "-b:a", "192k", "-c:s", "copy"], "mkv"),
        "medium" => (&["-c:v", "h264_videotoolbox", "-b:v", "2500k", "-vf", "yadif,scale=-2:'min(720,ih)'", "-c:a", "aac", "-b:a", "160k"], "mp4"),
        "small" => (&["-c:v", "h264_videotoolbox", "-b:v", "1200k", "-vf", "yadif,scale=-2:'min(480,ih)'", "-c:a", "aac", "-b:a", "128k"], "mp4"),
        _ => bail!("unknown preset"),
    })
}
/// ffmpeg with progress in seconds; waits its turn
async fn encode(args: Vec<String>, out: PathBuf, seconds: f64, seen: Progress) -> Result<()> {
    seen.lock().unwrap().note = "waiting".into();
    let _turn = ONE.acquire().await?;
    { let mut x = seen.lock().unwrap(); x.note.clear(); x.total = seconds; x.done = 0.0; x.path = s(&out); }
    let part = out.with_file_name(format!("part-{}", out.file_name().unwrap_or_default().to_string_lossy()));
    let mut all: Vec<String> = ["-v", "error", "-nostats", "-progress", "pipe:1", "-y"].map(String::from).to_vec(); all.extend(args); all.push(s(&part));
    let mut c = program("ffmpeg", &all)?.stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let mut err = c.stderr.take().unwrap();
    let errors = tokio::spawn(async move { let mut e = String::new(); let _ = tokio::io::AsyncReadExt::read_to_string(&mut err, &mut e).await; e });
    let mut lines = BufReader::new(c.stdout.take().unwrap()).lines();
    while let Some(l) = lines.next_line().await? { if let Some(us) = l.strip_prefix("out_time_us=").and_then(|x| x.parse::<f64>().ok()) { seen.lock().unwrap().done = us / 1e6; } }
    if !c.wait().await?.success() { let _ = std::fs::remove_file(&part); bail!("ffmpeg: {}", tail(&errors.await.unwrap_or_default())) }
    std::fs::rename(&part, &out)?; seen.lock().unwrap().done = seconds; Ok(())
}
/// a name that is not taken yet
fn free(dir: &Path, stem: &str, ext: &str) -> PathBuf {
    (1..).map(|n| dir.join(if n == 1 { format!("{stem}.{ext}") } else { format!("{stem} {n}.{ext}") })).find(|p| !p.exists()).unwrap()
}
async fn rip(cx: &Ctx, a: &Value) -> Result<Value> {
    let dir = video_ts(&there(a, "path")?).await?;
    let n = a["n"].as_u64().unwrap_or(1);
    let (opts, ext) = preset(text(a, "preset"))?;
    let files = sets(&dir).into_iter().find(|(t, _)| *t == n).map(|(_, f)| f).ok_or_else(|| anyhow!("that title is not on the disc"))?;
    let out = free(&folder(cx, a)?, &format!("{} title {n}", clean(if text(a, "name").is_empty() { "dvd" } else { text(a, "name") })), ext);
    let mut args: Vec<String> = ["-analyzeduration", "100M", "-probesize", "100M", "-fflags", "+genpts", "-i"].map(String::from).to_vec();
    args.push(concat(&files)); args.extend(["-map", "0:v:0"].map(String::from));
    for (k, t) in [("audio", "a"), ("subs", "s")] {
        if t == "s" && ext == "mp4" { continue }
        match a[k].as_array() { Some(v) => for i in v.iter().filter_map(|x| x.as_u64()) { args.extend(["-map".into(), format!("0:{t}:{i}?")]) }, None => args.extend(["-map".into(), format!("0:{t}?")]) }
    }
    args.extend(opts.iter().map(|x| x.to_string()));
    let secs = a["seconds"].as_f64().unwrap_or(0.0);
    jobs::start(cx, "rip", out.file_name().unwrap_or_default().to_string_lossy().into(), move |seen| encode(args.clone(), out.clone(), secs, seen));
    Ok(json!({ "ok": true }))
}

// ---- audio CDs: macOS shows one as a volume of .aiff files with a .TOC.plist beside them
async fn cd(cx: &Cx, a: &Value) -> Result<Value> {
    let vol = there(a, "path")?;
    let number = |p: &PathBuf| p.file_name().unwrap_or_default().to_string_lossy().split_whitespace().next().and_then(|n| n.parse::<u32>().ok()).unwrap_or(0);
    let mut files: Vec<PathBuf> = std::fs::read_dir(&vol)?.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("aiff") || e.eq_ignore_ascii_case("aif"))).collect();
    files.sort_by_key(number);
    if files.is_empty() { bail!("no audio tracks here") }
    let mut found = Value::Null; let mut note = "no names found";
    if let Ok(o) = run("plutil", ["-extract", "Sessions", "json", "-o", "-", &s(&vol.join(".TOC.plist"))]).await {
        if let Some(q) = serde_json::from_slice::<Value>(&o).ok().and_then(|v| toc(&v)) {
            if let (200, body) = cx.web(&format!("https://musicbrainz.org/ws/2/discid/-?toc={q}&fmt=json&inc=artist-credits+recordings"), None, &[]).await? {
                let v: Value = serde_json::from_str(&body)?;
                if let Some(r) = v["releases"].get(0) {
                    note = "names from musicbrainz";
                    let m = r["media"].as_array().into_iter().flatten().find(|m| m["tracks"].as_array().is_some_and(|t| t.len() == files.len())).unwrap_or(&r["media"][0]);
                    found = json!({ "album": r["title"], "artist": r["artist-credit"][0]["name"], "tracks": m["tracks"].as_array().into_iter().flatten().map(|t| t["title"].clone()).collect::<Vec<_>>() });
                }
            }
        }
    }
    Ok(json!({ "album": found["album"], "artist": found["artist"], "note": note,
        "tracks": files.iter().enumerate().map(|(i, p)| json!({ "file": p, "n": i + 1, "name": found["tracks"][i].as_str().map(String::from).unwrap_or_else(|| format!("track {}", i + 1)), "seconds": std::fs::metadata(p).map(|m| m.len() / 176400).unwrap_or(0) })).collect::<Vec<_>>() }))
}
/// musicbrainz's way of naming a table of contents: first+last+end+start of each track, in sectors
fn toc(sessions: &Value) -> Option<String> {
    let x = sessions.get(0)?;
    let mut starts: Vec<(u64, u64)> = x["Track Array"].as_array()?.iter().filter_map(|t| Some((t["Point"].as_u64()?, t["Start Block"].as_u64()?))).filter(|t| t.0 < 100).collect();
    starts.sort();
    let shift = if starts.first()?.1 < 150 { 150 } else { 0 };
    Some(format!("1+{}+{}+{}", starts.len(), x["Leadout Block"].as_u64()? + shift, starts.iter().map(|t| (t.1 + shift).to_string()).collect::<Vec<_>>().join("+")))
}
fn ripcd(cx: &Ctx, a: &Value) -> Result<Value> {
    let flac = text(a, "format") != "mp3";
    let (artist, album) = (text(a, "artist"), text(a, "album"));
    let dir = folder(cx, a)?.join(clean(&[artist, album].iter().filter(|x| !x.is_empty()).cloned().collect::<Vec<_>>().join(" - ")));
    std::fs::create_dir_all(&dir)?;
    for t in a["tracks"].as_array().ok_or_else(|| anyhow!("no tracks chosen"))? {
        let from = there(t, "file")?;
        let (n, title) = (t["n"].as_u64().unwrap_or(1), text(t, "name"));
        let out = free(&dir, &clean(&format!("{n:02} {title}")), if flac { "flac" } else { "mp3" });
        let mut args = vec!["-i".to_string(), s(&from)];
        args.extend(if flac { vec!["-c:a", "flac"] } else { vec!["-c:a", "libmp3lame", "-q:a", "0"] }.into_iter().map(String::from));
        for (k, v) in [("title", title), ("artist", artist), ("album", album), ("track", &n.to_string())] { args.extend(["-metadata".into(), format!("{k}={v}")]) }
        let secs = t["seconds"].as_f64().unwrap_or(0.0);
        jobs::start(cx, "rip", out.file_name().unwrap_or_default().to_string_lossy().into(), move |seen| encode(args.clone(), out.clone(), secs, seen));
    }
    Ok(json!({ "dir": dir }))
}

// ---- burning. first a plan, then the same request with the plan's word
fn size(p: &Path) -> u64 { if p.is_dir() { std::fs::read_dir(p).into_iter().flatten().flatten().map(|e| size(&e.path())).sum() } else { std::fs::metadata(p).map(|m| m.len()).unwrap_or(0) } }
async fn seconds(p: &Path) -> f64 {
    run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", &s(p)]).await.ok().and_then(|o| String::from_utf8_lossy(&o).trim().parse().ok()).unwrap_or(0.0)
}
struct Plan { kind: String, files: Vec<PathBuf>, name: String, summary: Value }
async fn plan(a: &Value) -> Result<Plan> {
    let kind = text(a, "kind").to_string();
    let files: Vec<PathBuf> = a["files"].as_array().into_iter().flatten().filter_map(|v| v.as_str()).map(PathBuf::from).collect();
    if files.is_empty() || !files.iter().all(|p| p.is_absolute() && p.exists()) { bail!("choose the files first") }
    let (mut secs, mut warn) = (0.0, vec![]);
    let bytes: u64 = files.iter().map(|p| size(p)).sum();
    let media = match kind.as_str() {
        "audio" => {
            for f in &files { let n = seconds(f).await; if n == 0.0 { bail!("not a sound file: {}", f.file_name().unwrap_or_default().to_string_lossy()) } secs += n; }
            if files.len() > 99 { bail!("an audio cd holds 99 tracks at most") }
            warn.push("cd-text (names on the disc) cannot be written by macOS");
            if secs <= 74.0 * 60.0 { "a 74 minute cd-r" } else if secs <= 80.0 * 60.0 { "an 80 minute cd-r" } else { bail!("too long for one cd: {} minutes", (secs / 60.0).ceil()) }
        }
        "data" => if bytes <= 700_000_000 { "a cd-r" } else if bytes <= 4_700_000_000 { "a dvd-r" } else if bytes <= 8_500_000_000 { "a dual layer dvd" } else { bail!("too big for a dvd") },
        "iso" => { if files.len() != 1 || !files[0].extension().is_some_and(|e| ["iso", "dmg", "cue", "toc", "cdr"].iter().any(|k| e.eq_ignore_ascii_case(k))) { bail!("choose one disc image") } "a disc as large as the image" }
        "video" => { tool("dvdauthor")?; for f in &files { secs += seconds(f).await; } if secs > 7200.0 { warn.push("over two hours: the picture will be rough on one dvd") } "a dvd-r" }
        _ => bail!("unknown kind of disc"),
    };
    let name = clean(if text(a, "name").is_empty() { "disc" } else { text(a, "name") });
    let summary = json!({ "count": files.len(), "bytes": bytes, "seconds": secs.round(), "needs": media, "warnings": warn, "go": format!("{kind}-{}-{bytes}", files.len()) });
    Ok(Plan { kind, files, name, summary })
}
/// the folder or image that goes to the burner, built in a work folder of our own
async fn prepare(work: &Path, p: &Plan, seen: &Progress) -> Result<PathBuf> {
    let _ = std::fs::remove_dir_all(work); std::fs::create_dir_all(work)?;
    let step = |i: usize, what: &str| { let mut x = seen.lock().unwrap(); x.total = p.files.len() as f64; x.done = i as f64; x.note = what.into(); };
    match p.kind.as_str() {
        "iso" => Ok(p.files[0].clone()),
        "audio" => {
            for (i, f) in p.files.iter().enumerate() {
                step(i, "preparing the tracks");
                let out = work.join(format!("{:02} {}.wav", i + 1, clean(&f.file_stem().unwrap_or_default().to_string_lossy())));
                run("ffmpeg", ["-v", "error", "-i", &s(f), "-vn", "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", &s(&out)]).await?;
            }
            Ok(work.to_path_buf())
        }
        "data" => {
            for (i, f) in p.files.iter().enumerate() {
                step(i, "gathering the files");
                let mut to = work.join(f.file_name().unwrap_or_default());
                if to.exists() { to = work.join(format!("{i} {}", f.file_name().unwrap_or_default().to_string_lossy())); }
                // a clone takes no space where the drive can do it
                if run("cp", ["-Rc", &s(f), &s(&to)]).await.is_err() { run("cp", ["-R", &s(f), &s(&to)]).await?; }
            }
            Ok(work.to_path_buf())
        }
        _ => {
            let mut x = String::from("<dvdauthor><vmgm/><titleset><titles><video format=\"pal\"/><pgc>");
            for (i, f) in p.files.iter().enumerate() {
                step(i, "making the dvd video");
                run("ffmpeg", ["-v", "error", "-i", &s(f), "-target", "pal-dvd", "-vf", "scale=720:576:force_original_aspect_ratio=decrease,pad=720:576:(ow-iw)/2:(oh-ih)/2", &s(&work.join(format!("{i:02}.mpg")))]).await?;
                x.push_str(&format!("<vob file=\"{i:02}.mpg\" chapters=\"0,5:00,10:00,15:00,20:00,25:00,30:00,40:00,50:00,1:00:00,1:15:00,1:30:00\"/>"));
            }
            x.push_str("</pgc></titles></titleset></dvdauthor>");
            std::fs::write(work.join("dvd.xml"), x)?;
            let o = program("dvdauthor", ["-o", "dvd", "-x", "dvd.xml"])?.current_dir(work).env("VIDEO_FORMAT", "PAL").output().await?;
            if !o.status.success() { bail!("dvdauthor: {}", tail(&String::from_utf8_lossy(&o.stderr))) }
            Ok(work.join("dvd"))
        }
    }
}
/// nothing is burned unless a blank disc is really there
async fn ready() -> Result<()> {
    let x = String::from_utf8_lossy(&run("drutil", ["status"]).await?).into_owned();
    if x.contains("No device") || !x.contains("Type:") { bail!("no disc drive found. connect one and put in a blank disc.") }
    if x.contains("No Media") { bail!("put a blank disc in the drive") }
    if !x.contains("blank") && !x.contains("appendable") { bail!("this disc is not blank") }
    Ok(())
}
async fn burn(cx: &Ctx, a: &Value, make_image: bool) -> Result<Value> {
    let p = Arc::new(plan(a).await?);
    if make_image {
        if p.kind == "audio" || p.kind == "iso" { bail!("an image is for data and video discs") }
    } else {
        if text(a, "go") != p.summary["go"].as_str().unwrap_or("") { bail!("look at the summary again, then press burn") }
        if cx.test { bail!("tests never burn") }
        ready().await?;
    }
    let work = cx.data.join("burn");
    let out = if make_image { Some(free(&folder(cx, a)?, &p.name, "iso")) } else { None };
    let gap = a["gap"].as_bool().unwrap_or(false);
    jobs::start(cx, if make_image { "image" } else { "burn" }, p.name.clone(), move |seen| { let (p, work, out) = (p.clone(), work.clone(), out.clone()); async move {
        seen.lock().unwrap().note = "waiting".into(); let _turn = ONE.acquire().await?;
        let src = prepare(&work, &p, &seen).await?;
        if let Some(to) = out {
            seen.lock().unwrap().note = "writing the image".into();
            let kinds: &[&str] = if p.kind == "video" { &["-udf"] } else { &["-iso", "-joliet", "-udf"] };
            let mut args = vec!["makehybrid".to_string(), "-o".into(), s(&to)]; args.extend(kinds.iter().map(|x| x.to_string())); args.push(s(&src));
            run("hdiutil", args).await?; seen.lock().unwrap().path = s(&to);
        } else {
            seen.lock().unwrap().note = "burning. do not unplug the drive".into();
            let mut args: Vec<String> = vec!["burn".into()];
            if p.kind == "audio" { args.push("-audio".into()); if gap { args.push("-pregap".into()) } }
            if p.kind == "video" { args.extend(["-udf".into(), "-nohfsplus".into()]) }
            args.push(s(&src));
            run("drutil", args).await?;
        }
        { let mut x = seen.lock().unwrap(); x.note.clear(); x.done = x.total; }
        let _ = std::fs::remove_dir_all(&work); Ok(()) } });
    Ok(json!({ "ok": true }))
}

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name {
        "drives" => {
            let volumes: Vec<Value> = std::fs::read_dir("/Volumes").into_iter().flatten().flatten().map(|e| e.path()).filter_map(|p| {
                let kind = if p.join("VIDEO_TS").is_dir() { "dvd" } else if p.join(".TOC.plist").exists() { "cd" } else { return None };
                Some(json!({ "path": p, "kind": kind }))
            }).collect();
            let drive = run("drutil", ["status"]).await.map(|o| String::from_utf8_lossy(&o).trim().to_string()).unwrap_or_default();
            Ok(json!({ "volumes": volumes, "drive": if drive.contains("No device") || drive.is_empty() { "no disc drive connected" } else { drive.as_str() }, "dvdauthor": tool("dvdauthor").is_ok() }))
        }
        "open" => open(&a).await,
        "rip" => rip(&cx, &a).await,
        "cd" => cd(&cx, &a).await,
        "ripcd" => ripcd(&cx, &a),
        "plan" => Ok(plan(&a).await?.summary),
        "burn" => burn(&cx, &a, false).await,
        "image" => burn(&cx, &a, true).await,
        _ => bail!("unknown: disc.{name}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn what_a_disc_says() {
        let v = json!([{ "Leadout Block": 30000, "Track Array": [{ "Point": 2, "Start Block": 15000 }, { "Point": 1, "Start Block": 150 }] }]);
        assert_eq!(toc(&v).unwrap(), "1+2+30000+150+15000");
        let mut x = vec![0u8; 2048];
        x[..4].copy_from_slice(&[0, 0, 1, 0xba]); x[14..18].copy_from_slice(&[0, 0, 1, 0xe0]); x[20] = 0x80;
        assert!(!scrambled(&x[..])); x[20] = 0x90; assert!(scrambled(&x[..]));
    }
}
