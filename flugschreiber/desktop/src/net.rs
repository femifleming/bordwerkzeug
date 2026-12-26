// Reading one page of the web, when the person gives a link to an open call. The page is fetched once, without cookies
// and without leaving anything behind. If it comes back nearly empty (many sites write their text with scripts) or is
// refused, it is loaded once more in a web view nobody sees (hidden.rs), which has no way to reach the app.
// The rules are those of app/Sources/Net.swift.
use serde_json::{json, Value};
use std::io::Read;
use std::net::{IpAddr, SocketAddr, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};
use url::Url;

pub const CAP: usize = 8 * 1024 * 1024; // bytes
const WAIT: u64 = 20; // seconds for the fetch, redirects included
pub const LITTLE: usize = 600; // fewer visible characters than this: try the web view
const LATE: &str = "the page took too long";
const INSIDE: &str = "the page leads to an address inside this network";

pub fn agent() -> &'static str {
    if cfg!(windows) { "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)" }
    else if cfg!(target_os = "macos") { "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)" }
    else { "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)" }
}

// what the second look found; status 0 = not known
pub struct Look { pub html: String, pub seen: usize, pub url: String, pub status: u16 }
pub type Looker = Box<dyn Fn(&Url) -> Option<Look> + Send>;

// ---- addresses ----
macro_rules! re { ($s:expr) => {{ static R: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| regex::Regex::new($s).unwrap()); &*R }}; }
pub(crate) use re;

// typed without a scheme ("example.org/call") is taken as https; anything that is not a web address is refused
pub fn web_url(text: &str) -> Option<Url> {
    let t = text.trim();
    let t = if re!(r"^[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]+)?([/?#]|$)").is_match(t) { format!("https://{t}") } else { t.to_string() };
    Url::parse(&t).ok().filter(web)
}
pub fn web(u: &Url) -> bool { ["http", "https"].contains(&u.scheme()) && u.host_str().is_some_and(|h| !h.is_empty()) }
pub fn here(u: &Url) -> bool { // this computer
    let h = u.host_str().unwrap_or("").to_lowercase();
    let h = h.trim_end_matches('.');
    h == "localhost" || h.ends_with(".localhost") || h == "[::1]" || h == "0.0.0.0" || re!(r"^127\.[0-9.]+$").is_match(h)
}
pub fn near(u: &Url) -> bool { // this computer or the network of the house
    let h = u.host_str().unwrap_or("").to_lowercase();
    let h = h.trim_end_matches('.');
    here(u) || h.ends_with(".local") || !h.contains('.') || h.starts_with('[') && h.trim_matches(['[', ']']).parse().is_ok_and(private)
        || h.parse().is_ok_and(private)
}
fn private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => a.is_loopback() || a.is_private() || a.is_link_local() || a.is_unspecified() || a.is_broadcast() || (a.octets()[0] == 100 && a.octets()[1] & 0xC0 == 64),
        IpAddr::V6(a) => a.is_loopback() || a.is_unspecified() || a.segments()[0] & 0xFE00 == 0xFC00 || a.segments()[0] & 0xFFC0 == 0xFE80 || a.to_ipv4_mapped().is_some_and(|m| private(m.into())),
    }
}
fn with(scheme: &str, u: &Url) -> Url {
    let mut c = u.clone();
    let p = c.port_or_known_default();
    let _ = c.set_scheme(scheme);
    if p == Some(80) && scheme == "https" { let _ = c.set_port(None); }
    c
}

// ---- the fetch ----
struct Got { status: u16, url: Url, mime: String, charset: Option<String>, data: Vec<u8>, cut: bool }

fn say(e: &ureq::Transport) -> &'static str {
    let s = format!("{e} {e:?}").to_lowercase();
    if s.contains("timed out") || s.contains("timeout") || s.contains("wouldblock") { LATE }
    else if s.contains("unreachable") || s.contains("network is down") || s.contains("temporary failure in name") { "no connection to the internet" }
    else if e.kind() == ureq::ErrorKind::Dns { "there is no site at this address" }
    else if s.contains("tls") || s.contains("certificate") || s.contains("handshake") { "the secure connection to this site failed" }
    else if e.kind() == ureq::ErrorKind::ConnectionFailed { "the site does not answer" }
    else { "the page could not be read" }
}

