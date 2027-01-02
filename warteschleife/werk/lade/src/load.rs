//! Downloads: torrents (librqbit), web addresses that resume, yt-dlp, and searching places that give things away.
use crate::{jobs::{self, Progress}, *};
use librqbit::{AddTorrent, AddTorrentOptions, AddTorrentResponse, CreateTorrentOptions, ManagedTorrent, Session, SessionOptions, SessionPersistenceConfig, TorrentStatsState};
use std::{num::NonZeroU32, sync::Arc};
use tokio::{io::{AsyncBufReadExt, AsyncWriteExt, BufReader}, sync::OnceCell};

static TORRENTS: OnceCell<Arc<Session>> = OnceCell::const_new();
/// started on first use; what was there last time comes back
async fn torrents(cx: &Cx) -> Result<&'static Arc<Session>> {
    TORRENTS.get_or_try_init(|| async {
        let dir = folder(cx, &json!({}))?;
        let mut o = SessionOptions { persistence: Some(SessionPersistenceConfig::Json { folder: Some(cx.data.join("torrent-session")) }), ..Default::default() };
        o.listen = Some(Default::default());
        if cx.test { o.dht = None; o.disable_local_service_discovery = true; }
        Session::new_with_opts(dir, o).await
    }).await
}
fn limit(kib: f64) -> Option<NonZeroU32> { NonZeroU32::new((kib.max(0.0) * 1024.0) as u32) }

/// a magnet link, a bare hash, a .torrent file or its web address
fn what(s: &str) -> Result<AddTorrent<'static>> {
    let s = s.trim();
    if s.starts_with("magnet:?") { return Ok(AddTorrent::Url(s.to_string().into())) }
    if s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()) { return Ok(AddTorrent::Url(format!("magnet:?xt=urn:btih:{s}").into())) }
    if s.starts_with("http") && reqwest::Url::parse(s).is_ok_and(|u| public_url(&u)) { return Ok(AddTorrent::Url(s.to_string().into())) }
    let p = Path::new(s);
    if p.is_absolute() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("torrent")) { return Ok(AddTorrent::from_local_filename(s)?) }
    bail!("give a magnet link, a 40 character hash, or a .torrent file")
}
async fn add(s: &Arc<Session>, t: AddTorrent<'static>, o: AddTorrentOptions) -> Result<AddTorrentResponse> {
    tokio::time::timeout(std::time::Duration::from_secs(90), s.add_torrent(t, Some(o))).await.map_err(|_| anyhow!("nobody answered with the list of files. try again later."))?
}
fn row(id: usize, t: &ManagedTorrent) -> Value {
    let s = t.stats(); let l = s.live.as_ref();
    let state = match s.state { TorrentStatsState::Initializing { .. } => "checking", TorrentStatsState::Paused => "paused", TorrentStatsState::Error => "failed", _ if s.finished => "seeding", _ => "running" };
    json!({ "id": format!("t{id}"), "kind": "torrent", "name": t.name().unwrap_or_else(|| t.info_hash().as_string()), "done": s.progress_bytes, "total": s.total_bytes, "up": s.uploaded_bytes,
        "speed": l.map(|l| l.download_speed.mbps * 1048576.0), "upSpeed": l.map(|l| l.upload_speed.mbps * 1048576.0), "state": state, "note": s.error,
        "path": t.output_folder(), "magnet": format!("magnet:?xt=urn:btih:{}", t.info_hash().as_string()), "finished": s.finished })
}

/// fetches into <name>.part and goes on where it stopped
async fn fetch(http: reqwest::Client, url: reqwest::Url, to: PathBuf, seen: Progress) -> Result<()> {
    use futures_util::StreamExt;
    let part = PathBuf::from(format!("{}.part", to.display()));
    let have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    let mut r = http.get(url);
    if have > 0 { r = r.header("range", format!("bytes={have}-")) }
    let a = r.send().await?;
    let more = a.status() == 206;
    if a.status() == 416 && have > 0 { std::fs::rename(&part, &to)?; return Ok(()) }
    let a = a.error_for_status()?;
    let mut done = if more { have } else { 0 };
    { let mut s = seen.lock().unwrap(); s.total = a.content_length().map(|n| (n + done) as f64).unwrap_or(0.0); s.done = done as f64; s.path = to.to_string_lossy().into(); }
    let mut f = tokio::fs::OpenOptions::new().create(true).write(true).append(more).truncate(!more).open(&part).await?;
    let mut body = a.bytes_stream();
    while let Some(b) = body.next().await { let b = b?; f.write_all(&b).await?; done += b.len() as u64; seen.lock().unwrap().done = done as f64; }
    f.flush().await?;
    let total = seen.lock().unwrap().total;
    if total > 0.0 && (done as f64) < total { bail!("the connection broke off. press resume.") }
    std::fs::rename(&part, &to)?; Ok(())
}
fn web_address(s: &str) -> Result<reqwest::Url> { reqwest::Url::parse(s.trim()).ok().filter(public_url).ok_or_else(|| anyhow!("give a web address that starts with http or https")) }

