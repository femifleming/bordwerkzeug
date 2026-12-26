// The model on this computer or at an address the person typed (LM Studio and others that speak the same language).
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const MAC: &str = "this model is only on a Mac";
pub type Say = Arc<dyn Fn(Value) + Send + Sync>;

pub struct Assist { say: Say, under_way: Mutex<HashMap<String, Arc<AtomicBool>>> }

fn base(e: &str) -> String { e.trim().trim_end_matches('/').to_string() }
fn agent(seconds: u64) -> ureq::Agent { ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(10.min(seconds))).timeout(Duration::from_secs(seconds)).user_agent("Flugschreiber").build() }

pub fn models(endpoint: &str) -> Value {
    let b = base(endpoint);
    if b == "apple" { return json!({ "error": MAC }); }
    if url::Url::parse(&b).ok().filter(crate::net::web).is_none() { return json!({ "error": "bad address" }); }
    let got = agent(4).get(&format!("{b}/models")).call().ok().and_then(|r| r.into_string().ok()).and_then(|s| serde_json::from_str::<Value>(&s).ok());
    match got.as_ref().and_then(|v| v["data"].as_array()) {
        Some(l) => json!({ "models": l.iter().filter_map(|m| m["id"].as_str()).collect::<Vec<_>>() }),
        None => json!({ "error": "no model list at this address" }),
    }
}

impl Assist {
    pub fn new(say: Say) -> Arc<Assist> { Arc::new(Assist { say, under_way: Mutex::default() }) }

    // the last word about one question is said once, whoever gets there first
    fn end(&self, id: &str, over: &AtomicBool, last: Value) {
        if over.swap(true, Ordering::SeqCst) { return; }
        self.under_way.lock().unwrap().remove(id);
        (self.say)(last);
    }
    pub fn cancel(&self, id: &str) {
        let over = self.under_way.lock().unwrap().get(id).cloned();
        if let Some(o) = over { self.end(id, &o, json!({ "id": id, "done": true })); }
    }
    pub fn chat(self: &Arc<Self>, a: &Map<String, Value>) {
        let text = |k: &str| a.get(k).and_then(Value::as_str).unwrap_or("").to_string();
        let (me, id, b, model) = (self.clone(), text("id"), base(&text("endpoint")), text("model"));
        let mut body = json!({ "messages": a.get("messages").cloned().unwrap_or(json!([])), "stream": true, "temperature": a.get("temperature").and_then(Value::as_f64).unwrap_or(0.4) });
        if !model.is_empty() { body["model"] = json!(model); }
        self.cancel(&id);
        let over = Arc::new(AtomicBool::new(false));
        self.under_way.lock().unwrap().insert(id.clone(), over.clone());
        std::thread::spawn(move || {
            let last = match me.ask(&id, &b, body, &over) { Ok(()) => json!({ "id": id, "done": true }), Err(e) => json!({ "id": id, "error": e }) };
            me.end(&id, &over, last);
        });
    }
    fn ask(&self, id: &str, b: &str, body: Value, over: &AtomicBool) -> Result<(), String> {
        if b == "apple" { return Err(MAC.into()); }
        if url::Url::parse(b).ok().filter(crate::net::web).is_none() { return Err("bad address".into()); }
        let r = match agent(600).post(&format!("{b}/chat/completions")).set("Content-Type", "application/json").send_string(&body.to_string()) {
            Ok(r) => r,
            Err(ureq::Error::Status(n, _)) => return Err(format!("the model answered with HTTP {n}")),
            Err(ureq::Error::Transport(e)) => {
                let s = e.to_string().to_lowercase();
                return Err(if s.contains("timed out") { "the request timed out" } else { "could not connect to the model" }.into());
            }
        };
        let mut lines = BufReader::new(r.into_reader());
        let mut line = vec![];
        loop {
            line.clear();
            match lines.read_until(b'\n', &mut line) {
                Ok(0) => return Ok(()),
                Ok(_) => {}
                Err(e) => return Err(if matches!(e.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock) { "the request timed out" } else { "the connection to the model was lost" }.into()),
            }
            if over.load(Ordering::SeqCst) { return Ok(()); }
            let l = String::from_utf8_lossy(&line);
            let Some(d) = l.trim().strip_prefix("data:").map(str::trim) else { continue };
            if d == "[DONE]" { return Ok(()); }
            let Ok(v) = serde_json::from_str::<Value>(d) else { continue };
            if let Some(t) = v["choices"][0]["delta"]["content"].as_str().filter(|t| !t.is_empty()) { (self.say)(json!({ "id": id, "delta": t })); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::sync::mpsc;

    fn ask(endpoint: &str) -> Vec<Value> {
        let (tx, rx) = mpsc::channel();
        let tx = Mutex::new(tx);
        let a = Assist::new(Arc::new(move |v| { let _ = tx.lock().unwrap().send(v); }));
        a.chat(json!({ "id": "q1", "endpoint": endpoint, "messages": [{ "role": "user", "content": "hi" }] }).as_object().unwrap());
        let mut out = vec![];
        while let Ok(v) = rx.recv_timeout(Duration::from_secs(12)) { let end = v.get("delta").is_none(); out.push(v); if end { break; } }
        out
    }

    #[test]
    fn answers() {
        assert_eq!(models("apple"), json!({ "error": MAC }));
        assert_eq!(models("words"), json!({ "error": "bad address" }));
        assert_eq!(ask("apple"), [json!({ "id": "q1", "error": MAC })]);
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}/v1/", l.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            // the whole question first: head and body can come apart, and closing with some of it unread cuts the line
            let (mut got, mut b) = (vec![], [0u8; 8192]);
            while !got.ends_with(b"}") { match s.read(&mut b) { Ok(n) if n > 0 => got.extend_from_slice(&b[..n]), _ => break } }
            let _ = s.write_all("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"é\"}}]}\n\ndata: {\"choices\":[{\"delta\":{}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"b\"}}]}\n\ndata: [DONE]\n\n".as_bytes());
        });
        assert_eq!(ask(&at), [json!({ "id": "q1", "delta": "é" }), json!({ "id": "q1", "delta": "b" }), json!({ "id": "q1", "done": true })]);
        assert!(ask(&at)[0]["error"].as_str().unwrap().contains("could not connect"));
    }
}
