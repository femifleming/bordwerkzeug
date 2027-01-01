//! Subtitles: the ones inside a film, the ones beside it, and the ones OpenSubtitles has (with the listener's own key).
use crate::*;
use base64::Engine;
use std::io::{Read, Seek, SeekFrom};

const KINDS: [&str; 5] = ["srt", "vtt", "sub", "ass", "ssa"];
const API: &str = "https://api.opensubtitles.com/api/v1";

fn kind(p: &Path) -> String { p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase() }
/// subtitle files next to a film that carry its name
pub(crate) fn beside(p: &Path) -> Vec<String> {
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let mut v: Vec<String> = p.parent().and_then(|d| std::fs::read_dir(d).ok()).into_iter().flatten().flatten().map(|e| e.path())
        .filter(|f| KINDS.contains(&kind(f).as_str()) && !stem.is_empty() && // "film.srt", "film.en.srt", not "film 2.srt"
            f.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_lowercase().strip_prefix(&stem).is_some_and(|r| r.starts_with('.') || r.starts_with('_'))))
        .map(|f| f.to_string_lossy().into_owned()).collect();
    v.sort(); v
}
/// whatever wrote it: utf-8, utf-16 with its mark, or else western 8 bit
pub(crate) fn decode(b: &[u8]) -> String {
    if let [a @ 0xff, c @ 0xfe, rest @ ..] | [a @ 0xfe, c @ 0xff, rest @ ..] = b { let le = *a == 0xff && *c == 0xfe; return String::from_utf16_lossy(&rest.chunks_exact(2).map(|x| if le { u16::from_le_bytes([x[0], x[1]]) } else { u16::from_be_bytes([x[0], x[1]]) }).collect::<Vec<_>>()) }
    match std::str::from_utf8(b) { Ok(s) => s.trim_start_matches('\u{feff}').to_string(), Err(_) => b.iter().map(|&c| c as char).collect() }
}
/// OpenSubtitles' name for a file: its size plus the sum of its first and last 64 KiB read as numbers
fn moviehash(p: &Path) -> Result<String> {
    let mut f = std::fs::File::open(p)?;
    let n = f.metadata()?.len();
    let part = n.min(65536);
    let mut sum = n;
    for at in [0, n - part] {
        let mut b = vec![0; part as usize]; f.seek(SeekFrom::Start(at))?; f.read_exact(&mut b)?;
        for c in b.chunks_exact(8) { sum = sum.wrapping_add(u64::from_le_bytes(c.try_into().unwrap())) }
    }
    Ok(format!("{sum:016x}"))
}
/// the words of a film's name, without year marks of the release ("The.Film.1999.1080p.x264-GRP" -> "the film 1999")
fn title(p: &Path) -> String {
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
    let cut = ["480p", "576p", "720p", "1080p", "2160p", "4k", "uhd", "bluray", "bdrip", "brrip", "dvdrip", "webrip", "web", "hdtv", "remux", "x264", "x265", "h264", "h265", "hevc"];
    stem.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).take_while(|w| !cut.contains(w)).collect::<Vec<_>>().join(" ")
}
fn key(a: &Value) -> Result<String> {
    let k = text(a, "key").trim().to_string();
    if k.is_empty() || !k.bytes().all(|b| b.is_ascii_alphanumeric()) { bail!("enter your own free OpenSubtitles key first (opensubtitles.com, account, api consumers)") }
    Ok(k)
}
fn answer((code, body): (u16, String)) -> Result<Value> {
    match code {
        200 => Ok(serde_json::from_str(&body)?),
        0 => bail!("OpenSubtitles did not answer. try again later."),
        401 | 403 => bail!("OpenSubtitles did not accept the key. check it in your account there."),
        406 | 429 => bail!("OpenSubtitles: the day's limit of your key is used up. try again tomorrow."),
        _ => bail!("OpenSubtitles answered {code}. try again later."),
    }
}

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name {
        "read" => {
            let p = there(&a, "path")?;
            if !KINDS.contains(&kind(&p).as_str()) || p.metadata()?.len() > 8_000_000 { bail!("not a subtitle file: srt, vtt, sub, ass or ssa") }
            let b = std::fs::read(&p)?;
            if b.starts_with(&[0, 0, 1, 0xba]) { bail!("this .sub holds pictures (VobSub), which cannot be read. use a text subtitle.") }
            Ok(json!({ "text": decode(&b), "kind": kind(&p) }))
        }
        "extract" => {
            let (p, i) = (there(&a, "path")?, a["index"].as_u64().ok_or_else(|| anyhow!("which track?"))?);
            let ass = matches!(text(&a, "codec"), "ass" | "ssa");
            let map = format!("0:{i}");
            let mut args: Vec<&OsStr> = ["-v", "error", "-nostdin", "-i"].map(OsStr::new).to_vec(); args.push(p.as_os_str());
            args.extend(["-map", &map, "-f", if ass { "ass" } else { "srt" }, "-"].map(OsStr::new));
            Ok(json!({ "text": decode(&run("ffmpeg", args).await?), "kind": if ass { "ass" } else { "srt" } }))
        }
        // the fonts a film carries for its styled subtitles
        "fonts" => {
            let p = there(&a, "path")?;
            let v = crate::film::probe(&p).await?;
            let dir = cx.data.join("film-fonts"); let _ = std::fs::remove_dir_all(&dir); std::fs::create_dir_all(&dir)?;
            let mut out = vec![];
            for s in v["streams"].as_array().into_iter().flatten().filter(|s| s["codec_type"] == "attachment").take(20) {
                let Some(i) = s["index"].as_u64() else { continue };
                let (which, to) = (format!("-dump_attachment:{i}"), dir.join(format!("f{i}")));
                // our own file name: the one inside the film is not to be trusted
                let mut args: Vec<&OsStr> = vec![OsStr::new("-v"), OsStr::new("error"), OsStr::new("-nostdin"), OsStr::new("-y"), OsStr::new(&which), to.as_os_str(), OsStr::new("-i")];
                args.push(p.as_os_str());
                let _ = run("ffmpeg", args).await;   // it complains that there is nothing else to do
                if let Ok(b) = std::fs::read(&to) { if b.len() < 4_000_000 { out.push(base64::engine::general_purpose::STANDARD.encode(b)) } }
            }
            let _ = std::fs::remove_dir_all(&dir);
            Ok(json!(out))
        }
        "search" => {
            let p = there(&a, "path")?;
            let key = key(&a)?;
            let lang: String = text(&a, "lang").chars().filter(|c| c.is_ascii_alphabetic() || ",-".contains(*c)).collect::<String>().to_lowercase();
            // the service wants its parameters in this order, in lower case
            let mut q = vec![];
            if !lang.is_empty() { q.push(format!("languages={}", url_part(&lang))) }
            q.push(format!("moviehash={}", moviehash(&p)?));
            let words = if text(&a, "query").is_empty() { title(&p) } else { text(&a, "query").to_lowercase() };
            q.push(format!("query={}", url_part(&words)));
            let v = answer(cx.web(&format!("{API}/subtitles?{}", q.join("&")), None, &[("Api-Key", key)]).await?)?;
            let found: Vec<Value> = v["data"].as_array().into_iter().flatten().filter_map(|d| {
                let x = &d["attributes"]; let f = &x["files"][0];
                Some(json!({ "id": f["file_id"].as_u64()?, "name": f["file_name"].as_str().or(x["release"].as_str()).unwrap_or(""), "lang": x["language"], "downloads": x["download_count"], "exact": x["moviehash_match"].as_bool().unwrap_or(false), "hearing": x["hearing_impaired"] }))
            }).collect();
            Ok(json!({ "query": words, "found": found }))
        }
        "get" => {
            let key = key(&a)?;
            let id = a["id"].as_u64().ok_or_else(|| anyhow!("which one?"))?;
            let v = answer(cx.web(&format!("{API}/download"), Some(&json!({ "file_id": id, "sub_format": "srt" })), &[("Api-Key", key)]).await?)?;
            let link = reqwest::Url::parse(text(&v, "link")).ok().filter(|u| u.scheme() == "https" && u.host_str().is_some_and(|h| h.ends_with(".opensubtitles.com") || h.ends_with(".opensubtitles.org"))).ok_or_else(|| anyhow!("no download link came back"))?;
            let b = cx.http.get(link).send().await?.error_for_status()?.bytes().await?;
            if b.len() > 8_000_000 { bail!("that is too big for a subtitle") }
            // kept with the app's data: nothing is written beside the films
            let dir = cx.data.join("subtitles"); std::fs::create_dir_all(&dir)?;
            let to = dir.join(format!("{id}.srt")); std::fs::write(&to, &b)?;
            Ok(json!({ "text": decode(&b), "kind": "srt", "path": to }))
        }
        _ => bail!("unknown: sub.{name}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_and_bytes() {
        assert_eq!(title(Path::new("/x/The.Film.1999.1080p.BluRay.x264-GRP.mkv")), "the film 1999");
        assert_eq!(decode(b"\xef\xbb\xbfhi"), "hi");
        assert_eq!(decode(b"caf\xe9"), "caf\u{e9}");
        let f = std::env::temp_dir().join(format!("lade-hash-{}", std::process::id()));
        std::fs::write(&f, [1u8, 0, 0, 0, 0, 0, 0, 0]).unwrap();
        assert_eq!(moviehash(&f).unwrap(), format!("{:016x}", 8 + 1 + 1));
        std::fs::remove_file(f).unwrap();
    }
}
