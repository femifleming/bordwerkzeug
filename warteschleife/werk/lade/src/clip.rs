//! The music video of a song: found with yt-dlp, the picture only, streamed from where it is.
use crate::*;

fn words(s: &str) -> Vec<String> { s.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty()).map(String::from).collect() }
/// how likely this result is the video of the song; None: not it
pub(crate) fn score(artist: &str, title: &str, secs: f64, name: &str, channel: &str, length: f64) -> Option<i32> {
    let (n, c) = (words(name), words(channel));
    // what stands in brackets (mixes, years) need not be in the video's name
    let bare: String = title.split(['(', '[']).next().unwrap_or(title).to_string();
    let t = words(&bare);
    if t.is_empty() || !t.iter().all(|w| n.contains(w)) { return None }
    let a = words(artist.split([',', '&', ';']).next().unwrap_or(artist));
    let joined = c.concat();
    if a.is_empty() || !(a.iter().all(|w| n.contains(w)) || joined.contains(&a.concat())) { return None }
    let wanted = words(title);
    if ["lyrics", "lyric", "karaoke", "cover", "reaction", "tutorial", "live", "visualizer", "visualiser", "audio", "remix", "hour", "slowed", "nightcore", "trailer", "making", "rehearsal", "rehearsals", "behind", "documentary"].iter().any(|b| n.iter().any(|w| w == b) && !wanted.iter().any(|w| w == b)) { return None }
    if length < 45.0 || (secs > 0.0 && (length < secs * 0.6 || length > secs * 1.8 + 60.0)) { return None }
    let mut s = 10;
    if n.iter().any(|w| w == "official") { s += 5 }
    if n.iter().any(|w| w == "video") { s += 3 }
    if joined.contains(&a.concat()) { s += 4 }
    if secs > 0.0 { s -= ((length - secs).abs() / 10.0) as i32 }
    Some(s)
}
/// {artist, title, secs} -> {url, same: its length is the song's, so it can run in step} or {none: true}
pub async fn find(cx: Ctx, a: Value) -> Result<Value> {
    let (artist, title, secs) = (text(&a, "artist"), text(&a, "title"), a["secs"].as_f64().unwrap_or(0.0));
    let o = run("yt-dlp", ["--flat-playlist", "--dump-json", "--", &format!("ytsearch10:{artist} {title} official video")]).await?;
    let best = String::from_utf8_lossy(&o).lines().filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| { let len = v["duration"].as_f64()?; let s = score(artist, title, secs, text(&v, "title"), text(&v, "channel"), len)?; Some((s, text(&v, "id").to_string(), len)) })
        .max_by_key(|x| x.0);
    let Some((_, id, len)) = best else { return Ok(json!({ "none": true })) };
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') { bail!("odd answer") }
    let same = secs > 0.0 && (len - secs).abs() <= 4.0;
    // fetched whole by an older version
    let kept = cx.data.join("clips").join(format!("{id}.mp4"));
    if kept.exists() { return Ok(json!({ "url": media_url(&kept), "same": same })) }
    // the address of the stream: a whole file is sent so slowly that the song would be over first
    let o = run("yt-dlp", ["--no-playlist", "-g", "-f", "bv[protocol^=m3u8][vcodec^=avc1][height<=720]/b[ext=mp4][height<=720]", "--", &format!("https://www.youtube.com/watch?v={id}")]).await?;
    let url = String::from_utf8_lossy(&o).lines().find(|l| l.starts_with("https://")).map(String::from);
    let Some(url) = url else { bail!("the video could not be fetched") };
    Ok(json!({ "url": url, "same": same }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn picks_the_video() {
        let s = |n: &str, c: &str, l: f64| score("Daft Punk", "Around the World (Radio Edit)", 240.0, n, c, l);
        assert!(s("Daft Punk - Around The World (Official Music Video)", "Daft Punk", 241.0) > s("Daft Punk - Around The World", "someone", 241.0));
        for bad in [s("Daft Punk - Around The World (Lyrics)", "x", 240.0), s("Around The World", "someone", 240.0), s("Daft Punk - One More Time", "Daft Punk", 240.0), s("Daft Punk Around the World 1 hour", "x", 3600.0)] { assert_eq!(bad, None) }
    }
}
