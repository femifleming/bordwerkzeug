//! werk: the part of warteschleife that is the same on every system. It serves the page and its media on 127.0.0.1 and
//! does what a page cannot. The shell starts it, reads one line {"url": ...} and keeps its stdin open; when that closes, it ends.
use axum::{body::Body, extract::{Request, State}, http::{header::*, HeaderMap, Method, StatusCode}, middleware::{self, Next}, response::{sse, IntoResponse, Response, Sse}, routing::{get, post}, Json, Router};
use futures_util::{Stream, StreamExt};
use grund::*;
use std::{collections::HashMap, io::Read, path::{Path, PathBuf}, sync::Arc};
use tokio::io::{AsyncReadExt, AsyncSeekExt};
mod hls;
mod host;

struct App { cx: Ctx, web: PathBuf, key: String, own: String }
type Q = axum::extract::Query<HashMap<String, String>>;

fn option(n: &str) -> Option<String> { let a: Vec<String> = std::env::args().collect(); a.iter().position(|x| x == n).and_then(|i| a.get(i + 1).cloned()) }

#[tokio::main]
async fn main() -> Result<()> {
    let data = PathBuf::from(option("--data").ok_or_else(|| anyhow!("--data <folder> is missing"))?);
    std::fs::create_dir_all(&data)?;
    let web = PathBuf::from(option("--web").ok_or_else(|| anyhow!("--web <folder> is missing"))?).canonicalize()?;
    let mut b = [0u8; 24]; getrandom::fill(&mut b).map_err(|e| anyhow!("{e}"))?;
    let key: String = b.iter().map(|x| format!("{x:02x}")).collect();
    let l = tokio::net::TcpListener::bind(("127.0.0.1", option("--port").and_then(|p| p.parse().ok()).unwrap_or(0))).await?;
    let own = l.local_addr()?.to_string();
    let app = Arc::new(App { cx: Cx::new(data, std::env::args().any(|a| a == "--test")), web, key, own });
    println!("{}", json!({ "url": format!("http://{}/?k={}", app.own, app.key) }));
    if option("--port").is_none() { std::thread::spawn(|| { let mut b = [0; 64]; while matches!(std::io::stdin().read(&mut b), Ok(n) if n > 0) {} std::process::exit(0) }); }
    let r = Router::new().route("/op", post(op)).route("/events", get(events)).route("/media", get(media)).route("/art", get(art)).route("/proxy", get(proxy)).route("/hls", get(radio)).route("/record", post(record))
        .fallback(page).layer(axum::extract::DefaultBodyLimit::max(64 << 20)).layer(middleware::from_fn_with_state(app.clone(), door)).with_state(app);
    Ok(axum::serve(l, r).await?)
}

/// Only the page that was opened with the key gets in, and only under our own address (against DNS rebinding and other sites).
async fn door(State(app): State<Arc<App>>, r: Request, next: Next) -> Response {
    let cookie = format!("werk{}={}", app.own.rsplit(':').next().unwrap_or(""), app.key);
    let Some(first) = known(&app, &r, &cookie) else { return StatusCode::FORBIDDEN.into_response() };
    let mut a = next.run(r).await;
    if first { a.headers_mut().insert(SET_COOKIE, format!("{cookie}; HttpOnly; SameSite=Strict; Path=/").parse().unwrap()); }
    a.headers_mut().insert(X_CONTENT_TYPE_OPTIONS, "nosniff".parse().unwrap());
    a
}
/// None: a stranger. Some(true): the first visit, which brings the key in its address.
fn known(app: &App, r: &Request, cookie: &str) -> Option<bool> {
    let h = |k: HeaderName| r.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("");
    if h(HOST) != app.own || (!h(ORIGIN).is_empty() && h(ORIGIN) != format!("http://{}", app.own)) { return None }
    if r.uri().path() == "/" && r.uri().query().unwrap_or("").split('&').any(|p| p.strip_prefix("k=") == Some(app.key.as_str())) { return Some(true) }
    h(COOKIE).split("; ").any(|c| c == cookie).then_some(false)
}

async fn op(State(app): State<Arc<App>>, Json(a): Json<Value>) -> Json<Value> {
    let name = text(&a, "op").to_string();
    let cx = app.cx.clone();
    let r = match name.split('.').next().unwrap_or("") {
        "tags" | "folders" | "dj" | "tempo" => stamm::op(cx, &name, a).await,
        "film" | "sub" | "disc" | "load" => lade::op(cx, &name, a).await,
        _ => host::op(cx, &name, a).await,
    };
    Json(r.unwrap_or_else(|e| json!({ "error": format!("{e:#}") })))
}

