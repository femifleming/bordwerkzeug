//! Long work (downloads, rips, burns): a list the page reads, each with a task that can be stopped and started again.
use crate::*;
use std::{future::Future, sync::{atomic::{AtomicU64, Ordering}, Arc, Mutex}};

#[derive(Default, Clone)]
pub struct Seen { pub done: f64, pub total: f64, pub path: String, pub note: String }
pub type Progress = Arc<Mutex<Seen>>;
type Make = Box<dyn Fn(Progress) -> std::pin::Pin<Box<dyn Future<Output = Result<()>> + Send>> + Send>;
struct Job { id: u64, kind: &'static str, name: String, seen: Progress, state: Arc<Mutex<String>>, task: tokio::task::JoinHandle<()>, make: Make }
static JOBS: Mutex<Vec<Job>> = Mutex::new(Vec::new());

fn spawn(cx: &Ctx, f: std::pin::Pin<Box<dyn Future<Output = Result<()>> + Send>>, state: Arc<Mutex<String>>) -> tokio::task::JoinHandle<()> {
    let cx = cx.clone(); *state.lock().unwrap() = "running".into();
    tokio::spawn(async move { let r = f.await; let s = match r { Ok(()) => "done".to_string(), Err(e) => format!("failed: {e:#}") }; *state.lock().unwrap() = s.clone(); cx.tell(json!({ "ev": "load", "state": s })) })
}
pub fn start<F, Fut>(cx: &Ctx, kind: &'static str, name: String, f: F) -> u64 where F: Fn(Progress) -> Fut + Send + 'static, Fut: Future<Output = Result<()>> + Send + 'static {
    static N: AtomicU64 = AtomicU64::new(1);
    let (id, seen, state) = (N.fetch_add(1, Ordering::SeqCst), Progress::default(), Arc::new(Mutex::new(String::new())));
    let make: Make = Box::new(move |p| Box::pin(f(p)));
    let task = spawn(cx, make(seen.clone()), state.clone());
    JOBS.lock().unwrap().push(Job { id, kind, name, seen, state, task, make });
    id
}
pub fn list() -> Vec<Value> {
    JOBS.lock().unwrap().iter().map(|j| { let s = j.seen.lock().unwrap(); json!({ "id": j.id, "kind": j.kind, "name": j.name, "done": s.done, "total": s.total, "path": s.path, "note": s.note, "state": *j.state.lock().unwrap() }) }).collect()
}
/// "pause", "resume" or "remove"
pub fn act(cx: &Ctx, id: u64, what: &str) -> Result<()> {
    let mut all = JOBS.lock().unwrap();
    let i = all.iter().position(|j| j.id == id).ok_or_else(|| anyhow!("that transfer is gone"))?;
    let j = &mut all[i];
    match what {
        "resume" => if j.task.is_finished() && *j.state.lock().unwrap() != "done" { j.task = spawn(cx, (j.make)(j.seen.clone()), j.state.clone()) },
        "pause" => if !j.task.is_finished() { j.task.abort(); *j.state.lock().unwrap() = "paused".into() },
        _ => { all.remove(i).task.abort(); }
    }
    Ok(())
}
