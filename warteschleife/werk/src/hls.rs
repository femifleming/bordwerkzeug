//! Radio stations that come in pieces (hls), joined into one plain aac or mp3 stream: WebKit plays hls by itself, but then
//! nothing else can listen into it, and the pictures and the recorder have to.
use axum::body::Bytes;
use grund::*;
use reqwest::Url;
use std::time::Duration;

struct List { first: u64, wait: f64, parts: Vec<Url>, end: bool }

async fn get(cx: &Cx, u: &Url) -> Result<Bytes> {
    if !public_url(u) { bail!("not a public address") }
    let r = cx.http.get(u.clone()).timeout(Duration::from_secs(20)).send().await?.error_for_status()?;
    if r.content_length().unwrap_or(0) > 32 << 20 { bail!("too large") }
    Ok(r.bytes().await?)
}
fn value<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let at = line.match_indices(key).find(|(i, _)| line[..*i].ends_with([',', ':']) && line[i + key.len()..].starts_with('='))?.0;
    let v = &line[at + key.len() + 1..];
    match v.strip_prefix('"') { Some(q) => q.split('"').next(), None => v.split(',').next() }
}
/// the list of a master list to take: sound alone if there is one, else the smallest
fn pick(text: &str, base: &Url) -> Option<Url> {
    if let Some(u) = text.lines().filter(|l| l.starts_with("#EXT-X-MEDIA:") && value(l, "TYPE") == Some("AUDIO")).find_map(|l| value(l, "URI")) { return base.join(u).ok() }
    let mut best: Option<((bool, i64), &str)> = None; let mut at = None;
    for l in text.lines().map(str::trim) {
        if l.starts_with("#EXT-X-STREAM-INF:") {
            let film = value(l, "RESOLUTION").is_some() || value(l, "CODECS").is_some_and(|c| c.contains("avc") || c.contains("hvc"));
            let rate: i64 = value(l, "BANDWIDTH").and_then(|b| b.parse().ok()).unwrap_or(0);
            at = Some((film, if film { rate } else { -rate }));
        } else if !l.is_empty() && !l.starts_with('#') { if let Some(k) = at.take() { if best.is_none_or(|b| k < b.0) { best = Some((k, l)) } } }
    }
    base.join(best?.1).ok()
}
fn list(text: &str, base: &Url) -> Result<List> {
    if !text.trim_start().starts_with("#EXTM3U") { bail!("not a list") }
    let mut l = List { first: 0, wait: 6.0, parts: vec![], end: false };
    for x in text.lines().map(str::trim) {
        if let Some(v) = x.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") { l.first = v.trim().parse()? }
        else if let Some(v) = x.strip_prefix("#EXT-X-TARGETDURATION:") { l.wait = v.trim().parse()? }
        else if x.starts_with("#EXT-X-MAP") || (x.starts_with("#EXT-X-KEY") && value(x, "METHOD") != Some("NONE")) { bail!("a kind of hls that is not read here") }
        else if x.starts_with("#EXT-X-ENDLIST") { l.end = true }
        else if !x.is_empty() && !x.starts_with('#') { l.parts.push(base.join(x)?) }
    }
    Ok(l)
}
/// the bare sound of one piece: out of a transport stream, or without the id3 tag in front
fn sound(b: &[u8]) -> Vec<u8> {
    if b.len() < 376 || b[0] != 0x47 || b[188] != 0x47 {
        let skip = if b.len() > 10 && b.starts_with(b"ID3") { 10 + b[6..10].iter().fold(0usize, |n, x| n << 7 | (*x & 127) as usize) } else { 0 };
        return b.get(skip..).unwrap_or(&[]).to_vec();
    }
    let (mut out, mut pid) = (vec![], None);
    for p in b.chunks_exact(188).filter(|p| p[0] == 0x47 && p[3] & 0x10 != 0) {
        let id = (p[1] as u16 & 31) << 8 | p[2] as u16;
        let Some(d) = p.get(if p[3] & 0x20 != 0 { 5 + p[4] as usize } else { 4 }..) else { continue };
        if p[1] & 0x40 != 0 && d.len() > 9 && d.starts_with(&[0, 0, 1]) && d[3] & 0xe0 == 0xc0 && pid.is_none_or(|x| x == id) { pid = Some(id); out.extend_from_slice(d.get(9 + d[8] as usize..).unwrap_or(&[])); }
        else if pid == Some(id) && p[1] & 0x40 == 0 { out.extend_from_slice(d); }
    }
    out
}

