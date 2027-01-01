//! Tags of sound files: read, change, take back. Every change keeps the old values first, is written into a copy of the file,
//! read back, and only then takes the file's place.
use crate::*;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use lofty::{config::WriteOptions, file::{AudioFile, TaggedFile, TaggedFileExt}, picture::{MimeType, Picture, PictureType}, tag::{ItemKey, ItemValue, Tag, TagItem, TagType}};
use std::{collections::BTreeMap, sync::Mutex};
use ItemKey as K;

/// the app's name of a field, and the keys that can hold it, best first
fn known() -> Vec<(&'static str, Vec<ItemKey>)> { vec![
    ("title", vec![K::TrackTitle]), ("artist", vec![K::TrackArtist]), ("album", vec![K::AlbumTitle]), ("albumartist", vec![K::AlbumArtist]), ("genre", vec![K::Genre]), ("date", vec![K::RecordingDate, K::Year]),
    ("track", vec![K::TrackNumber]), ("tracks", vec![K::TrackTotal]), ("disc", vec![K::DiscNumber]), ("discs", vec![K::DiscTotal]), ("composer", vec![K::Composer]), ("label", vec![K::Label, K::Publisher]), ("catalog", vec![K::CatalogNumber]),
    ("bpm", vec![K::IntegerBpm, K::Bpm]), ("key", vec![K::InitialKey]), ("comment", vec![K::Comment]), ("grouping", vec![K::ContentGroup]), ("mood", vec![K::Mood]), ("remixer", vec![K::Remixer]), ("conductor", vec![K::Conductor]), ("isrc", vec![K::Isrc]), ("barcode", vec![K::Barcode]),
    ("copyright", vec![K::CopyrightMessage]), ("language", vec![K::Language]), ("released", vec![K::OriginalReleaseDate]), ("compilation", vec![K::FlagCompilation]), ("lyrics", vec![K::Lyrics]),
    ("titlesort", vec![K::TrackTitleSortOrder]), ("artistsort", vec![K::TrackArtistSortOrder]), ("albumsort", vec![K::AlbumTitleSortOrder]), ("albumartistsort", vec![K::AlbumArtistSortOrder]),
    ("mbrecording", vec![K::MusicBrainzRecordingId]), ("mbrelease", vec![K::MusicBrainzReleaseId]), ("mbgroup", vec![K::MusicBrainzReleaseGroupId]), ("mbartist", vec![K::MusicBrainzArtistId]), ("mbalbumartist", vec![K::MusicBrainzReleaseArtistId]),
] }
type Fields = BTreeMap<String, Vec<String>>;
const FREE: &str = "----:com.apple.iTunes:";

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    if matches!(name, "tags.find" | "tags.release" | "tags.recording" | "tags.fingerprint") { return web::op(cx, name, a).await }
    let mut a = a;
    if name == "tags.save" { for f in a["files"].as_array_mut().into_iter().flatten() { if let Some(u) = f["cover"]["url"].as_str().map(String::from) { f["cover"] = json!({ "data": B64.encode(web::cover(&cx, &u).await?) }); } } }
    let name = name.to_string();
    heavy(move || match name.as_str() {
        "tags.read" => Ok(paths(&a).iter().map(|p| match sound(p).and_then(|f| read(&f)) { Ok(v) => v, Err(e) => json!({ "path": p, "error": format!("{e:#}") }) }).collect()),
        "tags.names" => Ok(known().iter().map(|x| x.0).collect()),
        "tags.deep" => tief::deep(&sound(text(&a, "path"))?),
        "tags.picture" => tief::picture(&cx, &sound(text(&a, "path"))?),
        "tags.save" => save(&cx, &a),
        "tags.rename" => rename(&cx, &a),
        "tags.undos" => Ok(undos(&cx).iter().rev().map(|n| { let v = cx.read(n).unwrap_or_default(); json!({ "id": n, "at": v["at"], "name": v["name"], "files": v["files"].as_array().map_or(0, Vec::len) }) }).collect()),
        "tags.undo" => undo(&cx, text(&a, "id")),
        "tags.extract" => { let d = cover(&sound(text(&a, "path"))?).ok_or_else(|| anyhow!("this file has no cover"))?; put(text(&a, "to"), &["jpg", "jpeg", "png"], &d) }
        "tags.write" => put(text(&a, "to"), &["csv", "txt", "m3u8", "html"], text(&a, "text").as_bytes()),
        _ => bail!("unknown: {name}"),
    }).await
}
/// a file of the listener's choice (from the save panel)
fn put(to: &str, kinds: &[&str], d: &[u8]) -> Result<Value> {
    let p = Path::new(to); if !p.is_absolute() || !p.extension().and_then(|e| e.to_str()).is_some_and(|e| kinds.contains(&e.to_lowercase().as_str())) { bail!("give it a name that ends in .{}", kinds[0]) }
    std::fs::write(p, d)?; Ok(json!(1))
}

