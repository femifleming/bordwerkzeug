// The second look at a page, in a web view nobody sees: some pages write their text with scripts. It starts empty,
// keeps nothing, opens nothing, and the shell answers none of its questions (main.rs only listens to the main window).
// On Windows the rule about addresses covers the page itself, not the frames inside it.
use crate::net::{near, web, Look, CAP, LITTLE};
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use url::Url;

const WAIT: u64 = 12; // seconds
// a window that is not on screen draws nothing, so pages that wait for the next frame get a timer
const START: &str = "window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = (n) => clearTimeout(n);";
const SEEN: &str = "(() => { const n = performance.getEntriesByType('navigation')[0]; return { n: (document.body ? document.body.innerText : '').trim().length, s: (n && n.responseStatus) || 0, done: document.readyState === 'complete', url: location.href }; })()";

fn ask(w: &WebviewWindow, js: &str, wait: u64) -> Option<Value> {
    let (tx, rx) = mpsc::channel();
    w.eval_with_callback(js, move |s| { let _ = tx.send(s); }).ok()?;
    serde_json::from_str(&rx.recv_timeout(Duration::from_secs(wait)).ok()?).ok()
}

pub fn look(app: &AppHandle, url: &Url) -> Option<Look> {
    static N: AtomicU64 = AtomicU64::new(0);
    let inside = near(url);
    let b = WebviewWindowBuilder::new(app, format!("look-{}", N.fetch_add(1, Ordering::Relaxed)), WebviewUrl::External(url.clone()))
        .title("").visible(false).focused(false).focusable(false).skip_taskbar(true).inner_size(1200.0, 2400.0)
        .incognito(true).user_agent(crate::net::agent()).initialization_script(START)
        .on_navigation(move |u| if web(u) { inside || !near(u) } else { ["about", "data", "blob"].contains(&u.scheme()) })
        .on_new_window(|_, _| NewWindowResponse::Deny).on_download(|_, _| false)
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled);
    let w = b.build().map_err(|e| eprintln!("no second look: {e}")).ok()?;
    let out = watch(&w, inside);
    let _ = w.destroy();
    out
}

fn watch(w: &WebviewWindow, inside: bool) -> Option<Look> {
    let until = Instant::now() + Duration::from_secs(WAIT);
    let (mut last, mut same) = (0, 0);
    let mut now;
    loop {
        std::thread::sleep(Duration::from_millis(400));
        let late = Instant::now() >= until;
        now = ask(w, SEEN, 2).unwrap_or(Value::Null);
        let n = now["n"].as_u64().unwrap_or(0) as usize;
        same = if n == last { same + 1 } else { 0 };
        last = n;
        // the page is there and has stopped growing
        if late || (now["done"] == true && n > 0 && ((n >= LITTLE && same >= 2) || same >= 10)) { break; }
    }
    if last == 0 { return None; }
    let url = Url::parse(now["url"].as_str()?).ok().filter(|u| web(u) && (inside || !near(u)))?;
    let html = ask(w, &format!("document.documentElement.outerHTML.slice(0, {CAP})"), 3)?.as_str()?.to_string();
    Some(Look { html, seen: last, url: url.to_string(), status: now["s"].as_u64().unwrap_or(0) as u16 })
}