async fn events(State(app): State<Arc<App>>) -> Sse<impl Stream<Item = Result<sse::Event, std::convert::Infallible>>> {
    let s = futures_util::stream::unfold(app.cx.listen(), |mut r| async move {
        loop { match r.recv().await { Ok(t) => return Some((Ok(sse::Event::default().data(t)), r)), Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue, Err(_) => return None } }
    });
    Sse::new(s).keep_alive(sse::KeepAlive::default())
}

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "html" => "text/html; charset=utf-8", "js" | "mjs" => "text/javascript; charset=utf-8", "css" => "text/css; charset=utf-8", "json" => "application/json", "wasm" => "application/wasm",
        "ttf" => "font/ttf", "woff2" => "font/woff2", "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif", "webp" => "image/webp", "svg" => "image/svg+xml",
        "mp3" => "audio/mpeg", "m4a" | "aac" => "audio/mp4", "wav" => "audio/wav", "aif" | "aiff" => "audio/aiff", "flac" => "audio/flac", "ogg" | "opus" => "audio/ogg",
        "mp4" | "m4v" => "video/mp4", "mov" => "video/quicktime", "webm" => "video/webm", "mkv" => "video/x-matroska", "m3u8" => "application/vnd.apple.mpegurl", "ts" => "video/mp2t", "vtt" => "text/vtt",
        _ => "application/octet-stream",
    }
}
/// a file, whole or the part that was asked for
async fn file(p: &Path, h: &HeaderMap, cache: &str) -> Response {
    let Ok(mut f) = tokio::fs::File::open(p).await else { return StatusCode::NOT_FOUND.into_response() };
    let Ok(m) = f.metadata().await else { return StatusCode::NOT_FOUND.into_response() };
    if !m.is_file() { return StatusCode::NOT_FOUND.into_response() }
    let n = m.len();
    let part = h.get(RANGE).and_then(|v| v.to_str().ok()).and_then(|r| range(r, n));
    if h.contains_key(RANGE) && part.is_none() && n > 0 { return (StatusCode::RANGE_NOT_SATISFIABLE, [(CONTENT_RANGE, format!("bytes */{n}"))]).into_response() }
    let (a, b) = part.unwrap_or((0, n.saturating_sub(1)));
    let len = if n == 0 { 0 } else { b - a + 1 };
    if a > 0 && f.seek(std::io::SeekFrom::Start(a)).await.is_err() { return StatusCode::INTERNAL_SERVER_ERROR.into_response() }
    let mut r = Response::builder().status(if part.is_some() { 206 } else { 200 }).header(CONTENT_TYPE, mime(p)).header(CONTENT_LENGTH, len).header(ACCEPT_RANGES, "bytes").header(CACHE_CONTROL, cache);
    if part.is_some() { r = r.header(CONTENT_RANGE, format!("bytes {a}-{b}/{n}")); }
    r.body(Body::from_stream(tokio_util::io::ReaderStream::with_capacity(f.take(len), 1 << 16))).unwrap()
}
fn range(r: &str, n: u64) -> Option<(u64, u64)> {
    let (a, b) = r.strip_prefix("bytes=")?.split_once('-')?;
    let (a, b) = if a.is_empty() { (n.saturating_sub(b.parse().ok()?), n.checked_sub(1)?) } else { (a.parse().ok()?, b.parse::<u64>().unwrap_or(u64::MAX).min(n.checked_sub(1)?)) };
    (a <= b).then_some((a, b))
}