fn name_of(k: &ItemKey, t: TagType) -> String { known().iter().find(|x| x.1.contains(k)).map(|x| x.0.to_string()).unwrap_or_else(|| k.map_key(t, true).unwrap_or("?").trim_start_matches(FREE).to_string()) }
/// comments with a description belong to programs (iTunNORM and the like): not shown, never touched
fn hidden(i: &TagItem) -> bool { *i.key() == K::Comment && !i.description().is_empty() }
/// all text of a file by field; the file's main kind of tag wins over older ones beside it
pub fn fields(f: &TaggedFile) -> Fields {
    let mut out = Fields::new(); let main = f.primary_tag_type(); let mut l: Vec<&Tag> = f.tags().iter().collect(); l.sort_by_key(|t| t.tag_type() != main);
    for t in l { let mut one = Fields::new(); for i in t.items().filter(|i| !hidden(i)) { if let ItemValue::Text(s) | ItemValue::Locator(s) = i.value() { let v = one.entry(name_of(i.key(), t.tag_type())).or_default(); if !v.contains(s) { v.push(s.clone()); } } } for (k, v) in one { out.entry(k).or_insert(v); } }
    out
}
fn read(p: &Path) -> Result<Value> {
    let f = tief::open(p)?; let x = f.properties();
    Ok(json!({ "path": p, "f": fields(&f), "covers": f.tags().iter().map(|t| t.pictures().len()).max().unwrap_or(0), "ms": x.duration().as_millis() as u64, "kind": format!("{:?}", f.file_type()).to_lowercase() }))
}
pub fn cover(p: &Path) -> Option<Vec<u8>> { let f = tief::open(p).ok()?; let l: Vec<_> = f.tags().iter().flat_map(|t| t.pictures()).collect(); l.iter().find(|c| c.pic_type() == PictureType::CoverFront).or(l.first()).map(|c| c.data().to_vec()) }
/// as jpeg, no side longer than `most`
pub fn small(d: &[u8], most: u32) -> Result<Vec<u8>> {
    let mut r = image::ImageReader::new(std::io::Cursor::new(d)).with_guessed_format()?; let mut lim = image::Limits::default(); lim.max_image_width = Some(12000); lim.max_image_height = Some(12000); r.limits(lim);
    let i = r.decode().map_err(|_| anyhow!("this is not a jpeg or png picture"))?; let i = if i.width().max(i.height()) > most { i.resize(most, most, image::imageops::FilterType::Lanczos3) } else { i };
    let mut o = std::io::Cursor::new(vec![]); i.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut o, 90))?; Ok(o.into_inner())
}