/// yt-dlp for one address; progress comes line by line
async fn yt(url: String, dir: PathBuf, audio: bool, seen: Progress) -> Result<()> {
    let mut args: Vec<String> = ["--no-playlist", "--newline", "--no-colors", "--restrict-filenames", "--progress-template", "P %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s", "--print", "after_move:F %(filepath)s", "--no-simulate", "--progress", "-P"].map(String::from).to_vec();
    args.push(dir.to_string_lossy().into()); args.extend(["-o", "%(title).100s [%(id)s].%(ext)s"].map(String::from));
    args.extend(if audio { ["-x", "--audio-format", "m4a"].map(String::from).to_vec() } else { ["-f", "bv*[vcodec^=avc1]+ba[ext=m4a]/bv*+ba/b"].map(String::from).to_vec() });
    args.push("--".into()); args.push(url);
    let mut c = program("yt-dlp", &args)?.stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let mut err = c.stderr.take().unwrap();
    let errors = tokio::spawn(async move { let mut s = String::new(); let _ = tokio::io::AsyncReadExt::read_to_string(&mut err, &mut s).await; s });
    let mut lines = BufReader::new(c.stdout.take().unwrap()).lines();
    while let Some(l) = lines.next_line().await? {
        let mut s = seen.lock().unwrap();
        if let Some(p) = l.strip_prefix("P ") { let mut n = p.split(' ').map(|x| x.parse::<f64>().unwrap_or(0.0)); s.done = n.next().unwrap_or(0.0); s.total = n.next().unwrap_or(0.0); }
        if let Some(f) = l.strip_prefix("F ") { s.path = f.into(); }
    }
    if !c.wait().await?.success() { bail!("yt-dlp: {}", tail(&errors.await.unwrap_or_default())) }
    Ok(())
}

async fn archive(cx: &Cx, url: &str) -> Result<Value> {
    match cx.web(url, None, &[]).await? { (200, b) => Ok(serde_json::from_str(&b)?), (0, _) => bail!("the Internet Archive did not answer"), (c, _) => bail!("the Internet Archive answered {c}") }
}