const MEDIA: &[&str] = &["mp3", "m4a", "aac", "wav", "aif", "aiff", "flac", "ogg", "opus", "mp4", "m4v", "mov", "webm", "mkv", "m3u8", "ts", "vtt", "jpg", "jpeg", "png", "webp", "ttf", "otf", "woff", "woff2"];
/// sound and pictures from the listener's own folders; no other kind of file leaves here
/// pictures are only given out under the names that film collections use for posters
fn poster(p: &std::path::Path) -> bool {
    let (s, e) = (p.file_stem().unwrap_or_default().to_string_lossy().to_lowercase(), p.extension().unwrap_or_default().to_string_lossy().to_lowercase());
    matches!(e.as_str(), "jpg" | "jpeg" | "png") && (matches!(s.as_str(), "poster" | "folder" | "cover" | "movie") || s.ends_with("-poster"))
}
async fn media(q: Q, h: HeaderMap) -> Response {
    let p = PathBuf::from(q.get("path").map(String::as_str).unwrap_or(""));
    if !p.is_absolute() || !p.extension().and_then(|e| e.to_str()).is_some_and(|e| MEDIA.contains(&e.to_lowercase().as_str()) || poster(&p)) { return StatusCode::FORBIDDEN.into_response() }
    file(&p, &h, "no-cache").await
}
async fn art(State(app): State<Arc<App>>, q: Q) -> Response {
    let p = PathBuf::from(q.get("path").map(String::as_str).unwrap_or(""));
    let spare = q.get("id").filter(|i| i.len() == 16 && i.bytes().all(|b| b.is_ascii_hexdigit())).map(|i| app.cx.data.join("covers").join(format!("{i}.jpg")));
    match tokio::task::spawn_blocking(move || host::cover(&p, spare.as_deref())).await { Ok(Some((t, d))) => ([(CONTENT_TYPE, t), (CACHE_CONTROL, "max-age=86400".into())], d).into_response(), _ => StatusCode::NOT_FOUND.into_response() }
}
/// streams from outside (radio, covers) that the page needs under its own address to listen into them
async fn proxy(State(app): State<Arc<App>>, m: Method, q: Q, h: HeaderMap) -> Response {
    let Some(u) = q.get("url").and_then(|u| reqwest::Url::parse(u).ok()).filter(public_url) else { return StatusCode::FORBIDDEN.into_response() };
    let mut r = app.cx.http.request(m, u);
    for k in ["range", "icy-metadata"] { if let Some(v) = h.get(k) { r = r.header(k, v); } }
    let Ok(a) = r.send().await else { return StatusCode::BAD_GATEWAY.into_response() };
    let kind = a.headers().get(CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    if !["audio/", "video/", "image/", "application/ogg", "application/vnd.apple", "application/x-mpegurl", "application/octet-stream"].iter().any(|k| kind.to_lowercase().starts_with(k)) || kind.contains("svg") { return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response() }
    let mut out = Response::builder().status(a.status().as_u16());
    for k in [CONTENT_TYPE, CONTENT_LENGTH, CONTENT_RANGE, ACCEPT_RANGES] { if let Some(v) = a.headers().get(&k) { out = out.header(k, v); } }
    if let Some(v) = a.headers().get("icy-metaint") { out = out.header("icy-metaint", v); }
    out.body(Body::from_stream(a.bytes_stream().map(|x| x.map_err(std::io::Error::other)))).unwrap()
}
/// a station that comes in pieces, as one stream
async fn radio(State(app): State<Arc<App>>, q: Q) -> Response {
    let Some(u) = q.get("url").and_then(|u| reqwest::Url::parse(u).ok()) else { return StatusCode::BAD_REQUEST.into_response() };
    match hls::Radio::open(app.cx.clone(), u).await {
        Ok((r, kind)) => ([(CONTENT_TYPE, kind)], Body::from_stream(futures_util::stream::unfold(r, hls::Radio::piece))).into_response(),
        Err(_) => StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response(),
    }
}
/// a recording from the page, written as it comes in: it can be larger than what /op takes
async fn record(State(app): State<Arc<App>>, q: Q, r: Request) -> Json<Value> {
    Json(host::record(&app.cx, q.get("name").map(String::as_str).unwrap_or(""), r.into_body().into_data_stream()).await.map(|p| json!({ "path": p })).unwrap_or_else(|e| json!({ "error": format!("{e:#}") })))
}
async fn page(State(app): State<Arc<App>>, r: Request) -> Response {
    let p = r.uri().path().trim_start_matches('/');
    let Ok(f) = app.web.join(if p.is_empty() { "index.html" } else { p }).canonicalize() else { return StatusCode::NOT_FOUND.into_response() };
    if !f.starts_with(&app.web) { return StatusCode::NOT_FOUND.into_response() }
    file(&f, r.headers(), "no-store").await
}

#[cfg(test)]
mod tests {
    use super::range;
    #[test]
    fn ranges() {
        assert_eq!(range("bytes=0-1", 10), Some((0, 1))); assert_eq!(range("bytes=4-", 10), Some((4, 9))); assert_eq!(range("bytes=-3", 10), Some((7, 9)));
        assert_eq!(range("bytes=2-99", 10), Some((2, 9))); assert_eq!(range("bytes=10-", 10), None); assert_eq!(range("bytes=0-", 0), None);
    }
}