fn put_field(t: &mut Tag, name: &str, v: &[String]) {
    let tt = t.tag_type(); let v: Vec<&String> = v.iter().filter(|s| !s.trim().is_empty()).collect();
    if let Some((_, keys)) = known().into_iter().find(|x| x.0 == name) {
        t.retain(|i| hidden(i) || !keys.contains(i.key()));
        for s in v { for k in &keys { if t.push(TagItem::new(k.clone(), ItemValue::Text(s.clone()))) { break } } }
    } else if tt != TagType::Id3v1 {
        let full = if tt == TagType::Mp4Ilst && !name.starts_with("----") && !name.starts_with('©') && name.len() != 4 { format!("{FREE}{name}") } else { name.to_string() };
        for k in [ItemKey::from_key(tt, &full), ItemKey::from_key(tt, name)] { t.remove_key(&k); }
        for s in v { t.push_unchecked(TagItem::new(ItemKey::from_key(tt, &full), ItemValue::Text(s.clone()))); }
    }
}
// shortcut: an own field with a four-letter name is refused in mp3 (lofty takes it for a frame); write ID3 frames directly if somebody needs one
/// ID3 keeps several values in one frame, parted by zeros; written one by one only the last would stay
fn several(t: &mut Tag) {
    if t.tag_type() != TagType::Id3v2 { return }
    let mut m: Vec<(ItemKey, Vec<String>)> = vec![];
    for i in t.items().filter(|i| i.description().is_empty() && !matches!(i.key(), K::Comment | K::Lyrics)) { if let ItemValue::Text(s) = i.value() { match m.iter_mut().find(|x| x.0 == *i.key()) { Some(x) => x.1.push(s.clone()), None => m.push((i.key().clone(), vec![s.clone()])) } } }
    for (k, v) in m.into_iter().filter(|x| x.1.len() > 1) { t.remove_key(&k); t.push_unchecked(TagItem::new(k, ItemValue::Text(v.join("\0")))); }
}
enum Art { Keep, Gone, New(Vec<u8>) }
/// writes into a copy, reads it back, then puts it in the file's place
fn change(p: &Path, set: &Fields, art: Art) -> Result<()> {
    let real = std::fs::canonicalize(p)?; let ext = real.extension().and_then(|e| e.to_str()).unwrap_or("mp3").to_string();
    if std::fs::metadata(&real)?.permissions().readonly() { bail!("this file is locked") }
    let tmp = tempfile::Builder::new().prefix(".warteschleife-").suffix(&format!(".{ext}")).tempfile_in(real.parent().unwrap())?.into_temp_path();
    std::fs::copy(&real, &tmp)?;
    let mut f = tief::open(&tmp)?; let long = f.properties().duration(); let main = f.primary_tag_type(); let mut hope = fields(&f);
    if f.primary_tag().is_none() { let mut t = Tag::new(main); if let Some(o) = f.first_tag() { let old: Vec<_> = o.items().cloned().collect(); for i in old { t.push(i); } } f.insert_tag(t); }
    let kinds: Vec<TagType> = f.tags().iter().map(|t| t.tag_type()).collect();
    for k in kinds { let t = f.tag_mut(k).unwrap();
        for (n, v) in set { put_field(t, n, v); }
        several(t);
        if !matches!(art, Art::Keep) { while !t.pictures().is_empty() { t.remove_picture(0); } }
        if let (Art::New(d), true) = (&art, k == main) { t.push_picture(Picture::new_unchecked(PictureType::CoverFront, Some(if d.starts_with(b"\x89PNG") { MimeType::Png } else { MimeType::Jpeg }), None, d.clone())); } }
    f.save_to_path(&tmp, WriteOptions::default()).map_err(|e| anyhow!("these tags cannot be written: {e}"))?;
    let back = tief::open(&tmp)?; let now = fields(&back);
    if back.properties().duration().abs_diff(long).as_millis() > 100 { bail!("the written copy sounds different in length; the file was left as it was") }
    for (k, v) in set { hope.insert(k.clone(), v.iter().filter(|s| !s.trim().is_empty()).cloned().collect()); }
    // everything that was there has to be there still, not only what was changed
    for (k, v) in &hope { if v != now.get(k).unwrap_or(&vec![]) { bail!("this kind of file cannot hold '{k}' as it is; the file was left as it was") } }
    tmp.persist(&real).map_err(|e| anyhow!("cannot put the new file in place: {e}"))?; Ok(())
}

