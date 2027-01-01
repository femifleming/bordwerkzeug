//! Small things of the app itself: its data files, look-ups, covers. On Windows and Linux also what the Mac shell does there.
use grund::*;
use std::{collections::HashMap, path::{Path, PathBuf}};

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    match name {
        "data.read" => Ok(cx.read(text(&a, "name")).unwrap_or(Value::Null)),
        "data.write" => { cx.write(text(&a, "name"), &a["value"])?; Ok(json!(1)) }
        // the playlists as a rekordbox xml, the file rekordbox shows as its "imported library"; its own database is never written
        "rekordbox.xml" => {
            let dir = if cx.test { cx.data.join("rekordbox-out") } else { PathBuf::from(std::env::var("HOME")?).join("Music/warteschleife") };
            std::fs::create_dir_all(&dir)?; let (p, tmp) = (dir.join("rekordbox.xml"), dir.join(".rekordbox.xml.new"));
            let x = text(&a, "xml"); if !x.starts_with("<?xml") { bail!("not a rekordbox xml") }
            std::fs::write(&tmp, x)?; std::fs::rename(&tmp, &p)?; Ok(json!({ "path": p }))
        }
        "web.get" => {
            let mut h = vec![];
            if !text(&a, "token").is_empty() && text(&a, "url").starts_with("https://api.discogs.com/") { h.push(("Authorization", format!("Discogs token={}", text(&a, "token")))); }
            let (body, method) = (a.get("body").filter(|b| b.is_object()), text(&a, "method"));
            // only the listener's own collection is ever changed, and never by a test
            let change = matches!(method, "POST" | "DELETE");
            if change && !text(&a, "url").starts_with("https://api.discogs.com/users/") { bail!("only a discogs collection can be changed") }
            if change && cx.test { return Ok(json!({ "code": 200, "text": "{\"instance_id\":1}" })) }
            let (code, text) = if change { cx.web_as(method, text(&a, "url"), body, &h).await? } else { cx.web(text(&a, "url"), body, &h).await? };
            Ok(json!({ "code": code, "text": text }))
        }
        _ => bail!("unknown: {name}"),
    }
}

/// writes a wav next to the other finished things and never over one that is there
pub async fn record(cx: &Cx, name: &str, mut body: impl futures_util::Stream<Item = Result<axum::body::Bytes, axum::Error>> + Unpin) -> Result<PathBuf> {
    use {futures_util::StreamExt, tokio::io::AsyncWriteExt};
    let (dir, name) = (lade::folder(cx, &json!({}))?, lade::clean(name)); let name = name.trim_end_matches(".wav");
    let (mut f, p) = 'free: { for n in 1..1000 {
        let p = dir.join(if n == 1 { format!("{name}.wav") } else { format!("{name} {n}.wav") });
        match tokio::fs::OpenOptions::new().write(true).create_new(true).open(&p).await { Ok(f) => break 'free (f, p), Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {} Err(e) => return Err(e.into()) }
    } bail!("no free name") };
    let done: Result<()> = async { while let Some(b) = body.next().await { f.write_all(&b?).await?; } Ok(f.sync_all().await?) }.await;
    if let Err(e) = done { let _ = std::fs::remove_file(&p); return Err(e) }
    Ok(p)
}

/// the picture inside a sound file, or a cover lying next to it, or `spare`, the one the Music app keeps; parsing the file is slow, so the answer stays in memory
static ART: std::sync::LazyLock<std::sync::Mutex<HashMap<String, Option<(String, Vec<u8>)>>>> = std::sync::LazyLock::new(Default::default);
pub fn cover(p: &Path, spare: Option<&Path>) -> Option<(String, Vec<u8>)> {
    use lofty::{file::TaggedFileExt, picture::PictureType, probe::Probe};
    if !p.is_absolute() { return None }
    let key = format!("{}|{}|{:?}", p.display(), spare.is_some_and(Path::exists), p.metadata().ok()?.modified().unwrap_or(std::time::UNIX_EPOCH));
    if let Some(c) = ART.lock().unwrap().get(&key) { return c.clone() }
    let found = {
        let f = Probe::open(p).ok().and_then(|f| f.options(lofty::config::ParseOptions::new().read_properties(false)).guess_file_type().ok()).and_then(|f| f.read().ok());
        let pics: Vec<_> = f.iter().flat_map(|f| f.tags()).flat_map(|t| t.pictures()).collect();
        pics.iter().find(|x| x.pic_type() == PictureType::CoverFront).or(pics.first()).map(|x| { let d = x.data().to_vec(); (if d.starts_with(b"\x89PNG") { "image/png" } else { "image/jpeg" }.into(), d) })
            .or_else(|| ["cover.jpg", "folder.jpg", "front.jpg", "cover.png", "folder.png", "front.png", "cover.jpeg", "artwork.jpg", "album.jpg", "AlbumArt.jpg"].iter().find_map(|n| std::fs::read(p.with_file_name(n)).ok().map(|d| (if n.ends_with("png") { "image/png" } else { "image/jpeg" }.into(), d))))
            .or_else(|| std::fs::read(spare?).ok().map(|d| (if d.starts_with(b"\x89PNG") { "image/png" } else { "image/jpeg" }.into(), d)))
    };
    // some covers are 3000 pixels wide and take a second to draw; nothing here shows more than 900
    let found = found.map(|(t, d)| if d.len() > 250_000 { stamm::tags::small(&d, 900).map(|s| ("image/jpeg".into(), s)).unwrap_or((t, d)) } else { (t, d) });
    let mut m = ART.lock().unwrap(); if m.len() > 400 { m.clear() } m.insert(key, found.clone()); found
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn recordings_never_replace() {
        let d = std::env::temp_dir().join(format!("werk-record-{}", std::process::id())); let cx = Cx::new(d.clone(), true);
        let take = |s: &'static str| futures_util::stream::iter([Ok(axum::body::Bytes::from(s))]);
        let (a, b) = (record(&cx, "../a:b.wav", take("one")).await.unwrap(), record(&cx, "../a:b.wav", take("two")).await.unwrap());
        assert!(a != b && a.starts_with(&d)); assert_eq!((std::fs::read(&a).unwrap(), std::fs::read(&b).unwrap()), (b"one".to_vec(), b"two".to_vec()));
        assert!(record(&cx, "c", futures_util::stream::iter([Err(axum::Error::new("cut"))])).await.is_err()); assert_eq!(std::fs::read_dir(a.parent().unwrap()).unwrap().count(), 2);
        std::fs::remove_dir_all(d).unwrap();
    }
}
