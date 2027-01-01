//! MusicBrainz, the Cover Art Archive and AcoustID: what is an album, which file is which track of it. Only words of the tags
//! (or a fingerprint) go out, never a file name.
use crate::*;

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    let mb = |u: String| { let cx = cx.clone(); async move { for wait in [0, 3, 6] { if wait > 0 { tokio::time::sleep(std::time::Duration::from_secs(wait)).await; }
        let (c, t) = cx.web(&format!("https://musicbrainz.org/ws/2/{u}&fmt=json"), None, &[]).await?; if c == 200 { return Ok(serde_json::from_str::<Value>(&t)?) } if c != 503 { bail!("musicbrainz does not answer ({c})") } } bail!("musicbrainz is busy: try again in a minute") } };
    match name {
        "tags.find" => {
            let mut q = format!("release:({})", words(text(&a, "album"))); if !text(&a, "artist").is_empty() { q += &format!(" AND artist:({})", words(text(&a, "artist"))); }
            let v = mb(format!("release?limit=12&query={}", enc(&q))).await?; let n = a["tracks"].as_u64().unwrap_or(0);
            let mut l: Vec<Value> = v["releases"].as_array().into_iter().flatten().map(|r| { let t = r["track-count"].as_u64().unwrap_or(0); let far = if n == 0 { 0 } else { (t.abs_diff(n) * 4).min(40) };
                json!({ "id": r["id"], "title": r["title"], "artist": credit(&r["artist-credit"]), "date": r["date"], "country": r["country"], "tracks": t, "label": r["label-info"][0]["label"]["name"], "catalog": r["label-info"][0]["catalog-number"], "format": r["media"][0]["format"], "score": r["score"].as_u64().unwrap_or(0).saturating_sub(far) }) }).collect();
            l.sort_by_key(|r| std::cmp::Reverse(r["score"].as_u64())); Ok(l.into())
        }
        "tags.release" => { let i = text(&a, "id"); if !uuid(i) { bail!("not a musicbrainz id") }
            let v = release(&mb(format!("release/{i}?inc=recordings+artist-credits+labels+release-groups+isrcs+genres")).await?); let pairs = pair(a["files"].as_array().map_or(&[], |x| x), v["list"].as_array().map_or(&[], |x| x)); let mut v = v; v["pairs"] = pairs; Ok(v) }
        "tags.recording" => { let v = mb(format!("recording?limit=10&query={}", enc(&format!("recording:({}) AND artist:({})", words(text(&a, "title")), words(text(&a, "artist")))))).await?;
            Ok(v["recordings"].as_array().into_iter().flatten().map(|r| json!({ "id": r["id"], "title": r["title"], "artist": credit(&r["artist-credit"]), "score": r["score"], "ms": r["length"], "release": r["releases"][0]["id"], "album": r["releases"][0]["title"], "date": r["releases"][0]["date"] })).collect()) }
        "tags.fingerprint" => { let p = sound(text(&a, "path"))?; let key = text(&a, "key").to_string(); if key.is_empty() { bail!("acoustid needs a key of your own (free, acoustid.org/new-application): put it in the settings of this page") }
            let o = heavy(move || ["fpcalc", "/opt/homebrew/bin/fpcalc", "/usr/local/bin/fpcalc"].iter().find_map(|f| std::process::Command::new(f).arg("-json").arg(&p).output().ok()).ok_or_else(|| anyhow!("fpcalc is missing: brew install chromaprint"))).await?;
            let f: Value = serde_json::from_slice(&o.stdout).map_err(|_| anyhow!("fpcalc cannot read this file"))?;
            let (c, t) = cx.web(&format!("https://api.acoustid.org/v2/lookup?client={}&meta=recordings+releases&duration={}&fingerprint={}", enc(&key), f["duration"].as_f64().unwrap_or(0.0) as u64, enc(text(&f, "fingerprint"))), None, &[]).await?;
            let v: Value = serde_json::from_str(&t).unwrap_or_default(); if v["status"] != "ok" { bail!("acoustid: {}", v["error"]["message"].as_str().map_or(format!("no answer ({c})"), Into::into)) }
            Ok(v["results"].as_array().into_iter().flatten().flat_map(|r| r["recordings"].as_array().into_iter().flatten().map(move |x| json!({ "id": x["id"], "title": x["title"], "artist": x["artists"][0]["name"], "score": (r["score"].as_f64().unwrap_or(0.0) * 100.0).round(), "release": x["releases"][0]["id"], "album": x["releases"][0]["title"] }))).filter(|x| x["title"].is_string()).collect()) }
        _ => bail!("unknown: {name}"),
    }
}
/// a picture of the Cover Art Archive
pub async fn cover(cx: &Cx, u: &str) -> Result<Vec<u8>> {
    if !u.starts_with("https://coverartarchive.org/release") { bail!("covers come from the cover art archive only") }
    let r = cx.http.get(u).timeout(std::time::Duration::from_secs(40)).send().await.map_err(|_| anyhow!("the cover art archive does not answer"))?; if !r.status().is_success() { bail!("no cover in the archive for this one") }
    if r.content_length().unwrap_or(0) > 20_000_000 { bail!("this cover is too large") } Ok(r.bytes().await?.to_vec())
}
fn uuid(s: &str) -> bool { s.len() == 36 && s.chars().all(|c| c.is_ascii_hexdigit() || c == '-') }
fn enc(s: &str) -> String { s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect() }
/// only words: signs mean something in a search
fn words(s: &str) -> String { let w: String = s.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect::<String>().to_lowercase(); let w = w.split_whitespace().collect::<Vec<_>>().join(" "); if w.is_empty() { "unknown".into() } else { w } }
fn credit(v: &Value) -> String { v.as_array().into_iter().flatten().map(|c| format!("{}{}", c["name"].as_str().unwrap_or(""), c["joinphrase"].as_str().unwrap_or(""))).collect() }
/// a release in the fields of the tag table
fn release(v: &Value) -> Value {
    let who = credit(&v["artist-credit"]); let l = &v["label-info"][0]; let s = |x: &Value| x.as_str().unwrap_or("").to_string(); let discs = v["media"].as_array().map_or(0, Vec::len);
    let genre: Vec<_> = { let mut g: Vec<_> = v["release-group"]["genres"].as_array().into_iter().flatten().chain(v["genres"].as_array().into_iter().flatten()).collect(); g.sort_by_key(|g| std::cmp::Reverse(g["count"].as_i64())); g.first().map(|g| s(&g["name"])).into_iter().collect() };
    let list: Vec<Value> = v["media"].as_array().into_iter().flatten().flat_map(|m| m["tracks"].as_array().into_iter().flatten().map(move |t| (m, t))).map(|(m, t)| {
        let a = credit(&t["artist-credit"]); let r = &t["recording"];
        json!({ "ms": t["length"], "f": { "title": s(&t["title"]), "artist": if a.is_empty() { who.clone() } else { a }, "album": s(&v["title"]), "albumartist": who, "date": s(&v["date"]), "track": t["position"].to_string(), "tracks": m["track-count"].to_string(), "disc": m["position"].to_string(), "discs": discs.to_string(),
            "label": s(&l["label"]["name"]), "catalog": s(&l["catalog-number"]), "barcode": s(&v["barcode"]), "country": s(&v["country"]), "released": s(&v["release-group"]["first-release-date"]), "genre": genre.first().cloned().unwrap_or_default(), "isrc": s(&r["isrcs"][0]),
            "mbrecording": s(&r["id"]), "mbrelease": s(&v["id"]), "mbgroup": s(&v["release-group"]["id"]), "mbartist": s(&t["artist-credit"][0]["artist"]["id"]), "mbalbumartist": s(&v["artist-credit"][0]["artist"]["id"]) } })
    }).collect();
    json!({ "id": v["id"], "title": v["title"], "artist": who, "date": v["date"], "cover": v["cover-art-archive"]["front"] == true, "list": list })
}
/// 0..1: words in common (Dice over pairs of letters)
pub fn alike(a: &str, b: &str) -> f64 {
    let g = |s: &str| { let c: Vec<char> = words(s).chars().collect(); c.windows(2).map(|w| (w[0], w[1])).collect::<Vec<_>>() }; let (x, mut y) = (g(a), g(b)); if x.is_empty() || y.is_empty() { return (words(a) == words(b)) as u8 as f64 }
    let n = x.len() + y.len(); let same = x.iter().filter(|p| y.iter().position(|q| q == *p).map(|i| y.swap_remove(i)).is_some()).count(); 2.0 * same as f64 / n as f64
}
/// files {title, track, disc, ms} against the tracks of a release: [file, track, score 0..100], the surest first, each used once
pub fn pair(files: &[Value], list: &[Value]) -> Value {
    let num = |v: &Value| v.as_u64().or_else(|| v.as_str().and_then(|s| s.split('/').next()?.trim().parse().ok())).unwrap_or(0);
    let mut all: Vec<(u32, usize, usize)> = files.iter().enumerate().flat_map(|(i, f)| list.iter().enumerate().map(move |(j, t)| {
        let (mut s, mut of) = (alike(text(f, "title"), text(&t["f"], "title")) * 60.0, 60.0);
        if let (Some(a), Some(b)) = (f["ms"].as_f64().filter(|x| *x > 0.0), t["ms"].as_f64()) { s += (1.0 - (a - b).abs() / 15000.0).max(0.0) * 25.0; of += 25.0; }
        if num(&f["track"]) > 0 { of += 15.0; if num(&f["track"]) == num(&t["f"]["track"]) && (num(&f["disc"]) == 0 || num(&f["disc"]) == num(&t["f"]["disc"])) { s += 15.0; } }
        ((s / of * 100.0).round() as u32, i, j) })).collect();
    all.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2))); let (mut f, mut t, mut out) = (std::collections::HashSet::new(), std::collections::HashSet::new(), vec![]);
    for (s, i, j) in all { if s >= 30 && !f.contains(&i) && !t.contains(&j) { f.insert(i); t.insert(j); out.push(json!([i, j, s])); } } out.into()
}
