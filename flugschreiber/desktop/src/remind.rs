// Reminders of the planner. They come while the app runs; the page sends the whole list again whenever it changes
// and at every start, so nothing has to be kept here.
use serde_json::{json, Value};
use std::collections::HashSet;
use std::sync::{mpsc, Arc};
use std::time::Duration;

#[derive(Clone, Debug, PartialEq)]
pub struct Item { pub id: String, pub title: String, pub body: String, pub at: i64 }

fn now() -> i64 { chrono::Utc::now().timestamp_millis() }

// what may be shown: with an id and a time that is still to come, the next sixty
pub fn clean(items: &Value, now: i64) -> Vec<Item> {
    let mut seen = HashSet::new();
    let text = |v: &Value, k: &str| v[k].as_str().unwrap_or("").to_string();
    let mut l: Vec<Item> = items.as_array().into_iter().flatten()
        .filter_map(|v| Some(Item { id: text(v, "id"), title: text(v, "title"), body: text(v, "body"), at: v["at"].as_f64().filter(|a| a.is_finite())? as i64 }))
        .filter(|i| !i.id.is_empty() && i.at > now).collect();
    l.sort_by_key(|i| i.at);
    l.retain(|i| seen.insert(i.id.clone()));
    l.truncate(60);
    l
}
pub fn listed(l: &[Item]) -> Value { l.iter().map(|i| json!({ "id": i.id, "title": i.title, "body": i.body, "at": i.at })).collect() }
pub fn answer(n: usize) -> Value { json!({ "ok": true, "scheduled": n, "permission": "granted", "error": "" }) }

pub struct Remind { tx: mpsc::Sender<Vec<Item>> }

impl Remind {
    pub fn new(clicked: Arc<dyn Fn() + Send + Sync>) -> Remind {
        let (tx, rx) = mpsc::channel::<Vec<Item>>();
        std::thread::spawn(move || {
            let mut list: Vec<Item> = vec![];
            loop {
                // looks at the clock twice a minute, so a computer that slept is not late by its sleep
                let wait = list.first().map(|i| (i.at - now()).clamp(0, 30_000)).unwrap_or(3_600_000) as u64;
                match rx.recv_timeout(Duration::from_millis(wait)) {
                    Ok(l) => list = l,
                    Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    Err(_) => {}
                }
                while list.first().is_some_and(|i| i.at <= now()) { show(&list.remove(0), clicked.clone()); }
            }
        });
        Remind { tx }
    }
    pub fn set(&self, items: &Value) -> Value {
        let l = clean(items, now());
        let n = l.len();
        let _ = self.tx.send(l);
        answer(n)
    }
}

#[cfg(target_os = "linux")]
fn show(i: &Item, clicked: Arc<dyn Fn() + Send + Sync>) {
    let i = i.clone();
    // waits for the click, so it gets a thread of its own
    std::thread::spawn(move || {
        let esc = |s: &str| html_escape::encode_text(s).into_owned();
        let n = notify_rust::Notification::new().appname("Flugschreiber").summary(&i.title).body(&esc(&i.body)).icon("flugschreiber").action("default", "open").show();
        match n { Ok(h) => h.wait_for_action(|a| if a == "default" { clicked() }), Err(e) => eprintln!("no reminder: {e}") }
    });
}
#[cfg(windows)]
fn show(i: &Item, clicked: Arc<dyn Fn() + Send + Sync>) {
    use tauri_winrt_notification::Toast;
    // the name the installer gives the app; started without it, Windows does not know that name
    for id in ["com.femifleming.flugschreiber", Toast::POWERSHELL_APP_ID] {
        let c = clicked.clone();
        if Toast::new(id).title(&i.title).text1(&i.body).on_activated(move |_| { c(); Ok(()) }).show().is_ok() { return; }
    }
}
#[cfg(not(any(windows, target_os = "linux")))]
fn show(i: &Item, _clicked: Arc<dyn Fn() + Send + Sync>) { println!("reminder: {}", i.title); }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_clean_list() {
        let l = clean(&json!([{ "id": "b", "title": "two", "at": 300 }, { "id": "a", "title": "one", "body": "x", "at": 200.5 }, { "id": "a", "at": 250 }, { "id": "", "at": 400 }, { "id": "old", "at": 50 }, { "id": "none" }]), 100);
        assert_eq!(listed(&l), json!([{ "id": "a", "title": "one", "body": "x", "at": 200 }, { "id": "b", "title": "two", "body": "", "at": 300 }]));
        assert!(clean(&json!("x"), 0).is_empty());
    }
}