static LAST: Mutex<u64> = Mutex::new(0);
fn undos(cx: &Cx) -> Vec<String> { let mut l: Vec<_> = std::fs::read_dir(&cx.data).into_iter().flatten().flatten().filter_map(|e| e.file_name().to_str()?.strip_suffix(".json").filter(|n| n.starts_with("undo-")).map(String::from)).collect(); l.sort(); l }
/// keeps what was there before anything is touched; the last hundred stay
fn keep(cx: &Cx, name: &str, files: Vec<Value>) -> Result<String> {
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner()); let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_millis() as u64; *last = now.max(*last + 1);
    let n = format!("undo-{last}"); cx.write(&n, &json!({ "at": now / 1000, "name": name, "files": files }))?;
    let l = undos(cx); for o in l.iter().rev().skip(100) { let _ = std::fs::remove_file(cx.data.join(format!("{o}.json"))); } Ok(n)
}
fn list(v: &Value) -> Fields { v.as_object().into_iter().flatten().map(|(k, v)| (k.clone(), match v { Value::Array(l) => l.iter().filter_map(|x| x.as_str().map(Into::into)).collect(), Value::String(s) => vec![s.clone()], _ => vec![] })).collect() }
/// {name, files: [{path, set: {field: [values]}, cover: {remove} | {file} | {data} | {resize}}]} → {undo, done: [{path} | {path, error}]}
fn save(cx: &Cx, a: &Value) -> Result<Value> {
    let (mut before, mut jobs, mut out) = (vec![], vec![], vec![]);
    for f in a["files"].as_array().into_iter().flatten() {
        let r = (|| { let p = sound(text(f, "path"))?; let set = list(&f["set"]); let old = fields(&tief::open(&p)?); let c = &f["cover"]; let most = c["size"].as_u64().unwrap_or(1400).clamp(100, 5000) as u32;
            let art = if c.is_null() { Art::Keep } else if c["remove"] == true { Art::Gone } else if let Some(n) = c["resize"].as_u64() { Art::New(small(&cover(&p).ok_or_else(|| anyhow!("no cover to make smaller"))?, n.clamp(100, 5000) as u32)?) }
                else if let Some(d) = c["data"].as_str() { Art::New(small(&B64.decode(d)?, most)?) } else { let q = Path::new(text(c, "file")); if !q.is_absolute() { bail!("choose a picture") } Art::New(small(&std::fs::read(q)?, most)?) };
            let was: Fields = set.keys().map(|k| (k.clone(), old.get(k).cloned().unwrap_or_default())).collect();
            Ok((json!({ "path": p, "set": was, "cover": if matches!(art, Art::Keep) { Value::Null } else { cover(&p).map_or(json!({ "remove": true }), |d| json!({ "whole": B64.encode(d) })) } }), (p, set, art))) })();
        match r { Ok((b, j)) => { before.push(b); jobs.push(j); } Err(e) => out.push(json!({ "path": f["path"], "error": format!("{e:#}") })) }
    }
    if jobs.is_empty() { return Ok(json!({ "done": out })) }
    let u = keep(cx, text(a, "name"), before)?;
    for (p, set, art) in jobs { out.push(match change(&p, &set, art) { Ok(()) => json!({ "path": p }), Err(e) => json!({ "path": p, "error": format!("{e:#}") }) }); }
    Ok(json!({ "undo": u, "done": out }))
}
/// {files: [{path, to: new name without folder}], dry}: the ending stays, nothing is overwritten, files that Music looks after stay where they are
fn rename(cx: &Cx, a: &Value) -> Result<Value> {
    let mut taken = std::collections::HashSet::new(); let mut plan = vec![]; let mut out = vec![];
    for f in a["files"].as_array().into_iter().flatten() {
        let r = (|| { let p = sound(text(f, "path"))?; if p.components().any(|c| matches!(c.as_os_str().to_str(), Some("Media.localized" | "iTunes Media"))) { bail!("Music looks after this file and would lose it; its name follows the tags there") }
            let n: String = text(f, "to").chars().map(|c| if c.is_control() || matches!(c, '/' | ':' | '\\') { '-' } else { c }).collect(); let n = n.trim().trim_start_matches('.').to_string(); if n.is_empty() { bail!("the name would be empty") }
            let n: String = n.chars().take(120).collect(); let to = p.with_file_name(format!("{n}.{}", p.extension().unwrap().to_string_lossy()));
            // on a Mac disk a name that differs only in capitals is the same file
            let same = to.to_string_lossy().to_lowercase() == p.to_string_lossy().to_lowercase(); if (to.exists() && !same) || !taken.insert(to.to_string_lossy().to_lowercase()) { bail!("there is already a file named {}", to.file_name().unwrap().to_string_lossy()) } Ok((p, to)) })();
        match r { Ok((p, to)) => { out.push(json!({ "path": p, "to": to })); if p != to { plan.push((p, to)); } } Err(e) => out.push(json!({ "path": f["path"], "error": format!("{e:#}") })) }
    }
    if a["dry"] == true || plan.is_empty() { return Ok(json!({ "done": out })) }
    let u = keep(cx, "file names", plan.iter().map(|(p, t)| json!({ "path": t, "back": p })).collect())?;
    for (p, t) in plan { if let Err(e) = std::fs::rename(&p, &t) { for o in &mut out { if o["path"] == json!(p) { *o = json!({ "path": p, "error": e.to_string() }); } } } }
    Ok(json!({ "undo": u, "done": out }))
}
/// puts back what one change replaced; what does not work stays in the list to try again
fn undo(cx: &Cx, n: &str) -> Result<Value> {
    if !undos(cx).iter().any(|x| x == n) { bail!("this change is not kept any more") }
    let mut v = cx.read(n).ok_or_else(|| anyhow!("the old values cannot be read"))?; let (mut out, mut rest) = (vec![], vec![]);
    for f in v["files"].as_array().cloned().unwrap_or_default() {
        let p = PathBuf::from(text(&f, "path"));
        let r = if let Some(b) = f["back"].as_str() { if Path::new(b).exists() && b.to_lowercase() != text(&f, "path").to_lowercase() { Err(anyhow!("the old name is taken now")) } else if !p.exists() && Path::new(b).exists() { Ok(()) } else { std::fs::rename(&p, b).map_err(Into::into) } }
            else { let c = &f["cover"]; (|| { let art = if c.is_null() { Art::Keep } else if let Some(d) = c["whole"].as_str() { Art::New(B64.decode(d)?) } else { Art::Gone }; change(&sound(text(&f, "path"))?, &list(&f["set"]), art) })() };
        out.push(match r { Ok(()) => json!({ "path": p }), Err(e) => { rest.push(f.clone()); json!({ "path": p, "error": format!("{e:#}") }) } });
    }
    if rest.is_empty() { std::fs::remove_file(cx.data.join(format!("{n}.json")))?; } else { v["files"] = json!(rest); cx.write(n, &v)?; }
    Ok(json!({ "done": out }))
}