pub struct Radio { cx: Ctx, at: Url, next: u64, first: Option<Vec<u8>>, misses: u32 }
impl Radio {
    /// the station with its first piece, and what kind of sound it is
    pub async fn open(cx: Ctx, mut at: Url) -> Result<(Radio, &'static str)> {
        let mut text = String::from_utf8_lossy(&get(&cx, &at).await?).into_owned();
        if text.contains("#EXT-X-STREAM-INF") { at = pick(&text, &at).ok_or_else(|| anyhow!("an empty list"))?; text = String::from_utf8_lossy(&get(&cx, &at).await?).into_owned(); }
        let l = list(&text, &at)?; let from = if l.end { 0 } else { l.parts.len().saturating_sub(3) };
        let a = sound(&get(&cx, l.parts.get(from).ok_or_else(|| anyhow!("an empty list"))?).await?);
        let kind = match a[..] { [0xff, b, ..] if b & 0xf6 == 0xf0 => "audio/aac", [0xff, b, ..] if b & 0xe0 == 0xe0 => "audio/mpeg", _ => bail!("a kind of sound that is not read here") };
        Ok((Radio { cx, at, next: l.first + from as u64 + 1, first: Some(a), misses: 0 }, kind))
    }
    /// the next piece, when it is there; None once the station has ended or stays away
    pub async fn piece(mut self) -> Option<(Result<Bytes, std::io::Error>, Radio)> {
        if let Some(a) = self.first.take() { return Some((Ok(a.into()), self)) }
        while self.misses < 8 {
            let l = match get(&self.cx, &self.at).await { Ok(t) => list(&String::from_utf8_lossy(&t), &self.at).ok()?, Err(_) => { self.misses += 1; tokio::time::sleep(Duration::from_secs(2)).await; continue } };
            // a station that began to count again, or a listener who fell behind, goes on with what there is
            if self.next < l.first || self.next > l.first + l.parts.len() as u64 { self.next = l.first + l.parts.len().saturating_sub(2) as u64; }
            if let Some(u) = l.parts.get((self.next - l.first) as usize) {
                self.next += 1;
                match get(&self.cx, u).await.map(|b| sound(&b)) { Ok(a) if !a.is_empty() => { self.misses = 0; return Some((Ok(a.into()), self)) } _ => self.misses += 1 }
            } else if l.end { return None } else { tokio::time::sleep(Duration::from_secs_f64((l.wait / 2.0).clamp(1.0, 6.0))).await }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lists() {
        let b = Url::parse("https://a.example/x/m.m3u8").unwrap();
        let m = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS=\"avc1,mp4a\",RESOLUTION=2x2\nv.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=48000,CODECS=\"mp4a.40.5\"\nlow.m3u8\n#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1,BANDWIDTH=128000\nhigh.m3u8\n";
        assert_eq!(pick(m, &b).unwrap().as_str(), "https://a.example/x/high.m3u8");
        let l = list("#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXT-X-MEDIA-SEQUENCE:7\n#EXTINF:10,\n1.ts\n#EXTINF:10,\n/2.ts\n", &b).unwrap();
        assert_eq!((l.first, l.wait, l.end, l.parts[1].as_str()), (7, 10.0, false, "https://a.example/2.ts"));
        assert!(list("#EXTM3U\n#EXT-X-MAP:URI=\"i.mp4\"\n1.m4s", &b).is_err()); assert!(list("<html>", &b).is_err());
    }
    #[test]
    fn pieces() {
        let pack = |start: bool, pid: u8, d: &[u8]| { let mut p = vec![0x47, if start { 0x40 } else { 0 }, pid, 0x30, (183 - d.len()) as u8]; p.resize(188 - d.len(), 0xff); p.extend(d); p };
        let mut t = pack(true, 0, &[0, 1, 2]); t.extend(pack(true, 5, &[0, 0, 1, 0xe0, 0, 0, 0x80, 0, 0, 77, 77])); t.extend(pack(true, 6, &[0, 0, 1, 0xc0, 0, 0, 0x80, 0x80, 2, 9, 9, 0xff, 0xf1])); t.extend(pack(false, 6, &[3, 4])); t.extend(pack(false, 5, &[77]));
        assert_eq!(sound(&t), [0xff, 0xf1, 3, 4]);
        assert_eq!(sound(b"ID3\x04\0\0\0\0\0\x02..\xff\xf1"), [0xff, 0xf1]); assert!(sound(b"").is_empty());
    }
}