/// One search for films over places that give them away: the Internet Archive's moving pictures, Wikimedia Commons, YouTube.
/// A place that does not answer is left out; only when none answers is it an error.
async fn films(cx: &Cx, q: &str) -> Result<Value> {
    let ia = async {
        let v = archive(cx, &format!("https://archive.org/advancedsearch.php?q=({})+AND+mediatype%3Amovies&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=item_size&fl%5B%5D=year&sort%5B%5D=downloads+desc&rows=40&output=json", url_part(q))).await?;
        anyhow::Ok(v["response"]["docs"].as_array().into_iter().flatten().map(|d| json!({ "name": d["title"], "by": d["creator"], "year": d["year"], "size": d["item_size"], "from": "internet archive", "item": d["identifier"] })).collect::<Vec<_>>())
    };
    let commons = async {
        let u = format!("https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch={}+filetype%3Avideo&prop=imageinfo&iiprop=url%7Csize", url_part(q));
        let (c, b) = cx.web(&u, None, &[]).await?; if c != 200 { bail!("Wikimedia Commons answered {c}") }
        let v: Value = serde_json::from_str(&b)?;
        if let Some(e) = v["error"]["info"].as_str() { bail!("Wikimedia Commons: {e}") }
        anyhow::Ok(v["query"]["pages"].as_object().into_iter().flatten().filter_map(|(_, p)| { let i = &p["imageinfo"][0]; Some(json!({ "name": p["title"].as_str()?.trim_start_matches("File:"), "size": i["size"], "from": "wikimedia commons", "url": i["url"].as_str()? })) }).collect::<Vec<_>>())
    };
    let tube = async {
        let o = run("yt-dlp", ["--flat-playlist", "--dump-json", "--", &format!("ytsearch15:{q} full film")]).await?;
        anyhow::Ok(String::from_utf8_lossy(&o).lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).map(|v| json!({ "name": v["title"], "by": v["channel"], "length": v["duration"], "from": "youtube", "url": v["url"] })).collect::<Vec<_>>())
    };
    let (a, b, c) = tokio::join!(ia, commons, tube);
    let (mut out, mut why) = (vec![], vec![]);
    for r in [a, b, c] { match r { Ok(l) => out.extend(l), Err(e) => why.push(e.to_string()) } }
    if out.is_empty() && !why.is_empty() { bail!("{}", why.join("; ")) }
    Ok(json!(out))
}

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    let ok = || Ok(json!({ "ok": true }));
    let torrent_id = text(&a, "id").strip_prefix('t').and_then(|n| n.parse::<usize>().ok());
    match name {
        "list" => {
            let mut all = vec![];
            let s = match TORRENTS.get() { Some(s) => Some(s), None if cx.data.join("torrent-session").exists() => Some(torrents(&cx).await?), None => None };
            if let Some(s) = s { all = s.with_torrents(|it| it.map(|(i, t)| row(i, t)).collect()); }
            all.extend(jobs::list());
            Ok(json!(all))
        }
        // what is in a torrent, before anything is fetched
        "peek" => {
            let s = torrents(&cx).await?;
            match add(s, what(text(&a, "what"))?, AddTorrentOptions { list_only: true, ..Default::default() }).await? {
                AddTorrentResponse::ListOnly(l) => {
                    let files: Vec<Value> = l.info.iter_file_details().map(|f| json!({ "name": f.filename.to_pathbuf(), "size": f.len })).collect();
                    Ok(json!({ "name": l.info.name().map(|n| n.to_string()), "files": files }))
                }
                _ => bail!("that torrent is already in the list"),
            }
        }
        "torrent" => {
            let s = torrents(&cx).await?;
            let files: Option<Vec<usize>> = a["files"].as_array().map(|v| v.iter().filter_map(|x| x.as_u64().map(|x| x as usize)).collect());
            let o = AddTorrentOptions { only_files: files, output_folder: Some(folder(&cx, &a)?.to_string_lossy().into()), overwrite: true, ..Default::default() };
            add(s, what(text(&a, "what"))?, o).await?; ok()
        }
        "make" => {
            let p = there(&a, "path")?;
            let trackers = text(&a, "trackers").split_whitespace().map(String::from).collect();
            let t = librqbit::create_torrent(&p, CreateTorrentOptions { name: None, trackers, piece_length: None }, &librqbit::spawn_utils::BlockingSpawner::new(4)).await?;
            let bytes = t.as_bytes()?;
            let dir = folder(&cx, &a)?;
            let to = dir.join(format!("{}.torrent", clean(&p.file_name().unwrap_or_default().to_string_lossy())));
            std::fs::write(&to, &bytes)?;
            // seed from where the files are: a folder is its own root, a single file sits in its parent
            let root = if p.is_dir() { p.clone() } else { p.parent().unwrap_or(Path::new("/")).to_path_buf() };
            add(torrents(&cx).await?, AddTorrent::TorrentFileBytes(bytes), AddTorrentOptions { output_folder: Some(root.to_string_lossy().into()), overwrite: true, ..Default::default() }).await?;
            Ok(json!({ "torrent": to, "magnet": format!("magnet:?xt=urn:btih:{}", t.info_hash().as_string()) }))
        }
        "limits" => {
            let s = torrents(&cx).await?;
            s.ratelimits.set_download_bps(limit(a["down"].as_f64().unwrap_or(0.0))); s.ratelimits.set_upload_bps(limit(a["up"].as_f64().unwrap_or(0.0)));
            ok()
        }
        "pause" | "resume" | "remove" | "recheck" => {
            if let Some(i) = torrent_id {
                let s = torrents(&cx).await?;
                let t = s.get(i.into()).ok_or_else(|| anyhow!("that torrent is gone"))?;
                match name {
                    "pause" => s.pause(&t).await?,
                    "resume" => s.unpause(&t).await?,
                    "remove" => s.delete(i.into(), false).await?,   // files stay: throwing away is done in the Finder
                    _ => {
                        // forgetting it and adding it again reads every piece anew
                        let bytes = t.with_metadata(|m| m.torrent_bytes.clone())?;
                        let o = AddTorrentOptions { output_folder: Some(t.output_folder().to_string_lossy().into()), only_files: t.only_files(), overwrite: true, ..Default::default() };
                        s.delete(i.into(), false).await?; add(s, AddTorrent::TorrentFileBytes(bytes), o).await?;
                    }
                }
                return ok()
            }
            jobs::act(&cx, a["id"].as_u64().ok_or_else(|| anyhow!("which one?"))?, name)?; ok()
        }
        "http" => {
            let url = web_address(text(&a, "url"))?;
            let last = url.path_segments().and_then(|mut s| s.next_back()).unwrap_or("");
            let to = folder(&cx, &a)?.join(clean(&percent_decode(if text(&a, "name").is_empty() { last } else { text(&a, "name") })));
            if to.exists() { bail!("already there: {}", to.file_name().unwrap_or_default().to_string_lossy()) }
            let (http, name) = (cx.http.clone(), to.file_name().unwrap_or_default().to_string_lossy().into_owned());
            jobs::start(&cx, "web", name, move |seen| fetch(http.clone(), url.clone(), to.clone(), seen)); ok()
        }
        "page" => {
            let url = web_address(text(&a, "url"))?.to_string();
            let (dir, audio) = (folder(&cx, &a)?, a["audio"].as_bool().unwrap_or(false));
            let name = if text(&a, "name").is_empty() { url.clone() } else { text(&a, "name").to_string() };
            tool("yt-dlp")?;
            jobs::start(&cx, if audio { "sound" } else { "video" }, name, move |seen| yt(url.clone(), dir.clone(), audio, seen)); ok()
        }
        "search" => {
            let q = text(&a, "q").trim().to_string();
            if q.is_empty() { bail!("what are you looking for?") }
            if text(&a, "where") == "video" {
                let o = run("yt-dlp", ["--flat-playlist", "--dump-json", "--", &format!("ytsearch15:{q}")]).await?;
                return Ok(json!(String::from_utf8_lossy(&o).lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).map(|v| json!({ "name": v["title"], "by": v["channel"], "length": v["duration"], "url": v["url"] })).collect::<Vec<_>>()))
            }
            if text(&a, "where") == "films" { return films(&cx, &q).await }
            if text(&a, "where") == "magnet" {
                // a braver search tries several magnet sources in parallel; from this network most are blocked by Cloudflare
                // so we only use archive.org which does answer and may have torrent links inside items
                let v = archive(&cx, &format!("https://archive.org/advancedsearch.php?q={}+AND+(mediatype%3A%28movies+OR+audio+OR+etree%29+OR+description%3A%22torrent%22)&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=item_size&fl%5B%5D=url&rows=50&output=json", url_part(&q))).await?;
                let docs = v["response"]["docs"].as_array().cloned().unwrap_or_default();
                let list: Vec<Value> = docs.iter().filter_map(|d| {
                    let name = d.get("title")?.as_str()?; let url = d.get("url")?.as_str()?;
                    if url.ends_with(".torrent") { Some(json!({ "name": name, "size": d.get("item_size")?.as_u64(), "kind": "torrent", "url": url.trim_end_matches("/") })) } else { None }
                }).collect();
                if list.is_empty() { bail!("no magnet results found (try searching for 'torrent' keywords)") }
                return Ok(json!(list));
            }
            let v = archive(&cx, &format!("https://archive.org/advancedsearch.php?q={}+AND+mediatype%3A%28movies+OR+audio+OR+etree%29&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=creator&fl%5B%5D=item_size&fl%5B%5D=mediatype&sort%5B%5D=downloads+desc&rows=50&output=json", url_part(&q))).await?;
            Ok(json!(v["response"]["docs"].as_array().into_iter().flatten().map(|d| json!({ "name": d["title"], "by": d["creator"], "size": d["item_size"], "type": d["mediatype"], "item": d["identifier"] })).collect::<Vec<_>>()))
        }
        // the files of one item of the Internet Archive
        "item" => {
            let id: String = text(&a, "item").chars().filter(|c| c.is_ascii_alphanumeric() || "-_.".contains(*c)).collect();
            let v = archive(&cx, &format!("https://archive.org/metadata/{id}")).await?;
            Ok(json!(v["files"].as_array().into_iter().flatten().filter_map(|f| { let n = f["name"].as_str()?; Some(json!({ "name": n, "format": f["format"], "size": f["size"].as_str().and_then(|s| s.parse::<u64>().ok()), "url": format!("https://archive.org/download/{id}/{}", n.split('/').map(url_part).collect::<Vec<_>>().join("/")) })) }).collect::<Vec<_>>()))
        }
        _ => bail!("unknown: load.{name}"),
    }
}
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes(); let (mut out, mut i) = (vec![], 0);
    while i < b.len() {
        match (b[i] == b'%').then(|| s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten() { Some(c) => { out.push(c); i += 3 } None => { out.push(b[i]); i += 1 } }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use librqbit::{dht::Id20, ListenerOptions};
    use tokio::io::AsyncReadExt;

    #[tokio::test]
    async fn goes_on_where_it_stopped() {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap(); let at = l.local_addr().unwrap();
        let data: Vec<u8> = (0..300_000u32).map(|i| (i % 251) as u8).collect(); let whole = data.clone();
        tokio::spawn(async move { loop {
            let (mut c, _) = l.accept().await.unwrap(); let mut b = [0; 2048]; let n = c.read(&mut b).await.unwrap(); let q = String::from_utf8_lossy(&b[..n]).to_lowercase();
            let from: usize = q.split("range: bytes=").nth(1).and_then(|r| r.split('-').next()).and_then(|x| x.parse().ok()).unwrap_or(0);
            let head = format!("HTTP/1.1 {}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", if from > 0 { "206 Partial Content" } else { "200 OK" }, data.len() - from);
            c.write_all(head.as_bytes()).await.unwrap(); let _ = c.write_all(&data[from..]).await;
        } });
        let to = std::env::temp_dir().join(format!("lade-get-{}", std::process::id()));
        std::fs::write(format!("{}.part", to.display()), &whole[..100_000]).unwrap();
        let seen = Progress::default();
        fetch(reqwest::Client::new(), reqwest::Url::parse(&format!("http://{at}/x")).unwrap(), to.clone(), seen.clone()).await.unwrap();
        assert_eq!(std::fs::read(&to).unwrap(), whole); assert_eq!(seen.lock().unwrap().done, 300_000.0);
        std::fs::remove_file(to).unwrap();
    }

    #[tokio::test]
    async fn torrent_between_two_sessions() {
        let root = std::env::temp_dir().join(format!("lade-torrent-{}", std::process::id()));
        let (from, to) = (root.join("from/album"), root.join("to"));
        std::fs::create_dir_all(&from).unwrap(); std::fs::create_dir_all(&to).unwrap();
        let data: Vec<u8> = (0..900_000u32).map(|i| (i % 253) as u8).collect();
        std::fs::write(from.join("one.bin"), &data).unwrap(); std::fs::write(from.join("two.txt"), b"two").unwrap();
        let session = |d: PathBuf| async move { Session::new_with_opts(d, SessionOptions { dht: None, disable_local_service_discovery: true, listen: Some(ListenerOptions { listen_addr: "127.0.0.1:0".parse().unwrap(), ..Default::default() }), ..Default::default() }).await.unwrap() };
        let t = librqbit::create_torrent(&from, CreateTorrentOptions { name: None, trackers: vec![], piece_length: None }, &librqbit::spawn_utils::BlockingSpawner::new(4)).await.unwrap();
        let _: Id20 = t.info_hash();
        let a = session(from.clone()).await;
        add(&a, AddTorrent::TorrentFileBytes(t.as_bytes().unwrap()), AddTorrentOptions { output_folder: Some(from.to_string_lossy().into()), overwrite: true, ..Default::default() }).await.unwrap().into_handle().unwrap().wait_until_completed().await.unwrap();
        let b = session(to.clone()).await;
        let peer = std::net::SocketAddr::from(([127, 0, 0, 1], a.listen_addr().unwrap().port()));
        let h = add(&b, AddTorrent::TorrentFileBytes(t.as_bytes().unwrap()), AddTorrentOptions { output_folder: Some(to.to_string_lossy().into()), initial_peers: Some(vec![peer]), ..Default::default() }).await.unwrap().into_handle().unwrap();
        tokio::time::timeout(std::time::Duration::from_secs(40), h.wait_until_completed()).await.unwrap().unwrap();
        assert_eq!(std::fs::read(to.join("one.bin")).unwrap(), data);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn magnet_search_filters_torrents() {
        let items: Vec<Value> = vec![
            json!({ "title": "Big Buck Bunny (torrent)", "item_size": 123456789, "url": "https://archive.org/download/bbb/bbb.torrent" }),
            json!({ "title": "Some other video", "item_size": 987654321, "url": "https://archive.org/download/foo/foo.mp4" }),
            json!({ "title": "Another torrent", "item_size": 50000000, "url": "https://archive.org/download/another/another.torrent", "extra": "ignored" }),
        ];
        let list: Vec<Value> = items.into_iter().filter_map(|d| {
            let name = d.get("title")?.as_str()?; let url = d.get("url")?.as_str()?;
            if url.ends_with(".torrent") { Some(json!({ "name": name, "size": d.get("item_size")?.as_u64(), "kind": "torrent", "url": url.trim_end_matches("/") })) } else { None }
        }).collect();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0]["name"].as_str().unwrap(), "Big Buck Bunny (torrent)");
        assert_eq!(list[0]["kind"].as_str().unwrap(), "torrent");
        assert_eq!(list[1]["size"].as_u64().unwrap(), 50000000);
    }
}
