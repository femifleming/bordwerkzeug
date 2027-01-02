//! What every part of the helper shares: where data lives, how to tell the page something, how to ask the web.
pub use anyhow::{anyhow, bail, Result};
pub use serde_json::{json, Value};
use std::{collections::HashMap, net::{IpAddr, SocketAddr}, path::PathBuf, sync::Arc, time::{Duration, Instant}};
use tokio::sync::{broadcast, Mutex};

pub struct Cx {
    /// folder with the app's own data
    pub data: PathBuf,
    /// true in tests: change nothing outside `data`
    pub test: bool,
    pub http: reqwest::Client,
    events: broadcast::Sender<String>,
    lanes: Mutex<HashMap<String, Arc<Mutex<Option<Instant>>>>>,
}
pub type Ctx = Arc<Cx>;

/// One name for all requests to outside services; never anything about the listener.
pub const AGENT: &str = "warteschleife/2.0";

/// hosts `web` may ask, and the seconds to leave between two requests. A leading dot means every subdomain.
const HOSTS: &[(&str, f64)] = &[
    (".bandcamp.com", 1.5), ("bandcamp.com", 1.5), ("musicbrainz.org", 1.2), ("labs.api.listenbrainz.org", 1.2), ("api.listenbrainz.org", 1.2),
    ("api.discogs.com", 1.2), ("itunes.apple.com", 1.0), ("coverartarchive.org", 1.0), ("api.acoustid.org", 0.4), (".wikipedia.org", 0.3), ("www.wikidata.org", 0.3),
    ("www.reddit.com", 2.0), ("lrclib.net", 0.5), (".api.radio-browser.info", 0.3), ("api.open-meteo.com", 0.5), ("geocoding-api.open-meteo.com", 0.5),
    ("archive.org", 0.5), ("commons.wikimedia.org", 1.0), ("api.opensubtitles.com", 1.0), ("kiwisdr.com", 2.0), ("rx.skywavelinux.com", 2.0), ("services.swpc.noaa.gov", 1.0), ("www.hamqsl.com", 2.0),
];

impl Cx {
    pub fn new(data: PathBuf, test: bool) -> Ctx {
        let http = reqwest::Client::builder().user_agent(AGENT).dns_resolver(Arc::new(PublicOnly)).connect_timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::custom(|a| if a.previous().len() > 8 || !public_url(a.url()) { a.stop() } else { a.follow() })).build().expect("http");
        Arc::new(Cx { data, test, http, events: broadcast::channel(512).0, lanes: Default::default() })
    }
    /// sends an event to the page: json!({"ev": "name", ...})
    pub fn tell(&self, v: Value) { let _ = self.events.send(v.to_string()); }
    pub fn listen(&self) -> broadcast::Receiver<String> { self.events.subscribe() }

    pub fn read(&self, name: &str) -> Option<Value> { serde_json::from_slice(&std::fs::read(self.data.join(format!("{name}.json"))).ok()?).ok() }
    /// writes data/<name>.json in one step, readable only by this user
    pub fn write(&self, name: &str, v: &Value) -> Result<()> {
        if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { bail!("bad name") }
        let (tmp, to) = (self.data.join(format!(".{name}.tmp")), self.data.join(format!("{name}.json")));
        std::fs::write(&tmp, serde_json::to_vec(v)?)?;
        #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600))?; }
        Ok(std::fs::rename(tmp, to)?)
    }

    /// Asks a listed service, politely: https only, one request at a time per service. Returns (status, text); status 0 is no answer.
    pub async fn web(&self, url: &str, body: Option<&Value>, headers: &[(&str, String)]) -> Result<(u16, String)> { self.web_as(if body.is_some() { "POST" } else { "GET" }, url, body, headers).await }
    pub async fn web_as(&self, method: &str, url: &str, body: Option<&Value>, headers: &[(&str, String)]) -> Result<(u16, String)> {
        let u = reqwest::Url::parse(url)?;
        let host = u.host_str().unwrap_or("").to_lowercase();
        let Some((lane, rest)) = HOSTS.iter().find(|(h, _)| if h.starts_with('.') { host.ends_with(h) } else { host == *h }) else { bail!("not a listed service: {host}") };
        if u.scheme() != "https" { bail!("https only") }
        let slot = self.lanes.lock().await.entry(lane.trim_start_matches('.').to_string()).or_default().clone();
        let mut last = slot.lock().await;
        if let Some(t) = *last { tokio::time::sleep(Duration::from_secs_f64(*rest).saturating_sub(t.elapsed())).await; }
        let mut r = self.http.request(method.parse()?, u).timeout(Duration::from_secs(30));
        if let Some(b) = body { r = r.json(b); }
        for (k, v) in headers { r = r.header(*k, v); }
        let out = match r.send().await {
            Ok(a) => { let c = a.status().as_u16(); if a.content_length().unwrap_or(0) > 6_000_000 { (c, String::new()) } else { (c, a.text().await.unwrap_or_default()) } }
            Err(_) => (0, String::new()),
        };
        *last = Some(Instant::now());
        Ok(out)
    }
}

pub fn text<'a>(a: &'a Value, k: &str) -> &'a str { a[k].as_str().unwrap_or("") }
pub fn private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(i) => { let o = i.octets(); i.is_private() || i.is_loopback() || i.is_link_local() || i.is_unspecified() || i.is_broadcast() || o[0] == 0 || (o[0] == 100 && o[1] & 0xc0 == 64) }
        IpAddr::V6(i) => i.to_ipv4_mapped().map_or(i.is_loopback() || i.is_unspecified() || i.segments()[0] & 0xfe00 == 0xfc00 || i.segments()[0] & 0xffc0 == 0xfe80, |v| private(v.into())),
    }
}
/// http(s), and not an address inside this computer or the home network
pub fn public_url(u: &reqwest::Url) -> bool {
    matches!(u.scheme(), "http" | "https") && u.host_str().is_some_and(|h| h.trim_matches(['[', ']']).parse::<IpAddr>().map_or(!h.eq_ignore_ascii_case("localhost"), |i| !private(i)))
}
struct PublicOnly;
impl reqwest::dns::Resolve for PublicOnly {
    fn resolve(&self, n: reqwest::dns::Name) -> reqwest::dns::Resolving {
        Box::pin(async move {
            let all: Vec<SocketAddr> = tokio::net::lookup_host((n.as_str(), 0)).await?.filter(|a| !private(a.ip())).collect();
            if all.is_empty() { return Err("no public address".into()) }
            Ok(Box::new(all.into_iter()) as reqwest::dns::Addrs)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stays_outside() {
        let ok = |s: &str| public_url(&reqwest::Url::parse(s).unwrap());
        assert!(ok("https://example.org/a") && ok("http://93.184.216.34:8000/"));
        for bad in ["http://127.0.0.1/", "http://localhost:80/", "http://192.168.1.1/", "http://[::1]/", "http://[::ffff:10.0.0.1]/", "file:///etc/passwd", "http://169.254.169.254/"] { assert!(!ok(bad), "{bad}") }
    }
}