// Err(words, whether the other side answered at all)
fn load(first: &Url, seconds: u64) -> Result<Got, (&'static str, bool)> {
    let until = Instant::now() + Duration::from_secs(seconds);
    let mut at = first.clone();
    let mut inside = near(&at); // where the last page came from
    for hop in 0..=10 {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() { return Err((LATE, hop > 0)); }
        // the name is looked up once and the connection goes to what was looked at: a public page may not lead indoors
        let (guard, stopped, found) = (hop > 0 && !inside, Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
        let (s2, f2) = (stopped.clone(), found.clone());
        let agent = ureq::AgentBuilder::new().redirects(0).timeout(left).timeout_connect(left.min(Duration::from_secs(10))).user_agent(agent()).max_idle_connections(0)
            .resolver(move |name: &str| -> std::io::Result<Vec<SocketAddr>> {
                let all: Vec<SocketAddr> = name.to_socket_addrs()?.collect();
                if all.iter().any(|a| private(a.ip())) { f2.store(true, Ordering::Relaxed); if guard { s2.store(true, Ordering::Relaxed); return Err(std::io::ErrorKind::PermissionDenied.into()); } }
                Ok(all)
            }).build();
        let r = match agent.request_url("GET", &at).set("Accept", "text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5").call() {
            Ok(r) | Err(ureq::Error::Status(_, r)) => r,
            Err(ureq::Error::Transport(e)) => return Err((if stopped.load(Ordering::Relaxed) { INSIDE } else { say(&e) }, hop > 0)),
        };
        inside = near(&at) || found.load(Ordering::Relaxed);
        if [301, 302, 303, 307, 308].contains(&r.status()) {
            if let Some(to) = r.header("location") {
                let to = at.join(to).ok().filter(web).ok_or(("the page leads to an address that is not a web page", true))?;
                if !inside && near(&to) { return Err((INSIDE, true)); }
                at = if to.scheme() == "http" && !near(&to) { with("https", &to) } else { to };
                continue;
            }
        }
        let kind = r.header("content-type").unwrap_or("").to_string();
        let mime = kind.split(';').next().unwrap_or("").trim().to_lowercase();
        let charset = re!(r#"(?i)charset\s*=\s*["']?([A-Za-z0-9_:.-]+)"#).captures(&kind).map(|c| c[1].to_string());
        let status = r.status();
        let mut data = vec![];
        if let Err(e) = r.into_reader().take(CAP as u64 + 1).read_to_end(&mut data) {
            let late = matches!(e.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock) || Instant::now() >= until;
            return Err((if late { LATE } else { "the page could not be read" }, true));
        }
        let cut = data.len() > CAP;
        data.truncate(CAP);
        return Ok(Got { status, url: at, mime, charset, data, cut });
    }
    Err(("the page keeps leading somewhere else", true))
}

fn fetch(u: &Url) -> Result<Got, &'static str> {
    let began = Instant::now();
    if u.scheme() == "http" && !here(u) {
        // plain http is only read when there is no secure way to the same page
        match load(&with("https", u), 10) {
            Ok(g) => return Ok(g),
            Err((e, true)) if e != "the page could not be read" => return Err(e),
            Err(_) => {}
        }
        return load(u, WAIT.saturating_sub(began.elapsed().as_secs()).max(3)).map_err(|e| e.0);
    }
    load(u, WAIT).map_err(|e| e.0)
}

pub fn read(address: &str, look: Looker) -> Value {
    let Some(u) = web_url(address) else { return blank(address, "this is not a web address") };
    // whatever happens, there is an answer
    let (tx, rx) = mpsc::channel();
    let v = u.clone();
    std::thread::spawn(move || { let _ = tx.send(work(&v, look)); });
    rx.recv_timeout(Duration::from_secs(WAIT + 12 + 8)).unwrap_or_else(|_| blank(u.as_str(), LATE))
}
fn blank(url: &str, error: &str) -> Value {
    json!({ "ok": false, "status": 0, "url": url, "type": "html", "html": "", "text": "", "rendered": false, "error": error })
}

fn work(u: &Url, look: Looker) -> Value {
    let g = match fetch(u) { Ok(g) => g, Err(e) => return blank(u.as_str(), e) };
    let mut out = blank(g.url.as_str(), "");
    out["status"] = json!(g.status);
    let (kind, text, error) = understand(&g);
    out["type"] = json!(kind);
    let seen = if kind == "html" { visible(&text) } else { LITTLE };
    out[if kind == "html" { "html" } else { "text" }] = json!(text);
    out["error"] = json!(error);
    let refused = g.status == 403 || g.status == 429;
    if refused || (error.is_empty() && g.status < 400 && kind == "html" && seen < LITTLE) {
        if let Some(l) = look(&g.url) {
            // the second look only counts if it shows more than the first, or gets in where the first did not
            let in_now = if l.status == 0 { l.seen >= LITTLE } else { l.status < 400 };
            if if refused { in_now && l.seen > 0 } else { l.seen > seen } {
                return json!({ "ok": true, "status": if l.status == 0 { 200 } else { l.status }, "url": l.url, "type": "html", "html": l.html, "text": "", "rendered": true, "error": "" });
            }
        }
    }
    let s = g.status;
    if s >= 400 {
        out["error"] = json!(if refused { format!("the site does not let the app read this page ({s})") } else if s == 404 || s == 410 { format!("there is no page at this address ({s})") } else { format!("the site answered with an error ({s})") });
    } else { out["ok"] = json!(error.is_empty()); }
    out
}

// ---- what came back ----
fn understand(g: &Got) -> (&'static str, String, String) {
    let (d, mime) = (&g.data[..], g.mime.as_str());
    let head = String::from_utf8_lossy(&d[..d.len().min(1024)]).to_lowercase();
    if mime == "application/pdf" || head.starts_with("%pdf-") {
        if g.cut { return ("pdf", String::new(), "the PDF is larger than 8 MB; download it and paste its text".into()); }
        return match crate::pdf::pages(d, false) {
            Err(e) => ("pdf", String::new(), e.into()),
            Ok(p) => { let t = p.join("\n\n"); let e = if t.trim().is_empty() { "the PDF holds pictures, not text" } else { "" }; ("pdf", t, e.into()) }
        };
    }
    if d.is_empty() { return ("html", String::new(), String::new()); }
    let looks = ["<html", "<!doctype html", "<head", "<body"].iter().any(|t| head.contains(t));
    if mime.contains("html") || mime.ends_with("/xml") || mime.ends_with("+xml") || ((mime.is_empty() || mime == "application/octet-stream") && looks) {
        return ("html", decode(d, g.charset.as_deref(), true), String::new());
    }
    if mime.starts_with("text/") || mime == "application/json" { return ("text", decode(d, g.charset.as_deref(), false), String::new()); }
    if mime.is_empty() && !d.contains(&0) { if let Ok(t) = std::str::from_utf8(d) { return ("text", t.into(), String::new()); } }
    ("text", String::new(), format!("this is a file, not a page ({})", if mime.is_empty() { "unknown kind" } else { mime }))
}

// the letters: a byte order mark, then real UTF-8 (nothing else looks like it), then what the header or the page says
pub fn decode(d: &[u8], header: Option<&str>, meta: bool) -> String {
    use encoding_rs::{Encoding, WINDOWS_1252};
    if let Some((e, n)) = Encoding::for_bom(d) { return e.decode_without_bom_handling(&d[n..]).0.into_owned(); }
    // a page that was cut off may end inside a character
    let utf8 = match std::str::from_utf8(d) { Ok(s) => Some(s), Err(e) if e.error_len().is_none() => std::str::from_utf8(&d[..e.valid_up_to()]).ok().filter(|s| !s.is_ascii()), Err(_) => None };
    if let Some(s) = utf8 { if !s.is_ascii() { return s.into(); } }
    let mut name = header.map(String::from);
    if name.is_none() && meta {
        let head: String = d.iter().take(4096).map(|b| *b as char).collect();
        name = re!(r#"(?i)(?:charset|encoding)\s*=\s*["']?([A-Za-z0-9_:.-]+)"#).captures(&head).map(|c| c[1].to_string());
    }
    if let Some(e) = name.and_then(|n| Encoding::for_label(n.trim().to_lowercase().as_bytes())) { return e.decode_without_bom_handling(d).0.into_owned(); }
    utf8.map(String::from).unwrap_or_else(|| WINDOWS_1252.decode_without_bom_handling(d).0.into_owned())
}

// roughly how many characters a reader would see
pub fn visible(html: &str) -> usize {
    let mut t = re!(r"(?is)<!--.*?-->").replace_all(html, " ").into_owned();
    // no back references here: one kind of element after the other
    for r in [re!(r"(?is)<script\b.*?</script\s*>"), re!(r"(?is)<style\b.*?</style\s*>"), re!(r"(?is)<noscript\b.*?</noscript\s*>"), re!(r"(?is)<template\b.*?</template\s*>"),
              re!(r"(?is)<head\b.*?</head\s*>"), re!(r"(?is)<svg\b.*?</svg\s*>"), re!(r"(?s)<[^>]*>"), re!(r"&[#A-Za-z0-9]+;")] {
        t = r.replace_all(&t, " ").into_owned();
    }
    t.split_whitespace().map(|w| w.chars().count() + 1).sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpListener;

    // a server for a few requests, each answered by the path that is asked for
    fn server(answer: impl Fn(&str) -> Vec<u8> + Send + 'static) -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || for s in l.incoming() {
            let mut s = s.unwrap();
            let mut b = [0u8; 4096];
            let n = s.read(&mut b).unwrap_or(0);
            let path = String::from_utf8_lossy(&b[..n]).split(' ').nth(1).unwrap_or("").to_string();
            let _ = s.write_all(&answer(&path));
        });
        port
    }
    fn page(status: &str, more: &str, body: &[u8]) -> Vec<u8> {
        let mut v = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n{more}\r\n", body.len()).into_bytes();
        v.extend_from_slice(body);
        v
    }
    fn none() -> Looker { Box::new(|_| None) }

    #[test]
    fn addresses() {
        assert_eq!(web_url(" example.org/call ").unwrap().as_str(), "https://example.org/call");
        assert!(web_url("file:///etc/passwd").is_none() && web_url("some words").is_none() && web_url("javascript:alert(1)").is_none() && web_url("").is_none());
        let n = |s: &str| near(&Url::parse(s).unwrap());
        for s in ["http://localhost:1", "http://127.1/", "http://10.0.0.1", "http://192.168.1.1", "http://172.20.0.1", "http://169.254.169.254", "http://[::1]/", "http://[fe80::1]/", "http://[::ffff:10.0.0.1]/", "http://printer/", "http://nas.local", "http://0x7f000001/", "http://localhost./", "http://2130706433/"] { assert!(n(s), "{s}"); }
        for s in ["https://example.org", "http://172.40.0.1", "http://8.8.8.8", "https://10.example.org"] { assert!(!n(s), "{s}"); }
        assert_eq!(with("https", &Url::parse("http://example.org:80/a").unwrap()).as_str(), "https://example.org/a");
        assert_eq!(with("https", &Url::parse("http://example.org:8080/a").unwrap()).as_str(), "https://example.org:8080/a");
    }

    #[test]
    fn reads_and_follows() {
        let long = "word ".repeat(200);
        let body = format!("<html><body><p>{long}</p></body></html>");
        let port = server(move |p| match p {
            "/page" => page("200 OK", "Content-Type: text/html; charset=utf-8\r\n", body.as_bytes()),
            "/go" => page("302 Found", "Location: /page\r\n", b""),
            "/round" => page("302 Found", "Location: /round\r\n", b""),
            "/file" => page("302 Found", "Location: file:///etc/passwd\r\n", b""),
            "/latin" => page("200 OK", "Content-Type: text/plain; charset=iso-8859-1\r\n", b"caf\xe9 \x93x\x94"),
            "/zip" => page("200 OK", "Content-Type: application/zip\r\n", b"PK"),
            "/no" => page("403 Forbidden", "Content-Type: text/html\r\n", b"<p>no</p>"),
            "/big" => page("200 OK", "Content-Type: text/plain\r\n", &vec![b'a'; CAP + 10]),
            _ => page("404 Not Found", "Content-Type: text/html\r\n", b"<p>gone</p>"),
        });
        let get = |p: &str| read(&format!("http://127.0.0.1:{port}{p}"), none());
        let r = get("/go");
        assert_eq!((r["ok"].clone(), r["status"].clone(), r["rendered"].clone()), (json!(true), json!(200), json!(false)));
        assert!(r["url"].as_str().unwrap().ends_with("/page") && r["html"].as_str().unwrap().contains("word word"));
        assert_eq!(get("/round")["error"], "the page keeps leading somewhere else");
        assert_eq!(get("/file")["error"], "the page leads to an address that is not a web page");
        assert_eq!(get("/latin")["text"], "café “x”");
        assert_eq!(get("/zip")["error"], "this is a file, not a page (application/zip)");
        assert_eq!(get("/gone")["error"], "there is no page at this address (404)");
        assert_eq!(get("/big")["text"].as_str().unwrap().len(), CAP);
        let no = get("/no");
        assert_eq!((no["ok"].clone(), no["error"].clone(), no["html"].clone()), (json!(false), json!("the site does not let the app read this page (403)"), json!("<p>no</p>")));
        let yes = read(&format!("http://127.0.0.1:{port}/no"), Box::new(|u| Some(Look { html: "<p>in</p>".into(), seen: 900, url: u.to_string(), status: 200 })));
        assert_eq!((yes["ok"].clone(), yes["rendered"].clone(), yes["html"].clone()), (json!(true), json!(true), json!("<p>in</p>")));
        let still = read(&format!("http://127.0.0.1:{port}/no"), Box::new(|u| Some(Look { html: "x".into(), seen: 900, url: u.to_string(), status: 403 })));
        assert_eq!(still["ok"], false);
        let gone = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        assert_eq!(read(&format!("http://127.0.0.1:{gone}/"), none())["error"], "the site does not answer");
        assert_eq!(read("no address", none())["error"], "this is not a web address");
    }

    #[test]
    fn letters() {
        assert_eq!(decode(b"\xEF\xBB\xBFhi", None, false), "hi");
        assert_eq!(decode(b"\xFF\xFEh\0i\0", None, false), "hi");
        assert_eq!(decode("é".as_bytes(), Some("iso-8859-1"), false), "é");
        assert_eq!(decode(b"<meta charset=windows-1251>\xcf", None, true).chars().last(), Some('П'));
        assert_eq!(decode(b"\xe9", None, false), "é");
        assert_eq!(visible("<head><title>no</title></head><script>var a</script><p>two&nbsp;words</p><!-- x -->"), 10);
    }
}
